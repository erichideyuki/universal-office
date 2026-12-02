//! The shipped pattern files (`data/hyphen/<id>.txt`): their structure, known hyphenations
//! (the TS answers, recorded here as plain examples), the memory of a real hyphenator (M1, M3
//! budget, M5 session cap) and, with the feature `hyphen-data`, that `embedded_patterns` serves
//! exactly the files. The comparison with the TS over thousands of words is `frontier_d_parity.rs`.
#![allow(clippy::unwrap_used, clippy::panic)]

use std::path::Path;
use std::sync::Arc;

use uo_alloc::{assert_no_leak, measure};
use uo_fonts::hyphen::parse_patterns;
use uo_fonts::{HYPHENATION_PATTERN_IDS, HyphenSession, HyphenationPatterns, HyphenationRegistry, Hyphenator, pattern_ids_to_load};

/// A word with the points the TS gives (patterns alone) and with the minimums of the language.
type KnownWord<'a> = (&'a str, &'a [u32], &'a [u32]);

fn file(id: &str) -> String {
    std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join(format!("data/hyphen/{id}.txt"))).unwrap()
}

fn hyphenator(id: &str) -> Hyphenator {
    let text = file(id);
    Hyphenator::new(&parse_patterns(&text).unwrap())
}

#[test]
fn the_seven_files_have_the_ts_minimums_and_counts() {
    let expected = [
        ("pt", 2, 3, 427, 2),
        ("en-us", 2, 3, 4938, 14),
        ("es", 2, 2, 4694, 0),
        ("fr", 2, 2, 1145, 0),
        ("de-1996", 2, 2, 36_709, 0),
        ("it", 2, 2, 355, 0),
        ("nl", 2, 2, 12_724, 40),
        // W14: Liang patterns generated from Word's measured points (core/tools/hyphen/gen_word_patterns.mjs)
        ("en-us-word", 2, 3, 50_421, 0),
        ("pt-word", 2, 3, 11_655, 0),
        ("es-word", 2, 3, 2_962, 0),
        // W14b: the same for the Office language accessory packs (German: points after one letter, left 1)
        ("fr-word", 2, 3, 2_972, 0),
        ("de-word", 1, 3, 25_853, 0),
        ("it-word", 2, 3, 736, 0),
        ("nl-word", 2, 3, 12_750, 0),
        ("pt-pt-word", 2, 3, 2_932, 0),
    ];
    for (id, left, right, patterns, exceptions) in expected {
        let text = file(id);
        let p = parse_patterns(&text).unwrap();
        assert_eq!((p.id, p.left, p.right), (id, left, right), "{id}");
        let count = |s: &str| s.split([' ', char::from(10)]).filter(|t| !t.is_empty()).count();
        assert_eq!((count(p.patterns), count(p.exceptions)), (patterns, exceptions), "{id}");
        assert!(text.starts_with('#'), "the notice of the source heads the file");
        assert!(!text.contains('\r'));
    }
    assert_eq!(HYPHENATION_PATTERN_IDS.len(), 15);
    assert!(Path::new(env!("CARGO_MANIFEST_DIR")).join("data/hyphen/THIRD-PARTY-NOTICES.md").exists());
}

#[test]
fn known_words_hyphenate_as_the_ts_does() {
    let cases: [(&str, &[KnownWord]); 7] = [
        ("en-us", &[("hyphenation", &[2, 6], &[2, 6]), ("computer", &[3, 6], &[3]), ("present", &[], &[]), ("table", &[2], &[2])]),
        (
            "de-1996",
            &[
                ("Silbentrennung", &[3, 6, 10, 13], &[3, 6, 10]),
                ("Donaudampfschifffahrtsgesellschaft", &[2, 5, 10, 16, 22, 24, 28, 33], &[2, 5, 10, 16, 22, 24, 28]),
            ],
        ),
        ("pt", &[("hifenização", &[2, 4, 6, 8], &[2, 4, 6, 8]), ("computador", &[3, 5, 7], &[3, 5, 7])]),
        ("nl", &[("woordafbreking", &[5, 7, 10], &[5, 7, 10]), ("grondwet", &[5], &[5])]),
        ("fr", &[("anticonstitutionnellement", &[2, 4, 8, 10, 12, 16, 19, 21], &[2, 4, 8, 10, 12, 16, 19, 21])]),
        ("es", &[("hifenización", &[2, 4, 6, 8], &[2, 4, 6, 8])]),
        ("it", &[("sillabazione", &[3, 5, 7, 10], &[3, 5, 7, 10])]),
    ];
    for (id, words) in cases {
        let h = hyphenator(id);
        for (word, points, hyphenated) in words {
            assert_eq!(h.points(word), *points, "{id} {word}");
            assert_eq!(h.hyphenate(word, h.left(), h.right()), *hyphenated, "{id} {word}");
        }
    }
}

/// W14: Word's data gives the points Word measured (`write/tools/hyphen-lab`, Word 365): a few words per language.
#[test]
fn word_data_hyphenates_as_word() {
    let h = hyphenator("en-us-word");
    assert_eq!(h.hyphenate("shepherdess", 2, 3), [4, 8], "shep-herd-ess");
    assert_eq!(h.hyphenate("imponderable", 2, 3), [2, 5, 8, 9], "im-pon-der-a-ble");
    assert_eq!(h.hyphenate("hyphenation", 2, 3), [2, 6, 7], "hy-phen-a-tion");
    let h = hyphenator("pt-word");
    assert_eq!(h.hyphenate("responsabilidade", 2, 2), [3, 6, 8, 10, 12, 14], "res-pon-sa-bi-li-da-de");
    assert_eq!(h.hyphenate("oxirrinquídeo", 2, 2), [4, 6, 7, 10], "oxir-ri-n-quí-deo (Word's own split)");
    assert_eq!(h.hyphenate("computador", 2, 2), [3, 5, 7], "com-pu-ta-dor");
    let h = hyphenator("es-word");
    assert_eq!(h.hyphenate("responsabilidad", 2, 2), [3, 6, 8, 10, 12], "res-pon-sa-bi-li-dad");
    assert_eq!(h.hyphenate("computadora", 2, 2), [5, 9], "compu-tado-ra (Word's own split)");
    // W14b: the Office language accessory packs
    let h = hyphenator("de-word");
    assert_eq!(h.left(), 1, "Word's German points after one letter");
    assert_eq!(h.hyphenate("zucker", 1, 2), [2], "zu-cker (reformed orthography, no k-k)");
    assert_eq!(h.hyphenate("schifffahrt", 1, 2), [6], "schiff-fahrt");
    assert_eq!(h.hyphenate("elena", 1, 2), [1, 3], "e-le-na");
    assert_eq!(h.hyphenate("kiste", 1, 2), [3], "kis-te");
    let h = hyphenator("fr-word");
    assert_eq!(h.hyphenate("transatlantique", 2, 2), [4, 6, 10], "tran-sa-tlan-tique (Word's own split)");
    assert_eq!(h.hyphenate("substance", 2, 2), [4], "subs-tance");
    let h = hyphenator("it-word");
    assert_eq!(h.hyphenate("transatlantico", 2, 2), [4, 7, 12], "tran-sat-lanti-co (Word's own split)");
    assert_eq!(h.hyphenate("psicologia", 2, 2), [3, 5, 7], "psi-co-lo-gia");
    let h = hyphenator("nl-word");
    assert_eq!(h.hyphenate("beëindigen", 2, 2), [2, 5, 7], "be-ëin-di-gen (Word draws be-|eindigen)");
    assert_eq!(h.hyphenate("fietsenstalling", 2, 2), [4, 7, 11], "fiet-sen-stal-ling");
    let h = hyphenator("pt-pt-word");
    assert_eq!(h.hyphenate("abjeto", 2, 2), [2], "ab-jeto (Brazil: ab-je-to)");
    assert_eq!(hyphenator("pt-word").hyphenate("abjeto", 2, 2), [2, 4]);
}

#[test]
fn a_session_per_document_and_a_registry_per_engine() {
    let texts: Vec<(String, String)> = ["pt", "en-us"].iter().map(|id| ((*id).to_owned(), file(id))).collect();
    let mut registry = HyphenationRegistry::new();
    let langs = [Some("pt-BR"), Some("en-GB"), Some("ja"), None];
    assert_eq!(pattern_ids_to_load(langs, &registry), ["pt", "en-us"]);
    for (_, text) in &texts {
        registry.register(&parse_patterns(text).unwrap());
    }
    assert!(pattern_ids_to_load(langs, &registry).is_empty());
    let pt = registry.for_lang(Some("pt-BR")).unwrap();
    let en = registry.for_lang(Some("en-GB")).unwrap();
    let (mut pt_session, mut en_session) = (HyphenSession::new(pt.clone()), HyphenSession::new(en));
    assert_eq!(pt_session.hyphenate("computador", 2, 3), [3, 5, 7]);
    assert_eq!(en_session.hyphenate("computer", 2, 3), [3]);
    assert_eq!(pt_session.hyphenate("computador", 2, 3), [3, 5, 7], "second call served from the cache");
    assert_eq!(pt_session.cached_words(), 1);
    assert!(Arc::ptr_eq(pt_session.hyphenator(), &pt));
}

#[test]
fn m1_and_m3_a_real_hyphenator_builds_and_drops_without_a_leak() {
    for id in ["pt", "it", "en-us", "de-1996"] {
        let text = file(id);
        assert_no_leak(|| {
            let h = Hyphenator::new(&parse_patterns(&text).unwrap());
            (h.points("Donaudampfschifffahrtsgesellschaft"), h.hyphenate("hyphenation", 2, 3), h.points("\u{1F600}x"))
        });
    }
    let text = file("de-1996");
    let patterns = parse_patterns(&text).unwrap();
    let (h, usage) = measure(|| Hyphenator::new(&patterns));
    eprintln!(
        "M3 de-1996 hyphenator (36,709 patterns): allocated {} B, kept {} B, peak above start {} B",
        usage.allocated, usage.live_delta, usage.peak_above_start
    );
    assert!(usage.live_delta < 4 << 20, "the de-1996 hyphenator keeps at most 4 MB, kept {}", usage.live_delta);
    drop(h);
}

#[test]
fn m5_a_session_cache_is_capped() {
    let h = Arc::new(hyphenator("pt"));
    assert_no_leak(|| {
        let mut s = HyphenSession::new(h.clone());
        for i in 0..50_100u32 {
            s.points(&format!("palavra{i}"));
        }
        s.cached_words()
    });
    let mut s = HyphenSession::new(h);
    for i in 0..120_000u32 {
        s.points(&format!("w{i}"));
        assert!(s.cached_words() <= 50_001);
    }
}

#[test]
fn empty_and_odd_patterns_never_panic() {
    for (patterns, exceptions) in
        [("", ""), ("1", "-"), ("a1b2c3d", "a-b-c-d---"), (".1.", ".-."), ("\u{1F600}1\u{1F600}", "\u{1F600}-\u{1F600}")]
    {
        let h = Hyphenator::new(&HyphenationPatterns { id: "x", left: 0, right: 0, patterns, exceptions });
        for word in ["", "a", "ab", "abcd", ".", "..", "\u{1F600}\u{1F600}", "a".repeat(1000).as_str()] {
            let _ = h.points(word);
            let _ = h.hyphenate(word, 0, 0);
            let _ = h.hyphenate(word, u32::MAX, u32::MAX);
        }
    }
}

#[cfg(feature = "hyphen-data")]
#[test]
fn embedded_patterns_serve_exactly_the_files() {
    for id in HYPHENATION_PATTERN_IDS {
        let text = file(id);
        let on_disk = parse_patterns(&text).unwrap();
        let embedded = uo_fonts::embedded_patterns(id).unwrap();
        assert_eq!(
            (embedded.id, embedded.left, embedded.right, embedded.patterns, embedded.exceptions),
            (on_disk.id, on_disk.left, on_disk.right, on_disk.patterns, on_disk.exceptions)
        );
    }
    for bad in ["", "PT", "pt-BR", "constructor", "__proto__", "toString", "en", "de"] {
        assert!(uo_fonts::embedded_patterns(bad).is_none(), "{bad}");
    }
    assert_no_leak(|| uo_fonts::embedded_patterns("pt").map(|p| p.patterns.len()));
}

/// W14 (record uo-docx-layout.md "Hyphenation equal to Word (as built)"): Word's data (`<id>-word`) gives, for every word
/// of the versioned Word captures (`core/tools/hyphen/word-points/<id>.txt.gz`, the input of
/// `core/tools/hyphen/gen_word_patterns.mjs`), exactly the break points Microsoft Word uses — the points 2 … n − 2 that
/// Word's minimums let it use in compatibility modes 15 (3 after) and ≤ 14 (2 after).
#[test]
fn word_patterns_equal_the_word_captures() {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tools/hyphen/word-points");
    // W14b: German captures hold the points after one letter (Word's mode 15), the others start at 2
    for (id, words, left) in [
        ("en-us", 204_497usize, 2u32),
        ("pt", 410_423, 2),
        ("es", 178_120, 2),
        ("fr", 224_991, 2),
        ("de", 300_000, 1),
        ("it", 230_586, 2),
        ("nl", 179_976, 2),
        ("pt-pt", 180_000, 2),
    ] {
        let gz = std::fs::read(dir.join(format!("{id}.txt.gz"))).unwrap();
        // gzip: a 10-byte header without optional fields (Node's gzipSync), raw DEFLATE, 8-byte trailer
        assert_eq!((gz[0], gz[1], gz[2], gz[3]), (0x1f, 0x8b, 8, 0), "{id}: plain gzip header");
        let text = uo_opc::flate::inflate_raw(&gz[10..gz.len() - 8], None, 64 << 20).unwrap();
        let text = String::from_utf8(text).unwrap();
        let h = hyphenator(&format!("{id}-word"));
        let mut n = 0usize;
        let mut bad = Vec::new();
        for line in text.lines().filter(|l| !l.is_empty()) {
            let word: String = line.chars().filter(|&c| c != '-').collect();
            let mut want = Vec::new();
            let mut k = 0u32;
            for c in line.chars() {
                // a point before the language's minimum (French "a-gnat") is not in the data (gen_word_patterns.mjs)
                if c == '-' && k >= left {
                    want.push(k);
                } else {
                    k += 1;
                }
            }
            let got = h.hyphenate(&word, left, 2);
            if got != want {
                bad.push(format!("{line}: ours {got:?}"));
            }
            n += 1;
        }
        assert!(bad.is_empty(), "{id}: {} of {n} words differ from Word, e.g. {:?}", bad.len(), &bad[..bad.len().min(10)]);
        assert_eq!(n, words, "{id}: the captured words");
    }
}
