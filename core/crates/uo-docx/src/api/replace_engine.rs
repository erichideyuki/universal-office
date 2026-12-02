//! S7, the linear replace (gate answer of 2026-12-02, "Linear + Teto"; record `uo-docx-d3.md` §9
//! "S7 as built — linear replace and the edit cap").
//!
//! The 0.9 path ([`ParagraphText::replace`], [`ParagraphText::replace_with_element`]) applies the
//! occurrences of a paragraph one by one from the right: each one reads and rewrites the whole
//! `w:t` it starts in, scans every `w:t` of the paragraph for the touched ones, and (for an
//! element) rebuilds the paragraph text and inserts two runs into the run's container — work
//! proportional to the paragraph for each occurrence. This module gives the SAME tree with work
//! proportional to the paragraph plus the occurrences:
//!
//! - the touched `w:t` of an occurrence are found by binary search over the segment offsets;
//! - a `w:t` whose text has none of the characters the 0.9 step treats specially (tab, line
//!   breaks, the characters `remove_invalid_chars` drops), in a call whose replacement has no
//!   tab or line break, is "virtual": its successive values are kept as pieces (original slices
//!   and the replacement) with a summary of each value (first and last unit, two spaces in a
//!   row), so the `xml:space="preserve"` the 0.9 step adds when ANY intermediate value needs it
//!   is decided in O(1) per occurrence, and the final text is written once;
//! - any other `w:t` takes the 0.9 step itself, on the live tree (its cost is that of its run);
//! - the runs an element occurrence inserts after its run, the runs left empty and the `w:t`
//!   emptied are applied once per container at the end ([`Dom::rebuild_children`]), which is what
//!   the one-by-one insertions and removals give.
//!
//! The rare paragraphs where the exact 0.9 result depends on something else (an occurrence that
//! touches no `w:t`; an element occurrence in a paragraph whose text and extra text use every
//! private-use character the 0.9 path picks its marker from) take the 0.9 path unchanged.

use std::collections::{HashMap, HashSet};

use super::cancel::Cancel;
use super::dom::{Dom, NS_MC, NS_NONE, NodeId, n};
use super::error::{ApiError, Result};
use super::net;
use super::ooxml;
use super::paragraph_text::{self as pt, ParagraphText, Segment, clamp_i, i64_of};

const SPACE: u16 = 0x20;
/// The private-use range the 0.9 path takes its marker from ([`ParagraphText::replace_with_element`]).
const PUA: std::ops::RangeInclusive<u16> = 0xE000..=0xF8FF;

/// The run-content characters: a value holding one becomes `w:t`/`w:tab`/`w:br` nodes.
fn is_run_content(u: u16) -> bool {
    matches!(u, 0x09 | 0x0A | 0x0D | 0x0B)
}

/// A unit the 0.9 step does not keep as it is in a `w:t` value (run content or an invalid XML
/// character `remove_invalid_chars` drops).
fn is_special(u: u16) -> bool {
    u < 0x20 || u == 0xFFFE || u == 0xFFFF
}

/// What `SetText` looks at in a value: its length, first and last unit, two spaces in a row.
#[derive(Debug, Clone, Copy, Default)]
struct Sum {
    len: usize,
    first: u16,
    last: u16,
    double: bool,
}

impl Sum {
    fn of(u: &[u16]) -> Sum {
        match (u.first(), u.last()) {
            (Some(&first), Some(&last)) => Sum { len: u.len(), first, last, double: u.windows(2).any(|w| w == [SPACE, SPACE]) },
            _ => Sum::default(),
        }
    }

    /// The summary of `self` followed by `b`.
    fn then(self, b: Sum) -> Sum {
        if self.len == 0 {
            return b;
        }
        if b.len == 0 {
            return self;
        }
        Sum {
            len: self.len + b.len,
            first: self.first,
            last: b.last,
            double: self.double || b.double || (self.last == SPACE && b.first == SPACE),
        }
    }

    /// `SetText` adds `xml:space="preserve"`: white space at an edge or two spaces in a row.
    fn needs_preserve(self) -> bool {
        self.len > 0 && (net::is_white_space(self.first) || net::is_white_space(self.last) || self.double)
    }
}

/// A piece of a virtual value: a slice of the paragraph text or the replacement.
#[derive(Debug, Clone, Copy)]
enum Piece {
    Text(usize, usize),
    Repl,
}

/// A virtual `w:t`: its value is `text[lo..x]` followed by `tail` (kept in reverse: pieces are
/// put in front).
#[derive(Debug, Clone, Default)]
struct Virtual {
    used: bool,
    lo: usize,
    x: usize,
    tail: Vec<Piece>,
    tail_sum: Sum,
    preserve: bool,
    removed: bool,
}

/// What an occurrence is replaced by.
pub(crate) enum With<'a> {
    /// a text (the C# `Replace`)
    Text(&'a str),
    /// an element of paragraph content, from a copy of the first run's `w:rPr` (C#
    /// `ReplaceWithElement`); `extra` is the text the element adds to the paragraph text
    Element { extra: &'a str, create: &'a mut dyn FnMut(&mut Dom, Option<NodeId>) -> NodeId },
}

/// Replaces the occurrences `matches` (left to right, without overlap, found in `text`, which is
/// the paragraph as it is now) as the 0.9 path applied from the right does, in linear work.
pub(crate) fn replace_all(dom: &mut Dom, text: &ParagraphText, matches: &[(usize, usize)], with: With, cancel: Cancel) -> Result<()> {
    if matches.is_empty() {
        return Ok(());
    }
    let segs: Vec<Segment> = text.segments.iter().copied().filter(|s| s.len > 0).collect();
    let mut spans = Vec::with_capacity(matches.len());
    for &(s, l) in matches {
        match touched(&segs, s, s + l) {
            Some(fl) => spans.push(fl),
            // an occurrence over no `w:t`: the 0.9 path decides where it goes
            None => return replace_09(dom, text, matches, with, cancel),
        }
    }
    let extra = match &with {
        With::Text(_) => None,
        With::Element { extra, .. } => Some(*extra),
    };
    let marker = match extra.map(|e| free_marker(&text.text, e)) {
        None => None,
        Some(Some(m)) => Some(m),
        // every marker candidate in use: the 0.9 path fails (or picks) as it did
        Some(None) => return replace_09(dom, text, matches, with, cancel),
    };
    let repl_units: Vec<u16> = match (&with, marker) {
        (With::Text(r), _) => net::units(&ooxml::remove_invalid_chars(r)),
        (_, Some(m)) => vec![m],
        (_, None) => Vec::new(),
    };
    let repl_raw: String = match (&with, marker) {
        (With::Text(r), _) => (*r).to_owned(),
        (_, Some(m)) => net::from_units(&[m]),
        (_, None) => String::new(),
    };
    let repl_dirty = repl_raw.encode_utf16().any(is_run_content);
    let mut first_of = vec![false; segs.len()];
    for &(f, _) in &spans {
        if let Some(b) = first_of.get_mut(f) {
            *b = true;
        }
    }
    let real: Vec<bool> = segs
        .iter()
        .zip(&first_of)
        .map(|(s, &first)| {
            let units = text.text.get(s.start..s.start + s.len).unwrap_or(&[]);
            units.iter().any(|&u| is_special(u)) || (repl_dirty && first)
        })
        .collect();
    let mut eng = Engine {
        text: &text.text,
        double: double_prefix(&text.text),
        segs,
        real,
        v: Vec::new(),
        repl_sum: Sum::of(&repl_units),
        repl_units,
        repl_raw,
        marker,
        subs: HashMap::new(),
        shifted_from: None,
        removed: HashSet::new(),
        run_checks: Vec::new(),
        inserts: HashMap::new(),
    };
    eng.v = vec![Virtual::default(); eng.segs.len()];
    let mut create = match with {
        With::Element { create, .. } => Some(create),
        With::Text(_) => None,
    };
    let mut result = Ok(());
    for (k, &(s, l)) in matches.iter().enumerate().rev() {
        if let Err(e) = cancel.check() {
            result = Err(e);
            break;
        }
        let Some(&(f, last)) = spans.get(k) else { continue };
        // text: the 0.9 path keeps the segments found at the start; element: it builds the paragraph
        // text again for each occurrence, so the `w:t` an earlier occurrence changed count as they are now
        let touches = match create {
            None => eng.stale_touches(f, last),
            Some(_) => eng.fresh_touches(f, last, s, s + l),
        };
        // past a `w:t` that came out shorter than its text was (a CR LF pair turned into one `w:br`, an invalid
        // character dropped), the 0.9 positions no longer meet the text where they did: the 0.9 way from there
        if touches.is_empty() || (create.is_some() && eng.shifted_from.is_some_and(|p| s + l > p)) {
            // nothing touched as the tree is now: the rest goes the 0.9 way from the tree as it is
            eng.flush(dom);
            return match create {
                Some(c) => replace_09_elements(dom, text.paragraph, matches.get(..=k).unwrap_or(&[]), c, cancel),
                None => Ok(()),
            };
        }
        let step = eng.text_step(dom, &touches, s, s + l).and_then(|parts| match create.as_deref_mut() {
            Some(c) => eng.element_step(dom, touches.first().copied(), s, parts, c),
            None => Ok(()),
        });
        if let Err(e) = step {
            result = Err(e);
            break;
        }
    }
    // a cancelled call is rolled back whole; any other failure keeps what was done, as the 0.9 path
    if !matches!(&result, Err(e) if e.kind == super::error::ErrorKind::Cancelled) {
        eng.flush(dom);
    }
    result
}

/// The 0.9 path, occurrence by occurrence from the right.
fn replace_09(dom: &mut Dom, text: &ParagraphText, matches: &[(usize, usize)], with: With, cancel: Cancel) -> Result<()> {
    match with {
        With::Text(r) => {
            for &(s, l) in matches.iter().rev() {
                cancel.check()?;
                text.replace(dom, s, l, r)?;
            }
        }
        With::Element { create, .. } => replace_09_elements(dom, text.paragraph, matches, create, cancel)?,
    }
    Ok(())
}

/// The 0.9 element path from the tree as it is: each occurrence on the paragraph built again.
fn replace_09_elements(
    dom: &mut Dom,
    paragraph: NodeId,
    matches: &[(usize, usize)],
    create: &mut dyn FnMut(&mut Dom, Option<NodeId>) -> NodeId,
    cancel: Cancel,
) -> Result<()> {
    for &(s, l) in matches.iter().rev() {
        cancel.check()?;
        ParagraphText::build_with_cancel(dom, paragraph, cancel)?.replace_with_element_cancel(dom, s, l, &mut *create, cancel)?;
    }
    Ok(())
}

/// A `w:t` an occurrence touches: its segment (as the 0.9 step sees it) and whether it is virtual.
#[derive(Debug, Clone, Copy)]
struct Touch {
    idx: usize,
    seg: Segment,
    real: bool,
}

/// The first and last non-empty segment overlapping `[start, end)` (the 0.9 `touched` list).
fn touched(segs: &[Segment], start: usize, end: usize) -> Option<(usize, usize)> {
    let f = segs.partition_point(|s| s.start + s.len <= start);
    let l = segs.partition_point(|s| s.start < end);
    (f < l).then(|| (f, l - 1))
}

/// A private-use unit absent from the paragraph text and the element's text (the 0.9 path picks
/// one per occurrence; the choice never reaches the output), or `None` when all are in use.
fn free_marker(text: &[u16], extra: &str) -> Option<u16> {
    let in_pua = |u: &u16| PUA.contains(u);
    if !text.iter().any(in_pua) && !extra.encode_utf16().any(|u| in_pua(&u)) {
        return Some(*PUA.end());
    }
    let mut used = vec![false; PUA.len()];
    for u in text.iter().copied().chain(extra.encode_utf16()).filter(|u| in_pua(u)) {
        if let Some(b) = used.get_mut(usize::from(u - PUA.start())) {
            *b = true;
        }
    }
    PUA.rev().find(|&u| !used.get(usize::from(u - PUA.start())).copied().unwrap_or(true))
}

/// `d[i]` = how many `q < i` start two spaces in a row (`text[q..q + 2] == "  "`).
fn double_prefix(text: &[u16]) -> Vec<u32> {
    let mut d = Vec::with_capacity(text.len() + 1);
    let mut acc = 0u32;
    d.push(0);
    for (i, &u) in text.iter().enumerate() {
        if u == SPACE && text.get(i + 1) == Some(&SPACE) {
            acc = acc.saturating_add(1);
        }
        d.push(acc);
    }
    d
}

struct Engine<'p> {
    text: &'p [u16],
    double: Vec<u32>,
    segs: Vec<Segment>,
    real: Vec<bool>,
    v: Vec<Virtual>,
    /// the replacement as written into a virtual value (invalid characters removed) and its summary
    repl_units: Vec<u16>,
    repl_sum: Sum,
    /// the replacement as the 0.9 step receives it
    repl_raw: String,
    /// the element mode's marker
    marker: Option<u16>,
    /// element mode: the segments a non-virtual `w:t` has become after an occurrence changed it
    /// (what is left of it before the element), as a new paragraph text sees them
    subs: HashMap<usize, Vec<Segment>>,
    /// element mode: where the paragraph text as it is now stops lining up with the positions of the start
    shifted_from: Option<usize>,
    /// virtual `w:t` emptied: detached at the end
    removed: HashSet<NodeId>,
    /// the runs the 0.9 path passes to `remove_if_empty`
    run_checks: Vec<NodeId>,
    /// run → the nodes inserted right after it, in reverse order
    inserts: HashMap<NodeId, Vec<NodeId>>,
}

impl Engine<'_> {
    /// The summary of `text[x..y]`.
    fn slice_sum(&self, x: usize, y: usize) -> Sum {
        if y <= x {
            return Sum::default();
        }
        let get = |i: usize| self.text.get(i).copied().unwrap_or(0);
        let d = |i: usize| self.double.get(i).copied().unwrap_or(0);
        Sum { len: y - x, first: get(x), last: get(y - 1), double: y - x >= 2 && d(y - 1) > d(x) }
    }

    /// The virtual state of segment `i`, set up on first use.
    fn virt(&mut self, i: usize) -> Option<&mut Virtual> {
        let s = self.segs.get(i).copied()?;
        let v = self.v.get_mut(i)?;
        if !v.used {
            *v = Virtual { used: true, lo: s.start, x: s.start + s.len, ..Virtual::default() };
        }
        Some(v)
    }

    fn mark_removed(&mut self, dom: &Dom, i: usize) {
        let Some(s) = self.segs.get(i).copied() else { return };
        if let Some(v) = self.v.get_mut(i) {
            v.removed = true;
        }
        self.removed.insert(s.t);
        if let Some(r) = dom.parent(s.t) {
            self.run_checks.push(r);
        }
    }

    /// The segments of the start, `f..=l` (text: the 0.9 path keeps them for every occurrence).
    fn stale_touches(&self, f: usize, l: usize) -> Vec<Touch> {
        (f..=l)
            .filter_map(|idx| Some(Touch { idx, seg: *self.segs.get(idx)?, real: self.real.get(idx).copied().unwrap_or(true) }))
            .collect()
    }

    /// The non-empty segments overlapping `[start, end)` in the paragraph text as it is now (element:
    /// the 0.9 path builds it again for each occurrence). A `w:t` only ever shrinks to a prefix of
    /// what it was, so they are among the segments `f..=l` of the start or what those became.
    fn fresh_touches(&self, f: usize, l: usize, start: usize, end: usize) -> Vec<Touch> {
        let overlaps = |s: &Segment| s.len > 0 && s.start < end && s.start + s.len > start;
        let mut out = Vec::new();
        for idx in f..=l {
            let Some(&seg) = self.segs.get(idx) else { continue };
            if self.real.get(idx).copied().unwrap_or(true) {
                match self.subs.get(&idx) {
                    Some(subs) => out.extend(subs.iter().filter(|s| overlaps(s)).map(|&s| Touch { idx, seg: s, real: true })),
                    None => out.push(Touch { idx, seg, real: true }),
                }
                continue;
            }
            let now = match self.v.get(idx) {
                Some(v) if v.used && v.removed => continue,
                Some(v) if v.used => Segment { len: v.x.saturating_sub(seg.start), ..seg },
                _ => seg,
            };
            if overlaps(&now) {
                out.push(Touch { idx, seg: now, real: false });
            }
        }
        out
    }

    /// The text step of one occurrence (the 0.9 `replace` with the replacement, or with the marker
    /// for an element): the first touched `w:t` gets prefix + replacement (+ suffix when it is
    /// the only one), the middle ones are emptied, the last keeps what follows the occurrence.
    /// Returns the run-content nodes that replaced the first `w:t`, if it was replaced.
    fn text_step(&mut self, dom: &mut Dom, touches: &[Touch], start: usize, end: usize) -> Result<Option<Vec<NodeId>>> {
        let Some(&first) = touches.first() else { return Ok(None) };
        let single = touches.len() == 1;
        let parts = if first.real {
            self.real_first(dom, first.seg, start, end, single)?
        } else {
            self.virtual_first(dom, first.idx, start, end, single);
            None
        };
        let last = touches.len() - 1;
        for (k, t) in touches.iter().enumerate().skip(1) {
            if k < last {
                if t.real {
                    self.real_set_text(dom, t.seg.t, "")?;
                } else {
                    self.mark_removed(dom, t.idx);
                }
            } else if t.real {
                let value = net::units(&dom.value(t.seg.t));
                let cut = clamp_i(i64_of(end) - i64_of(t.seg.start), 0, value.len());
                self.real_set_text(dom, t.seg.t, &net::from_units(value.get(cut..).unwrap_or(&[])))?;
            } else {
                self.virtual_rest(dom, t.idx, end);
            }
        }
        Ok(parts)
    }

    fn virtual_first(&mut self, dom: &Dom, i: usize, start: usize, end: usize, single: bool) {
        let repl_sum = self.repl_sum;
        let repl_empty = self.repl_units.is_empty();
        let Some(x) = self.virt(i).map(|v| v.x) else { return };
        let mid = self.slice_sum(end, x);
        let Some(lo) = self.v.get(i).map(|v| v.lo) else { return };
        let head = self.slice_sum(lo, start);
        let Some(v) = self.v.get_mut(i) else { return };
        if single {
            if end < x {
                v.tail.push(Piece::Text(end, x));
            }
            v.tail_sum = repl_sum.then(mid.then(v.tail_sum));
        } else {
            v.tail.clear();
            v.tail_sum = repl_sum;
        }
        if !repl_empty {
            v.tail.push(Piece::Repl);
        }
        v.x = start;
        let value = head.then(v.tail_sum);
        self.set_virtual(dom, i, value);
    }

    fn virtual_rest(&mut self, dom: &Dom, i: usize, end: usize) {
        let Some(x) = self.virt(i).map(|v| v.x) else { return };
        let head = self.slice_sum(end, x);
        let Some(v) = self.v.get_mut(i) else { return };
        v.lo = end.min(x);
        let value = head.then(v.tail_sum);
        self.set_virtual(dom, i, value);
    }

    /// `SetText` of a virtual value with this summary: empty removes the `w:t` (and checks its
    /// run), otherwise the value may ask for `xml:space="preserve"`.
    fn set_virtual(&mut self, dom: &Dom, i: usize, value: Sum) {
        if value.len == 0 {
            self.mark_removed(dom, i);
        } else if value.needs_preserve()
            && let Some(v) = self.v.get_mut(i)
        {
            v.preserve = true;
        }
    }

    /// The 0.9 first-segment step on the live tree; the run-content nodes when they replace the `w:t`.
    fn real_first(&mut self, dom: &mut Dom, first: Segment, start: usize, end: usize, single: bool) -> Result<Option<Vec<NodeId>>> {
        let first_text = net::units(&dom.value(first.t));
        let local_start = start.saturating_sub(first.start).min(first_text.len());
        let local_start = if start < first.start { 0 } else { local_start };
        let suffix: &[u16] = if single {
            let cut = clamp_i(i64_of(end) - i64_of(first.start), local_start, first_text.len());
            first_text.get(cut..).unwrap_or(&[])
        } else {
            &[]
        };
        let prefix = first_text.get(..local_start).unwrap_or(&[]);
        let full = format!("{}{}{}", net::from_units(prefix), self.repl_raw, net::from_units(suffix));
        if !full.contains(['\t', '\n', '\r', '\u{B}']) {
            self.real_set_text(dom, first.t, &ooxml::remove_invalid_chars(&full))?;
            return Ok(None);
        }
        let parts = ooxml::run_content(dom, &full);
        Ok(Some(dom.replace_with(first.t, &parts)?))
    }

    /// The 0.9 `SetText` on the live tree; the emptied run is checked at the end.
    fn real_set_text(&mut self, dom: &mut Dom, t: NodeId, value: &str) -> Result<()> {
        if value.is_empty() {
            let run = dom.parent(t);
            dom.remove(t)?;
            if let Some(r) = run {
                self.run_checks.push(r);
            }
            return Ok(());
        }
        dom.set_value(t, value);
        if net::trim(value).len() != value.len() || value.contains("  ") {
            dom.set_attr(t, n::xml_space, Some("preserve"));
        }
        Ok(())
    }

    /// The element step of one occurrence (after its text step put the marker in): the run
    /// holding the marker is split around it (`split_run` twice) and the marker's run becomes
    /// the element.
    fn element_step(
        &mut self,
        dom: &mut Dom,
        first: Option<Touch>,
        start: usize,
        parts: Option<Vec<NodeId>>,
        create: &mut dyn FnMut(&mut Dom, Option<NodeId>) -> NodeId,
    ) -> Result<()> {
        let Some(first) = first else { return Ok(()) };
        if first.real {
            return self.real_element(dom, first, start, parts, create);
        }
        let (f, seg) = (first.idx, first.seg);
        // the virtual value is text[lo..start] + marker + rest
        let rest: Vec<u16> = {
            let Some(v) = self.v.get(f) else { return Ok(()) };
            let mut out = Vec::new();
            // the last piece (in front) is the marker
            for p in v.tail.iter().rev().skip(1) {
                match *p {
                    Piece::Text(a, b) => out.extend_from_slice(self.text.get(a..b).unwrap_or(&[])),
                    Piece::Repl => out.extend_from_slice(&self.repl_units),
                }
            }
            out
        };
        let Some(lo) = self.v.get(f).map(|v| v.lo) else { return Ok(()) };
        let head = self.slice_sum(lo, start);
        let marker_sum = self.repl_sum;
        let run = dom.parent(seg.t).ok_or_else(|| ApiError::invalid_operation("the text has no run"))?;
        let tail = self.split_tail(dom, run, seg.t, &net::from_units(&rest));
        let remove = start == lo;
        if let Some(v) = self.v.get_mut(f) {
            // split 1 leaves prefix + marker, split 2 the prefix (or removes the `w:t`)
            if head.then(marker_sum).needs_preserve() || (!remove && head.needs_preserve()) {
                v.preserve = true;
            }
            v.x = start;
            v.tail.clear();
            v.tail_sum = Sum::default();
        }
        if remove {
            // `split_run` removes the `w:t` (no `SetText`, no run check)
            if let Some(v) = self.v.get_mut(f) {
                v.removed = true;
            }
            self.removed.insert(seg.t);
        }
        self.finish_element(dom, run, tail, create);
        Ok(())
    }

    /// [`Engine::element_step`] on the live tree: the marker is in the `w:t` or in one of the
    /// run-content nodes that replaced it; afterwards the segment is what is left before the element.
    fn real_element(
        &mut self,
        dom: &mut Dom,
        first: Touch,
        start: usize,
        parts: Option<Vec<NodeId>>,
        create: &mut dyn FnMut(&mut Dom, Option<NodeId>) -> NodeId,
    ) -> Result<()> {
        let Some(marker) = self.marker else { return Ok(()) };
        let holds = |dom: &Dom, t: NodeId| dom.is(t, n::t) && dom.parent(t).is_some() && dom.value(t).encode_utf16().any(|u| u == marker);
        let nodes = parts.unwrap_or_else(|| vec![first.seg.t]);
        let found = nodes.iter().position(|&t| holds(dom, t)).and_then(|k| Some((k, *nodes.get(k)?)));
        let (at, t) = found.ok_or_else(|| ApiError::invalid_operation("Sequence contains no matching element"))?;
        let run = dom.parent(t).ok_or_else(|| ApiError::invalid_operation("the text has no run"))?;
        let value = net::units(&dom.value(t));
        let local = value.iter().position(|&u| u == marker).unwrap_or(0);
        let tail = self.split_tail(dom, run, t, &net::from_units(value.get(local + 1..).unwrap_or(&[])));
        self.real_set_text(dom, t, &net::from_units(value.get(..local + 1).unwrap_or(&[])))?;
        let kept = if local == 0 {
            dom.remove(t)?;
            nodes.get(..at).unwrap_or(&[])
        } else {
            self.real_set_text(dom, t, &net::from_units(value.get(..local).unwrap_or(&[])))?;
            nodes.get(..=at).unwrap_or(&[])
        };
        // the segments as a new paragraph text sees them: those before this `w:t`, then what is left of it
        let mut subs: Vec<Segment> = match self.subs.remove(&first.idx) {
            Some(v) => v.into_iter().filter(|s| s.start < first.seg.start).collect(),
            None => Vec::new(),
        };
        let mut at_unit = first.seg.start;
        for &k in kept {
            let len = if dom.is(k, n::t) {
                dom.value(k).encode_utf16().count()
            } else {
                usize::from(dom.is_any(k, pt::SENTINEL_IN_RUN) || dom.ns_of(k) == NS_MC)
            };
            if dom.is(k, n::t) && len > 0 {
                subs.push(Segment { t: k, start: at_unit, len });
            }
            at_unit += len;
        }
        self.subs.insert(first.idx, subs);
        if at_unit != start {
            self.shifted_from = Some(self.shifted_from.map_or(first.seg.start, |p| p.min(first.seg.start)));
        }
        self.finish_element(dom, run, tail, create);
        Ok(())
    }

    /// `split_run(run, t, offset)`'s new run: the run's attributes, a copy of its `w:rPr`, a `w:t`
    /// with `rest` (when not empty), then the elements after `t` (the emptied `w:t` among them
    /// are dropped, as they were already gone).
    fn split_tail(&mut self, dom: &mut Dom, run: NodeId, t: NodeId, rest: &str) -> NodeId {
        let name = dom.name_of(run).unwrap_or(n::r);
        let tail = dom.new_element(name);
        for a in dom.attrs(run).to_vec() {
            dom.set_attr(tail, a.name, Some(&a.value));
        }
        if let Some(rpr) = dom.element(run, n::rPr) {
            let c = dom.deep_clone(rpr);
            dom.append(tail, c);
        }
        if !rest.is_empty() {
            let te = ooxml::t(dom, rest);
            dom.append(tail, te);
        }
        for e in dom.take_elements_after(t) {
            if !self.removed.contains(&e) {
                dom.append(tail, e);
            }
        }
        tail
    }

    /// The end of `replace_with_element`: the second split's run (the marker) becomes the
    /// element, made from a copy of the run's `w:rPr`; the tail goes when it holds only `w:rPr`;
    /// the run is checked at the end.
    fn finish_element(&mut self, dom: &mut Dom, run: NodeId, tail: NodeId, create: &mut dyn FnMut(&mut Dom, Option<NodeId>) -> NodeId) {
        let keep_tail = !(dom.is(tail, n::r) && dom.elements(tail).all(|e| dom.is(e, n::rPr)));
        let rpr = dom.element(run, n::rPr).map(|r| dom.deep_clone(r));
        let element = create(dom, rpr);
        let list = self.inserts.entry(run).or_default();
        if keep_tail {
            list.push(tail);
        }
        list.push(element);
        self.run_checks.push(run);
    }

    /// Writes the virtual values and applies the removals and insertions, one pass per container.
    fn flush(&mut self, dom: &mut Dom) {
        for (i, v) in self.v.iter().enumerate() {
            if !v.used || v.removed || self.real.get(i).copied().unwrap_or(true) {
                continue;
            }
            let Some(s) = self.segs.get(i) else { continue };
            let mut units: Vec<u16> = self.text.get(v.lo..v.x).unwrap_or(&[]).to_vec();
            for p in v.tail.iter().rev() {
                match *p {
                    Piece::Text(a, b) => units.extend_from_slice(self.text.get(a..b).unwrap_or(&[])),
                    Piece::Repl => units.extend_from_slice(&self.repl_units),
                }
            }
            dom.set_value(s.t, &net::from_units(&units));
            if v.preserve {
                dom.set_attr(s.t, n::xml_space, Some("preserve"));
            }
        }
        let none = HashMap::new();
        let mut parents: Vec<NodeId> = Vec::new();
        let mut seen = HashSet::new();
        for &t in &self.removed {
            if let Some(p) = dom.container(t)
                && seen.insert(p)
            {
                parents.push(p);
            }
        }
        for p in parents {
            dom.rebuild_children(p, &self.removed, &none);
        }
        let mut dropped = HashSet::new();
        for &r in &self.run_checks {
            if dom.is(r, n::r) && dom.parent(r).is_some() && dom.elements(r).all(|e| dom.is(e, n::rPr)) {
                dropped.insert(r);
            }
        }
        let inserts: HashMap<NodeId, Vec<NodeId>> =
            self.inserts.drain().map(|(k, mut v)| (k, std::mem::take(&mut v).into_iter().rev().collect())).collect();
        let mut containers: Vec<NodeId> = Vec::new();
        let mut seen = HashSet::new();
        for &r in dropped.iter().chain(inserts.keys()) {
            if let Some(c) = dom.container(r)
                && seen.insert(c)
            {
                containers.push(c);
            }
        }
        for c in containers {
            dom.rebuild_children(c, &dropped, &inserts);
        }
    }
}

// ─────────────────────────────── the edit cap (S7 "Teto") ───────────────────────────────

/// How much an edit adds to a part: elements and an estimate of the serialized bytes.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub(crate) struct Growth {
    pub elements: u64,
    pub bytes: u64,
}

impl Growth {
    pub(crate) fn add(&mut self, g: Growth) {
        self.elements = self.elements.saturating_add(g.elements);
        self.bytes = self.bytes.saturating_add(g.bytes);
    }

    pub(crate) fn times(self, k: usize) -> Growth {
        let k = u64::try_from(k).unwrap_or(u64::MAX);
        Growth { elements: self.elements.saturating_mul(k), bytes: self.bytes.saturating_mul(k) }
    }
}

/// Serialized bytes of text (UTF-8, with the escapes the writer uses for `&`, `<`, `>` and CR).
pub(crate) fn text_bytes(u: &[u16]) -> u64 {
    let mut b = 0u64;
    for &c in u {
        b += match c {
            0x26 => 5,
            0x3C | 0x3E => 4,
            0x0D => 5,
            0..=0x7F => 1,
            0x80..=0x7FF => 2,
            0xD800..=0xDFFF => 2,
            _ => 3,
        };
    }
    b
}

/// Elements and estimated serialized bytes of a subtree (a prefix of two characters is assumed
/// for a namespaced name).
pub(crate) fn subtree_size(dom: &Dom, node: NodeId) -> Growth {
    let qname = |name: super::dom::Name| -> u64 {
        let local = u64::try_from(dom.local(name).len()).unwrap_or(u64::MAX);
        if dom.name_ns(name) == NS_NONE { local } else { local + 2 }
    };
    let mut g = Growth::default();
    let mut stack = vec![node];
    while let Some(id) = stack.pop() {
        match dom.kind(id) {
            Some(super::dom::Kind::Element) => {
                g.elements += 1;
                let q = dom.name_of(id).map_or(1, qname);
                let kids = dom.children(id);
                g.bytes += if kids.is_empty() { q + 3 } else { 2 * q + 5 };
                for a in dom.attrs(id) {
                    g.bytes += qname(a.name) + 4 + text_bytes(&net::units(&a.value));
                }
                stack.extend(kids.iter().copied());
            }
            Some(_) => g.bytes += 7 + dom.text(id).map_or(0, |t| text_bytes(&net::units(t))),
            None => {}
        }
    }
    g
}

/// What one text occurrence adds: the replacement's bytes minus the occurrence's, an
/// `xml:space` attribute, and for a replacement with tabs or line breaks the `w:tab`/`w:br` and
/// `w:t` nodes it becomes.
pub(crate) fn text_growth(replacement: &[u16], occurrence: &[u16]) -> Growth {
    let breaks = u64::try_from(replacement.iter().filter(|&&u| is_run_content(u)).count()).unwrap_or(u64::MAX);
    let bytes = (text_bytes(replacement) + 22 + breaks.saturating_mul(44)).saturating_sub(text_bytes(occurrence));
    Growth { elements: breaks.saturating_mul(2), bytes }
}

/// What the element occurrences of a paragraph add: per occurrence the element (`one`), the
/// run that keeps the text after it, and two copies of the `w:rPr` of the run of the first `w:t`
/// it touches, minus the occurrence's text.
pub(crate) fn element_growth(
    dom: &Dom,
    text: &ParagraphText,
    matches: &[(usize, usize)],
    one: Growth,
    rpr_cache: &mut HashMap<NodeId, Growth>,
) -> Growth {
    let segs: Vec<Segment> = text.segments.iter().copied().filter(|s| s.len > 0).collect();
    let mut g = Growth::default();
    for &(s, l) in matches {
        let run = touched(&segs, s, s + l).and_then(|(f, _)| segs.get(f)).and_then(|seg| dom.parent(seg.t));
        let rpr = run
            .and_then(|r| dom.element(r, n::rPr))
            .map_or(Growth::default(), |r| *rpr_cache.entry(r).or_insert_with(|| subtree_size(dom, r)));
        // the element, the tail run with its `w:t` (≈ 30 bytes of tags), two `w:rPr`
        let occ = text_bytes(text.text.get(s..s + l).unwrap_or(&[]));
        let mut one_occ = one;
        one_occ.add(Growth { elements: 2, bytes: 40 });
        one_occ.add(rpr.times(2));
        one_occ.bytes = one_occ.bytes.saturating_sub(occ);
        g.add(one_occ);
    }
    g
}
