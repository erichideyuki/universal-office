//! ODF formatting properties as WordprocessingML: `style:text-properties` → `w:rPr`, `style:paragraph-properties` → `w:pPr`,
//! borders and lengths.

use uo_jsnum::math::{max, round};
use uo_opc::xml::Element;

use super::super::units::split_length;
use super::index::Index;
use super::{int, within};

/// A property of `w:rPr`, in the order the schema wants them.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum R {
    Style,
    Ascii,
    EastAsia,
    Cs,
    B,
    BCs,
    I,
    ICs,
    Caps,
    SmallCaps,
    Strike,
    DStrike,
    Outline,
    Shadow,
    Emboss,
    Imprint,
    Vanish,
    Color,
    Spacing,
    Scale,
    Position,
    Sz,
    SzCs,
    U,
    Border,
    Shd,
    Vert,
    Lang,
}

/// The tab stops of a paragraph in Word.
const MAX_TABS: usize = 64;

const COUNT: usize = R::Lang as usize + 1;

/// The properties that switch: set in a paragraph and in a character style, they cancel out in Word.
pub const TOGGLES: [R; 8] = [R::B, R::I, R::Caps, R::SmallCaps, R::Strike, R::Outline, R::Shadow, R::Vanish];

/// The character properties that are set: for each one its value, or the whole element.
#[derive(Clone, Default, PartialEq)]
pub struct RunFormat([Option<Box<str>>; COUNT]);

impl RunFormat {
    pub fn set(&mut self, k: R, v: impl Into<Box<str>>) {
        if let Some(slot) = self.0.get_mut(k as usize) {
            *slot = Some(v.into());
        }
    }

    pub fn get(&self, k: R) -> Option<&str> {
        self.0.get(k as usize)?.as_deref()
    }

    pub fn clear(&mut self, k: R) {
        if let Some(slot) = self.0.get_mut(k as usize) {
            *slot = None;
        }
    }

    pub fn is_on(&self, k: R) -> bool {
        self.get(k) == Some("1")
    }

    /// What `over` sets wins.
    pub fn overlay(&mut self, over: &RunFormat) {
        for (a, b) in self.0.iter_mut().zip(&over.0) {
            if b.is_some() {
                a.clone_from(b);
            }
        }
    }

    /// The children of `w:rPr`.
    pub fn xml(&self) -> String {
        use std::fmt::Write as _;
        let mut x = String::new();
        let val = |x: &mut String, k: R, name: &str| {
            if let Some(v) = self.get(k) {
                let _ = write!(x, "<w:{name} w:val=\"{v}\"/>");
            }
        };
        val(&mut x, R::Style, "rStyle");
        if self.get(R::Ascii).or(self.get(R::EastAsia)).or(self.get(R::Cs)).is_some() {
            x.push_str("<w:rFonts");
            for (k, names) in [(R::Ascii, &["ascii", "hAnsi"][..]), (R::EastAsia, &["eastAsia"]), (R::Cs, &["cs"])] {
                for (n, v) in names.iter().filter_map(|n| Some((n, self.get(k)?))) {
                    let _ = write!(x, " w:{n}=\"{v}\"");
                }
            }
            x.push_str("/>");
        }
        for (k, name) in [
            (R::B, "b"),
            (R::BCs, "bCs"),
            (R::I, "i"),
            (R::ICs, "iCs"),
            (R::Caps, "caps"),
            (R::SmallCaps, "smallCaps"),
            (R::Strike, "strike"),
            (R::DStrike, "dstrike"),
            (R::Outline, "outline"),
            (R::Shadow, "shadow"),
            (R::Emboss, "emboss"),
            (R::Imprint, "imprint"),
            (R::Vanish, "vanish"),
        ] {
            match self.get(k) {
                Some("1") => drop(write!(x, "<w:{name}/>")),
                Some(_) => drop(write!(x, "<w:{name} w:val=\"0\"/>")),
                None => {}
            }
        }
        for (k, name) in
            [(R::Color, "color"), (R::Spacing, "spacing"), (R::Scale, "w"), (R::Position, "position"), (R::Sz, "sz"), (R::SzCs, "szCs")]
        {
            val(&mut x, k, name);
        }
        for k in [R::U, R::Border, R::Shd] {
            x.push_str(self.get(k).unwrap_or(""));
        }
        val(&mut x, R::Vert, "vertAlign");
        x.push_str(self.get(R::Lang).unwrap_or(""));
        x
    }
}

/// A length in twips. Exact, as Word converts it: 29.7 cm are 16838 (`units::length_to_twips` counts 567 to the centimetre).
pub fn length(v: Option<&str>) -> Option<f64> {
    let (n, unit) = split_length(v?)?;
    let inches = match unit {
        "in" => 1.0,
        "cm" => 1.0 / 2.54,
        "mm" => 1.0 / 25.4,
        "pt" => 1.0 / 72.0,
        "pc" => 1.0 / 6.0,
        _ => 1.0 / 96.0,
    };
    let v = round(uo_jsnum::parse::parse_float(n) * inches * 1440.0);
    v.is_finite().then_some(v)
}

/// `#rrggbb` → `RRGGBB`.
pub fn hex(v: &str) -> Option<String> {
    let h = v.strip_prefix('#').filter(|h| h.len() == 6 && h.bytes().all(|b| b.is_ascii_hexdigit()))?;
    Some(h.to_ascii_uppercase())
}

fn on(v: bool) -> &'static str {
    if v { "1" } else { "0" }
}

/// `150%` → 1.5.
pub fn percent(v: &str) -> Option<f64> {
    let n = uo_jsnum::parse::to_number(uo_jsnum::text::trim(v).strip_suffix('%')?);
    n.is_finite().then_some(n / 100.0)
}

fn is_bold(v: &str) -> bool {
    v == "bold" || v.parse::<u32>().is_ok_and(|w| w >= 600)
}

/// The character properties a style sets. `inherited` is the size (half points) a size in percent is of.
pub fn run_format(e: Option<Element<'_>>, ix: &Index<'_>, inherited: impl Fn() -> f64) -> RunFormat {
    let mut f = RunFormat::default();
    let Some(e) = e else { return f };
    let a = |k: &str| e.attr(k);
    for (k, face, family) in [
        (R::Ascii, "style:font-name", "fo:font-family"),
        (R::EastAsia, "style:font-name-asian", "style:font-family-asian"),
        (R::Cs, "style:font-name-complex", "style:font-family-complex"),
    ] {
        if let Some(font) = ix.font(a(face), a(family)) {
            f.set(k, super::esc(&font));
        }
    }
    for (k, attr) in [(R::B, "fo:font-weight"), (R::BCs, "style:font-weight-complex")] {
        a(attr).into_iter().for_each(|v| f.set(k, on(is_bold(v))));
    }
    for (k, attr) in [(R::I, "fo:font-style"), (R::ICs, "style:font-style-complex")] {
        a(attr).into_iter().for_each(|v| f.set(k, on(v == "italic" || v == "oblique")));
    }
    a("fo:text-transform").into_iter().for_each(|v| f.set(R::Caps, on(v == "uppercase")));
    a("fo:font-variant").into_iter().for_each(|v| f.set(R::SmallCaps, on(v == "small-caps")));
    if let Some(v) = a("style:text-line-through-style") {
        let double = a("style:text-line-through-type") == Some("double");
        f.set(R::Strike, on(v != "none" && !double));
        if double {
            f.set(R::DStrike, on(v != "none"));
        }
    }
    a("style:text-outline").into_iter().for_each(|v| f.set(R::Outline, on(v == "true")));
    a("fo:text-shadow").into_iter().for_each(|v| f.set(R::Shadow, on(v != "none")));
    if let Some(v) = a("style:font-relief") {
        f.set(R::Emboss, on(v == "embossed"));
        f.set(R::Imprint, on(v == "engraved"));
    }
    if let Some(v) = a("text:display") {
        f.set(R::Vanish, on(v == "none"));
    }
    if a("style:use-window-font-color") == Some("true") {
        f.set(R::Color, "auto");
    } else if let Some(c) = a("fo:color").and_then(hex) {
        f.set(R::Color, c);
    }
    if let Some(v) = a("fo:letter-spacing") {
        f.set(R::Spacing, int(length(Some(v)).unwrap_or(0.0)));
    }
    if let Some(v) = a("style:text-scale").and_then(percent) {
        f.set(R::Scale, int(within(round(v * 100.0), 1.0, 600.0)));
    }
    let size = |v: &str| {
        // the exact points, as the .docx has them in halves
        let half = percent(v).map(|p| p * inherited()).or_else(|| length(Some(v)).map(|t| t / 10.0))?;
        Some(int(within(round(half), 2.0, 3276.0)))
    };
    a("fo:font-size").and_then(size).into_iter().for_each(|v| f.set(R::Sz, v));
    a("style:font-size-complex").and_then(size).into_iter().for_each(|v| f.set(R::SzCs, v));
    if let Some(u) = underline(e) {
        f.set(R::U, u);
    }
    if let Some(v) = a("fo:border") {
        let b = border(Some(v)).map(|b| (b.style, b.size, b.color)).unwrap_or(("none", 0.0, "auto".into()));
        f.set(R::Border, format!("<w:bdr w:val=\"{}\" w:sz=\"{}\" w:space=\"0\" w:color=\"{}\"/>", b.0, int(b.1), b.2));
    }
    if let Some(v) = a("fo:background-color") {
        f.set(R::Shd, format!("<w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"{}\"/>", hex(v).unwrap_or_else(|| "auto".into())));
    }
    if let Some(v) = a("style:text-position") {
        let how = uo_jsnum::text::trim(v).split(' ').next().unwrap_or("");
        let raised = percent(how).unwrap_or(0.0);
        if raised != 0.0 && v.ends_with(" 100%") {
            // raised in its own size
            let size = f.get(R::Sz).map_or_else(&inherited, uo_jsnum::parse::to_number);
            f.set(R::Position, int(within(raised * size, -3168.0, 3168.0)));
        }
        let v = if v.ends_with(" 100%") {
            "baseline"
        } else if how == "super" || raised > 0.0 {
            "superscript"
        } else if how == "sub" || raised < 0.0 {
            "subscript"
        } else {
            "baseline"
        };
        f.set(R::Vert, v);
    }
    let lang = |l: &str, c: &str| {
        let is_tag = |t: &&str| (1..=8).contains(&t.len()) && t.bytes().all(|b| b.is_ascii_alphanumeric());
        let l = a(l).filter(|l| !matches!(*l, "none" | "zxx")).filter(is_tag)?;
        let c = a(c).filter(|c| *c != "none").filter(is_tag);
        Some(c.map_or_else(|| l.to_owned(), |c| format!("{l}-{c}")))
    };
    let langs = [
        ("val", lang("fo:language", "fo:country")),
        ("eastAsia", lang("style:language-asian", "style:country-asian")),
        ("bidi", lang("style:language-complex", "style:country-complex")),
    ];
    let langs: String = langs.into_iter().filter_map(|(k, v)| Some(format!(" w:{k}=\"{}\"", v?))).collect();
    if !langs.is_empty() {
        f.set(R::Lang, format!("<w:lang{langs}/>"));
    }
    f
}

fn underline(e: Element<'_>) -> Option<String> {
    let style = e.attr("style:text-underline-style")?;
    let thick = matches!(e.attr("style:text-underline-width"), Some("bold" | "thick"));
    let double = e.attr("style:text-underline-type") == Some("double");
    let v = match style {
        "none" => "none",
        "dotted" if thick => "dottedHeavy",
        "dotted" => "dotted",
        "dash" if thick => "dashedHeavy",
        "dash" => "dash",
        "long-dash" if thick => "dashLongHeavy",
        "long-dash" => "dashLong",
        "dot-dash" if thick => "dashDotHeavy",
        "dot-dash" => "dotDash",
        "dot-dot-dash" if thick => "dashDotDotHeavy",
        "dot-dot-dash" => "dotDotDash",
        "wave" if double => "wavyDouble",
        "wave" if thick => "wavyHeavy",
        "wave" => "wave",
        _ if e.attr("style:text-underline-mode") == Some("skip-white-space") && !double && !thick => "words",
        _ if double => "double",
        _ if thick => "thick",
        _ => "single",
    };
    let color = e.attr("style:text-underline-color").and_then(hex).map(|c| format!(" w:color=\"{c}\"")).unwrap_or_default();
    Some(format!("<w:u w:val=\"{v}\"{color}/>"))
}

/// A border: the attributes of `w:top` and the others. `0.5pt solid #000000`.
pub struct Border {
    pub style: &'static str,
    /// eighths of a point
    pub size: f64,
    pub color: String,
}

/// The border an ODF value says; `None` when it draws nothing.
pub fn border(v: Option<&str>) -> Option<Border> {
    let (mut style, mut size, mut color) = ("single", 4.0, "000000".to_owned());
    for part in uo_jsnum::text::split_js_space(uo_jsnum::text::trim(v?)) {
        if let Some(c) = hex(part) {
            color = c;
        } else if let Some((n, unit)) = split_length(part) {
            // finer than a twip: 0.05pt has a border too
            let unit = length(Some(&format!("100{unit}"))).unwrap_or(2000.0) / 100.0;
            size = uo_jsnum::parse::parse_float(n) * unit / 20.0 * 8.0;
        } else {
            style = match part {
                "none" | "hidden" => return None,
                "double" | "double-thin" => "double",
                "dashed" | "fine-dashed" => "dashed",
                "dotted" => "dotted",
                "dash-dot" => "dotDash",
                "dash-dot-dot" => "dotDotDash",
                "groove" => "threeDEngrave",
                "ridge" => "threeDEmboss",
                "inset" => "inset",
                "outset" => "outset",
                _ => style,
            };
        }
    }
    // Word says the width of ONE line of a double border, ODF of the whole
    let size = if style == "double" { size / 3.0 } else { size };
    Some(Border { style, size: within(round(size), 2.0, 96.0), color })
}

pub const SIDES: [&str; 4] = ["top", "left", "bottom", "right"];

/// The border of a side (`fo:border-left`, or `fo:border` for the four). `Some(None)`: said to be none.
pub fn side(e: Element<'_>, side: &str) -> Option<Option<Border>> {
    let v = e.attr(&format!("fo:border-{side}")).or_else(|| e.attr("fo:border"))?;
    Some(border(Some(v)))
}

/// The space inside a side (`fo:padding-left`, or `fo:padding`), in twips.
pub fn padding(e: Element<'_>, side: &str) -> Option<f64> {
    length(e.attr(&format!("fo:padding-{side}")).or_else(|| e.attr("fo:padding")))
}

/// The four borders of a paragraph, a page or a cell, as the children of `w:pBdr`, `w:pgBorders` or `w:tcBorders`.
pub fn borders_xml(e: Element<'_>, spaces: bool) -> String {
    let mut x = String::new();
    for s in SIDES {
        match side(e, s) {
            Some(Some(b)) => {
                let space = if spaces { within(round(padding(e, s).unwrap_or(0.0) / 20.0), 0.0, 31.0) } else { 0.0 };
                x.push_str(&format!(
                    "<w:{s} w:val=\"{}\" w:sz=\"{}\" w:space=\"{}\" w:color=\"{}\"/>",
                    b.style,
                    int(b.size),
                    int(space),
                    b.color
                ));
            }
            Some(None) if spaces => x.push_str(&format!("<w:{s} w:val=\"nil\"/>")),
            _ => {}
        }
    }
    x
}

/// The paragraph properties of a style, and what the paragraph adds.
#[derive(Default)]
pub struct ParaFormat {
    pub style: Option<String>,
    pub keep_next: Option<bool>,
    pub keep_lines: Option<bool>,
    pub page_break: Option<bool>,
    pub widows: Option<bool>,
    /// (numId, level)
    pub num: Option<(u32, u32)>,
    pub no_line_numbers: Option<bool>,
    pub borders: String,
    pub shd: Option<String>,
    pub tabs: String,
    pub bidi: Option<bool>,
    pub before: Option<f64>,
    pub after: Option<f64>,
    pub line: Option<(f64, &'static str)>,
    pub left: Option<f64>,
    pub right: Option<f64>,
    pub first: Option<f64>,
    pub contextual: Option<bool>,
    pub jc: Option<&'static str>,
    pub outline: Option<u32>,
}

impl ParaFormat {
    /// What the `style:paragraph-properties` of a style sets. `margin_left` is the left margin in effect, which the tab stops
    /// are measured from.
    pub fn read(e: Option<Element<'_>>, rtl: bool, margin_left: f64) -> ParaFormat {
        let mut p = ParaFormat::default();
        let Some(e) = e else { return p };
        let a = |k: &str| e.attr(k);
        p.keep_next = a("fo:keep-with-next").map(|v| v == "always");
        p.keep_lines = a("fo:keep-together").map(|v| v == "always");
        p.page_break = a("fo:break-before").map(|v| v == "page");
        if let Some(n) = a("fo:orphans").or(a("fo:widows")) {
            p.widows = Some(n != "0");
        }
        p.no_line_numbers = a("text:number-lines").map(|v| v == "false");
        p.borders = borders_xml(e, true);
        p.shd = a("fo:background-color").map(|v| hex(v).unwrap_or_else(|| "auto".into()));
        p.bidi = a("style:writing-mode").and_then(|v| match v {
            "rl-tb" | "rl" => Some(true),
            "lr-tb" | "lr" => Some(false),
            _ => None,
        });
        let of = |k: &str| length(a(k).or_else(|| a("fo:margin")));
        p.before = of("fo:margin-top").map(|v| max(v, 0.0));
        p.after = of("fo:margin-bottom").map(|v| max(v, 0.0));
        p.left = of("fo:margin-left");
        p.right = of("fo:margin-right");
        p.first = length(a("fo:text-indent"));
        p.contextual = a("style:contextual-spacing").map(|v| v == "true");
        let exact = |k: &str, rule| length(a(k)).filter(|v| *v > 0.0).map(|v| (v, rule));
        p.line = match a("fo:line-height") {
            Some("normal") => Some((240.0, "auto")),
            Some(v) => percent(v).map(|v| (round(v * 240.0), "auto")).or_else(|| exact("fo:line-height", "exact")),
            None => exact("style:line-height-at-least", "atLeast"),
        };
        p.jc = a("fo:text-align").and_then(|v| {
            // Word's left is the side the text starts on
            Some(match (v, rtl) {
                ("start", _) | ("left", false) | ("right", true) => "left",
                ("end", _) | ("right", false) | ("left", true) => "right",
                ("center", _) => "center",
                ("justify", _) if a("fo:text-align-last") == Some("justify") => "distribute",
                ("justify", _) => "both",
                _ => return None,
            })
        });
        for t in e.first_child("style:tab-stops").into_iter().flat_map(|t| t.children_named("style:tab-stop")).take(MAX_TABS) {
            let Some(pos) = length(t.attr("style:position")) else { continue };
            let kind = match t.attr("style:type") {
                Some("right") => "right",
                Some("center") => "center",
                Some("char") => "decimal",
                _ => "left",
            };
            let leader = match (t.attr("style:leader-style"), t.attr("style:leader-text")) {
                (None | Some("none"), _) => "",
                (_, Some("-")) => " w:leader=\"hyphen\"",
                (_, Some("_")) | (Some("solid"), _) => " w:leader=\"underscore\"",
                (_, Some("\u{b7}")) => " w:leader=\"middleDot\"",
                _ => " w:leader=\"dot\"",
            };
            p.tabs.push_str(&format!("<w:tab w:val=\"{kind}\"{leader} w:pos=\"{}\"/>", int(pos + margin_left)));
        }
        p
    }

    /// The children of `w:pPr`; `mark` has the ones of the `w:rPr` of the paragraph mark.
    pub fn xml(&self, mark: &str) -> String {
        use std::fmt::Write as _;
        let mut x = String::new();
        if let Some(s) = &self.style {
            let _ = write!(x, "<w:pStyle w:val=\"{}\"/>", super::esc(s));
        }
        let flag = |x: &mut String, name: &str, v: Option<bool>| match v {
            Some(true) => drop(write!(x, "<w:{name}/>")),
            Some(false) => drop(write!(x, "<w:{name} w:val=\"0\"/>")),
            None => {}
        };
        flag(&mut x, "keepNext", self.keep_next);
        flag(&mut x, "keepLines", self.keep_lines);
        flag(&mut x, "pageBreakBefore", self.page_break);
        flag(&mut x, "widowControl", self.widows);
        if let Some((id, level)) = self.num {
            let _ = write!(x, "<w:numPr><w:ilvl w:val=\"{level}\"/><w:numId w:val=\"{id}\"/></w:numPr>");
        }
        flag(&mut x, "suppressLineNumbers", self.no_line_numbers);
        if !self.borders.is_empty() {
            let _ = write!(x, "<w:pBdr>{}</w:pBdr>", self.borders);
        }
        if let Some(c) = &self.shd {
            let _ = write!(x, "<w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"{c}\"/>");
        }
        if !self.tabs.is_empty() {
            let _ = write!(x, "<w:tabs>{}</w:tabs>", self.tabs);
        }
        flag(&mut x, "bidi", self.bidi);
        if self.before.is_some() || self.after.is_some() || self.line.is_some() {
            x.push_str("<w:spacing");
            for (k, v) in [("before", self.before), ("after", self.after)] {
                x.push_str(&v.map(|v| format!(" w:{k}=\"{}\"", int(v))).unwrap_or_default());
            }
            if let Some((v, rule)) = self.line {
                let _ = write!(x, " w:line=\"{}\" w:lineRule=\"{rule}\"", int(v));
            }
            x.push_str("/>");
        }
        if self.left.is_some() || self.right.is_some() || self.first.is_some() {
            x.push_str("<w:ind");
            for (k, v) in [("left", self.left), ("right", self.right)] {
                x.push_str(&v.map(|v| format!(" w:{k}=\"{}\"", int(v))).unwrap_or_default());
            }
            match self.first {
                Some(v) if v < 0.0 => drop(write!(x, " w:hanging=\"{}\"", int(-v))),
                Some(v) => drop(write!(x, " w:firstLine=\"{}\"", int(v))),
                None => {}
            }
            x.push_str("/>");
        }
        flag(&mut x, "contextualSpacing", self.contextual);
        if let Some(v) = self.jc {
            let _ = write!(x, "<w:jc w:val=\"{v}\"/>");
        }
        if let Some(v) = self.outline {
            let _ = write!(x, "<w:outlineLvl w:val=\"{v}\"/>");
        }
        if !mark.is_empty() {
            let _ = write!(x, "<w:rPr>{mark}</w:rPr>");
        }
        x
    }
}
