//! Review › Protect Sheet / Unprotect Sheet, the Locked and Hidden boxes of Format Cells › Protection, and the check
//! the shells run before an edit of a protected sheet.
//!
//! Not a port. The protection is the `<sheetProtection>` element of the frame suffix (`save/protection.rs`), so the
//! file keeps it as Excel wrote it and a new one is written in Excel's form (SHA-512, a random 16-byte salt, 100 000
//! spins). Protecting and unprotecting are not undoable: they clear the undo history (an undo would take a
//! protection off without its password). Locked and Hidden are the `<protection>` of the cell's xf. While the sheet is
//! protected, [`Session::protection_refusal`] tells the shell whether an edit may run: a change of content needs
//! every cell it writes to be unlocked, a format, a column or row change, an insert, a delete, a sort or a filter
//! needs the box of Protect Sheet that allows it. Which cells may be selected is not enforced. Nothing here is
//! measured in Excel: see the module record.

use super::lines::BookStep;
use super::{Rect, Session};
use crate::save::protection as xl;
use crate::save::{ProtectionChange, StyleChange};
use uo_calc::Area;
use uo_calc::store::RowMeta;

/// The boxes of Protect Sheet (`allow[i]` of [`SheetProtection`]), in this order.
pub const PROTECT_BOXES: [&str; 15] = [
    "selectLockedCells",
    "selectUnlockedCells",
    "formatCells",
    "formatColumns",
    "formatRows",
    "insertColumns",
    "insertRows",
    "insertHyperlinks",
    "deleteColumns",
    "deleteRows",
    "sort",
    "autoFilter",
    "pivotTables",
    "objects",
    "scenarios",
];

/// What Excel's Protect Sheet allows when nothing is changed: select locked and unlocked cells.
pub const DEFAULT_ALLOW: [bool; 15] =
    [true, true, false, false, false, false, false, false, false, false, false, false, false, false, false];

/// The protection of the active sheet.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct SheetProtection {
    /// The sheet is protected.
    pub on: bool,
    /// Unprotecting asks for a password.
    pub has_password: bool,
    /// What users may still do, one per [`PROTECT_BOXES`].
    pub allow: [bool; 15],
}

/// Why protecting, unprotecting or an edit was refused.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ProtectRefusal {
    /// No worksheet is active (a chart sheet).
    NoSheet,
    /// The password does not open the protection.
    WrongPassword,
    /// The file's password uses a hash this editor does not compute.
    Unsupported,
    /// The sheet is protected: the edit touches a locked cell, or Protect Sheet does not allow it.
    Protected,
    /// The XML could not be changed.
    Failed,
}

impl ProtectRefusal {
    /// The code the shells map to a message.
    pub fn code(self) -> &'static str {
        match self {
            Self::NoSheet => "nosheet",
            Self::WrongPassword => "password",
            Self::Unsupported => "unsupported",
            Self::Protected => "protected",
            Self::Failed => "failed",
        }
    }
}

/// An edit the shell is about to run on the active sheet.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Act {
    /// Writes the content of `Rect` (typing, Delete, paste, fill, replace, AutoSum): every cell must be unlocked.
    Content(Rect),
    /// Format Cells and the format buttons.
    FormatCells,
    /// Column widths, hiding columns.
    FormatColumns,
    /// Row heights, hiding rows.
    FormatRows,
    /// Insert whole columns.
    InsertColumns,
    /// Insert whole rows.
    InsertRows,
    /// Delete the columns of `Rect`: allowed by the box, and only when none of their cells is locked.
    DeleteColumns(Rect),
    /// Delete the rows of `Rect`, likewise.
    DeleteRows(Rect),
    /// Insert or edit a hyperlink on `Rect` (its cells unlocked).
    Hyperlinks(Rect),
    /// Sort `Rect` (its cells unlocked).
    Sort(Rect),
    /// Format Painter's apply: Format Cells allowed, and no painted cell's Locked or Hidden changes.
    Paint,
    /// Filter with an existing AutoFilter.
    AutoFilter,
    /// What a protected sheet never allows (merge, data validation, Remove Duplicates, insert or delete cells,
    /// turning the filter on, the cells' Locked and Hidden).
    Never,
}

impl Session {
    /// The `<sheetProtection>` of the sheet of view `vi` and its sheet index (`None`: a chart sheet or no frame).
    fn protection_el(&self, vi: usize) -> Option<(usize, Option<String>)> {
        let si = self.views.get(vi)?.sheet;
        if self.book.sheets.get(si).and_then(Option::as_ref).is_some_and(|w| w.chartsheet.is_some()) {
            return None;
        }
        let f = self.book.frames.get(si)?.as_ref()?;
        Some((si, xl::element(&f.suffix).ok()?))
    }

    /// The protected `<sheetProtection>` of view `vi`, if the sheet is protected.
    pub(crate) fn protected_el(&self, vi: usize) -> Option<String> {
        self.protection_el(vi)?.1.filter(|el| xl::is_on(el).unwrap_or(false))
    }

    /// `getSheetProtection()` of the active sheet.
    pub fn sheet_protection(&self) -> SheetProtection {
        let Some(el) = self.protected_el(self.sel.sheet) else {
            return SheetProtection { allow: DEFAULT_ALLOW, ..SheetProtection::default() };
        };
        let mut allow = [false; 15];
        for (a, (name, default)) in allow.iter_mut().zip(xl::FLAGS) {
            *a = !xl::flag(&el, name, default).unwrap_or(default);
        }
        SheetProtection { on: true, has_password: xl::has_password(&el).unwrap_or(false), allow }
    }

    /// The frame of sheet `si` with `el` as its protection, applied and the undo history cleared.
    fn put_protection(&mut self, si: usize, el: Option<&str>) -> Result<bool, ProtectRefusal> {
        let Some(f) = self.book.frames.get(si).and_then(Option::as_ref) else { return Err(ProtectRefusal::NoSheet) };
        let after = xl::put(&f.suffix, el).map_err(|_| ProtectRefusal::Failed)?;
        if *after == *f.suffix {
            return Ok(false);
        }
        let mut book = BookStep::default();
        book.frames.push((si, [f.prefix.clone(), f.suffix.clone()], [f.prefix.clone(), after.into_boxed_str()]));
        self.apply_book_step(&book, true);
        self.undo.clear();
        self.redo.clear();
        self.history_bytes = 0;
        self.dirty = true;
        Ok(true)
    }

    /// `protectSheet(password, allow)`: the active sheet protected (an empty password sets none), `allow` the boxes of
    /// [`PROTECT_BOXES`]. `salt` is the hash's random salt, from the host's entropy (`None`: one derived from the
    /// password and the sheet, for hosts that have none). A sheet already protected keeps its protection (`Ok(false)`).
    pub fn protect_sheet(&mut self, password: &str, allow: &[bool; 15], salt: Option<[u8; 16]>) -> Result<bool, ProtectRefusal> {
        if self.editing.is_some() {
            self.commit_edit();
        }
        let vi = self.sel.sheet;
        let Some((si, old)) = self.protection_el(vi) else { return Err(ProtectRefusal::NoSheet) };
        if old.as_deref().is_some_and(|el| xl::is_on(el).unwrap_or(false)) {
            return Ok(false);
        }
        let f = self.book.frames.get(si).and_then(Option::as_ref).ok_or(ProtectRefusal::NoSheet)?;
        let p = xl::prefix(&f.suffix).map_err(|_| ProtectRefusal::Failed)?;
        let mut protected = [false; 15];
        for (x, a) in protected.iter_mut().zip(allow) {
            *x = !a;
        }
        let salt = salt.unwrap_or_else(|| {
            let mut seed: Vec<u8> = password.encode_utf16().flat_map(u16::to_le_bytes).collect();
            seed.extend_from_slice(&(si as u64).to_le_bytes());
            seed.extend_from_slice(&(f.suffix.len() as u64).to_le_bytes());
            let h = xl::sha512(&seed);
            let mut s = [0u8; 16];
            s.copy_from_slice(&h[..16]);
            s
        });
        let el = xl::build(&p, &protected, (!password.is_empty()).then_some((password, &salt))).map_err(|_| ProtectRefusal::Failed)?;
        self.put_protection(si, Some(&el))
    }

    /// `unprotectSheet(password)`: the protection of the active sheet taken off when `password` opens it.
    pub fn unprotect_sheet(&mut self, password: &str) -> Result<bool, ProtectRefusal> {
        let vi = self.sel.sheet;
        let Some((si, el)) = self.protection_el(vi) else { return Err(ProtectRefusal::NoSheet) };
        let Some(el) = el.filter(|el| xl::is_on(el).unwrap_or(false)) else { return Ok(false) };
        match xl::opens(&el, password).map_err(|_| ProtectRefusal::Failed)? {
            Ok(true) => self.put_protection(si, None),
            Ok(false) => Err(ProtectRefusal::WrongPassword),
            Err(()) => Err(ProtectRefusal::Unsupported),
        }
    }

    /// Whether xf `xf` is locked (an unknown xf is).
    fn xf_locked(&self, xf: f64) -> bool {
        super::cell::xf_index(xf).and_then(|i| self.book.styles.cell_xfs.get(i)).is_none_or(|x| !x.unlocked)
    }

    /// Some cell of `r` (view `vi`) is locked: the cells present, and the row and column styles of the absent ones.
    pub(crate) fn any_locked(&self, vi: usize, r: Rect) -> bool {
        let ix = self.ix(vi);
        let (c1, c2) = (r.c1.max(1), r.c2.min(super::MAX_COLS));
        let (r1, r2) = (r.r1.max(1), r.r2.min(super::MAX_ROWS));
        if c1 > c2 || r1 > r2 {
            return false;
        }
        let store = &self.book.store;
        let Some(sh) = store.sheet(ix) else { return self.xf_locked(0.0) };
        let width = c2 - c1 + 1;
        let mut locked = false;
        let mut per_row: Vec<(u32, u32)> = Vec::new();
        let mut per_col = vec![0u32; width as usize];
        store.each(Area { sheet: ix, r1: r1 - 1, c1: c1 - 1, r2: r2 - 1, c2: c2 - 1 }, |row, col, _| {
            if locked {
                return;
            }
            if self.xf_locked(store.style_at(ix, row, col)) {
                locked = true;
                return;
            }
            match per_row.last_mut() {
                Some((rr, n)) if *rr == row => *n += 1,
                _ => per_row.push((row, 1)),
            }
            let custom = sh.row_meta(row).is_some_and(|m| m.flags & RowMeta::CUSTOM_FORMAT != 0);
            if !custom {
                per_col[(col + 1 - c1) as usize] += 1;
            }
        });
        if locked {
            return true;
        }
        // the absent cells of rows with a style take the row's
        let mut custom_rows: u32 = 0;
        for (row, m) in &sh.rows {
            if *row + 1 < r1 || *row + 1 > r2 || m.flags & RowMeta::CUSTOM_FORMAT == 0 {
                continue;
            }
            custom_rows += 1;
            let present = per_row.binary_search_by_key(row, |(rr, _)| *rr).map_or(0, |i| per_row[i].1);
            if present < width && self.xf_locked(f64::from(store.default_style(ix, *row, c1 - 1))) {
                return true;
            }
        }
        // the other absent cells take their column's style
        let plain_rows = (r2 - r1 + 1) - custom_rows;
        if plain_rows == 0 {
            return false;
        }
        let mut row0 = None;
        for k in 0..(r2 - r1 + 1) {
            let row = r1 - 1 + k;
            if sh.row_meta(row).is_none_or(|m| m.flags & RowMeta::CUSTOM_FORMAT == 0) {
                row0 = Some(row);
                break;
            }
        }
        let Some(row0) = row0 else { return false };
        (0..width).any(|i| per_col[i as usize] < plain_rows && self.xf_locked(f64::from(store.default_style(ix, row0, c1 - 1 + i))))
    }

    /// `protectionRefusal(act)`: `Some` when the active sheet is protected and the edit may not run.
    pub fn protection_refusal(&self, act: Act) -> Option<ProtectRefusal> {
        let vi = self.sel.sheet;
        let el = self.protected_el(vi)?;
        let allowed = |name: &str| {
            let default = xl::FLAGS.iter().find(|(n, _)| *n == name).is_none_or(|(_, d)| *d);
            !xl::flag(&el, name, default).unwrap_or(default)
        };
        let whole_cols = |r: Rect| Rect { r1: 1, r2: super::MAX_ROWS, ..r };
        let whole_rows = |r: Rect| Rect { c1: 1, c2: super::MAX_COLS, ..r };
        let ok = match act {
            Act::Content(r) => !self.any_locked(vi, r),
            Act::FormatCells => allowed("formatCells"),
            Act::FormatColumns => allowed("formatColumns"),
            Act::FormatRows => allowed("formatRows"),
            Act::InsertColumns => allowed("insertColumns"),
            Act::InsertRows => allowed("insertRows"),
            Act::DeleteColumns(r) => allowed("deleteColumns") && !self.any_locked(vi, whole_cols(r)),
            Act::DeleteRows(r) => allowed("deleteRows") && !self.any_locked(vi, whole_rows(r)),
            Act::Hyperlinks(r) => allowed("insertHyperlinks") && !self.any_locked(vi, r),
            Act::Sort(r) => allowed("sort") && !self.any_locked(vi, r),
            Act::AutoFilter => allowed("autoFilter"),
            Act::Paint => allowed("formatCells") && !self.painter_changes_protection(),
            Act::Never => false,
        };
        (!ok).then_some(ProtectRefusal::Protected)
    }

    /// Whether the Format Painter's apply would change a painted cell's Locked or Hidden (a cell without a style
    /// reads as xf 0).
    fn painter_changes_protection(&self) -> bool {
        let vi = self.sel.sheet;
        let bits = |xf: Option<f64>| {
            let x = super::cell::xf_index(xf.unwrap_or(0.0)).and_then(|i| self.book.styles.cell_xfs.get(i));
            x.map_or((false, false), |x| (x.unlocked, x.hidden))
        };
        self.painter_puts().is_some_and(|puts| puts.iter().any(|&((c, r), s)| bits(s) != bits(Some(self.xf_at(vi, c, r)))))
    }

    /// The cells a paste writes: the clip's size from the active cell (an outside text counted by its lines and
    /// tabs; `transpose` swaps the clip's), and at least the selection.
    pub fn paste_rect(&self, text: Option<&[u16]>, transpose: bool) -> Rect {
        let (c0, r0) = (self.sel.col, self.sel.row);
        let (cols, rows) = match (&self.clip, text) {
            (Some(c), None) if transpose => (c.rect.r2 - c.rect.r1 + 1, c.rect.c2 - c.rect.c1 + 1),
            (Some(c), None) => (c.rect.c2 - c.rect.c1 + 1, c.rect.r2 - c.rect.r1 + 1),
            (_, Some(t)) => {
                let t: &[u16] = t.strip_suffix(&[u16::from(b'\n')]).unwrap_or(t);
                let lines: Vec<&[u16]> = t.split(|&u| u == u16::from(b'\n')).collect();
                let cols = lines.iter().map(|l| l.iter().filter(|&&u| u == u16::from(b'\t')).count() + 1).max().unwrap_or(1);
                (u32::try_from(cols).unwrap_or(super::MAX_COLS), u32::try_from(lines.len()).unwrap_or(super::MAX_ROWS))
            }
            (None, None) => (1, 1),
        };
        let r = self.sel.range;
        Rect {
            c1: r.c1.min(c0),
            r1: r.r1.min(r0),
            c2: r.c2.max(c0.saturating_add(cols - 1)).min(super::MAX_COLS),
            r2: r.r2.max(r0.saturating_add(rows - 1)).min(super::MAX_ROWS),
        }
    }

    /// The formula of the cell is hidden: Hidden is on and its sheet is protected.
    pub(crate) fn formula_hidden(&self, vi: usize, col: u32, row: u32) -> bool {
        super::cell::xf_index(self.xf_at(vi, col, row)).and_then(|i| self.book.styles.cell_xfs.get(i)).is_some_and(|x| x.hidden)
            && self.protected_el(vi).is_some()
    }

    /// Format Cells › Protection: Locked and/or Hidden on the selection (one undo step). Refused while the sheet is
    /// protected.
    pub fn set_cell_protection(&mut self, locked: Option<bool>, hidden: Option<bool>) -> Result<(), ProtectRefusal> {
        if self.protected_el(self.sel.sheet).is_some() {
            return Err(ProtectRefusal::Protected);
        }
        self.set_format(&StyleChange { protection: Some(ProtectionChange { locked, hidden }), ..StyleChange::default() });
        Ok(())
    }
}
