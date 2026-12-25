//! The borders of a table row with collapsed borders, as Word draws them (record "Tables against Word: borders"): the
//! boundary above the row, its vertical lines and, under the last row or at the foot of a page, the boundary that closes it.
//! Where borders meet, the lines of a double, triple or thin-thick border are mitred: the outer line goes to the outer
//! corner, the inner one to the inner corner, and a line opens where another border joins it.

use uo_jsnum::math as jm;

use super::layout::{RowCtx, Side, Slot, TblState, heavier};
use crate::engine::Cx;
use crate::error::LResult;
use crate::items::PassItems;
use crate::model::BorderSpec;
use crate::paint::{InkBand, border_width, ink_bands, paint_border, paint_ink};

/// What is above the row on its page.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(crate) enum Above {
    /// the row before it (or nothing: the first row)
    Row,
    /// the row opens a page: its own top border, also over a merged cell that goes on
    Page,
    /// the repeated header rows: the boundary's border, also over a merged cell that goes on
    Header,
    /// the first part of the same row, on another page
    Part,
}

/// Word starts the border under a table (or at the foot of a page) this far left of the grid when no vertical border
/// ends there (twips).
const NO_SIDE: f64 = 15.0;

/// The lines of a border across its thickness: `at` = the coordinate of its outer face (top or left).
struct Lines {
    at: f64,
    bands: Vec<InkBand>,
    total: f64,
    /// one line, or a dashed or wavy border
    simple: bool,
}

impl Lines {
    fn new(b: &BorderSpec, centre: f64) -> Lines {
        let (bands, total) = ink_bands(b);
        Lines { at: centre - total / 2.0, simple: bands.len() < 2, bands, total }
    }

    fn end(&self) -> f64 {
        self.at + self.total
    }

    /// The near and the far face of line `i`.
    fn line(&self, i: usize) -> (f64, f64) {
        self.bands.get(i).map_or((self.at, self.end()), |b| (self.at + b.off, self.at + b.off + b.t))
    }
}

/// A horizontal border between two grid lines.
struct Seg<'b> {
    x0: f64,
    x1: f64,
    col: f64,
    end: f64,
    spec: &'b BorderSpec,
}

/// The horizontal borders of one boundary, and its place.
struct Boundary<'b> {
    segs: Vec<Seg<'b>>,
    y: f64,
    /// the rows whose vertical borders end and start here
    up: Option<usize>,
    down: Option<usize>,
    /// closes the table or the page
    closes: bool,
}

/// The lines of the horizontal borders on both sides of a grid line.
struct Sides {
    left: Option<Lines>,
    right: Option<Lines>,
}

impl<'b> Boundary<'b> {
    fn lines(&self, b: &BorderSpec) -> Lines {
        Lines::new(b, self.y + border_width(Some(b)) / 2.0)
    }

    fn sides(&self, g: f64) -> Sides {
        #[expect(clippy::float_cmp, reason = "grid columns: whole numbers")]
        let at = |s: &&Seg<'_>, left: bool| if left { s.end == g } else { s.col == g };
        // (the borders are in the order of the columns)
        let next = self.segs.partition_point(|s| s.col < g);
        let before = next.checked_sub(1).and_then(|k| self.segs.get(k));
        // a border over several columns passes the grid line on both sides
        let over = before.filter(|s| s.end > g);
        let (left, right) = (before.filter(|s| at(s, true)), self.segs.get(next).filter(|s| at(s, false)));
        Sides { left: left.or(over).map(|s| self.lines(s.spec)), right: right.or(over).map(|s| self.lines(s.spec)) }
    }
}

/// The same border on both: their lines are mitred.
fn same(a: &Lines, b: &Lines) -> bool {
    !a.simple && a.bands.len() == b.bands.len() && a.bands.iter().zip(&b.bands).all(|(x, y)| (x.t - y.t).abs() < 0.01)
}

/// A single vertical border that has the corners of the boundary: no horizontal one is wider or composite.
fn covers(v: &Lines, s: &Sides) -> bool {
    [&s.left, &s.right].into_iter().flatten().all(|h| h.simple && h.total <= v.total + 0.01)
}

fn composite(l: Option<&Lines>) -> bool {
    l.is_some_and(|l| !l.simple)
}

/// Whether the vertical borders go through a boundary: they do where they come from above and go on below, unless a
/// composite border crosses a single line. In a corner and in a T the horizontal border does.
fn upright(up: bool, down: bool, v: &Lines, left: Option<&Lines>, right: Option<&Lines>) -> bool {
    up && down && !(v.simple && composite(left) && composite(right))
}

impl TblState {
    /// The vertical border at grid line `g` of row `ri`: the heavier of the two cells' (a tie: the left one's).
    pub(super) fn vertical(&self, ri: usize, g: f64) -> Option<&BorderSpec> {
        let row = self.row_slots(ri);
        #[expect(clippy::float_cmp, reason = "grid columns: whole numbers")]
        let (left, right) = {
            // (the cells of a row are in the order of the columns)
            let next = row.partition_point(|o| o.col < g);
            let left = next.checked_sub(1).and_then(|k| row.get(k));
            (left.filter(|o| o.col + o.span == g), row.get(next).filter(|o| o.col == g))
        };
        let b = match (left, right) {
            (Some(l), Some(r)) => heavier(self.edge(l, Side::Right), self.edge(r, Side::Left)),
            (l, r) => l.and_then(|l| self.edge(l, Side::Right)).or_else(|| r.and_then(|r| self.edge(r, Side::Left))),
        };
        b.filter(|b| border_width(Some(b)) > 0.0)
    }

    fn vertical_lines(&self, ri: Option<usize>, g: f64, x: f64) -> Option<Lines> {
        self.vertical(ri?, g).map(|b| Lines::new(b, x))
    }
}

/// The borders of the row: `h` = its height with the bands, `close` = the bottom band of the table's last row (0: the next
/// row draws the boundary).
pub(super) fn row_borders(cx: &mut Cx<'_, '_>, rc: &RowCtx, above: Above, h: f64, close: f64) -> LResult<PassItems> {
    let t = &*rc.tbl;
    let ri = rc.ri;
    let mut out = PassItems::new();
    let top = top_boundary(rc, above);
    boundary(cx, rc, &top, &mut out)?;
    let bottom = (close > 0.0).then(|| bottom_boundary(rc, h - close));
    // the vertical borders, between the two boundaries
    let mut g = f64::NAN;
    for ci in &rc.infos {
        let s = rc.slot(ci)?;
        #[expect(clippy::float_cmp, reason = "grid columns: whole numbers")]
        let first = if s.col == g { None } else { Some((s.col, ci.x0)) };
        g = s.col + s.span;
        for (g, x) in first.into_iter().chain([(g, ci.x1)]) {
            let x = t.x + x;
            let (Some(b), Some(v)) = (t.vertical(ri, g), t.vertical_lines(Some(ri), g, x)) else { continue };
            // a single line goes down over the corners of the last row
            let to = bottom.as_ref().map_or(h, |b| {
                let s = b.sides(g);
                if v.simple && covers(&v, &s) { h } else { b.y }
            });
            let sides = top.sides(g);
            let up = t.vertical_lines(top.up, g, x);
            if v.simple {
                paint_border(cx, &mut out, Some(b), x, down_from(0, &v, &sides, up.as_ref()), x, to, None)?;
                continue;
            }
            for (i, band) in v.bands.iter().enumerate() {
                let (a, z) = v.line(i);
                paint_ink(cx, &mut out, b, band.ink, [a, down_from(i, &v, &sides, up.as_ref()), z, to])?;
            }
        }
    }
    if let Some(b) = &bottom {
        boundary(cx, rc, b, &mut out)?;
    }
    Ok(out)
}

/// The boundary that closes the row when the page ends under it (`h` = the row's height): the cells' own bottom borders,
/// also under a merged cell that goes on.
pub(super) fn page_end_borders(cx: &mut Cx<'_, '_>, rc: &RowCtx, h: f64) -> LResult<PassItems> {
    let mut out = PassItems::new();
    boundary(cx, rc, &bottom_boundary(rc, h), &mut out)?;
    Ok(out)
}

/// Where line `i` of a vertical border starts under the boundary at the top of the row.
fn down_from(i: usize, v: &Lines, s: &Sides, up: Option<&Lines>) -> f64 {
    let n = v.bands.len();
    let widest = [s.left.as_ref(), s.right.as_ref(), up].into_iter().flatten().fold(0.0, |m, l| jm::max(m, l.total));
    let through = upright(up.is_some(), true, v, s.left.as_ref(), s.right.as_ref());
    [(&s.left, i), (&s.right, n.saturating_sub(1 + i))].into_iter().fold(0.0, |y, (h, from_corner)| match h {
        Some(h) if same(v, h) => jm::max(y, h.line(n - 1 - from_corner).0),
        Some(h) if v.simple && h.simple => {
            if widest > v.total + 0.01 {
                jm::max(y, h.end())
            } else {
                y
            }
        }
        Some(h) if !through => jm::max(y, h.end()),
        _ => y,
    })
}

/// Where line `i` of a composite vertical border from above ends in a boundary (`y0` = the boundary's top).
fn up_to(i: usize, v: &Lines, s: &Sides, y0: f64) -> f64 {
    let n = v.bands.len();
    let y = [(&s.left, i), (&s.right, n.saturating_sub(1 + i))].into_iter().fold(f64::INFINITY, |y, (h, from_corner)| match h {
        Some(h) if same(v, h) => jm::min(y, h.line(from_corner).1),
        Some(_) => jm::min(y, y0),
        None => y,
    });
    if y.is_finite() { y } else { y0 }
}

/// A grid line where a horizontal border begins or ends.
struct Joint {
    x: f64,
    /// the border on the other side of the grid line
    through: Option<Lines>,
    up: Option<Lines>,
    down: Option<Lines>,
}

/// Where line `i` of the horizontal border `l` begins (`start`) or ends at a grid line.
fn across(i: usize, l: &Lines, start: bool, j: &Joint) -> f64 {
    let n = l.bands.len();
    let mut out: Option<f64> = None;
    for (v, from_corner) in [(&j.up, i), (&j.down, n.saturating_sub(1 + i))] {
        let Some(v) = v else { continue };
        let (near, far) = if start { (v.end(), v.at) } else { (v.at, v.end()) };
        let at = if same(l, v) {
            if start { v.line(n - 1 - from_corner).0 } else { v.line(from_corner).1 }
        } else if l.simple && v.simple {
            // the widest border has the corner; of equal ones the vertical line covers it, but one that only comes from
            // above ends at the boundary
            let widest = [&j.up, &j.down].into_iter().flatten().fold(0.0, |m, v| jm::max(m, v.total));
            if widest > l.total + 0.01 {
                near
            } else if widest < l.total - 0.01 || (j.down.is_none() && j.through.is_none()) {
                far
            } else {
                j.x
            }
        } else if upright(j.up.is_some(), j.down.is_some(), v, Some(l), j.through.as_ref()) {
            near
        } else if j.through.is_some() {
            j.x
        } else {
            far
        };
        out = Some(match out {
            None => at,
            Some(o) if start => jm::max(o, at),
            Some(o) => jm::min(o, at),
        });
    }
    out.unwrap_or(j.x)
}

/// The horizontal borders above the row.
fn top_boundary<'r>(rc: &'r RowCtx, above: Above) -> Boundary<'r> {
    let t = &*rc.tbl;
    let ri = rc.ri;
    let mut segs: Vec<Seg<'r>> = Vec::new();
    for ci in &rc.infos {
        let Some(s) = t.row_slots(ri).get(ci.j) else { continue };
        let b = match above {
            Above::Part => t.page_edge(s, Side::Top).or(t.edge(s, Side::Bottom)),
            Above::Page => t.page_edge(s, Side::Top),
            Above::Header if s.merged => t.edge(s, Side::Top),
            _ if s.merged => None,
            _ => t.top_winner(s),
        };
        seg(&mut segs, ci.x0, ci.x1, s, b);
    }
    // the cells of the row above over columns that this row leaves out
    if matches!(above, Above::Row | Above::Header) && ri > 0 {
        let (first, last) = t.extent(ri);
        for u in t.row_slots(ri - 1) {
            let (from, to) = (u.col, u.col + u.span);
            let Some(spec) = t.edge(u, Side::Bottom).filter(|b| border_width(Some(b)) > 0.0) else { continue };
            for (col, end) in [(from, jm::min(to, first)), (jm::max(from, last), to)] {
                if col < end {
                    segs.push(Seg { x0: t.col_x(ri, col), x1: t.col_x(ri, end), col, end, spec });
                }
            }
        }
        segs.sort_by(|a, b| a.x0.total_cmp(&b.x0));
    }
    let up = (matches!(above, Above::Row | Above::Header)).then(|| ri.checked_sub(1)).flatten();
    Boundary { segs, y: 0.0, up, down: Some(ri), closes: false }
}

fn seg<'r>(segs: &mut Vec<Seg<'r>>, x0: f64, x1: f64, s: &Slot, b: Option<&'r BorderSpec>) {
    if let Some(b) = b.filter(|b| border_width(Some(b)) > 0.0) {
        segs.push(Seg { x0, x1, col: s.col, end: s.col + s.span, spec: b });
    }
}

/// The horizontal borders under the row where the table or the page ends.
fn bottom_boundary(rc: &RowCtx, y: f64) -> Boundary<'_> {
    let t = &*rc.tbl;
    let mut segs = Vec::new();
    let last = rc.ri + 1 >= t.n_rows;
    for ci in &rc.infos {
        let Some(s) = t.row_slots(rc.ri).get(ci.j) else { continue };
        let b = if last { t.edge(s, Side::Bottom) } else { t.page_edge(s, Side::Bottom) };
        seg(&mut segs, ci.x0, ci.x1, s, if last { b.or(t.edge(s, Side::Top)) } else { b });
    }
    Boundary { segs, y, up: Some(rc.ri), down: None, closes: true }
}

/// Paints the horizontal borders of a boundary, and the ends of the vertical ones of the row above in it.
fn boundary(cx: &mut Cx<'_, '_>, rc: &RowCtx, b: &Boundary<'_>, out: &mut PassItems) -> LResult<()> {
    let t = &*rc.tbl;
    // the last row's vertical lines go down to its foot
    let foot = b.closes && rc.ri + 1 >= t.n_rows;
    for s in &b.segs {
        let l = b.lines(s.spec);
        let joint = |g: f64, x: f64, start: bool| {
            let sides = b.sides(g);
            let through = if start { sides.left } else { sides.right };
            Joint { x, through, up: t.vertical_lines(b.up, g, x), down: t.vertical_lines(b.down, g, x) }
        };
        let (j0, j1) = (joint(s.col, t.x + s.x0, true), joint(s.end, t.x + s.x1, false));
        let end = |i: usize, start: bool| {
            let j = if start { &j0 } else { &j1 };
            if start && b.closes && j.up.is_none() { j.x - NO_SIDE } else { across(i, &l, start, j) }
        };
        if l.simple {
            let y = b.y + border_width(Some(s.spec)) / 2.0;
            paint_border(cx, out, Some(s.spec), end(0, true), y, end(0, false), y, None)?;
            continue;
        }
        for (i, band) in l.bands.iter().enumerate() {
            let (a, z) = l.line(i);
            paint_ink(cx, out, s.spec, band.ink, [end(i, true), a, end(i, false), z])?;
        }
    }
    let Some(up) = b.up else { return Ok(()) };
    let mut done = f64::NAN;
    for u in t.row_slots(up) {
        #[expect(clippy::float_cmp, reason = "grid columns: whole numbers")]
        let first = if u.col == done { None } else { Some(u.col) };
        done = u.col + u.span;
        for g in first.into_iter().chain([done]) {
            let x = t.x + t.col_x(rc.ri, g);
            let (Some(spec), Some(v)) = (t.vertical(up, g), t.vertical_lines(Some(up), g, x)) else { continue };
            let s = b.sides(g);
            if v.simple {
                // the widest border of the corner, from above: it has the corner
                let h = [&s.left, &s.right].into_iter().flatten().fold(0.0, |m, h| jm::max(m, h.total));
                let down = t.vertical_lines(b.down, g, x).map_or(0.0, |d| d.total);
                if !foot && h > 0.0 && v.total > h + 0.01 && v.total > down + 0.01 && covers(&v, &s) {
                    paint_border(cx, out, Some(spec), x, b.y, x, b.y + h, None)?;
                }
                continue;
            }
            for (i, band) in v.bands.iter().enumerate() {
                let (a, z) = v.line(i);
                paint_ink(cx, out, spec, band.ink, [a, b.y, z, up_to(i, &v, &s, b.y)])?;
            }
        }
    }
    Ok(())
}
