//! `expected.tsv`: the known distances from Office, one line per document that is not equal, and one line per group with
//! how many documents it has, so that a document cannot leave the corpus, or stop being compared, unseen.

use std::collections::BTreeMap;
use std::fmt::Write as _;
use std::path::Path;

use crate::Outcome;

/// A distance may grow by this without failing (the last decimal of a coordinate on another platform).
pub const SLACK: f64 = 0.05;

pub type Expected = BTreeMap<String, BTreeMap<String, f64>>;

/// Reads `expected.tsv` (a missing file is an empty list).
pub fn read(path: &Path) -> Result<Expected, String> {
    let text = match std::fs::read_to_string(path) {
        Ok(t) => t,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Expected::new()),
        Err(e) => return Err(format!("{}: {e}", path.display())),
    };
    let mut out = Expected::new();
    for (n, line) in text.lines().enumerate().filter(|(_, l)| !l.is_empty() && !l.starts_with('#')) {
        let bad = || format!("{}:{}: not \"document<TAB>key=distance …\"", path.display(), n + 1);
        let (id, rest) = line.split_once('\t').ok_or_else(bad)?;
        let keys = rest
            .split_ascii_whitespace()
            .map(|kv| kv.split_once('=').and_then(|(k, v)| Some((k.to_owned(), v.parse().ok()?))))
            .collect::<Option<_>>()
            .ok_or_else(bad)?;
        out.insert(id.to_owned(), keys);
    }
    Ok(out)
}

#[must_use]
pub fn write(expected: &Expected) -> String {
    let mut out = String::from(
        "# The known distances from Office (document, key=distance …); a document that is not here is equal.\n\
         # A line of a group says how many documents it has, and how many of them are compared only in part.\n\
         # Written by `cargo conformance --bless`: review the difference before committing it.\n",
    );
    for (id, keys) in expected.iter().filter(|(_, k)| !k.is_empty()) {
        let _ = write!(out, "{id}\t");
        let list: Vec<String> = keys.iter().map(|(k, v)| format!("{k}={v}")).collect();
        let _ = writeln!(out, "{}", list.join(" "));
    }
    out
}

/// The documents of a group: how many, and how many of them are compared only in part.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Count {
    pub documents: usize,
    pub in_part: usize,
}

impl Count {
    #[must_use]
    pub fn line(self) -> BTreeMap<String, f64> {
        let all = [("documents", self.documents), ("in-part", self.in_part)];
        all.iter().filter(|(_, n)| *n > 0).map(|(k, n)| ((*k).to_owned(), *n as f64)).collect()
    }

    /// What the group lost since `known`.
    #[must_use]
    pub fn lost(self, known: &BTreeMap<String, f64>) -> Vec<String> {
        let was = |k: &str| known.get(k).copied().unwrap_or(0.0);
        let mut out = Vec::new();
        if (self.documents as f64) < was("documents") {
            out.push(format!("documents {} → {}", was("documents"), self.documents));
        }
        if self.in_part as f64 > was("in-part") && self.documents as f64 <= was("documents") {
            out.push(format!("compared only in part {} → {}", was("in-part"), self.in_part));
        }
        out
    }
}

/// Whether the line is of a group (`area/group`), not of a document (`area/group/name`).
#[must_use]
pub fn is_group(id: &str) -> bool {
    id.matches('/').count() == 1
}

/// What got worse, and whether anything got better.
#[must_use]
pub fn compare(known: Option<&BTreeMap<String, f64>>, got: &Outcome) -> (Vec<String>, bool) {
    let none = BTreeMap::new();
    let known = known.unwrap_or(&none);
    let mut worse = Vec::new();
    let mut better = false;
    for (k, v) in &got.off {
        let was = known.get(k).copied().unwrap_or(0.0);
        if *v > was + if was > 0.0 { SLACK } else { 0.0 } {
            worse.push(format!("{k} {was} → {v}"));
        }
        better |= *v < was - SLACK;
    }
    better |= known.keys().any(|k| !got.off.iter().any(|(g, _)| g == k));
    (worse, better)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_distance_may_shrink_but_not_grow() {
        let known: BTreeMap<String, f64> = [("lines".to_owned(), 2.0), ("dy".to_owned(), 0.8)].into();
        let got = |off: &[(&str, f64)]| Outcome { off: off.iter().map(|(k, v)| ((*k).to_owned(), *v)).collect(), ..Outcome::default() };
        assert_eq!(compare(Some(&known), &got(&[("lines", 2.0), ("dy", 0.83)])), (vec![], false));
        assert_eq!(compare(Some(&known), &got(&[("lines", 1.0), ("dy", 0.8)])), (vec![], true));
        assert_eq!(compare(Some(&known), &got(&[])), (vec![], true));
        assert_eq!(compare(Some(&known), &got(&[("lines", 3.0), ("dy", 0.8)])).0.len(), 1);
        assert_eq!(compare(Some(&known), &got(&[("lines", 2.0), ("dy", 0.8), ("pages", 1.0)])).0.len(), 1);
        assert_eq!(compare(None, &got(&[("dy", 0.01)])).0.len(), 1);
        let group = Count { documents: 5, in_part: 1 };
        assert!(group.lost(&group.line()).is_empty());
        assert!(Count { documents: 6, in_part: 2 }.lost(&group.line()).is_empty());
        assert_eq!(Count { documents: 4, in_part: 1 }.lost(&group.line()).len(), 1);
        assert_eq!(Count { documents: 5, in_part: 2 }.lost(&group.line()).len(), 1);
        let mut e = Expected::new();
        e.insert("word/a/b".into(), known);
        let dir = std::env::temp_dir().join(format!("uo-expected-{}.tsv", std::process::id()));
        std::fs::write(&dir, write(&e)).unwrap();
        assert_eq!(read(&dir).unwrap(), e);
        std::fs::remove_file(&dir).unwrap();
    }
}
