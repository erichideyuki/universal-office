//! `uo_fonts::shape` (feature `shape`, record `core/docs/modules/uo-fonts-shape.md`): shaping of Arabic (joining,
//! lam-alef, tashkeel), Hebrew with niqqud, Devanagari conjuncts and reordering and Thai against the OFL Noto TTFs of
//! `core/tests/fixtures/fonts-shape` (a test skips when its font is missing), the itemization, the limits, the plan
//! cache, the scratch buffer and the no-panic rule on generated hostile fonts.
#![cfg(feature = "shape")]
#![allow(clippy::unwrap_used, clippy::panic)]

mod b_support;
mod shape_support;

use std::sync::Arc;

use shape_support::*;
use uo_fonts::shape::{
    ClusterLevel, DISCRETIONARY_DEFAULTS, Dir, FeatureSetting, PLAN_CACHE_CAP, Script, ShapeError, ShapeItem, ShapeRequest, ShapeScratch,
    ShapedGlyph, itemize, needs_shaping,
};
use uo_fonts::{Face, FontLimits, LimitKind, Tag};

fn cmap(face: &Face, s: &str) -> Vec<u32> {
    s.chars().map(|c| face.glyph_id(c as u32)).collect()
}

#[test]
fn face_stays_send_and_sync() {
    fn assert_send_sync<T: Send + Sync>() {}
    assert_send_sync::<Face>();
    assert_send_sync::<ShapeScratch>();
    assert_send_sync::<ShapedGlyph>();
    assert_eq!(size_of::<ShapedGlyph>(), 24);
}

/// The glyphs with an advance (Noto Naskh draws the dots of beh, teh... as positioned marks of a dotless base).
fn bases(g: &[ShapedGlyph]) -> Vec<ShapedGlyph> {
    g.iter().filter(|x| x.x_advance != 0).copied().collect()
}

#[test]
fn arabic_joining_forms() {
    let Some(face) = noto("NotoNaskhArabic-Regular.ttf") else { return };
    // beh beh beh: initial, medial, final — three bases, none the isolated (nominal) glyph, all different
    let text = u16s("ببب");
    let g = shape_all(&face, &text, Script::ARABIC, Dir::Rtl, ARABIC_FEATURES);
    let b = bases(&g);
    assert_eq!(b.len(), 3, "{g:?}");
    let iso = face.glyph_id(0x628);
    assert!(b.iter().all(|x| x.gid != iso && x.gid != 0), "{g:?}");
    assert_ne!(b[0].gid, b[1].gid);
    assert_ne!(b[1].gid, b[2].gid);
    // visual order: the first base drawn (leftmost) is the last letter
    assert_eq!(b.iter().map(|x| x.cluster).collect::<Vec<_>>(), vec![2, 1, 0]);
    // the dots are marks of their letter's cluster, placed by GPOS
    for m in g.iter().filter(|x| x.x_advance == 0) {
        assert!(b.iter().any(|x| x.cluster == m.cluster) && (m.x_offset != 0 || m.y_offset != 0), "{m:?}");
    }
    // alef alone is its nominal glyph
    let one = shape_all(&face, &u16s("ا"), Script::ARABIC, Dir::Rtl, ARABIC_FEATURES);
    assert_eq!(one.iter().map(|x| x.gid).collect::<Vec<_>>(), vec![face.glyph_id(0x627)]);
    // the advances come from the face's hmtx (the engine's rule), in font units; these letters have no kerning pair
    for x in &b {
        assert_eq!(x.x_advance, i32::from(face.advance_width(x.gid)), "{x:?}");
    }
}

#[test]
fn arabic_lam_alef() {
    let Some(face) = noto("NotoNaskhArabic-Regular.ttf") else { return };
    // Noto Naskh draws lam-alef as two contextual forms (Arial has one ligature glyph): the lam before an alef is
    // not the lam before a meem, and the alef after a lam is not its nominal glyph
    let la = shape_all(&face, &u16s("لا"), Script::ARABIC, Dir::Rtl, ARABIC_FEATURES);
    let lm = shape_all(&face, &u16s("لم"), Script::ARABIC, Dir::Rtl, ARABIC_FEATURES);
    assert_eq!(la.iter().map(|x| x.cluster).collect::<Vec<_>>(), vec![1, 0]);
    assert_ne!(la[1].gid, lm[1].gid, "{la:?} {lm:?}");
    assert_ne!(la[0].gid, face.glyph_id(0x627));
    assert!(!cmap(&face, "لا").contains(&la[1].gid));
    // the presentation form U+FEFB is its own (nominal) glyph
    let pf = shape_all(&face, &u16s("\u{FEFB}"), Script::ARABIC, Dir::Rtl, ARABIC_FEATURES);
    assert_eq!(pf.len(), 1);
    assert_eq!(pf[0].gid, face.glyph_id(0xFEFB));
    // inside a word the medial lam before alef has its own form too
    let w = shape_all(&face, &u16s("سلام"), Script::ARABIC, Dir::Rtl, ARABIC_FEATURES);
    let wl = shape_all(&face, &u16s("سلم"), Script::ARABIC, Dir::Rtl, ARABIC_FEATURES);
    assert_eq!(w.len(), 4, "{w:?}");
    assert_ne!(w[2].gid, wl[1].gid, "{w:?} {wl:?}");
}

#[test]
fn arabic_tashkeel_are_positioned_marks() {
    let Some(face) = noto("NotoNaskhArabic-Regular.ttf") else { return };
    // beh + fatha + shadda, then beh + kasra
    let text = u16s("بَّبِ");
    let g = shape_all(&face, &text, Script::ARABIC, Dir::Rtl, ARABIC_FEATURES);
    assert_eq!(bases(&g).len(), 2, "{g:?}");
    for (cp, cluster) in [(0x64E, 0), (0x651, 0), (0x650, 3)] {
        let m = g.iter().find(|x| x.gid == face.glyph_id(cp)).unwrap_or_else(|| panic!("U+{cp:04X} missing in {g:?}"));
        // on its base: the cluster of a base glyph, zero advance, moved by GPOS mark attachment
        assert_eq!((m.cluster, m.x_advance), (cluster, 0), "{m:?}");
        assert!(m.x_offset != 0 || m.y_offset != 0, "{m:?}");
    }
    // fatha above (y up), kasra below
    let fatha = g.iter().find(|x| x.gid == face.glyph_id(0x64E)).unwrap();
    let kasra = g.iter().find(|x| x.gid == face.glyph_id(0x650)).unwrap();
    assert!(fatha.y_offset > kasra.y_offset, "{fatha:?} {kasra:?}");
    // shadda + fatha: the stack puts the fatha above the shadda (mkmk)
    let shadda = g.iter().find(|x| x.gid == face.glyph_id(0x651)).unwrap();
    assert!(fatha.y_offset > shadda.y_offset, "{fatha:?} {shadda:?}");
}

#[test]
fn arabic_joining_continues_across_item_boundaries() {
    let Some(face) = noto("NotoNaskhArabic-Regular.ttf") else { return };
    // "ببب" shaped as three one-letter items with the paragraph as context gives the same forms as one item
    let text = u16s("ببب");
    let whole = bases(&shape_all(&face, &text, Script::ARABIC, Dir::Rtl, ARABIC_FEATURES));
    let mut scratch = ShapeScratch::new();
    let mut parts = Vec::new();
    for i in 0..3u32 {
        let mut out = Vec::new();
        face.shape(&req(&text, i..i + 1, Script::ARABIC, Dir::Rtl, ARABIC_FEATURES), &mut scratch, &mut out).unwrap();
        parts.push(bases(&out)[0].gid);
    }
    let mut whole_gids: Vec<u32> = whole.iter().map(|x| x.gid).collect();
    whole_gids.reverse();
    assert_eq!(parts, whole_gids);
    // without the context (the letters as separate paragraphs) each one is isolated
    let alone = bases(&shape_all(&face, &u16s("ب"), Script::ARABIC, Dir::Rtl, ARABIC_FEATURES))[0].gid;
    assert!(parts.iter().all(|g| *g != alone));
}

#[test]
fn hebrew_niqqud() {
    let Some(face) = noto("NotoSansHebrew-Regular.ttf") else { return };
    // shalom with qamats, shin dot and holam
    let text = u16s("שָׁלוֹם");
    let g = shape_all(&face, &text, Script::HEBREW, Dir::Rtl, &[]);
    assert!(!g.is_empty() && g.iter().all(|x| x.gid != 0), "{g:?}");
    // visual order: clusters do not increase
    assert!(g.windows(2).all(|w| w[0].cluster >= w[1].cluster), "{g:?}");
    // every point is either a zero-advance mark or composed into its base (a precomposed glyph)
    let bases = g.iter().filter(|x| x.x_advance != 0).count();
    assert_eq!(bases, 4, "{g:?}");
    for m in g.iter().filter(|x| x.x_advance == 0) {
        assert!(g.iter().any(|b| b.x_advance != 0 && b.cluster == m.cluster), "{g:?}");
    }
}

#[test]
fn rtl_items_mirror_brackets() {
    let Some(face) = noto("NotoSansHebrew-Regular.ttf") else { return };
    if face.glyph_id(u32::from(b'(')) == 0 {
        return;
    }
    let text = u16s("(א)");
    let g = shape_all(&face, &text, Script::HEBREW, Dir::Rtl, &[]);
    assert_eq!(g.len(), 3);
    // visual order right to left: the logical ")" (cluster 2) is drawn first, as "(" — the mirrored glyph
    assert_eq!(g[0].cluster, 2);
    assert_eq!(g[0].gid, face.glyph_id(u32::from(b'(')));
    assert_eq!(g[2].gid, face.glyph_id(u32::from(b')')));
}

#[test]
fn devanagari_conjuncts_and_pre_base_matra() {
    let Some(face) = noto("NotoSansDevanagari-Regular.ttf") else { return };
    // ka + virama + ssa = the kssa conjunct: one glyph for three code points
    let g = shape_all(&face, &u16s("क्ष"), Script::DEVANAGARI, Dir::Ltr, &[]);
    assert_eq!(g.len(), 1, "{g:?}");
    assert!(!cmap(&face, "क्ष").contains(&g[0].gid));
    // ka + i-matra: the matra is drawn first (reordered), both in one cluster
    let g = shape_all(&face, &u16s("कि"), Script::DEVANAGARI, Dir::Ltr, &[]);
    assert_eq!(g.len(), 2, "{g:?}");
    assert_eq!(g[1].gid, face.glyph_id(0x915), "{g:?}");
    assert_eq!(g[0].cluster, g[1].cluster);
    // reph: ra + virama + ka becomes ka with a reph mark after it
    let g = shape_all(&face, &u16s("र्क"), Script::DEVANAGARI, Dir::Ltr, &[]);
    assert_eq!(g.len(), 2, "{g:?}");
    assert_eq!(g[0].gid, face.glyph_id(0x915), "{g:?}");
    // the clusters stay monotone at the default level
    let g = shape_all(&face, &u16s("नमस्ते दुनिया"), Script::DEVANAGARI, Dir::Ltr, &[]);
    assert!(g.windows(2).all(|w| w[0].cluster <= w[1].cluster), "{g:?}");
}

#[test]
fn thai_sara_am_and_marks() {
    let Some(face) = noto("NotoSansThai-Regular.ttf") else { return };
    // ko kai + sara am: sara am is decomposed (nikhahit + sara aa), so more glyphs than code points
    let g = shape_all(&face, &u16s("กำ"), Script::THAI, Dir::Ltr, &[]);
    assert_eq!(g.len(), 3, "{g:?}");
    assert!(g.iter().all(|x| x.cluster == 0 || x.cluster == 1), "{g:?}");
    assert!(g.iter().all(|x| x.gid != 0), "{g:?}");
    // a tone mark over an upper vowel is moved (GPOS mkmk or the Thai fallback)
    let g = shape_all(&face, &u16s("ที่"), Script::THAI, Dir::Ltr, &[]);
    assert_eq!(g.len(), 3, "{g:?}");
    assert!(g[1..].iter().all(|x| x.x_advance == 0), "{g:?}");
    assert!(g[2].y_offset != 0 || g[2].gid != face.glyph_id(0xE48), "{g:?}");
}

#[test]
fn discretionary_defaults_need_the_caller() {
    // Carlito (OFL, in the repository) has `liga` (fi) and `kern` (AV): harfrust applies both by default, the module
    // only when the request lists them
    let path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../shared/fonts/files/carlito-regular.ttf");
    let Ok(bytes) = std::fs::read(path) else { return };
    let face = Face::parse(Arc::from(bytes), &FontLimits::DEFAULT).unwrap();
    let text = u16s("fi AV");
    // shaped as a Latin LTR item (an odd-level item or a script fallback would take this path)
    let none = shape_all(&face, &text, Script::LATIN, Dir::Ltr, &[]);
    assert_eq!(none.len(), 5, "{none:?}");
    assert_eq!(none.iter().map(|g| g.gid).collect::<Vec<_>>(), cmap(&face, "fi AV"));
    for g in &none {
        assert_eq!(g.x_advance, i32::from(face.advance_width(g.gid)));
    }
    let liga = shape_all(&face, &text, Script::LATIN, Dir::Ltr, &[FeatureSetting::on(Tag(*b"liga"))]);
    assert_eq!(liga.len(), 4, "{liga:?}");
    let kern = shape_all(&face, &text, Script::LATIN, Dir::Ltr, &[FeatureSetting::on(Tag(*b"kern"))]);
    assert_eq!(kern.len(), 5);
    assert!(kern[3].x_advance < none[3].x_advance, "{kern:?}");
    // all of them: HarfBuzz's default horizontal shaping
    let all: Vec<FeatureSetting> = DISCRETIONARY_DEFAULTS.iter().map(|t| FeatureSetting::on(*t)).collect();
    let hb = shape_all(&face, &text, Script::LATIN, Dir::Ltr, &all);
    assert_eq!(hb.len(), 4);
    assert_eq!(hb[2].x_advance, kern[3].x_advance);
    // listing a feature off is the same as not listing it; a ranged setting applies to its units only
    assert_eq!(shape_all(&face, &text, Script::LATIN, Dir::Ltr, &[FeatureSetting::off(Tag(*b"liga"))]), none);
    let ranged = [FeatureSetting { tag: Tag(*b"kern"), value: 1, range: Some(0..2) }];
    assert_eq!(shape_all(&face, &text, Script::LATIN, Dir::Ltr, &ranged), none);
    let ranged = [FeatureSetting { tag: Tag(*b"kern"), value: 1, range: Some(3..5) }];
    assert_eq!(shape_all(&face, &text, Script::LATIN, Dir::Ltr, &ranged), kern);
}

#[test]
fn shaping_is_in_font_units_and_deterministic() {
    let Some(face) = noto("NotoNaskhArabic-Regular.ttf") else { return };
    let text = u16s("بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ");
    let a = shape_all(&face, &text, Script::ARABIC, Dir::Rtl, ARABIC_FEATURES);
    // a fresh face gives the same glyphs (the shaper's lazy caches do not change results)
    let fresh = Face::parse(Arc::clone(face.bytes()), &FontLimits::DEFAULT).unwrap();
    let b = shape_all(&fresh, &text, Script::ARABIC, Dir::Rtl, ARABIC_FEATURES);
    assert_eq!(a, b);
    let total: i64 = a.iter().map(|x| i64::from(x.x_advance)).sum();
    let upem = i64::from(face.metrics().units_per_em);
    assert!(total > upem && total < 40 * upem, "{total}");
    // clusters stay inside the item and every unit is covered
    assert!(a.iter().all(|x| (x.cluster as usize) < text.len()));
}

#[test]
fn itemize_by_script_and_level() {
    // Latin, then Hebrew at level 1 with a mark, the space between stays with the run it follows
    let text = u16s("ab שָׁ cd");
    let mut levels = vec![0u8; text.len()];
    for l in &mut levels[3..7] {
        *l = 1;
    }
    let mut items = Vec::new();
    itemize(&text, &levels, 256, &mut items);
    assert_eq!(
        items,
        vec![
            ShapeItem { range: 0..3, script: Script::LATIN, level: 0 },
            ShapeItem { range: 3..7, script: Script::HEBREW, level: 1 },
            ShapeItem { range: 7..9, script: Script::LATIN, level: 0 },
        ]
    );
    assert!(!needs_shaping(Script::LATIN, 0));
    assert!(needs_shaping(Script::LATIN, 1));
    assert!(needs_shaping(Script::HEBREW, 1));
    assert!(needs_shaping(Script::DEVANAGARI, 0));
    assert!(needs_shaping(Script::THAI, 0));
    assert!(!needs_shaping(Script::HAN, 0));
    assert!(!needs_shaping(Script::COMMON, 0));
    // a script change at one level splits; a leading Common run takes the next script
    let mut items = Vec::new();
    itemize(&u16s("1. क ب"), &[], 256, &mut items);
    assert_eq!(
        items.iter().map(|i| (i.range.clone(), i.script)).collect::<Vec<_>>(),
        vec![(0..5, Script::DEVANAGARI), (5..6, Script::ARABIC)]
    );
    // all Common stays Common
    let mut items = Vec::new();
    itemize(&u16s("12 34"), &[0; 5], 256, &mut items);
    assert_eq!(items, vec![ShapeItem { range: 0..5, script: Script::COMMON, level: 0 }]);
    // empty text, no items; appends to `out`
    itemize(&[], &[], 256, &mut items);
    assert_eq!(items.len(), 1);
}

#[test]
fn itemize_splits_long_items_at_spaces_then_clusters() {
    // 40 words of 7 units: cut after a space, never more than the limit
    let text = u16s(&"مرحبا  ".repeat(40));
    let mut items = Vec::new();
    itemize(&text, &[], 64, &mut items);
    assert!(items.len() > 1);
    let mut at = 0;
    for it in &items {
        assert_eq!(it.range.start, at);
        assert!(it.range.end - it.range.start <= 64);
        assert_eq!(it.script, Script::ARABIC);
        if it.range.end as usize != text.len() {
            assert_eq!(text[it.range.end as usize - 1], 0x20, "{it:?}");
        }
        at = it.range.end;
    }
    assert_eq!(at as usize, text.len());
    // no spaces: Devanagari syllables, never cut before a mark or after a virama
    let text = u16s(&"क्षि".repeat(40));
    let mut items = Vec::new();
    itemize(&text, &[], 30, &mut items);
    for it in &items[..items.len() - 1] {
        let next = u32::from(text[it.range.end as usize]);
        let prev = u32::from(text[it.range.end as usize - 1]);
        assert!(next != 0x94D && next != 0x93F && prev != 0x94D, "{it:?}");
        assert!(it.range.end - it.range.start <= 30);
    }
    // astral text: never inside a surrogate pair
    let text = u16s(&"𞤀".repeat(50));
    let mut items = Vec::new();
    itemize(&text, &[], 9, &mut items);
    assert!(items.iter().all(|it| !(0xDC00..0xE000).contains(&text[it.range.start as usize])));
    assert_eq!(items.last().unwrap().range.end as usize, text.len());
}

#[test]
fn limits_and_bad_requests() {
    let Some(face) = noto("NotoNaskhArabic-Regular.ttf") else { return };
    let mut scratch = ShapeScratch::new();
    let mut out = vec![ShapedGlyph { gid: 7, cluster: 0, x_advance: 0, x_offset: 0, y_offset: 0, flags: Default::default() }];
    let long = u16s(&"ب".repeat(300));
    let r = |range, f, lang| ShapeRequest { language: lang, ..req(&long, range, Script::ARABIC, Dir::Rtl, f) };
    assert_eq!(face.shape(&r(0..257, &[], None), &mut scratch, &mut out), Err(ShapeError::Limit(LimitKind::ShapeUnits)));
    assert_eq!(face.shape(&r(0..301, &[], None), &mut scratch, &mut out), Err(ShapeError::InvalidRange));
    #[allow(clippy::reversed_empty_ranges)]
    let inverted = 5..2;
    assert_eq!(face.shape(&r(inverted, &[], None), &mut scratch, &mut out), Err(ShapeError::InvalidRange));
    let many = vec![FeatureSetting::on(Tag(*b"liga")); 65];
    assert_eq!(face.shape(&r(0..4, &many, None), &mut scratch, &mut out), Err(ShapeError::Limit(LimitKind::ShapeFeatures)));
    let lang = "x".repeat(36);
    assert_eq!(face.shape(&r(0..4, &[], Some(&lang)), &mut scratch, &mut out), Err(ShapeError::Limit(LimitKind::ShapeLanguage)));
    // an error leaves `out` as it was; an empty item adds nothing
    assert_eq!(out.len(), 1);
    face.shape(&r(3..3, &[], None), &mut scratch, &mut out).unwrap();
    assert_eq!(out.len(), 1);
    // the output cap: one glyph per unit allowed, lam-alef ligature fine, a decomposing Thai sara am not
    if let Some(thai) = noto_with("NotoSansThai-Regular.ttf", &FontLimits { max_shape_glyphs: 1, ..FontLimits::DEFAULT }) {
        let t = u16s("กำ");
        let mut o = Vec::new();
        assert_eq!(
            thai.shape(&req(&t, 0..2, Script::THAI, Dir::Ltr, &[]), &mut scratch, &mut o),
            Err(ShapeError::Limit(LimitKind::ShapeGlyphs))
        );
        assert!(o.is_empty());
    }
    // a language that is not a valid tag is still a language (the default system is used)
    let mut o = Vec::new();
    face.shape(&r(0..4, &[], Some("fa-IR")), &mut scratch, &mut o).unwrap();
    face.shape(&r(0..4, &[], Some("")), &mut scratch, &mut o).unwrap();
    face.shape(&r(0..4, &[], Some("!!")), &mut scratch, &mut o).unwrap();
    assert_eq!(o.len(), 24); // each beh is a dotless base and a dot
}

#[test]
fn plan_cache_is_capped_and_lru() {
    let Some(face) = noto("NotoNaskhArabic-Regular.ttf") else { return };
    assert_eq!(face.shape_plan_count(), 0);
    let text = u16s("كتب");
    let langs = ["ar", "fa", "ur", "ps", "sd", "ku", "ug", "ks", "ms", "en", "fr", "de"];
    let mut scratch = ShapeScratch::new();
    for l in langs {
        let mut out = Vec::new();
        face.shape(&ShapeRequest { language: Some(l), ..req(&text, 0..3, Script::ARABIC, Dir::Rtl, &[]) }, &mut scratch, &mut out).unwrap();
    }
    assert_eq!(face.shape_plan_count(), PLAN_CACHE_CAP);
    // features that differ only in range share a plan
    let before = face.shape_plan_count();
    let mut out = Vec::new();
    let a = [FeatureSetting { tag: Tag(*b"kern"), value: 1, range: Some(0..1) }];
    let b = [FeatureSetting { tag: Tag(*b"kern"), value: 1, range: Some(1..2) }];
    face.shape(&req(&text, 0..3, Script::ARABIC, Dir::Rtl, &a), &mut scratch, &mut out).unwrap();
    face.shape(&req(&text, 0..3, Script::ARABIC, Dir::Rtl, &b), &mut scratch, &mut out).unwrap();
    assert_eq!(face.shape_plan_count(), before);
    // the heap estimate grows with the shaper's data
    let fresh = Face::parse(Arc::clone(face.bytes()), &FontLimits::DEFAULT).unwrap();
    let h0 = fresh.heap_bytes();
    shape_all(&fresh, &text, Script::ARABIC, Dir::Rtl, &[]);
    assert!(fresh.heap_bytes() > h0 + 10_000, "{} {}", h0, fresh.heap_bytes());
}

#[test]
fn faces_the_shaper_cannot_read_and_missing_glyphs() {
    // a face Face::parse accepts: shaped through the engine's cmap and hmtx (A, B: glyphs 1, 2; no Hebrew: .notdef)
    let face = Face::parse(Arc::from(simple_font()), &FontLimits::DEFAULT).unwrap();
    let text = u16s("ABA\u{5D0}");
    let mut scratch = ShapeScratch::new();
    let mut out = Vec::new();
    face.shape(&req(&text, 0..4, Script::LATIN, Dir::Ltr, &[]), &mut scratch, &mut out).unwrap();
    assert_eq!(out.iter().map(|g| g.gid).collect::<Vec<_>>(), vec![1, 2, 1, 0]);
    assert_eq!(out.iter().map(|g| g.x_advance).collect::<Vec<_>>(), vec![600, 700, 600, 500]);
    // an sfnt version read-fonts refuses (Face::parse does not check it): Unsupported, the caller's fallback
    let mut odd = crate::b_support::Font::basic();
    odd.options.version = 0xDEAD_BEEF;
    let face = Face::parse(Arc::from(odd.build()), &FontLimits::DEFAULT).unwrap();
    let mut out = Vec::new();
    assert_eq!(face.shape(&req(&text, 0..4, Script::LATIN, Dir::Ltr, &[]), &mut scratch, &mut out), Err(ShapeError::Unsupported));
    assert!(out.is_empty());
    assert_eq!(face.shape_plan_count(), 0);
}

#[test]
fn hostile_generated_fonts_never_panic() {
    let texts = [u16s("ببب لا بَّ"), u16s("शक्ति र्क"), u16s("กำที่"), u16s("(א)ab"), vec![0xD800, 0x628, 0xDC00, 0x200D, 0x627]];
    let mut scratch = ShapeScratch::new();
    let mut n = 0usize;
    for bytes in hostile_fonts() {
        let Ok(face) = Face::parse(Arc::from(bytes), &FontLimits::DEFAULT) else { continue };
        n += 1;
        for t in &texts {
            for (script, dir) in
                [(Script::ARABIC, Dir::Rtl), (Script::DEVANAGARI, Dir::Ltr), (Script::THAI, Dir::Ltr), (Script::HEBREW, Dir::Rtl)]
            {
                let mut out = Vec::new();
                let all: Vec<FeatureSetting> = DISCRETIONARY_DEFAULTS.iter().map(|t| FeatureSetting::on(*t)).collect();
                let r = ShapeRequest { language: Some("ar"), ..req(t, 0..t.len() as u32, script, dir, &all) };
                if face.shape(&r, &mut scratch, &mut out).is_ok() {
                    check_invariants(&face, t, &r, &out);
                }
            }
        }
    }
    assert!(n > 0);
}

#[test]
fn cluster_invariants_on_random_text() {
    let fonts: Vec<(Face, Script, Dir, &[u32])> = [
        ("NotoNaskhArabic-Regular.ttf", Script::ARABIC, Dir::Rtl, &ARABIC_POOL[..]),
        ("NotoSansHebrew-Regular.ttf", Script::HEBREW, Dir::Rtl, &HEBREW_POOL[..]),
        ("NotoSansDevanagari-Regular.ttf", Script::DEVANAGARI, Dir::Ltr, &DEVANAGARI_POOL[..]),
        ("NotoSansThai-Regular.ttf", Script::THAI, Dir::Ltr, &THAI_POOL[..]),
    ]
    .into_iter()
    .filter_map(|(f, s, d, p)| Some((noto(f)?, s, d, p)))
    .collect();
    let mut rng = Lcg(0x5eed);
    let mut scratch = ShapeScratch::new();
    for (face, script, dir, pool) in &fonts {
        for _ in 0..300 {
            let len = 1 + rng.below(40) as usize;
            let mut text = Vec::new();
            for _ in 0..len {
                let cp = pool[rng.below(pool.len() as u32) as usize];
                let mut b = [0u16; 2];
                text.extend_from_slice(char::from_u32(cp).unwrap().encode_utf16(&mut b));
            }
            let start = rng.below(text.len() as u32);
            let end = start + 1 + rng.below(text.len() as u32 - start);
            for level in [ClusterLevel::MonotoneGraphemes, ClusterLevel::MonotoneCharacters] {
                let r = ShapeRequest { cluster_level: level, ..req(&text, start..end, *script, *dir, ARABIC_FEATURES) };
                let mut out = Vec::new();
                face.shape(&r, &mut scratch, &mut out).unwrap();
                check_invariants(face, &text, &r, &out);
            }
        }
    }
}
