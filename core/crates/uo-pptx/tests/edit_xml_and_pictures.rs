//! What a host types, pastes or picks never makes an invalid deck (measured in PowerPoint 16.0.20625: `TextRange.Text`,
//! `AlternativeText`, `Shapes.AddPicture`; the rules are the ones of Write, `uo_opc::xml::write` and `uo_image::image_kind`).
#![cfg(feature = "edit")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;

use uo_pptx::Limits;
use uo_pptx::edit::blank::BlankDeckOptions;
use uo_pptx::edit::shapes::Frame;
use uo_pptx::edit::{Editor, Op};

const SLIDE: &str = "ppt/slides/slide1.xml";
const FRAME: Frame = Frame { x: 0.0, y: 0.0, cx: 914_400.0, cy: 914_400.0 };

fn part(ed: &Editor, name: &str) -> String {
    let x = ed.deck().parts().text(name).unwrap_or_else(|| panic!("no {name}"));
    assert_eq!(x.chars().find(|&c| !uo_opc::xml::is_xml_char(u32::from(c))), None, "{name}");
    x
}

#[test]
fn texts_and_names_have_only_what_xml_takes() {
    let dirty = "a\u{1}\u{1e}\u{1f}\u{fffe}\u{ffff}b\u{b}c";
    let title = Some(dirty.to_owned());
    let mut ed = Editor::blank(&BlankDeckOptions { title, ..BlankDeckOptions::default() }, Limits::default());
    ed.apply(Op::InsertTextBox { text: dirty.into(), frame: Some(FRAME) }).unwrap();
    // PowerPoint drops the characters; the vertical tab is its line break
    let runs = |x: &str| x.contains("<a:t>ab</a:t></a:r><a:br>") && x.contains("<a:t>c</a:t>");
    assert!(runs(&part(&ed, SLIDE)), "{}", part(&ed, SLIDE));
    let shape = ed.selected().unwrap().to_owned();
    ed.apply(Op::SetShapeText { shape, text: format!("x{dirty}") }).unwrap();
    assert!(part(&ed, SLIDE).contains("<a:t>xab</a:t></a:r><a:br>"), "{}", part(&ed, SLIDE));
    ed.apply(Op::SetSlideNotes { i: 0, text: dirty.into() }).unwrap();
    let names: Vec<String> = ed.deck().parts().names().filter(|n| n.ends_with(".xml") || n.ends_with(".rels")).map(str::to_owned).collect();
    assert!(names.iter().any(|n| n.starts_with("ppt/notesSlides/")));
    for n in names {
        part(&ed, &n);
    }
}

#[test]
fn a_new_picture_has_the_type_of_its_bytes() {
    let jpeg: &[u8] = b"\xff\xd8\xff\xe0\0\x10JFIF\0\x01\x01\0\0\x01\0\x01\0\0\xff\xd9";
    for (bytes, said, ext, mime) in [
        (jpeg, "image/png", "jpeg", "image/jpeg"),
        (jpeg, "image/jpeg", "jpeg", "image/jpeg"),
        (b"RIFF\x10\0\0\0WEBPVP8 ", "image/png", "webp", "image/webp"),
        (b"<svg/>", "image/svg+xml", "svg", "image/svg+xml"),
    ] {
        let mut ed = Editor::blank(&BlankDeckOptions::default(), Limits::default());
        ed.apply(Op::InsertImage { bytes: Arc::from(bytes), mime: said.into(), frame: Some(FRAME), size_px: None }).unwrap();
        let parts = ed.deck().parts();
        let media: Vec<&str> = parts.names().filter(|n| parts.bytes(n).is_some_and(|b| **b == *bytes)).collect();
        assert_eq!(media, [format!("ppt/media/image1.{ext}")], "{said}");
        assert!(part(&ed, "[Content_Types].xml").contains(&format!("<Default Extension=\"{ext}\" ContentType=\"{mime}\"/>")), "{said}");
    }
}
