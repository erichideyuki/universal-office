//! Master pages, page layouts and sections → `w:sectPr` with its headers and footers.

use std::collections::HashMap;

use uo_opc::xml::Element;

use super::props::{borders_xml, length, padding};
use super::{Conv, Part, Place, int, within};

/// The section being written.
#[derive(Clone, Default)]
pub struct Section<'d> {
    master: Option<&'d str>,
    /// `style:page-number` of the paragraph that starts it
    first_page: Option<u32>,
    /// the `style:section-properties` with its columns
    columns: Option<Element<'d>>,
    /// it goes on in the page of the one before
    continuous: bool,
}

#[derive(Default)]
pub struct Pages<'d> {
    /// name, `header` or `footer`, content
    pub parts: Vec<(String, &'static str, Part)>,
    /// the references of a master page, and whether its first page is another one
    done: HashMap<(&'d str, bool), (String, bool)>,
    /// some section has another header on the even pages
    pub even_odd: bool,
    empty: [Option<String>; 2],
}

impl<'d> Conv<'_, 'd> {
    /// A paragraph that names a master page starts a section there.
    pub fn new_page(&mut self, style: Option<&'d str>, master: Option<&'d str>, part: &mut Part) {
        let Some(master) = master else { return };
        let number = self.ix.property("paragraph", style, "style:paragraph-properties", "style:page-number");
        let next = Section { master: Some(master), first_page: number.and_then(|n| n.parse::<u32>().ok()), ..Section::default() };
        if !part.x.is_empty() {
            self.close_section(part);
        }
        self.section = next;
    }

    /// Ends the section after the last block.
    fn close_section(&mut self, part: &mut Part) {
        let x = self.section_xml(part);
        match part.last_ppr {
            // one paragraph ends only one section
            Some(at) if !part.x.get(..at).is_some_and(|b| b.ends_with("</w:sectPr>")) => {
                part.x.insert_str(at, &x);
                part.last_ppr = Some(at + x.len());
            }
            _ => {
                part.x.push_str("<w:p><w:pPr>");
                part.x.push_str(&x);
                part.last_ppr = Some(part.x.len());
                part.x.push_str("</w:pPr></w:p>");
            }
        }
        self.first_section = false;
    }

    /// `text:section`: a section of Word when it has columns.
    pub fn section_block(&mut self, e: Element<'d>, part: &mut Part, at: Place) {
        let style = e.attr("text:style-name");
        let columns = self.ix.chain("section", style).into_iter().find_map(|s| s.first_child("style:section-properties"));
        let columns = columns.filter(|p| at == Place::Body && column_count(*p) > 1);
        let Some(columns) = columns else { return self.blocks(e, part, at, None) };
        let outer = self.section.clone();
        if part.x.is_empty() {
            self.section.columns = Some(columns);
        } else {
            self.close_section(part);
            self.section = Section { columns: Some(columns), continuous: true, first_page: None, ..outer.clone() };
        }
        self.blocks(e, part, at, None);
        self.close_section(part);
        self.section = Section { continuous: true, first_page: None, ..outer };
    }

    /// The `w:sectPr` of the open section.
    pub fn section_xml(&mut self, body: &mut Part) -> String {
        let s = self.section.clone();
        let master = s.master.or_else(|| self.ix.masters.get_index_of("Standard").map(|_| "Standard"));
        let master = master.or_else(|| self.ix.masters.keys().next().copied());
        let e = master.and_then(|m| self.ix.masters.get(m)).copied();
        let layout = e.and_then(|m| self.ix.page_layout(m.attr("style:page-layout-name")?));
        let p = layout.and_then(|l| l.first_child("style:page-layout-properties"));
        let (refs, title) = match (master, e) {
            (Some(m), Some(e)) => self.references(m, e, body),
            _ => (String::new(), false),
        };

        let of = |k: &str| p.and_then(|p| length(p.attr(k)));
        let (w, h) = (of("fo:page-width").unwrap_or(11906.0), of("fo:page-height").unwrap_or(16838.0));
        let landscape = p.and_then(|p| p.attr("style:print-orientation")) == Some("landscape");
        let margin =
            |side: &str| of(&format!("fo:margin-{side}")).or_else(|| of("fo:margin")).unwrap_or(if p.is_some() { 0.0 } else { 1417.0 });
        // the text starts after the header, which starts at the margin of the page
        let around = |style: &str, has: bool, gap: &str| {
            let hf = layout.and_then(|l| l.first_child(style)).filter(|_| has)?.first_child("style:header-footer-properties")?;
            let height = length(hf.attr("svg:height").or_else(|| hf.attr("fo:min-height"))).unwrap_or(0.0);
            // LibreOffice counts the gap in the height; what is smaller than the gap does not
            Some(uo_jsnum::math::max(height, length(hf.attr(gap)).unwrap_or(0.0)))
        };
        let has = |names: &[&str]| e.is_some_and(|m| names.iter().any(|n| m.first_child(n).is_some_and(is_shown)));
        let header = has(&["style:header", "style:header-left", "style:header-first"]);
        let footer = has(&["style:footer", "style:footer-left", "style:footer-first"]);
        let (top, bottom) = (margin("top"), margin("bottom"));
        let mut x = String::from("<w:sectPr>");
        x.push_str(&refs);
        if s.continuous {
            x.push_str("<w:type w:val=\"continuous\"/>");
        }
        let orient = if landscape { " w:orient=\"landscape\"" } else { "" };
        x.push_str(&format!("<w:pgSz w:w=\"{}\" w:h=\"{}\"{orient}/>", int(w), int(h)));
        x.push_str(&format!(
            "<w:pgMar w:top=\"{}\" w:right=\"{}\" w:bottom=\"{}\" w:left=\"{}\" w:header=\"{}\" w:footer=\"{}\" w:gutter=\"0\"/>",
            int(top + around("style:header-style", header, "fo:margin-bottom").unwrap_or(0.0)),
            int(margin("right")),
            int(bottom + around("style:footer-style", footer, "fo:margin-top").unwrap_or(0.0)),
            int(margin("left")),
            int(if header { top } else { 708.0 }),
            int(if footer { bottom } else { 708.0 }),
        ));
        if let Some(b) = p.map(|p| borders_xml(p, false)).filter(|b| !b.is_empty()) {
            // the padding is from the border to the text
            let space = p.and_then(|p| padding(p, "top")).unwrap_or(0.0) / 20.0;
            let b = b.replace("w:space=\"0\"", &format!("w:space=\"{}\"", int(within(space, 0.0, 31.0))));
            x.push_str(&format!("<w:pgBorders w:offsetFrom=\"text\">{b}</w:pgBorders>"));
        }
        let format = match p.and_then(|p| p.attr("style:num-format")) {
            Some("a") => " w:fmt=\"lowerLetter\"",
            Some("A") => " w:fmt=\"upperLetter\"",
            Some("i") => " w:fmt=\"lowerRoman\"",
            Some("I") => " w:fmt=\"upperRoman\"",
            _ => "",
        };
        let start = s.first_page.map(|n| format!(" w:start=\"{n}\"")).unwrap_or_default();
        if !format.is_empty() || !start.is_empty() {
            x.push_str(&format!("<w:pgNumType{format}{start}/>"));
        }
        x.push_str(&s.columns.or(p).map(columns_xml).unwrap_or_default());
        if title {
            x.push_str("<w:titlePg/>");
        }
        if matches!(p.and_then(|p| p.attr("style:writing-mode")), Some("rl-tb" | "rl")) {
            x.push_str("<w:bidi/>");
        }
        x + "</w:sectPr>"
    }

    /// The references to the headers and footers of a master page, and whether its first page has others.
    fn references(&mut self, name: &'d str, m: Element<'d>, body: &mut Part) -> (String, bool) {
        let key = (name, self.first_section);
        if let Some(d) = self.pages.done.get(&key) {
            return d.clone();
        }
        // a page followed by pages of another master: the first page of the section
        let next = m.attr("style:next-style-name").filter(|n| *n != name).and_then(|n| self.ix.masters.get(n)).copied();
        let rest = next.unwrap_or(m);
        let title = next.is_some() || ["style:header-first", "style:footer-first"].iter().any(|n| m.first_child(n).is_some_and(is_shown));
        let mut refs = String::new();
        for (i, kind) in ["header", "footer"].into_iter().enumerate() {
            let find = |of: Element<'d>, suffix: &str| of.first_child(&format!("style:{kind}{suffix}")).filter(|e| is_shown(*e));
            let first = if next.is_some() { find(m, "") } else { find(m, "-first") };
            let even = find(rest, "-left");
            self.pages.even_odd |= even.is_some();
            let mut put = |s: &mut Self, of: &str, e: Option<Element<'d>>, always: bool| {
                let id = match e {
                    Some(e) => s.story(kind, e, body),
                    // without a reference it would have the one of the section before
                    None if always => s.empty_story(i, kind, body),
                    None => return,
                };
                refs.push_str(&format!("<w:{kind}Reference w:type=\"{of}\" r:id=\"{id}\"/>"));
            };
            let later = !self.first_section;
            put(self, "even", even, later && self.pages.even_odd);
            put(self, "default", find(rest, ""), later);
            put(self, "first", first, title && later);
        }
        self.pages.done.insert(key, (refs.clone(), title));
        (refs, title)
    }

    fn story(&mut self, kind: &'static str, e: Element<'d>, body: &mut Part) -> String {
        let mut part = Part::default();
        let outer = (std::mem::replace(&mut self.ix.in_styles, true), self.pending_break, self.inserted.take());
        let before = std::mem::take(&mut self.prefix);
        self.pending_break = false;
        self.blocks(e, &mut part, Place::Inside, None);
        if part.last_ppr.is_none() {
            self.paragraph_of(None, &mut part, Place::Inside, None);
        }
        self.prefix = before;
        (self.ix.in_styles, self.pending_break, self.inserted) = outer;
        self.add_story(kind, part, body)
    }

    fn empty_story(&mut self, i: usize, kind: &'static str, body: &mut Part) -> String {
        if let Some(id) = self.pages.empty.get(i).cloned().flatten() {
            return id;
        }
        let id = self.add_story(kind, Part { x: "<w:p/>".into(), ..Part::default() }, body);
        if let Some(slot) = self.pages.empty.get_mut(i) {
            *slot = Some(id.clone());
        }
        id
    }

    fn add_story(&mut self, kind: &'static str, part: Part, body: &mut Part) -> String {
        let n = self.pages.parts.iter().filter(|p| p.1 == kind).count() + 1;
        let name = format!("{kind}{n}.xml");
        let id = body.rel(kind, &name, false);
        self.pages.parts.push((name, kind, part));
        id
    }
}

fn is_shown(e: Element<'_>) -> bool {
    e.attr("style:display") != Some("false")
}

fn column_count(p: Element<'_>) -> u32 {
    let n = p.first_child("style:columns").and_then(|c| c.attr("fo:column-count"));
    n.and_then(|n| n.parse::<u32>().ok()).unwrap_or(1).min(45)
}

/// `w:cols` of the columns of a page or a section.
fn columns_xml(p: Element<'_>) -> String {
    let n = column_count(p);
    let Some(c) = p.first_child("style:columns").filter(|_| n > 1) else { return String::new() };
    let of = |e: Element<'_>, k: &str| length(e.attr(k)).unwrap_or(0.0);
    let each: Vec<Element<'_>> = c.children_named("style:column").collect();
    // the space between two is half of one and half of the other
    let gap = length(c.attr("fo:column-gap"))
        .or_else(|| Some(of(*each.first()?, "fo:end-indent") + of(*each.get(1)?, "fo:start-indent")))
        .unwrap_or(0.0);
    let line = if c.first_child("style:column-sep").is_some() { " w:sep=\"1\"" } else { "" };
    format!("<w:cols w:num=\"{n}\" w:space=\"{}\"{line}/>", int(gap))
}
