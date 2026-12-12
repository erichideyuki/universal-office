//! The Sheet exporters of the C ABI (`core/dotnet/UniversalOffice.Xlsx`, class `XlsxExport`): `.xlsx` / `.xls` bytes → CSV,
//! TSV, ODS, SpreadsheetML 2003, HTML, Markdown or PDF, in ONE call ([`uo_xlsx_export`]) over `uo_xlsx::export`. Record:
//! `core/docs/modules/uo-bindings.md` ("Sheet .NET facade").
//!
//! The conventions are those of [`crate::sheet`] (status codes of [`crate::pipeline::code`], the per-thread last error, a
//! `UoBuf` output, a sized options struct, `UoCancel`, a panic becomes `INTERNAL`, the work on its own thread of
//! [`crate::CONVERSION_STACK_BYTES`]). Specific to the exporters:
//! - **no handle**: the workbook is opened, exported and dropped inside the call (the exporters read the cached values; a
//!   workbook that is being edited is exported from its saved bytes);
//! - **the formats** (`format`): [`EXPORT_CSV`] 0, [`EXPORT_TSV`] 1, [`EXPORT_ODS`] 2, [`EXPORT_XML2003`] 3, [`EXPORT_HTML`] 4,
//!   [`EXPORT_MARKDOWN`] 5, [`EXPORT_PDF`] 6; another value is `ARGUMENT_OUT_OF_RANGE`. The text formats come back as UTF-8
//!   bytes (no BOM), ODS and PDF as the file;
//! - **the sheet**: `sheet_index >= 0` picks by 0-based index into the workbook's sheet list; `-1` picks by `sheet_name`
//!   (UTF-8, exact) when it is non-null, else the format's default (CSV/TSV the active sheet, the others every visible
//!   sheet); another negative is out of range. A missing sheet is `ARGUMENT_OUT_OF_RANGE`;
//! - **the display** is the data-fidelity locale of the core (pt-BR) unless `host_locale` carries the blob of
//!   [`crate::sheet_locale`] (the same blob as `UoXlsxOptions.host_locale`): then numbers and dates are shown in that culture;
//! - **trust**: [`XLSX_TRUSTED`] picks the limits as `uo_xlsx_open` does (untrusted: the declared inflated sizes of a
//!   `.xlsx` are checked before anything is inflated, a `.xls` is converted under the browser caps, the reader's bounds are
//!   those of the browser build) and the dense grid of one sheet (used rows × used columns, merges included) is held to
//!   2^24 cells (trusted: 2^28), so a merge reaching `XFD1048576` is refused (`LIMIT_EXCEEDED`) instead of writing
//!   17 billion cells;
//! - **cancellation**: the flag is read before the work and before the bytes are handed over.
//!
//! Errors ([`uo_xlsx_export`] status, the message in the last error):
//!
//! | Cause | Status |
//! |---|---|
//! | null `out`, `o`, `data` with a length; short struct; bad margin (negative or infinite); `delimiter` over 16 bytes or not UTF-8; more than 64 fonts; a font with null data or an unusable TrueType program; PDF without fonts; bad `host_locale` | `ARGUMENT` |
//! | unknown `format`; sheet index or name not found | `ARGUMENT_OUT_OF_RANGE` |
//! | not a workbook, damaged part, damaged `.xls`, encrypted `.xls`, a merge naming no cell (typed formats), a sheet without a part | `INVALID_DATA` (`XML` for malformed XML) |
//! | a workbook without sheets | `INVALID_OPERATION` |
//! | reader, container, `.xls` or grid limit; the PDF writer's limit | `LIMIT_EXCEEDED` |
//! | the flag raised | `CANCELLED` |
//!
//! Options struct ([`UoXlsxExportOptions`], little-endian, 64-bit offsets): `size` 0, `flags` 4, `sheet_index` 8,
//! `sheet_name` 16, `sheet_name_len` 24, `delimiter` 32, `delimiter_len` 40, `host_locale` 48, `host_locale_len` 56,
//! `margin_pt` 64, `fonts` 72, `font_count` 80, `pagination` 88, `default_paper` 92, `now` 96, `file_name` 104,
//! `file_name_len` 112, `file_path` 120, `file_path_len` 128, `max_pages` 136, `reserved` 140 (144 bytes). Versioned by
//! `size`: under 48 is refused; the host locale is read when `size` covers it (64), the margin (72), the fonts (88) and the
//! print fields (144, all or none) likewise, the fields a smaller struct does not cover take their defaults (a PDF then has
//! no fonts and is refused; the pagination is Excel's print layout). Record `uo-xlsx.md` "Print pagination — Excel
//! measured (as built)". [`UoPdfFont`] (40 bytes): `data` 0, `len` 8, `flags` 16 (1 bold,
//! 2 italic), `name` 24, `name_len` 32.

use std::sync::Arc;

use uo_xlsx::export::{
    self, CsvOptions, ExportError, ExportLimits, ExportOptions, HtmlOptions, Pagination, PdfFont, PdfOptions, PrintOptions, SheetChoice,
};
use uo_xlsx::rules::SheetRules;

use crate::pipeline::{JobError, code, fail, stage};
use crate::sheet::{
    XLSX_TRUSTED, cancelled, check_declared_sizes, host_locale, opc_error, other, out_of_range, read_error, read_limits, xls_to_xlsx_bytes,
};
use crate::slides::on_big_stack;
use crate::{UoBuf, UoCancel, buf_out, bytes_in, guard};

/// `format`: CSV (the active sheet; `;` between fields unless `delimiter`).
pub const EXPORT_CSV: u32 = 0;
/// Tab-separated values (the active sheet).
pub const EXPORT_TSV: u32 = 1;
/// OpenDocument Spreadsheet.
pub const EXPORT_ODS: u32 = 2;
/// SpreadsheetML 2003.
pub const EXPORT_XML2003: u32 = 3;
/// HTML (tables, or a whole document with [`EXPORT_FULL_DOCUMENT`]).
pub const EXPORT_HTML: u32 = 4;
/// Markdown (GitHub tables).
pub const EXPORT_MARKDOWN: u32 = 5;
/// PDF (needs fonts).
pub const EXPORT_PDF: u32 = 6;

/// `UoXlsxExportOptions.flags`: HTML as a whole HTML5 document.
pub const EXPORT_FULL_DOCUMENT: u32 = 2;

/// `UoXlsxExportOptions.pagination`: Excel's print layout (the default).
pub const EXPORT_PAGINATION_EXCEL: u32 = 0;
/// The vendor converter's grid pagination (A4, no page setup).
pub const EXPORT_PAGINATION_CONVERTER: u32 = 1;

/// Printed pages an untrusted workbook may produce (`max_pages` 0).
const UNTRUSTED_MAX_PAGES: u32 = 100_000;

/// Fonts one call takes at most.
pub const EXPORT_MAX_FONTS: usize = 64;
/// Bytes of a CSV delimiter at most.
pub const EXPORT_MAX_DELIMITER: usize = 16;
/// The dense-grid cap of an untrusted workbook.
const UNTRUSTED_GRID_CELLS: u64 = 1 << 24;

/// `UoPdfFont.flags`: the bold face.
pub const FONT_BOLD: u32 = 1;
/// The italic face.
pub const FONT_ITALIC: u32 = 2;

/// A TrueType font of the PDF export.
#[repr(C)]
#[derive(Debug, Clone, Copy)]
pub struct UoPdfFont {
    /// The font file.
    pub data: *const u8,
    pub len: usize,
    /// `FONT_*` bits.
    pub flags: u32,
    /// The base name in the PDF (UTF-8); null / empty = `Font<i>`.
    pub name: *const u8,
    pub name_len: usize,
}

/// Options of [`uo_xlsx_export`].
#[repr(C)]
#[derive(Debug, Clone, Copy)]
pub struct UoXlsxExportOptions {
    /// `sizeof(UoXlsxExportOptions)`
    pub size: u32,
    /// `XLSX_TRUSTED` and `EXPORT_FULL_DOCUMENT` bits.
    pub flags: u32,
    /// The 0-based sheet; `-1` = by `sheet_name`, or the format's default.
    pub sheet_index: i32,
    /// The sheet name, UTF-8, read when `sheet_index == -1` and non-null.
    pub sheet_name: *const u8,
    pub sheet_name_len: usize,
    /// CSV only: the field delimiter, UTF-8, at most 16 bytes; null / empty = `;`.
    pub delimiter: *const u8,
    pub delimiter_len: usize,
    /// Size 64 and over: the host locale blob ([`crate::sheet_locale`]); null / empty = the pt-BR display.
    pub host_locale: *const u8,
    pub host_locale_len: usize,
    /// Size 72 and over, PDF only: the page margin in points; NaN = 36, otherwise finite and >= 0.
    pub margin_pt: f64,
    /// Size 88 and over, PDF only: the fonts (at most 64).
    pub fonts: *const UoPdfFont,
    pub font_count: usize,
    /// Size 144 and over, PDF only: `EXPORT_PAGINATION_EXCEL` (0) or `EXPORT_PAGINATION_CONVERTER` (1).
    pub pagination: u32,
    /// The paper (Excel `paperSize` code) of a sheet without `<pageSetup>` (the printer's); 0 = 9 (A4).
    pub default_paper: u32,
    /// `&D`/`&T` of headers and footers as a serial date (local time); NaN = the clock (UTC).
    pub now: f64,
    /// `&F`: the file name (UTF-8); null / empty = empty.
    pub file_name: *const u8,
    pub file_name_len: usize,
    /// `&Z`: the folder with its trailing separator (UTF-8); null / empty = empty.
    pub file_path: *const u8,
    pub file_path_len: usize,
    /// Most printed pages (`LIMIT_EXCEEDED` past it); 0 = none when trusted, 100,000 otherwise.
    pub max_pages: u32,
    /// Zero.
    pub reserved: u32,
}

const BASE_SIZE: usize = std::mem::offset_of!(UoXlsxExportOptions, host_locale);
const LOCALE_SIZE: usize = std::mem::offset_of!(UoXlsxExportOptions, host_locale_len) + size_of::<usize>();
const MARGIN_SIZE: usize = std::mem::offset_of!(UoXlsxExportOptions, margin_pt) + size_of::<f64>();
const FONTS_SIZE: usize = std::mem::offset_of!(UoXlsxExportOptions, font_count) + size_of::<usize>();
const PRINT_SIZE: usize = size_of::<UoXlsxExportOptions>();

/// What the options carry, read once and owned.
struct Parsed {
    trusted: bool,
    base: ExportOptions,
    delimiter: Option<String>,
    full_document: bool,
    margin_pt: Option<f64>,
    fonts: Vec<PdfFont>,
    pagination: Pagination,
    print: PrintOptions,
}

fn utf8<'a>(ptr: *const u8, len: usize, what: &'static str) -> Result<&'a str, JobError> {
    // SAFETY: the caller of the entry point guarantees the pointer/length pairs of its options.
    let b = unsafe { bytes_in(ptr, len) }.ok_or(JobError::Argument(what))?;
    std::str::from_utf8(b).map_err(|_| JobError::Argument(what))
}

fn parse_options(o: *const UoXlsxExportOptions) -> Result<Parsed, JobError> {
    // SAFETY: the caller guarantees `o` is null or a valid options struct (at least `size` bytes readable).
    let Some(o) = (unsafe { o.as_ref() }) else { return Err(JobError::Argument("options")) };
    let size = o.size as usize;
    if size < BASE_SIZE {
        return Err(JobError::Argument("options size"));
    }
    let trusted = o.flags & XLSX_TRUSTED != 0;
    let sheet = if o.sheet_index >= 0 {
        SheetChoice::Index(f64::from(o.sheet_index))
    } else if o.sheet_index < -1 {
        return Err(out_of_range("sheet index"));
    } else if o.sheet_name.is_null() {
        SheetChoice::Default
    } else {
        SheetChoice::Name(utf8(o.sheet_name, o.sheet_name_len, "sheet_name")?.to_owned())
    };
    if o.delimiter_len > EXPORT_MAX_DELIMITER {
        return Err(JobError::Argument("delimiter"));
    }
    let delimiter = match utf8(o.delimiter, o.delimiter_len, "delimiter")? {
        "" => None,
        d => Some(d.to_owned()),
    };
    let locale = if size >= LOCALE_SIZE {
        // SAFETY: as above (the struct is big enough to carry the blob).
        let blob = unsafe { bytes_in(o.host_locale, o.host_locale_len) }.ok_or(JobError::Argument("host_locale"))?;
        host_locale(blob)?.map(|h| h.format)
    } else {
        None
    };
    let margin_pt = if size >= MARGIN_SIZE && !o.margin_pt.is_nan() {
        if !o.margin_pt.is_finite() || o.margin_pt < 0.0 {
            return Err(JobError::Argument("margin_pt"));
        }
        Some(o.margin_pt)
    } else {
        None
    };
    let mut fonts = Vec::new();
    if size >= FONTS_SIZE && o.font_count != 0 {
        if o.font_count > EXPORT_MAX_FONTS || o.fonts.is_null() {
            return Err(JobError::Argument("fonts"));
        }
        // SAFETY: the caller guarantees `fonts` points to `font_count` valid entries.
        let list = unsafe { std::slice::from_raw_parts(o.fonts, o.font_count) };
        for f in list {
            // SAFETY: the caller guarantees each font's pointers.
            let data = unsafe { bytes_in(f.data, f.len) }.ok_or(JobError::Argument("font data"))?;
            let name = match utf8(f.name, f.name_len, "font name")? {
                "" => None,
                n => Some(n.to_owned()),
            };
            fonts.push(PdfFont { bytes: Arc::from(data), bold: f.flags & FONT_BOLD != 0, italic: f.flags & FONT_ITALIC != 0, name });
        }
    }
    let mut pagination = Pagination::Excel;
    let mut print = PrintOptions { max_pages: (!trusted).then_some(UNTRUSTED_MAX_PAGES), ..PrintOptions::default() };
    if size >= PRINT_SIZE {
        pagination = match o.pagination {
            EXPORT_PAGINATION_EXCEL => Pagination::Excel,
            EXPORT_PAGINATION_CONVERTER => Pagination::Converter,
            _ => return Err(out_of_range("pagination")),
        };
        if o.default_paper != 0 {
            print.default_paper = Some(o.default_paper);
        }
        if !o.now.is_nan() {
            if !o.now.is_finite() {
                return Err(JobError::Argument("now"));
            }
            print.now = Some(o.now);
        }
        print.file_name = Some(utf8(o.file_name, o.file_name_len, "file_name")?.to_owned()).filter(|s| !s.is_empty());
        print.file_path = Some(utf8(o.file_path, o.file_path_len, "file_path")?.to_owned()).filter(|s| !s.is_empty());
        if o.max_pages != 0 {
            print.max_pages = Some(o.max_pages);
        }
    }
    let limits = ExportLimits { max_grid_cells: if trusted { ExportLimits::default().max_grid_cells } else { UNTRUSTED_GRID_CELLS } };
    Ok(Parsed {
        trusted,
        base: ExportOptions { sheet, locale, limits },
        delimiter,
        full_document: o.flags & EXPORT_FULL_DOCUMENT != 0,
        margin_pt,
        fonts,
        pagination,
        print,
    })
}

fn export_error(e: &ExportError, limits: &ExportLimits) -> JobError {
    let msg = e.to_string();
    match e {
        ExportError::Read(r) => read_error(r, stage::READ),
        ExportError::Xls(_) | ExportError::NoPart(_) | ExportError::BadReference(_) => other(code::INVALID_DATA, stage::READ, 0, msg),
        ExportError::NoSheets => other(code::INVALID_OPERATION, stage::NONE, 0, msg),
        ExportError::SheetIndex { .. } | ExportError::SheetName(_) => other(code::ARGUMENT_OUT_OF_RANGE, stage::NONE, 0, msg),
        ExportError::NoFonts | ExportError::Font(_) => other(code::ARGUMENT, stage::NONE, 0, msg),
        ExportError::Limit(_) => other(code::LIMIT_EXCEEDED, stage::NONE, limits.max_grid_cells, msg),
        ExportError::Pdf(p) => JobError::from(*p),
        ExportError::Zip(z) => opc_error(z, stage::NONE),
    }
}

fn run(format: u32, bytes: &[u8], p: Parsed) -> Result<Vec<u8>, JobError> {
    let limits = p.base.limits;
    let rd = read_limits(p.trusted);
    let mut book = if uo_xlsx::xls::is_xls_bytes(bytes) && !p.trusted {
        let xlsx = xls_to_xlsx_bytes(bytes, false)?;
        export::open(&xlsx, rd, SheetRules::default())
    } else {
        if !p.trusted {
            check_declared_sizes(bytes)?;
        }
        export::open(bytes, rd, SheetRules::default())
    }
    .map_err(|e| export_error(&e, &limits))?;
    let done = |r: Result<Vec<u8>, ExportError>| r.map_err(|e| export_error(&e, &limits));
    let text = |r: Result<String, ExportError>| done(r.map(String::into_bytes));
    match format {
        EXPORT_CSV => text(export::to_csv(&mut book, &CsvOptions { base: p.base, delimiter: p.delimiter })),
        EXPORT_TSV => text(export::to_tsv(&mut book, &p.base)),
        EXPORT_ODS => done(export::to_ods(&mut book, &p.base)),
        EXPORT_XML2003 => text(export::to_xml2003(&mut book, &p.base)),
        EXPORT_HTML => text(export::to_html(&mut book, &HtmlOptions { base: p.base, full_document: p.full_document })),
        EXPORT_MARKDOWN => text(export::to_markdown(&mut book, &p.base)),
        EXPORT_PDF => done(export::to_pdf(
            &mut book,
            &PdfOptions {
                base: p.base,
                fonts: p.fonts,
                margin_pt: p.margin_pt,
                pagination: p.pagination,
                print: p.print,
                ..PdfOptions::default()
            },
        )),
        _ => Err(out_of_range("format")),
    }
}

/// Exports a `.xlsx` or `.xls` (detected by its Compound File signature) as `format` (`EXPORT_*`): the bytes of the file (text
/// formats in UTF-8). `cancel` may be null.
///
/// # Safety
/// `data` must point to `len` readable bytes (read during the call); `o` to a valid `UoXlsxExportOptions` whose pointers
/// (sheet name, delimiter, host locale, fonts and their data and names) are valid for the lengths given; `cancel` null or
/// live; `out` writable.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_xlsx_export(
    data: *const u8,
    len: usize,
    format: u32,
    o: *const UoXlsxExportOptions,
    cancel: *const UoCancel,
    out: *mut *mut UoBuf,
) -> i32 {
    guard(|| {
        if out.is_null() {
            return fail(&JobError::Argument("output"));
        }
        if format > EXPORT_PDF {
            return fail(&out_of_range("format"));
        }
        let parsed = match parse_options(o) {
            Ok(p) => p,
            Err(e) => return fail(&e),
        };
        // SAFETY: the caller guarantees `data` has `len` readable bytes.
        let Some(bytes) = (unsafe { bytes_in(data, len) }) else { return fail(&JobError::Argument("data")) };
        // SAFETY: the caller guarantees `cancel` is null or live.
        let flag = unsafe { cancel.as_ref() }.map(|k| Arc::clone(&k.flag));
        if cancelled(flag.as_ref()) {
            return fail(&JobError::Cancelled);
        }
        match on_big_stack(move || run(format, bytes, parsed)) {
            Ok(bytes) => {
                if cancelled(flag.as_ref()) {
                    return fail(&JobError::Cancelled);
                }
                buf_out(out, bytes);
                code::OK
            }
            Err(status) => status,
        }
    })
}
