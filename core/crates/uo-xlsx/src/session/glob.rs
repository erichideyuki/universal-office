//! Excel's Find/Replace wildcards (record `core/docs/modules/uo-xlsx.md` "Excel oracle for the M3/M5 questions",
//! "Wildcards"; switch `SheetRules::ts_find_wildcards` off), measured through `Range.Replace`/`Range.Find` (`wild`/`wildx`
//! modes of `tools/excel-m3.ps1`, `tests/oracle/excel-m3/results/wild*.jsonl`):
//!
//! - `*` any run of UTF-16 units (empty included), `?` exactly one UTF-16 unit (a surrogate pair is two: `x??y` finds
//!   `x𐐀y`, and Replace of `x?` splits the pair);
//! - `~` makes the next unit literal, whatever it is (`~*`, `~?`, `~~`, and `~a` = `a`); a `~` at the end is dropped (a
//!   lone `~` is the empty pattern: Replace finds nothing);
//! - whole cell: the text must match the pattern from end to end;
//! - part of a cell: the leftmost match, and from its start the SHORTEST one (every `*` lazy: `a*c` in `abcabc` is
//!   `abc` twice, `*a` in `banana` is `ba`, `na`, `na`), except that a pattern ending in `*` runs to the end of the text
//!   (`a*` in `banana` is `anana`); Replace substitutes every such match left to right, never an empty one.
//!
//! The pattern is a list of fixed-length pieces (literal units and `?`) separated by stars, so a match places each
//! piece at its first fit after the previous one — `O(text × pattern)`, no backtracking (the first fit of every piece
//! gives the shortest end, and when the rest does not fit after the first start it fits after no later one).

/// One unit of a piece: a literal (already folded by the caller) or `?`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Unit {
    Lit(u16),
    Any,
}

/// A compiled Find/Replace pattern.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(crate) struct Glob {
    /// The pieces between stars, in order (never empty pieces).
    pieces: Vec<Vec<Unit>>,
    /// The pattern starts with `*`.
    lead: bool,
    /// The pattern ends with `*`.
    trail: bool,
}

impl Glob {
    /// Compiles `q`, each literal unit through `fold` (the case folding of the search; identity with "match case").
    pub(crate) fn new(q: &[u16], fold: impl Fn(u16) -> u16) -> Glob {
        let mut g = Glob::default();
        let mut cur: Vec<Unit> = Vec::new();
        let mut i = 0;
        let mut last_star = false;
        while i < q.len() {
            let u = q[i];
            i += 1;
            if u == u16::from(b'*') {
                if g.pieces.is_empty() && cur.is_empty() {
                    g.lead = true;
                }
                if !cur.is_empty() {
                    g.pieces.push(core::mem::take(&mut cur));
                }
                last_star = true;
                continue;
            }
            let unit = if u == u16::from(b'?') {
                Unit::Any
            } else if u == u16::from(b'~') {
                // `~` + any unit = that unit; a trailing `~` is dropped
                let Some(&next) = q.get(i) else { break };
                i += 1;
                Unit::Lit(fold(next))
            } else {
                Unit::Lit(fold(u))
            };
            cur.push(unit);
            last_star = false;
        }
        if !cur.is_empty() {
            g.pieces.push(cur);
        }
        g.trail = last_star;
        g
    }

    /// The pattern matches nothing (empty, or only a trailing `~`).
    pub(crate) fn is_empty(&self) -> bool {
        self.pieces.is_empty() && !self.lead
    }

    /// `piece` matches `t` at `at`.
    fn at(piece: &[Unit], t: &[u16], at: usize) -> bool {
        at.checked_add(piece.len()).is_some_and(|end| end <= t.len())
            && piece.iter().zip(&t[at..]).all(|(p, &c)| match *p {
                Unit::Any => true,
                Unit::Lit(x) => x == c,
            })
    }

    /// The first position in `from..=hi - piece.len()` where `piece` matches.
    fn first_fit(piece: &[Unit], t: &[u16], from: usize, hi: usize) -> Option<usize> {
        let last = hi.checked_sub(piece.len())?;
        (from..=last).find(|&p| Self::at(piece, t, p))
    }

    /// The whole of `t` matches (Find/Replace "match entire cell contents").
    pub(crate) fn whole(&self, t: &[u16]) -> bool {
        if self.is_empty() {
            return false;
        }
        let mut pieces = &self.pieces[..];
        if !self.lead && !self.trail && pieces.len() == 1 {
            return t.len() == pieces[0].len() && Self::at(&pieces[0], t, 0);
        }
        let (mut lo, mut hi) = (0, t.len());
        if !self.lead {
            let Some((first, rest)) = pieces.split_first() else { return t.is_empty() };
            if !Self::at(first, t, 0) {
                return false;
            }
            lo = first.len();
            pieces = rest;
        }
        if !self.trail {
            let Some((last, rest)) = pieces.split_last() else { return lo == t.len() };
            if t.len() < lo + last.len() || !Self::at(last, t, t.len() - last.len()) {
                return false;
            }
            hi = t.len() - last.len();
            pieces = rest;
        }
        for piece in pieces {
            let Some(p) = Self::first_fit(piece, t, lo, hi) else { return false };
            lo = p + piece.len();
        }
        true
    }

    /// The leftmost non-empty match in `t` starting at or after `from`: `(start, end)`.
    pub(crate) fn find(&self, t: &[u16], from: usize) -> Option<(usize, usize)> {
        if self.is_empty() || from >= t.len() {
            return None;
        }
        let (start, mut p, rest) = if self.lead {
            (from, from, &self.pieces[..])
        } else {
            let first = self.pieces.first()?;
            let s = Self::first_fit(first, t, from, t.len())?;
            (s, s + first.len(), &self.pieces[1..])
        };
        for piece in rest {
            let q = Self::first_fit(piece, t, p, t.len())?;
            p = q + piece.len();
        }
        let end = if self.trail { t.len() } else { p };
        (end > start).then_some((start, end))
    }

    /// Part of a cell: `orig` (the text) with every match in `folded` (the same text through the search's folding, unit
    /// for unit) replaced by `repl`; `None` when nothing matched.
    pub(crate) fn replace(&self, orig: &[u16], folded: &[u16], repl: &[u16]) -> Option<Vec<u16>> {
        let mut out = Vec::with_capacity(orig.len() + repl.len());
        let mut pos = 0;
        let mut hit = false;
        while let Some((s, e)) = self.find(folded, pos) {
            out.extend_from_slice(&orig[pos..s]);
            out.extend_from_slice(repl);
            pos = e;
            hit = true;
        }
        if !hit {
            return None;
        }
        out.extend_from_slice(&orig[pos..]);
        Some(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn u(s: &str) -> Vec<u16> {
        s.encode_utf16().collect()
    }

    fn rep(q: &str, t: &str) -> String {
        let g = Glob::new(&u(q), |x| x);
        g.replace(&u(t), &u(t), &u("{}")).map_or_else(|| t.to_owned(), |v| String::from_utf16_lossy(&v))
    }

    fn whole(q: &str, t: &str) -> bool {
        Glob::new(&u(q), |x| x).whole(&u(t))
    }

    #[test]
    fn measured_part_matches() {
        assert_eq!(rep("a*c", "abcabc"), "{}{}");
        assert_eq!(rep("a*c", "a(b)c(d)e"), "{}(d)e");
        assert_eq!(rep("(*)", "a(b)c(d)e"), "a{}c{}e");
        assert_eq!(rep("*a", "banana"), "{}{}{}");
        assert_eq!(rep("a*", "banana"), "b{}");
        assert_eq!(rep("*?", "abc"), "{}{}{}");
        assert_eq!(rep("?*", "abc"), "{}");
        assert_eq!(rep("*", "abc"), "{}");
        assert_eq!(rep("*ab", "abcabxd"), "{}{}xd");
        assert_eq!(rep("a*bc", "abxbc"), "{}");
        assert_eq!(rep("a~", "banana"), "b{}n{}n{}");
        assert_eq!(rep("~a", "banana"), "b{}n{}n{}");
        assert_eq!(rep("~", "~"), "~");
        assert_eq!(rep("~~", "a~*c"), "a{}*c");
        assert_eq!(rep("~**", "a*b*c"), "a{}");
        assert_eq!(rep("*~*~*", "a**c"), "{}c");
        assert_eq!(rep("?~*", "a**c"), "{}*c");
        assert_eq!(rep("x?", "x\u{10400}y"), "{}\u{FFFD}y");
    }

    #[test]
    fn measured_whole_matches() {
        assert!(whole("x??y", "x\u{10400}y"));
        assert!(!whole("x?y", "x\u{10400}y"));
        assert!(whole("*a", "banana"));
        assert!(whole("a*a", "aaa"));
        assert!(!whole("a*a", "a"));
        assert!(whole("~*", "*"));
        assert!(!whole("a~", "a~"));
        assert!(whole("*~*", "a*"));
        assert!(!whole("x*~*", "xa*b*c"));
        assert!(whole("x*~*", "xa*b*"));
        assert!(!whole("~", "~"));
        assert!(whole("*", "~"));
    }

    #[test]
    fn linear_on_hostile_patterns() {
        // a pattern that makes a backtracking matcher exponential: pieces placed once each
        let t: Vec<u16> = std::iter::repeat_n(u16::from(b'a'), 20_000).collect();
        let q: Vec<u16> = "*a".repeat(200).encode_utf16().chain("b".encode_utf16()).collect();
        let g = Glob::new(&q, |x| x);
        assert!(!g.whole(&t));
        assert_eq!(g.find(&t, 0), None);
    }
}
