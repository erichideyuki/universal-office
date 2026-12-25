//! The worksheet XML around the cells when lines are inserted or deleted (`session/lines.rs`): the reference lists and
//! formulas of the hyperlinks, conditional formats, data validations, the auto filter and its sort, the ignored
//! errors, the protected ranges, the dimension and the x14 extensions (conditional formats, validations, sparklines)
//! follow the cells, as Excel moves them. An element whose cells were all deleted goes away, and so does a container
//! left empty.
//!
//! On the changed sheet the reference lists move and the formulas are re-anchored at the new top-left cell of their
//! list; on another sheet only the references to the changed sheet move.

use uo_calc::JsString;
use uo_calc::shift::{FormulaPlace, LineShift, shift_formula, shift_sqref, sqref_anchor, translate_formula};

use super::SaveError;
use super::rx::Rx;
use super::text::{esc_attr, esc_text};

/// What a frame's text goes through.
/// A shifted sqref: `(new sqref, [anchor the formulas are written at, old cell of the new anchor, new anchor])`.
type ListShift = (String, [(u32, u32); 3]);

pub(crate) struct FrameShift<'a> {
    /// The change.
    pub sh: LineShift,
    /// The frame is the changed sheet's.
    pub on_target: bool,
    /// The changed sheet's name.
    pub target: &'a str,
}

/// `&amp;` `&lt;` `&gt;` `&quot;` `&apos;` and numeric references back to text.
pub(super) fn unescape(s: &str) -> String {
    if !s.contains('&') {
        return s.to_owned();
    }
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        rest = &rest[i..];
        let Some(end) = rest.find(';') else { break };
        let ent = &rest[1..end];
        let ch = match ent {
            "amp" => Some('&'),
            "lt" => Some('<'),
            "gt" => Some('>'),
            "quot" => Some('"'),
            "apos" => Some('\''),
            _ if ent.starts_with("#x") || ent.starts_with("#X") => u32::from_str_radix(&ent[2..], 16).ok().and_then(char::from_u32),
            _ if ent.starts_with('#') => ent[1..].parse::<u32>().ok().and_then(char::from_u32),
            _ => None,
        };
        match ch {
            Some(c) => {
                out.push(c);
                rest = &rest[end + 1..];
            }
            None => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

/// The value of attribute `name` of a start tag (`None`: absent), with its byte range in the tag.
pub(super) fn attr(tag: &str, name: &str) -> Result<Option<(String, std::ops::Range<usize>)>, SaveError> {
    let re = Rx::new(&format!(r#"\s{name}\s*=\s*(?:"([^"]*)"|'([^']*)')"#))?;
    Ok(re.find(tag, 0).and_then(|m| m.group(1).or_else(|| m.group(2))).map(|r| (unescape(&tag[r.clone()]), r)))
}

/// The tag with attribute value `range` replaced.
pub(super) fn with_attr(tag: &str, range: std::ops::Range<usize>, value: &str) -> String {
    format!("{}{}{}", &tag[..range.start], esc_attr(value), &tag[range.end..])
}

/// Each element `<p:name …/>` or `<p:name …>…</p:name>` (no nesting of the same name) of `xml`, rewritten by `f`
/// (`None`: removed).
pub(super) fn each_element(
    xml: &str,
    name: &str,
    mut f: impl FnMut(&str) -> Result<Option<String>, SaveError>,
) -> Result<String, SaveError> {
    let open = Rx::new(&format!(r"<((?:[A-Za-z_][\w.-]*:)?){name}(?=[\s/>])[^>]*?(/?)>"))?;
    let mut out = String::with_capacity(xml.len());
    let mut pos = 0;
    let mut from = 0;
    while let Some(m) = open.find(xml, from) {
        let prefix = m.group(1).map_or("", |r| &xml[r]);
        let self_closing = m.group(2).is_some_and(|r| !r.is_empty());
        let end = if self_closing {
            m.end()
        } else {
            let close = format!("</{prefix}{name}>");
            match xml[m.end()..].find(&close) {
                Some(i) => m.end() + i + close.len(),
                None => break,
            }
        };
        out.push_str(&xml[pos..m.start()]);
        if let Some(t) = f(&xml[m.start()..end])? {
            out.push_str(&t);
        }
        pos = end;
        from = end;
    }
    out.push_str(&xml[pos..]);
    Ok(out)
}

/// The start tag of an element's text.
pub(super) fn start_tag(el: &str) -> &str {
    el.find('>').map_or(el, |i| &el[..=i])
}

/// The text of each child `<p:name>…</p:name>` of `el` rewritten by `f` (a formula: unescaped, then escaped back).
fn each_text(el: &str, name: &str, mut f: impl FnMut(&str) -> Option<String>) -> Result<String, SaveError> {
    let re = Rx::new(&format!(r"<((?:[A-Za-z_][\w.-]*:)?){name}>([^<]*)</(?:[A-Za-z_][\w.-]*:)?{name}>"))?;
    let mut out = String::with_capacity(el.len());
    let mut pos = 0;
    for m in re.find_all(el) {
        let Some(r) = m.group(2) else { continue };
        if let Some(t) = f(&unescape(&el[r.clone()])) {
            out.push_str(&el[pos..r.start]);
            out.push_str(&esc_text(&t));
            pos = r.end;
        }
    }
    out.push_str(&el[pos..]);
    Ok(out)
}

impl FrameShift<'_> {
    /// A formula of a list anchored at `anchor` (old, 0-based), the list moved to `new_anchor`.
    fn formula(&self, text: &str, from: (u32, u32), to: (u32, u32)) -> Option<String> {
        let js = JsString::from_str_js(text);
        let target = JsString::from_str_js(self.target);
        let place = FormulaPlace { from, to, on_target: self.on_target, target: target.as_js() };
        shift_formula(js.as_js(), &place, &self.sh).map(|s| s.as_js().to_string_lossy())
    }

    /// The formula of a list whose anchor cell was `written` (`[written, from, to]` of [`ListShift`]): when that cell
    /// is deleted, the formula first moves (as a copy) to the old cell that becomes the anchor, so `A1>5` on A1:A10
    /// stays `A1>5` once row 1 is deleted.
    fn list_formula(&self, text: &str, [written, from, to]: [(u32, u32); 3]) -> Option<String> {
        if written == from {
            return self.formula(text, from, to);
        }
        let moved = translate_formula(JsString::from_str_js(text).as_js(), written, from).map(|m| m.as_js().to_string_lossy());
        let src = moved.as_deref().unwrap_or(text);
        self.formula(src, from, to).or(moved)
    }

    /// The new list and its anchors ([`ListShift`]); `None`: the list is gone.
    fn list(&self, sqref: &str) -> Option<ListShift> {
        let old = sqref_anchor(sqref);
        if !self.on_target {
            let a = old.unwrap_or((0, 0));
            return Some((sqref.to_owned(), [a, a, a]));
        }
        let new = shift_sqref(sqref, &self.sh)?;
        let to = sqref_anchor(&new).unwrap_or((0, 0));
        let from = match old {
            Some(o) if self.sh.cell(o.0, o.1) == Some(to) => o,
            _ => self.sh.uncell(to.0, to.1),
        };
        Some((new, [old.unwrap_or(from), from, to]))
    }

    /// An element whose start tag holds the list in `list_attr` and whose formulas are the children `formulas`.
    fn listed(&self, el: &str, list_attr: &str, formulas: &[&str]) -> Result<Option<String>, SaveError> {
        let tag = start_tag(el);
        let Some((sqref, range)) = attr(tag, list_attr)? else { return Ok(Some(el.to_owned())) };
        let Some((new, at)) = self.list(&sqref) else { return Ok(None) };
        let mut out = format!("{}{}", with_attr(tag, range, &new), &el[tag.len()..]);
        for f in formulas {
            out = each_text(&out, f, |t| self.list_formula(t, at))?;
        }
        Ok(Some(out))
    }

    /// An x14 element whose list is its `<xm:sqref>` child and whose formulas are its `<xm:f>` children.
    fn x14(&self, el: &str) -> Result<Option<String>, SaveError> {
        let re = Rx::new(r"<((?:[A-Za-z_][\w.-]*:)?)sqref>([^<]*)</(?:[A-Za-z_][\w.-]*:)?sqref>")?;
        let Some(m) = re.find(el, 0) else { return Ok(Some(el.to_owned())) };
        let Some(r) = m.group(2) else { return Ok(Some(el.to_owned())) };
        let Some((new, at)) = self.list(&unescape(&el[r.clone()])) else { return Ok(None) };
        let out = format!("{}{}{}", &el[..r.start], esc_text(&new), &el[r.end..]);
        each_text(&out, "f", |t| self.list_formula(t, at)).map(Some)
    }

    /// Every `ref` attribute of an element moved (an auto filter and its sort state).
    fn refs(&self, el: &str) -> Result<Option<String>, SaveError> {
        let tag = start_tag(el);
        if let Some((r, _)) = attr(tag, "ref")?
            && shift_sqref(&r, &self.sh).is_none()
        {
            return Ok(None);
        }
        let re = Rx::new(r#"\sref\s*=\s*"([^"]*)""#)?;
        let mut out = String::with_capacity(el.len());
        let mut pos = 0;
        for m in re.find_all(el) {
            let Some(r) = m.group(1) else { continue };
            let old = unescape(&el[r.clone()]);
            let new = shift_sqref(&old, &self.sh).unwrap_or(old);
            out.push_str(&el[pos..r.start]);
            out.push_str(&esc_attr(&new));
            pos = r.end;
        }
        out.push_str(&el[pos..]);
        Ok(Some(out))
    }
}

/// Removes containers left without children and refreshes their `count`.
fn tidy(xml: &str, container: &str, child: &str) -> Result<String, SaveError> {
    each_element(xml, container, |el| {
        if start_tag(el).ends_with("/>") {
            return Ok(Some(el.to_owned()));
        }
        let n = Rx::new(&format!(r"<(?:[A-Za-z_][\w.-]*:)?{child}(?=[\s/>])"))?.find_all(el).len();
        if n == 0 {
            return Ok(None);
        }
        let tag = start_tag(el);
        Ok(Some(match attr(tag, "count")? {
            Some((_, r)) => format!("{}{}", with_attr(tag, r, &n.to_string()), &el[tag.len()..]),
            None => el.to_owned(),
        }))
    })
}

/// Each `name` element's attribute `at` rewritten by `f` (`None` from `f`: kept as is). `None`: nothing changed.
pub(crate) fn map_attr(xml: &str, name: &str, at: &str, mut f: impl FnMut(&str) -> Option<String>) -> Result<Option<String>, SaveError> {
    let mut changed = false;
    let out = each_element(xml, name, |el| {
        let tag = start_tag(el);
        if let Some((v, r)) = attr(tag, at)?
            && let Some(n) = f(&v)
            && n != v
        {
            changed = true;
            return Ok(Some(format!("{}{}", with_attr(tag, r, &n), &el[tag.len()..])));
        }
        Ok(Some(el.to_owned()))
    })?;
    Ok(changed.then_some(out))
}

/// Where `<customSheetViews>` starts (its views hold `<autoFilter>`s of their own, not the worksheet's).
fn custom_views_at(xml: &str) -> Result<usize, SaveError> {
    Ok(Rx::new(r"<(?:[A-Za-z_][\w.-]*:)?customSheetViews[\s/>]")?.find(xml, 0).map_or(xml.len(), |m| m.start()))
}

/// The worksheet's `<autoFilter>` element (its direct child, not a custom view's) in a frame suffix.
pub(crate) fn auto_filter_element(xml: &str) -> Result<Option<String>, SaveError> {
    let xml = &xml[..custom_views_at(xml)?];
    let mut found = None;
    each_element(xml, "autoFilter", |el| {
        if found.is_none() {
            found = Some(el.to_owned());
        }
        Ok(Some(el.to_owned()))
    })?;
    Ok(found)
}

/// The frame suffix with its `<autoFilter>` replaced by `block` (`None`: removed), or `block` inserted where the
/// schema puts it (before `<sortState>`, `<mergeCells>` and what follows them).
pub(crate) fn put_auto_filter(xml: &str, block: Option<&str>) -> Result<String, SaveError> {
    let (head, tail) = xml.split_at(custom_views_at(xml)?);
    let mut placed = false;
    let mut out = each_element(head, "autoFilter", |_| {
        if placed {
            return Ok(None);
        }
        placed = true;
        Ok(block.map(str::to_owned))
    })?;
    out.push_str(tail);
    let Some(block) = block else { return Ok(out) };
    if placed {
        return Ok(out);
    }
    let p = Rx::new(r"</((?:[A-Za-z_][\w.-]*:)?)worksheet>")?
        .find(&out, 0)
        .and_then(|m| m.group(1))
        .map(|r| out[r].to_owned())
        .unwrap_or_default();
    let block = if p.is_empty() {
        block.to_owned()
    } else {
        block
            .replacen("<autoFilter", &format!("<{p}autoFilter"), 1)
            .replace("</autoFilter>", &format!("</{p}autoFilter>"))
            .replace("<filter", &format!("<{p}filter"))
            .replace("</filter", &format!("</{p}filter"))
    };
    let mut at: Option<usize> = None;
    for name in ["sortState", "dataConsolidate", "customSheetViews", "mergeCells"].iter().chain(super::frame::AFTER_MERGES.iter()) {
        if let Some(m) = Rx::new(&format!(r"<{p}{name}[\s/>]"))?.find(&out, 0)
            && at.is_none_or(|a| m.start() < a)
        {
            at = Some(m.start());
        }
    }
    let at = at.or_else(|| out.rfind(&format!("</{p}worksheet>"))).unwrap_or(out.len());
    Ok(format!("{}{}{}", &out[..at], block, &out[at..]))
}

/// One `<filterColumn colId="col">` of an `<autoFilter>` element replaced by `column` (`None`: removed).
pub(crate) fn put_filter_column(el: &str, col: u32, column: Option<&str>) -> Result<String, SaveError> {
    let id = col.to_string();
    let mut x = each_element(el, "filterColumn", |c| {
        Ok(attr(start_tag(c), "colId")?.is_none_or(|(v, _)| uo_jsnum::text::trim(&v) != id).then(|| c.to_owned()))
    })?;
    if let Some(column) = column {
        let tag = start_tag(&x).to_owned();
        if tag.ends_with("/>") {
            let name = tag[1..]
                .split(|ch: char| uo_jsnum::text::is_js_space(ch) || ch == '/' || ch == '>')
                .next()
                .unwrap_or("autoFilter")
                .to_owned();
            x = format!("{}>{column}</{name}>{}", uo_jsnum::text::trim_end(&tag[..tag.len() - 2]), &x[tag.len()..]);
        } else if let Some(i) = x.rfind("</") {
            x.insert_str(i, column);
        }
    }
    Ok(x)
}

/// The plain criteria of one filter column: its values and whether blanks pass (`None`: criteria that are not a value list).
pub(crate) type FilterValues = Option<(Vec<String>, bool)>;

/// The `colId`s of an `<autoFilter>` element's filter columns, each with whether its criteria are a plain value list
/// (`<filters>` of `<filter val>` and `blank`, no date groups) and that list: `(col, Some((values, blanks)))`.
pub(crate) fn filter_columns(el: &str) -> Result<Vec<(u32, FilterValues)>, SaveError> {
    let mut out = Vec::new();
    let val = Rx::new(r#"<(?:[A-Za-z_][\w.-]*:)?filter\s[^>]*?\bval\s*=\s*(?:"([^"]*)"|'([^']*)')"#)?;
    each_element(el, "filterColumn", |c| {
        let tag = start_tag(c);
        let Some(id) = attr(tag, "colId")?.and_then(|(v, _)| uo_jsnum::text::trim(&v).parse::<u32>().ok()) else {
            return Ok(Some(c.to_owned()));
        };
        let inner = &c[tag.len()..];
        let plain = Rx::new(r"<(?:[A-Za-z_][\w.-]*:)?filters[\s/>]")?.find(inner, 0).is_some()
            && Rx::new(r"<(?:[A-Za-z_][\w.-]*:)?(?:dateGroupItem|customFilters|top10|dynamicFilter|colorFilter|iconFilter)[\s/>]")?
                .find(inner, 0)
                .is_none();
        let crit = if plain {
            let ft = Rx::new(r"<(?:[A-Za-z_][\w.-]*:)?filters\b[^>]*>")?
                .find(inner, 0)
                .map(|m| inner[m.start()..m.end()].to_owned())
                .unwrap_or_default();
            let blanks = attr(&format!(" {}", ft.trim_start_matches('<')), "blank")?.is_some_and(|(v, _)| v == "1" || v == "true");
            let vals = val.find_all(inner).iter().filter_map(|m| m.group(1).or_else(|| m.group(2)).map(|r| unescape(&inner[r]))).collect();
            Some((vals, blanks))
        } else {
            None
        };
        out.push((id, crit));
        Ok(Some(c.to_owned()))
    })?;
    Ok(out)
}

/// The frame text (prefix or suffix of a worksheet part) after the change; `None` when nothing changed.
pub(crate) fn shift_frame(xml: &str, fs: &FrameShift<'_>) -> Result<Option<String>, SaveError> {
    let mut x = xml.to_owned();
    x = each_element(&x, "conditionalFormatting", |el| fs.listed(el, "sqref", &["formula"]))?;
    x = each_element(&x, "dataValidation", |el| fs.listed(el, "sqref", &["formula1", "formula2"]))?;
    for name in ["conditionalFormatting", "dataValidation", "sparkline"] {
        // the x14 elements (`x14:conditionalFormatting` …) carry their list as a child
        x = each_element(&x, &format!("x14:{name}"), |el| fs.x14(el))?;
    }
    if fs.on_target {
        x = each_element(&x, "hyperlink", |el| fs.listed(el, "ref", &[]))?;
        x = each_element(&x, "ignoredError", |el| fs.listed(el, "sqref", &[]))?;
        x = each_element(&x, "protectedRange", |el| fs.listed(el, "sqref", &[]))?;
        // the auto filter's own range here; its sort state (and a sheet-level one) in the next pass, once
        x = each_element(&x, "autoFilter", |el| {
            let tag = start_tag(el);
            Ok(match attr(tag, "ref")? {
                Some((r, range)) => shift_sqref(&r, &fs.sh).map(|n| format!("{}{}", with_attr(tag, range, &n), &el[tag.len()..])),
                None => Some(el.to_owned()),
            })
        })?;
        x = each_element(&x, "sortState", |el| fs.refs(el))?;
        x = each_element(&x, "dimension", |el| {
            let tag = start_tag(el);
            Ok(Some(match attr(tag, "ref")? {
                Some((r, range)) => with_attr(tag, range, &shift_sqref(&r, &fs.sh).unwrap_or_else(|| "A1".to_owned())),
                None => el.to_owned(),
            }))
        })?;
    }
    x = tidy(&x, "hyperlinks", "hyperlink")?;
    x = tidy(&x, "dataValidations", "dataValidation")?;
    x = tidy(&x, "ignoredErrors", "ignoredError")?;
    x = tidy(&x, "protectedRanges", "protectedRange")?;
    x = tidy(&x, "x14:conditionalFormattings", "x14:conditionalFormatting")?;
    x = tidy(&x, "x14:dataValidations", "x14:dataValidation")?;
    x = tidy(&x, "x14:sparklineGroup", "x14:sparkline")?;
    x = tidy(&x, "x14:sparklineGroups", "x14:sparklineGroup")?;
    if x != xml {
        // an extension left without its x14 container, then an empty extension list (both need a child)
        x = each_element(&x, "ext", |el| {
            let tag = start_tag(el);
            let empty = !tag.ends_with("/>") && el[tag.len()..].trim_start_matches([' ', '\t', '\r', '\n']).starts_with("</");
            Ok((!empty).then(|| el.to_owned()))
        })?;
        x = tidy(&x, "extLst", "ext")?;
    }
    Ok((x != xml).then_some(x))
}

/// The source of a pivot cache definition (`<worksheetSource>`): its `sheet`, `ref` and `name` attributes.
pub(crate) fn pivot_source(xml: &str) -> Option<[Option<String>; 3]> {
    let mut found = None;
    each_element(xml, "worksheetSource", |el| {
        let tag = start_tag(el);
        let get = |n: &str| attr(tag, n).ok().flatten().map(|(v, _)| v);
        found = Some([get("sheet"), get("ref"), get("name")]);
        Ok(Some(el.to_owned()))
    })
    .ok()?;
    found
}

/// A defined name's formula after the change (`None`: unchanged). Names are read with no host cell: only references
/// qualified with the changed sheet move.
pub(crate) fn shift_name(formula: &str, sh: &LineShift, target: &str) -> Option<String> {
    let fs = FrameShift { sh: *sh, on_target: false, target };
    fs.formula(formula, (0, 0), (0, 0))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rows(at: u32, count: u32, insert: bool) -> LineShift {
        LineShift { cols: false, at, count, insert, band: None }
    }

    #[test]
    fn lists_and_formulas_move_on_the_target() {
        let fs = FrameShift { sh: rows(1, 2, true), on_target: true, target: "Plan1" };
        let xml = r#"<dimension ref="A1:C5"/><hyperlinks><hyperlink ref="B3" r:id="rId1"/></hyperlinks><conditionalFormatting sqref="A2:A5"><cfRule type="expression" priority="1"><formula>A2&gt;$C$1</formula></cfRule></conditionalFormatting><dataValidations count="1"><dataValidation type="list" sqref="C2"><formula1>$E$2:$E$9</formula1></dataValidation></dataValidations>"#;
        let out = shift_frame(xml, &fs).unwrap().unwrap();
        assert!(out.contains(r#"<dimension ref="A1:C7"/>"#), "{out}");
        assert!(out.contains(r#"<hyperlink ref="B5""#), "{out}");
        assert!(out.contains(r#"sqref="A4:A7""#), "{out}");
        // relative to the new top-left cell: still the cell itself and the fixed C1
        assert!(out.contains("<formula>A4&gt;$C$1</formula>"), "{out}");
        assert!(out.contains(r#"sqref="C4""#), "{out}");
        assert!(out.contains("<formula1>$E$4:$E$11</formula1>"), "{out}");
    }

    #[test]
    fn deleted_lists_go_with_their_empty_containers() {
        let fs = FrameShift { sh: rows(1, 1, false), on_target: true, target: "Plan1" };
        let xml = r#"<hyperlinks><hyperlink ref="A2" r:id="rId1"/></hyperlinks><dataValidations count="2"><dataValidation sqref="A2"/><dataValidation sqref="A3:A4"/></dataValidations>"#;
        let out = shift_frame(xml, &fs).unwrap().unwrap();
        assert!(!out.contains("hyperlink"), "{out}");
        assert!(out.contains(r#"<dataValidations count="1"><dataValidation sqref="A2:A3"/></dataValidations>"#), "{out}");
    }

    #[test]
    fn other_sheets_move_only_their_references_to_the_target() {
        let fs = FrameShift { sh: rows(0, 1, true), on_target: false, target: "Dados" };
        let xml = r#"<conditionalFormatting sqref="B2"><cfRule type="expression"><formula>Dados!$A$1&gt;B2</formula></cfRule></conditionalFormatting><extLst><ext><x14:sparklineGroups><x14:sparklineGroup><x14:sparklines><x14:sparkline><xm:f>Dados!A1:D1</xm:f><xm:sqref>E1</xm:sqref></x14:sparkline></x14:sparklines></x14:sparklineGroup></x14:sparklineGroups></ext></extLst>"#;
        let out = shift_frame(xml, &fs).unwrap().unwrap();
        assert!(out.contains("<formula>Dados!$A$2&gt;B2</formula>"), "{out}");
        assert!(out.contains("<xm:f>Dados!A2:D2</xm:f><xm:sqref>E1</xm:sqref>"), "{out}");
        assert!(shift_frame(r#"<conditionalFormatting sqref="B2"/>"#, &fs).unwrap().is_none());
    }

    #[test]
    fn names_move_with_their_sheet() {
        let sh = rows(0, 1, true);
        assert_eq!(shift_name("Plan1!$A$1:$B$4", &sh, "plan1").as_deref(), Some("Plan1!$A$2:$B$5"));
        assert_eq!(shift_name("'Outra'!$A$1", &sh, "Plan1"), None);
    }
}
