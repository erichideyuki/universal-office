//! Word agreement of front C (record `uo-docx-layout.md` "Bidi and shaping (front C)"): every case of the round-2
//! oracle (`write/tools/bidi-lab/layout.mjs`, fixtures `core/tests/fixtures/bidi-oracle/layout/<case>.json`, numbers
//! and text only) rebuilt from its fixture, laid out with the fonts Word used — read in place from the system's font
//! folder (`C:\Windows\Fonts`), never copied — and compared line by line with Word's XPS: the extent of the drawn
//! glyphs (left and right edge, pt) and, for the shaping cases, the glyph ids. Opt-in: without the fonts (CI, Linux)
//! each case prints and is skipped; `UO_BIDI_REPORT=1` prints every line.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)] // test harness

mod common;

#[path = "../../uo-text/tests/support/json.rs"]
mod json;

use json::J;

static NULL: J = J::Null;

/// `j[key]` (null when absent).
fn k<'a>(j: &'a J, key: &str) -> &'a J {
    j.get(key).unwrap_or(&NULL)
}

/// `j[i]` of an array.
fn at(j: &J, i: usize) -> &J {
    j.arr().get(i).unwrap_or(&NULL)
}

use std::collections::BTreeMap;
use std::sync::Arc;

use uo_docx::DocView;
use uo_docx::read::{ReadOptions, read_document};
use uo_docx_layout::{Layout, LayoutEngine};
use uo_fonts::Variant;
use uo_fonts::policy::{PolicyName, provider};
use uo_fonts::registry::{FaceCache, FontProfile, FontRegistry, FontSource, HostFace};
use uo_jsnum::math as jm;
use uo_render::Item;

const FONTS: [(&str, &str); 3] = [("Times New Roman", "times.ttf"), ("Arial", "arial.ttf"), ("Leelawadee UI", "LeelawUI.ttf")];

const NUMBERING: &str = r#"<w:abstractNum w:abstractNumId="11"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/></w:rPr></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="12"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="-"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="11"><w:abstractNumId w:val="11"/></w:num><w:num w:numId="12"><w:abstractNumId w:val="12"/></w:num>"#;
const SECT: &str = r#"<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>"#;

fn system_fonts() -> Option<Arc<FontRegistry>> {
    let dir = std::path::Path::new("C:/Windows/Fonts");
    let reg = Arc::new(FontRegistry::with_profile(FontProfile::Desktop, FaceCache::shared()));
    for (i, (family, file)) in FONTS.iter().enumerate() {
        // Times New Roman is required; the others (a collection may not parse) only skip their cases' glyph ids
        let pushed = std::fs::read(dir.join(file))
            .ok()
            .and_then(|b| reg.push_family(family, FontSource::Installed, true, vec![HostFace::new(Variant::Regular, Arc::from(b))]).ok());
        if pushed.is_none() && i == 0 {
            return None;
        }
    }
    Some(reg)
}

fn esc(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

/// The case's document, as `layout.mjs` writes it (the numbering ids moved past docgen's built-in list).
fn document(case: &J) -> uo_docx::Document {
    let mut body = String::new();
    for p in k(case, "paras").arr() {
        let ppr = k(p, "ppr")
            .str()
            .unwrap()
            .replace(r#"w:numId w:val="1""#, r#"w:numId w:val="11""#)
            .replace(r#"w:numId w:val="2""#, r#"w:numId w:val="12""#);
        body.push_str(&format!(
            r#"<w:p><w:pPr>{}{ppr}<w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>"#,
            if k(p, "rtl") == &J::Bool(true) { "<w:bidi/>" } else { "" }
        ));
        for r in k(p, "runs").arr() {
            let f = k(r, "font").str().unwrap();
            let sz = k(r, "size").num().unwrap() * 2.0;
            let color = k(r, "color").str().map_or(String::new(), |c| format!(r#"<w:color w:val="{c}"/>"#));
            let lang = k(r, "lang").str().map_or(String::new(), |l| format!(r#"<w:lang w:val="{l}" w:bidi="{l}"/>"#));
            let rtl = if k(r, "rtl") == &J::Bool(true) { "<w:rtl/>" } else { "" };
            let t: Vec<String> = k(r, "t")
                .str()
                .unwrap()
                .split('\t')
                .map(|s| if s.is_empty() { String::new() } else { format!(r#"<w:t xml:space="preserve">{}</w:t>"#, esc(s)) })
                .collect();
            body.push_str(&format!(
                r#"<w:r><w:rPr><w:rFonts w:ascii="{f}" w:hAnsi="{f}" w:cs="{f}"/>{color}<w:sz w:val="{sz}"/><w:szCs w:val="{sz}"/>{rtl}{lang}</w:rPr>{}</w:r>"#,
                t.join("<w:tab/>")
            ));
        }
        body.push_str("</w:p>");
    }
    let bytes = common::docgen::docx_with_numbering(
        &body,
        SECT,
        r#"<w:defaultTabStop w:val="708"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>"#,
        NUMBERING,
    );
    let pkg = uo_opc::Package::open(&bytes, &Default::default(), &Default::default()).unwrap();
    read_document(&pkg, &ReadOptions::default()).unwrap()
}

/// Word's lines: per XPS baseline (page, y), the extent of the drawn glyphs (pt), the paragraph mark's element left
/// out (a space with no glyph). An element's last glyph has no advance in the XPS: its advance in the font (`face`,
/// the case's first run font; Word's glyph ids are the font's own).
fn word_lines(case: &J, face: Option<&uo_fonts::Face>) -> Vec<(f64, f64)> {
    let els = k(case, "elements").arr();
    let mut adv_of: BTreeMap<i64, f64> = BTreeMap::new();
    if let Some(f) = face {
        let upm = f64::from(f.metrics().units_per_em);
        for e in els {
            for g in k(e, "glyphs").arr() {
                if let Some(id) = at(g, 0).num() {
                    adv_of.entry(id as i64).or_insert(f64::from(f.advance_width(id as u32)) * 100.0 / upm);
                }
            }
        }
    }
    let mut lines: BTreeMap<(i64, i64), (f64, f64)> = BTreeMap::new();
    for e in els {
        let gs = k(e, "glyphs").arr();
        let text = k(e, "text").str().unwrap_or("");
        if uo_jsnum::text::trim(text).is_empty() && gs.is_empty() {
            continue;
        }
        let em = k(e, "em").num().unwrap();
        // (Latin glyphs come without ids: the element's text gives the character)
        let chars: Vec<char> = text.chars().collect();
        // (an element of one Latin glyph may come with no Indices at all)
        let none = J::Arr(vec![J::Null, J::Null]);
        let gs: Vec<&J> = if gs.is_empty() { chars.iter().map(|_| &none).collect() } else { gs.iter().collect() };
        let w: f64 = gs
            .iter()
            .enumerate()
            .map(|(i, g)| {
                at(g, 1).num().unwrap_or_else(|| match (at(g, 0).num(), face) {
                    (Some(id), _) => adv_of.get(&(id as i64)).copied().unwrap_or(0.0),
                    (None, Some(f)) => chars.get(i).map_or(0.0, |&c| {
                        f64::from(f.advance_width(f.glyph_id(u32::from(c)))) * 100.0 / f64::from(f.metrics().units_per_em)
                    }),
                    (None, None) => 0.0,
                })
            })
            .sum::<f64>()
            / 100.0
            * em;
        let x = k(e, "x").num().unwrap();
        let (a, b) = if k(e, "bidi").num() == Some(1.0) { (x - w, x) } else { (x, x + w) };
        let key = ((k(e, "page").num().unwrap() as i64), jm::round(k(e, "y").num().unwrap() * 10.0) as i64);
        let s = lines.entry(key).or_insert((f64::INFINITY, f64::NEG_INFINITY));
        s.0 = jm::min(s.0, a);
        s.1 = jm::max(s.1, b);
    }
    lines.into_values().collect()
}

/// Our lines: the extent of every glyph drawn on each line (pt), from the display list (marker and tab leaders
/// included, as Word's elements).
fn our_lines(l: &Layout) -> Vec<(f64, f64)> {
    let mut out = Vec::new();
    for page in &l.pages {
        for line in &page.lines {
            let cs = uo_docx_layout::hit::CharsView::of(page, line);
            let (mut a, mut b) = (f64::INFINITY, f64::NEG_INFINITY);
            for k in 0..cs.len() {
                if cs.w[k] > 0.0 {
                    a = jm::min(a, cs.x[k]);
                    b = jm::max(b, cs.x[k] + cs.w[k]);
                }
            }
            // the list number (not a character of the paragraph): the glyph runs on the line's baseline outside the
            // characters' extent, with their advances
            let (ca, cb) = (a, b);
            for it in &page.page.list.items {
                if let Item::Glyphs { y, glyphs, face, size_pt, .. } = it
                    && (y - line.baseline).abs() < 0.5
                {
                    let f = l.resources.faces.get(face.index()).and_then(|r| r.face.clone());
                    for (cp, x, gid) in page.page.list.glyphs_of(*glyphs) {
                        if x >= ca - 0.5 && x < cb {
                            continue;
                        }
                        let w = f.as_ref().map_or(0.0, |f| {
                            let g = gid.unwrap_or_else(|| f.glyph_id(cp));
                            f64::from(f.advance_width(g)) * size_pt * 20.0 / f64::from(f.metrics().units_per_em)
                        });
                        a = jm::min(a, x);
                        b = jm::max(b, x + w);
                    }
                }
            }
            out.push((a / 20.0, b / 20.0));
        }
    }
    out
}

/// The glyph ids we draw, in visual order (left to right) over the whole document.
fn our_gids(l: &Layout) -> Vec<u32> {
    let mut v: Vec<(f64, f64, u32)> = Vec::new();
    for page in &l.pages {
        for it in &page.page.list.items {
            if let Item::Glyphs { glyphs, y, .. } = it {
                for (_, x, g) in page.page.list.glyphs_of(*glyphs) {
                    if let Some(g) = g {
                        v.push((jm::round(y / 200.0), x, g));
                    }
                }
            }
        }
    }
    v.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.total_cmp(&b.1)));
    v.into_iter().map(|t| t.2).collect()
}

#[test]
fn word_round2_layout_cases() {
    let Some(reg) = system_fonts() else {
        eprintln!("skipped: the Office fonts are not installed");
        return;
    };
    let dir = common::repo().join("core/tests/fixtures/bidi-oracle/layout");
    let report = std::env::var("UO_BIDI_REPORT").is_ok();
    let (mut lines_ok, mut lines_all, mut cases_ok, mut cases) = (0, 0, 0, 0);
    let mut shape_ok = Vec::new();
    let mut bad: Vec<String> = Vec::new();
    let mut names: Vec<_> = std::fs::read_dir(&dir).unwrap().map(|e| e.unwrap().path()).collect();
    names.sort();
    for path in names {
        let case: J = json::parse(&std::fs::read_to_string(&path).unwrap()).unwrap();
        let name = k(&case, "case").str().unwrap().to_string();
        // the wraps of Thai/Devanagari and kashida are not modelled (record: deferred)
        let lines_cmp = !name.starts_with("jc-low-kashida") && !name.starts_with("wrap-");
        if name.contains("deva") {
            continue; // Nirmala UI is a font collection (.ttc): not read here
        }
        let doc = document(&case);
        let p = provider(&reg, PolicyName::Viewer).unwrap();
        let mut eng = LayoutEngine::with_hyphenation(common::hyph::hyph_registry());
        let l = eng.layout(DocView::new(&doc), p.as_ref(), &common::hyph::hyph_opts()).unwrap().clone();
        let first_font = k(at(k(at(k(&case, "paras"), 0), "runs"), 0), "font").str().unwrap_or("Times New Roman");
        let file = FONTS.iter().find(|f| f.0 == first_font).map_or("times.ttf", |f| f.1);
        let face = std::fs::read(std::path::Path::new("C:/Windows/Fonts").join(file))
            .ok()
            .and_then(|b| uo_fonts::Face::parse(Arc::from(b), &Default::default()).ok());
        let (w, o) = (word_lines(&case, face.as_ref()), our_lines(&l));
        cases += 1;
        let mut case_ok = w.len() == o.len();
        for (k, (a, b)) in w.iter().zip(&o).enumerate() {
            // a line's two edges within 1 pt (Word's XPS puts an RTL element's origin up to 0.3 pt off, and the
            // trailing space of a justified line in its own place)
            let ok = (a.0 - b.0).abs() < 1.0 && (a.1 - b.1).abs() < 1.0;
            lines_all += 1;
            lines_ok += usize::from(ok);
            case_ok &= ok || !lines_cmp;
            if report && let Some(line) = l.pages.first().and_then(|p| p.lines.get(k)) {
                eprintln!("{name} line {k}: ours [{}, {})", line.start, line.end);
            }
            if report || (!ok && lines_cmp) {
                eprintln!("{name} line {k}: Word {:.2}..{:.2}  ours {:.2}..{:.2}", a.0, a.1, b.0, b.1);
            }
        }
        if w.len() != o.len() {
            eprintln!("{name}: Word {} lines, ours {}", w.len(), o.len());
        }
        if name.starts_with("shape-") {
            // Word's ids per element, RTL elements reversed to visual order; the paragraph mark's glyph left out
            let mut wg: Vec<(i64, f64, Vec<u32>)> = Vec::new();
            for e in k(&case, "elements").arr() {
                let mut ids: Vec<u32> = k(e, "glyphs").arr().iter().filter_map(|g| at(g, 0).num()).map(|g| g as u32).collect();
                if k(e, "bidi").num() == Some(1.0) {
                    ids.reverse();
                }
                wg.push((jm::round(k(e, "y").num().unwrap() * 10.0) as i64, k(e, "x").num().unwrap(), ids));
            }
            let flat: Vec<u32> = wg.into_iter().flat_map(|t| t.2).filter(|&g| g != 3).collect();
            let ours: Vec<u32> = our_gids(&l).into_iter().filter(|&g| g != 3).collect();
            // the same glyphs, as many times (Word's element order is not the visual order of its glyphs)
            let (mut fs, mut os) = (flat.clone(), ours.clone());
            fs.sort_unstable();
            os.sort_unstable();
            let same = fs == os;
            shape_ok.push((name.clone(), same));
            if !same || report {
                eprintln!("{name}: glyph ids\n  Word {flat:?}\n  ours {ours:?}");
            }
        }
        if case_ok {
            cases_ok += 1;
        } else if lines_cmp {
            bad.push(name);
        }
    }
    eprintln!("word round 2: {cases_ok}/{cases} cases, {lines_ok}/{lines_all} lines within 1 pt; shaping {:?}", shape_ok);
    assert!(bad.is_empty(), "cases off Word: {bad:?}");
}
