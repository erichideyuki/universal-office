//! Memory gate of `uo_text::bidi` (M1, M2, M3, M5), measured with `uo-alloc`.
//!
//! - M1: every public function on 12 inputs (empty, ASCII, pure RTL, mixed, numbers, brackets, every control, lone
//!   surrogates, deep nesting, spans and runs) under the four presets leaves live bytes exactly where they were; the
//!   `AllZero` fast path allocates nothing; `m1_covers_every_public_function` fails when a `pub fn` of `src/bidi` is not
//!   called here.
//! - M2: 10,000 random paragraphs (up to 2,000 units, controls, spans and runs, the four presets) through one reused
//!   `BidiScratch`, sampled every 50: flat to the byte; then a 20,000-unit paragraph followed by small ones: the scratch
//!   gives the big buffers back (`SCRATCH_RETAIN`) and the series is flat again.
//! - M3: allocated bytes and peak for 100 and 1,000 units, mixed and pure RTL, cold (new scratch) and warm.
//! - M5: no cache and no global mutable state in `src/bidi`.
#![cfg(feature = "bidi")]
#![allow(clippy::unwrap_used, clippy::panic, clippy::expect_used)]

use std::hint::black_box;

use uo_alloc::{assert_flat, assert_no_leak, measure, soak, thread_stats};
use uo_testkit::generate::Rng;
use uo_text::bidi::{self, BaseDirection, BidiClass, BidiParagraph, BidiRules, BidiScratch, Dir, DirectionSpan, Level, RunSpan, SpanKind};

const PRESETS: [BidiRules; 5] =
    [BidiRules::UAX9, BidiRules::WORD, BidiRules::POWERPOINT, BidiRules::POWERPOINT_LANGUAGES, BidiRules::EXCEL];

fn units(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

fn inputs() -> Vec<Vec<u16>> {
    let mut deep = vec![0x202Bu16; 200];
    deep.extend(units("abc שלום"));
    deep.extend(vec![0x2067u16; 200]);
    vec![
        Vec::new(),
        units("plain ASCII text, 1,234.56"),
        units("שלום עולם, זה טקסט בעברית."),
        units("Hello שלום world العربية!"),
        units("12/05/2026 10:30 $5 5% +972-3-555-1234 ١٢٣ ۱۲۳"),
        units("x [א(ב]ג) y «abc» ‹x› {a} <b>"),
        units("a\u{202A}b\u{202B}c\u{202D}d\u{202E}e\u{202C}f\u{2066}g\u{2067}h\u{2068}i\u{2069}j\u{200E}\u{200F}\u{61C}"),
        vec![0xD800, 0x5D0, 0xDC00, 0xD83D, 0xDE00, 0x61, 0xDBFF],
        deep,
        units("tab\tseparated\tשלום\tline   "),
        units("\u{5D0}\u{5B0}\u{300} \u{200D}\u{200C}\u{AD} (\u{5B0})"),
        units("wrap שלום 1,234.56 עולם wrap שלום (and some English) עולם"),
    ]
}

/// Every public function of the module on one text (outputs dropped at the end).
fn every_operation(text: &[u16], rules: &BidiRules) -> usize {
    let mut sink = 0usize;
    let len = u32::try_from(text.len()).unwrap();
    let mut scratch = BidiScratch::new();
    let mut p = BidiParagraph::default();
    let runs = [RunSpan { range: 0..len / 2, rtl: true }, RunSpan { range: len / 2..len, rtl: false }];
    let spans = [
        DirectionSpan { range: 1..len / 3 + 1, kind: SpanKind::Embed(Dir::Rtl) },
        DirectionSpan { range: len / 2..len, kind: SpanKind::Isolate(None) },
    ];
    bidi::resolve_utf16(text, BaseDirection::Rtl, &runs, &spans, rules, &mut scratch, &mut p);
    let s = String::from_utf16_lossy(text);
    let mut p8 = BidiParagraph::default();
    bidi::resolve_str(&s, BaseDirection::FirstStrong { default: Dir::Ltr }, &[], &[], rules, &mut scratch, &mut p8);
    sink += usize::from(p.base_level().number()) + p.len() as usize + usize::from(p.is_empty()) + usize::from(p.is_all_ltr());
    sink += usize::from(p.level_at(0).number()) + usize::from(p.rules().overrides) + p.islands().len();
    sink += match p.levels() {
        bidi::Levels::AllZero => 0,
        bidi::Levels::PerUnit(v) => v.len(),
    };
    let (mut levels, mut order, mut runs_out) = (Vec::new(), Vec::new(), Vec::new());
    let half = len / 2;
    for line in [0..half, half..len] {
        bidi::line_levels(&p, line.clone(), &mut scratch, &mut levels);
        bidi::line_visual_to_logical(&p, line.clone(), &mut scratch, &mut order);
        bidi::line_visual_runs(&p, line.clone(), &mut scratch, &mut runs_out);
        bidi::visual_runs(&levels, line.start, &mut runs_out);
        bidi::visual_to_logical(&levels, &mut order);
        sink += levels.len() + order.len() + runs_out.len();
    }
    for &u in text {
        let cp = u32::from(u);
        sink += usize::from(bidi::bidi_class(cp) == BidiClass::R);
        sink += bidi::mirror(cp).map_or(0, |m| m as usize);
        sink += bidi::paired_bracket(cp).map_or(0, |(m, _)| m as usize);
        sink += usize::from(bidi::bidi_class(cp).is_removed_by_x9())
            + usize::from(bidi::bidi_class(cp).is_isolate_initiator())
            + usize::from(bidi::bidi_class(cp).is_explicit());
    }
    sink += usize::from(Level::new(3).is_some_and(|l| l.is_rtl() && l.dir() == Dir::Rtl));
    sink
}

#[test]
fn m1_every_function_leaves_live_bytes_where_they_were() {
    for text in inputs() {
        for rules in &PRESETS {
            assert_no_leak(|| every_operation(black_box(&text), rules));
        }
    }
}

#[test]
fn m1_the_all_zero_path_allocates_nothing() {
    let text = units("Plain Latin text, 1,234.56 (with brackets) and\ttabs.");
    let n = u32::try_from(text.len()).unwrap();
    let mut scratch = BidiScratch::new();
    let mut p = BidiParagraph::default();
    let mut levels = Vec::with_capacity(text.len());
    let mut order = Vec::with_capacity(text.len());
    for rules in &PRESETS {
        let ((), usage) = measure(|| {
            bidi::resolve_utf16(black_box(&text), BaseDirection::Ltr, &[], &[], rules, &mut scratch, &mut p);
            bidi::resolve_str("Plain Latin text", BaseDirection::FirstStrong { default: Dir::Ltr }, &[], &[], rules, &mut scratch, &mut p);
        });
        assert!(p.is_all_ltr());
        assert_eq!(usage.allocated, 0, "{rules:?}: the fast path allocates nothing");
        // the line levels of an AllZero paragraph write into the caller's vector only
        let ((), usage) = measure(|| bidi::line_levels(&p, 0..n.min(16), &mut scratch, &mut levels));
        let ((), usage2) = measure(|| bidi::visual_to_logical(&levels, &mut order));
        assert_eq!(usage.allocated + usage2.allocated, 0);
    }
}

#[test]
fn m1_covers_every_public_function() {
    let me = include_str!("bidi_memory.rs");
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src").join("bidi");
    let mut missing = Vec::new();
    for entry in std::fs::read_dir(&dir).unwrap() {
        let path = entry.unwrap().path();
        if path.file_name().is_some_and(|n| n == "tables.rs") {
            continue;
        }
        let text = std::fs::read_to_string(&path).unwrap();
        for line in text.lines() {
            let line = line.trim_start_matches(' ');
            let Some(rest) = line.strip_prefix("pub fn ").or_else(|| line.strip_prefix("pub const fn ")) else { continue };
            let name: String = rest.chars().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
            if !me.contains(&format!("bidi::{name}(")) && !me.contains(&format!(".{name}(")) && !me.contains(&format!("::{name}(")) {
                missing.push(name);
            }
        }
    }
    assert!(missing.is_empty(), "public functions of src/bidi with no M1 call in tests/bidi_memory.rs: {missing:?}");
}

const POOL: [u16; 36] = [
    0x61, 0x41, 0x20, 0x20, 0x09, 0x5D0, 0x5D1, 0x627, 0x628, 0x31, 0x660, 0x6F1, 0x2B, 0x2D, 0x23, 0x2C, 0x2E, 0x300, 0x5B0, 0xAD, 0x28,
    0x29, 0x5B, 0x5D, 0x202A, 0x202B, 0x202C, 0x202D, 0x202E, 0x2066, 0x2067, 0x2068, 0x2069, 0xD800, 0xD83D, 0xDE00,
];

/// One soak step: a random paragraph through the reused scratch, every line operation; the paragraph and the line
/// vectors are dropped at the end (only the scratch is kept).
fn step(rng: &mut Rng, max: usize, scratch: &mut BidiScratch) {
    let n = if max == 0 { 0 } else { 1 + rng.below(max) };
    let text: Vec<u16> = (0..n).map(|_| POOL[rng.below(POOL.len())]).collect();
    let len = u32::try_from(n).unwrap();
    let runs: Vec<RunSpan> = (0..8).map(|k| RunSpan { range: k * len / 8..(k + 1) * len / 8, rtl: rng.one_in(2) }).collect();
    let spans: Vec<DirectionSpan> = (0..4)
        .map(|k| DirectionSpan {
            range: k * len / 5..k * len / 5 + len / 7,
            kind: if k % 2 == 0 { SpanKind::Embed(Dir::Rtl) } else { SpanKind::Isolate(None) },
        })
        .collect();
    let rules = PRESETS[rng.below(PRESETS.len())];
    let mut p = BidiParagraph::default();
    bidi::resolve_utf16(&text, BaseDirection::Rtl, &runs, &spans, &rules, scratch, &mut p);
    let (mut levels, mut order) = (Vec::new(), Vec::new());
    let mut at = 0;
    while at < len {
        let end = (at + 90).min(len);
        bidi::line_levels(&p, at..end, scratch, &mut levels);
        bidi::line_visual_to_logical(&p, at..end, scratch, &mut order);
        at = end;
    }
    black_box((levels, order, p));
}

/// The worst paragraphs of the soak first, so that every scratch buffer reaches its final capacity before sampling:
/// `max` units of each shape that fills one buffer (unmatched isolate initiators for BD9's stack, bracket pairs, open
/// brackets, a level run per character, a virtual isolate per character, an island per character, the soak's alphabet), under the presets,
/// each as one line.
fn warm(scratch: &mut BidiScratch, max: usize) {
    let shapes: [&[u16]; 7] = [&[0x2067], &[0x28, 0x29], &[0x28], &[0x61, 0x5D0], &[0x5D0, 0x20], &[0x61, 0x31], &POOL];
    let len = u32::try_from(max).unwrap();
    for shape in shapes {
        let text: Vec<u16> = shape.iter().copied().cycle().take(max).collect();
        let runs: Vec<RunSpan> = (0..len).step_by(2).map(|s| RunSpan { range: s..s + 1, rtl: true }).collect();
        let spans: Vec<DirectionSpan> = (0..8).map(|k| DirectionSpan { range: k..len - k, kind: SpanKind::Isolate(None) }).collect();
        for rules in &PRESETS {
            let mut p = BidiParagraph::default();
            bidi::resolve_utf16(&text, BaseDirection::Rtl, &runs, &spans, rules, scratch, &mut p);
            let mut levels = Vec::new();
            bidi::line_levels(&p, 0..len, scratch, &mut levels);
            let mut order = Vec::new();
            bidi::line_visual_to_logical(&p, 0..len, scratch, &mut order);
        }
    }
}

#[test]
fn m2_soak_is_flat() {
    let mut rng = Rng::new(0x50AC_B1D1);
    let mut scratch = BidiScratch::new();
    warm(&mut scratch, 2_000);
    let series = soak(10_000, 50, |_| step(&mut rng, 2_000, &mut scratch));
    assert_flat(&series, 1, 0);
    assert_eq!(series.len(), 201);
    // a huge paragraph, then small ones: the scratch shrinks back and stays flat
    let before = thread_stats().live;
    warm(&mut scratch, 20_000);
    let after_huge = thread_stats().live;
    let series = soak(2_000, 50, |_| step(&mut rng, 2_000, &mut scratch));
    assert_flat(&series, 1, 0);
    println!("M2: scratch kept {} bytes after a 20,000-unit paragraph (before it: {before}, after: {after_huge})", after_huge - before);
    assert!(after_huge - before <= 512 << 10, "the scratch keeps at most SCRATCH_RETAIN entries per buffer");
    drop(scratch);
}

#[test]
fn m3_budgets() {
    let mixed = units("Hello שלום 1,234.56 (abc) עולם العربية ١٢٣ x ");
    let rtl = units("שלום עולם זה טקסט בעברית ארוך ");
    let make = |base: &[u16], n: usize| -> Vec<u16> { base.iter().copied().cycle().take(n).collect() };
    let mut table = Vec::new();
    for (name, base) in [("mixed", &mixed), ("rtl", &rtl)] {
        for n in [100usize, 1_000] {
            let text = make(base, n);
            for (preset, rules) in [("UAX9", BidiRules::UAX9), ("WORD", BidiRules::WORD)] {
                let len = u32::try_from(n).unwrap();
                let runs = [RunSpan { range: 0..len, rtl: true }];
                // cold: a new scratch and paragraph
                let ((), cold) = measure(|| {
                    let mut scratch = BidiScratch::new();
                    let mut p = BidiParagraph::default();
                    bidi::resolve_utf16(black_box(&text), BaseDirection::Rtl, &runs, &[], &rules, &mut scratch, &mut p);
                    black_box(p);
                });
                // warm: the scratch of an earlier paragraph; what remains is the paragraph's own vectors
                let mut scratch = BidiScratch::new();
                let mut p = BidiParagraph::default();
                bidi::resolve_utf16(&text, BaseDirection::Rtl, &runs, &[], &rules, &mut scratch, &mut p);
                let ((), warm) = measure(|| {
                    let mut p = BidiParagraph::default();
                    bidi::resolve_utf16(black_box(&text), BaseDirection::Rtl, &runs, &[], &rules, &mut scratch, &mut p);
                    black_box(p);
                });
                let mut levels = Vec::new();
                let ((), line) = measure(|| bidi::line_levels(&p, 0..len, &mut scratch, &mut levels));
                println!(
                    "M3 {name} {n} {preset}: cold {} / {} B, warm {} / {} B, line_levels {} / {} B (allocated / peak)",
                    cold.allocated, cold.peak_above_start, warm.allocated, warm.peak_above_start, line.allocated, line.peak_above_start
                );
                table.push((name, n, preset, cold, warm));
            }
        }
    }
    // the budgets: the first committed run plus 10% (module record, "Stage 3 — port", M3)
    for (name, n, preset, cold, warm) in table {
        let (ca, cp, wa) = budget(name, n, preset);
        assert!(cold.allocated <= ca && cold.peak_above_start <= cp, "{name} {n} {preset}: cold {cold:?} over {ca} / {cp}");
        assert!(warm.allocated <= wa, "{name} {n} {preset}: warm {warm:?} over {wa}");
    }
}

/// (cold allocated, cold peak, warm allocated) budgets in bytes: measured 2026-12-11 + 10%. Warm is the paragraph's
/// own vectors: 2 bytes per unit (levels, classes), 12 with Word's line scope (the sequence kept for the lines).
fn budget(name: &str, n: usize, preset: &str) -> (u64, i64, u64) {
    match (name, n, preset) {
        ("mixed", 100, "UAX9") => (4_600, 2_830, 220),
        ("mixed", 100, "WORD") => (8_250, 5_250, 1_320),
        ("mixed", 1_000, "UAX9") => (38_650, 23_810, 2_200),
        ("mixed", 1_000, "WORD") => (69_930, 45_000, 13_200),
        ("rtl", 100, "UAX9") => (4_530, 2_760, 220),
        ("rtl", 100, "WORD") => (8_180, 5_180, 1_320),
        ("rtl", 1_000, "UAX9") => (38_080, 23_500, 2_200),
        ("rtl", 1_000, "WORD") => (69_360, 44_690, 13_200),
        _ => panic!("no budget for {name} {n} {preset}"),
    }
}

/// M5: no cache and no global mutable state in the module.
#[test]
fn m5_no_caches_no_interior_mutability() {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src").join("bidi");
    for entry in std::fs::read_dir(&dir).unwrap() {
        let path = entry.unwrap().path();
        let text = std::fs::read_to_string(&path).unwrap();
        for banned in
            ["thread_local!", "static mut", "Mutex", "RwLock", "OnceLock", "LazyLock", "RefCell", "Cell<", "Atomic", "HashMap", "unsafe"]
        {
            assert!(!text.contains(banned), "{} contains `{banned}`", path.display());
        }
    }
}
