//! Painting lines, boxes and borders into display items (`paint.ts`, frontier F5): glyph runs
//! (merged by the TS string key, whose face part is `face.key`), backgrounds, tab leaders as Word
//! places them, equations, check boxes, inline objects, the VML `o:hr`, underlines and strikes,
//! paragraph and page borders (`paintBorder`, `borderWidth`, the composite bands, waves).
//!
//! Emits into [`PassItems`] with the `lineBox` side data (RQ2) and the per-call `lineSeq`
//! ([`LineSeq`], LA3). Ported 1:1 in the TS order of operations; what the TS reads of
//! `face.font`, of the document settings and of the run objects goes through [`PaintEnv`],
//! implemented by the engine's [`Cx`] and by the parity replay of the `p3.paint` facet (record
//! "Stage 3 — F5", F5-1). Colours stay the strings the document wrote, interned (RQ6).

use crate::engine::Cx;
use crate::error::{LResult, LayoutError, LimitKind};
use crate::fonts::FaceMetrics;
use crate::items::{ItemSide, PassItems};
use crate::keys::{LineSeq, RunKey};
use crate::ldoc::{LDoc, RunSrc};
use crate::lines::{BreakSettings, GlyphSrc, Line, LineEnv, PlacedGlyph, TextAlign, glyph_of};
use crate::math::MathBox;
use crate::model::{BorderSpec, ColorRef, FontSlot, PBdr, PageBorders, RPr, Run, font_of_slot, resolve_color_with, shading_fill_with};
use crate::output::{GlyphMeta, LineBox, TabLeader};
use crate::para::{Glyph, GlyphKind, LegacyFx, PreparedPara, RunStyle, WORD_UNIT};
use crate::underline::{UlFont, paint_underlines};
use uo_jsnum::math as jm;
use uo_render::types::{LineDash, PathCmd, RunFlags, Stroke};
use uo_render::{FaceId, GlyphRunHead, Item, OptF64, Sym, TextFxId};

/// Where a line is painted: the frame's left edge, the line's top and the page context.
#[derive(Clone, Copy, Debug)]
pub struct LinePlacement {
    pub frame_x: f64,
    pub top: f64,
    /// the line is in a header/footer (not read by `paintLine`; the engine's)
    pub hf: bool,
}

/// The `o:hr` shape of a horizontal-rule glyph (`g.obj.shape`, the fields `paintHr` reads).
#[derive(Clone, Debug)]
pub struct HrShape {
    pub hr_pct: Option<f64>,
    pub width_twips: f64,
    pub height_twips: f64,
    pub hr_align: Option<Box<str>>,
    /// `sh.style.fill ?? 'A0A0A0'`
    pub fill: Box<[u16]>,
    pub hr_no_shade: bool,
    /// where Word puts it, not the frozen TS (`LayoutOptions::ts_drawings`)
    pub office: bool,
}

/// What painting reads outside the line and its prepared paragraph (the TS `ctx`, `face.font` and
/// the run objects): implemented by the engine's [`Cx`] and by the facet replay.
pub trait PaintEnv {
    /// `faceMetrics(face.font)` (F1)
    fn face_metrics(&mut self, face: FaceId) -> LResult<FaceMetrics>;
    /// what `ulMetrics` reads of `face.font` at pixel size `em`
    fn ul_font(&mut self, face: FaceId, em: f64) -> LResult<UlFont>;
    /// `(f.advanceWidth(f.glyphId(cp)), f.metrics.unitsPerEm)` (tab leaders)
    fn advance_units(&mut self, face: FaceId, cp: u32) -> LResult<(f64, f64)>;
    /// `!!f.hasColorGlyphs?.() && !!f.colorLayers?.(f.glyphId(cp))`
    fn colr(&mut self, face: FaceId, cp: u32) -> LResult<bool>;
    /// `face.key`, interned
    fn face_key(&mut self, face: FaceId) -> LResult<Sym>;
    /// `(!!face.synthBold, !!face.synthItalic)`
    fn face_synth(&mut self, face: FaceId) -> LResult<(bool, bool)>;
    /// `!!fx.outline || !!fx.glow || !!fx.shadow || !!fx.reflection` of a resolved effect set
    fn fx_draws(&self, fx: TextFxId) -> bool;
    /// interns a colour or name
    fn intern(&mut self, s: &[u16]) -> LResult<Sym>;
    /// the code units of an interned string
    fn sym_text(&self, s: Sym) -> Vec<u16>;
    /// `ctx.fmt.settings` (the compatibility mode)
    fn settings(&self) -> BreakSettings;
    /// `!!ctx.fmt.settings.compat['useWord97LineBreakRules']`
    fn word97_line_breaks(&self) -> bool;
    /// `!!fontOfSlot(rpr.rFonts, 'eastAsia', ctx.fmt.theme)` (resolve.ts, F2)
    fn east_asia_font(&mut self, rpr: &RPr) -> LResult<bool>;
    /// `++lineSeq`
    fn next_line_seq(&mut self) -> LResult<LineSeq>;
    /// `paintInlineObject(ctx, out, g, x0, baseY0)` (paint.ts:196)
    fn inline_object(&mut self, p: &PreparedPara, g: &Glyph, x0: f64, base_y0: f64, out: &mut PassItems) -> LResult<()>;
    /// `g.obj?.shape` of a horizontal-rule glyph (`None`: no shape)
    fn hr_shape(&mut self, p: &PreparedPara, g: &Glyph) -> LResult<Option<HrShape>>;
    /// charges the work budget (loops whose length comes from coordinates)
    fn charge(&mut self, units: u64) -> LResult<()>;
    /// Front C: the glyph id of `cp` in the face (a mirrored character's glyph); `None` where the env has no fonts.
    fn glyph_id(&mut self, _face: FaceId, _cp: u32) -> LResult<Option<u32>> {
        Ok(None)
    }
    /// The ascent and the descent that Windows gives the face at 600 dpi (px): of its VDMX at this size, or its win metrics
    /// rounded.
    fn device_heights(&mut self, face: FaceId, size_pt: f64) -> LResult<(f64, f64)> {
        let m = self.face_metrics(face)?;
        let em = jm::round((size_pt * 600.0) / 72.0);
        Ok((jm::round(m.bare_ascent * em), jm::round(m.descent * em)))
    }
    /// The strikeout of the face (OS/2; position of its top above the baseline and thickness, em); `None`: the frozen TS's.
    fn strikeout(&mut self, _face: FaceId) -> LResult<Option<(f64, f64)>> {
        Ok(None)
    }
    /// Front C: the face's units per em (the scale of shaped glyph offsets).
    fn units_per_em(&mut self, _face: FaceId) -> LResult<f64> {
        Ok(1000.0)
    }
    /// WordCraft study (L12): the face of an emphasis mark's font family (`None`: the marks are not painted — the facet
    /// replays of the frozen TS, which has no marks)
    fn emphasis_face(&mut self, _family: &str) -> LResult<Option<FaceId>> {
        Ok(None)
    }
}

// ── PassItems with their side data ──────────────────────────────────────────────────────────

/// `out.push(item)` for an item without columns.
pub(crate) fn push_item(out: &mut PassItems, it: Item) {
    out.list.push_plain(it);
    out.side.push(ItemSide::default());
}

/// `out.push({ t: 'path', … })`.
pub(crate) fn push_path(out: &mut PassItems, cmds: &[PathCmd], fill: Option<Sym>, stroke: Option<Stroke>, even_odd: bool) -> LResult<()> {
    out.list.push_path(cmds, fill, stroke, even_odd)?;
    out.side.push(ItemSide::default());
    Ok(())
}

fn rect(out: &mut PassItems, x: f64, y: f64, w: f64, h: f64, fill: Sym) {
    push_item(out, Item::Rect { x, y, w, h, fill, alpha: OptF64::NONE });
}

fn line_item(out: &mut PassItems, [x1, y1, x2, y2]: [f64; 4], color: Sym, width_pt: f64, dash: Option<LineDash>) {
    push_item(out, Item::Line { x1, y1, x2, y2, color, width_pt, dash });
}

/// `String.fromCodePoint(cp)` appended to `text` (a lone surrogate value stays one unit; above
/// U+10FFFF the TS throws `RangeError`).
fn push_code_point(text: &mut Vec<u16>, cp: u32) -> LResult<()> {
    if cp < 0x1_0000 {
        text.push(u16::try_from(cp).map_err(|_| LayoutError::Internal("paint: code point"))?);
    } else if cp <= 0x10_ffff {
        let v = cp - 0x1_0000;
        text.push(u16::try_from(0xd800 + (v >> 10)).map_err(|_| LayoutError::Internal("paint: code point"))?);
        text.push(u16::try_from(0xdc00 + (v & 0x3ff)).map_err(|_| LayoutError::Internal("paint: code point"))?);
    } else {
        return Err(LayoutError::Internal("paint: String.fromCodePoint RangeError"));
    }
    Ok(())
}

/// A glyph run being built (`GlyphRunItem` before `out.push(run)`).
struct RunBuf {
    face: FaceId,
    size_pt: f64,
    color: Sym,
    y: f64,
    scale_x: OptF64,
    alpha: OptF64,
    fx: Option<TextFxId>,
    flags: RunFlags,
    line_box: Option<LineBox>,
    glyphs: Vec<(u32, f64, Option<u32>)>,
    text: Vec<u16>,
    /// `w:emboss`, `w:imprint`, `w:shadow`: copies of the run beside it
    legacy: LegacyFx,
}

impl RunBuf {
    fn new(face: FaceId, size_pt: f64, color: Sym, y: f64) -> RunBuf {
        RunBuf {
            face,
            size_pt,
            color,
            y,
            scale_x: OptF64::NONE,
            alpha: OptF64::NONE,
            fx: None,
            flags: RunFlags::default(),
            line_box: None,
            glyphs: Vec::new(),
            text: Vec::new(),
            legacy: LegacyFx::None,
        }
    }

    /// A copy of the run (`by` twips to the right and down) drawn as curves, without text.
    fn copy(&self, by: f64, color: Sym) -> RunBuf {
        RunBuf {
            face: self.face,
            size_pt: self.size_pt,
            color,
            y: self.y + by,
            scale_x: self.scale_x,
            alpha: self.alpha,
            fx: None,
            flags: self.flags.with(RunFlags::AS_PATH, true),
            line_box: None,
            glyphs: self.glyphs.iter().map(|&(cp, x, gid)| (cp, x + by, gid)).collect(),
            text: Vec::new(),
            legacy: LegacyFx::None,
        }
    }

    /// [`RunBuf::push`] with the copies of `w:emboss`, `w:imprint` and `w:shadow` as Word draws them (`textrules/
    /// tr-legacy-fx`): the text itself in grey with two copies up and left of it (emboss) or down and right (imprint), the
    /// nearer one in its own colour; or the text over a grey copy.
    fn push_with<E: PaintEnv + ?Sized>(mut self, env: &mut E, out: &mut PassItems) -> LResult<()> {
        let hex = |env: &mut E, h: &str| env.intern(&h.encode_utf16().collect::<Vec<u16>>());
        const STEP: f64 = 19.2; // 8 px of 600 dpi, at every size
        match self.legacy {
            LegacyFx::None => self.push(out),
            LegacyFx::Shadow => {
                let by = jm::round(self.size_pt * 600.0 / 72.0 / 24.0) * 2.4;
                let grey = hex(env, "C0C0C0")?;
                let mut shadow = self.copy(by, grey);
                if self.fx.is_some() && self.flags.has(RunFlags::AS_PATH) {
                    // (w:outline has no text of its own: the shadow is the text, as in Word's PDF)
                    shadow.flags = shadow.flags.with(RunFlags::AS_PATH, false);
                    (shadow.line_box, shadow.text) = (self.line_box, std::mem::take(&mut self.text));
                }
                shadow.push(out)?;
                self.push(out)
            }
            LegacyFx::Emboss | LegacyFx::Imprint => {
                let by = if self.legacy == LegacyFx::Emboss { -STEP } else { STEP };
                let black = hex(env, "000000")?;
                let (far, near) = (self.copy(2.0 * by, black), self.copy(by, self.color));
                self.color = hex(env, "999999")?;
                if by > 0.0 {
                    far.push(out)?;
                    self.push(out)?;
                } else {
                    self.push(out)?;
                    far.push(out)?;
                }
                near.push(out)
            }
        }
    }

    /// `out.push(run)`.
    fn push(self, out: &mut PassItems) -> LResult<()> {
        let head = GlyphRunHead {
            face: self.face,
            color: self.color,
            size_pt: self.size_pt,
            y: self.y,
            text: &self.text,
            scale_x: self.scale_x,
            alpha: self.alpha,
            fx: self.fx,
            flags: self.flags,
        };
        out.list.push_glyphs(head, self.glyphs.iter().copied())?;
        let glyph = self.line_box.map(|line_box| GlyphMeta { line_box: Some(line_box), line_num: false });
        out.side.push(ItemSide { glyph, ..ItemSide::default() });
        Ok(())
    }
}

/// The run key of `paintLine` (paint.ts:62), compared as the TS compares the template string:
/// component by component (numbers by their JS string: `-0` and `0` alike, NaN equal to NaN). The
/// string components (face key, colour, `fxKey`) could only make two different tuples print the
/// same string if one of them contained `|`; then the full strings are compared (F5-5).
#[derive(Clone, PartialEq)]
struct RunKeyParts {
    face_key: Sym,
    synth: (bool, bool),
    size: u64,
    color: Sym,
    shift: u64,
    w: u64,
    alpha: u64,
    colr: bool,
    /// `st.fxKey ?? ''`
    fx_key: Box<str>,
    /// (not in the TS's key)
    legacy: LegacyFx,
    /// 0: by code point; 1: an OpenType-swapped glyph (curves in the PDF); 2: front C, a shaped or mirrored glyph
    /// (a glyph id with its text: [`RunFlags::SHAPED`])
    gid: u8,
}

fn num_eq_key(v: f64) -> u64 {
    if v == 0.0 { 0 } else { uo_jsnum::conv::canonicalize_nan(v).to_bits() }
}

impl RunKeyParts {
    /// The full TS string, built only when a string component contains `|`.
    fn text(&self, nums: [f64; 4], color: &[u16], key: &[u16]) -> Vec<u16> {
        let put = |t: &str, s: &mut Vec<u16>| s.extend(t.encode_utf16());
        let mut s: Vec<u16> = key.to_vec();
        put("|", &mut s);
        put(if self.synth.0 { "1" } else { "0" }, &mut s);
        put(if self.synth.1 { "1" } else { "0" }, &mut s);
        put("|", &mut s);
        put(&uo_jsnum::format::to_js_string(nums[0]), &mut s);
        put("|", &mut s);
        s.extend_from_slice(color);
        for v in &nums[1..] {
            put("|", &mut s);
            put(&uo_jsnum::format::to_js_string(*v), &mut s);
        }
        put("|", &mut s);
        put(if self.colr { "c" } else { "" }, &mut s);
        put("|", &mut s);
        put(&self.fx_key, &mut s);
        put("|", &mut s);
        put(
            match self.gid {
                0 => "",
                1 => "g",
                _ => "s",
            },
            &mut s,
        );
        s
    }
}

/// `paintLine(ctx, out, line, frameX, top)` through the engine's context.
pub fn paint_line(cx: &mut Cx<'_, '_>, p: &PreparedPara, line: &Line, at: LinePlacement, out: &mut PassItems) -> LResult<()> {
    paint_line_in(cx, p, line, at.frame_x, at.top, out)?;
    paint_run_boxes(cx, p, line, out, at.frame_x, at.top + line.baseline)
}

/// `paintLine(ctx, out, line, frameX, top)` (paint.ts:19): a text line → display items (grouped
/// glyphs, underlines, highlights).
pub fn paint_line_in<E: PaintEnv + ?Sized>(
    env: &mut E,
    p: &PreparedPara,
    line: &Line,
    frame_x: f64,
    top: f64,
    out: &mut PassItems,
) -> LResult<()> {
    let base_y = top + line.baseline;
    let line_id = env.next_line_seq()?;
    let mut all: Vec<PlacedGlyph> = line.marker.iter().flatten().chain(line.placed.iter()).copied().collect();
    // front C: a line with bidi levels is painted in visual order (glyph runs, decorations), left to right
    if p.rtl || p.bidi.is_some() {
        all.sort_by(|a, b| a.x.total_cmp(&b.x));
    }
    let glyph = |q: &PlacedGlyph| glyph_of(p, q.g).ok_or(LayoutError::Internal("paint: placed glyph out of range"));
    let style = |g: &Glyph| p.styles.get(g.style.0 as usize).ok_or(LayoutError::Internal("paint: glyph style"));
    let word_rules = env.settings().word;
    let (emph, rules) = (word_rules.emphasis_marks, word_rules.text);
    // backgrounds: run shading and highlight (behind the text)
    let mut room = crate::lines::BorderRoom::default();
    for pg in &all {
        let g = glyph(pg)?;
        let st = style(&g)?;
        let edge = if rules && p.run_borders { room.of(p, &g) } else { 0.0 };
        // `st.highlight ?? st.shading`, then `!fill`
        let Some(fill) = st.highlight.as_deref().or(st.shading.as_deref()) else { continue };
        if fill.is_empty() || pg.w <= 0.0 || g.kind == GlyphKind::Lb || g.kind == GlyphKind::Pb {
            continue;
        }
        let m = env.face_metrics(g.face)?;
        // (Word: the highlight of characters in a box goes up to its outer edge)
        let more = if st.highlight.is_some() { edge } else { 0.0 };
        let asc = m.ascent * st.size_pt * 20.0 + more;
        let desc = m.descent * st.size_pt * 20.0 + more;
        let fill = env.intern(&fill.encode_utf16().collect::<Vec<u16>>())?;
        rect(out, frame_x + pg.x, base_y - asc, pg.w, asc + desc, fill);
    }
    // glyphs, grouped by face/size/colour/shift
    // (WordCraft study, L12: the emphasis marks of a run follow its glyphs, as in Word's PDF)
    let mut pending_marks: Vec<PlacedGlyph> = Vec::new();
    let mut run_em = false;
    let mut run: Option<RunBuf> = None;
    let mut run_key: Option<(RunKeyParts, [f64; 4])> = None;
    let flush =
        |env: &mut E, run: &mut Option<RunBuf>, run_key: &mut Option<(RunKeyParts, [f64; 4])>, out: &mut PassItems| -> LResult<()> {
            if let Some(r) = run.take()
                && !r.glyphs.is_empty()
            {
                r.push_with(env, out)?;
            }
            *run_key = None;
            Ok(())
        };
    for (k, pg) in all.iter().enumerate() {
        let g = glyph(pg)?;
        if let Some(mi) = g.math {
            flush(env, &mut run, &mut run_key, out)?;
            emph_flush(env, p, &mut pending_marks, out, frame_x, base_y)?;
            let mb = p.math.get(mi as usize).ok_or(LayoutError::Internal("paint: g.math"))?;
            paint_math(env, p, out, mb, frame_x, pg.x, base_y, line, line_id)?;
            continue;
        }
        if g.kind != GlyphKind::Char && g.kind != GlyphKind::Nbsp && !(g.kind == GlyphKind::Shy && pg.w > 0.0) {
            if g.kind == GlyphKind::Space {
                continue;
            }
            flush(env, &mut run, &mut run_key, out)?;
            emph_flush(env, p, &mut pending_marks, out, frame_x, base_y)?;
            if g.kind == GlyphKind::Tab && pg.leader.is_some() {
                paint_leader(env, p, out, &all, k, frame_x, base_y)?;
            }
            // (a picture bullet's glyph has no model run: the TS one is a run built by
            // `prepareParagraph`, F4 — painted the same way)
            if g.kind == GlyphKind::Obj && (g.obj.is_some() || g.pic_bullet.is_some()) && g.adv > 0.0 {
                env.inline_object(p, &g, frame_x + pg.x, base_y, out)?;
            }
            if g.kind == GlyphKind::Obj
                && g.hr.is_some()
                && let (Some(sh), Some(fr)) = (env.hr_shape(p, &g)?, line.hr_frame)
            {
                let first_line = if line.start == 0 { p.first_line } else { 0.0 };
                paint_hr(env, p, out, &g, &sh, (frame_x, first_line), fr, base_y)?;
            }
            if g.kind == GlyphKind::Box
                && let Some(b) = g.check_box
            {
                paint_check_box(env, p, out, &g, b, frame_x + pg.x, base_y)?;
            }
            continue;
        }
        // variation selector (U+FE0E/FE0F, emoji): no glyph
        if (0xfe00..=0xfe0f).contains(&g.cp) {
            continue;
        }
        // typographic spaces handled as characters (FORMTEXT result): blank — without the .notdef
        // of a font that lacks them (corpus t43)
        if (0x2000..=0x200a).contains(&g.cp) || g.cp == 0x3000 {
            continue;
        }
        // front C: a later code point of a shaped cluster (the cluster's first one draws it)
        if g.shaped.is_some_and(|r| !r.is_head()) {
            continue;
        }
        let st = style(&g)?;
        // text WITHOUT fill (w14:noFill / alpha 100%) and without outline: Word neither draws nor
        // writes it to the PDF (oracle hidetext/tf-nofill, tf-alpha100)
        if st.alpha.get() == Some(0.0) && !st.outline && !st.fx.is_some_and(|fx| env.fx_draws(fx)) {
            flush(env, &mut run, &mut run_key, out)?;
            emph_flush(env, p, &mut pending_marks, out, frame_x, base_y)?;
            continue;
        }
        // colour emoji (COLR): Word draws the coloured layers, no extractable text (oracle
        // hidetext/emoji)
        let colr = env.colr(g.face, g.cp)?;
        let face_key = env.face_key(g.face)?;
        let synth = env.face_synth(g.face)?;
        let color = env.intern(&st.color)?;
        // `st.rpr.w ?? 100`
        let w_num = st.rpr.w.and_then(crate::model::JsNumber::as_f64);
        let w_key = w_num.unwrap_or(100.0);
        let alpha_key = st.alpha.or(1.0);
        let parts = RunKeyParts {
            face_key,
            synth,
            size: num_eq_key(g.size_pt),
            color,
            shift: num_eq_key(st.shift),
            w: num_eq_key(w_key),
            alpha: num_eq_key(alpha_key),
            colr,
            fx_key: st.fx_key.clone().unwrap_or_default(),
            legacy: st.legacy,
            gid: if g.shaped.is_some() || (pg.rtl && g.sub_gid.is_none() && uo_text::bidi::mirror(g.cp).is_some()) {
                2
            } else {
                u8::from(g.sub_gid.is_some())
            },
        };
        let nums = [g.size_pt, st.shift, w_key, alpha_key];
        // wave 6 (L): the run key strings only when they can decide (the same answer as building them per
        // glyph): equal components print the same string (`num_eq_key` equality prints the same
        // `String(x)`, a symbol is its text); different ones print the same string only through a `|`
        // inside a string component of BOTH (F5-5), and then the full strings are compared
        // (L12: a change of emphasis starts a new run, so the marks follow their own glyphs)
        let em_now = emph && crate::lines::emphasis_mark(p, &g).is_some();
        let same = run_em == em_now
            && match &run_key {
                Some((prev, prev_nums)) => {
                    *prev == parts || {
                        let bar = u16::from(b'|');
                        let ambiguous = |k: &RunKeyParts| -> bool {
                            env.sym_text(k.face_key).contains(&bar) || env.sym_text(k.color).contains(&bar) || k.fx_key.contains('|')
                        };
                        prev.legacy == parts.legacy
                            && ambiguous(prev)
                            && ambiguous(&parts)
                            && prev.text(*prev_nums, &env.sym_text(prev.color), &env.sym_text(prev.face_key))
                                == parts.text(nums, &env.sym_text(parts.color), &env.sym_text(parts.face_key))
                    }
                }
                None => false,
            };
        if !same {
            flush(env, &mut run, &mut run_key, out)?;
            emph_flush(env, p, &mut pending_marks, out, frame_x, base_y)?;
            run_em = em_now;
            let drop = text_align_drop(env, p, line, &g)?;
            let mut r = RunBuf::new(g.face, g.size_pt, color, base_y - st.shift + drop);
            r.legacy = st.legacy;
            // `st.rpr.w && st.rpr.w !== 100`
            if let Some(w) = w_num.filter(|&w| uo_jsnum::conv::truthy(w) && w != 100.0) {
                r.scale_x = OptF64::some(w / 100.0);
            }
            r.flags = r.flags.with(RunFlags::SYNTH_BOLD, synth.0).with(RunFlags::SYNTH_ITALIC, synth.1);
            if let Some(a) = st.alpha.get() {
                r.alpha = OptF64::some(a);
                // translucent: Word draws CURVES, not text (oracle hidetext/tf-alpha50)
                if a > 0.0 && a < 1.0 {
                    r.flags = r.flags.with(RunFlags::AS_PATH, true);
                }
            }
            r.line_box =
                Some(LineBox { asc: line.baseline - st.shift, desc: line.height - line.baseline + st.shift, lead: pg.x, line: line_id });
            if colr {
                r.flags = r.flags.with(RunFlags::AS_PATH, true).with(RunFlags::COLR, true);
            }
            r.fx = st.fx;
            // w:outline: curves, as Word writes it
            if st.hollow {
                r.flags = r.flags.with(RunFlags::AS_PATH, true);
            }
            // a swapped glyph (OpenType): no character in the PDF — as curves, like WordArt
            if parts.gid == 1 {
                r.flags = r.flags.with(RunFlags::AS_PATH, true);
            }
            // front C: glyph ids with their text (the PDF writes each with its cluster's text)
            if parts.gid == 2 {
                r.flags = r.flags.with(RunFlags::SHAPED, true);
            }
            run = Some(r);
            run_key = Some((parts.clone(), nums));
        }
        let cp = if g.kind == GlyphKind::Shy { 0x2d } else { g.cp };
        let cp = if pg.g == GlyphSrc::Para(line.start) && rules { dutch_line_start(p, line.start, cp) } else { cp };
        if parts.gid == 2 {
            shaped_glyphs(env, p, &g, pg, frame_x, &mut run, out)?;
        } else if let Some(r) = run.as_mut() {
            r.glyphs.push((cp, frame_x + pg.x, g.sub_gid));
            push_code_point(&mut r.text, cp)?;
        }
        if emph && crate::lines::emphasis_mark(p, &g).is_some() {
            pending_marks.push(*pg);
        }
    }
    flush(env, &mut run, &mut run_key, out)?;
    emph_flush(env, p, &mut pending_marks, out, frame_x, base_y)?;
    // underline / strike — by contiguous stretches with the same style
    paint_decorations(env, p, out, line, &all, frame_x, base_y)
}

/// `w:textAlignment` ([`TextAlign`]): how much lower the glyph stands than the baseline of the line. In a line of an exact
/// height every character is aligned with the baseline itself, also when they are all alike: at the top it hangs under it.
fn text_align_drop<E: PaintEnv + ?Sized>(env: &mut E, p: &PreparedPara, line: &Line, g: &Glyph) -> LResult<f64> {
    let Some(align) = TextAlign::of(p).filter(|_| env.settings().word.text && g.kind != GlyphKind::Obj) else { return Ok(0.0) };
    if p.line_rule == crate::para::LineRule::Exact {
        return Ok(align.place(env.device_heights(g.face, TextAlign::size(p, g))?));
    }
    let glyphs = line.placed.iter().filter_map(|q| glyph_of(p, q.g));
    let Some((face, size)) = TextAlign::tallest(p, glyphs) else { return Ok(0.0) };
    let own = align.place(env.device_heights(g.face, TextAlign::size(p, g))?);
    Ok(own - align.line_place(&env.face_metrics(face)?, size))
}

/// The line of a bar tab stop (`textrules/tr-bar`): 0.28 pt wide right of the stop, over the whole height of the line, on
/// every line of the paragraph whatever its tabs, in black.
pub fn paint_bars(cx: &mut Cx<'_, '_>, p: &PreparedPara, frame_x: f64, top: f64, bottom: f64, out: &mut PassItems) -> LResult<()> {
    if cx.opts.ts_text_rules || !p.tabs.iter().any(|t| t.val == crate::output::TabAlign::Bar) {
        return Ok(());
    }
    let color = PaintEnv::intern(cx, &"000000".encode_utf16().collect::<Vec<u16>>())?;
    for t in p.tabs.iter().filter(|t| t.val == crate::output::TabAlign::Bar) {
        let x = frame_x + t.pos + 2.8;
        line_item(out, [x, top, x, bottom], color, 0.14, None);
    }
    Ok(())
}

/// Word's Dutch: a vowel with a diaeresis that opens a line after a break inside its word loses it ("indus-|trieel",
/// "be-|eindig"; `wc-hyphword/hw-nl-*`) — the diaeresis says that the vowel starts a syllable, and now the line does.
fn dutch_line_start(p: &PreparedPara, start: u32, cp: u32) -> u32 {
    let plain = match cp {
        0xe4 => 'a',
        0xeb => 'e',
        0xef => 'i',
        0xf6 => 'o',
        0xfc => 'u',
        _ => return cp,
    };
    let inside = start
        .checked_sub(1)
        .and_then(|k| p.glyphs.get(k as usize))
        .is_some_and(|q| q.kind == GlyphKind::Char && crate::hyphenate::letter_not_mark(q));
    let dutch = p
        .glyphs
        .get(start as usize)
        .and_then(|g| p.styles.get(g.style.0 as usize))
        .and_then(|st| st.rpr.lang.as_deref())
        .and_then(|l| l.val.as_deref())
        .is_some_and(|l| l.get(..2).is_some_and(|t| t.eq_ignore_ascii_case("nl")));
    if inside && dutch { u32::from(plain) } else { cp }
}

/// The borders around characters (`w:bdr`) of a line, from the top of the font to its foot plus `w:space`, by the heights
/// Windows gives the font; in a line of an exact height, as high as the line.
fn paint_run_boxes(cx: &mut Cx<'_, '_>, p: &PreparedPara, line: &Line, out: &mut PassItems, frame_x: f64, base_y: f64) -> LResult<()> {
    if cx.opts.ts_table_borders || !p.run_borders {
        return Ok(());
    }
    for b in crate::lines::run_boxes(p, &line.placed) {
        let (mut asc, mut desc) = (0.0, 0.0);
        let (mut x0, mut x1) = (f64::INFINITY, f64::NEG_INFINITY);
        let mut room = crate::lines::BorderRoom::default();
        for q in line.placed.get(b.first..=b.last).unwrap_or(&[]) {
            let g = crate::lines::glyph_of(p, q.g).ok_or(LayoutError::Internal("paint: placed glyph"))?;
            let e = room.of(p, &g);
            let (mut up, mut down) = (g.asc + e, g.desc + e);
            if g.kind != GlyphKind::Obj {
                let size = TextAlign::size(p, &g);
                let (a, d) = PaintEnv::device_heights(cx, g.face, size)?;
                let m = face_metrics_of(cx, g.face)?;
                let gap = jm::round((m.ascent - m.bare_ascent) * size * 600.0 / 72.0);
                up += (a + gap) * 2.4 - m.ascent * size * 20.0;
                down += d * 2.4 - m.descent * size * 20.0;
            }
            (asc, desc) = (jm::max(asc, up), jm::max(desc, down));
            (x0, x1) = (jm::min(x0, q.x), jm::max(x1, q.x + q.w));
        }
        let (mut top, mut foot) = (base_y - asc, base_y + desc);
        if p.line_rule == crate::para::LineRule::Exact {
            (top, foot) = (base_y - line.baseline, base_y - line.baseline + line.height);
        }
        let side = Some(b.border);
        frame_at(cx, out, [side, side, side, side], [frame_x + x0 - b.side, top, frame_x + x1 + b.side, foot], [1.0; 4])?;
    }
    Ok(())
}

/// Front C: the glyphs of a shaped cluster (or a mirrored character at an odd level) into a [`RunFlags::SHAPED`] run:
/// each glyph id at the cluster's x plus its offset, the cluster's text (its code points, then U+0000) after the
/// FIRST glyph and an empty text (U+0000) after the others. A glyph raised or lowered by the shaper (a mark) goes in a
/// run of its own at its baseline.
fn shaped_glyphs<E: PaintEnv + ?Sized>(
    env: &mut E,
    p: &PreparedPara,
    g: &Glyph,
    pg: &PlacedGlyph,
    frame_x: f64,
    run: &mut Option<RunBuf>,
    out: &mut PassItems,
) -> LResult<()> {
    let x0 = frame_x + pg.x;
    let Some(sr) = g.shaped else {
        // a mirrored character: its mirror's glyph, its own text
        let gid = uo_text::bidi::mirror(g.cp).map_or(Ok(None), |m| env.glyph_id(g.face, m))?.filter(|&id| id != 0);
        if let Some(r) = run.as_mut() {
            r.glyphs.push((g.cp, x0, Some(gid.unwrap_or_else(|| env.glyph_id(g.face, g.cp).ok().flatten().unwrap_or(0)))));
            push_code_point(&mut r.text, g.cp)?;
            r.text.push(0);
        }
        return Ok(());
    };
    let GlyphSrc::Para(k) = pg.g else { return Ok(()) };
    let mut text: Vec<u16> = Vec::new();
    for q in p.glyphs.get(k as usize..(k as usize + usize::from(sr.chars)).min(p.glyphs.len())).unwrap_or(&[]) {
        text.extend_from_slice(q.ch.as_units());
    }
    let upm = env.units_per_em(g.face)?;
    let st = p.styles.get(g.style.0 as usize).ok_or(LayoutError::Internal("paint: shaped style"))?;
    let hs = st.rpr.w.and_then(crate::model::JsNumber::as_f64).filter(|&w| uo_jsnum::conv::truthy(w)).unwrap_or(100.0) / 100.0;
    let scale = g.size_pt * 20.0 / upm;
    let pieces = p.shaped.get(sr.start as usize..sr.start as usize + usize::from(sr.len)).unwrap_or(&[]);
    for (i, piece) in pieces.iter().enumerate() {
        let x = x0 + f64::from(piece.dx) * scale * hs;
        let cp = if i == 0 { g.cp } else { 0xFEFF };
        let Some(r) = run.as_mut() else { break };
        if piece.dy == 0 {
            r.glyphs.push((cp, x, Some(piece.gid)));
            if i == 0 {
                r.text.extend_from_slice(&text);
            }
            r.text.push(0);
        } else {
            // a mark off the baseline: a run of its own (the display list has one y per run)
            let mut m = RunBuf::new(r.face, r.size_pt, r.color, r.y - f64::from(piece.dy) * scale);
            m.scale_x = r.scale_x;
            m.alpha = r.alpha;
            m.fx = r.fx;
            m.flags = r.flags;
            m.line_box = r.line_box;
            m.glyphs.push((cp, x, Some(piece.gid)));
            if i == 0 {
                m.text.extend_from_slice(&text);
            }
            m.text.push(0);
            m.push(out)?;
        }
    }
    Ok(())
}

/// Paints the emphasis marks of the glyphs just flushed (L12).
fn emph_flush<E: PaintEnv + ?Sized>(
    env: &mut E,
    p: &PreparedPara,
    pending: &mut Vec<PlacedGlyph>,
    out: &mut PassItems,
    frame_x: f64,
    base_y: f64,
) -> LResult<()> {
    if pending.is_empty() {
        return Ok(());
    }
    let marks = std::mem::take(pending);
    paint_emphasis_marks(env, p, out, &marks, frame_x, base_y)
}

/// WordCraft study (L12, `wcl3/m-emph-*`, `wcl4/n-emph-mix`; record "WordCraft study — lines"): Word's emphasis marks, one
/// per non-space character of a run with `w:em`, at the run's size and colour — dot U+FF0E and comma U+3001 in
/// "MS Mincho" at the baseline − 1.0·size, circle U+02DA in "Batang" at − 0.294·size, underDot U+FF0E in "SimSun" at the
/// baseline + 0.382·size (the names of Word's PDF, resolved through the provider's fallback; never shipped), centred on the
/// character: x + (advance − w·size)/2. The mark runs are decoration: glyphs with an EMPTY run text (the display list's
/// text, read by the canonical form, holds the document's characters only).
fn paint_emphasis_marks<E: PaintEnv + ?Sized>(
    env: &mut E,
    p: &PreparedPara,
    out: &mut PassItems,
    placed: &[PlacedGlyph],
    frame_x: f64,
    base_y: f64,
) -> LResult<()> {
    let mut run: Option<(RunBuf, Sym, u64, u8)> = None;
    for pg in placed {
        let g = glyph_of(p, pg.g).ok_or(LayoutError::Internal("paint: placed glyph out of range"))?;
        if crate::lines::emphasis_mark(p, &g).is_none() {
            continue;
        }
        let st = p.styles.get(g.style.0 as usize).ok_or(LayoutError::Internal("paint: glyph style"))?;
        // (the mark's width w: `wcfix-lines` emph — dot/comma 0.337, circle 0.316, underDot 0.40 of the size)
        let (cp, family, dy, mw, kind): (u32, &str, f64, f64, u8) = match st.rpr.em.as_deref() {
            Some("dot") => (0xff0e, "MS Mincho", -1.0, 0.337, 0),
            Some("comma") => (0x3001, "MS Mincho", -1.0, 0.337, 1),
            Some("circle") => (0x02da, "Batang", -0.294, 0.316, 2),
            _ => (0xff0e, "SimSun", 0.382, 0.40, 3),
        };
        let Some(face) = env.emphasis_face(family)? else { return Ok(()) };
        let size = g.size_pt;
        let color = env.intern(&st.color)?;
        let y = base_y + dy * size * 20.0;
        let key = num_eq_key(size);
        if run.as_ref().is_none_or(|(_, c, k, kd)| *c != color || *k != key || *kd != kind) {
            if let Some((r, ..)) = run.take() {
                r.push(out)?;
            }
            run = Some((RunBuf::new(face, size, color, y), color, key, kind));
        }
        // a decoration: the glyph is drawn (its code point picks the glyph; Word's PDF holds it too) but the run carries
        // NO text — the marks are no characters of the document (Word's selectable text has none)
        if let Some((r, ..)) = run.as_mut() {
            r.glyphs.push((cp, frame_x + pg.x + (g.adv - mw * size * 20.0) / 2.0, None));
        }
    }
    if let Some((r, ..)) = run.take() {
        r.push(out)?;
    }
    Ok(())
}

/// `paintLeader(ctx, out, pg, frameX, baseY, all)` (paint.ts:102): a tab leader as Word draws it
/// (oracle tocdots), in 600-DPI pixels: the glyph/face/size/colour/shift of the TAB's run ('heavy'
/// also draws '_'); step = the glyph's advance at the device em, rounded to the pixel (+ the
/// run's `w:spacing`; × the `w:w` scale); an ABSOLUTE grid from the PAGE's left edge; whole glyphs
/// only, the first at k·step ≥ the text end, the last ending ≤ the next text's start.
fn paint_leader<E: PaintEnv + ?Sized>(
    env: &mut E,
    p: &PreparedPara,
    out: &mut PassItems,
    all: &[PlacedGlyph],
    i: usize,
    frame_x: f64,
    base_y: f64,
) -> LResult<()> {
    let pg = all.get(i).ok_or(LayoutError::Internal("paint: leader tab"))?;
    if pg.w <= 0.0 {
        return Ok(());
    }
    let g = glyph_of(p, pg.g).ok_or(LayoutError::Internal("paint: leader glyph"))?;
    let st = p.styles.get(g.style.0 as usize).ok_or(LayoutError::Internal("paint: leader style"))?;
    let ch: u16 = match pg.leader {
        Some(TabLeader::Hyphen) => u16::from(b'-'),
        Some(TabLeader::Underscore | TabLeader::Heavy) => u16::from(b'_'),
        Some(TabLeader::MiddleDot) => 0xb7,
        _ => u16::from(b'.'),
    };
    let cp = u32::from(ch);
    let rpr = &st.rpr;
    let em_px = jm::round((g.size_pt * 600.0) / 72.0);
    let (adv, upm) = env.advance_units(g.face, cp)?;
    let mut step = jm::round((adv * em_px) / upm);
    if let Some(sp) = rpr.spacing.filter(|v| v.truthy()) {
        step += jm::round(sp.to_number() / 2.4);
    }
    let w = rpr.w.filter(|v| v.truthy()).map(crate::model::JsNumber::to_number).filter(|&w| w != 100.0);
    let scale = w.map_or(1.0, |w| w / 100.0);
    step = jm::round(step * scale);
    if step <= 0.0 {
        return Ok(());
    }
    // the frame's px: half a pixel rounds to EVEN (472.5 → 472; 467.5 → 468 — oracle tdhalfpx)
    let fv = frame_x / 2.4;
    let ff = jm::floor(fv);
    let fx = if jm::abs(fv - ff - 0.5) < 1e-6 { ff + jm::rem(ff, 2.0) } else { jm::round(fv) };
    let x0 = display_end(env, p, all, i, fx)?;
    let x1 = fx + right_tab_px(env, p, all, i).unwrap_or_else(|| jm::round((pg.x + pg.w) / 2.4));
    let color = env.intern(&st.color)?;
    let mut r = RunBuf::new(g.face, g.size_pt, color, base_y - st.shift);
    if scale != 1.0 {
        r.scale_x = OptF64::some(scale);
    }
    let mut k = jm::ceil(x0 / step);
    while (k + 1.0) * step <= x1 {
        env.charge(1)?;
        r.glyphs.push((cp, k * step * 2.4, None));
        r.text.push(ch);
        k += 1.0;
    }
    if !r.glyphs.is_empty() {
        // no `lineBox` on a leader run
        let head = GlyphRunHead {
            face: r.face,
            color: r.color,
            size_pt: r.size_pt,
            y: r.y,
            text: &r.text,
            scale_x: r.scale_x,
            alpha: OptF64::NONE,
            fx: None,
            flags: RunFlags::default(),
        };
        out.list.push_glyphs(head, r.glyphs.iter().copied())?;
        out.side.push(ItemSide::default());
    }
    Ok(())
}

/// Where the text after a right tab starts (600-DPI px from the frame), when `all[i]` is one: Word rounds the stop and the
/// width of the text each to the pixel (`tdsweep/tds-*`: the text goes one pixel on at 8001, 8003, 8006, 8008 twips).
fn right_tab_px<E: PaintEnv + ?Sized>(env: &E, p: &PreparedPara, all: &[PlacedGlyph], i: usize) -> Option<f64> {
    if !env.settings().word.text {
        return None;
    }
    let tab = all.get(i)?;
    let text = all.get(i + 1..)?;
    let n = text.iter().take_while(|q| glyph_of(p, q.g).is_some_and(|g| g.kind != GlyphKind::Tab)).count();
    let text = text.get(..n)?;
    let last = text.last()?;
    let end = last.x + last.w;
    let stop = p.tabs.iter().find(|t| t.val == crate::output::TabAlign::Right && (t.pos - end).abs() < 0.5)?;
    (tab.x + tab.w <= end).then(|| jm::round(stop.pos / 2.4) - px_width(text))
}

/// The width of a text as Word shows it in the PDF (600-DPI px): from the internal unit (1/4096 pt) with the 32-bit
/// fixed-point multiplier 8534/2²², in pieces (the longest prefix whose width × 8534 + 2²¹ still fits in 2³²), each
/// rounded on its own.
fn px_width(text: &[PlacedGlyph]) -> f64 {
    let seg = |u: f64| jm::floor((u * 8534.0 + 2_097_152.0) / 4_194_304.0);
    let (mut px, mut u) = (0.0, 0.0);
    for q in text {
        let w = jm::round(q.w / WORD_UNIT);
        if u > 0.0 && (u + w) * 8534.0 + 2_097_152.0 >= 4_294_967_296.0 {
            px += seg(u);
            u = 0.0;
        }
        u += w;
    }
    px + seg(u)
}

/// `displayEnd(ctx, all, tab, fx)` (paint.ts:140): the end of the text before the tab as Word
/// SHOWS it in the PDF (600-DPI px): the text since the previous tab by [`px_width`].
fn display_end<E: PaintEnv + ?Sized>(env: &mut E, p: &PreparedPara, all: &[PlacedGlyph], i: usize, fx: f64) -> LResult<f64> {
    let tab = all.get(i).ok_or(LayoutError::Internal("paint: displayEnd tab"))?;
    let mut s = i;
    while s > 0 && all.get(s - 1).and_then(|q| glyph_of(p, q.g)).is_some_and(|g| g.kind != GlyphKind::Tab) {
        s -= 1;
    }
    let st = env.settings();
    if st.compatibility_mode < 15.0 && env.word97_line_breaks() {
        let from = if s < i { all.get(s) } else { Some(tab) };
        let g = from.and_then(|q| glyph_of(p, q.g)).ok_or(LayoutError::Internal("paint: displayEnd glyph"))?;
        let rpr = &p.styles.get(g.style.0 as usize).ok_or(LayoutError::Internal("paint: displayEnd style"))?.rpr;
        if env.east_asia_font(rpr)? {
            return Ok(fx + jm::round(tab.x / 2.4));
        }
    }
    let start_x = if s < i { all.get(s).map_or(f64::NAN, |q| q.x) } else { tab.x };
    Ok(fx + jm::round(start_x / 2.4) + px_width(all.get(s..i).unwrap_or(&[])))
}

/// `paintMath(out, box, frameX, x, baseY, line, lineId)` (paint.ts:160): an equation's fraction —
/// numerator and denominator, in that order, as Word writes the PDF — and the bar.
#[expect(clippy::too_many_arguments, reason = "the TS signature")]
fn paint_math<E: PaintEnv + ?Sized>(
    env: &mut E,
    p: &PreparedPara,
    out: &mut PassItems,
    mb: &MathBox,
    frame_x: f64,
    x: f64,
    base_y: f64,
    line: &Line,
    line_id: LineSeq,
) -> LResult<()> {
    let mut run: Option<RunBuf> = None;
    let mut key: Vec<u16> = Vec::new();
    for it in &mb.items {
        let st = p.styles.get(it.style.0 as usize).ok_or(LayoutError::Internal("paint: math style"))?;
        let face_key = env.face_key(it.face)?;
        let color = env.intern(&st.color)?;
        // `${it.face.key}|${it.sizePt}|${it.style.color}|${it.y}`
        let mut k = env.sym_text(face_key);
        k.extend("|".encode_utf16().chain(uo_jsnum::format::to_js_string(it.size_pt).encode_utf16()).chain("|".encode_utf16()));
        k.extend_from_slice(&st.color);
        k.extend("|".encode_utf16().chain(uo_jsnum::format::to_js_string(it.y).encode_utf16()));
        if run.is_none() || k != key {
            if let Some(r) = run.take() {
                r.push(out)?;
            }
            key = k;
            let mut r = RunBuf::new(it.face, it.size_pt, color, base_y + it.y);
            r.line_box =
                Some(LineBox { asc: line.baseline + it.y, desc: line.height - line.baseline - it.y, lead: x + it.x, line: line_id });
            run = Some(r);
        }
        if let Some(r) = run.as_mut() {
            r.glyphs.push((it.cp, frame_x + x + it.x, None));
            push_code_point(&mut r.text, it.cp)?;
        }
    }
    if let Some(r) = run.take() {
        r.push(out)?;
    }
    for r in &mb.rules {
        let fill = env.intern(&r.color)?;
        rect(out, frame_x + x + r.x, base_y + r.y, r.w, r.h, fill);
    }
    Ok(())
}

/// `paintCheckBox(out, g, x, baseY)` (paint.ts:180).
fn paint_check_box<E: PaintEnv + ?Sized>(
    env: &mut E,
    p: &PreparedPara,
    out: &mut PassItems,
    g: &Glyph,
    b: (f64, bool),
    x: f64,
    base_y: f64,
) -> LResult<()> {
    let (side, checked) = b;
    let st = p.styles.get(g.style.0 as usize).ok_or(LayoutError::Internal("paint: check box style"))?;
    let c = env.intern(&st.color)?;
    if env.settings().word.text {
        // Word: a square stroked 0.72 pt, 9 px of 600 dpi inside the cell of the font (`textrules/tr-check-*`)
        let (l, t) = (x + 21.6, base_y - g.asc + 22.8);
        let (r, b) = (l + side, t + side);
        let stroke = Some(Stroke { color: c, width_pt: 0.72, dash: None });
        let (m, line) = (|x, y| PathCmd::M { x, y }, |x, y| PathCmd::L { x, y });
        push_path(out, &[m(l, t), line(r, t), line(r, b), line(l, b), PathCmd::Z], None, stroke, false)?;
        if checked {
            push_path(out, &[m(l, t), line(r, b)], None, stroke, false)?;
            push_path(out, &[m(r, t), line(l, b)], None, stroke, false)?;
        }
        return Ok(());
    }
    // the box's foot ≈ 0.18 × the body below the baseline (measured)
    let top = base_y + 0.18 * (side / 1.07) - side;
    let w = jm::max(0.5, side / 20.0 / 16.0);
    line_item(out, [x, top, x + side, top], c, w, None);
    line_item(out, [x, top + side, x + side, top + side], c, w, None);
    line_item(out, [x, top, x, top + side], c, w, None);
    line_item(out, [x + side, top, x + side, top + side], c, w, None);
    if checked {
        line_item(out, [x, top, x + side, top + side], c, w, None);
        line_item(out, [x + side, top, x, top + side], c, w, None);
    }
    Ok(())
}

/// `paintHr(out, g, frameX, fr, baseY)` (paint.ts:234): the VML horizontal line (o:hr) as Word
/// draws it in the PDF (oracle vmlhr): a rectangle of the fill colour whose foot is at baseline +
/// the run face's descent − 2.5 pt; width = the frame's, or `o:hrpct` aligned by `o:hralign`;
/// without `o:hrnoshade`, the relief: 2 px borders, top and left in the colour, bottom and right
/// E3E3E3.
#[expect(clippy::too_many_arguments, reason = "the TS signature plus the shape")]
fn paint_hr<E: PaintEnv + ?Sized>(
    env: &mut E,
    p: &PreparedPara,
    out: &mut PassItems,
    g: &Glyph,
    sh: &HrShape,
    (frame_x, first_line): (f64, f64),
    fr: (f64, f64),
    base_y: f64,
) -> LResult<()> {
    let (left, right) = fr;
    // (Word gives the rule the whole width and moves it by the first line's indent, past the margin too — corpus hrind)
    let frame_x = frame_x + if sh.office { first_line } else { 0.0 };
    let avail = right - left;
    let mut w = match sh.hr_pct.filter(|&v| uo_jsnum::conv::truthy(v)) {
        Some(pct) => (avail * pct) / 1000.0,
        None if sh.width_twips > 0.0 => jm::min(sh.width_twips, avail),
        None => avail,
    };
    if w <= 0.0 {
        w = avail;
    }
    let x0 = frame_x
        + left
        + match sh.hr_align.as_deref() {
            Some("left") => 0.0,
            Some("right") => avail - w,
            _ => (avail - w) / 2.0,
        };
    let m = env.face_metrics(g.face)?;
    let st = p.styles.get(g.style.0 as usize).ok_or(LayoutError::Internal("paint: hr style"))?;
    // (in a line of exact height nothing goes below the baseline: corpus hrfont)
    let desc = if sh.office && p.line_rule == crate::para::LineRule::Exact { 0.0 } else { m.descent * g.size_pt * 20.0 };
    let bottom = base_y - st.shift + desc - 50.0;
    // `g.hr ?? sh.heightTwips`
    let h = g.hr.or(sh.height_twips);
    let fill = env.intern(&sh.fill)?;
    rect(out, x0, bottom - h, w, h, fill);
    if sh.hr_no_shade || h < 10.0 || w < 10.0 {
        return Ok(());
    }
    let e = 4.8; // 2 px at 600 dpi
    let light = env.intern(&"E3E3E3".encode_utf16().collect::<Vec<u16>>())?;
    rect(out, x0, bottom - h, w, e, fill);
    rect(out, x0, bottom - h + e, e, h - 2.0 * e, fill);
    rect(out, x0, bottom - e, w, e, light);
    rect(out, x0 + w - e, bottom - h + e, e, h - 2.0 * e, light);
    Ok(())
}

/// A decoration stretch (`Seg`, paint.ts:254): from `x0` to `x1`, its first glyph.
struct DecoSeg<'p> {
    x0: f64,
    x1: f64,
    g: std::borrow::Cow<'p, Glyph>,
}

/// `paintDecorations(out, all, frameX, baseY, line)` (paint.ts:253).
fn paint_decorations<E: PaintEnv + ?Sized>(
    env: &mut E,
    p: &PreparedPara,
    out: &mut PassItems,
    line: &Line,
    all: &[PlacedGlyph],
    frame_x: f64,
    base_y: f64,
) -> LResult<()> {
    // underlines: the geometry measured in Word (underline.ts)
    paint_underlines(env, p, out, all, frame_x, base_y)?;
    let style = |g: &Glyph| p.styles.get(g.style.0 as usize);
    // `segs((g) => g.style.strike || g.style.dstrike)`
    let mut res: Vec<DecoSeg<'_>> = Vec::new();
    let mut cur: Option<DecoSeg<'_>> = None;
    // trailing spaces of the line get no decoration
    let mut last_content: Option<usize> = None;
    for (k, q) in all.iter().enumerate() {
        let Some(g) = glyph_of(p, q.g) else { continue };
        if !matches!(g.kind, GlyphKind::Space | GlyphKind::Lb | GlyphKind::Pb) {
            last_content = Some(k);
        }
    }
    for (k, pg) in all.iter().enumerate() {
        let g = glyph_of(p, pg.g).ok_or(LayoutError::Internal("paint: decoration glyph"))?;
        let pred = style(&g).is_some_and(|st| st.strike || st.dstrike);
        let on = last_content.is_some_and(|lc| k <= lc) && pred && pg.w > 0.0 && g.kind != GlyphKind::Lb && g.kind != GlyphKind::Pb;
        // `cur.g.style === g.style`: one style object per run (StyleIx)
        let joins = on && cur.as_ref().is_some_and(|c| c.g.style == g.style && jm::abs(c.x1 - (frame_x + pg.x)) < 1.0);
        if joins {
            if let Some(c) = cur.as_mut() {
                c.x1 = frame_x + pg.x + pg.w;
            }
        } else if on {
            if let Some(c) = cur.take() {
                res.push(c);
            }
            cur = Some(DecoSeg { x0: frame_x + pg.x, x1: frame_x + pg.x + pg.w, g });
        } else if let Some(c) = cur.take() {
            res.push(c);
        }
    }
    if let Some(c) = cur.take() {
        res.push(c);
    }
    for s in &res {
        let st: &RunStyle = style(&s.g).ok_or(LayoutError::Internal("paint: strike style"))?;
        let color = env.intern(&st.color)?;
        let base = base_y - st.shift + text_align_drop(env, p, line, &s.g)?;
        // Word: the strike hangs from the font's strikeout position, both rounded to 1/600 in; the two of a double one are
        // one thickness above and below it (`textrules/tr-strike*`)
        if let Some((pos, size)) = env.strikeout(s.g.face)? {
            let em = st.size_pt * 600.0 / 72.0;
            let (top, t) = (jm::round(pos * em), jm::max(1.0, jm::round(size * em)));
            let offsets = if st.dstrike { [Some(-t), Some(t)] } else { [Some(0.0), None] };
            for off in offsets.into_iter().flatten() {
                rect(out, s.x0, base - (top + off) * 2.4, s.x1 - s.x0, t * 2.4, color);
            }
            continue;
        }
        let m = env.face_metrics(s.g.face)?;
        let y = base - m.ascent * st.size_pt * 20.0 * 0.3;
        let w = jm::max(0.5, m.underline_thick * st.size_pt);
        line_item(out, [s.x0, y, s.x1, y], color, w, None);
        if st.dstrike {
            line_item(out, [s.x0, y - w * 40.0, s.x1, y - w * 40.0], color, w, None);
        }
    }
    Ok(())
}

// ── borders ─────────────────────────────────────────────────────────────────────────────────

fn border_on(b: Option<&BorderSpec>) -> Option<&BorderSpec> {
    b.filter(|b| &*b.val != "none" && &*b.val != "nil")
}

/// `b.sz ?? 4` (`null` is nullish).
fn sz_or(b: &BorderSpec, d: f64) -> f64 {
    b.sz.and_then(crate::model::JsNumber::as_f64).unwrap_or(d)
}

/// `borderWidth(b)` (paint.ts:290): the drawn thickness (twips) of an OOXML border (`w:sz` in
/// 1/8 pt).
#[must_use]
pub fn border_width(b: Option<&BorderSpec>) -> f64 {
    let Some(b) = border_on(b) else { return 0.0 };
    // the thickness goes to WHOLE twips, truncated: w:sz 1 → 2 tw, 3 → 7 tw (oracle bdrthin)
    let tw = jm::floor(jm::max(1.0, sz_or(b, 4.0)) * 2.5 + 1e-9);
    match &*b.val {
        "double" => tw * 3.0,
        // the thin lines and the small gaps are 15 tw each, the thick line of the large gaps 30 (corpus tblbdrs/gaps-*)
        "thinThickSmallGap" | "thickThinSmallGap" => tw + 30.0,
        // the other composites: the sum of the bands Word draws (table-lab border probe)
        "triple" => tw * 5.0,
        "thinThickThinSmallGap" => tw + 60.0,
        "thinThickMediumGap" | "thickThinMediumGap" => tw * 2.0,
        "thinThickThinMediumGap" => tw * 3.0,
        "thinThickLargeGap" | "thickThinLargeGap" => tw + 45.0,
        "thinThickThinLargeGap" => tw * 2.0 + 60.0,
        // (a wave has a fixed height, higher at 1.5 pt, the thicker of the two Word offers)
        "wave" => {
            if (9.0..=18.0).contains(&sz_or(b, 4.0)) {
                75.0
            } else {
                60.0
            }
        }
        "doubleWave" => 105.0,
        "threeDEmboss" | "threeDEngrave" => tw + 2.0 * jm::min(30.0, jm::max(15.0, jm::floor(tw / 2.0))),
        _ => tw,
    }
}

/// How far the box of a paragraph goes past its text on each side (twips), without the space and the width of its border.
const SIDE_BORDER_GAP: f64 = 29.0;

/// How far a side border of a paragraph goes past the text (twips).
pub(crate) fn side_border_extent(b: Option<&BorderSpec>) -> f64 {
    let Some(on) = border_on(b) else { return 0.0 };
    SIDE_BORDER_GAP + on.space.and_then(crate::model::JsNumber::as_f64).unwrap_or(0.0) * 20.0 + border_width(b)
}

/// A band of a composite border (`Band`, paint.ts:310): thickness (twips) and colour (`None` = gap).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Band {
    pub t: f64,
    pub c: Option<BandInk>,
}

/// `'ink' | 'light' | 'mid'`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum BandInk {
    Ink,
    Light,
    Mid,
}

/// `borderBands(val, w)` (paint.ts:319): the bands of a border, OUTSIDE in, as Word draws them.
#[must_use]
pub fn border_bands(val: &str, w: f64) -> Vec<Band> {
    let q = |x: f64| jm::max(2.4, jm::floor(x / 2.4 + 1e-9) * 2.4);
    let thin = 14.4;
    let half = q(w / 2.0);
    let thick = 28.8;
    let gap = |t: f64| Band { t, c: None };
    let ink = |t: f64| Band { t, c: Some(BandInk::Ink) };
    match val {
        "double" => vec![ink(w), gap(w), ink(w)],
        "triple" => vec![ink(w), gap(w), ink(w), gap(w), ink(w)],
        "thinThickSmallGap" => vec![ink(w), gap(thin), ink(thin)],
        "thickThinSmallGap" => vec![ink(thin), gap(thin), ink(w)],
        "thinThickThinSmallGap" => vec![ink(thin), gap(thin), ink(w), gap(thin), ink(thin)],
        "thinThickMediumGap" => vec![ink(w), gap(half), ink(half)],
        "thickThinMediumGap" => vec![ink(half), gap(half), ink(w)],
        "thinThickThinMediumGap" => vec![ink(half), gap(half), ink(w), gap(half), ink(half)],
        "thinThickLargeGap" => vec![ink(thick), gap(w), ink(thin)],
        "thickThinLargeGap" => vec![ink(thin), gap(w), ink(thick)],
        "thinThickThinLargeGap" => vec![ink(thin), gap(w), ink(thick), gap(w), ink(thin)],
        "threeDEmboss" => {
            let t = jm::min(thick, jm::max(thin, half));
            vec![Band { t, c: Some(BandInk::Light) }, Band { t: w, c: Some(BandInk::Mid) }, Band { t, c: Some(BandInk::Ink) }]
        }
        "threeDEngrave" => {
            let t = jm::min(thick, jm::max(thin, half));
            vec![Band { t, c: Some(BandInk::Ink) }, Band { t: w, c: Some(BandInk::Mid) }, Band { t, c: Some(BandInk::Light) }]
        }
        _ => vec![ink(w)],
    }
}

/// A line of a composite border across its thickness (twips from the outer face of the first one).
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct InkBand {
    pub off: f64,
    pub t: f64,
    pub ink: BandInk,
}

/// The lines of a border, from the left or from the top, and their thickness together; a dashed or a wavy one is one line.
pub(crate) fn ink_bands(b: &BorderSpec) -> (Vec<InkBand>, f64) {
    let w = border_paint_width(b);
    if border_dash(&b.val).is_some() || matches!(&*b.val, "wave" | "doubleWave") {
        return (vec![InkBand { off: 0.0, t: w, ink: BandInk::Ink }], w);
    }
    let mut off = 0.0;
    let mut out = Vec::new();
    for x in border_bands(&b.val, w) {
        if let Some(ink) = x.c {
            out.push(InkBand { off, t: x.t, ink });
        }
        off += x.t;
    }
    (out, off)
}

/// Paints one line of a composite border over `[x0, y0, x1, y1]`.
pub(crate) fn paint_ink(cx: &mut Cx<'_, '_>, out: &mut PassItems, b: &BorderSpec, ink: BandInk, [x0, y0, x1, y1]: [f64; 4]) -> LResult<()> {
    if x1 <= x0 || y1 <= y0 {
        return Ok(());
    }
    let color: Vec<u16> = border_color(cx, b)?.map_or_else(|| "000000".encode_utf16().collect(), Into::into);
    let fill = match ink {
        BandInk::Ink => PaintEnv::intern(cx, &color)?,
        BandInk::Light => PaintEnv::intern(cx, &to_white(&color, 192.0 / 255.0))?,
        BandInk::Mid => PaintEnv::intern(cx, &to_white(&color, 96.0 / 255.0))?,
    };
    rect(out, x0, y0, x1 - x0, y1 - y0, fill);
    Ok(())
}

/// `toWhite(hex, f)` (paint.ts:342): mixes with white (3D relief: black → C0C0C0 / 606060).
#[must_use]
pub fn to_white(hex: &[u16], f: f64) -> Vec<u16> {
    let n = uo_jsnum::parse::parse_int_utf16(hex, 16);
    let n = uo_jsnum::conv::to_int32(n);
    let mut out = String::with_capacity(6);
    for v in [(n >> 16) & 255, (n >> 8) & 255, n & 255] {
        let v = f64::from(v);
        let r = jm::round(v + (255.0 - v) * f);
        let s = uo_jsnum::format::to_radix_string(r, 16).unwrap_or_default();
        if s.len() < 2 {
            out.push('0');
        }
        out.push_str(&s);
    }
    out.to_uppercase().encode_utf16().collect()
}

/// `BORDER_DASH[val]` (paint.ts:348): the dash pattern of a border (multiples of w).
fn border_dash(val: &str) -> Option<LineDash> {
    Some(match val {
        "dotted" => LineDash::BdrDot,
        "dashed" => LineDash::BdrDash,
        "dotDash" | "dashDotStroked" => LineDash::BdrDashDot,
        "dotDotDash" => LineDash::BdrDashDotDot,
        "dashSmallGap" => LineDash::BdrDashSmall,
        _ => return None,
    })
}

/// `borderPaintWidth(b)` (paint.ts:357): the thickness (twips) Word WRITES a border with in the
/// PDF (oracle bdrw): `w:sz` (1/8 pt) truncated to 1/600".
#[must_use]
pub fn border_paint_width(b: &BorderSpec) -> f64 {
    jm::max(1.0, jm::floor((jm::max(2.0, sz_or(b, 4.0)) * 25.0) / 24.0 + 1e-9)) * 2.4
}

/// The outside side of a border (`outer`, paint.ts:371).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outer {
    Top,
    Bottom,
    Left,
    Right,
}

/// `resolveColor({ val: b.color, themeColor, themeTint, themeShade }, ctx.fmt.theme)` (resolve.ts,
/// F2's `uo_docx::word`).
fn border_color(cx: &mut Cx<'_, '_>, b: &BorderSpec) -> LResult<Option<Box<[u16]>>> {
    let spec = ColorRef {
        val: b.color.as_deref(),
        theme_color: b.theme_color.as_deref(),
        theme_tint: b.theme_tint.as_deref(),
        theme_shade: b.theme_shade.as_deref(),
    };
    Ok(resolve_color_with(Some(spec), cx.ldoc.theme, cx.opts.tint_rule()).map(|c| c.encode_utf16().collect()))
}

/// `shadingFill(p.ppr.shd, ctx.fmt.theme)` (resolve.ts, F2's `uo_docx::word`).
fn shading_fill_of(cx: &mut Cx<'_, '_>, p: &PreparedPara) -> LResult<Option<Box<[u16]>>> {
    Ok(shading_fill_with(p.ppr.shd.as_deref(), cx.ldoc.theme, cx.opts.tint_rule()).map(|c| c.encode_utf16().collect()))
}

/// `paintBorder(ctx, out, b, x1, y1, x2, y2, outer?)` (paint.ts:368): a horizontal/vertical border
/// centred on the segment. Solid ones as filled RECTANGLES of the quantized thickness, as in
/// Word's PDF; dotted/dashed as strokes.
#[expect(clippy::too_many_arguments, reason = "the TS signature")]
pub fn paint_border(
    cx: &mut Cx<'_, '_>,
    out: &mut PassItems,
    b: Option<&BorderSpec>,
    x1: f64,
    y1: f64,
    x2: f64,
    y2: f64,
    outer: Option<Outer>,
) -> LResult<()> {
    let Some(b) = border_on(b) else { return Ok(()) };
    let color: Vec<u16> = match border_color(cx, b)? {
        Some(c) => c.into(),
        None => "000000".encode_utf16().collect(),
    };
    paint_border_in(cx, out, b, &color, [x1, y1, x2, y2], outer)
}

/// A diagonal border of a cell (`w:tl2br`, `w:tr2bl`). A double one is a line as thick as its lines and the gap between
/// them, with one as thick as `w:sz` on it: white, or of the colour of the border when it names one (Word's PDF, corpus
/// `rc-table/tb-diagonal`, `tblbdrs/diagonal`).
pub(crate) fn paint_diagonal(cx: &mut Cx<'_, '_>, out: &mut PassItems, b: &BorderSpec, [x1, y1, x2, y2]: [f64; 4]) -> LResult<()> {
    let Some(b) = border_on(Some(b)) else { return Ok(()) };
    let color: Vec<u16> = border_color(cx, b)?.map_or_else(|| "000000".encode_utf16().collect(), Into::into);
    let c = PaintEnv::intern(cx, &color)?;
    let w = border_paint_width(b) / 20.0;
    let mut top = c;
    if &*b.val == "double" {
        line_item(out, [x1, y1, x2, y2], c, 3.0 * w, None);
        if border_color(cx, b)?.is_none() {
            top = PaintEnv::intern(cx, &"FFFFFF".encode_utf16().collect::<Vec<u16>>())?;
        }
    }
    line_item(out, [x1, y1, x2, y2], top, w, border_dash(&b.val));
    Ok(())
}

/// The body of `paintBorder` after the colour is resolved.
pub fn paint_border_in<E: PaintEnv + ?Sized>(
    env: &mut E,
    out: &mut PassItems,
    b: &BorderSpec,
    color: &[u16],
    seg: [f64; 4],
    outer: Option<Outer>,
) -> LResult<()> {
    let [x1, y1, x2, y2] = seg;
    let w = border_paint_width(b);
    let c = env.intern(color)?;
    if let Some(dash) = border_dash(&b.val) {
        line_item(out, [x1, y1, x2, y2], c, w / 20.0, Some(dash));
        return Ok(());
    }
    // diagonal (tl2br/tr2bl of a cell): a stroke
    if x1 != x2 && y1 != y2 {
        line_item(out, [x1, y1, x2, y2], c, w / 20.0, None);
        return Ok(());
    }
    let horizontal = jm::abs(y2 - y1) < jm::abs(x2 - x1);
    if &*b.val == "wave" || &*b.val == "doubleWave" {
        return paint_wave(env, out, &*b.val == "doubleWave", c, w, horizontal, seg);
    }
    let bands = border_bands(&b.val, w);
    let total = bands.iter().fold(0.0, |s, x| s + x.t);
    // outside in: from the top (or the left) when the outside is top/left
    let flip = matches!(outer, Some(Outer::Bottom | Outer::Right));
    let mut pos = -total / 2.0;
    let order: Vec<Band> = if flip { bands.iter().rev().copied().collect() } else { bands };
    for band in order {
        if let Some(ink) = band.c {
            let fill = match ink {
                BandInk::Light => env.intern(&to_white(color, 192.0 / 255.0))?,
                BandInk::Mid => env.intern(&to_white(color, 96.0 / 255.0))?,
                BandInk::Ink => c,
            };
            if horizontal {
                rect(out, jm::min(x1, x2), y1 + pos, jm::abs(x2 - x1), band.t, fill);
            } else {
                rect(out, x1 + pos, jm::min(y1, y2), band.t, jm::abs(y2 - y1), fill);
            }
        }
        pos += band.t;
    }
    Ok(())
}

/// `paintWave(out, double, color, w, horizontal, x1, y1, x2, y2)` (paint.ts:403): a wavy border
/// (Word uses bitmap tiles): a zigzag 3 pt high with a 6 pt period, scaled with the thickness;
/// the double one draws two waves.
fn paint_wave<E: PaintEnv + ?Sized>(
    env: &mut E,
    out: &mut PassItems,
    double: bool,
    color: Sym,
    w: f64,
    horizontal: bool,
    seg: [f64; 4],
) -> LResult<()> {
    let [x1, y1, x2, y2] = seg;
    let h = jm::max(60.0, w * 3.0);
    let period = h * 2.0;
    let lw = jm::max(0.5, w / 20.0 / 1.5);
    let len = if horizontal { jm::abs(x2 - x1) } else { jm::abs(y2 - y1) };
    let waves: &[f64] = if double { &[-h / 4.0, h / 4.0] } else { &[0.0] };
    for &off in waves {
        let mut cmds: Vec<PathCmd> = Vec::new();
        let mut s = 0.0;
        while s <= len + 0.01 {
            env.charge(1)?;
            let r = jm::rem(jm::round(s / (period / 2.0)), 2.0);
            let d = (if uo_jsnum::conv::truthy(r) { 1.0 } else { -1.0 }) * (h / if double { 4.0 } else { 2.0 });
            let a = jm::min(s, len);
            let first = cmds.is_empty();
            let (x, y) = if horizontal { (jm::min(x1, x2) + a, y1 + off + d) } else { (x1 + off + d, jm::min(y1, y2) + a) };
            cmds.push(if first { PathCmd::M { x, y } } else { PathCmd::L { x, y } });
            s += period / 2.0;
        }
        push_path(out, &cmds, None, Some(Stroke { color, width_pt: lw, dash: None }), false)?;
    }
    Ok(())
}

/// The space between two shaded paragraphs, over which the shading of the one above goes on.
#[derive(Clone, Copy, Debug)]
pub struct ShadedGap {
    pub fill: Sym,
    pub top: f64,
    pub bottom: f64,
}

/// How the box of a paragraph joins those above and below it.
#[derive(Clone, Copy, Debug)]
pub struct BoxEnds {
    /// the top and the bottom border are drawn; without the top one, the paragraph is in the group of the one above
    pub top: bool,
    pub bottom: bool,
    /// where the room of the border between it and the one above starts: after the space of the one above, before its own
    pub between: f64,
    pub gap: Option<ShadedGap>,
}

/// `paintParaBox(ctx, out, p, pBdr, left, right, top, bottom, drawTop, drawBottom, between)`
/// (paint.ts:430): the border/shading box of a block of paragraphs with equal borders, as Word
/// writes it (oracle pbdr). `page`: what is painted already, with the box of the paragraph above.
#[expect(clippy::too_many_arguments, reason = "the TS signature")]
pub fn paint_para_box(
    cx: &mut Cx<'_, '_>,
    out: &mut PassItems,
    p: &PreparedPara,
    p_bdr: Option<&PBdr>,
    left: f64,
    right: f64,
    top: f64,
    bottom: f64,
    ends: BoxEnds,
    page: &mut PassItems,
) -> LResult<()> {
    let fill = shading_fill_of(cx, p)?;
    const EXT: f64 = SIDE_BORDER_GAP;
    let ts = cx.opts.ts_table_borders;
    let bl = p_bdr.and_then(|b| b.left.as_deref());
    let br = p_bdr.and_then(|b| b.right.as_deref());
    let space = |b: &BorderSpec| b.space.and_then(crate::model::JsNumber::as_f64).unwrap_or(0.0) * 20.0;
    let pad_l = border_on(bl).map_or(0.0, space);
    let pad_r = border_on(br).map_or(0.0, space);
    let in_l = left - EXT - pad_l;
    let in_r = right + EXT + pad_r;
    // shadow (w:shadow): the reserved top/bottom band is twice the thickness; the top border sits
    // in its LOWER half and the shadow is a copy of the right and bottom borders moved by the
    // thickness right and down (Word's PDF)
    let top_b = p_bdr.and_then(|b| b.top.as_deref()).filter(|_| ends.top || ts);
    let bot_b = p_bdr.and_then(|b| b.bottom.as_deref()).filter(|_| ends.bottom || ts);
    let sh_t = if ends.top && top_b.is_some_and(|b| b.shadow == Some(true)) { border_width(top_b) } else { 0.0 };
    let sh_b = if ends.bottom && bot_b.is_some_and(|b| b.shadow == Some(true)) { border_width(bot_b) } else { 0.0 };
    let sh_r = if br.is_some_and(|b| b.shadow == Some(true)) { border_width(br) } else { 0.0 };
    // (Word: the shading is between the borders)
    let f_top = if !ts || uo_jsnum::conv::truthy(sh_t) { top + sh_t + border_width(top_b) } else { top };
    let f_bot = if !ts || uo_jsnum::conv::truthy(sh_b) { bottom - sh_b - border_width(bot_b) } else { bottom };
    let between = p_bdr.and_then(|pb| border_on(pb.between.as_deref())).filter(|_| !ends.top);
    let between_y = between.map_or(0.0, |bt| (if ts { top } else { ends.between }) + space(bt));
    let mut f_top = f_top;
    if let Some(g) = ends.gap {
        let to = if between.is_some() { between_y } else { g.bottom };
        // the box of the paragraph above goes on; without it (it is far above), the space is painted alone
        let above = page.list.items.iter_mut().rev().take(4096).find_map(|it| match it {
            Item::Rect { x, y, h, fill, .. } if *fill == g.fill && (*x - in_l).abs() < 0.01 && (*y + *h - g.top).abs() < 0.01 => {
                Some((y, h))
            }
            _ => None,
        });
        match above {
            Some((y, h)) => *h = to - *y,
            None => rect(out, in_l, g.top, in_r - in_l, to - g.top, g.fill),
        }
        f_top = to + border_width(between);
    }
    if let Some(fill) = fill.filter(|f| !f.is_empty()) {
        let c = PaintEnv::intern(cx, &fill)?;
        rect(out, in_l, f_top, in_r - in_l, f_bot - f_top, c);
    }
    let Some(pb) = p_bdr else { return Ok(()) };
    let out_l = in_l - border_width(bl);
    let out_r = in_r + border_width(br);
    if let Some(bt) = between {
        let yb = between_y + border_width(Some(bt)) / 2.0;
        let (x0, x1) = if ts { (out_l, out_r) } else { (in_l, in_r) };
        paint_border(cx, out, Some(bt), x0, yb, x1, yb, None)?;
    }
    if !ts && !uo_jsnum::conv::truthy(sh_t) && !uo_jsnum::conv::truthy(sh_b) && !uo_jsnum::conv::truthy(sh_r) {
        return frame_at(cx, out, [top_b, bl, bot_b, br], [out_l, top, out_r, bottom], [1.0; 4]);
    }
    if ends.top {
        let y = top + sh_t + border_width(top_b) / 2.0;
        paint_border(cx, out, top_b, out_l, y, out_r, y, None)?;
    }
    if ends.bottom {
        let y = bottom - sh_b - border_width(bot_b) / 2.0;
        paint_border(cx, out, pb.bottom.as_deref(), out_l, y, out_r, y, None)?;
        if uo_jsnum::conv::truthy(sh_b) {
            // (it starts and ends further right by the borders at the sides)
            let by = |side: Option<&BorderSpec>| if ts || border_on(side).is_some() { sh_b } else { 0.0 };
            paint_border(cx, out, bot_b, out_l + by(bl), bottom - sh_b / 2.0, out_r + by(br), bottom - sh_b / 2.0, None)?;
        }
    }
    paint_border(cx, out, bl, in_l - border_width(bl) / 2.0, top + sh_t, in_l - border_width(bl) / 2.0, bottom - sh_b, None)?;
    if uo_jsnum::conv::truthy(sh_r) {
        paint_border(
            cx,
            out,
            br,
            in_r + border_width(br) + sh_r / 2.0,
            top + sh_t + if ts || top_b.is_some() { sh_r } else { 0.0 },
            in_r + border_width(br) + sh_r / 2.0,
            bottom,
            None,
        )?;
    }
    paint_border(cx, out, br, in_r + border_width(br) / 2.0, top + sh_t, in_r + border_width(br) / 2.0, bottom - sh_b, None)?;
    Ok(())
}

/// The borders `[top, left, bottom, right]` around the box `outer` (their outer faces). The lines of composite borders are
/// mitred: line `i` from the outside of one side meets line `i` of the next; where the two are not alike, the horizontal
/// border has the corner.
pub(crate) fn frame(cx: &mut Cx<'_, '_>, out: &mut PassItems, sides: [Option<&BorderSpec>; 4], outer: [f64; 4]) -> LResult<()> {
    frame_at(cx, out, sides, outer, [0.5; 4])
}

/// [`frame`]: `inward` = where a border is in the room it takes, which is up to 0.3 pt wider than what is painted: 0.5 in its
/// middle, 1 at its inner side (the borders of a paragraph; corpus bdrw); of each side.
fn frame_at(cx: &mut Cx<'_, '_>, out: &mut PassItems, sides: [Option<&BorderSpec>; 4], outer: [f64; 4], inward: [f64; 4]) -> LResult<()> {
    let sides = sides.map(border_on);
    let bands = sides.map(|b| b.map(ink_bands));
    let widths = sides.map(border_width);
    // the far face of a side from the outside of the box, and its line `i` from the outside
    let line = |side: usize, i: usize| -> Option<(f64, f64)> {
        let (b, total) = bands.get(side)?.as_ref()?;
        let near = side < 2;
        let k = if near { i } else { b.len().checked_sub(1 + i)? };
        let x = b.get(k)?;
        let slack = (widths.get(side).copied()? - total) * inward.get(side).copied()?;
        Some(if near { (slack + x.off, slack + x.off + x.t) } else { (slack + total - x.off - x.t, slack + total - x.off) })
    };
    let alike = |a: usize, b: usize| match (bands.get(a).and_then(Option::as_ref), bands.get(b).and_then(Option::as_ref)) {
        // (their lines are in the same order, from the top and from the left)
        (Some((x, _)), Some((y, _))) => x.len() > 1 && x.len() == y.len() && x.iter().zip(y).all(|(p, q)| (p.t - q.t).abs() < 0.01),
        _ => false,
    };
    let [x0, y0, x1, y1] = outer;
    for (side, b) in [0, 2, 1, 3].into_iter().filter_map(|k| Some((k, sides.get(k)?))) {
        let (Some(b), Some((lines, _))) = (b, bands.get(side).and_then(Option::as_ref)) else { continue };
        let level = side == 0 || side == 2;
        let (before, after) = if level { (1, 3) } else { (0, 2) };
        // the middle of a single line, from the outer face
        let mid = line(side, 0).map_or(0.0, |(a, z)| (a + z) / 2.0);
        // where the side begins and ends, from the outer face of the neighbour
        let end = |other: usize, i: usize| {
            if alike(side, other) {
                line(other, i).map_or(0.0, |l| l.0)
            } else if level || (lines.len() < 2 && bands.get(other).and_then(Option::as_ref).is_none_or(|o| o.0.len() < 2)) {
                0.0
            } else {
                widths.get(other).copied().unwrap_or(0.0)
            }
        };
        if lines.len() < 2 {
            let (a, z) = (end(before, 0), end(after, 0));
            match side {
                0 => paint_border(cx, out, Some(b), x0 + a, y0 + mid, x1 - z, y0 + mid, None)?,
                1 => paint_border(cx, out, Some(b), x0 + mid, y0 + a, x0 + mid, y1 - z, None)?,
                2 => paint_border(cx, out, Some(b), x0 + a, y1 - mid, x1 - z, y1 - mid, None)?,
                _ => paint_border(cx, out, Some(b), x1 - mid, y0 + a, x1 - mid, y1 - z, None)?,
            }
            continue;
        }
        for i in 0..lines.len() {
            let Some((near, far)) = line(side, i) else { continue };
            let ink = lines.get(if side < 2 { i } else { lines.len() - 1 - i }).map_or(BandInk::Ink, |l| l.ink);
            let (mut a, mut z) = (end(before, i), end(after, i));
            // (an inner line of a box lower than its borders: the corners of the two level lines, which have crossed)
            let (thick, long) = (far - near, y1 - y0 - a - z);
            if !level && long < thick {
                (a, z) = (a + long - thick, z + long - thick);
            }
            let at = match side {
                0 => [x0 + a, y0 + near, x1 - z, y0 + far],
                1 => [x0 + near, y0 + a, x0 + far, y1 - z],
                2 => [x0 + a, y1 - far, x1 - z, y1 - near],
                _ => [x1 - far, y0 + a, x1 - near, y1 - z],
            };
            paint_ink(cx, out, b, ink, at)?;
        }
    }
    Ok(())
}

/// The page geometry `pageBorderItems` reads (`g`, paint.ts:481).
#[derive(Clone, Copy, Debug, Default)]
pub struct PageBorderGeom {
    pub page_w: f64,
    pub page_h: f64,
    pub mar_l: f64,
    pub mar_r: f64,
    pub mar_t: f64,
    pub mar_b: f64,
    pub hdr: f64,
    pub ftr: f64,
}

/// `pageBorderItems(ctx, pb, g, surround)` (paint.ts:478): page borders (`w:pgBorders`) as Word
/// writes them in the PDF (oracle pgbdr).
pub fn page_border_items(
    cx: &mut Cx<'_, '_>,
    pb: &PageBorders,
    g: &PageBorderGeom,
    surround_header: bool,
    surround_footer: bool,
) -> LResult<PassItems> {
    let mut colors: [Option<Vec<u16>>; 4] = [None, None, None, None];
    for (k, b) in [pb.top.as_ref(), pb.bottom.as_ref(), pb.left.as_ref(), pb.right.as_ref()].into_iter().enumerate() {
        if let (Some(b), Some(slot)) = (border_on(b), colors.get_mut(k)) {
            *slot = Some(match border_color(cx, b)? {
                Some(c) => c.into(),
                None => "000000".encode_utf16().collect(),
            });
        }
    }
    page_border_items_in(cx, pb, g, surround_header, surround_footer, &colors)
}

/// The body of `pageBorderItems` with the colours of top, bottom, left, right resolved (the TS
/// resolves each when it draws that side; resolution has no side effect).
pub fn page_border_items_in<E: PaintEnv + ?Sized>(
    env: &mut E,
    pb: &PageBorders,
    g: &PageBorderGeom,
    surround_header: bool,
    surround_footer: bool,
    colors: &[Option<Vec<u16>>; 4],
) -> LResult<PassItems> {
    let lw = |b: Option<&BorderSpec>| border_on(b).map_or(0.0, |b| jm::max(0.25, sz_or(b, 4.0) / 8.0) * 20.0);
    let thick = |b: Option<&BorderSpec>| if border_on(b).is_some_and(|b| &*b.val == "double") { 3.0 * lw(b) } else { lw(b) };
    let sp = |b: Option<&BorderSpec>| b.and_then(|b| b.space).and_then(crate::model::JsNumber::as_f64).unwrap_or(0.0) * 20.0;
    let (t, bo, l, r) = (pb.top.as_ref(), pb.bottom.as_ref(), pb.left.as_ref(), pb.right.as_ref());
    let page = pb.offset_from.as_deref() == Some("page");
    // the outer faces of the box
    let top = if page { sp(t) } else { (if surround_header { g.hdr } else { g.mar_t }) - sp(t) - thick(t) };
    let bottom = if page { g.page_h - sp(bo) } else { g.page_h - (if surround_footer { g.ftr } else { g.mar_b }) + sp(bo) + thick(bo) };
    let left = if page { sp(l) } else { g.mar_l - sp(l) - thick(l) };
    let right = if page { g.page_w - sp(r) } else { g.page_w - g.mar_r + sp(r) + thick(r) };
    let mut out = PassItems::new();
    // the bands (from the outer face, inwards) of a border
    let bands = |b: &BorderSpec| -> Vec<(f64, f64)> {
        let w = lw(Some(b));
        if &*b.val == "double" { vec![(0.0, w), (2.0 * w, 3.0 * w)] } else { vec![(0.0, w)] }
    };
    let color = |env: &mut E, k: usize| -> LResult<Sym> {
        let c = colors.get(k).and_then(Option::as_deref).ok_or(LayoutError::Internal("paint: page border colour"))?;
        env.intern(c)
    };
    if let Some(b) = border_on(t) {
        for (a, z) in bands(b) {
            let c = color(env, 0)?;
            rect(&mut out, left, top + a, right - left, z - a, c);
        }
    }
    if let Some(b) = border_on(bo) {
        for (a, z) in bands(b) {
            let c = color(env, 1)?;
            rect(&mut out, left, bottom - z, right - left, z - a, c);
        }
    }
    if let Some(b) = border_on(l) {
        for (a, z) in bands(b) {
            let c = color(env, 2)?;
            rect(&mut out, left + a, top, z - a, bottom - top, c);
        }
    }
    if let Some(b) = border_on(r) {
        for (a, z) in bands(b) {
            let c = color(env, 3)?;
            rect(&mut out, right - z, top, z - a, bottom - top, c);
        }
    }
    Ok(out)
}

// ── inline objects ──────────────────────────────────────────────────────────────────────────

/// `paintInlineObject(ctx, out, g, x0, baseY0)` (paint.ts:196): an inline image (EMF/WMF through
/// the metafile players inside a clip with `src`, else an image item with its `pictureLook`) or an
/// inline shape, inside its effects margin (oracle effext).
///
/// The three ends need what the engine holds (F5-9): the `ImageId` of a model drawing (RQ3), the
/// pass's face lookup and resource writer for the metafile players and `pictureLook`, and the
/// shape item — `engine::objects` (F7b). A picture bullet (`g.pic_bullet`, no model run) paints
/// its numbering picture as a new image object (F4 hand-on).
pub fn paint_inline_object(cx: &mut Cx<'_, '_>, p: &PreparedPara, g: &Glyph, x0: f64, base_y0: f64, out: &mut PassItems) -> LResult<()> {
    let shift = p.styles.get(g.style.0 as usize).ok_or(LayoutError::Internal("paint: inline object style"))?.shift;
    if let Some(pb) = g.pic_bullet.as_deref()
        && g.obj.is_none()
    {
        let key = uo_jsnum::format::to_js_string(pb.id);
        let Some(img) = cx.ldoc.view.formatting().numbering.pic_bullets.get(&key).and_then(|b| b.image.as_ref()) else {
            return Err(LayoutError::Internal("paint: picture bullet image"));
        };
        let (w, h) = (pb.width_twips, pb.height_twips);
        let r = crate::metafile::MetafileFrame { x: x0, y: base_y0 - shift - h, w, h };
        let data = cx.ldoc.view.media(img.data.0).unwrap_or(&[]);
        let id = crate::engine::objects::pic_bullet_id(cx, img, w, h)?;
        if !crate::engine::objects::push_metafile(cx, data, id, r, out)? {
            crate::engine::objects::push_image_item(cx, None, id, r, out)?;
        }
        return Ok(());
    }
    // `g.obj!`
    let run = g.obj.and_then(|k| model_run(cx.ldoc, k)).ok_or(LayoutError::Internal("paint: g.obj"))?;
    let image = run.ext().and_then(|e| e.image.as_deref());
    let shape = run.ext().and_then(|e| e.shape.as_deref());
    // the effects margin: the picture sits inside it (oracle effext);
    // `obj.image?.inlineEffect ?? obj.shape?.inlineEffect`, then `ie?.l ?? 0`
    let ie = image.and_then(|i| i.inline_effect.as_ref()).or_else(|| shape.and_then(|s| s.inline_effect.as_ref()));
    let nullish0 = |v: crate::model::JsNumber| v.as_f64().unwrap_or(0.0);
    let x = x0 + ie.map_or(0.0, |e| nullish0(e.l));
    let base_y = base_y0 - ie.map_or(0.0, |e| nullish0(e.b));
    if let Some(im) = image {
        let data = cx.ldoc.view.media(im.data.0).unwrap_or(&[]);
        let (w, h) = (im.width_twips.to_number(), im.height_twips.to_number());
        let r = crate::metafile::MetafileFrame { x, y: base_y - shift - h, w, h };
        // EMF (`isEmf`) before WMF (`isWmf`, the Equation Editor 3.0 previews…): Word draws and
        // writes the text
        let id = crate::engine::objects::picture_id(cx, im, false)?;
        if !crate::engine::objects::push_metafile(cx, data, id, r, out)? {
            crate::engine::objects::push_image_item(cx, Some(im), id, r, out)?;
        }
        return Ok(());
    }
    if let Some(s) = shape {
        let (w, h) = (s.width_twips.to_number(), s.height_twips.to_number());
        return crate::engine::objects::push_shape_item(cx, &s.style, [x, base_y - shift - h, w, h], None, out);
    }
    Ok(())
}

// ── the engine's context as the paint environment ───────────────────────────────────────────

/// The model run of a run key (a slice `{ ...r, text }` keeps every other field of its base run;
/// the depth bound keeps a malformed chain of keys from recursing).
pub(crate) fn model_run<'l>(ldoc: &'l LDoc<'_>, key: RunKey) -> Option<&'l Run> {
    let mut k = key;
    for _ in 0..64 {
        match ldoc.run(k)? {
            RunSrc::Model { run, .. } => return Some(run),
            RunSrc::Synth(run) => return Some(run),
            RunSrc::Slice { base, .. } => k = *base,
        }
    }
    None
}

/// `faceMetrics(face.font)` of a layout face (computed once per face by F1's table).
pub(crate) fn face_metrics_of(cx: &Cx<'_, '_>, face: FaceId) -> LResult<FaceMetrics> {
    cx.fonts.metrics(face).ok_or(LayoutError::Internal("paint: face not in the layout"))
}

pub(crate) fn font_of<'c>(cx: &'c Cx<'_, '_>, face: FaceId) -> LResult<&'c uo_fonts::Face> {
    cx.fonts.face(face).ok_or(LayoutError::Internal("paint: face not in the layout"))
}

/// `font.vdmx(em)`: a `Map` keyed by the pixel size, so a size that is not a 16-bit integer
/// finds nothing (`-0` finds 0).
fn vdmx_at(f: &uo_fonts::Face, em: f64) -> Option<uo_fonts::vdmx::VdmxEntry> {
    if !(0.0..=65535.0).contains(&em) || !uo_jsnum::conv::is_integer(em) {
        return None;
    }
    f.vdmx(uo_jsnum::conv::to_uint16(em))
}

impl PaintEnv for Cx<'_, '_> {
    fn face_metrics(&mut self, face: FaceId) -> LResult<FaceMetrics> {
        face_metrics_of(self, face)
    }

    fn ul_font(&mut self, face: FaceId, em: f64) -> LResult<UlFont> {
        let f = font_of(self, face)?;
        let fm = f.metrics();
        Ok(UlFont {
            units_per_em: f64::from(fm.units_per_em),
            us_win_descent: f64::from(fm.us_win_descent),
            descender: f64::from(fm.descender),
            vdmx_y_min: vdmx_at(f, em).map(|v| f64::from(v.y_min)),
        })
    }

    fn advance_units(&mut self, face: FaceId, cp: u32) -> LResult<(f64, f64)> {
        let f = font_of(self, face)?;
        Ok((f64::from(f.advance_width(f.glyph_id(cp))), f64::from(f.metrics().units_per_em)))
    }

    fn colr(&mut self, face: FaceId, cp: u32) -> LResult<bool> {
        let f = font_of(self, face)?;
        Ok(f.has_color_glyphs() && f.color_layers(f.glyph_id(cp)).is_some())
    }

    fn face_key(&mut self, face: FaceId) -> LResult<Sym> {
        self.res.face(face).map(|f| f.key).ok_or(LayoutError::Internal("paint: face not in the resources"))
    }

    fn face_synth(&mut self, face: FaceId) -> LResult<(bool, bool)> {
        self.res.face(face).map(|f| (f.synth_bold, f.synth_italic)).ok_or(LayoutError::Internal("paint: face not in the resources"))
    }

    fn fx_draws(&self, fx: TextFxId) -> bool {
        self.res.text_fx(fx).is_some_and(|f| f.outline.is_some() || f.glow.is_some() || f.shadow.is_some() || f.reflection.is_some())
    }

    fn intern(&mut self, s: &[u16]) -> LResult<Sym> {
        self.res.symbols.intern(s).ok_or(LayoutError::Limit(LimitKind::Capacity))
    }

    fn sym_text(&self, s: Sym) -> Vec<u16> {
        self.res.sym(s).to_vec()
    }

    fn settings(&self) -> BreakSettings {
        LineEnv::settings(self)
    }

    fn word97_line_breaks(&self) -> bool {
        self.ldoc.view.formatting().settings.compat.get("useWord97LineBreakRules").copied().unwrap_or(false)
    }

    fn east_asia_font(&mut self, rpr: &RPr) -> LResult<bool> {
        // `!!fontOfSlot(rpr.rFonts, 'eastAsia', theme)`: an empty name is falsy
        let theme = self.ldoc.theme; // wave 7 (B, gate-O3)
        Ok(font_of_slot(rpr.r_fonts.as_deref(), FontSlot::EastAsia, theme).is_some_and(|s| !s.is_empty()))
    }

    fn next_line_seq(&mut self) -> LResult<LineSeq> {
        *self.line_seq = self.line_seq.checked_add(1).ok_or(LayoutError::Limit(LimitKind::Capacity))?;
        Ok(LineSeq(*self.line_seq))
    }

    fn inline_object(&mut self, p: &PreparedPara, g: &Glyph, x0: f64, base_y0: f64, out: &mut PassItems) -> LResult<()> {
        paint_inline_object(self, p, g, x0, base_y0, out)
    }

    fn hr_shape(&mut self, _p: &PreparedPara, g: &Glyph) -> LResult<Option<HrShape>> {
        let Some(sh) = g.obj.and_then(|k| model_run(self.ldoc, k)).and_then(Run::ext).and_then(|e| e.shape.as_deref()) else {
            return Ok(None);
        };
        let fill: Box<[u16]> = match &sh.style.fill {
            Some(c) => c.0.to_ts_string().encode_utf16().collect(),
            None => "A0A0A0".encode_utf16().collect(),
        };
        let office = !self.opts.ts_drawings;
        Ok(Some(HrShape {
            hr_pct: sh.hr_pct.and_then(crate::model::JsNumber::as_f64),
            // without `o:hrpct` the line has the whole width, whatever the style says (corpus hrind)
            width_twips: if office && !sh.hr_fixed { 0.0 } else { sh.width_twips.to_number() },
            height_twips: sh.height_twips.to_number(),
            hr_align: sh.hr_align.clone(),
            fill,
            hr_no_shade: sh.hr_no_shade == Some(true) || (office && sh.hr_flat),
            office,
        }))
    }

    fn charge(&mut self, units: u64) -> LResult<()> {
        self.budget.charge(units)
    }

    fn glyph_id(&mut self, face: FaceId, cp: u32) -> LResult<Option<u32>> {
        Ok(Some(font_of(self, face)?.glyph_id(cp)))
    }

    fn device_heights(&mut self, face: FaceId, size_pt: f64) -> LResult<(f64, f64)> {
        let m = face_metrics_of(self, face)?;
        let em = jm::round((size_pt * 600.0) / 72.0);
        Ok(match vdmx_at(font_of(self, face)?, em) {
            Some(v) => (f64::from(v.y_max), -f64::from(v.y_min)),
            None => (jm::round(m.bare_ascent * em), jm::round(m.descent * em)),
        })
    }

    fn strikeout(&mut self, face: FaceId) -> LResult<Option<(f64, f64)>> {
        if self.opts.ts_text_rules {
            return Ok(None);
        }
        let m = font_of(self, face)?.metrics();
        let em = f64::from(m.units_per_em.max(1));
        Ok(m.strikeout.filter(|s| s.1 > 0).map(|(pos, size)| (f64::from(pos) / em, f64::from(size) / em)))
    }

    fn units_per_em(&mut self, face: FaceId) -> LResult<f64> {
        Ok(f64::from(font_of(self, face)?.metrics().units_per_em.max(1)))
    }

    fn emphasis_face(&mut self, family: &str) -> LResult<Option<FaceId>> {
        self.face(Some(family), false, false).map(Some)
    }
}
