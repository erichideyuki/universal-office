// PPTX → HTML, Markdown, PDF through `uo-slides-export.wasm` (the Slides exporters of the Rust core: the converter's Markdown/HTML
// ported over the one Slides reader, `uo_pptx::export`, and the Slides PDF with PowerPoint's rules, `uo_pptx::pdf`).
import { bindSlidesExport, SlidesExportError } from '../../../../core/crates/uo-wasm/js/slides-export.mjs';
import { runOneCallPdf } from '../../../../core/crates/uo-wasm/js/pdf-task.mjs';
import { toUint8Array, type BinaryInput } from './binary.js';
import { NO_FONTS, pdfFaces, withInstance, type PdfFont } from './runtime.js';

export { SlidesExportError };

/** Options every PPTX conversion takes. */
export interface PptxCommonOptions {
  /** Trusted input: no package caps (else 256 MiB per part, 512 MiB in all, pictures up to 40 Mpx). */
  trusted?: boolean;
  /** `powerpoint` (default) or `ts-strict`: the 0.9 converter's reading of theme colours (for comparisons with it). */
  rules?: 'powerpoint' | 'ts-strict';
  signal?: AbortSignal;
}

export interface PptxHtmlOptions extends PptxCommonOptions {
  /** `data` (default) embeds the pictures as data URIs; `omit` leaves them out. */
  images?: 'data' | 'omit';
  /** A whole HTML5 document; default false (`convert()` asks for true). */
  fullDocument?: boolean;
}

export interface PptxMarkdownOptions extends PptxCommonOptions {
  /** `omit` (default) writes "[imagem]"; `data` embeds the pictures as data URIs. */
  images?: 'data' | 'omit';
}

export interface PptxPdfOptions extends PptxCommonOptions {
  /**
   * Gate W5: called synchronously, once, with an `EventTarget` that dispatches `progress` events. The PDF is written in one engine
   * call: one event at the end (`loaded` = `total` = pages); `signal` rejects with `signal.reason` (at once when it fires; the
   * running call cannot be interrupted, its result is dropped).
   */
  monitor?: ((monitor: EventTarget) => void) | null;
  /** Faces to draw with, before the open fonts; the first family is the fallback of a family without a face or a substitute. */
  fonts?: PdfFont[];
  /** Also give the open fonts of `@universal-office/font-files` (default true). */
  openFonts?: boolean;
  /** Compress the content streams (default true). */
  compress?: boolean;
}

const dec = new TextDecoder();

async function run(input: BinaryInput, format: string, o: PptxCommonOptions & { images?: 'data' | 'omit'; fullDocument?: boolean; compress?: boolean }, fonts?: PdfFont[]): Promise<Uint8Array> {
  const bytes = toUint8Array(input);
  return withInstance('pptx', (w, scale) => {
    const ux = bindSlidesExport(w);
    const deck = ux.open(bytes, { trusted: o.trusted, rules: o.rules, reserveScale: scale, signal: o.signal });
    try {
      for (const f of fonts ?? []) deck.addFont(f.bytes, { family: f.family, bold: f.bold, italic: f.italic });
      return deck.export(format, { images: o.images, fullDocument: o.fullDocument, compress: o.compress, signal: o.signal });
    } finally {
      deck.free();
    }
  });
}

/** PPTX → Markdown: one section per slide (titles, text, tables, notes). */
export async function pptxToMarkdown(input: BinaryInput, options: PptxMarkdownOptions = {}): Promise<string> {
  return dec.decode(await run(input, 'md', options));
}

/** PPTX → HTML: one positioned section per slide. */
export async function pptxToHtml(input: BinaryInput, options: PptxHtmlOptions = {}): Promise<string> {
  return dec.decode(await run(input, 'html', options));
}

/** PPTX → PDF: the slides as PowerPoint saves them as PDF (hidden slides left out, links kept). */
export function pptxToPdf(input: BinaryInput, options: PptxPdfOptions = {}): Promise<Uint8Array> {
  // gate W5: the abort rejects with `signal.reason` (runOneCallPdf), not with the module's status 10
  const { signal, monitor, ...rest } = options;
  return runOneCallPdf({ signal, monitor }, () => pptxPdf(input, rest));
}

async function pptxPdf(input: BinaryInput, options: PptxPdfOptions): Promise<Uint8Array> {
  const fonts = await pdfFaces(options.fonts, options.openFonts !== false);
  if (!fonts.length) throw new SlidesExportError(5, 'pdf', NO_FONTS);
  return run(input, 'pdf', options, fonts);
}
