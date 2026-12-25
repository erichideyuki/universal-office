//! Rules found on the 993-document corpus against Word's own PDFs (record `uo-docx-layout.md` "Corpus against Word,
//! 2026-12-14"), each measured in Word 365 on a synthetic document and checked here on documents built with the
//! repository's open fonts (Liberation Serif).

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)] // test harness

mod common;

use std::sync::Arc;

use uo_docx::DocView;
use uo_docx::read::{ReadOptions, read_document};
use uo_docx_layout::hit::CharsView;
use uo_docx_layout::output::LineGeom;
use uo_docx_layout::{Layout, LayoutEngine};
use uo_fonts::Variant;
use uo_fonts::policy::{PolicyName, provider};
use uo_fonts::registry::{FaceCache, FontProfile, FontRegistry, FontSource, HostFace};

/// A4, 1,701 tw margins (the corpus documents' section).
const SECT: &str = r#"<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1701" w:bottom="1417" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>"#;
const SECT_2COL: &str = r#"<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1701" w:bottom="1417" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/><w:cols w:num="2" w:space="708"/></w:sectPr>"#;
const LEFT: f64 = 1701.0;

fn registry() -> Option<Arc<FontRegistry>> {
    let repo = common::repo();
    let reg = Arc::new(FontRegistry::with_profile(FontProfile::Desktop, FaceCache::shared()));
    let lib: Arc<[u8]> = std::fs::read(repo.join("shared/fonts/files/liberationserif-regular.ttf")).ok()?.into();
    reg.push_family("Liberation Serif", FontSource::Substitute, true, vec![HostFace::new(Variant::Regular, lib)]).ok()?;
    Some(reg)
}

fn settings(mode: u32) -> String {
    format!(
        r#"<w:defaultTabStop w:val="708"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="{mode}"/></w:compat>"#
    )
}

fn layout_of(reg: &Arc<FontRegistry>, body: &str, sect: &str, mode: u32) -> Layout {
    layout_with_styles(reg, body, sect, mode, None)
}

/// [`layout_of`] with other styles (the inside of `w:styles`).
fn layout_with_styles(reg: &Arc<FontRegistry>, body: &str, sect: &str, mode: u32, styles: Option<&str>) -> Layout {
    let bytes = common::docgen::docx(body, sect, &settings(mode));
    let mut pkg = uo_opc::Package::open(&bytes, &Default::default(), &Default::default()).unwrap();
    if let Some(s) = styles {
        let xml = format!(r#"<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">{s}</w:styles>"#);
        pkg.set_part_text("word/styles.xml", xml);
    }
    let doc = read_document(&pkg, &ReadOptions::default()).unwrap();
    let p = provider(reg, PolicyName::Viewer).unwrap();
    let mut eng = LayoutEngine::with_hyphenation(common::hyph::hyph_registry());
    eng.layout(DocView::new(&doc), p.as_ref(), &common::hyph::hyph_opts()).unwrap().clone()
}

fn lines(l: &Layout) -> &[LineGeom] {
    &l.pages[0].lines
}

/// The x of the character at `offset` of a line.
fn x_of(l: &Layout, line: &LineGeom, offset: u32) -> f64 {
    let cs = CharsView::of(&l.pages[0], line);
    (0..cs.len()).find(|&k| cs.o[k] == offset).map(|k| cs.x[k]).expect("the character")
}

fn r(t: &str) -> String {
    format!(r#"<w:r><w:t xml:space="preserve">{t}</w:t></w:r>"#)
}
const TAB: &str = "<w:r><w:tab/></w:r>";

/// L10 in modes ≤ 14 (corpus t43/t70): left of the margin a default tab goes STRICTLY past the pen (−993 tw: "14." →
/// −708, a second tab → 0, the margin), except the first tab of a line that starts more than one stop left of the
/// margin, which stays on the stop it starts on (−1416 → −1416; −708 → 0). Mode 15 keeps the stop AT the pen.
#[test]
fn default_tabs_left_of_the_margin_by_mode() {
    let Some(reg) = registry() else { return };
    // (indent, runs, offset of X, Word's X in tw from the margin in mode 14, in mode 15) — Word 365, 2026-12-14
    let cases: [(i32, Vec<String>, u32, f64, f64); 5] = [
        (-993, vec![r("14."), TAB.into(), TAB.into(), r("X")], 5, 0.0, -708.0),
        (-993, vec![r("14."), TAB.into(), r("X")], 4, -708.0, -708.0),
        (-1416, vec![TAB.into(), r("X")], 1, -1416.0, -1416.0),
        (-1416, vec![TAB.into(), TAB.into(), r("X")], 2, -708.0, -1416.0),
        (-708, vec![TAB.into(), r("X")], 1, 0.0, -708.0),
    ];
    for (ind, runs, off, w14, w15) in &cases {
        let body = format!(r#"<w:p><w:pPr><w:spacing w:after="0"/><w:ind w:left="{ind}"/></w:pPr>{}</w:p>"#, runs.concat());
        for (mode, want) in [(14, w14), (15, w15)] {
            let l = layout_of(&reg, &body, SECT, mode);
            let x = x_of(&l, &lines(&l)[0], *off) - LEFT;
            assert!((x - want).abs() < 2.0, "ind {ind} mode {mode}: X at {x} tw, Word {want}");
        }
    }
}

/// L1 for breaking spaces only (corpus t12/t43): the en spaces of a FORMTEXT result give the line its height (Word: a
/// blank form field of 20 pt en spaces makes an 11 pt line as tall as 20 pt text); outside a field they do not.
#[test]
fn form_field_en_spaces_give_the_line_height() {
    let Some(reg) = registry() else { return };
    let big = |t: &str| format!(r#"<w:r><w:rPr><w:sz w:val="40"/></w:rPr><w:t xml:space="preserve">{t}</w:t></w:r>"#);
    let fld = |c: &str| format!(r#"<w:r><w:fldChar w:fldCharType="{c}"/></w:r>"#);
    let en = "\u{2002}\u{2002}\u{2002}\u{2002}\u{2002}";
    let height = |inner: &str| {
        let body = format!(
            r#"<w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>{}{inner}{}</w:p>"#,
            r("Nome: "),
            r(" fim")
        );
        let l = layout_of(&reg, &body, SECT, 15);
        lines(&l)[0].height
    };
    let plain = height(&big(en));
    let form = height(&format!(
        r#"{}<w:r><w:instrText xml:space="preserve"> FORMTEXT </w:instrText></w:r>{}{}{}"#,
        fld("begin"),
        fld("separate"),
        big(en),
        fld("end")
    ));
    let text = height(&big("x"));
    assert!((form - text).abs() < 1.0, "FORMTEXT en spaces: {form} tw, 20 pt text {text}");
    assert!(plain + 100.0 < text, "plain en spaces give no height: {plain} tw vs {text}");
}

/// A paragraph that starts with a column break keeps its space before in the new column (mode 15, corpus t70: before
/// 10 pt → the second column starts 9.96 pt lower in Word); with text before the break it does not.
#[test]
fn column_break_at_the_paragraph_start_keeps_the_space_before() {
    let Some(reg) = registry() else { return };
    let colbr = r#"<w:r><w:br w:type="column"/></w:r>"#;
    let top_of_second = |runs: &str| {
        let body = format!(
            r#"<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>{}</w:p><w:p><w:pPr><w:spacing w:before="200" w:after="0"/></w:pPr>{runs}{}</w:p>"#,
            r("Primeira coluna."),
            r("Segunda coluna.")
        );
        let l = layout_of(&reg, &body, SECT_2COL, 15);
        let ls = lines(&l);
        let first = ls.iter().map(|g| g.x).fold(f64::INFINITY, uo_jsnum::math::min);
        ls.iter().find(|g| g.x > first + 1000.0).map(|g| g.y).expect("a line in the second column")
    };
    let top = 1417.0;
    let at_start = top_of_second(colbr);
    assert!((at_start - (top + 200.0)).abs() < 2.0, "break at the start: the second column at {at_start} tw");
    let after_text = top_of_second(&format!("{}{colbr}", r("antes")));
    assert!((after_text - top).abs() < 2.0, "text before the break: the second column at {after_text} tw");
}

/// A text box without wrapping (`wrap="none"`) never breaks its text, also when the paragraph has a right indent
/// (corpus t205: a classification label "Interna" in the header, whose Normal style indents 243 tw on the right, broke
/// as "Inte|rna"; Word keeps it whole).
#[test]
fn a_box_without_wrapping_keeps_its_line_with_a_right_indent() {
    let Some(reg) = registry() else { return };
    const W: &str = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    let ns = format!(
        r#"xmlns:w="{W}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape""#
    );
    let hdr = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr {ns}><w:p><w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="2" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:align>left</wp:align></wp:positionH><wp:positionV relativeFrom="page"><wp:align>top</wp:align></wp:positionV><wp:extent cx="798830" cy="350520"/><wp:effectExtent l="0" t="0" r="1270" b="11430"/><wp:wrapNone/><wp:docPr id="1" name="Caixa 1"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:cNvSpPr txBox="1"/><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="798830" cy="350520"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></wps:spPr><wps:txbx><w:txbxContent><w:p><w:pPr><w:spacing w:after="0"/><w:ind w:left="10" w:right="243" w:hanging="10"/></w:pPr><w:r><w:rPr><w:sz w:val="20"/></w:rPr><w:t>Interna</w:t></w:r></w:p></w:txbxContent></wps:txbx><wps:bodyPr rot="0" vert="horz" wrap="none" lIns="254000" tIns="190500" rIns="0" bIns="0" anchor="t" anchorCtr="0"><a:spAutoFit/></wps:bodyPr></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r></w:p></w:hdr>"#
    );
    let doc = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document {ns}><w:body><w:p><w:r><w:t>Corpo.</w:t></w:r></w:p><w:sectPr><w:headerReference w:type="default" r:id="rH"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1701" w:bottom="1417" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>"#
    );
    let styles = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="{W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Liberation Serif" w:hAnsi="Liberation Serif"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>"#
    );
    let ct = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>"#;
    let rels = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>"#;
    let doc_rels = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rH" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/></Relationships>"#;
    let mut z = uo_opc::zip::ZipWriter::new(uo_opc::zip::WriteOptions::default());
    for (name, data) in [
        ("[Content_Types].xml", ct.to_owned()),
        ("_rels/.rels", rels.to_owned()),
        ("word/document.xml", doc),
        ("word/_rels/document.xml.rels", doc_rels.to_owned()),
        ("word/styles.xml", styles),
        ("word/header1.xml", hdr),
    ] {
        z.add(name, data.as_bytes()).unwrap();
    }
    let bytes = z.finish();
    let pkg = uo_opc::Package::open(&bytes, &Default::default(), &Default::default()).unwrap();
    let doc = read_document(&pkg, &ReadOptions::default()).unwrap();
    let p = provider(&reg, PolicyName::Viewer).unwrap();
    let mut eng = LayoutEngine::with_hyphenation(common::hyph::hyph_registry());
    let l = eng.layout(DocView::new(&doc), p.as_ref(), &common::hyph::hyph_opts()).unwrap().clone();
    // the baselines of the glyph runs holding the box's letters (I, a: one on each side of the old break "Inte|rna")
    let lp = &l.pages[0];
    let cols = &lp.page.list.glyphs;
    let mut ys: Vec<f64> = Vec::new();
    for it in &lp.page.list.items {
        if let uo_render::Item::Glyphs { glyphs, y, .. } = it {
            let s = glyphs.start as usize;
            let cps = &cols.cp[s..s + glyphs.len as usize];
            if cps.iter().any(|&c| c == u32::from('I') || c == u32::from('a')) && !ys.iter().any(|v| (v - y).abs() < 1.0) {
                ys.push(*y);
            }
        }
    }
    assert_eq!(ys.len(), 1, "the box's text on one line: baselines {ys:?}");
}

/// CJK line breaks (`scripts-check` against Word 365, the `syn/cjk` round of 316 cases; record "CJK line breaks"): a
/// line breaks between two ideographs — except in a run whose eastAsia font is Times New Roman, and in mode 12 unless
/// the default eastAsia font is an East Asian one; then the run goes down whole after the space before it. Hangul
/// syllables never break between themselves: a Korean line breaks at a space.
#[test]
fn cjk_breaks_between_ideographs_but_not_in_every_run() {
    let Some(reg) = registry() else { return };
    let han: String = "漢字仮名交じり文".repeat(20);
    let first_of_second_line = |ea: &str, text: &str, mode: u32| {
        let rf = format!(r#"<w:rFonts w:ascii="Liberation Serif" w:hAnsi="Liberation Serif" w:eastAsia="{ea}"/>"#);
        let body = format!(
            r#"<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>{}<w:r><w:rPr>{rf}<w:lang w:eastAsia="ja-JP"/></w:rPr><w:t xml:space="preserve">{text}</w:t></w:r></w:p>"#,
            r("Primeiro ")
        );
        let l = layout_of(&reg, &body, SECT, mode);
        let ls = lines(&l);
        assert!(ls.len() >= 2, "{ea} mode {mode}: one line");
        CharsView::of(&l.pages[0], &ls[1]).o[0]
    };
    // the run starts at offset 9 ("Primeiro ")
    assert!(first_of_second_line("Calibri", &han, 15) > 9, "Calibri: the line breaks inside the run");
    assert!(first_of_second_line("MS Mincho", &han, 15) > 9, "MS Mincho: the line breaks inside the run");
    assert_eq!(first_of_second_line("Times New Roman", &han, 15), 9, "Times New Roman: the run goes down whole");
    assert_eq!(first_of_second_line("times new roman", &han, 14), 9, "any case, mode 14 too");
    assert_eq!(first_of_second_line("MS Mincho", &han, 12), 9, "mode 12 without an East Asian default font");
    // Hangul: the second line starts after a space (offset of a word's first syllable)
    let ko = "가나다라 마바사아 자차카타 파하가나 ".repeat(12);
    let at = first_of_second_line("Calibri", &ko, 15) as usize;
    let units: Vec<u16> = format!("Primeiro {ko}").encode_utf16().collect();
    assert_eq!(units[at - 1], u16::from(b' '), "Hangul breaks at a space, not at offset {at}");
}

/// A document without `w:rPrDefault` takes Word's own run defaults and is an East Asian one: in mode 12 too a line breaks
/// between ideographs, with kinsoku. One that is there, also empty, is not that: the run is a word, cut where the line ends
/// (corpus `word/cjkbreak/nd-*`).
#[test]
fn a_document_without_run_defaults_is_east_asian() {
    let Some(reg) = registry() else { return };
    let starts = |styles: &str, right: u32| {
        let body = format!(
            r#"<w:p><w:pPr><w:ind w:right="{right}"/></w:pPr>{}<w:r><w:rPr><w:rFonts w:eastAsia="MS Gothic"/><w:lang w:eastAsia="ja-JP"/></w:rPr><w:t>{}</w:t></w:r></w:p>"#,
            r("Primeiro "),
            "ああああ！ああ（いい".repeat(40)
        );
        let l = layout_with_styles(&reg, &body, SECT, 12, Some(styles));
        lines(&l).iter().skip(1).map(|g| CharsView::of(&l.pages[0], g).o[0]).collect::<Vec<_>>()
    };
    // (the text begins at offset 9: a line may not begin with its fifth character nor with the one after its eighth)
    let forbidden = |at: &u32| matches!((at - 9) % 10, 4 | 8);
    let (mut cut, mut kept) = (0, 0);
    for right in (0..1_000).step_by(100) {
        for none in ["", "<w:docDefaults/>", "<w:docDefaults><w:pPrDefault/></w:docDefaults>"] {
            let at = starts(none, right);
            assert!(at[0] > 9 && at.len() > 1, "{none:?}: the line breaks inside the run: {at:?}");
            assert!(!at.iter().any(forbidden), "{none:?}, right {right}: kinsoku: {at:?}");
            kept += at.len();
        }
        let at = starts("<w:docDefaults><w:rPrDefault/></w:docDefaults>", right);
        assert_eq!(at[0], 9, "empty defaults: the run goes down whole");
        cut += at.iter().filter(|a| forbidden(a)).count();
    }
    assert!(cut > 0 && kept > 0, "the word wider than the line is cut without kinsoku");
}

/// Segoe UI Symbol's open stand-in is Casement Signs (corpus t165/t169: ☐ 1 em in Noto Sans Symbols 2's place moved a
/// line break): drawn with it, ☐ advances as in Word (1,764/2,048 em). Needs `npm run fonts:scripts` (the face is
/// generated, never in git); skipped without it.
#[test]
fn segoe_ui_symbol_stand_in_keeps_words_advances() {
    let Some(reg) = registry() else { return };
    let Ok(cs) = std::fs::read(common::repo().join("tools/fonts/scripts/out/casementsigns-regular.ttf")) else {
        eprintln!("casementsigns-regular.ttf not generated (npm run fonts:scripts): skipped");
        return;
    };
    reg.push_family("Casement Signs", FontSource::Bundled, true, vec![HostFace::new(Variant::Regular, cs.into())]).unwrap();
    let body = format!(
        r#"<w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Liberation Serif" w:hAnsi="Liberation Serif"/><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">Abc {} def</w:t></w:r></w:p>"#,
        '\u{2610}'
    );
    let l = layout_of(&reg, &body, SECT, 15);
    let line = &lines(&l)[0];
    let adv = x_of(&l, line, 5) - x_of(&l, line, 4);
    let want = 1764.0 / 2048.0 * 11.0 * 20.0;
    assert!((adv - want).abs() < 0.5, "☐ advances {adv} tw, Word {want}");
}
