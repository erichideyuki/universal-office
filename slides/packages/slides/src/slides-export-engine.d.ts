// The surface of the Slides export engine (core/crates/uo-wasm/js/slides-export-engine.ts) that the editor's `rust-export.ts` uses,
// declared here so the editor's own `tsc` build (rootDir `src`) does not compile the core. The real module is reached through the
// alias `@universal-office/slides-export-engine` (tools/build-pkg.mjs `ENGINE`); `core/crates/uo-wasm/js/slides-export-engine.check.ts`
// assigns the real module to this declaration: drift fails the core's tsc.
declare module '@universal-office/slides-export-engine' {
  type Bytes = Uint8Array | ArrayBuffer | string | URL | Response | Promise<Uint8Array | ArrayBuffer | Response>;

  export class SlidesExportError extends Error {
    readonly status: number;
    readonly detail: string;
  }

  export interface SlidesPdfFont { bytes: Uint8Array; family?: string; name?: string; bold?: boolean; italic?: boolean }

  export interface SlidesMoreFonts { fonts: SlidesPdfFont[]; cjkSlices?: Uint8Array }

  export interface SlidesExportOptions {
    images?: 'data' | 'omit';
    fullDocument?: boolean;
    fonts?: SlidesPdfFont[];
    /** PDF: the open script substitutes the run lacked, then the PDF runs again (`PdfScriptFonts.more`) */
    moreFonts?: (wanted: { family: string; bold: boolean }[]) => Promise<SlidesMoreFonts | null>;
    compress?: boolean;
    trusted?: boolean;
    rules?: 'powerpoint' | 'ts-strict';
    signal?: AbortSignal;
  }

  export function exportPresentation(pptx: Uint8Array, format: string, o: SlidesExportOptions, wasm: Bytes | undefined): Promise<Uint8Array>;
}
