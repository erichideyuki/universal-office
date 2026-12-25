//! The print settings of a worksheet in its frame suffix (`session/page_setup.rs`): the `<printOptions>`,
//! `<pageMargins>`, `<pageSetup>` and `<headerFooter>` elements read and written back in the place the schema gives
//! them, and `fitToPage` of `<sheetPr><pageSetUpPr>` in the prefix. The elements of a `<customSheetViews>` block
//! (a custom view keeps its own copy of these four) are never touched, and the attributes this editor does not
//! edit (`r:id`, `copies`, `horizontalDpi`, …) are kept.

use super::SaveError;
use super::lines::{attr, each_element, start_tag, unescape};
use super::rx::Rx;
use super::text::esc_attr;

/// The prefix of the worksheet's elements (`x:` of `</x:worksheet>`, empty without one).
fn root_prefix(xml: &str) -> Result<String, SaveError> {
    Ok(Rx::new(r"</((?:[A-Za-z_][\w.-]*:)?)worksheet>")?
        .find(xml, 0)
        .and_then(|m| m.group(1))
        .map(|r| xml[r].to_owned())
        .unwrap_or_default())
}

/// Where the worksheet-level elements after `<customSheetViews>` start (0 without that block).
fn search_from(xml: &str, p: &str) -> usize {
    let close = format!("</{p}customSheetViews>");
    xml.find(&close).map_or(0, |i| i + close.len())
}

/// The byte range of the worksheet-level element `name` of a frame suffix.
fn block(xml: &str, p: &str, name: &str) -> Result<Option<std::ops::Range<usize>>, SaveError> {
    let from = search_from(xml, p);
    let Some(m) = Rx::new(&format!(r"<{p}{name}(?=[\s/>])[^>]*?(/?)>"))?.find(xml, from) else { return Ok(None) };
    if m.group(1).is_some_and(|r| !r.is_empty()) {
        return Ok(Some(m.start()..m.end()));
    }
    let close = format!("</{p}{name}>");
    match xml[m.end()..].find(&close) {
        Some(i) => Ok(Some(m.start()..m.end() + i + close.len())),
        None => Err(SaveError::Frame("unclosed print setting")),
    }
}

/// The text of the worksheet-level element `name` (`printOptions`, `pageMargins`, `pageSetup`, `headerFooter`).
pub(crate) fn element(xml: &str, name: &str) -> Result<Option<String>, SaveError> {
    let p = root_prefix(xml)?;
    Ok(block(xml, &p, name)?.map(|r| xml[r].to_owned()))
}

/// The element prefix of a frame suffix (`x:` of `</x:worksheet>`).
pub(crate) fn prefix(xml: &str) -> Result<String, SaveError> {
    root_prefix(xml)
}

/// The suffix with element `name` replaced by `el` (`None`: removed), or inserted before the first element the
/// schema puts after it.
pub(crate) fn put_element(xml: &str, name: &str, el: Option<&str>) -> Result<String, SaveError> {
    let p = root_prefix(xml)?;
    if let Some(r) = block(xml, &p, name)? {
        return Ok(format!("{}{}{}", &xml[..r.start], el.unwrap_or(""), &xml[r.end..]));
    }
    let Some(el) = el else { return Ok(xml.to_owned()) };
    let from = search_from(xml, &p);
    let after = super::frame::AFTER_MERGES.iter().skip_while(|n| **n != name).skip(1);
    let mut at: Option<usize> = None;
    for next in after {
        if let Some(m) = Rx::new(&format!(r"<{p}{next}[\s/>]"))?.find(xml, from)
            && at.is_none_or(|a| m.start() < a)
        {
            at = Some(m.start());
        }
    }
    let at = at.or_else(|| xml.rfind(&format!("</{p}worksheet>"))).unwrap_or(xml.len());
    Ok(format!("{}{}{}", &xml[..at], el, &xml[at..]))
}

/// An attribute of an element's start tag (unescaped).
pub(crate) fn get_attr(el: &str, name: &str) -> Result<Option<String>, SaveError> {
    Ok(attr(start_tag(el), name)?.map(|(v, _)| v))
}

/// The element with attribute `name` set to `value` (`None`: removed). The start tag only; the content stays.
pub(crate) fn set_attr(el: &str, name: &str, value: Option<&str>) -> Result<String, SaveError> {
    let tag = start_tag(el);
    let rest = &el[tag.len()..];
    let re = Rx::new(&format!(r#"\s{name}\s*=\s*(?:"[^"]*"|'[^']*')"#))?;
    let tag = match re.find(tag, 0) {
        Some(m) => format!("{}{}", &tag[..m.start()], &tag[m.end()..]),
        None => tag.to_owned(),
    };
    let tag = match value {
        Some(v) => {
            let close = if tag.ends_with("/>") { tag.len() - 2 } else { tag.len() - 1 };
            let head = tag[..close].trim_end_matches(' ');
            format!("{head} {name}=\"{}\"{}", esc_attr(v), &tag[close..])
        }
        None => tag,
    };
    Ok(format!("{tag}{rest}"))
}

/// A number as the file writes it (JS `String(n)`).
pub(crate) fn number_text(n: f64) -> String {
    let mut b = Vec::new();
    super::text::put_num(&mut b, n);
    String::from_utf8_lossy(&b).into_owned()
}

/// `true` when the start tag carries an attribute.
pub(crate) fn has_attrs(el: &str) -> bool {
    start_tag(el).contains('=')
}

/// The text of the child `name` of an element (`None`: absent).
pub(crate) fn child_text(el: &str, name: &str) -> Result<Option<String>, SaveError> {
    let mut out = None;
    each_element(el, name, |c| {
        if out.is_none() {
            let tag = start_tag(c);
            let inner = if tag.ends_with("/>") { "" } else { &c[tag.len()..c.rfind("</").unwrap_or(c.len())] };
            out = Some(unescape(inner));
        }
        Ok(Some(c.to_owned()))
    })?;
    Ok(out)
}

/// Children of `<headerFooter>`, in schema order.
const HF_CHILDREN: [&str; 6] = ["oddHeader", "oddFooter", "evenHeader", "evenFooter", "firstHeader", "firstFooter"];

/// The `<headerFooter>` element with child `name` set to `text` (`None` or empty: removed), the others kept in
/// schema order. `p` is the element prefix.
pub(crate) fn set_hf_child(el: &str, p: &str, name: &str, text: Option<&str>) -> Result<String, SaveError> {
    let tag = start_tag(el);
    let open = tag.strip_suffix("/>").map_or_else(|| tag.to_owned(), |t| format!("{}>", t.trim_end_matches(' ')));
    let mut kids: Vec<(usize, String)> = Vec::new();
    for (k, child) in HF_CHILDREN.iter().enumerate() {
        if *child == name {
            if let Some(t) = text.filter(|t| !t.is_empty()) {
                kids.push((k, format!("<{p}{child}>{}</{p}{child}>", super::text::esc_text(t))));
            }
            continue;
        }
        let mut found: Option<String> = None;
        each_element(el, child, |c| {
            if found.is_none() {
                found = Some(c.to_owned());
            }
            Ok(Some(c.to_owned()))
        })?;
        if let Some(c) = found {
            kids.push((k, c));
        }
    }
    let inner: String = kids.into_iter().map(|(_, c)| c).collect();
    if inner.is_empty() {
        return Ok(format!("{}/>", &open[..open.len() - 1]));
    }
    Ok(format!("{open}{inner}</{p}headerFooter>"))
}

/// `true` when a `<headerFooter>` element has a child.
pub(crate) fn hf_has_children(el: &str) -> bool {
    let tag = start_tag(el);
    !tag.ends_with("/>") && el.rfind("</").is_some_and(|e| e > tag.len())
}

/// `fitToPage` of `<sheetPr><pageSetUpPr>` in a frame prefix: read.
pub(crate) fn fit_to_page(prefix: &str) -> Result<bool, SaveError> {
    let mut on = false;
    each_element(prefix, "sheetPr", |el| {
        each_element(el, "pageSetUpPr", |pr| {
            on = matches!(get_attr(pr, "fitToPage")?.as_deref(), Some("1" | "true"));
            Ok(Some(pr.to_owned()))
        })?;
        Ok(Some(el.to_owned()))
    })?;
    Ok(on)
}

/// `fitToPage` of `<sheetPr><pageSetUpPr>` in a frame prefix: written (`false` removes the attribute, and the
/// elements left empty).
pub(crate) fn set_fit_to_page(prefix: &str, fit: bool) -> Result<String, SaveError> {
    let Some(root) = Rx::new(r"<((?:[A-Za-z_][\w.-]*:)?)worksheet(?=[\s/>])[^>]*>")?.find(prefix, 0) else { return Ok(prefix.to_owned()) };
    let p = root.group(1).map_or(String::new(), |r| prefix[r].to_owned());
    let mut found = false;
    let out = each_element(prefix, "sheetPr", |el| {
        found = true;
        let tag = start_tag(el);
        let body = if tag.ends_with("/>") { "" } else { &el[tag.len()..el.rfind("</").unwrap_or(el.len())] };
        let mut has_pr = false;
        let mut body = each_element(body, "pageSetUpPr", |pr| {
            has_pr = true;
            let pr = set_attr(pr, "fitToPage", fit.then_some("1"))?;
            Ok(has_attrs(&pr).then_some(pr))
        })?;
        if !has_pr && fit {
            body.push_str(&format!("<{p}pageSetUpPr fitToPage=\"1\"/>"));
        }
        let open = tag.strip_suffix("/>").map_or_else(|| tag.to_owned(), |t| format!("{}>", t.trim_end_matches(' ')));
        if body.is_empty() && !open.contains('=') {
            return Ok(None);
        }
        Ok(Some(if body.is_empty() { format!("{}/>", &open[..open.len() - 1]) } else { format!("{open}{body}</{p}sheetPr>") }))
    })?;
    if found || !fit {
        return Ok(out);
    }
    Ok(format!("{}<{p}sheetPr><{p}pageSetUpPr fitToPage=\"1\"/></{p}sheetPr>{}", &prefix[..root.end()], &prefix[root.end()..]))
}

/// A header or footer text (`&L…&C…&R…`) cut into its left, center and right sections. The other codes (`&P`,
/// `&"Arial,Bold"`, `&&`, …) stay in the text; text before any section code is the center's (as Excel reads it).
#[must_use]
pub fn split_sections(text: &str) -> [String; 3] {
    let mut out: [String; 3] = Default::default();
    let mut at = 1usize;
    let chars: Vec<char> = text.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        if c == '&' && i + 1 < chars.len() {
            let n = chars[i + 1];
            match n {
                'L' => at = 0,
                'C' => at = 1,
                'R' => at = 2,
                '"' => {
                    // a font code: copied whole up to its closing quote
                    let end = chars[i + 2..].iter().position(|x| *x == '"').map_or(chars.len(), |k| i + 2 + k + 1);
                    out[at].extend(&chars[i..end]);
                    i = end;
                    continue;
                }
                _ => {
                    out[at].push(c);
                    out[at].push(n);
                }
            }
            i += 2;
            continue;
        }
        out[at].push(c);
        i += 1;
    }
    out
}

/// The sections joined back (`&L…&C…&R…`, the empty ones left out).
#[must_use]
pub fn join_sections(s: &[String; 3]) -> String {
    let mut out = String::new();
    for (code, t) in ["&L", "&C", "&R"].iter().zip(s) {
        if !t.is_empty() {
            out.push_str(code);
            out.push_str(t);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn replaces_and_inserts_in_schema_order_past_custom_views() {
        let xml = r#"<customSheetViews><customSheetView guid="g"><pageMargins left="1" right="1" top="1" bottom="1" header="0" footer="0"/></customSheetView></customSheetViews><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><drawing r:id="rId1"/></worksheet>"#;
        let m = element(xml, "pageMargins").unwrap().unwrap();
        assert!(m.contains("0.7"), "{m}");
        let a = put_element(xml, "pageSetup", Some(r#"<pageSetup paperSize="9"/>"#)).unwrap();
        assert!(a.contains(r#"header="0.3" footer="0.3"/><pageSetup paperSize="9"/><drawing"#), "{a}");
        let b = put_element(xml, "pageMargins", None).unwrap();
        assert!(b.contains("customSheetView guid=\"g\"><pageMargins left=\"1\""), "{b}");
        assert!(!b.contains("0.75"), "{b}");
        let c = put_element(&b, "printOptions", Some("<printOptions gridLines=\"1\"/>")).unwrap();
        assert!(c.contains("</customSheetViews><printOptions gridLines=\"1\"/><drawing"), "{c}");
    }

    #[test]
    fn sets_and_removes_attributes_keeping_the_others() {
        let el = r#"<pageSetup paperSize="9" orientation="portrait" r:id="rId2"/>"#;
        let a = set_attr(el, "orientation", Some("landscape")).unwrap();
        assert_eq!(a, r#"<pageSetup paperSize="9" r:id="rId2" orientation="landscape"/>"#);
        let b = set_attr(&a, "paperSize", None).unwrap();
        assert_eq!(b, r#"<pageSetup r:id="rId2" orientation="landscape"/>"#);
        assert_eq!(get_attr(&b, "orientation").unwrap().as_deref(), Some("landscape"));
    }

    #[test]
    fn header_children_keep_their_order() {
        let el = r#"<headerFooter differentFirst="1"><firstHeader>F</firstHeader></headerFooter>"#;
        let a = set_hf_child(el, "", "oddHeader", Some("&CA & B")).unwrap();
        assert_eq!(
            a,
            r#"<headerFooter differentFirst="1"><oddHeader>&amp;CA &amp; B</oddHeader><firstHeader>F</firstHeader></headerFooter>"#
        );
        assert_eq!(child_text(&a, "oddHeader").unwrap().as_deref(), Some("&CA & B"));
        let b = set_hf_child(&a, "", "oddHeader", None).unwrap();
        assert!(hf_has_children(&b));
        let c = set_hf_child(&b, "", "firstHeader", None).unwrap();
        assert_eq!(c, r#"<headerFooter differentFirst="1"/>"#);
        assert!(!hf_has_children(&c));
    }

    #[test]
    fn fit_to_page_lives_in_sheet_pr() {
        let a = set_fit_to_page(r#"<worksheet xmlns="m"><dimension ref="A1"/>"#, true).unwrap();
        assert_eq!(a, r#"<worksheet xmlns="m"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1"/>"#);
        assert!(fit_to_page(&a).unwrap());
        let b = set_fit_to_page(&a, false).unwrap();
        assert_eq!(b, r#"<worksheet xmlns="m"><dimension ref="A1"/>"#);
        let c = set_fit_to_page(r#"<x:worksheet><x:sheetPr codeName="S"><x:tabColor rgb="FF0000FF"/></x:sheetPr>"#, true).unwrap();
        assert!(c.contains(r#"<x:tabColor rgb="FF0000FF"/><x:pageSetUpPr fitToPage="1"/></x:sheetPr>"#), "{c}");
        let d = set_fit_to_page(r#"<worksheet><sheetPr><pageSetUpPr autoPageBreaks="0" fitToPage="1"/></sheetPr>"#, false).unwrap();
        assert!(d.contains(r#"<pageSetUpPr autoPageBreaks="0"/>"#), "{d}");
    }

    #[test]
    fn sections_split_and_join() {
        assert_eq!(
            split_sections("&LLeft&CPage &P of &N&R&\"Arial,Bold\"&12Right && co"),
            ["Left".to_owned(), "Page &P of &N".to_owned(), "&\"Arial,Bold\"&12Right && co".to_owned()]
        );
        assert_eq!(split_sections("Plain"), [String::new(), "Plain".to_owned(), String::new()]);
        assert_eq!(join_sections(&["a".to_owned(), String::new(), "&P".to_owned()]), "&La&R&P");
    }
}
