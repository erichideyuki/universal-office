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
mod print;
mod print_metrics;
#[cfg(feature = "shape")]
mod print_shape;
mod print_setup;
mod xml2003;

use std::sync::Arc;

use uo_numfmt::FormatLocale;

use crate::book::{Book, ReadError, ReadLimits};
use crate::rules::SheetRules;

pub use cellvalue::{TypedKind, is_date_time_code, iso_date, iso_date_time, iso_duration};
pub use model::{col_width_px, col_widths_px, row_heights_pt};
pub use print::{PrintedImage, PrintedPage, PrintedRun};
/// The recorder of [`PdfOptions::wanted`] (the Slides PDF's, shared).
pub use uo_pptx::pdf::Wanted;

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

/// How the PDF is paginated.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Pagination {
    /// As Excel prints the workbook (`ExportAsFixedFormat`): the page setup of each sheet, print areas and titles,
    /// manual and automatic breaks, scale/fit, headers and footers, in Excel's printer geometry (record "Print
    /// pagination — Excel measured (as built)").
    #[default]
    Excel,
    /// The vendor converter's grid pagination (`xlsx/pdf.ts`: A4, landscape when the columns do not fit, rows broken
    /// greedily, no page setup); the parity replays of the TS use it.
    Converter,
}

/// Inputs of the Excel pagination that are not in the workbook.
#[derive(Clone, Debug, Default)]
pub struct PrintOptions {
    /// The date and time of `&D`/`&T` as a serial date (local time, 1900 system); `None` = the clock (UTC).
    pub now: Option<f64>,
    /// `&F`: the file name (`book.xlsx`); `None` = empty.
    pub file_name: Option<String>,
    /// `&Z`: the folder of the file with its trailing separator; `None` = empty.
    pub file_path: Option<String>,
    /// Margins (inches: left, right, top, bottom, header, footer) of a sheet without `<pageMargins>`; `None` = Excel
    /// pt-BR's (1.3 cm, 1.3 cm, 2 cm, 2 cm, 0.8 cm, 0.8 cm).
    pub default_margins: Option<[f64; 6]>,
    /// The paper (`paperSize` code) of a sheet without `<pageSetup>`: the printer's; `None` = 9 (A4).
    pub default_paper: Option<u32>,
    /// Most pages of one export (`Limit` past it); `None` = no bound besides [`ExportLimits`].
    pub max_pages: Option<u32>,
}

/// Options of [`to_pdf`] (`SheetPdfOptions`).
#[derive(Clone, Debug, Default)]
pub struct PdfOptions {
    pub base: ExportOptions,
    /// REQUIRED (the writer has no base-14 fonts): regular, and ideally bold, italic and bold italic. Each workbook font
    /// takes the caller font of the same family or its metric-compatible substitute (Calibri → Carlito, Arial →
    /// Liberation Sans…), else the one of the same style.
    pub fonts: Vec<PdfFont>,
    /// The page margin in points of [`Pagination::Converter`]; `None` = 36 (half an inch).
    pub margin_pt: Option<f64>,
    /// Excel's print layout (default) or the converter's grid.
    pub pagination: Pagination,
    /// Inputs of [`Pagination::Excel`].
    pub print: PrintOptions,
    /// The slice table of the sliced CJK substitutes (`cjk-slices.bin`): [`Pagination::Excel`] then notes the slice of a
    /// character (`"Noto Sans JP#12"`) in `wanted` when no font given has it (the browser gives slices, `name` = that family).
    pub cjk_slices: Option<std::sync::Arc<uo_fonts::cjk_slices::CjkSliceTable>>,
    /// Where [`Pagination::Excel`] notes the families its script fallback asked for and the fonts lacked (the browser
    /// fetches the open script substitutes among them and exports again). Record `uo-xlsx.md` "Script fallback in the PDF".
    pub wanted: Option<Wanted>,
    /// Every character the fonts lack on CID 0, as the frozen TS (uo-pdf `PdfOptions::frozen_notdef`; one ToUnicode entry
    /// for all of them): only the parity replays against the TS set it. Default false: each its own CID drawing `.notdef`,
    /// with its own ToUnicode entry (uo-pdf `EmbeddedFont::encode`).
    pub frozen_notdef: bool,
}

/// The font program a Sheet PDF embeds: the caller font, its glyph count hidden under [`PdfOptions::frozen_notdef`] (no
/// free CIDs past the font's glyphs, so a missing character stays on CID 0).
pub(crate) struct EmbeddedProgram {
    program: uo_fonts::FontProgram,
    frozen_notdef: bool,
}

impl EmbeddedProgram {
    pub(crate) fn new(program: uo_fonts::FontProgram, opts: &PdfOptions) -> Self {
        EmbeddedProgram { program, frozen_notdef: opts.frozen_notdef }
    }
}

impl uo_pdf::FontProgram for EmbeddedProgram {
    fn units_per_em(&self) -> f64 {
        uo_pdf::FontProgram::units_per_em(&self.program)
    }

    fn glyph_id(&self, code_point: u32) -> u32 {
        uo_pdf::FontProgram::glyph_id(&self.program, code_point)
    }

    fn advance_width(&self, glyph_id: u32) -> f64 {
        uo_pdf::FontProgram::advance_width(&self.program, glyph_id)
    }

    fn font_bbox(&self) -> Option<[f64; 4]> {
        uo_pdf::FontProgram::font_bbox(&self.program)
    }

    fn ascender(&self) -> Option<f64> {
        uo_pdf::FontProgram::ascender(&self.program)
    }

    fn descender(&self) -> Option<f64> {
        uo_pdf::FontProgram::descender(&self.program)
    }

    fn italic_angle(&self) -> Option<f64> {
        uo_pdf::FontProgram::italic_angle(&self.program)
    }

    fn num_glyphs(&self) -> Option<u32> {
        if self.frozen_notdef { None } else { uo_pdf::FontProgram::num_glyphs(&self.program) }
    }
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

/// `xlsxToPdf`: every visible sheet (or the chosen one) as a PDF. [`Pagination::Excel`] (the default) prints as Excel's
/// `ExportAsFixedFormat` (record "Print pagination — Excel measured (as built)"); [`Pagination::Converter`] is the vendor
/// converter's grid on A4 pages (landscape when the columns do not fit, rows broken greedily).
pub fn to_pdf(book: &mut Book, opts: &PdfOptions) -> Result<Vec<u8>, ExportError> {
    match opts.pagination {
        Pagination::Excel => print::to_pdf(book, opts),
        Pagination::Converter => pdf::to_pdf(book, opts),
    }
}

/// The text runs of every page of [`Pagination::Excel`] (points from the page's top-left, rounded to 0.01): what the
/// Excel print oracle compares (`tests/excel_print.rs`).
#[doc(hidden)]
pub fn printed_pages(book: &mut Book, opts: &PdfOptions) -> Result<Vec<PrintedPage>, ExportError> {
    print::printed_pages(book, opts)
}
