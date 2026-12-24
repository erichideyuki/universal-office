//! What Word answers besides its PDF, one record per kind, a line per answer:
//!
//! - `!fields`: `INSTRUCTION<TAB>RESULT` of every field (`Fields.Update`)
//! - `!list`: `NUMBER<TAB>TEXT` of every numbered paragraph (`ListFormat.ListString`)
//! - `!raise`: `SIZE RAISE DROP` of the "SUP" and the "SUB" of each paragraph (half points; pt)
//! - `!glyphs`: `page`, then `TEXT X0 D D …` of each line: the origin of its first character (pt) and the distances to the
//!   next ones (1/100 pt)
//! - `!web`, `!draft`, `!outline`: `PARAGRAPH OFFSET X Y SCREEN` of each line of the view (px; `SCREEN` 1: before it scrolled)
//! - `!numwords`: `* LANGUAGE FORMAT`, then `NUMBER WORDS`
//! - `!order`: the characters of each line from left to right, without the spaces, the marks and the controls
//! - `!faces`: `N<TAB>FAMILY<TAB>CHARACTERS`, the fonts Word drew the paragraph `#N …` with (`!covers`: [`super::fonts::covering`])
//! - `!heights`: `N HEIGHT` of the line `#N …`, by the plain lines around it (pt)
//! - `!edges`: `LEFT RIGHT` of the drawn characters of each line (pt)
//! - `!tint`: `BYTES` (hexadecimal), then `BASE tint|shade COLOUR …`, a colour per byte

use uo_docx::word::numwords::WordsLang;
use uo_docx_layout::Layout;
use uo_docx_layout::output::LineStory;
use uo_jsnum::math as jm;
use uo_jsnum::text::{is_js_space, trim_start};
use uo_render::Item;

use super::lines::{self, Page};
use crate::Outcome;

/// The language of Word's interface in every answer.
const UI: &str = "pt-BR";

fn number(s: &str) -> Result<f64, String> {
    s.parse().map_err(|_| format!("not a number: \"{s}\""))
}

/// The results Word gave that are not among ours. A formula of the body keeps its cached result in the layout, as in
/// Word's PDF: its result is asked of the evaluator, in the language of the document (`lang`).
pub fn fields(record: &str, layout: &Layout, lang: &str, out: &mut Outcome) {
    let mut ours: Vec<String> = layout.fields.iter().flatten().map(|(_, t)| String::from_utf16_lossy(t.units())).collect();
    let mut off = 0;
    for l in record.lines() {
        let (code, word) = l.split_once('\t').unwrap_or((l, ""));
        let got = if trim_start(code).starts_with('=') {
            let code: Vec<u16> = code.encode_utf16().collect();
            let (mut none, mut cap) = (|_: &str, _: &[u16]| -> Option<Vec<u16>> { None }, uo_docx::word::TextCap::default());
            let v = uo_docx::word::evaluate_field_formula_word(&code, &mut none, WordsLang::of(lang), UI, 256, &mut cap);
            v.ok().flatten().map(|v| String::from_utf16_lossy(v.units()))
        } else {
            ours.iter().position(|t| t == word).map(|i| ours.swap_remove(i))
        };
        if got.as_deref() != Some(word) {
            off += 1;
            out.note(|| format!("{code}: Word [{word}], ours {}", got.map_or("none".into(), |g| format!("[{g}]"))));
        }
    }
    out.add("fields", f64::from(off));
}

/// The numbered paragraphs whose first line does not start with Word's number.
pub fn list(record: &str, ours: &[Page], out: &mut Outcome) {
    let mut off = 0;
    for l in record.lines() {
        let want = lines::squash(l);
        if !ours.iter().any(|p| p.lines.iter().any(|o| o.text == want)) {
            off += 1;
            out.note(|| format!("no line \"{want}\""));
        }
    }
    out.add("list", f64::from(off));
}

/// The paragraphs whose superscript or subscript is not as far from the baseline as Word's.
pub fn raise(record: &str, layout: &Layout, out: &mut Outcome) {
    // the runs of glyphs, in order: "Base", "SUP", " meio ", "SUB", " fim"
    let mut runs: Vec<(String, f64)> = Vec::new();
    for p in &layout.pages {
        for item in &p.page.list.items {
            let Item::Glyphs { glyphs, y, .. } = item else { continue };
            let s = glyphs.start as usize;
            let cps = &p.page.list.glyphs.cp[s..s + glyphs.len as usize];
            runs.push((cps.iter().filter_map(|c| char::from_u32(*c)).filter(|c| !is_js_space(*c)).collect(), y / 20.0));
        }
    }
    let after =
        |a: &str, b: &str| -> Vec<f64> { runs.windows(2).filter(|w| w[0].0 == a && w[1].0 == b).map(|w| w[1].1 - w[0].1).collect() };
    let (up, down) = (after("Base", "SUP"), after("meio", "SUB"));
    let (mut off, mut far) = (0, 0.0);
    for (i, l) in record.lines().enumerate() {
        let f: Vec<f64> = l.split(' ').filter_map(|n| n.parse().ok()).collect();
        let near = |ours: Option<&f64>, word: Option<&f64>| word.is_none_or(|w| ours.is_some_and(|o| (o - w).abs() < 0.01));
        if !near(up.get(i).map(|v| -v).as_ref(), f.get(1)) || !near(down.get(i), f.get(2)) {
            off += 1;
            let by = |ours: Option<f64>, word: Option<&f64>| word.map_or(0.0, |w| ours.map_or(10.0, |o| jm::min((o - w).abs(), 10.0)));
            far += by(up.get(i).map(|v| -v), f.get(1)) + by(down.get(i).copied(), f.get(2));
            out.note(|| format!("size {l}: ours {:?} {:?}", up.get(i).map(|v| -v), down.get(i)));
        }
    }
    out.add("raise", f64::from(off));
    out.add("raise-sum", far);
}

/// The characters whose origin is more than [`super::DX`] from Word's, of the lines that are equal.
pub fn glyphs(record: &str, ours: &[Page], out: &mut Outcome) -> Result<(), String> {
    let (mut page, mut used, mut off) = (0, 0, lines::Beyond::default());
    for l in record.lines() {
        if l == "page" {
            (page, used) = (page + 1, 0);
            continue;
        }
        let mut f = l.split(' ');
        let text = f.next().unwrap_or_default();
        let mut x = number(f.next().unwrap_or_default())?;
        let lines = ours.get(page - 1).map_or(&[][..], |p| &p.lines);
        let Some(at) = lines.iter().skip(used).position(|o| o.text == text) else { continue };
        used += at + 1;
        let o = &lines[used - 1].xs;
        let steps = std::iter::once(Ok(0.0)).chain(f.map(number)).collect::<Result<Vec<f64>, _>>()?;
        if o.len() != steps.len() {
            continue;
        }
        for (o, d) in o.iter().zip(steps) {
            x += d / 100.0;
            let by = (o - x).abs();
            off.take(by, super::DX);
            if by > super::DX {
                out.note(|| format!("p{page} \"{text}\": a character at x {o:.2} (Word {x:.2})"));
            }
        }
    }
    off.record("glyphs-by", out);
    Ok(())
}

/// The lines of a continuous view: another start is a line off, and so is an x more than 1.5 px or a pitch inside a
/// paragraph more than 1 px from Word's (which answers whole pixels).
pub fn view(record: &str, layout: &Layout, left: f64, margin: f64, out: &mut Outcome) -> Result<(), String> {
    const PX: f64 = 15.0;
    let word = record.lines().map(|l| l.split(' ').map(number).collect::<Result<Vec<f64>, _>>()).collect::<Result<Vec<_>, _>>()?;
    let body = layout.pages.iter().flat_map(|p| &p.lines).filter(|l| l.at.story == LineStory::Body && l.at.path.0.len() == 1);
    let ours: Vec<_> = body.map(|l| (f64::from(l.at.path.0[0]), f64::from(l.start), (l.x - margin) / PX, l.y / PX)).collect();
    let mut off = word.len().abs_diff(ours.len());
    for (i, (w, o)) in word.iter().zip(&ours).enumerate() {
        let [para, start, x, y, screen] = w[..] else { return Err("a view line has five numbers".into()) };
        // (the box Word answers for the first line of a paragraph starts at the space before it)
        let pitch = |j: usize| match (word.get(i.wrapping_sub(j)), word.get(i.wrapping_sub(j + 1))) {
            (Some(p), Some(q)) if p[0] == para && q[0] == para && screen == 1.0 && p[4] == 1.0 => Some(y - p[3]),
            _ => None,
        };
        let far = pitch(1).is_some_and(|p| (o.3 - ours[i - 1].3 - p).abs() > 1.0);
        if (o.0, o.1) != (para, start) || (o.2 - (x - left)).abs() > 1.5 || far {
            off += 1;
            out.note(|| format!("line {para}:{start} x {:.1} y {y} (ours {}:{} x {:.1} y {:.1})", x - left, o.0, o.1, o.2, o.3));
        }
    }
    out.add("view", off as f64);
    Ok(())
}

/// The numbers whose words are not Word's.
pub fn numwords(record: &str, out: &mut Outcome) -> Result<(), String> {
    use uo_docx::word::field_switch::{apply_number, parse_general};
    let mut form = None;
    let mut off = 0;
    for l in record.lines() {
        let (a, b) = l.split_once(' ').ok_or_else(|| format!("!numwords: \"{l}\""))?;
        if a == "*" {
            let (lang, name) = b.split_once(' ').ok_or_else(|| format!("!numwords: \"{l}\""))?;
            form = Some((lang, name, parse_general(&format!("\\* {name}").encode_utf16().collect::<Vec<_>>())));
            continue;
        }
        let (lang, name, switches) = form.as_ref().ok_or("!numwords: a number before its language")?;
        let got = match apply_number(number(a)?, switches, WordsLang::of(lang), UI) {
            Ok(Some(t)) => t,
            Ok(None) => "<cache>".into(),
            Err(e) => e.into(),
        };
        if got != b {
            off += 1;
            out.note(|| format!("{lang} {name} {a}: Word [{b}], ours [{got}]"));
        }
    }
    out.add("numwords", f64::from(off));
    Ok(())
}

/// The theme colours whose tint or shade is not Word's.
pub fn tint(record: &str, out: &mut Outcome) -> Result<(), String> {
    let mut rows = record.lines();
    let bytes: Vec<&str> = rows.next().unwrap_or_default().split(' ').collect();
    let mut off = 0;
    for l in rows {
        let mut f = l.split(' ');
        let (Some(base), Some(kind)) = (f.next(), f.next()) else { return Err(format!("!tint: \"{l}\"")) };
        for (byte, word) in bytes.iter().zip(f) {
            let (tint, shade) = if kind == "tint" { (Some(*byte), None) } else { (None, Some(*byte)) };
            let got = uo_docx::word::apply_tint_shade(base, tint, shade);
            if got != word {
                off += 1;
                out.note(|| format!("{base} {kind} {byte}: Word {word}, ours {got}"));
            }
        }
    }
    out.add("tint", f64::from(off));
    Ok(())
}

/// The lines whose characters are not in Word's order from left to right.
pub fn order(record: &str, layout: &Layout, out: &mut Outcome) {
    let (word, ours): (Vec<&str>, _) = (record.lines().collect(), left_to_right(layout));
    let mut off = word.len().abs_diff(ours.len());
    for (w, o) in word.iter().zip(&ours) {
        if w != o {
            off += 1;
            out.note(|| format!("Word \"{w}\", ours \"{o}\""));
        }
    }
    out.add("order", off as f64);
}

/// The same without the font (`layouts`: with the missing fonts as three different ones). When the lines are the same in all
/// of them, they are Word's. Else the lines that all have, the characters, how many lines (between those of the layouts) and
/// the neighbours that all have: a break puts at most 3 pairs apart (one, and the ends of the run it is in).
pub fn order_free(record: &str, layouts: &[&Layout], out: &mut Outcome) {
    let ours: Vec<Vec<String>> = layouts.iter().map(|l| left_to_right(l)).collect();
    if ours.iter().all(|o| *o == ours[0]) {
        return order(record, layouts[0], out);
    }
    let word: Vec<&str> = record.lines().collect();
    let counts: Vec<usize> = ours.iter().map(Vec::len).collect();
    out.add("order-lines", super::outside(word.len(), &counts) as f64);
    let lost = ours[0].iter().filter(|l| ours.iter().all(|o| o.contains(l)) && !word.contains(&l.as_str()));
    let mut off = 0;
    for l in lost {
        off += 1;
        out.note(|| format!("our line \"{l}\""));
    }
    out.add("order", f64::from(off));
    let bag = |lines: &mut dyn Iterator<Item = &str>| {
        let mut all: Vec<char> = lines.flat_map(str::chars).filter(|c| *c != '-').collect();
        all.sort_unstable();
        all
    };
    let (w, o) = (bag(&mut word.iter().copied()), bag(&mut ours[0].iter().map(String::as_str)));
    if w != o {
        out.add("text", jm::max(1.0, w.len().abs_diff(o.len()) as f64));
        out.note(|| "other characters than Word's".into());
    }
    let pairs = |t: &str| t.chars().zip(t.chars().skip(1)).collect::<Vec<_>>();
    let have: Vec<std::collections::BTreeSet<(char, char)>> = ours.iter().map(|o| o.iter().flat_map(|l| pairs(l)).collect()).collect();
    let theirs: std::collections::BTreeSet<(char, char)> = word.iter().flat_map(|l| pairs(l)).collect();
    let apart = have[0].iter().filter(|p| have.iter().all(|h| h.contains(p)) && !theirs.contains(p)).count();
    let breaks = 3 * word.len().saturating_sub(1);
    if apart > breaks {
        out.add("neighbours", (apart - breaks) as f64);
        out.note(|| format!("{apart} pairs of neighbours that Word does not have"));
    }
}

/// The drawn characters of each line, from left to right.
fn left_to_right(layout: &Layout) -> Vec<String> {
    let control = |c: char| {
        c.is_control() || matches!(c, '\u{61c}' | '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{2069}' | '\u{feff}')
    };
    let drawn = |c: &char| !is_js_space(*c) && !control(*c) && !uo_text::props::is_mark(u32::from(*c));
    // baseline, then the characters with their x
    let mut ours: Vec<(f64, Vec<(f64, String)>)> = Vec::new();
    for p in &layout.pages {
        let list = &p.page.list;
        for item in &list.items {
            let Item::Glyphs { glyphs, y, flags, run, .. } = item else { continue };
            let s = glyphs.start as usize;
            let at = match ours.iter().position(|l| (l.0 - y).abs() < 1.0) {
                Some(at) => at,
                None => {
                    ours.push((*y, Vec::new()));
                    ours.len() - 1
                }
            };
            // the text of each glyph of a shaped run ends in U+0000
            let shaped = flags.has(uo_render::types::RunFlags::SHAPED);
            let text = list.run(*run).filter(|_| shaped).map(|r| String::from_utf16_lossy(list.text_of(r.text)));
            let parts: Vec<&str> = text.iter().flat_map(|t| t.split('\0')).collect();
            for (i, k) in (s..s + glyphs.len as usize).enumerate() {
                let of_glyph = parts.get(i).map(|t| (*t).to_owned());
                let t = of_glyph.or_else(|| char::from_u32(list.glyphs.cp[k]).map(String::from)).unwrap_or_default();
                let t = t.replace(['\u{2010}', '\u{2011}', '\u{ad}'], "-");
                // a ligature of a right-to-left script reads from the right
                let rtl = t.chars().next().is_some_and(|c| ('\u{590}'..='\u{8ff}').contains(&c));
                let t: String = if rtl { t.chars().rev().filter(drawn).collect() } else { t.chars().filter(drawn).collect() };
                ours[at].1.push((list.glyphs.x[k], t));
            }
        }
    }
    ours.into_iter()
        .map(|(_, mut l)| {
            l.sort_by(|a, b| a.0.total_cmp(&b.0));
            l.into_iter().map(|c| c.1).collect()
        })
        .filter(|l: &String| !l.is_empty())
        .collect()
}

/// The lines whose ends are more than 1 pt from Word's: `!edges` has `LEFT RIGHT` of the drawn characters of each line
/// (Word's XPS puts the origin of a right-to-left run up to 0.3 pt off). With several layouts the missing fonts are another
/// one in each: how many lines (between those of the layouts), and the ends (or the middle) that no font moves: of each line
/// when the layouts have as many as Word, else of the lines together.
pub fn edges(record: &str, layouts: &[&Layout], out: &mut Outcome) -> Result<(), String> {
    let word = record
        .lines()
        .map(|l| {
            l.split(' ').map(number).collect::<Result<Vec<f64>, _>>()?.try_into().map_err(|_| "an edge line has two numbers".to_owned())
        })
        .collect::<Result<Vec<[f64; 2]>, String>>()?;
    let ours: Vec<Vec<[f64; 2]>> = layouts.iter().map(|l| ends(l)).collect();
    let sides: [fn(&[f64; 2]) -> f64; 3] = [|e| e[0], |e| e[1], |e| (e[0] + e[1]) / 2.0];
    let mut off = super::outside(word.len(), &ours.iter().map(Vec::len).collect::<Vec<_>>());
    let mut far = 0.0;
    let mut take = |by: f64, note: &dyn Fn() -> String, out: &mut Outcome| {
        if by > 1.0 {
            off += 1;
            far += jm::min(by, 100.0);
            out.note(note);
        }
    };
    if ours.iter().all(|o| o.len() == word.len()) {
        for (i, w) in word.iter().enumerate() {
            let fixed = sides.iter().filter(|s| ours.iter().all(|o| (s(&o[i]) - s(&ours[0][i])).abs() < 0.05));
            let by = fixed.map(|s| (s(w) - s(&ours[0][i])).abs()).fold(0.0, jm::max);
            let o = ours[0][i];
            take(by, &|| format!("line {:.2}–{:.2} (ours {:.2}–{:.2})", w[0], w[1], o[0], o[1]), out);
        }
    } else if ours.len() > 1 {
        for side in &sides[..2] {
            let mut done: Vec<f64> = Vec::new();
            for x in ours[0].iter().map(side) {
                let has = |o: &Vec<[f64; 2]>| o.iter().any(|e| (side(e) - x).abs() < 0.05);
                if ours.iter().all(has) && !done.iter().any(|d| (d - x).abs() < 0.05) {
                    done.push(x);
                    let by = word.iter().map(|w| (side(w) - x).abs()).fold(f64::INFINITY, jm::min);
                    take(by, &|| format!("no line of Word's has an end at {x:.2}"), out);
                }
            }
        }
    } else {
        for (w, o) in word.iter().zip(&ours[0]) {
            let by = jm::max((w[0] - o[0]).abs(), (w[1] - o[1]).abs());
            take(by, &|| format!("line {:.2}–{:.2} (ours {:.2}–{:.2})", w[0], w[1], o[0], o[1]), out);
        }
    }
    out.add("edges", off as f64);
    out.add("edges-sum", far);
    Ok(())
}

/// The left and the right end of the drawn characters of each line (pt).
fn ends(layout: &Layout) -> Vec<[f64; 2]> {
    let mut ours = Vec::new();
    for page in &layout.pages {
        for line in &page.lines {
            let chars = uo_docx_layout::hit::CharsView::of(page, line);
            let (mut a, mut b) = (f64::INFINITY, f64::NEG_INFINITY);
            for k in (0..chars.len()).filter(|&k| chars.w[k] > 0.0) {
                (a, b) = (jm::min(a, chars.x[k]), jm::max(b, chars.x[k] + chars.w[k]));
            }
            // the list number is not a character of the paragraph: the glyphs of the baseline outside its characters
            let (from, to) = (a, b);
            for item in &page.page.list.items {
                let Item::Glyphs { y, glyphs, face, size_pt, .. } = item else { continue };
                if (y - line.baseline).abs() >= 0.5 {
                    continue;
                }
                let font = layout.resources.faces.get(face.index()).and_then(|r| r.face.as_ref());
                for (cp, x, gid) in page.page.list.glyphs_of(*glyphs).filter(|g| g.1 < from - 0.5 || g.1 >= to) {
                    let w = font.map_or(0.0, |f| {
                        let gid = gid.unwrap_or_else(|| f.glyph_id(cp));
                        f64::from(f.advance_width(gid)) * size_pt * 20.0 / f64::from(f.metrics().units_per_em)
                    });
                    (a, b) = (jm::min(a, x), jm::max(b, x + w));
                }
            }
            ours.push([a / 20.0, b / 20.0]);
        }
    }
    ours
}

/// A character of the paragraph `#N …`, the family that draws it and its baseline (pt).
struct Drawn(u32, char, String, f64);

/// The characters of the paragraphs that start with `#N `.
fn numbered(layout: &Layout) -> Vec<Drawn> {
    let mut out: Vec<Drawn> = Vec::new();
    // the `#` whose number is being read, and the last number
    let (mut open, mut n) = (None, 0);
    for p in &layout.pages {
        let list = &p.page.list;
        for item in &list.items {
            let Item::Glyphs { face, glyphs, y, flags, run, .. } = item else { continue };
            let family = layout.resources.faces.get(face.index()).map(|f| String::from_utf16_lossy(layout.resources.symbols.get(f.family)));
            let family = family.unwrap_or_default();
            let s = glyphs.start as usize;
            let shaped = list.run(*run).filter(|_| flags.has(uo_render::types::RunFlags::SHAPED));
            let text: String = match shaped {
                Some(r) => String::from_utf16_lossy(list.text_of(r.text)).replace('\0', ""),
                None => list.glyphs.cp[s..s + glyphs.len as usize].iter().filter_map(|c| char::from_u32(*c)).collect(),
            };
            for c in text.chars() {
                match c {
                    '#' => (open, n) = (Some(out.len()), 0),
                    _ => match (c.to_digit(10), open) {
                        (Some(d), Some(at)) => {
                            n = 10 * n + d;
                            out[at].0 = n;
                        }
                        _ => open = None,
                    },
                }
                out.push(Drawn(n, c, family.clone(), y / 20.0));
            }
        }
    }
    out
}

/// The characters drawn with another font than Word's.
pub fn faces(record: &str, layout: &Layout, out: &mut Outcome) -> Result<(), String> {
    let ours = numbered(layout);
    let mut off = 0;
    for l in record.lines() {
        let [n, family, chars] = l.split('\t').collect::<Vec<_>>()[..] else { return Err(format!("!faces: \"{l}\"")) };
        let n: u32 = n.parse().map_err(|_| format!("!faces: \"{l}\""))?;
        for c in chars.chars().filter(|c| !is_js_space(*c)) {
            if !ours.iter().any(|d| d.0 == n && d.1 == c && d.2.eq_ignore_ascii_case(family)) {
                off += 1;
                let got = ours.iter().find(|d| d.0 == n && d.1 == c).map_or("not drawn", |d| &d.2);
                out.note(|| format!("#{n} U+{:04X}: Word {family}, ours {got}", u32::from(c)));
            }
        }
    }
    out.add("faces", f64::from(off));
    Ok(())
}

/// The lines whose height is more than 0.25 pt from Word's (its baselines come in steps of 0.12 pt, and a height is the
/// difference of two).
pub fn heights(record: &str, layout: &Layout, out: &mut Outcome) -> Result<(), String> {
    let ours = numbered(layout);
    let y = |n: u32| ours.iter().find(|d| d.0 == n && d.1 == '#').map(|d| d.3).ok_or_else(|| format!("no line #{n}"));
    let plain = y(1)? - y(0)?;
    let mut off = lines::Beyond::default();
    for l in record.lines() {
        let (n, word) = l.split_once(' ').ok_or_else(|| format!("!heights: \"{l}\""))?;
        let n: u32 = n.parse().map_err(|_| format!("!heights: \"{l}\""))?;
        let (got, word) = (y(n + 1)? - y(n - 1)? - plain, number(word)?);
        if (got - word).abs() > 0.25 {
            out.note(|| format!("#{n}: {got:.2} pt high (Word {word:.2})"));
        }
        off.take((got - word).abs(), 0.25);
    }
    off.record("heights", out);
    Ok(())
}
