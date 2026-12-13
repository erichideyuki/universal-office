//! Fuzz target of the bidi algorithm (`uo-text::bidi`, record `core/docs/modules/uo-text-bidi.md`).
//!
//! `text_bidi`: structure-aware. The bytes choose the rules (any combination of the fields, not only the presets), the
//! paragraph direction, runs and direction spans (out of range, empty, reversed, overlapping) and the text — UTF-16 from a
//! pool of hard units (every explicit control, brackets, marks, numbers of every class, lone surrogates, pairs) or raw
//! units — then resolve, every line operation over byte-chosen lines, and the UTF-8 entry point on the same text.
//!
//! Invariants beyond "no panic": levels at most 126, one level per unit of a line, the line order a permutation of the
//! line, the visual runs exactly the order, and a resolution is a pure function (twice gives the same levels).
use uo_text::bidi::{
    BaseDirection, BidiParagraph, BidiRules, BidiScratch, BracketRule, Dir, DirectionSpan, IsolateRule, L1Rule, Level, NeutralRule,
    NsmRule, ResolveScope, RunModel, RunSpan, SpanKind, line_levels, line_visual_runs, line_visual_to_logical, resolve_str, resolve_utf16,
};

const POOL: [u16; 48] = [
    0x61, 0x41, 0x20, 0x09, 0x0A, 0x2029, 0x5D0, 0x5D1, 0x627, 0x628, 0x31, 0x32, 0x660, 0x6F1, 0x2B, 0x2D, 0x23, 0x25, 0x2C, 0x2E, 0x3A,
    0x300, 0x5B0, 0x64B, 0xAD, 0x200D, 0x28, 0x29, 0x5B, 0x5D, 0x7B, 0x7D, 0x2329, 0x3009, 0x202A, 0x202B, 0x202C, 0x202D, 0x202E, 0x2066,
    0x2067, 0x2068, 0x2069, 0x200E, 0x200F, 0xD800, 0xDC00, 0xD83D,
];

struct Bytes<'a> {
    d: &'a [u8],
    at: usize,
}

impl Bytes<'_> {
    fn u8(&mut self) -> u8 {
        let b = self.d.get(self.at).copied().unwrap_or(0);
        self.at = self.at.saturating_add(1);
        b
    }
    fn below(&mut self, n: usize) -> usize {
        usize::from(self.u8()) % n.max(1)
    }
    fn flag(&mut self) -> bool {
        self.u8() & 1 == 1
    }
    fn dir(&mut self) -> Dir {
        if self.flag() { Dir::Rtl } else { Dir::Ltr }
    }
    fn unit_in(&mut self, len: u32) -> u32 {
        let v = u32::from(self.u8()) | (u32::from(self.u8()) << 8);
        v % len.saturating_add(4)
    }
    fn range(&mut self, len: u32) -> std::ops::Range<u32> {
        self.unit_in(len)..self.unit_in(len)
    }
}

fn rules(b: &mut Bytes<'_>) -> BidiRules {
    match b.below(6) {
        0 => BidiRules::UAX9,
        1 => BidiRules::WORD,
        2 => BidiRules::POWERPOINT,
        3 => BidiRules::EXCEL,
        _ => BidiRules {
            runs: if b.flag() { RunModel::Isolate } else { RunModel::Plain },
            brackets: [BracketRule::Uax9, BracketRule::AfterClose, BracketRule::AfterCloseElseBefore, BracketRule::None][b.below(4)],
            neutrals: if b.flag() { NeutralRule::PrecedingStrong } else { NeutralRule::Uax9 },
            isolates: [IsolateRule::Uax9, IsolateRule::AsBn, IsolateRule::AsOn][b.below(3)],
            overrides: b.flag(),
            nsm: if b.flag() { NsmRule::AsR } else { NsmRule::Uax9 },
            l1: if b.flag() { L1Rule::SegmentSeparatorsOnly } else { L1Rule::Uax9 },
            scope: if b.flag() { ResolveScope::Line } else { ResolveScope::Paragraph },
        },
    }
}

fn levels_of(p: &BidiParagraph) -> Vec<Level> {
    (0..p.len()).map(|u| p.level_at(u)).collect()
}

/// Every line operation with the invariants.
fn check_line(p: &BidiParagraph, line: std::ops::Range<u32>, scratch: &mut BidiScratch) {
    let (mut levels, mut order, mut runs) = (Vec::new(), Vec::new(), Vec::new());
    line_levels(p, line.clone(), scratch, &mut levels);
    let n = line.end.min(p.len()).saturating_sub(line.start);
    assert_eq!(levels.len(), n as usize, "one level per unit");
    assert!(levels.iter().all(|l| l.number() <= Level::MAX_DEPTH + 1), "levels at most 126");
    line_visual_to_logical(p, line.clone(), scratch, &mut order);
    let mut sorted = order.clone();
    sorted.sort_unstable();
    assert!(sorted.iter().copied().eq(line.start..line.start + n), "the order is a permutation of the line");
    line_visual_runs(p, line, scratch, &mut runs);
    let flat: Vec<u32> = runs
        .iter()
        .flat_map(|r| if r.level.is_rtl() { r.range.clone().rev().collect::<Vec<_>>() } else { r.range.clone().collect() })
        .collect();
    assert_eq!(flat, order, "the runs are the order");
}

/// The bidi algorithm on byte-chosen paragraphs.
pub fn text_bidi(data: &[u8]) {
    let mut b = Bytes { d: data, at: 0 };
    let rules = rules(&mut b);
    let base = match b.below(4) {
        0 => BaseDirection::Ltr,
        1 => BaseDirection::Rtl,
        _ => BaseDirection::FirstStrong { default: b.dir() },
    };
    let n = b.below(200);
    let mut text: Vec<u16> = Vec::with_capacity(n);
    for _ in 0..n {
        let x = b.u8();
        text.push(if x < 200 { POOL[usize::from(x) % POOL.len()] } else { u16::from(b.u8()) << 8 | u16::from(b.u8()) });
    }
    let len = u32::try_from(text.len()).unwrap_or(0);
    let runs: Vec<RunSpan> = (0..b.below(6)).map(|_| RunSpan { range: b.range(len), rtl: b.flag() }).collect();
    let spans: Vec<DirectionSpan> = (0..b.below(5))
        .map(|_| {
            let kind = match b.below(4) {
                0 => SpanKind::Embed(b.dir()),
                1 => SpanKind::Override(b.dir()),
                2 => SpanKind::Isolate(Some(b.dir())),
                _ => SpanKind::Isolate(None),
            };
            DirectionSpan { range: b.range(len), kind }
        })
        .collect();
    let mut scratch = BidiScratch::new();
    let mut p = BidiParagraph::default();
    resolve_utf16(&text, base, &runs, &spans, &rules, &mut scratch, &mut p);
    let first = levels_of(&p);
    assert!(first.iter().all(|l| l.number() <= Level::MAX_DEPTH + 1), "levels at most 126");
    // lines: the whole paragraph, a byte-chosen split, and a byte-chosen (possibly empty or reversed) range
    check_line(&p, 0..len, &mut scratch);
    let mut at = 0;
    while at < len {
        let next = (at + 1 + u32::from(b.u8() % 32)).min(len);
        check_line(&p, at..next, &mut scratch);
        at = next;
    }
    let r = b.range(len);
    check_line(&p, r, &mut scratch);
    // pure: the same input again, through a scratch that has seen it
    let mut q = BidiParagraph::default();
    resolve_utf16(&text, base, &runs, &spans, &rules, &mut scratch, &mut q);
    assert_eq!(levels_of(&q), first, "a resolution is a pure function");
    // UTF-8 (lone surrogates become U+FFFD, the same class)
    let s = String::from_utf16_lossy(&text);
    let mut p8 = BidiParagraph::default();
    resolve_str(&s, base, &[], &spans, &rules, &mut scratch, &mut p8);
    check_line(&p8, 0..p8.len(), &mut scratch);
}

/// Seeds: each preset and a custom rule set over a spread of bytes.
pub fn text_bidi_seeds() -> Vec<Vec<u8>> {
    let mut out = Vec::new();
    for sel in [0u8, 1, 2, 3, 4, 5] {
        for base in [0u8, 1, 2] {
            let mut v = vec![sel, 0x55, 0xAA, 0x0F, base, 120];
            for i in 0..600u32 {
                v.push(u8::try_from((i * 37 + u32::from(sel) * 11 + u32::from(base)) % 199).unwrap_or(0));
            }
            out.push(v);
        }
    }
    out
}
