//! AutoFilter (Data > Filter, the arrows of the header row), as Excel does it: the worksheet's `<autoFilter>` is
//! written in the sheet XML, a value list per column (`<filterColumn><filters><filter val>`, `blank`) hides the rows
//! whose displayed text is not in it (case ignored), and rows pass when every filtered column passes them.
//!
//! Criteria this editor does not evaluate (custom, top 10, dynamic, colour, date groups) are kept as written; the
//! rows they hid stay hidden. One undo entry per change holds the hidden rows and the sheet XML.

use uo_calc::store::RowMeta;

use super::Rect;
use super::Session;
use super::history::SheetStep;
use super::lines::BookStep;
use super::ops::{range_ref, unset};
use super::sort::{Key, SortRefusal, meets};
use crate::save::lines::{auto_filter_element, filter_columns, map_attr, put_auto_filter, put_filter_column};

/// The value list of one filter column, as the menu of its arrow shows it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct FilterItems {
    /// The distinct displayed values of the column (rows hidden by the other columns left out), in sort order,
    /// each with whether it is shown.
    pub values: Vec<(String, bool)>,
    /// `(Blanks)`: `None` when the column has no empty cell, else whether they are shown.
    pub blanks: Option<bool>,
    /// The column has criteria.
    pub active: bool,
    /// The column's criteria are not a value list (they are kept unless changed here).
    pub other: bool,
    /// The column has more distinct values than the menu lists (`values` holds the first ones).
    pub truncated: bool,
}

/// The most values the menu lists.
const MAX_ITEMS: usize = 10_000;

fn esc(s: &str) -> String {
    let mut o = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => o.push_str("&amp;"),
            '<' => o.push_str("&lt;"),
            '>' => o.push_str("&gt;"),
            '"' => o.push_str("&quot;"),
            '\'' => o.push_str("&apos;"),
            '\t' => o.push_str("&#9;"),
            '\n' => o.push_str("&#10;"),
            '\r' => o.push_str("&#13;"),
            c => o.push(c),
        }
    }
    o
}

/// The criteria of a filter element: `(column offset, Some((values lower-cased, blanks)))`, `None` = not evaluated.
type Criteria = Vec<(u32, Option<(Vec<String>, bool)>)>;

impl Session {
    fn filter_element(&self, vi: usize) -> Option<String> {
        let si = self.views.get(vi)?.sheet;
        let f = self.book.frames.get(si)?.as_ref()?;
        auto_filter_element(&f.suffix).ok().flatten()
    }

    /// The auto filter's range of the active sheet (header row included).
    #[must_use]
    pub fn auto_filter_range(&self) -> Option<Rect> {
        let vi = self.sel.sheet;
        let si = self.views.get(vi)?.sheet;
        let ws = self.book.sheets.get(si)?.as_ref()?;
        super::ops::parse_range(&ws.auto_filter.as_ref()?.r#ref)
    }

    /// Whether the sheet's auto filter has criteria on any column.
    pub(crate) fn filter_is_active(&self, vi: usize) -> bool {
        self.filter_element(vi).and_then(|el| filter_columns(&el).ok()).is_some_and(|c| !c.is_empty())
    }

    fn criteria(el: &str) -> Criteria {
        filter_columns(el)
            .unwrap_or_default()
            .into_iter()
            .map(|(c, k)| (c, k.map(|(v, b)| (v.into_iter().map(|s| s.to_lowercase()).collect(), b))))
            .collect()
    }

    /// Whether the cell passes one column's value list.
    fn passes(&mut self, vi: usize, col: u32, row: u32, list: &(Vec<String>, bool)) -> bool {
        let text = String::from_utf16_lossy(&self.format_cell_text(vi, col, row));
        if text.is_empty() { list.1 } else { list.0.contains(&text.to_lowercase()) }
    }

    /// The rows of the filter range hidden under `crit` (`skip`: a column offset left out). Rows of criteria this
    /// editor does not evaluate keep their state.
    fn hidden_by(&mut self, vi: usize, r: Rect, crit: &Criteria, skip: Option<u32>) -> Vec<(u32, bool)> {
        let unknown = crit.iter().any(|(c, k)| k.is_none() && Some(*c) != skip);
        let mut out = Vec::new();
        for row in r.r1 + 1..=r.r2 {
            let mut pass = true;
            for (c, k) in crit {
                if Some(*c) == skip {
                    continue;
                }
                if let Some(list) = k
                    && !self.passes(vi, r.c1 + c, row, list)
                {
                    pass = false;
                    break;
                }
            }
            let was = self.views[vi].grid.hidden_rows.get(row).is_some();
            out.push((row, !pass || (unknown && was)));
        }
        out
    }

    /// The value list of the filter column at sheet column `col` (1-based), for its arrow's menu.
    pub fn filter_items(&mut self, col: u32) -> Option<FilterItems> {
        let vi = self.sel.sheet;
        let r = self.auto_filter_range()?;
        if col < r.c1 || col > r.c2 {
            return None;
        }
        let off = col - r.c1;
        let el = self.filter_element(vi)?;
        let crit = Self::criteria(&el);
        let own = crit.iter().find(|(c, _)| *c == off).map(|(_, k)| k.clone());
        let r = self.grown_filter_range(vi, r);
        let shown = self.hidden_by(vi, r, &crit, Some(off));
        // one entry per case-insensitive value (the first text seen), then sorted
        let mut vals: Vec<(Key, String)> = Vec::new();
        let mut seen = std::collections::HashSet::new();
        let mut blanks = false;
        for (row, hidden) in shown {
            if hidden {
                continue;
            }
            let text = String::from_utf16_lossy(&self.format_cell_text(vi, col, row));
            if text.is_empty() {
                blanks = true;
                continue;
            }
            if seen.insert(text.to_lowercase()) {
                let k = self.sort_key(vi, col, row);
                vals.push((k, text));
            }
        }
        vals.sort_by(|a, b| a.0.cmp(&b.0, false).then_with(|| a.1.to_lowercase().cmp(&b.1.to_lowercase())));
        let truncated = vals.len() > MAX_ITEMS;
        let values: Vec<(String, bool)> = vals
            .into_iter()
            .take(MAX_ITEMS)
            .map(|(_, t)| {
                let on = match &own {
                    Some(Some(list)) => list.0.contains(&t.to_lowercase()),
                    _ => true,
                };
                (t, on)
            })
            .collect();
        let blanks = blanks.then_some(match &own {
            Some(Some(list)) => list.1,
            _ => true,
        });
        Some(FilterItems { values, blanks, active: own.is_some(), other: matches!(own, Some(None)), truncated })
    }

    /// The filter range grown, as Excel does when it filters, over the rows filled right below it (contiguous).
    fn grown_filter_range(&self, vi: usize, r: Rect) -> Rect {
        let mut r2 = r.r2;
        while r2 < super::MAX_ROWS && self.any_cell_filled(vi, Rect { r1: r2 + 1, r2: r2 + 1, ..r }) {
            r2 += 1;
        }
        Rect { r2, ..r }
    }

    /// The filter element with its `ref` grown over the rows filled below it, and the range it then covers.
    fn grown_filter(&self, vi: usize) -> Option<(String, Rect)> {
        let (r, el) = (self.auto_filter_range()?, self.filter_element(vi)?);
        let g = self.grown_filter_range(vi, r);
        if g == r {
            return Some((el, r));
        }
        let new = map_attr(&el, "autoFilter", "ref", |_| Some(range_ref(&g))).ok().flatten().unwrap_or(el);
        Some((new, g))
    }

    /// The change: the frame's `<autoFilter>` becomes `el` (`None`: removed) and the rows follow. One undo entry.
    fn change_filter(&mut self, vi: usize, el: Option<String>, label: &'static str) {
        let si = self.views[vi].sheet;
        let Some(Some(f)) = self.book.frames.get(si) else { return };
        let Ok(suffix) = put_auto_filter(&f.suffix, el.as_deref()) else { return };
        let old = self.filter_element(vi);
        let old_range = self.auto_filter_range();
        let mut rows: Vec<(u32, bool)> = Vec::new();
        if let Some(el) = &el
            && let Some(r) = super::ops::parse_range(&el_ref(el))
        {
            let crit = Self::criteria(el);
            let r = Rect { r2: r.r2.min(self.last_used_cell().1.max(r.r1)), ..r };
            if !crit.is_empty() || old.as_deref().is_some_and(|o| !Self::criteria(o).is_empty()) {
                rows = self.hidden_by(vi, r, &crit, None);
            }
        } else if let (Some(o), Some(r)) = (&old, old_range)
            && !Self::criteria(o).is_empty()
        {
            // the filter goes: its rows show again
            rows = (r.r1 + 1..=r.r2.min(self.last_used_cell().1.max(r.r1))).map(|k| (k, false)).collect();
        }
        rows.retain(|&(k, h)| self.views[vi].grid.hidden_rows.get(k).is_some() != h);

        let f = self.book.frames[si].as_ref().map(|f| (f.prefix.clone(), f.suffix.clone()));
        let Some((prefix, before_suffix)) = f else { return };
        let mut book = BookStep::default();
        if *before_suffix != *suffix {
            book.frames.push((si, [prefix.clone(), before_suffix], [prefix, suffix.into_boxed_str()]));
        }
        if book.frames.is_empty() && rows.is_empty() {
            return;
        }
        let before = self.struct_snap(vi);
        for &(k, hidden) in &rows {
            self.set_row_hidden(vi, k, hidden);
        }
        self.sync_line_styles(vi);
        self.fit_rows(vi);
        let after = self.struct_snap(vi);
        self.apply_book_step(&book, true);
        let step = SheetStep { sheet: vi, cells: None, before: Some(Box::new(before)), after: Some(Box::new(after)) };
        let extra = (!book.frames.is_empty()).then(|| Box::new(book));
        self.push_undo_with(label, vec![step], extra);
        self.dirty_sheets.insert(vi);
        self.after_cells();
    }

    fn set_row_hidden(&mut self, vi: usize, k: u32, hidden: bool) {
        if hidden {
            self.views[vi].grid.hidden_rows.set(k, k, true);
        } else {
            unset(&mut self.views[vi].grid.hidden_rows, k);
        }
        let zero = !hidden && self.views[vi].grid.row_heights.get(k).is_some_and(|h| h == 0.0);
        if zero {
            unset(&mut self.views[vi].grid.row_heights, k);
        }
        self.set_row_attrs(vi, k, |m| {
            if hidden {
                m.flags |= RowMeta::HIDDEN;
            } else {
                m.flags &= !RowMeta::HIDDEN;
            }
            if zero {
                m.height = None;
                m.flags &= !RowMeta::CUSTOM_HEIGHT;
            }
        });
    }

    fn check_filter_sheet(&self, vi: usize) -> Result<(), SortRefusal> {
        let si = self.views.get(vi).map(|v| v.sheet).ok_or(SortRefusal::NoSheet)?;
        let Some(Some(ws)) = self.book.sheets.get(si) else { return Err(SortRefusal::NoSheet) };
        if ws.chartsheet.is_some() || self.book.frames.get(si).and_then(Option::as_ref).is_none() {
            return Err(SortRefusal::NoSheet);
        }
        Ok(())
    }

    /// Data > Filter: on (the current region of the active cell, or the selection) or off (criteria cleared, rows
    /// shown). Returns whether the sheet has a filter afterwards.
    pub fn toggle_auto_filter(&mut self) -> Result<bool, SortRefusal> {
        let vi = self.sel.sheet;
        self.check_filter_sheet(vi)?;
        if self.editing.is_some() {
            self.commit_edit();
        }
        if self.filter_element(vi).is_some() {
            self.change_filter(vi, None, "filter");
            return Ok(false);
        }
        let r = self.clamped_range(self.current_region());
        if !self.any_cell_filled(vi, r) {
            return Err(SortRefusal::Empty);
        }
        let si = self.views[vi].sheet;
        let ix = self.ix(vi);
        if let Some(Some(ws)) = self.book.sheets.get(si) {
            let area = |s: &str| uo_calc::a1::a1_to_area(uo_calc::JsString::from_str_js(s).as_js(), ix);
            if ws.tables.iter().map(|t| &t.r#ref).chain(ws.pivots.iter().map(|p| &p.r#ref)).any(|t| area(t).is_none_or(|a| meets(&a, &r))) {
                return Err(SortRefusal::Table);
            }
        }
        let el = format!("<autoFilter ref=\"{}\"/>", range_ref(&r));
        self.change_filter(vi, Some(el), "filter");
        Ok(true)
    }

    fn any_cell_filled(&self, vi: usize, r: Rect) -> bool {
        let ix = self.ix(vi);
        let mut at = Vec::new();
        self.book
            .store
            .each(uo_calc::Area { sheet: ix, r1: r.r1 - 1, c1: r.c1 - 1, r2: r.r2 - 1, c2: r.c2 - 1 }, |rr, c, _| at.push((rr, c)));
        at.into_iter().any(|(rr, c)| self.cell_filled(vi, c + 1, rr + 1))
    }

    /// The filter of sheet column `col`: `values` shown (displayed text, case ignored) and the blanks or not;
    /// `None`: the column's criteria cleared (Select All, Clear Filter From).
    pub fn set_column_filter(&mut self, col: u32, values: Option<&[String]>, blanks: bool) -> Result<(), SortRefusal> {
        let vi = self.sel.sheet;
        self.check_filter_sheet(vi)?;
        let Some((el, r)) = self.grown_filter(vi) else { return Err(SortRefusal::Empty) };
        if col < r.c1 || col > r.c2 {
            return Err(SortRefusal::Empty);
        }
        let p = el_prefix(&el);
        let column = values.map(|vals| {
            let mut s = format!("<{p}filterColumn colId=\"{}\"><{p}filters{}", col - r.c1, if blanks { " blank=\"1\"" } else { "" });
            if vals.is_empty() {
                s.push_str("/>");
            } else {
                s.push('>');
                for v in vals {
                    s.push_str(&format!("<{p}filter val=\"{}\"/>", esc(v)));
                }
                s.push_str(&format!("</{p}filters>"));
            }
            s.push_str(&format!("</{p}filterColumn>"));
            s
        });
        let Ok(new) = put_filter_column(&el, col - r.c1, column.as_deref()) else { return Err(SortRefusal::NoSheet) };
        self.change_filter(vi, Some(new), "filter");
        Ok(())
    }

    /// The filter of sheet column `col` as "every value but `excluded`" (case ignored), for a menu that could not list
    /// every value: the value list written is the column's distinct displayed values without them.
    pub fn set_column_filter_except(&mut self, col: u32, excluded: &[String], blanks: bool) -> Result<(), SortRefusal> {
        let vi = self.sel.sheet;
        self.check_filter_sheet(vi)?;
        let Some((_, r)) = self.grown_filter(vi) else { return Err(SortRefusal::Empty) };
        if col < r.c1 || col > r.c2 {
            return Err(SortRefusal::Empty);
        }
        let out: std::collections::HashSet<String> = excluded.iter().map(|v| v.to_lowercase()).collect();
        let mut seen = std::collections::HashSet::new();
        let mut keep = Vec::new();
        for row in r.r1 + 1..=r.r2 {
            let text = String::from_utf16_lossy(&self.format_cell_text(vi, col, row));
            let low = text.to_lowercase();
            if !text.is_empty() && !out.contains(&low) && seen.insert(low) {
                keep.push(text);
            }
        }
        self.set_column_filter(col, Some(&keep), blanks)
    }

    /// Data > Clear: every column's criteria cleared, the rows shown; the arrows stay.
    pub fn clear_filters(&mut self) -> Result<(), SortRefusal> {
        let vi = self.sel.sheet;
        self.check_filter_sheet(vi)?;
        let Some((el, _)) = self.grown_filter(vi) else { return Err(SortRefusal::Empty) };
        let mut new = el.clone();
        for (c, _) in Self::criteria(&el) {
            new = put_filter_column(&new, c, None).map_err(|_| SortRefusal::NoSheet)?;
        }
        self.change_filter(vi, Some(new), "filter");
        Ok(())
    }

    /// Data > Reapply: the criteria run again over the current values.
    pub fn reapply_filter(&mut self) -> Result<(), SortRefusal> {
        let vi = self.sel.sheet;
        self.check_filter_sheet(vi)?;
        let Some((el, _)) = self.grown_filter(vi) else { return Err(SortRefusal::Empty) };
        self.change_filter(vi, Some(el), "filter");
        Ok(())
    }

    /// Sort A to Z / Z to A from a filter arrow: the filter's rows below the header by sheet column `col`.
    pub fn sort_filter_column(&mut self, col: u32, descending: bool) -> Result<(), SortRefusal> {
        let r = self.auto_filter_range().ok_or(SortRefusal::Empty)?;
        let r = self.grown_filter_range(self.sel.sheet, r);
        let r = Rect { r2: r.r2.min(self.last_used_cell().1.max(r.r1)), ..r };
        self.sort(Some(r), &[super::sort::SortKey { col, descending }], true)
    }
}

/// The `ref` of an `<autoFilter>` element.
fn el_ref(el: &str) -> String {
    let tag = el.find('>').map_or(el, |i| &el[..=i]);
    let Some(i) = tag.find("ref=") else { return String::new() };
    let rest = &tag[i + 4..];
    let q = rest.chars().next().unwrap_or('"');
    rest[1..].split(q).next().unwrap_or("").to_owned()
}

/// The namespace prefix of an element (`x:` of `<x:autoFilter`).
fn el_prefix(el: &str) -> String {
    let name = el.trim_start_matches('<').split(|c: char| uo_jsnum::text::is_js_space(c) || c == '/' || c == '>').next().unwrap_or("");
    name.rfind(':').map_or(String::new(), |i| name[..=i].to_owned())
}
