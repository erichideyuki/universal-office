//! Fallback line height (2026-12-12, record `uo-docx-layout.md` "Fallback line height"): Word grows a line holding a
//! character drawn by a fallback face exactly as a run in that face would — by the Microsoft font's own ascent and
//! descent. A host without that font draws the character with an open substitute (Casement Signs for Segoe UI
//! Symbol, Noto Serif JP for MS Mincho…), which lends its glyphs only: the line is measured with the Microsoft font's
//! numbers (`uo_fonts::catalog::office_metrics`). Checked against Word's own lines
//! (`core/tests/fixtures/fallback-oracle/word-lines.json`, `write/tools/fallback-lab/lines.mjs`): the documents of the lab
//! are laid out with the repository's open fonts for the run (Carlito, Liberation Serif) and synthetic substitutes much
//! taller than the Microsoft fonts (a line measured with them would be ~22 pt).

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)] // test harness

mod common;

#[path = "../../uo-fonts/tests/b_support/mod.rs"]
mod b_support;

use std::sync::Arc;

use uo_docx::DocView;
use uo_docx::read::{ReadOptions, read_document};
use uo_docx_layout::{Layout, LayoutEngine, LayoutOptions};
use uo_fonts::Variant;
use uo_fonts::policy::{PolicyName, provider};
use uo_fonts::registry::{FaceCache, FontProfile, FontRegistry, FontSource, HostFace};
use uo_render::Item;

/// A tall synthetic font named `family` (unitsPerEm 1000, win ascent 1500 / descent 500) whose cmap has `cps`.
fn tall_font(family: &str, cps: &[u32]) -> Vec<u8> {
    let mut os2 = b_support::os2(4, 96, 0, 0x40);
    os2[74..76].copy_from_slice(&1500u16.to_be_bytes());
    os2[76..78].copy_from_slice(&500u16.to_be_bytes());
    let mut groups: Vec<(u32, u32, u32)> = cps.iter().map(|&c| (c, c, 1)).collect();
    groups.sort_unstable();
    groups.dedup();
    let name = b_support::utf16be(family);
    b_support::Font::basic()
        .set(b"hhea", b_support::hhea(1500, -500, 0, 3))
        .set(b"OS/2", os2)
        .set(b"cmap", b_support::cmap(&[(3, 10, b_support::format12(&groups))]))
        .set(b"name", b_support::name_table(&[(3, 1, 0x409, 1, name.clone()), (3, 1, 0x409, 4, name)]))
        .build()
}

fn open_file(stem: &str) -> Arc<[u8]> {
    Arc::from(std::fs::read(common::repo().join("shared/fonts/files").join(format!("{stem}.ttf"))).unwrap())
}

/// The substitutes of the lab's characters (synthetic, tall) and the run fonts' open stand-ins.
fn registry() -> Arc<FontRegistry> {
    let reg = Arc::new(FontRegistry::with_profile(FontProfile::Desktop, FaceCache::shared()));
    for (family, stem) in [("Calibri", "carlito"), ("Times New Roman", "liberationserif")] {
        let faces = vec![
            HostFace::new(Variant::Regular, open_file(&format!("{stem}-regular"))),
            HostFace::new(Variant::Bold, open_file(&format!("{stem}-bold"))),
        ];
        reg.push_family(family, FontSource::Substitute, true, faces).unwrap();
    }
    for (family, text) in [
        ("Casement Signs", "☐☒⮚★✓"),
        ("Noto Sans Symbols 2", "☐☒⮚★✓"),
        ("Noto Sans JP", "・漢あ"),
        ("Noto Serif JP", "・漢あ"),
        ("Noto Sans TC", "漢"),
        ("Noto Sans SC", "测漢"),
        ("Noto Sans KR", "한"),
        ("Noto Serif KR", "한"),
        ("Noto Sans Thai", "ก"),
        ("Noto Sans Devanagari", "ह"),
        ("Noto Emoji", "😀"),
    ] {
        let cps: Vec<u32> = text.chars().map(u32::from).collect();
        reg.push_family(family, FontSource::Bundled, true, vec![HostFace::new(Variant::Regular, Arc::from(tall_font(family, &cps)))])
            .unwrap();
    }
    reg
}

/// The lab's paragraphs: `#n Abc <t> def`, the test text in the paragraph's font (`lang`: its eastAsia language).
fn para(font: &str, theme: bool, spacing: &str, n: usize, test: Option<(&str, Option<&str>)>) -> String {
    let ea = if theme { r#" w:eastAsiaTheme="minorEastAsia""# } else { "" };
    let rpr = |lang: Option<&str>| {
        let l = lang.map_or(String::new(), |l| format!(r#"<w:lang w:eastAsia="{l}"/>"#));
        format!(r#"<w:rPr><w:rFonts w:ascii="{font}" w:hAnsi="{font}"{ea}/><w:sz w:val="22"/><w:szCs w:val="22"/>{l}</w:rPr>"#)
    };
    let run = |t: &str, lang: Option<&str>| format!(r#"<w:r>{}<w:t xml:space="preserve">{t}</w:t></w:r>"#, rpr(lang));
    let body = match test {
        None => run(&format!("#{n} Abc def"), None),
        Some((t, lang)) => format!("{}{}{}", run(&format!("#{n} Abc "), None), run(t, lang), run(" def", None)),
    };
    format!(r#"<w:p><w:pPr>{spacing}</w:pPr>{body}</w:p>"#)
}

const SPACINGS: [(&str, &str); 4] = [
    ("single", r#"<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>"#),
    ("m115", r#"<w:spacing w:after="0" w:line="276" w:lineRule="auto"/>"#),
    ("exact15", r#"<w:spacing w:after="0" w:line="300" w:lineRule="exact"/>"#),
    ("atLeast14", r#"<w:spacing w:after="0" w:line="280" w:lineRule="atLeast"/>"#),
];

/// (lab id, text, eastAsia language)
const TESTS: [(&str, &str, Option<&str>); 13] = [
    ("box", "☐", None),
    ("box-x", "☒", None),
    ("arrow-2b9a", "⮚", None),
    ("kata-dot", "・", None),
    ("han", "漢", None),
    ("han-sc", "测", None),
    ("han-sc-zhcn", "测", Some("zh-CN")),
    ("hira", "あ", None),
    ("hang", "한", None),
    ("thai", "ก", None),
    ("deva", "ह", None),
    ("star", "★", None),
    ("check", "✓", None),
];

fn layout(reg: &Arc<FontRegistry>, body: &str, opts: &LayoutOptions) -> Layout {
    let sect = r#"<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="720" w:right="1440" w:bottom="720" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>"#;
    let bytes = common::docgen::docx(body, sect, "");
    let pkg = uo_opc::Package::open(&bytes, &Default::default(), &Default::default()).unwrap();
    let doc = read_document(&pkg, &ReadOptions::default()).unwrap();
    let p = provider(reg, PolicyName::Viewer).unwrap();
    let mut eng = LayoutEngine::with_hyphenation(common::hyph::hyph_registry());
    eng.layout(DocView::new(&doc), p.as_ref(), opts).unwrap().clone()
}

/// The baseline (pt) of every `#n` line: the glyph run holding the marker's `#` (the display list is in twips).
fn baselines(l: &Layout) -> Vec<f64> {
    let mut out = Vec::new();
    for lp in &l.pages {
        let cols = &lp.page.list.glyphs;
        for it in &lp.page.list.items {
            if let Item::Glyphs { glyphs, y, .. } = it {
                let s = glyphs.start as usize;
                if cols.cp[s..s + glyphs.len as usize].first() == Some(&u32::from('#')) {
                    out.push(*y / 20.0);
                }
            }
        }
    }
    out
}

/// Word's height of `id`'s line in the set (font, config, spacing), from the fixture (`JSON.stringify` with indent 1).
fn word_height(json: &str, font: &str, config: &str, spacing: &str, id: &str) -> f64 {
    let head = format!("\"font\": \"{font}\",\n   \"config\": \"{config}\",\n   \"spacing\": \"{spacing}\"");
    let set = &json[json.find(&head).unwrap_or_else(|| panic!("{head}"))..];
    let set = &set[..set[1..].find("\"font\": ").map_or(set.len(), |e| e + 1)];
    let t = &set[set.find(&format!("\"id\": \"{id}\"")).unwrap()..];
    let h = &t[t.find("\"height\": ").unwrap() + 10..];
    uo_jsnum::text::trim(&h[..h.find([',', '\n']).unwrap()]).parse().unwrap()
}

/// Our heights of the test lines of one set, by the lab's formula (the plain lines around each test line).
fn our_heights(reg: &Arc<FontRegistry>, font: &str, theme: bool, spacing: &str, opts: &LayoutOptions) -> Vec<f64> {
    let mut n = 0;
    let mut body = para(font, theme, spacing, n, None);
    n += 1;
    body.push_str(&para(font, theme, spacing, n, None));
    n += 1;
    for (_, t, lang) in TESTS {
        body.push_str(&para(font, theme, spacing, n, Some((t, lang))));
        body.push_str(&para(font, theme, spacing, n + 1, None));
        n += 2;
    }
    let y = baselines(&layout(reg, &body, opts));
    assert_eq!(y.len(), n, "one baseline per paragraph");
    let pitch = y[1] - y[0];
    (0..TESTS.len()).map(|i| (y[3 + 2 * i] - y[1 + 2 * i]) - pitch).collect()
}

#[test]
fn fallback_lines_take_the_microsoft_fonts_height() {
    let json = std::fs::read_to_string(common::repo().join("core/tests/fixtures/fallback-oracle/word-lines.json")).unwrap();
    let reg = registry();
    let opts = LayoutOptions::default();
    let mut worst: f64 = 0.0;
    let mut n = 0;
    for font in ["Calibri", "Times New Roman"] {
        for (config, theme) in [("unset", false), ("theme", true)] {
            for (sname, spacing) in SPACINGS {
                let ours = our_heights(&reg, font, theme, spacing, &opts);
                for (i, (id, _, _)) in TESTS.iter().enumerate() {
                    // declared: Word drew 测 of a Times New Roman run without a named slot with SimSun here and with
                    // Microsoft JhengHei in the han lab (word-han.json); the layout follows the latter
                    if font == "Times New Roman" && config == "unset" && id.starts_with("han-sc") {
                        continue;
                    }
                    let w = word_height(&json, font, config, sname, id);
                    let d = (ours[i] - w).abs();
                    worst = uo_jsnum::math::max(worst, d);
                    // Word's XPS baselines come in steps of 0.12 pt, and a height is the difference of two of them
                    assert!(d <= 0.25, "{font}/{config}/{sname}/{id}: ours {:.3}, Word {w:.3}", ours[i]);
                    n += 1;
                }
            }
        }
    }
    eprintln!("{n} lines against Word's, worst difference {worst:.3} pt");
    assert_eq!(n, 2 * 2 * 4 * TESTS.len() - 4 * 2);
}

#[test]
fn the_frozen_chain_keeps_the_substitutes_own_height() {
    // ts_strict(): no substitute is asked for and no Microsoft numbers are used (the line of the frozen chain)
    let reg = registry();
    let strict = LayoutOptions::default().ts_strict();
    let def = LayoutOptions::default();
    let single = SPACINGS[0].1;
    let ours = our_heights(&reg, "Calibri", false, single, &def);
    let frozen = our_heights(&reg, "Calibri", false, single, &strict);
    // ☐: Segoe UI Symbol's 14.8 pt with the measured rule; the frozen chain draws it with the tall open face (22 pt)
    assert!((ours[0] - 14.8).abs() < 0.1, "{}", ours[0]);
    assert!(frozen[0] > 20.0, "{}", frozen[0]);
}

/// A run whose own font this host lacks (and has no metric stand-in for): whether that font has a symbol is unknown,
/// and Word draws it with the run's font when it does — Aptos ☐ (corpus t88: no growth), the MS Gothic ☐ of a check box
/// (corpus t12, t165: MS Gothic's line, not Segoe UI Symbol's). The symbol is measured as the run's font: its
/// Microsoft numbers when measured, else its stand-in's.
#[test]
fn a_symbol_of_a_missing_run_font_is_measured_as_that_font() {
    let reg = registry();
    let opts = LayoutOptions::default();
    let single = SPACINGS[0].1;
    // the first line's ascent: its baseline below the top margin (36 pt)
    let ascent =
        |font: &str, text: Option<&str>| baselines(&layout(&reg, &para(font, false, single, 0, text.map(|t| (t, None))), &opts))[0] - 36.0;
    // Aptos (absent, no metric stand-in): the ☐ line is the run's own line
    let (plain, boxed) = (ascent("Aptos", None), ascent("Aptos", Some("☐")));
    assert!((boxed - plain).abs() < 0.01, "Aptos: {boxed} against {plain}");
    // MS Gothic (absent): MS Gothic's ascent (11 pt: (220 + 38) / 256 em = 11.09), not Segoe UI Symbol's (11.87) nor the
    // tall substitute's (16.5)
    let (plain, boxed) = (ascent("MS Gothic", None), ascent("MS Gothic", Some("☐")));
    let want = uo_jsnum::math::max(plain, 258.0 / 256.0 * 11.0);
    assert!((boxed - want).abs() < 0.01, "MS Gothic: {boxed}, want {want} (plain {plain})");
}
