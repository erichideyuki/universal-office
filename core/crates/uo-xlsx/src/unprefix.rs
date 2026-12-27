//! A part whose SpreadsheetML elements carry a prefix, as the Open XML SDK writes them (`<x:worksheet xmlns:x="…/main">`
//! with `<x:sheetData>`), in the form Excel writes: the same namespace as the default one, the elements without a prefix.
//!
//! The save edits the text of the parts and looks for `<sheetData`, `<calcPr`, `<cellXfs`…; every part it edits goes
//! through here first ([`part_for_edit`], and the frame of a worksheet when it is read), so that no edit has to know the
//! prefix. A part nobody edits is copied as it is.

use std::collections::HashMap;
use std::rc::Rc;

/// The namespaces of the parts the save edits: SpreadsheetML (both spellings), relationships, content types.
const NAMESPACES: [&str; 4] = [
    "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "http://purl.oclc.org/ooxml/spreadsheetml/main",
    "http://schemas.openxmlformats.org/package/2006/relationships",
    "http://schemas.openxmlformats.org/package/2006/content-types",
];

/// Most bytes of declarations a part may gain (elements that had another default namespace declare it themselves).
const MAX_ADDED: usize = 1 << 20;

/// The text of a part to edit (`Package::find_text`), its own elements without a prefix.
#[cfg(feature = "save")]
pub(crate) fn part_for_edit(pkg: &uo_opc::Package, name: &str) -> uo_opc::Result<Option<String>> {
    Ok(pkg.find_text(name)?.map(|t| match unprefixed(&t) {
        Some(x) => x,
        None => t.into_owned(),
    }))
}

/// The whole part without the prefix; `None`: it has none.
#[cfg(any(feature = "save", test))]
pub(crate) fn unprefixed(xml: &str) -> Option<String> {
    Unprefixer::of(xml)?.feed(xml)
}

/// An open element.
struct Open {
    /// Its start tag lost the prefix: so does the end tag.
    bare: bool,
    /// The default namespace of its content in the source, and in what is written.
    source: Rc<str>,
    written: Rc<str>,
    /// The prefixes it binds.
    binds: Vec<String>,
}

/// The rewriting, fed with consecutive pieces of the part that end between two tags.
pub(crate) struct Unprefixer {
    ns: Rc<str>,
    stack: Vec<Open>,
    /// For each prefix in scope, whether it is bound to `ns` (outer to inner).
    bindings: HashMap<String, Vec<bool>>,
    root: bool,
    added: usize,
}

impl Unprefixer {
    /// For a part whose root binds a prefix to one of the namespaces above; `None`: nothing to rewrite.
    pub(crate) fn of(xml: &str) -> Option<Self> {
        let mut at = 0;
        let tag = loop {
            let (s, e) = markup(xml, at)?;
            match xml.as_bytes().get(s + 1)? {
                b'?' | b'!' => at = e,
                _ => break &xml[s..e],
            }
        };
        let decls = namespaces(tag);
        let known = |d: &Decl<'_>| NAMESPACES.into_iter().find(|n| d.prefix.is_some() && *n == d.uri);
        // the namespace of the root itself comes first
        let own = tag_name(tag).split_once(':').map(|n| n.0);
        let ns = decls.iter().filter(|d| own.is_some() && d.prefix == own).chain(&decls).find_map(known)?;
        Some(Unprefixer { ns: ns.into(), stack: Vec::new(), bindings: HashMap::new(), root: true, added: 0 })
    }

    /// Whether `name` is written with a prefix bound to the namespace; the name without it.
    fn local<'n>(&self, name: &'n str) -> Option<&'n str> {
        let (p, local) = name.split_once(':')?;
        self.bindings.get(p).and_then(|b| b.last()).is_some_and(|main| *main).then_some(local)
    }

    fn unbind(&mut self, prefixes: &[String]) {
        for p in prefixes {
            if let Some(b) = self.bindings.get_mut(p) {
                b.pop();
            }
        }
    }

    /// The next piece, rewritten; `None`: it would grow past [`MAX_ADDED`] (a hostile part, which stays as it is).
    pub(crate) fn feed(&mut self, xml: &str) -> Option<String> {
        let mut out = String::with_capacity(xml.len() + 80);
        let mut done = 0;
        let mut at = 0;
        while let Some((s, e)) = markup(xml, at) {
            at = e;
            let tag = &xml[s..e];
            match tag.as_bytes().get(1) {
                None | Some(b'?' | b'!') => {}
                Some(b'/') => {
                    let Some(open) = self.stack.pop() else { continue };
                    self.unbind(&open.binds);
                    if open.bare
                        && let Some(colon) = tag.find(':')
                    {
                        out.push_str(&xml[done..s]);
                        out.push_str("</");
                        out.push_str(&tag[colon + 1..]);
                        done = e;
                    }
                }
                Some(_) => {
                    if let Some(new) = self.start(tag) {
                        self.added += new.len().saturating_sub(tag.len());
                        if self.added > MAX_ADDED {
                            return None;
                        }
                        out.push_str(&xml[done..s]);
                        out.push_str(&new);
                        done = e;
                    }
                }
            }
        }
        out.push_str(&xml[done..]);
        Some(out)
    }

    /// A start tag; `None`: it stays as it is.
    fn start(&mut self, tag: &str) -> Option<String> {
        let name = tag_name(tag);
        let decls = namespaces(tag);
        let mut binds = Vec::new();
        for d in &decls {
            if let Some(p) = d.prefix {
                self.bindings.entry(p.to_owned()).or_default().push(*d.uri == *self.ns);
                binds.push(p.to_owned());
            }
        }
        let own = decls.iter().find(|d| d.prefix.is_none());
        let (outer_source, outer_written) =
            self.stack.last().map_or_else(|| (Rc::from(""), Rc::from("")), |o| (Rc::clone(&o.source), Rc::clone(&o.written)));
        let source: Rc<str> = own.map_or(outer_source, |d| d.uri.into());
        let local = self.local(name);
        let rest = &tag[1 + name.len()..];
        let mut written = if own.is_some() { Rc::clone(&source) } else { outer_written };
        let mut new = None;
        if std::mem::take(&mut self.root) {
            // the root takes the namespace as the default one, whatever default it had; one of another namespace that
            // only binds the prefix keeps its own
            if let Some(l) = local {
                let rest = match own {
                    Some(d) => format!("{}{}", &rest[..d.at.start - 1 - name.len()], &rest[d.at.end - 1 - name.len()..]),
                    None => rest.to_owned(),
                };
                new = Some(format!("<{l} xmlns=\"{}\"{rest}", self.ns));
                written = Rc::clone(&self.ns);
            }
        } else if let Some(l) = local {
            if written == self.ns {
                new = Some(format!("<{l}{rest}"));
            }
        } else if !name.contains(':') && source != written {
            // without a prefix in the source: it keeps the namespace it had there
            new = Some(format!("<{name} xmlns=\"{}\"{rest}", source.replace('"', "&quot;")));
            written = Rc::clone(&source);
        }
        if tag.ends_with("/>") {
            self.unbind(&binds);
        } else {
            self.stack.push(Open { bare: local.is_some() && new.is_some(), source, written, binds });
        }
        new
    }
}

/// The next markup from `at`: a tag, a comment, a CDATA section or an instruction, whole. `None`: no more, or one that
/// does not end.
fn markup(xml: &str, at: usize) -> Option<(usize, usize)> {
    let s = at + xml.get(at..)?.find('<')?;
    let rest = &xml[s..];
    let until = |end: &str| rest.find(end).map(|i| (s, s + i + end.len()));
    if rest.starts_with("<!--") {
        return until("-->");
    }
    if rest.starts_with("<![CDATA[") {
        return until("]]>");
    }
    if rest.starts_with("<?") {
        return until("?>");
    }
    let mut quote = None;
    for (i, b) in rest.bytes().enumerate() {
        match quote {
            Some(q) if b == q => quote = None,
            Some(_) => {}
            None if b == b'"' || b == b'\'' => quote = Some(b),
            None if b == b'>' => return Some((s, s + i + 1)),
            None => {}
        }
    }
    None
}

/// The element name of a start tag.
fn tag_name(tag: &str) -> &str {
    let body = &tag[1..];
    &body[..body.find([' ', '\t', '\r', '\n', '/', '>']).unwrap_or(body.len())]
}

/// A namespace declaration of a start tag.
struct Decl<'t> {
    /// `None`: the default namespace.
    prefix: Option<&'t str>,
    /// The value as written.
    uri: &'t str,
    /// The attribute in the tag, with the blanks before it.
    at: std::ops::Range<usize>,
}

fn namespaces(tag: &str) -> Vec<Decl<'_>> {
    let b = tag.as_bytes();
    let blank = |i: usize| matches!(b.get(i), Some(b' ' | b'\t' | b'\r' | b'\n'));
    let mut out = Vec::new();
    let mut i = 1 + tag_name(tag).len();
    while i < b.len() {
        let from = i;
        while blank(i) {
            i += 1;
        }
        let name = i;
        while i < b.len() && !blank(i) && b[i] != b'=' {
            i += 1;
        }
        let name = &tag[name..i];
        while blank(i) {
            i += 1;
        }
        if b.get(i) != Some(&b'=') {
            // the end of the tag, or an attribute without a value
            if name.is_empty() || i >= b.len() {
                break;
            }
            continue;
        }
        i += 1;
        while blank(i) {
            i += 1;
        }
        let Some(&q) = b.get(i).filter(|q| matches!(q, b'"' | b'\'')) else { continue };
        let value = i + 1;
        let Some(len) = b[value..].iter().position(|c| *c == q) else { break };
        i = value + len + 1;
        let prefix = if name == "xmlns" { None } else { name.strip_prefix("xmlns:") };
        if name == "xmlns" || prefix.is_some() {
            out.push(Decl { prefix, uri: &tag[value..value + len], at: from..i });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const M: &str = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";

    #[test]
    fn a_part_of_the_sdk() {
        let x = format!(
            "<?xml version=\"1.0\"?><!-- <x:a> --><x:worksheet xmlns:x=\"{M}\"><x:cols ><x:col min=\"1\"/></x:cols ><x:f>a&gt;\"x:b\"</x:f><![CDATA[<x:v>]]></x:worksheet>"
        );
        assert_eq!(
            unprefixed(&x).unwrap(),
            format!(
                "<?xml version=\"1.0\"?><!-- <x:a> --><worksheet xmlns=\"{M}\" xmlns:x=\"{M}\"><cols ><col min=\"1\"/></cols ><f>a&gt;\"x:b\"</f><![CDATA[<x:v>]]></worksheet>"
            )
        );
    }

    #[test]
    fn what_has_no_prefix_stays() {
        assert!(unprefixed(&format!("<worksheet xmlns=\"{M}\" xmlns:r=\"urn:r\"><x:a xmlns:x=\"{M}\"/></worksheet>")).is_none());
        assert!(unprefixed("<xdr:wsDr xmlns:xdr=\"urn:d\"><xdr:a/></xdr:wsDr>").is_none());
        assert!(unprefixed("").is_none());
        assert!(unprefixed("<x:worksheet").is_none());
        // another root that binds the prefix keeps its namespace
        let x = format!("<a xmlns=\"urn:a\" xmlns:x=\"{M}\"><x:b/><c/></a>");
        assert_eq!(unprefixed(&x).unwrap(), x);
        let x = format!("<q:a xmlns:q=\"urn:a\" xmlns:x=\"{M}\"><x:b/><q:c/></q:a>");
        assert_eq!(unprefixed(&x).unwrap(), x);
    }

    #[test]
    fn both_forms_in_one_part() {
        let x = format!("<worksheet xmlns=\"{M}\" xmlns:x=\"{M}\"><sheetPr/><x:cols><x:col/></x:cols></worksheet>");
        assert_eq!(unprefixed(&x).unwrap(), format!("<worksheet xmlns=\"{M}\" xmlns:x=\"{M}\"><sheetPr/><cols><col/></cols></worksheet>"));
    }

    #[test]
    fn other_namespaces_keep_theirs() {
        // a default namespace inside: its elements stay, and the prefixed ones among them keep the prefix
        let x = format!(
            "<x:worksheet xmlns:x=\"{M}\"><x:extLst><x:ext xmlns:x14=\"urn:14\"><x14:a><x:f/></x14:a><b xmlns=\"urn:b\"><c/><x:d><x:e/></x:d></b></x:ext></x:extLst></x:worksheet>"
        );
        assert_eq!(
            unprefixed(&x).unwrap(),
            format!(
                "<worksheet xmlns=\"{M}\" xmlns:x=\"{M}\"><extLst><ext xmlns:x14=\"urn:14\"><x14:a><f/></x14:a><b xmlns=\"urn:b\"><c/><x:d><x:e/></x:d></b></ext></extLst></worksheet>"
            )
        );
        // the default namespace of the root was another one: its elements declare it themselves
        let x = format!("<x:worksheet xmlns=\"urn:o\" xmlns:x=\"{M}\"><o><p/></o><x:cols/></x:worksheet>");
        assert_eq!(
            unprefixed(&x).unwrap(),
            format!("<worksheet xmlns=\"{M}\" xmlns:x=\"{M}\"><o xmlns=\"urn:o\"><p/></o><cols/></worksheet>")
        );
        // the prefix bound to something else inside
        let x = format!("<x:worksheet xmlns:x=\"{M}\"><y xmlns=\"\" xmlns:x=\"urn:x\"><x:a/></y><x:cols/></x:worksheet>");
        assert_eq!(
            unprefixed(&x).unwrap(),
            format!("<worksheet xmlns=\"{M}\" xmlns:x=\"{M}\"><y xmlns=\"\" xmlns:x=\"urn:x\"><x:a/></y><cols/></worksheet>")
        );
    }

    #[test]
    fn pieces_are_the_whole() {
        let (a, b) = (format!("<x:worksheet xmlns:x=\"{M}\"><x:cols/>"), "<x:pageMargins/></x:worksheet>");
        let whole = format!("{a}{b}");
        let mut u = Unprefixer::of(&a).unwrap();
        assert_eq!(format!("{}{}", u.feed(&a).unwrap(), u.feed(b).unwrap()), unprefixed(&whole).unwrap());
    }

    #[test]
    fn the_namespace_is_the_one_of_the_root() {
        let r = "http://schemas.openxmlformats.org/package/2006/relationships";
        let x = format!("<x:worksheet xmlns:p=\"{r}\" xmlns:x=\"{M}\"><x:cols/></x:worksheet>");
        assert_eq!(unprefixed(&x).unwrap(), format!("<worksheet xmlns=\"{M}\" xmlns:p=\"{r}\" xmlns:x=\"{M}\"><cols/></worksheet>"));
    }

    #[test]
    fn hostile_parts_are_bounded() {
        // a long default namespace every child would have to declare: given up, not gigabytes
        let x = format!("<x:w xmlns=\"{}\" xmlns:x=\"{M}\">{}</x:w>", "u".repeat(64 << 10), "<o/>".repeat(100_000));
        assert!(unprefixed(&x).is_none());
        // many prefixes and many elements: a lookup does not walk the prefixes
        let many: String = (0..100_000).map(|i| format!(" xmlns:a{i}=\"\"")).collect();
        let x = format!("<x:w xmlns:x=\"{M}\"{many}>{}</x:w>", "<x:q/>".repeat(300_000));
        assert_eq!(unprefixed(&x).unwrap().matches("<q/>").count(), 300_000);
    }

    #[test]
    fn broken_text_never_panics() {
        let x = format!("<x:w xmlns:x=\"{M}\" a='1' b =\"é>\"><x:a b/><é:c/></x:a></x:w></x:w><!--<x:a><x:");
        for (i, _) in x.char_indices() {
            let _ = unprefixed(&x[..i]);
            if let Some(mut u) = Unprefixer::of(&x) {
                let _ = u.feed(&x[i..]);
            }
        }
    }
}
