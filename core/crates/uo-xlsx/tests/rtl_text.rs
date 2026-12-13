//! Front D: right-to-left cell text as Excel 365 prints it (`core/tests/fixtures/rtl-layout-oracle/xl.{json,xlsx}`, lab
//! `write/tools/bidi-lab/layout-run.mjs`; record `uo-xlsx.md` "Right-to-left text"). The workbook's cells are Liberation
//! Serif (OFL, `shared/fonts/files`), which Excel drew itself. Checked: the general alignment of text (its first strong
//! character, whatever the reading order), the base direction (the reading order; context = the first character), the
//! visual order of each line (the EXCEL bidi preset) and, through `export::printed_pages`, the printed line's left edge
//! against Excel's, for the left-to-right and the right-to-left sheet (Excel mirrors the columns of the latter, not the
//! cells' content: the same offsets inside each cell).
#![cfg(all(feature = "export", feature = "shape"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

#[path = "../../uo-text/tests/support/json.rs"]
mod json;

use std::path::Path;
use std::sync::Arc;

use json::J;
use uo_xlsx::book::ReadLimits;
use uo_xlsx::export::{self, PdfFont, PdfOptions};
use uo_xlsx::rules::SheetRules;

fn root() -> std::path::PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn fixture() -> J {
    json::parse(&std::fs::read_to_string(root().join("core/tests/fixtures/rtl-layout-oracle/xl.json")).unwrap()).unwrap()
}

/// Excel's visual string of a printed line: its elements left to right, each RTL element's text reversed; spaces dropped.
fn excel_visual(line: &J) -> String {
    let mut s = String::new();
    for e in line.get("els").unwrap().arr() {
        let t = e.get("text").and_then(J::str).unwrap();
        if e.get("rtl") == Some(&J::Bool(true)) {
            s.extend(t.chars().rev());
        } else {
            s.push_str(t);
        }
    }
    s.chars().filter(|&c| !uo_jsnum::text::is_js_space(c)).collect()
}

/// Our visual string of `text` with base `rtl` under the EXCEL preset (mirrored characters as their own code point, as
/// Excel's XPS keeps the logical character).
fn our_visual(text: &str, rtl: bool) -> String {
    use uo_text::bidi::{BaseDirection, BidiParagraph, BidiRules, BidiScratch, line_visual_to_logical, resolve_str};
    let (mut p, mut s) = (BidiParagraph::default(), BidiScratch::new());
    resolve_str(text, if rtl { BaseDirection::Rtl } else { BaseDirection::Ltr }, &[], &[], &BidiRules::EXCEL, &mut s, &mut p);
    let mut order = Vec::new();
    line_visual_to_logical(&p, 0..u32::try_from(text.len()).unwrap(), &mut s, &mut order);
    order
        .iter()
        .filter(|&&b| text.is_char_boundary(b as usize))
        .filter_map(|&b| text[b as usize..].chars().next())
        .filter(|&c| !uo_jsnum::text::is_js_space(c))
        .collect()
}

/// The rows of a sheet (the cases) with Excel's printed lines in row order (one line per row, the wrapped rows several).
fn rows_and_lines(sheet: &J) -> Vec<(&J, Vec<&J>)> {
    let rows = sheet.get("rows").unwrap().arr();
    let lines = sheet.get("lines").unwrap().arr();
    let mut out = Vec::new();
    let mut k = 0;
    for r in rows {
        let wrapped = r.get("wrap") == Some(&J::Bool(true));
        let n = if wrapped { 3 } else { 1 };
        out.push((r, lines.get(k..k + n).map(|s| s.iter().collect()).unwrap_or_default()));
        k += n;
    }
    out
}

#[test]
fn general_alignment_and_base_direction_follow_excel() {
    let fx = fixture();
    let sheet = &fx.get("sheets").unwrap().arr()[0];
    // the cell box of column C: the left of a left-aligned "X" and the right of a right-aligned one
    let rl = rows_and_lines(sheet);
    let edge = |id: &str, k: &str| {
        rl.iter().find(|(r, _)| r.get("id").and_then(J::str) == Some(id)).unwrap().1[0].get(k).and_then(J::num).unwrap()
    };
    let (left, right) = (edge("ref-left", "l"), edge("ref-right", "r"));
    let (mut checked, mut ordered) = (0, 0);
    for (row, lines) in &rl {
        let id = row.get("id").and_then(J::str).unwrap();
        let ro = row.get("ro").and_then(J::num).unwrap_or(0.0) as u8;
        let v = row.get("v").unwrap();
        let Some(text) = v.str() else { continue };
        let units: Vec<u16> = text.encode_utf16().collect();
        let line = lines[0];
        let rtl = uo_xlsx::view::base_is_rtl(ro, &units);
        // the general alignment (no explicit horizontal, no indent; a wrapped row by its first line)
        if row.get("h").is_none() && row.get("indent").is_none() {
            let is_right = (line.get("r").and_then(J::num).unwrap() - right).abs() < 1.0;
            let is_left = (line.get("l").and_then(J::num).unwrap() - left).abs() < 1.0;
            assert!(is_right != is_left || id.starts_with("long-") || id.starts_with("wrap-"), "{id}: neither edge");
            if !id.starts_with("wrap-") && (is_right || is_left) {
                assert_eq!(uo_xlsx::view::general_is_right(&units), is_right, "{id}: general alignment");
                checked += 1;
            }
        }
        // the visual order of a one-line row
        if lines.len() == 1 && !id.starts_with("long-") {
            assert_eq!(our_visual(text, rtl), excel_visual(line), "{id}: visual order (base rtl = {rtl})");
            ordered += 1;
        }
    }
    println!("Excel general alignment {checked} rows, visual order {ordered} rows");
    assert!(checked >= 15 && ordered >= 25, "{checked} {ordered}");
}

fn fonts() -> Vec<PdfFont> {
    ["regular", "bold", "italic", "bolditalic"]
        .iter()
        .enumerate()
        .map(|(i, f)| {
            let bytes: Arc<[u8]> = std::fs::read(root().join(format!("shared/fonts/files/liberationserif-{f}.ttf"))).unwrap().into();
            PdfFont { bytes, bold: i % 2 == 1, italic: i >= 2, name: None }
        })
        .collect()
}

#[test]
fn the_print_places_right_to_left_lines_as_excel() {
    let fx = fixture();
    let bytes = std::fs::read(root().join("core/tests/fixtures/rtl-layout-oracle/xl.xlsx")).unwrap();
    let mut book = export::open(&bytes, ReadLimits::default(), SheetRules::default()).unwrap();
    let opts = PdfOptions { fonts: fonts(), ..PdfOptions::default() };
    let pages = export::printed_pages(&mut book, &opts).unwrap();
    let (mut n, mut bad) = (0, Vec::new());
    for (si, sheet) in fx.get("sheets").unwrap().arr().iter().enumerate() {
        let page = &pages[si];
        let mut runs: Vec<&export::PrintedRun> = page.runs.iter().collect();
        runs.sort_by(|a, b| a.base.total_cmp(&b.base));
        let mut k = 0;
        for (row, lines) in rows_and_lines(sheet) {
            let id = row.get("id").and_then(J::str).unwrap();
            for line in lines {
                let Some(run) = runs.get(k) else { break };
                k += 1;
                // a line overflowing the page's left edge is clipped there (Excel draws it from outside the page); the indent is
                // not in the print yet (left-to-right too: outside front D)
                if id.starts_with("long-heb") || id.contains("-ind") {
                    continue;
                }
                n += 1;
                let l = line.get("l").and_then(J::num).unwrap();
                if (run.x - l).abs() > 1.0 {
                    bad.push(format!("{}:{id}: x {} | Excel {l} ({})", sheet.get("name").and_then(J::str).unwrap(), run.x, run.text));
                }
            }
        }
    }
    println!("Excel print, line left edges: {}/{n}", n - bad.len());
    assert!(bad.is_empty(), "{} of {n} lines differ:\n{}", bad.len(), bad.join("\n"));
}
