//! Sort and Remove Duplicates (Data > Sort & Filter, Data Tools), as Excel does them: the rows of a range are
//! reordered (only the range's columns move; row heights and the rest of the sheet stay), relative references of a
//! moved formula keep their offsets as a copy does, and a hyperlink on a moved cell goes with it.
//!
//! Excel's order, ascending: numbers (dates are numbers), then text in the linguistic order (case ignored), then
//! FALSE, TRUE, then errors (as found); blanks always last, descending too. The sort is stable.
//!
//! What would not move with the cells is refused before anything changes ([`SortRefusal`]): merged cells, array
//! formulas and data tables, tables and pivot tables, comments and hyperlinks over several cells.

use std::cmp::Ordering;
use std::collections::BTreeMap;

use uo_calc::{Area, JsString, Scalar};

use super::Session;
use super::history::SheetStep;
use super::lines::BookStep;
use super::{MAX_COLS, MAX_ROWS, Rect};

/// Why a sort, a de-duplication or a filter was refused (nothing changed).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SortRefusal {
    /// No worksheet is active (or a chart sheet is).
    NoSheet,
    /// The range holds nothing to sort.
    Empty,
    /// Merged cells are in the range.
    Merge,
    /// An array formula or a data table is in the range.
    Array,
    /// A table or pivot table overlaps the range.
    Table,
    /// A comment, or a hyperlink over several cells, is in the range.
    Object,
    /// Remove Duplicates over hidden rows (filtered or hidden by hand): the kept rows would move into them.
    Hidden,
}

/// One sort key: a column of the sheet (1-based) and its direction.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SortKey {
    /// The column (1-based, inside the range).
    pub col: u32,
    /// Z to A, largest first.
    pub descending: bool,
}

/// A cell's value as the sort sees it.
#[derive(Clone, Debug)]
pub(crate) enum Key {
    Num(f64),
    Text(Vec<u16>),
    Bool(bool),
    Err(u8),
    Empty,
}

impl Key {
    fn rank(&self) -> u8 {
        match self {
            Key::Num(_) => 0,
            Key::Text(_) => 1,
            Key::Bool(_) => 2,
            Key::Err(_) => 3,
            Key::Empty => 4,
        }
    }

    /// Excel's order (blanks last either way).
    pub(crate) fn cmp(&self, other: &Key, descending: bool) -> Ordering {
        match (self, other) {
            (Key::Empty, Key::Empty) => return Ordering::Equal,
            (Key::Empty, _) => return Ordering::Greater,
            (_, Key::Empty) => return Ordering::Less,
            _ => {}
        }
        let o = match (self, other) {
            (Key::Num(a), Key::Num(b)) => uo_calc::collate::compare_numbers(*a, *b).cmp(&0),
            (Key::Text(a), Key::Text(b)) => uo_text::collation::compare_text(a, b),
            (Key::Bool(a), Key::Bool(b)) => a.cmp(b),
            (a, b) => a.rank().cmp(&b.rank()),
        };
        if descending { o.reverse() } else { o }
    }
}

/// Remove Duplicates' equality as a hash key: numbers rounded to 15 digits (as `compare_numbers`), text lower-cased.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
enum DupKey {
    Num(u64),
    Text(String),
    Bool(bool),
    Err(u8),
    Empty,
}

impl From<&Key> for DupKey {
    fn from(k: &Key) -> Self {
        match k {
            Key::Num(n) => {
                let r = uo_calc::collate::round15(*n);
                DupKey::Num(if r == 0.0 { 0 } else { r.to_bits() })
            }
            Key::Text(t) => DupKey::Text(String::from_utf16_lossy(t).to_lowercase()),
            Key::Bool(b) => DupKey::Bool(*b),
            Key::Err(e) => DupKey::Err(*e),
            Key::Empty => DupKey::Empty,
        }
    }
}

/// A cell's content code and style, as the undo keeps them.
type CellData = (Vec<u16>, Option<f64>);

fn a1_area(s: &str, ix: uo_calc::SheetIx) -> Option<Area> {
    uo_calc::a1::a1_to_area(JsString::from_str_js(s).as_js(), ix)
}

/// Whether a 0-based area meets a 1-based rectangle.
pub(crate) fn meets(a: &Area, r: &Rect) -> bool {
    a.r1 < r.r2 && a.r2 + 1 >= r.r1 && a.c1 < r.c2 && a.c2 + 1 >= r.c1
}

impl Session {
    /// A cell's sort key (1-based position).
    pub(crate) fn sort_key(&mut self, vi: usize, col: u32, row: u32) -> Key {
        let ix = self.ix(vi);
        match self.cell_value(ix, row - 1, col - 1) {
            Scalar::Empty => Key::Empty,
            Scalar::Num(n) => Key::Num(n),
            Scalar::Bool(b) => Key::Bool(b),
            Scalar::Err(e) => Key::Err(e as u8),
            v @ Scalar::Str(_) => {
                let u = self.scalar_units(&v);
                if u.is_empty() { Key::Empty } else { Key::Text(u) }
            }
        }
    }

    /// Whether any cell of `r` (1-based) holds something.
    fn any_filled(&self, vi: usize, r: Rect) -> bool {
        let ix = self.ix(vi);
        let mut at = Vec::new();
        self.book.store.each(Area { sheet: ix, r1: r.r1 - 1, c1: r.c1 - 1, r2: r.r2 - 1, c2: r.c2 - 1 }, |rr, c, _| at.push((rr, c)));
        at.into_iter().any(|(rr, c)| self.cell_filled(vi, c + 1, rr + 1))
    }

    /// Excel's current region of the active cell (Ctrl+A, Sort and Filter on one cell): the block of filled cells
    /// around it, grown while a filled cell touches its edge (diagonals too). A multi-cell selection is itself.
    #[must_use]
    pub fn current_region(&self) -> Rect {
        let vi = self.sel.sheet;
        let s = self.sel.range;
        if vi >= self.views.len() || s.r1 != s.r2 || s.c1 != s.c2 {
            return s;
        }
        let mut r = s;
        loop {
            let grown = Rect {
                c1: r.c1.saturating_sub(1).max(1),
                r1: r.r1.saturating_sub(1).max(1),
                c2: (r.c2 + 1).min(MAX_COLS),
                r2: (r.r2 + 1).min(MAX_ROWS),
            };
            let mut next = r;
            let strips = [
                (Rect { r1: grown.r1, r2: grown.r1, ..grown }, 0),
                (Rect { r1: grown.r2, r2: grown.r2, ..grown }, 1),
                (Rect { c1: grown.c1, c2: grown.c1, ..grown }, 2),
                (Rect { c1: grown.c2, c2: grown.c2, ..grown }, 3),
            ];
            for (strip, side) in strips {
                let edge = match side {
                    0 => grown.r1 < r.r1,
                    1 => grown.r2 > r.r2,
                    2 => grown.c1 < r.c1,
                    _ => grown.c2 > r.c2,
                };
                if edge && self.any_filled(vi, strip) {
                    match side {
                        0 => next.r1 = grown.r1,
                        1 => next.r2 = grown.r2,
                        2 => next.c1 = grown.c1,
                        _ => next.c2 = grown.c2,
                    }
                }
            }
            if next == r {
                return r;
            }
            r = next;
        }
    }

    /// Excel's guess whether the first row of `r` is a header: all its cells are text, and some column has a value
    /// of another kind below its text.
    pub fn guess_header(&mut self, r: Rect) -> bool {
        let vi = self.sel.sheet;
        if vi >= self.views.len() || r.r2 <= r.r1 {
            return false;
        }
        let mut other_below = false;
        for c in r.c1..=r.c2.min(r.c1 + 255) {
            match self.sort_key(vi, c, r.r1) {
                Key::Text(_) => {}
                Key::Empty => continue,
                _ => return false,
            }
            if !matches!(self.sort_key(vi, c, r.r1 + 1), Key::Text(_) | Key::Empty) {
                other_below = true;
            }
        }
        other_below
    }

    /// The refusals of [`SortRefusal`] for reordering the rows of `r`.
    fn check_reorder(&mut self, vi: usize, r: Rect) -> Result<(), SortRefusal> {
        let si = self.views[vi].sheet;
        let ix = self.ix(vi);
        let Some(Some(ws)) = self.book.sheets.get(si) else { return Err(SortRefusal::NoSheet) };
        if ws.chartsheet.is_some() {
            return Err(SortRefusal::NoSheet);
        }
        let z = r;
        for m in &ws.merges {
            if a1_area(m, ix).is_some_and(|a| meets(&a, &z)) {
                return Err(SortRefusal::Merge);
            }
        }
        for t in ws.tables.iter().map(|t| &t.r#ref).chain(ws.pivots.iter().map(|p| &p.r#ref)) {
            if a1_area(t, ix).is_none_or(|a| meets(&a, &z)) {
                return Err(SortRefusal::Table);
            }
        }
        if ws.comments.iter().any(|c| a1_area(&c.r#ref, ix).is_some_and(|a| meets(&a, &z))) {
            return Err(SortRefusal::Object);
        }
        if ws.hyperlinks.iter().any(|h| a1_area(&h.r#ref, ix).is_some_and(|a| meets(&a, &z) && (a.r1 != a.r2 || a.c1 != a.c2))) {
            return Err(SortRefusal::Object);
        }
        if self.ensure_engine().is_err() {
            return Err(SortRefusal::NoSheet);
        }
        let mut cells = Vec::new();
        self.book.store.each(Area { sheet: ix, r1: z.r1 - 1, c1: z.c1 - 1, r2: z.r2 - 1, c2: z.c2 - 1 }, |rr, c, raw| {
            cells.push((rr, c, raw.kind.has(uo_calc::store::CellKind::HAS_FORMULA)));
        });
        if let Some(e) = self.book.engine.as_ref() {
            for (rr, c, formula) in cells {
                if !formula {
                    // a cell an array or a spill fills (its anchor anywhere): it cannot move alone
                    if e.owner_info(ix, rr, c).is_some() {
                        return Err(SortRefusal::Array);
                    }
                    continue;
                }
                let Some(i) = e.formula_info(ix, rr, c) else { continue };
                // CSE arrays and data tables are refused; a dynamic formula moves unless it spills over several cells
                let spills = i.dynamic && e.spill_of(ix, rr, c).is_some_and(|a| a.r1 != a.r2 || a.c1 != a.c2);
                if i.data_table || (i.array && !i.dynamic) || spills {
                    return Err(SortRefusal::Array);
                }
            }
        }
        Ok(())
    }

    /// Moves the rows of `r` (1-based): `moves` are `(from row, to row)` (rows of `r`), `cleared` rows are emptied
    /// (contents and formats), the hyperlinks of `dropped` rows removed. One undo entry `label`.
    fn reorder_rows(&mut self, vi: usize, r: Rect, moves: &[(u32, u32)], cleared: &[u32], dropped: &[u32], label: &'static str) {
        let ix = self.ix(vi);
        let si = self.views[vi].sheet;
        let mut cells: BTreeMap<(u32, u32), CellData> = BTreeMap::new();
        let mut at = Vec::new();
        self.book
            .store
            .each(Area { sheet: ix, r1: r.r1 - 1, c1: r.c1 - 1, r2: r.r2 - 1, c2: r.c2 - 1 }, |rr, c, _| at.push((rr + 1, c + 1)));
        for (row, col) in at {
            let code = self.content_code(vi, col, row);
            let style = self.cell_style(vi, col, row);
            cells.insert((row, col), (code, style));
        }
        let mut writes: BTreeMap<(u32, u32), CellData> = BTreeMap::new();
        let mut link_rows: BTreeMap<u32, u32> = BTreeMap::new();
        for &(from, to) in moves {
            if from == to {
                continue;
            }
            link_rows.insert(from, to);
            for col in r.c1..=r.c2 {
                let src = cells.get(&(from, col)).cloned().unwrap_or_default();
                let dst = cells.get(&(to, col));
                // `=…` or a dynamic formula `~ad=…` (check_reorder refused CSE arrays and multi-cell spills)
                let eq = match src.0.as_slice() {
                    [e, ..] if *e == u16::from(b'=') => Some(0),
                    [t, a, d, e, ..]
                        if *t == u16::from(b'~') && *a == u16::from(b'a') && *d == u16::from(b'd') && *e == u16::from(b'=') =>
                    {
                        Some(3)
                    }
                    _ => None,
                };
                let code = match eq {
                    Some(eq) => {
                        let t = JsString::from_utf16(&src.0[eq + 1..]);
                        match uo_calc::shift::translate_formula(t.as_js(), (from - 1, col - 1), (to - 1, col - 1)) {
                            Some(n) => src.0[..=eq].iter().copied().chain(n.as_js().units()).collect(),
                            None => src.0.clone(),
                        }
                    }
                    None => src.0.clone(),
                };
                if dst.is_none_or(|d| d.0 != code || d.1 != src.1) {
                    writes.insert((to, col), (code, src.1));
                }
            }
        }
        for &row in cleared {
            for col in r.c1..=r.c2 {
                if cells.contains_key(&(row, col)) {
                    writes.insert((row, col), (Vec::new(), None));
                }
            }
        }
        // the hyperlinks of moved cells go with them; those of cleared rows go
        let mut book = BookStep::default();
        if let Some(Some(f)) = self.book.frames.get(si) {
            let mapped = crate::save::lines::map_attr(&f.suffix, "hyperlink", "ref", |v| {
                let a = a1_area(v, ix)?;
                let (row, col) = (a.r1 + 1, a.c1 + 1);
                if col < r.c1 || col > r.c2 || row < r.r1 || row > r.r2 {
                    return None;
                }
                if let Some(&to) = link_rows.get(&row) {
                    return Some(super::ops::a1(col, to));
                }
                dropped.contains(&row).then(String::new)
            })
            .ok()
            .flatten();
            if let Some(x) = mapped {
                // a hyperlink of a removed row: its ref emptied above, the element dropped here
                let x = Self::drop_empty_links(&x);
                book.frames.push((si, [f.prefix.clone(), f.suffix.clone()], [f.prefix.clone(), x.into_boxed_str()]));
            }
        }

        let at: Vec<(u32, u32)> = writes.keys().map(|&(row, col)| (col, row)).collect();
        let pending = self.begin_cells(vi, &at);
        let batch = self.begin_batch();
        for (&(row, col), (code, _)) in &writes {
            if code.is_empty() {
                self.restore_stored(vi, col, row, &[]);
            }
        }
        for (&(row, col), (code, _)) in &writes {
            if !code.is_empty() {
                self.restore_stored(vi, col, row, code);
            }
        }
        for (&(row, col), (_, style)) in &writes {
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
        self.prune_file_order(ix.0 as usize);
        self.end_batch(batch);
        self.apply_book_step(&book, true);
        let (cells_step, same) = self.finish_cells(vi, pending);
        if !same || !book.frames.is_empty() {
            let extra = (!book.frames.is_empty()).then(|| Box::new(book));
            self.push_undo_with(label, vec![SheetStep { sheet: vi, cells: Some(cells_step), before: None, after: None }], extra);
        }
        self.dirty_sheets.insert(vi);
        self.fit_rows(vi);
        self.after_cells();
    }

    fn drop_empty_links(x: &str) -> String {
        let mut out = x.to_owned();
        for q in ["ref=\"\"", "ref=''"] {
            while let Some(i) = out.find(q) {
                let Some(s) = out[..i].rfind('<') else { break };
                let end = match out[i..].find('>') {
                    Some(j) if out[i..i + j].ends_with('/') => i + j + 1,
                    Some(j) => {
                        let close = out[i + j..].find("</").and_then(|k| out[i + j + k..].find('>').map(|m| i + j + k + m + 1));
                        close.unwrap_or(i + j + 1)
                    }
                    None => break,
                };
                out.replace_range(s..end, "");
            }
        }
        out
    }

    /// The rows of `r` the sort and the filter act on: all, or under an active filter only the visible ones.
    fn sortable_rows(&self, vi: usize, r: Rect) -> Vec<u32> {
        let filtered = self.filter_is_active(vi)
            && self.auto_filter_range().is_some_and(|f| r.c1 <= f.c2 && r.c2 >= f.c1 && r.r1 <= f.r2 && r.r2 >= f.r1);
        (r.r1..=r.r2).filter(|&k| !filtered || self.views[vi].grid.hidden_rows.get(k).is_none()).collect()
    }

    /// Sort the rows of `range` (`None`: the selection, or the current region of a single cell) by `keys`, the
    /// first row left in place when `header`. Under an active filter only the visible rows move.
    pub fn sort(&mut self, range: Option<Rect>, keys: &[SortKey], header: bool) -> Result<(), SortRefusal> {
        let vi = self.sel.sheet;
        if vi >= self.views.len() {
            return Err(SortRefusal::NoSheet);
        }
        if self.editing.is_some() {
            self.commit_edit();
        }
        let r = range.unwrap_or_else(|| self.current_region());
        let r = self.clamped_range(r);
        let data = Rect { r1: if header { r.r1 + 1 } else { r.r1 }, ..r };
        if data.r1 > data.r2 || keys.is_empty() || !self.any_filled(vi, data) {
            return Err(SortRefusal::Empty);
        }
        self.check_reorder(vi, data)?;
        let rows = self.sortable_rows(vi, data);
        let keys: Vec<SortKey> = keys.iter().copied().filter(|k| k.col >= r.c1 && k.col <= r.c2).take(64).collect();
        if keys.is_empty() {
            return Err(SortRefusal::Empty);
        }
        let mut table: Vec<(u32, Vec<Key>)> = Vec::with_capacity(rows.len());
        for &row in &rows {
            let ks = keys.iter().map(|k| self.sort_key(vi, k.col, row)).collect();
            table.push((row, ks));
        }
        table.sort_by(|a, b| {
            for (i, k) in keys.iter().enumerate() {
                let o = a.1[i].cmp(&b.1[i], k.descending);
                if o != Ordering::Equal {
                    return o;
                }
            }
            Ordering::Equal
        });
        let moves: Vec<(u32, u32)> = table.iter().zip(&rows).map(|((from, _), &to)| (*from, to)).collect();
        self.reorder_rows(vi, data, &moves, &[], &[], "sort");
        Ok(())
    }

    /// Remove Duplicates on `range` (`None`: as [`Self::sort`]): a row whose values in `cols` (all the range's columns
    /// when empty) repeat an earlier row's is removed, the rows below it move up inside the range and the last rows
    /// are emptied. Returns `(removed, remaining)` rows (the header not counted).
    pub fn remove_duplicates(&mut self, range: Option<Rect>, cols: &[u32], header: bool) -> Result<(u32, u32), SortRefusal> {
        let vi = self.sel.sheet;
        if vi >= self.views.len() {
            return Err(SortRefusal::NoSheet);
        }
        if self.editing.is_some() {
            self.commit_edit();
        }
        let r = range.unwrap_or_else(|| self.current_region());
        let r = self.clamped_range(r);
        let data = Rect { r1: if header { r.r1 + 1 } else { r.r1 }, ..r };
        if data.r1 > data.r2 || !self.any_filled(vi, data) {
            return Err(SortRefusal::Empty);
        }
        self.check_reorder(vi, data)?;
        let cols: Vec<u32> = if cols.is_empty() {
            (data.c1..=data.c2).collect()
        } else {
            cols.iter().copied().filter(|&c| c >= data.c1 && c <= data.c2).collect()
        };
        if cols.is_empty() {
            return Err(SortRefusal::Empty);
        }
        let last = self.last_used_cell().1.min(data.r2).max(data.r1);
        if (data.r1..=last).any(|k| self.views[vi].grid.hidden_rows.get(k).is_some()) {
            return Err(SortRefusal::Hidden);
        }
        let mut seen: std::collections::HashSet<Vec<DupKey>> = std::collections::HashSet::new();
        let mut kept = Vec::new();
        let mut gone = Vec::new();
        let mut removed = 0u32;
        for row in data.r1..=last {
            let ks: Vec<DupKey> = cols.iter().map(|&c| DupKey::from(&self.sort_key(vi, c, row))).collect();
            if seen.insert(ks) {
                kept.push(row);
            } else {
                removed += 1;
                gone.push(row);
            }
        }
        if removed > 0 {
            let moves: Vec<(u32, u32)> = kept.iter().enumerate().map(|(i, &from)| (from, data.r1 + i as u32)).collect();
            let first_cleared = data.r1 + kept.len() as u32;
            let cleared: Vec<u32> = (first_cleared..=last).collect();
            self.reorder_rows(vi, Rect { r2: last, ..data }, &moves, &cleared, &gone, "removeDuplicates");
        }
        Ok((removed, kept.len() as u32))
    }
}
