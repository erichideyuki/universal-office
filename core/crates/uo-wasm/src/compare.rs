//! The document comparison as its own wasm module (rust-only plan W5; `uo-compare.wasm`, feature `compare`; record
//! `core/docs/modules/uo-bindings.md` "Diff on Rust (as built)"): `<universal-write-diff>` and the `compareDocx` API of
//! `@universal-office/compare` load it to compare two `.docx`. One export does the whole job: both packages in, the
//! view buffer of `uo_docx::compare::view` out (the `DocDiff` and the blocks of both final views the element renders),
//! so the JS side holds no document model.
//!
//! `uo_compare_view` returns a `UoBuf`: status 0 and the view bytes, or an error status and a UTF-8 message:
//! 5 a document does not read (the message starts with `a:` or `b:`), 7 the view passes the layout's 32-bit offsets.

use uo_docx::compare::{DiffAlgorithm, DiffLimits, DocDiffOptions, Side, ViewError, diff_documents_with_limits, encode_view, read_docx};

use crate::buf::{OK, UoBuf, buf, take_bytes};

const UNREADABLE: i32 = 5;
const TOO_LARGE: i32 = 7;

/// `flags` bit 0: the Myers algorithm (else histogram).
pub const FLAG_MYERS: u32 = 1;
/// `flags` bit 1: no word refinement of the changed paragraphs.
pub const FLAG_NO_INTRA: u32 = 2;
/// `flags` bit 2: no work limits (the frozen TS's unbounded diff, for the parity harnesses and trusted input only: a
/// hostile pair can then take O(N·M·N) time).
pub const FLAG_UNLIMITED: u32 = 4;

/// The limits of `FLAG_UNLIMITED` (those of the uo-docx parity replay).
const UNLIMITED: DiffLimits = DiffLimits { work: u64::MAX, myers_trace_cells: 1 << 26, intra_work: u64::MAX, intra_trace_cells: 1 << 26 };

/// Compares two `.docx` (both buffers consumed) and returns the view buffer.
///
/// # Safety
/// Each buffer comes from one call to `uo_alloc_bytes(len)`, filled with `len` bytes and not consumed yet (or is empty:
/// `len` 0, any pointer).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_compare_view(a_ptr: *mut u8, a_len: usize, b_ptr: *mut u8, b_len: usize, flags: u32) -> *mut UoBuf {
    // SAFETY: the caller guarantees the buffers; both are consumed here.
    let a = if a_len == 0 { Vec::new() } else { unsafe { take_bytes(a_ptr, a_len) } };
    // SAFETY: as above.
    let b = if b_len == 0 { Vec::new() } else { unsafe { take_bytes(b_ptr, b_len) } };
    let opts = DocDiffOptions {
        algorithm: if flags & FLAG_MYERS != 0 { DiffAlgorithm::Myers } else { DiffAlgorithm::Histogram },
        intra_word: flags & FLAG_NO_INTRA == 0,
    };
    let limits = if flags & FLAG_UNLIMITED != 0 { UNLIMITED } else { DiffLimits::default() };
    // each package is released once read: the peak is the two documents and the view, not the bytes as well
    let da = read_docx(&a).map_err(|message| ViewError::Read { side: Side::A, message });
    drop(a);
    let db = read_docx(&b).map_err(|message| ViewError::Read { side: Side::B, message });
    drop(b);
    let view = da.and_then(|da| db.and_then(|db| encode_view(&da, &db, &diff_documents_with_limits(&da, &db, &opts, &limits))));
    match view {
        Ok(view) => buf(OK, view),
        Err(e @ ViewError::Read { .. }) => buf(UNREADABLE, e.to_string().into_bytes()),
        Err(e @ ViewError::TooLarge) => buf(TOO_LARGE, e.to_string().into_bytes()),
    }
}
