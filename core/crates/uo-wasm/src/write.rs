//! The Write read path for the browser and Node (milestone 1, feature `write`; record
//! `core/docs/modules/uo-bindings.md`): open a docx, lay it out with the `viewer` font policy over
//! the faces the host pushed, pull the pages as encoded render messages for the canvas painter
//! (through the view of uo-render frontier E), read the navigation and the run boxes, and write the
//! PDF in chunks the host collects.
//!
//! Handles: `UoWriteEnv` (fonts, face cache, hyphenation patterns: one per viewer), `UoWriteDocument`
//! (the model and its embedded fonts), `UoLayout` (one layout: the render view with the pages and
//! resources, the Write geometry, the navigation, the run boxes). Each is a `Box` released by its
//! `*_free` (JS: `free()` + `FinalizationRegistry`). A layout owns everything it reads: freeing the
//! document or the environment does not invalidate it.
//!
//! Conventions: input buffers come from `uo_alloc_bytes` and are **consumed** by the call (also when
//! it fails); a call that creates a handle returns null on failure and sets the last error
//! (`uo_last_error`, codes of `pipeline::code`); a call that answers bytes returns a `UoBuf` with the
//! status space of `render.rs` (0 ok, 1 none, 5 invalid argument, 6 no such page or item, 8 missing
//! resource, 11 null handle); a call that answers a status returns a `pipeline::code`.
//!
//! # Result layouts (little endian; strings are UTF-16 code units, `n u32` then `n x u16`)
//! - `uo_layout_encode_page`: the uo-render page message whose `app` is the Write section (`write.uos`
//!   `WritePage`: lines, chars, formats, objects, cells, and each body line's paragraph text and
//!   heading level for the text layer; G8). Decode with `js/gen/render.ts` then `js/gen/write.ts`.
//! - `uo_layout_annotations`: `n u32` comments, each `id f64`, `has_author u8` [+ the author string],
//!   the text string, `m u32` rects each `page u32, x f64, y f64, w f64, h f64` (twips); then `k u32`
//!   headings, each `level f64, page u32, y f64` and the text string (`collectAnnotations`, G8).
//! - `uo_layout_page_info`: `w f64, h f64` (twips), `section u32`, `number f64`, `hf_items i32` (-1 absent).
//! - `uo_layout_page_heads`: `n u32` pages, each `w f64, h f64` (twips), `has_background u8` and, for 1, the
//!   background colour string (what `decodePage` gives as `background`): the page sizes and backgrounds of every page
//!   in one call, so the viewer can decode a page's items only when it paints it.
//! - `uo_layout_navigation`: `n u32` links, each `page u32, x f64, y f64, w f64, h f64` (points from the
//!   page top), `kind u8` then for 0 the URI string, for 1 `page u32, top f64`; then `m u32` outline
//!   entries, each `level u32, page u32, top f64` and the title string.
//! - `uo_layout_run_boxes`: `n u32`, each `page u32, x f64, y f64, w f64, h f64, baseline f64` (twips)
//!   and the value string (the link, or the plugin inline's type).
//! - `uo_layout_block_line`: `page u32, y f64` (twips), status 1 when the block has no line.
//! - `uo_layout_image_bytes` / `uo_layout_image_svg`: the bytes of image `i` / its SVG version; status 8 when
//!   there is none (no SVG), 6 for an unknown index. `uo_layout_image_rgba`: image `i` decoded by uo-image,
//!   `width u32, height u32` then the RGBA8 rows; status 8 when the decoder refuses it (the editor's fallback, F2).
//! - `uo_layout_warnings`: UTF-8 lines. `uo_layout_missing_faces`: UTF-8 lines `family\tbold\titalic`
//!   (`0`/`1`). `uo_write_env_take_missing`: UTF-8 lines `family\tregular,bold,…`.
//! - `uo_write_hyphenation_patterns`: UTF-8 lines, the pattern ids to fetch and register.
//!
//! # The PDF
//! `uo_layout_pdf(layout, flags, chunk)` writes the file through uo-pdf's `ChunkedSink`: every chunk
//! (`chunk` bytes, 1 MiB when 0, at least 1 KiB; the last one smaller) goes to the host import
//! `uo_host.pdf_chunk(ptr, len) -> i32`, which copies the bytes (and calls nothing back) and answers 0
//! to go on. The module never holds more than one chunk of the output, so its memory does not grow
//! with the file (wasm memory never shrinks). Answer: the bytes written, or `-code`.
//!
//! # Cancellation (G4)
//! A synchronous wasm call cannot see an `AbortSignal` or a flag the host changes, so the layout
//! asks. With `layout_flags` bit 9 (`LAYOUT_CANCEL_POLL`) it calls the host import
//! `uo_host.layout_poll() -> i32` at its first work charge and then about every
//! `CANCEL_POLL_UNITS` work units (a few ms); non-zero stops it and `uo_write_layout` fails with
//! code 10, stage none. The import must not call back into the module. The PDF is stoppable through
//! `pdf_chunk` answering non-zero (code 13, sink); `uo_layout_pdf` has no poll.

use std::cell::OnceCell;
use std::sync::Arc;
use std::sync::atomic::{AtomicU32, Ordering};

use uo_docx::DocView;
use uo_docx::read::ReadOptions;
use uo_docx_layout::Layout;
use uo_docx_layout::LayoutOptions;
use uo_docx_layout::annotations::Annotations;
use uo_docx_layout::fonts::FontProvider;
#[cfg(feature = "session")]
use uo_docx_layout::incr::LendTicket;
use uo_docx_layout::options::{Clock, Hyphenation, RevisionMode, RevisionView, TimeZoneRule, ViewTransform};
use uo_docx_layout::run_boxes::{RunBox, RunFilter};
use uo_docx_layout::section::{SectionError, SectionModel};
use uo_fonts::hyphen::HyphenationRegistry;
use uo_fonts::policy::{PolicyName, provider};
use uo_fonts::registry::{AdvanceTable, FaceCache, FontProfile, FontRegistry, FontSource, HostFace, PushError};
use uo_fonts::{VARIANTS, Variant};
use uo_pdf::{ChunkedSink, PdfError};
use uo_render::view::RenderView;
#[cfg(feature = "session")]
use uo_render::view::ViewRest;
use uo_render::{LinkTarget, Navigation};

use crate::pipeline::{self, JobError, LayoutJob, Opened, Trust, code};
use crate::render::{NONE, NULL_HANDLE, OK, Out, UoBuf, UoRenderView, buf, take_bytes, view_handle, view_of, view_of_mut};

const NO_PAGE: i32 = 6;
const NO_RESOURCE: i32 = 8;
const BAD_ARGUMENT: i32 = 5;
/// render.rs: the page did not encode
const NOT_ENCODED: i32 = 10;

/// The effect-layer cap of a phone (uo-render E-D12: the layer peaks at about 37 bytes a pixel).
pub const PHONE_MAX_FX_PX: u64 = 1 << 22;

// ───────────────────────────── the environment ─────────────────────────────

/// Fonts and hyphenation of one viewer.
pub struct UoWriteEnv {
    fonts: Arc<FontRegistry>,
    hyphenation: Arc<HyphenationRegistry>,
    phone: bool,
}

/// A new environment; `profile` 0 = desktop, 1 = phone (the face budgets of uo-fonts and a lower
/// effect-layer cap).
#[unsafe(no_mangle)]
pub extern "C" fn uo_write_env_new(profile: u32) -> *mut UoWriteEnv {
    let phone = profile == 1;
    let fonts = FontRegistry::with_profile(if phone { FontProfile::Phone } else { FontProfile::Desktop }, FaceCache::shared());
    Box::into_raw(Box::new(UoWriteEnv { fonts: Arc::new(fonts), hyphenation: Arc::new(HyphenationRegistry::new()), phone }))
}

/// # Safety
/// `env` must be null or a live handle, released only once.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_write_env_free(env: *mut UoWriteEnv) {
    if !env.is_null() {
        // SAFETY: the caller guarantees `env` came from uo_write_env_new and is released once.
        drop(unsafe { Box::from_raw(env) });
    }
}

fn utf8(bytes: &[u8]) -> Option<&str> {
    std::str::from_utf8(bytes).ok()
}

fn variant(v: u32) -> Option<Variant> {
    VARIANTS.get(usize::try_from(v).ok()?).copied()
}

fn source(s: u32) -> Option<FontSource> {
    Some(match s {
        0 => FontSource::Host,
        1 => FontSource::LocalAccess,
        2 => FontSource::Bundled,
        3 => FontSource::Page,
        4 => FontSource::Installed,
        5 => FontSource::Substitute,
        6 => FontSource::Default,
        _ => return None,
    })
}

fn push_code(e: PushError) -> i32 {
    match e {
        PushError::OverBudget => code::LIMIT_EXCEEDED,
        PushError::Unreadable | PushError::NotAFont => code::INVALID_DATA,
    }
}

/// The faces of a `push_family` buffer: repeated `variant u8, ttc_index i32 (-1 none), len u32` and
/// the bytes.
fn parse_faces(mut b: &[u8]) -> Option<Vec<HostFace>> {
    let mut out = Vec::new();
    while !b.is_empty() {
        let (head, rest) = b.split_at_checked(9)?;
        let v = variant(u32::from(*head.first()?))?;
        let ttc = i32::from_le_bytes(head.get(1..5)?.try_into().ok()?);
        let len = usize::try_from(u32::from_le_bytes(head.get(5..9)?.try_into().ok()?)).ok()?;
        let (bytes, rest) = rest.split_at_checked(len)?;
        let mut f = HostFace::new(v, Arc::from(bytes));
        f.ttc_index = u32::try_from(ttc).ok();
        out.push(f);
        b = rest;
    }
    Some(out)
}

/// `resolver.getWithFile(family)` for the `viewer` policy: the family, where it came from
/// (0 host, 1 local font access, 2 bundled, 3 page, 4 installed, 5 substitute, 6 default), whether
/// its licence lets the PDF embed it, and its faces (see [`parse_faces`]). Consumes both buffers.
///
/// # Safety
/// `env` null or live; each `(ptr, len)` a buffer of `uo_alloc_bytes(len)` filled by JS.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_write_env_push_family(
    env: *mut UoWriteEnv,
    family_ptr: *mut u8,
    family_len: usize,
    src: u32,
    embeddable: u32,
    faces_ptr: *mut u8,
    faces_len: usize,
) -> i32 {
    pipeline::clear_last();
    // SAFETY: the caller guarantees the buffers; both are consumed here.
    let (family, faces) = unsafe { (take_bytes(family_ptr, family_len), take_bytes(faces_ptr, faces_len)) };
    // SAFETY: the caller guarantees `env` is null or live.
    let Some(env) = (unsafe { env.as_ref() }) else { return pipeline::fail(&JobError::Argument("environment")) };
    let (Some(family), Some(src), Some(faces)) = (utf8(&family), source(src), parse_faces(&faces)) else {
        return pipeline::fail(&JobError::Argument("family, source or faces"));
    };
    match env.fonts.push_family(family, src, embeddable != 0, faces) {
        Ok(()) => code::OK,
        Err(e) => pipeline::fail_with(push_code(e), "the face was not pushed"),
    }
}

/// One hosted asset face (the viewer's bundled files), with its advance table (`*-advances.json`,
/// read only by the PDF; empty = none). Consumes every buffer.
///
/// # Safety
/// As [`uo_write_env_push_family`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_write_env_push_asset(
    env: *mut UoWriteEnv,
    family_ptr: *mut u8,
    family_len: usize,
    var: u32,
    bytes_ptr: *mut u8,
    bytes_len: usize,
    advances_ptr: *mut u8,
    advances_len: usize,
) -> i32 {
    pipeline::clear_last();
    // SAFETY: the caller guarantees the buffers; all are consumed here.
    let (family, bytes, advances) =
        unsafe { (take_bytes(family_ptr, family_len), take_bytes(bytes_ptr, bytes_len), take_bytes(advances_ptr, advances_len)) };
    // SAFETY: the caller guarantees `env` is null or live.
    let Some(env) = (unsafe { env.as_ref() }) else { return pipeline::fail(&JobError::Argument("environment")) };
    let (Some(family), Some(v)) = (utf8(&family), variant(var)) else { return pipeline::fail(&JobError::Argument("family or variant")) };
    let mut face = HostFace::new(v, Arc::from(bytes));
    if !advances.is_empty() {
        let Some(table) = utf8(&advances).and_then(|t| AdvanceTable::parse_json(t).ok()) else {
            return pipeline::fail(&JobError::Argument("advance table"));
        };
        face.advances = Some(Arc::new(table));
    }
    match env.fonts.push_asset(family, face) {
        Ok(()) => code::OK,
        Err(e) => pipeline::fail_with(push_code(e), "the face was not pushed"),
    }
}

/// Drops every pushed face (a new document in the same viewer).
///
/// # Safety
/// `env` must be null or live.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_write_env_clear_fonts(env: *mut UoWriteEnv) {
    // SAFETY: the caller guarantees `env` is null or live.
    if let Some(env) = unsafe { env.as_ref() } {
        env.fonts.clear();
    }
}

/// The TS `loadMissing` selection: what the layouts asked for and no pushed face answered (each
/// pair once per environment). The host fetches these (Local Font Access, the open substitutes),
/// pushes them and lays out again.
///
/// # Safety
/// `env` must be null or live.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_write_env_take_missing(env: *mut UoWriteEnv) -> *mut UoBuf {
    // SAFETY: the caller guarantees `env` is null or live.
    let Some(env) = (unsafe { env.as_ref() }) else { return buf(NULL_HANDLE, Vec::new()) };
    let mut s = String::new();
    for m in env.fonts.take_missing() {
        s.push_str(&m.family);
        s.push('\t');
        s.push_str(&m.variants.iter().map(|v| v.name()).collect::<Vec<_>>().join(","));
        s.push('\n');
    }
    buf(OK, s.into_bytes())
}

/// The CJK slice table (`cjk-slices.bin` of `@universal-office/fonts-cjk`, consumed): the host delivers the CJK open
/// substitutes in slices, so the layouts ask for `"<Family>#<slice id>"` families (the files `<file>-<weight>-<id>.ttf`)
/// for the CJK text the pushed fonts lack (uo-fonts `FontRegistry::set_cjk_slices`; record `uo-fonts.md`, "CJK slices
/// in the browser"). The host loads it when the missing families name a sliced family (`Noto Sans JP`…), never on a
/// page without CJK. An empty buffer turns slicing off. Code 3 (invalid data) for a buffer that is not a table.
///
/// # Safety
/// `env` null or live; `(ptr, len)` a buffer of `uo_alloc_bytes(len)` filled by JS.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_write_env_set_cjk_slices(env: *mut UoWriteEnv, ptr: *mut u8, len: usize) -> i32 {
    pipeline::clear_last();
    // SAFETY: the caller guarantees the buffer; it is consumed here.
    let bytes = unsafe { take_bytes(ptr, len) };
    // SAFETY: the caller guarantees `env` is null or live.
    let Some(env) = (unsafe { env.as_ref() }) else { return pipeline::fail(&JobError::Argument("environment")) };
    if bytes.is_empty() {
        env.fonts.set_cjk_slices(None);
        return code::OK;
    }
    match uo_fonts::cjk_slices::CjkSliceTable::parse(&bytes) {
        Ok(t) => {
            env.fonts.set_cjk_slices(Some(Arc::new(t)));
            code::OK
        }
        Err(_) => pipeline::fail_with(code::INVALID_DATA, "not a CJK slice table"),
    }
}

/// Registers hyphenation patterns (the text of a `hyph-*.tex`/`.pat` set the host fetched; consumed).
///
/// # Safety
/// `env` null or live; `(ptr, len)` a buffer of `uo_alloc_bytes(len)` filled by JS.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_write_env_register_hyphenation(env: *mut UoWriteEnv, ptr: *mut u8, len: usize) -> i32 {
    pipeline::clear_last();
    // SAFETY: the caller guarantees the buffer; it is consumed here.
    let text = unsafe { take_bytes(ptr, len) };
    // SAFETY: the caller guarantees `env` is null or live.
    let Some(env) = (unsafe { env.as_mut() }) else { return pipeline::fail(&JobError::Argument("environment")) };
    let Some(p) = utf8(&text).and_then(uo_fonts::hyphen::parse_patterns) else {
        return pipeline::fail_with(code::INVALID_DATA, "not a hyphenation pattern set");
    };
    // copy-on-write (wave 6, C): editor sessions and the shell's relayout engine keep a clone of the
    // registry for their whole life (`HostFonts`, `ShellEngine::hyph`); they keep the old snapshot until
    // their next layout, and the shell engine rebuilds itself on the pointer change (shell.rs). The
    // first cut refused the patterns ('patterns in use') once any session had laid out on the page.
    Arc::make_mut(&mut env.hyphenation).register(&p);
    code::OK
}

// ───────────────────────────── documents ─────────────────────────────

/// An opened document.
pub struct UoWriteDocument {
    opened: Opened,
    /// gate W5: the revision view of the next layouts (`uo_write_document_revision_view`; the editor's, for its PDF worker), in
    /// place of the mode of the layout flags
    revisions: Option<RevisionView>,
}

/// Gate W5: the revision view the next layouts of `doc` use (an editor session's: markup mode, "Show Markup" filters and the
/// author order its tracked-change colours come from), so a PDF laid out from the saved bytes (the PDF worker) has the screen's
/// marks and colours. The buffer (consumed) is UTF-8 lines: the mode (`final`, `simple`, `all`, `original`), `insDel` (`0`/`1`),
/// `formatting` (`0`/`1`), the authors shown (`*` = all; else the names joined by U+001F, empty = none) and the author order
/// (the names joined by U+001F). An empty buffer clears it (the layout flags' mode again). Status 0, or 1 for a bad buffer.
///
/// # Safety
/// `doc` must be null or a live handle; `(ptr, len)` a buffer of `uo_alloc_bytes(len)` (or null with 0).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_write_document_revision_view(doc: *mut UoWriteDocument, ptr: *mut u8, len: usize) -> i32 {
    pipeline::clear_last();
    // SAFETY: the caller guarantees the buffer; it is consumed here.
    let text = unsafe { take_bytes(ptr, len) };
    // SAFETY: the caller guarantees `doc` is null or a live handle.
    let Some(d) = (unsafe { doc.as_mut() }) else { return pipeline::fail(&JobError::Argument("document")) };
    if text.is_empty() {
        d.revisions = None;
        return code::OK;
    }
    match utf8(&text).and_then(revision_view_of) {
        Some(v) => {
            d.revisions = Some(v);
            code::OK
        }
        None => pipeline::fail(&JobError::Argument("revision view")),
    }
}

/// The revision view of `uo_write_document_revision_view`'s text.
fn revision_view_of(text: &str) -> Option<RevisionView> {
    let mut l = text.split('\n');
    let mode = match l.next()? {
        "final" => RevisionMode::Final,
        "simple" => RevisionMode::Simple,
        "all" => RevisionMode::All,
        "original" => RevisionMode::Original,
        _ => return None,
    };
    let flag = |s: Option<&str>| match s {
        Some("0") => Some(false),
        Some("1") => Some(true),
        _ => None,
    };
    let ins_del = flag(l.next())?;
    let formatting = flag(l.next())?;
    let names = |s: &str| -> Vec<Box<str>> { s.split('\u{1f}').filter(|n| !n.is_empty()).map(Box::from).collect() };
    let authors = match l.next()? {
        "*" => None,
        s => Some(names(s)),
    };
    let order = names(l.next().unwrap_or(""));
    Some(RevisionView { mode, ins_del: Some(ins_del), formatting: Some(formatting), authors, colors: None, order: Some(order) })
}

/// Opens docx bytes (consumed): the handle, or null with the last error set.
///
/// # Safety
/// `(ptr, len)` must be a buffer of `uo_alloc_bytes(len)` filled by JS.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_write_open(ptr: *mut u8, len: usize) -> *mut UoWriteDocument {
    pipeline::clear_last();
    // SAFETY: the caller guarantees the buffer; it is consumed here.
    let bytes = unsafe { take_bytes(ptr, len) };
    match pipeline::open(bytes, &ReadOptions::default()) {
        Ok(opened) => Box::into_raw(Box::new(UoWriteDocument { opened, revisions: None })),
        Err(e) => {
            pipeline::fail(&e);
            std::ptr::null_mut()
        }
    }
}

/// The parts whose damaged text (invalid UTF-8) was replaced by U+FFFD while the document was read: UTF-8 lines, empty for a
/// sound file (gate SEC2 round 2: the viewer reports it, `udv-text-recovered`).
///
/// # Safety
/// `doc` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_write_replaced_text(doc: *const UoWriteDocument) -> *mut UoBuf {
    // SAFETY: the caller guarantees `doc` is null or a live handle.
    let Some(d) = (unsafe { doc.as_ref() }) else { return buf(NULL_HANDLE, Vec::new()) };
    buf(OK, d.opened.replaced_text.join("\n").into_bytes())
}

/// # Safety
/// `doc` must be null or a live handle, released only once.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_write_document_free(doc: *mut UoWriteDocument) {
    if !doc.is_null() {
        // SAFETY: the caller guarantees `doc` came from uo_write_open and is released once.
        drop(unsafe { Box::from_raw(doc) });
    }
}

/// The hyphenation pattern ids this document needs and the environment does not have yet: the
/// viewer's `hyphenationLangs(full)` — `documentHyphenationLanguages(full)` filtered by the app's
/// languages (`'\n'`-separated UTF-8, consumed; a document language matches an app language equal
/// to it or a prefix before `-`, case-insensitive) — mapped to pattern ids. `flags`: the layout flags the
/// document will be laid out with (WordCraft study, fields D1: English is `en-us-word`, Word's data, unless
/// [`LAYOUT_TS_HYPHENATION`] asks for the frozen TS's `en-us`; a caller that passes nothing passes 0).
///
/// # Safety
/// `doc`, `env` null or live; `(ptr, len)` a buffer of `uo_alloc_bytes(len)` filled by JS.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_write_hyphenation_patterns(
    doc: *const UoWriteDocument,
    env: *const UoWriteEnv,
    ptr: *mut u8,
    len: usize,
    flags: u32,
) -> *mut UoBuf {
    // SAFETY: the caller guarantees the buffer; it is consumed here.
    let langs = unsafe { take_bytes(ptr, len) };
    // SAFETY: the caller guarantees the handles are null or live.
    let (Some(doc), Some(env)) = (unsafe { doc.as_ref() }, unsafe { env.as_ref() }) else { return buf(NULL_HANDLE, Vec::new()) };
    let Some(app) = utf8(&langs) else { return buf(BAD_ARGUMENT, Vec::new()) };
    let app: Vec<String> = app.split('\n').filter(|l| !l.is_empty()).map(uo_jsnum::text::to_lowercase).collect();
    let all = uo_docx::word::document_hyphenation_languages(DocView::new(&doc.opened.doc), "pt-BR", false);
    let wanted = all.iter().filter(|l| {
        let x = uo_jsnum::text::to_lowercase(l);
        app.iter().any(|z| x == *z || x.strip_prefix(z.as_str()).is_some_and(|r| r.starts_with('-')))
    });
    // WordCraft study (fields, D1): English with Word's data (`en-us-word`), or `en-us` under the strict TS bit
    let word = flags & LAYOUT_TS_HYPHENATION == 0;
    let ids = uo_fonts::hyphen::pattern_ids_to_load_with(wanted.map(|l| Some(&**l)), &env.hyphenation, word);
    buf(OK, ids.join("\n").into_bytes())
}

// ─────────────────── the viewer's document queries (wave B, W2) ───────────────────
//
// What `<universal-document-viewer engine="rust">` answered from a TS model read on demand (SW-5): `getLinks()`,
// `getCustomInlines(type?)` and the block of a bookmark (`goToBookmark`, link anchors). The editor answers the same from its
// session (`uo_shell_fmt` 7 and 8); these read the document the viewer opened.

/// A model value as the TS `JSON.stringify` writes it.
fn json_of(v: &dyn uo_docx::js::JsValue) -> String {
    uo_docx::js::JsonWriter::stringify(v, None).unwrap_or_else(|| "null".to_owned())
}

/// A JSON array of model values.
fn json_array<'a, T: uo_docx::js::JsValue + 'a>(items: impl IntoIterator<Item = &'a T>) -> String {
    let mut out = String::from("[");
    for (i, v) in items.into_iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push_str(&json_of(v));
    }
    out.push(']');
    out
}

/// `getLinks()` = `documentLinks(full.blocks)`: the body's links in document order, a JSON array (UTF-8) of
/// `{ address?, anchor?, text }`.
///
/// # Safety
/// `doc` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_write_links(doc: *const UoWriteDocument) -> *mut UoBuf {
    // SAFETY: the caller guarantees the handle is null or live.
    let Some(doc) = (unsafe { doc.as_ref() }) else { return buf(NULL_HANDLE, Vec::new()) };
    let links = uo_docx::read::inspect::document_links(&doc.opened.doc.body);
    buf(OK, json_array(&links).into_bytes())
}

/// `getCustomInlines(type?)` = `documentCustomInlines(full.blocks, type)`: the body's plugin inlines in document order, a JSON
/// array (UTF-8) of `{ type, data, fallbackText }`. `has_type` 0 = every type (the buffer is ignored), else `(ptr, len)` is the
/// type (UTF-8, consumed).
///
/// # Safety
/// `doc` must be null or a live handle; `(ptr, len)` a buffer of `uo_alloc_bytes(len)` filled by JS (or null with 0).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_write_custom_inlines(doc: *const UoWriteDocument, ptr: *mut u8, len: usize, has_type: u32) -> *mut UoBuf {
    // SAFETY: the caller guarantees the buffer; it is consumed here.
    let t = unsafe { take_bytes(ptr, len) };
    // SAFETY: the caller guarantees the handle is null or live.
    let Some(doc) = (unsafe { doc.as_ref() }) else { return buf(NULL_HANDLE, Vec::new()) };
    let ty = if has_type == 0 {
        None
    } else {
        match utf8(&t) {
            Some(s) => Some(s),
            None => return buf(BAD_ARGUMENT, Vec::new()),
        }
    };
    let items = uo_docx::read::inspect::document_custom_inlines(&doc.opened.doc.body, ty);
    buf(OK, json_array(&items).into_bytes())
}

/// The body block a bookmark starts in (`full.bookmarks.get(name)`), or -1 when the document has no bookmark of that name
/// (`(ptr, len)` the name, UTF-8, consumed; -1 too for a name that is not UTF-8 and for a null handle). The viewer then asks the
/// layout for the block's first line (`uo_layout_block_line`).
///
/// # Safety
/// `doc` must be null or a live handle; `(ptr, len)` a buffer of `uo_alloc_bytes(len)` filled by JS (or null with 0).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_write_bookmark_block(doc: *const UoWriteDocument, ptr: *mut u8, len: usize) -> f64 {
    // SAFETY: the caller guarantees the buffer; it is consumed here.
    let name = unsafe { take_bytes(ptr, len) };
    // SAFETY: the caller guarantees the handle is null or live.
    let Some(doc) = (unsafe { doc.as_ref() }) else { return -1.0 };
    let Some(name) = utf8(&name) else { return -1.0 };
    doc.opened.doc.bookmarks.starts.get(name).map_or(-1.0, |b| b.block.to_number())
}

/// The plugin inline (`{ type, data, fallbackText }` as JSON) of each inline box, in box order: what the TS `runBoxes(full,
/// layout, (r) => r.custom)` keeps as the box's `value` (`None` for a box whose run is not found: never, the boxes are the runs').
fn inline_customs(model: DocView<'_>, boxes: &[RunBox]) -> Vec<Option<Box<str>>> {
    if boxes.is_empty() {
        return Vec::new();
    }
    let loc = uo_docx_layout::refs::Locator::new(model);
    boxes
        .iter()
        .map(|b| {
            let p = loc.story_paragraph(&b.run.story, &b.run.path)?;
            let run = p.runs.get(usize::try_from(b.run.run).ok()?)?;
            let c = run.ext().and_then(|e| e.custom.as_deref())?;
            Some(json_of(c).into_boxed_str())
        })
        .collect()
}

/// The text of the run of each link box, in box order (the TS box's `run.text`: what `udv-link-click` gives as `detail.text`;
/// empty for a box whose run is not found: never). SW-6 closed (wave B, W2).
fn link_texts(model: DocView<'_>, boxes: &[RunBox]) -> Vec<Box<[u16]>> {
    if boxes.is_empty() {
        return Vec::new();
    }
    let loc = uo_docx_layout::refs::Locator::new(model);
    boxes
        .iter()
        .map(|b| {
            let run = loc.story_paragraph(&b.run.story, &b.run.path).and_then(|p| p.runs.get(usize::try_from(b.run.run).ok()?));
            run.map_or_else(Box::default, |r| Box::from(r.text.units()))
        })
        .collect()
}

// ───────────────────────────── layouts ─────────────────────────────

/// One layout: the render view (pages and resources), the Write geometry, what the Write section
/// reads from the model (G8), the navigation, the run boxes and the annotations.
///
/// Wave 6 (L, declared): the derived data of an editor shell layout (`layout_handle_shell`) is
/// computed on first use from a snapshot of the model it was laid out over, not per keystroke: the
/// navigation, the run boxes and the annotations once per handle, the Write section per encoded page
/// (`SectionModel::page`, the same bytes). The viewer and the session's own layouts stay eager.
pub struct UoLayout {
    view: UoRenderView,
    geom: Layout,
    /// each body line's paragraph text and level, the placed objects' run names (gathered once);
    /// `None`: gathered per encoded page from `model`
    section: Option<SectionModel>,
    /// the layout id of its messages (the render view's mark has the same)
    generation: u32,
    navigation: OnceCell<Navigation>,
    links: OnceCell<Vec<RunBox>>,
    inlines: OnceCell<Vec<RunBox>>,
    /// the plugin inline of each `inlines` box as JSON (wave B, W2: `uo_layout_inline_boxes`)
    inline_customs: OnceCell<Vec<Option<Box<str>>>>,
    /// the run text of each `links` box (wave B, W2: `uo_layout_link_texts`)
    link_texts: OnceCell<Vec<Box<[u16]>>>,
    annotations: OnceCell<Annotations>,
    /// what only an editor shell layout has (wave 6, L)
    #[cfg(feature = "session")]
    shell: ShellPart,
}

/// The editor shell's part of a layout handle (wave 6, L).
#[cfg(feature = "session")]
#[derive(Default)]
struct ShellPart {
    /// the model the derived data is computed from on first use
    model: Option<Box<ModelSnapshot>>,
    /// the shell engine's lend this handle holds (its `Layout`, moved, not copied)
    lend: Option<LendTicket>,
    /// while the lent layout is back with its engine during a relayout: the rest of the render view
    rest: Option<ViewRest>,
    /// per face and per image of this layout: its bytes are the previous handle's of the same index
    /// (the same `Arc`: the viewer keeps the font key and the decoded image)
    shared: Option<SharedFlags>,
    /// after an incremental relayout over a previous handle: that handle's layout id and the pages that
    /// changed (the session patches the edit lines it built for the previous layout instead of
    /// rebuilding them)
    edit: Option<EditHint>,
}

/// Per face, per image: shared with the previous handle (wave 6, L).
#[cfg(feature = "session")]
type SharedFlags = (Box<[bool]>, Box<[bool]>);

/// What an incremental shell relayout changed against the previous handle (wave 6, L).
#[cfg(feature = "session")]
pub(crate) struct EditHint {
    pub(crate) prev_generation: u32,
    pub(crate) changed: Vec<u32>,
}

/// The model a shell layout was laid out over (wave 6, L): a shallow copy (`Arc`s and persistent
/// vectors, as LA7's `DocParts`) of the document and of the session's context story.
#[cfg(feature = "session")]
struct ModelSnapshot {
    doc: uo_docx::Document,
    ctx: Option<uo_docx::model::Story>,
}

#[cfg(feature = "session")]
impl ModelSnapshot {
    fn of(view: DocView<'_>) -> ModelSnapshot {
        ModelSnapshot { doc: view.document().clone(), ctx: view.story(&uo_docx::view::StoryRef::Context).cloned() }
    }

    fn view(&self) -> DocView<'_> {
        match &self.ctx {
            Some(story) => DocView::with_context(&self.doc, uo_docx::view::ContextView { story }),
            None => DocView::new(&self.doc),
        }
    }
}

impl UoLayout {
    /// An eager handle (the viewer, the session's own layouts): every derived value given.
    fn eager(view: UoRenderView, geom: Layout, section: SectionModel, generation: u32, laid: Derived) -> UoLayout {
        UoLayout {
            view,
            geom,
            section: Some(section),
            generation,
            navigation: OnceCell::from(laid.navigation),
            links: OnceCell::from(laid.links),
            inlines: OnceCell::from(laid.inlines),
            inline_customs: OnceCell::from(laid.inline_customs),
            link_texts: OnceCell::from(laid.link_texts),
            annotations: OnceCell::from(laid.annotations),
            #[cfg(feature = "session")]
            shell: ShellPart::default(),
        }
    }

    /// `f` over the snapshot of the model (the default value without one: never asked, an eager
    /// handle has every value).
    fn with_model<T: Default>(&self, f: impl FnOnce(DocView<'_>, &Layout) -> T) -> T {
        #[cfg(feature = "session")]
        if let Some(m) = &self.shell.model {
            return f(m.view(), &self.geom);
        }
        drop(f);
        T::default()
    }

    fn navigation(&self) -> &Navigation {
        self.navigation.get_or_init(|| self.with_model(|v, g| g.navigation(v)))
    }

    fn links(&self) -> &[RunBox] {
        self.links.get_or_init(|| self.with_model(|v, g| g.run_boxes(v, RunFilter::Links)))
    }

    fn inlines(&self) -> &[RunBox] {
        self.inlines.get_or_init(|| self.with_model(|v, g| g.run_boxes(v, RunFilter::CustomInlines)))
    }

    fn annotations(&self) -> &Annotations {
        self.annotations.get_or_init(|| self.with_model(|v, g| g.annotations(v)))
    }

    fn inline_customs(&self) -> &[Option<Box<str>>] {
        self.inline_customs.get_or_init(|| {
            let boxes = self.inlines();
            self.with_model(|v, _| inline_customs(v, boxes))
        })
    }

    fn link_texts(&self) -> &[Box<[u16]>] {
        self.link_texts.get_or_init(|| {
            let boxes = self.links();
            self.with_model(|v, _| link_texts(v, boxes))
        })
    }
}

/// The derived values of an eager handle.
struct Derived {
    navigation: Navigation,
    links: Vec<RunBox>,
    inlines: Vec<RunBox>,
    inline_customs: Vec<Option<Box<str>>>,
    link_texts: Vec<Box<[u16]>>,
    annotations: Annotations,
}

impl Derived {
    /// The derived values of `laid` over `model` (the plugin inlines' values and the link runs' texts read once, here: the
    /// handle keeps no model).
    fn of(navigation: Navigation, links: Vec<RunBox>, inlines: Vec<RunBox>, annotations: Annotations, model: DocView<'_>) -> Derived {
        let inline_customs = inline_customs(model, &inlines);
        let link_texts = link_texts(model, &links);
        Derived { navigation, links, inlines, inline_customs, link_texts, annotations }
    }
}

/// `layout_flags` bits 0–1: hyphenation 0 on, 1 off, 2 force.
pub const LAYOUT_HYPHENATION_MASK: u32 = 3;
/// bits 2–3: view 0 print, 1 web (`web_width_tw`), 2 draft.
pub const LAYOUT_VIEW_SHIFT: u32 = 2;
/// bits 4–6: tracked changes 0 default (final, no marks), 1 final, 2 simple, 3 all, 4 original.
pub const LAYOUT_REVISIONS_SHIFT: u32 = 4;
/// bit 8: the `hyph_langs` list is given (`hyphenationLanguages`).
pub const LAYOUT_HYPHENATION_LANGUAGES: u32 = 1 << 8;
/// bit 9: poll the host import `uo_host.layout_poll()` during the layout; non-zero cancels (G4).
pub const LAYOUT_CANCEL_POLL: u32 = 1 << 9;
/// bit 10 (wave 7, B, gate-O3): the frozen TS's empty theme for a package without a theme part
/// (`LayoutOptions::ts_empty_theme`): only the parity tests against the TS captures set it; the product follows Word.
pub const LAYOUT_TS_EMPTY_THEME: u32 = 1 << 10;
/// bit 11 (wave 7, merge fixer F2, round 2; ED-713): the frozen TS's PAGEREF page without the chapter numbers
/// (`LayoutOptions::ts_pageref_without_chapter`): only the parity tests against the TS captures set it; the product follows
/// Word.
pub const LAYOUT_TS_PAGEREF_WITHOUT_CHAPTER: u32 = 1 << 11;
/// bits 12–17 (wave 7c, W): the frozen TS's behaviour where Word differs (`LayoutOptions::ts_theme_tint`,
/// `ts_missing_settings_mode15`, `ts_linked_box_cell_chain`, `ts_ref_bookmarks`, `ts_hyphenation_patterns`,
/// `ts_keep_lines_within_page`): only the parity tests against the TS captures set them; the product follows Word.
pub const LAYOUT_TS_THEME_TINT: u32 = 1 << 12;
pub const LAYOUT_TS_MISSING_SETTINGS: u32 = 1 << 13;
pub const LAYOUT_TS_LINKED_CELL: u32 = 1 << 14;
pub const LAYOUT_TS_REF_BOOKMARKS: u32 = 1 << 15;
pub const LAYOUT_TS_HYPHENATION: u32 = 1 << 16;
pub const LAYOUT_TS_KEEP_LINES: u32 = 1 << 17;
/// bit 18 (WordCraft study, lines): every `ts_*` switch of the lines area (`ts_space_like_height`,
/// `ts_number_suffix_font_space`, `ts_justify_tolerance`, `ts_kinsoku_lists`, `ts_no_char_grid`, `ts_no_chars_indent`,
/// `ts_shift_return_expands`, `ts_ptab_indent_frame`, `ts_distribute_spaces_only`, `ts_default_tab_after_negative`,
/// `ts_bar_tab_counts`, `ts_no_emphasis_marks`, `ts_supsub_formula_above_24`; and the corpus rule
/// `ts_cjk_break_everywhere`): only the parity tests against the TS captures set it; the product follows Word.
pub const LAYOUT_TS_WC_LINES: u32 = 1 << 18;
/// bit 19 (WordCraft study, page): every `ts_*` switch of the page area (`ts_page_break_keeps_space_before`,
/// `ts_section_parity`, `ts_no_gutter_mirror`, `ts_page_parity_by_number`, `ts_float_anchor_first_line`,
/// `ts_float_no_reflow`, `ts_no_mirror_indents`, `ts_no_print_fold`; and the corpus rules `ts_metafile_text_unstretched`
/// and `ts_drawings`): only the parity tests against the TS captures set it; the product follows Word.
pub const LAYOUT_TS_WC_PAGE: u32 = 1 << 19;
/// bit 20 (WordCraft study, tables): every `ts_*` switch of the tables area (`ts_row_keep_any_paragraph`,
/// `ts_table_style_cell_borders`, `ts_float_table_wrap_edge`, `ts_cell_float_no_clamp`, `ts_gap_word_any_mode`,
/// `ts_tbl_style_order`, `ts_table_borders`): only the parity tests against the TS captures set it; the product follows Word.
pub const LAYOUT_TS_WC_TABLES: u32 = 1 << 20;
/// bit 21 (WordCraft study, fields): every `ts_*` switch of the fields area (`ts_symbol_font_metrics`,
/// `ts_multiple_text_height`, `ts_postscript_names`, `ts_styleref_per_page`, `ts_charset_suffix_names`,
/// `ts_field_format_switches`, `ts_list_number_language`, `ts_is_lgl`, `ts_section_pages_shared`,
/// `ts_symbol_charset_fallback`, `ts_ref_relative`, `ts_hf_formula`, `ts_east_asian_default_lang`, `ts_thai_fallback`,
/// `ts_script_fallbacks`, `ts_no_bidi`; the English hyphenation data is bit 16's `ts_hyphenation_patterns`): only the parity tests against the TS captures set it;
/// the product follows Word.
pub const LAYOUT_TS_WC_FIELDS: u32 = 1 << 21;

static GENERATION: AtomicU32 = AtomicU32::new(1);

fn layout_options(
    env: &UoWriteEnv,
    now_ms: f64,
    tz_offset_min: i32,
    flags: u32,
    web_width_tw: f64,
    lang: &[u8],
    hyph: &[u8],
) -> Option<LayoutOptions> {
    let mut o = LayoutOptions {
        clock: Clock { now_ms, tz: TimeZoneRule::Fixed { offset_min: tz_offset_min } },
        hyphenation_loaded: env.hyphenation.ids().into_iter().map(Box::<str>::from).collect(),
        ..LayoutOptions::default()
    };
    let lang = utf8(lang)?;
    if !lang.is_empty() {
        o.lang = lang.into();
    }
    o.hyphenation = match flags & LAYOUT_HYPHENATION_MASK {
        0 => Hyphenation::On,
        1 => Hyphenation::Off,
        2 => Hyphenation::Force,
        _ => return None,
    };
    o.view = match (flags >> LAYOUT_VIEW_SHIFT) & 3 {
        0 => ViewTransform::Print,
        1 => ViewTransform::Web { width_tw: web_width_tw },
        2 => ViewTransform::Draft,
        _ => return None,
    };
    let mode = match (flags >> LAYOUT_REVISIONS_SHIFT) & 7 {
        0 => None,
        1 => Some(RevisionMode::Final),
        2 => Some(RevisionMode::Simple),
        3 => Some(RevisionMode::All),
        4 => Some(RevisionMode::Original),
        _ => return None,
    };
    o.revisions = mode.map(|mode| RevisionView { mode, ..RevisionView::default() });
    if flags & LAYOUT_CANCEL_POLL != 0 {
        o.cancel_poll = Some(host::layout_poll);
    }
    o.ts_empty_theme = flags & LAYOUT_TS_EMPTY_THEME != 0; // wave 7 (B)
    o.ts_pageref_without_chapter = flags & LAYOUT_TS_PAGEREF_WITHOUT_CHAPTER != 0; // ED-713
    // wave 7c (W)
    o.ts_theme_tint = flags & LAYOUT_TS_THEME_TINT != 0;
    o.ts_missing_settings_mode15 = flags & LAYOUT_TS_MISSING_SETTINGS != 0;
    o.ts_linked_box_cell_chain = flags & LAYOUT_TS_LINKED_CELL != 0;
    o.ts_ref_bookmarks = flags & LAYOUT_TS_REF_BOOKMARKS != 0;
    o.ts_hyphenation_patterns = flags & LAYOUT_TS_HYPHENATION != 0;
    o.ts_keep_lines_within_page = flags & LAYOUT_TS_KEEP_LINES != 0;
    if flags & LAYOUT_TS_WC_LINES != 0 {
        // WordCraft study (lines): the whole area's TS rules
        o.ts_space_like_height = true;
        o.ts_number_suffix_font_space = true;
        o.ts_justify_tolerance = true;
        o.ts_kinsoku_lists = true;
        o.ts_cjk_break_everywhere = true;
        o.ts_no_char_grid = true;
        o.ts_no_chars_indent = true;
        o.ts_shift_return_expands = true;
        o.ts_ptab_indent_frame = true;
        o.ts_distribute_spaces_only = true;
        o.ts_default_tab_after_negative = true;
        o.ts_bar_tab_counts = true;
        o.ts_no_emphasis_marks = true;
        o.ts_supsub_formula_above_24 = true;
        o.ts_text_rules = true; // (the conformance corpus, text and paragraphs)
    }
    if flags & LAYOUT_TS_WC_PAGE != 0 {
        // WordCraft study (page): the whole area's TS rules
        o.ts_page_break_keeps_space_before = true;
        o.ts_metafile_text_unstretched = true;
        o.ts_section_parity = true;
        o.ts_no_gutter_mirror = true;
        o.ts_page_parity_by_number = true;
        o.ts_float_anchor_first_line = true;
        o.ts_float_no_reflow = true;
        o.ts_no_mirror_indents = true;
        o.ts_no_print_fold = true;
        o.ts_drawings = true; // (the conformance corpus, shapes and pictures)
    }
    if flags & LAYOUT_TS_WC_TABLES != 0 {
        // WordCraft study (tables): the whole area's TS rules
        o.ts_row_keep_any_paragraph = true;
        o.ts_table_style_cell_borders = true;
        o.ts_float_table_wrap_edge = true;
        o.ts_cell_float_no_clamp = true;
        o.ts_gap_word_any_mode = true;
        o.ts_tbl_style_order = true;
        o.ts_table_borders = true;
    }
    if flags & LAYOUT_TS_WC_FIELDS != 0 {
        // WordCraft study (fields): the whole area's TS rules
        o.ts_symbol_font_metrics = true;
        o.ts_multiple_text_height = true;
        o.ts_postscript_names = true;
        o.ts_styleref_per_page = true;
        o.ts_charset_suffix_names = true;
        o.ts_field_format_switches = true;
        o.ts_list_number_language = true;
        o.ts_is_lgl = true;
        o.ts_section_pages_shared = true;
        o.ts_symbol_charset_fallback = true;
        o.ts_ref_relative = true;
        o.ts_hf_formula = true;
        o.ts_east_asian_default_lang = true;
        o.ts_thai_fallback = true;
        o.ts_script_fallbacks = true;
        o.ts_no_bidi = true;
    }
    if flags & LAYOUT_HYPHENATION_LANGUAGES != 0 {
        o.hyphenation_languages = Some(utf8(hyph)?.split('\n').filter(|l| !l.is_empty()).map(Box::<str>::from).collect());
    }
    Some(o)
}

/// Lays the document out (`layoutDocument(view(full), withEmbeddedFonts(viewerProvider), options)`):
/// the handle, or null with the last error set. `now_ms`/`tz_offset_min` are the clock of the date
/// fields (the host's `Date.now()` and `-getTimezoneOffset()`); `lang` (UTF-8, empty = `pt-BR`) and
/// `hyph_langs` (`'\n'`-separated UTF-8) are consumed; `max_pages` 0 = the default limit; `generation` is the layout
/// id stamped on its page messages (0 = a counter of the module).
///
/// # Safety
/// `doc`, `env` null or live; each `(ptr, len)` a buffer of `uo_alloc_bytes(len)` filled by JS.
#[unsafe(no_mangle)]
#[allow(clippy::too_many_arguments)]
pub unsafe extern "C" fn uo_write_layout(
    doc: *const UoWriteDocument,
    env: *const UoWriteEnv,
    now_ms: f64,
    tz_offset_min: i32,
    flags: u32,
    web_width_tw: f64,
    lang_ptr: *mut u8,
    lang_len: usize,
    hyph_ptr: *mut u8,
    hyph_len: usize,
    max_pages: u32,
    generation: u32,
) -> *mut UoLayout {
    pipeline::clear_last();
    // SAFETY: the caller guarantees the buffers; both are consumed here.
    let (lang, hyph) = unsafe { (take_bytes(lang_ptr, lang_len), take_bytes(hyph_ptr, hyph_len)) };
    // SAFETY: the caller guarantees the handles are null or live.
    let (Some(doc), Some(env)) = (unsafe { doc.as_ref() }, unsafe { env.as_ref() }) else {
        pipeline::fail(&JobError::Argument("document or environment"));
        return std::ptr::null_mut();
    };
    let Some(mut o) = layout_options(env, now_ms, tz_offset_min, flags, web_width_tw, &lang, &hyph) else {
        pipeline::fail(&JobError::Argument("layout options"));
        return std::ptr::null_mut();
    };
    if max_pages > 0 {
        o.limits.max_pages = max_pages;
    }
    if let Some(v) = &doc.revisions {
        o.revisions = Some(v.clone()); // gate W5: the editor's view (uo_write_document_revision_view)
    }
    let p: Arc<dyn FontProvider> = match provider(&env.fonts, PolicyName::Viewer) {
        Ok(p) => Arc::from(p),
        Err(_) => {
            pipeline::fail(&JobError::Argument("font policy"));
            return std::ptr::null_mut();
        }
    };
    let cache = Arc::clone(env.fonts.cache());
    let job = LayoutJob {
        provider: p,
        cache: &cache,
        ledger: Some(env.fonts.ledger()),
        hyphenation: &env.hyphenation,
        options: &o,
        cancel: None,
        run_boxes: true,
    };
    match pipeline::lay_out(&doc.opened, &job) {
        Ok(laid) => {
            let mut geom = laid.layout;
            // the viewer reads the paragraphs of `this.full`, not of the view transform (the Web
            // view keeps the blocks): the model as opened
            let model = DocView::new(&doc.opened.doc);
            let section = SectionModel::new(model, &geom);
            let annotations = geom.annotations(model);
            let pages = pipeline::take_pages(&mut geom);
            let res = std::mem::take(&mut geom.resources);
            let generation = if generation == 0 { GENERATION.fetch_add(1, Ordering::Relaxed) } else { generation };
            let mut view = RenderView::new(generation, res, pages);
            if env.phone {
                view.limits.max_fx_px = view.limits.max_fx_px.min(PHONE_MAX_FX_PX);
            }
            let derived = Derived::of(laid.navigation, laid.links, laid.inlines, annotations, model);
            Box::into_raw(Box::new(UoLayout::eager(view_handle(view), geom, section, generation, derived)))
        }
        Err(e) => {
            pipeline::fail(&e);
            std::ptr::null_mut()
        }
    }
}

/// # Safety
/// `l` must be null or a live handle, released only once (its view goes with it).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_free(l: *mut UoLayout) {
    if !l.is_null() {
        // SAFETY: the caller guarantees `l` came from uo_write_layout and is released once.
        drop(unsafe { Box::from_raw(l) });
    }
}

/// # Safety
/// `l` must be null or live.
unsafe fn layout_ref<'a>(l: *const UoLayout) -> Option<&'a UoLayout> {
    // SAFETY: the caller guarantees `l` is null or live.
    unsafe { l.as_ref() }
}

/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_page_count(l: *const UoLayout) -> usize {
    // SAFETY: forwarded.
    unsafe { layout_ref(l) }.map_or(0, |l| view_of(&l.view).page_count())
}

/// The render view of the layout, for the `uo_render_*` paint exports: **borrowed** — valid until the
/// layout is freed, never given to `uo_render_view_free`.
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_view(l: *mut UoLayout) -> *mut UoRenderView {
    // SAFETY: the caller guarantees `l` is null or live.
    unsafe { l.as_mut() }.map_or(std::ptr::null_mut(), |l| &raw mut l.view)
}

/// The message of page `i` for the canvas painter: uo-render's page message (items, resource
/// deltas since the last page this layout encoded, hints) with the **Write section** as its `app`
/// (G8; uo-docx-layout `Layout::encode_page`). Status 6 past the last page, 10 when it does not
/// encode (render.rs codes).
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_encode_page(l: *mut UoLayout, page: usize) -> *mut UoBuf {
    // SAFETY: the caller guarantees `l` is null or live.
    let Some(l) = (unsafe { l.as_mut() }) else { return buf(NULL_HANDLE, Vec::new()) };
    // wave 6 (L): a shell layout gathers the model side of this page alone (the same bytes)
    let lazy;
    let section = match &l.section {
        Some(s) => s,
        None => {
            lazy = l.with_model(|v, g| SectionModel::page(v, g, page));
            &lazy
        }
    };
    let app = match l.geom.write_section(page, section, l.generation) {
        Ok(a) => a,
        Err(SectionError::NoPage) => return buf(NO_PAGE, Vec::new()),
        Err(_) => return buf(NOT_ENCODED, Vec::new()),
    };
    // the view carries the section for this one encoding (encoded on demand, never kept)
    let v = view_of_mut(&mut l.view);
    if v.set_app(page, app.0).is_err() {
        return buf(NO_PAGE, Vec::new());
    }
    let mut out = Vec::new();
    let r = v.encode_page(page, &mut out);
    let _ = v.set_app(page, Vec::new());
    match r {
        Ok(()) => buf(OK, out),
        Err(uo_render::ViewError::NoPage) => buf(NO_PAGE, Vec::new()),
        Err(_) => buf(NOT_ENCODED, Vec::new()),
    }
}

/// The viewer's annotations (`collectAnnotations(full, layout)`): the comments with the
/// rectangles of their text, in reading order, and the headings of the outline pane.
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_annotations(l: *const UoLayout) -> *mut UoBuf {
    // SAFETY: forwarded.
    let Some(l) = (unsafe { layout_ref(l) }) else { return buf(NULL_HANDLE, Vec::new()) };
    let a = l.annotations();
    let mut o = Out::default();
    o.u32(a.comments.len());
    for c in &a.comments {
        o.f64(c.id);
        match &c.author {
            Some(au) => {
                o.u8(1);
                units(&mut o, au);
            }
            None => {
                o.u8(0);
            }
        }
        units(&mut o, &c.text);
        o.u32(c.rects.len());
        for r in &c.rects {
            o.u32(usize::try_from(r.page).unwrap_or(usize::MAX)).f64(r.x).f64(r.y).f64(r.w).f64(r.h);
        }
    }
    o.u32(a.headings.len());
    for h in &a.headings {
        o.f64(h.level).u32(usize::try_from(h.page).unwrap_or(usize::MAX)).f64(h.y);
        units(&mut o, &h.text);
    }
    buf(OK, o.0)
}

/// Size, section, displayed number and header/footer item count of a page.
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_page_info(l: *const UoLayout, page: usize) -> *mut UoBuf {
    // SAFETY: forwarded.
    let Some(l) = (unsafe { layout_ref(l) }) else { return buf(NULL_HANDLE, Vec::new()) };
    let (Some(p), Some(g)) = (view_of(&l.view).page(page), l.geom.pages.get(page)) else { return buf(NO_PAGE, Vec::new()) };
    let mut o = Out::default();
    o.f64(p.w).f64(p.h).u32(usize::try_from(g.section).unwrap_or(usize::MAX)).f64(g.number);
    o.bytes(&g.hf_items.map_or(-1, |n| i32::try_from(n).unwrap_or(i32::MAX)).to_le_bytes());
    buf(OK, o.0)
}

/// The size and the background colour of every page: `n u32`, then per page `w f64, h f64`, `has_background u8` and,
/// when 1, the colour string. The page heads the viewer reads of all pages at once (`applyZoom`), so the items of a
/// page need decoding only when it paints.
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_page_heads(l: *const UoLayout) -> *mut UoBuf {
    // SAFETY: forwarded.
    let Some(l) = (unsafe { layout_ref(l) }) else { return buf(NULL_HANDLE, Vec::new()) };
    let view = view_of(&l.view);
    let mut o = Out::default();
    o.u32(view.pages().len());
    for p in view.pages() {
        o.f64(p.w).f64(p.h);
        match p.background {
            Some(sym) => {
                o.u8(1);
                units(&mut o, view.resources().symbols.get(sym));
            }
            None => {
                o.u8(0);
            }
        }
    }
    buf(OK, o.0)
}

fn units(o: &mut Out, u: &[u16]) {
    o.u32(u.len());
    for c in u {
        o.bytes(&c.to_le_bytes());
    }
}

/// The links (rectangles in points, URI or destination) and the outline of the layout:
/// `pdfNavigation(full, layout)`.
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_navigation(l: *const UoLayout) -> *mut UoBuf {
    // SAFETY: forwarded.
    let Some(l) = (unsafe { layout_ref(l) }) else { return buf(NULL_HANDLE, Vec::new()) };
    let n = l.navigation();
    let mut o = Out::default();
    o.u32(n.links.len());
    for pl in &n.links {
        let k = &pl.link;
        o.u32(usize::try_from(pl.page).unwrap_or(usize::MAX)).f64(k.x_pt).f64(k.y_top_pt).f64(k.w_pt).f64(k.h_pt);
        match &k.target {
            LinkTarget::Uri(u) => {
                o.u8(0);
                units(&mut o, u);
            }
            LinkTarget::Dest { page_index, dest_top_pt } => {
                o.u8(1).u32(usize::try_from(*page_index).unwrap_or(usize::MAX)).f64(*dest_top_pt);
            }
        }
    }
    o.u32(n.outline.len());
    for e in &n.outline {
        o.u32(usize::try_from(e.level).unwrap_or(usize::MAX)).u32(usize::try_from(e.page_index).unwrap_or(usize::MAX)).f64(e.top_pt);
        units(&mut o, &e.title);
    }
    buf(OK, o.0)
}

/// `runBoxes`: `filter` 0 = links, 1 = plugin inlines (twips).
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_run_boxes(l: *const UoLayout, filter: u32) -> *mut UoBuf {
    // SAFETY: forwarded.
    let Some(l) = (unsafe { layout_ref(l) }) else { return buf(NULL_HANDLE, Vec::new()) };
    let boxes = match filter {
        0 => l.links(),
        1 => l.inlines(),
        _ => return buf(BAD_ARGUMENT, Vec::new()),
    };
    let mut o = Out::default();
    o.u32(boxes.len());
    for b in boxes {
        o.u32(usize::try_from(b.page).unwrap_or(usize::MAX)).f64(b.x).f64(b.y).f64(b.w).f64(b.h).f64(b.baseline);
        units(&mut o, &b.value);
    }
    buf(OK, o.0)
}

/// The text of the run of each link box (`uo_layout_run_boxes(l, 0)` order): `n u32` then each string (UTF-16), the TS box's
/// `run.text` that `udv-link-click` gives as `detail.text` (wave B, W2; SW-6 closed).
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_link_texts(l: *const UoLayout) -> *mut UoBuf {
    // SAFETY: forwarded.
    let Some(l) = (unsafe { layout_ref(l) }) else { return buf(NULL_HANDLE, Vec::new()) };
    let texts = l.link_texts();
    let mut o = Out::default();
    o.u32(texts.len());
    for t in texts {
        units(&mut o, t);
    }
    buf(OK, o.0)
}

/// `blockLine(layout, block)`: the page and top of the first line of body block `block`.
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_block_line(l: *const UoLayout, block: f64) -> *mut UoBuf {
    // SAFETY: forwarded.
    let Some(l) = (unsafe { layout_ref(l) }) else { return buf(NULL_HANDLE, Vec::new()) };
    match uo_docx_layout::navigation::block_line(&l.geom, block) {
        Some((page, y)) => {
            let mut o = Out::default();
            o.u32(usize::try_from(page).unwrap_or(usize::MAX)).f64(y);
            buf(OK, o.0)
        }
        None => buf(NONE, Vec::new()),
    }
}

/// `paintCustomInlines`' `run0` lookup for a plugin inline's box (uo-docx-layout `Layout::custom_inline_face`, read here over
/// the render view the layout's pages and resources moved into): the first glyph run within 400 twips of the baseline with a
/// glyph inside the box, its face, size and colour; without one the run's `szHalfPt / 2` (22 when absent) and `color`
/// (`'000000'`).
fn inline_face(view: &RenderView, b: &RunBox) -> (Option<uo_render::FaceId>, f64, Vec<u16>) {
    use uo_jsnum::math as jm;
    let run0 = view.page(b.page as usize).and_then(|p| {
        let list = &p.list;
        list.items.iter().find_map(|it| match *it {
            uo_render::types::Item::Glyphs { face, color, size_pt, y, glyphs, .. }
                if jm::abs(y - b.baseline) < 400.0 && list.glyphs_of(glyphs).any(|(_, gx, _)| gx >= b.x - 0.5 && gx < b.x + b.w) =>
            {
                Some((face, color, size_pt))
            }
            _ => None,
        })
    });
    match run0 {
        Some((face, color, size_pt)) => (Some(face), size_pt, view.resources().sym(color).to_vec()),
        None => {
            let half = match b.props.sz_half_pt {
                Some(uo_docx::js::JsNumber::Num(v)) => v,
                _ => 22.0,
            };
            let color = b.props.color.as_deref().unwrap_or("000000").encode_utf16().collect();
            (None, half / 2.0, color)
        }
    }
}

/// The plugin inlines' boxes with what their renderers need (wave B, W2: `paintCustomInlines` and `udv-inline-click` of
/// `<universal-document-viewer engine="rust">`, SW-7), a JSON array (UTF-8): `{ page, x, y, w, h, baseline, value, props, face,
/// sizePt, color }` per box in `runBoxes` order (twips): `value` the plugin inline (`{ type, data, fallbackText }`), `props` the
/// run's properties (the renderer's `props`), `face` the index of the glyph run's face in the layout's faces (-1 without a glyph
/// run over the box), `sizePt` and `color` as [`inline_face`] reads them.
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_inline_boxes(l: *const UoLayout) -> *mut UoBuf {
    use uo_jsnum::json::{push_number, push_string_utf16};
    // SAFETY: forwarded.
    let Some(l) = (unsafe { layout_ref(l) }) else { return buf(NULL_HANDLE, Vec::new()) };
    let boxes = l.inlines();
    let customs = l.inline_customs();
    let view = view_of(&l.view);
    let mut out = String::from("[");
    for (i, b) in boxes.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        let (face, size_pt, color) = inline_face(view, b);
        for (k, v) in [
            ("{\"page\":", f64::from(b.page)),
            (",\"x\":", b.x),
            (",\"y\":", b.y),
            (",\"w\":", b.w),
            (",\"h\":", b.h),
            (",\"baseline\":", b.baseline),
        ] {
            out.push_str(k);
            push_number(&mut out, v);
        }
        out.push_str(",\"value\":");
        out.push_str(customs.get(i).and_then(Option::as_deref).unwrap_or("null"));
        out.push_str(",\"props\":");
        out.push_str(&json_of(&*b.props));
        out.push_str(",\"face\":");
        push_number(&mut out, face.and_then(|f| u32::try_from(f.index()).ok()).map_or(-1.0, f64::from));
        out.push_str(",\"sizePt\":");
        push_number(&mut out, size_pt);
        out.push_str(",\"color\":");
        push_string_utf16(&mut out, &color);
        out.push('}');
    }
    out.push(']');
    buf(OK, out.into_bytes())
}

/// The `measureText(text)` a plugin renderer gets (uo-docx-layout `Layout::measure_text`, over the render view's faces): the
/// advances of `text`'s code points in face `face` at `size_pt` (`advanceWidth(glyphId(cp)) * sizePt * 20 / (unitsPerEm ||
/// 1000)`, twips), or `text.length * sizePt * 10` when `face` is -1 or has no parsed font. `(ptr, len)` is the text (UTF-8,
/// consumed); a null handle or a text that is not UTF-8 answers NaN.
///
/// # Safety
/// `l` must be null or a live handle; `(ptr, len)` a buffer of `uo_alloc_bytes(len)` filled by JS (or null with 0).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_measure_text(l: *const UoLayout, face: i32, size_pt: f64, ptr: *mut u8, len: usize) -> f64 {
    // SAFETY: the caller guarantees the buffer; it is consumed here.
    let text = unsafe { take_bytes(ptr, len) };
    // SAFETY: forwarded.
    let Some(l) = (unsafe { layout_ref(l) }) else { return f64::NAN };
    let Some(text) = utf8(&text) else { return f64::NAN };
    let font = usize::try_from(face)
        .ok()
        .and_then(uo_render::FaceId::from_index)
        .and_then(|f| view_of(&l.view).resources().face(f))
        .and_then(|f| f.face.as_ref());
    let Some(font) = font else {
        return f64::from(u32::try_from(text.encode_utf16().count()).unwrap_or(u32::MAX)) * size_pt * 10.0;
    };
    let upm = font.metrics().units_per_em;
    let upm = if upm == 0 { 1000.0 } else { f64::from(upm) };
    let mut w = 0.0;
    for ch in text.chars() {
        w += (f64::from(font.advance_width(font.glyph_id(u32::from(ch)))) * size_pt * 20.0) / upm;
    }
    w
}

/// The layout's warnings (UTF-8 lines, the TS `Set` order).
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_warnings(l: *const UoLayout) -> *mut UoBuf {
    // SAFETY: forwarded.
    let Some(l) = (unsafe { layout_ref(l) }) else { return buf(NULL_HANDLE, Vec::new()) };
    buf(OK, l.geom.warnings.iter().map(|w| &**w).collect::<Vec<_>>().join("\n").into_bytes())
}

/// The faces the provider did not have during this layout (`family\tbold\titalic` lines).
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_missing_faces(l: *const UoLayout) -> *mut UoBuf {
    // SAFETY: forwarded.
    let Some(l) = (unsafe { layout_ref(l) }) else { return buf(NULL_HANDLE, Vec::new()) };
    let mut s = String::new();
    for f in &l.geom.missing_faces {
        s.push_str(&format!("{}\t{}\t{}\n", f.family, u8::from(f.bold), u8::from(f.italic)));
    }
    buf(OK, s.into_bytes())
}

/// A copy of the file of face `face` of the layout (for the browser's `FontFace`: the document's
/// embedded fonts are known only here). Status 8 when the face has no file.
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_face_bytes(l: *const UoLayout, face: usize) -> *mut UoBuf {
    // SAFETY: forwarded.
    let Some(l) = (unsafe { layout_ref(l) }) else { return buf(NULL_HANDLE, Vec::new()) };
    match view_of(&l.view).resources().faces.get(face) {
        Some(f) => f.bytes.as_ref().map_or_else(|| buf(NO_RESOURCE, Vec::new()), |b| buf(OK, b.to_vec())),
        None => buf(NO_PAGE, Vec::new()),
    }
}

/// A copy of the bytes of image `image` of the layout.
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_image_bytes(l: *const UoLayout, image: usize) -> *mut UoBuf {
    // SAFETY: forwarded.
    let Some(l) = (unsafe { layout_ref(l) }) else { return buf(NULL_HANDLE, Vec::new()) };
    match view_of(&l.view).resources().images.get(image) {
        Some(im) => buf(OK, im.bytes.to_vec()),
        None => buf(NO_PAGE, Vec::new()),
    }
}

/// A copy of the SVG version of image `image` of the layout (the vector the viewer paints in place
/// of the raster when the document has one). Status 8 when the image has no SVG, 6 for an unknown
/// index.
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_image_svg(l: *const UoLayout, image: usize) -> *mut UoBuf {
    // SAFETY: forwarded.
    let Some(l) = (unsafe { layout_ref(l) }) else { return buf(NULL_HANDLE, Vec::new()) };
    match view_of(&l.view).resources().images.get(image) {
        Some(im) => im.svg.as_ref().map_or_else(|| buf(NO_RESOURCE, Vec::new()), |b| buf(OK, b.to_vec())),
        None => buf(NO_PAGE, Vec::new()),
    }
}

/// Image `image` of the layout decoded by uo-image (`decodeRaster`: PNG, GIF, BMP, TIFF) at the target's
/// limits: `width u32, height u32` (little endian) then the RGBA8 rows. Status 8 when the decoder refuses the
/// bytes (JPEG, a metafile, malformed, over the limits), 6 for an unknown index.
///
/// Wave 7 (F2): the editor's fallback when the browser refuses a raster — the TS editor's `decodeImage` catches
/// `createImageBitmap` and decodes with the engine's `decodeRaster` (a truncated PNG: `pictures.docx`), so its
/// picture paints and prints; the viewer has no such fallback (neither does the TS viewer).
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_image_rgba(l: *const UoLayout, image: usize) -> *mut UoBuf {
    // SAFETY: forwarded.
    let Some(l) = (unsafe { layout_ref(l) }) else { return buf(NULL_HANDLE, Vec::new()) };
    let Some(im) = view_of(&l.view).resources().images.get(image) else { return buf(NO_PAGE, Vec::new()) };
    match uo_image::decode_raster(&im.bytes, &uo_image::ImageLimits::DEFAULT) {
        Ok(r) => {
            let mut out = Vec::new();
            if out.try_reserve_exact(8 + r.data.len()).is_err() {
                return buf(NO_RESOURCE, Vec::new());
            }
            out.extend_from_slice(&r.width.to_le_bytes());
            out.extend_from_slice(&r.height.to_le_bytes());
            out.extend_from_slice(&r.data);
            buf(OK, out)
        }
        Err(_) => buf(NO_RESOURCE, Vec::new()),
    }
}

/// `uo_layout_pdf` flags: compress the content streams.
pub const PDF_COMPRESS: u32 = 1;
/// `uo_layout_pdf` flags: an untrusted document (lower effect and image caps).
pub const PDF_UNTRUSTED: u32 = 2;

#[cfg(target_arch = "wasm32")]
mod host {
    #[link(wasm_import_module = "uo_host")]
    unsafe extern "C" {
        /// Copies `len` bytes at `ptr` of this module's memory; 0 = go on.
        fn pdf_chunk(ptr: *const u8, len: usize) -> i32;
        /// 0 = go on, non-zero cancels the layout (G4); calls nothing back.
        #[link_name = "layout_poll"]
        fn layout_poll_import() -> i32;
    }

    pub(super) fn layout_poll() -> bool {
        // SAFETY: no arguments; the import calls nothing back into the module.
        unsafe { layout_poll_import() != 0 }
    }

    pub(super) fn chunk(b: &[u8]) -> bool {
        // SAFETY: the import reads `b.len()` bytes at `b.as_ptr()` of this module's memory during
        // the call (the contract above: it copies them and calls nothing back into the module).
        unsafe { pdf_chunk(b.as_ptr(), b.len()) == 0 }
    }
}

/// The native stand-in of the host import (tests): a per-thread callback.
#[cfg(not(target_arch = "wasm32"))]
pub mod host {
    use std::cell::RefCell;

    type Sink = Box<dyn FnMut(&[u8]) -> bool>;

    thread_local! {
        static SINK: RefCell<Option<Sink>> = const { RefCell::new(None) };
    }

    /// Where the chunks of `uo_layout_pdf` go on this thread (`None`: dropped).
    pub fn set_pdf_sink(f: Option<Sink>) {
        SINK.with(|s| *s.borrow_mut() = f);
    }

    pub(super) fn chunk(b: &[u8]) -> bool {
        SINK.with(|s| s.borrow_mut().as_mut().is_none_or(|f| f(b)))
    }

    type Poll = Box<dyn FnMut() -> bool>;

    thread_local! {
        static POLL: RefCell<Option<Poll>> = const { RefCell::new(None) };
    }

    /// The answer of `uo_host.layout_poll` on this thread (`None`: never cancels); `true` cancels (G4).
    pub fn set_layout_poll(f: Option<Poll>) {
        POLL.with(|p| *p.borrow_mut() = f);
    }

    pub(super) fn layout_poll() -> bool {
        POLL.with(|p| p.borrow_mut().as_mut().is_some_and(|f| f()))
    }
}

/// The PDF of the layout (`renderPdf(layout, { navigation })`), streamed to the host in chunks (see
/// the module documentation): the bytes written, or `-code` (`pipeline::code`; the last error says more).
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_pdf(l: *const UoLayout, flags: u32, chunk: usize) -> f64 {
    pipeline::clear_last();
    // SAFETY: forwarded.
    let Some(l) = (unsafe { layout_ref(l) }) else { return -f64::from(pipeline::fail(&JobError::Argument("layout"))) };
    let trust = if flags & PDF_UNTRUSTED != 0 { Trust::Untrusted } else { Trust::Trusted };
    let o = pipeline::pdf_options(flags & PDF_COMPRESS != 0, trust, None);
    let size = if chunk == 0 { 1 << 20 } else { chunk };
    let mut total: u64 = 0;
    let sink = ChunkedSink::new(size, |c: Vec<u8>| {
        total += u64::try_from(c.len()).unwrap_or(u64::MAX);
        if host::chunk(&c) { Ok(()) } else { Err(PdfError::Sink) }
    });
    let v = view_of(&l.view);
    let r = uo_pdf::render_pdf_to(v.pages(), v.resources(), Some(l.navigation()), &o, sink).and_then(ChunkedSink::finish);
    match r {
        #[allow(clippy::cast_precision_loss, reason = "a file under the 256 MiB wasm32 output limit is exact in an f64")]
        Ok(_) => total as f64,
        Err(e) => -f64::from(pipeline::fail(&JobError::from(e))),
    }
}

// ───────────────────────────── the PDF page by page (gate W5) ─────────────────────────────
//
// `uo_layout_pdf` in steps, so the host can stop between two pages and report progress: a synchronous wasm call
// cannot see an `AbortSignal`, but the host's event loop runs between two steps. `uo_layout_pdf_begin(layout, flags,
// chunk)` makes the job (null on a bad argument), `uo_pdf_job_step(job, layout)` paints the next page (answer: the
// pages done, or `-code`), `uo_pdf_job_finish(job, layout)` writes the rest and frees the job (answer as
// `uo_layout_pdf`), `uo_pdf_job_free` drops a job that is not finished. The chunks go to `uo_host.pdf_chunk` during
// the steps and the finish, as in `uo_layout_pdf`; the bytes are the same. Every call takes the layout the job was
// made from (checked: the same handle and generation), alive and unchanged.

type HostChunks = Box<dyn FnMut(Vec<u8>) -> uo_pdf::Result<()>>;

/// A PDF being written page by page (gate W5).
pub struct UoPdfJob {
    render: uo_pdf::PdfRender<ChunkedSink<HostChunks>>,
    layout: *const UoLayout,
    generation: u32,
    total: std::rc::Rc<std::cell::Cell<u64>>,
}

impl UoPdfJob {
    fn layout_of<'a>(&self, l: *const UoLayout) -> Result<&'a UoLayout, JobError> {
        // SAFETY: forwarded from the caller (null or a live handle).
        match unsafe { layout_ref(l) } {
            Some(r) if std::ptr::eq(l, self.layout) && r.generation == self.generation => Ok(r),
            _ => Err(JobError::Argument("layout (not the one of the PDF job)")),
        }
    }
}

/// A PDF job over layout `l` (`uo_layout_pdf`'s `flags` and `chunk`); null when `l` is null.
///
/// # Safety
/// `l` must be null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_pdf_begin(l: *const UoLayout, flags: u32, chunk: usize) -> *mut UoPdfJob {
    pipeline::clear_last();
    // SAFETY: forwarded.
    let Some(lr) = (unsafe { layout_ref(l) }) else {
        pipeline::fail(&JobError::Argument("layout"));
        return std::ptr::null_mut();
    };
    let trust = if flags & PDF_UNTRUSTED != 0 { Trust::Untrusted } else { Trust::Trusted };
    let o = pipeline::pdf_options(flags & PDF_COMPRESS != 0, trust, None);
    let size = if chunk == 0 { 1 << 20 } else { chunk };
    let total = std::rc::Rc::new(std::cell::Cell::new(0u64));
    let counted = std::rc::Rc::clone(&total);
    let on_chunk: HostChunks = Box::new(move |c: Vec<u8>| {
        counted.set(counted.get().saturating_add(u64::try_from(c.len()).unwrap_or(u64::MAX)));
        if host::chunk(&c) { Ok(()) } else { Err(PdfError::Sink) }
    });
    let v = view_of(&lr.view);
    let render = uo_pdf::PdfRender::new(v.pages(), Some(lr.navigation()), &o, ChunkedSink::new(size, on_chunk));
    Box::into_raw(Box::new(UoPdfJob { render, layout: l, generation: lr.generation, total }))
}

/// The pages of the job's file (0 for a null job).
///
/// # Safety
/// `job` must be null or a live job.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_pdf_job_pages(job: *const UoPdfJob) -> u32 {
    // SAFETY: the caller guarantees `job` is null or live.
    unsafe { job.as_ref() }.map_or(0, |j| u32::try_from(j.render.page_count()).unwrap_or(u32::MAX))
}

/// Paints the next page of the job: the pages done, or `-code` (the job is spent then; free it).
///
/// # Safety
/// `job` must be null or a live job; `l` null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_pdf_job_step(job: *mut UoPdfJob, l: *const UoLayout) -> i32 {
    pipeline::clear_last();
    // SAFETY: the caller guarantees `job` is null or live.
    let Some(j) = (unsafe { job.as_mut() }) else { return -pipeline::fail(&JobError::Argument("PDF job")) };
    let lr = match j.layout_of(l) {
        Ok(r) => r,
        Err(e) => return -pipeline::fail(&e),
    };
    let v = view_of(&lr.view);
    match j.render.render_next(v.pages(), v.resources(), Some(lr.navigation())) {
        Ok(()) => i32::try_from(j.render.pages_done()).unwrap_or(i32::MAX),
        Err(e) => -pipeline::fail(&JobError::from(e)),
    }
}

/// Writes the rest of the file (every page must be done) and frees the job: the bytes written, or `-code`.
///
/// # Safety
/// `job` must be null or a live job, released by this call; `l` null or a live handle.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_pdf_job_finish(job: *mut UoPdfJob, l: *const UoLayout) -> f64 {
    pipeline::clear_last();
    if job.is_null() {
        return -f64::from(pipeline::fail(&JobError::Argument("PDF job")));
    }
    // SAFETY: the caller guarantees `job` came from uo_layout_pdf_begin and is released once (here).
    let j = unsafe { Box::from_raw(job) };
    let lr = match j.layout_of(l) {
        Ok(r) => r,
        Err(e) => return -f64::from(pipeline::fail(&e)),
    };
    let UoPdfJob { render, total, .. } = *j;
    match render.finish(Some(lr.navigation())).and_then(ChunkedSink::finish) {
        #[allow(clippy::cast_precision_loss, reason = "a file under the 256 MiB wasm32 output limit is exact in an f64")]
        Ok(_) => total.get() as f64,
        Err(e) => -f64::from(pipeline::fail(&JobError::from(e))),
    }
}

/// Drops a job that will not be finished (an abort); null is ignored.
///
/// # Safety
/// `job` must be null or a live job, released once.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_pdf_job_free(job: *mut UoPdfJob) {
    if !job.is_null() {
        // SAFETY: the caller guarantees `job` came from uo_layout_pdf_begin and is released once.
        drop(unsafe { Box::from_raw(job) });
    }
}

// ───────────────────────────── the session's layouts (milestone 2) ─────────────────────────────
//
// Additive helpers for `src/session` (feature `session`): the layout handle of a session's layout is
// a `UoLayout` like the viewer's, so every `uo_layout_*` / `uo_render_*` export works on it. Note for
// the orchestrator: `layout_handle` repeats the success branch of `uo_write_layout` (dedupe later).

/// The layout handle of `laid` over `model` (the success branch of [`uo_write_layout`]).
#[cfg(feature = "session")]
pub(crate) fn layout_handle(laid: pipeline::LaidOut, model: DocView<'_>, phone: bool, generation: u32) -> UoLayout {
    let mut geom = laid.layout;
    let section = SectionModel::new(model, &geom);
    let annotations = geom.annotations(model);
    let pages = pipeline::take_pages(&mut geom);
    let res = std::mem::take(&mut geom.resources);
    let generation = if generation == 0 { GENERATION.fetch_add(1, Ordering::Relaxed) } else { generation };
    let mut view = RenderView::new(generation, res, pages);
    if phone {
        view.limits.max_fx_px = view.limits.max_fx_px.min(PHONE_MAX_FX_PX);
    }
    UoLayout::eager(
        view_handle(view),
        geom,
        section,
        generation,
        Derived::of(laid.navigation, laid.links, laid.inlines, annotations, model),
    )
}

/// The layout handle of the editor shell's relayout (wave 6, L; additive, declared): `layout` over
/// `model` with the derived data computed on first use from a snapshot of `model` (`UoLayout`'s
/// documentation), so a keystroke no longer walks the whole layout for the navigation, the run boxes,
/// the annotations and the Write section of every page.
#[cfg(feature = "session")]
pub(crate) fn layout_handle_shell(mut geom: Layout, model: DocView<'_>, phone: bool, lend: Option<LendTicket>) -> UoLayout {
    let pages = pipeline::take_pages(&mut geom);
    let res = std::mem::take(&mut geom.resources);
    let generation = GENERATION.fetch_add(1, Ordering::Relaxed);
    let mut view = RenderView::new(generation, res, pages);
    if phone {
        view.limits.max_fx_px = view.limits.max_fx_px.min(PHONE_MAX_FX_PX);
    }
    UoLayout {
        view: view_handle(view),
        geom,
        section: None,
        generation,
        navigation: OnceCell::new(),
        links: OnceCell::new(),
        inlines: OnceCell::new(),
        inline_customs: OnceCell::new(),
        link_texts: OnceCell::new(),
        annotations: OnceCell::new(),
        shell: ShellPart { model: Some(Box::new(ModelSnapshot::of(model))), lend, ..ShellPart::default() },
    }
}

/// The hint of an incremental shell relayout (wave 6, L).
#[cfg(feature = "session")]
pub(crate) fn layout_edit_hint(l: &UoLayout) -> Option<&EditHint> {
    l.shell.edit.as_ref()
}

#[cfg(feature = "session")]
pub(crate) fn layout_set_edit_hint(l: &mut UoLayout, hint: EditHint) {
    l.shell.edit = Some(hint);
}

/// The lend of its shell engine's result `l` holds (wave 6, L).
#[cfg(feature = "session")]
pub(crate) fn layout_lend(l: &UoLayout) -> Option<LendTicket> {
    l.shell.lend
}

/// The face and image bytes of `l` (`Arc` clones: they keep the allocations alive while a relayout
/// compares them with its result's, so a pointer is never another allocation's).
#[cfg(feature = "session")]
pub(crate) type ResourceBytes = (Vec<Option<Arc<[u8]>>>, Vec<Arc<[u8]>>);

#[cfg(feature = "session")]
pub(crate) fn layout_resource_bytes(l: &UoLayout) -> ResourceBytes {
    let r = view_of(&l.view).resources();
    (r.faces.iter().map(|f| f.bytes.clone()).collect(), r.images.iter().map(|i| Arc::clone(&i.bytes)).collect())
}

/// Marks, per face and image of `l`, whether its bytes are `old`'s of the same index (the same `Arc`).
#[cfg(feature = "session")]
pub(crate) fn layout_set_shared(l: &mut UoLayout, old: &ResourceBytes) {
    let r = view_of(&l.view).resources();
    let faces = r
        .faces
        .iter()
        .enumerate()
        .map(|(i, f)| match (f.bytes.as_ref(), old.0.get(i).and_then(Option::as_ref)) {
            (Some(a), Some(b)) => Arc::ptr_eq(a, b),
            _ => false,
        })
        .collect();
    let images = r.images.iter().enumerate().map(|(i, im)| old.1.get(i).is_some_and(|b| Arc::ptr_eq(&im.bytes, b))).collect();
    l.shell.shared = Some((faces, images));
}

/// Takes the lent `Layout` out of `l` to give it back to its engine (the pages and the resources out of
/// the render view, the geometry); the rest of the view stays in `l` for [`layout_relend`]. `None`
/// (and `l` untouched) when `l` holds no lend.
#[cfg(feature = "session")]
pub(crate) fn layout_take_lent(l: &mut UoLayout) -> Option<(LendTicket, Layout)> {
    let t = l.shell.lend?;
    let v = std::mem::replace(view_of_mut(&mut l.view), RenderView::from_messages(0));
    let (res, pages, rest) = match v.into_parts() {
        Ok(p) => p,
        Err(v) => {
            *view_of_mut(&mut l.view) = *v;
            return None;
        }
    };
    if pages.len() != l.geom.pages.len() {
        *view_of_mut(&mut l.view) = RenderView::from_parts(res, pages, rest);
        return None;
    }
    let mut geom = std::mem::take(&mut l.geom);
    for (lp, p) in geom.pages.iter_mut().zip(pages) {
        lp.page = p;
    }
    geom.resources = res;
    l.shell.lend = None;
    l.shell.rest = Some(rest);
    Some((t, geom))
}

/// `l` as it was before [`layout_take_lent`], over `layout` (a failed relayout did not consume it); `l`
/// owns it now (the engine kept nothing). Dropped when `l` has no view to rebuild.
#[cfg(feature = "session")]
pub(crate) fn layout_relend(l: &mut UoLayout, mut layout: Layout) {
    let Some(rest) = l.shell.rest.take() else { return };
    let pages = pipeline::take_pages(&mut layout);
    let res = std::mem::take(&mut layout.resources);
    *view_of_mut(&mut l.view) = RenderView::from_parts(res, pages, rest);
    l.geom = layout;
}

/// After a relayout consumed the layout [`layout_take_lent`] took: `l` is STALE — no pages, no lines, no
/// derived data, a new layout id (no cache keyed by the old one answers for it); every export answers
/// as for an empty layout (a status, never a panic).
#[cfg(feature = "session")]
pub(crate) fn layout_make_stale(l: &mut UoLayout) {
    l.shell = ShellPart::default();
    l.section = None;
    l.navigation = OnceCell::new();
    l.links = OnceCell::new();
    l.inlines = OnceCell::new();
    l.annotations = OnceCell::new();
    l.generation = GENERATION.fetch_add(1, Ordering::Relaxed);
}

/// The faces and images whose bytes are the previous layout's of the same index (wave 6, L, the shell's
/// layouts; additive): `u32 n`, `n` flags (u8), `u32 m`, `m` flags. Status 1 when the handle was not made
/// by a shell relayout over a previous handle.
///
/// # Safety
/// `l` must be null or a live handle.
#[cfg(feature = "session")]
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_layout_shared_resources(l: *const UoLayout) -> *mut UoBuf {
    // SAFETY: forwarded.
    let Some(l) = (unsafe { layout_ref(l) }) else { return buf(NULL_HANDLE, Vec::new()) };
    let Some((faces, images)) = &l.shell.shared else { return buf(NONE, Vec::new()) };
    let mut o = Out::default();
    o.u32(faces.len());
    for &f in faces.iter() {
        o.u8(u8::from(f));
    }
    o.u32(images.len());
    for &i in images.iter() {
        o.u8(u8::from(i));
    }
    buf(OK, o.0)
}

/// The Write geometry of a layout (the session's caret, hit and selection exports read its lines).
#[cfg(feature = "session")]
pub(crate) fn layout_geom(l: &UoLayout) -> &Layout {
    &l.geom
}

/// The display lists of a layout (wave 5, front O: the shell's inline pictures read the image items; `layout_handle` moved
/// the pages out of the geometry into the render view).
#[cfg(feature = "session")]
pub(crate) fn layout_view(l: &UoLayout) -> &uo_render::RenderView {
    view_of(&l.view)
}

/// The layout options of [`uo_write_layout`] (its arguments: clock, flags, web width, language,
/// hyphenation languages).
#[cfg(feature = "session")]
pub(crate) fn session_layout_options(
    env: &UoWriteEnv,
    now_ms: f64,
    tz_offset_min: i32,
    flags: u32,
    lang: &[u8],
    hyph: &[u8],
) -> Option<LayoutOptions> {
    layout_options(env, now_ms, tz_offset_min, flags, 0.0, lang, hyph)
}

/// The fonts, the hyphenation patterns and the profile of an environment.
#[cfg(feature = "session")]
pub(crate) fn env_parts(env: &UoWriteEnv) -> (&Arc<FontRegistry>, &Arc<HyphenationRegistry>, bool) {
    (&env.fonts, &env.hyphenation, env.phone)
}

/// The layout id of a layout (the session's lines cache is keyed by it).
#[cfg(feature = "session")]
pub(crate) fn layout_generation(l: &UoLayout) -> u32 {
    l.generation
}
