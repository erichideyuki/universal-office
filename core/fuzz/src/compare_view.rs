//! The `compare_view` target (rust-only plan W5; record `core/docs/modules/uo-bindings.md` "Diff on Rust (as built)"): the view
//! buffer of `uo_docx::compare::view` that `uo-compare.wasm` returns to `<universal-write-diff>`. Input as `compare_docx`
//! (a selector byte: bit 0 Myers, bit 1 no word refinement; a `u16` little-endian length of the first `.docx`, then the two
//! packages, a missing second meaning the first twice). `diff_view` over the bytes must equal `encode_view` over the documents
//! read with the same limits, and the buffer is walked as the JS decoder does (js/compare.mjs): the header's offsets inside
//! the buffer, every string a slice of the pool, every image a slice of the blobs, the edit count and both sides' block
//! counts those of the diff and of `final_blocks`, the walk ending exactly where the pool starts (modulo the 4-byte padding),
//! and every block index of the edits and every intra mark inside the views.

use std::hint::black_box;

use uo_docx::compare::{
    DiffAlgorithm, DiffLimits, DocDiffOptions, VIEW_MAGIC, VIEW_VERSION, diff_documents_with_limits, diff_view, encode_view, final_blocks,
    read_docx,
};

/// What the walk learns of one side: per block, `None` for a table or `Some(text length)` for a paragraph.
type Side = Vec<Option<usize>>;

struct Walk<'a> {
    v: &'a [u8],
    at: usize,
    pool_units: usize,
    blob_len: usize,
}

impl Walk<'_> {
    fn u8(&mut self) -> u8 {
        let b = self.v[self.at];
        self.at += 1;
        b
    }
    fn u16(&mut self) -> u16 {
        let b = u16::from_le_bytes([self.v[self.at], self.v[self.at + 1]]);
        self.at += 2;
        b
    }
    fn u32(&mut self) -> usize {
        let b = u32::from_le_bytes([self.v[self.at], self.v[self.at + 1], self.v[self.at + 2], self.v[self.at + 3]]);
        self.at += 4;
        b as usize
    }
    fn f64(&mut self) {
        self.at += 8;
        assert!(self.at <= self.v.len());
    }
    /// A string: absent, or a slice of the pool; its length.
    fn str(&mut self) -> Option<usize> {
        let (o, n) = (self.u32(), self.u32());
        if o == u32::MAX as usize {
            assert_eq!(n, 0, "an absent string has length 0");
            return None;
        }
        assert!(o + n <= self.pool_units, "a string outside the pool");
        Some(n)
    }
    fn list(&mut self) -> Vec<usize> {
        let n = self.u32();
        (0..n).map(|_| self.u32()).collect()
    }
    fn paragraph(&mut self) -> usize {
        self.str();
        for _ in 0..5 {
            self.f64();
        }
        self.str();
        if self.u8() != 0 {
            assert!(self.str().is_some(), "a numbering kind");
            self.f64();
        }
        let runs = self.u32();
        let mut len = 0;
        for _ in 0..runs {
            len += self.str().expect("a run's text");
            let flags = self.u16();
            assert_eq!(flags & !0x1ff, 0, "unknown run flags");
            self.f64();
            for _ in 0..6 {
                self.str();
            }
            if flags & 256 != 0 {
                assert!(self.str().is_some(), "an image's extension");
                let (o, n) = (self.u32(), self.u32());
                assert!(o + n <= self.blob_len, "an image outside the blobs");
                self.f64();
                self.f64();
            }
        }
        len
    }
    fn table(&mut self) {
        for _ in 0..self.u32() {
            for _ in 0..self.u32() {
                self.f64();
                self.str();
                for _ in 0..self.u32() {
                    self.paragraph();
                }
                for _ in 0..self.u32() {
                    self.table();
                }
            }
        }
    }
    fn side(&mut self) -> Side {
        let n = self.u32();
        (0..n)
            .map(|_| match self.u8() {
                0 => Some(self.paragraph()),
                1 => {
                    self.table();
                    None
                }
                t => panic!("block tag {t}"),
            })
            .collect()
    }
}

/// Walks a view buffer; returns the edits (`aBlocks`, `bBlocks`, intra marks as `(side b?, pair, start, end)`) and the sides.
#[allow(clippy::type_complexity)]
fn walk(v: &[u8]) -> (Vec<(Vec<usize>, Vec<usize>, Vec<(bool, usize, usize, usize)>)>, Side, Side) {
    assert!(v.len() >= 28 && v[..4] == VIEW_MAGIC);
    let h = |i: usize| u32::from_le_bytes([v[i], v[i + 1], v[i + 2], v[i + 3]]) as usize;
    assert_eq!(h(4), VIEW_VERSION as usize);
    let (pool_offset, pool_units, blob_offset, blob_len) = (h(12), h(16), h(20), h(24));
    assert!(pool_offset % 4 == 0 && blob_offset % 4 == 0);
    assert!(pool_offset + 2 * pool_units <= blob_offset && blob_offset + blob_len == v.len(), "header offsets");
    let mut w = Walk { v: &v[..pool_offset], at: 28, pool_units, blob_len };
    for _ in 0..5 {
        w.u32();
    }
    let edits = (0..w.u32())
        .map(|_| {
            assert!(w.u8() < 4, "edit kind");
            let bits = w.u8();
            for _ in 0..4 {
                w.u32();
            }
            let (a, b) = (w.list(), w.list());
            let mut marks = Vec::new();
            if bits & 8 != 0 {
                for _ in 0..w.u32() {
                    w.u8();
                    let side = w.u8() == 1;
                    marks.push((side, w.u32(), w.u32(), w.u32()));
                }
            }
            if bits & 16 != 0 {
                for _ in 0..w.u32() {
                    if w.u8() != 0 {
                        for _ in 0..w.u32() {
                            w.u8();
                            w.u8();
                            w.list();
                            w.list();
                        }
                    }
                }
            }
            (a, b, marks)
        })
        .collect();
    let a = w.side();
    let b = w.side();
    assert!(pool_offset - w.at < 4, "the body ends where the pool starts");
    (edits, a, b)
}

pub fn compare_view(data: &[u8]) {
    let (sel, rest) = match data.split_first() {
        Some((&s, rest)) => (s, rest),
        None => (0, &[][..]),
    };
    let (len, rest) = match rest {
        [lo, hi, rest @ ..] => (usize::from(u16::from_le_bytes([*lo, *hi])), rest),
        _ => (0, &[][..]),
    };
    let (fa, fb) = rest.split_at(len.min(rest.len()));
    let fb = if fb.is_empty() { fa } else { fb };
    let opts =
        DocDiffOptions { algorithm: if sel & 1 == 1 { DiffAlgorithm::Myers } else { DiffAlgorithm::Histogram }, intra_word: sel & 2 == 0 };
    let limits = DiffLimits::default();
    let view = diff_view(fa, fb, &opts, &limits);
    let (Ok(a), Ok(b)) = (read_docx(fa), read_docx(fb)) else {
        assert!(view.is_err(), "a view of an unreadable document");
        return;
    };
    let diff = diff_documents_with_limits(&a, &b, &opts, &limits);
    let encoded = encode_view(&a, &b, &diff).expect("a fuzz input fits the view");
    assert_eq!(view.as_ref().ok(), Some(&encoded), "diff_view differs from encode_view over the same documents");
    let (edits, va, vb) = walk(&encoded);
    assert_eq!(edits.len(), diff.edits.len());
    assert_eq!((va.len(), vb.len()), (final_blocks(&a.body).len(), final_blocks(&b.body).len()));
    for (ea, eb, marks) in &edits {
        assert!(ea.iter().all(|&i| i < va.len()) && eb.iter().all(|&i| i < vb.len()), "a block index outside the view");
        for &(side_b, pair, start, end) in marks {
            let block = if side_b { eb.get(pair).map(|&i| vb[i]) } else { ea.get(pair).map(|&i| va[i]) };
            let len = block.flatten().expect("an intra mark on a paragraph of the edit");
            assert!(start <= end && end <= len, "an intra mark outside its paragraph");
        }
    }
    black_box(encoded.len());
}
