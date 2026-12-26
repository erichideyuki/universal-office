//! The text-style cascade (`text-style.ts`): a level of paragraph/run defaults, nine levels, the
//! context the cascade reads and its mechanics (`parseTxStyleLevels`, `mergeStyleLevels`,
//! `applyTextStyles`, `applyShapeTextCascade`). The PowerPoint context is built by `uo-pptx`
//! (`buildTextStyleContext`), the Excel one by Sheet (`EXCEL_TEXT`, drawings.ts).

use std::sync::Arc;

use uo_jsnum::math;
use uo_jsnum::sort::js_sort_by;
use uo_opc::xml::Element;

use crate::color::CssColor;
use crate::model::{FontFallback, ImageRef, OuterShadow, Paragraph, Run, RunDeco, RunExtras, Shape, StyleFont, TabStop, TextBody};
use crate::source::{int_attr, pint, ta};
use crate::theme::{Theme, color_from_dml, text_fill_color};
use uo_opc::xml::Element as El;

/// `BlipResolver` (`text-style.ts:5`): the `<a:blip>` of a picture bullet → the image, through the
/// rels of the part the style lives in.
pub type BlipResolver<'a> = &'a dyn for<'d> Fn(Element<'d>) -> Option<ImageRef>;

/// The paragraph half of a level (`lvlNpPr` attributes and spacing; `TextStyleLevel`, `text-style.ts:40`).
#[derive(Clone, PartialEq, Debug, Default)]
pub struct LvlPara {
    pub tabs: Option<Box<[TabStop]>>,
    pub def_tab_sz: Option<f64>,
    pub align: Option<Box<str>>,
    pub mar_l: Option<f64>,
    pub indent: Option<f64>,
    pub line_spacing: Option<f64>,
    pub line_spacing_pt: Option<f64>,
    pub space_before_pt: Option<f64>,
    pub space_after_pt: Option<f64>,
    pub space_before_pct: Option<f64>,
    pub space_after_pct: Option<f64>,
    /// `rtl` (front D).
    pub rtl: Option<bool>,
}

impl LvlPara {
    /// Every field absent.
    pub const EMPTY: LvlPara = LvlPara {
        tabs: None,
        def_tab_sz: None,
        align: None,
        mar_l: None,
        indent: None,
        line_spacing: None,
        line_spacing_pt: None,
        space_before_pt: None,
        space_after_pt: None,
        space_before_pct: None,
        space_after_pct: None,
        rtl: None,
    };
}

/// The bullet of a level (`buChar`, `buAutoNum`, `buNone`, `buFont`, `buClr`, `buSz*`, `buBlip`).
#[derive(Clone, PartialEq, Debug, Default)]
pub struct LvlBullet {
    pub bu_char: Option<Box<str>>,
    pub bu_auto_num: Option<Box<str>>,
    /// `buAutoNum startAt` (under `!SlidesRules::ts_text`).
    pub bu_start_at: Option<f64>,
    pub bu_none: Option<bool>,
    pub bu_font: Option<Box<str>>,
    pub bu_clr: Option<CssColor>,
    pub bu_sz_pct: Option<f64>,
    pub bu_sz_pt: Option<f64>,
    /// `<a:buBlip>`: the image (the master's pictures resolve through the master's rels).
    pub bu_blip: Option<Box<ImageRef>>,
}

impl LvlBullet {
    /// Every field absent.
    pub const EMPTY: LvlBullet = LvlBullet {
        bu_char: None,
        bu_auto_num: None,
        bu_start_at: None,
        bu_none: None,
        bu_font: None,
        bu_clr: None,
        bu_sz_pct: None,
        bu_sz_pt: None,
        bu_blip: None,
    };
}

/// The run half of a level (the `defRPr`).
#[derive(Clone, PartialEq, Debug, Default)]
pub struct LvlRun {
    pub sz: Option<f64>,
    pub bold: Option<bool>,
    pub italic: Option<bool>,
    pub color: Option<CssColor>,
    /// May be a theme alias (`+mj-lt`, `+mn-lt`), resolved when applied.
    pub font: Option<Box<str>>,
    pub shadow: Option<OuterShadow>,
    pub baseline: Option<f64>,
    pub cap: Option<Box<str>>,
    pub strike: Option<bool>,
    pub spc: Option<f64>,
    pub kern: Option<f64>,
    /// `a:ea`/`a:cs` typefaces (may be `+mn-ea`-style aliases) and the `lang` of the `defRPr`: read only when the
    /// deck's rules say `!ts_fallback_fonts` (the run fallback context, Slides wave 5).
    pub ea: Option<Box<str>>,
    pub cs: Option<Box<str>>,
    pub lang: Option<Box<str>>,
    /// `u`, `a:highlight` and the kind of the lines, read under `!SlidesRules::ts_text`.
    pub underline: Option<bool>,
    pub highlight: Option<CssColor>,
    pub deco: Option<Box<RunDeco>>,
}

impl LvlRun {
    /// Every field absent.
    pub const EMPTY: LvlRun = LvlRun {
        sz: None,
        bold: None,
        italic: None,
        color: None,
        font: None,
        shadow: None,
        baseline: None,
        cap: None,
        strike: None,
        spc: None,
        kern: None,
        ea: None,
        cs: None,
        lang: None,
        underline: None,
        highlight: None,
        deco: None,
    };
}

static EMPTY_LVL_PARA: LvlPara = LvlPara::EMPTY;
static EMPTY_LVL_BULLET: LvlBullet = LvlBullet::EMPTY;
static EMPTY_LVL_RUN: LvlRun = LvlRun::EMPTY;

/// One level (`lvlNpPr` + `defRPr`) of a text style (`TextStyleLevel`, `text-style.ts:40`): three boxed
/// groups, absent when the level defines nothing of the group (an `<a:lstStyle/>` is nine empty levels,
/// 24 B each; memory compaction, `uo-pptx.md` "Model memory"). Read through [`TextStyleLevel::p`],
/// [`TextStyleLevel::b`] and [`TextStyleLevel::r`].
#[derive(Clone, PartialEq, Debug, Default)]
pub struct TextStyleLevel {
    pub para: Option<Box<LvlPara>>,
    pub bullet: Option<Box<LvlBullet>>,
    pub run: Option<Box<LvlRun>>,
}

impl TextStyleLevel {
    /// The paragraph half (all absent when the box is).
    pub fn p(&self) -> &LvlPara {
        self.para.as_deref().unwrap_or(&EMPTY_LVL_PARA)
    }

    /// The paragraph half, created empty on first write.
    pub fn p_mut(&mut self) -> &mut LvlPara {
        self.para.get_or_insert_with(Default::default)
    }

    /// The bullet (all absent when the box is).
    pub fn b(&self) -> &LvlBullet {
        self.bullet.as_deref().unwrap_or(&EMPTY_LVL_BULLET)
    }

    /// The bullet, created empty on first write.
    pub fn b_mut(&mut self) -> &mut LvlBullet {
        self.bullet.get_or_insert_with(Default::default)
    }

    /// The run half (all absent when the box is).
    pub fn r(&self) -> &LvlRun {
        self.run.as_deref().unwrap_or(&EMPTY_LVL_RUN)
    }

    /// The run half, created empty on first write.
    pub fn r_mut(&mut self) -> &mut LvlRun {
        self.run.get_or_insert_with(Default::default)
    }
}

/// Nine levels, index 0 = `lvl1pPr` (`TextStyleLevels`).
pub type StyleLevels = [TextStyleLevel; 9];

/// Nine empty levels (`emptyLevels`, read.ts:602).
pub fn empty_levels() -> Box<StyleLevels> {
    Box::new(core::array::from_fn(|_| TextStyleLevel::default()))
}

/// A placeholder map keyed by the TS **strings** (`phKey`: `title#3`, `body`, `idx:3`; read.ts:569):
/// collisions such as a `type="body#3"` are behaviour, so the key is not a struct. Ordered, with the
/// write semantics of each TS site applied by the caller (overwrite in place, or set if absent).
#[derive(Clone, PartialEq, Debug)]
pub struct PhMap<V> {
    pub entries: Vec<(Box<str>, V)>,
}

impl<V> Default for PhMap<V> {
    fn default() -> Self {
        PhMap { entries: Vec::new() }
    }
}

impl<V> PhMap<V> {
    /// `map.get(key)`.
    pub fn get(&self, key: &str) -> Option<&V> {
        self.entries.iter().find(|(k, _)| &**k == key).map(|(_, v)| v)
    }

    /// `map.has(key)`.
    pub fn has(&self, key: &str) -> bool {
        self.entries.iter().any(|(k, _)| &**k == key)
    }

    /// `map.set(key, v)`: an existing key keeps its position.
    pub fn set(&mut self, key: &str, v: V) {
        match self.entries.iter_mut().find(|(k, _)| &**k == key) {
            Some(e) => e.1 = v,
            None => self.entries.push((key.into(), v)),
        }
    }
}

/// What the cascade reads (`TextStyleContext`, `text-style.ts:322`).
#[derive(Clone, PartialEq, Debug)]
pub struct TextStyleContext {
    /// `<p:defaultTextStyle>` (PowerPoint) or the Excel default (theme minor font, 11 pt).
    pub default_style: Box<StyleLevels>,
    pub title_style: Box<StyleLevels>,
    pub body_style: Box<StyleLevels>,
    pub other_style: Box<StyleLevels>,
    /// `lstStyle` of the master's placeholders by `phKey`.
    pub master_ph: PhMap<Arc<StyleLevels>>,
    /// `lstStyle` of the layout's placeholders by `phKey`.
    pub layout_ph: PhMap<Arc<StyleLevels>>,
    /// `SlidesRules::ts_text`
    pub ts: bool,
}

impl Default for TextStyleContext {
    fn default() -> Self {
        TextStyleContext {
            default_style: empty_levels(),
            title_style: empty_levels(),
            body_style: empty_levels(),
            other_style: empty_levels(),
            master_ph: PhMap::default(),
            layout_ph: PhMap::default(),
            ts: true,
        }
    }
}

/// baseline/cap/strike/spc/kern of an `rPr` (or `defRPr`) — what `readRunExtras` writes into a run
/// or a level.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct RunExtraProps {
    pub baseline: Option<f64>,
    pub cap: Option<Box<str>>,
    pub strike: Option<bool>,
    pub spc: Option<f64>,
    pub kern: Option<f64>,
}

/// `readRunExtras` (`text-style.ts:27`).
pub fn read_run_extras(rpr: El<'_>) -> RunExtraProps {
    let mut out = RunExtraProps::default();
    if let Some(bl) = rpr.attr("baseline") {
        out.baseline = Some(pint(bl) / 100000.0);
    }
    if let Some(cap @ ("all" | "small" | "none")) = rpr.attr("cap") {
        out.cap = Some(cap.into());
    }
    if let Some(st) = rpr.attr("strike") {
        out.strike = Some(st == "sngStrike" || st == "dblStrike");
    }
    if let Some(spc) = rpr.attr("spc") {
        out.spc = Some(pint(spc) / 100.0);
    }
    if let Some(kern) = rpr.attr("kern").filter(|k| !k.is_empty() && k.bytes().all(|b| b.is_ascii_digit())) {
        out.kern = Some(pint(kern) / 100.0);
    }
    out
}

/// The colour of `<a:highlight>`.
pub(crate) fn highlight_of(rpr: El<'_>, theme: &Theme) -> Option<CssColor> {
    color_from_dml(rpr.first_child("a:highlight")?.child_elements().next(), theme)
}

/// What the lines of an `rPr` have beyond being there (`None`: a single underline in the text's colour, a single
/// strikethrough, or none).
pub(crate) fn deco_of(rpr: El<'_>, theme: &Theme) -> Option<Box<RunDeco>> {
    let deco = RunDeco {
        underline: ta(rpr, "u").filter(|u| !matches!(*u, "none" | "sng" | "words")).map(Into::into),
        underline_color: rpr.first_child("a:uFill").and_then(|f| crate::theme::solid_fill_color(f, theme)),
        double_strike: rpr.attr("strike") == Some("dblStrike"),
    };
    (deco != RunDeco::default()).then(|| Box::new(deco))
}

const LEVEL_NAMES: [&str; 9] =
    ["a:lvl1pPr", "a:lvl2pPr", "a:lvl3pPr", "a:lvl4pPr", "a:lvl5pPr", "a:lvl6pPr", "a:lvl7pPr", "a:lvl8pPr", "a:lvl9pPr"];

/// `{...base, ...over}`: the defined fields of `over` replace those of `base` (group by group: a group
/// absent on one side is the other side's).
fn spread(base: &TextStyleLevel, over: TextStyleLevel) -> TextStyleLevel {
    macro_rules! pick {
        ($b:expr, $o:expr, $ty:ident { $($f:ident),* }) => {
            match ($b, $o) {
                (None, o) => o,
                (Some(b), None) => Some(Box::new(b.clone())),
                (Some(b), Some(o)) => {
                    let o = *o;
                    Some(Box::new($ty { $($f: o.$f.or_else(|| b.$f.clone())),* }))
                }
            }
        };
    }
    TextStyleLevel {
        para: pick!(
            base.para.as_deref(),
            over.para,
            LvlPara {
                tabs,
                def_tab_sz,
                align,
                mar_l,
                indent,
                line_spacing,
                line_spacing_pt,
                space_before_pt,
                space_after_pt,
                space_before_pct,
                space_after_pct,
                rtl
            }
        ),
        bullet: pick!(
            base.bullet.as_deref(),
            over.bullet,
            LvlBullet { bu_char, bu_auto_num, bu_start_at, bu_none, bu_font, bu_clr, bu_sz_pct, bu_sz_pt, bu_blip }
        ),
        run: pick!(
            base.run.as_deref(),
            over.run,
            LvlRun { sz, bold, italic, color, font, shadow, baseline, cap, strike, spc, kern, ea, cs, lang, underline, highlight, deco }
        ),
    }
}

/// `parseTxStyleLevels` (`text-style.ts:102`): a levels container (`<a:lstStyle>`, `<p:titleStyle>`,
/// `<p:bodyStyle>`, `<p:otherStyle>`, `<p:defaultTextStyle>`) → 9 levels. `<a:defPPr>` is the base
/// of every level.
pub fn parse_tx_style_levels(el: Option<El<'_>>, theme: &Theme, blip: Option<BlipResolver<'_>>) -> Box<StyleLevels> {
    let mut levels = empty_levels();
    let Some(el) = el else { return levels };
    let base = el.first_child("a:defPPr").map(|d| parse_ppr_level(d, theme, blip)).unwrap_or_default();
    for (i, name) in LEVEL_NAMES.iter().enumerate() {
        let lvl = match el.first_child(name) {
            Some(l) => spread(&base, parse_ppr_level(l, theme, blip)),
            None => base.clone(),
        };
        if let Some(slot) = levels.get_mut(i) {
            *slot = lvl;
        }
    }
    levels
}

/// The `<a:tabLst>` of a `pPr`, sorted by position (`.sort((a, b) => a.pos - b.pos)`).
pub fn read_tabs(tl: El<'_>) -> Box<[TabStop]> {
    let mut v: Vec<TabStop> = tl
        .children_named("a:tab")
        .map(|t| TabStop { pos: t.attr("pos").map_or(0.0, pint), algn: t.attr("algn").unwrap_or("l").into() })
        .collect();
    js_sort_by(&mut v, |a, b| a.pos - b.pos);
    v.into_boxed_slice()
}

/// The text shadow of a `defRPr`/`rPr` (`<a:effectLst><a:outerShdw>`), with the default alpha of
/// the caller (0.6 in a style level, 1 in a run).
pub fn read_text_shadow(shd: El<'_>, theme: &Theme, default_alpha: f64) -> OuterShadow {
    let color_el = shd.child_elements().next();
    let mut color = CssColor::new("#000000");
    let mut alpha = default_alpha;
    if let Some(ce) = color_el {
        if let Some(c) = color_from_dml(Some(ce), theme) {
            color = c;
        }
        if let Some(a) = crate::theme::alpha_from_dml(Some(ce), theme) {
            alpha = a;
        }
    }
    OuterShadow {
        color,
        blur_rad: ta(shd, "blurRad").map_or(0.0, pint),
        dist: ta(shd, "dist").map_or(0.0, pint),
        dir_deg: ta(shd, "dir").map_or(5400000.0, pint) / 60000.0,
        alpha,
        sx: None,
        sy: None,
        algn: None,
    }
}

/// `parsePPrLevel` (`text-style.ts:119`): ONE level (`a:lvlNpPr` / `a:defPPr` / `a:pPr`).
pub fn parse_ppr_level(ppr: El<'_>, theme: &Theme, blip: Option<BlipResolver<'_>>) -> TextStyleLevel {
    let mut lvl = TextStyleLevel::default();
    if let Some(a) = ta(ppr, "algn") {
        lvl.p_mut().align = Some(a.into());
    }
    // (a group is created only for a defined value)
    if let Some(v) = int_attr(ppr, "marL") {
        lvl.p_mut().mar_l = Some(v);
    }
    if let Some(v) = int_attr(ppr, "indent") {
        lvl.p_mut().indent = Some(v);
    }
    if let Some(v) = int_attr(ppr, "defTabSz") {
        lvl.p_mut().def_tab_sz = Some(v);
    }
    if let Some(v) = ppr.attr("rtl") {
        lvl.p_mut().rtl = Some(matches!(v, "1" | "true"));
    }
    if let Some(tl) = ppr.first_child("a:tabLst") {
        lvl.p_mut().tabs = Some(read_tabs(tl));
    }
    // inheritable line and paragraph spacing (a compact template title = 75%)
    if let Some(ln_spc) = ppr.first_child("a:lnSpc") {
        let pct = ln_spc.first_child("a:spcPct").and_then(|e| ta(e, "val"));
        let pts = ln_spc.first_child("a:spcPts").and_then(|e| ta(e, "val"));
        if let Some(v) = pct {
            lvl.p_mut().line_spacing = Some(pint(v) / 100000.0);
        } else if let Some(v) = pts {
            lvl.p_mut().line_spacing_pt = Some(pint(v) / 100.0);
        }
    }
    let spc = |name: &str, pts_name: &str, pct_name: &str| -> (Option<f64>, Option<f64>) {
        let _ = (pts_name, pct_name);
        let Some(el) = ppr.first_child(name) else { return (None, None) };
        let pts = el.first_child("a:spcPts").and_then(|e| ta(e, "val")).map(|v| pint(v) / 100.0);
        let pct = el.first_child("a:spcPct").and_then(|e| ta(e, "val")).map(|v| pint(v) / 100000.0);
        (pts, pct)
    };
    let (bef, aft) = (spc("a:spcBef", "", ""), spc("a:spcAft", "", ""));
    if bef.0.is_some() || bef.1.is_some() || aft.0.is_some() || aft.1.is_some() {
        let p = lvl.p_mut();
        (p.space_before_pt, p.space_before_pct) = bef;
        (p.space_after_pt, p.space_after_pct) = aft;
    }
    if let Some(c) = ppr.first_child("a:buChar").and_then(|e| ta(e, "char")) {
        lvl.b_mut().bu_char = Some(c.into());
    }
    if let Some(b) = ppr.first_child("a:buAutoNum") {
        lvl.b_mut().bu_auto_num = Some(b.attr("type").unwrap_or("arabicPeriod").into());
        if !theme.rules.ts_text && b.attr("startAt").is_some() {
            lvl.b_mut().bu_start_at = b.attr("startAt").map(pint);
        }
    }
    if ppr.first_child("a:buNone").is_some() {
        lvl.b_mut().bu_none = Some(true);
    }
    if let (Some(bb), Some(res)) = (ppr.first_child("a:buBlip").and_then(|e| e.first_child("a:blip")), blip)
        && let Some(img) = res(bb)
    {
        lvl.b_mut().bu_blip = Some(Box::new(img));
    }
    if let Some(f) = ppr.first_child("a:buFont").and_then(|e| ta(e, "typeface")) {
        lvl.b_mut().bu_font = Some(f.into());
    }
    if let Some(bc) = ppr.first_child("a:buClr")
        && let Some(c) = color_from_dml(bc.child_elements().next(), theme)
    {
        lvl.b_mut().bu_clr = Some(c);
    }
    let pct = ppr.first_child("a:buSzPct").and_then(|e| ta(e, "val"));
    let pts = ppr.first_child("a:buSzPts").and_then(|e| ta(e, "val"));
    if let Some(v) = pct {
        lvl.b_mut().bu_sz_pct = Some(pint(v) / 100000.0);
    } else if let Some(v) = pts {
        lvl.b_mut().bu_sz_pt = Some(pint(v) / 100.0);
    }
    if let Some(def) = ppr.first_child("a:defRPr") {
        let ex = read_run_extras(def);
        if ex != RunExtraProps::default() {
            let r = lvl.r_mut();
            r.baseline = ex.baseline;
            r.cap = ex.cap;
            r.strike = ex.strike;
            r.spc = ex.spc;
            r.kern = ex.kern;
        }
        if let Some(sz) = ta(def, "sz") {
            lvl.r_mut().sz = Some(pint(sz) / 100.0);
        }
        if let Some(b) = def.attr("b") {
            lvl.r_mut().bold = Some(b == "1");
        }
        if let Some(i) = def.attr("i") {
            lvl.r_mut().italic = Some(i == "1");
        }
        if let Some(tc) = text_fill_color(def, theme) {
            lvl.r_mut().color = Some(tc);
        }
        if let Some(f) = def.first_child("a:latin").and_then(|e| ta(e, "typeface")) {
            lvl.r_mut().font = Some(f.into());
        }
        if !theme.rules.ts_fallback_fonts {
            if let Some(f) = def.first_child("a:ea").and_then(|e| e.attr("typeface")) {
                lvl.r_mut().ea = Some(f.into());
            }
            if let Some(f) = def.first_child("a:cs").and_then(|e| e.attr("typeface")) {
                lvl.r_mut().cs = Some(f.into());
            }
            if let Some(l) = ta(def, "lang") {
                lvl.r_mut().lang = Some(l.into());
            }
        }
        if !theme.rules.ts_text {
            if let Some(u) = ta(def, "u") {
                lvl.r_mut().underline = Some(u != "none");
            }
            if let Some(h) = highlight_of(def, theme) {
                lvl.r_mut().highlight = Some(h);
            }
            if let Some(d) = deco_of(def, theme) {
                lvl.r_mut().deco = Some(d);
            }
        }
        // default text shadow of the level (template titles over a photo)
        if let Some(shd) = def.first_child("a:effectLst").and_then(|e| e.first_child("a:outerShdw")) {
            lvl.r_mut().shadow = Some(read_text_shadow(shd, theme, 0.6));
        }
    }
    lvl
}

/// `mergeStyleLevels` (`text-style.ts:201`): later layers win (defined props overwrite); a bullet is
/// exclusive: a layer defining buChar/buAutoNum/buNone/buBlip replaces the earlier layer's whole bullet.
pub fn merge_style_levels(layers: &[&StyleLevels]) -> Box<StyleLevels> {
    let mut out = empty_levels();
    for layer in layers {
        for (i, src) in layer.iter().enumerate() {
            let Some(dst) = out.get_mut(i) else { continue };
            if src.r().sz.is_some() {
                dst.r_mut().sz = src.r().sz;
            }
            if src.r().bold.is_some() {
                dst.r_mut().bold = src.r().bold;
            }
            if src.r().italic.is_some() {
                dst.r_mut().italic = src.r().italic;
            }
            if src.r().color.is_some() {
                dst.r_mut().color = src.r().color.clone();
            }
            if src.r().font.is_some() {
                dst.r_mut().font = src.r().font.clone();
            }
            if src.r().ea.is_some() {
                dst.r_mut().ea = src.r().ea.clone();
            }
            if src.r().cs.is_some() {
                dst.r_mut().cs = src.r().cs.clone();
            }
            if src.r().lang.is_some() {
                dst.r_mut().lang = src.r().lang.clone();
            }
            if src.r().underline.is_some() {
                dst.r_mut().underline = src.r().underline;
            }
            if src.r().highlight.is_some() {
                dst.r_mut().highlight = src.r().highlight.clone();
            }
            if src.r().deco.is_some() {
                dst.r_mut().deco = src.r().deco.clone();
            }
            if src.p().align.is_some() {
                dst.p_mut().align = src.p().align.clone();
            }
            if src.r().shadow.is_some() {
                dst.r_mut().shadow = src.r().shadow.clone();
            }
            if src.p().line_spacing.is_some() {
                dst.p_mut().line_spacing = src.p().line_spacing;
                dst.p_mut().line_spacing_pt = None;
            }
            if src.p().line_spacing_pt.is_some() {
                dst.p_mut().line_spacing_pt = src.p().line_spacing_pt;
                dst.p_mut().line_spacing = None;
            }
            // points × percent: the more specific level wins (one erases the other)
            if src.p().space_before_pt.is_some() {
                dst.p_mut().space_before_pt = src.p().space_before_pt;
                dst.p_mut().space_before_pct = None;
            }
            if src.p().space_before_pct.is_some() {
                dst.p_mut().space_before_pct = src.p().space_before_pct;
                dst.p_mut().space_before_pt = None;
            }
            if src.p().space_after_pt.is_some() {
                dst.p_mut().space_after_pt = src.p().space_after_pt;
                dst.p_mut().space_after_pct = None;
            }
            if src.p().space_after_pct.is_some() {
                dst.p_mut().space_after_pct = src.p().space_after_pct;
                dst.p_mut().space_after_pt = None;
            }
            if src.p().mar_l.is_some() {
                dst.p_mut().mar_l = src.p().mar_l;
            }
            if src.p().tabs.is_some() {
                dst.p_mut().tabs = src.p().tabs.clone();
            }
            if src.p().def_tab_sz.is_some() {
                dst.p_mut().def_tab_sz = src.p().def_tab_sz;
            }
            if src.p().rtl.is_some() {
                dst.p_mut().rtl = src.p().rtl;
            }
            if src.p().indent.is_some() {
                dst.p_mut().indent = src.p().indent;
            }
            if src.b().bu_font.is_some() {
                dst.b_mut().bu_font = src.b().bu_font.clone();
            }
            if src.b().bu_clr.is_some() {
                dst.b_mut().bu_clr = src.b().bu_clr.clone();
            }
            if src.b().bu_sz_pct.is_some() {
                dst.b_mut().bu_sz_pct = src.b().bu_sz_pct;
                dst.b_mut().bu_sz_pt = None;
            }
            if src.b().bu_sz_pt.is_some() {
                dst.b_mut().bu_sz_pt = src.b().bu_sz_pt;
                dst.b_mut().bu_sz_pct = None;
            }
            if src.r().baseline.is_some() {
                dst.r_mut().baseline = src.r().baseline;
            }
            if src.r().cap.is_some() {
                dst.r_mut().cap = src.r().cap.clone();
            }
            if src.r().strike.is_some() {
                dst.r_mut().strike = src.r().strike;
            }
            if src.r().spc.is_some() {
                dst.r_mut().spc = src.r().spc;
            }
            if src.r().kern.is_some() {
                dst.r_mut().kern = src.r().kern;
            }
            if src.b().bu_char.is_some() || src.b().bu_auto_num.is_some() || src.b().bu_none == Some(true) || src.b().bu_blip.is_some() {
                dst.b_mut().bu_char = None;
                dst.b_mut().bu_auto_num = None;
                if dst.b().bu_start_at.is_some() {
                    dst.b_mut().bu_start_at = None;
                }
                dst.b_mut().bu_none = None;
                dst.b_mut().bu_blip = None;
                if src.b().bu_blip.is_some() {
                    dst.b_mut().bu_blip = src.b().bu_blip.clone();
                }
                if src.b().bu_char.is_some() {
                    dst.b_mut().bu_char = src.b().bu_char.clone();
                }
                if src.b().bu_auto_num.is_some() {
                    dst.b_mut().bu_auto_num = src.b().bu_auto_num.clone();
                    dst.b_mut().bu_start_at = src.b().bu_start_at;
                }
                if src.b().bu_none == Some(true) {
                    dst.b_mut().bu_none = Some(true);
                }
            }
        }
    }
    out
}

/// `resolveFontAlias` (`text-style.ts:248`): `+mj…` → the theme's major face, `+mn…` → minor; any
/// other name is itself.
pub fn resolve_font_alias(font: &str, theme: &Theme) -> Option<Box<str>> {
    if font.starts_with("+mj") {
        theme.fonts.as_ref().and_then(|f| f.major.clone())
    } else if font.starts_with("+mn") {
        theme.fonts.as_ref().and_then(|f| f.minor.clone())
    } else {
        Some(font.into())
    }
}

/// `applyTextStyles` (`text-style.ts:259`): applies the effective levels to a body, filling ONLY what
/// is absent (direct XML properties always win). Mutates in place.
pub fn apply_text_styles(tb: &mut TextBody, levels: &StyleLevels, theme: &Theme) {
    let empty = TextStyleLevel::default();
    // the size at the end of the paragraph before, which an empty paragraph without properties of its own keeps
    let mut before: Option<f64> = None;
    for p in &mut tb.paragraphs {
        let lvl = level_at(levels, p.level).unwrap_or(&empty);
        if p.end_sz.is_none() && p.x().bare == Some(true) {
            p.end_sz = before;
        }
        apply_paragraph(p, lvl, theme);
        before = p.runs.iter().rev().find(|r| !r.text.is_empty() && &*r.text != "\n").map_or(p.end_sz, |r| r.sz);
    }
}

fn level_at(levels: &StyleLevels, level: Option<f64>) -> Option<&TextStyleLevel> {
    // `levels[Math.min(p.level ?? 0, 8)]`: NaN and negative levels select nothing
    let i = math::min(level.unwrap_or(0.0), 8.0);
    if i.is_nan() || i < 0.0 { None } else { levels.get(uo_jsnum::conv::js_index(i, 9)?) }
}

fn apply_paragraph(p: &mut Paragraph, lvl: &TextStyleLevel, theme: &Theme) {
    let own;
    let lvl = match p.extras.as_mut().and_then(|x| x.more.as_mut()).and_then(|m| m.own_run.take()) {
        Some(run) => {
            own = spread(lvl, TextStyleLevel { run: Some(run), ..TextStyleLevel::default() });
            &own
        }
        None => lvl,
    };
    if let Some(font) = p.x().end_font() {
        let named = Some(font).filter(|f| !f.is_empty()).or(lvl.r().font.as_deref());
        let font = named.and_then(|f| resolve_font_alias(f, theme)).or_else(|| theme.fonts.as_ref().and_then(|f| f.minor.clone()));
        p.x_mut().more_mut().end_font = font;
    }
    if p.align.is_none() && lvl.p().align.is_some() {
        p.align = lvl.p().align.clone();
    }
    if p.line_spacing.is_none() && p.line_spacing_pt.is_none() {
        if lvl.p().line_spacing.is_some() {
            p.line_spacing = lvl.p().line_spacing;
        } else if lvl.p().line_spacing_pt.is_some() {
            p.line_spacing_pt = lvl.p().line_spacing_pt;
        }
    }
    if p.space_before_pt.is_none() && p.space_before_pct.is_none() {
        if lvl.p().space_before_pt.is_some() {
            p.space_before_pt = lvl.p().space_before_pt;
        } else if lvl.p().space_before_pct.is_some() {
            p.space_before_pct = lvl.p().space_before_pct;
        }
    }
    if p.space_after_pt.is_none() && p.space_after_pct.is_none() {
        if lvl.p().space_after_pt.is_some() {
            p.space_after_pt = lvl.p().space_after_pt;
        } else if lvl.p().space_after_pct.is_some() {
            p.space_after_pct = lvl.p().space_after_pct;
        }
    }
    if p.mar_l.is_none() && lvl.p().mar_l.is_some() {
        p.mar_l = lvl.p().mar_l;
    }
    if p.x().tabs.is_none() && lvl.p().tabs.is_some() {
        p.x_mut().tabs = lvl.p().tabs.clone();
    }
    if p.def_tab_sz.is_none() && lvl.p().def_tab_sz.is_some() {
        p.def_tab_sz = lvl.p().def_tab_sz;
    }
    if p.x().rtl.is_none() && lvl.p().rtl.is_some() {
        p.x_mut().rtl = lvl.p().rtl;
    }
    if p.indent.is_none() && lvl.p().indent.is_some() {
        p.indent = lvl.p().indent;
    }
    if p.bu().bullet_font.is_none() && lvl.b().bu_font.is_some() {
        if let Some(f) = lvl.b().bu_font.as_deref() {
            p.bu_mut().bullet_font = Some(resolve_font_alias(f, theme).unwrap_or_else(|| f.into()));
        }
    } else if let Some(bf) = p.bu().bullet_font.as_deref().filter(|b| b.starts_with('+')) {
        p.bu_mut().bullet_font = Some(resolve_font_alias(bf, theme).unwrap_or_else(|| bf.into()));
    }
    if p.bu().bullet_color.is_none() && lvl.b().bu_clr.is_some() {
        p.bu_mut().bullet_color = lvl.b().bu_clr.clone();
    }
    if p.bu().bullet_size_pct.is_none() && p.bu().bullet_size_pt.is_none() {
        if lvl.b().bu_sz_pct.is_some() {
            p.bu_mut().bullet_size_pct = lvl.b().bu_sz_pct;
        } else if lvl.b().bu_sz_pt.is_some() {
            p.bu_mut().bullet_size_pt = lvl.b().bu_sz_pt;
        }
    }
    if p.end_sz.is_none() && lvl.r().sz.is_some() {
        p.end_sz = lvl.r().sz;
    }
    // bullet: inherited only when the pPr declared nothing (bullet === undefined)
    match p.bullet {
        None => {
            if lvl.b().bu_blip.is_some() {
                p.bullet = Some(true);
                p.bu_mut().bullet_image = lvl.b().bu_blip.clone();
                p.bu_mut().bullet_char = Some(lvl.b().bu_char.clone().unwrap_or_else(|| "\u{2022}".into()));
            } else if lvl.b().bu_char.is_some() {
                p.bullet = Some(true);
                p.bu_mut().bullet_char = lvl.b().bu_char.clone();
            } else if lvl.b().bu_auto_num.is_some() {
                p.bullet = Some(true);
                p.bu_mut().bullet_auto_num = lvl.b().bu_auto_num.clone();
                if lvl.b().bu_start_at.is_some() {
                    p.x_mut().more_mut().bullet_start_at = lvl.b().bu_start_at;
                }
            } else if lvl.b().bu_none == Some(true) {
                p.bullet = Some(false);
            }
        }
        Some(true) if p.bu().bullet_char.is_none() && p.bu().bullet_auto_num.is_none() => {
            // the pPr had buChar/buAutoNum without a usable char/type: complete from the cascade
            if lvl.b().bu_char.is_some() {
                p.bu_mut().bullet_char = lvl.b().bu_char.clone();
            } else if lvl.b().bu_auto_num.is_some() {
                p.bu_mut().bullet_auto_num = lvl.b().bu_auto_num.clone();
            }
        }
        Some(_) => {}
    }
    for r in &mut p.runs {
        if r.sz.is_none() && lvl.r().sz.is_some() {
            r.sz = lvl.r().sz;
        }
        if r.bold.is_none() && lvl.r().bold.is_some() {
            r.bold = lvl.r().bold;
        }
        if r.italic.is_none() && lvl.r().italic.is_some() {
            r.italic = lvl.r().italic;
        }
        if r.color.is_none() && lvl.r().color.is_some() {
            r.color = lvl.r().color.clone();
        }
        if r.underline.is_none() && lvl.r().underline == Some(true) {
            r.underline = Some(true);
            if lvl.r().deco.is_some() && r.x().deco().is_none() {
                r.x_mut().marks_mut().deco = lvl.r().deco.clone();
            }
        }
        if lvl.r().highlight.is_some() && r.x().highlight().is_none() && &*r.text != "\n" {
            r.x_mut().marks_mut().highlight = lvl.r().highlight.clone();
        }
        let ex_shadow = r.extras.as_ref().is_some_and(|e| e.fx().shadow.is_some());
        let ex_baseline = r.extras.as_ref().is_some_and(|e| e.baseline.is_some());
        let ex_cap = r.extras.as_ref().is_some_and(|e| e.cap.is_some());
        let ex_strike = r.extras.as_ref().is_some_and(|e| e.strike.is_some());
        let ex_spc = r.extras.as_ref().is_some_and(|e| e.spc.is_some());
        if r.kern.is_none() && lvl.r().kern.is_some() {
            r.kern = lvl.r().kern;
        }
        if (!ex_shadow && lvl.r().shadow.is_some())
            || (!ex_baseline && lvl.r().baseline.is_some())
            || (!ex_cap && lvl.r().cap.is_some())
            || (!ex_strike && lvl.r().strike.is_some())
            || (!ex_spc && lvl.r().spc.is_some())
        {
            let ex = r.extras.get_or_insert_with(Default::default);
            if !ex_shadow && lvl.r().shadow.is_some() {
                ex.fx_mut().shadow = lvl.r().shadow.clone();
            }
            if !ex_baseline && lvl.r().baseline.is_some() {
                ex.baseline = lvl.r().baseline;
            }
            if !ex_cap && lvl.r().cap.is_some() {
                ex.cap = lvl.r().cap.clone();
            }
            if !ex_strike && lvl.r().strike.is_some() {
                ex.strike = lvl.r().strike;
            }
            if !ex_spc && lvl.r().spc.is_some() {
                ex.spc = lvl.r().spc;
            }
        }
        if r.lang.is_none() && !theme.rules.ts_text {
            r.lang = lvl.r().lang.clone();
        }
        if !theme.rules.ts_fallback_fonts {
            // the raw latin face (alias or not) picks the theme collection of the fallback context
            let raw_latin = r.font.as_deref().or(lvl.r().font.as_deref()).map(str::to_owned);
            resolve_run_fallback(r, lvl.r(), raw_latin.as_deref(), theme);
            // Georgian, Armenian, Amharic and Vietnamese take the theme's font of their script for all of their text
            if raw_latin.is_none_or(|f| f.starts_with('+'))
                && let Some(script) = r.lang.as_deref().and_then(crate::text::fallback::latin_slot_script)
                && let Some(faces) = theme.script_fonts.as_deref()
            {
                let major = r.font.as_deref().or(lvl.r().font.as_deref()).is_some_and(|f| f.starts_with("+mj"));
                if let Some(f) = (if major { &faces.major } else { &faces.minor }).script(script).filter(|f| !f.is_empty()) {
                    r.font = Some(f.into());
                }
            }
        }
        if r.font.is_none() && lvl.r().font.is_some() {
            if let Some(f) = lvl.r().font.as_deref().and_then(|f| resolve_font_alias(f, theme)) {
                r.font = Some(f);
            }
        } else if let Some(rf) = r.font.as_deref().filter(|f| f.starts_with('+')) {
            // a run with a direct alias ("+mn-lt") resolves too
            if let Some(f) = resolve_font_alias(rf, theme) {
                r.font = Some(f);
            }
        }
        if r.font.is_none() && !theme.rules.ts_text {
            r.font = theme.fonts.as_ref().and_then(|f| f.minor.clone());
        }
    }
}

/// `+mj-ea`/`+mn-cs`… → the theme collection's own `a:ea`/`a:cs` (`""` when it has none); a face stays.
fn resolve_script_alias(face: &str, theme: &Theme) -> Box<str> {
    let sf = theme.script_fonts.as_deref();
    let pick = |major: bool, cs: bool| -> Box<str> {
        let half = sf.map(|f| if major { &f.major } else { &f.minor });
        half.and_then(|h| if cs { h.cs.as_deref() } else { h.ea.as_deref() }).unwrap_or("").into()
    };
    match face {
        "+mj-ea" => pick(true, false),
        "+mn-ea" => pick(false, false),
        "+mj-cs" => pick(true, true),
        "+mn-cs" => pick(false, true),
        f if f.starts_with('+') => "".into(),
        f => f.into(),
    }
}

/// The fallback context of a run after the cascade (`!ts_fallback_fonts`): the run's own `a:ea`/`a:cs` (read by
/// `read_run` into a provisional [`FontFallback`]) or the level's, aliases resolved through the theme, the language, the
/// collection and the theme's script entries for that language. A run with nothing to say (no face and a language
/// without such a script) keeps no context.
fn resolve_run_fallback(r: &mut Run, lvl: &LvlRun, raw_latin: Option<&str>, theme: &Theme) {
    let own = r.extras.as_mut().and_then(|e| e.font_fallback.take());
    let own_ea = own.as_ref().map(|f| f.ea.clone()).filter(|s| !s.is_empty());
    let own_cs = own.as_ref().map(|f| f.cs.clone()).filter(|s| !s.is_empty());
    let raw_ea = own_ea.or_else(|| lvl.ea.clone());
    let raw_cs = own_cs.or_else(|| lvl.cs.clone());
    let ea_explicit = raw_ea.as_deref().is_some_and(|f| !f.is_empty() && !f.starts_with('+'));
    let ea = raw_ea.as_deref().map_or_else(|| "".into(), |f| resolve_script_alias(f, theme));
    let cs = raw_cs.as_deref().map_or_else(|| "".into(), |f| resolve_script_alias(f, theme));
    let lang: Option<Box<str>> = r.lang.clone().or_else(|| lvl.lang.clone()).filter(|l| !l.is_empty());
    let major = raw_latin.is_some_and(|f| f.starts_with("+mj"));
    let wanted = crate::text::fallback::scripts_for_lang(lang.as_deref());
    let half = theme.script_fonts.as_deref().map(|f| if major { &f.major } else { &f.minor });
    let scripts: Vec<(Box<str>, Box<str>)> =
        wanted.iter().filter_map(|w| half.and_then(|h| h.script(w)).map(|t| ((*w).into(), t.into()))).collect();
    let fb = FontFallback { lang, ea, ea_explicit, cs, major, scripts };
    let needed = !fb.ea.is_empty() || !fb.cs.is_empty() || !wanted.is_empty();
    if needed {
        r.x_mut().font_fallback = Some(Box::new(fb));
    } else if r.extras.as_deref().is_some_and(|e| *e == RunExtras::EMPTY) {
        // the provisional context was the only extra: drop the box again
        r.extras = None;
    }
}

/// `masterStyleFor` (`text-style.ts:336`): the master style by the placeholder's family.
pub fn master_style_for<'c>(ctx: &'c TextStyleContext, ph_type: Option<&str>) -> &'c StyleLevels {
    match ph_type {
        Some("title" | "ctrTitle") => &ctx.title_style,
        Some("body" | "subTitle") => &ctx.body_style,
        // a picture, a table, a chart… holds text as the body does
        Some("dt" | "ftr" | "sldNum" | "hdr") | None => &ctx.other_style,
        Some(_) if !ctx.ts => &ctx.body_style,
        _ => &ctx.other_style,
    }
}

/// `applyShapeTextCascade` (`text-style.ts:347`): the complete cascade on a shape (item A plus the
/// fontRef of item B). `ph_keys` are the candidate keys of the placeholder in preference order (the
/// first present in the map wins); `master_keys` the same for the master (by type only).
pub fn apply_shape_text_cascade(sh: &mut Shape, ctx: &TextStyleContext, theme: &Theme, ph_keys: &[String], master_keys: &[String]) {
    let Some(tb) = sh.tx_body.as_deref_mut() else { return };
    let sf = sh.style_font.as_deref().unwrap_or(&StyleFont { color: None, idx: None });
    // EXCLUSIVE layers (measured): a non-placeholder shape uses only the presentation's
    // defaultTextStyle; a placeholder only the master's style
    let is_ph = sh.ph_type.is_some() || sh.ph_idx.is_some();
    let mut layers: Vec<&StyleLevels> = vec![if is_ph { master_style_for(ctx, sh.ph_type.as_deref()) } else { &ctx.default_style }];
    // fontRef of `<p:style>`: colour/font default of the themed shape — above the master txStyles,
    // below the placeholder lstStyles
    let font_layer;
    if sf.color.is_some() || sf.idx.is_some() {
        let font = match sf.idx.as_deref() {
            Some("major") => theme.fonts.as_ref().and_then(|f| f.major.clone()),
            Some("minor") => theme.fonts.as_ref().and_then(|f| f.minor.clone()),
            _ => None,
        };
        let lvl = TextStyleLevel {
            run: Some(Box::new(LvlRun {
                color: sf.color.clone(),
                font,
                ea: match sf.idx.as_deref() {
                    Some("major") if !theme.rules.ts_fallback_fonts => Some("+mj-ea".into()),
                    Some("minor") if !theme.rules.ts_fallback_fonts => Some("+mn-ea".into()),
                    _ => None,
                },
                cs: match sf.idx.as_deref() {
                    Some("major") if !theme.rules.ts_fallback_fonts => Some("+mj-cs".into()),
                    Some("minor") if !theme.rules.ts_fallback_fonts => Some("+mn-cs".into()),
                    _ => None,
                },
                ..LvlRun::default()
            })),
            ..TextStyleLevel::default()
        };
        font_layer = Box::new(core::array::from_fn::<TextStyleLevel, 9, _>(|_| lvl.clone()));
        layers.push(&font_layer);
    }
    // the layout matches by idx/type; the MASTER only by type (the master's idx is another numbering)
    for (map, keys) in [(&ctx.master_ph, master_keys), (&ctx.layout_ph, ph_keys)] {
        for key in keys {
            if let Some(ls) = map.get(key) {
                layers.push(ls);
                break;
            }
        }
    }
    if let Some(ls) = tb.lst_style.as_deref() {
        layers.push(ls);
    }
    let merged = merge_style_levels(&layers);
    apply_text_styles(tb, &merged, theme);
}
