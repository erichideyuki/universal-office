//! Two readings of the same pages against each other: PowerPoint's (`p`, `a`) and ours (`o`, `b`).

use std::collections::BTreeMap;

use uo_jsnum::math::{abs, log2, max, min};

use super::drawing::{Kind, Line, Object, Page, SHAPES};
use super::shape::{FULL, Shape};
use crate::Outcome;

/// The baseline of a line is PowerPoint's within this (pt).
const DY: f64 = 0.3;
/// The start of a line is PowerPoint's within this (pt).
const DX: f64 = 0.6;
/// The length of a line is PowerPoint's within this (pt).
const DW: f64 = 1.5;
/// The edges of an element of a line are PowerPoint's within this (pt).
const DE: f64 = 0.75;
/// The length of the second row of the matrix PowerPoint slants a font with (1/3 along for 1 up).
const SKEWED: f64 = 1.0541;
/// The size of a font is PowerPoint's within this (pt).
const DS: f64 = 0.15;
/// The edges of a box are PowerPoint's within this (pt).
const EDGE: f64 = 0.3;
/// The thickness of a line is PowerPoint's within this (pt).
const PEN: f64 = 0.06;
/// The edges of a link are PowerPoint's within this (pt).
const LINK: f64 = 1.0;
/// The numbers of a shape are PowerPoint's within this (%).
const FORM: f64 = 2.0;
/// The shape of a box thinner than this on a side (pt) is not compared: a tenth of a point changes it.
const NARROW: f64 = 4.0;
/// The mean colour of a quarter of a picture is PowerPoint's within this (of 255).
const TONE: f64 = 6.0;
/// A filled path at most this thick (pt) is a line (an underline is a rectangle on one side and a stroke on the other).
const THIN: f64 = 3.0;
/// A stroke that goes up or down by less than this (pt) is level: PowerPoint's points are on a grid as coarse.
const LEVEL: f64 = 0.14;
/// A fill smaller than this (pt) on both sides is a speck.
const SPECK: f64 = 1.5;
/// A distance counts whole up to this; more than this counts by its logarithm, so that one term does not hide the others.
pub const CAP: f64 = 20.0;
/// Two lines with more than this part of their characters to change are not versions of each other.
const UNLIKE: f64 = 0.6;

/// The letters of a line reach this far above the baseline, at least and at most (em): an `x`, an accent on a capital.
const INK_HIGH: (f64, f64) = (0.4, 0.95);
/// And this far below it: a line without tails, a `g`.
const INK_LOW: (f64, f64) = (-0.05, 0.25);
/// The middle of a letter, a dot or an accent is this far above and below it (em); the next label, turned too, is not nearer.
const INK_MID: (f64, f64) = (0.75, 0.15);
/// The ink of its letters starts and ends inside the line, by less than this (a round letter has no corners), or this far outside (em).
const INK_SIDE: (f64, f64) = (0.3, 0.1);

/// How bad a distance is.
fn grade(d: f64) -> f64 {
    if d <= CAP { d } else { CAP + 5.0 * log2(d / CAP) }
}

/// A distance: how many times, and how much in all.
#[derive(Default)]
struct Off {
    n: f64,
    by: f64,
}

/// What differs so far.
#[derive(Default)]
pub struct Tally {
    pub page: usize,
    /// part of the record was not compared
    pub in_part: bool,
    size: f64,
    dx: f64,
    dy: f64,
    off: BTreeMap<&'static str, Off>,
    first: String,
    /// every difference, when the document is dumped
    pub log: Option<String>,
}

/// The keys in the order they are written, and whether their sum is one of them.
const KEYS: [(&str, bool); 23] = [
    ("pages", false),
    ("back", true),
    ("lines", false),
    ("extra", false),
    ("edits", false),
    ("chars", false),
    ("moved", true),
    ("pieces", true),
    ("width", true),
    ("sizes", true),
    ("style", false),
    ("colours", true),
    ("emoji", false),
    ("boxes", false),
    ("boxes-extra", false),
    ("boxes-moved", true),
    ("boxes-far", false),
    ("paint", true),
    ("stroke", true),
    ("shapes", true),
    ("pictures", true),
    ("links", false),
    ("links-moved", true),
];

impl Tally {
    /// `n` more of `key`, `by` in all.
    fn miss(&mut self, key: &'static str, n: f64, by: f64, text: impl FnOnce() -> String) {
        debug_assert!(KEYS.iter().any(|k| k.0 == key));
        let o = self.off.entry(key).or_default();
        (o.n, o.by) = (o.n + n, o.by + by);
        if self.first.is_empty() || self.log.is_some() {
            let (page, text) = (self.page, text());
            if let Some(log) = &mut self.log {
                log.push_str(&format!("page {page} {key} {n} ({by:.1}): {text}\n"));
            }
            if self.first.is_empty() {
                self.first = format!("page {page}: {text}");
            }
        }
    }

    pub fn outcome(self) -> Outcome {
        let mut out = Outcome { note: self.first, in_part: self.in_part, ..Outcome::default() };
        out.add("size", if self.size > 0.1 { self.size } else { 0.0 });
        for (key, sum) in KEYS {
            let Some(o) = self.off.get(key) else { continue };
            out.add(key, o.n);
            if sum {
                out.add(format!("{key}-by"), o.by);
            }
        }
        out.add("dx", if self.dx > DX { self.dx } else { 0.0 });
        out.add("dy", if self.dy > DY { self.dy } else { 0.0 });
        out
    }

    pub fn pages(&mut self, p: usize, o: usize) {
        if p != o {
            self.miss("pages", p.abs_diff(o) as f64, 0.0, || format!("{o} pages for {p}"));
        }
    }

    /// Everything of a page but its links.
    pub fn whole(&mut self, p: &Page, o: &Page) {
        self.size = max(self.size, max(abs(p.w - o.w), abs(p.h - o.h)));
        if !same_paint(&p.back, &o.back) {
            self.miss("back", 1.0, gap(&p.back, &o.back), || format!("background {} for {}", o.back, p.back));
        }
        // the letters PowerPoint draws as shapes are compared as text where ours are text, and as shapes elsewhere
        let (mut p, mut o) = (p.clone(), o.clone());
        regroup(&mut p, &mut o);
        self.outlined(&mut p, &mut o);
        // the ink of a letter that PowerPoint outlines and whose pen is off the page: ours is a letter there, in no line either
        let edge = |b: &[f64; 4]| b[0] < 0.02 || b[1] < 0.02 || b[2] > p.w - 0.02 || b[3] > p.h - 0.02;
        let within =
            |b: &[f64; 4], r: &[f64; 4]| b[0] >= r[0] - SPECK && b[1] >= r[1] - SPECK && b[2] <= r[2] + SPECK && b[3] <= r[3] + SPECK;
        let count = p.objects.len();
        p.objects.retain(|f| f.kind == Kind::Image || !edge(&f.b) || !o.off.iter().any(|r| within(&f.b, r)));
        self.in_part |= p.objects.len() < count;
        let o = &o;
        let (of_p, _) = twins(&p, o);
        let words: Vec<Vec<char>> = o.lines.iter().map(|b| b.text.chars().collect()).collect();
        for (l, twin) in std::mem::take(&mut p.lines).into_iter().zip(of_p) {
            if l.shapes.is_empty() || twin.is_some() || is_text(&l.text, &words) { p.lines.push(l) } else { p.objects.extend(l.shapes) }
        }
        self.text(&p, o);
        self.emoji(&p, o);
        self.boxes(&p, o);
    }

    /// The labels of a chart that are turned, but not upright, are outlines in PowerPoint's PDF, without the words: nothing there says
    /// that they are text. A line of ours at such an angle that PowerPoint has not is compared with the fills of its colour that
    /// lie on it: together they have to begin and end where its letters do, and to be as high as letters. That is the place and
    /// the size of the text, not its words. Fills that say less (a text that was cut) or a line without any stay different.
    fn outlined(&mut self, p: &mut Page, o: &mut Page) {
        let (_, of_o) = twins(p, o);
        let mut of_o = of_o.into_iter();
        let (objects, boxes) = (&mut p.objects, &o.objects);
        o.lines.retain(|b| {
            if of_o.next().flatten().is_some() || b.angle % 90.0 == 0.0 {
                return true;
            }
            let ((c, d), (u, v)) = (super::drawing::turn(b.angle), along(b));
            let on = |f: &Object| {
                let (x, y) = ((f.b[0] + f.b[2]) / 2.0, (f.b[1] + f.b[3]) / 2.0);
                let (at, off) = (x * c + y * d - u, y * c - x * d - v);
                // (what is a box in ours too is no letter)
                f.kind == Kind::Fill
                    && !boxes.iter().any(|g| edges(&g.b, &f.b) <= EDGE)
                    && b.paints.first().is_some_and(|p| same_paint(p, &f.paint))
                    && (0.0..=b.len + INK_MID.1 * b.size).contains(&at)
                    && (-INK_MID.0 * b.size..=INK_MID.1 * b.size).contains(&off)
            };
            let ink =
                objects.iter().filter(|f| on(f)).fold([f64::INFINITY, f64::INFINITY, f64::NEG_INFINITY, f64::NEG_INFINITY], |m, f| {
                    [min(m[0], f.b[0]), min(m[1], f.b[1]), max(m[2], f.b[2]), max(m[3], f.b[3])]
                });
            // the box of a text whose letters go `high` above the baseline and `low` below it, and start and end `side` inside
            let held = |high: f64, low: f64, side: f64| {
                let ends = [u + side * b.size, u + b.len - side * b.size];
                ends.into_iter()
                    .flat_map(|u| [v - high * b.size, v + low * b.size].map(|v| (u * c - v * d, u * d + v * c)))
                    .fold([f64::INFINITY, f64::INFINITY, f64::NEG_INFINITY, f64::NEG_INFINITY], |m, q| {
                        [min(m[0], q.0), min(m[1], q.1), max(m[2], q.0), max(m[3], q.1)]
                    })
            };
            // (the dots of a text that was cut are low)
            let high = if b.text.ends_with('\u{2026}') { 0.0 } else { INK_HIGH.0 };
            let (least, most) = (held(high, INK_LOW.0, INK_SIDE.0), held(INK_HIGH.1, INK_LOW.1, -INK_SIDE.1));
            let same =
                (0..4).all(|i| if i < 2 { most[i] <= ink[i] && ink[i] <= least[i] } else { least[i] <= ink[i] && ink[i] <= most[i] });
            if same {
                self.in_part = true;
                objects.retain(|f| !on(f));
            }
            !same
        });
    }

    /// Each picture of an emoji has one of ours in it, and each of ours is in one: how it looks is not compared.
    fn emoji(&mut self, p: &Page, o: &Page) {
        self.in_part |= !p.emoji.is_empty();
        let holds = |a: &[f64; 4], b: &[f64; 4]| b[0] <= a[2] && b[2] >= a[0] && b[1] <= a[3] && b[3] >= a[1];
        for a in p.emoji.iter().filter(|a| !o.emoji.iter().any(|b| holds(a, b))) {
            self.miss("emoji", 1.0, 0.0, || format!("no emoji at {:.1} {:.1} {:.1} {:.1}", a[0], a[1], a[2], a[3]));
        }
        let shown = |b: &&[f64; 4]| b[0] < p.w && b[2] > 0.0 && b[1] < p.h && b[3] > 0.0;
        for b in o.emoji.iter().filter(shown).filter(|b| !p.emoji.iter().any(|a| holds(a, b))) {
            self.miss("emoji", 1.0, 0.0, || format!("only ours: an emoji at {:.1} {:.1}", b[0], b[1]));
        }
    }

    /// Each line of PowerPoint with the nearest line of ours that has its text and its angle; the others with the one of the
    /// nearest text.
    fn text(&mut self, p: &Page, o: &Page) {
        let (of_p, of_o) = twins(p, o);
        let rest = |of: &[Option<usize>]| -> Vec<usize> { (0..of.len()).filter(|i| of[*i].is_none()).collect() };
        // the colour of a text drawn as shapes is not compared
        self.in_part |= p.lines.iter().any(|a| a.paints.iter().any(|p| p == SHAPES));
        for (a, j) in p.lines.iter().zip(&of_p) {
            if let Some(b) = j.map(|j| &o.lines[j]) {
                let all: Vec<_> = (0..a.paints.len()).map(|i| (i, i)).collect();
                self.line(a, b, &all);
                // a length that was not measured is NaN
                let d = abs(a.len - b.len);
                if d > DW {
                    self.miss("width", 1.0, grade(d), || format!("\"{}\" is {:.2} long for {:.2}", a.text, b.len, a.len));
                }
                self.pieces(a, b, &all);
            }
        }
        // the characters without a line, and those of them the other side has not on the page
        let (left, extra) = (rest(&of_p), rest(&of_o));
        let mut chars = BTreeMap::<char, i32>::new();
        for a in left.iter().map(|i| &p.lines[*i]) {
            self.miss("lines", 1.0, 0.0, || format!("no line \"{}\" at {:.1} {:.1}", a.text, a.x, a.y));
            a.text.chars().for_each(|c| *chars.entry(c).or_default() += 1);
        }
        for b in extra.iter().map(|j| &o.lines[*j]) {
            self.miss("extra", 1.0, 0.0, || format!("only ours: \"{}\" at {:.1} {:.1}", b.text, b.x, b.y));
            b.text.chars().for_each(|c| *chars.entry(c).or_default() -= 1);
        }
        let n = chars.values().map(|n| n.unsigned_abs()).sum::<u32>();
        if n > 0 {
            self.miss("chars", f64::from(n), 0.0, String::new);
        }
        let mut near = Vec::new();
        let mut same = BTreeMap::new();
        for (i, a) in left.iter().map(|i| &p.lines[*i]).enumerate() {
            for (j, b) in extra.iter().map(|j| &o.lines[*j]).enumerate().filter(|(_, b)| !turned(a, b)) {
                let (n, m) = (a.paints.len(), b.paints.len());
                let most = n.max(m) as f64 * UNLIKE;
                if n.abs_diff(m) as f64 > most {
                    continue;
                }
                let (e, both) = edits(&a.text, &b.text);
                if e as f64 <= most {
                    let (dx, dy) = apart(a, b);
                    near.push((100.0 * e as f64 / n.max(m) as f64 + min(100.0, dx + dy), i, j));
                    same.insert((i, j), (e, both));
                }
            }
        }
        let (of_p, of_o) = pair(near, left.len(), extra.len());
        let mut sum = 0;
        for (i, j) in of_p.iter().enumerate() {
            let a = &p.lines[left[i]];
            if let Some((j, (e, both))) = j.and_then(|j| Some((j, same.get(&(i, j))?))) {
                sum += e;
                self.line(a, &o.lines[extra[j]], both);
                self.pieces(a, &o.lines[extra[j]], both);
            }
        }
        // the ones without even that, as one text in reading order
        let text = |page: &Page, of: &[Option<usize>], from: &[usize]| -> String {
            let mut l: Vec<&Line> = of.iter().zip(from).filter(|(m, _)| m.is_none()).map(|(_, i)| &page.lines[*i]).collect();
            l.sort_by(|a, b| a.angle.total_cmp(&b.angle).then(a.y.total_cmp(&b.y)).then(a.x.total_cmp(&b.x)));
            l.iter().map(|l| l.text.as_str()).collect()
        };
        sum += edits(&text(p, &of_p, &left), &text(o, &of_o, &extra)).0;
        if sum > 0 {
            self.miss("edits", sum as f64, 0.0, String::new);
        }
    }

    /// The place, the size, the weight and the colours of a line; `same`: the characters both have.
    fn line(&mut self, a: &Line, b: &Line, same: &[(usize, usize)]) {
        let (dx, dy) = apart(a, b);
        (self.dx, self.dy) = (max(self.dx, dx), max(self.dy, dy));
        if a.x.is_nan() && !measured(a) {
            self.in_part = true;
        }
        if dx > DX || dy > DY {
            self.miss("moved", 1.0, grade(dx + dy), || format!("\"{}\" at {:.2} {:.2} for {:.2} {:.2}", b.text, b.x, b.y, a.x, a.y));
        }
        // the skew of a font slanted by hand makes the second row of its matrix longer, and PowerPoint's size is that length
        let d = abs(a.size - b.size);
        let d = if a.slanted { min(d, abs(a.size / SKEWED - b.size)) } else { d };
        if d > DS {
            self.miss("sizes", 1.0, grade(d), || format!("\"{}\" in {:.2} pt for {:.2}", b.text, b.size, a.size));
        }
        let name = |s: u8| ["regular", "bold", "italic", "bold italic"][usize::from(s & 3)];
        let (mut style, mut colours, mut by) = (Vec::new(), Vec::new(), 0.0);
        for (i, j) in same {
            // the weight of a symbol that is a picture is not known
            let sign = a.paints[*i] == SHAPES && a.text.chars().nth(*i) == Some('\u{2022}');
            if a.styles[*i] != b.styles[*j] && !sign {
                style.push((a.styles[*i], b.styles[*j]));
            }
            let (x, y) = (&a.paints[*i], &b.paints[*j]);
            if x != SHAPES && !same_paint(x, y) {
                by += gap(x, y);
                colours.push((x, y));
            }
        }
        if let Some((x, y)) = style.first() {
            self.miss("style", style.len() as f64, 0.0, || format!("\"{}\" {} for {}", b.text, name(*y), name(*x)));
        }
        if let Some((x, y)) = colours.first() {
            self.miss("colours", colours.len() as f64, by, || format!("\"{}\" in {y} for {x}", b.text));
        }
    }

    /// The elements of a line that were measured on their own; `same`: the characters both have, in order. An element that is
    /// not whole in ours has no edges to compare: its characters are in `edits`.
    fn pieces(&mut self, a: &Line, b: &Line, same: &[(usize, usize)]) {
        for (from, n, left, right) in &a.pieces {
            let at: Vec<(f64, f64)> = same.iter().filter(|(i, _)| (*from..from + n).contains(i)).map(|(_, j)| b.at[*j]).collect();
            if at.len() < *n {
                continue;
            }
            let lo = at.iter().fold(f64::INFINITY, |m, c| min(m, c.0));
            let hi = at.iter().fold(f64::NEG_INFINITY, |m, c| max(m, c.1));
            let d = [abs(left - lo), abs(right - hi)].into_iter().filter(|d| *d > DE).map(grade).sum::<f64>();
            if d > 0.0 {
                let word: String = a.text.chars().skip(*from).take(*n).collect();
                self.miss("pieces", 1.0, d, || format!("\"{word}\" from {lo:.2} to {hi:.2} for {left:.2} to {right:.2}"));
            }
        }
    }

    fn boxes(&mut self, p: &Page, o: &Page) {
        let (p, o) = (plain(&p.objects), plain(&o.objects));
        let alike = |a: &Plain, b: &Plain| b.kind == a.kind && b.thin == a.thin;
        let mut pairs: Vec<(f64, usize, usize)> = Vec::new();
        for (i, a) in p.iter().enumerate() {
            for (j, b) in o.iter().enumerate().filter(|(_, b)| alike(a, b)) {
                let d = edges(&a.b, &b.b);
                if d <= reach(&a.b) {
                    // of the boxes in the same place, the one of the same colour and form
                    let other = if !a.same_look(b) { EDGE } else { min(EDGE, a.form(b) / 1000.0) };
                    pairs.push((if d <= EDGE { other } else { d + other }, i, j));
                }
            }
        }
        let (of_p, of_o) = pair(pairs, p.len(), o.len());
        for (a, j) in p.iter().zip(&of_p) {
            let Some(b) = j.map(|j| &o[j]) else {
                self.miss("boxes", 1.0, 0.0, || format!("no {}", a.name()));
                continue;
            };
            let d = edges(&a.b, &b.b);
            if d > EDGE {
                self.miss("boxes-moved", 1.0, grade(total(&a.b, &b.b)), || format!("{} for {}", b.name(), a.name()));
            }
            self.look(a, b);
        }
        for b in o.iter().zip(&of_o).filter(|(_, m)| m.is_none()).map(|(b, _)| b) {
            self.miss("boxes-extra", 1.0, 0.0, || format!("only ours: {}", b.name()));
        }
        // the ones left, with the nearest of their kind
        let rest = |of: &[Option<usize>]| -> Vec<usize> { (0..of.len()).filter(|i| of[*i].is_none()).collect() };
        let (left, extra) = (rest(&of_p), rest(&of_o));
        let mut far = Vec::new();
        for (i, a) in left.iter().map(|i| &p[*i]).enumerate() {
            far.extend(extra.iter().map(|j| &o[*j]).enumerate().filter(|(_, b)| alike(a, b)).map(|(j, b)| (total(&a.b, &b.b), i, j)));
        }
        for (i, j) in pair(far, left.len(), extra.len()).0.into_iter().enumerate() {
            if let Some(b) = j.map(|j| &o[extra[j]]) {
                let a = &p[left[i]];
                self.miss("boxes-far", grade(total(&a.b, &b.b)), 0.0, String::new);
                self.look(a, b);
            }
        }
    }

    /// The colour, the pen and the form of a box.
    fn look(&mut self, a: &Plain, b: &Plain) {
        if a.kind == Kind::Image {
            if a.paint == "?" {
                self.in_part = true;
            } else if !a.same_look(b) {
                let what = || format!("{} is {} for {}", a.name(), b.paint, a.paint);
                self.miss("pictures", 1.0, tones(&a.paint, &b.paint).iter().sum::<f64>() / 12.0, what);
            }
        } else if !same_paint(&a.paint, &b.paint) {
            self.miss("paint", 1.0, gap(&a.paint, &b.paint), || format!("{} for {}", b.name(), a.name()));
        }
        let d = abs(a.width - b.width);
        if d > PEN || a.dash != b.dash {
            let mark = |dash: bool| if dash { " dashed" } else { "" };
            let what = || format!("{} is {:.2}{} for {:.2}{}", a.name(), b.width, mark(b.dash), a.width, mark(a.dash));
            self.miss("stroke", 1.0, grade(d) + f64::from(a.dash != b.dash), what);
        }
        let d = a.form(b);
        if d > 0.0 {
            self.miss("shapes", 1.0, d, || format!("{} has the ink {:?} for {:?}", a.name(), b.shape, a.shape));
        }
    }

    pub fn links(&mut self, p: &Page, o: &Page) {
        let mut pairs = Vec::new();
        for (i, (a, to)) in p.links.iter().enumerate() {
            for (j, (b, _)) in o.links.iter().enumerate().filter(|(_, b)| b.1 == *to) {
                pairs.push((edges(a, b), i, j));
            }
        }
        let (of_p, of_o) = pair(pairs, p.links.len(), o.links.len());
        for ((a, to), j) in p.links.iter().zip(&of_p) {
            match j {
                None => self.miss("links", 1.0, 0.0, || format!("no link to {to} at {:.1} {:.1}", a[0], a[1])),
                Some(j) if edges(a, &o.links[*j].0) > LINK => {
                    let b = &o.links[*j].0;
                    self.miss("links-moved", 1.0, grade(total(a, b)), || format!("the link to {to} at {b:.1?} for {a:.1?}"));
                }
                Some(_) => {}
            }
        }
        for (b, to) in o.links.iter().zip(&of_o).filter(|(_, m)| m.is_none()).map(|(b, _)| b) {
            self.miss("links", 1.0, 0.0, || format!("only ours: a link to {to} at {:.1} {:.1}", b[0], b[1]));
        }
    }
}

/// Whether every character of the line is in an element, and there is an edge at both ends and at each joint, on one of its sides.
fn measured(a: &Line) -> bool {
    let mut of: Vec<_> = a.pieces.iter().collect();
    of.sort_by_key(|p| p.0);
    let whole = of.iter().map(|p| p.1).sum::<usize>() == a.paints.len();
    let ends = of.first().is_some_and(|p| !p.2.is_nan()) && of.last().is_some_and(|p| !p.3.is_nan());
    whole && ends && of.windows(2).all(|w| !w[0].3.is_nan() || !w[1].2.is_nan())
}

/// Whether `text`, of a line that ours has not as it is, is text in ours: half of its stretches of four letters are in our
/// lines. A WordArt in a form is not: in our file it is shapes, without the words.
fn is_text(text: &str, ours: &[Vec<char>]) -> bool {
    let a: Vec<char> = text.chars().collect();
    let all: Vec<&[char]> = if a.len() < 4 { vec![&a] } else { a.windows(4).collect() };
    let there = all.iter().filter(|w| ours.iter().any(|b| b.windows(w.len()).any(|v| v == **w))).count();
    a.len() > 2 && 2 * there >= all.len()
}

fn turned(a: &Line, b: &Line) -> bool {
    let turn = abs(a.angle - b.angle);
    min(turn, 360.0 - turn) >= 0.5
}

/// The lines of both pages with the same text and angle, the nearest first.
fn twins(p: &Page, o: &Page) -> (Vec<Option<usize>>, Vec<Option<usize>>) {
    let mut pairs = Vec::new();
    for (i, a) in p.lines.iter().enumerate() {
        for (j, b) in o.lines.iter().enumerate().filter(|(_, b)| a.text == b.text && !turned(a, b)) {
            let (dx, dy) = apart(a, b);
            pairs.push((dx + dy, i, j));
        }
    }
    pair(pairs, p.lines.len(), o.lines.len())
}

/// How far off the baseline of a line a piece of it may stand: a raised or a lowered text is drawn at 30 % of the size.
const OFF_LINE: f64 = 0.35;
/// A line is not looked for in more pieces than this.
const PIECES: usize = 12;

/// Gives a line the same pieces on both sides. A line of a reading is what lies near on a baseline (`drawing::group`), and what
/// is just that near falls on either side with the last digit of PowerPoint's PDF: a raised text stands off the baseline by the
/// 30 % of the size that the rule allows (`2` and `abc` of `x²abc` are one line or two), a number at a tab one and a half times the
/// size away. The same letters in the same places are then one line on one side and several on the other. They are compared
/// as the longer one; where each piece starts and ends is still compared ([`Tally::pieces`]), or its place in the text is.
fn regroup(p: &mut Page, o: &mut Page) {
    // ours in pieces: their letters, put in the order they stand in, are the text of PowerPoint's line
    let (of_p, of_o) = twins(p, o);
    let mut free: Vec<bool> = of_o.iter().map(Option::is_none).collect();
    for a in p.lines.iter().zip(&of_p).filter(|(_, t)| t.is_none()).map(|(a, _)| a) {
        let of: Vec<usize> = (0..o.lines.len()).filter(|j| free[*j] && holds(a, &o.lines[*j])).collect();
        if (2..=PIECES).contains(&of.len())
            && let Some(l) = joined(&of.iter().map(|j| &o.lines[*j]).collect::<Vec<_>>()).filter(|l| l.text == a.text)
        {
            of.iter().for_each(|j| free[*j] = false);
            o.lines[of[0]] = l;
            of[1..].iter().for_each(|j| o.lines[*j].text.clear());
        }
    }
    o.lines.retain(|l| !l.text.is_empty());
    // PowerPoint's in pieces: each one is the letters of ours that stand where it does
    let (of_p, of_o) = twins(p, o);
    let mut free: Vec<bool> = of_p.iter().map(Option::is_none).collect();
    for b in o.lines.iter().zip(&of_o).filter(|(_, t)| t.is_none()).map(|(b, _)| b) {
        let of: Vec<usize> = (0..p.lines.len()).filter(|i| free[*i] && p.lines[*i].shapes.is_empty() && holds(b, &p.lines[*i])).collect();
        if (2..=PIECES).contains(&of.len())
            && let Some(l) = pieced(b, &of.iter().map(|i| &p.lines[*i]).collect::<Vec<_>>())
        {
            of.iter().for_each(|i| free[*i] = false);
            p.lines[of[0]] = l;
            of[1..].iter().for_each(|i| p.lines[*i].text.clear());
        }
    }
    p.lines.retain(|l| !l.text.is_empty());
}

/// The start of a line along its baseline, and the baseline.
fn along(l: &Line) -> (f64, f64) {
    let (c, d) = super::drawing::turn(l.angle);
    (l.x * c + l.y * d, l.y * c - l.x * d)
}

/// Whether `piece` lies on `line`, between its ends.
fn holds(line: &Line, piece: &Line) -> bool {
    let ((u, v), (pu, pv)) = (along(line), along(piece));
    // (an edge that was not measured is NaN, and rules nothing out)
    let outside = pu < u - DW || pu + piece.len > u + line.len + DW;
    !turned(line, piece)
        && abs(v - pv) <= OFF_LINE * max(line.size, piece.size)
        && !outside
        && line.text.contains(piece.text.chars().next().unwrap_or(' '))
}

/// Some lines of ours as the one that has all of their letters; the baseline is the one of the first that was drawn.
fn joined(of: &[&Line]) -> Option<Line> {
    let first = of.first()?;
    let mut all: Vec<_> = of
        .iter()
        .flat_map(|l| {
            l.text.chars().zip(&l.at).zip(l.paints.iter().zip(&l.styles)).map(|((ch, at), (paint, style))| (*at, ch, paint, *style))
        })
        .collect();
    all.sort_by(|a, b| (a.0.0 + a.0.1).total_cmp(&(b.0.0 + b.0.1)));
    let (c, d) = super::drawing::turn(first.angle);
    let (u, end) = of.iter().fold((f64::INFINITY, f64::NEG_INFINITY), |m, l| (min(m.0, along(l).0), max(m.1, along(l).0 + l.len)));
    let v = along(first).1;
    Some(Line {
        x: u * c - v * d,
        y: u * d + v * c,
        len: end - u,
        size: of.iter().fold(0.0, |m, l| max(m, l.size)),
        text: all.iter().map(|g| g.1).collect(),
        at: all.iter().map(|g| g.0).collect(),
        paints: all.iter().map(|g| g.2.clone()).collect(),
        styles: all.iter().map(|g| g.3).collect(),
        ..(*first).clone()
    })
}

/// Some lines of PowerPoint as the one line `b` of ours, when each has the letters of `b` in its place and none is left; their ends
/// are the pieces to compare.
fn pieced(b: &Line, of: &[&Line]) -> Option<Line> {
    let first = of.first()?;
    let text: Vec<char> = b.text.chars().collect();
    let mut from: Vec<Option<(usize, usize)>> = vec![None; text.len()];
    let mut pieces = Vec::new();
    // the short ones first: one may stand in a gap of a longer one
    let mut order: Vec<usize> = (0..of.len()).collect();
    order.sort_by(|i, j| of[*i].len.total_cmp(&of[*j].len));
    for i in order {
        let (l, u) = (of[i], along(of[i]).0);
        let own: Vec<usize> =
            (0..text.len()).filter(|k| from[*k].is_none() && (u..=u + l.len).contains(&((b.at[*k].0 + b.at[*k].1) / 2.0))).collect();
        if own.iter().map(|k| text[*k]).ne(l.text.chars()) {
            return None;
        }
        own.iter().enumerate().for_each(|(n, k)| from[*k] = Some((i, n)));
        if let (Some(a), Some(z)) = (own.first(), own.last())
            && z - a + 1 == own.len()
        {
            pieces.push((*a, own.len(), u, u + l.len));
        }
    }
    let from: Vec<(usize, usize)> = from.into_iter().collect::<Option<_>>()?;
    let (c, d) = super::drawing::turn(first.angle);
    let (u, end) = of.iter().fold((f64::INFINITY, f64::NEG_INFINITY), |m, l| (min(m.0, along(l).0), max(m.1, along(l).0 + l.len)));
    let v = along(first).1;
    Some(Line {
        x: u * c - v * d,
        y: u * d + v * c,
        len: end - u,
        size: of.iter().fold(0.0, |m, l| max(m, l.size)),
        slanted: of.iter().any(|l| l.slanted),
        text: b.text.clone(),
        paints: from.iter().map(|(i, n)| of[*i].paints[*n].clone()).collect(),
        styles: from.iter().map(|(i, n)| of[*i].styles[*n]).collect(),
        pieces,
        ..(*first).clone()
    })
}

/// How far from its place a box still is the same one.
fn reach(b: &[f64; 4]) -> f64 {
    max(3.0, 0.1 * max(b[2] - b[0], b[3] - b[1]))
}

/// How far a line starts from its place, along x and y (0 where it was not measured).
fn apart(a: &Line, b: &Line) -> (f64, f64) {
    (if a.x.is_nan() { 0.0 } else { abs(a.x - b.x) }, abs(a.y - b.y))
}

/// The characters to add and take away to make `b` of `a`, and the places of the ones both have.
pub fn edits(a: &str, b: &str) -> (usize, Vec<(usize, usize)>) {
    let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
    let head = a.iter().zip(&b).take_while(|(x, y)| x == y).count();
    let wide = b.len() - head + 1;
    let (n, m) = (a.len() - head, b.len() - head);
    // the longest common part of what follows (i, j)
    let mut t = vec![0u16; (n + 1) * wide];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            t[i * wide + j] =
                if a[head + i] == b[head + j] { t[(i + 1) * wide + j + 1] + 1 } else { t[(i + 1) * wide + j].max(t[i * wide + j + 1]) };
        }
    }
    let mut same: Vec<_> = (0..head).map(|i| (i, i)).collect();
    let (mut i, mut j) = (0, 0);
    while i < n && j < m {
        if a[head + i] == b[head + j] {
            same.push((head + i, head + j));
            (i, j) = (i + 1, j + 1);
        } else if t[(i + 1) * wide + j] >= t[i * wide + j + 1] {
            i += 1;
        } else {
            j += 1;
        }
    }
    (a.len() + b.len() - 2 * same.len(), same)
}

/// Pairs off the nearest first; the partner of each one of both sides.
fn pair(mut pairs: Vec<(f64, usize, usize)>, n: usize, m: usize) -> (Vec<Option<usize>>, Vec<Option<usize>>) {
    pairs.sort_by(|a, b| a.0.total_cmp(&b.0).then((a.1, a.2).cmp(&(b.1, b.2))));
    let (mut left, mut right) = (vec![None; n], vec![None; m]);
    for (_, i, j) in pairs {
        if left[i].is_none() && right[j].is_none() {
            (left[i], right[j]) = (Some(j), Some(i));
        }
    }
    (left, right)
}

/// The largest distance between two edges.
fn edges(a: &[f64; 4], b: &[f64; 4]) -> f64 {
    a.iter().zip(b).fold(0.0, |d, (x, y)| max(d, abs(x - y)))
}

/// The four of them.
fn total(a: &[f64; 4], b: &[f64; 4]) -> f64 {
    a.iter().zip(b).map(|(x, y)| abs(x - y)).sum()
}

/// `rrggbb`, or `g:` and more of them, with `@alpha`: the channels, the alpha and whether it is a gradient.
fn channels(s: &str) -> Option<(Vec<u8>, u8, bool)> {
    let (s, alpha) = s.split_once('@').map_or((s, Some(100)), |(p, a)| (p, a.parse().ok()));
    let (s, ramp) = s.strip_prefix("g:").map_or((s, false), |s| (s, true));
    let hex: String = s.split('-').collect();
    let c = (0..hex.len() / 2).map(|i| u8::from_str_radix(hex.get(2 * i..2 * i + 2)?, 16).ok()).collect::<Option<Vec<_>>>()?;
    Some((c, alpha?, ramp)).filter(|c| !c.0.is_empty() && c.0.len() % 3 == 0)
}

/// The same colour: 2 of 255 (PowerPoint writes three digits), 6 in a gradient (its ramp has steps), 2 % of alpha.
fn same_paint(a: &str, b: &str) -> bool {
    a == b
        || matches!((channels(a), channels(b)), (Some((a, x, g)), Some((b, y, h)))
            if g == h && x.abs_diff(y) <= 2 && a.len() == b.len() && a.iter().zip(&b).all(|(a, b)| a.abs_diff(*b) <= if g { 6 } else { 2 }))
}

/// How far a colour is from another, 0 to 255 (the farthest channel, or the alpha); a pattern is nothing like a colour.
fn gap(a: &str, b: &str) -> f64 {
    let (Some((a, x, _)), Some((b, y, _))) = (channels(a), channels(b)) else { return 255.0 };
    // one colour against a gradient: against each of its points
    let far = (0..a.len().max(b.len())).map(|i| a[i % a.len()].abs_diff(b[i % b.len()])).max().unwrap_or(0);
    max(f64::from(far), 2.55 * f64::from(x.abs_diff(y)))
}

/// The differences of the twelve channels of two pictures.
fn tones(a: &str, b: &str) -> Vec<f64> {
    match (channels(a), channels(b)) {
        (Some((a, ..)), Some((b, ..))) => (0..12).map(|i| f64::from(a[i % a.len()].abs_diff(b[i % b.len()]))).collect(),
        _ => vec![255.0; 12],
    }
}

/// Nearer than a speck.
fn touches(a: &[f64; 4], b: &[f64; 4]) -> bool {
    b[0] <= a[2] + SPECK && b[2] >= a[0] - SPECK && b[1] <= a[3] + SPECK && b[3] >= a[1] - SPECK
}

/// A box as it is compared.
struct Plain {
    kind: Kind,
    thin: bool,
    b: [f64; 4],
    paint: String,
    width: f64,
    dash: bool,
    shape: Shape,
}

impl Plain {
    fn name(&self) -> String {
        let what = if self.thin { "line" } else { ["fill", "stroke", "picture"][self.kind as usize] };
        let b = &self.b;
        format!("{what} {} {:.1} {:.1} {:.1} {:.1}", self.paint, b[0], b[1], b[2], b[3])
    }

    /// The same colours.
    fn same_look(&self, o: &Plain) -> bool {
        if self.kind == Kind::Image { tones(&self.paint, &o.paint).iter().all(|d| *d <= TONE) } else { same_paint(&self.paint, &o.paint) }
    }

    /// How far the numbers of the shapes are from each other: 0 within [`FORM`]. Of less ink than one of the rows a shape is read along,
    /// only the amount is compared, and that it does not follow the other diagonal: a hairline is on one of them or between two, so where
    /// its ink is is chance.
    fn form(&self, o: &Plain) -> f64 {
        let small = |p: &Plain| p.thin || min(p.b[2] - p.b[0], p.b[3] - p.b[1]) < NARROW;
        if small(self) || small(o) || edges(&self.shape, &o.shape) <= FORM {
            return 0.0;
        }
        let hair = |p: &Plain| p.kind != Kind::Image && p.shape[0] * (super::shape::ROWS as f64) < 100.0;
        let (a, b) = (self.shape[3], o.shape[3]);
        let turned = a * b < 0.0 && min(abs(a), abs(b)) > 2.0 * FORM;
        if hair(self) && hair(o) && !turned && abs(self.shape[0] - o.shape[0]) <= FORM {
            return 0.0;
        }
        total(&self.shape, &o.shape)
    }
}

/// The boxes with the straight lines in one form: a stroke along an axis and a thin rectangle are the box of the ink, and
/// the pieces of one line (the cells of a table) are one. So are the specks a wavy underline is drawn with. PowerPoint fills the
/// two strokes of an `x` before it draws them, which leaves no ink: a fill with none, where a line of its colour is, is not
/// compared.
fn plain(objects: &[Object]) -> Vec<Plain> {
    let mut out: Vec<Plain> = Vec::new();
    let mut lines: Vec<Plain> = Vec::new();
    // the specks that follow each other, as one box
    let mut dust: Option<Plain> = None;
    let empty = |o: &Object| {
        o.kind == Kind::Fill
            && o.shape[0] == 0.0
            && objects.iter().any(|l| l.kind == Kind::Stroke && l.paint == o.paint && edges(&l.b, &o.b) <= EDGE)
    };
    for o in objects.iter().filter(|o| !empty(o)) {
        let speck = o.kind == Kind::Fill && max(o.b[2] - o.b[0], o.b[3] - o.b[1]) < SPECK;
        if let Some(d) = &mut dust
            && !(speck && d.paint == o.paint && touches(&d.b, &o.b))
        {
            out.extend(dust.take());
        }
        if speck {
            let d = dust.get_or_insert_with(|| Plain {
                kind: o.kind,
                thin: true,
                b: o.b,
                paint: o.paint.clone(),
                width: 0.0,
                dash: false,
                shape: FULL,
            });
            d.b = [min(d.b[0], o.b[0]), min(d.b[1], o.b[1]), max(d.b[2], o.b[2]), max(d.b[3], o.b[3])];
            continue;
        }
        let (w, h) = (o.b[2] - o.b[0], o.b[3] - o.b[1]);
        let mut p = Plain { kind: o.kind, thin: false, b: o.b, paint: o.paint.clone(), width: o.width, dash: o.dash, shape: o.shape };
        match o.kind {
            Kind::Stroke if min(w, h) < LEVEL => {
                let k = o.width / 2.0;
                if h < LEVEL {
                    (p.b[1], p.b[3]) = (p.b[1] - k, p.b[3] + k);
                } else {
                    (p.b[0], p.b[2]) = (p.b[0] - k, p.b[2] + k);
                }
                p.thin = true;
            }
            Kind::Fill if min(w, h) <= THIN && max(w, h) > 2.0 * min(w, h) => p.thin = true,
            _ => {}
        }
        if p.thin {
            (p.kind, p.width) = (Kind::Fill, 0.0);
            lines.push(p);
        } else {
            out.push(p);
        }
    }
    out.extend(dust);
    // left to right and top to bottom, each piece joins the line that ends where it starts
    lines.sort_by(|a, b| a.b[0].total_cmp(&b.b[0]).then(a.b[1].total_cmp(&b.b[1])));
    let from = out.len();
    for l in lines {
        let near = |x: f64, y: f64| abs(x - y) <= EDGE;
        let along = |a: &Plain, k: usize| {
            near(a.b[1 - k], l.b[1 - k]) && near(a.b[3 - k], l.b[3 - k]) && l.b[k] <= a.b[k + 2] + 0.5 && l.b[k] >= a.b[k] - 0.5
        };
        let level = l.b[2] - l.b[0] >= l.b[3] - l.b[1];
        let k = usize::from(!level);
        let same = |a: &&mut Plain| (a.b[2] - a.b[0] >= a.b[3] - a.b[1]) == level && a.dash == l.dash && a.paint == l.paint && along(a, k);
        if let Some(a) = out[from..].iter_mut().find(same) {
            a.b[k + 2] = max(a.b[k + 2], l.b[k + 2]);
        } else {
            out.push(l);
        }
    }
    out
}
