import { FontResolver, type FontVariant } from '@universal-office/font-resolver';
import { PICTURE_PPI, PictureShrinkCache, shrinkPictures, uiLang } from '@universal-office/ui';
import { isCompoundFile, loadViewerModule, runPdf, type BandSnap, type DocSource, type DecodedLayout, type EngineLayout, type LoadWriteOptions, type ViewerEnv, type ViewerModule } from '@universal-office/write-engine';
import { bindSession, encodePaste, type Caret, type ExecOutcome, type RelayoutReport, type SessionBinding, type SessionCommand, type SessionEvent, type ShellEngine, type WriteSession } from '@universal-office/write-session';
import { RustSession, docxOf, type EngineDocument } from '../../viewer/src/rust-engine.js';
import { objectsAfterCanvases, objectsHandlers, objectsJobs, objectsPasteImage, objectsPointerFirst } from './rust-engine-objects.js'; // wave 5 (O): hooks
import { htmlPictures } from './rust-picture-file.js';
import { reviewHandlers } from './rust-engine-review.js';
import { storiesHandlers } from './rust-engine-stories.js';
import { formatHandlers } from './rust-engine-format.js'; // wave 7 (A1)
import { completionHandlers } from './rust-engine-completion.js'; // wave 7 (A2)
import { fragmentOf } from './paste-html.js';
import type { PdfExportOptions } from './write-types.js';
import { sessionRevisionView } from './pdf-revisions.js';

/**
 * O motor do <universal-write>: o editor como CASCA TS sobre a sessão wasm (registros core/docs/modules/uo-bindings.md
 * "Milestone 2: the editor switch" e "Write Rust-only (as built)": desde a 0.10 o único motor). Carregado por import()
 * dinâmico quando o elemento inicializa (o import estático da entrada não o traz).
 *
 * O modelo, a edição, o layout (incremental, LA7) e a pintura das páginas vêm da sessão (`WriteSession` +
 * `ShellEngine` de core/crates/uo-wasm/js/session.mjs); fica no TS só o que o registro lista em "Stays in the TS
 * shell": entrada (teclado, IME, ponteiro, a textarea oculta), os eventos DOM re-despachados dos eventos da sessão,
 * as barras, a pintura em canvas das páginas decodificadas (pelo `RustSession` do viewer: o mesmo laço de fontes, o
 * mesmo ambiente da página, o mesmo pintor), rolagem e zoom.
 *
 * A API do documento: cada método do elemento chama `engineImpl` pelo nome (o handler de uma frente, rust-engine-<frente>.ts,
 * ou o método do `RustEditor`); o elemento guarda só a casca (DOM, barras, plugins, política, fontes da tela).
 */

/** O .wasm do editor (a sessão: o build `--features session`), ao lado deste módulo (`chunks/uo-write-editor.wasm`). */
const WASM_FILE = 'uo-write-editor.wasm';
const LANGS = ['pt-BR', 'en', 'es'];
const PX_PER_TWIP = 96 / 1440;
const HF_DIM_ALPHA = 0.5;
const SEL_FILL = 'rgba(58,114,196,0.35)';
/**
 * wave 6 (L, D-L4): device pixels added above and below a repainted band (thin-line snapping and antialiasing reach past
 * an item's extent; 2 px was measured short on one fixture, 8 px is exact on every fixture of the editor switch)
 */
const BAND_MARGIN_PX = 8;
const VARIANTS: readonly FontVariant[] = ['regular', 'bold', 'italic', 'boldItalic'];

type Pos = { para: number; offset: number };
type Sel = { anchor: Pos; focus: Pos };

/** O que o motor lê e escreve do elemento (membros privados do TS, alcançados em tempo de execução). */
export interface RustHostElement extends HTMLElement {
  canvases: HTMLCanvasElement[];
  container: HTMLDivElement;
  input: HTMLTextAreaElement;
  zoom: number;
  view: string;
  caretVisible: boolean;
  allocatedPages: Set<number>;
  selection: Sel;
  pageDark: boolean;
  printRender: boolean;
  showMarks: boolean;
  protectedMode: boolean;
  dirty: boolean;
  fontBytes: Record<string, Partial<Record<FontVariant, Uint8Array>>>;
  chromeSync: (() => void) | null;
  onSelectionChange?: (() => void) | null;
  readonly author: string;
  ensureVisiblePainted(): void;
  pagesViewportWidth(): number;
  animateScrollTo(target: number): void;
  spellDefaultLang(): string | undefined;
  cancelQueuedRefresh(): void;
}

/** wave 5 fronts: hooks — the editor's internals the fronts' modules read (`RustEditor.frontApi()`). */
export interface FrontApi {
  readonly el: RustHostElement;
  readonly session: WriteSession | null;
  readonly dl: DecodedLayout | null;
  /** applies a session outcome (selection, dirty, undo flags, relayout, events, bars); false for none/error/jobs */
  apply(o: ExecOutcome | null, what: string): boolean;
  command(cmd: SessionCommand, what: string): boolean;
  relayoutNow(): void;
  /** the page cache dropped and the pages painted again */
  repaint(): void;
  paint(): void;
  caret(): Caret | null;
  warnOnce(key: string, msg: string, detail?: unknown): void;
  locked(): boolean;
  /** the toolbar state is read again (`getSelectionState()` cache) */
  bumpGen(): void;
  /** wave 5 (S): the page bases are painted again on the next paint */
  invalidateBase(): void;
  /** wave 5 (S): the position under the pointer in the edit scope (the hitTestRaw page rule) */
  hitAt(e: MouseEvent): Pos | null;
  /** wave 5 (S): the shell's default click at the pointer (`moveFirst`: a drag step of the front, true = handled) */
  defaultClick(e: MouseEvent, moveFirst?: (ev: MouseEvent) => boolean): void;
  /** wave 5 (S): the editor's module and the toolbar-state generation */
  readonly module: ViewerModule;
  readonly gen: number;
  // ── wave 7 (A1) ──
  /** the paint environment of the installed layout (null without one) */
  paintEnv(dl?: DecodedLayout): ReturnType<RustSession['paintEnv']> | null;
  /** a session (open elsewhere, an .odt) adopted as the document, as loadDocx does */
  adoptSession(session: WriteSession, bytes: Uint8Array | null, prot: boolean): void;
  /** the Underline button's style (the TS ulButton) */
  setUlButton(style: string): void;
  readonly ss: SessionBinding;
  /** the page's font environment (null before the first layout) */
  readonly pageEnv: ViewerEnv | null;
  /** the incremental engine of the document (the view it lays out) */
  readonly shellEngine: ShellEngine | null;
  /** the decode state of image `id` of the installed layout (print waits for the loading ones only, not the failed) */
  imageState(id: number): 'ready' | 'loading' | 'failed' | 'idle';
}

/**
 * Contadores da página (o modo memory do harness lê por `UniversalWriteElement.engineStats()`). `editors` = os
 * elementos engine="rust" CONECTADOS (desconectar estaciona e desconta; reconectar volta a contar).
 */
const live = { sessions: 0, shellEngines: 0, editors: 0 };
let lastModule: ViewerModule | null = null;
/**
 * wave 7c (S): an editor dropped while detached (the element removed for good) keeps its document until it is collected,
 * as the TS element keeps its model: the session binding's FinalizationRegistry frees the session and the shell engine,
 * this one takes them out of `live` (the held counter is the editor's own, kept current by `adopt` and the adapter's
 * `free`, so an explicit free while detached is never counted twice).
 */
const parkedGone = new FinalizationRegistry<{ sessions: number; shellEngines: number }>((h) => { live.sessions -= h.sessions; live.shellEngines -= h.shellEngines; });
/** the session binding of each module (its registry must outlive the editors: `startRustEditor`) */
const sessionBindings = new WeakMap<ViewerModule, SessionBinding>();

/** The policy's flags (formatting-policy.ts `Flag`): `false` = denied (session/policy.rs `Flag`). */
const POLICY_FLAGS = ['font', 'fontSize', 'alignment', 'spacing', 'borders', 'shading', 'tabs', 'styleEditing', 'formatPainter', 'pageSetup',
  'pageBackground', 'headersFooters', 'columns', 'pageBreaks', 'sectionBreaks', 'tables', 'images', 'imageFormatting', 'shapes'] as const;
const POLICY_CHARS = new Set(['bold', 'italic', 'underline', 'underlineStyles', 'strike', 'doubleStrike', 'superscript', 'subscript', 'color',
  'highlight', 'link', 'caps', 'hidden', 'charSpacing', 'textEffects']);

/**
 * A host's `FormattingPolicy` (formatting-policy.ts) in the session's wire form (`FormattingPolicy` of schema/session.uos):
 * the denied flags, the style lists, `lists` as `{ f0: kinds, f1: levels }`, `indentation` true/'steps'/false as
 * all/steps/none; values the policy does not know are left out (the TS ignores them too). null/undefined = no policy.
 */
export function wirePolicy(p: unknown): Record<string, unknown> | undefined {
  if (!p || typeof p !== 'object') return undefined;
  const q = p as Record<string, unknown>;
  const strs = (v: unknown): string[] | undefined => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined);
  const out: Record<string, unknown> = { denied: POLICY_FLAGS.filter((f) => q[f] === false) };
  const ps = strs(q['paragraphStyles']), cs = strs(q['characterStyles']);
  if (ps) out['paragraphStyles'] = ps;
  if (cs) out['characterStyles'] = cs;
  const l = q['lists'] as { kinds?: unknown; levels?: unknown } | undefined;
  if (l && typeof l === 'object') {
    const kinds = (strs(l.kinds) ?? []).filter((k) => k === 'bullet' || k === 'decimal');
    out['lists'] = { f0: kinds, ...(typeof l.levels === 'number' ? { f1: l.levels } : {}) };
  }
  const ch = strs(q['character']);
  if (ch) out['character'] = ch.filter((c) => POLICY_CHARS.has(c));
  const ind = q['indentation'];
  if (ind !== undefined) out['indentation'] = ind === true ? 'all' : ind === 'steps' ? 'steps' : 'none';
  return out;
}

/** [a, b) */
const range = (a: number, b: number): number[] => Array.from({ length: Math.max(0, b - a) }, (_, k) => a + k);
const samePos = (a: Pos, b: Pos): boolean => a.para === b.para && a.offset === b.offset;
const cmpPos = (a: Pos, b: Pos): number => a.para - b.para || a.offset - b.offset;

/** Uma marca de tempo do teclado (o modo latency do harness lê `engineStats().marks`). */
interface KeyMark { exec: number; relayout: number; adopt: number; paint: number; path: string; reason: string | null }

export class RustEditor {
  readonly el: RustHostElement;
  private readonly mod: ViewerModule;
  private readonly ss: SessionBinding;
  private rs: RustSession;
  private readonly source: () => LoadWriteOptions | undefined;
  private session: WriteSession | null = null;
  private shell: ShellEngine | null = null;
  private dl: DecodedLayout | null = null;
  /** o relógio dos campos de data: fixo por época (aberto, ou o último refresh(); D-LA7-24) */
  private clock = new Date();
  /** os bytes abertos (PDF sem edições, como o TS) */
  private loaded: Uint8Array | null = null;
  /** wave 7c (S): what this editor counts in `live` (the held value of `parkedGone` while detached) */
  private readonly held = { sessions: 0, shellEngines: 0 };
  /** wave 7c (S): the font loop was cut by a detach before it finished (re-attaching runs it again) */
  private loopCut = false;
  private epoch = 0;
  private fontLoop: Promise<void> = Promise.resolve();
  /**
   * the page cache (`engineBase`); wave 6 (L, D-L4): `hf` the header/footer item count it was painted with, `dirty` set when
   * a relayout changed the page (the canvas is painted again before use: the band since `prev`, or whole)
   */
  private base = new Map<number, { key: string; canvas: HTMLCanvasElement; hf: number; dirty?: { prev: BandSnap | null }; incomplete?: boolean }>();
  private hfItems: (number | undefined)[] = [];
  /** wave 6 (L, D-L4): the scratch canvas a changed band is painted in */
  private bandCanvas: HTMLCanvasElement | null = null;
  private caretCache: { dl: DecodedLayout; sel: string; caret: Caret | null } | null = null;
  private stateCache: { gen: number; v: unknown } | null = null;
  private gen = 0;
  /** a geração do TEXTO do documento (stats(): palavras e caracteres em cache) */
  private textGen = 0;
  private textStats: { gen: number; words: number; chars: number } | null = null;
  private canUndoV = false;
  private canRedoV = false;
  private ulButton = 'single';
  private warned = new Set<string>();
  private pushedFonts = new WeakSet<ViewerEnv>();
  private composing = false;
  /** WordCraft study (page, F-1): the caret canvas and its offsets when the proxy was last placed */
  private proxyCanvasAt: [HTMLCanvasElement, number, number] | null = null;
  private drag: { anchor: Pos; move: (e: MouseEvent) => void; up: () => void } | null = null;
  /** o elemento está conectado (desconectado: estacionado, fora de `live.editors`) */
  private attached = true;
  /** o próximo evento paste é o de Ctrl+Shift+V (o `plainPasteNext` do TS) */
  private plainNext = false;
  readonly marks: KeyMark[] = [];
  private markOn = false;

  constructor(el: RustHostElement, mod: ViewerModule, ss: SessionBinding, source: () => LoadWriteOptions | undefined) {
    this.el = el;
    this.mod = mod;
    this.ss = ss;
    this.source = source;
    this.rs = this.newRustSession();
    live.editors++;
    this.listen();
  }

  /** O lado do viewer (laço de fontes, ambiente da página, pintura); um descartado não volta, então cada vida tem o seu. */
  private newRustSession(): RustSession {
    return new RustSession({
      fontsBase: () => this.el.getAttribute('fonts'),
      resolver: FontResolver.shared(),
      repaint: () => { this.base.clear(); this.paint(); },
      source: this.source,
      // wave 7 (F2): the TS editor's decodeImage falls back to the engine's decodeRaster (the viewer does not)
      rasterFallback: true,
    });
  }

  /** Um método público ainda sem rota: no-op, avisado uma vez. */
  warnDisabled(name: string): void {
    this.warnOnce(`disabled:${name}`, `[universal-write] engine="rust": ${name}() is not routed in this wave (disabled)`);
  }

  // ───────────────────────── documento ─────────────────────────

  /** O documento que o `RustSession` diagrama: a sessão (o layout pelo motor incremental). */
  private adapter(session: WriteSession, shell: ShellEngine): EngineDocument {
    return {
      layout: (env) => {
        this.pushElementFonts(env);
        // wave 6 (L): the engine lends its result (no copy); the installed layout gives the previous one back
        const prev = this.dl && !this.dl.freed && this.shell === shell ? this.dl : null;
        return this.adoptAfter(shell.relayout(session, env.inner, { hyphenationLanguages: LANGS, now: this.clock, prev: prev?.inner ?? null }), prev);
      },
      hyphenationPatterns: (env, langs) => session.hyphenationPatterns(env.inner, langs),
      // the element answers getLinks/getCustomInlines/goToBookmark through its own routes (the format and find fronts): the
      // viewer side's queries are not asked of an editor's document
      links: () => [],
      customInlines: () => [],
      bookmarkBlock: () => null,
      free: () => {
        session.free();
        live.sessions--;
        this.held.sessions--;
        shell.free();
        live.shellEngines--;
        this.held.shellEngines--;
        if (this.session === session) { this.session = null; this.shell = null; }
      },
    };
  }

  /** Sem base de fontes (`fonts`), as fontes que o elemento instalou (initialize({ fonts })) vão ao ambiente. */
  private pushElementFonts(env: ViewerEnv): void {
    if (this.pushedFonts.has(env) || this.el.getAttribute('fonts') !== null) return;
    this.pushedFonts.add(env);
    for (const [family, faces] of Object.entries(this.el.fontBytes)) {
      for (const v of VARIANTS) {
        const b = faces[v];
        if (b) try { env.pushAsset(family, v, b); } catch { /* face recusada: a substituta */ }
      }
    }
  }

  /** A new document (load, `newDocument`, an adopted `.odt` session): the hooks of the fronts reset their state. */
  private adopt(session: WriteSession, bytes: Uint8Array | null, prot: boolean): void {
    const shell = this.ss.newShellEngine();
    live.sessions++;
    this.held.sessions++;
    live.shellEngines++;
    this.held.shellEngines++;
    this.epoch++;
    // wave 7 (F1): the installed layout of the previous document released first. A layout of the synchronous relayout
    // (`relayoutNow`: `refresh()`, every edit) is not in the RustSession's set, so `adoptDocument` did not free it: a
    // `newDocument()`/load after a `refresh()` left one layout handle per document (the A2 memory soak)
    if (this.dl) { this.rs.release(this.dl); this.dl = null; }
    this.rs.adoptDocument(this.mod, this.adapter(session, shell));
    this.session = session;
    this.shell = shell;
    this.dl = null;
    this.base.clear();
    this.hfItems = [];
    this.caretCache = null;
    this.loaded = bytes;
    this.gen++;
    this.textGen++;
    session.setUiLang(uiLang(this.el));
    const el = this.el;
    this.canUndoV = false;
    this.canRedoV = false;
    el.protectedMode = prot;
    el.selection = { anchor: { para: 0, offset: 0 }, focus: { para: 0, offset: 0 } };
    if (el.dirty) { el.dirty = false; el.dispatchEvent(new CustomEvent('uw-dirty-change', { detail: { dirty: false } })); }
    // 1ª passada já, se o ambiente da página existe (outro documento já preparou as fontes); o laço de fontes depois
    if (this.rs.env && !this.rs.env.freed) {
      // (sem as fontes ainda empurradas, a passada falha: o laço de fontes faz a 1ª)
      try {
        const dl = this.rs.layoutSync();
        if (dl) this.install(dl, null);
      } catch { /* o laço de fontes */ }
    }
    this.runFontLoop();
    el.dispatchEvent(new CustomEvent('uw-protected', { detail: { active: prot, hasFields: this.hasFields() } })); // wave 7 (A1): was false
    this.syncFormattingPolicy();
    this.syncLinkSchemes();
    for (const f of this.hooks.adopt) f(); // wave 5 fronts: hooks
  }

  /**
   * W4 (record uo-bindings.md "Write Rust-only (as built)"): the element's formatting policy in the session
   * (`SettingsCmd::SetPolicy`): the session's paste converts what is pasted to it, Increase Indent stops at its list levels,
   * the lists take the library's format, and its own guards refuse what it does not allow (session/policy.rs, D2b-F8: the
   * port of 0.9's paste conversion, compared with the frozen TS in `parity_d2b_f8_session`). Pushed at every new document
   * and when the policy changes (the element's `policyChanged`); the element dispatches `uw-formatting-policy-change`, so
   * the session's own event of the change is not re-dispatched.
   */
  syncFormattingPolicy(): void {
    const s = this.session;
    if (!s) return;
    const wire = wirePolicy((this.el as unknown as { formattingPolicy?: unknown }).formattingPolicy ?? null);
    const key = JSON.stringify(wire ?? null);
    if (this.policyPushed?.s === s && this.policyPushed.key === key) return;
    this.policyPushed = { s, key };
    try {
      s.command({ t: 'settings', v: { t: 'setPolicy', ...(wire ? { policy: wire } : {}) } } as unknown as SessionCommand);
    } catch (err) {
      this.warnOnce('policy', '[universal-write] the formatting policy could not be applied to the engine', err);
    }
    this.gen++;
  }
  private policyPushed: { s: WriteSession; key: string } | null = null;

  /**
   * 0.9.4 (record core/docs/rust-only-plan.md "0.9.4 brought into 0.10"): the element's `link-schemes` in the session
   * (`SettingsCmd::SetLinkSchemes`): what is pasted keeps a link only when its address passes them (uo-docx
   * `session::link_address`, the port of `normalizeLinkAddress`); the Link dialog and the API check in the element. Pushed at
   * every new document and when the attribute or the property changes.
   */
  syncLinkSchemes(): void {
    const s = this.session;
    if (!s) return;
    const list = (this.el as unknown as { linkSchemes?: readonly string[] | null }).linkSchemes ?? null;
    const key = JSON.stringify(list);
    if (this.schemesPushed?.s === s && this.schemesPushed.key === key) return;
    this.schemesPushed = { s, key };
    try {
      s.command({ t: 'settings', v: { t: 'setLinkSchemes', ...(list ? { schemes: [...list] } : {}) } } as unknown as SessionCommand);
    } catch (err) {
      this.warnOnce('link-schemes', '[universal-write] the link schemes could not be applied to the engine', err);
    }
  }
  private schemesPushed: { s: WriteSession; key: string } | null = null;

  /** O laço de fontes do viewer (passadas até as fontes pedidas chegarem). */
  private runFontLoop(): void {
    const epoch = this.epoch;
    const stale = (): boolean => epoch !== this.epoch || !this.attached;
    this.loopCut = false;
    const run = this.fontLoop.then(async () => {
      await this.rs.relayout(stale, { view: 'print', webWidthTw: 0 }, (dl) => this.install(dl, this.shell?.report() ?? null));
      // wave 7c (S): a detach stops the loop (no font pass for a detached element); re-attaching resumes it
      if (epoch === this.epoch && !this.attached) this.loopCut = true;
    });
    this.fontLoop = run.catch((e: unknown) => { console.error('[universal-write] engine="rust": layout failed', e); });
  }

  /** Espera o laço de fontes e o layout ficarem quietos (o harness usa). */
  async idle(): Promise<void> {
    let seen: Promise<void> | null = null;
    while (seen !== this.fontLoop) { seen = this.fontLoop; await seen; }
  }

  loadDocx(bytes: Uint8Array, opts: { protected?: boolean } = {}): void {
    const prot = opts.protected ?? true;
    this.docLoads++; // wave B (W1): a later load wins over a .doc still converting
    if (isCompoundFile(bytes)) { this.loadDoc(bytes, prot); return; }
    const session = this.ss.open(bytes, { protected: prot, author: this.el.author, clock: this.clock = new Date(), seed: 1 });
    this.adopt(session, bytes, prot);
  }

  /** wave B (W1): loads since this editor started (a .doc converting is dropped when another load comes first) */
  private docLoads = 0;

  /**
   * wave B (W1): a `.doc` (Word 97-2003) is converted to `.docx` by the `uo-doc.wasm` module (the Rust D4), loaded only when a
   * `.doc` is opened (the configured `configureEngine({ doc })`, or `chunks/uo-doc.wasm` next to this module), then opened as the
   * `.docx`. The conversion is ASYNCHRONOUS (the module compiles on the first `.doc` of the page): `loadDocx` returns at once and
   * the document is adopted when the conversion ends, unless another load or `newDocument()` came first; `idle()` waits for it.
   * A refused file (`DocError`: not a `.doc`, password-protected, a limit) is reported on the console and the current document
   * stays (the TS threw from `loadDocx`).
   */
  private loadDoc(bytes: Uint8Array, prot: boolean): void {
    const seq = this.docLoads;
    const src = (this.source() as { doc?: DocSource } | undefined)?.doc;
    const run = docxOf(bytes, src).then((docx) => {
      if (seq === this.docLoads) this.loadDocx(docx, { protected: prot });
    }).catch((e: unknown) => { console.error('[universal-write] engine="rust": the .doc could not be opened', e); });
    this.fontLoop = this.fontLoop.then(() => run);
  }

  load(bytes: Uint8Array, format = 'auto', opts: { protected?: boolean } = {}): void {
    if (format === 'odt') { this.loadOdt(); return; }
    this.loadDocx(bytes, { protected: opts.protected ?? false });
  }

  loadOdt(): void {
    this.warnOnce('odt', 'engine="rust": .odt is not routed in this wave');
  }

  newDocument(): void {
    this.docLoads++; // wave B (W1)
    const session = this.ss.newBlank({ protected: false, author: this.el.author, lang: this.el.spellDefaultLang() ?? 'pt-BR', clock: this.clock = new Date(), seed: 1 });
    this.adopt(session, null, false);
  }

  /**
   * Desconectado (wave 7c, S): nothing of the document is freed, as the TS `disconnectedCallback` (universal-write.ts
   * 1765–1793 frees no model, layout, history, selection, painter, search or crop state): the session, the shell engine,
   * the layout and every front's state stay, and every API works while detached (queries, edits, undo, save). Only the
   * font loop stops (`stale`) and the spell checker lets its reference go (`hooks.park`, as the TS). An element removed
   * for good frees its document when it is collected (`parkedGone` and the session binding's registries).
   */
  park(): void {
    if (this.attached) { this.attached = false; live.editors--; }
    for (const f of this.hooks.park) f(); // wave 5 (R): hooks (the spell checker's reference, as the TS disconnectedCallback)
    parkedGone.register(this, this.held, this);
  }

  /** Reconectado (wave 7c, S): the same document and element state (no `adopt`: the fronts' state is kept, as the TS). */
  unpark(): void {
    parkedGone.unregister(this);
    if (!this.attached) { this.attached = true; live.editors++; }
    if (this.session && (this.loopCut || !this.dl)) this.runFontLoop();
  }

  // ───────────────────────── layout e pintura ─────────────────────────

  /** O layout depois de uma edição: síncrono, pelo motor incremental; as páginas refeitas perdem a pintura em cache. */
  private relayoutNow(): void {
    const { session, shell } = this;
    const env = this.rs.env;
    if (!session || !shell || !env || env.freed) { this.runFontLoop(); return; }
    const t0 = performance.now();
    // wave 6 (L): the engine lends its result (no copy); the installed layout gives the previous one back (it is stale after)
    const prev = this.dl && !this.dl.freed ? this.dl : null;
    let inner;
    try {
      inner = shell.relayout(session, env.inner, { hyphenationLanguages: LANGS, now: this.clock, prev: prev?.inner ?? null });
    } catch (e) {
      // um trap mata a instância (o próximo uso carrega outra); sem fontes ainda, o laço de fontes refaz
      if (e instanceof WebAssembly.RuntimeError) { this.mod.kill(); throw e; }
      this.runFontLoop();
      return;
    }
    const t1 = performance.now();
    const dl = this.adoptAfter(inner, prev);
    const report = shell.report();
    const t2 = performance.now();
    this.install(dl, report);
    if (this.markOn) {
      const m = this.marks[this.marks.length - 1];
      if (m) { m.relayout = t1 - t0; m.adopt = t2 - t1; m.paint = performance.now() - t2; m.path = report?.path ?? 'full'; m.reason = report?.reason ?? null; }
    }
    const miss = env.takeMissing(); // wave 7 (B, gate-O5): carried to the font loop, not dropped
    if (miss.length) { this.rs.carryMissing(miss); this.runFontLoop(); }
  }

  /** wave 6 (L): a relayout's layout adopted after `prev`: the font keys and decoded images of the shared faces and images */
  private adoptAfter(inner: EngineLayout, prev: DecodedLayout | null): DecodedLayout {
    const dl = this.mod.adopt(inner, prev);
    if (prev) this.rs.inherit(dl, prev);
    return dl;
  }

  private install(dl: DecodedLayout, report: RelayoutReport | null): void {
    const old = this.dl;
    this.dl = dl;
    this.hfItems = [];
    this.caretCache = null;
    if (!report || report.path === 'full' || !old || old.pages.length !== dl.pages.length) this.base.clear();
    // wave 6 (L): only the relaid pages whose page changed lose their painting (`changed`, a subset of `relaid`); D-L4: the
    // canvas stays with the previous layout's decoded page, so `baseOf` repaints only the band that differs
    else for (const i of report.changed ?? range(report.relaid[0], report.relaid[1])) {
      const hit = this.base.get(i);
      if (hit) hit.dirty = { prev: old.bandSnap(i, hit.hf) };
    }
    if (old) this.rs.release(old);
    // wave 6 (L, D-L3, declared): the same canvas sizes keep the buffers of the pages `ensureVisiblePainted` would
    // allocate again (the TS releases every buffer and allocates the visible ones again: ~3 ms a key) and release the
    // others, so the same canvases hold pixels as in the TS; the kept ones are painted again below, overlays included, from
    // the page cache but for the changed pages
    const kept = this.rebuildCanvases(true);
    // the visible pages: allocated and painted (from the page cache, but for the pages laid out again)
    objectsAfterCanvases(this); // wave 5 (O): hooks (the Read mode spread, as the TS refresh)
    let repaint: Set<number> | null = null;
    if (kept) {
      const el = this.el;
      repaint = new Set();
      for (const i of [...el.allocatedPages]) {
        if (this.inVisibleWindow(i)) repaint.add(i);
        else { const c = el.canvases[i]; if (c) { c.width = 1; c.height = 1; } el.allocatedPages.delete(i); }
      }
    }
    this.el.ensureVisiblePainted();
    if (repaint && repaint.size) this.paint(repaint);
    this.positionProxy();
  }

  /**
   * Whether `ensureVisiblePainted` allocates page `i` (universal-write.ts `ensureVisiblePainted`, the same window: one
   * screen before, two after; hidden canvases out) — wave 6 (L, D-L3).
   */
  private inVisibleWindow(i: number): boolean {
    const el = this.el;
    const c = el.canvases[i];
    if (!c || c.style.display === 'none') return false;
    const viewH = el.clientHeight || 900;
    const top = c.offsetTop;
    const bottom = top + c.offsetHeight;
    return bottom >= el.scrollTop - viewH && top <= el.scrollTop + viewH * 2;
  }

  /** `keep` (wave 6, L): with the same sizes the buffers stay (answers true: the caller paints the allocated pages) */
  rebuildCanvases(keep = false): boolean {
    const el = this.el;
    const dl = this.dl;
    if (!dl) return false;
    const scale = PX_PER_TWIP * el.zoom;
    const css = (i: number): { w: string; h: string } => {
      const p = dl.pages[i]!;
      const hTw = this.hooks.pageHeight?.(i) ?? p.heightTw; // wave 7 (A1): hooks (the continuous views' sheet ends at the content)
      return { w: `${Math.round(p.widthTw * scale)}px`, h: `${Math.round(hTw * scale)}px` };
    };
    const n = dl.pages.length;
    const same = el.canvases.length === n && el.canvases.every((c, i) => { const s = css(i); return c.style.width === s.w && c.style.height === s.h; });
    if (same) {
      if (keep) return true;
      // as the TS `rebuildCanvases`: the same canvases (the dblclick target survives), the buffers released; the visible pages
      // are allocated again by ensureVisiblePainted and drawn from the page cache (the virtualization stays the TS one)
      for (const i of el.allocatedPages) { const c = el.canvases[i]; if (c) { c.width = 1; c.height = 1; } }
      el.allocatedPages.clear();
      return false;
    }
    el.container.replaceChildren();
    el.canvases = [];
    el.allocatedPages.clear();
    this.base.clear();
    for (let i = 0; i < n; i++) {
      const s = css(i);
      const c = document.createElement('canvas');
      c.className = 'page';
      c.width = 1;
      c.height = 1;
      c.style.width = s.w;
      c.style.height = s.h;
      el.container.append(c);
      el.canvases.push(c);
    }
    return false;
  }

  private hfOf(i: number): number {
    let h = this.hfItems[i];
    if (h === undefined && this.dl) { h = this.dl.inner.pageInfo(i).hfItems ?? 0; this.hfItems[i] = h; }
    return h ?? 0;
  }

  /** A página `i` (fundo + itens, o cabeçalho/rodapé esmaecido) num canvas em cache, como o `engineBase` do TS. */
  private baseOf(i: number, w: number, h: number, scale: number): HTMLCanvasElement {
    const el = this.el;
    const dl = this.dl!;
    const hooked = this.hooks.baseKey.map((f) => f()).join(''); // wave 5 (S): hooks
    const key = `${w}x${h}|${scale.toFixed(6)}|${el.printRender ? 1 : 0}|${el.pageDark ? 1 : 0}` + hooked;
    const hit = this.base.get(i);
    // wave 7c (V, fix round 1): a base painted while one of its pictures was decoding is painted again whole (`incomplete`)
    if (hit && hit.key === key && !hit.dirty && !hit.incomplete) return hit.canvas;
    // wave 6 (L, D-L4, declared): a page a relayout changed, painted with the same key, no base hook on (the gridlines
    // and the header/footer layers draw from more than the items): only the band whose items differ from the previous
    // layout's page is cleared and painted again (background, hooks and every item, in a band-sized canvas); 'same':
    // nothing to paint; unknown: the whole page, as before
    if (hit && hit.key === key && hit.dirty && !hit.incomplete) {
      const prev = hit.dirty.prev;
      hit.dirty = undefined;
      const hf = Math.min(this.hfOf(i), dl.pages[i]!.items.length);
      const band = prev && hooked === '' ? dl.bandSince(i, prev, hf, BAND_MARGIN_PX / scale) : null;
      if (band === 'same') return hit.canvas;
      if (band) {
        const y0 = Math.max(0, Math.floor(band.y0 * scale) - BAND_MARGIN_PX), y1 = Math.min(h, Math.ceil(band.y1 * scale) + BAND_MARGIN_PX);
        if (y1 > y0) {
          // the band painted in a canvas of its own, shifted by whole rows and BAND_MARGIN_PX taller on each side, then
          // only the band's rows copied over the cleared ones: measured, the rasterizer's antialiasing changes the row
          // where a path is cut (by a clip or a canvas edge: one row, on 6 of 76 fixtures), so no cut row is copied
          const s0 = Math.max(0, y0 - BAND_MARGIN_PX), s1 = Math.min(h, y1 + BAND_MARGIN_PX);
          const sc = (this.bandCanvas ??= document.createElement('canvas'));
          sc.width = w;
          sc.height = s1 - s0;
          const sctx = sc.getContext('2d')!;
          sctx.imageSmoothingEnabled = true;
          sctx.imageSmoothingQuality = 'high';
          sctx.setTransform(scale, 0, 0, scale, 0, -s0);
          const p0 = this.rs.pendingImages;
          this.paintBase(sctx, i, dl, scale);
          if (this.rs.pendingImages !== p0) hit.incomplete = true;
          const ctx = hit.canvas.getContext('2d')!;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, y0, w, y1 - y0);
          ctx.drawImage(sc, 0, y0 - s0, w, y1 - y0, 0, y0, w, y1 - y0);
        }
        return hit.canvas;
      }
    }
    const off = hit?.canvas ?? document.createElement('canvas');
    off.width = w;
    off.height = h;
    const ctx = off.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const p0 = this.rs.pendingImages;
    const hf = this.paintBase(ctx, i, dl, scale);
    this.base.set(i, { key, canvas: off, hf, ...(this.rs.pendingImages !== p0 ? { incomplete: true } : {}) });
    return off;
  }

  /** the page base painted in `ctx` (already in twips): background, the `under` hooks, the items; answers the hf count */
  private paintBase(ctx: CanvasRenderingContext2D, i: number, dl: DecodedLayout, scale: number): number {
    const el = this.el;
    const env = this.rs.paintEnv(dl);
    const page = dl.pages[i]!;
    if (el.printRender) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, page.widthTw, page.heightTw); }
    else dl.paintBackground(ctx, i, env, { devicePxTw: 1 / (PX_PER_TWIP * el.zoom), screen: true, paper: el.pageDark ? '#1e1e1e' : '#ffffff' });
    if (!el.printRender) for (const f of this.hooks.under) f(ctx, i, scale); // wave 5 (S): hooks (the table gridlines, under the content as the TS)
    const n = page.items.length;
    const hf = Math.min(this.hfOf(i), n);
    const dim = el.printRender ? 1 : HF_DIM_ALPHA;
    const layers = this.hooks.layers?.(i, hf, n, dim); // wave 5 (S): hooks (the header/footer edit dims the body)
    if (layers) { for (const [from, to, alpha] of layers) if (to > from) dl.paintItems(ctx, i, env, { from, to, alpha }); } else {
    if (hf > 0) dl.paintItems(ctx, i, env, { from: 0, to: hf, alpha: dim });
    if (n > hf) dl.paintItems(ctx, i, env, { from: hf, to: n, alpha: 1 });
    }
    return hf;
  }

  /** O cursor da seleção no layout de agora (cache por layout e seleção). */
  private caret(): Caret | null {
    const { dl, session } = this;
    if (!dl || !session) return null;
    const sel = JSON.stringify(this.el.selection);
    if (this.caretCache && this.caretCache.dl === dl && this.caretCache.sel === sel) return this.caretCache.caret;
    const caret = session.caretRect(dl.inner);
    this.caretCache = { dl, sel, caret };
    return caret;
  }

  paint(filter?: Set<number>): void {
    const el = this.el;
    const dl = this.dl;
    if (!dl || !this.session || el.canvases.length === 0) return;
    // wave 6 (L, declared): a relayout that failed after its pages were consumed leaves the installed layout STALE (no
    // pages): the canvases keep the previous pixels until the font loop installs a layout (painting would blank them)
    if (dl.inner.stale) return;
    const active = filter ?? el.allocatedPages;
    const dpr = window.devicePixelRatio || 1;
    const { anchor, focus } = el.selection;
    const hasSel = !samePos(anchor, focus);
    const hideSel = this.hooks.hideSelection.some((f) => f()); // wave 5 (S): hooks (a selection of cells replaces the text selection and the caret)
    const caret = !hasSel && !hideSel && el.caretVisible && !el.printRender && el.view !== 'read' ? this.caret() : null;
    for (const i of active) {
      const c = el.canvases[i];
      if (!c || !dl.pages[i]) continue;
      // wave 7 (A1): hooks (a continuous view's sheet taller than a strip: painted in strips of at most 4000 CSS px over its
      // canvas, as the TS tiles; each strip's context offsets every transform by its top, so the painting below is the page's)
      const tiles = this.hooks.tiles?.(i, c) ?? null;
      if (tiles) {
        for (const t of tiles) this.paintOn(i, t.ctx, t.w, t.h, t.oy, t.scale, this.stripBaseOf(i, t, dl), hasSel, hideSel, caret, dpr);
        continue;
      }
      if (c.width <= 1) continue;
      const bs = c.width / (parseFloat(c.style.width) || c.width);
      const scale = PX_PER_TWIP * el.zoom * bs;
      this.paintOn(i, c.getContext('2d')!, c.width, c.height, 0, scale, this.baseOf(i, c.width, c.height, scale), hasSel, hideSel, caret, dpr);
    }
  }

  /** wave 7 (A1): the base of each strip of a tall continuous sheet (the page's base cache, per strip: by layout and key) */
  private readonly stripBases = new WeakMap<object, { dl: DecodedLayout; key: string; canvas: HTMLCanvasElement; incomplete?: boolean }>();

  /** wave 7 (A1): strip `t`'s base (background, `under` hooks, items) for page `i`, painted again when the layout or the key changes */
  private stripBaseOf(i: number, t: { ref: object; base: HTMLCanvasElement; baseCtx: CanvasRenderingContext2D; w: number; h: number; oy: number; scale: number }, dl: DecodedLayout): HTMLCanvasElement {
    const el = this.el;
    const key = `${t.w}x${t.h}|${t.oy}|${t.scale.toFixed(6)}|${el.printRender ? 1 : 0}|${el.pageDark ? 1 : 0}` + this.hooks.baseKey.map((f) => f()).join('');
    const hit = this.stripBases.get(t.ref);
    if (hit && hit.dl === dl && hit.key === key && !hit.incomplete) return hit.canvas;
    // the strip's own base canvas, its context offset by the strip's top as the strip's (the page's painting lands on it)
    const off = t.base, ctx = t.baseCtx;
    if (off.width !== t.w || off.height !== t.h) { off.width = t.w; off.height = t.h; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, t.oy, t.w, t.h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.setTransform(t.scale, 0, 0, t.scale, 0, 0);
    const p0 = this.rs.pendingImages;
    this.paintBase(ctx, i, dl, t.scale);
    this.stripBases.set(t.ref, { dl, key, canvas: off, ...(this.rs.pendingImages !== p0 ? { incomplete: true } : {}) });
    return off;
  }

  /**
   * Page `i` painted on `ctx` (`w` × `h` device px, the page's rows from `oy`): the base (the cached `base` canvas, or painted
   * directly), the hooks, the selection, the caret. Wave 7 (A1): split from `paint` for the strips of the continuous views.
   */
  private paintOn(
    i: number, ctx: CanvasRenderingContext2D, w: number, h: number, oy: number, scale: number, base: HTMLCanvasElement | null,
    hasSel: boolean, hideSel: boolean, caret: Caret | null, dpr: number,
  ): void {
    const el = this.el;
    const dl = this.dl!;
    {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, oy, w, h);
      if (base) ctx.drawImage(base, 0, oy);
      else {
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        this.paintBase(ctx, i, dl, scale);
        ctx.restore();
      }
      // wave 7 (A1): hooks (the page content the TS paints in print too: the plugin inlines' own drawing)
      if (this.hooks.content.length) { ctx.save(); ctx.setTransform(scale, 0, 0, scale, 0, 0); for (const f of this.hooks.content) f(ctx, i, scale); ctx.restore(); }
      // wave 5 fronts: hooks (the screen overlays, under the selection, as the TS paintEngine)
      if (!el.printRender && this.hooks.paint.length) { ctx.save(); ctx.setTransform(scale, 0, 0, scale, 0, 0); for (const f of this.hooks.paint) f(ctx, i, scale); ctx.restore(); }
      if (hasSel && !hideSel && !el.printRender) {
        ctx.save();
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        ctx.fillStyle = SEL_FILL;
        for (const r of this.session!.selectionRects(dl.inner, i)) {
          if (r.xf) { ctx.save(); ctx.transform(r.xf[0]!, r.xf[1]!, r.xf[2]!, r.xf[3]!, r.xf[4]!, r.xf[5]!); }
          ctx.fillRect(r.x, r.y, Math.max(0, r.w), r.h);
          if (r.xf) ctx.restore();
        }
        ctx.restore();
      }
      if (!el.printRender && this.hooks.overlay.length) { ctx.save(); ctx.setTransform(scale, 0, 0, scale, 0, 0); for (const f of this.hooks.overlay) f(ctx, i, scale); ctx.restore(); } // wave 5 (S): hooks (over the selection, as the TS hf bands)
      if (caret && caret.page === i) {
        ctx.fillStyle = el.pageDark ? '#e8eaed' : '#000';
        const xf = caret.xf;
        if (xf) {
          const ap = (x: number, y: number): [number, number] => [xf[0]! * x + xf[2]! * y + xf[4]!, xf[1]! * x + xf[3]! * y + xf[5]!];
          const [ax, ay] = ap(caret.x, caret.y), [bx, by] = ap(caret.x, caret.y + caret.h);
          ctx.save();
          ctx.strokeStyle = ctx.fillStyle;
          ctx.lineWidth = Math.max(1, dpr);
          ctx.beginPath(); ctx.moveTo(ax * scale, ay * scale); ctx.lineTo(bx * scale, by * scale); ctx.stroke();
          ctx.restore();
        } else ctx.fillRect(caret.x * scale, caret.y * scale, Math.max(1, dpr), caret.h * scale);
      }
    }
  }

  /** A textarea junto ao cursor (o navegador rola o elemento focado; o IME aparece no lugar). */
  positionProxy(): void {
    const el = this.el;
    const c = this.caret();
    const canvas = c ? el.canvases[c.page] : undefined;
    if (!c || !canvas) { el.input.style.top = '0px'; el.input.style.left = '0px'; this.proxyCanvasAt = null; return; }
    const scale = PX_PER_TWIP * el.zoom;
    this.proxyCanvasAt = [canvas, canvas.offsetLeft, canvas.offsetTop]; // (WordCraft study, page, F-1)
    el.input.style.left = `${Math.round(canvas.offsetLeft + c.x * scale)}px`;
    el.input.style.top = `${Math.round(canvas.offsetTop + c.y * scale)}px`;
    el.input.style.height = `${Math.max(8, Math.round(c.h * scale))}px`;
  }

  scrollCaretIntoView(): void {
    const el = this.el;
    const c = this.caret();
    const canvas = c ? el.canvases[c.page] : undefined;
    if (!c || !canvas) return;
    const scale = PX_PER_TWIP * el.zoom;
    const top = canvas.offsetTop + c.y * scale;
    const bottom = top + c.h * scale;
    const viewH = el.clientHeight || 900;
    const MARGIN = 8;
    if (top >= el.scrollTop + MARGIN && bottom <= el.scrollTop + viewH - MARGIN) return;
    el.animateScrollTo(Math.max(0, top < el.scrollTop + MARGIN ? top - MARGIN - 32 : bottom - viewH + MARGIN + 32));
  }

  refresh(): void {
    this.el.cancelQueuedRefresh();
    if (!this.session) return;
    // nova época do relógio (D-LA7-24): os campos de data andam; o layout seguinte é completo
    this.clock = new Date();
    this.relayoutNow();
    this.el.onSelectionChange?.(); this.el.chromeSync?.();
  }

  refreshView(): void {
    this.rebuildCanvases();
    this.base.clear();
    for (const i of this.el.allocatedPages) { const c = this.el.canvases[i]; if (c) { c.width = 1; c.height = 1; } }
    this.el.allocatedPages.clear();
    objectsAfterCanvases(this); // wave 5 (O): hooks (the Read mode spread, as the TS refreshView)
    this.el.ensureVisiblePainted();
    this.positionProxy();
    this.el.onSelectionChange?.(); this.el.chromeSync?.();
  }

  refreshSelection(): void {
    if (this.hooks.selection.some((f) => f())) { this.el.onSelectionChange?.(); this.el.chromeSync?.(); return; }
    this.paint();
    this.positionProxy();
    this.el.onSelectionChange?.(); this.el.chromeSync?.();
  }

  repaint(): void {
    this.base.clear();
    this.paint();
  }

  layoutPageCount(): number { return this.dl?.pages.length ?? 0; }

  /** A página visível (centro da vista), 1-based: o `currentPage` do TS sobre as páginas do layout da sessão. */
  currentPage(): number {
    const el = this.el;
    const center = el.scrollTop + (el.clientHeight || 900) / 2;
    let best = 0;
    let bestDist = Infinity;
    el.canvases.forEach((c, i) => {
      const d = Math.abs(c.offsetTop + c.offsetHeight / 2 - center);
      if (d < bestDist) { bestDist = d; best = i; }
    });
    return Math.max(1, Math.min(best + 1, this.layoutPageCount()));
  }

  /**
   * O zoom de "Largura da página" (o `pageWidthZoom` do TS): a largura da página do cursor (a da seção do foco no
   * modo de impressão, o único desta onda) em vez de `sect().pageWidthTwips`.
   */
  pageWidthZoom(): number {
    const el = this.el;
    const dl = this.dl;
    if (!dl || dl.pages.length === 0) return el.zoom;
    const page = dl.pages[this.caret()?.page ?? 0] ?? dl.pages[0]!;
    const cs = getComputedStyle(el.container);
    const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const avail = el.pagesViewportWidth() - pad - 2;
    return Math.min(5, Math.max(0.1, Math.floor((avail / (page.widthTw * PX_PER_TWIP)) * 100) / 100));
  }

  /**
   * A barra de status (o `stats` do TS): palavras e caracteres pelo texto dos parágrafos do corpo da sessão
   * (`paraText`; ED-20: a marca de referência de nota e o texto de um inline de plugin contam como o texto do run),
   * em cache até a próxima mudança do documento.
   */
  stats(): { pages: number; words: number; chars: number; paragraph: number; page: number } {
    if (!this.textStats || this.textStats.gen !== this.textGen) {
      let words = 0, chars = 0;
      const s = this.session;
      const n = s?.storyInfo().paras ?? 0;
      for (let i = 0; i < n; i++) {
        const t = s!.paraText(i) ?? '';
        chars += t.length;
        words += (t.match(/\S+/g) ?? []).length;
      }
      this.textStats = { gen: this.textGen, words, chars };
    }
    return {
      pages: this.layoutPageCount(),
      page: this.currentPage(),
      words: this.textStats.words,
      chars: this.textStats.chars,
      paragraph: this.el.selection.focus.para + 1,
    };
  }

  paintPageThumbnail(page: number, canvas: HTMLCanvasElement, cssWidth: number): boolean {
    const dl = this.dl;
    const p = dl?.pages[page];
    if (!dl || !p) return false;
    const dpr = window.devicePixelRatio || 1;
    const scale = cssWidth / p.widthTw;
    canvas.width = Math.max(1, Math.round(p.widthTw * scale * dpr));
    canvas.height = Math.max(1, Math.round(p.heightTw * scale * dpr));
    canvas.style.width = `${Math.round(p.widthTw * scale)}px`;
    canvas.style.height = `${Math.round(p.heightTw * scale)}px`;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    const env = this.rs.paintEnv(dl);
    dl.paintBackground(ctx, page, env, { devicePxTw: 1 / scale, screen: true, paper: this.el.pageDark ? '#1e1e1e' : '#ffffff' });
    dl.paintItems(ctx, page, env, {});
    return true;
  }

  /** A fonte resolvida mudou (o resolvedor único): o laço de fontes de novo. */
  onFontsResolved(): void {
    if (this.session) this.runFontLoop();
  }

  queueRefresh(): void {
    if (this.session) this.runFontLoop();
  }

  // ───────────────────────── edição ─────────────────────────

  private warnOnce(key: string, msg: string, detail?: unknown): void {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    console.warn(msg, detail ?? '');
  }

  /** Aplica a resposta da sessão: seleção, histórico, layout (só se algo mudou), eventos, barras. */
  private apply(o: ExecOutcome | null, what = 'command'): boolean {
    if (!o) return false;
    if (o.t === 'error') { this.warnOnce(`error:${what}`, `[universal-write] engine="rust": ${what} refused`, o.v); return false; }
    if (o.t === 'jobs') {
      if (objectsJobs(this, o, what)) return true; // wave 5 (O): hooks (the two-phase jobs: decode/encode images)
      // um comando de duas fases que esta onda não atende (decodificar imagem…): cancelado
      this.session?.cancelPending();
      this.warnOnce(`jobs:${what}`, `[universal-write] engine="rust": ${what} needs jobs, not routed`);
      return false;
    }
    const el = this.el;
    const cs = o;
    el.selection = { anchor: { ...cs.selection.anchor }, focus: { ...cs.selection.focus } };
    el.dirty = cs.dirty ?? false;
    this.canUndoV = cs.canUndo ?? false;
    this.canRedoV = cs.canRedo ?? false;
    this.gen++;
    el.caretVisible = true;
    const changed = cs.stories.length > 0 || !!cs.formatting;
    if (changed && this.markOn) this.marks.push({ exec: 0, relayout: 0, adopt: 0, paint: 0, path: '', reason: null });
    // wave 6, L (ED-315 superseded, gate R-3): a `formatting` ChangeSet no longer clears the engine (wave 5's
    // `shell.clear()` dropped the paragraph memo on every Enter: `sections.sync` flags `formatting`); LA7 itself sees the
    // style edits (tests/shell_native.rs F) and the object scripts' end pages are the same with or without a drop (gate-C1)
    if (changed) { this.textGen++; this.relayoutNow(); }
    else if (!this.hooks.selection.some((f) => f())) { this.caretCache = null; this.paint(); this.positionProxy(); }
    for (const ev of cs.events) this.dispatch(ev);
    this.scrollCaretIntoView();
    el.onSelectionChange?.(); el.chromeSync?.();
    return true;
  }

  private dispatch(ev: SessionEvent): void {
    // `uw-pasted` travels without detail (F8-D3): the shell answers it with `pasteOptions()`, as the TS `pasteOptions(d)`
    if (ev.t === 'uw-pasted') { this.el.dispatchEvent(new CustomEvent('uw-pasted', { detail: this.pasteOptions() })); return; }
    const { t, ...rest } = ev as SessionEvent & Record<string, unknown>;
    this.el.dispatchEvent(Object.keys(rest).length ? new CustomEvent(t, { detail: rest }) : new CustomEvent(t));
  }

  private command(cmd: SessionCommand, what: string): boolean {
    if (!this.session) return false;
    return this.apply(this.session.command(cmd), what);
  }

  /** The TS `locked()` (universal-write.ts 2124: `protectedMode || view === 'read'`), and no session. Wave 7 (F1): the read
   *  view too — the session refuses there as well, but the shell answered as if the edit ran (`pasteCells` true). */
  private locked(): boolean { return this.el.protectedMode || this.el.view === 'read' || !this.session; }

  type(text: string): void {
    if (this.locked()) return;
    const before = new CustomEvent('uw-before-input', { cancelable: true, detail: { text } });
    if (!this.el.dispatchEvent(before)) return;
    const t0 = performance.now();
    const o = this.session!.type(text);
    const exec = performance.now() - t0;
    this.apply(o, 'type');
    if (this.markOn) { const m = this.marks[this.marks.length - 1]; if (m) m.exec = exec; }
  }

  pressEnter(): void { if (!this.locked()) this.apply(this.session!.enter(), 'enter'); }

  /**
   * Tab / Shift+Tab (the TS `bindEvents`): at the start of a list item (or with several paragraphs selected) the list
   * level changes; otherwise Tab types a tab and Shift+Tab does nothing. The session's `changeListLevel` answers no
   * change when no selected paragraph is a list item (the TS `false`): then the tab. ED-26: the TS asks whether the
   * FOCUS paragraph is a list item, the session whether any selected one is (they differ only for a multi-paragraph
   * selection whose focus paragraph is not in a list).
   */
  private tab(shift: boolean): void {
    const s = this.session;
    if (!s || this.locked()) return;
    const { anchor, focus } = this.el.selection;
    const start = cmpPos(anchor, focus) <= 0 ? anchor : focus;
    if (anchor.para !== focus.para || start.offset === 0) {
      const o = s.command({ t: 'list', v: { t: 'changeListLevel', delta: shift ? -1 : 1 } });
      if (o?.t === 'done' && (o.stories.length > 0 || o.events.length > 0 || o.formatting)) { this.apply(o, 'changeListLevel'); return; }
      // the formatting policy's list levels (the TS `changeListLevel` answers true at the limit, so the Tab types nothing):
      // with a policy that limits lists, a list item the session did not move was at the limit
      if (!shift) {
        const el = this.el as unknown as { resolvedFormattingPolicy(): { lists?: unknown } | null; listInfo(): unknown };
        if (el.resolvedFormattingPolicy()?.lists && el.listInfo()) return;
      }
    }
    if (!shift) this.type('\t');
  }

  moveCaret(dir: 'left' | 'right' | 'up' | 'down' | 'home' | 'end' | 'wordLeft' | 'wordRight', extend: boolean): void {
    if (!this.session) return;
    if (this.hooks.move.some((f) => f(dir, extend))) return; // wave 5 (S): hooks (tableNavigate)
    this.apply(this.session.moveCaret(dir, extend, this.dl?.inner ?? null), 'moveCaret');
  }

  moveWord(dir: -1 | 1, extend: boolean): void { this.moveCaret(dir < 0 ? 'wordLeft' : 'wordRight', extend); }

  /** Ctrl+Backspace/Delete (o `deleteWord` do TS composto: sem seleção, seleciona até a palavra e apaga; ED-deleteWord). */
  deleteWord(dir: -1 | 1): void {
    const s = this.session;
    if (!s || this.locked()) return;
    const { anchor, focus } = this.el.selection;
    if (samePos(anchor, focus)) {
      // wave 6 (C): the word move extends from the caret (the TS `this.selection = { anchor: before, focus: after }`:
      // the float selection and pending props kept, unlike the routed `setSelection`)
      const r = s.moveCaret(dir < 0 ? 'wordLeft' : 'wordRight', true, null);
      if (r?.t !== 'done') return;
      const to = r.selection.focus;
      // as the TS: no word to delete (the story's start or end) = nothing at all (no snapshot, no event)
      if (samePos(to, focus)) return;
    }
    this.apply(dir < 0 ? s.backspace() : s.delete(), 'deleteWord');
  }

  undo(): void { if (this.session) this.apply(this.session.undo(), 'undo'); }
  redo(): void { if (this.session) this.apply(this.session.redo(), 'redo'); }
  popHistory(): void { /* o histórico é da sessão */ }
  canUndo(): boolean { return this.canUndoV; }
  canRedo(): boolean { return this.canRedoV; }

  isDirty(): boolean { return this.el.dirty; }
  setDirty(dirty: boolean): void { if (this.session) this.apply(this.session.setDirty(dirty), 'setDirty'); }
  isProtected(): boolean { return this.el.protectedMode; }

  enableEditing(): void {
    if (!this.el.protectedMode || !this.session) return;
    const o = this.session.command({ t: 'settings', v: { t: 'setProtected', on: false } });
    this.el.protectedMode = false;
    const had = o?.t === 'done' && o.events.some((e) => e.t === 'uw-protected');
    this.apply(o, 'enableEditing');
    if (!had) this.el.dispatchEvent(new CustomEvent('uw-protected', { detail: { active: false, hasFields: this.hasFields() } })); // wave 7 (A1): was false
    this.el.input.focus({ preventScroll: true });
  }

  /** wave 7 (A1): `hasExternalFields()` of the element (front A1's handler over the session) for the uw-protected detail */
  private hasFields(): boolean {
    const f = (this.el as unknown as { hasExternalFields?: () => boolean }).hasExternalFields;
    try { return !!f?.call(this.el); } catch { return false; }
  }

  isEmpty(): boolean {
    const i = this.session?.storyInfo();
    return !i || (i.paras <= 1 && i.lastLength === 0);
  }

  setSelection(anchor: Pos, focus: Pos = anchor): void {
    if (!this.session) return;
    this.apply(this.session.setSelection(anchor, focus), 'setSelection');
  }

  selectAll(): void { this.command({ t: 'navigation', v: { t: 'selectAll' } }, 'selectAll'); }

  selectedText(): string {
    if (!this.session || samePos(this.el.selection.anchor, this.el.selection.focus)) return '';
    const a = this.session.query({ t: 'selectedText' });
    return typeof a.v === 'string' ? a.v : '';
  }

  /** Retângulo do cursor (coordenadas da tela): só o do foco da seleção (outra posição: null, ED-caretRectAt). */
  caretRectAt(pos: Pos): { x: number; y: number; h: number } | null {
    if (!samePos(pos, this.el.selection.focus)) return null;
    const c = this.caret();
    const canvas = c ? this.el.canvases[c.page] : undefined;
    if (!c || !canvas) return null;
    const scale = PX_PER_TWIP * this.el.zoom;
    const rc = canvas.getBoundingClientRect();
    return { x: rc.left + c.x * scale, y: rc.top + c.y * scale, h: c.h * scale };
  }

  getSelectionState(): unknown {
    if (this.stateCache && this.stateCache.gen === this.gen) return this.stateCache.v;
    const s = this.session?.selectionState();
    // `src` (the lossless source id) travels as an option of an option (`{ value }`): the TS form is the number
    const flat = (o: object): Record<string, unknown> => {
      const r: Record<string, unknown> = { ...o };
      const src = r['src'];
      if (src && typeof src === 'object' && 'value' in src) r['src'] = (src as { value: unknown }).value;
      return r;
    };
    const v = { run: flat(s?.run ?? {}), para: flat(s?.para ?? {}), view: this.el.view, marks: this.el.showMarks, table: null };
    for (const f of this.hooks.state) f(v as Record<string, unknown>); // wave 5 (S): hooks (getTableState)
    this.stateCache = { gen: this.gen, v };
    return v;
  }

  // ── formatação (comandos da sessão; o estado de casca que o TS guarda é replicado: o estilo do botão Sublinhado) ──
  toggleRunProp(key: string): void {
    if (key === 'underline') { this.toggleUnderline(); return; }
    this.command({ t: 'format', v: { t: 'toggleRunProp', key, button: this.ulButton } }, 'toggleRunProp');
  }
  toggleUnderline(style: string = this.ulButton): void { this.command({ t: 'format', v: { t: 'toggleUnderline', style, button: this.ulButton } }, 'toggleUnderline'); }
  setUnderline(style: string): void {
    if (style !== 'none') this.ulButton = style;
    this.command({ t: 'format', v: { t: 'setUnderline', style } }, 'setUnderline');
  }
  underlineButtonStyle(): string { return this.ulButton; }
  setFontFamily(name: string): void { this.command({ t: 'format', v: { t: 'setFontFamily', name } }, 'setFontFamily'); }
  setFontSize(pt: number): void { this.command({ t: 'format', v: { t: 'setFontSize', pt } }, 'setFontSize'); }
  growFont(delta: number): void { this.command({ t: 'format', v: { t: 'growFont', delta } }, 'growFont'); }
  setColor(color: string | { themeColor: string; tint?: number; shade?: number } | undefined): void {
    const c = color === undefined ? undefined : typeof color === 'string' ? { t: 'hex', v: color.replace(/^#/, '').toUpperCase() } : { t: 'theme', ...color };
    this.command({ t: 'format', v: { t: 'setColor', ...(c ? { color: c } : {}) } }, 'setColor');
  }
  setHighlight(name: string | undefined): void { this.command({ t: 'format', v: { t: 'setHighlight', ...(name !== undefined ? { name } : {}) } }, 'setHighlight'); }
  clearFormatting(): void { this.command({ t: 'format', v: { t: 'clearFormatting' } }, 'clearFormatting'); }
  clearCharacterFormatting(): void { this.command({ t: 'style', v: { t: 'clearCharacterFormatting' } }, 'clearCharacterFormatting'); }
  changeCase(mode: string): void { this.command({ t: 'format', v: { t: 'changeCase', mode } }, 'changeCase'); }
  toggleVertAlign(kind: string): void { this.command({ t: 'format', v: { t: 'toggleVertAlign', kind } }, 'toggleVertAlign'); }
  setCharSpacing(twips: number | undefined): void { this.command({ t: 'format', v: { t: 'setCharSpacing', ...(twips !== undefined ? { twips } : {}) } }, 'setCharSpacing'); }
  setAlignment(alignment: string): void { this.command({ t: 'paragraph', v: { t: 'setAlignment', alignment } }, 'setAlignment'); }
  indent(delta: number): void { this.command({ t: 'paragraph', v: { t: 'indent', delta } }, 'indent'); }
  setLineSpacing(line: number): void { this.command({ t: 'paragraph', v: { t: 'setLineSpacing', line } }, 'setLineSpacing'); }
  setSpaceBefore(twips: number | undefined): void { this.command({ t: 'paragraph', v: { t: 'setSpaceBefore', ...(twips !== undefined ? { twips } : {}) } }, 'setSpaceBefore'); }
  setSpaceAfter(twips: number | undefined): void { this.command({ t: 'paragraph', v: { t: 'setSpaceAfter', ...(twips !== undefined ? { twips } : {}) } }, 'setSpaceAfter'); }
  setShading(hex: string | undefined): void { this.command({ t: 'paragraph', v: { t: 'setShading', ...(hex !== undefined ? { hex } : {}) } }, 'setShading'); }
  clearParagraphFormatting(): void { this.command({ t: 'paragraph', v: { t: 'clearParagraphFormatting' } }, 'clearParagraphFormatting'); }
  toggleList(kind: string): void { this.command({ t: 'list', v: { t: 'toggleList', bullet: kind === 'bullet' } }, 'toggleList'); }
  removeList(): void { this.command({ t: 'list', v: { t: 'removeList' } }, 'removeList'); }
  changeListLevel(delta: number): boolean { return this.command({ t: 'list', v: { t: 'changeListLevel', delta } }, 'changeListLevel'); }
  applyStyle(styleId: string | undefined): void { this.command({ t: 'style', v: { t: 'applyStyle', ...(styleId !== undefined ? { styleId } : {}) } }, 'applyStyle'); }

  /**
   * `currentStyles()` (o TS: o estilo do parágrafo do foco, senão o padrão do documento; o de caractere de
   * `pendingProps ?? currentProps()`) pelo estado da barra da sessão. ED-23: sem estilo no parágrafo, `Normal` (a
   * sessão não expõe o `w:default` de parágrafo do documento).
   */
  currentStyles(): { paragraph: string; character?: string } {
    const s = this.session?.selectionState();
    return { paragraph: s?.para.styleId ?? 'Normal', character: s?.run.charStyle };
  }

  // ── fontes no arquivo (as opções do DOCUMENTO: lidas da sessão, que as leu do pacote ao abrir) ──
  getFontEmbedding(): { embed: boolean; subset: boolean; skipCommonFonts: boolean } {
    const a = this.session?.query({ t: 'fontEmbedding' }) as { embed?: boolean; subset?: boolean; skipCommonFonts?: boolean } | undefined;
    return { embed: !!a?.embed, subset: !!a?.subset, skipCommonFonts: !!a?.skipCommonFonts };
  }

  /** O TS: nada quando nada muda; senão as opções novas e o documento alterado (a sessão: `set fontEmbedding`). */
  setFontEmbedding(patch: { embed?: boolean; subset?: boolean; skipCommonFonts?: boolean }): void {
    const s = this.session;
    if (!s) return;
    const cur = this.getFontEmbedding();
    const keys = ['embed', 'subset', 'skipCommonFonts'] as const;
    if (keys.every((k) => patch[k] === undefined || patch[k] === cur[k])) return;
    const p: { embed?: boolean; subset?: boolean; skipCommonFonts?: boolean } = {};
    for (const k of keys) if (patch[k] !== undefined) p[k] = !!patch[k];
    this.apply(s.setFontEmbedding(p), 'setFontEmbedding');
  }

  // ── área de transferência (recortar/copiar: texto e HTML do recorte; colar pelo teclado: `pasteData`, ED-16) ──
  private clip(e: ClipboardEvent, cut: boolean): void {
    if (!this.session) return;
    e.preventDefault();
    // wave 6 (C): no early return on a collapsed selection — the session's copy/cut port the TS early returns and the
    // `floatSel` branch (a selected drawing object). The keyboard's Ctrl+C/X no longer reach here (onKey: `el.copy()`)
    const o = this.session.command({ t: 'clipboard', v: { t: cut ? 'cut' : 'copy' } });
    const c = this.session.copied();
    if (c && e.clipboardData) {
      e.clipboardData.setData('text/plain', c.text);
      if (c.html) e.clipboardData.setData('text/html', c.html);
    }
    if (cut) this.apply(o, 'cut');
    if (c) for (const f of this.hooks.copied) f(); // wave 5 (R): hooks (the Office Clipboard pane, the TS rememberClip)
  }
  // the TS methods are `async` (the bars chain `.then` on them)
  async copy(): Promise<void> { this.warnOnce('copy()', '[universal-write] engine="rust": copy() without a clipboard event is not routed (Ctrl+C works)'); }
  async cut(): Promise<void> { this.warnOnce('cut()', '[universal-write] engine="rust": cut() without a clipboard event is not routed (Ctrl+X works)'); }
  async paste(): Promise<void> { this.warnOnce('paste()', '[universal-write] engine="rust": paste() without a clipboard event is not routed (Ctrl+V works)'); }
  async pastePlain(): Promise<void> { await this.paste(); }
  pasteText(text: string): void { if (!this.locked()) this.command({ t: 'clipboard', v: { t: 'pasteText', text } }, 'pasteText'); }

  /**
   * O evento paste (Ctrl+V, Ctrl+Shift+V): o ouvinte `paste` do `bindEvents` do TS — `text/plain`, `text/html` (a
   * árvore do DOMParser codificada por `encodePaste`, a fronteira D2b-F8), `withRich` (a cópia interna, se o texto do
   * sistema ainda é o dela) e o modo `text` depois de Ctrl+Shift+V — pela `clipboard.pasteData` da sessão (o port de
   * `pasteData`: o anel, `uw-pasted`). A largura do conteúdo vai ausente: a da seção do corpo (F8-D3; ED-16). Uma imagem
   * sem texto nem HTML (a decodificação de duas fases) não é roteada nesta onda.
   */
  private onPaste(e: ClipboardEvent): void {
    e.preventDefault();
    const cd = e.clipboardData;
    const plain = this.plainNext;
    this.plainNext = false;
    const text = cd?.getData('text/plain') ?? '';
    const html = cd?.getData('text/html') ?? '';
    const file = cd ? [...cd.files].find((x) => /^image\/(png|jpeg|gif|bmp|webp)$/.test(x.type)) : undefined;
    if (file && !text && !html) { void objectsPasteImage(this, file, plain); return; } // wave 5 (O): hooks (the image paste: a decode job)
    const pics = html ? htmlPictures(html) : null;
    if (pics) {
      // an embedded WebP: the paste goes on with its PNG
      const session = this.session;
      void pics.then((h) => { if (this.session === session && !this.locked()) this.pasteParts(text, h, plain); });
    } else this.pasteParts(text, html, plain);
  }

  private pasteParts(text: string, html: string, plain: boolean): void {
    let tree: Uint8Array | undefined;
    if (html) {
      try { tree = encodePaste(html, fragmentOf).bytes; } catch (err) { this.warnOnce('paste-tree', '[universal-write] engine="rust": the HTML paste tree failed (pasting the text)', err); }
    }
    this.command({
      t: 'clipboard',
      v: { t: 'pasteData', text, ...(tree ? { html: tree } : {}), rich: 'withRich', ...(plain ? { mode: 'text' } : {}), layout: {} },
    }, 'paste');
  }

  /**
   * As Opções de Colagem da última colagem (`pasteOptions()` da sessão, na forma do TS: `nomerge`, `current` e
   * `currentList` só enquanto a última colagem pode ser refeita).
   */
  pasteOptions(): { modes: string[]; list: string[]; current?: string; currentList?: string | null } {
    const a = this.session?.query({ t: 'pasteOptions' }) as { modes?: string[]; list?: string[]; current?: { f0: string; f1?: string } } | undefined;
    const lst = (l: string): string => (l === 'noMerge' ? 'nomerge' : l);
    const o = { modes: a?.modes ?? [], list: (a?.list ?? []).map(lst) };
    return a?.current ? { ...o, current: a.current.f0, currentList: a.current.f1 !== undefined ? lst(a.current.f1) : null } : o;
  }

  /** Refaz a última colagem com outra opção (o botão e o menu Ctrl das Opções de Colagem: K, M, T, U; listas). */
  repaste(mode: string, list?: string): void {
    if (this.locked()) return;
    const l = list === undefined ? undefined : list === 'nomerge' ? 'noMerge' : list;
    this.command({ t: 'clipboard', v: { t: 'repaste', mode, ...(l !== undefined ? { list: l } : {}), layout: {} } }, 'repaste');
  }

  /** Onde fica o botão das Opções de Colagem: abaixo do fim da última colagem (só quando o cursor está nele, ED-5). */
  pasteButtonRect(): { x: number; y: number } | null {
    const r = this.session?.query({ t: 'lastPasteRange' }) as { value?: { end: Pos } } | undefined;
    const c = r?.value ? this.caretRectAt(r.value.end) : null;
    return c ? { x: c.x + 4, y: c.y + c.h + 2 } : null;
  }

  // os formatos que esta onda não exporta: um erro claro (o TS de um mutador desligado devolveria undefined: o
  // Salvar Como .odt da barra gravaria nada; ED-18)
  exportOdt(): Uint8Array { throw new Error('engine="rust": exporting .odt is not routed in this wave'); }
  exportXps(): Uint8Array { throw new Error('engine="rust": exporting .xps is not routed in this wave'); }
  async exportHtml(): Promise<string> { throw new Error('engine="rust": exporting HTML is not routed in this wave'); }
  async exportMarkdown(): Promise<string> { throw new Error('engine="rust": exporting Markdown is not routed in this wave'); }

  // ── salvar ──
  saveDocx(): Uint8Array {
    if (!this.session) throw new Error('document not loaded');
    return this.session.save();
  }

  private readonly shrunk = new PictureShrinkCache();

  async saveDocxWithFonts(): Promise<Uint8Array> {
    const s = this.session;
    if (!s) throw new Error('document not loaded');
    const req = s.fontRequests();
    const resolver = FontResolver.shared();
    const faces = await Promise.all(req.requests.map(async (r) => {
      try {
        const [res] = await resolver.resolveWithFile([r.family]);
        if (res && !res.faces[r.variant as FontVariant]) await resolver.loadFace(res, r.variant as FontVariant);
        return res?.faces[r.variant as FontVariant] ?? undefined;
      } catch { return undefined; }
    }));
    const out = s.saveWithFonts(faces);
    if (!out) throw new Error('save failed');
    for (const ev of out.events) this.dispatch(ev);
    // 0.12.1: the file has the pictures at the size they are shown with, as Word's; the document keeps its originals
    return this.el.hasAttribute('nopicturecompression') ? out.bytes : shrinkPictures(this.ss, out.bytes, PICTURE_PPI, this.shrunk);
  }

  /**
   * Gate W5: the PDF of the document as it is now (the TS rule: serialized, laid out, painted; without edits the ORIGINAL bytes,
   * D12), written in a Web Worker (`ViewerModule.pdf`; without one, on this thread page by page), cancellable through
   * `o.signal` and with `progress` events through `o.monitor`.
   */
  exportPdf(o?: PdfExportOptions): Promise<Uint8Array> {
    const session = this.session;
    if (!session) return Promise.reject(o?.signal?.aborted ? o.signal.reason : new Error('document not loaded'));
    const docx = async (): Promise<Uint8Array> => {
      await this.idle();
      if (this.session !== session) throw new Error('document replaced while the PDF was being prepared');
      const edits = session.query({ t: 'editsSinceLoad' }).v;
      return edits === 0 && this.loaded ? this.loaded : session.save();
    };
    return this.rs.pdf(o, { docx, now: this.clock, revisionView: sessionRevisionView(session) });
  }

  /**
   * Gate W5: the print images of every page, painted page by page on this thread with the abort and progress of `o` (the
   * images of `printPages()`; the element's `print(o)` hands them to the host or a print window).
   */
  printPagesSteps(o: PdfExportOptions | undefined, prepare: () => Promise<{ pages: number; paint: (i: number) => string; release: () => void }>): Promise<string[]> {
    const out: string[] = [];
    return runPdf(o, async () => {
      const p = await prepare();
      return {
        request: null,
        main: () => ({
          pages: p.pages,
          get done() { return out.length; },
          step: () => { out.push(p.paint(out.length)); return out.length; },
          finish: () => new Uint8Array(0),
          free: () => {},
        }),
        release: p.release,
      };
    }).then(() => out);
  }

  async save(format = 'auto', o?: PdfExportOptions): Promise<Uint8Array | string> {
    if (format === 'pdf') return this.exportPdf(o);
    if (format === 'auto' || format === 'docx') return this.saveDocxWithFonts();
    throw new Error(`engine="rust": saving as ${format} is not routed in this wave`);
  }

  focusEditor(): void { this.el.input.focus({ preventScroll: true }); }
  hitTest(): null { return null; }
  hitTestRaw(): null { return null; }
  updateTouchHandles(): void { /* toque: não roteado nesta onda */ }
  layout(): void { /* o layout é da sessão (relayoutNow) */ }

  // ───────────────────────── entrada ─────────────────────────

  /** A posição sob o ponteiro (a página pela regra do `hitTestRaw` do TS). */
  private hitAt(e: MouseEvent): Pos | null {
    const el = this.el;
    const dl = this.dl;
    if (!dl || !this.session) return null;
    const order = [...el.canvases.keys()].sort((a, b) => {
      const ra = el.canvases[a]!.getBoundingClientRect(), rb = el.canvases[b]!.getBoundingClientRect();
      return Math.max(0, ra.left - e.clientX, e.clientX - ra.right) - Math.max(0, rb.left - e.clientX, e.clientX - rb.right);
    });
    for (const pg of order) {
      const rect = el.canvases[pg]!.getBoundingClientRect();
      if (e.clientY < rect.top || e.clientY > rect.bottom) continue;
      const scale = PX_PER_TWIP * el.zoom;
      return this.session.hitTest(dl.inner, pg, (e.clientX - rect.left) / scale, (e.clientY - rect.top) / scale);
    }
    return null;
  }

  /**
   * Um evento de ponteiro nas páginas: o caminho passa pelo contêiner das páginas, ou pela textarea oculta (posicionada no
   * cursor, 1 px de largura: o 2º e o 3º clique de um duplo/triplo clique no cursor caem nela, como no TS).
   */
  private inPages(e: Event): boolean { const p = e.composedPath(); return p.includes(this.el.container) || p.includes(this.el.input); }

  private listen(): void {
    const el = this.el;
    const input = el.input;
    const own = (e: Event): void => { e.stopImmediatePropagation(); };
    input.addEventListener('compositionstart', (e) => { if (!this.session) return; own(e); this.composing = true; }, true);
    input.addEventListener('compositionend', (e) => {
      if (!this.session) return;
      own(e);
      this.composing = false;
      input.value = '';
      if (e.data) this.type(e.data);
    }, true);
    input.addEventListener('input', (e) => {
      if (!this.session) return;
      own(e);
      if (this.composing) return;
      const v = input.value;
      if (v) { input.value = ''; this.type(v); }
    }, true);
    input.addEventListener('keydown', (e) => { if (this.session) this.onKey(e); }, true);
    input.addEventListener('copy', (e) => { if (this.session) { own(e); this.clip(e, false); } }, true);
    input.addEventListener('cut', (e) => { if (this.session) { own(e); this.clip(e, true); } }, true);
    input.addEventListener('paste', (e) => { if (this.session) { own(e); this.onPaste(e); } }, true);
    el.addEventListener('mousedown', (e) => { if (this.session && this.inPages(e)) { own(e); this.onMouseDown(e); } }, true);
    el.addEventListener('dblclick', (e) => { if (this.session && this.inPages(e)) { own(e); this.onDblClick(e); } }, true);
    // wave 5 (O): the context menu goes on to the bars' listener (chrome.ts), as the TS: the selection moved on mousedown (ED-210, ED-28 superseded)
    // WordCraft study (page, F-1): the IME proxy stays at the caret when the element's chrome or scroll container changes
    // size (a contextual ribbon tab growing the bar, a bar collapsed, the window): the pages move under the bars, so the
    // proxy is placed again whenever the caret's page canvas moved. The frozen TS only follows when a late font event
    // happens to refresh after the bar grew (record uo-bindings.md "Wave 7c — V" F-1)
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => { if (this.session && this.proxyMoved()) this.positionProxy(); });
      ro.observe(el.container);
      for (const c of Array.from(el.shadowRoot?.children ?? [])) if (c instanceof HTMLElement && c !== el.container) ro.observe(c);
      ro.observe(el);
    }
  }

  /** WordCraft study (page, F-1): whether the caret's page canvas moved since the proxy was placed. */
  private proxyMoved(): boolean {
    const c = this.caret();
    const canvas = c ? this.el.canvases[c.page] : undefined;
    if (!canvas) return false;
    const at = this.proxyCanvasAt;
    return !at || at[0] !== canvas || at[1] !== canvas.offsetLeft || at[2] !== canvas.offsetTop;
  }

  private onMouseDown(e: MouseEvent): void {
    if (objectsPointerFirst(this, e)) return; // wave 5 (O): hooks (the object handles, crop and draw modes: before the text hit, also off the text)
    const hit = this.hitAt(e);
    // wave 6 (C): the TS runs the objects and the text-box entry (10148-10209) before its hit test: the fronts' pointer
    // hooks see a click off the text lines too (`hit` null); the rest needs a position
    if (this.hooks.pointer.some((f) => f(e, hit))) return; // wave 5 fronts: hooks
    if (!hit) return;
    if (this.hooks.pointerLate.some((f) => f(e, hit))) return; // wave 5 (S): hooks (header/footer switch, cells, the story of the click)
    this.clickAt(e, hit); // wave 5 (S): hooks (the default click, also `frontApi().defaultClick`)
  }

  /** The default click at `hit`: caret, Shift, triple click, drag (`moveFirst`: a front's drag step, true = handled). */
  private clickAt(e: MouseEvent, hit: Pos, moveFirst?: (ev: MouseEvent) => boolean): void {
    const el = this.el;
    if (e.button !== 0) {
      const { anchor, focus } = el.selection;
      const [a, b] = cmpPos(anchor, focus) <= 0 ? [anchor, focus] : [focus, anchor];
      if (cmpPos(hit, a) < 0 || cmpPos(hit, b) > 0) this.setSelection(hit);
      this.focusEditor();
      return;
    }
    this.focusEditor();
    e.preventDefault();
    const anchor = e.shiftKey ? el.selection.anchor : hit;
    this.setSelection(anchor, hit);
    if (e.detail === 3) {
      const text = this.session?.paraText(hit.para) ?? '';
      this.setSelection({ para: hit.para, offset: 0 }, { para: hit.para, offset: text.length });
      // wave 7 (A1): the text click's mouseup hooks run on the triple click too (the TS `up` is registered before it)
      const up3 = (): void => { window.removeEventListener('mouseup', up3); for (const f of this.hooks.clickUp) f(); };
      window.addEventListener('mouseup', up3);
      return;
    }
    if (this.drag) { window.removeEventListener('mousemove', this.drag.move); window.removeEventListener('mouseup', this.drag.up); }
    const move = (ev: MouseEvent): void => {
      if (moveFirst?.(ev)) return; // wave 5 (S): hooks (the drag across cells)
      const h = this.hitAt(ev);
      if (h && !samePos(h, el.selection.focus)) this.setSelection(anchor, h);
    };
    const up = (): void => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      this.drag = null;
      for (const f of this.hooks.clickUp) f(); // wave 7 (A1): hooks (the Format Painter applies, universal-write.ts 10320)
    };
    this.drag = { anchor, move, up };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }

  private onDblClick(e: MouseEvent): void {
    if (this.hooks.dbl.some((f) => f(e))) return; // wave 5 (S): hooks
    const hit = this.hitAt(e);
    if (!hit || !this.session) return;
    const text = this.session.paraText(hit.para) ?? '';
    let a = hit.offset, b = hit.offset;
    while (a > 0 && !/[\s]/.test(text[a - 1]!)) a--;
    while (b < text.length && !/[\s]/.test(text[b]!)) b++;
    this.setSelection({ para: hit.para, offset: a }, { para: hit.para, offset: b });
  }

  /**
   * A tecla que a casca não trata: os ouvintes TS da textarea (bindEvents) não a veem, mas os do elemento sim (os
   * atalhos das barras de chrome.ts, `bindDocumentFeatures`, e os do hospedeiro): uma cópia sintética despachada no
   * elemento (a textarea fica dentro da shadow root; a propagação do original para nela). Se alguém a tratou
   * (`preventDefault`), o original também. `owned` = uma tecla que o `bindEvents` do TS sempre previne (`tsOwned`):
   * o padrão do navegador fica de fora também aqui. O resto segue o padrão, como no TS — AltGr (Ctrl+Alt) e Option
   * digitam pelo evento input, F5/F11 agem. Declarado (ED-21 do registro).
   */
  private forward(e: KeyboardEvent, owned: boolean): void {
    e.stopImmediatePropagation();
    const copy = new KeyboardEvent('keydown', {
      key: e.key, code: e.code, location: e.location, repeat: e.repeat,
      ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey,
      bubbles: true, cancelable: true, composed: true,
    });
    this.el.dispatchEvent(copy);
    if (owned || copy.defaultPrevented) e.preventDefault();
  }

  /**
   * As teclas que o ouvinte `keydown` do `bindEvents` do TS previne sempre (fora dos contextos que a casca não abre,
   * ED-7: Esc de recorte, tabela, nota…): a navegação (setas, Home/End, PageUp/Down, com qualquer modificador),
   * Enter, Backspace, Delete, Tab, F9, Ctrl+Alt+F/D, Ctrl+Alt+V, Ctrl+hífen e os mapas de Ctrl (`map[k]`) e
   * Ctrl+Shift (`sh[e.code]`). A casca roda as que roteia; as outras (funções desligadas) não deixam o padrão do
   * navegador agir, como no TS (Alt+Seta não volta a página, Shift+Tab não tira o foco).
   */
  private tsOwned(e: KeyboardEvent): boolean {
    const k = e.key;
    const lk = k.toLowerCase();
    const ctrl = e.ctrlKey || e.metaKey;
    if (/^(Arrow(Left|Right|Up|Down)|Home|End|PageUp|PageDown|Enter|Backspace|Delete|Tab)$/.test(k)) return true;
    if (k === 'F9' && !ctrl && !e.altKey && !e.shiftKey) return true;
    if (k === 'F3' && e.shiftKey && !ctrl && !e.altKey) return true;
    if (!ctrl) return false;
    if (e.altKey && !e.shiftKey && (lk === 'f' || lk === 'd')) return true;
    if (e.altKey && lk === 'v' && e.code === 'KeyV') return true;
    if (!e.altKey && (e.code === 'Minus' || e.code === 'NumpadSubtract')) return true;
    if (e.shiftKey && !e.altKey && /^Key[DWHKA]$/.test(e.code)) return true;
    return /^[biuzyaelrj]$/.test(lk);
  }

  private onKey(e: KeyboardEvent): void {
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key;
    const done = (): void => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (k === 'Control' || k === 'Shift' || k === 'Alt' || k === 'Meta' || this.composing || e.isComposing) { e.stopImmediatePropagation(); return; }
    if (this.hooks.key.some((f) => f(e))) { e.stopImmediatePropagation(); return; } // wave 5 fronts: hooks
    const arrows: Record<string, 'left' | 'right' | 'up' | 'down'> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
    if (arrows[k] && !e.altKey) {
      done();
      if (ctrl && (k === 'ArrowLeft' || k === 'ArrowRight')) this.moveCaret(k === 'ArrowLeft' ? 'wordLeft' : 'wordRight', e.shiftKey);
      // wave 6 (C, gate-O4): Ctrl+Up/Down (with Shift) reach the TS `nav` (10731) — the Ctrl block handles Left/Right only
      else this.moveCaret(arrows[k]!, e.shiftKey);
      return;
    }
    if ((k === 'Home' || k === 'End') && !e.altKey) {
      done();
      // wave 6 (C): Ctrl+Home/End assign the selection as the TS (10606: `this.selection = …`, no float selection or
      // pending props cleared), not the routed `setSelection`; front S's hook left the cells first
      if (ctrl) this.apply(this.session!.moveCaret(k === 'Home' ? 'docStart' : 'docEnd', e.shiftKey, null), 'moveCaret');
      else this.moveCaret(k === 'Home' ? 'home' : 'end', e.shiftKey);
      return;
    }
    // wave 6 (C): PageUp/PageDown with Ctrl too, as the TS (10598 checks no modifier)
    if ((k === 'PageUp' || k === 'PageDown') && !e.altKey) {
      done();
      // as the TS (bindEvents): 0.9 of the view, then ~one screen of line moves
      this.el.scrollTop += this.el.clientHeight * 0.9 * (k === 'PageUp' ? -1 : 1);
      for (let i = 0; i < 20; i++) this.moveCaret(k === 'PageUp' ? 'up' : 'down', e.shiftKey);
      return;
    }
    if (k === 'Enter' && !ctrl && !e.altKey) { done(); this.pressEnter(); return; }
    if (k === 'Backspace' && !e.altKey) { done(); if (ctrl) this.deleteWord(-1); else if (!this.locked()) this.apply(this.session!.backspace(), 'backspace'); return; }
    if (k === 'Delete' && !e.altKey) { done(); if (ctrl) this.deleteWord(1); else if (!this.locked()) this.apply(this.session!.delete(), 'delete'); return; }
    if (k === 'Tab' && !ctrl && !e.altKey) { done(); this.tab(e.shiftKey); return; }
    if (k === 'F3' && e.shiftKey && !ctrl && !e.altKey) { done(); if (!this.locked()) this.changeCase('next'); return; }
    if (ctrl && !e.altKey) {
      // copiar, recortar, colar: o navegador dispara os eventos (tratados acima); Ctrl+Shift+V = o próximo paste é só
      // texto (o `plainPasteNext = e.shiftKey` do TS a cada Ctrl+V)
      if (e.code === 'KeyV') this.plainNext = e.shiftKey;
      // wave 6 (C, D-C2): Ctrl+C / Ctrl+X are the TS keydown's `copy()` / `cut()` over navigator.clipboard (10577, with
      // or without Shift; the routed methods are frontier R's port): the session decides what is copied (a selected
      // drawing object too) and the system clipboard gets the TS text (CRLF in Chromium on Windows: ED-16 closed)
      if (e.code === 'KeyC' || e.code === 'KeyX') {
        done();
        const host = this.el as unknown as { copy(): Promise<void>; cut(): Promise<void> }; // the element's routed methods
        void (e.code === 'KeyC' ? host.copy() : host.cut());
        return;
      }
      if (e.code === 'KeyV') { e.stopImmediatePropagation(); return; }
      // the formatting shortcuts go through the element's methods (W4: the formatting policy's guards wrap them, as the TS keys)
      const fmt = this.el as unknown as { toggleRunProp(k: string): void; toggleUnderline(s?: string): void; setAlignment(a: string): void };
      const shiftMap: Record<string, () => void> = {
        KeyD: () => fmt.toggleUnderline('double'), KeyW: () => fmt.toggleUnderline('words'),
        KeyH: () => fmt.toggleRunProp('hidden'), KeyK: () => fmt.toggleRunProp('smallCaps'), KeyA: () => fmt.toggleRunProp('allCaps'),
        KeyZ: () => this.redo(),
      };
      const map: Record<string, () => void> = {
        KeyB: () => fmt.toggleRunProp('bold'), KeyI: () => fmt.toggleRunProp('italic'), KeyU: () => fmt.toggleUnderline(),
        KeyE: () => fmt.setAlignment('center'), KeyL: () => fmt.setAlignment('left'), KeyR: () => fmt.setAlignment('right'), KeyJ: () => fmt.setAlignment('both'),
        KeyZ: () => this.undo(), KeyY: () => this.redo(), KeyA: () => this.selectAll(),
      };
      const fn = (e.shiftKey ? shiftMap : map)[e.code];
      // the rest (Ctrl+S, Ctrl+O, Ctrl+], Ctrl+K…): to the bars' shortcuts (a command not routed is disabled there, D7)
      if (!fn) { this.forward(e, this.tsOwned(e)); return; }
      done();
      if (this.locked() && e.code !== 'KeyA') return;
      fn();
      return;
    }
    // the rest (Alt and AltGr combinations, F-keys, Esc, printable keys): the element sees a copy; the browser's default
    // runs unless the TS owns the key or a listener prevented the copy (AltGr/Option characters type through `input`)
    this.forward(e, this.tsOwned(e));
  }

  // ───────────────────────── medidas ─────────────────────────

  /** Liga as marcas de tempo do teclado (modo latency do harness). */
  setMarks(on: boolean): void { this.markOn = on; this.marks.length = 0; }

  // ── wave 5 fronts (S, O, R): hooks ──
  /** what the fronts' modules add to the shell's input and paint (registered once by their handler factories) */
  readonly hooks = {
    /** a keydown the front handles (true: handled; the shell stops it) */
    key: [] as ((e: KeyboardEvent) => boolean)[],
    /** a mousedown on the pages at `hit` (true: handled; `hit` null off the text lines, wave 6) */
    pointer: [] as ((e: MouseEvent, hit: Pos | null) => boolean)[],
    /** a screen overlay of page `page` (page twips: the context is scaled by `scale`), under the selection */
    paint: [] as ((ctx: CanvasRenderingContext2D, page: number, scale: number) => void)[],
    /** after each new document */
    adopt: [] as (() => void)[],
    // ── wave 5 (S): hooks ──
    /** wave 7 (A1): the strips page `i` is painted on instead of its canvas `c` (null: the canvas): each `{ ctx, w, h, oy, scale }`,
     *  `oy` the strip's first row in the page's device rows (its context's transforms are offset by it) */
    tiles: null as null | ((i: number, c: HTMLCanvasElement) => { ref: object; ctx: CanvasRenderingContext2D; base: HTMLCanvasElement; baseCtx: CanvasRenderingContext2D; w: number; h: number; oy: number; scale: number }[] | null),
    /** wave 7 (A1): the end of the default text click (its mouseup; the TS `up` of 10311: the Format Painter) */
    clickUp: [] as (() => void)[],
    /** a mousedown after `pointer` (true: handled) */
    pointerLate: [] as ((e: MouseEvent, hit: Pos) => boolean)[],
    /** a dblclick on the pages (true: handled) */
    dbl: [] as ((e: MouseEvent) => boolean)[],
    /** a caret move (true: handled; the TS tableNavigate) */
    move: [] as ((dir: string, extend: boolean) => boolean)[],
    /** the toolbar state (`getSelectionState()`) before it is cached */
    state: [] as ((v: Record<string, unknown>) => void)[],
    /** a screen overlay over the selection (page twips) */
    overlay: [] as ((ctx: CanvasRenderingContext2D, page: number, scale: number) => void)[],
    /** the text selection and the caret are not painted */
    hideSelection: [] as (() => boolean)[],
    /** a suffix of the page base cache key */
    baseKey: [] as (() => string)[],
    /** the layers of the page base: [from, to, alpha] items (null: the default two) */
    layers: null as null | ((page: number, hf: number, n: number, dim: number) => [number, number, number][] | null),
    /** painted into the page base over the background, under the content (page twips; keyed by `baseKey`) */
    under: [] as ((ctx: CanvasRenderingContext2D, page: number, scale: number) => void)[],
    // ── wave 5 (R): hooks ──
    /** the element disconnected (before the session is parked) */
    park: [] as (() => void)[],
    /** a keyboard copy/cut (the clipboard event) put an item in the session's ring */
    copied: [] as (() => void)[],
    // ── wave 7 (A1): hooks ──
    /** painted over the page base before the screen overlays, ALSO when printing (page twips) */
    content: [] as ((ctx: CanvasRenderingContext2D, page: number, scale: number) => void)[],
    /** the SHOWN height of page `i` in twips (null: the page's own): the Web/Draft/Outline sheets end at the content */
    pageHeight: null as null | ((i: number) => number | null),
    /** wave 7c (V, fix round 2): a selection-only change (no story changed), before its paint (true: the front laid the
     *  document out again and painted — the TS `refreshSelection` without an engine line runs `refresh()`, 21379) */
    selection: [] as (() => boolean)[],
  };

  /** The editor's internals the fronts' modules read (getters: the current session and layout). */
  frontApi(): FrontApi {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const ed = this;
    return {
      get el() { return ed.el; },
      get session() { return ed.session; },
      get dl() { return ed.dl; },
      apply: (o, what) => ed.apply(o, what),
      command: (cmd, what) => ed.command(cmd, what),
      relayoutNow: () => ed.relayoutNow(),
      repaint: () => { ed.base.clear(); ed.paint(); },
      paint: () => ed.paint(),
      caret: () => ed.caret(),
      warnOnce: (key, msg, detail) => ed.warnOnce(key, msg, detail),
      locked: () => ed.locked(),
      bumpGen: () => { ed.gen++; },
      // wave 5 (S): the selection mirrored without a relayout, the page bases dropped
      invalidateBase: () => { ed.base.clear(); },
      hitAt: (e) => ed.hitAt(e),
      // wave 5 (S): the default click and the module/generation (no cast of the privates)
      defaultClick: (e, moveFirst) => { const h = ed.hitAt(e); if (h) ed.clickAt(e, h, moveFirst); },
      // wave 7 (A1): the page paint environment (image decodes), a session adopted as the document (.odt), the Underline button
      paintEnv: (dl) => { const d = dl ?? ed.dl; return d && !d.freed ? ed.rs.paintEnv(d) : null; },
      adoptSession: (session, bytes, prot) => ed.adopt(session, bytes, prot),
      setUlButton: (style) => { ed.ulButton = style; },
      get ss() { return ed.ss; },
      get pageEnv() { const e = ed.rs.env; return e && !e.freed ? e : null; },
      get shellEngine() { return ed.shell; },
      imageState: (id) => { const d = ed.dl; return d && !d.freed ? ed.rs.imageState(d, id) : 'idle'; },
      get module() { return ed.mod; },
      get gen() { return ed.gen; },
    };
  }

  engineCounts(): { sessions: number; shellEngines: number; editors: number; layout: boolean } {
    return { ...live, layout: this.dl !== null };
  }
}

/** As estatísticas do motor da página (módulo, handles, sessões). */
export function engineStats(): { buffer: number; live: number | null; handles: number; pageEnvs: number; sessions: number; shellEngines: number; editors: number } | null {
  const m = lastModule?.stats();
  return m ? { ...m, ...live } : null;
}

/** A method of the element's document API, as the engine implements it. */
export type EngineMethod = (...args: unknown[]) => unknown;
/** The element's document API by name (`universal-write.ts` `ex`): the fronts' handlers first, then the editor's own. */
export type EngineImpl = (name: string) => EngineMethod | undefined;

/**
 * The implementation of the element's document API (record core/docs/modules/uo-bindings.md "Write Rust-only (as built)"):
 * each public method of the element (and the few private ones the shell calls: paint, caret, hit tests…) calls the function
 * of its name here — the handler of a front (`rust-engine-<front>.ts`) or, without one, the `RustEditor` method. Resolved
 * once per name.
 */
export function engineImpl(editor: RustEditor): EngineImpl {
  const rec = editor as unknown as Record<string, unknown>;
  const fronts: Record<string, unknown> = { ...storiesHandlers(editor), ...objectsHandlers(editor), ...reviewHandlers(editor), ...completionHandlers(editor) };
  Object.assign(fronts, formatHandlers(editor, { ...fronts })); // wave 7 (A1): last, over the others (setView, save, load)
  const cache = new Map<string, EngineMethod>();
  return (name) => {
    let f = cache.get(name);
    if (f) return f;
    const g = Object.prototype.hasOwnProperty.call(fronts, name) ? fronts[name] : undefined;
    const m = typeof g === 'function' ? undefined : rec[name];
    if (typeof g === 'function') f = g as EngineMethod;
    else if (typeof m === 'function' && name !== 'constructor') f = (m as EngineMethod).bind(editor);
    if (f) cache.set(name, f);
    return f;
  };
}

/** Carrega o módulo (um por página), liga a sessão e os ouvintes (a API do elemento: `engineImpl`). */
export async function startRustEditor(el: HTMLElement, source: () => LoadWriteOptions | undefined): Promise<RustEditor> {
  const src = source();
  const mod = await loadViewerModule(!src || (src.wasm === undefined && src.js === undefined) ? { ...src, wasm: new URL(WASM_FILE, import.meta.url) } : src);
  if (typeof (mod.exports as Record<string, unknown>)['uo_session_open'] !== 'function') {
    throw new Error('<universal-write>: the engine module of this page has no session exports (load the editor build, uo-write-editor.wasm, before any viewer)');
  }
  lastModule = mod;
  // gate W3: an editor's session is not counted in the module's handles: the module it binds is never released under it
  mod.pin();
  // wave 7 (F1, fix round 2): one session binding per module, not per element. The binding owns the FinalizationRegistry
  // of its sessions and shell engines; a binding dropped with its editor took the registry along, so a session dropped
  // with an element (a parked .odt never re-attached) was never freed (measured: +33,730 live bytes per dropped element)
  let ss = sessionBindings.get(mod);
  if (!ss) { ss = bindSession(mod.exports, mod.binding); sessionBindings.set(mod, ss); }
  return new RustEditor(el as RustHostElement, mod, ss, source);
}
