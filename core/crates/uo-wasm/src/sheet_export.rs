//! The Sheet EXPORTERS as their own lazily loaded wasm module (`uo-sheet-export.wasm`, feature `sheet-export`; record
//! `core/docs/modules/uo-bindings.md` "Sheet export in the browser (as built)"): `<universal-sheet engine="rust">` loads it on the
//! first File > Download / Print. Over `uo_xlsx::export` (record `uo-xlsx.md` "Export (as built)", "Print pagination — Excel
//! measured (as built)"): CSV, TSV, OpenDocument Spreadsheet, SpreadsheetML 2003, HTML, Markdown and PDF, with the options of the
//! C ABI's `UoXlsxExportOptions` (`uo-ffi` `sheet_export.rs`). The viewer and the editor modules do not carry it (`uo-sheet.wasm`
//! and `uo-sheet-editor.wasm` stay byte-identical); the modules share no memory, the `.xlsx` bytes are the interface (the
//! element exports what `saveXlsx()` returns, the edited session included, as the TS does).
//!
//! One handle `UoSheetExport` holds an opened workbook ([`Book`]) and the PDF fonts given to it; each export reads the same book
//! (every format of one workbook without opening it again). The export functions take `&mut Book` only to load the sheets they
//! read, so an export never changes what the next one writes (checked by `tests/sheet_export.test.mjs`).
//!
//! `uo_sheet_export_run` returns a `UoBuf`: status 0 and the bytes (the text formats in UTF-8 without a BOM, ODS and PDF the
//! file), or an error status and the message in UTF-8:
//!
//! | Status | Cause |
//! |---|---|
//! | 3 | not a workbook, a damaged or malformed part, a merge naming no cell (typed formats), a sheet without a part |
//! | 5 | a bad option (the blob, a delimiter over 16 bytes, a margin, `now` not finite, the pagination, a format), a PDF without fonts, a font that is not a usable TrueType program, more than 512 fonts |
//! | 6 | a sheet index or name that does not exist |
//! | 7 | a limit: the reader's, the dense grid (2^24 cells untrusted, 2^28 trusted), the pages (`max_pages`; 100,000 untrusted), the PDF writer's |
//! | 8 | the workbook has no sheets |
//! | 11 | a null handle |
//! | 12 | the PDF writer refused the document (an internal error) |
//!
//! Options blob of `uo_sheet_export_run` (little-endian; `str` = a `u32` byte length, `0xFFFF_FFFF` = null, then UTF-8):
//!
//! | Field | Content |
//! |---|---|
//! | `u32` | version, 1 |
//! | `i32` sheet | `>= 0` the 0-based sheet; `-1` by name when the name is not null, else the format's default (CSV/TSV the active sheet, the others every visible sheet); below -1: status 5 |
//! | `str` sheet name | compared exactly |
//! | `str` delimiter | CSV only; null or empty = `;`; at most 16 bytes |
//! | `u8` full document | HTML as a whole HTML5 document |
//! | `u8` pagination | PDF: 0 Excel's print layout (the default), 1 the converter's A4 grid |
//! | `f64` margin | PDF with the converter's grid, points; NaN = 36, otherwise finite and >= 0 |
//! | `u32` default paper | the `paperSize` of a sheet without `<pageSetup>`; 0 = 9 (A4) |
//! | `f64` now | `&D`/`&T` as a serial date (local time); must be finite (the module has no clock: the JS side passes the host's) |
//! | `str` file name, `str` file path | `&F`, `&Z` (null or empty = empty) |
//! | `u32` max pages | most printed pages; 0 = none when trusted, 100,000 otherwise |
//! | `u8` locale | 0 = the pt-BR display (the data-fidelity target); 1 = a `FormatLocale` follows (the TS's `locale` option): `str` decimal, `str` group, 12 `str` short months, 12 long months, 7 short days, 7 long days, 2 `str` AM/PM, `u32` n then n × (`u32` numFmtId, `str` code) built-ins, `str` system date, `str` system time (both nullable) |
//!
//! Open flags (`uo_sheet_export_open`): bit 0 trusted (the default grid cap 2^28 and no page cap instead of 2^24 and 100,000),
//! bit 1 the frozen TS's reading rules (`SheetRules::ts_strict`, for the TS × Rust harnesses; the default is Excel's repair).
//!
//! Cancellation: the exporters have no polling hook (neither has the C ABI, which reads its flag before the work and before the
//! bytes are handed over); the JS side checks its `AbortSignal` at the same two points.

use std::cell::RefCell;
use std::sync::Arc;

use uo_numfmt::FormatLocale;
use uo_xlsx::book::{Book, ReadError, ReadLimits};
use uo_xlsx::export::{
    self, CsvOptions, ExportError, ExportLimits, ExportOptions, HtmlOptions, Pagination, PdfFont, PdfOptions, PrintOptions, SheetChoice,
    Wanted,
};
use uo_xlsx::rules::SheetRules;

use crate::buf::{NULL_HANDLE, OK, UoBuf, buf, take_bytes};

const FORMAT: i32 = 3;
const BAD_ARG: i32 = 5;
const NO_SHEET: i32 = 6;
const LIMIT: i32 = 7;
const NO_SHEETS: i32 = 8;
const INTERNAL: i32 = 12;

/// `format`: CSV (the active sheet; `;` between fields unless the delimiter).
pub const EXPORT_CSV: u32 = 0;
/// Tab-separated values (the active sheet).
pub const EXPORT_TSV: u32 = 1;
/// OpenDocument Spreadsheet.
pub const EXPORT_ODS: u32 = 2;
/// SpreadsheetML 2003.
pub const EXPORT_XML2003: u32 = 3;
/// HTML.
pub const EXPORT_HTML: u32 = 4;
/// Markdown.
pub const EXPORT_MARKDOWN: u32 = 5;
/// PDF (needs fonts).
pub const EXPORT_PDF: u32 = 6;

/// Open flag: trusted input (the default limits of `uo_xlsx::export`).
pub const OPEN_TRUSTED: u32 = 1;
/// Open flag: the frozen TS's reading rules.
pub const OPEN_TS_STRICT: u32 = 2;

/// Fonts one handle takes at most (the C ABI's bound).
pub const MAX_FONTS: usize = 512;
/// Bytes of a CSV delimiter at most (the C ABI's bound).
pub const MAX_DELIMITER: usize = 16;
/// The dense-grid cap of an untrusted workbook (the C ABI's).
const UNTRUSTED_GRID_CELLS: u64 = 1 << 24;
/// Printed pages an untrusted workbook may produce (the C ABI's).
const UNTRUSTED_MAX_PAGES: u32 = 100_000;

/// An opened workbook and the PDF fonts of its exports.
pub struct UoSheetExport {
    book: Book,
    trusted: bool,
    fonts: Vec<PdfFont>,
    /// the slice table of the sliced CJK families (`uo_sheet_export_set_cjk_slices`)
    cjk: Option<Arc<uo_fonts::cjk_slices::CjkSliceTable>>,
    /// what the last PDF run asked for and lacked (`uo_sheet_export_wanted`)
    wanted: Vec<(String, bool)>,
}

thread_local! {
    static LAST: RefCell<(i32, String)> = const { RefCell::new((0, String::new())) };
}

fn read_status(e: &ReadError) -> i32 {
    match e {
        ReadError::Limit(_) => LIMIT,
        ReadError::Opc(uo_opc::Error::Limit { .. }) => LIMIT,
        _ => FORMAT,
    }
}

fn status_of(e: &ExportError) -> i32 {
    match e {
        ExportError::Read(r) => read_status(r),
        ExportError::Zip(uo_opc::Error::Limit { .. }) => LIMIT,
        ExportError::Xls(_) | ExportError::NoPart(_) | ExportError::BadReference(_) | ExportError::Zip(_) => FORMAT,
        ExportError::NoSheets => NO_SHEETS,
        ExportError::SheetIndex { .. } | ExportError::SheetName(_) => NO_SHEET,
        ExportError::NoFonts | ExportError::Font(_) => BAD_ARG,
        ExportError::Limit(_) | ExportError::Pdf(uo_pdf::PdfError::Limit(_)) => LIMIT,
        ExportError::Pdf(_) => INTERNAL,
    }
}

/// Opens a `.xlsx` for the exporters. `flags`: [`OPEN_TRUSTED`], [`OPEN_TS_STRICT`]. Null on failure (`uo_sheet_export_error`).
///
/// # Safety
/// `ptr`/`len` must come from one call to `uo_alloc_bytes(len)`, filled with `len` bytes and not consumed yet.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_export_open(ptr: *mut u8, len: usize, flags: u32) -> *mut UoSheetExport {
    // SAFETY: the caller guarantees the buffer came from uo_alloc_bytes(len) and holds len bytes.
    let bytes = unsafe { take_bytes(ptr, len) };
    let rules = if flags & OPEN_TS_STRICT != 0 { SheetRules::ts_strict() } else { SheetRules::default() };
    match Book::open_owned_with_rules(bytes, ReadLimits::default(), rules) {
        Ok(book) => Box::into_raw(Box::new(UoSheetExport {
            book,
            trusted: flags & OPEN_TRUSTED != 0,
            fonts: Vec::new(),
            cjk: None,
            wanted: Vec::new(),
        })),
        Err(e) => {
            LAST.with(|l| *l.borrow_mut() = (read_status(&e), e.to_string()));
            std::ptr::null_mut()
        }
    }
}

/// The status and message of the last failed open (and clears them).
#[unsafe(no_mangle)]
pub extern "C" fn uo_sheet_export_error() -> *mut UoBuf {
    let (c, m) = LAST.with(|l| std::mem::take(&mut *l.borrow_mut()));
    buf(c, m.into_bytes())
}

/// # Safety
/// `h` must be null or a live handle, released once.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_export_free(h: *mut UoSheetExport) {
    if !h.is_null() {
        // SAFETY: the caller guarantees `h` came from uo_sheet_export_open and is released once.
        drop(unsafe { Box::from_raw(h) });
    }
}

/// Adds a TrueType font to the PDF exports of the handle (`flags`: 1 bold, 2 italic; `name`: the base name in the PDF, empty =
/// `Font<i>`). Both buffers are consumed. Status 0, 5 (more than 512 fonts, a name that is not UTF-8) or 11. The program itself is
/// checked when a PDF is written (status 5 then).
///
/// # Safety
/// `h` must be null or a live handle; `ptr`/`len` and `nptr`/`nlen` must each come from one call to `uo_alloc_bytes(len)` (or be
/// null with length 0), filled and not consumed yet.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_export_add_font(
    h: *mut UoSheetExport,
    ptr: *mut u8,
    len: usize,
    flags: u32,
    nptr: *mut u8,
    nlen: usize,
) -> i32 {
    // SAFETY: the caller guarantees both buffers came from uo_alloc_bytes and are filled.
    let (data, name) = unsafe { (take_bytes(ptr, len), take_bytes(nptr, nlen)) };
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(h) = (unsafe { h.as_mut() }) else { return NULL_HANDLE };
    let Ok(name) = String::from_utf8(name) else { return BAD_ARG };
    if h.fonts.len() >= MAX_FONTS {
        return BAD_ARG;
    }
    h.fonts.push(PdfFont {
        bytes: Arc::from(data),
        bold: flags & 1 != 0,
        italic: flags & 2 != 0,
        name: (!name.is_empty()).then_some(name),
    });
    OK
}

/// Drops the fonts of the handle.
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_export_clear_fonts(h: *mut UoSheetExport) {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    if let Some(h) = unsafe { h.as_mut() } {
        h.fonts = Vec::new();
    }
}

/// Gives the PDF exports the CJK slice table (`cjk-slices.bin`, consumed): the script fallback then asks for the slice of a
/// character (`"Noto Sans JP#12"`, a font given with that `name`). An empty buffer drops it. Status 0, 5 (not a slice table) or 11.
///
/// # Safety
/// `h` must be null or a live handle; `ptr`/`len` must come from one call to `uo_alloc_bytes(len)` (or be null with length 0),
/// filled and not consumed yet.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_export_set_cjk_slices(h: *mut UoSheetExport, ptr: *mut u8, len: usize) -> i32 {
    // SAFETY: the caller guarantees the buffer came from uo_alloc_bytes and is filled.
    let data = unsafe { take_bytes(ptr, len) };
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(h) = (unsafe { h.as_mut() }) else { return NULL_HANDLE };
    if data.is_empty() {
        h.cjk = None;
        return OK;
    }
    match uo_fonts::cjk_slices::CjkSliceTable::parse(&data) {
        Ok(t) => {
            h.cjk = Some(Arc::new(t));
            OK
        }
        Err(_) => BAD_ARG,
    }
}

/// The families the last PDF run of `h` asked for and its fonts lacked (Excel's script fallback, the drawings' PowerPoint one),
/// one `family\t0` (regular) or `family\t1` (bold) line each, in UTF-8 (status 0; 11 for a null handle). The browser fetches the
/// open script substitutes among them and exports again (record `uo-xlsx.md` "Script fallback in the PDF").
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_export_wanted(h: *mut UoSheetExport) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(h) = (unsafe { h.as_ref() }) else { return buf(NULL_HANDLE, Vec::new()) };
    buf(OK, crate::buf::wanted_lines(&h.wanted))
}

/// Exports the workbook of `h` as `format` (`EXPORT_*`) with the options blob (module header); the blob is consumed.
///
/// # Safety
/// `h` must be null or a live handle; `optr`/`olen` must come from one call to `uo_alloc_bytes(olen)` (or be null with length 0),
/// filled and not consumed yet.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_sheet_export_run(h: *mut UoSheetExport, format: u32, optr: *mut u8, olen: usize) -> *mut UoBuf {
    // SAFETY: the caller guarantees the buffer came from uo_alloc_bytes(olen) and is filled.
    let blob = unsafe { take_bytes(optr, olen) };
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(h) = (unsafe { h.as_mut() }) else { return buf(NULL_HANDLE, Vec::new()) };
    let o = match parse(&blob, h.trusted) {
        Ok(o) => o,
        Err(what) => return buf(BAD_ARG, format!("options: {what}").into_bytes()),
    };
    match run(h, format, o) {
        Ok(bytes) => buf(OK, bytes),
        Err((status, msg)) => buf(status, msg.into_bytes()),
    }
}

fn run(h: &mut UoSheetExport, format: u32, o: Parsed) -> Result<Vec<u8>, (i32, String)> {
    let book = &mut h.book;
    let done = |r: Result<Vec<u8>, ExportError>| r.map_err(|e| (status_of(&e), e.to_string()));
    let text = |r: Result<String, ExportError>| done(r.map(String::into_bytes));
    match format {
        EXPORT_CSV => text(export::to_csv(book, &CsvOptions { base: o.base, delimiter: o.delimiter })),
        EXPORT_TSV => text(export::to_tsv(book, &o.base)),
        EXPORT_ODS => done(export::to_ods(book, &o.base)),
        EXPORT_XML2003 => text(export::to_xml2003(book, &o.base)),
        EXPORT_HTML => text(export::to_html(book, &HtmlOptions { base: o.base, full_document: o.full_document })),
        EXPORT_MARKDOWN => text(export::to_markdown(book, &o.base)),
        EXPORT_PDF => {
            // the fonts are shared (`Arc`), not copied, per export
            let fonts = h.fonts.clone();
            let wanted = Wanted::default();
            let out = done(export::to_pdf(
                book,
                &PdfOptions {
                    base: o.base,
                    fonts,
                    margin_pt: o.margin_pt,
                    pagination: o.pagination,
                    print: o.print,
                    cjk_slices: h.cjk.clone(),
                    wanted: Some(wanted.clone()),
                    frozen_notdef: false,
                },
            ));
            h.wanted = wanted.take();
            out
        }
        _ => Err((BAD_ARG, format!("unknown format {format}"))),
    }
}

/// What the options blob carries.
struct Parsed {
    base: ExportOptions,
    delimiter: Option<String>,
    full_document: bool,
    margin_pt: Option<f64>,
    pagination: Pagination,
    print: PrintOptions,
}

/// A little-endian reader of the options blob.
struct Rd<'a> {
    b: &'a [u8],
    at: usize,
}

impl<'a> Rd<'a> {
    fn take(&mut self, n: usize) -> Result<&'a [u8], &'static str> {
        let end = self.at.checked_add(n).filter(|e| *e <= self.b.len()).ok_or("truncated")?;
        let s = &self.b[self.at..end];
        self.at = end;
        Ok(s)
    }

    fn u8(&mut self) -> Result<u8, &'static str> {
        Ok(self.take(1)?[0])
    }

    fn u32(&mut self) -> Result<u32, &'static str> {
        let s = self.take(4)?;
        Ok(u32::from_le_bytes([s[0], s[1], s[2], s[3]]))
    }

    fn i32(&mut self) -> Result<i32, &'static str> {
        let s = self.take(4)?;
        Ok(i32::from_le_bytes([s[0], s[1], s[2], s[3]]))
    }

    fn f64(&mut self) -> Result<f64, &'static str> {
        let s = self.take(8)?;
        let mut a = [0u8; 8];
        a.copy_from_slice(s);
        Ok(f64::from_le_bytes(a))
    }

    fn str(&mut self) -> Result<Option<String>, &'static str> {
        let n = self.u32()?;
        if n == u32::MAX {
            return Ok(None);
        }
        let s = self.take(usize::try_from(n).map_err(|_| "string length")?)?;
        std::str::from_utf8(s).map(|s| Some(s.to_owned())).map_err(|_| "a string is not UTF-8")
    }

    fn text(&mut self) -> Result<String, &'static str> {
        self.str()?.ok_or("a null name")
    }

    fn names<const N: usize>(&mut self) -> Result<[String; N], &'static str> {
        let mut v: [String; N] = std::array::from_fn(|_| String::new());
        for s in &mut v {
            *s = self.text()?;
        }
        Ok(v)
    }
}

fn locale(r: &mut Rd<'_>) -> Result<FormatLocale, &'static str> {
    let decimal = r.text()?;
    let group = r.text()?;
    let months_short = r.names::<12>()?;
    let months_long = r.names::<12>()?;
    let days_short = r.names::<7>()?;
    let days_long = r.names::<7>()?;
    let ampm = r.names::<2>()?;
    let n = r.u32()?;
    // each built-in takes at least 8 bytes of the blob: a count past what remains is a damaged blob, not an allocation
    if usize::try_from(n).map_err(|_| "built-ins")?.saturating_mul(8) > r.b.len().saturating_sub(r.at) {
        return Err("built-ins");
    }
    let mut builtins = Vec::new();
    for _ in 0..n {
        let id = r.u32()?;
        builtins.push((id, r.text()?));
    }
    let sys_date = r.str()?;
    let sys_time = r.str()?;
    Ok(FormatLocale { decimal, group, months_short, months_long, days_short, days_long, ampm, builtins, sys_date, sys_time })
}

fn parse(blob: &[u8], trusted: bool) -> Result<Parsed, &'static str> {
    let mut r = Rd { b: blob, at: 0 };
    if r.u32()? != 1 {
        return Err("version");
    }
    let index = r.i32()?;
    let name = r.str()?;
    let sheet = match (index, name) {
        (i, _) if i >= 0 => SheetChoice::Index(f64::from(i)),
        (-1, Some(n)) => SheetChoice::Name(n),
        (-1, None) => SheetChoice::Default,
        _ => return Err("sheet index"),
    };
    let delimiter = r.str()?.filter(|d| !d.is_empty());
    if delimiter.as_ref().is_some_and(|d| d.len() > MAX_DELIMITER) {
        return Err("delimiter");
    }
    let full_document = r.u8()? != 0;
    let pagination = match r.u8()? {
        0 => Pagination::Excel,
        1 => Pagination::Converter,
        _ => return Err("pagination"),
    };
    let margin = r.f64()?;
    let margin_pt = if margin.is_nan() {
        None
    } else if margin.is_finite() && margin >= 0.0 {
        Some(margin)
    } else {
        return Err("margin");
    };
    let paper = r.u32()?;
    let now = r.f64()?;
    if !now.is_finite() {
        // wasm32 has no clock: `uo_xlsx` would read `SystemTime::now()`, which traps
        return Err("now");
    }
    let file_name = r.str()?.filter(|s| !s.is_empty());
    let file_path = r.str()?.filter(|s| !s.is_empty());
    let max_pages = r.u32()?;
    let locale = match r.u8()? {
        0 => None,
        1 => Some(locale(&mut r)?),
        _ => return Err("locale"),
    };
    if r.at != blob.len() {
        return Err("trailing bytes");
    }
    let limits = ExportLimits { max_grid_cells: if trusted { ExportLimits::default().max_grid_cells } else { UNTRUSTED_GRID_CELLS } };
    let print = PrintOptions {
        now: Some(now),
        file_name,
        file_path,
        default_margins: None,
        default_paper: (paper != 0).then_some(paper),
        max_pages: if max_pages != 0 { Some(max_pages) } else { (!trusted).then_some(UNTRUSTED_MAX_PAGES) },
    };
    Ok(Parsed { base: ExportOptions { sheet, locale, limits }, delimiter, full_document, margin_pt, pagination, print })
}

/// Live bytes of the module's allocator (the M4 test of `tests/sheet_export.test.mjs`; the `count` feature).
#[cfg(feature = "count")]
#[unsafe(no_mangle)]
pub extern "C" fn uo_sheet_export_live_bytes() -> u64 {
    uo_alloc::global_stats().1
}
