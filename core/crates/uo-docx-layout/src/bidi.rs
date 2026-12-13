//! Bidi and shaping of a Write paragraph (front C of the "every script" plan; record `uo-docx-layout.md` "Bidi and
//! shaping (front C)"). Measured in Word 365 (`write/tools/bidi-lab/layout.mjs`, fixtures
//! `core/tests/fixtures/bidi-oracle/layout/`):
//!
//! - a `w:bidi` paragraph is the mirror of its logical layout: `w:ind left`/`start` is the indent on the RIGHT (the
//!   start), `right`/`end` the left one, the first-line/hanging indent at the start; `jc` left/start aligns to the
//!   right edge, right/end to the left, both/distribute as in LTR; tab stops (default grid and custom) are measured
//!   from the right edge, a "left" stop is a start stop; the list number sits at the start (right) edge;
//! - the line's visual order is `uo_text::bidi` with `BidiRules::WORD` (runs as isolates, `w:rtl` runs), resolved per
//!   line; tabs split a line into segments placed by the logical layout, the glyphs of each segment reordered inside
//!   it;
//! - complex-script runs are shaped (`uo_fonts::shape`) with the features Word applies (`liga`, `calt`, `clig`, `curs`,
//!   `rclt` and the script's own): items are split by face, size and level, NOT by other formatting (Word joins and
//!   ligates across a colour change, `shape-ara-split-run`); a cluster's advance is the sum of its glyphs', on Word's
//!   width scale; ZWJ/ZWNJ are shaped (no glyph of their own);
//! - Thai, Lao, Khmer and Myanmar text breaks between grapheme clusters (`wrap-thai`: Word, without a word
//!   dictionary, breaks Thai inside words).
//!
//! A paragraph without right-to-left text, `w:rtl` runs, explicit controls or complex scripts gets nothing here (the
//! Latin layout, the TS-parity replays and the corpus numbers do not move); `LayoutOptions::ts_no_bidi` turns it all
//! off.

use std::sync::Arc;

use uo_fonts::read::Tag;
use uo_fonts::shape::{self as sh, ClusterLevel, FeatureSetting, Script, ShapeRequest, ShapeScratch, ShapedGlyph};
use uo_text::bidi::{self as tb, BaseDirection, BidiParagraph, BidiRules, BidiScratch, Level, RunSpan};

use crate::engine::Cx;
use crate::error::{LResult, LayoutError};
use crate::lines::{GlyphSrc, Line, PlacedGlyph};
use crate::para::{Glyph, GlyphFlags, GlyphKind, PreparedPara, RunStyle};

/// One glyph of a shaped cluster, in font units: its id and where it is drawn from the cluster's left edge (`dx`,
/// pen advances of the glyphs before it in the cluster included) and above the baseline (`dy`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ShapedPiece {
    pub gid: u32,
    pub dx: i32,
    pub dy: i32,
}

/// `Glyph::shaped`: the glyph is a shaped cluster's first code point (`len` pieces from `start` in
/// [`PreparedPara::shaped`], the cluster covering `chars` paragraph glyphs) or a later one (`len == 0`: no advance, no
/// ink; the cluster's head draws it).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ShapeRef {
    pub start: u32,
    pub len: u16,
    pub chars: u16,
}

impl ShapeRef {
    /// A later code point of a cluster.
    pub const CONT: ShapeRef = ShapeRef { start: 0, len: 0, chars: 0 };

    #[must_use]
    pub fn is_head(self) -> bool {
        self.len > 0
    }
}

/// The resolved levels of a paragraph and where each glyph's text starts in the bidi text (one entry per glyph and
/// one past the end; ZWJ/ZWNJ sit between their neighbours' units).
#[derive(Clone, Debug)]
pub struct ParaBidi {
    pub para: BidiParagraph,
    pub units: Vec<u32>,
}

impl ParaBidi {
    fn unit(&self, k: usize) -> u32 {
        self.units.get(k).copied().unwrap_or_else(|| self.units.last().copied().unwrap_or(0))
    }
}

/// The features of a complex-script item: Word's measured set (`liga` decides Arial's and Times New Roman's Allah and
/// riyal ligatures, `shape-ara-*`; the contextual ones are not separable on the lab's fonts and are HarfBuzz's
/// defaults); `kern` and `dist` stay off as for Latin text without `w:kern`.
const FEATURES: [FeatureSetting; 5] = [
    FeatureSetting::on(Tag(*b"liga")),
    FeatureSetting::on(Tag(*b"calt")),
    FeatureSetting::on(Tag(*b"clig")),
    FeatureSetting::on(Tag(*b"curs")),
    FeatureSetting::on(Tag(*b"rclt")),
];

/// The code points whose script may need the shaper (a cheap pre-filter; [`sh::itemize`] gives the exact script).
fn complex_cp(cp: u32) -> bool {
    matches!(cp,
        0x0590..=0x08FF | 0x0900..=0x0DFF | 0x0E00..=0x0FFF | 0x1000..=0x109F | 0x1700..=0x18AF | 0x1900..=0x1AAF
        | 0x1B00..=0x1C4F | 0xA800..=0xA8FF | 0xA900..=0xAAFF | 0xABC0..=0xABFF | 0xFB1D..=0xFDFF | 0xFE70..=0xFEFF
        | 0x10800..=0x10FFF | 0x11000..=0x11FFF | 0x1E800..=0x1EEFF)
}

/// A character that makes a paragraph need the bidi algorithm: strong right-to-left, Arabic numbers, explicit
/// controls.
fn rtl_like(cp: u32) -> bool {
    use tb::BidiClass as C;
    cp >= 0x0590 && matches!(tb::bidi_class(cp), C::R | C::AL | C::AN | C::RLE | C::RLO | C::RLI | C::FSI | C::LRE | C::LRO | C::LRI)
        || matches!(cp, 0x202A..=0x202E | 0x2066..=0x2069)
}

/// Scripts Word breaks between grapheme clusters (no spaces between words).
fn cluster_breaks(s: Script) -> bool {
    s == Script::THAI || s == Script::LAO || s == Script::KHMER || s == Script::MYANMAR
}

/// The text of a glyph in the bidi text.
fn push_glyph_units(g: &Glyph, text: &mut Vec<u16>) {
    let one = match g.kind {
        GlyphKind::Tab => Some(0x09),
        GlyphKind::Lb | GlyphKind::Pb | GlyphKind::Cb => Some(0x2028),
        GlyphKind::Obj | GlyphKind::Box => Some(0xFFFC),
        _ if g.math.is_some() => Some(0xFFFC),
        _ => None,
    };
    match one {
        Some(u) => text.push(u),
        None if g.ch.len > 0 => text.extend_from_slice(g.ch.as_units()),
        None => {
            let mut b = [0u16; 2];
            let c = char::from_u32(g.cp).unwrap_or('\u{FFFD}');
            text.extend_from_slice(c.encode_utf16(&mut b));
        }
    }
}

/// The glyph whose text holds unit `u`.
fn glyph_at(units: &[u32], u: u32) -> usize {
    units.partition_point(|&s| s <= u).saturating_sub(1)
}

/// Resolves a prepared paragraph's levels and shapes its complex-script runs: `Some` when the paragraph needs
/// reordering, `None` for an all-LTR one. `joiners` are the ZWJ/ZWNJ the preparation dropped (`(glyph index they
/// precede, code unit)`, in order). Shaped clusters are written into `glyphs` (advances, [`ShapeRef`]s) and `shaped`.
pub(crate) fn prepare(
    cx: &mut Cx<'_, '_>,
    glyphs: &mut [Glyph],
    styles: &[RunStyle],
    rtl: bool,
    joiners: &[(u32, u16)],
    shaped: &mut Vec<ShapedPiece>,
) -> LResult<Option<Arc<ParaBidi>>> {
    let style_rtl = |g: &Glyph| styles.get(g.style.0 as usize).is_some_and(|s| s.rpr.rtl == Some(true));
    let need_bidi = rtl || glyphs.iter().any(|g| rtl_like(g.cp) || style_rtl(g));
    let need_shape = glyphs.iter().any(|g| g.kind == GlyphKind::Char && complex_cp(g.cp));
    if !need_bidi && !need_shape {
        return Ok(None);
    }
    // the bidi text: the glyphs' text, the joiners between them
    let mut text: Vec<u16> = Vec::with_capacity(glyphs.len() + joiners.len());
    let mut units: Vec<u32> = Vec::with_capacity(glyphs.len() + 1);
    let mut js = joiners.iter().peekable();
    let len32 = |n: usize| u32::try_from(n).map_err(|_| LayoutError::Internal("bidi: paragraph too long"));
    for (k, g) in glyphs.iter().enumerate() {
        while let Some(&&(at, u)) = js.peek() {
            if at as usize > k {
                break;
            }
            text.push(u);
            js.next();
        }
        units.push(len32(text.len())?);
        push_glyph_units(g, &mut text);
    }
    text.extend(js.map(|&(_, u)| u));
    units.push(len32(text.len())?);
    cx.budget.charge(text.len() as u64)?;

    let mut para = BidiParagraph::default();
    if need_bidi {
        let mut runs: Vec<RunSpan> = Vec::new();
        for (k, g) in glyphs.iter().enumerate() {
            let (s, e) = (units.get(k).copied().unwrap_or(0), units.get(k + 1).copied().unwrap_or(0));
            let r = style_rtl(g);
            match runs.last_mut() {
                Some(last) if last.rtl == r && last.range.end == s => last.range.end = e,
                _ => runs.push(RunSpan { range: s..e, rtl: r }),
            }
        }
        let base = if rtl { BaseDirection::Rtl } else { BaseDirection::Ltr };
        tb::resolve_utf16(&text, base, &runs, &[], &BidiRules::WORD, &mut BidiScratch::new(), &mut para);
    }
    if need_shape {
        shape_runs(cx, glyphs, styles, &text, &units, &para, shaped)?;
    }
    if !rtl && para.is_all_ltr() {
        return Ok(None);
    }
    Ok(Some(Arc::new(ParaBidi { para, units })))
}

/// Shapes the complex-script items of every stretch of characters of one face and size.
fn shape_runs(
    cx: &mut Cx<'_, '_>,
    glyphs: &mut [Glyph],
    styles: &[RunStyle],
    text: &[u16],
    units: &[u32],
    para: &BidiParagraph,
    shaped: &mut Vec<ShapedPiece>,
) -> LResult<()> {
    let levels: Vec<u8> = (0..text.len()).map(|u| para.level_at(u32::try_from(u).unwrap_or(u32::MAX)).number()).collect();
    let mut scratch = ShapeScratch::new();
    let mut items = Vec::new();
    let mut out: Vec<ShapedGlyph> = Vec::new();
    let shapeable = |g: &Glyph| g.kind == GlyphKind::Char && g.math.is_none() && g.sub_gid.is_none() && g.lig_start.is_none();
    let mut k = 0usize;
    while k < glyphs.len() {
        let Some(g0) = glyphs.get(k) else { break };
        if !shapeable(g0) {
            k += 1;
            continue;
        }
        // a stretch of characters of one face and size (the joiners up to the next glyph's text included)
        let (face, size) = (g0.face, g0.size_pt);
        #[expect(clippy::float_cmp, reason = "one size, compared exactly as the run keys do")]
        let e = k + glyphs.get(k..).unwrap_or(&[]).iter().take_while(|g| shapeable(g) && g.face == face && g.size_pt == size).count();
        if !glyphs.get(k..e).unwrap_or(&[]).iter().any(|g| complex_cp(g.cp)) {
            k = e.max(k + 1);
            continue;
        }
        let (u0, u1) = (units.get(k).copied().unwrap_or(0), units.get(e).copied().unwrap_or(0));
        let font = cx.fonts.face(face).cloned().ok_or(LayoutError::Internal("bidi: face"))?;
        let synth = cx.fonts.entry(face).is_some_and(|en| en.answer.synth_bold);
        let max_units = font.limits().max_shape_units;
        items.clear();
        sh::itemize(
            text.get(u0 as usize..u1 as usize).unwrap_or(&[]),
            levels.get(u0 as usize..u1 as usize).unwrap_or(&[]),
            max_units,
            &mut items,
        );
        for it in &items {
            if !sh::needs_shaping(it.script, 0) {
                continue;
            }
            let range = it.range.start + u0..it.range.end + u0;
            let first = glyph_at(units, range.start);
            let st = glyphs.get(first).and_then(|g| styles.get(g.style.0 as usize));
            // Word's language of complex-script text: `w:lang/@w:bidi` (else `@w:val`)
            let lang = st.and_then(|s| s.rpr.lang.as_deref()).and_then(|l| l.bidi.as_deref().or(l.val.as_deref()));
            let req = ShapeRequest {
                text,
                range: range.clone(),
                script: it.script,
                direction: sh::Dir::of_level(it.level),
                language: lang.filter(|l| !l.is_empty()),
                features: &FEATURES,
                cluster_level: ClusterLevel::MonotoneCharacters,
            };
            out.clear();
            cx.budget.charge(u64::from(range.end - range.start))?;
            if font.shape(&req, &mut scratch, &mut out).is_err() {
                continue; // the per-code-point measure stays
            }
            apply_item(glyphs, styles, units, &font, synth, &out, range.clone(), shaped)?;
            if cluster_breaks(it.script) {
                cluster_break_points(glyphs, units, text, range);
            }
        }
        k = e.max(k + 1);
    }
    Ok(())
}

/// Writes one shaped item into the glyphs: the head of each cluster gets the cluster's pieces and advance, the other
/// code points of the cluster none.
#[expect(clippy::too_many_arguments, reason = "one shaped item and where it goes")]
fn apply_item(
    glyphs: &mut [Glyph],
    styles: &[RunStyle],
    units: &[u32],
    font: &uo_fonts::Face,
    synth: bool,
    out: &[ShapedGlyph],
    range: std::ops::Range<u32>,
    shaped: &mut Vec<ShapedPiece>,
) -> LResult<()> {
    let item_end = glyph_at(units, range.end.saturating_sub(1)) + 1;
    // the clusters' heads (paragraph glyph indices), in visual order, with their glyphs
    let mut groups: Vec<(usize, std::ops::Range<usize>)> = Vec::new();
    for (i, g) in out.iter().enumerate() {
        let h = glyph_at(units, g.cluster);
        match groups.last_mut() {
            Some((lh, r)) if *lh == h => r.end = i + 1,
            _ => groups.push((h, i..i + 1)),
        }
    }
    let mut heads: Vec<usize> = groups.iter().map(|(h, _)| *h).collect();
    heads.sort_unstable();
    heads.dedup();
    let upm = f64::from(font.metrics().units_per_em.max(1));
    for (h, r) in &groups {
        let h = *h;
        let next = heads.iter().copied().find(|&x| x > h).unwrap_or(item_end).max(h + 1);
        let Some(head) = glyphs.get(h) else { continue };
        if head.kind != GlyphKind::Char || head.shaped.is_some() {
            continue; // a second group of one cluster (not monotone): its glyphs stay with the first
        }
        let st = styles.get(head.style.0 as usize).ok_or(LayoutError::Internal("bidi: style"))?;
        let rpr = &st.rpr;
        let start = u32::try_from(shaped.len()).map_err(|_| LayoutError::Internal("bidi: shaped glyphs"))?;
        let mut pen: i64 = 0;
        for g in out.get(r.clone()).unwrap_or(&[]) {
            let dx = i32::try_from(pen + i64::from(g.x_offset)).unwrap_or(0);
            shaped.push(ShapedPiece { gid: g.gid, dx, dy: g.y_offset });
            pen += i64::from(g.x_advance);
        }
        let len = u16::try_from(r.len()).unwrap_or(u16::MAX);
        let chars = u16::try_from(next - h).unwrap_or(u16::MAX);
        // Word's width model: the cluster's font units at the size (floored to 1/4096 pt), the horizontal scale on the
        // average width, the synthetic bold and `w:spacing` per character
        let hs = match rpr.w.map(crate::model::JsNumber::to_number) {
            Some(w) if uo_jsnum::conv::truthy(w) && w != 100.0 => w,
            _ => 100.0,
        };
        #[expect(clippy::cast_precision_loss, reason = "font units of one cluster")]
        let units_sum = pen as f64;
        let units_w = if hs == 100.0 { units_sum } else { crate::para::scaled_units(units_sum, font, hs) };
        let size = head.size_pt;
        let mut adv = crate::para::word_width(units_w, size, upm);
        if synth {
            adv += ((size * 20.0) / 2048.0) * (hs / 100.0);
        }
        if let Some(sp) = rpr.spacing.map(crate::model::JsNumber::to_number).filter(|&s| uo_jsnum::conv::truthy(s)) {
            adv += crate::para::spacing_twips(sp);
        }
        if let Some(g) = glyphs.get_mut(h) {
            g.adv = adv;
            g.kern_adj = uo_render::OptF64::NONE;
            g.shaped = Some(ShapeRef { start, len, chars });
        }
        for j in h + 1..next {
            if let Some(g) = glyphs.get_mut(j)
                && g.kind == GlyphKind::Char
            {
                g.adv = 0.0;
                g.kern_adj = uo_render::OptF64::NONE;
                g.shaped = Some(ShapeRef::CONT);
            }
        }
    }
    Ok(())
}

/// Break opportunities between the grapheme clusters of a Thai/Lao/Khmer/Myanmar item.
fn cluster_break_points(glyphs: &mut [Glyph], units: &[u32], text: &[u16], range: std::ops::Range<u32>) {
    let (u0, u1) = (range.start as usize, range.end as usize);
    let Some(t) = text.get(u0..u1) else { return };
    for b in uo_text::grapheme::boundaries(t) {
        let Ok(b) = u32::try_from(b) else { continue };
        let at = range.start + b;
        if b == 0 || at >= range.end {
            continue;
        }
        let j = glyph_at(units, at);
        if j == 0 || units.get(j).copied() != Some(at) {
            continue;
        }
        if let Some(g) = glyphs.get_mut(j - 1)
            && g.kind == GlyphKind::Char
        {
            g.flags.set(GlyphFlags::BREAK_AFTER, true);
        }
    }
}

/// The mirror axis of a right-to-left paragraph's line frame (frame coordinates): the column's two edges summed — the
/// frame with the indents is `[left, right]`, the column `[left − ind_left, right + ind_right]` (physical indents);
/// in a gap between floats, the gap's own edges.
#[must_use]
pub fn mirror_axis(p: &PreparedPara, left: f64, right: f64, gap: bool) -> f64 {
    if gap { left + right } else { (left - p.ind_left) + (right + p.ind_right) }
}

/// Turns a line laid out in logical order (a right-to-left paragraph: in the mirrored frame) into its visual
/// placement: the mirror about `axis` for a right-to-left paragraph, then the glyphs of each tab-separated segment in
/// their visual order inside the segment's extent; `PlacedGlyph::rtl` set for the odd-level glyphs (drawn mirrored).
pub fn visual_line(p: &PreparedPara, line: &mut Line, axis: Option<f64>) {
    if let Some(a) = axis {
        for q in line.placed.iter_mut().chain(line.marker.iter_mut().flatten()) {
            q.x = a - q.x - q.w;
        }
        line.x_start = a - line.x_start - line.width;
        line.hr_frame = line.hr_frame.map(|(l, r)| (a - r, a - l));
    }
    let Some(b) = p.bidi.as_deref() else { return };
    let (u0, u1) = (b.unit(line.start as usize), b.unit(line.end as usize));
    if u1 <= u0 {
        return;
    }
    let mut scratch = BidiScratch::new();
    let mut order: Vec<u32> = Vec::new();
    let mut levels: Vec<Level> = Vec::new();
    tb::line_visual_to_logical(&b.para, u0..u1, &mut scratch, &mut order);
    tb::line_levels(&b.para, u0..u1, &mut scratch, &mut levels);
    let n = (u1 - u0) as usize;
    let mut rank = vec![u32::MAX; n];
    for (v, &u) in order.iter().enumerate() {
        if let Some(r) = u.checked_sub(u0).and_then(|i| rank.get_mut(i as usize)) {
            *r = u32::try_from(v).unwrap_or(u32::MAX);
        }
    }
    let unit_of = |k: u32| b.unit(k as usize).saturating_sub(u0) as usize;
    // a key per placed glyph: its visual rank (×2; an automatic hyphen next to its letter, on the side the letter's
    // direction puts the end) and its direction
    let key = |q: &PlacedGlyph| -> (u64, bool) {
        let (k, hyphen) = match q.g {
            GlyphSrc::Para(k) => (k, false),
            GlyphSrc::AutoHyphen(k) => (k, true),
            GlyphSrc::Marker(_) => return (0, false),
        };
        let u = unit_of(k);
        let r = u64::from(rank.get(u).copied().unwrap_or(u32::MAX)) * 2 + 1;
        let rtl = levels.get(u).is_some_and(|l| l.is_rtl());
        (if hyphen { if rtl { r - 1 } else { r + 1 } } else { r }, rtl)
    };
    let tab = |q: &PlacedGlyph| matches!(q.g, GlyphSrc::Para(k) if p.glyphs.get(k as usize).is_some_and(|g| g.kind == GlyphKind::Tab));
    // the line's trailing white space (logical end) keeps its place past the content: Word draws the justified or
    // aligned content where the logical layout put it (`mixed-wrap-rtl`: the English run's trailing space at a wrap
    // does not move the line)
    let blank = |q: &PlacedGlyph| matches!(q.g, GlyphSrc::Para(k) if p.glyphs.get(k as usize).is_some_and(|g| matches!(g.kind, GlyphKind::Space | GlyphKind::Lb | GlyphKind::Pb | GlyphKind::Cb)));
    let len = line.placed.iter().rposition(|q| !blank(q)).map_or(0, |i| i + 1);
    let mut seg_start = 0usize;
    let mut keys: Vec<(u64, usize)> = Vec::new();
    for i in 0..=len {
        let at_tab = i == len || line.placed.get(i).is_some_and(&tab);
        if !at_tab {
            continue;
        }
        if i > seg_start {
            keys.clear();
            let mut left = f64::INFINITY;
            for (j, q) in line.placed.iter_mut().enumerate().take(i).skip(seg_start) {
                let (k, rtl) = key(q);
                q.rtl = rtl;
                left = uo_jsnum::math::min(left, q.x);
                keys.push((k, j));
            }
            keys.sort_by_key(|&(k, j)| (k, j));
            let mut x = left;
            for &(_, j) in &keys {
                if let Some(q) = line.placed.get_mut(j) {
                    q.x = x;
                    x += q.w;
                }
            }
        }
        if let Some(q) = line.placed.get_mut(i) {
            let (_, rtl) = key(q);
            q.rtl = rtl;
        }
        seg_start = i + 1;
    }
    // the trailing white space after the last character, on its end side (a right-to-left character: its left), where
    // Word draws it (over the neighbouring text when that is the middle of the line)
    let Some(anchor) = len.checked_sub(1).and_then(|i| line.placed.get(i)).copied() else { return };
    let (_, anchor_rtl) = key(&anchor);
    let mut x = if anchor_rtl { anchor.x } else { anchor.x + anchor.w };
    for q in line.placed.iter_mut().skip(len) {
        let (_, rtl) = key(q);
        q.rtl = rtl;
        if anchor_rtl {
            x -= q.w;
            q.x = x;
        } else {
            q.x = x;
            x += q.w;
        }
    }
}
