//! The READ queries of the element (record `core/docs/modules/uo-xlsx.md` "Sheet without the TS mirror (as built)"): what
//! `<universal-sheet engine="rust">` asked its TS mirror model before — the format of the active cell (`getCellFormat`), the
//! displayed text of a cell (`displayText`), the status-bar statistics (`selectionStats`, `formatStat`), Ctrl+arrow and Ctrl+End
//! (`dataEdge`, `lastUsedCell`), the used range (`getUsedRangeRect`), the sheet facts the shell's hit tests and hover need
//! (merges, comments, hyperlinks, list validations), the parts behind `getProperties`, `debugCellDisplays`, and the two-phase
//! measurements of the autofit and of the row fit. Behaviour source: the frozen TS element (`universal-sheet.ts` of
//! `ts-ref-092`).

use std::collections::{BTreeSet, HashMap};

use uo_calc::store::{CellKind as LaneKind, ValueTag};

use super::cell::{format_of, xf_index};
use super::{MAX_COLS, MAX_ROWS, Session};
use crate::grid::cf::{self, CfClock};
use crate::grid::{
    CellCtx, CellKind, CellRead, CellText, CellTextInput, CellView, FontDesc, FontEnv, FontRequest, Laid, MeasureTable, Measurer,
    PaintBook, SheetPaint, display_text, file_text_input, iso_to_serial, layout_cell, layout_cell_layers, layout_cell_text, ppem_of,
};
pub use crate::read::facts::{LinkFact, SheetFacts, normal_font};

/// A header-edge drag in progress (`applyResizePreview`): line `index` of view `view` (columns or rows) drawn `px` wide.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ResizePreview {
    /// The view (sheet tab) of the drag.
    pub view: usize,
    /// Columns (else rows).
    pub cols: bool,
    /// The column or row, 1-based.
    pub index: u32,
    /// The size, px at zoom 1 (0 hides).
    pub px: f64,
}

/// `getCellFormat()`: the format of the active cell as the bars show it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct CellFormat {
    /// Bold.
    pub bold: bool,
    /// Italic.
    pub italic: bool,
    /// Underlined.
    pub underline: bool,
    /// Struck through.
    pub strike: bool,
    /// `font.name ?? normal.name`.
    pub font_name: String,
    /// `font.size ?? normal.size`.
    pub font_size: f64,
    /// The resolved font colour (absent when the font has none).
    pub color: Option<String>,
    /// The solid fill's colour.
    pub fill: Option<String>,
    /// `horizontal`.
    pub horizontal: Option<String>,
    /// `vertical`.
    pub vertical: Option<String>,
    /// `wrapText`.
    pub wrap: bool,
    /// `indent`.
    pub indent: f64,
    /// `textRotation` (0 when none; see [`crate::save::xfpool::AlignChange::rotation`]).
    pub rotation: f64,
    /// The number format code (`General` when none).
    pub num_fmt_code: String,
    /// The active cell is in a merge.
    pub merged: bool,
    /// Format Cells › Protection: Locked is off.
    pub unlocked: bool,
    /// Format Cells › Protection: Hidden is on.
    pub hidden: bool,
}

/// `selectionStats()` (the status bar): `count` non-empty cells, `numeric` numbers, and their sum/min/max.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct SelectionStats {
    /// Cells of the range (columns × rows, whole lines cut at Excel's grid).
    pub cells: f64,
    /// Non-empty cells.
    pub count: u64,
    /// Cells holding a number.
    pub numeric: u64,
    /// Sum of the numbers.
    pub sum: f64,
    /// Smallest number.
    pub min: f64,
    /// Largest number.
    pub max: f64,
}

/// The key of a whole-text width the shell measured for the autofit: the font as the TS `autofitCol` builds its CSS.
#[must_use]
pub fn text_width_key(d: &FontDesc) -> String {
    format!("{}\u{1}{}\u{1}{}\u{1}{}", d.name, d.size_pt.to_bits(), u8::from(d.bold), u8::from(d.italic))
}

/// The shell's whole-text widths (`Math.round(measureText(text).width)` with the font of [`text_width_key`]): what the autofit
/// reads when the session has no native [`Measurer`]. Kept between commands; cleared past a cap.
#[derive(Debug, Default)]
pub struct TextWidths {
    map: HashMap<String, HashMap<Vec<u16>, i32>>,
    len: usize,
}

impl TextWidths {
    /// Entries kept before the table is emptied.
    pub const MAX: usize = 1 << 16;

    /// The width of `text` in font `key`, when the shell gave it.
    #[must_use]
    pub fn get(&self, key: &str, text: &[u16]) -> Option<i32> {
        self.map.get(key).and_then(|m| m.get(text)).copied()
    }

    /// Stores a width.
    pub fn put(&mut self, key: String, text: Vec<u16>, px: i32) {
        if self.len >= Self::MAX {
            self.map.clear();
            self.len = 0;
        }
        if self.map.entry(key).or_default().insert(text, px).is_none() {
            self.len += 1;
        }
    }
}

impl Session {
    /// `getCellFormat()`.
    pub fn cell_format(&mut self) -> CellFormat {
        let vi = self.sel.sheet;
        let (col, row) = (self.sel.col, self.sel.row);
        let (normal_name, normal_size) = normal_font(&self.book);
        if vi >= self.views.len() {
            return CellFormat {
                font_name: normal_name,
                font_size: normal_size,
                num_fmt_code: "General".to_owned(),
                ..CellFormat::default()
            };
        }
        let xf_ix = self.xf_at(vi, col, row);
        let styles = &self.book.styles;
        let merged = self.views[vi].grid.merges.merge_at(col, row).is_some();
        let Some(xf) = xf_index(xf_ix).and_then(|i| styles.cell_xfs.get(i)) else {
            // `resolveStyle` of an unknown xf: no font, no fill, numFmtId 0
            let (_, code) = format_of(styles, f64::NAN, self.format.as_ref());
            return CellFormat { font_name: normal_name, font_size: normal_size, num_fmt_code: code, merged, ..CellFormat::default() };
        };
        let font = xf_index(xf.font_id).and_then(|i| styles.fonts.get(i));
        let fill = xf_index(xf.fill_id).and_then(|i| styles.fills.get(i));
        let (_, code) = format_of(styles, xf_ix, self.format.as_ref());
        CellFormat {
            bold: font.is_some_and(|f| f.bold),
            italic: font.is_some_and(|f| f.italic),
            underline: font.is_some_and(|f| f.underline),
            strike: font.is_some_and(|f| f.strike),
            font_name: font.and_then(|f| f.name.clone()).unwrap_or(normal_name),
            font_size: font.and_then(|f| f.size).unwrap_or(normal_size),
            color: font.and_then(|f| f.color.clone()).filter(|c| !c.is_empty()),
            fill: fill.filter(|f| f.pattern.as_deref() == Some("solid")).and_then(|f| f.fg_color.clone()).filter(|c| !c.is_empty()),
            horizontal: xf.horizontal.clone().filter(|h| !h.is_empty()),
            vertical: xf.vertical.clone().filter(|v| !v.is_empty()),
            wrap: xf.wrap_text,
            indent: xf.indent.unwrap_or(0.0),
            rotation: xf.text_rotation.unwrap_or(0.0),
            num_fmt_code: code,
            merged,
            unlocked: xf.unlocked,
            hidden: xf.hidden,
        }
    }

    /// `displayText(findCell(col, row))` of the active sheet: the value as displayed in a wide column (no `####`).
    pub fn display_text_at(&mut self, col: u32, row: u32) -> Vec<u16> {
        let vi = self.sel.sheet;
        if vi >= self.views.len() || col == 0 || row == 0 {
            return Vec::new();
        }
        self.format_cell_text(vi, col, row)
    }

    /// `selectionStats()` over the selected range.
    pub fn selection_stats(&mut self) -> SelectionStats {
        let r = self.sel.range;
        let cells = (f64::from(r.c2.min(MAX_COLS)) - f64::from(r.c1) + 1.0) * (f64::from(r.r2.min(MAX_ROWS)) - f64::from(r.r1) + 1.0);
        let mut s = SelectionStats { cells, min: f64::INFINITY, max: f64::NEG_INFINITY, ..SelectionStats::default() };
        let vi = self.sel.sheet;
        if vi >= self.views.len() {
            return s;
        }
        let ix = self.ix(vi);
        let date1904 = self.book.workbook.date1904;
        let store = &self.book.store;
        let mut scratch: Vec<u16> = Vec::new();
        for (col, row) in self.cells_in(vi, r) {
            let (r0, c0) = (row - 1, col - 1);
            let Some(cell) = store.get(ix, r0, c0) else { continue };
            let tag = cell.kind.tag();
            // `cell.value === undefined && cell.inlineString === undefined`: nothing to count
            let has = if tag == ValueTag::Inline { true } else { cell.kind.has(LaneKind::HAS_VALUE) };
            if !has {
                continue;
            }
            s.count += 1;
            let x = match tag {
                ValueTag::Sst | ValueTag::Inline | ValueTag::Str | ValueTag::Bool | ValueTag::Err => continue,
                ValueTag::Date => {
                    scratch.clear();
                    if cell.kind.has(LaneKind::HAS_VALUE)
                        && let Some(id) = cell.str_id()
                    {
                        scratch.extend(store.strings.get(id).units());
                    }
                    if scratch.is_empty() {
                        continue;
                    }
                    iso_to_serial(Some(&scratch), date1904)
                }
                ValueTag::None | ValueTag::N | ValueTag::Other => {
                    if cell.kind.has(LaneKind::HAS_EXTRA)
                        && let Some(raw) = store.extra(ix, r0, c0).and_then(|e| e.raw_value.as_ref())
                    {
                        Some(uo_jsnum::parse::to_number(&raw.as_js().to_string_lossy()))
                    } else {
                        Some(cell.number())
                    }
                }
            };
            let Some(x) = x.filter(|x| x.is_finite()) else { continue };
            s.numeric += 1;
            s.sum += x;
            if x < s.min {
                s.min = x;
            }
            if x > s.max {
                s.max = x;
            }
        }
        s
    }

    /// `formatStat(n)`: a number of the status bar in the format of the active cell (its own style; General for `@`).
    pub fn format_stat(&mut self, n: f64) -> Vec<u16> {
        let vi = self.sel.sheet;
        let own = if vi < self.views.len() && self.cell_exists(vi, self.sel.col, self.sel.row) {
            Some(self.cell_style(vi, self.sel.col, self.sel.row).unwrap_or(0.0))
        } else {
            None
        };
        let code = own.map_or_else(|| "General".to_owned(), |xf| format_of(&self.book.styles, xf, self.format.as_ref()).1);
        let code = if code.eq_ignore_ascii_case("general") || code.contains('@') { "General".to_owned() } else { code };
        let code16: Vec<u16> = code.encode_utf16().collect();
        let inp = CellTextInput {
            kind: CellKind::Number,
            num: n,
            code: Some(&code16),
            date1904: self.book.workbook.date1904,
            show_zeros: true,
            locale: self.format.as_ref(),
            ..CellTextInput::default()
        };
        display_text(&inp)
    }

    /// `lastUsedCell()` (Ctrl+End): `(col, row)`.
    #[must_use]
    pub fn last_cell(&self) -> (u32, u32) {
        self.last_used_cell()
    }

    /// The `(last column, last row)` of `getUsedRangeRect`: the largest row of the model (a row element without cells counts) and
    /// the largest column of a cell; `None` when the sheet has no row.
    #[must_use]
    pub fn used_extent(&self) -> Option<(u32, u32)> {
        let vi = self.sel.sheet;
        if vi >= self.views.len() {
            return None;
        }
        let sh = self.book.store.sheet(self.ix(vi))?;
        let mut lr = sh.max_row.map_or(0, |r| r + 1);
        for &(r, _) in &sh.rows {
            lr = lr.max(r + 1);
        }
        for c in &sh.columns {
            if let Some(ch) = c.chunks.last()
                && !ch.is_empty()
            {
                lr = lr.max(ch.row_at(ch.len() - 1) + 1);
            }
        }
        if lr == 0 {
            return None;
        }
        let mut lc = 0u32;
        for (i, c) in sh.columns.iter().enumerate() {
            if c.chunks.iter().any(|ch| !ch.is_empty()) {
                lc = u32::try_from(i + 1).unwrap_or(u32::MAX);
            }
        }
        Some((lc, lr))
    }

    /// `dataEdge(col, row, dc, dr)` (Ctrl+arrows) inside the view's extents `max_col` × `max_row`.
    #[must_use]
    pub fn data_edge(&self, col: u32, row: u32, dc: i32, dr: i32, max_col: u32, max_row: u32) -> (u32, u32) {
        let vi = self.sel.sheet;
        let inside = |c: i64, r: i64| c >= 1 && r >= 1 && c <= i64::from(max_col) && r <= i64::from(max_row);
        let filled = |c: i64, r: i64| -> bool {
            vi < self.views.len() && inside(c, r) && self.cell_filled(vi, u32::try_from(c).unwrap_or(0), u32::try_from(r).unwrap_or(0))
        };
        let (dc, dr) = (i64::from(dc), i64::from(dr));
        let (mut c, mut r) = (i64::from(col), i64::from(row));
        let next = |c: i64, r: i64| inside(c + dc, r + dr);
        if !next(c, r) {
            return (col, row);
        }
        if filled(c, r) && filled(c + dc, r + dr) {
            while next(c, r) && filled(c + dc, r + dr) {
                c += dc;
                r += dr;
            }
        } else {
            c += dc;
            r += dr;
            while !filled(c, r) && next(c, r) {
                c += dc;
                r += dr;
            }
        }
        (u32::try_from(c).unwrap_or(col), u32::try_from(r).unwrap_or(row))
    }

    /// The text of a part of the package (`docProps/core.xml` … for `getProperties`), `None` when absent or not UTF-8.
    #[must_use]
    pub fn part_text(&self, name: &str) -> Option<String> {
        self.book.pkg.part_text(name).ok().flatten().map(std::borrow::Cow::into_owned)
    }

    /// The names of every sheet of the workbook (`workbook.sheets`: the TS `getSheetNames()`, sheets without a part included).
    #[must_use]
    pub fn workbook_sheet_names(&self) -> Vec<String> {
        self.book.workbook.sheets.iter().map(|s| s.name.clone()).collect()
    }

    /// The facts of view `vi` (merges, comments, links, list validations, panes, grid lines).
    #[must_use]
    pub fn sheet_facts(&self, vi: usize) -> SheetFacts {
        let Some(v) = self.views.get(vi) else { return SheetFacts::default() };
        SheetFacts::of(&self.book, v.sheet, (v.grid.frozen_cols, v.grid.frozen_rows))
    }

    // ---------------------------------------------------------------- the shell's measurements

    /// Rows of a view whose fit asked for measurements the session's table did not have (no native measurer): the shell answers
    /// through the table ([`Session::measure`]) and calls [`Session::refit`].
    #[must_use]
    pub fn fit_pending(&self) -> bool {
        !self.fit_pending.is_empty()
    }

    /// Fits again the rows of the views whose fit lacked measurements (after the shell answered them).
    pub fn refit(&mut self) {
        let pending = std::mem::take(&mut self.fit_pending);
        for vi in pending {
            self.fit_rows(vi);
        }
    }

    /// The `(font, text)` widths the autofit of `cols` needs and the shell has not given yet (empty: run the autofit).
    pub fn autofit_needs(&mut self, cols: Option<&[u32]>) -> Vec<(FontDesc, Vec<u16>)> {
        let vi = self.sel.sheet;
        if vi >= self.views.len() || self.measurer.is_some() {
            return Vec::new();
        }
        let cols: Vec<u32> = cols.map_or_else(|| self.selected_lines(true), <[u32]>::to_vec);
        let mut out: Vec<(FontDesc, Vec<u16>)> = Vec::new();
        let mut seen: BTreeSet<(String, Vec<u16>)> = BTreeSet::new();
        for c in cols {
            for (d, t) in self.autofit_texts(vi, c) {
                let key = text_width_key(&d);
                if self.text_widths.get(&key, &t).is_none() && seen.insert((key, t.clone())) {
                    out.push((d, t));
                }
            }
        }
        out
    }

    /// The width the autofit takes for a text: the native measurer, else the shell's answer (0 when it has none).
    pub(crate) fn autofit_width(&self, d: &FontDesc, t: &[u16]) -> f64 {
        match self.measurer.as_ref() {
            Some(m) => f64::from(m.text_width(d, t)),
            None => f64::from(self.text_widths.get(&text_width_key(d), t).unwrap_or(0)),
        }
    }

    /// `(font, displayed text)` of every non-empty cell of column `index` the autofit measures (the TS `autofitCol` scan: the
    /// first 2,000 row elements, the cell's own font).
    pub(crate) fn autofit_texts(&mut self, vi: usize, index: u32) -> Vec<(FontDesc, Vec<u16>)> {
        let ix = self.ix(vi);
        // the TS walks every row element (cells in any column count for the 2,000 limit)
        let all_rows: Vec<u32> = {
            let mut s: BTreeSet<u32> = BTreeSet::new();
            if let Some(sh) = self.book.store.sheet(ix) {
                for &(r, _) in &sh.rows {
                    s.insert(r);
                }
                for c in &sh.columns {
                    for ch in &c.chunks {
                        for i in 0..ch.len() {
                            s.insert(ch.row_at(i));
                        }
                    }
                }
            }
            s.into_iter().take(2001).collect()
        };
        let mut out = Vec::new();
        if index == 0 {
            return out;
        }
        for r0 in all_rows {
            if self.book.store.get(ix, r0, index - 1).is_none() {
                continue;
            }
            let txt = self.format_cell_text(vi, index, r0 + 1);
            if txt.is_empty() {
                continue;
            }
            let own = self.cell_style(vi, index, r0 + 1).unwrap_or(0.0);
            let font = xf_index(own)
                .and_then(|i| self.book.styles.cell_xfs.get(i))
                .and_then(|x| xf_index(x.font_id))
                .and_then(|i| self.book.styles.fonts.get(i));
            let size = font.and_then(|f| f.size).unwrap_or(11.0);
            let desc = FontDesc {
                name: font.and_then(|f| f.name.clone()).unwrap_or_else(|| "Aptos Narrow".to_owned()).into_boxed_str(),
                alt_name: None,
                size_pt: size,
                bold: font.is_some_and(|f| f.bold),
                italic: font.is_some_and(|f| f.italic),
                zoom: 1.0,
                ppem: ppem_of(size),
                metric: Box::from(""),
            };
            out.push((desc, txt));
        }
        out
    }

    /// Fonts arrived after the measurements (`onFontsChanged`: a web font finished loading, the host resolved a family): the
    /// measurement tables of the row fit and the autofit start over and every view is fitted again — without a native measurer
    /// the fits wait for the shell (`fit_pending`, then [`Session::refit`]), as after the open.
    pub fn reset_measures(&mut self) {
        self.measure = MeasureTable::new();
        self.text_widths = TextWidths::default();
        for vi in 0..self.views.len() {
            self.fit_rows(vi);
        }
    }

    /// The live preview of a header-edge drag (`applyResizePreview`): column (or row) `index` of the active view shown `px` wide
    /// (px at zoom 1, rounded; 0 hides) until [`Session::resize_drag`] commits the drag. Nothing of the model changes; the
    /// width/height reads (`columnWidth`, `rowHeightPt`) answer the preview meanwhile, as the TS view did during a drag.
    pub fn preview_size(&mut self, cols: bool, index: u32, px: f64) {
        let px = uo_jsnum::math::max(0.0, uo_jsnum::math::round(px));
        self.preview = (index > 0 && self.sel.sheet < self.views.len()).then_some(ResizePreview { view: self.sel.sheet, cols, index, px });
    }

    /// The header-edge drag in progress ([`Session::preview_size`]), if any.
    #[must_use]
    pub fn preview(&self) -> Option<ResizePreview> {
        self.preview
    }

    /// The shell measured whole texts for the autofit (`Math.round(measureText(text).width)`).
    pub fn provide_text_widths(&mut self, widths: impl IntoIterator<Item = (String, Vec<u16>, i32)>) {
        for (k, t, px) in widths {
            self.text_widths.put(k, t, px);
        }
    }

    // ---------------------------------------------------------------- debugCellDisplays

    /// `debugCellDisplays(maxCol, maxRow)` of the active sheet: `(ref, displayed text for the width of the column or merge)` of
    /// every model cell, in the model's order, with the conditional formats (their clock `clock`) and the table layers. The text
    /// is measured with the session's table ([`Session::measure`]): `m` answers it natively; without one `None` is returned when a
    /// measurement is missing (the needs stay in the table: the shell answers them and asks again).
    pub fn debug_cell_displays(
        &mut self,
        max_col: u32,
        max_row: u32,
        clock: CfClock,
        env: &dyn FontEnv,
        m: Option<&dyn Measurer>,
    ) -> Option<Vec<(String, Vec<u16>)>> {
        let vi = self.sel.sheet;
        if vi >= self.views.len() {
            return Some(Vec::new());
        }
        let si = self.views[vi].sheet;
        let ix = uo_calc::SheetIx(u32::try_from(si).unwrap_or(u32::MAX));
        let Some(ws) = self.book.sheets.get(si).and_then(Option::as_ref) else { return Some(Vec::new()) };
        let has_cf = !ws.cond_formats.is_empty();
        let has_tables = !ws.tables.is_empty() || !ws.pivots.is_empty();
        let mut eng = None;
        if has_cf && let Some(e) = cf::CfEngine::for_book(&self.book, si, clock, cf::CfLimits::default()) {
            if cf::prepare_book(&mut self.book, &e).is_err() {
                return Some(Vec::new());
            }
            eng = Some(e);
        }
        let tables = if has_cf && has_tables {
            let ws = self.book.sheets.get(si).and_then(Option::as_ref)?;
            let mut pb = PaintBook::build(&self.book.styles).with_rules(&self.book.rules);
            Some(SheetPaint::build(&mut pb, ws, &self.book.styles, &self.book.cx))
        } else {
            None
        };
        // the model's cell order: row-major, or the file order (shadowed duplicates included) of a `FileOrder` sheet
        let cells: Vec<(u32, u32, Option<usize>)> =
            model_order(self, ix).into_iter().filter(|&(r, c, _)| r < max_row && c < max_col).collect();
        for &(r, c, shadow) in &cells {
            let sst = if let Some(k) = shadow {
                let fo = self.book.store.sheet(ix).and_then(|s| s.file_order.as_deref());
                fo.and_then(|fo| fo.shadowed.get(k)).and_then(|(_, fc)| {
                    (fc.t.as_ref().is_some_and(|t| t.as_js().to_string_lossy() == "s"))
                        .then(|| fc.v.as_ref().map(|v| uo_jsnum::parse::to_number(&v.as_js().to_string_lossy())))
                        .flatten()
                })
            } else {
                self.book
                    .store
                    .get(ix, r, c)
                    .filter(|cell| cell.kind.tag() == ValueTag::Sst)
                    .map(|cell| f64::from(u32::try_from(cell.payload).unwrap_or(u32::MAX)))
            };
            if let Some(i) = sst
                && i >= 0.0
                && i.fract() == 0.0
                && i < 4e9
            {
                let _ = self.book.resolve_sst(uo_jsnum::conv::to_uint32(i));
            }
        }
        let format = self.format.clone();
        let ctx: CellCtx<'_> = self.cell_ctx_in(vi, format.as_ref());
        let view = CellView { store: &self.book.store, fonts: &self.book.styles.fonts, styles: &self.styles, ctx };
        let table = &mut self.measure;
        let mut scratch = Vec::new();
        let mut out = CellText::default();
        let grid = &self.views[vi].grid;
        let mut lines = Vec::with_capacity(cells.len());
        // without a native measurer every cell is laid out once and the needs of all of them are recorded (one round of the shell)
        let mut missing = false;
        for (row, col, shadow) in cells {
            if let Some(k) = shadow {
                let Some(fc) = self.book.store.sheet(ix).and_then(|s| s.file_order.as_deref()).and_then(|fo| fo.shadowed.get(k)) else {
                    continue;
                };
                let fc = fc.1.clone();
                let rf = fc
                    .r#ref
                    .as_ref()
                    .map_or_else(|| format!("{}{}", uo_calc::a1::col_to_letters(col), row + 1), |r| r.as_js().to_string_lossy());
                let w = grid.hidden_cols.get(col + 1).map_or_else(|| grid.col_widths.get(col + 1).unwrap_or(grid.default_col_w), |_| 0.0);
                let got = shadow_display(&view, table, env, m, &fc, w, &mut scratch, &mut out);
                missing |= got.is_none();
                lines.push((rf, got.unwrap_or_default()));
                continue;
            }
            let Some(cell) = self.book.store.get(ix, row, col) else { continue };
            let rf = if cell.kind.has(LaneKind::HAS_EXTRA) {
                self.book.store.extra(ix, row, col).and_then(|e| e.raw_ref.as_ref()).map(|r| r.as_js().to_string_lossy())
            } else {
                None
            }
            .unwrap_or_else(|| format!("{}{}", uo_calc::a1::col_to_letters(col), row + 1));
            let mm = grid.merges.merge_at(col + 1, row + 1);
            let (c0, c1) = match mm.filter(|m| m.is_origin) {
                Some(m) => (m.first_col, m.last_col),
                None => (col + 1, col + 1),
            };
            let mut w = 0.0;
            for k in c0..=c1 {
                if grid.hidden_cols.get(k).is_none() {
                    w += grid.col_widths.get(k).unwrap_or(grid.default_col_w);
                }
            }
            let layer = eng.as_mut().and_then(|e: &mut cf::CfEngine| e.at(&self.book.store, row, col));
            let tf = tables.as_ref().and_then(|sp| sp.format_at(col + 1, row + 1));
            let got = loop {
                let laid = match (tables.as_ref(), eng.as_ref()) {
                    (Some(_), e) => layout_cell_layers(
                        &view,
                        table,
                        env,
                        ix,
                        row,
                        col,
                        cell,
                        w,
                        1.0,
                        &mut scratch,
                        &mut out,
                        tf.as_ref(),
                        e.zip(layer.as_ref()),
                    ),
                    (None, Some(e)) => {
                        cf::layout_cell_cf(&view, table, env, ix, row, col, cell, w, 1.0, &mut scratch, &mut out, e, layer.as_ref())
                    }
                    (None, None) => layout_cell(&view, table, env, ix, row, col, cell, w, 1.0, &mut scratch, &mut out),
                };
                match laid {
                    Laid::Empty | Laid::NeedSst(_) => break Vec::new(),
                    Laid::Done(_) => {
                        if table.has_needs() {
                            if let Some(m) = m {
                                table.satisfy(m);
                                continue;
                            }
                            missing = true;
                        }
                        break out.text.clone();
                    }
                }
            };
            lines.push((rf, got));
        }
        if missing { None } else { Some(lines) }
    }
}

/// `(row, col, shadow index)` of every model cell (0-based): the TS `ws.rows` order.
fn model_order(s: &Session, ix: uo_calc::SheetIx) -> Vec<(u32, u32, Option<usize>)> {
    let Some(sh) = s.book.store.sheet(ix) else { return Vec::new() };
    let mut live: Vec<(u32, u32)> = Vec::new();
    s.book.store.each(uo_calc::Area { sheet: ix, r1: 0, c1: 0, r2: uo_calc::MAX_ROW, c2: uo_calc::MAX_COL }, |r, c, _| live.push((r, c)));
    let Some(fo) = sh.file_order.as_deref() else { return live.into_iter().map(|(r, c)| (r, c, None)).collect() };
    let mut rows: Vec<(u32, Vec<u32>)> = fo.rows.iter().map(|fr| (fr.row, fr.cells.clone())).collect();
    let shadow_bit = uo_calc::load::FileRow::SHADOW;
    let listed: std::collections::HashSet<(u32, u32)> =
        rows.iter().flat_map(|(r, cs)| cs.iter().filter(|&&c| c & shadow_bit == 0).map(move |&c| (*r, c))).collect();
    let col_of =
        |it: u32| -> u32 { if it & shadow_bit != 0 { fo.shadowed.get((it & !shadow_bit) as usize).map_or(0, |x| x.0) } else { it } };
    for (r, c) in live {
        if listed.contains(&(r, c)) {
            continue;
        }
        // `createCell`: lowerRow (binary search), else the first element with that row, else a new row there
        let (mut lo, mut hi) = (0usize, rows.len());
        while lo < hi {
            let m = (lo + hi) >> 1;
            if rows[m].0 < r { lo = m + 1 } else { hi = m }
        }
        let at = if rows.get(lo).is_some_and(|x| x.0 == r) { Some(lo) } else { rows.iter().position(|x| x.0 == r) };
        let i = match at {
            Some(i) => i,
            None => {
                rows.insert(lo, (r, Vec::new()));
                lo
            }
        };
        let items = &mut rows[i].1;
        let (mut a, mut b) = (0usize, items.len());
        while a < b {
            let m = (a + b) >> 1;
            if col_of(items[m]) < c { a = m + 1 } else { b = m }
        }
        items.insert(a, c);
    }
    let mut out = Vec::new();
    for (r, items) in rows {
        for it in items {
            if it & shadow_bit != 0 {
                let k = (it & !shadow_bit) as usize;
                out.push((r, col_of(it), Some(k)));
            } else if s.book.store.get(ix, r, it).is_some() {
                out.push((r, it, None));
            }
        }
    }
    out
}

/// The display of a shadowed duplicate (the model holds it; the store does not): `cellLayout` over its `type`/`<v>`.
#[allow(clippy::too_many_arguments)]
fn shadow_display(
    v: &CellView<'_>,
    table: &mut MeasureTable,
    env: &dyn FontEnv,
    m: Option<&dyn Measurer>,
    fc: &uo_calc::FileCell,
    col_px: f64,
    scratch: &mut Vec<u16>,
    out: &mut CellText,
) -> Option<Vec<u16>> {
    let xf = v.styles.xf(fc.s.unwrap_or(0.0));
    let code = xf.code16.clone();
    let inp = match file_text_input(v.store, fc, &code, &v.ctx, scratch) {
        CellRead::Input(i) => i,
        _ => return Some(Vec::new()),
    };
    let font = xf.font.and_then(|f| v.fonts.get(f as usize));
    let nf = &v.styles.normal;
    loop {
        let id = table.font(
            &FontRequest {
                name: font.and_then(|f| f.name.as_deref()).unwrap_or(&nf.name),
                alt_name: font.and_then(|f| f.alt_name.as_deref()),
                size_pt: font.and_then(|f| f.size).unwrap_or(11.0),
                bold: font.is_some_and(|f| f.bold),
                italic: font.is_some_and(|f| f.italic),
                zoom: 1.0,
            },
            env,
        );
        layout_cell_text(&inp, &table.metrics(id), col_px, out);
        if table.has_needs() {
            table.satisfy(m?);
            continue;
        }
        return Some(out.text.clone());
    }
}
