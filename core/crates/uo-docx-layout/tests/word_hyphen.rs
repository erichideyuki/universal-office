//! W14 (maintainer decision 2026-12-01: "our line counts must be 100 % equal to Word, always"): automatic hyphenation
//! against Microsoft Word's own PDFs, PARAGRAPH by paragraph (record uo-docx-layout.md "Hyphenation equal to Word (as
//! built)"). Per paragraph: the number of lines and the break positions (the text of each line, spaces and hyphens
//! dropped) of our layout against Word's.
//!
//! Groups under `tests/oracle_wc/<group>` (`.docx` + the `.word.json` of Word's PDF, Word 365 pt-BR 16.0, invisible COM):
//! - `hyphpara` — generated text (function words, frequent words of a real-document corpus, dictionary forms; numbers,
//!   hyphenated compounds, apostrophes, capitals, soft hyphens) in pt-BR, en-US and es-ES, and (W14b, Word 16.0.20625 with
//!   the Office language accessory packs, `paras.mjs --more`) fr-FR, de-DE, it-IT, nl-NL and pt-PT (`hp-pp-*`); left and justified, widths
//!   120–482 pt, modes 15 and 14, zones, consecutive-hyphen limits, doNotHyphenateCaps, Liberation Sans/Serif, Carlito
//!   (generator `write/tools/hyphen-lab/paras.mjs`, Word run `run-paras.mjs`);
//! - `hyphword` — the wave-7c per-word measurement (150 long words per language, each alone at six widths; W14b: the same
//!   for the five new languages, and `hw-de-one*`: German points after one letter, modes 15 and 14);
//! - `hyphen` — the WordCraft study's English `hyphword1k` (1,000 words × 6 widths).
//!
//! Each document is laid out with the default options (Word's rules: `<id>-word`, the patterns
//! learned from Word's measured points) and with `ts_strict()` (the frozen TS's hyph-utf8 patterns); the counts are
//! asserted exactly, so a change in either direction shows.
//!
//!   cargo test --release -p uo-docx-layout --test word_hyphen -- --nocapture
//!   UO_W14_VERBOSE=1: every paragraph that differs (Word's lines | ours); UO_W14_BEFORE=1: the tallies before W14b

#![cfg(not(target_family = "wasm"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)] // test harness

mod common;

use std::collections::BTreeMap;
use std::path::PathBuf;

use common::hyph::hyph_opts;
use common::open_fonts::OpenFonts;
use common::word_cmp::{Doc, engine_lines, norm_char, word_doc};
use uo_docx::DocView;
use uo_docx::read::{ReadOptions, read_document};
use uo_docx_layout::options::{Clock, TimeZoneRule};
use uo_docx_layout::{LayoutEngine, LayoutOptions};

fn oracle_dir(group: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/oracle_wc").join(group)
}

fn opts() -> LayoutOptions {
    LayoutOptions { clock: Clock { now_ms: 1_768_478_400_000.0, tz: TimeZoneRule::Fixed { offset_min: 0 } }, ..hyph_opts() }
}

/// A text as the comparison sees it: Word's PDF text and ours without spaces and hyphens (an automatic hyphen and a
/// hyphen that ends a line are both dropped by the line readers; a soft hyphen is no character). W14b: a vowel with a
/// diaeresis is read as the plain vowel — Word's Dutch hyphenator drops the diaeresis of the letter that opens the next
/// line ("be-|eindig", "ski-|en"), which only the drawing shows (the advance is the same).
fn key(s: &str) -> Vec<char> {
    s.chars()
        .flat_map(|c| norm_char(u32::from(c)).chars().collect::<Vec<_>>())
        .filter(|c| !uo_jsnum::text::is_js_space(*c) && *c != '-')
        .map(fold_diaeresis)
        .collect()
}

fn fold_diaeresis(c: char) -> char {
    match c {
        'ä' => 'a',
        'ë' => 'e',
        'ï' => 'i',
        'ö' => 'o',
        'ü' => 'u',
        'ÿ' => 'y',
        'Ä' => 'A',
        'Ë' => 'E',
        'Ï' => 'I',
        'Ö' => 'O',
        'Ü' => 'U',
        c => c,
    }
}

/// The lines of each paragraph: the paragraphs' texts consume the document's lines in order. `None` for a paragraph
/// whose lines do not spell its text (then the rest of the document is out of step too).
fn paragraph_lines(doc: &Doc, paras: &[Vec<char>]) -> Vec<Option<Vec<String>>> {
    let lines: Vec<Vec<char>> = doc.pages.iter().flatten().map(|l| key(&l.text)).collect();
    let mut out = Vec::new();
    let mut i = 0;
    let mut lost = false;
    for p in paras {
        if p.is_empty() {
            out.push(Some(Vec::new()));
            continue;
        }
        if lost {
            out.push(None);
            continue;
        }
        let mut acc: Vec<char> = Vec::new();
        let mut ls = Vec::new();
        while i < lines.len() && acc.len() < p.len() {
            acc.extend_from_slice(&lines[i]);
            ls.push(lines[i].iter().collect::<String>());
            i += 1;
        }
        if acc == *p {
            out.push(Some(ls));
        } else {
            lost = true;
            out.push(None);
        }
    }
    out
}

#[derive(Default, Debug, Clone, Copy, PartialEq, Eq)]
struct Tally {
    paragraphs: usize,
    /// the same lines (break positions)
    equal: usize,
    /// the same number of lines
    same_count: usize,
    /// Word's lines and ours, in total over the paragraphs both sides could read
    lines_word: usize,
    lines_ours: usize,
}

/// The tallies of a group per language (`hp-<lang>-…`, `hw-<lang>-…`): Word's rules and `ts_strict()`.
fn run(group: &str) -> BTreeMap<String, (Tally, Tally)> {
    let verbose = std::env::var_os("UO_W14_VERBOSE").is_some();
    let dir = oracle_dir(group);
    let mut names: Vec<String> = std::fs::read_dir(&dir)
        .unwrap_or_else(|e| panic!("{}: {e}", dir.display()))
        .flatten()
        .filter_map(|e| e.file_name().to_str().and_then(|n| n.strip_suffix(".docx")).map(str::to_owned))
        .collect();
    names.sort();
    let mut out: BTreeMap<String, (Tally, Tally)> = BTreeMap::new();
    let fonts = OpenFonts::at(&common::repo());
    for n in names {
        let Ok(json) = std::fs::read_to_string(dir.join(format!("{n}.word.json"))) else { continue };
        let bytes = std::fs::read(dir.join(format!("{n}.docx"))).unwrap();
        let pkg = uo_opc::Package::open(&bytes, &Default::default(), &Default::default()).unwrap();
        let doc = read_document(&pkg, &ReadOptions::default()).unwrap();
        let paras: Vec<Vec<char>> = doc
            .body
            .paras
            .iter()
            .map(|p| key(&p.runs.iter().map(|r| String::from_utf16_lossy(r.text.units())).collect::<String>()))
            .collect();
        let word = paragraph_lines(&word_doc(&json), &paras);
        let lang = n.split('-').nth(1).unwrap_or("?").to_owned();
        let e = out.entry(lang).or_default();
        for (strict, tally) in [(false, &mut e.0), (true, &mut e.1)] {
            let o = if strict { opts().ts_strict() } else { opts() };
            let mut eng = LayoutEngine::with_hyphenation(common::hyph::hyph_registry());
            let ours = paragraph_lines(&engine_lines(eng.layout(DocView::new(&doc), &fonts, &o).unwrap()), &paras);
            for (k, (w, o)) in word.iter().zip(&ours).enumerate() {
                if paras[k].is_empty() {
                    continue;
                }
                tally.paragraphs += 1;
                let (Some(w), Some(o)) = (w, o) else {
                    if verbose && !strict {
                        println!("{n} ¶{k}: lines out of step (Word {} | ours {})", w.is_some(), o.is_some());
                    }
                    continue;
                };
                tally.lines_word += w.len();
                tally.lines_ours += o.len();
                tally.same_count += usize::from(w.len() == o.len());
                tally.equal += usize::from(w == o);
                if verbose && !strict && w != o {
                    let first = w.iter().zip(o.iter()).position(|(a, b)| a != b).unwrap_or(w.len().min(o.len()));
                    let (we, oe) = (w.len().min(first + 2), o.len().min(first + 2));
                    println!("{n} ¶{k} line {first}: Word {:?} | ours {:?}", &w[first..we], &o[first..oe]);
                    if std::env::var_os("UO_W14_FULL").is_some() {
                        println!("    Word {w:?}\n    ours {o:?}");
                    }
                }
            }
        }
    }
    for (lang, (w, t)) in &out {
        println!(
            "{group} {lang}: {} paragraphs; Word's rules: equal {}, same line count {} (lines Word {}, ours {}); ts_strict: equal {}, same line count {}",
            w.paragraphs, w.equal, w.same_count, w.lines_word, w.lines_ours, t.equal, t.same_count
        );
    }
    if std::env::var_os("UO_W14_BEFORE").is_some() {
        before(group);
    }
    out
}

/// Lab helper (W14b): `UO_W14_BEFORE=1` also prints each group's tallies under Word's rules as they were BEFORE W14b —
/// French, German, Italian and Dutch with the TS's hyph-utf8 sets and Portugal's Portuguese with Brazil's `pt-word`
/// (the registry without the W14b data, `pt-word` registered again as `pt-pt-word`; the one-letter German minimum only
/// comes with `de-word`). Not asserted.
fn before(group: &str) {
    let dir = oracle_dir(group);
    let mut reg = uo_fonts::hyphen::HyphenationRegistry::new();
    for id in uo_fonts::hyphen::HYPHENATION_PATTERN_IDS {
        if ["fr-word", "de-word", "it-word", "nl-word", "pt-pt-word"].contains(&id) {
            continue;
        }
        if let Some(p) = uo_fonts::embedded_patterns(id) {
            reg.register(&p);
        }
    }
    let pt = uo_fonts::embedded_patterns("pt-word").unwrap();
    reg.register(&uo_fonts::hyphen::HyphenationPatterns { id: "pt-pt-word", ..pt });
    let reg = std::sync::Arc::new(reg);
    let fonts = OpenFonts::at(&common::repo());
    let mut tally: BTreeMap<String, Tally> = BTreeMap::new();
    let mut names: Vec<String> = std::fs::read_dir(&dir)
        .unwrap()
        .flatten()
        .filter_map(|e| e.file_name().to_str().and_then(|n| n.strip_suffix(".docx")).map(str::to_owned))
        .collect();
    names.sort();
    for n in names {
        let Ok(json) = std::fs::read_to_string(dir.join(format!("{n}.word.json"))) else { continue };
        let bytes = std::fs::read(dir.join(format!("{n}.docx"))).unwrap();
        let pkg = uo_opc::Package::open(&bytes, &Default::default(), &Default::default()).unwrap();
        let doc = read_document(&pkg, &ReadOptions::default()).unwrap();
        let paras: Vec<Vec<char>> = doc
            .body
            .paras
            .iter()
            .map(|p| key(&p.runs.iter().map(|r| String::from_utf16_lossy(r.text.units())).collect::<String>()))
            .collect();
        let word = paragraph_lines(&word_doc(&json), &paras);
        let mut eng = LayoutEngine::with_hyphenation(reg.clone());
        let ours = paragraph_lines(&engine_lines(eng.layout(DocView::new(&doc), &fonts, &opts()).unwrap()), &paras);
        let t = tally.entry(n.split('-').nth(1).unwrap_or("?").to_owned()).or_default();
        for (k, (w, o)) in word.iter().zip(&ours).enumerate() {
            if paras[k].is_empty() {
                continue;
            }
            t.paragraphs += 1;
            let (Some(w), Some(o)) = (w, o) else { continue };
            t.same_count += usize::from(w.len() == o.len());
            t.equal += usize::from(w == o);
        }
    }
    for (lang, t) in &tally {
        println!("{group} {lang}: BEFORE W14b (Word's rules): equal {}, same line count {} of {}", t.equal, t.same_count, t.paragraphs);
    }
}

/// `(paragraphs, equal, same line count)` per language: Word's rules, then `ts_strict()`.
type Expect = [(&'static str, (usize, usize, usize), (usize, usize))];

fn check(group: &str, expect: &Expect) {
    let got = run(group);
    for (lang, (p, eq, cnt), (teq, tcnt)) in expect {
        let (w, t) = got.get(*lang).copied().unwrap_or_default();
        assert_eq!((w.paragraphs, w.equal, w.same_count), (*p, *eq, *cnt), "{group} {lang}: Word's rules");
        assert_eq!((t.equal, t.same_count), (*teq, *tcnt), "{group} {lang}: ts_strict");
    }
    assert_eq!(got.len(), expect.len(), "{group}: languages");
}

#[test]
fn hyphenation_paragraphs_equal_word() {
    check("hyphpara", HYPHPARA);
}

#[test]
fn hyphenation_words_equal_word() {
    check("hyphword", HYPHWORD);
}

#[test]
fn hyphenation_words_1k_equal_word() {
    check("hyphen", HYPHEN);
}

// The counts (W14, 2026-12-01; record "Hyphenation equal to Word (as built)"): `(paragraphs, equal, same line count)` under
// Word's rules, `(equal, same line count)` under `ts_strict()` (the frozen TS's patterns and rules — the wave-7c numbers
// pt 877, en 809, es 898 of 900 are the `hyphword` row). The `hyphpara` words are NOT among the captures the patterns
// are generated from (out of sample); `hyphword`/`hyphen` words are. W14b (2026-12-02): French, German, Italian, Dutch and
// Portugal's Portuguese (`pp`) — `hp-<id>-*` with every 4th paragraph in a regional tag (de-AT/de-CH, fr-CA/fr-BE/fr-CH,
// it-CH, nl-BE), `hw-<id>-*` 150 seeded dictionary words; `hw-de-one*` German points after one letter (Word breaks a
// 2-character line of mode 14 by character, not modelled: the 16 `hw-de-one14*` paragraphs at i = 1 differ, their line
// counts are equal). The differences left are points of words not measured ("starkniederschläge", "Choramingavam",
// "éléphantesque", "Gorgheggiamoglieli").
// (2026-12: the end of a page, the limit per page and the one-letter pieces of the conformance corpus; record "Conformance
// — text and paragraphs")
const HYPHPARA: &Expect = &[
    ("de", (288, 277, 286), (183, 276)),
    ("en", (288, 287, 288), (168, 274)),
    ("es", (288, 286, 287), (248, 284)),
    ("fr", (288, 286, 288), (167, 280)),
    ("it", (288, 288, 288), (252, 286)),
    ("nl", (288, 285, 288), (221, 281)),
    ("pp", (288, 287, 288), (212, 283)),
    ("pt", (288, 287, 288), (246, 285)),
];
const HYPHWORD: &Expect = &[
    ("de", (948, 947, 948), (888, 940)),
    ("en", (900, 900, 900), (809, 880)),
    ("es", (900, 900, 900), (898, 899)),
    ("fr", (900, 900, 900), (820, 884)),
    ("it", (900, 900, 900), (898, 899)),
    ("nl", (900, 900, 900), (880, 895)),
    ("pp", (900, 900, 900), (868, 892)),
    ("pt", (900, 900, 900), (877, 888)),
];
const HYPHEN: &Expect = &[("en", (6000, 5994, 6000), (5303, 5831))];

/// Lab helper (W14): `UO_W14_DUMP=<dir>` lays out every `.docx` of the folder with Word's rules (and `UO_W14_STRICT=1`:
/// `ts_strict()`) and writes `<name>.ours.json` in the `.word.json` shape (`{"pages":[{"lines":[{"text"}]}]}`), so the
/// hyphenation lab's scripts read our lines like Word's.
#[test]
fn dump_lines_for_the_lab() {
    let Some(dir) = std::env::var_os("UO_W14_DUMP") else { return };
    let dir = PathBuf::from(dir);
    let strict = std::env::var_os("UO_W14_STRICT").is_some();
    let fonts = OpenFonts::at(&common::repo());
    for e in std::fs::read_dir(&dir).unwrap().flatten() {
        let p = e.path();
        if p.extension().is_none_or(|x| x != "docx") {
            continue;
        }
        let bytes = std::fs::read(&p).unwrap();
        let pkg = uo_opc::Package::open(&bytes, &Default::default(), &Default::default()).unwrap();
        let doc = read_document(&pkg, &ReadOptions::default()).unwrap();
        let o = if strict { opts().ts_strict() } else { opts() };
        let mut eng = LayoutEngine::with_hyphenation(common::hyph::hyph_registry());
        let d = engine_lines(eng.layout(DocView::new(&doc), &fonts, &o).unwrap());
        let esc = |s: &str| s.replace('\\', "\\\\").replace('"', "\\\"");
        let pages: Vec<String> = d
            .pages
            .iter()
            .map(|pg| {
                let ls: Vec<String> =
                    pg.iter().map(|l| format!("{{\"text\":\"{}\",\"y\":{},\"x1\":{}}}", esc(&l.text), l.y, l.x1)).collect();
                format!("{{\"lines\":[{}]}}", ls.join(","))
            })
            .collect();
        std::fs::write(p.with_extension("ours.json"), format!("{{\"pages\":[{}]}}", pages.join(","))).unwrap();
    }
}
