//! Untrusted input of the exporters (`--features export,xls`): a merge over the whole sheet is a limit for every dense
//! format (SpreadsheetML writes merges as attributes and stays small), truncated and bit-flipped workbooks never panic,
//! a font that is not a TrueType program is refused.
#![cfg(all(feature = "export", feature = "xls"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::path::{Path, PathBuf};
use std::sync::Arc;

use uo_xlsx::book::ReadLimits;
use uo_xlsx::export::{self, CsvOptions, ExportError, ExportOptions, HtmlOptions, PdfFont, PdfOptions};
use uo_xlsx::rules::SheetRules;

fn dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/captures/workbooks")
}

fn repo() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn font() -> PdfFont {
    PdfFont {
        bytes: Arc::from(std::fs::read(repo().join("shared/fonts/files/carlito-regular.ttf")).unwrap()),
        bold: false,
        italic: false,
        name: None,
    }
}

fn run(bytes: &[u8], format: &str, rules: SheetRules) -> Result<usize, ExportError> {
    let mut book = export::open(bytes, ReadLimits::default(), rules)?;
    let b = &mut book;
    let base = ExportOptions::default();
    match format {
        "csv" => export::to_csv(b, &CsvOptions { base, delimiter: None }).map(|s| s.len()),
        "tsv" => export::to_tsv(b, &base).map(|s| s.len()),
        "ods" => export::to_ods(b, &base).map(|v| v.len()),
        "xml" => export::to_xml2003(b, &base).map(|s| s.len()),
        "html" => export::to_html(b, &HtmlOptions { base, full_document: false }).map(|s| s.len()),
        "md" => export::to_markdown(b, &base).map(|s| s.len()),
        "pdf" => export::to_pdf(b, &PdfOptions { base, fonts: vec![font()], ..PdfOptions::default() }).map(|v| v.len()),
        "pdfc" => {
            export::to_pdf(b, &PdfOptions { base, fonts: vec![font()], pagination: export::Pagination::Converter, ..PdfOptions::default() })
                .map(|v| v.len())
        }
        _ => unreachable!(),
    }
}

const FORMATS: [&str; 8] = ["csv", "tsv", "ods", "xml", "html", "md", "pdf", "pdfc"];

/// `ex-merge.xlsx` with the first sheet's merges replaced by `merge`.
fn with_merge(merge: &str) -> Vec<u8> {
    let src = std::fs::read(dir().join("export/ex-merge.xlsx")).unwrap();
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
fn a_merge_over_the_whole_sheet_is_a_limit_for_the_dense_formats() {
    let all = with_merge("A1:XFD1048576");
    for f in FORMATS {
        let r = run(&all, f, SheetRules::default());
        if f == "xml" {
            assert!(r.unwrap() < 1 << 16, "xml");
        } else {
            assert!(matches!(r, Err(ExportError::Limit(_))), "{f}: {r:?}");
        }
    }
    // a huge row number in a merge (a number the TS would loop over)
    let far = with_merge("A1:B999999999999");
    for f in ["csv", "ods", "html", "md", "pdf", "pdfc"] {
        assert!(matches!(run(&far, f, SheetRules::default()), Err(ExportError::Limit(_))), "{f}");
    }
}

#[test]
fn damaged_workbooks_never_panic() {
    let mut rng = 0x2545_F491u32;
    let mut next = move || {
        rng ^= rng << 13;
        rng ^= rng >> 17;
        rng ^= rng << 5;
        rng
    };
    let mut files: Vec<PathBuf> = Vec::new();
    for g in ["export", "x1", "xls"] {
        let mut v: Vec<PathBuf> = std::fs::read_dir(dir().join(g)).unwrap().flatten().map(|e| e.path()).collect();
        v.sort();
        files.extend(v.into_iter().take(8));
    }
    let (mut ok, mut refused) = (0, 0);
    for path in &files {
        let bytes = std::fs::read(path).unwrap();
        for k in 0..6 {
            let mut b = bytes.clone();
            match k {
                0 => b.truncate(b.len() / 2),
                1 => b.truncate(b.len().saturating_sub(25)),
                _ => {
                    for _ in 0..6 {
                        let at = (next() as usize) % b.len();
                        b[at] ^= (next() & 0xFF) as u8 | 1;
                    }
                }
            }
            for f in FORMATS {
                for rules in [SheetRules::default(), SheetRules::ts_strict()] {
                    match run(&b, f, rules) {
                        Ok(_) => ok += 1,
                        Err(_) => refused += 1,
                    }
                }
            }
        }
    }
    eprintln!("damaged: {ok} exported, {refused} refused");
    assert!(ok + refused > 1000);
}

#[test]
fn a_font_that_is_not_truetype_is_refused() {
    let bytes = std::fs::read(repo().join("sheet/samples/demo.xlsx")).unwrap();
    let mut book = export::open(&bytes, ReadLimits::default(), SheetRules::default()).unwrap();
    for junk in [Vec::new(), vec![0u8; 12], b"not a font at all, really".to_vec()] {
        let f = PdfFont { bytes: Arc::from(junk), bold: false, italic: false, name: None };
        let r = export::to_pdf(&mut book, &PdfOptions { base: ExportOptions::default(), fonts: vec![f], ..PdfOptions::default() });
        assert!(matches!(r, Err(ExportError::Font(_))), "{r:?}");
    }
}
