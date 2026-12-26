//! What is on a page: the lines of text, the painted boxes and the links; and PowerPoint's, read from the record.

use std::collections::{BTreeMap, HashMap};
use std::f64::consts::PI;

use uo_jsnum::math::{abs, cos, max, min, sin};
use uo_jsnum::text::is_js_space;

use super::shape::{FULL, Shape};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Fill,
    Stroke,
    Image,
}

/// A painted box, from the top left of the page.
#[derive(Debug, Clone)]
pub struct Object {
    pub kind: Kind,
    pub b: [f64; 4],
    /// the colour; of a picture, the mean colour of its quarters
    pub paint: String,
    pub width: f64,
    pub dash: bool,
    pub shape: Shape,
}

/// Bold (bit 0) and italic (bit 1), from the name of a font.
pub fn style(font: &str) -> u8 {
    u8::from(font.contains("Bold")) | u8::from(font.contains("Italic") || font.contains("Oblique")) << 1
}

#[derive(Debug, Clone)]
pub struct Line {
    /// degrees, clockwise
    pub angle: f64,
    /// where the baseline starts
    pub x: f64,
    pub y: f64,
    pub len: f64,
    pub size: f64,
    /// PowerPoint's: a font of the line is slanted by a skewed matrix, whose length the size may be
    pub slanted: bool,
    /// the colour of each character
    pub paints: Vec<String>,
    /// the [`style`] of each character
    pub styles: Vec<u8>,
    pub text: String,
    /// ours: where each character starts and ends along the baseline
    pub at: Vec<(f64, f64)>,
    /// PowerPoint's: the edges of some of its characters (first, count, left, right; NaN: not measured)
    pub pieces: Vec<(usize, usize, f64, f64)>,
    /// PowerPoint's: what the characters with the paint [`SHAPES`] are drawn with
    pub shapes: Vec<Object>,
}

#[derive(Debug, Clone, Default)]
pub struct Page {
    pub w: f64,
    pub h: f64,
    pub back: String,
    pub lines: Vec<Line>,
    pub objects: Vec<Object>,
    pub links: Vec<([f64; 4], String)>,
    /// the emoji: PowerPoint's pictures; ours, from the middle of the first character to the one of the last
    pub emoji: Vec<[f64; 4]>,
    /// ours: the room of the letters whose pen is off the page, which are in no line though some of their ink may show
    pub off: Vec<[f64; 4]>,
}

/// The paint of a character that PowerPoint draws as shapes: its text is there, its colour is not.
pub const SHAPES: &str = "-";

impl Page {
    pub fn new(w: f64, h: f64) -> Page {
        Page { w, h, back: "ffffff".into(), ..Page::default() }
    }
}

/// The advances a font of PowerPoint's PDF has for the characters no open font has them for, and its pair kerning (1/1000 em).
#[derive(Clone)]
pub struct Widths {
    pub font: String,
    pub em: HashMap<char, i16>,
    /// the syllables of the Indic scripts, which have the advance of their glyphs and not of their characters
    pub syllables: Vec<(String, i16)>,
    pub kern: Vec<([char; 2], i16)>,
}

/// The text of a date field: the type, the language of its slide is the deck's.
pub type Date = (String, String);

/// PowerPoint's answer.
#[derive(Default)]
pub struct Record {
    /// `YYYYMMDDHHMMSS`
    pub clock: Option<String>,
    pub widths: Vec<Widths>,
    pub pages: Vec<Page>,
    /// the font of each character the run's font lacks, by language and character
    pub faces: BTreeMap<(String, char), String>,
    /// the fonts the machine of the measurement did not have, or had without these characters
    pub without: Vec<(String, String)>,
    /// the text of each field of the deck
    pub dates: Vec<Date>,
    /// `links`, `faces` or `dates`: only these were measured
    pub only: Option<String>,
    /// PowerPoint left the hidden slides out
    pub no_hidden: bool,
}

pub fn parse(text: &str) -> Result<Record, String> {
    let mut r = Record::default();
    let mut last: HashMap<(&str, usize), &str> = HashMap::new();
    let mut fonts: HashMap<&str, &str> = HashMap::new();
    for (i, line) in text.lines().enumerate() {
        let bad = || format!("!office line {}: \"{line}\"", i + 1);
        let mut f: Vec<&str> = line.split(' ').collect();
        let kind = f.remove(0);
        if kind == "d" {
            let (what, text) = line[2..].split_once(' ').ok_or_else(bad)?;
            r.dates.push((what.to_owned(), text.to_owned()));
            continue;
        }
        if matches!(kind, "t" | "r" | "f" | "s" | "i" | "F" | "S" | "I" | "m" | "a") {
            for (i, v) in f.iter_mut().enumerate() {
                if *v == "=" {
                    *v = last.get(&(kind, i)).ok_or_else(bad)?;
                } else if v.len() > 1 && v.ends_with('=') && v[..v.len() - 1].bytes().all(|c| c == b'\\') {
                    // the text `=` itself
                    *v = &v[1..];
                }
                last.insert((kind, i), v);
            }
        }
        // `?`: not measured
        let num = |i: usize| f.get(i).and_then(|s| if *s == "?" { Some(f64::NAN) } else { s.parse().ok() }).ok_or_else(bad);
        let word = |i: usize| f.get(i).copied().ok_or_else(bad);
        let form = |i: usize| -> Result<Shape, String> {
            let Some(s) = f.get(i) else { return Ok(FULL) };
            let v = s.split(',').map(|v| v.parse().ok()).collect::<Option<Vec<f64>>>().ok_or_else(bad)?;
            v.try_into().map_err(|_| bad())
        };
        match kind {
            "clock" => r.clock = Some(word(0)?.to_owned()),
            "hidden" => r.no_hidden = word(0)? == "omit",
            "only" => r.only = Some(word(0)?.to_owned()),
            "x" => {
                let (lang, family) = (word(0)?, word(2)?.replace('_', " "));
                r.faces.extend(word(1)?.chars().map(|c| ((lang.to_owned(), c), family.clone())));
            }
            "without" => r.without.push((word(0)?.replace('_', " "), f.get(1).copied().unwrap_or_default().to_owned())),
            "n" => {
                fonts.insert(word(0)?, word(1)?);
            }
            "w" | "c" | "k" => {
                let em = word(2)?.split(',').map(|w| w.parse().map_err(|_| bad())).collect::<Result<Vec<i16>, _>>()?;
                let chars: Vec<char> = word(1)?.chars().collect();
                if kind == "w" {
                    let font = (*fonts.get(word(0)?).ok_or_else(bad)?).to_owned();
                    r.widths.push(Widths { font, em: chars.into_iter().zip(em).collect(), syllables: Vec::new(), kern: Vec::new() });
                } else if kind == "c" {
                    r.widths.last_mut().ok_or_else(bad)?.syllables = word(1)?.split(',').map(str::to_owned).zip(em).collect();
                } else {
                    let pairs = chars.as_chunks::<2>().0.iter().copied();
                    // a pair met only in text with letter spacing, or spread over the line, has that for its kerning: no font
                    // of the corpus moves two letters a tenth of an em apart
                    r.widths.last_mut().ok_or_else(bad)?.kern = pairs.zip(em).filter(|(_, v)| *v < 100).collect();
                }
            }
            "page" => {
                let mut p = Page::new(num(0)?, num(1)?);
                if let Some(b) = f.get(2) {
                    p.back = (*b).to_owned();
                }
                r.pages.push(p);
            }
            _ => {
                let page = r.pages.last_mut().ok_or_else(bad)?;
                match kind {
                    "t" | "r" => {
                        let k = usize::from(kind == "r");
                        let text = word(k + 6)?.to_owned();
                        let slanted = word(k + 5)?
                            .split(',')
                            .filter_map(|n| fonts.get(n.split('*').next().unwrap_or(n)))
                            .any(|f| f.split_once(',').is_some_and(|(_, how)| how.contains("Italic")));
                        let paints = per_char(word(k + 4)?, text.chars().count());
                        let styles = per_char(word(k + 5)?, text.chars().count());
                        let styles =
                            styles.iter().map(|n| fonts.get(n.as_str()).map(|f| style(f))).collect::<Option<_>>().ok_or_else(bad)?;
                        let (angle, x, y, len) =
                            if k == 1 { (num(0)?, num(1)?, num(2)?, num(3)?) } else { (0.0, num(1)?, num(0)?, num(2)? - num(1)?) };
                        page.lines.push(Line {
                            angle,
                            x,
                            y,
                            len,
                            size: num(k + 3)?,
                            slanted,
                            paints,
                            styles,
                            text,
                            at: Vec::new(),
                            pieces: Vec::new(),
                            shapes: Vec::new(),
                        });
                    }
                    "m" => page.emoji.push([num(0)?, num(1)?, num(2)?, num(3)?]),
                    "e" => {
                        let l = page.lines.last_mut().ok_or_else(bad)?;
                        let (from, n) = (num(0)? as usize, num(1)? as usize);
                        if n == 0 || from + n > l.text.chars().count() {
                            return Err(bad());
                        }
                        l.pieces.push((from, n, num(2)?, num(3)?));
                    }
                    "a" => page.links.push(([num(0)?, num(1)?, num(2)?, num(3)?], word(4)?.to_owned())),
                    "f" | "s" | "i" | "F" | "S" | "I" => {
                        let b = [num(0)?, num(1)?, num(2)?, num(3)?];
                        let paint = word(4)?.to_owned();
                        let o = match kind {
                            "i" | "I" => Object { kind: Kind::Image, b, paint, width: 0.0, dash: false, shape: form(5)? },
                            "f" | "F" => Object { kind: Kind::Fill, b, paint, width: 0.0, dash: false, shape: form(5)? },
                            _ => {
                                let w = word(5)?;
                                let width = w.trim_end_matches('d').parse().map_err(|_| bad())?;
                                Object { kind: Kind::Stroke, b, paint, width, dash: w.ends_with('d'), shape: form(6)? }
                            }
                        };
                        if kind.starts_with(char::is_uppercase) {
                            page.lines.last_mut().ok_or_else(bad)?.shapes.push(o);
                        } else {
                            page.objects.push(o);
                        }
                    }
                    _ => return Err(bad()),
                }
            }
        }
    }
    Ok(r)
}

/// `value` or `value*count,…` as one value per character.
fn per_char(runs: &str, n: usize) -> Vec<String> {
    let mut out = Vec::new();
    for run in runs.split(',') {
        let (v, k) = run.split_once('*').map_or((run, n), |(v, k)| (v, k.parse().unwrap_or(0)));
        out.extend(std::iter::repeat_n(v.to_owned(), k));
    }
    out
}

/// A character that is drawn on a letter and takes no room (an accent, a vowel sign).
pub fn is_mark(c: char) -> bool {
    uo_text::bidi::bidi_class(u32::from(c)) == uo_text::bidi::BidiClass::NSM
}

/// A drawn glyph: the pen before and after it, from the top left.
#[derive(Debug, Clone)]
pub struct Glyph {
    pub at: (f64, f64),
    pub end: (f64, f64),
    pub size: f64,
    pub angle: f64,
    pub paint: String,
    pub style: u8,
    pub text: String,
    /// the rest of a cluster, whose first glyph has the text: the second half of the Thai am
    pub rest: bool,
}

/// An emoji, which is a picture in PowerPoint's file.
pub fn is_emoji(c: char) -> bool {
    matches!(c as u32, 0x2764 | 0x1F1E6..=0x1F6FF | 0x1F900..=0x1FAFF)
}

/// The text of a glyph as both sides write it (`norm` of the extractor).
pub fn norm(text: &str) -> String {
    let mut out = String::new();
    for ch in text.chars() {
        match ch as u32 {
            0x2022
            | 0x25AA
            | 0x25CF
            | 0x25E6
            | 0x25A0
            | 0x25A1
            | 0x2219
            | 0xB7
            | 0x27A2
            | 0x2713
            | 0x25C6
            | 0x2756
            | 0xA7
            | 0xF020..=0xF0FF => {
                out.push('\u{2022}');
            }
            0xAD | 0..=31 | 0x200B..=0x200F | 0x202A..=0x202E | 0x2066..=0x2069 | 0xFE00..=0xFE0F | 0xFEFF => {}
            _ if is_emoji(ch) => {}
            0x2010 | 0x2011 | 0x2212 => out.push('-'),
            c @ 0xFB00..=0xFB06 => out.push_str(["ff", "fi", "fl", "ffi", "ffl", "st", "st"][c as usize - 0xFB00]),
            0x85 => {}
            _ if is_js_space(ch) => {}
            _ => out.push(ch),
        }
    }
    out
}

/// A line being put together: `u` along the baseline, `v` across it.
struct Open {
    angle: f64,
    v: f64,
    u: (f64, f64),
    size: f64,
    /// the smallest size: how far off the baseline a glyph may be goes by it, for a bullet of four times the size of its text
    /// reaches over the next lines
    least: f64,
    glyphs: Vec<(f64, f64, Glyph)>,
    /// the glyph each one is read with
    base: Vec<usize>,
}

impl Open {
    /// A mark is read after the letter it is drawn on: the nearest of the ones drawn just before and just after it (`attach`
    /// of the extractor).
    fn attach(&mut self) {
        let (c, d) = turn(self.angle);
        let (n, mark) = (self.glyphs.len(), |i: usize| self.glyphs[i].2.text.chars().all(is_mark));
        let of = |i: usize| {
            if !mark(i) {
                return i;
            }
            let g = &self.glyphs[i];
            let from = |j: usize| {
                let (u, _, o) = &self.glyphs[j];
                let end = o.end.0 * c + o.end.1 * d;
                (max(max(min(*u, end) - g.0, g.0 - max(*u, end)), 0.1 * self.size), j)
            };
            let (before, after) = ((0..i).rev().find(|j| !mark(*j)).map(from), (i + 1..n).find(|j| !mark(*j)).map(from));
            let right = matches!(g.2.text.chars().next(), Some('\u{590}'..='\u{8ff}'));
            let near = if right { [after, before] } else { [before, after] };
            near.into_iter().flatten().min_by(|a, b| a.0.total_cmp(&b.0)).map_or(i, |x| x.1)
        };
        self.base = (0..n).map(of).collect();
    }

    /// Two pieces of one line: the same baseline, side by side and not over each other.
    fn joins(&self, o: &Open) -> bool {
        let size = min(self.size, o.size);
        let gap = max(self.u.0, o.u.0) - min(self.u.1, o.u.1);
        abs(self.angle - o.angle) < 0.05
            && abs(self.v - o.v) <= max(1.0, 0.3 * min(self.least, o.least))
            && (-0.3 * size..=1.5 * size).contains(&gap)
    }
}

/// The direction of a baseline at `a` degrees.
pub fn turn(a: f64) -> (f64, f64) {
    (cos(a * PI / 180.0), sin(a * PI / 180.0))
}

/// Whether the pen of a glyph is on the page.
fn on_page(g: &Glyph, w: f64, h: f64) -> bool {
    (-1.0..=w + 1.0).contains(&g.at.0) && (-1.0..=h + 1.0).contains(&g.at.1)
}

/// The room of the letters that [`group`] leaves out.
pub fn off_page(glyphs: &[Glyph], w: f64, h: f64) -> Vec<[f64; 4]> {
    let room = |g: &Glyph| {
        let (c, d) = turn(g.angle);
        // up to the accents and down to the tails, on both sides of the pen
        [(g.at, 1.0), (g.at, -0.3), (g.end, 1.0), (g.end, -0.3)].into_iter().fold(
            [f64::INFINITY, f64::INFINITY, f64::NEG_INFINITY, f64::NEG_INFINITY],
            |b, ((x, y), up)| {
                let (x, y) = (x + up * g.size * d, y - up * g.size * c);
                [min(b[0], x), min(b[1], y), max(b[2], x), max(b[3], y)]
            },
        )
    };
    glyphs.iter().filter(|g| !g.rest && !g.text.is_empty() && g.size >= 0.01 && !on_page(g, w, h)).map(room).collect()
}

/// Glyphs into lines: the ones near each other on a baseline, left to right (`lines` of the extractor).
pub fn group(glyphs: Vec<Glyph>, w: f64, h: f64) -> Vec<Line> {
    let mut open: Vec<Open> = Vec::new();
    for g in glyphs {
        let (x, y) = g.at;
        if g.rest {
            // it belongs to the glyph before it
            if let Some(l) = open.last_mut()
                && let Some((_, _, before)) = l.glyphs.last_mut()
                && max(abs(before.end.0 - x), abs(before.end.1 - y)) < 0.05 * g.size
            {
                let (c, d) = turn(l.angle);
                let u = g.end.0 * c + g.end.1 * d;
                before.end = g.end;
                l.u = (min(l.u.0, u), max(l.u.1, u));
            }
            continue;
        }
        if g.text.is_empty() || g.size < 0.01 || !on_page(&g, w, h) {
            continue;
        }
        let angle = if min(g.angle, 360.0 - g.angle) < 0.05 { 0.0 } else { g.angle };
        let (c, d) = turn(angle);
        let (u, v, eu) = (x * c + y * d, y * c - x * d, g.end.0 * c + g.end.1 * d);
        let near = open.last().is_some_and(|l| {
            abs(l.angle - angle) < 0.05
                && abs(l.v - v) <= max(1.0, 0.3 * min(l.least, g.size))
                && l.u.0 - 1.5 * g.size <= max(u, eu)
                && min(u, eu) <= l.u.1 + 1.5 * g.size
        });
        if !near {
            open.push(Open { angle, v, u: (u, eu), size: g.size, least: g.size, glyphs: Vec::new(), base: Vec::new() });
        }
        let Some(l) = open.last_mut() else { continue };
        // the outline of a glyph already there, or the same glyph again
        if l.glyphs.iter().any(|o| abs(o.0 - u) < 0.2 && abs(o.1 - v) < 0.2 && o.2.text == g.text) {
            continue;
        }
        l.u = (min(l.u.0, min(u, eu)), max(l.u.1, max(u, eu)));
        l.size = max(l.size, g.size);
        l.least = min(l.least, g.size);
        l.glyphs.push((u, v, g));
    }
    open.iter_mut().for_each(Open::attach);
    // the pieces of a line drawn out of order (the runs of a right-to-left line, an effect of some words)
    let mut i = 0;
    while i < open.len() {
        let Some(j) = (i + 1..open.len()).find(|j| open[i].joins(&open[*j])) else {
            i += 1;
            continue;
        };
        let o = open.remove(j);
        let l = &mut open[i];
        l.u = (min(l.u.0, o.u.0), max(l.u.1, o.u.1));
        l.size = max(l.size, o.size);
        l.least = min(l.least, o.least);
        l.base.extend(o.base.iter().map(|i| i + l.glyphs.len()));
        l.glyphs.extend(o.glyphs);
    }
    let line = |mut l: Open| {
        let place = |(i, b): (usize, &usize)| (uo_jsnum::math::round(l.glyphs[*b].0 * 100.0) as i64, *b, *b != i, i);
        let mut order: Vec<_> = l.base.iter().enumerate().map(place).collect();
        order.sort_unstable();
        l.glyphs = order.iter().map(|o| l.glyphs[o.3].clone()).collect();
        let (c, d) = turn(l.angle);
        let chars = |g: &Glyph| g.text.chars().count();
        let paints = l.glyphs.iter().flat_map(|g| std::iter::repeat_n(g.2.paint.clone(), chars(&g.2))).collect();
        let styles = l.glyphs.iter().flat_map(|g| std::iter::repeat_n(g.2.style, chars(&g.2))).collect();
        let at = l.glyphs.iter().flat_map(|(u, _, g)| {
            let end = g.end.0 * c + g.end.1 * d;
            std::iter::repeat_n((min(*u, end), max(*u, end)), chars(g))
        });
        Line {
            angle: l.angle,
            x: l.u.0 * c - l.v * d,
            y: l.u.0 * d + l.v * c,
            len: l.u.1 - l.u.0,
            size: l.size,
            slanted: false,
            paints,
            styles,
            at: at.collect(),
            pieces: Vec::new(),
            shapes: Vec::new(),
            text: l.glyphs.iter().map(|g| g.2.text.as_str()).collect(),
        }
    };
    open.into_iter().map(line).collect()
}
