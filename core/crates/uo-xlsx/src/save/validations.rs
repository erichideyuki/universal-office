//! The worksheet's data validations in a frame suffix (`session/validation.rs`): the `<dataValidation>` elements of the
//! main `<dataValidations>` block read, and that block written back in the place the schema gives it. The x14
//! validations of the extension list are only listed (their cells), never rewritten.

use super::SaveError;
use super::lines::{attr, each_element, start_tag, unescape, with_attr};
use super::rx::Rx;
use super::text::esc_text;

/// The prefix of the worksheet's elements (`x:` of `</x:worksheet>`, empty without one).
fn root_prefix(xml: &str) -> Result<String, SaveError> {
    Ok(Rx::new(r"</((?:[A-Za-z_][\w.-]*:)?)worksheet>")?
        .find(xml, 0)
        .and_then(|m| m.group(1))
        .map(|r| xml[r].to_owned())
        .unwrap_or_default())
}

/// The byte range of the main `<dataValidations>` block (not the x14 one of the extension list).
fn main_block(xml: &str, p: &str) -> Result<Option<std::ops::Range<usize>>, SaveError> {
    let Some(m) = Rx::new(&format!(r"<{p}dataValidations(?=[\s/>])[^>]*?(/?)>"))?.find(xml, 0) else { return Ok(None) };
    if m.group(1).is_some_and(|r| !r.is_empty()) {
        return Ok(Some(m.start()..m.end()));
    }
    let close = format!("</{p}dataValidations>");
    match xml[m.end()..].find(&close) {
        Some(i) => Ok(Some(m.start()..m.end() + i + close.len())),
        None => Err(SaveError::Frame("unclosed <dataValidations>")),
    }
}

/// The `<dataValidation>` elements of the main block, in file order.
pub(crate) fn main_validations(xml: &str) -> Result<Vec<String>, SaveError> {
    let p = root_prefix(xml)?;
    let Some(r) = main_block(xml, &p)? else { return Ok(Vec::new()) };
    let mut out = Vec::new();
    each_element(&xml[r], "dataValidation", |el| {
        out.push(el.to_owned());
        Ok(Some(el.to_owned()))
    })?;
    Ok(out)
}

/// An attribute of an element's start tag (unescaped).
pub(crate) fn el_attr(el: &str, name: &str) -> Result<Option<String>, SaveError> {
    Ok(attr(start_tag(el), name)?.map(|(v, _)| v))
}

/// The element with its `sqref` replaced (added when it has none).
pub(crate) fn with_sqref(el: &str, sqref: &str) -> Result<String, SaveError> {
    let tag = start_tag(el);
    Ok(match attr(tag, "sqref")? {
        Some((_, r)) => format!("{}{}", with_attr(tag, r, sqref), &el[tag.len()..]),
        None => {
            let cut = if tag.ends_with("/>") { tag.len() - 2 } else { tag.len() - 1 };
            format!("{} sqref=\"{}\"{}", &el[..cut], super::text::esc_attr(sqref), &el[cut..])
        }
    })
}

/// The text of the child `<formula1>` / `<formula2>` (unescaped).
pub(crate) fn el_formula(el: &str, name: &str) -> Result<Option<String>, SaveError> {
    let re = Rx::new(&format!(r"<((?:[A-Za-z_][\w.-]*:)?){name}>([^<]*)</(?:[A-Za-z_][\w.-]*:)?{name}>"))?;
    Ok(re.find(el, 0).and_then(|m| m.group(2)).map(|r| unescape(&el[r])))
}

/// The element with the text of its `<formula1>` / `<formula2>` replaced (kept when it has none).
pub(crate) fn with_formula(el: &str, name: &str, f: &str) -> Result<String, SaveError> {
    let re = Rx::new(&format!(r"<((?:[A-Za-z_][\w.-]*:)?){name}>([^<]*)</(?:[A-Za-z_][\w.-]*:)?{name}>"))?;
    Ok(match re.find(el, 0).and_then(|m| m.group(2)) {
        Some(r) => format!("{}{}{}", &el[..r.start], esc_text(f), &el[r.end..]),
        None => el.to_owned(),
    })
}

/// A new `<dataValidation>`: its attributes (already in file form, escaped here) and formulas, with the worksheet's
/// prefix `p`.
pub(crate) fn build_validation(p: &str, attrs: &[(&str, String)], f1: Option<&str>, f2: Option<&str>) -> String {
    let mut s = format!("<{p}dataValidation");
    for (k, v) in attrs {
        s.push_str(&format!(" {k}=\"{}\"", super::text::esc_attr(v)));
    }
    if f1.is_none() && f2.is_none() {
        s.push_str("/>");
        return s;
    }
    s.push('>');
    for (n, f) in [("formula1", f1), ("formula2", f2)] {
        if let Some(f) = f {
            s.push_str(&format!("<{p}{n}>{}</{p}{n}>", esc_text(f)));
        }
    }
    s.push_str(&format!("</{p}dataValidation>"));
    s
}

/// The worksheet's element prefix (for [`build_validation`]).
pub(crate) fn prefix(xml: &str) -> Result<String, SaveError> {
    root_prefix(xml)
}

/// The frame suffix with the main `<dataValidations>` block holding `els` (removed when `els` is empty): the old start
/// tag kept (its `disablePrompts` and window position) with its count updated, or a new block placed before the
/// elements the schema puts after it.
pub(crate) fn put_validations(xml: &str, els: &[String]) -> Result<String, SaveError> {
    let p = root_prefix(xml)?;
    let old = main_block(xml, &p)?;
    if els.is_empty() {
        return Ok(match old {
            Some(r) => format!("{}{}", &xml[..r.start], &xml[r.end..]),
            None => xml.to_owned(),
        });
    }
    let n = els.len().to_string();
    let open = match &old {
        Some(r) => {
            let tag = start_tag(&xml[r.clone()]);
            let tag = match tag.strip_suffix("/>") {
                Some(t) => format!("{t}>"),
                None => tag.to_owned(),
            };
            match attr(&tag, "count")? {
                Some((_, cr)) => with_attr(&tag, cr, &n),
                None => format!("{} count=\"{n}\">", &tag[..tag.len() - 1]),
            }
        }
        None => format!("<{p}dataValidations count=\"{n}\">"),
    };
    let block = format!("{open}{}</{p}dataValidations>", els.concat());
    if let Some(r) = old {
        return Ok(format!("{}{}{}", &xml[..r.start], block, &xml[r.end..]));
    }
    let after = super::frame::AFTER_MERGES.iter().skip_while(|n| **n != "dataValidations").skip(1);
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

/// The cells (`<xm:sqref>`) of each x14 validation of the extension list.
pub(crate) fn x14_sqrefs(xml: &str) -> Result<Vec<String>, SaveError> {
    let re = Rx::new(r"<(?:[A-Za-z_][\w.-]*:)?sqref>([^<]*)</(?:[A-Za-z_][\w.-]*:)?sqref>")?;
    let mut out = Vec::new();
    each_element(xml, "x14:dataValidation", |el| {
        if let Some(r) = re.find(el, 0).and_then(|m| m.group(1)) {
            out.push(unescape(&el[r]));
        }
        Ok(Some(el.to_owned()))
    })?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_and_rewrites_the_main_block_only() {
        let xml = r#"<dataValidations count="1" disablePrompts="1"><dataValidation type="list" sqref="A1:A3"><formula1>"a,b"</formula1></dataValidation></dataValidations><pageMargins/><extLst><ext><x14:dataValidations count="1"><x14:dataValidation type="list"><x14:formula1><xm:f>S!$A$1:$A$2</xm:f></x14:formula1><xm:sqref>C1</xm:sqref></x14:dataValidation></x14:dataValidations></ext></extLst></worksheet>"#;
        let els = main_validations(xml).unwrap();
        assert_eq!(els.len(), 1);
        assert_eq!(el_attr(&els[0], "sqref").unwrap().as_deref(), Some("A1:A3"));
        assert_eq!(el_formula(&els[0], "formula1").unwrap().as_deref(), Some("\"a,b\""));
        assert_eq!(x14_sqrefs(xml).unwrap(), ["C1"]);
        let two = vec![with_sqref(&els[0], "A1").unwrap(), build_validation("", &[("sqref", "B2".to_owned())], None, None)];
        let out = put_validations(xml, &two).unwrap();
        assert!(out.starts_with(r#"<dataValidations count="2" disablePrompts="1"><dataValidation type="list" sqref="A1">"#), "{out}");
        assert!(out.contains(r#"<dataValidation sqref="B2"/></dataValidations><pageMargins/>"#), "{out}");
        assert!(out.contains("<x14:dataValidations count=\"1\">"), "{out}");
        let gone = put_validations(xml, &[]).unwrap();
        assert!(gone.starts_with("<pageMargins/>"), "{gone}");
    }

    #[test]
    fn a_new_block_goes_before_its_successors() {
        let xml = r#"<x:conditionalFormatting sqref="A1"/><x:hyperlinks/><x:pageMargins/></x:worksheet>"#;
        let el = build_validation("x:", &[("type", "whole".to_owned()), ("sqref", "A1".to_owned())], Some("1"), Some("a<b"));
        let out = put_validations(xml, &[el]).unwrap();
        assert!(
            out.starts_with(r#"<x:conditionalFormatting sqref="A1"/><x:dataValidations count="1"><x:dataValidation type="whole" sqref="A1"><x:formula1>1</x:formula1><x:formula2>a&lt;b</x:formula2></x:dataValidation></x:dataValidations><x:hyperlinks/>"#),
            "{out}"
        );
        assert_eq!(
            put_validations("</worksheet>", &["<dataValidation/>".to_owned()]).unwrap(),
            "<dataValidations count=\"1\"><dataValidation/></dataValidations></worksheet>"
        );
    }
}
