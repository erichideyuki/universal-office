//! Differential test of `uo_text::bidi` under `BidiRules::UAX9` against `unicode-bidi` 0.3.18 (servo; a
//! dev-dependency only, the oracle the gate-1 rule kept): seeded random UTF-16 paragraphs over characters whose class
//! is the same in Unicode 16 (the crate's tables) and 17 — strong letters of both directions and astral ones, every
//! number class, separators, marks, BN, every explicit control, brackets, lone surrogates; no paragraph separator (the
//! crate splits paragraphs there, this API takes one paragraph). Compared: the paragraph level, the level of every unit
//! X9 keeps (paragraph scope), the levels after L1 of the whole text as one line and its visual order.
//!
//! A paragraph holds either paired brackets or isolate controls, never both: unicode-bidi 0.3.18 looks for N0's
//! preceding context in the earlier level runs of an isolating run sequence FORWARD within each run
//! (`IsolatingRunSequence::iter_backwards_from` chains `prev_runs.iter().rev().flat_map(Clone::clone)`, each range
//! ascending), so `a ב RLI x PDI { ٠ }` gets its brackets L where UAX #9 (and this module, and BidiCharacterTest) says
//! R. `crate_bug_n0_context_across_isolates` pins that case.
#![cfg(feature = "bidi")]
#![allow(clippy::unwrap_used, clippy::panic, clippy::expect_used)]

use unicode_bidi::utf16::ParagraphBidiInfo;
use uo_testkit::generate::Rng;
use uo_text::bidi::{BaseDirection, BidiParagraph, BidiRules, BidiScratch, Dir, bidi_class, line_levels, resolve_utf16, visual_to_logical};

const POOL: [u32; 46] = [
    0x61, 0x62, 0x41, 0x5D0, 0x5D1, 0x627, 0x628, 0x10800, 0x1E900, 0x31, 0x32, 0x6F1, 0x1D7CE, 0x660, 0x661, 0x2B, 0x2D, 0x23, 0x24, 0x25,
    0xB0, 0x2C, 0x2E, 0x3A, 0x2F, 0x300, 0x5B0, 0x64B, 0xAD, 0x200D, 0x200B, 0x20, 0x9, 0x3000, 0x21, 0x22, 0x202A, 0x202B, 0x202C, 0x202D,
    0x202E, 0x200E, 0x200F, 0x61C, 0xD800, 0xDC00,
];
const BRACKETS: [u32; 8] = [0x28, 0x29, 0x5B, 0x5D, 0x7B, 0x7D, 0x2329, 0x3009];
const ISOLATES: [u32; 4] = [0x2066, 0x2067, 0x2068, 0x2069];

fn random_text(rng: &mut Rng, max: usize) -> Vec<u16> {
    let n = rng.below(max + 1);
    let extra: &[u32] = if rng.one_in(2) { &BRACKETS } else { &ISOLATES };
    let mut out = Vec::new();
    for _ in 0..n {
        let cp = if rng.one_in(5) { extra[rng.below(extra.len())] } else { POOL[rng.below(POOL.len())] };
        uo_text::utf16::push(&mut out, cp);
    }
    out
}

/// The unicode-bidi defect the generator steers clear of, pinned: if a later unicode-bidi fixes it, this fails and the
/// generator can mix brackets and isolates again.
#[test]
fn crate_bug_n0_context_across_isolates() {
    let text: Vec<u16> = [0x61u16, 0x5D1, 0x2067, 0x78, 0x2069, 0x7B, 0x660, 0x7D].to_vec();
    let mut scratch = BidiScratch::new();
    let mut p = BidiParagraph::default();
    resolve_utf16(&text, BaseDirection::Ltr, &[], &[], &BidiRules::UAX9, &mut scratch, &mut p);
    let ours: Vec<u8> = (0..8).map(|i| p.level_at(i).number()).collect();
    let theirs: Vec<u8> = ParagraphBidiInfo::new(&text, Some(unicode_bidi::Level::ltr())).levels.iter().map(|l| l.number()).collect();
    assert_eq!(ours, [0, 1, 1, 2, 1, 1, 2, 1], "UAX #9: the brackets take R from \u{5D1} before the isolate");
    assert_eq!(theirs, [0, 1, 0, 2, 0, 0, 2, 0], "unicode-bidi 0.3.18 finds `a` instead");
}

/// The class of the character at each unit (a lone surrogate is U+FFFD, ON).
fn unit_removed(text: &[u16]) -> Vec<bool> {
    let mut out = Vec::with_capacity(text.len());
    let mut i = 0;
    while let Some((cp, w)) = uo_text::utf16::decode_at(text, i) {
        let removed = !(0xD800..=0xDFFF).contains(&cp) && bidi_class(cp).is_removed_by_x9();
        out.extend(std::iter::repeat_n(removed, w));
        i += w;
    }
    out
}

#[test]
fn uax9_agrees_with_unicode_bidi_on_random_paragraphs() {
    let mut rng = Rng::new(0xB1D1_0017);
    let mut scratch = BidiScratch::new();
    let mut p = BidiParagraph::default();
    let (mut ours, mut order) = (Vec::new(), Vec::new());
    let mut failures = Vec::new();
    let mut cases = 0;
    for round in 0..30_000 {
        let text = random_text(&mut rng, if round % 10 == 0 { 200 } else { 24 });
        let removed = unit_removed(&text);
        for (base, para) in [
            (BaseDirection::Ltr, Some(unicode_bidi::Level::ltr())),
            (BaseDirection::Rtl, Some(unicode_bidi::Level::rtl())),
            (BaseDirection::FirstStrong { default: Dir::Ltr }, None),
        ] {
            cases += 1;
            resolve_utf16(&text, base, &[], &[], &BidiRules::UAX9, &mut scratch, &mut p);
            let info = ParagraphBidiInfo::new(&text, para);
            let mut diff = Vec::new();
            if !text.is_empty() && p.base_level().number() != info.paragraph_level.number() {
                diff.push(format!("paragraph level {} want {}", p.base_level().number(), info.paragraph_level.number()));
            }
            for (i, l) in info.levels.iter().enumerate() {
                if !removed[i] && p.level_at(u32::try_from(i).unwrap()).number() != l.number() {
                    diff.push(format!("level at {i}: {} want {}", p.level_at(u32::try_from(i).unwrap()).number(), l.number()));
                    break;
                }
            }
            let n = u32::try_from(text.len()).unwrap();
            line_levels(&p, 0..n, &mut scratch, &mut ours);
            let theirs = info.reordered_levels(0..text.len());
            let kept = |i: usize| !removed[i];
            if (0..text.len()).filter(|&i| kept(i)).any(|i| ours[i].number() != theirs[i].number()) {
                diff.push(format!(
                    "line levels {:?} want {:?}",
                    ours.iter().map(|l| l.number()).collect::<Vec<_>>(),
                    theirs.iter().map(|l| l.number()).collect::<Vec<_>>()
                ));
            }
            visual_to_logical(&ours, &mut order);
            let got: Vec<usize> = order.iter().map(|&i| i as usize).filter(|&i| kept(i)).collect();
            let want: Vec<usize> = ParagraphBidiInfo::reorder_visual(&theirs).into_iter().filter(|&i| kept(i)).collect();
            if got != want {
                diff.push(format!("order {got:?} want {want:?}"));
            }
            if !diff.is_empty() && failures.len() < 20 {
                failures.push(format!("{text:04X?} {base:?}: {}", diff.join("; ")));
            }
        }
    }
    assert!(failures.is_empty(), "differences from unicode-bidi over {cases} cases:\n{}", failures.join("\n"));
    println!("unicode-bidi differential: {cases} cases agree");
}
