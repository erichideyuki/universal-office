//! The Write exporters module (src/docx_export.rs) called natively — the same functions `uo-docx-export.wasm` exports — over a
//! fixed selection of the Word-oracle corpus and the docx-core fixtures with the open fonts: the PDF digests are the committed
//! `tests/parity/docx-export-pdf.tsv`, which `tests/docx_export.test.mjs` replays through the module (**the wasm PDF = the native
//! PDF**). Also: the HTML/Markdown of a handle equal `uo_docx::export` over the reader's model, refusals, the missing families.
//!
//!   cargo test -p uo-wasm --features docx-export --test docx_export_native -- --nocapture
//!   UO_BLESS=1 cargo test -p uo-wasm --features docx-export --test docx_export_native     (rewrites the .tsv)
#![cfg(feature = "docx-export")]
#![allow(clippy::unwrap_used, clippy::panic, clippy::expect_used, clippy::indexing_slicing)]

use std::path::{Path, PathBuf};

use uo_wasm::docx_export::{
    self, EXPORT_HTML, EXPORT_MARKDOWN, EXPORT_PDF, FONT_BOLD, FONT_ITALIC, OPEN_TRUSTED, RUN_FRAGMENT, RUN_OMIT_IMAGES, UoDocxExport,
};

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

/// The open fonts in the order of `tests/docx_export.test.mjs` (`OPEN_FONTS`).
const OPEN_FONTS: [(&str, &str, &str); 5] = [
    ("Liberation Sans", "site/assets/fonts", "liberationsans"),
    ("Liberation Serif", "shared/fonts/files", "liberationserif"),
    ("Liberation Mono", "shared/fonts/files", "liberationmono"),
    ("Carlito", "shared/fonts/files", "carlito"),
    ("Caladea", "shared/fonts/files", "caladea"),
];
const FACES: [(&str, u32); 4] = [("regular", 0), ("bold", FONT_BOLD), ("italic", FONT_ITALIC), ("bolditalic", FONT_BOLD | FONT_ITALIC)];

fn with_fonts(h: &mut UoDocxExport) {
    for (family, dir, stem) in OPEN_FONTS {
        for (name, flags) in FACES {
            let bytes = std::fs::read(repo().join(dir).join(format!("{stem}-{name}.ttf"))).unwrap();
            assert_eq!(h.add_font(bytes, flags, family), 0, "{family} {name}");
        }
    }
}

fn docx_files(dir: &Path, out: &mut Vec<PathBuf>) {
    let mut entries: Vec<PathBuf> = std::fs::read_dir(dir).unwrap().map(|e| e.unwrap().path()).collect();
    entries.sort();
    for p in entries {
        if p.is_dir() {
            docx_files(&p, out);
        } else if p.extension().is_some_and(|e| e == "docx") {
            out.push(p);
        }
    }
}

/// Every 60th document of the Word-oracle corpus in path order, and the docx-core fixtures' `.docx`.
fn selection() -> Vec<(String, PathBuf)> {
    let root = repo();
    let mut oracle = Vec::new();
    docx_files(&root.join(uo_testkit::fixtures::WORD_LAYOUT_ORACLE), &mut oracle);
    let mut fixtures = Vec::new();
    docx_files(&root.join(uo_testkit::fixtures::DOCX), &mut fixtures);
    oracle.into_iter().step_by(60).chain(fixtures).map(|f| (uo_testkit::fixtures::key(&root, &f), f)).collect()
}

fn pdf_digest(bytes: Vec<u8>) -> String {
    let mut h = match docx_export::open(bytes, OPEN_TRUSTED) {
        Ok(h) => h,
        Err((status, _)) => return format!("err:{status}"),
    };
    with_fonts(&mut h);
    match h.run(EXPORT_PDF, 0, None, 0.0, 0) {
        Ok(pdf) => format!("{}:{}", pdf.len(), uo_testkit::Digest::of(&pdf).hex()),
        Err((status, _)) => format!("err:{status}"),
    }
}

#[test]
fn pdf_digests_of_the_module_cases() {
    let file = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/parity/docx-export-pdf.tsv");
    let mut text = String::from(
        "# key\tlen:sha256 of the PDF (uo-wasm tests/docx_export_native.rs, the open fonts, trusted, now 0 UTC; UO_BLESS=1 rewrites)\n",
    );
    let mut errors = 0;
    for (key, path) in selection() {
        let d = pdf_digest(std::fs::read(&path).unwrap());
        if d.starts_with("err:") {
            errors += 1;
        }
        text.push_str(&format!("{key}\t{d}\n"));
    }
    println!("{} cases, {errors} refused", text.lines().count() - 1);
    if std::env::var_os("UO_BLESS").is_some() {
        std::fs::write(&file, &text).unwrap();
        return;
    }
    let want = std::fs::read_to_string(&file).unwrap().replace("\r\n", "\n");
    assert!(
        want == text,
        "the native PDFs changed (UO_BLESS=1 cargo test -p uo-wasm --features docx-export --test docx_export_native rewrites {})",
        file.display()
    );
}

#[test]
fn html_and_markdown_are_the_exporters_over_the_reader() {
    let path = repo().join("converter/packages/converter/test/fixtures/synthetic.docx");
    let bytes = std::fs::read(&path).unwrap();
    let mut h = docx_export::open(bytes.clone(), 0).unwrap();
    let pkg = uo_opc::Package::open(&bytes, &uo_opc::Limits::DEFAULT, &uo_opc::package::OpenOptions::default()).unwrap();
    let doc = uo_docx::read::read_document(&pkg, &uo_docx::read::ReadOptions::default()).unwrap();
    let ed = uo_docx::export::ExportDoc::from_document(&doc);
    let html = uo_docx::export::to_html(&ed, &uo_docx::export::HtmlOptions::default());
    assert_eq!(String::from_utf8(h.run(EXPORT_HTML, 0, None, 0.0, 0).unwrap()).unwrap(), html);
    let frag = uo_docx::export::to_html(
        &ed,
        &uo_docx::export::HtmlOptions {
            full_document: Some(false),
            title: None,
            images: Some(uo_docx::export::ImagesMode::Omit),
            ts_losses: false,
        },
    );
    assert_eq!(String::from_utf8(h.run(EXPORT_HTML, RUN_FRAGMENT | RUN_OMIT_IMAGES, None, 0.0, 0).unwrap()).unwrap(), frag);
    let md =
        uo_docx::export::to_markdown(&ed, &uo_docx::export::MarkdownOptions { title: Some("T"), images: None, ts_losses: false }).unwrap();
    assert_eq!(String::from_utf8(h.run(EXPORT_MARKDOWN, docx_export::RUN_TITLE, Some("T"), 0.0, 0).unwrap()).unwrap(), md);
}

#[test]
fn refusals_and_missing_families() {
    assert_eq!(docx_export::open(Vec::new(), 0).err().map(|e| e.0), Some(3));
    assert_eq!(docx_export::open(b"PK\x03\x04junk".to_vec(), 0).err().map(|e| e.0), Some(3));
    let path = repo().join("converter/packages/converter/test/fixtures/synthetic.docx");
    let mut h = docx_export::open(std::fs::read(&path).unwrap(), 0).unwrap();
    assert_eq!(h.run(9, 0, None, 0.0, 0).err().map(|e| e.0), Some(5));
    assert_eq!(h.run(EXPORT_PDF, 0, None, f64::NAN, 0).err().map(|e| e.0), Some(5));
    assert_eq!(h.run(EXPORT_PDF, 0, None, 0.0, 0).err().map(|e| e.0), Some(13));
    assert!(h.missing().iter().any(|m| m == "Liberation Sans"), "{:?}", h.missing());
    assert_eq!(h.add_font(b"not a font".to_vec(), 0, ""), 5);
    assert_eq!(h.add_hyphenation(b"not patterns"), 5);
    with_fonts(&mut h);
    assert!(h.run(EXPORT_PDF, 0, None, 0.0, 0).is_ok());
    assert!(!h.missing().iter().any(|m| m == "Liberation Sans" || m == "Carlito"), "{:?}", h.missing());
    h.clear_fonts();
    assert_eq!(h.run(EXPORT_PDF, 0, None, 0.0, 0).err().map(|e| e.0), Some(13));
}

/// Gate W5: the PDF page by page (`pdf_begin` / `pdf_step` / `pdf_finish`) is the file of `run`; a step without a PDF in
/// progress, a finish with pages left and a cancelled PDF are refused with 5, and the handle exports again afterwards.
#[test]
fn the_pdf_page_by_page_is_the_run() {
    let path = repo().join("converter/packages/converter/test/fixtures/synthetic.docx");
    let mut h = docx_export::open(std::fs::read(&path).unwrap(), OPEN_TRUSTED).unwrap();
    with_fonts(&mut h);
    let whole = h.run(EXPORT_PDF, 0, None, 0.0, 0).unwrap();
    assert_eq!(h.pdf_step().err().map(|e| e.0), Some(5));
    let pages = h.pdf_begin(0, 0.0, 0).unwrap();
    assert!(pages >= 1);
    let done: Vec<usize> = (0..pages).map(|_| h.pdf_step().unwrap()).collect();
    assert_eq!(done, (1..=pages).collect::<Vec<_>>());
    assert_eq!(h.pdf_finish().unwrap(), whole);
    assert_eq!(h.pdf_finish().err().map(|e| e.0), Some(5));
    h.pdf_begin(0, 0.0, 0).unwrap();
    h.pdf_cancel();
    assert_eq!(h.pdf_step().err().map(|e| e.0), Some(5));
    if pages > 1 {
        h.pdf_begin(0, 0.0, 0).unwrap();
        h.pdf_step().unwrap();
        assert!(h.pdf_finish().is_err(), "pages left");
    }
    assert_eq!(h.run(EXPORT_PDF, 0, None, 0.0, 0).unwrap(), whole);
}
