//! Gate SEC2 round 2: the browser modules report the parts whose damaged text (invalid UTF-8) they read with U+FFFD, so the
//! components can show the recovery notice — the Write viewer (`uo_write_replaced_text`), the Slides deck
//! (`uo_slides_replaced_text`) and the Sheet editor (`uo_sheet_edit_replaced_text`); a sound file reports none.
//!   cargo test -p uo-wasm --features write,slides,sheet-edit --test recovered_native

#![cfg(all(feature = "write", feature = "slides", feature = "sheet-edit", not(target_arch = "wasm32")))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::indexing_slicing)]

use std::path::PathBuf;

use uo_wasm::render::{UoBuf, uo_buf_free, uo_buf_len, uo_buf_ptr, uo_buf_status};
use uo_wasm::sheet_edit::{uo_sheet_edit_free, uo_sheet_edit_open, uo_sheet_edit_replaced_text};
use uo_wasm::slides::{uo_slides_deck_free, uo_slides_open, uo_slides_replaced_text};
use uo_wasm::uo_alloc_bytes;
use uo_wasm::write::{uo_write_document_free, uo_write_open, uo_write_replaced_text};

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn put(b: &[u8]) -> (*mut u8, usize) {
    let p = uo_alloc_bytes(b.len());
    // SAFETY: `p` has room for `b.len()` bytes.
    unsafe { std::ptr::copy_nonoverlapping(b.as_ptr(), p, b.len()) };
    (p, b.len())
}

fn take_text(b: *mut UoBuf) -> String {
    // SAFETY: `b` is a live result from this module, released here.
    unsafe {
        assert_eq!(uo_buf_status(b), 0);
        let len = uo_buf_len(b);
        let data = if len == 0 { Vec::new() } else { std::slice::from_raw_parts(uo_buf_ptr(b), len).to_vec() };
        uo_buf_free(b);
        String::from_utf8(data).unwrap()
    }
}

/// The package with a comment holding the byte 0xE9 (invalid UTF-8) before the last end tag of `part`.
fn damage(bytes: &[u8], part: &str) -> Vec<u8> {
    let pkg = uo_opc::Package::open(bytes, &uo_opc::Limits::DEFAULT, &uo_opc::package::OpenOptions::default()).unwrap();
    let mut parts: Vec<(String, Vec<u8>)> = pkg.part_names().map(|n| (n.to_owned(), pkg.part(n).unwrap().unwrap().to_vec())).collect();
    let target = parts.iter_mut().find(|(n, _)| n == part).expect("the part");
    let at = target.1.windows(2).rposition(|w| w == b"</").unwrap();
    target.1.splice(at..at, b"<!--\xE9-->".iter().copied());
    uo_opc::zip::write(parts.iter().map(|(n, b)| (n.as_str(), b.as_slice())), uo_opc::zip::WriteOptions::default()).unwrap()
}

fn write_parts(docx: &[u8]) -> String {
    let (p, n) = put(docx);
    // SAFETY: a buffer of uo_alloc_bytes, consumed; the handle is released once.
    unsafe {
        let d = uo_write_open(p, n);
        assert!(!d.is_null());
        let parts = take_text(uo_write_replaced_text(d));
        uo_write_document_free(d);
        parts
    }
}

fn slides_parts(pptx: &[u8]) -> String {
    let (p, n) = put(pptx);
    // SAFETY: a buffer of uo_alloc_bytes, consumed; the handle is released once.
    unsafe {
        let d = uo_slides_open(p, n);
        assert!(!d.is_null());
        let parts = take_text(uo_slides_replaced_text(d));
        uo_slides_deck_free(d);
        parts
    }
}

fn sheet_parts(xlsx: &[u8]) -> String {
    let (p, n) = put(xlsx);
    let (lp, ln) = put(b"pt-BR");
    // SAFETY: buffers of uo_alloc_bytes, consumed; the handle is released once.
    unsafe {
        let h = uo_sheet_edit_open(p, n, lp, ln, 2025.0, 1.0, 15.0, 43_200.0, 45_672.5, 1, 0, 0, 0);
        assert!(!h.is_null());
        let parts = take_text(uo_sheet_edit_replaced_text(h));
        uo_sheet_edit_free(h);
        parts
    }
}

#[test]
fn the_three_modules_report_the_recovered_parts() {
    let docx = std::fs::read(repo().join("core/tests/fixtures/docx/doc/estilos.word.docx")).unwrap();
    assert_eq!(write_parts(&docx), "");
    assert_eq!(write_parts(&damage(&docx, "word/document.xml")), "word/document.xml");

    let pptx = std::fs::read(repo().join("core/crates/uo-pptx/tests/captures/decks/b1a/0104.pptx")).unwrap();
    assert_eq!(slides_parts(&pptx), "");
    assert_eq!(slides_parts(&damage(&pptx, "ppt/slideMasters/slideMaster1.xml")), "ppt/slideMasters/slideMaster1.xml");

    let xlsx = std::fs::read(repo().join("core/crates/uo-xlsx/tests/captures/workbooks/x1/x1-0000.xlsx")).unwrap();
    assert_eq!(sheet_parts(&xlsx), "");
    assert_eq!(sheet_parts(&damage(&xlsx, "xl/worksheets/sheet1.xml")), "xl/worksheets/sheet1.xml");
    assert_eq!(sheet_parts(&damage(&xlsx, "xl/sharedStrings.xml")), "xl/sharedStrings.xml");
}
