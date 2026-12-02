//! Gate SEC2, S7 (2026-12-01): the Editing operations that loop over the occurrences of a text take a cancellation
//! flag (the .NET `CancellationToken`), stop within one step of their walks once it is raised, and leave the document
//! exactly as it was (all or nothing: the arena's undo journal, `DocxDocument::all_or_nothing`). Record
//! `uo-docx-d3.md` §9 "S7".
#![cfg(feature = "editing-api")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use uo_docx::api::document::DocxDocument;
use uo_docx::api::row_template::RowTemplate;
use uo_docx::api::text::{self, TextScope};
use uo_docx::api::{Cancel, ErrorKind, custom_inlines, shapes};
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

/// A document whose body is `body` and with a header holding `header` (parsed lazily by the stories walk, so a
/// rollback must also forget it was parsed).
fn docx(body: &str, header: &str) -> Vec<u8> {
    let ns = format!(r#"xmlns:w="{W}" xmlns:r="{R}""#);
    let ct = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>"#;
    let rels = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="{PR}"><Relationship Id="rId1" Type="{R}/officeDocument" Target="word/document.xml"/></Relationships>"#
    );
    let doc_rels = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="{PR}"><Relationship Id="rId7" Type="{R}/header" Target="header1.xml"/></Relationships>"#
    );
    let document = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document {ns}><w:body>{body}<w:sectPr><w:headerReference w:type="default" r:id="rId7"/></w:sectPr></w:body></w:document>"#
    );
    let hdr = format!(r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr {ns}>{header}</w:hdr>"#);
    let mut p = Package::new_empty(&uo_opc::Limits::DEFAULT, &OpenOptions::default());
    for (name, text) in [
        ("[Content_Types].xml", ct.to_owned()),
        ("_rels/.rels", rels),
        ("word/document.xml", document),
        ("word/_rels/document.xml.rels", doc_rels),
        ("word/header1.xml", hdr),
    ] {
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

fn para(text: &str) -> String {
    format!("<w:p><w:r><w:t xml:space=\"preserve\">{text}</w:t></w:r></w:p>")
}

/// What a save writes, part by part (the document's observable state).
fn parts(d: &mut DocxDocument) -> Vec<(String, Vec<u8>)> {
    d.save_parts().unwrap()
}

fn pristine(bytes: &[u8]) -> Vec<(String, Vec<u8>)> {
    parts(&mut DocxDocument::open(bytes).unwrap())
}

/// The latency bound: 100 ms in an optimized build (the gate's figure); the unoptimized test build is ~20x slower
/// per step.
fn bound() -> Duration {
    if cfg!(debug_assertions) { Duration::from_millis(1500) } else { Duration::from_millis(100) }
}

/// Runs `op` with a flag raised by another thread after `after`; returns the result, the time from the raise to the
/// return, and whether the flag was raised while `op` ran.
fn cancel_after<T>(after: Duration, op: impl FnOnce(Cancel) -> T) -> (T, Duration, bool) {
    let flag = Arc::new(AtomicBool::new(false));
    let raised_at = Arc::new(std::sync::Mutex::new(None::<Instant>));
    let done = Arc::new(AtomicBool::new(false));
    let (f2, r2, d2) = (Arc::clone(&flag), Arc::clone(&raised_at), Arc::clone(&done));
    let timer = std::thread::spawn(move || {
        let t0 = Instant::now();
        while t0.elapsed() < after {
            if d2.load(Ordering::Relaxed) {
                return;
            }
            std::thread::sleep(Duration::from_millis(2));
        }
        *r2.lock().unwrap() = Some(Instant::now());
        f2.store(true, Ordering::Relaxed);
    });
    let out = op(Cancel::new(Some(&flag)));
    let end = Instant::now();
    done.store(true, Ordering::Relaxed);
    timer.join().unwrap();
    let raised = *raised_at.lock().unwrap();
    let latency = raised.map_or(Duration::ZERO, |r| end.saturating_duration_since(r));
    (out, latency, raised.is_some())
}

/// A flag raised before the call: nothing runs, the document is untouched and still usable.
#[test]
fn s7_cancel_before_start_changes_nothing() {
    let bytes = docx(&format!("{}{}", para("a #{Nome} b"), para("c #{Nome}")), &para("h #{Nome}"));
    let before = pristine(&bytes);
    let raised = AtomicBool::new(true);
    let c = Cancel::new(Some(&raised));

    let mut d = DocxDocument::open(&bytes).unwrap();
    let e = text::replace_with_cancel(&mut d, MARK, Some("V"), true, false, TextScope::Document, c).unwrap_err();
    assert_eq!(e.kind, ErrorKind::Cancelled);
    assert_eq!(e.code(), 10);
    assert_eq!(e.class(), "OperationCanceledException");
    assert_eq!(parts(&mut d), before);

    let mut d = DocxDocument::open(&bytes).unwrap();
    assert_eq!(shapes::replace_text_with_image_with_cancel(&mut d, MARK, PNG, None, None, c).unwrap_err().kind, ErrorKind::Cancelled);
    assert_eq!(text::replace_parameter_with_cancel(&mut d, "Nome", Some("V"), c).unwrap_err().kind, ErrorKind::Cancelled);
    assert_eq!(text::replace_parameters_with_cancel(&mut d, &[("Nome", Some("V"))], c).unwrap_err().kind, ErrorKind::Cancelled);
    assert_eq!(custom_inlines::replace_text_with_cancel(&mut d, MARK, "t", "{}", "x", c).unwrap_err().kind, ErrorKind::Cancelled);
    assert_eq!(parts(&mut d), before);
    // usable afterwards: the same call without a raised flag does the work
    let idle = AtomicBool::new(false);
    assert_eq!(text::replace_with_cancel(&mut d, MARK, Some("V"), true, false, TextScope::Document, Cancel::new(Some(&idle))).unwrap(), 3);
    assert_eq!(text::replace(&mut d, "V", Some("W"), true, false, TextScope::Document).unwrap(), 3);
}

/// A flag that is never raised gives byte for byte what the call without a flag gives (the journal only records).
#[test]
fn s7_an_idle_flag_gives_the_same_document() {
    let body = format!("{}{}{}", hostile(300, true), hostile(300, false), para("x #{Nome} y  #{Nome}"));
    let bytes = docx(&body, &para("h #{Nome}"));
    let idle = AtomicBool::new(false);
    let c = Cancel::new(Some(&idle));

    let (mut a, mut b) = (DocxDocument::open(&bytes).unwrap(), DocxDocument::open(&bytes).unwrap());
    assert_eq!(
        text::replace(&mut a, MARK, Some("VALOR X"), true, false, TextScope::Document).unwrap(),
        text::replace_with_cancel(&mut b, MARK, Some("VALOR X"), true, false, TextScope::Document, c).unwrap()
    );
    assert_eq!(parts(&mut a), parts(&mut b));

    let (mut a, mut b) = (DocxDocument::open(&bytes).unwrap(), DocxDocument::open(&bytes).unwrap());
    assert_eq!(
        shapes::replace_text_with_image(&mut a, MARK, PNG, Some(10.0), None).unwrap(),
        shapes::replace_text_with_image_with_cancel(&mut b, MARK, PNG, Some(10.0), None, c).unwrap()
    );
    assert_eq!(parts(&mut a), parts(&mut b));

    let (mut a, mut b) = (DocxDocument::open(&bytes).unwrap(), DocxDocument::open(&bytes).unwrap());
    assert_eq!(
        custom_inlines::replace_text(&mut a, MARK, "t", "{\"k\":1}", "x").unwrap(),
        custom_inlines::replace_text_with_cancel(&mut b, MARK, "t", "{\"k\":1}", "x", c).unwrap()
    );
    assert_eq!(parts(&mut a), parts(&mut b));
}

/// The gate's case: 20,000 markers in ONE `w:t` (`Replace` was ~6 s, quadratic; since the linear replace of
/// 2026-12-02 it takes milliseconds, so 20 such paragraphs and an early flag keep the call running when it is raised).
/// A flag raised mid-way stops it within the bound and the document is exactly as before; it stays usable.
#[test]
fn s7_replace_cancelled_mid_way_on_20000_markers_in_one_text() {
    let body: String = (0..20).map(|_| hostile(20_000, false)).collect();
    let bytes = docx(&format!("{body}{}", para("tail TAIL")), &para("h #{Nome}"));
    let before = pristine(&bytes);
    let mut d = DocxDocument::open(&bytes).unwrap();
    let (r, latency, raised) = cancel_after(Duration::from_millis(30), |c| {
        text::replace_with_cancel(&mut d, MARK, Some("VALOR"), true, false, TextScope::Document, c)
    });
    assert!(raised, "the replace ended before the flag was raised: {r:?}");
    assert_eq!(r.unwrap_err().kind, ErrorKind::Cancelled);
    println!("S7 cancel latency: {latency:?}");
    assert!(latency <= bound(), "stopped {latency:?} after the raise (bound {:?})", bound());
    assert_eq!(parts(&mut d), before);
    assert_eq!(text::replace(&mut d, "TAIL", Some("END"), true, true, TextScope::Body).unwrap(), 1);
}

/// One marker per run (the image case was 312 s for 20,000; linear since 2026-12-02, so five such paragraphs and an
/// early flag): cancelled mid-way, no picture, no image part, no relationship are left.
#[test]
fn s7_replace_text_with_image_cancelled_mid_way_leaves_no_part() {
    let body: String = (0..5).map(|_| hostile(20_000, true)).collect();
    let bytes = docx(&body, &para("h #{Nome}"));
    let before = pristine(&bytes);
    let mut d = DocxDocument::open(&bytes).unwrap();
    let (r, latency, raised) =
        cancel_after(Duration::from_millis(30), |c| shapes::replace_text_with_image_with_cancel(&mut d, MARK, PNG, None, None, c));
    assert!(raised, "the replace ended before the flag was raised: {r:?}");
    assert_eq!(r.unwrap_err().kind, ErrorKind::Cancelled);
    println!("S7 cancel latency: {latency:?}");
    assert!(latency <= bound(), "stopped {latency:?} after the raise (bound {:?})", bound());
    assert!(!d.part_names().iter().any(|p| p.starts_with("word/media/")), "{:?}", d.part_names());
    assert_eq!(parts(&mut d), before);
}

/// `ReplaceParameters` is one unit: a cancel during the 2nd parameter undoes the 1st too.
#[test]
fn s7_replace_parameters_cancel_undoes_the_whole_call() {
    let body: String = (0..20).map(|_| hostile(20_000, false)).collect();
    let bytes = docx(&format!("{}{body}", para("#{A}")), "");
    let before = pristine(&bytes);
    let mut d = DocxDocument::open(&bytes).unwrap();
    let (r, _, raised) = cancel_after(Duration::from_millis(30), |c| {
        text::replace_parameters_with_cancel(&mut d, &[("A", Some("done")), ("Nome", Some("VALOR"))], c)
    });
    assert!(raised);
    assert_eq!(r.unwrap_err().kind, ErrorKind::Cancelled);
    assert_eq!(parts(&mut d), before);
}

/// A row template: a cancelled append adds no row and does not count one.
#[test]
fn s7_row_template_append_cancelled_adds_no_row() {
    let row = |t: &str| format!("<w:tr><w:tc><w:p><w:r><w:t>{t}</w:t></w:r></w:p></w:tc></w:tr>");
    let bytes = docx(&format!("<w:tbl>{}{}</w:tbl>", row("head"), row("#{Item} #{Qty}")), "");
    let mut d = DocxDocument::open(&bytes).unwrap();
    let mut t = RowTemplate::take(&mut d, "#{Item}").unwrap().unwrap();
    t.append(&mut d, &[("Item", Some("a")), ("Qty", Some("1"))], true).unwrap();
    let before = parts(&mut d);
    let raised = AtomicBool::new(true);
    let e = t.append_with_cancel(&mut d, &[("Item", Some("b"))], true, Cancel::new(Some(&raised))).unwrap_err();
    assert_eq!(e.kind, ErrorKind::Cancelled);
    assert_eq!(t.appended_rows(), 1);
    assert_eq!(parts(&mut d), before);
    // the template still works
    t.append(&mut d, &[("Item", Some("c"))], true).unwrap();
    assert_eq!(t.appended_rows(), 2);
}

/// A paragraph holding all of the private-use area but one character (the 0.9 placeholder search scanned it 6,399 times
/// per occurrence; the linear replace looks for the free one once per paragraph) still stops within the bound.
#[test]
fn s7_image_cancel_inside_one_occurrence() {
    let pua: String = (0xE001u32..=0xF8FF).filter_map(char::from_u32).collect();
    let runs = format!("<w:r><w:t xml:space=\"preserve\">{MARK} </w:t></w:r>").repeat(100_000);
    let body = format!("<w:p><w:r><w:t>{pua}</w:t></w:r>{runs}</w:p>");
    let bytes = docx(&body, "");
    let before = pristine(&bytes);
    let mut d = DocxDocument::open(&bytes).unwrap();
    let (r, latency, raised) =
        cancel_after(Duration::from_millis(30), |c| shapes::replace_text_with_image_with_cancel(&mut d, MARK, PNG, None, None, c));
    assert!(raised, "{r:?}");
    assert_eq!(r.unwrap_err().kind, ErrorKind::Cancelled);
    println!("S7 cancel latency (inside one occurrence): {latency:?}");
    assert!(latency <= bound(), "stopped {latency:?} after the raise");
    assert_eq!(parts(&mut d), before);
}
