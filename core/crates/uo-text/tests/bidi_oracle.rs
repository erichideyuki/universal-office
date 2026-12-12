//! Replay of the bidi oracle (Word, PowerPoint and Excel 365, round 1: `core/tests/fixtures/bidi-oracle`, 183 fixtures,
//! lab `write/tools/bidi-lab`) under each app's preset, at 100%. What is compared is what the fixtures observe
//! (`compare.mjs` `compareOne`): per line (the app's own line ranges, so line breaking never counts), the visual order
//! of the units the app drew and the direction parity of each — a tab's parity is not compared (no ink), Excel's tabs
//! not at all. The mirroring the app showed must be Bidi_Mirroring_Glyph at an odd level.
#![cfg(feature = "bidi")]
#![allow(clippy::unwrap_used, clippy::panic, clippy::expect_used)]

#[path = "support/json.rs"]
mod json;

use json::J;
use uo_text::bidi::{
    BaseDirection, BidiParagraph, BidiRules, BidiScratch, Dir, DirectionSpan, RunSpan, SpanKind, line_levels, line_visual_to_logical,
    mirror, resolve_utf16,
};

fn num(j: &J, key: &str) -> u32 {
    j.get(key).and_then(J::num).unwrap_or_else(|| panic!("no number {key}")) as u32
}

fn preset(app: &str) -> BidiRules {
    match app {
        "word" => BidiRules::WORD,
        "ppt" => BidiRules::POWERPOINT,
        "xl" | "xl-context" => BidiRules::EXCEL,
        _ => panic!("app {app}"),
    }
}

/// `segs` of compare.mjs: the visual sequence as `L a..b` / `R b..a` segments.
fn segs(vis: &[(u32, u32)]) -> String {
    let mut out: Vec<(u32, u32, u32)> = Vec::new();
    for &(o, p) in vis {
        match out.last_mut() {
            Some(s) if s.0 == p && ((p == 0 && o == s.2 + 1) || (p == 1 && o + 1 == s.2)) => s.2 = o,
            _ => out.push((p, o, o)),
        }
    }
    out.iter()
        .map(|&(p, b, e)| format!("{}{}", if p == 1 { 'R' } else { 'L' }, if b == e { b.to_string() } else { format!("{b}..{e}") }))
        .collect::<Vec<_>>()
        .join(" ")
}

/// The mismatches of one fixture (empty when it matches).
fn replay(fx: &J, scratch: &mut BidiScratch, p: &mut BidiParagraph) -> Vec<String> {
    let app = fx.get("app").and_then(J::str).unwrap();
    let text: Vec<u16> = fx.get("text").and_then(J::str).unwrap().encode_utf16().collect();
    let len = u32::try_from(text.len()).unwrap();
    let base = match fx.get("base").and_then(J::str).unwrap() {
        "rtl" => BaseDirection::Rtl,
        "ltr" => BaseDirection::Ltr,
        _ => BaseDirection::FirstStrong { default: Dir::Ltr },
    };
    let runs: Vec<RunSpan> = fx
        .get("runs")
        .unwrap()
        .arr()
        .iter()
        .map(|r| RunSpan { range: num(r, "start")..num(r, "end"), rtl: r.get("rtl") == Some(&J::Bool(true)) })
        .collect();
    let spans: Vec<DirectionSpan> = fx
        .get("spans")
        .unwrap()
        .arr()
        .iter()
        .map(|s| {
            let dir = if s.get("dir").and_then(J::str) == Some("rtl") { Dir::Rtl } else { Dir::Ltr };
            let kind = match s.get("kind").and_then(J::str).unwrap() {
                "dir" => SpanKind::Embed(dir),
                "bdo" => SpanKind::Override(dir),
                k => panic!("span kind {k}"),
            };
            DirectionSpan { range: num(s, "start")..num(s, "end"), kind }
        })
        .collect();
    resolve_utf16(&text, base, &runs, &spans, &preset(app), scratch, p);

    let lines = fx.get("lines").unwrap().arr();
    let starts: Vec<u32> =
        lines.iter().enumerate().map(|(k, l)| if k == 0 { 0 } else { l.get("range").unwrap().arr()[0].num().unwrap() as u32 }).collect();
    let mut diffs = Vec::new();
    let (mut levels, mut order) = (Vec::new(), Vec::new());
    let is_tab = |o: u32| text.get(o as usize) == Some(&9);
    for (k, ln) in lines.iter().enumerate() {
        let s = starts[k];
        let e = starts.get(k + 1).copied().unwrap_or(len);
        line_levels(p, s..e, scratch, &mut levels);
        line_visual_to_logical(p, s..e, scratch, &mut order);
        let want: Vec<(u32, u32)> = ln
            .get("visual")
            .unwrap()
            .arr()
            .iter()
            .map(|v| (v.arr()[0].num().unwrap() as u32, v.arr()[1].num().unwrap() as u32))
            .filter(|&(o, _)| !(app.starts_with("xl") && is_tab(o)))
            .collect();
        let got: Vec<(u32, u32)> = order
            .iter()
            .copied()
            .filter(|o| want.iter().any(|w| w.0 == *o))
            .map(|o| (o, u32::from(levels[(o - s) as usize].is_rtl())))
            .collect();
        let same = got.len() == want.len() && got.iter().zip(&want).all(|(g, w)| g.0 == w.0 && (g.1 == w.1 || is_tab(g.0)));
        if !same {
            diffs.push(format!("line {k}: app {}\n              got {}", segs(&want), segs(&got)));
        }
    }
    // the mirroring the app showed: Bidi_Mirroring_Glyph at an odd level, never at an even one
    for m in fx.get("mirrors").unwrap().arr() {
        let offset = num(m, "offset");
        let parity = num(m, "parity");
        // null: the lab could not tell (the font has one glyph for both)
        let Some(&J::Bool(mirrored)) = m.get("mirrored") else { continue };
        let cp = u32::from(text[offset as usize]);
        if mirrored != (parity == 1 && mirror(cp).is_some()) {
            diffs.push(format!("mirror at {offset}: app mirrored={mirrored} at parity {parity}, Bidi_Mirroring_Glyph {:?}", mirror(cp)));
        }
    }
    diffs
}

#[test]
fn the_oracle_matches_under_each_apps_preset() {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/fixtures/bidi-oracle");
    let mut names: Vec<_> =
        std::fs::read_dir(&dir).unwrap().map(|e| e.unwrap().path()).filter(|p| p.extension().is_some_and(|x| x == "json")).collect();
    names.sort();
    assert_eq!(names.len(), 183, "the round-1 fixtures");
    let mut scratch = BidiScratch::new();
    let mut p = BidiParagraph::default();
    let mut per_app: std::collections::BTreeMap<String, (usize, usize)> = std::collections::BTreeMap::new();
    let mut failures = Vec::new();
    for path in &names {
        let fx = json::parse(&std::fs::read_to_string(path).unwrap()).unwrap();
        let app = fx.get("app").and_then(J::str).unwrap().to_owned();
        let diffs = replay(&fx, &mut scratch, &mut p);
        let e = per_app.entry(app).or_default();
        e.0 += 1;
        if diffs.is_empty() {
            e.1 += 1;
        } else {
            failures.push(format!("{}:\n  {}", path.file_name().unwrap().to_string_lossy(), diffs.join("\n  ")));
        }
    }
    for (app, (n, ok)) in &per_app {
        println!("bidi oracle {app}: {ok}/{n}");
    }
    assert!(failures.is_empty(), "{} fixtures differ:\n{}", failures.len(), failures.join("\n"));
}
