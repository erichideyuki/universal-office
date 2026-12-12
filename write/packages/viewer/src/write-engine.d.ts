// The surface of the Rust engine's JS side (core/crates/uo-wasm/js/viewer.ts) that the viewer's `rust-engine.ts` uses, declared
// here so the viewer's own `tsc` build (rootDir `src`) does not compile the core. The real module is reached through the
// alias `@universal-office/write-engine` (vitest.config.ts, `build:demo`, tools/build-pkg.mjs `ENGINE`).
// `core/crates/uo-wasm/js/viewer.check.ts` assigns the real module to this declaration: drift fails the core's tsc line.
declare module '@universal-office/write-engine' {
  export type Variant = 'regular' | 'bold' | 'italic' | 'boldItalic';
  export type FontSource = 'host' | 'localAccess' | 'bundled' | 'page' | 'installed' | 'substitute' | 'default';

  /** The `WriteError` of the engine (code 10 = cancelled). */
  export class WriteError extends Error {
    readonly code: number;
    readonly stage: '' | 'read' | 'layout' | 'pdf';
    readonly max: number;
    readonly detail: string;
  }

  export interface HostFaceInput { variant?: Variant; bytes: Uint8Array; ttcIndex?: number }

  export interface LayoutOptions {
    /** gate W5: an editor session's revision view for this layout (the PDF worker of an edited document): the mode, the "Show Markup" filters and the author order its tracked-change colours come from */
    revisionView?: { mode: 'final' | 'simple' | 'all' | 'original'; insDel?: boolean; formatting?: boolean; authors?: string[] | null; order?: string[] };
    now?: Date | number;
    tzOffsetMin?: number;
    hyphenation?: 'on' | 'off' | 'force';
    hyphenationLanguages?: string[];
    view?: 'print' | 'web' | 'draft';
    webWidthTw?: number;
    revisions?: 'final' | 'simple' | 'all' | 'original';
    lang?: string;
    maxPages?: number;
    generation?: number;
    cancelCheck?: () => boolean;
  }

  export interface LoadWriteOptions {
    engine?: 'auto' | 'wasm' | 'js';
    wasm?: Uint8Array | ArrayBuffer | string | URL | Response | Promise<Uint8Array | ArrayBuffer | Response>;
    /** the wasm2js build: its module URL */
    js?: string | URL;
  }

  /** The items the viewer reads (`webPageHeight`); the others are only painted. */
  export type ViewerItem =
    | { t: 'rect' | 'image' | 'shape'; y: number; h: number }
    | { t: 'line'; y1: number; y2: number }
    | { t: 'glyphs'; y: number }
    | { t: 'path' | 'clip' | 'xform' };

  export interface ViewerLine {
    ref: string;
    start: number;
    end: number;
    x: number;
    y: number;
    height: number;
    width: number;
    para?: number;
    chars?: { o: number; x: number; w: number }[];
  }

  export interface ViewerPage {
    index: number;
    widthTw: number;
    heightTw: number;
    background?: string;
    items: ViewerItem[];
    lines: ViewerLine[];
    paras: { text: string; level?: number }[];
  }

  export interface Face {
    family: string;
    bold?: boolean;
    italic?: boolean;
    synthBold?: boolean;
    synthItalic?: boolean;
    hasBytes?: boolean;
  }

  export interface ImageEntry { ext: string; byteLength: number; hasSvg?: boolean; widthTwips: number; heightTwips: number }

  export interface PaintEnv {
    fontOf(face: Face): { family: string; weight: 400 | 700; italic: boolean };
    image(id: number): CanvasImageSource | null;
    color(hex: string): string;
  }

  export interface RunBox { page: number; x: number; y: number; w: number; h: number; baseline: number; value: string }

  /** wave B (W2): a link of the document (docx-core `DocumentLink`, read by the engine) */
  export interface DocumentLink { address?: string; anchor?: string; text: string }

  /** wave B (W2): a plugin inline (docx-core `CustomInline`, read by the engine) */
  export interface CustomInlineValue { type: string; data: unknown; fallbackText: string }

  /** wave B (W2): a plugin inline's box (twips) with what its renderer reads (the TS `paintCustomInlines`) */
  export interface InlineBox {
    page: number; x: number; y: number; w: number; h: number; baseline: number;
    value: CustomInlineValue;
    /** the run's properties (the renderer's `props`) */
    props: Record<string, unknown>;
    /** the glyph run's face (`run0.face`), null without a glyph run over the box; `faceIndex` its index (-1) */
    face: Face | null;
    faceIndex: number;
    sizePt: number;
    color: string;
  }

  /** wave B (W1): the `.doc` converter module (bytes, URL, Response or a promise of one) */
  export type DocSource = Uint8Array | ArrayBuffer | string | URL | Response | Promise<Uint8Array | ArrayBuffer | Response>;

  /** wave B (W1): a refused `.doc` conversion (status 3 not a `.doc`, 4 password-protected, 7 a limit) */
  export class DocError extends Error {
    constructor(status: number, what: string, detail?: string);
    readonly status: number;
    readonly detail: string;
  }

  export interface Annotations {
    comments: { id: number; author?: string; text: string; rects: { page: number; x: number; y: number; w: number; h: number }[] }[];
    headings: { level: number; text: string; page: number; y: number }[];
  }

  export interface Navigation {
    links: ({ page: number; x: number; y: number; w: number; h: number } & ({ uri: string } | { dest: { page: number; top: number } }))[];
    outline: { title: string; level: number; page: number; top: number }[];
  }

  /** The write binding's layout handle (js/write.mjs `WriteLayout`): what the editor's session reads besides the decoded pages. */
  export interface EngineLayout {
    readonly ptr: number;
    /** wave 6 (L): a stale editor shell layout (its pages went back to the engine) */
    stale?: boolean;
    /** wave 6 (L): per face and image, whether its bytes are the previous shell layout's of the same index */
    shared?: { faces: boolean[]; images: boolean[] } | null;
    readonly pageCount: number;
    pageInfo(i: number): { w: number; h: number; section: number; number: number; hfItems?: number };
    free(): void;
  }

  /** The write binding's environment handle (js/write.mjs `WriteEnv`). */
  export interface EngineEnv {
    readonly ptr: number;
  }

  export interface ViewerEnv {
    /** the binding's environment (the editor's session lays out with it) */
    readonly inner: EngineEnv;
    readonly freed: boolean;
    pushAsset(family: string, variant: Variant, bytes: Uint8Array, advancesJson?: string): void;
    pushFamily(family: string, o?: { source?: FontSource; embeddable?: boolean; faces?: HostFaceInput[] }): void;
    takeMissing(): { family: string; variants: Variant[] }[];
    registerHyphenation(patternText: string): void;
    /** the CJK slice table (`cjk-slices.bin`): the layouts then ask for `"<Family>#<slice id>"` families */
    setCjkSlices(bytes: Uint8Array): void;
    clearFonts(): void;
    free(): void;
  }

  /** wave 6 (L, D-L4): a decoded page kept for `DecodedLayout.bandSince` (opaque) */
  export interface BandSnap {
    readonly serial: number;
  }

  export interface DecodedLayout {
    readonly engine: 'rust';
    /** the binding's layout handle (the editor's caret, hit and selection exports read it) */
    readonly inner: EngineLayout;
    readonly pages: ViewerPage[];
    readonly tables: { faces: Face[]; images: ImageEntry[] };
    readonly freed: boolean;
    paintBackground(ctx: CanvasRenderingContext2D, i: number, env: PaintEnv, opts: { devicePxTw: number; screen: boolean; paper: string }): void;
    paintItems(ctx: CanvasRenderingContext2D, i: number, env: PaintEnv, opts?: { from?: number; to?: number; alpha?: number }): void;
    /** wave 6 (L, D-L4): page `i` as decoded so far (null when not decoded; never decodes), for the next layout's `bandSince` */
    bandSnap(i: number, hf: number): BandSnap | null;
    /** wave 6 (L, D-L4): the band (twips) of page `i` that paints differently from `prev`: 'same', the band, or null (unknown) */
    bandSince(i: number, prev: BandSnap, hf: number, slackTw?: number): { y0: number; y1: number } | 'same' | null;
    faceIndex(face: Face): number;
    faceKey(i: number): string | null;
    dropFaceBytes(i: number): void;
    faceBytes(i: number): Uint8Array | null;
    /** wave 6 (L): image `i`'s bytes are the previous editor layout's image `i` */
    sharedImage(i: number): boolean;
    /** wave 7 (A2): the painter's picture caches of the images shared with `prev` carried over (the TS keeps them on the image) */
    inheritPaint(prev: DecodedLayout): void;
    imageBytes(i: number): Uint8Array | null;
    imageSvg(i: number): Uint8Array | null;
    /** wave 7 (F2): image `i` decoded by the engine (PNG, GIF, BMP, TIFF; RGBA8), or null: the editor's fallback decode */
    imageRgba(i: number): { width: number; height: number; data: Uint8Array } | null;
    annotations(): Annotations;
    runBoxes(kind: 'links' | 'inlines'): RunBox[];
    navigation(): Navigation;
    blockLine(block: number): { page: number; y: number } | null;
    /** wave B (W2): the plugin inlines' boxes with their values and the face/size/colour of the glyph run over them */
    inlineBoxes(): InlineBox[];
    /** wave B (W2): a renderer's `measureText(text)` in face `faceIndex` (-1: none) at `sizePt`, twips */
    measureText(faceIndex: number, sizePt: number, text: string): number;
    /** wave B (W2): the text of each link box's run, in `runBoxes('links')` order */
    linkTexts(): string[];
    pdf(o?: { compress?: boolean; untrusted?: boolean }): Uint8Array;
    free(): void;
  }

  export interface ViewerDocument {
    readonly freed: boolean;
    hyphenationPatterns(env: ViewerEnv, langs?: string[]): string[];
    layout(env: ViewerEnv, opts?: LayoutOptions): DecodedLayout;
    /** wave B (W2): `documentLinks(full.blocks)` */
    links(): DocumentLink[];
    /** wave B (W2): `documentCustomInlines(full.blocks, type)` */
    customInlines(type?: string): CustomInlineValue[];
    /** wave B (W2): the body block a bookmark starts in (`full.bookmarks.get(name)`), or null */
    bookmarkBlock(name: string): number | null;
    /** gate SEC2 round 2: the parts whose damaged text (invalid UTF-8) was read with U+FFFD; [] for a sound file */
    replacedTextParts(): string[];
    free(): void;
  }

  export interface ViewerModule {
    readonly engine: 'wasm' | 'js';
    /** true once a `WebAssembly.RuntimeError` stopped this instance: every call refuses, `loadViewerModule` makes a fresh one */
    readonly dead: boolean;
    newEnv(o?: { page?: boolean }): ViewerEnv;
    open(docx: Uint8Array): ViewerDocument;
    patternText(id: string): Promise<string | null>;
    stats(): { buffer: number; live: number | null; handles: number; pageEnvs: number };
    // the editor switch (record "Milestone 2: the editor switch")
    /** the instance's exports (`bindSession` of js/session.mjs) */
    readonly exports: WebAssembly.Exports;
    /** the write binding of the instance (`bindSession`) */
    readonly binding: unknown;
    /** a layout made outside the viewer (a session's) adopted as a `DecodedLayout` (counts in `handles`) */
    adopt(inner: EngineLayout, prev?: DecodedLayout | null): DecodedLayout;
    /** marks the instance dead after a trap seen outside the viewer (the session's calls) */
    kill(): void;
    /** gate W3: keeps the instance from being released while no document is open (the editor) */
    pin(): void;
    /** gate W3: nothing open and no pin: the instance is dropped (its memory returned), the next load makes a fresh one; true if released */
    releaseIfIdle(): boolean;
    /** gate W5: the PDF in a Web Worker (or on this thread page by page), cancellable, with progress; rejects with `signal.reason` */
    pdf(src: PdfSource, o?: PdfProgressOptions): Promise<Uint8Array>;
  }

  /** Gate W5: the options every PDF entry point adds. */
  export interface PdfProgressOptions {
    signal?: AbortSignal | null;
    monitor?: ((monitor: EventTarget) => void) | null;
  }

  /** Gate W5: what `ViewerModule.pdf` writes. */
  export interface PdfSource {
    /** the .docx bytes, or what makes them (called after the entry checks) */
    docx: Uint8Array | (() => Uint8Array | Promise<Uint8Array>);
    env: ViewerEnv;
    layout?: LayoutOptions;
    pdf?: { compress?: boolean; untrusted?: boolean };
    /** the calling thread's layout when one exists already (not freed by the PDF) */
    laidOut?: () => DecodedLayout | null;
    /** false: no worker (the PDF is written from `laidOut` on this thread) */
    worker?: boolean;
  }

  /** Gate W5: a PDF written page by page on the calling thread. */
  export interface PdfSteps {
    readonly pages: number;
    readonly done: number;
    step(): number;
    finish(): { chunks: Uint8Array[]; length: number } | Uint8Array;
    free(): void;
  }

  /** Gate W5: the worker's source (`false`: every PDF on the calling thread; null: the default `uo-pdf-worker.js` next to the engine). */
  export function setPdfWorker(src: string | URL | false | null): void;
  /** Gate W5: the reason of an aborted signal (an `AbortError` when the engine has none) */
  export function abortReason(signal: AbortSignal): unknown;
  /** Gate W5: calls `monitor(target)` now and answers the reporter of its `progress` events */
  export function createMonitor(monitor?: ((m: EventTarget) => void) | null): (loaded: number, total: number) => void;
  /** Gate W5: runs page-by-page steps (or a worker request) with the abort and progress of `o` */
  export function runPdf(o: PdfProgressOptions | undefined, prepare: () => PdfPlan | Promise<PdfPlan>, worker?: string | URL | false | null): Promise<Uint8Array>;
  export interface PdfPlan {
    request: null;
    main(): PdfSteps;
    release?(): void;
  }

  export function loadViewerModule(src?: LoadWriteOptions): Promise<ViewerModule>;
  export function viewerModuleLoaded(): boolean;
  /** wave B (W1): `.doc` → `.docx` bytes with `uo-doc.wasm` (a fresh instance per conversion); throws `DocError` */
  export function convertDoc(bytes: Uint8Array, src: DocSource): Promise<Uint8Array>;
  /** wave B (W1): a Compound File signature (a `.doc` or another legacy Office file) */
  export function isCompoundFile(bytes: Uint8Array | null | undefined): boolean;
}
