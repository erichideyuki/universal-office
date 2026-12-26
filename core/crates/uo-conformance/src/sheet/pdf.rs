//! What our PDF of a workbook draws, read back from its content streams: the text runs and the painted parts, as
//! `tools/conformance/excel-pages.py` reads them from Excel's PDF. Knows what our writer writes, not PDF in general.

use std::collections::HashMap;
use std::rc::Rc;

use uo_jsnum::math::{abs, atan2, max, min, round, sqrt};
use uo_opc::flate::inflate_zlib;

#[path = "../../../uo-pdf/tests/support/pdf_parse.rs"]
// the slides area reads its own PDF with the same parser
#[allow(dead_code, clippy::duplicate_mod)]
mod pdf_parse;

/// A colour; `None` is a gradient or a pattern.
pub type Color = Option<[u8; 3]>;
/// `x0 y0 x1 y1` from the top left of the page.
pub type Box4 = [f64; 4];

/// A stretch of text in one font, on one baseline.
#[derive(Debug, Clone, PartialEq)]
pub struct Run {
    pub text: String,
    pub x: f64,
    pub base: f64,
    pub size: f64,
    pub look: Look,
    /// where the next glyph would be
    pub end: (f64, f64),
    /// a part of it is inside the clip
    pub seen: bool,
    /// how far its start and its baseline go with the widths of a font no one has: the least and the most of each
    pub moves: [(f64, f64); 2],
}

impl Run {
    /// How far the start and the baseline of `w` are from this one.
    pub fn away(&self, w: &Run) -> (f64, f64) {
        (outside(w.x - self.x, self.moves[0]), outside(w.base - self.base, self.moves[1]))
    }
}

/// How far `d` is outside of a stretch.
pub fn outside(d: f64, (least, most): (f64, f64)) -> f64 {
    max(0.0, max(least - d, d - most))
}

/// How a text looks, besides its size.
#[derive(Debug, Clone, PartialEq)]
pub struct Look {
    pub bold: bool,
    pub italic: bool,
    /// degrees, clockwise
    pub turn: u32,
    pub color: Color,
}

/// A part of a path that was filled (`width` is `None`) or stroked.
#[derive(Debug, Clone, PartialEq)]
pub struct Part {
    pub b: Box4,
    pub color: Color,
    pub width: Option<f64>,
    /// the lengths of the dashes and gaps of a stroke; empty for a whole line
    pub dash: Vec<f64>,
    /// how far into them the line begins, at its left or its top
    pub phase: f64,
    /// as [`Run::moves`], of each side of the box
    pub moves: [(f64, f64); 4],
}

/// What is on a page: the cells, their edges, the headers; and, painted over them, the drawings.
#[derive(Debug, Default)]
pub struct Page {
    pub w: f64,
    pub h: f64,
    pub cells: Vec<Run>,
    pub drawn: Vec<Run>,
    pub parts: Vec<Part>,
    pub drawn_parts: Vec<Part>,
}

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
    fn name(&self) -> &str {
        if let Obj::Name(n) = self { n } else { "" }
    }
}

fn space(c: &u8) -> bool {
    matches!(c, b' ' | b'\n' | b'\r' | b'\t')
}

struct Lexer<'a> {
    b: &'a [u8],
    i: usize,
}

impl Lexer<'_> {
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
            match self.item() {
                Some(Obj::Op(r)) if r == "R" => {
                    out.pop();
                    let n = out.pop().map_or(0.0, |n: Obj| n.num());
                    out.push(Obj::Ref(n as usize));
                }
                Some(o) => out.push(o),
                None => return out,
            }
        }
    }

    fn item(&mut self) -> Option<Obj> {
        while space(self.b.get(self.i)?) {
            self.i += 1;
        }
        let c = self.b[self.i];
        self.i += 1;
        match c {
            b'[' => Some(Obj::Arr(self.list(b']'))),
            b'<' if self.b.get(self.i) == Some(&b'<') => {
                self.i += 1;
                let mut d = HashMap::new();
                let mut items = self.list(b'>').into_iter();
                while let (Some(k), Some(v)) = (items.next(), items.next()) {
                    d.insert(k.name().to_owned(), v);
                }
                Some(Obj::Dict(d))
            }
            b'<' => {
                let s = self.i;
                while self.b.get(self.i).is_some_and(|c| *c != b'>') {
                    self.i += 1;
                }
                let d = |c: u8| char::from(c).to_digit(16).unwrap_or(0) as u8;
                let hex = self.b[s..self.i].chunks(2).map(|p| d(p[0]) << 4 | p.get(1).map_or(0, |c| d(*c))).collect();
                self.i += 1;
                Some(Obj::Str(hex))
            }
            b'(' => {
                // only in the properties of the document, which nothing here reads
                let mut depth = 1;
                while let (true, Some(&c)) = (depth > 0, self.b.get(self.i)) {
                    self.i += if c == b'\\' { 2 } else { 1 };
                    depth += i32::from(c == b'(') - i32::from(c == b')');
                }
                Some(Obj::Str(Vec::new()))
            }
            _ => {
                let s = if c == b'/' { self.i } else { self.i - 1 };
                while self.b.get(self.i).is_some_and(|c| !space(c) && !b"[]()<>/".contains(c)) {
                    self.i += 1;
                }
                let w = String::from_utf8_lossy(&self.b[s..self.i]).into_owned();
                Some(if c == b'/' { Obj::Name(w) } else { w.parse().map_or(Obj::Op(w), Obj::Num) })
            }
        }
    }
}

type M = [f64; 6];
const IDENT: M = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0];

/// `m` first, then `n`.
fn mul(m: M, n: M) -> M {
    let (x, y) = (|a: f64, b: f64| a * n[0] + b * n[2], |a: f64, b: f64| a * n[1] + b * n[3]);
    [x(m[0], m[1]), y(m[0], m[1]), x(m[2], m[3]), y(m[2], m[3]), x(m[4], m[5]) + n[4], y(m[4], m[5]) + n[5]]
}

fn at(m: M, x: f64, y: f64) -> (f64, f64) {
    (m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5])
}

fn hull(p: &[(f64, f64)]) -> Box4 {
    p.iter().fold([f64::INFINITY, f64::INFINITY, f64::NEG_INFINITY, f64::NEG_INFINITY], |b, p| {
        [min(b[0], p.0), min(b[1], p.1), max(b[2], p.0), max(b[3], p.1)]
    })
}

pub fn cut(a: Box4, b: Box4) -> Box4 {
    [max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])]
}

#[derive(Default)]
struct Font {
    bold: bool,
    italic: bool,
    text: HashMap<u16, String>,
    widths: HashMap<u16, f64>,
}

struct Doc<'a> {
    objs: Vec<&'a [u8]>,
    fonts: HashMap<usize, Rc<Font>>,
}

impl Doc<'_> {
    fn body(&self, o: &Obj) -> &[u8] {
        if let Obj::Ref(n) = o { self.objs.get(n.wrapping_sub(1)).copied().unwrap_or_default() } else { &[] }
    }

    /// The object `o` stands for (a stream: its dictionary).
    fn load(&self, o: &Obj) -> Obj {
        if let Obj::Ref(_) = o { Lexer { b: self.body(o), i: 0 }.item().unwrap_or(Obj::Num(0.0)) } else { o.clone() }
    }

    fn data(&self, o: &Obj) -> Result<Vec<u8>, String> {
        let body = self.body(o);
        let from = body.windows(8).position(|w| w == b"\nstream\n").ok_or("no stream")? + 8;
        let raw = body.get(from..body.len().saturating_sub(10)).ok_or("a short stream")?;
        if self.load(o).get("Filter").is_some_and(|f| f.name() == "FlateDecode") {
            return inflate_zlib(raw, None, 1 << 28).map_err(|e| format!("{e:?}"));
        }
        Ok(raw.to_vec())
    }

    /// `res[kind][name]`, not loaded.
    fn resource(&self, res: &Obj, kind: &str, name: &str) -> Result<Obj, String> {
        let group = res.get(kind).map(|g| self.load(g));
        group.as_ref().and_then(|g| g.get(name)).cloned().ok_or_else(|| format!("no /{kind} /{name}"))
    }

    fn font(&mut self, o: &Obj) -> Result<Rc<Font>, String> {
        let Obj::Ref(n) = o else { return Err("a font is a reference".into()) };
        if let Some(f) = self.fonts.get(n) {
            return Ok(Rc::clone(f));
        }
        let d = self.load(o);
        let name = d.get("BaseFont").map_or("", Obj::name).to_lowercase();
        let mut f = Font { bold: name.contains("bold"), italic: name.contains("italic"), ..Font::default() };
        let cmap = self.data(d.get("ToUnicode").ok_or("a font without /ToUnicode")?)?;
        let mut lex = Lexer { b: &cmap, i: 0 };
        let (mut glyph, mut on) = (None, false);
        while let Some(o) = lex.item() {
            match o {
                Obj::Op(w) if w == "beginbfchar" => (on, glyph) = (true, None),
                Obj::Op(w) if w == "endbfchar" => on = false,
                Obj::Op(w) if w == "beginbfrange" => return Err("a /ToUnicode with ranges".into()),
                Obj::Str(s) if on => match glyph.take() {
                    None => glyph = Some(u16::from_be_bytes([s[0], s[1]])),
                    Some(g) => {
                        let units: Vec<u16> = s.as_chunks().0.iter().map(|p| u16::from_be_bytes(*p)).collect();
                        f.text.insert(g, String::from_utf16_lossy(&units));
                    }
                },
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
}

#[derive(Clone)]
struct State {
    ctm: M,
    clip: Box4,
    fill: Color,
    stroke: Color,
    /// the opacity of a fill and of a stroke
    alpha: (f64, f64),
    width: f64,
    dash: Vec<f64>,
    phase: f64,
    font: Rc<Font>,
    size: f64,
    spacing: f64,
    rise: f64,
    mode: u8,
}

fn rgb(a: &[Obj]) -> Color {
    let c = |i: usize| round(min(1.0, max(0.0, a.get(if a.len() == 1 { 0 } else { i }).map_or(0.0, Obj::num))) * 255.0) as u8;
    Some([c(0), c(1), c(2)])
}

struct Reader<'a, 'b> {
    doc: &'b mut Doc<'a>,
    page: Page,
    /// the drawings have begun
    drawing: bool,
    /// a text object began: the next glyph starts a run
    fresh: bool,
}

impl Reader<'_, '_> {
    /// A part that is filled, or stroked: `pen` is then what the matrix scales a line by.
    fn part(&mut self, s: &State, points: &[(f64, f64)], color: Color, pen: Option<f64>) {
        let whole = hull(points);
        let b = cut(whole, s.clip);
        // outside of the clip, or only a sliver of it at the border
        if (0..2).any(|i| b[i + 2] - b[i] < min(0.05, whole[i + 2] - whole[i])) {
            return;
        }
        let h = self.page.h;
        let dash = pen.map_or(Vec::new(), |k| s.dash.iter().map(|d| d * k).collect());
        // what the clip leaves out of a line that goes across or down
        let cut = max(b[0] - whole[0], whole[3] - b[3]);
        let phase = pen.map_or(0.0, |k| s.phase * k) + cut;
        let part =
            Part { b: [b[0], h - b[3], b[2], h - b[1]], color, width: pen.map(|k| s.width * k), dash, phase, moves: Default::default() };
        if self.drawing { &mut self.page.drawn_parts } else { &mut self.page.parts }.push(part);
    }

    fn show(&mut self, s: &State, tm: &mut M, data: &[u8]) {
        let runs = if self.drawing { &mut self.page.drawn } else { &mut self.page.cells };
        for g in data.as_chunks().0.iter().map(|p| u16::from_be_bytes(*p)) {
            let w = s.font.widths.get(&g).copied().unwrap_or(1000.0) / 1000.0;
            let m = mul([s.size, 0.0, 0.0, s.size, 0.0, s.rise], mul(*tm, s.ctm));
            *tm = mul([1.0, 0.0, 0.0, 1.0, w * s.size + s.spacing, 0.0], *tm);
            let ((x, y), (ex, ey)) = (at(m, 0.0, 0.0), at(m, w, 0.0));
            let inside = max(x, ex) > s.clip[0] && min(x, ex) < s.clip[2];
            // (the clip of a drawing is its pane: a line over or under it is not seen either)
            let high = abs(m[3] * 0.8);
            let inside = inside && (!self.drawing || y + high > s.clip[1] && y < s.clip[3]);
            if s.mode == 3 || s.alpha.0 < 0.005 {
                continue;
            }
            let (base, end) = (self.page.h - y, (ex, self.page.h - ey));
            let turn = round(atan2(-m[1], m[0]) * 180.0 / std::f64::consts::PI);
            let turn = (if turn < 0.0 { turn + 360.0 } else { turn }) as u32 % 360;
            let look = Look { bold: s.font.bold, italic: s.font.italic, turn, color: if s.mode == 1 { s.stroke } else { s.fill } };
            let size = round(sqrt(m[2] * m[2] + m[3] * m[3]) * 100.0) / 100.0;
            let text = s.font.text.get(&g).map(String::as_str).unwrap_or_default();
            // in a drawing a line is one run, also when it comes in several text objects
            let near = |l: &&mut Run| l.look == look && l.size == size && abs(l.end.0 - x) + abs(l.end.1 - base) < max(0.6, size * 0.2);
            if let Some(l) = runs.last_mut().filter(|_| !self.fresh || self.drawing).filter(near) {
                l.text += text;
                l.end = end;
                l.seen |= inside;
            } else {
                runs.push(Run { text: text.to_owned(), x, base, size, look, end, seen: inside, moves: Default::default() });
            }
            self.fresh = false;
        }
    }

    fn run(&mut self, data: &[u8], res: &Obj, mut s: State, depth: usize) -> Result<(), String> {
        let mut lex = Lexer { b: data, i: 0 };
        let mut a: Vec<Obj> = Vec::new();
        let mut stack: Vec<State> = Vec::new();
        let mut path: Vec<Vec<(f64, f64)>> = Vec::new();
        let mut clip = false;
        let mut tm = IDENT;
        while let Some(o) = lex.item() {
            let Obj::Op(op) = o else {
                a.push(o);
                continue;
            };
            let n = |i: usize| a.get(i).map_or(0.0, Obj::num);
            let name = a.first().map_or("", Obj::name);
            match op.as_str() {
                "q" => stack.push(s.clone()),
                "Q" => s = stack.pop().unwrap_or(s),
                "cm" => s.ctm = mul(std::array::from_fn(n), s.ctm),
                "m" | "l" | "c" => {
                    if op == "m" || path.is_empty() {
                        path.push(Vec::new());
                    }
                    if let Some(p) = path.last_mut() {
                        if let ("c", Some(&from)) = (op.as_str(), p.last()) {
                            // the box of a curve is not the one of the points that steer it
                            let [b, c, d] = [0, 2, 4].map(|i| at(s.ctm, n(i), n(i + 1)));
                            p.extend(crate::slides::pdf::curve([from, b, c, d]));
                            a.clear();
                            continue;
                        }
                        p.extend((0..a.len() / 2).map(|i| at(s.ctm, n(2 * i), n(2 * i + 1))));
                    }
                }
                "re" => {
                    let (x, y, w, h) = (n(0), n(1), n(2), n(3));
                    path.push([(x, y), (x + w, y), (x + w, y + h), (x, y + h)].map(|p| at(s.ctm, p.0, p.1)).to_vec());
                }
                // the drawings begin with the defaults of the graphics state (`uo_pptx::pdf::Overlay::paint`)
                "M" => self.drawing |= depth == 0,
                "h" | "EMC" | "BMC" | "BDC" | "J" | "j" | "ri" | "i" | "cs" | "CS" | "ET" => {}
                "BT" => self.fresh = true,
                "W" | "W*" => clip = true,
                "f" | "f*" | "S" | "B" | "B*" | "n" => {
                    for p in &path {
                        if op.starts_with(['f', 'B']) && s.alpha.0 > 0.0 {
                            self.part(&s, p, s.fill, None);
                        }
                        if op.starts_with(['S', 'B']) && s.alpha.1 > 0.0 {
                            self.part(&s, p, s.stroke, Some(sqrt(abs(s.ctm[0] * s.ctm[3] - s.ctm[1] * s.ctm[2]))));
                        }
                    }
                    if clip && !path.is_empty() {
                        s.clip = cut(s.clip, hull(&path.concat()));
                    }
                    path.clear();
                    clip = false;
                }
                "sh" => {
                    let c = s.clip;
                    self.part(&s, &[(c[0], c[1]), (c[2], c[3])], None, None);
                }
                "w" => s.width = n(0),
                "d" => {
                    s.dash = a.first().map_or(&[][..], Obj::arr).iter().map(Obj::num).collect();
                    s.phase = n(1);
                }
                "g" | "rg" => s.fill = rgb(&a),
                "G" | "RG" => s.stroke = rgb(&a),
                "scn" => s.fill = None,
                "SCN" => s.stroke = None,
                "gs" => {
                    let g = self.doc.load(&self.doc.resource(res, "ExtGState", name)?);
                    s.alpha = (g.get("ca").map_or(s.alpha.0, Obj::num), g.get("CA").map_or(s.alpha.1, Obj::num));
                }
                "Do" => {
                    let x = self.doc.resource(res, "XObject", name)?;
                    let d = self.doc.load(&x);
                    // the pictures are compared apart (`export::printed_pages`)
                    if d.get("Subtype").map_or("", Obj::name) == "Image" && !self.drawing {
                        // the gradient of a cell
                        let corners = [(0.0, 0.0), (1.0, 1.0)].map(|p| at(s.ctm, p.0, p.1));
                        self.part(&s, &corners, None, None);
                    }
                    if d.get("Subtype").map_or("", Obj::name) == "Form" && depth < 12 {
                        let mut t = s.clone();
                        if let [a, b, c, d, e, f] = d.get("Matrix").map_or(&[][..], Obj::arr) {
                            t.ctm = mul([a, b, c, d, e, f].map(Obj::num), s.ctm);
                        }
                        let inner = d.get("Resources").map(|r| self.doc.load(r));
                        let data = self.doc.data(&x)?;
                        self.run(&data, inner.as_ref().unwrap_or(res), t, depth + 1)?;
                    }
                }
                "Tf" => {
                    s.font = self.doc.font(&self.doc.resource(res, "Font", name)?)?;
                    s.size = n(1);
                }
                "Tc" => s.spacing = n(0),
                "Ts" => s.rise = n(0),
                "Tr" => s.mode = n(0) as u8,
                "Tm" => {
                    tm = std::array::from_fn(n);
                    self.fresh = true;
                }
                "Tj" | "TJ" => {
                    for v in if op == "Tj" { &a[..] } else { a.first().map_or(&[][..], Obj::arr) } {
                        match v {
                            Obj::Str(t) => self.show(&s, &mut tm, t),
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

/// The pages of a PDF of ours.
pub fn read(bytes: &[u8]) -> Result<Vec<Page>, String> {
    let parsed = pdf_parse::parse_pdf(bytes)?;
    let mut doc = Doc { objs: parsed.objs, fonts: HashMap::new() };
    let tree = doc.load(doc.load(&Obj::Ref(parsed.root as usize)).get("Pages").ok_or("no /Pages")?);
    let mut out = Vec::new();
    for kid in tree.get("Kids").map_or(&[][..], Obj::arr) {
        let page = doc.load(kid);
        let [_, _, w, h] = page.get("MediaBox").map_or(&[][..], Obj::arr) else { return Err("a page without a box".into()) };
        let (w, h) = (w.num(), h.num());
        let res = doc.load(page.get("Resources").ok_or("no /Resources")?);
        let data = doc.data(page.get("Contents").ok_or("no /Contents")?)?;
        let black = Some([0; 3]);
        let state = State {
            ctm: IDENT,
            clip: [0.0, 0.0, w, h],
            fill: black,
            stroke: black,
            alpha: (1.0, 1.0),
            width: 1.0,
            dash: Vec::new(),
            phase: 0.0,
            font: Rc::default(),
            size: 1.0,
            spacing: 0.0,
            rise: 0.0,
            mode: 0,
        };
        let mut r = Reader { doc: &mut doc, page: Page { w, h, ..Page::default() }, drawing: false, fresh: true };
        r.run(&data, &res, state, 0)?;
        out.push(r.page);
    }
    Ok(out)
}
