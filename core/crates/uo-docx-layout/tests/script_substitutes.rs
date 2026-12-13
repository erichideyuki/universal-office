//! Script substitutes (2026-12, record `uo-docx-layout.md` "Script substitutes"): a character the run's font lacks is
//! drawn with the font Word draws it with (the run's own CJK/Indic Office font, else Word's measured fallback of the
//! script, `uo_fonts::catalog::script_fallbacks`); when the host lacks that Office font, with its OPEN substitute
//! (`uo_fonts::catalog::script_substitute`: MS Gothic → Noto Sans JP, Arial in Arabic → Noto Sans Arabic…), asked of the
//! provider like any family. A host that delivers the CJK substitutes in slices (the browser's Write module, the
//! provider's `cjk_slices` table) is asked for `"<Family>#<slice id>"`. `ts_strict()` keeps the frozen chain.
//!
//! The substitutes here are fonts built in code (a cmap for the code points of the test and nothing else), pushed under
//! the substitute's name; the run fonts are the repository's open ones (Calibri → Carlito, Times New Roman → Liberation
//! Serif, as the browser's resolver answers).

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)] // test harness

mod common;

#[path = "../../uo-fonts/tests/b_support/mod.rs"]
mod b_support;

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use uo_docx::DocView;
use uo_docx::read::{ReadOptions, read_document};
use uo_docx_layout::{Layout, LayoutEngine, LayoutOptions};
use uo_fonts::Variant;
use uo_fonts::cjk_slices::{self, CjkSliceTable};
use uo_fonts::policy::{PolicyName, provider};
use uo_fonts::registry::{FaceCache, FontProfile, FontRegistry, FontSource, HostFace};
use uo_render::Item;

/// A font named `family` whose cmap has `cps` (glyph 1, advance 600/1000) and the code page ranges `cp1`.
fn synth_font(family: &str, cps: &[u32], cp1: u32) -> Vec<u8> {
    let mut os2 = b_support::os2(4, 96, 0, 0x40);
    os2[78..82].copy_from_slice(&cp1.to_be_bytes());
    os2[82..86].copy_from_slice(&0u32.to_be_bytes());
    let groups: Vec<(u32, u32, u32)> = cps.iter().map(|&c| (c, c, 1)).collect();
    let mut sorted = groups;
    sorted.sort_unstable();
    sorted.dedup();
    let name = b_support::utf16be(family);
    b_support::Font::basic()
        .set(b"OS/2", os2)
        .set(b"cmap", b_support::cmap(&[(3, 10, b_support::format12(&sorted))]))
        .set(b"name", b_support::name_table(&[(3, 1, 0x409, 1, name.clone()), (3, 1, 0x409, 4, name)]))
        .build()
}

fn cps(s: &str) -> Vec<u32> {
    s.chars().map(u32::from).collect()
}

/// `(font, eastAsia font, bold, text)` runs, one paragraph each.
type Run<'a> = (&'a str, Option<&'a str>, bool, &'a str);

fn document(runs: &[Run<'_>]) -> uo_docx::Document {
    let mut body = String::new();
    for (font, ea, bold, text) in runs {
        let ea = ea.map_or(String::new(), |e| format!(r#" w:eastAsia="{e}""#));
        let b = if *bold { "<w:b/><w:bCs/>" } else { "" };
        body.push_str(&format!(
            r#"<w:p><w:r><w:rPr><w:rFonts w:ascii="{font}" w:hAnsi="{font}" w:cs="{font}"{ea}/>{b}</w:rPr><w:t xml:space="preserve">{text}</w:t></w:r></w:p>"#
        ));
    }
    let bytes = common::docgen::docx(&body, "", "");
    let pkg = uo_opc::Package::open(&bytes, &Default::default(), &Default::default()).unwrap();
    read_document(&pkg, &ReadOptions::default()).unwrap()
}

fn open_file(stem: &str) -> Arc<[u8]> {
    let repo = common::repo();
    for dir in ["shared/fonts/files", "site/assets/fonts"] {
        if let Ok(b) = std::fs::read(repo.join(dir).join(format!("{stem}.ttf"))) {
            return Arc::from(b);
        }
    }
    panic!("{stem}.ttf: not in the repository's open fonts");
}

/// The browser's environment: Calibri and Times New Roman answered by their open metric substitutes (what the
/// resolver pushes), nothing else.
fn browser() -> Arc<FontRegistry> {
    let reg = Arc::new(FontRegistry::with_profile(FontProfile::Desktop, FaceCache::shared()));
    for (family, stem) in [("Calibri", "carlito"), ("Times New Roman", "liberationserif")] {
        let faces = vec![
            HostFace::new(Variant::Regular, open_file(&format!("{stem}-regular"))),
            HostFace::new(Variant::Bold, open_file(&format!("{stem}-bold"))),
        ];
        reg.push_family(family, FontSource::Substitute, true, faces).unwrap();
    }
    reg
}

/// Every laid-out character and the family of the face drawing it.
fn drawn(l: &Layout) -> BTreeMap<u32, String> {
    let mut out = BTreeMap::new();
    for lp in &l.pages {
        let cols = &lp.page.list.glyphs;
        for it in &lp.page.list.items {
            if let Item::Glyphs { face, glyphs, flags, run, .. } = it {
                let res = l.resources.faces.get(face.index()).unwrap();
                let fam = String::from_utf16_lossy(l.resources.sym(res.family));
                // a shaped run (front C): every code point is in the run's text, a cluster's later ones too
                if flags.has(uo_render::types::RunFlags::SHAPED) {
                    let t = lp.page.list.text_of(lp.page.list.run(*run).unwrap().text);
                    for c in char::decode_utf16(t.iter().copied()).flatten().filter(|&c| c != '\0') {
                        out.insert(u32::from(c), fam.clone());
                    }
                    continue;
                }
                let s = glyphs.start as usize;
                for &cp in &cols.cp[s..s + glyphs.len as usize] {
                    out.insert(cp, fam.clone());
                }
            }
        }
    }
    out
}

fn layout(reg: &Arc<FontRegistry>, doc: &uo_docx::Document, o: &LayoutOptions) -> Layout {
    let p = provider(reg, PolicyName::Viewer).unwrap();
    let mut eng = LayoutEngine::with_hyphenation(common::hyph::hyph_registry());
    eng.layout(DocView::new(doc), p.as_ref(), o).unwrap().clone()
}

/// The families the layout asked for and the registry lacked, with their variants.
fn missing(reg: &FontRegistry) -> BTreeMap<String, BTreeSet<&'static str>> {
    reg.take_missing().into_iter().map(|m| (m.family.to_string(), m.variants.iter().map(|v| v.name()).collect())).collect()
}

/// `(run font, eastAsia font, text, the open substitute Word's font stands in for)`; the texts share no character.
const CASES: [(&str, Option<&str>, &str, &str); 12] = [
    // Japanese in a sans run: Word's MS Gothic; in a serif run: MS Mincho
    ("Calibri", None, "日本語", "Noto Sans JP"),
    ("Times New Roman", None, "かな", "Noto Serif JP"),
    // Korean: Malgun Gothic / Batang
    ("Calibri", None, "한국어", "Noto Sans KR"),
    ("Times New Roman", None, "바다", "Noto Serif KR"),
    // Chinese in a run whose eastAsia font is an Office font the host lacks: that font's substitute
    ("Calibri", Some("SimSun"), "中文", "Noto Serif SC"),
    ("Calibri", Some("Microsoft JhengHei"), "繁體", "Noto Sans TC"),
    // Arabic: Word's Arial (sans run) or Times New Roman (serif run), which lack it here
    ("Calibri", None, "عربي", "Noto Sans Arabic"),
    ("Times New Roman", None, "سلام", "Noto Naskh Arabic"),
    // Hebrew in a sans run: Word's Arial, absent (Liberation Serif of the chain has Hebrew, but it is not Arial)
    ("Calibri", None, "עברית", "Noto Sans Hebrew"),
    // Thai: Leelawadee UI; Devanagari: Nirmala UI
    ("Calibri", None, "ภาษา", "Noto Sans Thai"),
    ("Calibri", None, "हिन्दी", "Noto Sans Devanagari"),
    // a run in an Indic Office font by name: Mangal's substitute
    ("Mangal", None, "कमल", "Noto Sans Devanagari"),
];

fn case_runs() -> Vec<Run<'static>> {
    CASES.iter().map(|(f, ea, t, _)| (*f, *ea, false, *t)).collect()
}

/// With only open fonts (the browser before the substitutes arrive), each script asks for the open substitute of
/// Word's font; once the host pushes them, each character is drawn by its substitute.
#[test]
fn each_script_asks_for_the_substitute_of_words_font_and_is_drawn_by_it() {
    let reg = browser();
    let doc = document(&case_runs());
    let o = common::hyph::hyph_opts();
    let _ = layout(&reg, &doc, &o);
    let miss = missing(&reg);
    for (font, ea, text, sub) in CASES {
        assert!(miss.contains_key(sub), "{font}/{ea:?} {text}: {sub} not asked for; asked {:?}", miss.keys());
    }
    // the host answers the substitutes (each with the code points of its texts)
    let mut by_sub: BTreeMap<&str, Vec<u32>> = BTreeMap::new();
    for (_, _, text, sub) in CASES {
        by_sub.entry(sub).or_default().extend(cps(text));
    }
    for (sub, points) in &by_sub {
        reg.push_family(sub, FontSource::Bundled, true, vec![HostFace::new(Variant::Regular, Arc::from(synth_font(sub, points, 1)))])
            .unwrap();
    }
    let got = drawn(&layout(&reg, &doc, &o));
    for (font, ea, text, sub) in CASES {
        for cp in cps(text) {
            assert_eq!(got.get(&cp).map(String::as_str), Some(sub), "{font}/{ea:?} U+{cp:04X} of {text}");
        }
    }
}

/// Where Word's font has a metric stand-in that has the script, the stand-in draws it (Arial → Liberation Sans has
/// Hebrew): the open script substitute only stands in for a font the host lacks.
#[test]
fn a_metric_stand_in_of_words_font_keeps_its_place() {
    let reg = browser();
    let faces = vec![HostFace::new(Variant::Regular, open_file("liberationsans-regular"))];
    reg.push_family("Arial", FontSource::Substitute, true, faces).unwrap();
    let doc = document(&[("Calibri", None, false, "עברית")]);
    let got = drawn(&layout(&reg, &doc, &common::hyph::hyph_opts()));
    assert_eq!(got.get(&0x05e2).map(String::as_str), Some("Arial"));
    assert!(!missing(&reg).contains_key("Noto Sans Hebrew"));
}

/// The frozen chain (`ts_strict`, the parity replays) asks for no substitute.
#[test]
fn ts_strict_keeps_the_frozen_chain() {
    let reg = browser();
    let doc = document(&case_runs());
    let _ = layout(&reg, &doc, &common::hyph::hyph_opts().ts_strict());
    let miss = missing(&reg);
    for (.., sub) in CASES {
        assert!(!miss.contains_key(sub), "{sub}: {:?}", miss.keys());
    }
}

/// The slice table the browser's Write module gets (`cjk-slices.bin`).
fn sliced_browser() -> Arc<FontRegistry> {
    let reg = browser();
    reg.set_cjk_slices(Some(Arc::new(CjkSliceTable::parse(&cjk_slices::encode_builtin()).unwrap())));
    reg
}

/// In sliced mode a CJK character the fonts lack asks for the whole substitute first and then for its slice, regular
/// or bold (the 700 file): the host fetches exactly the slices the text uses, and each character is drawn by its slice.
#[test]
fn sliced_mode_asks_for_the_slices_the_text_uses() {
    let reg = sliced_browser();
    let runs: [Run<'_>; 3] = [("Calibri", None, false, "日本"), ("Calibri", None, true, "日本"), ("Times New Roman", None, false, "한")];
    let doc = document(&runs);
    let o = common::hyph::hyph_opts();
    let _ = layout(&reg, &doc, &o);
    let miss = missing(&reg);
    let jp = |c: char| cjk_slices::slice_of("Noto Sans JP", u32::from(c)).unwrap();
    let kr = cjk_slices::slice_of("Noto Serif KR", u32::from('한')).unwrap();
    let mut want: BTreeMap<String, BTreeSet<&str>> = BTreeMap::new();
    for c in ['日', '本'] {
        let v = want.entry(cjk_slices::slice_family("Noto Sans JP", jp(c))).or_default();
        v.insert("regular");
        v.insert("bold");
    }
    want.entry(cjk_slices::slice_family("Noto Serif KR", kr)).or_default().insert("regular");
    for (fam, variants) in &want {
        assert_eq!(miss.get(fam), Some(variants), "{fam}: asked {miss:?}");
    }
    // the whole families are asked first (a host with the whole font answers them)
    assert!(miss.contains_key("Noto Sans JP") && miss.contains_key("Noto Serif KR"));
    let slices: Vec<&String> = miss.keys().filter(|f| f.contains('#')).collect();
    assert_eq!(slices.len(), want.len(), "only the slices of the text: {slices:?}");
    // the host pushes each slice (its 400 and 700 files)
    for fam in want.keys() {
        let all: Vec<u32> = cps("日本한");
        let faces = vec![
            HostFace::new(Variant::Regular, Arc::from(synth_font(fam, &all, 0x2_0000))),
            HostFace::new(Variant::Bold, Arc::from(synth_font(fam, &all, 0x2_0000))),
        ];
        reg.push_family(fam, FontSource::Bundled, true, faces).unwrap();
    }
    let l = layout(&reg, &doc, &o);
    let got = drawn(&l);
    assert_eq!(got.get(&u32::from('日')), Some(&cjk_slices::slice_family("Noto Sans JP", jp('日'))));
    assert_eq!(got.get(&u32::from('한')), Some(&cjk_slices::slice_family("Noto Serif KR", kr)));
    // the bold run is drawn by the slice's bold face, not a synthetic bold
    let bold_faces: Vec<_> =
        l.resources.faces.iter().filter(|f| f.bold && String::from_utf16_lossy(l.resources.sym(f.family)).contains('#')).collect();
    assert!(!bold_faces.is_empty() && bold_faces.iter().all(|f| !f.synth_bold));
}

/// The table arriving between two relayouts of the same engine and provider (the browser's loop: the table is
/// fetched once a sliced family was missing) lays the CJK text out again with the slices: neither the kept run nor the
/// paragraph memo serves the layout made without the table.
#[test]
fn the_table_arriving_invalidates_the_incremental_layout() {
    let reg = browser();
    let doc = document(&[("Calibri", None, false, "日本"), ("Calibri", None, false, "Latin text"), ("Calibri", None, false, "本日")]);
    let o = common::hyph::hyph_opts();
    let p = provider(&reg, PolicyName::Viewer).unwrap();
    let mut eng =
        LayoutEngine::with_hyphenation(common::hyph::hyph_registry()).with_incremental(uo_docx_layout::incr::IncrConfig::default());
    for _ in 0..2 {
        let _ = eng.relayout(DocView::new(&doc), &[], p.as_ref(), &o).unwrap();
    }
    let first = missing(&reg);
    assert!(first.contains_key("Noto Sans JP") && !first.keys().any(|f| f.contains('#')), "{first:?}");
    reg.set_cjk_slices(Some(Arc::new(CjkSliceTable::parse(&cjk_slices::encode_builtin()).unwrap())));
    let _ = eng.relayout(DocView::new(&doc), &[], p.as_ref(), &o).unwrap();
    let report = eng.last_relayout().unwrap();
    assert_eq!(report.reason, Some(uo_docx_layout::incr::FallbackReason::Provider), "{report:?}");
    let second = missing(&reg);
    for c in ['日', '本'] {
        let slice = cjk_slices::slice_family("Noto Sans JP", cjk_slices::slice_of("Noto Sans JP", u32::from(c)).unwrap());
        assert!(second.contains_key(&slice), "{slice}: {second:?}");
    }
}

/// The native library: the whole Noto Sans JP found in a font folder (the NuGet fonts package, or the OS) draws the
/// Japanese of a Calibri run through the server policy; no slicing natively.
#[cfg(not(target_family = "wasm"))]
#[test]
fn a_native_index_with_the_whole_family_draws_it() {
    use uo_fonts::FontLimits;
    use uo_fonts::registry::FontBudget;

    let dir = std::env::temp_dir().join(format!("uo-script-subst-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("NotoSansJP-Regular.ttf"), synth_font("Noto Sans JP", &cps("日本語"), 0x2_0000)).unwrap();
    let cache = Arc::new(FaceCache::new(FontBudget::of(FontProfile::Desktop), FontLimits::default()));
    let index =
        uo_fonts::system::SystemFontIndex::with_roots(vec![dir.clone(), common::repo().join("shared/fonts/files")], Arc::clone(&cache));
    let reg = Arc::new(FontRegistry::new(FontBudget::of(FontProfile::Desktop), cache).with_source(Arc::new(index)));
    let p = provider(&reg, PolicyName::ServerSubstitute).unwrap();
    assert!(p.cjk_slices().is_none(), "natively the CJK substitutes are whole");
    let doc = document(&[("Calibri", None, false, "日本語")]);
    let mut eng = LayoutEngine::with_hyphenation(common::hyph::hyph_registry());
    let got = drawn(eng.layout(DocView::new(&doc), p.as_ref(), &common::hyph::hyph_opts()).unwrap());
    let _ = std::fs::remove_dir_all(&dir);
    for cp in cps("日本語") {
        assert_eq!(got.get(&cp).map(String::as_str), Some("Noto Sans JP"), "U+{cp:04X}");
    }
}

/// Simplified Chinese in a Calibri run with a theme eastAsia slot and `zh-CN` (the A2 rule's MS Mincho, Word's Han face
/// under a named slot): the simplified-only ideographs MS Mincho (and Noto Serif JP) lack go on down Word's measured Han
/// order (`word-han.json`: Microsoft JhengHei draws them) to JhengHei's substitutes — Noto Sans TC lacks them too, Noto
/// Sans SC (`cjk_coverage_substitutes`) has them; the ideograph Noto Serif JP has stays there.
fn simplified_doc() -> uo_docx::Document {
    let body = r#"<w:p><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsiaTheme="minorEastAsia"/><w:lang w:eastAsia="zh-CN"/></w:rPr><w:t>测简试这漢</w:t></w:r></w:p>"#;
    let bytes = common::docgen::docx(body, "", "");
    let pkg = uo_opc::Package::open(&bytes, &Default::default(), &Default::default()).unwrap();
    read_document(&pkg, &ReadOptions::default()).unwrap()
}

#[test]
fn simplified_ideographs_go_on_to_the_next_family_that_has_them() {
    let reg = browser();
    for (fam, text) in [("Noto Serif JP", "漢"), ("Noto Sans TC", "漢"), ("Noto Sans SC", "测简试这漢")] {
        reg.push_family(
            fam,
            FontSource::Bundled,
            true,
            vec![HostFace::new(Variant::Regular, Arc::from(synth_font(fam, &cps(text), 0x2_0000)))],
        )
        .unwrap();
    }
    let got = drawn(&layout(&reg, &simplified_doc(), &common::hyph::hyph_opts()));
    for c in "测简试这".chars() {
        assert_eq!(got.get(&u32::from(c)).map(String::as_str), Some("Noto Sans SC"), "{c}");
    }
    assert_eq!(got.get(&u32::from('漢')).map(String::as_str), Some("Noto Serif JP"));
}

/// The same in sliced mode: a code point no slice of Noto Serif JP (nor of Noto Sans TC) maps moves on — the slices of
/// Noto Sans SC are asked for, and draw it.
#[test]
fn sliced_mode_moves_past_a_family_whose_slices_lack_the_character() {
    let reg = sliced_browser();
    let doc = simplified_doc();
    let o = common::hyph::hyph_opts();
    for c in "测简试这".chars() {
        assert_eq!(cjk_slices::slice_of("Noto Serif JP", u32::from(c)), None, "{c}");
        assert_eq!(cjk_slices::slice_of("Noto Sans TC", u32::from(c)), None, "{c}");
    }
    let _ = layout(&reg, &doc, &o);
    let miss = missing(&reg);
    let sc = |c: char| cjk_slices::slice_family("Noto Sans SC", cjk_slices::slice_of("Noto Sans SC", u32::from(c)).unwrap());
    let jp = cjk_slices::slice_family("Noto Serif JP", cjk_slices::slice_of("Noto Serif JP", u32::from('漢')).unwrap());
    for c in "测简试这".chars() {
        assert!(miss.contains_key(&sc(c)), "{}: {miss:?}", sc(c));
    }
    assert!(miss.contains_key(&jp), "{jp}: {miss:?}");
    let mut pushed = BTreeSet::new();
    for c in "测简试这".chars() {
        pushed.insert(sc(c));
    }
    pushed.insert(jp.clone());
    for fam in &pushed {
        let faces = vec![HostFace::new(Variant::Regular, Arc::from(synth_font(fam, &cps("测简试这漢"), 0x2_0000)))];
        reg.push_family(fam, FontSource::Bundled, true, faces).unwrap();
    }
    let got = drawn(&layout(&reg, &doc, &o));
    for c in "测简试这".chars() {
        assert_eq!(got.get(&u32::from(c)), Some(&sc(c)), "{c}");
    }
    assert_eq!(got.get(&u32::from('漢')), Some(&jp));
}
