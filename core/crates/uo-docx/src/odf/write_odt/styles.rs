//! The named styles, the list styles and the defaults of `styles.xml`.

use std::collections::HashMap;

use uo_jsnum::format::to_js_string;

use super::props::{num, para_xml, pt, text_attrs};
use super::{Writer, esc};
use crate::js::{JsNumber, NumKey};
use crate::model::formatting::{DocFormatting, NumLevel, StyleDef};
use crate::model::props::{PPr, RPr};
use crate::word::resolve::StyleResolver;

/// The levels of a list in Word.
const LEVELS: u32 = 9;

/// The name of the default paragraph style of an OpenDocument Text.
pub const STANDARD: &str = "Standard";

/// `heading 3` → 3, the name Word locks to an outline level.
fn heading(name: &str) -> Option<u32> {
    let l = name.to_ascii_lowercase();
    l.strip_prefix("heading ")?.parse::<u32>().ok().filter(|n| (1..=9).contains(n))
}

/// A name as an XML name: what a name does not have is its code between `_`.
fn encode(name: &str) -> String {
    let mut out = String::new();
    for (i, c) in name.chars().enumerate() {
        if c.is_alphabetic() || (i > 0 && (c.is_ascii_digit() || c == '-' || c == '.')) {
            out.push(c);
        } else {
            out.push_str(&format!("_{:x}_", u32::from(c)));
        }
    }
    out
}

/// The ODF names of the styles of paragraphs and of characters, by style id: the name and how people read it.
#[derive(Default)]
pub struct Names {
    pub para: HashMap<Box<str>, (String, String)>,
    pub char: HashMap<Box<str>, (String, String)>,
}

impl Names {
    pub fn new(fmt: &DocFormatting) -> Names {
        let mut names = Names::default();
        // the names said, and the last number each one was given
        let mut used: HashMap<(bool, String), u32> = HashMap::from([((true, STANDARD.to_owned()), 1)]);
        let default = fmt.styles.defaults.paragraph.as_deref();
        for (id, s) in fmt.styles.styles.iter() {
            let para = match &*s.r#type {
                "paragraph" => true,
                "character" if fmt.styles.defaults.character.as_deref() != Some(id) => false,
                _ => continue,
            };
            let shown = s.name.as_deref().filter(|n| !n.is_empty()).unwrap_or(id);
            let shown = heading(shown).map_or_else(|| shown.to_owned(), |n| format!("Heading {n}"));
            let mut name = encode(&shown);
            if para && default == Some(id) {
                name = STANDARD.to_owned();
            } else {
                let key = (para, name.clone());
                while used.contains_key(&(para, name.clone())) {
                    let n = used.get(&key).copied().unwrap_or(1).saturating_add(1);
                    used.insert(key.clone(), n);
                    name = format!("{}_{n}", key.1);
                }
                used.insert((para, name.clone()), 1);
            }
            (if para { &mut names.para } else { &mut names.char }).insert(id.into(), (name, shown));
        }
        names
    }
}

impl Writer<'_> {
    /// The styles of paragraphs and characters of the document, and its defaults.
    pub fn named_styles_xml(&mut self) -> String {
        let fmt = self.fmt;
        let dd = &fmt.styles.doc_defaults;
        let (r, p) = (dd.r_pr.as_deref().cloned().unwrap_or_default(), dd.p_pr.as_deref().cloned().unwrap_or_default());
        let r = RPr { sz: r.sz.or(Some(JsNumber::Num(20.0))), ..r };
        // Word keeps two lines together unless it is told not to
        let p = PPr { widow_control: p.widow_control.or(Some(true)), ..p };
        let (attrs, stops) = para_xml(&p, &p, &fmt.theme);
        let text = text_attrs(&r, 0.0, &fmt.theme, &mut self.fonts);
        let tab = num(Some(fmt.settings.default_tab_stop)).filter(|t| *t > 0.0).unwrap_or(720.0);
        let mut x = format!(
            "<style:default-style style:family=\"paragraph\"><style:paragraph-properties{attrs} style:tab-stop-distance=\"{}\">{stops}</style:paragraph-properties><style:text-properties{text}/></style:default-style>",
            pt(tab)
        );
        if !self.names.para.values().any(|n| n.0 == STANDARD) {
            x.push_str(&format!("<style:style style:name=\"{STANDARD}\" style:family=\"paragraph\" style:class=\"text\"/>"));
        }
        for (id, s) in fmt.styles.styles.iter() {
            let para = &*s.r#type == "paragraph";
            let names = if para { &self.names.para } else { &self.names.char };
            let Some((name, shown)) = names.get(id).cloned() else { continue };
            let other = |of: Option<&str>| of.filter(|o| *o != id).and_then(|o| names.get(o)).map(|n| n.0.clone());
            let (parent, next) = (other(s.based_on.as_deref()), other(s.next.as_deref()));
            let family = if para { "paragraph" } else { "text" };
            x.push_str(&format!("<style:style style:name=\"{name}\""));
            if shown != name {
                x.push_str(&format!(" style:display-name=\"{}\"", esc(&shown)));
            }
            x.push_str(&format!(" style:family=\"{family}\""));
            parent.into_iter().for_each(|p| x.push_str(&format!(" style:parent-style-name=\"{p}\"")));
            next.into_iter().for_each(|p| x.push_str(&format!(" style:next-style-name=\"{p}\"")));
            let mut body = String::new();
            let mut size = 0.0;
            if para {
                let level = heading(&shown).or_else(|| s.p_pr.as_deref().and_then(|p| num(p.outline_lvl)).and_then(level_of));
                level.into_iter().for_each(|l| x.push_str(&format!(" style:default-outline-level=\"{l}\"")));
                x.push_str(" style:class=\"text\"");
                let all = self.resolver.para_style(fmt, Some(id));
                size = num(all.r_pr.sz).unwrap_or(0.0);
                if let Some(p) = s.p_pr.as_deref() {
                    let (attrs, stops) = para_xml(p, &all.p_pr, &fmt.theme);
                    if !(attrs.is_empty() && stops.is_empty()) {
                        body = format!("<style:paragraph-properties{attrs}>{stops}</style:paragraph-properties>");
                    }
                }
            }
            let text = s.r_pr.as_deref().map(|r| text_attrs(r, size, &fmt.theme, &mut self.fonts)).unwrap_or_default();
            if !text.is_empty() {
                body.push_str(&format!("<style:text-properties{text}/>"));
            }
            x.push_str(&format!(">{body}</style:style>"));
        }
        x
    }

    /// The list styles of the numbers the text used.
    pub fn list_styles_xml(&mut self) -> String {
        let mut x = String::new();
        for id in std::mem::take(&mut self.nums).into_iter().map(NumKey::get) {
            x.push_str(&format!("<text:list-style style:name=\"WWNum{}\">", to_js_string(id)));
            for l in 0..LEVELS {
                let level = crate::word::numbering::NumberingState::level_in(self.fmt, JsNumber::Num(id), JsNumber::Num(f64::from(l)));
                let first = self.fmt.numbering.nums.get(&to_js_string(id)).and_then(|n| n.overrides.get(&l.to_string()));
                let start = first.and_then(|o| num(o.start_override)).or_else(|| level.and_then(|v| num(v.start))).unwrap_or(1.0);
                x.push_str(&self.level_xml(level, l, start));
            }
            x.push_str("</text:list-style>");
        }
        x
    }

    fn level_xml(&mut self, level: Option<&NumLevel>, l: u32, start: f64) -> String {
        let format = level.and_then(|v| v.num_fmt.as_deref()).unwrap_or(if level.is_some() { "decimal" } else { "none" });
        let text = level.and_then(|v| v.lvl_text.as_deref()).unwrap_or("");
        let mut look = level.and_then(|v| v.r_pr.as_deref()).cloned().unwrap_or_default();
        let (tag, own) = if format == "bullet" {
            let font = look.r_fonts.as_deref().and_then(|f| f.ascii.clone()).unwrap_or_default();
            let c = text.chars().next().unwrap_or('\u{2022}');
            // the symbol fonts by what they show: another machine may not have them
            let plain = match (&*font, u32::from(c) & 0xff) {
                ("Symbol", 0xb7) => Some('\u{2022}'),
                ("Wingdings", 0xa7) => Some('\u{25aa}'),
                ("Wingdings", 0xd8) => Some('\u{27a2}'),
                ("Wingdings", 0xfc) => Some('\u{2714}'),
                ("Wingdings", 0x76) => Some('\u{2756}'),
                ("Wingdings", 0x71) => Some('\u{2751}'),
                _ => None,
            };
            if plain.is_some() {
                look.r_fonts = None;
            }
            ("text:list-level-style-bullet", format!(" text:bullet-char=\"{}\"", esc(&plain.unwrap_or(c).to_string())))
        } else {
            let format = match format {
                "none" => "",
                "lowerLetter" => "a",
                "upperLetter" => "A",
                "lowerRoman" => "i",
                "upperRoman" => "I",
                _ => "1",
            };
            let start = if start == 1.0 { String::new() } else { format!(" text:start-value=\"{}\"", to_js_string(start)) };
            ("text:list-level-style-number", format!(" style:num-format=\"{format}\"{}{start}", number_text(text, l)))
        };
        let ind = level.and_then(|v| v.p_pr.as_deref()).and_then(|p| p.ind.as_deref());
        let left = ind.and_then(|i| num(i.left)).unwrap_or(0.0);
        let first = ind.and_then(|i| num(i.hanging).map(|h| -h).or(num(i.first_line))).unwrap_or(0.0);
        let follow = match level.and_then(|v| v.suff.as_deref()) {
            Some("space") => "space",
            Some("nothing") => "nothing",
            _ => "listtab",
        };
        let jc = match level.and_then(|v| v.lvl_jc.as_deref()) {
            Some("right" | "end") => " fo:text-align=\"end\"",
            Some("center") => " fo:text-align=\"center\"",
            _ => "",
        };
        let align = if ind.is_some() {
            format!(
                "<style:list-level-label-alignment text:label-followed-by=\"{follow}\" fo:margin-left=\"{}\" fo:text-indent=\"{}\"/>",
                pt(left),
                pt(first)
            )
        } else {
            format!("<style:list-level-label-alignment text:label-followed-by=\"{follow}\"/>")
        };
        let look = text_attrs(&look, 0.0, &self.fmt.theme, &mut self.fonts);
        let look = if look.is_empty() { look } else { format!("<style:text-properties{look}/>") };
        format!(
            "<{tag} text:level=\"{}\"{own}><style:list-level-properties text:list-level-position-and-space-mode=\"label-alignment\"{jc}>{align}</style:list-level-properties>{look}</{tag}>",
            l + 1
        )
    }

    /// Whether the paragraph style ends with a property that switches: with the same in a character style it cancels out.
    pub fn style_switches(&mut self, style: Option<&str>) -> (bool, bool) {
        let r = self.resolver.para_style(self.fmt, style);
        (r.r_pr.b == Some(true), r.r_pr.i == Some(true))
    }
}

/// `0..=8` of `w:outlineLvl` as an outline level.
fn level_of(v: f64) -> Option<u32> {
    (0.0..=8.0).contains(&v).then(|| uo_jsnum::conv::to_uint32(v) + 1)
}

/// The prefix, the suffix and the levels shown of a `w:lvlText`: `(%1.%2)`. A text that is not levels with dots between them
/// is also said whole (`loext:num-list-format`), which LibreOffice prefers.
fn number_text(text: &str, l: u32) -> String {
    let (Some(from), Some(to)) = (text.find('%'), text.rfind('%')) else {
        return format!(" style:num-prefix=\"{}\" style:num-suffix=\"\"", esc(text));
    };
    let end = text.get(to + 1..).and_then(|r| r.chars().next()).map_or(text.len(), |c| to + 1 + c.len_utf8());
    let (prefix, levels, suffix) = (text.get(..from).unwrap_or(""), text.get(from..end).unwrap_or(""), text.get(end..).unwrap_or(""));
    let shown = u32::try_from(levels.matches('%').count()).unwrap_or(1).clamp(1, l + 1);
    let mut whole = String::new();
    let mut rest = text;
    while let Some((before, after)) = rest.split_once('%') {
        let mut c = after.chars();
        let d = c.next().filter(char::is_ascii_digit);
        whole.push_str(before);
        d.into_iter().for_each(|d| whole.push_str(&format!("%{d}%")));
        rest = if d.is_some() { c.as_str() } else { after };
    }
    whole.push_str(rest);
    let display = if shown > 1 { format!(" text:display-levels=\"{shown}\"") } else { String::new() };
    format!(" style:num-prefix=\"{}\" style:num-suffix=\"{}\" loext:num-list-format=\"{}\"{display}", esc(prefix), esc(suffix), esc(&whole))
}

/// The style of a paragraph, or the default one.
pub fn style_of<'f>(fmt: &'f DocFormatting, id: Option<&'f str>) -> Option<&'f StyleDef> {
    fmt.styles.styles.get(StyleResolver::para_style_id(fmt, id)?)
}
