//! The Slides Markdown/HTML exports of the C ABI (`uo_deck_to_text`, `uo_pptx_to_text`; record uo-bindings.md "Slides export
//! in the browser (as built)", the native part): the committed `.pptx` samples through both routes with the TS rules equal the
//! frozen converter's digests (`crates/uo-pptx/tests/captures/export.tsv`, six option sets), the default rules equal
//! `uo_pptx::export` called directly, the rules of the handle come back after a TS-strict job, refusals, and M1 (an export leaves
//! nothing once its buffer is freed, ok or refused).

#![cfg(not(target_arch = "wasm32"))] // native only, as the crate
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)] // test harness

use std::collections::BTreeMap;
use std::path::PathBuf;

use uo_alloc::assert_no_leak_global;
use uo_ffi::pipeline::{UoErrorInfo, code, uo_last_error, uo_last_error_clear};
use uo_ffi::slides::{
    DECK_TRUSTED, SLIDES_TEXT_FULL_DOCUMENT, SLIDES_TEXT_IMAGES, SLIDES_TEXT_TS_STRICT, UoDeck, UoDeckOptions, UoSlidesTextJob,
    uo_deck_free, uo_deck_open, uo_deck_to_text, uo_pptx_to_text,
};
use uo_ffi::{UoBuf, uo_buf_free, uo_buf_len, uo_buf_ptr};

static SERIAL: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn job(flags: u32) -> UoSlidesTextJob {
    UoSlidesTextJob { size: u32::try_from(size_of::<UoSlidesTextJob>()).unwrap(), flags }
}

fn deck_options(flags: u32) -> UoDeckOptions {
    UoDeckOptions { size: u32::try_from(size_of::<UoDeckOptions>()).unwrap(), flags }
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

fn one_call(data: &[u8], format: u32, flags: u32) -> Result<Vec<u8>, i32> {
    let (o, j) = (deck_options(DECK_TRUSTED), job(flags));
    let mut out: *mut UoBuf = std::ptr::null_mut();
    // SAFETY: readable data, valid structs, writable output.
    let s = unsafe { uo_pptx_to_text(data.as_ptr(), data.len(), &raw const o, format, &raw const j, &raw mut out) };
    take(s, out)
}

fn open(data: &[u8]) -> *mut UoDeck {
    let o = deck_options(DECK_TRUSTED);
    let mut d: *mut UoDeck = std::ptr::null_mut();
    // SAFETY: readable data, valid options, writable output.
    assert_eq!(unsafe { uo_deck_open(data.as_ptr(), data.len(), &raw const o, &raw mut d) }, code::OK);
    d
}

fn deck_text(d: *const UoDeck, format: u32, flags: u32) -> Result<Vec<u8>, i32> {
    let j = job(flags);
    let mut out: *mut UoBuf = std::ptr::null_mut();
    // SAFETY: a live deck, a valid job, writable output.
    let s = unsafe { uo_deck_to_text(d, format, &raw const j, &raw mut out) };
    take(s, out)
}

fn digest(b: &[u8]) -> String {
    format!("{}:{}", b.len(), uo_testkit::stream::hex(&uo_testkit::sha256::sha256(b)))
}

/// `variant` of the capture → (format, flags).
const VARIANTS: [(&str, u32, u32); 6] = [
    ("md-omit", 0, 0),
    ("md-data", 0, SLIDES_TEXT_IMAGES),
    ("html-data", 1, SLIDES_TEXT_IMAGES),
    ("html-data-full", 1, SLIDES_TEXT_IMAGES | SLIDES_TEXT_FULL_DOCUMENT),
    ("html-omit", 1, 0),
    ("html-omit-full", 1, SLIDES_TEXT_FULL_DOCUMENT),
];

fn capture() -> BTreeMap<(String, String), String> {
    let text = std::fs::read_to_string(repo().join("core/crates/uo-pptx/tests/captures/export.tsv")).unwrap();
    text.lines()
        .filter(|l| l.starts_with("samples/"))
        .map(|l| {
            let f: Vec<&str> = l.splitn(3, '\t').collect();
            ((f[0].to_owned(), f[1].to_owned()), f[2].to_owned())
        })
        .collect()
}

#[test]
fn the_samples_equal_the_frozen_converter_on_both_routes() {
    let _g = SERIAL.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let want = capture();
    let keys: Vec<String> = want.keys().map(|(k, _)| k.clone()).collect::<std::collections::BTreeSet<_>>().into_iter().collect();
    assert!(keys.len() >= 20, "{} samples", keys.len());
    let mut n = 0;
    for key in &keys {
        let bytes = std::fs::read(repo().join("slides/samples").join(key.trim_start_matches("samples/"))).unwrap();
        let d = open(&bytes);
        for (variant, format, flags) in VARIANTS {
            let w = &want[&(key.clone(), variant.to_owned())];
            let a = digest(&one_call(&bytes, format, flags | SLIDES_TEXT_TS_STRICT).unwrap());
            let b = digest(&deck_text(d, format, flags | SLIDES_TEXT_TS_STRICT).unwrap());
            assert_eq!(&a, w, "{key} {variant} one call");
            assert_eq!(&b, w, "{key} {variant} deck");
            // the handle's own (PowerPoint) rules come back after the TS job: equal to the library called directly
            let mut deck = uo_pptx::Deck::open(&bytes, uo_pptx::Limits::default()).unwrap();
            let direct = uo_ffi::slides::deck_to_text(
                &mut deck,
                if format == 0 { uo_ffi::slides::TextFormat::Markdown } else { uo_ffi::slides::TextFormat::Html },
                flags,
            )
            .unwrap();
            assert_eq!(deck_text(d, format, flags).unwrap(), direct, "{key} {variant} default rules");
            n += 1;
        }
        // SAFETY: a live deck, released once.
        unsafe { uo_deck_free(d) };
    }
    eprintln!("slides text ABI: {n} sample cases equal on both routes ({} samples)", keys.len());
}

#[test]
fn refusals_and_m1() {
    let _g = SERIAL.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let bytes = std::fs::read(repo().join("slides/samples/gaps-smoke.pptx")).unwrap();
    assert_eq!(one_call(b"junk", 0, 0), Err(code::INVALID_DATA));
    assert_eq!(one_call(&bytes, 2, 0), Err(code::ARGUMENT));
    let short = UoSlidesTextJob { size: 4, flags: 0 };
    let o = deck_options(0);
    let mut out: *mut UoBuf = std::ptr::null_mut();
    // SAFETY: a short job is refused before anything is read past its size.
    let s = unsafe { uo_pptx_to_text(bytes.as_ptr(), bytes.len(), &raw const o, 0, &raw const short, &raw mut out) };
    assert_eq!(take(s, out), Err(code::ARGUMENT));
    let j = job(0);
    // SAFETY: a null deck is refused.
    let s = unsafe { uo_deck_to_text(std::ptr::null(), 0, &raw const j, &raw mut out) };
    assert_eq!(take(s, out), Err(code::ARGUMENT));
    // M1: an export, ok or refused, leaves nothing once its buffer is freed
    let _ = one_call(&bytes, 1, SLIDES_TEXT_IMAGES);
    assert_no_leak_global(|| {
        let _ = one_call(&bytes, 1, SLIDES_TEXT_IMAGES | SLIDES_TEXT_FULL_DOCUMENT);
        let _ = one_call(&bytes, 0, SLIDES_TEXT_IMAGES);
        let _ = one_call(b"junk", 0, 0);
    });
}
