//! The OpenDocument Text writer: the document with its styles, lists, notes, headers, tables and frames.
//!
//! - `mimetype` (stored, the first entry: an ODF requirement);
//! - `content.xml`: the text and its automatic styles;
//! - `styles.xml`: the styles of the document under their names, the list styles, and a master page with its page layout per
//!   section, with the headers and footers;
//! - `META-INF/manifest.xml` and `Pictures/`.
//!
//! The text is in the final view of the revisions (without the deleted text). What an `.odt` has no place for is left out: art
//! borders, text effects, math as an object (its text stays) and the geometry of shapes other than a rectangle and an ellipse.
//! The writer of 0.9, which wrote the direct formatting only, is `super::write_odt_ts` (the replays of the TS captures).

mod comments;
mod objects;
mod pages;
mod props;
mod styles;
mod table;

use std::collections::HashMap;

use indexmap::IndexSet;
use uo_jsnum::format::to_js_string;
use uo_opc::zip::{self, WriteOptions};

use self::props::{num, para_xml, text_attrs};
use self::styles::{Names, STANDARD, style_of};
use super::reader::ODT_MIMETYPE;
use crate::error::DocxError;
use crate::final_view::final_paragraphs;
use crate::js::{JsNumber, NumKey};
use crate::model::formatting::DocFormatting;
use crate::model::props::{PPr, RPr};
use crate::model::story::Story;
use crate::model::table::Table;
use crate::model::{Comment, Document, Paragraph, Run};
use crate::word::direct::{direct_ppr, direct_rpr, effective_ppr};
use crate::word::resolve::StyleResolver;

/// What happens with the images.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum OdtImages {
    /// include them in `Pictures/` (default)
    #[default]
    Embed,
    /// drop them
    Omit,
}

/// How an `.odt` is written.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct OdtOptions {
    pub images: OdtImages,
}

/// How deep tables, notes and text boxes may nest (the reader stops at 64); past it the save fails.
const MAX_DEPTH: u32 = 256;

const NS: &str = "xmlns:office=\"urn:oasis:names:tc:opendocument:xmlns:office:1.0\" xmlns:style=\"urn:oasis:names:tc:opendocument:xmlns:style:1.0\" xmlns:text=\"urn:oasis:names:tc:opendocument:xmlns:text:1.0\" xmlns:table=\"urn:oasis:names:tc:opendocument:xmlns:table:1.0\" xmlns:draw=\"urn:oasis:names:tc:opendocument:xmlns:drawing:1.0\" xmlns:fo=\"urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" xmlns:dc=\"http://purl.org/dc/elements/1.1/\" xmlns:meta=\"urn:oasis:names:tc:opendocument:xmlns:meta:1.0\" xmlns:svg=\"urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0\" xmlns:loext=\"urn:org:documentfoundation:names:experimental:office:xmlns:loext:1.0\"";
const HEAD: &str = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>";

/// Text for an element or an attribute, without the characters XML has no place for.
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

/// The automatic styles of a part: equal ones are one.
#[derive(Default)]
struct Automatic {
    names: HashMap<String, String>,
    counts: HashMap<&'static str, u32>,
    xml: String,
}

impl Automatic {
    /// The name of the style `<style:style style:name="…"{rest}`; the names of a family start with `prefix`.
    fn name(&mut self, prefix: &'static str, rest: String) -> String {
        if let Some(n) = self.names.get(&rest) {
            return n.clone();
        }
        let n = self.counts.entry(prefix).or_default();
        *n += 1;
        let name = format!("{prefix}{n}");
        self.xml.push_str(&format!("<style:style style:name=\"{name}\"{rest}"));
        self.names.insert(rest, name.clone());
        name
    }
}

/// An image of `Pictures/`.
struct Picture<'a> {
    path: String,
    data: &'a [u8],
    ext: String,
}

/// The list the text is in: the number and, for each open level, whether an item is open.
#[derive(Default)]
struct Lists {
    num: Option<f64>,
    depth: usize,
}

struct Writer<'a> {
    doc: &'a Document,
    fmt: &'a DocFormatting,
    resolver: StyleResolver,
    names: Names,
    fonts: IndexSet<String>,
    /// of `content.xml`, and of `styles.xml` while a header is written
    auto: Automatic,
    pictures: Vec<Picture<'a>>,
    omit_images: bool,
    comments: HashMap<NumKey, &'a Comment>,
    /// comments, once each: the number of each one said
    said: HashMap<NumKey, usize>,
    /// how many runs with each comment are still to come
    commented: HashMap<NumKey, usize>,
    /// the numbers used, and the last list of each definition (`xml:id`)
    nums: IndexSet<NumKey>,
    lists: HashMap<String, String>,
    list_ids: u32,
    frames: u32,
    notes: [u32; 2],
    depth: u32,
    /// the next paragraph starts a section: the master page and the number of its first page
    master: Option<String>,
    /// the character format a table style gives to the cell
    cell_format: Option<RPr>,
}

/// Text on its way out: white space at the start, at the end and after another needs an element.
struct Line {
    x: String,
    after_space: bool,
    /// the address of the open link
    link: Option<String>,
    /// where the last plain space is
    last_space: Option<usize>,
}

impl Line {
    fn new() -> Line {
        Line { x: String::new(), after_space: true, link: None, last_space: None }
    }

    fn text(&mut self, s: &str) {
        let mut spaces = 0usize;
        let end = |x: &mut Line, spaces: &mut usize| {
            if *spaces == 0 {
                return;
            }
            let mut left = *spaces;
            if !x.after_space {
                x.last_space = Some(x.x.len());
                x.x.push(' ');
                left -= 1;
            }
            match left {
                0 => {}
                1 => x.x.push_str("<text:s/>"),
                n => x.x.push_str(&format!("<text:s text:c=\"{n}\"/>")),
            }
            // after an element of its own a space is one again
            x.after_space = left == 0;
            *spaces = 0;
        };
        for c in s.chars() {
            if c == ' ' {
                spaces += 1;
                continue;
            }
            end(self, &mut spaces);
            self.after_space = false;
            match c {
                '\t' => self.x.push_str("<text:tab/>"),
                '\n' => self.x.push_str("<text:line-break/>"),
                c => self.x.push_str(&esc(c.encode_utf8(&mut [0; 4]))),
            }
        }
        end(self, &mut spaces);
    }

    /// The paragraph ends: a plain space there would not be read.
    fn finish(mut self) -> String {
        self.end_link();
        if let Some(at) = self.last_space.filter(|_| self.after_space) {
            self.x.replace_range(at..at + 1, "<text:s/>");
        }
        self.x
    }

    fn end_link(&mut self) {
        if self.link.take().is_some() {
            self.x.push_str("</text:a>");
        }
    }
}

/// `writeOdt(doc, options)`: the bytes of an `.odt` for the document, in the final view of the revisions.
///
/// # Errors
/// The zip writer's (a name or a size past the format), or a model nested past the writer's depth (256).
pub fn write_odt(doc: &Document, options: &OdtOptions) -> Result<Vec<u8>, DocxError> {
    let fmt = &*doc.formatting;
    let mut w = Writer {
        doc,
        fmt,
        resolver: StyleResolver::new(),
        names: Names::new(fmt),
        fonts: IndexSet::new(),
        auto: Automatic::default(),
        pictures: Vec::new(),
        omit_images: options.images == OdtImages::Omit,
        comments: doc.comments.iter().map(|c| (NumKey::new(c.id.to_number()), c)).collect(),
        said: HashMap::new(),
        commented: comments::runs(doc),
        nums: IndexSet::new(),
        lists: HashMap::new(),
        list_ids: 0,
        frames: 0,
        notes: [0; 2],
        depth: 0,
        master: None,
        cell_format: None,
    };
    let body = w.body_xml()?;
    let content_auto = std::mem::take(&mut w.auto).xml;
    let (layouts, masters) = w.pages_xml()?;
    let named = w.named_styles_xml();
    let lists = w.list_styles_xml();
    let fonts: String = w
        .fonts
        .iter()
        .map(|f| {
            let name = esc(f);
            format!("<style:font-face style:name=\"{name}\" svg:font-family=\"&apos;{name}&apos;\"/>")
        })
        .collect();
    let fonts = format!("<office:font-face-decls>{fonts}</office:font-face-decls>");
    let content = format!(
        "{HEAD}<office:document-content {NS} office:version=\"1.3\">{fonts}<office:automatic-styles>{content_auto}</office:automatic-styles><office:body><office:text>{body}</office:text></office:body></office:document-content>"
    );
    let auto = &w.auto.xml;
    let styles = format!(
        "{HEAD}<office:document-styles {NS} office:version=\"1.3\">{fonts}<office:styles>{named}{lists}</office:styles><office:automatic-styles>{auto}{layouts}</office:automatic-styles><office:master-styles>{masters}</office:master-styles></office:document-styles>"
    );
    let manifest = manifest_xml(&w.pictures);
    let mut files: Vec<(&str, &[u8])> = vec![
        ("mimetype", ODT_MIMETYPE.as_bytes()),
        ("content.xml", content.as_bytes()),
        ("styles.xml", styles.as_bytes()),
        ("META-INF/manifest.xml", manifest.as_bytes()),
    ];
    files.extend(w.pictures.iter().map(|p| (p.path.as_str(), p.data)));
    Ok(zip::write(files, WriteOptions { stored: vec!["mimetype".to_owned()], ..WriteOptions::default() })?)
}

fn manifest_xml(pictures: &[Picture<'_>]) -> String {
    let entry = |path: &str, kind: &str| format!("<manifest:file-entry manifest:full-path=\"{path}\" manifest:media-type=\"{kind}\"/>");
    let pictures: String = pictures
        .iter()
        .map(|p| {
            let kind = match p.ext.as_str() {
                "jpg" => "jpeg",
                "tif" => "tiff",
                "emf" | "wmf" => return entry(&p.path, &format!("image/x-{}", p.ext)),
                k => k,
            };
            entry(&p.path, &format!("image/{kind}"))
        })
        .collect();
    format!(
        "{HEAD}<manifest:manifest xmlns:manifest=\"urn:oasis:names:tc:opendocument:xmlns:manifest:1.0\" manifest:version=\"1.3\"><manifest:file-entry manifest:full-path=\"/\" manifest:version=\"1.3\" manifest:media-type=\"{ODT_MIMETYPE}\"/>{}{}{pictures}</manifest:manifest>",
        entry("content.xml", "text/xml"),
        entry("styles.xml", "text/xml")
    )
}

/// A block of a story in the final view.
enum Block<'s> {
    P(std::borrow::Cow<'s, Paragraph>),
    T(&'s Table),
}

/// The blocks of a story without what was deleted, each with its position in the story.
fn final_blocks(story: &Story) -> Vec<(usize, Block<'_>)> {
    fn end<'s>(run: &mut Vec<(usize, &'s Paragraph)>, out: &mut Vec<(usize, Block<'s>)>) {
        let fin = final_paragraphs(run.iter().map(|r| r.1));
        let mut at: Vec<usize> = vec![usize::MAX; fin.paras.len()];
        for (i, to) in fin.index.iter().enumerate() {
            if let (Some(slot), Some((k, _))) = (at.get_mut(*to), run.get(i)) {
                *slot = (*slot).min(*k);
            }
        }
        out.extend(at.into_iter().zip(fin.paras).map(|(k, p)| (k, Block::P(p))));
        run.clear();
    }
    let mut out = Vec::new();
    let mut run = Vec::new();
    for (i, b) in story.blocks().enumerate() {
        match b {
            crate::model::Block::Paragraph(p) => run.push((i, p)),
            crate::model::Block::Table(t) => {
                end(&mut run, &mut out);
                out.push((i, Block::T(t)));
            }
        }
    }
    end(&mut run, &mut out);
    out
}

impl<'a> Writer<'a> {
    fn deeper<T>(&mut self, f: impl FnOnce(&mut Self) -> Result<T, DocxError>) -> Result<T, DocxError> {
        if self.depth >= MAX_DEPTH {
            return Err(DocxError::Write("tables, notes or text boxes nested too deep"));
        }
        self.depth += 1;
        let r = f(self);
        self.depth -= 1;
        r
    }

    /// The blocks of a story other than the body.
    fn story_xml(&mut self, story: &Story) -> Result<String, DocxError> {
        self.deeper(|w| {
            let mut x = String::new();
            let mut lists = Lists::default();
            for (_, b) in final_blocks(story) {
                w.block(&b, &mut lists, &mut x)?;
            }
            w.end_lists(&mut lists, 0, &mut x);
            Ok(x)
        })
    }

    fn block(&mut self, b: &Block<'_>, lists: &mut Lists, x: &mut String) -> Result<(), DocxError> {
        match b {
            Block::P(p) => self.paragraph(p, lists, x),
            Block::T(t) => {
                self.end_lists(lists, 0, x);
                self.table(t, x)
            }
        }
    }

    // ───────────────────────── lists ─────────────────────────

    /// Closes the levels of the open list down to `depth`.
    fn end_lists(&mut self, lists: &mut Lists, depth: usize, x: &mut String) {
        while lists.depth > depth {
            x.push_str("</text:list-item></text:list>");
            lists.depth -= 1;
        }
        if depth == 0 {
            lists.num = None;
        }
    }

    /// Opens the item of a paragraph with the number `num` on `level`.
    fn item(&mut self, lists: &mut Lists, num: f64, level: usize, x: &mut String) {
        if lists.num != Some(num) {
            self.end_lists(lists, 0, x);
        }
        if lists.depth > level {
            self.end_lists(lists, level + 1, x);
            x.push_str("</text:list-item><text:list-item>");
            return;
        }
        if lists.num.is_none() {
            let first = self.nums.insert(NumKey::new(num));
            let of = self.fmt.numbering.nums.get(&to_js_string(num));
            // two numbers of a definition count on, but for one that starts at a number of its own
            let restarts = first && of.is_some_and(|n| n.overrides.iter().any(|(_, o)| o.start_override.is_some()));
            let key = of.map_or_else(|| format!("n{num}"), |n| to_js_string(n.abstract_num_id.to_number()));
            self.list_ids += 1;
            let id = format!("list{}", self.list_ids);
            let before = self.lists.insert(key, id.clone()).filter(|_| !restarts);
            let before = before.map(|b| format!(" text:continue-list=\"{b}\"")).unwrap_or_default();
            x.push_str(&format!("<text:list xml:id=\"{id}\" text:style-name=\"WWNum{}\"{before}><text:list-item>", to_js_string(num)));
            lists.num = Some(num);
            lists.depth = 1;
        }
        while lists.depth <= level {
            x.push_str("<text:list><text:list-item>");
            lists.depth += 1;
        }
    }

    // ───────────────────────── paragraphs ─────────────────────────

    fn paragraph(&mut self, p: &Paragraph, lists: &mut Lists, x: &mut String) -> Result<(), DocxError> {
        let fmt = self.fmt;
        // of this paragraph, not of the first one in a note or a box of it
        let mut master = self.master.take();
        let mut direct = direct_ppr(p.ppr.as_deref(), &p.props);
        let all = effective_ppr(fmt, &mut self.resolver, p.ppr.as_deref(), &p.props);
        let style = StyleResolver::para_style_id(fmt, direct.p_style.as_deref()).map(str::to_owned);
        let parent = style.as_deref().and_then(|s| self.names.para.get(s)).map_or_else(|| STANDARD.to_owned(), |n| n.0.clone());

        let number = all.num_pr.as_deref().and_then(|n| Some((num(n.num_id).filter(|n| *n != 0.0)?, num(n.ilvl))));
        match number {
            Some((n, level)) => {
                // the level of a style is the one that names it
                let level = level.unwrap_or_else(|| self.level_of_style(n, style.as_deref()));
                let level = uo_jsnum::conv::to_uint32(uo_jsnum::math::max(0.0, uo_jsnum::math::min(level, 8.0))) as usize;
                self.item(lists, n, level, x);
                // the indents of the list win over the ones of the style: said, since not every reader has it so
                let own = style_of(fmt, style.as_deref()).and_then(|s| s.p_pr.as_deref()).is_some_and(|p| p.ind.is_some());
                if own && direct.ind.is_none() {
                    direct.ind.clone_from(&all.ind);
                }
            }
            None => self.end_lists(lists, 0, x),
        }

        let level = crate::word::outline::outline_level_of(fmt, p, &all);
        let (open, close) = if level > 0.0 {
            (format!("text:h text:outline-level=\"{}\"", to_js_string(level)), "text:h")
        } else {
            ("text:p".to_owned(), "text:p")
        };
        // the mark of an empty paragraph has the size of its line
        let mark = if p.runs.iter().all(|r| r.text.is_empty()) { direct.r_pr.take() } else { None };
        let size = num(self.resolver.para_style(fmt, style.as_deref()).r_pr.sz).unwrap_or(20.0);
        let mark = mark.map(|m| text_attrs(&m, size, &fmt.theme, &mut self.fonts)).unwrap_or_default();

        let switches = self.style_switches(style.as_deref());
        let mut line = Line::new();
        let mut breaks: Option<&str> = None;
        for r in &p.runs {
            // a page break inside the text: the rest is a paragraph on the next page
            let text = r.text.to_string_lossy();
            if r.ext().is_none() && text.contains(['\u{c}', '\u{b}']) {
                let mut rest = &*text;
                while let Some(at) = rest.find(['\u{c}', '\u{b}']) {
                    let (before, after) = rest.split_at(at);
                    self.run_text(r, before, size, switches, &mut line);
                    let done = std::mem::replace(&mut line, Line::new());
                    let name = self.para_style(&direct, &all, &parent, &mark, breaks, master.take());
                    x.push_str(&format!("<{open} text:style-name=\"{name}\">{}</{close}>", done.finish()));
                    breaks = Some(if after.starts_with('\u{c}') { "page" } else { "column" });
                    rest = after.get(1..).unwrap_or("");
                }
                self.run_text(r, rest, size, switches, &mut line);
            } else {
                self.run(r, size, switches, &mut line)?;
            }
            self.end_comments(r, &mut line);
        }
        let name = self.para_style(&direct, &all, &parent, &mark, breaks, master);
        x.push_str(&format!("<{open} text:style-name=\"{name}\">{}</{close}>", line.finish()));
        Ok(())
    }

    /// The level of a list whose definition names the style.
    fn level_of_style(&self, n: f64, style: Option<&str>) -> f64 {
        let level = |l: u32| crate::word::numbering::NumberingState::level_in(self.fmt, JsNumber::Num(n), JsNumber::Num(f64::from(l)));
        let of = (0..9).find(|l| style.is_some() && level(*l).is_some_and(|v| v.p_style.as_deref() == style));
        f64::from(of.unwrap_or(0))
    }

    /// The style of a paragraph: the named one, or an automatic one over it. After a break inside the paragraph (`page`,
    /// `column`) the first line is one of the middle.
    fn para_style(&mut self, direct: &PPr, all: &PPr, parent: &str, mark: &str, after: Option<&str>, master: Option<String>) -> String {
        let (mut attrs, stops) = para_xml(direct, all, &self.fmt.theme);
        if let Some(kind) = after {
            attrs = attrs.replace(" fo:break-before=\"page\"", "");
            attrs.push_str(&format!(" fo:break-before=\"{kind}\""));
        }
        if attrs.is_empty() && stops.is_empty() && mark.is_empty() && master.is_none() {
            return parent.to_owned();
        }
        let mark = if mark.is_empty() { String::new() } else { format!("<style:text-properties{mark}/>") };
        let (master, number) = match &master {
            // the page number is after the name
            Some(m) => m.split_once('|').unwrap_or((m, "")),
            None => ("", ""),
        };
        let master = if master.is_empty() { String::new() } else { format!(" style:master-page-name=\"{master}\"") };
        let number = if number.is_empty() { String::new() } else { format!(" style:page-number=\"{number}\"") };
        self.auto.name(
            "P",
            format!(
                " style:family=\"paragraph\" style:parent-style-name=\"{parent}\"{master}><style:paragraph-properties{attrs}{number}>{stops}</style:paragraph-properties>{mark}</style:style>"
            ),
        )
    }

    // ───────────────────────── runs ─────────────────────────

    /// The style of a run, when it has a format.
    fn run_style(&mut self, r: &Run, size: f64, (bold, italic): (bool, bool)) -> Option<String> {
        let fmt = self.fmt;
        let mut d = direct_rpr(r);
        if let Some(font) = r.ext().and_then(|e| e.sym_font.clone()) {
            d.r_fonts = Some(Box::new(crate::model::props::RFonts { ascii: Some(font), ..Default::default() }));
        }
        if let Some(t) = &self.cell_format {
            // the format of the table style, under what the text says
            d = crate::word::resolve::merge_rpr(Some(t), Some(&d));
        }
        let parent = d.r_style.take().and_then(|s| {
            let look = self.resolver.char_style(fmt, Some(&s));
            // on in both styles, they cancel out in Word; an .odt has it on
            if bold && look.b == Some(true) && d.b.is_none() {
                d.b = Some(false);
            }
            if italic && look.i == Some(true) && d.i.is_none() {
                d.i = Some(false);
            }
            self.names.char.get(&*s).map(|n| n.0.clone())
        });
        let size = num(d.sz).unwrap_or(size);
        let attrs = text_attrs(&d, size, &fmt.theme, &mut self.fonts);
        if attrs.is_empty() {
            return parent;
        }
        let parent = parent.map(|p| format!(" style:parent-style-name=\"{p}\"")).unwrap_or_default();
        Some(self.auto.name("T", format!(" style:family=\"text\"{parent}><style:text-properties{attrs}/></style:style>")))
    }

    /// The text of a run in its span.
    fn run_text(&mut self, r: &Run, text: &str, size: f64, switches: (bool, bool), line: &mut Line) {
        // the marks of the objects
        let text = text.replace('\u{fffc}', "");
        self.comments_of(r, line);
        let link = r.props.link.as_deref().filter(|l| !l.is_empty());
        if link != line.link.as_deref() {
            line.end_link();
            if let Some(l) = link {
                line.x.push_str(&format!("<text:a xlink:type=\"simple\" xlink:href=\"{}\">", esc(l)));
                line.link = Some(l.to_owned());
            }
        }
        if text.is_empty() {
            return;
        }
        match self.run_style(r, size, switches) {
            Some(s) => {
                line.x.push_str(&format!("<text:span text:style-name=\"{s}\">"));
                line.text(&text);
                line.x.push_str("</text:span>");
            }
            None => line.text(&text),
        }
    }

    fn comments_of(&mut self, r: &Run, line: &mut Line) {
        for id in r.props.comment_ids.iter().flatten() {
            let key = NumKey::new(id.to_number());
            let Some(c) = self.comments.get(&key).copied().filter(|_| !self.said.contains_key(&key)) else { continue };
            let n = self.said.len() + 1;
            self.said.insert(key, n);
            line.x.push_str(&format!("<office:annotation office:name=\"comment{n}\">"));
            if let Some(a) = c.author.as_deref().filter(|a| !a.is_empty()) {
                line.x.push_str(&format!("<dc:creator>{}</dc:creator>", esc(a)));
            }
            for p in c.text.to_string_lossy().split('\n') {
                let mut l = Line::new();
                l.text(p);
                line.x.push_str(&format!("<text:p>{}</text:p>", l.finish()));
            }
            line.x.push_str("</office:annotation>");
        }
    }

    /// Ends the comments whose last run this is.
    fn end_comments(&mut self, r: &Run, line: &mut Line) {
        for id in r.props.comment_ids.iter().flatten() {
            let key = NumKey::new(id.to_number());
            let Some(left) = self.commented.get_mut(&key).filter(|n| **n > 0) else { continue };
            *left -= 1;
            if let Some(n) = self.said.get(&key).filter(|_| *left == 0) {
                line.x.push_str(&format!("<office:annotation-end office:name=\"comment{n}\"/>"));
            }
        }
    }

    fn run(&mut self, r: &Run, size: f64, switches: (bool, bool), line: &mut Line) -> Result<(), DocxError> {
        let text = r.seen_text().to_string_lossy();
        let Some(ext) = r.ext() else {
            self.run_text(r, &text, size, switches, line);
            return Ok(());
        };
        if let Some(b) = &ext.bookmark {
            let kind = if b.end == Some(true) { "end" } else { "start" };
            line.x.push_str(&format!("<text:bookmark-{kind} text:name=\"{}\"/>", esc(&b.name)));
        }
        if let Some(n) = &ext.note_ref {
            self.comments_of(r, line);
            return self.note(&*n.kind == "endnote", n.id, line);
        }
        if self.object(r, line)? {
            line.after_space = false;
            return Ok(());
        }
        let field = ext.field.as_deref().map(uo_jsnum::text::trim).unwrap_or("");
        let name = field.split(uo_jsnum::text::is_js_space).next().unwrap_or("").to_ascii_uppercase();
        let element = match name.as_str() {
            "FOOTNOTEREF_MARK" | "ENDNOTEREF_MARK" => return Ok(()),
            "PAGE" => Some(("text:page-number text:select-page=\"current\"", "text:page-number")),
            "NUMPAGES" => Some(("text:page-count", "text:page-count")),
            _ => None,
        };
        if let Some((open, close)) = element {
            let style = self.run_style(r, size, switches);
            let span = style.map(|s| format!("<text:span text:style-name=\"{s}\">"));
            let mut inner = Line { after_space: false, ..Line::new() };
            inner.text(if text.is_empty() { "1" } else { &text });
            line.x.push_str(&format!("{}<{open}>{}</{close}>", span.as_deref().unwrap_or(""), inner.x));
            line.x.push_str(if span.is_some() { "</text:span>" } else { "" });
            line.after_space = false;
            return Ok(());
        }
        if ext.ptab.is_some() && text.is_empty() {
            self.run_text(r, "\t", size, switches, line);
        } else {
            self.run_text(r, &text, size, switches, line);
        }
        Ok(())
    }

    fn note(&mut self, end: bool, id: JsNumber, line: &mut Line) -> Result<(), DocxError> {
        let doc = self.doc;
        let map = if end { &doc.notes.endnotes } else { &doc.notes.footnotes };
        let Some(story) = map.get(&NumKey::new(id.to_number())) else { return Ok(()) };
        let slot = &mut self.notes[usize::from(end)];
        *slot += 1;
        let n = *slot;
        let (class, short) = if end { ("endnote", "edn") } else { ("footnote", "ftn") };
        let cell = self.cell_format.take();
        let body = self.story_xml(story)?;
        self.cell_format = cell;
        line.x.push_str(&format!(
            "<text:note text:id=\"{short}{n}\" text:note-class=\"{class}\"><text:note-citation>{n}</text:note-citation><text:note-body>{body}</text:note-body></text:note>"
        ));
        line.after_space = false;
        Ok(())
    }
}

#[cfg(test)]
mod tests;
