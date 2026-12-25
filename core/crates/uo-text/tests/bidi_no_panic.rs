//! `uo_text::bidi` on hostile input: no panic, no hang, and the invariants every caller relies on — levels at most
//! 126, the line order a permutation of the line, the visual runs covering it once, the UTF-8 and UTF-16 entry points
//! agreeing — over random UTF-16 (lone surrogates, every control, brackets, astral characters) with random bases,
//! runs and spans (out of range, empty, reversed) under the four presets; a 1,000,000-unit paragraph; 10,000 nested
//! controls of every kind and 10,000 nested brackets.
#![cfg(feature = "bidi")]
#![allow(clippy::unwrap_used, clippy::panic, clippy::expect_used)]

use std::time::Instant;

use uo_testkit::generate::Rng;
use uo_text::bidi::{
    BaseDirection, BidiParagraph, BidiRules, BidiScratch, Dir, DirectionSpan, Level, RunSpan, SpanKind, line_levels, line_visual_runs,
    line_visual_to_logical, resolve_str, resolve_utf16, visual_runs, visual_to_logical,
};

const PRESETS: [BidiRules; 5] =
    [BidiRules::UAX9, BidiRules::WORD, BidiRules::POWERPOINT, BidiRules::POWERPOINT_LANGUAGES, BidiRules::EXCEL];

const POOL: [u16; 44] = [
    0x61, 0x41, 0x20, 0x09, 0x5D0, 0x5D1, 0x627, 0x628, 0x31, 0x660, 0x6F1, 0x2B, 0x2D, 0x23, 0x25, 0x2C, 0x2E, 0x3A, 0x300, 0x5B0, 0xAD,
    0x200D, 0x2029, 0x0A, 0x28, 0x29, 0x5B, 0x5D, 0x2329, 0x3009, 0x202A, 0x202B, 0x202C, 0x202D, 0x202E, 0x2066, 0x2067, 0x2068, 0x2069,
    0x200F, 0xD800, 0xDC00, 0xD83D, 0xDE00,
];

fn random_units(rng: &mut Rng, max: usize) -> Vec<u16> {
    let n = rng.below(max + 1);
    (0..n).map(|_| if rng.one_in(6) { u16::try_from(rng.next_u32() & 0xFFFF).unwrap() } else { POOL[rng.below(POOL.len())] }).collect()
}

fn random_range(rng: &mut Rng, len: u32) -> std::ops::Range<u32> {
    let a = u32::try_from(rng.below(len as usize + 3)).unwrap();
    let b = u32::try_from(rng.below(len as usize + 3)).unwrap();
    if rng.one_in(10) { b..a } else { a.min(b)..a.max(b) }
}

fn random_base(rng: &mut Rng) -> BaseDirection {
    match rng.below(4) {
        0 => BaseDirection::Ltr,
        1 => BaseDirection::Rtl,
        2 => BaseDirection::FirstStrong { default: Dir::Ltr },
        _ => BaseDirection::FirstStrong { default: Dir::Rtl },
    }
}

fn random_spans(rng: &mut Rng, len: u32) -> (Vec<RunSpan>, Vec<DirectionSpan>) {
    let runs = (0..rng.below(5)).map(|_| RunSpan { range: random_range(rng, len), rtl: rng.one_in(2) }).collect();
    let spans = (0..rng.below(4))
        .map(|_| {
            let dir = if rng.one_in(2) { Dir::Rtl } else { Dir::Ltr };
            let kind = match rng.below(4) {
                0 => SpanKind::Embed(dir),
                1 => SpanKind::Override(dir),
                2 => SpanKind::Isolate(Some(dir)),
                _ => SpanKind::Isolate(None),
            };
            DirectionSpan { range: random_range(rng, len), kind }
        })
        .collect();
    (runs, spans)
}

/// Every line operation over `lines`, with the invariants.
fn check_lines(p: &BidiParagraph, lines: &[std::ops::Range<u32>], scratch: &mut BidiScratch) {
    let (mut levels, mut order, mut runs, mut plain) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    for line in lines {
        line_levels(p, line.clone(), scratch, &mut levels);
        let n = levels.len();
        assert_eq!(n, line.end.min(p.len()).saturating_sub(line.start) as usize, "one level per unit of {line:?}");
        assert!(levels.iter().all(|l| l.number() <= Level::MAX_DEPTH + 1));
        line_visual_to_logical(p, line.clone(), scratch, &mut order);
        let mut seen = order.clone();
        seen.sort_unstable();
        assert!(seen.iter().copied().eq(line.start..line.start + u32::try_from(n).unwrap()), "a permutation of {line:?}");
        line_visual_runs(p, line.clone(), scratch, &mut runs);
        let covered: Vec<u32> = runs
            .iter()
            .flat_map(|r| {
                let v: Vec<u32> = if r.level.is_rtl() { r.range.clone().rev().collect() } else { r.range.clone().collect() };
                v
            })
            .collect();
        assert_eq!(covered, order, "the runs are the order");
        visual_to_logical(&levels, &mut plain);
        assert_eq!(plain.len(), n);
        visual_runs(&levels, line.start, &mut runs);
        assert_eq!(runs.iter().map(|r| (r.range.end - r.range.start) as usize).sum::<usize>(), n);
    }
}

fn some_lines(rng: &mut Rng, len: u32) -> Vec<std::ops::Range<u32>> {
    let mut lines = Vec::new();
    lines.push(0..len);
    let mut at = 0;
    while at < len {
        let next = (at + 1 + u32::try_from(rng.below(12)).unwrap()).min(len);
        lines.push(at..next);
        at = next;
    }
    lines.push(random_range(rng, len));
    lines
}

#[test]
fn random_paragraphs_never_panic_and_keep_the_invariants() {
    let mut rng = Rng::new(0xB1D1_5EED);
    let mut scratch = BidiScratch::new();
    let mut p = BidiParagraph::default();
    for _ in 0..30_000 {
        let text = random_units(&mut rng, 40);
        let len = u32::try_from(text.len()).unwrap();
        let (runs, spans) = random_spans(&mut rng, len);
        let base = random_base(&mut rng);
        let rules = PRESETS[rng.below(PRESETS.len())];
        resolve_utf16(&text, base, &runs, &spans, &rules, &mut scratch, &mut p);
        assert_eq!(p.len(), len);
        assert!((0..len).all(|u| p.level_at(u).number() <= Level::MAX_DEPTH + 1));
        let lines = some_lines(&mut rng, len);
        check_lines(&p, &lines, &mut scratch);
    }
}

#[test]
fn utf8_and_utf16_agree() {
    let mut rng = Rng::new(0x0008_0016);
    let mut scratch = BidiScratch::new();
    let (mut p16, mut p8) = (BidiParagraph::default(), BidiParagraph::default());
    for _ in 0..5_000 {
        let s = String::from_utf16_lossy(&random_units(&mut rng, 30));
        let units: Vec<u16> = s.encode_utf16().collect();
        let base = random_base(&mut rng);
        let rules = PRESETS[rng.below(PRESETS.len())];
        // one run per character in each unit, the same characters rtl in both
        let mut runs16 = Vec::new();
        let mut runs8 = Vec::new();
        let mut u16_at = 0u32;
        for (b, c) in s.char_indices() {
            let w16 = u32::try_from(c.len_utf16()).unwrap();
            let w8 = u32::try_from(c.len_utf8()).unwrap();
            let rtl = rng.one_in(3);
            runs16.push(RunSpan { range: u16_at..u16_at + w16, rtl });
            let b = u32::try_from(b).unwrap();
            runs8.push(RunSpan { range: b..b + w8, rtl });
            u16_at += w16;
        }
        resolve_utf16(&units, base, &runs16, &[], &rules, &mut scratch, &mut p16);
        resolve_str(&s, base, &runs8, &[], &rules, &mut scratch, &mut p8);
        assert_eq!(p16.base_level(), p8.base_level());
        let (mut l16, mut l8) = (Vec::new(), Vec::new());
        line_levels(&p16, 0..p16.len(), &mut scratch, &mut l16);
        line_levels(&p8, 0..p8.len(), &mut scratch, &mut l8);
        let mut k16 = 0usize;
        for (b, c) in s.char_indices() {
            assert_eq!(p16.level_at(u32::try_from(k16).unwrap()), p8.level_at(u32::try_from(b).unwrap()), "{s:?} at {b}");
            assert_eq!(l16[k16], l8[b], "{s:?} line level at {b}");
            k16 += c.len_utf16();
        }
    }
}

#[test]
fn a_million_unit_paragraph_is_linear() {
    let base: Vec<u16> = "Hello שלום 1,234.56 (abc) עולם العربية ١٢٣ x\t".encode_utf16().collect();
    let text: Vec<u16> = base.iter().cycle().take(1_000_000).copied().collect();
    let len = u32::try_from(text.len()).unwrap();
    let runs: Vec<RunSpan> = (0..len).step_by(997).map(|s| RunSpan { range: s..(s + 500).min(len), rtl: s % 2 == 0 }).collect();
    let mut scratch = BidiScratch::new();
    let mut p = BidiParagraph::default();
    let (mut levels, mut order) = (Vec::new(), Vec::new());
    for rules in PRESETS {
        let t = Instant::now();
        resolve_utf16(&text, BaseDirection::Rtl, &runs, &[], &rules, &mut scratch, &mut p);
        let mut at = 0;
        while at < len {
            let end = (at + 120).min(len);
            line_levels(&p, at..end, &mut scratch, &mut levels);
            line_visual_to_logical(&p, at..end, &mut scratch, &mut order);
            at = end;
        }
        let secs = t.elapsed().as_secs_f64();
        println!("1,000,000 units, {rules:?}: {secs:.2} s");
        assert!(secs < 60.0, "{secs} s: not linear");
    }
}

#[test]
fn ten_thousand_nested_controls_and_brackets() {
    let mut scratch = BidiScratch::new();
    let mut p = BidiParagraph::default();
    let (mut levels, mut order) = (Vec::new(), Vec::new());
    let deep = |open: u16, close: u16| -> Vec<u16> {
        let mut v = vec![open; 10_000];
        v.extend("abc שלום 12".encode_utf16());
        v.extend(std::iter::repeat_n(close, 10_000));
        v.extend("x ש".encode_utf16());
        v
    };
    let cases = [
        deep(0x202B, 0x202C),
        deep(0x202A, 0x202C),
        deep(0x202E, 0x202C),
        deep(0x2067, 0x2069),
        deep(0x2066, 0x2069),
        deep(0x2068, 0x2069),
        deep(0x28, 0x29),
        deep(0x5B, 0x5D),
        // unmatched
        vec![0x2068; 10_000],
        vec![0x2069; 10_000],
        [0x202B, 0x2067].iter().copied().cycle().take(20_000).collect(),
    ];
    for text in &cases {
        let len = u32::try_from(text.len()).unwrap();
        for rules in PRESETS {
            for base in [BaseDirection::Ltr, BaseDirection::Rtl, BaseDirection::FirstStrong { default: Dir::Rtl }] {
                let t = Instant::now();
                resolve_utf16(text, base, &[RunSpan { range: 0..len / 2, rtl: true }], &[], &rules, &mut scratch, &mut p);
                assert!((0..len).all(|u| p.level_at(u).number() <= Level::MAX_DEPTH + 1));
                for line in [0..len, 0..1, len / 2..len / 2 + 50, len.saturating_sub(40)..len] {
                    line_levels(&p, line.clone(), &mut scratch, &mut levels);
                    line_visual_to_logical(&p, line, &mut scratch, &mut order);
                }
                assert!(t.elapsed().as_secs() < 20, "nested input too slow");
            }
        }
    }
}
