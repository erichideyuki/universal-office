//! The memory gate of `uo_fonts::shape` (record `core/docs/modules/uo-fonts-shape.md`, "Memory"), measured with
//! `uo-alloc`: M1 (a fresh face shaped and dropped returns live bytes exactly), M2 (a soak over the fonts, texts and
//! more plan keys than the cache holds is flat, and back to the start when the faces go), M3 (bytes allocated and
//! peak per call at 20 and 250 units, the scratch buffer, the hostile-font peak, and how `Face::heap_bytes` predicts
//! what the shaper keeps), M5 (the plan cache filled past its cap). Run `cargo test --release -p uo-fonts --features
//! shape --test shape_memory -- --nocapture --test-threads=1` to see the numbers.
#![cfg(feature = "shape")]
#![allow(clippy::unwrap_used, clippy::panic)]

mod b_support;
mod shape_support;

use std::sync::Arc;

use shape_support::*;
use uo_alloc::{assert_flat, assert_no_leak, measure, soak, thread_stats};
use uo_fonts::shape::{Dir, FeatureSetting, PLAN_CACHE_CAP, SCRATCH_KEEP_GLYPHS, Script, ShapeRequest, ShapeScratch, ShapedGlyph, itemize};
use uo_fonts::{Face, FontLimits, Tag, clear_caches};

/// A fixture font with its script, direction and texts.
type Case = (Arc<[u8]>, Script, Dir, Vec<Vec<u16>>);

/// The fixture fonts with their script, direction and eight texts each (words, marks, conjuncts, a sentence).
fn corpus() -> Vec<Case> {
    let sets: [(&str, Script, Dir, [&str; 8]); 4] = [
        (
            "NotoNaskhArabic-Regular.ttf",
            Script::ARABIC,
            Dir::Rtl,
            ["ببب", "لا", "سلام", "بَّبِ", "كتابة عربية", "ٱللَّهِ", "مرحبا بالعالم", "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ"],
        ),
        ("NotoSansHebrew-Regular.ttf", Script::HEBREW, Dir::Rtl, ["שָׁלוֹם", "(א)", "עברית", "בְּרֵאשִׁית", "שלום עולם", "אב", "ש", "מִן"]),
        ("NotoSansDevanagari-Regular.ttf", Script::DEVANAGARI, Dir::Ltr, ["क्ष", "कि", "र्क", "नमस्ते दुनिया", "हिन्दी", "श्री", "द्ध", "क्त्र्य"]),
        ("NotoSansThai-Regular.ttf", Script::THAI, Dir::Ltr, ["กำ", "ที่", "ภาษาไทย", "สวัสดี", "น้ำ", "ปู่", "ฎุ", "กรุงเทพมหานคร"]),
    ];
    sets.into_iter().filter_map(|(f, s, d, texts)| Some((noto_bytes(f)?, s, d, texts.iter().map(|t| u16s(t)).collect()))).collect()
}

/// 25 plan keys (language × feature set): more than the cache holds, and a divisor of the sample period, so every
/// sample sees the same cached plans.
fn keys() -> Vec<(Option<&'static str>, Vec<FeatureSetting>)> {
    let langs = [None, Some("ar"), Some("fa"), Some("ur"), Some("he")];
    let sets: [&[&[u8; 4]]; 5] = [&[], &[b"kern"], &[b"liga", b"calt"], &[b"kern", b"curs", b"liga"], &[b"clig"]];
    let mut out = Vec::new();
    for l in langs {
        for s in sets {
            out.push((l, s.iter().map(|t| FeatureSetting::on(Tag(**t))).collect()));
        }
    }
    out
}

fn shape_once(
    face: &Face,
    text: &[u16],
    script: Script,
    dir: Dir,
    lang: Option<&str>,
    f: &[FeatureSetting],
    scratch: &mut ShapeScratch,
) -> Vec<ShapedGlyph> {
    let mut out = Vec::new();
    let r = ShapeRequest { language: lang, ..req(text, 0..text.len() as u32, script, dir, f) };
    face.shape(&r, scratch, &mut out).unwrap();
    out
}

#[test]
fn m1_a_fresh_face_shaped_and_dropped_returns_exactly() {
    clear_caches();
    let corpus = corpus();
    for (bytes, script, dir, texts) in &corpus {
        assert_no_leak(|| {
            let face = Face::parse(Arc::clone(bytes), &FontLimits::DEFAULT).unwrap();
            let mut scratch = ShapeScratch::new();
            let mut all = Vec::new();
            for t in texts {
                all.extend(shape_once(&face, t, *script, *dir, None, ARABIC_FEATURES, &mut scratch));
            }
            assert!(!all.is_empty());
            (face, scratch, all)
        });
    }
    // a face the shaper refuses, the limit errors and itemization leak nothing either
    let mut odd = b_support::Font::basic();
    odd.options.version = 0xDEAD_BEEF;
    let odd: Arc<[u8]> = Arc::from(odd.build());
    assert_no_leak(|| {
        let face = Face::parse(Arc::clone(&odd), &FontLimits::DEFAULT).unwrap();
        let t = u16s("AB");
        let mut out = Vec::new();
        assert!(face.shape(&req(&t, 0..2, Script::LATIN, Dir::Ltr, &[]), &mut ShapeScratch::new(), &mut out).is_err());
        let long = u16s(&"ب".repeat(300));
        assert!(face.shape(&req(&long, 0..300, Script::ARABIC, Dir::Rtl, &[]), &mut ShapeScratch::new(), &mut out).is_err());
    });
    assert_no_leak(|| {
        let mut items = Vec::new();
        itemize(&u16s(&"ab שָׁלוֹם क्ष กำ ".repeat(40)), &[], 64, &mut items);
        items
    });
}

#[test]
fn m2_soak_is_flat_and_returns_when_the_faces_go() {
    clear_caches();
    let corpus = corpus();
    if corpus.is_empty() {
        return;
    }
    let keys = keys();
    let start = thread_stats().live;
    let kept;
    {
        let faces: Vec<Face> = corpus.iter().map(|(b, ..)| Face::parse(Arc::clone(b), &FontLimits::DEFAULT).unwrap()).collect();
        let mut scratch = ShapeScratch::new();
        let mut out = Vec::with_capacity(4096);
        let series = soak(10_000, 50, |i| {
            let (lang, f) = &keys[i % keys.len()];
            for (face, (_, script, dir, texts)) in faces.iter().zip(&corpus) {
                for t in texts {
                    out.clear();
                    let r = ShapeRequest { language: *lang, ..req(t, 0..t.len() as u32, *script, *dir, f) };
                    face.shape(&r, &mut scratch, &mut out).unwrap();
                }
            }
        });
        // warm-up: 200 iterations (4 samples), then flat to the byte
        assert_flat(&series, 4, 0);
        for f in &faces {
            assert_eq!(f.shape_plan_count(), PLAN_CACHE_CAP);
        }
        kept = series[4] - series[0];
    }
    assert_eq!(thread_stats().live, start, "the faces and the scratch went: back to the start");
    // printed after the measure: the test harness captures output into a buffer that counts as live bytes
    println!("m2: live after warm-up {kept} B above the start (faces, shaper data, 8 plans each, scratch)");
}

#[test]
fn m3_cost_per_call_and_the_heap_estimate() {
    clear_caches();
    let corpus = corpus();
    for (bytes, script, dir, texts) in &corpus {
        let face = Face::parse(Arc::clone(bytes), &FontLimits::DEFAULT).unwrap();
        let before = face.heap_bytes();
        // the first shape creates the shaper's data and one plan
        let mut scratch = ShapeScratch::new();
        let (first, first_use) = measure(|| shape_once(&face, &texts[0], *script, *dir, None, ARABIC_FEATURES, &mut scratch));
        drop(first);
        // what the face keeps: shape every text once more on a fresh face, then measure what stays after the outputs go
        let face2 = Face::parse(Arc::clone(bytes), &FontLimits::DEFAULT).unwrap();
        let live0 = thread_stats().live;
        {
            let mut s = ShapeScratch::new();
            for t in texts {
                drop(shape_once(&face2, t, *script, *dir, None, ARABIC_FEATURES, &mut s));
            }
        }
        let kept = thread_stats().live - live0;
        let estimate = face2.heap_bytes() - before;
        // per call, warm: 20 units and 250 units (the largest item under the 256-unit limit)
        let t20: Vec<u16> = texts.iter().flatten().copied().cycle().take(20).collect();
        let t250: Vec<u16> = texts.iter().flat_map(|t| t.iter().copied().chain([0x20])).cycle().take(250).collect();
        let mut warm = ShapeScratch::new();
        drop(shape_once(&face, &t20, *script, *dir, None, ARABIC_FEATURES, &mut warm));
        drop(shape_once(&face, &t250, *script, *dir, None, ARABIC_FEATURES, &mut warm));
        let (g20, u20) = measure(|| shape_once(&face, &t20, *script, *dir, None, ARABIC_FEATURES, &mut warm));
        let (g250, u250) = measure(|| shape_once(&face, &t250, *script, *dir, None, ARABIC_FEATURES, &mut warm));
        let name = format!("{:?}", script);
        println!(
            "m3 {name}: tables {} B; first shape alloc {} peak {}; kept by the face after 8 texts {kept} B, estimate {estimate} B; \
             20 units ({} glyphs): alloc {} peak {}; 250 units ({} glyphs): alloc {} peak {}",
            shaping_tables_bytes(bytes),
            first_use.allocated,
            first_use.peak_above_start,
            g20.len(),
            u20.allocated,
            u20.peak_above_start,
            g250.len(),
            u250.allocated,
            u250.peak_above_start,
        );
        // the estimate covers what the shaper keeps and is not more than twice it
        assert!(estimate as i64 >= kept, "{name}: estimate {estimate} < kept {kept}");
        assert!((estimate as i64) <= 2 * kept.max(1), "{name}: estimate {estimate} > 2 x kept {kept}");
        // warm calls allocate only the output (the scratch keeps its buffer): bounded by the glyphs
        assert!(u20.allocated <= 64 * 1024, "{name}: {u20:?}");
        assert!(u250.peak_above_start <= 256 * 1024, "{name}: {u250:?}");
    }
}

/// GSUB + GPOS + GDEF (+ morx, kerx, kern) bytes, as `Face::heap_bytes` counts them.
fn shaping_tables_bytes(bytes: &[u8]) -> usize {
    let face = Face::parse(Arc::from(bytes), &FontLimits::DEFAULT).unwrap();
    [b"GSUB", b"GPOS", b"GDEF", b"morx", b"kerx", b"kern"].iter().filter_map(|t| face.table(Tag(**t))).map(|r| r.length as usize).sum()
}

#[test]
fn m3_scratch_is_dropped_past_its_threshold() {
    let Some(bytes) = noto_bytes("NotoSansThai-Regular.ttf") else { return };
    let face = Face::parse(bytes, &FontLimits { max_shape_units: 4096, ..FontLimits::DEFAULT }).unwrap();
    let mut scratch = ShapeScratch::new();
    let small = u16s("กำ");
    let big: Vec<u16> = u16s(&"กำ".repeat(800));
    drop(shape_once(&face, &small, Script::THAI, Dir::Ltr, None, &[], &mut scratch));
    // warm small calls keep a small buffer
    let live_small = thread_stats().live;
    drop(shape_once(&face, &small, Script::THAI, Dir::Ltr, None, &[], &mut scratch));
    assert_eq!(thread_stats().live, live_small);
    // a call past the threshold does not leave its buffer in the scratch
    let g = shape_once(&face, &big, Script::THAI, Dir::Ltr, None, &[], &mut scratch);
    assert!(g.len() > SCRATCH_KEEP_GLYPHS);
    drop(g);
    let after_big = thread_stats().live;
    assert!(after_big <= live_small, "a {after_big} B scratch kept after a big item (small: {live_small} B)");
}

#[test]
fn m3_hostile_fonts_peak() {
    // the worst peak per call over the generated hostile fonts and the longest allowed item
    let text: Vec<u16> = u16s(&"ببب لا بَّ शक्ति र्क กำที่ ".repeat(8)).into_iter().take(256).collect();
    let mut worst = (0i64, 0u64);
    for bytes in hostile_fonts() {
        let Ok(face) = Face::parse(Arc::from(bytes), &FontLimits::DEFAULT) else { continue };
        for (script, dir) in [(Script::ARABIC, Dir::Rtl), (Script::DEVANAGARI, Dir::Ltr)] {
            let mut scratch = ShapeScratch::new();
            let ((), u) = measure(|| {
                let mut out = Vec::new();
                let _ = face.shape(&req(&text, 0..text.len() as u32, script, dir, ARABIC_FEATURES), &mut scratch, &mut out);
            });
            worst = (worst.0.max(u.peak_above_start), worst.1.max(u.allocated));
        }
    }
    println!("m3 hostile: worst peak {} B, worst allocated {} B per call (256 units)", worst.0, worst.1);
    assert!(worst.0 < 64 << 20);
}

#[test]
fn m5_plan_cache_past_its_cap() {
    clear_caches();
    let Some(bytes) = noto_bytes("NotoNaskhArabic-Regular.ttf") else { return };
    let t = u16s("سلام");
    let keys = keys();
    let (mut at_cap, mut after) = (0i64, 0i64);
    assert_no_leak(|| {
        let start = thread_stats().live;
        let face = Face::parse(Arc::clone(&bytes), &FontLimits::DEFAULT).unwrap();
        let mut scratch = ShapeScratch::new();
        for (i, (lang, f)) in keys.iter().enumerate() {
            drop(shape_once(&face, &t, Script::ARABIC, Dir::Rtl, *lang, f, &mut scratch));
            assert_eq!(face.shape_plan_count(), (i + 1).min(PLAN_CACHE_CAP));
            if i + 1 == PLAN_CACHE_CAP {
                at_cap = thread_stats().live - start;
            }
        }
        // past the cap the plans are replaced, not added: live stays near the value at the cap
        after = thread_stats().live - start;
        assert!((after - at_cap).abs() < 64 * 1024, "{at_cap} -> {after}");
        face
    });
    println!("m5: shaper + scratch live at the cap {at_cap} B, after {} keys {after} B", keys.len());
}
