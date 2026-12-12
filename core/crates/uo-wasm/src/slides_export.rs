//! The Slides EXPORTERS as their own lazily loaded wasm module (`uo-slides-export.wasm`, feature `slides-export`; record
//! `core/docs/modules/uo-bindings.md` "Slides export in the browser (as built)"): `<universal-slides engine="rust">` loads it on
//! the first File > Download as PDF, HTML or Markdown. Over `uo_pptx::pdf` (the Slides PDF, record `uo-pdf.md` "Slides PDF") and
//! `uo_pptx::export` (the converter's Markdown and HTML, record `uo-pptx.md` "Exporters (Markdown, HTML; as built)"). The viewer
//! and editor modules do not carry it (`uo-slides.wasm` and `uo-slides-editor.wasm` stay byte-identical); the modules share no
//! memory, the `.pptx` bytes are the interface (the element exports what `savePptx()` returns, the edited session included, as
//! the TS does).
//!
//! One handle `UoSlidesExport` holds an opened deck and the PDF fonts given to it; each export reads the same deck.
//!
//! `uo_slides_export_run(h, format, flags)` returns a `UoBuf`: status 0 and the bytes (Markdown and HTML in UTF-8 without a BOM,
//! the PDF file), or an error status and the message in UTF-8:
//!
//! | Status | Cause |
//! |---|---|
//! | 3 | not a presentation, a damaged or malformed part (`.ppt` included: the element converts it with `uo-slides-ppt.wasm` first) |
//! | 5 | a bad argument: an unknown format, a PDF without fonts, a font that is not a usable TrueType program (at `add_font`), more than 512 fonts, a family name that is not UTF-8 |
//! | 7 | a limit (the reader's, the PDF writer's) |
//! | 8 | a PDF of a deck whose every slide is hidden (PowerPoint's Save as PDF refuses it; not under the TS rules) |
//! | 9 | Markdown of a bulleted paragraph with a negative level (the TS throws a `RangeError`) |
//! | 11 | a null handle |
//! | 12 | the PDF writer refused the document (an internal error) |
//!
//! Run flags: bit 0 the pictures as data URIs (Markdown: else `[imagem]`; HTML: else left out), bit 1 HTML as a whole document,
//! bit 2 the PDF content streams uncompressed. Open flags: bit 0 trusted (no package caps; untrusted: 256 MiB per inflated part,
//! 512 MiB in all, pictures up to 40 Mpx — the server path's), bit 1 the frozen TS's rules (`SlidesRules::ts_strict()` for the
//! read, and the PDF's `ts_hidden_slides`/`ts_link_rects`; the default is PowerPoint's).
//!
//! Fonts (`uo_slides_export_add_font(h, bytes, flags 1 bold / 2 italic, family)`): a `FaceSet` (`uo_pptx::pdf`): each run takes
//! the face of its family, else its metric-compatible substitute (Calibri → Carlito …), else the first family given; characters
//! a face lacks fall back through the set (PowerPoint's families of the script, each through its open substitute).
//!
//! Script substitutes in the browser (record `uo-pdf.md` "Script substitutes in the Slides and Sheet PDFs"): after a PDF run,
//! `uo_slides_export_wanted(h)` lists the families the run asked for and the set lacked (`family\t0|1` lines, 1 = bold); the JS
//! fetches the open script substitutes among them (Noto Sans Arabic…; a sliced CJK family first brings the slice table,
//! `uo_slides_export_set_cjk_slices`, then its slices `"Noto Sans JP#12"`), adds them and runs again.

use std::cell::RefCell;
use std::sync::Arc;

use uo_fonts::cjk_slices::CjkSliceTable;
use uo_fonts::{Face, FontLimits};
use uo_pptx::export::{ExportError, HtmlOptions, Images, MarkdownOptions};
use uo_pptx::pdf::{FaceSet, PdfFail, PdfOptions, Wanted};
use uo_pptx::{Deck, Limits, PptxError};

use crate::buf::{NULL_HANDLE, OK, UoBuf, buf, take_bytes};

const FORMAT: i32 = 3;
const BAD_ARG: i32 = 5;
const LIMIT: i32 = 7;
const ALL_HIDDEN: i32 = 8;
const COUNT: i32 = 9;
const INTERNAL: i32 = 12;

/// `format`: Markdown.
pub const EXPORT_MARKDOWN: u32 = 0;
/// `format`: HTML.
pub const EXPORT_HTML: u32 = 1;
/// `format`: PDF (needs fonts).
pub const EXPORT_PDF: u32 = 2;

/// Run flag: pictures as data URIs.
pub const RUN_IMAGES: u32 = 1;
/// Run flag: HTML as a whole document.
pub const RUN_FULL_DOCUMENT: u32 = 2;
/// Run flag: PDF streams uncompressed.
pub const RUN_UNCOMPRESSED: u32 = 4;

/// Open flag: trusted input.
pub const OPEN_TRUSTED: u32 = 1;
/// Open flag: the frozen TS's rules.
pub const OPEN_TS_STRICT: u32 = 2;

/// Fonts one handle takes at most (the Sheet export module's bound).
pub const MAX_FONTS: usize = 512;
/// The server path's caps of an untrusted package and its pictures (`uo-ffi`).
const UNTRUSTED_PART_BYTES: u64 = 256 << 20;
const UNTRUSTED_TOTAL_BYTES: u64 = 512 << 20;
const UNTRUSTED_IMAGE_PIXELS: u64 = 40_000_000;

/// An opened deck and the PDF fonts of its exports.
pub struct UoSlidesExport {
    deck: Deck,
    trusted: bool,
    ts_strict: bool,
    fonts: Vec<(String, bool, bool, Arc<Face>)>,
    /// the slice table of the sliced CJK families (`uo_slides_export_set_cjk_slices`)
    cjk: Option<Arc<CjkSliceTable>>,
    /// what the last PDF run asked for and lacked (`uo_slides_export_wanted`)
    wanted: Vec<(String, bool)>,
}

thread_local! {
    static LAST: RefCell<(i32, String)> = const { RefCell::new((0, String::new())) };
}

fn deck_status(e: &PptxError) -> i32 {
    match e {
        PptxError::Limit(_) | PptxError::Read(uo_dml_render::ReadError::Limit(_)) => LIMIT,
        _ => FORMAT,
    }
}

fn export_status(e: &ExportError) -> i32 {
    match e {
        ExportError::Deck(d) => deck_status(d),
        ExportError::InvalidCount(_) => COUNT,
    }
}

fn pdf_status(e: &PdfFail) -> i32 {
    match e {
        PdfFail::Deck(d) => deck_status(d),
        PdfFail::Pdf(uo_pdf::PdfError::Limit(_)) => LIMIT,
        PdfFail::Pdf(_) => INTERNAL,
        PdfFail::NoVisibleSlides => ALL_HIDDEN,
    }
}

/// Opens a `.pptx` for the exporters. `flags`: [`OPEN_TRUSTED`], [`OPEN_TS_STRICT`]. Null on failure (`uo_slides_export_error`).
///
/// # Safety
/// `ptr`/`len` must come from one call to `uo_alloc_bytes(len)`, filled with `len` bytes and not consumed yet.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_slides_export_open(ptr: *mut u8, len: usize, flags: u32) -> *mut UoSlidesExport {
    // SAFETY: the caller guarantees the buffer came from uo_alloc_bytes(len) and holds len bytes.
    let bytes = unsafe { take_bytes(ptr, len) };
    let trusted = flags & OPEN_TRUSTED != 0;
    let d = uo_opc::Limits::DEFAULT;
    let opc = if trusted {
        d
    } else {
        uo_opc::Limits {
            max_xml_part_bytes: d.max_xml_part_bytes.min(UNTRUSTED_PART_BYTES),
            max_binary_part_bytes: d.max_binary_part_bytes.min(UNTRUSTED_PART_BYTES),
            max_total_bytes: d.max_total_bytes.min(UNTRUSTED_TOTAL_BYTES),
            ..d
        }
    };
    match Deck::open_with(&bytes, Limits::default(), &opc) {
        Ok(mut deck) => {
            let ts_strict = flags & OPEN_TS_STRICT != 0;
            if ts_strict {
                deck.set_rules(uo_dml_render::SlidesRules::ts_strict());
            }
            Box::into_raw(Box::new(UoSlidesExport { deck, trusted, ts_strict, fonts: Vec::new(), cjk: None, wanted: Vec::new() }))
        }
        Err(e) => {
            LAST.with(|l| *l.borrow_mut() = (deck_status(&e), e.to_string()));
            std::ptr::null_mut()
        }
    }
}

/// The status and message of the last failed open (and clears them).
#[unsafe(no_mangle)]
pub extern "C" fn uo_slides_export_error() -> *mut UoBuf {
    let (c, m) = LAST.with(|l| std::mem::take(&mut *l.borrow_mut()));
    buf(c, m.into_bytes())
}

/// # Safety
/// `h` must be null or a live handle, released once.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_slides_export_free(h: *mut UoSlidesExport) {
    if !h.is_null() {
        // SAFETY: the caller guarantees `h` came from uo_slides_export_open and is released once.
        drop(unsafe { Box::from_raw(h) });
    }
}

/// Adds a TrueType face of `family` to the PDF exports of the handle (`flags`: 1 bold, 2 italic). Both buffers are consumed.
/// Status 0, 5 (more than 512 fonts, a family that is not UTF-8 or empty, a program that does not parse) or 11.
///
/// # Safety
/// `h` must be null or a live handle; `ptr`/`len` and `nptr`/`nlen` must each come from one call to `uo_alloc_bytes(len)` (or be
/// null with length 0), filled and not consumed yet.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_slides_export_add_font(
    h: *mut UoSlidesExport,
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
    if family.is_empty() || h.fonts.len() >= MAX_FONTS {
        return BAD_ARG;
    }
    let Ok(face) = Face::parse(Arc::from(data), &FontLimits::DEFAULT) else { return BAD_ARG };
    h.fonts.push((family, flags & 1 != 0, flags & 2 != 0, Arc::new(face)));
    OK
}

/// Drops the fonts of the handle.
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_slides_export_clear_fonts(h: *mut UoSlidesExport) {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    if let Some(h) = unsafe { h.as_mut() } {
        h.fonts = Vec::new();
    }
}

/// Gives the PDF exports the CJK slice table (`cjk-slices.bin`, consumed): the sliced CJK substitutes are then asked for per
/// slice (`"Noto Sans JP#12"`). An empty buffer drops it. Status 0, 5 (not a slice table) or 11.
///
/// # Safety
/// `h` must be null or a live handle; `ptr`/`len` must come from one call to `uo_alloc_bytes(len)` (or be null with length 0),
/// filled and not consumed yet.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_slides_export_set_cjk_slices(h: *mut UoSlidesExport, ptr: *mut u8, len: usize) -> i32 {
    // SAFETY: the caller guarantees the buffer came from uo_alloc_bytes and is filled.
    let data = unsafe { take_bytes(ptr, len) };
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(h) = (unsafe { h.as_mut() }) else { return NULL_HANDLE };
    if data.is_empty() {
        h.cjk = None;
        return OK;
    }
    match CjkSliceTable::parse(&data) {
        Ok(t) => {
            h.cjk = Some(Arc::new(t));
            OK
        }
        Err(_) => BAD_ARG,
    }
}

/// The families the last PDF run of `h` asked for and its fonts lacked, one `family\t0` (regular) or `family\t1` (bold) line
/// each, in UTF-8 (status 0; 11 for a null handle).
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_slides_export_wanted(h: *mut UoSlidesExport) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(h) = (unsafe { h.as_ref() }) else { return buf(NULL_HANDLE, Vec::new()) };
    buf(OK, crate::buf::wanted_lines(&h.wanted))
}

/// Exports the deck of `h` as `format` (`EXPORT_*`) with the run flags (`RUN_*`).
///
/// # Safety
/// `h` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_slides_export_run(h: *mut UoSlidesExport, format: u32, flags: u32) -> *mut UoBuf {
    // SAFETY: the caller guarantees `h` is null or a live handle.
    let Some(h) = (unsafe { h.as_mut() }) else { return buf(NULL_HANDLE, Vec::new()) };
    match run(h, format, flags) {
        Ok(bytes) => buf(OK, bytes),
        Err((status, msg)) => buf(status, msg.into_bytes()),
    }
}

fn run(h: &mut UoSlidesExport, format: u32, flags: u32) -> Result<Vec<u8>, (i32, String)> {
    let images = if flags & RUN_IMAGES != 0 { Images::Data } else { Images::Omit };
    let text = |r: Result<String, ExportError>| r.map(String::into_bytes).map_err(|e| (export_status(&e), e.to_string()));
    match format {
        EXPORT_MARKDOWN => text(uo_pptx::export::markdown(&mut h.deck, &MarkdownOptions { images })),
        EXPORT_HTML => text(uo_pptx::export::html(&mut h.deck, &HtmlOptions { images, full_document: flags & RUN_FULL_DOCUMENT != 0 })),
        EXPORT_PDF => {
            let Some((first, ..)) = h.fonts.first() else { return Err((BAD_ARG, "a PDF needs fonts".to_owned())) };
            let mut set = FaceSet::new(first);
            for (family, bold, italic, face) in &h.fonts {
                set.insert(family, *bold, *italic, Arc::clone(face));
            }
            let wanted = Wanted::default();
            set.record_wanted(wanted.clone());
            if let Some(t) = &h.cjk {
                set.set_cjk_slices(Arc::clone(t));
            }
            let mut o = PdfOptions::new(&set);
            o.compress = flags & RUN_UNCOMPRESSED == 0;
            if !h.trusted {
                o.image_limits.max_px = o.image_limits.max_px.min(UNTRUSTED_IMAGE_PIXELS);
            }
            o.ts_hidden_slides = h.ts_strict;
            o.ts_link_rects = h.ts_strict;
            let out = uo_pptx::pdf(&mut h.deck, &o).map(|out| out.bytes).map_err(|e| (pdf_status(&e), e.to_string()));
            h.wanted = wanted.take();
            out
        }
        _ => Err((BAD_ARG, format!("unknown format {format}"))),
    }
}

/// Live bytes of the module's allocator (the M4 test of `tests/slides_export.test.mjs`; the `count` feature).
#[cfg(feature = "count")]
#[unsafe(no_mangle)]
pub extern "C" fn uo_slides_export_live_bytes() -> u64 {
    uo_alloc::global_stats().1
}
