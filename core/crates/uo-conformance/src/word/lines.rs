//! The lines of text of our pages, read from the display list the way `tools/conformance/word-extract.py` reads them from
//! Word's PDF, and the comparison of the two. What neither cuts into lines in the same way is compared where it is
//! ([`SideBySide`]).

use uo_docx_layout::Layout;
use uo_fonts::outline::OutlineCmd;
use uo_jsnum::math as jm;
use uo_render::Item;
use uo_render::types::RunFlags;

use crate::office::{self, Look, Rotated, apart};

#[derive(Clone, Debug, PartialEq)]
pub struct Line {
    /// the baseline
    pub y: f64,
    pub x0: f64,
    /// the end of the ink of the last character
    pub x1: f64,
    /// of the largest character
    pub size: f64,
    pub text: String,
    /// the origin of each character of `text`
    pub xs: Vec<f64>,
    /// the baseline of each one
    pub ys: Vec<f64>,
    /// the size of each one (of Word's only the largest of a line is known, `size`)
    pub sizes: Vec<f64>,
    /// the look of each one; none when Word's record does not have them
    pub looks: Vec<Look>,
    /// of a header or a footer (not known of Word's)
    pub margin: bool,
    /// outside the clip in force: in the PDF, if at all, but not on the page
    pub hidden: bool,
}

/// The lines of a page.
#[derive(Clone, Debug, Default)]
pub struct Page {
    pub lines: Vec<Line>,
    pub rotated: Vec<Rotated>,
}

/// `_norm_char` of `pdftext.py`; `symbol`: the character is of a symbol font.
fn norm_char(cp: u32, symbol: bool) -> String {
    const BULLETS: [u32; 20] = [
        0x2022, 0x25aa, 0x25cf, 0x25e6, 0x2023, 0x2043, 0x25a0, 0x25a1, 0x2219, 0x00b7, 0x27a2, 0x2713, 0x2714, 0x25c6, 0x25c7, 0x2756,
        0x00a7, 0x2192, 0x27a4, 0x26ab,
    ];
    if symbol || BULLETS.contains(&cp) || (0xf020..=0xf0ff).contains(&cp) {
        return "•".into();
    }
    match cp {
        0xa0 | 0x2007 | 0x202f => " ".into(),
        0xad => String::new(),
        0x2010..=0x2014 | 0x2212 => "-".into(),
        0x2018 | 0x2019 | 0x201a | 0x2032 => "'".into(),
        0x201c | 0x201d | 0x201e | 0x2033 => "\"".into(),
        0x2026 => "...".into(),
        0xfb01 => "fi".into(),
        0xfb02 => "fl".into(),
        _ => char::from_u32(cp).map(String::from).unwrap_or_default(),
    }
}

/// Text as the extraction writes it, for the words of a record that is not a PDF.
pub fn squash(text: &str) -> String {
    text.chars().filter(|c| !uo_jsnum::text::is_js_space(*c)).map(|c| norm_char(u32::from(c), false)).collect()
}

/// Two decimals, as the extraction rounds.
fn r2(v: f64) -> f64 {
    jm::round(v * 100.0) / 100.0
}

pub type Matrix = [f64; 6];
pub const IDENTITY: Matrix = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0];

pub fn multiply(m: &Matrix, n: &Matrix) -> Matrix {
    [
        m[0] * n[0] + m[2] * n[1],
        m[1] * n[0] + m[3] * n[1],
        m[0] * n[2] + m[2] * n[3],
        m[1] * n[2] + m[3] * n[3],
        m[0] * n[4] + m[2] * n[5] + m[4],
        m[1] * n[4] + m[3] * n[5] + m[5],
    ]
}

/// The point in points of the page (the display list is in twips).
pub fn apply(m: &Matrix, x: f64, y: f64) -> (f64, f64) {
    ((m[0] * x + m[2] * y + m[4]) / 20.0, (m[1] * x + m[3] * y + m[5]) / 20.0)
}

/// The degrees of a matrix, 0 to 359.
fn degrees(m: &Matrix) -> f64 {
    let d = jm::round(jm::atan2(m[1], m[0]) * 180.0 / std::f64::consts::PI);
    if d < 0.0 { d + 360.0 } else { d }
}

/// The transform in force at each item.
pub struct Transforms {
    stack: Vec<Matrix>,
    pub now: Matrix,
}

impl Transforms {
    pub fn new() -> Transforms {
        Transforms { stack: Vec::new(), now: IDENTITY }
    }

    /// Takes a push or a pop; false for any other item.
    pub fn take(&mut self, item: &Item) -> bool {
        match item {
            Item::XformPush { m } => {
                self.stack.push(self.now);
                self.now = multiply(&self.now, m.as_deref().unwrap_or(&IDENTITY));
            }
            Item::XformPop => self.now = self.stack.pop().unwrap_or(IDENTITY),
            _ => return false,
        }
        true
    }
}

/// The lines of our pages. `split`: rotated text apart, as in a record that has some (`v`).
pub fn ours(layout: &Layout, split: bool) -> Vec<Page> {
    layout.pages.iter().map(|p| page(layout, &p.page, split, p.hf_items.map_or(0, |n| n as usize))).collect()
}

/// `margins`: how many of the first items are the header and the footer.
fn page(layout: &Layout, page: &uo_render::Page, split: bool, margins: usize) -> Page {
    let cols = &page.list.glyphs;
    let mut out = Page::default();
    // the code of the last character of each line and the ends of the ink of its characters; the origin of the character
    // before (a ligature is several at one)
    let mut last_cp: Vec<u32> = Vec::new();
    let mut inks: Vec<Vec<f64>> = Vec::new();
    let mut ink = Ink::default();
    let mut before: Option<f64> = None;
    let mut open = false;
    let mut at = Transforms::new();
    // top and bottom of the clips
    let mut clips: Vec<(f64, f64)> = Vec::new();
    for (index, item) in page.list.items.iter().enumerate() {
        if at.take(item) {
            continue;
        }
        let margin = index < margins;
        match item {
            Item::ClipPush { y, h, .. } => clips.push(match (y.get(), h.get()) {
                (Some(y), Some(h)) => (apply(&at.now, 0.0, y).1, apply(&at.now, 0.0, y + h).1),
                _ => (f64::NEG_INFINITY, f64::INFINITY),
            }),
            Item::ClipPop => drop(clips.pop()),
            _ => {}
        }
        let Item::Glyphs { face, size_pt, y, glyphs, flags, color, run } = item else { continue };
        // outlines (WordArt, translucent text, colour emoji) are not text in a PDF, Word's either
        if flags.has(RunFlags::AS_PATH) {
            continue;
        }
        let res = layout.resources.faces.get(face.index());
        let family = res.map(|f| String::from_utf16_lossy(layout.resources.symbols.get(f.family))).unwrap_or_default();
        let symbol = super::fonts::is_symbol(&family);
        let font = res.and_then(|f| f.face.as_ref());
        let lower = uo_jsnum::text::to_lowercase(&family);
        // the signs of Segoe UI Emoji are such outlines, in Word and in ours; what stands in for it here has no colours
        let emoji = lower == "segoe ui emoji" && !font.is_some_and(uo_fonts::Face::has_color_glyphs);
        let look = Look {
            // (the record has it of the name of the font, and these have it in every style)
            bold: res.is_some_and(|f| f.bold)
                || ["semibold", "black"].iter().any(|s| lower.ends_with(s))
                || flags.has(RunFlags::SYNTH_BOLD),
            italic: res.is_some_and(|f| f.italic) || flags.has(RunFlags::SYNTH_ITALIC),
            colour: colour(layout, *color).unwrap_or_default(),
        };
        let wide = page.list.run(*run).and_then(|r| r.scale_x.get()).unwrap_or(1.0);
        let angle = degrees(&at.now);
        // the size as Word's PDF has it, in steps of 0.12 pt; on the page, the text of a metafile is scaled
        let size = jm::round(*size_pt / 0.12) * 0.12;
        let scale = (at.now[2] * at.now[2] + at.now[3] * at.now[3]).sqrt();
        let seen = if (scale - 1.0).abs() > 0.001 { *size_pt * scale } else { size };
        let tol = jm::max(1.0, 0.3 * size);
        let start = glyphs.start as usize;
        for k in start..start + glyphs.len as usize {
            let cp = cols.cp[k];
            let ch = norm_char(cp, symbol);
            // beyond the BMP pdfium answers surrogates, which the extraction drops
            if ch.is_empty() || ch.chars().all(uo_jsnum::text::is_js_space) || cp > 0xffff || (emoji && cp > 0x2000) {
                continue;
            }
            let (x, y) = apply(&at.now, cols.x[k], *y);
            if split && angle != 0.0 {
                match out.rotated.last_mut() {
                    Some(l) if l.angle == angle && (x - l.x).abs() <= tol => {
                        l.looks.extend(ch.chars().map(|_| look));
                        l.text.push_str(&ch);
                        l.y0 = jm::min(l.y0, y);
                        l.y1 = jm::max(l.y1, y);
                    }
                    _ => {
                        let looks = vec![look; ch.chars().count()];
                        out.rotated.push(Rotated { x, y0: y, y1: y, angle, size: seen, text: ch, looks });
                    }
                }
                continue;
            }
            let gid = cols.gid.get(k).copied().filter(|g| *g != uo_render::NO_GID).or_else(|| font.map(|f| f.glyph_id(cp)));
            let em = font.map_or(1.0, |f| *size_pt / f64::from(units(f)));
            let advance = font.zip(gid).map_or(0.5 * size, |(f, g)| f64::from(f.advance_width(g)) * em);
            let right = x + jm::max(1.0, advance);
            // the ink of the font Word drew with, not of its twin
            let own = res.and_then(|f| super::fonts::ink_end(&family, f.bold, f.italic, cp)).map(|e| e * *size_pt);
            let end = own.or_else(|| font.zip(gid).and_then(|(f, g)| ink.end(face.index(), f, g)).map(|e| e * em));
            let end = end.map_or(right, |e| jm::max(x, x + e * wide));
            let hidden = clips.iter().any(|(top, bottom)| y + tol < *top || y - *size_pt > *bottom);
            let ligature = before.is_some_and(|b| (x - b).abs() < 0.01);
            before = Some(x);
            match out.lines.last_mut() {
                Some(l) if open && l.margin == margin && (y - l.y).abs() <= tol && (ligature || x >= l.x1 - tol * 2.0) => {
                    l.xs.extend(ch.chars().map(|_| x));
                    l.ys.extend(ch.chars().map(|_| y));
                    l.sizes.extend(ch.chars().map(|_| seen));
                    l.looks.extend(ch.chars().map(|_| look));
                    l.text.push_str(&ch);
                    l.x1 = jm::max(l.x1, right);
                    l.size = jm::max(l.size, seen);
                    if let Some(i) = inks.last_mut() {
                        i.extend(ch.chars().map(|_| end));
                    }
                    l.hidden &= hidden;
                    if let Some(c) = last_cp.last_mut() {
                        *c = cp;
                    }
                }
                _ => {
                    let n = ch.chars().count();
                    let (xs, ys, sizes, looks) = (vec![x; n], vec![y; n], vec![seen; n], vec![look; n]);
                    out.lines.push(Line { y, x0: x, x1: right, size: seen, text: ch, xs, ys, sizes, looks, margin, hidden });
                    inks.push(vec![end; n]);
                    last_cp.push(cp);
                    open = true;
                }
            }
        }
    }
    // pdfium drops the hyphen that ends a line after a letter when the next line starts with a letter or a digit
    for k in 0..out.lines.len().saturating_sub(1) {
        let next = out.lines[k + 1].text.chars().next().is_some_and(|c| c.is_alphabetic() || c.is_ascii_digit());
        let l = &mut out.lines[k];
        let after_letter = l.text.chars().rev().nth(1).is_some_and(char::is_alphabetic);
        if last_cp[k] == 0x2d && l.text.ends_with('-') && after_letter && next {
            l.text.pop();
            l.xs.pop();
            l.ys.pop();
            l.sizes.pop();
            l.looks.pop();
            inks[k].pop();
        }
    }
    for (l, ink) in out.lines.iter_mut().zip(&inks) {
        l.text = uo_text::nfc::nfc_str(&l.text).into_owned();
        l.x1 = ink.iter().copied().fold(l.x0, jm::max);
        (l.y, l.x0, l.x1) = (r2(l.y), r2(l.x0), r2(l.x1));
    }
    out
}

/// The right end of the ink of the glyphs, in units of the face (none: a glyph without ink).
#[derive(Default)]
struct Ink(std::collections::HashMap<(usize, u32), Option<f64>>);

impl Ink {
    fn end(&mut self, face: usize, f: &uo_fonts::Face, gid: u32) -> Option<f64> {
        *self.0.entry((face, gid)).or_insert_with(|| {
            let outline = f.glyph_outline(gid)?;
            let ends = outline.iter().filter_map(|c| match c {
                OutlineCmd::M { x, .. } | OutlineCmd::L { x, .. } | OutlineCmd::Q { x, .. } => Some(*x),
                OutlineCmd::Z => None,
            });
            ends.reduce(jm::max)
        })
    }
}

/// `RRGGBB` of the display list (none: `auto` and the like).
pub fn colour(layout: &Layout, c: uo_render::Sym) -> Option<office::Rgb> {
    office::rgb(&String::from_utf16_lossy(layout.resources.symbols.get(c)))
}

/// The em of a face.
fn units(f: &uo_fonts::Face) -> u16 {
    f.metrics().units_per_em.max(1)
}

/// Word's lines.
pub fn words(pages: Vec<office::Page>) -> Vec<Page> {
    let line = |l: office::Line| Line {
        y: l.y,
        x0: l.x0,
        x1: l.x1,
        size: l.size,
        text: l.text.replace('⚫', "•"),
        looks: l.looks,
        xs: Vec::new(),
        ys: Vec::new(),
        sizes: Vec::new(),
        margin: false,
        hidden: false,
    };
    pages.into_iter().map(|p| Page { lines: p.lines.into_iter().map(line).collect(), rotated: p.rotated }).collect()
}

/// Tab leaders collapse to three: a line with another number of them is the same line ([`Diff::leaders`]).
fn collapse(t: &str) -> String {
    let mut run = Run::default();
    t.chars().filter(|c| run.keeps(*c)).collect()
}

/// The characters equal to the one before.
#[derive(Default)]
struct Run(char, usize);

impl Run {
    fn keeps(&mut self, c: char) -> bool {
        *self = Run(c, if c == self.0 { self.1 + 1 } else { 1 });
        self.1 <= 3 || !matches!(c, '.' | '_' | '-' | '·' | '•')
    }
}

/// What is beyond a tolerance: how many, the largest, and the sum with a cap for each, so that a line that goes off is
/// seen next to one that is further off already.
#[derive(Debug, Default, Clone, Copy, PartialEq)]
pub struct Beyond {
    pub n: usize,
    pub max: f64,
    pub sum: f64,
}

impl Beyond {
    /// A line of a page is not further than this.
    const CAP: f64 = 100.0;

    pub fn take(&mut self, by: f64, tolerance: f64) {
        if by > tolerance {
            self.n += 1;
            self.max = jm::max(self.max, by);
            self.sum += jm::min(by, Self::CAP);
        }
    }

    /// `key` (the largest), `key-n` and `key-sum`; the last two only of several.
    pub fn record(&self, key: &str, out: &mut crate::Outcome) {
        out.add(key, self.max);
        if self.n > 1 {
            out.add(format!("{key}-n"), self.n as f64);
            out.add(format!("{key}-sum"), self.sum);
        }
    }
}

/// The distances of the lines.
#[derive(Debug, Default)]
pub struct Diff {
    /// lines of Word we do not have, and lines of ours Word does not have
    pub missing: usize,
    pub extra: usize,
    /// lines on another page, by how many pages
    pub moved: usize,
    /// lines with another number of leader characters before a tab stop
    pub leaders: usize,
    pub dy: Beyond,
    pub dx: Beyond,
    /// the end of the lines
    pub end: Beyond,
    pub size: Beyond,
    /// characters that are bold or italic on one side only
    pub style: usize,
    /// characters of another colour: 1 each, and up to 1 more by how far it is
    pub colour: f64,
    pub note: Option<String>,
}

impl Diff {
    /// The looks of the characters of a line that is the same on both sides.
    fn looks(&mut self, word: &[Look], ours: &[Look], text: &str, page: usize) {
        if word.is_empty() || word.len() != ours.len() {
            return;
        }
        for (k, (w, o)) in word.iter().zip(ours).enumerate() {
            let style = (w.bold, w.italic) != (o.bold, o.italic);
            let off = apart(w.colour, o.colour);
            self.style += usize::from(style);
            if off > super::TINT {
                self.colour += 1.0 + f64::from(off) / 255.0;
            }
            if style || off > super::TINT {
                self.note.get_or_insert_with(|| format!("p{} \"{text}\" character {}: {o:?} (Word {w:?})", page + 1, k + 1));
            }
        }
    }
}

/// The pairs of equal items, in order (the longest common subsequence). Of two texts too different and too long for the
/// table, only the common ends are paired.
fn pairs<T: PartialEq>(a: &[T], b: &[T]) -> Vec<(usize, usize)> {
    const TABLE: usize = 1 << 25;
    // the common ends are most of the document: only the middle needs the table
    let head = a.iter().zip(b).take_while(|(x, y)| x == y).count();
    let tail = a[head..].iter().rev().zip(b[head..].iter().rev()).take_while(|(x, y)| x == y).count();
    let (ma, mb) = (&a[head..a.len() - tail], &b[head..b.len() - tail]);
    let (n, m) = (ma.len(), mb.len());
    let (n, m) = if n * m > TABLE { (0, 0) } else { (n, m) };
    let mut dp = vec![vec![0u32; m + 1]; n + 1];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            dp[i][j] = if ma[i] == mb[j] { dp[i + 1][j + 1] + 1 } else { dp[i + 1][j].max(dp[i][j + 1]) };
        }
    }
    let mut out: Vec<(usize, usize)> = (0..head).map(|k| (k, k)).collect();
    let (mut i, mut j) = (0, 0);
    while i < n && j < m {
        if ma[i] == mb[j] {
            out.push((head + i, head + j));
            (i, j) = (i + 1, j + 1);
        } else if dp[i + 1][j] >= dp[i][j + 1] {
            i += 1;
        } else {
            j += 1;
        }
    }
    out.extend((0..tail).map(|k| (a.len() - tail + k, b.len() - tail + k)));
    out
}

/// A line of the document: its page, the line, its text with the leaders collapsed.
struct Flat<'a>(usize, &'a Line, String);

fn flat(pages: &[Page]) -> Vec<Flat<'_>> {
    pages.iter().enumerate().flat_map(|(i, p)| p.lines.iter().map(move |l| Flat(i, l, collapse(&l.text)))).collect()
}

/// Lines of the two sides that are the same text at the same height, cut in other places. A line of the extraction is what
/// the PDF writes one after the other, so the text beside a table goes on a line of the table when Word writes it next, and
/// a line number, or a superscript as high as the limit of the extraction, does not.
struct SideBySide {
    word: Vec<usize>,
    ours: Vec<usize>,
}

/// The groups of the lines without a partner ([`SideBySide`]), each from left to right.
fn side_by_side(w: &[Flat<'_>], used_w: &[bool], o: &[Flat<'_>], used_o: &[bool]) -> Vec<SideBySide> {
    let free = |f: &[Flat<'_>], used: &[bool]| (0..f.len()).filter(|&k| !used[k]).collect::<Vec<_>>();
    let (free_w, mut free_o) = (free(w, used_w), free(o, used_o));
    let mut taken = vec![false; w.len()];
    let mut out = Vec::new();
    // the tolerance of the extraction for the characters of one line, and a little: what is at it is on one side of it in
    // Word's and on the other in ours
    let near = |a: &Flat<'_>, b: &Flat<'_>| a.0 == b.0 && (a.1.y - b.1.y).abs() <= jm::max(1.0, 0.3 * jm::max(a.1.size, b.1.size)) + 0.5;
    for &a in &free_w {
        if taken[a] {
            continue;
        }
        let mut g = SideBySide { word: vec![a], ours: Vec::new() };
        let text = |f: &[Flat<'_>], of: &[usize]| of.iter().map(|&k| f[k].1.text.as_str()).collect::<String>();
        // the lines at the height of one of the group, until the two sides say the same or there are no more
        loop {
            let size = (g.word.len(), g.ours.len());
            let more = free_o.iter().copied().filter(|&b| !g.ours.contains(&b) && g.word.iter().any(|&k| near(&w[k], &o[b])));
            let more: Vec<usize> = more.collect();
            g.ours.extend(more);
            g.ours.sort_by(|&a, &b| o[a].1.x0.total_cmp(&o[b].1.x0));
            if text(w, &g.word) == text(o, &g.ours) {
                g.word.iter().for_each(|&k| taken[k] = true);
                free_o.retain(|k| !g.ours.contains(k));
                out.push(g);
                break;
            }
            let more = free_w.iter().copied().filter(|b| !taken[*b] && !g.word.contains(b));
            let more: Vec<usize> = more.filter(|&b| g.ours.iter().any(|&k| near(&w[b], &o[k]))).collect();
            g.word.extend(more);
            g.word.sort_by(|&a, &b| w[a].1.x0.total_cmp(&w[b].1.x0));
            if size == (g.word.len(), g.ours.len()) {
                break;
            }
        }
    }
    out
}

/// Compares such lines: where each of Word's starts, the end of the last one, the largest size and the looks.
fn compare_joined(g: &SideBySide, w: &[Flat<'_>], o: &[Flat<'_>], d: &mut Diff) -> Option<String> {
    // (a letter with its accent is one character of the text and may be two of the places)
    let ours: Vec<(f64, f64)> = g.ours.iter().flat_map(|&k| o[k].1.xs.iter().copied().zip(o[k].1.ys.iter().copied())).collect();
    let (mut at, mut note) = (0, None);
    for &k in &g.word {
        let l = w[k].1;
        if let Some(&(x, y)) = ours.get(at) {
            let (dy, dx) = (r2((l.y - y).abs()), r2((l.x0 - x).abs()));
            d.dy.take(dy, super::DY);
            d.dx.take(dx, super::DX);
            if note.is_none() && (dy > super::DY || dx > super::DX) {
                note = Some(format!("\"{}\" p{} y {y:.2} x {x:.2} (Word y {:.2} x {:.2})", l.text, w[k].0 + 1, l.y, l.x0));
            }
        }
        at += l.text.chars().count();
    }
    let most = |f: &[Flat<'_>], of: &[usize], v: fn(&Line) -> f64| of.iter().map(|&k| v(f[k].1)).fold(0.0, jm::max);
    d.size.take(r2((most(w, &g.word, |l| l.size) - most(o, &g.ours, |l| l.size)).abs()), super::SIZE);
    d.end.take(r2((most(w, &g.word, |l| l.x1) - most(o, &g.ours, |l| l.x1)).abs()), super::END);
    let looks = |f: &[Flat<'_>], of: &[usize]| of.iter().flat_map(|&k| f[k].1.looks.iter().copied()).collect::<Vec<_>>();
    d.looks(&looks(w, &g.word), &looks(o, &g.ours), "", w[g.word[0]].0);
    note
}

/// Compares the lines of text.
pub fn compare(word: &[Page], ours: &[Page]) -> Diff {
    let (w, o) = (flat(word), flat(ours));
    let texts = |f: &[Flat<'_>]| f.iter().map(|x| x.2.clone()).collect::<Vec<_>>();
    let mut found = pairs(&texts(&w), &texts(&o));
    // the same text at the same place is the same line, wherever the PDF writes it (Word writes the notes of a page of
    // columns between the columns, a line number before or after its line)
    let (mut used_w, mut used_o) = (vec![false; w.len()], vec![false; o.len()]);
    for &(a, b) in &found {
        (used_w[a], used_o[b]) = (true, true);
    }
    for a in 0..w.len() {
        if used_w[a] {
            continue;
        }
        let same = |b: usize| {
            !used_o[b]
                && w[a].0 == o[b].0
                && w[a].2 == o[b].2
                && (w[a].1.y - o[b].1.y).abs() <= super::DY
                && (w[a].1.x0 - o[b].1.x0).abs() <= super::DX
        };
        if let Some(b) = (0..o.len()).find(|&b| same(b)) {
            (used_w[a], used_o[b]) = (true, true);
            found.push((a, b));
        }
    }
    let mut d = Diff::default();
    let mut joined = None;
    for group in side_by_side(&w, &used_w, &o, &used_o) {
        let note = compare_joined(&group, &w, &o, &mut d);
        joined = joined.or(note);
        group.word.iter().for_each(|&a| used_w[a] = true);
        group.ours.iter().for_each(|&b| used_o[b] = true);
    }
    // what the clip hides is on neither page
    for (u, l) in used_o.iter_mut().zip(&o) {
        *u |= l.1.hidden;
    }
    d.missing = used_w.iter().filter(|u| !**u).count();
    d.extra = used_o.iter().filter(|u| !**u).count();
    let at = |f: &Flat<'_>| format!("p{} y {:.2} x {:.2}", f.0 + 1, f.1.y, f.1.x0);
    let (mut first, mut end) = (None, None);
    for &(a, b) in &found {
        let (l, m) = (&w[a], &o[b]);
        let (dy, dx) = (r2((l.1.y - m.1.y).abs()), r2((l.1.x0 - m.1.x0).abs()));
        d.leaders += usize::from(l.1.text != m.1.text);
        d.size.take(r2((l.1.size - m.1.size).abs()), super::SIZE);
        if l.0 == m.0 {
            d.dy.take(dy, super::DY);
            d.dx.take(dx, super::DX);
            if l.1.text == m.1.text {
                let by = r2((m.1.x1 - l.1.x1).abs());
                d.end.take(by, super::END);
                if by > super::END && end.is_none() {
                    end = Some(format!("\"{}\" {} ends at {:.2} (Word {:.2})", l.2, at(m), m.1.x1, l.1.x1));
                }
            }
        } else {
            d.moved += l.0.abs_diff(m.0);
        }
        d.looks(&l.1.looks, &m.1.looks, &l.2, m.0);
        if first.is_none() && (l.0 != m.0 || dy > super::DY || dx > super::DX || l.1.text != m.1.text) {
            first = Some(format!("\"{}\" {} (Word {})", l.2, at(m), at(l)));
        }
    }
    let missing = used_w.iter().position(|u| !u).map(|k| format!("Word's \"{}\" {}", w[k].2, at(&w[k])));
    let extra = used_o.iter().position(|u| !u).map(|k| format!("our \"{}\" {}", o[k].2, at(&o[k])));
    d.note = missing.or(extra).or(joined).or(first).or(end).or(d.note);
    d
}

/// Compares the rotated lines: how many are missing or extra, the distances of the others, and their looks (in `d`).
pub fn compare_rotated(word: &[Page], ours: &[Page], d: &mut Diff) -> (usize, Beyond, Option<String>) {
    let (mut off, mut far, mut note) = (0, Beyond::default(), None);
    for i in 0..word.len().max(ours.len()) {
        let none = Vec::new();
        let mut left: Vec<&Rotated> = ours.get(i).map_or(&none, |p| &p.rotated).iter().collect();
        for w in word.get(i).map_or(&none, |p| &p.rotated) {
            // where the line starts: the lower end of one that runs up
            let start = |l: &Rotated| if l.angle == 270.0 { l.y1 } else { l.y0 };
            let far_of = |l: &Rotated| r2(jm::max((l.x - w.x).abs(), (start(l) - start(w)).abs()));
            let same = left.iter().enumerate().filter(|(_, l)| l.text == w.text && l.angle == w.angle);
            let near = same.map(|(k, l)| (k, far_of(l))).min_by(|a, b| a.1.total_cmp(&b.1));
            if let Some((k, by)) = near {
                far.take(by, super::DX);
                let o = left.remove(k);
                d.size.take(r2((o.size - w.size).abs()), super::SIZE);
                d.looks(&w.looks, &o.looks, &w.text, i);
            } else {
                off += 1;
                note.get_or_insert_with(|| format!("p{} {}° x {:.2} \"{}\"", i + 1, w.angle, w.x, w.text));
            }
        }
        off += left.len();
        if let Some(l) = left.first() {
            note.get_or_insert_with(|| format!("our p{} {}° x {:.2} \"{}\"", i + 1, l.angle, l.x, l.text));
        }
    }
    (off, far, note)
}

/// The text of a document as one sequence, for a comparison that the breaks of the lines and the pages do not change.
#[derive(Default)]
struct Sequence {
    chars: Vec<char>,
    looks: Vec<Look>,
    /// of ours the size of each character; of Word's that of its line
    sizes: Vec<f64>,
    /// the baseline and the x of each character; of Word's only where a line starts
    at: Vec<Option<(usize, f64, f64)>>,
    /// where the lines start
    starts: Vec<usize>,
}

/// The text of a header or a footer, whatever the number of the page.
fn template(text: &str) -> String {
    let mut out = String::new();
    for c in collapse(text).chars() {
        if !c.is_ascii_digit() {
            out.push(c);
        } else if !out.ends_with('#') {
            out.push('#');
        }
    }
    out
}

/// The lines of `pages` without those of the headers and the footers, and without the hyphens, which hang on the breaks.
fn sequence(pages: &[Page], margins: &std::collections::BTreeSet<String>) -> Sequence {
    let mut s = Sequence::default();
    let mut run = Run::default();
    for (i, p) in pages.iter().enumerate() {
        for l in p.lines.iter().filter(|l| !l.hidden && !l.margin && !margins.contains(&template(&l.text))) {
            s.starts.push(s.chars.len());
            for (k, c) in l.text.chars().enumerate() {
                if run.keeps(c) && c != '-' {
                    s.chars.push(c);
                    s.looks.extend(l.looks.get(k));
                    s.sizes.push(l.sizes.get(k).copied().unwrap_or(l.size));
                    s.at.push(l.xs.get(k).copied().or_else(|| (k == 0).then_some(l.x0)).map(|x| (i, l.y, x)));
                }
            }
        }
    }
    // a text that turns is after the others, as in no order of the page
    for p in pages {
        for l in p.rotated.iter().filter(|l| !margins.contains(&template(&l.text))) {
            s.starts.push(s.chars.len());
            s.chars.extend(l.text.chars().filter(|c| *c != '-'));
            let n = s.chars.len();
            s.looks.extend(l.text.chars().zip(&l.looks).filter(|(c, _)| *c != '-').map(|(_, k)| *k));
            s.sizes.resize(n, l.size);
            s.at.resize(n, None);
        }
    }
    s
}

/// The distances of a document whose lines break at other places.
#[derive(Debug, Default)]
pub struct Free {
    /// characters of the whole document that only one side has at their place
    pub sequence: usize,
    /// lines of the headers and the footers that only one side has
    pub margins: usize,
    /// lines that start at a place no font changes, and not at Word's
    pub starts: Beyond,
    pub dy: Beyond,
}

/// Compares what no font changes of the lines. `ours`: the layouts with the missing fonts as three different ones, the
/// first to compare; where they put a character at one place, that place is not of the font.
pub fn compare_free(word: &[Page], ours: &[Vec<Page>], d: &mut Diff) -> Free {
    let mut out = Free::default();
    let base = &ours[0];
    let margins: std::collections::BTreeSet<String> =
        base.iter().flat_map(|p| &p.lines).filter(|l| l.margin && !l.hidden).map(|l| template(&l.text)).collect();
    let theirs: std::collections::BTreeSet<String> = word.iter().flat_map(|p| &p.lines).map(|l| template(&l.text)).collect();
    for lost in margins.difference(&theirs) {
        out.margins += 1;
        d.note.get_or_insert_with(|| format!("our header or footer \"{lost}\""));
    }
    let w = sequence(word, &margins);
    let all: Vec<Sequence> = ours.iter().map(|o| sequence(o, &margins)).collect();
    let o = &all[0];
    let same = pairs(&w.chars, &o.chars);
    out.sequence = w.chars.len() + o.chars.len() - 2 * same.len();
    if out.sequence > 0 {
        let at = w.chars.iter().zip(&o.chars).take_while(|(a, b)| a == b).count();
        let from = |t: &[char]| t.iter().skip(at).take(20).collect::<String>();
        d.note.get_or_insert_with(|| format!("character {}: \"{}\" (Word \"{}\")", at + 1, from(&o.chars), from(&w.chars)));
    }
    let (a, b): (Vec<Look>, Vec<Look>) = same.iter().filter_map(|&(a, b)| Some((*w.looks.get(a)?, *o.looks.get(b)?))).unzip();
    d.looks(&a, &b, "", 0);
    let mut partner = vec![None; w.chars.len()];
    for &(a, b) in &same {
        partner[a] = Some(b);
    }
    // the size of a line of Word's is that of its largest character
    for (k, &from) in w.starts.iter().enumerate() {
        let to = w.starts.get(k + 1).copied().unwrap_or(w.chars.len());
        let line: Option<Vec<f64>> = partner[from..to].iter().map(|b| b.map(|b| o.sizes[b])).collect();
        if let Some(size) = line.and_then(|l| l.into_iter().reduce(jm::max)) {
            let by = r2((size - w.sizes[from]).abs());
            d.size.take(by, super::SIZE);
            if by > super::SIZE {
                let text: String = w.chars[from..to].iter().take(20).collect();
                d.note.get_or_insert_with(|| format!("\"{text}\" has {size:.2} pt (Word {:.2})", w.sizes[from]));
            }
        }
    }
    if all.iter().any(|s| s.chars != o.chars) {
        return out;
    }
    for &from in &w.starts {
        let (Some(Some((page, y, x))), Some(Some(b))) = (w.at.get(from), partner.get(from)) else { continue };
        let Some(places) = all.iter().map(|s| s.at[*b]).collect::<Option<Vec<_>>>() else { continue };
        let one = |of: fn(&(usize, f64, f64)) -> f64| places.iter().all(|p| (of(p) - of(&places[0])).abs() < 0.05).then(|| of(&places[0]));
        let mut far = |ours: Option<f64>, word: f64, tolerance: f64, what: &str, into: &mut Beyond| {
            let Some(ours) = ours else { return };
            let by = r2((ours - word).abs());
            into.take(by, tolerance);
            if by > tolerance {
                let text: String = w.chars[from..].iter().take(20).collect();
                d.note.get_or_insert_with(|| format!("\"{text}\" starts at {what} {ours:.2} (Word {word:.2})"));
            }
        };
        far(one(|p| p.2), *x, super::DX, "x", &mut out.starts);
        if places.iter().all(|p| p.0 == *page) {
            far(one(|p| p.1), *y, super::DY, "y", &mut out.dy);
        }
    }
    out
}

/// Prints both sides (`W` Word, `O` ours).
pub fn dump(word: &[Page], ours: &[Page]) {
    for i in 0..word.len().max(ours.len()) {
        for (who, pages) in [("W", word), ("O", ours)] {
            if let Some(p) = pages.get(i) {
                for l in &p.lines {
                    println!("{who} p{} {:7.2} {:7.2}–{:7.2} {}", i + 1, l.y, l.x0, l.x1, l.text);
                }
                for l in &p.rotated {
                    println!("{who} p{} {}° x {:7.2} {:7.2}–{:7.2} {}", i + 1, l.angle, l.x, l.y0, l.y1, l.text);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn page(lines: &[(f64, f64, &str)]) -> Vec<Page> {
        let line = |&(y, x0, text): &(f64, f64, &str)| Line {
            y,
            x0,
            x1: x0,
            size: 10.0,
            text: text.into(),
            xs: (0..text.len()).map(|k| x0 + 5.0 * k as f64).collect(),
            ys: vec![y; text.len()],
            sizes: vec![10.0; text.len()],
            looks: vec![Look::default(); text.len()],
            margin: false,
            hidden: false,
        };
        vec![Page { lines: lines.iter().map(line).collect(), rotated: Vec::new() }]
    }

    #[test]
    fn every_difference_is_a_distance() {
        let word = page(&[(10.0, 5.0, "a"), (20.0, 5.0, "b"), (30.0, 5.0, "c.....1")]);
        let of = |ours: &[Page]| {
            let d = compare(&word, ours);
            (d.missing, d.extra, d.moved, d.leaders, d.dy.max, d.dx.max)
        };
        assert_eq!(of(&word), (0, 0, 0, 0, 0.0, 0.0));
        // the order in the file is not a place on the page
        assert_eq!(of(&page(&[(20.0, 5.0, "b"), (30.0, 5.0, "c.....1"), (10.0, 5.0, "a")])), (0, 0, 0, 0, 0.0, 0.0));
        assert_eq!(of(&page(&[(10.0, 5.0, "a"), (22.0, 5.0, "b"), (30.0, 6.0, "c.....1")])), (0, 0, 0, 0, 2.0, 1.0));
        assert_eq!(of(&page(&[(10.0, 5.0, "a"), (20.0, 5.0, "x"), (30.0, 5.0, "c....1")])), (1, 1, 0, 1, 0.0, 0.0));
        let mut two = page(&[(10.0, 5.0, "a"), (20.0, 5.0, "b")]);
        two.extend(page(&[(30.0, 5.0, "c.....1")]));
        assert_eq!(of(&two), (0, 0, 1, 0, 0.0, 0.0));
    }

    #[test]
    fn text_side_by_side_is_the_same_however_it_is_cut() {
        let word = page(&[(10.0, 5.0, "abc"), (30.0, 5.0, "d")]);
        let of = |ours: &[Page]| {
            let d = compare(&word, ours);
            (d.missing, d.extra, d.dy.max, d.dx.max)
        };
        assert_eq!(of(&page(&[(10.0, 15.0, "c"), (10.0, 5.0, "ab"), (30.0, 5.0, "d")])), (0, 0, 0.0, 0.0));
        // Word's line starts elsewhere; not at the height of a line; other text
        assert_eq!(of(&page(&[(10.0, 15.0, "c"), (11.0, 7.0, "ab"), (30.0, 5.0, "d")])), (0, 0, 1.0, 2.0));
        assert_eq!(of(&page(&[(18.0, 15.0, "c"), (10.0, 5.0, "ab"), (30.0, 5.0, "d")])), (1, 2, 0.0, 0.0));
        assert_eq!(of(&page(&[(10.0, 15.0, "x"), (10.0, 5.0, "ab"), (30.0, 5.0, "d")])), (1, 2, 0.0, 0.0));
        // Word's lines are the pieces: each has its place
        let whole = page(&[(10.0, 5.0, "abc"), (30.0, 5.0, "d")]);
        let d = compare(&page(&[(10.0, 5.0, "a"), (11.0, 10.0, "bc"), (30.0, 5.0, "d")]), &whole);
        assert_eq!((d.missing, d.extra, d.dy.max, d.dx.max), (0, 0, 1.0, 0.0));
    }

    #[test]
    fn without_the_font_the_breaks_do_not_count() {
        let word = page(&[(10.0, 5.0, "ab"), (20.0, 5.0, "c.....1")]);
        let of = |ours: &[Vec<Page>]| {
            let mut d = Diff::default();
            let f = compare_free(&word, ours, &mut d);
            (f.sequence, d.style, d.size.max, f.starts.max, f.dy.max)
        };
        // broken at other places, on another page
        let mut two = page(&[(10.0, 5.0, "a")]);
        two.extend(page(&[(10.0, 5.0, "bc"), (20.0, 5.0, "...1")]));
        assert_eq!(of(&[word.clone(), two.clone()]), (0, 0, 0.0, 0.0, 0.0));
        assert_eq!(of(&[two.clone()]).0, 0);
        assert_eq!(of(&[page(&[(10.0, 5.0, "ba"), (20.0, 5.0, "c...1")])]).0, 2);
        assert_eq!(of(&[page(&[(10.0, 5.0, "ab")])]).0, 5);
        // a place that all the layouts have is not of the font
        let off = |x: f64, y: f64| page(&[(10.0, 5.0, "ab"), (y, x, "c.....1")]);
        assert_eq!(of(&[off(9.0, 22.0), off(9.0, 22.0)]), (0, 0, 0.0, 4.0, 2.0));
        assert_eq!(of(&[off(9.0, 22.0), off(7.0, 23.0)]), (0, 0, 0.0, 0.0, 0.0));
        // the size of a line is that of its largest character
        let mut ours = two;
        (ours[1].lines[0].sizes[1], ours[1].lines[0].looks[0].bold) = (12.0, true);
        let mut other = ours.clone();
        other.iter_mut().flat_map(|p| &mut p.lines).flat_map(|l| &mut l.xs).for_each(|x| *x += 3.0);
        assert_eq!(of(&[ours, other]), (0, 1, 2.0, 0.0, 0.0));
    }

    #[test]
    fn a_header_counts_once_however_many_the_pages() {
        let of = |n: usize, header: &str, margin: bool| -> Vec<Page> {
            let one = |k: usize| {
                let mut p = page(&[(1.0, 5.0, &format!("{header}{k}")), (10.0, 5.0, "ab")]).remove(0);
                p.lines[0].margin = margin;
                p.lines[1] = page(&[(10.0, 5.0, &"abcdef"[6 / n * (k - 1)..6 / n * k])]).remove(0).lines.remove(0);
                p
            };
            (1..=n).map(one).collect()
        };
        let mut d = Diff::default();
        let f = compare_free(&of(3, "page", false), &[of(2, "page", true)], &mut d);
        assert_eq!((f.sequence, f.margins), (0, 0));
        let f = compare_free(&of(3, "page", false), &[of(2, "other", true)], &mut d);
        assert_eq!((f.sequence, f.margins), (15, 1));
    }

    #[test]
    fn a_line_off_is_seen_next_to_one_further_off() {
        let word = page(&[(10.0, 5.0, "a"), (20.0, 5.0, "b"), (30.0, 5.0, "c")]);
        let one = compare(&word, &page(&[(10.0, 5.0, "a"), (20.0, 5.0, "b"), (45.0, 5.0, "c")])).dy;
        let two = compare(&word, &page(&[(10.0, 5.0, "a"), (21.0, 5.0, "b"), (45.0, 5.0, "c")])).dy;
        assert_eq!((one.max, one.n, one.sum), (15.0, 1, 15.0));
        assert_eq!((two.max, two.n, two.sum), (15.0, 2, 16.0));
    }

    #[test]
    fn the_size_the_end_and_the_looks_are_compared() {
        let word = page(&[(10.0, 5.0, "abc")]);
        let mut ours = word.clone();
        let l = &mut ours[0].lines[0];
        (l.size, l.x1) = (11.0, l.x1 + 4.0);
        l.looks[1].bold = true;
        l.looks[2].colour = [255, 0, 0];
        let d = compare(&word, &ours);
        assert_eq!((d.size.max, d.end.max, d.style, d.colour), (1.0, 4.0, 1, 2.0));
    }
}
