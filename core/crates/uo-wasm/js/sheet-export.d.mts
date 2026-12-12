// Types of js/sheet-export.mjs (the JS side of the Sheet exporters module of uo-wasm, src/sheet_export.rs), for TypeScript callers
// outside the Sheet package (@universal-office/converter, rust-only plan Step 4).

export declare const STATUS: Record<number, string>;

export declare class SheetExportError extends Error {
  readonly status: number;
  readonly detail: string;
  constructor(status: number, what: string, detail?: string);
}

export declare const FORMATS: Record<string, number>;

export declare function hasSheetExportExports(w: WebAssembly.Exports): boolean;

export declare const EXPORT_RESERVE_MIN: number;
export declare const EXPORT_RESERVE_PER_BYTE: number;
export declare const EXPORT_RESERVE_MAX: number;
export declare function exportReserveBytes(len: number, scale?: number): number;
export declare function localSerial(date?: Date): number;

/** The `FormatLocale` of the TS exporters: separators, month/day names, AM/PM and the locale's built-in format codes. */
export interface SheetExportLocale {
  decimal: string;
  group: string;
  monthsShort: string[];
  monthsLong: string[];
  daysShort: string[];
  daysLong: string[];
  ampm: [string, string] | string[];
  builtins?: Record<number, string>;
  sysDate?: string;
  sysTime?: string;
}

export interface SheetExportRun {
  sheet?: number | string | undefined;
  locale?: SheetExportLocale | undefined;
  delimiter?: string | undefined;
  fullDocument?: boolean | undefined;
  marginPt?: number | undefined;
  pagination?: 'excel' | 'converter' | undefined;
  defaultPaper?: number | undefined;
  now?: number | undefined;
  fileName?: string | undefined;
  filePath?: string | undefined;
  maxPages?: number | undefined;
  signal?: AbortSignal | undefined;
}

export interface SheetExportOpen { trusted?: boolean | undefined; rules?: 'excel' | 'ts-strict' | undefined; reserveScale?: number; signal?: AbortSignal | undefined }

export declare function encodeExportOptions(o?: SheetExportRun): Uint8Array;

export declare class SheetExportBook {
  readonly freed: boolean;
  readonly fontCount: number;
  addFont(bytes: Uint8Array, f?: { bold?: boolean | undefined; italic?: boolean | undefined; name?: string | undefined }): void;
  clearFonts(): void;
  /** the families the last PDF export asked for and its fonts lacked */
  wanted(): { family: string; bold: boolean }[];
  /** the CJK slice table (`cjk-slices.bin`) for the PDF exports */
  setCjkSlices(bytes: Uint8Array): void;
  export(format: string, o?: SheetExportRun): Uint8Array;
  free(): void;
}

export interface SheetExportBinding {
  open(bytes: Uint8Array, opts?: SheetExportOpen): SheetExportBook;
  lastGrew(): boolean;
  memoryBytes(): number;
  liveBytes(): number | null;
}

export declare function bindSheetExport(w: WebAssembly.Exports): SheetExportBinding;
