//! Right-to-left text and the fonts Excel falls back to.

use std::collections::BTreeMap;

use uo_fonts::catalog::script_fallbacks::{FallbackStyle, OfficeApp, script_fallbacks, script_of};
use uo_jsnum::math::min;
use uo_testkit::corpus::Case;
use uo_text::bidi::{BaseDirection, BidiParagraph, BidiRules, BidiScratch, line_levels, line_visual_to_logical, mirror, resolve_utf16};
use uo_xlsx::export::{PdfFont, PrintedRun};
use uo_xlsx::session::{Session, SessionOpts};

use super::{a1, fields, num, print, words};
use crate::Outcome;

/// The ends of a printed line are Excel's within this (pt).
const TOL: f64 = 1.0;

/// `!order`: the printed lines of the cells, in the order of the rows.
///
/// ```text
/// 1!C5<tab>L0..6 R14..7<tab>x:357.26<tab>m:4,9<tab>p:12
/// ```
///
/// The cell, with the number of its sheet; the UTF-16 units of the text from left to right, in stretches of one
/// direction; the left end of the line on the page; the units Excel drew mirrored, and the ones it could have mirrored
/// and did not. A wrapped cell has a line for each of its own; `@` before the first unit of a line.
///
/// The distances are of a cell: `1!C5:order`, its lines in another order; `:mirrored`, its characters mirrored otherwise;
/// `:moved`, how far the ends of its lines are (pt, at most 50 each).
pub fn order(case: &Case, record: &str, fonts: &[PdfFont], out: &mut Outcome) -> Result<(), String> {
    let bytes = super::workbook(case)?.ok_or("no workbook")?;
    let mut s = Session::open(&bytes, SessionOpts::default(), uo_calc::RandomSource::seeded(1)).map_err(|e| e.to_string())?;
    let mut lines: Vec<(String, Vec<String>)> = Vec::new();
    for l in record.lines() {
        let mut f = fields(l);
        let cell = f.remove(0);
        lines.push((cell, f));
    }
    let mut k = 0;
    while let Some((cell, _)) = lines.get(k) {
        let n = lines[k..].iter().take_while(|(c, _)| c == cell).count();
        let (sheet, r) = cell.split_once('!').ok_or("a cell is SHEET!REF")?;
        let sheet = sheet.parse::<usize>().ok().and_then(|n| n.checked_sub(1)).ok_or("the sheets are numbers from 1")?;
        s.select_sheet(sheet);
        let (col, row) = a1(r)?;
        let text = s.bar_text(sheet, col, row).edit;
        let ix = uo_calc::SheetIx(u32::try_from(sheet).map_err(|e| e.to_string())?);
        let xf = uo_jsnum::conv::to_uint32(s.book.store.style_at(ix, row - 1, col - 1)) as usize;
        let reading = s.styles.xfs.get(xf).map_or(0, |x| x.reading_order);
        let visual: Vec<&[String]> = lines[k..k + n].iter().map(|(_, f)| f.as_slice()).collect();
        let (w, m, first) = cell_order(&text, uo_xlsx::view::base_is_rtl(reading, &text), &visual)?;
        out.add(format!("{cell}:order"), f64::from(w));
        out.add(format!("{cell}:mirrored"), f64::from(m));
        if let Some(first) = first {
            out.note(|| format!("{cell} {first}"));
        }
        k += n;
    }
    ends(case, &lines, fonts, out)
}

/// Lines in another order and characters mirrored otherwise, of one cell.
fn cell_order(text: &[u16], rtl: bool, lines: &[&[String]]) -> Result<(u32, u32, Option<String>), String> {
    let (mut p, mut scratch) = (BidiParagraph::default(), BidiScratch::new());
    let base = if rtl { BaseDirection::Rtl } else { BaseDirection::Ltr };
    resolve_utf16(text, base, &[], &[], &BidiRules::EXCEL, &mut scratch, &mut p);
    let len = u32::try_from(text.len()).map_err(|e| e.to_string())?;
    let wanted = lines.iter().map(|f| stretches(f.first().map_or("", String::as_str))).collect::<Result<Vec<_>, _>>()?;
    let (mut levels, mut order) = (Vec::new(), Vec::new());
    let (mut wrong, mut mirrored, mut first) = (0, 0, None);
    for (i, ((start, want), f)) in wanted.iter().zip(lines).enumerate() {
        let end = wanted.get(i + 1).map_or(len, |l| l.0);
        line_levels(&p, *start..end, &mut scratch, &mut levels);
        line_visual_to_logical(&p, *start..end, &mut scratch, &mut order);
        let level = |o: u32| levels.get((o - start) as usize).is_some_and(|l| l.is_rtl());
        // the units Excel drew: it draws no control character, and a tab has no ink to tell its direction
        let tab = |o: u32| text.get(o as usize) == Some(&9);
        let want: Vec<(u32, bool)> = want.iter().copied().filter(|w| !tab(w.0)).collect();
        let got: Vec<(u32, bool)> = order.iter().filter(|o| want.iter().any(|w| w.0 == **o)).map(|&o| (o, level(o))).collect();
        if got != want {
            wrong += 1;
            first.get_or_insert_with(|| format!("line {} is {}, Excel {}", i + 1, written(&got), f[0]));
        }
        for x in f.iter().skip(1) {
            let Some((kind @ ("m" | "p"), list)) = x.split_once(':') else { continue };
            for o in list.split(',') {
                let o: u32 = o.parse().map_err(|_| format!("\"{o}\" is not a unit"))?;
                let c = text.get(o as usize).map_or(0, |u| u32::from(*u));
                if (kind == "m") != (level(o) && mirror(c).is_some()) {
                    mirrored += 1;
                    first.get_or_insert_with(|| format!("unit {o} is {}mirrored in Excel", if kind == "m" { "" } else { "not " }));
                }
            }
        }
    }
    Ok((wrong, mirrored, first))
}

/// `@56 L0..6 R14..7`: the first unit and the units in visual order, each with whether it runs right to left.
fn stretches(s: &str) -> Result<(u32, Vec<(u32, bool)>), String> {
    let bad = || format!("\"{s}\" is not a visual order");
    let (mut start, mut out) = (0, Vec::new());
    for w in words(s) {
        if let Some(at) = w.strip_prefix('@') {
            start = at.parse().map_err(|_| bad())?;
            continue;
        }
        let rtl = w.starts_with('R');
        let range = w.strip_prefix(['L', 'R']).ok_or_else(bad)?;
        let (a, b) = range.split_once("..").unwrap_or((range, range));
        let (a, b): (u32, u32) = (a.parse().map_err(|_| bad())?, b.parse().map_err(|_| bad())?);
        if a <= b {
            out.extend((a..=b).map(|o| (o, rtl)));
        } else {
            out.extend((b..=a).rev().map(|o| (o, rtl)));
        }
    }
    Ok((start, out))
}

fn written(units: &[(u32, bool)]) -> String {
    let mut out: Vec<(bool, u32, u32)> = Vec::new();
    for &(o, rtl) in units {
        match out.last_mut() {
            Some(s) if s.0 == rtl && (if rtl { o + 1 == s.2 } else { o == s.2 + 1 }) => s.2 = o,
            _ => out.push((rtl, o, o)),
        }
    }
    let one = |&(rtl, a, b): &(bool, u32, u32)| {
        let d = if rtl { 'R' } else { 'L' };
        if a == b { format!("{d}{a}") } else { format!("{d}{a}..{b}") }
    };
    out.iter().map(one).collect::<Vec<_>>().join(" ")
}

/// The left end of the printed lines (`x:`): the n-th line down the page of a sheet is the n-th of its lines here.
fn ends(case: &Case, lines: &[(String, Vec<String>)], fonts: &[PdfFont], out: &mut Outcome) -> Result<(), String> {
    let mut sheets: Vec<(&str, Vec<(&str, f64)>)> = Vec::new();
    for (cell, f) in lines {
        let Some(x) = f.iter().find_map(|x| x.strip_prefix("x:")) else { continue };
        let sheet = cell.split_once('!').map_or("", |c| c.0);
        if sheets.last().is_none_or(|s| s.0 != sheet) {
            sheets.push((sheet, Vec::new()));
        }
        if let Some(s) = sheets.last_mut() {
            s.1.push((cell, num(x)?));
        }
    }
    if sheets.is_empty() {
        return Ok(());
    }
    let pages = print::printed(case, fonts)?;
    out.add("pages", pages.len().abs_diff(sheets.len()) as f64);
    let mut lost = 0;
    let mut moved: BTreeMap<&str, f64> = BTreeMap::new();
    for ((_, want), page) in sheets.iter().zip(&pages) {
        let mut runs: Vec<&PrintedRun> = page.runs.iter().collect();
        runs.sort_by(|a, b| a.base.total_cmp(&b.base));
        lost += runs.len().abs_diff(want.len());
        for ((cell, x), run) in want.iter().zip(&runs) {
            if (run.x - x).abs() > TOL {
                *moved.entry(cell).or_default() += min((run.x - x).abs(), 50.0);
                out.note(|| format!("{cell} starts at {}, Excel {x} ({})", run.x, run.text));
            }
        }
    }
    out.add("runs", lost as f64);
    for (cell, by) in moved {
        out.add(format!("{cell}:moved"), by);
    }
    Ok(())
}

/// `!faces`: for a font of the cell, the font Excel drew each character with.
///
/// ```text
/// Cambria<tab>serif<tab>Segoe UI Historic<tab>ሀለሐ
/// ```
///
/// The engine answers with a list: Excel's font is its first one, or the second where the first is a font Office
/// downloads. `faces:FONT` counts the characters another font would draw.
pub fn faces(record: &str, out: &mut Outcome) -> Result<(), String> {
    let mut wrong: BTreeMap<String, u32> = BTreeMap::new();
    for l in record.lines() {
        let f = fields(l);
        let [font, kind, family, chars] = &f[..] else { return Err("a line is FONT, serif or sans, FONT, CHARACTERS".into()) };
        let style = FallbackStyle { serif: kind == "serif", slot_named: false };
        for c in chars.chars() {
            let list = script_of(u32::from(c)).map_or(&[][..], |s| script_fallbacks(OfficeApp::Excel, s, style));
            if list.first() != Some(&family.as_str()) && !(list.len() == 2 && list[1] == family) {
                *wrong.entry(font.clone()).or_default() += 1;
                out.note(|| format!("{c} of {font} is {family} in Excel, {list:?} here"));
            }
        }
    }
    for (font, n) in wrong {
        out.add(format!("faces:{}", font.replace(' ', "_")), f64::from(n));
    }
    Ok(())
}
