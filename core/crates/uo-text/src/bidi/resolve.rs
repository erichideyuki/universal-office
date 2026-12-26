//! UAX #9 over a class array, rules BD9, P2/P3 (for FSI), X1–X10, W1–W7, N0–N2 and I1–I2, with the rule choices of
//! [`BidiRules`] that live inside the resolution (N0's context). Iterative and linear: the explicit stack holds at most
//! `MAX_DEPTH + 2` entries, the bracket stack 63, an FSI looks only at its own isolate's characters (nested isolates
//! are jumped over through their matching PDI), and each bracket pair scans its content once (at most 63 pairs enclose
//! a position).

use super::{BidiClass, BidiRules, BracketRule, CLOSE, Dir, Level, RunModel};
use BidiClass::{AL, AN, B, BN, CS, EN, ES, ET, FSI, L, LRE, LRI, LRO, NSM, ON, PDF, PDI, R, RLE, RLI, RLO, S, WS};

/// No index.
const NONE: u32 = u32::MAX;
/// BD16's stack.
const MAX_BRACKETS: usize = 63;

/// One entry of the directional status stack (X1).
#[derive(Clone, Copy, Debug)]
struct Status {
    level: u8,
    /// `None`, or the class an override forces
    force: Option<BidiClass>,
    isolate: bool,
}

/// The buffers of one resolution, reused.
#[derive(Debug, Default)]
pub(super) struct Work {
    types: Vec<BidiClass>,
    /// BD9: for an isolate initiator its matching PDI, for a PDI its initiator, else NONE
    matching: Vec<u32>,
    open: Vec<u32>,
    stack: Vec<Status>,
    /// level runs (first, last) over the characters X9 keeps
    runs: Vec<(u32, u32)>,
    /// the characters of one isolating run sequence
    idx: Vec<u32>,
    brackets: Vec<(u32, u32)>,
    pairs: Vec<(u32, u32)>,
    /// [`super::RunModel::Language`]: the entries where a new island of the same level starts
    pub(super) islands: Vec<u32>,
}

impl Work {
    pub(super) fn shrink(&mut self) {
        super::shrink(&mut self.types);
        super::shrink(&mut self.matching);
        super::shrink(&mut self.open);
        super::shrink(&mut self.runs);
        super::shrink(&mut self.idx);
        super::shrink(&mut self.pairs);
        super::shrink(&mut self.islands);
    }
}

fn at<T: Copy>(v: &[T], i: u32) -> Option<T> {
    usize::try_from(i).ok().and_then(|i| v.get(i)).copied()
}

fn idx(i: usize) -> u32 {
    u32::try_from(i).unwrap_or(NONE)
}

/// P2/P3 over `cls[from..to]`: the first L, R or AL outside isolates (an isolate without its PDI runs to the end), up
/// to the first paragraph separator.
pub(super) fn first_strong(cls: &[BidiClass], from: usize, to: usize) -> Option<Dir> {
    let mut depth = 0usize;
    for &c in cls.get(from..to)? {
        match c {
            L if depth == 0 => return Some(Dir::Ltr),
            R | AL if depth == 0 => return Some(Dir::Rtl),
            LRI | RLI | FSI => depth += 1,
            PDI => depth = depth.saturating_sub(1),
            B => return None,
            _ => {}
        }
    }
    None
}

/// The direction of an FSI: P2/P3 over its isolate, nested isolates jumped through their matching PDI.
fn fsi_is_rtl(cls: &[BidiClass], matching: &[u32], i: usize) -> bool {
    let end = at(matching, idx(i)).filter(|&m| m != NONE).and_then(|m| usize::try_from(m).ok()).unwrap_or(cls.len());
    let mut j = i + 1;
    while j < end {
        match cls.get(j) {
            Some(L) => return false,
            Some(R | AL) => return true,
            Some(B) | None => return false,
            Some(LRI | RLI | FSI) => match at(matching, idx(j)) {
                Some(m) if m != NONE => j = usize::try_from(m).unwrap_or(end),
                _ => return false,
            },
            Some(_) => {}
        }
        j += 1;
    }
    false
}

/// Resolves the levels of `cls` (one per entry) in a paragraph of level `para`; `brk` is each entry's bracket key and
/// `langs` whether its run's language is right to left ([`super::RunModel::Language`]; empty with the other models).
pub(super) fn resolve(cls: &[BidiClass], brk: &[u32], langs: &[bool], para: u8, rules: &BidiRules, w: &mut Work, levels: &mut Vec<u8>) {
    let n = cls.len();
    w.islands.clear();
    levels.clear();
    levels.resize(n, para);
    w.types.clear();
    w.types.extend_from_slice(cls);
    if n == 0 {
        return;
    }
    matching_isolates(cls, w);
    explicit(cls, para, w, levels);
    level_runs(cls, levels, &mut w.runs);
    let runs = std::mem::take(&mut w.runs);
    let mut r = 0usize;
    while r < runs.len() {
        let Some(&(first, _)) = runs.get(r) else { break };
        let starts_sequence = at(cls, first) != Some(PDI) || at(&w.matching, first) == Some(NONE);
        if starts_sequence {
            isolating_run_sequence(cls, brk, langs, para, rules, &runs, r, w, levels);
        }
        r += 1;
    }
    w.runs = runs;
    // I1, I2 (after every sequence: sos and eos read the explicit levels)
    for ((&c, &ty), l) in cls.iter().zip(w.types.iter()).zip(levels.iter_mut()) {
        if c.is_removed_by_x9() {
            continue;
        }
        let up = match (*l & 1, ty) {
            (0, R) => 1,
            (0, AN | EN) => 2,
            (1, L | EN | AN) => 1,
            _ => 0,
        };
        *l = l.saturating_add(up);
    }
    // X9-removed characters take the level of the character before them (the paragraph level at the start)
    let mut prev = para;
    for (c, l) in cls.iter().zip(levels.iter_mut()) {
        if c.is_removed_by_x9() {
            *l = prev;
        }
        prev = *l;
    }
}

/// BD9: matching isolate initiators and PDIs (a paragraph separator ends every open isolate).
fn matching_isolates(cls: &[BidiClass], w: &mut Work) {
    w.matching.clear();
    w.matching.resize(cls.len(), NONE);
    w.open.clear();
    for (i, &c) in cls.iter().enumerate() {
        match c {
            LRI | RLI | FSI => w.open.push(idx(i)),
            PDI => {
                if let Some(o) = w.open.pop() {
                    if let Some(m) = usize::try_from(o).ok().and_then(|o| w.matching.get_mut(o)) {
                        *m = idx(i);
                    }
                    if let Some(m) = w.matching.get_mut(i) {
                        *m = o;
                    }
                }
            }
            B => w.open.clear(),
            _ => {}
        }
    }
}

fn next_level(level: u8, rtl: bool) -> u8 {
    if rtl { (level + 1) | 1 } else { (level + 2) & !1 }
}

/// X1–X8: explicit levels and override classes.
fn explicit(cls: &[BidiClass], para: u8, w: &mut Work, levels: &mut [u8]) {
    let base = Status { level: para, force: None, isolate: false };
    w.stack.clear();
    w.stack.push(base);
    let (mut overflow_isolates, mut overflow_embeddings, mut valid_isolates) = (0u32, 0u32, 0u32);
    for (i, &c) in cls.iter().enumerate() {
        let top = w.stack.last().copied().unwrap_or(base);
        let (Some(level), Some(ty)) = (levels.get_mut(i), w.types.get_mut(i)) else { break };
        match c {
            RLE | LRE | RLO | LRO => {
                *level = top.level;
                let new = next_level(top.level, matches!(c, RLE | RLO));
                if new <= Level::MAX_DEPTH && overflow_isolates == 0 && overflow_embeddings == 0 {
                    let force = match c {
                        RLO => Some(R),
                        LRO => Some(L),
                        _ => None,
                    };
                    w.stack.push(Status { level: new, force, isolate: false });
                } else if overflow_isolates == 0 {
                    overflow_embeddings += 1;
                }
            }
            RLI | LRI | FSI => {
                *level = top.level;
                if let Some(f) = top.force {
                    *ty = f;
                }
                let rtl = match c {
                    RLI => true,
                    LRI => false,
                    _ => fsi_is_rtl(cls, &w.matching, i),
                };
                let new = next_level(top.level, rtl);
                if new <= Level::MAX_DEPTH && overflow_isolates == 0 && overflow_embeddings == 0 {
                    valid_isolates += 1;
                    w.stack.push(Status { level: new, force: None, isolate: true });
                } else {
                    overflow_isolates += 1;
                }
            }
            PDI => {
                if overflow_isolates > 0 {
                    overflow_isolates -= 1;
                } else if valid_isolates > 0 {
                    overflow_embeddings = 0;
                    while w.stack.len() > 1 && w.stack.last().is_some_and(|s| !s.isolate) {
                        w.stack.pop();
                    }
                    if w.stack.len() > 1 {
                        w.stack.pop();
                    }
                    valid_isolates -= 1;
                }
                let top = w.stack.last().copied().unwrap_or(base);
                *level = top.level;
                if let Some(f) = top.force {
                    *ty = f;
                }
            }
            PDF => {
                *level = top.level;
                if overflow_isolates > 0 {
                } else if overflow_embeddings > 0 {
                    overflow_embeddings -= 1;
                } else if !top.isolate && w.stack.len() >= 2 {
                    w.stack.pop();
                }
            }
            B => {
                // X8: the paragraph ends every embedding, override and isolate
                *level = para;
                w.stack.truncate(1);
                overflow_isolates = 0;
                overflow_embeddings = 0;
                valid_isolates = 0;
            }
            BN => *level = top.level,
            _ => {
                *level = top.level;
                if let Some(f) = top.force {
                    *ty = f;
                }
            }
        }
    }
}

/// X10's level runs: maximal runs of characters X9 keeps (removed ones skipped) with the same level.
fn level_runs(cls: &[BidiClass], levels: &[u8], runs: &mut Vec<(u32, u32)>) {
    runs.clear();
    let mut cur: Option<(u32, u32, u8)> = None;
    for (i, (&c, &l)) in cls.iter().zip(levels).enumerate() {
        if c.is_removed_by_x9() {
            continue;
        }
        match cur {
            Some((first, _, level)) if level == l => cur = Some((first, idx(i), level)),
            _ => {
                if let Some((first, last, _)) = cur {
                    runs.push((first, last));
                }
                cur = Some((idx(i), idx(i), l));
            }
        }
    }
    if let Some((first, last, _)) = cur {
        runs.push((first, last));
    }
}

fn strong_dir(t: BidiClass) -> Option<BidiClass> {
    match t {
        L => Some(L),
        R | AL | EN | AN => Some(R),
        _ => None,
    }
}

fn is_neutral_or_isolate(t: BidiClass) -> bool {
    matches!(t, B | S | WS | ON | LRI | RLI | FSI | PDI)
}

/// One isolating run sequence (BD13, starting at level run `r0`): its characters, sos/eos, then W1–W7, N0–N2, I1–I2.
#[allow(clippy::too_many_arguments)]
fn isolating_run_sequence(
    cls: &[BidiClass],
    brk: &[u32],
    langs: &[bool],
    para: u8,
    rules: &BidiRules,
    runs: &[(u32, u32)],
    r0: usize,
    w: &mut Work,
    levels: &mut [u8],
) {
    w.idx.clear();
    let mut r = r0;
    let last_run;
    loop {
        let Some(&(first, last)) = runs.get(r) else { return };
        for i in first..=last {
            if at(cls, i).is_some_and(|c| !c.is_removed_by_x9()) {
                w.idx.push(i);
            }
        }
        let next = match at(cls, last) {
            Some(LRI | RLI | FSI) => at(&w.matching, last).filter(|&m| m != NONE),
            _ => None,
        };
        match next {
            Some(pdi) => {
                // the level run that holds the matching PDI
                let k = runs.partition_point(|&(f, _)| f <= pdi);
                match k.checked_sub(1) {
                    Some(k) if k > r => r = k,
                    _ => {
                        last_run = r;
                        break;
                    }
                }
            }
            None => {
                last_run = r;
                break;
            }
        }
    }
    let Some(&first) = w.idx.first() else { return };
    let Some(&last) = w.idx.last() else { return };
    let level = at(levels, first).unwrap_or(para);
    let prev = r0.checked_sub(1).and_then(|k| runs.get(k)).and_then(|&(_, l)| at(levels, l)).unwrap_or(para);
    let next = if matches!(at(&w.types, last), Some(LRI | RLI | FSI)) {
        para
    } else {
        runs.get(last_run + 1).and_then(|&(f, _)| at(levels, f)).unwrap_or(para)
    };
    let dir = |l: u8| if l & 1 == 1 { R } else { L };
    let sos = dir(prev.max(level));
    let eos = dir(next.max(level));
    let embedding = dir(level);
    let Work { types, idx: seq, brackets, pairs, islands, .. } = w;
    let t = |types: &[BidiClass], k: usize| seq.get(k).and_then(|&i| at(types, i)).unwrap_or(ON);
    let set = |types: &mut [BidiClass], k: usize, v: BidiClass| {
        if let Some(slot) = seq.get(k).and_then(|&i| usize::try_from(i).ok()).and_then(|i| types.get_mut(i)) {
            *slot = v;
        }
    };
    let m = seq.len();
    // the direction N0 and N2 fall back to: the embedding's, or the one of the character's run
    let lang = |k: usize| seq.get(k).and_then(|&i| at(langs, i));
    let own = |k: usize| lang(k).map_or(embedding, |rtl| if rtl { R } else { L });
    let by_language = rules.runs == RunModel::Language;

    // W1
    let mut prev_t = sos;
    for k in 0..m {
        let mut c = t(types, k);
        if c == NSM {
            c = if matches!(prev_t, LRI | RLI | FSI | PDI) { ON } else { prev_t };
            set(types, k, c);
        }
        prev_t = c;
    }
    // W2, W3
    let mut strong = sos;
    for k in 0..m {
        match t(types, k) {
            c @ (L | R) => strong = c,
            AL => {
                strong = AL;
                set(types, k, R);
            }
            EN if strong == AL => set(types, k, AN),
            _ => {}
        }
    }
    // W4
    for k in 1..m.saturating_sub(1) {
        let c = t(types, k);
        if c != ES && c != CS {
            continue;
        }
        let (p, x) = (t(types, k - 1), t(types, k + 1));
        if p == EN && x == EN {
            set(types, k, EN);
        } else if c == CS && p == AN && x == AN {
            set(types, k, AN);
        }
    }
    // W5
    let mut k = 0;
    while k < m {
        if t(types, k) != ET {
            k += 1;
            continue;
        }
        let start = k;
        while k < m && t(types, k) == ET {
            k += 1;
        }
        let before = if start == 0 { sos } else { t(types, start - 1) };
        let after = if k == m { eos } else { t(types, k) };
        if before == EN || after == EN {
            for j in start..k {
                set(types, j, EN);
            }
        }
    }
    // W6, W7 (PowerPoint: a number that starts a text in a right-to-left language is not one of the words of the paragraph)
    let mut strong = if by_language && lang(0) == Some(true) { R } else { sos };
    // the letters before were left to right: a number (Some(true)) or not
    let mut left: Option<bool> = None;
    for k in 0..m {
        let number = match t(types, k) {
            ES | ET | CS => {
                set(types, k, ON);
                continue;
            }
            c @ (L | R) => {
                strong = c;
                if c == R {
                    left = None;
                    continue;
                }
                false
            }
            // (PowerPoint: a number in a left-to-right language is one of its words, also after right-to-left letters)
            EN if strong == L || (by_language && lang(k) == Some(false)) => {
                set(types, k, L);
                true
            }
            _ => continue,
        };
        if lang(k) == Some(true)
            && left.is_some_and(|was| was != number)
            && let Some(&i) = seq.get(k)
        {
            islands.push(i);
        }
        left = Some(number);
    }
    // PowerPoint: the white space after a right-to-left letter of the same language goes with it
    if by_language {
        for k in 1..m {
            if t(types, k) == WS && t(types, k - 1) == R && lang(k) == lang(k - 1) {
                set(types, k, R);
            }
        }
    }

    // N0
    if rules.brackets != BracketRule::None {
        brackets.clear();
        pairs.clear();
        for k in 0..m {
            let Some(&i) = seq.get(k) else { break };
            let b = at(brk, i).unwrap_or(0);
            if b == 0 || at(types, i) != Some(ON) {
                continue;
            }
            if b & CLOSE == 0 {
                if brackets.len() == MAX_BRACKETS {
                    break;
                }
                brackets.push((b, idx(k)));
            } else if let Some(j) = brackets.iter().rposition(|&(key, _)| key == b & !CLOSE) {
                if let Some(&(_, open)) = brackets.get(j) {
                    pairs.push((open, idx(k)));
                }
                brackets.truncate(j);
            }
        }
        pairs.sort_unstable();
        for &(o, c) in pairs.iter() {
            let (Ok(o), Ok(c)) = (usize::try_from(o), usize::try_from(c)) else { continue };
            // (brackets in runs of two languages are no pair)
            if lang(o) != lang(c) {
                continue;
            }
            let e = own(o);
            let mut found_e = false;
            let mut found_opposite = false;
            for k in o + 1..c {
                match strong_dir(t(types, k)) {
                    Some(d) if d == e => {
                        found_e = true;
                        break;
                    }
                    Some(_) => found_opposite = true,
                    None => {}
                }
            }
            let new = if found_e {
                e
            } else if found_opposite {
                let context = match rules.brackets {
                    BracketRule::AfterClose => (c + 1..m).find_map(|k| strong_dir(t(types, k))).unwrap_or(eos),
                    BracketRule::AfterCloseElseBefore => (c + 1..m)
                        .find_map(|k| strong_dir(t(types, k)))
                        .or_else(|| (0..o).rev().find_map(|k| strong_dir(t(types, k))))
                        .unwrap_or(sos),
                    _ => (0..o).rev().find_map(|k| strong_dir(t(types, k))).unwrap_or(sos),
                };
                if context == e { e } else { context }
            } else {
                continue;
            };
            for b in [o, c] {
                set(types, b, new);
                // the marks that followed the bracket follow its new direction
                let mut k = b + 1;
                while k < m && seq.get(k).and_then(|&i| at(cls, i)) == Some(NSM) {
                    set(types, k, new);
                    k += 1;
                }
            }
        }
    }

    // N1, N2
    let mut k = 0;
    while k < m {
        if !is_neutral_or_isolate(t(types, k)) {
            k += 1;
            continue;
        }
        let start = k;
        while k < m && is_neutral_or_isolate(t(types, k)) && lang(k) == lang(start) {
            k += 1;
        }
        let side = |at: Option<usize>, end: BidiClass| match at {
            None => end,
            // the neutrals of a run of another language
            Some(j) if by_language && lang(j) != lang(start) => own(start),
            Some(j) => strong_dir(t(types, j)).unwrap_or(embedding),
        };
        let lead = side(start.checked_sub(1), sos);
        let trail = side((k < m).then_some(k), eos);
        for j in start..k {
            set(types, j, if lead == trail { lead } else { own(j) });
        }
    }
}
