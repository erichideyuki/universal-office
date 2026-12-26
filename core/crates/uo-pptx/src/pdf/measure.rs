//! The `uo-fonts`-backed filler of the Slides [`MeasureTable`] (the server/PDF path of decision T1, R-S5): the
//! measurements the layout and the emission ask of the shell (`MeasureReq`: A1, A2, A3 ... A14) answered from the
//! advance widths and the kerning pairs of the font files, `units * px / upem`, as the capture's measurer
//! (`js/capture-textlayout.mjs` `fakeWidth`) does over the open fonts: the logs of the B3 captures can therefore be
//! replayed against this filler (`tests/pdf_measure.rs`).
//!
//! The faces come from a [`FontSource`], the host's font policy (T2 on the server: the family asked for, else its
//! metric-compatible substitute, else Liberation Sans). Proprietary fonts are the host's decision: this module only
//! reads what the source hands over and never looks at the file system.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use rustc_hash::FxHashMap;
use uo_dml_render::PartSource;
use uo_dml_render::model::FontFallback;
use uo_dml_render::text::emoji::KEYCAP;
use uo_dml_render::text::fallback::{
    FallbackCtx, asian_run, asian_sign, complex_faces_with, fallback_families_with as powerpoint_families, panose_serif, slot_face,
};
use uo_dml_render::text::{FaceKey, Kerning, MeasureReq, MeasureTable, StringKey, TextMetrics, split_face};
use uo_fonts::Face;
use uo_fonts::catalog::script_fallbacks::{WordChain, script_of, word_chain};
use uo_fonts::cjk_slices::{CjkSliceTable, slice_family};
use uo_jsnum::text::{split_js_space, trim};

use crate::deck::Deck;

/// Where the faces come from: the family and variant the document asks for, answered with a face (the policy
/// of substitution is the source's).
pub trait FontSource {
    /// The face to draw and measure `family` (as the document spells it) in the given variant with; `None` = no
    /// font at all (the text is not drawn and measures as nothing).
    fn face(&self, family: &str, bold: bool, italic: bool) -> Option<Arc<Face>>;

    /// The face of `family` itself or of its metric-compatible substitute, `None` when the source would answer with its
    /// default face (the family is unknown to it). PowerPoint's rule for an unknown latin family (gate P10,
    /// `SlidesRules::ts_unknown_latin`) asks this first and falls to [`UNKNOWN_LATIN_FAMILY`]. By default [`Self::face`]
    /// (a source that cannot tell keeps its own answer).
    fn face_known(&self, family: &str, bold: bool, italic: bool) -> Option<Arc<Face>> {
        self.face(family, bold, italic)
    }

    /// A face with a glyph for `cp` when the run's face (`primary`) has none: by default the chain of the Write PDF
    /// ([`fallback_chain`]: the families Word falls back to, each through this source's own substitution). `None` =
    /// the character keeps the `.notdef` advance and is counted as `glyph:missing`.
    fn fallback(&self, cp: u32, bold: bool, italic: bool, primary: &Face) -> Option<Arc<Face>> {
        fallback_chain(self, cp, bold, italic, primary)
    }

    /// PowerPoint's face for `cp` when the run's face lacks it (Slides wave 5, the default of the PDF): by default
    /// [`powerpoint_chain`] (the families of `uo_dml_render::text::fallback` for the run's context `ctx`, each through
    /// this source's own substitution). [`Self::fallback`] stays the frozen TS chain (`SlidesRules::ts_fallback_fonts`).
    fn fallback_ctx(&self, cp: u32, bold: bool, italic: bool, primary: &Face, ctx: &FallbackCtx<'_>) -> Option<Arc<Face>> {
        powerpoint_chain(self, cp, bold, italic, primary, ctx)
    }

    /// Whether a complex-script character goes to PowerPoint's complex-script faces even when the run's face has it
    /// (`uo_dml_render::text::fallback::complex_faces`): `false` for a plain source; the PDF's wrapper answers it from the
    /// deck's `SlidesRules::ts_fallback_fonts`.
    fn routes_complex(&self) -> bool {
        false
    }

    /// The synthetic family of the slice of the sliced CJK family `family` (`"Noto Sans JP#12"`, `uo_fonts::cjk_slices`)
    /// whose file has `cp`, when the source delivers that family in slices (the browser's exports, which were given the
    /// slice table `cjk-slices.bin`); `None` by default.
    fn cjk_slice_family(&self, family: &str, cp: u32) -> Option<String> {
        let _ = (family, cp);
        None
    }

    /// Whether complex-script and right-to-left text is shaped (front D; feature `shape`): `false` for a plain source; the
    /// PDF's wrapper answers it from the deck's `SlidesRules::ts_no_bidi` (the frozen TS drew one glyph per code point).
    fn shapes(&self) -> bool {
        false
    }
}

/// The face drawing `cp` for one family of PowerPoint's list (script substitutes, 2026-12, record `uo-pdf.md` "Script
/// substitutes in the Slides and Sheet PDFs"): the family itself or its metric-compatible stand-in when it has the glyph;
/// else its OPEN substitute for the script of `cp` (`uo_fonts::catalog::script_substitute_for`: MS Gothic → Noto Sans JP,
/// Arial in Arabic → Noto Sans Arabic …; never one that cannot draw the script, as Noto Emoji for Han), or the slice of it that has `cp` when the source delivers it in slices; else whatever the
/// source's substitution answers for the family, when that has the glyph. The same order as the Write layout's
/// (`uo-docx-layout` `script_substitute_face`).
pub fn family_face<S: FontSource + ?Sized>(src: &S, family: &str, cp: u32, bold: bool, italic: bool) -> Option<Arc<Face>> {
    let has = |f: &Arc<Face>| f.glyph_id(cp) != 0;
    if let Some(f) = src.face_known(family, bold, italic).filter(has) {
        return Some(f);
    }
    if let Some(script) = script_of(cp)
        && let Some(sub) = uo_fonts::catalog::script_substitute_for(&lower(family), script)
    {
        if let Some(f) = src.face_known(sub, bold, italic).filter(has) {
            return Some(f);
        }
        if let Some(slice) = src.cjk_slice_family(sub, cp)
            && let Some(f) = src.face_known(&slice, bold, italic).filter(has)
        {
            return Some(f);
        }
    }
    src.face(family, bold, italic).filter(has)
}

/// PowerPoint's face for a complex-script character whatever the run's face covers (`complex_faces`, each through
/// `src`'s own substitution); `None` for the other classes or when `src` has none of them.
fn complex_face<S: FontSource + ?Sized>(
    src: &S,
    cp: u32,
    bold: bool,
    italic: bool,
    primary: &Face,
    ctx: &FallbackCtx<'_>,
) -> Option<Arc<Face>> {
    let serif = panose_serif(primary.metrics().panose.as_ref().map(|p| &p[..]));
    complex_faces_with(cp, ctx, serif, slot_serif(src, cp, bold, italic, ctx))
        .into_iter()
        .find_map(|fam| family_face(src, fam, cp, bold, italic))
}

/// Whether the run's slot face for `cp` (`a:ea`/`a:cs`, explicit or through the theme) is a serif, when `src` knows the
/// family (`None`: no slot face, or one the host does not have — PowerPoint's measured default then applies).
fn slot_serif<S: FontSource + ?Sized>(src: &S, cp: u32, bold: bool, italic: bool, ctx: &FallbackCtx<'_>) -> Option<bool> {
    let fam = slot_face(cp, ctx)?;
    src.face_known(fam, bold, italic).map(|f| panose_serif(f.metrics().panose.as_ref().map(|p| &p[..])))
}

/// The default [`FontSource::fallback_ctx`]: the first family of PowerPoint's list for `cp`
/// (`uo_dml_render::text::fallback::fallback_families`, serif or sans by the run face's PANOSE) that `src` answers with a
/// face holding the glyph.
pub fn powerpoint_chain<S: FontSource + ?Sized>(
    src: &S,
    cp: u32,
    bold: bool,
    italic: bool,
    primary: &Face,
    ctx: &FallbackCtx<'_>,
) -> Option<Arc<Face>> {
    if cp <= 0x20 {
        return None;
    }
    let serif = panose_serif(primary.metrics().panose.as_ref().map(|p| &p[..]));
    powerpoint_families(cp, ctx, serif, slot_serif(src, cp, bold, italic, ctx))
        .into_iter()
        .find_map(|fam| family_face(src, fam, cp, bold, italic))
}

/// The family PowerPoint draws an unknown latin family in (gate P10): Calibri, through the host's own substitution — the
/// installed Calibri, else its metric-compatible substitute Carlito (`uo_fonts::metric_substitute`).
pub const UNKNOWN_LATIN_FAMILY: &str = "Calibri";

/// The host's [`FontSource`] under the deck's fallback rule (`SlidesRules::ts_fallback_fonts`): the family names of the
/// list may carry the run's fallback context (`uo_dml_render::text::split_face`), split off here before the host sees
/// them; a character the face lacks goes to the TS chain or to PowerPoint's. With `unknown_latin` (a deck whose rules
/// say `!ts_unknown_latin`), a family the host does not know ([`FontSource::face_known`]) is drawn in
/// [`UNKNOWN_LATIN_FAMILY`] before the host's default face.
pub(crate) struct PdfFonts<'a> {
    pub inner: &'a dyn FontSource,
    pub ts: bool,
    pub unknown_latin: bool,
    /// complex-script and right-to-left text shaped (front D; `!SlidesRules::ts_no_bidi`)
    pub shape: bool,
}

impl FontSource for PdfFonts<'_> {
    fn face(&self, family: &str, bold: bool, italic: bool) -> Option<Arc<Face>> {
        let family = split_face(family).0;
        if self.unknown_latin {
            if let Some(f) = self.inner.face_known(family, bold, italic) {
                return Some(f);
            }
            if let Some(f) = self.inner.face_known(UNKNOWN_LATIN_FAMILY, bold, italic) {
                return Some(f);
            }
        }
        self.inner.face(family, bold, italic)
    }

    fn face_known(&self, family: &str, bold: bool, italic: bool) -> Option<Arc<Face>> {
        self.inner.face_known(split_face(family).0, bold, italic)
    }

    fn fallback(&self, cp: u32, bold: bool, italic: bool, primary: &Face) -> Option<Arc<Face>> {
        if self.ts {
            self.inner.fallback(cp, bold, italic, primary)
        } else {
            self.inner.fallback_ctx(cp, bold, italic, primary, &FallbackCtx::default())
        }
    }

    fn fallback_ctx(&self, cp: u32, bold: bool, italic: bool, primary: &Face, ctx: &FallbackCtx<'_>) -> Option<Arc<Face>> {
        if self.ts { self.inner.fallback(cp, bold, italic, primary) } else { self.inner.fallback_ctx(cp, bold, italic, primary, ctx) }
    }

    fn routes_complex(&self) -> bool {
        !self.ts
    }

    fn cjk_slice_family(&self, family: &str, cp: u32) -> Option<String> {
        self.inner.cjk_slice_family(family, cp)
    }

    fn shapes(&self) -> bool {
        self.shape || self.inner.shapes()
    }
}

/// The families the Write layout tries for a character its face lacks (`fallbackOrder`, with Word's measured rules:
/// Thai to Leelawadee UI, CJK to MS Mincho, Hangul to Malgun Gothic), in order: the frozen TS chain, kept in one place
/// as `uo_fonts::catalog::script_fallbacks::word_chain` (this copy's CJK test takes the supplementary ideographic planes).
#[must_use]
pub fn fallback_families(cp: u32, primary: &Face) -> Vec<&'static str> {
    let rules = WordChain { scripts: None, east_asian: true, thai: true, supplementary_cjk: true };
    word_chain(cp, primary.metrics().panose.as_ref().map(|p| &p[..]), rules)
}

/// The default [`FontSource::fallback`]: the first face of [`fallback_families`] (as `src` answers each family, its
/// metric substitutes included) that has a glyph for `cp`.
pub fn fallback_chain<S: FontSource + ?Sized>(src: &S, cp: u32, bold: bool, italic: bool, primary: &Face) -> Option<Arc<Face>> {
    if cp <= 0x20 {
        return None;
    }
    for fam in fallback_families(cp, primary) {
        if let Some(f) = src.face(fam, bold, italic)
            && f.glyph_id(cp) != 0
        {
            return Some(f);
        }
    }
    None
}

impl<F: Fn(&str, bool, bool) -> Option<Arc<Face>>> FontSource for F {
    fn face(&self, family: &str, bold: bool, italic: bool) -> Option<Arc<Face>> {
        self(family, bold, italic)
    }
}

/// A set of faces keyed by family and variant with the substitution rule of the catalog: the exact family
/// (case-insensitive), else its metric-compatible substitute (`uo_fonts::metric_substitute`), else the fallback
/// family. A variant missing in a family answers the family's regular face.
///
/// A character the run's face lacks falls back through [`fallback_chain`], then to any face of the set that has it
/// (the same variant first, in the order the faces were inserted): "the open fonts available".
#[derive(Default)]
pub struct FaceSet {
    faces: FxHashMap<(String, bool, bool), Arc<Face>>,
    /// insertion order, for a deterministic scan
    order: Vec<(String, bool, bool)>,
    fallback: Option<String>,
    /// no per-character fallback at all (the capture's measurer of the B3 logs has none)
    no_glyph_fallback: bool,
    /// where the families asked for and absent are noted ([`FaceSet::record_wanted`])
    wanted: Option<Wanted>,
    /// the slice table of the sliced CJK families ([`FaceSet::set_cjk_slices`])
    cjk: Option<Arc<CjkSliceTable>>,
}

/// The families a PDF asked a [`FaceSet`] for that it lacked (exactly as asked, with the boldness of the variant): the browser's
/// exports fetch the open script substitutes among them and run again (uo-wasm `uo_slides_export_wanted`,
/// `uo_sheet_export_wanted`). Shared by clones; at most [`Wanted::MAX`] entries.
#[derive(Clone, Debug, Default)]
pub struct Wanted(Arc<Mutex<BTreeMap<String, u8>>>);

impl Wanted {
    /// The most families noted (a document naming more is not a font request worth keeping).
    pub const MAX: usize = 4096;

    /// Notes `family` (bold or not) as asked for and absent.
    pub fn note(&self, family: &str, bold: bool) {
        let bit = if bold { 2 } else { 1 };
        let Ok(mut map) = self.0.lock() else { return };
        if let Some(b) = map.get_mut(family) {
            *b |= bit;
        } else if map.len() < Self::MAX {
            map.insert(family.to_owned(), bit);
        }
    }

    /// What was noted (by family, the regular before the bold), and empties it.
    #[must_use]
    pub fn take(&self) -> Vec<(String, bool)> {
        let Ok(mut map) = self.0.lock() else { return Vec::new() };
        let mut out = Vec::new();
        for (family, bits) in std::mem::take(&mut *map) {
            for (bit, bold) in [(1, false), (2, true)] {
                if bits & bit != 0 {
                    out.push((family.clone(), bold));
                }
            }
        }
        out
    }
}

impl FaceSet {
    /// An empty set whose fallback family is `fallback` (lower case, e.g. `liberation sans`).
    #[must_use]
    pub fn new(fallback: &str) -> FaceSet {
        FaceSet { fallback: Some(lower(fallback)), ..FaceSet::default() }
    }

    /// Adds the face of `family` in the given variant.
    pub fn insert(&mut self, family: &str, bold: bool, italic: bool, face: Arc<Face>) {
        let key = (lower(family), bold, italic);
        if !self.faces.contains_key(&key) {
            self.order.push(key.clone());
        }
        self.faces.insert(key, face);
    }

    /// Turns the per-character fallback off (`false`) or on (the default).
    pub fn set_glyph_fallback(&mut self, on: bool) {
        self.no_glyph_fallback = !on;
    }

    /// Notes in `wanted` every family asked for that the set has neither by name nor through its metric substitute.
    pub fn record_wanted(&mut self, wanted: Wanted) {
        self.wanted = Some(wanted);
    }

    /// The sliced CJK families come in slices (`"Noto Sans JP#12"`, the faces given under those names): the script
    /// substitute step of the fallback asks for the slice of the character ([`FontSource::cjk_slice_family`]).
    pub fn set_cjk_slices(&mut self, table: Arc<CjkSliceTable>) {
        self.cjk = Some(table);
    }

    fn exact(&self, family: &str, bold: bool, italic: bool) -> Option<Arc<Face>> {
        let key = lower(family);
        self.faces
            .get(&(key.clone(), bold, italic))
            .or_else(|| self.faces.get(&(key.clone(), bold, false)))
            .or_else(|| self.faces.get(&(key, false, false)))
            .cloned()
    }
}

fn lower(s: &str) -> String {
    s.chars().flat_map(char::to_lowercase).collect()
}

impl FontSource for FaceSet {
    fn face(&self, family: &str, bold: bool, italic: bool) -> Option<Arc<Face>> {
        self.face_known(family, bold, italic).or_else(|| self.fallback.as_deref().and_then(|fb| self.exact(fb, bold, italic)))
    }

    fn face_known(&self, family: &str, bold: bool, italic: bool) -> Option<Arc<Face>> {
        if let Some(f) = self.exact(family, bold, italic) {
            return Some(f);
        }
        let found = uo_fonts::metric_substitute(&lower(family)).and_then(|sub| self.exact(sub, bold, italic));
        if found.is_none()
            && let Some(w) = &self.wanted
        {
            w.note(family, bold);
        }
        found
    }

    fn cjk_slice_family(&self, family: &str, cp: u32) -> Option<String> {
        self.cjk.as_ref()?.slice_of(family, cp).map(|id| slice_family(family, id))
    }

    fn fallback(&self, cp: u32, bold: bool, italic: bool, primary: &Face) -> Option<Arc<Face>> {
        if self.no_glyph_fallback {
            return None;
        }
        fallback_chain(self, cp, bold, italic, primary).or_else(|| self.scan(cp, bold, italic))
    }

    fn fallback_ctx(&self, cp: u32, bold: bool, italic: bool, primary: &Face, ctx: &FallbackCtx<'_>) -> Option<Arc<Face>> {
        if self.no_glyph_fallback {
            return None;
        }
        powerpoint_chain(self, cp, bold, italic, primary, ctx).or_else(|| self.scan(cp, bold, italic))
    }
}

impl FaceSet {
    /// Any face of the set with a glyph for `cp`, the same variant first, in insertion order ("the open fonts available").
    fn scan(&self, cp: u32, bold: bool, italic: bool) -> Option<Arc<Face>> {
        if cp <= 0x20 {
            return None;
        }
        let pick = |same: bool| {
            self.order
                .iter()
                .filter(|k| !same || (k.1 == bold && k.2 == italic))
                .filter_map(|k| self.faces.get(k))
                .find(|f| f.glyph_id(cp) != 0)
                .cloned()
        };
        pick(true).or_else(|| pick(false))
    }
}

/// `measureText(text).width` of the capture's measurer: the advances of the glyphs (a lone surrogate counts as
/// U+FFFD) plus, unless `kerning` is off, the pair kerning between consecutive glyphs, in px at `size_px`; the
/// letter spacing adds `spacing_px` per character, as the canvas does.
#[must_use]
pub fn text_width(face: &Face, size_px: f64, kerning: bool, spacing_px: f64, text: &str) -> f64 {
    let mut units = 0.0f64;
    let mut prev: Option<u32> = None;
    let mut n = 0u32;
    for ch in text.chars() {
        let g = face.glyph_id(u32::from(ch));
        units += f64::from(face.advance_width(g));
        if kerning && let Some(p) = prev {
            units += f64::from(face.kern_units(p, g));
        }
        prev = Some(g);
        n += 1;
    }
    let upem = f64::from(face.metrics().units_per_em);
    let base = units * size_px / upem;
    if spacing_px == 0.0 { base } else { base + spacing_px * f64::from(n) }
}

/// A per-character face chooser: the run's face where it has the glyph, else [`FontSource::fallback`] (memoized
/// per character). Shared by the measure filler, the PDF text and the raster text so the three agree.
pub(crate) struct FaceChooser<'a> {
    pub primary: Arc<Face>,
    pub(crate) fonts: &'a dyn FontSource,
    bold: bool,
    italic: bool,
    /// the run's fallback context (`None`: the source's plain [`FontSource::fallback`])
    ctx: Option<FontFallback>,
    memo: FxHashMap<u32, Option<Arc<Face>>>,
    /// the run is drawn right to left (`TextRun::rtl`, front D): its text is ordered with an RTL base
    pub rtl: bool,
    /// a bullet: PowerPoint draws its signs with the font, never as emoji pictures
    pub bullet: bool,
}

impl<'a> FaceChooser<'a> {
    /// A chooser for a run whose family carried a fallback context (`uo_dml_render::text::split_face`).
    pub(crate) fn with_ctx(
        fonts: &'a dyn FontSource,
        primary: Arc<Face>,
        bold: bool,
        italic: bool,
        ctx: Option<FontFallback>,
    ) -> FaceChooser<'a> {
        FaceChooser { primary, fonts, bold, italic, ctx, memo: FxHashMap::default(), rtl: false, bullet: false }
    }

    /// The emoji font, when the host has it with `cp`.
    fn emoji_face(&self, cp: u32) -> Option<Arc<Face>> {
        if !self.fonts.routes_complex() {
            return None;
        }
        self.fonts.face_known("Segoe UI Emoji", self.bold, self.italic).filter(|f| f.glyph_id(cp) != 0)
    }

    /// The face that draws `cp`: `None` when no face has it (the primary's `.notdef` stands in).
    pub(crate) fn face_for(&mut self, cp: u32) -> Option<Arc<Face>> {
        if let Some(f) = self.memo.get(&cp) {
            return f.clone();
        }
        // PowerPoint: a complex-script character takes the complex-script face even when the run's face has it
        if self.fonts.routes_complex() {
            let ctx = self.ctx.as_ref().map(FallbackCtx::from).unwrap_or_default();
            if let Some(f) = complex_face(self.fonts, cp, self.bold, self.italic, &self.primary, &ctx) {
                self.memo.insert(cp, Some(Arc::clone(&f)));
                return Some(f);
            }
            if asian_sign(cp)
                && asian_run(&ctx)
                && let Some(f) = slot_face(cp, &ctx).and_then(|s| self.fonts.face_known(s, self.bold, self.italic))
                && f.glyph_id(cp) != 0
            {
                self.memo.insert(cp, Some(Arc::clone(&f)));
                return Some(f);
            }
        }
        if self.primary.glyph_id(cp) != 0 {
            return Some(Arc::clone(&self.primary));
        }
        let f = match &self.ctx {
            Some(c) => self.fonts.fallback_ctx(cp, self.bold, self.italic, &self.primary, &FallbackCtx::from(c)),
            None => self.fonts.fallback(cp, self.bold, self.italic, &self.primary),
        };
        self.memo.insert(cp, f.clone());
        f
    }
}

/// One glyph placed along a run: the face that draws it (`None` = no face has the character: the primary's
/// `.notdef` advance, nothing drawn), its glyph id, the character, and the pen position (px from the run's start).
pub(crate) struct Placed {
    pub face: Option<Arc<Face>>,
    pub gid: u32,
    pub cp: u32,
    pub x: f64,
    /// A shaped glyph (front D): the text of its cluster for the ToUnicode (`Some(empty)` for the second and later glyphs
    /// of a cluster) and its offset up (px). `None`: the glyph of `cp` from the cmap.
    pub shaped: Option<Shaped>,
}

/// What a shaped glyph adds to [`Placed`].
pub(crate) struct Shaped {
    pub cluster: Box<[u32]>,
    pub dy: f64,
}

/// The glyphs of `text` placed with the faces of `ch` and the total width: shaped (front D, [`FontSource::shapes`]) when the
/// text holds a complex script or the run is right to left, else [`place_plain`].
pub(crate) fn place_glyphs(ch: &mut FaceChooser<'_>, size_px: f64, kerning: bool, spacing_px: f64, text: &str) -> (Vec<Placed>, f64) {
    #[cfg(feature = "shape")]
    if ch.fonts.shapes()
        && (ch.rtl || has_complex(text))
        && let Some(r) = super::shape::place_shaped(ch, size_px, kerning, spacing_px, text)
    {
        return r;
    }
    place_plain(ch, size_px, kerning, spacing_px, text)
}

/// A complex-script character (`uo_dml_render::text::fallback::CharClass::Complex`) in `text`.
pub(crate) fn has_complex(text: &str) -> bool {
    text.chars().any(|c| {
        uo_dml_render::text::fallback::char_class(u32::from(c), &FallbackCtx::default())
            == uo_dml_render::text::fallback::CharClass::Complex
    })
}

/// The glyphs of `text` placed with the faces of `ch` (advances, the pair kerning between consecutive glyphs of the
/// same face, the letter spacing after every character) and the total width, one glyph per code point. A run its
/// primary face fully covers gives exactly [`text_width`].
pub(crate) fn place_plain(ch: &mut FaceChooser<'_>, size_px: f64, kerning: bool, spacing_px: f64, text: &str) -> (Vec<Placed>, f64) {
    let mut out = Vec::with_capacity(text.len());
    let mut x = 0.0;
    let mut prev: Option<(u32, usize)> = None;
    // an emoji and what modifies it are one picture as wide as an emoji: the selector asks for the emoji font, and what is
    // joined to it (a skin tone, a joiner and the next picture) is part of it
    let mut joined = false;
    let mut it = text.chars().peekable();
    while let Some(c) = it.next() {
        let cp = u32::from(c);
        if matches!(cp, 0x202D | 0x202E) {
            // the direction the layout has chosen: this path has only one
            continue;
        }
        if matches!(cp, 0xFE0E | 0xFE0F | 0x200D | 0x1F3FB..=0x1F3FF) && prev.is_some() {
            joined = cp == 0x200D && out.last().is_some_and(|p: &Placed| p.cp >= 0x2190);
            continue;
        }
        if std::mem::take(&mut joined) {
            continue;
        }
        // the picture of a key: the digit and the key in the room of one emoji
        if uo_dml_render::text::emoji::is_key(c) {
            let mut rest = it.clone();
            let _ = rest.next_if_eq(&'\u{fe0f}');
            if rest.next() == Some(KEYCAP)
                && let Some(f) = ch.emoji_face(u32::from(KEYCAP))
                && let Some(whole) = ch.emoji_face(0x1F600)
            {
                let em = |gid: u32| f64::from(f.advance_width(gid)) * size_px / f64::from(f.metrics().units_per_em);
                let room = f64::from(whole.advance_width(whole.glyph_id(0x1F600))) * size_px / f64::from(whole.metrics().units_per_em);
                let digit = f.glyph_id(cp);
                let at = x + (room - em(digit)) / 2.0;
                out.push(Placed { face: Some(Arc::clone(&f)), gid: digit, cp, x: at, shaped: None });
                let (key, after) = (f.glyph_id(u32::from(KEYCAP)), at + em(digit));
                out.push(Placed { gid: key, face: Some(f), cp: u32::from(KEYCAP), x: after, shaped: None });
                x += room + spacing_px;
                prev = None;
                it = rest;
                continue;
            }
        }
        // the selector asks for the emoji font where the run's own has no such glyph; a picture by default needs no selector
        let asks = match it.peek() {
            Some('\u{fe0f}') => ch.primary.glyph_id(cp) == 0,
            Some('\u{fe0e}') => false,
            _ => !ch.bullet && uo_dml_render::text::emoji::is_picture(c) && ch.primary.glyph_id(cp) == 0,
        };
        let emoji = if asks { ch.emoji_face(cp) } else { None };
        let face = emoji.or_else(|| ch.face_for(cp));
        let (gid, adv_face) = match &face {
            Some(f) => (f.glyph_id(cp), Arc::clone(f)),
            None => (0, Arc::clone(&ch.primary)),
        };
        let id = Arc::as_ptr(&adv_face) as usize;
        let upem = f64::from(adv_face.metrics().units_per_em);
        if kerning
            && let Some((pg, pid)) = prev
            && pid == id
            && face.is_some()
        {
            x += f64::from(adv_face.kern_units(pg, gid)) * size_px / upem;
        }
        // an emoji that no selector follows is a picture too, in the room its glyph has as text; not in a bullet, nor in the font
        // that stands for the symbol fonts the host lacks
        let sign = !ch.bullet && it.peek() != Some(&'\u{fe0e}') && uo_dml_render::text::emoji::is_emoji(c);
        let symbols =
            |ch: &FaceChooser<'_>| ch.fonts.face_known("Segoe UI Symbol", ch.bold, ch.italic).is_some_and(|f| Arc::ptr_eq(&f, &ch.primary));
        let picture = if sign && !symbols(ch) { ch.emoji_face(cp) } else { None };
        out.push(match picture {
            Some(f) => Placed { gid: f.glyph_id(cp), face: Some(f), cp, x, shaped: None },
            None => Placed { face: face.clone(), gid, cp, x, shaped: None },
        });
        let room = f64::from(adv_face.advance_width(gid)) / upem;
        // several people, or a flag with a picture on it, are one glyph with a room of its own
        #[cfg(feature = "shape")]
        let room = if matches!(it.peek(), Some('\u{200d}' | '\u{fe0f}' | '\u{1f3fb}'..='\u{1f3ff}'))
            && ch.fonts.shapes()
            && let Some(f) = ch.emoji_face(cp).filter(|f| Arc::ptr_eq(f, &adv_face))
            && let Some(sequence) = emoji_sequence(c, it.clone())
            && let Some(own) = super::shape::sequence_advance(&f, &sequence)
        {
            own
        } else {
            room
        };
        x += room * size_px + spacing_px;
        prev = face.is_some().then_some((gid, id));
    }
    (out, x)
}

/// The emoji that starts with `c` and goes on in `rest`, when joiners put more than one picture into it.
#[cfg(feature = "shape")]
fn emoji_sequence(c: char, rest: std::iter::Peekable<std::str::Chars<'_>>) -> Option<String> {
    // the longest ones are families and people with an occupation: ten characters
    const LONGEST: usize = 16;
    let mut out = String::from(c);
    let mut joined = false;
    for c in rest.take(LONGEST) {
        match c {
            _ if out.ends_with('\u{200d}') => {}
            '\u{200d}' => joined = true,
            '\u{fe0f}' | '\u{1f3fb}'..='\u{1f3ff}' => {}
            _ => break,
        }
        out.push(c);
    }
    joined.then_some(out)
}

/// [`text_width`] with the per-character fallback of `fonts`: the same number when `face` has every character.
#[must_use]
#[allow(clippy::too_many_arguments)]
pub fn text_width_in(
    fonts: &dyn FontSource,
    face: &Arc<Face>,
    bold: bool,
    italic: bool,
    size_px: f64,
    kerning: bool,
    spacing_px: f64,
    text: &str,
) -> f64 {
    text_width_ctx(fonts, face, bold, italic, size_px, kerning, spacing_px, text, None)
}

/// [`text_width_in`] for a run with a fallback context.
#[allow(clippy::too_many_arguments)]
pub(crate) fn text_width_ctx(
    fonts: &dyn FontSource,
    face: &Arc<Face>,
    bold: bool,
    italic: bool,
    size_px: f64,
    kerning: bool,
    spacing_px: f64,
    text: &str,
    ctx: Option<&FontFallback>,
) -> f64 {
    let complex = (fonts.routes_complex() || fonts.shapes()) && has_complex(text);
    let signs =
        fonts.routes_complex() && ctx.is_some_and(|c| asian_run(&FallbackCtx::from(c))) && text.chars().any(|c| asian_sign(u32::from(c)));
    if !complex && !signs && text.chars().all(|c| face.glyph_id(u32::from(c)) != 0) {
        return text_width(face, size_px, kerning, spacing_px, text);
    }
    let mut ch = FaceChooser::with_ctx(fonts, Arc::clone(face), bold, italic, ctx.cloned());
    // a complex text the source shapes measures shaped (front D)
    let shaped = complex && fonts.shapes();
    if !shaped && text.chars().all(|c| ch.face_for(u32::from(c)).is_none_or(|f| Arc::ptr_eq(&f, face))) {
        return text_width(face, size_px, kerning, spacing_px, text);
    }
    place_glyphs(&mut ch, size_px, kerning, spacing_px, text).1
}

/// The answers to `reqs`, written into `table`. Unknown faces answer 0-width text (nothing to measure with);
/// metafile probes (A8, A13, A14) are answered from the same faces (A14: never decodable here).
pub fn fill_measures(deck: &Deck, fonts: &dyn FontSource, table: &mut MeasureTable, reqs: &[MeasureReq]) {
    let rules = deck.rules();
    let src = deck.source();
    fill_measures_with(
        fonts,
        table,
        reqs,
        &MeasureRules {
            ts_fallback_fonts: rules.ts_fallback_fonts,
            ts_first_baseline: rules.ts_first_baseline,
            unknown_latin: !rules.ts_unknown_latin,
            shape: !rules.ts_no_bidi,
        },
        &src,
    );
}

/// The rules [`fill_measures_with`] answers under (a deck's are its `SlidesRules`).
#[derive(Clone, Copy, Debug, Default)]
pub struct MeasureRules {
    /// The frozen TS fallback chain instead of PowerPoint's.
    pub ts_fallback_fonts: bool,
    /// The hhea font box of the first-line baseline (the TS) instead of PowerPoint's OS/2 line box.
    pub ts_first_baseline: bool,
    /// PowerPoint's face for an unknown latin family, [`UNKNOWN_LATIN_FAMILY`] (gate P10; a deck's
    /// `!SlidesRules::ts_unknown_latin`). Off by default: a host without a deck (the Sheet print's drawings) keeps its own
    /// default face.
    pub unknown_latin: bool,
    /// Complex-script and right-to-left text measured shaped (front D; a deck's `!SlidesRules::ts_no_bidi`).
    pub shape: bool,
}

/// [`fill_measures`] without a deck: the media sizes come from `media` (the Sheet print's drawings, whose package is not a
/// deck).
pub fn fill_measures_with(
    fonts: &dyn FontSource,
    table: &mut MeasureTable,
    reqs: &[MeasureReq],
    rules: &MeasureRules,
    media_src: &dyn PartSource,
) {
    // the fallback rule and the context-carrying family names (a no-op over a source already wrapped)
    let policy = PdfFonts { inner: fonts, ts: rules.ts_fallback_fonts, unknown_latin: rules.unknown_latin, shape: rules.shape };
    let fonts: &dyn FontSource = &policy;
    // the font box of the first-line baseline: PowerPoint's OS/2 line box, or the hhea metrics the TS measured
    let ppt_box = !rules.ts_first_baseline;
    for r in reqs {
        match r {
            MeasureReq::CharAt1000 { face, ch } => {
                let cx = split_face(&face.family).1;
                let w = face_of(fonts, face).map_or(0.0, |f| {
                    text_width_ctx(fonts, &f, face.bold, face.italic, 1000.0, false, 0.0, ch.encode_utf8(&mut [0; 4]), cx.as_ref())
                });
                table.set_char_at_1000(face, *ch, w);
            }
            MeasureReq::KernAt1000 { face, text } => {
                let cx = split_face(&face.family).1;
                let (w0, w1) = face_of(fonts, face).map_or((0.0, 0.0), |f| {
                    (
                        text_width_ctx(fonts, &f, face.bold, face.italic, 1000.0, false, 0.0, text, cx.as_ref()),
                        text_width_ctx(fonts, &f, face.bold, face.italic, 1000.0, true, 0.0, text, cx.as_ref()),
                    )
                });
                table.set_kern_at_1000(face, text, w0, w1);
            }
            MeasureReq::Width(k) => {
                let w = face_of(fonts, &k.face).map_or(0.0, |f| string_width(fonts, &f, k));
                table.set_width(k, w);
            }
            MeasureReq::Metrics(k) => {
                let m = face_of(fonts, &k.face).map_or_else(TextMetrics::default, |f| string_metrics(fonts, &f, k, ppt_box));
                table.set_metrics(k, m);
            }
            MeasureReq::FontAvailable { family } => table.set_font_available(family, fonts.face_known(family, false, false).is_some()),
            // the face the family resolves to is symbol-encoded: the font itself or its stand-in (compiled into the native
            // library, `uo-fonts` feature `symbol-fonts`), which then draws the codes in the PDF too
            MeasureReq::SymbolFace { family } => {
                table.set_symbol_face(family, fonts.face(family, false, false).is_some_and(|f| f.is_symbol_font()));
            }
            MeasureReq::ImageSize { media } => {
                let size = media_src.media_entry(*media).and_then(|(_, b)| picture_size(&b)).unwrap_or((96.0, 96.0));
                table.set_image_size(*media, size.0, size.1);
            }
            MeasureReq::MetaText { font, text } => {
                let (family, bold, italic, px) = raw_css_font(font);
                let w = fonts.face(&family, bold, italic).map_or(0.0, |f| text_width_in(fonts, &f, bold, italic, px, true, 0.0, text));
                table.set_meta_text(font, text, w, 0.9 * px, 0.21 * px);
            }
            MeasureReq::MetaDecode { key, .. } => table.set_meta_decoded(key, None),
        }
    }
}

fn face_of(fonts: &dyn FontSource, key: &FaceKey) -> Option<Arc<Face>> {
    fonts.face(&key.family, key.bold, key.italic)
}

fn string_width(fonts: &dyn FontSource, f: &Arc<Face>, k: &StringKey) -> f64 {
    let cx = split_face(&k.face.family).1;
    let (b, i) = (k.face.bold, k.face.italic);
    text_width_ctx(fonts, f, b, i, k.size_px.value(), k.kerning != Kerning::None, k.letter_spacing_px.value(), &k.text, cx.as_ref())
}

/// `measureText` of a string: the advances, the hhea ascent/descent as the ink box, and as the font box either the hhea
/// metrics (the TS) or, `ppt_box`, PowerPoint's line box from the OS/2 table (`uo_dml_render::text::ppt_line_box`; a face
/// without OS/2 win metrics keeps hhea).
fn string_metrics(fonts: &dyn FontSource, f: &Arc<Face>, k: &StringKey, ppt_box: bool) -> TextMetrics {
    let px = k.size_px.value();
    let m = f.metrics();
    let upem = f64::from(m.units_per_em);
    let w = string_width(fonts, f, k);
    let asc = f64::from(m.ascender) * px / upem;
    let desc = -f64::from(m.descender) * px / upem;
    let (fa, fd) = if ppt_box && (m.us_win_ascent > 0 || m.us_win_descent > 0 || m.fs_selection & 0x80 != 0) {
        let (a, d) = uo_dml_render::text::ppt_line_box(
            m.us_win_ascent,
            m.us_win_descent,
            m.s_typo_ascender,
            m.s_typo_descender,
            m.s_typo_line_gap,
            m.fs_selection & 0x80 != 0,
        );
        (a * px / upem, d * px / upem)
    } else {
        (asc, desc)
    };
    TextMetrics {
        width: w,
        actual_left: 0.0,
        actual_right: w,
        actual_ascent: asc,
        actual_descent: desc,
        font_ascent: Some(fa),
        font_descent: Some(fd),
    }
}

/// The natural size of a picture from its header (PNG, GIF, BMP, TIFF, JPEG); `None` when it is none of them.
fn picture_size(b: &[u8]) -> Option<(f64, f64)> {
    if let Some(j) = uo_image::jpeg_info(b) {
        return Some((f64::from(j.width), f64::from(j.height)));
    }
    let s = uo_image::image_pixel_size(b)?;
    Some((f64::from(s.width), f64::from(s.height)))
}

/// `[italic ][bold ]<n>px "<family>"...` of a raw CSS font as the metafile players write it: the first family,
/// the weight and the size (12 px when none).
pub(super) fn raw_css_font(font: &str) -> (String, bool, bool, f64) {
    let italic = split_js_space(font).any(|t| t == "italic" || t == "oblique");
    let bold = split_js_space(font).any(|t| t == "bold" || matches!(t, "600" | "700" | "800" | "900"));
    let mut px = 12.0;
    let mut family = String::new();
    if let Some(i) = font.find("px") {
        let head = font.get(..i).unwrap_or("");
        let start = head.rfind(|c: char| !(c.is_ascii_digit() || c == '.')).map_or(0, |p| p + 1);
        let n = uo_jsnum::parse::parse_float(head.get(start..).unwrap_or(""));
        px = if n.is_nan() { 12.0 } else { n };
        let rest = trim(font.get(i + 2..).unwrap_or(""));
        let first = trim(rest.split(',').next().unwrap_or(""));
        family = first.trim_matches(|c| c == '"' || c == '\'').to_owned();
    }
    (family, bold, italic, px)
}
