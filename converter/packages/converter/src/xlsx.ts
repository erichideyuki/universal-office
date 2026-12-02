// XLSX → HTML, Markdown, PDF through `uo-sheet-export.wasm` (the Sheet exporters of the Rust core, `uo_xlsx::export`: the
// converter's HTML/Markdown/PDF ported, read with the one Sheet reader and formatted with the one number formatter).
import { bindSheetExport, SheetExportError, type SheetExportLocale, type SheetExportRun } from '../../../../core/crates/uo-wasm/js/sheet-export.mjs';
import { runOneCallPdf } from '../../../../core/crates/uo-wasm/js/pdf-task.mjs';
import { toUint8Array, type BinaryInput } from './binary.js';
import { NO_FONTS, pdfFaces, withInstance, type PdfFont } from './runtime.js';

export { SheetExportError };

/** The display locale of the values: separators, month and day names, AM/PM and the locale's built-in date/time codes. */
export type FormatLocale = SheetExportLocale;

/** Options every XLSX conversion takes. */
export interface XlsxCommonOptions {
  /** The sheet (0-based index or name). Default: every visible sheet. */
  sheet?: number | string;
  /** The display locale of numbers and dates. Default: pt-BR (the data-fidelity target). */
  locale?: FormatLocale;
  /** Trusted input: the default limits instead of the caps for untrusted uploads (a 2^24-cell grid, 100,000 pages). */
  trusted?: boolean;
  /**
   * How a malformed sheet is read: `excel` (default) repairs it as Excel does; `ts-strict` keeps the file order as the 0.9
   * converter did (for comparisons with it).
   */
  rules?: 'excel' | 'ts-strict';
  signal?: AbortSignal;
}

export interface XlsxHtmlOptions extends XlsxCommonOptions {
  /** A whole HTML5 document (`<!DOCTYPE html>` + `<meta charset>`); default false (`convert()` asks for true). */
  fullDocument?: boolean;
}

export type XlsxMarkdownOptions = XlsxCommonOptions;

export interface XlsxPdfOptions extends XlsxCommonOptions {
  /**
   * Gate W5: called synchronously, once, with an `EventTarget` that dispatches `progress` events. The PDF is written in one engine
   * call: one event at the end (`loaded` = `total` = pages); `signal` rejects with `signal.reason` (at once when it fires; the
   * running call cannot be interrupted, its result is dropped).
   */
  monitor?: ((monitor: EventTarget) => void) | null;
  /** Faces to draw with, before the open fonts; the first one is the fallback of a font without a face or a substitute. */
  fonts?: PdfFont[];
  /** Also give the open fonts of `@universal-office/font-files` (default true). */
  openFonts?: boolean;
  /**
   * `excel` (default): as Excel prints the workbook (page setup, print areas and titles, breaks, scaling, headers and footers);
   * `converter`: the 0.9 converter's A4 grid.
   */
  pagination?: 'excel' | 'converter';
  /** The page margin of the `converter` pagination in points (default 36). */
  marginPt?: number;
  /** `&D`/`&T` of headers and footers (default now, local time). */
  now?: Date;
  /** `&F` and `&Z` of headers and footers. */
  fileName?: string;
  filePath?: string;
  /** The `paperSize` of a sheet without page setup (default 9, A4). */
  defaultPaper?: number;
  /** Most pages printed (default: none trusted, 100,000 untrusted). */
  maxPages?: number;
}

const dec = new TextDecoder();

/** Serial date (1900 system, local time) of a `Date`. */
const serialOf = (d: Date): number => (d.getTime() - d.getTimezoneOffset() * 60000) / 86400000 + 25569;

async function run<T>(input: BinaryInput, format: string, o: XlsxCommonOptions, run: SheetExportRun, fonts?: PdfFont[]): Promise<Uint8Array> {
  const bytes = toUint8Array(input);
  return withInstance('xlsx', (w, scale) => {
    const ux = bindSheetExport(w);
    const book = ux.open(bytes, { trusted: o.trusted, rules: o.rules, reserveScale: scale, signal: o.signal });
    try {
      for (const f of fonts ?? []) book.addFont(f.bytes, { bold: f.bold, italic: f.italic, name: f.name });
      return book.export(format, run);
    } finally {
      book.free();
    }
  });
}

const common = (o: XlsxCommonOptions): SheetExportRun => ({ sheet: o.sheet, locale: o.locale, signal: o.signal });

/** XLSX → GitHub Flavored Markdown tables (every visible sheet, or `sheet`). */
export async function xlsxToMarkdown(input: BinaryInput, options: XlsxMarkdownOptions = {}): Promise<string> {
  return dec.decode(await run(input, 'md', options, common(options)));
}

/** XLSX → HTML tables with the cell formatting (every visible sheet, or `sheet`). */
export async function xlsxToHtml(input: BinaryInput, options: XlsxHtmlOptions = {}): Promise<string> {
  return dec.decode(await run(input, 'html', options, { ...common(options), fullDocument: options.fullDocument }));
}

/** XLSX → PDF, paginated as Excel prints it (or the 0.9 A4 grid with `pagination: 'converter'`). */
export function xlsxToPdf(input: BinaryInput, options: XlsxPdfOptions = {}): Promise<Uint8Array> {
  // gate W5: the abort rejects with `signal.reason` (runOneCallPdf), not with the module's status 10
  const { signal, monitor, ...rest } = options;
  return runOneCallPdf({ signal, monitor }, () => xlsxPdf(input, rest));
}

async function xlsxPdf(input: BinaryInput, options: XlsxPdfOptions): Promise<Uint8Array> {
  const fonts = await pdfFaces(options.fonts, options.openFonts !== false);
  if (!fonts.length) throw new SheetExportError(5, 'pdf', NO_FONTS);
  return run(input, 'pdf', options, {
    ...common(options),
    pagination: options.pagination,
    marginPt: options.marginPt,
    now: serialOf(options.now ?? new Date()),
    fileName: options.fileName,
    filePath: options.filePath,
    defaultPaper: options.defaultPaper,
    maxPages: options.maxPages,
  }, fonts);
}
