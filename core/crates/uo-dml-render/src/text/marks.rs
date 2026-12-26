//! The highlights, underlines and strikethroughs of a line as the boxes PowerPoint fills (`!SlidesRules::ts_text`; measured:
//! `slides/text/decoration` of the conformance corpus, record `uo-dml-render.md` "Highlights, underlines and strikethroughs").

use super::face_numbers::face_numbers;
use super::layout::{LayoutFont, PlacedRun};
use crate::color::CssColor;

/// EMU of 1/1000 em at 1 pt.
const UNIT: f64 = 12.7;
/// 1/600 inch, EMU.
const DOT: f64 = 1524.0;

/// How a box of a [`Mark`] is filled.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Pen {
    /// all of it
    Solid,
    /// pieces and gaps along it, in turn, EMU
    Dashes([f64; 6]),
    /// a zigzag of whole waves of this half length, which is its height too, and thickness, EMU
    Wave(f64, f64),
}

/// A box painted with a line of text, EMU: from the start of the box of the text and from the baseline of the line, down.
#[derive(Clone, PartialEq, Debug)]
pub struct Mark {
    pub x0: f64,
    pub x1: f64,
    pub y0: f64,
    pub y1: f64,
    pub color: CssColor,
    pub pen: Pen,
    /// under the letters (a highlight)
    pub behind: bool,
    /// the outline of the letters, which the lines of the text have too: its colour and its width, EMU
    pub outline: Option<(CssColor, f64)>,
}

/// What a mark needs of a placed run and the run does not tell.
#[derive(Clone, Debug, PartialEq)]
pub struct Kind {
    pub highlight: Option<CssColor>,
    /// `a:rPr u`
    pub underline: Option<Box<str>>,
    pub underline_color: Option<CssColor>,
    pub double_strike: bool,
    /// the size before the run was raised or lowered, pt
    pub full_size: f64,
    /// the display run it is a piece of
    pub run: usize,
}

/// The lines of an underline between `y0` (where the font starts it) and its thickness `t`.
fn underline(kind: &str, y: f64, t: f64) -> Vec<(f64, f64, Pen)> {
    // whole dots of 1/600 inch, as PowerPoint writes them: the dashes would drift apart
    let t = uo_jsnum::math::max(1.0, uo_jsnum::math::round(t / DOT)) * DOT;
    let dashes = |d: [f64; 6]| Pen::Dashes(d.map(|k| k * t));
    let pen = match kind {
        "dotted" | "dottedHeavy" => dashes([1.0; 6]),
        "dash" | "dashHeavy" => dashes([3.0, 2.0, 3.0, 2.0, 3.0, 2.0]),
        "dashLong" | "dashLongHeavy" => dashes([7.0, 4.0, 7.0, 4.0, 7.0, 4.0]),
        "dotDash" | "dotDashHeavy" => dashes([3.0, 2.0, 1.0, 2.0, 0.0, 0.0]),
        "dotDotDash" | "dotDotDashHeavy" => dashes([3.0, 2.0, 1.0, 2.0, 1.0, 2.0]),
        _ => Pen::Solid,
    };
    match kind {
        "dbl" => vec![(y - t, y - 0.45 * t, pen), (y + 0.45 * t, y + t, pen)],
        // twice as high as the line is thick (the double ones once), a dot thick or, heavy, half the line
        "wavy" => vec![(y - 0.5 * t, y + 1.5 * t, Pen::Wave(2.0 * t - DOT, DOT))],
        "wavyHeavy" => {
            let pen = uo_jsnum::math::ceil(t / DOT / 2.0) * DOT;
            vec![(y - 0.5 * t, y + 1.5 * t, Pen::Wave(2.0 * t - pen, pen))]
        }
        "wavyDbl" => {
            let pen = Pen::Wave(uo_jsnum::math::max(t - DOT, DOT), DOT);
            vec![(y - t, y, pen), (y, y + t, pen)]
        }
        k if k.ends_with("Heavy") || k == "heavy" => vec![(y - t, y + uo_jsnum::math::floor(t / DOT / 2.0) * DOT, pen)],
        _ => vec![(y, y + t, pen)],
    }
}

/// The marks of a line. `kinds` goes with `runs`; `box_of`: the foot of the line's letters below the baseline, EMU, and the height
/// a highlight has over it.
pub(super) fn marks(runs: &[PlacedRun], kinds: &[Kind], (foot, height): (f64, f64)) -> Vec<Mark> {
    let mut out: Vec<Mark> = Vec::new();
    // a highlight is painted run by run, and word by word where the line is justified
    for (r, k) in runs.iter().zip(kinds) {
        if let Some(color) = &k.highlight {
            let (x0, x1) = (r.x, r.x + r.w);
            out.push(Mark { x0, x1, y0: foot - height, y1: foot, color: color.clone(), pen: Pen::Solid, behind: true, outline: None });
        }
    }
    // an underline goes on through the runs that touch with one place and one thickness, the mean of theirs by their widths; a
    // raised run has the line of the text it is raised from, a lowered one its own
    let mut i = 0;
    while i < runs.len() {
        let Some((first, kind)) = line_of(runs, kinds, i) else {
            i += 1;
            continue;
        };
        let (mut end, mut wide, mut place, mut thick) = (first.x, 0.0, 0.0, 0.0);
        let mut j = i;
        while let Some((r, k)) = line_of(runs, kinds, j) {
            let same = k.underline == kind.underline && ink(r, k) == ink(first, kind) && low(r) == low(first);
            if !same || !near(end, r.x) {
                break;
            }
            let size = if low(r).is_some() { r.font.size_pt } else { k.full_size };
            let n = numbers(&r.font);
            let w = uo_jsnum::math::max(r.w, 1.0);
            wide += w;
            place += w * n.underline * size;
            thick += w * n.underline_size * size;
            end = r.x + r.w;
            j += 1;
        }
        let (y, t) = (place / wide * UNIT - low(first).unwrap_or(0.0), thick / wide * UNIT);
        for (y0, y1, pen) in underline(kind.underline.as_deref().unwrap_or("sng"), y, t) {
            out.push(Mark { x0: first.x, x1: end, y0, y1, color: ink(first, kind), pen, behind: false, outline: first.outline.clone() });
        }
        i = j.max(i + 1);
    }
    let mut last: Option<usize> = None;
    for (r, k) in runs.iter().zip(kinds) {
        if !r.strike {
            last = None;
            continue;
        }
        let n = numbers(&r.font);
        // small capitals have the line of the whole size
        let size = if r.rise.is_some() { r.font.size_pt } else { k.full_size };
        let (top, t) = (-n.strike * size * UNIT - r.rise.unwrap_or(0.0), n.strike_size * size * UNIT);
        let color = r.color.clone();
        if !k.double_strike
            && let Some(m) = last.and_then(|i| out.get_mut(i))
            && near(m.x1, r.x)
            && m.color == color
            && near(m.y0, top)
            && near(m.y1, top + t)
        {
            m.x1 = r.x + r.w;
            continue;
        }
        let line = |y0: f64| Mark {
            x0: r.x,
            x1: r.x + r.w,
            y0,
            y1: y0 + t,
            color: color.clone(),
            pen: Pen::Solid,
            behind: false,
            outline: r.outline.clone(),
        };
        if k.double_strike {
            out.extend([line(top - t), line(top + t)]);
            last = None;
        } else {
            last = Some(out.len());
            out.push(line(top));
        }
    }
    out
}

fn numbers(f: &LayoutFont) -> super::face_numbers::FaceNumbers {
    face_numbers(&f.family, f.bold, f.italic)
}

/// The run `i` when it is underlined.
fn line_of<'a>(runs: &'a [PlacedRun], kinds: &'a [Kind], i: usize) -> Option<(&'a PlacedRun, &'a Kind)> {
    runs.get(i).zip(kinds.get(i)).filter(|(r, _)| r.underline)
}

/// How far a lowered run is from the baseline (negative), or nothing.
fn low(r: &PlacedRun) -> Option<f64> {
    r.rise.filter(|v| *v < 0.0)
}

fn ink(r: &PlacedRun, k: &Kind) -> CssColor {
    k.underline_color.clone().unwrap_or_else(|| r.color.clone())
}

/// The same place, within a hundredth of a point.
fn near(a: f64, b: f64) -> bool {
    uo_jsnum::math::abs(a - b) < 127.0
}
