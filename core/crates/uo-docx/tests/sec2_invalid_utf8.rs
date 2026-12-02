//! Gate SEC2 round 2 (2026-12-01): an XML part that is not valid UTF-8. Word and System.Xml refuse the file; the Editing
//! API refuses it by default (`DocxLimits::replace_invalid_utf8` opens it with U+FFFD and names the parts); the readers of
//! the web components open it and report the parts. The replacement cannot change the structure or make a link: it
//! happens before the XML is parsed and only ever yields U+FFFD, which is no delimiter, no quote and no ASCII letter.
#![cfg(feature = "editing-api")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_docx::api::document::{DocxDocument, DocxLimits};
use uo_docx::api::error::ErrorKind;
use uo_docx::api::sanitizer::{self, SanitizeOptions};
use uo_opc::Package;
use uo_opc::package::{OpenOptions, SaveOptions};

const W: &str = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PR: &str = "http://schemas.openxmlformats.org/package/2006/relationships";
const HL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink";

/// A package whose `word/document.xml` has `body` (bytes: may be invalid UTF-8) and whose document relationships are `rels`.
fn docx(body: &[u8], rels: &str) -> Vec<u8> {
    let ct = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>"#;
    let pkg_rels = format!(
        r#"<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="{PR}"><Relationship Id="rId1" Type="{R}/officeDocument" Target="word/document.xml"/></Relationships>"#
    );
    let doc_rels = format!(r#"<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="{PR}">{rels}</Relationships>"#);
    let mut doc =
        format!(r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="{W}" xmlns:r="{R}"><w:body>"#).into_bytes();
    doc.extend_from_slice(body);
    doc.extend_from_slice(b"<w:sectPr/></w:body></w:document>");
    let mut p = Package::new_empty(&uo_opc::Limits::DEFAULT, &OpenOptions::default());
    p.set_part("[Content_Types].xml", ct.as_bytes().to_vec());
    p.set_part("_rels/.rels", pkg_rels.into_bytes());
    p.set_part("word/_rels/document.xml.rels", doc_rels.into_bytes());
    p.set_part("word/document.xml", doc);
    p.save(&SaveOptions::default()).unwrap()
}

fn replacing() -> DocxLimits {
    DocxLimits { replace_invalid_utf8: true, ..DocxLimits::default() }
}

#[test]
fn the_editing_api_refuses_invalid_utf8_unless_asked_to_replace() {
    let bad = docx(b"<w:p><w:r><w:t>caf\xE9</w:t></w:r></w:p>", "");
    let e = DocxDocument::open(&bad).unwrap_err();
    assert_eq!(e.kind, ErrorKind::InvalidData);
    assert!(e.message.contains("word/document.xml") && e.message.contains("ReplaceInvalidUtf8"), "{}", e.message);
    // a part no reader parses at open is checked too (Word refuses the file whatever part it is)
    let mut p = Package::open(&docx(b"<w:p/>", ""), &uo_opc::Limits::DEFAULT, &OpenOptions::default()).unwrap();
    p.set_part("customXml/item1.xml", b"<a>\xFF</a>".to_vec());
    let extra = p.save(&SaveOptions::default()).unwrap();
    assert!(DocxDocument::open(&extra).is_err());
    // replaced: opens, names the parts, the text carries U+FFFD, the clone keeps the choice
    let mut d = DocxDocument::open_with(&bad, replacing()).unwrap();
    assert_eq!(d.replaced_text_parts(), ["word/document.xml"]);
    let saved = d.save().unwrap();
    let again = Package::open(&saved, &uo_opc::Limits::DEFAULT, &OpenOptions::default()).unwrap();
    assert!(again.part_text("word/document.xml").unwrap().unwrap().contains("caf\u{FFFD}"));
    let c = d.try_clone().unwrap();
    assert!(c.limits().replace_invalid_utf8);
    // UTF-16 with a BOM and a declared windows-1252 part are not damaged (as Word reads them)
    let mut p = Package::open(&docx(b"<w:p/>", ""), &uo_opc::Limits::DEFAULT, &OpenOptions::default()).unwrap();
    p.set_part(
        "word/settings.xml",
        b"<?xml version=\"1.0\" encoding=\"windows-1252\"?><w:settings xmlns:w=\"x\">\x93</w:settings>".to_vec(),
    );
    let cp = p.save(&SaveOptions::default()).unwrap();
    assert!(DocxDocument::open(&cp).unwrap().replaced_text_parts().is_empty());
}

#[test]
fn the_replacement_cannot_make_a_link_or_markup() {
    // an invalid byte inside the scheme of an external hyperlink and inside markup-like text
    let rels = format!(
        r#"<Relationship Id="rId5" Type="{HL}" Target="java&#x73;cript&#58;x" TargetMode="External"/><Relationship Id="rId6" Type="{HL}" Target="java"#
    );
    let mut rels_bytes = rels.into_bytes();
    rels_bytes.extend_from_slice(b"\xE9script:alert(1)\" TargetMode=\"External\"/>");
    let body = b"<w:p><w:hyperlink r:id=\"rId6\"><w:r><w:t>x\xC0\xBCscript\xE0\x80\xA2</w:t></w:r></w:hyperlink></w:p>";
    // build with the invalid relationship target (bytes, not text)
    let mut p = Package::open(&docx(body, ""), &uo_opc::Limits::DEFAULT, &OpenOptions::default()).unwrap();
    let mut doc_rels = format!(r#"<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="{PR}">"#).into_bytes();
    doc_rels.extend_from_slice(&rels_bytes);
    doc_rels.extend_from_slice(b"</Relationships>");
    p.set_part("word/_rels/document.xml.rels", doc_rels);
    let bytes = p.save(&SaveOptions::default()).unwrap();
    let mut d = DocxDocument::open_with(&bytes, replacing()).unwrap();
    assert_eq!(d.replaced_text_parts(), ["word/_rels/document.xml.rels", "word/document.xml"]);
    // overlong encodings of '<' and '"' (C0 BC, E0 80 A2) are not decoded as those characters: one U+FFFD per byte
    let text = Package::open(&d.save().unwrap(), &uo_opc::Limits::DEFAULT, &OpenOptions::default())
        .unwrap()
        .part_text("word/document.xml")
        .unwrap()
        .unwrap()
        .into_owned();
    assert!(text.contains("x\u{FFFD}\u{FFFD}script\u{FFFD}\u{FFFD}\u{FFFD}"), "{text}");
    // the sanitizer reads the same decoded target: `java\u{FFFD}script:` is no allowed scheme, the relationship goes
    sanitizer::sanitize(&mut d, &SanitizeOptions::content()).unwrap();
    let out = Package::open(&d.save().unwrap(), &uo_opc::Limits::DEFAULT, &OpenOptions::default()).unwrap();
    let rels = out.part_text("word/_rels/document.xml.rels").unwrap().unwrap_or_default().into_owned();
    assert!(!rels.contains("rId6") && !rels.contains("script"), "{rels}");
}

#[cfg(feature = "session")]
#[test]
fn the_editor_session_reports_the_recovered_parts() {
    use uo_docx::session::{FixedEnv, OpenOptions as SessionOptions, Session};
    let bad = docx(b"<w:p><w:r><w:t>caf\xE9</w:t></w:r></w:p>", "");
    let s = Session::open(bad, SessionOptions::default(), Box::new(FixedEnv::default())).unwrap();
    assert_eq!(s.replaced_text_parts(), ["word/document.xml"]);
    let sound = docx("<w:p><w:r><w:t>café</w:t></w:r></w:p>".as_bytes(), "");
    let s = Session::open(sound, SessionOptions::default(), Box::new(FixedEnv::default())).unwrap();
    assert!(s.replaced_text_parts().is_empty());
}
