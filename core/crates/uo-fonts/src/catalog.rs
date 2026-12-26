//! The catalog of bundled open fonts, the metric-compatible substitutes, the families worth
//! probing for and the open substitutes of Office's script fallback fonts. The tables are generated
//! from `shared/fonts/src/catalog.ts` (`tools/gen_catalog.mjs`, G9) and checked in as
//! `catalog_tables.rs`. Lookups use own keys only: the TS indexed plain objects, so
//! `METRIC_SUBSTITUTES['constructor']` was a function there (accepted by name, G9).
//!
//! Office's fallback fonts per script themselves (which family Word, PowerPoint and Excel draw a
//! character the run's font lacks with) are [`script_fallbacks`], measured in Office (2026-12).

use crate::variant::Variant;

/// A bundled open family: its name and the file stem (`<file>-<variant>.ttf`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BundledFamily {
    pub family: &'static str,
    pub file: &'static str,
}

include!("catalog_tables.rs");

pub mod office_faces;
pub mod office_metrics;
pub mod script_fallbacks;

/// The bundled family for a lowercase family key.
pub fn bundled(family: &str) -> Option<BundledFamily> {
    BUNDLED.iter().find(|(key, _)| *key == family).map(|(_, value)| *value)
}

/// `<file>-<variant>.ttf` with the variant in lower case (`bolditalic`).
pub fn bundled_file_name(file: &str, variant: Variant) -> String {
    let variant = match variant {
        Variant::Regular => "regular",
        Variant::Bold => "bold",
        Variant::Italic => "italic",
        Variant::BoldItalic => "bolditalic",
    };
    format!("{file}-{variant}.ttf")
}

/// The metric-compatible substitute of a lowercase family key (Calibri to Carlito, ...).
pub fn metric_substitute(family: &str) -> Option<&'static str> {
    METRIC_SUBSTITUTES.iter().find(|(key, _)| *key == family).map(|(_, value)| *value)
}

/// The OPEN substitute of one of Office's script fallback fonts for a script ([`SCRIPT_SUBSTITUTES`]: MS Mincho to
/// Noto Serif JP, Nirmala UI in Tamil to Noto Sans Tamil, Arial in Arabic to Noto Sans Arabic, ...): `family` a
/// lowercase key, `script` a lowercase ISO 15924 tag ([`script_fallbacks::Script::tag`]); the pair first, then the
/// family for any script. Not metric-compatible: it draws the script where the Microsoft font is absent.
pub fn script_substitute(family: &str, script: &str) -> Option<&'static str> {
    let find = |sc: &str| SCRIPT_SUBSTITUTES.iter().find(|(key, s, _)| *key == family && *s == sc).map(|(_, _, value)| *value);
    find(script).or_else(|| find(""))
}

/// [`script_substitute`] when the open family draws `script`: a row of its for that very script, a row for any script
/// whose Microsoft family is Office's fallback of `script` in some application ([`script_fallbacks::script_fallbacks`]:
/// Segoe UI Emoji → Noto Emoji only for emoji, Angsana New → Noto Serif Thai for Thai), or a CJK substitute for Han,
/// Hangul or Bopomofo. A fallback chain's general tail (Segoe UI Emoji, Cambria Math… after the script's own families)
/// then never asks for a substitute that cannot have the character. `family` a lowercase key.
pub fn script_substitute_for(family: &str, script: script_fallbacks::Script) -> Option<&'static str> {
    use script_fallbacks::{FallbackStyle, OfficeApp, Script};
    let open = script_substitute(family, script.tag())?;
    let office_falls_back_to = |fam: &str| {
        [OfficeApp::Word, OfficeApp::PowerPoint, OfficeApp::Excel].into_iter().any(|app| {
            [false, true].into_iter().any(|serif| {
                [false, true].into_iter().any(|slot_named| {
                    script_fallbacks::script_fallbacks(app, script, FallbackStyle { serif, slot_named })
                        .iter()
                        .any(|f| f.eq_ignore_ascii_case(fam))
                })
            })
        })
    };
    let cjk = bundled(&uo_jsnum::text::to_lowercase(open)).is_none() && matches!(script, Script::Hani | Script::Hang | Script::Bopo);
    let serves = cjk
        || SCRIPT_SUBSTITUTES
            .iter()
            .any(|(fam, tag, o)| *o == open && (*tag == script.tag() || (tag.is_empty() && office_falls_back_to(fam))));
    serves.then_some(open)
}

/// Open families that draw what a Microsoft CJK font has beyond its regional substitute: (lower-case Microsoft family,
/// first and last code point, open family). Word draws the simplified-only ideographs a Japanese face lacks with
/// Microsoft JhengHei (2026-12-12, `core/tests/fixtures/fallback-oracle/word-han.json`), whose substitute Noto Sans TC
/// does not map them; Noto Sans SC is the same design (Source Han Sans) with the simplified forms. Malgun Gothic has
/// extension A, Noto Sans KR does not.
pub const CJK_COVERAGE_SUBSTITUTES: &[(&str, u32, u32, &str)] = &[
    ("microsoft jhenghei", 0x2e80, 0x3_ffff, "Noto Sans SC"),
    ("microsoft jhenghei ui", 0x2e80, 0x3_ffff, "Noto Sans SC"),
    ("malgun gothic", 0x3400, 0x4dbf, "Noto Sans SC"),
];

/// The open families for `cp` of the Microsoft CJK font `family` (a lower-case key) beyond [`script_substitute`]
/// ([`CJK_COVERAGE_SUBSTITUTES`]), in order.
pub fn cjk_coverage_substitutes(family: &str, cp: u32) -> impl Iterator<Item = &'static str> + '_ {
    CJK_COVERAGE_SUBSTITUTES.iter().filter(move |(f, lo, hi, _)| *f == family && (*lo..=*hi).contains(&cp)).map(|(_, _, _, o)| *o)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;
    use uo_alloc::assert_no_leak;

    #[test]
    fn lookups_use_own_keys_only() {
        assert_eq!(bundled("carlito"), Some(BundledFamily { family: "Carlito", file: "carlito" }));
        assert_eq!(bundled("liberation sans").map(|b| b.file), Some("liberationsans"));
        assert_eq!(bundled("Carlito"), None);
        assert_eq!(bundled("constructor"), None);
        assert_eq!(bundled("__proto__"), None);
        assert_eq!(metric_substitute("calibri"), Some("Carlito"));
        assert_eq!(metric_substitute("arial unicode ms"), Some("Liberation Sans"));
        assert_eq!(metric_substitute("toString"), None);
        assert_eq!(metric_substitute("constructor"), None);
        assert_eq!(metric_substitute(""), None);
        assert_eq!(DEFAULT_FAMILY, "Liberation Sans");
    }

    #[test]
    fn file_names_use_the_lower_case_variant() {
        assert_eq!(bundled_file_name("carlito", Variant::Regular), "carlito-regular.ttf");
        assert_eq!(bundled_file_name("carlito", Variant::Bold), "carlito-bold.ttf");
        assert_eq!(bundled_file_name("carlito", Variant::Italic), "carlito-italic.ttf");
        assert_eq!(bundled_file_name("carlito", Variant::BoldItalic), "carlito-bolditalic.ttf");
    }

    #[test]
    fn tables_keep_the_ts_order_and_duplicates() {
        // the frozen TS tables first (5 and 13 entries), then the symbol fonts of plan A5, then the 34 Noto families of
        // the script substitutes outside CJK (plan A3, tools/fonts/scripts)
        assert_eq!(BUNDLED.len(), 44);
        assert_eq!(BUNDLED.get(10), Some(&("noto sans arabic", BundledFamily { family: "Noto Sans Arabic", file: "notosansarabic" })));
        assert_eq!(BUNDLED.last().map(|b| b.1.file), Some("notoemoji"));
        assert_eq!(BUNDLED.first().map(|b| b.0), Some("liberation sans"));
        assert_eq!(BUNDLED.get(4).map(|b| b.0), Some("caladea"));
        assert_eq!(METRIC_SUBSTITUTES.len(), 18);
        assert_eq!(METRIC_SUBSTITUTES.first(), Some(&("calibri", "Carlito")));
        assert_eq!(METRIC_SUBSTITUTES.get(12), Some(&("cousine", "Liberation Mono")));
        assert_eq!(metric_substitute("wingdings"), Some("Shearwater"));
        assert_eq!(metric_substitute("wingdings 3"), Some("Shearwater 3"));
        assert_eq!(metric_substitute("symbol"), Some("Countersign"));
        assert_eq!(bundled("skein").map(|b| bundled_file_name(b.file, Variant::Regular)).as_deref(), Some("skein-regular.ttf"));
        assert_eq!(PROBE_FAMILIES.first(), Some(&"Arial"));
        assert_eq!(PROBE_FAMILIES.last(), Some(&"Ubuntu Mono"));
        assert_eq!(PROBE_FAMILIES.iter().filter(|f| **f == "Rockwell").count(), 2);
        for (key, _) in BUNDLED {
            assert_eq!(*key, uo_jsnum::text::to_lowercase(key));
        }
    }

    fn quoted(line: &str) -> Vec<String> {
        let mut out = Vec::new();
        let mut rest = line;
        while let Some(i) = rest.find('\'') {
            let tail = &rest[i + 1..];
            let Some(j) = tail.find('\'') else { break };
            out.push(tail[..j].to_owned());
            rest = &tail[j + 1..];
        }
        out
    }

    fn block<'a>(source: &'a str, name: &str, open: char, close: &str) -> &'a str {
        let at = source.find(&format!("const {name}")).unwrap();
        let tail = &source[at..];
        let from = tail.find(&format!("= {open}")).unwrap() + 2;
        let tail = &tail[from..];
        &tail[..tail.find(close).unwrap()]
    }

    fn without_comments(block: &str) -> String {
        block.lines().map(|l| l.find("//").map_or(l, |i| &l[..i])).collect::<Vec<_>>().join("\n")
    }

    #[test]
    fn the_tables_match_the_ts_source_while_it_exists() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../shared/fonts/src/catalog.ts");
        let Ok(source) = std::fs::read_to_string(&path) else {
            eprintln!("catalog.ts not found; the re-parse test needs the TS source");
            return;
        };
        let source = source.replace("\r\n", "\n");

        let default = quoted(source.lines().find(|l| l.contains("DEFAULT_FAMILY =")).unwrap());
        assert_eq!(default, [DEFAULT_FAMILY]);

        let bundled_block = without_comments(block(&source, "BUNDLED", '{', "\n};"));
        let mut expected_bundled = Vec::new();
        for line in bundled_block.lines().filter(|l| l.contains("family:")) {
            let q = quoted(line);
            let key = match uo_jsnum::text::trim(line).strip_prefix('\'') {
                Some(_) => q[0].clone(),
                None => uo_jsnum::text::trim(line).split(':').next().unwrap().to_owned(),
            };
            let values = &q[q.len() - 2..];
            expected_bundled.push((key, values[0].clone(), values[1].clone()));
        }
        let actual: Vec<(String, String, String)> =
            BUNDLED.iter().map(|(k, b)| ((*k).to_owned(), b.family.to_owned(), b.file.to_owned())).collect();
        assert_eq!(actual, expected_bundled);

        let subs_block = without_comments(block(&source, "METRIC_SUBSTITUTES", '{', "\n};"));
        let mut expected_subs = Vec::new();
        for line in subs_block.lines().filter(|l| l.contains(':')) {
            let q = quoted(line);
            let key = match uo_jsnum::text::trim(line).strip_prefix('\'') {
                Some(_) => q[0].clone(),
                None => uo_jsnum::text::trim(line).split(':').next().unwrap().to_owned(),
            };
            expected_subs.push((key, q[q.len() - 1].clone()));
        }
        let actual: Vec<(String, String)> = METRIC_SUBSTITUTES.iter().map(|(k, v)| ((*k).to_owned(), (*v).to_owned())).collect();
        assert_eq!(actual, expected_subs);

        let probes_block = without_comments(block(&source, "PROBE_FAMILIES", '[', "\n];"));
        let expected_probes: Vec<String> = probes_block.lines().flat_map(quoted).collect();
        let actual: Vec<String> = PROBE_FAMILIES.iter().map(|f| (*f).to_owned()).collect();
        assert_eq!(actual, expected_probes);
    }

    #[test]
    fn cjk_coverage_beyond_the_regional_substitute() {
        assert_eq!(cjk_coverage_substitutes("microsoft jhenghei", 0x6d4b).collect::<Vec<_>>(), ["Noto Sans SC"]);
        assert_eq!(cjk_coverage_substitutes("malgun gothic", 0x3400).collect::<Vec<_>>(), ["Noto Sans SC"]);
        assert_eq!(cjk_coverage_substitutes("malgun gothic", 0x6d4b).count(), 0);
        assert_eq!(script_substitute("mingliu-extb", "hani"), Some("Noto Serif TC"));
        assert_eq!(cjk_coverage_substitutes("ms mincho", 0x6d4b).count(), 0);
    }

    #[test]
    fn script_substitutes_by_family_and_script() {
        assert_eq!(script_substitute("ms mincho", "hani"), Some("Noto Serif JP"));
        assert_eq!(script_substitute("ms gothic", "hani"), Some("Noto Sans JP"));
        assert_eq!(script_substitute("malgun gothic", "hang"), Some("Noto Sans KR"));
        assert_eq!(script_substitute("nirmala ui", "taml"), Some("Noto Sans Tamil"));
        assert_eq!(script_substitute("nirmala ui", "thai"), None);
        assert_eq!(script_substitute("arial", "arab"), Some("Noto Sans Arabic"));
        assert_eq!(script_substitute("times new roman", "hebr"), Some("Noto Serif Hebrew"));
        assert_eq!(script_substitute("arial", ""), None);
        assert_eq!(script_substitute("leelawadee ui", "laoo"), Some("Noto Sans Lao"));
        assert_eq!(script_substitute("MS Mincho", "hani"), None);
        assert_eq!(script_substitute("constructor", ""), None);
        // every family a script fallback chain names has an open substitute for its script (the Word/PowerPoint/Excel
        // tables)
        use script_fallbacks::{FallbackStyle, OfficeApp, Script, script_fallbacks};
        for app in [OfficeApp::Word, OfficeApp::PowerPoint, OfficeApp::Excel] {
            for script in Script::ALL {
                for serif in [false, true] {
                    for slot_named in [false, true] {
                        for fam in script_fallbacks(app, script, FallbackStyle { serif, slot_named }) {
                            let key = uo_jsnum::text::to_lowercase(fam);
                            // (Times New Roman and Arial for arrows: their metric substitutes draw them)
                            let open = script_substitute(&key, script.tag()).or_else(|| metric_substitute(&key));
                            assert!(open.is_some(), "{app:?} {script:?}: {fam}");
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn a_substitute_is_asked_only_for_the_scripts_it_draws() {
        use script_fallbacks::Script;
        assert_eq!(script_substitute_for("segoe ui emoji", Script::Emoji), Some("Noto Emoji"));
        assert_eq!(script_substitute_for("segoe ui emoji", Script::Hani), None);
        assert_eq!(script_substitute_for("cambria math", Script::Arrows), Some("Noto Sans Math"));
        assert_eq!(script_substitute_for("cambria math", Script::Thai), None);
        assert_eq!(script_substitute_for("segoe ui symbol", Script::Arab), None);
        assert_eq!(script_substitute_for("ms gothic", Script::Hani), Some("Noto Sans JP"));
        // a slot face (a:ea SimSun, a Hindi run's Mangal) keeps its substitute for its script
        assert_eq!(script_substitute_for("simsun", Script::Hani), Some("Noto Serif SC"));
        assert_eq!(script_substitute_for("mangal", Script::Deva), Some("Noto Sans Devanagari"));
        assert_eq!(script_substitute_for("mangal", Script::Thai), None);
        assert_eq!(script_substitute_for("angsana new", Script::Thai), Some("Noto Serif Thai"));
        assert_eq!(script_substitute_for("arial", Script::Arab), Some("Noto Sans Arabic"));
    }

    #[test]
    fn every_script_substitute_outside_cjk_is_bundled() {
        // the CJK families are sliced (tools/fonts/cjk, served from `<base>/cjk/`); every other open substitute is a
        // bundled family whose file stem is its lower-case name without spaces (tools/fonts/scripts)
        let cjk = |f: &str| ["JP", "SC", "TC", "KR"].iter().any(|r| f.ends_with(&format!(" {r}")));
        for (_, _, open) in SCRIPT_SUBSTITUTES {
            if cjk(open) {
                assert_eq!(bundled(&uo_jsnum::text::to_lowercase(open)), None, "{open}");
                continue;
            }
            let b = bundled(&uo_jsnum::text::to_lowercase(open)).unwrap_or_else(|| panic!("{open} is not bundled"));
            assert_eq!(b.family, *open);
            assert_eq!(b.file, uo_jsnum::text::to_lowercase(open).replace(' ', ""));
        }
    }

    #[test]
    fn the_script_substitutes_match_the_ts_source_while_it_exists() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../shared/fonts/src/catalog.ts");
        let Ok(source) = std::fs::read_to_string(&path) else {
            eprintln!("catalog.ts not found; the re-parse test needs the TS source");
            return;
        };
        let source = source.replace("\r\n", "\n");
        let block = without_comments(block(&source, "SCRIPT_SUBSTITUTES", '[', "\n];"));
        let expected: Vec<(String, String, String)> = block
            .lines()
            .filter(|l| uo_jsnum::text::trim(l).starts_with("['"))
            .map(|l| {
                let q = quoted(l);
                (q[0].clone(), q[1].clone(), q[2].clone())
            })
            .collect();
        let actual: Vec<(String, String, String)> =
            SCRIPT_SUBSTITUTES.iter().map(|(a, b, c)| ((*a).to_owned(), (*b).to_owned(), (*c).to_owned())).collect();
        assert_eq!(actual, expected);
    }

    /// `shared/fonts/src/office-fallbacks.ts` as these tables give it (the browser's copy for the Slides and Sheet font
    /// stacks; record `uo-fonts.md` "Script fallbacks on the Slides and Sheet screens").
    fn office_fallbacks_ts() -> String {
        use script_fallbacks::{FallbackStyle, OfficeApp, Script, script_fallbacks, script_of};
        let lower = |s: &str| uo_jsnum::text::to_lowercase(s);
        // PowerPoint's or Excel's families for every script, in `Script::ALL` order, each followed by its open substitute
        let stack = |app: OfficeApp, serif: bool| {
            let mut out: Vec<&'static str> = Vec::new();
            for script in Script::ALL {
                for fam in script_fallbacks(app, script, FallbackStyle { serif, slot_named: false }) {
                    let sub = script_substitute(&lower(fam), script.tag());
                    for f in std::iter::once(*fam).chain(sub) {
                        if !out.contains(&f) {
                            out.push(f);
                        }
                    }
                }
            }
            out
        };
        // the code point runs of every script (`script_of` over the BMP and the planes it names)
        let mut runs: Vec<(Script, u32, u32)> = Vec::new();
        for cp in 0..=0x3ffffu32 {
            let Some(s) = script_of(cp) else { continue };
            match runs.last_mut() {
                Some((ls, _, end)) if *ls == s && *end + 1 == cp => *end = cp,
                _ => runs.push((s, cp, cp)),
            }
        }
        let css = |scripts: &[Script]| {
            let mut rs: Vec<(u32, u32)> = runs.iter().filter(|(s, ..)| scripts.contains(s)).map(|&(_, a, b)| (a, b)).collect();
            rs.sort_unstable();
            let mut merged: Vec<(u32, u32)> = Vec::new();
            for (a, b) in rs {
                match merged.last_mut() {
                    Some((_, end)) if *end + 1 >= a => *end = (*end).max(b),
                    _ => merged.push((a, b)),
                }
            }
            merged.iter().map(|&(a, b)| if a == b { format!("U+{a:X}") } else { format!("U+{a:X}-{b:X}") }).collect::<Vec<_>>().join(", ")
        };
        // the scripts an open substitute draws: its row's script, or (a row for any script) every script whose fallback
        // list names the Microsoft family
        let names = |fam: &str, s: Script| {
            [OfficeApp::Word, OfficeApp::PowerPoint, OfficeApp::Excel].iter().any(|&app| {
                [false, true].iter().any(|&serif| {
                    [false, true]
                        .iter()
                        .any(|&slot_named| script_fallbacks(app, s, FallbackStyle { serif, slot_named }).iter().any(|f| lower(f) == fam))
                })
            })
        };
        let mut families: Vec<(&'static str, Vec<Script>)> = Vec::new();
        for (fam, tag, open) in SCRIPT_SUBSTITUTES {
            if bundled(&lower(open)).is_none() {
                continue; // the CJK families: sliced, their slices carry their own ranges
            }
            let scripts: Vec<Script> =
                Script::ALL.into_iter().filter(|s| if tag.is_empty() { names(fam, *s) } else { s.tag() == *tag }).collect();
            match families.iter_mut().find(|(o, _)| o == open) {
                Some((_, ss)) => {
                    for s in scripts {
                        if !ss.contains(&s) {
                            ss.push(s);
                        }
                    }
                }
                None => families.push((open, scripts)),
            }
        }
        let mut t = String::from(
            "// Generated by `UO_BLESS=1 cargo test -p uo-fonts --lib office_fallbacks` from uo_fonts::catalog (script_fallbacks,\n\
             // SCRIPT_SUBSTITUTES, script_of) - do not edit. Record core/docs/modules/uo-fonts.md \"Script fallbacks on the Slides and\n\
             // Sheet screens\".\n\n",
        );
        t.push_str(
            "/**\n * PowerPoint's and Excel's fallback families for a character the run's font lacks (`script_fallbacks` without a named\n \
             * slot, by the class of the latin face), every script in turn, each Microsoft family followed by its open substitute: the\n \
             * tail of the Slides and Sheet CSS font stacks, so the browser falls back per character as the engine does.\n */\n",
        );
        t.push_str("export const OFFICE_FALLBACKS: Readonly<Record<'powerpoint' | 'excel', { readonly sans: readonly string[]; readonly serif: readonly string[] }>> = {\n");
        for (key, app) in [("powerpoint", OfficeApp::PowerPoint), ("excel", OfficeApp::Excel)] {
            t.push_str(&format!("  {key}: {{\n"));
            for (style, serif) in [("sans", false), ("serif", true)] {
                t.push_str(&format!("    {style}: [\n"));
                for f in stack(app, serif) {
                    t.push_str(&format!("      '{f}',\n"));
                }
                t.push_str("    ],\n");
            }
            t.push_str("  },\n");
        }
        t.push_str("};\n\n");
        t.push_str(
            "/**\n * The CSS `unicode-range` of each bundled script substitute (lower case): the code points of the scripts it stands in\n \
             * for (`script_of`), so the browser fetches the face only for text of those scripts.\n */\n",
        );
        t.push_str("export const SCRIPT_FACE_RANGES: Readonly<Record<string, string>> = {\n");
        for (open, scripts) in &families {
            assert!(!scripts.is_empty(), "{open} draws no script");
            t.push_str(&format!("  '{}': '{}',\n", lower(open), css(scripts)));
        }
        t.push_str("};\n\n");
        t.push_str("/** Han, Hangul and Bopomofo (`script_of`): where a CJK substitute is asked for before its slices are known. */\n");
        t.push_str(&format!("export const CJK_RANGES = '{}';\n", css(&[Script::Hani, Script::Hang, Script::Bopo])));
        t
    }

    #[test]
    fn office_fallbacks_ts_is_generated_from_the_tables() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../shared/fonts/src/office-fallbacks.ts");
        let want = office_fallbacks_ts();
        if std::env::var_os("UO_BLESS").is_some() {
            std::fs::write(&path, &want).unwrap();
            return;
        }
        let Ok(have) = std::fs::read_to_string(&path) else {
            eprintln!("office-fallbacks.ts not found; the check needs the TS source");
            return;
        };
        assert!(
            have.replace("\r\n", "\n") == want,
            "{} is stale: UO_BLESS=1 cargo test -p uo-fonts --lib office_fallbacks",
            path.display()
        );
    }

    #[test]
    fn m1_no_leak() {
        assert_no_leak(|| (bundled("carlito"), bundled("nope"), metric_substitute("calibri"), metric_substitute("nope")));
        assert_no_leak(|| bundled_file_name("carlito", Variant::BoldItalic));
        assert_no_leak(|| (script_substitute("nirmala ui", "deva"), script_substitute("nope", "")));
    }
}
