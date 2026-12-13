//! Bidi and shaping of Write paragraphs (front C, record `uo-docx-layout.md` "Bidi and shaping (front C)"): the rules
//! measured in Word 365 (`write/tools/bidi-lab/layout.mjs`, `core/tests/fixtures/bidi-oracle/layout/`), checked on
//! documents built here with the repository's open fonts (Liberation Serif for Latin, the Noto fixtures of
//! `core/tests/fixtures/fonts-shape/` for Hebrew, Arabic and Thai, pushed under their own names).

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)] // test harness

mod common;

use std::sync::Arc;

use uo_docx::DocView;
use uo_docx::read::{ReadOptions, read_document};
use uo_docx_layout::hit::{CharsView, caret_x_in, offset_at_x};
use uo_docx_layout::output::LineGeom;
use uo_docx_layout::{Layout, LayoutEngine, LayoutOptions};
use uo_fonts::Variant;
use uo_fonts::policy::{PolicyName, provider};
use uo_fonts::registry::{FaceCache, FontProfile, FontRegistry, FontSource, HostFace};
use uo_render::Item;
use uo_render::types::RunFlags;

const HEB: &str = "Noto Sans Hebrew";
const ARA: &str = "Noto Naskh Arabic";
const THAI: &str = "Noto Sans Thai";
/// The text area of [`SECT`]: A4, 1,440 tw margins.
const LEFT: f64 = 1440.0;
const RIGHT: f64 = 11906.0 - 1440.0;
const SECT: &str = r#"<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>"#;

fn bytes(path: &std::path::Path) -> Option<Arc<[u8]>> {
    std::fs::read(path).ok().map(Arc::from)
}

/// Liberation Serif for the document's Latin text, the Noto fixtures under their names; `None` when a fixture font
/// is missing (the test then prints and returns).
fn registry() -> Option<Arc<FontRegistry>> {
    let repo = common::repo();
    let reg = Arc::new(FontRegistry::with_profile(FontProfile::Desktop, FaceCache::shared()));
    let lib = bytes(&repo.join("shared/fonts/files/liberationserif-regular.ttf"))?;
    reg.push_family("Liberation Serif", FontSource::Substitute, true, vec![HostFace::new(Variant::Regular, lib)]).ok()?;
    for (family, file) in [(HEB, "NotoSansHebrew-Regular.ttf"), (ARA, "NotoNaskhArabic-Regular.ttf"), (THAI, "NotoSansThai-Regular.ttf")] {
        let Some(b) = bytes(&repo.join("core/tests/fixtures/fonts-shape").join(file)) else {
            eprintln!("skipped: {file} missing");
            return None;
        };
        reg.push_family(family, FontSource::Bundled, true, vec![HostFace::new(Variant::Regular, b)]).ok()?;
    }
    Some(reg)
}

/// A run: text, font family, `w:rtl`.
fn run(t: &str, font: &str, rtl: bool) -> String {
    let parts: Vec<String> =
        t.split('\t').map(|s| if s.is_empty() { String::new() } else { format!(r#"<w:t xml:space="preserve">{s}</w:t>"#) }).collect();
    format!(
        r#"<w:r><w:rPr><w:rFonts w:ascii="{font}" w:hAnsi="{font}" w:cs="{font}"/><w:sz w:val="28"/><w:szCs w:val="28"/>{}</w:rPr>{}</w:r>"#,
        if rtl { "<w:rtl/>" } else { "" },
        parts.join("<w:tab/>")
    )
}

fn para(bidi: bool, ppr: &str, runs: &[String]) -> String {
    format!(r#"<w:p><w:pPr>{}<w:spacing w:after="0"/>{ppr}</w:pPr>{}</w:p>"#, if bidi { "<w:bidi/>" } else { "" }, runs.concat())
}

fn layout_of(reg: &Arc<FontRegistry>, body: &str, o: &LayoutOptions) -> Layout {
    let bytes = common::docgen::docx(body, SECT, r#"<w:defaultTabStop w:val="708"/>"#);
    let pkg = uo_opc::Package::open(&bytes, &Default::default(), &Default::default()).unwrap();
    let doc = read_document(&pkg, &ReadOptions::default()).unwrap();
    let p = provider(reg, PolicyName::Viewer).unwrap();
    let mut eng = LayoutEngine::with_hyphenation(common::hyph::hyph_registry());
    eng.layout(DocView::new(&doc), p.as_ref(), o).unwrap().clone()
}

fn opts() -> LayoutOptions {
    common::hyph::hyph_opts()
}

fn lines(l: &Layout) -> &[LineGeom] {
    &l.pages[0].lines
}

/// The characters of a line: `(offset, x, w, rtl)`.
fn chars(l: &Layout, line: &LineGeom) -> Vec<(u32, f64, f64, bool)> {
    let cs = CharsView::of(&l.pages[0], line);
    (0..cs.len()).map(|k| (cs.o[k], cs.x[k], cs.w[k], cs.rtl.get(k).copied().unwrap_or(false))).collect()
}

/// The ink extent of a line: the characters with a width, without the trailing spaces' (which hang past the end).
fn ink(l: &Layout, line: &LineGeom, text: &str) -> (f64, f64) {
    let units: Vec<u16> = text.encode_utf16().collect();
    let cs: Vec<_> = chars(l, line).into_iter().filter(|c| c.2 > 0.0 && units.get(c.0 as usize).is_some_and(|&u| u != 0x20)).collect();
    let a = cs.iter().map(|c| c.1).fold(f64::INFINITY, uo_jsnum::math::min);
    let b = cs.iter().map(|c| c.1 + c.2).fold(f64::NEG_INFINITY, uo_jsnum::math::max);
    (a, b)
}

const SHALOM: &str = "שלום עולם";

/// `jc-*-rtl`: left/start/none/both → the right edge; right/end → the left edge; center centred (Word: the right edge
/// at 523.58 pt and the left edge at 72.18 pt for the same text in Times New Roman — the margins 523.28 and 72, with
/// the 0.3 pt Word puts on an RTL element's origin).
#[test]
fn rtl_alignment_is_logical() {
    let Some(reg) = registry() else { return };
    for (jc, side) in [("", 'R'), ("left", 'R'), ("start", 'R'), ("both", 'R'), ("right", 'L'), ("end", 'L'), ("center", 'C')] {
        let ppr = if jc.is_empty() { String::new() } else { format!(r#"<w:jc w:val="{jc}"/>"#) };
        let l = layout_of(&reg, &para(true, &ppr, &[run(SHALOM, HEB, true)]), &opts());
        let (a, b) = ink(&l, &lines(&l)[0], SHALOM);
        match side {
            'R' => assert!((b - RIGHT).abs() < 1.0, "jc={jc}: right edge {b}"),
            'L' => assert!((a - LEFT).abs() < 1.0, "jc={jc}: left edge {a}"),
            _ => assert!(((a + b) / 2.0 - (LEFT + RIGHT) / 2.0).abs() < 1.0, "jc=center: {a}..{b}"),
        }
    }
}

/// `ind-*-rtl`: `w:ind left` (and `w:start`) is the indent on the right, the first-line and hanging indents at the
/// right; `right` is the left one.
#[test]
fn rtl_indents_are_logical() {
    let Some(reg) = registry() else { return };
    let long = "זהו משפט בעברית שממשיך עוד ועוד כדי למלא כמה שורות בדף, עם מילים רבות נוספות שמאריכות את הפסקה עד שהיא נשברת לשלוש שורות לפחות בעמוד.";
    let body = |ppr: &str| para(true, ppr, &[run(long, HEB, true)]);
    let l = layout_of(&reg, &body(r#"<w:ind w:left="1440"/>"#), &opts());
    for line in lines(&l) {
        assert!((ink(&l, line, long).1 - (RIGHT - 1440.0)).abs() < 1.0, "ind left: the right edge");
    }
    let l = layout_of(&reg, &body(r#"<w:ind w:right="2880"/>"#), &opts());
    for line in lines(&l) {
        let (a, b) = ink(&l, line, long);
        assert!((b - RIGHT).abs() < 1.0 && a >= LEFT + 2880.0 - 1.0, "ind right: {a}..{b}");
    }
    let l = layout_of(&reg, &body(r#"<w:ind w:left="1440" w:hanging="720"/>"#), &opts());
    let ls = lines(&l);
    assert!(ls.len() >= 2);
    assert!((ink(&l, &ls[0], long).1 - (RIGHT - 720.0)).abs() < 1.0, "hanging: first line");
    assert!((ink(&l, &ls[1], long).1 - (RIGHT - 1440.0)).abs() < 1.0, "hanging: next line");
}

/// `tab-left-rtl`, `tab-default-rtl`: stops are measured from the right edge; a "left" stop starts the text there.
#[test]
fn rtl_tab_stops_from_the_right() {
    let Some(reg) = registry() else { return };
    let text = "אבג\tדהו";
    let l = layout_of(&reg, &para(true, r#"<w:tabs><w:tab w:val="left" w:pos="2880"/></w:tabs>"#, &[run(text, HEB, true)]), &opts());
    let cs = chars(&l, &lines(&l)[0]);
    let d = cs.iter().find(|c| c.0 == 4).unwrap(); // ד, the first character after the tab
    assert!(d.3, "ד is right to left");
    assert!((d.1 + d.2 - (RIGHT - 2880.0)).abs() < 1.0, "the second segment starts at the stop: {}", d.1 + d.2);
    // the default grid (708 tw) from the right
    let l = layout_of(&reg, &para(true, "", &[run("א\tבב", HEB, true)]), &opts());
    let cs = chars(&l, &lines(&l)[0]);
    let b = cs.iter().find(|c| c.0 == 2).unwrap();
    assert!((b.1 + b.2 - (RIGHT - 708.0)).abs() < 1.0, "default stop: {}", b.1 + b.2);
}

/// `mixed-rtl`: the visual order of a line — the paragraph's runs right to left, a plain (LTR) run left to right
/// inside it, digits left to right.
#[test]
fn mixed_line_visual_order() {
    let Some(reg) = registry() else { return };
    let runs = [run("שלום ", HEB, true), run("abc def", "Liberation Serif", false), run(" עולם 123 סוף", HEB, true)];
    let text = "שלום abc def עולם 123 סוף";
    let l = layout_of(&reg, &para(true, "", &runs), &opts());
    let cs = chars(&l, &lines(&l)[0]);
    let x = |o: u32| cs.iter().find(|c| c.0 == o).unwrap().1;
    let units: Vec<u16> = text.encode_utf16().collect();
    let at = |s: &str| {
        units.windows(s.encode_utf16().count()).position(|w| w == s.encode_utf16().collect::<Vec<_>>().as_slice()).unwrap() as u32
    };
    let (shalom, abc, def, olam, n123, sof) = (at("שלום"), at("abc"), at("def"), at("עולם"), at("123"), at("סוף"));
    // right to left: שלום, then "abc def", עולם, 123, סוף
    assert!(x(shalom) > x(abc) && x(abc) > x(olam) && x(olam) > x(n123) && x(n123) > x(sof));
    // inside the LTR run and the number: left to right
    assert!(x(abc) < x(def) && x(abc) < x(abc + 1));
    assert!(x(n123) < x(n123 + 1) && x(n123 + 1) < x(n123 + 2));
    // inside the Hebrew words: right to left
    assert!(x(shalom) > x(shalom + 1));
    assert!(cs.iter().find(|c| c.0 == shalom).unwrap().3 && !cs.iter().find(|c| c.0 == abc).unwrap().3);
    // flush right, nothing past the margins
    let (a, b) = ink(&l, &lines(&l)[0], text);
    assert!((b - RIGHT).abs() < 1.0 && a > LEFT);
}

/// `list-num-rtl`: the number at the start (right) edge, its period on its left (".1"), the text at the indent.
#[test]
fn rtl_list_marker_at_the_right() {
    let Some(reg) = registry() else { return };
    let ppr = r#"<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:ind w:left="720" w:hanging="360"/>"#;
    let l = layout_of(&reg, &para(true, ppr, &[run("פריט ראשון", HEB, true)]), &opts());
    // the marker glyphs are the first glyph run of the page in paint order; find "1" and "."
    let list = &l.pages[0].page.list;
    let mut xs = std::collections::BTreeMap::new();
    for it in &list.items {
        if let Item::Glyphs { glyphs, .. } = it {
            for (cp, x, _) in list.glyphs_of(*glyphs) {
                xs.entry(cp).or_insert(x);
            }
        }
    }
    let one = xs[&u32::from('1')];
    let dot = xs[&u32::from('.')];
    assert!(dot < one, "the period left of the number: {dot} {one}");
    assert!(one > RIGHT - 360.0 - 300.0 && one < RIGHT - 360.0 + 1.0, "the number at the hanging position: {one}");
    let (_, b) = ink(&l, &lines(&l)[0], "פריט ראשון");
    assert!((b - (RIGHT - 720.0)).abs() < 1.0, "the text at the indent: {b}");
}

/// `shape-ara-*`: Arabic is shaped — joined forms, not the isolated glyphs of the cmap — in a SHAPED run whose text
/// gives each glyph its cluster; the lam-alef of "سلام" is one cluster (the alef draws nothing of its own).
#[test]
fn arabic_is_shaped_and_joined() {
    let Some(reg) = registry() else { return };
    let text = "سلام عليكم";
    let l = layout_of(&reg, &para(true, "", &[run(text, ARA, true)]), &opts());
    let list = &l.pages[0].page.list;
    let face = uo_fonts::Face::parse(
        bytes(&common::repo().join("core/tests/fixtures/fonts-shape/NotoNaskhArabic-Regular.ttf")).unwrap(),
        &Default::default(),
    )
    .unwrap();
    let mut gids = Vec::new();
    let mut shaped_runs = 0;
    for it in &list.items {
        if let Item::Glyphs { glyphs, flags, run, .. } = it
            && flags.has(RunFlags::SHAPED)
        {
            shaped_runs += 1;
            let t = list.text_of(list.run(*run).unwrap().text);
            assert_eq!(t.iter().filter(|&&u| u == 0).count(), glyphs.len as usize, "one text per glyph");
            gids.extend(list.glyphs_of(*glyphs).map(|(_, _, g)| g.unwrap()));
        }
    }
    assert!(shaped_runs > 0, "no shaped run");
    let isolated: Vec<u32> = text.chars().filter(|c| *c != ' ').map(|c| face.glyph_id(u32::from(c))).collect();
    let joined = gids.iter().filter(|g| !isolated.contains(g)).count();
    assert!(joined >= 4, "joined forms: {gids:?} vs isolated {isolated:?}");
    // the paragraph flows right to left: the first letter is the rightmost
    let cs = chars(&l, &lines(&l)[0]);
    let x = |o: u32| cs.iter().find(|c| c.0 == o).unwrap();
    assert!(x(0).1 > x(1).1);
    assert!(x(0).3);
}

/// `ts_no_bidi` (the frozen TS): no reordering, no shaping, no mirrored layout.
#[test]
fn ts_no_bidi_keeps_the_logical_layout() {
    let Some(reg) = registry() else { return };
    let mut o = opts();
    o.ts_no_bidi = true;
    let l = layout_of(&reg, &para(true, "", &[run(SHALOM, HEB, true)]), &o);
    let cs = chars(&l, &lines(&l)[0]);
    assert!(cs.windows(2).all(|w| w[0].1 <= w[1].1), "logical order left to right");
    assert!(cs.iter().all(|c| !c.3));
    assert!((cs[0].1 - LEFT).abs() < 1.0);
}

/// `wrap-thai`: Word breaks Thai between grapheme clusters (no spaces, no dictionary): a long Thai paragraph wraps
/// inside its words and stays within the margins.
#[test]
fn thai_breaks_between_clusters() {
    let Some(reg) = registry() else { return };
    let text = "ภาษาไทยเป็นภาษาที่ไม่มีการเว้นวรรคระหว่างคำซึ่งทำให้การตัดบรรทัดต้องใช้พจนานุกรมเพื่อหาขอบเขตของคำในประโยคที่ยาวมากและต่อเนื่องไปเรื่อยๆจนกว่าจะขึ้นบรรทัดใหม่หลายครั้งในย่อหน้านี้";
    let l = layout_of(&reg, &para(false, "", &[run(text, THAI, false)]), &opts());
    let ls = lines(&l);
    assert!(ls.len() >= 2, "wrapped");
    for line in &ls[..ls.len() - 1] {
        let (a, b) = ink(&l, line, text);
        assert!(a >= LEFT - 1.0 && b <= RIGHT + 1.0, "within the margins: {a}..{b}");
        assert!(b > RIGHT - 600.0, "filled: {b}");
    }
}

/// `caret-mixed-*` (Word's insertion point per offset, COM `Range(i,i).Information`): the caret before a character
/// is at its leading edge — the right edge of a right-to-left one; at the end of a right-to-left character, its left
/// edge. A click on the right half of a right-to-left character is before it.
#[test]
fn caret_at_the_leading_edge() {
    // "ab" + "אב": a at 0..10, b at 10..20; ב drawn at 20..30, א at 30..40
    let cs = CharsView { o: &[0, 1, 3, 2], x: &[0.0, 10.0, 20.0, 30.0], w: &[10.0, 10.0, 10.0, 10.0], rtl: &[false, false, true, true] };
    assert_eq!(caret_x_in(cs, 0.0, 1.0), 10.0);
    assert_eq!(caret_x_in(cs, 0.0, 2.0), 40.0, "before א: its right edge");
    assert_eq!(caret_x_in(cs, 0.0, 3.0), 30.0, "before ב: its right edge");
    assert_eq!(caret_x_in(cs, 0.0, 4.0), 20.0, "after ב: its left edge");
    assert_eq!(offset_at_x(cs, 0, 38.0, 4), 2, "right half of א");
    assert_eq!(offset_at_x(cs, 0, 32.0, 4), 3, "left half of א: after it");
    assert_eq!(offset_at_x(cs, 0, 3.0, 4), 0);
}

/// The PDF of a shaped paragraph writes its glyphs as text (Word's model, `uo_pdf::EmbeddedFont::encode_gid`): the
/// ToUnicode map gives back every letter (Noto Naskh draws lam-alef as two contextual forms, each its own cluster).
#[test]
fn shaped_text_stays_text_in_the_pdf() {
    let Some(reg) = registry() else { return };
    let l = layout_of(&reg, &para(true, "", &[run("سلام عليكم", ARA, true)]), &opts());
    let pages: Vec<uo_render::Page> = l.pages.iter().map(|p| p.page.clone()).collect();
    let o = uo_pdf::PdfOptions { compress: false, ..Default::default() };
    let pdf = uo_pdf::render_pdf(&pages, &l.resources, None, &o).unwrap();
    let s = String::from_utf8_lossy(&pdf);
    // ToUnicode entries: `<cid> <utf-16be>`
    let hex = |cps: &[u32]| cps.iter().map(|c| format!("{c:04X}")).collect::<String>();
    for c in "سلامعيكم".chars() {
        assert!(s.contains(&hex(&[u32::from(c)])), "U+{:04X} not in the ToUnicode", u32::from(c));
    }
    assert!(s.contains(" Tj") || s.contains("TJ"), "glyphs written as text");
}

/// `mixed-wrap-rtl`: a justified RTL paragraph whose English phrase wraps — on every line the English letters run left
/// to right and the Hebrew right to left, the line's trailing space included (it ends the English run).
#[test]
fn wrapped_mixed_lines_keep_each_run_in_order() {
    let Some(reg) = registry() else { return };
    let en = "and a long English phrase that keeps going across the end of the line and on";
    let runs = [
        run("פתיחה בעברית ", HEB, true),
        run(en, "Liberation Serif", false),
        run(" ושוב עברית עד הסוף של הפסקה הזאת, עם עוד מילים.", HEB, true),
    ];
    let text = format!("פתיחה בעברית {en} ושוב עברית עד הסוף של הפסקה הזאת, עם עוד מילים.");
    let l = layout_of(&reg, &para(true, r#"<w:jc w:val="both"/>"#, &runs), &opts());
    let ls = lines(&l);
    assert!(ls.len() >= 2);
    let units: Vec<u16> = text.encode_utf16().collect();
    let en0 = 13u32; // "and" starts after "פתיחה בעברית "
    for line in ls {
        let cs = chars(&l, line);
        let mut latin: Vec<(u32, f64)> = cs
            .iter()
            .filter(|c| c.0 >= en0 && c.0 < en0 + en.len() as u32 && units.get(c.0 as usize).is_some_and(|&u| u != 0x20))
            .map(|c| (c.0, c.1))
            .collect();
        latin.sort_unstable_by_key(|c| c.0);
        assert!(latin.windows(2).all(|w| w[0].1 < w[1].1), "English left to right");
        let (a, b) = ink(&l, line, &text);
        assert!(a >= LEFT - 1.0 && b <= RIGHT + 1.0, "within the margins: {a}..{b}");
    }
}
