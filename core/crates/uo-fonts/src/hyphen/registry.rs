//! The patterns of a language tag and the hyphenators loaded in an engine. The TS kept the loaded
//! hyphenators in a module global and loaded each language with a dynamic `import()`; here the
//! registry belongs to one engine instance and loading is the caller's (the shell fetches the
//! pattern file, or the native build embeds it: `embedded_patterns`).

use std::sync::Arc;

use super::liang::{HyphenationPatterns, Hyphenator};
use uo_jsnum::text::to_lowercase;

/// The ids with patterns, in the TS order, then Word's data (patterns learned from Microsoft Word's measured break points;
/// record "Hyphenation equal to Word (as built)" in core/docs/modules/uo-docx-layout.md): `en-us-word`, `pt-word`,
/// `es-word` (W14), then `fr-word`, `de-word`, `it-word`, `nl-word` and `pt-pt-word` (W14b, the Office language accessory
/// packs), which no language tag maps to by itself: the layout takes them under Word's rules (its strict TS switch off)
/// when the data is loaded; see [`word_hyphenation_pattern_id`].
pub const HYPHENATION_PATTERN_IDS: [&str; 15] = [
    "pt",
    "en-us",
    "es",
    "fr",
    "de-1996",
    "it",
    "nl",
    "en-us-word",
    "pt-word",
    "es-word",
    "fr-word",
    "de-word",
    "it-word",
    "nl-word",
    "pt-pt-word",
];

/// The frozen TS's ids (`HYPHENATION_PATTERN_IDS` of hyphen/index.ts): what [`pattern_ids_to_load`] knows as ids and
/// what the parity replays compare.
pub const TS_HYPHENATION_PATTERN_IDS: [&str; 7] = ["pt", "en-us", "es", "fr", "de-1996", "it", "nl"];

/// The id of Word's data for a TS pattern id (W14, W14b): `en-us` → `en-us-word`, `pt` → `pt-word` (the neutral `pt` is
/// Brazilian in Word), `es` → `es-word`, `fr` → `fr-word`, `de-1996` → `de-word`, `it` → `it-word`, `nl` → `nl-word`; any
/// other id is unchanged. Portugal's `pt-pt-word` has no TS id: see [`word_hyphenation_pattern_id`].
#[must_use]
pub fn word_pattern_id(id: &'static str) -> &'static str {
    match id {
        "en-us" => "en-us-word",
        "pt" => "pt-word",
        "es" => "es-word",
        "fr" => "fr-word",
        "de-1996" => "de-word",
        "it" => "it-word",
        "nl" => "nl-word",
        id => id,
    }
}

/// The regions Word hyphenates in English, Spanish, French and German (W14b, measured with Word 365 16.0.20625 and its
/// proofing tools): the tags Windows gives a locale id of their own (`LocaleNameToLCID`) — Word's languages list
/// (`Language.ActiveHyphenationDictionary`) plus `es-CU` and `en-AE` —, each with its language's hyphenator. A tag Windows
/// only knows as a custom locale (`en-NG`, `de-BE`, `fr-DZ`, `it-SM`, `nl-SR`, `pt-AO`, `es-GQ`…) is NOT hyphenated.
const WORD_REGIONS_EN: [&str; 19] =
    ["us", "gb", "au", "ca", "nz", "ie", "za", "jm", "029", "bz", "tt", "zw", "ph", "id", "hk", "in", "my", "sg", "ae"];
const WORD_REGIONS_ES: [&str; 23] = [
    "es",
    "es-tradnl",
    "mx",
    "gt",
    "cr",
    "pa",
    "do",
    "ve",
    "co",
    "pe",
    "ar",
    "ec",
    "cl",
    "uy",
    "py",
    "bo",
    "sv",
    "hn",
    "ni",
    "pr",
    "us",
    "419",
    "cu",
];
const WORD_REGIONS_FR: [&str; 15] = ["fr", "be", "ca", "ch", "lu", "mc", "029", "re", "cd", "sn", "cm", "ci", "ml", "ma", "ht"];
const WORD_REGIONS_DE: [&str; 5] = ["de", "ch", "at", "lu", "li"];

/// Word's data for a language tag (W14, W14b; record "Hyphenation equal to Word (as built)"): the tag (case-insensitive,
/// `_` read as `-`) is the language alone or the language and a region Word hyphenates (`WORD_REGIONS_*`); English →
/// `en-us-word` (one hyphenator, MSHY7EN, for every English), Spanish → `es-word` (MSHY7ES), `pt-BR` and `pt` → `pt-word`
/// (MSHY7PB), `pt-PT` → `pt-pt-word` (MSHY7PT), French → `fr-word` (MSHY7FR), German → `de-word` (MSHY7GE, the reformed
/// orthography), `it`/`it-IT`/`it-CH` → `it-word` (MSHY7IT), `nl`/`nl-NL`/`nl-BE` → `nl-word` (MSHY7NL). `None`: Word does
/// not hyphenate the tag (another language, or a region Word does not know).
#[must_use]
pub fn word_hyphenation_pattern_id(lang: Option<&str>) -> Option<&'static str> {
    let lang = lang.filter(|l| !l.is_empty())?;
    let lowered = to_lowercase(lang).replace('_', "-");
    let (base, region) = match lowered.split_once('-') {
        Some((b, r)) => (b, Some(r)),
        None => (lowered.as_str(), None),
    };
    let known = |regions: &[&str]| region.is_none_or(|r| regions.contains(&r));
    match base {
        "en" if known(&WORD_REGIONS_EN) => Some("en-us-word"),
        "es" if known(&WORD_REGIONS_ES) => Some("es-word"),
        "pt" => match region {
            None | Some("br") => Some("pt-word"),
            Some("pt") => Some("pt-pt-word"),
            Some(_) => None,
        },
        "fr" if known(&WORD_REGIONS_FR) => Some("fr-word"),
        "de" if known(&WORD_REGIONS_DE) => Some("de-word"),
        "it" if known(&["it", "ch"]) => Some("it-word"),
        "nl" if known(&["nl", "be"]) => Some("nl-word"),
        _ => None,
    }
}

/// [`hyphenation_pattern_id`] with Word's data (W14; English since the WordCraft study, fields D1): when `word_data`,
/// [`word_hyphenation_pattern_id`] (W14b: Word's own tags and data for every language it hyphenates).
pub fn hyphenation_pattern_id_with(lang: Option<&str>, word_data: bool) -> Option<&'static str> {
    if word_data { word_hyphenation_pattern_id(lang) } else { hyphenation_pattern_id(lang) }
}

/// [`pattern_ids_to_load`] with Word's data (W14; English since the WordCraft study, fields D1; W14b): when `word_data`
/// (the layout under Word's rules) a tag loads Word's data ([`word_hyphenation_pattern_id`]: `en-us-word`, `pt-word`,
/// `pt-pt-word`, `es-word`, `fr-word`, `de-word`, `it-word`, `nl-word`) and a TS id its Word data ([`word_pattern_id`]);
/// otherwise (the frozen TS's switch `ts_hyphenation_patterns`, bit 16 of the bindings' layout flags) the TS's ids: the
/// bindings pass the bit, so the product never fetches the data it does not use.
pub fn pattern_ids_to_load_with<'a>(
    langs: impl IntoIterator<Item = Option<&'a str>>,
    loaded: &HyphenationRegistry,
    word_data: bool,
) -> Vec<&'static str> {
    let mut ids: Vec<&'static str> = Vec::new();
    for lang in langs {
        let id = match lang.filter(|l| !l.is_empty()) {
            Some(l) => HYPHENATION_PATTERN_IDS
                .iter()
                .copied()
                .find(|id| *id == l)
                .map(|id| if word_data { word_pattern_id(id) } else { id })
                .or_else(|| hyphenation_pattern_id_with(Some(l), word_data)),
            None => None,
        };
        if let Some(id) = id
            && !loaded.contains(id)
            && !ids.contains(&id)
        {
            ids.push(id);
        }
    }
    ids
}

/// The patterns for a language tag (BCP 47, as in `w:lang`): `pt-BR` gives `pt`, every English
/// gives `en-us` (Word hyphenates en-US, en-GB and en-AU with the same points, and the American
/// patterns come closest), a language without patterns `None`. The tag is lower-cased (Unicode)
/// and cut at the first `-` or `_`.
pub fn hyphenation_pattern_id(lang: Option<&str>) -> Option<&'static str> {
    let lang = lang.filter(|l| !l.is_empty())?;
    let lowered = to_lowercase(lang);
    let base = lowered.split(['-', '_']).next().unwrap_or("");
    match base {
        "pt" => Some("pt"),
        "es" => Some("es"),
        "fr" => Some("fr"),
        "de" => Some("de-1996"),
        "it" => Some("it"),
        "nl" => Some("nl"),
        "en" => Some("en-us"),
        _ => None,
    }
}

/// The ids to load for the languages of a document: a language that is itself an id is taken as
/// it is (own keys only: `constructor` is not an id), any other goes through
/// [`hyphenation_pattern_id`]; those already in the registry are left out and an id appears once,
/// in the order of first use.
pub fn pattern_ids_to_load<'a>(langs: impl IntoIterator<Item = Option<&'a str>>, loaded: &HyphenationRegistry) -> Vec<&'static str> {
    let mut ids: Vec<&'static str> = Vec::new();
    for lang in langs {
        let id = match lang.filter(|l| !l.is_empty()) {
            Some(l) => TS_HYPHENATION_PATTERN_IDS.iter().copied().find(|id| *id == l).or_else(|| hyphenation_pattern_id(Some(l))),
            None => None,
        };
        if let Some(id) = id
            && !loaded.contains(id)
            && !ids.contains(&id)
        {
            ids.push(id);
        }
    }
    ids
}

/// The hyphenators loaded in one engine instance. A clone shares the hyphenators (the bindings'
/// copy-on-write registration while a layout or a session still holds the old set).
#[derive(Debug, Default, Clone)]
pub struct HyphenationRegistry {
    loaded: Vec<Arc<Hyphenator>>,
}

impl HyphenationRegistry {
    pub fn new() -> HyphenationRegistry {
        HyphenationRegistry::default()
    }

    /// Builds and registers the patterns; an id already registered is replaced in place (the TS
    /// `Map.set`). The returned hyphenator is shared with the registry.
    pub fn register(&mut self, p: &HyphenationPatterns<'_>) -> Arc<Hyphenator> {
        let hyphenator = Arc::new(Hyphenator::new(p));
        match self.loaded.iter_mut().find(|h| h.id() == p.id) {
            Some(slot) => *slot = hyphenator.clone(),
            None => self.loaded.push(hyphenator.clone()),
        }
        hyphenator
    }

    /// The loaded hyphenator of a language tag.
    pub fn for_lang(&self, lang: Option<&str>) -> Option<Arc<Hyphenator>> {
        let id = hyphenation_pattern_id(lang)?;
        self.get(id)
    }

    /// The loaded hyphenator with this exact pattern id.
    pub fn get(&self, id: &str) -> Option<Arc<Hyphenator>> {
        self.loaded.iter().find(|h| h.id() == id).cloned()
    }

    /// Whether patterns with this exact id are loaded.
    pub fn contains(&self, id: &str) -> bool {
        self.loaded.iter().any(|h| h.id() == id)
    }

    /// The ids loaded, in registration order.
    pub fn ids(&self) -> Vec<String> {
        self.loaded.iter().map(|h| h.id().to_owned()).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use uo_alloc::assert_no_leak;

    fn data<'a>(id: &'a str, patterns: &'static str) -> HyphenationPatterns<'a> {
        HyphenationPatterns { id, left: 2, right: 2, patterns, exceptions: "" }
    }

    #[test]
    fn language_tags_map_to_pattern_ids() {
        for (tag, id) in [
            ("pt", "pt"),
            ("pt-BR", "pt"),
            ("PT_pt", "pt"),
            ("es-MX", "es"),
            ("fr", "fr"),
            ("fr-CA", "fr"),
            ("de", "de-1996"),
            ("de-AT", "de-1996"),
            ("it", "it"),
            ("nl-BE", "nl"),
            ("en", "en-us"),
            ("en-GB", "en-us"),
            ("EN-au", "en-us"),
            ("en_US", "en-us"),
        ] {
            assert_eq!(hyphenation_pattern_id(Some(tag)), Some(id), "{tag}");
        }
        for tag in ["", "ja", "zh-CN", "-pt", "_pt", "ptx", "p", "constructor", "toString", "__proto__", "en-us-extra-x", "\u{130}t"] {
            let expected = if tag == "en-us-extra-x" { Some("en-us") } else { None };
            assert_eq!(hyphenation_pattern_id(Some(tag)), expected, "{tag:?}");
        }
        assert_eq!(hyphenation_pattern_id(None), None);
    }

    #[test]
    fn ids_to_load_skip_the_loaded_ones_and_repeats() {
        let mut registry = HyphenationRegistry::new();
        let langs = [
            Some("pt-BR"),
            None,
            Some("en-US"),
            Some("pt"),
            Some("en-us"),
            Some("ja"),
            Some("de-1996"),
            Some("constructor"),
            Some("DE"),
            Some(""),
        ];
        assert_eq!(pattern_ids_to_load(langs, &registry), ["pt", "en-us", "de-1996"]);
        registry.register(&data("pt", "a1b"));
        assert_eq!(pattern_ids_to_load(langs, &registry), ["en-us", "de-1996"]);
        assert_eq!(pattern_ids_to_load([Some("pt-PT")], &registry), Vec::<&str>::new());
        assert_eq!(pattern_ids_to_load([], &registry), Vec::<&str>::new());
    }

    /// WordCraft study (fields, D1) and W14: Word's data only under Word's rules, the TS's ids only under its switch.
    #[test]
    fn word_data_loads_en_us_word_or_en_us() {
        let mut registry = HyphenationRegistry::new();
        assert_eq!(pattern_ids_to_load_with([Some("en-GB"), Some("pt-BR")], &registry, true), ["en-us-word", "pt-word"]);
        assert_eq!(
            pattern_ids_to_load_with([Some("es-MX"), Some("fr"), Some("pt-PT")], &registry, true),
            ["es-word", "fr-word", "pt-pt-word"]
        );
        assert_eq!(
            pattern_ids_to_load_with([Some("de-1996"), Some("de-CH"), Some("it"), Some("nl-BE"), Some("pt")], &registry, true),
            ["de-word", "it-word", "nl-word", "pt-word"]
        );
        assert_eq!(
            pattern_ids_to_load_with([Some("de-BE"), Some("pt-AO"), Some("en-NG"), Some("ja")], &registry, true),
            Vec::<&str>::new()
        );
        assert_eq!(pattern_ids_to_load_with([Some("es-MX"), Some("pt-BR")], &registry, false), ["es", "pt"]);
        assert_eq!(pattern_ids_to_load_with([Some("en-us")], &registry, true), ["en-us-word"]);
        assert_eq!(pattern_ids_to_load_with([Some("en-US"), Some("en-GB")], &registry, false), ["en-us"]);
        assert_eq!(pattern_ids_to_load_with([Some("en-us-word")], &registry, false), ["en-us-word"], "an id is taken as it is");
        registry.register(&data("en-us-word", "a1b"));
        assert_eq!(pattern_ids_to_load_with([Some("en-US")], &registry, true), Vec::<&str>::new());
        assert_eq!(pattern_ids_to_load_with([Some("en-US")], &registry, false), ["en-us"]);
        assert_eq!(hyphenation_pattern_id_with(Some("en-AU"), true), Some("en-us-word"));
        assert_eq!(hyphenation_pattern_id_with(Some("es"), true), Some("es-word"));
        assert_eq!(hyphenation_pattern_id_with(Some("es"), false), Some("es"));
        assert_eq!(hyphenation_pattern_id_with(Some("de-AT"), true), Some("de-word"));
        assert_eq!(hyphenation_pattern_id_with(Some("de-AT"), false), Some("de-1996"));
        assert_eq!(word_pattern_id("pt-word"), "pt-word");
        assert_eq!(word_pattern_id("de-1996"), "de-word");
    }

    /// W14b: the tags Word hyphenates (Windows locale ids of their own) and the hyphenator of each; a custom-locale region
    /// is not hyphenated (measured: en-NG, en-DE, es-GQ, de-BE, de-IT, fr-DZ, it-SM, nl-SR, pt-AO, pt-MZ).
    #[test]
    fn word_tags_map_to_word_data() {
        for (tag, id) in [
            ("en", "en-us-word"),
            ("en-US", "en-us-word"),
            ("EN_gb", "en-us-word"),
            ("en-029", "en-us-word"),
            ("en-AE", "en-us-word"),
            ("es", "es-word"),
            ("es-ES_tradnl", "es-word"),
            ("es-419", "es-word"),
            ("es-CU", "es-word"),
            ("pt", "pt-word"),
            ("pt-BR", "pt-word"),
            ("pt-PT", "pt-pt-word"),
            ("pt_pt", "pt-pt-word"),
            ("fr", "fr-word"),
            ("fr-CA", "fr-word"),
            ("fr-HT", "fr-word"),
            ("de", "de-word"),
            ("de-CH", "de-word"),
            ("de-LI", "de-word"),
            ("it-CH", "it-word"),
            ("nl-BE", "nl-word"),
        ] {
            assert_eq!(word_hyphenation_pattern_id(Some(tag)), Some(id), "{tag}");
        }
        for tag in [
            "",
            "en-NG",
            "en-DE",
            "es-GQ",
            "de-BE",
            "de-IT",
            "fr-DZ",
            "it-SM",
            "nl-SR",
            "pt-AO",
            "pt-MZ",
            "ja",
            "sv-SE",
            "en-US-x",
            "de-1996",
            "constructor",
            "-en",
            "\u{130}t",
        ] {
            assert_eq!(word_hyphenation_pattern_id(Some(tag)), None, "{tag:?}");
        }
        assert_eq!(word_hyphenation_pattern_id(None), None);
    }

    #[test]
    fn register_replaces_an_id_in_place() {
        let mut registry = HyphenationRegistry::new();
        let first = registry.register(&data("pt", "a1b"));
        registry.register(&data("en-us", "c1d"));
        let second = registry.register(&data("pt", "a2b"));
        assert_eq!(registry.ids(), ["pt", "en-us"]);
        assert_eq!(first.points("ab"), [1], "a hyphenator already handed out keeps its own patterns");
        assert_eq!(second.points("ab"), Vec::<u32>::new());
        let found = registry.for_lang(Some("pt-BR")).unwrap();
        assert!(Arc::ptr_eq(&found, &second));
        assert!(registry.for_lang(Some("ja")).is_none());
        assert!(registry.for_lang(None).is_none());
        assert!(registry.for_lang(Some("es")).is_none());
        assert!(registry.contains("en-us") && !registry.contains("es"));
        assert!(registry.get("pt").is_some() && registry.get("PT").is_none());
    }

    #[test]
    fn m1_no_leak() {
        assert_no_leak(|| {
            let mut registry = HyphenationRegistry::new();
            let a = registry.register(&data("pt", "a1b"));
            registry.register(&data("pt", "a2b"));
            (
                a.points("ab"),
                registry.for_lang(Some("pt")).map(|h| h.points("ab")),
                registry.ids(),
                pattern_ids_to_load([Some("fr")], &registry),
            )
        });
        assert_no_leak(|| (hyphenation_pattern_id(Some("pt-BR")), hyphenation_pattern_id(Some("\u{130}"))));
    }
}
