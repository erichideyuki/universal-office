//! A document as lines of text, and the distance between two of them.
//!
//! ```text
//! t TEXT                     a paragraph
//! p k=v; k=v                 its properties (what is not the default)
//! r N; k=v; k=v              the next N characters and their properties
//! KIND ID; k=v; k=v          anything else: a table, a cell, a section, a picture …
//! ```
//!
//! Paragraphs are paired by their text, everything else by kind and ID. A distance is named after what differs
//! (`p.jc`: paragraphs, `r.sz`: characters, `cell.w`: cells) and is the sum over all of them of 1 for a value that is
//! missing and 1 to 2 for another one, by how far apart they are, so that it grows when one of them gets worse. `text` is
//! the same for the paragraphs without an equal one, 2 for one without any partner. A `~` in Office's description is not
//! compared, and the document then counts as compared in part.

use std::collections::BTreeMap;

use uo_jsnum::math::{abs, max, min};

use crate::Outcome;

/// Properties by name.
pub type Props = BTreeMap<String, String>;

/// `; k=v` of every property.
pub fn props(p: &Props) -> String {
    p.iter().map(|(k, v)| format!("; {k}={v}")).collect()
}

#[derive(Default)]
struct Para {
    text: String,
    props: Props,
    /// one entry per character
    chars: Vec<usize>,
    runs: Vec<Props>,
}

#[derive(Default)]
struct Dump {
    paras: Vec<Para>,
    rest: BTreeMap<(String, String), Props>,
}

fn read(text: &str) -> Dump {
    let mut d = Dump::default();
    let kv = |s: &str| -> Props { s.split("; ").filter_map(|x| x.split_once('=')).map(|(k, v)| (k.to_owned(), v.to_owned())).collect() };
    for line in text.lines() {
        let (kind, rest) = line.split_once(' ').unwrap_or((line, ""));
        match (kind, d.paras.last_mut()) {
            ("t", _) => d.paras.push(Para { text: rest.to_owned(), ..Para::default() }),
            ("p", Some(p)) => p.props = kv(rest),
            ("r", Some(p)) => {
                let (n, rest) = rest.split_once("; ").unwrap_or((rest, ""));
                p.runs.push(kv(rest));
                p.chars.extend(std::iter::repeat_n(p.runs.len() - 1, n.parse().unwrap_or(0)));
            }
            _ => {
                let (id, rest) = rest.split_once("; ").unwrap_or((rest, ""));
                // two of the same (a condition written twice) are both kept
                let mut key = (kind.to_owned(), id.to_owned());
                while d.rest.contains_key(&key) {
                    key.1.push('\'');
                }
                d.rest.insert(key, kv(rest));
            }
        }
    }
    d
}

/// Whether two values are the same: a size in points or twips may differ by the rounding of the format, and `~` (a value,
/// or one of the numbers of a group) is what the file does not say.
fn same(kind: &str, key: &str, a: Option<&String>, b: Option<&String>) -> bool {
    if a == b || a.is_some_and(|a| a == "~") {
        return true;
    }
    let (Some(a), Some(b)) = (a, b) else { return false };
    let size = match kind {
        "img" | "cell" | "tbl" | "sect" => true,
        // master units and degrees
        "sp" | "pic" | "cxnSp" | "chart" => matches!(key, "x" | "y" | "w" | "h" | "rot"),
        "draw" => matches!(key, "off" | "rot"),
        "p" => matches!(key, "left" | "right" | "first" | "before" | "after"),
        _ => false,
    };
    size && a.split('/').count() == b.split('/').count()
        && a.split('/').zip(b.split('/')).all(|(a, b)| {
            a == b || a == "~" || matches!((a.parse::<f64>(), b.parse::<f64>()), (Ok(a), Ok(b)) if uo_jsnum::math::abs(a - b) <= 1.0)
        })
}

/// How far apart two values that differ are: 1, and up to 1 more by the difference of two numbers (alone or in a group,
/// `10/20`) or colours, or by the characters two texts do not have in common.
pub fn apart(a: &str, b: &str) -> f64 {
    let rgb = |s: &str| (s.len() == 6).then(|| u32::from_str_radix(s, 16).ok()).flatten();
    if let (Some(a), Some(b)) = (rgb(a), rgb(b)) {
        let by = |shift: u32| f64::from((a >> shift & 255).abs_diff(b >> shift & 255));
        return 1.0 + (by(16) + by(8) + by(0)) / 765.0;
    }
    let nums = |s: &str| s.split('/').map(|x| x.parse::<f64>().ok()).collect::<Option<Vec<f64>>>();
    let (a, b) = match (nums(a), nums(b)) {
        (Some(a), Some(b)) if a.len() == b.len() => (a, b),
        _ => return 1.0 + unlike(a, b),
    };
    let by = |(a, b): (&f64, &f64)| {
        let top = max(abs(*a), abs(*b));
        if top == 0.0 { 0.0 } else { min(abs(a - b) / top, 1.0) }
    };
    1.0 + a.iter().zip(&b).map(by).sum::<f64>() / a.len() as f64
}

/// The share of the characters of two texts that is not in both, in order (0 to 1).
pub fn unlike(a: &str, b: &str) -> f64 {
    let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
    // a long paragraph is told by its first characters
    let (x, y) = (&a[..a.len().min(2000)], &b[..b.len().min(2000)]);
    1.0 - pair(x, y).len() as f64 / x.len().max(y.len()).max(1) as f64
}

/// Pairs of equal items (a longest common subsequence).
fn pair<T: PartialEq>(a: &[T], b: &[T]) -> Vec<(usize, usize)> {
    let w = b.len() + 1;
    let mut n = vec![0u32; (a.len() + 1) * w];
    for i in (0..a.len()).rev() {
        for j in (0..b.len()).rev() {
            n[i * w + j] = if a[i] == b[j] { n[(i + 1) * w + j + 1] + 1 } else { n[(i + 1) * w + j].max(n[i * w + j + 1]) };
        }
    }
    let (mut i, mut j, mut out) = (0, 0, Vec::new());
    while i < a.len() && j < b.len() {
        if a[i] == b[j] {
            out.push((i, j));
            (i, j) = (i + 1, j + 1);
        } else if n[(i + 1) * w + j] >= n[i * w + j + 1] {
            i += 1;
        } else {
            j += 1;
        }
    }
    out
}

/// Adds the distances of `got` from `want`.
pub fn compare(want: &str, got: &str, out: &mut Outcome) {
    let (w, g) = (read(want), read(got));
    let vague = |p: &Props| p.values().any(|v| v.split('/').any(|v| v == "~"));
    out.in_part |= w.rest.values().any(vague) || w.paras.iter().any(|p| vague(&p.props) || p.runs.iter().any(vague));
    let apart_of = |a: Option<&String>, b: Option<&String>| a.zip(b).map_or(1.0, |(a, b)| apart(a, b));
    let mut off: BTreeMap<String, f64> = BTreeMap::new();
    let mut note = String::new();
    let mut add = |key: String, by: f64, text: &dyn Fn() -> String| {
        if note.is_empty() {
            note = format!("{key}: {}", text());
        }
        *off.entry(key).or_default() += by;
    };
    let show = |v: Option<&String>| v.map_or("—", String::as_str).to_owned();
    let texts = |d: &Dump| d.paras.iter().map(|p| p.text.clone()).collect::<Vec<_>>();
    let (wt, gt) = (texts(&w), texts(&g));
    let pairs = pair(&wt, &gt);
    // the paragraphs between two pairs, in order: one that changed, or one that is only in one of them
    let (mut i, mut j) = (0, 0);
    let mut both = pairs.clone();
    for &(pi, pj) in pairs.iter().chain([&(wt.len(), gt.len())]) {
        for k in 0..(pi - i).max(pj - j) {
            let (a, b) = (wt[i..pi].get(k), gt[j..pj].get(k));
            let by = a.zip(b).map_or(2.0, |(a, b)| 1.0 + unlike(a, b));
            add("text".into(), by, &|| format!("Office \"{}\", ours \"{}\"", show(a), show(b)));
            both.extend(a.and(b).map(|_| (i + k, j + k)));
        }
        (i, j) = (pi + 1, pj + 1);
    }
    for (i, j) in both {
        let (a, b) = (&w.paras[i], &g.paras[j]);
        for k in keys(&a.props, &b.props) {
            if !same("p", k, a.props.get(k), b.props.get(k)) {
                add(format!("p.{k}"), apart_of(a.props.get(k), b.props.get(k)), &|| {
                    format!("\"{}\": Office {}, ours {}", a.text, show(a.props.get(k)), show(b.props.get(k)))
                });
            }
        }
        // the characters of a paragraph that changed are not the same ones
        if a.text != b.text {
            continue;
        }
        if a.chars.len() != b.chars.len() {
            add("r".into(), 1.0, &|| format!("\"{}\": properties of {} characters, ours of {}", a.text, a.chars.len(), b.chars.len()));
        }
        for (c, (x, y)) in a.chars.iter().zip(&b.chars).enumerate() {
            let (x, y) = (&a.runs[*x], &b.runs[*y]);
            for k in keys(x, y) {
                if !same("r", k, x.get(k), y.get(k)) {
                    add(format!("r.{k}"), apart_of(x.get(k), y.get(k)), &|| {
                        format!("\"{}\" character {c}: Office {}, ours {}", a.text, show(x.get(k)), show(y.get(k)))
                    });
                }
            }
        }
    }
    for id in w.rest.keys().chain(g.rest.keys().filter(|k| !w.rest.contains_key(*k))) {
        match (w.rest.get(id), g.rest.get(id)) {
            (Some(a), Some(b)) => {
                for k in keys(a, b) {
                    if !same(&id.0, k, a.get(k), b.get(k)) {
                        add(format!("{}.{k}", id.0), apart_of(a.get(k), b.get(k)), &|| {
                            format!("{} {}: Office {}, ours {}", id.0, id.1, show(a.get(k)), show(b.get(k)))
                        });
                    }
                }
            }
            (a, b) => add(id.0.clone(), 1.0, &|| {
                let only = if a.is_some() { "Office" } else { "ours" };
                format!("{} {}: only {only} has it{}", id.0, id.1, a.or(b).map(props).unwrap_or_default())
            }),
        }
    }
    for (k, v) in off {
        out.add(k, v);
    }
    out.note(|| note);
}

fn keys<'a>(a: &'a Props, b: &'a Props) -> Vec<&'a String> {
    let mut k: Vec<&String> = a.keys().chain(b.keys().filter(|k| !a.contains_key(*k))).collect();
    k.sort();
    k
}

/// `text` on one line.
pub fn line(text: &str) -> String {
    text.replace('\\', "\\\\").replace('\n', "\\n").replace('\r', "\\r").replace("; ", ";\\ ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_distance_is_named_after_what_differs() {
        let mut o = Outcome::default();
        compare("t a\np jc=center\nr 1; b=1\nt b\nimg 0; w=10", "t a\nr 1\nt c\nimg 0; w=11\nimg 1; w=5", &mut o);
        let off: Vec<(&str, f64)> = o.off.iter().map(|(k, v)| (k.as_str(), *v)).collect();
        assert_eq!(off, [("img", 1.0), ("p.jc", 1.0), ("r.b", 1.0), ("text", 2.0)]);
        assert!(o.note.starts_with("text: Office \"b\", ours \"c\""), "{}", o.note);
    }

    #[test]
    fn a_distance_grows_when_a_value_that_differs_gets_worse() {
        let by = |want: &str, got: &str| {
            let mut o = Outcome::default();
            compare(want, got, &mut o);
            o.off.iter().map(|x| x.1).sum::<f64>()
        };
        assert_eq!(by("c A1; w=~", "c A1; w=5"), 0.0);
        assert!(by("c A1; w=100", "c A1; w=90") < by("c A1; w=100", "c A1; w=50"));
        assert!(by("t the same\nr 8; sz=10", "t the same\nr 8; sz=11") < by("t the same\nr 8; sz=10", "t the same\nr 8; sz=20"));
        assert!(by("t one word\nt b", "t one ward\nt b") < by("t one word\nt b", "t two\nt b"));
        assert!(by("t one word\nt b", "t two\nt b") <= by("t one word\nt b", "t b"));
        assert_eq!(by("c A1; v=1\nc A1; v=2", "c A1; v=1"), 1.0);
    }
}
