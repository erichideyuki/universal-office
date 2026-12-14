//! Text and bullets in a symbol font (Symbol, Wingdings, Wingdings 2/3, Webdings): PowerPoint draws the font's own glyph, so the
//! layout keeps the codes in that font wherever the host draws them — the font installed or its open stand-in with the same
//! codes and advances (the host's `SymbolFace` answer) — in the symbol area as Office keeps them, and shows their Unicode
//! equivalents in Segoe UI Symbol only where the host has neither (`uo_fonts::symbol::stand_in`, the rule Write uses too). The
//! frozen TS converted always (`SlidesRules::ts_symbol_unicode`) and never asks. Measured against PowerPoint 365's own PDF
//! of a deck with Wingdings/Symbol/Wingdings 2/3/Webdings bullets and runs (record `uo-dml-render.md`, "Symbol fonts").
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_dml_render::SlidesRules;
use uo_dml_render::model::{Paragraph, Run, TextBody};
use uo_dml_render::text::{
    LayoutTextOptions, MAX_ROUNDS, MeasureReq, MeasureTable, Measurer, SYMBOL_FAMILY, TextLayoutResult, TextMetrics, layout_text_body,
    need_measures,
};

/// Lays out one paragraph of `runs` (with a Wingdings ✓ bullet, code 0xFC as PowerPoint writes it) answering every question;
/// `symbol_faces` is the host's answer to `SymbolFace`. Returns the result and the symbol families the layout asked about.
fn lay(runs: Vec<Run>, symbol_faces: bool, rules: SlidesRules) -> (TextLayoutResult, Vec<String>) {
    let mut p = Paragraph { runs, bullet: Some(true), ..Paragraph::default() };
    p.bu_mut().bullet_char = Some("\u{fc}".into());
    p.bu_mut().bullet_font = Some("Wingdings".into());
    let mut tb = TextBody { paragraphs: vec![p], ..TextBody::default() };
    tb.wrap = Some("none".into());
    let o = LayoutTextOptions { rules, ..LayoutTextOptions::default() };
    let mut t = MeasureTable::default();
    let mut asked = Vec::new();
    for _ in 0..MAX_ROUNDS {
        let need = need_measures(&tb, 1e8, 1e8, Measurer::Ppt, &t, &o);
        if need.is_empty() {
            break;
        }
        for r in &need {
            match r {
                MeasureReq::CharAt1000 { face, ch } => t.set_char_at_1000(face, *ch, 500.0),
                MeasureReq::KernAt1000 { face, text } => t.set_kern_at_1000(face, text, 1000.0, 1000.0),
                MeasureReq::Width(k) => t.set_width(k, 1.0),
                MeasureReq::Metrics(k) => t.set_metrics(k, TextMetrics::default()),
                MeasureReq::SymbolFace { family } => {
                    asked.push(family.to_string());
                    t.set_symbol_face(family, symbol_faces);
                }
                _ => {}
            }
        }
    }
    (layout_text_body(&tb, 1e8, 1e8, Measurer::Ppt, &t, &o).unwrap(), asked)
}

fn run(text: &str, font: &str) -> Run {
    Run { text: text.into(), font: Some(font.into()), sz: Some(18.0), ..Run::default() }
}

/// The drawn runs as `(family, text)`.
fn runs_of(r: &TextLayoutResult) -> Vec<(String, String)> {
    r.lines.iter().flat_map(|l| l.runs.iter().map(|x| (x.font.family.to_string(), x.text.clone()))).collect()
}

#[test]
fn the_font_or_its_stand_in_draws_the_codes_as_powerpoint() {
    // a run typed in Wingdings ("JKL" = three faces), Symbol text in the symbol area (α), and Latin text after the bullet
    let (r, asked) = lay(vec![run("JK L", "Wingdings"), run("x\u{f061}", "Calibri")], true, SlidesRules::default());
    let b = r.lines[0].bullet.as_ref().unwrap();
    // the bullet keeps its font and its code (in the symbol area: the PDF copies Office's ✓)
    assert_eq!((&*b.font.family, b.text.as_str()), ("Wingdings", "\u{f0fc}"));
    let runs = runs_of(&r);
    assert!(runs.iter().any(|(f, t)| f == "Wingdings" && t.contains("\u{f04a}\u{f04b}")), "{runs:?}");
    // the space stays a space (lines break there)
    assert!(runs.iter().all(|(f, t)| f != "Wingdings" || !t.contains('\u{f020}')), "{runs:?}");
    // the symbol-area character of a Latin run is drawn in Symbol (no a:sym font), its code kept
    assert!(runs.iter().any(|(f, t)| f == "Symbol" && t == "\u{f061}"), "{runs:?}");
    assert!(runs.iter().all(|(f, _)| f != SYMBOL_FAMILY), "{runs:?}");
    for fam in ["Wingdings", "Symbol"] {
        assert!(asked.iter().any(|a| a == fam), "asked {asked:?}");
    }
}

#[test]
fn without_the_font_or_a_stand_in_the_unicode_equivalents_are_drawn() {
    let (r, _) = lay(vec![run("JK L", "Wingdings"), run("x\u{f061}", "Calibri")], false, SlidesRules::default());
    let b = r.lines[0].bullet.as_ref().unwrap();
    assert_eq!((&*b.font.family, b.text.as_str()), (SYMBOL_FAMILY, "\u{2713}"));
    let runs = runs_of(&r);
    assert!(runs.iter().any(|(f, t)| f == SYMBOL_FAMILY && t.starts_with("\u{263a}\u{1f610}")), "{runs:?}");
    assert!(runs.iter().any(|(f, t)| f == SYMBOL_FAMILY && t == "\u{3b1}"), "{runs:?}");
}

#[test]
fn the_ts_converts_always_and_never_asks() {
    let (r, asked) = lay(vec![run("JK", "Wingdings")], true, SlidesRules::ts_strict());
    assert!(asked.is_empty(), "{asked:?}");
    assert_eq!(&*r.lines[0].bullet.as_ref().unwrap().font.family, SYMBOL_FAMILY);
    assert!(runs_of(&r).iter().all(|(f, _)| f != "Wingdings"));
}

#[test]
fn fonts_without_a_table_keep_the_missing_glyph_and_are_not_asked() {
    // Zapf Dingbats is not an Office font: PowerPoint draws its missing glyph (measured, gd-676970)
    let (r, asked) = lay(vec![run("ab", "Zapf Dingbats")], true, SlidesRules::default());
    assert!(!asked.iter().any(|a| a == "Zapf Dingbats"), "{asked:?}");
    assert!(runs_of(&r).iter().any(|(f, t)| f == SYMBOL_FAMILY && t == "\u{25af}\u{25af}"));
}
