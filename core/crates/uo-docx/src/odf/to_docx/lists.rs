//! Lists: `text:list-style` → `w:abstractNum`, each list → a `w:num` of its own (an ODF list starts again unless it says that it
//! continues another).

use std::collections::HashMap;

use indexmap::IndexSet;
use uo_opc::xml::Element;

use super::props::{length, run_format};
use super::{Conv, HEAD, NS, Part, Place, esc, int};

/// The levels Word has.
const LEVELS: u32 = 9;

/// A paragraph of a list item. Number 0: not the first one, without a mark.
#[derive(Clone, Copy)]
pub struct Item {
    pub num: u32,
    pub level: u32,
    /// where the text of the level starts
    pub left: f64,
}

/// The list a block is in.
pub struct OpenList<'d> {
    style: &'d str,
    level: u32,
    num: u32,
}

/// A definition: the story it is of, and the style (`None`: the numbering of the headings).
type Key<'d> = (bool, Option<&'d str>);

#[derive(Default)]
pub struct Lists<'d> {
    definitions: IndexSet<Key<'d>>,
    /// the definition of each `w:num`, and the start values it says by level
    nums: Vec<(usize, Vec<(u32, u32)>)>,
    /// the last list with a style, and the ones another list may continue
    last: HashMap<&'d str, u32>,
    by_id: HashMap<&'d str, u32>,
    heading: Option<Option<u32>>,
}

impl<'d> Lists<'d> {
    /// A new list: its number.
    fn open(&mut self, key: Key<'d>, starts: Vec<(u32, u32)>) -> u32 {
        let at = self.definitions.insert_full(key).0;
        self.nums.push((at, starts));
        u32::try_from(self.nums.len()).unwrap_or(u32::MAX)
    }

    fn is_used(&self, key: Key<'d>) -> bool {
        self.definitions.contains(&key)
    }
}

fn number(v: Option<&str>) -> Option<u32> {
    v.and_then(|v| v.parse::<u32>().ok()).filter(|n| *n <= 32_767)
}

/// The definition of a level (from 0) in a list style.
fn level_of(style: Element<'_>, level: u32) -> Option<Element<'_>> {
    style.child_elements().find(|l| number(l.attr("text:level")) == Some(level + 1))
}

/// Where the text of a level starts, and how far before it the mark is.
fn indents(level: Element<'_>) -> Option<(f64, f64)> {
    let p = level.first_child("style:list-level-properties")?;
    if p.attr("text:list-level-position-and-space-mode") == Some("label-alignment") {
        let a = p.first_child("style:list-level-label-alignment")?;
        let of = |k| length(a.attr(k)).unwrap_or(0.0);
        return Some((of("fo:margin-left"), of("fo:text-indent")));
    }
    let of = |k| length(p.attr(k));
    let (space, width) = (of("text:space-before"), of("text:min-label-width"));
    (space.is_some() || width.is_some()).then(|| (space.unwrap_or(0.0) + width.unwrap_or(0.0), -width.unwrap_or(0.0)))
}

impl<'d> Conv<'_, 'd> {
    /// A `text:list`; `outer` is the list it is in.
    pub fn list(&mut self, e: Element<'d>, part: &mut Part, at: Place, outer: Option<&OpenList<'d>>) {
        let own = e.attr("text:style-name").filter(|n| !n.is_empty());
        // without a style of its own, the one of the outer list or of its first paragraph
        let of_paragraph = || {
            let p = e.descendants().find(|p| p.name() == "text:p")?;
            self.ix.chain("paragraph", p.attr("text:style-name")).into_iter().find_map(|s| s.attr("style:list-style-name"))
        };
        let style = own.or(outer.map(|o| o.style)).or_else(of_paragraph).unwrap_or("");
        let level = outer.map_or(0, |o| (o.level + 1).min(LEVELS - 1));
        let key = (self.ix.in_styles, Some(style));
        let continued = e.attr("text:continue-list").and_then(|id| self.lists.by_id.get(id));
        let continued = continued.or_else(|| self.lists.last.get(style).filter(|_| e.attr("text:continue-numbering") == Some("true")));
        let num = match (outer.filter(|o| o.style == style), continued) {
            (Some(o), _) => o.num,
            (None, Some(n)) => *n,
            (None, None) => {
                // a second list of a definition would go on counting in Word
                let starts = if self.lists.is_used(key) { self.starts(style) } else { Vec::new() };
                self.lists.open(key, starts)
            }
        };
        self.lists.last.insert(style, num);
        self.lists.by_id.extend(e.attr("xml:id").map(|id| (id, num)));
        let left = self.ix.list(style).and_then(|s| indents(level_of(s, level)?)).map_or(0.0, |i| i.0);

        if self.depth >= self.limits.max_nesting {
            let text = e.text_content();
            self.plain(&text, part);
            return;
        }
        self.depth += 1;
        let mut open = OpenList { style, level, num };
        for item in e.child_elements().filter(|i| matches!(i.name(), "text:list-item" | "text:list-header")) {
            let mut marked = item.name() == "text:list-header";
            if let Some(start) = number(item.attr("text:start-value")) {
                open.num = self.lists.open(key, vec![(level, start)]);
                self.lists.last.insert(style, open.num);
            }
            for c in item.child_elements() {
                match c.name() {
                    "text:p" | "text:h" => {
                        let num = if std::mem::replace(&mut marked, true) { 0 } else { open.num };
                        self.paragraph_of(Some(c), part, at, Some(Item { num, level, left }));
                    }
                    "text:list" => self.list(c, part, at, Some(&open)),
                    "table:table" => self.table(c, part, at),
                    _ => {}
                }
            }
        }
        self.depth -= 1;
    }

    /// The first number of each level of a style.
    fn starts(&self, style: &str) -> Vec<(u32, u32)> {
        let start = |l: u32| self.ix.list(style).and_then(|s| number(level_of(s, l)?.attr("text:start-value"))).unwrap_or(1);
        (0..LEVELS).map(|l| (l, start(l))).collect()
    }

    /// The number of the headings of a level, when the outline has one.
    pub fn heading_number(&mut self, level: u32) -> Option<(u32, u32)> {
        let outline = self.ix.outline?;
        level_of(outline, level)?.attr("style:num-format").filter(|f| !f.is_empty())?;
        let num = match self.lists.heading.flatten() {
            Some(n) => n,
            None => {
                let n = self.lists.open((false, None), Vec::new());
                self.lists.heading = Some(Some(n));
                n
            }
        };
        Some((num, level))
    }

    pub fn numbering_xml(&mut self) -> Option<String> {
        if self.lists.nums.is_empty() {
            return None;
        }
        let mut x = format!("{HEAD}<w:numbering {NS}>");
        for (i, (in_styles, style)) in std::mem::take(&mut self.lists.definitions).into_iter().enumerate() {
            self.ix.in_styles = in_styles;
            let style = style.map_or(self.ix.outline, |s| self.ix.list(s));
            x.push_str(&format!("<w:abstractNum w:abstractNumId=\"{i}\"><w:multiLevelType w:val=\"multilevel\"/>"));
            for l in 0..LEVELS {
                x.push_str(&self.level_xml(style.and_then(|s| level_of(s, l)), l));
            }
            x.push_str("</w:abstractNum>");
        }
        self.ix.in_styles = false;
        for (i, (of, starts)) in self.lists.nums.iter().enumerate() {
            x.push_str(&format!("<w:num w:numId=\"{}\"><w:abstractNumId w:val=\"{of}\"/>", i + 1));
            for (l, start) in starts {
                x.push_str(&format!("<w:lvlOverride w:ilvl=\"{l}\"><w:startOverride w:val=\"{start}\"/></w:lvlOverride>"));
            }
            x.push_str("</w:num>");
        }
        Some(x + "</w:numbering>")
    }

    fn level_xml(&mut self, e: Option<Element<'d>>, l: u32) -> String {
        let Some(e) = e else {
            // a list without a definition has a bullet, further in at each level
            let left = 360 * (l + 1);
            return format!(
                "<w:lvl w:ilvl=\"{l}\"><w:start w:val=\"1\"/><w:numFmt w:val=\"bullet\"/><w:lvlText w:val=\"\u{2022}\"/><w:lvlJc w:val=\"left\"/>\
<w:pPr><w:ind w:left=\"{left}\" w:hanging=\"360\"/></w:pPr></w:lvl>"
            );
        };
        let a = |k: &str| e.attr(k);
        let is_number = matches!(e.name(), "text:list-level-style-number" | "text:outline-level-style");
        let (format, text) = if is_number {
            let format = match a("style:num-format") {
                None | Some("") => "none",
                Some("a") => "lowerLetter",
                Some("A") => "upperLetter",
                Some("i") => "lowerRoman",
                Some("I") => "upperRoman",
                Some("01, 02, 03, ...") => "decimalZero",
                _ => "decimal",
            };
            (format, level_text(e, l, format == "none"))
        } else {
            ("bullet", a("text:bullet-char").unwrap_or("\u{2022}").to_owned())
        };
        let start = number(a("text:start-value")).unwrap_or(1);
        let p = e.first_child("style:list-level-properties");
        let aligned = p.and_then(|p| p.first_child("style:list-level-label-alignment"));
        let follow = match aligned.and_then(|a| a.attr("text:label-followed-by")) {
            Some("space") => "<w:suff w:val=\"space\"/>",
            Some("nothing") => "<w:suff w:val=\"nothing\"/>",
            _ => "",
        };
        let jc = match p.and_then(|p| p.attr("fo:text-align")) {
            Some("end" | "right") => "right",
            Some("center") => "center",
            _ => "left",
        };
        let mut ppr = String::new();
        if let Some((left, first)) = indents(e) {
            let stop = aligned.and_then(|a| length(a.attr("text:list-tab-stop-position"))).filter(|t| *t != left);
            stop.into_iter().for_each(|t| ppr.push_str(&format!("<w:tabs><w:tab w:val=\"num\" w:pos=\"{}\"/></w:tabs>", int(t))));
            let first = if first < 0.0 { format!("w:hanging=\"{}\"", int(-first)) } else { format!("w:firstLine=\"{}\"", int(first)) };
            ppr.push_str(&format!("<w:ind w:left=\"{}\" {first}/>", int(left)));
            ppr = format!("<w:pPr>{ppr}</w:pPr>");
        }
        // the character style of the mark, and what the level says over it
        let mut look = a("text:style-name").map(|n| (*self.resolve("text", Some(n))).clone()).unwrap_or_default();
        look.overlay(&run_format(e.first_child("style:text-properties"), &self.ix, || 24.0));
        // the symbol font of LibreOffice exists nowhere else, and its bullets are plain Unicode
        for k in [super::R::Ascii, super::R::EastAsia, super::R::Cs] {
            if is_number || matches!(look.get(k), Some("OpenSymbol" | "StarSymbol")) {
                look.clear(k);
            }
        }
        let look = look.xml();
        let look = if look.is_empty() { look } else { format!("<w:rPr>{look}</w:rPr>") };
        format!(
            "<w:lvl w:ilvl=\"{l}\"><w:start w:val=\"{start}\"/><w:numFmt w:val=\"{format}\"/>{follow}<w:lvlText w:val=\"{}\"/><w:lvlJc w:val=\"{jc}\"/>{ppr}{look}</w:lvl>",
            esc(&text)
        )
    }
}

/// The text of a numbered level: `%1.%2)`.
fn level_text(e: Element<'_>, l: u32, no_number: bool) -> String {
    let list_format = e.attr("style:num-list-format").or_else(|| e.attr("loext:num-list-format"));
    if let Some(f) = list_format.filter(|f| f.contains('%')) {
        // `%1%.%2%.`: a percent sign on both sides of the level
        let mut out = String::new();
        for (i, piece) in f.split('%').enumerate() {
            if i % 2 == 1 {
                out.push('%');
            }
            out.push_str(piece);
        }
        return out;
    }
    let shown = number(e.attr("text:display-levels")).unwrap_or(1).clamp(1, l + 1);
    let levels: Vec<String> = (l + 2 - shown..=l + 1).map(|n| format!("%{n}")).collect();
    let of = |k: &str| e.attr(k).unwrap_or("");
    let number = if no_number { String::new() } else { levels.join(".") };
    format!("{}{number}{}", of("style:num-prefix"), of("style:num-suffix"))
}
