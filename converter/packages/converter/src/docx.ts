// DOCX → HTML, Markdown, PDF through `uo-docx-export.wasm` (the Write exporters of the Rust core: `uo_docx::export` for HTML and
// Markdown, the layout and PDF path of the viewer for the PDF).
import { bindDocxExport, DocxExportError, type DocxExportDocument } from '../../../../core/crates/uo-wasm/js/docx-export.mjs';
import { hyphenationPatternText } from '../../../../core/crates/uo-wasm/js/hyphen-patterns.mjs';
import { toUint8Array, type BinaryInput } from './binary.js';
import { NO_FONTS, openFontSet, withFamily, withInstance, type PdfFont } from './runtime.js';

export { DocxExportError };

/** Options every DOCX conversion takes. */
export interface DocxCommonOptions {
  /** Trusted input: the engine's default limits instead of the caps for untrusted uploads (default false). */
  trusted?: boolean;
  /** Read before the work starts and before the result is handed over. */
  signal?: AbortSignal;
}

export interface DocxHtmlOptions extends DocxCommonOptions {
  /** A whole HTML document with `<head>`/`<style>` (default true) or only the body fragment. */
  fullDocument?: boolean;
  title?: string;
  /** `data` (default) embeds the pictures as data URIs; `omit` leaves a "[imagem]" marker. */
  images?: 'data' | 'omit';
}

export interface DocxMarkdownOptions extends DocxCommonOptions {
  title?: string;
  /** `data` (default) embeds the pictures as data URIs; `omit` writes "[imagem]". */
  images?: 'data' | 'omit';
}

export interface DocxPdfOptions extends DocxCommonOptions {
  /**
   * Faces to draw with, before the open fonts (each run takes the face of its family, else the family's metric-compatible
   * substitute, else Word's fallback chain). Optional when the open fonts are available (`configureConverter`).
   */
  fonts?: PdfFont[];
  /** Also use the open fonts of `@universal-office/font-files` for the families `fonts` lacks (default true). */
  openFonts?: boolean;
  /** Compress the content streams (default true). */
  compress?: boolean;
  /** The clock of the date fields (`DATE`, `TIME`…; default now) and its offset east of UTC in minutes (default the host's). */
  now?: Date | number;
  tzOffsetMin?: number;
  /** Hyphenate as Word does (`w:autoHyphenation`): load the pattern sets the document's languages need (default true). */
  hyphenation?: boolean;
}

const dec = new TextDecoder();

/** Layout passes of one PDF at most (each gives the open families the previous one asked for). */
const MAX_PASSES = 4;

/** The open families earlier PDFs of this page or process needed: given up front, so a later PDF is usually laid out once. */
const warm = new Set<string>();

async function run<T>(input: BinaryInput, o: DocxCommonOptions, work: (doc: DocxExportDocument) => Promise<T> | T): Promise<T> {
  const bytes = toUint8Array(input);
  return withInstance('docx', async (w, scale) => {
    const ux = bindDocxExport(w);
    const doc = ux.open(bytes, { trusted: o.trusted, reserveScale: scale, signal: o.signal });
    try {
      return await work(doc);
    } finally {
      doc.free();
    }
  });
}

/** DOCX → Markdown (GitHub Flavored): the editor's File > Download as Markdown. */
export async function docxToMarkdown(input: BinaryInput, options: DocxMarkdownOptions = {}): Promise<string> {
  return run(input, options, (doc) => dec.decode(doc.export('md', options)));
}

/** DOCX → semantic, flowing HTML (not paginated): the editor's File > Download as HTML. */
export async function docxToHtml(input: BinaryInput, options: DocxHtmlOptions = {}): Promise<string> {
  return run(input, options, (doc) => dec.decode(doc.export('html', options)));
}

/**
 * DOCX → PDF with the full page layout (the viewer's and the editor's PDF): fonts given as bytes, the open fonts loaded per family
 * on demand (the families the layout asked for and did not have, then laid out again).
 */
export async function docxToPdf(input: BinaryInput, options: DocxPdfOptions = {}): Promise<Uint8Array> {
  return run(input, options, async (doc) => {
    const own = await Promise.all((options.fonts ?? []).map(withFamily));
    for (const f of own) doc.addFont(f.bytes, { family: f.family, bold: f.bold, italic: f.italic });
    if (options.hyphenation !== false) {
      for (const id of doc.hyphenationPatterns()) {
        const text = await hyphenationPatternText(id);
        if (text) doc.addHyphenation(text);
      }
    }
    const open = options.openFonts === false ? null : await openFontSet();
    // Word's chain ends with Liberation Sans: without an open set that has it, the call's first family stands in for it (the first
    // font is the last fallback, as in the Sheet and Slides PDFs and the 0.9 converter)
    if (own.length && !open?.has('Liberation Sans')) {
      for (const f of own.filter((x) => x.family === own[0]!.family)) doc.addFont(f.bytes, { family: 'Liberation Sans', bold: f.bold, italic: f.italic });
    }
    const given = new Set<string>();
    if (open) {
      for (const family of warm) {
        if (!open.has(family)) continue;
        given.add(family);
        for (const f of await open.family(family)) doc.addFont(f.bytes, { family: f.family, bold: f.bold, italic: f.italic });
      }
    }
    for (let pass = 0; ; pass++) {
      let failure: unknown = null;
      let pdf: Uint8Array | null = null;
      try {
        pdf = doc.export('pdf', options);
      } catch (e) {
        if (!(e instanceof DocxExportError) || e.status !== 13) throw e;
        failure = e;
      }
      // the families the layout asked for in vain that the open set has: give them and lay out again
      const wanted = open ? doc.missing().filter((f) => open.has(f) && !given.has(f.toLowerCase())) : [];
      if (!wanted.length || pass >= MAX_PASSES) {
        if (pdf) return pdf;
        throw own.length || given.size ? failure : new DocxExportError(13, 'pdf', NO_FONTS);
      }
      for (const family of wanted) {
        given.add(family.toLowerCase());
        warm.add(family.toLowerCase());
        for (const f of await open!.family(family)) doc.addFont(f.bytes, { family: f.family, bold: f.bold, italic: f.italic });
      }
    }
  });
}
