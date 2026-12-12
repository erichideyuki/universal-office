//! The Sheet exporters of the C ABI (record uo-bindings.md, "Sheet .NET facade"): contract (null pointers, short struct,
//! unknown format, bad margin, fonts), every format byte-for-byte equal to calling `uo_xlsx::export` directly (`.xlsx` and
//! `.xls`, trusted and untrusted), the sheet by index and by name, the CSV delimiter, the host culture, cancellation, hostile
//! input, the untrusted grid limit, the native digests the C# facade also checks
//! (`tests/parity/sheet-export-native.tsv`) and the memory gate M1.
//!
//! `UO_BLESS=1` rewrites `tests/parity/sheet-export-native.tsv`.

#![cfg(all(not(target_arch = "wasm32"), feature = "sheet"))] // native only, as the crate
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)] // test harness

use std::path::{Path, PathBuf};
use std::sync::Arc;

use uo_alloc::assert_no_leak_global;
use uo_ffi::pipeline::{UoErrorInfo, code, uo_last_error, uo_last_error_clear};
use uo_ffi::sheet::XLSX_TRUSTED;
use uo_ffi::sheet_export::{
    EXPORT_CSV, EXPORT_FULL_DOCUMENT, EXPORT_HTML, EXPORT_MARKDOWN, EXPORT_ODS, EXPORT_PAGINATION_CONVERTER, EXPORT_PAGINATION_EXCEL,
    EXPORT_PDF, EXPORT_TSV, EXPORT_XML2003, FONT_BOLD, FONT_ITALIC, UoPdfFont, UoXlsxExportOptions, uo_xlsx_export,
};
use uo_ffi::{UoBuf, uo_buf_free, uo_buf_len, uo_buf_ptr, uo_cancel_free, uo_cancel_new, uo_cancel_raise};
use uo_numfmt::FormatLocale;
use uo_xlsx::book::ReadLimits;
use uo_xlsx::export::{
    self, CsvOptions, ExportLimits, ExportOptions, HtmlOptions, Pagination, PdfFont, PdfOptions, PrintOptions, SheetChoice,
};
use uo_xlsx::rules::SheetRules;

/// The tests read the global live bytes: one at a time.
static SERIAL: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn raise(k: *mut uo_ffi::UoCancel) {
    // SAFETY: a live flag from `uo_cancel_new`.
    unsafe { uo_cancel_raise(k) };
}

fn release(k: *mut uo_ffi::UoCancel) {
    // SAFETY: a live flag from `uo_cancel_new`, released once.
    unsafe { uo_cancel_free(k) };
}

fn serial() -> std::sync::MutexGuard<'static, ()> {
    SERIAL.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn workbooks_dir() -> PathBuf {
    repo().join("core/crates/uo-xlsx/tests/captures/workbooks")
}

fn demo() -> Vec<u8> {
    std::fs::read(repo().join("sheet/samples/demo.xlsx")).unwrap()
}

fn sheets_book() -> Vec<u8> {
    std::fs::read(workbooks_dir().join("export/ex-sheets.xlsx")).unwrap()
}

fn xls_files() -> Vec<(String, Vec<u8>)> {
    ["a-cells.xls", "c-styles.xls", "biff5-merge.xls", "smoke.xls"]
        .iter()
        .map(|n| ((*n).to_owned(), std::fs::read(workbooks_dir().join("xls").join(n)).unwrap()))
        .collect()
}

fn digest(bytes: &[u8]) -> String {
    let h = uo_testkit::stream::hex(&uo_testkit::sha256::sha256(bytes));
    format!("{}:{}", bytes.len(), &h[..32])
}

const FORMATS: [(u32, &str); 7] = [
    (EXPORT_CSV, "csv"),
    (EXPORT_TSV, "tsv"),
    (EXPORT_ODS, "ods"),
    (EXPORT_XML2003, "xml2003"),
    (EXPORT_HTML, "html"),
    (EXPORT_MARKDOWN, "markdown"),
    (EXPORT_PDF, "pdf"),
];

// ───────────────────────────── the request, as ABI and as direct call ─────────────────────────────

/// The four Carlito faces (the open metric-compatible Calibri), as the C# tests load them.
fn carlito() -> Vec<(Arc<[u8]>, bool, bool)> {
    let dir = repo().join("shared/fonts/files");
    [("regular", false, false), ("bold", true, false), ("italic", false, true), ("bolditalic", true, true)]
        .iter()
        .map(|(n, b, i)| (Arc::from(std::fs::read(dir.join(format!("carlito-{n}.ttf"))).unwrap()), *b, *i))
        .collect()
}

#[derive(Clone, Default)]
struct Req {
    trusted: bool,
    sheet_index: Option<i32>,
    sheet_name: Option<String>,
    delimiter: Option<String>,
    full_document: bool,
    host_locale: Vec<u8>,
    margin_pt: Option<f64>,
    fonts: bool,
    /// `EXPORT_PAGINATION_*` (the digests and the margin rows use the converter's grid).
    pagination: u32,
    now: Option<f64>,
    file_name: Option<String>,
    max_pages: u32,
}

/// A host-locale blob, version 1: en-US.
fn en_us_blob() -> Vec<u8> {
    let mut b = 1u32.to_le_bytes().to_vec();
    let put = |b: &mut Vec<u8>, s: &str| {
        b.extend_from_slice(&u32::try_from(s.len()).unwrap().to_le_bytes());
        b.extend_from_slice(s.as_bytes());
    };
    for s in ["en-US", ".", ",", "/", ":", "AM", "PM", "M/d/yyyy", "h:mm tt", "$", ","] {
        put(&mut b, s);
    }
    b.extend_from_slice(&[0, 0, 0, 0]);
    for n in [
        "January",
        "February",
        "March",
        "April",
        "May",
        "June",
        "July",
        "August",
        "September",
        "October",
        "November",
        "December",
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "May",
        "Jun",
        "Jul",
        "Aug",
        "Sep",
        "Oct",
        "Nov",
        "Dec",
        "Sunday",
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
        "Sun",
        "Mon",
        "Tue",
        "Wed",
        "Thu",
        "Fri",
        "Sat",
    ] {
        put(&mut b, n);
    }
    b
}

/// The ABI call. `cancel` may be null.
fn abi(data: &[u8], format: u32, r: &Req, cancel: *const uo_ffi::UoCancel) -> Result<Vec<u8>, i32> {
    let faces = if r.fonts { carlito() } else { Vec::new() };
    let list: Vec<UoPdfFont> = faces
        .iter()
        .map(|(b, bold, italic)| UoPdfFont {
            data: b.as_ptr(),
            len: b.len(),
            flags: (u32::from(*bold) * FONT_BOLD) | (u32::from(*italic) * FONT_ITALIC),
            name: std::ptr::null(),
            name_len: 0,
        })
        .collect();
    let name = r.sheet_name.clone().unwrap_or_default();
    let delim = r.delimiter.clone().unwrap_or_default();
    let file = r.file_name.clone().unwrap_or_default();
    let o = UoXlsxExportOptions {
        size: u32::try_from(size_of::<UoXlsxExportOptions>()).unwrap(),
        flags: (u32::from(r.trusted) * XLSX_TRUSTED) | (u32::from(r.full_document) * EXPORT_FULL_DOCUMENT),
        sheet_index: r.sheet_index.unwrap_or(-1),
        sheet_name: if r.sheet_name.is_some() { name.as_ptr() } else { std::ptr::null() },
        sheet_name_len: name.len(),
        delimiter: if r.delimiter.is_some() { delim.as_ptr() } else { std::ptr::null() },
        delimiter_len: delim.len(),
        host_locale: r.host_locale.as_ptr(),
        host_locale_len: r.host_locale.len(),
        margin_pt: r.margin_pt.unwrap_or(f64::NAN),
        fonts: if list.is_empty() { std::ptr::null() } else { list.as_ptr() },
        font_count: list.len(),
        pagination: r.pagination,
        default_paper: 0,
        now: r.now.unwrap_or(f64::NAN),
        file_name: if r.file_name.is_some() { file.as_ptr() } else { std::ptr::null() },
        file_name_len: file.len(),
        file_path: std::ptr::null(),
        file_path_len: 0,
        max_pages: r.max_pages,
        reserved: 0,
    };
    call(data, format, &o, cancel)
}

fn call(data: &[u8], format: u32, o: &UoXlsxExportOptions, cancel: *const uo_ffi::UoCancel) -> Result<Vec<u8>, i32> {
    let mut out: *mut UoBuf = std::ptr::null_mut();
    // SAFETY: readable data, valid options (every pointer outlives the call), writable output.
    let s = unsafe { uo_xlsx_export(data.as_ptr(), data.len(), format, o, cancel, &raw mut out) };
    take(s, out)
}

fn base_options() -> UoXlsxExportOptions {
    UoXlsxExportOptions {
        size: u32::try_from(size_of::<UoXlsxExportOptions>()).unwrap(),
        flags: XLSX_TRUSTED,
        sheet_index: -1,
        sheet_name: std::ptr::null(),
        sheet_name_len: 0,
        delimiter: std::ptr::null(),
        delimiter_len: 0,
        host_locale: std::ptr::null(),
        host_locale_len: 0,
        margin_pt: f64::NAN,
        fonts: std::ptr::null(),
        font_count: 0,
        pagination: EXPORT_PAGINATION_EXCEL,
        default_paper: 0,
        now: f64::NAN,
        file_name: std::ptr::null(),
        file_name_len: 0,
        file_path: std::ptr::null(),
        file_path_len: 0,
        max_pages: 0,
        reserved: 0,
    }
}

fn last_error(status: i32) -> i32 {
    let mut info = UoErrorInfo::default();
    // SAFETY: `info` is writable.
    assert_eq!(unsafe { uo_last_error(&raw mut info) }, status);
    assert!(info.message_len > 0, "status {status} without a message");
    uo_last_error_clear();
    status
}

/// A buffer taken as bytes and released; on a failure the last error must say something.
fn take(status: i32, out: *mut UoBuf) -> Result<Vec<u8>, i32> {
    if status != code::OK {
        assert!(out.is_null(), "an output on failure {status}");
        return Err(last_error(status));
    }
    // SAFETY: a live buffer, released once.
    unsafe {
        let v = std::slice::from_raw_parts(uo_buf_ptr(out), uo_buf_len(out)).to_vec();
        uo_buf_free(out);
        Ok(v)
    }
}

/// The same request through `uo_xlsx::export` directly (`.xls` through `export::open`'s own conversion).
fn direct(data: &[u8], format: u32, r: &Req) -> Vec<u8> {
    let mut book = export::open(data, ReadLimits::default(), SheetRules::default()).unwrap();
    let sheet = match (&r.sheet_index, &r.sheet_name) {
        (Some(i), _) => SheetChoice::Index(f64::from(*i)),
        (None, Some(n)) => SheetChoice::Name(n.clone()),
        _ => SheetChoice::Default,
    };
    let locale: Option<FormatLocale> = if r.host_locale.is_empty() { None } else { Some(en_us_format()) };
    let base = ExportOptions { sheet, locale, limits: ExportLimits::default() };
    let text = |s: Result<String, export::ExportError>| s.unwrap().into_bytes();
    match format {
        EXPORT_CSV => text(export::to_csv(&mut book, &CsvOptions { base, delimiter: r.delimiter.clone() })),
        EXPORT_TSV => text(export::to_tsv(&mut book, &base)),
        EXPORT_ODS => export::to_ods(&mut book, &base).unwrap(),
        EXPORT_XML2003 => text(export::to_xml2003(&mut book, &base)),
        EXPORT_HTML => text(export::to_html(&mut book, &HtmlOptions { base, full_document: r.full_document })),
        EXPORT_MARKDOWN => text(export::to_markdown(&mut book, &base)),
        EXPORT_PDF => {
            let fonts = carlito().into_iter().map(|(bytes, bold, italic)| PdfFont { bytes, bold, italic, name: None }).collect();
            let pagination = if r.pagination == EXPORT_PAGINATION_CONVERTER { Pagination::Converter } else { Pagination::Excel };
            let print = PrintOptions { now: r.now, file_name: r.file_name.clone(), ..PrintOptions::default() };
            export::to_pdf(&mut book, &PdfOptions { base, fonts, margin_pt: r.margin_pt, pagination, print, ..PdfOptions::default() })
                .unwrap()
        }
        _ => unreachable!(),
    }
}

/// The format locale the en-US blob stands for (what `sheet_locale::parse` hands the export).
fn en_us_format() -> FormatLocale {
    uo_ffi::sheet_locale::parse(&en_us_blob()).unwrap().format
}

fn req(trusted: bool) -> Req {
    Req { trusted, fonts: true, pagination: EXPORT_PAGINATION_CONVERTER, ..Req::default() }
}

// ───────────────────────────── contract ─────────────────────────────

#[test]
fn the_struct_layouts_are_the_documented_ones() {
    if size_of::<usize>() == 8 {
        assert_eq!(size_of::<UoXlsxExportOptions>(), 144);
        assert_eq!(std::mem::offset_of!(UoXlsxExportOptions, font_count), 80);
        assert_eq!(std::mem::offset_of!(UoXlsxExportOptions, pagination), 88);
        assert_eq!(std::mem::offset_of!(UoXlsxExportOptions, now), 96);
        assert_eq!(std::mem::offset_of!(UoXlsxExportOptions, file_name), 104);
        assert_eq!(std::mem::offset_of!(UoXlsxExportOptions, file_path), 120);
        assert_eq!(std::mem::offset_of!(UoXlsxExportOptions, max_pages), 136);
        assert_eq!(std::mem::offset_of!(UoXlsxExportOptions, sheet_name), 16);
        assert_eq!(std::mem::offset_of!(UoXlsxExportOptions, delimiter), 32);
        assert_eq!(std::mem::offset_of!(UoXlsxExportOptions, host_locale), 48);
        assert_eq!(std::mem::offset_of!(UoXlsxExportOptions, margin_pt), 64);
        assert_eq!(std::mem::offset_of!(UoXlsxExportOptions, fonts), 72);
        assert_eq!(size_of::<UoPdfFont>(), 40);
        assert_eq!(std::mem::offset_of!(UoPdfFont, name), 24);
    }
}

#[test]
fn bad_arguments_are_refused_with_a_status_and_a_message_and_never_crash() {
    let _s = serial();
    let data = demo();
    let ok = base_options();
    // SAFETY: readable data, valid or deliberately null options, outputs writable or null as stated.
    unsafe {
        let mut out: *mut UoBuf = std::ptr::null_mut();
        // null output
        assert_eq!(
            uo_xlsx_export(data.as_ptr(), data.len(), EXPORT_CSV, &raw const ok, std::ptr::null(), std::ptr::null_mut()),
            code::ARGUMENT
        );
        last_error(code::ARGUMENT);
        // null options
        let s = uo_xlsx_export(data.as_ptr(), data.len(), EXPORT_CSV, std::ptr::null(), std::ptr::null(), &raw mut out);
        assert_eq!(take(s, out), Err(code::ARGUMENT));
        // null data with a length
        let s = uo_xlsx_export(std::ptr::null(), 10, EXPORT_CSV, &raw const ok, std::ptr::null(), &raw mut out);
        assert_eq!(take(s, out), Err(code::ARGUMENT));
        // an empty input is not a workbook
        let s = uo_xlsx_export(std::ptr::null(), 0, EXPORT_CSV, &raw const ok, std::ptr::null(), &raw mut out);
        assert_eq!(take(s, out), Err(code::INVALID_DATA));
    }
    // short struct
    let mut o = base_options();
    o.size = u32::try_from(std::mem::offset_of!(UoXlsxExportOptions, host_locale) - 1).unwrap();
    assert_eq!(call(&data, EXPORT_CSV, &o, std::ptr::null()), Err(code::ARGUMENT));
    o.size = 0;
    assert_eq!(call(&data, EXPORT_CSV, &o, std::ptr::null()), Err(code::ARGUMENT));
    // unknown format
    for f in [7, 100, u32::MAX] {
        assert_eq!(call(&data, f, &ok, std::ptr::null()), Err(code::ARGUMENT_OUT_OF_RANGE));
    }
    // margins (the PDF fonts are not even reached)
    for m in [-1.0, f64::INFINITY, f64::NEG_INFINITY] {
        let mut o = base_options();
        o.margin_pt = m;
        assert_eq!(call(&data, EXPORT_PDF, &o, std::ptr::null()), Err(code::ARGUMENT), "margin {m}");
    }
    // a PDF without fonts
    assert_eq!(call(&data, EXPORT_PDF, &ok, std::ptr::null()), Err(code::ARGUMENT));
    // an old struct has no fonts either
    let mut o = base_options();
    o.size = u32::try_from(std::mem::offset_of!(UoXlsxExportOptions, margin_pt)).unwrap();
    assert_eq!(call(&data, EXPORT_PDF, &o, std::ptr::null()), Err(code::ARGUMENT));
    // too many fonts, null fonts, a font without data, a font that is not TrueType
    let f = UoPdfFont { data: [1u8].as_ptr(), len: 1, flags: 0, name: std::ptr::null(), name_len: 0 };
    let many = vec![f; 65];
    let mut o = base_options();
    o.fonts = many.as_ptr();
    o.font_count = many.len();
    assert_eq!(call(&data, EXPORT_PDF, &o, std::ptr::null()), Err(code::ARGUMENT));
    o.fonts = std::ptr::null();
    o.font_count = 1;
    assert_eq!(call(&data, EXPORT_PDF, &o, std::ptr::null()), Err(code::ARGUMENT));
    let none = UoPdfFont { data: std::ptr::null(), len: 5, ..f };
    o.fonts = &raw const none;
    assert_eq!(call(&data, EXPORT_PDF, &o, std::ptr::null()), Err(code::ARGUMENT));
    o.fonts = &raw const f;
    assert_eq!(call(&data, EXPORT_PDF, &o, std::ptr::null()), Err(code::ARGUMENT));
    // a delimiter over 16 bytes, one that is not UTF-8, a name that is not UTF-8, an index below -1, a bad host locale
    let long = [b';'; 17];
    let mut o = base_options();
    o.delimiter = long.as_ptr();
    o.delimiter_len = 17;
    assert_eq!(call(&data, EXPORT_CSV, &o, std::ptr::null()), Err(code::ARGUMENT));
    let bad = [0xFFu8, 0xFE];
    o.delimiter = bad.as_ptr();
    o.delimiter_len = 2;
    assert_eq!(call(&data, EXPORT_CSV, &o, std::ptr::null()), Err(code::ARGUMENT));
    let mut o = base_options();
    o.sheet_name = bad.as_ptr();
    o.sheet_name_len = 2;
    assert_eq!(call(&data, EXPORT_CSV, &o, std::ptr::null()), Err(code::ARGUMENT));
    let mut o = base_options();
    o.sheet_index = -2;
    assert_eq!(call(&data, EXPORT_CSV, &o, std::ptr::null()), Err(code::ARGUMENT_OUT_OF_RANGE));
    let mut o = base_options();
    o.host_locale = bad.as_ptr();
    o.host_locale_len = 2;
    assert_eq!(call(&data, EXPORT_CSV, &o, std::ptr::null()), Err(code::ARGUMENT));
    // a locale pointer of an old struct is ignored
    o.size = u32::try_from(std::mem::offset_of!(UoXlsxExportOptions, host_locale)).unwrap();
    assert!(call(&data, EXPORT_CSV, &o, std::ptr::null()).is_ok());
    // not a workbook
    assert_eq!(call(b"definitely not a workbook", EXPORT_CSV, &ok, std::ptr::null()), Err(code::INVALID_DATA));
}

// ───────────────────────────── behaviour ─────────────────────────────

#[test]
fn every_format_equals_the_direct_export_on_a_xlsx_trusted_and_untrusted() {
    let _s = serial();
    let data = demo();
    for trusted in [true, false] {
        for (f, name) in FORMATS {
            let got = abi(&data, f, &req(trusted), std::ptr::null()).unwrap_or_else(|e| panic!("{name}: status {e}"));
            assert!(!got.is_empty(), "{name}");
            assert_eq!(digest(&got), digest(&direct(&data, f, &req(trusted))), "{name} trusted={trusted}");
        }
    }
    let csv = String::from_utf8(abi(&data, EXPORT_CSV, &req(true), std::ptr::null()).unwrap()).unwrap();
    assert!(csv.contains(';') && csv.ends_with("\r\n"));
    let ods = abi(&data, EXPORT_ODS, &req(true), std::ptr::null()).unwrap();
    assert_eq!(&ods[..4], b"PK\x03\x04");
    assert_eq!(&ods[30..38], b"mimetype");
    assert!(abi(&data, EXPORT_PDF, &req(true), std::ptr::null()).unwrap().starts_with(b"%PDF-"));
}

#[test]
fn every_format_equals_the_direct_export_on_a_xls_trusted_and_untrusted() {
    let _s = serial();
    for (key, data) in xls_files() {
        for trusted in [true, false] {
            for (f, name) in FORMATS {
                let got = abi(&data, f, &req(trusted), std::ptr::null());
                if trusted {
                    let want = direct(&data, f, &req(true));
                    assert_eq!(digest(&got.unwrap()), digest(&want), "{key} {name}");
                } else {
                    // the untrusted path converts under the browser caps and reads the converted package: the output is the same
                    assert_eq!(digest(&got.unwrap()), digest(&direct(&data, f, &req(true))), "{key} {name} untrusted");
                }
            }
        }
    }
}

#[test]
fn the_sheet_is_picked_by_index_or_by_name_and_a_missing_one_is_out_of_range() {
    let _s = serial();
    let data = sheets_book();
    for (f, name) in FORMATS {
        for r in [
            Req { sheet_index: Some(0), ..req(true) },
            Req { sheet_index: Some(3), ..req(true) },
            Req { sheet_name: Some("Vis <4>".to_owned()), ..req(true) },
            Req { sheet_name: Some("Vis \"1\"".to_owned()), ..req(true) },
            req(true),
        ] {
            let got = abi(&data, f, &r, std::ptr::null()).unwrap();
            assert_eq!(digest(&got), digest(&direct(&data, f, &r)), "{name} {:?} {:?}", r.sheet_index, r.sheet_name);
        }
        for r in [
            Req { sheet_index: Some(6), ..req(true) },
            Req { sheet_index: Some(i32::MAX), ..req(true) },
            Req { sheet_name: Some("nope".to_owned()), ..req(true) },
            Req { sheet_name: Some(String::new()), ..req(true) },
        ] {
            assert_eq!(abi(&data, f, &r, std::ptr::null()), Err(code::ARGUMENT_OUT_OF_RANGE), "{name}");
        }
    }
    // the index wins over a name
    let both = Req { sheet_index: Some(0), sheet_name: Some("nope".to_owned()), ..req(true) };
    assert!(abi(&data, EXPORT_CSV, &both, std::ptr::null()).is_ok());
    // a workbook without sheets
    let none = std::fs::read(workbooks_dir().join("export/ex-nosheets.xlsx")).unwrap();
    let s = abi(&none, EXPORT_CSV, &req(true), std::ptr::null());
    assert!(matches!(s, Err(code::INVALID_OPERATION | code::INVALID_DATA)), "{s:?}");
}

#[test]
fn the_csv_delimiter_the_full_document_flag_the_margin_and_the_host_culture_reach_the_exporters() {
    let _s = serial();
    let data = demo();
    let comma = Req { delimiter: Some(",".to_owned()), ..req(true) };
    let got = abi(&data, EXPORT_CSV, &comma, std::ptr::null()).unwrap();
    assert_eq!(digest(&got), digest(&direct(&data, EXPORT_CSV, &comma)));
    assert_ne!(digest(&got), digest(&abi(&data, EXPORT_CSV, &req(true), std::ptr::null()).unwrap()));
    let tab = Req { delimiter: Some("\u{2192}".to_owned()), ..req(true) };
    assert_eq!(abi(&data, EXPORT_CSV, &tab, std::ptr::null()).unwrap(), direct(&data, EXPORT_CSV, &tab));
    let full = Req { full_document: true, ..req(true) };
    let html = abi(&data, EXPORT_HTML, &full, std::ptr::null()).unwrap();
    assert!(String::from_utf8(html.clone()).unwrap().contains("<!DOCTYPE html>"));
    assert_eq!(html, direct(&data, EXPORT_HTML, &full));
    assert!(!String::from_utf8(abi(&data, EXPORT_HTML, &req(true), std::ptr::null()).unwrap()).unwrap().contains("<!DOCTYPE"));
    let margin = Req { margin_pt: Some(72.0), ..req(true) };
    let pdf = abi(&data, EXPORT_PDF, &margin, std::ptr::null()).unwrap();
    assert_eq!(pdf, direct(&data, EXPORT_PDF, &margin));
    assert_ne!(pdf, abi(&data, EXPORT_PDF, &req(true), std::ptr::null()).unwrap());
    assert!(abi(&data, EXPORT_PDF, &Req { margin_pt: Some(0.0), ..req(true) }, std::ptr::null()).is_ok());
    // the host culture changes the display of numbers and dates
    for (f, name) in [(EXPORT_CSV, "csv"), (EXPORT_HTML, "html"), (EXPORT_MARKDOWN, "markdown")] {
        let en = Req { host_locale: en_us_blob(), ..req(true) };
        let got = abi(&data, f, &en, std::ptr::null()).unwrap();
        assert_eq!(digest(&got), digest(&direct(&data, f, &en)), "{name}");
        assert_ne!(digest(&got), digest(&direct(&data, f, &req(true))), "{name}: en-US shows what pt-BR does not");
    }
}

#[test]
fn a_raised_flag_cancels_before_the_work_and_without_the_flag_the_same_call_works() {
    let _s = serial();
    let data = demo();
    let k = uo_cancel_new();
    raise(k);
    for (f, name) in FORMATS {
        assert_eq!(abi(&data, f, &req(true), k), Err(code::CANCELLED), "{name}");
    }
    release(k);
    let k = uo_cancel_new();
    assert!(abi(&data, EXPORT_CSV, &req(true), k).is_ok());
    release(k);
}

#[test]
fn garbage_and_damaged_input_is_refused_or_exported_never_a_crash() {
    let _s = serial();
    let data = std::fs::read(workbooks_dir().join("x1/x1-0000.xlsx")).unwrap();
    let xls = std::fs::read(workbooks_dir().join("xls/a-cells.xls")).unwrap();
    for (f, _) in FORMATS {
        for trusted in [true, false] {
            let r = req(trusted);
            for src in [&data, &xls] {
                for cut in [0, 1, 4, 22, src.len() / 4, src.len() / 2, src.len() - 3] {
                    let _ = abi(&src[..cut], f, &r, std::ptr::null());
                }
                let mut bits = src.clone();
                for i in (0..bits.len()).step_by(bits.len() / 24 + 1) {
                    bits[i] ^= 0x5A;
                }
                let _ = abi(&bits, f, &r, std::ptr::null());
            }
            let noise: Vec<u8> = (0..4096u32).map(|i| (i.wrapping_mul(2_654_435_761) >> 13) as u8).collect();
            assert!(abi(&noise, f, &r, std::ptr::null()).is_err());
            // the Compound File signature of a `.xls` and nothing else
            let mut ole = vec![0u8; 600];
            ole[..8].copy_from_slice(&[0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]);
            assert!(abi(&ole, f, &r, std::ptr::null()).is_err());
        }
    }
}

/// `ex-merge.xlsx` with the first sheet's merges replaced by `merge`.
fn with_merge(merge: &str) -> Vec<u8> {
    let src = std::fs::read(workbooks_dir().join("export/ex-merge.xlsx")).unwrap();
    let entries = uo_opc::zip::read(&src, 1000).unwrap();
    let mut files: Vec<(String, Vec<u8>)> = Vec::new();
    for e in &entries {
        let mut data = uo_opc::flate::inflate_raw(e.compressed(&src), Some(e.size), 1 << 26).unwrap();
        if e.name == "xl/worksheets/sheet1.xml" {
            let xml = String::from_utf8(data).unwrap();
            let from = xml.find("<mergeCells").unwrap();
            let to = xml.find("</mergeCells>").unwrap() + "</mergeCells>".len();
            data = format!("{}<mergeCells count=\"1\"><mergeCell ref=\"{merge}\"/></mergeCells>{}", &xml[..from], &xml[to..]).into_bytes();
        }
        files.push((e.name.clone(), data));
    }
    uo_opc::zip::write(files.iter().map(|(n, d)| (n.as_str(), d.as_slice())), uo_opc::zip::WriteOptions::default()).unwrap()
}

#[test]
fn a_merge_over_the_grid_cap_is_refused_with_limit_exceeded_and_the_untrusted_cap_is_lower() {
    let _s = serial();
    let all = with_merge("A1:XFD1048576");
    // the dense formats (ODS included: one table cell per position) walk used rows x used columns, merges included: they
    // must refuse; SpreadsheetML writes the merge as an attribute over the cells that exist, a small output
    let dense = |f: u32| [EXPORT_CSV, EXPORT_TSV, EXPORT_ODS, EXPORT_HTML, EXPORT_MARKDOWN, EXPORT_PDF].contains(&f);
    for (f, name) in FORMATS {
        for trusted in [true, false] {
            match abi(&all, f, &req(trusted), std::ptr::null()) {
                Err(e) => assert!(dense(f) && e == code::LIMIT_EXCEEDED, "{name} trusted={trusted}: {e}"),
                Ok(out) => assert!(!dense(f) && out.len() < (1 << 20), "{name} trusted={trusted}: {} bytes", out.len()),
            }
        }
    }
    // 26 columns x 1,048,576 rows = 27 M cells: over the untrusted cap (2^24), under the trusted one (2^28)
    let wide = with_merge("A1:Z1048576");
    for (f, name) in FORMATS.into_iter().filter(|(f, _)| dense(*f)) {
        assert_eq!(abi(&wide, f, &req(false), std::ptr::null()), Err(code::LIMIT_EXCEEDED), "{name} untrusted");
    }
    // the ordinary merges of the fixture export in both modes
    let ok = std::fs::read(workbooks_dir().join("export/ex-merge.xlsx")).unwrap();
    for trusted in [true, false] {
        assert!(abi(&ok, EXPORT_HTML, &req(trusted), std::ptr::null()).is_ok());
    }
}

// ───────────────────────────── digests the C# facade checks ─────────────────────────────

/// Excel's print layout (record uo-xlsx.md "Print pagination — Excel measured (as built)") through the ABI: the default of a
/// struct that does not carry the print fields and of `pagination` 0, the date and file name of the header fields, the
/// page cap, and the refusals of the new fields.
#[test]
fn the_excel_pagination_is_the_default_and_its_fields_reach_the_exporter() {
    let _s = serial();
    let case = std::fs::read(repo().join("core/crates/uo-xlsx/tests/oracle/excel-print/in/hf-codes.xlsx")).unwrap();
    let excel = Req { pagination: EXPORT_PAGINATION_EXCEL, now: Some(46_351.45), file_name: Some("hf-codes.xlsx".into()), ..req(true) };
    let pdf = abi(&case, EXPORT_PDF, &excel, std::ptr::null()).unwrap();
    assert_eq!(digest(&pdf), digest(&direct(&case, EXPORT_PDF, &excel)));
    assert_ne!(digest(&pdf), digest(&abi(&case, EXPORT_PDF, &req(true), std::ptr::null()).unwrap()));
    // an 88-byte struct (fonts, no print fields): the Excel layout with the clock
    let faces = carlito();
    let list: Vec<UoPdfFont> = faces
        .iter()
        .map(|(b, bold, italic)| UoPdfFont {
            data: b.as_ptr(),
            len: b.len(),
            flags: (u32::from(*bold) * FONT_BOLD) | (u32::from(*italic) * FONT_ITALIC),
            name: std::ptr::null(),
            name_len: 0,
        })
        .collect();
    let mut o = base_options();
    o.fonts = list.as_ptr();
    o.font_count = list.len();
    o.size = 88;
    let data = demo();
    let old = call(&data, EXPORT_PDF, &o, std::ptr::null()).unwrap();
    assert_eq!(digest(&old), digest(&direct(&data, EXPORT_PDF, &Req { pagination: EXPORT_PAGINATION_EXCEL, ..req(true) })));
    // the refusals and the page cap
    o.size = u32::try_from(size_of::<UoXlsxExportOptions>()).unwrap();
    o.pagination = 2;
    assert_eq!(call(&data, EXPORT_PDF, &o, std::ptr::null()), Err(code::ARGUMENT_OUT_OF_RANGE));
    o.pagination = EXPORT_PAGINATION_EXCEL;
    o.now = f64::INFINITY;
    assert_eq!(call(&data, EXPORT_PDF, &o, std::ptr::null()), Err(code::ARGUMENT));
    o.now = f64::NAN;
    o.max_pages = 1;
    assert!(call(&data, EXPORT_PDF, &o, std::ptr::null()).is_ok());
    assert_eq!(abi(&case, EXPORT_PDF, &Req { max_pages: 1, ..excel }, std::ptr::null()), Err(code::LIMIT_EXCEEDED));
}

fn digest_path() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/parity/sheet-export-native.tsv")
}

/// `format\tdigest`: every format of `sheet/samples/demo.xlsx` (pt-BR, the four Carlito faces for the PDF, trusted), as the
/// native entry point produces them; the C# facade's tests compare against them. `UO_BLESS=1` rewrites the file.
#[test]
fn the_native_digests_of_the_demo_exports_are_the_committed_ones() {
    let _s = serial();
    let data = demo();
    let mut text = String::new();
    for (f, name) in FORMATS {
        text.push_str(&format!("{name}\t{}\n", digest(&abi(&data, f, &req(true), std::ptr::null()).unwrap())));
    }
    if std::env::var_os("UO_BLESS").is_some() {
        std::fs::write(digest_path(), &text).unwrap();
        return;
    }
    let committed = std::fs::read_to_string(digest_path()).unwrap_or_default().replace("\r\n", "\n");
    assert_eq!(
        text,
        committed,
        "the exports of demo.xlsx changed (UO_BLESS=1 cargo test -p uo-ffi --test sheet_export_abi rewrites {})",
        digest_path().display()
    );
}

// ───────────────────────────── memory ─────────────────────────────

/// M1: every format, ok, refused and cancelled, leaves the global live bytes as they were once the buffer is freed.
#[test]
fn m1_every_export_leaves_nothing_ok_refused_or_cancelled() {
    let _s = serial();
    let data = std::fs::read(workbooks_dir().join("x1/x1-0000.xlsx")).unwrap();
    let xls = std::fs::read(workbooks_dir().join("xls/a-cells.xls")).unwrap();
    let merge = with_merge("A1:Z1048576");
    let en = Req { host_locale: en_us_blob(), ..req(true) };
    let faces = carlito();
    drop(faces);
    let round = || {
        for (f, _) in FORMATS {
            drop(abi(&data, f, &req(true), std::ptr::null()));
            drop(abi(&data, f, &req(false), std::ptr::null()));
            drop(abi(&xls, f, &req(false), std::ptr::null()));
            drop(abi(&xls, f, &en, std::ptr::null()));
            // refused: damaged, missing sheet, grid cap, no fonts
            drop(abi(&data[..data.len() / 2], f, &req(true), std::ptr::null()));
            drop(abi(&data, f, &Req { sheet_index: Some(99), ..req(true) }, std::ptr::null()));
            drop(abi(&merge, f, &req(false), std::ptr::null()));
            drop(abi(&data, f, &Req { fonts: false, ..req(true) }, std::ptr::null()));
            drop(abi(&data, f, &Req { pagination: EXPORT_PAGINATION_EXCEL, ..req(false) }, std::ptr::null()));
            let k = uo_cancel_new();
            raise(k);
            drop(abi(&data, f, &req(true), k));
            release(k);
        }
    };
    // warm: lazily built process-wide tables
    round();
    let allocated = assert_no_leak_global(round);
    println!("M1: sheet exports {allocated} B allocated, 0 B left");
}
