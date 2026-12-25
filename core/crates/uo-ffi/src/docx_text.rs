//! The Word conversions of the C ABI besides the PDF (rust-only plan Step 5, record uo-bindings.md ".NET on the Rust
//! facades (as built)"): Word 97-2003 `.doc` → `.docx` (`uo_docx::doc`, D4: the frozen TS `convertDocToDocx` part for part)
//! and `.docx`/`.doc` → Markdown or HTML (`uo_docx::export`, D5a: the frozen TS `toMarkdown`/`toHtml` of docx-core over the
//! standalone `exportDocFromFullDocument`). They replace the C#-only `DocBinary.ConvertDocToDocx`/`IsWordBinary` and
//! `FromDocx.DocxToMarkdown`/`DocxToHtml` of 0.9.
//!
//! Conventions of the crate (lib.rs): status codes, the per-thread last error, `UoBuf` out, `#[repr(C)]` options that start
//! with their size, each conversion on a thread of [`crate::CONVERSION_STACK_BYTES`] (nested tables and text boxes recurse).

use uo_docx::doc::{ConvertOptions, DocLimits, convert_doc_to_docx_with, is_word_binary};
use uo_docx::export::{ExportError, HtmlOptions, ImagesMode, MarkdownOptions, export_doc_from_full_document, to_html, to_markdown};
use uo_docx::read::ReadOptions;

use crate::pipeline::{JobError, Trust, code, fail, open, stage};
use crate::server::{doc_error, read_limits};
use crate::slides::on_big_stack;
use crate::{UoBuf, buf_out, bytes_in, guard};

/// `UoDocJob.flags`: leave out the minimal `docProps/app.xml` (`ConvertOptions { docProps: false }`).
pub const DOC_NO_DOC_PROPS: u32 = 1;

/// `UoDocxTextJob.flags`: the document is trusted (the target's package limits; untrusted = the C# package caps).
pub const DOCX_TEXT_TRUSTED: u32 = 1;
/// `UoDocxTextJob.flags`: no pictures (`images: 'omit'`, a placeholder); otherwise `data:` URIs (the default of the TS).
pub const DOCX_TEXT_OMIT_IMAGES: u32 = 2;
/// `UoDocxTextJob.flags` (HTML only): the body fragment without `<head>`/`<style>` (`fullDocument: false`).
pub const DOCX_TEXT_FRAGMENT: u32 = 4;

/// Options of [`uo_doc_to_docx`].
#[repr(C)]
#[derive(Debug, Clone, Copy)]
pub struct UoDocJob {
    /// `sizeof(UoDocJob)`
    pub size: u32,
    /// `DOC_*` bits
    pub flags: u32,
}

/// Options of [`uo_docx_to_text`].
#[repr(C)]
#[derive(Debug, Clone, Copy)]
pub struct UoDocxTextJob {
    /// `sizeof(UoDocxTextJob)`
    pub size: u32,
    /// `DOCX_TEXT_*` bits
    pub flags: u32,
    /// the title (`opts.title`: the Markdown `# title`, the HTML `<title>`), UTF-8; null with length 0 = none
    pub title: *const u8,
    pub title_len: usize,
}

/// Is `(data, len)` a Word 97-2003 document (a Compound File with a `WordDocument` stream, `isWordBinary`)? Writes 1 or 0
/// to `out`; never fails on the bytes (anything else is 0).
///
/// # Safety
/// `data` must point to `len` readable bytes; `out` must be writable.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_doc_is_word_binary(data: *const u8, len: usize, out: *mut u32) -> i32 {
    guard(|| {
        if out.is_null() {
            return fail(&JobError::Argument("output"));
        }
        // SAFETY: the caller guarantees `data` has `len` readable bytes.
        let Some(bytes) = (unsafe { bytes_in(data, len) }) else { return fail(&JobError::Argument("data")) };
        // SAFETY: checked for null above; the caller guarantees it is writable.
        unsafe { *out = u32::from(is_word_binary(bytes)) };
        code::OK
    })
}

/// Word 97-2003 `.doc` bytes → `.docx` bytes (`convertDocToDocx(bytes, options)`). An encrypted, pre-Word 97 or damaged file is
/// `INVALID_DATA` (the message names the class, as `DocError`); a conversion past `DocLimits` is `LIMIT_EXCEEDED`.
///
/// # Safety
/// `data` must point to `len` readable bytes; `job` to a valid `UoDocJob`; `out` writable.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_doc_to_docx(data: *const u8, len: usize, job: *const UoDocJob, out: *mut *mut UoBuf) -> i32 {
    guard(|| {
        if out.is_null() {
            return fail(&JobError::Argument("output"));
        }
        // SAFETY: the caller guarantees `job` is null or a valid job.
        let Some(job) = (unsafe { job.as_ref() }) else { return fail(&JobError::Argument("job")) };
        if (job.size as usize) < size_of::<UoDocJob>() {
            return fail(&JobError::Argument("job size"));
        }
        let options = ConvertOptions { doc_props: job.flags & DOC_NO_DOC_PROPS == 0 };
        // SAFETY: the caller guarantees `data` has `len` readable bytes.
        let Some(bytes) = (unsafe { bytes_in(data, len) }) else { return fail(&JobError::Argument("data")) };
        match on_big_stack(move || convert_doc_to_docx_with(bytes, &DocLimits::DEFAULT, &options).map_err(doc_error)) {
            Ok(docx) => {
                buf_out(out, docx);
                code::OK
            }
            Err(status) => status,
        }
    })
}

/// `.docx` (or `.doc`, converted first) bytes → Markdown (`format` 0) or HTML (`format` 1), UTF-8: docx-core's exporters
/// over the standalone read (`exportDocFromFullDocument`, the final view of the revisions).
///
/// # Safety
/// `data` must point to `len` readable bytes; `job` to a valid `UoDocxTextJob` whose title is valid for the call; `out` writable.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_docx_to_text(data: *const u8, len: usize, format: u32, job: *const UoDocxTextJob, out: *mut *mut UoBuf) -> i32 {
    guard(|| {
        if out.is_null() {
            return fail(&JobError::Argument("output"));
        }
        if format > 1 {
            return fail(&JobError::Argument("format"));
        }
        // SAFETY: the caller guarantees `job` is null or a valid job.
        let Some(job) = (unsafe { job.as_ref() }) else { return fail(&JobError::Argument("job")) };
        if (job.size as usize) < size_of::<UoDocxTextJob>() {
            return fail(&JobError::Argument("job size"));
        }
        // SAFETY: the caller guarantees the title buffer.
        let Some(title) = (unsafe { bytes_in(job.title, job.title_len) }) else { return fail(&JobError::Argument("title")) };
        let Ok(title) = std::str::from_utf8(title) else { return fail(&JobError::Argument("title (not UTF-8)")) };
        let title = (!title.is_empty()).then_some(title);
        // SAFETY: the caller guarantees `data` has `len` readable bytes.
        let Some(bytes) = (unsafe { bytes_in(data, len) }) else { return fail(&JobError::Argument("data")) };
        let flags = job.flags;
        match on_big_stack(move || docx_to_text(bytes, format == 1, flags, title)) {
            Ok(text) => {
                buf_out(out, text.into_bytes());
                code::OK
            }
            Err(status) => status,
        }
    })
}

/// The body of [`uo_docx_to_text`] (public for the tests: the ABI equals this called directly).
///
/// # Errors
/// The read (`INVALID_DATA`, `XML`, `LIMIT_EXCEEDED`), the `.doc` conversion, the Markdown exporter's refusals.
pub fn docx_to_text(bytes: &[u8], html: bool, flags: u32, title: Option<&str>) -> Result<String, JobError> {
    let trust = if flags & DOCX_TEXT_TRUSTED != 0 { Trust::Trusted } else { Trust::Untrusted };
    let docx = if is_word_binary(bytes) {
        convert_doc_to_docx_with(bytes, &DocLimits::DEFAULT, &ConvertOptions::default()).map_err(doc_error)?
    } else {
        bytes.to_vec()
    };
    let opened = open(docx, &ReadOptions { sources: false, limits: read_limits(trust), ..Default::default() })?;
    let ed = export_doc_from_full_document(&opened.doc);
    let images = Some(if flags & DOCX_TEXT_OMIT_IMAGES != 0 { ImagesMode::Omit } else { ImagesMode::Data });
    if html {
        let full_document = Some(flags & DOCX_TEXT_FRAGMENT == 0);
        Ok(to_html(&ed, &HtmlOptions { full_document, title, images, ts_losses: false }))
    } else {
        to_markdown(&ed, &MarkdownOptions { title, images, ts_losses: false }).map_err(export_error)
    }
}

fn export_error(e: ExportError) -> JobError {
    let (c, max) = match e {
        ExportError::InvalidListLevel => (code::INVALID_DATA, 0),
        ExportError::ListLevelLimit => (code::LIMIT_EXCEEDED, u64::from(uo_docx::export::MAX_LIST_LEVEL)),
        ExportError::OutputLimit => (code::LIMIT_EXCEEDED, u64::try_from(uo_docx::export::MAX_OUTPUT_UNITS).unwrap_or(u64::MAX)),
    };
    JobError::Other { code: c, stage: stage::NONE, max, message: e.to_string() }
}
