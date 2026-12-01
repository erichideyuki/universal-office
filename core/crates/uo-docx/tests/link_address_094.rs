//! 0.9.4 brought into the Rust session (record `core/docs/rust-only-plan.md` "0.9.4 brought into 0.10"): the link-address
//! rule of `link-schemes` against the TS of 0.9.4 (`tests/parity/link-address.tsv`, `js/capture-link-address.mjs`), the
//! pasted links (`withAllowedLink`: a refused link becomes plain text without the Hyperlink style, the blue and the
//! underline), `setLink` inserting the address as typed while linking the normalized one, and the `.rels` of the
//! editor's hyperlinks pruned at save (`pruneEditorLinkRels`, the cases of `docx-core/test/link-rels.test.ts`).
#![cfg(feature = "session")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;

#[allow(unused_imports)]
use crate::d2a_support;
#[allow(unused_imports)]
use crate::d2b_f8_support;

use d2a_support::Cx;
use d2b_f8_support::{cmd, layout};
use uo_docx::read::blank::{BlankDocxOptions, blank_docx_package};
use uo_docx::session::link_address::{LinkRejection, normalize_link_address, parse_link_schemes};
use uo_docx::session::ops::bookmarks::{BookmarkCmd, HyperlinkOptions};
use uo_docx::session::ops::clipboard::tree::{PasteHtml, TreeBuilder, encode_payload};
use uo_docx::session::ops::clipboard::{ClipboardCmd, PasteMode, RichPick};
use uo_docx::session::ops::settings::SettingsCmd;
use uo_docx::session::ops::text::TextCmd;
use uo_docx::session::{Command, DocPosition, FixedEnv, OpenOptions, Outcome, Session};
use uo_docx::text::Utf16;
use uo_docx::write::parts::{drop_unused_editor_link_rels, prune_editor_link_rels};

/// A JSON string literal (the TSV's inputs and addresses).
fn json_str(s: &str) -> String {
    let b: Vec<char> = s.chars().collect();
    assert_eq!(b.first(), Some(&'"'), "{s}");
    let mut out: Vec<u16> = Vec::new();
    let mut i = 1;
    while i < b.len() - 1 {
        let c = b[i];
        if c == '\\' {
            i += 1;
            match b[i] {
                'n' => out.push(10),
                'r' => out.push(13),
                't' => out.push(9),
                'b' => out.push(8),
                'f' => out.push(12),
                'u' => {
                    let h: String = b[i + 1..i + 5].iter().collect();
                    out.push(u16::from_str_radix(&h, 16).unwrap());
                    i += 4;
                }
                c => out.push(u16::try_from(u32::from(c)).unwrap()),
            }
        } else {
            let mut buf = [0u16; 2];
            out.extend_from_slice(c.encode_utf16(&mut buf));
        }
        i += 1;
    }
    String::from_utf16(&out).unwrap()
}

#[test]
fn link_addresses_as_the_ts_of_0_9_4() {
    let tsv = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/parity/link-address.tsv")).unwrap();
    let (mut n, mut bad) = (0, Vec::new());
    for line in tsv.lines().filter(|l| !l.starts_with('#') && !l.is_empty()) {
        let mut f = line.splitn(3, '\t');
        let (input, list, want) = (json_str(f.next().unwrap()), f.next().unwrap(), f.next().unwrap());
        let schemes: Option<Vec<String>> = (list != "-").then(|| list.split(',').filter(|s| !s.is_empty()).map(str::to_owned).collect());
        let got = match normalize_link_address(&input, schemes.as_deref()) {
            Ok(a) => format!("ok {}", serde_like(&a)),
            Err(LinkRejection::Empty) => "err empty".to_owned(),
            Err(LinkRejection::Scheme) => "err scheme".to_owned(),
            Err(LinkRejection::Invalid) => "err invalid".to_owned(),
        };
        let want = match want.strip_prefix("ok ") {
            Some(a) => format!("ok {}", serde_like(&json_str(a))),
            None => want.to_owned(),
        };
        if got != want {
            bad.push(format!("{input:?} [{list}]: got {got}, TS {want}"));
        }
        n += 1;
    }
    assert!(n > 30_000, "{n} cases");
    assert!(bad.is_empty(), "{} of {n} differ:\n{}", bad.len(), bad.iter().take(40).cloned().collect::<Vec<_>>().join("\n"));
}

/// A comparable form of an address (Debug escapes control characters).
fn serde_like(s: &str) -> String {
    format!("{s:?}")
}

#[test]
fn parse_link_schemes_as_the_attribute() {
    assert_eq!(parse_link_schemes(None), None);
    assert_eq!(parse_link_schemes(Some("")), Some(Vec::<String>::new()));
    assert_eq!(parse_link_schemes(Some("http https,MAILTO")), Some(vec!["http".into(), "https".into(), "mailto".into()]));
    assert_eq!(parse_link_schemes(Some(" http:, https ")), Some(vec!["http".into(), "https".into()]));
}

// ── the session ──

fn blank() -> Session {
    Session::new_blank(OpenOptions { session_id: 7, ..OpenOptions::default() }, Box::new(FixedEnv::default())).unwrap()
}

fn run(s: &mut Session, cx: &mut Cx, c: Command) -> Outcome {
    s.exec(c, &mut cx.cx()).unwrap()
}

fn sel(s: &mut Session, cx: &mut Cx, a: (u32, u32), f: (u32, u32)) {
    run(s, cx, Command::Text(TextCmd::SetSelection { anchor: DocPosition::new(a.0, a.1), focus: DocPosition::new(f.0, f.1) }));
}

fn schemes(s: &mut Session, cx: &mut Cx, list: Option<&[&str]>) {
    run(s, cx, Command::Settings(SettingsCmd::SetLinkSchemes { schemes: list.map(|l| l.iter().map(|x| (*x).into()).collect()) }));
}

/// The links of paragraph `p`, run by run (text, link).
fn links(s: &Session, p: usize) -> Vec<(String, Option<String>)> {
    s.paras().unwrap().get(p).unwrap().runs.iter().map(|r| (r.text.to_string_lossy(), r.props.link.as_deref().map(str::to_owned))).collect()
}

/// Copies paragraph 0 `from..to` and pastes it (Keep) at the end of the paragraph.
fn copy_paste(s: &mut Session, cx: &mut Cx, from: u32, to: u32) {
    sel(s, cx, (0, from), (0, to));
    run(s, cx, cmd(ClipboardCmd::Copy));
    let end = u32::try_from(uo_docx::session::text::para_text(s.paras().unwrap().get(0).unwrap()).len()).unwrap();
    sel(s, cx, (0, end), (0, end));
    let text = s.copied().unwrap().text.clone();
    run(
        s,
        cx,
        cmd(ClipboardCmd::PasteData {
            text,
            html: None,
            image: None,
            rich: RichPick::WithRich,
            mode: Some(PasteMode::Keep),
            list: None,
            layout: layout(),
        }),
    );
}

#[test]
fn a_pasted_link_the_list_refuses_becomes_plain_text() {
    let mut cx = Cx::new();
    let mut s = blank();
    run(&mut s, &mut cx, Command::Text(TextCmd::Type { text: Utf16::from("aaa bbb") }));
    // a hyperlink as the Link dialog writes it (Hyperlink style) to an ftp address, and a plain run link to www.
    sel(&mut s, &mut cx, (0, 0), (0, 3));
    run(&mut s, &mut cx, Command::Bookmark(BookmarkCmd::SetLink { url: Some("ftp://files.example.com".into()), text: None }));
    sel(&mut s, &mut cx, (0, 4), (0, 7));
    run(&mut s, &mut cx, Command::Bookmark(BookmarkCmd::SetLink { url: Some("www.example.com".into()), text: None }));
    // no list: the address as it was, `www.` → `http://`
    copy_paste(&mut s, &mut cx, 0, 7);
    let l = links(&s, 0);
    assert!(l.iter().any(|(_, k)| k.as_deref() == Some("ftp://files.example.com")), "{l:?}");
    assert!(l.iter().any(|(_, k)| k.as_deref() == Some("http://www.example.com")), "{l:?}");
    // http/https only: the ftp link becomes plain text, the www one http://
    let mut s = blank();
    run(&mut s, &mut cx, Command::Text(TextCmd::Type { text: Utf16::from("aaa bbb") }));
    sel(&mut s, &mut cx, (0, 0), (0, 3));
    run(&mut s, &mut cx, Command::Bookmark(BookmarkCmd::SetLink { url: Some("ftp://files.example.com".into()), text: None }));
    sel(&mut s, &mut cx, (0, 4), (0, 7));
    run(&mut s, &mut cx, Command::Bookmark(BookmarkCmd::SetLink { url: Some("www.example.com".into()), text: None }));
    schemes(&mut s, &mut cx, Some(&["http", "https"]));
    copy_paste(&mut s, &mut cx, 0, 7);
    let l = links(&s, 0);
    let pasted: Vec<_> = l.iter().skip_while(|(t, _)| t != " ").collect();
    assert!(!pasted.iter().any(|(_, k)| k.as_deref() == Some("ftp://files.example.com")), "{l:?}");
    assert!(pasted.iter().any(|(_, k)| k.as_deref() == Some("http://www.example.com")), "{l:?}");
    // the ftp link of the source stays (only what is pasted goes through the list)
    assert_eq!(l.first().and_then(|x| x.1.clone()).as_deref(), Some("ftp://files.example.com"));
}

#[test]
fn a_refused_hyperlink_loses_the_hyperlink_style_and_its_underline() {
    let mut cx = Cx::new();
    let mut s = blank();
    run(
        &mut s,
        &mut cx,
        Command::Bookmark(BookmarkCmd::InsertHyperlink(HyperlinkOptions {
            address: Some("ftp://files.example.com".into()),
            anchor: None,
            tip: Some("tip".into()),
            text: Some(Utf16::from("files")),
        })),
    );
    let linked = s.paras().unwrap().get(0).unwrap().runs.iter().find(|r| r.props.link.is_some()).cloned().unwrap();
    assert!(linked.props.char_style.is_some());
    schemes(&mut s, &mut cx, Some(&["https"]));
    copy_paste(&mut s, &mut cx, 0, 5);
    let runs = &s.paras().unwrap().get(0).unwrap().runs;
    let last = runs.iter().rev().find(|r| r.text.to_string_lossy().contains("files")).unwrap();
    assert_eq!(last.props.link, None);
    assert_eq!(last.props.link_tip, None);
    assert_eq!(last.props.char_style, None, "the Hyperlink style leaves the refused link");
}

#[test]
fn an_html_paste_filters_its_links() {
    let mut cx = Cx::new();
    let mut s = blank();
    schemes(&mut s, &mut cx, Some(&["http", "https", "mailto"]));
    let mut b = TreeBuilder::body();
    b.open("P", &[])
        .open("A", &[("href", "ftp://x.example.com/a")])
        .text("ftp")
        .close()
        .text(" ")
        .open("A", &[("href", "fulano@example.com")])
        .text("mail")
        .close()
        .close();
    let h = PasteHtml { raw: Utf16::from("<p><a href=\"ftp://x\">ftp</a></p>"), fragment: b.finish(), tables: Vec::new() };
    run(
        &mut s,
        &mut cx,
        cmd(ClipboardCmd::PasteData {
            text: Utf16::from("ftp mail"),
            html: Some(Arc::from(encode_payload(&h))),
            image: None,
            rich: RichPick::None,
            mode: Some(PasteMode::Default),
            list: None,
            layout: layout(),
        }),
    );
    let all: Vec<_> = (0..s.paras().unwrap().len()).flat_map(|p| links(&s, p)).collect();
    assert!(!all.iter().any(|(_, k)| k.as_deref().is_some_and(|k| k.starts_with("ftp"))), "{all:?}");
    assert!(all.iter().any(|(_, k)| k.as_deref() == Some("mailto:fulano@example.com")), "{all:?}");
}

#[test]
fn set_link_inserts_the_address_as_typed_and_links_the_normalized_one() {
    let mut cx = Cx::new();
    let mut s = blank();
    run(
        &mut s,
        &mut cx,
        Command::Bookmark(BookmarkCmd::SetLink { url: Some("http://www.example.com".into()), text: Some("www.example.com".into()) }),
    );
    assert_eq!(links(&s, 0), vec![("www.example.com".to_owned(), Some("http://www.example.com".to_owned()))]);
}

// ── the .rels of the editor's links ──

const HL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink";
const IMG: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image";

fn rel(id: &str, ty: &str, target: &str, external: bool) -> String {
    format!("<Relationship Id=\"{id}\" Type=\"{ty}\" Target=\"{target}\"{}/>", if external { " TargetMode=\"External\"" } else { "" })
}

fn rels(items: &[String]) -> String {
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">{}</Relationships>",
        items.concat()
    )
}

#[test]
fn unused_editor_link_relationships_leave_the_rels() {
    let xml = rels(&[
        rel("rIdWnLink1", HL, "abc invalido", true),
        rel("rIdWnLink2", HL, "https://example.com/citado", true),
        rel("rIdWnLink10", HL, "https://example.com/dez", true),
        rel("rId7", HL, "https://word.example.com", true),
        rel("rIdWnLink3", IMG, "media/image1.png", false),
    ]);
    let part = "<w:p><w:hyperlink r:id=\"rIdWnLink2\"/><w:hyperlink r:id=\"rIdWnLink10\"/></w:p>";
    let out = drop_unused_editor_link_rels(&xml, part);
    assert!(!out.contains("rIdWnLink1\""));
    assert!(out.contains("Id=\"rIdWnLink2\""));
    assert!(out.contains("Id=\"rIdWnLink10\""));
    assert!(out.contains("Id=\"rId7\""));
    assert!(out.contains("Id=\"rIdWnLink3\""));
    // a reference in any attribute keeps it; nothing to remove = the same text
    let one = rels(&[rel("rIdWnLink1", HL, "https://example.com", true)]);
    assert_eq!(drop_unused_editor_link_rels(&one, "<a:hlinkClick xmlns:a=\"x\" rel:id=\"rIdWnLink1\"/>"), one);
    let word = rels(&[rel("rId7", HL, "https://word.example.com", true)]);
    assert_eq!(drop_unused_editor_link_rels(&word, "<w:p/>"), word);
}

#[test]
fn every_part_is_pruned_by_its_own_xml() {
    let mut pkg = blank_docx_package(&BlankDocxOptions::default());
    pkg.set_part_text("word/document.xml", "<w:document><w:body><w:p/></w:body></w:document>");
    pkg.set_part_text("word/_rels/document.xml.rels", rels(&[rel("rIdWnLink1", HL, "https://example.com/fora", true)]));
    pkg.set_part_text("word/header1.xml", "<w:hdr><w:hyperlink r:id=\"rIdWnLink1\"/></w:hdr>");
    pkg.set_part_text("word/_rels/header1.xml.rels", rels(&[rel("rIdWnLink1", HL, "https://example.com/cabecalho", true)]));
    prune_editor_link_rels(&mut pkg).unwrap();
    assert!(!pkg.part_text("word/_rels/document.xml.rels").unwrap().unwrap().contains("rIdWnLink1"));
    assert!(pkg.part_text("word/_rels/header1.xml.rels").unwrap().unwrap().contains("rIdWnLink1"));
}

#[test]
fn a_removed_link_leaves_the_saved_package() {
    let mut cx = Cx::new();
    let mut s = blank();
    run(&mut s, &mut cx, Command::Text(TextCmd::Type { text: Utf16::from("abc") }));
    sel(&mut s, &mut cx, (0, 0), (0, 3));
    run(&mut s, &mut cx, Command::Bookmark(BookmarkCmd::SetLink { url: Some("https://example.com/gone".into()), text: None }));
    let first = s.save_docx().unwrap();
    let pkg = uo_opc::Package::open(&first, &uo_opc::Limits::DEFAULT, &uo_opc::package::OpenOptions::default()).unwrap();
    assert!(pkg.part_text("word/_rels/document.xml.rels").unwrap().unwrap().contains("https://example.com/gone"));
    sel(&mut s, &mut cx, (0, 1), (0, 1));
    run(&mut s, &mut cx, Command::Bookmark(BookmarkCmd::RemoveLink));
    let second = s.save_docx().unwrap();
    let pkg = uo_opc::Package::open(&second, &uo_opc::Limits::DEFAULT, &uo_opc::package::OpenOptions::default()).unwrap();
    assert!(!pkg.part_text("word/_rels/document.xml.rels").unwrap().unwrap().contains("https://example.com/gone"));
}
