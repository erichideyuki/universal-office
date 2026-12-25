//! Package edits of the sheet tab commands (`session/tabs.rs`): Rename, Delete, Move, Hide/Unhide and Tab Color.
//!
//! They work on a saved package, as Insert › Sheet does: the workbook's `<sheets>`, its defined names (`localSheetId`)
//! and view, every formula of the package that names a sheet (cells, defined names, conditional formats, validations,
//! sparklines, hyperlink locations, charts, linked shapes and form controls), the pivot cache sources, and for a
//! deletion the parts that only the deleted sheet reached. The calculation chain names sheets by position, so a
//! deletion or a move drops it (Excel rebuilds it).

use std::collections::HashSet;

use uo_calc::sheets::{SheetEdit, edit_sheet_refs, rename_name_refs};
use uo_opc::Package;

use super::SaveError;
use super::lines::{attr, each_element, start_tag, unescape, with_attr};
use super::rx::Rx;
use super::text::{esc_attr, esc_text};

const WORKBOOK: &str = "xl/workbook.xml";
const WORKBOOK_RELS: &str = "xl/_rels/workbook.xml.rels";

fn text(pkg: &Package, name: &str) -> Result<Option<String>, SaveError> {
    Ok(pkg.find_text(name).map_err(SaveError::Opc)?.map(std::borrow::Cow::into_owned))
}

/// The tag with attribute `name` set to `value` (added before the end of the tag when absent) or removed (`None`).
fn set_attr(tag: &str, name: &str, value: Option<&str>) -> Result<String, SaveError> {
    let re = Rx::new(&format!(r#"\s{name}\s*=\s*(?:"[^"]*"|'[^']*')"#))?;
    if let Some(m) = re.find(tag, 0) {
        return Ok(match value {
            Some(v) => format!("{} {name}=\"{}\"{}", &tag[..m.start()], esc_attr(v), &tag[m.end()..]),
            None => format!("{}{}", &tag[..m.start()], &tag[m.end()..]),
        });
    }
    let Some(v) = value else { return Ok(tag.to_owned()) };
    let at = if tag.ends_with("/>") { tag.len() - 2 } else { tag.len() - 1 };
    Ok(format!("{} {name}=\"{}\"{}", &tag[..at], esc_attr(v), &tag[at..]))
}

/// The element with its start tag rewritten by `f`.
fn with_tag(el: &str, f: impl FnOnce(&str) -> Result<String, SaveError>) -> Result<String, SaveError> {
    let tag = start_tag(el);
    Ok(format!("{}{}", f(tag)?, &el[tag.len()..]))
}

/// The `r:id` (any prefix) of a start tag.
fn rel_id(tag: &str) -> Result<Option<String>, SaveError> {
    let re = Rx::new(r#"\s[A-Za-z_][\w.-]*:id\s*=\s*(?:"([^"]*)"|'([^']*)')"#)?;
    Ok(re.find(tag, 0).and_then(|m| m.group(1).or_else(|| m.group(2))).map(|r| unescape(&tag[r])))
}

/// A formula after the change (a leading `=` kept); `None`: unchanged. A text that cannot hold a needle is not parsed.
fn formula(text: &str, edit: &dyn Fn(&str) -> Option<String>, needles: &[String]) -> Option<String> {
    let low = text.to_lowercase();
    if !needles.iter().any(|n| low.contains(n.as_str())) {
        return None;
    }
    let (eq, body) = match text.strip_prefix('=') {
        Some(b) => ("=", b),
        None => ("", text),
    };
    edit(body).map(|t| format!("{eq}{t}"))
}

/// The names a formula must contain (lower case) for the change to touch it.
pub(crate) fn needles(edit: &SheetEdit<'_>) -> Vec<String> {
    let names: Vec<String> = match edit {
        SheetEdit::Rename { old, .. } => vec![old.to_lowercase()],
        SheetEdit::Delete { gone, tables, .. } => {
            std::iter::once(gone.to_lowercase()).chain(tables.iter().map(|t| t.to_lowercase())).collect()
        }
    };
    // a name with an apostrophe is written quoted in a formula, the apostrophe doubled ('Bob''s'!A1)
    let doubled: Vec<String> = names.iter().filter(|n| n.contains('\'')).map(|n| n.replace('\'', "''")).collect();
    names.into_iter().chain(doubled).collect()
}

/// Whether a part's raw text can hold a formula naming the sheet. A name with an XML special character can be
/// written with any entity, so such parts are always read.
fn may_name(low_xml: &str, needles: &[String]) -> bool {
    needles.iter().any(|n| n.contains(['&', '<', '>', '"', '\'']) || low_xml.contains(n.as_str()))
}

/// Every formula of a part's text after the change; `None`: nothing changed.
pub(crate) fn rewrite_part(xml: &str, edit: &SheetEdit<'_>) -> Result<Option<String>, SaveError> {
    rewrite_formulas(xml, &needles(edit), &|body| edit_sheet_refs(body, edit))
}

/// Every formula of a part's text through `edit` (the formula's text without `=` → the new text, `None`: kept),
/// skipping the parts and formulas that hold none of `needles` (lower case); `None`: nothing changed.
fn rewrite_formulas(xml: &str, needles: &[String], edit: &dyn Fn(&str) -> Option<String>) -> Result<Option<String>, SaveError> {
    if !may_name(&xml.to_lowercase(), needles) {
        return Ok(None);
    }
    let mut x = xml.to_owned();
    // tables: calculated columns and totals; legacy (VML) form controls: their linked cell and input range
    for name in
        ["f", "formula", "formula1", "formula2", "definedName", "calculatedColumnFormula", "totalsRowFormula", "FmlaLink", "FmlaRange"]
    {
        x = each_element(&x, name, |el| {
            let tag = start_tag(el);
            if tag.ends_with("/>") {
                return Ok(Some(el.to_owned()));
            }
            let Some(close) = el.rfind("</") else { return Ok(Some(el.to_owned())) };
            let inner = &el[tag.len()..close];
            if inner.contains('<') {
                return Ok(Some(el.to_owned()));
            }
            Ok(Some(match formula(&unescape(inner), edit, needles) {
                Some(t) => format!("{tag}{}{}", esc_text(&t), &el[close..]),
                None => el.to_owned(),
            }))
        })?;
    }
    for (name, attrs) in [("hyperlink", &["location"][..]), ("sp", &["textlink"][..]), ("formControlPr", &["fmlaLink", "fmlaRange"][..])] {
        x = each_element(&x, name, |el| {
            with_tag(el, |tag| {
                let mut t = tag.to_owned();
                for a in attrs {
                    if let Some((v, r)) = attr(&t, a)?
                        && let Some(n) = formula(&v, edit, needles)
                    {
                        t = with_attr(&t, r, &n);
                    }
                }
                Ok(t)
            })
            .map(Some)
        })?;
    }
    Ok((x != xml).then_some(x))
}

/// The parts whose formulas can name a sheet.
fn formula_parts(pkg: &Package) -> Vec<String> {
    pkg.part_names()
        .filter(|n| {
            let l = n.to_ascii_lowercase();
            !l.contains("/_rels/")
                && (l.ends_with(".xml")
                    && ["xl/worksheets/", "xl/charts/", "xl/drawings/", "xl/ctrlprops/", "xl/chartsheets/", "xl/tables/"]
                        .iter()
                        .any(|d| l.starts_with(d))
                    || l.ends_with(".vml") && l.starts_with("xl/drawings/"))
        })
        .map(str::to_owned)
        .collect()
}

/// The pivot cache definitions of the package.
fn pivot_caches(pkg: &Package) -> Vec<String> {
    pkg.part_names().filter(|n| n.to_ascii_lowercase().starts_with("xl/pivotcache/pivotcachedefinition")).map(str::to_owned).collect()
}

/// Whether a pivot cache takes its data from the sheet: `<worksheetSource sheet>`, or a `name` that is one of the
/// sheet's `tables` or a defined name whose formula names the sheet.
pub(crate) fn pivot_uses(pkg: &Package, sheet: &str, tables: &[String]) -> Result<bool, SaveError> {
    let caches = pivot_caches(pkg);
    if caches.is_empty() {
        return Ok(false);
    }
    let low = sheet.to_lowercase();
    let mut named: HashSet<String> = tables.iter().map(|t| t.to_lowercase()).collect();
    if let Some(wb) = text(pkg, WORKBOOK)? {
        let needles = needles(&SheetEdit::Rename { old: sheet, new: sheet });
        each_element(&wb, "definedName", |el| {
            let tag = start_tag(el);
            if let (Some((n, _)), Some(close)) = (attr(tag, "name")?, el.rfind("</"))
                && close >= tag.len()
            {
                let f = unescape(&el[tag.len()..close]).to_lowercase();
                if needles.iter().any(|x| f.contains(x.as_str())) {
                    named.insert(n.to_lowercase());
                }
            }
            Ok(Some(el.to_owned()))
        })?;
    }
    for p in caches {
        let Some(x) = text(pkg, &p)? else { continue };
        match super::lines::pivot_source(&x) {
            Some([Some(s), _, _]) if s.to_lowercase() == low => return Ok(true),
            Some([None, _, Some(n)]) if named.contains(&n.to_lowercase()) => return Ok(true),
            _ => {}
        }
    }
    Ok(false)
}

/// Whether the workbook structure is protected (`<workbookProtection lockStructure>`).
pub(crate) fn structure_locked(pkg: &Package) -> Result<bool, SaveError> {
    let Some(wb) = text(pkg, WORKBOOK)? else { return Ok(false) };
    let mut locked = false;
    each_element(&wb, "workbookProtection", |el| {
        locked |= matches!(attr(start_tag(el), "lockStructure")?.map(|v| v.0).as_deref(), Some("1" | "true"));
        Ok(Some(el.to_owned()))
    })?;
    Ok(locked)
}

/// Every formula part and the workbook's defined names after the change.
fn rewrite_all(pkg: &mut Package, edit: &SheetEdit<'_>) -> Result<(), SaveError> {
    let mut parts = formula_parts(pkg);
    parts.push(WORKBOOK.to_owned());
    for p in parts {
        let Some(x) = text(pkg, &p)? else { continue };
        if let Some(n) = rewrite_part(&x, edit)? {
            pkg.set_part_text(p, n);
        }
    }
    Ok(())
}

/// The workbook's `<sheet>` elements rewritten by `f(position, element)` (`None`: removed).
fn each_sheet(wb: &str, mut f: impl FnMut(usize, &str) -> Result<Option<String>, SaveError>) -> Result<String, SaveError> {
    let mut k = 0;
    each_element(wb, "sheets", |block| {
        let tag = start_tag(block);
        if tag.ends_with("/>") {
            return Ok(Some(block.to_owned()));
        }
        let inner = each_element(&block[tag.len()..], "sheet", |el| {
            let r = f(k, el);
            k += 1;
            r
        })?;
        Ok(Some(format!("{tag}{inner}")))
    })
}

/// The defined names' `localSheetId` through `map` (old position → new; `None`: the name goes).
fn map_local_names(wb: &str, map: impl Fn(usize) -> Option<usize>) -> Result<String, SaveError> {
    let wb = each_element(wb, "definedName", |el| {
        let tag = start_tag(el);
        let Some((v, _)) = attr(tag, "localSheetId")? else { return Ok(Some(el.to_owned())) };
        let Ok(i) = v.parse::<usize>() else { return Ok(Some(el.to_owned())) };
        match map(i) {
            None => Ok(None),
            Some(j) if j == i => Ok(Some(el.to_owned())),
            Some(j) => with_tag(el, |t| set_attr(t, "localSheetId", Some(&j.to_string()))).map(Some),
        }
    })?;
    // a `<definedNames>` left empty goes (it needs a child)
    let child = Rx::new(r"<(?:[A-Za-z_][\w.-]*:)?definedName(?=[\s/>])")?;
    each_element(&wb, "definedNames", |el| {
        let tag = start_tag(el);
        let empty = !tag.ends_with("/>") && child.find(&el[tag.len()..], 0).is_none();
        Ok((!empty).then(|| el.to_owned()))
    })
}

/// The first `<workbookView>`'s `activeTab` and `firstSheet`.
fn set_active(wb: &str, active: usize) -> Result<String, SaveError> {
    let mut first = true;
    each_element(wb, "workbookView", |el| {
        if !std::mem::take(&mut first) {
            return Ok(Some(el.to_owned()));
        }
        with_tag(el, |t| {
            let t = set_attr(t, "activeTab", (active > 0).then(|| active.to_string()).as_deref())?;
            set_attr(&t, "firstSheet", None)
        })
        .map(Some)
    })
}

/// The sheet parts in `<sheets>` order (`None`: a sheet whose relationship does not resolve).
fn sheet_parts(pkg: &Package) -> Result<Vec<Option<String>>, SaveError> {
    let wb = workbook(pkg)?;
    let rels = text(pkg, WORKBOOK_RELS)?.unwrap_or_default();
    let mut targets: Vec<(String, String)> = Vec::new();
    each_element(&rels, "Relationship", |el| {
        let tag = start_tag(el);
        if let (Some((id, _)), Some((t, _))) = (attr(tag, "Id")?, attr(tag, "Target")?) {
            targets.push((id, t));
        }
        Ok(Some(el.to_owned()))
    })?;
    let mut out = Vec::new();
    each_sheet(&wb, |_, el| {
        let id = rel_id(start_tag(el))?;
        let t = id.and_then(|id| targets.iter().find(|(i, _)| *i == id).map(|(_, t)| t.clone()));
        out.push(t.and_then(|t| pkg.resolve_target(WORKBOOK, &t).map(str::to_owned)));
        Ok(Some(el.to_owned()))
    })?;
    Ok(out)
}

/// Shows the sheet at `active`: the workbook view's `activeTab`, and `tabSelected` on that sheet's view alone (a
/// `tabSelected` left on another sheet opens the two grouped in Excel).
pub(crate) fn select(pkg: &mut Package, active: usize) -> Result<(), SaveError> {
    let wb = workbook(pkg)?;
    let out = set_active(&wb, active)?;
    if out != wb {
        pkg.set_part_text(WORKBOOK, out);
    }
    for (k, part) in sheet_parts(pkg)?.into_iter().enumerate() {
        let Some(part) = part else { continue };
        let Some(x) = text(pkg, &part)? else { continue };
        let out = each_element(&x, "sheetView", |el| {
            // only the views of the first workbook window
            if attr(start_tag(el), "workbookViewId")?.is_some_and(|v| v.0 != "0") {
                return Ok(Some(el.to_owned()));
            }
            with_tag(el, |t| set_attr(t, "tabSelected", (k == active).then_some("1"))).map(Some)
        })?;
        if out != x {
            pkg.set_part_text(part, out);
        }
    }
    Ok(())
}

/// The workbook relationships without `ids` and without the calculation chain.
fn drop_rels(pkg: &mut Package, ids: &[String], calc_chain: bool) -> Result<(), SaveError> {
    let Some(rels) = text(pkg, WORKBOOK_RELS)? else { return Ok(()) };
    let out = each_element(&rels, "Relationship", |el| {
        let tag = start_tag(el);
        let id = attr(tag, "Id")?.map(|v| v.0).unwrap_or_default();
        let ty = attr(tag, "Type")?.map(|v| v.0).unwrap_or_default();
        Ok((!(ids.contains(&id) || calc_chain && ty.ends_with("/calcChain"))).then(|| el.to_owned()))
    })?;
    if out != rels {
        pkg.set_part_text(WORKBOOK_RELS, out);
    }
    Ok(())
}

/// The parts reached from the package root through internal relationships.
fn reachable(pkg: &Package) -> Result<HashSet<String>, SaveError> {
    let mut seen: HashSet<String> = HashSet::new();
    let mut queue: Vec<String> = vec![String::new()];
    while let Some(src) = queue.pop() {
        let rels_name = if src.is_empty() { "_rels/.rels".to_owned() } else { uo_opc::rels::rels_part_for(&src) };
        let Some(rels) = text(pkg, &rels_name)? else { continue };
        each_element(&rels, "Relationship", |el| {
            let tag = start_tag(el);
            if attr(tag, "TargetMode")?.is_some_and(|v| v.0 == "External") {
                return Ok(Some(el.to_owned()));
            }
            if let Some((t, _)) = attr(tag, "Target")?
                && let Some(name) = pkg.resolve_target(&src, &t)
                && seen.insert(name.to_owned())
            {
                queue.push(name.to_owned());
            }
            Ok(Some(el.to_owned()))
        })?;
    }
    Ok(seen)
}

/// Removes the parts reachable in `before` and no longer reachable, with their relationships and content types.
fn collect_garbage(pkg: &mut Package, before: &HashSet<String>) -> Result<(), SaveError> {
    let after = reachable(pkg)?;
    let gone: Vec<String> = before.iter().filter(|p| !after.contains(*p)).cloned().collect();
    if gone.is_empty() {
        return Ok(());
    }
    for p in &gone {
        pkg.remove_part(p);
        let rels = uo_opc::rels::rels_part_for(p);
        if let Some(r) = pkg.find_name(&rels).map(str::to_owned) {
            pkg.remove_part(&r);
        }
    }
    if let Some(ct) = text(pkg, "[Content_Types].xml")? {
        let low: HashSet<String> = gone.iter().map(|p| format!("/{}", p.to_lowercase())).collect();
        let out = each_element(&ct, "Override", |el| {
            let name = attr(start_tag(el), "PartName")?.map(|v| v.0.to_lowercase()).unwrap_or_default();
            Ok((!low.contains(&name)).then(|| el.to_owned()))
        })?;
        if out != ct {
            pkg.set_part_text("[Content_Types].xml", out);
        }
    }
    Ok(())
}

fn workbook(pkg: &Package) -> Result<String, SaveError> {
    text(pkg, WORKBOOK)?.ok_or(SaveError::Frame("workbook.xml missing"))
}

/// Rename: the sheet at workbook position `pos` takes `new`; the formulas and pivot sources follow.
pub(crate) fn rename(pkg: &mut Package, pos: usize, old: &str, new: &str) -> Result<(), SaveError> {
    let edit = SheetEdit::Rename { old, new };
    rewrite_all(pkg, &edit)?;
    let wb = workbook(pkg)?;
    let wb = each_sheet(
        &wb,
        |k, el| if k == pos { with_tag(el, |t| set_attr(t, "name", Some(new))).map(Some) } else { Ok(Some(el.to_owned())) },
    )?;
    pkg.set_part_text(WORKBOOK, wb);
    for p in pivot_caches(pkg) {
        let Some(x) = text(pkg, &p)? else { continue };
        if let Some(n) =
            super::lines::map_attr(&x, "worksheetSource", "sheet", |v| (v.to_lowercase() == old.to_lowercase()).then(|| new.to_owned()))?
        {
            pkg.set_part_text(p, n);
        }
    }
    Ok(())
}

/// The Name Manager's rename: the `<definedName>` `old` of scope `local` (a workbook position, `None`: the workbook)
/// takes the name `new` and the formula `refers` (file text, no `=`), and every use of it follows: in cells,
/// conditional formats, validations, charts, tables, hyperlinks, controls and the other names. A bare use means the
/// name of its sheet's scope first (`hosts`: each worksheet part and its sheet's name; a name's own scope for a
/// name's formula), a qualified one (`Plan1!Taxa`) that sheet's; `sheets` are the sheet names by workbook position.
pub(crate) fn rename_name(
    pkg: &mut Package,
    old: &str,
    new: &str,
    local: Option<usize>,
    refers: &str,
    hosts: &[(String, String)],
    sheets: &[String],
) -> Result<(), SaveError> {
    let eq = |a: &str, b: &str| a.to_lowercase() == b.to_lowercase();
    let wb = workbook(pkg)?;
    // the sheets with a local name spelled as `old` (a bare use there means theirs)
    let mut shadowed: Vec<usize> = Vec::new();
    each_element(&wb, "definedName", |el| {
        let tag = start_tag(el);
        if let (Some((n, _)), Some((l, _))) = (attr(tag, "name")?, attr(tag, "localSheetId")?)
            && eq(&n, old)
            && let Ok(i) = l.parse::<usize>()
            && Some(i) != local
        {
            shadowed.push(i);
        }
        Ok(Some(el.to_owned()))
    })?;
    let means = |host: Option<&str>, q: Option<&str>| -> bool {
        let target = q.or(host);
        match local {
            Some(l) => target.is_some_and(|t| sheets.get(l).is_some_and(|s| eq(s, t))),
            None => target.is_none_or(|t| !shadowed.iter().any(|&i| sheets.get(i).is_some_and(|s| eq(s, t)))),
        }
    };
    let needles = vec![old.to_lowercase()];
    let owners = owners(pkg, hosts)?;
    for p in formula_parts(pkg) {
        let Some(x) = text(pkg, &p)? else { continue };
        // a part one sheet reaches (its table, drawing, chart, control) reads names as that sheet does
        let host = owners.iter().find(|(part, _)| part.eq_ignore_ascii_case(&p)).and_then(|(_, s)| s.as_deref());
        let edit = |body: &str| rename_name_refs(body, old, new, &|q| means(host, q));
        if let Some(n) = rewrite_formulas(&x, &needles, &edit)? {
            pkg.set_part_text(p, n);
        }
    }
    let wb = each_element(&wb, "definedName", |el| {
        let tag = start_tag(el);
        let Some(close) = el.rfind("</").filter(|c| *c >= tag.len()) else { return Ok(Some(el.to_owned())) };
        let scope = attr(tag, "localSheetId")?.and_then(|(l, _)| l.parse::<usize>().ok());
        let name = attr(tag, "name")?.map(|(n, _)| n).unwrap_or_default();
        if eq(&name, old) && scope == local {
            let t = set_attr(tag, "name", Some(new))?;
            return Ok(Some(format!("{t}{}{}", esc_text(refers), &el[close..])));
        }
        let host = scope.and_then(|i| sheets.get(i)).map(String::as_str);
        let edit = |body: &str| rename_name_refs(body, old, new, &|q| means(host, q));
        Ok(Some(match formula(&unescape(&el[tag.len()..close]), &edit, &needles) {
            Some(f) => format!("{tag}{}{}", esc_text(&f), &el[close..]),
            None => el.to_owned(),
        }))
    })?;
    pkg.set_part_text(WORKBOOK, wb);
    // a pivot cache that reads a workbook name
    if local.is_none() {
        for p in pivot_caches(pkg) {
            let Some(x) = text(pkg, &p)? else { continue };
            if let Some(n) = super::lines::map_attr(&x, "worksheetSource", "name", |v| eq(v, old).then(|| new.to_owned()))? {
                pkg.set_part_text(p, n);
            }
        }
    }
    Ok(())
}

/// Each worksheet part of `hosts` (part, sheet name) and the parts it reaches through relationships (tables, drawings,
/// charts, controls), with the sheet they belong to; `None` for a part two sheets reach.
fn owners(pkg: &Package, hosts: &[(String, String)]) -> Result<Vec<(String, Option<String>)>, SaveError> {
    let mut out: Vec<(String, Option<String>)> = Vec::new();
    for (part, sheet) in hosts {
        let mut seen: HashSet<String> = HashSet::new();
        let mut queue = vec![part.clone()];
        while let Some(src) = queue.pop() {
            if !seen.insert(src.to_ascii_lowercase()) {
                continue;
            }
            match out.iter_mut().find(|(p, _)| p.eq_ignore_ascii_case(&src)) {
                Some(slot) => {
                    if slot.1.as_deref() != Some(sheet.as_str()) {
                        slot.1 = None;
                    }
                }
                None => out.push((src.clone(), Some(sheet.clone()))),
            }
            let Some(rels) = text(pkg, &uo_opc::rels::rels_part_for(&src))? else { continue };
            each_element(&rels, "Relationship", |el| {
                let tag = start_tag(el);
                if attr(tag, "TargetMode")?.is_some_and(|v| v.0 == "External") {
                    return Ok(Some(el.to_owned()));
                }
                if let Some((t, _)) = attr(tag, "Target")?
                    && let Some(name) = pkg.resolve_target(&src, &t)
                    && !name.to_ascii_lowercase().starts_with("xl/worksheets/")
                {
                    queue.push(name.to_owned());
                }
                Ok(Some(el.to_owned()))
            })?;
        }
    }
    Ok(out)
}

/// Delete: the sheet at workbook position `pos` goes with the parts only it reached; references to it become `#REF!`.
/// `order` is every sheet name in tab order, `tables` the names of its tables, `active` the position (after the
/// deletion) of the sheet shown next.
pub(crate) fn delete(pkg: &mut Package, pos: usize, order: &[String], tables: &[String], active: usize) -> Result<(), SaveError> {
    let before = reachable(pkg)?;
    let edit = SheetEdit::Delete { gone: &order[pos], order, tables };
    rewrite_all(pkg, &edit)?;
    let wb = workbook(pkg)?;
    let mut rid = None;
    let wb = each_sheet(&wb, |k, el| {
        if k == pos {
            rid = rel_id(start_tag(el))?;
            return Ok(None);
        }
        Ok(Some(el.to_owned()))
    })?;
    let wb = map_local_names(&wb, |i| match i.cmp(&pos) {
        std::cmp::Ordering::Less => Some(i),
        std::cmp::Ordering::Equal => None,
        std::cmp::Ordering::Greater => Some(i - 1),
    })?;
    let wb = set_active(&wb, active)?;
    pkg.set_part_text(WORKBOOK, wb);
    drop_rels(pkg, &rid.into_iter().collect::<Vec<_>>(), true)?;
    collect_garbage(pkg, &before)
}

/// Move: the sheet at workbook position `from` goes to position `to` (positions after the move); `active` likewise.
pub(crate) fn move_to(pkg: &mut Package, from: usize, to: usize, active: usize) -> Result<(), SaveError> {
    let before = reachable(pkg)?;
    let wb = workbook(pkg)?;
    let mut els: Vec<String> = Vec::new();
    each_sheet(&wb, |_, el| {
        els.push(el.to_owned());
        Ok(Some(el.to_owned()))
    })?;
    let n = els.len();
    if from >= n || to >= n {
        return Ok(());
    }
    let el = els.remove(from);
    els.insert(to, el);
    let mut it = els.into_iter();
    let wb = each_sheet(&wb, |_, _| Ok(it.next()))?;
    // old position → new
    let map = |i: usize| -> usize {
        if i == from {
            to
        } else if from < to && i > from && i <= to {
            i - 1
        } else if to < from && i >= to && i < from {
            i + 1
        } else {
            i
        }
    };
    let wb = map_local_names(&wb, |i| Some(map(i)))?;
    let wb = set_active(&wb, active)?;
    pkg.set_part_text(WORKBOOK, wb);
    drop_rels(pkg, &[], true)?;
    collect_garbage(pkg, &before)
}

/// Hide (`state="hidden"`) or show the sheet at `pos`; `active` is the sheet shown after. A hidden sheet loses its
/// tab selection.
pub(crate) fn set_hidden(pkg: &mut Package, pos: usize, hidden: bool, part: Option<&str>, active: usize) -> Result<(), SaveError> {
    let wb = workbook(pkg)?;
    let wb = each_sheet(&wb, |k, el| {
        if k == pos { with_tag(el, |t| set_attr(t, "state", hidden.then_some("hidden"))).map(Some) } else { Ok(Some(el.to_owned())) }
    })?;
    pkg.set_part_text(WORKBOOK, set_active(&wb, active)?);
    if hidden
        && let Some(p) = part
        && let Some(x) = text(pkg, p)?
    {
        let out = each_element(&x, "sheetView", |el| with_tag(el, |t| set_attr(t, "tabSelected", None)).map(Some))?;
        if out != x {
            pkg.set_part_text(p, out);
        }
    }
    Ok(())
}

/// The tab color of a worksheet part (`<sheetPr><tabColor/>`): `rgb` as `RRGGBB`, or none.
pub(crate) fn set_tab_color(xml: &str, rgb: Option<&str>) -> Result<String, SaveError> {
    let Some(root) = Rx::new(r"<((?:[A-Za-z_][\w.-]*:)?)worksheet(?=[\s/>])[^>]*>")?.find(xml, 0) else { return Ok(xml.to_owned()) };
    let p = root.group(1).map_or(String::new(), |r| xml[r].to_owned());
    let color = rgb.map(|c| format!("<{p}tabColor rgb=\"FF{}\"/>", c.trim_start_matches('#').to_ascii_uppercase()));
    let mut found = false;
    let out = each_element(xml, "sheetPr", |el| {
        found = true;
        let tag = start_tag(el);
        let body = if tag.ends_with("/>") { "" } else { &el[tag.len()..el.rfind("</").unwrap_or(el.len())] };
        let body = each_element(body, "tabColor", |_| Ok(None))?;
        let open = tag.strip_suffix("/>").map_or_else(|| tag.to_owned(), |t| format!("{}>", t.trim_end_matches(' ')));
        let inner = format!("{}{body}", color.as_deref().unwrap_or(""));
        if inner.is_empty() && !open.contains('=') {
            return Ok(None);
        }
        Ok(Some(if inner.is_empty() { format!("{}/>", &open[..open.len() - 1]) } else { format!("{open}{inner}</{p}sheetPr>") }))
    })?;
    if found {
        return Ok(out);
    }
    let Some(c) = color else { return Ok(xml.to_owned()) };
    Ok(format!("{}<{p}sheetPr>{c}</{p}sheetPr>{}", &xml[..root.end()], &xml[root.end()..]))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tab_color_goes_first_in_sheet_pr() {
        let ws = r#"<worksheet xmlns="m"><dimension ref="A1"/></worksheet>"#;
        let a = set_tab_color(ws, Some("#ff0000")).unwrap();
        assert_eq!(a, r#"<worksheet xmlns="m"><sheetPr><tabColor rgb="FFFF0000"/></sheetPr><dimension ref="A1"/></worksheet>"#);
        let b = set_tab_color(&a, Some("00b050")).unwrap();
        assert!(b.contains(r#"<sheetPr><tabColor rgb="FF00B050"/></sheetPr>"#), "{b}");
        assert_eq!(set_tab_color(&b, None).unwrap(), ws);
        let c = set_tab_color(r#"<x:worksheet><x:sheetPr codeName="S"><x:outlinePr/></x:sheetPr></x:worksheet>"#, Some("0000FF")).unwrap();
        assert!(c.contains(r#"<x:sheetPr codeName="S"><x:tabColor rgb="FF0000FF"/><x:outlinePr/></x:sheetPr>"#), "{c}");
        let d = set_tab_color(r#"<worksheet><sheetPr codeName="S"/></worksheet>"#, Some("123456")).unwrap();
        assert!(d.contains(r#"<sheetPr codeName="S"><tabColor rgb="FF123456"/></sheetPr>"#), "{d}");
        assert!(set_tab_color(&d, None).unwrap().contains(r#"<sheetPr codeName="S"/>"#));
    }

    #[test]
    fn formulas_of_a_part_follow_a_rename() {
        let x = r#"<c r="A1"><f>Plan2!A1&amp;"x"</f><v>1</v></c><c r="A2"><f t="shared" si="0"/></c><conditionalFormatting sqref="A1"><cfRule><formula>Plan2!$B$1&gt;0</formula></cfRule></conditionalFormatting><hyperlink ref="A1" location="Plan2!C3"/><c:f>'Plan2'!$A$1:$A$3</c:f>"#;
        let out = rewrite_part(x, &SheetEdit::Rename { old: "Plan2", new: "Dados 2026" }).unwrap().unwrap();
        assert!(out.contains(r#"<f>'Dados 2026'!A1&amp;"x"</f>"#), "{out}");
        assert!(out.contains("<formula>'Dados 2026'!$B$1&gt;0</formula>"), "{out}");
        assert!(out.contains(r#"location="'Dados 2026'!C3""#), "{out}");
        assert!(out.contains("<c:f>'Dados 2026'!$A$1:$A$3</c:f>"), "{out}");
        assert!(out.contains(r#"<f t="shared" si="0"/>"#), "{out}");
        assert_eq!(rewrite_part(x, &SheetEdit::Rename { old: "Outra", new: "X" }).unwrap(), None);
    }

    #[test]
    fn a_renamed_name_follows_in_the_parts_of_its_sheet_and_in_pivot_caches() {
        use uo_opc::package::{CaseFold, OpenOptions};
        let book = || {
            let rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
            let parts: Vec<(String, Vec<u8>)> = [
                (
                    "xl/workbook.xml",
                    r#"<workbook><sheets><sheet name="Jan" sheetId="1"/><sheet name="Fev" sheetId="2"/></sheets><definedNames><definedName name="Total" localSheetId="1">Fev!$A$3</definedName><definedName name="Total">Fev!$A$1</definedName></definedNames></workbook>"#.to_owned(),
                ),
                ("xl/worksheets/sheet1.xml", "<worksheet><sheetData><row r=\"1\"><c r=\"A1\"><f>Total+1</f></c></row></sheetData></worksheet>".to_owned()),
                ("xl/worksheets/sheet2.xml", "<worksheet><sheetData><row r=\"1\"><c r=\"A1\"><f>Total+1</f></c></row></sheetData></worksheet>".to_owned()),
                (
                    "xl/worksheets/_rels/sheet2.xml.rels",
                    format!(r#"<Relationships><Relationship Id="rId1" Type="{rel}/table" Target="../tables/table1.xml"/></Relationships>"#),
                ),
                ("xl/tables/table1.xml", "<table><tableColumns><tableColumn id=\"1\" name=\"X\"><calculatedColumnFormula>Total*2</calculatedColumnFormula></tableColumn></tableColumns></table>".to_owned()),
                ("xl/pivotCache/pivotCacheDefinition1.xml", r#"<pivotCacheDefinition><cacheSource type="worksheet"><worksheetSource name="Total"/></cacheSource></pivotCacheDefinition>"#.to_owned()),
            ]
            .into_iter()
            .map(|(n, x)| (n.to_owned(), x.into_bytes()))
            .collect();
            Package::from_parts(parts, &uo_opc::Limits::DEFAULT, &OpenOptions { case_fold: CaseFold::Ascii, ..OpenOptions::default() })
        };
        let hosts =
            vec![("xl/worksheets/sheet1.xml".to_owned(), "Jan".to_owned()), ("xl/worksheets/sheet2.xml".to_owned(), "Fev".to_owned())];
        let sheets = vec!["Jan".to_owned(), "Fev".to_owned()];
        let part = |p: &Package, n: &str| text(p, n).unwrap().unwrap();
        // Fev's own Total: Fev's cells and its table follow, Jan and the pivot cache keep the workbook's
        let mut p = book();
        rename_name(&mut p, "Total", "Soma", Some(1), "Fev!$A$3", &hosts, &sheets).unwrap();
        assert!(part(&p, "xl/worksheets/sheet2.xml").contains("<f>Soma+1</f>"));
        assert!(part(&p, "xl/tables/table1.xml").contains("Soma*2"));
        assert!(part(&p, "xl/worksheets/sheet1.xml").contains("<f>Total+1</f>"));
        assert!(part(&p, "xl/pivotCache/pivotCacheDefinition1.xml").contains(r#"name="Total""#));
        // the workbook's Total: Jan and the pivot cache follow, Fev and its table keep their own
        let mut p = book();
        rename_name(&mut p, "Total", "Meta", None, "Fev!$A$1", &hosts, &sheets).unwrap();
        assert!(part(&p, "xl/worksheets/sheet1.xml").contains("<f>Meta+1</f>"));
        assert!(part(&p, "xl/worksheets/sheet2.xml").contains("<f>Total+1</f>"));
        assert!(part(&p, "xl/tables/table1.xml").contains("Total*2"));
        assert!(part(&p, "xl/pivotCache/pivotCacheDefinition1.xml").contains(r#"name="Meta""#));
        let wb = part(&p, "xl/workbook.xml");
        assert!(wb.contains(r#"<definedName name="Meta">Fev!$A$1</definedName>"#), "{wb}");
    }

    #[test]
    fn local_names_follow_the_sheets() {
        let wb = r#"<definedNames><definedName name="a" localSheetId="0">1</definedName><definedName name="b" localSheetId="2">2</definedName></definedNames>"#;
        let out = map_local_names(wb, |i| (i != 0).then(|| i - 1)).unwrap();
        assert_eq!(out, r#"<definedNames><definedName name="b" localSheetId="1">2</definedName></definedNames>"#);
        assert_eq!(
            map_local_names(r#"<x/><definedNames><definedName name="a" localSheetId="0">1</definedName></definedNames>"#, |_| None)
                .unwrap(),
            "<x/>"
        );
    }
}
