//! The text of a document, taken from its XML, against the text of what we made of it.
//!
//! Only letters and digits count: spaces, punctuation and the marks of Markdown move or change with the format.

use std::collections::{BTreeMap, HashSet};

use uo_opc::Package;
use uo_opc::xml::Element;

use super::{book, deck, wordx};

/// The letters and digits of `s`.
pub fn squash(s: &str) -> String {
    s.chars().filter(|c| c.is_alphanumeric()).collect()
}

/// The letters and digits a reader of the HTML sees.
pub fn of_html(html: &str) -> String {
    let mut out = String::new();
    let mut rest = html;
    while let Some(i) = rest.find('<') {
        entities(&rest[..i], &mut out);
        rest = &rest[i..];
        for skip in ["style", "script", "title"] {
            // the element itself: `<style:style …>` of an OpenDocument file is not one
            let after = rest.get(1..).and_then(|r| r.strip_prefix(skip));
            if after.is_some_and(|a| a.starts_with(['>', ' ', '/'])) {
                rest = rest.find(&format!("</{skip}")).map_or("", |j| &rest[j..]);
            }
        }
        rest = rest.find('>').map_or("", |j| &rest[j + 1..]);
    }
    entities(rest, &mut out);
    squash(&out)
}

/// The letters and digits of Markdown, without the addresses of its links and its bits of HTML.
pub fn of_markdown(md: &str) -> String {
    let mut out = String::new();
    let mut rest = md;
    while let Some(i) = rest.find("](") {
        out.push_str(&rest[..i]);
        rest = rest[i..].find(')').map_or("", |j| &rest[i + j + 1..]);
    }
    out.push_str(rest);
    // a `<` of the text is escaped
    of_html(&out.replace("\\<", "&lt;"))
}

fn entities(s: &str, out: &mut String) {
    let mut rest = s;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        rest = &rest[i..];
        let end = rest.find(';').unwrap_or(0);
        let name = rest.get(1..end).unwrap_or("");
        let code = name
            .strip_prefix("#x")
            .map_or_else(|| name.strip_prefix('#').and_then(|n| n.parse().ok()), |h| u32::from_str_radix(h, 16).ok());
        let known = match name {
            "amp" | "lt" | "gt" | "quot" | "apos" | "nbsp" => Some(' '),
            _ => code.and_then(char::from_u32),
        };
        out.push(known.unwrap_or('&'));
        rest = &rest[if known.is_some() { end + 1 } else { 1 }..];
    }
    out.push_str(rest);
}

/// The letters and digits of a document of Word: deleted, hidden and boxed text too.
pub fn all_of_word(pkg: &Package) -> Result<String, String> {
    let mut out = String::new();
    for name in ["word/document.xml", "word/footnotes.xml", "word/endnotes.xml"] {
        if let Some(d) = wordx::part(pkg, name)? {
            d.root().descendants().filter(|e| matches!(e.name(), "w:t" | "w:delText")).for_each(|e| out.push_str(&e.text_content()));
        }
    }
    Ok(squash(&out))
}

/// The pieces of text `text` lacks.
pub fn missing<'a>(pieces: &'a [String], text: &str) -> Vec<&'a str> {
    pieces.iter().filter(|p| !text.contains(p.as_str())).map(String::as_str).collect()
}

/// Where a piece of text is: what an export can do nothing with is lost everywhere it stands.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Place {
    Body,
    /// a table inside another one
    Nested,
    /// a footnote or an endnote
    Note,
    /// a text box
    Box,
}

/// The text of a document of Word in pieces: the text of each paragraph, cut where something that is not text stands
/// (a note mark, a field, a picture). Neither deleted nor hidden text.
pub fn word(pkg: &Package) -> Result<BTreeMap<Place, Vec<String>>, String> {
    let mut out = Pieces::default();
    for name in ["word/document.xml", "word/footnotes.xml", "word/endnotes.xml"] {
        if let Some(d) = wordx::part(pkg, name)? {
            out.note = name != "word/document.xml";
            out.walk(d.root());
            out.cut();
            out.field = 0;
        }
    }
    Ok(out.done)
}

#[derive(Default)]
struct Pieces {
    open: String,
    done: BTreeMap<Place, Vec<String>>,
    /// in the part of the notes
    note: bool,
    /// text boxes around
    boxed: usize,
    /// tables around
    tables: usize,
    /// inside the instruction or the result of a field
    field: usize,
}

impl Pieces {
    fn cut(&mut self) {
        let s = squash(&std::mem::take(&mut self.open));
        if !s.is_empty() {
            let place = match self {
                Pieces { boxed: 1.., .. } => Place::Box,
                Pieces { note: true, .. } => Place::Note,
                Pieces { tables: 2.., .. } => Place::Nested,
                _ => Place::Body,
            };
            self.done.entry(place).or_default().push(s);
        }
    }

    fn walk(&mut self, e: Element<'_>) {
        for c in e.child_elements() {
            match c.name() {
                "w:t" if self.field == 0 => self.open.push_str(&c.text_content()),
                "w:t" | "w:tab" | "w:rPr" | "w:pPr" | "w:softHyphen" | "w:noBreakHyphen" => {}
                "w:br" | "w:cr" | "w:proofErr" | "w:bookmarkStart" | "w:bookmarkEnd" | "w:lastRenderedPageBreak" => {}
                "w:moveFrom" | "w:del" | "mc:Fallback" => {}
                // a separator of the notes is not text
                "w:footnote" | "w:endnote" if !matches!(c.attr("w:type"), None | Some("normal")) => {}
                "w:fldChar" => {
                    match c.attr("w:fldCharType") {
                        Some("begin") => self.field += 1,
                        Some("end") => self.field = self.field.saturating_sub(1),
                        _ => {}
                    }
                    self.cut();
                }
                "w:fldSimple" => self.cut(),
                "w:r" => {
                    let hidden = c.first_child("w:rPr").and_then(|p| p.first_child("w:vanish"));
                    if hidden.is_none_or(|v| matches!(v.attr("w:val"), Some("0" | "false" | "off"))) {
                        self.walk(c);
                    }
                }
                "w:p" => {
                    self.cut();
                    self.walk(c);
                    self.cut();
                }
                "w:txbxContent" => {
                    self.cut();
                    let field = std::mem::take(&mut self.field);
                    self.boxed += 1;
                    self.walk(c);
                    self.boxed -= 1;
                    self.field = field;
                }
                "w:tbl" => {
                    self.cut();
                    self.tables += 1;
                    self.walk(c);
                    self.cut();
                    self.tables -= 1;
                }
                "w:ins" | "w:moveTo" | "w:hyperlink" | "w:smartTag" | "w:sdt" | "w:sdtContent" | "w:customXml" | "w:dir" | "w:bdo" => {
                    self.walk(c);
                }
                _ => {
                    self.cut();
                    self.walk(c);
                    self.cut();
                }
            }
        }
    }
}

/// The text of every slide, a paragraph a piece.
pub fn slides(pkg: &Package) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    for s in deck::slides(pkg)? {
        let Some(d) = book::part(pkg, &s)? else { continue };
        deck::visit(d.root(), &mut |e| {
            if e.name() == "a:p" && !e.child_elements().any(|c| c.local_name() == "fld") {
                out.push(squash(&deck::paragraph(e)));
            }
        });
    }
    out.retain(|s| !s.is_empty());
    Ok(out)
}

/// The texts of the cells of the visible sheets.
pub fn sheets(pkg: &Package) -> Result<Vec<String>, String> {
    let sst = book::shared_strings(pkg)?;
    let mut out = HashSet::new();
    let sheets = book::sheets(pkg)?;
    let all = sheets.iter().all(|s| s.1 != "visible");
    for (_, state, path) in &sheets {
        if !all && state != "visible" {
            continue;
        }
        let Some(d) = book::part(pkg, path)? else { continue };
        for c in book::kid(d.root(), "sheetData").into_iter().flat_map(|m| book::kids(m, "row")).flat_map(|r| book::kids(r, "c")) {
            if let ('s', v) = book::value(c, &sst) {
                out.insert(squash(&v));
            }
        }
    }
    out.remove("");
    let mut out: Vec<String> = out.into_iter().collect();
    out.sort();
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_text_of_a_page_is_its_letters() {
        assert_eq!(of_html("<title>x</title><style>p{a:b}</style><p title=\"q\">a &amp; b&#233;<b>c</b> &foo d"), "abécfood");
        // the styles of an .odt have no text, and hide none
        assert_eq!(of_html("<style:style a=\"b\"/><text:p>one</text:p><style:x>two</style:x><p>three</p>"), "onetwothree");
        assert_eq!(missing(&["ab".into(), "zz".into()], "xaby"), ["zz"]);
    }
}
