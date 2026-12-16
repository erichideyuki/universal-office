//! The sheet names in a formula when a sheet is renamed or deleted (Excel's Rename Sheet and Delete Sheet).
//!
//! Rename: every reference qualified with the old name (`Old!A1`, `'Old'!A1:B2`, `Old!Name`, either end of a 3-D
//! reference) takes the new name, quoted as the printer needs. Delete: a reference to the deleted sheet becomes
//! `#REF!`; a 3-D reference whose first or last sheet goes ends at the next sheet inward (Excel's rule), and becomes
//! `#REF!` only when it spanned that one sheet; a structured reference to a table of the deleted sheet becomes `#REF!`.
//! External references and text (INDIRECT, HYPERLINK) are left as they are, as Excel does. Moving a sheet changes no
//! formula.
//!
//! [`rename_name_refs`] does the same for a defined name renamed in the Name Manager: every use of the name that
//! means it (the caller says which, by the sheet the use is qualified with) takes the new name.

use crate::ast::{Ast, FnName, Node, NodeId, SheetSpec};
use crate::parse::{ParseOptions, parse_formula};
use crate::print::{PrintOptions, print_formula};
use crate::strings::{JsStr, JsString};
use crate::value::ErrorCode;

/// One change of the workbook's sheets.
#[derive(Clone, Copy, Debug)]
pub enum SheetEdit<'a> {
    /// Sheet `old` is now called `new`.
    Rename {
        /// The name before.
        old: &'a str,
        /// The name after.
        new: &'a str,
    },
    /// Sheet `gone` is deleted.
    Delete {
        /// Its name.
        gone: &'a str,
        /// Every sheet in tab order before the deletion (the ends of 3-D references move inside it).
        order: &'a [String],
        /// The tables of the deleted sheet.
        tables: &'a [String],
    },
}

/// Sheet names compare as Excel does: case ignored.
fn same(a: JsStr<'_>, b: &str) -> bool {
    let a: String = char::decode_utf16(a.units()).map(|c| c.unwrap_or('\u{FFFD}')).collect();
    a.to_lowercase() == b.to_lowercase()
}

/// The formula `text` (canonical file text, no `=`) after the change; `None` when no reference changed or the text
/// does not parse (kept as it is).
#[must_use]
pub fn edit_sheet_refs(text: &str, edit: &SheetEdit<'_>) -> Option<String> {
    let js = JsString::from_str_js(text);
    let mut ast = Ast::new();
    let root = parse_formula(&mut ast, js.as_js(), &ParseOptions::default()).ok()?;
    let mut nodes: Vec<(NodeId, Node)> = Vec::new();
    ast.walk(root, |id, n| {
        if matches!(n, Node::Cell { .. } | Node::Area { .. } | Node::Name { .. } | Node::RefErr { .. } | Node::Table { .. }) {
            nodes.push((id, *n));
        }
    });
    let mut hit = false;
    let mut done_specs: Vec<u32> = Vec::new();
    for (id, n) in nodes {
        if let Node::Table { table, .. } = n {
            if let SheetEdit::Delete { tables, .. } = edit
                && tables.iter().any(|t| same(ast.str(table), t))
            {
                ast.set_node(id, Node::Err(ErrorCode::Ref));
                hit = true;
            }
            continue;
        }
        let sheet = match n {
            Node::Cell { sheet, .. } | Node::Area { sheet, .. } | Node::Name { sheet, .. } | Node::RefErr { sheet } => sheet,
            _ => continue,
        };
        let Some(spec) = ast.spec(sheet).copied() else { continue };
        if spec.ext.is_some() {
            continue;
        }
        match *edit {
            SheetEdit::Rename { old, new } => {
                if done_specs.contains(&sheet) {
                    continue;
                }
                let mut s = spec;
                if same(ast.str(spec.sheet), old) {
                    s.sheet = ast.intern(JsString::from_str_js(new).as_js());
                }
                if let Some(s2) = spec.sheet2
                    && same(ast.str(s2), old)
                {
                    s.sheet2 = Some(ast.intern(JsString::from_str_js(new).as_js()));
                }
                if s != spec {
                    ast.set_spec(sheet, s);
                    done_specs.push(sheet);
                    hit = true;
                }
            }
            SheetEdit::Delete { gone, order, .. } => {
                let Some(s2) = spec.sheet2 else {
                    if same(ast.str(spec.sheet), gone) {
                        ast.set_node(id, Node::Err(ErrorCode::Ref));
                        hit = true;
                    }
                    continue;
                };
                if done_specs.contains(&sheet) {
                    continue;
                }
                let pos = |x: JsStr<'_>| order.iter().position(|o| same(x, o));
                let (Some(p1), Some(p2)) = (pos(ast.str(spec.sheet)), pos(ast.str(s2))) else { continue };
                let (mut lo, mut hi) = (p1.min(p2), p1.max(p2));
                let Some(g) = order.iter().position(|o| o.to_lowercase() == gone.to_lowercase()) else { continue };
                if g < lo || g > hi {
                    continue;
                }
                if lo == hi {
                    ast.set_node(id, Node::Err(ErrorCode::Ref));
                    hit = true;
                    continue;
                }
                if g == lo {
                    lo += 1;
                } else if g == hi {
                    hi -= 1;
                } else {
                    // a sheet inside the span: the reference keeps its ends
                    continue;
                }
                let first = ast.intern(JsString::from_str_js(&order[lo]).as_js());
                let last = (hi > lo).then(|| ast.intern(JsString::from_str_js(&order[hi]).as_js()));
                ast.set_spec(sheet, SheetSpec { sheet: first, sheet2: last, ext: None });
                done_specs.push(sheet);
                hit = true;
            }
        }
    }
    if !hit {
        return None;
    }
    let out = print_formula(&ast, root, &PrintOptions { row: 0, col: 0, r1c1: false, ui: false });
    let out = out.as_js().to_string_lossy();
    (out != text).then_some(out)
}

/// The formula `text` (canonical file text, no `=`) with the defined name `old` renamed `new`; `None` when no use
/// changed or the text does not parse. `means(qualifier)` says whether a use of the name means the renamed one: the
/// qualifier is the sheet the use is written with (`Plan1!Total`), `Some("")` for the workbook's own (`[0]!Total`,
/// as charts write it), `None` for a bare `Total`. A call of a name that holds a LAMBDA (`Total(2)`) is a bare use.
/// LET and LAMBDA parameters, functions used as values, other external references and text are left as they are.
#[must_use]
pub fn rename_name_refs(text: &str, old: &str, new: &str, means: &dyn Fn(Option<&str>) -> bool) -> Option<String> {
    let js = JsString::from_str_js(text);
    let mut ast = Ast::new();
    let root = parse_formula(&mut ast, js.as_js(), &ParseOptions::default()).ok()?;
    let mut uses: Vec<(NodeId, u32, u8)> = Vec::new();
    let mut calls: Vec<NodeId> = Vec::new();
    ast.walk(root, |id, n| match *n {
        Node::Name { name, sheet, flags, .. } if flags == 0 && same(ast.str(name), old) => uses.push((id, sheet, flags)),
        Node::Fn { name: FnName::Other(s), prefix: 0, .. } if same(ast.str(s), old) => calls.push(id),
        _ => {}
    });
    let mut hit = false;
    for (id, sheet, flags) in uses {
        let qualifier = match ast.spec(sheet) {
            None => None,
            Some(s) if s.sheet2.is_some() => continue,
            // `[0]!Name`: the workbook's own name
            Some(s) if s.ext == Some(0.0) && ast.str(s.sheet).is_empty() => Some(String::new()),
            Some(s) if s.ext.is_some() => continue,
            Some(s) => Some(ast.str(s.sheet).to_string_lossy()),
        };
        if !means(qualifier.as_deref()) {
            continue;
        }
        let name = ast.intern(JsString::from_str_js(new).as_js());
        let sym = ast.intern_upper(JsString::from_str_js(new).as_js());
        ast.set_node(id, Node::Name { name, sym, sheet, flags });
        hit = true;
    }
    if !calls.is_empty() && means(None) {
        let sym = ast.intern_upper(JsString::from_str_js(new).as_js());
        for id in calls {
            if let Node::Fn { prefix, args, .. } = *ast.node(id) {
                ast.set_node(id, Node::Fn { name: FnName::Other(sym), prefix, args, sym });
                hit = true;
            }
        }
    }
    if !hit {
        return None;
    }
    let out = print_formula(&ast, root, &PrintOptions { row: 0, col: 0, r1c1: false, ui: false });
    let out = out.as_js().to_string_lossy();
    (out != text).then_some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rename(t: &str, old: &str, new: &str) -> Option<String> {
        edit_sheet_refs(t, &SheetEdit::Rename { old, new })
    }

    #[test]
    fn rename_follows_every_qualified_reference() {
        assert_eq!(rename("Plan2!A1+plan2!B2:C3", "Plan2", "Vendas").as_deref(), Some("Vendas!A1+Vendas!B2:C3"));
        assert_eq!(rename("SUM(Plan2!A:A)", "Plan2", "My Data").as_deref(), Some("SUM('My Data'!A:A)"));
        assert_eq!(rename("SUM(Plan1:Plan3!A1)", "Plan3", "Fim").as_deref(), Some("SUM(Plan1:Fim!A1)"));
        assert_eq!(rename("Plan2!Total*2", "Plan2", "X").as_deref(), Some("X!Total*2"));
        // other sheets, unqualified references, text and external books stay
        assert_eq!(rename("Plan1!A1+B2", "Plan2", "X"), None);
        assert_eq!(rename("INDIRECT(\"Plan2!A1\")", "Plan2", "X"), None);
        assert_eq!(rename("[1]Plan2!A1", "Plan2", "X"), None);
    }

    #[test]
    fn a_renamed_name_follows_where_it_is_meant() {
        let global = |q: Option<&str>| q.is_none_or(|s| s.eq_ignore_ascii_case("Plan1"));
        let r = |t: &str| rename_name_refs(t, "Taxa", "Juros", &global);
        assert_eq!(r("A1*taxa+SUM(Taxa)").as_deref(), Some("A1*Juros+SUM(Juros)"));
        assert_eq!(r("Plan1!Taxa+Plan2!Taxa").as_deref(), Some("Plan1!Juros+Plan2!Taxa"));
        // other names, text, parameters and external books stay
        assert_eq!(r("Taxas+\"Taxa\""), None);
        assert_eq!(r("_xlfn.LET(_xlpm.Taxa,2,_xlpm.Taxa*3)"), None);
        assert_eq!(r("[1]Plan1!Taxa"), None);
        assert_eq!(r("SUM("), None);
        // a call of a LAMBDA name; the workbook's own `[0]!` follows a workbook name only
        assert_eq!(r("Taxa(2)+1").as_deref(), Some("JUROS(2)+1"));
        assert_eq!(r("[0]!Taxa"), None);
        let book = |q: Option<&str>| q.is_none_or(str::is_empty);
        assert_eq!(rename_name_refs("[0]!Taxa*2", "Taxa", "Juros", &book).as_deref(), Some("[0]!Juros*2"));
        assert_eq!(rename_name_refs("Plan1!Taxa", "Taxa", "Juros", &book), None);
    }

    #[test]
    fn delete_turns_references_into_ref_errors() {
        let order: Vec<String> = ["Jan", "Fev", "Mar", "Abr"].iter().map(|s| (*s).to_owned()).collect();
        let tables = vec!["Vendas".to_owned()];
        let del = |t: &str, gone: &str| edit_sheet_refs(t, &SheetEdit::Delete { gone, order: &order, tables: &tables });
        assert_eq!(del("Fev!A1+Jan!A1", "Fev").as_deref(), Some("#REF!+Jan!A1"));
        assert_eq!(del("SUM(Jan:Mar!A1)", "Jan").as_deref(), Some("SUM(Fev:Mar!A1)"));
        assert_eq!(del("SUM(Jan:Mar!A1)", "Mar").as_deref(), Some("SUM(Jan:Fev!A1)"));
        assert_eq!(del("SUM(Jan:Fev!A1)", "Fev").as_deref(), Some("SUM(Jan!A1)"));
        assert_eq!(del("SUM(Jan:Mar!A1)", "Fev"), None);
        assert_eq!(del("SUM(Vendas[Qtd])", "Fev").as_deref(), Some("SUM(#REF!)"));
        assert_eq!(del("Jan!A1", "Fev"), None);
    }
}
