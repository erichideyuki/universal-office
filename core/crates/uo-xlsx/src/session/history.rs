//! Undo/redo as the TS CHANGE SET (`universal-sheet.ts:1900-2062`): `record`, `pushUndo`, `snapCells`,
//! `structSnap`, `restoreSnaps`, `restoreStruct`, `restoreSelection`. Bounded by 100 entries (`UNDO_LIMIT`, Excel's
//! depth) and a byte cap (1 GiB native, 64 MiB wasm32; oldest dropped first, the newest step always kept).
//!
//! SH5: a step keeps the same content as the TS entry (per touched cell the edit text, `cell.style` and whether it
//! existed, before and after; the structure), stored as compact lanes ([`super::lanes`]: a few bytes per cell instead
//! of ≈ 130 B); [`UndoEntry::before`] / [`UndoEntry::after`] decode it into the TS records.

use uo_calc::store::RowMeta;

use super::lanes::{Cells, Pending};
use super::{Rect, Selection, Session};
use crate::grid::Runs;
use crate::read::model::{ColDef, PaneInfo};

/// Bounds of the history (SH5: Excel keeps 100 steps and showed no memory cap up to ≈ 0.8 GB of history; the hosts
/// may override both through [`super::SessionOpts::history`]).
#[derive(Clone, Copy, Debug)]
pub struct HistoryLimits {
    /// Steps (100, the TS and Excel).
    pub max_steps: usize,
    /// Bytes of all entries (undo + redo; the oldest undo entries go first, the newest stays even alone over it).
    pub max_bytes: usize,
}

impl HistoryLimits {
    /// The byte cap of a wasm32 build (the browser's memory, the iOS budget): 64 MiB.
    pub const WASM_MAX_BYTES: usize = 64 << 20;
    /// The byte cap of a native build: 1 GiB.
    pub const NATIVE_MAX_BYTES: usize = 1 << 30;
}

impl Default for HistoryLimits {
    fn default() -> Self {
        let max_bytes = if cfg!(target_arch = "wasm32") { Self::WASM_MAX_BYTES } else { Self::NATIVE_MAX_BYTES };
        HistoryLimits { max_steps: 100, max_bytes }
    }
}

/// One cell before/after an action (`CellSnap`, `universal-sheet.ts:4436`): what a step restores, decoded.
#[derive(Clone, Debug, PartialEq)]
pub struct CellSnap {
    /// 1-based column.
    pub col: u32,
    /// 1-based row.
    pub row: u32,
    /// What the step restores as the cell's content (UTF-16): under the TS rules the bar's edit text, re-entered;
    /// under Excel's ([`crate::rules::SheetRules::ts_undo_reenters_text`] off) the code of the stored content
    /// (`session/stored.rs`: a number's shortest round-trip text, `'` + a text, `=` + a canonical formula…).
    pub edit: Vec<u16>,
    /// `cell.style` (`None` = absent).
    pub style: Option<f64>,
    /// The cell existed.
    pub exists: bool,
}

/// The attributes of a `<row>` a structural snapshot keeps (`RowMeta` of the TS snapshot).
#[derive(Clone, Copy, Debug, PartialEq, Default)]
pub struct RowAttrs {
    /// `height`.
    pub height: Option<f64>,
    /// `customHeight`.
    pub custom_height: bool,
    /// `hidden`.
    pub hidden: bool,
    /// `style`.
    pub style: Option<f64>,
    /// `customFormat`.
    pub custom_format: bool,
}

/// The structure of a sheet (`StructSnap`): columns, row attributes, merges, pane, grid lines and the view's sizes.
#[derive(Clone, Debug, PartialEq)]
pub struct StructSnap {
    /// `ws.cols`.
    pub cols: Vec<ColDef>,
    /// Rows with attributes `(row 1-based, attrs)`, ascending.
    pub rows: Vec<(u32, RowAttrs)>,
    /// `ws.merges`.
    pub merges: Vec<String>,
    /// `ws.pane`.
    pub pane: Option<PaneInfo>,
    /// `showGridLines`.
    pub show_grid_lines: bool,
    /// `colWidths` (px).
    pub col_widths: Runs<f64>,
    /// `rowHeights` (px).
    pub row_heights: Runs<f64>,
    /// `hiddenCols`.
    pub hidden_cols: Runs<bool>,
    /// `hiddenRows`.
    pub hidden_rows: Runs<bool>,
    /// `frozenCols`.
    pub frozen_cols: u32,
    /// `frozenRows`.
    pub frozen_rows: u32,
}

impl StructSnap {
    fn heap_bytes(&self) -> usize {
        std::mem::size_of::<StructSnap>()
            + self.cols.capacity() * std::mem::size_of::<ColDef>()
            + self.rows.capacity() * std::mem::size_of::<(u32, RowAttrs)>()
            + self.merges.iter().map(|m| m.capacity() + std::mem::size_of::<String>()).sum::<usize>()
            + (self.col_widths.runs().len() + self.row_heights.runs().len()) * 24
            + (self.hidden_cols.runs().len() + self.hidden_rows.runs().len()) * 12
    }
}

/// One sheet of an undo entry, decoded (`SheetSnap` of the TS).
#[derive(Clone, Debug, PartialEq)]
pub struct SheetSnap {
    /// View index.
    pub sheet: usize,
    /// Cells (`None`: a structural-only entry).
    pub cells: Option<Vec<CellSnap>>,
    /// The structure.
    pub structure: Option<Box<StructSnap>>,
}

/// One sheet of a step as kept: the cells of both sides in lanes, the structure before and after.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct SheetStep {
    pub(crate) sheet: usize,
    pub(crate) cells: Option<Cells>,
    pub(crate) before: Option<Box<StructSnap>>,
    pub(crate) after: Option<Box<StructSnap>>,
}

impl SheetStep {
    fn heap_bytes(&self) -> usize {
        std::mem::size_of::<SheetStep>()
            + self.cells.as_ref().map_or(0, Cells::heap_bytes)
            + self.before.as_ref().map_or(0, |s| s.heap_bytes())
            + self.after.as_ref().map_or(0, |s| s.heap_bytes())
    }

    fn snap(&self, after: bool) -> SheetSnap {
        SheetSnap {
            sheet: self.sheet,
            cells: self.cells.as_ref().map(|c| c.snaps(after)),
            structure: if after { self.after.clone() } else { self.before.clone() },
        }
    }
}

/// One undo step (`UndoEntry`).
#[derive(Clone, Debug, PartialEq)]
pub struct UndoEntry {
    /// Label key of the action (`typing`, `format`, `merge`…).
    pub label: &'static str,
    /// The selection after the action (restored by undo and redo).
    pub sel: Selection,
    /// Bytes this entry holds (the byte cap's measure: the heap it owns).
    pub bytes: usize,
    pub(crate) sheets: Vec<SheetStep>,
    /// The XML of the workbook the step changed besides the cells (insert/delete of lines).
    pub(crate) extra: Option<Box<super::lines::BookStep>>,
}

impl UndoEntry {
    /// What undo restores, per sheet (the TS `before`, decoded).
    #[must_use]
    pub fn before(&self) -> Vec<SheetSnap> {
        self.sheets.iter().map(|s| s.snap(false)).collect()
    }

    /// What redo restores, per sheet (the TS `after`, decoded).
    #[must_use]
    pub fn after(&self) -> Vec<SheetSnap> {
        self.sheets.iter().map(|s| s.snap(true)).collect()
    }

    /// Cells of the step (one side, all sheets).
    #[must_use]
    pub fn cells(&self) -> usize {
        self.sheets.iter().map(|s| s.cells.as_ref().map_or(0, Cells::len)).sum()
    }

    fn measure(&mut self) {
        self.bytes = std::mem::size_of::<UndoEntry>()
            + self.sheets.capacity() * std::mem::size_of::<SheetStep>()
            + self.sheets.iter().map(|s| s.heap_bytes() - std::mem::size_of::<SheetStep>()).sum::<usize>()
            + self.extra.as_ref().map_or(0, |x| x.heap_bytes());
    }
}

impl Session {
    /// `snapCells(sheet, at)` of one cell.
    fn snap_cell(&mut self, vi: usize, col: u32, row: u32) -> CellSnap {
        let exists = self.cell_exists(vi, col, row);
        let edit = if self.opts.rules.ts_undo_reenters_text {
            if exists { self.bar_text(vi, col, row).edit } else { Vec::new() }
        } else {
            // Excel's undo: the stored content (`super::stored`)
            self.content_code(vi, col, row)
        };
        CellSnap { col, row, edit, style: self.cell_style(vi, col, row), exists }
    }

    /// `snapCells(sheet, at)` before an operation: the positions and the before side (no cells for a missing view).
    pub(crate) fn begin_cells(&mut self, vi: usize, at: &[(u32, u32)]) -> Pending {
        let at = if vi < self.views.len() { at } else { &[] };
        Pending::record(at, |col, row| self.snap_cell(vi, col, row))
    }

    /// `snapCells(sheet, at)` after it: the step's cells and whether every edit text and style stayed (`same`).
    pub(crate) fn finish_cells(&mut self, vi: usize, p: Pending) -> (Cells, bool) {
        p.finish(|col, row| self.snap_cell(vi, col, row))
    }

    /// The row attributes of a sheet (`ws.rows` with any of height, hidden, style, customFormat, customHeight).
    fn row_attrs(&self, vi: usize) -> Vec<(u32, RowAttrs)> {
        let Some(sh) = self.book.store.sheet(self.ix(vi)) else { return Vec::new() };
        sh.rows
            .iter()
            .filter_map(|&(r, m)| {
                let a = RowAttrs {
                    height: m.height,
                    custom_height: m.flags & RowMeta::CUSTOM_HEIGHT != 0,
                    hidden: m.flags & RowMeta::HIDDEN != 0,
                    style: m.style,
                    custom_format: m.flags & RowMeta::CUSTOM_FORMAT != 0,
                };
                (a.height.is_some() || a.hidden || a.style.is_some() || a.custom_format || a.custom_height).then_some((r + 1, a))
            })
            .collect()
    }

    /// `structSnap(sheet)`.
    pub(crate) fn struct_snap(&self, vi: usize) -> StructSnap {
        let v = &self.views[vi];
        let ws = self.book.sheets.get(v.sheet).and_then(Option::as_ref);
        StructSnap {
            cols: ws.map(|w| w.cols.clone()).unwrap_or_default(),
            rows: self.row_attrs(vi),
            merges: ws.map(|w| w.merges.clone()).unwrap_or_default(),
            pane: ws.and_then(|w| w.pane.clone()),
            show_grid_lines: !ws.is_some_and(|w| w.show_grid_lines_off),
            col_widths: v.grid.col_widths.clone(),
            row_heights: v.grid.row_heights.clone(),
            hidden_cols: v.grid.hidden_cols.clone(),
            hidden_rows: v.grid.hidden_rows.clone(),
            frozen_cols: v.grid.frozen_cols,
            frozen_rows: v.grid.frozen_rows,
        }
    }

    /// Writes the attributes of row `row` (1-based) of a view: the store's row list, the hidden set and the
    /// file-order element (C1b: a `FileOrder` sheet saves each element's own meta).
    pub(crate) fn set_row_attrs(&mut self, vi: usize, row: u32, f: impl Fn(&mut RowMeta)) {
        let ix = self.ix(vi);
        let Some(sh) = self.book.store.sheets.get_mut(ix.0 as usize) else { return };
        let r0 = row - 1;
        let i = match sh.rows.binary_search_by_key(&r0, |&(r, _)| r) {
            Ok(i) => i,
            Err(i) => {
                sh.rows.insert(i, (r0, RowMeta::default()));
                i
            }
        };
        f(&mut sh.rows[i].1);
        let hidden = sh.rows[i].1.flags & RowMeta::HIDDEN != 0;
        if hidden {
            sh.hidden.insert(r0);
        } else {
            sh.hidden.remove(r0);
        }
        if let Some(fo) = sh.file_order.as_deref_mut() {
            match fo.rows.iter_mut().find(|fr| fr.row == r0) {
                Some(fr) => {
                    let mut m = fr.meta.unwrap_or_default();
                    f(&mut m);
                    fr.meta = Some(m);
                }
                None => {
                    let mut m = RowMeta::default();
                    f(&mut m);
                    let at = fo.rows.partition_point(|fr| fr.row < r0);
                    fo.rows.insert(at, uo_calc::load::FileRow { row: r0, meta: Some(m), cells: Vec::new() });
                }
            }
        }
    }

    /// `restoreStruct(sheet, st)`.
    pub(crate) fn restore_struct(&mut self, vi: usize, st: &StructSnap) {
        let si = self.views[vi].sheet;
        if let Some(Some(ws)) = self.book.sheets.get_mut(si) {
            ws.cols.clone_from(&st.cols);
            ws.pane.clone_from(&st.pane);
            ws.show_grid_lines_off = !st.show_grid_lines;
        }
        self.views[vi].cols_present = true;
        // rows: every row element takes the snapshot's attributes (or none); the snapshot's missing rows are created
        let ix = self.ix(vi);
        let existing: Vec<u32> = self.book.store.sheet(ix).map(|sh| sh.rows.iter().map(|&(r, _)| r + 1).collect()).unwrap_or_default();
        let mut all: Vec<u32> = existing;
        all.extend(st.rows.iter().map(|&(r, _)| r));
        all.sort_unstable();
        all.dedup();
        for r in all {
            let a = st.rows.iter().find(|x| x.0 == r).map(|x| x.1).unwrap_or_default();
            self.set_row_attrs(vi, r, |m| {
                m.height = a.height;
                m.style = a.style;
                let keep = m.flags & !(RowMeta::CUSTOM_HEIGHT | RowMeta::HIDDEN | RowMeta::CUSTOM_FORMAT);
                m.flags = keep
                    | if a.custom_height { RowMeta::CUSTOM_HEIGHT } else { 0 }
                    | if a.hidden { RowMeta::HIDDEN } else { 0 }
                    | if a.custom_format { RowMeta::CUSTOM_FORMAT } else { 0 };
            });
        }
        self.set_merges(vi, st.merges.clone());
        let g = &mut self.views[vi].grid;
        g.col_widths = st.col_widths.clone();
        g.row_heights = st.row_heights.clone();
        g.hidden_cols = st.hidden_cols.clone();
        g.hidden_rows = st.hidden_rows.clone();
        g.frozen_cols = st.frozen_cols;
        g.frozen_rows = st.frozen_rows;
        self.sync_line_styles(vi);
        self.dirty_sheets.insert(vi);
        self.merge_dirty.insert(vi);
        self.view_dirty.insert(vi);
    }

    /// `restoreSnaps(snaps)`: one side of an entry (`after` = redo).
    pub(crate) fn restore_step(&mut self, e: &UndoEntry, after: bool) {
        // Excel: undo/redo of an operation re-enters its cells with one calculation (the row heights fit after it)
        let multi = e.cells() > 1;
        let batch = multi && self.begin_batch();
        // the redo of a clear under Excel's rule clears the whole arrays of its range again (`SheetRules::ts_clear_refuses_arrays`)
        let clear = after && matches!(e.label, "clearAll" | "clearContents") && !self.opts.rules.ts_clear_refuses_arrays;
        self.clear_scope = clear.then_some(e.sel.range);
        // an insert or delete moves whole arrays: its cells are emptied first (arrays whole, the sheet in scope) and
        // written after, as the change itself did
        let lines = matches!(e.label, "insertRows" | "insertCols" | "deleteRows" | "deleteCols" | "insertCells" | "deleteCells")
            && !self.opts.rules.ts_undo_reenters_text;
        if lines {
            self.clear_scope = Some(super::Rect { c1: 1, r1: 1, c2: super::MAX_COLS, r2: super::MAX_ROWS });
        }
        let mut fit = Vec::new();
        for s in &e.sheets {
            let vi = s.sheet;
            if vi >= self.views.len() {
                continue;
            }
            if let Some(st) = if after { &s.after } else { &s.before } {
                self.restore_struct(vi, st);
            }
            if let Some(cells) = &s.cells {
                if lines {
                    let mut cur = cells.cursor(after);
                    while let Some(c) = cur.next() {
                        self.restore_stored(vi, c.col, c.row, &[]);
                    }
                }
                let mut cur = cells.cursor(after);
                while let Some(c) = cur.next() {
                    self.restore_cell(vi, c);
                }
                if !self.opts.rules.ts_undo_reenters_text {
                    // the entry prunes a file-order sheet per cell; the stored restore once per sheet
                    self.prune_file_order(self.ix(vi).0 as usize);
                }
                self.dirty_sheets.insert(vi);
            }
            if batch {
                fit.push(vi);
            } else {
                self.fit_rows(vi);
            }
        }
        self.clear_scope = None;
        self.end_batch(batch);
        if let Some(x) = &e.extra {
            self.apply_book_step(x, after);
        }
        for vi in fit {
            self.fit_rows(vi);
        }
    }

    /// One cell of `restoreSnaps`: the text re-entered when the bar differs (TS) or the stored content written back
    /// when it differs (Excel), then the style and the existence.
    fn restore_cell(&mut self, vi: usize, c: &CellSnap) {
        if self.opts.rules.ts_undo_reenters_text {
            let cur = if self.cell_exists(vi, c.col, c.row) { self.bar_text(vi, c.col, c.row).edit } else { Vec::new() };
            if cur != c.edit {
                let _ = self.calc_edit(vi, c.col, c.row, &c.edit);
            }
        } else {
            self.restore_stored(vi, c.col, c.row, &c.edit);
        }
        let after = self.cell_exists(vi, c.col, c.row);
        match c.style {
            None => {
                if after {
                    self.put_style(vi, c.col, c.row, None);
                }
                if !c.exists {
                    self.drop_if_empty(vi, c.col, c.row);
                }
            }
            Some(st) => {
                if !after {
                    self.ensure_cell(vi, c.col, c.row);
                }
                self.put_style(vi, c.col, c.row, Some(st));
            }
        }
    }

    /// `pushUndo(label, before, after)`.
    pub(crate) fn push_undo(&mut self, label: &'static str, sheets: Vec<SheetStep>) {
        self.push_undo_with(label, sheets, None);
    }

    /// `pushUndo` of a step that also changed the workbook's XML.
    pub(crate) fn push_undo_with(&mut self, label: &'static str, sheets: Vec<SheetStep>, extra: Option<Box<super::lines::BookStep>>) {
        let mut e = UndoEntry { label, sel: self.sel, bytes: 0, sheets, extra };
        e.measure();
        self.history_bytes += e.bytes;
        self.undo.push_back(e);
        if self.undo.len() > self.opts.history.max_steps
            && let Some(old) = self.undo.pop_front()
        {
            self.history_bytes -= old.bytes;
        }
        for r in self.redo.drain(..) {
            self.history_bytes -= r.bytes;
        }
        while self.history_bytes > self.opts.history.max_bytes && self.undo.len() > 1 {
            if let Some(old) = self.undo.pop_front() {
                self.history_bytes -= old.bytes;
            }
        }
    }

    /// A structural-only step of one sheet (`cells: None`).
    pub(crate) fn push_struct_undo(&mut self, label: &'static str, vi: usize, before: StructSnap, after: StructSnap) {
        let step = SheetStep { sheet: vi, cells: None, before: Some(Box::new(before)), after: Some(Box::new(after)) };
        self.push_undo(label, vec![step]);
    }

    /// `record(label, at, op, struct)`: one undo entry with the before/after of the cells `at` (and the structure).
    pub(crate) fn record<T>(&mut self, label: &'static str, at: &[(u32, u32)], structural: bool, op: impl FnOnce(&mut Self) -> T) -> T {
        let vi = self.sel.sheet;
        let pending = self.begin_cells(vi, at);
        let before_struct = (structural && vi < self.views.len()).then(|| Box::new(self.struct_snap(vi)));
        // a multi-cell operation calculates once under the Excel rules (a one-cell one keeps its own result)
        let res = if at.len() > 1 { self.batch_writes(op) } else { op(self) };
        let (cells, same) = self.finish_cells(vi, pending);
        let after_struct = (structural && vi < self.views.len()).then(|| Box::new(self.struct_snap(vi)));
        if !(same && !structural) {
            self.push_undo(label, vec![SheetStep { sheet: vi, cells: Some(cells), before: before_struct, after: after_struct }]);
        }
        res
    }

    /// `recordCells` (the result of the last write).
    pub(crate) fn record_cells(
        &mut self,
        label: &'static str,
        at: &[(u32, u32)],
        op: impl FnOnce(&mut Self) -> super::EditResult,
    ) -> super::EditResult {
        self.record(label, at, false, op)
    }

    /// `undo()`: an open editor is cancelled instead.
    pub fn undo(&mut self) -> bool {
        if self.editing.is_some() {
            self.cancel_edit();
            return true;
        }
        let Some(e) = self.undo.pop_back() else { return false };
        self.restore_step(&e, false);
        let sel = e.sel;
        self.redo.push(e);
        self.restore_selection(sel);
        self.dirty = true;
        true
    }

    /// `redo()`.
    pub fn redo(&mut self) -> bool {
        let Some(e) = self.redo.pop() else { return false };
        if self.editing.is_some() {
            self.commit_edit();
        }
        self.restore_step(&e, true);
        let sel = e.sel;
        self.undo.push_back(e);
        self.restore_selection(sel);
        self.dirty = true;
        true
    }

    /// `restoreSelection(e)`.
    fn restore_selection(&mut self, s: Selection) {
        if s.sheet != self.sel.sheet && s.sheet < self.views.len() {
            self.select_sheet(s.sheet);
        }
        self.sel.col = s.col;
        self.sel.row = s.row;
        self.sel.range = s.range;
        self.sel.corner = (s.range.c2, s.range.r2);
        self.after_selection();
    }

    /// `canUndo()`.
    #[must_use]
    pub fn can_undo(&self) -> bool {
        !self.undo.is_empty()
    }

    /// `canRedo()`.
    #[must_use]
    pub fn can_redo(&self) -> bool {
        !self.redo.is_empty()
    }

    /// `undoLabel`.
    #[must_use]
    pub fn undo_label(&self) -> Option<&'static str> {
        self.undo.back().map(|e| e.label)
    }

    /// `redoLabel`.
    #[must_use]
    pub fn redo_label(&self) -> Option<&'static str> {
        self.redo.last().map(|e| e.label)
    }

    /// The undo stack, oldest first.
    pub fn undo_entries(&self) -> impl Iterator<Item = &UndoEntry> + '_ {
        self.undo.iter()
    }

    /// The redo stack, oldest first.
    pub fn redo_entries(&self) -> impl Iterator<Item = &UndoEntry> + '_ {
        self.redo.iter()
    }

    /// Unused helper kept for symmetry with the TS (`rangeRef` of a rect).
    #[must_use]
    pub fn range_ref(r: &Rect) -> String {
        super::ops::range_ref(r)
    }
}
