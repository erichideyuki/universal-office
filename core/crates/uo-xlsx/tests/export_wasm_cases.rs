//! The native side of the parity of `uo-sheet-export.wasm` (record `core/docs/modules/uo-bindings.md` "Sheet export in the browser
//! (as built)"): a list of exports (workbook × format × options, refusals included) and the digest of what `uo_xlsx::export` writes
//! for each, called directly on a FRESH book per case. The list and the digests are `crates/uo-wasm/tests/parity/sheet-export-cases.tsv`;
//! `crates/uo-wasm/tests/sheet_export.test.mjs` runs every row through the wasm module (one handle per workbook, every case on it)
//! and compares with the same column, so the module's bytes equal the native bytes.
//!
//! The options mirror the module's (`uo-wasm` `src/sheet_export.rs`): untrusted by default (dense grid 2^24, 100,000 pages), Excel's
//! reading rules, `now` always given. `UO_BLESS=1` rewrites the file (the digests only move when an exporter changes).
//!
//! Run: `cargo test -p uo-xlsx --features export --test export_wasm_cases`.
#![cfg(feature = "export")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::path::{Path, PathBuf};
use std::sync::Arc;

use uo_numfmt::FormatLocale;
use uo_xlsx::book::{Book, ReadError, ReadLimits};
use uo_xlsx::export::{
    self, CsvOptions, ExportError, ExportLimits, ExportOptions, HtmlOptions, Pagination, PdfFont, PdfOptions, PrintOptions, SheetChoice,
};
use uo_xlsx::rules::SheetRules;

fn repo() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn cases_path() -> PathBuf {
    repo().join("core/crates/uo-wasm/tests/parity/sheet-export-cases.tsv")
}

fn digest(bytes: &[u8]) -> String {
    let h = uo_testkit::stream::hex(&uo_testkit::sha256::sha256(bytes));
    format!("{}:{}", bytes.len(), &h[..32])
}

/// The workbooks (repository paths).
fn workbooks() -> Vec<String> {
    let mut v: Vec<String> =
        ["demo", "showcase", "smoke", "gaps-smoke", "merge-smoke"].iter().map(|s| format!("sheet/samples/{s}.xlsx")).collect();
    let dir = |d: &str| {
        let mut f: Vec<String> = std::fs::read_dir(repo().join(d))
            .unwrap()
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .filter(|n| n.ends_with(".xlsx"))
            .map(|n| format!("{d}/{n}"))
            .collect();
        f.sort();
        f
    };
    let w = "core/crates/uo-xlsx/tests/captures/workbooks";
    v.extend(dir(&format!("{w}/export")));
    v.extend(dir(&format!("{w}/export-tests")));
    v.extend(dir(&format!("{w}/x1")).into_iter().take(6));
    v.extend(dir(&format!("{w}/dr1")).into_iter().take(4));
    v.extend(dir(&format!("{w}/paint1")).into_iter().take(2));
    let p = "core/crates/uo-xlsx/tests/oracle/excel-print";
    for n in ["hf-codes", "hf-oddeven-first", "titles", "breaks", "fit23", "papers", "sheets", "scale50", "areas", "default"] {
        v.push(format!("{p}/in/{n}.xlsx"));
    }
    for n in ["dr-chart-col", "dr-chart-pie", "dr-pic-two", "dr-shapes", "dr-hf-image", "dr-chartsheet", "dr-group-cxn", "dr-formats"] {
        v.push(format!("{p}/dr/in/{n}.xlsx"));
    }
    v
}

/// One case: `format` and the options as space-separated tokens (the Node test parses the same tokens):
/// `sheet=<i>`, `name=<hex UTF-8>`, `delim=<hex>`, `full`, `conv`, `margin=<pt>`, `paper=<code>`, `pages=<n>`, `locale=en`,
/// `fonts=carlito|liberation|none` (PDF; default carlito), `trusted`, `strict`, `now=<serial>`, `file=<hex>`, `path=<hex>`.
fn cases_of(wb: &str) -> Vec<(&'static str, String)> {
    let pdf_common = format!("now=45678.5 file={} path={}", hex("Book1.xlsx"), hex("C:\\Docs\\"));
    let mut c: Vec<(&'static str, String)> = vec![
        ("csv", String::new()),
        ("tsv", String::new()),
        ("ods", String::new()),
        ("xml2003", String::new()),
        ("html", "full".to_owned()),
        ("markdown", String::new()),
        ("pdf", pdf_common.clone()),
        ("pdf", "conv now=45678.5".to_owned()),
    ];
    let variants =
        wb.ends_with("/demo.xlsx") || wb.ends_with("/showcase.xlsx") || wb.ends_with("/ex-sheets.xlsx") || wb.ends_with("/hf-codes.xlsx");
    if variants {
        c.extend([
            ("csv", format!("delim={}", hex(","))),
            ("csv", format!("delim={}", hex("||"))),
            ("csv", "sheet=1".to_owned()),
            ("csv", format!("name={}", hex("Planilha2"))),
            ("csv", "sheet=99".to_owned()),
            ("csv", format!("name={}", hex("no such sheet"))),
            ("csv", "locale=en".to_owned()),
            ("tsv", "sheet=0".to_owned()),
            ("ods", "sheet=0 locale=en".to_owned()),
            ("xml2003", "locale=en".to_owned()),
            ("html", String::new()),
            ("html", "sheet=0 full".to_owned()),
            ("markdown", "locale=en sheet=0".to_owned()),
            ("pdf", "conv margin=18 fonts=liberation sheet=0 now=45678.5".to_owned()),
            ("pdf", format!("paper=1 fonts=liberation {pdf_common}")),
            ("pdf", format!("pages=1 {pdf_common}")),
            ("pdf", format!("trusted {pdf_common}")),
            ("pdf", "fonts=none now=45678.5".to_owned()),
            ("pdf", format!("sheet=0 locale=en {pdf_common}")),
            ("csv", "strict".to_owned()),
            ("pdf", "now=46000.25".to_owned()),
        ]);
    }
    c
}

fn hex(s: &str) -> String {
    s.bytes().map(|b| format!("{b:02x}")).collect()
}

fn unhex(s: &str) -> String {
    let b: Vec<u8> = (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap()).collect();
    String::from_utf8(b).unwrap()
}

fn en() -> FormatLocale {
    let s = |a: &[&str]| a.iter().map(|x| (*x).to_owned()).collect::<Vec<_>>();
    FormatLocale {
        decimal: ".".to_owned(),
        group: ",".to_owned(),
        months_short: s(&["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]).try_into().unwrap(),
        months_long: s(&[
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
        ])
        .try_into()
        .unwrap(),
        days_short: s(&["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]).try_into().unwrap(),
        days_long: s(&["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]).try_into().unwrap(),
        ampm: ["AM".to_owned(), "PM".to_owned()],
        builtins: vec![(14, "m/d/yyyy".to_owned()), (22, "m/d/yyyy h:mm".to_owned())],
        sys_date: None,
        sys_time: None,
    }
}

fn fonts(set: &str) -> Vec<PdfFont> {
    let (dir, stem) = match set {
        "none" => return Vec::new(),
        "liberation" => ("site/assets/fonts", "liberationsans"),
        _ => ("shared/fonts/files", "carlito"),
    };
    [("regular", false, false), ("bold", true, false), ("italic", false, true), ("bolditalic", true, true)]
        .iter()
        .map(|(n, b, i)| PdfFont {
            bytes: Arc::from(std::fs::read(repo().join(dir).join(format!("{stem}-{n}.ttf"))).unwrap()),
            bold: *b,
            italic: *i,
            name: None,
        })
        .collect()
}

fn class(e: &ExportError) -> &'static str {
    match e {
        ExportError::Read(ReadError::Limit(_) | ReadError::Opc(uo_opc::Error::Limit { .. })) => "err:limit",
        ExportError::Zip(uo_opc::Error::Limit { .. }) => "err:limit",
        ExportError::Read(_) | ExportError::Xls(_) | ExportError::NoPart(_) | ExportError::BadReference(_) | ExportError::Zip(_) => {
            "err:read"
        }
        ExportError::NoSheets => "err:nosheets",
        ExportError::SheetIndex { .. } | ExportError::SheetName(_) => "err:sheet",
        ExportError::NoFonts | ExportError::Font(_) => "err:arg",
        ExportError::Limit(_) | ExportError::Pdf(uo_pdf::PdfError::Limit(_)) => "err:limit",
        ExportError::Pdf(_) => "err:pdf",
    }
}

/// The export of one case on a fresh book, as the module does it.
fn run(wb: &str, format: &str, opts: &str) -> String {
    let mut sheet = SheetChoice::Default;
    let (mut delimiter, mut full, mut conv, mut margin, mut paper, mut pages, mut locale) = (None, false, false, None, None, 0u32, None);
    let (mut set, mut trusted, mut strict, mut now, mut file, mut path) = ("carlito", false, false, f64::NAN, None, None);
    for t in opts.split(' ').filter(|t| !t.is_empty()) {
        let (k, v) = t.split_once('=').unwrap_or((t, ""));
        match k {
            "sheet" => sheet = SheetChoice::Index(uo_jsnum::parse::to_number(v)),
            "name" => sheet = SheetChoice::Name(unhex(v)),
            "delim" => delimiter = Some(unhex(v)),
            "full" => full = true,
            "conv" => conv = true,
            "margin" => margin = Some(uo_jsnum::parse::to_number(v)),
            "paper" => paper = Some(v.parse::<u32>().unwrap()),
            "pages" => pages = v.parse().unwrap(),
            "locale" => locale = Some(en()),
            "fonts" => {
                set = if v == "none" {
                    "none"
                } else if v == "liberation" {
                    "liberation"
                } else {
                    "carlito"
                }
            }
            "trusted" => trusted = true,
            "strict" => strict = true,
            "now" => now = uo_jsnum::parse::to_number(v),
            "file" => file = Some(unhex(v)),
            "path" => path = Some(unhex(v)),
            _ => panic!("token {t}"),
        }
    }
    let bytes = std::fs::read(repo().join(wb)).unwrap();
    let rules = if strict { SheetRules::ts_strict() } else { SheetRules::default() };
    let mut book = match Book::open_with_rules(&bytes, ReadLimits::default(), rules) {
        Ok(b) => b,
        Err(e) => return class(&ExportError::Read(e)).to_owned(),
    };
    let limits = ExportLimits { max_grid_cells: if trusted { ExportLimits::default().max_grid_cells } else { 1 << 24 } };
    let base = ExportOptions { sheet, locale, limits };
    let print = PrintOptions {
        now: Some(if now.is_nan() { 45678.5 } else { now }),
        file_name: file,
        file_path: path,
        default_margins: None,
        default_paper: paper,
        max_pages: if pages != 0 { Some(pages) } else { (!trusted).then_some(100_000) },
    };
    let text = |r: Result<String, ExportError>| r.map(String::into_bytes);
    let r = match format {
        "csv" => text(export::to_csv(&mut book, &CsvOptions { base, delimiter })),
        "tsv" => text(export::to_tsv(&mut book, &base)),
        "ods" => export::to_ods(&mut book, &base),
        "xml2003" => text(export::to_xml2003(&mut book, &base)),
        "html" => text(export::to_html(&mut book, &HtmlOptions { base, full_document: full })),
        "markdown" => text(export::to_markdown(&mut book, &base)),
        "pdf" => export::to_pdf(
            &mut book,
            &PdfOptions {
                base,
                fonts: fonts(set),
                margin_pt: margin,
                pagination: if conv { Pagination::Converter } else { Pagination::Excel },
                print,
                ..PdfOptions::default()
            },
        ),
        _ => panic!("format {format}"),
    };
    match r {
        Ok(b) => digest(&b),
        Err(e) => class(&e).to_owned(),
    }
}

#[test]
fn the_native_digests_of_the_wasm_export_cases_are_the_committed_ones() {
    let mut text = String::from("# id\tworkbook\tformat\toptions\tdigest (uo-xlsx tests/export_wasm_cases.rs; UO_BLESS=1 rewrites)\n");
    let mut n = 0usize;
    for wb in workbooks() {
        for (format, opts) in cases_of(&wb) {
            text.push_str(&format!("{n}\t{wb}\t{format}\t{opts}\t{}\n", run(&wb, format, &opts)));
            n += 1;
        }
    }
    if std::env::var_os("UO_BLESS").is_some() {
        std::fs::create_dir_all(cases_path().parent().unwrap()).unwrap();
        std::fs::write(cases_path(), &text).unwrap();
        return;
    }
    let committed = std::fs::read_to_string(cases_path()).unwrap_or_default().replace("\r\n", "\n");
    assert_eq!(
        text,
        committed,
        "the native exports changed (UO_BLESS=1 cargo test -p uo-xlsx --features export --test export_wasm_cases rewrites {})",
        cases_path().display()
    );
}
