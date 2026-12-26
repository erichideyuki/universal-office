//! Front D: right-to-left and complex-script text in the Slides PDF (record `uo-pptx.md` "Right-to-left and complex-script
//! text in the PDF"). A deck of three text boxes — a Hebrew RTL paragraph with a number and Latin in brackets, an Arabic RTL
//! paragraph in Noto Naskh Arabic (OFL, `core/tests/fixtures/fonts-shape`) with a lam-alef, a numbered RTL bullet — written
//! to a PDF and read back: the glyphs are the shaper's (harfrust's ids for the Arabic, in visual order), each cluster keeps
//! its text in the ToUnicode map (the lam-alef ligature one CID for "لا"), the content draws the lines left to right in
//! PowerPoint's visual order, and the bullet "1." is drawn ".1". Under the TS rules the same deck draws one glyph per code
//! point in logical order.
//!
//! The glyph ids of Times New Roman's Arabic were checked against PowerPoint's own XPS locally (front D lab, ara-tnr*: 4
//! texts, 26 glyphs, all equal with the required features only, with `kern`, and with HarfBuzz's defaults); that font is not
//! in the repository, so the test uses Noto Naskh.
#![cfg(all(feature = "pdf", feature = "shape"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)]

use std::path::PathBuf;
use std::sync::Arc;

use uo_fonts::shape::{ClusterLevel, Dir, ShapeRequest, ShapeScratch, itemize};
use uo_fonts::{Face, FontLimits};
use uo_pptx::pdf::{FaceSet, PdfOptions};
use uo_pptx::{Deck, Limits};

#[path = "support/pdf_view.rs"]
mod pdf_view;

fn root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn face(path: &str) -> Arc<Face> {
    Arc::new(Face::parse(std::fs::read(root().join(path)).unwrap().into(), &FontLimits::NATIVE).unwrap())
}

const ARABIC: &str = "مرحبا بالعالم لا";

fn sp(id: u32, y: u32, font: &str, text: &str, ppr: &str) -> String {
    format!(
        "<p:sp><p:nvSpPr><p:cNvPr id=\"{id}\" name=\"t{id}\"/><p:cNvSpPr txBox=\"1\"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x=\"762000\" y=\"{y}\"/><a:ext cx=\"7620000\" cy=\"762000\"/></a:xfrm><a:prstGeom prst=\"rect\"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>\
         <p:txBody><a:bodyPr wrap=\"square\" anchor=\"t\"><a:noAutofit/></a:bodyPr><a:lstStyle/><a:p><a:pPr {ppr}</a:pPr><a:r><a:rPr lang=\"he-IL\" sz=\"2400\"><a:solidFill><a:srgbClr val=\"000000\"/></a:solidFill><a:latin typeface=\"{font}\"/><a:cs typeface=\"{font}\"/></a:rPr><a:t>{text}</a:t></a:r></a:p></p:txBody></p:sp>"
    )
}

fn deck(rules: uo_dml_render::SlidesRules) -> Deck {
    let base = std::fs::read(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/oracle_ppt/synthetic/pp-fallback.pptx")).unwrap();
    let mut store = uo_pptx::package::load(&base, &uo_opc::Limits::default()).unwrap();
    let tree = [
        sp(2, 400_000, "Liberation Serif", "שלום 123 (abc)", "rtl=\"1\" algn=\"r\">"),
        sp(3, 1_400_000, "Noto Naskh Arabic", ARABIC, "rtl=\"1\" algn=\"r\">"),
        sp(4, 2_400_000, "Liberation Serif", "שלום", "rtl=\"1\" algn=\"r\" marL=\"457200\" indent=\"-457200\"><a:buFont typeface=\"Liberation Serif\"/><a:buAutoNum type=\"arabicPeriod\"/>"),
    ]
    .concat();
    let slide = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<p:sld xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\" xmlns:p=\"http://schemas.openxmlformats.org/presentationml/2006/main\"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id=\"1\" name=\"\"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>{tree}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>"
    );
    store.set_text("ppt/slides/slide1.xml", &slide);
    let mut d = Deck::from_store(store, Limits::default());
    d.set_rules(rules);
    d
}

fn fonts() -> FaceSet {
    let mut set = FaceSet::new("liberation serif");
    set.insert("liberation serif", false, false, face("shared/fonts/files/liberationserif-regular.ttf"));
    set.insert("noto naskh arabic", false, false, face("core/tests/fixtures/fonts-shape/NotoNaskhArabic-Regular.ttf"));
    set
}

fn pdf(rules: uo_dml_render::SlidesRules) -> Vec<u8> {
    let set = fonts();
    let mut d = deck(rules);
    let mut o = PdfOptions::new(&set);
    o.compress = false;
    uo_pptx::pdf(&mut d, &o).unwrap().bytes
}

#[test]
fn rtl_text_is_shaped_ordered_and_keeps_its_text() {
    let bytes = pdf(uo_dml_render::SlidesRules::default());
    let v = pdf_view::view(&bytes).unwrap();
    let (text, unknown) = v.text();
    // the runs come in their logical order, each one's glyphs left to right: the RTL piece "שלום " reversed, the number,
    // the RTL " (", "abc" left to right and the RTL ")" beside the edge of the box, each bracket the mirrored glyph with its own text: a
    // Hebrew run keeps the pair of brackets around Latin letters together (`slides/holdout/rtl-brackets`)
    assert!(text.contains(" םולש123 (abc)"), "Hebrew line: {text}");
    // the bullet of the RTL paragraph: ".1"
    assert!(text.contains(".1םולש"), "RTL bullet: {text}");
    // the Arabic: the shaper's clusters in visual order (the lam-alef one CID whose text is the two letters)
    let naskh = face("core/tests/fixtures/fonts-shape/NotoNaskhArabic-Regular.ttf");
    let units: Vec<u16> = ARABIC.encode_utf16().collect();
    let mut items = Vec::new();
    itemize(&units, &vec![1u8; units.len()], 256, &mut items);
    let mut glyphs = Vec::new();
    let mut scratch = ShapeScratch::new();
    for it in items.iter().rev() {
        let mut g = Vec::new();
        let req = ShapeRequest {
            text: &units,
            range: it.range.clone(),
            script: it.script,
            direction: Dir::Rtl,
            language: None,
            features: &[],
            cluster_level: ClusterLevel::MonotoneCharacters,
        };
        naskh.shape(&req, &mut scratch, &mut g).unwrap();
        glyphs.extend(g);
    }
    // the clusters in visual order, each cluster's text as the ToUnicode gives it (first glyph of the cluster)
    let mut want = String::new();
    let mut seen = Vec::new();
    for g in &glyphs {
        if !seen.contains(&g.cluster) {
            seen.push(g.cluster);
            let start = g.cluster as usize;
            let end = glyphs.iter().map(|x| x.cluster as usize).filter(|&c| c > start).min().unwrap_or(units.len());
            want.push_str(&String::from_utf16_lossy(&units[start..end]));
        }
    }
    let want: String = want.chars().filter(|c| *c != ' ').collect();
    let got: String = text.chars().filter(|c| *c != ' ').collect();
    assert!(got.contains(&want), "Arabic clusters in visual order:\n want {want}\n got  {got}");
    // a glyph after the first of its cluster has no text of its own (Office's model): those are the CIDs without an entry
    assert_eq!(unknown, glyphs.len() - seen.len(), "glyphs without text: {unknown}");
}

#[test]
fn the_ts_rules_draw_one_glyph_per_code_point_in_logical_order() {
    let bytes = pdf(uo_dml_render::SlidesRules::ts_strict());
    let v = pdf_view::view(&bytes).unwrap();
    let (text, _) = v.text();
    // logical order, no reordering: the Hebrew line as typed
    assert!(text.contains("שלום 123 (abc)"), "{text}");
    assert!(text.contains("1."), "{text}");
}
