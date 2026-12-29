import { UniversalSlidesViewerElement } from '@universal-office/slides-viewer';
import type { RustSlides } from '@universal-office/slides-viewer';
import { DEFAULT_EMBEDDING, type FontEmbeddingSettings } from '@universal-office/font-resolver';
import {
  uiLocale, ColorSchemeWatcher, PluginRegistry, forceColorScheme, needsPng, onBrowserLangChange, pickLabels, themeMode, toPng, uiLang,
  type BarContribution, type ColorScheme, type UiLang,
} from '@universal-office/ui';
import {
  HANDLE_CURSOR, drawPrompts, drawSelection, hitHandle, hitShape, resizeFrame, selectable, shapeRect, type Handle,
} from './edit-surface.js';
import type { UniversalSlidesBarKit, UniversalSlidesHost, UniversalSlidesPlugin } from './plugins.js';
import type { EditResult, LoadSlidesOptions, Op, SlidesEditSession } from './rust-editor.js';
import { slideFromWire, type EdParagraph as Paragraph, type EdRun as Run, type EdShape as Shape, type EdSlide } from './ed-model.js';
import { EditJournal, JournalReplayError, type JournalEntry } from './edit-journal.js';
import type { ArrangeMode, DocProperties, Frame, LayoutInfo, RunFormat, ShapeClip, ShowSettingsSpec, TransitionSpec } from './edit-types.js';

/** The slide and the selected shape before a command (the session records them in the undo step). */
interface EditState { index: number; shapeId: string | null }

/** EMU por px a 96 dpi (`EMU_PER_PX` do modelo). */
const EMU_PER_PX = 9525;

/** Textos da superfície de edição (avisos dos placeholders vazios, como no app). */
const PROMPTS = {
  en: { title: 'Click to add title', subtitle: 'Click to add subtitle', text: 'Click to add text', picture: 'Picture', object: 'Content' },
  pt: { title: 'Clique para adicionar um título', subtitle: 'Clique para adicionar um subtítulo', text: 'Clique para adicionar texto', picture: 'Imagem', object: 'Conteúdo' },
  es: { title: 'Haz clic para agregar título', subtitle: 'Haz clic para agregar subtítulo', text: 'Haz clic para agregar texto', picture: 'Imagen', object: 'Contenido' },
};

/** Atributos das barras (o resto é do viewer). */
const CHROME_ATTRS = new Set(['topbar', 'bottombar', 'toolbar', 'hidden-commands', 'ribbon-engine']);

/** Formatação do texto da forma selecionada (estado dos botões da barra). */
export interface TextFormatState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  /** pontos */
  size?: number;
  font?: string;
  color?: string;
  align: 'l' | 'ctr' | 'r' | 'just';
  bullet: 'bullet' | 'number' | 'none';
}

/** O que a forma é e o que dá para fazer com ela. */
export interface ShapeInfo {
  index: number;
  id: string;
  name: string;
  kind: 'text' | 'shape' | 'picture' | 'table' | 'chart' | 'media' | 'line' | 'other';
  placeholder?: string;
  /** EMU */
  frame?: Frame;
  /** dá para editar o texto (duplo clique / F2) */
  text: boolean;
  /** dá para mover/redimensionar (não está num grupo) */
  movable: boolean;
}

/** Resultado de Localizar. */
export interface FindHit { slide: number; shape: number }

/** Uma animação da sequência principal do slide (leitura). */
export interface SlideAnimationInfo {
  /** passo (clique) — 0 é o primeiro */
  step: number;
  /** começa ao clicar, com o anterior ou após o anterior */
  trigger: 'click' | 'with' | 'after';
  /** entr | exit | emph | path | verb | mediacall */
  presetClass: string;
  presetId: number;
  shapeId?: string;
  shapeName?: string;
  /** duração (ms; -1 = repete até o fim do slide) */
  durMs: number;
  /** atraso a partir do início do passo (ms) */
  delayMs: number;
}

/**
 * <universal-slides> — webcomponent EDITOR de apresentações. Herda toda a
 * visualização do `<universal-slides-viewer>` (paint, navegação,
 * miniaturas, animações, transições, hyperlinks) e acrescenta a EDIÇÃO: texto
 * no lugar (duplo clique), slides (novo, duplicar, excluir, mover, ocultar,
 * layout, fundo, transição), formas (inserir caixa de texto, forma, imagem;
 * mover, redimensionar, preencher, contorno, ordem, excluir, hiperlink),
 * formatação do texto da forma, anotações, propriedades e desfazer/refazer.
 * The package, every edit, undo/redo and the save (with fonts) belong to the engine's editing session (uo-slides-editor.wasm,
 * `SlidesEditSession`) over the SAME deck the viewer paints; everything the element reads (selection, handles, hit tests, the
 * bars, layouts, properties, find) is a query of that session. A trap of the module is recovered from the journal
 * (`edit-journal.ts`: the base bytes + every call since, replayed on a fresh instance; `us-engine-error` then
 * `us-engine-recovered`). Record: core/docs/modules/uo-bindings.md "Slides Rust-only (as built)".
 *
 * Interface embutida OPCIONAL, como a do <universal-write>: `topbar`
 * (barra compacta estilo Google Slides ou `toolbar="ribbon"` estilo
 * PowerPoint, painel de miniaturas, anotações), `bottombar` (barra de status),
 * `lang`, `theme`, `hidden-commands`, `ribbon-look`/`ribbon-engine` (a ribbon desenhada pelo universal-ui: aparência e `dom` para a de DOM) e as contribuições dos plugins. Sem esses
 * atributos o elemento é só a área do slide, como antes.
 */
export class UniversalSlidesElement extends UniversalSlidesViewerElement {
  /** Editor inline da shape de texto (criado em `beginEditShape`). */
  private editor: HTMLDivElement | null = null;
  /** põe a caixa de edição de texto sobre a forma, na escala de agora */
  private placeEditor: (() => void) | null = null;
  private editingShape: { slide: number; shapeIdx: number } | null = null;

  /** Opção "incorporar fontes no arquivo" desta apresentação (lida do
   *  presentation.xml ao abrir; padrões do PowerPoint num deck sem a opção). */
  private fontEmbedding: FontEmbeddingSettings = { ...DEFAULT_EMBEDDING.slides };

  /** PowerPoint's "Maximum number of undos" (gate P1): 20 by default, 3 to 150. */
  private undoLevelsValue = 20;

  /** Forma selecionada (índice no slide atual) — só com a interface embutida. */
  private selected: number | null = null;
  /** Interface embutida ligada: seleção por clique, arrastar, alças, teclas. */
  private interactive = false;
  /** Zoom (1 = tamanho real a 96 dpi); null = ajustar à janela. */
  private zoomLevel: number | null = null;
  private pan = { x: 0, y: 0 };
  private deskCss = '#3c3c3c';
  /** Nome do documento (sem extensão) e onde o host o guarda. */
  private docName = '';
  /** @internal onde o host guarda o arquivo (Electron: caminho) — volta no saveFile. */
  documentPath: string | null = null;
  /** Integração opcional com o app hospedeiro (Electron/PWA) — ver UniversalSlidesHost. */
  appHost: UniversalSlidesHost | null = null;

  /** A link the viewer does not open itself (file:, paths, registered protocols): the host's openLink, else nothing. */
  protected override openOtherLink(url: string): void {
    const host = this.appHost;
    if (!host?.openLink || !url) return;
    try { void Promise.resolve(host.openLink(url)).catch(() => undefined); } catch { /* host error */ }
  }

  // ───────────────────────── the engine session ─────────────────────────
  // The PACKAGE is the engine's: every edit, undo/redo and the save (with fonts) go through the editing session of the wasm module
  // (`uo-slides-editor.wasm`) over the SAME deck the viewer paints (thumbnails, still slide, presentation). The answers name the
  // parts that changed (no copy of the package here); every read is a query of the session. Record: core/docs/modules/
  // uo-bindings.md "Slides Rust-only (as built)".
  /** the editing session (null while opening, recovering, or after a failure the journal could not repair) */
  private rx: SlidesEditSession | null = null;
  /** the editor's engine code (one per page, shared by every editor element): the load in progress and the loaded module */
  private static rxMod: Promise<typeof import('./rust-editor.js')> | null = null;
  private static rxLibShared: typeof import('./rust-editor.js') | null = null;
  private static rxVmShared: Awaited<ReturnType<UniversalSlidesViewerElement['loadRustEngine']>> | null = null;
  private get rxLib(): typeof import('./rust-editor.js') | null { return UniversalSlidesElement.rxLibShared; }
  private rxSeq = 0;
  private rxOpening: Promise<void> = Promise.resolve();
  /** the state the last answer gave (undo/redo, dirty, font option) */
  private rxState: EditResult['state'] | null = null;
  private static editorSource: LoadSlidesOptions | undefined;
  /** the recovery journal of the open session (`edit-journal.ts`) */
  private journal: EditJournal | null = null;
  /** a recovery in progress (the session died: the journal replays on a fresh instance) */
  private recovering: Promise<void> | null = null;
  /** the sessions recoveries replaced for the open presentation: a clip copied in one of them is a clip of this presentation */
  private pastSessions = new WeakSet<object>();

  /**
   * Where the engine comes from: with the editor on the page the configured .wasm must be the EDITOR's (`uo-slides-editor.wasm`,
   * which has everything of the viewer too — ONE module per page, the first load wins). Without it, the package's.
   */
  static override configureEngine(source: LoadSlidesOptions): void {
    super.configureEngine(source);
    UniversalSlidesElement.editorSource = source;
  }

  /**
   * Resolves when the open of the presentation in the engine finished (with or without success: `us-loaded` /
   * `us-engine-error`), or a recovery after a trap (`us-engine-recovered`).
   */
  override rustReady(): Promise<void> { return this.rxOpening; }

  /** The session in use, or null. A session the module took down with it (a trap) starts the recovery and answers null. */
  private rxLive(): SlidesEditSession | null {
    const s = this.rx;
    if (!s) return null;
    if (!s.freed) return s;
    this.rxStopped(new Error('uo-slides: the editor instance stopped'));
    return null;
  }

  /** A call into the session: a trap (or a module already dead) starts the recovery, then the error propagates. */
  private rxCall<T>(s: SlidesEditSession, f: () => T): T {
    try {
      return f();
    } catch (error) {
      if (s.freed && this.rx === s) this.rxStopped(error);
      throw error;
    }
  }

  /** the viewer's engine side (rust-engine.ts), loaded with the editor's; null until loaded */
  private get rxVm(): Awaited<ReturnType<UniversalSlidesViewerElement['loadRustEngine']>> | null { return UniversalSlidesElement.rxVmShared; }
  /** the slides read from the session (`slideAt`), by index; emptied at every answer that changed the package */
  private rxSlides: (EdSlide | null | undefined)[] = [];

  /** The editor's and the viewer's engine code (dynamic import; once). */
  private rxLoad(): Promise<typeof import('./rust-editor.js')> {
    const E = UniversalSlidesElement;
    return (E.rxMod ??= import('./rust-editor.js').then(async (lib) => {
      E.rxVmShared = await this.loadRustEngine();
      E.rxLibShared = lib;
      return lib;
    }).catch((e: unknown) => { E.rxMod = null; throw e; }));
  }

  /** The editor's code and .wasm load now (`loadPptx`/`newPresentation` then open synchronously). */
  private rxPreload(): Promise<void> {
    if (!this.wasmAvailable()) return Promise.resolve();
    return this.rxLoad().then((lib) => lib.preload(UniversalSlidesElement.editorSource)).catch(() => {});
  }

  /** The module is ready: opening and creating presentations is synchronous. */
  private rxReadyNow(): boolean {
    return !!this.rxLib && !!this.rxVm && this.rxLib.ready(UniversalSlidesElement.editorSource);
  }

  /**
   * Opens the presentation in the session. With the module ready, synchronously (throws for an invalid file, the current
   * presentation stays); before that (or a .ppt, whose converter is asynchronous) the open completes later: `rustReady()`
   * resolves, `us-loaded` goes out, a failure is `us-engine-error` (a module that cannot load shows the error box too).
   */
  private loadRx(bytes: Uint8Array): void {
    if (this.rxReadyNow()) {
      const s = this.rxLib!.openSessionSync(bytes, UniversalSlidesElement.editorSource);
      if (s) { this.installRx(s, bytes); return; }
    }
    const seq = ++this.rxSeq;
    this.rxOpening = (async () => {
      let lib: typeof import('./rust-editor.js');
      try {
        lib = await this.rxLoad();
        await lib.preload(UniversalSlidesElement.editorSource);
      } catch (error) {
        if (seq === this.rxSeq) this.engineUnavailable('loadFailed', error);
        return;
      }
      try {
        const s = await lib.openSession(bytes, UniversalSlidesElement.editorSource);
        if (seq !== this.rxSeq) { s.free(); return; }
        this.installRx(s, bytes);
      } catch (error) {
        if (seq !== this.rxSeq) return;
        this.dispatchEvent(new CustomEvent('us-engine-error', { detail: { engine: 'rust', error } }));
      }
    })();
  }

  /**
   * The open session becomes the element's presentation (the viewer paints through it). `journal`: a recovery (the session was
   * rebuilt from it): the slide, the selection and the font option stay, no `us-loaded`.
   */
  private installRx(s: SlidesEditSession, bytes: Uint8Array, journal?: EditJournal): void {
    const vm = this.rxVm!;
    s.setMirror(false);
    const lang = journal?.lang ?? this.textLang();
    const seed = journal?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0]!;
    if (!journal) {
      s.setTextLang(lang);
      s.setRandomSeed(seed);
      s.setUndoLevels(this.undoLevelsValue);
    }
    const rs = new vm.RustSlides({
      fontStack: this.fontStackFor,
      image: (part) => { const e = this.imageCache.get(part); return e?.ready ? e.img : null; },
      source: () => undefined,
      prepared: () => { if (this.isConnected) this.paint(); },
      fallbackFamilies: this.scriptFallbacksFor,
    });
    rs.adopt(s.doc as Parameters<RustSlides['adopt']>[0]);
    const prev = this.rx;
    this.rxSeq++;
    this.rx = s;
    this.rxState = s.state().state;
    this.rxSlides = [];
    this.journal = journal ?? new EditJournal(bytes, seed, lang);
    if (!journal) this.journal.baseLevels = this.undoLevelsValue;
    if (!journal) {
      this.fontEmbedding = { ...DEFAULT_EMBEDDING.slides };
      this.selected = null;
      this.pan = { x: 0, y: 0 };
      this.pastSessions = new WeakSet();
    }
    // the viewer drops the previous session's document; that session's editor goes here
    this.installRustDeck(bytes, rs, !!journal, this.rxState.index);
    if (journal) this.selectById(this.rxState.selected ?? null);
    prev?.free();
    this.notifyDirty();
  }

  /** Records a completed call in the journal; past its limits the journal folds into a new base (the session's package now). */
  private journalRecord(e: JournalEntry): void {
    const j = this.journal, s = this.rx;
    if (!j || !s) return;
    j.record(e);
    if (!j.full) return;
    try { j.checkpoint(s.save(), !!this.rxState?.dirty, this.undoLevelsValue); } catch { /* a dead session: the recovery replays what was recorded */ }
  }

  /**
   * The module stopped under the session (a trap here, or in another element of the page: one module per page). The presentation
   * is rebuilt on a fresh instance from the journal: the base bytes reopened, the recorded calls replayed (the call that met the
   * dead module never completed, so the state is the one before it). `us-engine-error` (`recovering: true`) now,
   * `us-engine-recovered` (`replayed`, `dropped`) when it is back; `rustReady()` resolves then. A replay that fails again
   * keeps the calls before the failing one; without a journal (or when even the base cannot open) the presentation is gone.
   */
  private rxStopped(error: unknown): void {
    if (this.recovering || !this.rx) return;
    const journal = this.journal;
    this.pastSessions.add(this.rx);
    if (this.editor) this.cancelEditShape();
    this.stopStageLater();
    this.disposeRx();
    this.dispatchEvent(new CustomEvent('us-engine-error', { detail: { engine: 'rust', error, recovering: !!journal } }));
    if (!journal) return;
    const seq = this.rxSeq;
    const run = this.recovering = (async () => {
      const total = journal.entries.length;
      try {
        const lib = await this.rxLoad();
        for (let attempt = 0; attempt < 3; attempt++) {
          await lib.preload(UniversalSlidesElement.editorSource);
          const s = await lib.openSession(journal.base, UniversalSlidesElement.editorSource);
          if (seq !== this.rxSeq) { s.free(); return; }
          s.setMirror(false);
          s.setTextLang(journal.lang);
          s.setRandomSeed(journal.seed);
          try {
            journal.replay(s);
          } catch (e) {
            s.free();
            // the calls before the one that failed are good: keep them and try again on a fresh instance
            if (!(e instanceof JournalReplayError) || attempt === 2) throw e;
            journal.truncate(e.at);
            continue;
          }
          this.installRx(s, journal.base, journal);
          this.dispatchEvent(new CustomEvent('us-engine-recovered', {
            detail: { engine: 'rust', replayed: journal.entries.length, dropped: total - journal.entries.length },
          }));
          return;
        }
      } catch (e) {
        if (seq !== this.rxSeq) return;
        this.dispatchEvent(new CustomEvent('us-engine-error', { detail: { engine: 'rust', error: e, recovering: false } }));
      }
    })().finally(() => { if (this.recovering === run) this.recovering = null; });
    this.rxOpening = run;
  }

  /** Drops the session (the viewer drops the document; the session drops the editor). */
  private disposeRx(): void {
    this.rxSeq++;
    const s = this.rx;
    this.rx = null;
    this.rxState = null;
    this.rxSlides = [];
    this.journal = null;
    if (s) {
      this.adoptRust(null);
      s.free();
    }
  }

  /** Slide `i` read from the session (kept until the next change of the package), or undefined. */
  private rxSlide(i: number): EdSlide | undefined {
    // a session the module took down: the read starts the recovery (as any call does) and answers nothing
    const s = this.rxLive();
    if (!s || i < 0) return undefined;
    let v = this.rxSlides[i];
    if (v === undefined) {
      try {
        const a = s.query({ t: 'slide', i });
        v = a.t === 'slide' ? slideFromWire(a) : null;
      } catch { v = null; }
      this.rxSlides[i] = v;
    }
    return v ?? undefined;
  }

  /** Slide `i` as the editor reads it. */
  private slideAt(i: number): EdSlide | undefined { return this.rxSlide(i); }

  /** Number of slides of the open presentation. */
  private slideTotal(): number { return this.rx ? this.slideCount() : 0; }

  /** Slide `i` exists. */
  private hasSlide(i: number): boolean { return !!this.rx && i >= 0 && i < this.slideTotal(); }

  /** A presentation is open. */
  private hasDoc(): boolean { return this.rx !== null; }

  /** Width and height of the slide in EMU (16:9 without a presentation). */
  private slideEmu(): { w: number; h: number } {
    return (this.rx ? this.slideSize() : null) ?? { w: 12192000, h: 6858000 };
  }

  /**
   * An answer: what changed in the package (names only) drops the slides read, the pictures of media parts and the notes; the
   * current slide and the selection come from the session; a command that failed THROWS after that (the package stayed).
   */
  private rxSync(r: EditResult, label: string | null): boolean {
    const changed = r.changes.length > 0;
    this.rxState = r.state;
    if (changed) {
      // a new media part with a name that may have been used before (undo): decode it again
      for (const c of r.changes) if (c.name.startsWith('ppt/media/')) this.imageCache.delete(c.name);
      this.rxSlides = [];
      this.rustDeckChanged(r.state.index);
    } else {
      this.index = Math.max(0, Math.min(r.state.index, Math.max(0, this.slideTotal() - 1)));
    }
    this.selectById(r.state.selected ?? null);
    if (r.outcome.t === 'err') { this.paint(); throw new Error(r.outcome.v); }
    if (changed && label) this.afterEdit(label);
    return changed;
  }

  /** The UI state before a command (current slide, selected shape): the session keeps it in the undo step. */
  private rxUi(s: SlidesEditSession): void {
    const ui = this.editState();
    const r = this.rxCall(s, () => s.setUi(this.index, ui.shapeId));
    this.rxState = r.state;
    this.journalRecord({ k: 'ui', index: this.index, shape: ui.shapeId });
  }

  /** An editing command: the answer, already applied; throws when the command failed. */
  private rxRun(s: SlidesEditSession, op: Op, label: string, record?: Partial<Extract<JournalEntry, { k: 'op' }>>): EditResult {
    if (this.editor && label !== 'typing') this.commitEditShape();
    this.rxUi(s);
    const r = this.rxCall(s, () => s.apply(op));
    // a command that failed left the package as it was: nothing to replay
    if (r.outcome.t === 'ok') this.journalRecord({ ...record, k: 'op', op });
    this.rxSync(r, label);
    return r;
  }

  private readonly colorScheme: ColorSchemeWatcher;

  constructor() {
    super();
    // Double-click sobre uma shape de texto entra em modo edição. Single click
    // só dá foco (NUNCA avança o slide — o usuário tem teclado/chrome p/ isso).
    this.canvas.addEventListener('dblclick', this.onDblClick);
    this.badge.classList.add('us-badge');
    this.colorScheme = new ColorSchemeWatcher(this.host, this, (theme) => {
      this.readDesk();
      this.paint();
      this.dispatchEvent(new CustomEvent('us-theme-change', { detail: { theme } }));
    });
    // superfície de edição (só com a interface embutida): captura antes do viewer
    this.wrap.addEventListener('pointerdown', this.onSurfaceDown, true);
    this.wrap.addEventListener('mousemove', this.onSurfaceHover, true);
    this.wrap.addEventListener('click', this.onSurfaceClick, true);
    this.wrap.addEventListener('dblclick', this.onSurfaceDblClick, true);
    this.wrap.addEventListener('keydown', this.onSurfaceKey, true);
    this.wrap.addEventListener('wheel', this.onSurfaceWheel, { capture: true, passive: false });
  }

  // ───────────────────────── atributos e ciclo de vida ─────────────────────────

  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, ...CHROME_ATTRS, 'ribbon-look', 'theme'];
  }

  override attributeChangedCallback(name: string, oldV: string | null, newV: string | null): void {
    if (name === 'theme') { this.applyColorScheme(); return; }
    if (name === 'ribbon-look') { if (oldV !== newV) this.chromeRelayout?.(); return; }
    if (CHROME_ATTRS.has(name)) { if (this.isConnected) void this.updateChrome(); return; }
    super.attributeChangedCallback(name, oldV, newV);
    if (name === 'lang' && this.isConnected && this.chromeActive()) void this.updateChrome();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    UniversalSlidesElement.registry.connect(this);
    this.applyColorScheme();
    this.unsubscribeChromeLang ??= onBrowserLangChange(() => { if (!this.hasAttribute('lang') && this.chromeActive()) void this.updateChrome(); });
    if (this.chromeActive()) void this.updateChrome();
  }

  /** The editor's module (`uo-slides-editor.wasm`) loads when the element connects; `src` waits for it. */
  protected override preloadRust(): Promise<void> { return this.rxPreload(); }

  /** The editor opens presentations in its own session (the viewer's loader stays out of it). */
  protected override opensOwnDecks(): boolean { return false; }

  /** The module stopped under the session (seen by a paint or a count): the journal recovery. */
  protected override rustStopped(error: unknown): void { this.rxStopped(error); }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    UniversalSlidesElement.registry.disconnect(this);
    this.unsubscribeChromeLang?.();
    this.unsubscribeChromeLang = null;
    if (this.chromeLoaded) void import('./chrome.js').then((m) => { if (!this.isConnected) m.teardownChrome(this); });
  }

  private unsubscribeChromeLang: (() => void) | null = null;

  /** Barra superior (menus/ferramentas, painel de miniaturas e anotações). */
  get topbar(): boolean { return this.hasAttribute('topbar'); }
  set topbar(v: boolean) { this.toggleAttribute('topbar', v); }
  /** Barra de status (slide n de N, anotações, modos de exibição, zoom). */
  get bottombar(): boolean { return this.hasAttribute('bottombar'); }
  set bottombar(v: boolean) { this.toggleAttribute('bottombar', v); }

  private chromeActive(): boolean { return this.topbar || this.bottombar; }

  private chromeReq = 0;
  private chromeLoaded = false;
  private chromeSync: (() => void) | null = null;
  private chromeRelayout: (() => void) | null = null;

  /** (Re)monta as barras conforme os atributos (carregadas sob demanda). */
  private async updateChrome(): Promise<void> {
    const req = ++this.chromeReq;
    if (!this.chromeActive()) {
      if (!this.chromeLoaded) return;
      const m = await import('./chrome.js');
      if (req === this.chromeReq) m.teardownChrome(this);
      return;
    }
    const m = await import('./chrome.js');
    if (req !== this.chromeReq || !this.isConnected) return;
    const ribbonEngine = await m.prepareSlidesRibbon(this);
    if (req !== this.chromeReq || !this.isConnected) return;
    this.chromeLoaded = true;
    const lang = uiLang(this);
    const handle = m.setupChrome(this, {
      topbar: this.topbar, bottombar: this.bottombar, lang,
      contributions: this.toolbarContributions(lang, m.barKit), ribbonEngine,
    });
    this.chromeSync = handle.sync;
    this.chromeRelayout = handle.relayoutBar;
    this.chromeNotice = handle.setNotice;
    if (this.noticeState) handle.setNotice(this.noticeState.el, this.noticeState.tone);
  }

  private chromeNotice: ((el: HTMLElement | null, tone?: 'info' | 'warning' | 'error') => void) | null = null;
  private noticeState: { el: HTMLElement; tone: 'info' | 'warning' | 'error' } | null = null;

  /**
   * Faixa de aviso do hospedeiro, entre a linha de título/menus e as
   * ferramentas (como o <universal-write>). Sobrevive à troca de barra e de
   * idioma; só aparece com `topbar`. `null` tira o aviso.
   */
  setNotice(el: HTMLElement | null, options: { tone?: 'info' | 'warning' | 'error' } = {}): void {
    this.noticeState = el ? { el, tone: options.tone ?? 'info' } : null;
    this.chromeNotice?.(el, options.tone);
  }

  /** Elemento do aviso atual (setNotice), ou null. */
  get notice(): HTMLElement | null { return this.noticeState?.el ?? null; }

  /** @internal as barras montaram/desmontaram: superfície de edição e tema. */
  setChromeMounted(on: boolean): void {
    this.interactive = on;
    if (on) { this.colorScheme.connect(); this.readDesk(); } else {
      this.colorScheme.disconnect();
      this.deskCss = '#3c3c3c';
      this.selected = null;
      this.chromeSync = null;
      this.chromeRelayout = null;
      this.chromeNotice = null;
      this.zoomLevel = null;
    }
    this.resize();
    this.paint();
  }

  /** @internal partes do shadow DOM que as barras rearranjam. */
  chromeParts(): { root: ShadowRoot; wrap: HTMLDivElement; canvas: HTMLCanvasElement } {
    return { root: this.host, wrap: this.wrap, canvas: this.canvas };
  }

  /** Lê a cor da mesa (fundo do palco, `--us-desk`) para o canvas. */
  private readDesk(): void {
    if (!this.interactive || typeof getComputedStyle !== 'function') return;
    const v = getComputedStyle(this.wrap).backgroundColor;
    if (v && v !== 'rgba(0, 0, 0, 0)' && v !== 'transparent') this.deskCss = v;
  }

  protected override deskColor(): string { return this.interactive ? this.deskCss : super.deskColor(); }

  // ───────────────────────── claro/escuro ─────────────────────────

  /** Tema efetivo da interface ('light' | 'dark'), pelo `color-scheme` do contexto ou `theme`. */
  get effectiveTheme(): ColorScheme {
    return this.colorScheme.connected ? this.colorScheme.scheme : this.colorScheme.refresh();
  }

  private uiColorMode: string | null = null;

  /** @internal barras: a escolha do menu Exibir › Tema (null = herdar o contexto). */
  setUiColorMode(mode: string | null): void {
    this.uiColorMode = mode;
    this.applyColorScheme();
  }

  /** `theme` (ou a escolha do menu) → `color-scheme` no host; `auto`/ausente herda. */
  private applyColorScheme(): void {
    const attr = this.getAttribute('theme');
    const m = attr !== null ? attr : this.uiColorMode;
    const t = themeMode(m);
    forceColorScheme(this.host, t === 'auto' ? null : t);
    if (this.colorScheme.connected) this.colorScheme.refresh();
  }

  // ───────────────────────── plugins ─────────────────────────

  private static readonly registry = new PluginRegistry<UniversalSlidesPlugin, UniversalSlidesElement>({
    name: 'universal-slides',
    install: (el, plugin) => {
      if (el.plugins.has(plugin.id)) return false;
      el.use(plugin);
      return true;
    },
    uninstall: (el, plugin) => { if (el.plugins.get(plugin.id) === plugin) el.unuse(plugin.id); },
  });

  /** Registra um plugin para TODAS as instâncias (como o `Quill.register`). */
  static register(plugin: UniversalSlidesPlugin): void { UniversalSlidesElement.registry.register(plugin); }

  /** Tira um plugin do registro global e das instâncias que o receberam por ele. */
  static unregister(id: string): boolean { return UniversalSlidesElement.registry.unregister(id); }

  private plugins = new Map<string, UniversalSlidesPlugin>();
  private pluginCleanups = new Map<string, () => void>();

  /** Instala um plugin nesta instância. */
  use(plugin: UniversalSlidesPlugin): void {
    if (!plugin.id.trim()) throw new Error('plugin.id is required');
    if (this.plugins.has(plugin.id)) throw new Error(`plugin already installed: ${plugin.id}`);
    this.plugins.set(plugin.id, plugin);
    try {
      const cleanup = plugin.setup?.({ editor: this });
      if (cleanup) this.pluginCleanups.set(plugin.id, cleanup);
    } catch (error) {
      this.plugins.delete(plugin.id);
      throw error;
    }
    if (plugin.toolbar && this.chromeSync) void this.updateChrome();
    this.dispatchEvent(new CustomEvent('us-plugin-added', { detail: { id: plugin.id } }));
  }

  /** Remove o plugin (e os itens dele nas barras). */
  unuse(id: string): boolean {
    const plugin = this.plugins.get(id);
    if (!plugin) return false;
    try { this.pluginCleanups.get(id)?.(); } finally {
      this.pluginCleanups.delete(id);
      this.plugins.delete(id);
    }
    if (plugin.toolbar && this.chromeSync) void this.updateChrome();
    this.dispatchEvent(new CustomEvent('us-plugin-removed', { detail: { id } }));
    return true;
  }

  pluginIds(): string[] { return [...this.plugins.keys()]; }

  private toolbarContributions(lang: UiLang, ui: UniversalSlidesBarKit): BarContribution[] {
    const out: BarContribution[] = [];
    const kit: UniversalSlidesBarKit = { ...ui, createBarButton: (o) => ui.createBarButton({ lang, ...o }) };
    for (const plugin of this.plugins.values()) {
      if (!plugin.toolbar) continue;
      try { out.push(plugin.toolbar({ editor: this, lang, theme: this.effectiveTheme, ui: kit })); } catch (e) {
        console.warn(`[universal-slides] plugin "${plugin.id}": toolbar failed`, e);
      }
    }
    return out;
  }

  private hiddenCommandList: readonly string[] | null = null;

  /**
   * Ids ocultos nas barras, menus e atalhos — comandos (`new`, `open`,
   * `print`…), menus (`file`), grupos e guias. Atributo `hidden-commands`
   * (vírgula ou espaço) ou esta propriedade.
   */
  get hiddenCommands(): readonly string[] {
    return this.hiddenCommandList ?? (this.getAttribute('hidden-commands') ?? '').split(/[\s,]+/).filter(Boolean);
  }

  set hiddenCommands(ids: readonly string[]) {
    this.hiddenCommandList = [...ids];
    if (this.chromeActive() && this.isConnected) void this.updateChrome();
  }

  // ───────────────────────── documento ─────────────────────────

  /**
   * Opens a presentation in the editing session. With the module ready it opens at once (a file the engine refuses THROWS and the
   * current presentation stays); before that, or for a `.ppt`, it opens when the module arrives (`rustReady()`, `us-loaded` or
   * `us-engine-error`).
   */
  override loadPptx(bytes: Uint8Array): void {
    if (this.editor) this.cancelEditShape();
    if (!this.wasmAvailable()) { super.loadPptx(bytes); return; }
    this.loadRx(bytes);
  }

  /**
   * Abre uma apresentação como o Arquivo › Abrir das barras: carrega, dá o
   * nome (título) e guarda onde o host a mantém (`path`, para "Salvar").
   * .ppt é convertido para .pptx. Lança se os bytes não são uma apresentação.
   */
  openPresentation(bytes: Uint8Array, opts: { name?: string; path?: string | null } = {}): void {
    this.loadPptx(bytes);
    this.documentPath = opts.path ?? null;
    this.documentName = (opts.name ?? '').replace(/\.(pptx|pptm|ppsx|ppsm|potx|ppt|pps)$/i, '');
  }

  /**
   * A new blank presentation (one empty title slide): the engine's blank deck (`uo_slides_editor_blank`), at once with the module
   * ready, else when it arrives (`rustReady()`).
   */
  newPresentation(opts: { aspect?: '16:9' | '4:3' } = {}): void {
    this.documentPath = null;
    this.documentName = '';
    if (!this.wasmAvailable()) { this.engineUnavailable('noWasm', new Error('WebAssembly is not available')); return; }
    const o = { wide: (opts.aspect ?? '16:9') === '16:9', lang: this.textLang(), now: new Date().toISOString().replace(/\.\d+Z$/, 'Z') };
    if (this.rxReadyNow()) { this.loadRx(this.rxLib!.blankBytesSync(o, UniversalSlidesElement.editorSource)); return; }
    const seq = ++this.rxSeq;
    this.rxOpening = (async () => {
      let lib: typeof import('./rust-editor.js');
      try {
        lib = await this.rxLoad();
        await lib.preload(UniversalSlidesElement.editorSource);
      } catch (error) {
        if (seq === this.rxSeq) this.engineUnavailable('loadFailed', error);
        return;
      }
      try {
        const bytes = await lib.blankBytes(o, UniversalSlidesElement.editorSource);
        if (seq !== this.rxSeq) return;
        const outer = this.rxOpening;
        this.loadRx(bytes);
        // the open went asynchronous after all (the module died meanwhile): this one resolves with it
        if (this.rxOpening !== outer) await this.rxOpening;
      } catch (error) {
        if (seq !== this.rxSeq) return;
        this.dispatchEvent(new CustomEvent('us-engine-error', { detail: { engine: 'rust', error } }));
      }
    })();
  }

  /** Nome da apresentação (sem extensão) — o título das barras e o nome sugerido ao salvar. */
  get documentName(): string { return this.docName; }
  set documentName(v: string) {
    if (v === this.docName) return;
    this.docName = v;
    this.dispatchEvent(new CustomEvent('us-title-change', { detail: { name: v } }));
  }

  /** Há alterações não salvas (desde a abertura ou o último `markClean()`). */
  isDirty(): boolean {
    if (!this.rxLive() || !this.rxState) return false;
    return !!this.rxState.dirty || !!this.journal?.baseDirty;
  }

  /** O documento foi salvo pelo hospedeiro: o estado atual passa a ser o "limpo". */
  markClean(): void {
    const s = this.rxLive();
    if (s) {
      this.rxState = this.rxCall(s, () => s.markClean()).state;
      this.journalRecord({ k: 'clean' });
    }
    this.notifyDirty();
  }

  private lastDirty = false;
  private notifyDirty(): void {
    const d = this.isDirty();
    if (d === this.lastDirty) return;
    this.lastDirty = d;
    this.dispatchEvent(new CustomEvent('us-dirty', { detail: { dirty: d } }));
  }

  /** Idioma gravado no texto novo (`lang` dos runs): o da interface. */
  private textLang(): string { return uiLocale(uiLang(this)); }

  /**
   * PowerPoint's "Maximum number of undos" (File > Options > Advanced): how many steps Undo can walk back. 20 by default, as
   * PowerPoint; clamped to PowerPoint's range 3-150. Lowering it drops the oldest steps at once. Kept across presentations.
   */
  get undoLevels(): number { return this.undoLevelsValue; }
  set undoLevels(n: number) {
    const v = Math.min(150, Math.max(3, Math.trunc(Number(n)) || 20));
    this.undoLevelsValue = v;
    const s = this.rxLive();
    if (s) {
      this.rxState = this.rxCall(s, () => s.setUndoLevels(v)).state;
      this.journalRecord({ k: 'levels', n: v });
      this.notifyDirty();
    }
  }

  // ───────────────────────── fontes no arquivo ─────────────────────────

  /** Opção "incorporar fontes no arquivo" desta apresentação. */
  getFontEmbedding(): FontEmbeddingSettings {
    if (this.rx && this.rxState) return { ...this.fontEmbedding, embed: !!this.rxState.embed, subset: !!this.rxState.subset };
    return { ...this.fontEmbedding };
  }

  /** Muda a opção (vale no próximo `savePptx`). */
  setFontEmbedding(settings: Partial<FontEmbeddingSettings>): void {
    this.fontEmbedding = { ...this.fontEmbedding, ...settings };
    const s = this.rxLive();
    if (s) {
      const o: { embed?: boolean; subset?: boolean } = {};
      if (settings.embed !== undefined) o.embed = settings.embed;
      if (settings.subset !== undefined) o.subset = settings.subset;
      this.rxState = this.rxCall(s, () => s.setFontEmbedding(o)).state;
      this.journalRecord({ k: 'fonts', o });
    }
    this.notifyDirty();
  }

  /**
   * The .pptx bytes with the font option applied: the engine plans and writes the embedded faces (the files come from the one
   * resolver, the rule of `planFontEmbedding`); the rest of the package byte for byte. On: adds the used families not yet in the
   * file (the 4 variants, as PowerPoint); off: removes the embedded ones. What was left out goes in `us-font-embedding`.
   */
  async savePptx(): Promise<Uint8Array> {
    if (!this.hasDoc()) throw new Error('No presentation loaded');
    if (this.editor) this.commitEditShape();
    const s = this.rxLive();
    if (!s) throw new Error(this.recovering ? 'uo-slides: the presentation is being recovered after an engine failure' : 'No presentation loaded');
    // phase 1 (the faces the plan needs), the files from the resolver, phase 2 (the package with them)
    const req = this.rxCall(s, () => s.fontRequests());
    const faces = await this.rxLib!.answerFontRequests(this.fontResolver, req.requests);
    if (this.rx !== s || s.freed) throw new Error('uo-slides: the presentation changed during the save');
    const out = this.rxCall(s, () => s.saveWithFonts(faces));
    this.dispatchEvent(new CustomEvent('us-font-embedding', {
      detail: {
        embedded: out.embedded,
        skipped: out.skipped.map((k) => ({ family: k.family, reason: k.reason === 'alreadyEmbedded' ? 'already-embedded' : k.reason })),
      },
    }));
    return out.bytes;
  }

  /** O editor tem a própria interface: sem a barra de controles do viewer. */
  protected override controlsBuiltIn(): boolean { return false; }

  /** O editor mostra os slides ocultos (miniatura esmaecida, Slide › Mostrar). */
  protected override skipHiddenSlides(): boolean { return false; }

  protected override isEditing(): boolean { return this.editingShape !== null; }

  protected override suppressTextIdx(): number | undefined {
    return this.editingShape && this.editingShape.slide === this.index
      ? this.editingShape.shapeIdx
      : undefined;
  }

  override selectSlide(i: number): void {
    if (this.editingShape) this.commitEditShape();
    if (i !== this.index) this.selected = null;
    super.selectSlide(i);
  }

  // ───────────────────────── edição: passo de desfazer ─────────────────────────

  private editState(): EditState {
    const sh = this.selected !== null ? this.slideAt(this.index)?.shapes[this.selected] : undefined;
    return { index: this.index, shapeId: sh && !sh.inherited ? sh.id : null };
  }

  /** Seleciona pelo id da forma no slide atual (depois de reler o modelo). */
  private selectById(id: string | null): void {
    if (id === null) { this.selected = null; return; }
    const i = this.slideAt(this.index)?.shapes.findIndex((s) => !s.inherited && s.id === id) ?? -1;
    this.selected = i >= 0 ? i : null;
  }

  private afterEdit(kind: string): void {
    this.paint();
    this.dispatchEvent(new CustomEvent('us-change', { detail: { kind, index: this.index } }));
    this.notifyDirty();
  }

  canUndo(): boolean { return this.rxLive() && this.rxState ? !!this.rxState.canUndo : false; }
  canRedo(): boolean { return this.rxLive() && this.rxState ? !!this.rxState.canRedo : false; }

  /** motor Rust: desfazer/refazer na sessão; a resposta traz as partes de volta e o slide/seleção do passo. */
  private rxHistory(s: SlidesEditSession, redo: boolean): void {
    if (this.editor) this.commitEditShape();
    this.rxUi(s);
    const r = this.rxCall(s, () => (redo ? s.redo() : s.undo()));
    this.journalRecord({ k: redo ? 'redo' : 'undo' });
    if (r.outcome.t === 'ok' && r.outcome.v.t === 'bool' && !r.outcome.v.v) { this.rxSync(r, null); return; }
    // the whole presentation is read again
    for (const c of r.changes) if (c.name.startsWith('ppt/media/')) this.imageCache.delete(c.name);
    this.rxState = r.state;
    this.rxSlides = [];
    this.rustDeckChanged(r.state.index);
    this.selectById(r.state.selected ?? null);
    this.afterEdit(redo ? 'redo' : 'undo');
    this.dispatchEvent(new CustomEvent('us-slide', { detail: { index: this.index } }));
  }

  /** Desfaz a última edição. */
  undo(): void {
    const s = this.rxLive();
    if (s) this.rxHistory(s, false);
  }

  /** Refaz a edição desfeita. */
  redo(): void {
    const s = this.rxLive();
    if (s) this.rxHistory(s, true);
  }

  // ───────────────────────── slides ─────────────────────────

  /** Layouts da apresentação (de todos os masters). */
  getLayouts(): LayoutInfo[] {
    const rs = this.rxLive();
    if (!rs) return [];
    const a = this.rxCall(rs, () => rs.query({ t: 'layouts' }));
    return a.t === 'layouts' ? a.v.map((l) => ({ path: l.path, master: l.master, name: l.name, type: l.type })) : [];
  }

  /** Layout (caminho da parte) do slide `i`. */
  getSlideLayout(i = this.index): string | undefined {
    const rs = this.rxLive();
    if (!rs) return undefined;
    const a = this.rxCall(rs, () => rs.query({ t: 'slideLayout', i }));
    return a.t === 'layout' ? a.value : undefined;
  }

  /**
   * Slide novo DEPOIS do atual, a partir de `layout` (caminho; padrão: o
   * layout do slide atual — depois de um Slide de Título, o "Título e
   * Conteúdo", como o app). Vira o slide atual; devolve o índice.
   */
  addSlide(layout?: string): number {
    if (!this.hasDoc()) { this.newPresentation(); if (!this.hasDoc()) return -1; }
    const at = this.slideTotal() ? this.index + 1 : 0;
    const path = layout ?? this.defaultNewLayout();
    if (!path) return -1;
    const rs = this.rxLive();
    if (!rs) return -1;
    this.rxRun(rs, { t: 'addSlide', layout: path }, 'newSlide');
    this.dispatchEvent(new CustomEvent('us-slide', { detail: { index: this.index } }));
    return at;
  }

  private defaultNewLayout(): string | undefined {
    const layouts = this.getLayouts();
    const cur = this.getSlideLayout();
    const info = layouts.find((l) => l.path === cur);
    if (info?.type === 'title') {
      const next = layouts.find((l) => l.master === info.master && l.type === 'obj') ?? layouts.find((l) => l.master === info.master && l.type === 'tx');
      if (next) return next.path;
    }
    return cur ?? layouts.find((l) => l.type === 'obj')?.path ?? layouts[0]?.path;
  }

  /** Duplica o slide `i` (com as anotações) logo depois dele. Devolve o índice da cópia. */
  duplicateSlide(i = this.index): number {
    if (!this.hasSlide(i)) return -1;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'duplicateSlide', i }, 'duplicateSlide');
    this.dispatchEvent(new CustomEvent('us-slide', { detail: { index: this.index } }));
    return i + 1;
  }

  /** Exclui o slide `i`. */
  deleteSlide(i = this.index): void {
    if (!this.hasSlide(i)) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'deleteSlide', i }, 'deleteSlide');
    this.dispatchEvent(new CustomEvent('us-slide', { detail: { index: this.index } }));
  }

  /** Move o slide de `from` para `to`. */
  moveSlide(from: number, to: number): void {
    if (from === to || !this.hasSlide(from) || to < 0 || to >= this.slideTotal()) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'moveSlide', from, to }, 'moveSlide');
    this.dispatchEvent(new CustomEvent('us-slide', { detail: { index: this.index } }));
  }

  /** Slide oculto na apresentação? */
  isSlideHidden(i = this.index): boolean { return !!this.slideAt(i)?.timing?.hidden; }

  /** Oculta/mostra o slide na apresentação. */
  setSlideHidden(hidden: boolean, i = this.index): void {
    if (!this.hasSlide(i)) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'setSlideHidden', i, hidden }, 'hideSlide');
  }

  /** Troca o layout do slide. */
  setSlideLayout(layout: string, i = this.index): void {
    if (!this.hasSlide(i)) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'setSlideLayout', i, layout }, 'layout');
  }

  /** Fundo sólido do slide (`null` volta a herdar). `'all'` aplica a todos. */
  setSlideBackground(color: string | null, i: number | 'all' = this.index): void {
    const rs = this.rxLive();
    if (rs) {
      this.rxRun(rs, { t: 'setSlideBackground', target: i === 'all' ? { t: 'all' } : { t: 'slide', v: i }, ...(color !== null ? { color } : {}) }, 'background');
    }
  }

  /** Transição de entrada do slide `i` (null se não houver). */
  getSlideTransition(i = this.index): TransitionSpec | null {
    const t = this.slideAt(i)?.timing?.transition;
    if (!t || t.type === 'none' && t.advTmMs === undefined && t.advClick) return null;
    const spec: TransitionSpec = { type: t.type, advanceOnClick: t.advClick };
    const dir = t.attrs['dir'];
    if (dir) spec.dir = dir;
    if (t.advTmMs !== undefined) spec.advanceAfterMs = t.advTmMs;
    spec.speed = t.durMs >= 1000 ? 'slow' : t.durMs >= 700 ? 'med' : 'fast';
    return spec;
  }

  /** Grava a transição (`null` tira) no slide `i` ou em todos (`'all'`). */
  setSlideTransition(t: TransitionSpec | null, i: number | 'all' = this.index): void {
    const rs = this.rxLive();
    if (rs) {
      this.rxRun(rs, { t: 'setSlideTransition', target: i === 'all' ? { t: 'all' } : { t: 'slide', v: i }, ...(t ? { spec: t } : {}) }, 'transition');
    }
  }

  /** Tamanho do slide em EMU (16:9 padrão sem apresentação). */
  getSlideSize(): { width: number; height: number } {
    const s = this.slideEmu();
    return { width: s.w, height: s.h };
  }

  /** Largura ÷ altura do slide. */
  getSlideAspect(): number {
    const s = this.getSlideSize();
    return s.width / s.height;
  }

  /** Cor de fundo própria do slide (`null` = herda do layout/master ou não é cor sólida). */
  getSlideBackgroundColor(i = this.index): string | null {
    const bg = this.slideAt(i)?.bg;
    return bg?.type === 'solid' && bg.color ? bg.color : null;
  }

  /**
   * Animações do slide (sequência principal, em ordem), só para LEITURA: o
   * editor reproduz e visualiza as animações do arquivo, mas não as cria nem edita.
   */
  getSlideAnimations(i = this.index): SlideAnimationInfo[] {
    const timing = this.slideAt(i)?.timing;
    const shapes = this.slideAt(i)?.shapes ?? [];
    const out: SlideAnimationInfo[] = [];
    timing?.steps.forEach((st, k) => st.effects.forEach((e, j) => {
      const sh = e.target ? shapes.find((s) => !s.inherited && s.id === e.target!.spid) : undefined;
      const trigger: SlideAnimationInfo['trigger'] = e.nodeType === 'withEffect' ? 'with' : e.nodeType === 'afterEffect' ? 'after'
        : e.nodeType === 'clickEffect' ? 'click' : j === 0 ? (st.auto ? 'after' : 'click') : 'with';
      out.push({
        step: k, trigger, presetClass: e.presetClass, presetId: e.presetId,
        durMs: Number.isFinite(e.durMs) ? e.durMs : -1, delayMs: e.startMs,
        ...(e.target ? { shapeId: e.target.spid } : {}), ...(sh ? { shapeName: sh.name } : {}),
      });
    }));
    return out;
  }

  /** "Configurar apresentação" gravado no arquivo. */
  getShowSettings(): Required<ShowSettingsSpec> {
    const s = (this.rx ? this.rustSession()?.document?.showSettings() : null) ?? {};
    return { loop: !!s.loop, useTimings: s.useTimings ?? true, showAnimation: s.showAnimation ?? true, kiosk: !!s.kiosk };
  }

  setShowSettings(s: ShowSettingsSpec): void {
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'setShowSettings', ...s }, 'showSettings');
  }

  // ───────────────────────── seleção ─────────────────────────

  /** Forma selecionada (índice no slide atual) ou null. */
  getSelectedShape(): number | null { return this.selected; }

  /** Seleciona uma forma do slide atual (null tira a seleção). */
  selectShape(i: number | null): void {
    if (this.editor) this.commitEditShape();
    const sh = i !== null ? this.slideAt(this.index)?.shapes[i] : undefined;
    const next = sh && selectable(sh) ? i : null;
    if (next === this.selected) return;
    this.selected = next;
    this.paint();
    this.dispatchEvent(new CustomEvent('us-selection', { detail: { index: this.index, shape: next } }));
  }

  /** Forma alvo das ações: a que está sendo editada ou a selecionada. */
  private target(i?: number): { shape: Shape; index: number } | null {
    const idx = i ?? this.editingShape?.shapeIdx ?? this.selected;
    if (idx === null || idx === undefined) return null;
    const shape = this.slideAt(this.index)?.shapes[idx];
    return shape && !shape.inherited ? { shape, index: idx } : null;
  }

  /** O que a forma `i` (padrão: a selecionada) é e o que dá para fazer com ela. */
  getShapeInfo(i?: number): ShapeInfo | null {
    const t = this.target(i);
    if (!t) return null;
    const sh = t.shape;
    const kind: ShapeInfo['kind'] = sh.media ? 'media' : sh.image && !sh.txBody ? 'picture' : sh.table ? 'table' : sh.chartXml ? 'chart'
      : sh.geom === 'line' || sh.geom?.startsWith('straightConnector') ? 'line' : sh.txBody && (sh.isTextBox || sh.phType !== undefined || sh.phIdx !== undefined) ? 'text'
        : sh.dgmId ? 'other' : 'shape';
    const info: ShapeInfo = {
      index: t.index, id: sh.id, name: sh.name, kind,
      text: kind === 'text' || kind === 'shape',
      movable: !sh.groupIds?.length && !!sh.xfrm,
    };
    if (sh.phType !== undefined || sh.phIdx !== undefined) info.placeholder = sh.phType ?? 'obj';
    if (sh.xfrm) info.frame = { x: sh.xfrm.x, y: sh.xfrm.y, cx: sh.xfrm.cx, cy: sh.xfrm.cy };
    return info;
  }

  /** Formatação do texto da forma (o 1º run com texto e o 1º parágrafo). */
  getTextFormat(i?: number): TextFormatState | null {
    const t = this.target(i);
    const body = t?.shape.txBody;
    if (!body) return null;
    const para: Paragraph | undefined = body.paragraphs.find((p) => p.runs.some((r) => r.text)) ?? body.paragraphs[0];
    const run: Run | undefined = para?.runs.find((r) => r.text && r.text !== '\n');
    return {
      bold: !!run?.bold, italic: !!run?.italic, underline: !!run?.underline, strike: !!run?.strike,
      size: run?.sz ?? para?.endSz, font: run?.font, color: run?.color,
      align: (para?.align as TextFormatState['align']) ?? 'l',
      bullet: para?.bulletAutoNum ? 'number' : para?.bullet ? 'bullet' : 'none',
    };
  }

  // ───────────────────────── texto e formatação ─────────────────────────

  /** Troca o texto da forma (uma linha por parágrafo; parágrafos iguais ficam como estavam). */
  setShapeText(text: string, i?: number): void {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'setShapeText', shape: t.shape.id, text }, 'text');
  }

  /** Formatação de caractere em TODO o texto da forma (negrito, itálico, tamanho, fonte, cor…). */
  formatText(f: RunFormat, i?: number): void {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'formatText', shape: t.shape.id, f }, 'format');
  }

  /** Alterna negrito/itálico/sublinhado/tachado (pelo estado do 1º run, como o app). */
  toggleTextFormat(k: 'bold' | 'italic' | 'underline' | 'strike', i?: number): void {
    const cur = this.getTextFormat(i);
    if (!cur) return;
    this.formatText({ [k]: !cur[k] }, i);
  }

  /** Aumentar/Diminuir Tamanho da Fonte (os degraus do app), em cada run. */
  growFont(dir: 1 | -1 = 1, i?: number): void {
    const t = this.target(i);
    if (!t) return;
    const base = this.getTextFormat(i)?.size ?? 18;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'growFont', shape: t.shape.id, dir, base }, 'fontSize');
  }

  /** Alinhamento dos parágrafos da forma. */
  alignText(algn: 'l' | 'ctr' | 'r' | 'just', i?: number): void {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'alignText', shape: t.shape.id, algn }, 'align');
  }

  /** Marcadores/numeração dos parágrafos da forma. */
  setBullets(kind: 'bullet' | 'number' | 'none', i?: number): void {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'setBullets', shape: t.shape.id, kind }, 'bullets');
  }

  /** Limpar toda a formatação de caractere do texto da forma. */
  clearFormatting(i?: number): void {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'clearFormatting', shape: t.shape.id }, 'clearFormat');
  }

  /** Hiperlink em todo o texto da forma (`null` tira). */
  setLink(url: string | null, i?: number): void {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'setLink', shape: t.shape.id, ...(url !== null ? { url } : {}) }, 'link');
  }

  /** Hiperlink do texto da forma (o 1º run com link), ou null. */
  getLink(i?: number): string | null {
    const t = this.target(i);
    for (const p of t?.shape.txBody?.paragraphs ?? []) for (const r of p.runs) if (r.hyperlink) return r.hyperlink;
    return null;
  }

  // ───────────────────────── formas ─────────────────────────

  /** Retângulo padrão de uma forma nova: centralizado, `w`×`h` EMU (limitados ao slide). */
  private centered(w: number, h: number): Frame {
    const { w: W, h: H } = this.slideEmu();
    const cx = Math.min(w, W * 0.9), cy = Math.min(h, H * 0.9);
    return { x: (W - cx) / 2, y: (H - cy) / 2, cx, cy };
  }

  private insertWith(label: string, op: Op, record?: Partial<Extract<JournalEntry, { k: 'op' }>>): number {
    if (!this.slideTotal()) this.addSlide();
    const rs = this.rxLive();
    if (!rs) return -1;
    const r = this.rxRun(rs, op, label, record);
    const v = r.outcome.t === 'ok' ? r.outcome.v : null;
    if (!v || v.t !== 'shape' || v.value === undefined) return -1;
    this.selectById(v.value);
    this.paint();
    this.dispatchEvent(new CustomEvent('us-selection', { detail: { index: this.index, shape: this.selected } }));
    return this.selected ?? -1;
  }

  /** Caixa de texto nova (selecionada). Devolve o índice da forma. */
  insertTextBox(text = '', frame?: Frame): number {
    const W = this.slideEmu().w;
    const f = frame ?? this.centered(W * 0.4, 12700 * 40);
    return this.insertWith('textBox', { t: 'insertTextBox', text, frame: f });
  }

  /** Forma predefinida nova (geometria do Office, ex. 'rect', 'ellipse', 'rightArrow'). */
  insertShape(prst: string, frame?: Frame): number {
    const side = Math.round(this.slideEmu().h * 0.3);
    const f = frame ?? (prst === 'line' ? { ...this.centered(side * 1.5, 0), cy: 0 } : this.centered(prst === 'rect' || prst === 'roundRect' ? side * 1.5 : side, side));
    return this.insertWith('shape', { t: 'insertShape', prst, frame: f });
  }

  /** Imagem nova (PNG/JPEG/GIF/BMP/WebP/SVG), no tamanho natural limitado ao slide. O tipo é o dos bytes; WebP (e AVIF e
   *  HEIC, onde o navegador os abre) entra como PNG, como no PowerPoint; -1 se não der para converter. */
  async insertImage(bytes: Uint8Array, mime: string, frame?: Frame): Promise<number> {
    if (needsPng(bytes)) {
      const png = await toPng(bytes);
      if (!png) return -1;
      bytes = png;
      mime = 'image/png';
    }
    let f = frame;
    if (!f) {
      const size = await imageSize(bytes, mime);
      const { w: W, h: H } = this.slideEmu();
      let w = (size?.w ?? 640) * EMU_PER_PX, h = (size?.h ?? 480) * EMU_PER_PX;
      const k = Math.min(1, (W * 0.8) / w, (H * 0.8) / h);
      w *= k; h *= k;
      f = { x: (W - w) / 2, y: (H - h) / 2, cx: w, cy: h };
    }
    return this.insertWith('image', { t: 'insertImage', bytes, mime, frame: f });
  }

  /** Posição/tamanho da forma (EMU). */
  setShapeFrame(frame: Frame, i?: number): void {
    const t = this.target(i);
    if (!t || t.shape.groupIds?.length) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'setShapeFrame', shape: t.shape.id, frame }, 'frame');
  }

  /** Preenchimento da forma (`null` = sem preenchimento). */
  setShapeFill(color: string | null, i?: number): void {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'setShapeFill', shape: t.shape.id, ...(color !== null ? { color } : {}) }, 'fill');
  }

  /** Contorno da forma (`null` = sem contorno). */
  setShapeOutline(color: string | null, i?: number): void {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'setShapeOutline', shape: t.shape.id, ...(color !== null ? { color } : {}) }, 'outline');
  }

  /** Trazer para a frente / Enviar para trás (um nível ou tudo). */
  arrangeShape(mode: ArrangeMode, i?: number): void {
    const t = this.target(i);
    if (!t) return;
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'arrangeShape', shape: t.shape.id, mode }, 'arrange');
  }

  /** Exclui a forma (e as animações dela). */
  deleteShape(i?: number): void {
    const t = this.target(i);
    if (!t) return;
    if (this.editor) this.cancelEditShape();
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'deleteShape', shape: t.shape.id }, 'deleteShape');
    this.dispatchEvent(new CustomEvent('us-selection', { detail: { index: this.index, shape: null } }));
  }

  /**
   * Copia a forma (XML + relações; imagens com os bytes): o que `pasteShape`
   * cola neste ou em outro `<universal-slides>`. null = não dá para copiar
   * (forma dentro de grupo, decoração do layout).
   */
  copyShape(i?: number): ShapeClip | null {
    const t = this.target(i);
    if (!t || !this.hasDoc() || t.shape.groupIds?.length) return null;
    const rs = this.rxLive();
    if (!rs) return null;
    this.rxUi(rs);
    const bytes = this.rxCall(rs, () => rs.copyShape(t.shape.id));
    return bytes ? this.rxLib!.clipFromRust(bytes, rs, rs) : null;
  }

  /**
   * Cola uma forma copiada no slide atual (selecionada). Colada no MESMO
   * slide de onde veio, desloca um pouco (não fica por cima da original).
   * Devolve o índice, ou -1 (forma que depende de partes que não dá para levar).
   */
  pasteShape(clip: ShapeClip): number {
    if (!this.slideTotal()) this.addSlide();
    const rs = this.rxLive();
    if (!rs) return -1;
    // a clip copied in this presentation (this session, or one a trap recovery replaced) shares its parts; the journal replays it
    // with the identity of the session it rebuilds
    const same = clip.source === rs || this.pastSessions.has(clip.source);
    const wire = this.rxCall(rs, () => this.rxLib!.clipToWire(clip, rs, same));
    return this.insertWith('paste', { t: 'pasteShape', clip: wire }, { same });
  }

  /** Duplica a forma no mesmo slide (Ctrl+D). Devolve o índice da cópia. */
  duplicateShape(i?: number): number {
    const clip = this.copyShape(i);
    return clip ? this.pasteShape(clip) : -1;
  }

  // ───────────────────────── anotações ─────────────────────────

  /** Dá para escrever anotações no slide (sem master de anotações, o primeiro registro cria um). */
  canEditNotes(i = this.index): boolean {
    return this.hasDoc() && this.hasSlide(i);
  }

  /** Grava as anotações do orador do slide `i`. false = nada mudou (ou não há slide). */
  setSlideNotes(text: string, i = this.index): boolean {
    if (!this.canEditNotes(i) || this.getSlideNotes(i) === text) return false;
    const rs = this.rxLive();
    if (!rs) return false;
    const r = this.rxRun(rs, { t: 'setSlideNotes', i, text }, 'notes');
    return r.outcome.t === 'ok' && r.outcome.v.t === 'bool' && r.outcome.v.v;
  }

  // ───────────────────────── propriedades ─────────────────────────

  getProperties(): DocProperties {
    const rs = this.rxLive();
    if (!rs) return {};
    const a = this.rxCall(rs, () => rs.query({ t: 'properties' }));
    if (a.t !== 'properties') return {};
    const out: DocProperties = {};
    for (const k of ['title', 'subject', 'author', 'keywords', 'description', 'lastModifiedBy', 'created', 'modified'] as const) {
      const v = a[k];
      if (v !== undefined) out[k] = v;
    }
    return out;
  }

  setProperties(p: DocProperties): void {
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'setProperties', ...p }, 'properties');
  }

  // ───────────────────────── localizar e substituir ─────────────────────────

  /** Formas cujo texto contém `query` (slides em ordem, formas em ordem). */
  findText(query: string, opts: { matchCase?: boolean } = {}): FindHit[] {
    if (!query) return [];
    const rs = this.rxLive();
    if (!rs) return [];
    const a = this.rxCall(rs, () => rs.query({ t: 'findShapes', query, matchCase: !!opts.matchCase }));
    return a.t === 'found' ? a.v.map((h) => ({ slide: h.slide, shape: h.shape })) : [];
  }

  /**
   * Substitui no texto das formas (dentro de cada trecho de mesma formatação):
   * em `hit` (uma forma) ou em toda a apresentação. Devolve quantas trocas.
   */
  replaceText(query: string, replacement: string, opts: { matchCase?: boolean; hit?: FindHit } = {}): number {
    const hits = opts.hit ? [opts.hit] : this.findText(query, opts);
    if (!hits.length) return 0;
    const rs = this.rxLive();
    if (!rs) return 0;
    // the hit's shape goes by id
    const id = opts.hit ? this.slideAt(opts.hit.slide)?.shapes[opts.hit.shape]?.id : undefined;
    if (opts.hit && id === undefined) return 0;
    const r = this.rxRun(rs, {
      t: 'replaceText', query, replacement, matchCase: !!opts.matchCase,
      ...(opts.hit && id !== undefined ? { hit: { f0: opts.hit.slide, f1: id } } : {}),
    }, 'replace');
    return r.outcome.t === 'ok' && r.outcome.v.t === 'count' ? r.outcome.v.v : 0;
  }

  // ───────────────────────── visualizar ─────────────────────────

  /**
   * Visualizar a transição (`'transition'`) ou as animações (`'animations'`)
   * do slide atual, no próprio palco do editor; para sozinho no fim.
   */
  previewSlide(kind: 'transition' | 'animations'): void {
    const i = this.index;
    if (!this.slideAt(i)) return;
    if (this.editor) this.commitEditShape();
    const tl = this.play({ from: i, defaultSlideMs: 600000 });
    const ps = tl.slides.find((s) => s.index === i);
    if (!ps) { this.stopPlayback(); return; }
    // the timeline gives the end of each slide's effects (`animEndMs`)
    const end = kind === 'animations' ? Math.max(ps.animStartMs, ps.animEndMs) : ps.animStartMs;
    const ms = Math.max(0, end - ps.startMs) + 400;
    const run = this.auto;
    window.setTimeout(() => { if (this.auto === run) { this.stopPlayback(); this.selectSlide(i); } }, ms);
  }

  // ───────────────────────── zoom ─────────────────────────

  /** Zoom em uso (1 = 100%, tamanho real a 96 dpi), também com "ajustar à janela". */
  getZoom(): number {
    const f = this.fit();
    if (f) this.lastZoom = f.scale * EMU_PER_PX;
    return this.lastZoom;
  }

  private lastZoom = 1;

  /** Zoom (1 = 100%) ou `'fit'` (ajustar à janela). */
  setZoom(z: number | 'fit'): void {
    this.zoomLevel = z === 'fit' ? null : Math.max(0.1, Math.min(4, z));
    this.pan = { x: 0, y: 0 };
    this.paint();
    this.dispatchEvent(new CustomEvent('us-zoom', { detail: { zoom: this.getZoom(), fit: this.zoomLevel === null } }));
  }

  /** Está em "ajustar à janela"? */
  isZoomFit(): boolean { return this.zoomLevel === null; }

  protected override fit(): { ox: number; oy: number; scale: number; sw: number; sh: number } | null {
    const base = super.fit();
    const size = this.slideSize();
    if (!base || this.zoomLevel === null || this.auto || this.show || !size) return base;
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    const scale = this.zoomLevel / EMU_PER_PX;
    const sw = size.w * scale, sh = size.h * scale;
    const m = 16;
    const maxX = Math.max(0, sw + 2 * m - W), maxY = Math.max(0, sh + 2 * m - H);
    this.pan.x = Math.max(0, Math.min(this.pan.x, maxX));
    this.pan.y = Math.max(0, Math.min(this.pan.y, maxY));
    const ox = maxX > 0 ? m - this.pan.x : (W - sw) / 2;
    const oy = maxY > 0 ? m - this.pan.y : (H - sh) / 2;
    return { ox, oy, scale, sw, sh };
  }

  // ───────────────────────── pintura da superfície ─────────────────────────

  protected override paint(): void {
    super.paint();
    // o slide pode ter sido ajustado a outra área (janela, uma linha de barras a mais): a caixa vai junto
    if (this.editor) this.placeEditor?.();
    if (!this.interactive || this.auto || this.show) return;
    const slide = this.slideAt(this.index);
    const fit = this.fit();
    const ctx = this.canvas.getContext('2d');
    if (!slide || !fit || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawPrompts(ctx, slide, fit, pickLabels(this, PROMPTS), this.fontStackFor('Calibri'), this.editingShape?.shapeIdx);
    const sel = this.selected !== null ? slide.shapes[this.selected] : undefined;
    if (sel && !this.editor) {
      const r = shapeRect(sel, fit);
      if (r) drawSelection(ctx, r, '#2b7cd3', !sel.groupIds?.length);
    }
  }

  // ───────────────────────── superfície: mouse e teclado ─────────────────────────

  private drag: {
    kind: 'move' | Handle; id: number; startX: number; startY: number; orig: Frame; moved: boolean; pointer: number;
  } | null = null;

  private surfaceActive(e: Event): boolean {
    return this.interactive && !this.auto && !this.show && e.composedPath()[0] === this.canvas;
  }

  private canvasPoint(e: MouseEvent): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  private onSurfaceDown = (e: PointerEvent): void => {
    if (!this.surfaceActive(e) || e.button !== 0) return;
    const slide = this.slideAt(this.index);
    const fit = this.fit();
    if (!slide || !fit) return;
    if (this.editor) this.commitEditShape();
    const [x, y] = this.canvasPoint(e);
    // alça da forma selecionada
    const cur = this.selected !== null ? slide.shapes[this.selected] : undefined;
    if (cur?.xfrm && !cur.groupIds?.length) {
      const h = hitHandle(shapeRect(cur, fit)!, x, y);
      if (h) { this.startDrag(e, h, this.selected!, cur); return; }
    }
    const hit = hitShape(slide, x, y, fit);
    if (hit < 0) { this.selectShape(null); return; }
    if (hit !== this.selected) this.selectShape(hit);
    const sh = slide.shapes[hit]!;
    if (sh.xfrm && !sh.groupIds?.length) this.startDrag(e, 'move', hit, sh);
    this.canvas.focus();
  };

  private startDrag(e: PointerEvent, kind: 'move' | Handle, id: number, sh: Shape): void {
    const x = sh.xfrm!;
    this.drag = { kind, id, startX: e.clientX, startY: e.clientY, orig: { x: x.x, y: x.y, cx: x.cx, cy: x.cy }, moved: false, pointer: e.pointerId };
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* sem captura (teste) */ }
    this.canvas.addEventListener('pointermove', this.onDragMove);
    this.canvas.addEventListener('pointerup', this.onDragEnd);
    this.canvas.addEventListener('pointercancel', this.onDragEnd);
    e.preventDefault();
  }

  private onDragMove = (e: PointerEvent): void => {
    const d = this.drag;
    const fit = this.fit();
    const sh = d ? this.slideAt(this.index)?.shapes[d.id] : undefined;
    if (!d || !fit || !sh?.xfrm) return;
    const dx = (e.clientX - d.startX) / fit.scale, dy = (e.clientY - d.startY) / fit.scale;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 3) return;
    d.moved = true;
    const f = d.kind === 'move'
      ? { ...d.orig, x: d.orig.x + (e.shiftKey && Math.abs(dy) > Math.abs(dx) ? 0 : dx), y: d.orig.y + (e.shiftKey && Math.abs(dx) >= Math.abs(dy) ? 0 : dy) }
      : resizeFrame(d.orig, d.kind, dx, dy, e.shiftKey || !!sh.image);
    // prévia: o modelo em memória anda junto (gravado no pacote ao soltar)
    sh.xfrm = { ...sh.xfrm, x: f.x, y: f.y, cx: f.cx, cy: f.cy };
    this.paint();
  };

  private onDragEnd = (e: PointerEvent): void => {
    const d = this.drag;
    this.drag = null;
    this.canvas.removeEventListener('pointermove', this.onDragMove);
    this.canvas.removeEventListener('pointerup', this.onDragEnd);
    this.canvas.removeEventListener('pointercancel', this.onDragEnd);
    try { this.canvas.releasePointerCapture(e.pointerId); } catch { /* idem */ }
    if (!d?.moved) return;
    const sh = this.slideAt(this.index)?.shapes[d.id];
    if (!sh?.xfrm) return;
    const f = { x: sh.xfrm.x, y: sh.xfrm.y, cx: sh.xfrm.cx, cy: sh.xfrm.cy };
    sh.xfrm = { ...sh.xfrm, ...d.orig };
    if (e.type === 'pointercancel') { this.paint(); return; }
    this.setShapeFrame(f, d.id);
  };

  private onSurfaceHover = (e: MouseEvent): void => {
    if (!this.surfaceActive(e) || this.drag) return;
    e.stopPropagation(); // o cursor de hiperlink do viewer não vale na edição
    const slide = this.slideAt(this.index);
    const fit = this.fit();
    if (!slide || !fit) return;
    const [x, y] = this.canvasPoint(e);
    const cur = this.selected !== null ? slide.shapes[this.selected] : undefined;
    const h = cur?.xfrm && !cur.groupIds?.length ? hitHandle(shapeRect(cur, fit)!, x, y) : null;
    const hit = h ? -1 : hitShape(slide, x, y, fit);
    const over = hit >= 0 ? slide.shapes[hit] : undefined;
    this.canvas.style.cursor = h ? HANDLE_CURSOR[h] : over ? (over.groupIds?.length ? 'default' : hit === this.selected ? 'move' : 'pointer') : 'default';
  };

  private onSurfaceClick = (e: MouseEvent): void => {
    if (!this.surfaceActive(e)) return;
    // na edição o clique seleciona; Ctrl+clique segue o hiperlink (como o app)
    if (e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
  };

  private onSurfaceDblClick = (e: MouseEvent): void => {
    if (!this.surfaceActive(e)) return;
    e.stopPropagation();
    const slide = this.slideAt(this.index);
    const fit = this.fit();
    if (!slide || !fit) return;
    const [x, y] = this.canvasPoint(e);
    const hit = hitShape(slide, x, y, fit);
    if (hit < 0) return;
    if (this.getShapeInfo(hit)?.text) { this.beginEditShape(hit); e.preventDefault(); }
  };

  private onSurfaceKey = (e: KeyboardEvent): void => {
    if (!this.surfaceActive(e) || e.defaultPrevented || this.editor) return;
    const k = e.key;
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    // no modo de edição a tecla F não vira tela cheia (só no viewer)
    if (this.selected === null) { if ((k === 'f' || k === 'F') && plain) e.stopPropagation(); return; }
    const info = this.getShapeInfo();
    if (!info) return;
    const done = (): void => { e.preventDefault(); e.stopPropagation(); };
    // digitar com a forma selecionada começa a editar o texto (substituindo, como o app)
    if (k.length === 1 && plain && info.text) { e.stopPropagation(); this.beginEditShape(info.index); return; }
    if (k === 'Escape') { this.selectShape(null); done(); return; }
    if ((k === 'Delete' || k === 'Backspace') && !e.ctrlKey && !e.metaKey) { this.deleteShape(); done(); return; }
    if ((k === 'Enter' || k === 'F2') && info.text) { this.beginEditShape(info.index); done(); return; }
    if (k === 'Tab') {
      const slide = this.slideAt(this.index)!;
      const ids = slide.shapes.map((s, i) => (selectable(s) ? i : -1)).filter((i) => i >= 0);
      const pos = ids.indexOf(info.index);
      const next = ids[(pos + (e.shiftKey ? -1 : 1) + ids.length) % ids.length];
      if (next !== undefined) this.selectShape(next);
      done();
      return;
    }
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const a = arrows[k];
    if (a && info.movable && info.frame && !e.altKey) {
      const step = e.ctrlKey || e.metaKey ? 12700 : 91440;
      this.setShapeFrame({ ...info.frame, x: info.frame.x + a[0] * step, y: info.frame.y + a[1] * step });
      done();
    }
  };

  private wheelAt = 0;
  private onSurfaceWheel = (e: WheelEvent): void => {
    if (!this.interactive || this.auto || this.show || e.composedPath()[0] !== this.canvas) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey) {
      this.setZoom(Math.round(this.getZoom() * (e.deltaY < 0 ? 1.1 : 1 / 1.1) * 100) / 100);
      return;
    }
    const f = this.fit();
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    const overflows = !!f && this.zoomLevel !== null && (f.sw + 32 > W || f.sh + 32 > H);
    if (overflows) {
      this.pan.x += e.shiftKey ? e.deltaY : e.deltaX;
      this.pan.y += e.shiftKey ? 0 : e.deltaY;
      this.paint();
      return;
    }
    // ajustado à janela: a roda troca de slide (como o modo Normal do app)
    const now = (window.performance ?? Date).now();
    if (now - this.wheelAt < 220 || Math.abs(e.deltaY) < 1) return;
    this.wheelAt = now;
    if (e.deltaY > 0) this.next(); else this.prev();
  };

  private onDblClick = (e: MouseEvent): void => {
    const slide = this.slideAt(this.index);
    const fit = this.fit();
    if (!slide || !fit) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    // hit-test: ULTIMA shape com txBody que contem o ponto (z-order: a mais ao topo).
    for (let i = slide.shapes.length - 1; i >= 0; i--) {
      const sh = slide.shapes[i]!;
      if (!sh.txBody || !sh.xfrm || sh.inherited || sh.dgmId || sh.dgmTextOf) continue;
      const sx = fit.ox + sh.xfrm.x * fit.scale;
      const sy = fit.oy + sh.xfrm.y * fit.scale;
      const sw = sh.xfrm.cx * fit.scale;
      const sh2 = sh.xfrm.cy * fit.scale;
      if (x >= sx && x <= sx + sw && y >= sy && y <= sy + sh2) {
        this.beginEditShape(i);
        e.preventDefault();
        return;
      }
    }
  };

  // ───────────────────────── EDIÇÃO DE TEXTO ─────────────────────────

  /**
   * Entra em modo edição numa shape de texto. Cria um `<div contenteditable>`
   * sobre o `xfrm` da shape. Sem as barras: Enter (sem Shift) e Esc
   * commitam/cancelam; com as barras (como o app): Enter quebra o parágrafo e
   * Esc sai gravando. O commit grava no pacote: parágrafo que não mudou fica
   * como estava; o que mudou mantém o parágrafo (nível, marcador,
   * alinhamento) e a formatação do 1º run dele.
   */
  beginEditShape(shapeIdx: number): void {
    const slide = this.slideAt(this.index);
    const fit = this.fit();
    if (!slide || !fit) return;
    const sh = slide.shapes[shapeIdx];
    if (!sh || !sh.xfrm || sh.inherited || (!sh.txBody && !(this.interactive && this.getShapeInfo(shapeIdx)?.text))) return;
    if (this.editor) this.commitEditShape();
    this.editingShape = { slide: this.index, shapeIdx };
    this.selected = this.interactive ? shapeIdx : this.selected;

    // texto inicial: concat de runs (\n entre paragrafos)
    const paragraphs = sh.txBody?.paragraphs ?? [];
    const initialText = paragraphs
      .map((p) => p.runs.map((r) => r.text).join(''))
      .join('\n');

    const box = sh.xfrm;
    // estimativa de tamanho de fonte = sz do primeiro run (default 18pt)
    const firstRun = paragraphs.find((p) => p.runs.length)?.runs[0];
    const pt = firstRun?.sz ?? paragraphs[0]?.endSz ?? (sh.phType === 'title' || sh.phType === 'ctrTitle' ? 40 : 18);
    const fontPx = (scale: number): number => pt * 12700 * scale; // pt -> px (12700 EMU/pt, escala EMU->px)
    const color = firstRun?.color ?? '#000000';
    const font = firstRun?.font ?? 'Calibri';
    const align = paragraphs[0]?.align;

    const div = document.createElement('div');
    div.contentEditable = 'true';
    div.spellcheck = false;
    // front D: a right-to-left first paragraph edits right to left (PowerPoint's `algn` stays absolute: left is left)
    if (paragraphs[0]?.rtl) div.dir = 'rtl';
    else if (paragraphs.some((p) => p.rtl)) div.dir = 'auto';
    div.textContent = initialText;
    div.style.cssText =
      `position:absolute;padding:4px;border:2px dashed #ff7043;outline:none;background:rgba(255,255,255,.92);` +
      `color:${color};font:${firstRun?.italic ? 'italic ' : ''}${firstRun?.bold ? '700 ' : ''}${fontPx(fit.scale)}px ${this.fontStackFor(font, !!firstRun?.bold, !!firstRun?.italic)};` +
      `text-align:${align === 'ctr' ? 'center' : align === 'r' ? 'right' : 'left'};` +
      `white-space:pre-wrap;z-index:5;box-sizing:border-box;`;
    this.placeEditor = () => {
      const now = this.fit();
      if (!now) return;
      div.style.left = `${now.ox + box.x * now.scale}px`;
      div.style.top = `${now.oy + box.y * now.scale}px`;
      div.style.width = `${box.cx * now.scale}px`;
      div.style.minHeight = `${box.cy * now.scale}px`;
      div.style.fontSize = `${fontPx(now.scale)}px`;
    };
    this.placeEditor();
    this.wrap.appendChild(div);
    this.editor = div;
    div.focus();
    // seleciona todo o texto (Excel/PowerPoint convention: F2/dbl-click selects)
    const range = document.createRange();
    range.selectNodeContents(div);
    const sel = window.getSelection();
    if (sel) { sel.removeAllRanges(); sel.addRange(range); }

    const pptKeys = this.interactive;
    let suppressBlur = false;
    div.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.shiftKey && !pptKeys) {
        ev.preventDefault();
        suppressBlur = true;
        this.commitEditShape();
        this.canvas.focus();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        suppressBlur = true;
        if (pptKeys) this.commitEditShape(); else this.cancelEditShape();
        this.canvas.focus();
      }
    });
    div.addEventListener('blur', () => {
      if (suppressBlur || !this.editingShape) return;
      this.commitEditShape();
    });
    this.paint();
    this.dispatchEvent(new CustomEvent('us-selection', { detail: { index: this.index, shape: this.selected } }));
  }

  /** Commita a edição: grava o texto no pacote e relê o slide. */
  commitEditShape(): void {
    if (!this.editor || !this.editingShape) return;
    const text = this.editor.innerText.replace(/\r\n/g, '\n').replace(/\n$/, '');
    const { slide: slideIdx, shapeIdx } = this.editingShape;
    const sh = this.slideAt(slideIdx)?.shapes[shapeIdx];
    this.editor.remove();
    this.editor = null;
    this.editingShape = null;
    const before = sh ? (sh.txBody?.paragraphs ?? []).map((p) => p.runs.map((r) => r.text).join('')).join('\n') : '';
    if (!sh || !this.hasSlide(slideIdx) || !this.hasDoc() || text === before) { this.paint(); return; }
    const rs = this.rxLive();
    if (rs) this.rxRun(rs, { t: 'typing', slide: slideIdx, shape: sh.id, text }, 'typing');
    this.dispatchEvent(new CustomEvent('us-shape-edit', {
      detail: { slide: slideIdx, shapeIdx, text },
    }));
    this.paint();
  }

  /** Descarta a edição em curso (texto original mantido). */
  cancelEditShape(): void {
    if (!this.editor) return;
    this.editor.remove();
    this.editor = null;
    this.editingShape = null;
    this.paint();
  }

  /** Forma em edição de texto (índice no slide atual) ou null. */
  getEditingShape(): number | null {
    return this.editingShape && this.editingShape.slide === this.index ? this.editingShape.shapeIdx : null;
  }
}

/** Largura × altura (px) de uma imagem, sem DOM quando dá (PNG/JPEG/GIF/BMP pelo cabeçalho). */
async function imageSize(bytes: Uint8Array, mime: string): Promise<{ w: number; h: number } | null> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (bytes[0] === 0x89 && bytes[1] === 0x50) return { w: dv.getUint32(16), h: dv.getUint32(20) };
    if (bytes[0] === 0x47 && bytes[1] === 0x49) return { w: dv.getUint16(6, true), h: dv.getUint16(8, true) };
    if (bytes[0] === 0x42 && bytes[1] === 0x4d) return { w: dv.getInt32(18, true), h: Math.abs(dv.getInt32(22, true)) };
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      let p = 2;
      while (p < bytes.length - 8) {
        if (bytes[p] !== 0xff) { p++; continue; }
        const m = bytes[p + 1]!;
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: dv.getUint16(p + 5), w: dv.getUint16(p + 7) };
        p += 2 + dv.getUint16(p + 2);
      }
    }
  } catch { /* cabeçalho curto */ }
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: mime }));
      const s = { w: bmp.width, h: bmp.height };
      bmp.close();
      return s;
    } catch { /* formato que o navegador não abre */ }
  }
  return null;
}

customElements.define('universal-slides', UniversalSlidesElement);
