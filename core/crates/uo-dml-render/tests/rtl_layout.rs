//! Front D: right-to-left paragraphs laid out as PowerPoint 365 draws them (`core/tests/fixtures/rtl-layout-oracle/ppt.json`,
//! lab `write/tools/bidi-lab/layout-run.mjs`; record `uo-dml-render.md` "Right-to-left paragraphs"). The oracle's text boxes
//! use Liberation Serif (OFL, in `shared/fonts/files`), which PowerPoint drew itself, so the layout here measures with the
//! same advances: every word of every line is compared — its text, its left and right edges (pt, within the 1/8-pt grid
//! PowerPoint rounds to) and the order of the words on the line. The XML of each case goes through the reader
//! (`read_tx_body`: `a:pPr rtl`, `a:bodyPr rtlCol`, bullets) under PowerPoint's rules; the TS rules keep the old layout.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::too_many_arguments, clippy::type_complexity)]

#[path = "../../uo-text/tests/support/json.rs"]
mod json;

use std::sync::Arc;

use json::J;
use uo_dml_render::SlidesRules;
use uo_dml_render::model::TextBody;
use uo_dml_render::text::{
    LayoutTextOptions, MAX_ROUNDS, MeasureReq, MeasureTable, Measurer, TextLayoutResult, layout_text_body, need_measures,
};
use uo_fonts::Face;

const EMU: f64 = 12700.0;

fn repo() -> std::path::PathBuf {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn font(name: &str) -> Arc<Face> {
    let bytes = std::fs::read(repo().join("shared/fonts/files").join(name)).unwrap();
    Arc::new(Face::parse(bytes.into(), &uo_fonts::limits::FontLimits::NATIVE).unwrap())
}

struct Fonts {
    regular: Arc<Face>,
    bold: Arc<Face>,
}

impl Fonts {
    fn face(&self, bold: bool) -> &Face {
        if bold { &self.bold } else { &self.regular }
    }
    /// Advance of `cp` in pt at `size`.
    fn adv(&self, bold: bool, cp: char, size: f64) -> f64 {
        let f = self.face(bold);
        f64::from(f.advance_width(f.glyph_id(u32::from(cp)))) * size / f64::from(f.metrics().units_per_em)
    }
    fn width(&self, bold: bool, text: &str, size: f64) -> f64 {
        text.chars().map(|c| self.adv(bold, c, size)).sum()
    }
}

/// The measure table's answers from the Liberation Serif advances (no kerning: the oracle's runs have none).
fn answer(fonts: &Fonts, t: &mut MeasureTable, need: &[MeasureReq]) {
    for r in need {
        match r {
            MeasureReq::CharAt1000 { face, ch } => t.set_char_at_1000(face, *ch, fonts.adv(face.bold, *ch, 1000.0)),
            MeasureReq::KernAt1000 { face, text } => {
                let w = fonts.width(face.bold, text, 1000.0);
                t.set_kern_at_1000(face, text, w, w);
            }
            MeasureReq::Width(k) => t.set_width(k, fonts.width(k.face.bold, &k.text, k.size_px.value())),
            MeasureReq::Metrics(k) => {
                let px = k.size_px.value();
                let f = fonts.face(k.face.bold);
                let m = f.metrics();
                let upem = f64::from(m.units_per_em);
                let (a, d) = uo_dml_render::text::ppt_line_box(
                    m.us_win_ascent,
                    m.us_win_descent,
                    m.s_typo_ascender,
                    m.s_typo_descender,
                    m.s_typo_line_gap,
                    m.fs_selection & 0x80 != 0,
                );
                let w = fonts.width(k.face.bold, &k.text, px);
                t.set_metrics(
                    k,
                    uo_dml_render::text::TextMetrics {
                        width: w,
                        actual_right: w,
                        font_ascent: Some(a * px / upem),
                        font_descent: Some(d * px / upem),
                        ..Default::default()
                    },
                );
            }
            MeasureReq::FontAvailable { family } => t.set_font_available(family, true),
            _ => {}
        }
    }
}

fn esc(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

/// The case's `p:txBody` XML (the lab's `layout-gen.mjs`, without the colour) read by the shape reader.
fn body_of(case: &J) -> TextBody {
    let bx = case.get("box").unwrap();
    let body = bx.get("body").unwrap();
    let mut attrs = String::from("wrap=\"square\"");
    for k in ["lIns", "rIns", "tIns", "bIns", "numCol", "spcCol", "rtlCol"] {
        if let Some(v) = body.get(k).and_then(J::num) {
            attrs.push_str(&format!(" {k}=\"{v}\""));
        }
    }
    let mut xml = format!(
        "<p:txBody xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" xmlns:p=\"http://schemas.openxmlformats.org/presentationml/2006/main\"><a:bodyPr {attrs} anchor=\"t\"><a:noAutofit/></a:bodyPr><a:lstStyle/>"
    );
    for p in case.get("paras").unwrap().arr() {
        let ppr = p.get("ppr").unwrap();
        let mut pa = String::new();
        if let J::Obj(fields) = ppr {
            for (k, v) in fields {
                let v = match v {
                    J::Num(n) => format!("{n}"),
                    J::Str(s) => s.clone(),
                    _ => continue,
                };
                pa.push_str(&format!(" {k}=\"{v}\""));
            }
        }
        let inner = p.get("pprInner").and_then(J::str).unwrap_or("");
        xml.push_str(&format!("<a:p><a:pPr{pa}>{inner}</a:pPr>"));
        for r in p.get("runs").unwrap().arr() {
            let t = r.get("t").and_then(J::str).unwrap();
            let fam = r.get("font").and_then(J::str).unwrap_or("Liberation Serif");
            let b = if r.get("b").and_then(J::num) == Some(1.0) { " b=\"1\"" } else { "" };
            // the lab's languages: the one named, none, or the script's
            let lang = match r.get("lang") {
                Some(J::Str(l)) => format!(" lang=\"{l}\""),
                Some(_) => String::new(),
                None if t.chars().any(|c| ('\u{590}'..='\u{5fe}').contains(&c)) => " lang=\"he-IL\"".into(),
                None if t.chars().any(|c| ('\u{600}'..='\u{6ff}').contains(&c)) => " lang=\"ar-SA\"".into(),
                None => " lang=\"en-US\"".into(),
            };
            for (i, part) in t.split('\t').enumerate() {
                let rpr = format!("<a:rPr{lang} sz=\"2400\"{b}><a:latin typeface=\"{fam}\"/><a:cs typeface=\"{fam}\"/></a:rPr>");
                if i > 0 {
                    xml.push_str(&format!("<a:r>{rpr}<a:t>\t</a:t></a:r>"));
                }
                if !part.is_empty() {
                    xml.push_str(&format!("<a:r>{rpr}<a:t>{}</a:t></a:r>", esc(part)));
                }
            }
        }
        xml.push_str("</a:p>");
    }
    xml.push_str("</p:txBody>");
    let doc = uo_opc::xml::parse(xml, &uo_opc::xml::ParseOptions::default()).unwrap();
    let root = doc.root();
    let el = root.first_child("p:txBody").unwrap_or(root);
    uo_dml_render::read_text::read_tx_body(el, &uo_dml_render::theme::Theme::default(), None, None)
}

fn lay(fonts: &Fonts, tb: &TextBody, w: f64, h: f64, rules: SlidesRules) -> TextLayoutResult {
    let o = LayoutTextOptions { rules, default_font: Some("Liberation Serif".into()), ..LayoutTextOptions::default() };
    let mut t = MeasureTable::default();
    let mut rounds = 0;
    loop {
        let need = need_measures(tb, w, h, Measurer::Ppt, &t, &o);
        if need.is_empty() {
            break;
        }
        rounds += 1;
        assert!(rounds <= MAX_ROUNDS);
        answer(fonts, &mut t, &need);
    }
    layout_text_body(tb, w, h, Measurer::Ppt, &t, &o).unwrap()
}

/// The words (maximal runs without spaces) of a drawn piece with their edges (pt): an RTL piece's characters run from its
/// right edge leftwards.
fn words(fonts: &Fonts, bold: bool, text: &str, rtl: bool, l: f64, r: f64, size: f64, out: &mut Vec<(String, f64, f64)>) {
    let mut cur = String::new();
    let mut start = 0.0;
    let mut pos = if rtl { r } else { l };
    let flush = |cur: &mut String, a: f64, b: f64, out: &mut Vec<(String, f64, f64)>| {
        if !cur.is_empty() {
            out.push((std::mem::take(cur), uo_jsnum::math::min(a, b), uo_jsnum::math::max(a, b)));
        }
    };
    // a word: letters and digits, or one punctuation mark (PowerPoint draws punctuation as elements of its own)
    let mut alnum = false;
    for c in text.chars() {
        let a = fonts.adv(bold, c, size);
        let next = if rtl { pos - a } else { pos + a };
        if c == ' ' || c == '\t' {
            flush(&mut cur, start, pos, out);
        } else {
            let an = c.is_alphanumeric();
            if !cur.is_empty() && (an != alnum || !an) {
                flush(&mut cur, start, pos, out);
            }
            if cur.is_empty() {
                start = pos;
                alnum = an;
            }
            cur.push(c);
        }
        pos = next;
    }
    flush(&mut cur, start, pos, out);
}

/// `text` in visual order with an RTL base (UAX #9, mirrored characters at odd levels): what `ctx.direction = 'rtl'` draws.
fn visual_rtl(text: &str) -> String {
    use uo_text::bidi::{BaseDirection, BidiParagraph, BidiRules, BidiScratch, line_levels, line_visual_to_logical, mirror, resolve_str};
    let (mut p, mut s) = (BidiParagraph::default(), BidiScratch::new());
    resolve_str(text, BaseDirection::Rtl, &[], &[], &BidiRules::UAX9, &mut s, &mut p);
    let n = u32::try_from(text.len()).unwrap();
    let (mut order, mut lv) = (Vec::new(), Vec::new());
    line_visual_to_logical(&p, 0..n, &mut s, &mut order);
    line_levels(&p, 0..n, &mut s, &mut lv);
    let mut out = String::new();
    for &b in &order {
        let b = b as usize;
        if !text.is_char_boundary(b) {
            continue;
        }
        let c = text[b..].chars().next().unwrap();
        let c = if lv[b].is_rtl() { mirror(u32::from(c)).and_then(char::from_u32).unwrap_or(c) } else { c };
        out.push(c);
    }
    out
}

fn sorted(mut v: Vec<(String, f64, f64)>) -> Vec<(String, f64, f64)> {
    v.sort_by(|a, b| a.1.total_cmp(&b.1));
    v
}

/// Cases left out of the replay, with the reason.
const SKIP: &[(&str, &str)] = &[
    ("ara-", "Times New Roman (Arabic): not in the repository; checked locally (uo-pptx `rtl_pdf` shaping notes)"),
    (
        "columns",
        "the column break: PowerPoint keeps a line whose top is inside the box (3 lines of 28.8 pt in 58 pt), the layout moves it when its bottom passes — an LTR rule, recorded, not front D; the column order is `columns_run_right_to_left`",
    ),
];

#[test]
fn powerpoint_right_to_left_paragraphs() {
    let fonts = Fonts { regular: font("liberationserif-regular.ttf"), bold: font("liberationserif-bold.ttf") };
    let fx = json::parse(&std::fs::read_to_string(repo().join("core/tests/fixtures/rtl-layout-oracle/ppt.json")).unwrap()).unwrap();
    let (mut ok, mut n) = (0, 0);
    let mut fails: Vec<String> = Vec::new();
    for case in fx.get("cases").unwrap().arr() {
        let id = case.get("id").and_then(J::str).unwrap();
        let slide = case.get("slide").and_then(J::str).unwrap();
        if SKIP.iter().any(|(k, _)| id.starts_with(k) || slide.starts_with(k)) {
            continue;
        }
        n += 1;
        let bx = case.get("box").unwrap();
        let (bx_x, bx_y, bx_w, bx_h) = (
            bx.get("x").and_then(J::num).unwrap(),
            bx.get("y").and_then(J::num).unwrap(),
            bx.get("w").and_then(J::num).unwrap(),
            bx.get("h").and_then(J::num).unwrap(),
        );
        let tb = body_of(case);
        let lay = lay(&fonts, &tb, bx_w * EMU, bx_h * EMU, SlidesRules::default());
        // PowerPoint's lines of this box: the fixture's window around the box also catches the lines of its neighbours, so
        // the lines taken are the ones on a baseline of this layout (the baselines are PowerPoint's: `ppt_baseline`)
        let ours: Vec<f64> = lay.lines.iter().map(|l| bx_y + l.baseline / EMU).collect();
        let ppt_lines: Vec<&J> = case
            .get("lines")
            .unwrap()
            .arr()
            .iter()
            .filter(|l| {
                let y = l.get("y").and_then(J::num).unwrap();
                ours.iter().any(|o| (o - y).abs() < 1.0)
            })
            .collect();
        let mut want = Vec::new();
        for l in &ppt_lines {
            let y = l.get("y").and_then(J::num).unwrap();
            let mut ws = Vec::new();
            for e in l.get("els").unwrap().arr() {
                let rtl = e.get("rtl") == Some(&J::Bool(true));
                let text = e.get("text").and_then(J::str).unwrap();
                let (le, re) = (e.get("l").and_then(J::num).unwrap(), e.get("r").and_then(J::num).unwrap());
                // bold or not: the face whose advances fit the element's width
                let bold = (fonts.width(true, text, 24.0) - (re - le)).abs() < (fonts.width(false, text, 24.0) - (re - le)).abs();
                words(&fonts, bold, text, rtl, le, re, 24.0, &mut ws);
            }
            want.push((y, sorted(ws)));
        }
        let mut got = Vec::new();
        for pl in &lay.lines {
            let mut ws = Vec::new();
            for r in &pl.runs {
                let (le, re) = (bx_x + r.x / EMU, bx_x + (r.x + r.w) / EMU);
                words(&fonts, r.font.bold, &r.text, r.rtl, le, re, r.font.size_pt, &mut ws);
            }
            if let Some(b) = &pl.bullet {
                let bl = bx_x + b.x / EMU;
                let bw = fonts.width(false, &b.text, b.font.size_pt);
                // a right-to-left bullet as the painter shows it: ordered with an RTL base, mirrored at odd levels
                let text = if b.rtl { visual_rtl(&b.text) } else { b.text.clone() };
                words(&fonts, false, &text, false, bl, bl + bw, b.font.size_pt, &mut ws);
            }
            got.push((bx_y + pl.baseline / EMU, sorted(ws)));
        }
        // the lines in order of their baselines (columns: by column, then by line)
        want.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.first().map_or(0.0, |w| w.1).total_cmp(&b.1.first().map_or(0.0, |w| w.1))));
        got.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.first().map_or(0.0, |w| w.1).total_cmp(&b.1.first().map_or(0.0, |w| w.1))));
        let flat = |v: &[(f64, Vec<(String, f64, f64)>)]| -> Vec<(String, f64, f64)> { v.iter().flat_map(|(_, ws)| ws.clone()).collect() };
        let (wf, gf) = (flat(&want), flat(&got));
        let mut bad = Vec::new();
        if wf.len() == gf.len() {
            for (w, g) in wf.iter().zip(&gf) {
                // the bullet characters are drawn in their own font (Arial): their text is compared, the edges loosely
                let tol = if w.0.chars().all(|c| !c.is_alphanumeric() && c != '.') { 2.5 } else { 0.75 };
                if w.0 != g.0 || (w.1 - g.1).abs() > tol || (w.2 - g.2).abs() > tol {
                    bad.push(format!("{} {:.2}-{:.2} | ours {} {:.2}-{:.2}", w.0, w.1, w.2, g.0, g.1, g.2));
                }
            }
        } else {
            bad.push(format!(
                "{} words, ours {}: {:?} | {:?}",
                wf.len(),
                gf.len(),
                wf.iter().map(|w| &w.0).collect::<Vec<_>>(),
                gf.iter().map(|w| &w.0).collect::<Vec<_>>()
            ));
        }
        if bad.is_empty() {
            ok += 1;
        } else {
            fails.push(format!("{id}:\n    {}", bad.join("\n    ")));
        }
    }
    println!("PowerPoint RTL layout: {ok}/{n}");
    assert!(fails.is_empty(), "{} of {n} cases differ:\n{}", fails.len(), fails.join("\n"));
}

#[test]
fn the_ts_rules_keep_the_logical_left_to_right_layout() {
    let fonts = Fonts { regular: font("liberationserif-regular.ttf"), bold: font("liberationserif-bold.ttf") };
    let fx = json::parse(&std::fs::read_to_string(repo().join("core/tests/fixtures/rtl-layout-oracle/ppt.json")).unwrap()).unwrap();
    let case = fx.get("cases").unwrap().arr().iter().find(|c| c.get("id").and_then(J::str) == Some("rtl-r-marL")).unwrap();
    let tb = body_of(case);
    assert_eq!(tb.paragraphs[0].x().rtl, Some(true), "the reader keeps a:pPr rtl");
    let ts = lay(&fonts, &tb, 600.0 * EMU, 60.0 * EMU, SlidesRules::ts_strict());
    let r = &ts.lines[0].runs[0];
    // the TS: right alignment of a run without direction, marL at the left
    assert!(!r.rtl);
    assert!(((r.x + r.w) / EMU - (600.0 - 14.4)).abs() < 0.01, "{}", (r.x + r.w) / EMU);
    let ppt = lay(&fonts, &tb, 600.0 * EMU, 60.0 * EMU, SlidesRules::default());
    let r = &ppt.lines[0].runs[0];
    assert!(r.rtl);
    assert!(((r.x + r.w) / EMU - (600.0 - 14.4 - 72.0)).abs() < 0.01, "{}", (r.x + r.w) / EMU);
}

#[test]
fn columns_run_right_to_left() {
    // measured (columns, columns2): rtlCol="1" puts the first column at the right whatever the paragraphs' direction; a
    // first paragraph that is right to left does too, even with rtlCol="0"; a left-to-right first paragraph keeps them left
    // to right
    let fonts = Fonts { regular: font("liberationserif-regular.ttf"), bold: font("liberationserif-bold.ttf") };
    let fx = json::parse(&std::fs::read_to_string(repo().join("core/tests/fixtures/rtl-layout-oracle/ppt.json")).unwrap()).unwrap();
    for (id, first_at_right) in [
        ("rtlcol-1-rtl", true),
        ("rtlcol-0-rtl", true),
        ("rtlcol-1-ltr", true),
        ("rtlcol-none-rtl", true),
        ("rtlcol-0-ltr-first", false),
        ("rtlcol-none-ltr", false),
    ] {
        let case = fx.get("cases").unwrap().arr().iter().find(|c| c.get("id").and_then(J::str) == Some(id)).unwrap();
        let tb = body_of(case);
        let lay = lay(&fonts, &tb, 600.0 * EMU, 58.0 * EMU, SlidesRules::default());
        let first = &lay.lines[0].runs[0];
        let mid = 300.0 * EMU;
        assert_eq!(first.x > mid, first_at_right, "{id}: first line at {}", first.x / EMU);
        // the TS: always left to right
        let ts = super_ts(&fonts, &tb);
        assert!(ts < mid, "{id}: TS first line at {}", ts / EMU);
    }
}

fn super_ts(fonts: &Fonts, tb: &TextBody) -> f64 {
    lay(fonts, tb, 600.0 * EMU, 58.0 * EMU, SlidesRules::ts_strict()).lines[0].runs[0].x
}

/// A text box (200 pt wide) of the runs in `xml`, as PowerPoint lays it out.
fn placed(ppr: &str, xml: &str) -> TextLayoutResult {
    placed_of(ppr, xml).1
}

fn placed_of(ppr: &str, xml: &str) -> (TextBody, TextLayoutResult) {
    let fonts = Fonts { regular: font("LiberationSerif-Regular.ttf"), bold: font("LiberationSerif-Bold.ttf") };
    let xml = format!(
        "<p:txBody xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" \
         xmlns:p=\"http://schemas.openxmlformats.org/presentationml/2006/main\"><a:bodyPr wrap=\"square\" lIns=\"0\" rIns=\"0\"/><a:p>\
         <a:pPr {ppr}/>{xml}</a:p></p:txBody>"
    );
    let doc = uo_opc::xml::parse(xml, &uo_opc::xml::ParseOptions::default()).unwrap();
    let el = doc.root().first_child("p:txBody").unwrap_or(doc.root());
    let tb = uo_dml_render::read_text::read_tx_body(el, &uo_dml_render::theme::Theme::default(), None, None);
    let l = lay(&fonts, &tb, 200.0 * EMU, 200.0 * EMU, SlidesRules::default());
    (tb, l)
}

/// A distributed line is cut at its spaces: each piece has a width, also where the text drawn is not the one of the run (a soft
/// hyphen), and from its own run where another one has the same letters.
#[test]
fn the_pieces_of_a_distributed_line_have_their_widths() {
    for text in ["one two\u{ad}three four", "one two three four"] {
        let small = "<a:r><a:rPr lang=\"en-US\" sz=\"1000\" spc=\"600\"/><a:t>two </a:t></a:r>";
        let l = placed("algn=\"dist\"", &format!("{small}<a:r><a:rPr lang=\"en-US\" sz=\"1000\"/><a:t>{text}</a:t></a:r>"));
        let runs = &l.lines[0].runs;
        assert!(runs.len() >= 4, "{text}");
        for w in runs.windows(2) {
            assert!(w[0].w > 0.0 && w[0].x + w[0].w <= w[1].x + 1.0, "{text}: {:?} {:?}", w[0].text, w[1].text);
        }
        let last = runs.last().unwrap();
        // (the space after the last letter is given to it too)
        assert!(last.x + last.w > 199.0 * EMU, "{text}: {}", (last.x + last.w) / EMU);
    }
}

/// Every word of a justified line keeps the direction the layout has chosen for it, and its marks are no letters.
#[test]
fn the_words_of_a_justified_line_keep_their_direction() {
    let l = placed(
        "algn=\"just\"",
        "<a:r><a:rPr lang=\"ja-JP\" sz=\"1200\"/><a:t>\u{5e9}\u{5dc}\u{5d5}\u{5dd} \u{5e2}\u{5d5}\u{5dc}\u{5dd} \u{5e9}\u{5dc}\u{5d5}\u{5dd} \
         \u{5e2}\u{5d5}\u{5dc}\u{5dd} \u{5e9}\u{5dc}\u{5d5}\u{5dd} \u{5e2}\u{5d5}\u{5dc}\u{5dd} \u{5e9}\u{5dc}\u{5d5}\u{5dd} \
         \u{5e2}\u{5d5}\u{5dc}\u{5dd} \u{5e9}\u{5dc}\u{5d5}\u{5dd} \u{5e2}\u{5d5}\u{5dc}\u{5dd}</a:t></a:r>",
    );
    assert!(l.lines.len() > 1);
    let runs = &l.lines[0].runs;
    assert!(
        runs.len() > 2 && runs.iter().all(|r| r.mark == Some('\u{202d}') && !r.rtl),
        "{:?}",
        runs.iter().map(|r| &r.text).collect::<Vec<_>>()
    );
    let last = runs.last().unwrap();
    assert!((last.x + last.w - 200.0 * EMU).abs() < 1.0 * EMU, "{}", (last.x + last.w) / EMU);
}

/// The mark of a direction is in the display list only: an animation by letters has no unit for it.
#[test]
fn a_mark_is_no_letter_of_an_animation() {
    let (tb, l) = placed_of("", "<a:r><a:rPr lang=\"ja-JP\" sz=\"1200\"/><a:t>\u{5e9}\u{5dc}\u{5d5}\u{5dd}</a:t></a:r>");
    let plan = uo_dml_render::emit::anim::UnitPlan::new(&tb, &l.lines, true, true);
    assert_eq!((plan.pieces[0][0].len(), plan.first_ref(0).count), (4, 4));
    let run = &l.lines[0].runs[0];
    assert_eq!((run.text.as_str(), run.mark), ("\u{5e9}\u{5dc}\u{5d5}\u{5dd}", Some('\u{202d}')));
}
