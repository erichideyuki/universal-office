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

    #[test]
    fn m1_no_leak() {
        assert_no_leak(|| (bundled("carlito"), bundled("nope"), metric_substitute("calibri"), metric_substitute("nope")));
        assert_no_leak(|| bundled_file_name("carlito", Variant::BoldItalic));
        assert_no_leak(|| (script_substitute("nirmala ui", "deva"), script_substitute("nope", "")));
    }
}
