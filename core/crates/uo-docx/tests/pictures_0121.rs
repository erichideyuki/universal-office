//! 0.12.1: a picture (or a field) goes in beside a picture, a custom inline or a field without taking it away (Word: the
//! Insert Picture dialog, 16.0.20625), and a picture that left the document leaves the saved file.
#![cfg(feature = "session")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;

use crate::d2a_support::Cx;
use uo_docx::ids::HfPartId;
use uo_docx::session::ops::bookmarks::BookmarkCmd;
use uo_docx::session::ops::context::ContextCmd;
use uo_docx::session::ops::header_footer::{HeaderFooterCmd, HfKind, HfSlot};
use uo_docx::session::ops::notes::NoteCmd;
use uo_docx::session::ops::pictures::PictureCmd;
use uo_docx::session::ops::references::{FieldKind, ReferenceCmd};
use uo_docx::session::ops::text::TextCmd;
use uo_docx::session::{Command, DocPosition, FixedEnv, JobResult, OpenOptions, Outcome, Session};
use uo_docx::text::Utf16;

const A: &[u8] = b"\xff\xd8\xff\xe0\0\x10JFIF\0\x01\x01\0\0\x01\0\x01\0\0\xff\xd9";
const B: &[u8] = b"\xff\xd8\xff\xe0\0\x10JFIF\0\x01\x01\0\0\x02\0\x02\0\0\xff\xd9";

fn blank() -> Session {
    Session::new_blank(OpenOptions::default(), Box::new(FixedEnv::default())).unwrap()
}

fn run(s: &mut Session, cx: &mut Cx, c: Command) {
    if let Outcome::NeedsJobs(jobs) = s.exec(c, &mut cx.cx()).unwrap() {
        s.complete(jobs[0].id(), JobResult::Image { width: 40, height: 30, rgba: None }, &mut cx.cx()).unwrap();
    }
}

fn picture(s: &mut Session, cx: &mut Cx, data: &[u8]) {
    run(s, cx, Command::Picture(PictureCmd::Insert { data: Arc::from(data), ext: "jpg".into(), ole: None, max_width_twips: None }));
}

fn tag(s: &mut Session, cx: &mut Cx) {
    let c = TextCmd::InsertCustomInline { r#type: "host.tag".into(), data_json: "{}".into(), fallback_text: Utf16::from("@Tag") };
    run(s, cx, Command::Text(c));
}

fn sel(s: &mut Session, cx: &mut Cx, a: u32, f: u32) {
    run(s, cx, Command::Text(TextCmd::SetSelection { anchor: DocPosition::new(0, a), focus: DocPosition::new(0, f) }));
}

/// What the runs of the first paragraph are, in order.
fn kinds(s: &Session) -> Vec<String> {
    let p = s.paras().unwrap().get(0).unwrap();
    p.runs
        .iter()
        .filter(|r| !r.text.is_empty())
        .map(|r| match r.ext() {
            Some(e) if e.image.is_some() => "picture".into(),
            Some(_) => "inline".into(),
            None => r.text.to_string_lossy(),
        })
        .collect()
}

fn open(bytes: &[u8]) -> uo_opc::Package {
    uo_opc::Package::open(bytes, &uo_opc::Limits::DEFAULT, &uo_opc::package::OpenOptions::default()).unwrap()
}

fn media(bytes: &[u8]) -> Vec<String> {
    open(bytes).part_names().filter(|p| p.starts_with("word/media/")).map(str::to_owned).collect()
}

fn rels(bytes: &[u8]) -> String {
    open(bytes).part_text("word/_rels/document.xml.rels").unwrap().unwrap().into_owned()
}

#[test]
fn a_second_picture_keeps_the_first() {
    let (mut s, mut cx) = (blank(), Cx::new());
    picture(&mut s, &mut cx, A);
    picture(&mut s, &mut cx, B);
    assert_eq!(kinds(&s), ["picture", "picture"]);
    assert_eq!(media(&s.save_docx().unwrap()).len(), 2);
}

#[test]
fn a_picture_goes_in_before_a_picture() {
    let (mut s, mut cx) = (blank(), Cx::new());
    picture(&mut s, &mut cx, A);
    sel(&mut s, &mut cx, 0, 0);
    picture(&mut s, &mut cx, B);
    assert_eq!(kinds(&s), ["picture", "picture"]);
}

#[test]
fn a_picture_keeps_the_custom_inline_beside_it() {
    let (mut s, mut cx) = (blank(), Cx::new());
    tag(&mut s, &mut cx);
    picture(&mut s, &mut cx, A);
    assert_eq!(kinds(&s), ["inline", "picture"]);
}

#[test]
fn a_picture_splits_plain_text_as_before() {
    let (mut s, mut cx) = (blank(), Cx::new());
    run(&mut s, &mut cx, Command::Text(TextCmd::Type { text: Utf16::from("abcd") }));
    sel(&mut s, &mut cx, 2, 2);
    picture(&mut s, &mut cx, A);
    assert_eq!(kinds(&s), ["ab", "picture", "cd"]);
}

#[test]
fn a_deleted_picture_leaves_the_saved_file_and_comes_back_with_undo() {
    let (mut s, mut cx) = (blank(), Cx::new());
    picture(&mut s, &mut cx, A);
    assert_eq!(media(&s.save_docx().unwrap()).len(), 1);
    sel(&mut s, &mut cx, 0, 1);
    run(&mut s, &mut cx, Command::Text(TextCmd::Delete));
    let saved = s.save_docx().unwrap();
    assert!(media(&saved).is_empty());
    assert!(!rels(&saved).contains("/image\""));
    s.undo(&mut cx.cx());
    assert_eq!(media(&s.save_docx().unwrap()).len(), 1);
}

#[test]
fn a_picture_of_the_opened_file_leaves_and_comes_back_the_same() {
    let (mut s, mut cx) = (blank(), Cx::new());
    picture(&mut s, &mut cx, A);
    picture(&mut s, &mut cx, B);
    let file = s.save_docx().unwrap();
    let mut s = Session::open(file.clone(), OpenOptions::default(), Box::new(FixedEnv::default())).unwrap();
    sel(&mut s, &mut cx, 0, 1);
    run(&mut s, &mut cx, Command::Text(TextCmd::Delete));
    let saved = s.save_docx().unwrap();
    assert_eq!(media(&saved).len(), 1);
    s.undo(&mut cx.cx());
    let back = s.save_docx().unwrap();
    assert_eq!(media(&back), media(&file));
    assert_eq!(rels(&back), rels(&file));
}

#[test]
fn a_field_keeps_the_picture_beside_it() {
    let (mut s, mut cx) = (blank(), Cx::new());
    picture(&mut s, &mut cx, A);
    let c = ReferenceCmd::InsertField { kind: FieldKind::Page };
    run(&mut s, &mut cx, Command::Reference(c));
    assert_eq!(kinds(&s), ["picture", "inline"]);
}

/// The XML the session writes is the one the rule of the saved file reads (`uo_image::shrink`).
#[test]
fn the_saved_file_says_how_many_pixels_its_picture_needs() {
    let (mut s, mut cx) = (blank(), Cx::new());
    let mut data = b"\xff\xd8\xff\xc0\0\x11\x08".to_vec();
    data.extend(400u16.to_be_bytes());
    data.extend(10_001u16.to_be_bytes());
    data.extend(b"\x03\x01\x11\0\x02\x11\0\x03\x11\0\xff\xd9");
    let c = PictureCmd::Insert { data: Arc::from(data), ext: "jpg".into(), ole: None, max_width_twips: Some(8504.0) };
    if let Outcome::NeedsJobs(jobs) = s.exec(Command::Picture(c), &mut cx.cx()).unwrap() {
        s.complete(jobs[0].id(), JobResult::Image { width: 10_001, height: 400, rgba: None }, &mut cx.cx()).unwrap();
    }
    let pkg = open(&s.save_docx().unwrap());
    let plan = uo_image::shrink::pictures_to_shrink(&pkg, uo_image::shrink::DEFAULT_PPI).unwrap();
    assert_eq!(plan.iter().map(|p| (p.width, p.height)).collect::<Vec<_>>(), [(1299, 52)]);
}

/// `file` with one part changed.
fn patched(file: &[u8], part: &str, f: impl Fn(String) -> String) -> Vec<u8> {
    let mut pkg = open(file);
    let text = pkg.part_text(part).unwrap().unwrap().into_owned();
    pkg.set_part_text(part, f(text));
    pkg.save(&uo_opc::package::SaveOptions::default()).unwrap()
}

fn reopened(file: Vec<u8>) -> Session {
    Session::open(file, OpenOptions::default(), Box::new(FixedEnv::default())).unwrap()
}

#[test]
fn a_deleted_picture_leaves_wherever_its_part_is() {
    let (mut s, mut cx) = (blank(), Cx::new());
    picture(&mut s, &mut cx, A);
    let file = patched(&s.save_docx().unwrap(), "word/_rels/document.xml.rels", |t| t.replace("media/uwimage1.jpg", "/media/p.jpg"));
    let mut pkg = open(&file);
    pkg.remove_part("word/media/uwimage1.jpg");
    pkg.set_part("media/p.jpg", A.to_vec());
    let mut s = reopened(pkg.save(&uo_opc::package::SaveOptions::default()).unwrap());
    assert!(open(&s.save_docx().unwrap()).contains("media/p.jpg"));
    sel(&mut s, &mut cx, 0, 1);
    run(&mut s, &mut cx, Command::Text(TextCmd::Delete));
    assert!(!open(&s.save_docx().unwrap()).contains("media/p.jpg"));
}

#[test]
fn a_picture_relationship_that_leads_nowhere_keeps_the_media() {
    let (mut s, mut cx) = (blank(), Cx::new());
    picture(&mut s, &mut cx, A);
    let file = patched(&s.save_docx().unwrap(), "word/_rels/document.xml.rels", |t| t.replace("media/uwimage1.jpg", "media\\uwimage1.jpg"));
    assert_eq!(media(&reopened(file).save_docx().unwrap()).len(), 1);
}

#[test]
fn a_picture_keeps_the_note_reference_beside_it() {
    let (mut s, mut cx) = (blank(), Cx::new());
    run(&mut s, &mut cx, Command::Text(TextCmd::Type { text: Utf16::from("a") }));
    run(&mut s, &mut cx, Command::Note(NoteCmd::Insert { footnote: true, mark: None }));
    s.set_selection_raw(uo_docx::session::Selection::caret(DocPosition::new(0, 2)));
    let before = kinds(&s);
    picture(&mut s, &mut cx, A);
    assert_eq!(kinds(&s), [before, vec!["picture".to_owned()]].concat());
}

/// The size of the encode Compress Pictures asks for a decoded picture of 400 x 200 px, `None` when it asks for none.
fn compressed(s: &mut Session, cx: &mut Cx, ppi: f64) -> Option<(u32, u32)> {
    let c = PictureCmd::Compress { ppi, delete_cropped: false, all: true };
    let Outcome::NeedsJobs(jobs) = s.exec(Command::Picture(c), &mut cx.cx()).unwrap() else { return None };
    let px = Arc::from(vec![200u8; 400 * 200 * 4]);
    let out = s.complete(jobs[0].id(), JobResult::Image { width: 400, height: 200, rgba: Some(px) }, &mut cx.cx()).unwrap();
    let Outcome::NeedsJobs(jobs) = out else { return None };
    let uo_docx::session::Job::EncodeImage { width, height, .. } = &jobs[0] else { return None };
    Some((*width, *height))
}

#[test]
fn compress_pictures_counts_the_cropped_part_and_leaves_a_gif() {
    let (mut s, mut cx) = (blank(), Cx::new());
    // 40 x 30 px at 96 ppi, shown at 20 x 30 with its left half cropped: the whole of it needs what it needed before
    picture(&mut s, &mut cx, A);
    sel(&mut s, &mut cx, 0, 1);
    let whole = compressed(&mut s, &mut cx, 96.0).unwrap();
    s.cancel_pending();
    assert_eq!(whole, (40, 30));
    run(&mut s, &mut cx, Command::Picture(PictureCmd::SetCrop { l: 50_000.0, t: 0.0, r: 0.0, b: 0.0 }));
    assert_eq!(compressed(&mut s, &mut cx, 96.0), Some(whole));
    s.cancel_pending();

    let (mut s, mut cx) = (blank(), Cx::new());
    picture(&mut s, &mut cx, b"GIF89a\x02\0\x02\0\0\0\0");
    assert_eq!(compressed(&mut s, &mut cx, 10.0), None);
}

#[test]
fn a_file_saved_without_an_edit_keeps_the_media_nothing_uses() {
    let (mut s, mut cx) = (blank(), Cx::new());
    picture(&mut s, &mut cx, A);
    let rel = "<Relationship Id=\"rIdOld\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/image\" Target=\"media/old.jpg\"/></Relationships>";
    let mut pkg = open(&patched(&s.save_docx().unwrap(), "word/_rels/document.xml.rels", |t| t.replace("</Relationships>", rel)));
    pkg.set_part("word/media/old.jpg", B.to_vec());
    pkg.set_part("word/media/alone.jpg", B.to_vec());
    let file = pkg.save(&uo_opc::package::SaveOptions::default()).unwrap();
    let mut s = reopened(file.clone());
    let saved = s.save_docx().unwrap();
    assert_eq!((media(&saved), rels(&saved)), (media(&file), rels(&file)));
    // the picture deleted now leaves; what came unused stays
    sel(&mut s, &mut cx, 0, 1);
    run(&mut s, &mut cx, Command::Text(TextCmd::Delete));
    let left = s.save_docx().unwrap();
    assert_eq!(media(&left).len(), 2);
    assert!(!rels(&left).contains("rIdUwImg1") && rels(&left).contains("rIdOld"));
}

/// A header or a footer made in the session has relationships of its own: its pictures and links are in the saved file.
#[test]
fn a_new_header_and_a_new_footer_keep_their_picture_and_link() {
    let opened = blank().save_docx().unwrap();
    for (kind, file) in [(HfKind::Header, "header1.xml"), (HfKind::Footer, "footer1.xml")] {
        for mut s in [blank(), reopened(opened.clone())] {
            let mut cx = Cx::new();
            run(
                &mut s,
                &mut cx,
                Command::HeaderFooter(HeaderFooterCmd::CreateHeaderFooterPart { kind, section: 0, slot: HfSlot::Default }),
            );
            run(&mut s, &mut cx, Command::Context(ContextCmd::EnterHeaderFooter { part: HfPartId(0), page: 0 }));
            let link = BookmarkCmd::SetLink { url: Some("https://example.com/".into()), text: Some("site".into()) };
            run(&mut s, &mut cx, Command::Bookmark(link));
            picture(&mut s, &mut cx, A);
            let saved = s.save_docx().unwrap();
            assert_eq!(media(&saved).len(), 1, "{file}");
            let part = open(&saved).part_text(&format!("word/{file}")).unwrap().unwrap().into_owned();
            let own = open(&saved).part_text(&format!("word/_rels/{file}.rels")).unwrap().expect(file).into_owned();
            for (id, target) in [("rIdUwImg1", "Target=\"media/uwimage1.jpg\""), ("rIdWnLink1", "Target=\"https://example.com/\"")] {
                assert!(part.contains(&format!("\"{id}\"")), "{file}: {part}");
                assert!(own.contains(&format!("Id=\"{id}\"")) && own.contains(target), "{file}: {own}");
                assert!(!rels(&saved).contains(id), "{file}: not of the document");
            }
            // the same session saves the same again, and the file opens and is saved with the picture
            assert_eq!(s.save_docx().unwrap(), saved, "{file}");
            assert_eq!(media(&reopened(saved).save_docx().unwrap()).len(), 1, "{file}");
        }
    }
}
