//! Paste Special (Home › Paste › Paste Special…), Paste Link and the Format Painter: the internal clip pasted
//! in part (formulas, values, formats, validation, column widths, the two "and number formats" mixes, all but
//! borders), with an operation (add, subtract, multiply, divide), skipping blanks or transposed. Each paste is one
//! undo step; the clipboard text of the system is not read (Paste Special works on a copy made here).

use std::collections::HashMap;

use uo_calc::{ErrorCode, JsString, Scalar};

use super::history::SheetStep;
use super::ops::{a1, col_letters};
use super::validation::transpose_formula;
use super::{Clip, MAX_COLS, MAX_ROWS, Rect, Session};

/// What Paste Special pastes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PasteWhat {
    /// Everything (contents, formats, validation).
    All,
    /// Formulas (constants as typed), keeping the destination's formats.
    Formulas,
    /// The values the cells show, keeping the destination's formats.
    Values,
    /// The cell formats only.
    Formats,
    /// The data validation only.
    Validation,
    /// Everything but the borders: the destination keeps its own.
    AllExceptBorders,
    /// The widths of the copied columns.
    ColumnWidths,
    /// Formulas and the number formats.
    FormulasAndNumberFormats,
    /// Values and the number formats.
    ValuesAndNumberFormats,
}

/// The names Paste Special takes (`what`), in the order of [`PasteWhat`].
pub const PASTE_WHATS: [&str; 9] = [
    "all",
    "formulas",
    "values",
    "formats",
    "validation",
    "allExceptBorders",
    "columnWidths",
    "formulasAndNumberFormats",
    "valuesAndNumberFormats",
];

impl PasteWhat {
    /// From its name in [`PASTE_WHATS`].
    #[must_use]
    pub fn from_name(s: &str) -> Option<Self> {
        Some(match s {
            "all" => Self::All,
            "formulas" => Self::Formulas,
            "values" => Self::Values,
            "formats" => Self::Formats,
            "validation" => Self::Validation,
            "allExceptBorders" => Self::AllExceptBorders,
            "columnWidths" => Self::ColumnWidths,
            "formulasAndNumberFormats" => Self::FormulasAndNumberFormats,
            "valuesAndNumberFormats" => Self::ValuesAndNumberFormats,
            _ => return None,
        })
    }

    /// The cells' contents are written.
    fn contents(self) -> bool {
        !matches!(self, Self::Formats | Self::Validation | Self::ColumnWidths)
    }

    /// The contents are the values shown (not the formulas).
    fn values(self) -> bool {
        matches!(self, Self::Values | Self::ValuesAndNumberFormats)
    }

    /// The data validation goes with it.
    fn validation(self) -> bool {
        matches!(self, Self::All | Self::AllExceptBorders | Self::Validation)
    }
}

/// The operation of Paste Special.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PasteOp {
    /// None.
    None,
    /// Add.
    Add,
    /// Subtract.
    Subtract,
    /// Multiply.
    Multiply,
    /// Divide.
    Divide,
}

impl PasteOp {
    /// From its name (`none`, `add`, `subtract`, `multiply`, `divide`).
    #[must_use]
    pub fn from_name(s: &str) -> Option<Self> {
        Some(match s {
            "none" => Self::None,
            "add" => Self::Add,
            "subtract" => Self::Subtract,
            "multiply" => Self::Multiply,
            "divide" => Self::Divide,
            _ => return None,
        })
    }

    fn sign(self) -> &'static str {
        match self {
            Self::None => "",
            Self::Add => "+",
            Self::Subtract => "-",
            Self::Multiply => "*",
            Self::Divide => "/",
        }
    }

    /// `a op b` (`None`: division by zero).
    fn apply(self, a: f64, b: f64) -> Option<f64> {
        match self {
            Self::None => Some(b),
            Self::Add => Some(a + b),
            Self::Subtract => Some(a - b),
            Self::Multiply => Some(a * b),
            Self::Divide => (b != 0.0).then(|| a / b),
        }
    }
}

/// The options of Paste Special.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PasteSpecial {
    /// What is pasted.
    pub what: PasteWhat,
    /// The operation with the destination's values.
    pub op: PasteOp,
    /// Empty copied cells leave the destination as it is.
    pub skip_blanks: bool,
    /// Rows and columns swapped.
    pub transpose: bool,
}

/// Why a Paste Special (or Paste Link, or the Format Painter) did nothing.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PasteRefusal {
    /// Nothing was copied here (or the copied sheet is gone).
    NoClip,
    /// The copy was a Cut: Excel offers Paste Special only after Copy.
    Cut,
    /// The selection is neither one cell nor a whole number of copies of the copied range.
    Size,
    /// The paste would go past the last row or column.
    Edge,
    /// The copied or the pasted range touches a data validation this editor does not rewrite.
    Locked,
}

impl PasteRefusal {
    /// The name the shell reads.
    #[must_use]
    pub fn name(self) -> &'static str {
        match self {
            Self::NoClip => "noClip",
            Self::Cut => "cut",
            Self::Size => "size",
            Self::Edge => "edge",
            Self::Locked => "locked",
        }
    }
}

/// What a destination cell's contents become.
enum Content {
    /// Typed, in the formula language (a formula).
    Typed(Vec<u16>),
    /// Stored as it is, without the entry rules (a code of [`super::stored`]): a number keeps every digit and stays a
    /// number in a Text cell, a text that looks like a number or a date stays text.
    Stored(Vec<u16>),
}

/// What one destination cell gets.
struct Put {
    /// Its new contents (`None`: the contents stay).
    text: Option<Content>,
    /// The style it ends with (`None`: the style stays).
    style: Option<Option<f64>>,
}

/// The Format Painter's cells and the style each takes (`None`: no style).
pub(crate) type Painted = Vec<((u32, u32), Option<f64>)>;

impl Session {
    /// `pasteSpecial(options)`: the last Copy pasted at the selection (one copy at its top-left, or tiled over a
    /// selection that holds a whole number of them). `Ok(false)`: nothing changed.
    pub fn paste_special(&mut self, o: &PasteSpecial) -> Result<bool, PasteRefusal> {
        let clip = self.live_clip()?;
        if clip.cut {
            return Err(PasteRefusal::Cut);
        }
        if self.editing.is_some() {
            self.commit_edit();
        }
        let (w, h) = (clip.rect.c2 - clip.rect.c1 + 1, clip.rect.r2 - clip.rect.r1 + 1);
        let (tw, th) = if o.transpose { (h, w) } else { (w, h) };
        let sel = self.clamped_range(self.sel.range);
        let (sw, sh) = (sel.c2 - sel.c1 + 1, sel.r2 - sel.r1 + 1);
        let (nx, ny) = if sw == 1 && sh == 1 {
            (1, 1)
        } else if sw % tw == 0 && sh % th == 0 {
            (sw / tw, sh / th)
        } else if o.what == PasteWhat::ColumnWidths && sw % tw == 0 {
            (sw / tw, 1)
        } else {
            return Err(PasteRefusal::Size);
        };
        let (c0, r0) = (sel.c1, sel.r1);
        let area = Rect { c1: c0, r1: r0, c2: c0 + nx * tw - 1, r2: r0 + ny * th - 1 };
        if o.what == PasteWhat::ColumnWidths {
            // only columns change, so only the last column can be past the edge
            if area.c2 > MAX_COLS {
                return Err(PasteRefusal::Edge);
            }
            return Ok(self.paste_widths(&clip, c0, nx, o.transpose));
        }
        if area.c2 > MAX_COLS || area.r2 > MAX_ROWS {
            return Err(PasteRefusal::Edge);
        }
        let vi = self.sel.sheet;
        let mut news = Vec::new();
        if o.what.validation() {
            if self.x14_overlaps(vi, area) {
                return Err(PasteRefusal::Locked);
            }
            for ty in 0..ny {
                for tx in 0..nx {
                    let to = (c0 + tx * tw, r0 + ty * th);
                    news.extend(self.pasted_validations(clip.sheet, clip.rect, to, o.transpose, vi).map_err(|()| PasteRefusal::Locked)?);
                }
            }
        }
        // everything is read before anything is written (the paste may cover the copied cells)
        let mut puts: Vec<((u32, u32), Put)> = Vec::new();
        for ty in 0..ny {
            for tx in 0..nx {
                for dr in 0..h {
                    for dc in 0..w {
                        let (col, row) = (clip.rect.c1 + dc, clip.rect.r1 + dr);
                        let (ox, oy) = if o.transpose { (dr, dc) } else { (dc, dr) };
                        let to = (c0 + tx * tw + ox, r0 + ty * th + oy);
                        if let Some(p) = self.paste_put(clip.sheet, (col, row), vi, to, o) {
                            puts.push((to, p));
                        }
                    }
                }
            }
        }
        let book = if o.what.validation() { self.validation_step(vi, area, news).map_err(|()| PasteRefusal::Locked)? } else { None };
        let changed = self.write_puts(vi, puts, book, "pasteSpecial");
        self.activate(c0, r0);
        self.extend_to(area.c2, area.r2);
        self.after_cells();
        Ok(changed)
    }

    /// `pasteLink()`: formulas that point at the copied cells (`=$A$1` for one cell, relative references for a
    /// range), with the sheet's name when it was copied elsewhere.
    pub fn paste_link(&mut self) -> Result<bool, PasteRefusal> {
        let clip = self.live_clip()?;
        if clip.cut {
            return Err(PasteRefusal::Cut);
        }
        if self.editing.is_some() {
            self.commit_edit();
        }
        let (w, h) = (clip.rect.c2 - clip.rect.c1 + 1, clip.rect.r2 - clip.rect.r1 + 1);
        let sel = self.clamped_range(self.sel.range);
        let (c0, r0) = (sel.c1, sel.r1);
        if c0 + w - 1 > MAX_COLS || r0 + h - 1 > MAX_ROWS {
            return Err(PasteRefusal::Edge);
        }
        let vi = self.sel.sheet;
        let prefix = if clip.sheet == vi {
            String::new()
        } else {
            let name = self.book.workbook.sheets[self.views[clip.sheet].sheet].name.clone();
            let q = uo_calc::a1::quote_sheet_name(JsString::from_str_js(&name).as_js());
            format!("{}!", q.as_js().to_string_lossy())
        };
        let one = w == 1 && h == 1;
        let mut puts = Vec::new();
        for dr in 0..h {
            for dc in 0..w {
                let (col, row) = (clip.rect.c1 + dc, clip.rect.r1 + dr);
                let r = if one { format!("${}${row}", col_letters(col)) } else { a1(col, row) };
                let text = self.to_local_formula(&format!("={prefix}{r}"));
                puts.push(((c0 + dc, r0 + dr), Put { text: Some(Content::Typed(text)), style: None }));
            }
        }
        let changed = self.write_puts(vi, puts, None, "pasteLink");
        self.activate(c0, r0);
        self.extend_to(c0 + w - 1, r0 + h - 1);
        self.after_cells();
        Ok(changed)
    }

    /// `formatPainterPick()`: the selection's formats are what the next [`Session::format_painter_apply`] paints.
    pub fn format_painter_pick(&mut self) -> bool {
        let vi = self.sel.sheet;
        if vi >= self.views.len() {
            return false;
        }
        let r = self.clamped_range(self.sel.range);
        let cells = self.clip_cells(vi, r);
        self.painter = Some(Clip { sheet: vi, rect: r, cells, text: Vec::new(), cut: false });
        true
    }

    /// `formatPainterApply()`: the picked formats painted over the selection (from its top-left: one copy on one
    /// cell, repeated over a larger selection and cut at its edge). `Ok(false)`: nothing changed.
    pub fn format_painter_apply(&mut self) -> Result<bool, PasteRefusal> {
        let Some(clip) = self.painter.clone().filter(|c| c.sheet < self.views.len()) else { return Err(PasteRefusal::NoClip) };
        if self.editing.is_some() {
            self.commit_edit();
        }
        let (area, styles) = Self::painter_plan(&clip, self.clamped_range(self.sel.range)).ok_or(PasteRefusal::Edge)?;
        let vi = self.sel.sheet;
        let puts = styles.into_iter().map(|(at, style)| (at, Put { text: None, style: Some(style) })).collect();
        let changed = self.write_puts(vi, puts, None, "formatPainter");
        self.activate(area.c1, area.r1);
        self.extend_to(area.c2, area.r2);
        self.after_cells();
        Ok(changed)
    }

    /// Where the Format Painter paints over `sel` and each cell's style (from its top-left: one copy on one cell,
    /// repeated over a larger selection and cut at its edge); `None`: it would leave the grid.
    fn painter_plan(clip: &Clip, sel: Rect) -> Option<(Rect, Painted)> {
        let (w, h) = (clip.rect.c2 - clip.rect.c1 + 1, clip.rect.r2 - clip.rect.r1 + 1);
        let one = sel.c1 == sel.c2 && sel.r1 == sel.r2;
        let area = if one { Rect { c1: sel.c1, r1: sel.r1, c2: sel.c1 + w - 1, r2: sel.r1 + h - 1 } } else { sel };
        if area.c2 > MAX_COLS || area.r2 > MAX_ROWS {
            return None;
        }
        let styles: HashMap<(u32, u32), Option<f64>> = clip.cells.iter().map(|&(dc, dr, _, _, s)| ((dc, dr), s)).collect();
        let mut out = Vec::new();
        for row in area.r1..=area.r2 {
            for col in area.c1..=area.c2 {
                let k = ((col - area.c1) % w, (row - area.r1) % h);
                out.push(((col, row), styles.get(&k).copied().flatten()));
            }
        }
        Some((area, out))
    }

    /// The cells and styles the Format Painter's apply would write now (`None`: nothing picked, or off the grid).
    pub(crate) fn painter_puts(&self) -> Option<Painted> {
        let clip = self.painter.as_ref().filter(|c| c.sheet < self.views.len())?;
        Self::painter_plan(clip, self.clamped_range(self.sel.range)).map(|(_, p)| p)
    }

    /// `formatPainterClear()`.
    pub fn format_painter_clear(&mut self) {
        self.painter = None;
    }

    /// The Format Painter holds formats to paint.
    #[must_use]
    pub fn format_painter_active(&self) -> bool {
        self.painter.is_some()
    }

    /// The internal clip, when its sheet is still there.
    fn live_clip(&self) -> Result<Clip, PasteRefusal> {
        self.clip.clone().filter(|c| c.sheet < self.views.len()).ok_or(PasteRefusal::NoClip)
    }

    /// The `(dc, dr, col, row, style)` of the cells of `r` that exist.
    fn clip_cells(&self, vi: usize, r: Rect) -> Vec<(u32, u32, u32, u32, Option<f64>)> {
        let mut out = Vec::new();
        for row in r.r1..=r.r2 {
            for col in r.c1..=r.c2 {
                if self.cell_exists(vi, col, row) {
                    out.push((col - r.c1, row - r.r1, col, row, self.cell_style(vi, col, row)));
                }
            }
        }
        out
    }

    /// The copied columns' widths on the columns from `c0` (`nx` times; `transpose`: the copied rows' count of columns
    /// takes the first column's width).
    fn paste_widths(&mut self, clip: &Clip, c0: u32, nx: u32, transpose: bool) -> bool {
        let vi = self.sel.sheet;
        let sv = &self.views[clip.sheet].grid;
        let widths: Vec<f64> = if transpose {
            let px = sv.col_widths.get(clip.rect.c1).unwrap_or(sv.default_col_w);
            vec![px; (clip.rect.r2 - clip.rect.r1 + 1) as usize]
        } else {
            (clip.rect.c1..=clip.rect.c2)
                .map(|c| if sv.hidden_cols.get(c).is_some() { 0.0 } else { sv.col_widths.get(c).unwrap_or(sv.default_col_w) })
                .collect()
        };
        let n = widths.len() as u32;
        let before = (0..nx * n).map(|i| self.column_width_px(vi, c0 + i)).collect::<Vec<_>>();
        let after: Vec<f64> = (0..nx * n).map(|i| widths[(i % n) as usize]).collect();
        if before == after {
            return false;
        }
        self.record("columnWidth", &[], true, |s| {
            for (i, px) in after.iter().enumerate() {
                let c = c0 + i as u32;
                s.apply_resize(vi, true, c, *px);
                s.commit_resize(vi, true, c);
            }
        });
        self.after_cells();
        true
    }

    fn column_width_px(&self, vi: usize, col: u32) -> f64 {
        let g = &self.views[vi].grid;
        if g.hidden_cols.get(col).is_some() { 0.0 } else { g.col_widths.get(col).unwrap_or(g.default_col_w) }
    }

    /// What the cell `to` of view `vi` gets from the copied cell `from` of view `src` (`None`: it stays as it is).
    fn paste_put(&mut self, src: usize, from: (u32, u32), vi: usize, to: (u32, u32), o: &PasteSpecial) -> Option<Put> {
        let (col, row) = from;
        let exists = self.cell_exists(src, col, row);
        let blank = !exists || (!self.cell_filled(src, col, row) && !self.has_formula_cell(src, col, row));
        if o.skip_blanks && blank {
            return None;
        }
        let src_style = if exists { self.cell_style(src, col, row) } else { None };
        let style = match o.what {
            PasteWhat::All | PasteWhat::Formats => Some(src_style),
            PasteWhat::AllExceptBorders => {
                let keep = self.xf_at(vi, to.0, to.1);
                Some(self.graft_style(src_style, keep, false, true))
            }
            PasteWhat::FormulasAndNumberFormats | PasteWhat::ValuesAndNumberFormats => {
                let dest = self.cell_style(vi, to.0, to.1).or_else(|| Some(self.xf_at(vi, to.0, to.1)).filter(|&x| x != 0.0));
                Some(self.graft_style(dest, src_style.unwrap_or(0.0), true, false))
            }
            _ => None,
        };
        let text = if o.what.contents() { self.paste_text(src, from, vi, to, o, blank) } else { None };
        // an unchanged style is no write (the cell would be created for nothing)
        let style = style.filter(|s| *s != self.cell_style(vi, to.0, to.1) || (s.is_some() && !self.cell_exists(vi, to.0, to.1)));
        (text.is_some() || style.is_some()).then_some(Put { text, style })
    }

    /// The style `base` with the number format (`num_fmt`) or the border (`border`) of the xf `other`.
    fn graft_style(&mut self, base: Option<f64>, other: f64, num_fmt: bool, border: bool) -> Option<f64> {
        let from = base.and_then(super::cell::xf_index).unwrap_or(0);
        let other = super::cell::xf_index(other).unwrap_or(0);
        let xf = self.pool.graft(&mut self.book.styles, from, other, num_fmt, border);
        (xf != 0).then_some(xf as f64)
    }

    /// The contents written at `to` (formulas moved, or transposed; constants and values stored as they are; with the
    /// operation). `None`: the destination keeps its contents.
    fn paste_text(&mut self, src: usize, from: (u32, u32), vi: usize, to: (u32, u32), o: &PasteSpecial, blank: bool) -> Option<Content> {
        let (col, row) = from;
        let formula = !o.what.values() && self.has_formula_cell(src, col, row);
        let value = self.scalar_at(src, col, row);
        if o.op == PasteOp::None || (!blank && !formula && !matches!(value, Scalar::Num(_))) {
            // no operation, or a text, logical or error constant: pasted as it is
            return Some(if formula {
                Content::Typed(self.moved_text(src, from, to, o.transpose))
            } else {
                Content::Stored(self.scalar_code(value))
            });
        }
        let dest_formula = self.has_formula_cell(vi, to.0, to.1);
        let dest = match self.scalar_at(vi, to.0, to.1) {
            // a number held as text counts as that number (the operation converts it, as Excel's own trick does)
            t @ Scalar::Str(_) if !dest_formula => {
                let units = JsString::from_utf16(&self.scalar_units(&t));
                let year = self.opts.year;
                match uo_calc::coerce::parse_number_text(units.as_js(), &self.locale.values, self.book.workbook.date1904, year) {
                    Some(n) => Scalar::Num(n),
                    None => t,
                }
            }
            v => v,
        };
        if !dest_formula && !matches!(dest, Scalar::Num(_) | Scalar::Empty) {
            // a text, logical or error in the destination stays
            return None;
        }
        if blank && !dest_formula && matches!(dest, Scalar::Empty) {
            // nothing onto nothing: the cell stays empty
            return None;
        }
        let num = |v: &Scalar| if let Scalar::Num(n) = v { *n } else { 0.0 };
        if !formula && !dest_formula {
            let out = match o.op.apply(num(&dest), num(&value)) {
                Some(n) => Scalar::Num(n),
                None => Scalar::Err(ErrorCode::Div0),
            };
            return Some(Content::Stored(self.scalar_code(out)));
        }
        // a formula on either side: one formula `=(dest)op(src)`
        let left = if dest_formula {
            self.canonical_formula(vi, to, to, false).unwrap_or_else(|| "0".into())
        } else {
            uo_jsnum::format::to_js_string(num(&dest))
        };
        let right = if formula {
            self.canonical_formula(src, from, to, o.transpose).unwrap_or_else(|| "0".into())
        } else {
            uo_jsnum::format::to_js_string(num(&value))
        };
        Some(Content::Typed(self.to_local_formula(&format!("=({left}){}({right})", o.op.sign()))))
    }

    /// The copied cell as typed at `to`: its formula moved (or transposed) or its constant.
    fn moved_text(&mut self, src: usize, from: (u32, u32), to: (u32, u32), transpose: bool) -> Vec<u16> {
        if !transpose || !self.has_formula_cell(src, from.0, from.1) {
            return self.copy_text(src, from.0, from.1, to.0, to.1, true);
        }
        let bar = self.bar_text(src, from.0, from.1);
        if bar.ghost || bar.formula.first() == Some(&u16::from(b'{')) {
            return bar.edit;
        }
        match self.canonical_formula(src, from, to, true) {
            Some(f) => self.to_local_formula(&format!("={f}")),
            None => bar.edit,
        }
    }

    /// The canonical formula (no `=`) of the cell `from`, as written at `to` (`transpose`: its relative
    /// references' rows and columns swapped).
    fn canonical_formula(&self, vi: usize, from: (u32, u32), to: (u32, u32), transpose: bool) -> Option<String> {
        let ix = self.ix(vi);
        let canon = self.book.engine.as_ref()?.formula_text(&self.book.store, ix, from.1 - 1, from.0 - 1)?;
        let text = canon.as_js().to_string_lossy();
        if transpose {
            return transpose_formula(&text, from, to);
        }
        super::validation::shift_formula(&text, from, to)
    }

    fn scalar_at(&mut self, vi: usize, col: u32, row: u32) -> Scalar {
        if !self.cell_exists(vi, col, row) {
            return Scalar::Empty;
        }
        let ix = self.ix(vi);
        self.cell_value(ix, row - 1, col - 1)
    }

    /// Writes the cells (one undo step with the validation's frame step, when there is one).
    fn write_puts(&mut self, vi: usize, puts: Vec<((u32, u32), Put)>, book: Option<super::lines::BookStep>, label: &'static str) -> bool {
        let at: Vec<(u32, u32)> = puts.iter().map(|p| p.0).collect();
        let pending = self.begin_cells(vi, &at);
        self.batch_writes(|s| {
            for ((col, row), p) in &puts {
                match &p.text {
                    None => {}
                    Some(Content::Typed(t)) => {
                        s.set_cell_value(*col, *row, t);
                    }
                    Some(Content::Stored(code)) => {
                        s.restore_stored(vi, *col, *row, code);
                        if !code.is_empty() {
                            let g = &mut s.views[vi].grid;
                            g.max_col = g.max_col.max(*col);
                            g.max_row = g.max_row.max(*row);
                        }
                    }
                }
                match p.style {
                    None => {}
                    Some(None) => {
                        if s.cell_exists(vi, *col, *row) {
                            s.put_style(vi, *col, *row, None);
                            s.drop_if_empty(vi, *col, *row);
                        }
                    }
                    Some(Some(st)) => {
                        s.ensure_cell(vi, *col, *row);
                        s.put_style(vi, *col, *row, Some(st));
                    }
                }
            }
        });
        let styled = puts.iter().any(|(_, p)| p.style.is_some());
        let (cells, same) = self.finish_cells(vi, pending);
        if styled && !same {
            // a style can change a row's height (wrap, turned text, font size)
            self.fit_rows(vi);
        }
        if let Some(b) = &book {
            self.apply_book_step(b, true);
        }
        if same && book.is_none() {
            return false;
        }
        let steps = if same { Vec::new() } else { vec![SheetStep { sheet: vi, cells: Some(cells), before: None, after: None }] };
        self.push_undo_with(label, steps, book.map(Box::new));
        self.dirty_sheets.insert(vi);
        self.dirty = true;
        true
    }
}
