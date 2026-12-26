//! What is inside a painted box: the form of a path and the colours of a picture, in a few numbers that do not depend on how
//! a writer builds them (SHAPE and COLOURS of `tools/conformance/pptx-extract.py`, which has the same functions).

use uo_jsnum::math::{abs, hypot, max, min, round};

use super::pdf::{Box4, M, at};

/// A shape is read along this many rows of its box, a picture at as many points a side.
pub const ROWS: usize = 32;
/// A picture is averaged down to at most this many pixels a side.
const SIDE: usize = 64;
/// What is under a picture: transparent parts count, and a white icon is not nothing.
pub const GROUND: [u8; 3] = [255, 0, 255];
/// A box thinner than this (pt) has no shape.
const FLAT: f64 = 2.0;

/// The ink of a box, in %: how much, its mean place (x, y) and how far it follows the diagonal.
pub type Shape = [f64; 4];
/// A plain rectangle.
pub const FULL: Shape = [100.0, 50.0, 50.0, 0.0];

pub type Points = Vec<(f64, f64)>;
type Span = (f64, f64);

/// The sides of a filled path that are not level, and its rule of filling.
#[derive(Debug)]
pub struct Area {
    /// from and to in y, x at the start, slope
    sides: Vec<[f64; 4]>,
    odd: bool,
}

impl Area {
    pub fn new(path: &[Points], odd: bool) -> Area {
        let mut sides = Vec::new();
        for p in path {
            for (i, &(x0, y0)) in p.iter().enumerate() {
                let (x1, y1) = p[(i + 1) % p.len()];
                if y0 != y1 {
                    sides.push([y0, y1, x0, (x1 - x0) / (y1 - y0)]);
                }
            }
        }
        Area { sides, odd }
    }

    /// Where row `k` of the box `b` (from its top) is inside: from and to, 0 to 1.
    fn row(&self, b: Box4, k: usize) -> Vec<Span> {
        let wide = if b[2] == b[0] { 1.0 } else { b[2] - b[0] };
        let y = b[3] - (k as f64 + 0.5) / ROWS as f64 * (b[3] - b[1]);
        let mut hits: Vec<(f64, i32)> = self
            .sides
            .iter()
            .filter(|[y0, y1, ..]| min(*y0, *y1) <= y && y < max(*y0, *y1))
            .map(|[y0, y1, x0, slope]| (min(1.0, max(0.0, (x0 + (y - y0) * slope - b[0]) / wide)), if y1 > y0 { 1 } else { -1 }))
            .collect();
        hits.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
        let (mut out, mut turn) = (Vec::new(), 0);
        for (i, w) in hits.windows(2).enumerate() {
            turn += w[0].1;
            if (if self.odd { i % 2 == 0 } else { turn != 0 }) && w[1].0 > w[0].0 {
                out.push((w[0].0, w[1].0));
            }
        }
        out
    }
}

/// One rectangle along the axes.
pub fn is_box(path: &[Points]) -> bool {
    let [p] = path else { return false };
    if !(p.len() == 4 || p.len() == 5 && p[4] == p[0]) {
        return false;
    }
    let near = |a: f64, b: f64| abs(a - b) < 0.02;
    let level = |i: usize| near(p[i].1, p[(i + 1) % 4].1);
    let upright = |i: usize| near(p[i].0, p[(i + 1) % 4].0);
    (0..4).all(|i| if i % 2 == 1 { upright(i) } else { level(i) }) || (0..4).all(|i| if i % 2 == 1 { level(i) } else { upright(i) })
}

/// What of each row is inside all the areas.
fn rows<'a>(areas: impl Iterator<Item = &'a Area> + Clone, b: Box4) -> Vec<Vec<Span>> {
    let both = |a: &[Span], o: &[Span]| -> Vec<Span> {
        a.iter().flat_map(|a| o.iter().map(|o| (max(a.0, o.0), min(a.1, o.1)))).filter(|s| s.0 < s.1).collect()
    };
    (0..ROWS).map(|k| areas.clone().fold(vec![(0.0, 1.0)], |s, a| both(&s, &a.row(b, k)))).collect()
}

fn shape(mass: f64, x: f64, y: f64, xy: f64) -> Shape {
    if mass <= 0.0 {
        return [0.0, 50.0, 50.0, 0.0];
    }
    let (x, y) = (x / mass, y / mass);
    [mass, x, y, 12.0 * (xy / mass - x * y)].map(|v| round(100.0 * v))
}

fn ink(rows: &[Vec<Span>], b: Box4) -> Shape {
    if min(b[2] - b[0], b[3] - b[1]) < FLAT {
        return FULL;
    }
    let (mut mass, mut x, mut y, mut xy) = (0.0, 0.0, 0.0, 0.0);
    for (k, spans) in rows.iter().enumerate() {
        let v = (k as f64 + 0.5) / ROWS as f64;
        for (a, c) in spans {
            let (w, m) = ((c - a) / ROWS as f64, (a + c) / 2.0);
            (mass, x, y, xy) = (mass + w, x + w * m, y + w * v, xy + w * m * v);
        }
    }
    shape(mass, x, y, xy)
}

/// The shape of what is inside all the areas.
pub fn filled<'a>(areas: impl Iterator<Item = &'a Area> + Clone, b: Box4) -> Shape {
    if areas.clone().next().is_none() { FULL } else { ink(&rows(areas, b), b) }
}

/// The shape of the lines of a path: their length over the perimeter of the box, for its area.
pub fn stroked(path: &[Points], b: Box4) -> Shape {
    let (w, h) = (b[2] - b[0], b[3] - b[1]);
    if min(w, h) < FLAT {
        return FULL;
    }
    let (mut mass, mut x, mut y, mut xy) = (0.0, 0.0, 0.0, 0.0);
    for s in path.iter().flat_map(|p| p.windows(2)) {
        let (x0, y0) = ((s[0].0 - b[0]) / w, (b[3] - s[0].1) / h);
        let (dx, dy) = ((s[1].0 - s[0].0) / w, (s[0].1 - s[1].1) / h);
        // the part inside the box
        let (mut lo, mut hi) = (0.0, 1.0);
        for (v, d) in [(x0, dx), (y0, dy)] {
            if d != 0.0 {
                let (s, t) = (-v / d, (1.0 - v) / d);
                (lo, hi) = (max(lo, min(s, t)), min(hi, max(s, t)));
            } else if !(-1e-6..=1.0 + 1e-6).contains(&v) {
                hi = -1.0;
            }
        }
        if hi <= lo {
            continue;
        }
        let n = hypot(dx * w, dy * h) * (hi - lo) / (2.0 * (w + h));
        let (mx, my) = (x0 + dx * (lo + hi) / 2.0, y0 + dy * (lo + hi) / 2.0);
        (mass, x, y) = (mass + n, x + n * mx, y + n * my);
        xy += n * (mx * my + dx * dy * (hi - lo) * (hi - lo) / 12.0);
    }
    shape(mass, x, y, xy)
}

/// A picture over [`GROUND`], averaged down.
#[derive(Debug)]
pub struct Pixels {
    w: usize,
    h: usize,
    rgb: Vec<[f64; 3]>,
}

impl Pixels {
    /// A picture of `size` pixels from its colour at (x, y).
    pub fn new(size: (usize, usize), color: impl Fn(usize, usize) -> [f64; 3]) -> Pixels {
        let (w, h) = (size.0.min(SIDE), size.1.min(SIDE));
        let mut rgb = Vec::with_capacity(w * h);
        for (j, i) in (0..h).flat_map(|j| (0..w).map(move |i| (j, i))) {
            let (xs, ys) = (i * size.0 / w..(i + 1) * size.0 / w, j * size.1 / h..(j + 1) * size.1 / h);
            let n = (xs.len() * ys.len()) as f64;
            let mut sum = [0.0; 3];
            for (y, x) in ys.flat_map(|y| xs.clone().map(move |x| (y, x))) {
                let c = color(x, y);
                (0..3).for_each(|k| sum[k] += c[k]);
            }
            rgb.push(sum.map(|v| v / n));
        }
        Pixels { w, h, rgb }
    }
}

/// The cell of a pattern: from the page to the pattern, the origin and the steps.
#[derive(Debug, Clone, Copy)]
pub struct Cell {
    pub back: M,
    pub origin: (f64, f64),
    pub step: (f64, f64),
}

pub fn inverse(m: M) -> M {
    let det = m[0] * m[3] - m[1] * m[2];
    if det == 0.0 {
        return [0.0, 0.0, 0.0, 0.0, -1.0, -1.0];
    }
    let (a, b, c, d) = (m[3] / det, -m[1] / det, -m[2] / det, m[0] / det);
    [a, b, c, d, -m[4] * a - m[5] * c, -m[4] * b - m[5] * d]
}

/// The mean colours of the four quarters of the box `b`. `tiles`: from the page (or the
/// pattern) to the unit square of each picture; without its pixels the colours are `?`.
pub fn picture<'a>(
    tiles: &[(M, Option<&Pixels>)],
    cell: Option<Cell>,
    alpha: f64,
    clips: impl Iterator<Item = &'a Area> + Clone,
    b: Box4,
) -> String {
    let rows = rows(clips, b);
    if tiles.is_empty() || tiles.iter().any(|t| t.1.is_none()) {
        return "?".into();
    }
    let ground = GROUND.map(f64::from);
    let mut sums = [[0.0; 3]; 4];
    for (k, i) in (0..ROWS).flat_map(|k| (0..ROWS).map(move |i| (k, i))) {
        let f = (i as f64 + 0.5) / ROWS as f64;
        let mut color = None;
        if rows[k].iter().any(|s| s.0 <= f && f < s.1) {
            let (mut x, mut y) = (b[0] + f * (b[2] - b[0]), b[3] - (k as f64 + 0.5) / ROWS as f64 * (b[3] - b[1]));
            if let Some(c) = cell {
                (x, y) = at(c.back, x, y);
                let turn = |v: f64, from: f64, step: f64| v - ((v - from) / step).floor() * step;
                (x, y) = (turn(x, c.origin.0, c.step.0), turn(y, c.origin.1, c.step.1));
            }
            for (m, px) in tiles {
                let (u, v) = at(*m, x, y);
                if let Some(px) = px
                    && (0.0..1.0).contains(&u)
                    && v > 0.0
                    && v <= 1.0
                {
                    color = px.rgb.get(((1.0 - v) * px.h as f64) as usize * px.w + (u * px.w as f64) as usize);
                }
            }
        }
        let s = &mut sums[k / (ROWS / 2) * 2 + i / (ROWS / 2)];
        for j in 0..3 {
            s[j] += color.map_or(ground[j], |c| c[j] * alpha + ground[j] * (1.0 - alpha));
        }
    }
    let n = (ROWS * ROWS / 4) as f64;
    let q = sums.map(|s| s.iter().map(|v| format!("{:02x}", (v / n + 0.5) as u8)).collect::<String>());
    if q.iter().all(|c| *c == q[0]) { q[0].clone() } else { q.join("-") }
}
