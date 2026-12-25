//! `RunModel::Language` (PowerPoint, `uo-text-bidi.md` "Oracle round 3"): what the language of a run decides, one line per rule.
//! The lines are PowerPoint's own (`core/tests/fixtures/rtl-layout-oracle/ppt.json`, which `uo-dml-render` compares in points).
#![cfg(feature = "bidi")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_text::bidi::{BaseDirection, BidiParagraph, BidiRules, BidiScratch, RunSpan, line_levels, resolve_str};

/// The levels of `runs` (text, right-to-left language), a digit per character, and the islands.
fn levels(base: BaseDirection, runs: &[(&str, bool)]) -> (String, Vec<u32>) {
    let (mut text, mut spans) = (String::new(), Vec::new());
    for (t, rtl) in runs {
        let from = u32::try_from(text.len()).unwrap();
        text.push_str(t);
        spans.push(RunSpan { range: from..u32::try_from(text.len()).unwrap(), rtl: *rtl });
    }
    let (mut p, mut s, mut lv) = (BidiParagraph::default(), BidiScratch::new(), Vec::new());
    resolve_str(&text, base, &spans, &[], &BidiRules::POWERPOINT_LANGUAGES, &mut s, &mut p);
    line_levels(&p, 0..u32::try_from(text.len()).unwrap(), &mut s, &mut lv);
    (text.char_indices().map(|(i, _)| lv[i].number().to_string()).collect(), p.islands().to_vec())
}

#[test]
fn a_sign_goes_with_the_language_of_its_run() {
    assert_eq!(levels(BaseDirection::Ltr, &[("a ", false), ("b !", true), (" c", false)]).0, "0001100");
    assert_eq!(levels(BaseDirection::Ltr, &[("a ", false), ("b !", false), (" c", false)]).0, "0000000");
    // the white space after a Hebrew letter stays with it, the sign does not
    assert_eq!(levels(BaseDirection::Ltr, &[("a ", false), ("א !", false), (" c", false)]).0, "0011000");
}

#[test]
fn numbers_after_latin_letters_are_islands_of_a_hebrew_run() {
    let (lv, islands) = levels(BaseDirection::Rtl, &[("א ab 12 cd ב", true)]);
    assert_eq!(lv, "112222222211");
    // "12" and "cd", in bytes
    assert_eq!(islands, [6, 9]);
    assert!(levels(BaseDirection::Rtl, &[("א ab 12 cd ב", false)]).1.is_empty());
}

#[test]
fn brackets_of_two_languages_are_no_pair() {
    assert_eq!(levels(BaseDirection::Rtl, &[("א (", true), ("a) ", false), ("ב", true)]).0, "1112221");
    assert_eq!(levels(BaseDirection::Rtl, &[("א (a) ב", true)]).0, "1112111");
}

#[test]
fn a_number_of_a_left_to_right_language_is_a_word_of_it() {
    // (`slides/text/bidi-language`: typed as `en-US`, as a program writes it)
    assert_eq!(levels(BaseDirection::Ltr, &[("א, 12 b", false)]).0, "1000000");
    assert_eq!(levels(BaseDirection::Ltr, &[("א, 12 b", true)]).0, "1112210");
}
