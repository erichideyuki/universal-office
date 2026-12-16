//! Insert and delete of rows, columns and cells (Home > Insert / Delete, the header and cell menus), as Excel does
//! them: the cells at and after the change move, every formula of the workbook that points at them follows
//! (`uo_calc::shift`), a reference to a deleted cell becomes `#REF!`, inserted lines take the format of the line before
//! them, and the conditional formats, data validations, hyperlinks, the auto filter and the defined names move with
//! the cells (`save/lines.rs` on the worksheet XML, the names in `xl/workbook.xml`).
//!
//! The cells are rewritten through the same stored-content path as the undo (`stored.rs`), so the engine sees each
//! one as an entry; the step keeps the cells, the structure and the XML around them, and undo/redo restore all three.
//!
//! What does not move yet is refused before anything changes ([`LinesRefusal`]): tables, pivot tables, drawings,
//! charts, comments, data tables and CSE arrays the change would cut, merged cells a cell shift would cut, a filtered
//! auto filter a column change would cut, and non-empty cells an insert would push off the sheet.

use std::collections::BTreeMap;

use uo_calc::Area;
use uo_calc::JsString;
use uo_calc::key::{MAX_COL, MAX_ROW};
use uo_calc::shift::{FormulaPlace, LineShift, shift_formula, shift_sqref};
use uo_calc::store::CellKind;

use super::Session;
use super::history::{RowAttrs, SheetStep, StructSnap};
use crate::grid::Runs;
use crate::read::model::{ColDef, DefinedName};
use crate::save::lines::{FrameShift, shift_frame, shift_name};

/// Why an insert or delete was refused (nothing changed).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LinesRefusal {
    /// No worksheet is active (or a chart sheet is).
    NoSheet,
    /// The insert would push non-empty cells off the sheet.
    OffSheet,
    /// It would cut a CSE array or a data table.
    Array,
    /// It would cut merged cells (a cell shift).
    Merge,
    /// A table or pivot table is in the way.
    Table,
    /// A drawing, chart or comment is in the way (or a chart reads the sheet).
    Object,
    /// It would cut a filtered auto filter (a column change).
    Filter,
}

/// The frame text of one sheet before and after: `(workbook sheet, [prefix, suffix] before, [prefix, suffix] after)`.
type FrameStep = (usize, [Box<str>; 2], [Box<str>; 2]);
/// A moved cell: `(from, to, content code, style)`.
type MovedCell = ((u32, u32), (u32, u32), Vec<u16>, Option<f64>);
/// The formula changes of another sheet: `(view, [(row, col, code)])`.
type OtherSheet = (usize, Vec<(u32, u32, Vec<u16>)>);

/// The text of one package part before and after: `(part name, before, after)`, `None` where the part does not exist
/// (a worksheet's relationships when a hyperlink adds the first one).
pub(crate) type PartStep = (String, [Option<Box<str>>; 2]);

/// The XML of the workbook a step changed besides the cells: worksheet frames, defined names and other parts.
#[derive(Clone, Debug, PartialEq, Default)]
pub(crate) struct BookStep {
    /// The frames that changed.
    pub frames: Vec<FrameStep>,
    /// The defined names before and after.
    pub names: Option<(Vec<DefinedName>, Vec<DefinedName>)>,
    /// Other parts that changed (set before the frames are read again).
    pub parts: Vec<PartStep>,
}

impl BookStep {
    pub(crate) fn heap_bytes(&self) -> usize {
        self.frames.iter().map(|(_, b, a)| b.iter().chain(a).map(|s| s.len()).sum::<usize>()).sum::<usize>()
            + self.names.as_ref().map_or(0, |(b, a)| b.iter().chain(a).map(|d| d.name.len() + d.formula.len() + 48).sum())
            + self.parts.iter().map(|(n, t)| n.len() + t.iter().flatten().map(|s| s.len()).sum::<usize>()).sum::<usize>()
    }
}

/// `true` when `[a1, a2]` and `[b1, b2]` share an index.
fn meet(a1: u32, a2: u32, b1: u32, b2: u32) -> bool {
    a1 <= b2 && b1 <= a2
}

/// The cells of a whole sheet (0-based).
fn whole(ix: uo_calc::SheetIx) -> Area {
    Area { sheet: ix, r1: 0, c1: 0, r2: MAX_ROW, c2: MAX_COL }
}

/// A content code (`stored.rs`) after the change: the formula (and a CSE array's area) moved; `None`: no formula or
/// unchanged.
fn shift_code(code: &[u16], place: &FormulaPlace<'_>, sh: &LineShift) -> Option<Vec<u16>> {
    let eq = code.iter().position(|&u| u == u16::from(b'='))?;
    if eq != 0 && code[0] != u16::from(b'~') {
        return None;
    }
    let head = &code[..eq];
    let text = JsString::from_utf16(&code[eq + 1..]);
    let new_text = shift_formula(text.as_js(), place, sh);
    // `~a[ref]=`: the CSE area moves with the cells
    let mut new_head = head.to_vec();
    if let (Some(o), Some(c)) = (head.iter().position(|&u| u == u16::from(b'[')), head.iter().position(|&u| u == u16::from(b']')))
        && place.on_target
        && o < c
    {
        let r = String::from_utf16_lossy(&head[o + 1..c]);
        if let Some(n) = shift_sqref(&r, sh) {
            new_head = head[..=o].iter().copied().chain(n.encode_utf16()).chain(head[c..].iter().copied()).collect();
        }
    }
    if new_text.is_none() && new_head == head {
        return None;
    }
    let mut out = new_head;
    out.push(u16::from(b'='));
    match new_text {
        Some(t) => out.extend(t.as_js().units()),
        None => out.extend_from_slice(&code[eq + 1..]),
    }
    Some(out)
}

/// The most cells an insert gives the format of the line before them.
const MAX_INHERITED: usize = 1 << 20;

/// A content code of an array formula (`~a…`).
fn is_array(code: &[u16]) -> bool {
    code.first() == Some(&u16::from(b'~'))
}

/// A [`Runs`] after the change of its axis; inserted lines take the value of the line before (`inherit`).
fn shift_runs<T: Copy + PartialEq + Default>(runs: &Runs<T>, sh: &LineShift, inherit: bool) -> Runs<T> {
    let mut out = Runs::default();
    for &(a, b, v) in runs.runs() {
        // 1-based runs, 0-based shift
        if let Some((s, e)) = sh.span(a - 1, b - 1) {
            out.set(s + 1, e + 1, v);
        }
    }
    if sh.insert && sh.band.is_none() {
        // a run across the insertion point grew over the new lines: they take the line before's value, or none
        let (first, last) = (sh.at + 1, sh.at + sh.count);
        let mut carved = Runs::default();
        for &(a, b, v) in out.runs() {
            if a < first {
                carved.set(a, b.min(first - 1), v);
            }
            if b > last {
                carved.set(a.max(last + 1), b, v);
            }
        }
        if inherit
            && sh.at > 0
            && let Some(v) = runs.get(sh.at)
        {
            carved.set(first, last, v);
        }
        out = carved;
    }
    out
}

/// The `<col>` definitions after a column change (inserted columns take the definition of the column before them).
fn shift_cols(cols: &[ColDef], sh: &LineShift) -> Vec<ColDef> {
    let mut out: Vec<ColDef> = Vec::with_capacity(cols.len() + 1);
    for c in cols {
        if !(c.min.is_finite() && c.max.is_finite() && c.min >= 1.0 && c.max >= c.min) {
            out.push(c.clone());
            continue;
        }
        let (a, b) = (c.min as u32 - 1, (c.max as u32).min(MAX_COL + 1) - 1);
        if let Some((s, e)) = sh.span(a, b) {
            out.push(ColDef { min: f64::from(s + 1), max: f64::from(e + 1), ..c.clone() });
        }
    }
    if sh.insert && sh.at > 0 {
        // the column before the block (its new place is the same): an extending definition already covers the block
        let before = f64::from(sh.at);
        if let Some(c) = out.iter().find(|c| c.min <= before && c.max >= before).cloned()
            && c.max < before + 1.0
        {
            let at = out.iter().position(|x| x.min > before).unwrap_or(out.len());
            out.insert(at, ColDef { min: before + 1.0, max: before + f64::from(sh.count), ..c });
        }
        // the new columns are never hidden (as the rows): a hidden definition over them is split around them
        let (a, b) = (before + 1.0, before + f64::from(sh.count));
        if let Some(i) = out.iter().position(|c| c.hidden && c.min <= b && c.max >= a) {
            let c = out.remove(i);
            let mut parts = Vec::with_capacity(3);
            if c.min < a {
                parts.push(ColDef { max: a - 1.0, ..c.clone() });
            }
            parts.push(ColDef {
                min: if c.min > a { c.min } else { a },
                max: if c.max < b { c.max } else { b },
                hidden: false,
                ..c.clone()
            });
            if c.max > b {
                parts.push(ColDef { min: b + 1.0, ..c });
            }
            out.splice(i..i, parts);
        }
    }
    out
}

/// The row attributes after a row change (inserted rows take the format and height of the row before them, not its
/// hidden state).
fn shift_rows(rows: &[(u32, RowAttrs)], sh: &LineShift) -> Vec<(u32, RowAttrs)> {
    let mut out: Vec<(u32, RowAttrs)> = rows.iter().filter_map(|&(r, a)| sh.line(r - 1).map(|n| (n + 1, a))).collect();
    if sh.insert
        && sh.at > 0
        && let Some(&(_, a)) = rows.iter().find(|x| x.0 == sh.at)
    {
        let a = RowAttrs { hidden: false, ..a };
        out.extend((1..=sh.count).map(|k| (sh.at + k, a)));
    }
    out.sort_by_key(|x| x.0);
    out
}

impl Session {
    /// Insert Sheet Rows (`cols` false) or Columns: as many as the selection spans, before it.
    pub fn insert_lines(&mut self, cols: bool) -> Result<(), LinesRefusal> {
        let r = self.sel.range;
        let (a, b) = if cols { (r.c1, r.c2) } else { (r.r1, r.r2) };
        let sh = LineShift { cols, at: a.saturating_sub(1), count: b.saturating_sub(a) + 1, insert: true, band: None };
        self.shift_lines(sh, if cols { "insertCols" } else { "insertRows" })
    }

    /// Delete Sheet Rows (`cols` false) or Columns: the lines of the selection.
    pub fn delete_lines(&mut self, cols: bool) -> Result<(), LinesRefusal> {
        let r = self.sel.range;
        let (a, b) = if cols { (r.c1, r.c2) } else { (r.r1, r.r2) };
        let sh = LineShift { cols, at: a.saturating_sub(1), count: b.saturating_sub(a) + 1, insert: false, band: None };
        self.shift_lines(sh, if cols { "deleteCols" } else { "deleteRows" })
    }

    /// Insert Cells: the selection's cells shifted down (`right` false) or right. A selection of whole rows (columns)
    /// inserts lines.
    pub fn insert_cells(&mut self, right: bool) -> Result<(), LinesRefusal> {
        self.cells_op(right, true)
    }

    /// Delete Cells: the cells below (`left` false) or to the right shifted into the selection.
    pub fn delete_cells(&mut self, left: bool) -> Result<(), LinesRefusal> {
        self.cells_op(left, false)
    }

    fn cells_op(&mut self, cols: bool, insert: bool) -> Result<(), LinesRefusal> {
        let r = self.sel.range;
        let (a, b, x, y, full) = if cols {
            (r.c1, r.c2, r.r1, r.r2, r.r1 <= 1 && r.r2 >= super::MAX_ROWS)
        } else {
            (r.r1, r.r2, r.c1, r.c2, r.c1 <= 1 && r.c2 >= super::MAX_COLS)
        };
        let band = (!full).then(|| (x.saturating_sub(1), y.saturating_sub(1)));
        let sh = LineShift { cols, at: a.saturating_sub(1), count: b.saturating_sub(a) + 1, insert, band };
        let label = match (insert, full, cols) {
            (true, true, true) => "insertCols",
            (true, true, false) => "insertRows",
            (false, true, true) => "deleteCols",
            (false, true, false) => "deleteRows",
            (true, false, _) => "insertCells",
            (false, false, _) => "deleteCells",
        };
        self.shift_lines(sh, label)
    }

    /// Whether an area (0-based) lies in the part of the sheet the change moves or deletes.
    fn in_zone(sh: &LineShift, r1: u32, c1: u32, r2: u32, c2: u32) -> bool {
        let (along_end, x1, x2) = if sh.cols { (c2, r1, r2) } else { (r2, c1, c2) };
        along_end >= sh.at && sh.band.is_none_or(|(a, b)| meet(x1, x2, a, b))
    }

    /// The refusals of [`LinesRefusal`], checked before anything changes.
    fn check_lines(&mut self, vi: usize, sh: &LineShift, name: &str) -> Result<(), LinesRefusal> {
        let si = self.views[vi].sheet;
        let ix = self.ix(vi);
        let area = |s: &str| uo_calc::a1::a1_to_area(JsString::from_str_js(s).as_js(), ix);
        let Some(Some(ws)) = self.book.sheets.get(si) else { return Err(LinesRefusal::NoSheet) };
        if ws.chartsheet.is_some() {
            return Err(LinesRefusal::NoSheet);
        }
        for r in ws.tables.iter().map(|t| &t.r#ref).chain(ws.pivots.iter().map(|p| &p.r#ref)) {
            if area(r).is_none_or(|a| Self::in_zone(sh, a.r1, a.c1, a.r2, a.c2)) {
                return Err(LinesRefusal::Table);
            }
        }
        for c in &ws.comments {
            if area(&c.r#ref).is_some_and(|a| Self::in_zone(sh, a.r1, a.c1, a.r2, a.c2)) {
                return Err(LinesRefusal::Object);
            }
        }
        let anchors = ws.drawings.iter().map(|d| &d.anchor).chain(ws.charts.iter().map(|c| &c.anchor));
        for an in anchors {
            // saturating casts: a negative or NaN anchor counts as line 0
            let (fr, fc, tr, tc) = (an.from.row as u32, an.from.col as u32, an.to.row as u32, an.to.col as u32);
            if Self::in_zone(sh, fr, fc, fr.max(tr), fc.max(tc)) {
                return Err(LinesRefusal::Object);
            }
        }
        // a chart anywhere that reads the sheet would keep its old ranges
        let lower = name.to_lowercase();
        let reads = |xml: &str| {
            let x = xml.to_lowercase();
            x.contains(&format!("{lower}!")) || x.contains(&format!("'{}'!", lower.replace('\'', "''")))
        };
        if self.book.sheets.iter().flatten().any(|w| w.charts.iter().any(|c| reads(&c.chart_xml))) {
            return Err(LinesRefusal::Object);
        }
        // a pivot cache anywhere whose source is on the sheet would keep its old range
        let caches: Vec<String> =
            self.book.pkg.part_names().filter(|p| p.to_ascii_lowercase().contains("pivotcachedefinition")).map(str::to_owned).collect();
        for part in caches {
            let Ok(Some(xml)) = self.book.pkg.part_text(&part) else { continue };
            let Some([sheet, r, dn]) = crate::save::lines::pivot_source(&xml) else { continue };
            let hit = match (sheet, dn) {
                (Some(s), _) => {
                    s.eq_ignore_ascii_case(name) && r.as_deref().and_then(area).is_none_or(|a| Self::in_zone(sh, a.r1, a.c1, a.r2, a.c2))
                }
                // a named source: a defined name that reads the sheet (a table source is checked with the tables)
                (None, Some(n)) => self.book.workbook.defined_names.iter().any(|d| d.name.eq_ignore_ascii_case(&n) && reads(&d.formula)),
                (None, None) => false,
            };
            if hit {
                return Err(LinesRefusal::Table);
            }
        }
        // the filter columns of an auto filter are numbered from its first column
        if sh.cols
            && let Some(af) = ws.auto_filter.as_ref().and_then(|f| area(&f.r#ref))
        {
            let cut = if sh.insert { sh.at > af.c1 && sh.at <= af.c2 } else { meet(sh.at, sh.at + sh.count - 1, af.c1, af.c2) };
            let filtered = self.book.frames.get(si).and_then(Option::as_ref).is_some_and(|f| f.suffix.contains("filterColumn"));
            if cut && filtered {
                return Err(LinesRefusal::Filter);
            }
        }
        // a cell shift cannot cut a merge across the band
        if let Some((x, y)) = sh.band {
            for m in &ws.merges {
                let Some(a) = area(m) else { continue };
                let (cx1, cx2) = if sh.cols { (a.r1, a.r2) } else { (a.c1, a.c2) };
                if Self::in_zone(sh, a.r1, a.c1, a.r2, a.c2) && !(cx1 >= x && cx2 <= y) {
                    return Err(LinesRefusal::Merge);
                }
            }
        }
        // arrays and data tables
        if self.ensure_engine().is_err() {
            return Err(LinesRefusal::NoSheet);
        }
        let mut formulas = Vec::new();
        self.book.store.each(whole(ix), |r, c, raw| {
            if raw.kind.has(CellKind::HAS_FORMULA) {
                formulas.push((r, c));
            }
        });
        if let Some(e) = self.book.engine.as_ref() {
            for (r, c) in formulas {
                let Some(info) = e.formula_info(ix, r, c) else { continue };
                // a data table's input cells are not rewritten: refused wherever it is on the sheet
                if info.data_table {
                    return Err(LinesRefusal::Array);
                }
                if !info.array || info.dynamic {
                    continue;
                }
                let Some(a) = info.area else { continue };
                if (a.r1 == a.r2 && a.c1 == a.c2) || !Self::in_zone(sh, a.r1, a.c1, a.r2, a.c2) {
                    continue;
                }
                let ((p1, p2), (x1, x2)) = if sh.cols { ((a.c1, a.c2), (a.r1, a.r2)) } else { ((a.r1, a.r2), (a.c1, a.c2)) };
                let whole_band = sh.span_in_band(x1, x2);
                let cut = if sh.insert {
                    sh.at > p1 && sh.at <= p2
                } else {
                    let (d1, d2) = (sh.at, sh.at + sh.count - 1);
                    meet(p1, p2, d1, d2) && !(d1 <= p1 && d2 >= p2)
                };
                if cut || !whole_band {
                    return Err(LinesRefusal::Array);
                }
            }
        }
        // an insert pushes the last lines off the sheet: only empty ones
        if sh.insert {
            let first_lost = sh.max() + 1 - sh.count.min(sh.max() + 1);
            let lost = if sh.cols {
                Area { sheet: ix, r1: 0, c1: first_lost, r2: MAX_ROW, c2: MAX_COL }
            } else {
                Area { sheet: ix, r1: first_lost, c1: 0, r2: MAX_ROW, c2: MAX_COL }
            };
            let mut at = Vec::new();
            self.book.store.each(lost, |r, c, _| {
                if sh.in_band(if sh.cols { r } else { c }) {
                    at.push((r, c));
                }
            });
            if at.into_iter().any(|(r, c)| self.cell_filled(vi, c + 1, r + 1)) {
                return Err(LinesRefusal::OffSheet);
            }
        }
        Ok(())
    }

    /// The structure after the change: columns, row attributes, sizes, hidden lines and merges.
    fn shifted_struct(&self, before: &StructSnap, sh: &LineShift, ix: uo_calc::SheetIx) -> StructSnap {
        let mut st = before.clone();
        let mut merges = Vec::with_capacity(st.merges.len());
        for m in &st.merges {
            let Some(a) = uo_calc::a1::a1_to_area(JsString::from_str_js(m).as_js(), ix) else {
                merges.push(m.clone());
                continue;
            };
            let (x1, x2) = if sh.cols { (a.r1, a.r2) } else { (a.c1, a.c2) };
            if !sh.span_in_band(x1, x2) {
                merges.push(m.clone());
                continue;
            }
            let Some(n) = shift_sqref(m, sh) else { continue };
            // a merge left one cell wide and high is no merge
            if uo_calc::a1::a1_to_area(JsString::from_str_js(&n).as_js(), ix).is_some_and(|b| b.r1 == b.r2 && b.c1 == b.c2) {
                continue;
            }
            merges.push(n);
        }
        st.merges = merges;
        if sh.band.is_some() {
            return st;
        }
        if sh.cols {
            st.cols = shift_cols(&before.cols, sh);
            st.col_widths = shift_runs(&before.col_widths, sh, true);
            st.hidden_cols = shift_runs(&before.hidden_cols, sh, false);
        } else {
            st.rows = shift_rows(&before.rows, sh);
            st.row_heights = shift_runs(&before.row_heights, sh, true);
            st.hidden_rows = shift_runs(&before.hidden_rows, sh, false);
        }
        st
    }

    /// The change itself (`label`: the undo entry).
    fn shift_lines(&mut self, sh: LineShift, label: &'static str) -> Result<(), LinesRefusal> {
        let vi = self.sel.sheet;
        if vi >= self.views.len() || sh.count == 0 || sh.at > sh.max() {
            return Err(LinesRefusal::NoSheet);
        }
        if self.editing.is_some() {
            self.commit_edit();
        }
        let si = self.views[vi].sheet;
        let ix = self.ix(vi);
        let name = self.book.workbook.sheets.get(si).map(|s| s.name.clone()).unwrap_or_default();
        self.check_lines(vi, &sh, &name)?;
        let target = JsString::from_str_js(&name);

        // every cell of the sheet, and every formula cell of the others
        let mut cells: Vec<(u32, u32)> = Vec::new();
        self.book.store.each(whole(ix), |r, c, _| cells.push((r, c)));
        let mut writes: BTreeMap<(u32, u32), (Vec<u16>, Option<f64>)> = BTreeMap::new();
        let mut moved: Vec<MovedCell> = Vec::new();
        let mut inherit: Vec<(u32, f64)> = Vec::new();
        for &(r, c) in &cells {
            let (along, across) = if sh.cols { (c, r) } else { (r, c) };
            let style = self.cell_style(vi, c + 1, r + 1);
            if sh.insert
                && sh.at > 0
                && along == sh.at - 1
                && sh.in_band(across)
                && let Some(s) = style
            {
                inherit.push((across, s));
            }
            let moving = along >= sh.at && sh.in_band(across);
            let has_formula = self.has_formula_cell(vi, c + 1, r + 1);
            if !moving && !has_formula {
                continue;
            }
            let code = self.content_code(vi, c + 1, r + 1);
            if !moving {
                let place = FormulaPlace { from: (r, c), to: (r, c), on_target: true, target: target.as_js() };
                if let Some(n) = shift_code(&code, &place, &sh) {
                    writes.insert((r, c), (n, style));
                }
                continue;
            }
            let to = sh.cell(r, c);
            let code = match to {
                Some(to) => {
                    let place = FormulaPlace { from: (r, c), to, on_target: true, target: target.as_js() };
                    shift_code(&code, &place, &sh).unwrap_or(code)
                }
                None => Vec::new(),
            };
            if let Some(to) = to {
                moved.push(((r, c), to, code, style));
            } else {
                writes.insert((r, c), (Vec::new(), None));
            }
        }
        for (from, _, _, _) in &moved {
            writes.entry(*from).or_insert((Vec::new(), None));
        }
        for (_, to, code, style) in moved {
            writes.insert(to, (code, style));
        }
        // inserted lines take the format of the line before them ("Format Same As Above / Left"), within a bound of
        // cells (a block inserted down most of the sheet under a styled row would otherwise take millions of writes)
        if inherit.len().saturating_mul(sh.count as usize) > MAX_INHERITED {
            inherit.clear();
        }
        for (across, s) in inherit {
            for k in 0..sh.count {
                let along = sh.at + k;
                let pos = if sh.cols { (across, along) } else { (along, across) };
                let e = writes.entry(pos).or_insert((Vec::new(), None));
                if e.0.is_empty() {
                    e.1 = Some(s);
                }
            }
        }
        // formulas of the other sheets that read this one
        let mut others: Vec<OtherSheet> = Vec::new();
        for ov in 0..self.views.len() {
            if ov == vi {
                continue;
            }
            let oix = self.ix(ov);
            let mut fs = Vec::new();
            self.book.store.each(whole(oix), |r, c, raw| {
                if raw.kind.has(CellKind::HAS_FORMULA) {
                    fs.push((r, c));
                }
            });
            let mut out = Vec::new();
            for (r, c) in fs {
                let code = self.content_code(ov, c + 1, r + 1);
                let place = FormulaPlace { from: (r, c), to: (r, c), on_target: false, target: target.as_js() };
                if let Some(n) = shift_code(&code, &place, &sh) {
                    out.push((c + 1, r + 1, n));
                }
            }
            if !out.is_empty() {
                others.push((ov, out));
            }
        }

        // the XML around the cells and the names
        let mut book = super::lines::BookStep::default();
        for v in 0..self.views.len() {
            let s = self.views[v].sheet;
            let Some(f) = self.book.frames.get(s).and_then(Option::as_ref) else { continue };
            let fs = FrameShift { sh, on_target: v == vi, target: &name };
            let p = shift_frame(&f.prefix, &fs).ok().flatten();
            let x = shift_frame(&f.suffix, &fs).ok().flatten();
            if p.is_some() || x.is_some() {
                let before = [f.prefix.clone(), f.suffix.clone()];
                let after = [
                    p.map_or_else(|| f.prefix.clone(), String::into_boxed_str),
                    x.map_or_else(|| f.suffix.clone(), String::into_boxed_str),
                ];
                book.frames.push((s, before, after));
            }
        }
        let names = self.book.workbook.defined_names.clone();
        let mut new_names = names.clone();
        let mut renamed = false;
        for d in &mut new_names {
            if let Some(f) = shift_name(&d.formula, &sh, &name) {
                d.formula = f;
                renamed = true;
            }
        }
        if renamed {
            book.names = Some((names, new_names));
        }

        // apply, recording the step
        let at: Vec<(u32, u32)> = writes.keys().map(|&(r, c)| (c + 1, r + 1)).collect();
        let pending = self.begin_cells(vi, &at);
        let mut other_pending = Vec::new();
        for (ov, out) in &others {
            let at: Vec<(u32, u32)> = out.iter().map(|&(c, r, _)| (c, r)).collect();
            other_pending.push((*ov, self.begin_cells(*ov, &at)));
        }
        let before = self.struct_snap(vi);
        let after = self.shifted_struct(&before, &sh, ix);

        let batch = self.begin_batch();
        self.clear_scope = Some(super::Rect { c1: 1, r1: 1, c2: super::MAX_COLS, r2: super::MAX_ROWS });
        self.restore_struct(vi, &after);
        // emptied cells first, and every array that is rewritten (a multi-cell array takes no write over itself)
        for (&(r, c), (code, _)) in &writes {
            if code.is_empty() || is_array(code) {
                self.restore_stored(vi, c + 1, r + 1, &[]);
            }
        }
        for (&(r, c), (code, _)) in &writes {
            if !code.is_empty() {
                self.restore_stored(vi, c + 1, r + 1, code);
            }
        }
        for (&(r, c), (_, style)) in &writes {
            let (col, row) = (c + 1, r + 1);
            let exists = self.cell_exists(vi, col, row);
            match *style {
                None => {
                    if exists {
                        self.put_style(vi, col, row, None);
                        self.drop_if_empty(vi, col, row);
                    }
                }
                Some(s) => {
                    if !exists {
                        self.ensure_cell(vi, col, row);
                    }
                    self.put_style(vi, col, row, Some(s));
                }
            }
        }
        for (ov, out) in &others {
            for (c, r, code) in out {
                if is_array(code) {
                    self.restore_stored(*ov, *c, *r, &[]);
                }
                self.restore_stored(*ov, *c, *r, code);
            }
            self.dirty_sheets.insert(*ov);
        }
        self.prune_file_order(ix.0 as usize);
        self.clear_scope = None;
        self.end_batch(batch);
        self.apply_book_step(&book, true);

        let (cells_step, _) = self.finish_cells(vi, pending);
        let mut steps =
            vec![SheetStep { sheet: vi, cells: Some(cells_step), before: Some(Box::new(before)), after: Some(Box::new(after)) }];
        for (ov, p) in other_pending {
            let (c, _) = self.finish_cells(ov, p);
            steps.push(SheetStep { sheet: ov, cells: Some(c), before: None, after: None });
        }
        let extra = (!book.frames.is_empty() || book.names.is_some()).then(|| Box::new(book));
        self.push_undo_with(label, steps, extra);
        // the extents grow with an insert
        let g = &mut self.views[vi].grid;
        if sh.insert && sh.band.is_none() {
            if sh.cols {
                g.max_col = g.max_col.saturating_add(sh.count).min(super::MAX_COLS);
            } else {
                g.max_row = g.max_row.saturating_add(sh.count).min(super::MAX_ROWS);
            }
        }
        self.dirty_sheets.insert(vi);
        self.fit_rows(vi);
        self.after_cells();
        Ok(())
    }

    /// One side of a [`BookStep`]: the frames, the sheet model read from them, the names (the engine is rebuilt
    /// around new names).
    pub(crate) fn apply_book_step(&mut self, step: &BookStep, after: bool) {
        // the parts first: a frame read again resolves its hyperlinks through them
        for (name, t) in &step.parts {
            match &t[usize::from(after)] {
                Some(text) => self.book.pkg.set_part_text(name.clone(), text.to_string()),
                None => {
                    self.book.pkg.remove_part(name);
                }
            }
        }
        for (si, b, a) in &step.frames {
            let side = if after { a } else { b };
            if let Some(Some(f)) = self.book.frames.get_mut(*si) {
                f.prefix = side[0].clone();
                f.suffix = side[1].clone();
            }
            self.reread_frame(*si);
            if let Some(v) = self.view_of_sheet(*si) {
                self.dirty_sheets.insert(v);
            }
        }
        if let Some((b, a)) = &step.names {
            let (names, other) = if after { (a, b) } else { (b, a) };
            // a name the other side has and this one lacks goes (Page Setup's cleared print area)
            let gone: Vec<(String, Option<f64>)> = other
                .iter()
                .filter(|o| !names.iter().any(|n| n.local_sheet_id == o.local_sheet_id && n.name.eq_ignore_ascii_case(&o.name)))
                .map(|o| (o.name.clone(), o.local_sheet_id))
                .collect();
            self.book.workbook.defined_names = names.clone();
            let _ = crate::save::calc::update_defined_names(&mut self.book.pkg, names, &gone);
            self.book.engine = None;
            let _ = self.ensure_engine();
            self.recalculate();
        }
    }

    /// The parts of the sheet model that live in the frame's XML (hyperlinks, conditional formats, list
    /// validations, the auto filter, ignored errors), read again.
    fn reread_frame(&mut self, si: usize) {
        let Some(Some(f)) = self.book.frames.get(si) else { return };
        let text =
            if f.has_sheet_data { format!("{}<{}{}/>{}", f.prefix, f.data_name, f.data_attrs, f.suffix) } else { f.prefix.to_string() };
        let part = f.part.to_string();
        let opts = self.book.pkg.limits().bounded(&crate::read::SHEET_XML);
        let Ok(dom) = uo_opc::xml::parse(text, &opts) else { return };
        let Ok(ws) = crate::read::sheet::read_worksheet_frame(&self.book.pkg, &part, dom.root(), &self.book.cx) else { return };
        if let Some(Some(w)) = self.book.sheets.get_mut(si) {
            w.hyperlinks = ws.hyperlinks;
            w.cond_formats = ws.cond_formats;
            w.list_validations = ws.list_validations;
            w.auto_filter = ws.auto_filter;
            w.ignore_number_as_text = ws.ignore_number_as_text;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codes_move_formulas_and_cse_areas() {
        let sh = LineShift { cols: false, at: 1, count: 1, insert: true, band: None };
        let t = JsString::from_str_js("Plan1");
        let u = |s: &str| s.encode_utf16().collect::<Vec<u16>>();
        let place = FormulaPlace { from: (3, 0), to: (4, 0), on_target: true, target: t.as_js() };
        assert_eq!(shift_code(&u("=A1+A3"), &place, &sh), Some(u("=A1+A4")));
        assert_eq!(shift_code(&u("~a[A4:B5]=A3:B4*2"), &place, &sh), Some(u("~a[A5:B6]=A4:B5*2")));
        assert_eq!(shift_code(&u("'=texto"), &place, &sh), None);
        assert_eq!(shift_code(&u("12"), &place, &sh), None);
    }

    #[test]
    fn runs_rows_and_cols_follow() {
        let sh = LineShift { cols: false, at: 2, count: 2, insert: true, band: None };
        let mut r: Runs<f64> = Runs::default();
        r.set(2, 2, 30.0);
        r.set(5, 6, 40.0);
        let n = shift_runs(&r, &sh, true);
        let vals = |x: &Runs<f64>| (1..=9).map(|i| x.get(i)).collect::<Vec<_>>();
        assert_eq!(vals(&n), [None, Some(30.0), Some(30.0), Some(30.0), None, None, Some(40.0), Some(40.0), None]);
        let del = LineShift { cols: false, at: 1, count: 1, insert: false, band: None };
        assert_eq!(vals(&shift_runs(&r, &del, true)), [None, None, None, Some(40.0), Some(40.0), None, None, None, None]);
        let cols = vec![ColDef { min: 1.0, max: 2.0, width: Some(20.0), ..ColDef::default() }];
        let ins = LineShift { cols: true, at: 2, count: 1, insert: true, band: None };
        let out = shift_cols(&cols, &ins);
        assert_eq!(out.len(), 2);
        assert_eq!((out[1].min, out[1].max, out[1].width), (3.0, 3.0, Some(20.0)));
    }
}
