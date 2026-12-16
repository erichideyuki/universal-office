//! The fill handle (AutoFill): dragging the corner of the selection extends it and fills the new cells from it, as
//! Excel does.
//!
//! Each line along the drag (a column for a vertical drag, a row for a horizontal one) repeats the selected cells as a
//! pattern, and the runs of cells that form a series continue it:
//!
//! - numbers: one number is copied (Ctrl: counts up by 1); two or more follow their linear best fit (two cells: their
//!   step);
//! - dates: one date counts up by a day, one time by an hour; dates on the same day of the month that step by whole
//!   months keep that step in months (the day capped at the month's end), other dates follow their linear fit;
//! - month and weekday names (English, Portuguese and Spanish, full or short), in the case they were typed;
//! - text ending in a number (`Item 1`, `Lote 007`) counts that number up, keeping its zero padding;
//! - formulas, plain text, logicals, errors and empty cells are copied (relative references shifted).
//!
//! Ctrl turns a series into a copy (and a lone number into a count). Dragging up or left runs the same series
//! backwards. Merged cells and array formulas in the way are refused ([`FillRefusal`]); nothing changes then.

use uo_calc::{Area, Scalar};

use super::cell::format_of;
use super::stored::number_code;
use super::{MAX_COLS, MAX_ROWS, Rect, Session};
use crate::grid::{FmtCategory, format_category};

/// Why an AutoFill was refused (nothing changed).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FillRefusal {
    /// No worksheet is active (or a chart sheet is).
    NoSheet,
    /// The target does not extend the selection in exactly one direction.
    Shape,
    /// Merged cells are in the source or the target.
    Merge,
    /// An array formula, a spill or a data table is in the target, or an array formula in the source.
    Array,
}

/// The lists AutoFill continues: lower-case names, in their order. Short names first among the same language, so
/// `mar` reads as a month before a weekday.
const LISTS: [(&str, &[&str]); 12] = [
    ("en", &["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]),
    ("en", &["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"]),
    ("en", &["sun", "mon", "tue", "wed", "thu", "fri", "sat"]),
    ("en", &["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]),
    ("pt", &["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]),
    ("pt", &["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]),
    ("pt", &["dom", "seg", "ter", "qua", "qui", "sex", "sáb"]),
    ("pt", &["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"]),
    ("es", &["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]),
    ("es", &["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]),
    ("es", &["dom", "lun", "mar", "mié", "jue", "vie", "sáb"]),
    ("es", &["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]),
];

/// How a name was typed: all capitals, a capital first, or as the list has it (lower case).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Case {
    Upper,
    Title,
    Lower,
}

/// What a source cell is to AutoFill.
#[derive(Clone, Debug)]
enum Kind {
    /// Copied as it is (formulas shifted).
    Copy,
    /// A number; `date`/`time` by its format.
    Num { v: f64, date: bool, time: bool },
    /// A name of the lists `lists` (indexes into [`LISTS`]) at position `idx` of each.
    Name { lists: Vec<(usize, usize)>, case: Case },
    /// Text ending in digits: `prefix`, the number and its width (zero padding).
    Counted { prefix: Vec<u16>, n: f64, width: usize },
}

/// One write of a fill: source column and row, target column and row, and the series value as typed text (`None`: copy
/// the source cell).
type Write = (u32, u32, u32, u32, Option<Vec<u16>>);

/// A run of source cells that continues as one series: `first` (position in the line) and its values.
#[derive(Clone, Debug)]
enum Series {
    /// Copy each cell.
    Copy,
    /// `a + b·k`.
    Linear { a: f64, b: f64 },
    /// Months from (`y`, `m`, `d`) by `step`, plus the time of day `frac`.
    Months { y: f64, m: f64, d: f64, step: f64, frac: f64 },
    /// Names of `list` from `start` by `step`, in the case of each cell.
    Names { list: usize, start: i64, step: i64 },
    /// `prefix` and `a + b·k` (absolute value) padded to `width`.
    Counted { prefix: Vec<u16>, a: f64, b: f64, width: usize },
}

impl Session {
    /// The source cell at (`col`, `row`) of view `vi` as AutoFill reads it.
    fn fill_kind(&mut self, vi: usize, col: u32, row: u32, order: &[usize]) -> Kind {
        if !self.cell_exists(vi, col, row) || self.has_formula_cell(vi, col, row) {
            return Kind::Copy;
        }
        let ix = self.ix(vi);
        let value = self.cell_value(ix, row - 1, col - 1);
        match value {
            Scalar::Num(v) => {
                let (_, code) = format_of(&self.book.styles, self.xf_at(vi, col, row), self.format.as_ref());
                let cat = format_category(Some(&code));
                Kind::Num { v, date: cat == FmtCategory::Date, time: cat == FmtCategory::Time }
            }
            Scalar::Str(_) => {
                let units = self.scalar_units(&value);
                text_kind(&units, order)
            }
            _ => Kind::Copy,
        }
    }

    /// The list order for this workbook's language: its own lists first.
    fn list_order(&self) -> Vec<usize> {
        let region = self.locale.region.to_ascii_lowercase();
        let first = if region.starts_with("pt") {
            "pt"
        } else if region.starts_with("es") {
            "es"
        } else {
            "en"
        };
        let mut v: Vec<usize> = (0..LISTS.len()).filter(|&i| LISTS[i].0 == first).collect();
        v.extend((0..LISTS.len()).filter(|&i| LISTS[i].0 != first));
        v
    }

    /// AutoFill (the fill handle): fills `target`, which extends the selection down, up, right or left, from the
    /// selection; `ctrl` swaps a series and a copy. The selection becomes `target`. One undo entry.
    pub fn auto_fill(&mut self, target: Rect, ctrl: bool) -> Result<(), FillRefusal> {
        let vi = self.sel.sheet;
        if vi >= self.views.len() {
            return Err(FillRefusal::NoSheet);
        }
        let si = self.views[vi].sheet;
        if self.book.sheets.get(si).and_then(Option::as_ref).is_none_or(|w| w.chartsheet.is_some()) {
            return Err(FillRefusal::NoSheet);
        }
        let src = self.sel.range;
        if src.c2 >= MAX_COLS || src.r2 >= MAX_ROWS || target.c2 > MAX_COLS || target.r2 > MAX_ROWS || target.c1 == 0 || target.r1 == 0 {
            return Err(FillRefusal::Shape);
        }
        let same_cols = target.c1 == src.c1 && target.c2 == src.c2;
        let same_rows = target.r1 == src.r1 && target.r2 == src.r2;
        if same_cols && same_rows {
            return Ok(());
        }
        // exactly one side moves out, the other three stay
        let vertical = same_cols && ((target.r1 == src.r1 && target.r2 > src.r2) || (target.r2 == src.r2 && target.r1 < src.r1));
        let horizontal = same_rows && ((target.c1 == src.c1 && target.c2 > src.c2) || (target.c2 == src.c2 && target.c1 < src.c1));
        if !vertical && !horizontal {
            return Err(FillRefusal::Shape);
        }
        self.check_fill(vi, src, target)?;
        if self.editing.is_some() {
            self.commit_edit();
        }
        let order = self.list_order();
        // the lines along the drag: (fixed coordinate, source positions)
        let (lines, start, n) =
            if vertical { ((src.c1..=src.c2), src.r1, src.r2 - src.r1 + 1) } else { ((src.r1..=src.r2), src.c1, src.c2 - src.c1 + 1) };
        let new_cells: Vec<u32> = if vertical {
            (target.r1..=target.r2).filter(|r| *r < src.r1 || *r > src.r2).collect()
        } else {
            (target.c1..=target.c2).filter(|c| *c < src.c1 || *c > src.c2).collect()
        };
        let at_of = |line: u32, pos: u32| if vertical { (line, pos) } else { (pos, line) };
        let mut writes: Vec<Write> = Vec::new();
        for line in lines {
            let kinds: Vec<Kind> = (0..n)
                .map(|k| {
                    let (c, r) = at_of(line, start + k);
                    self.fill_kind(vi, c, r, &order)
                })
                .collect();
            let runs = runs_of(&kinds, ctrl, self.book.workbook.date1904);
            for &pos in &new_cells {
                let i = i64::from(pos) - i64::from(start);
                let n64 = i64::from(n);
                let j = i.rem_euclid(n64) as usize;
                let cycle = i.div_euclid(n64);
                let (sc, sr) = at_of(line, start + j as u32);
                let (dc, dr) = at_of(line, pos);
                let (first, len, series) = &runs[j];
                let k = cycle * (*len as i64) + (j - first) as i64;
                let text = self.series_code(series, k, &kinds[j]);
                writes.push((sc, sr, dc, dr, text));
            }
        }
        let at: Vec<(u32, u32)> = writes.iter().map(|w| (w.2, w.3)).collect();
        let ix = self.ix(vi);
        self.record("autoFill", &at, false, |s| {
            for (sc, sr, dc, dr, code) in writes {
                match code {
                    None => s.write_copy(sc, sr, dc, dr, true, false, None),
                    Some(code) => {
                        // the value as stored content (no entry parse: a Text-formatted target keeps a number, a
                        // trend keeps every digit), then the source's style
                        s.restore_stored(vi, dc, dr, &code);
                        let style = s.cell_style(vi, sc, sr);
                        let exists = s.cell_exists(vi, dc, dr);
                        match style {
                            None if exists => {
                                s.put_style(vi, dc, dr, None);
                                s.drop_if_empty(vi, dc, dr);
                            }
                            None => {}
                            Some(st) => {
                                if !exists {
                                    s.ensure_cell(vi, dc, dr);
                                }
                                s.put_style(vi, dc, dr, Some(st));
                            }
                        }
                    }
                }
            }
            s.prune_file_order(ix.0 as usize);
            s.dirty_sheets.insert(vi);
        });
        self.sel.range = target;
        self.sel.corner = if vertical {
            (if self.sel.col == src.c1 { src.c2 } else { src.c1 }, if target.r1 < src.r1 { target.r1 } else { target.r2 })
        } else {
            (if target.c1 < src.c1 { target.c1 } else { target.c2 }, if self.sel.row == src.r1 { src.r2 } else { src.r1 })
        };
        self.after_cells();
        Ok(())
    }

    /// The double click on the fill handle: the selection filled down as far as the column beside it holds data (the
    /// left one, else the right one), stopping before a row where a selected column already holds something. `None`: nothing to fill.
    #[must_use]
    pub fn auto_fill_down_target(&self) -> Option<Rect> {
        let vi = self.sel.sheet;
        if vi >= self.views.len() {
            return None;
        }
        let src = self.sel.range;
        if src.c2 >= MAX_COLS || src.r2 >= MAX_ROWS {
            return None;
        }
        let filled = |c: u32, r: u32| self.cell_exists(vi, c, r) && self.cell_filled(vi, c, r);
        let reach = |c: u32| {
            let mut r = src.r2;
            while r < MAX_ROWS && filled(c, r + 1) && !(src.c1..=src.c2).any(|k| filled(k, r + 1)) {
                r += 1;
            }
            r
        };
        let mut end = if src.c1 > 1 { reach(src.c1 - 1) } else { src.r2 };
        if end == src.r2 && src.c2 < MAX_COLS {
            end = reach(src.c2 + 1);
        }
        (end > src.r2).then_some(Rect { r2: end, ..src })
    }

    /// The refusals of [`FillRefusal`] for filling `target` from `src`.
    fn check_fill(&mut self, vi: usize, src: Rect, target: Rect) -> Result<(), FillRefusal> {
        let si = self.views[vi].sheet;
        let ix = self.ix(vi);
        let merges: Vec<Rect> = self
            .book
            .sheets
            .get(si)
            .and_then(Option::as_ref)
            .map(|w| w.merged_areas.iter().filter_map(|(_, m)| super::ops::parse_range(m)).collect())
            .unwrap_or_default();
        let meets = |a: &Rect, b: &Rect| !(a.c2 < b.c1 || a.c1 > b.c2 || a.r2 < b.r1 || a.r1 > b.r2);
        if merges.iter().any(|m| m.c1 > 0 && meets(m, &target)) {
            return Err(FillRefusal::Merge);
        }
        if self.ensure_engine().is_err() {
            return Err(FillRefusal::NoSheet);
        }
        let mut cells = Vec::new();
        self.book.store.each(
            Area { sheet: ix, r1: target.r1 - 1, c1: target.c1 - 1, r2: target.r2 - 1, c2: target.c2 - 1 },
            |r, c, raw| {
                cells.push((r, c, raw.kind.has(uo_calc::store::CellKind::HAS_FORMULA)));
            },
        );
        let Some(e) = self.book.engine.as_ref() else { return Ok(()) };
        for (r, c, formula) in cells {
            let in_src = c + 1 >= src.c1 && c < src.c2 && r + 1 >= src.r1 && r < src.r2;
            if !formula {
                // a cell an array or a spill fills: it cannot be written alone
                if !in_src && e.owner_info(ix, r, c).is_some() {
                    return Err(FillRefusal::Array);
                }
                continue;
            }
            let Some(i) = e.formula_info(ix, r, c) else { continue };
            let spills = i.dynamic && e.spill_of(ix, r, c).is_some_and(|a| a.r1 != a.r2 || a.c1 != a.c2);
            // a one-cell legacy array is written over like any formula (as an entry may); a larger one refuses
            let cse = i.array && !i.dynamic && i.area.is_some_and(|a| a.r1 != a.r2 || a.c1 != a.c2);
            if i.data_table || cse || (!in_src && spills) {
                return Err(FillRefusal::Array);
            }
        }
        Ok(())
    }

    /// The stored-content code (`super::stored`) of the `k`-th value of `series`; `None` = copy the cell.
    fn series_code(&self, series: &Series, k: i64, kind: &Kind) -> Option<Vec<u16>> {
        let kf = k as f64;
        match series {
            Series::Copy => None,
            Series::Linear { a, b } => Some(number_code(a + b * kf)),
            Series::Months { y, m, d, step, frac } => {
                let d1904 = self.book.workbook.date1904;
                let mm = m + step * kf;
                let first = uo_calc::dates::ymd_to_serial(*y, mm, 1.0, d1904);
                let next = uo_calc::dates::ymd_to_serial(*y, mm + 1.0, 1.0, d1904);
                let dim = next - first;
                let day = if *d < dim { *d } else { dim };
                Some(number_code(first + day - 1.0 + frac))
            }
            Series::Names { list, start, step } => {
                let names = LISTS[*list].1;
                let len = names.len() as i64;
                let at = (start + step * k).rem_euclid(len) as usize;
                let case = match kind {
                    Kind::Name { case, .. } => *case,
                    _ => Case::Lower,
                };
                let name = apply_case(names[at], case);
                let mut out = vec![39];
                out.extend(name.encode_utf16());
                Some(out)
            }
            Series::Counted { prefix, a, b, width } => {
                let v = uo_jsnum::math::abs(uo_jsnum::math::round(a + b * kf));
                let digits = format!("{v:.0}");
                let mut out = vec![39];
                out.extend_from_slice(prefix);
                for _ in digits.len()..*width {
                    out.push(u16::from(b'0'));
                }
                out.extend(digits.encode_utf16());
                Some(out)
            }
        }
    }
}

/// A text cell's kind: a list name, text ending in digits, or plain text (copied).
fn text_kind(units: &[u16], order: &[usize]) -> Kind {
    let s = String::from_utf16_lossy(units);
    let lower = s.to_lowercase();
    let mut lists = Vec::new();
    for &li in order {
        if let Some(idx) = LISTS[li].1.iter().position(|n| *n == lower) {
            lists.push((li, idx));
        }
    }
    if !lists.is_empty() {
        let letters: Vec<char> = s.chars().filter(|c| c.is_alphabetic()).collect();
        let case = if letters.len() > 1 && letters.iter().all(|c| c.is_uppercase()) {
            Case::Upper
        } else if letters.first().is_some_and(|c| c.is_uppercase()) {
            Case::Title
        } else {
            Case::Lower
        };
        return Kind::Name { lists, case };
    }
    let digits = units.iter().rev().take_while(|&&u| (48..=57).contains(&u)).count();
    if digits == 0 || digits > 15 {
        return Kind::Copy;
    }
    let cut = units.len() - digits;
    let mut n = 0.0;
    for &u in &units[cut..] {
        n = n * 10.0 + f64::from(u - 48);
    }
    Kind::Counted { prefix: units[..cut].to_vec(), n, width: digits }
}

/// `name` in `case`.
fn apply_case(name: &str, case: Case) -> String {
    match case {
        Case::Upper => name.to_uppercase(),
        Case::Lower => name.to_owned(),
        Case::Title => {
            let mut c = name.chars();
            c.next().map(|f| f.to_uppercase().chain(c).collect()).unwrap_or_default()
        }
    }
}

/// The runs of a line's source cells: for each position, the run's first position, its length and its series.
fn runs_of(kinds: &[Kind], ctrl: bool, d1904: bool) -> Vec<(usize, usize, Series)> {
    let mut out: Vec<(usize, usize, Series)> = Vec::with_capacity(kinds.len());
    let mut i = 0;
    while i < kinds.len() {
        let mut j = i + 1;
        while j < kinds.len() && same_run(&kinds[i..j], &kinds[j]) {
            j += 1;
        }
        let series = if ctrl { ctrl_series(&kinds[i..j]) } else { series_of(&kinds[i..j], d1904) };
        for _ in i..j {
            out.push((i, j - i, series.clone()));
        }
        i = j;
    }
    out
}

/// Does `next` continue the run `run` (one kind, and for names a list they all share, for counts the same prefix)?
fn same_run(run: &[Kind], next: &Kind) -> bool {
    match (&run[0], next) {
        (Kind::Num { .. }, Kind::Num { .. }) => true,
        (Kind::Name { .. }, Kind::Name { lists, .. }) => {
            lists.iter().any(|(l, _)| run.iter().all(|k| matches!(k, Kind::Name { lists: ls, .. } if ls.iter().any(|(m, _)| m == l))))
        }
        (Kind::Counted { prefix: p, .. }, Kind::Counted { prefix: q, .. }) => p == q,
        _ => false,
    }
}

/// The series a run continues by default.
fn series_of(run: &[Kind], d1904: bool) -> Series {
    match &run[0] {
        Kind::Copy => Series::Copy,
        Kind::Num { .. } => {
            let vals: Vec<(f64, bool, bool)> = run
                .iter()
                .filter_map(|k| match k {
                    Kind::Num { v, date, time } => Some((*v, *date, *time)),
                    _ => None,
                })
                .collect();
            if vals.len() == 1 {
                let (v, date, time) = vals[0];
                return if date {
                    Series::Linear { a: v, b: 1.0 }
                } else if time {
                    Series::Linear { a: v, b: 1.0 / 24.0 }
                } else {
                    Series::Copy
                };
            }
            if vals.iter().all(|x| x.1)
                && let Some(s) = month_series(&vals.iter().map(|x| x.0).collect::<Vec<_>>(), d1904)
            {
                return s;
            }
            linear(&vals.iter().map(|x| x.0).collect::<Vec<_>>())
        }
        Kind::Name { .. } => {
            let Some((list, idxs)) = shared_list(run) else { return Series::Copy };
            let len = LISTS[list].1.len() as i64;
            if idxs.len() == 1 {
                return Series::Names { list, start: idxs[0], step: 1 };
            }
            let step = (idxs[1] - idxs[0]).rem_euclid(len);
            if idxs.windows(2).all(|w| (w[1] - w[0]).rem_euclid(len) == step) && step != 0 {
                Series::Names { list, start: idxs[0], step }
            } else {
                Series::Copy
            }
        }
        Kind::Counted { prefix, width, n } => {
            let ns: Vec<f64> = run
                .iter()
                .filter_map(|k| match k {
                    Kind::Counted { n, .. } => Some(*n),
                    _ => None,
                })
                .collect();
            // zero padding (`007`) is kept; a plain number grows freely
            let width = if digits_of(*n) < *width { *width } else { 0 };
            if ns.len() == 1 {
                return Series::Counted { prefix: prefix.clone(), a: ns[0], b: 1.0, width };
            }
            let step = ns[1] - ns[0];
            if ns.windows(2).all(|w| w[1] - w[0] == step) {
                Series::Counted { prefix: prefix.clone(), a: ns[0], b: step, width }
            } else {
                Series::Copy
            }
        }
    }
}

/// The series a run continues with Ctrl held: a lone plain number counts up by 1; everything else is copied.
fn ctrl_series(run: &[Kind]) -> Series {
    match run {
        [Kind::Num { v, date: false, time: false }] => Series::Linear { a: *v, b: 1.0 },
        _ => Series::Copy,
    }
}

/// The number of digits of a whole number `n` ≥ 0.
fn digits_of(n: f64) -> usize {
    format!("{n:.0}").len()
}

/// The list every name of `run` is in (the first in the order of their lists) and their positions in it.
fn shared_list(run: &[Kind]) -> Option<(usize, Vec<i64>)> {
    let Kind::Name { lists, .. } = &run[0] else { return None };
    for (l, _) in lists {
        let idxs: Option<Vec<i64>> = run
            .iter()
            .map(|k| match k {
                Kind::Name { lists: ls, .. } => ls.iter().find(|(m, _)| m == l).map(|(_, i)| *i as i64),
                _ => None,
            })
            .collect();
        if let Some(idxs) = idxs {
            return Some((*l, idxs));
        }
    }
    None
}

/// Dates on one day of the month (and one time of day) whose months step evenly: that step in months.
fn month_series(vals: &[f64], d1904: bool) -> Option<Series> {
    let frac = vals[0] - uo_jsnum::math::floor(vals[0]);
    let ymd: Vec<uo_calc::dates::Ymd> = vals.iter().map(|&v| uo_calc::dates::serial_to_ymd(v, d1904)).collect();
    let d = ymd[0].d;
    if ymd.iter().zip(vals).any(|(p, &v)| p.d != d || v - uo_jsnum::math::floor(v) != frac) {
        return None;
    }
    let months: Vec<f64> = ymd.iter().map(|p| p.y * 12.0 + p.m).collect();
    let step = months[1] - months[0];
    if step == 0.0 || !months.windows(2).all(|w| w[1] - w[0] == step) {
        return None;
    }
    Some(Series::Months { y: ymd[0].y, m: ymd[0].m, d, step, frac })
}

/// The linear best fit of `ys` over 0, 1, 2…: `a + b·k`.
fn linear(ys: &[f64]) -> Series {
    let n = ys.len() as f64;
    if ys.len() == 2 {
        return Series::Linear { a: ys[0], b: ys[1] - ys[0] };
    }
    let mx = (n - 1.0) / 2.0;
    let my = ys.iter().sum::<f64>() / n;
    let (mut sxy, mut sxx) = (0.0, 0.0);
    for (k, y) in ys.iter().enumerate() {
        let dx = k as f64 - mx;
        sxy += dx * (y - my);
        sxx += dx * dx;
    }
    let b = if sxx == 0.0 { 0.0 } else { sxy / sxx };
    Series::Linear { a: my - b * mx, b }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_keep_their_case_and_language() {
        let order: Vec<usize> = (0..LISTS.len()).collect();
        let Kind::Name { lists, case } = text_kind(&"MARÇO".encode_utf16().collect::<Vec<_>>(), &order) else { panic!() };
        assert_eq!(case, Case::Upper);
        assert_eq!(lists, vec![(5, 2)]);
        assert_eq!(apply_case("abril", Case::Upper), "ABRIL");
        assert_eq!(apply_case("abril", Case::Title), "Abril");
    }

    #[test]
    fn counted_text_and_fit() {
        let Kind::Counted { prefix, n, width } = text_kind(&"Lote 007".encode_utf16().collect::<Vec<_>>(), &[]) else { panic!() };
        assert_eq!(String::from_utf16_lossy(&prefix), "Lote ");
        assert_eq!((n, width), (7.0, 3));
        let Series::Linear { a, b } = linear(&[1.0, 2.0, 4.0]) else { panic!() };
        assert!((b - 1.5).abs() < 1e-12 && (a - 5.0 / 6.0).abs() < 1e-12);
    }
}
