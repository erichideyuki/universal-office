//! Gate SEC2, S7 "Linear + Teto" (2026-12-02): the replace calls rewrite each paragraph once (linear in the paragraph
//! and its occurrences) and give the tree of the 0.9 path; what one call would add to a part is capped by the
//! document's limits, checked before anything changes, and the limits can be changed on an open document. Record
//! `uo-docx-d3.md` §9 "S7 as built — linear replace and the edit cap".
#![cfg(feature = "editing-api")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use uo_docx::api::document::{DocxDocument, DocxLimits};
use uo_docx::api::paragraph_text::{self as pt, ParagraphText};
use uo_docx::api::row_template::RowTemplate;
use uo_docx::api::text::{self, TextScope};
use uo_docx::api::{ApiError, Cancel, ErrorKind, Limit, custom_inlines, custom_tag, ooxml, shapes};
use uo_opc::Package;
use uo_opc::package::{OpenOptions, SaveOptions};

const W: &str = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PR: &str = "http://schemas.openxmlformats.org/package/2006/relationships";
const MARK: &str = "#{Nome}";

/// A 1x1 PNG.
const PNG: &[u8] = &[
    0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1F,
    0x15, 0xC4, 0x89, 0, 0, 0, 0x0A, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0, 1, 0, 0, 5, 0, 1, 0x0D, 0x0A, 0x2D, 0xB4, 0, 0, 0, 0,
    0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
];

/// A document whose body is `body` (no other story).
fn docx(body: &str) -> Vec<u8> {
    let ct = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>"#;
    let rels = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="{PR}"><Relationship Id="rId1" Type="{R}/officeDocument" Target="word/document.xml"/></Relationships>"#
    );
    let document = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="{W}" xmlns:r="{R}"><w:body>{body}<w:sectPr/></w:body></w:document>"#
    );
    let mut p = Package::new_empty(&uo_opc::Limits::DEFAULT, &OpenOptions::default());
    for (name, text) in [("[Content_Types].xml", ct.to_owned()), ("_rels/.rels", rels), ("word/document.xml", document)] {
        p.set_part(name, text.into_bytes());
    }
    p.save(&SaveOptions::default()).unwrap()
}

/// `n` markers in one paragraph: one run each (`per_run`), or all in one `w:t`.
fn hostile(n: usize, per_run: bool) -> String {
    let inner = if per_run {
        format!("<w:r><w:t xml:space=\"preserve\">{MARK} </w:t></w:r>").repeat(n)
    } else {
        format!("<w:r><w:t xml:space=\"preserve\">{}</w:t></w:r>", format!("{MARK} ").repeat(n))
    };
    format!("<w:p>{inner}</w:p>")
}

fn parts(d: &mut DocxDocument) -> Vec<(String, Vec<u8>)> {
    d.save_parts().unwrap()
}

/// xorshift64*: the cases are the same on every run.
struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        self.0.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    fn below(&mut self, n: usize) -> usize {
        usize::try_from(self.next() % u64::try_from(n).unwrap()).unwrap()
    }
    fn pick<'a>(&mut self, v: &[&'a str]) -> &'a str {
        v[self.below(v.len())]
    }
}

/// Text pieces that make occurrences split over runs, spaces at the edges and doubled, tabs, line breaks and CR
/// inside a `w:t`, escapes, private-use characters, surrogate pairs.
const PIECES: &[&str] = &[
    "#", "{", "}", "N", "#{N}", "a", "A", " ", "  ", "x", "&#9;", "&#10;", "&#13;", "&amp;", "&lt;", "\u{F8FF}", "é", "😀", "aa", "#{N} ",
];
const NEEDLES: &[&str] = &["#{N}", "a", "aa", " ", "x a", "N}", "A", "#", "  ", "😀", "é", "{N", "#{N} "];
const REPLACEMENTS: &[&str] =
    &["", "V", " V ", "  ", "b\nc", "T\tx", "1\r\n2", "&<>", "\u{1}z", "aa", "a", "\u{B}v", " ", "\u{F8FE}", "x  "];
const FALLBACKS: &[&str] = &["x", "", "F\u{7}b", "\u{F8FF}y", "a b", "#{N}"];

fn gen_text(rng: &mut Rng) -> String {
    (0..1 + rng.below(10)).map(|_| rng.pick(PIECES)).collect()
}

fn gen_run(rng: &mut Rng) -> String {
    let mut r = String::from(if rng.below(4) == 0 { "<w:r w:rsidR=\"00A1\">" } else { "<w:r>" });
    if rng.below(2) == 0 {
        r += "<w:rPr><w:b/></w:rPr>";
    }
    for _ in 0..rng.below(4) {
        match rng.below(12) {
            0 => r += "<w:tab/>",
            1 => r += "<w:br/>",
            2 => r += "<w:t/>",
            3 => r += "<!--c-->",
            4 => r += "<w:t><![CDATA[a]]>#{N}</w:t>",
            _ => {
                let sp = if rng.below(2) == 0 { " xml:space=\"preserve\"" } else { "" };
                r += &format!("<w:t{sp}>{}</w:t>", gen_text(rng));
            }
        }
    }
    if rng.below(10) == 0 {
        r += "<w:rPr><w:i/></w:rPr>";
    }
    r + "</w:r>"
}

fn gen_para(rng: &mut Rng) -> String {
    let mut s = String::from("<w:p>");
    if rng.below(3) == 0 {
        s += "<w:pPr><w:jc w:val=\"left\"/></w:pPr>";
    }
    for _ in 0..1 + rng.below(7) {
        let run = gen_run(rng);
        match rng.below(8) {
            0 => s += &format!("<w:hyperlink w:history=\"1\">{run}{}</w:hyperlink>", gen_run(rng)),
            1 => s += &format!("<w:sdt><w:sdtContent>{run}</w:sdtContent></w:sdt>"),
            _ => s += &run,
        }
    }
    s + "</w:p>"
}

/// The 0.9 text replace on the body: each paragraph's occurrences one by one from the right.
fn replace_09(d: &mut DocxDocument, find: &str, repl: &str, cs: bool, ww: bool) -> Result<usize, ApiError> {
    let root = d.main_root()?;
    let mut count = 0;
    for p in pt::paragraphs(d.dom(), root) {
        let text = ParagraphText::build(d.dom(), p);
        let matches = text.find(find, cs, ww);
        for &(s, l) in matches.iter().rev() {
            text.replace(d.dom_mut(), s, l, repl)?;
        }
        count += matches.len();
    }
    Ok(count)
}

/// The 0.9 `DocxCustomInlines.ReplaceText` on the body.
fn inlines_09(d: &mut DocxDocument, marker: &str, fallback: &str) -> Result<usize, ApiError> {
    let tag = custom_tag::format("t", "{}")?;
    let fallback = ooxml::remove_invalid_chars(fallback);
    let root = d.main_root()?;
    let mut count = 0;
    for p in pt::paragraphs(d.dom(), root) {
        let matches = ParagraphText::build(d.dom(), p).find(marker, true, false);
        for &(s, l) in matches.iter().rev() {
            let dom = d.dom_mut();
            ParagraphText::build(dom, p).replace_with_element(dom, s, l, |x, rpr| custom_inlines::create(x, &tag, &fallback, rpr))?;
            count += 1;
        }
    }
    Ok(count)
}

/// The saved `word/document.xml`, as text (readable in a failure message).
fn body_xml(d: &mut DocxDocument) -> String {
    String::from_utf8_lossy(&parts(d).into_iter().find(|(n, _)| n == "word/document.xml").map(|(_, b)| b).unwrap_or_default()).into_owned()
}

fn outcome(r: Result<usize, ApiError>) -> Result<usize, ErrorKind> {
    r.map_err(|e| e.kind)
}

/// The linear replace gives the 0.9 tree, byte for byte, on random paragraphs (occurrences split over runs,
/// hyperlinks and content controls, several in one `w:t`, spaces that ask for `xml:space`, tabs and line breaks in
/// the text and in the replacement, invalid characters, private-use characters) — failures included: where the 0.9
/// path fails (a `w:t` replaced by run content and then used again: "The parent is missing"), the call fails the
/// same way and leaves the same partial document.
#[test]
fn s7_linear_replace_equals_the_09_path() {
    // `UO_S7_SEED` / `UO_S7_SCALE` run other or more cases (a longer sweep by hand)
    let seed = std::env::var("UO_S7_SEED").ok().and_then(|v| v.parse::<u64>().ok()).unwrap_or(0x5EED_0000_0007);
    let scale = std::env::var("UO_S7_SCALE").ok().and_then(|v| v.parse::<usize>().ok()).unwrap_or(1);
    let mut rng = Rng(seed | 1);
    let (mut same, mut failed) = (0, 0);
    for case in 0..4000 * scale {
        let body: String = (0..1 + rng.below(3)).map(|_| gen_para(&mut rng)).collect();
        let bytes = docx(&body);
        let (find, repl) = (rng.pick(NEEDLES), rng.pick(REPLACEMENTS));
        let (cs, ww) = (rng.below(2) == 0, rng.below(2) == 0);
        let mut old = DocxDocument::open(&bytes).unwrap();
        let mut new = DocxDocument::open(&bytes).unwrap();
        let a = outcome(replace_09(&mut old, find, repl, cs, ww));
        let b = outcome(text::replace(&mut new, find, Some(repl), cs, ww, TextScope::Body));
        assert_eq!(a, b, "case {case}: find {find:?} by {repl:?} (cs {cs}, ww {ww}) in {body}");
        assert_eq!(body_xml(&mut old), body_xml(&mut new), "case {case}: find {find:?} by {repl:?} (cs {cs}, ww {ww}) in {body}");
        assert_eq!(parts(&mut old), parts(&mut new), "case {case}: find {find:?} by {repl:?} (cs {cs}, ww {ww}) in {body}");
        if a.is_err() {
            failed += 1;
        }
        same += 1;
    }
    println!("text: {same} cases equal, {failed} of them failing as in 0.9");
    assert!(failed > 0, "the generator never reached a 0.9 failure");

    let (mut same, mut failed) = (0, 0);
    for case in 0..3000 * scale {
        let body: String = (0..1 + rng.below(3)).map(|_| gen_para(&mut rng)).collect();
        let bytes = docx(&body);
        let (marker, fallback) = (rng.pick(NEEDLES), rng.pick(FALLBACKS));
        let mut old = DocxDocument::open(&bytes).unwrap();
        let mut new = DocxDocument::open(&bytes).unwrap();
        let a = outcome(inlines_09(&mut old, marker, fallback));
        let b = outcome(custom_inlines::replace_text(&mut new, marker, "t", "{}", fallback));
        assert_eq!(a, b, "case {case}: marker {marker:?} fallback {fallback:?} in {body}");
        assert_eq!(body_xml(&mut old), body_xml(&mut new), "case {case}: marker {marker:?} fallback {fallback:?} in {body}");
        assert_eq!(parts(&mut old), parts(&mut new), "case {case}: marker {marker:?} fallback {fallback:?} in {body}");
        if a.is_err() {
            failed += 1;
        }
        same += 1;
    }
    println!("elements: {same} cases equal, {failed} of them failing as in 0.9");
}

/// The bound of the gate's worst shape: 80,000 markers in ONE `w:t` (the 0.9 path: 105 s for `Replace` and over
/// 36 GB of arena, killed). Linear: well under the bound, and the arena holds the result, not one copy of the text per
/// occurrence.
#[test]
fn s7_linear_80000_markers_in_one_text() {
    let bytes = docx(&hostile(80_000, false));
    let mut d = DocxDocument::open(&bytes).unwrap();
    let before = d.dom_bytes();
    let t0 = Instant::now();
    assert_eq!(text::replace(&mut d, MARK, Some("VALOR"), true, false, TextScope::Document).unwrap(), 80_000);
    let took = t0.elapsed();
    let grew = d.dom_bytes().saturating_sub(before);
    println!("80,000 markers in one w:t: {took:?}, arena +{grew} bytes");
    let bound = if cfg!(debug_assertions) { Duration::from_secs(20) } else { Duration::from_secs(2) };
    assert!(took < bound, "{took:?}");
    // the result text is 80,000 × "VALOR " (480 KB); the 0.9 path kept a copy of the text per occurrence (GBs)
    assert!(grew < 32 << 20, "the arena grew by {grew} bytes");
    let xml = String::from_utf8(parts(&mut d).into_iter().find(|(n, _)| n == "word/document.xml").unwrap().1).unwrap();
    assert!(xml.contains(&"VALOR ".repeat(80_000)));
}

/// The same for pictures, one marker per run (the 0.9 path: 6.6 min for 20,000) and all in one `w:t`.
#[test]
fn s7_linear_images() {
    for per_run in [true, false] {
        let bytes = docx(&hostile(20_000, per_run));
        let mut d = DocxDocument::open(&bytes).unwrap();
        let t0 = Instant::now();
        assert_eq!(shapes::replace_text_with_image(&mut d, MARK, PNG, None, None).unwrap(), 20_000);
        let took = t0.elapsed();
        println!("20,000 pictures (per run {per_run}): {took:?}");
        let bound = if cfg!(debug_assertions) { Duration::from_secs(30) } else { Duration::from_secs(3) };
        assert!(took < bound, "{took:?}");
        let xml = String::from_utf8(parts(&mut d).into_iter().find(|(n, _)| n == "word/document.xml").unwrap().1).unwrap();
        assert_eq!(xml.matches("<w:drawing>").count(), 20_000);
        assert!(!xml.contains(MARK));
    }
}

/// The edit cap: a call that would add more to a part than the limits allow fails with `LimitExceeded` (`edit`,
/// the part named) before changing anything; a raised limit lets the same call pass. The limits come from the open
/// options or `set_limits` on the open document.
#[test]
fn s7_edit_cap_refuses_before_changing_and_is_configurable() {
    let bytes = docx(&hostile(2_000, false));
    let small = DocxLimits { max_part_bytes: 1 << 20, ..DocxLimits::default() };
    // 2,000 × 1 KB = 2 MB > 1 MiB
    let kb = "k".repeat(1024);
    let mut d = DocxDocument::open_with(&bytes, small).unwrap();
    let before = parts(&mut d);
    let e = text::replace(&mut d, MARK, Some(&kb), true, false, TextScope::Document).unwrap_err();
    match &e.kind {
        ErrorKind::LimitExceeded { limit, max, part, edit } => {
            assert_eq!((*limit, *max, part.as_deref(), *edit), (Limit::PartBytes, 1 << 20, Some("word/document.xml"), true));
        }
        other => panic!("{other:?}"),
    }
    assert_eq!(e.class(), "OfficeLimitExceededException:PartBytes");
    assert_eq!(parts(&mut d), before, "a refused call changes nothing");
    // the same with a token: refused, unchanged, and usable afterwards
    let idle = AtomicBool::new(false);
    let e = text::replace_with_cancel(&mut d, MARK, Some(&kb), true, false, TextScope::Document, Cancel::new(Some(&idle))).unwrap_err();
    assert!(matches!(e.kind, ErrorKind::LimitExceeded { edit: true, .. }));
    assert_eq!(parts(&mut d), before);
    // raised on the open document: the same call passes
    d.set_limits(DocxLimits { max_part_bytes: 8 << 20, ..d.limits() });
    assert_eq!(text::replace(&mut d, MARK, Some(&kb), true, false, TextScope::Document).unwrap(), 2_000);

    // pictures count elements: 2,000 pictures are ~50,000 elements
    let mut d = DocxDocument::open_with(&bytes, DocxLimits { max_xml_elements: 20_000, ..DocxLimits::default() }).unwrap();
    let before = parts(&mut d);
    let e = shapes::replace_text_with_image(&mut d, MARK, PNG, None, None).unwrap_err();
    assert!(matches!(e.kind, ErrorKind::LimitExceeded { limit: Limit::XmlElements, max: 20_000, edit: true, .. }), "{e:?}");
    assert_eq!(parts(&mut d), before);
    assert!(!d.part_names().iter().any(|p| p.starts_with("word/media/")));
    d.set_limits(DocxLimits::default());
    assert_eq!(shapes::replace_text_with_image(&mut d, MARK, PNG, None, None).unwrap(), 2_000);

    // what one picture is counted as (the record's figure): the run of `inline_drawing` plus the tail run and its `w:t`
    let one = docx(&hostile(1, true));
    let mut d = DocxDocument::open(&one).unwrap();
    d.set_limits(DocxLimits { max_xml_elements: 1, max_part_bytes: 1, ..DocxLimits::default() });
    let e = shapes::replace_text_with_image(&mut d, MARK, PNG, None, None).unwrap_err();
    println!("one picture: {}", e.message);
    assert!(matches!(e.kind, ErrorKind::LimitExceeded { limit: Limit::PartBytes, .. }));
    let mut d = DocxDocument::open(&one).unwrap();
    d.set_limits(DocxLimits { max_xml_elements: 1, ..DocxLimits::default() });
    let e = shapes::replace_text_with_image(&mut d, MARK, PNG, None, None).unwrap_err();
    println!("one picture: {}", e.message);
    assert!(e.message.ends_with("it would add 26"), "{}", e.message);

    // inlines and parameters: the same cap
    let mut d = DocxDocument::open(&bytes).unwrap();
    d.set_limits(DocxLimits { max_part_bytes: 100_000, ..DocxLimits::default() });
    let before = parts(&mut d);
    assert!(matches!(
        custom_inlines::replace_text(&mut d, MARK, "t", "{}", "x").unwrap_err().kind,
        ErrorKind::LimitExceeded { limit: Limit::PartBytes, edit: true, .. }
    ));
    assert!(matches!(
        text::replace_parameters(&mut d, &[("Other", Some("y")), ("Nome", Some(&kb))]).unwrap_err().kind,
        ErrorKind::LimitExceeded { limit: Limit::PartBytes, edit: true, .. }
    ));
    assert_eq!(parts(&mut d), before, "ReplaceParameters checks every parameter before the first changes");

    // the row template: the row plus its values
    let row = |t: &str| format!("<w:tr><w:tc><w:p><w:r><w:t>{t}</w:t></w:r></w:p></w:tc></w:tr>");
    let bytes = docx(&format!("<w:tbl>{}{}</w:tbl>", row("head"), row(&"#{Item} ".repeat(500))));
    let mut d = DocxDocument::open(&bytes).unwrap();
    let mut t = RowTemplate::take(&mut d, "#{Item}").unwrap().unwrap();
    d.set_limits(DocxLimits { max_part_bytes: 64 << 10, ..DocxLimits::default() });
    let before = parts(&mut d);
    assert!(matches!(t.append(&mut d, &[("Item", Some(&kb))], true).unwrap_err().kind, ErrorKind::LimitExceeded { edit: true, .. }));
    assert_eq!(t.appended_rows(), 0);
    assert_eq!(parts(&mut d), before);
    d.set_limits(DocxLimits::default());
    t.append(&mut d, &[("Item", Some(&kb))], true).unwrap();

    // the defaults: the gate's hostile templates pass (the cap is for what a whole part may hold at open)
    let mut d = DocxDocument::open(&docx(&hostile(20_000, true))).unwrap();
    assert_eq!(shapes::replace_text_with_image(&mut d, MARK, PNG, None, None).unwrap(), 20_000);
    // and one million markers replaced by 1 KB (1 GB) are refused at once
    let mut d = DocxDocument::open(&docx(&hostile(300_000, false))).unwrap();
    let t0 = Instant::now();
    let e = text::replace(&mut d, MARK, Some(&kb), true, false, TextScope::Document).unwrap_err();
    assert!(matches!(e.kind, ErrorKind::LimitExceeded { limit: Limit::PartBytes, max, edit: true, .. } if max == 256 << 20), "{e:?}");
    println!("300,000 × 1 KB refused in {:?}", t0.elapsed());
}

/// The cancellation is still prompt (now on inputs big enough to be running when the flag is raised).
#[test]
fn s7_linear_cancel_is_prompt_and_leaves_the_document() {
    let body: String = (0..20).map(|_| hostile(20_000, false)).collect();
    let bytes = docx(&body);
    let before = parts(&mut DocxDocument::open(&bytes).unwrap());
    let mut d = DocxDocument::open(&bytes).unwrap();
    let flag = AtomicBool::new(false);
    let (r, latency) = std::thread::scope(|s| {
        let raised = s.spawn(|| {
            std::thread::sleep(Duration::from_millis(30));
            flag.store(true, Ordering::Relaxed);
            Instant::now()
        });
        let r = text::replace_with_cancel(&mut d, MARK, Some("VALOR"), true, false, TextScope::Document, Cancel::new(Some(&flag)));
        let end = Instant::now();
        (r, end.saturating_duration_since(raised.join().unwrap()))
    });
    assert_eq!(r.unwrap_err().kind, ErrorKind::Cancelled);
    println!("cancel latency on 400,000 markers: {latency:?}");
    let bound = if cfg!(debug_assertions) { Duration::from_millis(1500) } else { Duration::from_millis(100) };
    assert!(latency <= bound, "{latency:?}");
    assert_eq!(parts(&mut d), before);
}
