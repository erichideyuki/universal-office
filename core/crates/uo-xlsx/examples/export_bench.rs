//! Benchmark of one exporter on one workbook (record `uo-xlsx.md` "Export (as built)", "Benchmarks"): open + export, the
//! minimum wall time of `runs` runs and the allocator's peak above the start (`uo-alloc`, the counting allocator) of
//! the last one. One JSON line. The TS side is `js/bench-export.mjs` (same arguments).
//!
//!   cargo run --release -p uo-xlsx --features export,xls --example export_bench -- <file> <csv|tsv|ods|xml|html|md|pdf> [runs]

use std::sync::Arc;
use std::time::Instant;

use uo_xlsx::book::ReadLimits;
use uo_xlsx::export::{self, CsvOptions, ExportOptions, HtmlOptions, PdfFont, PdfOptions};
use uo_xlsx::rules::SheetRules;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let (Some(file), Some(format)) = (args.get(1), args.get(2)) else {
        eprintln!("usage: export_bench <file> <format> [runs]");
        std::process::exit(2);
    };
    let runs: usize = args.get(3).and_then(|r| r.parse().ok()).unwrap_or(3);
    let bytes = std::fs::read(file).unwrap_or_default();
    let repo = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..");
    let font = |n: &str, bold, italic| PdfFont {
        bytes: Arc::from(std::fs::read(repo.join("shared/fonts/files").join(n)).unwrap_or_default()),
        bold,
        italic,
        name: None,
    };
    let fonts = vec![
        font("carlito-regular.ttf", false, false),
        font("carlito-bold.ttf", true, false),
        font("carlito-italic.ttf", false, true),
        font("carlito-bolditalic.ttf", true, true),
    ];
    let mut best = f64::INFINITY;
    let mut out_len = 0usize;
    let mut usage = None;
    for _ in 0..runs.max(1) {
        let t = Instant::now();
        let (len, u) = uo_alloc::measure(|| {
            let Ok(mut book) = export::open(&bytes, ReadLimits::default(), SheetRules::default()) else { return 0 };
            let b = &mut book;
            let base = ExportOptions::default();
            let r = match format.as_str() {
                "csv" => export::to_csv(b, &CsvOptions { base, delimiter: None }).map(|s| s.len()),
                "tsv" => export::to_tsv(b, &base).map(|s| s.len()),
                "ods" => export::to_ods(b, &base).map(|v| v.len()),
                "xml" => export::to_xml2003(b, &base).map(|s| s.len()),
                "html" => export::to_html(b, &HtmlOptions { base, full_document: false }).map(|s| s.len()),
                "md" => export::to_markdown(b, &base).map(|s| s.len()),
                // the converter's grid (the TS side's); `UO_PAGINATION=excel` measures Excel's print layout
                _ => {
                    let pagination = if std::env::var("UO_PAGINATION").as_deref() == Ok("excel") {
                        export::Pagination::Excel
                    } else {
                        export::Pagination::Converter
                    };
                    export::to_pdf(b, &PdfOptions { base, fonts: fonts.clone(), pagination, ..PdfOptions::default() }).map(|v| v.len())
                }
            };
            r.unwrap_or(0)
        });
        best = uo_jsnum::math::min(best, t.elapsed().as_secs_f64() * 1000.0);
        out_len = len;
        usage = Some(u);
        uo_numfmt::clear_caches();
    }
    let u = usage.map_or((0, 0), |u| (u.allocated, u.peak_above_start));
    println!("{{\"impl\":\"rust\",\"format\":\"{format}\",\"ms\":{best:.2},\"out\":{out_len},\"allocated\":{},\"peak\":{}}}", u.0, u.1);
}
