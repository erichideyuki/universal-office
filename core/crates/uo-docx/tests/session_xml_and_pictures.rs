//! What a host pastes, types or picks never makes an invalid file (record `core/docs/modules/uo-docx.md`, "XML characters and
//! picture types"):
//!
//! - the characters XML 1.0 forbids are gone from every part, U+001E and U+001F are Word's hyphens (measured, Word
//!   16.0.20625: `Range.InsertAfter` and `InsertFile`);
//! - the type of a new picture is the one of its bytes, whatever the shell says.
#![cfg(feature = "session")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;

#[allow(unused_imports)]
use crate::{d2a_support, d2b_f7_support};

use d2a_support::Cx;
use uo_docx::session::command::ClipImage;
use uo_docx::session::ops::clipboard::tree::{HtmlCell, HtmlTable, PasteHtml, TreeBuilder, encode_payload};
use uo_docx::session::ops::clipboard::{ClipboardCmd, PasteLayoutIn, RichPick};
use uo_docx::session::ops::drawing::DrawingCmd;
use uo_docx::session::ops::header_footer::{HfAt, HfSlot};
use uo_docx::session::ops::lists::{ListLevelFormat, PicBulletIn};
use uo_docx::session::ops::page::watermark::WatermarkArg;
use uo_docx::session::ops::page::{PageCmd, PageFillInput, PageLang};
use uo_docx::session::ops::pictures::PictureCmd;
use uo_docx::session::ops::shell_edits::ShellEdit;
use uo_docx::session::ops::text::TextCmd;
use uo_docx::session::{Command, FixedEnv, JobResult, OpenOptions, Outcome, Session};
use uo_docx::text::Utf16;
use uo_docx::write::emit::background::{WatermarkLayout, WatermarkPictureSpec, WatermarkTextSpec};

/// `a`, the forbidden characters with the two hyphens among them, `b`; then a pair whose halves stay together.
const DIRTY: &str = "a\u{1}\u{2}\u{1e}\u{7}\u{1f}\u{fffe}\u{ffff}b😀";
const CLEAN: &str = "a\u{2011}\u{ad}b😀";
/// The same in an attribute: no hyphens there.
const NAME: &str = "ab😀";
const JPEG: &[u8] = b"\xff\xd8\xff\xe0\0\x10JFIF\0\x01\x01\0\0\x01\0\x01\0\0\xff\xd9";
const WEBP: &[u8] = b"RIFF\x10\0\0\0WEBPVP8 \0\0\0\0";

fn blank() -> Session {
    Session::new_blank(OpenOptions::default(), Box::new(FixedEnv::default())).unwrap()
}

/// Runs a command; an image job gets a 40 x 30 px answer.
fn run(s: &mut Session, cx: &mut Cx, c: Command) {
    if let Outcome::NeedsJobs(jobs) = s.exec(c, &mut cx.cx()).unwrap() {
        s.complete(jobs[0].id(), JobResult::Image { width: 40, height: 30, rgba: None }, &mut cx.cx()).unwrap();
    }
}

fn paste(text: &str, html: Option<PasteHtml>, image: Option<ClipImage>) -> Command {
    Command::Clipboard(ClipboardCmd::PasteData {
        text: Utf16::from(text),
        html: html.map(|h| Arc::from(encode_payload(&h))),
        image,
        rich: RichPick::None,
        mode: None,
        list: None,
        layout: PasteLayoutIn::default(),
    })
}

fn texts(s: &Session) -> Vec<String> {
    s.paras().unwrap().iter().map(|p| String::from_utf16_lossy(&uo_docx::session::text::para_text(p))).collect()
}

/// The parts of the saved file; every XML one is checked for forbidden characters.
fn save(s: &mut Session) -> Vec<(String, Vec<u8>)> {
    let bytes = s.save_docx().unwrap();
    let pkg = uo_opc::Package::open(&bytes, &uo_opc::Limits::DEFAULT, &uo_opc::package::OpenOptions::default()).unwrap();
    let names: Vec<String> = pkg.part_names().map(str::to_owned).collect();
    let parts: Vec<_> = names.into_iter().map(|n| (n.clone(), pkg.part(&n).unwrap().unwrap().to_vec())).collect();
    for (n, b) in parts.iter().filter(|(n, _)| n.ends_with(".xml") || n.ends_with(".rels")) {
        let x = std::str::from_utf8(b).unwrap();
        assert_eq!(x.chars().find(|&c| !uo_opc::xml::is_xml_char(u32::from(c))), None, "{n}");
    }
    parts
}

fn xml(parts: &[(String, Vec<u8>)], name: &str) -> String {
    let (_, b) = parts.iter().find(|(n, _)| n == name).unwrap_or_else(|| panic!("no {name}"));
    String::from_utf8(b.clone()).unwrap()
}

#[test]
fn pasted_and_typed_text_has_only_what_xml_takes() {
    let mut cx = Cx::new();
    let p = |t: &str| {
        let mut b = TreeBuilder::body();
        b.open("P", &[]).text(t).close();
        PasteHtml { raw: Utf16::from("<p>x</p>"), fragment: b.finish(), tables: Vec::new() }
    };
    let cases = [
        ("typed", Command::Text(TextCmd::Type { text: DIRTY.into() })),
        ("text", paste(DIRTY, None, None)),
        ("plain", Command::Clipboard(ClipboardCmd::PasteText { text: DIRTY.into() })),
        ("html", paste("x", Some(p(DIRTY)), None)),
    ];
    for (what, c) in cases {
        let mut s = blank();
        run(&mut s, &mut cx, c);
        assert_eq!(texts(&s)[0], CLEAN, "{what}: the document has the text the file will have");
        let doc = xml(&save(&mut s), "word/document.xml");
        assert!(doc.contains("<w:t>a</w:t><w:noBreakHyphen/><w:softHyphen/><w:t>b😀</w:t>"), "{what}: {doc}");
    }
    // only forbidden characters: nothing typed, no step
    let mut s = blank();
    run(&mut s, &mut cx, Command::Text(TextCmd::Type { text: "\u{1}\u{fffe}".into() }));
    assert!(!s.can_undo());
}

#[test]
fn a_pasted_html_table_has_only_what_xml_takes() {
    let mut cx = Cx::new();
    let mut s = blank();
    let mut b = TreeBuilder::body();
    b.open("TABLE", &[]).open("TBODY", &[]).open("TR", &[]).open("TD", &[]).text(DIRTY).close().close().close().close();
    let cell = HtmlCell { paras: vec![DIRTY.into()], ..HtmlCell::default() };
    let html = PasteHtml {
        raw: Utf16::from("<table><tr><td>x</td></tr></table>"),
        fragment: b.finish(),
        tables: vec![HtmlTable { rows: vec![vec![cell]] }],
    };
    run(&mut s, &mut cx, paste("x", Some(html), None));
    let doc = xml(&save(&mut s), "word/document.xml");
    assert!(doc.contains("<w:tbl>") && doc.contains("<w:noBreakHyphen/><w:softHyphen/>"), "{doc}");
}

#[test]
fn names_and_descriptions_have_only_what_xml_takes() {
    let mut cx = Cx::new();
    let mut s = blank();
    let png = Arc::from(d2b_f7_support::PNG);
    run(&mut s, &mut cx, Command::Picture(PictureCmd::Insert { data: png, ext: "png".into(), ole: None, max_width_twips: None }));
    let para = s.paras().unwrap().get(0).unwrap();
    let at = u32::try_from(para.runs.iter().position(|r| r.ext().is_some_and(|e| e.image.is_some())).unwrap()).unwrap();
    run(&mut s, &mut cx, Command::Drawing(DrawingCmd::SelectInline { para: 0, run: at }));
    let alt = PictureCmd::SetAltText { text: Some(DIRTY.into()), title: Some(DIRTY.into()), decorative: None };
    run(&mut s, &mut cx, Command::Picture(alt));
    let spec = WatermarkTextSpec {
        text: DIRTY.into(),
        font: "Calibri".into(),
        size_pt: None,
        color: "C0C0C0".into(),
        semitransparent: true,
        layout: WatermarkLayout::Diagonal,
        lang: None,
    };
    run(&mut s, &mut cx, watermark(WatermarkArg::Text { spec, measured_box: None }));
    let parts = save(&mut s);
    assert!(xml(&parts, "word/document.xml").contains(&format!("descr=\"{NAME}\"")));
    assert!(parts.iter().any(|(n, b)| n.starts_with("word/header") && String::from_utf8_lossy(b).contains(NAME)));
}

fn watermark(arg: WatermarkArg) -> Command {
    let at = HfAt { section: 0, slot: HfSlot::Default };
    Command::Page(PageCmd::SetWatermark { spec: Box::new(arg), at, lang: PageLang::En, reenter: None })
}

/// The media parts of the saved file with `data`, each with the type the package declares for it.
fn media(s: &mut Session, data: &[u8]) -> Vec<(String, String)> {
    let parts = save(s);
    let ct = xml(&parts, "[Content_Types].xml");
    let of = |n: &String| {
        let ext = n.rsplit('.').next().unwrap();
        let (_, rest) = ct.split_once(&format!("<Default Extension=\"{ext}\" ContentType=\"")).unwrap_or_else(|| panic!("{ext}: {ct}"));
        (ext.to_owned(), rest.split('"').next().unwrap().to_owned())
    };
    parts.iter().filter(|(n, b)| n.contains("/media/") && b == data).map(|(n, _)| of(n)).collect()
}

#[test]
fn a_new_picture_has_the_type_of_its_bytes() {
    let jpeg: Arc<[u8]> = Arc::from(JPEG);
    let want = vec![("jpeg".to_owned(), "image/jpeg".to_owned())];
    let insert = |ext: &str, data: &[u8]| {
        Command::Picture(PictureCmd::Insert { data: Arc::from(data), ext: ext.into(), ole: None, max_width_twips: None })
    };
    let select = Command::Drawing(DrawingCmd::SelectInline { para: 0, run: 0 });
    let html = {
        // a JPEG in a `data:` URL that says PNG
        let mut b = TreeBuilder::body();
        b.open("P", &[]).open("IMG", &[("src", "data:image/png;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2Q==")]).close().close();
        PasteHtml { raw: Utf16::from("<p><img></p>"), fragment: b.finish(), tables: Vec::new() }
    };
    let bullet = PicBulletIn { data: jpeg.clone(), ext: "png".into(), w_pt: 9.0, h_pt: 9.0, name: "b".into() };
    let picture = WatermarkPictureSpec { data: jpeg.clone(), ext: "png".into(), title: "x".into(), scale: None, washout: true };
    let fill = PageFillInput::Picture { texture: false, data: jpeg.clone(), ext: "png".into(), name: "x.png".into() };
    let boxed = DrawingCmd::InsertTextbox { id: "simple".into(), page: None, theme_accent1: None, lang: "en".into(), user: None };
    let shape_fill = DrawingCmd::SetShapePictureFill { data: jpeg.clone(), ext: "png".into(), tile: false };
    let cases: Vec<(&str, Vec<Command>)> = vec![
        ("insert", vec![insert("png", JPEG)]),
        (
            "change",
            vec![
                insert("png", d2b_f7_support::PNG),
                select,
                Command::Picture(PictureCmd::Change { data: jpeg.clone(), ext: "png".into() }),
            ],
        ),
        ("pasted image", vec![paste("", None, Some(ClipImage { data: jpeg.clone(), ext: "png".into() }))]),
        ("pasted html", vec![paste("x", Some(html), None)]),
        (
            "shape fill",
            vec![Command::Drawing(boxed), Command::Drawing(DrawingCmd::SelectObject { index: Some(0) }), Command::Drawing(shape_fill)],
        ),
        ("page fill", vec![Command::Page(PageCmd::SetPageFill { fill: Some(fill), lang: PageLang::En })]),
        ("watermark", vec![watermark(WatermarkArg::Picture { spec: picture, pixel_info: Some([40.0, 30.0, 96.0]) })]),
    ];
    for (what, cmds) in cases {
        let (mut s, mut cx) = (blank(), Cx::new());
        for c in cmds {
            run(&mut s, &mut cx, c);
        }
        let mut got = media(&mut s, JPEG);
        // (a watermark has one for each header part)
        got.dedup();
        assert_eq!(got, want, "{what}");
    }
    let (mut s, mut cx) = (blank(), Cx::new());
    run(&mut s, &mut cx, Command::Text(TextCmd::Type { text: "item".into() }));
    s.exec_shell_edit(
        ShellEdit::DefineListLevelPicture { format: Box::new(ListLevelFormat::default()), pic: Box::new(bullet) },
        &mut cx.cx(),
    )
    .unwrap();
    assert_eq!(media(&mut s, JPEG), want, "picture bullet");
    // a right extension stays as it came, and so does one of bytes no signature tells
    for (ext, data, kept) in [("jpg", JPEG, "jpg"), ("png", WEBP, "webp"), ("svg", b"<svg/>".as_slice(), "svg")] {
        let (mut s, mut cx) = (blank(), Cx::new());
        run(&mut s, &mut cx, insert(ext, data));
        assert_eq!(media(&mut s, data)[0].0, kept);
    }
}
