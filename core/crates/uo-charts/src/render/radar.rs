//! `render.ts` 2535–2589 (frontier C-5): radar charts.

use uo_jsnum::math::{abs, cos, floor, max, max_n, min, sin};

use super::util::{pick_fmt, units};
use super::{R, Renderer, merge_line};
use crate::emit::{Canvas, Rect, TextAlign};
use crate::model::{GroupKind, SeriesRef, TickLblPos};
use crate::scale::{Fixed, auto_scale, frac, tick_values};

const PI: f64 = std::f64::consts::PI;

impl<C: Canvas + ?Sized> Renderer<'_, C> {
    /// `paintRadar(outer)`.
    pub(super) fn paint_radar(&mut self, outer: Rect) -> R<()> {
        let cs = self.cs;
        let Some(gi) = cs.groups.iter().position(|x| x.kind == GroupKind::Radar) else { return Ok(()) };
        let g = &cs.groups[gi];
        let gi32 = u32::try_from(gi).unwrap_or(u32::MAX);
        let ax = self.axis_by_id(g.ax_ids.get(1).map(|x| &**x)).map(|a| &cs.axes[a.0 as usize]);
        let cat_ax = self.axis_by_id(g.ax_ids.first().map(|x| &**x)).map(|a| &cs.axes[a.0 as usize]);
        let n_f = max_n(&[1.0, max_n(&g.series.iter().map(|s| s.values.len() as f64).collect::<Vec<_>>())]);
        let n = super::util::to_ix(n_f);
        let cats: Vec<String> = match g.series.first().and_then(|s| s.cats.as_ref()) {
            Some(c) => c.iter().map(ToString::to_string).collect(),
            None if !self.rules().ts_layout && !g.series.is_empty() => {
                (0..n).map(|i| self.cat_text(SeriesRef { group: gi32, series: 0 }, i)).collect()
            }
            None => (0..n).map(|i| (i + 1).to_string()).collect(),
        };
        let empty = crate::model::TextProps::default();
        let t = self.text(&[cat_ax.map_or(&empty, |a| &a.tx_pr)]);
        let lh = self.line_h(&t);
        let office = !self.rules().ts_layout;
        // Office (`radar-labels`, `radar-wide`): a label may be as wide as a quarter of the plot area; the circle leaves room for one
        // line above and for the widest line beside it
        let mut lines: Vec<Vec<String>> = Vec::new();
        let mut widest: f64 = 0.0;
        let shown = !cat_ax.is_some_and(|a| a.deleted);
        if office && shown {
            for c in cats.iter().take(n) {
                lines.push(self.label_lines(c, &t, (outer.w - 22.0 * self.s) / 4.0));
            }
            for l in lines.iter().flatten() {
                widest = max(widest, self.measure(l, &t));
            }
        }
        let (asc, desc) = if office { self.font_ad(&t) } else { (0.0, 0.0) };
        let first = min(outer.w, outer.h) / 2.0 - lh - 0.3355 * asc - 5.74 * self.s;
        let rad = if office {
            max(4.0, min(first, if widest > 0.0 { outer.w / 2.0 - widest - lh / 4.0 - 8.0 * self.s } else { first }))
        } else {
            max(4.0, min(outer.w, outer.h) / 2.0 - lh * 1.8)
        };
        let cx = outer.x + outer.w / 2.0;
        let cy = outer.y + outer.h / 2.0;
        let mut lo = f64::INFINITY;
        let mut hi = f64::NEG_INFINITY;
        for s in &g.series {
            for v in s.values.iter().flatten() {
                lo = min(lo, *v);
                hi = max(hi, *v);
            }
        }
        if !lo.is_finite() {
            lo = 0.0;
            hi = 1.0;
        }
        let fixed = Fixed {
            min: ax.and_then(|a| a.min),
            max: ax.and_then(|a| a.max),
            major: ax.and_then(|a| a.major_unit).filter(|m| uo_jsnum::conv::truthy(*m)),
            minor: None,
            log: None,
        };
        let max_div = if office {
            let vt = self.text(&[ax.map_or(&empty, |a| &a.tx_pr)]);
            // half of the frame, seven sixths of a line for each step (1.161 to 1.170 by 96 charts in four fonts: `radar-labels`,
            // `radar-wide`, `radar-hold`, `radar-cut`)
            max(1.0, min(10.0, floor(min(outer.w, outer.h) / 2.0 / (7.0 / 6.0 * (self.line_h(&vt) + self.lead(&vt))))))
        } else {
            8.0
        };
        let sc = auto_scale(lo, hi, max_div, &fixed, if office { 0.0 } else { 0.05 });
        let ang = |i: f64| -PI / 2.0 + (i * 2.0 * PI) / n_f;
        let radf = |v: f64| max(0.0, frac(&sc, v)) * rad;
        if self.show_bg() {
            let d = self.default_line();
            let grid = ax.and_then(|a| a.major_grid.as_ref()).and_then(|mg| merge_line(Some(&d), mg.line.as_deref()));
            if let Some(grid) = grid
                && self.set_line_d(&grid)?
            {
                for v in tick_values(&sc, None) {
                    if office {
                        // each side on its own
                        for i in 0..n {
                            let (a, b, rr) = (ang(i as f64), ang(i as f64 + 1.0), radf(v));
                            if rr > 0.0 {
                                self.cv.begin_path();
                                self.cv.move_to(cx + cos(a) * rr, cy + sin(a) * rr);
                                self.cv.line_to(cx + cos(b) * rr, cy + sin(b) * rr);
                                self.cv.stroke();
                            }
                        }
                        continue;
                    }
                    self.cv.begin_path();
                    for i in 0..n {
                        let a = ang(i as f64);
                        let rr = radf(v);
                        if i > 0 {
                            self.cv.line_to(cx + cos(a) * rr, cy + sin(a) * rr);
                        } else {
                            self.cv.move_to(cx + cos(a) * rr, cy + sin(a) * rr);
                        }
                    }
                    self.cv.close_path();
                    self.cv.stroke();
                }
                self.cv.line_dash(&[]);
            }
            let d = self.default_line();
            let spoke = match cat_ax {
                // the lines from the middle are the line of the value axis, an automatic one only with the gridlines of the
                // categories (`radar-spokes`)
                Some(ca) if office => match ax {
                    Some(a) if !a.deleted && (ca.major_grid.is_some() || a.sp.line.is_some()) => merge_line(Some(&d), a.sp.line.as_deref()),
                    _ => None,
                },
                Some(ca) => merge_line(Some(&d), ca.major_grid.as_ref().and_then(|m| m.line.as_deref()).or(ca.sp.line.as_deref())),
                None => Some(self.default_line()),
            };
            if let Some(spoke) = spoke
                && self.set_line_d(&spoke)?
            {
                self.cv.begin_path();
                for i in 0..n {
                    self.cv.move_to(cx, cy);
                    self.cv.line_to(cx + cos(ang(i as f64)) * rad, cy + sin(ang(i as f64)) * rad);
                }
                self.cv.stroke();
                self.cv.line_dash(&[]);
            }
            if shown {
                for i in 0..n {
                    let a = ang(i as f64);
                    if office {
                        // at 1.041 of the radius: over and under the circle by its line, at the sides by its middle
                        let line: Vec<&str> = lines.get(i).map(|l| l.iter().map(String::as_str).collect()).unwrap_or_default();
                        let more = (line.len() as f64 - 1.0) * (lh + self.lead(&t)) / 2.0;
                        let mut wide: f64 = 0.0;
                        for l in &line {
                            wide = max(wide, self.measure(l, &t));
                        }
                        let (x, y, mid) = (cx + cos(a) * rad * 1.041, cy + sin(a) * rad * 1.041, self.axis_middle(&t));
                        let (x, y) = if abs(cos(a)) >= 0.3 {
                            (x + if cos(a) > 0.0 { wide } else { -wide } / 2.0, y)
                        } else if sin(a) < 0.0 {
                            (x, y - more - mid - desc - 0.48 * lh + 0.486 * t.sz * self.s)
                        } else {
                            (x, y + more + asc - mid)
                        };
                        self.draw_lines_at(&line, &t, (x, y), TextAlign::Center, 0.0, Some(mid));
                        continue;
                    }
                    let x = cx + cos(a) * (rad + lh * 0.9);
                    let y = cy + sin(a) * (rad + lh * 0.9);
                    let label = cats.get(i).map_or("", String::as_str);
                    let align = if abs(cos(a)) < 0.3 {
                        TextAlign::Center
                    } else if cos(a) > 0.0 {
                        TextAlign::Left
                    } else {
                        TextAlign::Right
                    };
                    self.draw_lines_at(&[label], &t, (x, y), align, 0.0, None);
                }
            }
            if let Some(ax) = ax
                && !ax.deleted
                && ax.tick_lbl_pos != TickLblPos::None
            {
                let vt = self.text(&[&ax.tx_pr]);
                let fmt = pick_fmt(ax.num_fmt.as_ref(), units(g.series.first().and_then(|s| s.fmt.as_ref())));
                // (two digits from the middle)
                let left = if office { 2.0 * self.measure("0", &vt) } else { 4.0 * self.s };
                for v in tick_values(&sc, None) {
                    let txt = self.format_text(v, fmt);
                    let below = if office { Some(self.middle(&vt)) } else { None };
                    self.draw_lines_at(&[&txt], &vt, (cx - left, cy - radf(v)), TextAlign::Right, 0.0, below);
                }
            }
        }
        let filled = g.radar_style.as_deref() == Some("filled");
        for (si, s) in g.series.iter().enumerate() {
            let sref = SeriesRef { group: gi32, series: u32::try_from(si).unwrap_or(u32::MAX) };
            let s_idx = super::util::i32_of(self.series_k(sref));
            self.cv.begin_path();
            for (i, v) in s.values.iter().enumerate() {
                let a = ang(i as f64);
                let rr = radf(v.unwrap_or(0.0));
                if i > 0 {
                    self.cv.line_to(cx + cos(a) * rr, cy + sin(a) * rr);
                } else {
                    self.cv.move_to(cx + cos(a) * rr, cy + sin(a) * rr);
                }
            }
            self.cv.close_path();
            if !(0..n).any(|i| self.show_data(s_idx, super::util::i32_of(i))) {
                continue;
            }
            if filled {
                let f = self.point_fill(g, sref, -1, n)?;
                if self.set_fill(&f, outer)? {
                    self.cv.fill();
                }
            }
            let line = if filled { merge_line(None, s.sp.line.as_deref()) } else { self.series_line(sref)? };
            if let Some(line) = line
                && self.set_line_d(&line)?
            {
                self.cv.stroke();
                self.cv.line_dash(&[]);
            }
            // (a series may ask for them in the other style: `samples/showcase_animado`)
            let own = s.marker.as_deref().and_then(|m| m.symbol.as_deref()).is_some_and(|m| m != "none");
            if g.radar_style.as_deref() == Some("marker") || (office && own && !filled) {
                for (i, v) in s.values.iter().enumerate() {
                    if let Some(m) = self.marker_of(g, sref, i64::try_from(i).unwrap_or(i64::MAX)) {
                        let a = ang(i as f64);
                        let rr = radf(v.unwrap_or(0.0));
                        self.paint_marker(&m, cx + cos(a) * rr, cy + sin(a) * rr, sref, None)?;
                    }
                }
            }
        }
        Ok(())
    }
}
