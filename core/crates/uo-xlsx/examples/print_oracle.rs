//! Prints the Excel print-oracle workbooks with the Rust PDF export (record `core/docs/modules/uo-xlsx.md` "Print
//! pagination — Excel measured (as built)" and "Drawings on paper"): `<out>/<id>.pdf` and `<out>/<id>.runs.json` (the text
//! runs, the visible drawing boxes and the pictures the replay compares) for every id of `<dir>/cases.json`.
//!
//!   cargo run --release -p uo-xlsx --features export --example print_oracle -- <dir> <out> [<now serial>] [<file path>]

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::indexing_slicing)] // a measuring tool

use std::sync::Arc;

use uo_xlsx::book::ReadLimits;
use uo_xlsx::export::{self, PdfFont, PdfOptions, PrintOptions};
use uo_xlsx::rules::SheetRules;

fn font(root: &std::path::Path, rel: &str, bold: bool, italic: bool) -> PdfFont {
    let bytes: Arc<[u8]> = std::fs::read(root.join(rel)).expect(rel).into();
    PdfFont { bytes, bold, italic, name: None }
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let dir = std::path::PathBuf::from(&a[1]);
    let out = std::path::PathBuf::from(&a[2]);
    let now = a.get(3).map(|s| uo_jsnum::parse::parse_float(s)).filter(|x| x.is_finite());
    let path = a.get(4).cloned();
    std::fs::create_dir_all(&out).unwrap();
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..");
    let mut fonts = Vec::new();
    for (f, b, i) in [("regular", false, false), ("bold", true, false), ("italic", false, true), ("bolditalic", true, true)] {
        fonts.push(font(&root, &format!("shared/fonts/files/carlito-{f}.ttf"), b, i));
        fonts.push(font(&root, &format!("sheet/packages/sheet/demo/fonts/liberationsans-{f}.ttf"), b, i));
        fonts.push(font(&root, &format!("shared/fonts/files/liberationserif-{f}.ttf"), b, i));
        fonts.push(font(&root, &format!("shared/fonts/files/caladea-{f}.ttf"), b, i));
    }
    let ids: Vec<String> = {
        let t = std::fs::read_to_string(dir.join("cases.json")).unwrap();
        t.split('"').skip(1).step_by(2).map(str::to_owned).collect()
    };
    let samples: Vec<(String, String)> = std::fs::read_to_string(dir.join("samples.json"))
        .map(|t| {
            let q: Vec<&str> = t.split('"').skip(1).step_by(2).collect();
            q.chunks(2).filter_map(|c| Some((c.first()?.to_string(), c.get(1)?.to_string()))).collect()
        })
        .unwrap_or_default();
    for id in ids {
        let path_of =
            samples.iter().find(|(k, _)| *k == id).map_or_else(|| dir.join("in").join(format!("{id}.xlsx")), |(_, p)| root.join(p));
        let bytes = std::fs::read(path_of).unwrap();
        let opts = PdfOptions {
            fonts: fonts.clone(),
            print: PrintOptions { now, file_name: Some(format!("{id}.xlsx")), file_path: path.clone(), ..PrintOptions::default() },
            ..PdfOptions::default()
        };
        let mut book = export::open(&bytes, ReadLimits::default(), SheetRules::default()).unwrap();
        match export::to_pdf(&mut book, &opts) {
            Ok(pdf) => std::fs::write(out.join(format!("{id}.pdf")), pdf).unwrap(),
            Err(e) => eprintln!("{id}: {e}"),
        }
        let mut book = export::open(&bytes, ReadLimits::default(), SheetRules::default()).unwrap();
        if let Ok(pages) = export::printed_pages(&mut book, &opts) {
            let mut s = String::from("[");
            for (k, p) in pages.iter().enumerate() {
                if k > 0 {
                    s.push(',');
                }
                s.push_str(&format!("{{\"w\":{},\"h\":{},\"runs\":[", p.width, p.height));
                for (j, r) in p.runs.iter().enumerate() {
                    if j > 0 {
                        s.push(',');
                    }
                    s.push_str(&format!("[{:?},{},{},{}]", r.text, r.x, r.base, r.size));
                }
                s.push_str("],\"drawings\":[");
                for (j, d) in p.drawings.iter().enumerate() {
                    if j > 0 {
                        s.push(',');
                    }
                    s.push_str(&format!("[{},{},{},{}]", d[0], d[1], d[2], d[3]));
                }
                s.push_str("],\"images\":[");
                for (j, d) in p.images.iter().enumerate() {
                    if j > 0 {
                        s.push(',');
                    }
                    s.push_str(&format!("[{},{},{},{},{},{}]", d.rect[0], d.rect[1], d.rect[2], d.rect[3], d.px.0, d.px.1));
                }
                s.push_str("]}");
            }
            s.push(']');
            std::fs::write(out.join(format!("{id}.runs.json")), s).unwrap();
        }
    }
}
