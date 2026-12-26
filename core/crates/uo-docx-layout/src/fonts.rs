//! Faces of a layout call (LA6; TS `fonts.ts`, frontier F1): the provider answers and their
//! identity, the per-call `FaceResolver` cache (K4, LQ19), the per-layout face table, the
//! DirectWrite metrics (`faceMetrics`), the measured superscript/subscript tables, the Word
//! substitution chain (`FaceResolver`), the embedded-font provider (`withEmbeddedFonts`) and the
//! `SfntFont` kerning scale (`kernTwips`/`kernGlyphsTwips`, sfnt.ts:183–199, K7).
//!
//! The provider is a **named policy of the uo-fonts registry** (frontier P, LQ8): `viewer`,
//! `server-substitute`, `oracle` (tests), `editor` (milestone 2), plus the P2 transcript replay of
//! the parity tests. Each reproduces its TS cache keying, because the identity of the answer is
//! observable: kerning, ligatures and run merging apply only across the **same** face object
//! (K2a). This crate sees them through the registry's [`FontProvider`]; a new [`AnswerId`] gets
//! the next [`FaceId`] (first-use order) and a [`FaceRes`] in the layout's resources.
//!
//! Identity sites (LA3): `metricsCache` (`WeakMap<LayoutFont>`, fonts.ts:55) → the metrics stored
//! on the face entry, computed once when the answer enters the table; `FaceResolver.cache`
//! (`Map<string, FontFace>`, new per pass) → [`FaceResolverCache`], per layout call (K4); the
//! `withEmbeddedFonts` cache (`Map<string, FontFace | null>`) → [`EmbeddedFontProvider`]'s
//! answer cache, keyed exactly as the TS.

use std::sync::{Arc, Mutex, PoisonError};

use rustc_hash::FxHashMap;

use crate::error::{LResult, LayoutError, LimitKind};
use crate::math::MathFontInfo;
use crate::model::{EmbeddedFont, FontInfo, JsRecord};
use uo_render::{FaceId, FaceRes, Resources};

/// The provider answers come from the uo-fonts registry (frontier P, LQ8): a `FontAnswer` with
/// its [`AnswerId`] (equal ids = the same TS `FontFace` object), the parsed face pinned while the
/// answer lives, and the PDF's advance table (PQ1).
pub use uo_fonts::registry::{AnswerId, FontAnswer, FontProvider};

/// The document's font table (`fmt.fontTable`, `Record<string, FontTableInfo>`), read with own
/// keys only (the TS `own()` helper).
pub type FontTable = JsRecord<FontInfo>;

/// `FaceMetrics` (fonts.ts:41), computed once per face (`faceMetrics`, the DirectWrite rules).
/// Fractions of the em.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct FaceMetrics {
    pub ascent: f64,
    pub descent: f64,
    pub line_height: f64,
    /// positive = below the baseline
    pub underline_pos: f64,
    pub underline_thick: f64,
    /// the ascent without the line gap (`ascent` = this + gap)
    pub bare_ascent: f64,
    /// `supOffset`: OS/2 `ySuperscriptYOffset` when the font has a positive one
    pub sup_offset: Option<f64>,
}

/// One face of the layout: the answer (it pins the face while the layout lives), its id in
/// `Resources.faces`, its metrics and the equation font info (`math.ts` `infoCache`, filled on
/// first use).
#[derive(Clone, Debug)]
pub struct FaceEntry {
    pub answer: Arc<FontAnswer>,
    /// the face of the answer, with the numbers of the Microsoft font when it is the metric twin of one that the host does
    /// not have ([`LookupRules::office_numbers`])
    pub font: uo_fonts::Face,
    pub id: FaceId,
    pub metrics: FaceMetrics,
    /// `fontInfo(face)` of `math.ts` (`infoCache`, a `WeakMap` keyed by the font object): `None`
    /// until an equation asks for it
    pub math: Option<Arc<MathFontInfo>>,
}

/// The faces of one `Layout`, in first-use order (`FaceId` = first use of an answer identity).
#[derive(Debug, Default)]
pub struct FaceTable {
    /// indexed by `FaceId::index()` (the faces this table registered; `None` for a resource
    /// face added by something else)
    entries: Vec<Option<FaceEntry>>,
    by_answer: FxHashMap<AnswerId, FaceId>,
}

impl FaceTable {
    #[must_use]
    pub fn new() -> FaceTable {
        FaceTable::default()
    }

    /// The `FaceId` of an answer: the existing one when this identity is already in the table,
    /// else the next id with a new [`FaceRes`] in `res` and its metrics (K2a: identity, never the
    /// bytes). `Err(Limit(Capacity))` past `u32` faces or symbols.
    pub fn intern(&mut self, answer: &Arc<FontAnswer>, res: &mut Resources, office_numbers: bool) -> LResult<FaceId> {
        if let Some(&id) = self.by_answer.get(&answer.id()) {
            return Ok(id);
        }
        let capacity = LayoutError::Limit(LimitKind::Capacity);
        let key = res.symbols.intern_str(&answer.key).ok_or_else(|| capacity.clone())?;
        let family = res.symbols.intern_str(&answer.family).ok_or_else(|| capacity.clone())?;
        let id = res
            .add_face(FaceRes {
                key,
                family,
                bold: answer.bold,
                italic: answer.italic,
                synth_bold: answer.synth_bold,
                synth_italic: answer.synth_italic,
                stand_in: answer.stand_in,
                face: Some(answer.face().clone()),
                bytes: Some(Arc::clone(answer.bytes())),
                advances: answer.advances.clone(),
            })
            .ok_or(capacity)?;
        let ix = id.index();
        if self.entries.len() <= ix {
            self.entries.resize_with(ix + 1, || None);
        }
        let office = (office_numbers && answer.stand_in)
            .then(|| uo_text::case::to_lowercase_str(uo_jsnum::text::trim(&answer.family)))
            .and_then(|f| uo_fonts::catalog::office_faces::office_face(&f, answer.bold, answer.italic));
        let font = office.map_or_else(|| answer.face().clone(), |o| answer.face().standing_in_for(o));
        // (the heights exactly, not in the units of the twin: Caladea has 1000 of an em)
        let metrics = office.map_or_else(|| face_metrics(&font), |o| metrics_of(&o.metrics()));
        let entry = FaceEntry { answer: Arc::clone(answer), font, id, metrics, math: None };
        if let Some(slot) = self.entries.get_mut(ix) {
            *slot = Some(entry);
        }
        self.by_answer.insert(answer.id(), id);
        Ok(id)
    }

    /// The entry of a face this table registered.
    #[must_use]
    pub fn entry(&self, id: FaceId) -> Option<&FaceEntry> {
        self.entries.get(id.index()).and_then(Option::as_ref)
    }

    /// The parsed face (`face.font`).
    #[must_use]
    pub fn face(&self, id: FaceId) -> Option<&uo_fonts::Face> {
        self.entry(id).map(|e| &e.font)
    }

    /// `faceMetrics(face.font)`.
    #[must_use]
    pub fn metrics(&self, id: FaceId) -> Option<FaceMetrics> {
        self.entry(id).map(|e| e.metrics)
    }

    /// `fontInfo(face)` of `math.ts` (43–57): computed on first use, kept on the entry
    /// (`infoCache`). `None` for a face this table does not hold.
    pub fn math_info(&mut self, id: FaceId) -> Option<Arc<MathFontInfo>> {
        let e = self.entries.get_mut(id.index()).and_then(Option::as_mut)?;
        if e.math.is_none() {
            e.math = Some(Arc::new(MathFontInfo::of_face(e.answer.face(), e.answer.bytes())));
        }
        e.math.clone()
    }

    /// The faces in `FaceId` order.
    pub fn entries(&self) -> impl Iterator<Item = &FaceEntry> + '_ {
        self.entries.iter().filter_map(Option::as_ref)
    }

    #[must_use]
    pub fn len(&self) -> usize {
        self.by_answer.len()
    }

    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.by_answer.is_empty()
    }

    /// A copy holding the faces with an id below `faces` (the resource faces of a checkpoint;
    /// the table only grows within a call, LA7). The lazily computed equation info stays.
    #[must_use]
    pub fn prefix(&self, faces: usize) -> FaceTable {
        FaceTable {
            entries: self.entries.iter().take(faces).cloned().collect(),
            by_answer: self.by_answer.iter().filter(|(_, id)| id.index() < faces).map(|(a, id)| (*a, *id)).collect(),
        }
    }

    /// The same faces as `other` (identities and ids; LA7).
    #[must_use]
    pub fn same_as(&self, other: &FaceTable) -> bool {
        self.entries.len() == other.entries.len()
            && self.by_answer.len() == other.by_answer.len()
            && self.entries.iter().zip(&other.entries).all(|(a, b)| match (a, b) {
                (Some(a), Some(b)) => a.id == b.id && a.answer.id() == b.answer.id(),
                (None, None) => true,
                _ => false,
            })
    }
}

/// `FaceResolver.cache` (fonts.ts:225): per **layout call** (K4, LQ19), keyed as the TS
/// (`${fam.toLowerCase()}|${bold?1:0}${italic?1:0}`, the family trimmed), the resolved face after
/// the Word substitution chain. The TS throws when nothing resolves, so a key is never cached
/// without a face.
///
/// `resolved` is an `IndexMap` (insertion order, never observed: only `get`/`insert`) so a
/// checkpoint of the incremental relayout can truncate it to its length at a page start (LA7,
/// D-LA7-4); it was an `FxHashMap`.
#[derive(Debug, Default)]
pub struct FaceResolverCache {
    resolved: indexmap::IndexMap<Box<str>, FaceId, rustc_hash::FxBuildHasher>,
    /// every request the provider answered `None`, first miss first (`Layout::missing_faces`;
    /// added by F8)
    misses: indexmap::IndexSet<crate::output::FaceRequest>,
    /// every provider request and the identity of its answer, in order (`Some` only while an
    /// incremental relayout records: the next relayout asks them again to know the provider
    /// still answers the same faces, LA7)
    pub log: Option<Vec<ProviderAsk>>,
    /// every key asked (cached or not) and its face, first ask first (`Some` only while the
    /// paragraph memo records one paragraph: a hit needs the same keys cached with the same
    /// faces, LA7 level 1)
    pub tap: Option<indexmap::IndexMap<Box<str>, FaceId, rustc_hash::FxBuildHasher>>,
    /// WordCraft study (fields): Word's name rules of the call (the default: the frozen TS's)
    pub rules: LookupRules,
}

/// WordCraft study (fields; record `uo-docx-layout.md` "WordCraft study — fields"): which of Word's font name rules the
/// substitution chain follows (each on when its `LayoutOptions::ts_*` switch is off). The default (all off) is the frozen
/// TS's chain (`fonts.ts`), what the resolver's parity tests replay.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct LookupRules {
    /// C5 (`!ts_postscript_names`): a PostScript or camel-case name is the family at the caller's weight; a full name
    /// (name ID 4 in the UI language, else en-US) the face it names
    pub postscript: bool,
    /// C2 (`!ts_charset_suffix_names`): the Windows FontSubstitutes names and a trailing " (Hebrew)"-style script
    pub charset_suffix: bool,
    /// C6 (`!ts_symbol_charset_fallback`): a missing charset-02 font → Symbol or Wingdings
    pub symbol_charset: bool,
    /// C4 (`!ts_thai_fallback`): a missing charset-DE font → Angsana New / Browallia New / Leelawadee UI
    pub thai: bool,
    /// The metric twin of a Microsoft font takes the numbers of that font (`!ts_text_rules`): its heights, its lines and its
    /// average width (`uo_fonts::catalog::office_faces`)
    pub office_numbers: bool,
    /// C5: the Windows LCID of the UI language (pt-BR 0x0416, es 0x0C0A, else en-US 0x0409)
    pub ui_lcid: u16,
}

impl LookupRules {
    /// The rules of a layout call.
    #[must_use]
    pub fn of(opts: &crate::options::LayoutOptions) -> LookupRules {
        let l = opts.lang.as_bytes().get(..2).map(<[u8]>::to_ascii_lowercase);
        LookupRules {
            postscript: !opts.ts_postscript_names,
            charset_suffix: !opts.ts_charset_suffix_names,
            symbol_charset: !opts.ts_symbol_charset_fallback,
            thai: !opts.ts_thai_fallback,
            office_numbers: !opts.ts_text_rules,
            ui_lcid: match l.as_deref() {
                Some(b"pt") => 0x0416,
                Some(b"es") => 0x0c0a,
                _ => 0x0409,
            },
        }
    }
}

/// One provider request of a recorded layout call and its answer's identity (LA7).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ProviderAsk {
    pub family: Box<str>,
    pub bold: bool,
    pub italic: bool,
    pub answer: Option<AnswerId>,
}

/// What the resolver works over: the provider of the call, the document's font table, the face
/// table and the resources the faces are registered in.
pub struct FaceEnv<'e> {
    pub provider: &'e dyn FontProvider,
    pub font_table: &'e FontTable,
    pub table: &'e mut FaceTable,
    pub res: &'e mut Resources,
}

impl FaceResolverCache {
    #[must_use]
    pub fn new() -> FaceResolverCache {
        FaceResolverCache::default()
    }

    /// The cache with Word's name rules (WordCraft study, fields).
    #[must_use]
    pub fn with_rules(mut self, rules: LookupRules) -> FaceResolverCache {
        self.rules = rules;
        self
    }

    /// `FaceResolver.get(family, bold, italic)` (fonts.ts:235): the face of the family (absent or
    /// blank = Times New Roman) after Word's substitution chain, cached per lower-case key.
    /// `Err(NoFace)` where the TS throws (`nenhuma fonte disponível`).
    pub fn get(&mut self, env: &mut FaceEnv<'_>, family: Option<&str>, bold: bool, italic: bool) -> LResult<FaceId> {
        let trimmed = uo_jsnum::text::trim(family.unwrap_or(""));
        let fam = if trimmed.is_empty() { "Times New Roman" } else { trimmed };
        let key = format!("{}|{}{}", uo_text::case::to_lowercase_str(fam), u8::from(bold), u8::from(italic));
        if let Some(&id) = self.resolved.get(key.as_str()) {
            if let Some(t) = self.tap.as_mut()
                && !t.contains_key(key.as_str())
            {
                t.insert(key.into_boxed_str(), id);
            }
            return Ok(id);
        }
        let answer = lookup(env.provider, env.font_table, fam, bold, italic, &mut self.misses, self.log.as_mut(), self.rules)?;
        let id = env.table.intern(&answer, env.res, self.rules.office_numbers)?;
        let key = key.into_boxed_str();
        if let Some(t) = self.tap.as_mut() {
            t.insert(key.clone(), id);
        }
        self.resolved.insert(key, id);
        Ok(id)
    }

    /// The face cached for a key of [`FaceResolverCache::get`] (no request, no insertion; LA7
    /// level 1).
    #[must_use]
    pub fn cached(&self, key: &str) -> Option<FaceId> {
        self.resolved.get(key).copied()
    }

    /// The provider misses of the call, first miss first (F8: `Layout::missing_faces`).
    pub fn take_misses(&mut self) -> Vec<crate::output::FaceRequest> {
        std::mem::take(&mut self.misses).into_iter().collect()
    }

    /// The provider misses so far (a copy: a recorded call keeps its cache, LA7).
    #[must_use]
    pub fn misses(&self) -> Vec<crate::output::FaceRequest> {
        self.misses.iter().cloned().collect()
    }

    /// (`resolved`, `misses`) lengths: the state at a checkpoint (LA7).
    #[must_use]
    pub fn lens(&self) -> (usize, usize) {
        (self.resolved.len(), self.misses.len())
    }

    /// A copy holding only the first `resolved` entries and `misses` misses: the cache as it was
    /// when it had those lengths (both only grow within a call). The log is not copied.
    #[must_use]
    pub fn prefix(&self, resolved: usize, misses: usize) -> FaceResolverCache {
        FaceResolverCache {
            resolved: self.resolved.iter().take(resolved).map(|(k, v)| (k.clone(), *v)).collect(),
            misses: self.misses.iter().take(misses).cloned().collect(),
            log: None,
            tap: None,
            rules: self.rules,
        }
    }

    /// The entries from `resolved` on and the misses from `misses` on equal `other`'s (the
    /// growth since a checkpoint, LA7).
    #[must_use]
    pub fn same_from(&self, other: &FaceResolverCache, resolved: usize, misses: usize) -> bool {
        self.resolved.len() == other.resolved.len()
            && self.misses.len() == other.misses.len()
            && self.resolved.iter().skip(resolved).zip(other.resolved.iter().skip(resolved)).all(|(a, b)| a == b)
            && self.misses.iter().skip(misses).zip(other.misses.iter().skip(misses)).all(|(a, b)| a == b)
    }

    /// Entries cached (one per lower-case key resolved in this call).
    #[must_use]
    pub fn len(&self) -> usize {
        self.resolved.len()
    }

    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.resolved.is_empty()
    }
}

/// `deviceEmPt` (typography/lineheight.ts): the em of a size at 600 DPI.
#[must_use]
pub fn device_em_pt(size_pt: f64) -> f64 {
    (uo_jsnum::math::round((size_pt * 600.0) / 72.0) * 72.0) / 600.0
}

/// `faceMetrics(font)` (fonts.ts:57): the DirectWrite vertical metrics (typo metrics with
/// `USE_TYPO_METRICS`, else win ascent/descent with the hhea gap above, else hhea), the East
/// Asian 1.3× rule, the post-table underline and the OS/2 superscript offset.
#[must_use]
pub fn face_metrics(font: &uo_fonts::Face) -> FaceMetrics {
    metrics_of(font.metrics())
}

/// `m`, the metrics of a face standing in for the Microsoft font `office` (an open substitute of Word's fallback
/// family), with that font's vertical metrics: Word's line takes the ascent and descent of the font that draws the
/// character (2026-12-12, record `uo-docx-layout.md` "Fallback line height"), so the substitute lends its glyphs only.
#[must_use]
pub fn office_face_metrics(m: FaceMetrics, office: &uo_fonts::catalog::office_metrics::OfficeVertical) -> FaceMetrics {
    with_vertical(m, &metrics_of(&office.metrics()))
}

/// `m` with the vertical metrics (ascent, descent, bare ascent, line height) of `v`.
#[must_use]
pub fn with_vertical(m: FaceMetrics, v: &FaceMetrics) -> FaceMetrics {
    FaceMetrics { ascent: v.ascent, descent: v.descent, line_height: v.line_height, bare_ascent: v.bare_ascent, ..m }
}

fn metrics_of(fm: &uo_fonts::face::FontMetrics) -> FaceMetrics {
    let u = if fm.units_per_em == 0 { 1000.0 } else { f64::from(fm.units_per_em) };
    let hhea_total = f64::from(fm.ascender) - f64::from(fm.descender) + f64::from(fm.line_gap);
    let (mut asc, mut desc, mut gap);
    if fm.fs_selection & 0x80 != 0 {
        asc = f64::from(fm.s_typo_ascender);
        desc = -f64::from(fm.s_typo_descender);
        gap = f64::from(fm.s_typo_line_gap);
    } else if fm.us_win_ascent > 0 || fm.us_win_descent > 0 {
        asc = f64::from(fm.us_win_ascent);
        desc = f64::from(fm.us_win_descent);
        gap = uo_jsnum::math::max(0.0, hhea_total - (asc + desc));
    } else {
        asc = f64::from(fm.ascender);
        desc = -f64::from(fm.descender);
        gap = f64::from(fm.line_gap);
    }
    if (fm.code_page_range1.unwrap_or(0) >> 17) & 0x1f != 0 {
        let extra = uo_jsnum::math::round(0.15 * (asc + desc));
        asc += extra;
        desc += extra;
        gap = 0.0;
    }
    let line_height = (asc + desc + gap) / u;
    let sup = fm.y_superscript_y_offset.filter(|&y| y > 0);
    FaceMetrics {
        ascent: (gap + asc) / u,
        descent: desc / u,
        line_height,
        underline_pos: if fm.underline_position != 0 { -f64::from(fm.underline_position) / u } else { 0.1 },
        underline_thick: if fm.underline_thickness > 0 { f64::from(fm.underline_thickness) / u } else { 0.05 },
        bare_ascent: asc / u,
        sup_offset: sup.map(|y| f64::from(y) / u),
    }
}

/// `VERT_TABLE` (fonts.ts:108): superscript raise and subscript drop measured in Word, in half
/// points, one base-36 digit per size from 6 to 24 pt in half-point steps.
fn vert_row(key: &str) -> Option<[&'static str; 2]> {
    Some(match key {
        "arial" => ["5555666767878999aabbbcccdcdeeefffgggh", "1111221112221222222322233322333344434"],
        "calibri" => ["5544555677888999aabbabbbcccdddeeefffg", "1221122212222322233333334434444544455"],
        "courier new" => ["35445556567667778899999aababbccccdddd", "1221122222222322333233344434445444555"],
        "segoe ui" => ["4556666778989aaabbccbddceeefffggghhhi", "1121112221222232223333333344334445444"],
        "times new roman" => ["4555666777899999aabbbcccddeffefffgggh", "1112211222222222322233323233333333344"],
        "tahoma" => ["4555666777888999aabbbcccdddeeefffgggh", "0111122211222212222223222333323333444"],
        "verdana" => ["4555666777888999aabbbcccdddeeefffgggh", "0111112211222232222233222333223333444"],
        "cambria" => ["333444455556666777788889999aaaabbbbcc", "1111111112221222222222333323333333344"],
        "georgia" => ["334444555666677778888999aaaabbbbccccd", "1111111122221222222222333322333333333"],
        "century gothic" => ["3344445555666677788889999aaaabbbbcccc", "1111111111122212222222222233333333333"],
        _ => return None,
    })
}

/// `vertTable(family, base, k)` (fonts.ts:122).
fn vert_table(family: &str, base: f64, k: usize) -> Option<f64> {
    let f = uo_text::case::to_lowercase_str(family);
    // VERT_ALIAS
    let key = if f == "calibri light" { "calibri" } else { f.as_str() };
    let t = vert_row(key)?.get(k).copied()?;
    let i = (base - 6.0) * 2.0;
    if t.is_empty() || !uo_jsnum::conv::is_integer(i) || i < 0.0 {
        return None;
    }
    // `i >= t.length` (the table strings are ASCII: one unit per byte)
    let ix = uo_jsnum::conv::js_index(i, t.len())?;
    let digit = t.get(ix..=ix)?;
    Some(uo_jsnum::parse::parse_int(digit, 36) / 2.0)
}

/// `superscriptRaiseFor(family, m, base, sup)` (fonts.ts:132): the measured table, else the
/// formula.
#[must_use]
pub fn superscript_raise_for(family: &str, m: &FaceMetrics, base: f64, sup: f64) -> f64 {
    vert_table(family, base, 0).unwrap_or_else(|| superscript_raise_pt(m, base, sup))
}

/// `subscriptDropPt(family, base)` (fonts.ts:137): the measured table, else 8% of the size.
#[must_use]
pub fn subscript_drop_pt(family: &str, base: f64) -> f64 {
    vert_table(family, base, 1).unwrap_or(base * 0.08)
}

/// `superscriptRaisePt(m, base, sup)` (fonts.ts:141).
#[must_use]
pub fn superscript_raise_pt(m: &FaceMetrics, base: f64, sup: f64) -> f64 {
    let half = |v: f64| uo_jsnum::math::floor(v * 2.0 + 0.5) / 2.0;
    let align = half(m.ascent * base - m.bare_ascent * sup);
    match m.sup_offset {
        Some(s) => uo_jsnum::math::min(half(s * base), align),
        None => align,
    }
}

/// `isSymbolFont(font)` (fonts.ts:150): OS/2 code page bit 31 or a glyph for U+F020.
#[must_use]
pub fn is_symbol_font(font: &uo_fonts::Face) -> bool {
    font.is_symbol_font()
}

/// `kernGlyphsTwips(g1, g2, sizePt)` of `SfntFont` (sfnt.ts:188, K7): the Office kerning pair
/// (`uo_fonts::Face::kern_units`: 0 for ids above 0xFFFF or no pair) scaled at the 600-DPI em,
/// in twips.
#[must_use]
pub fn sfnt_kern_glyphs_twips(font: &uo_fonts::Face, g1: u32, g2: u32, size_pt: f64) -> f64 {
    let units = font.kern_units(g1, g2);
    if units == 0 {
        return 0.0;
    }
    let device_em_pt = (uo_jsnum::math::round((size_pt * 600.0) / 72.0) * 72.0) / 600.0;
    (f64::from(units) * device_em_pt * 20.0) / f64::from(font.metrics().units_per_em)
}

/// `kernTwips(prevCodePoint, codePoint, sizePt)` of `SfntFont` (sfnt.ts:183, K7).
#[must_use]
pub fn sfnt_kern_twips(font: &uo_fonts::Face, prev: u32, cp: u32, size_pt: f64) -> f64 {
    sfnt_kern_glyphs_twips(font, font.glyph_id(prev), font.glyph_id(cp), size_pt)
}

// ───────────────────────── font substitution ─────────────────────────

/// `ALIASES` (fonts.ts:161): what Windows/Word substitute (FontSubstitutes and PostScript names),
/// looked up by the lower-case name (own keys only).
fn alias_of(lower: &str) -> Option<&'static str> {
    Some(match lower {
        "helvetica" | "helvetica neue" | "arialmt" | "arial mt" | "arial unicode ms" => "Arial",
        "ms sans serif" | "ms shell dlg" => "Microsoft Sans Serif",
        "tms rmn" | "times" | "times roman" | "timesnewromanpsmt" | "ms serif" => "Times New Roman",
        "courier" | "courier newpsmt" | "couriernewpsmt" => "Courier New",
        "ms shell dlg 2" => "Tahoma",
        "symbolmt" => "Symbol",
        "wingdings-regular" | "zapfdingbats" => "Wingdings",
        _ => return None,
    })
}

/// WordCraft study (fields, C1): the vertical metrics (ascent, descent; em) Word keeps on a line for a run or bullet
/// in Symbol or Wingdings — the win/hhea values of `symbol.ttf` (2059/2048, 450/2048) and `wingding.ttf` (1841/2048,
/// 432/2048), line gap 0 — when the face that draws it is a stand-in, not a symbol-encoded font (the font is missing:
/// the open-font viewer and server). `None` when the requested family is neither, or the face is a symbol font.
#[must_use]
pub fn symbol_stand_in_metrics(requested: &str, face_is_symbol: bool) -> Option<(f64, f64)> {
    let lower = uo_text::case::to_lowercase_str(uo_jsnum::text::trim(requested));
    let fam = alias_of(&lower).map_or(lower.clone(), uo_text::case::to_lowercase_str);
    let m = match fam.as_str() {
        "symbol" => (2059.0 / 2048.0, 450.0 / 2048.0),
        "wingdings" => (1841.0 / 2048.0, 432.0 / 2048.0),
        _ => return None,
    };
    (!face_is_symbol).then_some(m)
}

/// `CJK_DEFAULT` (fonts.ts:215): what Word puts in place of an absent family with an East Asian
/// charset in the font table, `[sans serif, serif]`.
fn cjk_default(charset_upper: &str) -> Option<[&'static str; 2]> {
    Some(match charset_upper {
        "80" => ["Yu Gothic", "Yu Gothic"],
        "81" => ["Dotum", "Batang"],
        "86" => ["Microsoft YaHei", "SimSun"],
        "88" => ["Microsoft JhengHei", "PMingLiU"],
        _ => return None,
    })
}

/// The result of `parsePostScriptName` (fonts.ts:170). `bold`/`italic` are `true | undefined`
/// in the TS (here `false` = undefined).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PostScriptName {
    pub family: String,
    pub bold: bool,
    pub italic: bool,
}

/// The suffixes of the `parsePostScriptName` pattern (the alternation, anchored by `$`).
const PS_STYLES: [&str; 13] = [
    "Bold",
    "BoldMT",
    "Italic",
    "ItalicMT",
    "BoldItalic",
    "BoldItalicMT",
    "Regular",
    "MT",
    "Roman",
    "BoldOblique",
    "Oblique",
    "Light",
    "Semibold",
];

/// `parsePostScriptName(name)` (fonts.ts:170): "Arial-BoldMT", "Calibri-Italic" → family and
/// variant. The pattern `^([A-Za-z][A-Za-z0-9 ]*?)[-,](Bold|…|Semibold)$` as a hand matcher: the
/// first group cannot hold `-` or `,`, so the separator is the first of them and the rest must be
/// one of the suffixes exactly (JS `$` without `m` is the end of the input only).
#[must_use]
pub fn parse_post_script_name(name: &str) -> Option<PostScriptName> {
    let b = name.as_bytes();
    let sep = b.iter().position(|&c| c == b'-' || c == b',')?;
    let (head, rest) = (b.get(..sep)?, b.get(sep + 1..)?);
    let (first, tail) = head.split_first()?;
    if !first.is_ascii_alphabetic() || !tail.iter().all(|&c| c.is_ascii_alphanumeric() || c == b' ') {
        return None;
    }
    let style = PS_STYLES.iter().find(|s| s.as_bytes() == rest)?;
    // head is ASCII here
    let mut fam = std::str::from_utf8(head).ok()?;
    fam = fam.strip_suffix("MT").unwrap_or(fam);
    fam = fam.strip_suffix("PS").unwrap_or(fam);
    // `.replace(/([a-z])([A-Z])/g, '$1 $2')`
    let fb = fam.as_bytes();
    let mut family = String::with_capacity(fb.len() + 4);
    let mut i = 0;
    while let Some(&c) = fb.get(i) {
        family.push(char::from(c));
        if c.is_ascii_lowercase()
            && let Some(&n) = fb.get(i + 1)
            && n.is_ascii_uppercase()
        {
            family.push(' ');
            family.push(char::from(n));
            i += 2;
            continue;
        }
        i += 1;
    }
    let st = style.to_ascii_lowercase();
    Some(PostScriptName { family, bold: st.contains("bold"), italic: st.contains("italic") || st.contains("oblique") })
}

/// `genericFor(info)` (fonts.ts:193): Word's default family for a generic font-table family.
fn generic_for(info: Option<&FontInfo>) -> &'static str {
    match info.and_then(|i| i.family.as_deref()) {
        Some("roman" | "script" | "decorative") => "Times New Roman",
        Some("modern") => "Courier New",
        Some("swiss") => "Arial",
        _ => {
            // PANOSE: byte 0 = family (2 = Latin text), byte 1 = serif style (11-13 = sans)
            if let Some(p) = info.and_then(|i| i.panose1.as_deref())
                && !p.is_empty()
                && uo_jsnum::text::utf16_len(p) >= 4
            {
                let serif = uo_jsnum::parse::parse_int(&uo_jsnum::text::utf16_slice(p, 2, 4), 16);
                if (11.0..=13.0).contains(&serif) {
                    return "Arial";
                }
                if serif > 0.0 && serif < 11.0 {
                    return "Times New Roman";
                }
            }
            "Times New Roman"
        }
    }
}

/// The default fallbacks of `FaceResolver` (fonts.ts:229).
const FALLBACKS: [&str; 4] = ["Times New Roman", "Arial", "Liberation Serif", "Liberation Sans"];

/// One request of the substitution chain.
struct Try {
    family: String,
    bold: bool,
    italic: bool,
}

/// `altName.split(/[,;]/)`, each trimmed (JS `trim`).
fn alt_names(alt: &str) -> impl Iterator<Item = &str> + '_ {
    alt.split([',', ';']).map(uo_jsnum::text::trim)
}

/// WordCraft study (fields, C2): the base family of a Windows `FontSubstitutes` name (this machine's list, Windows 11
/// pt-BR: Arial/Courier New/Times New Roman × Baltic/CE/CYR/Greek/TUR, Arabic Transparent, Tahoma Armenian; Helv, MS Shell
/// Dlg, Times and Tms Rmn are [`alias_of`]'s), or of a name ending in a parenthesized script (" (Hebrew)", " (Arabic)",
/// " (Vietnamese)" measured; Greek, Cyrillic, Baltic, Turkish and Thai inferred). Other " CE"-style suffixes stay (Word
/// gives them the missing-font chain, measured: "Calibri CE", "Tahoma Greek", "Verdana Cyr").
fn charset_base(fam: &str, lower: &str) -> Option<String> {
    for base in ["arial", "courier new", "times new roman"] {
        if let Some(rest) = lower.strip_prefix(base).and_then(|r| r.strip_prefix(' '))
            && matches!(rest, "baltic" | "ce" | "cyr" | "greek" | "tur")
        {
            return Some(
                match base {
                    "arial" => "Arial",
                    "courier new" => "Courier New",
                    _ => "Times New Roman",
                }
                .to_owned(),
            );
        }
    }
    match lower {
        // (measured: these two of Segoe UI, not its Cyr and Greek, and none of Calibri, Tahoma and Verdana)
        "segoe ui baltic" | "segoe ui ce" => return Some("Segoe UI".to_owned()),
        "arabic transparent" | "arabic transparent bold" => return Some("Arial".to_owned()),
        "tahoma armenian" => return Some("Tahoma".to_owned()),
        _ => {}
    }
    for script in ["hebrew", "arabic", "vietnamese", "greek", "cyrillic", "baltic", "turkish", "thai"] {
        let suffix = format!(" ({script})");
        if lower.ends_with(suffix.as_str()) {
            // (the family as written: the suffix is ASCII, so its length is the same in both spellings)
            let head = uo_jsnum::text::trim(fam.get(..fam.len().saturating_sub(suffix.len())).unwrap_or(""));
            if !head.is_empty() {
                return Some(head.to_owned());
            }
        }
    }
    None
}

/// WordCraft study (fields, C5): the style tokens a camel-case or PostScript name ends with.
const CAMEL_TOKENS: [&str; 12] =
    ["BoldItalic", "Semibold", "Oblique", "Regular", "Italic", "Narrow", "Roman", "Light", "PSMT", "Bold", "MT", "PS"];

/// `CamelCase` → `Camel Case` at each lower → upper boundary ("SegoeUI" → "Segoe UI", "TimesNewRoman" → "Times New Roman").
fn spaced(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 4);
    let mut prev_lower = false;
    for c in s.chars() {
        if prev_lower && c.is_ascii_uppercase() {
            out.push(' ');
        }
        out.push(c);
        prev_lower = c.is_ascii_lowercase();
    }
    out
}

/// WordCraft study (fields, C5): the families a camel-case or PostScript name may designate, the shortest first — Word
/// takes the SHORTEST installed family whose name (spaces removed) the name starts with, followed only by style tokens
/// (measured: "ArialNarrow", "ArialNarrowBold" and "ArialNarrow-Bold" → Arial, "TimesNewRoman" and "CourierNewPSMT" →
/// their family, "SegoeUISemibold" → Segoe UI). Each candidate is asked in turn; the provider says which exists.
/// "CalibriLight" is a missing font for Word (measured, `wc-fonts_sys/c5x-calibrilight`; no reason known).
fn camel_candidates(name: &str) -> Vec<String> {
    if name.eq_ignore_ascii_case("CalibriLight") {
        return Vec::new();
    }
    let head = name.split(['-', ',']).next().unwrap_or(name);
    if head.is_empty()
        || head.contains(' ')
        || !head.chars().all(|c| c.is_ascii_alphanumeric())
        || !head.starts_with(|c: char| c.is_ascii_alphabetic())
    {
        return Vec::new();
    }
    // every prefix reached by stripping tokens from the end
    let mut forms = vec![head.to_owned()];
    let mut cur = head.to_owned();
    'strip: loop {
        for t in CAMEL_TOKENS {
            if let Some(rest) = cur.strip_suffix(t)
                && !rest.is_empty()
            {
                cur = rest.to_owned();
                forms.push(cur.clone());
                continue 'strip;
            }
        }
        break;
    }
    forms.iter().rev().map(|f| spaced(f)).filter(|f| uo_text::case::to_lowercase_str(f) != uo_text::case::to_lowercase_str(name)).collect()
}

/// WordCraft study (fields, C5): the style words a "Family Style" name may end with (Bold and Italic measured; the
/// others inferred from the same mechanism). "Roman", "MT", "Narrow" stay: they end family names ("Times New Roman").
const SPACED_STYLE_WORDS: [&str; 10] =
    ["bold", "italic", "oblique", "regular", "light", "semibold", "semilight", "medium", "black", "thin"];

/// WordCraft study (fields, C5): the families a "Family Style" name (with spaces) may designate when it is not a full
/// name in the UI language — each trailing style word stripped in turn, the longest first ("Arial Bold Italic" →
/// "Arial Bold", "Arial"). Word answers the family at the caller's weight (measured in Word 365 pt-BR: "Arial Bold",
/// "Arial Italic", "Times New Roman Bold", "Georgia Bold", "Verdana Bold", "Tahoma Bold", "Segoe UI Bold" and "Courier
/// New Bold" are their REGULAR faces).
fn spaced_style_candidates(name: &str) -> Vec<String> {
    let words: Vec<&str> = uo_jsnum::text::split_js_space(name).filter(|w| !w.is_empty()).collect();
    let mut out = Vec::new();
    let mut n = words.len();
    while n > 1 {
        let last = uo_text::case::to_lowercase_str(words.get(n - 1).copied().unwrap_or(""));
        if !SPACED_STYLE_WORDS.contains(&last.as_str()) {
            break;
        }
        n -= 1;
        out.push(words.get(..n).unwrap_or(&[]).join(" "));
    }
    out
}

/// WordCraft study (fields, C6): the symbol font Word puts in place of a missing charset-02 font — Symbol when its
/// `w:family` is roman (whatever the PANOSE) or when the PANOSE is Symbol's (`0505…`) with no family; Wingdings
/// otherwise (measured: fh `c6-*`, `wcfonts2/c6x-*`, `wcfonts3/c6y-*`).
#[must_use]
pub fn symbol_charset_stand_in(info: &FontInfo) -> &'static str {
    let family = info.family.as_deref().filter(|f| !f.is_empty() && *f != "auto");
    let panose_symbol = info.panose1.as_deref().is_some_and(|p| p.len() >= 4 && p.get(..4).is_some_and(|h| h.eq_ignore_ascii_case("0505")));
    if family == Some("roman") || (family.is_none() && panose_symbol) { "Symbol" } else { "Wingdings" }
}

/// WordCraft study (fields, C1/C6): the symbol font a run's requested family stands for — Symbol or Wingdings by name
/// (after Word's aliases), or a missing charset-02 font of the font table (C6, when `charset_rule`).
#[must_use]
pub fn symbol_role(font_table: &FontTable, requested: &str, charset_rule: bool) -> Option<&'static str> {
    let lower = uo_text::case::to_lowercase_str(uo_jsnum::text::trim(requested));
    let fam = alias_of(&lower).map_or(lower.clone(), uo_text::case::to_lowercase_str);
    match fam.as_str() {
        "symbol" => return Some("Symbol"),
        "wingdings" => return Some("Wingdings"),
        _ => {}
    }
    let info = font_table.get(uo_jsnum::text::trim(requested))?;
    (charset_rule && info.charset.as_deref() == Some("02")).then(|| symbol_charset_stand_in(info))
}

/// `FaceResolver.lookup(fam, bold, italic)` (fonts.ts:246): the requests in Word's order, the
/// first the provider answers; a host stand-in for the asked family gives way to what Word maps
/// that name to (East Asian script font, FontSubstitutes, PostScript name) when the provider has
/// one that is not a stand-in. `Err(NoFace)` where the TS throws.
#[allow(clippy::too_many_arguments)]
fn lookup(
    provider: &dyn FontProvider,
    font_table: &FontTable,
    fam: &str,
    bold: bool,
    italic: bool,
    misses: &mut indexmap::IndexSet<crate::output::FaceRequest>,
    mut log: Option<&mut Vec<ProviderAsk>>,
    rules: LookupRules,
) -> LResult<Arc<FontAnswer>> {
    // every request the provider has nothing for is noted (F8)
    let mut ask = |family: &str, b: bool, i: bool| -> Option<Arc<FontAnswer>> {
        let a = provider.face(family, b, i);
        if a.is_none() && misses.len() < MAX_MISSES {
            misses.insert(crate::output::FaceRequest { family: family.into(), bold: b, italic: i });
        }
        if let Some(log) = log.as_deref_mut() {
            log.push(ProviderAsk { family: family.into(), bold: b, italic: i, answer: a.as_ref().map(|x| x.id()) });
        }
        a
    };
    let lower = uo_text::case::to_lowercase_str(fam);
    let mut tries: Vec<Try> = vec![Try { family: fam.to_owned(), bold, italic }];
    let alias = alias_of(&lower);
    let info0 = font_table.get(fam);
    // East Asian charset in the font table: the script's default font (sans × serif), before
    // Word's own mapping; the altName only for a family Word does not know
    let charset_upper = info0.and_then(|i| i.charset.as_deref()).map(uo_text::case::to_uppercase_str).unwrap_or_default();
    let serif = usize::from(info0.and_then(|i| i.family.as_deref()) == Some("roman"));
    if let Some(cjk) = cjk_default(&charset_upper).and_then(|row| row.get(serif).copied()) {
        if alias.is_none()
            && let Some(alt) = info0.and_then(|i| i.alt_name.as_deref())
            && !alt.is_empty()
        {
            for a in alt_names(alt) {
                tries.push(Try { family: a.to_owned(), bold, italic });
            }
        }
        tries.push(Try { family: cjk.to_owned(), bold, italic });
    }
    if let Some(a) = alias {
        tries.push(Try { family: a.to_owned(), bold, italic });
    }
    // WordCraft study (fields, C2): FontSubstitutes names and script suffixes resolve to the base family
    if rules.charset_suffix
        && alias.is_none()
        && let Some(base) = charset_base(fam, &lower)
    {
        tries.push(Try { family: base, bold, italic });
    }
    if rules.postscript {
        // WordCraft study (fields, C5): Word reads a PostScript name ("Arial-BoldMT") and a camel-case one ("ArialMT",
        // "SegoeUISemibold") as the FAMILY at the caller's weight (the style ignored); a full name ("Arial Negrito" in a
        // pt-BR UI, "Calibri Bold") as the face it names
        if let Some((f, b, i)) = provider.full_name_face(fam, rules.ui_lcid) {
            tries.push(Try { family: f, bold: bold || b, italic: italic || i });
        }
        // … and a "Family Style" name that is not a full name in the UI language as the family at the caller's weight
        // ("Arial Bold", "Times New Roman Bold", "Segoe UI Bold" in a pt-BR UI: regular, measured `c5-*`, `c5x-*`)
        for c in spaced_style_candidates(fam) {
            let a2 = alias_of(&uo_text::case::to_lowercase_str(&c)).map_or(c, str::to_owned);
            tries.push(Try { family: a2, bold, italic });
        }
        for c in camel_candidates(fam) {
            let a2 = alias_of(&uo_text::case::to_lowercase_str(&c)).map_or(c, str::to_owned);
            tries.push(Try { family: a2, bold, italic });
        }
    } else if let Some(ps) = parse_post_script_name(fam) {
        let a2 = alias_of(&uo_text::case::to_lowercase_str(&ps.family)).map_or(ps.family.clone(), str::to_owned);
        tries.push(Try { family: a2, bold: bold || ps.bold, italic: italic || ps.italic });
    }
    // up to here: what Word puts in place of THIS name
    let mapped_end = tries.len();
    let info = info0;
    if let Some(alt) = info.and_then(|i| i.alt_name.as_deref())
        && !alt.is_empty()
    {
        for a in alt_names(alt) {
            tries.push(Try { family: a.to_owned(), bold, italic });
        }
    }
    let symbolic = info.and_then(|i| i.charset.as_deref()) == Some("02") || info.and_then(|i| i.family.as_deref()) == Some("decorative");
    // WordCraft study (fields, C6): a missing charset-02 font is drawn with Symbol or Wingdings
    if rules.symbol_charset
        && let Some(i) = info.filter(|i| i.charset.as_deref() == Some("02"))
    {
        tries.push(Try { family: symbol_charset_stand_in(i).to_owned(), bold, italic });
    }
    // WordCraft study (fields, C4): a missing charset-DE (Thai) font — one Thai face by w:family for the whole run:
    // roman → Angsana New, swiss → Browallia New, else (or unavailable) Leelawadee UI
    if rules.thai
        && let Some(i) = info.filter(|i| i.charset.as_deref().is_some_and(|c| c.eq_ignore_ascii_case("DE")))
    {
        match i.family.as_deref() {
            Some("roman") => tries.push(Try { family: "Angsana New".to_owned(), bold, italic }),
            Some("swiss") => tries.push(Try { family: "Browallia New".to_owned(), bold, italic }),
            _ => {}
        }
        tries.push(Try { family: "Leelawadee UI".to_owned(), bold, italic });
    }
    // absent family without altName: serif (roman) or outside the font table → Cambria;
    // swiss/auto/modern → Calibri; an Arabic signature → Arial or Sakkal Majalla
    if !symbolic {
        let usb0 = info.and_then(|i| i.sig.as_ref()).and_then(|s| s.get("usb0")).filter(|v| !v.is_empty());
        let arabic = usb0.is_some_and(|v| uo_jsnum::conv::to_int32(uo_jsnum::parse::parse_int(v, 16)) & (1 << 13) != 0);
        let roman = info.and_then(|i| i.family.as_deref()) == Some("roman");
        if arabic {
            tries.push(Try { family: (if roman { "Sakkal Majalla" } else { "Arial" }).to_owned(), bold, italic });
        } else {
            // (Aptos is Word's own default, also of a document without styles or a font table: Word always has it, so where the host
            // does not, it is the sans serif its font table entry would say)
            let sans = info.is_none() && (lower == "aptos" || lower.starts_with("aptos "));
            tries.push(Try { family: (if (info.is_none() && !sans) || roman { "Cambria" } else { "Calibri" }).to_owned(), bold, italic });
            if sans {
                tries.push(Try { family: "Arial".to_owned(), bold, italic });
            }
        }
    }
    tries.push(Try { family: generic_for(info).to_owned(), bold, italic });
    for fb in FALLBACKS {
        tries.push(Try { family: fb.to_owned(), bold, italic });
    }
    for (i, t) in tries.iter().enumerate() {
        if t.family.is_empty() {
            continue;
        }
        let Some(face) = ask(&t.family, t.bold, t.italic) else { continue };
        // the asked family came as the host's stand-in (not installed): what Word puts in its
        // place comes first; without any of them, the metric-compatible stand-in
        if i == 0 && face.stand_in {
            for c in tries.get(1..mapped_end).unwrap_or(&[]) {
                let f = if c.family.is_empty() { None } else { ask(&c.family, c.bold, c.italic) };
                if let Some(f) = f
                    && !f.stand_in
                {
                    return Ok(f);
                }
            }
        }
        return Ok(face);
    }
    Err(LayoutError::NoFace)
}

// ───────────────────────── embedded fonts ─────────────────────────

/// Cap of the provider misses one call notes (M5; F8).
pub const MAX_MISSES: usize = 4_096;

/// Cap of the embedded provider's answer cache (M5): past it a request is answered without being
/// remembered (a new answer identity each time, as the registry's viewer cap, R7 there).
pub const MAX_EMBEDDED_ANSWERS: usize = 16_384;

/// The embedded faces of one family: variant as written in the document → face and its document
/// budget ticket (the TS `Map<string, { font, bytes }>`, insertion order).
type EmbeddedFamily = Vec<(Box<str>, uo_fonts::registry::CachedFace, Option<uo_fonts::registry::Ticket>)>;

/// `withEmbeddedFonts(provider, embedded, makeFont)` (fonts.ts:315) as a registry-side wrapper:
/// the document's embedded faces first (Word uses them when the family is not installed, and even
/// when it is), then the host provider; a variant the document does not embed while the family
/// exists on the host → the host's face.
pub struct EmbeddedFontProvider {
    inner: Arc<dyn FontProvider>,
    /// lower-case family → variant (as written in the document) → face; TS `Map` order
    by_fam: FxHashMap<String, EmbeddedFamily>,
    cache: Mutex<FxHashMap<String, Option<Arc<FontAnswer>>>>,
    /// the document ledger the embedded faces were charged to (its refusals: `"font budget"`)
    ledger: Option<Arc<uo_fonts::registry::FaceLedger>>,
}

impl EmbeddedFontProvider {
    /// `withEmbeddedFonts`: `inner` itself when the document embeds nothing. Each face is parsed
    /// through the process face cache (`makeFont`); one that does not parse is ignored (the TS
    /// `try/catch`). With a document `ledger`, a face the budget refuses is ignored as well (LA6:
    /// past the budget a face resolves as a miss; the layout warns `"font budget"`).
    pub fn wrap(
        inner: Arc<dyn FontProvider>,
        embedded: &[EmbeddedFont],
        cache: &uo_fonts::registry::FaceCache,
        ledger: Option<&Arc<uo_fonts::registry::FaceLedger>>,
    ) -> Arc<dyn FontProvider> {
        if embedded.is_empty() {
            return inner;
        }
        Arc::new(EmbeddedFontProvider::new(inner, embedded, cache, ledger))
    }

    /// The wrapper itself (also over an empty list), for the tests and a binding that keeps it.
    #[must_use]
    pub fn new(
        inner: Arc<dyn FontProvider>,
        embedded: &[EmbeddedFont],
        cache: &uo_fonts::registry::FaceCache,
        ledger: Option<&Arc<uo_fonts::registry::FaceLedger>>,
    ) -> EmbeddedFontProvider {
        let mut by_fam: FxHashMap<String, EmbeddedFamily> = FxHashMap::default();
        for e in embedded {
            let Ok(face) = cache.get_or_parse(Arc::clone(&e.data)) else { continue };
            let ticket = match ledger {
                Some(l) => match l.charge(face.content_key(), face.cost()) {
                    Some(t) => Some(t),
                    None => continue,
                },
                None => None,
            };
            let m = by_fam.entry(uo_text::case::to_lowercase_str(&e.family)).or_default();
            // `m.set(e.variant, …)`: a repeated variant replaces the value in place
            match m.iter_mut().find(|(v, _, _)| *v == e.variant) {
                Some(slot) => *slot = (e.variant.clone(), face, ticket),
                None => m.push((e.variant.clone(), face, ticket)),
            }
        }
        EmbeddedFontProvider { inner, by_fam, cache: Mutex::new(FxHashMap::default()), ledger: ledger.cloned() }
    }

    /// Requests remembered (M5: at most [`MAX_EMBEDDED_ANSWERS`]).
    #[must_use]
    pub fn cached(&self) -> usize {
        self.cache.lock().unwrap_or_else(PoisonError::into_inner).len()
    }

    fn answer(&self, family: &str, bold: bool, italic: bool, fam: &EmbeddedFamily) -> Option<Arc<FontAnswer>> {
        let want = match (bold, italic) {
            (true, true) => "boldItalic",
            (true, false) => "bold",
            (false, true) => "italic",
            (false, false) => "regular",
        };
        let order = [
            want,
            if bold { "bold" } else { "regular" },
            if italic { "italic" } else { "regular" },
            "regular",
            "bold",
            "italic",
            "boldItalic",
        ];
        let mut out: Option<Arc<FontAnswer>> = None;
        for v in order {
            let Some((_, face, ticket)) = fam.iter().find(|(name, _, _)| &**name == v) else { continue };
            let fb = v == "bold" || v == "boldItalic";
            let fi = v == "italic" || v == "boldItalic";
            out = Some(FontAnswer::new(uo_fonts::registry::AnswerParts {
                key: format!("embed:{family}|{v}"),
                family: family.to_owned(),
                face: face.clone(),
                bold,
                italic,
                synth_bold: bold && !fb,
                synth_italic: italic && !fi,
                stand_in: false,
                advances: None,
                ticket: ticket.clone(),
            }));
            break;
        }
        // the variant asked for is not embedded but the family exists on the host: prefer the host
        if let Some(o) = &out
            && (o.synth_bold || o.synth_italic)
            && let Some(host) = self.inner.face(family, bold, italic)
        {
            out = Some(host);
        }
        out
    }
}

impl FontProvider for EmbeddedFontProvider {
    fn budget_refusals(&self) -> u64 {
        self.inner.budget_refusals().max(self.ledger.as_ref().map_or(0, |l| l.refused()))
    }

    fn full_name_face(&self, name: &str, ui_lcid: u16) -> Option<(String, bool, bool)> {
        self.inner.full_name_face(name, ui_lcid)
    }

    fn cjk_slices(&self) -> Option<Arc<uo_fonts::cjk_slices::CjkSliceTable>> {
        self.inner.cjk_slices()
    }

    fn face(&self, family: &str, bold: bool, italic: bool) -> Option<Arc<FontAnswer>> {
        let lower = uo_text::case::to_lowercase_str(family);
        let Some(fam) = self.by_fam.get(&lower) else { return self.inner.face(family, bold, italic) };
        let key = format!("{lower}|{bold}|{italic}");
        if let Some(hit) = self.cache.lock().unwrap_or_else(PoisonError::into_inner).get(&key) {
            return hit.clone();
        }
        // asked outside the lock: the host provider may take its own locks
        let out = self.answer(family, bold, italic, fam);
        let mut cache = self.cache.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(hit) = cache.get(&key) {
            // another thread answered first: its answer is the one the cache keeps
            return hit.clone();
        }
        if cache.len() < MAX_EMBEDDED_ANSWERS {
            cache.insert(key, out.clone());
        }
        out
    }
}

// ───────────────────────── the engine context ─────────────────────────

impl crate::engine::Cx<'_, '_> {
    /// `ctx.faces.get(family, bold, italic)`: the resolver of this layout call (K4) over the
    /// call's provider and the document's font table.
    pub fn face(&mut self, family: Option<&str>, bold: bool, italic: bool) -> LResult<FaceId> {
        let mut env = FaceEnv {
            provider: self.provider,
            font_table: &self.ldoc.view.formatting().font_table,
            table: &mut *self.fonts,
            res: &mut *self.res,
        };
        self.resolver.get(&mut env, family, bold, italic)
    }
}
