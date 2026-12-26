//! What a PDF of `uo_pptx::pdf` draws, read from its content streams: the same reading `tools/conformance/pptx-extract.py`
//! makes of PowerPoint's PDF. Knows what our writer writes, not PDF in general.

use std::collections::HashMap;
use std::f64::consts::PI;
use std::rc::Rc;

use uo_jsnum::math::{abs, atan2, hypot, max, min, round, sqrt};
use uo_opc::flate::inflate_zlib;

use super::drawing::{Glyph, Kind, Object, Page, group, is_emoji, norm, off_page, style};
use super::shape::{Area, Cell, GROUND, Pixels, Points, Shape, filled, inverse, is_box, picture, stroked};

#[path = "../../../uo-pdf/tests/support/pdf_parse.rs"]
#[allow(dead_code)]
mod pdf_parse;

#[derive(Debug, Clone)]
enum Obj {
    Num(f64),
    Name(String),
    Str(Vec<u8>),
    Arr(Vec<Obj>),
    Dict(HashMap<String, Obj>),
    Ref(usize),
    Op(String),
}

impl Obj {
    fn num(&self) -> f64 {
        if let Obj::Num(v) = self { *v } else { 0.0 }
    }
    fn arr(&self) -> &[Obj] {
        if let Obj::Arr(a) = self { a } else { &[] }
    }
    fn get(&self, k: &str) -> Option<&Obj> {
        if let Obj::Dict(d) = self { d.get(k) } else { None }
    }
    fn is(&self, name: &str) -> bool {
        matches!(self, Obj::Name(n) if n == name)
    }
}

/// The objects of a dictionary or the operands and operators of a content stream.
struct Lexer<'a> {
    b: &'a [u8],
    i: usize,
}

fn space(c: &u8) -> bool {
    matches!(c, b' ' | b'\n' | b'\r' | b'\t' | b'\x0C' | 0)
}

impl Lexer<'_> {
    fn word(&mut self) -> String {
        let s = self.i;
        while self.b.get(self.i).is_some_and(|c| !space(c) && !b"[]()<>/%".contains(c)) {
            self.i += 1;
        }
        String::from_utf8_lossy(&self.b[s..self.i]).into_owned()
    }

    /// The items up to `end` (`]`, `>`), references put together.
    fn list(&mut self, end: u8) -> Vec<Obj> {
        let mut out = Vec::new();
        loop {
            while self.b.get(self.i).is_some_and(space) {
                self.i += 1;
            }
            match self.b.get(self.i) {
                None => return out,
                Some(c) if *c == end => {
                    self.i += if end == b'>' { 2 } else { 1 };
                    return out;
                }
                _ => {}
            }
            match self.next() {
                Some(Obj::Op(r)) if r == "R" && out.len() >= 2 => {
                    out.pop();
                    let n = out.pop().map_or(0.0, |n: Obj| n.num());
                    out.push(Obj::Ref(n as usize));
                }
                Some(o) => out.push(o),
                None => return out,
            }
        }
    }

    fn next(&mut self) -> Option<Obj> {
        while space(self.b.get(self.i)?) {
            self.i += 1;
        }
        match self.b[self.i] {
            b'[' => {
                self.i += 1;
                Some(Obj::Arr(self.list(b']')))
            }
            b'<' if self.b.get(self.i + 1) == Some(&b'<') => {
                self.i += 2;
                let mut d = HashMap::new();
                let mut items = self.list(b'>').into_iter();
                while let (Some(k), Some(v)) = (items.next(), items.next()) {
                    if let Obj::Name(k) = k {
                        d.insert(k, v);
                    }
                }
                Some(Obj::Dict(d))
            }
            b'<' => {
                let s = self.i + 1;
                while self.b.get(self.i).is_some_and(|c| *c != b'>') {
                    self.i += 1;
                }
                let hex = &self.b[s..self.i];
                self.i += 1;
                let d = |c: u8| char::from(c).to_digit(16).unwrap_or(0) as u8;
                Some(Obj::Str(hex.chunks(2).map(|p| d(p[0]) << 4 | p.get(1).map_or(0, |c| d(*c))).collect()))
            }
            b'(' => {
                self.i += 1;
                let (mut out, mut depth) = (Vec::new(), 1);
                while let Some(&c) = self.b.get(self.i) {
                    self.i += 1;
                    match c {
                        b'\\' => {
                            out.push(*self.b.get(self.i)?);
                            self.i += 1;
                            continue;
                        }
                        b'(' => depth += 1,
                        b')' => depth -= 1,
                        _ => {}
                    }
                    if depth == 0 {
                        break;
                    }
                    out.push(c);
                }
                Some(Obj::Str(out))
            }
            b'/' => {
                self.i += 1;
                Some(Obj::Name(self.word()))
            }
            b']' | b'>' | b')' | b'%' => {
                self.i += 1;
                self.next()
            }
            _ => {
                let w = self.word();
                Some(w.parse().map_or(Obj::Op(w), Obj::Num))
            }
        }
    }
}

pub type M = [f64; 6];
const IDENT: M = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0];

/// `m` first, then `n`.
fn mul(m: M, n: M) -> M {
    [
        m[0] * n[0] + m[1] * n[2],
        m[0] * n[1] + m[1] * n[3],
        m[2] * n[0] + m[3] * n[2],
        m[2] * n[1] + m[3] * n[3],
        m[4] * n[0] + m[5] * n[2] + n[4],
        m[4] * n[1] + m[5] * n[3] + n[5],
    ]
}

pub fn at(m: M, x: f64, y: f64) -> (f64, f64) {
    (m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5])
}

pub type Box4 = [f64; 4];

fn cut(a: Box4, b: Box4) -> Box4 {
    [max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])]
}

fn hull(p: &[(f64, f64)]) -> Box4 {
    p.iter().fold([f64::INFINITY, f64::INFINITY, f64::NEG_INFINITY, f64::NEG_INFINITY], |b, p| {
        [min(b[0], p.0), min(b[1], p.1), max(b[2], p.0), max(b[3], p.1)]
    })
}

/// A path of more parts than this is one box.
const MANY: usize = 64;

fn add(path: &mut [Vec<(f64, f64)>], points: &[(f64, f64)]) {
    if let Some(p) = path.last_mut() {
        p.extend_from_slice(points);
    }
}

/// The boxes of a filled path: one per part that lies apart from the others (the bars of a series in one path).
fn apart(path: &[Vec<(f64, f64)>], whole: Box4) -> Vec<Box4> {
    // (a move with nothing after it, which our writer leaves before a circle, is no part)
    let parts = || path.iter().filter(|p| p.len() > 1);
    if parts().count() > MANY {
        return vec![whole];
    }
    let mut out: Vec<Box4> = Vec::new();
    for part in parts() {
        let mut b = hull(part);
        while let Some(i) = out.iter().position(|o| b[0] < o[2] && o[0] < b[2] && b[1] < o[3] && o[1] < b[3]) {
            let o = out.remove(i);
            b = [min(b[0], o[0]), min(b[1], o[1]), max(b[2], o[2]), max(b[3], o[3])];
        }
        out.push(b);
    }
    out
}

fn matrix(o: Option<&Obj>) -> M {
    o.map(Obj::arr).filter(|a| a.len() == 6).map_or(IDENT, |a| std::array::from_fn(|i| a[i].num()))
}

/// The size of a picture and its colours, row by row.
type Samples = ((usize, usize), Vec<[u8; 3]>);

struct Font {
    style: u8,
    text: HashMap<u16, String>,
    widths: HashMap<u16, f64>,
}

struct Doc<'a> {
    objs: Vec<&'a [u8]>,
    cache: HashMap<usize, Rc<Obj>>,
    fonts: HashMap<usize, Rc<Font>>,
    /// the pictures; `None`: not made of pixels
    images: HashMap<usize, Option<Rc<Pixels>>>,
}

fn find(hay: &[u8], needle: &[u8]) -> Option<usize> {
    hay.windows(needle.len()).position(|w| w == needle)
}

impl Doc<'_> {
    /// The object `o` stands for (a stream: its dictionary).
    fn load(&mut self, o: &Obj) -> Rc<Obj> {
        let Obj::Ref(n) = o else { return Rc::new(o.clone()) };
        if let Some(c) = self.cache.get(n) {
            return Rc::clone(c);
        }
        let body = self.objs.get(n.wrapping_sub(1)).copied().unwrap_or_default();
        let o = Rc::new(Lexer { b: body, i: 0 }.next().unwrap_or(Obj::Num(0.0)));
        self.cache.insert(*n, Rc::clone(&o));
        o
    }

    fn data(&mut self, o: &Obj) -> Result<Vec<u8>, String> {
        let Obj::Ref(n) = o else { return Err("a stream is a reference".into()) };
        let body = self.objs.get(n.wrapping_sub(1)).copied().unwrap_or_default();
        let from = find(body, b"\nstream\n").ok_or("no stream")? + 8;
        let raw = body.get(from..body.len().saturating_sub(10)).ok_or("a short stream")?;
        if self.load(o).get("Filter").is_some_and(|f| f.is("FlateDecode")) {
            return inflate_zlib(raw, None, 1 << 28).map_err(|e| format!("{e:?}"));
        }
        Ok(raw.to_vec())
    }

    /// `res[kind][name]`, not loaded.
    fn resource(&mut self, res: &Obj, kind: &str, name: &str) -> Result<Obj, String> {
        let group = res.get(kind).map(|g| self.load(g));
        group.as_ref().and_then(|g| g.get(name)).cloned().ok_or_else(|| format!("no /{kind} /{name}"))
    }

    fn font(&mut self, o: &Obj) -> Result<Rc<Font>, String> {
        let Obj::Ref(n) = o else { return Err("a font is a reference".into()) };
        if let Some(f) = self.fonts.get(n) {
            return Ok(Rc::clone(f));
        }
        let d = self.load(o);
        let name = if let Some(Obj::Name(n)) = d.get("BaseFont") { n.as_str() } else { "" };
        let mut f = Font { style: style(name), text: HashMap::new(), widths: HashMap::new() };
        let cmap = self.data(d.get("ToUnicode").ok_or("a font without /ToUnicode")?)?;
        let mut lex = Lexer { b: &cmap, i: 0 };
        let (mut stack, mut on) = (Vec::new(), false);
        while let Some(o) = lex.next() {
            match o {
                Obj::Op(w) if w == "beginbfchar" => (on, stack) = (true, Vec::new()),
                Obj::Op(w) if w == "endbfchar" => on = false,
                Obj::Op(w) if w == "beginbfrange" => return Err("a /ToUnicode with ranges".into()),
                Obj::Str(s) if on => {
                    stack.push(s);
                    if let [g, t] = &stack[..] {
                        let units: Vec<u16> = t.as_chunks().0.iter().map(|p| u16::from_be_bytes(*p)).collect();
                        f.text.insert(u16::from_be_bytes([g[0], g[1]]), String::from_utf16_lossy(&units));
                        stack.clear();
                    }
                }
                _ => {}
            }
        }
        let cid = self.load(d.get("DescendantFonts").and_then(|a| a.arr().first()).ok_or("no descendant font")?);
        let w = self.load(cid.get("W").ok_or("no /W")?);
        let mut i = 0;
        while let (Some(g), Some(next)) = (w.arr().get(i), w.arr().get(i + 1)) {
            let g = g.num() as u16;
            if let Obj::Arr(a) = next {
                f.widths.extend(a.iter().enumerate().map(|(k, w)| (g + k as u16, w.num())));
                i += 2;
            } else {
                let w = w.arr().get(i + 2).map_or(0.0, Obj::num);
                f.widths.extend((g..=next.num() as u16).map(|g| (g, w)));
                i += 3;
            }
        }
        let f = Rc::new(f);
        self.fonts.insert(*n, Rc::clone(&f));
        Ok(f)
    }

    /// A picture over [`GROUND`]; `None`: a form.
    fn image(&mut self, o: &Obj) -> Result<Option<Rc<Pixels>>, String> {
        let Obj::Ref(n) = o else { return Err("a picture is a reference".into()) };
        if let Some(i) = self.images.get(n) {
            return Ok(i.clone());
        }
        let d = self.load(o);
        let out = if d.get("Subtype").is_some_and(|t| t.is("Image")) {
            let (size, color) = self.samples(o)?;
            let mask = d.get("SMask").map(|m| self.samples(m)).transpose()?;
            // the mask of a picture of one colour is the larger one
            let full = mask.as_ref().map_or(size, |(m, _)| (m.0.max(size.0), m.1.max(size.1)));
            let pick = |s: (usize, usize), x: usize, y: usize| y * s.1 / full.1 * s.0 + x * s.0 / full.0;
            Some(Rc::new(Pixels::new(full, |x, y| {
                let c = color[pick(size, x, y)].map(f64::from);
                let a = mask.as_ref().map_or(1.0, |(s, m)| f64::from(m[pick(*s, x, y)][0]) / 255.0);
                std::array::from_fn(|k| c[k] * a + f64::from(GROUND[k]) * (1.0 - a))
            })))
        } else {
            None
        };
        self.images.insert(*n, out.clone());
        Ok(out)
    }

    /// The colours of a picture of our writer: a JPEG, or 8 bits a channel.
    fn samples(&mut self, o: &Obj) -> Result<Samples, String> {
        let d = self.load(o);
        let n = |k: &str| d.get(k).map_or(0, |v| v.num() as usize);
        let (size, data) = ((n("Width"), n("Height")), self.data(o)?);
        let mut out: Vec<[u8; 3]> = if d.get("Filter").is_some_and(|f| f.is("DCTDecode")) {
            let i = uo_image::decode_raster(&data, &uo_image::ImageLimits::NATIVE).map_err(|e| e.to_string())?;
            i.data.as_chunks::<4>().0.iter().map(|p| [p[0], p[1], p[2]]).collect()
        } else if d.get("ColorSpace").is_some_and(|c| c.is("DeviceGray")) {
            data.iter().map(|v| [*v; 3]).collect()
        } else {
            data.as_chunks::<3>().0.to_vec()
        };
        if out.len() != size.0 * size.1 || out.is_empty() {
            return Err("a picture of another size than its data".into());
        }
        // a JPEG in CMYK has its channels inverted there, and the decoder has done that already
        if let [r0, r1, g0, g1, b0, b1] = d.get("Decode").map(Obj::arr).unwrap_or_default() {
            for (k, (lo, hi)) in [(r0, r1), (g0, g1), (b0, b1)].into_iter().enumerate() {
                let (lo, hi) = (lo.num(), hi.num());
                out.iter_mut().for_each(|c| c[k] = min(255.0, max(0.0, 255.0 * lo + f64::from(c[k]) * (hi - lo) + 0.5)) as u8);
            }
        }
        Ok((size, out))
    }

    /// The pictures of a tiling pattern used in a content whose space is `base`.
    fn tiles(&mut self, p: &Obj, base: M) -> Result<Tiles, String> {
        let d = self.load(p);
        let res = self.load(d.get("Resources").ok_or("no /Resources")?);
        let (data, n) = (self.data(p)?, |k: &str| d.get(k).map_or(0.0, |v| abs(v.num())));
        let origin = d.get("BBox").map(Obj::arr).filter(|b| b.len() == 4).map_or((0.0, 0.0), |b| (b[0].num(), b[1].num()));
        let cell = Cell { back: inverse(mul(matrix(d.get("Matrix")), base)), origin, step: (n("XStep"), n("YStep")) };
        let (mut lex, mut a, mut m, mut stack, mut list) = (Lexer { b: &data, i: 0 }, Vec::new(), IDENT, Vec::new(), Vec::new());
        while let Some(o) = lex.next() {
            let Obj::Op(op) = o else {
                a.push(o);
                continue;
            };
            match (op.as_str(), &a[..]) {
                ("q", _) => stack.push(m),
                ("Q", _) => m = stack.pop().unwrap_or(IDENT),
                ("cm", _) => m = mul(std::array::from_fn(|i| a.get(i).map_or(0.0, Obj::num)), m),
                ("Do", [Obj::Name(x)]) => {
                    let x = self.resource(&res, "XObject", x)?;
                    list.push((inverse(m), self.image(&x)?));
                }
                _ => {}
            }
            a.clear();
        }
        Ok(Tiles { list, cell })
    }

    /// The colours of a gradient at the five points of `b` (`g` alone without a box: text), as the extractor.
    fn shading(&mut self, sh: &Obj, m: M, b: Option<Box4>) -> Result<String, String> {
        let Some(b) = b else { return Ok("g".into()) };
        let sh = self.load(sh);
        let func = sh.get("Function").ok_or("no /Function")?.clone();
        let table = self.data(&func)?;
        let c: Vec<f64> = sh.get("Coords").map(|c| c.arr().iter().map(Obj::num).collect()).unwrap_or_default();
        let axial = sh.get("ShadingType").map(Obj::num) == Some(2.0);
        if c.len() != if axial { 4 } else { 6 } || table.len() < 3 {
            return Err("a shading of another shape".into());
        }
        let n = table.len() / 3;
        let det = m[0] * m[3] - m[1] * m[2];
        let colors = [(0.1, 0.9), (0.9, 0.9), (0.5, 0.5), (0.1, 0.1), (0.9, 0.1)].map(|(fx, fy)| {
            let (x, y) = (b[0] + (b[2] - b[0]) * fx - m[4], b[1] + (b[3] - b[1]) * fy - m[5]);
            let (x, y) = if det == 0.0 { (0.0, 0.0) } else { ((x * m[3] - y * m[2]) / det, (y * m[0] - x * m[1]) / det) };
            let or1 = |v: f64| if v == 0.0 { 1.0 } else { v };
            let t = if axial {
                let (dx, dy) = (c[2] - c[0], c[3] - c[1]);
                ((x - c[0]) * dx + (y - c[1]) * dy) / or1(dx * dx + dy * dy)
            } else {
                (hypot(x - c[3], y - c[4]) - c[2]) / or1(c[5] - c[2])
            };
            let k = round(min(1.0, max(0.0, t)) * (n - 1) as f64) as usize * 3;
            format!("{:02x}{:02x}{:02x}", table[k], table[k + 1], table[k + 2])
        });
        Ok(format!("g:{}", colors.join("-")))
    }
}

struct Tiles {
    list: Vec<(M, Option<Rc<Pixels>>)>,
    cell: Cell,
}

#[derive(Clone)]
enum Paint {
    Rgb(String),
    Shading(Obj, M),
    Tiles(Rc<Tiles>),
}

#[derive(Clone)]
struct State {
    ctm: M,
    clip: Box4,
    /// the box of the last clip, not cut to the page: a gradient is ours a shading through the outline of its shape, and PowerPoint's a
    /// pattern in it, whose colours the extractor takes over all of the shape
    around: Box4,
    /// the clips that are not a rectangle
    clips: Vec<Rc<Area>>,
    fill: Paint,
    stroke: Paint,
    fa: f64,
    sa: f64,
    width: f64,
    dash: bool,
    font: Option<Rc<Font>>,
    size: f64,
    spacing: f64,
    rise: f64,
    mode: u8,
}

fn rgb(a: &[Obj]) -> Paint {
    let c = |i: usize| (min(1.0, max(0.0, a.get(if a.len() == 1 { 0 } else { i }).map_or(0.0, Obj::num))) * 255.0 + 0.5) as u8;
    Paint::Rgb(format!("{:02x}{:02x}{:02x}", c(0), c(1), c(2)))
}

struct Reader<'a, 'b> {
    doc: &'b mut Doc<'a>,
    page: Page,
    glyphs: Vec<Glyph>,
    /// glyphs that became the clip: painted by the shading that follows
    clipped: Vec<Glyph>,
    /// the pen after the last emoji
    after: (f64, f64),
}

impl Reader<'_, '_> {
    fn paint(&mut self, p: &Paint, a: f64, b: Option<Box4>) -> Result<String, String> {
        let p = match p {
            Paint::Rgb(c) => c.clone(),
            Paint::Shading(sh, m) => self.doc.shading(sh, *m, b)?,
            Paint::Tiles(_) => "tile".into(),
        };
        let pct = (a * 100.0 + 0.5) as u32;
        Ok(if pct >= 100 { p } else { format!("{p}@{pct}") })
    }

    /// Draws the box `b`; `look` gives the shape of the part inside the clip.
    fn draw(&mut self, kind: Kind, b: Box4, clip: Box4, paint: String, pen: (f64, bool), look: impl FnOnce(Box4) -> Shape) {
        let b = cut(b, clip);
        if b[2] < b[0] || b[3] < b[1] || (b[2] - b[0] < 0.05 && b[3] - b[1] < 0.05) {
            return;
        }
        let p = &mut self.page;
        let shape = look(b);
        let o = Object { kind, b: [b[0], p.h - b[3], b[2], p.h - b[1]], paint, width: pen.0, dash: pen.1, shape };
        let whole = o.b[0] < 0.5 && o.b[1] < 0.5 && o.b[2] > p.w - 0.5 && o.b[3] > p.h - 0.5;
        if kind == Kind::Fill && whole && p.objects.is_empty() && self.glyphs.is_empty() {
            p.back = o.paint;
        } else {
            p.objects.push(o);
        }
    }

    fn show(&mut self, s: &State, tm: &mut M, data: &[u8]) -> Result<(), String> {
        let font = s.font.clone().ok_or("text without a font")?;
        for g in data.as_chunks().0.iter().map(|p| u16::from_be_bytes(*p)) {
            let w = font.widths.get(&g).copied().unwrap_or(1000.0) / 1000.0;
            let m = mul([s.size, 0.0, 0.0, s.size, 0.0, s.rise], mul(*tm, s.ctm));
            let ((x, y), (ex, ey)) = (at(m, 0.0, 0.0), at(m, w, 0.0));
            let a = if s.mode == 1 { s.sa } else { s.fa };
            // the weight and the slant the page adds to the font
            let slope = (m[0] * m[2] + m[1] * m[3]) / max(1e-9, hypot(m[0], m[1]) * hypot(m[2], m[3]));
            let bold = s.mode == 2 && matches!((&s.fill, &s.stroke), (Paint::Rgb(f), Paint::Rgb(s)) if f == s);
            let style = font.style | u8::from(bold) | u8::from(abs(slope) > 0.1) << 1;
            if s.mode != 3 && a >= 0.005 {
                let paint = self.paint(if s.mode == 1 { &s.stroke } else { &s.fill }, a, None)?;
                let angle = atan2(-m[1], m[0]) * 180.0 / PI;
                let raw = font.text.get(&g).map_or("", String::as_str);
                // a sign of the emoji font, which its advance tells from the same sign in a text font
                let emoji = font.widths.get(&g).is_some_and(|w| abs(w - f64::from(super::fonts::EMOJI)) < 1.0)
                    && raw.chars().any(uo_dml_render::text::emoji::is_emoji);
                if emoji || raw.chars().any(is_emoji) {
                    // the parts of one emoji (a family) are a character each in the font of the suite: one box
                    let c = at(m, w / 2.0, 0.35);
                    let near = hypot(x - self.after.0, y - self.after.1) < 0.3 * hypot(m[2], m[3]);
                    let b = [c.0, self.page.h - c.1, c.0, self.page.h - c.1];
                    match self.page.emoji.last_mut() {
                        Some(l) if near => *l = [min(l[0], b[0]), min(l[1], b[1]), max(l[2], b[2]), max(l[3], b[3])],
                        _ => self.page.emoji.push(b),
                    }
                    self.after = (ex, ey);
                }
                let glyph = Glyph {
                    at: (x, self.page.h - y),
                    end: (ex, self.page.h - ey),
                    size: hypot(m[2], m[3]),
                    angle: if angle < 0.0 { angle + 360.0 } else { angle },
                    paint,
                    style,
                    // no text: the rest of a cluster, whose first glyph has it all
                    text: if emoji { String::new() } else { norm(raw) },
                    rest: raw.is_empty(),
                };
                if s.mode == 7 { &mut self.clipped } else { &mut self.glyphs }.push(glyph);
            }
            *tm = mul([1.0, 0.0, 0.0, 1.0, w * s.size + s.spacing, 0.0], *tm);
        }
        Ok(())
    }

    fn run(&mut self, data: &[u8], res: &Obj, mut s: State, depth: usize) -> Result<(), String> {
        let mut lex = Lexer { b: data, i: 0 };
        let mut a: Vec<Obj> = Vec::new();
        let mut stack: Vec<State> = Vec::new();
        let mut path: Vec<Points> = Vec::new();
        let base = s.ctm;
        let mut odd = false;
        let (mut cp, mut clip) = ((0.0, 0.0), false);
        let mut tm = IDENT;
        while let Some(o) = lex.next() {
            let Obj::Op(op) = o else {
                a.push(o);
                continue;
            };
            let n = |i: usize| a.get(i).map_or(0.0, Obj::num);
            let name = |i: usize| if let Some(Obj::Name(n)) = a.get(i) { n.clone() } else { String::new() };
            match op.as_str() {
                "q" => stack.push(s.clone()),
                "Q" => {
                    if let Some(t) = stack.pop() {
                        s = t;
                        self.clipped.clear();
                    }
                }
                "cm" => s.ctm = mul(std::array::from_fn(n), s.ctm),
                "m" | "l" => {
                    cp = (n(0), n(1));
                    if op == "m" || path.is_empty() {
                        path.push(Vec::new());
                    }
                    add(&mut path, &[at(s.ctm, cp.0, cp.1)]);
                }
                "c" => {
                    let p = [cp, (n(0), n(1)), (n(2), n(3)), (n(4), n(5))];
                    cp = p[3];
                    add(&mut path, &curve(p).into_iter().map(|p| at(s.ctm, p.0, p.1)).collect::<Vec<_>>());
                }
                "re" => {
                    let (x, y, w, h) = (n(0), n(1), n(2), n(3));
                    path.push([(x, y), (x + w, y), (x + w, y + h), (x, y + h), (x, y)].map(|p| at(s.ctm, p.0, p.1)).to_vec());
                    cp = (x, y);
                }
                "h" => {
                    if let Some(p) = path.last_mut()
                        && let Some(&first) = p.first()
                    {
                        p.push(first);
                    }
                }
                "EMC" | "BMC" | "BDC" | "J" | "j" | "M" | "ri" | "i" | "cs" | "CS" | "BT" | "ET" => {}
                "W" | "W*" => (clip, odd) = (true, op == "W*"),
                "f" | "f*" | "S" | "B" | "B*" | "n" => {
                    if !path.is_empty() {
                        let b = hull(&path.concat());
                        let odd = if op == "n" { odd } else { op.ends_with('*') };
                        let own = (!is_box(&path)).then(|| Rc::new(Area::new(&path, odd)));
                        let areas = || own.iter().chain(&s.clips).map(|a| &**a);
                        if matches!(op.as_str(), "f" | "f*" | "B" | "B*") && s.fa > 0.0 {
                            if let Paint::Tiles(t) = &s.fill {
                                let list: Vec<_> = t.list.iter().map(|(m, p)| (*m, p.as_deref())).collect();
                                let seen = picture(&list, Some(t.cell), s.fa, areas(), cut(b, s.clip));
                                self.draw(Kind::Image, b, s.clip, seen, (0.0, false), |v| filled(areas(), v));
                            } else {
                                for b in if matches!(s.fill, Paint::Rgb(_)) { apart(&path, b) } else { vec![b] } {
                                    let p = self.paint(&s.fill, s.fa, Some(b))?;
                                    self.draw(Kind::Fill, b, s.clip, p, (0.0, false), |v| filled(areas(), v));
                                }
                            }
                        }
                        if matches!(op.as_str(), "S" | "B" | "B*") && s.sa > 0.0 {
                            let k = sqrt(abs(s.ctm[0] * s.ctm[3] - s.ctm[1] * s.ctm[2]));
                            let p = self.paint(&s.stroke, s.sa, Some(b))?;
                            for part in path.chunks(if path.len() > MANY { path.len() } else { 1 }) {
                                if part.len() > 1 || part[0].len() > 1 {
                                    self.draw(Kind::Stroke, hull(&part.concat()), s.clip, p.clone(), (s.width * k, s.dash), |v| {
                                        stroked(part, v)
                                    });
                                }
                            }
                        }
                        if clip {
                            s.clip = cut(s.clip, b);
                            s.around = b;
                            s.clips.extend(own);
                        }
                    }
                    path.clear();
                    clip = false;
                }
                "sh" => {
                    let sh = self.doc.resource(res, "Shading", &name(0))?;
                    let p = Paint::Shading(sh, s.ctm);
                    if self.clipped.is_empty() {
                        let p = self.paint(&p, s.fa, Some(s.around))?;
                        self.draw(Kind::Fill, s.clip, s.clip, p, (0.0, false), |v| filled(s.clips.iter().map(|a| &**a), v));
                    } else {
                        let p = self.paint(&p, s.fa, None)?;
                        self.glyphs.extend(self.clipped.drain(..).map(|g| Glyph { paint: p.clone(), ..g }));
                    }
                }
                "w" => s.width = n(0),
                "d" => s.dash = a.first().is_some_and(|d| !d.arr().is_empty()),
                "g" | "rg" => s.fill = rgb(&a),
                "G" | "RG" => s.stroke = rgb(&a),
                "scn" if matches!(a.last(), Some(Obj::Name(_))) => {
                    let p = self.doc.resource(res, "Pattern", &name(a.len() - 1))?;
                    s.fill = Paint::Tiles(Rc::new(self.doc.tiles(&p, base)?));
                }
                "gs" => {
                    let g = self.doc.resource(res, "ExtGState", &name(0))?;
                    let g = self.doc.load(&g);
                    s.fa = g.get("ca").map_or(s.fa, Obj::num);
                    s.sa = g.get("CA").map_or(s.sa, Obj::num);
                }
                "Do" => {
                    let x = self.doc.resource(res, "XObject", &name(0))?;
                    let d = self.doc.load(&x);
                    if d.get("Subtype").is_some_and(|t| t.is("Image")) {
                        let own = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)].map(|p| at(s.ctm, p.0, p.1)).to_vec();
                        let b = hull(&own);
                        // a turned picture is not a box
                        let own = [own];
                        let own = (!is_box(&own)).then(|| Area::new(&own, false));
                        if s.fa > 0.0 {
                            let px = self.doc.image(&x)?;
                            let clips = s.clips.iter().map(|a| &**a).chain(&own);
                            let seen = picture(&[(inverse(s.ctm), px.as_deref())], None, s.fa, clips.clone(), cut(b, s.clip));
                            self.draw(Kind::Image, b, s.clip, seen, (0.0, false), |v| filled(clips, v));
                        }
                    } else if depth < 12 {
                        let mut t = s.clone();
                        t.ctm = mul(matrix(d.get("Matrix")), s.ctm);
                        let b: Vec<f64> = d.get("BBox").map(|b| b.arr().iter().map(Obj::num).collect()).unwrap_or_default();
                        if let [x0, y0, x1, y1] = b[..] {
                            t.clip = cut(s.clip, hull(&[(x0, y0), (x1, y0), (x0, y1), (x1, y1)].map(|p| at(t.ctm, p.0, p.1))));
                        }
                        let inner = d.get("Resources").map(|r| self.doc.load(r));
                        let data = self.doc.data(&x)?;
                        self.run(&data, inner.as_deref().unwrap_or(res), t, depth + 1)?;
                    }
                }
                "Tf" => {
                    let f = self.doc.resource(res, "Font", &name(0))?;
                    s.font = Some(self.doc.font(&f)?);
                    s.size = n(1);
                }
                "Tc" => s.spacing = n(0),
                "Ts" => s.rise = n(0),
                "Tr" => s.mode = n(0) as u8,
                "Tm" => tm = std::array::from_fn(n),
                "TJ" => {
                    for v in a.first().map(Obj::arr).unwrap_or_default() {
                        match v {
                            Obj::Str(t) => self.show(&s, &mut tm, t)?,
                            v => tm = mul([1.0, 0.0, 0.0, 1.0, -v.num() / 1000.0 * s.size, 0.0], tm),
                        }
                    }
                }
                _ => return Err(format!("the operator {op} of our own PDF")),
            }
            a.clear();
        }
        Ok(())
    }
}

/// A cubic as eight pieces, with the points where it turns back, in x or in y.
pub(crate) fn curve(p: [(f64, f64); 4]) -> Points {
    let mut out: Vec<f64> = (1..8).map(|k| f64::from(k) / 8.0).collect();
    let mut axis = |v: [f64; 4]| {
        let (a, b, c) = (-v[0] + 3.0 * v[1] - 3.0 * v[2] + v[3], 2.0 * (v[0] - 2.0 * v[1] + v[2]), v[1] - v[0]);
        let q = b * b - 4.0 * a * c;
        let roots = if abs(a) < 1e-9 {
            if abs(b) > 1e-9 { vec![-c / b] } else { vec![] }
        } else if q >= 0.0 {
            vec![(-b + sqrt(q)) / (2.0 * a), (-b - sqrt(q)) / (2.0 * a)]
        } else {
            vec![]
        };
        out.extend(roots.into_iter().filter(|t| *t > 0.0 && *t < 1.0));
    };
    axis([p[0].0, p[1].0, p[2].0, p[3].0]);
    axis([p[0].1, p[1].1, p[2].1, p[3].1]);
    out.sort_by(f64::total_cmp);
    let point = |t: f64| {
        let u = 1.0 - t;
        let f = |a: f64, b: f64, c: f64, d: f64| u * u * u * a + 3.0 * u * u * t * b + 3.0 * u * t * t * c + t * t * t * d;
        (f(p[0].0, p[1].0, p[2].0, p[3].0), f(p[0].1, p[1].1, p[2].1, p[3].1))
    };
    out.into_iter().map(point).chain([p[3]]).collect()
}

/// The pages of a PDF of ours.
pub fn read(bytes: &[u8]) -> Result<Vec<Page>, String> {
    let parsed = pdf_parse::parse_pdf(bytes)?;
    let mut doc = Doc { objs: parsed.objs, cache: HashMap::new(), fonts: HashMap::new(), images: HashMap::new() };
    let root = doc.load(&Obj::Ref(parsed.root as usize));
    let tree = doc.load(root.get("Pages").ok_or("no /Pages")?);
    let kids: Vec<Obj> = tree.get("Kids").map(|k| k.arr().to_vec()).unwrap_or_default();
    let index: HashMap<usize, usize> =
        kids.iter().enumerate().filter_map(|(i, k)| if let Obj::Ref(n) = k { Some((*n, i)) } else { None }).collect();
    let mut out = Vec::new();
    for kid in &kids {
        let page = doc.load(kid);
        let b: Vec<f64> = page.get("MediaBox").map(|b| b.arr().iter().map(Obj::num).collect()).unwrap_or_default();
        let [_, _, w, h] = b[..] else { return Err("a page without a box".into()) };
        let res = doc.load(page.get("Resources").ok_or("no /Resources")?);
        let data = doc.data(page.get("Contents").ok_or("no /Contents")?)?;
        let black = Paint::Rgb("000000".into());
        let state = State {
            ctm: IDENT,
            clip: [0.0, 0.0, w, h],
            around: [0.0, 0.0, w, h],
            clips: Vec::new(),
            fill: black.clone(),
            stroke: black,
            fa: 1.0,
            sa: 1.0,
            width: 1.0,
            dash: false,
            font: None,
            size: 1.0,
            spacing: 0.0,
            rise: 0.0,
            mode: 0,
        };
        let mut r = Reader { doc: &mut doc, page: Page::new(w, h), glyphs: Vec::new(), clipped: Vec::new(), after: (f64::NAN, f64::NAN) };
        r.run(&data, &res, state, 0)?;
        let (mut done, glyphs) = (r.page, r.glyphs);
        done.off = off_page(&glyphs, w, h);
        done.lines = group(glyphs, w, h);
        for a in page.get("Annots").map(|a| a.arr().to_vec()).unwrap_or_default() {
            let a = doc.load(&a);
            let r: Vec<f64> = a.get("Rect").map(|r| r.arr().iter().map(Obj::num).collect()).unwrap_or_default();
            let [x0, y0, x1, y1] = r[..] else { continue };
            let to = match (a.get("A").and_then(|a| a.get("URI")), a.get("Dest").and_then(|d| d.arr().first())) {
                (Some(Obj::Str(u)), _) => format!("uri:{}", String::from_utf8_lossy(u)),
                (_, Some(Obj::Ref(n))) => format!("page:{}", index.get(n).map_or(-1, |i| *i as i64)),
                _ => "?".into(),
            };
            done.links.push(([x0, h - y1, x1, h - y0], to));
        }
        out.push(done);
    }
    Ok(out)
}
