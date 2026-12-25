//! Format Cells ▸ Border and the Borders menu's line styles (record `core/docs/modules/uo-xlsx.md` "Borders: edges, styles,
//! diagonals"; added 2026-12-16): the eight edges of a selection (its outline, the lines inside it, the two diagonals), each
//! set, cleared or left as it is, and the state the Border tab shows for them.

use super::cell::xf_index;
use super::{MAX_FORMAT_CELLS, Rect, Session};
use crate::read::model::{Border, BorderEdge};

/// The line styles of `ST_BorderStyle` (`none` aside), in the order of Excel's Style list.
pub const BORDER_STYLES: [&str; 13] = [
    "hair",
    "dotted",
    "dashDotDot",
    "dashDot",
    "dashed",
    "thin",
    "mediumDashDotDot",
    "slantDashDot",
    "mediumDashDot",
    "mediumDashed",
    "medium",
    "thick",
    "double",
];

/// One edge of a [`BorderSpec`]: `None` leaves it, `Some(None)` clears it, `Some(Some(edge))` draws it.
pub type EdgeSet = Option<Option<BorderEdge>>;

/// `setBorderEdges(spec)`: what to do with each edge of the selection.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct BorderSpec {
    /// The top of the range.
    pub top: EdgeSet,
    /// The bottom of the range.
    pub bottom: EdgeSet,
    /// The left of the range.
    pub left: EdgeSet,
    /// The right of the range.
    pub right: EdgeSet,
    /// The lines between the rows of the range.
    pub inside_h: EdgeSet,
    /// The lines between the columns of the range.
    pub inside_v: EdgeSet,
    /// The diagonal from bottom-left to top-right of each cell.
    pub diag_up: EdgeSet,
    /// The diagonal from top-left to bottom-right of each cell.
    pub diag_down: EdgeSet,
}

impl BorderSpec {
    /// Nothing to do.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        *self == Self::default()
    }
}

/// One edge as the Border tab shows it over the selection.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum EdgeState {
    /// No line anywhere.
    None,
    /// The same line everywhere.
    Edge(BorderEdge),
    /// Lines that differ (shown grey).
    Mixed,
}

/// `getBorderState()`: the eight edges of [`BorderSpec`] as they stand.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct BorderState {
    /// Top.
    pub top: EdgeState,
    /// Bottom.
    pub bottom: EdgeState,
    /// Left.
    pub left: EdgeState,
    /// Right.
    pub right: EdgeState,
    /// Inside horizontal (`None` when the range has one row).
    pub inside_h: EdgeState,
    /// Inside vertical (`None` when the range has one column).
    pub inside_v: EdgeState,
    /// Diagonal up.
    pub diag_up: EdgeState,
    /// Diagonal down.
    pub diag_down: EdgeState,
    /// The range has lines between rows (more than one row, and not one merged cell).
    pub multi_row: bool,
    /// The range has lines between columns.
    pub multi_col: bool,
}

/// Folds one more observation into a slot (`seen` says whether the slot has one yet).
fn observe(slot: &mut Option<EdgeState>, e: Option<&BorderEdge>) {
    let next = e.map_or(EdgeState::None, |e| EdgeState::Edge(norm(e)));
    *slot = Some(match slot.take() {
        None => next,
        Some(cur) if cur == next => cur,
        Some(_) => EdgeState::Mixed,
    });
}

/// An edge with its style spelled as written and its colour in upper case, so equal lines compare equal.
fn norm(e: &BorderEdge) -> BorderEdge {
    BorderEdge { style: e.style.clone(), color: e.color.to_ascii_uppercase() }
}

/// The new border of the cell at `col`, `row` of `rect` under `spec`, from its border `cur`.
pub(super) fn edges_border(cur: &Border, spec: &BorderSpec, col: u32, row: u32, rect: Rect) -> Border {
    let pick = |own: &EdgeSet, inner: &EdgeSet, at_edge: bool| if at_edge { own.clone() } else { inner.clone() };
    let set = |slot: &mut Option<BorderEdge>, how: EdgeSet| {
        if let Some(v) = how {
            *slot = v;
        }
    };
    let mut b = Border {
        left: cur.left.clone(),
        right: cur.right.clone(),
        top: cur.top.clone(),
        bottom: cur.bottom.clone(),
        diagonal: cur.diagonal.clone(),
        diagonal_up: cur.diagonal_up,
        diagonal_down: cur.diagonal_down,
        ..Border::default()
    };
    set(&mut b.top, pick(&spec.top, &spec.inside_h, row == rect.r1));
    set(&mut b.bottom, pick(&spec.bottom, &spec.inside_h, row == rect.r2));
    set(&mut b.left, pick(&spec.left, &spec.inside_v, col == rect.c1));
    set(&mut b.right, pick(&spec.right, &spec.inside_v, col == rect.c2));
    // one `<diagonal>` serves both directions: the last one drawn gives the line
    for (how, up) in [(&spec.diag_up, true), (&spec.diag_down, false)] {
        match how {
            None => {}
            Some(None) => {
                if up {
                    b.diagonal_up = false;
                } else {
                    b.diagonal_down = false;
                }
            }
            Some(Some(e)) => {
                if up {
                    b.diagonal_up = true;
                } else {
                    b.diagonal_down = true;
                }
                b.diagonal = Some(e.clone());
            }
        }
    }
    if !b.diagonal_up && !b.diagonal_down {
        b.diagonal = None;
    }
    b
}

impl Session {
    /// `r` is exactly one merged cell of view `vi` (it has no lines inside, as Excel's Border tab).
    pub(super) fn is_one_merge(&self, vi: usize, r: Rect) -> bool {
        vi < self.views.len()
            && self.views[vi]
                .grid
                .merges
                .merge_at(r.c1, r.r1)
                .is_some_and(|m| (m.first_col, m.first_row, m.last_col, m.last_row) == (r.c1, r.r1, r.c2, r.r2))
    }

    /// The border of the cell at `col`, `row` of view `vi` (empty when it has none).
    fn border_at(&self, vi: usize, col: u32, row: u32) -> Border {
        let styles = &self.book.styles;
        xf_index(self.xf_at(vi, col, row))
            .and_then(|i| styles.cell_xfs.get(i))
            .and_then(|x| xf_index(x.border_id))
            .and_then(|i| styles.borders.get(i))
            .cloned()
            .unwrap_or_default()
    }

    /// `getBorderState()` over the selection (clamped to the used range). Past [`MAX_FORMAT_CELLS`] cells only the existing
    /// cells are read, the others counting as cells with no border.
    pub fn border_state(&self) -> BorderState {
        let vi = self.sel.sheet;
        let r = self.clamped_range(self.sel.range);
        let mut s: [Option<EdgeState>; 8] = Default::default();
        if vi < self.views.len() {
            let dense = r.area() <= MAX_FORMAT_CELLS;
            let cells: Vec<(u32, u32)> =
                if dense { (r.r1..=r.r2).flat_map(|row| (r.c1..=r.c2).map(move |col| (col, row))).collect() } else { self.cells_in(vi, r) };
            if !dense {
                // a cell that does not exist has no border: count one for each edge a missing cell lies on
                let (w, h) = (u64::from(r.c2 - r.c1 + 1), u64::from(r.r2 - r.r1 + 1));
                let on = |f: &dyn Fn(&(u32, u32)) -> bool| cells.iter().filter(|c| f(c)).count() as u64;
                let missing = [on(&|c| c.1 == r.r1) < w, on(&|c| c.1 == r.r2) < w, on(&|c| c.0 == r.c1) < h, on(&|c| c.0 == r.c2) < h];
                let any = (cells.len() as u64) < r.area();
                for (i, slot) in s.iter_mut().enumerate() {
                    if missing.get(i).copied().unwrap_or(any) {
                        observe(slot, None);
                    }
                }
            }
            for &(col, row) in &cells {
                let b = self.border_at(vi, col, row);
                if row == r.r1 {
                    observe(&mut s[0], b.top.as_ref());
                }
                if row == r.r2 {
                    observe(&mut s[1], b.bottom.as_ref());
                }
                if col == r.c1 {
                    observe(&mut s[2], b.left.as_ref());
                }
                if col == r.c2 {
                    observe(&mut s[3], b.right.as_ref());
                }
                // an inside line is drawn by the cell above (left) or by the one below (right)
                if row < r.r2 {
                    let below = if dense { self.border_at(vi, col, row + 1).top } else { None };
                    observe(&mut s[4], b.bottom.as_ref().or(below.as_ref()));
                }
                if col < r.c2 {
                    let next = if dense { self.border_at(vi, col + 1, row).left } else { None };
                    observe(&mut s[5], b.right.as_ref().or(next.as_ref()));
                }
                observe(&mut s[6], if b.diagonal_up { b.diagonal.as_ref() } else { None });
                observe(&mut s[7], if b.diagonal_down { b.diagonal.as_ref() } else { None });
            }
        }
        let one_merge = self.is_one_merge(vi, r);
        let [top, bottom, left, right, inside_h, inside_v, diag_up, diag_down] = s.map(|x| x.unwrap_or(EdgeState::None));
        let multi_row = r.r2 > r.r1 && !one_merge;
        let multi_col = r.c2 > r.c1 && !one_merge;
        BorderState {
            top,
            bottom,
            left,
            right,
            inside_h: if multi_row { inside_h } else { EdgeState::None },
            inside_v: if multi_col { inside_v } else { EdgeState::None },
            diag_up,
            diag_down,
            multi_row,
            multi_col,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn e(style: &str) -> BorderEdge {
        BorderEdge { style: style.to_owned(), color: "#FF0000".to_owned() }
    }

    #[test]
    fn edges_pick_outline_or_inside_and_keep_the_rest() {
        let rect = Rect { c1: 1, r1: 1, c2: 3, r2: 3 };
        let spec = BorderSpec { top: Some(Some(e("double"))), inside_h: Some(Some(e("dotted"))), ..BorderSpec::default() };
        let cur = Border { left: Some(e("thin")), ..Border::default() };
        let top = edges_border(&cur, &spec, 2, 1, rect);
        assert_eq!(top.top, Some(e("double")));
        assert_eq!(top.bottom, Some(e("dotted")));
        assert_eq!(top.left, Some(e("thin")));
        let mid = edges_border(&cur, &spec, 2, 2, rect);
        assert_eq!((mid.top.clone(), mid.bottom.clone()), (Some(e("dotted")), Some(e("dotted"))));
        let low = edges_border(&cur, &spec, 2, 3, rect);
        assert_eq!(low.bottom, None);
    }

    #[test]
    fn diagonals_share_one_line() {
        let rect = Rect { c1: 1, r1: 1, c2: 1, r2: 1 };
        let up = BorderSpec { diag_up: Some(Some(e("thin"))), ..BorderSpec::default() };
        let b = edges_border(&Border::default(), &up, 1, 1, rect);
        assert!(b.diagonal_up && !b.diagonal_down);
        let off = BorderSpec { diag_up: Some(None), ..BorderSpec::default() };
        let b = edges_border(&b, &off, 1, 1, rect);
        assert!(!b.diagonal_up && b.diagonal.is_none());
    }
}
