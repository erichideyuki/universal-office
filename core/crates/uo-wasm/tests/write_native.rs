//! The Write exports (src/write.rs) called as native functions — the same functions the module exports:
//! open → layout (viewer policy over the open fonts) → page messages → navigation, run boxes →
//! PDF in chunks; statuses and refusals; the FNV-1a checksums the Node and WebKit test pins
//! (tests/write_api.test.mjs: **the wasm bytes equal the native bytes**); M1 of every export
//! (feature `count`).
//!
//!   cargo test -p uo-wasm --features write,count --test write_native -- --nocapture
#![cfg(all(feature = "write", not(target_arch = "wasm32")))] // the native stand-in of the host import
#![allow(clippy::unwrap_used, clippy::panic, clippy::expect_used, clippy::indexing_slicing)]

use std::cell::RefCell;
use std::path::PathBuf;
use std::rc::Rc;

use uo_wasm::pipeline::{code, uo_last_error, uo_last_error_clear};
use uo_wasm::render::{UoBuf, uo_buf_free, uo_buf_len, uo_buf_ptr, uo_buf_status, uo_render_encode_page};
use uo_wasm::uo_alloc_bytes;
use uo_wasm::write::*;

pub fn fnv(bytes: &[u8]) -> u32 {
    let mut h: u32 = 0x811c_9dc5;
    for &b in bytes {
        h ^= u32::from(b);
        h = h.wrapping_mul(0x0100_0193);
    }
    h
}

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

/// A consumed input buffer.
fn put(b: &[u8]) -> (*mut u8, usize) {
    if b.is_empty() {
        return (std::ptr::null_mut(), 0);
    }
    let p = uo_alloc_bytes(b.len());
    // SAFETY: `p` has room for `b.len()` bytes.
    unsafe { std::ptr::copy_nonoverlapping(b.as_ptr(), p, b.len()) };
    (p, b.len())
}

fn take(b: *mut UoBuf) -> (i32, Vec<u8>) {
    // SAFETY: `b` is a live result from this module, released here.
    unsafe {
        let status = uo_buf_status(b);
        let len = uo_buf_len(b);
        let data = if len == 0 { Vec::new() } else { std::slice::from_raw_parts(uo_buf_ptr(b), len).to_vec() };
        uo_buf_free(b);
        (status, data)
    }
}

/// The open font files of the repository as the viewer's host would push them: family → faces.
pub const OPEN_FONTS: [(&str, &str, &str); 5] = [
    ("Liberation Sans", "site/assets/fonts", "liberationsans"),
    ("Liberation Serif", "shared/fonts/files", "liberationserif"),
    ("Liberation Mono", "shared/fonts/files", "liberationmono"),
    ("Carlito", "shared/fonts/files", "carlito"),
    ("Caladea", "shared/fonts/files", "caladea"),
];

fn env_with_fonts() -> *mut UoWriteEnv {
    let env = uo_write_env_new(0);
    for (family, dir, stem) in OPEN_FONTS {
        let mut faces = Vec::new();
        for (v, suffix) in ["regular", "bold", "italic", "bolditalic"].iter().enumerate() {
            let bytes = std::fs::read(repo().join(dir).join(format!("{stem}-{suffix}.ttf"))).unwrap();
            faces.push(u8::try_from(v).unwrap());
            faces.extend_from_slice(&(-1i32).to_le_bytes());
            faces.extend_from_slice(&u32::try_from(bytes.len()).unwrap().to_le_bytes());
            faces.extend_from_slice(&bytes);
        }
        let (fp, fl) = put(family.as_bytes());
        let (bp, bl) = put(&faces);
        // SAFETY: live environment, consumed buffers.
        assert_eq!(unsafe { uo_write_env_push_family(env, fp, fl, 4, 1, bp, bl) }, code::OK);
    }
    env
}

fn open(docx: &[u8]) -> *mut UoWriteDocument {
    let (p, l) = put(docx);
    // SAFETY: a consumed buffer.
    unsafe { uo_write_open(p, l) }
}

const NOW: f64 = 1_768_478_400_000.0;

fn layout(doc: *const UoWriteDocument, env: *const UoWriteEnv, flags: u32, max_pages: u32) -> *mut UoLayout {
    let langs = b"pt-BR\nen\nes";
    let (hp, hl) = put(langs);
    // SAFETY: live handles, consumed buffers.
    unsafe { uo_write_layout(doc, env, NOW, 0, flags | LAYOUT_HYPHENATION_LANGUAGES, 0.0, std::ptr::null_mut(), 0, hp, hl, max_pages, 1) }
}

fn pdf(l: *const UoLayout, flags: u32, chunk: usize) -> (f64, Vec<Vec<u8>>) {
    let chunks = Rc::new(RefCell::new(Vec::new()));
    let c2 = Rc::clone(&chunks);
    host::set_pdf_sink(Some(Box::new(move |b: &[u8]| {
        c2.borrow_mut().push(b.to_vec());
        true
    })));
    // SAFETY: a live layout.
    let n = unsafe { uo_layout_pdf(l, flags, chunk) };
    host::set_pdf_sink(None);
    let v = Rc::try_unwrap(chunks).unwrap().into_inner();
    (n, v)
}

pub const DOCS: [&str; 3] = ["f8__7__0", "f8__7__3", "f8__7__10"];

fn fixture(key: &str) -> Vec<u8> {
    std::fs::read(repo().join(format!("core/crates/uo-docx-layout/tests/captures/f8/docs/{key}.docx"))).unwrap()
}

/// Everything a viewer does with one document; the checksums the JS test pins.
fn session(key: &str) -> Vec<String> {
    let env = env_with_fonts();
    let doc = open(&fixture(key));
    assert!(!doc.is_null());
    let l = layout(doc, env, 0, 0);
    assert!(!l.is_null());
    let mut sums = Vec::new();
    // SAFETY: live handles until the frees at the end; every result is released by `take`.
    unsafe {
        let pages = uo_layout_page_count(l);
        assert!(pages > 0);
        let mut msgs = Vec::new();
        for i in 0..pages {
            let (s, m) = take(uo_render_encode_page(uo_layout_view(l), i));
            assert_eq!(s, 0);
            assert_eq!(&m[..4], b"UORP");
            msgs.extend_from_slice(&m);
        }
        sums.push(format!("pages={pages}"));
        sums.push(format!("messages={:08x}", fnv(&msgs)));
        // the same pages with the Write section (G8), from a fresh mark: the layout's own encoder
        let l2 = layout(doc, env, 0, 0);
        let mut secs = Vec::new();
        for i in 0..pages {
            let (s, m) = take(uo_layout_encode_page(l2, i));
            assert_eq!(s, 0);
            assert_eq!(&m[..4], b"UORP");
            secs.extend_from_slice(&m);
        }
        assert_eq!(take(uo_layout_encode_page(l2, pages)).0, 6);
        assert_eq!(take(uo_layout_encode_page(std::ptr::null_mut(), 0)).0, 11);
        uo_layout_free(l2);
        sums.push(format!("sections={:08x}", fnv(&secs)));
        let (s, ann) = take(uo_layout_annotations(l));
        assert_eq!(s, 0);
        sums.push(format!("annotations={:08x}", fnv(&ann)));
        let (s, nav) = take(uo_layout_navigation(l));
        assert_eq!(s, 0);
        sums.push(format!("navigation={:08x}", fnv(&nav)));
        let (s, links) = take(uo_layout_run_boxes(l, 0));
        assert_eq!(s, 0);
        sums.push(format!("links={:08x}", fnv(&links)));
        let (s, info) = take(uo_layout_page_info(l, 0));
        assert_eq!((s, info.len()), (0, 32));
        assert_eq!(take(uo_layout_page_info(l, pages)).0, 6);
        let (s, heads) = take(uo_layout_page_heads(l));
        assert_eq!(s, 0);
        assert_eq!(u32::from_le_bytes(heads[..4].try_into().unwrap()) as usize, pages);
        assert_eq!(f64::from_le_bytes(heads[4..12].try_into().unwrap()), f64::from_le_bytes(info[..8].try_into().unwrap()));
        assert_eq!(take(uo_layout_face_bytes(l, 0)).0, 0);
        assert_eq!(take(uo_layout_face_bytes(l, 9999)).0, 6);
        let (s, _) = take(uo_layout_block_line(l, 0.0));
        assert_eq!(s, 0);
        assert_eq!(take(uo_layout_block_line(l, f64::NAN)).0, 1);
        assert_eq!(take(uo_layout_run_boxes(l, 7)).0, 5);
        let (n, chunks) = pdf(l, PDF_COMPRESS, 0);
        let all: Vec<u8> = chunks.concat();
        assert_eq!(n, f64::from(u32::try_from(all.len()).unwrap()));
        assert!(all.starts_with(b"%PDF-"));
        sums.push(format!("pdf={:08x}", fnv(&all)));
        let (_, raw) = pdf(l, 0, 4096);
        let raw: Vec<u8> = raw.concat();
        sums.push(format!("raw={:08x}", fnv(&raw)));
        uo_layout_free(l);
        uo_write_document_free(doc);
        uo_write_env_free(env);
    }
    sums
}

#[test]
fn the_viewer_session_through_every_export() {
    for key in DOCS {
        println!("{key}: {}", session(key).join(" "));
    }
}

#[test]
fn the_pdf_of_the_exports_equals_the_pipeline_and_chunks_do_not_matter() {
    let env = env_with_fonts();
    let doc = open(&fixture("f8__7__1"));
    let l = layout(doc, env, 0, 0);
    let (_, one) = pdf(l, PDF_COMPRESS, 0);
    let (_, many) = pdf(l, PDF_COMPRESS, 1024);
    assert_eq!(one.len(), 1);
    assert!(many.len() > 10);
    assert!(many[..many.len() - 1].iter().all(|c| c.len() == 1024));
    assert_eq!(one.concat(), many.concat());
    // a refusing host stops the file with code 13
    host::set_pdf_sink(Some(Box::new(|_: &[u8]| false)));
    // SAFETY: a live layout.
    let n = unsafe { uo_layout_pdf(l, PDF_COMPRESS, 0) };
    host::set_pdf_sink(None);
    assert_eq!(n, -f64::from(code::SINK));
    // SAFETY: the live handles, released once.
    unsafe {
        uo_last_error_clear();
        uo_layout_free(l);
        uo_write_document_free(doc);
        uo_write_env_free(env);
    }
}

/// Gate W5: the PDF page by page (`uo_layout_pdf_begin` / `uo_pdf_job_step` / `uo_pdf_job_finish`) writes the bytes of
/// `uo_layout_pdf`; a step counts the pages done; another layout, a finish with pages left and null handles are refused; a
/// job dropped half-way leaves the layout usable.
#[test]
fn the_pdf_page_by_page_equals_the_one_call() {
    let env = env_with_fonts();
    let doc = open(&fixture("f8__7__1"));
    let l = layout(doc, env, 0, 0);
    let other = layout(doc, env, 0, 0);
    let (n, whole) = pdf(l, PDF_COMPRESS, 0);
    let chunks = Rc::new(RefCell::new(Vec::<Vec<u8>>::new()));
    let c2 = Rc::clone(&chunks);
    host::set_pdf_sink(Some(Box::new(move |b: &[u8]| {
        c2.borrow_mut().push(b.to_vec());
        true
    })));
    // SAFETY: live handles; every job is finished or freed once.
    unsafe {
        let job = uo_layout_pdf_begin(l, PDF_COMPRESS, 1024);
        assert!(!job.is_null());
        let pages = uo_pdf_job_pages(job);
        assert!(pages > 1, "a document of several pages");
        assert_eq!(uo_pdf_job_step(job, other), -code::ARGUMENT, "another layout");
        // the refused step did not spend the job
        let mut done = Vec::new();
        for _ in 0..pages {
            done.push(uo_pdf_job_step(job, l));
        }
        assert_eq!(done, (1..=i32::try_from(pages).unwrap()).collect::<Vec<_>>());
        assert_eq!(uo_pdf_job_step(job, l), i32::try_from(pages).unwrap(), "a step past the end paints nothing");
        let m = uo_pdf_job_finish(job, l);
        assert!((m - n).abs() < 0.5);
        assert_eq!(chunks.borrow().concat(), whole.concat());
        // a finish with pages left fails (and frees the job); a dropped job leaves the layout as it was
        let job = uo_layout_pdf_begin(l, PDF_COMPRESS, 0);
        assert_eq!(uo_pdf_job_step(job, l), 1);
        assert_eq!(uo_pdf_job_finish(job, l), -f64::from(code::INTERNAL), "pages left");
        let job = uo_layout_pdf_begin(l, PDF_COMPRESS, 0);
        assert_eq!(uo_pdf_job_step(job, l), 1);
        uo_pdf_job_free(job);
        assert!(uo_layout_pdf_begin(std::ptr::null(), 0, 0).is_null());
        assert_eq!(uo_pdf_job_step(std::ptr::null_mut(), l), -code::ARGUMENT);
        assert_eq!(uo_pdf_job_finish(std::ptr::null_mut(), l), -f64::from(code::ARGUMENT));
        assert_eq!(uo_pdf_job_pages(std::ptr::null()), 0);
        uo_pdf_job_free(std::ptr::null_mut());
        host::set_pdf_sink(None);
        let (_, again) = pdf(l, PDF_COMPRESS, 0);
        assert_eq!(again.concat(), whole.concat());
        uo_last_error_clear();
        uo_layout_free(other);
        uo_layout_free(l);
        uo_write_document_free(doc);
        uo_write_env_free(env);
    }
}

#[test]
fn refusals_set_the_last_error() {
    // SAFETY: null handles and consumed buffers are part of the contract.
    unsafe {
        assert!(open(b"not a zip").is_null());
        assert_eq!(uo_last_error(std::ptr::null_mut()), code::INVALID_DATA);
        let env = uo_write_env_new(0);
        let doc = open(&fixture("f8__7__0"));
        assert!(layout(std::ptr::null(), env, 0, 0).is_null());
        assert_eq!(uo_last_error(std::ptr::null_mut()), code::ARGUMENT);
        // bad flags (view 3)
        assert!(layout(doc, env, 3 << LAYOUT_VIEW_SHIFT, 0).is_null());
        assert_eq!(uo_last_error(std::ptr::null_mut()), code::ARGUMENT);
        // no fonts pushed: the viewer policy answers nothing, the engine has no face
        assert!(layout(doc, env, 0, 0).is_null());
        assert_eq!(uo_last_error(std::ptr::null_mut()), code::NO_FONT);
        let (p, l) = put(b"not patterns at all {");
        let _ = uo_write_env_register_hyphenation(env, p, l);
        let (fp, fl) = put(b"Foo");
        let (bp, bl) = put(&[9u8, 0, 0]);
        assert_eq!(uo_write_env_push_family(env, fp, fl, 4, 1, bp, bl), code::ARGUMENT);
        assert_eq!(uo_write_env_push_family(std::ptr::null_mut(), std::ptr::null_mut(), 0, 0, 0, std::ptr::null_mut(), 0), code::ARGUMENT);
        assert_eq!(take(uo_layout_navigation(std::ptr::null())).0, 11);
        assert_eq!(uo_layout_page_count(std::ptr::null()), 0);
        assert!(uo_layout_view(std::ptr::null_mut()).is_null());
        assert_eq!(uo_layout_pdf(std::ptr::null(), 0, 0), -f64::from(code::ARGUMENT));
        uo_last_error_clear();
        uo_write_document_free(doc);
        uo_write_env_free(env);
        uo_write_document_free(std::ptr::null_mut());
        uo_layout_free(std::ptr::null_mut());
        uo_write_env_free(std::ptr::null_mut());
    }
}

/// G4-W: flag bit 9 asks the host poll; `true` ends the layout with code 10, a counting poll that
/// says no leaves the output unchanged, and without the bit the poll is never asked.
#[test]
fn the_host_poll_cancels_the_layout_with_code_10() {
    use std::cell::Cell;
    let env = env_with_fonts();
    let doc = open(&fixture("f8__7__0"));
    assert!(!doc.is_null());
    let sum = |l: *mut UoLayout| -> Vec<u8> {
        assert!(!l.is_null());
        let mut msgs = Vec::new();
        // SAFETY: a live layout; every result is released by `take`.
        unsafe {
            for i in 0..uo_layout_page_count(l) {
                let (s, m) = take(uo_render_encode_page(uo_layout_view(l), i));
                assert_eq!(s, 0);
                msgs.extend_from_slice(&m);
            }
            uo_layout_free(l);
        }
        msgs
    };
    let plain = sum(layout(doc, env, 0, 0));
    // a poll that says no: asked at least once, the output is the same
    let asked = Rc::new(Cell::new(0u32));
    let a2 = Rc::clone(&asked);
    host::set_layout_poll(Some(Box::new(move || {
        a2.set(a2.get() + 1);
        false
    })));
    let counted = sum(layout(doc, env, LAYOUT_CANCEL_POLL, 0));
    assert!(asked.get() >= 1, "the poll was never asked");
    assert!(counted == plain, "a poll that never cancels changed the layout");
    // a poll that says yes at the first ask
    host::set_layout_poll(Some(Box::new(|| true)));
    assert!(layout(doc, env, LAYOUT_CANCEL_POLL, 0).is_null());
    // SAFETY: the last error of this thread.
    assert_eq!(unsafe { uo_last_error(std::ptr::null_mut()) }, code::CANCELLED);
    // without the bit the poll is not used at all
    assert!(sum(layout(doc, env, 0, 0)) == plain);
    host::set_layout_poll(None);
    // SAFETY: live handles, freed once.
    unsafe {
        uo_write_document_free(doc);
        uo_write_env_free(env);
    }
}

#[test]
fn the_hyphenation_patterns_a_document_needs() {
    let env = uo_write_env_new(0);
    let doc = open(&fixture("f8__7__0"));
    let (p, l) = put(b"pt-BR\nen\nes");
    // SAFETY: live handles, a consumed buffer.
    let (s, ids) = take(unsafe { uo_write_hyphenation_patterns(doc, env, p, l, 0) });
    assert_eq!(s, 0);
    println!("patterns to fetch: {:?}", String::from_utf8(ids).unwrap());
    // SAFETY: live handles, released once.
    unsafe {
        uo_write_document_free(doc);
        uo_write_env_free(env);
    }
}

#[cfg(feature = "count")]
#[test]
fn m1_every_export_returns_the_live_bytes() {
    // warm-up: the face cache, the hyphenation tables, the thread-local slots
    drop(session("f8__7__0"));
    let docx = fixture("f8__7__0");
    let u = uo_alloc::assert_no_leak(|| {
        let env = env_with_fonts();
        let doc = open(&docx);
        let l = layout(doc, env, 0, 0);
        // SAFETY: live handles; results released by `take`; each handle freed once.
        unsafe {
            for i in 0..uo_layout_page_count(l) {
                drop(take(uo_render_encode_page(uo_layout_view(l), i)));
                drop(take(uo_layout_encode_page(l, i)));
            }
            drop(take(uo_layout_encode_page(l, 9999)));
            drop(take(uo_layout_annotations(l)));
            for f in [uo_layout_navigation, uo_layout_warnings, uo_layout_missing_faces] {
                drop(take(f(l)));
            }
            drop(take(uo_layout_run_boxes(l, 0)));
            drop(take(uo_layout_run_boxes(l, 1)));
            drop(take(uo_layout_face_bytes(l, 0)));
            // every image index: bytes (0, 8 or 6) and the SVG version (0, 8 or 6); null layout 11
            for i in 0..8 {
                let (sb, _) = take(uo_layout_image_bytes(l, i));
                let (ss, _) = take(uo_layout_image_svg(l, i));
                assert!([0, 6, 8].contains(&sb) && [0, 6, 8].contains(&ss), "image {i}: {sb} {ss}");
                let (sr, _) = take(uo_layout_image_rgba(l, i)); // wave 7 (F2)
                assert!([0, 6, 8].contains(&sr), "image {i} rgba: {sr}");
            }
            assert_eq!(take(uo_layout_image_svg(l, 9999)).0, 6);
            assert_eq!(take(uo_layout_image_svg(std::ptr::null(), 0)).0, 11);
            drop(take(uo_layout_block_line(l, 0.0)));
            drop(take(uo_write_env_take_missing(env)));
            drop(pdf(l, PDF_COMPRESS, 0));
            uo_layout_free(l);
            uo_write_document_free(doc);
            uo_write_env_free(env);
        }
        // refusals
        assert!(open(b"PK no").is_null());
        uo_last_error_clear();
    });
    println!(
        "M1: a viewer session (env + 5 families + open + layout + every query + PDF): {} B allocated, peak {} B, 0 B left",
        u.allocated, u.peak_above_start
    );
}

/// G8: the page message of `uo_layout_encode_page` is uo-render's message (the same items and
/// resource deltas as `uo_render_encode_page`) with the Write section as its `app`, and that
/// section is `Layout::write_page` of the same layout through the shared read path; its paragraph
/// texts are the model's.
#[test]
fn the_page_message_carries_the_write_section() {
    use uo_docx_layout::codec as wc;
    let limits = uo_codec::Limits::default();
    for key in DOCS {
        let env = env_with_fonts();
        let docx = fixture(key);
        let doc = open(&docx);
        let (a, b) = (layout(doc, env, 0, 0), layout(doc, env, 0, 0));
        // the reference: the shared pipeline, the same options as `layout()`
        // SAFETY: live handles until the frees below; results released by `take`.
        unsafe {
            let n = uo_layout_page_count(a);
            let (mut ta, mut tb) = (uo_render::codec::Tables::new(), uo_render::codec::Tables::new());
            let mut wt = wc::Tables::new();
            let mut texts = 0usize;
            for i in 0..n {
                let (_, with) = take(uo_layout_encode_page(a, i));
                let (_, bare) = take(uo_render_encode_page(uo_layout_view(b), i));
                let mut pw = uo_render::codec::decode_page(&with, &mut ta, &limits).unwrap();
                let pb = uo_render::codec::decode_page(&bare, &mut tb, &limits).unwrap();
                let app = std::mem::take(&mut pw.app);
                assert!(pb.app.is_empty());
                assert_eq!(pw, pb, "{key} page {i}: the render part is the view's");
                let w = wc::decode_write_page(&app, &mut wt, &limits).unwrap();
                assert_eq!(wt.generation, Some(1));
                let mut again = Vec::new();
                wc::encode_write_page(&mut again, &wc::Delta { generation: 1 }, &w).unwrap();
                assert_eq!(again, app, "{key} page {i}: canonical");
                for l in &w.lines {
                    if let Some(k) = l.para {
                        // (a line's offsets are the layout's: a field shown longer than its model
                        // text runs past the paragraph text, as in the TS text layer)
                        assert!((k as usize) < w.paras.len());
                        texts += 1;
                    } else {
                        let r = String::from_utf16_lossy(&l.r#ref);
                        assert!(
                            !(r.starts_with('b') && r.as_bytes().get(1).is_some_and(u8::is_ascii_digit)),
                            "{key}: body line {r} without its paragraph"
                        );
                    }
                }
            }
            assert!(texts > 0, "{key}: the text layer has paragraphs");
            uo_layout_free(a);
            uo_layout_free(b);
            uo_write_document_free(doc);
            uo_write_env_free(env);
        }
    }
}

/// Wave 7 (F2): `uo_layout_image_rgba` decodes what the browser refuses as the TS `decodeRaster` does — the
/// 70-byte truncated PNG of the d3 `pictures.docx` (1200×600 RGBA, an IDAT of one pixel row's start). The digest is
/// the frozen TS `decodeRaster` output of the same bytes (`write/packages/docx-layout/src/images.ts`, run under Node:
/// 1200×600, first pixel 255,0,0,127, the rest zero). Status 6 for an unknown index, 11 for a null layout.
#[test]
fn the_editor_fallback_decodes_the_truncated_png_as_the_ts() {
    let docx = std::fs::read(repo().join("core/crates/uo-docx/tests/parity/d3/fixtures/pictures.docx")).unwrap();
    let env = env_with_fonts();
    let doc = open(&docx);
    assert!(!doc.is_null());
    let l = layout(doc, env, 0, 0);
    assert!(!l.is_null());
    // SAFETY: live handles; results released by `take`; each handle freed once.
    unsafe {
        let mut seen = 0;
        for i in 0..8 {
            let (sb, bytes) = take(uo_layout_image_bytes(l, i));
            let (sr, rgba) = take(uo_layout_image_rgba(l, i));
            if sb == 6 {
                assert_eq!(sr, 6, "image {i}");
                continue;
            }
            if bytes.len() != 70 {
                continue;
            }
            seen += 1;
            assert_eq!(sr, 0, "image {i}");
            let w = u32::from_le_bytes(rgba[0..4].try_into().unwrap());
            let h = u32::from_le_bytes(rgba[4..8].try_into().unwrap());
            assert_eq!((w, h), (1200, 600));
            assert_eq!(rgba.len(), 8 + 1200 * 600 * 4);
            let hex: String = uo_testkit::sha256::sha256(&rgba[8..]).iter().map(|b| format!("{b:02x}")).collect();
            assert_eq!(hex, "ed2ce009d408b0902cd816aa06b676c25ac6767e220049bc61f0687afd8a836c");
        }
        assert!(seen >= 1, "pictures.docx has the 70-byte PNG");
        assert_eq!(take(uo_layout_image_rgba(l, 9999)).0, 6);
        assert_eq!(take(uo_layout_image_rgba(std::ptr::null(), 0)).0, 11);
        uo_layout_free(l);
        uo_write_document_free(doc);
        uo_write_env_free(env);
    }
}

/// Gate W5 follow-up: `uo_write_document_revision_view` takes an editor's view for the next layouts (refused when malformed,
/// cleared by an empty buffer); a view that hides every author lays out without the marks of the shown ones.
#[test]
fn the_revision_view_of_the_document() {
    let env = env_with_fonts();
    let docx = std::fs::read(repo().join("core/tests/fixtures/word-layout-oracle/revisions/mk-text.docx")).unwrap();
    let doc = open(&docx);
    let set = |text: &str| {
        let (p, l) = put(text.as_bytes());
        // SAFETY: a live document, a consumed buffer.
        unsafe { uo_write_document_revision_view(doc, p, l) }
    };
    assert_eq!(set("bogus\n1\n1\n*\n"), code::ARGUMENT);
    assert_eq!(set("all\n2\n1\n*\n"), code::ARGUMENT);
    assert_eq!(set("all\n1\n1\n*\nAna\u{1f}Bruno"), code::OK);
    let l1 = layout(doc, env, 0, 0);
    let (_, shown) = pdf(l1, PDF_COMPRESS, 0);
    assert_eq!(set("all\n1\n1\n\n"), code::OK); // no author shown
    let l2 = layout(doc, env, 0, 0);
    let (_, hidden) = pdf(l2, PDF_COMPRESS, 0);
    assert_ne!(shown.concat(), hidden.concat());
    assert_eq!(set(""), code::OK); // cleared: the flags' mode again
    // SAFETY: null handles are refused; the live handles are released once.
    unsafe {
        assert_eq!(uo_write_document_revision_view(std::ptr::null_mut(), std::ptr::null_mut(), 0), code::ARGUMENT);
        uo_last_error_clear();
        uo_layout_free(l1);
        uo_layout_free(l2);
        uo_write_document_free(doc);
        uo_write_env_free(env);
    }
}
