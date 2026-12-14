//! Symbol fonts in the Slides PDF on a host without them (a Linux server: no Wingdings, Symbol, Webdings, Segoe UI Symbol).
//! PowerPoint draws the font's own glyph; the open stand-ins with the same codes and advances (Shearwater 1-3 for
//! Wingdings 1-3, Skein for Webdings, Countersign for Symbol — `shared/fonts/files`, compiled into the native library) draw
//! the same codes, so the layout keeps them (`MeasureReq::SymbolFace`, `uo_fonts::symbol::stand_in`) and nothing is lost:
//! before, the bullets and the text in those fonts became Unicode in Segoe UI Symbol, which such a host lacks, and were not
//! drawn at all. The text copied is PowerPoint's (its PDF of the same deck): the Unicode equivalent of some codes, the
//! symbol-area code of the rest.
//!
//! The deck is `oracle_ppt/synthetic/pp-symbol-fonts.pptx`, made in PowerPoint 365 through COM: Wingdings bullets (A7, D8,
//! FC, 76, 6E), Symbol (B7, 2D), Wingdings 2 (97), Wingdings 3 (7D) and Webdings (34) bullets, and runs typed in each font.
#![cfg(feature = "pdf")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)]

use std::path::PathBuf;
use std::sync::Arc;

use uo_fonts::{Face, FontLimits};
use uo_pptx::pdf::{FaceSet, PdfOptions};
use uo_pptx::{Deck, Limits};

#[path = "support/open_fonts.rs"]
mod open_fonts;
#[path = "support/pdf_view.rs"]
mod pdf_view;

use open_fonts::{open_fonts, root};

fn deck() -> Deck {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/oracle_ppt/synthetic/pp-symbol-fonts.pptx");
    Deck::open(&std::fs::read(p).unwrap(), Limits::default()).unwrap()
}

/// The open fonts of the repository plus the symbol stand-ins (what the native library has with no system font).
fn with_stand_ins() -> FaceSet {
    let mut set = open_fonts();
    for (family, stem) in [
        ("shearwater", "shearwater"),
        ("shearwater 2", "shearwater2"),
        ("shearwater 3", "shearwater3"),
        ("skein", "skein"),
        ("countersign", "countersign"),
    ] {
        let bytes: Arc<[u8]> = std::fs::read(root().join(format!("shared/fonts/files/{stem}-regular.ttf"))).unwrap().into();
        set.insert(family, false, false, Arc::new(Face::parse(bytes, &FontLimits::NATIVE).unwrap()));
    }
    set
}

struct Out {
    text: String,
    missing: u64,
}

fn pdf(set: &FaceSet) -> Out {
    let mut d = deck();
    let out = uo_pptx::pdf(&mut d, &PdfOptions::new(set)).unwrap();
    let (text, _) = pdf_view::view(&out.bytes).unwrap().text();
    Out { text, missing: out.report.missing.get("glyph:missing").copied().unwrap_or(0) }
}

#[test]
fn the_stand_ins_draw_every_bullet_and_symbol_and_copy_powerpoints_text() {
    let o = pdf(&with_stand_ins());
    assert_eq!(o.missing, 0, "a symbol was not drawn");
    // the bullets: PowerPoint's PDF copies ▪ ➢ ✓ ❖ ◼, • −, and the symbol-area codes of Wingdings 2/3 and Webdings
    for s in [
        "\u{25aa}",
        "\u{27a2}Seta",
        "\u{2713}Visto",
        "\u{2756}Losango",
        "\u{25fc}Quadrado",
        "\u{2022}",
        "\u{2212}Tra",
        "\u{f097}Wingdings 2",
        "\u{f07d}Seta",
        "\u{f034}Seta",
    ] {
        assert!(o.text.contains(s), "{s:?} not in {:?}", o.text);
    }
    // the runs typed in the fonts: ☺, ✓ and → of Wingdings, the rest in the symbol area (PowerPoint's text)
    for s in ["\u{263a}\u{f04b}\u{f04c}", "\u{2713}", "\u{f04f}", "\u{f0c4}", "\u{f061}", "\u{f0b3}"] {
        assert!(o.text.contains(s), "{s:?} not in {:?}", o.text);
    }
}

#[test]
fn without_the_stand_ins_the_unicode_equivalents_are_asked_for() {
    // the repository's text fonts only: the codes become Unicode in Segoe UI Symbol, which this host lacks either — they
    // are reported missing (and drawn by any face that has them), never drawn as the raw letter
    let o = pdf(&open_fonts());
    assert!(o.missing > 0);
    assert!(!o.text.contains("\u{fc}Visto") && !o.text.contains("\u{d8}Seta"), "{:?}", o.text);
}
