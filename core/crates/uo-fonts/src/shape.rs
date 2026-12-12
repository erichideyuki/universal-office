//! OpenType shaping of one item — one face, one script, one direction, one language, one feature list — with harfrust
//! over the bytes of a [`Face`] (feature `shape`; record `core/docs/modules/uo-fonts-shape.md`). Used for complex
//! scripts and right-to-left text only ([`needs_shaping`]): Latin, Greek, Cyrillic and CJK at even levels keep the Word
//! emulation of `gpos.rs`/`gsub.rs`.
//!
//! App-neutral by design: the result is in FONT UNITS (the shaper never scales, so no `f32` of harfrust's `Scale` is
//! used and an x87 build cannot diverge), glyphs in visual order, clusters as UTF-16 offsets into the request's text;
//! each app applies its own width model. The shaper maps characters and reads advances through the face itself
//! ([`Face::glyph_id`], [`Face::advance_width`]), so the cmap rules (best subtable, the U+F000 symbol fallback) and the
//! hmtx rule are the engine's, the same as the unshaped path and the PDF `/W` widths.
//!
//! Features: only what the caller lists. harfrust switches some features on by default (the horizontal set of
//! HarfBuzz, [`DISCRETIONARY_DEFAULTS`]); those are turned off unless the request lists them, so every app passes its
//! measured list. The features a script's shaper needs (`ccmp`, `locl`, `rlig`, `mark`, `mkmk`, the joining forms, the
//! Indic and USE features) stay on: they are the shaping itself.
//!
//! Memory: per face, the harfrust font (sharing the face's bytes, never copying them) and up to [`PLAN_CACHE_CAP`]
//! shape plans, created on first use and counted by [`Face::heap_bytes`]; per layout pass, a [`ShapeScratch`]; per call,
//! nothing kept. Limits: [`FontLimits`] `max_shape_*` (checked before shaping, and on the output), on top of harfrust's
//! own per-call bounds.

use std::ops::Range;
use std::sync::{Arc, Mutex, PoisonError};

use harfrust::{BufferFlags, Direction, Feature, FontFuncs, GlyphId, Language, ShapeOptions, ShapePlan, ShapePlanKey, ShaperFont};

pub use harfrust::{ClusterLevel, Script};

use crate::error::LimitKind;
use crate::face::Face;
use crate::limits::FontLimits;
use crate::read::Tag;
use crate::sfnt::TableDir;

/// The bidi embedding level of a UTF-16 unit (UAX #9; odd = right to left).
pub type Level = u8;

/// The direction of one shaped item.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Dir {
    Ltr,
    Rtl,
}

impl Dir {
    /// The direction of a bidi level: odd levels are right to left.
    pub const fn of_level(level: Level) -> Dir {
        if level & 1 == 1 { Dir::Rtl } else { Dir::Ltr }
    }

    fn to_harfrust(self) -> Direction {
        match self {
            Dir::Ltr => Direction::LeftToRight,
            Dir::Rtl => Direction::RightToLeft,
        }
    }
}

/// One OpenType feature setting of a request: `value` 0 turns the feature off, 1 on, more picks an alternate.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct FeatureSetting {
    pub tag: Tag,
    pub value: u32,
    /// The UTF-16 units of the request's text it applies to (end exclusive); `None` for the whole item.
    pub range: Option<Range<u32>>,
}

impl FeatureSetting {
    /// A feature on (value 1) for the whole item.
    pub const fn on(tag: Tag) -> FeatureSetting {
        FeatureSetting { tag, value: 1, range: None }
    }

    /// A feature off (value 0) for the whole item.
    pub const fn off(tag: Tag) -> FeatureSetting {
        FeatureSetting { tag, value: 0, range: None }
    }
}

/// The features harfrust (HarfBuzz) applies by default that are a choice of the app, not of the script: switched off
/// unless a request lists them for the whole item (a setting with a range turns the feature on in that range only).
/// Listing all of them gives HarfBuzz's default horizontal shaping.
pub const DISCRETIONARY_DEFAULTS: [Tag; 8] =
    [Tag(*b"calt"), Tag(*b"clig"), Tag(*b"curs"), Tag(*b"dist"), Tag(*b"kern"), Tag(*b"liga"), Tag(*b"rclt"), Tag(*b"rand")];

/// What to shape: one item of a paragraph.
#[derive(Debug, Clone)]
pub struct ShapeRequest<'a> {
    /// The whole paragraph (UTF-16): the text outside `range` is the pre/post context, so joining continues across
    /// item boundaries.
    pub text: &'a [u16],
    /// The item, in UTF-16 units of `text`.
    pub range: Range<u32>,
    pub script: Script,
    pub direction: Dir,
    /// BCP 47 (Word: `w:lang/@w:bidi` for complex-script runs, `@w:val` otherwise); `None` or empty for the script's
    /// default language system.
    pub language: Option<&'a str>,
    /// The explicit feature list of the app's measured policy (see [`DISCRETIONARY_DEFAULTS`]).
    pub features: &'a [FeatureSetting],
    pub cluster_level: ClusterLevel,
}

/// Flags of a shaped glyph.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default)]
pub struct ShapeFlags(u8);

impl ShapeFlags {
    /// Breaking the text at the start of this glyph's cluster needs both sides shaped again.
    pub const UNSAFE_TO_BREAK: ShapeFlags = ShapeFlags(1);
    /// A U+0640 TATWEEL can be inserted before this cluster without changing the shaping around it.
    pub const SAFE_TO_INSERT_TATWEEL: ShapeFlags = ShapeFlags(2);

    pub const fn bits(self) -> u8 {
        self.0
    }

    pub const fn contains(self, other: ShapeFlags) -> bool {
        self.0 & other.0 == other.0
    }
}

/// One glyph of a shaped item, in font units.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct ShapedGlyph {
    /// The glyph id; always below the face's glyph count (an id past it from a substitution becomes 0, `.notdef`).
    pub gid: u32,
    /// The UTF-16 offset in the request's `text` of the first unit of the glyph's cluster.
    pub cluster: u32,
    /// The advance, GPOS adjustments included.
    pub x_advance: i32,
    pub x_offset: i32,
    /// Up (font units, y up).
    pub y_offset: i32,
    pub flags: ShapeFlags,
}

/// Why an item was not shaped; the caller falls back to the per-code-point path.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShapeError {
    /// The shaper cannot read this font (read-fonts rejects bytes `Face::parse` accepted).
    Unsupported,
    /// `range` is empty-inverted or past the end of `text`.
    InvalidRange,
    /// A limit of [`FontLimits`] (`max_shape_*`) or harfrust's own per-call bound was reached.
    Limit(LimitKind),
}

impl std::fmt::Display for ShapeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ShapeError::Unsupported => write!(f, "the shaper cannot read this font"),
            ShapeError::InvalidRange => write!(f, "the item range is outside the text"),
            ShapeError::Limit(kind) => write!(f, "shaping limit exceeded ({kind:?})"),
        }
    }
}

impl std::error::Error for ShapeError {}

/// One item of a paragraph for the shaper: a run of one script at one bidi level.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ShapeItem {
    pub range: Range<u32>,
    pub script: Script,
    pub level: Level,
}

/// The reusable state of a layout pass: harfrust's buffer and the merged feature list. A buffer that grew past
/// [`SCRATCH_KEEP_GLYPHS`] (or a call that hit a limit) is dropped after the call and recreated empty, so one long or
/// hostile item does not keep its peak for the rest of the pass.
pub struct ShapeScratch {
    buffer: Option<harfrust::Buffer>,
    features: Vec<Feature>,
}

/// Glyphs a [`ShapeScratch`] keeps room for between calls (about 40 bytes each in harfrust's buffer).
pub const SCRATCH_KEEP_GLYPHS: usize = 1024;

impl ShapeScratch {
    pub fn new() -> ShapeScratch {
        ShapeScratch { buffer: None, features: Vec::new() }
    }
}

impl Default for ShapeScratch {
    fn default() -> Self {
        ShapeScratch::new()
    }
}

impl std::fmt::Debug for ShapeScratch {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ShapeScratch").field("buffer", &self.buffer.is_some()).finish_non_exhaustive()
    }
}

/// Shape plans kept per face (least recently used dropped first).
pub const PLAN_CACHE_CAP: usize = 8;

/// The tables whose size drives what harfrust keeps per face (its lookup accelerators); the estimate of
/// [`Face::heap_bytes`] is their total × [`SHAPER_HEAP_FACTOR_PERCENT`] / 100.
const SHAPER_TABLES: [Tag; 6] = [Tag(*b"GSUB"), Tag(*b"GPOS"), Tag(*b"GDEF"), Tag(*b"morx"), Tag(*b"kerx"), Tag(*b"kern")];

/// Measured on the OFL Noto fonts of `core/tests/fixtures/fonts-shape` (`tests/shape_memory.rs`, M3, release build):
/// what a face keeps after shaping, less one plan, is about 1.7 × the shaping tables' bytes plus a few KB (Hebrew 8.8 KB
/// for 4.2 KB of tables, Thai 15.5 KB for 3.8 KB, Arabic 29 KB for 14.6 KB, Devanagari 131 KB for 77.7 KB). The
/// estimate is `SHAPER_HEAP_BASE + tables × SHAPER_HEAP_FACTOR_PERCENT / 100 + plans × SHAPER_HEAP_PER_PLAN`, checked
/// to stay between 1 and 2 times the measured bytes.
pub const SHAPER_HEAP_FACTOR_PERCENT: usize = 170;
/// The fixed part of the per-face estimate (the harfrust font, its table directory and caches).
pub const SHAPER_HEAP_BASE: usize = 8 * 1024;
/// The estimate per cached plan (measured 1.0–3.6 KB).
pub const SHAPER_HEAP_PER_PLAN: usize = 4 * 1024;

/// The harfrust data of one face, created on its first shape (`Face` keeps it in a `OnceLock`).
pub(crate) struct ShaperData {
    font: harfrust::Font,
    plans: Mutex<Vec<Arc<ShapePlan>>>,
    tables_bytes: usize,
}

impl ShaperData {
    /// `None` when read-fonts rejects the bytes.
    pub(crate) fn new(bytes: &Arc<[u8]>, dir: &TableDir) -> Option<ShaperData> {
        // the face's buffer is shared: one small Arc around the Arc, never a copy of the bytes
        let shared: Arc<dyn AsRef<[u8]> + Send + Sync> = Arc::new(Arc::clone(bytes));
        let font = harfrust::Font::new(harfrust::font::Blob::from(shared), 0)?;
        let tables_bytes = SHAPER_TABLES.iter().filter_map(|t| dir.last(*t)).map(|r| r.length as usize).fold(0usize, usize::saturating_add);
        Some(ShaperData { font, plans: Mutex::new(Vec::new()), tables_bytes })
    }

    pub(crate) fn heap_bytes(&self) -> usize {
        let plans = self.plans.lock().unwrap_or_else(PoisonError::into_inner).len();
        SHAPER_HEAP_BASE
            .saturating_add(self.tables_bytes.saturating_mul(SHAPER_HEAP_FACTOR_PERCENT) / 100)
            .saturating_add(plans.saturating_mul(SHAPER_HEAP_PER_PLAN))
    }

    /// Plans held (for the cache tests).
    pub(crate) fn plan_count(&self) -> usize {
        self.plans.lock().unwrap_or_else(PoisonError::into_inner).len()
    }

    fn plan(&self, script: Script, direction: Direction, language: Option<&Language>, features: &[Feature]) -> Arc<ShapePlan> {
        let key = ShapePlanKey::new(&self.font, Some(script), direction).language(language).features(features);
        {
            let mut plans = self.plans.lock().unwrap_or_else(PoisonError::into_inner);
            if let Some(i) = plans.iter().position(|p| key.matches(p)) {
                let hit = plans.remove(i);
                plans.insert(0, Arc::clone(&hit));
                return hit;
            }
        }
        // built outside the lock: two threads may build the same plan, the second insert is then a duplicate that
        // ages out like any other entry
        let plan = Arc::new(ShapePlan::new(&self.font, direction, Some(script), language, features));
        let mut plans = self.plans.lock().unwrap_or_else(PoisonError::into_inner);
        plans.truncate(PLAN_CACHE_CAP - 1);
        plans.insert(0, Arc::clone(&plan));
        plan
    }
}

/// The engine's cmap and hmtx rules for the shaper.
struct EngineFuncs<'a> {
    face: &'a Face,
    num_glyphs: u32,
}

impl FontFuncs for EngineFuncs<'_> {
    fn nominal_glyph(&self, _font: &ShaperFont, c: u32) -> Option<GlyphId> {
        let g = self.face.glyph_id(c);
        (g != 0 && g < self.num_glyphs).then(|| GlyphId::new(g))
    }

    fn glyph_h_advance(&self, _font: &ShaperFont, glyph: GlyphId) -> i32 {
        i32::from(self.face.advance_width(glyph.to_u32()))
    }
}

/// Complex = shaped: every script but Latin, Greek, Cyrillic, Armenian, Georgian, Han, Hiragana, Katakana, Bopomofo,
/// Hangul (precomposed syllables; conjoining jamo need a code-point check by the caller) and Common/Inherited/Unknown
/// (which [`itemize`] resolves to a neighbour's script where there is one). Every odd level is shaped too, so mirroring
/// comes from the shaper.
pub fn needs_shaping(script: Script, level: Level) -> bool {
    if level & 1 == 1 {
        return true;
    }
    !matches!(
        script,
        Script::LATIN
            | Script::GREEK
            | Script::CYRILLIC
            | Script::ARMENIAN
            | Script::GEORGIAN
            | Script::HAN
            | Script::HIRAGANA
            | Script::KATAKANA
            | Script::BOPOMOFO
            | Script::HANGUL
            | Script::COMMON
            | Script::INHERITED
            | Script::UNKNOWN
    )
}

/// The code point at UTF-16 offset `i` and its length in units (a lone surrogate is U+FFFD of one unit).
fn cp_at(text: &[u16], i: usize) -> (u32, usize) {
    let Some(&u) = text.get(i) else { return (0xFFFD, 1) };
    if (0xD800..0xDC00).contains(&u)
        && let Some(&lo) = text.get(i + 1)
        && (0xDC00..0xE000).contains(&lo)
    {
        return (0x10000 + ((u32::from(u) - 0xD800) << 10) + (u32::from(lo) - 0xDC00), 2);
    }
    if (0xD800..0xE000).contains(&u) {
        return (0xFFFD, 1);
    }
    (u32::from(u), 1)
}

/// The code point ending just before UTF-16 offset `end` and its start.
fn cp_before(text: &[u16], end: usize) -> (u32, usize) {
    if end >= 2
        && let (Some(&hi), Some(&lo)) = (text.get(end - 2), text.get(end - 1))
        && (0xD800..0xDC00).contains(&hi)
        && (0xDC00..0xE000).contains(&lo)
    {
        return (cp_at(text, end - 2).0, end - 2);
    }
    let start = end.saturating_sub(1);
    (cp_at(text, start).0, start)
}

const fn is_resolvable(s: Script) -> bool {
    matches!(s, Script::COMMON | Script::INHERITED | Script::UNKNOWN)
}

/// Splits a paragraph into shaping items: runs of one script at one bidi level (`levels` has one entry per UTF-16
/// unit of `text`; a missing entry is level 0). Common, Inherited and Unknown code points take the script of the run
/// they are in (a leading one takes the next script), so a mark stays with its base and the spaces and punctuation
/// between words of one script stay in its item. Items longer than `max_units` (see `FontLimits::max_shape_units`) are
/// split at the last space before the limit, else at the last point that does not detach a mark, a joiner, a
/// variation selector or a virama sequence, else at the limit (never inside a surrogate pair). `out` is appended to.
pub fn itemize(text: &[u16], levels: &[Level], max_units: u32, out: &mut Vec<ShapeItem>) {
    let first = out.len();
    let level_at = |i: usize| levels.get(i).copied().unwrap_or(0);
    let mut i = 0usize;
    let mut start = 0usize;
    let mut run_script = Script::COMMON;
    let mut run_level = level_at(0);
    while i < text.len() {
        let (cp, n) = cp_at(text, i);
        let script = harfrust::unicode::script(cp);
        let level = level_at(i);
        if i > start && (level != run_level || (!is_resolvable(script) && !is_resolvable(run_script) && script != run_script)) {
            out.push(ShapeItem { range: to_u32(start)..to_u32(i), script: run_script, level: run_level });
            start = i;
            run_script = Script::COMMON;
            run_level = level;
        }
        if is_resolvable(run_script) && !is_resolvable(script) {
            run_script = script;
        }
        i += n;
    }
    if start < text.len() {
        out.push(ShapeItem { range: to_u32(start)..to_u32(text.len()), script: run_script, level: run_level });
    }
    let max = usize::try_from(max_units.max(2)).unwrap_or(usize::MAX);
    if out[first..].iter().all(|it| (it.range.end - it.range.start) as usize <= max) {
        return;
    }
    let items: Vec<ShapeItem> = out.drain(first..).collect();
    for it in items {
        let mut s = it.range.start as usize;
        let end = it.range.end as usize;
        while end - s > max {
            let cut = split_point(text, s, s + max);
            out.push(ShapeItem { range: to_u32(s)..to_u32(cut), script: it.script, level: it.level });
            s = cut;
        }
        out.push(ShapeItem { range: to_u32(s)..to_u32(end), script: it.script, level: it.level });
    }
}

fn to_u32(i: usize) -> u32 {
    u32::try_from(i).unwrap_or(u32::MAX)
}

fn is_space(cp: u32) -> bool {
    matches!(cp, 0x20 | 0xA0 | 0x1680 | 0x2000..=0x200A | 0x202F | 0x205F | 0x3000)
}

/// Joiners, variation selectors and combining marks continue the cluster before them; a virama (combining class 9)
/// joins the next consonant to it.
fn continues_cluster(cp: u32) -> bool {
    matches!(cp, 0x200C | 0x200D | 0x034F | 0xFE00..=0xFE0F | 0xE0100..=0xE01EF | 0x180B..=0x180F)
        || harfrust::unicode::combining_class(cp) != 0
        || harfrust::unicode::script(cp) == Script::INHERITED
}

/// A cut in `(s, limit]` (s < limit ≤ text.len()), never inside a surrogate pair.
fn split_point(text: &[u16], s: usize, limit: usize) -> usize {
    let safe = |p: usize| p > s && p < text.len() && !(0xDC00..0xE000).contains(&text[p]);
    // after the last space
    let mut p = limit;
    while p > s {
        let (cp, at) = cp_before(text, p);
        if is_space(cp) && safe(p) {
            return p;
        }
        p = at;
    }
    // before a code point that starts a cluster
    let mut p = limit;
    while p > s {
        if safe(p) {
            let (next, _) = cp_at(text, p);
            let (prev, _) = cp_before(text, p);
            if !continues_cluster(next) && !matches!(prev, 0x200C | 0x200D) && harfrust::unicode::combining_class(prev) != 9 {
                return p;
            }
        }
        p = cp_before(text, p).1;
    }
    if safe(limit) { limit } else { limit - 1 }
}

/// The pre-context (up to 5 code points before `start`, nearest first) and the post-context (up to 5 from `end`).
fn context(text: &[u16], start: usize, end: usize) -> ([u32; 5], usize, [u32; 5], usize) {
    let (mut pre, mut np) = ([0u32; 5], 0usize);
    let mut p = start;
    while p > 0 && np < 5 {
        let (cp, at) = cp_before(text, p);
        pre[np] = cp;
        np += 1;
        p = at;
    }
    let (mut post, mut nq) = ([0u32; 5], 0usize);
    let mut q = end;
    while q < text.len() && nq < 5 {
        let (cp, n) = cp_at(text, q);
        post[nq] = cp;
        nq += 1;
        q += n;
    }
    (pre, np, post, nq)
}

impl Face {
    /// Shapes one item and APPENDS its glyphs to `out` (visual order: an RTL item comes out right to left, clusters
    /// decreasing). On an error `out` is left as it was and the caller falls back to the per-code-point path.
    pub fn shape(&self, req: &ShapeRequest<'_>, scratch: &mut ShapeScratch, out: &mut Vec<ShapedGlyph>) -> Result<(), ShapeError> {
        let limits: &FontLimits = self.limits();
        let (start, end) = (req.range.start as usize, req.range.end as usize);
        if start > end || end > req.text.len() {
            return Err(ShapeError::InvalidRange);
        }
        let units = end - start;
        if units > limits.max_shape_units as usize {
            return Err(ShapeError::Limit(LimitKind::ShapeUnits));
        }
        if req.features.len() > limits.max_shape_features as usize {
            return Err(ShapeError::Limit(LimitKind::ShapeFeatures));
        }
        let language = match req.language {
            Some(l) if l.len() > limits.max_shape_language as usize => return Err(ShapeError::Limit(LimitKind::ShapeLanguage)),
            Some(l) => Language::new(l),
            None => None,
        };
        if units == 0 {
            return Ok(());
        }
        let data = self.shaper_data().ok_or(ShapeError::Unsupported)?;
        let direction = req.direction.to_harfrust();

        // the explicit list: harfrust's discretionary defaults off unless listed for the whole item (a setting with a
        // range turns its feature on there only: the global default under it is switched off first), then the caller's
        let features = &mut scratch.features;
        features.clear();
        for tag in DISCRETIONARY_DEFAULTS {
            if !req.features.iter().any(|f| f.tag == tag && f.range.is_none()) {
                features.push(Feature {
                    tag: harfrust::Tag::new(&tag.0),
                    value: 0,
                    start: Feature::GLOBAL_START,
                    end: Feature::GLOBAL_END,
                });
            }
        }
        for f in req.features {
            let (s, e) = f.range.as_ref().map_or((Feature::GLOBAL_START, Feature::GLOBAL_END), |r| (r.start, r.end));
            features.push(Feature { tag: harfrust::Tag::new(&f.tag.0), value: f.value, start: s, end: e });
        }
        let plan = data.plan(req.script, direction, language.as_ref(), features);

        let num_glyphs = u32::from(self.num_glyphs());
        let funcs = EngineFuncs { face: self, num_glyphs };
        let font = ShaperFont::new(&data.font).with_font_funcs(Some(&funcs));
        let mut buffer = scratch.buffer.take().unwrap_or_default();
        buffer.clear();
        let mut flags = BufferFlags::PRODUCE_SAFE_TO_INSERT_TATWEEL;
        if start == 0 {
            flags |= BufferFlags::BEGINNING_OF_TEXT;
        }
        if end == req.text.len() {
            flags |= BufferFlags::END_OF_TEXT;
        }
        buffer.set_flags(flags);
        buffer.set_cluster_level(req.cluster_level);
        buffer.set_direction(direction);
        buffer.set_script(Some(req.script));
        buffer.set_language(language);
        let (pre, np, post, nq) = context(req.text, start, end);
        buffer.set_pre_context_codepoints(&pre[..np]);
        buffer.set_post_context_codepoints(&post[..nq]);
        buffer.push_utf16(&req.text[start..end], req.range.start);

        let result = harfrust::shape(&font, &mut buffer, ShapeOptions::new().plan(Some(&plan)).features(features));
        let cap = units.saturating_mul(limits.max_shape_glyphs as usize);
        let outcome = match result {
            Err(_) => Err(ShapeError::Unsupported),
            Ok(()) if !buffer.allocation_successful() => Err(ShapeError::Limit(LimitKind::ShapeWork)),
            Ok(()) if buffer.len() > cap => Err(ShapeError::Limit(LimitKind::ShapeGlyphs)),
            Ok(()) => {
                out.reserve(buffer.len());
                for (info, pos) in buffer.glyph_infos().iter().zip(buffer.glyph_positions()) {
                    let mut flags = 0u8;
                    if info.unsafe_to_break() {
                        flags |= ShapeFlags::UNSAFE_TO_BREAK.0;
                    }
                    if info.safe_to_insert_tatweel() {
                        flags |= ShapeFlags::SAFE_TO_INSERT_TATWEEL.0;
                    }
                    out.push(ShapedGlyph {
                        gid: if info.glyph_id < num_glyphs { info.glyph_id } else { 0 },
                        cluster: info.cluster,
                        x_advance: pos.x_advance,
                        x_offset: pos.x_offset,
                        y_offset: pos.y_offset,
                        flags: ShapeFlags(flags),
                    });
                }
                Ok(())
            }
        };
        // keep the buffer for the next call unless it grew past the threshold or the call hit a bound
        if outcome.is_ok() && buffer.len() <= SCRATCH_KEEP_GLYPHS {
            buffer.clear();
            scratch.buffer = Some(buffer);
        }
        outcome
    }

    /// Shape plans this face holds (at most [`PLAN_CACHE_CAP`]); 0 before the first shape.
    pub fn shape_plan_count(&self) -> usize {
        self.shaper_data_if_ready().map_or(0, ShaperData::plan_count)
    }
}
