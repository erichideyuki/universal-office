//! An OpenDocument Text read BY CONVERSION, as the `.doc` and the `.xls`: the package becomes the equivalent `.docx` (styles,
//! numbering, notes, headers, links, frames), which the normal reader opens. One model and one renderer, and what the editor
//! saves as `.docx` is what the `.odt` said.
//!
//! What Word has no place for is left out: style:drop-cap, the shadow of a paragraph, formulas and charts as objects (their
//! replacement picture stays), the ruby text and the scripts and forms.

mod drawing;
mod index;
mod lists;
mod page;
mod props;
mod styles;
mod table;

use std::collections::{HashMap, HashSet};
use std::rc::Rc;

use uo_jsnum::parse::parse_int;
use uo_jsnum::text::trim;
use uo_opc::package::OpenOptions;
use uo_opc::xml::{Element, Node};
use uo_opc::{Package, xml};

use self::index::Index;
use self::lists::{Lists, OpenList};
use self::page::Section;
use self::props::{ParaFormat, R, RunFormat, TOGGLES};
use crate::error::DocxError;
use crate::limits::DocxLimits;
use crate::read::DOCX;

/// Spans, links and fields nested deeper, through the boxes and notes in them too, are read as their text.
const MAX_INLINE: u32 = 64;
/// The most spaces a `text:s` stands for.
const MAX_SPACES: f64 = 4096.0;
/// What the repetitions (`…-repeated`, `text:s`, the cells a merge covers) may add to the document, in bytes. Past it each
/// element is there once: a file of a few kilobytes cannot ask for gigabytes.
const MAX_REPEATED: usize = 32 << 20;
/// The longest name of a font, a style or an author, which each use of it repeats (Word: 253 characters for a style).
const MAX_NAME: usize = 253;

const OFFICE_REL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
const HEAD: &str = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>";
/// The namespaces of the root of a part with content.
const NS: &str = "xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\" \
xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\" \
xmlns:mc=\"http://schemas.openxmlformats.org/markup-compatibility/2006\" \
xmlns:wp=\"http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing\" \
xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" \
xmlns:pic=\"http://schemas.openxmlformats.org/drawingml/2006/picture\" \
xmlns:wps=\"http://schemas.microsoft.com/office/word/2010/wordprocessingShape\"";

/// Text for an attribute or an element, without the characters XML has no place for.
fn esc(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\t' | '\n' | '\r' | ' '..='\u{fffd}' | '\u{10000}'.. => out.push(c),
            _ => {}
        }
    }
    out
}

/// A whole number of twips, points or the like.
fn int(v: f64) -> String {
    let v = uo_jsnum::math::round(v);
    if v == 0.0 || !v.is_finite() { "0".to_owned() } else { uo_jsnum::format::to_js_string(v) }
}

/// The start of a name, as long as names are.
fn short(name: &str) -> &str {
    name.char_indices().nth(MAX_NAME).map_or(name, |(at, _)| name.get(..at).unwrap_or(name))
}

/// `v` between two bounds.
fn within(v: f64, least: f64, most: f64) -> f64 {
    uo_jsnum::math::max(least, uo_jsnum::math::min(most, v))
}

/// A part of the package being written: its content and its relationships.
#[derive(Default)]
struct Part {
    x: String,
    /// type, target, external
    rels: Vec<(&'static str, String, bool)>,
    /// (type, target) → the position of the relationship
    known: HashMap<(&'static str, String), usize>,
    /// Where the `w:pPr` of the last block ends, when it is a paragraph.
    last_ppr: Option<usize>,
}

impl Part {
    /// The id of a relationship.
    fn rel(&mut self, kind: &'static str, target: &str, external: bool) -> String {
        let next = self.rels.len();
        let at = *self.known.entry((kind, target.to_owned())).or_insert(next);
        if at == next {
            self.rels.push((kind, target.to_owned(), external));
        }
        format!("rId{}", at + 1)
    }

    fn rels_xml(&self) -> String {
        let mut x = format!("{HEAD}<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">");
        for (i, (kind, target, external)) in self.rels.iter().enumerate() {
            let mode = if *external { " TargetMode=\"External\"" } else { "" };
            x.push_str(&format!("<Relationship Id=\"rId{}\" Type=\"{OFFICE_REL}{kind}\" Target=\"{}\"{mode}/>", i + 1, esc(target)));
        }
        x + "</Relationships>"
    }
}

/// Where a block is.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Place {
    Body,
    /// a cell, a note, a frame, a header
    Inside,
}

/// A change of `text:tracked-changes`.
struct Change<'d> {
    /// the attributes of `w:ins` and `w:del`: author and date
    by: Rc<str>,
    deleted: Option<Element<'d>>,
}

struct Conv<'p, 'd> {
    pkg: &'p Package,
    limits: &'p DocxLimits,
    ix: Index<'d>,
    /// (family, name) → the id of the style
    style_ids: HashMap<(&'d str, &'d str), String>,
    /// the properties a style ends with, by story, family and name
    resolved: HashMap<(bool, &'d str, &'d str), Rc<RunFormat>>,
    lists: Lists<'d>,
    /// footnotes and endnotes: the part and how many it has
    notes: [(Part, u32); 2],
    comments: (Part, u32),
    media: HashMap<String, Option<String>>,
    media_parts: Vec<(String, Vec<u8>)>,
    changes: HashMap<&'d str, Change<'d>>,
    /// the insertion the text is in
    inserted: Option<Rc<str>>,
    /// annotations that end somewhere else
    ranges: HashSet<&'d str>,
    range_ids: HashMap<&'d str, u32>,
    bookmarks: HashMap<&'d str, u32>,
    next_id: u32,
    drawings: u32,
    depth: u32,
    /// spans, links and fields around, through the blocks in them
    inlines: u32,
    /// bytes the repetitions added ([`MAX_REPEATED`])
    repeated: usize,
    /// a note is being written: one inside it is its text
    in_note: bool,
    /// a comment is being written: it has no other in it
    in_comment: bool,
    /// the next paragraph starts a page (`fo:break-after` of the one before)
    pending_break: bool,
    /// runs for the start of the next paragraph: the number of a note, a frame anchored to a page
    prefix: String,
    page_frames: Vec<Element<'d>>,
    section: Section<'d>,
    first_section: bool,
    pages: page::Pages<'d>,
}

/// The inline content being written: the text that has not been written yet, and its format.
struct Inline<'a> {
    part: &'a mut Part,
    /// the format the paragraph ends with, for the properties that switch
    para: Rc<RunFormat>,
    buf: String,
    format: RunFormat,
    /// white space here adds nothing: after a space, or at the start
    after_space: bool,
    in_link: bool,
    /// where the last run of text starts in the part
    last_run: Option<usize>,
}

/// The `.docx` of an `.odt`.
///
/// # Errors
/// No `content.xml` or no text in it, malformed XML, or a limit of the package.
pub fn odt_to_docx(pkg: &Package, limits: &DocxLimits) -> Result<Package, DocxError> {
    let read = |name: &str| match pkg.xml_part(name, &DOCX) {
        Ok(d) => Ok(Some(d)),
        Err(uo_opc::Error::MissingPart(_)) => Ok(None),
        Err(e) => Err(e),
    };
    let content: xml::Document = read("content.xml")?.ok_or(DocxError::Corrupt("ODF package without content.xml"))?;
    let styles = read("styles.xml")?;
    let meta = read("meta.xml").ok().flatten();
    let text = content.root().first_child("office:body").and_then(|b| b.first_child("office:text"));
    let text = text.ok_or(DocxError::Corrupt("content.xml without office:body/office:text"))?;
    let mut c = Conv {
        pkg,
        limits,
        ix: Index::new(content.root(), styles.as_ref().map(xml::Document::root)),
        style_ids: HashMap::new(),
        resolved: HashMap::new(),
        lists: Lists::default(),
        notes: Default::default(),
        comments: Default::default(),
        media: HashMap::new(),
        media_parts: Vec::new(),
        changes: HashMap::new(),
        inserted: None,
        ranges: HashSet::new(),
        range_ids: HashMap::new(),
        bookmarks: HashMap::new(),
        next_id: 1,
        drawings: 0,
        depth: 0,
        inlines: 0,
        repeated: 0,
        in_note: false,
        in_comment: false,
        pending_break: false,
        prefix: String::new(),
        page_frames: Vec::new(),
        section: Section::default(),
        first_section: true,
        pages: page::Pages::default(),
    };
    c.style_ids = styles::ids(&c.ix);
    c.look_ahead(text);
    let mut body = Part::default();
    c.blocks(text, &mut body, Place::Body, None);
    if !c.page_frames.is_empty() || body.last_ppr.is_none() {
        // what is anchored to a page after the last paragraph, and a document that ends with a table
        c.paragraph_of(None, &mut body, Place::Body, None);
    }
    let last = c.section_xml(&mut body);
    body.x.push_str(&last);
    Ok(c.package(body, meta.as_ref().map(xml::Document::root)))
}

fn is_block(name: &str) -> bool {
    matches!(name, "text:p" | "text:h" | "text:list" | "table:table" | "text:section" | "text:numbered-paragraph")
}

impl<'d> Conv<'_, 'd> {
    /// The tracked changes, and the comments with a range.
    fn look_ahead(&mut self, text: Element<'d>) {
        for region in text.child_elements().filter(|e| e.name() == "text:tracked-changes").flat_map(Element::child_elements) {
            let Some(id) = region.attr("xml:id").or_else(|| region.attr("text:id")) else { continue };
            let Some(kind) = region.child_elements().find(|k| matches!(k.name(), "text:insertion" | "text:deletion")) else { continue };
            let info = kind.first_child("office:change-info");
            let of = |k: &str| info.and_then(|i| i.first_child(k)).map(|e| e.text_content()).unwrap_or_default();
            let by = format!("w:author=\"{}\"{}", esc(short(&of("dc:creator"))), date(&of("dc:date"))).into();
            self.changes.insert(id, Change { by, deleted: (kind.name() == "text:deletion").then_some(kind) });
        }
        self.ranges = text.descendants().filter(|e| e.name() == "office:annotation-end").filter_map(|e| e.attr("office:name")).collect();
    }

    fn id(&mut self) -> u32 {
        self.next_id = self.next_id.saturating_add(1);
        self.next_id
    }

    /// Whether a repetition may add `bytes` more; they are counted.
    fn repeat(&mut self, bytes: usize) -> bool {
        self.repeated = self.repeated.saturating_add(bytes);
        self.repeated <= MAX_REPEATED
    }

    /// What `f` writes, apart from the content of the part but with its relationships.
    fn apart(&mut self, part: &mut Part, f: impl FnOnce(&mut Self, &mut Part)) -> String {
        let (x, last) = (std::mem::take(&mut part.x), part.last_ppr.take());
        f(self, part);
        part.last_ppr = last;
        std::mem::replace(&mut part.x, x)
    }

    /// The blocks in `parent`.
    fn blocks(&mut self, parent: Element<'d>, part: &mut Part, at: Place, list: Option<&OpenList<'d>>) {
        if self.depth >= self.limits.max_nesting {
            let text = parent.text_content();
            self.plain(&text, part);
            return;
        }
        self.depth += 1;
        for e in parent.child_elements() {
            match e.name() {
                "text:p" | "text:h" => self.paragraph_of(Some(e), part, at, None),
                "text:list" => self.list(e, part, at, list),
                "table:table" => self.table(e, part, at),
                "text:section" => self.section_block(e, part, at),
                "text:change-start" | "text:change-end" => self.change_mark(e),
                "text:tracked-changes" => {}
                name if name.starts_with("draw:") => self.page_frames.push(e),
                // an index (its text is in it), a numbered paragraph and what is not known
                _ if e.child_elements().any(|c| is_block(c.name()) || c.name().starts_with("text:index-")) => {
                    self.blocks(e, part, at, list);
                }
                _ => {}
            }
        }
        self.depth -= 1;
    }

    fn change_mark(&mut self, e: Element<'d>) {
        self.inserted = match e.name() {
            "text:change-start" => {
                let c = e.attr("text:change-id").and_then(|id| self.changes.get(id));
                c.filter(|c| c.deleted.is_none()).map(|c| Rc::clone(&c.by))
            }
            _ => None,
        };
    }

    /// A paragraph with plain text (what is nested too deep).
    fn plain(&mut self, text: &str, part: &mut Part) {
        part.x.push_str("<w:p><w:pPr>");
        part.last_ppr = Some(part.x.len());
        part.x.push_str("</w:pPr><w:r><w:t xml:space=\"preserve\">");
        part.x.push_str(&esc(text));
        part.x.push_str("</w:t></w:r></w:p>");
    }

    /// The properties a style ends with, its parents and defaults included.
    fn resolve(&mut self, family: &'d str, name: Option<&'d str>) -> Rc<RunFormat> {
        let key = (self.ix.in_styles, family, name.unwrap_or(""));
        if let Some(f) = self.resolved.get(&key) {
            return Rc::clone(f);
        }
        let mut out = RunFormat::default();
        for e in self.ix.chain(family, name).into_iter().rev() {
            let size = size_of(&out);
            out.overlay(&props::run_format(e.first_child("style:text-properties"), &self.ix, || size));
        }
        let out = Rc::new(out);
        self.resolved.insert(key, Rc::clone(&out));
        out
    }

    /// What an automatic style sets by itself.
    fn direct(&mut self, family: &'d str, style: Element<'d>) -> RunFormat {
        let parent = style.attr("style:parent-style-name").or((family == "paragraph").then_some("Standard"));
        let base = self.resolve(family, parent);
        let size = || size_of(&base);
        let mut f = props::run_format(style.first_child("style:text-properties"), &self.ix, size);
        // the font of LibreOffice's mark-up is said twice: only what is another one
        for k in [R::Ascii, R::EastAsia, R::Cs, R::Lang] {
            if f.get(k) == base.get(k) {
                f.clear(k);
            }
        }
        f
    }

    /// A paragraph or a heading; without an element, an empty one.
    fn paragraph_of(&mut self, e: Option<Element<'d>>, part: &mut Part, at: Place, item: Option<lists::Item>) {
        let name = e.and_then(|e| e.attr("text:style-name")).filter(|n| !n.is_empty());
        let auto = name.and_then(|n| self.ix.automatic("paragraph", n));
        let named = auto.map_or(name, |a| a.attr("style:parent-style-name")).unwrap_or("Standard");
        if at == Place::Body {
            let master = auto.or_else(|| self.ix.named.get(&("paragraph", named)).copied()).and_then(|s| s.attr("style:master-page-name"));
            self.new_page("paragraph", name, master.filter(|m| !m.is_empty()), part);
        }
        const GROUP: &str = "style:paragraph-properties";
        let property = |ix: &Index<'d>, attr: &str| ix.property("paragraph", name.or(Some("Standard")), GROUP, attr);
        let rtl = matches!(property(&self.ix, "style:writing-mode"), Some("rl-tb" | "rl"));
        let margin = props::length(property(&self.ix, "fo:margin-left")).unwrap_or(0.0);
        let mut p = ParaFormat::read(auto.and_then(|a| a.first_child(GROUP)), rtl, margin);
        p.style = self.style_ids.get(&("paragraph", named)).cloned();
        if std::mem::take(&mut self.pending_break) {
            p.page_break = Some(true);
        }
        self.pending_break = property(&self.ix, "fo:break-after") == Some("page");
        let column = property(&self.ix, "fo:break-before") == Some("column");
        if let Some(h) = e.filter(|e| e.name() == "text:h") {
            let level = parse_int(h.attr("text:outline-level").unwrap_or("1"), 10);
            let level = if (1.0..=9.0).contains(&level) { uo_jsnum::conv::to_uint32(level) - 1 } else { 0 };
            if self.style_outline(named) != Some(level) {
                p.outline = Some(level);
            }
            if item.is_none() && h.attr("text:is-list-header") != Some("true") {
                p.num = self.heading_number(level);
            }
        }
        if let Some(i) = item {
            p.num = Some((i.num, i.level));
            if i.num == 0 {
                // another paragraph of the item: it stands under the text of the first one
                (p.left, p.first) = (p.left.or(Some(i.left)), p.first.or(Some(0.0)));
            }
        }

        let direct = auto.map(|a| self.direct("paragraph", a)).unwrap_or_default();
        let mut para = (*self.resolve("paragraph", Some(named))).clone();
        para.overlay(&direct);
        let prefix = std::mem::take(&mut self.prefix);
        let frames = if at == Place::Body { std::mem::take(&mut self.page_frames) } else { Vec::new() };
        let content = self.apart(part, |c, part| {
            part.x.push_str(&prefix);
            if column {
                part.x.push_str("<w:r><w:br w:type=\"column\"/></w:r>");
            }
            let mut st = Inline {
                part,
                para: Rc::new(para),
                buf: String::new(),
                format: RunFormat::default(),
                after_space: true,
                in_link: false,
                last_run: None,
            };
            for f in frames {
                c.drawing(f, &mut st, &direct);
            }
            if let Some(e) = e {
                c.inline(e, &mut st, &direct);
            }
            // the white space before the end tag is not text
            if st.after_space && st.buf.ends_with(' ') {
                st.buf.pop();
            }
            c.flush(&mut st);
        });
        let mark = direct.xml();
        let mark = match self.inserted.clone() {
            Some(by) => format!("<w:ins w:id=\"{}\" {by}/>{mark}", self.id()),
            None => mark,
        };
        part.x.push_str("<w:p><w:pPr>");
        part.x.push_str(&p.xml(&mark));
        part.last_ppr = Some(part.x.len());
        part.x.push_str("</w:pPr>");
        part.x.push_str(&content);
        part.x.push_str("</w:p>");
    }

    /// The outline level the style gives (from 0).
    fn style_outline(&self, named: &'d str) -> Option<u32> {
        let level = self.ix.chain("paragraph", Some(named)).into_iter().find_map(|e| e.attr("style:default-outline-level"))?;
        level.parse::<u32>().ok()?.checked_sub(1)
    }

    // ───────────────────────── text ─────────────────────────

    /// Writes the text that waits as runs.
    fn flush(&mut self, st: &mut Inline<'_>) {
        if st.buf.is_empty() {
            return;
        }
        let text = std::mem::take(&mut st.buf);
        let run = run_xml(&st.format.xml(), &text, "t");
        st.last_run = Some(st.part.x.len());
        match self.inserted.clone() {
            Some(by) => st.part.x.push_str(&format!("<w:ins w:id=\"{}\" {by}>{run}</w:ins>", self.id())),
            None => st.part.x.push_str(&run),
        }
    }

    /// Text that is written as it is.
    fn push(&mut self, st: &mut Inline<'_>, f: &RunFormat, text: &str) {
        if st.format != *f {
            self.flush(st);
            st.format = f.clone();
        }
        st.buf.push_str(text);
        st.after_space = false;
    }

    /// Text of the XML: a run of white space is one space, and none at the start of the paragraph.
    fn text(&mut self, st: &mut Inline<'_>, f: &RunFormat, text: &str) {
        let mut out = String::with_capacity(text.len());
        let mut after_space = st.after_space;
        for c in text.chars() {
            if matches!(c, ' ' | '\t' | '\n' | '\r') {
                if !std::mem::replace(&mut after_space, true) {
                    out.push(' ');
                }
            } else {
                out.push(c);
                after_space = false;
            }
        }
        if !out.is_empty() {
            self.push(st, f, &out);
        }
        st.after_space = after_space;
    }

    /// The format of the text in a span with the style `name`.
    fn span_format(&mut self, st: &Inline<'_>, f: &RunFormat, name: Option<&'d str>) -> RunFormat {
        let mut out = f.clone();
        let Some(name) = name.filter(|n| !n.is_empty()) else { return out };
        let auto = self.ix.automatic("text", name);
        let named = if auto.is_some() { auto.and_then(|a| a.attr("style:parent-style-name")) } else { Some(name) };
        if let Some((named, id)) = named.and_then(|n| Some((n, self.style_ids.get(&("text", n))?.clone()))) {
            let style = self.resolve("text", Some(named));
            if out.get(R::Style).is_some() {
                // only one style fits: the outer one stays as direct properties already; the inner one goes over them
                out.overlay(&style);
            } else {
                // what the text has directly (the automatic style of the paragraph) loses to the character style
                for k in ALL {
                    if style.get(k).is_some() {
                        out.clear(k);
                    }
                }
                for k in TOGGLES.into_iter().filter(|k| style.get(*k).is_some()) {
                    // on in both styles they cancel out in Word
                    if style.is_on(k) == st.para.is_on(k) {
                        out.set(k, if style.is_on(k) { "1" } else { "0" });
                    }
                }
            }
            out.set(R::Style, esc(&id));
        }
        if let Some(a) = auto {
            out.overlay(&self.direct("text", a));
        }
        out
    }

    fn inline(&mut self, parent: Element<'d>, st: &mut Inline<'_>, f: &RunFormat) {
        if self.inlines >= MAX_INLINE {
            self.text(st, f, &parent.text_content());
            return;
        }
        self.inlines += 1;
        for node in parent.children() {
            let e = match node {
                Node::Text(t) | Node::CData(t) => {
                    self.text(st, f, t);
                    continue;
                }
                Node::Element(e) => e,
                Node::Comment(_) | Node::Pi(_) => continue,
            };
            match e.name() {
                "text:span" => {
                    let f = self.span_format(st, f, e.attr("text:style-name"));
                    self.inline(e, st, &f);
                }
                "text:s" => {
                    let n = parse_int(e.attr("text:c").unwrap_or("1"), 10);
                    let n = if n >= 1.0 { uo_jsnum::math::min(n, MAX_SPACES) } else { 1.0 };
                    let n = uo_jsnum::conv::to_uint32(n) as usize;
                    let n = if n == 1 || self.repeat(n) { n } else { 1 };
                    self.push(st, f, &" ".repeat(n));
                }
                "text:tab" => self.push(st, f, "\t"),
                "text:line-break" => self.push(st, f, "\n"),
                "text:a" => self.link(e, st, f),
                "text:page-number" => match e.attr("text:select-page") {
                    None | Some("current") => self.field("PAGE", e, st, f),
                    _ => self.inline(e, st, f),
                },
                "text:page-count" => self.field("NUMPAGES", e, st, f),
                "text:sequence" => {
                    let name = esc(e.attr("text:name").unwrap_or("Illustration")).replace(' ', "_");
                    self.field(&format!("SEQ {name} \\* ARABIC"), e, st, f);
                }
                "text:bookmark-ref" => match e.attr("text:ref-name") {
                    Some(n) => {
                        let kind = if e.attr("text:reference-format") == Some("page") { "PAGEREF" } else { "REF" };
                        self.field(&format!("{kind} {} \\h", esc(n)), e, st, f);
                    }
                    None => self.inline(e, st, f),
                },
                "text:bookmark"
                | "text:bookmark-start"
                | "text:bookmark-end"
                | "text:reference-mark"
                | "text:reference-mark-start"
                | "text:reference-mark-end" => self.bookmark(e, st),
                "text:note" => self.note(e, st, f),
                "office:annotation" => self.annotation(e, st),
                "office:annotation-end" => {
                    if let Some(id) = e.attr("office:name").and_then(|n| self.range_ids.remove(n)) {
                        self.flush(st);
                        st.part.x.push_str(&comment_end(id));
                    }
                }
                "text:change-start" | "text:change-end" => {
                    self.flush(st);
                    self.change_mark(e);
                }
                "text:change" => self.deletion(e, st, f),
                "text:soft-page-break" | "text:ruby-text" | "office:event-listeners" => {}
                "draw:a" => self.inline(e, st, f),
                name if name.starts_with("draw:") || name.starts_with("dr3d:") => self.drawing(e, st, f),
                // fields with their text, and what is not known
                _ => self.inline(e, st, f),
            }
        }
        self.inlines -= 1;
    }

    fn link(&mut self, e: Element<'d>, st: &mut Inline<'_>, f: &RunFormat) {
        let href = e.attr("xlink:href").map(trim).filter(|h| !h.is_empty() && !st.in_link);
        let Some(href) = href else { return self.inline(e, st, f) };
        let style = e.attr("text:style-name").or(Some("Internet_20_link"));
        let mut f = self.span_format(st, f, style);
        if f.get(R::Style).is_none() && e.attr("text:style-name").is_none() {
            f.set(R::Color, "0563C1");
            f.set(R::U, "<w:u w:val=\"single\"/>");
        }
        self.flush(st);
        let tip = e.attr("office:title").map(|t| format!(" w:tooltip=\"{}\"", esc(t))).unwrap_or_default();
        let open = match href.strip_prefix('#') {
            Some(a) => format!("<w:hyperlink w:anchor=\"{}\"{tip}>", esc(a.split('|').next().unwrap_or(a))),
            None => {
                // a file next to the document is said from inside the package
                let file = href.strip_prefix("../").filter(|_| !href.contains(':')).unwrap_or(href);
                format!("<w:hyperlink r:id=\"{}\"{tip}>", st.part.rel("hyperlink", file, true))
            }
        };
        st.part.x.push_str(&open);
        st.in_link = true;
        self.inline(e, st, &f);
        self.flush(st);
        st.in_link = false;
        st.part.x.push_str("</w:hyperlink>");
    }

    /// A field with the text it has.
    fn field(&mut self, code: &str, e: Element<'d>, st: &mut Inline<'_>, f: &RunFormat) {
        self.flush(st);
        let rpr = f.xml();
        let rpr = if rpr.is_empty() { rpr } else { format!("<w:rPr>{rpr}</w:rPr>") };
        let mark = |kind: &str| format!("<w:r>{rpr}<w:fldChar w:fldCharType=\"{kind}\"/></w:r>");
        let instr = format!("<w:r>{rpr}<w:instrText xml:space=\"preserve\"> {code} </w:instrText></w:r>");
        st.part.x.push_str(&format!("{}{instr}{}", mark("begin"), mark("separate")));
        self.inline(e, st, f);
        self.flush(st);
        st.part.x.push_str(&mark("end"));
    }

    fn bookmark(&mut self, e: Element<'d>, st: &mut Inline<'_>) {
        let Some(name) = e.attr("text:name").filter(|n| !n.is_empty()) else { return };
        self.flush(st);
        let (start, end) = (!e.name().ends_with("-end"), !e.name().ends_with("-start"));
        if start {
            let id = self.id();
            self.bookmarks.insert(name, id);
            st.part.x.push_str(&format!("<w:bookmarkStart w:id=\"{id}\" w:name=\"{}\"/>", esc(name)));
        }
        if end && let Some(id) = self.bookmarks.remove(name) {
            st.part.x.push_str(&format!("<w:bookmarkEnd w:id=\"{id}\"/>"));
        }
    }

    /// A footnote or an endnote.
    fn note(&mut self, e: Element<'d>, st: &mut Inline<'_>, f: &RunFormat) {
        let end = e.attr("text:note-class") == Some("endnote");
        let Some(body) = e.first_child("text:note-body") else { return };
        if self.in_note {
            return self.text(st, f, &body.text_content());
        }
        self.flush(st);
        let kind = if end { "endnote" } else { "footnote" };
        let (mut part, n) = std::mem::take(&mut self.notes[usize::from(end)]);
        let id = n + 1;
        let label = e.first_child("text:note-citation").and_then(|c| c.attr("text:label"));
        let raised = "<w:rPr><w:vertAlign w:val=\"superscript\"/></w:rPr>";
        let mark = label.map_or_else(|| format!("<w:{kind}Ref/>"), |l| format!("<w:t>{}</w:t>", esc(l)));
        let before = std::mem::replace(&mut self.prefix, format!("<w:r>{raised}{mark}</w:r>"));
        self.in_note = true;
        let content = self.apart(&mut part, |c, part| {
            c.blocks(body, part, Place::Inside, None);
            if part.last_ppr.is_none() {
                c.paragraph_of(None, part, Place::Inside, None);
            }
        });
        self.prefix = before;
        self.in_note = false;
        part.x.push_str(&format!("<w:{kind} w:id=\"{id}\">{content}</w:{kind}>"));
        self.notes[usize::from(end)] = (part, id);
        let mut f = f.clone();
        f.set(R::Vert, "superscript");
        let reference = match label {
            Some(l) => format!("<w:{kind}Reference w:customMarkFollows=\"1\" w:id=\"{id}\"/><w:t>{}</w:t>", esc(l)),
            None => format!("<w:{kind}Reference w:id=\"{id}\"/>"),
        };
        st.part.x.push_str(&format!("<w:r><w:rPr>{}</w:rPr>{reference}</w:r>", f.xml()));
        st.after_space = false;
    }

    fn annotation(&mut self, e: Element<'d>, st: &mut Inline<'_>) {
        if self.in_comment {
            return;
        }
        self.flush(st);
        let (mut part, n) = std::mem::take(&mut self.comments);
        let of = |k: &str| e.first_child(k).map(|c| c.text_content());
        let mut by = format!(" w:author=\"{}\"", esc(short(&of("dc:creator").unwrap_or_default())));
        by.push_str(&of("dc:date").map(|d| date(&d)).unwrap_or_default());
        let initials = of("meta:creator-initials").or_else(|| of("loext:sender-initials"));
        initials.into_iter().for_each(|i| by.push_str(&format!(" w:initials=\"{}\"", esc(short(&i)))));
        let before = std::mem::take(&mut self.prefix);
        self.in_comment = true;
        let content = self.apart(&mut part, |c, part| {
            c.blocks(e, part, Place::Inside, None);
            if part.last_ppr.is_none() {
                c.paragraph_of(None, part, Place::Inside, None);
            }
        });
        self.prefix = before;
        self.in_comment = false;
        part.x.push_str(&format!("<w:comment w:id=\"{n}\"{by}>{content}</w:comment>"));
        self.comments = (part, n + 1);
        let start = format!("<w:commentRangeStart w:id=\"{n}\"/>");
        match e.attr("office:name").filter(|n| self.ranges.contains(n)) {
            Some(name) => {
                self.range_ids.insert(name, n);
                st.part.x.push_str(&start);
            }
            None => {
                // a comment on a place: on the text before it, since a comment of Word is on some text
                match st.last_run {
                    // not far back: each one moves what follows
                    Some(at) if st.part.x.len().saturating_sub(at) < 1 << 20 => st.part.x.insert_str(at, &start),
                    _ => st.part.x.push_str(&start),
                }
                st.part.x.push_str(&comment_end(n));
            }
        }
    }

    /// The text a tracked deletion took from here: its paragraphs one after the other.
    fn deletion(&mut self, e: Element<'d>, st: &mut Inline<'_>, f: &RunFormat) {
        // once: it was in one place
        let Some(c) = e.attr("text:change-id").and_then(|id| self.changes.get_mut(id)) else { return };
        let (Some(content), by) = (c.deleted.take(), Rc::clone(&c.by)) else { return };
        self.flush(st);
        for p in content.descendants().filter(|e| matches!(e.name(), "text:p" | "text:h")) {
            let mut text = String::new();
            deleted_text(p, 0, &mut text);
            if !text.is_empty() {
                let run = run_xml(&f.xml(), &text, "delText");
                st.part.x.push_str(&format!("<w:del w:id=\"{}\" {by}>{run}</w:del>", self.id()));
            }
        }
    }

    // ───────────────────────── the package ─────────────────────────

    fn package(mut self, body: Part, meta: Option<Element<'_>>) -> Package {
        const MAIN: &str = "application/vnd.openxmlformats-officedocument.wordprocessingml.";
        let mut parts: Vec<(String, Vec<u8>)> = Vec::new();
        let mut types = String::new();
        let mut doc = body;
        let mut put = |doc: &mut Part, name: String, kind: &'static str, x: String, part: Option<&Part>| {
            doc.rel(kind, &name, false);
            types.push_str(&format!("<Override PartName=\"/word/{name}\" ContentType=\"{MAIN}{}+xml\"/>", kind));
            if let Some(p) = part.filter(|p| !p.rels.is_empty()) {
                parts.push((format!("word/_rels/{name}.rels"), p.rels_xml().into_bytes()));
            }
            parts.push((format!("word/{name}"), x.into_bytes()));
        };
        let styles = self.styles_xml();
        put(&mut doc, "styles.xml".into(), "styles", styles, None);
        put(&mut doc, "settings.xml".into(), "settings", self.settings_xml(), None);
        if let Some(x) = self.numbering_xml() {
            put(&mut doc, "numbering.xml".into(), "numbering", x, None);
        }
        for ((part, n), kind) in self.notes.iter().zip(["footnote", "endnote"]) {
            if *n > 0 {
                let line =
                    |id: i32, of: &str| format!("<w:{kind} w:type=\"{of}\" w:id=\"{id}\"><w:p><w:r><w:{of}/></w:r></w:p></w:{kind}>");
                let own = format!("{}{}", line(-1, "separator"), line(0, "continuationSeparator"));
                let x = format!("{HEAD}<w:{kind}s {NS}>{own}{}</w:{kind}s>", part.x);
                put(&mut doc, format!("{kind}s.xml"), if kind == "endnote" { "endnotes" } else { "footnotes" }, x, Some(part));
            }
        }
        if self.comments.1 > 0 {
            let x = format!("{HEAD}<w:comments {NS}>{}</w:comments>", self.comments.0.x);
            put(&mut doc, "comments.xml".into(), "comments", x, Some(&self.comments.0));
        }
        for (name, kind, part) in &self.pages.parts {
            let root = if *kind == "header" { "hdr" } else { "ftr" };
            // the relationship is already there: the section has its id
            put(&mut doc, name.clone(), kind, format!("{HEAD}<w:{root} {NS}>{}</w:{root}>", part.x), Some(part));
        }
        parts.push(("word/_rels/document.xml.rels".into(), doc.rels_xml().into_bytes()));
        parts.push(("word/document.xml".into(), format!("{HEAD}<w:document {NS}><w:body>{}</w:body></w:document>", doc.x).into_bytes()));

        let mut root = Part::default();
        root.rel("officeDocument", "word/document.xml", false);
        let mut root = root.rels_xml();
        if let Some(core) = meta.and_then(core_xml) {
            let rel = "<Relationship Id=\"rId2\" Type=\"http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties\" Target=\"docProps/core.xml\"/></Relationships>";
            root = root.replace("</Relationships>", rel);
            types.push_str(
                "<Override PartName=\"/docProps/core.xml\" ContentType=\"application/vnd.openxmlformats-package.core-properties+xml\"/>",
            );
            parts.push(("docProps/core.xml".into(), core.into_bytes()));
        }
        parts.push(("_rels/.rels".into(), root.into_bytes()));
        let mut exts: Vec<&str> = self.media_parts.iter().filter_map(|(n, _)| Some(n.rsplit_once('.')?.1)).collect();
        exts.sort_unstable();
        exts.dedup();
        let images: String =
            exts.iter().map(|e| format!("<Default Extension=\"{e}\" ContentType=\"{}\"/>", drawing::image_type(e).unwrap_or(""))).collect();
        let types = format!(
            "{HEAD}<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\">\
<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/>\
<Default Extension=\"xml\" ContentType=\"application/xml\"/>{images}\
<Override PartName=\"/word/document.xml\" ContentType=\"{MAIN}document.main+xml\"/>{types}</Types>"
        );
        parts.insert(0, ("[Content_Types].xml".into(), types.into_bytes()));
        parts.append(&mut self.media_parts);
        Package::from_parts(parts, &self.limits.package, &OpenOptions::default())
    }
}

/// Every property of a run but its style.
const ALL: [R; 27] = [
    R::Ascii,
    R::EastAsia,
    R::Cs,
    R::B,
    R::BCs,
    R::I,
    R::ICs,
    R::Caps,
    R::SmallCaps,
    R::Strike,
    R::DStrike,
    R::Outline,
    R::Shadow,
    R::Emboss,
    R::Imprint,
    R::Vanish,
    R::Color,
    R::Spacing,
    R::Scale,
    R::Position,
    R::Sz,
    R::SzCs,
    R::U,
    R::Border,
    R::Shd,
    R::Vert,
    R::Lang,
];

/// The size of the text in half points.
fn size_of(f: &RunFormat) -> f64 {
    f.get(R::Sz).map(uo_jsnum::parse::to_number).filter(|s| s.is_finite()).unwrap_or(24.0)
}

/// ` w:date="…"` of `2026-01-15T10:00:00.123`, without what follows the seconds; nothing for what is not a date and a time.
fn date(v: &str) -> String {
    let shape = b"0000-00-00T00:00:00";
    let fits = |s: &&str| s.bytes().zip(shape).all(|(c, of)| if *of == b'0' { c.is_ascii_digit() } else { c == *of });
    trim(v).get(..shape.len()).filter(fits).map(|s| format!(" w:date=\"{s}Z\"")).unwrap_or_default()
}

/// The text of a deleted paragraph, with its spaces, tabs and line breaks.
fn deleted_text(e: Element<'_>, level: u32, out: &mut String) {
    for node in e.children() {
        match node {
            Node::Text(t) | Node::CData(t) => out.extend(t.chars().map(|c| if matches!(c, '\n' | '\t' | '\r') { ' ' } else { c })),
            Node::Element(c) => match c.name() {
                "text:s" => {
                    let n = parse_int(c.attr("text:c").unwrap_or("1"), 10);
                    let n = if n >= 1.0 { uo_jsnum::math::min(n, 64.0) } else { 1.0 };
                    out.push_str(&" ".repeat(uo_jsnum::conv::to_uint32(n) as usize));
                }
                "text:tab" => out.push('\t'),
                "text:line-break" => out.push('\n'),
                // a paragraph in it (of a comment, a note, a frame) is not its text
                "text:p" | "text:h" => {}
                _ if level < MAX_INLINE => deleted_text(c, level + 1, out),
                _ => {}
            },
            Node::Comment(_) | Node::Pi(_) => {}
        }
    }
}

fn comment_end(id: u32) -> String {
    format!("<w:commentRangeEnd w:id=\"{id}\"/><w:r><w:commentReference w:id=\"{id}\"/></w:r>")
}

/// A run with its tabs and line breaks. `t` is `t` or `delText`.
fn run_xml(rpr: &str, text: &str, t: &str) -> String {
    let mut x = String::from("<w:r>");
    if !rpr.is_empty() {
        x.push_str(&format!("<w:rPr>{rpr}</w:rPr>"));
    }
    let mut rest = text;
    while !rest.is_empty() {
        let at = rest.find(['\t', '\n']).unwrap_or(rest.len());
        let (plain, more) = rest.split_at(at);
        if !plain.is_empty() {
            x.push_str(&format!("<w:{t} xml:space=\"preserve\">{}</w:{t}>", esc(plain)));
        }
        let mut c = more.chars();
        match c.next() {
            Some('\t') => x.push_str("<w:tab/>"),
            Some(_) => x.push_str("<w:br/>"),
            None => {}
        }
        rest = c.as_str();
    }
    x + "</w:r>"
}

/// The title, the author and the like of `meta.xml`.
fn core_xml(root: Element<'_>) -> Option<String> {
    let m = root.first_child("office:meta")?;
    let mut x = String::new();
    for (from, to) in [
        ("dc:title", "dc:title"),
        ("dc:subject", "dc:subject"),
        ("meta:initial-creator", "dc:creator"),
        ("meta:keyword", "cp:keywords"),
        ("dc:description", "dc:description"),
        ("dc:creator", "cp:lastModifiedBy"),
    ] {
        if let Some(v) = m.first_child(from).map(|e| e.text_content()).filter(|v| !v.is_empty()) {
            x.push_str(&format!("<{to}>{}</{to}>", esc(&v)));
        }
    }
    (!x.is_empty()).then(|| {
        format!(
            "{HEAD}<cp:coreProperties xmlns:cp=\"http://schemas.openxmlformats.org/package/2006/metadata/core-properties\" \
xmlns:dc=\"http://purl.org/dc/elements/1.1/\">{x}</cp:coreProperties>"
        )
    })
}

#[cfg(test)]
mod tests;
