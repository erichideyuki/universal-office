//! The `.xls` converter of the Sheet as its own wasm module (decision SH6; `uo-xls.wasm`, feature `sheet-xls`; record
//! `core/docs/modules/uo-xlsx.md` "SH3/SH6 — as built"): `<universal-sheet engine="rust">` loads it only when a user opens a
//! legacy workbook. It turns the bytes of a `.xls` (BIFF8, and BIFF5/7, inside a Compound File) into the bytes of the
//! equivalent `.xlsx`: the parts of `uo_xlsx::xls::convert` (byte for byte the frozen TS converter's, C2) in a zip whose
//! entries are STORED (no deflate: the conversion of the 9.4 MiB benchmark workbook writes 20.4 MiB of parts, and the viewer
//! reads stored entries without inflating them). The viewer and the editor modules then open those bytes like any workbook:
//! the modules share no memory, the zip is the interface (as `uo-slides-ppt.wasm`).
//!
//! `uo_xls_convert` returns a `UoBuf`: status 0 and the `.xlsx` bytes, or an error status and the converter's message in UTF-8:
//! 3 not a readable workbook, 4 password-protected, 7 a bound of the conversion was reached.

use uo_opc::zip::{WriteOptions, ZipWriter};
use uo_xlsx::xls::{XlsError, convert};

use crate::buf::{OK, UoBuf, buf, take_bytes};

const FORMAT: i32 = 3;
const ENCRYPTED: i32 = 4;
const LIMIT: i32 = 7;

/// Converts a `.xls` to `.xlsx` bytes.
///
/// # Safety
/// `ptr`/`len` must come from one call to `uo_alloc_bytes(len)`, filled with `len` bytes and not consumed yet.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_xls_convert(ptr: *mut u8, len: usize) -> *mut UoBuf {
    // SAFETY: the caller guarantees the buffer came from uo_alloc_bytes(len) and holds len bytes.
    let bytes = unsafe { take_bytes(ptr, len) };
    let parts = convert(&bytes);
    // the input is not needed any more: its memory is reused by the zip
    drop(bytes);
    match parts {
        Ok(p) => match to_zip(p.items) {
            Ok(zip) => buf(OK, zip),
            Err(e) => buf(LIMIT, e.to_string().into_bytes()),
        },
        Err(XlsError::Encrypted) => buf(ENCRYPTED, XlsError::Encrypted.to_string().into_bytes()),
        Err(e @ XlsError::Limit(_)) => buf(LIMIT, e.to_string().into_bytes()),
        Err(e) => buf(FORMAT, e.to_string().into_bytes()),
    }
}

/// The parts, in their order, as a zip of stored entries; each part is released once copied (the peak is the parts plus one
/// part, not twice the parts).
fn to_zip(items: Vec<(String, Vec<u8>)>) -> uo_opc::Result<Vec<u8>> {
    // local header 30 + central 46 + the name twice per entry, the end record (zip64 records included) 98
    let capacity = items.iter().fold(98u64, |a, (n, d)| a.saturating_add(76 + 2 * n.len() as u64).saturating_add(d.len() as u64));
    let mut w = ZipWriter::with_capacity(WriteOptions { level: 0, ..WriteOptions::default() }, capacity);
    for (name, data) in items {
        w.add(&name, &data)?;
    }
    Ok(w.finish())
}

/// Live bytes of the module's allocator (the M4 test of `tests/sheet_xls.test.mjs`; the `count` feature).
#[cfg(feature = "count")]
#[unsafe(no_mangle)]
pub extern "C" fn uo_xls_live_bytes() -> u64 {
    uo_alloc::global_stats().1
}
