//! `model.ts` of the exporters: sheet selection, the cells as the TS model has them (rows in file order, the `<c>`
//! elements with their `t`/`v`/`s`/`f`/`<is>`), the displayed value, the dense grid (`buildGrid`), and the metrics
//! (column widths in pixels, row heights in points, hidden rows and columns, the flat fill colour).
//!
//! The rows come from the store, never as a model of the whole sheet: an ascending sheet (no file order recorded) is
//! walked row-major in bands, a sheet with a file order (duplicates, rows out of order; the TS rules only) through its
//! [`FileOrder`]. The dense grid of the TS is a lookup: a cell of a regular sheet is the store's cell at that position;
//! a sheet where a `<c r>` names another row than its `<row>` (TS rules only) gets a sparse map built in file order.

use std::collections::{BTreeMap, HashMap};

use uo_calc::cell::FileCell;
use uo_calc::key::{Area, MAX_COL, MAX_ROW, SheetIx};
use uo_calc::store::{CellKind, RawCell, RichRun, RowMeta, ValueTag};
use uo_calc::strings::{JsStr, JsString};
use uo_jsnum::conv::js_index;
use uo_jsnum::math;
use uo_numfmt::{FormatBuf, FormatLocale, FormatOptions, Value};

use super::cellvalue::{TypedKind, is_date_time_code};
use super::{ExportError, ExportLimits, SheetChoice};
use crate::book::Book;
use crate::read::model::{ColDef, Fill, Styles, Worksheet};
use crate::read::ref_to_row_col;

/// Rows of one band of the row-major walk of an ascending sheet.
const BAND: u32 = 4096;

// ───────────────────────────── selection ─────────────────────────────

/// The default of a format when no sheet is chosen.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Scope {
    /// The active sheet (CSV/TSV).
    Active,
    /// Every visible sheet; all of them when none is visible.
    All,
    /// Excel's print of a workbook: [`Scope::All`] plus the active sheet when it is hidden (measured: Excel prints the
    /// active tab even with `state="hidden"`).
    Printed,
}

/// A selected sheet: its index in the workbook and its name.
pub(crate) struct Selected {
    pub index: usize,
    pub name: String,
}

/// `selectSheets`: the sheets an export takes, each loaded (`readWorksheet`), and every shared string decoded (the TS
/// reads them all with the model).
pub(crate) fn select_sheets(book: &mut Book, choice: &SheetChoice, scope: Scope) -> Result<Vec<Selected>, ExportError> {
    let n = book.workbook.sheets.len();
    let picked: Vec<usize> = match choice {
        SheetChoice::Index(i) => match js_index(*i, n) {
            Some(i) => vec![i],
            None => return Err(ExportError::SheetIndex { index: *i, count: n }),
        },
        SheetChoice::Name(name) => match book.workbook.sheets.iter().position(|s| s.name == *name) {
            Some(i) => vec![i],
            None => return Err(ExportError::SheetName(name.clone())),
        },
        SheetChoice::Default => {
            if n == 0 {
                return Err(ExportError::NoSheets);
            }
            match scope {
                Scope::Active => {
                    // `workbook.sheets[workbook.activeTab ?? 0] ?? workbook.sheets[0]`
                    vec![js_index(book.workbook.active_tab.unwrap_or(0.0), n).unwrap_or(0)]
                }
                Scope::All | Scope::Printed => {
                    let active = js_index(book.workbook.active_tab.unwrap_or(0.0), n);
                    let visible: Vec<usize> = (0..n)
                        .filter(|&i| {
                            book.workbook.sheets.get(i).is_some_and(|s| {
                                matches!(s.state.as_deref(), None | Some("visible"))
                                    || (scope == Scope::Printed && Some(i) == active && s.state.as_deref() == Some("hidden"))
                            })
                        })
                        .collect();
                    if visible.is_empty() { (0..n).collect() } else { visible }
                }
            }
        }
    };
    let mut out = Vec::with_capacity(picked.len());
    for i in picked {
        let Some(sheet) = book.workbook.sheets.get(i) else { continue };
        let name = sheet.name.clone();
        if sheet.target.is_none() {
            return Err(ExportError::NoPart(name));
        }
        book.load_sheet(i)?;
        out.push(Selected { index: i, name });
    }
    let n_sst = book.sst.as_ref().map_or(0, crate::read::sst::SstIndex::len);
    for i in 0..n_sst {
        book.resolve_sst(u32::try_from(i).unwrap_or(u32::MAX))?;
    }
    Ok(out)
}

pub(crate) fn sheet_ix(i: usize) -> SheetIx {
    SheetIx(u32::try_from(i).unwrap_or(u32::MAX))
}

/// The sheet model (without rows) of a loaded sheet.
pub(crate) fn worksheet(book: &Book, i: usize) -> &Worksheet {
    static EMPTY: std::sync::OnceLock<Worksheet> = std::sync::OnceLock::new();
    book.sheets.get(i).and_then(Option::as_ref).unwrap_or_else(|| EMPTY.get_or_init(Worksheet::default))
}

// ───────────────────────────── rows and cells ─────────────────────────────

/// A `<c>` of a row element: a live cell of the store (its column) or a duplicate a later `<c>` hid (index into the
/// file order's shadow list).
#[derive(Clone, Copy, Debug)]
pub(crate) enum Src {
    Live(u32),
    Shadow(u32),
}

/// A `<row>` element of the TS model: `r` (0-based here), its attributes and its `<c>` in file order.
#[derive(Default)]
pub(crate) struct RowEl {
    pub row0: u32,
    pub meta: Option<RowMeta>,
    pub cells: Vec<Src>,
}

impl RowEl {
    pub fn height(&self) -> Option<f64> {
        self.meta.and_then(|m| m.height)
    }

    pub fn hidden(&self) -> bool {
        self.meta.is_some_and(|m| m.flags & RowMeta::HIDDEN != 0)
    }
}

/// Calls `f` for every row element of a sheet in FILE order (`ws.rows`): rows with cells or attributes, and the
/// attribute-less empty `<row>` elements.
pub(crate) fn for_each_row(book: &Book, ix: SheetIx, mut f: impl FnMut(&RowEl) -> Result<(), ExportError>) -> Result<(), ExportError> {
    let Some(sh) = book.store.sheet(ix) else { return Ok(()) };
    let mut el = RowEl::default();
    if let Some(fo) = &sh.file_order {
        for fr in &fo.rows {
            el.row0 = fr.row;
            el.meta = fr.meta;
            el.cells.clear();
            el.cells.extend(fr.cells.iter().map(|&item| {
                if item & uo_calc::load::FileRow::SHADOW != 0 {
                    Src::Shadow(item & !uo_calc::load::FileRow::SHADOW)
                } else {
                    Src::Live(item)
                }
            }));
            f(&el)?;
        }
        return Ok(());
    }
    // ascending: the store row-major, merged with the row attributes (sorted)
    let metas = &sh.rows;
    let mut mi = 0usize;
    let last = sh.max_row.unwrap_or(0);
    let mut buf: Vec<(u32, u32)> = Vec::new();
    let mut start = 0u32;
    let has_cells = sh.cells > 0;
    while has_cells && start <= last {
        let end = start.saturating_add(BAND - 1).min(MAX_ROW);
        buf.clear();
        book.store.each(Area { sheet: ix, r1: start, c1: 0, r2: end, c2: MAX_COL }, |r, c, _| buf.push((r, c)));
        let mut k = 0;
        while let Some(&(r, _)) = buf.get(k) {
            // attribute-only rows before this one
            while let Some(&(mr, m)) = metas.get(mi) {
                if mr >= r {
                    break;
                }
                el.row0 = mr;
                el.meta = Some(m);
                el.cells.clear();
                f(&el)?;
                mi += 1;
            }
            el.row0 = r;
            el.meta = None;
            if let Some(&(mr, m)) = metas.get(mi)
                && mr == r
            {
                el.meta = Some(m);
                mi += 1;
            }
            el.cells.clear();
            while let Some(&(rr, c)) = buf.get(k) {
                if rr != r {
                    break;
                }
                el.cells.push(Src::Live(c));
                k += 1;
            }
            f(&el)?;
        }
        if end == MAX_ROW {
            break;
        }
        start = end + 1;
    }
    while let Some(&(mr, m)) = metas.get(mi) {
        el.row0 = mr;
        el.meta = Some(m);
        el.cells.clear();
        f(&el)?;
        mi += 1;
    }
    Ok(())
}

/// A cell as the TS model holds it. The common kinds come straight from the lanes; the rest (formulas, inline strings,
/// non-canonical texts, a raw `r`/`s`) through [`uo_calc::Store::file_cell`].
pub(crate) enum TsCell {
    /// No `t` (or `t="n"`) and a canonical `<v>`: the number.
    Num { style: Option<f64>, x: f64 },
    /// `t="s"` with a canonical index.
    Sst { style: Option<f64>, index: u64 },
    /// `t="b"` with `<v>` `1` or `0`.
    Bool { style: Option<f64>, b: bool },
    /// Anything else, as the model has it.
    File(Box<FileCell>),
}

impl TsCell {
    /// The properties of the runs of a rich text ([`Book::run_props`]).
    pub fn run_props(&self, book: &Book) -> Vec<u32> {
        let rich = |i: usize| book.store.sst.get(i).and_then(Option::as_ref).and_then(|s| s.rich).and_then(|k| book.store.rich_runs(k));
        let runs = match self {
            TsCell::Sst { index, .. } => usize::try_from(*index).ok().and_then(rich),
            TsCell::File(c) if js_eq(c.t.as_ref(), "s") => {
                let i = c.v.as_ref().and_then(|v| js_index(uo_jsnum::parse::parse_int(&lossy(v), 10), book.store.sst.len()));
                i.and_then(rich)
            }
            TsCell::File(c) => c.is.as_ref().and_then(|is| is.runs.as_deref()),
            _ => None,
        };
        runs.into_iter().flatten().filter_map(|r| r.props).collect()
    }
}

fn lane_style(raw: RawCell) -> Option<f64> {
    raw.style.checked_sub(1).map(f64::from)
}

/// The cell of a row element (`None`: the store has no cell there).
pub(crate) fn ts_cell(book: &Book, ix: SheetIx, row0: u32, src: Src) -> Option<TsCell> {
    match src {
        Src::Live(col) => {
            let raw = book.store.get(ix, row0, col)?;
            let k = raw.kind;
            if !k.has(CellKind::HAS_EXTRA) && !k.has(CellKind::HAS_FORMULA) && k.has(CellKind::HAS_VALUE) {
                match k.tag() {
                    ValueTag::None => return Some(TsCell::Num { style: lane_style(raw), x: raw.number() + 0.0 }),
                    ValueTag::Sst => return Some(TsCell::Sst { style: lane_style(raw), index: raw.payload }),
                    ValueTag::Bool => return Some(TsCell::Bool { style: lane_style(raw), b: raw.payload == 1 }),
                    _ => {}
                }
            }
            book.store.file_cell(ix, row0, col).map(|c| TsCell::File(Box::new(c)))
        }
        Src::Shadow(i) => {
            let fo = book.store.sheet(ix)?.file_order.as_ref()?;
            fo.shadowed.get(i as usize).map(|(_, c)| TsCell::File(Box::new(c.clone())))
        }
    }
}

fn js_eq(s: Option<&JsString>, lit: &str) -> bool {
    s.is_some_and(|s| s.as_js().eq_str(lit))
}

fn lossy(s: &JsString) -> String {
    s.as_js().to_string_lossy()
}

impl TsCell {
    /// `cell.style`.
    pub fn style(&self) -> Option<f64> {
        match self {
            TsCell::Num { style, .. } | TsCell::Sst { style, .. } | TsCell::Bool { style, .. } => *style,
            TsCell::File(c) => c.s,
        }
    }

    /// `cell.formula` (`<f>` text).
    pub fn formula(&self) -> Option<&JsString> {
        match self {
            TsCell::File(c) => c.f.as_ref(),
            _ => None,
        }
    }
}

/// The `(col, row)` the TS reads from a cell's `ref` (`refToRowCol`): the canonical position, or the raw `r` of the
/// file (another row under the TS rules).
pub(crate) fn ref_pos(book: &Book, ix: SheetIx, row0: u32, src: Src) -> (f64, f64) {
    let canonical = |col: u32| (f64::from(col) + 1.0, f64::from(row0) + 1.0);
    match src {
        Src::Live(col) => {
            let raw = book.store.get(ix, row0, col);
            if raw.is_some_and(|r| r.kind.has(CellKind::HAS_EXTRA))
                && let Some(rr) = book.store.extra(ix, row0, col).and_then(|e| e.raw_ref.as_ref())
            {
                return ref_text_pos(rr).unwrap_or(canonical(col));
            }
            canonical(col)
        }
        Src::Shadow(i) => {
            let Some(fo) = book.store.sheet(ix).and_then(|s| s.file_order.as_ref()) else { return (0.0, 0.0) };
            match fo.shadowed.get(i as usize) {
                Some((col, c)) => c.r#ref.as_ref().and_then(ref_text_pos).unwrap_or(canonical(*col)),
                None => (0.0, 0.0),
            }
        }
    }
}

fn ref_text_pos(r: &JsString) -> Option<(f64, f64)> {
    match r.as_js() {
        JsStr::Latin1(b) => ref_to_row_col(b),
        JsStr::Utf16(_) => ref_to_row_col(lossy(r).as_bytes()),
    }
}

// ───────────────────────────── display value ─────────────────────────────

/// `GridCell`: the displayed text, the colour the format asks (`[Red]`), whether the value is numeric (General aligns
/// right) and the cell's `s`.
#[derive(Clone, Debug, Default)]
pub(crate) struct GridCell {
    pub text: Vec<u16>,
    pub color: Option<String>,
    pub numeric: bool,
    pub xf: Option<f64>,
    /// What only the print needs ([`GridRow::load_print`]).
    pub print: Option<Box<PrintFacts>>,
}

/// More of a cell, for its place on paper.
#[derive(Clone, Debug, Default)]
pub(crate) struct PrintFacts {
    /// A number in General: its text depends on the column.
    pub general: Option<f64>,
    /// The number, for another format.
    pub num: Option<f64>,
    /// A boolean or an error: centred without an alignment.
    pub center: bool,
    /// The runs of a rich text, read only where the cell is drawn: a page loads the whole of its rows.
    pub rich: Option<Rich>,
}

/// Where the runs of a rich text are.
#[derive(Clone, Debug)]
pub(crate) enum Rich {
    /// The key of [`uo_calc::Store::rich_runs`].
    Shared(u32),
    Inline(Box<FileCell>),
}

impl Rich {
    /// The texts and their properties (`Book::run_props`).
    pub fn runs<'a>(&'a self, book: &'a Book) -> &'a [RichRun] {
        match self {
            Rich::Shared(k) => book.store.rich_runs(*k),
            Rich::Inline(c) => c.is.as_ref().and_then(|is| is.runs.as_deref()),
        }
        .unwrap_or_default()
    }
}

/// `TypedValue`.
pub(crate) struct Typed<'c> {
    pub kind: TypedKind,
    pub num: f64,
    pub text: Vec<u16>,
    pub boolean: bool,
    pub formula: Option<&'c JsString>,
}

/// SameValueZero of two Map keys.
fn same_key(a: f64, b: f64) -> bool {
    a == b || (a.is_nan() && b.is_nan())
}

/// The effective format code of a cell format: the custom `numFmt`, else the locale's built-in, else `General`.
fn code_of(styles: &Styles, num_fmt_id: f64, loc: &FormatLocale) -> Vec<u16> {
    if let Some((_, code)) = styles.num_fmts.iter().find(|(k, _)| same_key(*k, num_fmt_id)) {
        return code.encode_utf16().collect();
    }
    let builtin = if num_fmt_id >= 0.0 && num_fmt_id.fract() == 0.0 && num_fmt_id <= f64::from(u32::MAX) {
        // an integer id in u32 range
        uo_numfmt::builtin_format_code(uo_jsnum::conv::to_uint32(num_fmt_id), loc)
    } else {
        None
    };
    builtin.unwrap_or("General").encode_utf16().collect()
}

/// Whether the names of the formats are Portuguese: the only language besides English with the errors of Excel. A decimal comma
/// says nothing (German, Spanish and French have it too).
fn in_portuguese(loc: &FormatLocale) -> bool {
    let january = |l: &FormatLocale| l.months_long.first().map(|m| m.to_lowercase());
    january(loc) == january(uo_numfmt::pt_br())
}

/// What every export of one workbook shares: the locale, the format code of each cell format, the formatter's buffers.
pub(crate) struct Ctx<'b> {
    pub book: &'b Book,
    pub loc: &'b FormatLocale,
    /// The code of each `cellXfs` entry; the last one is the code of a cell without a format entry (`numFmtId` 0).
    codes: Vec<Box<[u16]>>,
    buf: FormatBuf,
}

impl<'b> Ctx<'b> {
    pub fn new(book: &'b Book, loc: &'b FormatLocale) -> Self {
        let styles = &book.styles;
        let mut codes: Vec<Box<[u16]>> = styles.cell_xfs.iter().map(|xf| code_of(styles, xf.num_fmt_id, loc).into_boxed_slice()).collect();
        codes.push(code_of(styles, 0.0, loc).into_boxed_slice());
        Ctx { book, loc, codes, buf: FormatBuf::new() }
    }

    pub fn styles(&self) -> &'b Styles {
        &self.book.styles
    }

    /// `effectiveCode`: `cellXfs[cell.style ?? 0]`'s code.
    pub fn code(&self, style: Option<f64>) -> &[u16] {
        let n = self.book.styles.cell_xfs.len();
        let i = js_index(style.unwrap_or(0.0), n).unwrap_or(n);
        self.codes.get(i).or_else(|| self.codes.last()).map_or(&[][..], |c| &c[..])
    }

    /// `formatValue(n, code, {locale, date1904})` into `out` (cleared first); the colour.
    pub fn format(&mut self, x: f64, style: Option<f64>, out: &mut Vec<u16>) -> Option<String> {
        out.clear();
        let opts = FormatOptions { locale: Some(self.loc), col_width_chars: None, date1904: self.book.workbook.date1904, show_zeros: true };
        let n = self.book.styles.cell_xfs.len();
        let i = js_index(style.unwrap_or(0.0), n).unwrap_or(n);
        let code = self.codes.get(i).or_else(|| self.codes.last()).map_or(&[][..], |c| &c[..]);
        uo_numfmt::format_value_into(Value::Num(x), Some(code), &opts, &mut self.buf, out);
        self.buf.color().map(str::to_owned)
    }

    /// `x` in another number format.
    pub fn format_as(&mut self, x: f64, code: &[u16], out: &mut Vec<u16>) -> Option<String> {
        out.clear();
        let opts = FormatOptions { locale: Some(self.loc), col_width_chars: None, date1904: self.book.workbook.date1904, show_zeros: true };
        uo_numfmt::format_value_into(Value::Num(x), Some(code), &opts, &mut self.buf, out);
        self.buf.color().map(str::to_owned)
    }

    /// The shared string `i` (`model.sharedStrings[i]?.text ?? ''`).
    fn sst(&self, i: f64, out: &mut Vec<u16>) {
        let n = self.book.store.sst.len();
        if let Some(i) = js_index(i, n)
            && let Some(id) = self.book.store.sst_text(u32::try_from(i).unwrap_or(u32::MAX))
        {
            self.book.store.strings.get(id).extend_into(out);
        }
    }

    /// `displayValue` into `g` (`xf` left as it is).
    pub fn display(&mut self, cell: &TsCell, g: &mut GridCell) {
        g.text.clear();
        g.color = None;
        g.numeric = false;
        match cell {
            TsCell::Num { style, x } => {
                g.color = self.format(*x, *style, &mut g.text);
                g.numeric = true;
            }
            TsCell::Sst { index, .. } => self.sst(*index as f64, &mut g.text),
            TsCell::Bool { b, .. } => g.text.extend(if *b { "VERDADEIRO" } else { "FALSO" }.encode_utf16()),
            TsCell::File(c) => {
                let t = c.t.as_ref();
                if js_eq(t, "s") && c.v.is_some() {
                    let i = c.v.as_ref().map_or(f64::NAN, |v| uo_jsnum::parse::parse_int(&lossy(v), 10));
                    self.sst(i, &mut g.text);
                } else if js_eq(t, "inlineStr") {
                    if let Some(text) = c.is.as_ref().and_then(|is| is.text.as_ref()) {
                        text.as_js().extend_into(&mut g.text);
                    }
                } else if js_eq(t, "b") {
                    let one = c.v.as_ref().is_some_and(|v| v.as_js().eq_str("1"));
                    g.text.extend(if one { "VERDADEIRO" } else { "FALSO" }.encode_utf16());
                } else if js_eq(t, "e") {
                    if let Some(v) = &c.v {
                        v.as_js().extend_into(&mut g.text);
                    }
                } else if let Some(v) = &c.v {
                    if js_eq(t, "str") {
                        v.as_js().extend_into(&mut g.text);
                    } else {
                        let n = uo_jsnum::parse::parse_float(&lossy(v));
                        if n.is_nan() {
                            v.as_js().extend_into(&mut g.text);
                        } else {
                            g.color = self.format(n, c.s, &mut g.text);
                            g.numeric = true;
                        }
                    }
                }
            }
        }
    }

    /// `typedValue`.
    pub fn typed<'c>(&self, cell: Option<&'c TsCell>) -> Typed<'c> {
        let mut t = Typed { kind: TypedKind::Empty, num: 0.0, text: Vec::new(), boolean: false, formula: None };
        let Some(cell) = cell else { return t };
        t.formula = cell.formula();
        let number = |t: &mut Typed<'c>, n: f64, style: Option<f64>| {
            let (date, time) = is_date_time_code(self.code(style));
            t.num = n;
            t.kind = if date {
                TypedKind::Date
            } else if time {
                TypedKind::Time
            } else {
                TypedKind::Number
            };
        };
        match cell {
            TsCell::Num { style, x } => number(&mut t, *x, *style),
            TsCell::Sst { index, .. } => {
                t.kind = TypedKind::String;
                self.sst(*index as f64, &mut t.text);
            }
            TsCell::Bool { b, .. } => {
                t.kind = TypedKind::Boolean;
                t.boolean = *b;
            }
            TsCell::File(c) => {
                let ty = c.t.as_ref();
                if js_eq(ty, "s") && c.v.is_some() {
                    t.kind = TypedKind::String;
                    let i = c.v.as_ref().map_or(f64::NAN, |v| uo_jsnum::parse::parse_int(&lossy(v), 10));
                    self.sst(i, &mut t.text);
                } else if js_eq(ty, "inlineStr") {
                    t.kind = TypedKind::String;
                    if let Some(is) = &c.is {
                        match (&is.text, &is.runs) {
                            (Some(text), _) => text.as_js().extend_into(&mut t.text),
                            (None, Some(runs)) => runs.iter().for_each(|r| r.text.as_js().extend_into(&mut t.text)),
                            (None, None) => {}
                        }
                    }
                } else if js_eq(ty, "b") {
                    t.kind = TypedKind::Boolean;
                    t.boolean = c.v.as_ref().is_some_and(|v| v.as_js().eq_str("1"));
                } else if js_eq(ty, "e") {
                    t.kind = TypedKind::Error;
                    if let Some(v) = &c.v {
                        v.as_js().extend_into(&mut t.text);
                    }
                } else if let Some(v) = &c.v {
                    if js_eq(ty, "str") {
                        t.kind = TypedKind::String;
                        v.as_js().extend_into(&mut t.text);
                    } else {
                        let n = uo_jsnum::parse::parse_float(&lossy(v));
                        if n.is_nan() {
                            t.kind = TypedKind::String;
                            v.as_js().extend_into(&mut t.text);
                        } else {
                            number(&mut t, n, c.s);
                        }
                    }
                }
            }
        }
        t
    }
}

// ───────────────────────────── merges ─────────────────────────────

/// A merged area, 1-based inclusive (`GridMerge`), as numbers (the references are read with `parseInt`).
#[derive(Clone, Copy, Debug)]
pub(crate) struct Merge {
    pub r0: f64,
    pub c0: f64,
    pub r1: f64,
    pub c1: f64,
}

/// "Which merge covers (r, c)" for rows visited in ascending order: the merges whose rows include the current row, in
/// list order (the LAST one covering a cell wins, as the TS map that each merge overwrites).
pub(crate) struct MergeIndex {
    merges: Vec<Merge>,
    /// Indices sorted by first row.
    by_start: Vec<usize>,
    next: usize,
    row: f64,
    active: Vec<usize>,
}

impl MergeIndex {
    pub fn new(merges: Vec<Merge>) -> Self {
        let mut by_start: Vec<usize> = (0..merges.len()).filter(|&i| merges.get(i).is_some_and(|m| m.r0 <= m.r1)).collect();
        by_start.sort_by(|&a, &b| {
            let (x, y) = (merges.get(a).map_or(0.0, |m| m.r0), merges.get(b).map_or(0.0, |m| m.r0));
            x.total_cmp(&y)
        });
        MergeIndex { merges, by_start, next: 0, row: f64::NEG_INFINITY, active: Vec::new() }
    }

    fn seek(&mut self, r: f64) {
        if r < self.row {
            self.next = 0;
            self.active.clear();
        }
        self.row = r;
        while let Some(&i) = self.by_start.get(self.next) {
            if self.merges.get(i).is_some_and(|m| m.r0 <= r) {
                let at = self.active.partition_point(|&a| a < i);
                self.active.insert(at, i);
                self.next += 1;
            } else {
                break;
            }
        }
        let merges = &self.merges;
        self.active.retain(|&i| merges.get(i).is_some_and(|m| m.r1 >= r));
    }

    /// Every merge (list order).
    pub fn all(&self) -> &[Merge] {
        &self.merges
    }

    /// The last merge (in list order) covering `(r, c)`.
    pub fn at(&mut self, r: f64, c: f64) -> Option<Merge> {
        self.seek(r);
        self.active.iter().rev().filter_map(|&i| self.merges.get(i)).find(|m| m.c0 <= c && c <= m.c1).copied()
    }

    /// Whether a merge covers `(r, c)` other than at its own first cell (`covered` of ODS/SpreadsheetML).
    pub fn covered(&mut self, r: f64, c: f64) -> bool {
        self.seek(r);
        self.active.iter().filter_map(|&i| self.merges.get(i)).any(|m| m.c0 <= c && c <= m.c1 && !(m.r0 == r && m.c0 == c))
    }
}

/// The `{a, b}` of `range.split(':')` (the first two pieces).
fn split2(range: &str) -> (&str, Option<&str>) {
    let mut it = range.split(':');
    (it.next().unwrap_or(""), it.next())
}

/// The merges of a typed format (ODS/SpreadsheetML): both ends required (`if (!a || !b) continue`), a reference without
/// a cell an error (no `try` there), the corners as written (not ordered).
pub(crate) fn typed_merges(ws: &Worksheet) -> Result<Vec<Merge>, ExportError> {
    let mut out = Vec::new();
    for range in &ws.merges {
        let (a, b) = split2(range);
        let Some(b) = b else { continue };
        if a.is_empty() || b.is_empty() {
            continue;
        }
        let s = ref_to_row_col(a.as_bytes()).ok_or_else(|| ExportError::BadReference(a.to_owned()))?;
        let e = ref_to_row_col(b.as_bytes()).ok_or_else(|| ExportError::BadReference(b.to_owned()))?;
        out.push(Merge { r0: s.1, c0: s.0, r1: e.1, c1: e.0 });
    }
    Ok(out)
}

// ───────────────────────────── the dense grid ─────────────────────────────

/// `buildGrid`: the used area (the last row element with a cell, the last column of a cell reference, extended by the
/// merges) and the cell at each position (the reference's position, the LAST `<c>` in file order winning).
pub(crate) struct Grid {
    pub ix: SheetIx,
    pub index: usize,
    pub name: String,
    pub row_count: u32,
    pub col_count: u32,
    pub merges: MergeIndex,
    /// The sparse map of a sheet whose positions are not the store's (TS rules only): `(row, col)` 1-based → the cell.
    irregular: Option<BTreeMap<(u32, u32), (u32, Src)>>,
}

fn to_count(x: f64) -> u32 {
    // x is a whole number in 0..=u32::MAX here (bounded by the limit check)
    uo_jsnum::conv::to_uint32(x)
}

pub(crate) fn build_grid(book: &Book, sel: &Selected, limits: &ExportLimits) -> Result<Grid, ExportError> {
    let ix = sheet_ix(sel.index);
    let mut rows = 0.0f64;
    let mut cols = 0.0f64;
    let mut displaced = book.store.sheet(ix).is_some_and(|s| s.file_order.is_some());
    for_each_row(book, ix, |el| {
        if el.cells.is_empty() {
            return Ok(());
        }
        let r = f64::from(el.row0) + 1.0;
        if r > rows {
            rows = r;
        }
        for &src in &el.cells {
            let (c, rr) = ref_pos(book, ix, el.row0, src);
            if c > cols {
                cols = c;
            }
            if rr != r {
                displaced = true;
            }
        }
        Ok(())
    })?;
    let ws = worksheet(book, sel.index);
    let mut merges = Vec::new();
    for m in &ws.merges {
        let (a, b) = split2(m);
        if a.is_empty() {
            continue;
        }
        let Some(s) = ref_to_row_col(a.as_bytes()) else { continue };
        let e = match b.filter(|b| !b.is_empty()) {
            Some(b) => match ref_to_row_col(b.as_bytes()) {
                Some(e) => e,
                None => continue,
            },
            None => s,
        };
        let g = Merge { r0: math::min(s.1, e.1), c0: math::min(s.0, e.0), r1: math::max(s.1, e.1), c1: math::max(s.0, e.0) };
        if g.r1 > rows {
            rows = g.r1;
        }
        if g.c1 > cols {
            cols = g.c1;
        }
        merges.push(g);
    }
    check_cells(rows, cols, limits)?;
    let (row_count, col_count) = (to_count(rows), to_count(cols));
    let irregular = if displaced {
        let mut map = BTreeMap::new();
        for_each_row(book, ix, |el| {
            for &src in &el.cells {
                let (c, r) = ref_pos(book, ix, el.row0, src);
                if r < 1.0 || r > rows || c < 1.0 || c > cols {
                    continue;
                }
                map.insert((to_count(r), to_count(c)), (el.row0, src));
            }
            Ok(())
        })?;
        Some(map)
    } else {
        None
    };
    Ok(Grid { ix, index: sel.index, name: sel.name.clone(), row_count, col_count, merges: MergeIndex::new(merges), irregular })
}

/// The bound of a dense walk of `rows × cols`.
pub(crate) fn check_cells(rows: f64, cols: f64, limits: &ExportLimits) -> Result<(), ExportError> {
    let fits = (rows * cols).partial_cmp(&(limits.max_grid_cells as f64)).is_some_and(|o| o != std::cmp::Ordering::Greater);
    if !fits || rows > f64::from(u32::MAX) || cols > f64::from(u32::MAX) {
        return Err(ExportError::Limit("grid cells"));
    }
    Ok(())
}

impl Grid {
    /// The cells of grid row `r` (1-based), in column order: `(col, cell)`.
    pub fn row(&self, book: &Book, r: u32, out: &mut Vec<(u32, TsCell)>) {
        out.clear();
        if r == 0 || r > self.row_count {
            return;
        }
        match &self.irregular {
            Some(map) => {
                for (&(_, c), &(row0, src)) in map.range((r, 0)..=(r, u32::MAX)) {
                    if let Some(cell) = ts_cell(book, self.ix, row0, src) {
                        out.push((c, cell));
                    }
                }
            }
            None => {
                let row0 = r - 1;
                let mut cols: Vec<u32> = Vec::new();
                let c2 = self.col_count.saturating_sub(1).min(MAX_COL);
                if self.col_count > 0 {
                    book.store.each(Area { sheet: self.ix, r1: row0, c1: 0, r2: row0, c2 }, |_, c, _| cols.push(c));
                }
                for c in cols {
                    if let Some(cell) = ts_cell(book, self.ix, row0, Src::Live(c)) {
                        out.push((c + 1, cell));
                    }
                }
            }
        }
    }

    /// `mergeAt(r, c)`.
    pub fn merge_at(&mut self, r: u32, c: u32) -> Option<Merge> {
        self.merges.at(f64::from(r), f64::from(c))
    }
}

/// The displayed cells of one grid row, by column (`grid.cells[r - 1]`).
pub(crate) struct GridRow {
    pub cells: Vec<(u32, GridCell)>,
    scratch: Vec<(u32, TsCell)>,
}

/// A cell with the facts of the print.
fn print_cell(ctx: &mut Ctx<'_>, cell: &TsCell, general: &[u16]) -> GridCell {
    let mut g = GridCell::default();
    ctx.display(cell, &mut g);
    g.xf = cell.style();
    let mut f = PrintFacts::default();
    let mut index = None;
    match cell {
        TsCell::Num { x, .. } => f.num = Some(*x),
        TsCell::Bool { .. } => f.center = true,
        TsCell::Sst { index: i, .. } => index = usize::try_from(*i).ok(),
        TsCell::File(c) => {
            let t = c.t.as_ref();
            if js_eq(t, "s") {
                index = c.v.as_ref().and_then(|v| js_index(uo_jsnum::parse::parse_int(&lossy(v), 10), ctx.book.store.sst.len()));
            } else if js_eq(t, "inlineStr") {
                if c.is.as_ref().and_then(|is| is.runs.as_ref()).is_some_and(|r| !r.is_empty()) {
                    f.rich = Some(Rich::Inline(c.clone()));
                }
            } else if js_eq(t, "b") || js_eq(t, "e") {
                f.center = true;
                if js_eq(t, "e") && in_portuguese(ctx.loc) {
                    g.text = crate::grid::text::localize_error(&g.text);
                }
            } else if g.numeric {
                f.num = c.v.as_ref().map(|v| uo_jsnum::parse::parse_float(&lossy(v)));
            }
        }
    }
    if let Some(i) = index {
        let rich = ctx.book.store.sst.get(i).and_then(Option::as_ref).and_then(|s| s.rich);
        f.rich = rich.filter(|&k| ctx.book.store.rich_runs(k).is_some_and(|r| !r.is_empty())).map(Rich::Shared);
    }
    if ctx.code(g.xf) == general {
        f.general = f.num;
    }
    g.print = Some(Box::new(f));
    g
}

impl GridRow {
    pub fn new() -> Self {
        GridRow { cells: Vec::new(), scratch: Vec::new() }
    }

    /// Loads row `r` of the grid with the displayed values.
    pub fn load(&mut self, ctx: &mut Ctx<'_>, grid: &Grid, r: u32) {
        grid.row(ctx.book, r, &mut self.scratch);
        self.cells.clear();
        for (c, cell) in self.scratch.drain(..) {
            let mut g = GridCell::default();
            ctx.display(&cell, &mut g);
            g.xf = cell.style();
            self.cells.push((c, g));
        }
    }

    /// [`GridRow::load`] with the facts of the print; errors in the language of the workbook's formats. Of a page with the columns
    /// `band`, only the cells that can be drawn on it or stop a text: those in it, and on each side as far as a cell with a text (a
    /// sheet of a thousand columns has a hundred pages across). `always`: a cell drawn wherever it is; `None`, one that does not
    /// print.
    pub fn load_print(
        &mut self,
        ctx: &mut Ctx<'_>,
        grid: &Grid,
        r: u32,
        band: (u32, u32),
        always: &dyn Fn(u32, Option<f64>) -> Option<bool>,
    ) {
        grid.row(ctx.book, r, &mut self.scratch);
        self.cells.clear();
        let general: Vec<u16> = "General".encode_utf16().collect();
        let scratch = std::mem::take(&mut self.scratch);
        let (from, to) = (scratch.partition_point(|x| x.0 < band.0), scratch.partition_point(|x| x.0 <= band.1));
        // a conditional format can still hide the text of the cell next to the page
        let stops = |c: u32, g: &GridCell| !g.text.is_empty() && c.saturating_add(1) < band.0;
        let mut open = true;
        for (c, cell) in scratch.get(..from).unwrap_or(&[]).iter().rev() {
            let Some(always) = always(*c, cell.style()) else { continue };
            if open || always {
                let g = print_cell(ctx, cell, &general);
                open = open && !stops(*c, &g);
                self.cells.push((*c, g));
            }
        }
        self.cells.reverse();
        let mut open = true;
        for (i, (c, cell)) in scratch.iter().enumerate().skip(from) {
            let Some(always) = always(*c, cell.style()) else { continue };
            if i < to || open || always {
                let g = print_cell(ctx, cell, &general);
                open = open && (i < to || g.text.is_empty() || *c <= band.1.saturating_add(1));
                self.cells.push((*c, g));
            }
        }
        self.scratch = scratch;
    }

    /// The cell at column `c` (1-based).
    pub fn get(&self, c: u32) -> Option<&GridCell> {
        self.cells.binary_search_by_key(&c, |(k, _)| *k).ok().and_then(|i| self.cells.get(i)).map(|(_, g)| g)
    }
}

// ───────────────────────────── metrics ─────────────────────────────

/// `colWidthPx`: a column width in characters (`<col width>`) as pixels at 96 dpi with the max digit width 7 (Aptos
/// Narrow 11, the component's metric): `floor(((256 * w + floor(128 / 7)) / 256) * 7)`.
#[must_use]
pub fn col_width_px(width: f64) -> f64 {
    let mdw = 7.0;
    math::floor(((256.0 * width + math::floor(128.0 / mdw)) / 256.0) * mdw)
}

/// Default column width in pixels when the package says nothing.
const DEFAULT_COL_W_PX: f64 = 64.0;
/// Default row height in points (Excel pt-BR, Aptos Narrow 11).
const DEFAULT_ROW_H_PT: f64 = 15.0;

/// The 1-based columns `max(1, min)..=min(n, max)` of a `<col>` (empty for NaN bounds).
fn col_span(cd: &ColDef, n: u32) -> std::ops::RangeInclusive<u32> {
    let lo = math::max(1.0, cd.min);
    let hi = math::min(f64::from(n), cd.max);
    if lo.partial_cmp(&hi).is_none_or(|o| o == std::cmp::Ordering::Greater) {
        #[allow(clippy::reversed_empty_ranges)]
        return 1..=0;
    }
    // `c++` from `lo`: whole columns only touch the array's entries (a fractional start sets other properties)
    if lo.fract() != 0.0 {
        #[allow(clippy::reversed_empty_ranges)]
        return 1..=0;
    }
    to_count(lo)..=to_count(math::floor(hi))
}

/// `colWidthsPx`: the width in pixels of columns `1..=n` (`<cols>` over the sheet's default).
#[must_use]
pub fn col_widths_px(ws: &Worksheet, n: u32) -> Vec<f64> {
    let sfp = ws.sheet_format_pr.as_ref();
    let def = match (sfp.and_then(|s| s.default_col_width), sfp.and_then(|s| s.base_col_width)) {
        (Some(w), _) => col_width_px(w),
        (None, Some(b)) => col_width_px(b + 5.0 / 7.0),
        (None, None) => DEFAULT_COL_W_PX,
    };
    let mut out = vec![def; n as usize];
    for cd in &ws.cols {
        let Some(w) = cd.width else { continue };
        let px = col_width_px(w);
        for c in col_span(cd, n) {
            if let Some(slot) = out.get_mut(c as usize - 1) {
                *slot = px;
            }
        }
    }
    out
}

/// `rowHeightsPt`: the height in points of rows `1..=n` (the `ht` of the row elements, the last one winning, over the
/// sheet's default).
pub fn row_heights_pt(book: &Book, i: usize, n: u32) -> Result<Vec<f64>, ExportError> {
    let ws = worksheet(book, i);
    let def = ws.sheet_format_pr.as_ref().and_then(|s| s.default_row_height).unwrap_or(DEFAULT_ROW_H_PT);
    let mut out = vec![def; n as usize];
    for_each_row(book, sheet_ix(i), |el| {
        if let Some(h) = el.height()
            && el.row0 < n
            && let Some(slot) = out.get_mut(el.row0 as usize)
        {
            *slot = h;
        }
        Ok(())
    })?;
    Ok(out)
}

/// `hiddenCols`: the hidden columns among `1..=n`.
pub(crate) fn hidden_cols(ws: &Worksheet, n: u32) -> Vec<bool> {
    let mut out = vec![false; n as usize];
    for cd in ws.cols.iter().filter(|c| c.hidden) {
        for c in col_span(cd, n) {
            if let Some(slot) = out.get_mut(c as usize - 1) {
                *slot = true;
            }
        }
    }
    out
}

/// `hiddenRows`: the 1-based rows any row element of which is hidden.
pub(crate) fn hidden_rows(book: &Book, i: usize) -> Result<std::collections::HashSet<u32>, ExportError> {
    let mut out = std::collections::HashSet::new();
    for_each_row(book, sheet_ix(i), |el| {
        if el.hidden() {
            out.insert(el.row0 + 1);
        }
        Ok(())
    })?;
    Ok(out)
}

/// `fillColor`: the flat colour of a fill (solid: the foreground; a gradient: its first stop; another pattern: the
/// pattern colour, else the background).
pub(crate) fn fill_color(fill: Option<&Fill>) -> Option<&str> {
    let fill = fill?;
    if fill.pattern.as_deref() == Some("solid") {
        return fill.fg_color.as_deref();
    }
    if let Some(g) = &fill.gradient {
        return g.stops.first().map(|s| s.color.as_str());
    }
    match fill.pattern.as_deref() {
        Some(p) if p != "none" => fill.fg_color.as_deref().or(fill.bg_color.as_deref()),
        _ => None,
    }
}

/// `styles.<table>[id]` for a JS number id.
pub(crate) fn at<T>(v: &[T], id: f64) -> Option<&T> {
    js_index(id, v.len()).and_then(|i| v.get(i))
}

// ───────────────────────────── text output ─────────────────────────────

/// Appends UTF-16 text to a UTF-8 output as `TextEncoder` writes it (a lone surrogate is U+FFFD).
pub(crate) fn push_units(out: &mut String, units: &[u16]) {
    if units.iter().all(|&u| u < 0x80) {
        out.extend(units.iter().map(|&u| char::from(u as u8)));
        return;
    }
    out.extend(char::decode_utf16(units.iter().copied()).map(|c| c.unwrap_or('\u{fffd}')));
}

/// `String(x)`.
pub(crate) fn push_num(out: &mut String, x: f64) {
    uo_jsnum::format::to_js_string_into(x, out);
}

/// The ODS/SpreadsheetML map key of a `(col, row)` pair (`${col},${row}`): equal numbers, equal keys.
pub(crate) fn pos_key(c: f64, r: f64) -> (u64, u64) {
    let norm = |x: f64| if x == 0.0 { 0u64 } else { uo_jsnum::conv::canonicalize_nan(x).to_bits() };
    (norm(c), norm(r))
}

/// A small map from position keys.
pub(crate) type PosMap<V> = HashMap<(u64, u64), V>;

#[cfg(test)]
mod tests {
    #[test]
    fn errors_are_portuguese_only_in_portuguese() {
        let pt = uo_numfmt::pt_br().clone();
        assert!(super::in_portuguese(&pt));
        let mut de = pt;
        de.months_long[0] = "Januar".to_owned();
        assert_eq!(de.decimal, ",");
        assert!(!super::in_portuguese(&de));
    }
}
