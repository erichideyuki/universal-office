//! Memory gate of the exporters (`--features export,xls`; record `uo-xlsx.md` "Export (as built)"). M1: every format,
//! on every committed workbook and trap, and the refusals (a missing sheet, no fonts, an invalid merge, a truncated
//! package) leave nothing once the output is dropped and the formatter's cache cleared. M2: exporting the same workbook
//! 200 times is flat. M3: allocated and peak bytes per format (printed; the giants with `UO_XLSX_BIG=1`, release).
#![cfg(all(feature = "export", feature = "xls"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::path::{Path, PathBuf};
use std::sync::Arc;

use uo_alloc::{assert_flat, assert_no_leak, measure, soak};
use uo_xlsx::book::ReadLimits;
use uo_xlsx::export::{self, CsvOptions, ExportOptions, HtmlOptions, PdfFont, PdfOptions, SheetChoice};
use uo_xlsx::rules::SheetRules;

fn dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/captures/workbooks")
}

fn repo() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn files() -> Vec<PathBuf> {
    let mut v = Vec::new();
    for g in ["x1", "export", "xls", "paint1"] {
        let mut f: Vec<PathBuf> = std::fs::read_dir(dir().join(g)).unwrap().flatten().map(|e| e.path()).collect();
        f.sort();
        v.extend(f);
    }
    for s in ["demo.xlsx", "showcase.xlsx", "merge-smoke.xlsx", "gaps-smoke.xlsx", "smoke.xlsx"] {
        v.push(repo().join("sheet/samples").join(s));
    }
    v
}

fn fonts() -> Vec<PdfFont> {
    let f = |n: &str, bold, italic| PdfFont {
        bytes: Arc::from(std::fs::read(repo().join("shared/fonts/files").join(n)).unwrap()),
        bold,
        italic,
        name: None,
    };
    vec![f("carlito-regular.ttf", false, false), f("carlito-bold.ttf", true, false), f("carlito-italic.ttf", false, true)]
}

const FORMATS: [&str; 8] = ["csv", "tsv", "ods", "xml", "html", "md", "pdf", "pdfc"];

/// One export from the bytes; the output length (0 for a refusal).
fn export(bytes: &[u8], format: &str, base: &ExportOptions, fonts: &[PdfFont]) -> usize {
    let Ok(mut book) = export::open(bytes, ReadLimits::default(), SheetRules::default()) else { return 0 };
    let b = &mut book;
    let n = match format {
        "csv" => export::to_csv(b, &CsvOptions { base: base.clone(), delimiter: None }).map(|s| s.len()),
        "tsv" => export::to_tsv(b, base).map(|s| s.len()),
        "ods" => export::to_ods(b, base).map(|v| v.len()),
        "xml" => export::to_xml2003(b, base).map(|s| s.len()),
        "html" => export::to_html(b, &HtmlOptions { base: base.clone(), full_document: true }).map(|s| s.len()),
        "md" => export::to_markdown(b, base).map(|s| s.len()),
        "pdf" => export::to_pdf(b, &PdfOptions { base: base.clone(), fonts: fonts.to_vec(), ..PdfOptions::default() }).map(|v| v.len()),
        "pdfc" => export::to_pdf(
            b,
            &PdfOptions { base: base.clone(), fonts: fonts.to_vec(), pagination: export::Pagination::Converter, ..PdfOptions::default() },
        )
        .map(|v| v.len()),
        _ => unreachable!(),
    };
    n.unwrap_or(0)
}

fn clean() {
    uo_numfmt::clear_caches();
}

#[test]
fn m1_every_format_leaves_nothing() {
    let fonts = fonts();
    let base = ExportOptions::default();
    // warm-up: the one-time statics (locale tables, the pt-BR locale, the empty worksheet, the .xls converter's tables)
    for path in files() {
        let bytes = std::fs::read(&path).unwrap();
        for f in FORMATS {
            export(&bytes, f, &base, &fonts);
        }
    }
    clean();
    let mut n = 0;
    for path in files() {
        let bytes = std::fs::read(&path).unwrap();
        for f in FORMATS {
            assert_no_leak(|| {
                export(&bytes, f, &base, &fonts);
                clean();
            });
            n += 1;
        }
    }
    assert!(n > 400, "{n}");
}

#[test]
fn m1_refusals_leave_nothing() {
    let fonts = fonts();
    let demo = std::fs::read(repo().join("sheet/samples/demo.xlsx")).unwrap();
    let bad = std::fs::read(dir().join("export/ex-badmerge.xlsx")).unwrap();
    for f in FORMATS {
        export(&demo, f, &ExportOptions::default(), &fonts);
    }
    clean();
    let cases: Vec<(Vec<u8>, ExportOptions, Vec<PdfFont>)> = vec![
        (demo.clone(), ExportOptions { sheet: SheetChoice::Name("nope".into()), ..ExportOptions::default() }, fonts.clone()),
        (demo.clone(), ExportOptions { sheet: SheetChoice::Index(42.0), ..ExportOptions::default() }, fonts.clone()),
        (demo.clone(), ExportOptions::default(), Vec::new()),
        (bad, ExportOptions::default(), fonts.clone()),
        (demo[..demo.len() / 2].to_vec(), ExportOptions::default(), fonts.clone()),
        (demo, ExportOptions { limits: export::ExportLimits { max_grid_cells: 3 }, ..ExportOptions::default() }, fonts),
    ];
    for (bytes, base, fonts) in &cases {
        for f in FORMATS {
            assert_no_leak(|| {
                export(bytes, f, base, fonts);
                clean();
            });
        }
    }
}

#[test]
fn m2_repeated_exports_are_flat() {
    let fonts = fonts();
    let bytes = std::fs::read(repo().join("sheet/samples/showcase.xlsx")).unwrap();
    let base = ExportOptions::default();
    let series = soak(210, 10, |i| {
        export(&bytes, FORMATS[i % FORMATS.len()], &base, &fonts);
    });
    // the formatter's parse cache fills during the first rounds and is capped: flat after warm-up
    assert_flat(&series, 3, 0);
    clean();
}

#[test]
fn m3_budgets() {
    let fonts = fonts();
    let mut names = vec!["demo.xlsx", "showcase.xlsx"];
    if std::env::var_os("UO_XLSX_BIG").is_some() {
        names.extend(["giant-200k.xlsx", "giant-1m.xlsx"]);
    }
    for name in names {
        let bytes = std::fs::read(repo().join("sheet/samples").join(name)).unwrap();
        for f in FORMATS {
            let (len, u) = measure(|| export(&bytes, f, &ExportOptions::default(), &fonts));
            eprintln!("M3 {name} {f}: out {len} B, allocated {} B, peak {} B", u.allocated, u.peak_above_start);
            clean();
        }
    }
}

/// The drawings on paper (record "Drawings on paper"): the Excel-paginated PDF of every drawings oracle case and of the
/// C4b drawing workbooks leaves nothing (the emission, chart and parse caches live with the export).
#[test]
fn m1_drawings_leave_nothing() {
    let fonts = fonts();
    let base = ExportOptions::default();
    let mut files: Vec<PathBuf> = Vec::new();
    for d in [Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/oracle/excel-print/dr/in"), dir().join("dr1")] {
        let mut v: Vec<PathBuf> = std::fs::read_dir(d).unwrap().flatten().map(|e| e.path()).collect();
        v.sort();
        files.extend(v);
    }
    // warm-up: the one-time statics (the preset geometry tables, the chart engine's tables)
    for path in &files {
        export(&std::fs::read(path).unwrap(), "pdf", &base, &fonts);
    }
    clean();
    for path in &files {
        let bytes = std::fs::read(path).unwrap();
        assert_no_leak(|| {
            export(&bytes, "pdf", &base, &fonts);
            clean();
        });
    }
    assert!(files.len() >= 50, "{}", files.len());
}
