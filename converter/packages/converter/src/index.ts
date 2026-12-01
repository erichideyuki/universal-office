// @universal-office/converter: DOCX, XLSX, PPTX and PDF to HTML, Markdown or PDF in Node.js and browsers. The Office formats go
// through the exporters of the Rust core (three WebAssembly modules, loaded on first use); PDF input is read with pdfjs-dist.
import { toUint8Array, type BinaryInput } from './binary.js';
import { detectFormat, type SupportedFormat } from './detect.js';
import { docxToHtml, docxToMarkdown, docxToPdf } from './docx.js';
import { xlsxToHtml, xlsxToMarkdown, xlsxToPdf } from './xlsx.js';
import { pptxToHtml, pptxToMarkdown, pptxToPdf } from './pptx.js';
import { pdfToHtml } from './pdf/html.js';
import { pdfToMarkdown } from './pdf/markdown.js';

export type { BinaryInput, SupportedFormat };
export { detectFormat, docxToHtml, docxToMarkdown, docxToPdf, xlsxToHtml, xlsxToMarkdown, xlsxToPdf, pptxToHtml, pptxToMarkdown, pptxToPdf, pdfToHtml, pdfToMarkdown };
export { configureConverter, type ConverterConfig, type PdfFont, type Source, type EngineModule } from './runtime.js';
export { DocxExportError, type DocxHtmlOptions, type DocxMarkdownOptions, type DocxPdfOptions } from './docx.js';
export { SheetExportError, type FormatLocale, type XlsxHtmlOptions, type XlsxMarkdownOptions, type XlsxPdfOptions } from './xlsx.js';
export { SlidesExportError, type PptxHtmlOptions, type PptxMarkdownOptions, type PptxPdfOptions } from './pptx.js';
export type { PdfHtmlOptions } from './pdf/html.js';
export type { PdfMarkdownOptions } from './pdf/markdown.js';

/** Declaration-merging extension point for future built-in targets. */
export interface ConversionTargetMap {
  html: string;
  markdown: string;
  pdf: Uint8Array;
}

export type BuiltInTarget = keyof ConversionTargetMap;
export type ConversionOutput = string | Uint8Array;
export type ConverterHandler<T = ConversionOutput> = (input: Uint8Array, options?: unknown) => T | Promise<T>;

export interface ConversionRequest<TTarget extends string = BuiltInTarget> {
  from?: SupportedFormat | (string & {});
  to: TTarget;
  /** Passed unchanged to the selected format/target handler. */
  options?: unknown;
}

/** Registry-based converter: add source/target pairs without changing the core API. */
export class OfficeConverter {
  private readonly handlers = new Map<string, ConverterHandler>();

  register<T = ConversionOutput>(source: string, target: string, handler: ConverterHandler<T>): this {
    this.handlers.set(`${source}:${target}`, handler as ConverterHandler);
    return this;
  }

  canConvert(source: string, target: string): boolean {
    return this.handlers.has(`${source}:${target}`);
  }

  async convert<TTarget extends BuiltInTarget>(input: BinaryInput, request: ConversionRequest<TTarget>): Promise<ConversionTargetMap[TTarget]>;
  async convert(input: BinaryInput, request: ConversionRequest<string>): Promise<ConversionOutput>;
  async convert(input: BinaryInput, request: ConversionRequest<string>): Promise<ConversionOutput> {
    const bytes = toUint8Array(input);
    const source = request.from ?? detectFormat(bytes);
    const handler = this.handlers.get(`${source}:${request.to}`);
    if (!handler) throw new Error(`Unsupported conversion: ${source} -> ${request.to}`);
    return handler(bytes, request.options);
  }
}

type Opts<F extends (input: BinaryInput, options?: never) => unknown> = Parameters<F>[1];

export function createOfficeConverter(): OfficeConverter {
  return new OfficeConverter()
    .register('docx', 'html', (input, options) => docxToHtml(input, options as Opts<typeof docxToHtml>))
    .register('docx', 'markdown', (input, options) => docxToMarkdown(input, options as Opts<typeof docxToMarkdown>))
    .register('docx', 'pdf', (input, options) => docxToPdf(input, options as Opts<typeof docxToPdf>))
    .register('xlsx', 'html', (input, options) => xlsxToHtml(input, { fullDocument: true, ...(options as Opts<typeof xlsxToHtml>) }))
    .register('xlsx', 'markdown', (input, options) => xlsxToMarkdown(input, options as Opts<typeof xlsxToMarkdown>))
    .register('xlsx', 'pdf', (input, options) => xlsxToPdf(input, options as Opts<typeof xlsxToPdf>))
    .register('pptx', 'html', (input, options) => pptxToHtml(input, { fullDocument: true, ...(options as Opts<typeof pptxToHtml>) }))
    .register('pptx', 'markdown', (input, options) => pptxToMarkdown(input, options as Opts<typeof pptxToMarkdown>))
    .register('pptx', 'pdf', (input, options) => pptxToPdf(input, options as Opts<typeof pptxToPdf>))
    .register('pdf', 'html', (input, options) => pdfToHtml(input, options as Opts<typeof pdfToHtml>))
    .register('pdf', 'markdown', (input, options) => pdfToMarkdown(input, options as Opts<typeof pdfToMarkdown>))
    .register('pdf', 'pdf', (input) => input.slice());
}

export const defaultOfficeConverter = createOfficeConverter();

export function convert<TTarget extends BuiltInTarget>(input: BinaryInput, request: ConversionRequest<TTarget>): Promise<ConversionTargetMap[TTarget]>;
export function convert(input: BinaryInput, request: ConversionRequest<string>): Promise<ConversionOutput>;
export function convert(input: BinaryInput, request: ConversionRequest<string>): Promise<ConversionOutput> {
  return defaultOfficeConverter.convert(input, request);
}
