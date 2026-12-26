//! The layout of a chart as Office computes it: from the ascent and the descent of the fonts. Every number was measured in the
//! PDFs PowerPoint makes of the group `slides/charts` of the conformance corpus (frames of 300 x 200 to 600 x 300 pt, texts of
//! 6 to 28 pt in Aptos, Arial, Times New Roman and Calibri); the rules are in `core/docs/modules/uo-charts.md`.

use uo_jsnum::math::{floor, max, max_n, min};

use super::{R, Renderer};
use crate::emit::{Canvas, Rect};
use crate::layout::{AxisDir, AxisInfo, KeyKind, LegendEntry, LegendLayout, LegendRow, ResolvedText, TitleLayout};
use crate::measure::ChartMeasureReq;
use crate::model::{Axis, LegendPos};

/// From the frame (or the title, or the legend) to the plot area where no label is.
const EDGE: f64 = 11.0;
/// From the frame to a label.
const LABEL_EDGE: f64 = 6.5;
/// From the frame to the half of a label that sits on the end of a vertical axis.
const HALF_EDGE: f64 = 5.0;
/// From the frame to the title and to the legend.
const BOX_EDGE: f64 = 6.0;
/// The room of the title of an axis besides its line, and how much of it lies outside of the text.
pub(super) const AXIS_TITLE: f64 = 9.0;
pub(super) const AXIS_TITLE_OUT: f64 = 6.0;
/// The line of a legend key, and where the text starts after it.
pub(super) const LINE_KEY: f64 = 19.2;
const LINE_TEXT: f64 = 21.24;

/// The room between an axis and its labels.
#[derive(Clone, Copy)]
pub(super) struct Room {
    /// beside a vertical axis
    pub side: f64,
    /// from a horizontal axis to the line of the text
    pub below: f64,
}

impl<C: Canvas + ?Sized> Renderer<'_, C> {
    /// Ascent and descent of a text (px).
    pub(super) fn font_ad(&mut self, t: &ResolvedText) -> (f64, f64) {
        let px = t.sz * self.s;
        let key = (t.font.clone(), t.b, t.i);
        if let Some((a, d)) = self.metrics.get(&key) {
            return (a * px, d * px);
        }
        let t100 = ResolvedText { sz: 100.0 / self.s, ..t.clone() };
        self.cv.font(&t100, self.s);
        let (face, size) = self.cv.measure_font();
        let face = face.clone();
        let known = if self.m.has_font_bounding_box() {
            match self.m.font_box(&face, size) {
                Some(b) => b.ascent.zip(b.descent),
                None => {
                    self.miss(ChartMeasureReq::FontBox { face, size_px: size });
                    None
                }
            }
        } else {
            None
        };
        // without an answer: Calibri's, which are the ones of its substitute
        let ad = known.map(|(a, d)| (a / 100.0, d / 100.0)).filter(|(a, d)| a + d > 0.0 && (a + d).is_finite()).unwrap_or((0.952, 0.269));
        self.metrics.insert(key, ad);
        (ad.0 * px, ad.1 * px)
    }

    /// How far the baseline is below the middle of a line.
    pub(super) fn middle(&mut self, t: &ResolvedText) -> f64 {
        let (a, d) = self.font_ad(t);
        (a - d) / 2.0
    }

    /// The same for the labels beside an axis and the texts of the legend, which sit a little higher.
    pub(super) fn axis_middle(&mut self, t: &ResolvedText) -> f64 {
        let (a, d) = self.font_ad(t);
        0.2212 * a - 0.6994 * d + 0.2703 * t.sz * self.s
    }

    /// The room between the axis `a` and its labels.
    pub(super) fn label_room(&mut self, a: &Axis, t: &ResolvedText) -> Room {
        let (asc, desc) = self.font_ad(t);
        // `c:lblOffset`: 100 is this room, each 100 more 0.3 em
        let more = 0.3 * t.sz * self.s * (max(0.0, min(1000.0, a.lbl_offset)) - 100.0) / 100.0;
        Room { side: 0.8354 * asc + 0.481 * desc, below: max(0.0, 0.671 * asc + more) }
    }

    /// Whether the plot area is laid out here: the charts with flat axes, without a data table.
    pub(super) fn office_axes(&self, axes: bool) -> bool {
        axes && !self.p.rules.ts_layout && self.cs.d_table.is_none() && !self.cs.groups.iter().any(|g| g.three_d)
    }

    /// Title, legend and what is left of the frame for the plot area with its labels.
    pub(super) fn layout_office(&mut self) -> (Option<TitleLayout>, Option<LegendLayout>, Rect) {
        let (a, s) = (self.area, self.s);
        let mut rest = a;
        let mut title = self.layout_title(Rect { y: a.y + (super::PPT_TITLE_TOP - super::TITLE_TOP) * s, ..a });
        // Excel (`sheet/print/dr-chart-*`): a quarter of a point higher, 1 pt less below, and a little to the left
        let excel = self.p.profile.excel;
        let t = title.as_mut().filter(|_| excel && self.cs.title.as_ref().is_none_or(|t| t.layout.is_none()));
        if let Some(t) = t {
            (t.x, t.y) = (t.x - 2.8 * s, t.y - 0.25 * s);
        }
        if let Some(t) = title.as_ref().filter(|t| !t.overlay) {
            let d = t.y + t.h + if excel { 0.75 } else { 1.5 } * s - a.y;
            rest = Rect { y: a.y + d, h: a.h - d, ..a };
        }
        let legend = self.layout_legend(rest, 0.0);
        if let Some(l) = legend.as_ref().filter(|l| !l.overlay) {
            rest = l.rest;
        }
        (title, legend, rest)
    }

    /// The key of a legend entry that is a box.
    pub(super) fn legend_key(&mut self, t: &ResolvedText) -> f64 {
        0.45 * self.line_h(t)
    }

    /// The size a marker has at most in the key of a legend: 0.6 em in whole points (`slides/charts/line-labels2`, `mixed2`).
    pub(super) fn key_marker(&self, t: &ResolvedText) -> f64 {
        if self.p.rules.ts_layout { 7.0 } else { floor(0.6 * t.sz) }
    }

    /// Where the text of a legend entry starts, from its key.
    pub(super) fn legend_text_at(&mut self, k: KeyKind, t: &ResolvedText) -> f64 {
        if k == KeyKind::Line { LINE_TEXT * self.s } else { 0.675 * self.line_h(t) - 0.35 * self.s }
    }

    /// The legend in `rest` (the frame without the title).
    pub(super) fn legend_office(&mut self, rest: Rect, entries: Vec<LegendEntry>, t: ResolvedText) -> Option<LegendLayout> {
        let lg = self.cs.legend.as_ref()?;
        let (a, s) = (self.area, self.s);
        let line = self.line_h(&t);
        let pitch = 0.99 * line + BOX_EDGE * s;
        let n = entries.len();
        let nf = n as f64;
        let lines = entries.iter().any(|e| self.line_key(e));
        let side = matches!(lg.pos, LegendPos::R | LegendPos::L | LegendPos::Tr);
        // beside the chart a legend takes a third of its width at most: longer names are broken
        let mut broken: Vec<Vec<String>> = Vec::with_capacity(n);
        let mut adv: Vec<f64> = Vec::with_capacity(n);
        let around = if lines { 30.0 * s } else { 0.9 * line + 6.0 * s };
        for e in &entries {
            let mut w = self.measure(&e.label, &t);
            let mut name = vec![e.label.to_string()];
            if side && w > a.w / 3.0 - around {
                name = self.wrap(&e.label, &t, a.w / 3.0 - around);
                let mut ws = vec![0.0];
                for l in &name {
                    ws.push(self.measure(l, &t));
                }
                w = max_n(&ws);
            }
            adv.push(w);
            broken.push(name);
        }
        let deep = max_n(&broken.iter().map(|b| b.len() as f64).collect::<Vec<_>>());
        let mut at: Vec<f64> = Vec::with_capacity(n);
        // with a line in the legend every key is as wide as a line's (`samples/showcase_animado`)
        let kind = if lines { KeyKind::Line } else { KeyKind::Box };
        for _ in &entries {
            at.push(self.legend_text_at(kind, &t));
        }
        let ix = |i: usize| u32::try_from(i).unwrap_or(u32::MAX);
        let mut rows: Vec<LegendRow> = Vec::with_capacity(n);
        let edge = BOX_EDGE * s;
        let (mut bx, left);
        if side {
            // a column: the keys, the texts and the room around them; every entry as high as the one of most lines
            let w = min(max_n(&adv) + around, rest.w * 0.5);
            let first = pitch / 2.0;
            let pitch = 0.99 * line * deep + BOX_EDGE * s;
            let visible = max(1.0, min(nf, floor((rest.h - 2.0 * edge) / pitch)));
            let h = visible * pitch;
            let x = if lg.pos == LegendPos::L { a.x + edge } else { a.x + a.w - edge - w };
            // in the corner a legend taller than a third of the chart stands beside the plot area, not above it
            let tall = h > a.h / 3.0;
            let y = match lg.pos {
                LegendPos::Tr => rest.y + if tall { 2.0 } else { 1.0 } * edge,
                _ => rest.y + (rest.h - h) / 2.0,
            };
            bx = Rect { x, y, w, h };
            let key = x + if lines { 4.69 * s } else { 0.225 * line + 2.3 * s };
            let shown = entries.iter().enumerate().take_while(|(i, _)| (*i as f64) < visible);
            rows.extend(shown.zip(broken).map(|((i, _), b)| LegendRow {
                x: key,
                y: y + pitch * i as f64 + first,
                entry: ix(i),
                lines: (b.len() > 1).then(|| b.into_iter().map(Into::into).collect()),
            }));
            left = match lg.pos {
                LegendPos::L => Rect { x: x + w, w: rest.x + rest.w - x - w, ..rest },
                LegendPos::Tr if !tall => Rect { y: rest.y + h, w: x - rest.x, h: rest.h - h - edge, ..rest },
                _ => Rect { w: x - rest.x, ..rest },
            };
        } else {
            // in one row the box is wider than what it holds, and the entries share the difference
            let each = |x: f64| 1.2 * x + if lines { 29.5 * s - 0.082 * line } else { 1.08 * line };
            let w = adv.iter().fold(0.0, |acc, x| acc + each(*x));
            let held = adv.iter().zip(&at).fold(0.0, |acc, (x, k)| acc + x + k);
            let gap = (w - held + 0.25 * line) / (nf + 1.0);
            let avail = a.w - 2.0 * edge;
            let mut cols = n;
            let mut wide: Vec<f64> = adv.iter().zip(&at).map(|(x, k)| x + k + gap).collect();
            let mut start = a.x + (a.w - w) / 2.0 + gap + if lines { 1.7 * s - 0.123 * line } else { 0.4 * s };
            let mut width = w;
            if w > avail && n > 1 {
                // a table: the fewest rows whose boxes, as wide as the one of the longest name, fit; the names 3.6 pt apart
                let most = max_n(&adv.iter().map(|x| each(*x)).collect::<Vec<_>>());
                cols = (2..=n).map(|r| n.div_ceil(r)).find(|c| *c as f64 * most <= avail).unwrap_or(1);
                let held: Vec<f64> = adv.iter().zip(&at).map(|(x, k)| x + k + 3.6 * s).collect();
                wide = (0..cols).map(|c| max_n(&held.iter().skip(c).step_by(cols).copied().collect::<Vec<_>>())).collect();
                width = min(avail, wide.iter().fold(0.0, |acc, x| acc + x));
                start = a.x + (a.w - width) / 2.0 + 4.05 * s;
            }
            let h = n.div_ceil(cols) as f64 * pitch - if cols < n { 1.5 * s } else { 0.0 };
            let y = if lg.pos == LegendPos::T { rest.y + edge } else { rest.y + rest.h - edge - h };
            bx = Rect { x: a.x + (a.w - width) / 2.0, y, w: width, h };
            let mut x = start;
            for i in 0..n {
                if i % cols == 0 {
                    x = start;
                }
                rows.push(LegendRow { x, y: y + pitch * ((i / cols) as f64 + 0.5), entry: ix(i), lines: None });
                x += wide.get(i % cols).copied().unwrap_or(0.0);
            }
            left =
                if lg.pos == LegendPos::T { Rect { y: y + h, h: rest.y + rest.h - y - h, ..rest } } else { Rect { h: y - rest.y, ..rest } };
        }
        if let Some(l) = &lg.layout {
            // moved by hand: its room stays reserved
            let (dx, dy) = (l.x.map_or(0.0, |x| a.x + x * a.w - bx.x), l.y.map_or(0.0, |y| a.y + y * a.h - bx.y));
            bx = Rect { x: bx.x + dx, y: bx.y + dy, ..bx };
            for r in &mut rows {
                (r.x, r.y) = (r.x + dx, r.y + dy);
            }
        }
        Some(LegendLayout { entries, style: t, rows, bx, rest: left, overlay: lg.overlay })
    }

    /// The plot area in what the title and the legend leave.
    pub(super) fn plot_rect_office(&mut self, rest: Rect, infos: &mut [AxisInfo]) -> R<Rect> {
        let s = self.s;
        let mut plot = Rect { x: rest.x + EDGE * s, y: rest.y + EDGE * s, w: rest.w - 2.0 * EDGE * s, h: rest.h - 2.0 * EDGE * s };
        // the labels of a vertical axis reach over its ends; what is below it is not known yet
        let mut ends = EDGE * s;
        for inf in infos.iter().filter(|i| i.dir == AxisDir::V && i.show_labels && i.scale.is_some()) {
            let t = self.text(&[&self.ax(inf).tx_pr]);
            ends = max(ends, HALF_EDGE * s + self.line_h(&t) / 2.0);
        }
        (self.first_w, self.first_h, self.more_lines) = (plot.w, rest.h - 2.0 * ends, 0.0);
        for _ in 0..4 {
            for inf in infos.iter_mut() {
                self.measure_axis(inf, plot)?;
            }
            // left, right, top, bottom
            let mut m = [EDGE * s; 4];
            for k in 0..infos.len() {
                let inf = &infos[k];
                if self.crosses_inside(inf, infos) || inf.extent <= 0.0 {
                    continue;
                }
                let side = super::axes::side_ix(self.axis_side(inf));
                m[side] = max(m[side], inf.extent + LABEL_EDGE * s);
            }
            for inf in infos.iter() {
                if !inf.show_labels {
                    continue;
                }
                let t = self.text(&[&self.ax(inf).tx_pr]);
                if inf.dir == AxisDir::V {
                    // half of the label at each end
                    let half = HALF_EDGE * s + self.line_h(&t) / 2.0;
                    if inf.scale.is_some() || inf.on_ticks == Some(true) {
                        (m[2], m[3]) = (max(m[2], half), max(m[3], half));
                    }
                    continue;
                }
                let ends: Vec<String> = if inf.scale.is_some() {
                    let labels = self.value_labels(inf);
                    [labels.first(), labels.last()].into_iter().flatten().map(|l| l.s.clone()).collect()
                } else if inf.on_ticks == Some(true) && inf.label_rot == 0.0 {
                    let of = |l: Option<&Vec<Box<str>>>| l.map(|l| l.join("\n")).unwrap_or_default();
                    vec![of(inf.label_lines.first()), of(inf.label_lines.last())]
                } else {
                    continue;
                };
                for (side, text) in [0, 1].into_iter().zip(&ends) {
                    let mut w: f64 = 0.0;
                    for l in text.split('\n') {
                        w = max(w, self.measure(l, &t));
                    }
                    m[side] = max(m[side], EDGE * s + w / 2.0);
                }
            }
            let next = Rect { x: rest.x + m[0], y: rest.y + m[2], w: rest.w - m[0] - m[1], h: rest.h - m[2] - m[3] };
            if !(next.w >= 10.0 && next.h >= 10.0) {
                return Ok(Rect { x: rest.x + rest.w * 0.1, y: rest.y + rest.h * 0.1, w: rest.w * 0.8, h: rest.h * 0.8 });
            }
            if next == plot {
                break;
            }
            plot = next;
        }
        for k in 0..infos.len() {
            let [left, right] = self.turned_ends(&infos[k], rest.w, EDGE * s, 2.0 * HALF_EDGE * s);
            let (x0, x1) = (max(plot.x, rest.x + left), min(plot.x + plot.w, rest.x + rest.w - right));
            if x1 - x0 >= 10.0 {
                (plot.x, plot.w) = (x0, x1 - x0);
            }
        }
        Ok(plot)
    }
}
