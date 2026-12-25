//! Documents made to break the layout: VML paths and formulas, wrap polygons, chains of text boxes that go in circles and very
//! large tables. The layout ends (with pages or with an error), in time that grows with the document and not with its square,
//! and nothing it paints is at a place that is not a number.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::print_stdout)] // test harness

mod common;

use std::fmt::Write as _;
use std::time::{Duration, Instant};

use common::docgen::{docx, para, sect};
use common::open_fonts::OpenFonts;
use uo_docx::DocView;
use uo_docx::read::{ReadOptions, read_document};
use uo_docx_layout::{Layout, LayoutEngine, LayoutOptions};
use uo_opc::package::OpenOptions;
use uo_opc::{Limits, Package};

/// The layout of a body, and the time that reading and laying it out took.
fn lay(fonts: &OpenFonts, body: &str) -> (Option<Layout>, Duration) {
    let bytes = docx(body, &sect(1, "", ""), "");
    let t = Instant::now();
    let pkg = Package::open(&bytes, &Limits::DEFAULT, &OpenOptions::default()).unwrap();
    let doc = read_document(&pkg, &ReadOptions::default()).unwrap();
    let out = LayoutEngine::new().layout(DocView::new(&doc), fonts, &LayoutOptions::default()).ok().cloned();
    (out, t.elapsed())
}

/// No number of the pages is infinite or none (their `Debug` text says so).
fn finite(what: &str, l: &Layout) {
    for (n, p) in l.pages.iter().enumerate() {
        for it in &p.page.list.items {
            let s = format!("{it:?}");
            assert!(!s.contains("NaN") && !s.contains("inf"), "{what}, page {n}: {s:.400}");
        }
        for (k, v) in p.page.list.glyphs.x.iter().enumerate() {
            assert!(v.is_finite(), "{what}, page {n}: glyph {k} at {v}");
        }
    }
}

/// `make(n)` and `make(4 n)`: at most eight times the time (four is what a linear one takes). The clock also counts what else
/// the machine does, so one good measure of five is enough.
fn linear(fonts: &OpenFonts, what: &str, n: usize, make: impl Fn(usize) -> String) {
    let (small_doc, large_doc) = (make(n), make(4 * n));
    let (mut small, mut large) = (Duration::MAX, Duration::MAX);
    for _ in 0..5 {
        small = small.min(lay(fonts, &small_doc).1);
        large = large.min(lay(fonts, &large_doc).1);
        // (a short one says nothing)
        if large < small * 8 || large < Duration::from_millis(400) {
            println!("{what}: {n} in {small:?}, {} in {large:?}", 4 * n);
            return;
        }
    }
    panic!("{what}: {n} in {small:?}, {} in {large:?}", 4 * n);
}

fn shape(attrs: &str, style: &str, inner: &str) -> String {
    format!(
        r#"<w:p><w:r><w:pict><v:shape {attrs} style="position:absolute;width:90pt;height:60pt;{style}">{inner}</v:shape></w:pict></w:r></w:p>"#
    )
}

#[test]
fn hostile_vml_geometry() {
    let fonts = OpenFonts::at(&common::repo());
    let long = "l1,2".repeat(40_000);
    let far = "r1e308,1e308".repeat(8);
    let paths = [
        "",
        "e",
        "eeeeeeee",
        "m,l,,,xe",
        "m@0,@1l@2@3xe",
        "m1e308,-1e308l1e309,5r1e308,1e308xe",
        &far,
        "ae1,2,3,4,1e300,1e300",
        "ae0,0,1e200,1e-200,5,5xe",
        "wa0,0,0,0,1,1,2,2x",
        "wr-1e308,-1e308,1e308,1e308,0,0,1,1xe",
        "at0,0,9,9,4,4,4,4xe",
        "qx9qy",
        "qb1,1,1e308,2,3,3xe",
        "nfnsnfx",
        "v1,2,3,4,5,6,1e308,1e308,1e308,1e308,1e308,1e308xe",
        "m#0,#64l#99999999999999999999,@-1xe",
        "m\u{e9}l\u{1f600}5,5xe",
        &long,
    ];
    let sizes = ["", "0,0", "-5,-5", "1e-300,1e-300", "1e308,1e308", "NaN,5", ",", "21600,21600"];
    let formulas = [
        "",
        "prod 1e200 1e200 1",
        "sum 1e308 1e308 0",
        "sqrt -1",
        "ellipse 5 0 1",
        "tan 1 5898240",
        "prod @1 @2 @3",
        "atan2 0 0",
        "mod 1e200 1e200 0",
        "val",
        "nonsense 1 2 3",
        "prod pixelWidth emuWidth 0",
    ];
    for path in paths {
        let mut body = String::new();
        for (k, size) in sizes.into_iter().enumerate() {
            let list: String = (0..4).map(|i| format!(r#"<v:f eqn="{}"/>"#, formulas[(k * 5 + i * 3) % formulas.len()])).collect();
            let attrs = format!(r#"path="{path}" coordsize="{size}" coordorigin="{}" adj="1e308,,-5,x""#, sizes[(k + 3) % sizes.len()]);
            for wrap in ["", r#"<w10:wrap type="tight"/>"#] {
                let inner = format!(
                    r#"<v:formulas>{list}</v:formulas><v:path textboxrect="@0,#0,@1,@2;5"/><v:shadow on="t" offset="1e300pt,NaNpt"/><v:textbox><w:txbxContent>{}</w:txbxContent></v:textbox>{wrap}"#,
                    para("", 5, k)
                );
                body.push_str(&shape(&attrs, "rotation:1e300;margin-left:5pt", &inner));
                body.push_str(&para("", 30, k));
            }
        }
        if let (Some(l), _) = lay(&fonts, &body) {
            finite(&format!("path {path:.40}"), &l);
        }
    }
}

/// Every shape reads the geometry of its type again: a long path and many short shapes make a small file and much work.
#[test]
fn many_shapes_of_a_long_type() {
    let fonts = OpenFonts::at(&common::repo());
    let ty = format!(
        r#"<w:p><w:r><w:pict><v:shapetype id="_x0000_t999" coordsize="21600,21600" path="m0,0{}xe"/></w:pict></w:r></w:p>"#,
        "l5,900".repeat(60_000)
    );
    let one = r##"<w:p><w:r><w:pict><v:shape type="#_x0000_t999" style="position:absolute;width:9pt;height:9pt"/></w:pict></w:r></w:p>"##;
    let (l, t) = lay(&fonts, &(ty + &one.repeat(8_000)));
    assert!(l.is_some() && t < Duration::from_secs(20), "{t:?}");
}

fn anchor(id: usize, wrap: &str, inner: &str) -> String {
    format!(
        r#"<w:drawing><wp:anchor distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="{id}" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>900000</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="1800000" cy="1200000"/>{wrap}<wp:docPr id="{id}" name="b{id}"/><a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1800000" cy="1200000"/></a:xfrm><a:prstGeom prst="rect"/></wps:spPr>{inner}<wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing>"#
    )
}

fn polygon(points: impl Iterator<Item = (i64, i64)>) -> String {
    let mut out = String::from(r#"<wp:wrapTight wrapText="bothSides"><wp:wrapPolygon edited="1">"#);
    for (k, (x, y)) in points.enumerate() {
        write!(out, r#"<wp:{} x="{x}" y="{y}"/>"#, if k == 0 { "start" } else { "lineTo" }).unwrap();
    }
    out + "</wp:wrapPolygon></wp:wrapTight>"
}

#[test]
fn hostile_wrap_polygons() {
    let fonts = OpenFonts::at(&common::repo());
    let huge = i64::MAX;
    let polygons = [
        polygon([].into_iter()),
        polygon([(5, 5)].into_iter()),
        polygon([(0, 0), (0, 0), (0, 0)].into_iter()),
        polygon([(-huge, -huge), (huge, huge), (0, huge)].into_iter()),
        polygon([(0, 0), (21600, 21600), (21600, 0), (0, 21600)].into_iter()),
        polygon([(0, 10_800), (21_600, 10_800), (0, 10_800)].into_iter()),
    ];
    for (k, p) in polygons.iter().enumerate() {
        let body = format!("<w:p><w:r>{}</w:r></w:p>", anchor(k + 1, p, "")) + &para("", 200, k);
        let (l, _) = lay(&fonts, &body);
        finite(&format!("polygon {k}"), &l.unwrap());
    }
    // a comb: every line crosses all of its teeth
    linear(&fonts, "points of a wrap polygon", 4_000, |n| {
        let comb = (0..n as i64).map(|i| (i * 21_600 / n as i64, if i % 2 == 0 { 0 } else { 21_600 }));
        format!("<w:p><w:r>{}</w:r></w:p>", anchor(1, &polygon(comb), "")) + &para("", 400, 1)
    });
}

#[test]
fn linked_boxes_in_a_circle() {
    let fonts = OpenFonts::at(&common::repo());
    let text = |id: u32| format!(r#"<wps:txbx id="{id}"><w:txbxContent>{}</w:txbxContent></wps:txbx>"#, para("", 300, 1));
    let link = |id: u32, seq: u32| format!(r#"<wps:linkedTxbx id="{id}" seq="{seq}"/>"#);
    // a box without a first one, two with the same place, places far apart, two first ones
    let chains: [Vec<String>; 5] = [
        vec![link(1, 1), link(1, 2)],
        vec![text(1), link(1, 1), link(1, 1), link(1, 1)],
        vec![link(1, 4_000_000_000), text(1), link(1, 7), link(1, 0)],
        vec![text(1), text(1), link(1, 1)],
        vec![text(1), link(2, 1), text(2), link(1, 1)],
    ];
    for (k, c) in chains.iter().enumerate() {
        let body: String = c
            .iter()
            .enumerate()
            .map(|(i, b)| format!("<w:p><w:r>{}</w:r></w:p>", anchor(i + 1, "<wp:wrapSquare wrapText=\"bothSides\"/>", b)))
            .collect();
        let (l, _) = lay(&fonts, &body);
        finite(&format!("chain {k}"), &l.unwrap());
    }
    let vml = |id: &str, next: &str| {
        shape(
            &format!(r##"id="{id}" type="#_x0000_t202""##),
            "",
            &format!(r##"<v:textbox style="mso-next-textbox:#{next}"><w:txbxContent>{}</w:txbxContent></v:textbox>"##, para("", 300, 2)),
        )
    };
    for (k, c) in
        [vec![("a", "a")], vec![("a", "b"), ("b", "a")], vec![("a", "b"), ("b", "c"), ("c", "b")], vec![("a", "c"), ("b", "c"), ("c", "x")]]
            .iter()
            .enumerate()
    {
        let body: String = c.iter().map(|(a, b)| vml(a, b)).collect();
        let (l, _) = lay(&fonts, &body);
        finite(&format!("VML chain {k}"), &l.unwrap());
    }
    linear(&fonts, "boxes of a chain", 100, |n| {
        let first = format!(r#"<wps:txbx id="1"><w:txbxContent>{}</w:txbxContent></wps:txbx>"#, para("", 60, 1).repeat(n));
        (0..n)
            .map(|i| {
                format!(
                    "<w:p><w:r>{}</w:r></w:p>",
                    anchor(i + 1, "<wp:wrapNone/>", &if i == 0 { first.clone() } else { link(1, i as u32) })
                )
            })
            .collect()
    });
}

/// `rows` rows of 3 cells; `cell(r, c)`: the properties of a cell and its text.
fn table(props: &str, rows: usize, cell: impl Fn(usize, usize) -> (String, String)) -> String {
    let mut out = format!(
        r#"<w:tbl><w:tblPr>{props}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="2700"/><w:gridCol w:w="2700"/><w:gridCol w:w="2700"/></w:tblGrid>"#
    );
    for r in 0..rows {
        out.push_str("<w:tr>");
        for c in 0..3 {
            let (p, t) = cell(r, c);
            write!(out, r#"<w:tc><w:tcPr>{p}<w:shd w:val="clear" w:color="auto" w:fill="DDEEFF"/></w:tcPr><w:p><w:r><w:t>{t}</w:t></w:r></w:p></w:tc>"#).unwrap();
        }
        out.push_str("</w:tr>");
    }
    out + "</w:tbl><w:p/>"
}

const BORDERS: &str = r#"<w:tblBorders><w:top w:val="double" w:sz="12" w:color="000000"/><w:left w:val="single" w:sz="12" w:color="000000"/><w:bottom w:val="double" w:sz="12" w:color="000000"/><w:right w:val="single" w:sz="12" w:color="000000"/><w:insideH w:val="double" w:sz="6" w:color="000000"/><w:insideV w:val="single" w:sz="6" w:color="000000"/></w:tblBorders>"#;

#[test]
fn large_tables() {
    let fonts = OpenFonts::at(&common::repo());
    let merge =
        |r: usize, len: usize| if r.is_multiple_of(len) { r#"<w:vMerge w:val="restart"/>"#.to_owned() } else { "<w:vMerge/>".to_owned() };
    let float = r#"<w:tblpPr w:vertAnchor="text" w:horzAnchor="margin" w:tblpX="60" w:tblpY="200"/>"#;
    linear(&fonts, "rows", 1_000, |n| table(BORDERS, n, |r, c| (String::new(), format!("r{r} c{c}"))));
    linear(&fonts, "rows with short merges", 1_000, |n| {
        table(BORDERS, n, |r, c| (if c == 0 { merge(r, 4) } else { String::new() }, format!("r{r} c{c}")))
    });
    linear(&fonts, "rows under one merge", 1_000, |n| {
        table(BORDERS, n, |r, c| (if c == 0 { merge(r, n) } else { String::new() }, format!("r{r} c{c}")))
    });
    linear(&fonts, "rows with cell spacing", 1_000, |n| {
        table(&(r#"<w:tblCellSpacing w:w="30" w:type="dxa"/>"#.to_owned() + BORDERS), n, |r, c| {
            (if c == 0 { merge(r, 9) } else { String::new() }, format!("r{r} c{c}"))
        })
    });
    linear(&fonts, "rows of a floating table", 500, |n| {
        table(&(float.to_owned() + BORDERS), n, |r, c| (if c == 0 { merge(r, 4) } else { String::new() }, format!("r{r} c{c}")))
    });
    linear(&fonts, "rows of a floating table under one merge", 500, |n| {
        table(&(float.to_owned() + BORDERS), n, |r, c| (if c == 0 { merge(r, n) } else { String::new() }, format!("r{r} c{c}")))
    });
    let auto = |n: usize| {
        table(BORDERS, n, |r, c| (String::new(), common::docgen::words(6, r * 3 + c))).replace(r#"<w:tblLayout w:type="fixed"/>"#, "")
    };
    linear(&fonts, "rows of a table that fits its contents", 1_000, auto);
    // (a cell of many pages copies what is left of it on each one: quadratic, but some hundred pages take seconds)
    let long = "palavra ".repeat(12);
    let (l, t) = lay(&fonts, &table(BORDERS, 1, |_, _| (String::new(), long.repeat(1_500))));
    assert!(l.is_some_and(|l| l.pages.len() > 100) && t < Duration::from_secs(30), "text of one cell: {t:?}");
    let one = |r: usize, c: usize| {
        (if c == 0 { merge(r, 3) } else { String::new() }, if r == 0 && c == 0 { long.repeat(1_500) } else { "x".into() })
    };
    let (l, t) = lay(&fonts, &table(BORDERS, 3, one));
    assert!(l.is_some_and(|l| l.pages.len() > 100) && t < Duration::from_secs(30), "text of one merged cell: {t:?}");
    linear(&fonts, "rows of a nested table", 300, |n| {
        let inner = table(BORDERS, n, |r, c| (if c == 0 { merge(r, 4) } else { String::new() }, format!("r{r} c{c}")));
        format!(r#"<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="8500"/></w:tblGrid><w:tr><w:tc>{inner}</w:tc></w:tr></w:tbl><w:p/>"#)
    });
}
