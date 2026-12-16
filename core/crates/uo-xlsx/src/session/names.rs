//! The Name Manager and Define Name (Formulas › Defined Names): the workbook's defined names listed, made, edited,
//! renamed and deleted.
//!
//! Not a port. A new name, an edited formula and a deletion are one undo step each (a `BookStep` of the names). A
//! rename rewrites every formula of the workbook that uses the name (`save/tabs.rs` `rename_name`), as renaming a
//! sheet does, so like a sheet rename it opens the workbook again and the undo restarts. Hidden names and Excel's
//! built-in names (`_xlnm.`: the print area and titles, the filter range) are left to the commands that own them.

use uo_calc::JsString;
use uo_calc::ast::{Node, SheetSpec};
use uo_calc::print::{PrintOptions, print_formula};

use super::Session;
use crate::grid::{Entry, EntryValue, FmtCategory};
use crate::read::model::DefinedName;
use crate::save::tabs as pkg_tabs;

/// The longest name Excel takes.
const NAME_MAX: usize = 255;

/// One defined name as the Name Manager lists it.
#[derive(Clone, Debug, PartialEq)]
pub struct NameEntry {
    /// The name.
    pub name: String,
    /// The view of the sheet it belongs to; `None`: the workbook.
    pub scope: Option<usize>,
    /// What it refers to, in the formula language (`=Plan1!$A$1:$B$4`).
    pub refers_to: String,
}

/// Why a name was not made, changed or deleted.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum NameRefusal {
    /// No workbook, or the scope is no sheet.
    NoBook,
    /// The name breaks Excel's rules (a letter, `_` or `\` first; letters, digits, `_`, `.`, `\` and `?` after;
    /// no cell reference, no `R` or `C`; at most 255 characters).
    Name,
    /// The scope already has a name spelled so (case ignored); a rename takes a spelling no scope has.
    Taken,
    /// "Refers to" is no formula.
    Formula,
    /// The name to change or delete is not there.
    Missing,
    /// The workbook could not be rewritten.
    Failed,
}

impl NameRefusal {
    /// The code the shells translate.
    #[must_use]
    pub fn code(self) -> &'static str {
        match self {
            NameRefusal::NoBook => "noBook",
            NameRefusal::Name => "name",
            NameRefusal::Taken => "taken",
            NameRefusal::Formula => "formula",
            NameRefusal::Missing => "missing",
            NameRefusal::Failed => "error",
        }
    }
}

/// Whether `s` names a cell in A1 (`AB12`, up to `XFD1048576`) or R1C1 (`R`, `C`, `R2`, `C3`, `R2C3`).
fn is_reference(s: &str) -> bool {
    let b = s.as_bytes();
    let letters = b.iter().take_while(|c| c.is_ascii_alphabetic()).count();
    let digits = &s[letters..];
    if (1..=3).contains(&letters) && !digits.is_empty() && digits.bytes().all(|c| c.is_ascii_digit()) {
        let col = s[..letters].bytes().fold(0u32, |n, c| n * 26 + u32::from(c.to_ascii_uppercase() - b'A' + 1));
        let row: u64 = digits.parse().unwrap_or(u64::MAX);
        if col <= super::MAX_COLS && (1..=u64::from(super::MAX_ROWS)).contains(&row) {
            return true;
        }
    }
    // R1C1: R[n][C[n]] or C[n]
    let up = s.to_ascii_uppercase();
    let num = |t: &str| t.bytes().all(|c| c.is_ascii_digit());
    if let Some(rest) = up.strip_prefix('R') {
        return match rest.find('C') {
            Some(i) => num(&rest[..i]) && num(&rest[i + 1..]),
            None => num(rest),
        };
    }
    up.strip_prefix('C').is_some_and(num)
}

/// Excel's rule for a defined name.
fn valid_name(s: &str) -> bool {
    let mut it = s.chars();
    let Some(first) = it.next() else { return false };
    s.chars().count() <= NAME_MAX
        && (first.is_alphabetic() || first == '_' || first == '\\')
        && it.all(|c| c.is_alphanumeric() || matches!(c, '_' | '.' | '\\' | '?'))
        && !is_reference(s)
        && !s.get(..6).is_some_and(|p| p.eq_ignore_ascii_case("_xlnm."))
}

fn builtin(d: &DefinedName) -> bool {
    d.name.len() >= 6 && d.name.is_char_boundary(6) && d.name[..6].eq_ignore_ascii_case("_xlnm.")
}

impl Session {
    /// The Name Manager's list: the names the user made, in the workbook's order.
    #[must_use]
    pub fn defined_names(&self) -> Vec<NameEntry> {
        let mut out = Vec::new();
        for d in &self.book.workbook.defined_names {
            if d.hidden || builtin(d) {
                continue;
            }
            let scope = match d.local_sheet_id {
                None => None,
                Some(l) => match self.view_of_sheet(l as usize) {
                    Some(v) => Some(v),
                    None => continue,
                },
            };
            let mut canon: Vec<u16> = "=".encode_utf16().collect();
            canon.extend(d.formula.encode_utf16());
            out.push(NameEntry { name: d.name.clone(), scope, refers_to: String::from_utf16_lossy(&self.to_local(&canon, None)) });
        }
        out
    }

    /// The index in the workbook's names of the user's name `name` of scope `local` (a workbook position).
    fn name_at(&self, name: &str, local: Option<usize>) -> Option<usize> {
        let low = name.to_lowercase();
        self.book
            .workbook
            .defined_names
            .iter()
            .position(|d| !d.hidden && !builtin(d) && d.local_sheet_id.map(|l| l as usize) == local && d.name.to_lowercase() == low)
    }

    /// The workbook position of view `scope` (`Ok(None)`: the workbook).
    fn scope_sheet(&self, scope: Option<usize>) -> Result<Option<usize>, NameRefusal> {
        match scope {
            None => Ok(None),
            Some(v) => self.views.get(v).map(|v| Some(v.sheet)).ok_or(NameRefusal::NoBook),
        }
    }

    /// "Refers to" as typed, in the file's form: a formula (`=…`; references without a sheet take the active
    /// sheet's, as Excel writes them), or a constant (a number, or text in quotes).
    fn refers_file(&self, typed: &str) -> Result<String, NameRefusal> {
        let vi = self.sel.sheet;
        if vi >= self.views.len() {
            return Err(NameRefusal::NoBook);
        }
        let t = uo_jsnum::text::trim(typed);
        let units: Vec<u16> = t.encode_utf16().collect();
        // the dialog reads references from A1, as the file keeps them
        match self.entry_at(vi, 1, 1, FmtCategory::General, &units) {
            Entry::Formula { mut ast, root, .. } => {
                let sheet = self.book.workbook.sheets.get(self.views[vi].sheet).map(|s| s.name.clone()).unwrap_or_default();
                let mut bare = Vec::new();
                ast.walk(root, |id, n| {
                    if matches!(n, Node::Cell { sheet: 0, .. } | Node::Area { sheet: 0, .. }) {
                        bare.push((id, *n));
                    }
                });
                if !bare.is_empty() {
                    let ix = ast.intern(JsString::from_str_js(&sheet).as_js());
                    let spec = ast.push_spec(SheetSpec { sheet: ix, sheet2: None, ext: None });
                    for (id, n) in bare {
                        let n = match n {
                            Node::Cell { row, col, .. } => Node::Cell { sheet: spec, row, col },
                            Node::Area { r1, c1, r2, c2, .. } => Node::Area { sheet: spec, r1, c1, r2, c2 },
                            other => other,
                        };
                        ast.set_node(id, n);
                    }
                }
                let out = print_formula(&ast, root, &PrintOptions { row: 0, col: 0, r1c1: false, ui: false });
                Ok(out.as_js().to_string_lossy())
            }
            Entry::Value { value: EntryValue::Number(n), .. } => Ok(uo_jsnum::format::to_js_string(n)),
            Entry::Value { value: EntryValue::Bool(b), .. } => Ok(if b { "TRUE" } else { "FALSE" }.to_owned()),
            Entry::Value { value: EntryValue::Text(s), .. } => {
                let s = String::from_utf16_lossy(&s);
                Ok(format!("\"{}\"", s.replace('"', "\"\"")))
            }
            _ => Err(NameRefusal::Formula),
        }
    }

    /// New Name (`old` `None`) or Edit Name (`old`: the name and its scope view, as listed): `name` of scope `scope`
    /// (a view; `None`: the workbook; an edited name keeps its scope, as in Excel) refers to `refers_to`. Returns
    /// whether anything changed.
    pub fn set_defined_name(
        &mut self,
        old: Option<(&str, Option<usize>)>,
        name: &str,
        scope: Option<usize>,
        refers_to: &str,
    ) -> Result<bool, NameRefusal> {
        if self.editing.is_some() {
            self.commit_edit();
        }
        let name = uo_jsnum::text::trim(name);
        if !valid_name(name) {
            return Err(NameRefusal::Name);
        }
        let (at, local) = match old {
            Some((n, s)) => {
                let local = self.scope_sheet(s)?;
                (Some(self.name_at(n, local).ok_or(NameRefusal::Missing)?), local)
            }
            None => (None, self.scope_sheet(scope)?),
        };
        // any name of the scope counts, hidden and built-in ones too (the file keeps one per spelling and scope); a rename
        // takes a spelling no scope has, so no formula comes to mean another name
        let low = name.to_lowercase();
        let renamed = at.is_some_and(|i| self.book.workbook.defined_names[i].name != name);
        let taken = self
            .book
            .workbook
            .defined_names
            .iter()
            .enumerate()
            .any(|(i, d)| Some(i) != at && d.name.to_lowercase() == low && (renamed || d.local_sheet_id.map(|l| l as usize) == local));
        if taken {
            return Err(NameRefusal::Taken);
        }
        let formula = self.refers_file(refers_to)?;
        let before = self.book.workbook.defined_names.clone();
        let local_id = local.map(|l| l as f64);
        let Some(i) = at else {
            let mut after = before.clone();
            after.push(DefinedName { name: name.to_owned(), formula, local_sheet_id: local_id, hidden: false });
            return Ok(self.names_step(before, after));
        };
        let old_name = before[i].name.clone();
        if old_name == name {
            if before[i].formula == formula {
                return Ok(false);
            }
            let mut after = before.clone();
            after[i].formula = formula;
            return Ok(self.names_step(before, after));
        }
        // a rename: every use follows, in a workbook opened again
        let hosts: Vec<(String, String)> = (0..self.book.frames.len())
            .filter_map(|si| {
                let f = self.book.frames.get(si)?.as_ref()?;
                let s = self.book.workbook.sheets.get(si)?;
                Some((f.part.to_string(), s.name.clone()))
            })
            .collect();
        let sheets: Vec<String> = self.book.workbook.sheets.iter().map(|s| s.name.clone()).collect();
        let active = self.views.get(self.sel.sheet).map_or(0, |v| v.sheet);
        let new = name.to_owned();
        self.rebuild(active, true, true, |p| pkg_tabs::rename_name(p, &old_name, &new, local, &formula, &hosts, &sheets))
            .map_err(|_| NameRefusal::Failed)?;
        Ok(true)
    }

    /// The Name Manager's Delete: the names (name and scope view, as listed) go, in one undo step. Formulas that
    /// use them show `#NAME?`, as in Excel.
    pub fn delete_defined_names(&mut self, which: &[(String, Option<usize>)]) -> Result<bool, NameRefusal> {
        if self.editing.is_some() {
            self.commit_edit();
        }
        let mut gone = Vec::new();
        for (n, s) in which {
            let local = self.scope_sheet(*s)?;
            gone.push(self.name_at(n, local).ok_or(NameRefusal::Missing)?);
        }
        if gone.is_empty() {
            return Ok(false);
        }
        let before = self.book.workbook.defined_names.clone();
        let after: Vec<DefinedName> = before.iter().enumerate().filter(|(i, _)| !gone.contains(i)).map(|(_, d)| d.clone()).collect();
        Ok(self.names_step(before, after))
    }

    /// The names changed as one undo step (`name`).
    fn names_step(&mut self, before: Vec<DefinedName>, after: Vec<DefinedName>) -> bool {
        if before == after {
            return false;
        }
        let book = super::lines::BookStep { names: Some((before, after)), ..Default::default() };
        self.apply_book_step(&book, true);
        self.push_undo_with("name", Vec::new(), Some(Box::new(book)));
        self.dirty_sheets.insert(self.sel.sheet);
        self.after_cells();
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn excels_rules_for_a_name() {
        for ok in ["Taxa", "_x", "\\a", "Taxa_2026", "a.b", "a?", "Ação", "AB", "XFE1", "R1C1x", "RC1D"] {
            assert!(valid_name(ok), "{ok}");
        }
        for bad in
            ["", "1a", "a b", "A1", "xfd1048576", "R", "c", "R1C1", "R2", "C3", "rc", ".a", "a-b", "_xlnm.Print_Area", &"a".repeat(256)]
        {
            assert!(!valid_name(bad), "{bad}");
        }
    }
}
