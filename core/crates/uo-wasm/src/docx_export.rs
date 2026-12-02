//! The Write EXPORTERS as their own wasm module (`uo-docx-export.wasm`, feature `docx-export`; record
//! `core/docs/modules/uo-bindings.md` "Converter on Rust (as built)"): `.docx` bytes in, HTML, Markdown or PDF out, for
//! `@universal-office/converter` (`docxToHtml`, `docxToMarkdown`, `docxToPdf`) without the editor session module. HTML and
//! Markdown are `uo_docx::export` (the editor's File > Download as HTML/Markdown, D5a); the PDF is the layout and PDF path of
//! the viewer and of the server (`uo-ffi` `server.rs`): `uo_docx_layout` + `uo_pdf`, with the fonts given as bytes.
//!
//! One handle `UoDocxExport` holds the opened document, the PDF fonts given to it and the hyphenation patterns registered on
//! it; every export reads the same document.
//!
//! `uo_docx_export_run(h, format, flags, title, now_ms, tz_offset_min)` returns a `UoBuf`: status 0 and the bytes (Markdown and
//! HTML in UTF-8 without a BOM, the PDF file), or an error status and the message in UTF-8:
//!
//! | Status | Cause |
//! |---|---|
//! | 3 | not a Word document, a damaged or malformed part |
//! | 5 | a bad argument: an unknown format, a title that is not UTF-8, a font that is not a usable font program or whose family is not UTF-8 or empty (at `add_font`), more than 64 fonts, a pattern set that does not parse |
//! | 7 | a limit (the reader's, the layout's, the PDF writer's, the Markdown output's) |
//! | 9 | Markdown of a list level the TS refuses (`'  '.repeat(ilvl)` throws a `RangeError`) |
//! | 11 | a null handle |
//! | 12 | an internal error of the layout or the PDF writer |
//! | 13 | the PDF found no font: none of the given faces answers the document's families, their metric-compatible substitutes or Word's fallbacks |
//!
//! Run formats: 0 Markdown, 1 HTML, 2 PDF. Run flags: bit 0 the pictures left out (`images: 'omit'`; the default embeds them as
//! data URIs in both text formats), bit 1 HTML as a fragment (the default is a whole document), bit 2 the PDF streams
//! uncompressed, bit 3 the title is given (`title`; Markdown and HTML). `now_ms`/`tz_offset_min` are the clock of the date
//! fields of the PDF (the host's `Date.now()` and `-getTimezoneOffset()`: wasm32 has no clock). Open flags: bit 0 trusted (the
//! package caps and the PDF's image and effect caps of the server path otherwise).
//!
//! Fonts (`uo_docx_export_add_font(h, bytes, flags, family)`): an in-memory font index ([`HostFonts`], the `FaceSource` of the
//! `server-substitute` policy of the server PDF): each run takes the face of its family (case-insensitive), else the family's
//! metric-compatible substitute (Calibri → Carlito …), else Word's fallback chain (the layout's). `flags`: bit 0 bold, bit 1
//! italic, bit 2 the style read from the font (OS/2 weight 600 or more = bold, `fsSelection` italic) instead of bits 0–1.
//! An empty `family` is the font's own family name (name ID 1). The families a PDF run asked for and the given faces did not
//! have are listed by `uo_docx_export_missing` (the JS side fetches the open fonts it has for them and runs again).
//!
//! Hyphenation: `uo_docx_export_hyphenation_patterns(h)` lists the pattern sets the document's languages need (Word's English
//! data), `uo_docx_export_add_hyphenation(h, text)` registers one (the text of `js/hyphen-patterns.mjs`).

use std::cell::RefCell;

use crate::buf::{NULL_HANDLE, OK, UoBuf, buf, take_bytes};
// the engine reaches the shared read and layout path through this name (`super::pipeline`)
use crate::pipeline;

#[path = "docx_export_engine.rs"]
mod engine;
pub use engine::*;

thread_local! {
    static LAST: RefCell<(i32, String)> = const { RefCell::new((0, String::new())) };
}

/// Opens a `.docx` (the read path of the PDF: no lossless sources). `flags`: [`OPEN_TRUSTED`]. Null on failure
/// (`uo_docx_export_error`).
///
/// # Safety
/// `ptr`/`len` must come from one call to `uo_alloc_bytes(len)`, filled with `len` bytes and not consumed yet.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_docx_export_open(ptr: *mut u8, len: usize, flags: u32) -> *mut UoDocxExport {
    // SAFETY: the caller guarantees the buffer came from uo_alloc_bytes(len) and holds len bytes.
    let bytes = unsafe { take_bytes(ptr, len) };
    match open(bytes, flags) {
        Ok(h) => Box::into_raw(Box::new(h)),
        Err((status, msg)) => {
            LAST.with(|l| *l.borrow_mut() = (status, msg));
            std::ptr::null_mut()
        }
    }
}

/// The status and message of the last failed open (and clears them).
#[unsafe(no_mangle)]
pub extern "C" fn uo_docx_export_error() -> *mut UoBuf {
    let (c, m) = LAST.with(|l| std::mem::take(&mut *l.borrow_mut()));
    buf(c, m.into_bytes())
}

/// # Safety
/// `h` must be null or a live handle, released once.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_docx_export_free(h: *mut UoDocxExport) {
    if !h.is_null() {
        // SAFETY: the caller guarantees `h` came from uo_docx_export_open and is released once.
        drop(unsafe { Box::from_raw(h) });
    }
}

/// Adds a font for the PDF (see the module documentation). Both buffers are consumed. Status 0, 5 or 11.
///
/// # Safety
/// `h` must be null or a live handle; `ptr`/`len` and `nptr`/`nlen` must each come from one call to `uo_alloc_bytes(len)` (or be
/// null with length 0), filled and not consumed yet.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_docx_export_add_font(
    h: *mut UoDocxExport,
    ptr: *mut u8,
    len: usize,
    flags: u32,
    nptr: *mut u8,
    nlen: usize,
) -> i32 {
    // SAFETY: the caller guarantees both buffers came from uo_alloc_bytes and are filled.
    let (data, name) = unsafe { (take_bytes(ptr, len), take_bytes(nptr, nlen)) };
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(h) = (unsafe { h.as_mut() }) else { return NULL_HANDLE };
    let Ok(family) = String::from_utf8(name) else { return BAD_ARG };
    h.add_font(data, flags, &family)
}

/// Drops the fonts of the handle.
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_docx_export_clear_fonts(h: *mut UoDocxExport) {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    if let Some(h) = unsafe { h.as_mut() } {
        h.clear_fonts();
    }
}

/// The hyphenation pattern ids the document needs (UTF-8 lines).
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_docx_export_hyphenation_patterns(h: *const UoDocxExport) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(h) = (unsafe { h.as_ref() }) else { return buf(NULL_HANDLE, Vec::new()) };
    buf(OK, h.hyphenation_patterns().join("\n").into_bytes())
}

/// Registers a hyphenation pattern set (the text is consumed). Status 0, 5 or 11.
///
/// # Safety
/// `h` must be null or a live handle; `ptr`/`len` from one call to `uo_alloc_bytes(len)`, filled.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_docx_export_add_hyphenation(h: *mut UoDocxExport, ptr: *mut u8, len: usize) -> i32 {
    // SAFETY: the caller guarantees the buffer came from uo_alloc_bytes and is filled.
    let text = unsafe { take_bytes(ptr, len) };
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(h) = (unsafe { h.as_mut() }) else { return NULL_HANDLE };
    h.add_hyphenation(&text)
}

/// The families the last PDF run missed (UTF-8 lines).
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_docx_export_missing(h: *const UoDocxExport) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(h) = (unsafe { h.as_ref() }) else { return buf(NULL_HANDLE, Vec::new()) };
    buf(OK, h.missing().join("\n").into_bytes())
}

/// Exports the document of `h` as `format` (`EXPORT_*`) with the run flags (`RUN_*`); `title` (consumed) when [`RUN_TITLE`].
///
/// # Safety
/// `h` must be null or a live handle; `tptr`/`tlen` from one call to `uo_alloc_bytes(len)` (or null with length 0), filled.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_docx_export_run(
    h: *mut UoDocxExport,
    format: u32,
    flags: u32,
    tptr: *mut u8,
    tlen: usize,
    now_ms: f64,
    tz_offset_min: i32,
) -> *mut UoBuf {
    // SAFETY: the caller guarantees the buffer came from uo_alloc_bytes and is filled.
    let title = unsafe { take_bytes(tptr, tlen) };
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(h) = (unsafe { h.as_mut() }) else { return buf(NULL_HANDLE, Vec::new()) };
    let title = if flags & RUN_TITLE != 0 {
        match std::str::from_utf8(&title) {
            Ok(t) => Some(t),
            Err(_) => return buf(BAD_ARG, b"the title is not UTF-8".to_vec()),
        }
    } else {
        None
    };
    match h.run(format, flags, title, now_ms, tz_offset_min) {
        Ok(bytes) => buf(OK, bytes),
        Err((status, msg)) => buf(status, msg.into_bytes()),
    }
}

/// Gate W5: the PDF of `uo_docx_export_run` page by page, so the host can stop between two pages and report progress. Begins
/// the PDF (`flags`: the run flags; the layout runs here): a `UoBuf` with status 0 and the page count as a `u32` (LE), or an error
/// status and the message. Then `uo_docx_export_pdf_step` per page and `uo_docx_export_pdf_finish`; `uo_docx_export_pdf_cancel`
/// drops it. The bytes are those of the run.
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_docx_export_pdf_begin(h: *mut UoDocxExport, flags: u32, now_ms: f64, tz_offset_min: i32) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(h) = (unsafe { h.as_mut() }) else { return buf(NULL_HANDLE, Vec::new()) };
    match h.pdf_begin(flags, now_ms, tz_offset_min) {
        Ok(n) => buf(OK, u32::try_from(n).unwrap_or(u32::MAX).to_le_bytes().to_vec()),
        Err((status, msg)) => buf(status, msg.into_bytes()),
    }
}

/// Paints the next page of the PDF in progress: a `UoBuf` with status 0 and the pages done as a `u32` (LE), or an error status
/// and the message (the PDF is dropped then).
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_docx_export_pdf_step(h: *mut UoDocxExport) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(h) = (unsafe { h.as_mut() }) else { return buf(NULL_HANDLE, Vec::new()) };
    match h.pdf_step() {
        Ok(n) => buf(OK, u32::try_from(n).unwrap_or(u32::MAX).to_le_bytes().to_vec()),
        Err((status, msg)) => buf(status, msg.into_bytes()),
    }
}

/// Writes the rest of the PDF in progress: a `UoBuf` with status 0 and the file, or an error status and the message.
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_docx_export_pdf_finish(h: *mut UoDocxExport) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(h) = (unsafe { h.as_mut() }) else { return buf(NULL_HANDLE, Vec::new()) };
    match h.pdf_finish() {
        Ok(bytes) => buf(OK, bytes),
        Err((status, msg)) => buf(status, msg.into_bytes()),
    }
}

/// Drops the PDF in progress (an abort).
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_docx_export_pdf_cancel(h: *mut UoDocxExport) {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    if let Some(h) = unsafe { h.as_mut() } {
        h.pdf_cancel();
    }
}

/// Live bytes of the module's allocator (the M4 test of `tests/docx_export.test.mjs`; the `count` feature).
#[cfg(feature = "count")]
#[unsafe(no_mangle)]
pub extern "C" fn uo_docx_export_live_bytes() -> u64 {
    uo_alloc::global_stats().1
}
