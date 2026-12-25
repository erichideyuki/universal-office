import { FontResolver, variantOf } from '@universal-office/font-resolver';
import { MediaPlayer, type MediaFrame } from './media-player.js';
import { ViewerControls, CONTROL_ITEMS, type ControlsHost } from './controls.js';
import { SlideA11y, type A11yShape } from './a11y.js';
import { onBrowserLangChange, pickLabels, reportRecovery, uiLang } from '@universal-office/ui';
import type { RustSlides, RustSlidesHost, SlideLinkArea } from './rust-engine.js';
import type {
  LoadSlidesOptions, SlidesShowHandle, SlidesTimelineHandle, SlidesDocument, ShowFrame, ShowAction, LinkBoxWire, LinkTargetWire, SlideAssets, PaintImage,
  TransitionWire, EmbeddedFontWire,
} from '@universal-office/slides-engine';

/** Where the stage takes its frame from: the presentation (`at` = now) or the playback timeline (`at` = t). */
interface RustStage { h: SlidesShowHandle | SlidesTimelineHandle; at: number }

/**
 * Hyperlink schemes the viewer opens (the rule of the Write viewer): `http`, `https` and `mailto`. `link-schemes="any"` opens any
 * address of the file. The new tab never gets the opener nor the referrer (`noopener,noreferrer`, 0.9.4).
 */
const SAFE_LINK = /^(https?:|mailto:)/i;

/** WebAssembly is available on this page (the engine is a wasm module: without it the element shows an error). */
const HAS_WASM = typeof WebAssembly === 'object' && WebAssembly !== null && typeof WebAssembly.instantiate === 'function';

/** Interface texts drawn on the canvas or shown in the error box (the end of the show is PowerPoint's in each language). */
const TEXT = {
  en: {
    endOfShow: 'End of slide show, click to exit.', empty: 'No .pptx loaded',
    noWasm: 'This presentation cannot be shown: the browser does not allow WebAssembly.',
    loadFailed: 'This presentation cannot be shown: the presentation engine could not be loaded.',
  },
  pt: {
    endOfShow: 'Fim da apresentação de slides. Clique para sair.', empty: 'Nenhum .pptx carregado',
    noWasm: 'Não é possível mostrar a apresentação: o navegador não permite WebAssembly.',
    loadFailed: 'Não é possível mostrar a apresentação: o mecanismo de apresentações não pôde ser carregado.',
  },
  es: {
    endOfShow: 'Fin de la presentación. Haz clic para salir.', empty: 'No se ha cargado ningún .pptx',
    noWasm: 'No se puede mostrar la presentación: el explorador no permite WebAssembly.',
    loadFailed: 'No se puede mostrar la presentación: no se pudo cargar el motor de presentaciones.',
  },
};

/** Options of `play()` (the timeline of the video export). */
export interface PlaybackOptions {
  /** use the recorded timings (`advTm`). Default true. */
  useTimings?: boolean;
  /** duration of a slide WITHOUT timing (ms): the export's "seconds on each slide". Default 5000. */
  defaultSlideMs?: number;
  /** render tick of the reference app (ms): the latency of the phase changes. 0 = continuous; the 30 fps video export = 33. */
  tickMs?: number;
  /** frame rate of the TRANSITIONS in the video export (a transition lasts round(dur·fps/1000) ticks). Absent = real time. */
  transitionFps?: number;
}

/** One slide of the playback timeline (ms from the start of the playback). */
export interface PlaybackSlide {
  index: number;
  startMs: number;
  endMs: number;
  /** start of the animations (the end of the entry transition) */
  animStartMs: number;
  transitionMs: number;
  /** end of the last effect of the slide */
  animEndMs: number;
}

/** The playback timeline `play()` returns (the slides it shows and their times). */
export interface PlaybackTimeline {
  slides: PlaybackSlide[];
  durationMs: number;
  tickMs: number;
  mediaClock: number;
}

/** Options of `play()`: automatic playback. */
export interface PlayOptions extends PlaybackOptions {
  /** slide (index in the deck) to start from. Default 0. */
  from?: number;
  /** start again at the end (kiosk). Default false. */
  loop?: boolean;
  /**
   * Media (video/audio/GIF): `realtime` plays for real (with sound) and corrects drift; `seek` does not play — `syncMedia()` seeks
   * the exact frame before each paint (deterministic capture). Default `realtime`.
   */
  media?: 'realtime' | 'seek';
}

/** Options of `present()` (click-driven presentation). Without an option the file's "Set Up Slide Show" (`<p:showPr>`) applies. */
export interface PresentOptions {
  /** use the recorded timings (`advTm`): those slides advance by themselves. Default true. */
  useTimings?: boolean;
  /** after the last slide go back to the first (instead of the end screen). Default false. */
  loop?: boolean;
  /** request full screen at the start; leaving it ends the presentation. Default true. */
  fullscreen?: boolean;
  /** false = present without animation (slides in their final state). Default true. */
  animations?: boolean;
  /** kiosk: clicks/keys do not advance (only timings and hyperlinks); Esc leaves; loops. Default false. */
  kiosk?: boolean;
}

/** What the show machine answers to a command. */
export type SlideShowAction = ShowAction;

/** A paint of the engine waiting for a picture to decode (`PENDING`: painted again when it is ready). */
const RUST_PENDING = 13;

/** The stage slide: the index and the entry transition. */
type StageSlide = { index: number; transition?: TransitionWire | null | undefined };

/** A hyperlink under the pointer: an address, a slide (viewer index) or a position of the show. */
type LinkHit = { url: string } | { slide: number } | { show: 'next' | 'previous' | 'first' | 'last' | 'end' };

/** The engine's slide show as the viewer's state machine: the events come from it. */
class ShowMachine {
  private f: ShowFrame;
  constructor(readonly h: SlidesShowHandle, now: number) { this.f = h.frame(now); }
  private after(now: number, a: ShowAction): SlideShowAction { this.f = this.h.frame(now); return a; }
  get index(): number { return this.f.index; }
  get step(): number { return this.f.step; }
  get steps(): number { return this.f.steps; }
  get ended(): boolean { return this.f.ended; }
  next(now: number, mouse = false): SlideShowAction { return this.after(now, this.h.next(now, mouse)); }
  prev(now: number): SlideShowAction { return this.after(now, this.h.prev(now)); }
  goTo(index: number, now: number): SlideShowAction { return this.after(now, this.h.goTo(index, now)); }
  first(now: number): SlideShowAction { return this.after(now, this.h.first(now)); }
  last(now: number): SlideShowAction { return this.after(now, this.h.last(now)); }
  update(now: number): SlideShowAction { return this.after(now, this.h.update(now)); }
  wakeAt(now: number): number { return this.h.wakeAt(now); }
  frame(now: number): ShowFrame { this.f = this.h.frame(now); return this.f; }
}

/**
 * PowerPoint's substitute for a family that exists nowhere (neither embedded nor on the system): measured on the oracle
 * (interest-calculator: missing "Bellota Text" and "Archivo" come out with Calibri's metrics; Liberation Sans/Arial wraps the lines
 * elsewhere). It is Calibri even with an Aptos theme (syn-b-e28). Without Calibri on the machine, Carlito (metric-compatible);
 * Aptos only if not even that exists.
 */
const MISSING_FONT_FALLBACKS = ['Calibri', 'Aptos'];

/** Presenter keys (those of the reference app). */
const NEXT_KEYS = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n', 'N']);
const PREV_KEYS = new Set(['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p', 'P']);

const stopped = (): Error => new Error('uo-slides: the engine instance stopped');

/** The transitions put on a stage, of all the viewers of the page (`passKey`). */
let passes = 0;

/**
 * <universal-slides-viewer> — a pure VIEWER of .pptx presentations, faithful to PowerPoint: loads bytes (or `src` by URL),
 * navigates, paints each slide on a canvas, presents (animations and transitions), opens hyperlinks and renders thumbnails. It
 * does NOT edit — `<universal-slides>` (the editor) extends this class.
 *
 * The engine is the Rust module `uo-slides.wasm` (record core/docs/modules/uo-bindings.md "Slides Rust-only (as built)"): layout and
 * display lists (stills, thumbnails, the stage with animations), the read model (accessible text, hyperlinks, pictures to decode,
 * media, embedded fonts and families, show settings), the presentation and playback state machines and the media state of every
 * frame. Text measurement, picture decoding, fonts and the canvas stay in the browser. There is no other engine: without
 * WebAssembly (or when the module cannot be loaded) the element shows an error (`us-engine-error`, `reason` `no-webassembly` /
 * `load`, and a visible message).
 *
 * Module readiness: the element instantiates the module when it connects (and `src` waits for it). `loadPptx` opens the deck at
 * once when the module is ready (a file the engine refuses THROWS and the current deck stays); before that, or for a `.ppt` (its
 * converter module loads asynchronously), the open completes later: `rustReady()` resolves, `us-loaded` is dispatched, and a
 * failure is `us-engine-error` (the current deck stays until then). A trap of the module is `us-engine-error`, then the file is
 * reopened in a fresh instance (once per deck) and `us-engine-recovered` follows.
 *
 * Three modes: NAVIGATION (default: the still slide), PRESENTATION (`present()`: the F5, the presenter advances) and AUTOMATIC
 * PLAYBACK (`play()`: everything runs by itself).
 *
 * Controls (as those of `<video>`): visible by default; `nocontrols` turns all off and one boolean attribute per item removes it
 * (`nodownload`, `nofullscreen`, `nothumbnails`… — controls.ts: CSS variables `--upv-*` and `::part()`).
 *
 * API: attributes `src`, `fonts`, `nocontrols`, `no<item>`, `link-schemes`; `loadPptx(bytes)`, `rustReady()`, `fontsReady()`,
 * `getSlideCount/getSlideIndex`, `selectSlide/next/prev`, `present(from?, opts?)`/`stopPresentation()`/`isPresenting()`,
 * `play(opts?)`/`stopPlayback()`/`isPlaying()`, `renderThumbnail(i, canvas)`, `renderSlideToCanvas(i, canvas, pxWidth)`.
 * Events: `us-loaded`, `us-slide`, `us-step`, `us-image`, `us-present-end`, `us-playback-end`, `us-download` (cancelable: the host
 * delivers the file), `us-engine-error`, `us-engine-recovered`.
 */
export class UniversalSlidesViewerElement extends HTMLElement {
  protected host = this.attachShadow({ mode: 'open' });
  protected canvas = document.createElement('canvas');
  protected badge = document.createElement('div');
  /** Wrapper hosting canvas + badge (+ overlays of subclasses). */
  protected wrap = document.createElement('div');

  protected index = 0;
  /**
   * The clickable areas of the last frame painted on the canvas (0.9.4 `linkAreas`): each text hyperlink where it was drawn
   * (rotated, animated…) and the boxes of the shapes that take the click, which hide the links under them. Canvas pixels.
   */
  protected linkAreas: SlideLinkArea[] = [];
  /**
   * Decoded pictures (`<p:pic>`, backgrounds, fills…). Key = the part name. Shared between slides (a logo on every slide decodes
   * ONCE); a paint never waits: a picture still decoding is skipped and its `onload` paints again.
   */
  protected imageCache = new Map<string, { img: PaintImage; ready: boolean }>();
  /** Automatic playback in progress (`play()`): the engine's timeline + the clock. `null` = none. */
  protected auto: { tl: PlaybackTimeline; t0: number; loop: boolean; rafId: number; pos: number; ended: boolean; rtl: SlidesTimelineHandle | null } | null = null;
  /** Presentation in progress (`present()`): the engine's show machine + the schedule of the next frame. `null` = none. */
  protected show: { ss: ShowMachine; rafId: number; timer: number; fullscreen: boolean; kiosk: boolean } | null = null;

  /** the engine session (loaded on demand) and the module that defines it */
  private rust: RustSlides | null = null;
  /** the session came from the editor (`adoptRust`): it survives `disconnectedCallback` (moving the element keeps the history) */
  private rustAdopted = false;
  /** the open of the deck in progress or done (`rustReady`) */
  private rustOpening: Promise<void> = Promise.resolve();
  private rustSeq = 0;
  private static engineSource: LoadSlidesOptions | undefined;
  /** the engine code (one per page, shared by every element): the load in progress, and the module once loaded (the synchronous
   *  open of `loadPptx` needs it) */
  private static rustMod: Promise<typeof import('./rust-engine.js')> | null = null;
  private static rustModShared: typeof import('./rust-engine.js') | null = null;
  private get rustModLoaded(): typeof import('./rust-engine.js') | null { return UniversalSlidesViewerElement.rustModShared; }
  /** identity of the loaded deck: what finishes later (embedded fonts, an asynchronous open) for an older deck does not count */
  private deckToken: object = {};
  /** the visible error box (no WebAssembly, the module could not be loaded) */
  private errorBox: HTMLDivElement | null = null;
  private errorKind: 'noWasm' | 'loadFailed' | null = null;

  /**
   * Where the engine comes from: the viewer's .wasm and the `.ppt` converter's (bytes, URL or Response). Without it, the package's
   * (`chunks/uo-slides.wasm`, `chunks/uo-slides-ppt.wasm`, next to the engine code). ONE module per page: the first load wins.
   */
  static configureEngine(source: LoadSlidesOptions): void {
    UniversalSlidesViewerElement.engineSource = source;
  }

  /**
   * The TS-parity harnesses' mode (`configureEngine({ tsStrict: true })`, every `SlidesRules::ts_*` switch): the viewer also
   * keeps the frozen 0.9.2 TS viewer's rules of 0.9.4's changes — every slide (no hidden one skipped) and the shape-wide link
   * hit-test of the read model. No product path sets it.
   */
  private static tsStrict(): boolean { return UniversalSlidesViewerElement.engineSource?.tsStrict === true; }

  /** Resolves when the open of the deck in the engine finished (with or without success: `us-loaded` / `us-engine-error`). */
  rustReady(): Promise<void> { return this.rustOpening; }

  /** The engine's JS side (imported on demand, shared with the editor). */
  protected loadRustEngine(): Promise<typeof import('./rust-engine.js')> {
    const V = UniversalSlidesViewerElement;
    return (V.rustMod ??= import('./rust-engine.js').then(
      (m) => { V.rustModShared = m; return m; },
      (e: unknown) => { V.rustMod = null; throw e; },
    ));
  }

  /** The viewer opens its own decks (`loadPptx`, `src`, the reopen after a trap); the editor opens them in its session. */
  protected opensOwnDecks(): boolean { return true; }

  /** Loads the engine code and instantiates the .wasm before the deck arrives (the open is then synchronous). */
  protected preloadRust(): Promise<void> {
    if (!HAS_WASM) return Promise.resolve();
    return this.loadRustEngine().then((m) => m.preloadSlidesEngine(UniversalSlidesViewerElement.engineSource));
  }

  /** WebAssembly is available (the element can show presentations). */
  protected wasmAvailable(): boolean { return HAS_WASM; }

  /**
   * The engine cannot run: no WebAssembly, or the module could not be loaded (network, CSP). A visible message in the element and
   * `us-engine-error` (`reason` `no-webassembly` | `load`).
   */
  protected engineUnavailable(kind: 'noWasm' | 'loadFailed', error: unknown): void {
    this.errorKind = kind;
    if (!this.errorBox) {
      const d = document.createElement('div');
      d.setAttribute('role', 'alert');
      d.setAttribute('part', 'error');
      d.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;'
        + 'text-align:center;font:14px/1.5 system-ui,"Segoe UI",Arial,sans-serif;color:#fff;background:rgba(40,40,40,.94);z-index:6;';
      this.wrap.appendChild(d);
      this.errorBox = d;
    }
    this.errorBox.textContent = pickLabels(this, TEXT)[kind];
    this.dispatchEvent(new CustomEvent('us-engine-error', { detail: { engine: 'rust', reason: kind === 'noWasm' ? 'no-webassembly' : 'load', error } }));
  }

  /** The module loaded after all (a later open succeeded): the error box goes. */
  private clearEngineError(): void {
    this.errorKind = null;
    this.errorBox?.remove();
    this.errorBox = null;
  }

  /** What the session asks of the element: the font stack, decoded pictures, the .wasm and the notice of a prepared picture. */
  private rustHost(): RustSlidesHost {
    return {
      fontStack: this.fontStackFor,
      image: (part) => { const e = this.imageCache.get(part); return e?.ready ? e.img : null; },
      source: () => UniversalSlidesViewerElement.engineSource,
      prepared: () => { if (this.isConnected) { this.passKey = ''; this.paint(); this.controls?.renderThumbs(); } },
      fallbackFamilies: this.scriptFallbacksFor,
    };
  }

  /**
   * Opens the deck now, the module being ready. null = it cannot open like this (the code or the .wasm is not loaded yet, a `.ppt`:
   * the converter is asynchronous); throws when the engine refuses the file.
   */
  private openRustOnly(bytes: Uint8Array): RustSlides | null {
    const mod = this.rustModLoaded;
    if (!mod || !mod.slidesEngineReady()) return null;
    const rs = new mod.RustSlides(this.rustHost());
    try {
      if (!rs.openSync(bytes)) { rs.dispose(); return null; }
    } catch (e) { rs.dispose(); throw e; }
    return rs;
  }

  /** The open document (or null). */
  private rustDoc(): SlidesDocument | null { const d = this.rust?.document; return d && !d.freed ? d : null; }

  /** Number of slides of the open deck. */
  protected slideCount(): number {
    this.healRust();
    return this.rustDoc()?.count ?? 0;
  }

  /** Slide size in EMU, or null without a deck. */
  protected slideSize(): { w: number; h: number } | null {
    this.healRust();
    const d = this.rustDoc();
    return d ? { w: d.slideW, h: d.slideH } : null;
  }

  /** The module died (a trap) under the open deck: the notice goes out at once, before any count or size question. */
  private healRust(): void {
    if (!this.rust || this.rustDoc() || !this.rust.document) return;
    this.rustFailed(stopped());
  }

  /** automatic reopens after a trap on this deck (one: a deck that kills the module every time does not loop) */
  private healTries = 0;

  /**
   * The module failed (a trap): a presentation or playback in progress stops, the notice goes out once and the viewer reopens the
   * file in a fresh instance (`us-engine-recovered` when it is back). A session adopted from the editor is the editor's to recover.
   */
  private rustFailed(error: unknown): void {
    if (this.rustAdopted) { this.rustStopped(error); return; }
    this.stopStageLater();
    this.disposeRust();
    this.dispatchEvent(new CustomEvent('us-engine-error', { detail: { engine: 'rust', error } }));
    if (this.opensOwnDecks() && this.fileBytes && this.healTries < 1) {
      this.healTries++;
      this.openRust(this.fileBytes, true);
    }
  }

  /** an exception of the engine code that did not stop the module was reported for this deck (once) */
  private faultReported = false;

  /**
   * An exception from an engine call. The module stopped (a trap: the document is gone) → `rustFailed`; otherwise a bug of the
   * call (the deck goes on): `us-engine-error` with `fatal: false`, once per deck.
   */
  private engineFault(error: unknown): void {
    if (!this.rustDoc()) { this.rustFailed(error); return; }
    if (this.faultReported) return;
    this.faultReported = true;
    this.dispatchEvent(new CustomEvent('us-engine-error', { detail: { engine: 'rust', error, fatal: false } }));
  }

  /** The presentation / playback of a deck whose engine stopped end (outside the paint that found it). */
  protected stopStageLater(): void {
    const s = this.show, a = this.auto;
    if (s) queueMicrotask(() => { if (this.show === s) this.stopPresentation(); });
    if (a) queueMicrotask(() => { if (this.auto === a) this.stopPlayback(); });
  }

  /**
   * The engine stopped under a session the editor gave (`adoptRust`). The viewer's part: the stage stops and the session goes; the
   * editor overrides this with its own recovery.
   */
  protected rustStopped(error: unknown): void {
    this.stopStageLater();
    this.disposeRust();
    this.dispatchEvent(new CustomEvent('us-engine-error', { detail: { engine: 'rust', error } }));
  }

  /**
   * The module not ready (or a `.ppt`): the deck opens when the module arrives; the current deck stays until then. A file the
   * engine refuses is `us-engine-error`; a module that cannot load shows the error box too.
   */
  private openRustLater(bytes: Uint8Array): void {
    const seq = ++this.rustSeq;
    const load = ++this.loadSeq;
    this.rustOpening = (async () => {
      let mod: typeof import('./rust-engine.js');
      try {
        mod = await this.loadRustEngine();
        await mod.preloadSlidesEngine(UniversalSlidesViewerElement.engineSource);
      } catch (error) {
        if (seq === this.rustSeq) this.engineUnavailable('loadFailed', error);
        return;
      }
      try {
        const rs = new mod.RustSlides(this.rustHost());
        try { await rs.open(bytes); } catch (e) { rs.dispose(); throw e; }
        if (seq !== this.rustSeq || load !== this.loadSeq) { rs.dispose(); return; }
        this.installDeck(bytes, rs);
      } catch (error) {
        if (seq !== this.rustSeq) return;
        this.dispatchEvent(new CustomEvent('us-engine-error', { detail: { engine: 'rust', error } }));
      }
    })();
  }

  /** Reopens the current file in the engine (a fresh instance after a trap, or after a reconnection): index and caches stay. */
  private openRust(bytes: Uint8Array, recovered = false): void {
    const seq = ++this.rustSeq;
    const tok = this.deckToken;
    this.disposeRust();
    this.rustOpening = (async () => {
      try {
        const mod = await this.loadRustEngine();
        const rs = new mod.RustSlides(this.rustHost());
        await rs.open(bytes);
        if (seq !== this.rustSeq || this.deckToken !== tok) { rs.dispose(); return; }
        this.rust = rs;
        this.notesCache = [];
        this.clearEngineError();
        this.index = Math.max(0, Math.min(this.index, rs.count - 1));
        this.paint();
        this.controls?.renderThumbs();
        if (recovered) this.dispatchEvent(new CustomEvent('us-engine-recovered', { detail: { engine: 'rust' } }));
      } catch (error) {
        if (seq !== this.rustSeq) return;
        this.dispatchEvent(new CustomEvent('us-engine-error', { detail: { engine: 'rust', error } }));
      }
    })();
  }

  /** The editor (subclass) hands its session over: the viewer paints through it (stills, thumbnails, notes, show, playback). */
  protected adoptRust(rs: RustSlides | null): void {
    this.rustSeq++;
    this.disposeRust();
    this.rust = rs;
    this.rustAdopted = rs !== null;
    this.notesCache = [];
    this.paint();
    this.controls?.renderThumbs();
  }

  /** The engine session in use (or null). */
  protected rustSession(): RustSlides | null { return this.rust; }

  /**
   * The editor opened a presentation in its own session: the viewer shows it as a deck opened by `loadPptx`; the session is the
   * editor's (it survives `disconnectedCallback`). `quiet` (a recovery): no `us-loaded`, the slide `index` is kept.
   */
  protected installRustDeck(bytes: Uint8Array, rs: RustSlides, quiet = false, index = 0): void {
    this.installDeck(bytes, rs, quiet, index);
    this.rustAdopted = true;
  }

  /** The editor changed the package in its session: notes and pictures are read again, `index` becomes the current slide. */
  protected rustDeckChanged(index: number): void {
    this.notesCache = [];
    this.anyNotes = null;
    this.warmAllImages();
    this.index = Math.max(0, Math.min(index, this.slideCount() - 1));
    this.resize();
    this.paint();
    this.controls?.renderThumbs();
  }

  private disposeRust(): void {
    // the stage handles belong to the deck that goes
    if (this.show) { this.show.ss.h.free(); }
    if (this.auto) { this.auto.rtl?.free(); this.auto.rtl = null; }
    this.rust?.dispose();
    this.rust = null;
    this.rustAdopted = false;
  }

  /** A font loaded or the font stack changed: the engine asks for the measurements again; paint. */
  protected fontsChanged(): void {
    this.rust?.fontsChanged();
    this.paint();
    this.remeasureLater();
  }

  /**
   * A face added to `document.fonts` may reach canvas text only in a later rendering update (Safari): what is measured and painted
   * now (in the task of the `add`) can still come out with the substitute, and no event comes later. The engine KEEPS its
   * measurements: for 1 s it measures at every paint (`RustSlides.fontSettleUntil`), and after two frames and again at the end
   * of that window the measurements are asked again and the screen painted (seen on Safari 26.4/iOS 26.5).
   */
  private remeasureFrame = 0;
  private remeasureTimer = 0;
  private remeasureLater(): void {
    const again = (): void => { if (this.isConnected) { this.passKey = ''; this.rust?.fontsChanged(); this.paint(); } };
    if (!this.remeasureFrame && typeof requestAnimationFrame === 'function') {
      this.remeasureFrame = requestAnimationFrame(() => { this.remeasureFrame = requestAnimationFrame(() => { this.remeasureFrame = 0; again(); }); });
    }
    clearTimeout(this.remeasureTimer);
    this.remeasureTimer = window.setTimeout(() => { this.remeasureTimer = 0; again(); }, 1100);
  }

  /**
   * Paints the STILL slide `i` (navigation, thumbnail, export). The inline text editor's shape (`suppress`) goes to the engine; a
   * stopped module is the trap path (`rustFailed`).
   */
  private paintStill(ctx: CanvasRenderingContext2D, i: number, scale: number, ox: number, oy: number, suppress?: number,
    linkAreas?: SlideLinkArea[]): void {
    const rs = this.rust;
    if (!rs) return;
    try {
      const r = rs.paint(ctx, i, scale, ox, oy, suppress, linkAreas);
      // PENDING: a picture of the slide still decodes (the prepare phase); `prepared` paints again
      if (r.status === 11) this.rustFailed(stopped());
    } catch (error) {
      this.engineFault(error);
    }
  }

  /** The text of the end screen of the show (PowerPoint's, in the interface language). */
  protected get endOfShowText(): string { return pickLabels(this, TEXT).endOfShow; }
  /** Work canvases of the transition (origin/destination). */
  private fromCanvas: HTMLCanvasElement | null = null;
  private toCanvas: HTMLCanvasElement | null = null;
  private fromKey = '';
  /** the transition on the stage (its two slides) and its number, never given again in the page: the painter keeps what it reads
   *  from the two pictures under it */
  private passKey = '';
  private pass = 0;
  /** Video/audio/GIF of the stage. */
  protected media = new MediaPlayer(() => this.paint());

  static get observedAttributes(): string[] {
    return ['src', 'nocontrols', ...CONTROL_ITEMS.map((it) => `no${it}`), 'lang', 'link-schemes'];
  }

  /** Built-in control bar. The editor (subclass) has its own interface: off, keeping the "n / N" badge. */
  protected controlsBuiltIn(): boolean { return true; }
  protected controls: ViewerControls | null = null;
  /** Accessible text of the slide on screen + announcements (screen readers). */
  protected a11y: SlideA11y | null = null;
  /** Bytes of the loaded file (download button, the reopen after a trap). */
  protected fileBytes: Uint8Array | null = null;
  private notesCache: (string | undefined)[] = [];
  private anyNotes: boolean | null = null;

  constructor() {
    super();
    this.canvas.style.cssText = 'display:block;width:100%;height:100%;outline:none;background:#3c3c3c;';
    this.canvas.tabIndex = 0;
    this.badge.style.cssText =
      'position:absolute;right:10px;bottom:8px;padding:2px 8px;border-radius:10px;' +
      'background:rgba(0,0,0,.55);color:#fff;font:600 12px/1.4 Segoe UI,Arial;pointer-events:none;';
    this.wrap.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden;';
    this.wrap.appendChild(this.canvas);
    this.wrap.appendChild(this.badge);
    this.host.appendChild(this.wrap);
    this.canvas.addEventListener('keydown', this.onKeyDown);
    // Hyperlinks: a click opens the link under the pointer. In navigation a click NEVER advances; in the presentation it does
    // (outside a hyperlink).
    this.canvas.addEventListener('click', this.onClick);
    this.canvas.addEventListener('mousemove', this.onMouseMove);
    if (this.controlsBuiltIn()) {
      this.badge.style.display = 'none';
      // player: the slide touches the edges; the rest (letterbox) is the element's background
      this.canvas.style.background = 'var(--upv-background, var(--uo-background, #000))';
      this.controls = new ViewerControls(this.controlsHost(), this.host, this.wrap);
      this.a11y = new SlideA11y(this.canvas, this.wrap);
      // visible focus on the canvas (keyboard only)
      this.canvas.style.outline = '';
      const focusCss = document.createElement('style');
      focusCss.textContent = 'canvas:focus-visible { outline: 2px solid var(--upv-focus-color, var(--uo-focus-color, #4ea1ff)); outline-offset: -3px; }';
      this.host.appendChild(focusCss);
      this.wrap.addEventListener('pointermove', () => this.controls?.wake());
      this.wrap.addEventListener('pointerdown', () => this.controls?.wake());
      this.wrap.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.controls?.leave(); });
      this.addEventListener('us-image', () => this.controls?.renderThumbs());
    }
  }

  /** Configures the bar from the attributes (on connect and when they change). */
  private configureControls(): void {
    const lang = uiLang(this);
    this.a11y?.setLang(lang);
    this.a11y?.setName(this.fileName());
    this.controls?.configure(!this.hasAttribute('nocontrols'), CONTROL_ITEMS.filter((it) => this.hasAttribute(`no${it}`)), lang);
    if (this.errorBox && this.errorKind) this.errorBox.textContent = pickLabels(this, TEXT)[this.errorKind];
  }

  /** The control bar's bridge to the public API. */
  private controlsHost(): ControlsHost {
    return {
      count: () => this.slideCount(),
      index: () => this.index,
      goTo: (i) => this.selectSlide(i),
      next: () => this.next(),
      prev: () => this.prev(),
      isPlaying: () => this.isPlaying(),
      playbackFraction: () => {
        const a = this.auto;
        if (!a || a.ended || a.tl.durationMs <= 0) return null;
        return Math.max(0, Math.min(1, (this.now() - a.t0) / a.tl.durationMs));
      },
      togglePlay: () => {
        if (this.isPlaying()) { this.stopPlayback(); return; }
        this.play({ from: this.index >= this.slideCount() - 1 ? 0 : this.index });
      },
      playFrom: (f) => {
        const a = this.auto;
        if (!a || a.ended) return;
        // the frame is a pure function of time: seeking = moving the clock's origin
        a.t0 = this.now() - f * a.tl.durationMs;
        a.pos = -1;
        this.fromKey = this.passKey = '';
      },
      hasMedia: () => this.deckHasMedia(),
      isMuted: () => this.media.muted,
      setMuted: (m) => { this.media.setMuted(m); this.paint(); },
      notes: (i) => this.slideNotes(i),
      hasNotes: () => (this.anyNotes ??= Array.from({ length: this.slideCount() }, (_, i) => i).some((i) => this.slideNotes(i) !== '')),
      download: () => this.downloadFile(),
      isPresenting: () => this.isPresenting(),
      togglePresent: () => (this.show ? this.stopPresentation() : this.present(this.index)),
      isFullscreen: () => this.host.fullscreenElement === this.wrap,
      toggleFullscreen: () => this.toggleFullscreen(),
      renderThumbnail: (i, c) => this.renderThumbnail(i, c),
      slideAspect: () => { const z = this.slideSize(); return z ? z.w / z.h : 16 / 9; },
    };
  }

  /** Speaker notes of slide `i` (plain text; read on demand). */
  getSlideNotes(i: number): string { return this.slideNotes(i); }

  /** Some slide has video/audio (the sound button). */
  private deckHasMedia(): boolean {
    const doc = this.rustDoc();
    if (!doc) return false;
    for (let i = 0; i < doc.count; i++) {
      try { if (doc.assets(i).media.some((m) => m.media)) return true; } catch { /* unreadable slide */ }
    }
    return false;
  }

  private slideNotes(i: number): string {
    let t = this.notesCache[i];
    if (t === undefined) {
      try { t = this.rust?.document ? this.rust.notes(i) : ''; } catch { t = ''; }
      this.notesCache[i] = t;
    }
    return t;
  }

  /** Full screen of the viewer (without presenting). During the presentation, leaving it ends it. */
  toggleFullscreen(): void {
    if (this.host.fullscreenElement === this.wrap) document.exitFullscreen().catch(() => {});
    else if (document.fullscreenEnabled && this.wrap.requestFullscreen) this.wrap.requestFullscreen().catch(() => {});
  }

  /** Download button: `us-download` (cancelable, with the bytes and the name); if nobody cancels, downloads the original file. */
  private downloadFile(): void {
    const bytes = this.fileBytes;
    if (!bytes) return;
    const ole = bytes[0] === 0xd0 && bytes[1] === 0xcf; // .ppt (binary)
    const src = this.getAttribute('src');
    let name = '';
    try { name = src ? decodeURIComponent(src.split(/[?#]/)[0]!.split('/').pop() ?? '') : ''; } catch { /* unreadable name */ }
    if (!/\.(pptx|pptm|ppsx|ppsm|potx|ppt|pps)$/i.test(name)) name = `apresentacao.${ole ? 'ppt' : 'pptx'}`;
    const ev = new CustomEvent('us-download', { cancelable: true, detail: { bytes, filename: name } });
    if (!this.dispatchEvent(ev)) return;
    const type = ole ? 'application/vnd.ms-powerpoint' : 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private onAnyFullscreenChange = (): void => { this.controls?.wake(); this.paint(); };
  /** `document.fonts` finished loading faces (the engine's measurements depend on them). */
  private onFontsDone = (): void => { if (this.isConnected) this.fontsChanged(); };

  private resizeObs: ResizeObserver | null = null;
  /** devicePixelRatio change (window moved to another monitor): the CSS size does not change, the backing store does. */
  private dprWatch: { mq: MediaQueryList; onChange: () => void } | null = null;
  /** Load generation: an old `src` answer does not overwrite a newer deck. */
  private loadSeq = 0;
  /** `src` already loaded/requested (the element's upgrade fires attributeChanged AND connected). */
  private srcUrl: string | null = null;

  connectedCallback(): void {
    this.resizeObs ??= new ResizeObserver(() => { this.resize(); this.paint(); });
    this.resizeObs.observe(this.canvas);
    this.watchDpr();
    this.restoreParkedFonts();
    this.unsubscribeFonts ??= this.fontResolver.onChange(() => this.fontsChanged());
    document.fonts?.addEventListener?.('loadingdone', this.onFontsDone);
    this.unsubscribeLang ??= onBrowserLangChange(() => { this.configureControls(); this.paint(); });
    this.configureControls();
    document.addEventListener('fullscreenchange', this.onAnyFullscreenChange);
    this.resize(); this.paint();
    (document as unknown as { fonts?: { ready: Promise<unknown> } }).fonts?.ready.then(() => this.fontsChanged()).catch(() => {});
    if (!HAS_WASM) { if (!this.errorKind) this.engineUnavailable('noWasm', new Error('WebAssembly is not available')); return; }
    // the module loads now (the open of a deck is then synchronous); a disconnection released the module's handles: reopen
    // from the kept file (at once when the module is ready)
    void this.preloadRust().catch(() => { /* reported by the open that needs it */ });
    if (this.opensOwnDecks() && this.fileBytes && !this.rust) {
      let rs: RustSlides | null = null;
      try { rs = this.openRustOnly(this.fileBytes); } catch { rs = null; }
      if (rs) { this.rust = rs; this.rustOpening = Promise.resolve(); this.notesCache = []; }
      else this.openRust(this.fileBytes);
    }
    const src = this.getAttribute('src');
    if (src && src !== this.srcUrl) void this.loadSrc(src);
  }

  /**
   * Left the document: nothing may keep running — frame loops, timers, audio/video, media URLs, observers and the embedded fonts
   * THIS viewer registered.
   */
  disconnectedCallback(): void {
    this.resizeObs?.disconnect();
    this.unwatchDpr();
    document.removeEventListener('fullscreenchange', this.onAnyFullscreenChange);
    this.controls?.dispose();
    this.stopPresentation();
    this.stopPlayback();
    this.media.dispose();
    this.parkFonts();
    document.fonts?.removeEventListener?.('loadingdone', this.onFontsDone);
    // the editor's (adopted) session stays: the undo history lives in the editor wasm over that deck; it goes with loadPptx/
    // adoptRust(null) or the FinalizationRegistry
    if (!this.rustAdopted) this.disposeRust();
    this.unsubscribeFonts?.();
    this.unsubscribeFonts = null;
    this.unsubscribeLang?.();
    this.unsubscribeLang = null;
  }

  attributeChangedCallback(name: string, oldV: string | null, newV: string | null): void {
    if (name === 'src' && newV && newV !== oldV && this.isConnected && newV !== this.srcUrl) void this.loadSrc(newV);
    else if (name !== 'src' && name !== 'link-schemes' && this.isConnected) {
      this.configureControls();
      if (name === 'lang') this.paint();
    }
  }

  /**
   * Loads a .pptx by URL (same origin or CORS). Only the MOST RECENT load counts. Failure → `us-error`.
   */
  protected async loadSrc(url: string): Promise<void> {
    const seq = ++this.loadSeq;
    this.srcUrl = url;
    try {
      // the module loads together with the file, so the deck opens synchronously
      const [res] = await Promise.all([fetch(url), this.preloadRust().catch(() => { /* the open reports it */ })]);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (seq !== this.loadSeq) return;
      this.loadPptx(bytes);
    } catch (error) {
      if (seq !== this.loadSeq) return;
      this.dispatchEvent(new CustomEvent('us-error', { detail: { src: url, error } }));
    }
  }

  private watchDpr(): void {
    this.unwatchDpr();
    const mq = window.matchMedia?.(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    if (!mq) return;
    const onChange = (): void => { this.resize(); this.paint(); this.watchDpr(); };
    mq.addEventListener('change', onChange);
    this.dprWatch = { mq, onChange };
  }

  private unwatchDpr(): void {
    if (!this.dprWatch) return;
    this.dprWatch.mq.removeEventListener('change', this.dprWatch.onChange);
    this.dprWatch = null;
  }

  // ───────────────────────── FONTS ─────────────────────────
  // Fonts EMBEDDED in the file (p:embeddedFontLst) are this viewer's (life cycle of the deck); everything else — the default
  // (Liberation Sans, the base of the `fonts` attribute), host/system fonts, installed, open substitutes — comes from the apps'
  // ONE resolver (shared/fonts), the same as Write and Sheet.

  /** Families with a loaded FontFace (embedded/system/default). */
  protected loadedFamilyNames = new Set<string>();
  private defaultFontsInstalled = false;

  /** The default font (Liberation Sans) from the base of the `fonts` attribute, through the one resolver. */
  protected async installDefaultFonts(): Promise<void> {
    if (this.defaultFontsInstalled) return;
    this.defaultFontsInstalled = true;
    this.fontResolver.suggestBaseUrl(this.getAttribute('fonts'));
    const faces = await this.fontResolver.bundledFaces();
    if (!Object.keys(faces).length) return;
    this.loadedFamilyNames.add('Liberation Sans');
    this.fontsChanged();
  }

  /** Loads of the embedded fonts of the current deck (see `fontsReady`). */
  protected embeddedFontLoads: Promise<unknown>[] = [];
  /** Decoding/registering the embedded fonts (deferred until after the first paint). */
  protected embeddedFontsTask: Promise<void> = Promise.resolve();
  /** The resolution of the families the deck names (the resolver: host, installed, open substitutes…). */
  protected deckFontsTask: Promise<void> = Promise.resolve();

  /** EMBEDDED faces this viewer put in `document.fonts` (of the current deck): out on a deck change and on disconnection. */
  private ownFaces = new Set<FontFace>();
  private embeddedFamilies = new Set<string>();
  private parkedFaces: FontFace[] = [];

  /** Registers embedded fonts; `tok` = their deck (a face that loads after a deck change is stale). */
  private registerFontList(fonts: readonly EmbeddedFontWire[], tok: object): void {
    this.embeddedFontLoads = [];
    for (const f of fonts) {
      // the font's REAL weight/italic (not the slot): the "bold" slot carrying the regular stays 400 and the bold is synthetic,
      // as on Windows
      const weight = f.weight !== undefined ? String(f.weight) : f.variant === 'bold' || f.variant === 'boldItalic' ? '700' : '400';
      const style = (f.italic ?? (f.variant === 'italic' || f.variant === 'boldItalic')) ? 'italic' : 'normal';
      try {
        const buf = f.data.slice().buffer;
        const face = new FontFace(f.family, buf, { weight, style });
        this.embeddedFontLoads.push(face.load().then(() => {
          if (this.deckToken !== tok) return; // another deck came in: this face is stale
          document.fonts.add(face);
          this.ownFaces.add(face);
          this.embeddedFamilies.add(f.family);
          this.loadedFamilyNames.add(f.family);
          this.fontsChanged();
        }).catch(() => {}));
      } catch { /* invalid face: ignored */ }
    }
  }

  /** Removes this viewer's embedded faces from the document (deck change). */
  private releaseFonts(): void {
    for (const f of this.ownFaces) document.fonts.delete(f);
    this.ownFaces.clear();
    for (const fam of this.embeddedFamilies) this.loadedFamilyNames.delete(fam);
    this.embeddedFamilies.clear();
    this.parkedFaces = [];
  }

  /** Disconnected: the faces leave the document, kept for a reconnection. */
  private parkFonts(): void {
    for (const f of this.ownFaces) document.fonts.delete(f);
    this.parkedFaces = [...this.ownFaces];
  }

  private restoreParkedFonts(): void {
    for (const f of this.parkedFaces) document.fonts.add(f);
    this.parkedFaces = [];
  }

  /** The apps' ONE font resolver (shared/fonts): host, Local Font Access, installed by name, open substitutes, default. */
  protected readonly fontResolver = FontResolver.shared();
  private unsubscribeFonts: (() => void) | null = null;
  private unsubscribeLang: (() => void) | null = null;

  /** CSS stack of a text family: the one EMBEDDED in the deck, if any; else the one the resolver chose. */
  protected readonly fontStackFor = (family: string, bold = false, italic = false): string =>
    this.embeddedFamilies.has(family)
      ? `"${family.replace(/["\\]/g, '\\$&')}", "Liberation Sans", sans-serif`
      : this.fontResolver.cssStack(family, MISSING_FONT_FALLBACKS, variantOf(bold, italic));

  /**
   * The families a run's text falls back to after its own face (the slot faces `a:ea`/`a:cs`/theme script faces with their open
   * substitutes, then PowerPoint's measured fallback of every script, each with its open substitute — Noto Sans JP, Noto Sans
   * Arabic…, declared as `FontFace`s the browser fetches only for text that needs them). Serif or sans by the latin face.
   */
  protected readonly scriptFallbacksFor = (latin: string, slotFaces: readonly string[]): readonly string[] =>
    this.fontResolver.scriptFallbacks('powerpoint', this.embeddedFamilies.has(latin) ? null : latin, slotFaces);

  /**
   * Resolves when the families the deck names are resolved, its EMBEDDED fonts finished loading (or failed) and the document's
   * font set settled — before that the text comes out in the substitute (thumbnails, export, capture).
   */
  async fontsReady(): Promise<void> {
    await this.embeddedFontsTask;
    await this.deckFontsTask;
    await Promise.allSettled(this.embeddedFontLoads);
    await (document as unknown as { fonts?: { ready: Promise<unknown> } }).fonts?.ready;
  }

  private async ensureFamilies(families: readonly string[], tok: object): Promise<void> {
    const wanted = families.filter((fam) => !this.embeddedFamilies.has(fam));
    if (!wanted.length) return;
    await this.fontResolver.resolve(wanted);
    if (this.deckToken === tok) this.fontsChanged();
  }

  /** True while a subclass has inline editing open (viewer: never). */
  protected isEditing(): boolean { return false; }
  /** Index of the shape whose text must NOT be painted (inline editing). */
  protected suppressTextIdx(): number | undefined { return undefined; }

  /**
   * Loads .pptx (or .ppt) bytes. With the module ready the deck opens at once, and an invalid file THROWS (the current deck stays);
   * before that, or for a `.ppt`, it opens when the module arrives (`rustReady()`, `us-loaded` or `us-engine-error`).
   */
  loadPptx(bytes: Uint8Array): void {
    if (!HAS_WASM) {
      this.engineUnavailable('noWasm', new Error('WebAssembly is not available'));
      return;
    }
    const rs = this.openRustOnly(bytes);
    if (rs) { this.installDeck(bytes, rs); return; }
    this.openRustLater(bytes);
  }

  /**
   * Hidden slides (`show="0"`) stay out of the viewer: navigation, counter, thumbnails, screen-reader text, `getSlideCount()` and
   * `us-loaded` see only the visible ones (as PowerPoint's slide show; every slide hidden = all shown). The slide-show range
   * (`sldRg`) still counts by the position in the file. The editor keeps them all (`false`).
   */
  protected skipHiddenSlides(): boolean { return true; }

  /** Switches the state to the new deck, already open in `rs`. `quiet` (an editor's recovery): no `us-loaded`, `index` kept. */
  private installDeck(bytes: Uint8Array, rs: RustSlides, quiet = false, index = 0): void {
    if (this.skipHiddenSlides() && !UniversalSlidesViewerElement.tsStrict()) {
      try { rs.document?.setSkipHidden(true); } catch { /* an older module: every slide */ }
    }
    this.loadSeq++; // a `src` still downloading does not overwrite this deck
    this.srcUrl = this.getAttribute('src');
    // presentation/playback/media/embedded fonts belong to the previous deck
    this.stopPresentation();
    this.stopPlayback();
    this.media.dispose();
    this.releaseFonts();
    this.clearEngineError();
    const tok = this.deckToken = {};
    this.notesCache = [];
    this.anyNotes = null;
    this.fileBytes = bytes;
    this.healTries = 0;
    this.faultReported = false;
    this.rustSeq++;
    this.disposeRust();
    this.rust = rs;
    this.rustOpening = Promise.resolve();
    // fonts: the bundled default + the file's embedded ones + the system's on demand
    void this.installDefaultFonts();
    // embedded fonts AFTER the first paint: decoding EOT/MTX costs ~0.2 s on a big deck, and fonts load asynchronously anyway
    this.embeddedFontsTask = new Promise<void>((resolve) => setTimeout(() => {
      try { if (this.deckToken === tok) this.registerFontList(this.rustDoc()?.fonts() ?? [], tok); }
      catch { /* unreadable embedded fonts: the deck goes on with the substitutes */ }
      finally { resolve(); }
    }, 0));
    this.deckFontsTask = this.ensureFamilies(this.deckFamilies(), tok).catch(() => {});
    this.imageCache.clear();
    // warm the cache: every picture of the deck decodes in parallel, each one paints again once when ready
    this.warmAllImages();
    this.index = Math.max(0, Math.min(index, this.slideCount() - 1));
    this.resize();
    this.paint();
    this.controls?.renderThumbs();
    this.a11y?.setName(this.fileName());
    // gate SEC2 round 2: damaged text (invalid UTF-8) read with U+FFFD — the deck opens (the replacement cannot change the
    // structure or the links) and says so: `us-text-recovered` before `us-loaded`, and the editor's notice band
    if (!quiet) {
      try { this.recoveredParts = this.rustDoc()?.replacedTextParts() ?? []; } catch { this.recoveredParts = []; }
      reportRecovery(this, this.recoveredParts, 'us-text-recovered');
    }
    if (!quiet) this.dispatchEvent(new CustomEvent('us-loaded', { detail: { count: this.slideCount() } }));
  }

  /**
   * The parts of the open presentation whose damaged text (invalid UTF-8) is read with U+FFFD; [] for a sound file. Word and
   * System.Xml refuse such a file; the component opens it and dispatches `us-text-recovered` (`detail: { parts }`); the
   * editor (`<universal-slides>`) also shows the recovery notice in its notice band.
   */
  recoveredParts: readonly string[] = [];

  /** The open presentation had damaged text that was recovered ({@link recoveredParts}). */
  get recovered(): boolean { return this.recoveredParts.length > 0; }

  /** The families the deck names. */
  private deckFamilies(): string[] {
    try { return this.rustDoc()?.typefaces() ?? []; } catch { return []; }
  }

  /** The pictures of every slide in the cache. */
  private warmAllImages(): void {
    const n = this.slideCount();
    for (let i = 0; i < n; i++) this.warmRustSlide(i);
  }

  /** The pictures of slide `i` the browser decodes (metafiles, PICT and TIFF the engine rasterizes by itself). */
  private warmRustSlide(i: number): void {
    const doc = this.rustDoc();
    if (!doc) return;
    let a: SlideAssets;
    try { a = doc.assets(i); } catch { return; }
    for (const im of a.images) if (!im.special) this.warmPart(im.part, im.mime, () => doc.part(im.part));
  }

  /** The animated GIFs of slide `i` into the media player. */
  private warmGifsOf(i: number): void {
    const doc = this.rustDoc();
    if (!doc) return;
    let a: SlideAssets;
    try { a = doc.assets(i); } catch { return; }
    for (const m of a.media) { const gp = m.gifPart; if (gp) this.media.warmGif(gp, () => doc.part(gp)); }
  }

  /** Desk colour around the slide in editing mode (a themed subclass changes it). */
  protected deskColor(): string { return '#3c3c3c'; }

  // ───────────────────────── PRESENTATION ─────────────────────────

  /**
   * PRESENTATION — PowerPoint's F5: full screen, black background, the same animations and transitions as the playback, but the
   * presenter advances (the engine's show machine):
   *  - click / Space / → / ↓ / Enter / PageDown / N (and `next()`): the next "on click" step; without one, the next slide; during a
   *    transition, completes it;
   *  - ← / ↑ / PageUp / Backspace / P (and `prev()`): undoes the last step; at the start of the slide, the previous one in its
   *    final state;
   *  - Home/End (and `selectSlide(i)`): jumps; Esc (or leaving full screen): leaves;
   *  - a slide with a recorded timing (`useTimings`): steps and advance by themselves;
   *  - after the last slide, the end screen; the next command leaves.
   * `from` = first slide: an index (a hidden one too, if asked), `'start'` = the F5 "from the beginning" (first VISIBLE slide of the
   * range) or absent = the current one. Emits `us-slide` per slide, `us-step` per step and `us-present-end` when it ends. Call it
   * from a user gesture (full screen needs one).
   */
  present(from?: number | 'start', opts: PresentOptions = {}): void {
    if (!this.slideCount()) return;
    this.stopPlayback();
    const full = opts.fullscreen ?? true;
    const already = this.host.fullscreenElement === this.wrap;
    this.endShow(full && already); // a restart already in full screen stays in it
    const doc = this.rustDoc();
    if (!doc || !this.rust) return;
    // the file's "Set Up Slide Show": slide range (outside it = hidden), loop, timings…
    const cfg = doc.showSettings() ?? {};
    const range = cfg.range;
    const kiosk = opts.kiosk ?? cfg.kiosk ?? false;
    const now = this.now();
    const rs = this.rust.newShow({
      from: from === 'start' ? -1 : from ?? this.index, now,
      useTimings: opts.useTimings ?? cfg.useTimings ?? true,
      loop: opts.loop ?? ((cfg.loop || kiosk) || false),
      animations: opts.animations ?? cfg.showAnimation ?? true,
      range: range ? [range[0], range[1]] : null,
    });
    if (!rs) return;
    this.media.mode = 'realtime';
    this.media.clock = {};
    for (let i = 0; i < this.slideCount(); i++) this.warmGifsOf(i);
    this.show = { ss: new ShowMachine(rs, now), rafId: 0, timer: 0, fullscreen: full, kiosk };
    this.fromKey = this.passKey = '';
    this.badge.style.display = 'none';
    if (full) {
      document.addEventListener('fullscreenchange', this.onFullscreenChange);
      if (!already && document.fullscreenEnabled && this.wrap.requestFullscreen) this.wrap.requestFullscreen().catch(() => {});
    }
    this.canvas.focus();
    this.afterShowCommand(-1, -1);
  }

  /** Ends the presentation (leaves full screen); the viewer stays on the slide on screen. */
  stopPresentation(): void { this.endShow(false); }

  /** Ends the presentation; `keepFullscreen` = another one starts next (no flicker). */
  private endShow(keepFullscreen: boolean): void {
    const s = this.show;
    if (!s) return;
    if (s.rafId) cancelAnimationFrame(s.rafId);
    if (s.timer) clearTimeout(s.timer);
    try { s.ss.h.free(); } catch { /* a stopped instance: nothing to free */ }
    this.show = null;
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    if (!keepFullscreen && this.host.fullscreenElement === this.wrap) document.exitFullscreen().catch(() => {});
    this.media.stop();
    if (!this.controls) this.badge.style.display = '';
    this.paint();
    this.dispatchEvent(new CustomEvent('us-present-end', { detail: { index: this.index } }));
  }

  isPresenting(): boolean { return this.show !== null; }

  /** Left full screen (the browser's Esc…) → the presentation ends with it. */
  private onFullscreenChange = (): void => {
    if (this.show?.fullscreen && this.host.fullscreenElement !== this.wrap) this.stopPresentation();
  };

  private now(): number { return (window.performance ?? Date).now(); }

  /** Applies a presenter command and emits the events of what changed. */
  protected showCommand(cmd: (ss: ShowMachine, now: number) => SlideShowAction): void {
    const s = this.show;
    if (!s) return;
    const index = s.ss.index, step = s.ss.step;
    let action: SlideShowAction;
    try { action = cmd(s.ss, this.now()); } catch (error) { this.engineFault(error); return; }
    if (action === 'exit') { this.stopPresentation(); return; }
    this.afterShowCommand(index, step);
  }

  /** `us-slide`/`us-step` (against the state before) and the next frame. */
  private afterShowCommand(index: number, step: number): void {
    const s = this.show;
    if (!s) return;
    const ss = s.ss;
    const detail = { index: ss.index, step: ss.step, steps: ss.steps };
    if (ss.index !== index) {
      if (ss.index >= 0) {
        this.index = ss.index;
        this.dispatchEvent(new CustomEvent('us-slide', { detail }));
      }
    } else if (ss.step !== step) {
      this.dispatchEvent(new CustomEvent('us-step', { detail }));
    }
    this.wakeShow();
  }

  /** Paints in the next frame (cancels the scheduled wait). */
  private wakeShow(): void {
    const s = this.show;
    if (!s || s.rafId) return;
    if (s.timer) { clearTimeout(s.timer); s.timer = 0; }
    s.rafId = requestAnimationFrame(this.showTick);
  }

  /**
   * A frame of the presentation: a due automatic advance, the paint and the next schedule — every frame while something animates
   * (transition, effect, media), a timer until the next scheduled change, or nothing (still).
   */
  private showTick = (): void => {
    const s = this.show;
    if (!s) return;
    s.rafId = 0;
    const now = this.now();
    const index = s.ss.index, step = s.ss.step;
    try { s.ss.update(now); } catch (error) { this.engineFault(error); return; }
    if (s.ss.index !== index || s.ss.step !== step) { this.afterShowCommand(index, step); return; }
    this.paint();
    if (this.show !== s) return;
    const media = this.slideHasMedia(s.ss.index);
    let at: number;
    try { at = media ? now : s.ss.wakeAt(now); } catch (error) { this.engineFault(error); return; }
    if (at <= now) s.rafId = requestAnimationFrame(this.showTick);
    else if (Number.isFinite(at)) s.timer = window.setTimeout(() => { s.timer = 0; this.wakeShow(); }, at - now);
  };

  /** Decodes a picture of the package and paints again when it loads. */
  protected warmPart(part: string, mime: string, bytes: () => Uint8Array | null | undefined): void {
    if (this.imageCache.has(part)) return;
    const b = bytes();
    if (!b) return;
    const img = new Image();
    const entry = { img, ready: false };
    this.imageCache.set(part, entry);
    // our own copy: a stable buffer and a Blob type
    const buf = new Uint8Array(b);
    const blob = new Blob([buf], { type: mime });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      entry.ready = true; this.passKey = ''; this.rust?.imageReady(part, img); this.paint(); URL.revokeObjectURL(url);
      // consumers (the thumbnail pane) paint again
      this.dispatchEvent(new CustomEvent('us-image', { detail: { part } }));
    };
    img.onerror = () => { URL.revokeObjectURL(url); };
    img.src = url;
  }

  /** Slide `i` has video, audio or a GIF (the stage animates every frame). */
  private slideHasMedia(i: number): boolean {
    const doc = this.rustDoc();
    if (!doc || i < 0 || i >= doc.count) return false;
    try { return doc.assets(i).media.length > 0; } catch { return false; }
  }

  getSlideCount(): number { return this.slideCount(); }
  getSlideIndex(): number { return this.index; }

  /** Goes to slide `i`. In the presentation it jumps (entering by the transition); in the playback it stops it; else switches. */
  selectSlide(i: number): void {
    if (this.show) { this.showCommand((ss, now) => ss.goTo(i, now)); return; }
    // the playback (running or ended on the stage) stops FIRST — also on the same slide / the last one
    if (this.auto) this.stopPlayback();
    if (i < 0 || i >= this.slideCount() || i === this.index) return;
    this.index = i;
    this.paint();
    this.dispatchEvent(new CustomEvent('us-slide', { detail: { index: i } }));
  }

  /** Next — in the presentation, the next "on click" step (or slide). */
  next(): void {
    if (this.show) this.showCommand((ss, now) => ss.next(now));
    else this.selectSlide(Math.min(this.slideCount() - 1, this.index + 1));
  }

  /** Previous — in the presentation, undoes the last step (or goes back one slide). */
  prev(): void {
    if (this.show) this.showCommand((ss, now) => ss.prev(now));
    else this.selectSlide(Math.max(0, this.index - 1));
  }

  // ───────────────────────── AUTOMATIC PLAYBACK ─────────────────────────

  /**
   * AUTOMATIC PLAYBACK (kiosk / "use timings"): the presentation plays by itself — entry transition, animations (click steps
   * fire at the times of the reference app's video export), advance by `advTm` (or `defaultSlideMs`), hidden slides skipped.
   * Paints in slide-show mode (black background, the slide fitted without margin, no badge). Every frame is a pure function of
   * `performance.now() − start` (the engine's timeline): deterministic under a virtual clock. Emits `us-slide` per change and
   * `us-playback-end` at the end. Returns the timeline (the times of each slide).
   */
  play(opts: PlayOptions = {}): PlaybackTimeline {
    this.stopPresentation();
    this.stopPlayback();
    const rtl = this.rust?.newTimeline(opts) ?? null;
    const info = rtl?.info() ?? { durationMs: 0, tickMs: 0, mediaClock: 1, slides: [] };
    const tl: PlaybackTimeline = { slides: info.slides, durationMs: info.durationMs, tickMs: info.tickMs, mediaClock: info.mediaClock };
    this.media.mode = opts.media ?? 'realtime';
    // emulated export (tickMs): media starts 4 ticks after the command and runs on the transitions' clock
    this.media.clock = tl.tickMs > 0 ? { latencyMs: 4 * tl.tickMs, scale: tl.mediaClock } : {};
    for (let i = 0; i < this.slideCount(); i++) this.warmGifsOf(i);
    const from = opts.from ?? 0;
    const first = tl.slides.find((s) => s.index >= from);
    const now = (window.performance ?? Date).now();
    this.auto = { tl, t0: now - (first?.startMs ?? 0), loop: opts.loop ?? false, rafId: 0, pos: -1, ended: false, rtl };
    this.fromKey = this.passKey = '';
    this.badge.style.display = 'none';
    // ended: the LAST frame stays (the stage) but it is no longer "playing" — any navigation or Esc goes back to normal
    const finish = (a: NonNullable<typeof this.auto>): void => {
      a.rafId = 0;
      a.ended = true;
      this.media.stop();
      this.dispatchEvent(new CustomEvent('us-playback-end'));
    };
    const tick = (): void => {
      const a = this.auto;
      if (!a) return;
      const t = (window.performance ?? Date).now() - a.t0;
      if (t >= a.tl.durationMs && a.loop && a.tl.durationMs > 0) a.t0 += a.tl.durationMs;
      this.paint();
      if (this.auto !== a) return;
      if (t >= a.tl.durationMs && (!a.loop || a.tl.durationMs <= 0)) { finish(a); return; }
      a.rafId = requestAnimationFrame(tick);
    };
    this.paint();
    // nothing to play (all hidden): ends at once — with `loop` the loop would spin forever
    if (tl.durationMs <= 0) { const a = this.auto; queueMicrotask(() => { if (this.auto === a) finish(a); }); return tl; }
    this.auto.rafId = requestAnimationFrame(tick);
    return tl;
  }

  /** Stops the automatic playback; the viewer stays on the slide on screen. */
  stopPlayback(): void {
    if (!this.auto) return;
    if (this.auto.rafId) cancelAnimationFrame(this.auto.rafId);
    try { this.auto.rtl?.free(); } catch { /* a stopped instance */ }
    this.auto = null;
    this.media.stop();
    if (!this.controls) this.badge.style.display = '';
    this.paint();
  }

  /** Playing now (after the end the last frame stays on the stage but this is false). */
  isPlaying(): boolean { return this.auto !== null && !this.auto.ended; }

  /** The timeline of the playback in progress (debug / the playback lab). */
  getPlaybackTimeline(): PlaybackTimeline | null { return this.auto?.tl ?? null; }

  /** Time (ms) of the playback in progress, or null. */
  getPlaybackTime(): number | null {
    return this.auto ? (window.performance ?? Date).now() - this.auto.t0 : null;
  }

  /**
   * `media: 'seek'` (capture): positions the videos/GIFs of the current frame at the exact instant and waits for the decoded
   * frames. Returns a signature of the positions (it changes when the media frame changes).
   */
  async syncMedia(): Promise<string> {
    if (!this.auto) return '';
    this.media.resetWanted();
    this.paint(); // a "dry" frame: records the requested positions
    await this.media.seekAll();
    return this.media.signature();
  }

  /** A full-screen video playing: it covers the whole slide (black bars if the proportion differs). */
  private paintFullScreenVideo(ctx: CanvasRenderingContext2D, fit: { ox: number; oy: number; scale: number }): void {
    const v = this.media.fullScreen;
    const z = this.slideSize();
    if (!v || !z) return;
    const w = z.w * fit.scale, h = z.h * fit.scale;
    ctx.fillStyle = '#000';
    ctx.fillRect(fit.ox, fit.oy, w, h);
    const vw = v.videoWidth || w, vh = v.videoHeight || h;
    const k = Math.min(w / vw, h / vh);
    ctx.drawImage(v, fit.ox + (w - vw * k) / 2, fit.oy + (h - vh * k) / 2, vw * k, vh * k);
  }

  /** A work canvas of the main canvas's size. */
  private workCanvas(c: HTMLCanvasElement | null): HTMLCanvasElement {
    const cv = c ?? document.createElement('canvas');
    if (cv.width !== this.canvas.width) cv.width = this.canvas.width;
    if (cv.height !== this.canvas.height) cv.height = this.canvas.height;
    return cv;
  }

  /**
   * A stage frame of slide `index`: the slide's list with slots and the hooks evaluated in the engine, and the media player fed by
   * the read model (the shape's media, its timing entry) and by the media states the engine computes for the same instant.
   * `media = false`: video/GIF stay on their poster (frozen picture).
   */
  private paintStageSlide(ctx: CanvasRenderingContext2D, index: number, fit: { ox: number; oy: number; scale: number },
    media: boolean, stage: RustStage | undefined, which: 0 | 1, linkAreas?: SlideLinkArea[]): void {
    const rs = this.rust, doc = this.rustDoc();
    if (!rs || !doc || !stage) return;
    let assets: SlideAssets | null = null;
    try { assets = doc.assets(index); } catch { assets = null; }
    const hasMedia = media && !!assets && assets.media.length > 0;
    try {
      // the media states of the frame (asked once, before painting); the player is asked when the painter reaches a shape's
      // media frame
      const ms = hasMedia ? doc.mediaStates(stage.h, stage.at, which, this.media.clock) : null;
      const byShape = new Map((assets?.media ?? []).map((m) => [m.shape, m]));
      const bytes = (part: string): Uint8Array | null => doc.part(part);
      const frameOf = (i: number): { image: PaintImage; alpha: number } | null => {
        const m = byShape.get(i);
        if (!m || m.inherited) return null;
        let mf: MediaFrame | null = null;
        if (m.media) { const st = ms?.states.get(m.shape); if (st) mf = this.media.mediaFrame(m.media, st, bytes, m.info); }
        else if (m.gifPart) mf = this.media.gifFrame(m.gifPart, ms?.gifMs ?? 0);
        return mf && typeof mf === 'object' && 'image' in mf && 'alpha' in mf
          ? { image: mf.image, alpha: mf.alpha } : mf ? { image: mf as PaintImage, alpha: 1 } : null;
      };
      const r = rs.paintStage(ctx, stage.h, stage.at, which, fit.scale, fit.ox, fit.oy, {
        media: hasMedia, clock: this.media.clock, mediaFrame: (i) => (hasMedia ? frameOf(i) : null), ...(linkAreas ? { linkAreas } : {}),
      });
      if (r.status === 11) this.rustFailed(stopped());
    } catch (error) {
      this.engineFault(error);
    }
  }

  /** A frame of the automatic playback: the timeline's current instant, on the stage. */
  protected paintPlayback(ctx: CanvasRenderingContext2D): void {
    const a = this.auto!;
    const t = this.now() - a.t0;
    if (!a.rtl) { this.paintStage(ctx, null, 1, null); return; }
    let st: ReturnType<SlidesTimelineHandle['stateAt']>;
    try { st = a.rtl.stateAt(t); } catch (error) { this.engineFault(error); return; }
    if (st.index >= 0 && st.pos !== a.pos) {
      a.pos = st.pos;
      this.index = st.index;
      // outside the paint: a listener that stops the playback does not get the frame painted over
      const detail = { index: st.index };
      queueMicrotask(() => this.dispatchEvent(new CustomEvent('us-slide', { detail })));
    }
    // the origin of the transition: the previous slide in its final state (black for the first)
    this.paintStage(ctx, st.index >= 0 ? { index: st.index, transition: st.transition } : null, st.transitionProgress,
      st.from >= 0 ? { slide: { index: st.from, transition: null }, key: `a${st.from}`, media: true } : null, { h: a.rtl, at: t });
  }

  /** A frame of the presentation, on the stage; on the end screen, the notice over black. */
  protected paintShow(ctx: CanvasRenderingContext2D): void {
    const s = this.show!;
    const now = this.now();
    let rf: ShowFrame;
    try { rf = s.ss.frame(now); } catch (error) { this.engineFault(error); return; }
    const ro = rf.from;
    // a frozen origin: video/GIF on the poster (the sound of the slide that left does not play again)
    this.paintStage(ctx, rf.index >= 0 && !rf.ended ? { index: rf.index, transition: rf.transition } : null, rf.transitionProgress,
      ro ? { slide: { index: ro.index, transition: null }, key: `p${ro.key}`, media: false } : null, { h: s.ss.h, at: now });
    if (rf.ended) this.paintEndOfShow(ctx);
  }

  /** The notice of the end screen of the show, over black. */
  private paintEndOfShow(ctx: CanvasRenderingContext2D): void {
    // measured: a small interface notice (11 px text on a 1080 screen), at the top, centred
    const W = this.canvas.clientWidth;
    ctx.save();
    ctx.fillStyle = '#fff';
    ctx.font = '600 12px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(this.endOfShowText, W / 2, 5);
    ctx.restore();
    this.media.syncRealtime(); // nothing requested in this frame: pauses what still played
  }

  /**
   * The STAGE of the presentation and the playback: black background, the slide fitted without margin. During the transition it
   * composes ORIGIN (`from`; null = black) × DESTINATION. `from.key` identifies the origin picture (painted once per pass).
   */
  private paintStage(ctx: CanvasRenderingContext2D, slide: StageSlide | null, progress: number,
    from: { slide: StageSlide; key: string; media: boolean } | null, rstage?: RustStage): void {
    const dpr = window.devicePixelRatio || 1;
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    const fit = this.fit();
    const z = this.slideSize();
    if (!slide || !fit || !z) return;
    this.media.fullScreen = null;
    if (progress >= 1) {
      // the slide at rest: its links are clickable (during the transition, not)
      this.paintStageSlide(ctx, slide.index, fit, true, rstage, 0, this.linkAreas);
      this.paintFullScreenVideo(ctx, fit);
      if (this.media.mode === 'realtime') this.media.syncRealtime();
      return;
    }

    // a transition in progress: ORIGIN × DESTINATION
    const to = this.toCanvas = this.workCanvas(this.toCanvas);
    const tctx = to.getContext('2d')!;
    tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    tctx.fillStyle = '#000'; tctx.fillRect(0, 0, W, H);
    this.paintStageSlide(tctx, slide.index, fit, true, rstage, 0);
    const fromCv = this.fromCanvas = this.workCanvas(this.fromCanvas);
    const key = `${from?.key ?? 'black'}:${fromCv.width}x${fromCv.height}`;
    if (key !== this.fromKey) {
      const fctx = fromCv.getContext('2d')!;
      fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fctx.fillStyle = '#000'; fctx.fillRect(0, 0, W, H);
      if (from) this.paintStageSlide(fctx, from.slide.index, fit, from.media, rstage, 1);
      this.fromKey = key;
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const tr = slide.transition ?? { type: 'fade', ns: 'p', attrs: {}, durMs: 0, advClick: true };
    // the slide's rectangle in canvas px (the rest is the black letterbox)
    const rect = {
      x: fit.ox * dpr, y: fit.oy * dpr,
      w: z.w * fit.scale * dpr, h: z.h * fit.scale * dpr,
    };
    const pass = `${key}>${slide.index}`;
    if (pass !== this.passKey) { this.passKey = pass; this.pass = ++passes; }
    // the slide that comes stays as it is until the end, but for a video that loads and, going back, an effect that never ends
    const still = !this.slideHasMedia(slide.index) && !(from && slide.index < from.slide.index);
    // the transition painter is engine-side shell code (core/crates/uo-wasm/js/slides-transition.ts), loaded with the engine
    this.rustModLoaded?.paintTransition(ctx, fromCv, to, tr, progress, rect, this.canvas.width, this.canvas.height,
      [`${this.pass}<`, still ? `${this.pass}>` : undefined]);
    ctx.restore();
    if (this.media.mode === 'realtime') this.media.syncRealtime();
  }

  /**
   * Paints slide `i` on an external canvas (the thumbnail pane) with the SAME engine paint as the main slide. Returns `false`
   * without a deck; a picture still decoding paints again on `us-image`.
   */
  renderThumbnail(i: number, target: HTMLCanvasElement): boolean {
    const z = this.slideSize();
    if (!z || i < 0 || i >= this.slideCount()) return false;
    const ctx = target.getContext('2d');
    if (!ctx) return false;
    const dpr = window.devicePixelRatio || 1;
    const cssW = target.clientWidth || 200;
    const cssH = target.clientHeight || Math.round(cssW * z.h / z.w);
    if (target.width !== Math.round(cssW * dpr)) target.width = Math.round(cssW * dpr);
    if (target.height !== Math.round(cssH * dpr)) target.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    const scale = Math.min(cssW / z.w, cssH / z.h);
    const sw = z.w * scale, sh = z.h * scale;
    this.paintStill(ctx, i, scale, (cssW - sw) / 2, (cssH - sh) / 2);
    return true;
  }

  /**
   * Paints slide `i` on an external canvas at EXACT SIZE: the canvas becomes `pxWidth × (slide proportion)` and the slide fills it
   * (no margins/chrome). Use: export, 1:1 comparison with the reference app, printing.
   */
  renderSlideToCanvas(i: number, target: HTMLCanvasElement, pxWidth = 1280): boolean {
    const z = this.slideSize();
    if (!z || i < 0 || i >= this.slideCount()) return false;
    const ctx = target.getContext('2d');
    if (!ctx) return false;
    const pxHeight = Math.round(pxWidth * z.h / z.w);
    if (target.width !== pxWidth) target.width = pxWidth;
    if (target.height !== pxHeight) target.height = pxHeight;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pxWidth, pxHeight);
    this.paintStill(ctx, i, pxWidth / z.w, 0, 0);
    return true;
  }

  protected onKeyDown = (e: KeyboardEvent): void => {
    if (this.isEditing()) return; // the keyboard belongs to the subclass's editor
    if (this.show) {
      if (e.ctrlKey || e.metaKey || e.altKey) return; // browser/host shortcuts
      const k = e.key;
      if (k === 'Escape') this.stopPresentation();
      else if (k === 'F5') { /* already presenting: do not reload the page */ }
      else if (this.show.kiosk) return; // kiosk: only timings/hyperlinks advance
      else if (NEXT_KEYS.has(k)) this.next();
      else if (PREV_KEYS.has(k)) this.prev();
      else if (k === 'Home') this.showCommand((ss, now) => ss.first(now));
      else if (k === 'End') this.showCommand((ss, now) => ss.last(now));
      else return;
      e.preventDefault();
      return;
    }
    if (this.auto && e.key === 'Escape') { this.stopPlayback(); e.preventDefault(); return; }
    if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) { this.toggleFullscreen(); e.preventDefault(); return; }
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { this.next(); e.preventDefault(); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { this.prev(); e.preventDefault(); }
    else if (e.key === 'Home') { this.selectSlide(0); e.preventDefault(); }
    else if (e.key === 'End') { this.selectSlide(this.slideCount() - 1); e.preventDefault(); }
  };

  /**
   * A hyperlink the viewer does not open by itself (a scheme other than http/https/mailto, a file path): nothing here; the
   * editor hands it to its host's `openLink` (the desktop app shows Word's hyperlink security notice first).
   */
  protected openOtherLink(_url: string): void { /* the viewer has no host */ }

  /** A hyperlink at the position: opens the address, or jumps to the slide / the position of the show. */
  protected onClick = (e: MouseEvent): void => {
    if (this.isEditing()) return;
    const hit = this.hitTestLink(e);
    if (hit) {
      if ('url' in hit) {
        // only http, https and mailto open (the rule of the Write viewer); `link-schemes="any"` = any address of the file
        if (this.getAttribute('link-schemes') === 'any') window.open(hit.url, '_blank', 'noopener,noreferrer');
        else if (SAFE_LINK.test(hit.url.trim())) window.open(hit.url.trim(), '_blank', 'noopener,noreferrer');
        else this.openOtherLink(hit.url.trim());
      } else this.followJump(hit);
      e.preventDefault();
      return;
    }
    // presentation: the click advances (step or slide) — not in a kiosk
    if (this.show && !this.show.kiosk && e.button === 0) this.showCommand((ss, now) => ss.next(now, true));
  };

  protected onMouseMove = (e: MouseEvent): void => {
    if (this.isEditing()) return;
    this.canvas.style.cursor = this.hitTestLink(e) ? 'pointer' : 'default';
  };

  /** Follows a jump (`ppaction://hlinksldjump` / `hlinkshowjump`): in the presentation by `goTo`, outside it by changing slides. */
  private followJump(t: { slide: number } | { show: 'next' | 'previous' | 'first' | 'last' | 'end' }): void {
    const n = this.slideCount();
    const cur = this.show ? this.show.ss.index : this.index;
    let to: number;
    if ('slide' in t) to = t.slide;
    else if (t.show === 'end') { if (this.show) this.stopPresentation(); return; }
    else to = t.show === 'next' ? cur + 1 : t.show === 'previous' ? cur - 1 : t.show === 'first' ? 0 : n - 1;
    if (to < 0 || to >= n) return;
    this.selectSlide(to);
  }

  /** The address of the hyperlink under (clientX, clientY), or null (a jump is not an address). */
  protected hitTestHyperlink(e: MouseEvent): string | null {
    const h = this.hitTestLink(e);
    return h && 'url' in h ? h.url : null;
  }

  /**
   * The hyperlink under the pointer (0.9.4): the clickable areas of the last frame painted (`linkAreas`) — each text hyperlink
   * where it was drawn, the area on top winning, so a shape that takes the click (a fill, a picture, a table, a chart) hides the
   * links under it and answers with its own click action, if any. Where no area is, the click action of a shape without a fill
   * (the read model's boxes, `SlidesDocument.links`).
   */
  protected hitTestLink(e: MouseEvent): LinkHit | null {
    if (this.show?.ss.ended) return null; // end screen: nothing clickable
    const fit = this.fit();
    if (!fit || this.index < 0 || this.index >= this.slideCount()) return null;
    const doc = this.rustDoc();
    if (!doc) return null;
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    let boxes: LinkBoxWire[];
    try { boxes = doc.links(this.index, fit.scale, fit.ox, fit.oy); } catch { boxes = []; }
    if (UniversalSlidesViewerElement.tsStrict()) return this.hitModelBoxes(boxes, x, y);
    const dpr = window.devicePixelRatio || 1;
    const area = this.linkAreas.length ? this.rustModLoaded?.hitLinkArea(this.linkAreas, x * dpr, y * dpr) ?? null : null;
    if (area?.target) return this.linkHit(area.target);
    // the shape-level click actions (the run links and jumps are the painted areas above)
    const clicks = boxes.filter((b) => b.source === 'shape');
    if (area) {
      // a shape on top takes the click: its own action, or nothing
      const own = clicks.find((b) => b.shape === area.shape);
      return own ? this.linkHit(own.target) : null;
    }
    for (let k = clicks.length - 1; k >= 0; k--) {
      const b = clicks[k]!;
      if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) continue;
      const hit = this.linkHit(b.target);
      if (hit) return hit;
    }
    return null;
  }

  /**
   * The TS-parity hit-test (`tsStrict`): the read model's boxes (the run's address, the shape's click and the jumps), from the
   * top shape down, the run's address first in a shape — the frozen 0.9.2 viewer's shape-wide rule.
   */
  private hitModelBoxes(boxes: readonly LinkBoxWire[], x: number, y: number): LinkHit | null {
    let hit: LinkBoxWire | null = null;
    for (let k = boxes.length - 1; k >= 0; k--) {
      const b = boxes[k]!;
      if (hit && b.shape !== hit.shape) break;
      if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) continue;
      const t = b.target;
      if ('show' in t && (t.show === 'lastViewed' || (t.show === 'end' && !this.show))) continue;
      hit = b; // the shape's earliest one (run, then click, then jump) stays
    }
    return hit ? this.linkHit(hit.target) : null;
  }

  /** A link target the viewer follows: an address, a slide (-1: one the viewer does not show), or a show jump that means something here. */
  private linkHit(t: LinkTargetWire): LinkHit | null {
    if ('url' in t) return { url: t.url };
    if ('slide' in t) return { slide: t.slide };
    if (t.show === 'lastViewed' || (t.show === 'end' && !this.show)) return null;
    return { show: t.show };
  }

  protected resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const w = this.canvas.clientWidth || 800, h = this.canvas.clientHeight || 600;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }

  /** The fit of the slide in the canvas (origin + EMU→px scale). On the stage (presentation/playback) the slide touches the edges. */
  protected fit(): { ox: number; oy: number; scale: number; sw: number; sh: number } | null {
    const z = this.slideSize();
    if (!z) return null;
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    const margin = this.auto || this.show || this.controlsBuiltIn() ? 0 : 16;
    const aw = W - margin * 2, ah = H - margin * 2;
    if (aw <= 0 || ah <= 0) return null; // no area (hidden/unmounted): nothing to paint
    const scale = Math.min(aw / z.w, ah / z.h);
    const sw = z.w * scale, sh = z.h * scale;
    return { ox: (W - sw) / 2, oy: (H - sh) / 2, scale, sw, sh };
  }

  protected paint(): void {
    this.paintFrame();
    this.controls?.sync();
    this.a11y?.show(this.slideCount(), this.index, (i) => this.a11yShapes(i), true);
  }

  /** The shapes of slide `i` for the accessible text (the engine's read model). */
  private a11yShapes(i: number): A11yShape[] | undefined {
    try { return this.rustDoc()?.outline(i); } catch { return undefined; }
  }

  /** The file name (from `src`), for the screen reader and the download. */
  private fileName(): string | null {
    const src = this.getAttribute('src');
    try { return src ? decodeURIComponent(src.split(/[?#]/)[0]!.split('/').pop() ?? '') || null : null; } catch { return null; }
  }

  private paintFrame(): void {
    this.linkAreas = [];
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    if (this.auto) { this.paintPlayback(ctx); return; }
    if (this.show) { this.paintShow(ctx); return; }
    // NAVIGATION: the still slide, as drawn (no animation nor transition)
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    // editor: a grey desk with the slide highlighted; viewer: the element's background (--upv-background)
    if (this.controlsBuiltIn()) ctx.clearRect(0, 0, W, H);
    else { ctx.fillStyle = this.deskColor(); ctx.fillRect(0, 0, W, H); }

    const fit = this.fit();
    if (!fit || this.index < 0 || this.index >= this.slideCount()) {
      if (!this.errorKind) {
        ctx.fillStyle = '#bbb'; ctx.font = '14px Segoe UI, Arial';
        ctx.fillText(pickLabels(this, TEXT).empty, 20, 30);
      }
      this.badge.textContent = '';
      return;
    }

    this.paintStill(ctx, this.index, fit.scale, fit.ox, fit.oy, this.suppressTextIdx(), this.linkAreas);

    // the slide's shadow/border (only on the editor's desk)
    if (!this.controlsBuiltIn()) {
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1;
      ctx.strokeRect(fit.ox + 0.5, fit.oy + 0.5, fit.sw - 1, fit.sh - 1);
    }

    this.badge.textContent = `${this.index + 1} / ${this.slideCount()}`;
  }
}

customElements.define('universal-slides-viewer', UniversalSlidesViewerElement);
