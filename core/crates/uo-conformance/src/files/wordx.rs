//! A `.docx` as the lines of `dump.rs`, read from its XML: the effective properties of the paragraphs and characters
//! (defaults, styles, numbering, direct), tables, sections, pictures, fields and notes.
//!
//! Word writes the pictures of a `.doc` as VML and we write DrawingML, and it breaks runs by revision ids: neither is a
//! difference. Not described: the language of the text, the shape inside a picture or a text box (only its size, place and
//! wrap), the look of a table by its style (only what the cells say) and the document properties.

use std::collections::BTreeMap;
use std::fmt::Write as _;

use uo_jsnum::text::trim;
use uo_opc::Package;
use uo_opc::xml::{Document, Element, ParseOptions};

use super::dump::{Props, line, props};

type Map = BTreeMap<String, String>;

/// The text characters of what is not text.
const OBJECT: char = '\u{fffc}';
const NOTE: char = '\u{2020}';

pub fn part(pkg: &Package, name: &str) -> Result<Option<Document>, String> {
    let Some(text) = pkg.part_text(name).map_err(|e| e.to_string())? else { return Ok(None) };
    let options = ParseOptions { raw_capture: &[], ..uo_docx::read::DOCX };
    uo_opc::xml::parse(text.into_owned(), &options).map(Some).map_err(|e| format!("{name}: {e}"))
}

fn val<'d>(e: Element<'d>, child: &str) -> Option<&'d str> {
    e.first_child(child)?.attr("w:val")
}

fn on(e: Element<'_>, child: &str) -> Option<bool> {
    let c = e.first_child(child)?;
    Some(!matches!(c.attr("w:val"), Some("0" | "false" | "off")))
}

/// A border as `style/eighths`, with `/RRGGBB` when it is not black; `none` when it draws nothing.
fn border(e: Element<'_>) -> String {
    match e.attr("w:val") {
        None | Some("nil" | "none") => "none".into(),
        Some(v) => {
            let color = e.attr("w:color").filter(|c| !matches!(*c, "auto" | "000000"));
            let color = color.map(|c| format!("/{}", c.to_uppercase())).unwrap_or_default();
            format!("{v}/{}{color}", e.attr("w:sz").unwrap_or(""))
        }
    }
}

fn read_ppr(e: Option<Element<'_>>) -> Map {
    let mut o = Map::new();
    let Some(e) = e else { return o };
    let mut set = |k: &str, v: String| drop(o.insert(k.into(), v));
    if let Some(v) = val(e, "w:jc") {
        set(
            "jc",
            match v {
                "start" => "left",
                "end" => "right",
                v => v,
            }
            .into(),
        );
    }
    if let Some(i) = e.first_child("w:ind") {
        let get = |a: &str, b: &str| i.attr(a).or_else(|| i.attr(b)).map(str::to_owned);
        for (k, v) in [("left", get("w:left", "w:start")), ("right", get("w:right", "w:end"))] {
            v.into_iter().for_each(|v| set(k, v));
        }
        if let Some(v) = i.attr("w:hanging") {
            set("first", if v == "0" { "0".into() } else { format!("-{v}") });
        } else if let Some(v) = i.attr("w:firstLine") {
            set("first", v.into());
        }
    }
    if let Some(s) = e.first_child("w:spacing") {
        for (k, a) in [("before", "w:before"), ("after", "w:after")] {
            s.attr(a).into_iter().for_each(|v| set(k, v.into()));
        }
        for (k, a) in [("autobefore", "w:beforeAutospacing"), ("autoafter", "w:afterAutospacing")] {
            s.attr(a).into_iter().for_each(|v| set(k, if v == "1" || v == "true" { "1" } else { "0" }.into()));
        }
        if let Some(v) = s.attr("w:line") {
            set("line", format!("{v}/{}", s.attr("w:lineRule").unwrap_or("auto")));
        }
    }
    for k in ["keepNext", "keepLines", "pageBreakBefore", "contextualSpacing", "bidi", "suppressLineNumbers", "suppressAutoHyphens"] {
        on(e, &format!("w:{k}")).into_iter().for_each(|v| set(k, u8::from(v).to_string()));
    }
    on(e, "w:widowControl").into_iter().for_each(|v| set("widows", u8::from(v).to_string()));
    if let Some(n) = e.first_child("w:numPr") {
        val(n, "w:numId").into_iter().for_each(|v| set("numId", v.into()));
        val(n, "w:ilvl").into_iter().for_each(|v| set("ilvl", v.into()));
    }
    if let Some(f) = e.first_child("w:framePr") {
        let of = ["w", "h", "hRule", "x", "y", "xAlign", "yAlign", "hAnchor", "vAnchor", "wrap", "dropCap", "lines"];
        set("frame", of.map(|k| f.attr(&format!("w:{k}")).unwrap_or("")).join("/"));
    }
    val(e, "w:outlineLvl").into_iter().for_each(|v| set("outline", v.into()));
    if let Some(s) = e.first_child("w:shd") {
        set("shd", s.attr("w:fill").unwrap_or("auto").to_uppercase());
    }
    for b in e.first_child("w:pBdr").into_iter().flat_map(Element::child_elements) {
        set(&format!("border-{}", b.local_name()), border(b));
    }
    if let Some(t) = e.first_child("w:tabs") {
        let mut tabs: Vec<(i64, String)> = t
            .children_named("w:tab")
            .map(|t| {
                let leader = t.attr("w:leader").filter(|l| *l != "none").map(|l| format!(":{l}")).unwrap_or_default();
                let pos = t.attr("w:pos").unwrap_or("0");
                (pos.parse().unwrap_or(0), format!("{}@{pos}{leader}", t.attr("w:val").unwrap_or("left")))
            })
            .collect();
        tabs.sort();
        set("tabs", tabs.into_iter().map(|t| t.1).collect::<Vec<_>>().join(","));
    }
    o
}

fn read_rpr(e: Option<Element<'_>>) -> Map {
    let mut o = Map::new();
    let Some(e) = e else { return o };
    let mut set = |k: &str, v: String| drop(o.insert(k.into(), v));
    for k in ["b", "i", "caps", "smallCaps", "strike", "dstrike", "vanish", "outline", "shadow", "emboss", "imprint", "rtl"] {
        on(e, &format!("w:{k}")).into_iter().for_each(|v| set(k, u8::from(v).to_string()));
    }
    for (k, n) in [
        ("u", "w:u"),
        ("sz", "w:sz"),
        ("spacing", "w:spacing"),
        ("position", "w:position"),
        ("scale", "w:w"),
        ("kern", "w:kern"),
        ("vert", "w:vertAlign"),
        ("highlight", "w:highlight"),
        ("em", "w:em"),
        ("rStyle", "w:rStyle"),
    ] {
        val(e, n).into_iter().for_each(|v| set(k, v.into()));
    }
    val(e, "w:color").into_iter().for_each(|v| set("color", v.to_uppercase()));
    if let Some(f) = e.first_child("w:rFonts") {
        for (k, a, t) in
            [("font", "w:ascii", "w:asciiTheme"), ("font-ea", "w:eastAsia", "w:eastAsiaTheme"), ("font-cs", "w:cs", "w:cstheme")]
        {
            let v = f.attr(a).map(str::to_owned).or_else(|| f.attr(t).map(|t| format!("theme:{t}")));
            v.into_iter().for_each(|v| set(k, v));
        }
    }
    if let Some(s) = e.first_child("w:shd") {
        set("shd", s.attr("w:fill").unwrap_or("auto").to_uppercase());
    }
    if let Some(b) = e.first_child("w:bdr") {
        set("border", border(b));
    }
    o
}

struct Style {
    name: String,
    based: Option<String>,
    ppr: Map,
    rpr: Map,
}

struct Level {
    text: String,
    ppr: Map,
}

struct Cx<'p> {
    pkg: &'p Package,
    styles: BTreeMap<String, Style>,
    default_para: Option<String>,
    ppr: Map,
    rpr: Map,
    levels: BTreeMap<(String, String), Level>,
    out: String,
    /// tables, pictures, fields and boxes so far
    count: BTreeMap<&'static str, usize>,
}

/// The properties without the ones that are the same as none.
fn kept(m: Map, defaults: &[(&str, &str)]) -> Props {
    m.into_iter().filter(|(k, v)| !defaults.contains(&(k.as_str(), v.as_str()))).collect()
}

const PARA: &[(&str, &str)] = &[
    ("jc", "left"),
    ("left", "0"),
    ("right", "0"),
    ("first", "0"),
    ("before", "0"),
    ("after", "0"),
    ("line", "240/auto"),
    ("autobefore", "0"),
    ("autoafter", "0"),
    ("keepNext", "0"),
    ("keepLines", "0"),
    ("pageBreakBefore", "0"),
    ("contextualSpacing", "0"),
    ("bidi", "0"),
    ("suppressLineNumbers", "0"),
    ("suppressAutoHyphens", "0"),
    ("widows", "1"),
    ("outline", "9"),
    ("shd", "AUTO"),
    ("border-top", "none"),
    ("border-left", "none"),
    ("border-bottom", "none"),
    ("border-right", "none"),
    ("border-between", "none"),
    ("border-bar", "none"),
    ("tabs", ""),
];
const RUN: &[(&str, &str)] = &[
    ("b", "0"),
    ("i", "0"),
    ("caps", "0"),
    ("smallCaps", "0"),
    ("strike", "0"),
    ("dstrike", "0"),
    ("vanish", "0"),
    ("outline", "0"),
    ("shadow", "0"),
    ("emboss", "0"),
    ("imprint", "0"),
    ("rtl", "0"),
    ("u", "none"),
    ("sz", "20"),
    ("spacing", "0"),
    ("position", "0"),
    ("scale", "100"),
    ("kern", "0"),
    ("vert", "baseline"),
    ("highlight", "none"),
    ("em", "none"),
    ("color", "AUTO"),
    ("shd", "AUTO"),
    ("border", "none"),
];

/// The description of a `.docx`.
pub fn dump(pkg: &Package) -> Result<String, String> {
    let mut cx = Cx {
        pkg,
        styles: BTreeMap::new(),
        default_para: None,
        ppr: Map::new(),
        rpr: Map::new(),
        levels: BTreeMap::new(),
        out: String::new(),
        count: BTreeMap::new(),
    };
    cx.read_styles()?;
    cx.read_numbering()?;
    let doc = part(pkg, "word/document.xml")?.ok_or("no word/document.xml")?;
    let body = doc.root().first_child("w:body").ok_or("no w:body")?;
    cx.blocks(body, "");
    let rels = part(pkg, "word/_rels/document.xml.rels")?;
    let target = |id: &str| -> Option<String> {
        let r = rels.as_ref()?.root().child_elements().find(|r| r.attr("Id") == Some(id))?;
        let t = r.attr("Target")?;
        Some(t.strip_prefix('/').map_or_else(|| format!("word/{t}"), str::to_owned))
    };
    let sections: Vec<Element<'_>> = body.descendants().filter(|e| e.name() == "w:sectPr" && e.attr("w:rsidDel").is_none()).collect();
    let mut stories = Vec::new();
    for (i, s) in sections.iter().enumerate() {
        cx.section(i, *s);
        for r in s.child_elements().filter(|r| matches!(r.name(), "w:headerReference" | "w:footerReference")) {
            let id = format!("s{i}/{}/{}", &r.local_name()[..6], r.attr("w:type").unwrap_or("default"));
            if let Some(p) = r.attr("r:id").and_then(target) {
                stories.push((id, p));
            }
        }
    }
    stories.sort();
    for (id, p) in stories {
        if let Some(d) = part(pkg, &p)? {
            // Word writes a story for every kind of page; an empty one shows nothing
            if d.root().descendants().any(|e| matches!(e.name(), "w:t" | "w:drawing" | "w:pict" | "w:tbl" | "w:instrText")) {
                let _ = writeln!(cx.out, "story {id}");
                cx.blocks(d.root(), &id);
            }
        }
    }
    for (kind, item) in [("footnotes", "w:footnote"), ("endnotes", "w:endnote"), ("comments", "w:comment")] {
        let Some(d) = part(pkg, &format!("word/{kind}.xml"))? else { continue };
        for (i, n) in d.root().children_named(item).filter(|n| matches!(n.attr("w:type"), None | Some("normal"))).enumerate() {
            let _ = writeln!(cx.out, "story {kind}/{i}");
            cx.blocks(n, kind);
        }
    }
    Ok(cx.out)
}

impl Cx<'_> {
    fn read_styles(&mut self) -> Result<(), String> {
        let Some(d) = part(self.pkg, "word/styles.xml")? else { return Ok(()) };
        if let Some(dd) = d.root().first_child("w:docDefaults") {
            let of = |a, b| dd.first_child(a).and_then(|e| e.first_child(b));
            self.ppr = read_ppr(of("w:pPrDefault", "w:pPr"));
            self.rpr = read_rpr(of("w:rPrDefault", "w:rPr"));
        }
        for s in d.root().children_named("w:style") {
            let Some(id) = s.attr("w:styleId") else { continue };
            if matches!(s.attr("w:default"), Some("1" | "true")) && s.attr("w:type") == Some("paragraph") {
                self.default_para = Some(id.to_owned());
            }
            let style = Style {
                name: val(s, "w:name").unwrap_or(id).to_owned(),
                based: val(s, "w:basedOn").map(str::to_owned),
                ppr: read_ppr(s.first_child("w:pPr")),
                rpr: read_rpr(s.first_child("w:rPr")),
            };
            self.styles.insert(id.to_owned(), style);
        }
        Ok(())
    }

    fn read_numbering(&mut self) -> Result<(), String> {
        let Some(d) = part(self.pkg, "word/numbering.xml")? else { return Ok(()) };
        let level = |l: Element<'_>, start: Option<&str>| Level {
            text: format!(
                "{}|{}|{}|{}",
                val(l, "w:numFmt").unwrap_or("decimal"),
                // the bullet of the Symbol font
                val(l, "w:lvlText").unwrap_or("").replace('\u{f0b7}', "\u{2022}"),
                l.attr("w:ilvl").unwrap_or("0"),
                start.or_else(|| val(l, "w:start")).unwrap_or("0")
            ),
            ppr: read_ppr(l.first_child("w:pPr")),
        };
        for n in d.root().children_named("w:num") {
            let Some(id) = n.attr("w:numId") else { continue };
            let mut of = val(n, "w:abstractNumId");
            // a list that names a list style takes the levels of the definition the style links back to
            for _ in 0..4 {
                let abs = d.root().children_named("w:abstractNum").find(|a| a.attr("w:abstractNumId") == of);
                let Some(link) = abs.and_then(|a| val(a, "w:numStyleLink")) else { break };
                of = d
                    .root()
                    .children_named("w:abstractNum")
                    .find(|a| val(*a, "w:styleLink") == Some(link))
                    .and_then(|a| a.attr("w:abstractNumId"));
            }
            let abs = d.root().children_named("w:abstractNum").find(|a| a.attr("w:abstractNumId") == of);
            for l in abs.into_iter().flat_map(|a| a.children_named("w:lvl")) {
                let ilvl = l.attr("w:ilvl").unwrap_or("0");
                let o = n.children_named("w:lvlOverride").find(|o| o.attr("w:ilvl") == Some(ilvl));
                let start = o.and_then(|o| val(o, "w:startOverride"));
                let l = o.and_then(|o| o.first_child("w:lvl")).unwrap_or(l);
                self.levels.insert((id.to_owned(), ilvl.to_owned()), level(l, start));
            }
        }
        Ok(())
    }

    /// The styles `id` is based on, the first one first.
    fn chain(&self, id: Option<&str>) -> Vec<&Style> {
        let mut out = Vec::new();
        let mut at = id.and_then(|i| self.styles.get(i));
        while let Some(s) = at.filter(|_| out.len() < 40) {
            out.insert(0, s);
            at = s.based.as_ref().and_then(|b| self.styles.get(b));
        }
        out
    }

    fn next(&mut self, kind: &'static str) -> usize {
        let n = self.count.entry(kind).or_default();
        *n += 1;
        *n - 1
    }

    fn blocks(&mut self, e: Element<'_>, at: &str) {
        for c in e.child_elements() {
            match c.name() {
                "w:p" => self.para(c),
                "w:tbl" => self.table(c, at),
                "w:sdt" => self.blocks(c.first_child("w:sdtContent").unwrap_or(c), at),
                "w:customXml" | "w:ins" | "w:smartTag" => self.blocks(c, at),
                _ => {}
            }
        }
    }

    fn para(&mut self, p: Element<'_>) {
        let ppr = p.first_child("w:pPr");
        let style = ppr.and_then(|e| val(e, "w:pStyle")).map(str::to_owned).or_else(|| self.default_para.clone());
        let direct = read_ppr(ppr);
        let (mut pp, mut rp) = (self.ppr.clone(), self.rpr.clone());
        for s in self.chain(style.as_deref()) {
            pp.extend(s.ppr.clone());
            rp.extend(s.rpr.clone());
        }
        let list = |k: &str| direct.get(k).or_else(|| pp.get(k)).cloned();
        let ilvl = list("ilvl").unwrap_or_else(|| "0".into());
        let level = list("numId").and_then(|n| self.levels.get(&(n, ilvl)));
        let num = level.map(|l| l.text.clone());
        if let Some(l) = level {
            pp.extend(l.ppr.clone());
        }
        pp.extend(direct);
        pp.remove("numId");
        pp.remove("ilvl");
        num.into_iter().for_each(|n| drop(pp.insert("num".into(), line(&n))));
        let name = style.and_then(|s| self.styles.get(&s).map(|s| s.name.clone()).or(Some(s)));
        name.into_iter().for_each(|n| drop(pp.insert("style".into(), n)));
        let mut text = Text { base: rp, runs: Vec::new(), text: String::new(), fields: Vec::new(), after: Vec::new() };
        self.inline(p, &mut text);
        let _ = writeln!(self.out, "t {}", line(&text.text));
        let _ = writeln!(self.out, "p {}", props(&kept(pp, PARA)).trim_start_matches("; "));
        for (n, r) in text.runs {
            let _ = writeln!(self.out, "r {n}{}", props(&r));
        }
        self.out.push_str(&text.after.concat());
    }

    /// The runs of a paragraph, through the elements that only group them.
    fn inline(&mut self, e: Element<'_>, t: &mut Text) {
        for c in e.child_elements() {
            match c.name() {
                "w:r" => self.run(c, t),
                "w:hyperlink" => {
                    self.field("HYPERLINK", t);
                    self.inline(c, t);
                }
                "w:fldSimple" => {
                    self.field(c.attr("w:instr").unwrap_or(""), t);
                    self.inline(c, t);
                }
                "w:ins" | "w:smartTag" | "w:customXml" | "w:sdt" | "w:sdtContent" | "w:moveTo" | "w:dir" | "w:bdo" => self.inline(c, t),
                _ => {}
            }
        }
    }

    fn run(&mut self, r: Element<'_>, t: &mut Text) {
        let mut own = read_rpr(r.first_child("w:rPr"));
        let mut all = t.base.clone();
        for s in self.chain(own.remove("rStyle").as_deref()) {
            all.extend(s.rpr.clone());
        }
        all.extend(own);
        let all = kept(all, RUN);
        for c in r.child_elements() {
            match c.name() {
                "w:t" => t.push(&c.text_content(), &all),
                "w:tab" | "w:ptab" => t.push("\t", &all),
                "w:br" => t.push(
                    match c.attr("w:type") {
                        Some("page") => "\u{c}",
                        Some("column") => "\u{b}",
                        _ => "\n",
                    },
                    &all,
                ),
                "w:cr" => t.push("\n", &all),
                "w:noBreakHyphen" => t.push("\u{2011}", &all),
                "w:softHyphen" => t.push("\u{ad}", &all),
                "w:sym" => {
                    let code = c.attr("w:char").and_then(|h| u32::from_str_radix(h, 16).ok()).and_then(char::from_u32);
                    let mut all = all.clone();
                    c.attr("w:font").into_iter().for_each(|f| drop(all.insert("font".into(), f.into())));
                    t.push(&code.unwrap_or(OBJECT).to_string(), &all);
                }
                "w:footnoteReference" | "w:endnoteReference" => t.push(&NOTE.to_string(), &all),
                "w:fldChar" => match c.attr("w:fldCharType") {
                    Some("begin") => t.fields.push((String::new(), false)),
                    kind => {
                        if let Some(f) = t.fields.last_mut().filter(|f| !f.1) {
                            f.1 = true;
                            let code = std::mem::take(&mut f.0);
                            self.field(&code, t);
                        }
                        if kind == Some("end") {
                            t.fields.pop();
                        }
                    }
                },
                "w:instrText" => {
                    if let Some(f) = t.fields.last_mut() {
                        f.0.push_str(&c.text_content());
                    }
                }
                "w:drawing" | "w:pict" | "w:object" | "mc:AlternateContent" => {
                    // a picture with only the master of a shape draws nothing
                    if c.name() == "w:pict" && c.child_elements().all(|x| x.name() == "v:shapetype") {
                        continue;
                    }
                    t.push(&OBJECT.to_string(), &all);
                    self.object(c, t, false);
                }
                _ => {}
            }
        }
    }

    /// A field by the name of its instruction. An embedded object is one in a `.doc` and none in a `.docx`.
    fn field(&mut self, code: &str, t: &mut Text) {
        let name = trim(code).split(uo_jsnum::text::is_js_space).next().unwrap_or("").to_uppercase();
        if !matches!(name.as_str(), "" | "EMBED" | "SHAPE") {
            t.after.push(format!("field {}; code={name}\n", self.next("field")));
        }
    }

    /// The pictures and text boxes of a drawing.
    fn object(&mut self, e: Element<'_>, t: &mut Text, grouped: bool) {
        let pt = |emu: Option<&str>| emu.and_then(|v| v.parse::<f64>().ok()).map_or(0.0, |v| uo_jsnum::math::round(v / 12700.0));
        match e.name() {
            "mc:Fallback" => return,
            "w:txbxContent" => {
                let text: Vec<String> = e.descendants().filter(|x| x.name() == "w:t").map(|x| x.text_content()).collect();
                t.after.push(format!("box {}; text={}\n", self.next("box"), line(&text.concat())));
                return;
            }
            // the text of a WordArt
            "v:textpath" => {
                let text = line(e.attr("string").unwrap_or(""));
                t.after.push(format!("box {}; text={text}\n", self.next("box")));
            }
            "wp:inline" | "wp:anchor" if e.descend("pic:pic").is_some() && e.descend("wpg:wgp").is_none() => {
                let x = e.first_child("wp:extent");
                let (w, h) = (pt(x.and_then(|x| x.attr("cx"))), pt(x.and_then(|x| x.attr("cy"))));
                t.after.push(format!("img {}; size={w}/{h}; floats={}\n", self.next("img"), u8::from(e.name() == "wp:anchor")));
            }
            "v:shape" | "v:rect" | "v:roundrect" if !grouped && e.first_child("v:imagedata").is_some() => {
                let style = e.attr("style").unwrap_or("");
                let get = |k: &str| style.split(';').filter_map(|p| p.split_once(':')).find(|p| trim(p.0) == k).map(|p| trim(p.1));
                let size = |k: &str| {
                    let v = get(k).unwrap_or("0");
                    let n = v.trim_end_matches(|c: char| c.is_ascii_alphabetic());
                    let unit = match &v[n.len()..] {
                        "in" => 72.0,
                        "cm" => 72.0 / 2.54,
                        "mm" => 72.0 / 25.4,
                        "px" => 0.75,
                        _ => 1.0,
                    };
                    uo_jsnum::math::round(n.parse::<f64>().unwrap_or(0.0) * unit)
                };
                let floats = u8::from(get("position") == Some("absolute"));
                t.after.push(format!("img {}; size={}/{}; floats={floats}\n", self.next("img"), size("width"), size("height")));
            }
            _ => {}
        }
        let grouped = grouped || e.name() == "v:group";
        for c in e.child_elements() {
            self.object(c, t, grouped);
        }
    }

    fn table(&mut self, e: Element<'_>, at: &str) {
        let n = self.next("tbl");
        let pr = e.first_child("w:tblPr");
        let of = |k: &str| pr.and_then(|p| p.first_child(k));
        let mut p = Props::new();
        p.insert("rows".into(), e.children_named("w:tr").count().to_string());
        p.insert("jc".into(), pr.and_then(|p| val(p, "w:jc")).unwrap_or("left").into());
        p.insert("layout".into(), of("w:tblLayout").and_then(|l| l.attr("w:type")).unwrap_or("autofit").into());
        p.insert("floats".into(), u8::from(of("w:tblpPr").is_some()).to_string());
        p.insert("ind".into(), of("w:tblInd").and_then(|l| l.attr("w:w")).unwrap_or("0").into());
        let width = of("w:tblW").map(|w| (w.attr("w:w").unwrap_or("0"), w.attr("w:type").unwrap_or("dxa")));
        p.insert("w".into(), width.filter(|w| w.1 != "auto").map_or("auto".into(), |w| format!("{}/{}", w.0, w.1)));
        let _ = writeln!(self.out, "tbl {n}{}", props(&kept(p, &[("jc", "left"), ("layout", "autofit"), ("floats", "0"), ("ind", "0")])));
        let table = borders(of("w:tblBorders"));
        let rows: Vec<Element<'_>> = e.children_named("w:tr").collect();
        for (r, tr) in rows.iter().enumerate() {
            let pr = tr.first_child("w:trPr");
            let mut p = Props::new();
            if let Some(h) = pr.and_then(|p| p.first_child("w:trHeight")) {
                p.insert("h".into(), format!("{}/{}", h.attr("w:val").unwrap_or("0"), h.attr("w:hRule").unwrap_or("atLeast")));
            }
            for k in ["tblHeader", "cantSplit"] {
                if pr.and_then(|p| on(p, &format!("w:{k}"))) == Some(true) {
                    p.insert(k.into(), "1".into());
                }
            }
            for k in ["gridBefore", "gridAfter"] {
                if let Some(v) = pr.and_then(|p| val(p, &format!("w:{k}"))) {
                    p.insert(k.into(), v.into());
                }
            }
            let _ = writeln!(self.out, "row {n}.{r}{}", props(&p));
            let mut row = table.clone();
            row.extend(borders(tr.first_child("w:tblPrEx").and_then(|x| x.first_child("w:tblBorders"))));
            let cells: Vec<Element<'_>> = tr.children_named("w:tc").collect();
            for (c, tc) in cells.iter().enumerate() {
                let pr = tc.first_child("w:tcPr");
                let of = |k: &str| pr.and_then(|p| p.first_child(k));
                let mut p = Props::new();
                p.insert("w".into(), of("w:tcW").and_then(|w| w.attr("w:w")).unwrap_or("0").into());
                p.insert("span".into(), of("w:gridSpan").and_then(|w| w.attr("w:val")).unwrap_or("1").into());
                if let Some(m) = of("w:vMerge") {
                    p.insert("merge".into(), m.attr("w:val").unwrap_or("continue").into());
                }
                p.insert("fill".into(), of("w:shd").and_then(|s| s.attr("w:fill")).unwrap_or("auto").to_uppercase());
                p.insert("valign".into(), of("w:vAlign").and_then(|s| s.attr("w:val")).unwrap_or("top").into());
                let own = borders(of("w:tcBorders"));
                let edges = [
                    ("top", "insideH", r == 0),
                    ("bottom", "insideH", r + 1 == rows.len()),
                    ("left", "insideV", c == 0),
                    ("right", "insideV", c + 1 == cells.len()),
                ];
                for (side, inside, edge) in edges {
                    let v = own.get(side).or_else(|| row.get(if edge { side } else { inside }));
                    p.insert(side.into(), v.cloned().unwrap_or_else(|| "none".into()));
                }
                let plain = [
                    ("span", "1"),
                    ("fill", "AUTO"),
                    ("valign", "top"),
                    ("top", "none"),
                    ("bottom", "none"),
                    ("left", "none"),
                    ("right", "none"),
                ];
                let _ = writeln!(self.out, "cell {n}.{r}.{c}{}", props(&kept(p, &plain)));
                self.blocks(*tc, at);
            }
        }
    }

    fn section(&mut self, i: usize, s: Element<'_>) {
        let mut p = Props::new();
        let mut group = |k: &str, e: &str, of: &[&str]| {
            if let Some(e) = s.first_child(e) {
                p.insert(k.into(), of.iter().map(|a| e.attr(&format!("w:{a}")).unwrap_or("0")).collect::<Vec<_>>().join("/"));
            }
        };
        group("page", "w:pgSz", &["w", "h"]);
        group("margins", "w:pgMar", &["top", "right", "bottom", "left", "header", "footer", "gutter"]);
        if let Some(c) = s.first_child("w:cols").filter(|c| c.attr("w:num").is_some_and(|n| n != "1")) {
            p.insert("cols".into(), format!("{}/{}", c.attr("w:num").unwrap_or("1"), c.attr("w:space").unwrap_or("720")));
        }
        for (k, e, a) in [
            ("orient", "w:pgSz", "w:orient"),
            ("type", "w:type", "w:val"),
            ("valign", "w:vAlign", "w:val"),
            ("numfmt", "w:pgNumType", "w:fmt"),
            ("numstart", "w:pgNumType", "w:start"),
            ("lines", "w:lnNumType", "w:countBy"),
        ] {
            if let Some(v) = s.first_child(e).and_then(|e| e.attr(a)) {
                p.insert(k.into(), v.into());
            }
        }
        if on(s, "w:titlePg") == Some(true) {
            p.insert("title".into(), "1".into());
        }
        let plain = [("orient", "portrait"), ("type", "nextPage"), ("valign", "top"), ("numfmt", "decimal")];
        let _ = writeln!(self.out, "sect {i}{}", props(&kept(p, &plain)));
    }
}

fn borders(e: Option<Element<'_>>) -> Map {
    e.into_iter().flat_map(Element::child_elements).map(|b| (b.local_name().to_owned(), border(b))).collect()
}

/// A paragraph being read.
struct Text {
    base: Map,
    text: String,
    runs: Vec<(usize, Props)>,
    /// the open fields: the instruction and whether it is complete
    fields: Vec<(String, bool)>,
    /// the lines of what is inside the paragraph
    after: Vec<String>,
}

impl Text {
    fn push(&mut self, s: &str, p: &Props) {
        let n = s.chars().count();
        if n == 0 {
            return;
        }
        self.text.push_str(s);
        match self.runs.last_mut() {
            Some((m, q)) if q == p => *m += n,
            _ => self.runs.push((n, p.clone())),
        }
    }
}
