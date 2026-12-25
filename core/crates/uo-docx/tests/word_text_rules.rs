//! Reader rules measured in Word for the conformance corpus (`core/tests/corpus/word/textrules.uoc`; record
//! `core/docs/modules/uo-docx.md`, "Text and defaults as Word reads them").
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_docx::js::JsNumber;
use uo_docx::model::formatting::DocDefaults;
use uo_docx::read::{ReadOptions, read_document};
use uo_docx::word::{apply_tint_shade, ts_apply_tint_shade};
use uo_opc::Package;

const W: &str = "xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"";

fn package(body: &str, styles: Option<&str>) -> Package {
    let mut parts = vec![("word/document.xml".to_owned(), format!("<w:document {W}><w:body>{body}</w:body></w:document>").into_bytes())];
    if let Some(s) = styles {
        parts.push(("word/styles.xml".to_owned(), format!("<w:styles {W}>{s}</w:styles>").into_bytes()));
    }
    Package::from_parts(parts, &uo_opc::Limits::DEFAULT, &uo_opc::package::OpenOptions::default())
}

fn defaults(styles: Option<&str>, ts_text: bool) -> DocDefaults {
    let d = read_document(&package("<w:p/>", styles), &ReadOptions { ts_text, ..ReadOptions::default() }).unwrap();
    d.formatting.styles.doc_defaults.clone()
}

/// The text of the paragraph `body`.
fn text(body: &str, ts_text: bool) -> String {
    let d = read_document(&package(body, None), &ReadOptions { ts_text, ..ReadOptions::default() }).unwrap();
    d.body.paras.iter().flat_map(|p| p.runs.iter()).map(|r| r.text.to_string_lossy()).collect()
}

#[test]
fn a_text_keeps_its_outer_spaces_only_with_its_own_preserve() {
    let body = "<w:p><w:r xml:space=\"preserve\"><w:t> a b\n </w:t></w:r><w:r><w:t xml:space=\"preserve\"> c </w:t></w:r></w:p>";
    assert_eq!(text(body, false), "a b c ");
    assert_eq!(text(body, true), " a b   c ");
}

#[test]
fn embeddings_and_overrides_are_control_characters() {
    let body = "<w:p><w:bdo w:val=\"rtl\"><w:r><w:t>a</w:t></w:r><w:dir w:val=\"ltr\"><w:r><w:t>b</w:t></w:r></w:dir></w:bdo></w:p>";
    assert_eq!(text(body, false), "\u{202E}a\u{202A}b\u{202C}\u{202C}");
    assert_eq!(text(body, true), "ab");
}

#[test]
fn theme_tint_and_shade_are_integer_hls() {
    // (all 3,356 samples: uo-docx-layout `word_w7c` `tint_shade_samples`)
    assert_eq!(apply_tint_shade("000000", Some("A5"), None), "5A5A5A");
    assert_eq!(ts_apply_tint_shade("000000", Some("A5"), None), "595959");
}

#[test]
fn missing_document_defaults_are_those_of_a_new_document() {
    let sheet = |inner: &str| defaults(Some(inner), false);
    for d in [defaults(None, false), sheet(""), sheet("<w:docDefaults/>")] {
        let r = d.r_pr.expect("run defaults");
        let f = r.r_fonts.as_deref().unwrap();
        assert_eq!((f.ascii.as_deref(), f.ascii_theme.as_deref()), (Some("Aptos"), Some("minorHAnsi")));
        assert_eq!((r.sz, r.kern), (Some(JsNumber::Num(24.0)), Some(JsNumber::Num(2.0))));
        let sp = d.p_pr.expect("paragraph defaults").spacing.unwrap();
        assert_eq!((sp.after, sp.line), (Some(JsNumber::Num(160.0)), Some(JsNumber::Num(278.0))));
    }
    // each of the two by itself
    let d = sheet("<w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val=\"20\"/></w:rPr></w:rPrDefault></w:docDefaults>");
    assert_eq!(d.r_pr.unwrap().sz, Some(JsNumber::Num(20.0)));
    assert!(d.p_pr.unwrap().spacing.is_some());
    // present and empty: nothing
    let d = sheet("<w:docDefaults><w:rPrDefault/><w:pPrDefault/></w:docDefaults>");
    assert!(d.r_pr.is_none() && d.p_pr.is_none());
    let d = defaults(Some(""), true);
    assert!(d.r_pr.is_none() && d.p_pr.is_none());
}

/// What was deleted is in no export: not in a table inside a cell either (the TS showed it there).
#[cfg(feature = "export")]
#[test]
fn deleted_text_of_a_nested_table_is_not_exported() {
    use uo_docx::export::{ExportDoc, HtmlOptions, MarkdownOptions, to_html, to_markdown};
    let p = "<w:p><w:r><w:t>kept</w:t></w:r><w:del w:id=\"1\" w:author=\"A\"><w:r><w:delText>gone</w:delText></w:r></w:del></w:p>";
    let table = |inner: &str| format!("<w:tbl><w:tblGrid><w:gridCol w:w=\"900\"/></w:tblGrid><w:tr><w:tc>{inner}</w:tc></w:tr></w:tbl>");
    let d = read_document(&package(&table(&format!("{}{p}", table(p))), None), &ReadOptions::default()).unwrap();
    let doc = ExportDoc::from_document(&d);
    let strict = to_html(&doc, &HtmlOptions { ts_losses: true, ..HtmlOptions::default() });
    assert_eq!(strict.matches("gone").count(), 1);
    for text in [to_html(&doc, &HtmlOptions::default()), to_markdown(&doc, &MarkdownOptions::default()).unwrap()] {
        assert_eq!((text.matches("kept").count(), text.matches("gone").count()), (2, 0), "{text}");
    }
}
