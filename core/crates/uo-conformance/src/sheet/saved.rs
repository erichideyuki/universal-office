//! `!saved`: the rows and cells of the worksheet Excel wrote, against the ones the session writes.
//!
//! ```text
//! row 3 customHeight=1 ht=19.5            a row and its attributes; the height within a pixel (Excel snaps it)
//! A3<tab>1<tab>7                          a cell: its style, its value
//! B3<tab><tab>=A3*2                       a formula: its value is compared by the steps
//! ```
//!
//! `saved` counts the lines missing or left over (or, when there is none, 1 for another order), `saved-heights` adds up how
//! far the heights are (pt, at most 20 each).

use uo_jsnum::math::{abs, min};
use uo_opc::package::{OpenOptions, Package};
use uo_xlsx::session::Session;

use crate::Outcome;

pub fn check(s: &mut Session, record: &str, out: &mut Outcome) -> Result<(), String> {
    // Excel writes every sheet anew
    s.dirty_sheets.insert(0);
    let bytes = s.save().map_err(|e| e.to_string())?;
    let pkg = Package::open(&bytes, &uo_opc::Limits::DEFAULT, &OpenOptions::default()).map_err(|e| e.to_string())?;
    let part = pkg.require("xl/worksheets/sheet1.xml").map_err(|e| e.to_string())?;
    let ours = lines(&String::from_utf8_lossy(part));
    let (mut left, mut heights) = (ours.clone(), 0.0);
    let (mut missing, mut first) = (0, None);
    for l in record.lines() {
        let (line, height) = height(l)?;
        // every line is taken once: a line written twice is not the same as one
        let Some(i) = left.iter().position(|o| o.0 == line && o.1.is_some() == height.is_some()) else {
            missing += 1;
            first.get_or_insert_with(|| format!("no \"{l}\""));
            continue;
        };
        let by = abs(left.remove(i).1.unwrap_or(0.0) - height.unwrap_or(0.0));
        if by >= PIXEL {
            heights += min(by, 20.0);
            first.get_or_insert_with(|| format!("a height {by} pt from \"{l}\""));
        }
    }
    let order = missing + left.len() == 0 && !record.lines().map(|l| height(l).map(|l| l.0)).eq(ours.iter().map(|o| Ok(o.0.clone())));
    out.add("saved", (missing + left.len() + usize::from(order)) as f64);
    out.add("saved-heights", heights);
    if let Some(what) =
        first.or_else(|| left.first().map(|l| format!("\"{}\", not in Excel", l.0))).or(order.then(|| "another order".into()))
    {
        out.note(|| format!("saved: {what}"));
    }
    Ok(())
}

/// A screen pixel (pt).
const PIXEL: f64 = 0.75;

/// A line without its height, and the height.
fn height(line: &str) -> Result<(String, Option<f64>), String> {
    match line.split_once(" ht=") {
        Some((l, h)) if l.starts_with("row ") => Ok((l.to_owned(), Some(super::num(h)?))),
        _ => Ok((line.to_owned(), None)),
    }
}

fn attr<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    let rest = tag.split_once(&format!(" {name}=\""))?.1;
    rest.split_once('"').map(|(v, _)| v)
}

/// The text of the element `name` in `body`.
fn text<'a>(body: &'a str, name: &str) -> Option<&'a str> {
    let rest = body.split_once(&format!("<{name}")).filter(|(_, r)| r.starts_with([' ', '>', '/']))?.1;
    let (tag, rest) = rest.split_once('>')?;
    if tag.ends_with('/') { Some("") } else { rest.split_once(&format!("</{name}>")).map(|(t, _)| t) }
}

/// The `<sheetData>` of a worksheet as the lines of a record.
fn lines(xml: &str) -> Vec<(String, Option<f64>)> {
    let mut out = Vec::new();
    let data = xml.split_once("<sheetData").and_then(|(_, r)| r.split_once("</sheetData>")).map_or("", |(d, _)| d);
    for row in data.split("<row").skip(1) {
        let (tag, cells) = row.split_once('>').unwrap_or((row, ""));
        let mut line = format!("row {}", attr(tag, "r").unwrap_or("?"));
        for a in ["customHeight", "hidden", "s", "customFormat"] {
            if let Some(v) = attr(tag, a) {
                line += &format!(" {a}={v}");
            }
        }
        out.push((line, attr(tag, "ht").and_then(|h| h.parse().ok())));
        for cell in cells.split("<c ").skip(1) {
            let (tag, body) = cell.split_once('>').unwrap_or((cell, ""));
            let tag = format!(" {tag}");
            let value = match text(body, "f") {
                Some(f) => format!("={f}"),
                None => text(body, "v").unwrap_or_default().to_owned(),
            };
            let line = format!("{}\t{}\t{value}", attr(&tag, "r").unwrap_or("?"), attr(&tag, "s").unwrap_or_default());
            out.push((line.trim_end_matches('\t').to_owned(), None));
        }
    }
    out
}
