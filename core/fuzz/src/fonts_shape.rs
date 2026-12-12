//! Fuzz targets of `uo_fonts::shape` (record `core/docs/modules/uo-fonts-shape.md`, "Security").
//!
//! harfrust runs with `panic = "abort"` in the wasm: a panic there kills the module, so both targets look for panics,
//! hangs and broken invariants. `fonts_shape` takes hostile font bytes with random text, script, direction, language
//! and features; `fonts_shape_text` takes the good OFL Noto fonts of `core/tests/fixtures/fonts-shape` (or the
//! generated base font without them) with random text from the complex-script blocks, so the Indic, Khmer, Myanmar,
//! USE and Arabic machines see random syllables and mark sequences. Invariants: clusters inside the item, glyph ids
//! below the face's glyph count, the glyph count within the cap, and the same output from a fresh face.

use std::path::Path;
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant};

use uo_fonts::shape::{
    ClusterLevel, DISCRETIONARY_DEFAULTS, Dir, FeatureSetting, Script, ShapeError, ShapeRequest, ShapeScratch, ShapedGlyph, itemize,
};
use uo_fonts::{Face, FontLimits, Tag};

use crate::fonts::{FONT_LIMITS, font_with};

/// The longest one shape call may take (harfrust bounds its work by the item's length; 256 units at most).
const CALL_BOUND: Duration = Duration::from_secs(2);

const SCRIPTS: [Script; 16] = [
    Script::ARABIC,
    Script::HEBREW,
    Script::DEVANAGARI,
    Script::BENGALI,
    Script::TAMIL,
    Script::THAI,
    Script::LAO,
    Script::TIBETAN,
    Script::MYANMAR,
    Script::KHMER,
    Script::MONGOLIAN,
    Script::SYRIAC,
    Script::JAVANESE,
    Script::HANGUL,
    Script::LATIN,
    Script::COMMON,
];

const LANGS: [Option<&str>; 8] = [None, Some("ar"), Some("fa-IR"), Some("ur"), Some("hi"), Some("th"), Some("x-bad_tag!"), Some("")];

const EXTRA_FEATURES: [Tag; 6] = [Tag(*b"smcp"), Tag(*b"salt"), Tag(*b"ss01"), Tag(*b"zzzz"), Tag(*b"init"), Tag(*b"locl")];

/// The code point blocks of the random text: (first, count).
const BLOCKS: [(u32, u32); 16] = [
    (0x600, 0x100),  // Arabic
    (0x590, 0x70),   // Hebrew
    (0x900, 0x80),   // Devanagari
    (0x980, 0x80),   // Bengali
    (0xB80, 0x80),   // Tamil
    (0xE00, 0x80),   // Thai
    (0xE80, 0x80),   // Lao
    (0xF00, 0x100),  // Tibetan
    (0x1000, 0xA0),  // Myanmar
    (0x1780, 0x80),  // Khmer
    (0x1800, 0xB0),  // Mongolian
    (0x700, 0x50),   // Syriac
    (0xA980, 0x60),  // Javanese (USE)
    (0x1100, 0x100), // Hangul jamo
    (0x200B, 0x10),  // joiners, marks of direction
    (0xFE00, 0x10),  // variation selectors
];

fn timed<R>(what: &str, f: impl FnOnce() -> R) -> R {
    let t = Instant::now();
    let r = f();
    let took = t.elapsed();
    assert!(took < CALL_BOUND, "{what} took {took:?}");
    r
}

/// UTF-16 text from pairs of bytes: a block and an offset in it, some lone surrogates and spaces.
fn text_of(data: &[u8], max: usize) -> Vec<u16> {
    let mut out = Vec::new();
    for c in data.chunks_exact(2) {
        if out.len() >= max {
            break;
        }
        let (a, b) = (c[0], c[1]);
        let cp = match a >> 4 {
            0xF if a & 0x0F == 0 => 0xD800 + u32::from(b), // a lone high surrogate
            0xF if a & 0x0F == 1 => 0x20,
            0xF if a & 0x0F == 2 => 0x1_E900 + u32::from(b & 0x3F), // Adlam, astral
            _ => {
                let (first, count) = BLOCKS[usize::from(a & 0x0F)];
                first + u32::from(b) % count
            }
        };
        if cp >= 0x1_0000 {
            let v = cp - 0x1_0000;
            out.push(0xD800 + (v >> 10) as u16);
            out.push(0xDC00 + (v & 0x3FF) as u16);
        } else {
            out.push(cp as u16);
        }
    }
    out
}

fn features_of(bits: u16) -> Vec<FeatureSetting> {
    let mut f: Vec<FeatureSetting> =
        DISCRETIONARY_DEFAULTS.iter().enumerate().filter(|(i, _)| bits >> i & 1 == 1).map(|(_, t)| FeatureSetting::on(*t)).collect();
    for (i, t) in EXTRA_FEATURES.iter().enumerate() {
        if bits >> (8 + i) & 1 == 1 {
            let range = (bits >> 14 & 1 == 1).then_some(1..4);
            f.push(FeatureSetting { tag: *t, value: u32::from(bits >> 15) + 1, range });
        }
    }
    f
}

fn check(face: &Face, req: &ShapeRequest<'_>, out: &[ShapedGlyph]) {
    let units = (req.range.end - req.range.start) as usize;
    assert!(out.len() <= units * face.limits().max_shape_glyphs as usize, "{} glyphs for {units} units", out.len());
    for g in out {
        assert!(g.gid < u32::from(face.num_glyphs()).max(1), "{g:?}");
        assert!(req.range.contains(&g.cluster), "{g:?} outside {:?}", req.range);
    }
    if matches!(req.cluster_level, ClusterLevel::MonotoneGraphemes | ClusterLevel::MonotoneCharacters) {
        let ok = match req.direction {
            Dir::Ltr => out.windows(2).all(|w| w[0].cluster <= w[1].cluster),
            Dir::Rtl => out.windows(2).all(|w| w[0].cluster >= w[1].cluster),
        };
        assert!(ok, "clusters not monotone: {out:?}");
    }
}

/// Shapes the request on `face`, checks the invariants, and compares with a fresh face of the same bytes.
fn shape_and_check(face: &Face, req: &ShapeRequest<'_>, scratch: &mut ShapeScratch) {
    let mut out = Vec::new();
    let r = timed("Face::shape", || face.shape(req, scratch, &mut out));
    if r.is_err() {
        assert!(out.is_empty(), "an error leaves the output as it was");
        return;
    }
    check(face, req, &out);
    let fresh = Face::parse(Arc::clone(face.bytes()), face.limits()).unwrap();
    let mut again = Vec::new();
    let r2 = fresh.shape(req, &mut ShapeScratch::new(), &mut again);
    assert_eq!(r2, Ok(()));
    assert_eq!(out, again, "a fresh face shapes the same");
}

fn split_text_font(data: &[u8]) -> (u8, u16, &[u8], &[u8]) {
    let (sel, rest) = data.split_first().map_or((0, &[][..]), |(s, r)| (*s, r));
    let bits = rest.get(..2).map_or(0, |b| u16::from_be_bytes([b[0], b[1]]));
    let rest = rest.get(2..).unwrap_or(&[]);
    let n = usize::from(rest.first().copied().unwrap_or(0) & 0x7F) * 2;
    let rest = rest.get(1..).unwrap_or(&[]);
    let (text, font) = rest.split_at(n.min(rest.len()));
    (sel, bits, text, font)
}

fn request_of<'a>(sel: u8, text: &'a [u16], features: &'a [FeatureSetting]) -> ShapeRequest<'a> {
    let len = text.len() as u32;
    let start = u32::from(sel & 0x03).min(len);
    let end = len.saturating_sub(u32::from(sel >> 2 & 0x01)).max(start);
    let script = if sel & 0x80 == 0 {
        text.first().map_or(Script::ARABIC, |u| script_of_first(u32::from(*u)))
    } else {
        SCRIPTS[usize::from(sel >> 3 & 0x0F)]
    };
    ShapeRequest {
        text,
        range: start..end,
        script,
        direction: if sel & 0x40 == 0 { Dir::Rtl } else { Dir::Ltr },
        language: LANGS[usize::from(sel >> 3 & 0x07)],
        features,
        cluster_level: [
            ClusterLevel::MonotoneGraphemes,
            ClusterLevel::MonotoneCharacters,
            ClusterLevel::Characters,
            ClusterLevel::Graphemes,
        ][usize::from(sel >> 4 & 0x03)],
    }
}

fn script_of_first(cp: u32) -> Script {
    // the itemizer's script of the first code point (one item)
    let mut items = Vec::new();
    let unit = [u16::try_from(cp).unwrap_or(0xFFFD)];
    itemize(&unit, &[], 256, &mut items);
    items.first().map_or(Script::COMMON, |i| i.script)
}

/// `fonts_shape`: hostile font bytes (the tail of the input) with random text, script, direction, language, cluster
/// level and features (the head).
pub fn fonts_shape(data: &[u8]) {
    let (sel, bits, text, font) = split_text_font(data);
    let text = text_of(text, 128);
    let features = features_of(bits);
    let limits = if sel & 0x20 == 0 { FONT_LIMITS } else { FontLimits { max_shape_units: 16, max_shape_glyphs: 2, ..FONT_LIMITS } };
    let Ok(face) = Face::parse(Arc::from(font), &limits) else { return };
    let req = request_of(sel, &text, &features);
    let mut scratch = ShapeScratch::new();
    shape_and_check(&face, &req, &mut scratch);
    // the scratch reused on the next item of the paragraph
    if req.range.end < text.len() as u32 {
        let next = ShapeRequest { range: req.range.end..text.len() as u32, ..req.clone() };
        shape_and_check(&face, &next, &mut scratch);
    }
}

fn good_fonts() -> &'static [Face] {
    static FONTS: OnceLock<Vec<Face>> = OnceLock::new();
    FONTS.get_or_init(|| {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/fixtures/fonts-shape");
        let mut out = Vec::new();
        for name in
            ["NotoNaskhArabic-Regular.ttf", "NotoSansHebrew-Regular.ttf", "NotoSansDevanagari-Regular.ttf", "NotoSansThai-Regular.ttf"]
        {
            if let Ok(b) = std::fs::read(dir.join(name)) {
                out.push(Face::parse(Arc::from(b), &FONT_LIMITS).unwrap());
            }
        }
        out.push(Face::parse(Arc::from(font_with(false, &[])), &FONT_LIMITS).unwrap());
        out
    })
}

/// `fonts_shape_text`: the good fonts with random complex-script text, itemized as a layout would (by script and a
/// level per unit from the input), every item shaped with the paragraph as context.
pub fn fonts_shape_text(data: &[u8]) {
    let (sel, rest) = data.split_first().map_or((0, &[][..]), |(s, r)| (*s, r));
    let fonts = good_fonts();
    let face = &fonts[usize::from(sel) % fonts.len()];
    let text = text_of(rest, 256);
    let levels: Vec<u8> = rest.iter().map(|b| (b >> 7) & u8::from(sel & 0x80 != 0)).chain(std::iter::repeat(0)).take(text.len()).collect();
    let mut items = Vec::new();
    timed("itemize", || itemize(&text, &levels, 64, &mut items));
    let mut at = 0u32;
    for it in &items {
        assert_eq!(it.range.start, at, "items cover the text in order");
        assert!(it.range.end > it.range.start && it.range.end - it.range.start <= 64);
        at = it.range.end;
    }
    assert_eq!(at as usize, text.len());
    let features: Vec<FeatureSetting> =
        if sel & 0x40 != 0 { DISCRETIONARY_DEFAULTS.iter().map(|t| FeatureSetting::on(*t)).collect() } else { Vec::new() };
    let mut scratch = ShapeScratch::new();
    for it in &items {
        let req = ShapeRequest {
            text: &text,
            range: it.range.clone(),
            script: it.script,
            direction: Dir::of_level(it.level),
            language: None,
            features: &features,
            cluster_level: ClusterLevel::MonotoneGraphemes,
        };
        let mut out = Vec::new();
        match timed("Face::shape", || face.shape(&req, &mut scratch, &mut out)) {
            Ok(()) => check(face, &req, &out),
            // the bounds may stop an item (a dotted circle per mark, harfrust's operation count); nothing else may
            Err(ShapeError::Limit(_)) => assert!(out.is_empty()),
            Err(e) => panic!("{e:?} on a good font"),
        }
    }
}

/// Seeds: the Noto fixtures and the generated base font with texts of their scripts; random-text seeds for the
/// second target.
pub fn fonts_shape_seeds(repo: &Path) -> Vec<(&'static str, Vec<u8>)> {
    let mut out = Vec::new();
    let dir = repo.join("core/tests/fixtures/fonts-shape");
    let mut fonts: Vec<(u8, Vec<u8>)> = vec![(0, font_with(false, &[])), (0x40, font_with(true, &[]))];
    for (sel, name) in [(0x00u8, "NotoSansHebrew-Regular.ttf"), (0x40, "NotoSansThai-Regular.ttf"), (0x00, "NotoNaskhArabic-Regular.ttf")] {
        if let Ok(b) = std::fs::read(dir.join(name)) {
            fonts.push((sel, b));
        }
    }
    // texts as (block, offset) pairs: Arabic with marks, Hebrew with points, Thai, Devanagari conjuncts, Khmer
    let texts: [&[u8]; 5] = [
        &[0, 0x28, 0, 0x4E, 0, 0x28, 0, 0x44, 0, 0x27, 0, 0x51],
        &[1, 0x69, 1, 0x28, 1, 0x4C, 1, 0x44, 1, 0x5D],
        &[5, 0x01, 5, 0x33, 5, 0x17, 5, 0x35, 5, 0x48],
        &[2, 0x15, 2, 0x4D, 2, 0x37, 2, 0x3F, 2, 0x30, 2, 0x4D],
        &[9, 0x00, 9, 0x52, 9, 0x1A, 9, 0x36, 14, 0x02],
    ];
    for (sel, f) in &fonts {
        for t in texts {
            let mut v = vec![*sel, 0x00, 0x3F, (t.len() / 2) as u8];
            v.extend_from_slice(t);
            v.extend_from_slice(f);
            out.push(("fonts_shape", v));
        }
    }
    for (i, t) in texts.iter().enumerate() {
        for sel in [i as u8, 0x80 | i as u8, 0x40 | i as u8] {
            let mut v = vec![sel];
            v.extend_from_slice(t);
            out.push(("fonts_shape_text", v));
        }
    }
    out
}
