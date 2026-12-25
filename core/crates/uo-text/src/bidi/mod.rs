//! The Unicode Bidirectional Algorithm (UAX #9, Unicode 17.0) for Write, Slides and Sheet: paragraph embedding levels
//! per text unit, the line step (L1), visual runs and the visual order (L2), and the Bidi_Class, Bidi_Paired_Bracket and
//! Bidi_Mirroring_Glyph lookups. Word, PowerPoint and Excel do not all follow UAX #9: what each one does differently was
//! measured (the bidi oracle, `core/tests/fixtures/bidi-oracle`) and is DATA, the [`BidiRules`] presets [`BidiRules::WORD`],
//! [`BidiRules::POWERPOINT`] and [`BidiRules::EXCEL`]; [`BidiRules::UAX9`] is the conformance algorithm
//! (`BidiTest.txt`/`BidiCharacterTest.txt`). Record: `core/docs/modules/uo-text-bidi.md`.
//!
//! The text is one paragraph, in UTF-16 ([`resolve_utf16`]) or UTF-8 ([`resolve_str`]); every position (runs, spans,
//! lines, levels) is in the caller's unit, and the units of one character share its level. A paragraph that holds no
//! right-to-left character, no explicit control and no span, with a left-to-right base, takes the [`Levels::AllZero`] fast
//! path: one scan, no allocation. The work buffers live in a [`BidiScratch`] the caller reuses for a layout pass.
//!
//! Untrusted input: no panic on any text or span, explicit depth capped at 125 (UAX #9 BD2) and the bracket stack at
//! 63 (BD16), every step linear in the paragraph (see [`line_levels`] for the per-line resolution of Word).
//! Lone surrogates resolve as U+FFFD (ON), as `unicode-bidi` and `TextDecoder` read them.

mod line;
mod resolve;
#[rustfmt::skip]
mod tables;

use std::ops::Range;

pub use line::{VisualRun, visual_runs, visual_to_logical};
pub use tables::UNICODE_VERSION;

/// A Bidi_Class value (UAX #9 Table 4).
#[allow(clippy::upper_case_acronyms)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[repr(u8)]
pub enum BidiClass {
    /// Left-to-right
    L,
    /// Right-to-left
    R,
    /// Arabic letter
    AL,
    /// European number
    EN,
    /// European separator
    ES,
    /// European terminator
    ET,
    /// Arabic number
    AN,
    /// Common separator
    CS,
    /// Nonspacing mark
    NSM,
    /// Boundary neutral
    BN,
    /// Paragraph separator
    B,
    /// Segment separator
    S,
    /// Whitespace
    WS,
    /// Other neutral
    ON,
    /// Left-to-right embedding
    LRE,
    /// Left-to-right override
    LRO,
    /// Right-to-left embedding
    RLE,
    /// Right-to-left override
    RLO,
    /// Pop directional format
    PDF,
    /// Left-to-right isolate
    LRI,
    /// Right-to-left isolate
    RLI,
    /// First strong isolate
    FSI,
    /// Pop directional isolate
    PDI,
}

impl BidiClass {
    const BY_INDEX: [BidiClass; 23] = [
        BidiClass::L,
        BidiClass::R,
        BidiClass::AL,
        BidiClass::EN,
        BidiClass::ES,
        BidiClass::ET,
        BidiClass::AN,
        BidiClass::CS,
        BidiClass::NSM,
        BidiClass::BN,
        BidiClass::B,
        BidiClass::S,
        BidiClass::WS,
        BidiClass::ON,
        BidiClass::LRE,
        BidiClass::LRO,
        BidiClass::RLE,
        BidiClass::RLO,
        BidiClass::PDF,
        BidiClass::LRI,
        BidiClass::RLI,
        BidiClass::FSI,
        BidiClass::PDI,
    ];

    fn from_index(i: u32) -> BidiClass {
        usize::try_from(i).ok().and_then(|i| Self::BY_INDEX.get(i)).copied().unwrap_or(BidiClass::L)
    }

    /// The classes rule X9 removes (embeddings, overrides, PDF, BN): they get no level of their own.
    #[must_use]
    pub const fn is_removed_by_x9(self) -> bool {
        matches!(self, BidiClass::LRE | BidiClass::RLE | BidiClass::LRO | BidiClass::RLO | BidiClass::PDF | BidiClass::BN)
    }

    /// LRI, RLI or FSI.
    #[must_use]
    pub const fn is_isolate_initiator(self) -> bool {
        matches!(self, BidiClass::LRI | BidiClass::RLI | BidiClass::FSI)
    }

    /// One of the nine explicit formatting classes (embeddings, overrides, PDF, isolates, PDI).
    #[must_use]
    pub const fn is_explicit(self) -> bool {
        matches!(
            self,
            BidiClass::LRE
                | BidiClass::RLE
                | BidiClass::LRO
                | BidiClass::RLO
                | BidiClass::PDF
                | BidiClass::LRI
                | BidiClass::RLI
                | BidiClass::FSI
                | BidiClass::PDI
        )
    }
}

/// The Bidi_Class of a code point (Unicode 17.0, `DerivedBidiClass.txt` with its defaults); L past U+10FFFF. The
/// surrogate code points are L here, as the file says; inside a text, [`resolve_utf16`] reads a lone surrogate as ON.
#[must_use]
pub fn bidi_class(cp: u32) -> BidiClass {
    if let Some(&v) = usize::try_from(cp).ok().and_then(|i| tables::ASCII.get(i)) {
        return BidiClass::from_index(u32::from(v));
    }
    let i = tables::CLASS_RUNS.partition_point(|&(first, _)| first <= cp);
    match i.checked_sub(1).and_then(|i| tables::CLASS_RUNS.get(i)) {
        Some(&(_, last)) if cp <= last & 0x00FF_FFFF => BidiClass::from_index(last >> 24),
        _ => BidiClass::L,
    }
}

/// The class of a code point found in a text: a lone surrogate is U+FFFD (ON).
fn text_class(cp: u32) -> BidiClass {
    if (0xD800..=0xDFFF).contains(&cp) { BidiClass::ON } else { bidi_class(cp) }
}

/// The Bidi_Mirroring_Glyph of a code point (`BidiMirroring.txt`), if it has one.
#[must_use]
pub fn mirror(cp: u32) -> Option<u32> {
    let i = tables::MIRRORS.binary_search_by_key(&cp, |&(c, _)| c).ok()?;
    tables::MIRRORS.get(i).map(|&(_, m)| m)
}

/// Bidi_Paired_Bracket_Type.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum BracketType {
    /// An opening paired bracket.
    Open,
    /// A closing paired bracket.
    Close,
}

/// The Bidi_Paired_Bracket of a code point and whether it opens or closes (`BidiBrackets.txt`).
#[must_use]
pub fn paired_bracket(cp: u32) -> Option<(u32, BracketType)> {
    let i = tables::BRACKETS.binary_search_by_key(&cp, |&(c, _)| c).ok()?;
    let &(_, v) = tables::BRACKETS.get(i)?;
    Some((v & 0x00FF_FFFF, if v >> 24 == 2 { BracketType::Close } else { BracketType::Open }))
}

/// The closing flag of a bracket key.
const CLOSE: u32 = 1 << 31;

/// BD16's identity of a bracket: the opening bracket of its pair, canonical equivalents folded (U+2329 → U+3008), with
/// [`CLOSE`] for a closing bracket; 0 for a character that is not a paired bracket.
fn bracket_key(cp: u32) -> u32 {
    let Some((pair, ty)) = paired_bracket(cp) else { return 0 };
    let open = if ty == BracketType::Close { pair } else { cp };
    let canon = tables::BRACKET_CANON.binary_search_by_key(&open, |&(c, _)| c).ok().and_then(|i| tables::BRACKET_CANON.get(i));
    let key = canon.map_or(open, |&(_, c)| c);
    if ty == BracketType::Close { key | CLOSE } else { key }
}

/// An embedding level (0..=126: the explicit levels stop at [`Level::MAX_DEPTH`], the implicit rules add at most one).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Level(u8);

impl Level {
    /// Level 0, left to right.
    pub const LTR: Level = Level(0);
    /// Level 1, right to left.
    pub const RTL: Level = Level(1);
    /// The deepest explicit level (UAX #9 BD2).
    pub const MAX_DEPTH: u8 = 125;

    /// A level, if `n` is one (0..=126).
    #[must_use]
    pub const fn new(n: u8) -> Option<Level> {
        if n <= Level::MAX_DEPTH + 1 { Some(Level(n)) } else { None }
    }

    /// The number.
    #[must_use]
    pub const fn number(self) -> u8 {
        self.0
    }

    /// Odd: right to left.
    #[must_use]
    pub const fn is_rtl(self) -> bool {
        self.0 & 1 == 1
    }

    /// The direction of the level.
    #[must_use]
    pub const fn dir(self) -> Dir {
        if self.is_rtl() { Dir::Rtl } else { Dir::Ltr }
    }
}

/// A direction.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Dir {
    /// Left to right.
    Ltr,
    /// Right to left.
    Rtl,
}

/// The paragraph direction: explicit (Word `w:bidi`, PowerPoint `rtl`, Excel `readingOrder` 1/2) or the first strong
/// character (P2/P3, Excel's context reading order), with the direction when there is none.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum BaseDirection {
    /// Level 0.
    Ltr,
    /// Level 1.
    Rtl,
    /// Rules P2/P3 over the text's own characters (isolates skipped); `default` when no strong character is found.
    FirstStrong {
        /// The direction of a paragraph without a strong character.
        default: Dir,
    },
}

/// What a [`DirectionSpan`] opens around its range.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum SpanKind {
    /// An embedding (LRE/RLE … PDF): Word `w:dir`.
    Embed(Dir),
    /// An override (LRO/RLO … PDF): Word `w:bdo`.
    Override(Dir),
    /// A directional isolate (LRI/RLI … PDI), or a first-strong one (FSI) with `None`.
    Isolate(Option<Dir>),
}

/// A caller's markup that acts as explicit controls around a range of the text (in the caller's units). The controls
/// are honoured whatever the rules say about the same characters in the text.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct DirectionSpan {
    /// The units covered.
    pub range: Range<u32>,
    /// The control.
    pub kind: SpanKind,
}

/// A run of the paragraph with its direction property (Word `w:rtl`). Only [`RunModel::Isolate`] reads them; a unit in
/// no `rtl` run is left to right.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct RunSpan {
    /// The units covered.
    pub range: Range<u32>,
    /// The run is right to left.
    pub rtl: bool,
}

/// How runs take part.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum RunModel {
    /// Runs are ignored (UAX #9).
    Plain,
    /// Word: each maximal group of consecutive runs whose direction differs from the paragraph's is a directional
    /// isolate (a plain run in a right-to-left paragraph is ordered as an LTR isolate, a `w:rtl` run in a left-to-right
    /// paragraph as an RTL isolate).
    Isolate,
    /// PowerPoint: the direction of each run's LANGUAGE is the one its neutrals and brackets fall back to (N0, N2)
    /// instead of the embedding's, the white space after a right-to-left letter goes with it, and in a right-to-left
    /// language Latin letters and the numbers after them are islands of their own ([`BidiParagraph::islands`]).
    /// [`RunSpan::rtl`] is the language's direction.
    Language,
}

/// Rule N0 (paired brackets).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum BracketRule {
    /// UAX #9: a pair enclosing only the direction opposite to the embedding takes it when the strong context BEFORE the
    /// opening bracket has it.
    Uax9,
    /// Word: the same, with the first strong type (after W1–W7) AFTER the closing bracket (eos when none).
    AfterClose,
    /// Excel: the strong type AFTER the closing bracket as [`BracketRule::AfterClose`]; when there is none, the one BEFORE
    /// the opening bracket as UAX #9 (sos when none). Measured (front D, `uo-xlsx.md` "Right-to-left text"): "שלום abc 123
    /// (x)." in an RTL cell draws the pair left to right after "123" (nothing strong after it, the context before is L).
    AfterCloseElseBefore,
    /// PowerPoint: no pairing.
    None,
}

/// Rules N1/N2 (neutrals).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum NeutralRule {
    /// UAX #9.
    Uax9,
    /// PowerPoint: before resolution a neutral (WS, ON, and CS/ES/ET not next to an EN or AN) takes the direction of
    /// the preceding strong L/R/AL character (the paragraph's at the start).
    PrecedingStrong,
}

/// The isolate controls LRI, RLI, FSI and PDI found in the text.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum IsolateRule {
    /// UAX #9.
    Uax9,
    /// Word, PowerPoint and Excel: not honoured, resolved as BN (removed by X9). The oracle cannot tell BN from ON
    /// ([`IsolateRule::AsOn`]) in Word; it ranked BN first. This is also what the API section called "ignored".
    AsBn,
    /// Not honoured, resolved as ON.
    AsOn,
}

/// Rule W1 for nonspacing marks.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum NsmRule {
    /// UAX #9: the class of the previous character.
    Uax9,
    /// PowerPoint: R (a Hebrew point after `)` drawn right to left).
    AsR,
}

/// Rule L1.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum L1Rule {
    /// UAX #9: segment and paragraph separators, the whitespace before them and the whitespace at the line end go to
    /// the paragraph level.
    Uax9,
    /// Word: only segment/paragraph separators (tabs) and the whitespace before them; trailing whitespace keeps its
    /// resolved level.
    SegmentSeparatorsOnly,
}

/// Where weak and neutral types are resolved.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum ResolveScope {
    /// Over the paragraph (UAX #9).
    Paragraph,
    /// Word: each line on its own, the explicit controls still open at its start carried in ("1,234.56" opening a line
    /// after Hebrew is L).
    Line,
}

/// The measured deviations from UAX #9, as data. Every field is backed by oracle cases (the record's "Measured
/// `BidiRules` fields"); the presets are the only values the apps use.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct BidiRules {
    /// Runs as isolates.
    pub runs: RunModel,
    /// N0.
    pub brackets: BracketRule,
    /// N1/N2.
    pub neutrals: NeutralRule,
    /// LRI/RLI/FSI/PDI in the text.
    pub isolates: IsolateRule,
    /// LRO/RLO in the text are honoured (false: resolved as BN, PDF untouched).
    pub overrides: bool,
    /// W1 for NSM.
    pub nsm: NsmRule,
    /// L1.
    pub l1: L1Rule,
    /// Paragraph or line resolution.
    pub scope: ResolveScope,
}

impl BidiRules {
    /// UAX #9 as written (the conformance tests).
    pub const UAX9: BidiRules = BidiRules {
        runs: RunModel::Plain,
        brackets: BracketRule::Uax9,
        neutrals: NeutralRule::Uax9,
        isolates: IsolateRule::Uax9,
        overrides: true,
        nsm: NsmRule::Uax9,
        l1: L1Rule::Uax9,
        scope: ResolveScope::Paragraph,
    };
    /// Word 365 (121/121 oracle cases).
    pub const WORD: BidiRules = BidiRules {
        runs: RunModel::Isolate,
        brackets: BracketRule::AfterClose,
        neutrals: NeutralRule::Uax9,
        isolates: IsolateRule::AsBn,
        overrides: true,
        nsm: NsmRule::Uax9,
        l1: L1Rule::SegmentSeparatorsOnly,
        scope: ResolveScope::Line,
    };
    /// PowerPoint 365 (29/29).
    pub const POWERPOINT: BidiRules = BidiRules {
        runs: RunModel::Plain,
        brackets: BracketRule::None,
        neutrals: NeutralRule::PrecedingStrong,
        isolates: IsolateRule::AsBn,
        overrides: false,
        nsm: NsmRule::AsR,
        l1: L1Rule::Uax9,
        scope: ResolveScope::Paragraph,
    };
    /// PowerPoint 365 with the runs of the file (`uo-text-bidi.md`, "Oracle round 3"): UAX #9 with the run's language as
    /// the fallback direction. [`BidiRules::POWERPOINT`] is what the same rules give a typed text whose runs are not
    /// known: PowerPoint splits it into runs by script.
    pub const POWERPOINT_LANGUAGES: BidiRules = BidiRules {
        runs: RunModel::Language,
        brackets: BracketRule::Uax9,
        neutrals: NeutralRule::Uax9,
        l1: L1Rule::SegmentSeparatorsOnly,
        ..BidiRules::POWERPOINT
    };
    /// Excel 365 (29/29, context reading order 4/4; front D: the bracket context falls back to before the pair).
    pub const EXCEL: BidiRules = BidiRules {
        runs: RunModel::Plain,
        brackets: BracketRule::AfterCloseElseBefore,
        neutrals: NeutralRule::Uax9,
        isolates: IsolateRule::AsBn,
        overrides: true,
        nsm: NsmRule::Uax9,
        l1: L1Rule::Uax9,
        scope: ResolveScope::Paragraph,
    };
}

impl Default for BidiRules {
    fn default() -> Self {
        BidiRules::UAX9
    }
}

/// The levels of a paragraph.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub enum Levels {
    /// Every unit at level 0 (the fast path: nothing allocated).
    #[default]
    AllZero,
    /// One level per unit.
    PerUnit(Vec<Level>),
}

/// A resolved paragraph: its level, the level of every unit (paragraph scope, before L1), and what [`line_levels`]
/// needs. Owned by the caller and reusable (`resolve_*` overwrite it).
#[derive(Clone, Debug, Default)]
pub struct BidiParagraph {
    base: Level,
    len: u32,
    rules: BidiRules,
    levels: Levels,
    /// the class of every unit after the rules' rewrites (L1 reads it); empty on the fast path
    classes: Vec<BidiClass>,
    /// with virtual controls (spans, run isolates) or [`ResolveScope::Line`]: the resolution sequence, the level of each
    /// entry (paragraph scope) and the positions of its explicit controls
    seq: Seq,
    seq_levels: Vec<u8>,
    controls: Vec<u32>,
    islands: Vec<u32>,
}

impl BidiParagraph {
    /// [`RunModel::Language`]: the units (ascending) where a new island of the same level starts, ordered on its own in a
    /// right-to-left paragraph although the level does not change.
    #[must_use]
    pub fn islands(&self) -> &[u32] {
        &self.islands
    }

    /// The paragraph embedding level.
    #[must_use]
    pub fn base_level(&self) -> Level {
        self.base
    }

    /// The length of the text, in the caller's units.
    #[must_use]
    pub fn len(&self) -> u32 {
        self.len
    }

    /// The text was empty.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.len == 0
    }

    /// Every unit is at level 0 (the fast path).
    #[must_use]
    pub fn is_all_ltr(&self) -> bool {
        matches!(self.levels, Levels::AllZero)
    }

    /// The levels (paragraph scope, before L1).
    #[must_use]
    pub fn levels(&self) -> &Levels {
        &self.levels
    }

    /// The rules it was resolved with.
    #[must_use]
    pub fn rules(&self) -> &BidiRules {
        &self.rules
    }

    /// The level of one unit (paragraph scope, before L1); the paragraph level past the end.
    #[must_use]
    pub fn level_at(&self, unit: u32) -> Level {
        match &self.levels {
            Levels::AllZero => Level::LTR,
            Levels::PerUnit(v) => usize::try_from(unit).ok().and_then(|i| v.get(i)).copied().unwrap_or(self.base),
        }
    }
}

/// The units a [`BidiScratch`] keeps between paragraphs: a buffer grown past this many entries by a longer paragraph
/// is shrunk back at the end of the call.
pub const SCRATCH_RETAIN: usize = 4_096;

/// The longest text resolved, in units; a longer one is treated as all left to right (the positions are `u32` with
/// the high bit marking virtual entries).
pub const MAX_UNITS: usize = (1 << 31) - 1;

/// Marks a virtual entry (a span's or a run isolate's control) in [`Seq::unit`].
const VIRTUAL: u32 = 1 << 31;

/// The resolution sequence: the text's characters and the virtual controls, struct of arrays.
#[derive(Clone, Debug, Default)]
struct Seq {
    cls: Vec<BidiClass>,
    brk: Vec<u32>,
    /// the first unit of an original character, or `VIRTUAL |` the unit of the next original (the text length at the end)
    unit: Vec<u32>,
}

impl Seq {
    fn clear(&mut self) {
        self.cls.clear();
        self.brk.clear();
        self.unit.clear();
    }

    fn push(&mut self, cls: BidiClass, brk: u32, unit: u32) {
        self.cls.push(cls);
        self.brk.push(brk);
        self.unit.push(unit);
    }

    fn len(&self) -> usize {
        self.cls.len()
    }

    fn shrink(&mut self) {
        shrink(&mut self.cls);
        shrink(&mut self.brk);
        shrink(&mut self.unit);
    }

    /// The index of the original character at `unit` (ordered by unit, virtual entries before the original of the same
    /// unit).
    fn position(&self, unit: u32) -> usize {
        let key = |e: u32| (u64::from(e & !VIRTUAL) << 1) | u64::from(e & VIRTUAL == 0);
        let want = (u64::from(unit) << 1) | 1;
        self.unit.partition_point(|&e| key(e) < want)
    }

    /// [`Seq::position`] of the character that holds `unit` (a line may start inside a surrogate pair or a UTF-8
    /// sequence: that character's units in the line are kept).
    fn line_start(&self, unit: u32) -> usize {
        let at = self.position(unit);
        if self.unit.get(at) == Some(&unit) {
            return at;
        }
        let mut k = at;
        while k > 0 {
            k -= 1;
            match self.unit.get(k) {
                Some(&u) if u & VIRTUAL == 0 => return if u < unit { k } else { at },
                Some(_) => {}
                None => break,
            }
        }
        at
    }
}

fn shrink<T>(v: &mut Vec<T>) {
    if v.capacity() > SCRATCH_RETAIN {
        v.clear();
        v.shrink_to(SCRATCH_RETAIN);
    }
}

/// The work buffers of [`resolve_utf16`], [`resolve_str`] and [`line_levels`], reused across paragraphs (one per layout
/// pass). Holds no result: dropping or sharing it between documents changes nothing.
#[derive(Debug, Default)]
pub struct BidiScratch {
    seq: Seq,
    other: Seq,
    events: Vec<(u32, u32, BidiClass)>,
    levels: Vec<u8>,
    line: Vec<line::Entry>,
    order: Vec<u32>,
    /// the characters of right-to-left languages ([`RunModel::Language`])
    langs: Vec<bool>,
    work: resolve::Work,
}

impl BidiScratch {
    /// Empty buffers.
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    fn shrink(&mut self) {
        self.seq.shrink();
        self.other.shrink();
        shrink(&mut self.events);
        shrink(&mut self.levels);
        shrink(&mut self.line);
        shrink(&mut self.order);
        shrink(&mut self.langs);
        self.work.shrink();
    }
}

/// Resolves a paragraph of UTF-16 text (`runs`, `spans` and the result in UTF-16 units; a pair's two units share the
/// level of its character).
pub fn resolve_utf16(
    text: &[u16],
    base: BaseDirection,
    runs: &[RunSpan],
    spans: &[DirectionSpan],
    rules: &BidiRules,
    scratch: &mut BidiScratch,
    out: &mut BidiParagraph,
) {
    let chars = || Utf16Chars { text, pos: 0 };
    resolve_chars(chars, text.len(), base, runs, spans, rules, scratch, out);
}

/// Resolves a paragraph of UTF-8 text (`runs`, `spans` and the result in bytes; every byte of a character carries its
/// level).
pub fn resolve_str(
    text: &str,
    base: BaseDirection,
    runs: &[RunSpan],
    spans: &[DirectionSpan],
    rules: &BidiRules,
    scratch: &mut BidiScratch,
    out: &mut BidiParagraph,
) {
    let chars = || text.char_indices().map(|(i, c)| (u32::try_from(i).unwrap_or(u32::MAX), u32::from(c)));
    resolve_chars(chars, text.len(), base, runs, spans, rules, scratch, out);
}

/// The characters of UTF-16 text with their first unit (a lone surrogate is a character of its own).
struct Utf16Chars<'a> {
    text: &'a [u16],
    pos: usize,
}

impl Iterator for Utf16Chars<'_> {
    type Item = (u32, u32);

    fn next(&mut self) -> Option<(u32, u32)> {
        let (cp, w) = crate::utf16::decode_at(self.text, self.pos)?;
        let at = u32::try_from(self.pos).unwrap_or(u32::MAX);
        self.pos += w;
        Some((at, cp))
    }
}

/// The class rewrites that do not depend on the paragraph level: the isolate and override controls of the text.
fn control_class(c: BidiClass, rules: &BidiRules) -> BidiClass {
    match c {
        BidiClass::LRI | BidiClass::RLI | BidiClass::FSI | BidiClass::PDI => match rules.isolates {
            IsolateRule::Uax9 => c,
            IsolateRule::AsBn => BidiClass::BN,
            IsolateRule::AsOn => BidiClass::ON,
        },
        BidiClass::LRO | BidiClass::RLO if !rules.overrides => BidiClass::BN,
        _ => c,
    }
}

/// A range of the caller's units clamped to the text, or `None` when empty.
fn clamp(r: &Range<u32>, len: u32) -> Option<(u32, u32)> {
    let end = r.end.min(len);
    (r.start < end).then_some((r.start, end))
}

#[allow(clippy::too_many_arguments)]
fn resolve_chars<I: Iterator<Item = (u32, u32)>>(
    chars: impl Fn() -> I,
    len: usize,
    base: BaseDirection,
    runs: &[RunSpan],
    spans: &[DirectionSpan],
    rules: &BidiRules,
    scratch: &mut BidiScratch,
    out: &mut BidiParagraph,
) {
    out.rules = *rules;
    out.classes.clear();
    out.seq.clear();
    out.seq_levels.clear();
    out.controls.clear();
    out.islands.clear();
    let Ok(len32) = u32::try_from(len) else {
        return all_zero(out, 0);
    };
    if len > MAX_UNITS {
        return all_zero(out, 0);
    }
    let has_spans = spans.iter().any(|s| clamp(&s.range, len32).is_some());
    let rtl_runs = rules.runs != RunModel::Plain && runs.iter().any(|r| r.rtl && clamp(&r.range, len32).is_some());

    // the fast path: one scan, nothing allocated
    let mut first_strong = None;
    let mut trigger = has_spans;
    if !trigger {
        for (_, cp) in chars() {
            match control_class(text_class(cp), rules) {
                BidiClass::R | BidiClass::AL | BidiClass::AN => trigger = true,
                c if c.is_explicit() => trigger = true,
                BidiClass::NSM if rules.nsm == NsmRule::AsR => trigger = true,
                BidiClass::L if first_strong.is_none() => first_strong = Some(Dir::Ltr),
                _ => {}
            }
            if trigger {
                break;
            }
        }
    }
    if !trigger {
        let para = match base {
            BaseDirection::Ltr => Dir::Ltr,
            BaseDirection::Rtl => Dir::Rtl,
            BaseDirection::FirstStrong { default } => first_strong.unwrap_or(default),
        };
        // a run isolate in an LTR paragraph raises its text, a run's language its neutrals
        if para == Dir::Ltr && !rtl_runs {
            return all_zero(out, len32);
        }
    }

    // the characters, with the control rewrites
    let seq = &mut scratch.seq;
    seq.clear();
    for (unit, cp) in chars() {
        let c = control_class(text_class(cp), rules);
        let brk = if c == BidiClass::ON { bracket_key(cp) } else { 0 };
        seq.push(c, brk, unit);
    }
    let para = match base {
        BaseDirection::Ltr => 0,
        BaseDirection::Rtl => 1,
        BaseDirection::FirstStrong { default } => match resolve::first_strong(&seq.cls, 0, seq.len()) {
            Some(d) => u8::from(d == Dir::Rtl),
            None => u8::from(default == Dir::Rtl),
        },
    };
    rewrite_classes(seq, para, rules);
    // a unit outside the `rtl` runs is left to right: in a right-to-left paragraph it differs
    let isolate_runs = rules.runs == RunModel::Isolate && (rtl_runs || para & 1 == 1);
    if has_spans || isolate_runs {
        insert_virtual(scratch, len32, runs, spans, para, isolate_runs);
    }
    let seq = &scratch.seq;
    scratch.langs.clear();
    if rules.runs == RunModel::Language {
        scratch.langs.resize(seq.len(), false);
        for run in runs.iter().filter(|r| r.rtl) {
            let Some((start, end)) = clamp(&run.range, len32) else { continue };
            let (from, to) = (seq.position(start), seq.position(end));
            if let Some(slots) = scratch.langs.get_mut(from..to) {
                slots.fill(true);
            }
        }
    }
    resolve::resolve(&seq.cls, &seq.brk, &scratch.langs, para, rules, &mut scratch.work, &mut scratch.levels);
    let unit_of = |&i: &u32| usize::try_from(i).ok().and_then(|i| seq.unit.get(i)).copied();
    out.islands.extend(scratch.work.islands.iter().filter_map(unit_of));
    out.islands.sort_unstable();

    // per unit
    let mut levels = match std::mem::take(&mut out.levels) {
        Levels::PerUnit(v) => v,
        Levels::AllZero => Vec::new(),
    };
    levels.clear();
    levels.resize(len, Level(para));
    out.classes.resize(len, BidiClass::L);
    let mut next = len;
    for k in (0..seq.len()).rev() {
        let (Some(&u), Some(&c), Some(&lv)) = (seq.unit.get(k), seq.cls.get(k), scratch.levels.get(k)) else { continue };
        if u & VIRTUAL != 0 {
            continue;
        }
        let Ok(start) = usize::try_from(u) else { continue };
        if let (Some(ls), Some(cs)) = (levels.get_mut(start..next), out.classes.get_mut(start..next)) {
            ls.fill(Level(lv));
            cs.fill(c);
        }
        next = start;
    }
    out.base = Level(para);
    out.len = len32;
    out.levels = Levels::PerUnit(levels);
    if rules.scope == ResolveScope::Line || has_spans || isolate_runs {
        out.seq.cls.extend_from_slice(&seq.cls);
        out.seq.brk.extend_from_slice(&seq.brk);
        out.seq.unit.extend_from_slice(&seq.unit);
        out.seq_levels.extend_from_slice(&scratch.levels);
        out.controls.extend(seq.cls.iter().enumerate().filter(|(_, c)| c.is_explicit()).filter_map(|(i, _)| u32::try_from(i).ok()));
    }
    scratch.shrink();
}

fn all_zero(out: &mut BidiParagraph, len: u32) {
    out.base = Level::LTR;
    out.len = len;
    out.levels = Levels::AllZero;
}

/// The rewrites that need the paragraph level: NSM as R and PowerPoint's preceding-strong neutrals (over the text's own
/// characters, before any virtual control).
fn rewrite_classes(seq: &mut Seq, para: u8, rules: &BidiRules) {
    if rules.nsm == NsmRule::AsR {
        for c in &mut seq.cls {
            if *c == BidiClass::NSM {
                *c = BidiClass::R;
            }
        }
    }
    if rules.neutrals == NeutralRule::PrecedingStrong {
        let number = |c: Option<&BidiClass>| matches!(c, Some(BidiClass::EN | BidiClass::AN));
        let mut prev = if para & 1 == 1 { BidiClass::R } else { BidiClass::L };
        for i in 0..seq.cls.len() {
            let Some(&c) = seq.cls.get(i) else { break };
            let swap = match c {
                BidiClass::L => {
                    prev = BidiClass::L;
                    false
                }
                BidiClass::R | BidiClass::AL => {
                    prev = BidiClass::R;
                    false
                }
                BidiClass::WS | BidiClass::ON => true,
                // the neighbours' classes: the rewrite never makes or unmakes an EN/AN
                BidiClass::CS | BidiClass::ES | BidiClass::ET => {
                    !number(i.checked_sub(1).and_then(|p| seq.cls.get(p))) && !number(seq.cls.get(i + 1))
                }
                _ => false,
            };
            if swap && let (Some(slot), Some(b)) = (seq.cls.get_mut(i), seq.brk.get_mut(i)) {
                *slot = prev;
                *b = 0;
            }
        }
    }
}

/// Builds the sequence with the virtual controls: each span's opening control before its first character and its
/// closing one after its last (in the spans' order), then, with [`RunModel::Isolate`], an isolate around each maximal
/// group of characters whose run direction differs from the paragraph's (the span controls pass through it).
fn insert_virtual(scratch: &mut BidiScratch, len: u32, runs: &[RunSpan], spans: &[DirectionSpan], para: u8, isolate_runs: bool) {
    let BidiScratch { seq, other, events, .. } = scratch;
    // the span opens keyed by their first unit, the closes by their last, both in the spans' order; then the rtl-run
    // edges (unit, 0 start / 1 end)
    events.clear();
    for (k, s) in spans.iter().enumerate() {
        let Some((start, _)) = clamp(&s.range, len) else { continue };
        let open = match s.kind {
            SpanKind::Embed(Dir::Ltr) => BidiClass::LRE,
            SpanKind::Embed(Dir::Rtl) => BidiClass::RLE,
            SpanKind::Override(Dir::Ltr) => BidiClass::LRO,
            SpanKind::Override(Dir::Rtl) => BidiClass::RLO,
            SpanKind::Isolate(Some(Dir::Ltr)) => BidiClass::LRI,
            SpanKind::Isolate(Some(Dir::Rtl)) => BidiClass::RLI,
            SpanKind::Isolate(None) => BidiClass::FSI,
        };
        events.push((start, u32::try_from(k).unwrap_or(u32::MAX), open));
    }
    let opens = events.len();
    for (k, s) in spans.iter().enumerate() {
        let Some((_, end)) = clamp(&s.range, len) else { continue };
        let close = if matches!(s.kind, SpanKind::Isolate(_)) { BidiClass::PDI } else { BidiClass::PDF };
        events.push((end - 1, u32::try_from(k).unwrap_or(u32::MAX), close));
    }
    let closes = events.len();
    if isolate_runs {
        for r in runs {
            if let (true, Some((start, end))) = (r.rtl, clamp(&r.range, len)) {
                events.push((start, 0, BidiClass::L));
                events.push((end, 1, BidiClass::L));
            }
        }
    }
    let (open_ev, rest) = events.split_at_mut(opens);
    let (close_ev, run_ev) = rest.split_at_mut(closes - opens);
    open_ev.sort_unstable_by_key(|&(u, k, _)| (u, k));
    close_ev.sort_unstable_by_key(|&(u, k, _)| (u, k));
    run_ev.sort_unstable_by_key(|&(u, k, _)| (u, k));
    let para_rtl = para & 1 == 1;
    other.clear();
    let (mut oi, mut ci, mut ri) = (0usize, 0usize, 0usize);
    let mut depth = 0u32;
    let mut cur: Option<bool> = None;
    for i in 0..seq.len() {
        let (Some(&c), Some(&b), Some(&u)) = (seq.cls.get(i), seq.brk.get(i), seq.unit.get(i)) else { break };
        let next = seq.unit.get(i + 1).copied().unwrap_or(len);
        while let Some(&(eu, _, cls)) = open_ev.get(oi)
            && eu < next
        {
            other.push(cls, 0, VIRTUAL | u);
            oi += 1;
        }
        if isolate_runs {
            while let Some(&(eu, k, _)) = run_ev.get(ri)
                && eu <= u
            {
                if k == 0 {
                    depth += 1;
                } else {
                    depth = depth.saturating_sub(1);
                }
                ri += 1;
            }
            let rtl = depth > 0;
            if cur != Some(rtl) {
                if cur.is_some() {
                    other.push(BidiClass::PDI, 0, VIRTUAL | u);
                    cur = None;
                }
                if rtl != para_rtl {
                    other.push(if rtl { BidiClass::RLI } else { BidiClass::LRI }, 0, VIRTUAL | u);
                    cur = Some(rtl);
                }
            }
        }
        other.push(c, b, u);
        while let Some(&(eu, _, cls)) = close_ev.get(ci)
            && eu < next
        {
            other.push(cls, 0, VIRTUAL | next);
            ci += 1;
        }
    }
    if cur.is_some() {
        other.push(BidiClass::PDI, 0, VIRTUAL | len);
    }
    std::mem::swap(seq, other);
}

/// The levels of one line, after L1 (`line` in the caller's units; one level per unit of the line). With
/// [`ResolveScope::Line`] the line is resolved again on its own with the explicit controls still open at its start
/// carried in: the cost is that of the line plus the explicit controls before it.
pub fn line_levels(p: &BidiParagraph, line: Range<u32>, scratch: &mut BidiScratch, out: &mut Vec<Level>) {
    out.clear();
    if let (Levels::AllZero, Some((start, end))) = (&p.levels, clamp(&line, p.len)) {
        out.resize(usize::try_from(end - start).unwrap_or(0), Level::LTR);
        return;
    }
    line_entries(p, line, scratch);
    out.extend(scratch.line.iter().filter(|e| e.unit & VIRTUAL == 0).map(|e| e.level));
    scratch.shrink();
}

/// The visual order of one line (L1 and L2): `out[v]` is the unit (absolute) drawn at visual position `v`, left to
/// right. Unlike [`visual_to_logical`] over [`line_levels`], the isolates the paragraph's runs and spans opened keep
/// their controls in the reordering, as UAX #9 orders a text holding them (Word: each run isolate is ordered as one
/// block).
pub fn line_visual_to_logical(p: &BidiParagraph, line: Range<u32>, scratch: &mut BidiScratch, out: &mut Vec<u32>) {
    out.clear();
    if let (Levels::AllZero, Some((start, end))) = (&p.levels, clamp(&line, p.len)) {
        out.extend(start..end);
        return;
    }
    line_entries(p, line, scratch);
    let BidiScratch { line: entries, order, .. } = scratch;
    line::reorder(entries.len(), |k| entries.get(k).map_or(0, |e| e.level.0), order);
    out.extend(
        order
            .iter()
            .filter_map(|&k| usize::try_from(k).ok().and_then(|k| entries.get(k)))
            .filter(|e| e.unit & VIRTUAL == 0)
            .map(|e| e.unit),
    );
    scratch.shrink();
}

/// The runs of one line in visual order, left to right (L1 and L2 as [`line_visual_to_logical`]): maximal runs of
/// consecutive units of one level that are drawn next to each other.
pub fn line_visual_runs(p: &BidiParagraph, line: Range<u32>, scratch: &mut BidiScratch, out: &mut Vec<VisualRun>) {
    out.clear();
    if let (Levels::AllZero, Some((start, end))) = (&p.levels, clamp(&line, p.len)) {
        out.push(VisualRun { range: start..end, level: Level::LTR });
        return;
    }
    line_entries(p, line, scratch);
    let BidiScratch { line: entries, order, .. } = scratch;
    line::reorder(entries.len(), |k| entries.get(k).map_or(0, |e| e.level.0), order);
    for e in order.iter().filter_map(|&k| usize::try_from(k).ok().and_then(|k| entries.get(k))).filter(|e| e.unit & VIRTUAL == 0) {
        let u = e.unit;
        match out.last_mut() {
            Some(r) if r.level == e.level && !e.level.is_rtl() && r.range.end == u => r.range.end = u + 1,
            Some(r) if r.level == e.level && e.level.is_rtl() && r.range.start == u + 1 => r.range.start = u,
            _ => out.push(VisualRun { range: u..u + 1, level: e.level }),
        }
    }
    scratch.shrink();
}

/// The entries of one line in logical order after L1, in `scratch.line`: every unit of the line, and the virtual controls
/// (`unit` = [`VIRTUAL`]) between them when the paragraph has some.
fn line_entries(p: &BidiParagraph, line: Range<u32>, scratch: &mut BidiScratch) {
    scratch.line.clear();
    let Some((start, end)) = clamp(&line, p.len) else { return };
    let levels = match &p.levels {
        Levels::AllZero => {
            scratch.line.extend((start..end).map(|unit| line::Entry { unit, level: Level::LTR, cls: BidiClass::L }));
            return;
        }
        Levels::PerUnit(v) => v,
    };
    let class = |u: u32| usize::try_from(u).ok().and_then(|u| p.classes.get(u)).copied().unwrap_or(BidiClass::L);
    if p.seq.cls.is_empty() {
        for unit in start..end {
            let level = usize::try_from(unit).ok().and_then(|u| levels.get(u)).copied().unwrap_or(p.base);
            scratch.line.push(line::Entry { unit, level, cls: class(unit) });
        }
    } else {
        let seq = &p.seq;
        let a = if start == 0 { 0 } else { seq.line_start(start) };
        let b = if end >= p.len { seq.len() } else { seq.position(end) };
        let BidiScratch { other: sub, levels: sub_levels, work, line: entries, .. } = scratch;
        // the entries' classes, units and levels: the line re-resolved, or the paragraph's
        let (cls, units, lv, from): (&[BidiClass], &[u32], &[u8], usize) = if p.rules.scope == ResolveScope::Line {
            let prefix = open_controls(p, a, sub);
            if let (Some(c), Some(br), Some(u)) = (seq.cls.get(a..b), seq.brk.get(a..b), seq.unit.get(a..b)) {
                sub.cls.extend_from_slice(c);
                sub.brk.extend_from_slice(br);
                sub.unit.extend_from_slice(u);
            }
            resolve::resolve(&sub.cls, &sub.brk, &[], p.base.0, &p.rules, work, sub_levels);
            (&sub.cls[prefix..], &sub.unit[prefix..], &sub_levels[prefix..], 0)
        } else {
            (&seq.cls[..], &seq.unit[..], &p.seq_levels[..], a)
        };
        // backwards, so that each character knows where it ends
        let mut next = end;
        let to = (from + b.saturating_sub(a)).min(cls.len()).min(units.len()).min(lv.len());
        for k in (from.min(to)..to).rev() {
            let (Some(&u), Some(&c), Some(&l)) = (units.get(k), cls.get(k), lv.get(k)) else { continue };
            if u & VIRTUAL != 0 {
                entries.push(line::Entry { unit: VIRTUAL, level: Level(l), cls: c });
                continue;
            }
            for unit in (u.max(start)..next.max(u.max(start))).rev() {
                entries.push(line::Entry { unit, level: Level(l), cls: class(unit) });
            }
            next = u.min(next);
        }
        entries.reverse();
    }
    line::apply_l1(&mut scratch.line, p.base, p.rules.l1);
}

/// Word's line start: the explicit controls still open before sequence position `a` (an embedding stays open until its
/// PDF, an isolate until its PDI), written into `sub` as the prefix of the line; returns its length.
fn open_controls(p: &BidiParagraph, a: usize, sub: &mut Seq) -> usize {
    sub.clear();
    let mut isolates = 0u32;
    for &k in &p.controls {
        let Ok(k) = usize::try_from(k) else { break };
        if k >= a {
            break;
        }
        let Some(&c) = p.seq.cls.get(k) else { break };
        match c {
            BidiClass::PDF => {
                if sub.cls.last().is_some_and(|t| !t.is_isolate_initiator()) {
                    sub.cls.pop();
                }
            }
            BidiClass::PDI => {
                if isolates > 0 {
                    while let Some(t) = sub.cls.pop() {
                        if t.is_isolate_initiator() {
                            isolates -= 1;
                            break;
                        }
                    }
                }
            }
            _ => {
                if c.is_isolate_initiator() {
                    isolates += 1;
                }
                sub.cls.push(c);
            }
        }
    }
    let prefix = sub.cls.len();
    sub.brk.resize(prefix, 0);
    sub.unit.resize(prefix, VIRTUAL);
    prefix
}
