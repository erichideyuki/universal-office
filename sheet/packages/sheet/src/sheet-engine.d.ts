// The surface of the Rust engine's JS side (core/crates/uo-wasm/js/sheet-engine.ts) that the component's `rust-engine.ts` uses,
// declared here so the package's own `tsc` build (rootDir `src`) does not compile the core. The real module is reached through the
// alias `@universal-office/sheet-engine` (`build:demo`, tools/build-pkg.mjs `ENGINE`).
declare module '@universal-office/sheet-engine' {
  type Bytes = Uint8Array | ArrayBuffer | string | URL | Response | Promise<Uint8Array | ArrayBuffer | Response>;

  /** The error of an export (`status`: 3 unreadable workbook, 4 password-protected `.xls`, 5 argument, 6 no such sheet, 7 a bound of
   * the `.xls` conversion, 12 measurements that do not settle, 14 a module is not available, 15 a sheet the viewer module cannot show recalculated: reopen
   * with `route: 'calc-only'`). */
  export class SheetError extends Error {
    readonly status: number;
    readonly detail: string;
  }

  /** How a workbook that needs the recalculation reaches the calc module (record uo-xlsx.md "SH3/SH6 — as built"). */
  export type SheetRoute = 'probe' | 'viewer-first' | 'prefetch' | 'calc-only';

  /** `wasm`: `uo-sheet.wasm`; `calcWasm`: a module with the calc (`uo-sheet-editor.wasm`), which opens the workbooks whose
   * open-recalc changes what they show (SH3); `xlsWasm`: `uo-xls.wasm`, the `.xls` converter (SH6); `exportWasm`: `uo-sheet-export.wasm`,
   * the exporters (loaded on the first export); `route`: default `probe`. */
  export interface LoadSheetOptions { wasm?: Bytes; calcWasm?: Bytes; xlsWasm?: Bytes; exportWasm?: Bytes; route?: SheetRoute }

  /** The error of the exporters module (`status`: 3 unreadable, 5 argument or font, 6 no such sheet, 7 a limit, 8 no sheets,
   * 10 cancelled, 14 no module). */
  export class SheetExportError extends Error {
    readonly status: number;
    readonly detail: string;
  }

  export interface SheetPdfFont { bytes: Uint8Array; bold?: boolean; italic?: boolean; name?: string }

  export interface SheetExportOptions {
    sheet?: number | string;
    locale?: unknown;
    delimiter?: string;
    fullDocument?: boolean;
    fonts?: SheetPdfFont[];
    /** PDF: `excel` (Excel's print layout, the default) or `converter` (the TS converter's grid) */
    pagination?: 'excel' | 'converter';
    marginPt?: number;
    /** `&D`/`&T` as a serial date; absent = the host's local clock */
    now?: number;
    fileName?: string;
    filePath?: string;
    defaultPaper?: number;
    maxPages?: number;
    trusted?: boolean;
    rules?: 'excel' | 'ts-strict';
    signal?: AbortSignal;
  }

  /** One export (`csv`, `tsv`, `ods`, `xml2003`, `html`, `markdown`, `pdf`) of `.xlsx` bytes in a fresh instance of the exporters module. */
  export function exportWorkbook(xlsx: Uint8Array, format: string, o?: SheetExportOptions, opts?: LoadSheetOptions): Promise<Uint8Array>;

  export interface SheetHost {
    /** the CSS font stack of a cell family (`name` or `name|altName`) */
    fontStack(family: string, bold: boolean, italic: boolean): string;
    /** the CSS font stack of a shape's text (C4b; default `fontStack`) */
    shapeFontStack?(family: string, bold: boolean, italic: boolean): string;
    /** a canvas 2D context to measure with (never the painting one) */
    measureContext(): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
    /** the GDI-width family of a font name (`arial` when the browser falls back to the default substitute), C4b */
    metricFamily?(name: string): string;
    /** a decoded picture or the calc module arrived: paint again (C4b) */
    invalidate?(): void;
  }

  export interface SheetViewportQuery {
    sheet: number; width: number; height: number; dpr?: number; scrollX: number; scrollY: number; zoom: number;
    /** `[col, row, c1, r1, c2, r2]`, 1-based */
    selection: number[];
    capture?: boolean;
    editing?: [number, number];
  }

  /** The facts of a sheet (S1, record uo-xlsx.md "Sheet without the TS mirror (as built)"): the workbook's names, the kind, panes,
   * grid lines, merges `[topLeft, range]`, comments `[ref, author, text]`, hyperlinks `[ref, target, location]`, list validations, the
   * Normal font `[name, size]`. */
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

  /** The formatter of a sheet module on the page (`formatNumeric`, S2), or null. */
  export function currentFormatter(): { formatNumeric(value: number, code: string): string } | null;
  /** Loads the viewer module when no sheet module is on the page. */
  export function loadFormatter(opts?: LoadSheetOptions): Promise<void>;

  export class SheetBook {
    readonly freed: boolean;
    /** opened in a module with the calc (its open applied the open-recalc) */
    readonly calc: boolean;
    needsCalc(): boolean;
    /** sheet `index` shows its final values without the calc (reads only that sheet) */
    sheetFinal(index: number): boolean;
    free(): void;
    sheets(): { name: string; kind: 'sheet' | 'chart' | 'none'; state: number; active: boolean }[];
    recalcPlan(): 'none' | 'partial' | 'full';
    extent(): { width: number; height: number } | null;
    linkAt(sheet: number, col: number, row: number): string | null;
    setAccent(css: string): void;
    setSpill(c1: number, r1: number, c2: number, r2: number): void;
    activate(index: number, host: SheetHost): void;
    paint(ctx: CanvasRenderingContext2D, q: SheetViewportQuery, host: SheetHost): void;
    /** The facts of workbook sheet `index` (S1). */
    info(index: number): SheetFacts | null;
    /** The font names of the styles. */
    fontNames(): string[];
    /** The column and row edges of sheet `index` at `zoom` (`which` 1 = columns, 2 = rows, 0 = both). */
    edges(index: number, zoom: number, minCols: number, minRows: number, which: number, host: SheetHost): { xs: Float64Array | null; ys: Float64Array | null } | null;
    /** `renderRegionToCanvas` of sheet `index` (the canvas is resized to the region). */
    region(canvas: HTMLCanvasElement, index: number, nCols: number, nRows: number, host: SheetHost): { w: number; h: number };
    /** Resolves when the pictures asked so far are decoded. */
    settled(): Promise<void>;
    setTsRules(on: boolean): void;
  }

  export class SheetModule { open(bytes: Uint8Array): SheetBook }
  export function loadSheetModule(opts: LoadSheetOptions): Promise<SheetModule>;
  export function currentSheetModule(): SheetModule | null;
  /** Opens a workbook (`.xlsx` or `.xls`) in the module whose first frame is correct (never the file's values when the open
   * recalculates, SH3); rejects when it cannot (the component's TS engine takes over). */
  export function openSheetWorkbook(bytes: Uint8Array, opts?: LoadSheetOptions): Promise<SheetBook>;
  /** `.xls` → `.xlsx` bytes through `uo-xls.wasm` (SH6). */
  export function convertXls(bytes: Uint8Array, opts?: LoadSheetOptions): Promise<Uint8Array>;
  /** A Compound File (`.xls`). */
  export function isCompoundFile(bytes: Uint8Array): boolean;
}

// The EDITOR side (frontier C5b: core/crates/uo-wasm/js/sheet-editor-engine.ts, alias `@universal-office/sheet-editor-engine`):
// the editing session of `uo-sheet-editor.wasm` that `rust-engine.ts` opens when the component edits with `engine="rust"`.
declare module '@universal-office/sheet-editor-engine' {
  import type { SheetHost, SheetFacts } from '@universal-office/sheet-engine';
  type Bytes = Uint8Array | ArrayBuffer | string | URL | Response | Promise<Uint8Array | ArrayBuffer | Response>;

  /** A refused command (`status` 0: `detail` is the session's message, `state` the state after it) or an export error. */
  export class SheetEditError extends Error {
    readonly status: number;
    readonly detail: string;
    readonly state?: SheetEditState;
  }

  export interface LoadSheetEditorOptions { wasm?: Bytes; rules?: 'excel' | 'ts-strict' }

  export interface SheetEditState {
    sheet: number; col: number; row: number; range: [number, number, number, number];
    sheets: string[]; canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null;
    dirty: boolean; frozen: [number, number]; gridlines: boolean; clip: boolean;
    bar: { formula: string; edit: string; ghost: boolean };
    editing: { col: number; row: number; text: string } | null;
    /** the row fit waits for the shell's measurements (`settleFit`) */
    fit: boolean;
  }

  export class SheetEditBook {
    readonly freed: boolean;
    free(): void;
    cmd(op: string, ...args: (string | number | boolean | undefined)[]): { result: unknown; state: SheetEditState };
    /** A command whose answer may need the session's measurements (`displays`), measured with the host's canvas. */
    query(host: SheetHost, op: string, ...args: (string | number | undefined)[]): { result: unknown; state: SheetEditState };
    /** The row fit that waited for measurements (`state.fit`), measured with the host's canvas; the last state. */
    settleFit(host: SheetHost, state?: SheetEditState): SheetEditState;
    /** The whole-text widths of the autofit of `cols` (`a,b,c`), measured by `width`; the count given. */
    provideAutofit(cols: string, width: (font: { name: string; sizePt: number; bold: boolean; italic: boolean }, text: string) => number): number;
    /** The facts of view `index` (S1). */
    info(index: number): SheetFacts | null;
    fontNames(): string[];
    setTsRules(on: boolean): void;
    edges(sheet: number, zoom: number, minCols: number, minRows: number, which: number, host: SheetHost): { xs: Float64Array | null; ys: Float64Array | null } | null;
    region(canvas: HTMLCanvasElement, sheet: number, nCols: number, nRows: number, host: SheetHost): { w: number; h: number };
    settled(): Promise<void>;
    state(): SheetEditState;
    save(): Uint8Array;
    setAccent(css: string): void;
    activate(index: number, host: SheetHost): void;
    extent(sheet: number, host: SheetHost): { width: number; height: number } | null;
    paint(ctx: CanvasRenderingContext2D, q: {
      sheet: number; width: number; height: number; dpr?: number; scrollX: number; scrollY: number; zoom: number;
      selection: number[]; capture?: boolean; editing?: [number, number];
    }, host: SheetHost): void;
  }

  export class SheetEditorModule { open(bytes: Uint8Array, opts?: { locale?: string; seed?: number; nowSerial?: number }): SheetEditBook }
  export function loadSheetEditorModule(opts: LoadSheetEditorOptions): Promise<SheetEditorModule>;
  export function currentSheetEditorModule(): SheetEditorModule | null;
}
