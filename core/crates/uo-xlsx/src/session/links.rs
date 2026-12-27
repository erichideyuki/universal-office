//! Insert › Link (Ctrl+K) and Clear Hyperlinks: a hyperlink put on the selection, read back for the dialog, and taken
//! off.
//!
//! Not a port. A hyperlink is one `<hyperlink>` of the frame suffix with the selection as its `ref`; an address goes
//! to a new external relationship of the worksheet (`r:id`), a place in the workbook to `location`. The frame and the
//! worksheet's relationships change in one `BookStep`, so undo takes both back. The cells of the selection get the
//! look of Excel's Hyperlink cell style (underlined, in the theme's hyperlink color) and, on one cell, the text to
//! display; both are part of the same undo step. Nothing here is measured in Excel: see the module record.

use uo_calc::JsString;
use uo_opc::rels::{self, Relationship};
use uo_opc::xml::raw::Insert;
use uo_opc::xml::read::ParseOptions;

use super::history::SheetStep;
use super::lines::BookStep;
use super::ops::a1;
use super::{MAX_FORMAT_CELLS, Rect, Session};
use crate::save::hyperlinks as xl;
use crate::save::{FontChange, StyleChange};

/// The hyperlink of the active cell and what the dialog may change.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct LinkState {
    /// The selection already has a hyperlink (the active cell's).
    pub has: bool,
    /// Its address (a web page, a file, `mailto:`).
    pub target: Option<String>,
    /// Its place in the workbook (`Plan1!A1`, a defined name).
    pub location: Option<String>,
    /// Its ScreenTip.
    pub tooltip: Option<String>,
    /// The text to display: the active cell's displayed text; `None` when it cannot be changed here (a formula, or
    /// more than one cell).
    pub text: Option<String>,
}

/// What Insert Link puts on the selection: an address or a place, a ScreenTip, the text to display.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct LinkSpec {
    /// An address (`https://…`, `mailto:…`, a file).
    pub target: Option<String>,
    /// A place in the workbook (`'Plan 2'!A1`, a defined name).
    pub location: Option<String>,
    /// A ScreenTip.
    pub tooltip: Option<String>,
    /// The text to display (one cell, not a formula); empty: the address or the place.
    pub text: Option<String>,
}

/// Why a hyperlink was not put or taken off.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LinkRefusal {
    /// No worksheet.
    NoSheet,
    /// The address is empty, or longer than Excel takes (2,079 characters), or both an address and a place were given.
    Address,
    /// The place is no sheet cell or defined name of this workbook.
    Location,
    /// A hyperlink would be cut: it covers cells inside and outside the selection.
    Partial,
    /// The selection is larger than the editor formats at once.
    Large,
    /// The worksheet could not be rewritten.
    Failed,
}

impl LinkRefusal {
    /// The code the shells translate.
    #[must_use]
    pub fn code(self) -> &'static str {
        match self {
            LinkRefusal::NoSheet => "noSheet",
            LinkRefusal::Address => "address",
            LinkRefusal::Location => "location",
            LinkRefusal::Partial => "partial",
            LinkRefusal::Large => "large",
            LinkRefusal::Failed => "error",
        }
    }
}

/// A `ref` of a hyperlink (`B2`, `B2:C4`) as a rectangle.
fn ref_rect(s: &str) -> Option<Rect> {
    let a = uo_calc::a1::a1_to_area(JsString::from_str_js(s).as_js(), uo_calc::SheetIx(0))?;
    Some(Rect { c1: a.c1 + 1, r1: a.r1 + 1, c2: a.c2 + 1, r2: a.r2 + 1 })
}

fn rect_text(r: &Rect) -> String {
    if r.c1 == r.c2 && r.r1 == r.r2 { a1(r.c1, r.r1) } else { format!("{}:{}", a1(r.c1, r.r1), a1(r.c2, r.r2)) }
}

fn inside(a: &Rect, b: &Rect) -> bool {
    a.c1 >= b.c1 && a.c2 <= b.c2 && a.r1 >= b.r1 && a.r2 <= b.r2
}

fn meets(a: &Rect, b: &Rect) -> bool {
    !(b.c2 < a.c1 || b.c1 > a.c2 || b.r2 < a.r1 || b.r1 > a.r2)
}

/// The text as typed so that it stays that text: a leading `=`, `'` or `@`, or a sign before something that is no
/// number, would make it a formula or lose the apostrophe, so it gets the text prefix.
fn literal(t: &str) -> String {
    let number = |s: &str| {
        s.bytes().any(|b| b.is_ascii_digit())
            && s.bytes().all(|b| b.is_ascii_digit() || matches!(b, b'.' | b'e' | b'E' | b'+' | b'-'))
            && !uo_jsnum::parse::to_number(s).is_nan()
    };
    let signed = t.strip_prefix(['+', '-']).is_some_and(|rest| !number(rest));
    if t.starts_with('=') || t.starts_with('\'') || t.starts_with('@') || signed { format!("'{t}") } else { t.to_owned() }
}

/// A value of the dialog: `None` when empty (spaces only).
fn given(s: Option<&String>) -> Option<&str> {
    s.map(|s| s.trim_matches(' ')).filter(|s| !s.is_empty())
}

/// The selection widened to the one hyperlink that holds it (a cell of `B2:C3` edits or clears all of it).
fn widen(els: &[String], r: Rect) -> Rect {
    els.iter().filter_map(|el| xl::link_attr(el, "ref").ok().flatten().and_then(|s| ref_rect(&s))).find(|a| inside(&r, a)).unwrap_or(r)
}

impl Session {
    /// The rectangle a link covers: the whole selection (a whole column links `A1:A1048576`, as Excel writes it),
    /// widened to the one link that holds it.
    fn link_rect(&self, els: &[String]) -> Rect {
        widen(els, self.sel.range)
    }

    /// The selection is one cell, or the one merge of the active cell.
    fn one_cell(&self, r: &Rect) -> bool {
        if r.area() == 1 {
            return true;
        }
        let (c, w) = (self.sel.col, self.sel.row);
        self.active_view()
            .and_then(|v| v.grid.merges.merge_at(c, w))
            .is_some_and(|m| m.first_col == r.c1 && m.last_col == r.c2 && m.first_row == r.r1 && m.last_row == r.r2)
    }

    /// The `<hyperlink>` elements of view `vi` and the frame they come from.
    fn frame_links(&self, vi: usize) -> Option<(usize, Vec<String>)> {
        let si = self.views.get(vi)?.sheet;
        let f = self.book.frames.get(si)?.as_ref()?;
        if self.book.sheets.get(si).and_then(Option::as_ref).is_some_and(|w| w.chartsheet.is_some()) {
            return None;
        }
        Some((si, xl::links(&f.suffix).ok()?))
    }

    /// `getHyperlinkState()`: what Insert Link opens on.
    pub fn hyperlink_state(&mut self) -> LinkState {
        let vi = self.sel.sheet;
        let Some(si) = self.views.get(vi).map(|v| v.sheet) else { return LinkState::default() };
        let (c, w) = (self.sel.col, self.sel.row);
        let link = self
            .book
            .sheets
            .get(si)
            .and_then(Option::as_ref)
            .and_then(|ws| ws.hyperlinks.iter().find(|h| ref_rect(&h.r#ref).is_some_and(|r| meets(&r, &Rect::cell(c, w)))).cloned());
        let r = self.frame_links(vi).map_or(self.sel.range, |(_, els)| self.link_rect(&els));
        let text =
            (self.one_cell(&r) && !self.has_formula_cell(vi, c, w)).then(|| String::from_utf16_lossy(&self.format_cell_text(vi, c, w)));
        match link {
            Some(h) => LinkState { has: true, target: h.target, location: h.location, tooltip: h.tooltip, text },
            None => LinkState { text, ..LinkState::default() },
        }
    }

    /// The place is a cell of a sheet of this workbook (`Plan1!A1`, `'Plan 2'!B2:C3`), a cell (`A1`) or a defined name.
    fn place_ok(&self, place: &str) -> bool {
        if let Some(i) = place.rfind('!') {
            let (sheet, cell) = (&place[..i], &place[i + 1..]);
            let sheet = match sheet.strip_prefix('\'').and_then(|s| s.strip_suffix('\'')) {
                Some(q) => q.replace("''", "'"),
                None => sheet.to_owned(),
            };
            let known = self.book.workbook.sheets.iter().any(|s| s.name.to_lowercase() == sheet.to_lowercase());
            return known && ref_rect(&cell.replace('$', "")).is_some();
        }
        ref_rect(&place.replace('$', "")).is_some()
            || self.book.workbook.defined_names.iter().any(|d| !d.hidden && d.name.to_lowercase() == place.to_lowercase())
    }

    /// The links of the selection split: the ones kept, the ones inside it (dropped), or `Partial`.
    fn split_links(els: &[String], r: &Rect) -> Result<(Vec<String>, Vec<String>), LinkRefusal> {
        let (mut keep, mut gone) = (Vec::new(), Vec::new());
        for el in els {
            let at = xl::link_attr(el, "ref").ok().flatten().and_then(|s| ref_rect(&s));
            match at {
                Some(a) if inside(&a, r) => gone.push(el.clone()),
                Some(a) if meets(&a, r) => return Err(LinkRefusal::Partial),
                _ => keep.push(el.clone()),
            }
        }
        Ok((keep, gone))
    }

    /// The worksheet's relationships with the external hyperlink relationships of `gone` removed (when no element of
    /// `keep` still uses them) and, for `target`, a new one: `(part step, new id)`.
    fn link_rels(
        &self,
        si: usize,
        keep: &[String],
        gone: &[String],
        target: Option<&str>,
    ) -> Result<(Option<super::lines::PartStep>, Option<String>), LinkRefusal> {
        let Some(f) = self.book.frames.get(si).and_then(Option::as_ref) else { return Err(LinkRefusal::NoSheet) };
        let part = self.book.pkg.find_name(&f.part).map_or_else(|| f.part.to_string(), str::to_owned);
        let path = rels::rels_part_for(&part);
        let before = self.book.pkg.find_text(&path).map_err(|_| LinkRefusal::Failed)?.map(std::borrow::Cow::into_owned);
        let limits = self.book.pkg.limits();
        let opts = ParseOptions::default();
        let kept: Vec<String> = keep.iter().filter_map(|el| xl::link_rel_id(el).ok().flatten()).collect();
        let dropped: Vec<String> = gone.iter().filter_map(|el| xl::link_rel_id(el).ok().flatten()).collect();
        // edited without a prefix of its elements; `before` (the undo side) is the file's text
        let read = crate::unprefix::part_for_edit(&self.book.pkg, &path).map_err(|_| LinkRefusal::Failed)?;
        let mut text = read.clone();
        if let Some(t) = &text
            && dropped.iter().any(|d| !kept.contains(d))
        {
            let (out, _) =
                rels::remove_rels(t, &opts, limits, |r| r.type_ == xl::LINK_REL_TYPE && dropped.contains(&r.id) && !kept.contains(&r.id))
                    .map_err(|_| LinkRefusal::Failed)?;
            text = Some(out);
        }
        let mut id = None;
        if let Some(target) = target {
            let list = match &text {
                Some(t) => rels::parse_rels(t, &opts, limits).map_err(|_| LinkRefusal::Failed)?,
                None => Vec::new(),
            };
            let n = rels::first_free_rel_id(&list, "rId", 1);
            let rel = Relationship::new(&n, xl::LINK_REL_TYPE, target).external();
            text = Some(rels::add_rel(text.as_deref(), &rel, Insert::BeforeLastCloseTrimmed, limits).map_err(|_| LinkRefusal::Failed)?);
            id = Some(n);
        }
        if text == read {
            return Ok((None, id));
        }
        Ok((Some((path, [before.map(String::into_boxed_str), text.map(String::into_boxed_str)])), id))
    }

    /// `setHyperlink(spec)`: the selection links to an address or a place (any hyperlink inside it replaced); its cells
    /// take the Hyperlink look and, on one cell, the text to display. One undo step. `Ok(false)`: nothing changed.
    pub fn set_hyperlink(&mut self, spec: &LinkSpec) -> Result<bool, LinkRefusal> {
        if self.editing.is_some() {
            self.commit_edit();
        }
        let vi = self.sel.sheet;
        let Some((si, els)) = self.frame_links(vi) else { return Err(LinkRefusal::NoSheet) };
        let (target, place) = (given(spec.target.as_ref()), given(spec.location.as_ref()));
        let place = match (target, place) {
            (Some(t), None) if t.encode_utf16().count() <= crate::MAX_LINK_LEN => None,
            (None, Some(p)) if self.place_ok(p) => Some(p),
            (None, Some(_)) => return Err(LinkRefusal::Location),
            _ => return Err(LinkRefusal::Address),
        };
        let r = self.link_rect(&els);
        // the cells that take the look: the selection cut to the used range
        let cells = self.clamped_range(r);
        if cells.area() > MAX_FORMAT_CELLS {
            return Err(LinkRefusal::Large);
        }
        let (mut keep, gone) = Self::split_links(&els, &r)?;
        let (rels_step, id) = self.link_rels(si, &keep, &gone, target)?;
        let Some(f) = self.book.frames.get(si).and_then(Option::as_ref) else { return Err(LinkRefusal::NoSheet) };
        let p = xl::prefix(&f.suffix).map_err(|_| LinkRefusal::Failed)?;
        let bound = xl::root_binds_r(&f.prefix).map_err(|_| LinkRefusal::Failed)?;
        let (c, w) = (self.sel.col, self.sel.row);
        let one = self.one_cell(&r) && !self.has_formula_cell(vi, c, w);
        let shown = given(spec.text.as_ref()).map(str::to_owned);
        let tooltip = given(spec.tooltip.as_ref());
        let el = xl::build_link(&p, &rect_text(&r), id.as_deref().map(|i| (i, bound)), place, tooltip, shown.as_deref().filter(|_| one));
        keep.push(el);
        let after = xl::put_links(&f.suffix, &keep).map_err(|_| LinkRefusal::Failed)?;
        let frame_same = *after == *f.suffix;
        let mut book = BookStep::default();
        book.frames.push((si, [f.prefix.clone(), f.suffix.clone()], [f.prefix.clone(), after.into_boxed_str()]));
        book.parts.extend(rels_step);
        // the cells: the Hyperlink look on the selection, the text on one cell
        let mut at = Vec::with_capacity(usize::try_from(cells.area()).unwrap_or(0));
        for row in cells.r1..=cells.r2 {
            for col in cells.c1..=cells.c2 {
                at.push((col, row));
            }
        }
        let color = self.book.cx.theme.by_name.iter().find(|(n, _)| n == "hlink").map_or_else(|| "#0563C1".to_owned(), |(_, v)| v.clone());
        let change = StyleChange {
            font: Some(FontChange { underline: Some(true), color: Some(Some(color)), ..FontChange::default() }),
            ..StyleChange::default()
        };
        // the text to display: the one given, else the address or the place on an empty cell
        let empty = self.format_cell_text(vi, c, w).is_empty();
        let text: Option<String> =
            one.then(|| shown.clone().or_else(|| empty.then(|| target.or(place).map(str::to_owned)).flatten())).flatten();
        let pending = self.begin_cells(vi, &at);
        self.batch_writes(|s| {
            if let Some(t) = &text {
                // the text shows as given: typed when that keeps it (`5` stays a number), else with the text prefix
                // (`007`, `1/2` and `TRUE` would become a number, a date or a logical)
                let want: Vec<u16> = t.encode_utf16().collect();
                if want != s.format_cell_text(vi, c, w) {
                    let typed: Vec<u16> = literal(t).encode_utf16().collect();
                    s.set_cell_value(c, w, &typed);
                    if want != s.format_cell_text(vi, c, w) {
                        let quoted: Vec<u16> = format!("'{t}").encode_utf16().collect();
                        s.set_cell_value(c, w, &quoted);
                    }
                }
            }
            for &(col, row) in &at {
                let xf = s.xf_at(vi, col, row);
                let from = super::cell::xf_index(xf).unwrap_or(0);
                let nx = s.pool.apply(&mut s.book.styles, from, &change);
                if nx as f64 != xf {
                    s.ensure_cell(vi, col, row);
                    s.put_style(vi, col, row, Some(nx as f64));
                }
            }
        });
        let (cells, same) = self.finish_cells(vi, pending);
        self.sync_styles();
        if same && frame_same && book.parts.is_empty() {
            // the same link, look and text again (Edit Hyperlink's OK with nothing changed)
            return Ok(false);
        }
        self.apply_book_step(&book, true);
        let steps = if same { Vec::new() } else { vec![SheetStep { sheet: vi, cells: Some(cells), before: None, after: None }] };
        self.push_undo_with("hyperlink", steps, Some(Box::new(book)));
        self.dirty_sheets.insert(vi);
        self.after_cells();
        Ok(true)
    }

    /// `clearHyperlinks()`: the hyperlinks inside the selection go; the cells keep their look and text (Excel's
    /// Home › Clear › Clear Hyperlinks). One undo step. `Ok(false)`: the selection has none.
    pub fn clear_hyperlinks(&mut self) -> Result<bool, LinkRefusal> {
        if self.editing.is_some() {
            self.commit_edit();
        }
        let vi = self.sel.sheet;
        let Some((si, els)) = self.frame_links(vi) else { return Err(LinkRefusal::NoSheet) };
        let r = self.link_rect(&els);
        let (keep, gone) = Self::split_links(&els, &r)?;
        if gone.is_empty() {
            return Ok(false);
        }
        let (rels_step, _) = self.link_rels(si, &keep, &gone, None)?;
        let Some(f) = self.book.frames.get(si).and_then(Option::as_ref) else { return Err(LinkRefusal::NoSheet) };
        let after = xl::put_links(&f.suffix, &keep).map_err(|_| LinkRefusal::Failed)?;
        let mut book = BookStep::default();
        book.frames.push((si, [f.prefix.clone(), f.suffix.clone()], [f.prefix.clone(), after.into_boxed_str()]));
        book.parts.extend(rels_step);
        self.apply_book_step(&book, true);
        self.push_undo_with("hyperlink", Vec::new(), Some(Box::new(book)));
        self.dirty_sheets.insert(vi);
        self.after_cells();
        Ok(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn link_ranges() {
        let r = ref_rect("B2:C4").unwrap();
        assert_eq!(r, Rect { c1: 2, r1: 2, c2: 3, r2: 4 });
        assert_eq!(rect_text(&r), "B2:C4");
        assert_eq!(rect_text(&Rect::cell(1, 1)), "A1");
        assert_eq!(literal("=1"), "'=1");
        assert_eq!(literal("'a'!A1"), "''a'!A1");
        assert_eq!(literal("-5"), "-5");
        assert_eq!(literal("-a"), "'-a");
        assert_eq!(literal("Site"), "Site");
        assert!(inside(&Rect::cell(2, 3), &r) && !inside(&Rect::cell(1, 3), &r));
        let els = vec![r#"<hyperlink ref="B2"/>"#.to_owned(), r#"<hyperlink ref="E5:F6"/>"#.to_owned()];
        let (keep, gone) = Session::split_links(&els, &Rect { c1: 1, r1: 1, c2: 3, r2: 3 }).unwrap();
        assert_eq!((keep.len(), gone.len()), (1, 1));
        assert_eq!(Session::split_links(&els, &Rect::cell(5, 5)), Err(LinkRefusal::Partial));
        assert_eq!(widen(&els, Rect::cell(5, 5)), Rect { c1: 5, r1: 5, c2: 6, r2: 6 });
        assert_eq!(widen(&els, Rect::cell(4, 4)), Rect::cell(4, 4));
    }
}
