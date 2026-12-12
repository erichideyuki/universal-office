//! Fuzz target of `uo-pdf`'s embedded fonts (record `core/docs/modules/uo-pdf.md`, "Shaped glyphs: encode_gid"):
//! `pdf_encode_gid`.
//!
//! Layout: one selector byte (`% 5`: the glyph count of the font program — none, 3, 0x60, 0xFFF0, 0xFFFF), then
//! operations: a tag byte, `% 3` = 0 → `encode` of a code point (3 bytes), 1 → `encode_gid` of a glyph id (3 bytes)
//! with a cluster of `byte % 12` code points (3 bytes each), 2 → the same shaped glyph placed on the page with
//! `shaped_glyphs`. Then `build`. Invariants (the target fails by panicking): every CID is at most 0xFFFF; the same
//! (glyph, cluster) asked twice gives the same CID; the build fails only after a code point past U+10FFFF given to
//! `encode` (the TS range error; `encode_gid` never causes one); the ToUnicode CMap is well formed — every `bfchar` block has the count it declares,
//! each CID listed once, each destination 1 to 256 UTF-16 units with paired surrogates (a single unit from `encode`
//! may be a lone surrogate, as the TS writes it).

use std::sync::Arc;

use uo_pdf::{FontProgram, GlyphOptions, MAX_CLUSTER_UNITS, PdfDocument, PdfError, PlacedShapedGlyph};

use crate::split1;

/// A program with no font behind it: a cmap that may point past the glyph count (a broken font).
struct Program(Option<u32>);

impl FontProgram for Program {
    fn units_per_em(&self) -> f64 {
        1000.0
    }

    fn glyph_id(&self, code_point: u32) -> u32 {
        let n = self.0.unwrap_or(0x100);
        code_point.wrapping_mul(2_654_435_761) % (n + 5)
    }

    fn advance_width(&self, glyph_id: u32) -> f64 {
        f64::from(500 + glyph_id % 50)
    }

    fn num_glyphs(&self) -> Option<u32> {
        self.0
    }
}

fn u24(data: &[u8], at: &mut usize) -> u32 {
    let mut v = 0u32;
    for _ in 0..3 {
        v = (v << 8) | u32::from(data.get(*at).copied().unwrap_or(0));
        *at += 1;
    }
    v
}

/// `pdf_encode_gid`: random `encode`/`encode_gid` sequences, then `build`.
pub fn pdf_encode_gid(data: &[u8]) {
    let (sel, ops) = split1(data);
    let count = [None, Some(3), Some(0x60), Some(0xfff0), Some(0xffff)][usize::from(sel % 5)];
    let mut doc = PdfDocument::new(Vec::new(), false);
    let font = doc.embed_font("Fuzz", Arc::from(b"not a font".as_slice()), Program(count));
    let mut range_error = false;
    // encode writes a surrogate code point as it is (the TS `String.fromCodePoint`): only encode_gid's texts are paired
    let mut lone_surrogate = false;
    let mut placed: Vec<(u32, Vec<u32>)> = Vec::new();
    let mut at = 0;
    let mut steps = 0;
    while at < ops.len() && steps < 4_096 {
        steps += 1;
        let tag = ops[at];
        at += 1;
        let Some(f) = doc.font_mut(font) else { return };
        if tag % 3 == 0 {
            let cp = u24(ops, &mut at);
            range_error |= cp > 0x10ffff;
            lone_surrogate |= (0xd800..=0xdfff).contains(&cp);
            let e = f.encode(cp);
            assert!(e.gid <= 0xffff, "encode CID {:#x}", e.gid);
            continue;
        }
        let gid = u24(ops, &mut at);
        let n = usize::from(ops.get(at).copied().unwrap_or(0) % 12);
        at += 1;
        let cluster: Vec<u32> = (0..n).map(|_| u24(ops, &mut at)).collect();
        let a = f.encode_gid(gid, &cluster);
        let b = f.encode_gid(gid, &cluster);
        assert!(a.gid <= 0xffff, "encode_gid CID {:#x}", a.gid);
        assert_eq!(a, b, "the same pair twice");
        if tag % 3 == 2 {
            placed.push((gid, cluster));
        }
    }
    {
        let mut page = doc.add_page(100.0, 100.0);
        let glyphs: Vec<PlacedShapedGlyph<'_>> = placed
            .iter()
            .enumerate()
            .map(|(i, (gid, cluster))| PlacedShapedGlyph { gid: *gid, cluster, x_pt: i as f64, baseline_from_top_pt: 50.0 })
            .collect();
        page.shaped_glyphs(font, 12.0, &[0.0, 0.0, 0.0], &glyphs, &GlyphOptions { runs: true, ..GlyphOptions::default() });
        let _ = page.finish();
    }
    match doc.build() {
        // a code point past U+10FFFF fails the build only when it is the text recorded for its CID
        Ok(pdf) => check_to_unicode(&pdf, lone_surrogate),
        Err(PdfError::Invalid(_)) => assert!(range_error, "only encode's range error fails the build"),
        Err(PdfError::Limit(_)) => {}
        Err(e) => panic!("unexpected build error {e:?}"),
    }
}

/// The `bfchar` blocks of the (uncompressed) ToUnicode CMap.
fn check_to_unicode(pdf: &[u8], lone_surrogate: bool) {
    let text: String = pdf.iter().map(|&b| char::from(b)).collect();
    let Some(start) = text.find("begincmap") else { panic!("no ToUnicode CMap") };
    let end = text[start..].find("endcmap").map_or(text.len(), |e| start + e);
    let mut cids = std::collections::HashSet::new();
    let mut lines = text[start..end].lines();
    while let Some(line) = lines.next() {
        let Some(n) = line.strip_suffix(" beginbfchar") else { continue };
        let n: usize = n.parse().unwrap_or_else(|_| panic!("bfchar count {n:?}"));
        assert!((1..=100).contains(&n), "bfchar count {n}");
        for _ in 0..n {
            let entry = lines.next().unwrap_or("");
            let (cid, dst) = entry.split_once(' ').unwrap_or_else(|| panic!("bfchar entry {entry:?}"));
            let cid = cid.strip_prefix('<').and_then(|c| c.strip_suffix('>')).unwrap_or_else(|| panic!("CID {entry:?}"));
            assert_eq!(cid.len(), 4, "CID {cid}");
            assert!(cids.insert(u32::from_str_radix(cid, 16).unwrap_or_else(|_| panic!("CID {cid}"))), "CID {cid} listed twice");
            let dst = dst.strip_prefix('<').and_then(|c| c.strip_suffix('>')).unwrap_or_else(|| panic!("text {entry:?}"));
            assert!(dst.len().is_multiple_of(4) && !dst.is_empty() && dst.len() <= MAX_CLUSTER_UNITS * 4, "text {dst:?}");
            let units: Vec<u16> =
                (0..dst.len() / 4).map(|i| u16::from_str_radix(&dst[i * 4..i * 4 + 4], 16).unwrap_or_else(|_| panic!("{dst}"))).collect();
            assert!(
                (lone_surrogate && units.len() == 1) || char::decode_utf16(units.iter().copied()).all(|c| c.is_ok()),
                "unpaired surrogate in {dst}"
            );
        }
        assert_eq!(lines.next(), Some("endbfchar"), "the block holds the count it declares");
    }
}

/// Hand-written seeds: each kind of operation on each glyph count.
pub fn pdf_seeds() -> Vec<(&'static str, Vec<u8>)> {
    let mut out = Vec::new();
    for sel in 0..5u8 {
        let mut s = vec![sel];
        // encode 'A', a ligature of two code points, its repeat, an empty-text glyph, .notdef past the count, a
        // placed cluster with an astral code point and a lone surrogate
        s.extend_from_slice(&[0, 0, 0, 0x41]);
        s.extend_from_slice(&[1, 0, 0, 50, 2, 0, 0x06, 0x44, 0, 0x06, 0x27]);
        s.extend_from_slice(&[1, 0, 0, 50, 2, 0, 0x06, 0x44, 0, 0x06, 0x27]);
        s.extend_from_slice(&[1, 0, 0, 51, 0]);
        s.extend_from_slice(&[1, 0x01, 0x00, 0x00, 1, 0, 0x27, 0x13]);
        s.extend_from_slice(&[2, 0, 0, 7, 3, 0x01, 0xf6, 0x00, 0, 0xd8, 0x00, 0x11, 0x00, 0x00]);
        out.push(("pdf_encode_gid", s));
    }
    out
}
