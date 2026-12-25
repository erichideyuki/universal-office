//! Tables across pages, in generated documents that no corpus has: vertical merges, header rows, nested tables, floating and
//! right-to-left tables, cell spacing and wide borders. Every cell has a colour of its own for its text and its shading, so
//! that the pages can be checked without Word's answer:
//!
//! - the text of every cell is painted once (that of the repeated header rows once a page at most);
//! - it is painted on the shading of its cell, on every page;
//! - no shading goes past the foot of the page's body;
//! - the borders and the shading of a row have no height below zero.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)] // test harness

mod common;

use std::collections::BTreeMap;
use std::fmt::Write as _;

use common::docgen::{docx, para, sect};
use common::open_fonts::OpenFonts;
use uo_docx::DocView;
use uo_docx::read::{ReadOptions, read_document};
use uo_docx_layout::{Layout, LayoutEngine, LayoutOptions};
use uo_opc::package::OpenOptions;
use uo_opc::{Limits, Package};
use uo_render::Item;

fn lay(fonts: &OpenFonts, bytes: &[u8]) -> Layout {
    let pkg = Package::open(bytes, &Limits::DEFAULT, &OpenOptions::default()).unwrap();
    let doc = read_document(&pkg, &ReadOptions::default()).unwrap();
    LayoutEngine::new().layout(DocView::new(&doc), fonts, &LayoutOptions::default()).unwrap().clone()
}

/// A cell on the pages.
#[derive(Default)]
struct Seen {
    /// the characters painted
    chars: usize,
    /// the pages with text of it
    pages: Vec<usize>,
    /// the text painted outside of the shading of the cell, `(page, x, y)`
    outside: Vec<(usize, f64, f64)>,
}

fn seen(l: &Layout) -> BTreeMap<String, Seen> {
    let mut out: BTreeMap<String, Seen> = BTreeMap::new();
    for (n, p) in l.pages.iter().enumerate() {
        let list = &p.page.list;
        let mut rects: BTreeMap<String, Vec<[f64; 4]>> = BTreeMap::new();
        for it in &list.items {
            if let Item::Rect { x, y, w, h, fill, .. } = it {
                assert!(*h >= -0.01 && *w >= -0.01 && h.is_finite(), "page {n}: a rectangle of {w} x {h}");
                rects.entry(String::from_utf16_lossy(l.resources.symbols.get(*fill))).or_default().push([*x, *y, x + w, y + h]);
            }
        }
        for it in &list.items {
            let Item::Glyphs { color, y, glyphs, size_pt, .. } = it else { continue };
            let color = String::from_utf16_lossy(l.resources.symbols.get(*color));
            if !color.starts_with('A') {
                continue;
            }
            let s = out.entry(color.clone()).or_default();
            for k in glyphs.start as usize..(glyphs.start + glyphs.len) as usize {
                if list.glyphs.cp[k] <= 0x20 || list.glyphs.cp[k] == 0xa0 {
                    continue;
                }
                s.chars += 1;
                if s.pages.last() != Some(&n) {
                    s.pages.push(n);
                }
                // the middle of the x-height
                let (gx, gy) = (list.glyphs.x[k] + 1.0, y - size_pt * 5.0);
                let on = |r: &[f64; 4]| r[0] <= gx && gx <= r[2] && r[1] <= gy && gy <= r[3];
                if !rects.get(&color).is_some_and(|r| r.iter().any(on)) {
                    s.outside.push((n, gx, gy));
                }
            }
        }
    }
    out
}

struct Rng(u32);

impl Rng {
    fn below(&mut self, n: u32) -> u32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 17;
        self.0 ^= self.0 << 5;
        self.0 % n
    }
}

/// What a table has.
#[derive(Clone, Copy, Debug, Default)]
struct Kind {
    floating: bool,
    rtl: bool,
    spacing: u32,
    header: u32,
    border: &'static str,
    /// the last rows of a merge get no text of their own: the merged text needs more room than its rows
    tall: bool,
    nested: bool,
    /// in a section of two columns
    columns: bool,
}

/// The cells: colour → characters, and those of the header rows.
#[derive(Default)]
struct Cells {
    chars: BTreeMap<String, usize>,
    header: Vec<String>,
    /// vertically merged ones
    merged: Vec<String>,
}

fn text(cells: &mut Cells, color: &str, paras: u32) -> String {
    let mut out = String::new();
    for p in 0..paras {
        let words = format!("cell {color} has line {p}");
        *cells.chars.entry(color.to_owned()).or_default() += words.replace(' ', "").len();
        write!(
            out,
            r#"<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:rPr><w:color w:val="{color}"/><w:sz w:val="16"/></w:rPr><w:t>{words}</w:t></w:r></w:p>"#
        )
        .unwrap();
    }
    out
}

fn table(rng: &mut Rng, kind: Kind, cells: &mut Cells, id: &mut u32, depth: u32) -> String {
    let (rows, cols) = if depth == 0 { (26, 3) } else { (6, 2) };
    let width = if depth == 0 && kind.columns {
        1250
    } else if depth == 0 {
        2800
    } else {
        1100
    };
    let mut props = String::new();
    if kind.floating && depth == 0 {
        props.push_str(r#"<w:tblpPr w:leftFromText="141" w:rightFromText="141" w:vertAnchor="text" w:horzAnchor="margin" w:tblpX="60" w:tblpY="200"/>"#);
    }
    if kind.rtl {
        props.push_str("<w:bidiVisual/>");
    }
    if kind.spacing > 0 {
        write!(props, r#"<w:tblCellSpacing w:w="{}" w:type="dxa"/>"#, kind.spacing).unwrap();
    }
    if !kind.border.is_empty() {
        props.push_str("<w:tblBorders>");
        for side in ["top", "left", "bottom", "right", "insideH", "insideV"] {
            write!(props, r#"<w:{side} w:val="{}" w:sz="18" w:color="000000"/>"#, kind.border).unwrap();
        }
        props.push_str("</w:tblBorders>");
    }
    let mut out = format!(r#"<w:tbl><w:tblPr>{props}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>"#);
    for _ in 0..cols {
        write!(out, r#"<w:gridCol w:w="{width}"/>"#).unwrap();
    }
    out.push_str("</w:tblGrid>");
    // the rows a merge still covers in each column, and its colour
    let mut open: Vec<(u32, String)> = vec![(0, String::new()); cols];
    for r in 0..rows {
        let header = depth == 0 && r < kind.header;
        out.push_str(if header { "<w:tr><w:trPr><w:tblHeader/></w:trPr>" } else { "<w:tr>" });
        for (c, open) in open.iter_mut().enumerate() {
            let merge = if open.0 > 0 {
                open.0 -= 1;
                out.push_str(r#"<w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc>"#);
                continue;
            } else {
                // (a merge stays in the header rows or out of them)
                let room = if header { kind.header - r } else { rows - r };
                if room > 1 && rng.below(4) == 0 { 1 + rng.below(8.min(room - 1)) } else { 0 }
            };
            *id += 1;
            let color = format!("A{:05X}", *id * 37);
            if header {
                cells.header.push(color.clone());
            }
            if merge > 0 {
                cells.merged.push(color.clone());
                *open = (merge, color.clone());
            }
            let v = if merge > 0 { r#"<w:vMerge w:val="restart"/>"# } else { "" };
            write!(
                out,
                r#"<w:tc><w:tcPr><w:tcW w:w="{width}" w:type="dxa"/>{v}<w:shd w:val="clear" w:color="auto" w:fill="{color}"/></w:tcPr>"#
            )
            .unwrap();
            let paras = if merge > 0 && kind.tall { 2 + rng.below(30) } else { 1 + rng.below(if c == 0 { 5 } else { 3 }) };
            out.push_str(&text(cells, &color, paras));
            if kind.nested && depth == 0 && !header && c == 1 && rng.below(5) == 0 {
                out.push_str(&table(rng, kind, cells, id, 1));
                out.push_str("<w:p/>");
            }
            out.push_str("</w:tc>");
        }
        out.push_str("</w:tr>");
    }
    out.push_str("</w:tbl>");
    out
}

fn kinds() -> Vec<Kind> {
    let mut out = Vec::new();
    for border in ["", "single", "double", "thinThickLargeGap"] {
        for floating in [false, true] {
            for nested in [false, true] {
                for k in 0..5 {
                    out.push(Kind {
                        floating,
                        nested,
                        rtl: k == 1,
                        spacing: if k == 2 { 40 } else { 0 },
                        header: [0, 2, 1, 0, 0][k],
                        border,
                        tall: k == 3,
                        columns: k == 4,
                    });
                }
            }
        }
    }
    out
}

#[test]
fn every_cell_is_painted_once_on_its_shading() {
    let fonts = OpenFonts::at(&common::repo());
    let mut wrong = Vec::new();
    for (n, kind) in kinds().into_iter().enumerate() {
        // (UO_TABLES_SEEDS: more of them; and those that once found an error)
        let seeds = std::env::var("UO_TABLES_SEEDS").ok().and_then(|s| s.parse().ok()).unwrap_or(3);
        let found = [(8, 19), (18, 11), (56, 26), (78, 29)].into_iter().filter(|f| f.0 == n && f.1 >= seeds).map(|f| f.1);
        for seed in (0..seeds).chain(found) {
            let mut rng = Rng(0x9e37_79b9 ^ (n as u32 * 131 + seed * 7 + 1));
            let (mut cells, mut id) = (Cells::default(), 0);
            let before = rng.below(if kind.columns { 60 } else { 30 }) as usize;
            let mut body: String = (0..before).map(|k| para("", 12, k)).collect();
            body.push_str(&table(&mut rng, kind, &mut cells, &mut id, 0));
            body.push_str(&para("", 40, 1));
            let l = lay(&fonts, &docx(&body, &sect(if kind.columns { 2 } else { 1 }, "", ""), ""));
            if let Ok(c) = std::env::var("UO_TABLES_DUMP")
                && c == format!("{n}/{seed}")
            {
                for (p, page) in l.pages.iter().enumerate() {
                    for it in &page.page.list.items {
                        match it {
                            Item::Rect { x, y, w, h, fill, .. } => {
                                eprintln!(
                                    "p{p} rect {x:.0} {y:.0} {:.0} {:.0} {}",
                                    x + w,
                                    y + h,
                                    String::from_utf16_lossy(l.resources.symbols.get(*fill))
                                );
                            }
                            Item::Glyphs { y, color, .. } => {
                                eprintln!("p{p} text {y:.0} {}", String::from_utf16_lossy(l.resources.symbols.get(*color)))
                            }
                            _ => {}
                        }
                    }
                }
            }
            let seen = seen(&l);
            for (color, chars) in &cells.chars {
                let what = format!("{n}/{seed} {kind:?}, cell {color}{}", if cells.merged.contains(color) { " (merged)" } else { "" });
                let Some(s) = seen.get(color) else {
                    wrong.push(format!("{what}: not painted"));
                    continue;
                };
                if cells.header.contains(color) {
                    // (a header row may itself be cut between two pages: then it is once on both)
                    if s.chars % chars != 0 || s.chars / chars > s.pages.len() {
                        wrong.push(format!("{what}: a header cell of {chars} characters painted {} on {:?}", s.chars, s.pages));
                    }
                } else if s.chars != *chars {
                    wrong.push(format!("{what}: {} of {chars} characters, on the pages {:?}", s.chars, s.pages));
                }
                if let Some((p, x, y)) = s.outside.first() {
                    wrong.push(format!("{what}: {} characters off its shading, the first on page {p} at {x:.0},{y:.0}", s.outside.len()));
                }
            }
            for (p, page) in l.pages.iter().enumerate() {
                for it in &page.page.list.items {
                    if let Item::Rect { y, h, fill, .. } = it
                        && l.resources.symbols.get(*fill).first() == Some(&u16::from(b'A'))
                        && y + h > 16838.0 - 1417.0 + 1.0
                    {
                        let fill = String::from_utf16_lossy(l.resources.symbols.get(*fill));
                        wrong.push(format!("{n}/{seed} {kind:?}: the shading {fill} goes to {:.0} on page {p}", y + h));
                    }
                }
            }
        }
    }
    assert!(
        wrong.is_empty(),
        "{} problems:\n{}",
        wrong.len(),
        wrong.iter().take(std::env::var("UO_TABLES_ALL").map_or(40, |_| 9999)).cloned().collect::<Vec<_>>().join("\n")
    );
}

/// The text of a merged cell that is longer than the page goes on from page to page: none is lost.
#[test]
fn a_merged_cell_longer_than_a_page_keeps_its_text() {
    let fonts = OpenFonts::at(&common::repo());
    let mut wrong = Vec::new();
    for (what, floating, nested) in [("body", false, false), ("floating", true, false), ("nested", false, true)] {
        let mut cells = Cells::default();
        let shade = |c: &str| format!(r#"<w:shd w:val="clear" w:color="auto" w:fill="{c}"/>"#);
        let place = if floating { r#"<w:tblpPr w:vertAnchor="text" w:horzAnchor="margin" w:tblpX="60" w:tblpY="200"/>"# } else { "" };
        let mut t = format!(
            r#"<w:tbl><w:tblPr>{place}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="2600"/><w:gridCol w:w="2600"/></w:tblGrid>"#
        );
        for r in 0..6 {
            let merge = if r == 1 {
                r#"<w:vMerge w:val="restart"/>"#
            } else if r == 2 || r == 3 {
                "<w:vMerge/>"
            } else {
                ""
            };
            let (a, b) = (format!("A1{r:04}"), format!("A2{r:04}"));
            let left = if r == 2 || r == 3 { "<w:p/>".to_owned() } else { text(&mut cells, &a, if r == 1 { 230 } else { 2 }) };
            write!(t, "<w:tr><w:tc><w:tcPr>{merge}{}</w:tcPr>{left}</w:tc>", shade(&a)).unwrap();
            write!(t, "<w:tc><w:tcPr>{}</w:tcPr>{}</w:tc></w:tr>", shade(&b), text(&mut cells, &b, 2)).unwrap();
        }
        t.push_str("</w:tbl>");
        if nested {
            t = format!(
                r#"<w:tbl><w:tblPr><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="7000"/></w:tblGrid><w:tr><w:tc>{t}<w:p/></w:tc></w:tr></w:tbl>"#
            );
        }
        let l = lay(&fonts, &docx(&(para("", 30, 1) + &t + &para("", 5, 2)), &sect(1, "", ""), ""));
        let seen = seen(&l);
        if l.pages.len() > 9 {
            wrong.push(format!("{what}: {} pages", l.pages.len()));
        }
        for (color, chars) in &cells.chars {
            let s = seen.get(color);
            if s.is_none_or(|s| s.chars != *chars || !s.outside.is_empty()) {
                let of = s.map(|s| (s.chars, s.pages.clone(), s.outside.first().copied()));
                wrong.push(format!("{what} {color}: {chars} characters, painted {of:?}"));
            }
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}
