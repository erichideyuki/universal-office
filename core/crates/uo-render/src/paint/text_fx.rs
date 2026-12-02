//! Text effects (w14) in raster: the box of a run, its silhouette (the glyph outlines) and the
//! shadow, glow and reflection layers behind it. Port of the painter half of `textfx.ts` (77–231),
//! measured in Word's PDF (`write/tools/home-lab exp-effects.ps1`): glow, shadow and reflection are
//! an image with alpha (~200 dpi) BEHIND the text, which stays text; the outline is curves. The
//! effects themselves are uo-drawingml's masks (the same as pictures and shapes).
//!
//! The resolution half (`fxColor`, `fillOf`, `resolveTextFx`) belongs to the layout.

use super::{LimitKind, PaintError, PaintLimits, PaintResult, at_f32, f32_store, hex_rgb};
use crate::list::{ItemList, NO_GID};
use crate::opt::OptF64;
use crate::resources::Resources;
use crate::sym::SymbolTable;
use crate::types::{GradFill, Item, ResolvedFill, ResolvedTextFx, RunFlags};
use rustc_hash::FxHashMap;
use std::f64::consts::PI;
use uo_drawingml::{Affine, Align, BoxF, Mask, PathSeg, Reflection, ShadowSpec, Subpaths};
use uo_fonts::{Face, OutlineCmd};
use uo_jsnum::conv::{js_index, to_uint8_clamp};
use uo_jsnum::math::{abs, ceil, cos, max, max_n, pow, round, sin};

/// A glyph run as the helpers read it (`GlyphRunItem` with its glyph columns): borrowed from the
/// page list ([`RunView::of`]) or built by hand (tests, the TS adapter).
#[derive(Clone, Copy)]
pub struct RunView<'a> {
    pub face: &'a Face,
    pub size_pt: f64,
    /// baseline, twips
    pub y: f64,
    /// `scaleX` (`?? 1`)
    pub scale_x: OptF64,
    pub synth_italic: bool,
    /// the glyphs: code point and absolute x of each
    pub cps: &'a [u32],
    pub xs: &'a [f64],
    /// `gid` per glyph ([`NO_GID`] = absent); empty when no glyph of the list has one
    pub gids: &'a [u32],
}

impl<'a> RunView<'a> {
    /// The run of a [`Item::Glyphs`] item of `list`; `None` for any other item, a face without
    /// parsed font, or glyph columns that do not fit.
    #[must_use]
    pub fn of(list: &'a ItemList, item: &Item, res: &'a Resources) -> Option<RunView<'a>> {
        let Item::Glyphs { face, size_pt, y, glyphs, run, flags, .. } = item else { return None };
        let face = res.face(*face)?.face.as_ref()?;
        let r = glyphs.range()?;
        let side = list.runs.get(usize::try_from(*run).ok()?)?;
        let cps = list.glyphs.cp.get(r.clone())?;
        let xs = list.glyphs.x.get(r.clone())?;
        let gids = if list.glyphs.gid.is_empty() { &[][..] } else { list.glyphs.gid.get(r)? };
        Some(RunView {
            face,
            size_pt: *size_pt,
            y: *y,
            scale_x: side.scale_x,
            synth_italic: flags.has(RunFlags::SYNTH_ITALIC),
            cps,
            xs,
            gids,
        })
    }

    /// `g.gid ?? f.glyphId(g.cp)` of glyph `i`.
    fn gid(&self, i: usize) -> Option<u32> {
        let cp = *self.cps.get(i)?;
        Some(match self.gids.get(i).copied().filter(|&g| g != NO_GID) {
            Some(g) => g,
            None => self.face.glyph_id(cp),
        })
    }
}

/// `gradOf(f)` (textfx.ts:77): the gradient of a text fill as the shapes' (the box is the run's);
/// `None` unless the fill is a gradient.
#[must_use]
pub fn grad_of(f: &ResolvedFill) -> Option<GradFill> {
    let ResolvedFill::Grad { stops, angle_deg, scaled, path, fill_to } = f else { return None };
    Some(GradFill {
        stops: stops.iter().map(|s| crate::types::GradStop { pos: s.pos, color: s.hex }).collect(),
        angle_deg: *angle_deg,
        scaled: *scaled,
        // `rotWithShape` is absent in the TS object (`!== false`)
        rot_with_shape: true,
        path: *path,
        fill_to: *fill_to,
    })
}

/// How far the effects reach past the text box, in points.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Margin {
    pub l: f64,
    pub t: f64,
    pub r: f64,
    pub b: f64,
}

/// `fxMarginPt(fx, textHPt)` (textfx.ts:82): how far the effects reach past the text box (pt), for
/// the size of the layer.
#[must_use]
pub fn fx_margin_pt(fx: &ResolvedTextFx, text_h_pt: f64) -> Margin {
    let mut m = fx.outline.as_ref().map_or(0.0, |o| o.width_pt) / 2.0 + 1.0;
    if let Some(g) = &fx.glow {
        m = max(m, g.rad_pt * 1.2);
    }
    let mut b = m;
    if let Some(s) = &fx.shadow {
        let a = (s.dir_deg * PI) / 180.0;
        m = max(m, s.blur_pt + abs(s.dist_pt * cos(a)) + text_h_pt * abs(s.sx - 1.0));
        b = max_n(&[b, s.blur_pt + abs(s.dist_pt * sin(a)) + text_h_pt * abs(s.sy - 1.0), m]);
    }
    if let Some(r) = &fx.reflection {
        b = max(b, text_h_pt + r.dist_pt + r.blur_pt + 2.0);
    }
    Margin { l: m, t: m, r: m, b }
}

/// The box of a run, twips, y down.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct RunBox {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// `runBox(it)` (textfx.ts:96): from the first glyph to the end of the last, from the ascender to
/// the descender. `None` for a run without glyphs (the TS throws a `TypeError`).
#[must_use]
pub fn run_box(run: &RunView<'_>) -> Option<RunBox> {
    let f = run.face;
    let m = f.metrics();
    let upem = if m.units_per_em == 0 { 1000.0 } else { f64::from(m.units_per_em) };
    let k = (run.size_pt * 20.0) / upem;
    let n = run.cps.len();
    let last = n.checked_sub(1)?;
    let last_adv = f64::from(f.advance_width(run.gid(last)?)) * k * run.scale_x.or(1.0);
    let asc = f64::from(m.ascender) * k;
    let desc = abs(f64::from(m.descender)) * k;
    let x = *run.xs.first()?;
    let last_x = *run.xs.get(last)?;
    Some(RunBox { x, y: run.y - asc, w: max(1.0, last_x + last_adv - x), h: asc + desc })
}

/// `runOutlineSegs(it)` (textfx.ts:109): the outlines of the run's glyphs (twips) as path
/// segments, one subpath per contour (`Z` is left out: the fill closes them). A face without
/// outlines (no `glyf`) gives no subpaths, as every glyph of the TS answers `null`.
#[must_use]
pub fn run_outline_segs(run: &RunView<'_>) -> Subpaths {
    let f = run.face;
    let upem = {
        let u = f.metrics().units_per_em;
        if u == 0 { 1000.0 } else { f64::from(u) }
    };
    let s = (run.size_pt * 20.0) / upem;
    let sx = s * run.scale_x.or(1.0);
    let skew = if run.synth_italic { 0.21 } else { 0.0 };
    let mut subs = Subpaths::new();
    for (i, gx) in run.xs.iter().enumerate() {
        let Some(gid) = run.gid(i) else { continue };
        let Some(ol) = f.glyph_outline(gid) else { continue };
        let gx = *gx;
        let xf = |x: f64, y: f64| gx + x * sx + skew * y * s;
        let yf = |y: f64| run.y - y * s;
        let mut open = false;
        for c in ol.iter() {
            match *c {
                OutlineCmd::M { x, y } => {
                    if open {
                        subs.end_sub();
                    }
                    subs.push(PathSeg::M { x: xf(x, y), y: yf(y) });
                    open = true;
                }
                OutlineCmd::L { x, y } => {
                    subs.push(PathSeg::L { x: xf(x, y), y: yf(y) });
                    open = true;
                }
                OutlineCmd::Q { cx, cy, x, y } => {
                    subs.push(PathSeg::Q { x1: xf(cx, cy), y1: yf(cy), x: xf(x, y), y: yf(y) });
                    open = true;
                }
                // (Z: the subpaths close themselves when filled)
                OutlineCmd::Z => {}
            }
        }
        if open {
            subs.end_sub();
        }
    }
    subs
}

/// The TS cap on the pixels of one effects layer (textfx.ts:156): over it no effect is painted
/// (the default of [`PaintLimits::max_fx_px`]).
pub const FX_MAX_PX: u64 = 24_000_000;

/// A layer of text effects: RGBA with straight alpha.
#[derive(Clone, Debug)]
pub struct FxLayer {
    pub data: Vec<u8>,
    pub w: usize,
    pub h: usize,
    /// the corner of the grid, twips
    pub x0: f64,
    pub y0: f64,
}

/// `new Float32Array(n)` that fails with an error instead of aborting.
fn zeroed_f32(n: usize) -> PaintResult<Vec<f32>> {
    let mut v: Vec<f32> = Vec::new();
    v.try_reserve_exact(n).map_err(|_| PaintError::Limit(LimitKind::RasterPx))?;
    v.resize(n, 0.0);
    Ok(v)
}

/// `over(m, hex, alpha)` of `fxLayers`: composites a coloured mask over the float RGBA layer.
fn over(rgba: &mut [f32], m: &Mask, hex: &[u16], alpha: f64) {
    let [r, g, b] = hex_rgb(hex);
    for (px, &mv) in rgba.as_chunks_mut::<4>().0.iter_mut().zip(m.data()) {
        let a = max(0.0, uo_jsnum::math::min(1.0, f64::from(mv) * alpha));
        if a <= 0.0 {
            continue;
        }
        let [pr, pg, pb, pa] = px;
        let (r0, g0, b0, da) = (f64::from(*pr), f64::from(*pg), f64::from(*pb), f64::from(*pa));
        let oa = a + da * (1.0 - a);
        *pr = f32_store((r * a + r0 * da * (1.0 - a)) / oa);
        *pg = f32_store((g * a + g0 * da * (1.0 - a)) / oa);
        *pb = f32_store((b * a + b0 * da * (1.0 - a)) / oa);
        *pa = f32_store(oa);
    }
}

/// The blurred masks of the effects already computed, by their exact input (gate W5, "medir e acelerar"). A page of many
/// runs with the same text and effects (the 600 runs of `glow_dense_600`: one pooled silhouette for all of them, only the
/// colour differs) blurs once: the shadow, glow and reflection masks depend only on the silhouette, the effect's numbers,
/// the pixels per point and the limits, and the memo answers a mask only for a bit-identical silhouette (every `f32`
/// compared) with bit-identical numbers, so the result is the one the computation gives. The colour is applied after.
/// Bounded: masks over [`FxMemo::MAX_PX`] pixels are not kept, and the memo empties itself when its masks would pass
/// [`FxMemo::MAX_BYTES`]. [`FxMemo::off`] keeps nothing (the one-call helpers).
pub struct FxMemo {
    map: FxHashMap<u64, MemoEntry>,
    bytes: usize,
    on: bool,
}

struct MemoEntry {
    params: Vec<u64>,
    input: Mask,
    out: Mask,
}

impl Default for FxMemo {
    fn default() -> Self {
        FxMemo::new()
    }
}

impl FxMemo {
    /// The largest mask kept (pixels; a screen layer of 12 pt text is a few thousand).
    pub const MAX_PX: usize = 1 << 20;
    /// What the kept masks may weigh together (input and output, `f32`), bytes.
    pub const MAX_BYTES: usize = 16 << 20;

    /// An empty memo that keeps masks.
    #[must_use]
    pub fn new() -> FxMemo {
        FxMemo { map: FxHashMap::default(), bytes: 0, on: true }
    }

    /// A memo that keeps nothing (every mask is computed).
    #[must_use]
    pub fn off() -> FxMemo {
        FxMemo { on: false, ..FxMemo::new() }
    }

    /// The bytes of the kept masks.
    #[must_use]
    pub fn bytes(&self) -> usize {
        self.bytes
    }

    /// The number of kept masks.
    #[must_use]
    pub fn len(&self) -> usize {
        self.map.len()
    }

    /// Whether no mask is kept.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.map.is_empty()
    }

    /// Drops every kept mask.
    pub fn clear(&mut self) {
        self.map.clear();
        self.bytes = 0;
    }

    /// `f(input)`, or the mask a previous call with the same `params` and a bit-identical `input` gave.
    fn get_or(&mut self, params: &[u64], input: &Mask, f: impl FnOnce(&Mask) -> uo_drawingml::Result<Mask>) -> PaintResult<Mask> {
        let n = input.data().len();
        if !self.on || n == 0 || n > Self::MAX_PX {
            return Ok(f(input)?);
        }
        let key = memo_hash(params, input);
        if let Some(e) = self.map.get(&key)
            && e.params == params
            && e.input.w() == input.w()
            && e.input.h() == input.h()
            && e.input.data().iter().zip(input.data()).all(|(a, b)| a.to_bits() == b.to_bits())
        {
            return Ok(e.out.clone());
        }
        let out = f(input)?;
        let add = (n + out.data().len()) * 4 + params.len() * 8;
        if out.data().len() <= Self::MAX_PX && add <= Self::MAX_BYTES {
            if self.bytes + add > Self::MAX_BYTES {
                self.clear();
            }
            let entry = MemoEntry { params: params.to_vec(), input: input.clone(), out: out.clone() };
            if let Some(old) = self.map.insert(key, entry) {
                self.bytes = self.bytes.saturating_sub((old.input.data().len() + old.out.data().len()) * 4 + old.params.len() * 8);
            }
            self.bytes += add;
        }
        Ok(out)
    }
}

/// The memo's key: the numbers, the size and every bit of the mask (FxHash-style mixing).
fn memo_hash(params: &[u64], m: &Mask) -> u64 {
    const K: u64 = 0xf135_7aea_2e62_a9c5;
    let mut h: u64 = 0;
    let mut mix = |v: u64| h = (h ^ v).wrapping_mul(K).rotate_left(26);
    for &p in params {
        mix(p);
    }
    mix(u64::from(m.w()) << 32 | u64::from(m.h()));
    let (pairs, rest) = m.data().as_chunks::<2>();
    for [a, b] in pairs {
        mix(u64::from(a.to_bits()) << 32 | u64::from(b.to_bits()));
    }
    for a in rest {
        mix(u64::from(a.to_bits()));
    }
    h
}

/// The limits a mask computation can fail on, as memo key numbers.
fn limit_params(l: &uo_drawingml::Limits) -> [u64; 6] {
    [
        l.max_mask_pixels,
        u64::from(l.max_kernel_radius),
        l.max_path_points,
        l.max_fill_work,
        u64::from(l.max_custom_guides),
        l.max_image_pixels,
    ]
}

/// An optional number as two memo key numbers.
fn opt_bits(v: Option<f64>) -> [u64; 2] {
    v.map_or([0, 0], |x| [1, x.to_bits()])
}

/// `fxLayers(it, fx, ppt, textHex)` (textfx.ts:154): the effect layers behind the text on a grid
/// of `ppt` pixels per point — the outer shadow, the glow and the reflection — from the run's
/// silhouette (filled + outline); `x0`/`y0` = the grid corner in twips. `None` when the effects
/// have none of the three, the run has no glyphs, the layer would pass 2.4·10⁷ pixels or its size
/// is not a number.
///
/// # Errors
/// The limits of [`PaintLimits`] (uo-drawingml masks, the dilation, the layer allocation).
pub fn fx_layers(
    run: &RunView<'_>,
    fx: &ResolvedTextFx,
    syms: &SymbolTable,
    ppt: f64,
    text_hex: &[u16],
    lim: &PaintLimits,
) -> PaintResult<Option<FxLayer>> {
    fx_layers_pooled(run, fx, syms, ppt, 1, text_hex, lim)
}

/// [`fx_layers`] on a grid of `ppt` whose silhouette is rasterized `pool` times finer and pooled
/// down: by the maximum for a glow (its dilation keeps a thin stroke at full strength; sampled at a
/// coarse grid the stroke of a 12 pt letter at 25 dpi covers no pixel centre and the glow vanished),
/// by the mean for a shadow or a reflection (their blur is linear: the mean is the covered area).
/// `pool` 1 is [`fx_layers`] itself; it shrinks while the fine grid would pass
/// [`PaintLimits::max_fx_px`].
///
/// # Errors
/// As [`fx_layers`].
#[allow(clippy::too_many_arguments)]
pub fn fx_layers_pooled(
    run: &RunView<'_>,
    fx: &ResolvedTextFx,
    syms: &SymbolTable,
    ppt: f64,
    pool: usize,
    text_hex: &[u16],
    lim: &PaintLimits,
) -> PaintResult<Option<FxLayer>> {
    fx_layers_memo(run, fx, syms, ppt, pool, text_hex, lim, &mut FxMemo::off())
}

/// [`fx_layers_pooled`] with the blurred masks taken from (and kept in) `memo`: the same layer.
///
/// # Errors
/// As [`fx_layers`].
#[allow(clippy::too_many_arguments)]
pub fn fx_layers_memo(
    run: &RunView<'_>,
    fx: &ResolvedTextFx,
    syms: &SymbolTable,
    ppt: f64,
    pool: usize,
    text_hex: &[u16],
    lim: &PaintLimits,
    memo: &mut FxMemo,
) -> PaintResult<Option<FxLayer>> {
    if fx.shadow.is_none() && fx.glow.is_none() && fx.reflection.is_none() {
        return Ok(None);
    }
    let subs = run_outline_segs(run);
    let Some(bx0) = run_box(run) else { return Ok(None) };
    let mg = fx_margin_pt(fx, bx0.h / 20.0);
    let x0 = bx0.x - mg.l * 20.0;
    let y0 = bx0.y - mg.t * 20.0;
    let wf = max(1.0, ceil((bx0.w / 20.0 + mg.l + mg.r) * ppt));
    let hf = max(1.0, ceil((bx0.h / 20.0 + mg.t + mg.b) * ppt));
    let cap = lim.max_fx_px as f64;
    if wf * hf > cap || wf.is_nan() || hf.is_nan() {
        return Ok(None);
    }
    let (Some(w), Some(h)) = (js_index(wf, 1 << 31), js_index(hf, 1 << 31)) else { return Ok(None) };
    let (wu, hu) = (u32::try_from(w).map_err(|_| PaintError::Invalid)?, u32::try_from(h).map_err(|_| PaintError::Invalid)?);
    let tw = ppt / 20.0;
    let mut k = pool.max(1);
    while k > 1 && w.saturating_mul(h).saturating_mul(k * k) as f64 > cap {
        k -= 1;
    }
    let mut sil = if k == 1 {
        let polys = uo_drawingml::flatten_path(&subs, &Affine([tw, 0.0, 0.0, tw, -x0 * tw, -y0 * tw]), 0.35, &lim.draw)?;
        let mut sil = Mask::new(wu, hu, &lim.draw)?;
        uo_drawingml::fill_polygons(&mut sil, &polys, false, &lim.draw)?;
        sil
    } else {
        let tk = tw * k as f64;
        let ku = u32::try_from(k).map_err(|_| PaintError::Invalid)?;
        let polys = uo_drawingml::flatten_path(&subs, &Affine([tk, 0.0, 0.0, tk, -x0 * tk, -y0 * tk]), 0.35, &lim.draw)?;
        let mut fine = Mask::new(wu.saturating_mul(ku), hu.saturating_mul(ku), &lim.draw)?;
        uo_drawingml::fill_polygons(&mut fine, &polys, false, &lim.draw)?;
        let take_max = fx.glow.is_some() && fx.shadow.is_none() && fx.reflection.is_none();
        pool_mask(&fine, w, h, k, take_max, wu, hu)?
    };
    // outline: the silhouette grows half the thickness (glow and shadow follow the line)
    if let Some(o) = &fx.outline {
        let r = (o.width_pt / 2.0) * ppt;
        if r >= 0.5 {
            sil = dilate(&sil, r, lim)?;
        }
    }
    let bx = BoxF { x: (bx0.x - x0) * tw, y: (bx0.y - y0) * tw, w: bx0.w * tw, h: bx0.h * tw };
    let mut rgba = zeroed_f32(w.saturating_mul(h).saturating_mul(4))?;
    if let Some(r) = &fx.reflection {
        // the text mirrored around the bottom edge, with the alpha gradient (the text colour)
        let a = (r.dir_deg * PI) / 180.0;
        let dx = r.dist_pt * cos(a) * ppt;
        let dy = r.dist_pt * sin(a) * ppt;
        let mut m = Mask::new(wu, hu, &lim.draw)?;
        let bottom = bx.y + bx.h;
        let refl = Reflection { st_a: r.st_a, st_pos: r.st_pos, end_a: r.end_a, end_pos: r.end_pos };
        for (y, row) in m.data_mut().chunks_exact_mut(w).enumerate() {
            let yf = y as f64;
            let sy = round(2.0 * bottom + dy - yf - 1.0);
            let t = (yf + 0.5 - (bottom + dy)) / bx.h;
            let al = if t < 0.0 { 0.0 } else { uo_drawingml::reflection_alpha(t, &refl) };
            if sy < 0.0 || sy >= hf || al <= 0.0 {
                continue;
            }
            for (x, cell) in row.iter_mut().enumerate() {
                let sx = round(x as f64 - dx);
                if sx >= 0.0 && sx < wf {
                    *cell = f32_store(at_f32(sil.data(), sy * wf + sx) * al);
                }
            }
        }
        if r.blur_pt > 0.0 {
            let sigma = (r.blur_pt / 3.0) * ppt;
            let mut params = vec![3, sigma.to_bits()];
            params.extend(limit_params(&lim.draw));
            m = memo.get_or(&params, &m, |m| uo_drawingml::gaussian_blur(m, sigma, &lim.draw))?;
        }
        over(&mut rgba, &m, text_hex, 1.0);
    }
    if let Some(s) = &fx.shadow {
        let algn = String::from_utf16_lossy(syms.get(s.algn));
        let spec = ShadowSpec {
            blur_pt: s.blur_pt,
            dist_pt: s.dist_pt,
            dir_deg: s.dir_deg,
            sx: Some(s.sx),
            sy: Some(s.sy),
            kx_deg: Some(s.kx_deg),
            ky_deg: Some(s.ky_deg),
            algn: Align::from_attr(Some(&algn)),
        };
        let mut params = vec![2, bx.x.to_bits(), bx.y.to_bits(), bx.w.to_bits(), bx.h.to_bits(), spec.blur_pt.to_bits()];
        params.extend([spec.dist_pt.to_bits(), spec.dir_deg.to_bits(), align_code(spec.algn), ppt.to_bits()]);
        for v in [spec.sx, spec.sy, spec.kx_deg, spec.ky_deg] {
            params.extend(opt_bits(v));
        }
        params.extend(limit_params(&lim.draw));
        let m = memo.get_or(&params, &sil, |sil| uo_drawingml::outer_shadow_mask(sil, &bx, &spec, ppt, &lim.draw))?;
        over(&mut rgba, &m, syms.get(s.hex), s.alpha);
    }
    if let Some(g) = &fx.glow {
        let mut params = vec![1, g.rad_pt.to_bits(), ppt.to_bits()];
        params.extend(limit_params(&lim.draw));
        let m = memo.get_or(&params, &sil, |sil| uo_drawingml::glow_mask(sil, g.rad_pt, ppt, &lim.draw))?;
        over(&mut rgba, &m, syms.get(g.hex), g.alpha);
    }
    let data = rgba
        .iter()
        .enumerate()
        .map(|(i, &v)| to_uint8_clamp(if i % 4 == 3 { round(f64::from(v) * 255.0) } else { round(f64::from(v)) }))
        .collect();
    Ok(Some(FxLayer { data, w, h, x0, y0 }))
}

/// How the Word sizes a text run's effects by its font size: the glow radius, the shadow blur and the
/// shadow distance are as written at 72 pt and scale with `(size / 72)^ln 2`. Measured in Word 365's
/// PDF (2026-11-10, a straight edge of three full blocks U+2588 in Arial, 6–200 pt, glow 5–150 pt,
/// shadow blur 10 and 40 pt and distance 20 pt; uo-bindings.md "Text effects scale with the font
/// size"): the Gaussian sigma of the glow is `rad·f/6` and the shadow's `blur·f/3` within 2 % (the
/// fitted exponent 0.692, the reference 72.7 pt), the blur-free shadow moves `dist·f`. The frozen TS
/// (and the picture effects' model this came from) applies them unscaled: right at 72 pt only,
/// 3.5 times too large at 12 pt. The reflection was not measured and stays unscaled.
#[must_use]
pub fn word_fx_scale(size_pt: f64) -> f64 {
    if !size_pt.is_finite() || size_pt <= 0.0 {
        return 1.0;
    }
    pow(size_pt / 72.0, std::f64::consts::LN_2)
}

/// `fx` with the lengths the Word scales by [`word_fx_scale`] of `size_pt` (glow radius, shadow blur
/// and distance).
#[must_use]
pub fn fx_for_word(fx: &ResolvedTextFx, size_pt: f64) -> ResolvedTextFx {
    let f = word_fx_scale(size_pt);
    let mut out = fx.clone();
    if let Some(g) = out.glow.as_mut() {
        g.rad_pt *= f;
    }
    if let Some(sh) = out.shadow.as_mut() {
        sh.blur_pt *= f;
        sh.dist_pt *= f;
    }
    out
}

/// The resolution of the PDF's text-effect layers (the Word writes about 200 dpi), pixels per point.
pub const FX_PDF_PPT: f64 = 200.0 / 72.0;

/// How much the Word lowers the resolution of a blurred text effect in the PDF: the layer goes at
/// `200 / k` dpi. Measured in Word 365 (2026-11-10, one run per radius, `ExportAsFixedFormat`; the
/// record is uo-bindings.md "Effect resolution as the Word"): glow up to 19 pt at 200 dpi, 20–40 pt
/// at 100, 41–60 pt at 66.7, 61–80 pt at 50, 81–100 pt at 40, 150 pt at 25; shadow blur 2 pt at
/// 200, 10–20 pt at 100, 21–30 pt at 66.7, 40 pt at 50, 41 pt at 40, 60 pt at 33.3, 61 pt at 28.6,
/// 80 pt at 25 — all with 12 pt text; with 72 pt text the steps come 3.5 times sooner (glow 5 pt at
/// 200 dpi, 10 at 100, 18 at 50, 30 at 33.3, 60 at 18.2, 100 at 11.1, 150 at 7.4): the step is in
/// the scaled lengths of [`fx_for_word`]. So `k = 1` under `step`, else `max(2, ceil(x / step))` with
/// `step` = [`GLOW_STEP_PT`] of scaled glow radius and [`SHADOW_STEP_PT`] of scaled shadow blur (the
/// same Gaussian sigma, 0.96 pt, in both; at 72 pt `ceil` gives 26 where the Word wrote 27 for the
/// 150 pt glow). A larger blur has no fine detail: the image looks the same and the work falls with
/// k³. Not in the frozen TS (which always uses one layer at the asked resolution).
#[must_use]
pub fn fx_downscale(x_pt: f64, step_pt: f64) -> f64 {
    // NaN, infinite and the small ones keep the asked resolution (as before); the EMU of the file
    // can land a hair off a multiple
    if !x_pt.is_finite() || x_pt < step_pt - 1e-9 {
        return 1.0;
    }
    max(2.0, ceil(x_pt / step_pt - 1e-9))
}

/// The layers a run's effects are painted in at `ppt` pixels per point (the PDF at
/// [`FX_PDF_PPT`], the screen at its device resolution): the Word's rule of [`fx_downscale`] with
/// the blur measured in pixels of `ppt` against those of 200 dpi, so the screen lowers a blur that
/// spans as many pixels as one the PDF lowers (a rule of ours: the Word's screen is smooth and below
/// screen resolution, but its step was not measurable).
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum FxPlan {
    /// every blur under its step: one layer of the effects at `ppt` (the frozen TS, byte-equal)
    One,
    /// a layer per effect, in this order: the reflection at `ppt`, the shadow at `ppt / shadow`,
    /// the glow at `ppt / glow`
    Split { shadow: f64, glow: f64 },
}

/// The step of [`fx_downscale`] in scaled glow radius ([`fx_for_word`]): 20 pt at 12 pt text.
pub const GLOW_STEP_PT: f64 = 20.0 * F12;
/// The step of [`fx_downscale`] in scaled shadow blur: 10 pt at 12 pt text.
pub const SHADOW_STEP_PT: f64 = 10.0 * F12;
/// [`word_fx_scale`] of 12 pt, `(1/6)^ln 2` (a test pins it to the function).
const F12: f64 = 0.288_819_595_059_252;

/// [`FxPlan`] of `fx` (the lengths already scaled by [`fx_for_word`]) at `ppt`.
#[must_use]
pub fn fx_plan(fx: &ResolvedTextFx, ppt: f64) -> FxPlan {
    let scale = if ppt.is_finite() && ppt > 0.0 { ppt / FX_PDF_PPT } else { 1.0 };
    let glow = fx.glow.as_ref().map_or(1.0, |g| fx_downscale(g.rad_pt * scale, GLOW_STEP_PT));
    let shadow = fx.shadow.as_ref().map_or(1.0, |s| fx_downscale(s.blur_pt * scale, SHADOW_STEP_PT));
    if glow == 1.0 && shadow == 1.0 { FxPlan::One } else { FxPlan::Split { shadow, glow } }
}

/// The pooling factor of a layer `k` times coarser ([`fx_layers_pooled`]): `k` itself (an integer
/// of [`fx_downscale`]).
#[must_use]
pub fn fx_pool(k: f64) -> usize {
    js_index(k, 64).unwrap_or(1).max(1)
}

/// The effects of `fx` that one layer of [`FxPlan::Split`] paints: the outline (it grows the
/// silhouette) and the chosen effect; no fill.
#[must_use]
pub fn fx_only(fx: &ResolvedTextFx, shadow: bool, glow: bool, reflection: bool) -> ResolvedTextFx {
    ResolvedTextFx {
        fill: None,
        outline: fx.outline.clone(),
        shadow: if shadow { fx.shadow } else { None },
        glow: if glow { fx.glow } else { None },
        reflection: if reflection { fx.reflection } else { None },
    }
}

/// The layers of a run's effects as the Word paints them, in paint order, each with the pixels per
/// point it was drawn at: the lengths scaled by the font size ([`fx_for_word`]), then one layer for
/// [`FxPlan::One`], else one per present effect.
///
/// # Errors
/// As [`fx_layers`].
pub fn fx_layer_set(
    run: &RunView<'_>,
    fx: &ResolvedTextFx,
    syms: &SymbolTable,
    ppt: f64,
    text_hex: &[u16],
    lim: &PaintLimits,
) -> PaintResult<Vec<(f64, FxLayer)>> {
    fx_layer_set_memo(run, fx, syms, ppt, text_hex, lim, &mut FxMemo::off())
}

/// [`fx_layer_set`] with the blurred masks taken from (and kept in) `memo` ([`fx_layers_memo`]): the same layers.
///
/// # Errors
/// As [`fx_layers`].
pub fn fx_layer_set_memo(
    run: &RunView<'_>,
    fx: &ResolvedTextFx,
    syms: &SymbolTable,
    ppt: f64,
    text_hex: &[u16],
    lim: &PaintLimits,
    memo: &mut FxMemo,
) -> PaintResult<Vec<(f64, FxLayer)>> {
    let fx = &fx_for_word(fx, run.size_pt);
    let mut out = Vec::new();
    match fx_plan(fx, ppt) {
        FxPlan::One => {
            if let Some(l) = fx_layers_memo(run, fx, syms, ppt, 1, text_hex, lim, memo)? {
                out.push((ppt, l));
            }
        }
        FxPlan::Split { shadow, glow } => {
            let parts = [
                (fx.reflection.is_some(), fx_only(fx, false, false, true), 1.0),
                (fx.shadow.is_some(), fx_only(fx, true, false, false), shadow),
                (fx.glow.is_some(), fx_only(fx, false, true, false), glow),
            ];
            for (present, part, k) in parts {
                if present && let Some(l) = fx_layers_memo(run, &part, syms, ppt / k, fx_pool(k), text_hex, lim, memo)? {
                    out.push((ppt / k, l));
                }
            }
        }
    }
    Ok(out)
}

/// The alignment of a shadow as a memo key number.
fn align_code(a: Align) -> u64 {
    match a {
        Align::Tl => 1,
        Align::T => 2,
        Align::Tr => 3,
        Align::L => 4,
        Align::Ctr => 5,
        Align::R => 6,
        Align::Bl => 7,
        Align::B => 8,
        Align::Br => 9,
        Align::Other => 10,
    }
}

/// `fine` (`w·k × h·k`) down to `w × h`: each cell the maximum or the mean of its `k × k` block.
fn pool_mask(fine: &Mask, w: usize, h: usize, k: usize, take_max: bool, wu: u32, hu: u32) -> PaintResult<Mask> {
    let fw = w * k;
    let mut out = zeroed_f32(w.saturating_mul(h))?;
    let inv = 1.0 / (k * k) as f32;
    for (row_out, block) in out.chunks_exact_mut(w).zip(fine.data().chunks_exact(fw * k)) {
        for line in block.chunks_exact(fw) {
            for (cell, run) in row_out.iter_mut().zip(line.chunks_exact(k)) {
                for &v in run {
                    if take_max {
                        if v > *cell {
                            *cell = v;
                        }
                    } else {
                        *cell += v * inv;
                    }
                }
            }
        }
    }
    Ok(Mask::from_vec(wu, hu, out)?)
}

/// `dilate(m, r)` (textfx.ts:200): the maximum over a disc of radius `r` pixels.
///
/// # Errors
/// `Limit(DilateWork)` when the disc has more than [`PaintLimits::max_dilate_offsets`] candidate
/// offsets or the work (pixels times offsets) is over [`PaintLimits::max_dilate_work`].
pub fn dilate(m: &Mask, r: f64, lim: &PaintLimits) -> PaintResult<Mask> {
    let big = ceil(r);
    let mut offs: Vec<(i64, i64)> = Vec::new();
    // `for (dy = -R; dy <= R; dy++)`: no turn for a NaN or negative R
    if big >= 0.0 {
        let side = 2.0 * big + 1.0;
        if side * side > lim.max_dilate_offsets as f64 || big.is_infinite() {
            return Err(PaintError::Limit(LimitKind::DilateWork));
        }
        let rr = js_index(big, 1 << 20).and_then(|v| i64::try_from(v).ok()).ok_or(PaintError::Limit(LimitKind::DilateWork))?;
        for dy in -rr..=rr {
            for dx in -rr..=rr {
                let d2 = (dx * dx + dy * dy) as f64;
                if d2 <= r * r {
                    offs.push((dx, dy));
                }
            }
        }
    }
    let (w, h) = (i64::from(m.w()), i64::from(m.h()));
    let work = u64::from(m.w()).saturating_mul(u64::from(m.h())).saturating_mul(u64::try_from(offs.len()).unwrap_or(u64::MAX));
    if work > lim.max_dilate_work {
        return Err(PaintError::Limit(LimitKind::DilateWork));
    }
    let mut out = Mask::new(m.w(), m.h(), &lim.draw)?;
    let src = m.data();
    let wu = usize::try_from(m.w()).unwrap_or(0);
    if wu > 0 {
        for (y, row) in out.data_mut().chunks_exact_mut(wu).enumerate() {
            let y = i64::try_from(y).unwrap_or(0);
            for (x, cell) in row.iter_mut().enumerate() {
                let x = i64::try_from(x).unwrap_or(0);
                let mut v = 0.0f64;
                for &(dx, dy) in &offs {
                    let (xx, yy) = (x + dx, y + dy);
                    if xx < 0 || yy < 0 || xx >= w || yy >= h {
                        continue;
                    }
                    let a = usize::try_from(yy * w + xx).ok().and_then(|k| src.get(k)).map_or(f64::NAN, |&a| f64::from(a));
                    if a > v {
                        v = a;
                        if v >= 1.0 {
                            break;
                        }
                    }
                }
                *cell = f32_store(v);
            }
        }
    }
    Ok(out)
}

/// `dashPattern(dash)` (textfx.ts:218): the DrawingML dash (w14:prstDash) in multiples of the
/// thickness; none for solid or unknown.
#[must_use]
pub fn dash_pattern(dash: Option<&[u16]>) -> &'static [f64] {
    let Some(d) = dash else { return &[] };
    let is = |s: &str| s.encode_utf16().eq(d.iter().copied());
    if is("dot") || is("sysDot") {
        &[1.0, 1.0]
    } else if is("sysDash") {
        &[3.0, 1.0]
    } else if is("dash") {
        &[4.0, 3.0]
    } else if is("dashDot") {
        &[4.0, 3.0, 1.0, 3.0]
    } else if is("lgDash") {
        &[8.0, 3.0]
    } else if is("lgDashDot") {
        &[8.0, 3.0, 1.0, 3.0]
    } else if is("lgDashDotDot") {
        &[8.0, 3.0, 1.0, 3.0, 1.0, 3.0]
    } else if is("sysDashDot") {
        &[3.0, 1.0, 1.0, 1.0]
    } else if is("sysDashDotDot") {
        &[3.0, 1.0, 1.0, 1.0, 1.0, 1.0]
    } else {
        &[]
    }
}

#[cfg(test)]
mod tests {
    use super::{F12, FX_PDF_PPT, FxPlan, fx_downscale, fx_for_word, fx_plan, word_fx_scale};
    use crate::ids::Sym;
    use crate::types::{FxGlow, FxShadow, ResolvedTextFx};

    fn sym() -> Sym {
        Sym::from_index(0).unwrap()
    }

    /// The resolutions the Word wrote (dpi = 200 / k) for one run per radius (fx_downscale's record).
    #[test]
    fn the_downscale_follows_the_word() {
        let glow = [
            (2.0, 1.0),
            (18.0, 1.0),
            (19.0, 1.0),
            (20.0, 2.0),
            (21.0, 2.0),
            (36.0, 2.0),
            (40.0, 2.0),
            (41.0, 3.0),
            (60.0, 3.0),
            (61.0, 4.0),
            (79.0, 4.0),
            (80.0, 4.0),
            (81.0, 5.0),
            (100.0, 5.0),
            (150.0, 8.0),
        ];
        for (rad, k) in glow {
            assert_eq!(fx_downscale(rad, 20.0), k, "glow {rad} pt");
            // the radius as the file stores it (EMU) and the reader converts it
            assert_eq!(fx_downscale(uo_jsnum::math::round(rad * 12_700.0) / 12_700.0, 20.0), k, "glow {rad} pt from EMU");
        }
        let shadow = [
            (2.0, 1.0),
            (10.0, 2.0),
            (18.0, 2.0),
            (20.0, 2.0),
            (21.0, 3.0),
            (30.0, 3.0),
            (40.0, 4.0),
            (41.0, 5.0),
            (60.0, 6.0),
            (61.0, 7.0),
            (80.0, 8.0),
        ];
        for (blur, k) in shadow {
            assert_eq!(fx_downscale(blur, 10.0), k, "shadow blur {blur} pt");
        }
        assert_eq!(fx_downscale(f64::NAN, 20.0), 1.0);
        assert_eq!(fx_downscale(f64::INFINITY, 20.0), 1.0);
        assert_eq!(fx_downscale(0.0, 10.0), 1.0);
    }

    fn glow(rad_pt: f64) -> ResolvedTextFx {
        ResolvedTextFx { glow: Some(FxGlow { rad_pt, hex: sym(), alpha: 1.0 }), ..ResolvedTextFx::default() }
    }

    /// The plan measures the blur in pixels of the asked resolution against those of 200 dpi, in the
    /// lengths scaled by the font size (12 pt text: the Word's table in raw lengths).
    #[test]
    fn the_plan_scales_with_the_resolution() {
        let at12 = |rad: f64| fx_for_word(&glow(rad), 12.0);
        // the PDF of 12 pt text: the Word's table
        assert_eq!(fx_plan(&at12(19.0), FX_PDF_PPT), FxPlan::One);
        assert_eq!(fx_plan(&at12(20.0), FX_PDF_PPT), FxPlan::Split { shadow: 1.0, glow: 2.0 });
        assert_eq!(fx_plan(&at12(40.0), FX_PDF_PPT), FxPlan::Split { shadow: 1.0, glow: 2.0 });
        assert_eq!(fx_plan(&at12(79.0), FX_PDF_PPT), FxPlan::Split { shadow: 1.0, glow: 4.0 });
        assert_eq!(fx_plan(&at12(150.0), FX_PDF_PPT), FxPlan::Split { shadow: 1.0, glow: 8.0 });
        // 72 pt text (scale 1): the Word wrote 200, 100, 50, 33.3, 18.2 and 11.1 dpi for 5, 10, 18, 30, 60, 100 pt
        for (rad, k) in [(5.0, 1.0), (10.0, 2.0), (18.0, 4.0), (30.0, 6.0), (60.0, 11.0), (100.0, 18.0)] {
            let want = if k == 1.0 { FxPlan::One } else { FxPlan::Split { shadow: 1.0, glow: k } };
            assert_eq!(fx_plan(&fx_for_word(&glow(rad), 72.0), FX_PDF_PPT), want, "glow {rad} pt at 72 pt");
        }
        // the screen at 96 dpi and 192 dpi, 12 pt text
        let p96 = 96.0 / 72.0;
        assert_eq!(fx_plan(&at12(41.0), p96), FxPlan::One);
        assert_eq!(fx_plan(&at12(42.0), p96), FxPlan::Split { shadow: 1.0, glow: 2.0 });
        assert_eq!(fx_plan(&at12(79.0), 192.0 / 72.0), FxPlan::Split { shadow: 1.0, glow: 4.0 });
        // a shadow alone (40 pt blur at 12 pt: 50 dpi), and nonsense resolutions keep the plan of 200 dpi
        let sh = ResolvedTextFx {
            shadow: Some(FxShadow {
                blur_pt: 40.0,
                dist_pt: 3.0,
                dir_deg: 45.0,
                sx: 1.0,
                sy: 1.0,
                kx_deg: 0.0,
                ky_deg: 0.0,
                algn: sym(),
                hex: sym(),
                alpha: 0.6,
            }),
            ..ResolvedTextFx::default()
        };
        assert_eq!(fx_plan(&fx_for_word(&sh, 12.0), FX_PDF_PPT), FxPlan::Split { shadow: 4.0, glow: 1.0 });
        assert_eq!(fx_plan(&at12(79.0), f64::NAN), FxPlan::Split { shadow: 1.0, glow: 4.0 });
        assert_eq!(fx_plan(&ResolvedTextFx::default(), 3.0), FxPlan::One);
    }

    /// The Word's font-size scale: 1 at 72 pt, (1/6)^ln 2 at 12 pt (the constant of the steps), the measured
    /// sigmas within 2 %; the shadow's blur and distance scale, its other fields do not.
    #[test]
    fn effects_scale_with_the_font_size() {
        assert_eq!(word_fx_scale(72.0), 1.0);
        assert!((word_fx_scale(12.0) - F12).abs() < 1e-15);
        assert_eq!(word_fx_scale(0.0), 1.0);
        assert_eq!(word_fx_scale(f64::NAN), 1.0);
        // (size, glow radius, the sigma the Word drew)
        for (size, rad, sigma) in [
            (6.0, 80.0, 2.37),
            (12.0, 80.0, 3.795),
            (24.0, 150.0, 11.6),
            (48.0, 80.0, 9.89),
            (72.0, 150.0, 24.75),
            (144.0, 80.0, 21.41),
            (200.0, 80.0, 26.97),
        ] {
            let ours = rad * word_fx_scale(size) / 6.0;
            assert!((ours / sigma - 1.0).abs() < 0.02, "{size} pt, glow {rad}: {ours} vs {sigma}");
        }
        let sh = ResolvedTextFx {
            shadow: Some(FxShadow {
                blur_pt: 40.0,
                dist_pt: 20.0,
                dir_deg: 90.0,
                sx: 1.0,
                sy: 1.0,
                kx_deg: 0.0,
                ky_deg: 0.0,
                algn: sym(),
                hex: sym(),
                alpha: 1.0,
            }),
            ..ResolvedTextFx::default()
        };
        let s = fx_for_word(&sh, 144.0).shadow.unwrap();
        // the Word: blur 40 pt drew sigma 22.1 at 144 pt (the fit's 2.5 %); distance 20 pt moved 32.4 pt
        assert!((s.blur_pt / 3.0 / 22.1 - 1.0).abs() < 0.03 && (s.dist_pt / 32.4 - 1.0).abs() < 0.02 && s.dir_deg == 90.0, "{s:?}");
    }
}
