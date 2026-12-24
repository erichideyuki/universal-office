//! The `!office` record: the pages Office made of a document, read from its PDF (points from the top left).
//!
//! ```text
//! look                        first line: the colours and styles below were read from the PDF (older records have none)
//! page W H
//! l Y X0 X1 SIZE TEXT LOOKS   a line of text: its baseline, its ends, the font size, the text without spaces
//! v X Y0 Y1 ANGLE SIZE TEXT LOOKS   a rotated line
//! o KIND X0 Y0 X1 Y1 PAINT    a path, image, shading or form (a metafile: the bounds of what it paints, and as PAINT
//!                             the place of the picture, `X0:Y0:X1:Y1`)
//! ```
//!
//! `=` stands for the number (or the paint) at the same place of the line of the same kind before it.
//!
//! `LOOKS`: `COUNT LOOK` (no space between) of each stretch of characters, joined by commas; the last has no count. A look
//! is `b`, `i` and `#RRGGBB`, and nothing for black and regular: `5,3b,i#FF0000`. Left out when all of the line is so.
//!
//! `PAINT` of a path: `FILL`, `/STROKE` or `FILL/STROKE` (RRGGBB), `~A:B` the dashes of the stroke (pt), `%N` the opacity
//! (of 255), `-` for a path that paints nothing. Left out for a path filled with black.
//!
//! `tools/conformance/word-extract.py` writes it.

use std::collections::HashMap;

use uo_docx::js::JsonValue;

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Page {
    pub w: f64,
    pub h: f64,
    pub lines: Vec<Line>,
    pub rotated: Vec<Rotated>,
    pub objects: Vec<Object>,
}

pub type Rgb = [u8; 3];

/// How a character is drawn.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Look {
    pub bold: bool,
    pub italic: bool,
    pub colour: Rgb,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Line {
    pub y: f64,
    pub x0: f64,
    pub x1: f64,
    pub size: f64,
    pub text: String,
    /// of each character of `text`; empty when the record has none
    pub looks: Vec<Look>,
}

/// A line of rotated text: its baseline is the vertical `x`, `y0`–`y1` the origins of its first and last characters.
#[derive(Debug, Clone, PartialEq)]
pub struct Rotated {
    pub x: f64,
    pub y0: f64,
    pub y1: f64,
    pub angle: f64,
    pub size: f64,
    pub text: String,
    pub looks: Vec<Look>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Object {
    pub kind: String,
    pub x0: f64,
    pub y0: f64,
    pub x1: f64,
    pub y1: f64,
    /// of a path, when the record has the looks
    pub paint: Option<Paint>,
    /// of a metafile: the place of the picture
    pub frame: Option<[f64; 4]>,
}

/// What a path paints.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Paint {
    pub fill: Option<Rgb>,
    pub stroke: Option<Rgb>,
    /// the lengths of the dashes and the gaps (pt); empty: a solid stroke
    pub dash: Vec<f64>,
    /// of 255
    pub opacity: u8,
}

/// `RRGGBB`.
#[must_use]
pub fn rgb(hex: &str) -> Option<Rgb> {
    let v = u32::from_str_radix(hex, 16).ok().filter(|_| hex.len() == 6)?.to_be_bytes();
    Some([v[1], v[2], v[3]])
}

/// The largest difference of a channel.
#[must_use]
pub fn apart(a: Rgb, b: Rgb) -> u8 {
    a.iter().zip(&b).map(|(x, y)| x.abs_diff(*y)).max().unwrap_or(0)
}

/// The look of each of `n` characters.
fn looks(text: &str, n: usize) -> Option<Vec<Look>> {
    let mut out = Vec::with_capacity(n);
    for (i, run) in text.split(',').enumerate() {
        let digits = run.len() - run.trim_start_matches(|c: char| c.is_ascii_digit()).len();
        let (count, mut look) = run.split_at(digits);
        let mut l = Look::default();
        for (mark, on) in [('b', &mut l.bold), ('i', &mut l.italic)] {
            if let Some(rest) = look.strip_prefix(mark) {
                (look, *on) = (rest, true);
            }
        }
        if !look.is_empty() {
            l.colour = rgb(look.strip_prefix('#')?)?;
        }
        let last = i == text.matches(',').count();
        let count = if last && count.is_empty() { n.checked_sub(out.len())? } else { count.parse().ok()? };
        out.extend(std::iter::repeat_n(l, count));
    }
    // the stretch at the end that is black and regular is not written
    (out.len() <= n).then(|| {
        out.resize(n, Look::default());
        out
    })
}

fn paint(text: &str) -> Option<Paint> {
    let (text, opacity) = text.split_once('%').map_or(Some((text, 255)), |(t, o)| Some((t, o.parse().ok()?)))?;
    let (text, dash) = text
        .split_once('~')
        .map_or(Some((text, Vec::new())), |(t, d)| Some((t, d.split(':').map(str::parse).collect::<Result<_, _>>().ok()?)))?;
    let (fill, stroke) = text.split_once('/').unwrap_or((text, ""));
    let colour = |t: &str| if t.is_empty() || t == "-" { Some(None) } else { rgb(t).map(Some) };
    Some(Paint { fill: colour(fill)?, stroke: colour(stroke)?, dash, opacity })
}

/// Whether the colours and the styles of a record were read.
#[must_use]
pub fn has_looks(record: &str) -> bool {
    record.lines().next() == Some("look")
}

/// Reads a record.
pub fn parse(text: &str) -> Result<Vec<Page>, String> {
    let mut pages: Vec<Page> = Vec::new();
    let mut last: HashMap<(char, usize), f64> = HashMap::new();
    let black = Paint { fill: Some([0; 3]), opacity: 255, ..Paint::default() };
    let mut painted = black.clone();
    let mut has_looks = false;
    for (n, line) in text.lines().enumerate() {
        let bad = || format!("!office line {}: \"{line}\"", n + 1);
        if n == 0 && line == "look" {
            has_looks = true;
            continue;
        }
        let (kind, rest) = line.split_once(' ').ok_or_else(bad)?;
        let f: Vec<&str> = rest.split(' ').collect();
        let mut num = |i: usize| {
            let at = (kind.chars().next().unwrap_or(' '), i);
            let v = match *f.get(i).ok_or_else(bad)? {
                "=" => *last.get(&at).ok_or_else(bad)?,
                s => s.parse().map_err(|_| bad())?,
            };
            last.insert(at, v);
            Ok::<f64, String>(v)
        };
        if kind == "page" {
            pages.push(Page { w: num(0)?, h: num(1)?, ..Page::default() });
            continue;
        }
        let page = pages.last_mut().ok_or_else(bad)?;
        // the text at field `i`, and its looks
        let text_at = |i: usize| {
            let text = (*f.get(i).ok_or_else(bad)?).to_owned();
            let looks = match f.get(i + 1) {
                _ if !has_looks => Vec::new(),
                None => vec![Look::default(); text.chars().count()],
                Some(l) => looks(l, text.chars().count()).ok_or_else(bad)?,
            };
            Ok::<_, String>((text, looks))
        };
        match kind {
            "l" => {
                let (text, looks) = text_at(4)?;
                page.lines.push(Line { y: num(0)?, x0: num(1)?, x1: num(2)?, size: num(3)?, text, looks });
            }
            "v" => {
                let (text, looks) = text_at(5)?;
                page.rotated.push(Rotated { x: num(0)?, y0: num(1)?, y1: num(2)?, angle: num(3)?, size: num(4)?, text, looks });
            }
            "o" => {
                let is_path = has_looks && f[0] == "path";
                if is_path {
                    match f.get(5) {
                        None => painted = black.clone(),
                        Some(&"=") => {}
                        Some(p) => painted = paint(p).ok_or_else(bad)?,
                    }
                }
                let paint = is_path.then(|| painted.clone());
                let frame = match f.get(5).filter(|_| f[0] == "form") {
                    Some(at) => Some(
                        at.split(':')
                            .map(str::parse)
                            .collect::<Result<Vec<f64>, _>>()
                            .ok()
                            .and_then(|v| v.try_into().ok())
                            .ok_or_else(bad)?,
                    ),
                    None => None,
                };
                page.objects.push(Object { kind: f[0].to_owned(), x0: num(1)?, y0: num(2)?, x1: num(3)?, y1: num(4)?, paint, frame });
            }
            _ => return Err(bad()),
        }
    }
    Ok(pages)
}

/// The record of a `.word.json` (`pdftext.extract`: `{"pages": [{w, h, lines, vlines?, objs?}]}`).
pub fn from_json(json: &str) -> Result<String, String> {
    use std::fmt::Write as _;
    fn get<'a>(v: &'a JsonValue, k: &str) -> Option<&'a JsonValue> {
        if let JsonValue::Object(o) = v { o.get(k) } else { None }
    }
    fn list<'a>(v: &'a JsonValue, k: &str) -> &'a [JsonValue] {
        if let Some(JsonValue::Array(a)) = get(v, k) { a } else { &[] }
    }
    let num = |v: &JsonValue, k: &str| match get(v, k) {
        Some(JsonValue::Num(n)) => Ok(*n),
        _ => Err(format!("no number \"{k}\"")),
    };
    let text = |v: &JsonValue, k: &str| match get(v, k) {
        Some(JsonValue::Str(s)) => Ok(String::from_utf16_lossy(s.units()).replace(['\n', '\r', ' '], "")),
        _ => Err(format!("no text \"{k}\"")),
    };
    let v = uo_docx::read::json_parse::parse(json).ok_or("not JSON")?;
    let mut out = String::new();
    let mut last: HashMap<(char, usize), f64> = HashMap::new();
    // a number, or `=` when the line of the same kind before it has the same
    let mut n = |kind: char, i: usize, v: f64| {
        if last.insert((kind, i), v) == Some(v) { "=".to_owned() } else { v.to_string() }
    };
    for p in list(&v, "pages") {
        let _ = writeln!(out, "page {} {}", num(p, "w")?, num(p, "h")?);
        for l in list(p, "lines") {
            let at = [n('l', 0, num(l, "y")?), n('l', 1, num(l, "x0")?), n('l', 2, num(l, "x1")?), n('l', 3, num(l, "size")?)];
            let _ = writeln!(out, "l {} {}", at.join(" "), text(l, "text")?);
        }
        for l in list(p, "vlines") {
            let at = [num(l, "x")?, num(l, "y0")?, num(l, "y1")?, num(l, "angle")?, num(l, "size")?];
            let _ = writeln!(out, "v {} {} {} {} {} {}", at[0], at[1], at[2], at[3], at[4], text(l, "text")?);
        }
        for o in list(p, "objs") {
            let at = [n('o', 1, num(o, "x0")?), n('o', 2, num(o, "y0")?), n('o', 3, num(o, "x1")?), n('o', 4, num(o, "y1")?)];
            let _ = writeln!(out, "o {} {}", text(o, "t")?, at.join(" "));
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_json_extraction_reads_back() {
        let json = r#"{"pages":[{"w":595.32,"h":841.92,"lines":[{"y":81.12,"x0":85.1,"x1":135.25,"size":11.04,"text":"Antes Hxg"}],
            "vlines":[{"x":1,"y0":2,"y1":3,"angle":90,"size":4,"text":"v"}],"objs":[{"t":"path","x0":1,"y0":2.5,"x1":3,"y1":4}]}]}"#;
        let p = super::parse(&super::from_json(json).unwrap()).unwrap();
        assert_eq!((p.len(), p[0].w, p[0].lines[0].text.as_str(), p[0].objects[0].y0), (1, 595.32, "AntesHxg", 2.5));
        assert!(super::parse("l 1 2 3 4 x").is_err());
    }

    #[test]
    fn the_looks_and_the_paint_read_back() {
        let p = super::parse(
            "look\npage 9 9\nl 1 2 3 4 abcde 1,2bi#FF0001,1\nl 1 2 3 4 ab b\no path 1 1 2 2\no path = = = = /00FF00~3:1%9\no path 0 0 1 1 =\no image 0 0 1 1\no form 1 1 2 2 0:0.5:3:4",
        )
        .unwrap();
        let (l, o) = (&p[0].lines, &p[0].objects);
        let red = super::Look { bold: true, italic: true, colour: [255, 0, 1] };
        assert_eq!((l[0].looks.len(), l[0].looks[1], l[0].looks[2], l[0].looks[3].bold, l[0].looks[4].bold), (5, red, red, false, false));
        assert!(l[1].looks.iter().all(|k| k.bold));
        assert_eq!(o[0].paint.as_ref().unwrap().fill, Some([0; 3]));
        let line = super::Paint { fill: None, stroke: Some([0, 255, 0]), dash: vec![3.0, 1.0], opacity: 9 };
        assert_eq!((&o[1].paint, &o[2].paint, &o[3].paint), (&Some(line.clone()), &Some(line), &None));
        assert_eq!((o[3].frame, o[4].frame), (None, Some([0.0, 0.5, 3.0, 4.0])));
        assert!(super::parse("look\npage 9 9\nl 1 2 3 4 ab 3b").is_err());
        assert!(super::parse("look\npage 9 9\no form 1 1 2 2 0:1").is_err());
    }
}
