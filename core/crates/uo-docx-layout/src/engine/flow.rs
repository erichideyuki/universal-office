//! The flow of paragraphs (frontier F7a): `placeParagraph`, keep rules, contextual spacing,
//! paragraph border groups, line numbers, `lineRecord`, change bars (engine.ts:1599–2213,
//! 2514–2595, 3139–3250, 3932–3998, 4088–4145).
//!
//! **Runtime copies (decision F7a-2).** The TS makes paragraph objects while it lays out:
//! `joinDeleted(carried, next)` (a deleted paragraph mark), `joinHidden(join, next)` (a hidden
//! paragraph mark) and the line-number paragraph. They are [`RtPara`]s here — plain data over keys
//! of the call's `LDoc` (the base paragraph, the `ppr`/`props` overrides, the run keys, the
//! `REV_JOINS` offsets) — and are prepared through a scratch `LDoc` that relocates exactly the runs
//! they hold; the glyphs come back with the keys of the call's `LDoc` (`Glyph.obj`, `Glyph.ptab`),
//! so a model run keeps its identity through the copy (K1) and `Cx` keeps its shared `&LDoc`.
//! The continuation of a paragraph cut between the boxes of a linked chain (`sliceParagraphFrom`,
//! F7d) is one more `RtPara`: its first run may be a slice of a model run (`first_from`), made in
//! the scratch `LDoc` as a `RunSrc::Slice`.
//!
//! The float, frame, wrap, table and note sites of `placeParagraph` are wired in (F7b, F7c): the
//! module no longer stops anywhere with `LayoutError::Unported`.

use std::sync::Arc;

use crate::error::{LResult, LayoutError, LimitKind};
use crate::items::{ItemSide, PassItems, PassLine};
use crate::json::{JsonBuilder, JsonKey};
use crate::keys::{ContainerId, LParaId, RunKey};
use crate::ldoc::{LBlock, LDoc, LPara, ParaFlags, ParaSrc, RunSrc};
use crate::lines::{BreakKind, GlyphSrc, Line, LineBreaker, LineFrame, glyph_of};
use crate::model::{PPr, ParaProps, Paragraph, Run};
use crate::output::{GlyphMeta, LineParaFormat, LineRef};
use crate::para::{FieldSource, GlyphKind, LineRule, ParaEnv, ParaMarker, PrepFlow, PreparedPara, prepare_paragraph};
use crate::word;
use uo_jsnum::math as jm;
use uo_render::OptF64;
use uo_render::types::Item;

use super::page::SectGeom;
use super::{Cx, Engine, js_eq, splice_items};

/// `PrevPara` (engine.ts:154): the previous paragraph, for spacing collapse, contextual spacing
/// and border groups.
#[derive(Clone, Debug, Default)]
pub struct PrevPara {
    pub after: f64,
    pub after_auto: bool,
    /// the list (abstractNum) of a numbered paragraph
    pub list: Option<Box<str>>,
    pub style_id: Option<Box<str>>,
    pub contextual: bool,
    /// `pBdr` present
    pub p_bdr: bool,
    /// `pBdrKey`: `JSON.stringify([pBdr, ind])` with the JS rules (K9, `bdrKey`, engine.ts:4089)
    pub p_bdr_key: Option<JsonKey>,
    pub box_bottom_item_idx: Option<u32>,
    pub box_bottom: OptF64,
    /// `boxPage`: the items array the box went into (K2f)
    pub box_page: Option<ContainerId>,
    /// its shading (`!ts_text_rules`; [`Shade`])
    pub shade: Option<Shade>,
}

/// The shading of a paragraph, which goes on over the space after it down to a shaded paragraph of the same indents and
/// borders (`looks/paragraph-shading`, `textrules/tr-shd-*`).
#[derive(Clone, Debug)]
pub struct Shade {
    ind: [f64; 3],
    bottom: f64,
    /// where its rectangle is in the items of its page
    item: usize,
    page: Option<ContainerId>,
}

impl Shade {
    pub(super) fn of(cx: &Cx<'_, '_>, p: &PreparedPara, last: Option<LastBox>) -> Option<Shade> {
        if cx.opts.ts_text_rules {
            return None;
        }
        word::shading_fill_with(p.ppr.shd.as_deref(), cx.ldoc.theme, cx.opts.tint_rule()).filter(|f| !f.is_empty())?;
        let b = last?;
        Some(Shade { ind: [p.ind_left, p.ind_right, p.first_line], bottom: b.bottom, item: b.item, page: b.page })
    }
}

/// `CtxNeighbor` (engine.ts:171).
#[derive(Clone, Debug, Default)]
pub struct CtxNeighbor {
    pub style_id: Option<Box<str>>,
}

/// `CellNeighbors` (engine.ts:173): before the first and after the last paragraph of a cell.
#[derive(Clone, Debug, Default)]
pub struct CellNeighbors {
    pub prev: Option<CtxNeighbor>,
    pub next: Option<CtxNeighbor>,
}

/// A paragraph object the engine holds: a paragraph of the derived document or a runtime copy.
#[derive(Clone, Debug)]
pub enum PSrc {
    Doc(LParaId),
    Rt(Box<RtPara>),
}

/// A paragraph copy made while laying out (`{ ...base, ppr?, props?, runs }`), over keys of the
/// call's `LDoc`. It has no `ParaId` (LA2): what the TS keys by paragraph object misses it.
#[derive(Clone, Debug)]
pub struct RtPara {
    /// the paragraph the copy spreads (its fields when not overridden)
    pub base: LParaId,
    pub ppr: Option<Arc<PPr>>,
    pub props: Option<Arc<ParaProps>>,
    pub runs: Vec<RunKey>,
    /// `REV_JOINS`
    pub rev_joins: Vec<u32>,
    /// the first run is the slice `{ ...r, text: r.text.slice(first_from) }` of `runs[0]` (a
    /// chain continuation, chain.ts:57; 0 = the run itself). A slice is cut at most once and always
    /// at its first run, so one offset covers every copy built from it (F7d-2)
    pub first_from: u32,
    /// `CONTINUATION.has(para)` (chain.ts:15): this object is a chain continuation (F7d)
    pub continuation: bool,
    /// [`ParaEnv::run_styles`]
    pub run_styles: Vec<(u32, Arc<crate::model::RPr>)>,
}

/// `HiddenJoin` (engine.ts:186): a hidden-mark paragraph waiting for the next one.
#[derive(Clone, Debug)]
pub struct HiddenJoin {
    pub para: PSrc,
    pub marker: Option<ParaMarker>,
    /// the run styles the marker glyphs point at (their `StyleIx` index this list; F7a-8)
    pub marker_styles: Vec<crate::para::RunStyle>,
}

/// The last paragraph border box (`lastBox`): its bottom and where it went (K2f).
#[derive(Clone, Copy, Debug)]
pub struct LastBox {
    pub bottom: f64,
    /// where its items start in the page's
    pub item: usize,
    pub page: Option<ContainerId>,
}

/// One level of `nextBlockLead`.
enum Lead {
    Done(f64),
    Chain(f64),
}

/// `anchorAt` of `placeParagraph`: where the paragraph's anchored objects are measured from.
#[derive(Clone, Copy, Debug)]
struct AnchorAt {
    ps: crate::keys::PageIx,
    top: f64,
    x: f64,
    w: f64,
    para_ref: Option<f64>,
}

/// A line placed in the current fragment (`frag` of `placeParagraph`).
struct FragLine {
    line: Line,
    y: f64,
    frame_x: f64,
    /// the breaker's mark before the line (a line of the main segment; `None`: another gap's segment)
    mark: Option<crate::lines::BreakMark>,
}

/// (`ppr`, `props`, `runs`, `REV_JOINS`) of a paragraph object.
type PFields<'l> = (Option<Arc<PPr>>, Arc<ParaProps>, &'l [RunKey], &'l [u32]);

pub(super) fn fields_of<'l>(ldoc: &'l LDoc<'_>, p: &'l PSrc) -> LResult<PFields<'l>> {
    let err = LayoutError::Internal("engine: paragraph not in the derived document");
    let (base, ppr0, props0, runs, joins) = match p {
        PSrc::Doc(k) => {
            let lp = ldoc.para(*k).ok_or(err.clone())?;
            (*k, None, None, &lp.runs[..], &lp.rev_joins[..])
        }
        PSrc::Rt(rt) => (rt.base, rt.ppr.clone(), rt.props.clone(), &rt.runs[..], &rt.rev_joins[..]),
    };
    let (mut ppr, mut props) = (ppr0, props0);
    let mut k = base;
    for _ in 0..64 {
        let lp = ldoc.para(k).ok_or(err.clone())?;
        ppr = ppr.or_else(|| lp.ppr.clone());
        props = props.or_else(|| lp.props.clone());
        match lp.src {
            ParaSrc::Model { para, .. } => {
                let ppr = ppr.or_else(|| para.ppr.clone());
                let props = props.unwrap_or_else(|| Arc::clone(&para.props));
                return Ok((ppr, props, runs, joins));
            }
            ParaSrc::Copy { base } => k = base,
        }
    }
    Err(err)
}

/// The model paragraph at the root of a derived paragraph (`Copy` chains end at one).
fn model_root<'a>(ldoc: &LDoc<'a>, mut k: LParaId) -> LResult<(&'a Paragraph, LParaId)> {
    for _ in 0..64 {
        match ldoc.para(k).map(|p| p.src) {
            Some(ParaSrc::Model { para, .. }) => return Ok((para, k)),
            Some(ParaSrc::Copy { base }) => k = base,
            None => break,
        }
    }
    Err(LayoutError::Internal("engine: paragraph without a model root"))
}

/// Duplicates the run `k` of `main` into `tiny` (its field results with it, F4-12); returns the
/// key in `tiny`.
fn relocate_run<'a>(main: &LDoc<'a>, tiny: &mut LDoc<'a>, back: &mut Vec<RunKey>, k: RunKey) -> LResult<RunKey> {
    let src = match main.run(k) {
        Some(RunSrc::Model { run, at }) => RunSrc::Model { run, at: at.clone() },
        Some(RunSrc::Synth(r)) => RunSrc::Synth(r.clone()),
        // (the call's `LDoc` holds no slice: chain continuations cut through `RtPara::first_from`)
        Some(RunSrc::Slice { .. }) => return Err(LayoutError::Internal("engine: a slice run in the derived document")),
        None => return Err(LayoutError::Internal("engine: run not in the derived document")),
    };
    let nk = RunKey(u32::try_from(tiny.runs.len()).map_err(|_| LayoutError::Limit(LimitKind::Capacity))?);
    tiny.runs.push(src);
    back.push(k);
    let mut j = 0u32;
    while let Some(fk) = main.field_result_key(k, j) {
        let src = match main.run(fk) {
            Some(RunSrc::Model { run, at }) => RunSrc::Model { run, at: at.clone() },
            _ => return Err(LayoutError::Internal("engine: field result")),
        };
        let fnk = RunKey(u32::try_from(tiny.runs.len()).map_err(|_| LayoutError::Limit(LimitKind::Capacity))?);
        tiny.runs.push(src);
        back.push(fk);
        tiny.field_results.insert((nk, j), fnk);
        j += 1;
    }
    Ok(nk)
}

/// The `Cx` of the same call over another derived document (the scratch `LDoc` of a copy).
macro_rules! with_ldoc {
    ($cx:expr, $ldoc:expr) => {
        Cx {
            ldoc: $ldoc,
            input: $cx.input,
            opts: $cx.opts,
            fonts: &mut *$cx.fonts,
            provider: $cx.provider,
            resolver: &mut *$cx.resolver,
            res: &mut *$cx.res,
            hyph: &mut *$cx.hyph,
            budget: &mut *$cx.budget,
            depth: $cx.depth,
            line_seq: &mut *$cx.line_seq,
            images: &mut *$cx.images,
            memo: None,
        }
    };
}

pub(super) use with_ldoc;

/// Takes the marker out of a prepared paragraph with the run styles its glyphs point at (the TS
/// marker glyphs hold their `RunStyle` objects; here a `StyleIx` is an index into its paragraph's
/// list, so a marker that moves to another paragraph carries its styles, F7a-8).
pub(super) fn detach_marker(p: &mut PreparedPara) -> (Option<ParaMarker>, Vec<crate::para::RunStyle>) {
    let Some(mut m) = p.marker.take() else { return (None, Vec::new()) };
    let mut styles: Vec<crate::para::RunStyle> = Vec::new();
    let mut map: Vec<(u32, u32)> = Vec::new();
    for g in &mut m.glyphs {
        let old = g.style.0;
        let new = match map.iter().find(|(o, _)| *o == old) {
            Some(&(_, n)) => n,
            None => {
                let n = u32::try_from(styles.len()).unwrap_or(u32::MAX);
                styles.push(p.styles.get(old as usize).cloned().unwrap_or_default());
                map.push((old, n));
                n
            }
        };
        g.style = crate::para::StyleIx(new);
    }
    (Some(m), styles)
}

/// `p.marker = join.marker`: the moved marker's styles become new entries of `p.styles` (new
/// objects for `p`, as the TS ones are not `p`'s).
pub(super) fn attach_marker(p: &mut PreparedPara, m: Option<ParaMarker>, styles: &[crate::para::RunStyle]) {
    let Some(mut m) = m else {
        p.marker = None;
        return;
    };
    let base = u32::try_from(p.styles.len()).unwrap_or(u32::MAX);
    p.styles.extend_from_slice(styles);
    for g in &mut m.glyphs {
        g.style = crate::para::StyleIx(base.saturating_add(g.style.0));
    }
    p.marker = Some(m);
}

/// `bdrKey(ppr)` (engine.ts:4089): `JSON.stringify([ppr.pBdr, ppr.ind ?? null])`.
pub(super) fn bdr_key(ppr: &PPr) -> Option<JsonKey> {
    let b = ppr.p_bdr.as_deref()?;
    let mut j = JsonBuilder::new();
    j.begin_array();
    match crate::model::JsonWriter::stringify(b, None) {
        Some(s) => j.raw(&s),
        None => j.null(),
    };
    match ppr.ind.as_deref().and_then(|i| crate::model::JsonWriter::stringify(i, None)) {
        Some(s) => j.raw(&s),
        None => j.null(),
    };
    j.end_array();
    Some(j.finish())
}

fn same_key(a: Option<&JsonKey>, b: Option<&JsonKey>) -> bool {
    match (a, b) {
        (Some(a), Some(b)) => JsonKey::json_eq(a, b),
        _ => false,
    }
}

/// `b.val !== 'none' && b.val !== 'nil'` of a border that is there.
fn border_on(b: Option<&crate::model::BorderSpec>) -> Option<&crate::model::BorderSpec> {
    b.filter(|b| &*b.val != "none" && &*b.val != "nil")
}

/// `(b.space ?? 0)`.
fn space_of(b: &crate::model::BorderSpec) -> f64 {
    b.space.and_then(crate::model::JsNumber::as_f64).unwrap_or(0.0)
}

/// `/^heading ([1-9])$/i` → the digit.
fn heading_level(name: &str) -> Option<f64> {
    let b = name.as_bytes();
    if b.len() != 9 || !b.get(..8).is_some_and(|h| h.eq_ignore_ascii_case(b"heading ")) {
        return None;
    }
    match b.get(8) {
        Some(d @ b'1'..=b'9') => Some(f64::from(d - b'0')),
        _ => None,
    }
}

/// `p.afterAuto ? 280 : p.spaceAfter`.
fn after_of(p: &PreparedPara) -> f64 {
    if p.after_auto { 280.0 } else { p.space_after }
}

/// `p.widowControl || p.ppr.widowControl === undefined`.
fn widow_on(p: &PreparedPara) -> bool {
    p.widow_control || p.ppr.widow_control.is_none()
}

/// The paragraph frame of a line: `{ left, right }` (no float on the page; `wrapFrame` with floats
/// is `floats.rs`).
/// WordCraft study (page): Word's mirrored indents (measured, oracle_wc/mirrorind): `right' = left + firstLine` (the
/// first line's start, signed: a hanging indent gives the leftmost extent) and `left' = right − min(0, firstLine)`, the
/// first-line indent unchanged — `left 400, right 2000, firstLine 720` breaks its mirrored lines at `right' = 1120`
/// (mi-forms p2), `left 1440, hanging 720` at `right' = 720`. `orig` = the paragraph's own `(left, right)`; `on = false`
/// restores them.
pub(super) fn mirror_indents(p: &mut PreparedPara, orig: (f64, f64), on: bool) {
    if on {
        p.ind_right = orig.0 + p.first_line;
        p.ind_left = orig.1 - jm::min(0.0, p.first_line);
    } else {
        (p.ind_left, p.ind_right) = orig;
    }
}

pub(super) fn plain_frame(left: f64, right: f64) -> LineFrame {
    LineFrame { left, right, gap: false, next: None }
}

impl Engine {
    /// The block `i` of the story the flow walks.
    fn block_at(&self, cx: &Cx<'_, '_>, i: usize) -> Option<LBlock> {
        // (the endnote flow's blocks while it comes out, F7c)
        self.flow_block(cx, i)
    }

    /// Prepares a paragraph object (`prepareParagraph(this.ctx, para, env)`).
    pub(crate) fn prepare(&mut self, cx: &mut Cx<'_, '_>, para: &PSrc, env: &ParaEnv) -> LResult<PreparedPara> {
        match para {
            // the paragraph memo of an incremental relayout (LA7 level 1), taken out while it works
            // so nothing prepared inside it (a field's own layout) uses it
            PSrc::Doc(k) => match cx.memo.take() {
                Some(m) => {
                    let r = crate::incr::memo::prepare(m, self, cx, *k, env);
                    cx.memo = Some(m);
                    r
                }
                None => prepare_paragraph(cx, self, *k, env),
            },
            PSrc::Rt(rt) => self.prepare_rt(cx, rt, env),
        }
    }

    /// Prepares a runtime copy through a scratch `LDoc` holding its root model paragraph and its
    /// relocated runs; the glyphs come back with the keys of the call's `LDoc`.
    fn prepare_rt(&mut self, cx: &mut Cx<'_, '_>, rt: &RtPara, env: &ParaEnv) -> LResult<PreparedPara> {
        let main = cx.ldoc;
        let (root, root_k) = model_root(main, rt.base)?;
        let (ppr, props) = {
            let probe = PSrc::Rt(Box::new(RtPara { runs: Vec::new(), rev_joins: Vec::new(), ..rt.clone() }));
            let (a, b, _, _) = fields_of(main, &probe)?;
            (a, b)
        };
        let base_lp = main.para(root_k).ok_or(LayoutError::Internal("engine: base paragraph"))?;
        let mut tiny = LDoc::empty(main.view);
        tiny.theme = main.theme; // wave 7 (B, gate-O3)
        let mut back = Vec::with_capacity(rt.runs.len());
        let mut keys = Vec::with_capacity(rt.runs.len());
        for (i, &k) in rt.runs.iter().enumerate() {
            let nk = relocate_run(main, &mut tiny, &mut back, k)?;
            if i == 0 && rt.first_from > 0 {
                // the cut first run of a chain continuation: a slice of the relocated base; the
                // glyphs it makes map back to the base's key (F7d-2)
                let sk = RunKey(u32::try_from(tiny.runs.len()).map_err(|_| LayoutError::Limit(LimitKind::Capacity))?);
                tiny.runs.push(RunSrc::Slice { base: nk, from: rt.first_from });
                back.push(k);
                keys.push(sk);
                continue;
            }
            keys.push(nk);
        }
        tiny.paras.push(LPara {
            src: ParaSrc::Model { para: root, id: root.id },
            ppr: None,
            props: None,
            runs: Vec::new(),
            rev_joins: Vec::new(),
            flags: ParaFlags::default(),
            frame_carry: None,
            story: base_lp.story,
            path: base_lp.path.clone(),
        });
        tiny.paras.push(LPara {
            src: ParaSrc::Copy { base: LParaId(0) },
            // an absent `ppr` stays absent: the copy reads the root's (the same `undefined`)
            ppr,
            props: Some(props),
            runs: keys,
            rev_joins: rt.rev_joins.clone(),
            flags: ParaFlags::default(),
            frame_carry: None,
            story: base_lp.story,
            path: base_lp.path.clone(),
        });
        let mut tcx = with_ldoc!(cx, &tiny);
        let env = ParaEnv { run_styles: rt.run_styles.clone(), ..env.clone() };
        let mut p = prepare_paragraph(&mut tcx, self, LParaId(1), &env)?;
        let map = |k: Option<RunKey>| k.and_then(|k| back.get(k.ix()).copied());
        for g in &mut p.glyphs {
            g.obj = map(g.obj);
            g.ptab = map(g.ptab);
        }
        if let Some(m) = &mut p.marker {
            for g in &mut m.glyphs {
                g.obj = map(g.obj);
                g.ptab = map(g.ptab);
            }
        }
        p.para = rt.base;
        Ok(p)
    }

    /// `joinDeleted(carried, next)` (revisions.ts:155): the text of the deleted-mark paragraphs in
    /// front, the formatting of the next one; the join offset kept.
    /// `first_from`: the carried runs start with a chain continuation's cut run (F7d-2).
    pub(super) fn join_deleted(&self, cx: &Cx<'_, '_>, carried: Vec<RunKey>, first_from: u32, next: LParaId) -> LResult<PSrc> {
        let lp = cx.ldoc.para(next).ok_or(LayoutError::Internal("engine: paragraph"))?;
        let n = carried.iter().enumerate().fold(0u32, |n, (i, k)| {
            let len = u32::try_from(cx.ldoc.run_text(*k).len()).unwrap_or(u32::MAX);
            n.wrapping_add(if i == 0 { len.saturating_sub(first_from) } else { len })
        });
        let mut runs = carried;
        runs.extend_from_slice(&lp.runs);
        Ok(PSrc::Rt(Box::new(RtPara {
            base: next,
            ppr: None,
            props: None,
            runs,
            rev_joins: vec![n],
            first_from,
            continuation: false,
            run_styles: Vec::new(),
        })))
    }

    /// `resolvePPr(ctx, para, env).ppr` (para.ts:681).
    fn resolve_ppr_of(&mut self, cx: &Cx<'_, '_>, para: &PSrc, env: &ParaEnv) -> LResult<word::ResolvedPPr> {
        let (ppr, props, _, _) = fields_of(cx.ldoc, para)?;
        Ok(word::resolve_ppr(cx.ldoc.view.formatting(), &mut self.ctx.resolver, ppr.as_deref(), &props, env.table_ppr.as_deref()))
    }

    /// `joinHidden(join, next, env)` (engine.ts:1730): one paragraph with the properties of the
    /// first and the mark of the next; the next one's number is consumed too.
    pub(super) fn join_hidden(&mut self, cx: &Cx<'_, '_>, join: &HiddenJoin, next: &PSrc, env: &ParaEnv) -> LResult<PSrc> {
        let r = self.resolve_ppr_of(cx, next, env)?;
        if let Some(n) = r.ppr.num_pr.as_deref()
            && n.num_id.is_some_and(crate::model::JsNumber::truthy)
            && env.numbering != Some(false)
        {
            let ilvl = n.ilvl.filter(|v| !v.is_null()).unwrap_or(crate::model::JsNumber::Num(0.0));
            let fmt = cx.ldoc.view.formatting();
            self.ctx.flow.numbering.next(fmt, n.num_id.unwrap_or(crate::model::JsNumber::Num(0.0)), ilvl);
        }
        let (jppr, _, jruns, joins) = fields_of(cx.ldoc, &join.para)?;
        let (nppr, _, nruns, _) = fields_of(cx.ldoc, next)?;
        let mut ppr = jppr.as_deref().cloned().unwrap_or_default();
        match nppr.as_deref().and_then(|p| p.r_pr.clone()) {
            Some(rpr) => word::obj::set(&mut ppr, "rPr", |p| p.r_pr = Some(rpr)),
            None => word::obj::delete(&mut ppr, "rPr"),
        }
        let base = match &join.para {
            PSrc::Doc(k) => *k,
            PSrc::Rt(rt) => rt.base,
        };
        let props = match &join.para {
            PSrc::Rt(rt) => rt.props.clone(),
            PSrc::Doc(_) => None,
        };
        let first_from = match &join.para {
            PSrc::Rt(rt) => rt.first_from,
            PSrc::Doc(_) => 0,
        };
        let mut run_styles = match &join.para {
            PSrc::Rt(rt) => rt.run_styles.clone(),
            PSrc::Doc(_) => Vec::new(),
        };
        if !cx.opts.ts_text_rules {
            let from = u32::try_from(jruns.len()).map_err(|_| LayoutError::Limit(LimitKind::Capacity))?;
            run_styles.push((from, Arc::clone(&r.style_rpr)));
        }
        let mut runs = jruns.to_vec();
        runs.extend_from_slice(nruns);
        Ok(PSrc::Rt(Box::new(RtPara {
            base,
            ppr: Some(Arc::new(ppr)),
            props,
            runs,
            rev_joins: joins.to_vec(),
            first_from,
            continuation: false,
            run_styles,
        })))
    }

    /// `noShownRuns(p)` (engine.ts:1739): no run shows in this view.
    pub(super) fn no_shown_runs(&self, cx: &Cx<'_, '_>, p: LParaId) -> bool {
        let Some(lp) = cx.ldoc.para(p) else { return true };
        self.no_shown_run_keys(cx, &lp.runs)
    }

    /// `noShownRuns(p)` over a run list (a chain continuation's: its cut run reads its base's
    /// fields, which are the copy's; F7d).
    pub(super) fn no_shown_run_keys(&self, cx: &Cx<'_, '_>, runs: &[RunKey]) -> bool {
        runs.iter().all(|k| {
            crate::paint::model_run(cx.ldoc, *k)
                .is_none_or(|r| crate::para::is_mark_run(r) || matches!(self.ctx.rev.run(&r.props), Some(word::RunRevision::Hide)))
        })
    }

    /// `collapse(after, before)` (engine.ts:1614).
    pub(super) fn collapse(&self, cx: &Cx<'_, '_>, after: f64, before: f64) -> f64 {
        if cx.ldoc.view.formatting().settings.compat.get("doNotUseHTMLParagraphAutoSpacing") == Some(&true) {
            return after + before;
        }
        jm::max(after, before)
    }

    /// `borderTopExtent(p, prev)` (engine.ts:1624).
    pub(super) fn border_top_extent(p: &PreparedPara, prev: Option<&PrevPara>) -> f64 {
        let b = p.ppr.p_bdr.as_deref();
        if let Some(prev) = prev
            && prev.p_bdr_key.is_some()
            && same_key(prev.p_bdr_key.as_ref(), bdr_key(&p.ppr).as_ref())
        {
            return match border_on(b.and_then(|b| b.between.as_deref())) {
                Some(bt) => 2.0 * space_of(bt) * 20.0 + crate::paint::border_width(Some(bt)),
                None => 0.0,
            };
        }
        let Some(top) = border_on(b.and_then(|b| b.top.as_deref())) else { return 0.0 };
        // with a shadow the width counts twice (oracle pbdrshadow)
        space_of(top) * 20.0 + crate::paint::border_width(Some(top)) * if top.shadow == Some(true) { 2.0 } else { 1.0 }
    }

    /// `borderBottomExtent(p, groupedNext)` (engine.ts:1635).
    pub(super) fn border_bottom_extent(p: &PreparedPara, grouped_next: bool) -> f64 {
        let b = p.ppr.p_bdr.as_deref();
        let Some(bot) = border_on(b.and_then(|b| b.bottom.as_deref())) else { return 0.0 };
        if grouped_next {
            return 0.0;
        }
        space_of(bot) * 20.0 + crate::paint::border_width(Some(bot)) * if bot.shadow == Some(true) { 2.0 } else { 1.0 }
    }

    /// `groupsWithNext(p, next, env)` (engine.ts:1642).
    pub(super) fn groups_with_next(&mut self, cx: &Cx<'_, '_>, p: &PreparedPara, next: Option<LBlock>, env: &ParaEnv) -> LResult<bool> {
        let Some(LBlock::Paragraph(n)) = next else { return Ok(false) };
        if p.ppr.p_bdr.is_none() {
            return Ok(false);
        }
        let r = self.resolve_ppr_of(cx, &PSrc::Doc(n), env)?;
        let (a, b) = (bdr_key(&r.ppr), bdr_key(&p.ppr));
        Ok(match (a, b) {
            (Some(a), Some(b)) => JsonKey::json_eq(&a, &b),
            (None, None) => true,
            _ => false,
        })
    }

    /// `listOf(p)` (engine.ts:1704): the list (abstractNum) of a numbered paragraph.
    pub(super) fn list_of(&self, cx: &Cx<'_, '_>, p: &PreparedPara) -> Option<Box<str>> {
        let id = p.ppr.num_pr.as_deref()?.num_id?;
        if !id.truthy() {
            return None;
        }
        self.ctx.flow.numbering.list_key(cx.ldoc.view.formatting(), id)
    }

    /// `gridFor(p)` (engine.ts:1710): the line pitch of the document grid (snapToGrid=0 off).
    fn grid_for(&self, p: &PreparedPara) -> Option<f64> {
        let ps = self.cur.and_then(|c| self.pages.get(c.ix()))?;
        let pitch = self.geoms.get(ps.geom as usize)?.line_pitch.get()?;
        (uo_jsnum::conv::truthy(pitch) && p.ppr.snap_to_grid != Some(false)).then_some(pitch)
    }

    /// `paragraphLines(p, width)` (engine.ts:2514).
    fn paragraph_lines(&self, cx: &mut Cx<'_, '_>, p: &PreparedPara, width: f64) -> LResult<Vec<Line>> {
        let mut br = LineBreaker::new(p, self.grid_for(p));
        let mut ls = Vec::new();
        loop {
            ls.push(br.next(cx, p, plain_frame(p.ind_left, width - p.ind_right))?);
            if br.done(p) {
                break;
            }
        }
        Ok(ls)
    }

    /// `closingFit(p, l)` (engine.ts:2523).
    fn closing_fit(p: &PreparedPara, l: &Line) -> f64 {
        if matches!(p.line_rule, LineRule::Exact | LineRule::AtLeast) { l.height } else { jm::min(l.height, l.baseline + l.desc) }
    }

    /// `nextBlockLead(blockIdx, g, width)` (engine.ts:2536): the height of the next block's first
    /// line(s) that must stay with a keepNext paragraph (a pure preview: lists, SEQ and notes are
    /// restored). The TS recursion over a keepNext chain is a loop here (F7a-5): the inner
    /// save/restore pairs are invisible under the outer one, and the sum is folded from the
    /// innermost term out, as `gap + h + nextBlockLead(…)` adds.
    fn next_block_lead(&mut self, cx: &mut Cx<'_, '_>, block_idx: usize, g: &SectGeom, width: f64) -> LResult<f64> {
        if !self.lead_bound(cx, block_idx, g) {
            return Ok(0.0);
        }
        cx.budget.pure_clones += 1;
        let saved = self.ctx.save_flow();
        let mut terms: Vec<f64> = Vec::new();
        let mut at = block_idx;
        let r = loop {
            match self.next_block_lead_step(cx, at, width) {
                Ok(Lead::Done(v)) => break Ok(v),
                Ok(Lead::Chain(v)) => {
                    terms.push(v);
                    at += 1;
                    if !self.lead_bound(cx, at, g) {
                        break Ok(0.0);
                    }
                }
                Err(e) => break Err(e),
            }
        };
        self.ctx.restore_flow(&saved);
        Ok(terms.iter().rev().fold(r?, |acc, t| t + acc))
    }

    /// `nb && blockIdx + 1 <= g.blocks[1]` of `nextBlockLead`.
    fn lead_bound(&self, cx: &Cx<'_, '_>, block_idx: usize, g: &SectGeom) -> bool {
        self.block_at(cx, block_idx + 1).is_some() && f64::from(u32::try_from(block_idx + 1).unwrap_or(u32::MAX)) <= g.blocks.1
    }

    /// One level of `nextBlockLead`: the lead of block `block_idx + 1`, or `gap + height` of a
    /// keepNext paragraph whose own lead follows.
    fn next_block_lead_step(&mut self, cx: &mut Cx<'_, '_>, block_idx: usize, width: f64) -> LResult<Lead> {
        cx.budget.charge(1)?;
        let nb = self.block_at(cx, block_idx + 1).ok_or(LayoutError::Internal("nextBlockLead: block"))?;
        let none = ParaEnv::default();
        // the keepNext paragraph's own "after" counts up to the next one; contextual with the
        // next one in the same style drops it (oracle keepgap)
        let from = match self.block_at(cx, block_idx) {
            Some(LBlock::Paragraph(k)) => Some(self.prepare(cx, &PSrc::Doc(k), &none)?),
            _ => None,
        };
        let mut after = from.as_ref().map_or(0.0, after_of);
        let q = match nb {
            LBlock::Table { block } => {
                // a title before a table: it stays with the first row (F7b, oracle keeptbl); in the
                // endnote flow the table is read from its note's story (F7d)
                let t = self.flow_table(cx, block_idx + 1, block).ok_or(LayoutError::Internal("nextBlockLead: table block"))?;
                return Ok(Lead::Done(self.table_lead(cx, t, width, from.as_ref(), after)?));
            }
            LBlock::Paragraph(k) => self.prepare(cx, &PSrc::Doc(k), &none)?,
        };
        let mut before = q.space_before;
        let mut ctx_after: Option<f64> = None;
        if let Some(from) = &from
            && from.style_id == q.style_id
        {
            if from.contextual {
                ctx_after = Some(after);
                after = 0.0;
            }
            if q.contextual {
                before = 0.0;
            }
        }
        let gap = match ctx_after {
            Some(ca) => jm::max(0.0, self.collapse(cx, ca, before) - ca),
            None => self.collapse(cx, after, before),
        };
        if q.keep_next {
            let h = self.paragraph_height(cx, &q, width)?;
            return Ok(Lead::Chain(gap + h));
        }
        // the next one starts on this page only with the lines it cannot leave alone: whole with
        // keepLines; with widow/orphan control 2 lines (all of them up to 3) — oracle keepwidow
        if q.keep_lines {
            let ls = self.paragraph_lines(cx, &q, width)?;
            let last = ls.last().ok_or(LayoutError::Internal("nextBlockLead: no line"))?;
            let sum = ls.iter().fold(Self::border_top_extent(&q, None), |a, l| a + l.height);
            return Ok(Lead::Done(gap + sum - last.height + Self::closing_fit(&q, last)));
        }
        let mut br = LineBreaker::new(&q, self.grid_for(&q));
        let mut qs = Vec::new();
        loop {
            qs.push(br.next(cx, &q, plain_frame(q.ind_left, width - q.ind_right))?);
            if br.done(&q) || qs.len() >= 4 {
                break;
            }
        }
        let n = if !widow_on(&q) {
            1
        } else if br.done(&q) && qs.len() <= 3 {
            qs.len()
        } else {
            2
        };
        let take = qs.get(..n).ok_or(LayoutError::Internal("nextBlockLead: lines"))?;
        let last = take.last().ok_or(LayoutError::Internal("nextBlockLead: no line"))?;
        Ok(Lead::Done(gap + take.iter().fold(0.0, |a, l| a + l.height) - last.height + Self::closing_fit(&q, last)))
    }

    /// `paragraphHeight(p, width)` (engine.ts:2528).
    fn paragraph_height(&self, cx: &mut Cx<'_, '_>, p: &PreparedPara, width: f64) -> LResult<f64> {
        let mut br = LineBreaker::new(p, self.grid_for(p));
        let mut h = Self::border_top_extent(p, None) + Self::border_bottom_extent(p, false);
        loop {
            h += br.next(cx, p, plain_frame(p.ind_left, width - p.ind_right))?.height;
            if br.done(p) {
                break;
            }
        }
        Ok(h)
    }

    /// `paintLineNumber(colX, baseline)` (engine.ts:1658): the line number (w:lnNumType), right
    /// aligned at (column − distance), same baseline, style Normal + "Line Number".
    fn paint_line_number(&mut self, cx: &mut Cx<'_, '_>, col_x: f64, baseline: f64) -> LResult<()> {
        let cur = self.cur_ix()?;
        let gi = self.ps(cur)?.geom;
        let g = self.geom(gi)?;
        let ln = g.ln_num.clone().ok_or(LayoutError::Internal("paintLineNumber: no lnNumType"))?;
        let idx = g.index;
        let new_sect = self.ln_sect != i64::from(idx);
        let fresh = self.ln_sect < 0
            || (new_sect && idx.checked_sub(1).and_then(|i| self.geoms.get(i as usize)).is_none_or(|p| p.ln_num.is_none()));
        let restart = fresh || (&*ln.restart == "newSection" && new_sect) || (&*ln.restart == "newPage" && self.ln_page != Some(cur));
        if restart {
            self.ln_count = ln.start;
        }
        self.ln_page = Some(cur);
        self.ln_sect = i64::from(idx);
        self.ln_count += 1.0;
        if !js_eq(jm::rem(self.ln_count, ln.count_by), 0.0) {
            return Ok(());
        }
        let fmt = cx.ldoc.view.formatting();
        let sid = fmt
            .styles
            .styles
            .values()
            .find(|d| &*d.r#type == "character" && d.name.as_deref().is_some_and(|n| uo_text::case::to_lowercase_str(n) == "line number"))
            .map(|d| d.style_id.clone());
        let mut rpr = crate::model::RPr::default();
        if let Some(sid) = sid {
            word::obj::set(&mut rpr, "rStyle", |r| r.r_style = Some(sid));
        }
        let text: Vec<u16> = uo_jsnum::format::to_js_string(self.ln_count).encode_utf16().collect();
        let run = Run {
            text: crate::model::Utf16::from_units(text),
            props: Arc::new(uo_docx::read::props_map::run_props_from_rpr(Some(&rpr))),
            rpr: Some(Arc::new(rpr)),
            ..Run::default()
        };
        // `{ runs: [run], props: {}, ppr: {} }`: no model id (F7a-4)
        let para = Paragraph { runs: vec![run], ppr: Some(Arc::new(PPr::default())), ..Paragraph::empty(crate::model::ParaId(u32::MAX)) };
        let mut tiny = LDoc::empty(cx.ldoc.view);
        tiny.theme = cx.ldoc.theme; // wave 7 (B, gate-O3)
        tiny.runs.push(RunSrc::Synth(Box::new(para.runs.first().cloned().unwrap_or_default())));
        tiny.paras.push(LPara {
            src: ParaSrc::Model { para: &para, id: para.id },
            ppr: None,
            props: None,
            runs: vec![RunKey(0)],
            rev_joins: Vec::new(),
            flags: ParaFlags::default(),
            frame_carry: None,
            story: crate::model::StoryRef::Body,
            path: crate::model::BlockPath::root(0),
        });
        let mut tcx = with_ldoc!(cx, &tiny);
        let np = prepare_paragraph(&mut tcx, self, LParaId(0), &ParaEnv { numbering: Some(false), ..ParaEnv::default() })?;
        let line = LineBreaker::new(&np, None).next(&mut tcx, &np, plain_frame(0.0, 20000.0))?;
        let x = col_x - ln.distance - line.width;
        let at = self.ps(cur)?.body.len();
        let mut body = std::mem::take(&mut self.ps_mut(cur)?.body);
        let r = crate::paint::paint_line(
            &mut tcx,
            &np,
            &line,
            crate::paint::LinePlacement { frame_x: x, top: baseline - line.baseline, hf: false },
            &mut body,
        );
        for k in at..body.len() {
            if matches!(body.list.items.get(k), Some(Item::Glyphs { .. }))
                && let Some(s) = body.side.get_mut(k)
            {
                let lb = s.glyph.and_then(|g| g.line_box);
                s.glyph = Some(GlyphMeta { line_box: lb, line_num: true });
            }
        }
        self.ps_mut(cur)?.body = body;
        r
    }

    /// `paintBox(out, p, x, width, top, bottom, prev, at, groupedNext, page)` (engine.ts:1687):
    /// the paragraph's shading/borders, inserted at `at` (before the text already painted).
    #[expect(clippy::too_many_arguments, reason = "the TS signature")]
    pub(super) fn paint_box(
        &mut self,
        cx: &mut Cx<'_, '_>,
        out: &mut PassItems,
        p: &PreparedPara,
        x: f64,
        width: f64,
        mut top: f64,
        bottom: f64,
        prev: Option<&PrevPara>,
        at: usize,
        grouped_next: bool,
        page: Option<ContainerId>,
    ) -> LResult<()> {
        let has_fill = word::shading_fill_with(p.ppr.shd.as_deref(), cx.ldoc.theme, cx.opts.tint_rule()).is_some_and(|f| !f.is_empty());
        self.last_box = Some(LastBox { bottom, item: at, page });
        if p.ppr.p_bdr.is_none() && !has_fill {
            return Ok(());
        }
        let key = bdr_key(&p.ppr);
        let grouped = prev.is_some_and(|pv| pv.p_bdr_key.is_some() && same_key(pv.p_bdr_key.as_ref(), key.as_ref()));
        // the gap below a paragraph shaded the same way: its space after in its fill, the rest in this one's
        let shade = prev.filter(|_| has_fill).and_then(|pv| Some((pv, pv.shade.as_ref()?))).filter(|(pv, s)| {
            (grouped || (!pv.p_bdr && p.ppr.p_bdr.is_none()))
                && s.page == page
                && s.bottom < top
                && s.ind == [p.ind_left, p.ind_right, p.first_line]
        });
        let gap = shade.map(|(pv, s)| {
            let after = if pv.contextual && pv.style_id == p.style_id { 0.0 } else { pv.after };
            (s.item, s.bottom, jm::min(top, s.bottom + after))
        });
        let mut fill_top = None;
        if let Some((item, from, to)) = gap
            && let Some(Item::Rect { y, h, .. }) = out.list.items.get_mut(item)
            && (*y + *h - from).abs() < 0.01
        {
            *h = to - *y;
            top = from;
            fill_top = Some(to);
        }
        // in a group the box starts at the foot of the one before: the sides run through the gap
        if grouped
            && let Some(pv) = prev
            && let Some(bb) = pv.box_bottom.get()
            && pv.box_page == page
            && bb < top
        {
            top = bb;
        }
        let left = x + p.ind_left + jm::min(0.0, p.first_line);
        let right = x + width - p.ind_right;
        let mut bx = PassItems::new();
        crate::paint::paint_para_box(
            cx,
            &mut bx,
            p,
            p.ppr.p_bdr.as_deref(),
            left,
            right,
            top,
            bottom,
            !grouped,
            !grouped_next,
            grouped,
            fill_top,
        )?;
        splice_items(out, at, &bx)
    }

    /// `placeParagraph(para0, ref, blockIdx, g)` (engine.ts:1743).
    pub(crate) fn place_paragraph(&mut self, cx: &mut Cx<'_, '_>, para0: LParaId, block_idx: usize, gi: u32) -> LResult<()> {
        let r = self.place_paragraph_inner(cx, para0, block_idx, gi);
        self.kl_col_to_page = false; // wave 7c (W, item 6): only within the paragraph
        r
    }

    /// The body of [`Engine::place_paragraph`] (wave 7c, W: split so the keepLines column flag resets on every exit).
    #[expect(clippy::too_many_lines, reason = "one TS method, ported as one")]
    fn place_paragraph_inner(&mut self, cx: &mut Cx<'_, '_>, para0: LParaId, block_idx: usize, gi: u32) -> LResult<()> {
        let g = self.geom(gi)?.clone();
        let bi = f64::from(u32::try_from(block_idx).map_err(|_| LayoutError::Limit(LimitKind::Capacity))?);
        let fmt = cx.ldoc.view.formatting();
        let settings = &fmt.settings;
        let compat = cx.ldoc.compat_mode(); // wave 7c (W, item 2)
        // a frame: out of the flow (the box goes with the anchor paragraph; without an anchor it
        // stays here — liftFrames, F7b)
        if let Some(lp) = cx.ldoc.para(para0)
            && lp.flags.has(ParaFlags::FRAME_SKIP)
        {
            if let Some(carry) = lp.frame_carry {
                let fr = self.col_frame()?;
                let cur = self.cur_ix()?;
                let y = self.y;
                self.place_float(cx, carry, cur, fr.x, fr.w, y, None, 0.0, None, None)?;
            }
            return Ok(());
        }
        // (the paragraph object's own fields: a copy, like the endnote separator, has no model
        // fields of its own — F7c)
        let (p0_ppr, p0_props) = {
            let (a, b, _, _) = fields_of(cx.ldoc, &PSrc::Doc(para0))?;
            (a, b)
        };
        let next_block = self.block_at(cx, block_idx + 1);
        let next_is_para = matches!(next_block, Some(LBlock::Paragraph(_)));
        let mark_gone = self.ctx.rev.mark_gone(&p0_props);
        // a deleted mark (revision): the text goes to the next paragraph, which keeps ITS
        // properties; the deleted one's number does not count (oracle delmark)
        if mark_gone && self.pending_join.is_none() && bi < g.blocks.1 && next_is_para {
            let runs = cx.ldoc.para(para0).map(|p| p.runs.clone()).unwrap_or_default();
            self.pending_del.get_or_insert_with(Vec::new).extend(runs);
            return Ok(());
        }
        if mark_gone && self.no_shown_runs(cx, para0) && self.pending_join.is_none() && self.pending_del.is_none() {
            return Ok(());
        }
        let join = self.pending_join.take();
        let cur0 = self.cur_ix()?;
        let env = ParaEnv { field: Some(FieldSource::Page), ..ParaEnv::default() };
        let merged = match self.pending_del.take() {
            Some(carried) => self.join_deleted(cx, carried, 0, para0)?,
            None => PSrc::Doc(para0),
        };
        let para = match &join {
            Some(j) => self.join_hidden(cx, j, &merged, &env)?,
            None => merged,
        };
        // the `fieldValue(this.cur, blockIdx)` closure of `env`
        self.field_at = Some((cur0, i64::from(u32::try_from(block_idx).unwrap_or(u32::MAX))));
        let penv = if join.is_some() { ParaEnv { numbering: Some(false), ..env.clone() } } else { env.clone() };
        let mut p = self.prepare(cx, &para, &penv)?;
        if let Some(j) = &join {
            attach_marker(&mut p, j.marker.clone(), &j.marker_styles);
        }
        // a numbered heading (style Heading N): the chapter number of the PAGE field
        if let (Some(ch), Some(sid)) = (p.marker.as_ref().and_then(|m| m.chapter.as_ref()), p.style_id.as_deref())
            && let Some(lv) = fmt.styles.styles.get(sid).and_then(|s| s.name.as_deref()).and_then(heading_level)
        {
            let r = self.flow_ref(block_idx);
            self.found.heading_marks.insert(r.to_ts().into(), (lv, ch.clone()));
        }
        // a heading ("heading N" style) laid out: SEQ \s n of the following paragraphs resets
        let hl = heading_style_level_of(cx, &p0_props, p0_ppr.as_deref());
        if hl > 0.0 {
            self.ctx.flow.heads.push(hl);
        }
        // hidden text (oracle hidden): a hidden-mark paragraph without visible content takes
        // nothing; with visible content it joins the next one (joinHidden)
        let mark_hidden = p.styles.get(p.mark_style.0 as usize).is_some_and(|s| s.hidden);
        if mark_hidden && bi < g.blocks.1 {
            if p.glyphs.is_empty() {
                return Ok(());
            }
            if next_is_para {
                let (marker, marker_styles) = detach_marker(&mut p);
                self.pending_join = Some(HiddenJoin { para, marker, marker_styles });
                return Ok(());
            }
        }
        // an EMPTY paragraph that only carries the break to a CONTINUOUS section: no height and
        // no spacing of its own, but it separates its neighbours (oracle colbreak, cb-emptysect-*)
        // (`this.geoms[g.index + 1]`: the section geometries only — the endnote flows' copies come
        // after them, F7c)
        let next_geom = self.geoms.get(g.index as usize + 1).filter(|_| g.index + 1 < self.sect_geoms);
        let prev_is_para = block_idx.checked_sub(1).and_then(|i| self.block_at(cx, i)).is_some_and(|b| matches!(b, LBlock::Paragraph(_)));
        // (wave 7c, V, fix round 2: not in Word's Draft/Outline, where that paragraph's one line is the section-break line)
        if js_eq(bi, g.blocks.1)
            && p.glyphs.is_empty()
            && !cx.opts.view.word_break_lines()
            && self.en_flow.is_none()
            && next_geom.is_some_and(|n| &*n.kind == "continuous")
            && (prev_is_para || compat < 15.0)
        {
            let sb = if p.before_auto { 280.0 } else { p.space_before };
            let sa = after_of(&p);
            if let Some(prev) = &self.prev
                && !self.at_top
            {
                self.y += jm::max(0.0, self.collapse(cx, prev.after, sb) - sb);
            }
            self.prev = Some(PrevPara { after: 0.0, after_auto: false, contextual: false, ..PrevPara::default() });
            // the next section in several columns: the column's first paragraph takes the whole
            // "before" (corpus t70)
            self.sect_gap_after = if next_geom.map_or(1, |n| n.cols.len()) > 1 { None } else { Some(sa) };
            return Ok(());
        }
        // the document's FINAL mark hidden and without visible content takes nothing either
        if mark_hidden && p.glyphs.is_empty() && js_eq(bi, self.story_len(cx) - 1.0) && !self.at_top {
            return Ok(());
        }
        // a paragraph that STARTS with a page break: Word takes the whole paragraph to the next
        // page; the break leaves no line on the page above (oracle tocref-pbstart)
        if p.glyphs.first().is_some_and(|gl| gl.kind == GlyphKind::Pb) && p.glyphs.len() > 1 {
            let last_after = self.prev.as_ref().map_or(0.0, |pv| pv.after);
            p.glyphs.remove(0);
            let cg = self.cur_ps()?.geom;
            self.new_page(cx, cg, "nextPage")?;
            // WordCraft study (page, A15; Word 16.0.20527): in mode 15 the text starts the new page with no space before,
            // as at any page top (also the document's first paragraph); modes ≤ 14 keep `before − previous after`
            if compat < 15.0 || cx.opts.ts_page_break_keeps_space_before {
                self.top_gap_prev_after = Some(last_after);
            } else {
                self.first_in_doc = false;
            }
        }
        // a numbered paragraph with only the page break: Word draws no number (oracle numpgbr)
        if p.marker.is_some()
            && p.glyphs.len() == 1
            && p.glyphs.first().is_some_and(|gl| gl.kind == GlyphKind::Pb)
            && !(compat < 15.0 && settings.compat.get("splitPgBreakAndParaMark") == Some(&true))
        {
            p.marker = None;
        }
        // page break before (space before at the top: dropped in mode 15, kept in ≤ 14)
        // wave 7c (V): the editor's continuous views keep the break inside their one sheet (as the TS and Word's Draft)
        if p.page_break_before && !self.at_top && !cx.opts.view.is_continuous() {
            let last_after = self.prev.as_ref().map_or(0.0, |pv| pv.after);
            let cg = self.cur_ps()?.geom;
            self.new_page(cx, cg, "nextPage")?;
            if compat < 15.0 {
                self.top_gap_prev_after = Some(last_after);
            }
        }
        // WordCraft study (page, B11; b11x-push2): a paragraph that the float pinned before it pushed off its page starts
        // the next column/page (as a page break before) and places its floats as usual
        if !cx.opts.ts_float_no_reflow
            && self.en_blocks.is_none()
            && !self.at_top
            && !cx.opts.view.is_continuous()
            && cx.input.anchor_pushed.contains(&u32::try_from(block_idx).unwrap_or(u32::MAX))
        {
            let last_after = self.prev.as_ref().map_or(0.0, |pv| pv.after);
            self.break_column(cx)?;
            if compat < 15.0 {
                self.top_gap_prev_after = Some(last_after);
            }
        }
        // WordCraft study (page): mirrorIndents — the indents swap on the pages Word mirrors (re-applied per page below)
        let mi_orig = (p.ind_left, p.ind_right);
        let mut mi_on = false;
        if self.mirror_here(cx, &p)? {
            mirror_indents(&mut p, mi_orig, true);
            mi_on = true;
        }
        // keepNext / keepLines: decided before placing the first line
        let frame_base = self.col_frame()?;
        let mut before = if p.before_auto { if self.first_in_doc { 0.0 } else { 280.0 } } else { p.space_before };
        let mut prev_after = self.prev.as_ref().map_or(0.0, |pv| pv.after);
        // the previous one's "after" that ITS contextual spacing dropped: this one's "before" is
        // worth only what exceeds it (oracle ctxmark)
        let mut ctx_after: Option<f64> = None;
        if let Some(prev) = &self.prev
            && prev.style_id == p.style_id
        {
            if prev.contextual {
                ctx_after = Some(prev_after);
                prev_after = 0.0;
            }
            if p.contextual {
                before = 0.0;
            }
        }
        // automatic ("HTML") spacing between items of the same list: zero (oracle autosplist)
        let list = self.list_of(cx, &p).filter(|l| !l.is_empty());
        if let (Some(l), Some(prev)) = (&list, &self.prev)
            && prev.list.as_deref() == Some(&**l)
        {
            if p.before_auto {
                before = 0.0;
            }
            if prev.after_auto {
                prev_after = 0.0;
            }
        }
        // top of page: space before dropped, except for the document's first paragraph and after
        // a section break / a break at the paragraph start (oracle tocref-sectgap)
        let mut gap = self.collapse(cx, prev_after, before);
        if let Some(ca) = ctx_after {
            gap = jm::max(0.0, self.collapse(cx, ca, before) - ca);
        }
        if let Some(sga) = self.sect_gap_after.take() {
            gap = jm::max(0.0, self.collapse(cx, sga, before) - sga);
        }
        let keep_after = self.top_gap_prev_after.take();
        if self.at_top && !self.first_in_doc {
            gap = match keep_after {
                Some(ka) => jm::max(0.0, self.collapse(cx, ka, before) - ka),
                None => 0.0,
            };
        }
        // keepNext without keepLines (mode 15): from this line on the paragraph goes down with
        // the next one
        let mut tail_at: i64 = -1;
        if p.keep_lines || p.keep_next {
            let ls = self.paragraph_lines(cx, &p, frame_base.w)?;
            let last_l = ls.last().ok_or(LayoutError::Internal("placeParagraph: no line"))?;
            let full_h = ls.iter().fold(Self::border_top_extent(&p, None) + Self::border_bottom_extent(&p, false), |a, l| a + l.height);
            // the line that closes the block need only fit to its text (oracle keepfit)
            let closed_h = full_h - last_l.height + Self::closing_fit(&p, last_l);
            let need = gap + if p.keep_next { full_h + self.next_block_lead(cx, block_idx, &g, frame_base.w)? } else { closed_h };
            let ps = self.cur_ps()?;
            let full = ps.body_bottom - self.col_top;
            let avail = ps.body_bottom - self.y;
            // wave 7c (W, item 6; oracle keeptall): Word moves a keepLines paragraph that does not fit what is left even
            // when it is taller than a page (it then splits from the top of the next page); the frozen TS moves it only
            // when it fits a whole page (`ts_keep_lines_within_page`). keepNext alone keeps the TS rule (measured equal).
            let fits_or_word = need <= full || (p.keep_lines && !cx.opts.ts_keep_lines_within_page);
            // and in mode 15, in a section of several columns, such a paragraph taller than the column goes to the next
            // PAGE and each of its columns ends with a page break (at the top of a page too; mode 14 moves it to the next
            // column: oracle keeptall kt-kl70-cols, the probes of the record)
            if p.keep_lines && need > full && compat >= 15.0 && !cx.opts.ts_keep_lines_within_page && self.page_cols()?.len() > 1 {
                self.kl_col_to_page = true;
            }
            if need > avail && fits_or_word && !self.at_top {
                // keepNext WITHOUT keepLines (oracle keepsplit): a paragraph that does not fit whole
                // splits as usual; if it fits and only the next one's start does not, in mode 15
                // only its last lines go down
                if !p.keep_lines && gap + closed_h > avail {
                    // splits as usual
                } else if !p.keep_lines && compat >= 15.0 && ls.len() > 1 {
                    let n = ls.len();
                    let m = if widow_on(&p) { if n >= 4 { 2 } else { n } } else { 1 };
                    if m >= n {
                        self.break_column(cx)?;
                        gap = 0.0;
                    } else {
                        tail_at = i64::try_from(n - m).unwrap_or(i64::MAX);
                    }
                } else {
                    self.break_column(cx)?;
                    gap = 0.0;
                }
            }
        }
        let y_pre = self.y;
        let gap_in = if !self.at_top || self.first_in_doc || keep_after.is_some() { gap } else { 0.0 };
        self.y += gap_in;
        // the page top under a header/footer float of modes ≤ 14: the paragraph goes below it from
        // ITS top (before the "before") and the "before" holds there (oracle hff14wrap)
        if self.at_top && gap_in > 0.0 && self.cur_ps()?.floats.iter().any(|f| f.body_only) {
            let fr = self.col_frame()?;
            let lh = super::floats::mark_line_h(cx, &p)?;
            let cur = self.cur_ix()?;
            let f0 = self.wrap_frame(&Self::para_wrap(&p, fr.w), fr.x, y_pre, gap_in + lh, cur)?;
            if let Some(s) = f0.skip_to.get()
                && s > y_pre
            {
                self.y = jm::max(self.y, s + gap_in);
            }
        }
        // the paragraph top for objects relative to it: the end of the previous one's "after"
        let para_ref = y_pre + jm::min(prev_after, gap_in);
        let self_gap = gap_in - jm::min(prev_after, gap_in);
        // a floating table's anchor: if the table pushes it down, the space before holds again
        // there (oracle ftable2)
        let ft_gap = if self.float_table_gap && !self.at_top {
            gap
        } else if self.carry_anchor_gap {
            before
        } else {
            0.0
        };
        self.float_table_gap = false;
        self.carry_anchor_gap = false;
        self.first_in_doc = false;

        let mut br = LineBreaker::new(&p, self.grid_for(&p));
        let grouped_next = bi + 1.0 <= g.blocks.1 && self.groups_with_next(cx, &p, next_block, &ParaEnv::default())?;
        let widow = widow_on(&p);
        let rf = self.flow_ref(block_idx);
        let mut pfmt =
            Arc::new(LineParaFormat { left: p.ind_left, right: p.ind_right, first_line: p.first_line, tabs: p.tabs.clone().into() });
        // the lines placed on the current page (moved for widows/orphans)
        let mut frag: Vec<FragLine> = Vec::new();
        let mut frag_top = self.y;
        // (WordCraft study, page, B10: the top of the paragraph's part in each page/column it reaches)
        let mut part_tops: Vec<(crate::keys::PageIx, u32, f64, f64, f64)> = Vec::new();
        // the current fragment holds the paragraph's first line
        let mut frag_has_first = true;
        let prev_top = Self::border_top_extent(&p, self.prev.as_ref());
        self.y += prev_top;
        let mut first = true;
        let mut line_no: i64 = 0;
        let tail_ps = self.cur_ix()?;
        // where the first line went: the objects anchored in the paragraph go to THAT page (not
        // the last line's — a paragraph with a page break at its end)
        let mut anchor_at = self.anchor_here(Some(para_ref))?;
        let mut early = self.early_floats(cx, &p, anchor_at.ps, anchor_at.x, anchor_at.w, self.y, None, Some(para_ref))?;
        // a wrapping object relative to the paragraph would pass the bottom margin: Word LIFTS it to
        // the margin if it then does not cross the paragraph's own lines; else the paragraph goes
        // down with it to the next page/column (oracle selffloat)
        let body_bottom0 = self.cur_ps()?.body_bottom;
        let over: Vec<f64> = early
            .iter()
            .filter(|e| {
                let a = crate::paint::model_run(cx.ldoc, e.run).and_then(super::floats::float_anchor);
                super::floats::follows_text(a) && e.obj.y + e.obj.h > body_bottom0 + 0.5
            })
            .map(|e| e.obj.h)
            .collect();
        if !self.at_top && !over.is_empty() {
            let para_bottom = self.y + self.paragraph_height(cx, &p, frame_base.w)?;
            let lift = over.iter().all(|h| body_bottom0 - h >= para_bottom - 0.5);
            for e in &early {
                self.unplace_float(e)?;
            }
            if lift {
                // (the other objects keep measuring from the top before the "before" — oracle liftref)
                let a = self.anchor_here(None)?;
                early = self.early_floats(cx, &p, a.ps, a.x, a.w, self.y, Some(body_bottom0), Some(para_ref))?;
            } else {
                self.break_column(cx)?;
                self.y += Self::border_top_extent(&p, self.prev.as_ref());
                anchor_at = self.anchor_here(None)?;
                early = self.early_floats(cx, &p, anchor_at.ps, anchor_at.x, anchor_at.w, self.y, None, None)?;
            }
        }
        let mut early_at = (self.cur_ix()?, self.col_frame()?.x);
        let early_runs: Vec<RunKey> = early.iter().map(|e| e.run).collect();
        // an EMPTY paragraph carrying the section break does not go to the next page: it hangs
        // below the margin (oracle sectfit)
        let n_sections = cx.ldoc.view.sections().len();
        let hangs = js_eq(bi, g.blocks.1)
            && (g.index as usize) < n_sections.saturating_sub(1)
            && p.glyphs.iter().all(|gl| gl.kind == GlyphKind::Obj && js_eq(gl.adv, 0.0));
        let mark_h = super::floats::mark_line_h(cx, &p)?;
        let mut last_line: Option<Line>;
        loop {
            // (WordCraft study, page: mirrorIndents after a page change)
            let mi_want = self.mirror_here(cx, &p)?;
            if mi_want != mi_on {
                mirror_indents(&mut p, mi_orig, mi_want);
                mi_on = mi_want;
                pfmt = Arc::new(LineParaFormat {
                    left: p.ind_left,
                    right: p.ind_right,
                    first_line: p.first_line,
                    tabs: p.tabs.clone().into(),
                });
            }
            let y0 = self.y;
            let mut frame = self.frame_here(&p, mark_h)?;
            // pushed below a float: the "before" holds again there — a floating table's anchor's
            // whole; else the part of the gap INSIDE the paragraph (oracles ftable2, ftaftdist)
            let push_gap = if ft_gap > 0.0 { ft_gap } else { self_gap };
            if first && push_gap > 0.0 && self.y > y0 {
                self.y += push_gap;
                frame = self.frame_here(&p, mark_h)?;
            }
            let mut mark = br.mark();
            let (mut seg_k, sf) = Self::pick_seg(&br, &p, &frame);
            let mut line = br.next(cx, &p, sf)?;
            let has_floats = !self.cur_ps()?.floats.is_empty();
            // the line's text taller than the estimate (the mark's font) crosses a float the
            // estimated height did not: it goes below it (oracle ftable2); narrower: the line narrows
            // (oracle tallwrap)
            let text_h = jm::min(line.height, line.baseline + line.desc);
            if has_floats && text_h > mark_h + 1.0 {
                let fr = self.col_frame()?;
                let cur = self.cur_ix()?;
                let f2 = self.wrap_frame(&Self::para_wrap(&p, fr.w), fr.x, self.y, text_h, cur)?;
                if let Some(s) = f2.skip_to.get()
                    && s > self.y
                {
                    self.y = s + if first { self_gap } else { 0.0 };
                    frame = self.frame_here(&p, mark_h)?;
                    br.reset(mark);
                    let (k, sf) = Self::pick_seg(&br, &p, &frame);
                    seg_k = k;
                    line = br.next(cx, &p, sf)?;
                } else if super::floats::narrower(&f2, &frame) {
                    frame = f2;
                    br.reset(mark);
                    let (k, sf) = Self::pick_seg(&br, &p, &frame);
                    seg_k = k;
                    line = br.next(cx, &p, sf)?;
                }
            }
            // text LOWER than the mark: the jump below the float was by the mark's height; if the
            // real line fits above it, it stays there (oracle liftref, lr-mark11)
            if has_floats && self.y > y0 + 0.5 {
                let text_h2 = jm::min(line.height, line.baseline + line.desc);
                if text_h2 < mark_h - 1.0 {
                    let fr = self.col_frame()?;
                    let cur = self.cur_ix()?;
                    let f0 = self.wrap_frame(&Self::para_wrap(&p, fr.w), fr.x, y0, text_h2, cur)?;
                    if !f0.skip_to.is_some() && !super::floats::narrower(&f0, &frame) {
                        let yb = self.y;
                        self.y = y0;
                        br.reset(mark);
                        let (k0, sf0) = Self::pick_seg(&br, &p, &f0);
                        let line0 = br.next(cx, &p, sf0)?;
                        if jm::min(line0.height, line0.baseline + line0.desc) <= text_h2 + 0.5 {
                            frame = f0;
                            seg_k = k0;
                            line = line0;
                        } else {
                            self.y = yb;
                            br.reset(mark);
                            let (k, sf) = Self::pick_seg(&br, &p, &frame);
                            seg_k = k;
                            line = br.next(cx, &p, sf)?;
                        }
                    }
                }
            }
            // a word that does not fit the gap beside a float: Word does not split it by character —
            // the line goes below it (oracle gapind, gi-*-r0) — in mode 15 only: modes ≤ 14 split the word by characters
            // into the strip (WordCraft study, tables, B15 rule B; measured `oracle_wc/cellclamp` fw-body-*-c14)
            if has_floats
                && (compat >= 15.0 || cx.opts.ts_gap_word_any_mode)
                && !line.last
                && line.end > line.start
                && (line.end as usize) < p.glyphs.len()
            {
                let fr = self.col_frame()?;
                let narrowed = frame.left > p.ind_left + 0.5 || frame.right < fr.w - p.ind_right - 0.5;
                let word = |g: &crate::para::Glyph| {
                    g.kind == GlyphKind::Char
                        && !g.ch.units.get(..usize::from(g.ch.len)).unwrap_or(&[]).iter().any(|&u| uo_text::space::is_space(u))
                };
                let g0 = p.glyphs.get(line.end as usize - 1);
                let g1 = p.glyphs.get(line.end as usize);
                let last_auto = line.placed.last().is_some_and(|t| matches!(t.g, crate::lines::GlyphSrc::AutoHyphen(_)));
                if narrowed
                    && g0.is_some_and(|g| word(g) && !g.flags.has(crate::para::GlyphFlags::BREAK_AFTER))
                    && g1.is_some_and(word)
                    && !last_auto
                {
                    let below = self.below_wrapping(jm::max(mark_h, line.height))?;
                    if below < f64::INFINITY && below > self.y {
                        self.y = below;
                        frame = self.frame_here(&p, mark_h)?;
                        br.reset(mark);
                        let (k, sf) = Self::pick_seg(&br, &p, &frame);
                        seg_k = k;
                        line = br.next(cx, &p, sf)?;
                    }
                }
            }
            // a tab opening the line in the gap with its stop past it: the line goes below the float
            // (oracle tabgap)
            if line.gap_tab == Some(crate::lines::GapTab::Start) && has_floats {
                let below = self.below_wrapping(jm::max(mark_h, line.height))?;
                if below < f64::INFINITY && below > self.y {
                    self.y = below;
                    frame = self.frame_here(&p, mark_h)?;
                    br.reset(mark);
                    let (k, sf) = Self::pick_seg(&br, &p, &frame);
                    seg_k = k;
                    line = br.next(cx, &p, sf)?;
                }
            }
            // modes < 15: the paragraph's last line stays above/beside a float only if the WHOLE
            // line plus the "after" stay off it; else it goes down (oracle ftafter)
            if has_floats && line.last && compat < 15.0 {
                let aft = after_of(&p);
                if aft > 0.0 {
                    let fr = self.col_frame()?;
                    let cur = self.cur_ix()?;
                    let f3 = self.wrap_frame(&Self::para_wrap(&p, fr.w), fr.x, self.y, line.height + aft, cur)?;
                    if let Some(s) = f3.skip_to.get()
                        && s > self.y
                    {
                        self.y = s + if first { self_gap } else { 0.0 };
                        frame = self.frame_here(&p, mark_h)?;
                        br.reset(mark);
                        let (k, sf) = Self::pick_seg(&br, &p, &frame);
                        seg_k = k;
                        line = br.next(cx, &p, sf)?;
                    }
                }
            }
            let mut page_changed = false;
            let mut rebreak = false; // the widow/orphan move: the moved lines are broken again in the new frame
            // the NEW notes of the line and the room they need (F7c)
            let mut note_need = self.note_need(cx, &p, &line)?;
            // a line with only the page break and more content after it: no height in the test —
            // the break stays on this page (oracle pbfit)
            let break_only = line.break_after == Some(BreakKind::Page)
                && !line.last
                && line.placed.iter().all(|pg| glyph_of(&p, pg.g).is_some_and(|gl| gl.kind == GlyphKind::Pb));
            let fit_h = if break_only {
                0.0
            } else if matches!(p.line_rule, LineRule::Exact | LineRule::AtLeast) {
                line.height
            } else {
                jm::min(line.height, line.baseline + line.desc)
            };
            let body_bottom = self.cur_ps()?.body_bottom;
            // a new note that does not fit whole: its beginning stays with the line (oracle fncont)
            let nfit = super::notes::note_line_fit(&p, &line);
            let mut note_cut: Option<super::notes::NoteCut> = None;
            if note_need.1 > 0.0
                && !self.at_top
                && !hangs
                && self.y + nfit > body_bottom - note_need.1 + 0.05
                && self.y + nfit <= body_bottom + 0.05
            {
                note_cut = self.note_partial(cx, &note_need.0, self.y + nfit)?;
            }
            if line_no == tail_at && self.cur == Some(tail_ps) && !frag.is_empty() && !self.at_top {
                // keepNext: the last lines go down with the next one's start (oracle keepsplit)
                self.flush_frag(cx, &p, &rf, &pfmt, &mut frag, frag_top, false, grouped_next)?;
                frag_has_first = false;
                self.break_column(cx)?;
                frag_top = self.y;
                self.note_part_top(&mut part_tops, frag_top)?;
                page_changed = true;
            // (no tolerance: 0.21 tw past the margin already goes down — oracle bodyfit)
            } else if note_cut.is_none()
                && self.y + if note_need.1 > 0.0 { nfit } else { fit_h } > body_bottom - note_need.1 + 0.05
                && !self.at_top
                && !hangs
            {
                // it does not fit: widows/orphans
                let placed_here = frag.len();
                let mut moved: Vec<FragLine> = Vec::new();
                if widow && placed_here == 1 && frag_has_first && !first {
                    // orphan: the first line does not stay alone at the page end
                    if let Some(f) = frag.pop() {
                        moved.push(f);
                    }
                } else if widow && line.last && placed_here >= 2 {
                    // widow: the last line does not go alone to the next page
                    if let Some(f) = frag.pop() {
                        moved.push(f);
                    }
                    // …and if that leaves the first line alone (a 3-line paragraph), all go down
                    if frag.len() == 1
                        && frag_has_first
                        && let Some(f) = frag.pop()
                    {
                        moved.insert(0, f);
                    }
                }
                // Word (mode 15; `hyphpara`, `hyphword`): the page does not end with an automatic hyphen — the line goes
                // down with the rest, ONCE (the line then last may end with one) and not leaving the first line alone
                let hyphen =
                    frag.last().is_some_and(|f| f.line.placed.last().is_some_and(|q| matches!(q.g, crate::lines::GlyphSrc::AutoHyphen(_))));
                if hyphen
                    && compat >= 15.0
                    && !cx.opts.ts_text_rules
                    && (frag.len() > 1 || (frag_has_first && frag_top > self.cur_ps()?.body_top + 0.5))
                {
                    moved.splice(0..0, frag.pop());
                    if widow && frag.len() == 1 && frag_has_first {
                        moved.splice(0..0, frag.pop());
                    }
                }
                // all went down: the first line stays in the fragment (now on the new page)
                let all_moved = frag_has_first && frag.is_empty();
                self.flush_frag(cx, &p, &rf, &pfmt, &mut frag, frag_top, false, grouped_next)?;
                frag_has_first = all_moved;
                self.break_column(cx)?;
                frag_top = self.y;
                self.note_part_top(&mut part_tops, frag_top)?;
                if all_moved {
                    anchor_at = self.anchor_here(None)?;
                }
                // the moved lines were broken in the old page's frame (wrapped around its objects): Word breaks them again
                // in the new one's (corpus t205, measured 2026-12-14: a first line narrowed by a footer float on the old
                // page is full width on the new one) — from the first moved line's mark, the current line redone below
                let first_mark = moved.first().and_then(|m| m.mark);
                if let Some(m0) = first_mark.filter(|_| moved.iter().all(|m| m.mark.is_some())) {
                    mark = m0;
                    rebreak = true;
                } else {
                    for m in moved {
                        let fx = self.col_frame()?.x;
                        let h = m.line.height;
                        frag.push(FragLine { line: m.line, y: self.y, frame_x: fx, mark: m.mark });
                        self.y += h;
                    }
                }
                page_changed = true;
            }
            if first {
                // the first line went to another page/column: the floats go along
                let here = (self.cur_ix()?, self.col_frame()?.x);
                if !early.is_empty() && (early_at.0 != here.0 || !js_eq(early_at.1, here.1)) {
                    for e in &early {
                        self.unplace_float(e)?;
                    }
                    let a = self.anchor_here(None)?;
                    early = self.early_floats(cx, &p, a.ps, a.x, a.w, self.y, None, None)?;
                    early_at = here;
                }
                // the first line pushed below a float (table or figure) on the SAME page: the
                // paragraph's objects keep measuring from where it began (oracle ftanchor); pushed past
                // the page foot, from there (corpus t20)
                let cur = self.cur_ix()?;
                if anchor_at.ps != cur || self.y <= anchor_at.top + 0.5 || self.y > self.cur_ps()?.body_bottom {
                    anchor_at = self.anchor_here(None)?;
                }
            }
            if page_changed {
                // the line was broken in the previous page's frame (wrap around objects): redone in
                // the new one's
                let y_top = self.y;
                // (WordCraft study, page: mirrorIndents on the new page)
                let mi_want = self.mirror_here(cx, &p)?;
                if mi_want != mi_on {
                    mirror_indents(&mut p, mi_orig, mi_want);
                    mi_on = mi_want;
                    pfmt = Arc::new(LineParaFormat {
                        left: p.ind_left,
                        right: p.ind_right,
                        first_line: p.first_line,
                        tabs: p.tabs.clone().into(),
                    });
                }
                let mut nf = self.frame_here(&p, mark_h)?;
                // the first line pushed below a float at the new page's top: the "before" holds
                // there, as on the same page (oracle hff14wrap)
                if first && frag_has_first && frag.is_empty() && push_gap > 0.0 && self.y > y_top + 0.01 {
                    self.y += push_gap;
                    nf = self.frame_here(&p, mark_h)?;
                }
                // w:consecutiveHyphenLimit counts the lines of ONE page (Word)
                let recount = !cx.opts.ts_text_rules && br.hyphen_limit_reached(&cx.ldoc.view.formatting().settings, &mark);
                if recount
                    || rebreak
                    || !js_eq(nf.left, frame.left)
                    || !js_eq(nf.right, frame.right)
                    || nf.segs.is_some()
                    || frame.segs.is_some()
                {
                    br.reset(mark);
                    if !cx.opts.ts_text_rules {
                        br.new_page();
                    }
                    frame = nf;
                    let (k, sf) = Self::pick_seg(&br, &p, &frame);
                    seg_k = k;
                    line = br.next(cx, &p, sf)?;
                    note_need = self.note_need(cx, &p, &line)?;
                }
                if !cx.opts.ts_text_rules {
                    br.first_on_page();
                }
            }
            if !note_need.0.is_empty() {
                self.reserve_notes(cx, &note_need.0, if page_changed { None } else { note_cut.as_ref() })?;
            }
            let fx = self.col_frame()?.x;
            let mut line_h = line.height;
            frag.push(FragLine { line: line.clone(), y: self.y, frame_x: fx, mark: Some(mark) });
            // the other gaps of the same line (an object in the middle: text on both sides)
            let y_line = self.y;
            let last = {
                let frag_ref = &mut frag;
                let line_h_ref = &mut line_h;
                let eng: &mut Engine = self;
                let pp = &p;
                let mut put = |cx: &mut Cx<'_, '_>, l: &Line| -> LResult<()> {
                    let nn = eng.note_need(cx, pp, l)?;
                    if !nn.0.is_empty() {
                        eng.reserve_notes(cx, &nn.0, None)?;
                    }
                    let fx = eng.col_frame()?.x;
                    frag_ref.push(FragLine { line: l.clone(), y: y_line, frame_x: fx, mark: None });
                    *line_h_ref = jm::max(*line_h_ref, l.height);
                    Ok(())
                };
                Self::more_segs(cx, &mut br, pp, &frame, seg_k, line, &mut put)?
            };
            self.y += line_h;
            self.at_top = false;
            first = false;
            line_no += 1;
            // a line break w:clear: the next line starts below the wrapping floats that reach this
            // height (oracle brclear)
            if last.clear {
                for _ in 0..8 {
                    let yy = self.y;
                    let below: Vec<f64> = self
                        .cur_ps()?
                        .floats
                        .iter()
                        .filter(|f| &*f.wrap != "none" && f.y - f.dist_t < yy && f.y + f.h + f.dist_b > yy)
                        .map(|f| f.y + f.h + f.dist_b)
                        .collect();
                    if below.is_empty() {
                        break;
                    }
                    self.y = jm::max_n(&below);
                }
            }
            // wave 7c (V): the editor's continuous views (one sheet): a page or column break does not leave it (Word's Draft,
            // Outline and Web views and the frozen TS show the text after it on the next line)
            let brk = if cx.opts.view.is_continuous() { None } else { last.break_after };
            last_line = Some(last);
            match brk {
                Some(BreakKind::Page) => {
                    self.flush_frag(cx, &p, &rf, &pfmt, &mut frag, frag_top, false, grouped_next)?;
                    frag_has_first = false;
                    let cg = self.cur_ps()?.geom;
                    self.new_page(cx, cg, "nextPage")?;
                    frag_top = self.y;
                    self.note_part_top(&mut part_tops, frag_top)?;
                    self.at_top = true;
                }
                Some(BreakKind::Column) => {
                    // a paragraph that STARTS with the column break keeps its space before in the new column (mode 15,
                    // corpus t70, measured 2026-12-14: before 10 pt → the new column starts 9.96 pt lower; text before
                    // the break, or before 0: no change)
                    let only_break = last_line.as_ref().is_some_and(|l| {
                        l.start == 0 && (l.start..l.end).all(|k| p.glyphs.get(k as usize).is_some_and(|g| g.kind == GlyphKind::Cb))
                    });
                    self.flush_frag(cx, &p, &rf, &pfmt, &mut frag, frag_top, false, grouped_next)?;
                    frag_has_first = false;
                    self.break_column(cx)?;
                    if only_break && compat >= 15.0 {
                        self.y += before;
                    }
                    frag_top = self.y;
                    self.note_part_top(&mut part_tops, frag_top)?;
                }
                None => {}
            }
            if br.done(&p) {
                break;
            }
        }
        let _ = (frag_has_first, last_line);
        self.flush_frag(cx, &p, &rf, &pfmt, &mut frag, frag_top, true, grouped_next)?;
        // wave 7c (V, fix round 2): in Word's Draft and Outline the section break after a paragraph with text is a line of
        // its own, the paragraph mark's (measured: `v1-sections.docx` Draft — "secao um fim" at y 165, the break at 183,
        // the next section at 212; Outline 154, 171, 188; tests/views_w7c.rs section_break_takes_a_line_in_draft_and_outline)
        if cx.opts.view.word_break_lines()
            && !p.glyphs.is_empty()
            && js_eq(bi, g.blocks.1)
            && self.geoms.get(g.index as usize + 1).is_some()
            && g.index + 1 < self.sect_geoms
        {
            let mm = crate::paint::face_metrics_of(cx, p.mark_face)?;
            let size = p.styles.get(p.mark_style.0 as usize).ok_or(LayoutError::Internal("section-break line: style"))?.size_pt;
            let (asc, desc) = (mm.ascent * size * 20.0, mm.descent * size * 20.0);
            self.y += crate::lines::line_box(asc, desc, &p, None, None).0;
        }
        self.y += Self::border_bottom_extent(&p, grouped_next);
        // the column ends at the paragraph end: the "after" counts for the line between columns
        if !self.at_top {
            let a = after_of(&p);
            self.note_col_content(self.y + a)?;
        }
        // WordCraft study (page, B10/B11): floats on the page/column of their anchor line; pinned floats whose paragraph
        // left their page
        self.check_pinned_anchor(cx, &p, block_idx, anchor_at.ps);
        let first = (anchor_at.ps, anchor_at.x, anchor_at.w, anchor_at.top, anchor_at.para_ref);
        let at_lines = self.place_floats_at_lines(cx, &p, &rf, first, tail_ps, &part_tops, &early)?;
        // the floating objects anchored in this paragraph
        for r in &early_runs {
            self.pre_placed.insert(*r);
        }
        self.place_floats(cx, &p, anchor_at.ps, anchor_at.x, anchor_at.w, anchor_at.top, None, 0.0, anchor_at.para_ref)?;
        for r in &at_lines {
            if !early_runs.contains(r) {
                self.pre_placed.shift_remove(r);
            }
        }
        for r in &early_runs {
            self.pre_placed.shift_remove(r);
        }
        // a paragraph with only a page break: the next one starts at the top (with
        // splitPgBreakAndParaMark the mark already took the page's first line — oracle pbmark)
        let split_pg = compat < 15.0 && settings.compat.get("splitPgBreakAndParaMark") == Some(&true);
        if p.glyphs.last().is_some_and(|gl| gl.kind == GlyphKind::Pb) && !split_pg {
            self.at_top = true;
        }
        let has_bdr = p.ppr.p_bdr.is_some();
        let lb = self.last_box.filter(|_| has_bdr);
        self.prev = Some(PrevPara {
            after: after_of(&p),
            after_auto: p.after_auto,
            list,
            style_id: p.style_id.clone().filter(|s| !s.is_empty()),
            contextual: p.contextual,
            p_bdr: has_bdr,
            p_bdr_key: if has_bdr { bdr_key(&p.ppr) } else { None },
            box_bottom_item_idx: None,
            box_bottom: lb.map_or(OptF64::NONE, |b| OptF64::some(b.bottom)),
            box_page: lb.and_then(|b| b.page),
            shade: Shade::of(cx, &p, self.last_box),
        });
        Ok(())
    }

    /// WordCraft study (page; measured, record "WordCraft study — page"): whether a mirrorIndents paragraph of the body
    /// (or the endnote flow) mirrors its indents on the current page — in mode 15 on the pages whose DOCUMENT parity is
    /// even, in modes ≤ 14 on the odd ones; never in the editor's continuous views.
    pub(super) fn mirror_here(&self, cx: &Cx<'_, '_>, p: &PreparedPara) -> LResult<bool> {
        if cx.opts.ts_no_mirror_indents || p.ppr.mirror_indents != Some(true) || cx.opts.view.is_continuous() {
            return Ok(false);
        }
        Ok(self.cur_ps()?.doc_even == (cx.ldoc.compat_mode() >= 15.0))
    }

    /// `placeFloatsEarly` of a body paragraph (WordCraft study, page, B11: marked as such for the re-layout rule).
    #[expect(clippy::too_many_arguments, reason = "the TS signature")]
    fn early_floats(
        &mut self,
        cx: &mut Cx<'_, '_>,
        p: &PreparedPara,
        ps: crate::keys::PageIx,
        col_x: f64,
        col_w: f64,
        para_top: f64,
        clamp_bottom: Option<f64>,
        para_ref: Option<f64>,
    ) -> LResult<Vec<super::floats::FloatReceipt>> {
        self.body_early = self.en_blocks.is_none() && !self.in_cell && !self.in_hf;
        let r = self.place_floats_early(cx, p, ps, col_x, col_w, para_top, clamp_bottom, para_ref);
        self.body_early = false;
        r
    }

    /// WordCraft study (page, B10): records where the paragraph's part on the current page/column begins.
    fn note_part_top(&self, tops: &mut Vec<(crate::keys::PageIx, u32, f64, f64, f64)>, top: f64) -> LResult<()> {
        let fr = self.col_frame()?;
        tops.push((self.cur_ix()?, self.col, fr.x, fr.w, top));
        Ok(())
    }

    /// WordCraft study (page, B10; measured, record "WordCraft study — page"): a floating object belongs to the page
    /// and column of the line that holds its anchor run, and a line-relative one measures from that line's top. After
    /// the paragraph's lines: each float whose anchor line is on another page/column than the paragraph's first line
    /// (or a line-relative one whose line is not the first) is placed there; a wrapping one is also pinned to that
    /// page/column start for the next pass, where the text there (the paragraph's own earlier lines too) wraps around
    /// it. Returns the runs placed here.
    #[expect(clippy::too_many_arguments, reason = "the paragraph's flow state")]
    fn place_floats_at_lines(
        &mut self,
        cx: &mut Cx<'_, '_>,
        p: &PreparedPara,
        rf: &LineRef,
        first: (crate::keys::PageIx, f64, f64, f64, Option<f64>),
        tail_ps: crate::keys::PageIx,
        part_tops: &[(crate::keys::PageIx, u32, f64, f64, f64)],
        early: &[super::floats::FloatReceipt],
    ) -> LResult<Vec<RunKey>> {
        let mut out = Vec::new();
        if cx.opts.ts_float_anchor_first_line || cx.opts.view.is_continuous() || self.en_blocks.is_some() || self.in_cell {
            return Ok(out);
        }
        let (first_ps, first_x, first_w, first_top, first_ref) = first;
        let cur = self.cur_ix()?;
        for gl in &p.glyphs {
            let Some(k) = gl.obj else { continue };
            let Some(run) = crate::paint::model_run(cx.ldoc, k) else { continue };
            if !super::static_layout::run_floats(run) {
                continue;
            }
            // placed from its settled pin at its page/column start already
            if self.pre_placed.contains(&k) {
                continue;
            }
            // the pin of a first detection is provisional: that pass laid the first line's page out with the float
            // there; the next pass (the float off every earlier page) measures the anchor line again and settles it
            let settled = cx.input.late_floats.values().flatten().any(|l| l.run == k && l.pin.is_some_and(|q| !q.reflow && !q.settled));
            let anchor = super::floats::float_anchor(run);
            if anchor.is_none_or(|a| a.simple_pos.is_some()) {
                continue;
            }
            // the anchor run's line: the first of the paragraph's lines (pages from its first to the current) that
            // holds the run's text offset
            let off = gl.offset;
            let mut found: Option<(crate::keys::PageIx, f64, f64, bool)> = None;
            let mut first_line_y: Option<f64> = None;
            for pix in tail_ps.0..=cur.0 {
                let ix = crate::keys::PageIx(pix);
                for l in self.ps(ix)?.page.lines.iter().filter(|l| l.at == *rf) {
                    if first_line_y.is_none() {
                        first_line_y = Some(l.y);
                    }
                    if found.is_none() && l.start <= off && (off < l.end || (off == l.end && l.start == l.end)) {
                        let is_first = first_line_y.is_some_and(|y| js_eq(y, l.y)) && ix == first_ps;
                        found = Some((ix, l.x, l.y, is_first));
                    }
                }
            }
            let Some((q, lx, ly, is_first)) = found else { continue };
            // the column of the line on its page (the part tops of that page; the first part's column otherwise)
            let part = part_tops.iter().filter(|t| t.0 == q && t.2 <= lx + 1.0).max_by(|a, b| a.2.total_cmp(&b.2)).copied();
            let (col, col_x, col_w, part_top) = match part {
                Some(t) => (t.1, t.2, t.3, t.4),
                None if q == first_ps => (0, first_x, first_w, first_top),
                None => continue,
            };
            let same_part = q == first_ps && js_eq(col_x, first_x);
            let line_rel = anchor.is_some_and(|a| &*a.pos_v.relative_from == "line");
            if same_part && (!line_rel || is_first) {
                continue;
            }
            let (para_top, para_ref) = if same_part { (first_top, first_ref.unwrap_or(first_top)) } else { (part_top, part_top) };
            let pin = super::FloatPin { col_x, col_w, para_top, para_ref, line_top: Some(ly), reflow: false, settled };
            // the early placement (on the first line's page) is undone, with the late entry it may have made there
            if let Some(e) = early.iter().find(|e| e.run == k) {
                self.unplace_float(e)?;
            }
            for v in self.found.late_found.values_mut() {
                v.retain(|l| l.run != k);
            }
            self.found.late_found.retain(|_, v| !v.is_empty());
            let wraps = anchor.is_some_and(|a| super::floats::wrapping(&a.wrap));
            if wraps {
                let pi = u32::try_from(q.ix()).map_err(|_| LayoutError::Limit(LimitKind::Capacity))?;
                self.found.late_found.entry(pi).or_default().push(super::LateFloat { run: k, col, pin: Some(pin) });
            }
            self.float_line_top = pin.line_top;
            let r = self.place_float(cx, k, q, col_x, col_w, para_top, None, 0.0, None, Some(para_ref));
            self.float_line_top = None;
            r?;
            self.pre_placed.insert(k);
            out.push(k);
        }
        Ok(out)
    }

    /// WordCraft study (page, B11): a pinned float whose anchor paragraph no longer starts on its pinned page (the page
    /// laid out again around it pushed the paragraph on): dropped, and the paragraph starts the next page in the next
    /// pass (`b11x-push2`).
    fn check_pinned_anchor(&mut self, cx: &Cx<'_, '_>, p: &PreparedPara, block_idx: usize, first_ps: crate::keys::PageIx) {
        if cx.opts.ts_float_no_reflow || self.en_blocks.is_some() {
            return;
        }
        for k in p.glyphs.iter().filter_map(|g| g.obj) {
            for (pg, v) in &cx.input.late_floats {
                if v.iter().any(|l| l.run == k && l.pin.is_some_and(|q| q.reflow)) && *pg as usize != first_ps.ix() {
                    self.found.late_dropped.insert(k);
                    self.found.anchor_pushed.insert(u32::try_from(block_idx).unwrap_or(u32::MAX));
                }
            }
        }
    }

    /// `{ left: p.indLeft, right: fr.w − p.indRight }` as a wrap frame.
    fn para_wrap(p: &PreparedPara, w: f64) -> super::page::WrapFrame {
        super::page::WrapFrame { left: p.ind_left, right: w - p.ind_right, skip_to: OptF64::NONE, segs: None, gap: false }
    }

    /// `frameHere()` of `placeParagraph`: the line's frame at `this.y` around the current page's
    /// floats; an object with no room beside it (or "top and bottom"): below it.
    fn frame_here(&mut self, p: &PreparedPara, line_h: f64) -> LResult<super::page::WrapFrame> {
        let fr = self.col_frame()?;
        let cur = self.cur_ix()?;
        let base = Self::para_wrap(p, fr.w);
        let mut frame = self.wrap_frame(&base, fr.x, self.y, line_h, cur)?;
        let mut k = 0;
        while k < 8
            && let Some(s) = frame.skip_to.get()
            && s > self.y
        {
            self.y = s;
            frame = self.wrap_frame(&base, fr.x, self.y, line_h, cur)?;
            k += 1;
        }
        Ok(frame)
    }

    /// The bottom of the nearest square/tight/through float crossing `[y, y + lineH]` (the
    /// `below` loops of `placeParagraph`).
    fn below_wrapping(&self, line_h: f64) -> LResult<f64> {
        let mut below = f64::INFINITY;
        for f in &self.cur_ps()?.floats {
            if !matches!(&*f.wrap, "square" | "tight" | "through") {
                continue;
            }
            if self.y + line_h <= f.y - f.dist_t + 0.5 || self.y >= f.y + f.h + f.dist_b - 0.5 {
                continue;
            }
            below = jm::min(below, f.y + f.h + f.dist_b);
        }
        Ok(below)
    }

    /// `{ ps: this.cur, top: this.y, x: colFrame().x, w: colFrame().w, ref }`.
    fn anchor_here(&self, para_ref: Option<f64>) -> LResult<AnchorAt> {
        let fr = self.col_frame()?;
        Ok(AnchorAt { ps: self.cur_ix()?, top: self.y, x: fr.x, w: fr.w, para_ref })
    }

    /// The PAGE fields of the lines that go on page `cur`, when it is not the page the paragraph was prepared on (Word
    /// writes the page of the field, not of the paragraph's start): the next pass reads them.
    fn note_page_fields(
        &mut self,
        cx: &Cx<'_, '_>,
        p: &PreparedPara,
        rf: &LineRef,
        frag: &[FragLine],
        cur: crate::keys::PageIx,
    ) -> LResult<()> {
        let Some((on, _)) = self.field_at.filter(|(on, _)| *on != cur) else { return Ok(()) };
        let [block] = rf.path.0[..] else { return Ok(()) };
        if cx.opts.ts_text_rules || cx.opts.view.is_continuous() {
            return Ok(());
        }
        let Some(lp) = cx.ldoc.para(p.para) else { return Ok(()) };
        let is_page = |idx: u32| {
            let run = lp.runs.get(idx as usize).and_then(|&k| crate::paint::model_run(cx.ldoc, k));
            run.and_then(crate::model::Run::ext).and_then(|e| e.field.as_deref()).is_some_and(|f| {
                uo_jsnum::text::trim(f).split(uo_jsnum::text::is_js_space).next().is_some_and(|n| n.eq_ignore_ascii_case("PAGE"))
            })
        };
        if !(0..lp.runs.len()).any(|i| u32::try_from(i).is_ok_and(is_page)) {
            return Ok(());
        }
        let later = self.ps(cur)?.page.number - self.ps(on)?.page.number;
        let mut before = None;
        for q in frag.iter().flat_map(|f| &f.line.placed) {
            let crate::lines::GlyphSrc::Para(k) = q.g else { continue };
            let Some(g) = p.glyphs.get(k as usize) else { continue };
            if before != Some(g.run_idx) && is_page(g.run_idx) {
                self.found.page_fields.insert((block, g.offset), later);
            }
            before = Some(g.run_idx);
        }
        Ok(())
    }

    /// `flushFrag(isLast)` of `placeParagraph`: paints the fragment's lines on the current page,
    /// records them, and paints the paragraph box around them.
    #[expect(clippy::too_many_arguments, reason = "the TS closure's captures")]
    fn flush_frag(
        &mut self,
        cx: &mut Cx<'_, '_>,
        p: &PreparedPara,
        rf: &LineRef,
        pfmt: &Arc<LineParaFormat>,
        frag: &mut Vec<FragLine>,
        frag_top: f64,
        is_last: bool,
        grouped_next: bool,
    ) -> LResult<()> {
        let Some(f0) = frag.first() else { return Ok(()) };
        let frame_x = f0.frame_x;
        let box_top = frag_top;
        let cur = self.cur_ix()?;
        let ln_on = self.geom(self.ps(cur)?.geom)?.ln_num.is_some() && p.ppr.suppress_line_numbers != Some(true);
        let col_w = self.col_frame()?.w;
        // the bar tab stops: from the space before the paragraph to the space after it
        if let Some(l) = frag.last().filter(|_| !p.tabs.is_empty()) {
            let first = f0.line.start == 0;
            let top = f0.y - if first && f0.y - p.space_before >= self.ps(cur)?.body_top - 0.5 { p.space_before } else { 0.0 };
            let bottom = l.y + l.line.height + if is_last { p.space_after } else { 0.0 };
            let mut body = std::mem::take(&mut self.ps_mut(cur)?.body);
            let r = crate::paint::paint_bars(cx, p, f0.frame_x, top, bottom, &mut body);
            self.ps_mut(cur)?.body = body;
            r?;
        }
        let box_at = self.ps(cur)?.body.len();
        for f in frag.iter() {
            if ln_on {
                self.paint_line_number(cx, f.frame_x, f.y + f.line.baseline)?;
            }
            let mut body = std::mem::take(&mut self.ps_mut(cur)?.body);
            let r = crate::paint::paint_line(
                cx,
                p,
                &f.line,
                crate::paint::LinePlacement { frame_x: f.frame_x, top: f.y, hf: false },
                &mut body,
            );
            self.ps_mut(cur)?.body = body;
            r?;
            // inline groups and textboxes (F7b): to the front layer, after the page's text
            let mut none = PassItems::new();
            self.paint_inline_drawings(cx, p, &f.line, f.frame_x, f.y, Some(cur), true, &mut none)?;
            let l = line_record(rf, p, &f.line, f.frame_x, f.y, Some(col_w), pfmt);
            self.ps_mut(cur)?.page.lines.push(l);
        }
        self.note_page_fields(cx, p, rf, frag, cur)?;
        let last = frag.last().ok_or(LayoutError::Internal("flushFrag"))?;
        let mut bottom = last.y + last.line.height;
        self.note_col_content(bottom)?;
        if is_last {
            bottom += Self::border_bottom_extent(p, grouped_next);
        }
        let prev = self.prev.clone();
        let mut body = std::mem::take(&mut self.ps_mut(cur)?.body);
        let r = self.paint_box(
            cx,
            &mut body,
            p,
            frame_x,
            col_w,
            box_top,
            bottom,
            prev.as_ref(),
            box_at,
            is_last && grouped_next,
            Some(ContainerId::PageBody(cur)),
        );
        self.ps_mut(cur)?.body = body;
        r?;
        frag.clear();
        Ok(())
    }
}

/// `headingStyleLevel(p)` (engine.ts:551): N of the paragraph's own "heading N" style, else 0
/// (over the paragraph object's `props` and `ppr`).
pub(super) fn heading_style_level_of(cx: &Cx<'_, '_>, props: &ParaProps, ppr: Option<&PPr>) -> f64 {
    let id = props.style_id.as_deref().or_else(|| ppr.and_then(|q| q.p_style.as_deref()));
    let id = id.filter(|s| !s.is_empty());
    let name = id.and_then(|id| cx.ldoc.view.formatting().styles.styles.get(id)).and_then(|s| s.name.as_deref());
    name.and_then(heading_level).unwrap_or(0.0)
}

/// `lineRecord(ref, p, line, frameX, top, frameW)` (engine.ts:3938).
#[must_use]
pub(crate) fn line_record(
    rf: &LineRef,
    p: &PreparedPara,
    line: &Line,
    frame_x: f64,
    top: f64,
    frame_w: Option<f64>,
    pfmt: &Arc<LineParaFormat>,
) -> PassLine {
    let gs = &p.glyphs;
    let first = gs.get(line.start as usize);
    let last_ix = line.end.checked_sub(1).map_or(line.start, |e| e.max(line.start));
    let last_g = gs.get(last_ix as usize);
    let start = first.map_or(0, |g| g.offset);
    let end = last_g.map_or(start, |g| g.offset.wrapping_add(if g.ch.len == 0 { 1 } else { u32::from(g.ch.len) }));
    // the position of each character (offset in the paragraph → absolute x and width)
    let chars: Box<[(u32, f64, f64)]> = line
        .placed
        .iter()
        .filter_map(|pg| {
            let g = glyph_of(p, pg.g)?;
            if g.kind == GlyphKind::Pb || g.kind == GlyphKind::Cb || g.flags.has(crate::para::GlyphFlags::AUTO_HYPHEN) {
                return None;
            }
            Some((g.offset, frame_x + pg.x, pg.w))
        })
        .collect();
    // front C: the direction of each character (a line with bidi levels)
    let rtl: Option<Box<[bool]>> = line.placed.iter().any(|q| q.rtl).then(|| {
        line.placed
            .iter()
            .filter(|pg| {
                glyph_of(p, pg.g).is_some_and(|g| {
                    !(g.kind == GlyphKind::Pb || g.kind == GlyphKind::Cb || g.flags.has(crate::para::GlyphFlags::AUTO_HYPHEN))
                })
            })
            .map(|q| q.rtl)
            .collect()
    });
    // change bar: the line crosses a revision (hidden deleted text included)
    let first_line = line.start == 0;
    let last_line = line.end as usize >= gs.len();
    let (fs, fe) = (f64::from(start), f64::from(end));
    let rev = p.rev_bars.as_ref().is_some_and(|rb| {
        rb.whole
            || (rb.mark && last_line)
            || rb.ranges.iter().any(|&(a, b, hidden)| if hidden { a <= fe && b >= fs } else { a < fe && b > fs })
    });
    let x = frame_x + line.x_start;
    // a line ending in an AUTOMATIC hyphen: where the word broke (Manual Hyphenation)
    let hyph = line.placed.last().filter(|t| matches!(t.g, GlyphSrc::AutoHyphen(_))).and_then(|t| glyph_of(p, t.g)).map(|g| g.offset);
    PassLine {
        at: rf.clone(),
        start,
        end,
        x,
        y: top,
        height: line.height,
        baseline: top + line.baseline,
        desc: line.desc,
        width: line.width,
        chars: Some(chars),
        rtl,
        hyph,
        rev: rev.then_some((if first_line { p.space_before } else { 0.0 }, if last_line { p.space_after } else { 0.0 })),
        frame: frame_w.map(|w| (frame_x - x, frame_x + w - x)),
        pfmt: frame_w.map(|_| Arc::clone(pfmt)),
        meta: None,
        obj: None,
    }
}

/// `revisionBarItems(lines, x, color)` (engine.ts:3974): a 0.72 pt bar in the left margin per run
/// of consecutive lines with a revision, over each line's box plus the space before/after —
/// without passing the neighbouring line.
pub(crate) fn revision_bar_items(lines: &[PassLine], x: f64, color: uo_render::Sym, out: &mut PassItems) {
    let mut all: Vec<&PassLine> = lines.iter().collect();
    all.sort_by(|a, b| {
        let d = a.y - b.y;
        if d < 0.0 {
            std::cmp::Ordering::Less
        } else if d > 0.0 {
            std::cmp::Ordering::Greater
        } else {
            std::cmp::Ordering::Equal
        }
    });
    let mut segs: Vec<(f64, f64)> = Vec::new();
    for (i, l) in all.iter().enumerate() {
        let Some((rb, ra)) = l.rev else { continue };
        let prev_bottom = i.checked_sub(1).and_then(|j| all.get(j)).map_or(f64::NEG_INFINITY, |q| q.y + q.height);
        let next_top = all.get(i + 1).map_or(f64::INFINITY, |q| q.y);
        let top = jm::max(l.y - rb, jm::min(l.y, prev_bottom));
        let bottom = jm::min(l.y + l.height + ra, jm::max(l.y + l.height, next_top));
        match segs.last_mut() {
            // (the border between table rows does not split the bar — oracle tbl)
            Some(last) if top <= last.1 + 20.0 => last.1 = jm::max(last.1, bottom),
            _ => segs.push((top, bottom)),
        }
    }
    for (y0, y1) in segs {
        out.list.push_plain(Item::Rect { x, y: y0, w: word::BAR_WIDTH, h: y1 - y0, fill: color, alpha: OptF64::NONE });
        out.side.push(ItemSide::default());
    }
}

/// `PrepFlow` over the pass (F4-1): the context, the field values of the page flow, and the
/// default numbering/note marks over the context.
impl PrepFlow for Engine {
    fn ctx(&mut self) -> &mut crate::context::DocContext {
        &mut self.ctx
    }

    fn field(&mut self, cx: &mut Cx<'_, '_>, src: FieldSource, name: &[u16], instr: &[u16], at: f64) -> LResult<Option<Box<[u16]>>> {
        match src {
            FieldSource::None => Ok(None),
            FieldSource::Page => {
                let (ps, block) = self.field_at.ok_or(LayoutError::Internal("field: no page"))?;
                self.field_value(cx, ps, Some(block), name, Some(instr), Some(at))
            }
            // `fieldValue(ps)` without a block: a header/footer's page (F7c)
            FieldSource::HeaderFooter => {
                let ps = self.field_page.ok_or(LayoutError::Internal("field: no header/footer page"))?;
                self.field_value(cx, ps, None, name, Some(instr), Some(at))
            }
            // a footnote's content: its own mark, else `fieldValue(this.cur)(name)` (F7c)
            FieldSource::Footnote(id) => {
                if name == "FOOTNOTEREF_MARK".encode_utf16().collect::<Vec<_>>().as_slice() {
                    return Ok(Some(self.footnote_mark(id)));
                }
                let ps = self.cur_ix()?;
                self.field_value(cx, ps, None, name, None, None)
            }
            FieldSource::Endnote(_) => {
                let ps = self.cur_ix()?;
                self.field_value(cx, ps, None, name, None, None)
            }
        }
    }

    /// WordCraft study (fields, B22): the field's value with its language (the `\*` words) known to `field_value`.
    fn field_in(
        &mut self,
        cx: &mut Cx<'_, '_>,
        src: FieldSource,
        name: &[u16],
        instr: &[u16],
        at: f64,
        lang: Option<&str>,
    ) -> LResult<Option<Box<[u16]>>> {
        let saved = std::mem::replace(&mut self.field_lang, lang.map(Into::into));
        let r = PrepFlow::field(self, cx, src, name, instr, at);
        self.field_lang = saved;
        r
    }

    /// `ctx.opts.onField?.(run, v)` (F8): the editor's map keeps the last value per model run in
    /// first-set order; runs without a model identity (slices, frame runs) are not reported.
    fn on_field(&mut self, _run: &crate::para::FieldRun, at: Option<&crate::model::RunRef>, v: &[u16]) {
        if let (Some(map), Some(r)) = (self.fields.as_mut(), at) {
            map.insert(r.clone(), crate::model::Utf16::from_units(v.to_vec()));
        }
    }
}
