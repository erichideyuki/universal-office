//! The text of a printed cell where Excel puts it (measured: `sheet/cells` of the conformance corpus, 600 dpi dots; `pad` is
//! [`PFont::pad`]): the runs of a rich text, wrapping, the alignments, indent, shrink to fit, turned and stacked text, and
//! the width a General number gives itself.
//!
//! - A line begins `pad` inside the cell and ends `pad` - 8 (right) or `pad` - 10 (justified) before its end; an indent is
//!   three spaces of the Normal font.
//! - The first line's baseline is 8 dots and the ascent under the top, the last one's the descent and a dot over the bottom,
//!   a centred block's in the middle of what the rows of its lines leave.
//! - A General number takes one character less than the column has; one of a single character is never `#`.
//! - A superscript is raised half an em and a subscript lowered a fifth, both 2/3 of the size.

use std::cell::RefCell;
use std::collections::HashMap;

use uo_jsnum::math;

use super::print_cells::Crossed;
use super::{BLACK, Css, DEV, Fonts, PFont, PT, PageItems, Placed, RFont, SheetPlan, TextItem, resolve};
use crate::book::Book;
use crate::export::model::{Ctx, Grid, GridCell, GridRow, TsCell, at};
use crate::grid::CellPaint;
use crate::read::model::{CellXf, Font, RunProps};

/// The resolved fonts of a sheet by `fonts[]` id, bold and italic.
pub(super) type FontCache = HashMap<(usize, bool, bool), CachedFont>;

/// A font of the cells of a sheet.
pub(super) struct CachedFont {
    pub f: RFont,
    /// The width of its digits on the screen (px).
    mdw: Option<f64>,
}

impl CachedFont {
    pub fn new(fonts: &Fonts, family: &str, bold: bool, italic: bool, size: f64, zoom: f64) -> Self {
        let f = resolve(fonts, family, bold, italic, size, zoom);
        let on_screen = f.emp / (zoom / 100.0) * 72.0 / super::DPI;
        let mdw = crate::grid::excel_mdw(Some(&f.family), on_screen).map(f64::from);
        CachedFont { f, mdw }
    }
}

/// How a run of a cell's text looks.
#[derive(Clone)]
struct Look {
    f: RFont,
    color: Css,
    underline: Option<Under>,
    strike: bool,
    italic: bool,
    /// Down from the line's baseline (dots).
    shift: f64,
}

#[derive(Clone, Copy, PartialEq, Eq)]
struct Under {
    double: bool,
    /// The width of the cell, at the descent.
    accounting: bool,
}

impl Under {
    fn of(style: Option<&str>) -> Self {
        Under { double: style.is_some_and(|s| s.starts_with("double")), accounting: style.is_some_and(|s| s.ends_with("Accounting")) }
    }
}

/// A cell's text with the look of each unit.
struct Text<'a> {
    fonts: &'a Fonts,
    looks: Vec<Look>,
    units: Vec<u16>,
    look: Vec<u16>,
    rtl: bool,
    /// The font of the cell, and the width of its digits on the screen (px).
    base: RFont,
    mdw: Option<f64>,
    /// [`Text::char_width`].
    chars: RefCell<HashMap<(u16, u16, u16), f64>>,
}

impl Text<'_> {
    /// The stretches of one look in `a..b`.
    fn runs(&self, a: usize, b: usize) -> Vec<(usize, usize, usize)> {
        let mut out: Vec<(usize, usize, usize)> = Vec::new();
        for i in a..b.min(self.units.len()) {
            let k = usize::from(self.look.get(i).copied().unwrap_or(0));
            match out.last_mut() {
                Some((_, to, l)) if *l == k => *to = i + 1,
                _ => out.push((i, i + 1, k)),
            }
        }
        out
    }

    fn slice(&self, a: usize, b: usize) -> &[u16] {
        self.units.get(a..b).unwrap_or(&[])
    }

    fn width(&self, a: usize, b: usize) -> f64 {
        if let [k] = self.looks.as_slice() {
            return self.fonts.line_width(k.f.var, self.slice(a, b.min(self.units.len())), k.f.emp, self.rtl);
        }
        let one = |&(a, b, l): &(usize, usize, usize)| {
            self.looks.get(l).map_or(0.0, |k| self.fonts.line_width(k.f.var, self.slice(a, b), k.f.emp, self.rtl))
        };
        self.runs(a, b).iter().map(one).sum()
    }

    /// The end of `a..b` without its spaces.
    fn trimmed(&self, a: usize, b: usize) -> usize {
        let mut e = b;
        while e > a && self.units.get(e - 1) == Some(&0x20) {
            e -= 1;
        }
        e
    }

    /// Of a line, what is over it and under it, its row, and its height alone, without the space between two rows.
    fn metrics(&self, a: usize, b: usize) -> (f64, f64, f64, f64) {
        let mut m = (0.0, 0.0, 0.0, 0.0);
        let runs = self.runs(a, b);
        let of = runs.iter().filter_map(|r| self.looks.get(r.2)).chain(self.looks.first().filter(|_| runs.is_empty()));
        for l in of {
            let p = l.f.p();
            // a raised or lowered run counts as one of the text's size
            let full = if l.shift == 0.0 { p } else { PFont { emp: math::round(l.f.emp * 1.5), ..p } };
            m = (
                math::max(m.0, full.top()),
                math::max(m.1, full.descent()),
                math::max(m.2, full.row()),
                math::max(m.3, full.top() + full.under_row() + DEV),
            );
        }
        m
    }

    /// What a line has under it at 100 %, its lowered texts too.
    fn descent(&self, a: usize, b: usize) -> f64 {
        let runs = self.runs(a, b);
        let of = runs.iter().filter_map(|r| self.looks.get(r.2)).chain(self.looks.first().filter(|_| runs.is_empty()));
        of.fold(0.0, |d, l| {
            let p = l.f.at_full_size();
            // lowered by a fifth of the text's size, which is half again its own
            let lowered = if l.shift > 0.0 { p.emp * 1.5 * 0.2 } else { 0.0 };
            math::max(d, math::floor(lowered + math::max(p.descent(), p.under_row())))
        })
    }

    /// Lines of at most `max` dots: `(from, to, ends a paragraph)`. A word that is wider is cut where it fits.
    fn wrap(&self, max: f64) -> Vec<(usize, usize, bool)> {
        #[cfg(feature = "shape")]
        let shaped = super::super::print_shape::needs_shaping(&self.units, self.rtl);
        #[cfg(not(feature = "shape"))]
        let shaped = false;
        let n = self.units.len();
        let mut out = Vec::new();
        let mut from = 0;
        while from <= n {
            let end = self.units.get(from..).and_then(|s| s.iter().position(|&u| u == 0x0A)).map_or(n, |i| from + i);
            // `\r\n` is one break
            let stop = if end > from && self.units.get(end - 1) == Some(&0x0D) { end - 1 } else { end };
            let mut line = from;
            let mut k = from;
            // the width of `line..k`
            let mut so_far = 0.0;
            while k < stop {
                let mut e = k;
                while e < stop && self.units.get(e) != Some(&0x20) {
                    e += 1;
                }
                while e < stop && self.units.get(e) == Some(&0x20) {
                    e += 1;
                }
                let word = self.trimmed(k, e);
                if k > line {
                    let sum = so_far + self.width(k, word);
                    // a shaped line is not always as wide as its words are, but nearly: it is shaped whole again only when that
                    // can decide
                    let over = if shaped && (sum - max).abs() < max * 0.05 { self.wider(line, word, max) } else { sum > max };
                    if !over {
                        so_far += self.width(k, e);
                        k = e;
                        continue;
                    }
                    out.push((line, k, false));
                    line = k;
                }
                // the word alone: as many characters as fit, one at least, and its spaces with the last one
                while !shaped || self.wider(line, word, max) {
                    let cut = self.fitting(line, word, max);
                    let cut = if cut == word { e } else { cut };
                    if cut >= e {
                        break;
                    }
                    out.push((line, cut, false));
                    line = cut;
                }
                so_far = self.width(line, e);
                k = e;
            }
            out.push((line, stop, true));
            from = end + 1;
        }
        out
    }

    /// Whether `a..b` is wider than `max`; of a long word only the start is measured, not all of it at each line.
    fn wider(&self, a: usize, b: usize, max: f64) -> bool {
        let mut n: usize = 8;
        loop {
            let to = b.min(a.saturating_add(n));
            if self.width(a, to) > max {
                return true;
            }
            if to >= b {
                return false;
            }
            n = n.saturating_mul(2);
        }
    }

    /// The width of one character. A shaped one, or one of another font, costs what a line does, and a text has few different.
    fn char_width(&self, a: usize, b: usize) -> f64 {
        let (unit, look) = (self.units.get(a).copied().unwrap_or(0), self.look.get(a).copied().unwrap_or(0));
        if unit < 0x80 {
            return self.width(a, b);
        }
        let key = (look, unit, if b > a + 1 { self.units.get(a + 1).copied().unwrap_or(0) } else { 0 });
        if let Some(w) = self.chars.borrow().get(&key) {
            return *w;
        }
        let w = self.width(a, b);
        self.chars.borrow_mut().insert(key, w);
        w
    }

    fn fitting(&self, a: usize, b: usize, max: f64) -> usize {
        let mut w = 0.0;
        let mut i = a;
        while i < b {
            let high = |u: Option<&u16>| u.is_some_and(|u| (0xd800..0xdc00).contains(u));
            let next = (i + 1 + usize::from(high(self.units.get(i)) && i + 1 < b)).min(b);
            w += self.char_width(i, next);
            if w > max && i > a {
                return i;
            }
            i = next;
        }
        b
    }
}

/// The underline's middle under the baseline and its thickness, in ems. The open twins of Office's fonts have other lines
/// than the fonts they stand for.
fn underline(fonts: &Fonts, f: &RFont) -> (f64, f64) {
    let (pos, thick, upem) = match &*f.family {
        "calibri" => (232.0, 134.0, 2048.0),
        "arial" => (217.0, 150.0, 2048.0),
        "times new roman" => (223.0, 100.0, 2048.0),
        "aptos" | "aptos narrow" | "aptos display" => (100.0, 50.0, 2048.0),
        _ => fonts.vars.get(f.var).map_or((205.0, 102.0, 2048.0), |v| {
            let m = v.face.metrics();
            (-f64::from(m.underline_position), f64::from(m.underline_thickness), f64::from(m.units_per_em.max(1)))
        }),
    };
    ((pos + thick / 2.0) / upem, thick / upem)
}

/// The lines under and through a text of `size` points `w` wide: `(down from the baseline, thickness)` in points.
pub(super) fn decorations(fonts: &Fonts, t: &TextItem) -> Vec<(f64, f64)> {
    let mut out = Vec::new();
    if t.underline == 0 && !t.strike {
        return out;
    }
    let f = RFont {
        var: t.var,
        family: t.family.clone(),
        m: fonts.metrics(&t.family, false, t.var),
        emp: t.size_pt / PT,
        full: t.size_pt / PT,
        size_pt: t.size_pt,
    };
    let (mid, thick) = underline(fonts, &f);
    match t.underline {
        0 => {}
        1 => out.push((mid * t.size_pt, thick * t.size_pt)),
        _ => out.extend([mid - thick, mid + thick].map(|m| (m * t.size_pt, thick * t.size_pt))),
    }
    if t.strike {
        out.push((-0.25 * t.size_pt, thick * t.size_pt));
    }
    out
}

/// What the text of a cell is placed by.
pub(super) struct Args<'a, 'b> {
    pub book: &'a Book,
    pub fonts: &'a Fonts,
    pub cache: &'a mut FontCache,
    /// `SheetGeom::row_descent` of the row.
    pub row_desc: f64,
    /// A pixel of the screen (dots).
    pub px: f64,
    pub buf: &'b mut uo_numfmt::FormatBuf,
    pub plan: &'a SheetPlan,
    pub grid: &'a mut Grid,
    pub row: &'a GridRow,
    pub paint: CellPaint,
    /// The palette of `paint`.
    pub pal: &'a crate::grid::paint_rules::Palette,
    pub r: u32,
    pub c: u32,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub g: &'a GridCell,
    /// The cell is on another page: only the text that comes over is drawn.
    pub outside: bool,
    pub prows: &'a Placed,
    pub pcols: &'a Placed,
    pub cols: &'a [(u32, f64)],
    pub area_x: &'a [f64],
    pub page_of: &'b dyn Fn(f64) -> f64,
    pub clip_x: [f64; 2],
}

/// The base font of a cell and its runs: the units with the look of each.
fn text_of<'a>(a: &mut Args<'a, '_>, xf: Option<&CellXf>, zoom: f64) -> Text<'a> {
    let styles = &a.book.styles;
    let font: Option<&Font> = xf.and_then(|x| at(&styles.fonts, x.font_id));
    let fid = xf.and_then(|x| uo_jsnum::conv::js_index(x.font_id, styles.fonts.len())).unwrap_or(0);
    let plan: &'a SheetPlan = a.plan;
    let family = plan.geom.families.get(fid).and_then(Option::as_deref).unwrap_or(&plan.normal.family);
    let size = font.and_then(|f| f.size).unwrap_or(a.plan.geom.normal_size);
    let black = a.plan.setup.black_and_white;
    let paint = a.paint.font;
    let color = if black { None } else { a.g.color.clone().or_else(|| paint.color.map(|c| a.pal.text(c))) }.map_or(BLACK, Css::from);
    let fonts = a.fonts;
    let cached = a
        .cache
        .entry((fid, paint.bold, paint.italic))
        .or_insert_with(|| CachedFont::new(fonts, family, paint.bold, paint.italic, size, zoom));
    let (base, mdw) = (cached.f.clone(), cached.mdw);
    let raised = |f: RFont, va: Option<&str>| -> (RFont, f64) {
        let Some(va) = va else { return (f, 0.0) };
        let emp = math::round(f.emp * 2.0 / 3.0);
        let shift = if va == "superscript" { -math::round(f.emp / 2.0) } else { math::round(f.emp * 0.2) };
        (RFont { emp, full: math::round(f.full * 2.0 / 3.0), size_pt: emp * PT, ..f }, shift)
    };
    let of_cell = |va: Option<&str>| {
        let (f, shift) = raised(base.clone(), va);
        let style = font.and_then(|f| f.underline_style);
        Look {
            f,
            color: color.clone(),
            underline: paint.underline.then(|| Under::of(style)),
            strike: paint.strike,
            italic: paint.italic,
            shift,
        }
    };
    let mut t = Text {
        fonts,
        looks: Vec::new(),
        units: Vec::new(),
        look: Vec::new(),
        rtl: false,
        base: base.clone(),
        mdw,
        chars: RefCell::default(),
    };
    match a.g.print.as_ref().and_then(|p| p.rich.as_ref()) {
        Some(rich) => {
            for run in rich.runs(a.book) {
                let p: Option<&RunProps> = run.props.and_then(|id| a.book.run_props.get(id));
                let look = match p {
                    // a run without properties is as the cell
                    None => of_cell(None),
                    Some(p) => {
                        let (bold, italic) = (p.bold.unwrap_or(false), p.italic.unwrap_or(false));
                        let f = resolve(fonts, p.font.as_deref().unwrap_or(family), bold, italic, p.size.unwrap_or(size), zoom);
                        let (f, shift) = raised(f, p.vert_align);
                        // with properties and without a colour it is black, whatever the cell's is
                        let color = p.color.clone().filter(|_| !black).map_or(BLACK, Css::from);
                        let underline = p.underline.unwrap_or(false).then_some(Under::of(p.underline_style));
                        Look { f, color, underline, strike: p.strike.unwrap_or(false), italic, shift }
                    }
                };
                let k = u16::try_from(t.looks.len()).unwrap_or(u16::MAX);
                t.looks.push(look);
                t.units.extend(run.text.as_js().units());
                t.look.resize(t.units.len(), k);
            }
        }
        None => {
            t.looks.push(of_cell(font.and_then(|f| f.vert_align)));
            t.units.extend_from_slice(&a.g.text);
            t.look.resize(t.units.len(), 0);
        }
    }
    t
}

fn font_of<'a>(xf: Option<&CellXf>, styles: &'a crate::read::model::Styles) -> Option<&'a Font> {
    xf.and_then(|x| at(&styles.fonts, x.font_id))
}

/// Whether the cell's text goes on several lines.
pub(super) fn wraps(xf: &CellXf) -> bool {
    let is = |a: &Option<String>| matches!(a.as_deref(), Some("justify" | "distributed"));
    xf.wrap_text || is(&xf.horizontal) || is(&xf.vertical)
}

/// The General number `v` in a column `px` pixels wide of a font whose digits have `mdw`.
/// `text` is the number in a column wide enough.
/// `None`: as it is.
fn general(v: f64, text: &[u16], px: f64, mdw: f64, loc: &uo_numfmt::FormatLocale, buf: &mut uo_numfmt::FormatBuf) -> Option<Vec<u16>> {
    let places = math::max(1.0, math::min(11.0, math::floor(px / math::max(1.0, mdw)) - 1.0));
    // the sign takes a place
    let places = places - f64::from(u8::from(v < 0.0));
    // what fits with all its digits is not rounded
    if (text.len() as f64) <= places && !text.contains(&u16::from(b'E')) {
        return None;
    }
    let mut out = String::new();
    uo_numfmt::format_general_into(v, loc, uo_jsnum::conv::to_int32(places), buf, &mut out);
    let units: Vec<u16> = out.encode_utf16().collect();
    let long = units.len() as f64 > math::max(1.0, places + f64::from(u8::from(v < 0.0)));
    Some(if long { Vec::new() } else { units })
}

struct Place {
    x: f64,
    w: f64,
    y: f64,
    h: f64,
    merged: bool,
}

#[allow(clippy::too_many_lines)]
pub(super) fn cell_text(items: &mut PageItems, crossed: &mut Vec<Crossed>, mut a: Args<'_, '_>, loc: &uo_numfmt::FormatLocale) {
    let styles = &a.book.styles;
    let xf = a.g.xf.and_then(|s| at(&styles.cell_xfs, s));
    let zoom = a.plan.zoom;
    let mut text = text_of(&mut a, xf, zoom);
    let Some(rf) = text.looks.first().map(|l| l.f.clone()) else { return };
    let p = rf.p();
    // the cell's own font, whatever the runs of a rich text are; of a raised or lowered text it is the smaller one
    let pad = if a.g.print.as_ref().is_some_and(|p| p.rich.is_some()) { text.base.p().pad() } else { p.pad() };
    let b = match a.grid.merge_at(a.r, a.c) {
        None => Place { x: a.x, w: a.w, y: a.y, h: a.h, merged: false },
        Some(mg) => {
            if mg.r0 != f64::from(a.r) || mg.c0 != f64::from(a.c) || a.outside {
                return;
            }
            let of = |p: &Placed, from: f64, to: f64, or: f64| {
                let inside = super::print_cells::between(p, |id| f64::from(id) < from, |id| f64::from(id) <= to);
                (inside.first().map_or(or, |q| q.1), inside.iter().map(|q| q.2).sum::<f64>())
            };
            let ((x, w), (y, h)) = (of(a.pcols, mg.c0, mg.c1, a.x), of(a.prows, mg.r0, mg.r1, a.y));
            Place { x, w, y, h, merged: true }
        }
    };
    let facts = a.g.print.as_deref();
    let numeric = a.g.numeric;
    let turn = xf.and_then(|x| x.text_rotation).unwrap_or(0.0);
    let ha = xf.and_then(|x| x.horizontal.as_deref()).filter(|h| !h.is_empty() && *h != "general");
    let general_ha = if facts.is_some_and(|f| f.center) {
        "center"
    } else if numeric || crate::view::text::general_is_right(&a.g.text) {
        "right"
    } else {
        "left"
    };
    let order = xf.and_then(|x| x.reading_order).map_or(0, |v| if v == 1.0 || v == 2.0 { uo_jsnum::conv::to_uint8(v) } else { 0 });
    text.rtl = crate::view::text::base_is_rtl(order, &a.g.text);
    let va = xf.and_then(|x| x.vertical.as_deref()).unwrap_or("bottom");
    // the space an indent takes, on the side of the alignment
    let level = xf.and_then(|x| x.indent).filter(|v| *v > 0.0).map_or(0.0, |v| math::min(v, 250.0));
    let spaces = || 3.0 * a.fonts.width(a.plan.normal.var, &[0x20], a.plan.normal.emp);
    let indent = if level > 0.0 && matches!(ha, Some("left" | "right" | "distributed")) { level * spaces() } else { 0.0 };

    if turn != 0.0 {
        turned(items, &a, &text, &b, turn, ha, va, xf.is_some_and(wraps));
        return;
    }
    let wrap = !numeric && xf.is_some_and(wraps);
    // the pad of a text that shrank is that of its size
    let (pad0, mut pad) = (pad, pad);
    let ends = |i: usize| 2.0 * pad0 - i as f64;
    let mut hashes = 0.0;
    if numeric && !wrap {
        let fit = |s: &[u16]| a.fonts.width(rf.var, s, rf.emp) <= b.w - ends(0) - indent;
        let shrink = xf.is_some_and(|x| x.shrink_to_fit);
        if let Some(v) = facts.and_then(|f| f.general) {
            let mdw = text.mdw.unwrap_or(a.plan.geom.mdw_s);
            // the column in screen pixels
            if let Some(t) = general(v, &a.g.text, math::round((b.w - indent) / a.px), mdw, loc, a.buf) {
                text.units = t;
            }
        } else if !shrink && !fit(&text.units) {
            text.units.clear();
        }
        if text.units.is_empty() {
            // each `#` has the place of a digit
            let hash = p.mdw();
            let n = if hash > 0.0 { math::floor((b.w - ends(0)) / hash) } else { 0.0 };
            // a column of a pixel or two still shows one
            let n = if b.w > 0.0 { math::max(1.0, n) } else { 0.0 };
            hashes = n;
            text.units = vec![u16::from(b'#'); uo_jsnum::conv::to_uint32(math::min(n, 4096.0)) as usize];
        }
        text.look.clear();
        text.look.resize(text.units.len(), 0);
    }
    let n = text.units.len();
    // without wrapping only the first line of the text shows
    let one = text.units.iter().position(|&u| u == 0x0A || u == 0x0D).unwrap_or(n);
    let mut lines = if wrap {
        text.wrap(math::max(1.0, b.w - ends(10) - indent * if ha == Some("distributed") { 2.0 } else { 1.0 }))
    } else {
        vec![(0, one, true)]
    };
    if xf.is_some_and(|x| x.shrink_to_fit) && !wrap {
        let (w, room) = (text.width(0, one), b.w - ends(10) - indent);
        if w > room && room > 0.0 {
            for l in &mut text.looks {
                l.f.emp = math::max(1.0, math::floor(l.f.emp * room / w));
                l.f.size_pt = l.f.emp * PT;
            }
            pad = text.looks.first().map_or(pad, |l| l.f.p().pad());
        }
    }
    if ha == Some("fill") {
        let w = text.width(0, one);
        let times = if w > 0.0 { math::floor((b.w - ends(0)) / w) } else { 1.0 };
        let times = uo_jsnum::conv::to_uint32(math::max(1.0, math::min(times, 1024.0))) as usize;
        // no more than a cell holds: characters without a width would fill nothing
        let times = times.min((32_767 / one.max(1)).max(1));
        text.units = text.slice(0, one).repeat(times);
        text.look = text.look.get(..one).unwrap_or(&[]).repeat(times);
        lines = vec![(0, text.units.len(), true)];
    }

    // the baselines
    let m: Vec<(f64, f64, f64, f64)> = lines.iter().map(|l| text.metrics(l.0, l.1)).collect();
    let total: f64 = m.iter().map(|m| m.2).sum();
    let last = m.last().copied().unwrap_or_default();
    let spread = matches!(va, "justify" | "distributed") && lines.len() > 1;
    let gap = if spread { math::max(0.0, (b.h - total) / (lines.len() - 1) as f64) } else { 0.0 };
    let top = match va {
        "top" | "justify" => b.y,
        "distributed" if spread => b.y,
        "center" | "distributed" => {
            // the first line is as high as its glyphs
            let over = (b.h - total - m.first().map_or(0.0, |f| f.3 - f.2)) / 2.0;
            b.y + if over < 0.0 { math::ceil(over) } else { math::floor(over) }
        }
        // the last line stands on the row's largest descent, the one of a merged range on its own
        _ => {
            let geom = &a.plan.geom;
            let px = if b.merged {
                let size = font_of(xf, styles).and_then(|f| f.size).unwrap_or(geom.normal_size);
                math::max(
                    geom.descent_px(None, geom.normal_size, geom.normal_bold),
                    geom.descent_px(Some(&text.base.family), size, a.paint.font.bold),
                )
            } else {
                a.row_desc
            };
            let mut under = geom.under(px, &a.plan.normal);
            if facts.is_some_and(|f| f.rich.is_some()) && !b.merged {
                // a rich text is as much over that as its last line goes less down
                let own = lines.last().map_or(0.0, |l| text.descent(l.0, l.1));
                under = math::max(under, 2.0 * under - own);
            }
            let k = zoom / 100.0;
            b.y + b.h + DEV - (under + DEV) * k - (total - last.2) - last.0 - DEV
        }
    };
    let mut bases = Vec::with_capacity(lines.len());
    let mut y = top;
    for l in &m {
        bases.push(y + DEV + l.0);
        y += l.2 + gap;
    }

    // the horizontal clip: the cell, or the empty cells it overflows
    let first_w = lines.first().map_or(0.0, |l| text.width(l.0, l.1));
    // `#`s are always at the right, 46.5 dots each and 15.5 from the end
    let ha = if hashes > 0.0 { "right" } else { ha.unwrap_or(general_ha) };
    let (mut clip_l, mut clip_r) = (b.x, b.x + b.w);
    let mut across = (b.x, b.w);
    if !numeric && !wrap && !b.merged && ha != "fill" {
        let ci = a.cols.binary_search_by_key(&a.c, |x| x.0).unwrap_or(0);
        let (row, cols, r, styles) = (a.row, a.cols, a.r, styles);
        let grid = &mut *a.grid;
        let mut empty = |k: usize| -> bool {
            cols.get(k).is_some_and(|&(cc, _)| row.get(cc).is_none_or(|g| g.text.is_empty()) && grid.merge_at(r, cc).is_none())
        };
        let edge = |k: usize| (a.page_of)(a.area_x.get(k).copied().unwrap_or(0.0));
        if ha == "centerContinuous" {
            let goes_on = |k: usize| {
                let of = |g: &GridCell| g.xf.and_then(|s| at(&styles.cell_xfs, s)).and_then(|x| x.horizontal.as_deref());
                cols.get(k).and_then(|c| row.get(c.0)).and_then(of) == Some("centerContinuous")
            };
            let mut k = ci + 1;
            while k < cols.len() && goes_on(k) && empty(k) {
                k += 1;
            }
            across.1 = edge(k) - b.x;
            clip_r = edge(k);
        }
        if first_w > across.1 - 2.0 * pad - indent {
            if matches!(ha, "left" | "center" | "centerContinuous") {
                let mut k = ci + 1;
                // from the end of the cells it is centred across
                while k < cols.len() && (edge(k) + 0.5 < clip_r || empty(k)) {
                    k += 1;
                }
                clip_r = math::max(clip_r, edge(k));
            }
            if matches!(ha, "right" | "center" | "centerContinuous") {
                let mut k = ci;
                while k > 0 && empty(k - 1) {
                    k -= 1;
                }
                clip_l = edge(k);
            }
        }
    }
    // inside the page's band
    clip_l = math::max(clip_l, math::min(a.clip_x[0], b.x));
    clip_r = math::min(clip_r, math::max(a.clip_x[1], b.x + b.w));
    if a.outside {
        clip_l = math::max(clip_l, a.clip_x[0]);
        clip_r = math::min(clip_r, a.clip_x[1]);
    }
    if clip_r <= clip_l {
        return;
    }
    let clip = [clip_l, b.y, clip_r, b.y + b.h];
    let cell = [b.x, b.x + b.w];
    for ((&(from, to, ends_par), &base), m) in lines.iter().zip(&bases).zip(&m) {
        // a line past the cell's edge
        if base - m.0 >= math::min(clip[3], a.plan.page_h) || base + m.1 <= math::max(clip[1], 0.0) {
            continue;
        }
        let end = text.trimmed(from, to);
        let (left, right) = (b.x + pad + indent, b.x + b.w - (pad - 10.0) - indent);
        // an indent wider than the cell leaves the middle
        let (left, right) = if left <= right || ha != "distributed" { (left, right) } else { ((left + right) / 2.0, (left + right) / 2.0) };
        if (ha == "justify" && !ends_par) || ha == "distributed" {
            words(items, &text, (from, end), base, (left, right), ha == "distributed", clip, cell);
            continue;
        }
        // the space a line was broken at counts
        let w = text.width(from, to);
        // the text box of a cell is 8 dots right of the column
        let x = match ha {
            "right" if hashes > 0.0 => b.x + b.w - 46.5 * hashes - 15.5,
            "right" => b.x + b.w - (pad - DEV) - w - indent,
            "center" | "centerContinuous" => across.0 + (across.1 - w) / 2.0 + DEV,
            _ => left,
        };
        // a number wider than its cell begins with it
        let x = if numeric { math::max(x, b.x - 5.0) } else { x };
        // nothing of it shows: a cell of another page that does not reach this one
        if x + w <= clip_l || x >= clip_r {
            continue;
        }
        crossed.push((a.r, math::max(x, clip_l), math::min(x + w, clip_r)));
        put(items, &text, (from, to), x, base, Some(clip), cell, matches!(ha, "center"), None);
        // under a number only as long as it is
        let under = if numeric { (x, x + w) } else { (b.x + pad, b.x + b.w - (pad - 2.0 * DEV)) };
        // Excel cuts what goes over the bottom of a row that is only as high as its text and the lines under it
        let lines_px = super::accounting_px(font_of(xf, styles), font_of(xf, styles).and_then(|f| f.size).unwrap_or(0.0));
        let bottom = if b.h <= m.2 + lines_px * a.px + 1.0 { clip[3] } else { f64::INFINITY };
        accounting(items, &text, (from, to), base, under, bottom);
    }
}

/// Draws a stretch of the text from `x`; `turn` is clockwise, in radians, about the start.
#[allow(clippy::too_many_arguments)]
fn put(
    items: &mut PageItems,
    t: &Text<'_>,
    (from, to): (usize, usize),
    x: f64,
    base: f64,
    clip: Option<[f64; 4]>,
    cell: [f64; 2],
    centered: bool,
    turn: Option<f64>,
) {
    let mut runs = t.runs(from, to);
    // the runs of a right-to-left line are placed from its right
    if t.rtl {
        runs.reverse();
    }
    let mut dx = 0.0;
    for (i, &(a, b, l)) in runs.iter().enumerate() {
        let Some(l) = t.looks.get(l) else { continue };
        let units = t.slice(a, b).to_vec();
        let w = t.fonts.line_width(l.f.var, &units, l.f.emp, t.rtl);
        let (cos, sin) = turn.map_or((1.0, 0.0), |r| (math::cos(r), math::sin(r)));
        items.texts.push(TextItem {
            var: l.f.var,
            family: l.f.family.clone(),
            size_pt: l.f.size_pt,
            x: x + dx * cos - l.shift * sin,
            base: base + dx * sin + l.shift * cos,
            text: units,
            color: l.color.clone(),
            clip,
            underline: l.underline.filter(|u| !u.accounting).map_or(0, |u| 1 + u8::from(u.double)),
            strike: l.strike,
            rtl: t.rtl,
            cell: Some(cell),
            centered,
            turn: turn.unwrap_or(0.0),
        });
        dx += w;
        // the overhang of an italic run before an upright one
        if l.italic && runs.get(i + 1).and_then(|r| t.looks.get(r.2)).is_some_and(|n| !n.italic) {
            dx += math::round(l.f.emp * 0.2);
        }
    }
}

/// The accounting underline: under the whole cell, at the descent.
fn accounting(items: &mut PageItems, t: &Text<'_>, (from, to): (usize, usize), base: f64, (x0, x1): (f64, f64), bottom: f64) {
    let look = t.runs(from, to).first().and_then(|r| t.looks.get(r.2));
    let Some((l, u)) = look.and_then(|l| Some((l, l.underline.filter(|u| u.accounting)?))) else { return };
    let thick = underline(t.fonts, &l.f).1 * l.f.emp;
    let first = base + l.f.m.win_descent * l.f.emp / l.f.m.upem + thick / 2.0;
    for k in 0..1 + u8::from(u.double) {
        let y = first + f64::from(k) * 2.0 * thick;
        // the second line is cut at the bottom of the cell
        let (top, end) = (y - thick / 2.0, math::min(y + thick / 2.0, bottom));
        if end > top {
            let y = (top + end) / 2.0;
            items.lines.push(([x0, y, x1, y], end - top, l.color.to_string(), &[]));
        }
    }
}

/// The words of a justified or distributed line, with the room left between them.
#[allow(clippy::too_many_arguments)]
fn words(
    items: &mut PageItems,
    t: &Text<'_>,
    (from, to): (usize, usize),
    base: f64,
    (left, right): (f64, f64),
    distributed: bool,
    clip: [f64; 4],
    cell: [f64; 2],
) {
    let mut ws: Vec<(usize, usize)> = Vec::new();
    for i in from..to {
        if t.units.get(i) == Some(&0x20) {
            continue;
        }
        match ws.last_mut() {
            Some(w) if w.1 == i => w.1 = i + 1,
            _ => ws.push((i, i + 1)),
        }
    }
    let used: f64 = ws.iter().map(|w| t.width(w.0, w.1)).sum();
    let (mut x, gap) = match ws.len() {
        // one word: at the left, or in the middle
        0 | 1 => (if distributed { left + math::max(0.0, right - left - used) / 2.0 } else { left }, 0.0),
        n => (left, math::max(0.0, (right - left - used) / (n - 1) as f64)),
    };
    for w in ws {
        put(items, t, w, x, base, Some(clip), cell, false, None);
        x += t.width(w.0, w.1) + gap;
    }
}

/// Turned text (1 to 90 up, 91 to 180 down) and stacked text (255), measured with 90, 45, 20, -90 and -45 degrees. Straight up
/// or down a text that wraps goes on several lines as long as the row is high, less 24 dots, side by side.
#[allow(clippy::too_many_arguments)]
fn turned(items: &mut PageItems, a: &Args<'_, '_>, t: &Text<'_>, b: &Place, turn: f64, ha: Option<&str>, va: &str, wrap: bool) {
    let end = t.units.iter().position(|&u| u == 0x0A || u == 0x0D).unwrap_or(t.units.len());
    let (_, desc, row, _) = t.metrics(0, end);
    let asc = row - desc;
    let cell = [b.x, b.x + b.w];
    let clip = [math::max(a.clip_x[0], 0.0), 0.0, a.clip_x[1], a.plan.page_h];
    // where a box of `size` begins between `from` and `to`
    let place = |how: &str, from: f64, to: f64, size: f64| match how {
        "left" | "top" => from,
        "right" | "bottom" => to - size,
        _ => from + (to - from - size) / 2.0,
    };
    if turn == 255.0 {
        let chars: Vec<(usize, usize)> = {
            let mut v = Vec::new();
            let mut i = 0;
            while i < end {
                let n = t.fitting(i, end, 0.0).max(i + 1);
                v.push((i, n));
                i = n;
            }
            v
        };
        let x = place(ha.unwrap_or("center"), b.x + 20.0, b.x + b.w - 10.0, row);
        let tall = row * chars.len() as f64;
        let mut base = place(va, b.y, b.y + b.h, tall) + asc - if va == "bottom" { 1.0 } else { 0.0 };
        for (i, j) in chars {
            // the rest is under the page
            if base - asc > a.plan.page_h {
                break;
            }
            // and what comes before may be over it
            if base + desc >= 0.0 {
                put(items, t, (i, j), x + (row - t.width(i, j)) / 2.0, base, Some(clip), cell, false, None);
            }
            base += row;
        }
        return;
    }
    let up = turn <= 90.0;
    let degrees = if up { turn } else { turn - 90.0 };
    let angle = degrees * std::f64::consts::PI / 180.0;
    let (sin, cos) = (math::sin(angle), math::cos(angle));
    let general = match (up, degrees >= 90.0) {
        (true, false) | (false, true) => "left",
        _ => "right",
    };
    // what Excel leaves on each side of the box of the turned line
    let (l, r) = match (up, degrees >= 90.0) {
        (true, true) => (14.0, 15.0),
        (true, false) => (20.0, 10.0),
        (false, true) => (18.0, 11.0),
        (false, false) => (15.0, 14.0),
    };
    // measured with 11 pt; those of another font follow its padding (20 dots there)
    let more = t.base.at_full_size().pad() - 20.0;
    let ext = row - DEV - desc - t.looks.first().map_or(0.0, |l| l.f.p().ascent());
    // a smaller page has all of it smaller, but for the 8 dots of the printer and what is before a text straight down
    let k = a.plan.zoom / 100.0;
    let (l, r) = ((l + more) * if up || degrees < 90.0 { k } else { 1.0 }, (r + more) * k + if degrees >= 90.0 { ext } else { 0.0 });
    let below = |v: f64| (v + DEV) * k - DEV;
    let lines = if wrap && degrees >= 90.0 { t.wrap(math::max(1.0, b.h - 24.0)) } else { vec![(0, end, true)] };
    let n = lines.len() as f64;
    let mut before = 0.0;
    for (from, to, _) in lines {
        let to = if n > 1.0 { t.trimmed(from, to) } else { to };
        let w = t.width(from, to);
        // the box of the line, and of all of them
        let (wide, tall) = (w * cos + row * sin, w * sin + row * cos);
        let x = place(ha.unwrap_or(general), b.x + l, b.x + b.w - r, wide + (n - 1.0) * row);
        // the first line is the left one of a text that goes up, and the right one of a text that goes down
        let x = x + row * if up { before } else { n - 1.0 - before };
        before += 1.0;
        let under = desc * cos - (below(5.0 + more) * sin + below(13.0) * cos);
        let y = place(va, b.y + (20.0 + more) * k, b.y + b.h + under, tall);
        // the start of the baseline: the line turns up about its lower left corner, down about its upper left one
        let (x, base, turn) = if up { (x + asc * sin, y + w * sin + asc * cos, -angle) } else { (x + desc * sin, y + asc * cos, angle) };
        put(items, t, (from, to), x, base, Some(clip), cell, false, Some(turn));
    }
}

/// The last column a text without wrapping reaches over the empty cells after it (`last` = its cell's when it does not):
/// Excel prints them too. `cols(c)` is the width of a column (dots at 100 %).
pub(super) fn reach(
    ctx: &mut Ctx<'_>,
    fonts: &Fonts,
    geom: &super::SheetGeom,
    row: &[(u32, TsCell)],
    last: u32,
    cols: &dyn Fn(u32) -> f64,
) -> u32 {
    let book = ctx.book;
    let mut g = GridCell::default();
    let found = row.iter().rev().find(|(_, cell)| {
        ctx.display(cell, &mut g);
        g.xf = cell.style();
        !g.text.is_empty()
    });
    let Some((c, _)) = found else { return last };
    let Some(xf) = g.xf.and_then(|s| at(&book.styles.cell_xfs, s)).or(book.styles.cell_xfs.first()) else { return last };
    let how = xf.horizontal.as_deref().filter(|h| *h != "general");
    let left = match how {
        None => !crate::view::text::general_is_right(&g.text),
        Some(h) => matches!(h, "left" | "center"),
    };
    if g.numeric || wraps(xf) || xf.shrink_to_fit || xf.text_rotation.is_some() || !left {
        return last;
    }
    let font = at(&book.styles.fonts, xf.font_id);
    let fid = uo_jsnum::conv::js_index(xf.font_id, book.styles.fonts.len()).unwrap_or(0);
    let family = geom.families.get(fid).and_then(Option::as_deref).unwrap_or(&geom.normal_name);
    let size = font.and_then(|f| f.size).unwrap_or(geom.normal_size);
    let f = resolve(fonts, family, font.is_some_and(|f| f.bold), font.is_some_and(|f| f.italic), size, 100.0);
    let n = g.text.iter().position(|&u| u == 0x0A || u == 0x0D).unwrap_or(g.text.len());
    let w = fonts.width(f.var, g.text.get(..n).unwrap_or(&[]), f.emp);
    let own = cols(*c);
    let mut past = if how == Some("center") { (w - own) / 2.0 + DEV } else { w + f.p().pad() - own };
    let mut end = *c;
    // a text is as long as a cell can hold: 32,767 characters
    while past > 0.0 && end < 16_384 {
        end += 1;
        past -= cols(end);
    }
    last.max(end)
}
