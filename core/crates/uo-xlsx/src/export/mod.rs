//! The Sheet exporters (feature `export`): CSV/TSV, OpenDocument Spreadsheet, SpreadsheetML 2003, HTML, Markdown and PDF of
//! an opened workbook. Record `core/docs/modules/uo-xlsx.md` "Export (as built)".
//!
//! Behaviour source: the frozen TS `sheet-core/src/export` (`model.ts`, `cellvalue.ts`, `csv.ts`, `ods.ts`, `xml2003.ts`) and
//! the converter's `xlsx/` (`html.ts`, `markdown.ts`, `pdf.ts`, `sfnt.ts`; the converter's `model.ts` is `sheet-core`'s
//! with its own older reader and formatter, `sheets-processing`). Here every format reads through the ONE reader
//! ([`Book`]) and the ONE formatter (`uo-numfmt`), so the HTML/Markdown/PDF follow the converter's code fed by the
//! `sheet-core` engine (the parity reference, record "Comparison").
//!
//! Values are what the user sees: the cached `<v>` of a formula, numbers and dates through the cell's format code in the
//! locale (pt-BR by default, the data-fidelity target), booleans as `VERDADEIRO`/`FALSO` (the TS writes them in Portuguese
//! whatever the locale). The text outputs are UTF-8 (a lone surrogate of a cell becomes U+FFFD, as `TextEncoder`).

mod cellvalue;
mod csv;
mod html;
mod markdown;
mod model;
mod ods;
mod pdf;
mod xml2003;

use std::sync::Arc;

use uo_numfmt::FormatLocale;

use crate::book::{Book, ReadError, ReadLimits};
use crate::rules::SheetRules;

pub use cellvalue::{TypedKind, is_date_time_code, iso_date, iso_date_time, iso_duration};
pub use model::{col_width_px, col_widths_px, row_heights_pt};

/// Which sheet an export takes (`SheetExportOptions.sheet` of the TS: an index or a name).
#[derive(Clone, Debug, Default, PartialEq)]
pub enum SheetChoice {
    /// The format's default: the active sheet (CSV/TSV) or every visible sheet (the others; all of them when none is
    /// visible).
    #[default]
    Default,
    /// A 0-based index into the workbook's sheet list (`workbook.sheets[i]`: a fraction or a negative is out of range).
    Index(f64),
    /// A sheet name, compared exactly.
    Name(String),
}

/// Bounds of an export of an untrusted workbook (on top of the reader's [`ReadLimits`]).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ExportLimits {
    /// Most cells of the dense grid of one sheet (used rows × used columns, merges included) the dense formats (CSV/TSV,
    /// ODS, HTML, Markdown, PDF) walk: a merge reaching `XFD1048576` would otherwise write 17 billion cells.
    pub max_grid_cells: u64,
}

impl Default for ExportLimits {
    fn default() -> Self {
        // 2^28 cells: 25x giant-1m (1M rows x 10 columns), far above a real sheet, and a bounded output
        ExportLimits { max_grid_cells: 1 << 28 }
    }
}

/// Options common to every format (`SheetExportOptions`).
#[derive(Clone, Debug, Default)]
pub struct ExportOptions {
    /// The sheet(s) to export.
    pub sheet: SheetChoice,
    /// The locale numbers and dates are displayed with; `None` = pt-BR (`PT_BR` of the TS).
    pub locale: Option<FormatLocale>,
    /// Bounds.
    pub limits: ExportLimits,
}

/// Options of [`to_csv`] (`CsvOptions`).
#[derive(Clone, Debug, Default)]
pub struct CsvOptions {
    pub base: ExportOptions,
    /// The field delimiter; `None` = `;` (Excel pt-BR: the decimal is a comma).
    pub delimiter: Option<String>,
}

/// Options of [`to_html`] (`HtmlOptions`).
#[derive(Clone, Debug, Default)]
pub struct HtmlOptions {
    pub base: ExportOptions,
    /// A whole HTML5 document (`<!DOCTYPE html>`, `<meta charset>`) instead of the tables alone.
    pub full_document: bool,
}

/// A TrueType font for the PDF (`PdfFontSource`): the bytes and the style it covers.
#[derive(Clone, Debug)]
pub struct PdfFont {
    /// The font file (a TrueType program with `head`, `hhea`, `hmtx` and `cmap`).
    pub bytes: Arc<[u8]>,
    pub bold: bool,
    pub italic: bool,
    /// The base name in the PDF; `None` = `Font<i>`.
    pub name: Option<String>,
}

/// Options of [`to_pdf`] (`SheetPdfOptions`).
#[derive(Clone, Debug, Default)]
pub struct PdfOptions {
    pub base: ExportOptions,
    /// REQUIRED (the writer has no base-14 fonts): regular, and ideally bold, italic and bold italic.
    pub fonts: Vec<PdfFont>,
    /// The page margin in points; `None` = 36 (half an inch).
    pub margin_pt: Option<f64>,
}

/// Why an export failed (typed; the TS throws an `Error` with these meanings).
#[derive(Debug)]
pub enum ExportError {
    /// The workbook could not be read (not a workbook, a malformed part, a reader limit).
    Read(ReadError),
    /// A `.xls` could not be converted.
    Xls(String),
    /// The workbook has no sheet (`Pasta de trabalho sem planilhas`).
    NoSheets,
    /// [`SheetChoice::Index`] outside `0..count` (`Índice de planilha fora do intervalo`).
    SheetIndex { index: f64, count: usize },
    /// [`SheetChoice::Name`] not found (`Planilha não encontrada`).
    SheetName(String),
    /// A selected sheet has no part in the package (`sem parte resolvida no pacote`).
    NoPart(String),
    /// A merged range of a typed format (ODS, SpreadsheetML) names no cell (`Referência de célula inválida`).
    BadReference(String),
    /// [`PdfOptions::fonts`] is empty.
    NoFonts,
    /// A font of [`PdfOptions::fonts`] is not a usable TrueType program.
    Font(String),
    /// The PDF writer failed (a limit of `uo-pdf`).
    Pdf(uo_pdf::PdfError),
    /// The ODS package could not be written.
    Zip(uo_opc::Error),
    /// [`ExportLimits`] reached.
    Limit(&'static str),
}

impl std::fmt::Display for ExportError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ExportError::Read(e) => write!(f, "{e}"),
            ExportError::Xls(e) => write!(f, "{e}"),
            ExportError::NoSheets => write!(f, "the workbook has no sheets"),
            ExportError::SheetIndex { index, count } => {
                write!(f, "sheet index out of range: {} (0..{})", uo_jsnum::format::to_js_string(*index), count.saturating_sub(1))
            }
            ExportError::SheetName(n) => write!(f, "sheet not found: \"{n}\""),
            ExportError::NoPart(n) => write!(f, "sheet \"{n}\" has no part in the package"),
            ExportError::BadReference(r) => write!(f, "invalid cell reference: {r}"),
            ExportError::NoFonts => write!(f, "the PDF export needs at least one TrueType font"),
            ExportError::Font(e) => write!(f, "font: {e}"),
            ExportError::Pdf(e) => write!(f, "pdf: {e:?}"),
            ExportError::Zip(e) => write!(f, "{e}"),
            ExportError::Limit(w) => write!(f, "limit reached: {w}"),
        }
    }
}

impl std::error::Error for ExportError {}

impl From<ReadError> for ExportError {
    fn from(e: ReadError) -> Self {
        ExportError::Read(e)
    }
}

impl From<uo_pdf::PdfError> for ExportError {
    fn from(e: uo_pdf::PdfError) -> Self {
        ExportError::Pdf(e)
    }
}

/// Opens the bytes of a `.xlsx` (or, with the feature `xls`, an Excel 97-2003 `.xls`, converted as `openSpreadsheet`
/// does) for the exporters. `rules`: [`SheetRules::default`] reads as Excel repairs a malformed sheet;
/// [`SheetRules::ts_strict`] as the frozen TS (the parity replays).
pub fn open(bytes: &[u8], limits: ReadLimits, rules: SheetRules) -> Result<Book, ExportError> {
    #[cfg(feature = "xls")]
    if crate::xls::is_xls_bytes(bytes) {
        let parts = crate::xls::convert(bytes).map_err(|e| ExportError::Xls(e.to_string()))?;
        let pkg = uo_opc::Package::from_parts(
            parts.items,
            &uo_opc::Limits::DEFAULT,
            &uo_opc::package::OpenOptions { case_fold: uo_opc::package::CaseFold::Ascii, ..uo_opc::package::OpenOptions::default() },
        );
        return Ok(Book::from_package_with_rules(pkg, limits, rules)?);
    }
    Ok(Book::open_with_rules(bytes, limits, rules)?)
}

/// `xlsxToCsv`: ONE sheet (by default the active one) as CSV, Excel pt-BR's "Save as CSV": the displayed values, `;`
/// between fields, CRLF after every line (the last included), RFC 4180 quoting (a field holding the delimiter, a quote,
/// CR or LF goes in quotes, quotes doubled). A dense grid: missing cells are empty fields, skipped rows empty lines.
pub fn to_csv(book: &mut Book, opts: &CsvOptions) -> Result<String, ExportError> {
    csv::to_csv(book, &opts.base, opts.delimiter.as_deref().unwrap_or(";"))
}

/// `xlsxToTsv`: [`to_csv`] with a tab delimiter (the same quoting, as Excel's).
pub fn to_tsv(book: &mut Book, opts: &ExportOptions) -> Result<String, ExportError> {
    csv::to_csv(book, opts, "\t")
}

/// `xlsxToOds`: every visible sheet (or the chosen one) as an OpenDocument spreadsheet: typed values with the displayed
/// text, bold/italic/size/colour and solid fills per cell, column widths, row heights, merges. `mimetype` first and
/// stored.
pub fn to_ods(book: &mut Book, opts: &ExportOptions) -> Result<Vec<u8>, ExportError> {
    ods::to_ods(book, opts)
}

/// `xlsxToXml2003`: every visible sheet (or the chosen one) as SpreadsheetML 2003 (`<?mso-application
/// progid="Excel.Sheet"?>`): typed values, the format code as `ss:Format`, basic styles, widths and heights in points,
/// merges. No formulas (the cached values).
pub fn to_xml2003(book: &mut Book, opts: &ExportOptions) -> Result<String, ExportError> {
    xml2003::to_xml2003(book, opts)
}

/// `xlsxToHtml`: one `<table>` per sheet (every visible sheet by default; an `<h2>` with the name when more than one)
/// with inline styles: fills, borders, font, alignment, merges as `colspan`/`rowspan`, column widths in pixels.
pub fn to_html(book: &mut Book, opts: &HtmlOptions) -> Result<String, ExportError> {
    html::to_html(book, &opts.base, opts.full_document)
}

/// `xlsxToMarkdown`: `## <sheet>` and a GitHub table per sheet; the first used row is the header, a column whose data
/// cells are mostly numbers aligns right.
pub fn to_markdown(book: &mut Book, opts: &ExportOptions) -> Result<String, ExportError> {
    markdown::to_markdown(book, opts)
}

/// `xlsxToPdf`: the grid of every visible sheet on A4 pages (landscape when the columns do not fit), rows broken
/// greedily, hidden rows and columns left out, fills, straight borders, the first line of each text. Not Excel's print
/// layout (print areas, page breaks, fit to page, headers and footers): record "Export (as built)", "Left".
pub fn to_pdf(book: &mut Book, opts: &PdfOptions) -> Result<Vec<u8>, ExportError> {
    pdf::to_pdf(book, opts)
}
