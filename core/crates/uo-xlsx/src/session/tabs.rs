//! The sheet tab commands: Rename, Delete, Move, Hide/Unhide and Tab Color.
//!
//! As in Excel, none of them can be undone: each saves the workbook, edits the package (`save/tabs.rs`) and opens it
//! again, as Insert › Sheet does; the undo restarts and the unsaved changes travel with the package. Every argument
//! is a view index (the shell's tab), the order of the workbook's worksheets.

use uo_opc::package::SaveOptions;
use uo_opc::{Limits, Package};

use super::{Selection, Session, SessionError};
use crate::save::SaveError;
use crate::save::tabs as pkg_tabs;

/// Why a tab command changed nothing.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum TabRefusal {
    /// No such sheet.
    NoSheet,
    /// The name is empty, longer than 31 characters, has `: \ / ? * [ ]`, starts or ends with `'`, or is `History`.
    BadName,
    /// Another sheet has the name (case ignored).
    Taken,
    /// The workbook must keep one visible sheet.
    LastVisible,
    /// A pivot table takes its data from the sheet (Delete).
    Pivot,
    /// The workbook structure is protected.
    Protected,
    /// The package could not be saved or read again.
    Failed(String),
}

/// The visibility of a sheet (`<sheet state>`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SheetState {
    /// Shown as a tab.
    Visible,
    /// Hidden; Unhide lists it.
    Hidden,
    /// Hidden by code; Unhide does not list it.
    VeryHidden,
}

impl From<SessionError> for TabRefusal {
    fn from(e: SessionError) -> Self {
        TabRefusal::Failed(e.to_string())
    }
}

impl From<SaveError> for TabRefusal {
    fn from(e: SaveError) -> Self {
        TabRefusal::Failed(e.to_string())
    }
}

/// Excel's rule for a sheet name; the name as it will be written.
fn check_name(name: &str) -> Result<String, TabRefusal> {
    let units = name.encode_utf16().count();
    let blank = uo_jsnum::text::trim(name).is_empty();
    let bad = name.chars().any(|c| matches!(c, ':' | '\\' | '/' | '?' | '*' | '[' | ']')) || name.starts_with('\'') || name.ends_with('\'');
    if blank || units > 31 || bad || name.to_lowercase() == "history" {
        return Err(TabRefusal::BadName);
    }
    Ok(name.to_owned())
}

impl Session {
    /// `sheetStates()`: the visibility of every view.
    #[must_use]
    pub fn sheet_states(&self) -> Vec<SheetState> {
        self.views
            .iter()
            .map(|v| match self.book.workbook.sheets[v.sheet].state.as_deref() {
                Some("hidden") => SheetState::Hidden,
                Some("veryHidden") => SheetState::VeryHidden,
                _ => SheetState::Visible,
            })
            .collect()
    }

    /// `tabColors()`: the tab color of every view (`#RRGGBB`), or none.
    #[must_use]
    pub fn tab_colors(&self) -> Vec<Option<String>> {
        self.views
            .iter()
            .map(|v| {
                let frame = self.book.frames.get(v.sheet).and_then(Option::as_ref)?;
                let prefix: &str = &frame.prefix;
                let at = prefix.find("tabColor")?;
                let start = prefix[..at].rfind('<')?;
                let end = start + prefix[start..].find('>')?;
                let tag = &prefix[start..=end];
                let get = |k: &str| -> Option<String> {
                    let pat = format!(" {k}=\"");
                    let i = tag.find(&pat)? + pat.len();
                    Some(tag[i..i + tag[i..].find('"')?].to_owned())
                };
                crate::read::theme::resolve_color(&get, &self.book.cx)
            })
            .collect()
    }

    fn tab_view(&self, view: usize) -> Result<usize, TabRefusal> {
        self.views.get(view).map(|v| v.sheet).ok_or(TabRefusal::NoSheet)
    }

    fn check_structure(&self) -> Result<(), TabRefusal> {
        if pkg_tabs::structure_locked(&self.book.pkg)? { Err(TabRefusal::Protected) } else { Ok(()) }
    }

    /// The workbook position of the active sheet.
    fn active_sheet(&self) -> Option<usize> {
        self.views.get(self.sel.sheet).map(|v| v.sheet)
    }

    /// Saves, edits the package, opens it again and selects workbook sheet `select` (its `activeTab` and
    /// `tabSelected` in the file too). `same`: the active sheet stays, so its selection is kept. `recalc`: the
    /// formulas were rewritten (a deleted or moved sheet changes their values), so the book is recalculated.
    pub(super) fn rebuild(
        &mut self,
        select: usize,
        same: bool,
        recalc: bool,
        edit: impl FnOnce(&mut Package) -> Result<(), SaveError>,
    ) -> Result<(), TabRefusal> {
        let kept = self.sel;
        let bytes = self.save()?;
        let mut pkg = Package::open(&bytes, &Limits::DEFAULT, &super::pkg::opts()).map_err(SaveError::Opc)?;
        edit(&mut pkg)?;
        pkg_tabs::select(&mut pkg, select)?;
        let out = pkg.save(&SaveOptions::default()).map_err(SaveError::Opc)?;
        self.book = crate::book::Book::open_owned_with_rules(out, self.opts.limits, self.opts.rules).map_err(SessionError::from)?;
        self.load()?;
        self.dirty = true;
        if let Some(v) = self.view_of_sheet(select) {
            self.sel.sheet = usize::MAX;
            self.select_sheet(v);
            if same {
                self.sel = Selection { sheet: v, ..kept };
                self.after_selection();
            }
        }
        if recalc {
            self.recalculate();
        }
        Ok(())
    }

    /// `renameSheet(view, name)`: the formulas, names, charts and pivot sources that name the sheet follow.
    pub fn rename_sheet(&mut self, view: usize, name: &str) -> Result<(), TabRefusal> {
        let si = self.tab_view(view)?;
        let name = check_name(name)?;
        let old = self.book.workbook.sheets[si].name.clone();
        if name == old {
            return Ok(());
        }
        let low = name.to_lowercase();
        if self.book.workbook.sheets.iter().enumerate().any(|(i, s)| i != si && s.name.to_lowercase() == low) {
            return Err(TabRefusal::Taken);
        }
        self.check_structure()?;
        let active = self.active_sheet().unwrap_or(si);
        self.rebuild(active, true, true, |p| pkg_tabs::rename(p, si, &old, &name))
    }

    /// `deleteSheet(view)`: references to the sheet become `#REF!`; the parts only it used go.
    pub fn delete_sheet(&mut self, view: usize) -> Result<(), TabRefusal> {
        let si = self.tab_view(view)?;
        let states = self.sheet_states();
        if !states.iter().enumerate().any(|(i, s)| i != view && *s == SheetState::Visible) {
            return Err(TabRefusal::LastVisible);
        }
        self.check_structure()?;
        let order: Vec<String> = self.book.workbook.sheets.iter().map(|s| s.name.clone()).collect();
        let tables: Vec<String> = self
            .book
            .sheets
            .get(si)
            .and_then(Option::as_ref)
            .map(|w| w.tables.iter().filter_map(|t| t.display_name.clone().or_else(|| t.name.clone())).collect())
            .unwrap_or_default();
        if pkg_tabs::pivot_uses(&self.book.pkg, &order[si], &tables)? {
            return Err(TabRefusal::Pivot);
        }
        // deleting the active sheet shows the next visible one (else the one before), as in Excel; deleting another
        // keeps the active sheet
        let active = self.active_sheet().filter(|&a| a != si);
        let shown = active.unwrap_or_else(|| {
            let next = (view + 1..states.len()).chain((0..view).rev()).find(|&i| states[i] == SheetState::Visible).unwrap_or(0);
            self.views[next].sheet
        });
        let after = if shown > si { shown - 1 } else { shown };
        self.rebuild(after, active.is_some(), true, |p| pkg_tabs::delete(p, si, &order, &tables, after))
    }

    /// `moveSheet(view, to)`: the sheet goes to tab position `to` (a view index after the move).
    pub fn move_sheet(&mut self, view: usize, to: usize) -> Result<(), TabRefusal> {
        let si = self.tab_view(view)?;
        if to >= self.views.len() {
            return Err(TabRefusal::NoSheet);
        }
        if to == view {
            return Ok(());
        }
        self.check_structure()?;
        // the workbook position: before the sheet now at tab `to` (after it when moving right)
        let target = self.views[to].sheet;
        let dest = target.min(self.book.workbook.sheets.len() - 1);
        // the moved sheet is shown, as Excel does
        let same = self.active_sheet() == Some(si);
        self.rebuild(dest, same, true, |p| pkg_tabs::move_to(p, si, dest, dest))?;
        Ok(())
    }

    /// `setSheetHidden(view, hidden)`: Hide refuses the last visible sheet; the next visible one is shown.
    pub fn set_sheet_hidden(&mut self, view: usize, hidden: bool) -> Result<(), TabRefusal> {
        let si = self.tab_view(view)?;
        let states = self.sheet_states();
        // a very hidden sheet is left as it is (Unhide does not list it, as in Excel)
        if states[view] == SheetState::VeryHidden || hidden == (states[view] == SheetState::Hidden) {
            return Ok(());
        }
        if hidden && !states.iter().enumerate().any(|(i, s)| i != view && *s == SheetState::Visible) {
            return Err(TabRefusal::LastVisible);
        }
        self.check_structure()?;
        // hiding the active sheet shows the next visible one; hiding another keeps the active sheet; Unhide shows the sheet
        let active = self.active_sheet();
        let show = if !hidden {
            si
        } else if let Some(a) = active.filter(|&a| a != si) {
            a
        } else {
            let next = (view + 1..states.len()).chain((0..view).rev()).find(|&i| states[i] == SheetState::Visible).unwrap_or(0);
            self.views[next].sheet
        };
        let part = self.book.frames.get(si).and_then(Option::as_ref).map(|f| f.part.to_string());
        self.rebuild(show, active == Some(show), false, |p| pkg_tabs::set_hidden(p, si, hidden, part.as_deref(), show))
    }

    /// `setTabColor(view, color)`: `#RRGGBB` or `None` (No Color).
    pub fn set_tab_color(&mut self, view: usize, color: Option<&str>) -> Result<(), TabRefusal> {
        let si = self.tab_view(view)?;
        let rgb = match color {
            Some(c) => {
                let h = c.strip_prefix('#').unwrap_or(c);
                if h.len() != 6 || !h.bytes().all(|b| b.is_ascii_hexdigit()) {
                    return Err(TabRefusal::Failed(format!("bad color {c}")));
                }
                Some(h.to_owned())
            }
            None => None,
        };
        if self.tab_colors()[view].as_deref().map(|c| c.trim_start_matches('#').to_ascii_uppercase())
            == rgb.as_deref().map(str::to_ascii_uppercase)
        {
            return Ok(());
        }
        let Some(part) = self.book.frames.get(si).and_then(Option::as_ref).map(|f| f.part.to_string()) else {
            return Err(TabRefusal::NoSheet);
        };
        self.check_structure()?;
        let active = self.active_sheet().unwrap_or(si);
        self.rebuild(active, true, false, |p| {
            let Some(x) = p.find_text(&part).map_err(SaveError::Opc)?.map(std::borrow::Cow::into_owned) else { return Ok(()) };
            let out = pkg_tabs::set_tab_color(&x, rgb.as_deref())?;
            p.set_part_text(part.as_str(), out);
            Ok(())
        })
    }
}
