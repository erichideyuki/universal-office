//! `template::apply_content` fits the pictures of the CONTENT only: the template's own (a full-page
//! cover anchored to the page) keep the size the template gives them.
#![cfg(feature = "editing-api")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_docx::api::DocxDocument;
use uo_docx::api::template::{self, ApplyContentOptions};

const CT: &str = r#"<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>"#;
const ROOT_RELS: &str = r#"<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>"#;
/// A4 with 1701-twip side margins: a text area of 8504 twips.
const A4: &str = r#"<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1701" w:bottom="1417" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>"#;
const TWO_COLUMNS: &str = r#"<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="200" w:bottom="1417" w:left="200" w:header="708" w:footer="708" w:gutter="0"/><w:cols w:num="2" w:space="708"/></w:sectPr>"#;
const EMU_PER_TWIP: i64 = 635;
const COVER: (i64, i64) = (7_562_850, 10_696_575);
const WIDE: (i64, i64) = (20_000_000, 1_000_000);

fn docx(body: &str) -> Vec<u8> {
    let d = format!(
        r#"<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:v="urn:schemas-microsoft-com:vml"><w:body>{body}</w:body></w:document>"#
    );
    let files = [("[Content_Types].xml", CT), ("_rels/.rels", ROOT_RELS), ("word/document.xml", &d)];
    uo_opc::zip::write(files.iter().map(|(n, t)| (*n, t.as_bytes())), uo_opc::zip::WriteOptions::default()).unwrap()
}

fn graphic((cx, cy): (i64, i64)) -> String {
    format!(
        r#"<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm></pic:spPr></pic:pic></a:graphicData></a:graphic>"#
    )
}

fn cover() -> String {
    let (cx, cy) = COVER;
    format!(
        r#"<w:p><w:r><w:drawing><wp:anchor behindDoc="1"><wp:extent cx="{cx}" cy="{cy}"/>{}</wp:anchor></w:drawing></w:r></w:p>"#,
        graphic(COVER)
    )
}

fn wide_picture() -> String {
    let (cx, cy) = WIDE;
    format!(r#"<w:p><w:r><w:drawing><wp:inline><wp:extent cx="{cx}" cy="{cy}"/>{}</wp:inline></w:drawing></w:r></w:p>"#, graphic(WIDE))
}

fn vml_picture(width: i64) -> String {
    format!(r#"<w:p><w:r><w:pict><v:shape style="width:{width}pt;height:10pt"><v:imagedata/></v:shape></w:pict></w:r></w:p>"#)
}

fn apply(template: &str, content: &str, options: &ApplyContentOptions) -> String {
    let mut doc = DocxDocument::open(&docx(template)).unwrap();
    template::apply_content(&mut doc, &docx(content), options).unwrap();
    let parts = doc.save_parts().unwrap();
    let main = parts.into_iter().find(|(name, _)| name == "word/document.xml").unwrap().1;
    String::from_utf8(main).unwrap()
}

/// The (cx, cy) of every `tag`, in document order.
fn sizes(xml: &str, tag: &str) -> Vec<(i64, i64)> {
    let attr = |s: &str, name: &str| s.split(&format!("{name}=\"")).nth(1).unwrap().split('"').next().unwrap().parse().unwrap();
    xml.split(&format!("<{tag} ")).skip(1).map(|s| (attr(s, "cx"), attr(s, "cy"))).collect()
}

fn assert_cover_kept_and_wide_fitted(xml: &str, width_twips: i64) {
    let width = width_twips * EMU_PER_TWIP;
    for tag in ["wp:extent", "a:ext"] {
        let found = sizes(xml, tag);
        assert_eq!(found.len(), 2, "{tag}: {xml}");
        assert_eq!(found[0], COVER, "{tag}: the template's cover");
        assert_eq!(found[1].0, width, "{tag}: the content's picture");
    }
}

#[test]
fn the_template_cover_keeps_its_size_and_the_content_picture_is_fitted() {
    let xml = apply(&format!("{}{A4}", cover()), &format!("{}{A4}", wide_picture()), &ApplyContentOptions::default());
    assert_cover_kept_and_wide_fitted(&xml, 8504);
}

#[test]
fn the_same_with_the_content_sections_preserved() {
    let options = ApplyContentOptions { preserve_sections: true, ..ApplyContentOptions::default() };
    let xml = apply(&format!("{}{A4}", cover()), &format!("{}{TWO_COLUMNS}", wide_picture()), &options);
    // the column of the final section: the template's text area in two columns 708 twips apart
    assert_cover_kept_and_wide_fitted(&xml, (8504 - 708) / 2);
}

#[test]
fn a_wide_vml_picture_of_the_template_keeps_its_size() {
    let xml = apply(&format!("{}{A4}", vml_picture(900)), &format!("{}{A4}", vml_picture(800)), &ApplyContentOptions::default());
    assert!(xml.contains("width:900pt"), "the template's picture: {xml}");
    assert!(!xml.contains("width:800pt"), "the content's picture: {xml}");
}

#[test]
fn without_fit_pictures_nothing_is_resized() {
    let options = ApplyContentOptions { fit_pictures: false, ..ApplyContentOptions::default() };
    let xml = apply(&format!("{}{A4}", cover()), &format!("{}{A4}", wide_picture()), &options);
    assert_eq!(sizes(&xml, "wp:extent"), [COVER, WIDE]);
}
