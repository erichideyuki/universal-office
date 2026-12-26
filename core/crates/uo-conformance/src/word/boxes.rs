//! What a page has besides text: its size, the pictures and shapes, the fills behind the text (shading, highlight) and the
//! rules (borders, underlines, separators), each way: what we paint and Word does not, and what Word paints and we do not.
//! A wavy underline is a rule with the height of its wave; the shape of the wave is not compared.
//!
//! Compared of each one: its place, and of a path its fill, its stroke and whether it is dashed (when the record has them);
//! of a metafile, one object of Word's PDF, the place and the size of the picture. Not compared: the pixels of a picture,
//! what a metafile paints, the outline of a shape that is not a rectangle (only its bounds), the place of a cropped or a
//! turned picture (only that Word has something there), gradients, patterns and effects. Without the font of the document
//! ([`compare_free`]) no place is: only sizes, numbers and colours. What Word has around a text or a picture with a shadow, a glow or a
//! reflection is not compared either ([`Diff::unseen`]: the document counts as compared in part).

use uo_docx_layout::Layout;
use uo_jsnum::math as jm;
use uo_render::geom::{LineUnit, ShapePart, path_bounds, shaded, shape_parts};
use uo_render::types::{PathCmd, ShapeItem, Stroke};
use uo_render::{Item, Sym};

use super::lines::{IDENTITY, Matrix, Transforms, apply, colour};
use crate::office::{self, Paint, Rgb, apart};

/// A box edge is Word's within this (pt), after the half of its outline that Word's path has outside.
const EDGE: f64 = 0.6;

/// The thin paths are rules, not boxes: the widest border of Word has 6 pt.
const THIN: f64 = 6.2;

#[derive(Clone, Copy, Debug)]
struct Rect {
    x0: f64,
    y0: f64,
    x1: f64,
    y1: f64,
}

impl Rect {
    fn grown(self, by: f64) -> Rect {
        Rect { x0: self.x0 - by, y0: self.y0 - by, x1: self.x1 + by, y1: self.y1 + by }
    }

    fn holds(&self, r: &Rect) -> bool {
        r.x0 >= self.x0 && r.y0 >= self.y0 && r.x1 <= self.x1 && r.y1 <= self.y1
    }

    fn meets(&self, r: &Rect) -> bool {
        r.x0 <= self.x1 && r.x1 >= self.x0 && r.y0 <= self.y1 && r.y1 >= self.y0
    }

    fn with(self, r: Rect) -> Rect {
        Rect { x0: jm::min(self.x0, r.x0), y0: jm::min(self.y0, r.y0), x1: jm::max(self.x1, r.x1), y1: jm::max(self.y1, r.y1) }
    }

    /// The largest distance of an edge.
    fn far(&self, r: &Rect) -> f64 {
        [self.x0 - r.x0, self.y0 - r.y0, self.x1 - r.x1, self.y1 - r.y1].into_iter().fold(0.0, |a, d| jm::max(a, d.abs()))
    }

    /// How far the edges are from being between those of `a` and of `b`, which is around it: of the points of an outline
    /// pdfium counts some and others not.
    fn between(&self, a: &Rect, b: &Rect) -> f64 {
        let off = |v: f64, p: f64, q: f64| jm::max(jm::min(p, q) - v, v - jm::max(p, q));
        [off(self.x0, a.x0, b.x0), off(self.y0, a.y0, b.y0), off(self.x1, a.x1, b.x1), off(self.y1, a.y1, b.y1)]
            .into_iter()
            .fold(0.0, jm::max)
    }

    /// The square where two borders meet: Word draws it apart, and we do not always. It belongs to the rules it is in line
    /// with ([`with_squares`]).
    fn small(&self) -> bool {
        let (w, h) = (self.x1 - self.x0, self.y1 - self.y0);
        (w < THIN && h < 1.5 * THIN) || (h < THIN && w < 1.5 * THIN)
    }

    /// At the origin: its size only.
    fn sized(self) -> Rect {
        Rect { x0: 0.0, y0: 0.0, x1: self.x1 - self.x0, y1: self.y1 - self.y0 }
    }

    fn turned(self, m: &Matrix) -> Rect {
        let at = |x: f64, y: f64| apply(m, x * 20.0, y * 20.0);
        let p = [at(self.x0, self.y0), at(self.x1, self.y0), at(self.x0, self.y1), at(self.x1, self.y1)];
        p.iter().skip(1).fold(Rect { x0: p[0].0, y0: p[0].1, x1: p[0].0, y1: p[0].1 }, |r, p| Rect {
            x0: jm::min(r.x0, p.0),
            y0: jm::min(r.y0, p.1),
            x1: jm::max(r.x1, p.0),
            y1: jm::max(r.y1, p.1),
        })
    }
}

impl std::fmt::Display for Rect {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{:.2},{:.2}–{:.2},{:.2}", self.x0, self.y0, self.x1, self.y1)
    }
}

/// What a missing or an extra object counts: 1, and more by how far the nearest one like it is (up to 5 at 50 pt), so that
/// one already off is seen when it goes further.
fn lone(nearest: Option<f64>) -> f64 {
    1.0 + jm::min(nearest.unwrap_or(50.0), 50.0) / 10.0
}

/// A horizontal or vertical rule: its centre, thickness and ends.
#[derive(Clone, Debug)]
struct Rule {
    vertical: bool,
    c: f64,
    t: f64,
    a: f64,
    b: f64,
    paint: Look,
    /// only a stroke, not dashed: Word cuts a wavy underline into pieces of 75 pt, each with its own bounds
    wave: bool,
}

/// A piece short both ways, the corner of a border for example; `own`: a rule of its own when it is in line with nothing.
#[derive(Clone, Debug)]
struct Piece {
    at: Rect,
    look: Look,
    own: bool,
}

/// The colour of a rule and whether it is dashed (none: not in the record).
type Look = Option<(Rgb, bool)>;

impl Rule {
    /// Of a stroke: as thick as it is.
    fn stroked(r: Rect, paint: Look) -> Option<Rule> {
        let (w, h) = (r.x1 - r.x0, r.y1 - r.y0);
        if h > 1.5 * w {
            Some(Rule { vertical: true, c: (r.x0 + r.x1) / 2.0, t: w, a: r.y0, b: r.y1, paint, wave: false })
        } else if w > 1.5 * h {
            Some(Rule { vertical: false, c: (r.y0 + r.y1) / 2.0, t: h, a: r.x0, b: r.x1, paint, wave: false })
        } else {
            None
        }
    }

    fn of(r: Rect, paint: Look) -> Option<Rule> {
        let (w, h) = (r.x1 - r.x0, r.y1 - r.y0);
        // (a piece of a border may be short: it is joined to the others before the short ones are left out; the shortest is
        // the 0.72 pt of a border of 0.48 pt between two rows, one and a half times as long but for the rounding of the record)
        if w < THIN && h >= 1.5 * w - 0.005 {
            Some(Rule { vertical: true, c: (r.x0 + r.x1) / 2.0, t: w, a: r.y0, b: r.y1, paint, wave: false })
        } else if h < THIN && w >= 1.5 * h - 0.005 {
            Some(Rule { vertical: false, c: (r.y0 + r.y1) / 2.0, t: h, a: r.x0, b: r.x1, paint, wave: false })
        } else {
            None
        }
    }

    fn dashed(&self) -> bool {
        self.paint.is_some_and(|p| p.1)
    }

    fn at(&self) -> Rect {
        let (a, b) = (self.c - self.t / 2.0, self.c + self.t / 2.0);
        if self.vertical { Rect { x0: a, y0: self.a, x1: b, y1: self.b } } else { Rect { x0: self.a, y0: a, x1: self.b, y1: b } }
    }

    fn far(&self, r: &Rule) -> f64 {
        jm::max((self.c - r.c).abs() + (self.t - r.t).abs(), jm::max((self.a - r.a).abs(), (self.b - r.b).abs()))
    }
}

/// The rule of a path of Word's that is only a stroke: its bounds have the width of the stroke on every side.
fn stroke_of(r: Rect, paint: Look) -> Option<Rule> {
    let rule = Rule::stroked(r, paint)?;
    Some(Rule { t: rule.t / 2.0, a: rule.a + rule.t / 2.0, b: rule.b - rule.t / 2.0, wave: !rule.dashed(), ..rule })
}

impl std::fmt::Display for Rule {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let kind = if self.vertical { "vertical rule x" } else { "rule y" };
        write!(f, "{kind} {:.2} ({:.2} thick) {:.2}–{:.2}", self.c, self.t, self.a, self.b)
    }
}

/// How far the pages, boxes and rules are, and the first difference.
#[derive(Debug, Default)]
pub struct Diff {
    pub sizes: usize,
    /// our pictures and shapes that are not Word's
    pub boxes: f64,
    /// Word's pictures and paths that we do not paint
    pub lost: f64,
    /// the fills behind the text, of both sides
    pub fills: f64,
    pub rules: f64,
    /// objects in Word's place with another colour, or dashed on one side only
    pub paint: f64,
    /// objects of Word's near a text or a picture with effects were not compared
    pub unseen: bool,
    pub note: Option<String>,
}

impl Diff {
    fn note(&mut self, page: usize, text: impl FnOnce() -> String) {
        self.note.get_or_insert_with(|| format!("p{} {}", page + 1, text()));
    }

    /// Two colours of the same thing; `None`: not painted.
    fn colours(&mut self, page: usize, what: &str, word: Option<Rgb>, ours: Option<Rgb>) {
        let off = match (word, ours) {
            (Some(w), Some(o)) => apart(w, o),
            (None, None) => 0,
            _ => 255,
        };
        if off > super::TINT {
            self.paint += 1.0 + f64::from(off) / 255.0;
            self.note(page, || format!("{what}: {ours:02X?} (Word {word:02X?})"));
        }
    }
}

fn rect(x: f64, y: f64, w: f64, h: f64) -> Rect {
    Rect { x0: x / 20.0, y0: y / 20.0, x1: (x + w) / 20.0, y1: (y + h) / 20.0 }
}

/// Whether the bounds `r` of a path of Word's are the box `b`: with nothing outside it, a hairline, or half or all of
/// `outline` (pdfium answers the bounds of a stroke with all of its width on each side).
fn same_box(r: &Rect, b: &Rect, outline: f64) -> bool {
    [0.0, 0.25, 0.5, outline / 2.0, outline].into_iter().any(|s| r.grown(-s).far(b) <= EDGE)
}

/// The box four lines in a row go around: top, bottom, left and right.
fn closed(items: &[Item]) -> Option<Rect> {
    let line = |i: usize| match items.get(i)? {
        Item::Line { x1, y1, x2, y2, .. } => Some([*x1, *y1, *x2, *y2]),
        _ => None,
    };
    let ([x0, y0, x1, _], [_, y1, _, _]) = (line(0)?, line(1)?);
    let around = [[x0, y0, x1, y0], [x0, y1, x1, y1], [x0, y0, x0, y1], [x1, y0, x1, y1]];
    let is = (0..4).all(|i| line(i).is_some_and(|l| l.iter().zip(&around[i]).all(|(a, b)| (a - b).abs() < 0.1)));
    is.then(|| rect(x0, y0, x1 - x0, y1 - y0))
}

/// The fill and the stroke of one of our shapes, when they are plain colours.
#[derive(Clone, Copy, Debug, Default)]
struct Plain {
    fill: Option<Option<Rgb>>,
    stroke: Option<Option<(Rgb, bool)>>,
}

/// A picture or a shape of ours.
struct Thing {
    at: Rect,
    /// with the points of its outline at the sharp corners, which pdfium counts
    pointed: Rect,
    outline: f64,
    /// a picture or a plain rectangle, which is one object of Word's; of any other shape, Word's paths together have its
    /// bounds, within what the corners of an outline go further
    exact: bool,
    /// a picture: of a cropped or a turned one only that Word has something there
    image: bool,
    /// a line across (the diagonal border of a cell): one path of Word's, of its own
    across: bool,
    plain: Plain,
}

/// What one of our pages paints.
#[derive(Default)]
struct Ours {
    rules: Vec<Rule>,
    /// the squares in the corners of the borders, and other short pieces
    squares: Vec<Piece>,
    things: Vec<Thing>,
    fills: Vec<(Rect, Look)>,
    /// text drawn as outlines: Word has a path (or a picture) per piece
    outlined: Vec<Rect>,
    /// text with effects, by line: Word has a picture of its shadow, glow or reflection, and paths of its outline
    effects: Vec<Rect>,
    /// the inside of text boxes: Word makes one picture of the text of some (in a group, translucent)
    clips: Vec<Rect>,
}

/// Word's objects of a page and which ones have a partner.
struct Theirs<'a> {
    objects: &'a [office::Object],
    at: Vec<Rect>,
    used: Vec<bool>,
}

impl Theirs<'_> {
    /// Marks the objects that `is` holds for, and answers them.
    fn take(&mut self, is: impl Fn(&office::Object, &Rect) -> bool) -> Vec<usize> {
        let found: Vec<usize> = (0..self.at.len()).filter(|&k| is(&self.objects[k], &self.at[k])).collect();
        for &k in &found {
            self.used[k] = true;
        }
        found
    }
}

impl Theirs<'_> {
    /// Marks one object without a partner that `is` holds for.
    fn one(&mut self, is: impl Fn(&office::Object, &Rect) -> bool) -> Option<usize> {
        let k = (0..self.at.len()).find(|&k| !self.used[k] && is(&self.objects[k], &self.at[k]))?;
        self.used[k] = true;
        Some(k)
    }
}

/// The paths of a shape: Word draws each `<a:path>` of a preset as one object, so ours are compared one by one. The faces
/// of a shape with effects are one thing.
fn shape(s: &ShapeItem, layout: &Layout, m: &Matrix) -> Vec<Thing> {
    if s.fill.is_none() && s.stroke.is_none() && s.grad.is_none() && s.pattern.is_none() && s.blip.is_none() && s.fx.is_none() {
        return Vec::new();
    }
    let parts = shape_parts(LineUnit::CanvasTwips, &s.geom, &layout.resources, [s.x, s.y, s.w, s.h], s.line);
    let outline = s.stroke.as_ref().map_or(0.0, |s| s.width_pt);
    let is_rect = String::from_utf16_lossy(layout.resources.symbols.get(s.geom.geom)) == "rect";
    let of = |c: Sym| colour(layout, c);
    let effects = s.grad.is_some() || s.pattern.is_some() || s.blip.is_some() || s.shadow.is_some() || s.fx.is_some();
    let exact = is_rect && s.geom.rot.get().unwrap_or(0.0) == 0.0 && *m == IDENTITY;
    // (a fill that lets everything through paints nothing)
    let filled = s.fill.is_some() && s.geom.fill_alpha.get() != Some(0.0);
    if !effects && !filled && s.stroke.is_none() {
        return Vec::new();
    }
    let several = parts.len() > 1;
    let thing = |parts: &[ShapePart]| {
        let bounds = parts
            .iter()
            .map(|p| path_bounds(&p.cmds))
            .reduce(|a, b| (jm::min(a.0, b.0), jm::min(a.1, b.1), jm::max(a.2, b.2), jm::max(a.3, b.3)));
        let (x0, y0, x1, y1) = bounds?;
        let at = rect(x0, y0, x1 - x0, y1 - y0);
        let plain = if effects {
            Plain::default()
        } else {
            let filled = parts.iter().rev().find(|p| p.fill);
            let fill = filled.and_then(|p| Some(shaded(of(s.fill?)?.map(|c| f64::from(c) / 255.0), p.shade)));
            let fill = fill.map(|c| c.map(|v| uo_jsnum::conv::to_uint8_clamp(jm::round(v * 255.0))));
            let stroke = s.stroke.as_ref().filter(|_| parts.iter().any(|p| p.stroke));
            let stroke = stroke.and_then(|k| Some((of(k.color)?, k.dash.is_some())));
            // (of several paths, one in the same place may have what this one does not)
            Plain { fill: (!several || fill.is_some()).then_some(fill), stroke: (!several || stroke.is_some()).then_some(stroke) }
        };
        let points = points(parts, outline * 20.0);
        let pointed = points.into_iter().fold(at, |r, (x, y)| r.with(rect(x, y, 0.0, 0.0)));
        Some(Thing {
            at: if exact { at } else { at.turned(m) },
            pointed: pointed.turned(m),
            outline,
            exact,
            image: false,
            across: false,
            plain,
        })
    };
    if effects {
        return thing(&parts).into_iter().collect();
    }
    let painted = parts.iter().filter(|p| (p.fill && s.fill.is_some()) || (p.stroke && s.stroke.is_some()));
    painted.filter_map(|p| thing(std::slice::from_ref(p))).collect()
}

/// The points of an outline of `width` where two sides meet: the corner goes further the sharper it is.
fn points(parts: &[ShapePart], width: f64) -> Vec<(f64, f64)> {
    let mut out = Vec::new();
    let mut corner = |a: (f64, f64), p: (f64, f64), b: (f64, f64)| {
        let unit = |q: (f64, f64)| {
            let (x, y) = (q.0 - p.0, q.1 - p.1);
            let l = jm::sqrt(x * x + y * y);
            (l > 1e-6).then(|| (x / l, y / l))
        };
        let (Some(u), Some(v)) = (unit(a), unit(b)) else { return };
        let (x, y) = (u.0 + v.0, u.1 + v.1);
        let l = jm::sqrt(x * x + y * y);
        // the half of the angle between the sides: its sine is half of the distance of the two directions
        let sine = jm::sqrt((u.0 - v.0) * (u.0 - v.0) + (u.1 - v.1) * (u.1 - v.1)) / 2.0;
        if l > 1e-6 && sine > 0.1 {
            out.push((p.0 - x / l * width / sine, p.1 - y / l * width / sine));
        }
    };
    for part in parts.iter().filter(|p| p.stroke) {
        // of each subpath, the vertices with the point before and the point after them (of a curve, its control points)
        let mut sides: Vec<[(f64, f64); 4]> = Vec::new();
        let (mut at, mut start) = ((0.0, 0.0), (0.0, 0.0));
        for c in &part.cmds {
            let side = match *c {
                PathCmd::M { x, y } => {
                    (at, start) = ((x, y), (x, y));
                    sides.clear();
                    continue;
                }
                PathCmd::L { x, y } => [at, (x, y), at, (x, y)],
                PathCmd::C { x1, y1, x2, y2, x, y } => [at, (x1, y1), (x2, y2), (x, y)],
                PathCmd::Z => [at, start, at, start],
            };
            let long = (side[0].0 - side[3].0).abs() + (side[0].1 - side[3].1).abs() > 0.5;
            if long {
                if let Some(before) = sides.last() {
                    corner(before[2], side[0], side[1]);
                }
                sides.push(side);
            }
            at = side[3];
            if matches!(c, PathCmd::Z)
                && let (Some(first), Some(last)) = (sides.first(), sides.last())
            {
                corner(last[2], start, first[1]);
            }
        }
    }
    out
}

/// The bounds of a box turned around its centre.
fn spun(r: Rect, degrees: f64) -> Rect {
    let a = degrees * std::f64::consts::PI / 180.0;
    let (sin, cos) = (jm::sin(a).abs(), jm::cos(a).abs());
    let (w, h) = ((r.x1 - r.x0) / 2.0, (r.y1 - r.y0) / 2.0);
    let (cx, cy) = (r.x0 + w, r.y0 + h);
    let (w, h) = (w * cos + h * sin, w * sin + h * cos);
    Rect { x0: cx - w, y0: cy - h, x1: cx + w, y1: cy + h }
}

/// Reads one of our pages. A metafile, whose parts are inside a clip, is a picture as large as the clip. `boxed`: whether a
/// path of Word's goes around a box that we draw as four lines.
fn ours(p: &uo_docx_layout::output::LayoutPage, layout: &Layout, boxed: impl Fn(&Rect, f64) -> bool) -> Ours {
    let mut out = Ours::default();
    let list = &p.page.list;
    let line_look = |c: Sym, dashed: bool| Some((colour(layout, c).unwrap_or_default(), dashed));
    let mut at = Transforms::new();
    let mut rest = list.items.as_slice();
    while let Some((item, tail)) = rest.split_first() {
        let four = rest;
        rest = tail;
        if at.take(item) {
            continue;
        }
        let straight = at.now == IDENTITY;
        let index = list.items.len() - four.len();
        match item {
            Item::ClipPush { x, y, w, h } if p.clip_src.iter().any(|(at, _)| *at as usize == index) => {
                let (Some(x), Some(y), Some(w), Some(h)) = (x.get(), y.get(), w.get(), h.get()) else { continue };
                let at_frame = rect(x, y, w, h).turned(&at.now);
                out.things.push(Thing {
                    at: at_frame,
                    pointed: at_frame,
                    outline: 0.0,
                    exact: straight,
                    image: true,
                    across: false,
                    plain: Plain::default(),
                });
                let mut depth = 1;
                while let Some((inner, tail)) = rest.split_first().filter(|_| depth > 0) {
                    depth += i32::from(matches!(inner, Item::ClipPush { .. })) - i32::from(matches!(inner, Item::ClipPop));
                    at.take(inner);
                    rest = tail;
                }
            }
            Item::ClipPush { x, y, w, h } => {
                if let (Some(x), Some(y), Some(w), Some(h)) = (x.get(), y.get(), w.get(), h.get()) {
                    // a wavy underline is a path that goes further than its text, inside a clip
                    if straight
                        && let Some((Item::Path { cmds, fill: None, stroke: Some(k), .. }, tail)) = rest.split_first()
                        && let Some(Item::ClipPop) = tail.first()
                    {
                        let (x0, y0, x1, y1) = path_bounds(list.cmds_of(*cmds));
                        let (x0, x1) = (jm::max(x0, x), jm::min(x1, x + w));
                        // (of a path with corners, pdfium answers the bounds with √2 of its stroke on every side)
                        let r = rect(x0, y0, x1 - x0, y1 - y0).grown(k.width_pt * std::f64::consts::SQRT_2);
                        let look = colour(layout, k.color).map(|c| (c, k.dash.is_some()));
                        if let Some(wave) = Rule::of(r, look).and_then(|_| stroke_of(r, look)) {
                            out.rules.push(wave);
                            rest = &tail[1..];
                            continue;
                        }
                    }
                    out.clips.push(rect(x, y, w, h).turned(&at.now));
                }
            }
            Item::Line { x1, y1, x2, y2, width_pt, color, dash } => {
                // four lines around a box (a check box, a framed box) may be one path of Word's
                if straight
                    && let Some(b) = closed(four)
                    && boxed(&b, *width_pt)
                {
                    let plain = Plain { fill: None, stroke: Some(colour(layout, *color).map(|c| (c, dash.is_some()))) };
                    out.things.push(Thing { at: b, pointed: b, outline: *width_pt, exact: true, image: false, across: false, plain });
                    rest = &four[4..];
                    continue;
                }
                let r = rect(jm::min(*x1, *x2), jm::min(*y1, *y2), (x1 - x2).abs(), (y1 - y2).abs());
                let half = width_pt / 2.0;
                let level = (y1 - y2).abs() < 0.2;
                if straight && (level || (x1 - x2).abs() < 0.2) {
                    let r =
                        if level { Rect { y0: r.y0 - half, y1: r.y1 + half, ..r } } else { Rect { x0: r.x0 - half, x1: r.x1 + half, ..r } };
                    // (Word fills a solid border)
                    if dash.is_none() && *width_pt >= THIN {
                        out.fills.push((r, line_look(*color, false)));
                    } else {
                        out.rules.extend(Rule::stroked(r, line_look(*color, dash.is_some())));
                    }
                } else {
                    let plain = Plain { fill: None, stroke: Some(colour(layout, *color).map(|c| (c, dash.is_some()))) };
                    out.things.push(Thing {
                        at: r.turned(&at.now),
                        pointed: r.turned(&at.now),
                        outline: *width_pt,
                        exact: false,
                        image: false,
                        across: straight,
                        plain,
                    });
                }
            }
            Item::Rect { x, y, w, h, fill, alpha } => {
                let plain = |fill: Sym, alpha: Option<f64>| line_look(fill, false).filter(|_| alpha.is_none_or(|a| a == 1.0));
                let mut r = rect(*x, *y, *w, *h);
                let look = plain(*fill, alpha.get());
                // a highlight is a fill per word: the pieces in a row are one
                while straight
                    && let Some((Item::Rect { x, y, w, h, fill, alpha }, tail)) = rest.split_first()
                    && let q = rect(*x, *y, *w, *h)
                    && (q.x0 - r.x1).abs() < 0.1
                    && (q.y0 - r.y0).abs() + (q.y1 - r.y1).abs() < 0.02
                    && plain(*fill, alpha.get()) == look
                {
                    (r.x1, rest) = (q.x1, tail);
                }
                if !straight {
                    out.things.push(Thing {
                        at: r.turned(&at.now),
                        pointed: r.turned(&at.now),
                        outline: 0.0,
                        exact: false,
                        image: false,
                        across: false,
                        plain: Plain::default(),
                    });
                } else if r.small() {
                    out.squares.push(Piece { at: r, look, own: true });
                } else if let Some(rule) = Rule::of(r, look) {
                    out.rules.push(rule);
                } else {
                    out.fills.push((r, look));
                }
            }
            Item::Image(im) => {
                let turn = im.rot.get().unwrap_or(0.0);
                let exact = turn == 0.0 && im.crop.is_none() && straight;
                let r = rect(im.x, im.y, im.w, im.h);
                let r = if exact { r } else { spun(r, turn).turned(&at.now) };
                if let Some(look) = &im.pic {
                    // the shadow, the glow and the reflection are pictures of Word's too
                    let down = look.reflection.as_ref().map_or(0.0, |f| r.y1 - r.y0 + f.dist_pt);
                    if down > 0.0 || look.shadow.is_some() || look.glow.is_some() || look.soft_edge_pt.get().is_some() {
                        out.effects.push(Rect { y1: r.y1 + down, ..r });
                    }
                }
                out.things.push(Thing { at: r, pointed: r, outline: 0.0, exact, image: true, across: false, plain: Plain::default() });
            }
            Item::Shape(s) => {
                // the plain shadow of a VML shape is a fill of Word's, in its own place
                if let Some(sh) = s.shadow.as_ref()
                    && sh.blur.get().unwrap_or(0.0) == 0.0
                {
                    let r = rect(s.x + sh.dx, s.y + sh.dy, s.w, s.h).turned(&at.now);
                    let ink = colour(layout, sh.color).filter(|_| sh.alpha.get().is_none_or(|a| a == 1.0));
                    let plain = Plain {
                        fill: ink.filter(|_| s.fill.is_some()).map(Some),
                        // (of a thin outline Word draws no shadow)
                        stroke: s.stroke.as_ref().filter(|_| s.fill.is_none()).and_then(|k| ink.map(|c| Some((c, k.dash.is_some())))),
                    };
                    let outline = s.stroke.as_ref().map_or(0.0, |k| k.width_pt);
                    out.things.push(Thing { at: r, pointed: r, outline, exact: false, image: false, across: false, plain });
                }
                for t in shape(s, layout, &at.now) {
                    // a line is a shape without a height or a width
                    if t.outline <= 0.0 || jm::min(t.at.x1 - t.at.x0, t.at.y1 - t.at.y0) >= 0.05 {
                        out.things.push(t);
                        continue;
                    }
                    let half = t.outline / 2.0;
                    let look = t.plain.stroke.flatten();
                    let r = if t.at.x1 - t.at.x0 < 0.05 {
                        Rect { x0: t.at.x0 - half, x1: t.at.x1 + half, ..t.at }
                    } else {
                        Rect { y0: t.at.y0 - half, y1: t.at.y1 + half, ..t.at }
                    };
                    out.rules.extend(Rule::stroked(r, look));
                }
            }
            Item::Path { cmds, fill, stroke, .. } => {
                let (x0, y0, x1, y1) = path_bounds(list.cmds_of(*cmds));
                let dashed = |k: &Stroke| Some((colour(layout, k.color)?, k.dash.is_some()));
                let plain = Plain { fill: Some(fill.and_then(|c| colour(layout, c))), stroke: Some(stroke.as_ref().and_then(dashed)) };
                let outline = stroke.as_ref().map_or(0.0, |s| s.width_pt);
                let r = rect(x0, y0, x1 - x0, y1 - y0).turned(&at.now);
                out.things.push(Thing { at: r, pointed: r, outline, exact: false, image: false, across: false, plain });
            }
            Item::Glyphs { size_pt, y, glyphs, flags, run, .. } => {
                let as_path = flags.has(uo_render::types::RunFlags::AS_PATH);
                if !as_path && list.run(*run).is_none_or(|r| r.fx.is_none()) {
                    continue;
                }
                let xs = list.glyphs_of(*glyphs).map(|g| g.1);
                let (a, b) = xs.fold((f64::INFINITY, f64::NEG_INFINITY), |(a, b), x| (jm::min(a, x), jm::max(b, x)));
                if a <= b {
                    let em = size_pt * 20.0;
                    // (the picture of a shadow is higher than the text, by its size)
                    let more = if as_path { 0.0 } else { 1.2 * em };
                    let r = rect(a - em / 4.0, y - 1.2 * em, b - a + 1.75 * em, 1.7 * em).turned(&at.now).grown(more / 20.0);
                    if as_path {
                        out.outlined.push(r);
                    } else if let Some(l) = out.effects.last_mut().filter(|l| (l.y0 - r.y0).abs() < 1.0) {
                        (l.x0, l.x1) = (jm::min(l.x0, r.x0), jm::max(l.x1, r.x1));
                    } else {
                        out.effects.push(r);
                    }
                }
            }
            _ => {}
        }
    }
    // nobody sees what is off the page, and Word's PDF does not have it
    let (w, h) = (p.page.w / 20.0, p.page.h / 20.0);
    let seen = |r: &Rect| r.x1 >= 0.0 && r.y1 >= 0.0 && r.x0 <= w && r.y0 <= h;
    on_page(&mut out.rules, w, h);
    out.things.retain(|t| seen(&t.at));
    out.fills.retain(|f| seen(&f.0));
    out
}

/// Leaves the rules that are on the page, up to its edges.
fn on_page(rules: &mut Vec<Rule>, w: f64, h: f64) {
    rules.retain_mut(|r| {
        let (across, along) = if r.vertical { (w, h) } else { (h, w) };
        (r.a, r.b) = (jm::max(r.a, 0.0), jm::min(r.b, along));
        (0.0..=across).contains(&r.c) && r.a < r.b
    });
}

/// What a page of Word's PDF has besides the pictures and the shapes that have a partner.
struct Rest {
    rules: Vec<Rule>,
    squares: Vec<Piece>,
    fills: Vec<(Rect, Look)>,
    /// pictures, metafiles and outlined shapes
    boxes: Vec<(Rect, bool)>,
}

fn place(o: &office::Object) -> Rect {
    let [x0, y0, x1, y1] = o.frame.unwrap_or([o.x0, o.y0, o.x1, o.y1]);
    Rect { x0, y0, x1, y1 }
}

fn theirs(page: &office::Page) -> Theirs<'_> {
    let at: Vec<Rect> = page.objects.iter().map(place).collect();
    let mut theirs = Theirs { objects: &page.objects, used: vec![false; at.len()], at };
    // a path that paints nothing
    theirs.take(|o, _| o.paint.as_ref().is_some_and(|p| p.fill.is_none() && p.stroke.is_none()));
    theirs
}

/// Whether `k` is the first or the last pixel of a shading (1/600 in), which Word paints apart where the border over or
/// under it takes part of a pixel: as long as the shading, with nothing between the two, and of its colour or, with the
/// border on its other side, of the colour of the cell there. It is no rule.
fn sliver(theirs: &Theirs<'_>, k: usize) -> bool {
    let (r, o) = (&theirs.at[k], &theirs.objects[k]);
    let fill = |o: &office::Object| o.paint.as_ref().filter(|p| p.stroke.is_none()).and_then(|p| p.fill);
    let Some(colour) = fill(o).filter(|_| o.kind == "path" && r.y1 - r.y0 < 0.13) else { return false };
    let touches = |f: &Rect| (f.y0 - r.y1).abs() < 0.02 || (r.y0 - f.y1).abs() < 0.02;
    let along = |f: &Rect| touches(f) && (f.x0 - r.x0).abs() < 0.13 && (f.x1 - r.x1).abs() < 0.13;
    let of = || theirs.at.iter().zip(theirs.objects).filter(|(f, _)| along(f));
    let border = of().any(|(f, o)| f.y1 - f.y0 < THIN && f.y1 - f.y0 > 0.13 && fill(o).is_some());
    of().any(|(f, o)| f.y1 - f.y0 > THIN && fill(o).is_some_and(|c| c == colour || border))
}

/// `outlined`: our text that is drawn as outlines; the contour of a straight letter of Word's there (an l) is no rule.
fn rest(theirs: &Theirs<'_>, outlined: &[Rect]) -> Rest {
    let look = |o: &office::Object| {
        let p = o.paint.as_ref().filter(|p| p.opacity == 255)?;
        Some((p.stroke.or(p.fill)?, !p.dash.is_empty()))
    };
    // (a dashed path of Word's is a border, however thick)
    let dashed = |o: &office::Object| o.paint.as_ref().is_some_and(|p| p.fill.is_none() && !p.dash.is_empty());
    let stroked = |o: &office::Object| o.paint.as_ref().is_some_and(|p| p.fill.is_none() && p.stroke.is_some());
    let mut out = Rest { rules: Vec::new(), squares: Vec::new(), fills: Vec::new(), boxes: Vec::new() };
    for (k, o) in theirs.objects.iter().enumerate() {
        let r = theirs.at[k];
        let contour = o.kind == "path" && o.paint.as_ref().is_some_and(|p| p.stroke.is_some() && p.dash.is_empty());
        if sliver(theirs, k) || (contour && theirs.used[k] && outlined.iter().any(|a| a.holds(&r))) {
        } else if o.kind == "path" && r.small() && !stroked(o) && !theirs.used[k] {
            out.squares.push(Piece { at: r, look: look(o), own: true });
        } else if o.kind == "path"
            && let Some(rule) = match Rule::of(r, look(o)) {
                Some(_) if stroked(o) => stroke_of(r, look(o)),
                None if dashed(o) && !theirs.used[k] => stroke_of(r, look(o)),
                rule => rule,
            }
        {
            out.rules.push(rule);
        } else if theirs.used[k] {
        } else if o.kind == "path" && (r.small() || dashed(o)) {
            // (the bounds of a stroke have all of its width on every side, which is half of the smaller one of a short piece)
            let t = if stroked(o) { jm::min(r.x1 - r.x0, r.y1 - r.y0) / 2.0 } else { 0.0 };
            let level = r.x1 - r.x0 > r.y1 - r.y0;
            let (dx, dy) = if level { (t, t / 2.0) } else { (t / 2.0, t) };
            let at = Rect { x0: r.x0 + dx, y0: r.y0 + dy, x1: r.x1 - dx, y1: r.y1 - dy };
            out.squares.push(Piece { at, look: look(o), own: false });
        } else if o.kind == "path" && o.paint.as_ref().is_none_or(|p| p.stroke.is_none()) {
            out.fills.push((r, look(o)));
        } else {
            out.boxes.push((r, o.kind == "path"));
        }
    }
    out
}

/// The rules thicker than this are fills with a gap this wide between them.
fn gap(a: &[Rule], b: &[Rule]) -> f64 {
    0.3 + a.iter().chain(b).fold(0.2, |a, r| jm::max(a, jm::min(r.t, THIN)))
}

/// Compares what our pages paint with the objects of Word's PDF. Of a page that only one side has, everything counts.
pub fn compare(word: &[office::Page], layout: &Layout) -> Diff {
    let mut d = Diff::default();
    let empty = office::Page::default();
    for i in 0..word.len().max(layout.pages.len()) {
        let w = word.get(i).unwrap_or(&empty);
        let mut theirs = theirs(w);
        let boxed = |b: &Rect, width: f64| w.objects.iter().any(|o| o.kind == "path" && place(o).far(b) < THIN / 2.0 + width);
        let mut o = layout.pages.get(i).map(|p| ours(p, layout, boxed)).unwrap_or_default();
        if let Some(p) = layout.pages.get(i).filter(|_| i < word.len()) {
            let (pw, ph) = (p.page.w / 20.0, p.page.h / 20.0);
            if (pw - w.w).abs() > 0.5 || (ph - w.h).abs() > 0.5 {
                d.sizes += 1;
                d.note(i, || format!("is {pw:.2}×{ph:.2} (Word {:.2}×{:.2})", w.w, w.h));
            }
        }
        things(i, &o.things, &mut theirs, &mut d);
        // the words Word drew as outlines
        theirs.take(|_, r| o.outlined.iter().any(|a| a.holds(r)));
        theirs.take(|k, r| k.kind == "image" && o.clips.iter().any(|c| c.grown(1.0).holds(r) && r.grown(2.0).holds(c)));
        // Word makes a dashSmallGap border of small pictures in a row
        o.rules.retain(|b| {
            let tiles = if b.dashed() { theirs.take(|k, r| k.kind == "image" && b.at().grown(1.0).holds(r)) } else { Vec::new() };
            let covered = tiles.iter().fold(0.0, |a, &k| {
                let r = theirs.at[k];
                a + if b.vertical { r.y1 - r.y0 } else { r.x1 - r.x0 }
            });
            covered < 0.95 * (b.b - b.a)
        });
        let before = theirs.used.iter().filter(|u| **u).count();
        theirs.take(|_, r| o.effects.iter().any(|e| e.grown(12.0).holds(r)));
        d.unseen |= theirs.used.iter().filter(|u| **u).count() > before;
        let has_looks = w.objects.iter().any(|o| o.paint.is_some());
        let Rest { mut rules, squares, fills, boxes } = rest(&theirs, &o.outlined);
        on_page(&mut rules, w.w, w.h);
        let gap = gap(&rules, &o.rules);
        compare_fills(i, whole(fills, has_looks, gap), whole(o.fills, has_looks, gap), &mut d);
        let (rules, ours) = (with_squares(rules, squares, has_looks), with_squares(o.rules, o.squares, has_looks));
        compare_rules(i, join(rules, has_looks), join(ours, has_looks), &mut d);
        for (r, _) in boxes {
            let near = o.things.iter().map(|t| t.at.far(&r)).reduce(jm::min);
            d.lost += lone(near);
            d.note(i, || format!("Word's object {r}"));
        }
    }
    d
}

/// The rules and the fills of the pages, by colour (none: not in the record): how many.
type Tally = std::collections::BTreeMap<(bool, Look), usize>;

fn tally(into: &mut Tally, rules: Vec<Rule>, squares: Vec<Piece>, fills: Vec<(Rect, Look)>, has_looks: bool) {
    let gap = gap(&rules, &[]);
    let looks = join(with_squares(rules, squares, has_looks), has_looks).into_iter().map(|r| (true, r.paint));
    for (rule, look) in looks.chain(whole(fills, has_looks, gap).into_iter().map(|f| (false, f.1))) {
        *into.entry((rule, look.filter(|_| has_looks))).or_default() += 1;
    }
}

/// The pictures and the shapes of one size: how many each layout has.
struct Class {
    size: Rect,
    outline: f64,
    exact: bool,
    of: Vec<usize>,
}

/// Compares what does not hang on the font, of which the lines and the places are: the sizes of the pages, each run of
/// equal ones once; the pictures and the shapes by their size; the fills and the rules by their number and their colour.
/// `ours`: the layouts with the missing fonts as three different ones. What they have at one size (a number of) must be
/// Word's; what is not the same in all of them must be between them.
pub fn compare_free(word: &[office::Page], ours_: &[&Layout]) -> Diff {
    let mut d = Diff::default();
    let runs = |sizes: &mut dyn Iterator<Item = (f64, f64)>| {
        let mut out: Vec<(f64, f64)> = Vec::new();
        for s in sizes {
            if out.last().is_none_or(|l| (l.0 - s.0).abs() > 0.5 || (l.1 - s.1).abs() > 0.5) {
                out.push(s);
            }
        }
        out
    };
    let w_sizes = runs(&mut word.iter().map(|p| (p.w, p.h)));
    let o_sizes = runs(&mut ours_[0].pages.iter().map(|p| (p.page.w / 20.0, p.page.h / 20.0)));
    let same = |(a, b): (&(f64, f64), &(f64, f64))| (a.0 - b.0).abs() <= 0.5 && (a.1 - b.1).abs() <= 0.5;
    d.sizes = w_sizes.len().max(o_sizes.len()) - w_sizes.iter().zip(&o_sizes).filter(|p| same(*p)).count();
    if d.sizes > 0 {
        d.note(0, || format!("the page sizes: {o_sizes:?} (Word {w_sizes:?})"));
    }
    let has_looks = word.iter().flat_map(|p| &p.objects).any(|o| o.paint.is_some());
    let mut counts = vec![Tally::new(); ours_.len()];
    let mut classes: Vec<Class> = Vec::new();
    // a text drawn as outlines or with effects has paths and pictures of Word's, one or several each
    let mut more = false;
    for (n, layout) in ours_.iter().enumerate() {
        for p in &layout.pages {
            let o = ours(p, layout, |b, width| {
                word.iter().flat_map(|p| &p.objects).any(|o| o.kind == "path" && place(o).sized().far(&b.sized()) < THIN / 2.0 + width)
            });
            more |= !o.outlined.is_empty() || !o.effects.is_empty();
            for t in &o.things {
                let size = t.at.sized();
                let known = classes.iter().position(|c| c.exact == t.exact && c.size.far(&size) <= 0.05);
                let at = known.unwrap_or_else(|| {
                    classes.push(Class { size, outline: t.outline, exact: t.exact, of: vec![0; ours_.len()] });
                    classes.len() - 1
                });
                classes[at].of[n] += 1;
            }
            tally(&mut counts[n], o.rules, o.squares, o.fills, has_looks);
        }
    }
    // the sizes of the shapes that are as large as their text: Word's is between them
    let varying = classes.iter().filter(|c| c.exact && c.of.contains(&0));
    let between = varying.fold(None, |b: Option<(Rect, Rect)>, c| {
        let s = c.size;
        let (a, b) = b.unwrap_or((s, s));
        let to = |a: &Rect, f: fn(f64, f64) -> f64| Rect { x0: 0.0, y0: 0.0, x1: f(a.x1, s.x1), y1: f(a.y1, s.y1) };
        Some((to(&a, jm::min), to(&b, jm::max)))
    });
    let of_text = |r: &Rect| between.is_some_and(|(a, b)| r.sized().between(&a, &b) <= EDGE);
    let mut left: Vec<(usize, Rect, bool)> = Vec::new();
    let mut theirs_ = Tally::new();
    for (i, p) in word.iter().enumerate() {
        let mut r = rest(&theirs(p), &[]);
        on_page(&mut r.rules, p.w, p.h);
        left.extend(r.boxes.into_iter().map(|(r, path)| (i, r, path)));
        // a plain shape is a fill of Word's: one of ours has its size
        let (shapes, fills): (Vec<_>, Vec<_>) = r.fills.into_iter().partition(|(r, _)| classes.iter().any(|c| c.is(r)) || of_text(r));
        left.extend(shapes.into_iter().map(|(r, _)| (i, r, true)));
        tally(&mut theirs_, r.rules, r.squares, fills, has_looks);
    }
    let keys: std::collections::BTreeSet<(bool, Look)> = counts.iter().chain([&theirs_]).flat_map(|t| t.keys().copied()).collect();
    for key in keys {
        let of: Vec<usize> = counts.iter().map(|t| t.get(&key).copied().unwrap_or(0)).collect();
        let n = theirs_.get(&key).copied().unwrap_or(0);
        let off = super::outside(n, &of);
        if off > 0 {
            *(if key.0 { &mut d.rules } else { &mut d.fills }) += off as f64;
            d.note(0, || format!("{} {:02X?}: {of:?} (Word {n})", if key.0 { "rules" } else { "fills" }, key.1));
        }
    }
    // those of one size in every layout first; then the others may have any size
    let mut any = 0;
    classes.sort_by_key(|c| c.of.contains(&0));
    for c in &classes {
        let mut n = 0;
        while let Some(k) = left.iter().position(|(_, r, _)| c.is(r)) {
            let (page, at, _) = left.remove(k);
            n += 1;
            // the fill and the outline are often two paths, and a shape that is not a rectangle several
            let around = at.grown(c.reach());
            left.retain(|(p, r, path)| *p != page || !*path || !(r.far(&at) <= c.reach() || (!c.exact && around.holds(r))));
        }
        if c.of.contains(&0) {
            any += c.of.iter().max().copied().unwrap_or(0).saturating_sub(n);
            continue;
        }
        let low = c.of.iter().min().copied().unwrap_or(0).saturating_sub(n);
        let near = left.iter().map(|(_, r, _)| r.sized().far(&c.size)).reduce(jm::min);
        d.boxes += low as f64 * lone(near);
        d.lost += (super::outside(n, &c.of) - low) as f64;
        if super::outside(n, &c.of) > 0 {
            d.note(0, || format!("our boxes {}: {:?} (Word {n})", c.size, c.of));
        }
    }
    if !more && left.len() > any {
        for (page, r, _) in left.drain(any..) {
            d.lost += lone(classes.iter().map(|c| r.sized().far(&c.size)).reduce(jm::min));
            d.note(page, || format!("Word's object {r}, by its size"));
        }
    }
    d
}

impl Class {
    /// How far the paths of one of Word's go around it.
    fn reach(&self) -> f64 {
        EDGE + self.outline + if self.exact { 0.0 } else { 1.0 + 1.5 * self.outline }
    }

    fn is(&self, r: &Rect) -> bool {
        if self.exact { same_box(&r.sized(), &self.size, self.outline) } else { r.sized().far(&self.size) <= 2.0 * self.reach() }
    }
}

/// Pairs our pictures and shapes with Word's objects.
fn things(page: usize, things: &[Thing], theirs: &mut Theirs<'_>, d: &mut Diff) {
    for t in things {
        // (a sharp corner of the outline goes further than half of its width)
        let more = EDGE + 1.0 + 1.5 * t.outline;
        let around = t.at.with(t.pointed).grown(more);
        let found = if t.across {
            theirs.one(|o, r| o.kind == "path" && r.far(&t.at) <= more).into_iter().collect()
        } else {
            theirs.take(|_, r| if t.exact { same_box(r, &t.at, t.outline) } else { around.holds(r) })
        };
        let all = found.iter().map(|&k| theirs.at[k]).reduce(Rect::with);
        if all.is_none_or(|r| !t.exact && !t.image && r.between(&t.at, &t.pointed) > more) {
            d.boxes += lone(theirs.at.iter().map(|r| r.far(&t.at)).reduce(jm::min));
            d.note(page, || format!("our box {}", t.at));
            continue;
        }
        // the fill and the stroke are often two paths
        // (and an arrow head another, smaller)
        let of_it = found.iter().filter(|&&k| theirs.at[k].between(&t.at, &t.pointed) <= more);
        let of_place: Vec<(f64, &Paint)> =
            of_it.filter_map(|&k| Some((theirs.at[k].far(&t.at), theirs.objects[k].paint.as_ref()?))).collect();
        let paints: Vec<&Paint> = of_place.iter().map(|p| p.1).collect();
        if paints.is_empty() || paints.iter().any(|p| p.opacity != 255) {
            continue;
        }
        // (Word fills the outline of a line with an arrow head)
        if let (Some(None), Some(Some(stroke)), Some(p)) = (t.plain.fill, t.plain.stroke, paints.last())
            && paints.iter().all(|p| p.stroke.is_none())
        {
            d.colours(page, "a line", p.fill, Some(stroke.0));
            continue;
        }
        if let Some(fill) = t.plain.fill {
            // of several fills around, the nearest one (a shadow is another), and of those in one place the last
            let filled = of_place.iter().rev().filter(|(_, p)| p.fill.is_some());
            let word = filled.min_by(|a, b| a.0.total_cmp(&b.0)).and_then(|(_, p)| p.fill);
            d.colours(page, "a fill", word, fill);
        }
        if let Some(stroke) = t.plain.stroke {
            let word = paints.iter().rev().find(|p| p.stroke.is_some());
            d.colours(page, "an outline", word.and_then(|p| p.stroke), stroke.map(|s| s.0));
            if let (Some(w), Some(o)) = (word, stroke)
                && w.dash.is_empty() == o.1
            {
                d.paint += 1.0;
                d.note(page, || format!("an outline dashed: {} (Word {})", o.1, !w.dash.is_empty()));
            }
        }
    }
}

/// Fills of one colour that touch along a whole side (up to `gap`, a border between them) are one: each side cuts the
/// shading of a paragraph at its own lines.
fn whole(rs: Vec<(Rect, Look)>, by_look: bool, gap: f64) -> Vec<(Rect, Look)> {
    let near = |a: f64, b: f64| (a - b).abs() <= 0.3;
    // painted on another of its colour: nothing is seen (Word paints the shading of a cell again behind its paragraphs)
    let mut seen: Vec<(Rect, Look)> = Vec::new();
    for (r, look) in rs {
        if !seen.iter().any(|(s, l)| (!by_look || *l == look) && s.grown(0.1).holds(&r)) {
            seen.push((r, look));
        }
    }
    let mut rs = seen;
    let meets = |a0: f64, a1: f64, b0: f64, b1: f64| a0 <= b1 + gap && b0 <= a1 + gap;
    let mut k = 0;
    while k < rs.len() {
        let (a, look) = rs[k];
        let other = (0..rs.len()).find(|&j| {
            let b = rs[j].0;
            j != k
                && (!by_look || rs[j].1 == look)
                && ((near(a.y0, b.y0) && near(a.y1, b.y1) && meets(a.x0, a.x1, b.x0, b.x1))
                    || (near(a.x0, b.x0) && near(a.x1, b.x1) && meets(a.y0, a.y1, b.y0, b.y1)))
        });
        if let Some(j) = other {
            let b = rs[j].0;
            rs[k].0 = a.with(b);
            rs.remove(j);
            k = 0;
        } else {
            k += 1;
        }
    }
    rs
}

/// The fills behind the text: each edge ±[`EDGE`], and the colour.
fn compare_fills(page: usize, w: Vec<(Rect, Look)>, mut o: Vec<(Rect, Look)>, d: &mut Diff) {
    let mut left = Vec::new();
    for (r, look) in w {
        // of several in one place, the one of the colour
        let near = (0..o.len()).filter(|&k| o[k].0.far(&r) <= EDGE);
        if let Some(k) = near.min_by_key(|&k| look.zip(o[k].1).map(|(a, b)| apart(a.0, b.0))) {
            let (_, ours) = o.remove(k);
            if let (Some(a), Some(b)) = (look, ours) {
                d.colours(page, "a fill", Some(a.0), Some(b.0));
            }
        } else {
            left.push(r);
        }
    }
    for r in &left {
        d.fills += lone(o.iter().map(|q| q.0.far(r)).reduce(jm::min));
        d.note(page, || format!("Word's fill {r}"));
    }
    for (r, _) in &o {
        d.fills += lone(left.iter().map(|q| q.far(r)).reduce(jm::min));
        d.note(page, || format!("our fill {r}"));
    }
}

/// The pieces of a wavy underline are one, with the bounds of all: they overlap, and a piece is up to 0.25 pt higher than
/// the next (the crests are not in the same places of each).
fn waves(rs: Vec<Rule>, by_look: bool) -> Vec<Rule> {
    let (mut pieces, mut out): (Vec<Rule>, Vec<Rule>) = rs.into_iter().partition(|r| r.wave);
    pieces.sort_by(|p, q| (p.a - p.t).total_cmp(&(q.a - q.t)));
    let others = out.len();
    for r in pieces {
        let next = |l: &&mut Rule| {
            l.vertical == r.vertical
                && (!by_look || l.paint == r.paint)
                && jm::max((l.c - r.c).abs(), (l.t - r.t).abs()) <= 0.25
                && r.a - r.t <= l.b + l.t
        };
        let off = |l: &&mut Rule| (l.c - r.c).abs();
        let Some(l) = out[others..].iter_mut().filter(next).min_by(|p, q| off(p).total_cmp(&off(q))) else {
            out.push(r);
            continue;
        };
        // (of the bounds, `stroke_of` made half of the height the thickness, and took it from both ends)
        let (low, high) = (jm::min(l.c - l.t, r.c - r.t), jm::max(l.c + l.t, r.c + r.t));
        let (a, b) = (l.a - l.t, jm::max(l.b + l.t, r.b + r.t));
        l.t = (high - low) / 2.0;
        (l.c, l.a, l.b) = ((low + high) / 2.0, a + l.t, b - l.t);
    }
    out
}

/// The rules with the squares that are in line with them, as thick as they are and touch their ends: Word draws the corners
/// of a border apart from its sides, some twice, one inside of the other.
fn with_squares(mut rs: Vec<Rule>, mut squares: Vec<Piece>, by_look: bool) -> Vec<Rule> {
    // (each turn takes a square or is the last)
    loop {
        let before = squares.len();
        squares.retain(|Piece { at: q, look, .. }| {
            let mut free = true;
            for r in rs.iter_mut().filter(|r| !by_look || r.paint == *look) {
                let (c, t, a, b) = if r.vertical {
                    ((q.x0 + q.x1) / 2.0, q.x1 - q.x0, q.y0, q.y1)
                } else {
                    ((q.y0 + q.y1) / 2.0, q.y1 - q.y0, q.x0, q.x1)
                };
                if (c - r.c).abs() <= 0.11 && (t - r.t).abs() <= 0.06 && a <= r.b + 0.05 && b >= r.a - 0.05 {
                    (r.a, r.b, free) = (jm::min(r.a, a), jm::max(r.b, b), false);
                }
            }
            free
        });
        if squares.len() == before {
            break;
        }
    }
    // a short piece in line with nothing is a rule of its own
    let mut dots: Vec<Rule> = Vec::new();
    let mut cut: Vec<Piece> = Vec::new();
    for q in squares.into_iter().filter(|q| q.own) {
        match Rule::of(q.at, q.look) {
            Some(dot) => dots.push(dot),
            None => cut.push(q),
        }
    }
    // the last dot of an underline, cut where its text ends, may be too short to be a rule in one of the layouts and not in
    // the other: it ends the dot before it, by the gap that `join` lets between two pieces
    for Piece { at: q, look, .. } in cut {
        let (c, t) = ((q.y0 + q.y1) / 2.0, q.y1 - q.y0);
        let before = |l: &&mut Rule| {
            let row = !l.vertical && (l.c - c).abs() <= 0.11 && (l.t - t).abs() <= 0.06 && (!by_look || l.paint == look);
            row && q.x0 > l.b && q.x0 <= l.b + 0.5 + 2.0 * t && q.x1 - q.x0 <= l.b - l.a
        };
        if let Some(l) = dots.iter_mut().find(before) {
            l.b = q.x1;
        }
    }
    rs.extend(dots);
    into_corners(&mut rs, by_look);
    rs
}

/// A rule that ends at or in one that crosses it goes to the far side of it: what is painted is the same whichever of the
/// two has the corner.
fn into_corners(rs: &mut [Rule], by_look: bool) {
    let long = |r: &Rule| r.b - r.a > THIN;
    let all: Vec<Rule> = rs.iter().filter(|r| long(r)).cloned().collect();
    for r in rs.iter_mut().filter(|r| long(r)) {
        let (mut a, mut b) = (r.a, r.b);
        for p in all.iter().filter(|p| p.vertical != r.vertical && !p.wave && (!by_look || p.paint == r.paint)) {
            let (near, far) = (p.c - p.t / 2.0, p.c + p.t / 2.0);
            if r.c + r.t / 2.0 < p.a - 0.05 || r.c - r.t / 2.0 > p.b + 0.05 {
                continue;
            }
            if r.a >= near && r.a <= far + 0.13 {
                a = jm::min(a, near);
            }
            if r.b <= far && r.b >= near - 0.13 {
                b = jm::max(b, far);
            }
        }
        (r.a, r.b) = (a, b);
    }
}

/// (Word's places are whole 1/600 in: the pieces of one border may be one, 0.12 pt, apart.)
/// Collinear pieces of the same thickness (and colour) that touch are one rule: Word cuts a border at every corner of a cell.
fn join(rs: Vec<Rule>, by_look: bool) -> Vec<Rule> {
    let mut rs = waves(rs, by_look);
    let cross = |vertical: bool| rs.iter().filter(|r| r.vertical != vertical).fold(0.0, |a, r| jm::max(a, r.t));
    let (cross_v, cross_h) = (cross(true), cross(false));
    let look = |r: &Rule| if by_look { r.paint } else { None };
    // from one end to the other, so that a piece only meets those before it: two tables under each other may have their
    // borders 0.05 pt apart
    rs.sort_by(|p, q| p.a.total_cmp(&q.a));
    let mut out: Vec<Rule> = Vec::new();
    for r in rs {
        let next = |l: &&mut Rule| {
            l.vertical == r.vertical
                && (l.c - r.c).abs() <= 0.13
                && (l.t - r.t).abs() <= 0.06
                && look(l) == look(&r)
                && r.a <= l.b + 0.5 + 2.0 * jm::max(r.t, if r.vertical { cross_v } else { cross_h })
        };
        let off = |l: &&mut Rule| (l.c - r.c).abs();
        match out.iter_mut().filter(next).min_by(|p, q| off(p).total_cmp(&off(q))) {
            Some(l) => l.b = jm::max(l.b, r.b),
            None => out.push(r),
        }
    }
    // a square where borders meet is part of the one that crosses it, and a dot or a dash (short for its height) of
    // the pattern of its underline; the underline of one narrow character is a rule
    let all = out.clone();
    out.retain(|r| {
        let part = |l: &Rule| {
            let (row, meets) = ((l.c - r.c).abs() <= 0.11 && (l.a, l.b) != (r.a, r.b), l.at().grown(EDGE).meets(&r.at()));
            if l.vertical == r.vertical { row && r.a <= l.b + THIN && l.a <= r.b + THIN } else { meets && l.b - l.a > THIN }
        };
        r.b - r.a > THIN || (!r.vertical && r.b - r.a > 3.0 * r.t && !all.iter().any(part))
    });
    out
}

/// The rules without a partner: same direction, centre ±0.3, thickness ±0.15, ends ±0.6 pt plus the thickest rule that
/// crosses them (Word extends a border into the corners). Of a pair, the colour and whether it is dashed.
fn compare_rules(page: usize, w: Vec<Rule>, o: Vec<Rule>, d: &mut Diff) {
    let corner = |rs: &[Rule], vertical: bool| rs.iter().filter(|r| r.vertical != vertical).fold(0.0, |a, r| jm::max(a, r.t));
    let same = |p: &Rule, q: &Rule| {
        let ends = EDGE + jm::max(corner(&w, p.vertical), corner(&o, p.vertical));
        p.vertical == q.vertical
            && (p.c - q.c).abs() <= 0.3
            && (p.t - q.t).abs() <= 0.15
            && (p.a - q.a).abs() <= ends
            && (p.b - q.b).abs() <= ends
    };
    let off = |p: &Rule, q: &Rule| p.paint.zip(q.paint).map_or((0, false), |(a, b)| (apart(a.0, b.0), a.1 != b.1));
    let nearest = |r: &Rule, rs: &[Rule]| rs.iter().filter(|q| q.vertical == r.vertical).map(|q| q.far(r)).reduce(jm::min);
    for r in &w {
        // of several in one place, the one of the colour
        let Some(q) = o.iter().filter(|q| same(r, q)).min_by_key(|q| off(r, q)) else {
            d.rules += lone(nearest(r, &o));
            d.note(page, || format!("Word's {r}"));
            continue;
        };
        if let (Some(a), Some(b)) = (r.paint, q.paint) {
            d.colours(page, "a rule", Some(a.0), Some(b.0));
            if a.1 != b.1 {
                d.paint += 1.0;
                d.note(page, || format!("{r} dashed: {} (Word {})", b.1, a.1));
            }
        }
    }
    for r in o.iter().filter(|r| !w.iter().any(|q| same(r, q))) {
        d.rules += lone(nearest(r, &w));
        d.note(page, || format!("our {r}"));
    }
}

/// Prints the objects of Word's PDF and our items that are not text, and the rules of both as they are compared.
pub fn dump(word: &[office::Page], layout: &Layout) {
    for (i, p) in word.iter().enumerate() {
        for o in &p.objects {
            println!("W p{} {} {:.2},{:.2}–{:.2},{:.2} {:?}", i + 1, o.kind, o.x0, o.y0, o.x1, o.y1, o.paint);
        }
    }
    for (i, p) in layout.pages.iter().enumerate() {
        for item in p.page.list.items.iter().filter(|x| !matches!(x, Item::Glyphs { .. })) {
            println!("O p{} {item:?}", i + 1);
        }
        let o = ours(p, layout, |_, _| false);
        let mut both = vec![("O", with_squares(o.rules, o.squares, true))];
        both.extend(word.get(i).map(|w| rest(&theirs(w), &[])).map(|r| ("W", with_squares(r.rules, r.squares, true))));
        for (side, rules) in both {
            join(rules, true).iter().for_each(|r| println!("{side} p{} {r} {:02X?}", i + 1, r.paint));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_underline_of_one_character_is_a_rule_and_a_corner_is_not() {
        let post = Rule { vertical: true, a: 90.0, b: 110.0, c: 52.0, t: 0.5, paint: None, wave: false };
        let left = |rules: &[Rule]| join(rules.to_vec(), true).len();
        assert_eq!(left(&[flat(50.0, 54.0)]), 1);
        assert_eq!(left(&[flat(50.0, 54.0), post]), 1);
        assert_eq!(left(&[flat(50.0, 54.0), flat(58.0, 62.0)]), 0);
    }

    fn flat(a: f64, b: f64) -> Rule {
        Rule { vertical: false, c: 100.0, t: 0.5, a, b, paint: None, wave: false }
    }

    #[test]
    fn the_corners_of_a_border_belong_to_its_sides() {
        // the corner of a 6 pt border and the piece next to it, two squares, then the side (bdrw/bdrw-t-thick)
        let side = Rule { t: 6.0, c: 316.5, ..flat(94.2, 282.3) };
        let square = |x0: f64| Piece { at: Rect { x0, y0: 313.5, x1: x0 + 6.0, y1: 319.5 }, look: None, own: true };
        let whole = with_squares(vec![side.clone()], vec![square(82.2), square(82.2), square(88.2)], true);
        assert_eq!((whole[0].a, whole[0].b), (82.2, 282.3));
        // one of another thickness, or apart, is not
        let apart = with_squares(vec![Rule { t: 3.0, ..side }], vec![square(88.2), square(300.0)], true);
        assert_eq!((apart[0].a, apart[0].b), (94.2, 282.3));
    }

    #[test]
    fn a_rule_ends_with_the_page() {
        let mut rules = vec![flat(500.0, 700.0), flat(600.0, 700.0), flat(-9.0, 50.0), Rule { c: 900.0, ..flat(0.0, 50.0) }];
        on_page(&mut rules, 595.0, 842.0);
        assert_eq!(rules.iter().map(|r| (r.a, r.b)).collect::<Vec<_>>(), [(500.0, 595.0), (0.0, 50.0)]);
    }

    #[test]
    fn the_borders_of_two_tables_stay_apart() {
        let side = |c, a, b| Rule { vertical: true, c, ..flat(a, b) };
        let rules = vec![side(529.6, 219.0, 251.0), side(529.65, 91.5, 107.0), side(529.65, 107.0, 123.5)];
        assert_eq!(join(rules, true).iter().map(|r| (r.a, r.b)).collect::<Vec<_>>(), [(91.5, 123.5), (219.0, 251.0)]);
    }

    #[test]
    fn the_cut_dot_at_the_end_of_an_underline_is_part_of_it() {
        let dot = |x0: f64, x1: f64| Piece { at: Rect { x0, y0: 216.02, x1, y1: 216.86 }, look: None, own: true };
        let ends = |last: Piece| {
            let whole =
                join(with_squares(Vec::new(), vec![dot(217.61, 219.05), dot(220.49, 221.93), dot(223.37, 224.81), last], true), true);
            assert_eq!((whole.len(), whole[0].a), (1, 217.61));
            whole[0].b
        };
        // a little less and a little more than one and a half times its height
        assert_eq!((ends(dot(226.25, 227.45)), ends(dot(226.25, 227.52))), (227.45, 227.52));
        // too far
        assert_eq!(ends(dot(229.13, 230.33)), 224.81);
    }

    #[test]
    fn the_pieces_of_a_wave_are_one() {
        let piece = |c, a, b| Rule { c, wave: true, ..flat(a, b) };
        // a line in two pieces, another half a point below, and one further on
        let rules = vec![piece(100.0, 10.0, 85.0), piece(100.5, 10.0, 85.0), piece(100.1, 85.4, 120.0), piece(100.0, 130.0, 150.0)];
        let whole = waves(rules, true);
        assert_eq!(whole.iter().map(|r| jm::round(r.b)).collect::<Vec<_>>(), [120.0, 85.0, 150.0]);
        assert!((whole[0].c - 100.05).abs() < 1e-9 && (whole[0].t - 0.55).abs() < 1e-9);
    }

    #[test]
    fn a_metafile_is_as_large_as_its_picture() {
        let page = office::parse("look\npage 9 9\no form 2 2 3 3 1:1:5:4").unwrap().remove(0);
        let t = theirs(&page);
        assert!(same_box(&t.at[0], &Rect { x0: 1.0, y0: 1.0, x1: 5.0, y1: 4.0 }, 0.0));
        assert!(!same_box(&t.at[0], &Rect { x0: 1.0, y0: 1.0, x1: 6.0, y1: 4.0 }, 0.0));
        assert_eq!(rest(&t, &[]).boxes.len(), 1);
        // a straight letter drawn as an outline is no rule, but only where our text is outlined too
        let paint = |dash: Vec<f64>| Some(office::Paint { fill: None, stroke: Some([0, 0, 0]), dash, opacity: 255 });
        let bar = |dash| office::Object { kind: "path".into(), x0: 10.0, y0: 10.0, x1: 10.6, y1: 18.0, paint: paint(dash), frame: None };
        let text = [Rect { x0: 5.0, y0: 5.0, x1: 60.0, y1: 20.0 }];
        let rules = |dash: Vec<f64>, outlined: &[Rect]| {
            let page = office::Page { objects: vec![bar(dash)], ..office::Page::default() };
            let mut t = theirs(&page);
            t.take(|_, r| outlined.iter().any(|a| a.holds(r)));
            rest(&t, outlined).rules.len()
        };
        assert_eq!((rules(vec![], &text), rules(vec![], &[]), rules(vec![1.0, 1.0], &text)), (0, 1, 1));
    }

    #[test]
    fn a_count_is_between_those_of_the_layouts() {
        let outside = |n| crate::word::outside(n, &[3, 2, 5]);
        assert_eq!([1, 2, 4, 5, 7].map(outside), [1, 0, 0, 0, 2]);
    }
}
