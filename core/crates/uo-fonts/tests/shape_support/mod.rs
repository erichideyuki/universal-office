//! Shared by the shaping tests (`tests/shape.rs`, `tests/shape_memory.rs`): the OFL Noto fonts of
//! `core/tests/fixtures/fonts-shape` (a test returns early when its font is missing), requests, text pools, the
//! invariants every shaped item keeps, and generated hostile fonts (`uo_testkit::generate::sfnt` through
//! `b_support`, plus seeded mutations of the Noto fonts). No proprietary font bytes anywhere.
#![allow(dead_code, clippy::unwrap_used, clippy::panic)]

use std::path::PathBuf;
use std::sync::Arc;

use crate::b_support::{Font, mutate, quirk_fonts};
use uo_fonts::shape::{ClusterLevel, Dir, FeatureSetting, Script, ShapeRequest, ShapeScratch, ShapedGlyph};
use uo_fonts::{Face, FontLimits, Tag};

/// The fixture directory of the shaping fonts.
pub fn fonts_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../tests/fixtures/fonts-shape")
}

/// The four fixture fonts.
pub const NOTO: [&str; 4] =
    ["NotoNaskhArabic-Regular.ttf", "NotoSansHebrew-Regular.ttf", "NotoSansDevanagari-Regular.ttf", "NotoSansThai-Regular.ttf"];

pub fn noto_bytes(name: &str) -> Option<Arc<[u8]>> {
    match std::fs::read(fonts_dir().join(name)) {
        Ok(b) => Some(Arc::from(b)),
        Err(_) => {
            eprintln!("skipped: {name} is not in core/tests/fixtures/fonts-shape");
            None
        }
    }
}

pub fn noto(name: &str) -> Option<Face> {
    noto_with(name, &FontLimits::DEFAULT)
}

pub fn noto_with(name: &str, limits: &FontLimits) -> Option<Face> {
    Some(Face::parse(noto_bytes(name)?, limits).unwrap())
}

pub fn u16s(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

/// The features an Arabic layout would list (the discretionary ones HarfBuzz turns on for Arabic).
pub const ARABIC_FEATURES: &[FeatureSetting] = &[
    FeatureSetting::on(Tag(*b"calt")),
    FeatureSetting::on(Tag(*b"clig")),
    FeatureSetting::on(Tag(*b"curs")),
    FeatureSetting::on(Tag(*b"kern")),
    FeatureSetting::on(Tag(*b"liga")),
    FeatureSetting::on(Tag(*b"rclt")),
];

pub fn req<'a>(
    text: &'a [u16],
    range: std::ops::Range<u32>,
    script: Script,
    direction: Dir,
    features: &'a [FeatureSetting],
) -> ShapeRequest<'a> {
    ShapeRequest { text, range, script, direction, language: None, features, cluster_level: ClusterLevel::MonotoneGraphemes }
}

/// The whole text as one item.
pub fn shape_all(face: &Face, text: &[u16], script: Script, dir: Dir, features: &[FeatureSetting]) -> Vec<ShapedGlyph> {
    let mut out = Vec::new();
    face.shape(&req(text, 0..text.len() as u32, script, dir, features), &mut ShapeScratch::new(), &mut out).unwrap();
    out
}

/// What every shaped item keeps: glyph ids inside the font, clusters inside the item and monotone in visual order for
/// the monotone levels, the glyph count under the cap, and every cluster start a unit of the item.
pub fn check_invariants(face: &Face, text: &[u16], req: &ShapeRequest<'_>, out: &[ShapedGlyph]) {
    let units = (req.range.end - req.range.start) as usize;
    assert!(out.len() <= units * face.limits().max_shape_glyphs as usize, "{} glyphs for {units} units", out.len());
    for g in out {
        assert!(g.gid < u32::from(face.num_glyphs()).max(1), "{g:?}");
        assert!(req.range.contains(&g.cluster), "{g:?} outside {:?}", req.range);
        // a cluster starts at a code point, never on the low half of a surrogate pair
        let c = g.cluster as usize;
        let low = (0xDC00..0xE000).contains(&text[c]);
        assert!(!(low && c > 0 && (0xD800..0xDC00).contains(&text[c - 1])), "{g:?}");
    }
    if matches!(req.cluster_level, ClusterLevel::MonotoneGraphemes | ClusterLevel::MonotoneCharacters) {
        let ok = match req.direction {
            Dir::Ltr => out.windows(2).all(|w| w[0].cluster <= w[1].cluster),
            Dir::Rtl => out.windows(2).all(|w| w[0].cluster >= w[1].cluster),
        };
        assert!(ok, "clusters not monotone: {out:?}");
    }
}

/// Code point pools of the random-text tests: letters, marks, joiners and the script's spaces and digits.
pub const ARABIC_POOL: [u32; 24] = [
    0x627, 0x628, 0x62A, 0x62C, 0x62D, 0x633, 0x639, 0x641, 0x642, 0x643, 0x644, 0x645, 0x646, 0x647, 0x648, 0x64A, 0x64E, 0x64F, 0x650,
    0x651, 0x652, 0x640, 0x200D, 0x20,
];
pub const HEBREW_POOL: [u32; 16] =
    [0x5D0, 0x5D1, 0x5D2, 0x5D3, 0x5D4, 0x5DC, 0x5DD, 0x5DE, 0x5E9, 0x5B0, 0x5B7, 0x5B8, 0x5BC, 0x5C1, 0x5C2, 0x20];
pub const DEVANAGARI_POOL: [u32; 20] = [
    0x915, 0x916, 0x917, 0x924, 0x928, 0x92A, 0x92E, 0x930, 0x937, 0x938, 0x94D, 0x93F, 0x940, 0x947, 0x94B, 0x902, 0x901, 0x93C, 0x200D,
    0x20,
];
pub const THAI_POOL: [u32; 16] =
    [0xE01, 0xE02, 0xE07, 0xE17, 0xE19, 0xE1B, 0xE21, 0xE2D, 0xE31, 0xE33, 0xE34, 0xE35, 0xE38, 0xE48, 0xE49, 0x20];

/// Generated fonts for the no-panic tests: the quirk fonts of frontier B with the basic font, seeded mutations of the
/// basic font and of the Noto fonts (the mutations land in GSUB/GPOS/GDEF most of the time, the bulk of those files).
pub fn hostile_fonts() -> Vec<Vec<u8>> {
    let mut out: Vec<Vec<u8>> = quirk_fonts().into_iter().map(|(_, b)| b).collect();
    let basic = Font::basic().build();
    out.extend(mutate(&basic, 7, 40));
    for (i, name) in NOTO.iter().enumerate() {
        if let Some(b) = noto_bytes(name) {
            out.extend(mutate(&b, 100 + i as u32, 25));
        }
    }
    out
}

/// A font `Face::parse` accepts and the shaper reads: glyphs 1..=3 for `A`..`C`, advances 500/600/700.
pub fn simple_font() -> Vec<u8> {
    Font::basic().build()
}

/// A small deterministic generator (the seeds of the random-text tests are fixed).
pub struct Lcg(pub u64);

impl Lcg {
    pub fn below(&mut self, n: u32) -> u32 {
        self.0 = self.0.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
        if n == 0 { 0 } else { ((self.0 >> 33) as u32) % n }
    }
}
