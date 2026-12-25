//! The references of a formula when lines (rows or columns) of a sheet are inserted or deleted, or cells are shifted
//! inside a band of lines (Insert Cells → shift down/right, Delete Cells → shift up/left).
//!
//! Excel's rule (the documented behaviour of Insert/Delete, the same in every version): a reference to a line at or
//! after the insertion point moves with it; an area whose first line is before the point and whose last line is at or
//! after it grows; on a deletion a reference to a deleted line becomes `#REF!` and an area loses the deleted lines (it
//! becomes `#REF!` only when all its lines go). Whole-column references do not change when rows move (and whole rows
//! when columns move). A shift inside a band moves only the references that lie whole inside the band's columns (rows),
//! as Excel does. External and 3D references are left as they are.
//!
//! The formula is parsed at its old cell and printed at its new one: a relative reference keeps pointing at the same
//! cell (or at the cell's new place).

use crate::ast::{Ast, Node, NodeId, Part, RefPart};
use crate::key::{MAX_COL, MAX_ROW};
use crate::parse::{ParseOptions, parse_formula};
use crate::print::{PrintOptions, print_formula};
use crate::strings::{JsStr, JsString};

/// One structural change of a sheet. Indexes are 0-based.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct LineShift {
    /// Columns move (otherwise rows).
    pub cols: bool,
    /// The first inserted line, or the first deleted one.
    pub at: u32,
    /// How many lines.
    pub count: u32,
    /// Insert (otherwise delete).
    pub insert: bool,
    /// A shift of cells: only the lines of the OTHER axis inside `first..=last` move (rows shifting inside a band of
    /// columns, columns inside a band of rows). `None`: whole lines.
    pub band: Option<(u32, u32)>,
}

impl LineShift {
    /// The last index of the moving axis.
    #[must_use]
    pub const fn max(&self) -> u32 {
        if self.cols { MAX_COL } else { MAX_ROW }
    }

    /// A line of the moving axis after the change (`None`: deleted, or pushed past the sheet).
    #[must_use]
    pub fn line(&self, i: u32) -> Option<u32> {
        if i < self.at {
            return Some(i);
        }
        if self.insert {
            let n = i.checked_add(self.count)?;
            return (n <= self.max()).then_some(n);
        }
        let end = self.at.saturating_add(self.count);
        if i < end { None } else { Some(i - self.count) }
    }

    /// Whether a cross-axis index is inside the band (always, for whole lines).
    #[must_use]
    pub fn in_band(&self, i: u32) -> bool {
        self.band.is_none_or(|(a, b)| i >= a && i <= b)
    }

    /// Whether a cross-axis span lies whole inside the band.
    #[must_use]
    pub fn span_in_band(&self, a: u32, b: u32) -> bool {
        self.band.is_none_or(|(x, y)| a >= x && b <= y)
    }

    /// The line a surviving line had before the change (the inverse of [`LineShift::line`]; an inserted line maps
    /// to the line before the block).
    #[must_use]
    pub fn unline(&self, n: u32) -> u32 {
        if n < self.at {
            return n;
        }
        if self.insert {
            return if n >= self.at + self.count { n - self.count } else { self.at.saturating_sub(1) };
        }
        n.saturating_add(self.count)
    }

    /// The place a cell had before the change (the inverse of [`LineShift::cell`] for a cell that survives).
    #[must_use]
    pub fn uncell(&self, row: u32, col: u32) -> (u32, u32) {
        let (along, across) = if self.cols { (col, row) } else { (row, col) };
        if !self.in_band(across) {
            return (row, col);
        }
        let n = self.unline(along);
        if self.cols { (row, n) } else { (n, col) }
    }

    /// The place of a cell after the change (`None`: deleted or pushed past the sheet).
    #[must_use]
    pub fn cell(&self, row: u32, col: u32) -> Option<(u32, u32)> {
        let (along, across) = if self.cols { (col, row) } else { (row, col) };
        if !self.in_band(across) {
            return Some((row, col));
        }
        let n = self.line(along)?;
        Some(if self.cols { (row, n) } else { (n, col) })
    }

    /// The new first and last line of an area `a..=b` of the moving axis (`None`: every line deleted). The end is
    /// clamped to the sheet on an insert (a whole-sheet-long area stays one); the start past the sheet is `None`.
    #[must_use]
    pub fn span(&self, a: u32, b: u32) -> Option<(u32, u32)> {
        if self.insert {
            let s = self.line(a)?;
            let e = if b >= self.at { b.saturating_add(self.count).min(self.max()) } else { b };
            return Some((s, e));
        }
        let end = self.at.saturating_add(self.count);
        let s = if a < self.at {
            a
        } else if a >= end {
            a - self.count
        } else {
            self.at
        };
        let e = if b < self.at {
            b
        } else if b >= end {
            b - self.count
        } else {
            // the last line was deleted: the area ends before the deleted block
            if self.at == 0 {
                return None;
            }
            self.at - 1
        };
        (e >= s).then_some((s, e))
    }
}

/// Whether two sheet names are the same sheet (Excel compares them without case).
fn same_sheet(a: JsStr<'_>, b: JsStr<'_>) -> bool {
    let a: String = char::decode_utf16(a.units()).map(|c| c.unwrap_or('\u{FFFD}')).collect();
    let b: String = char::decode_utf16(b.units()).map(|c| c.unwrap_or('\u{FFFD}')).collect();
    a.to_lowercase() == b.to_lowercase()
}

/// Where a formula lives and where it goes.
#[derive(Clone, Copy, Debug)]
pub struct FormulaPlace<'a> {
    /// Its cell now (0-based row, column).
    pub from: (u32, u32),
    /// Its cell after the change.
    pub to: (u32, u32),
    /// The formula's own sheet is the changed one (an unprefixed reference points into it).
    pub on_target: bool,
    /// The changed sheet's name (a prefixed reference to it moves too).
    pub target: JsStr<'a>,
}

/// The absolute line a part points at, seen from `host` on its axis.
fn resolve(p: RefPart, host: u32, max: u32) -> Option<u32> {
    let v = if p.abs { p.n } else { f64::from(host) + p.n };
    let m = f64::from(max) + 1.0;
    let w = ((v % m) + m) % m;
    if !w.is_finite() || w < 0.0 {
        return None;
    }
    Some(crate::cast::to_u32(w))
}

/// A part pointing at `line`, as seen from `host` (absolute parts keep their index).
fn repart(ast: &mut Ast, old: RefPart, line: u32, host: u32) -> Part {
    let n = if old.abs { f64::from(line) } else { f64::from(line) - f64::from(host) };
    ast.pack_part(RefPart { n, abs: old.abs })
}

/// What happens to one reference node.
enum Edit {
    Keep,
    Node(Node),
}

fn edit_cell(ast: &mut Ast, id: NodeId, place: &FormulaPlace<'_>, sh: &LineShift, hit: &mut bool) -> Edit {
    let Node::Cell { sheet, row, col } = *ast.node(id) else { return Edit::Keep };
    let (Some(rp), Some(cp)) = (ast.part(row), ast.part(col)) else { return Edit::Keep };
    let (Some(r), Some(c)) = (resolve(rp, place.from.0, MAX_ROW), resolve(cp, place.from.1, MAX_COL)) else { return Edit::Keep };
    let moving = points_at_target(ast, sheet, place);
    let (nr, nc) = if moving {
        match sh.cell(r, c) {
            Some(rc) => {
                *hit |= rc != (r, c);
                rc
            }
            None => {
                *hit = true;
                return Edit::Node(Node::RefErr { sheet });
            }
        }
    } else {
        (r, c)
    };
    let row = repart(ast, rp, nr, place.to.0);
    let col = repart(ast, cp, nc, place.to.1);
    Edit::Node(Node::Cell { sheet, row, col })
}

fn edit_area(ast: &mut Ast, id: NodeId, place: &FormulaPlace<'_>, sh: &LineShift, hit: &mut bool) -> Edit {
    let Node::Area { sheet, r1, c1, r2, c2 } = *ast.node(id) else { return Edit::Keep };
    let moving = points_at_target(ast, sheet, place);
    let parts = [ast.part(r1), ast.part(c1), ast.part(r2), ast.part(c2)];
    // the lines of each axis (`None`: the area is whole along it)
    let rows = match (parts[0], parts[2]) {
        (Some(a), Some(b)) => match (resolve(a, place.from.0, MAX_ROW), resolve(b, place.from.0, MAX_ROW)) {
            (Some(x), Some(y)) => Some((x.min(y), x.max(y), x > y)),
            _ => return Edit::Keep,
        },
        _ => None,
    };
    let cols = match (parts[1], parts[3]) {
        (Some(a), Some(b)) => match (resolve(a, place.from.1, MAX_COL), resolve(b, place.from.1, MAX_COL)) {
            (Some(x), Some(y)) => Some((x.min(y), x.max(y), x > y)),
            _ => return Edit::Keep,
        },
        _ => None,
    };
    let (mut nrows, mut ncols) = (rows, cols);
    if moving {
        let (along, across) = if sh.cols { (cols, rows) } else { (rows, cols) };
        let across_span = across.map_or((0, if sh.cols { MAX_ROW } else { MAX_COL }), |(a, b, _)| (a, b));
        if let Some((a, b, flip)) = along
            && sh.span_in_band(across_span.0, across_span.1)
        {
            match sh.span(a, b) {
                Some((s, e)) => {
                    *hit |= (s, e) != (a, b);
                    if sh.cols {
                        ncols = Some((s, e, flip));
                    } else {
                        nrows = Some((s, e, flip));
                    }
                }
                None => {
                    *hit = true;
                    return Edit::Node(Node::RefErr { sheet });
                }
            }
        }
    }
    // the parts as written: a reversed area (`B5:A1`) keeps its order
    let order = |v: Option<(u32, u32, bool)>| v.map(|(a, b, flip)| if flip { (b, a) } else { (a, b) });
    let (nr1, nr2, nc1, nc2) = {
        let rr = order(nrows);
        let cc = order(ncols);
        (rr.map(|x| x.0), rr.map(|x| x.1), cc.map(|x| x.0), cc.map(|x| x.1))
    };
    let mut put = |p: Option<RefPart>, line: Option<u32>, host: u32| -> Part {
        match (p, line) {
            (Some(p), Some(l)) => repart(ast, p, l, host),
            _ => Part::NONE,
        }
    };
    let r1 = put(parts[0], nr1, place.to.0);
    let c1 = put(parts[1], nc1, place.to.1);
    let r2 = put(parts[2], nr2, place.to.0);
    let c2 = put(parts[3], nc2, place.to.1);
    Edit::Node(Node::Area { sheet, r1, c1, r2, c2 })
}

/// Whether a reference with this sheet spec points into the changed sheet.
fn points_at_target(ast: &Ast, sheet: u32, place: &FormulaPlace<'_>) -> bool {
    match ast.spec(sheet) {
        None => place.on_target,
        Some(s) => s.ext.is_none() && s.sheet2.is_none() && same_sheet(ast.str(s.sheet), place.target),
    }
}

/// The formula `text` (canonical file form, no `=`) after the change, printed at its new cell; `None` when the text
/// stays the same (or does not parse: a formula the engine keeps as it is).
#[must_use]
pub fn shift_formula(text: JsStr<'_>, place: &FormulaPlace<'_>, sh: &LineShift) -> Option<JsString> {
    let mut ast = Ast::new();
    let po = ParseOptions { row: place.from.0, col: place.from.1, ..Default::default() };
    let root = parse_formula(&mut ast, text, &po).ok()?;
    let mut refs: Vec<NodeId> = Vec::new();
    ast.walk(root, |id, n| {
        if matches!(n, Node::Cell { .. } | Node::Area { .. }) {
            refs.push(id);
        }
    });
    let mut hit = false;
    for id in refs {
        let e = match ast.node(id) {
            Node::Cell { .. } => edit_cell(&mut ast, id, place, sh, &mut hit),
            _ => edit_area(&mut ast, id, place, sh, &mut hit),
        };
        if let Edit::Node(n) = e {
            ast.set_node(id, n);
        }
    }
    // nothing moved and the host stays: the text as written (no reprint of quotes or spacing)
    if !hit && place.from == place.to {
        return None;
    }
    let po = PrintOptions { row: place.to.0, col: place.to.1, r1c1: false, ui: false };
    let out = print_formula(&ast, root, &po);
    (out.as_js().units().ne(text.units())).then_some(out)
}

/// A formula written at `from` moved to `to` as a copy moves it: its relative references keep their offsets (0-based
/// `(row, col)` hosts). `None`: unparsable or unchanged.
#[must_use]
pub fn translate_formula(text: JsStr<'_>, from: (u32, u32), to: (u32, u32)) -> Option<JsString> {
    let mut ast = Ast::new();
    let po = ParseOptions { row: from.0, col: from.1, ..Default::default() };
    let root = parse_formula(&mut ast, text, &po).ok()?;
    let out = print_formula(&ast, root, &PrintOptions { row: to.0, col: to.1, r1c1: false, ui: false });
    (out.as_js().units().ne(text.units())).then_some(out)
}

/// The top-left cell (0-based `(row, col)`) of the first item of an A1 reference list.
#[must_use]
pub fn sqref_anchor(sqref: &str) -> Option<(u32, u32)> {
    let item = sqref.split_ascii_whitespace().next()?;
    let a = crate::a1::a1_to_area(JsString::from_str_js(item).as_js(), crate::key::SheetIx(0))?;
    Some((a.r1, a.c1))
}

/// An A1 reference list (`sqref`, `ref`: `A1:B2 C5`) after the change, on the changed sheet. `None`: nothing of it
/// survives. Unparsable items are kept as written.
#[must_use]
pub fn shift_sqref(sqref: &str, sh: &LineShift) -> Option<String> {
    let mut out: Vec<String> = Vec::new();
    for item in sqref.split_ascii_whitespace() {
        let js = JsString::from_str_js(item);
        let Some(a) = crate::a1::a1_to_area(js.as_js(), crate::key::SheetIx(0)) else {
            out.push(item.to_owned());
            continue;
        };
        let whole_rows = a.c1 == 0 && a.c2 == MAX_COL;
        let whole_cols = a.r1 == 0 && a.r2 == MAX_ROW;
        let (along, across) = if sh.cols { ((a.c1, a.c2), (a.r1, a.r2)) } else { ((a.r1, a.r2), (a.c1, a.c2)) };
        // a whole line of the other axis does not move
        if (sh.cols && whole_rows) || (!sh.cols && whole_cols) || !sh.span_in_band(across.0, across.1) {
            out.push(item.to_owned());
            continue;
        }
        let Some((s, e)) = sh.span(along.0, along.1) else { continue };
        let mut b = a;
        if sh.cols {
            b.c1 = s;
            b.c2 = e;
        } else {
            b.r1 = s;
            b.r2 = e;
        }
        out.push(crate::a1::area_to_a1(b));
    }
    (!out.is_empty()).then(|| out.join(" "))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn js(s: &str) -> JsString {
        JsString::from_str_js(s)
    }

    fn rows(at: u32, count: u32, insert: bool) -> LineShift {
        LineShift { cols: false, at: at - 1, count, insert, band: None }
    }

    fn cols(at: u32, count: u32, insert: bool) -> LineShift {
        LineShift { cols: true, at: at - 1, count, insert, band: None }
    }

    /// The formula at `cell` (A1, 1-based) after the change, on the changed sheet `Plan1`.
    fn run(f: &str, cell: (u32, u32), sh: &LineShift) -> String {
        let from = (cell.0 - 1, cell.1 - 1);
        let to = sh.cell(from.0, from.1).unwrap_or(from);
        let t = js("Plan1");
        let place = FormulaPlace { from, to, on_target: true, target: t.as_js() };
        shift_formula(js(f).as_js(), &place, sh).map_or_else(|| f.to_owned(), |s| s.as_js().to_string_lossy())
    }

    #[test]
    fn insert_rows_moves_references_below() {
        let sh = rows(3, 2, true);
        assert_eq!(run("A1+A3+$A$5", (1, 2), &sh), "A1+A5+$A$7");
        assert_eq!(run("SUM(A1:A10)", (11, 1), &sh), "SUM(A1:A12)");
        assert_eq!(run("SUM(A3:A10)", (1, 2), &sh), "SUM(A5:A12)");
        assert_eq!(run("SUM(A1:A2)", (1, 2), &sh), "SUM(A1:A2)");
        assert_eq!(run("SUM(A:A)", (1, 2), &sh), "SUM(A:A)");
        assert_eq!(run("SUM(2:5)", (1, 2), &sh), "SUM(2:7)");
        // the formula moves with its row, its relative reference to a cell above does not
        assert_eq!(run("A1*2", (4, 2), &sh), "A1*2");
        assert_eq!(run("B4", (4, 1), &sh), "B6");
    }

    #[test]
    fn delete_rows_gives_ref_and_shrinks_areas() {
        let sh = rows(3, 2, false);
        assert_eq!(run("A3", (1, 2), &sh), "#REF!");
        assert_eq!(run("A5+A1", (1, 2), &sh), "A3+A1");
        assert_eq!(run("SUM(A1:A10)", (12, 2), &sh), "SUM(A1:A8)");
        assert_eq!(run("SUM(A3:A4)", (12, 2), &sh), "SUM(#REF!)");
        assert_eq!(run("SUM(A2:A3)", (12, 2), &sh), "SUM(A2:A2)");
        assert_eq!(run("SUM(A4:A9)", (12, 2), &sh), "SUM(A3:A7)");
        assert_eq!(run("Plan1!A6", (1, 2), &sh), "Plan1!A4");
        assert_eq!(run("Outra!A6", (1, 2), &sh), "Outra!A6");
    }

    #[test]
    fn columns_and_bands() {
        let sh = cols(2, 1, true);
        assert_eq!(run("A1+B1+C1", (5, 1), &sh), "A1+C1+D1");
        assert_eq!(run("SUM(A1:C1)", (5, 1), &sh), "SUM(A1:D1)");
        assert_eq!(run("SUM(1:1)", (5, 1), &sh), "SUM(1:1)");
        let del = cols(2, 1, false);
        assert_eq!(run("SUM(A1:C1)", (5, 1), &del), "SUM(A1:B1)");
        // cells shift down inside columns B..C: a reference in column A does not move, one in B does
        let band = LineShift { cols: false, at: 1, count: 1, insert: true, band: Some((1, 2)) };
        assert_eq!(run("A2+B2+SUM(B2:C3)+SUM(A2:B3)", (1, 5), &band), "A2+B3+SUM(B3:C4)+SUM(A2:B3)");
    }

    #[test]
    fn sqref_lists() {
        assert_eq!(shift_sqref("A1:A10 C3", &rows(3, 2, true)).as_deref(), Some("A1:A12 C5"));
        assert_eq!(shift_sqref("A3:B4", &rows(3, 2, false)), None);
        assert_eq!(shift_sqref("A3:B4 D9", &rows(3, 2, false)).as_deref(), Some("D7"));
        assert_eq!(shift_sqref("A:A", &rows(3, 2, true)).as_deref(), Some("A:A"));
        assert_eq!(shift_sqref("B2:D2", &cols(3, 1, false)).as_deref(), Some("B2:C2"));
    }

    #[test]
    fn spans_and_lines() {
        let ins = rows(1, 1, true);
        assert_eq!(ins.line(MAX_ROW), None);
        assert_eq!(ins.span(0, MAX_ROW), Some((1, MAX_ROW)));
        let del = rows(1, 1, false);
        assert_eq!(del.span(0, 0), None);
        assert_eq!(del.span(0, 4), Some((0, 3)));
    }
}
