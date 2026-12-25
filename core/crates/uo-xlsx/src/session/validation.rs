//! Data > Data Validation: the `<dataValidation>` elements of a sheet's frame (its XML after the cells), read for
//! the dialog, the list a cell's dropdown offers and the check of a typed entry, and written back as Excel's dialog
//! does (the selection's cells taken out of every other validation, one new element for the selection). The x14
//! validations of the extension list are not edited: a selection that touches one is refused.
//!
//! The dialog's sources are shown and typed in the formula language of the locale (`=` + a formula, a number, a date
//! or a time, a list with the locale's list separator); the file keeps the canonical form (no `=`, `"a,b"` lists,
//! dates and times as serials). Relative references count from the top-left cell of the element's first range.

use uo_calc::JsString;

use super::lines::BookStep;
use super::ops::{a1, parse_range, split_sheet_ref};
use super::syntax::LocaleSyntax;
use super::{MAX_COLS, MAX_ROWS, Rect, Session};
use crate::grid::cf::formula::FCtx;
use crate::grid::cf::value::FScalar;
use crate::grid::{EditValue, Entry, EntryContext, EntryValue, FmtCategory, edit_text, number_edit_text, parse_entry};
use crate::save::validations as xv;

/// The kinds of validation (`type`; `any` writes none).
pub const VALIDATION_KINDS: [&str; 8] = ["any", "whole", "decimal", "list", "date", "time", "textLength", "custom"];
/// The comparisons (`operator`).
pub const VALIDATION_OPERATORS: [&str; 8] =
    ["between", "notBetween", "equal", "notEqual", "greaterThan", "lessThan", "greaterThanOrEqual", "lessThanOrEqual"];
/// The styles of the error alert (`errorStyle`).
pub const ERROR_STYLES: [&str; 3] = ["stop", "warning", "information"];

/// Excel's limits on the dialog's texts (title of a message, input message, error message).
const TITLE_MAX: usize = 32;
const PROMPT_MAX: usize = 255;
const ERROR_MAX: usize = 225;
/// Excel's limit on a typed list (`"a,b,c"` without the quotes).
const LIST_MAX: usize = 255;
/// The most cells a dropdown reads from a referenced range.
const LIST_CELLS_MAX: u32 = 10_000;

/// One validation as the dialog shows it (sources in the locale's language).
#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub struct ValidationRule {
    /// One of [`VALIDATION_KINDS`].
    pub kind: String,
    /// One of [`VALIDATION_OPERATORS`] (whole, decimal, date, time, text length).
    pub operator: String,
    /// Minimum / the value / the list source / the formula.
    pub source1: String,
    /// Maximum (between, not between).
    pub source2: String,
    /// Ignore blank (`allowBlank`).
    pub ignore_blank: bool,
    /// In-cell dropdown (a list; the file's `showDropDown` is its opposite).
    pub dropdown: bool,
    /// Show the input message when the cell is selected.
    pub show_input: bool,
    /// Its title.
    pub prompt_title: String,
    /// Its text.
    pub prompt: String,
    /// Show the error alert after invalid data is typed.
    pub show_error: bool,
    /// One of [`ERROR_STYLES`].
    pub error_style: String,
    /// The alert's title.
    pub error_title: String,
    /// The alert's message.
    pub error: String,
}

/// What the dialog opens on.
#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub struct ValidationState {
    /// The active cell's validation.
    pub rule: Option<ValidationRule>,
    /// The selection holds more than one validation (Excel asks to erase them first).
    pub mixed: bool,
    /// One validation covers only part of the selection (Excel asks to extend it).
    pub partial: bool,
    /// The selection touches a validation this editor does not change (x14).
    pub locked: bool,
}

/// Why a validation was not set.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ValidationRefusal {
    /// No worksheet with a frame is active.
    NoSheet,
    /// The selection touches an x14 validation.
    Locked,
    /// An unknown kind, comparison or alert style.
    Bad,
    /// The first source is missing or cannot be read for the kind.
    Source1,
    /// The second source.
    Source2,
    /// Minimum above maximum.
    Order,
    /// A typed list longer than 255 characters.
    ListTooLong,
    /// An item of a typed list holds a comma (the file separates items with commas).
    ListComma,
    /// A title or message longer than Excel allows.
    TooLong,
}

impl ValidationRefusal {
    /// The code the shells translate.
    #[must_use]
    pub fn code(self) -> &'static str {
        match self {
            ValidationRefusal::NoSheet => "noSheet",
            ValidationRefusal::Locked => "locked",
            ValidationRefusal::Bad => "bad",
            ValidationRefusal::Source1 => "source1",
            ValidationRefusal::Source2 => "source2",
            ValidationRefusal::Order => "order",
            ValidationRefusal::ListTooLong => "listTooLong",
            ValidationRefusal::ListComma => "listComma",
            ValidationRefusal::TooLong => "tooLong",
        }
    }
}

/// The alert of an entry that breaks its cell's validation (empty title / message: the shell's default text).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct EntryAlert {
    /// One of [`ERROR_STYLES`].
    pub style: String,
    /// Title.
    pub title: String,
    /// Message.
    pub message: String,
}

/// One element of the frame, read.
#[derive(Clone, Debug)]
struct Dv {
    rects: Vec<Rect>,
    kind: String,
    operator: String,
    f1: Option<String>,
    f2: Option<String>,
    allow_blank: bool,
    hide_dropdown: bool,
    show_input: bool,
    prompt_title: String,
    prompt: String,
    show_error: bool,
    error_style: String,
    error_title: String,
    error: String,
}

impl Dv {
    fn read(el: &str) -> Option<Dv> {
        let a = |n: &str| xv::el_attr(el, n).ok().flatten();
        let on = |n: &str| a(n).is_some_and(|v| v == "1" || v == "true");
        let rects = sq_rects(&a("sqref")?);
        if rects.is_empty() {
            return None;
        }
        let kind = match a("type").as_deref() {
            None | Some("none") => "any".to_owned(),
            Some(t) => t.to_owned(),
        };
        Some(Dv {
            rects,
            kind,
            operator: a("operator").unwrap_or_else(|| "between".to_owned()),
            f1: xv::el_formula(el, "formula1").ok().flatten(),
            f2: xv::el_formula(el, "formula2").ok().flatten(),
            allow_blank: on("allowBlank"),
            hide_dropdown: on("showDropDown"),
            show_input: on("showInputMessage"),
            prompt_title: a("promptTitle").unwrap_or_default(),
            prompt: a("prompt").unwrap_or_default(),
            show_error: on("showErrorMessage"),
            error_style: a("errorStyle").unwrap_or_else(|| "stop".to_owned()),
            error_title: a("errorTitle").unwrap_or_default(),
            error: a("error").unwrap_or_default(),
        })
    }

    /// The validation as a new element of a sheet whose prefix is `p`, on `sqref`, with formulas `f1` / `f2` (attributes
    /// this editor does not read, `xr:uid` among them, are left behind: a pasted copy is a new validation).
    fn element(&self, p: &str, sqref: String, f1: Option<&str>, f2: Option<&str>) -> String {
        let flag = |on: bool| if on { "1".to_owned() } else { "0".to_owned() };
        let mut attrs: Vec<(&str, String)> = Vec::new();
        if self.kind != "any" {
            attrs.push(("type", self.kind.clone()));
        }
        if self.error_style != "stop" {
            attrs.push(("errorStyle", self.error_style.clone()));
        }
        if self.operator != "between" {
            attrs.push(("operator", self.operator.clone()));
        }
        for (k, on) in [
            ("allowBlank", self.allow_blank),
            ("showDropDown", self.hide_dropdown),
            ("showInputMessage", self.show_input),
            ("showErrorMessage", self.show_error),
        ] {
            if on {
                attrs.push((k, flag(true)));
            }
        }
        for (k, v) in
            [("errorTitle", &self.error_title), ("error", &self.error), ("promptTitle", &self.prompt_title), ("prompt", &self.prompt)]
        {
            if !v.is_empty() {
                attrs.push((k, v.clone()));
            }
        }
        attrs.push(("sqref", sqref));
        xv::build_validation(p, &attrs, f1, f2)
    }

    fn holds(&self, col: u32, row: u32) -> bool {
        self.rects.iter().any(|r| r.c1 <= col && col <= r.c2 && r.r1 <= row && row <= r.r2)
    }

    /// The top-left cell of the first range (where relative references count from).
    fn anchor(&self) -> (u32, u32) {
        self.rects.first().map_or((1, 1), |r| (r.c1, r.r1))
    }
}

/// The ranges of an sqref (`$` and case ignored; a whole column or row spans the grid).
fn sq_rects(sq: &str) -> Vec<Rect> {
    uo_jsnum::text::split_js_space(sq)
        .filter(|p| !p.is_empty())
        .filter_map(|p| {
            let p: String = p.chars().filter(|&c| c != '$').collect::<String>().to_ascii_uppercase();
            let r = parse_range(&p)?;
            Some(Rect {
                c1: if r.c1 == 0 { 1 } else { r.c1 },
                r1: if r.r1 == 0 { 1 } else { r.r1 },
                c2: if r.c2 == 0 { MAX_COLS } else { r.c2.min(MAX_COLS) },
                r2: if r.r2 == 0 { MAX_ROWS } else { r.r2.min(MAX_ROWS) },
            })
        })
        .collect()
}

/// A formula written for the cell `from` as written for the cell `to` (1-based col, row): its relative references
/// move by the same offset, so each cell of the validation still checks the same neighbours (`None`: it does not parse).
pub(crate) fn shift_formula(f: &str, from: (u32, u32), to: (u32, u32)) -> Option<String> {
    if from == to {
        return Some(f.to_owned());
    }
    let mut ast = uo_calc::ast::Ast::new();
    let po = uo_calc::parse::ParseOptions { row: from.1 - 1, col: from.0 - 1, ..Default::default() };
    let node = uo_calc::parse::parse_formula(&mut ast, JsString::from_str_js(f).as_js(), &po).ok()?;
    let pr = uo_calc::print::PrintOptions { row: to.1 - 1, col: to.0 - 1, r1c1: false, ui: false };
    Some(uo_calc::print::print_formula(&ast, node, &pr).as_js().to_string_lossy())
}

/// A formula written for the cell `from` as written for the cell `to` with rows and columns swapped (Paste Special's
/// Transpose): a reference relative in both its row and its column swaps its offsets; one absolute on either axis keeps
/// pointing at the same cells (not measured in Excel: the safe reading, no reference lands on cells nobody meant).
pub(crate) fn transpose_formula(f: &str, from: (u32, u32), to: (u32, u32)) -> Option<String> {
    use uo_calc::ast::{Ast, Node, NodeId, Part, RefPart};
    let mut ast = Ast::new();
    let po = uo_calc::parse::ParseOptions { row: from.1 - 1, col: from.0 - 1, ..Default::default() };
    let node = uo_calc::parse::parse_formula(&mut ast, JsString::from_str_js(f).as_js(), &po).ok()?;
    let rel = |ast: &Ast, p: Part| ast.part(p).is_some_and(|r| !r.abs);
    // a relative part re-aimed from `to` at the cell it reached from `from` (`row`: the row axis)
    let keep = |ast: &mut Ast, p: Part, row: bool| -> Part {
        match ast.part(p) {
            Some(r) if !r.abs => {
                let d = if row { f64::from(from.1) - f64::from(to.1) } else { f64::from(from.0) - f64::from(to.0) };
                ast.pack_part(RefPart { n: r.n + d, abs: false })
            }
            _ => p,
        }
    };
    for i in 0..ast.len() {
        let id = NodeId(u32::try_from(i).ok()?);
        let n = match *ast.node(id) {
            Node::Cell { sheet, row, col } if rel(&ast, row) && rel(&ast, col) => Node::Cell { sheet, row: col, col: row },
            Node::Cell { sheet, row, col } => {
                let (row, col) = (keep(&mut ast, row, true), keep(&mut ast, col, false));
                Node::Cell { sheet, row, col }
            }
            Node::Area { sheet, r1, c1, r2, c2 } if [r1, c1, r2, c2].iter().all(|&p| rel(&ast, p)) => {
                Node::Area { sheet, r1: c1, c1: r1, r2: c2, c2: r2 }
            }
            Node::Area { sheet, r1, c1, r2, c2 } => {
                let (r1, r2) = (keep(&mut ast, r1, true), keep(&mut ast, r2, true));
                let (c1, c2) = (keep(&mut ast, c1, false), keep(&mut ast, c2, false));
                Node::Area { sheet, r1, c1, r2, c2 }
            }
            _ => continue,
        };
        ast.set_node(id, n);
    }
    let pr = uo_calc::print::PrintOptions { row: to.1 - 1, col: to.0 - 1, r1c1: false, ui: false };
    Some(uo_calc::print::print_formula(&ast, node, &pr).as_js().to_string_lossy())
}

/// The cells two rectangles share.
fn intersect(a: &Rect, b: &Rect) -> Option<Rect> {
    let r = Rect { c1: a.c1.max(b.c1), r1: a.r1.max(b.r1), c2: a.c2.min(b.c2), r2: a.r2.min(b.r2) };
    (r.c1 <= r.c2 && r.r1 <= r.r2).then_some(r)
}

/// The sqref of ranges (each `A1` or `A1:B2`, as Excel writes them).
fn sq_text(rects: &[Rect]) -> String {
    let one = |r: &Rect| if r.c1 == r.c2 && r.r1 == r.r2 { a1(r.c1, r.r1) } else { format!("{}:{}", a1(r.c1, r.r1), a1(r.c2, r.r2)) };
    rects.iter().map(one).collect::<Vec<_>>().join(" ")
}

/// `a` minus `b`: up to four ranges (the bands above and below, then the sides).
fn subtract(a: Rect, b: Rect) -> Vec<Rect> {
    if b.c2 < a.c1 || b.c1 > a.c2 || b.r2 < a.r1 || b.r1 > a.r2 {
        return vec![a];
    }
    let mut out = Vec::new();
    if b.r1 > a.r1 {
        out.push(Rect { r2: b.r1 - 1, ..a });
    }
    if b.r2 < a.r2 {
        out.push(Rect { r1: b.r2 + 1, ..a });
    }
    let (r1, r2) = (a.r1.max(b.r1), a.r2.min(b.r2));
    if b.c1 > a.c1 {
        out.push(Rect { c1: a.c1, r1, c2: b.c1 - 1, r2 });
    }
    if b.c2 < a.c2 {
        out.push(Rect { c1: b.c2 + 1, r1, c2: a.c2, r2 });
    }
    out
}

fn overlaps(a: &Rect, b: &Rect) -> bool {
    !(b.c2 < a.c1 || b.c1 > a.c2 || b.r2 < a.r1 || b.r1 > a.r2)
}

fn utf16(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

/// A typed list's items (`"a,b"` in the file; `""` is a quote).
fn literal_items(f: &str) -> Option<Vec<String>> {
    let inner = f.strip_prefix('"')?.strip_suffix('"')?;
    Some(inner.replace("\"\"", "\"").split(',').map(str::to_owned).collect())
}

/// A cell reference part `$A$1` read with its absolute marks: `(col, col_abs, row, row_abs)`.
fn ref_part(s: &str) -> Option<(u32, bool, u32, bool)> {
    let b = s.as_bytes();
    let mut i = 0;
    let ca = b.first() == Some(&b'$');
    if ca {
        i += 1;
    }
    let ls = i;
    while i < b.len() && b[i].is_ascii_alphabetic() {
        i += 1;
    }
    let letters = s.get(ls..i)?.to_ascii_uppercase();
    let ra = b.get(i) == Some(&b'$');
    if ra {
        i += 1;
    }
    let digits = s.get(i..)?;
    if letters.is_empty() || letters.len() > 3 || digits.is_empty() || !digits.bytes().all(|x| x.is_ascii_digit()) {
        return None;
    }
    let col = letters.bytes().fold(0u32, |a, x| a * 26 + u32::from(x - b'A') + 1);
    let row: u32 = digits.parse().ok()?;
    (row >= 1 && col <= MAX_COLS && row <= MAX_ROWS).then_some((col, ca, row, ra))
}

impl Session {
    /// The validations of a view's frame.
    fn validations(&self, vi: usize) -> Vec<Dv> {
        let Some(si) = self.views.get(vi).map(|v| v.sheet) else { return Vec::new() };
        let Some(Some(f)) = self.book.frames.get(si) else { return Vec::new() };
        xv::main_validations(&f.suffix).unwrap_or_default().iter().filter_map(|e| Dv::read(e)).collect()
    }

    /// A range of view `vi` touches an x14 validation (read-only here).
    pub(crate) fn x14_overlaps(&self, vi: usize, r: Rect) -> bool {
        self.x14_rects(vi).iter().any(|x| overlaps(x, &r))
    }

    fn x14_rects(&self, vi: usize) -> Vec<Rect> {
        let Some(si) = self.views.get(vi).map(|v| v.sheet) else { return Vec::new() };
        let Some(Some(f)) = self.book.frames.get(si) else { return Vec::new() };
        xv::x14_sqrefs(&f.suffix).unwrap_or_default().iter().flat_map(|s| sq_rects(s)).collect()
    }

    /// The selection as one range, cut at the grid.
    fn validation_range(&self) -> Rect {
        let r = self.sel.range;
        Rect { c1: r.c1.max(1), r1: r.r1.max(1), c2: r.c2.min(MAX_COLS), r2: r.r2.min(MAX_ROWS) }
    }

    /// Data Validation's dialog: the active cell's validation and what the selection holds.
    pub fn validation_state(&mut self) -> ValidationState {
        let vi = self.sel.sheet;
        let range = self.validation_range();
        let dvs = self.validations(vi);
        let touching: Vec<&Dv> = dvs.iter().filter(|d| d.rects.iter().any(|r| overlaps(r, &range))).collect();
        let covers = |d: &Dv| {
            let mut left = vec![range];
            for r in &d.rects {
                left = left.into_iter().flat_map(|x| subtract(x, *r)).collect();
            }
            left.is_empty()
        };
        let mixed = touching.len() > 1;
        let partial = touching.len() == 1 && !covers(touching[0]);
        let locked = self.x14_rects(vi).iter().any(|r| overlaps(r, &range));
        let active = dvs.iter().find(|d| d.holds(self.sel.col, self.sel.row)).cloned();
        let rule = if mixed { None } else { active.map(|d| self.rule_of(vi, &d)) };
        ValidationState { rule, mixed, partial, locked }
    }

    /// An element as the dialog shows it.
    fn rule_of(&self, vi: usize, d: &Dv) -> ValidationRule {
        // OK reads the sources back at the selection's top-left: shown from there, they keep pointing where they did
        let range = self.validation_range();
        let at = (range.c1, range.r1);
        let shown = |f: &Option<String>| f.as_deref().map(|f| self.source_text(vi, &d.kind, f, d.anchor(), at)).unwrap_or_default();
        ValidationRule {
            kind: d.kind.clone(),
            operator: d.operator.clone(),
            source1: shown(&d.f1),
            source2: shown(&d.f2),
            ignore_blank: d.allow_blank,
            dropdown: !d.hide_dropdown,
            show_input: d.show_input,
            prompt_title: d.prompt_title.clone(),
            prompt: d.prompt.clone(),
            show_error: d.show_error,
            error_style: d.error_style.clone(),
            error_title: d.error_title.clone(),
            error: d.error.clone(),
        }
    }

    /// A source of the file in the locale's language.
    fn source_text(&self, _vi: usize, kind: &str, f: &str, from: (u32, u32), at: (u32, u32)) -> String {
        if kind == "list"
            && let Some(items) = literal_items(f)
        {
            return items.join(&self.locale.list);
        }
        let t = uo_jsnum::text::trim(f);
        let n = uo_jsnum::parse::to_number(t);
        if kind != "list" && kind != "custom" && !t.is_empty() && n.is_finite() {
            let cat = match kind {
                "date" => FmtCategory::Date,
                "time" => FmtCategory::Time,
                _ => FmtCategory::General,
            };
            let text = if cat == FmtCategory::General {
                utf16(&number_edit_text(n, &self.locale.decimal))
            } else {
                edit_text(&EditValue::Number(n), cat, &self.locale, self.book.workbook.date1904, false)
            };
            return String::from_utf16_lossy(&text);
        }
        let f = shift_formula(f, from, at).unwrap_or_else(|| f.to_owned());
        let mut canon = utf16("=");
        canon.extend(f.encode_utf16());
        String::from_utf16_lossy(&self.to_local(&canon, None))
    }

    /// The typed text read as an entry at (`col`, `row`) of view `vi` (the cell editor's rules; `current`: the
    /// cell's number-format category, General for a source of the dialog).
    pub(super) fn entry_at(&self, vi: usize, col: u32, row: u32, current: FmtCategory, text: &[u16]) -> Entry {
        let names = self.names();
        let name_refs: Vec<&str> = names.iter().map(String::as_str).collect();
        let ix = self.ix(vi);
        let table = self.book.engine.as_ref().and_then(|e| e.table_name_at(ix, row - 1, col - 1)).map(|t| t.as_js().to_string_lossy());
        let ctx = EntryContext {
            locale: &self.locale,
            current,
            row: row - 1,
            col: col - 1,
            date1904: self.book.workbook.date1904,
            year: self.opts.year,
            names: &name_refs,
            in_table: table.as_deref(),
            host_date_sep: !self.opts.rules.ts_date_entry,
        };
        let syn = LocaleSyntax::new(&self.locale, &self.translator);
        parse_entry(text, &ctx, &syn)
    }

    /// A typed source in the file's form (`None`: empty).
    fn source_file(
        &self,
        vi: usize,
        at: (u32, u32),
        kind: &str,
        src: &str,
        which: ValidationRefusal,
    ) -> Result<Option<String>, ValidationRefusal> {
        let t = uo_jsnum::text::trim(src);
        if t.is_empty() {
            return Ok(None);
        }
        if kind == "list" && !t.starts_with('=') {
            let items: Vec<&str> = src.split(self.locale.list.as_str()).filter(|i| !uo_jsnum::text::trim(i).is_empty()).collect();
            if items.is_empty() {
                return Ok(None);
            }
            if self.locale.list != "," && items.iter().any(|i| i.contains(',')) {
                return Err(ValidationRefusal::ListComma);
            }
            let joined = items.join(",");
            if joined.encode_utf16().count() > LIST_MAX {
                return Err(ValidationRefusal::ListTooLong);
            }
            return Ok(Some(format!("\"{}\"", joined.replace('"', "\"\""))));
        }
        let typed: Vec<u16> = if kind == "custom" && !t.starts_with('=') { utf16(&format!("={t}")) } else { utf16(t) };
        match self.entry_at(vi, at.0, at.1, FmtCategory::General, &typed) {
            Entry::Formula { text, .. } => Ok(Some(String::from_utf16_lossy(&text))),
            Entry::Value { value: EntryValue::Number(n), .. } if !matches!(kind, "list" | "custom") => {
                if (kind == "whole" && n.fract() != 0.0) || (kind == "textLength" && n < 0.0) {
                    return Err(which);
                }
                Ok(Some(uo_jsnum::format::to_js_string(n)))
            }
            _ => Err(which),
        }
    }

    /// Data Validation's OK: the rule set on the selection (taken out of every other validation first). Returns
    /// whether the sheet changed.
    pub fn set_validation(&mut self, rule: &ValidationRule) -> Result<bool, ValidationRefusal> {
        let vi = self.check_validation_sheet()?;
        let kind = rule.kind.as_str();
        if !VALIDATION_KINDS.contains(&kind) || !ERROR_STYLES.contains(&rule.error_style.as_str()) {
            return Err(ValidationRefusal::Bad);
        }
        let compares = matches!(kind, "whole" | "decimal" | "date" | "time" | "textLength");
        if compares && !VALIDATION_OPERATORS.contains(&rule.operator.as_str()) {
            return Err(ValidationRefusal::Bad);
        }
        let n = |s: &str| s.chars().count();
        if n(&rule.prompt_title) > TITLE_MAX
            || n(&rule.error_title) > TITLE_MAX
            || n(&rule.prompt) > PROMPT_MAX
            || n(&rule.error) > ERROR_MAX
        {
            return Err(ValidationRefusal::TooLong);
        }
        let range = self.validation_range();
        let at = (range.c1, range.r1);
        let two = compares && matches!(rule.operator.as_str(), "between" | "notBetween");
        let (f1, f2) = if kind == "any" {
            (None, None)
        } else {
            let f1 = self.source_file(vi, at, kind, &rule.source1, ValidationRefusal::Source1)?.ok_or(ValidationRefusal::Source1)?;
            let f2 = if two {
                Some(self.source_file(vi, at, kind, &rule.source2, ValidationRefusal::Source2)?.ok_or(ValidationRefusal::Source2)?)
            } else {
                None
            };
            if let Some(f2) = &f2 {
                let (a, b) = (uo_jsnum::parse::to_number(&f1), uo_jsnum::parse::to_number(f2));
                if a.is_finite() && b.is_finite() && a > b {
                    return Err(ValidationRefusal::Order);
                }
            }
            (Some(f1), f2)
        };
        let si = self.views[vi].sheet;
        let p = self.book.frames[si].as_ref().map(|f| xv::prefix(&f.suffix).unwrap_or_default()).unwrap_or_default();
        let flag = |b: bool| if b { "1" } else { "0" }.to_owned();
        let mut attrs: Vec<(&str, String)> = Vec::new();
        if kind != "any" {
            attrs.push(("type", kind.to_owned()));
        }
        if rule.error_style != "stop" {
            attrs.push(("errorStyle", rule.error_style.clone()));
        }
        if compares && rule.operator != "between" {
            attrs.push(("operator", rule.operator.clone()));
        }
        if rule.ignore_blank {
            attrs.push(("allowBlank", flag(true)));
        }
        if kind == "list" && !rule.dropdown {
            attrs.push(("showDropDown", flag(true)));
        }
        if rule.show_input {
            attrs.push(("showInputMessage", flag(true)));
        }
        if rule.show_error {
            attrs.push(("showErrorMessage", flag(true)));
        }
        for (k, v) in
            [("errorTitle", &rule.error_title), ("error", &rule.error), ("promptTitle", &rule.prompt_title), ("prompt", &rule.prompt)]
        {
            if !v.is_empty() {
                attrs.push((k, v.clone()));
            }
        }
        attrs.push(("sqref", sq_text(&[range])));
        // a validation of nothing (any value, no input message to show) only clears
        let empty = kind == "any" && rule.prompt.is_empty() && rule.prompt_title.is_empty();
        let new = (!empty).then(|| xv::build_validation(&p, &attrs, f1.as_deref(), f2.as_deref()));
        Ok(self.write_validations(vi, range, new, "validation"))
    }

    /// Data Validation's Clear All: the selection's cells taken out of every validation.
    pub fn clear_validation(&mut self) -> Result<bool, ValidationRefusal> {
        let vi = self.check_validation_sheet()?;
        let range = self.validation_range();
        Ok(self.write_validations(vi, range, None, "clearValidation"))
    }

    fn check_validation_sheet(&self) -> Result<usize, ValidationRefusal> {
        let vi = self.sel.sheet;
        let si = self.views.get(vi).map(|v| v.sheet).ok_or(ValidationRefusal::NoSheet)?;
        let Some(Some(ws)) = self.book.sheets.get(si) else { return Err(ValidationRefusal::NoSheet) };
        if ws.chartsheet.is_some() || self.book.frames.get(si).and_then(Option::as_ref).is_none() {
            return Err(ValidationRefusal::NoSheet);
        }
        let range = self.validation_range();
        if self.x14_rects(vi).iter().any(|r| overlaps(r, &range)) {
            return Err(ValidationRefusal::Locked);
        }
        Ok(vi)
    }

    /// The frame with `range` taken out of each validation (one left with no cell goes) and `new` added; one undo
    /// step. Returns whether the frame changed.
    fn write_validations(&mut self, vi: usize, range: Rect, new: Option<String>, label: &'static str) -> bool {
        let Ok(Some(book)) = self.validation_step(vi, range, new.into_iter().collect()) else { return false };
        self.apply_book_step(&book, true);
        self.push_undo_with(label, Vec::new(), Some(Box::new(book)));
        self.dirty_sheets.insert(vi);
        self.after_cells();
        true
    }

    /// The frame step (not applied) of view `vi` with `range` taken out of each validation and `news` added
    /// (`Ok(None)`: nothing changes; `Err`: the block cannot be rewritten).
    pub(crate) fn validation_step(&self, vi: usize, range: Rect, news: Vec<String>) -> Result<Option<BookStep>, ()> {
        let si = self.views[vi].sheet;
        let Some(Some(f)) = self.book.frames.get(si) else { return if news.is_empty() { Ok(None) } else { Err(()) } };
        let (prefix, before) = (f.prefix.clone(), f.suffix.clone());
        let mut els: Vec<String> = Vec::new();
        for el in xv::main_validations(&before).unwrap_or_default() {
            let Some(d) = Dv::read(&el) else {
                els.push(el);
                continue;
            };
            if !d.rects.iter().any(|r| overlaps(r, &range)) {
                els.push(el);
                continue;
            }
            let left: Vec<Rect> = d.rects.iter().flat_map(|r| subtract(*r, range)).collect();
            if left.is_empty() {
                continue;
            }
            // the formulas count from the first range's top-left: kept only when that cell stays first
            let moved = left.first().map(|r| (r.c1, r.r1)) != Some(d.anchor());
            // a formula that cannot move keeps its text rather than losing the whole validation
            let el = if moved { self.reanchor(&el, d.anchor(), (left[0].c1, left[0].r1)).unwrap_or(el) } else { el };
            els.push(xv::with_sqref(&el, &sq_text(&left)).map_err(|_| ())?);
        }
        els.extend(news);
        let after = xv::put_validations(&before, &els).map_err(|_| ())?;
        if *after == *before {
            return Ok(None);
        }
        Ok(Some(BookStep { frames: vec![(si, [prefix.clone(), before], [prefix, after.into_boxed_str()])], ..Default::default() }))
    }

    /// Paste Special's validations: each validation of view `src` that covers part of `clip`, cut to it and moved so
    /// that `clip`'s top-left lands on `to` (`transpose`: rows and columns swapped), as new elements for view `vi`.
    /// `Err(())`: the source touches an x14 validation this editor does not read.
    pub(crate) fn pasted_validations(&self, src: usize, clip: Rect, to: (u32, u32), transpose: bool, vi: usize) -> Result<Vec<String>, ()> {
        if self.x14_rects(src).iter().any(|r| overlaps(r, &clip)) {
            return Err(());
        }
        let si = self.views[vi].sheet;
        let p = self.book.frames.get(si).and_then(Option::as_ref).map(|f| xv::prefix(&f.suffix).unwrap_or_default()).unwrap_or_default();
        let place = |c: u32, r: u32| -> (u32, u32) {
            let (dc, dr) = (c - clip.c1, r - clip.r1);
            if transpose { (to.0 + dr, to.1 + dc) } else { (to.0 + dc, to.1 + dr) }
        };
        let mut out = Vec::new();
        for d in self.validations(src) {
            let parts: Vec<Rect> = d.rects.iter().filter_map(|r| intersect(r, &clip)).collect();
            let Some(first) = parts.first() else { continue };
            let moved: Vec<Rect> = parts
                .iter()
                .filter_map(|r| {
                    let (a, b) = (place(r.c1, r.r1), place(r.c2, r.r2));
                    let rect = Rect { c1: a.0.min(b.0), r1: a.1.min(b.1), c2: a.0.max(b.0), r2: a.1.max(b.1) };
                    (rect.c2 <= MAX_COLS && rect.r2 <= MAX_ROWS).then_some(rect)
                })
                .collect();
            if moved.is_empty() {
                continue;
            }
            // the first part's top-left, in its old and new place: the formulas move with it
            let (old, new) = ((first.c1, first.r1), place(first.c1, first.r1));
            let mut fs: [Option<String>; 2] = [d.f1.clone(), d.f2.clone()];
            for f in fs.iter_mut().flatten() {
                if f.starts_with('"') || uo_jsnum::parse::to_number(uo_jsnum::text::trim(f)).is_finite() {
                    continue;
                }
                let g = shift_formula(f, d.anchor(), old).unwrap_or_else(|| f.clone());
                let g = if transpose { transpose_formula(&g, old, new) } else { shift_formula(&g, old, new) };
                if let Some(g) = g {
                    *f = g;
                }
            }
            out.push(d.element(&p, sq_text(&moved), fs[0].as_deref(), fs[1].as_deref()));
        }
        Ok(out)
    }

    /// An element whose first range now starts at `to`: its formulas' relative references moved so they still
    /// point at the same cells (`None`: a formula that cannot move).
    fn reanchor(&self, el: &str, from: (u32, u32), to: (u32, u32)) -> Option<String> {
        let mut out = el.to_owned();
        for name in ["formula1", "formula2"] {
            let Some(f) = xv::el_formula(el, name).ok().flatten() else { continue };
            if f.starts_with('"') || uo_jsnum::parse::to_number(uo_jsnum::text::trim(&f)).is_finite() {
                continue;
            }
            out = xv::with_formula(&out, name, &shift_formula(&f, from, to)?).ok()?;
        }
        Some(out)
    }

    /// The validation of a cell of the active sheet.
    fn validation_at(&self, col: u32, row: u32) -> Option<Dv> {
        self.validations(self.sel.sheet).into_iter().find(|d| d.holds(col, row))
    }

    /// The input message of a cell of the active sheet (title, text), when its validation shows one.
    #[must_use]
    pub fn validation_prompt(&self, col: u32, row: u32) -> Option<(String, String)> {
        let d = self.validation_at(col, row)?;
        (d.show_input && !(d.prompt.is_empty() && d.prompt_title.is_empty())).then_some((d.prompt_title, d.prompt))
    }

    /// The items of a cell's list (its dropdown): a typed list, or the displayed values of the range a reference or a
    /// defined name gives. `None`: no list there, a hidden dropdown, or a source this editor does not read
    /// (`INDIRECT`, `OFFSET`, a formula).
    pub fn validation_list(&mut self, col: u32, row: u32) -> Option<Vec<Vec<u16>>> {
        let d = self.validation_at(col, row)?;
        if d.kind != "list" || d.hide_dropdown {
            return None;
        }
        self.list_items(&d, col, row)
    }

    fn list_items(&mut self, d: &Dv, col: u32, row: u32) -> Option<Vec<Vec<u16>>> {
        let f = d.f1.as_deref()?;
        if let Some(items) = literal_items(f) {
            return Some(items.iter().map(|s| utf16(s)).collect());
        }
        let (vi, r) = self.list_range(d, f, col, row)?;
        if self.ensure_engine().is_err() {
            return None;
        }
        let mut out = Vec::new();
        for rr in r.r1..=r.r2 {
            for cc in r.c1..=r.c2 {
                out.push(self.format_cell_text(vi, cc, rr));
            }
        }
        Some(out)
    }

    /// The view and range a list's reference gives at (`col`, `row`): `A1:A5`, `Sheet!$A$1:$A$5` or a defined name
    /// holding one (one row or one column).
    fn list_range(&self, d: &Dv, f: &str, col: u32, row: u32) -> Option<(usize, Rect)> {
        let f = uo_jsnum::text::trim(f.strip_prefix('=').unwrap_or(f));
        let sheet_vi = self.sel.sheet;
        let own = self.views.get(sheet_vi)?.sheet;
        let named = self
            .book
            .workbook
            .defined_names
            .iter()
            .filter(|n| n.name.eq_ignore_ascii_case(f))
            .min_by_key(|n| match n.local_sheet_id {
                Some(i) if i == own as f64 => 0,
                None => 1,
                Some(_) => 2,
            })
            .filter(|n| n.local_sheet_id.is_none_or(|i| i == own as f64));
        let (text, relative) = match named {
            Some(n) => (n.formula.trim_start_matches('=').to_owned(), false),
            None => (f.to_owned(), true),
        };
        let (sheet, rest) = split_sheet_ref(&text);
        let vi = match sheet {
            Some(name) => self
                .views
                .iter()
                .position(|v| self.book.workbook.sheets.get(v.sheet).is_some_and(|s| s.name.to_lowercase() == name.to_lowercase()))?,
            None => sheet_vi,
        };
        let (a, b) = rest.split_once(':').unwrap_or((rest, rest));
        let (ac, aca, ar, ara) = ref_part(a)?;
        let (bc, bca, br, bra) = ref_part(b)?;
        let (anc, anr) = d.anchor();
        let (dc, dr) = (i64::from(col) - i64::from(anc), i64::from(row) - i64::from(anr));
        let mv = |v: u32, abs: bool, by: i64, max: u32| -> Option<u32> {
            if abs || !relative {
                return Some(v);
            }
            let n = u32::try_from(i64::from(v) + by).ok()?;
            (1..=max).contains(&n).then_some(n)
        };
        let (c1, c2) = (mv(ac, aca, dc, MAX_COLS)?, mv(bc, bca, dc, MAX_COLS)?);
        let (r1, r2) = (mv(ar, ara, dr, MAX_ROWS)?, mv(br, bra, dr, MAX_ROWS)?);
        let r = Rect { c1: c1.min(c2), r1: r1.min(r2), c2: c1.max(c2), r2: r1.max(r2) };
        let one_line = r.c1 == r.c2 || r.r1 == r.r2;
        let cells = (r.c2 - r.c1 + 1).saturating_mul(r.r2 - r.r1 + 1);
        (one_line && cells <= LIST_CELLS_MAX).then_some((vi, r))
    }

    /// The check Excel makes when a value is typed in the active cell: the alert to show when `text` breaks the
    /// cell's validation (`None`: accepted, no validation, or no alert to show). A formula, a cleared cell and a
    /// source this editor cannot evaluate are accepted.
    pub fn check_entry(&mut self, text: &[u16]) -> Option<EntryAlert> {
        let (vi, col, row) = (self.sel.sheet, self.sel.col, self.sel.row);
        let d = self.validation_at(col, row)?;
        if !d.show_error || d.kind == "any" || text.is_empty() {
            return None;
        }
        if self.ensure_engine().is_err() {
            return None;
        }
        let current = self.entry_category(vi, col, row);
        let value = match self.entry_at(vi, col, row, current, text) {
            Entry::Value { value, .. } => value,
            _ => return None,
        };
        if d.allow_blank && matches!(&value, EntryValue::Text(t) if t.is_empty()) {
            return None;
        }
        let ok = self.dv_passes(vi, &d, col, row, text, &value)?;
        (!ok).then(|| EntryAlert { style: d.error_style.clone(), title: d.error_title.clone(), message: d.error.clone() })
    }

    /// Whether the value passes (`None`: a source that cannot be evaluated, accepted).
    fn dv_passes(&mut self, vi: usize, d: &Dv, col: u32, row: u32, text: &[u16], value: &EntryValue) -> Option<bool> {
        let typed = match value {
            EntryValue::Number(n) => FScalar::Num(*n),
            EntryValue::Text(t) => FScalar::Str(t.clone()),
            EntryValue::Bool(b) => FScalar::Bool(*b),
            EntryValue::Error(_) => FScalar::Null,
        };
        match d.kind.as_str() {
            "list" => {
                let items = self.list_items(d, col, row)?;
                let t = uo_text::case::to_lowercase(text).into_owned();
                let n = typed.num();
                Some(items.iter().any(|i| {
                    if uo_text::case::to_lowercase(i).as_ref() == t.as_slice() {
                        return true;
                    }
                    match (n, self.entry_at(vi, col, row, FmtCategory::General, i)) {
                        (Some(n), Entry::Value { value: EntryValue::Number(m), .. }) => n == m,
                        _ => false,
                    }
                }))
            }
            "custom" => {
                let r = self.eval_source(vi, d, d.f1.as_deref()?, col, row, Some(typed))?;
                Some(crate::grid::cf::value::truthy(Some(&r)))
            }
            kind => {
                let v = if kind == "textLength" {
                    let quoted = text.first() == Some(&39);
                    (text.len() - usize::from(quoted)) as f64
                } else {
                    let n = typed.num();
                    if n.is_none() {
                        return Some(false);
                    }
                    n?
                };
                if kind == "whole" && v.fract() != 0.0 {
                    return Some(false);
                }
                let lo = self.eval_number(vi, d, d.f1.as_deref()?, col, row)?;
                let hi = match d.operator.as_str() {
                    "between" | "notBetween" => self.eval_number(vi, d, d.f2.as_deref()?, col, row)?,
                    _ => 0.0,
                };
                Some(match d.operator.as_str() {
                    "between" => lo <= v && v <= hi,
                    "notBetween" => !(lo <= v && v <= hi),
                    "equal" => v == lo,
                    "notEqual" => v != lo,
                    "greaterThan" => v > lo,
                    "lessThan" => v < lo,
                    "greaterThanOrEqual" => v >= lo,
                    "lessThanOrEqual" => v <= lo,
                    _ => return None,
                })
            }
        }
    }

    fn eval_number(&mut self, vi: usize, d: &Dv, f: &str, col: u32, row: u32) -> Option<f64> {
        let t = uo_jsnum::text::trim(f);
        let n = uo_jsnum::parse::to_number(t);
        if !t.is_empty() && n.is_finite() {
            return Some(n);
        }
        self.eval_source(vi, d, f, col, row, None)?.num()
    }

    /// A formula of the validation evaluated at (`col`, `row`) (the typed value standing in the cell for `custom`).
    fn eval_source(&mut self, vi: usize, d: &Dv, f: &str, col: u32, row: u32, typed: Option<FScalar>) -> Option<FScalar> {
        let si = self.views.get(vi)?.sheet;
        let (ac, ar) = d.anchor();
        let now = self.opts.clock.now_serial;
        let today = uo_jsnum::math::floor(now);
        let cx = FCtx {
            col: f64::from(col),
            row: f64::from(row),
            dc: f64::from(col) - f64::from(ac),
            dr: f64::from(row) - f64::from(ar),
            today,
            seconds: uo_jsnum::math::floor((now - today) * 86_400.0 + 1e-6),
            date1904: self.book.workbook.date1904,
        };
        let own = typed.map(|v| (f64::from(col), f64::from(row), v));
        let r = crate::grid::cf::engine::eval_validation_formula(&mut self.book, si, f, cx, own)?;
        (!matches!(r, FScalar::Err(_))).then_some(r)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ranges_subtract_and_print() {
        let a = Rect { c1: 1, r1: 1, c2: 3, r2: 3 };
        let b = Rect { c1: 2, r1: 2, c2: 2, r2: 2 };
        assert_eq!(sq_text(&subtract(a, b)), "A1:C1 A3:C3 A2 C2");
        assert!(subtract(b, a).is_empty());
        assert_eq!(sq_rects("$a$1:B2  C:C"), [Rect { c1: 1, r1: 1, c2: 2, r2: 2 }, Rect { c1: 3, r1: 1, c2: 3, r2: MAX_ROWS }]);
        assert_eq!(literal_items("\"a,\"\"b\"\",c\"").unwrap(), ["a", "\"b\"", "c"]);
        assert_eq!(ref_part("$b3"), Some((2, true, 3, false)));
        assert_eq!(ref_part("B"), None);
    }
}
