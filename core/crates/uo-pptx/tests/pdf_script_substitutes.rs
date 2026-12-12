//! Script substitutes in the Slides PDF (2026-12, record `core/docs/modules/uo-pdf.md` "Script substitutes in the Slides
//! and Sheet PDFs"): a character PowerPoint draws with one of its fallback fonts (MS Gothic, Arial, Angsana New…) that the
//! host lacks is drawn with that font's OPEN substitute (`uo_fonts::catalog::script_substitute`: Noto Sans JP, Noto Sans
//! Arabic, Noto Serif Thai…), or with the slice of it that has the character when the host delivers the CJK substitutes in
//! slices (`"Noto Sans JP#12"`); a `FaceSet` with `record_wanted` notes what it was asked for and lacked (the browser's
//! fetch loop, uo-wasm `uo_slides_export_wanted`).
//!
//! The deck is the oracle's `pp-fallback.pptx` (Liberation Sans latin, one line per script); the substitutes are fonts
//! built in code (a cmap for the scripts of the test and one box glyph).
#![cfg(feature = "pdf")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)]

use std::path::PathBuf;
use std::sync::Arc;

use uo_fonts::cjk_slices::{CjkSliceTable, encode_builtin, slice_family};
use uo_fonts::{Face, FontLimits};
use uo_pptx::pdf::{FaceSet, PdfOptions, Wanted};
use uo_pptx::{Deck, Limits};

#[path = "../../uo-fonts/tests/b_support/mod.rs"]
mod b_support;
#[path = "support/open_fonts.rs"]
mod open_fonts;

use open_fonts::open_fonts;

fn deck() -> Deck {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/oracle_ppt/synthetic/pp-fallback.pptx");
    Deck::open(&std::fs::read(p).unwrap(), Limits::default()).unwrap()
}

/// A TrueType font named `family` with one box glyph for every code point of `ranges`.
fn synth_font(family: &str, ranges: &[(u32, u32)]) -> Arc<[u8]> {
    let boxy = b_support::simple_glyph(&[&[(50, 0, true), (450, 0, true), (450, 700, true), (50, 700, true)]]);
    let groups: Vec<(u32, u32, u32)> = ranges.iter().flat_map(|&(a, b)| (a..=b).map(|c| (c, c, 1))).collect();
    let name = b_support::utf16be(family);
    b_support::font_with_glyphs(&[Vec::new(), boxy], false)
        .set(b"hhea", b_support::hhea(800, -200, 90, 2))
        .set(b"hmtx", b_support::hmtx(&[(500, 0), (1000, 50)], 0))
        .set(b"cmap", b_support::cmap(&[(3, 10, b_support::format12(&groups))]))
        .set(b"name", b_support::name_table(&[(3, 1, 0x409, 1, name.clone()), (3, 1, 0x409, 4, name)]))
        .build()
        .into()
}

fn face(bytes: &Arc<[u8]>) -> Arc<Face> {
    Arc::new(Face::parse(Arc::clone(bytes), &FontLimits::NATIVE).unwrap())
}

const HAN: (u32, u32) = (0x4e00, 0x9fff);
const ARABIC: (u32, u32) = (0x0600, 0x06ff);
const THAI: (u32, u32) = (0x0e00, 0x0e7f);

/// What one PDF of the deck gave.
struct Run {
    /// what the set was asked for and lacked
    wanted: Vec<(String, bool)>,
    /// characters drawn with no face holding their glyph
    missing: u64,
    /// fonts embedded
    fonts: u32,
}

fn run(set: &mut FaceSet) -> Run {
    let wanted = Wanted::default();
    set.record_wanted(wanted.clone());
    let mut d = deck();
    let out = uo_pptx::pdf(&mut d, &PdfOptions::new(&*set)).unwrap();
    Run { wanted: wanted.take(), missing: out.report.missing.get("glyph:missing").copied().unwrap_or(0), fonts: out.report.fonts }
}

fn has(wanted: &[(String, bool)], family: &str) -> bool {
    wanted.iter().any(|(f, _)| f == family)
}

/// The Han, Arabic and Thai characters of the deck: "漢字中文" twice, "العربية", "ภาษาไทย" twice (the second Thai line, in
/// `th`, asks for Cordia New → Noto Sans Thai, which the set lacks: the set's scan of its faces draws it).
const DRAWN_BY_SUBSTITUTES: u64 = 8 + 7 + 14;

#[test]
fn the_missing_fallback_fonts_ask_for_their_open_substitutes() {
    let mut set = open_fonts();
    let wanted = run(&mut set).wanted;
    // PowerPoint's faces of the deck's lines (MS Gothic, Angsana New, Arial…) and, the host lacking them, their substitutes
    for fam in
        ["MS Gothic", "Noto Sans JP", "Angsana New", "Noto Serif Thai", "Noto Sans KR", "Noto Sans Devanagari", "Noto Serif Georgian"]
    {
        assert!(has(&wanted, fam), "{fam} not asked: {wanted:?}");
    }
    assert!(has(&wanted, "Noto Sans Arabic"), "{wanted:?}");
}

#[test]
fn the_open_substitutes_draw_the_scripts() {
    let before = run(&mut open_fonts());
    let jp = synth_font("Noto Sans JP", &[HAN]);
    let ar = synth_font("Noto Sans Arabic", &[ARABIC]);
    let th = synth_font("Noto Serif Thai", &[THAI]);
    let mut set = open_fonts();
    set.insert("Noto Sans JP", false, false, face(&jp));
    set.insert("Noto Sans Arabic", false, false, face(&ar));
    set.insert("Noto Serif Thai", false, false, face(&th));
    let after = run(&mut set);
    for fam in ["Noto Sans JP", "Noto Sans Arabic", "Noto Serif Thai"] {
        assert!(!has(&after.wanted, fam), "{fam} given and still wanted: {:?}", after.wanted);
    }
    assert_eq!(before.missing - after.missing, DRAWN_BY_SUBSTITUTES, "{} → {}", before.missing, after.missing);
    assert_eq!(after.fonts, before.fonts + 3);
}

#[test]
fn a_sliced_family_is_asked_for_per_slice() {
    let table = Arc::new(CjkSliceTable::parse(&encode_builtin()).unwrap());
    let ids: Vec<String> = "漢字中文".chars().filter_map(|c| table.slice_of("Noto Sans JP", u32::from(c)).map(str::to_owned)).collect();
    assert_eq!(ids.len(), 4);
    let mut set = open_fonts();
    set.set_cjk_slices(Arc::clone(&table));
    let before = run(&mut set);
    let wanted = &before.wanted;
    for id in &ids {
        assert!(has(wanted, &slice_family("Noto Sans JP", id)), "slice {id} not asked: {wanted:?}");
    }
    // the slices given under their slice families draw the Han line
    let mut set = open_fonts();
    set.set_cjk_slices(Arc::clone(&table));
    for id in &ids {
        let fam = slice_family("Noto Sans JP", id);
        let cps: Vec<(u32, u32)> =
            "漢字中文".chars().map(u32::from).filter(|&c| table.slice_of("Noto Sans JP", c) == Some(id.as_str())).map(|c| (c, c)).collect();
        set.insert(&fam, false, false, face(&synth_font("Noto Sans JP", &cps)));
    }
    let after = run(&mut set);
    assert!(!after.wanted.iter().any(|(f, _)| f.starts_with("Noto Sans JP#")), "{:?}", after.wanted);
    // the two Han lines, each character from its slice's face
    assert_eq!(before.missing - after.missing, 8);
    assert_eq!(after.fonts, before.fonts + u32::try_from(ids.len()).unwrap());
}
