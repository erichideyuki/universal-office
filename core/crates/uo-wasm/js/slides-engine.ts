// The engine side of <universal-slides-viewer> (the only engine since the Rust-only step; records core/docs/modules/uo-bindings.md
// "Slides viewer (B7)", "Slides Rust-only (as built)"). One wasm module per page (`uo-slides.wasm`), one `SlidesDocument` per
// open deck (the wasm deck, one generation of the list stream, the decoder tables and the painter of `paint-slides.ts`). No DOM
// element logic here: that is `slides/packages/viewer/src/rust-engine.ts`, which reaches this module through the alias
// `@universal-office/slides-engine` (typed there by the ambient `slides/packages/viewer/src/slides-engine.d.ts`;
// `slides-engine.check.ts` fails tsc when the two drift).
//
// What it does for a paint: emit the slide's display list (the wasm layout), answer the layout's measurement requests with the
// canvas (`measureText` with the SAME font strings as the TS `layoutFontStr`), decode the list and run the painter. A call that
// traps the wasm (`WebAssembly.RuntimeError`) kills the instance: every handle refuses further calls and the next
// `loadSlidesModule` instantiates a fresh module (the same rule as the Write viewer module).
//
// Erasable TypeScript only (the flags of paint.ts and the generated codecs).

import { bindSlides, bindSlidesPpt, pptReserveBytes, SlidesError } from './slides.mjs';
import type {
  MeasureRequest, SlidesBinding, SlidesDeck, SlidesShow, SlidesTimeline, SlidesView, ShowAction, ShowFrame,
  OutlineShape, LinkBoxWire, SlideAssets, MediaStates, EmbeddedFontWire, ShowSettingsWire, LinkTargetWire, LinkMarksWire,
} from './slides.mjs';
import { decodeSlidesList, newTables } from './gen/slides.ts';
import type { SlidesList, Tables } from './gen/slides.ts';
import { decodeSlotFrame, newTables as newSlotTables } from './gen/slots.ts';
import type { Tables as SlotTables } from './gen/slots.ts';
import { SlidesPainter, hitLinkArea, symbolFaceAnswer } from './paint-slides.ts';
import type { LinkArea, PaintImage, SlidesEnv, SlotReplacement } from './paint-slides.ts';
import { imgH, imgW } from './slides-effects.ts';
import { patternRowsOf, wasmLight } from './slides-light.ts';

export { SlidesError };
export type { MeasureRequest, ShowAction, ShowFrame };
export type { OutlineShape, LinkBoxWire, SlideAssets, MediaStates, EmbeddedFontWire, ShowSettingsWire, LinkTargetWire };
/** A clickable area of a painted frame (0.9.4 `SlideLinkArea`): a linked run piece, or (target null) a box covering links. */
export type SlideLinkArea = LinkArea<LinkTargetWire>;
export { hitLinkArea };
export type { PaintImage };
// P5: the slide-show transitions of the Rust path (moved shell code, no slides-core module in the viewer's Rust path)
export { paintTransition } from './slides-transition.ts';
export type { TransitionInfo, TransitionRect } from './slides-transition.ts';

type Bytes = Uint8Array | ArrayBuffer | string | URL | Response | Promise<Uint8Array | ArrayBuffer | Response>;

/** Where the module comes from: `wasm` the main module, `ppt` the lazily loaded `.ppt` converter. */
export interface LoadSlidesOptions {
  wasm?: Bytes;
  ppt?: Bytes;
  /** every TS switch on the decks opened (`SlidesRules::ts_strict`): the TS-parity harnesses; product default = PowerPoint's rules */
  tsStrict?: boolean;
  /** the language of date/time fields without one (default `navigator.language`) */
  fieldLang?: string;
  /** the clock of the date/time fields (default `new Date()` at open) */
  now?: () => Date;
}

const STOPPED = 'uo-wasm: the Slides engine instance stopped after a trap; open the deck again';

class Instance {
  dead = false;
  /** the live handles (decks, views, shows, timelines) of this instance */
  handles = 0;
  readonly uo: SlidesBinding;
  readonly exports: WebAssembly.Exports;
  constructor(uo: SlidesBinding, exports: WebAssembly.Exports) {
    this.uo = uo;
    this.exports = exports;
  }
}

let current: Instance | null = null;
let loading: Promise<Instance> | null = null;
type PptConverter = ReturnType<typeof bindSlidesPpt>;
/** the `.ppt` converter: its compiled module (a trap gets a fresh instance of it) and the current instance */
let pptModule: Promise<{ module: WebAssembly.Module; conv: PptConverter }> | null = null;

/**
 * Converts a `.ppt` with the converter module. A trap (`WebAssembly.RuntimeError`) drops the instance and retries on a fresh one
 * with a larger heap reserve, twice: iOS 15.4 traps only in a conversion that grows memory during the call (WebKit bug 238302;
 * `bindSlidesPpt`), and the reserve keeps the retry from growing. Elsewhere nothing traps and the first attempt is the result.
 */
async function convertPpt(src: Bytes, bytes: Uint8Array, tsStrict: boolean): Promise<Uint8Array> {
  pptModule ??= fetchBytes(src).then(async (b) => {
    const module = await WebAssembly.compile(b as BufferSource);
    return { module, conv: bindSlidesPpt((await WebAssembly.instantiate(module, {})).exports) };
  });
  const m = await pptModule.catch((e) => { pptModule = null; throw e; });
  let scale = 1;
  for (let attempt = 0; ; attempt++) {
    try {
      return m.conv.convert(bytes, { tsStrict, reserveScale: scale });
    } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError) || attempt >= 2) throw e;
      // the trapped instance may hold a broken heap: a fresh one, reserving more than the trapped attempt reached
      scale = Math.max(scale * 4, (2 * m.conv.memoryBytes()) / pptReserveBytes(bytes.length));
      m.conv = bindSlidesPpt((await WebAssembly.instantiate(m.module, {})).exports);
    }
  }
}

const fetchBytes = async (src: Bytes): Promise<Uint8Array> => {
  const r = await src;
  if (r instanceof Uint8Array) return r;
  if (r instanceof ArrayBuffer) return new Uint8Array(r);
  const res = typeof r === 'string' || r instanceof URL ? await fetch(r) : r;
  if (!res.ok) throw new Error(`${res.url || 'wasm'}: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
};

function kill(inst: Instance): void {
  inst.dead = true;
  inst.handles = 0;
  if (current === inst) { current = null; loading = null; }
}

function call<T>(inst: Instance, f: () => T): T {
  if (inst.dead) throw new Error(STOPPED);
  try {
    return f();
  } catch (e) {
    if (e instanceof WebAssembly.RuntimeError) kill(inst);
    throw e;
  }
}

/** Loads (once per page) the Slides module. */
export function loadSlidesModule(opts: LoadSlidesOptions): Promise<SlidesModule> {
  if (current && !current.dead) return Promise.resolve(new SlidesModule(current, opts));
  loading ??= (async () => {
    if (opts.wasm === undefined) throw new Error('loadSlidesModule: no wasm source');
    const { instance } = await WebAssembly.instantiate((await fetchBytes(opts.wasm)) as BufferSource, {});
    const inst = new Instance(bindSlides(instance.exports), instance.exports);
    current = inst;
    return inst;
  })().catch((e) => { loading = null; throw e; });
  return loading.then((inst) => new SlidesModule(inst, opts));
}

/** The module when it is already instantiated (a deck can then be opened synchronously, `SlidesModule.openSync`), else null. */
export function currentSlidesModule(opts: LoadSlidesOptions): SlidesModule | null {
  return current && !current.dead ? new SlidesModule(current, opts) : null;
}

/** Whether a module is instantiated (the tests of "a viewer without engine=rust never loads it"). */
export function slidesModuleLoaded(): boolean { return current !== null && !current.dead; }

/** The live handles of the current instance (the M4 tests: 0 after everything was released). */
export function slidesHandles(): number { return current?.handles ?? 0; }

/** The live bytes of the module (a build with the `count` feature), or -1. */
export function slidesLiveBytes(): number { return current ? current.uo.liveBytes() : -1; }

/** The size of the module's linear memory in bytes (it never shrinks), or 0. */
export function slidesMemoryBytes(): number { return current ? (current.exports.memory as WebAssembly.Memory).buffer.byteLength : 0; }

/** Test-only (a `count` build): executes `unreachable` in the module. */
export function __trapForTest(): void {
  const inst = current;
  if (!inst) throw new Error('no instance');
  call(inst, () => (inst.exports.uo_test_trap as () => void)());
}

const isCfb = (b: Uint8Array): boolean => b.length > 3 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;

/** What the host gives a paint: the canvas that measures, the font stack, the decoded pictures and the light tables. */
export interface SlidesPaintHost {
  /** the CSS font-family stack of a face (the viewer's `fontStackFor`) */
  fontStack(family: string, bold: boolean, italic: boolean): string;
  /** the decoded picture of a package part, or null while it decodes / when it cannot */
  image(part: string): PaintImage | null | undefined;
  /** the context `measureText` runs on (a scratch canvas: its `font`, `fontKerning` and `letterSpacing` are changed) */
  measureCtx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  /** the optional painter hooks (`SlidesEnv`: the light tables of the bevel, the pattern rows, the canvas factory) */
  extra?: Pick<SlidesEnv, 'light' | 'patternRows' | 'createCanvas'>;
  /**
   * A picture the layout waited for finished decoding (a compressed EMF+ bitmap: the `MetaDecode` prepare phase): paint again.
   * A paint that met such a picture returned `PENDING` (13) and painted nothing.
   */
  prepared?(): void;
  /**
   * The families after the run's own face (`FontResolver.scriptFallbacks('powerpoint', latin, slotFaces)`): the slot faces with
   * their open substitutes, then PowerPoint's measured fallback of every script with its open substitute (record uo-fonts.md
   * "Script fallbacks on the Slides and Sheet screens"). Absent: the slot faces alone. Asked only for a face that carries the
   * PowerPoint fallback context (never under the frozen TS's rule).
   */
  fallbackFamilies?(latin: string, slotFaces: readonly string[]): readonly string[];
  /**
   * A font the layout was measured with measures differently on the context being painted (its face reached canvas text after the
   * answers were taken): the host drops its measuring context (one that resolved a font string before the face arrived may keep
   * answering with the fallback), then the layout is measured again.
   */
  fontsChanged?(): void;
}

const GENERIC_FAMILIES = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'math', 'emoji']);

/**
 * The CSS stack of a face name of the Rust layout. Under the PowerPoint fallback rule (`!ts_fallback_fonts`) a run's face
 * name carries its fallback context after U+001F (`uo_dml_render::text::encode_face`: family, lang, ea, ea-explicit, cs,
 * major, then script/typeface pairs): the host's stack of the latin family with the run's East Asian face, its
 * complex-script face and the theme's script faces of its language inserted before the generic family — through
 * `fallbacks` when the host gives it (each face then followed by its open substitute, and PowerPoint's fallback of every
 * script after them: `SlidesPaintHost.fallbackFamilies`) — so that the browser falls back to them per character as
 * PowerPoint does per character class. Measure and draw both build the font here, so the measured face is the drawn one. A
 * plain family is the host's stack unchanged.
 */
export function fontStackWithFallback(
  host: (family: string, bold: boolean, italic: boolean) => string,
  family: string,
  bold: boolean,
  italic: boolean,
  fallbacks?: (latin: string, slotFaces: readonly string[]) => readonly string[],
): string {
  const cut = family.indexOf('\u001f');
  if (cut < 0) return host(family, bold, italic);
  const parts = family.slice(cut + 1).split('\u001f');
  const slots: string[] = [];
  const add = (f: string | undefined): void => { if (f && !slots.includes(f)) slots.push(f); };
  add(parts[1]); // ea
  for (let i = 5; i + 1 < parts.length; i += 2) add(parts[i + 1]); // the script faces of the language
  add(parts[3]); // cs
  const latin = family.slice(0, cut);
  const base = host(latin, bold, italic);
  const extra = fallbacks ? fallbacks(latin, slots) : slots;
  if (!extra.length) return base;
  const items = base.split(',').map((s) => s.trim());
  let at = items.findIndex((s) => GENERIC_FAMILIES.has(s.toLowerCase()));
  if (at < 0) at = items.length;
  const quoted = extra.map((f) => `"${f.replace(/["\\]/g, '')}"`).filter((q) => !items.includes(q));
  items.splice(at, 0, ...quoted);
  return items.join(', ');
}

/** The text measured again in every font of the layout before a paint (`SlidesDocument.#probes`): wide and narrow letters, digits. */
const FONT_PROBE = 'mmmmmmmmmmlli0WQ@';

/** The status of a paint that waits for the browser to decode a picture of the slide (`SlidesPaintHost.prepared` tells when). */
export const PENDING = 13;

/** `bitmapKey` of the metafile players (`length:fnv in base 36`): the key of a compressed EMF+ bitmap, the same in Rust. */
export function bitmapKey(d: Uint8Array): string {
  let h = 0x811c9dc5;
  const step = Math.max(1, Math.floor(d.length / 4096));
  for (let i = 0; i < d.length; i += step) { h ^= d[i]!; h = Math.imul(h, 16777619); }
  for (let i = Math.max(0, d.length - 64); i < d.length; i++) { h ^= d[i]!; h = Math.imul(h, 16777619); }
  return `${d.length}:${(h >>> 0).toString(36)}`;
}

/** The status of a paint that left the slide to the TS painter because it has charts (the Rust list has no chart items yet). */
export const CHARTS_LEFT = 15;

/** Options of a paint. */
export interface SlidePaintOptions {
  /** do not paint a slide with chart frames: return `CHARTS_LEFT` and let the caller use the TS painter */
  skipCharts?: boolean;
  /** the shape (an index of the slide's shapes) whose text the editor's inline overlay covers: left out of the list */
  suppressText?: number;
  /** collects the clickable areas of what is painted (0.9.4 `linkAreas`; test the click with `hitLinkArea`) */
  linkAreas?: SlideLinkArea[];
}

/** B4b: options of a playback frame (`paintStage`). */
export interface StagePaintOptions {
  /** wire the media frames (`hasMedia` of `paintPlaybackSlide`: off for a frozen transition origin) */
  media?: boolean;
  /** the media clock of `showWhenStopped` (`MediaClock`: `{}` live; the video export's latency and scale) */
  clock?: { latencyMs?: number; scale?: number };
  /** the current video/GIF frame of shape `i` (the viewer's media player), or null for the poster */
  mediaFrame?(shape: number): { image: PaintImage; alpha: number } | null | undefined;
  /** collects the clickable areas of what is painted (the slide at rest in the show) */
  linkAreas?: SlideLinkArea[];
}

/** The result of a paint. */
export interface SlidePaintResult {
  /** 0 painted; else the wasm status (3: the slide could not be read, 6: no such slide ...) */
  status: number;
  /** chart frames the Rust list does not paint (shape index, box in px) */
  charts: number;
  /** measurement rounds the emission took (1 = the table had every answer) */
  rounds: number;
  /** B4b (`paintStage`): nothing is on that stage (the end screen, no transition origin); nothing was painted */
  empty?: boolean;
  /** B4b (`paintStage`): the frame's animation time and the shapes it re-emitted (colours, fonts, font scale) */
  animMs?: number;
  replaced?: number;
}

/** The binding handle behind a show or timeline handle of this module (`deck.stage` takes it). */
const RAW = new WeakMap<object, SlidesShow | SlidesTimeline>();

export class SlidesModule {
  readonly #inst: Instance;
  readonly #opts: LoadSlidesOptions;
  constructor(inst: Instance, opts: LoadSlidesOptions) {
    this.#inst = inst;
    this.#opts = opts;
  }

  get maxRounds(): number { return this.#inst.uo.maxRounds; }

  /** The open options of the binding: PowerPoint's rules with a field clock, or every TS switch (`tsStrict`). */
  #openOptions(): { tsStrict?: boolean; clock?: Date; fieldLang?: string } {
    const o = this.#opts;
    if (o.tsStrict) return { tsStrict: true };
    return { clock: o.now ? o.now() : new Date(), ...(o.fieldLang !== undefined ? { fieldLang: o.fieldLang } : {}) };
  }

  /** The instance's exports (the editor routing calls its own exports over the same instance). */
  get exports(): WebAssembly.Exports { return this.#inst.exports; }

  /**
   * Opens a deck (`.pptx`, or a `.ppt` through the lazily loaded converter module of `opts.ppt`). Throws `SlidesError`;
   * a corrupt file throws and nothing stays open.
   */
  /** Opens a `.pptx` now (a `.ppt` needs the converter module: status 14). Throws `SlidesError`. */
  openSync(bytes: Uint8Array): SlidesDocument {
    if (isCfb(bytes)) throw new SlidesError(14, 'open', 'a .ppt needs the converter module (open)');
    const deck = call(this.#inst, () => this.#inst.uo.open(bytes, this.#openOptions()));
    return new SlidesDocument(this.#inst, deck);
  }

  async open(bytes: Uint8Array): Promise<SlidesDocument> {
    let src = bytes;
    if (isCfb(bytes)) {
      if (this.#opts.ppt === undefined) throw new SlidesError(14, 'open', 'no .ppt converter module configured');
      src = await convertPpt(this.#opts.ppt, bytes, this.#opts.tsStrict === true);
    }
    const deck = call(this.#inst, () => this.#inst.uo.open(src, this.#openOptions()));
    return new SlidesDocument(this.#inst, deck);
  }
}

const MIN_VIEW_GEN = 1;

/** One open deck: the wasm deck, the list stream of the view, the decoder tables and the painter. */
export class SlidesDocument {
  readonly #inst: Instance;
  #deck: SlidesDeck;
  #view: SlidesView;
  #tables: Tables = newTables();
  #painter: SlidesPainter | null = null;
  #host: SlidesPaintHost | null = null;
  #gen = MIN_VIEW_GEN;
  #fontGen = 0;
  #freed = false;
  #capsDone = false;
  /** B4b: the decoded lists of the two stages of the view (the slide on stage, the transition origin) and the frame stream */
  #stage: [SlidesList | null, SlidesList | null] = [null, null];
  /** the link marks of each stage's list (undefined = not read yet for the current list) */
  #stageMarks: [LinkMarksWire | null | undefined, LinkMarksWire | null | undefined] = [undefined, undefined];
  #slotTables: SlotTables = newSlotTables();
  #mediaFrame: StagePaintOptions['mediaFrame'] | undefined = undefined;
  /** package part -> media ids whose size a request asked for (to answer them when the image finishes decoding) */
  readonly #sizeAsked = new Map<string, Set<number>>();
  /**
   * The CSS fonts the layout was measured with, each with the metrics of `FONT_PROBE` in it at that time (the advance and the ink
   * box: a metric-compatible fallback has the same advances, Courier New and Liberation Mono, but not the same ink, which the warp
   * places by). Every paint measures the
   * probe again first and asks the whole layout again when one changed: Safari applies a face added to `document.fonts` to canvas
   * text only at a later rendering update, with no event, so answers kept from before that update would lay out the text with the
   * fallback face's widths (the TS engine measures at every paint and never keeps them)
   */
  readonly #probes = new Map<string, string>();
  /** `MetaDecode`: the decoded compressed EMF+ bitmaps by `bitmapKey` (null = the browser could not decode it) and the decodes running */
  readonly #decoded = new Map<string, CanvasImageSource | null>();
  readonly #decoding = new Map<string, Promise<void>>();
  /** the read model, per slide (dropped by `refresh`) */
  #outlines = new Map<number, OutlineShape[]>();
  #assets = new Map<number, SlideAssets>();
  #links = new Map<string, LinkBoxWire[]>();
  #count: number;
  #slideW: number;
  #slideH: number;

  constructor(inst: Instance, deck: SlidesDeck) {
    this.#inst = inst;
    this.#deck = deck;
    const sz = deck.size();
    this.#count = sz.count;
    this.#slideW = sz.w;
    this.#slideH = sz.h;
    this.#view = inst.uo.newView(this.#gen);
    inst.handles += 2;
  }

  get count(): number { return this.#count; }
  get slideW(): number { return this.#slideW; }
  get slideH(): number { return this.#slideH; }
  get freed(): boolean { return this.#freed || this.#inst.dead; }
  /** The wasm deck pointer (the editor routing passes it to its own exports of the same instance). */
  get deckPtr(): number { return this.#live().ptr; }

  /** After an edit changed the package: the slide count and size are read again and the stages laid out again. */
  refresh(): void {
    const sz = call(this.#inst, () => this.#live().size());
    this.#count = sz.count;
    this.#slideW = sz.w;
    this.#slideH = sz.h;
    this.#dropReadModel();
    this.#clearStage();
  }

  /**
   * The viewer leaves out the hidden slides (`show="0"`, 0.9.4: navigation, count, thumbnails, accessible text, shows; every
   * slide hidden = all shown) or keeps them (the default; the editor). The slide indexes of every call follow.
   */
  setSkipHidden(on: boolean): void {
    const deck = this.#live();
    if (typeof (deck as { setSkipHidden?: unknown }).setSkipHidden !== 'function') return;
    call(this.#inst, () => deck.setSkipHidden(on));
    this.refresh();
  }

  #dropReadModel(): void {
    this.#outlines = new Map();
    this.#assets = new Map();
    this.#links = new Map();
  }

  // ── the read model (wave 4): what the viewer used to read from the TS model ──

  /** The accessible outline of slide `i` (cached per slide). */
  outline(i: number): OutlineShape[] {
    let o = this.#outlines.get(i);
    if (!o) { o = call(this.#inst, () => this.#live().outline(i)); this.#outlines.set(i, o); }
    return o;
  }

  /** The link boxes of slide `i` at `scale` px per EMU and origin `(ox, oy)` (cached for the last few views). */
  links(i: number, scale: number, ox: number, oy: number): LinkBoxWire[] {
    const k = `${i}:${scale}:${ox}:${oy}`;
    let l = this.#links.get(k);
    if (!l) {
      l = call(this.#inst, () => this.#live().links(i, scale, ox, oy));
      if (this.#links.size >= 64) this.#links = new Map();
      this.#links.set(k, l);
    }
    return l;
  }

  /** The pictures to decode and the media/GIF shapes of slide `i` (cached per slide). */
  assets(i: number): SlideAssets {
    let a = this.#assets.get(i);
    if (!a) { a = call(this.#inst, () => this.#live().assets(i)); this.#assets.set(i, a); }
    return a;
  }

  /** The media states of a playback stage: `src` a show at `at` = now or a timeline at `at` = t; null = nothing on that stage. */
  mediaStates(src: SlidesShowHandle | SlidesTimelineHandle, at: number, which: 0 | 1, clock: { latencyMs?: number; scale?: number } = {}): MediaStates | null {
    const raw = RAW.get(src);
    if (!raw) throw new Error('uo-wasm: not a handle of this document');
    return call(this.#inst, () => this.#live().mediaStates(raw, at, which, clock));
  }

  /** Compressed EMF+ bitmaps still decoding (the `MetaDecode` prepare phase): a paint that met them returned `PENDING`. */
  get preparing(): number { return this.#decoding.size; }
  /** Compressed EMF+ bitmaps decoded so far (`[decoded, failed]`). */
  get prepared(): [number, number] { let f = 0; for (const v of this.#decoded.values()) if (!v) f++; return [this.#decoded.size - f, f]; }

  /** The fonts embedded in the package. */
  fonts(): EmbeddedFontWire[] { return call(this.#inst, () => this.#live().fonts()); }
  /** The typefaces the slides, layouts and masters name literally. */
  typefaces(): string[] { return call(this.#inst, () => this.#live().typefaces()); }
  /** `<p:showPr>` of the presentation, or null. */
  showSettings(): ShowSettingsWire | null { return call(this.#inst, () => this.#live().showSettings()); }

  #live(): SlidesDeck {
    if (this.#freed) throw new Error('uo-wasm: the Slides document was freed');
    if (this.#inst.dead) throw new Error(STOPPED);
    return this.#deck;
  }

  notes(i: number): string { return call(this.#inst, () => this.#live().notes(i)); }
  /** gate SEC2 round 2: the parts whose damaged text (invalid UTF-8) is read with U+FFFD; [] for a sound file */
  replacedTextParts(): string[] { return call(this.#inst, () => this.#live().replacedTextParts()); }
  part(name: string): Uint8Array | null { return call(this.#inst, () => this.#live().part(name)); }

  /** The metrics of `FONT_PROBE` in `font` (1000 px, no kerning) on `ctx`: advance and ink box. */
  static #probeWidth(ctx: CanvasRenderingContext2D & { fontKerning?: string }, font: string): string {
    ctx.font = font;
    const prev = ctx.fontKerning;
    if (prev !== undefined) ctx.fontKerning = 'none';
    const m = ctx.measureText(FONT_PROBE);
    if (prev !== undefined) ctx.fontKerning = prev;
    return `${m.width} ${m.actualBoundingBoxLeft} ${m.actualBoundingBoxRight} ${m.actualBoundingBoxAscent} ${m.actualBoundingBoxDescent}`;
  }

  /**
   * Before a paint, on the context being painted (where the TS engine measures): a font the layout was measured with now measures
   * differently (its face reached canvas text), so the host's measuring context is dropped and the layout asked again.
   */
  #checkFonts(ctx: CanvasRenderingContext2D, host: SlidesPaintHost): void {
    if (!this.#probes.size || this.freed) return;
    const prevFont = ctx.font;
    let changed = false;
    for (const [font, w] of this.#probes) if (SlidesDocument.#probeWidth(ctx, font) !== w) { changed = true; break; }
    ctx.font = prevFont;
    if (changed) { host.fontsChanged?.(); this.fontsChanged(); }
  }

  /** A font loaded (or the font stack answers changed): every advance may change, the layout is asked again. */
  fontsChanged(): void {
    this.#probes.clear();
    if (this.freed) return;
    call(this.#inst, () => this.#live().setGeneration(++this.#fontGen));
    this.#clearStage();
  }

  /** The stages are laid out with the old answers: the next frame emits them again. */
  #clearStage(): void {
    if (this.freed) return;
    call(this.#inst, () => this.#view.clearStage());
    this.#stage = [null, null];
    this.#stageMarks = [undefined, undefined];
  }

  /** The image of `part` finished decoding: the layout that was given 0 x 0 for it learns its size. */
  imageReady(part: string, img: PaintImage): void {
    if (this.freed) return;
    const ids = this.#sizeAsked.get(part);
    if (!ids) return;
    const w = imgW(img), h = imgH(img);
    call(this.#inst, () => { for (const id of ids) this.#live().setImageSize(id, w, h); });
    this.#sizeAsked.delete(part);
    this.#clearStage();
  }

  /** Starts a new generation of the list stream (the caches overflowed, or a decode failed and the stream is unusable). */
  #rotate(): void {
    this.#view.free();
    this.#view = this.#inst.uo.newView(++this.#gen);
    this.#tables = newTables();
    this.#stage = [null, null];
    this.#stageMarks = [undefined, undefined];
    this.#slotTables = newSlotTables();
    this.#painter?.clear();
  }

  /** Starts decoding a compressed EMF+ bitmap (once per key); `host.prepared` is told when it is done. */
  #decode(key: string, data: Uint8Array, host: SlidesPaintHost): void {
    if (this.#decoding.has(key)) return;
    const g = globalThis as { createImageBitmap?: (b: Blob) => Promise<ImageBitmap> };
    const job = (async () => {
      let img: CanvasImageSource | null = null;
      if (typeof g.createImageBitmap === 'function' && typeof Blob === 'function') {
        try { img = await g.createImageBitmap(new Blob([data.slice()])); } catch { img = null; }
      }
      if (this.#freed) { (img as ImageBitmap | null)?.close?.(); return; }
      this.#decoded.set(key, img);
      this.#decoding.delete(key);
      host.prepared?.();
    })();
    this.#decoding.set(key, job);
  }

  /**
   * Starts decoding the compressed EMF+ bitmaps of the metafile picture in `part` (the TS `warmImage` → `prepareSpecialImage`,
   * run when the viewer opens the deck): a later paint finds them decoded instead of returning `PENDING`. A part that is no
   * EMF+ picture has none.
   */
  prepareSpecial(part: string, host: SlidesPaintHost): void {
    if (this.freed) return;
    const blobs = call(this.#inst, () => this.#live().metaBitmaps(part));
    for (const b of blobs) {
      const k = bitmapKey(b);
      if (!this.#decoded.has(k)) this.#decode(k, b, host);
    }
  }

  /** The answers to a request list, or null when a picture still decodes (the paint returns `PENDING`). */
  #answers(reqs: MeasureRequest[], host: SlidesPaintHost): Float64Array | null {
    let pending = false;
    const ctx = host.measureCtx as CanvasRenderingContext2D & { fontKerning?: string; letterSpacing?: string };
    const kern = ctx.fontKerning !== undefined;
    const fb = host.fallbackFamilies ? (l: string, sl: readonly string[]) => host.fallbackFamilies!(l, sl) : undefined;
    const stack = (f: { family: string; bold: boolean; italic: boolean }): string => fontStackWithFallback((x, y, z) => host.fontStack(x, y, z), f.family, f.bold, f.italic, fb);
    const font = (f: { family: string; bold: boolean; italic: boolean }, px: number): string => `${f.italic ? 'italic ' : ''}${f.bold ? '700 ' : '400 '}${px}px ${stack(f)}`;
    const out: number[] = [];
    for (const r of reqs) {
      if (r.kind === 'charAt1000') {
        ctx.font = font(r.face, 1000);
        const prev = ctx.fontKerning;
        if (kern) ctx.fontKerning = 'none';
        out.push(ctx.measureText(r.ch).width);
        if (kern) ctx.fontKerning = prev;
      } else if (r.kind === 'kernAt1000') {
        ctx.font = font(r.face, 1000);
        const prev = ctx.fontKerning;
        if (kern) ctx.fontKerning = 'none';
        const w0 = ctx.measureText(r.text).width;
        if (kern) ctx.fontKerning = 'normal';
        const w1 = ctx.measureText(r.text).width;
        if (kern) ctx.fontKerning = prev;
        out.push(w0, w1);
      } else if (r.kind === 'width' || r.kind === 'metrics') {
        // a chart question before any font was set on its canvas (CH-5): the canvas default, whatever the size asked
        ctx.font = r.face.family === '' ? '10px sans-serif' : font(r.face, r.sizePx);
        const prevK = ctx.fontKerning, prevL = ctx.letterSpacing;
        if (kern && r.kerning !== 'current') ctx.fontKerning = r.kerning;
        if (prevL !== undefined) ctx.letterSpacing = `${r.letterSpacingPx}px`;
        const m = ctx.measureText(r.text);
        if (kern && r.kerning !== 'current') ctx.fontKerning = prevK;
        if (prevL !== undefined) ctx.letterSpacing = prevL;
        if (r.kind === 'width') out.push(m.width);
        else {
          const fa = (m as { fontBoundingBoxAscent?: number }).fontBoundingBoxAscent;
          const fd = (m as { fontBoundingBoxDescent?: number }).fontBoundingBoxDescent;
          out.push(m.width, m.actualBoundingBoxLeft, m.actualBoundingBoxRight, m.actualBoundingBoxAscent, m.actualBoundingBoxDescent, fa ?? NaN, fd ?? NaN);
        }
      } else if (r.kind === 'metaText') {
        // a metafile player's probe under a raw CSS font string: the width and the font bounding box
        ctx.font = r.font;
        const m = ctx.measureText(r.text);
        out.push(m.width, (m as { fontBoundingBoxAscent?: number }).fontBoundingBoxAscent ?? NaN, (m as { fontBoundingBoxDescent?: number }).fontBoundingBoxDescent ?? NaN);
      } else if (r.kind === 'metaDecode') {
        // a compressed EMF+ bitmap: the browser decodes asynchronously (the prepare phase); the answer is its size, or NaN when it
        // cannot be decoded; while it decodes the paint waits (the TS `prepareSpecialImage` before `rasterizeSpecialImage`)
        if (this.#decoded.has(r.key)) {
          const img = this.#decoded.get(r.key);
          if (img) out.push(imgW(img as PaintImage), imgH(img as PaintImage));
          else out.push(NaN, NaN);
        } else {
          this.#decode(r.key, r.data, host);
          pending = true;
          out.push(NaN, NaN);
        }
      } else if (r.kind === 'symbolFace') {
        out.push(symbolFaceAnswer(ctx, (f) => host.fontStack(f, false, false), r.family));
      } else if (r.kind === 'fontAvailable') {
        ctx.font = `40px ${r.family}`;
        const a = ctx.measureText('mmmmmmmmmmlli').width;
        ctx.font = '40px monospace';
        out.push(a !== ctx.measureText('mmmmmmmmmmlli').width ? 1 : 0);
      } else {
        // an image size: the decoded picture's, or 0 x 0 while it decodes (`imageReady` tells the layout later)
        const img = host.image(r.part);
        if (img) out.push(imgW(img), imgH(img));
        else {
          out.push(0, 0);
          let s = this.#sizeAsked.get(r.part);
          if (!s) this.#sizeAsked.set(r.part, s = new Set());
          s.add(r.media);
        }
      }
    }
    // the fonts these answers came from, with their probe width now (see `#probes`)
    for (const r of reqs) {
      if ((r.kind === 'charAt1000' || r.kind === 'kernAt1000' || r.kind === 'width' || r.kind === 'metrics') && r.face.family !== '') {
        const f = font(r.face, 1000);
        if (!this.#probes.has(f)) this.#probes.set(f, SlidesDocument.#probeWidth(ctx, f));
      }
    }
    return pending ? null : Float64Array.from(out);
  }

  #painterFor(host: SlidesPaintHost): SlidesPainter {
    if (!this.#painter || this.#host !== host) {
      const tables = (): Tables => this.#tables;
      const env: SlidesEnv = {
        fontStack: (f, b, i) => fontStackWithFallback(
          (x, y, z) => host.fontStack(x, y, z), f, b, i, host.fallbackFamilies ? (l, sl) => host.fallbackFamilies!(l, sl) : undefined),
        media: (index) => {
          const m = tables().media[index];
          return m ? host.image(m.part) : null;
        },
        bitmap: (index) => {
          const b = tables().bitmaps[index];
          return b ? this.#view.bitmap(b.data) : null;
        },
        // B5b: a metafile, PICT or TIFF picture is a recipe the painter replays (meta-player.ts), not RGBA
        recipe: (index) => {
          const b = tables().bitmaps[index];
          return b && this.#view.isRecipe(b.data) ? this.#view.bitmap(b.data) : null;
        },
        decodeBlob: (data) => this.#decoded.get(bitmapKey(data)) ?? null,
        mediaFrame: (shape) => this.#mediaFrame?.(shape),
        // the bevel light tables and the pattern rows of uo-drawingml, from the module (P5: no drawingml engine module in the
        // viewer's Rust path); a host may still inject its own
        light: wasmLight(this.#inst.uo),
        patternRows: patternRowsOf(this.#inst.uo),
        ...host.extra,
      };
      this.#host = host;
      this.#painter = new SlidesPainter(env);
    }
    return this.#painter;
  }

  /**
   * Paints slide `index` into `ctx` at `scale` px per EMU, origin `(ox, oy)` px: emit (the measure loop), decode, interpret. The
   * context's transform is the caller's (the TS `paintSlideTo` is called under the same transform).
   */
  paint(ctx: CanvasRenderingContext2D, index: number, scale: number, ox: number, oy: number, host: SlidesPaintHost, o: SlidePaintOptions = {}): SlidePaintResult {
    const deck = this.#live();
    this.#caps(deck, host);
    this.#checkFonts(ctx, host);
    const painter = this.#painterFor(host);
    const max = this.#inst.uo.maxRounds;
    for (let round = 1; round <= max + 1; round++) {
      const sup = o.suppressText;
      const r = call(this.#inst, () => (sup !== undefined && sup >= 0
        ? deck.emitSuppress(this.#view, index, scale, ox, oy, sup)
        : deck.emit(this.#view, index, scale, ox, oy)));
      if (r.status === 12 && 'requests' in r) {
        if (round > max) return { status: 12, charts: 0, rounds: round };
        const nums = this.#answers(r.requests, host);
        if (!nums) return { status: PENDING, charts: 0, rounds: round };
        call(this.#inst, () => deck.answer(nums));
        continue;
      }
      if (r.status !== 0 || !('message' in r)) return { status: r.status, charts: 0, rounds: round };
      let list: SlidesList;
      try {
        list = decodeSlidesList(r.message, this.#tables);
      } catch (e) {
        // the encoder advanced its marks but the decoder did not: the stream is unusable, start a new generation
        this.#rotate();
        throw e;
      }
      // charts are painted by the list since C-6 (`uo-charts`), so the frames list is empty; an older module that still reports
      // frames, with `skipCharts`, leaves the slide to the caller's TS painter (the list is decoded all the same: the stream of tables stays in step)
      const left = o.skipCharts === true && r.charts.length > 0;
      const marks = !left && o.linkAreas ? this.#linkMarks(deck, -1) : null;
      if (!left) painter.paint(ctx, list, this.#tables, undefined, undefined, marks && o.linkAreas ? { marks, out: o.linkAreas } : undefined);
      if (r.newGeneration) this.#rotate();
      return { status: left ? CHARTS_LEFT : 0, charts: r.charts.length, rounds: round };
    }
    return { status: 12, charts: 0, rounds: max + 1 };
  }

  /** The link marks of the view's last still list (`which` -1) or of stage `which`; null when there are none (an older module). */
  #linkMarks(deck: SlidesDeck, which: -1 | 0 | 1): LinkMarksWire | null {
    if (typeof (deck as { linkMarks?: unknown }).linkMarks !== 'function') return null;
    try { return call(this.#inst, () => deck.linkMarks(this.#view, which)); } catch (e) { if (e instanceof SlidesError) return null; throw e; }
  }

  /** The canvas capabilities change the layout (the TS tests each at every site): the table keeps them (set once). */
  #caps(deck: SlidesDeck, host: SlidesPaintHost): void {
    if (this.#capsDone) return;
    const m = host.measureCtx;
    call(this.#inst, () => deck.setCaps({
      fontKerning: 'fontKerning' in m,
      letterSpacing: 'letterSpacing' in m,
      segmenter: typeof (Intl as { Segmenter?: unknown }).Segmenter === 'function',
      fontBoundingBox: typeof TextMetrics !== 'undefined' && 'fontBoundingBoxAscent' in TextMetrics.prototype,
    }));
    this.#capsDone = true;
  }

  /**
   * B4b: paints a playback frame — `src` a show handle at clock `at` (= now) or a timeline handle at `at` (= t); `which` 0 = the
   * slide on stage, 1 = the origin of the running transition (frozen at its animation time). The stage's list (with slots) is
   * emitted when the slide, the viewport or the hooks' structure changes; every frame evaluates the slots in Rust and the
   * painter applies the values (and paints the shapes the frame re-emitted).
   */
  paintStage(ctx: CanvasRenderingContext2D, src: SlidesShowHandle | SlidesTimelineHandle, at: number, which: 0 | 1, scale: number, ox: number, oy: number,
    host: SlidesPaintHost, o: StagePaintOptions = {}): SlidePaintResult {
    const deck = this.#live();
    const raw = RAW.get(src);
    if (!raw) throw new Error('uo-wasm: not a handle of this document');
    this.#caps(deck, host);
    if (which === 0) this.#checkFonts(ctx, host);
    const painter = this.#painterFor(host);
    const max = this.#inst.uo.maxRounds;
    for (let round = 1; round <= max + 1; round++) {
      const r = call(this.#inst, () => deck.stage(this.#view, raw, at, which, scale, ox, oy, o.media === true, o.clock ?? {}));
      if (r.status === 12 && 'requests' in r) {
        if (round > max) return { status: 12, charts: 0, rounds: round };
        const nums = this.#answers(r.requests, host);
        if (!nums) return { status: PENDING, charts: 0, rounds: round };
        call(this.#inst, () => deck.answer(nums));
        continue;
      }
      if (r.status !== 0 || !('animMs' in r)) return { status: r.status, charts: 0, rounds: round };
      if (r.empty) {
        this.#stage[which] = null;
        this.#stageMarks[which] = undefined;
        return { status: 0, charts: 0, rounds: round, empty: true, animMs: r.animMs };
      }
      const replacements = new Map<number, SlotReplacement>();
      let frame;
      try {
        if (r.list) this.#stage[which] = decodeSlidesList(r.list, this.#tables);
        frame = decodeSlotFrame(r.frame, this.#slotTables);
        for (const rep of frame.replacements) replacements.set(rep.shape, { list: decodeSlidesList(rep.list, this.#tables), values: rep.values });
      } catch (e) {
        // the encoder advanced its marks but the decoder did not: the stream is unusable, start a new generation
        this.#rotate();
        throw e;
      }
      const list = this.#stage[which];
      if (!list) return { status: 10, charts: 0, rounds: round };
      if (r.list) this.#stageMarks[which] = undefined;
      let marks: LinkMarksWire | null = null;
      if (o.linkAreas) {
        if (this.#stageMarks[which] === undefined) this.#stageMarks[which] = this.#linkMarks(deck, which);
        marks = this.#stageMarks[which] ?? null;
      }
      this.#mediaFrame = o.mediaFrame;
      try {
        painter.paint(ctx, list, this.#tables, frame, replacements, marks && o.linkAreas ? { marks, out: o.linkAreas } : undefined);
      } finally {
        this.#mediaFrame = undefined;
      }
      if (r.newGeneration) this.#rotate();
      return { status: 0, charts: 0, rounds: round, animMs: r.animMs, replaced: replacements.size };
    }
    return { status: 12, charts: 0, rounds: max + 1 };
  }

  /** Drops what a long session accumulated (the deck's caches, the painter's canvases). */

  clearCaches(): void {
    if (this.freed) return;
    call(this.#inst, () => this.#live().clearCaches());
    this.#painter?.clear();
  }

  /** A click slide show over the deck (`from` -1 = the first visible slide). */
  newShow(o?: Parameters<SlidesDeck['newShow']>[0]): SlidesShowHandle {
    const s = call(this.#inst, () => this.#live().newShow(o));
    this.#inst.handles++;
    return new SlidesShowHandle(this.#inst, s);
  }

  newTimeline(o?: Parameters<SlidesDeck['newTimeline']>[0]): SlidesTimelineHandle {
    const t = call(this.#inst, () => this.#live().newTimeline(o));
    this.#inst.handles++;
    return new SlidesTimelineHandle(this.#inst, t);
  }

  /** Sizes of the painter's caches (the memory tests). */
  cacheSizes(): { derived: number; bitmaps: number } { return this.#painter?.cacheSizes() ?? { derived: 0, bitmaps: 0 }; }

  /** The generation of the list stream (it grows when the caches overflow). */
  get generation(): number { return this.#gen; }

  free(): void {
    if (this.#freed) return;
    this.#freed = true;
    this.#painter?.clear();
    for (const img of this.#decoded.values()) (img as ImageBitmap | null)?.close?.();
    this.#decoded.clear();
    this.#dropReadModel();
    if (!this.#inst.dead) {
      this.#view.free();
      this.#deck.free();
      this.#inst.handles = Math.max(0, this.#inst.handles - 2);
    }
  }
}

export class SlidesShowHandle {
  readonly #inst: Instance;
  readonly #s: SlidesShow;
  #freed = false;
  constructor(inst: Instance, s: SlidesShow) { this.#inst = inst; this.#s = s; RAW.set(this, s); }
  next(now: number, mouse = false): ShowAction { return call(this.#inst, () => this.#s.next(now, mouse)); }
  prev(now: number): ShowAction { return call(this.#inst, () => this.#s.prev(now)); }
  goTo(i: number, now: number): ShowAction { return call(this.#inst, () => this.#s.goTo(i, now)); }
  first(now: number): ShowAction { return call(this.#inst, () => this.#s.first(now)); }
  last(now: number): ShowAction { return call(this.#inst, () => this.#s.last(now)); }
  update(now: number): ShowAction { return call(this.#inst, () => this.#s.update(now)); }
  dueAt(): number { return call(this.#inst, () => this.#s.dueAt()); }
  wakeAt(now: number): number { return call(this.#inst, () => this.#s.wakeAt(now)); }
  frame(now: number): ShowFrame { return call(this.#inst, () => this.#s.frame(now)); }
  free(): void {
    if (this.#freed) return;
    this.#freed = true;
    if (!this.#inst.dead) { this.#s.free(); this.#inst.handles = Math.max(0, this.#inst.handles - 1); }
  }
}

export class SlidesTimelineHandle {
  readonly #inst: Instance;
  readonly #t: SlidesTimeline;
  #freed = false;
  constructor(inst: Instance, t: SlidesTimeline) { this.#inst = inst; this.#t = t; RAW.set(this, t); }
  info(): ReturnType<SlidesTimeline['info']> { return call(this.#inst, () => this.#t.info()); }
  stateAt(t: number): ReturnType<SlidesTimeline['stateAt']> { return call(this.#inst, () => this.#t.stateAt(t)); }
  free(): void {
    if (this.#freed) return;
    this.#freed = true;
    if (!this.#inst.dead) { this.#t.free(); this.#inst.handles = Math.max(0, this.#inst.handles - 1); }
  }
}
