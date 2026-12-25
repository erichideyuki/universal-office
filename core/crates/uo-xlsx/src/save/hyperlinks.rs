//! The worksheet's hyperlinks in a frame suffix (`session/links.rs`): the `<hyperlink>` elements of the
//! `<hyperlinks>` block read, and that block written back in the place the schema gives it.

use super::SaveError;
use super::lines::{attr, each_element, start_tag};
use super::rx::Rx;
use super::text::esc_attr;

/// The relationships namespace of `r:id`.
pub(crate) const REL_NS: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
/// The relationship type of an external hyperlink.
pub(crate) const LINK_REL_TYPE: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink";

/// The prefix of the worksheet's elements (`x:` of `</x:worksheet>`, empty without one).
fn root_prefix(xml: &str) -> Result<String, SaveError> {
    Ok(Rx::new(r"</((?:[A-Za-z_][\w.-]*:)?)worksheet>")?
        .find(xml, 0)
        .and_then(|m| m.group(1))
        .map(|r| xml[r].to_owned())
        .unwrap_or_default())
}

/// The byte range of the `<hyperlinks>` block.
fn block(xml: &str, p: &str) -> Result<Option<std::ops::Range<usize>>, SaveError> {
    let Some(m) = Rx::new(&format!(r"<{p}hyperlinks(?=[\s/>])[^>]*?(/?)>"))?.find(xml, 0) else { return Ok(None) };
    if m.group(1).is_some_and(|r| !r.is_empty()) {
        return Ok(Some(m.start()..m.end()));
    }
    let close = format!("</{p}hyperlinks>");
    match xml[m.end()..].find(&close) {
        Some(i) => Ok(Some(m.start()..m.end() + i + close.len())),
        None => Err(SaveError::Frame("unclosed <hyperlinks>")),
    }
}

/// The `<hyperlink>` elements, in file order.
pub(crate) fn links(xml: &str) -> Result<Vec<String>, SaveError> {
    let p = root_prefix(xml)?;
    let Some(r) = block(xml, &p)? else { return Ok(Vec::new()) };
    let mut out = Vec::new();
    each_element(&xml[r], "hyperlink", |el| {
        out.push(el.to_owned());
        Ok(Some(el.to_owned()))
    })?;
    Ok(out)
}

/// An attribute of a `<hyperlink>` (unescaped). `r:id` is looked up under any prefix.
pub(crate) fn link_attr(el: &str, name: &str) -> Result<Option<String>, SaveError> {
    Ok(attr(start_tag(el), name)?.map(|(v, _)| v))
}

/// The relationship id of a `<hyperlink>` (`r:id` under whatever prefix the file binds).
pub(crate) fn link_rel_id(el: &str) -> Result<Option<String>, SaveError> {
    let tag = start_tag(el);
    let re = Rx::new(r#"\s(?:[A-Za-z_][\w.-]*:)?id\s*=\s*(?:"([^"]*)"|'([^']*)')"#)?;
    Ok(re.find(tag, 0).and_then(|m| m.group(1).or_else(|| m.group(2))).map(|r| super::lines::unescape(&tag[r])))
}

/// The worksheet's start tag (in the frame prefix) binds `r` to the relationships namespace. The reader looks for
/// `r:id`, so a new link writes that spelling and declares `r` itself when the root binds it otherwise or not at all.
pub(crate) fn root_binds_r(frame_prefix: &str) -> Result<bool, SaveError> {
    let re = Rx::new(r"<(?:[A-Za-z_][\w.-]*:)?worksheet(?=[\s/>])[^>]*>")?;
    let Some(m) = re.find(frame_prefix, 0) else { return Ok(false) };
    let tag = &frame_prefix[m.start()..m.end()];
    let bind = Rx::new(r#"\sxmlns:r\s*=\s*(?:"([^"]*)"|'([^']*)')"#)?;
    Ok(bind.find(tag, 0).and_then(|b| b.group(1).or_else(|| b.group(2))).is_some_and(|r| tag[r] == *REL_NS))
}

/// A new `<hyperlink>` with the worksheet's prefix `p`. `rel`: the relationship id, and whether the root binds `r`
/// to its namespace (`false`: the element declares `r` itself).
pub(crate) fn build_link(
    p: &str,
    r#ref: &str,
    rel: Option<(&str, bool)>,
    location: Option<&str>,
    tooltip: Option<&str>,
    display: Option<&str>,
) -> String {
    let mut s = format!("<{p}hyperlink ref=\"{}\"", esc_attr(r#ref));
    if let Some((id, bound)) = rel {
        if !bound {
            s.push_str(&format!(" xmlns:r=\"{REL_NS}\""));
        }
        s.push_str(&format!(" r:id=\"{}\"", esc_attr(id)));
    }
    for (k, v) in [("location", location), ("tooltip", tooltip), ("display", display)] {
        if let Some(v) = v {
            s.push_str(&format!(" {k}=\"{}\"", esc_attr(v)));
        }
    }
    s.push_str("/>");
    s
}

/// The worksheet's element prefix (for [`build_link`]).
pub(crate) fn prefix(xml: &str) -> Result<String, SaveError> {
    root_prefix(xml)
}

/// The frame suffix with the `<hyperlinks>` block holding `els` (removed when `els` is empty): the old start tag
/// kept, or a new block placed before the elements the schema puts after it.
pub(crate) fn put_links(xml: &str, els: &[String]) -> Result<String, SaveError> {
    let p = root_prefix(xml)?;
    let old = block(xml, &p)?;
    if els.is_empty() {
        return Ok(match old {
            Some(r) => format!("{}{}", &xml[..r.start], &xml[r.end..]),
            None => xml.to_owned(),
        });
    }
    let open = match &old {
        Some(r) => {
            let tag = start_tag(&xml[r.clone()]);
            match tag.strip_suffix("/>") {
                Some(t) => format!("{t}>"),
                None => tag.to_owned(),
            }
        }
        None => format!("<{p}hyperlinks>"),
    };
    let block = format!("{open}{}</{p}hyperlinks>", els.concat());
    if let Some(r) = old {
        return Ok(format!("{}{}{}", &xml[..r.start], block, &xml[r.end..]));
    }
    let after = super::frame::AFTER_MERGES.iter().skip_while(|n| **n != "hyperlinks").skip(1);
    let mut at: Option<usize> = None;
    for name in after {
        if let Some(m) = Rx::new(&format!(r"<{p}{name}[\s/>]"))?.find(xml, 0)
            && at.is_none_or(|a| m.start() < a)
        {
            at = Some(m.start());
        }
    }
    let at = at.or_else(|| xml.rfind(&format!("</{p}worksheet>"))).unwrap_or(xml.len());
    Ok(format!("{}{}{}", &xml[..at], block, &xml[at..]))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_block_is_read_and_written_in_its_place() {
        let xml = r#"<dataValidations count="1"><dataValidation sqref="A1"/></dataValidations><pageMargins left="0.7"/></worksheet>"#;
        assert!(links(xml).unwrap().is_empty());
        let el = build_link("", "B2", Some(("rId3", true)), None, Some("Dica"), Some("Site"));
        assert_eq!(el, r#"<hyperlink ref="B2" r:id="rId3" tooltip="Dica" display="Site"/>"#);
        let out = put_links(xml, std::slice::from_ref(&el)).unwrap();
        assert_eq!(
            out,
            r#"<dataValidations count="1"><dataValidation sqref="A1"/></dataValidations><hyperlinks><hyperlink ref="B2" r:id="rId3" tooltip="Dica" display="Site"/></hyperlinks><pageMargins left="0.7"/></worksheet>"#
        );
        assert_eq!(links(&out).unwrap(), vec![el.clone()]);
        assert_eq!(link_rel_id(&el).unwrap().as_deref(), Some("rId3"));
        assert_eq!(link_attr(&el, "ref").unwrap().as_deref(), Some("B2"));
        let inner = build_link("x:", "C3", None, Some("'Plan 2'!A1"), None, None);
        assert_eq!(inner, r#"<x:hyperlink ref="C3" location="'Plan 2'!A1"/>"#);
        assert_eq!(put_links(&out, &[]).unwrap(), xml);
        let own = build_link("", "A1", Some(("rId1", false)), None, None, None);
        assert_eq!(own, format!(r#"<hyperlink ref="A1" xmlns:r="{REL_NS}" r:id="rId1"/>"#));
        let ns = format!(r#"<?xml version="1.0"?><worksheet xmlns:r="{REL_NS}"><sheetPr/>"#);
        assert!(root_binds_r(&ns).unwrap());
        assert!(!root_binds_r(&ns.replace("xmlns:r=", "xmlns:rel=")).unwrap());
        assert!(!root_binds_r(r#"<worksheet xmlns:r="urn:other">"#).unwrap());
    }
}
