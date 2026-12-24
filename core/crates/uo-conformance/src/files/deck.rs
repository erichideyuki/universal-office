//! A presentation as the lines of `dump.rs`, read from its XML, each value as the reader of the slide gets it (what the
//! slide does not say comes from its layout, its master, the defaults and the theme):
//!
//! ```text
//! slide 0; bg=F4F4F0; hidden=1; trans=fade     the slide, its solid background and its transition
//! sp 0.1; x=240; y=128; w=7200; h=330 …        a shape (`pic`, `cxnSp`, `tbl`, `chart`), in the order of the slide: its box
//!                                              on the slide in master units (1/576 inch), rotation (degrees) and flips,
//!                                              geometry, fill and line (`none`, a colour, `grad`…); of a line its width
//!                                              (points), its `dash`, its ends (`head=oval/med/med`, `tail`: kind, width,
//!                                              length); of a box with text its `wrap`, `vert` and `anchor`
//! t 0: TEXT                                    a paragraph
//! p algn=ctr; lvl=1                            its alignment and its level, when not left and 0
//! r N; b=1; color=…; sz=20                     the size, font, colour, bold, italic, underline of the next N characters
//! anim 0.2; effect=entr/10/0; on=clickEffect   an animation, in the order of the timeline
//! ```
//!
//! What is the default (a solid line without ends, a horizontal text at the top that wraps) is left out. `~` is a colour that
//! is a shade of another one (its arithmetic is not repeated here). Not described: the layouts and masters by themselves, the
//! insets, columns and autofit of a box, paragraph spacing, indents and bullets, the format of the cells of a table, effects,
//! the crop of pictures, notes and the content of charts.

use std::fmt::Write as _;

use uo_jsnum::math::round;
use uo_opc::Package;
use uo_opc::xml::{Document, Element};

use super::book::{kid, kids, part, target};
use super::dump::{Props, line, props};

/// The slides in the order of the show.
pub fn slides(pkg: &Package) -> Result<Vec<String>, String> {
    let p = part(pkg, PRESENTATION)?.ok_or("no ppt/presentation.xml")?;
    let mut out = Vec::new();
    for s in kid(p.root(), "sldIdLst").into_iter().flat_map(|l| kids(l, "sldId")) {
        let id = s.attrs().find(|a| a.name.ends_with(":id")).map(|a| a.value).unwrap_or_default();
        out.push(target(pkg, PRESENTATION, id)?.ok_or("a slide without a part")?);
    }
    Ok(out)
}

const PRESENTATION: &str = "ppt/presentation.xml";

/// Visits the elements under `e`, without the alternatives for older readers.
pub fn visit<'d>(e: Element<'d>, f: &mut impl FnMut(Element<'d>)) {
    for c in e.child_elements().filter(|c| c.local_name() != "Fallback") {
        f(c);
        visit(c, f);
    }
}

/// The text of a paragraph (`a:p`).
pub fn paragraph(p: Element<'_>) -> String {
    p.child_elements().filter_map(piece).collect()
}

/// The text of a run, a field or a line break.
fn piece(r: Element<'_>) -> Option<String> {
    match r.local_name() {
        "r" | "fld" => Some(kid(r, "t").map(|t| t.text_content()).unwrap_or_default()),
        "br" => Some("\u{b}".into()),
        _ => None,
    }
}

/// Element by its path of local names.
fn at<'d>(e: Element<'d>, path: &[&'static str]) -> Option<Element<'d>> {
    path.iter().try_fold(e, |e, n| kid(e, n))
}

/// What a slide takes its defaults from (a workbook only has the theme).
#[derive(Default)]
pub struct Deck {
    pub layout: Option<Document>,
    pub master: Option<Document>,
    pub theme: Option<Document>,
    pub presentation: Option<Document>,
}

impl Deck {
    fn of(pkg: &Package, slide: &str) -> Result<Deck, String> {
        let next = |of: Option<&String>, kind: &str| of.map_or(Ok(None), |of| related(pkg, of, kind));
        let layout = related(pkg, slide, "slideLayout")?;
        let master = next(layout.as_ref(), "slideMaster")?;
        let theme = next(master.as_ref(), "theme")?;
        let read = |name: Option<String>| name.map_or(Ok(None), |n| part(pkg, &n));
        Ok(Deck { layout: read(layout)?, master: read(master)?, theme: read(theme)?, presentation: part(pkg, PRESENTATION)? })
    }

    /// The colour of a fill (`a:solidFill`, or whatever holds a colour) or of a `fontRef`: `RRGGBB`.
    fn color(&self, holder: Element<'_>) -> Option<String> {
        let c = holder.child_elements().find(|c| c.local_name().ends_with("Clr"))?;
        if c.child_elements().any(|m| m.local_name() != "alpha") {
            return Some("~".into());
        }
        let val = c.attr("val").unwrap_or_default();
        Some(match c.local_name() {
            "srgbClr" => val.to_uppercase(),
            "sysClr" => c.attr("lastClr").unwrap_or("~").to_uppercase(),
            "schemeClr" => self.scheme(val).unwrap_or_else(|| "~".into()),
            _ => "~".into(),
        })
    }

    fn scheme(&self, name: &str) -> Option<String> {
        let map = self.master.as_ref().and_then(|m| kid(m.root(), "clrMap"));
        let plain = [("tx1", "dk1"), ("bg1", "lt1"), ("tx2", "dk2"), ("bg2", "lt2")];
        let plain = || plain.iter().find(|p| p.0 == name).map_or(name, |p| p.1);
        let name = map.and_then(|m| m.attr(name)).unwrap_or_else(plain);
        let colors = at(self.theme.as_ref()?.root(), &["themeElements", "clrScheme"])?;
        let c = colors.child_elements().find(|c| c.local_name() == name)?.child_elements().next()?;
        c.attr("lastClr").or(c.attr("val")).map(str::to_uppercase)
    }

    /// `none`, a colour, or the kind of the fill of `e`.
    fn fill(&self, e: Element<'_>) -> Option<String> {
        let f = e.child_elements().find(|c| c.local_name().ends_with("Fill"))?;
        Some(match f.local_name() {
            "solidFill" => self.color(f).unwrap_or_else(|| "~".into()),
            kind => kind.trim_end_matches("Fill").replace("no", "none"),
        })
    }

    /// The typeface, `+mn-lt` and `+mj-lt` from the theme.
    fn face(&self, name: &str) -> String {
        let kind = match name.get(..3) {
            Some("+mn") => "minorFont",
            Some("+mj") => "majorFont",
            _ => return name.to_owned(),
        };
        let of = self.theme.as_ref().and_then(|t| at(t.root(), &["themeElements", "fontScheme", kind, "latin"]));
        of.and_then(|f| f.attr("typeface")).unwrap_or(name).to_owned()
    }

    /// The shapes of the layout and of the master a placeholder stands for.
    fn placeholders(&self, ph: Element<'_>) -> Vec<Element<'_>> {
        let (kind, idx) = (ph.attr("type").unwrap_or("obj"), ph.attr("idx"));
        let find = |d: &'_ Option<Document>, ok: &dyn Fn(Element<'_>) -> bool| {
            d.as_ref().and_then(|d| {
                let tree = at(d.root(), &["cSld", "spTree"])?;
                let mut found = None;
                visit(tree, &mut |e| {
                    if e.local_name() == "sp" && found.is_none() && placeholder(e).is_some_and(ok) {
                        found = Some(e.id());
                    }
                });
                found
            })
        };
        let base = |k: &str| {
            match k {
                "ctrTitle" | "title" => "title",
                "dt" | "ftr" | "sldNum" => return k.to_owned(),
                _ => "body",
            }
            .to_owned()
        };
        let same = |p: Element<'_>| p.attr("type").unwrap_or("obj") == kind;
        let layout = find(&self.layout, &|p| p.attr("idx") == idx && idx.is_some())
            .or_else(|| find(&self.layout, &|p| same(p) && idx != Some("4294967295")));
        let master = find(&self.master, &|p| base(p.attr("type").unwrap_or("obj")) == base(kind));
        fn of(d: &Option<Document>, id: Option<uo_opc::xml::ElementId>) -> Option<Element<'_>> {
            d.as_ref()?.root().descendants().find(|e| Some(e.id()) == id)
        }
        [of(&self.layout, layout), of(&self.master, master)].into_iter().flatten().collect()
    }

    /// The styles the text of a shape goes through, the nearest first.
    fn styles(&self, sp: Option<Element<'_>>) -> Vec<Element<'_>> {
        let ph = sp.and_then(placeholder);
        let mut out: Vec<Element<'_>> = Vec::new();
        if let Some(ph) = ph {
            out.extend(self.placeholders(ph).into_iter().filter_map(|s| at(s, &["txBody", "lstStyle"])));
            let kind = match ph.attr("type").unwrap_or("obj") {
                "title" | "ctrTitle" => "titleStyle",
                "dt" | "ftr" | "sldNum" => "otherStyle",
                _ => "bodyStyle",
            };
            out.extend(self.master.as_ref().and_then(|m| at(m.root(), &["txStyles", kind])));
        }
        out.extend(self.presentation.as_ref().and_then(|p| kid(p.root(), "defaultTextStyle")));
        out
    }

    /// Where a shape is, its geometry, fill and line, and how its text is in it.
    pub fn shape(&self, e: Element<'_>, place: Place) -> Props {
        let mut p = Props::new();
        let own = kid(e, "spPr");
        let above = placeholder(e).map(|ph| self.placeholders(ph)).unwrap_or_default();
        // the first that says it: the shape, its layout, its master
        let all: Vec<Element<'_>> = own.into_iter().chain(above.iter().filter_map(|s| kid(*s, "spPr"))).collect();
        if let Some(x) = all.iter().find_map(|s| kid(*s, "xfrm")) {
            place.describe(x, &mut p);
        }
        let geom = all.iter().find_map(|s| kid(*s, "prstGeom").and_then(|g| g.attr("prst")).or(kid(*s, "custGeom").map(|_| "path")));
        let style = |k: &'static str| at(e, &["style", k]).filter(|r| r.attr("idx") != Some("0"));
        let styled = |k| style(k).map(|r| self.color(r).unwrap_or_else(|| "~".into()));
        let fill = all.iter().find_map(|s| self.fill(*s)).or_else(|| styled("fillRef"));
        let ln = || all.iter().filter_map(|s| kid(*s, "ln"));
        let stroke = ln().find_map(|l| self.fill(l)).or_else(|| styled("lnRef"));
        let width = ln().find_map(|l| l.attr("w")).and_then(|w| w.parse::<f64>().ok());
        for (k, v) in [("geom", geom.map(str::to_owned)), ("fill", fill), ("line", stroke.clone())] {
            if let Some(v) = v.filter(|v| !matches!(v.as_str(), "none" | "rect")) {
                p.insert(k.into(), v);
            }
        }
        if stroke.is_some_and(|s| s != "none") {
            let of_theme = || {
                let n = style("lnRef")?.attr("idx")?.parse::<usize>().ok()?.checked_sub(1)?;
                let lines = at(self.theme.as_ref()?.root(), &["themeElements", "fmtScheme", "lnStyleLst"])?;
                lines.child_elements().nth(n)
            };
            let of_theme = of_theme();
            // the width a line has when nothing says it
            let w = width.or_else(|| of_theme?.attr("w")?.parse().ok()).unwrap_or(9525.0);
            p.insert("lw".into(), (round(w / 127.0) / 100.0).to_string());
            let dash = |l: Element<'_>| match kid(l, "prstDash") {
                Some(d) => Some(d.attr("val").unwrap_or("solid").to_owned()),
                None => kid(l, "custDash").map(|_| "cust".to_owned()),
            };
            p.extend(ln().chain(of_theme).find_map(dash).filter(|d| d != "solid").map(|d| ("dash".to_owned(), d)));
            for (k, name) in [("head", "headEnd"), ("tail", "tailEnd")] {
                if let Some(end) = ln().chain(of_theme).find_map(|l| kid(l, name)) {
                    let get = |a, or| end.attr(a).unwrap_or(or);
                    if get("type", "none") != "none" {
                        p.insert(k.into(), [get("type", ""), get("w", "med"), get("len", "med")].join("/"));
                    }
                }
            }
        }
        let body = kid(e, "txBody").filter(|b| kids(*b, "p").any(|p| !uo_jsnum::text::trim(&paragraph(p)).is_empty()));
        if let Some(body) = body {
            let of = |b: Element<'_>, k: &str| kid(b, "bodyPr").and_then(|b| b.attr(k)).map(str::to_owned);
            for (k, usual) in [("wrap", "square"), ("vert", "horz"), ("anchor", "t")] {
                let v = of(body, k).or_else(|| above.iter().filter_map(|s| kid(*s, "txBody")).find_map(|b| of(b, k)));
                p.extend(v.filter(|v| v != usual).map(|v| (k.to_owned(), v)));
            }
        }
        p
    }

    /// The look of a run at `level` (from 1).
    fn run(&self, r: Element<'_>, own: Option<Element<'_>>, above: &[Element<'_>], font_ref: Option<Element<'_>>, level: usize) -> Props {
        let name = level_name(level);
        let near = [kid(r, "rPr"), own.and_then(|s| at(s, &[name, "defRPr"]))];
        let near: Vec<Element<'_>> = near.into_iter().flatten().collect();
        let far: Vec<Element<'_>> = above.iter().filter_map(|s| at(*s, &[name, "defRPr"])).collect();
        let all = || near.iter().chain(&far).copied();
        let attr = |k: &str| all().find_map(|p| p.attr(k));
        let on = |k: &str| attr(k).filter(|v| !matches!(*v, "0" | "false" | "none")).map(|_| "1".to_owned());
        let color = near.iter().find_map(|p| self.fill(*p)).or_else(|| font_ref.and_then(|f| self.color(f)));
        let color = color.or_else(|| far.iter().find_map(|p| self.fill(*p))).or_else(|| self.scheme("tx1"));
        let face = all().find_map(|p| kid(p, "latin")).and_then(|f| f.attr("typeface")).unwrap_or("+mn-lt");
        let size = attr("sz").unwrap_or("1800").parse::<f64>().unwrap_or(0.0) / 100.0;
        let list = [
            ("b", on("b")),
            ("i", on("i")),
            ("u", on("u")),
            ("color", color),
            ("font", Some(line(&self.face(face)))),
            ("sz", Some(size.to_string())),
        ];
        list.into_iter().filter_map(|(k, v)| Some((k.to_owned(), v?))).collect()
    }
}

/// The properties of the paragraphs at `level` (from 1) in a list style.
fn level_name(level: usize) -> &'static str {
    ["lvl1pPr", "lvl2pPr", "lvl3pPr", "lvl4pPr", "lvl5pPr", "lvl6pPr", "lvl7pPr", "lvl8pPr", "lvl9pPr"][level.clamp(1, 9) - 1]
}

/// The part of the kind `kind` that `of` depends on.
fn related(pkg: &Package, of: &str, kind: &str) -> Result<Option<String>, String> {
    let (dir, file) = of.rsplit_once('/').unwrap_or(("", of));
    let Some(rels) = part(pkg, &format!("{dir}/_rels/{file}.rels"))? else { return Ok(None) };
    let is = |t: &str| t.rsplit('/').next() == Some(kind);
    let id = rels.root().child_elements().find(|r| r.attr("Type").is_some_and(is)).and_then(|r| r.attr("Id"));
    id.map_or(Ok(None), |id| target(pkg, of, id))
}

fn placeholder(sp: Element<'_>) -> Option<Element<'_>> {
    let nv = sp.child_elements().find(|c| c.local_name().starts_with("nv"))?;
    at(nv, &["nvPr", "ph"])
}

/// How the coordinates of a group become those of the slide: scale and offset.
#[derive(Clone, Copy)]
pub struct Place {
    sx: f64,
    sy: f64,
    dx: f64,
    dy: f64,
}

fn pair(e: Element<'_>, name: &'static str, a: &str, b: &str) -> Option<(f64, f64)> {
    let e = kid(e, name)?;
    Some((e.attr(a)?.parse().ok()?, e.attr(b)?.parse().ok()?))
}

impl Place {
    pub const SLIDE: Place = Place { sx: 1.0, sy: 1.0, dx: 0.0, dy: 0.0 };

    /// Inside the group with this `a:xfrm`.
    fn inside(self, xfrm: Element<'_>) -> Place {
        let get = |n, a, b| pair(xfrm, n, a, b);
        let (Some(off), Some(ext), Some(ch), Some(che)) =
            (get("off", "x", "y"), get("ext", "cx", "cy"), get("chOff", "x", "y"), get("chExt", "cx", "cy"))
        else {
            return self;
        };
        let scale = |a: f64, b: f64| if b == 0.0 { 1.0 } else { a / b };
        let (kx, ky) = (scale(ext.0, che.0), scale(ext.1, che.1));
        Place {
            sx: self.sx * kx,
            sy: self.sy * ky,
            dx: self.dx + self.sx * (off.0 - ch.0 * kx),
            dy: self.dy + self.sy * (off.1 - ch.1 * ky),
        }
    }

    fn describe(self, xfrm: Element<'_>, p: &mut Props) {
        /// EMU in a master unit
        const UNIT: f64 = 1587.5;
        let mut set = |k: &str, v: f64| p.insert(k.into(), round(v / UNIT).to_string());
        if let (Some(off), Some(ext)) = (pair(xfrm, "off", "x", "y"), pair(xfrm, "ext", "cx", "cy")) {
            set("x", off.0 * self.sx + self.dx);
            set("y", off.1 * self.sy + self.dy);
            set("w", ext.0 * self.sx);
            set("h", ext.1 * self.sy);
        }
        if let Some(r) = xfrm.attr("rot").and_then(|r| r.parse::<f64>().ok()).filter(|r| *r != 0.0) {
            p.insert("rot".into(), round(r / 60000.0).to_string());
        }
        for k in ["flipH", "flipV"] {
            if matches!(xfrm.attr(k), Some("1" | "true")) {
                p.insert(k.into(), "1".into());
            }
        }
    }
}

/// The shapes of one slide.
struct Shapes<'a> {
    deck: &'a Deck,
    slide: usize,
    next: [usize; 5],
    out: String,
}

const KINDS: [&str; 5] = ["sp", "pic", "cxnSp", "tbl", "chart"];

impl Shapes<'_> {
    fn walk(&mut self, tree: Element<'_>, place: Place) -> Result<(), String> {
        for e in tree.child_elements() {
            match e.local_name() {
                "grpSp" => self.walk(e, at(e, &["grpSpPr", "xfrm"]).map_or(place, |x| place.inside(x)))?,
                "AlternateContent" => {
                    if let Some(c) = kid(e, "Choice") {
                        self.walk(c, place)?;
                    }
                }
                "sp" | "pic" | "cxnSp" => self.shape(e, place),
                "graphicFrame" => {
                    let mut found = None;
                    visit(e, &mut |c| {
                        if found.is_none() && (c.local_name() == "tbl" || c.name() == "c:chart") {
                            found = Some(c);
                        }
                    });
                    let mut p = Props::new();
                    if let Some(x) = kid(e, "xfrm") {
                        place.describe(x, &mut p);
                    }
                    if let Some(c) = found {
                        self.write(if c.local_name() == "tbl" { "tbl" } else { "chart" }, &p);
                        let mut cells = Vec::new();
                        visit(c, &mut |c| cells.extend((c.local_name() == "txBody").then_some(c)));
                        cells.into_iter().for_each(|b| self.text(b, None));
                    }
                }
                _ => {}
            }
        }
        Ok(())
    }

    fn write(&mut self, kind: &'static str, p: &Props) {
        let n = KINDS.iter().position(|k| *k == kind).unwrap_or(0);
        let _ = writeln!(self.out, "{kind} {}.{}{}", self.slide, self.next[n], props(p));
        self.next[n] += 1;
    }

    fn shape(&mut self, e: Element<'_>, place: Place) {
        let kind = KINDS.iter().find(|k| **k == e.local_name()).unwrap_or(&"sp");
        self.write(kind, &self.deck.shape(e, place));
        if let Some(b) = kid(e, "txBody") {
            self.text(b, Some(e));
        }
    }

    fn text(&mut self, body: Element<'_>, sp: Option<Element<'_>>) {
        let above = self.deck.styles(sp);
        let font_ref = sp.and_then(|s| at(s, &["style", "fontRef"]));
        for p in kids(body, "p") {
            let t = paragraph(p);
            // the text of an automatic field is the day's
            let day = kids(p, "fld").any(|f| f.attr("type").is_some_and(|t| t.starts_with("datetime")));
            if uo_jsnum::text::trim(&t).is_empty() || day {
                continue;
            }
            let _ = writeln!(self.out, "t {}: {}", self.slide, line(&t));
            let level = kid(p, "pPr").and_then(|p| p.attr("lvl")).and_then(|l| l.parse::<usize>().ok()).unwrap_or(0) + 1;
            let mut at_level = kid(body, "lstStyle").into_iter().chain(above.iter().copied()).filter_map(|s| kid(s, level_name(level)));
            let own = kid(p, "pPr").and_then(|p| p.attr("algn"));
            let algn = own.map(str::to_owned).or_else(|| at_level.find_map(|l| l.attr("algn").map(str::to_owned)));
            let mut look = Props::new();
            look.extend(algn.filter(|a| a != "l").map(|a| ("algn".to_owned(), a)));
            look.extend((level > 1).then(|| ("lvl".to_owned(), (level - 1).to_string())));
            if !look.is_empty() {
                let _ = writeln!(self.out, "p {}", props(&look).trim_start_matches("; "));
            }
            let mut runs: Vec<(usize, Props)> = Vec::new();
            for r in p.child_elements() {
                let Some(t) = piece(r) else { continue };
                let look = self.deck.run(r, kid(body, "lstStyle"), &above, font_ref, level);
                match runs.last_mut().filter(|l| l.1 == look) {
                    Some(l) => l.0 += t.chars().count(),
                    None => runs.push((t.chars().count(), look)),
                }
            }
            for (n, look) in runs.iter().filter(|r| r.0 > 0) {
                let _ = writeln!(self.out, "r {n}{}", props(look));
            }
        }
    }
}

pub fn dump(pkg: &Package) -> Result<String, String> {
    let mut out = String::new();
    for (i, path) in slides(pkg)?.iter().enumerate() {
        let d = part(pkg, path)?.ok_or("a slide without a part")?;
        let deck = Deck::of(pkg, path)?;
        let mut p = Props::new();
        if d.root().attr("show") == Some("0") {
            p.insert("hidden".into(), "1".into());
        }
        let bg = |d: &Document| at(d.root(), &["cSld", "bg", "bgPr"]).and_then(|b| deck.fill(b));
        let bg = bg(&d).or_else(|| deck.layout.as_ref().and_then(bg)).or_else(|| deck.master.as_ref().and_then(bg));
        p.extend(bg.map(|b| ("bg".to_owned(), b)));
        let mut anims = Vec::new();
        visit(d.root(), &mut |e| match e.local_name() {
            "transition" => {
                let kind = e.child_elements().find(|c| !matches!(c.local_name(), "sndAc" | "extLst"));
                p.insert("trans".into(), kind.map_or("cut", |k| k.local_name()).into());
                p.extend(e.attr("advTm").map(|t| ("after".to_owned(), t.to_owned())));
            }
            "cTn" if e.attr("presetClass").is_some() => {
                let get = |k| e.attr(k).unwrap_or("0");
                let effect = [get("presetClass"), get("presetID"), get("presetSubtype")].join("/");
                anims.push(Props::from([("effect".to_owned(), effect), ("on".to_owned(), get("nodeType").to_owned())]));
            }
            _ => {}
        });
        let _ = writeln!(out, "slide {i}{}", props(&p));
        let mut shapes = Shapes { deck: &deck, slide: i, next: [0; 5], out: String::new() };
        if let Some(tree) = at(d.root(), &["cSld", "spTree"]) {
            shapes.walk(tree, Place::SLIDE)?;
        }
        out.push_str(&shapes.out);
        for (k, a) in anims.iter().enumerate() {
            let _ = writeln!(out, "anim {i}.{k}{}", props(a));
        }
    }
    Ok(out)
}
