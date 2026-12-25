//! The vertical merges of a table nested in a cell, when the cell is cut between two pages (record "Vertical merges
//! cut by pages"): as in the body, the text of the merged cell flows through the parts of the merge, the background
//! is a band on each page, and the last row of the merge grows when the rest of the text needs it.

use std::sync::Arc;

use uo_jsnum::math as jm;
use uo_render::Item;

use super::{
    CellContent, NestRow, RowLayout, fresh, grow_row, item_top, merge_foot, next_obj, placed_band, spaced_under, split_at_nest,
    split_content_at,
};
use crate::engine::Cx;
use crate::error::LResult;
use crate::items::{PassItems, PassLine};
use crate::keys::ObjId;

/// A vertical merge of a nested table: the rows `first..=last` of [`CellContent::nest`].
#[derive(Clone, Debug)]
pub struct NestMerge {
    pub first: usize,
    pub last: usize,
    pub fill: Option<NestFill>,
    pub text: Option<NestText>,
}

/// The background of a [`NestMerge`].
#[derive(Clone, Copy, Debug)]
pub enum NestFill {
    /// the item of this entry of the first row's `merge_fills`
    Row(usize),
    /// an item of the content
    Item(ObjId),
}

/// The text of a [`NestMerge`]: its objects in the content, which are not among those of a [`NestRow`].
#[derive(Clone, Debug)]
pub struct NestText {
    pub content: Arc<CellContent>,
    /// from the top band of the merge's first row to the text
    pub mar_t: f64,
    /// what the row under it keeps free at its foot
    pub foot: f64,
    pub v_align: Option<Box<str>>,
    pub items: Vec<ObjId>,
    pub lines: Vec<ObjId>,
}

/// The rows of a nested table, or the rest of them, have merges that the cut may cross.
pub(super) fn has_text(c: &CellContent) -> bool {
    c.merges.iter().flatten().any(|m| m.text.is_some() || m.fill.is_some())
}

/// [`super::split_content`] of a content with vertical merges in its nested tables.
pub(super) fn split(
    cx: &mut Cx<'_, '_>,
    c: &CellContent,
    avail: f64,
    depth: u32,
    keep: bool,
) -> LResult<Option<(CellContent, CellContent)>> {
    let merges = c.merges.as_deref().unwrap_or(&[]);
    let nest = c.nest.as_deref().unwrap_or(&[]);
    cx.budget.charge(1 + merges.len() as u64 + c.items.len() as u64 / 16)?;
    let bare = without_text(c, merges)?;
    // the last row of a merge is as high as the merged text asks for: it is cut where that text is
    let crossed = nest.iter().position(|n| n.top < avail - 0.5 && n.top + n.row.height > avail + 0.05);
    let ends = crossed.and_then(|k| Some((k, nest.get(k)?))).filter(|(k, _)| merges.iter().any(|m| m.last == *k && m.text.is_some()));
    let cut = match ends.and_then(|(k, n)| Some((k, n, n.row.split.as_ref()?))) {
        Some((k, n, sp)) => {
            let mut foot = 0.0;
            for m in merges.iter().filter(|m| m.last == k) {
                let (Some(t), Some(first)) = (&m.text, nest.get(m.first)) else { continue };
                let top = first.top + placed_band(&first.row) + t.mar_t;
                let part = super::split_content(cx, &t.content, avail - sp.close() - top)?;
                foot = jm::max(foot, top + part.map_or(0.0, |(a, _)| a.height) - n.top);
            }
            cx.depth += 1;
            let r = sp.split_merged(cx, avail - n.top, keep, foot);
            cx.depth -= 1;
            r?.map(|p| (k, p))
        }
        None => None,
    };
    // (nothing of the row's own is above)
    let at_blank = cut.as_ref().is_some_and(|(_, (p0, _))| p0.lines.is_empty());
    let parts = match cut {
        Some((k, (p0, p1))) => Some(split_at_nest(&bare, k, p0, p1)?),
        None => split_content_at(cx, &bare, avail, depth, keep)?,
    };
    let Some((mut a, mut b)) = parts else { return Ok(None) };
    let (na, nb) = (a.nest.as_ref().map_or(0, Vec::len), b.nest.as_ref().map_or(0, Vec::len));
    // the rows that go on: `from` is the first one below, also when a part of it is above
    let from = nest.len().saturating_sub(nb);
    let mut any = false;
    let (mut ma, mut mb): (Vec<NestMerge>, Vec<NestMerge>) = (Vec::new(), Vec::new());
    let mut rest: Vec<(usize, NestText, CellContent)> = Vec::new();
    let mut grow: Vec<(usize, f64)> = Vec::new();
    let mut whole: Vec<(usize, &NestMerge)> = Vec::new();
    // (once for the merges of the whole table: they may be thousands)
    let places = Places::of(c);
    let (mut next_a, mut next_b) = (next_obj(&a), next_obj(&b));
    for m in merges {
        if m.first >= na || m.last < from {
            // whole on one side: its text goes with its first row
            if m.last < from {
                let text = m.text.as_ref().map(|t| move_text((&mut a, &mut next_a), (c, &places), t, 0.0)).transpose()?;
                ma.push(NestMerge { fill: own_fill((&mut a, &mut next_a), c, m, 0.0)?, text, ..m.clone() });
            } else {
                // (below, when its rows have their heights)
                whole.push((mb.len(), m));
                mb.push(NestMerge { first: m.first - from, last: m.last - from, ..m.clone() });
            }
            continue;
        }
        // cut: the part here ends with the last row above, the rest starts under the band of the first row below
        let Some((top, end)) = a.nest.as_ref().and_then(|n| Some((n.get(m.first)?, n.last()?))) else { continue };
        let part = nest.get(from).filter(|_| na > from).and_then(|n| n.row.split.as_ref());
        let under = part.map_or_else(|| spaced_under(&end.row), |s| s.part_foot());
        let (y0, y1) = (top.top + placed_band(&top.row), end.top + end.row.height - under);
        let fill = fill_item(c, m);
        let last_b = m.last - from;
        let mut text_a = None;
        if let Some(t) = &m.text {
            let (part, below) = match super::split_content(cx, &t.content, y1 - y0 - t.mar_t)? {
                Some((p, r)) => (p, r),
                None => (CellContent::default(), (*t.content).clone()),
            };
            any |= !part.lines.is_empty();
            let free = jm::max(0.0, y1 - y0 - t.mar_t - part.height);
            text_a = Some((NestText { content: Arc::new(part), items: Vec::new(), lines: Vec::new(), ..t.clone() }, y0 + t.mar_t, free));
            // what the rest needs
            if let Some(n) = b.nest.as_ref()
                && let (Some(r0), Some(r1)) = (n.first(), n.get(last_b))
            {
                let need = r0.top + placed_band(&r0.row) + t.mar_t + below.height + merge_foot(&r1.row, t.foot);
                grow.push((last_b, need - (r1.top + r1.row.height)));
            }
            rest.push((mb.len(), t.clone(), below));
        }
        let new_fill = match fill {
            Some((_, old)) => {
                // (a first row that is itself cut has lost it; an item of the content was left out, and its name may be another's)
                let kept = fill_item(&a, m).filter(|_| matches!(m.fill, Some(NestFill::Row(_))));
                let (at, ix) = match kept {
                    Some((ix, _)) => (m.fill, Some(ix)),
                    None => {
                        let o = first_item((&mut a, &mut next_a), &one_item(&old))?;
                        (Some(NestFill::Item(o)), Some(0))
                    }
                };
                if let Some(Item::Rect { y, h, .. }) = ix.and_then(|ix| a.items.list.items.get_mut(ix)) {
                    (*y, *h) = (y0, jm::max(0.0, y1 - y0));
                }
                Some((at, old))
            }
            None => None,
        };
        let fill_a = new_fill.as_ref().and_then(|f| f.0);
        let text = match text_a {
            Some((t, y, free)) => Some(put_text((&mut a, &mut next_a), t, y, free)?),
            None => None,
        };
        ma.push(NestMerge { first: m.first, last: na.saturating_sub(1), fill: fill_a, text });
        // (its height, when the rows below have theirs)
        let below = match new_fill {
            Some((_, it)) => Some(NestFill::Item(first_item((&mut b, &mut next_b), &one_item(&it))?)),
            None => None,
        };
        mb.push(NestMerge { first: 0, last: last_b, fill: below, text: None });
    }
    // (not one line of the merged text fits on a page of its own: as it is)
    if at_blank && !any && crossed.and_then(|k| nest.get(k)).is_some_and(|n| n.top < 0.5) {
        return Ok(None);
    }
    // the last rows of the merges, from the top: a row that grows moves what is under it
    grow.sort_by(|p, q| p.0.cmp(&q.0).then(q.1.total_cmp(&p.1)));
    let (mut moved, mut done) = (0.0, None);
    for (k, by) in grow {
        if done == Some(k) || by - moved <= 0.5 {
            continue;
        }
        let Some(row) = b.nest.as_ref().and_then(|n| n.get(k)).map(|n| (*n.row).clone()) else { continue };
        if let Some(r) = grow_row(cx, &row, by - moved)? {
            replace_row((&mut b, &mut next_b), k, r)?;
            for m in mb.iter().filter(|m| m.first <= k && k <= m.last && matches!(m.fill, Some(NestFill::Row(_)))) {
                if let Some((ix, _)) = fill_item(&b, m)
                    && let Some(Item::Rect { h, .. }) = b.items.list.items.get_mut(ix)
                {
                    *h += by - moved;
                }
            }
            (moved, done) = (by, Some(k));
        }
    }
    for (k, m) in whole {
        let new = mb.get(k).and_then(|m| b.nest.as_ref()?.get(m.first)).map(|n| n.top + placed_band(&n.row));
        if let (Some(old), Some(new)) = (nest.get(m.first), new) {
            let dy = new - (old.top + placed_band(&old.row));
            let text = m.text.as_ref().map(|t| move_text((&mut b, &mut next_b), (c, &places), t, dy)).transpose()?;
            let fill = own_fill((&mut b, &mut next_b), c, m, dy)?;
            if let Some(m) = mb.get_mut(k) {
                (m.fill, m.text) = (fill, text);
            }
        }
    }
    for (k, t, below) in rest {
        let Some((y0, y1)) = b.nest.as_ref().and_then(|n| {
            let (r0, r1) = (n.first()?, n.get(mb.get(k)?.last)?);
            Some((r0.top + placed_band(&r0.row), r1.top + r1.row.height - merge_foot(&r1.row, t.foot)))
        }) else {
            continue;
        };
        let free = jm::max(0.0, y1 - y0 - t.mar_t - below.height);
        let t = NestText { content: Arc::new(below), items: Vec::new(), lines: Vec::new(), ..t };
        let y = y0 + t.mar_t;
        let t = put_text((&mut b, &mut next_b), t, y, free)?;
        if let Some(m) = mb.get_mut(k) {
            m.text = Some(t);
        }
    }
    for m in &mb {
        let (Some(NestFill::Item(o)), Some(n)) = (m.fill, b.nest.as_ref()) else { continue };
        let (Some(r0), Some(r1)) = (n.first(), n.get(m.last)) else { continue };
        let (y0, y1) = (r0.top + placed_band(&r0.row), r1.top + r1.row.height - r1.row.rc.as_ref().map_or(0.0, |(rc, _)| rc.band_bottom));
        let Some(ix) = b.items.side.iter().position(|s| s.obj == Some(o)) else { continue };
        if let Some(Item::Rect { y, h, .. }) = b.items.list.items.get_mut(ix) {
            (*y, *h) = (y0, jm::max(0.0, y1 - y0));
        }
    }
    a.merges = Some(ma).filter(|m| !m.is_empty());
    b.merges = Some(mb).filter(|m| !m.is_empty());
    Ok(Some((a, b)))
}

/// The content without the text of its merges and without the backgrounds that are items of it (and without the merges).
fn without_text(c: &CellContent, merges: &[NestMerge]) -> LResult<CellContent> {
    let texts = || merges.iter().filter_map(|m| m.text.as_ref());
    let fills = merges.iter().filter_map(|m| match m.fill {
        Some(NestFill::Item(o)) => Some(o),
        _ => None,
    });
    let items: rustc_hash::FxHashSet<ObjId> = texts().flat_map(|t| t.items.iter().copied()).chain(fills).collect();
    let lines: rustc_hash::FxHashSet<ObjId> = texts().flat_map(|t| t.lines.iter().copied()).collect();
    // (its objects are copied once, below)
    let mut out = CellContent {
        height: c.height,
        keep_next: c.keep_next,
        first_keep_next: c.first_keep_next,
        paras: c.paras.clone(),
        nest: c.nest.clone(),
        align_h: c.align_h,
        shape: c.shape,
        ..CellContent::default()
    };
    for i in 0..c.items.len() {
        if !c.items.side.get(i).and_then(|s| s.obj).is_some_and(|o| items.contains(&o)) {
            out.items.push_same(&c.items, i)?;
        }
    }
    out.lines = c.lines.iter().filter(|l| !l.obj.is_some_and(|o| lines.contains(&o))).cloned().collect();
    Ok(out)
}

/// The background of the merge `m` of `src`, which is whole in `to`: an item of the content goes with it, `dy` lower.
fn own_fill(to: (&mut CellContent, &mut u32), src: &CellContent, m: &NestMerge, dy: f64) -> LResult<Option<NestFill>> {
    let (Some(NestFill::Item(_)), Some((ix, _))) = (m.fill, fill_item(src, m)) else { return Ok(m.fill) };
    let mut one = PassItems::new();
    super::push_moved(&mut one, &src.items, ix, dy)?;
    Ok(Some(NestFill::Item(first_item(to, &one)?)))
}

/// The background of the merge in `a`: its index, and the rectangle.
fn fill_item(a: &CellContent, m: &NestMerge) -> Option<(usize, Item)> {
    let o = match m.fill? {
        NestFill::Item(o) => o,
        NestFill::Row(k) => {
            let n = a.nest.as_ref()?.get(m.first)?;
            let f = n.row.merge_fills.as_ref()?.get(k)?;
            // (the items of the content are those of the row, in the same order)
            *n.items.get(n.row.items.side.iter().position(|s| s.obj == Some(f.item))?)?
        }
    };
    let ix = a.items.side.iter().position(|s| s.obj == Some(o))?;
    Some((ix, a.items.list.items.get(ix)?.clone()))
}

/// Where the objects of a content are, by their names.
struct Places {
    items: Vec<(ObjId, usize)>,
    lines: Vec<(ObjId, usize)>,
}

impl Places {
    fn of(c: &CellContent) -> Places {
        let mut items: Vec<_> = c.items.side.iter().enumerate().filter_map(|(i, s)| Some((s.obj?, i))).collect();
        let mut lines: Vec<_> = c.lines.iter().enumerate().filter_map(|(i, l)| Some((l.obj?, i))).collect();
        items.sort_unstable();
        lines.sort_unstable();
        Places { items, lines }
    }

    /// The places of `names` in `all`, from the first one.
    fn find(all: &[(ObjId, usize)], names: &[ObjId]) -> Vec<usize> {
        let of = |o: ObjId| all.get(all.partition_point(|p| p.0 < o)..).unwrap_or(&[]).iter().take_while(move |p| p.0 == o).map(|p| p.1);
        let mut at: Vec<usize> = names.iter().flat_map(|&o| of(o)).collect();
        at.sort_unstable();
        at.dedup();
        at
    }
}

/// The objects of the text `t` of `src` go to `to`, `dy` lower; answers it with their names there (the ones they had may be
/// others' by now). `next`: the first name that is free in `to`.
fn move_text((to, next): (&mut CellContent, &mut u32), (src, places): (&CellContent, &Places), t: &NestText, dy: f64) -> LResult<NestText> {
    let mut out = NestText { items: Vec::with_capacity(t.items.len()), lines: Vec::with_capacity(t.lines.len()), ..t.clone() };
    for i in Places::find(&places.items, &t.items) {
        to.items.push_shifted(&src.items, i, dy, 0.0)?;
        let o = fresh(next);
        if let Some(s) = to.items.side.last_mut() {
            s.obj = Some(o);
        }
        out.items.push(o);
    }
    for l in Places::find(&places.lines, &t.lines).into_iter().filter_map(|i| src.lines.get(i)) {
        let o = fresh(next);
        to.lines.push(PassLine { obj: Some(o), ..l.shifted(dy) });
        out.lines.push(o);
    }
    Ok(out)
}

/// Paints the text `t` at `y` with `free` room under it; answers it with its objects.
fn put_text((to, next): (&mut CellContent, &mut u32), mut t: NestText, y: f64, free: f64) -> LResult<NestText> {
    let y = y + match t.v_align.as_deref() {
        Some("center") => free / 2.0,
        Some("bottom") => free,
        _ => 0.0,
    };
    let content = Arc::clone(&t.content);
    for i in 0..content.items.len() {
        to.items.push_shifted(&content.items, i, y, 0.0)?;
        let o = fresh(next);
        if let Some(s) = to.items.side.last_mut() {
            s.obj = Some(o);
        }
        t.items.push(o);
    }
    for l in &content.lines {
        let o = fresh(next);
        to.lines.push(PassLine { obj: Some(o), ..l.shifted(y) });
        t.lines.push(o);
    }
    Ok(t)
}

fn one_item(it: &Item) -> PassItems {
    let mut one = PassItems::new();
    one.list.push_plain(it.clone());
    one.side.push(crate::items::ItemSide::default());
    one
}

/// Puts the item of `one` before those of the content.
fn first_item((to, next): (&mut CellContent, &mut u32), one: &PassItems) -> LResult<ObjId> {
    let o = fresh(next);
    let mut items = PassItems::new();
    items.push_same(one, 0)?;
    if let Some(s) = items.side.last_mut() {
        s.obj = Some(o);
    }
    for i in 0..to.items.len() {
        items.push_same(&to.items, i)?;
    }
    to.items = items;
    Ok(o)
}

/// The nested row `k` as `row`: what is under it moves by what its height changes.
fn replace_row((c, next): (&mut CellContent, &mut u32), k: usize, row: RowLayout) -> LResult<()> {
    let Some(old) = c.nest.as_ref().and_then(|n| n.get(k)).cloned() else { return Ok(()) };
    let (end, more) = (old.top + old.row.height, row.height - old.row.height);
    let own: rustc_hash::FxHashSet<ObjId> = old.items.iter().copied().chain(old.lines.iter().map(|l| l.obj)).collect();
    let mut items = PassItems::new();
    let mut ids = Vec::new();
    let mut put = |items: &mut PassItems, next: &mut u32| -> LResult<()> {
        for src in [&row.items, &row.border_items] {
            for i in 0..src.len() {
                items.push_shifted(src, i, old.top, 0.0)?;
                let o = fresh(next);
                if let Some(s) = items.side.last_mut() {
                    s.obj = Some(o);
                }
                ids.push(o);
            }
        }
        Ok(())
    };
    let mut placed = false;
    for i in 0..c.items.len() {
        if c.items.side.get(i).and_then(|s| s.obj).is_some_and(|o| own.contains(&o)) {
            if !placed {
                put(&mut items, next)?;
                placed = true;
            }
            continue;
        }
        let below = c.items.list.items.get(i).is_some_and(|it| item_top(&c.items.list, it) >= end - 0.5);
        super::push_moved(&mut items, &c.items, i, if below { more } else { 0.0 })?;
    }
    if !placed {
        put(&mut items, next)?;
    }
    c.items = items;
    for l in &mut c.lines {
        if l.y >= end - 0.5 && !l.obj.is_some_and(|o| own.contains(&o)) {
            *l = super::moved_line(l, more);
        }
    }
    // (its lines stay where they are)
    let new = NestRow { top: old.top, row: Arc::new(row), items: ids.into(), lines: old.lines };
    for (i, n) in c.nest.iter_mut().flatten().enumerate() {
        if i == k {
            *n = new.clone();
        } else if n.top >= end - 0.5 {
            n.top += more;
        }
    }
    c.height += more;
    Ok(())
}
