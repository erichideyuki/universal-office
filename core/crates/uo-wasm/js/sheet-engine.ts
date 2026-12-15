// The JS side of `<universal-sheet engine="rust">` (read path, frontiers C4 and C4b; records core/docs/modules/uo-xlsx.md "C4 — as
// built", "C4b — as built" and "SH3/SH6 — as built"): the module loaders, the routing of a workbook to the module that can show its
// first frame (SH3), the `.xls` converter (SH6), the workbook handle (`SheetBook`) and the painter that replays a viewport message
// (Slides list stream with `SheetFont`/`GlyphRun` and the drawings' items) on the element's canvas.
//
// SH3 (decision of the maintainer, measured in the record): with automatic calculation Excel never shows a file's cached values, so
// no frame of a workbook whose open-recalc changes them is painted before the recalculation. `uo-sheet.wasm` (the viewer, no calc)
// opens the workbooks that need none; the others open in a module with the calc (`calcWasm`: the editor module
// `uo-sheet-editor.wasm` in the component, which is downloaded for editing anyway), whose open applies the recalculation. A cheap
// probe of `xl/workbook.xml` (`probeRecalc`) picks the module before either is downloaded; the viewer's exact plan
// (`needsCalc`) catches what the probe cannot see. `calcMode="manual"` is the plan `none`: the file's values, as Excel.
// Typed for the component by the ambient `sheet/packages/sheet/src/sheet-engine.d.ts` (alias `@universal-office/sheet-engine`).
// Erasable TypeScript only.
import { bindSheet, bindSheetXls, isCompoundFile, xlsReserveBytes, SheetError } from './sheet.mjs';
import { decodeSlidesList, newTables } from './gen/slides.ts';
import type { Tables } from './gen/slides.ts';
import { SlidesPainter, symbolFaceAnswer } from './paint-slides.ts';
import type { PaintImage } from './paint-slides.ts';
import { bindSheetExport, exportReserveBytes, localSerial, SheetExportError } from './sheet-export.mjs';

export { SheetError, isCompoundFile, SheetExportError, localSerial };

type Bytes = Uint8Array | ArrayBuffer | string | URL | Response | Promise<Uint8Array | ArrayBuffer | Response>;

/**
 * How a workbook that needs the recalculation reaches a module with the calc (record "SH3/SH6 — as built", the options measured):
 * `probe` (default, option c) reads `xl/workbook.xml` (and the head of the sheets) before any module and opens such a workbook only
 * in the calc module; `viewer-first` (option a) opens in the viewer and moves on its exact plan; `prefetch` (option a, speculative)
 * is `viewer-first` with the calc module fetched from the start; `calc-only` (option b) opens every workbook in the calc module.
 */
export type SheetRoute = 'probe' | 'viewer-first' | 'prefetch' | 'calc-only';

/** `wasm`: `uo-sheet.wasm`; `calcWasm`: a module with the calc (`uo-sheet-editor.wasm`, or a `sheet-calc` build); `xlsWasm`:
 * `uo-xls.wasm` (the `.xls` converter, loaded on the first `.xls`); `exportWasm`: `uo-sheet-export.wasm` (the exporters, loaded on the
 * first export); `route`: see `SheetRoute`. */
export interface LoadSheetOptions { wasm?: Bytes; calcWasm?: Bytes; xlsWasm?: Bytes; exportWasm?: Bytes; route?: SheetRoute }

/** What the host (the component) gives the painter and the measurement loop. */
export interface SheetHost {
  /** the CSS font stack of a cell family (`FontResolver.cssStack` with the Sheet fallbacks); `family` may be `name|altName` */
  fontStack(family: string, bold: boolean, italic: boolean): string;
  /** the CSS font stack of a shape's text (`shapeFontStack` of the TS element: the shape fallbacks); default `fontStack` */
  shapeFontStack?(family: string, bold: boolean, italic: boolean): string;
  /** a canvas 2D context to measure with (never the painting one) */
  measureContext(): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  /** the family whose GDI widths a font name takes: the name, or `arial` when the browser fell back to the default substitute (the
   * TS `cellFont`); default: the name */
  metricFamily?(name: string): string;
  /** something the frame needed arrived (a decoded picture): paint again */
  invalidate?(): void;
}

interface FontDesc { sizePt: number; zoom: number; ppem: number; bold: boolean; italic: boolean; name: string; alt: string | null; metric: string }

interface Face { family: string; bold: boolean; italic: boolean }
type Req =
  | { kind: 'charAt1000'; face: Face; ch: string }
  | { kind: 'kernAt1000'; face: Face; text: string }
  | { kind: 'width' | 'metrics'; face: Face; sizePx: number; kerning: string; letterSpacingPx: number; text: string }
  | { kind: 'fontAvailable'; family: string }
  | { kind: 'symbolFace'; family: string }
  | { kind: 'imageSize'; media: number; part: string }
  | { kind: 'metaText'; font: string; text: string }
  | { kind: 'metaDecode'; key: string; data: Uint8Array };

/** The face tag of the charts (uo-xlsx `CHART_FACE_TAG`): their stack is `paintChart`'s, not the shapes'. */
const CHART_TAG = '\u0001';

// ───────────────────────────── modules ─────────────────────────────

/** The compiled modules by URL (shared with `sheet-editor-engine.ts`: the editor module is the calc module of the component, one
 * download and one compilation serve both); the streaming compile when the server says `application/wasm`. */
const compiled = new Map<string, Promise<WebAssembly.Module>>();
/** The instances by URL (the editor session and the calc viewer of the same module share one instance and its memory). */
const instances = new Map<string, Promise<WebAssembly.Instance>>();

async function compileOf(src: Bytes, signal?: AbortSignal): Promise<WebAssembly.Module> {
  const s = await src;
  if (typeof s === 'string' || s instanceof URL || (typeof Response !== 'undefined' && s instanceof Response)) {
    const res = typeof s === 'string' || s instanceof URL ? await fetch(s, signal ? { signal } : {}) : s;
    if (!res.ok) throw new Error(`${res.url || 'wasm'}: HTTP ${res.status}`);
    const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim();
    if (typeof WebAssembly.compileStreaming === 'function' && type === 'application/wasm') return WebAssembly.compileStreaming(res);
    return WebAssembly.compile(await res.arrayBuffer());
  }
  return WebAssembly.compile(s as BufferSource);
}

const keyOf = (src: Bytes): string | null => (typeof src === 'string' ? src : src instanceof URL ? src.href : null);

/** The compiled module of `src` (cached by URL; a failure is forgotten so a later call retries). */
export function compileSheetWasm(src: Bytes, signal?: AbortSignal): Promise<WebAssembly.Module> {
  const key = keyOf(src);
  if (key === null) return compileOf(src);
  let p = compiled.get(key);
  if (!p) {
    const q = compileOf(src, signal);
    p = q;
    compiled.set(key, q);
    q.catch(() => { if (compiled.get(key) === q) compiled.delete(key); });
  }
  return p;
}

/** One instance of `src` per page (cached by URL): the viewer, the calc viewer and the editor bind to it. */
export function instantiateSheetWasm(src: Bytes, signal?: AbortSignal): Promise<WebAssembly.Instance> {
  const make = async (): Promise<WebAssembly.Instance> => WebAssembly.instantiate(await compileSheetWasm(src, signal), {});
  const key = keyOf(src);
  if (key === null) return make();
  let p = instances.get(key);
  if (!p) {
    const q = make();
    p = q;
    instances.set(key, q);
    q.catch(() => { if (instances.get(key) === q) instances.delete(key); });
  }
  return p;
}

type Uo = ReturnType<typeof bindSheet>;
let viewerSource: Bytes | undefined;
let calcSource: Bytes | undefined;
let xlsSource: Bytes | undefined;
let exportSource: Bytes | undefined;
let defaultRoute: SheetRoute = 'probe';
let viewer: Uo | null = null;
let viewerLoading: Promise<Uo> | null = null;
let calc: Uo | null = null;
let calcLoading: Promise<Uo> | null = null;

function remember(opts: LoadSheetOptions): void {
  if (opts.wasm !== undefined) viewerSource ??= opts.wasm;
  if (opts.calcWasm !== undefined) calcSource ??= opts.calcWasm;
  if (opts.xlsWasm !== undefined) xlsSource ??= opts.xlsWasm;
  if (opts.exportWasm !== undefined) exportSource ??= opts.exportWasm;
}

/** The viewer module (`uo-sheet.wasm`), instantiated once. */
function viewerModule(signal?: AbortSignal): Promise<Uo> {
  if (viewer) return Promise.resolve(viewer);
  if (viewerSource === undefined) return Promise.reject(new SheetError(14, 'viewer module', 'no wasm source'));
  viewerLoading ??= instantiateSheetWasm(viewerSource, signal).then((i) => (viewer = bindSheet(i.exports))).catch((e) => { viewerLoading = null; throw e; });
  return viewerLoading;
}

/** The module with the calc (`calcWasm`), instantiated once; rejects without a source or when it is not a calc build. */
function calcModule(): Promise<Uo> {
  if (calc) return Promise.resolve(calc);
  if (calcSource === undefined) return Promise.reject(new SheetError(14, 'calc module', 'no calc module configured'));
  calcLoading ??= instantiateSheetWasm(calcSource).then((i) => {
    const u = bindSheet(i.exports);
    if (!u.hasCalc()) throw new SheetError(14, 'calc module', 'the module has no calc (build it with sheet-calc or sheet-edit)');
    return (calc = u);
  }).catch((e) => { calcLoading = null; throw e; });
  return calcLoading;
}

/** Loads (once per page) the viewer module and remembers the other sources (the calc and `.xls` modules load on first need). */
export function loadSheetModule(opts: LoadSheetOptions): Promise<SheetModule> {
  remember(opts);
  // the page's default route (a call of `openSheetWorkbook` with its own `route` uses it once)
  if (opts.route !== undefined) defaultRoute = opts.route;
  if (viewer) return Promise.resolve(new SheetModule(viewer));
  return viewerModule().then((u) => new SheetModule(u));
}

/** The viewer module when it is already instantiated, else null. */
export function currentSheetModule(): SheetModule | null { return viewer ? new SheetModule(viewer) : null; }

export class SheetModule {
  #uo: Uo;
  constructor(uo: Uo) { this.#uo = uo; }
  /** Opens an `.xlsx` in THIS module as it is: in the viewer module a workbook that needs the recalculation shows the file's values
   * (the parity harnesses; the component opens through `openSheetWorkbook`). */
  open(bytes: Uint8Array): SheetBook { return new SheetBook(this.#uo, bytes); }
}

// ───────────────────────────── SH3: the probe ─────────────────────────────

/** What `probeRecalc` read: `calc` = open in the calc module; `viewer` = the viewer's exact plan decides; `unknown` = no answer. */
export type ProbeResult = 'calc' | 'viewer' | 'unknown';

/** The head of each sheet read for a formula (`<f>`): Excel and the other writers write the cells row by row. */
const SNIFF_BYTES = 256 << 10;

interface ZipEntry { name: string; method: number; csize: number; offset: number }

function zipEntries(b: Uint8Array): ZipEntry[] | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return null;
  const n = dv.getUint16(eocd + 10, true);
  let at = dv.getUint32(eocd + 16, true);
  if (n === 0xffff || at === 0xffffffff) return null; // zip64: the viewer's plan decides
  const out: ZipEntry[] = [];
  const dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    if (at + 46 > b.length || dv.getUint32(at, true) !== 0x02014b50) return null;
    const method = dv.getUint16(at + 10, true), csize = dv.getUint32(at + 20, true);
    const nl = dv.getUint16(at + 28, true), xl = dv.getUint16(at + 30, true), cl = dv.getUint16(at + 32, true);
    const offset = dv.getUint32(at + 42, true);
    out.push({ name: dec.decode(b.subarray(at + 46, at + 46 + nl)), method, csize, offset });
    at += 46 + nl + xl + cl;
  }
  return out;
}

function concat(parts: Uint8Array[], max: number): Uint8Array {
  const n = Math.min(max, parts.reduce((s, p) => s + p.length, 0));
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    if (o >= n) break;
    out.set(p.subarray(0, n - o), o);
    o += p.length;
  }
  return out;
}

/** The first `max` bytes of an entry (stored or deflated); null when they cannot be read here. */
async function entryHead(b: Uint8Array, e: ZipEntry, max: number): Promise<Uint8Array | null> {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (e.offset + 30 > b.length || dv.getUint32(e.offset, true) !== 0x04034b50) return null;
  const start = e.offset + 30 + dv.getUint16(e.offset + 26, true) + dv.getUint16(e.offset + 28, true);
  const data = b.subarray(start, Math.min(b.length, start + e.csize));
  if (e.method === 0) return data.subarray(0, max);
  if (e.method !== 8 || typeof DecompressionStream !== 'function') return null;
  const reader = new Blob([data as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  try {
    while (got < max) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      parts.push(value);
      got += value.length;
    }
  } catch {
    if (!got) return null;
  } finally {
    reader.cancel().catch(() => {});
  }
  return concat(parts, max);
}

const decoder = new TextDecoder();
const tagRe = (name: string): RegExp => new RegExp(`<(?:[A-Za-z_][\\w.-]*:)?${name}\\b[^>]*>`);
const attrOf = (tag: string | null, a: string): string | null => {
  const m = tag?.match(new RegExp(`\\s${a}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`));
  return m ? (m[1] ?? m[2] ?? null) : null;
};
const FORMULA = /<(?:[A-Za-z_][\w.-]*:)?f[\s>/]/;

/**
 * Decides, before any module is downloaded, whether a workbook surely needs the calc: the flags of `<calcPr>`/`<fileVersion>` in
 * `xl/workbook.xml` give the full recalculation of `shouldRecalcOnOpen` (manual → none; `fullCalcOnLoad`, `forceFullCalc`, not
 * saved by Excel, no or an old `calcId` → full), and a formula in the head of a sheet says it changes something. Everything else is
 * `viewer` (Excel's current files: the partial plan needs the cells, which the viewer reads) or `unknown` (no
 * `DecompressionStream`, Safari before 16.4; a zip64 or unusual package): the viewer's exact plan decides then.
 */
export async function probeRecalc(bytes: Uint8Array): Promise<ProbeResult> {
  try {
    const entries = zipEntries(bytes);
    const wb = entries?.find((e) => e.name.toLowerCase() === 'xl/workbook.xml');
    if (!entries || !wb) return 'unknown';
    const head = await entryHead(bytes, wb, 1 << 20);
    if (!head) return 'unknown';
    const xml = decoder.decode(head);
    const cp = xml.match(tagRe('calcPr'))?.[0] ?? null;
    if (attrOf(cp, 'calcMode') === 'manual') return 'viewer';
    const on = (v: string | null): boolean => v === '1' || v === 'true';
    const id = Number(attrOf(cp, 'calcId') ?? NaN);
    const appName = attrOf(xml.match(tagRe('fileVersion'))?.[0] ?? null, 'appName');
    const full = cp === null || on(attrOf(cp, 'fullCalcOnLoad')) || on(attrOf(cp, 'forceFullCalc')) || appName !== 'xl' || !(id >= 191028);
    if (!full) return 'viewer';
    for (const e of entries) {
      if (!/^xl\/worksheets\/[^/]+\.xml$/i.test(e.name)) continue;
      const h = await entryHead(bytes, e, SNIFF_BYTES);
      if (!h) return 'unknown';
      if (FORMULA.test(decoder.decode(h))) return 'calc';
    }
    return 'viewer';
  } catch {
    return 'unknown';
  }
}

// ───────────────────────────── SH6: `.xls` ─────────────────────────────

type XlsConverter = ReturnType<typeof bindSheetXls>;
let xlsCompiled: Promise<WebAssembly.Module> | null = null;

/**
 * `.xls` → `.xlsx` bytes with the converter module (`uo-xls.wasm`, compiled once): each conversion runs in a FRESH instance that is
 * dropped afterwards, so the heap of a large conversion (several times the input) is not kept by the page. A trap retries on a fresh
 * instance with a larger reserve, twice (iOS 15.4, as the `.ppt` converter). Throws `SheetError` (3 not a workbook, 4
 * password-protected, 7 a bound, 14 no converter configured).
 */
export async function convertXls(bytes: Uint8Array, opts: LoadSheetOptions = {}): Promise<Uint8Array> {
  remember(opts);
  if (xlsSource === undefined) throw new SheetError(14, 'xls', 'no .xls converter module configured');
  const src = xlsSource;
  xlsCompiled ??= compileSheetWasm(src).catch((e) => { xlsCompiled = null; throw e; });
  const module = await xlsCompiled;
  let scale = 1;
  for (let attempt = 0; ; attempt++) {
    const conv: XlsConverter = bindSheetXls((await WebAssembly.instantiate(module, {})).exports);
    try {
      return conv.convert(bytes, { reserveScale: scale });
    } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError) || attempt >= 2) throw e;
      scale = Math.max(scale * 4, (2 * conv.memoryBytes()) / xlsReserveBytes(bytes.length));
    }
  }
}

// ───────────────────────────── the exporters ─────────────────────────────

/** A TrueType font of the PDF (`PdfFontSource` of the TS exporters). */
export interface SheetPdfFont { bytes: Uint8Array; bold?: boolean; italic?: boolean; name?: string }

/** The options of an export: those of the TS exporters and of the C ABI's print (record uo-bindings.md "Sheet export in the browser"). */
export interface SheetExportOptions {
  /** an index into the workbook's sheets or a name; absent = the format's default (CSV/TSV the active sheet, the others the visible ones) */
  sheet?: number | string;
  /** the display locale (`FormatLocale` of the TS); absent = pt-BR */
  locale?: unknown;
  delimiter?: string;
  fullDocument?: boolean;
  /** PDF: the TrueType faces (required) */
  fonts?: SheetPdfFont[];
  /**
   * PDF: asked after a run with the families its script fallback wanted and lacked (the open script substitutes among them:
   * `@universal-office/font-resolver` `PdfScriptFonts.more`); what it returns is added (`cjkSlices`: the slice table) and the PDF runs
   * again, at most 3 more times. null: the PDF as it is.
   */
  moreFonts?: (wanted: { family: string; bold: boolean }[]) => Promise<{ fonts: SheetPdfFont[]; cjkSlices?: Uint8Array } | null>;
  /** PDF: `excel` (Excel's print layout, the default) or `converter` (the TS converter's A4 grid) */
  pagination?: 'excel' | 'converter';
  marginPt?: number;
  /** `&D`/`&T` as a serial date; absent = the host's local clock */
  now?: number;
  /** `&F`, `&Z` */
  fileName?: string;
  filePath?: string;
  defaultPaper?: number;
  maxPages?: number;
  trusted?: boolean;
  /** how a malformed sheet is read: `excel` (Excel's repair, the default) or `ts-strict` (the frozen TS, for the TS × Rust harnesses) */
  rules?: 'excel' | 'ts-strict';
  signal?: AbortSignal;
}

let exportCompiled: Promise<WebAssembly.Module> | null = null;

/**
 * One export of the `.xlsx` bytes with the exporters module (`uo-sheet-export.wasm`, compiled once): each export runs in a FRESH
 * instance that is dropped afterwards (the heap of a large export — 390 MiB for giant-1m's ODS — is not kept by the page, as
 * `convertXls`). A trap retries on a fresh instance with a larger reserve, twice (iOS 15.4). Returns the bytes (UTF-8 for the text
 * formats). Throws `SheetExportError` (3 unreadable, 5 argument or font, 6 no such sheet, 7 a limit, 8 no sheets, 10 cancelled, 14 no
 * module configured).
 */
export async function exportWorkbook(xlsx: Uint8Array, format: string, o: SheetExportOptions = {}, opts: LoadSheetOptions = {}): Promise<Uint8Array> {
  remember(opts);
  if (exportSource === undefined) throw new SheetExportError(14, 'export', 'no export module configured');
  const src = exportSource;
  exportCompiled ??= compileSheetWasm(src).catch((e) => { exportCompiled = null; throw e; });
  const module = await exportCompiled;
  let scale = 1;
  // what the script fallback brought (kept for a retry on a fresh instance)
  const extra: SheetPdfFont[] = [];
  let slices: Uint8Array | undefined;
  for (let attempt = 0; ; attempt++) {
    const ux = bindSheetExport((await WebAssembly.instantiate(module, {})).exports);
    try {
      const book = ux.open(xlsx, { trusted: o.trusted, rules: o.rules, reserveScale: scale, signal: o.signal });
      try {
        const run = { ...o, now: o.now ?? localSerial() } as Parameters<typeof book.export>[1];
        if (format !== 'pdf') return book.export(format, run);
        if (slices) book.setCjkSlices(slices);
        for (const f of [...(o.fonts ?? []), ...extra]) book.addFont(f.bytes, f);
        let out = book.export(format, run);
        // script substitutes (record uo-xlsx.md "Script fallback in the PDF"): fetched for what the run lacked, then again
        for (let round = 0; o.moreFonts && round < 3; round++) {
          const more = await o.moreFonts(book.wanted());
          if (!more || (!more.fonts.length && !more.cjkSlices)) break;
          if (more.cjkSlices) book.setCjkSlices((slices = more.cjkSlices));
          for (const f of more.fonts) book.addFont(f.bytes, f);
          extra.push(...more.fonts);
          out = book.export(format, run);
        }
        return out;
      } finally { book.free(); }
    } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError) || attempt >= 2) throw e;
      scale = Math.max(scale * 4, (2 * ux.memoryBytes()) / exportReserveBytes(xlsx.length));
    }
  }
}

// ───────────────────────────── opening ─────────────────────────────

/** How the last `openSheetWorkbook` went (the SH3 measurements): the route, the probe, the module used, timings (ms). */
export interface OpenTrace { route: SheetRoute; probe: ProbeResult | null; module: 'viewer' | 'calc'; viewerOpened: boolean; probeMs: number; xlsMs: number }
let lastTrace: OpenTrace | null = null;
/** The trace of the last `openSheetWorkbook` (null before the first). */
export function lastOpenTrace(): OpenTrace | null { return lastTrace; }

/**
 * Opens a workbook (`.xlsx`, or `.xls` through the converter module) in the module that can paint its first frame: the returned
 * book never shows the file's values when the open-recalc would change them (SH3). Rejects (`SheetError`) when the workbook cannot be
 * read, the `.xls` cannot be converted, or it needs the calc and the calc module cannot be loaded: the caller falls back (the
 * component's TS engine). `opts` as `loadSheetModule` (sources remembered for the page).
 */
export async function openSheetWorkbook(input: Uint8Array, opts: LoadSheetOptions = {}): Promise<SheetBook> {
  remember(opts);
  const route = opts.route ?? defaultRoute;
  const trace: OpenTrace = { route, probe: null, module: 'viewer', viewerOpened: false, probeMs: 0, xlsMs: 0 };
  lastTrace = trace;
  let bytes = input;
  if (isCompoundFile(bytes)) {
    const t = performance.now();
    bytes = await convertXls(bytes);
    trace.xlsMs = performance.now() - t;
  }
  if (route === 'prefetch') calcModule().catch(() => {});
  const inCalc = async (): Promise<SheetBook> => {
    const c = await calcModule();
    trace.module = 'calc';
    return new SheetBook(c, bytes);
  };
  // the calc module is already here (an earlier workbook, the editor): one open there, recalculated when needed
  if (calc || route === 'calc-only') return inCalc();
  if (route === 'probe') {
    // the viewer's download starts with the probe (most workbooks need it) and is cancelled when the probe says `calc`: the probe
    // costs the no-recalc path nothing, and a recalc workbook only the bytes of the viewer received while it ran
    const ctl = !viewer && viewerSource !== undefined && typeof AbortController === 'function' ? new AbortController() : null;
    if (ctl) viewerModule(ctl.signal).catch(() => {});
    const t = performance.now();
    trace.probe = await probeRecalc(bytes);
    trace.probeMs = performance.now() - t;
    if (trace.probe === 'calc') {
      if (!viewer) ctl?.abort();
      return inCalc();
    }
  }
  const v = await viewerModule();
  if (calc) return inCalc();
  const book = new SheetBook(v, bytes);
  trace.viewerOpened = true;
  let needs: boolean;
  try {
    // the first sheet alone when it cannot change (the other sheets are read when they are shown); else the exact plan
    const sheets = book.sheets();
    const first = Math.max(0, sheets.findIndex((s) => s.active && s.kind === 'sheet'));
    needs = !book.sheetFinal(first) && book.needsCalc();
  } catch (e) {
    book.free();
    throw e;
  }
  if (!needs) return book;
  // the viewer's exact plan: the recalculation changes what the file shows; the viewer's book is never painted
  book.free();
  return inCalc();
}

type Book = ReturnType<Uo['open']>;

/** A frame of a workbook handle's list stream, whatever module holds it: the viewer's `Book` or the editor's session. */
export interface SheetFrameSource {
  readonly freed: boolean;
  viewport(q: SheetViewportQuery, m: Measurer, answer: (reqs: Req[]) => number[]): Uint8Array;
  region(sheet: number, nCols: number, nRows: number, m: Measurer, answer: (reqs: Req[]) => number[]): { w: number; h: number; bytes: Uint8Array };
  media(index: number): { part: string; bytes: Uint8Array } | null;
  setImageSize(media: number, w: number, h: number): void;
  isRecipe(handle: number): boolean;
  bitmap(handle: number): Uint8Array | null;
  fontNames(): string[];
  setMetrics(pairs: [string, string][]): void;
}

/** The viewport of a frame (`SheetBook.paint`, `SheetEditBook.paint`). */
export interface SheetViewportQuery {
  sheet: number; width: number; height: number; dpr?: number; scrollX: number; scrollY: number; zoom: number;
  /** `[col, row, c1, r1, c2, r2]`, 1-based */
  selection: number[];
  capture?: boolean;
  editing?: [number, number];
}

/** The measurer of the cell fonts (the CellFont string of the module's table, `measureText` of the host's context). */
export interface Measurer {
  advance(f: FontDesc, cp: number): number;
  width(f: FontDesc, t: string): number;
  box(f: FontDesc): [number, number] | null;
}

/** The measurer of a host: the browser's `measureText` with the font of the module's table (the CellFont string). */
export function sheetMeasurer(host: SheetHost): Measurer {
  const ctx = host.measureContext();
  const css = (f: FontDesc): string => {
    const alt = f.alt ? `${f.name}|${f.alt}` : f.name;
    return `${f.italic ? 'italic ' : ''}${f.bold ? '700 ' : '400 '}${f.ppem}px ${host.fontStack(alt, f.bold, f.italic)}`;
  };
  const use = (f: FontDesc): void => { const c = css(f); if (ctx.font !== c) ctx.font = c; };
  return {
    advance: (f, cp) => { use(f); return Math.round(ctx.measureText(String.fromCodePoint(cp)).width); },
    width: (f, t) => { use(f); return Math.round(ctx.measureText(t).width); },
    box: (f) => {
      use(f);
      const m = ctx.measureText('Hg');
      return [m.fontBoundingBoxAscent ?? NaN, m.fontBoundingBoxDescent ?? NaN];
    },
  };
}

/**
 * The painter of a list stream of one workbook handle (shared by the viewer's `SheetBook` and the editor's `SheetEditBook`): the stream
 * decoder, the Slides painter, the drawings' measurements (the Slides module's rules) and the pictures. A picture is decoded once per
 * PART (an editor rebuilds its viewer after a change: a new stream generation renumbers the media table, the decoded picture stays).
 */
export class SheetFrames {
  #src: SheetFrameSource;
  #tables: Tables = newTables();
  #painter: SlidesPainter | null = null;
  #host: SheetHost | null = null;
  /** the part of each media index of the current stream generation */
  #partOf = new Map<number, string>();
  #images = new Map<string, PaintImage | null>();
  #sizes = new Map<string, [number, number]>();
  #decoding = new Map<string, Promise<void>>();
  #blobs = new Map<string, ImageBitmap | null>();
  #metricsSet = false;

  constructor(src: SheetFrameSource) { this.#src = src; }

  /** The metric families of the workbook's font names, once (C4b-8: a family the browser lacks is measured as Arial). */
  ensureMetrics(host: SheetHost): void {
    if (this.#metricsSet || !host.metricFamily) return;
    this.#metricsSet = true;
    this.#src.setMetrics(this.#src.fontNames().map((n: string) => [n, host.metricFamily!(n)] as [string, string]));
  }

  /** The metric families are sent again by the next `ensureMetrics` (fonts arrived after the first frame). */
  resetMetrics(): void { this.#metricsSet = false; }

  /** Resolves when the pictures asked so far are decoded (or failed). */
  async settled(): Promise<void> {
    while (this.#decoding.size) await Promise.all([...this.#decoding.values()]);
  }

  /** The stack of a drawing face: a chart face (tagged) takes `paintChart`'s stack, a shape face the host's shape stack. */
  static stack(host: SheetHost, family: string, bold: boolean, italic: boolean): string {
    if (family.startsWith(CHART_TAG)) return `'${family.slice(1)}', Calibri, 'Liberation Sans', Arial, sans-serif`;
    return (host.shapeFontStack ?? host.fontStack)(family, bold, italic);
  }

  #part(index: number): { part: string; bytes: Uint8Array | null } | null {
    const p = this.#partOf.get(index);
    if (p !== undefined) return { part: p, bytes: null };
    const m = this.#src.media(index);
    if (!m) return null;
    this.#partOf.set(index, m.part);
    return m;
  }

  /** The decoded picture of `tables.media[index]` (null while it decodes or when it cannot be decoded). */
  #image(index: number, host: SheetHost): PaintImage | null {
    const p = this.#part(index);
    if (!p) return null;
    const hit = this.#images.get(p.part);
    if (hit !== undefined) return hit;
    this.#decode(index, host, p);
    return null;
  }

  #decode(index: number, host: SheetHost, known?: { part: string; bytes: Uint8Array | null } | null): void {
    const p = known ?? this.#part(index);
    if (!p) { this.#src.setImageSize(index, 0, 0); return; }
    const part = p.part;
    const done = this.#sizes.get(part);
    if (done) { this.#src.setImageSize(index, done[0], done[1]); return; }
    if (this.#decoding.has(part)) return;
    const bytes = p.bytes ?? this.#src.media(index)?.bytes ?? null;
    if (!bytes || typeof createImageBitmap !== 'function') { this.#images.set(part, null); this.#sizes.set(part, [0, 0]); this.#src.setImageSize(index, 0, 0); return; }
    const ext = (part.split('.').pop() ?? '').toLowerCase();
    const type = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'svg' ? 'image/svg+xml' : `image/${ext}`;
    const job = createImageBitmap(new Blob([bytes as unknown as BlobPart], { type })).then(
      (img) => { this.#images.set(part, img as unknown as PaintImage); this.#sizes.set(part, [img.width, img.height]); },
      () => { this.#images.set(part, null); this.#sizes.set(part, [0, 0]); },
    ).finally(() => {
      this.#decoding.delete(part);
      if (this.#src.freed) return;
      const s = this.#sizes.get(part) ?? [0, 0];
      // the index of this generation (the stream may have moved on: the next frame asks the size again then)
      if (this.#partOf.get(index) === part) this.#src.setImageSize(index, s[0], s[1]);
      host.invalidate?.();
    });
    this.#decoding.set(part, job);
  }

  /** The answers of the drawings' requests (the Slides module's rules: `slides-engine.ts` `#answers`). */
  answers(reqs: Req[], host: SheetHost): number[] {
    const ctx = host.measureContext() as CanvasRenderingContext2D & { fontKerning?: string; letterSpacing?: string };
    const kern = ctx.fontKerning !== undefined;
    const font = (f: Face, px: number): string => `${f.italic ? 'italic ' : ''}${f.bold ? '700 ' : '400 '}${px}px ${SheetFrames.stack(host, f.family, f.bold, f.italic)}`;
    const out: number[] = [];
    for (const r of reqs) {
      if (r.kind === 'charAt1000' || r.kind === 'kernAt1000') {
        ctx.font = font(r.face, 1000);
        const prev = ctx.fontKerning;
        if (kern) ctx.fontKerning = 'none';
        const w0 = ctx.measureText(r.kind === 'charAt1000' ? r.ch : r.text).width;
        if (r.kind === 'charAt1000') out.push(w0);
        else {
          if (kern) ctx.fontKerning = 'normal';
          out.push(w0, ctx.measureText(r.text).width);
        }
        if (kern) ctx.fontKerning = prev;
      } else if (r.kind === 'width' || r.kind === 'metrics') {
        // a chart question before any font was set on its canvas (CH-5): the canvas default
        ctx.font = r.face.family === '' ? '10px sans-serif' : font(r.face, r.sizePx);
        const prevK = ctx.fontKerning, prevL = ctx.letterSpacing;
        if (kern && r.kerning !== 'current') ctx.fontKerning = r.kerning;
        if (prevL !== undefined) ctx.letterSpacing = `${r.letterSpacingPx}px`;
        const m = ctx.measureText(r.text);
        if (kern && r.kerning !== 'current') ctx.fontKerning = prevK;
        if (prevL !== undefined) ctx.letterSpacing = prevL;
        if (r.kind === 'width') out.push(m.width);
        else out.push(m.width, m.actualBoundingBoxLeft, m.actualBoundingBoxRight, m.actualBoundingBoxAscent, m.actualBoundingBoxDescent, m.fontBoundingBoxAscent ?? NaN, m.fontBoundingBoxDescent ?? NaN);
      } else if (r.kind === 'metaText') {
        ctx.font = r.font;
        const m = ctx.measureText(r.text);
        out.push(m.width, m.fontBoundingBoxAscent ?? NaN, m.fontBoundingBoxDescent ?? NaN);
      } else if (r.kind === 'metaDecode') {
        // a compressed EMF+ bitmap: decoded asynchronously; NaN while it decodes or when it cannot be decoded
        const hit = this.#blobs.get(r.key);
        if (hit) out.push(hit.width, hit.height);
        else {
          out.push(NaN, NaN);
          if (hit === undefined && typeof createImageBitmap === 'function') {
            this.#blobs.set(r.key, null);
            void createImageBitmap(new Blob([r.data as unknown as BlobPart])).then((b) => { this.#blobs.set(r.key, b); host.invalidate?.(); }, () => {});
          }
        }
      } else if (r.kind === 'fontAvailable') {
        ctx.font = `40px ${r.family}`;
        const a = ctx.measureText('mmmmmmmmmmlli').width;
        ctx.font = '40px monospace';
        out.push(a !== ctx.measureText('mmmmmmmmmmlli').width ? 1 : 0);
      } else if (r.kind === 'symbolFace') {
        out.push(symbolFaceAnswer(ctx, (f) => SheetFrames.stack(host, f, false, false), r.family));
      } else if (r.kind === 'imageSize') {
        // a picture's size: the decoded one (by part), or 0 x 0 while it decodes (`setImageSize` tells the layout later)
        this.#partOf.set(r.media, r.part);
        const s = this.#sizes.get(r.part);
        if (s) out.push(s[0], s[1]);
        else { out.push(0, 0); this.#decode(r.media, host); }
      }
    }
    return out;
  }

  #painterFor(host: SheetHost): SlidesPainter {
    if (!this.#painter || this.#host !== host) {
      this.#host = host;
      const src = this.#src;
      this.#painter = new SlidesPainter({
        fontStack: (f, b, i) => SheetFrames.stack(host, f, b, i),
        cellFontStack: (f, b, i) => host.fontStack(f, b, i),
        media: (index) => this.#image(index, host),
        bitmap: (index) => { const t = this.#tables.bitmaps[index]; return t && !src.isRecipe(t.data) ? src.bitmap(t.data) : null; },
        recipe: (index) => { const t = this.#tables.bitmaps[index]; return t && src.isRecipe(t.data) ? src.bitmap(t.data) : null; },
        decodeBlob: (data) => this.#blobs.get(bitmapKeyOf(data)) ?? null,
      });
    }
    return this.#painter;
  }

  #decodeList(bytes: Uint8Array): ReturnType<typeof decodeSlidesList> {
    const gen = this.#tables.generation;
    const list = decodeSlidesList(bytes, this.#tables);
    // a new stream generation (an editor's viewer rebuilt after a change): the media indexes start over
    if (this.#tables.generation !== gen) this.#partOf.clear();
    return list;
  }

  /** Paints one frame on `ctx` (whose transform is the caller's identity). */
  paint(ctx: CanvasRenderingContext2D, q: SheetViewportQuery, host: SheetHost): void {
    const bytes = this.#src.viewport(q, sheetMeasurer(host), (reqs) => this.answers(reqs, host));
    const list = this.#decodeList(bytes);
    this.#painterFor(host).paint(ctx, list, this.#tables, undefined);
  }

  /** `renderRegionToCanvas`: columns 1..nCols × rows 1..nRows of `sheet` at zoom 1 on `canvas` (resized to the region); `{ w, h }`. */
  region(canvas: HTMLCanvasElement | OffscreenCanvas, sheet: number, nCols: number, nRows: number, host: SheetHost): { w: number; h: number } {
    const r = this.#src.region(sheet, nCols, nRows, sheetMeasurer(host), (reqs) => this.answers(reqs, host));
    const list = this.#decodeList(r.bytes);
    canvas.width = r.w;
    canvas.height = r.h;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
    if (ctx) this.#painterFor(host).paint(ctx, list, this.#tables, undefined);
    return { w: r.w, h: r.h };
  }
}

/** One workbook in the viewer (or calc) module: the sheets, the active sheet's frames (`SheetFrames`) and its facts. */
export class SheetBook {
  #b: Book;
  #frames: SheetFrames;
  #active = -1;

  /** Opened in a module with the calc (its open applied the open-recalc of the file). */
  readonly calc: boolean;

  constructor(uo: Uo, bytes: Uint8Array) {
    this.#b = uo.open(bytes);
    this.calc = uo.hasCalc();
    const b = this.#b;
    this.#frames = new SheetFrames({
      get freed() { return b.freed; },
      viewport: (q, m, answer) => b.viewport(q, m, answer),
      region: (sheet, nCols, nRows, m, answer) => b.region(sheet, nCols, nRows, m, answer),
      media: (i) => b.media(i),
      setImageSize: (i, w, h) => b.setImageSize(i, w, h),
      isRecipe: (h) => b.isRecipe(h),
      bitmap: (h) => b.bitmap(h),
      fontNames: () => b.fontNames(),
      setMetrics: (pairs) => b.setMetrics(pairs),
    });
  }
  get freed(): boolean { return this.#b.freed; }
  free(): void { this.#b.free(); }
  sheets(): { name: string; kind: 'sheet' | 'chart' | 'none'; state: number; active: boolean }[] { return this.#b.sheets(); }
  recalcPlan(): 'none' | 'partial' | 'full' { return this.#b.recalcPlan(); }
  /** The recalculation can change what the file shows (a module with the calc must open it: `openSheetWorkbook` does). */
  needsCalc(): boolean {
    const n = this.#b.needsCalc();
    if (!n) this.#allFinal = true;
    return n;
  }
  /** Sheet `index` shows its final values without the calc, reading only that sheet. */
  sheetFinal(index: number): boolean { return this.#b.sheetFinal(index); }
  /** The exact plan said none (every sheet read): every sheet of this book is final. */
  #allFinal = false;
  extent(): { width: number; height: number } | null { return this.#b.extent(); }
  linkAt(sheet: number, col: number, row: number): string | null { return this.#b.linkAt(sheet, col, row); }
  setAccent(css: string): void { this.#b.setAccent(css); }
  setSpill(c1: number, r1: number, c2: number, r2: number): void { this.#b.setSpill(c1, r1, c2, r2); }
  /** The drawings and charts with the frozen TS rules (`true`; the parity harnesses) or the Office-measured ones (default). */
  setTsRules(on: boolean): void { this.#b.setTsRules(on); }
  /** The facts of workbook sheet `index` (S1; the JSON of `uo_sheet_info`), or null. */
  info(index: number): SheetFacts | null { return this.#b.info(index) as SheetFacts | null; }
  /** The font names of the workbook's styles. */
  fontNames(): string[] { return this.#b.fontNames(); }
  /** The column and row edges of sheet `index` at `zoom` (`which` 1 = columns, 2 = rows, 0 = both), activating it first. */
  edges(index: number, zoom: number, minCols: number, minRows: number, which: number, host: SheetHost): { xs: Float64Array | null; ys: Float64Array | null } | null {
    if (this.#active !== index) this.activate(index, host);
    return this.#b.edges(zoom, minCols, minRows, which);
  }
  /** `renderRegionToCanvas` of sheet `index` (activated first). */
  region(canvas: HTMLCanvasElement | OffscreenCanvas, index: number, nCols: number, nRows: number, host: SheetHost): { w: number; h: number } {
    if (this.#active !== index) this.activate(index, host);
    return this.#frames.region(canvas, index, nCols, nRows, host);
  }
  /** Resolves when the pictures asked so far are decoded. */
  settled(): Promise<void> { return this.#frames.settled(); }

  /**
   * Makes sheet `index` the active one. In the viewer module a sheet that could change with the recalculation is refused (SH3:
   * `SheetError` 15, nothing painted): the workbook must be reopened in the calc module (`openSheetWorkbook(bytes, { route:
   * 'calc-only' })`), as the component does.
   */
  activate(index: number, host: SheetHost): void {
    if (!this.calc && !this.#allFinal && !this.#b.sheetFinal(index)) {
      if (this.#b.needsCalc()) throw new SheetError(15, 'activate', 'the sheet needs the calc module');
      this.#allFinal = true;
    }
    this.#frames.ensureMetrics(host);
    this.#b.activate(index, sheetMeasurer(host));
    this.#active = index;
  }

  /** Paints one frame of sheet `q.sheet` on `ctx` (whose transform is the caller's identity). */
  paint(ctx: CanvasRenderingContext2D, q: SheetViewportQuery, host: SheetHost): void {
    if (this.#active !== q.sheet) this.activate(q.sheet, host);
    this.#frames.paint(ctx, q, host);
  }
}

/** The facts of a sheet (S1; record uo-xlsx.md "Sheet without the TS mirror (as built)"). */
export interface SheetFacts {
  names: string[];
  chartsheet: boolean;
  rtl: boolean;
  gridlines: boolean;
  frozen: [number, number];
  merges: [string, string][];
  comments: [string, string | null, string][];
  links: [string, string | null, string | null][];
  lists: string[];
  normal: [string, number];
}

// ───────────────────────────── formatNumeric (S2) ─────────────────────────────

type Fmt = { formatNumeric(value: number, code: string): string };
let formatter: Fmt | null = null;

/** The sheet formatter of a module instance already on the page (the viewer, the calc or the editor module), or null. */
export function currentFormatter(): Fmt | null {
  if (formatter) return formatter;
  const u = viewer ?? calc;
  if (u) formatter = u;
  return formatter;
}

/** Remembers the formatter of an instance (the editor module binds its own instance). */
export function rememberFormatter(exports: WebAssembly.Exports): void {
  if (!formatter && typeof (exports as { uo_sheet_format_numeric?: unknown }).uo_sheet_format_numeric === 'function') formatter = bindSheet(exports);
}

/** Loads the viewer module (when no sheet module is on the page yet) for `formatNumeric`. */
export async function loadFormatter(opts: LoadSheetOptions = {}): Promise<void> {
  remember(opts);
  if (currentFormatter()) return;
  await viewerModule();
  currentFormatter();
}

/** `bitmapKey` of the metafile players (`length:fnv in base 36`, `slides-engine.ts`): the key of a compressed EMF+ bitmap. */
function bitmapKeyOf(d: Uint8Array): string {
  let h = 0x811c9dc5;
  const step = Math.max(1, Math.floor(d.length / 4096));
  for (let i = 0; i < d.length; i += step) { h ^= d[i]!; h = Math.imul(h, 16777619); }
  for (let i = Math.max(0, d.length - 64); i < d.length; i++) { h ^= d[i]!; h = Math.imul(h, 16777619); }
  return `${d.length}:${(h >>> 0).toString(36)}`;
}
