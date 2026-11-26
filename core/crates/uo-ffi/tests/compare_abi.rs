//! The document comparison of the C ABI (rust-only plan W5, `uo_docx_compare`; record uo-bindings.md "Diff on Rust (as
//! built)"): the contract (null `out`, a null buffer with a length, an unknown flag, an unreadable side named in the
//! message), the JSON equal to the D5a capture of the frozen TS (`uo-docx/tests/parity/compare.capture`, the digest of
//! `JSON.stringify(diffDocuments(a, b, opts))`) over a sample of the corpus pairs with each option, the view buffer equal
//! to `encode_view` over the same documents, and the memory gate M1 (nothing left after the calls).

#![cfg(not(target_arch = "wasm32"))] // native only, as the crate
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)] // test harness

use std::path::{Path, PathBuf};

use uo_alloc::assert_no_leak_global;
use uo_docx::compare::{DiffLimits, DocDiffOptions, diff_documents_with_limits, encode_view, read_docx};
use uo_ffi::compare::{COMPARE_MYERS, COMPARE_NO_INTRA, COMPARE_TRUSTED, COMPARE_VIEW, uo_docx_compare};
use uo_ffi::pipeline::{UoErrorInfo, code, uo_last_error, uo_last_error_clear, uo_last_error_message};
use uo_ffi::{UoBuf, uo_buf_free, uo_buf_len, uo_buf_ptr};
use uo_testkit::{Capture, Stream};

/// The tests read the global live bytes: one at a time.
static SERIAL: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn digest(s: &str) -> String {
    let mut st = Stream::new();
    st.str(s);
    st.finish().short()
}

/// One call: the status and the bytes (or the last error's message).
fn call(a: &[u8], b: &[u8], flags: u32) -> (i32, Vec<u8>) {
    let mut out: *mut UoBuf = std::ptr::null_mut();
    // SAFETY: both buffers are live slices for the call; `out` is a local slot.
    let st = unsafe { uo_docx_compare(a.as_ptr(), a.len(), b.as_ptr(), b.len(), flags, &raw mut out) };
    if st != code::OK {
        assert!(out.is_null());
        let mut info = UoErrorInfo::default();
        // SAFETY: `info` is a local struct; the message buffer has `message_len` bytes.
        let msg = unsafe {
            assert_eq!(uo_last_error(&raw mut info), st);
            let mut m = vec![0u8; usize::try_from(info.message_len).unwrap()];
            uo_last_error_message(m.as_mut_ptr(), m.len());
            uo_last_error_clear();
            m
        };
        return (st, msg);
    }
    // SAFETY: `out` is the live buffer the call returned, read then released once.
    let bytes = unsafe {
        let v = std::slice::from_raw_parts(uo_buf_ptr(out), uo_buf_len(out)).to_vec();
        uo_buf_free(out);
        v
    };
    (st, bytes)
}

/// Corpus pairs of the capture (both sides files of the corpus), every `stride`-th.
fn sample(cap: &Capture, stride: usize) -> Vec<(String, Vec<u8>, Vec<u8>)> {
    cap.records()
        .iter()
        .filter(|r| !r.key.starts_with("quirk/") && r.get("error").is_none())
        .step_by(stride)
        .map(|r| {
            let k = r.key.strip_suffix("#diff").unwrap();
            let (a, b) = k.split_once('|').unwrap();
            let read = |key: &str| std::fs::read(uo_testkit::fixtures::path(&root(), key)).unwrap();
            (r.key.clone(), read(a), read(b))
        })
        .collect()
}

fn capture() -> Capture {
    Capture::read(Path::new(env!("CARGO_MANIFEST_DIR")).join("../uo-docx/tests/parity/compare.capture")).unwrap()
}

#[test]
fn contract() {
    let _g = SERIAL.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let cap = capture();
    let (_, a, _) = sample(&cap, 1000).remove(0);
    // SAFETY: a null `out` is part of the contract (refused).
    assert_eq!(unsafe { uo_docx_compare(a.as_ptr(), a.len(), a.as_ptr(), a.len(), 0, std::ptr::null_mut()) }, code::ARGUMENT);
    let mut out: *mut UoBuf = std::ptr::null_mut();
    // SAFETY: a null buffer with a length is refused before any read; `out` is a local slot.
    assert_eq!(unsafe { uo_docx_compare(std::ptr::null(), 4, a.as_ptr(), a.len(), 0, &raw mut out) }, code::ARGUMENT);
    assert_eq!(call(&a, &a, 1 << 9).0, code::ARGUMENT);
    let (st, msg) = call(&a, b"not a zip", 0);
    assert_eq!(st, code::INVALID_DATA);
    assert!(String::from_utf8(msg).unwrap().starts_with("b: "));
    let (st, msg) = call(&[], &a, COMPARE_VIEW);
    assert_ne!(st, code::OK);
    assert!(String::from_utf8(msg).unwrap().starts_with("a: "));
    uo_last_error_clear();
}

#[test]
fn json_equals_the_ts_capture_and_the_view_equals_encode_view() {
    let _g = SERIAL.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let cap = capture();
    let pairs = sample(&cap, 25);
    let mut facets = 0;
    for (key, a, b) in &pairs {
        for (facet, flags) in [("diff", 0), ("diff-myers", COMPARE_MYERS), ("diff-nointra", COMPARE_NO_INTRA)] {
            let Some(want) = cap.get(key, facet) else { continue };
            for trust in [0, COMPARE_TRUSTED] {
                let (st, json) = call(a, b, flags | trust);
                assert_eq!(st, code::OK, "{key}");
                assert_eq!(digest(std::str::from_utf8(&json).unwrap()), want, "{key} {facet}");
                facets += 1;
            }
        }
        let (st, view) = call(a, b, COMPARE_VIEW | COMPARE_TRUSTED);
        assert_eq!(st, code::OK);
        let (da, db) = (read_docx(a).unwrap(), read_docx(b).unwrap());
        let diff = diff_documents_with_limits(&da, &db, &DocDiffOptions::default(), &DiffLimits::default());
        assert_eq!(view, encode_view(&da, &db, &diff).unwrap(), "{key} view");
    }
    eprintln!("uo_docx_compare: {} corpus pairs, {facets} JSON facets equal to the TS capture, views equal", pairs.len());
    assert!(pairs.len() > 200);
}

#[test]
fn m1_nothing_left_after_the_calls() {
    let _g = SERIAL.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let cap = capture();
    let pairs = sample(&cap, 400);
    // warm the process-wide state (thread spawn, lazily built tables) once
    let _ = call(&pairs[0].1, &pairs[0].2, 0);
    assert_no_leak_global(|| {
        for (_, a, b) in &pairs {
            for flags in [0, COMPARE_VIEW, COMPARE_MYERS | COMPARE_VIEW, COMPARE_NO_INTRA] {
                assert_eq!(call(a, b, flags).0, code::OK);
            }
            assert_eq!(call(a, b"PK\x03\x04", 0).0, code::INVALID_DATA);
            uo_last_error_clear();
        }
    });
}
