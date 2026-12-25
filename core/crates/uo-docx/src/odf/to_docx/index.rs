//! The styles of an OpenDocument Text by family and name.
//!
//! The automatic styles of `content.xml` and the ones of `styles.xml` (headers, footers) may have the same names: each story
//! sees its own ([`Index::in_styles`]).

use std::collections::HashMap;

use indexmap::IndexMap;
use uo_opc::xml::Element;

/// The longest chain of parent styles followed.
const MAX_CHAIN: usize = 64;

/// The style sheet of a font face, a list, a page layout: elements by `style:name`.
type ByName<'d> = HashMap<&'d str, Element<'d>>;

#[derive(Default)]
struct Scope<'d> {
    styles: HashMap<(&'d str, &'d str), Element<'d>>,
    lists: ByName<'d>,
}

#[derive(Default)]
pub struct Index<'d> {
    /// (family, name) → the style of `office:styles`, in order.
    pub named: IndexMap<(&'d str, &'d str), Element<'d>>,
    named_lists: ByName<'d>,
    defaults: ByName<'d>,
    content: Scope<'d>,
    styles: Scope<'d>,
    fonts: HashMap<&'d str, String>,
    page_layouts: ByName<'d>,
    pub masters: IndexMap<&'d str, Element<'d>>,
    /// `text:outline-style`: the numbering of the headings.
    pub outline: Option<Element<'d>>,
    /// The story being read is of `styles.xml`.
    pub in_styles: bool,
}

fn name<'d>(e: Element<'d>) -> Option<&'d str> {
    e.attr("style:name").filter(|n| !n.is_empty())
}

impl<'d> Index<'d> {
    pub fn new(content: Element<'d>, styles: Option<Element<'d>>) -> Index<'d> {
        let mut ix = <Index<'d> as Default>::default();
        for root in styles.into_iter().chain([content]) {
            for f in root.first_child("office:font-face-decls").into_iter().flat_map(|f| f.children_named("style:font-face")) {
                if let (Some(n), Some(family)) = (name(f), f.attr("svg:font-family")) {
                    ix.fonts.insert(n, family_name(family));
                }
            }
        }
        if let Some(root) = styles {
            for e in root.first_child("office:styles").into_iter().flat_map(Element::child_elements) {
                match e.name() {
                    "style:style" => {
                        if let Some(n) = name(e) {
                            ix.named.insert((e.attr("style:family").unwrap_or(""), n), e);
                        }
                    }
                    "style:default-style" => {
                        ix.defaults.insert(e.attr("style:family").unwrap_or(""), e);
                    }
                    "text:list-style" => {
                        ix.named_lists.extend(name(e).map(|n| (n, e)));
                    }
                    "text:outline-style" => ix.outline = Some(e),
                    _ => {}
                }
            }
            for m in root.first_child("office:master-styles").into_iter().flat_map(|m| m.children_named("style:master-page")) {
                ix.masters.extend(name(m).map(|n| (n, m)));
            }
        }
        for (root, in_styles) in styles.map(|s| (s, true)).into_iter().chain([(content, false)]) {
            let scope = if in_styles { &mut ix.styles } else { &mut ix.content };
            for e in root.first_child("office:automatic-styles").into_iter().flat_map(Element::child_elements) {
                let Some(n) = name(e) else { continue };
                match e.name() {
                    "style:style" => scope.styles.extend([((e.attr("style:family").unwrap_or(""), n), e)]),
                    "text:list-style" => scope.lists.extend([(n, e)]),
                    "style:page-layout" => ix.page_layouts.extend([(n, e)]),
                    _ => {}
                }
            }
        }
        ix
    }

    fn scope(&self) -> &Scope<'d> {
        if self.in_styles { &self.styles } else { &self.content }
    }

    /// The automatic style of the story called `name`.
    pub fn automatic(&self, family: &'d str, name: &'d str) -> Option<Element<'d>> {
        self.scope().styles.get(&(family, name)).copied()
    }

    pub fn list(&self, name: &str) -> Option<Element<'d>> {
        self.scope().lists.get(name).or_else(|| self.named_lists.get(name)).copied()
    }

    pub fn page_layout(&self, name: &str) -> Option<Element<'d>> {
        self.page_layouts.get(name).copied()
    }

    pub fn default_style(&self, family: &str) -> Option<Element<'d>> {
        self.defaults.get(family).copied()
    }

    /// The style `name` and the ones it inherits from, the nearest first; the default of the family last.
    pub fn chain(&self, family: &'d str, name: Option<&'d str>) -> Vec<Element<'d>> {
        let mut out: Vec<Element<'d>> = Vec::new();
        let mut at = name;
        while let Some(n) = at.filter(|n| !n.is_empty() && out.len() < MAX_CHAIN) {
            let auto = if out.is_empty() { self.automatic(family, n) } else { None };
            let Some(e) = auto.or_else(|| self.named.get(&(family, n)).copied()) else { break };
            out.push(e);
            at = e.attr("style:parent-style-name");
        }
        out.extend(self.default_style(family));
        out
    }

    /// The value of a property of a style, inherited or its own.
    pub fn property(&self, family: &'d str, name: Option<&'d str>, group: &str, attr: &str) -> Option<&'d str> {
        self.chain(family, name).into_iter().find_map(|e| e.first_child(group)?.attr(attr))
    }

    /// The family of a font face (`style:font-name`), or of the `fo:font-family` beside it.
    pub fn font(&self, face: Option<&str>, family: Option<&str>) -> Option<String> {
        let of = |f: &str| self.fonts.get(f).cloned().unwrap_or_else(|| family_name(f));
        face.map(of).or_else(|| family.map(family_name)).filter(|f| !f.is_empty())
    }
}

/// `'Liberation Serif', serif` → `Liberation Serif`.
fn family_name(v: &str) -> String {
    super::short(&super::super::styles::strip_quotes(v.split(',').next().unwrap_or(v))).to_owned()
}

/// The name of a style as people read it: `Heading_20_1` → `Heading 1`.
pub fn display_name<'d>(e: Element<'d>, name: &'d str) -> String {
    if let Some(d) = e.attr("style:display-name").filter(|d| !d.is_empty()) {
        return d.to_owned();
    }
    let mut out = String::new();
    let mut rest = name;
    while let Some((before, after)) = rest.split_once('_') {
        out.push_str(before);
        let code = after.split_once('_').filter(|(h, _)| (1..=6).contains(&h.len()));
        match code.and_then(|(h, tail)| Some((char::from_u32(u32::from_str_radix(h, 16).ok()?)?, tail))) {
            Some((c, tail)) => {
                out.push(c);
                rest = tail;
            }
            None => {
                out.push('_');
                rest = after;
            }
        }
    }
    out.push_str(rest);
    out
}
