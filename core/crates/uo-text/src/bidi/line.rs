//! The line step: L1 (separators and whitespace back to the paragraph level) and L2 (the visual order).

use std::ops::Range;

use super::{BidiClass, L1Rule, Level};

/// One entry of a line: a unit of the text, or a virtual control (`unit` with the high bit) of the paragraph's spans
/// and run isolates, which takes part in L1 and L2 like the control characters it stands for.
#[derive(Clone, Copy, Debug)]
pub(super) struct Entry {
    pub(super) unit: u32,
    pub(super) level: Level,
    pub(super) cls: BidiClass,
}

/// Whitespace for L1: WS, the isolate controls and what X9 removed (embeddings, overrides, PDF, BN).
fn whitespace_like(c: BidiClass) -> bool {
    matches!(c, BidiClass::WS | BidiClass::FSI | BidiClass::LRI | BidiClass::RLI | BidiClass::PDI) || c.is_removed_by_x9()
}

/// L1 over one line: segment and paragraph separators and the whitespace before them go to the paragraph level; with
/// [`L1Rule::Uax9`] also the whitespace at the end of the line. The classes are the ones the rules left (a neutral
/// PowerPoint made strong is no longer whitespace).
pub(super) fn apply_l1(line: &mut [Entry], para: Level, rule: L1Rule) {
    let ws = |line: &[Entry], j: usize| line.get(j).is_some_and(|e| whitespace_like(e.cls));
    for i in 0..line.len() {
        if !line.get(i).is_some_and(|e| matches!(e.cls, BidiClass::S | BidiClass::B)) {
            continue;
        }
        if let Some(e) = line.get_mut(i) {
            e.level = para;
        }
        let mut j = i;
        while j > 0 && ws(line, j - 1) {
            j -= 1;
            if let Some(e) = line.get_mut(j) {
                e.level = para;
            }
        }
    }
    if rule == L1Rule::Uax9 {
        let mut j = line.len();
        while j > 0 && ws(line, j - 1) {
            j -= 1;
            if let Some(e) = line.get_mut(j) {
                e.level = para;
            }
        }
    }
}

/// L2 over `n` entries whose levels `level(k)` gives: `out[v]` is the entry drawn at visual position `v`. From the
/// highest level down to the lowest odd one, every maximal sequence at that level or above is reversed: at most 126
/// passes over the line.
pub(super) fn reorder(n: usize, level: impl Fn(usize) -> u8, out: &mut Vec<u32>) {
    out.clear();
    out.extend((0..n).filter_map(|i| u32::try_from(i).ok()));
    let max = (0..n).map(&level).max().unwrap_or(0);
    let Some(min_odd) = (0..n).map(&level).filter(|l| l & 1 == 1).min() else { return };
    let at = |out: &[u32], k: usize| out.get(k).and_then(|&i| usize::try_from(i).ok()).map_or(0, &level);
    for lv in (min_odd..=max).rev() {
        let mut i = 0;
        while i < out.len() {
            if at(out, i) < lv {
                i += 1;
                continue;
            }
            let mut j = i;
            while j < out.len() && at(out, j) >= lv {
                j += 1;
            }
            if let Some(s) = out.get_mut(i..j) {
                s.reverse();
            }
            i = j;
        }
    }
}

/// A maximal run of one level in a line, in the caller's units.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct VisualRun {
    /// The units, in logical order (drawn reversed when `level` is odd).
    pub range: Range<u32>,
    /// The level.
    pub level: Level,
}

/// L2 over a level array (UAX #9 exactly): the runs of a line, whose first level is unit `line_start`, in visual order
/// left to right. A paragraph whose runs or spans opened isolates orders its lines with [`super::line_visual_runs`].
pub fn visual_runs(levels: &[Level], line_start: u32, out: &mut Vec<VisualRun>) {
    out.clear();
    let mut start = 0usize;
    for i in 1..=levels.len() {
        if i == levels.len() || levels.get(i) != levels.get(start) {
            let (Ok(a), Ok(b)) = (u32::try_from(start), u32::try_from(i)) else { break };
            let level = levels.get(start).copied().unwrap_or_default();
            out.push(VisualRun { range: line_start.saturating_add(a)..line_start.saturating_add(b), level });
            start = i;
        }
    }
    let Some(max) = out.iter().map(|r| r.level.0).max() else { return };
    let Some(min_odd) = out.iter().map(|r| r.level.0).filter(|l| l & 1 == 1).min() else { return };
    for level in (min_odd..=max).rev() {
        let mut i = 0;
        while i < out.len() {
            if out.get(i).is_some_and(|r| r.level.0 >= level) {
                let mut j = i;
                while out.get(j).is_some_and(|r| r.level.0 >= level) {
                    j += 1;
                }
                if let Some(s) = out.get_mut(i..j) {
                    s.reverse();
                }
                i = j;
            } else {
                i += 1;
            }
        }
    }
}

/// L2 over a level array as an index map: `out[v]` is the index into `levels` of the unit drawn at visual position
/// `v`, left to right. Every unit is reversed on its own, as L2 reverses characters: the two units of a surrogate pair at
/// an odd level come out reversed, like the rest of the run. A paragraph whose runs or spans opened isolates orders its
/// lines with [`super::line_visual_to_logical`].
pub fn visual_to_logical(levels: &[Level], out: &mut Vec<u32>) {
    reorder(levels.len(), |k| levels.get(k).map_or(0, |l| l.0), out);
}
