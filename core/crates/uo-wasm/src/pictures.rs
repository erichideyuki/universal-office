//! The pictures of a saved package at the resolution they are shown with (`uo_image::shrink`), in two calls with the host's
//! codecs between them: [`uo_pictures_to_shrink`] says which and how many pixels are enough, the host resamples them (no pixel
//! crosses the boundary), [`uo_pictures_put`] writes them. Both take and leave a saved file: no session, any app.
//!
//! The list, little endian: `u32` count, then for each picture `u32` length and the part name (UTF-8), `u32` width, `u32`
//! height, `u32` length and the bytes. The second call reads the same list (width and height ignored).

use uo_image::shrink::{pictures_to_shrink, with_pictures};
use uo_opc::package::{OpenOptions, SaveOptions};
use uo_opc::{Limits, Package};

use crate::buf::{OK, UoBuf, buf, take_bytes};

const UNREADABLE: i32 = 5;

fn length(out: &mut Vec<u8>, n: usize) {
    out.extend(u32::try_from(n).unwrap_or(u32::MAX).to_le_bytes());
}

fn plan(docx: &[u8], ppi: f64) -> uo_opc::Result<Vec<u8>> {
    let pkg = Package::open(docx, &Limits::DEFAULT, &OpenOptions::default())?;
    let pictures = pictures_to_shrink(&pkg, ppi)?;
    let mut out = Vec::with_capacity(4 + pictures.iter().map(|p| 16 + p.part.len() + p.data.len()).sum::<usize>());
    length(&mut out, pictures.len());
    for p in &pictures {
        length(&mut out, p.part.len());
        out.extend(p.part.as_bytes());
        out.extend(p.width.to_le_bytes());
        out.extend(p.height.to_le_bytes());
        length(&mut out, p.data.len());
        out.extend(p.data);
    }
    Ok(out)
}

/// The list of the second call; `None` when it does not read to its end.
fn answers(mut b: &[u8]) -> Option<Vec<(String, Vec<u8>)>> {
    fn u32_of(b: &mut &[u8]) -> Option<usize> {
        let (n, rest) = b.split_first_chunk::<4>()?;
        *b = rest;
        usize::try_from(u32::from_le_bytes(*n)).ok()
    }
    fn take<'a>(b: &mut &'a [u8]) -> Option<&'a [u8]> {
        let n = u32_of(b)?;
        let (v, rest) = b.split_at_checked(n)?;
        *b = rest;
        Some(v)
    }
    let mut out = Vec::new();
    for _ in 0..u32_of(&mut b)? {
        let part = std::str::from_utf8(take(&mut b)?).ok()?.to_owned();
        u32_of(&mut b)?;
        u32_of(&mut b)?;
        out.push((part, take(&mut b)?.to_vec()));
    }
    b.is_empty().then_some(out)
}

fn put(docx: &[u8], list: &[(String, Vec<u8>)]) -> uo_opc::Result<Vec<u8>> {
    let mut pkg = Package::open(docx, &Limits::DEFAULT, &OpenOptions::default())?;
    with_pictures(&mut pkg, list)?;
    pkg.save(&SaveOptions::default())
}

fn answer(r: uo_opc::Result<Vec<u8>>) -> *mut UoBuf {
    match r {
        Ok(b) => buf(OK, b),
        Err(e) => buf(UNREADABLE, e.to_string().into_bytes()),
    }
}

/// The pictures of a saved package (consumed) with more pixels than `ppi` needs: the list of the module comment.
///
/// # Safety
/// The buffer comes from one call to `uo_alloc_bytes(len)`, filled and not consumed yet.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_pictures_to_shrink(ptr: *mut u8, len: usize, ppi: f64) -> *mut UoBuf {
    // SAFETY: the caller guarantees the buffer; it is consumed here.
    let docx = unsafe { take_bytes(ptr, len) };
    answer(plan(&docx, ppi))
}

/// The package (consumed) with the pictures of a list (consumed) in it; status 5 for either that does not read.
///
/// # Safety
/// As [`uo_pictures_to_shrink`], each buffer.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn uo_pictures_put(ptr: *mut u8, len: usize, list_ptr: *mut u8, list_len: usize) -> *mut UoBuf {
    // SAFETY: the caller guarantees the buffers; both are consumed here.
    let (docx, list) = unsafe { (take_bytes(ptr, len), take_bytes(list_ptr, list_len)) };
    match answers(&list) {
        Some(l) => {
            drop(list);
            answer(put(&docx, &l))
        }
        None => buf(UNREADABLE, b"the list of pictures does not read".to_vec()),
    }
}

#[cfg(test)]
mod tests {
    use super::answers;

    #[test]
    fn a_list_reads_to_its_end_or_not_at_all() {
        let mut b = vec![1, 0, 0, 0, 1, 0, 0, 0, b'p', 9, 0, 0, 0, 9, 0, 0, 0, 2, 0, 0, 0, 7, 8];
        assert_eq!(answers(&b), Some(vec![("p".to_owned(), vec![7, 8])]));
        b.push(0);
        assert_eq!(answers(&b), None);
        assert_eq!(answers(&b[..20]), None);
        assert_eq!(answers(&[255; 4]), None);
        assert_eq!(answers(&[]), None);
    }
}
