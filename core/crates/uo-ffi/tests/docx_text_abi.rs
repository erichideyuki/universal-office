//! The Word conversions of the C ABI besides the PDF (`uo_doc_is_word_binary`, `uo_doc_to_docx`, `uo_docx_to_text`; record
//! uo-bindings.md ".NET on the Rust facades (as built)"): the ABI equals the library called directly (`uo_docx::doc`,
//! `uo_ffi::docx_text::docx_to_text`) over the committed Word fixtures (`core/tests/fixtures/docx/doc`: eleven `.doc` and the
//! `.docx` Word saved from each), the digests pinned in `tests/parity/docx-text-native.tsv` (the .NET facade's tests read the
//! same file), refusals, and M1 (a call leaves nothing once its buffer is freed, ok or refused). `UO_BLESS=1` rewrites the file.

#![cfg(not(target_arch = "wasm32"))] // native only, as the crate
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)] // test harness

use std::path::PathBuf;

use uo_alloc::assert_no_leak_global;
use uo_ffi::docx_text::{
    DOC_NO_DOC_PROPS, DOCX_TEXT_FRAGMENT, DOCX_TEXT_OMIT_IMAGES, DOCX_TEXT_TRUSTED, UoDocJob, UoDocxTextJob, docx_to_text,
    uo_doc_is_word_binary, uo_doc_to_docx, uo_docx_to_text,
};
use uo_ffi::pipeline::{UoErrorInfo, code, uo_last_error, uo_last_error_clear};
use uo_ffi::{UoBuf, uo_buf_free, uo_buf_len, uo_buf_ptr};

static SERIAL: std::sync::Mutex<()> = std::sync::Mutex::new(());

const FIXTURES: &str = "core/tests/fixtures/docx/doc";

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn take(status: i32, out: *mut UoBuf) -> Result<Vec<u8>, i32> {
    if status != code::OK {
        assert!(out.is_null());
        let mut info = UoErrorInfo::default();
        // SAFETY: `info` is writable.
        assert_eq!(unsafe { uo_last_error(&raw mut info) }, status);
        assert!(info.message_len > 0, "status {status} without a message");
        uo_last_error_clear();
        return Err(status);
    }
    // SAFETY: a live buffer, released once.
    unsafe {
        let v = std::slice::from_raw_parts(uo_buf_ptr(out), uo_buf_len(out)).to_vec();
        uo_buf_free(out);
        Ok(v)
    }
}

fn is_doc(data: &[u8]) -> bool {
    let mut v = 7u32;
    // SAFETY: readable data, writable output.
    assert_eq!(unsafe { uo_doc_is_word_binary(data.as_ptr(), data.len(), &raw mut v) }, code::OK);
    assert!(v <= 1);
    v == 1
}

fn doc_to_docx(data: &[u8], flags: u32) -> Result<Vec<u8>, i32> {
    let j = UoDocJob { size: u32::try_from(size_of::<UoDocJob>()).unwrap(), flags };
    let mut out: *mut UoBuf = std::ptr::null_mut();
    // SAFETY: readable data, a valid job, writable output.
    let s = unsafe { uo_doc_to_docx(data.as_ptr(), data.len(), &raw const j, &raw mut out) };
    take(s, out)
}

fn to_text(data: &[u8], format: u32, flags: u32, title: &str) -> Result<Vec<u8>, i32> {
    let j =
        UoDocxTextJob { size: u32::try_from(size_of::<UoDocxTextJob>()).unwrap(), flags, title: title.as_ptr(), title_len: title.len() };
    let mut out: *mut UoBuf = std::ptr::null_mut();
    // SAFETY: readable data, a valid job (its title lives for the call), writable output.
    let s = unsafe { uo_docx_to_text(data.as_ptr(), data.len(), format, &raw const j, &raw mut out) };
    take(s, out)
}

fn digest(b: &[u8]) -> String {
    format!("{}:{}", b.len(), uo_testkit::stream::hex(&uo_testkit::sha256::sha256(b)))
}

/// `variant` of the digest file → (format, flags, title); `doc` and `doc-noprops` are the `.doc` → `.docx` rows.
const TEXT_VARIANTS: [(&str, u32, u32, &str); 5] = [
    ("md-data", 0, DOCX_TEXT_TRUSTED, ""),
    ("md-omit-title", 0, DOCX_TEXT_OMIT_IMAGES, "Título"),
    ("html-data", 1, DOCX_TEXT_TRUSTED, ""),
    ("html-omit-title", 1, DOCX_TEXT_OMIT_IMAGES, "Título"),
    ("html-fragment", 1, DOCX_TEXT_FRAGMENT, ""),
];

fn fixtures() -> Vec<(String, Vec<u8>)> {
    let mut names: Vec<String> = std::fs::read_dir(repo().join(FIXTURES))
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .filter(|n| n.ends_with(".doc") || n.ends_with(".docx"))
        .collect();
    names.sort();
    names.into_iter().map(|n| (n.clone(), std::fs::read(repo().join(FIXTURES).join(&n)).unwrap())).collect()
}

#[test]
fn the_abi_equals_the_library_and_the_pinned_digests() {
    let _g = SERIAL.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let mut lines = Vec::new();
    let (mut docs, mut texts) = (0, 0);
    for (name, bytes) in fixtures() {
        let doc = name.ends_with(".doc");
        assert_eq!(is_doc(&bytes), doc, "{name}");
        assert_eq!(uo_docx::doc::is_word_binary(&bytes), doc, "{name}");
        if doc {
            for (variant, flags, props) in [("doc", 0, true), ("doc-noprops", DOC_NO_DOC_PROPS, false)] {
                let a = doc_to_docx(&bytes, flags).unwrap();
                let direct = uo_docx::doc::convert_doc_to_docx_with(
                    &bytes,
                    &uo_docx::doc::DocLimits::DEFAULT,
                    &uo_docx::doc::ConvertOptions { doc_props: props },
                )
                .unwrap();
                assert!(a == direct, "{name} {variant}");
                lines.push(format!("{FIXTURES}/{name}\t{variant}\t{}", digest(&a)));
                docs += 1;
            }
        }
        for (variant, format, flags, title) in TEXT_VARIANTS {
            let a = to_text(&bytes, format, flags, title).unwrap();
            let direct = docx_to_text(&bytes, format == 1, flags, (!title.is_empty()).then_some(title)).unwrap();
            assert!(a == direct.as_bytes(), "{name} {variant}");
            assert!(!a.is_empty(), "{name} {variant}");
            lines.push(format!("{FIXTURES}/{name}\t{variant}\t{}", digest(&a)));
            texts += 1;
        }
    }
    let path = repo().join("core/crates/uo-ffi/tests/parity/docx-text-native.tsv");
    let header = "# The Word conversions of the C ABI (uo_doc_to_docx, uo_docx_to_text): file, variant, length:sha256. Written by\n\
                  # tests/docx_text_abi.rs with UO_BLESS=1; read by the .NET facade's tests (UniversalOffice.Docx.Tests).\n";
    let body = format!("{header}{}\n", lines.join("\n"));
    if std::env::var_os("UO_BLESS").is_some() {
        std::fs::write(&path, &body).unwrap();
    }
    let committed = std::fs::read_to_string(&path).unwrap_or_else(|_| panic!("{} missing (UO_BLESS=1 writes it)", path.display()));
    for line in &lines {
        assert!(committed.lines().any(|c| c == line), "{line} is not in {} (UO_BLESS=1 rewrites it)", path.display());
    }
    eprintln!("docx text ABI: {docs} .doc conversions and {texts} exports equal the library and the pinned digests");
}

#[test]
fn refusals_and_m1() {
    let _g = SERIAL.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let doc = std::fs::read(repo().join(FIXTURES).join("tabelas.doc")).unwrap();
    let docx = std::fs::read(repo().join(FIXTURES).join("tabelas.word.docx")).unwrap();
    // not a Compound File; a docx is not a .doc; junk is not a docx
    assert!(!is_doc(b"junk"));
    assert!(!is_doc(&[]));
    assert_eq!(doc_to_docx(b"junk", 0), Err(code::INVALID_DATA));
    assert_eq!(doc_to_docx(&docx, 0), Err(code::INVALID_DATA));
    assert_eq!(to_text(b"junk", 0, 0, ""), Err(code::INVALID_DATA));
    // a bad format, a short job, a null job, a title that is not UTF-8, a null output
    assert_eq!(to_text(&docx, 2, 0, ""), Err(code::ARGUMENT));
    let short = UoDocxTextJob { size: 4, flags: 0, title: std::ptr::null(), title_len: 0 };
    let mut out: *mut UoBuf = std::ptr::null_mut();
    // SAFETY: a short job is refused before anything is read past its size.
    let s = unsafe { uo_docx_to_text(docx.as_ptr(), docx.len(), 0, &raw const short, &raw mut out) };
    assert_eq!(take(s, out), Err(code::ARGUMENT));
    // SAFETY: a null job is refused.
    let s = unsafe { uo_docx_to_text(docx.as_ptr(), docx.len(), 0, std::ptr::null(), &raw mut out) };
    assert_eq!(take(s, out), Err(code::ARGUMENT));
    let bad = [0xffu8, 0xfe];
    let j = UoDocxTextJob { size: u32::try_from(size_of::<UoDocxTextJob>()).unwrap(), flags: 0, title: bad.as_ptr(), title_len: 2 };
    // SAFETY: a valid job whose title is not UTF-8.
    let s = unsafe { uo_docx_to_text(docx.as_ptr(), docx.len(), 0, &raw const j, &raw mut out) };
    assert_eq!(take(s, out), Err(code::ARGUMENT));
    let short = UoDocJob { size: 4, flags: 0 };
    // SAFETY: a short job is refused before anything is read past its size.
    let s = unsafe { uo_doc_to_docx(doc.as_ptr(), doc.len(), &raw const short, &raw mut out) };
    assert_eq!(take(s, out), Err(code::ARGUMENT));
    // SAFETY: a null output is refused.
    assert_eq!(unsafe { uo_doc_is_word_binary(doc.as_ptr(), doc.len(), std::ptr::null_mut()) }, code::ARGUMENT);
    uo_last_error_clear();
    // M1: every call, ok or refused, leaves nothing once its buffer is freed (the first calls warm the lazy statics)
    let _ = doc_to_docx(&doc, 0);
    let _ = to_text(&doc, 1, 0, "t");
    assert_no_leak_global(|| {
        assert!(is_doc(&doc));
        let _ = doc_to_docx(&doc, 0);
        let _ = doc_to_docx(b"junk", 0);
        let _ = to_text(&doc, 0, 0, "t");
        let _ = to_text(&docx, 1, DOCX_TEXT_FRAGMENT, "");
        let _ = to_text(b"junk", 0, 0, "");
    });
}
