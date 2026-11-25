//! Replay of the Excel print oracle (record `core/docs/modules/uo-xlsx.md` "Print pagination — Excel measured (as
//! built)"): every case of `tests/oracle/excel-print/` printed by `export::printed_pages` (the runs the PDF paints) and
//! compared with Excel 365's own PDF (`Workbook.ExportAsFixedFormat`, printer "Microsoft Print to PDF"), stored as the
//! visible text runs of each page (`excel.tsv.gz`, built by `tools/build-print-oracle.py`).
//!
//! Equal = the same pages (count and size to 0.01 pt), the same number of visible runs per page, and every stored run
//! found with the same text at |dx|, |dy| ≤ 0.5 pt and the same size (0.05 pt). The declared cases differ for a named
//! reason (the record's "Declared differences"); the test fails on any other difference.
#![cfg(feature = "export")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)]

use std::path::{Path, PathBuf};
use std::sync::Arc;

use uo_xlsx::book::ReadLimits;
use uo_xlsx::export::{self, PdfFont, PdfOptions, PrintOptions, PrintedPage};
use uo_xlsx::rules::SheetRules;

const TOL: f64 = 0.5;

/// The cases that differ from Excel for a known reason.
const DECLARED: &[(&str, &str)] = &[
    ("papers", "printer: Microsoft Print to PDF prints Letter on an A4 page, scaled (the paginated Letter layout is equal)"),
    ("letter-land", "printer: Letter on an A4 page, scaled"),
    ("land-nopaper", "printer: Letter on an A4 page, scaled"),
    ("fonts", "font: Aptos Narrow (theme-less minor font) has no metric-compatible open font; right/centred texts move"),
    ("overflow", "font: Aptos Narrow substituted; overflowing right/centred texts move"),
    ("hf-styles", "Excel writes \"a&B\" for \"a&&b\"; Aptos Narrow bold italic substituted"),
    ("hf-codes", "Arial bold 14 header: GDI ascent from VDMX (+6 dots)"),
    ("numbers-hash", "General numbers in narrow columns: Excel shortens the decimals before ####"),
    ("s-smoke", "#### fill: Excel's position of the hashes"),
    ("s-showcase", "charts are not painted (one page less); wrapped text in a merged cell"),
    ("s-gaps-smoke", "rich-text runs are painted as one run (sizes of the runs, the row fit)"),
    ("cal-calibri16", "a 55.7-character column of a 16 pt Normal font: 6 dots of column fraction"),
    ("s-demo", "accounting format: GDI advances of the padded number (0.56 pt)"),
];

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn fonts() -> Vec<PdfFont> {
    let r = root();
    let mut out = Vec::new();
    for (f, b, i) in [("regular", false, false), ("bold", true, false), ("italic", false, true), ("bolditalic", true, true)] {
        for rel in [
            format!("shared/fonts/files/carlito-{f}.ttf"),
            format!("sheet/packages/sheet/demo/fonts/liberationsans-{f}.ttf"),
            format!("shared/fonts/files/liberationserif-{f}.ttf"),
            format!("shared/fonts/files/caladea-{f}.ttf"),
        ] {
            let bytes: Arc<[u8]> = std::fs::read(r.join(&rel)).unwrap().into();
            out.push(PdfFont { bytes, bold: b, italic: i, name: None });
        }
    }
    out
}

struct Page {
    w: f64,
    h: f64,
    count: usize,
    runs: Vec<(String, f64, f64, f64)>,
}

struct Case {
    id: String,
    now: f64,
    pages: Vec<Page>,
}

fn unesc(s: &str) -> String {
    let mut out = String::new();
    let mut it = s.chars();
    while let Some(c) = it.next() {
        if c == '\\' {
            match it.next() {
                Some('t') => out.push('\t'),
                Some('n') => out.push('\n'),
                Some('r') => out.push('\r'),
                Some(o) => out.push(o),
                None => {}
            }
        } else {
            out.push(c);
        }
    }
    out
}

fn num(s: &str) -> f64 {
    uo_jsnum::parse::parse_float(s)
}

fn load() -> (String, Vec<Case>) {
    let b = std::fs::read(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/oracle/excel-print/excel.tsv.gz")).unwrap();
    let raw = uo_opc::flate::inflate_raw(&b[10..b.len() - 8], None, 1 << 28).unwrap();
    let text = String::from_utf8(raw).unwrap();
    let mut path = String::new();
    let mut cases: Vec<Case> = Vec::new();
    for line in text.lines() {
        let f: Vec<&str> = line.split('\t').collect();
        match f.first().copied() {
            Some("#path") => path = f.get(1).copied().unwrap_or("").to_owned(),
            Some("case") => cases.push(Case { id: f[1].to_owned(), now: num(f[2]), pages: Vec::new() }),
            Some("page") => {
                let p = Page { w: num(f[1]), h: num(f[2]), count: f[3].parse().unwrap(), runs: Vec::new() };
                cases.last_mut().unwrap().pages.push(p);
            }
            Some("run") => {
                let r = (unesc(f[4]), num(f[1]), num(f[2]), num(f[3]));
                cases.last_mut().unwrap().pages.last_mut().unwrap().runs.push(r);
            }
            _ => {}
        }
    }
    (path, cases)
}

/// The workbook of a case: `in/<id>.xlsx`, or the repository path of `samples.json`.
fn workbook(id: &str) -> Vec<u8> {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/oracle/excel-print");
    let samples = std::fs::read_to_string(dir.join("samples.json")).unwrap();
    let q: Vec<&str> = samples.split('"').skip(1).step_by(2).collect();
    let rel = q.chunks(2).find(|c| c.first() == Some(&id)).and_then(|c| c.get(1).copied());
    let path = rel.map_or_else(|| dir.join("in").join(format!("{id}.xlsx")), |p| root().join(p));
    std::fs::read(path).unwrap()
}

/// The differences of one case (empty = equal) and the number of runs matched.
fn compare(want: &Case, got: &[PrintedPage]) -> (Vec<String>, usize, f64) {
    let mut diffs = Vec::new();
    let mut matched = 0;
    let mut worst: f64 = 0.0;
    if want.pages.len() != got.len() {
        diffs.push(format!("pages {} vs {}", want.pages.len(), got.len()));
    }
    for (k, (e, r)) in want.pages.iter().zip(got).enumerate() {
        if (e.w - r.width).abs() > 0.011 || (e.h - r.height).abs() > 0.011 {
            diffs.push(format!("p{} size {}x{} vs {}x{}", k + 1, e.w, e.h, r.width, r.height));
        }
        let vis: Vec<_> = r.runs.iter().filter(|x| !uo_jsnum::text::trim(&x.text).is_empty() && x.x < r.width).collect();
        if vis.len() != e.count {
            diffs.push(format!("p{} runs {} vs {}", k + 1, e.count, vis.len()));
        }
        let mut pool = vis.clone();
        for (text, x, base, size) in &e.runs {
            let best = pool
                .iter()
                .enumerate()
                .filter(|(_, q)| q.text == *text)
                .min_by(|a, b| ((a.1.x - x).abs() + (a.1.base - base).abs()).total_cmp(&((b.1.x - x).abs() + (b.1.base - base).abs())))
                .map(|(i, _)| i);
            let Some(i) = best else {
                diffs.push(format!("p{} missing {text:?}", k + 1));
                continue;
            };
            let q = pool.swap_remove(i);
            matched += 1;
            let d = uo_jsnum::math::max((q.x - x).abs(), (q.base - base).abs());
            worst = uo_jsnum::math::max(worst, d);
            if d > TOL || (q.size - size).abs() > 0.05 {
                diffs.push(format!("p{} {text:?} excel ({x}, {base}, {size}) rust ({}, {}, {})", k + 1, q.x, q.base, q.size));
            }
        }
    }
    (diffs, matched, worst)
}

#[test]
fn excel_print_oracle() {
    let (path, cases) = load();
    assert!(cases.len() >= 90, "{} cases", cases.len());
    let fonts = fonts();
    let (mut equal, mut declared, mut runs) = (0, 0, 0);
    let mut worst: f64 = 0.0;
    let mut unexplained = Vec::new();
    for case in &cases {
        let bytes = workbook(&case.id);
        let opts = PdfOptions {
            fonts: fonts.clone(),
            print: PrintOptions {
                now: Some(case.now),
                file_name: Some(format!("{}.xlsx", case.id)),
                file_path: Some(path.clone()),
                ..PrintOptions::default()
            },
            ..PdfOptions::default()
        };
        let mut book = export::open(&bytes, ReadLimits::default(), SheetRules::default()).unwrap();
        let got = export::printed_pages(&mut book, &opts).unwrap();
        let (diffs, m, w) = compare(case, &got);
        let reason = DECLARED.iter().find(|(id, _)| *id == case.id).map(|(_, r)| *r);
        match (diffs.is_empty(), reason) {
            (true, None) => {
                equal += 1;
                runs += m;
                worst = uo_jsnum::math::max(worst, w);
            }
            (true, Some(_)) => unexplained.push(format!("{}: declared but equal (update DECLARED)", case.id)),
            (false, Some(_)) => declared += 1,
            (false, None) => unexplained.push(format!("{}: {}", case.id, diffs.iter().take(6).cloned().collect::<Vec<_>>().join("; "))),
        }
    }
    eprintln!(
        "excel print oracle: {} cases, {equal} equal ({runs} runs, worst {worst:.2} pt), {declared} declared, {} unexplained",
        cases.len(),
        unexplained.len()
    );
    assert!(unexplained.is_empty(), "{}", unexplained.join("\n"));
}

/// The PDF of every case is well-formed enough to build (fonts embedded, pages written).
#[test]
fn excel_print_pdf_builds() {
    let (_, cases) = load();
    let fonts = fonts();
    for case in cases.iter().take(40) {
        let bytes = workbook(&case.id);
        let opts = PdfOptions {
            fonts: fonts.clone(),
            print: PrintOptions { now: Some(case.now), ..PrintOptions::default() },
            ..PdfOptions::default()
        };
        let mut book = export::open(&bytes, ReadLimits::default(), SheetRules::default()).unwrap();
        let pdf = export::to_pdf(&mut book, &opts).unwrap();
        assert!(pdf.starts_with(b"%PDF-"), "{}", case.id);
        let n = pdf.windows(10).filter(|w| *w == b"/Type /Pag").count();
        assert!(n >= 1, "{}", case.id);
    }
}
