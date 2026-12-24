//! Document comparison for the .NET facade (rust-only plan W5; `DocxCompare` of `core/dotnet/UniversalOffice.Docx`, record
//! `core/docs/modules/uo-bindings.md` "Diff on Rust (as built)"): `uo_docx_compare` reads two `.docx` and answers the diff of
//! their bodies in the final view of tracked changes (uo-docx `compare`, D5a: the TS `diffDocuments`), either as the JSON of
//! the TS `DocDiff` (`DocDiff::to_json`) or as the view buffer of `uo_docx::compare::view` (the diff plus both final views,
//! what `<universal-write-diff>` renders). The milestone-1 conventions of [`crate`] apply: status, last error, `UoBuf` out,
//! the work on its own thread of [`crate::CONVERSION_STACK_BYTES`], a caught panic is `INTERNAL`.

use uo_docx::DocxError;
use uo_docx::compare::{DiffAlgorithm, DiffLimits, DocDiffOptions, encode_view};
use uo_docx::model::Document;
use uo_docx::read::{ReadOptions, read_document};

use crate::pipeline::{JobError, Trust, code, fail_with, stage};
use crate::server::read_limits;
use crate::slides::on_big_stack;
use crate::{UoBuf, buf_out, bytes_in, guard};

/// `flags` bit 0: the Myers algorithm (else histogram).
pub const COMPARE_MYERS: u32 = 1;
/// `flags` bit 1: no word refinement of the changed paragraphs.
pub const COMPARE_NO_INTRA: u32 = 2;
/// `flags` bit 2: the documents come from a trusted source (the default package limits instead of the untrusted caps).
pub const COMPARE_TRUSTED: u32 = 4;
/// `flags` bit 3: the view buffer (diff + both final views) instead of the `DocDiff` JSON.
pub const COMPARE_VIEW: u32 = 8;

const KNOWN: u32 = COMPARE_MYERS | COMPARE_NO_INTRA | COMPARE_TRUSTED | COMPARE_VIEW;

/// Compares two `.docx`: `out` receives the UTF-8 JSON of the TS `DocDiff` (or, with [`COMPARE_VIEW`], the view buffer).
/// The diff's work is bounded by the default limits of `uo_docx::compare::budget` (a hostile pair answers a valid, not
/// minimal, script). Statuses: `ARGUMENT` (a null pointer with a length, null `out`, an unknown flag), the read errors of
/// each document (`INVALID_DATA`, `XML`, `LIMIT_EXCEEDED`; the message starts with `a: ` or `b: `), `LIMIT_EXCEEDED` for a
/// view past 32-bit offsets.
///
/// # Safety
/// `a`/`b` are null (with length 0) or readable for their lengths during the call; `out` is null or writable.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_docx_compare(a: *const u8, a_len: usize, b: *const u8, b_len: usize, flags: u32, out: *mut *mut UoBuf) -> i32 {
    guard(|| {
        if out.is_null() {
            return fail_with(code::ARGUMENT, "out is null");
        }
        if flags & !KNOWN != 0 {
            return fail_with(code::ARGUMENT, "unknown compare flag");
        }
        // SAFETY: the caller guarantees both buffers (`# Safety`).
        let (Some(a), Some(b)) = (unsafe { bytes_in(a, a_len) }, unsafe { bytes_in(b, b_len) }) else {
            return fail_with(code::ARGUMENT, "a document buffer is null");
        };
        let trust = if flags & COMPARE_TRUSTED != 0 { Trust::Trusted } else { Trust::Untrusted };
        let opts = DocDiffOptions {
            algorithm: if flags & COMPARE_MYERS != 0 { DiffAlgorithm::Myers } else { DiffAlgorithm::Histogram },
            intra_word: flags & COMPARE_NO_INTRA == 0,
        };
        match on_big_stack(move || run(a, b, &opts, trust, flags & COMPARE_VIEW != 0)) {
            Ok(bytes) => {
                buf_out(out, bytes);
                code::OK
            }
            Err(status) => status,
        }
    })
}

/// A read error of one side, its message prefixed with the side.
fn side_error(side: &str, e: JobError) -> JobError {
    JobError::Other { code: e.code(), stage: e.stage(), max: e.max(), message: format!("{side}: {}", e.message()) }
}

/// The package and the reader of one side (the read path of [`crate::pipeline::open`] without the embedded fonts).
fn read(bytes: &[u8], opts: &ReadOptions) -> Result<Document, JobError> {
    let pkg = uo_opc::Package::open(bytes, &opts.limits.package, &uo_opc::package::OpenOptions::default())
        .map_err(|e| JobError::Read(DocxError::Package(e)))?;
    read_document(&pkg, opts).map_err(JobError::Read)
}

fn run(a: &[u8], b: &[u8], opts: &DocDiffOptions, trust: Trust, view: bool) -> Result<Vec<u8>, JobError> {
    let read_opts = ReadOptions { sources: false, limits: read_limits(trust), ..Default::default() };
    let da = read(a, &read_opts).map_err(|e| side_error("a", e))?;
    let db = read(b, &read_opts).map_err(|e| side_error("b", e))?;
    let diff = uo_docx::compare::diff_documents_with_limits(&da, &db, opts, &DiffLimits::default());
    if !view {
        return Ok(diff.to_json().into_bytes());
    }
    encode_view(&da, &db, &diff).map_err(|e| JobError::Other {
        code: code::LIMIT_EXCEEDED,
        stage: stage::NONE,
        max: 0,
        message: e.to_string(),
    })
}
