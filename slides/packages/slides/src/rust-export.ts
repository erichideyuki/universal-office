import { exportPresentation, type SlidesPdfFont } from '@universal-office/slides-export-engine';
import { FontResolver, PdfScriptFonts } from '@universal-office/font-resolver';

/**
 * File > Download as PDF, HTML or Markdown of `<universal-slides>`: the module `uo-slides-export.wasm`, loaded only through a
 * dynamic `import()` on the first export (record core/docs/modules/uo-bindings.md "Slides export in the browser (as built)"). The
 * `.pptx` bytes (the session's `savePptx()`, unsaved edits included) are the interface: the export module shares no memory with
 * the editor's.
 */

/** The exporters' .wasm: next to this module in the published package (`chunks/`). */
const WASM_FILE = 'uo-slides-export.wasm';

type Bytes = Uint8Array | ArrayBuffer | string | URL | Response | Promise<Uint8Array | ArrayBuffer | Response>;
let source: Bytes | undefined;

/** Where the export module comes from (bytes, URL or Response); without it, the package's. For the whole page. */
export function configureSlidesExport(wasm: Bytes | undefined): void { source = wasm; }

/**
 * The open faces of the PDF (those of `@universal-office/fonts`): Liberation Sans first (the face of every family with no face
 * and no metric substitute in the set), then the metric-compatible ones (Calibri → Carlito, Cambria → Caladea, Times → Liberation
 * Serif…).
 */
const FAMILIES = ['Liberation Sans', 'Liberation Serif', 'Liberation Mono', 'Carlito', 'Caladea'] as const;
const VARIANTS = [['regular', false, false], ['bold', true, false], ['italic', false, true], ['boldItalic', true, true]] as const;

export async function pdfFonts(): Promise<SlidesPdfFont[]> {
  const out: SlidesPdfFont[] = [];
  for (const family of FAMILIES) {
    let faces: Partial<Record<string, Uint8Array>>;
    try { faces = await FontResolver.shared().bundledFaces(family, VARIANTS.map((v) => v[0])) as Partial<Record<string, Uint8Array>>; } catch { continue; }
    for (const [v, bold, italic] of VARIANTS) {
      const bytes = faces[v];
      if (bytes) out.push({ bytes, family, bold, italic });
    }
  }
  return out;
}

/**
 * One export of the `.pptx` (`pdf` with `fonts`, by default `pdfFonts()`, and the open script substitutes the PDF asks for —
 * Noto Sans Arabic, the slices of Noto Sans JP… — fetched from the fonts base by `PdfScriptFonts`; `html` as a whole document
 * with the pictures embedded; `md` with the pictures embedded).
 */
export async function exportWithRust(pptx: Uint8Array, kind: 'pdf' | 'html' | 'md', fonts?: SlidesPdfFont[]): Promise<Uint8Array | string> {
  const wasm = source ?? new URL(WASM_FILE, import.meta.url);
  if (kind === 'pdf') {
    const script = new PdfScriptFonts(FontResolver.shared());
    return exportPresentation(pptx, 'pdf', { fonts: fonts ?? await pdfFonts(), moreFonts: (w) => script.more(w) }, wasm);
  }
  const bytes = await exportPresentation(pptx, kind, kind === 'html' ? { images: 'data', fullDocument: true } : { images: 'data' }, wasm);
  return new TextDecoder().decode(bytes);
}
