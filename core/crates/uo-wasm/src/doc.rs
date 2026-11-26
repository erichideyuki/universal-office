//! The `.doc` converter of the Write as its own wasm module (wave B, W1; `uo-doc.wasm`, feature `write-doc`; record
//! `core/docs/modules/uo-bindings.md` "Write viewer and .doc without the TS engine (as built)"): `<universal-document-viewer
//! engine="rust">` and `<universal-write engine="rust">` load it only when a user opens a Word 97-2003 file. It turns the
//! bytes of a `.doc` (a Compound File with a `WordDocument` stream) into the bytes of the equivalent `.docx` with the D4 port
//! (`uo_docx::doc::convert_doc_to_docx`, the frozen TS `convertDocToDocx` part for part: `uo-docx` `parity_doc`), which the
//! viewer and the editor modules then open like any `.docx`: the modules share no memory, the zip is the interface (as
//! `uo-xls.wasm` and `uo-slides-ppt.wasm`).
//!
//! `uo_doc_convert` returns a `UoBuf`: status 0 and the `.docx` bytes, or an error status and the converter's message in UTF-8:
//! 3 not a readable Word 97-2003 document (no Compound File, damaged, Word 6/95, corrupt), 4 password-protected (encrypted or
//! XOR-obfuscated), 7 a limit of the conversion (`DocLimits::WASM32`) was reached.

use uo_docx::doc::{DocError, DocLimits, convert_doc_to_docx};

use crate::buf::{OK, UoBuf, buf, take_bytes};

const FORMAT: i32 = 3;
const ENCRYPTED: i32 = 4;
const LIMIT: i32 = 7;

/// Converts a `.doc` to `.docx` bytes (the default limits of the target: `DocLimits::WASM32` in wasm).
///
/// # Safety
/// `ptr`/`len` must come from one call to `uo_alloc_bytes(len)`, filled with `len` bytes and not consumed yet (null with
/// `len` 0 is an empty input).
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_doc_convert(ptr: *mut u8, len: usize) -> *mut UoBuf {
    // SAFETY: the caller guarantees the buffer came from uo_alloc_bytes(len) and holds len bytes.
    let bytes = unsafe { take_bytes(ptr, len) };
    let out = convert_doc_to_docx(&bytes, &DocLimits::default());
    // the input is not needed any more: its memory is reused by the next allocations
    drop(bytes);
    match out {
        Ok(docx) => buf(OK, docx),
        Err(e) => buf(status_of(&e), e.to_string().into_bytes()),
    }
}

/// The status of a refused conversion.
fn status_of(e: &DocError) -> i32 {
    match e {
        DocError::Encrypted | DocError::Obfuscated => ENCRYPTED,
        DocError::Limit { .. } => LIMIT,
        _ => FORMAT,
    }
}

/// Live bytes of the module's allocator (the M4 test of `tests/doc_api.test.mjs`; the `count` feature).
#[cfg(feature = "count")]
#[unsafe(no_mangle)]
pub extern "C" fn uo_doc_live_bytes() -> u64 {
    uo_alloc::global_stats().1
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn statuses_by_class() {
        assert_eq!(status_of(&DocError::NotCfb), FORMAT);
        assert_eq!(status_of(&DocError::Encrypted), ENCRYPTED);
        assert_eq!(status_of(&DocError::Obfuscated), ENCRYPTED);
        assert_eq!(status_of(&DocError::Limit { kind: uo_docx::doc::DocLimitKind::Work, max: 1 }), LIMIT);
        assert_eq!(status_of(&DocError::PreWord97), FORMAT);
    }
}
