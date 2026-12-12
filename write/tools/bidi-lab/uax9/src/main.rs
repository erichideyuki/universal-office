//! unicode-bidi 0.3.18 over UTF-16, explicit paragraph level (or P2/P3 when `para` is null), our own L1 step and the
//! crate's static L2 (`reorder_visual`). Input: a JSON array of jobs
//! `{ "text": [u16], "para": 0 | 1 | null, "lines": [[start, end]], "l1": "uax9" | "none" | "seg" | "trail" }`.
//! Output: per job `{ "para": level, "classes": ["L", ...], "lines": [{ "levels": [..], "visual": [abs index] }] }`.
use serde_json::{json, Value};
use unicode_bidi::utf16::BidiInfo;
use unicode_bidi::{BidiClass, Level};

fn main() {
    let path = std::env::args().nth(1).expect("jobs.json");
    let jobs: Value = serde_json::from_str(&std::fs::read_to_string(path).expect("read")).expect("json");
    let mut out = Vec::new();
    for job in jobs.as_array().expect("array") {
        let text: Vec<u16> = job["text"].as_array().unwrap().iter().map(|v| v.as_u64().unwrap() as u16).collect();
        let para = job["para"].as_u64().map(|l| Level::new(l as u8).unwrap());
        let l1 = job["l1"].as_str().unwrap_or("uax9");
        let info = BidiInfo::new(&text, para);
        let para_level = info.paragraphs.first().map(|p| p.level).unwrap_or(Level::ltr());
        let classes: Vec<String> = if job["noClasses"].as_bool() == Some(true) { Vec::new() } else { info.original_classes.iter().map(|c| format!("{c:?}")).collect() };
        let mut lines = Vec::new();
        let per_line = job["perLine"].as_bool() == Some(true);
        for ln in job["lines"].as_array().unwrap() {
            let (s, e) = (ln[0].as_u64().unwrap() as usize, ln[1].as_u64().unwrap() as usize);
            let mut levels: Vec<Level>;
            if per_line {
                // the line resolved as a paragraph of its own, the explicit embeddings/isolates still open at its
                // start re-opened in front of it
                let mut sub = open_at(&text, s);
                let k = sub.len();
                sub.extend_from_slice(&text[s..e]);
                let li = BidiInfo::new(&sub, Some(para_level));
                levels = li.levels[k..].to_vec();
                apply_l1(&li.original_classes[k..], &mut levels, para_level, l1);
            } else {
                levels = info.levels[s..e].to_vec();
                apply_l1(&info.original_classes[s..e], &mut levels, para_level, l1);
            }
            let visual: Vec<usize> = BidiInfo::reorder_visual(&levels).into_iter().map(|i| i + s).collect();
            lines.push(json!({ "levels": levels.iter().map(|l| l.number()).collect::<Vec<_>>(), "visual": visual }));
        }
        out.push(json!({ "para": para_level.number(), "classes": classes, "lines": lines }));
    }
    println!("{}", Value::Array(out));
}

/// The explicit embedding/override/isolate initiators still open before `end` (X1–X8 stack, as code units).
fn open_at(text: &[u16], end: usize) -> Vec<u16> {
    let isolate = |u: u16| matches!(u, 0x2066..=0x2068);
    let mut stack: Vec<u16> = Vec::new();
    for &u in &text[..end] {
        match u {
            0x202a | 0x202b | 0x202d | 0x202e | 0x2066 | 0x2067 | 0x2068 => stack.push(u),
            0x202c if stack.last().is_some_and(|&t| !isolate(t)) => {
                stack.pop();
            }
            0x2069 if stack.iter().any(|&t| isolate(t)) => {
                while let Some(t) = stack.pop() {
                    if isolate(t) {
                        break;
                    }
                }
            }
            _ => {}
        }
    }
    stack
}

/// UAX #9 L1 over one line: segment separators (S) and paragraph separators (B), any sequence of whitespace/isolate
/// formatters before them, and the same sequence at the end of the line go to the paragraph level. The characters X9
/// removed (embeddings, overrides, PDF, BN) are part of those sequences. `seg` = only the S/B part, `trail` = only the
/// end of the line, `none` = no L1.
fn apply_l1(classes: &[BidiClass], levels: &mut [Level], para: Level, mode: &str) {
    use BidiClass::*;
    let ws_like = |c: BidiClass| matches!(c, WS | FSI | LRI | RLI | PDI | LRE | RLE | LRO | RLO | PDF | BN);
    let (seg, trail) = match mode {
        "none" => (false, false),
        "seg" => (true, false),
        "trail" => (false, true),
        _ => (true, true),
    };
    if seg {
        for i in 0..classes.len() {
            if matches!(classes[i], S | B) {
                levels[i] = para;
                let mut j = i;
                while j > 0 && ws_like(classes[j - 1]) {
                    j -= 1;
                    levels[j] = para;
                }
            }
        }
    }
    if trail {
        let mut j = classes.len();
        while j > 0 && ws_like(classes[j - 1]) {
            j -= 1;
            levels[j] = para;
        }
    }
}
