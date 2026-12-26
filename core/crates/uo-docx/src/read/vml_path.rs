//! The geometry of a `v:shape`: its `path` (or that of the `v:shapetype` it names) with the formulas and the adjust values,
//! as the numeric paths of a custom geometry. Word draws every VML shape from these, not from the DrawingML preset of the
//! same number. Not read: the `limo` stretch point, and `v:path` flags other than the letters `nf` and `ns` of the path.
//!
//! Measured in Word (corpus word/vmlpath, rc-vml).

use uo_drawingml::{CustCmd, CustPath};
use uo_jsnum::math;
use uo_jsnum::parse::parse_float;
use uo_jsnum::text::{is_js_space, split_js_space, trim};
use uo_opc::xml::Element;

/// The most formulas, path values and arcs of one shape that are read: a real one has some dozens.
const MAX_FORMULAS: usize = 1024;
const MAX_VALUES: usize = 65_536;

/// What a `v:shapetype` says of the geometry of its shapes.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct ShapeType {
    path: String,
    formulas: Vec<String>,
    adj: String,
    size: String,
    origin: String,
    rect: String,
    /// `filled="f"`, `stroked="f"`: the shapes that do not say have no fill, or no outline
    unfilled: bool,
    unstroked: bool,
}

impl ShapeType {
    /// Reads a `v:shapetype`, or the same attributes of a `v:shape` of its own.
    #[must_use]
    pub fn read(el: Element<'_>) -> ShapeType {
        let attr = |k: &str| el.attr(k).unwrap_or("").to_string();
        let eqn = |f: Element<'_>| f.attr("eqn").unwrap_or("").to_string();
        let formulas = el.first_child("v:formulas").map(|f| f.children_named("v:f").take(MAX_FORMULAS).map(eqn).collect());
        ShapeType {
            path: el.attr("path").or_else(|| el.first_child("v:path").and_then(|p| p.attr("v"))).unwrap_or("").to_string(),
            formulas: formulas.unwrap_or_default(),
            adj: attr("adj"),
            unfilled: matches!(el.attr("filled"), Some("f" | "false")),
            unstroked: matches!(el.attr("stroked"), Some("f" | "false")),
            size: attr("coordsize"),
            origin: attr("coordorigin"),
            // (several: for other values of the adjust, and the first is the default one)
            rect: el.first_child("v:path").and_then(|p| p.attr("textboxrect")).unwrap_or("").split(';').next().unwrap_or("").to_string(),
        }
    }
}

impl ShapeType {
    /// What reading the geometry of one shape of this type takes (characters).
    #[must_use]
    pub fn cost(&self) -> usize {
        self.formulas.iter().fold(self.path.len() + self.adj.len(), |n, f| n + f.len())
    }

    /// A type that says no more than `filled="f"`.
    #[must_use]
    pub fn without_fill() -> ShapeType {
        ShapeType { unfilled: true, ..ShapeType::default() }
    }

    /// The built-in arc: from the top to the right side.
    #[must_use]
    pub fn arc() -> ShapeType {
        let path = "wr-21600,,21600,43200,,,21600,21600nfewr-21600,,21600,43200,,,21600,21600l,21600nsxe";
        ShapeType { path: path.into(), size: "21600,21600".into(), ..ShapeType::without_fill() }
    }

    /// Takes from the look of the shape `el` what the type says it does not have.
    pub fn bare(&self, el: Element<'_>, style: &mut crate::model::drawing::ShapeStyle) {
        let says = |k: &str, child: &str| el.attr(k).is_some() || el.first_child(child).is_some_and(|c| c.attr("on").is_some());
        if self.unfilled && !says("filled", "v:fill") {
            style.fill = None;
        }
        if self.unstroked && !says("stroked", "v:stroke") {
            style.line = None;
        }
    }
}

/// What a formula may ask of the shape on the page (twips).
#[derive(Debug, Clone, Copy, Default)]
pub struct OnPage {
    pub w: f64,
    pub h: f64,
    /// 0: no outline
    pub line: f64,
}

/// The geometry of a shape.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Geometry {
    /// `None`: there is no path, or it is the whole rectangle
    pub paths: Option<Vec<CustPath>>,
    /// how far the text's rectangle is from the sides of the box, in fractions of its width and height: left, top, right,
    /// bottom
    pub text: Option<[f64; 4]>,
}

/// The paths and the text rectangle of the shape `el` of the type `ty`.
#[must_use]
pub fn vml_geometry(el: Element<'_>, ty: Option<&ShapeType>, on_page: OnPage) -> Geometry {
    let own = ShapeType::read(el);
    let empty = ShapeType::default();
    let ty = ty.unwrap_or(&empty);
    let of = |a: &'_ str, b: &'_ str| if a.is_empty() { b.to_string() } else { a.to_string() };
    let path = of(&own.path, &ty.path);
    let (w, h) = pair(&of(&own.size, &ty.size), 1000.0);
    let (x0, y0) = pair(&of(&own.origin, &ty.origin), 0.0);
    // an adjust value the shape leaves out is the type's
    let adj = numbers(&own.adj);
    let mut all = numbers(&ty.adj);
    for (i, v) in adj.into_iter().enumerate() {
        match all.get_mut(i) {
            Some(slot) => *slot = v.or(*slot),
            None => all.push(v),
        }
    }
    let adj: Vec<f64> = all.into_iter().map(|v| v.unwrap_or(0.0)).collect();
    let formulas = if own.formulas.is_empty() { &ty.formulas } else { &own.formulas };
    let mut values: Vec<f64> = Vec::with_capacity(formulas.len());
    for f in formulas {
        let v = formula(f, &values, &adj, (w, h), on_page);
        values.push(if v.is_finite() { v } else { 0.0 });
    }
    let rect: Vec<f64> = of(&own.rect, &ty.rect).split(',').take(4).map(|t| value(trim(t), &values, &adj)).collect();
    let text = match *rect {
        [l, t, r, b] if l < r && t < b => Some([(l - x0) / w, (t - y0) / h, (x0 + w - r) / w, (y0 + h - b) / h]),
        _ => None,
    };
    let text = text.filter(|f| f.iter().all(|v| (0.0..1.0).contains(v)) && f.iter().any(|v| *v > 0.0));
    let mut reader = Reader { w, h, x0, y0, out: Vec::new(), cur: (0.0, 0.0), start: (0.0, 0.0), values: &values, adj: &adj };
    reader.read(&path);
    let mut out = reader.out;
    for p in &mut out {
        // (a line has nothing to fill)
        p.fill &= p.cmds.len() > 2;
    }
    out.retain(|p| p.cmds.iter().any(|c| !matches!(c, CustCmd::MoveTo { .. } | CustCmd::Close)) && (p.fill || p.stroke));
    Geometry { paths: (!out.is_empty() && !whole(&out)).then_some(out), text }
}

/// The rectangle of the whole box, that a shape without a geometry is.
fn whole(paths: &[CustPath]) -> bool {
    let [p] = paths else { return false };
    let corners: Vec<(f64, f64)> = p
        .cmds
        .iter()
        .filter_map(|c| match c {
            CustCmd::MoveTo { x, y } | CustCmd::LineTo { x, y } => Some((*x, *y)),
            CustCmd::Close => None,
            _ => Some((f64::NAN, 0.0)),
        })
        .collect();
    let all = [(0.0, 0.0), (0.0, p.h), (p.w, p.h), (p.w, 0.0)];
    p.fill && p.stroke && corners.len() == 4 && all.iter().all(|c| corners.contains(c))
}

/// `a,b`: two numbers, each `default` when it is missing or 0 has no sense (a size).
fn pair(s: &str, default: f64) -> (f64, f64) {
    let v = numbers(s);
    let at = |i: usize| v.get(i).copied().flatten().filter(|v| v.is_finite() && (default == 0.0 || *v != 0.0)).unwrap_or(default);
    (at(0), at(1))
}

/// A list of numbers with commas or spaces; `None`: an empty place.
fn numbers(s: &str) -> Vec<Option<f64>> {
    if trim(s).is_empty() {
        return Vec::new();
    }
    let sep = if s.contains(',') { ',' } else { ' ' };
    s.split(sep).take(64).map(|v| Some(parse_float(v)).filter(|v| v.is_finite())).collect()
}

/// A value of a path or a formula: a number, `@n` (a formula) or `#n` (an adjust value).
fn value(t: &str, values: &[f64], adj: &[f64]) -> f64 {
    let at = |list: &[f64], i: &str| i.parse::<usize>().ok().and_then(|i| list.get(i)).copied().unwrap_or(0.0);
    let v = match t.as_bytes().first() {
        Some(b'@') => at(values, t.get(1..).unwrap_or("")),
        Some(b'#') => at(adj, t.get(1..).unwrap_or("")),
        _ => parse_float(t),
    };
    if v.is_finite() { v } else { 0.0 }
}

/// 1/65536 of a degree, in radians.
const FD: f64 = std::f64::consts::PI / (180.0 * 65_536.0);

/// The value of `v:f eqn`.
fn formula(eqn: &str, values: &[f64], adj: &[f64], (w, h): (f64, f64), on_page: OnPage) -> f64 {
    // a pixel is 0.75 pt
    let px = |v: f64| v / 15.0;
    let mut parts = split_js_space(eqn).filter(|t| !t.is_empty());
    let op = parts.next().unwrap_or("");
    let mut arg = || match parts.next().unwrap_or("0") {
        "width" => w,
        "height" => h,
        "lineDrawn" => f64::from(u8::from(on_page.line > 0.0)),
        "pixelLineWidth" => px(on_page.line),
        "pixelWidth" => px(on_page.w),
        "pixelHeight" => px(on_page.h),
        "emuWidth" => on_page.w * 635.0,
        "emuHeight" => on_page.h * 635.0,
        "xcenter" => w / 2.0,
        "ycenter" => h / 2.0,
        t => value(t, values, adj),
    };
    let (a, b, c) = (arg(), arg(), arg());
    match op {
        "val" => a,
        "sum" => a + b - c,
        "prod" => a * b / if c == 0.0 { 1.0 } else { c },
        "mid" => (a + b) / 2.0,
        "abs" => a.abs(),
        "min" => math::min(a, b),
        "max" => math::max(a, b),
        "if" => {
            if a > 0.0 {
                b
            } else {
                c
            }
        }
        "mod" => math::sqrt(a * a + b * b + c * c),
        "sqrt" => math::sqrt(a),
        "atan2" => math::atan2(b, a) / FD,
        "sin" => a * math::sin(b * FD),
        "cos" => a * math::cos(b * FD),
        "tan" => a * math::tan(b * FD),
        "cosatan2" => a * math::cos(math::atan2(c, b)),
        "sinatan2" => a * math::sin(math::atan2(c, b)),
        "sumangle" => a + b * 65_536.0 - c * 65_536.0,
        "ellipse" => c * math::sqrt(1.0 - (a / b) * (a / b)),
        _ => 0.0,
    }
}

struct Reader<'a> {
    w: f64,
    h: f64,
    x0: f64,
    y0: f64,
    out: Vec<CustPath>,
    cur: (f64, f64),
    start: (f64, f64),
    values: &'a [f64],
    adj: &'a [f64],
}

impl Reader<'_> {
    fn path(&mut self) -> &mut CustPath {
        if self.out.is_empty() {
            self.out.push(CustPath { w: self.w, h: self.h, fill: true, stroke: true, cmds: Vec::new() });
        }
        let last = self.out.len() - 1;
        &mut self.out[last]
    }

    /// The values of a command: a comma without a number before or after it leaves a 0.
    fn values(&self, s: &str) -> Vec<f64> {
        let mut out = Vec::new();
        let mut cur = String::new();
        // a number is due: after a comma, and before one at the start
        let mut due = true;
        for ch in s.chars().chain([' ']) {
            let starts = ch == '@' || ch == '#' || (ch == '-' && !cur.is_empty());
            if (is_js_space(ch) || ch == ',' || starts) && !cur.is_empty() {
                out.push(value(&cur, self.values, self.adj));
                cur.clear();
                due = false;
            }
            if ch == ',' {
                if due {
                    out.push(0.0);
                }
                due = true;
            } else if !is_js_space(ch) {
                cur.push(ch);
            }
        }
        if due && s.contains(',') {
            out.push(0.0);
        }
        out
    }

    fn read(&mut self, path: &str) {
        let mut rest = path;
        let mut left = MAX_VALUES;
        while let Some(i) = rest.find(|c: char| c.is_ascii_alphabetic()) {
            rest = rest.get(i..).unwrap_or("");
            let one = rest.as_bytes().first().copied().unwrap_or(b' ');
            let two = rest.as_bytes().get(1).copied().filter(|c| c.is_ascii_alphabetic());
            let long = matches!((one, two), (b'n' | b'a' | b'w' | b'q' | b'h', Some(_)));
            let op = rest.get(..if long { 2 } else { 1 }).unwrap_or("");
            rest = rest.get(op.len()..).unwrap_or("");
            let end = rest.find(|c: char| c.is_ascii_alphabetic()).unwrap_or(rest.len());
            let mut v = self.values(rest.get(..end).unwrap_or(""));
            v.truncate(left);
            left -= v.len();
            rest = rest.get(end..).unwrap_or("");
            if op == "e" {
                // the next command begins a path of its own, filled and stroked by itself
                self.out.push(CustPath { w: self.w, h: self.h, fill: true, stroke: true, cmds: Vec::new() });
                continue;
            }
            self.command(op, &v);
        }
    }

    fn to(&mut self, x: f64, y: f64) {
        self.cur = (x, y);
        let (x, y) = (x - self.x0, y - self.y0);
        self.path().cmds.push(CustCmd::LineTo { x, y });
    }

    fn begin(&mut self, x: f64, y: f64) {
        (self.cur, self.start) = ((x, y), (x, y));
        let (x, y) = (x - self.x0, y - self.y0);
        self.path().cmds.push(CustCmd::MoveTo { x, y });
    }

    fn curve(&mut self, p: [(f64, f64); 3]) {
        self.cur = p[2];
        let (x0, y0) = (self.x0, self.y0);
        self.path().cmds.push(CustCmd::CubicTo(p.iter().map(|q| [q.0 - x0, q.1 - y0]).collect()));
    }

    fn command(&mut self, op: &str, v: &[f64]) {
        // points in pairs, with a missing last number as 0
        let two = |v: &[f64]| -> Vec<(f64, f64)> {
            v.chunks(2).map(|c| (c.first().copied().unwrap_or(0.0), c.get(1).copied().unwrap_or(0.0))).collect()
        };
        match op {
            "m" => {
                let p = two(v).first().copied().unwrap_or((0.0, 0.0));
                self.begin(p.0, p.1);
            }
            "t" => {
                let p = two(v).first().copied().unwrap_or((0.0, 0.0));
                self.begin(self.cur.0 + p.0, self.cur.1 + p.1);
            }
            "l" => two(v).into_iter().for_each(|p| self.to(p.0, p.1)),
            "r" => two(v).into_iter().for_each(|p| self.to(self.cur.0 + p.0, self.cur.1 + p.1)),
            "c" | "v" => {
                for p in two(v).as_chunks::<3>().0 {
                    let from = if op == "v" { self.cur } else { (0.0, 0.0) };
                    self.curve(p.map(|q| (q.0 + from.0, q.1 + from.1)));
                }
            }
            "x" => {
                self.path().cmds.push(CustCmd::Close);
                self.cur = self.start;
            }
            "nf" => self.path().fill = false,
            "ns" => self.path().stroke = false,
            "ae" | "al" => {
                for a in v.as_chunks::<6>().0 {
                    let [cx, cy, rx, ry, start, sweep] = *a;
                    self.ellipse((cx, cy), (rx, ry), -start * FD, -sweep * FD, op == "ae");
                }
            }
            "at" | "ar" | "wa" | "wr" => {
                for a in v.as_chunks::<8>().0 {
                    let [l, t, r, b, sx, sy, ex, ey] = *a;
                    self.arc_in_box([l, t, r, b], (sx, sy), (ex, ey), op);
                }
            }
            "qx" | "qy" => {
                for (k, p) in two(v).into_iter().enumerate() {
                    self.quadrant(p, (op == "qx") == (k % 2 == 0));
                }
            }
            "qb" => {
                let pts = two(v);
                let n = pts.len();
                for (k, q) in pts.iter().enumerate().take(n.saturating_sub(1)) {
                    let next = pts.get(k + 1).copied().unwrap_or(*q);
                    // between two control points the curve goes through the middle
                    let end = if k + 2 == n { next } else { ((q.0 + next.0) / 2.0, (q.1 + next.1) / 2.0) };
                    let third = |a: f64, b: f64| a + (2.0 / 3.0) * (b - a);
                    let from = self.cur;
                    self.curve([(third(from.0, q.0), third(from.1, q.1)), (third(end.0, q.0), third(end.1, q.1)), end]);
                }
            }
            _ => {}
        }
    }

    /// An arc of the ellipse with the centre `c` and the radii `r`, from the angle `start` (radians, clockwise on screen)
    /// over `sweep`; `line`: with a line from the current point to its beginning, else as a new subpath.
    fn ellipse(&mut self, c: (f64, f64), r: (f64, f64), start: f64, sweep: f64, line: bool) {
        let at = |a: f64| (c.0 + r.0 * math::cos(a), c.1 + r.1 * math::sin(a));
        let from = at(start);
        if line && !self.path().cmds.is_empty() {
            self.to(from.0, from.1);
        } else {
            self.begin(from.0, from.1);
        }
        let whole = 2.0 * std::f64::consts::PI;
        let sweep = math::max(-whole, math::min(whole, sweep));
        if sweep == 0.0 {
            return;
        }
        self.cur = at(start + sweep);
        let deg = 180.0 / std::f64::consts::PI;
        self.path().cmds.push(CustCmd::ArcTo { w_r: r.0, h_r: r.1, st: start * deg, sw: sweep * deg });
    }

    /// The arc of the ellipse in a box between the rays from its centre to two points: `wa` and `wr` clockwise, `at` and `ar`
    /// the other way.
    fn arc_in_box(&mut self, [l, t, r, b]: [f64; 4], from: (f64, f64), to: (f64, f64), op: &str) {
        let (c, radii) = (((l + r) / 2.0, (t + b) / 2.0), ((r - l).abs() / 2.0, (b - t).abs() / 2.0));
        if radii.0 == 0.0 || radii.1 == 0.0 {
            return;
        }
        let angle = |p: (f64, f64)| math::atan2((p.1 - c.1) / radii.1, (p.0 - c.0) / radii.0);
        let whole = 2.0 * std::f64::consts::PI;
        let start = angle(from);
        let mut sweep = angle(to) - start;
        if op.starts_with('w') {
            if sweep <= 0.0 {
                sweep += whole;
            }
        } else if sweep >= 0.0 {
            sweep -= whole;
        }
        self.ellipse(c, radii, start, sweep, matches!(op, "at" | "wa"));
    }

    /// A quarter of an ellipse to `p` that leaves the current point along the x axis (`x`) or the y axis.
    fn quadrant(&mut self, p: (f64, f64), x: bool) {
        let from = self.cur;
        // the constant of the quarter circle
        const K: f64 = 0.552_284_749_830_793_4;
        let (dx, dy) = (p.0 - from.0, p.1 - from.1);
        if x {
            self.curve([(from.0 + dx * K, from.1), (p.0, p.1 - dy * K), p]);
        } else {
            self.curve([(from.0, from.1 + dy * K), (p.0 - dx * K, p.1), p]);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn paths(xml: &str) -> Option<Vec<CustPath>> {
        let doc = uo_opc::xml::parse(xml.to_owned(), &super::super::DOCX).unwrap();
        let root = doc.root();
        let ty = root.first_child("v:shapetype").map(ShapeType::read);
        vml_geometry(root.first_child("v:shape").unwrap(), ty.as_ref(), OnPage::default()).paths
    }

    #[test]
    fn empty_places_are_zero_and_formulas_take_the_adjust_values_of_the_shape() {
        let p = paths(
            "<x><v:shapetype coordsize='21600,21600' adj='16200,5400' path='m@0,l@0@1,0@1xe'>\
             <v:formulas><v:f eqn='val #0'/><v:f eqn='sum height 0 #1'/></v:formulas></v:shapetype>\
             <v:shape adj=',2700'/></x>",
        )
        .unwrap();
        let want = [
            CustCmd::MoveTo { x: 16200.0, y: 0.0 },
            CustCmd::LineTo { x: 16200.0, y: 18900.0 },
            CustCmd::LineTo { x: 0.0, y: 18900.0 },
            CustCmd::Close,
        ];
        assert_eq!((p.len(), p[0].cmds.as_slice()), (1, want.as_slice()));
    }

    #[test]
    fn the_whole_box_is_no_geometry() {
        assert_eq!(paths("<x><v:shapetype coordsize='21600,21600' path='m,l,21600r21600,l21600,xe'/><v:shape/></x>"), None);
        assert_eq!(paths("<x><v:shape/></x>"), None);
    }

    #[test]
    fn each_end_begins_a_path_with_its_own_fill() {
        let p = paths("<x><v:shape coordsize='10,10' path='m,l10,10nfem5,5l0,10nsxe'/></x>").unwrap();
        assert_eq!(p.iter().map(|p| (p.fill, p.stroke)).collect::<Vec<_>>(), [(false, true), (true, false)]);
    }

    #[test]
    fn hostile_paths_end() {
        for path in ["@@@##--,,,", "ae1,2,3,4,1e300,1e300", "wa0,0,0,0,1,1,2,2x", "qx", "m@99999l#7é9e"] {
            paths(&format!("<x><v:shape coordsize='0,0' path='{path}'/></x>"));
        }
    }
}
