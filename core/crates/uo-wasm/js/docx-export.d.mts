// Types of js/docx-export.mjs (the JS side of the Write exporters module of uo-wasm, src/docx_export.rs).

export declare const STATUS: Record<number, string>;

export declare class DocxExportError extends Error {
  readonly status: number;
  readonly detail: string;
  constructor(status: number, what: string, detail?: string);
}

export declare const FORMATS: Record<string, number>;

export declare function hasDocxExportExports(w: WebAssembly.Exports): boolean;

export declare const EXPORT_RESERVE_MIN: number;
export declare const EXPORT_RESERVE_PER_BYTE: number;
export declare const EXPORT_RESERVE_MAX: number;
export declare function exportReserveBytes(len: number, scale?: number): number;

export interface DocxExportFont { family?: string | undefined; bold?: boolean | undefined; italic?: boolean | undefined }
export interface DocxExportRun {
  images?: 'data' | 'omit' | undefined;
  fullDocument?: boolean | undefined;
  title?: string | undefined;
  compress?: boolean | undefined;
  now?: Date | number | undefined;
  tzOffsetMin?: number | undefined;
  signal?: AbortSignal | undefined;
}
export interface DocxExportOpen { trusted?: boolean | undefined; reserveScale?: number; signal?: AbortSignal | undefined }

export declare class DocxExportDocument {
  readonly freed: boolean;
  readonly fontCount: number;
  addFont(bytes: Uint8Array, f?: DocxExportFont): void;
  clearFonts(): void;
  hyphenationPatterns(): string[];
  addHyphenation(text: string): void;
  missing(): string[];
  export(format: string, o?: DocxExportRun): Uint8Array;
  /** gate W5: the PDF of export('pdf', o) page by page (the layout runs here) */
  pdfSteps(o?: DocxExportRun): DocxExportPdfSteps;
  free(): void;
}

/** Gate W5: a PDF of the export module written page by page. */
export interface DocxExportPdfSteps {
  readonly pages: number;
  readonly done: number;
  step(): number;
  finish(): Uint8Array;
  free(): void;
}

export interface DocxExportBinding {
  open(bytes: Uint8Array, opts?: DocxExportOpen): DocxExportDocument;
  lastGrew(): boolean;
  memoryBytes(): number;
  liveBytes(): number | null;
}

export declare function bindDocxExport(w: WebAssembly.Exports): DocxExportBinding;
