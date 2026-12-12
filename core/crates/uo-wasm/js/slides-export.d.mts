// Types of js/slides-export.mjs (the JS side of the Slides exporters module of uo-wasm, src/slides_export.rs).

export declare const STATUS: Record<number, string>;

export declare class SlidesExportError extends Error {
  readonly status: number;
  readonly detail: string;
  constructor(status: number, what: string, detail?: string);
}

export declare const FORMATS: Record<string, number>;

export declare function hasSlidesExportExports(w: WebAssembly.Exports): boolean;

export declare const EXPORT_RESERVE_MIN: number;
export declare const EXPORT_RESERVE_PER_BYTE: number;
export declare const EXPORT_RESERVE_MAX: number;
export declare function exportReserveBytes(len: number, scale?: number): number;

export interface SlidesExportFont { family?: string; name?: string; bold?: boolean; italic?: boolean }
export interface SlidesExportRun { images?: 'data' | 'omit'; fullDocument?: boolean; compress?: boolean; signal?: AbortSignal | undefined }
export interface SlidesExportOpen { trusted?: boolean | undefined; rules?: 'powerpoint' | 'ts-strict' | undefined; reserveScale?: number; signal?: AbortSignal | undefined }

export declare class SlidesExportDeck {
  readonly freed: boolean;
  readonly fontCount: number;
  addFont(bytes: Uint8Array, f?: SlidesExportFont): void;
  clearFonts(): void;
  /** the families the last PDF export asked for and its fonts lacked */
  wanted(): { family: string; bold: boolean }[];
  /** the CJK slice table (`cjk-slices.bin`) for the PDF exports */
  setCjkSlices(bytes: Uint8Array): void;
  export(format: string, o?: SlidesExportRun): Uint8Array;
  free(): void;
}

export interface SlidesExportBinding {
  open(bytes: Uint8Array, opts?: SlidesExportOpen): SlidesExportDeck;
  lastGrew(): boolean;
  memoryBytes(): number;
  liveBytes(): number | null;
}

export declare function bindSlidesExport(w: WebAssembly.Exports): SlidesExportBinding;
