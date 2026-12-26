//! The text exporters (`uo_pptx::export`, feature `export`) against the frozen converter's `pptx/{markdown,html}.ts` run over
//! the frozen slides-core model (`js/capture-export.mjs`, `tests/captures/export.tsv`): every deck of the capture × the six
//! option sets, the UTF-8 bytes byte-exact (length and SHA-256), the decks read with `SlidesRules::ts_strict()`; errors by
//! class. Record: `core/docs/modules/uo-pptx.md` "Exporters (Markdown, HTML; as built)".
//!
//! `UO_EXPORT_SHIPPED=<tsv>` (the capture's `--shipped` mode: the converter as shipped, with its own older model reader) only
//! counts and lists the differing rows (no gate). `UO_EXPORT_DUMP=<dir>` writes the Rust outputs of the differing cases there.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)]

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use uo_pptx::export::{ExportError, HtmlOptions, Images, MarkdownOptions, base64, html, markdown};
#[cfg(feature = "shape")]
use uo_pptx::pdf::PdfOptions;
use uo_pptx::{Deck, Limits};

#[path = "support/open_fonts.rs"]
mod open_fonts;

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn captures() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/captures")
}

/// The capture's decks, keyed as the capture keys them.
fn deck_path(key: &str) -> PathBuf {
    match key.strip_prefix("samples/") {
        Some(rel) => root().join("slides/samples").join(rel),
        None => captures().join("decks").join(key),
    }
}

fn hex(d: &[u8; 32]) -> String {
    d.iter().map(|b| format!("{b:02x}")).collect()
}

/// One case of the capture: the Rust answer as the capture writes it (`<len>:<sha256>` or `err`).
fn run(bytes: &[u8], variant: &str) -> (String, Option<String>) {
    let mut deck = match Deck::open(bytes, Limits::default()) {
        Ok(d) => d,
        Err(_) => return ("err".to_owned(), None),
    };
    deck.set_rules(uo_dml_render::SlidesRules::ts_strict());
    let r: Result<String, ExportError> = match variant {
        "md-omit" => markdown(&mut deck, &MarkdownOptions { images: Images::Omit }),
        "md-data" => markdown(&mut deck, &MarkdownOptions { images: Images::Data }),
        "html-data" => html(&mut deck, &HtmlOptions { images: Images::Data, full_document: false }),
        "html-data-full" => html(&mut deck, &HtmlOptions { images: Images::Data, full_document: true }),
        "html-omit" => html(&mut deck, &HtmlOptions { images: Images::Omit, full_document: false }),
        "html-omit-full" => html(&mut deck, &HtmlOptions { images: Images::Omit, full_document: true }),
        v => panic!("unknown variant {v}"),
    };
    match r {
        Ok(text) => (format!("{}:{}", text.len(), hex(&uo_testkit::sha256::sha256(text.as_bytes()))), Some(text)),
        Err(_) => ("err".to_owned(), None),
    }
}

type Rows = Vec<(String, String, String)>;

fn rows(file: &Path) -> Rows {
    let text = std::fs::read_to_string(file).unwrap_or_else(|e| panic!("{}: {e}", file.display()));
    text.lines()
        .filter(|l| !l.starts_with('#') && !l.is_empty())
        .map(|l| {
            let f: Vec<&str> = l.splitn(3, '\t').collect();
            let want = if f[2].starts_with("err:") { "err".to_owned() } else { f[2].to_owned() };
            (f[0].to_owned(), f[1].to_owned(), want)
        })
        .collect()
}

fn compare(rows: &Rows) -> (usize, usize, BTreeMap<String, usize>, Vec<String>) {
    let dump = std::env::var_os("UO_EXPORT_DUMP").map(PathBuf::from);
    let mut equal = 0;
    let mut errs = 0;
    let mut by_variant: BTreeMap<String, usize> = BTreeMap::new();
    let mut diffs = Vec::new();
    let mut cache: Option<(String, Vec<u8>)> = None;
    for (key, variant, want) in rows {
        if cache.as_ref().is_none_or(|(k, _)| k != key) {
            cache = Some((key.clone(), std::fs::read(deck_path(key)).unwrap()));
        }
        let bytes = &cache.as_ref().unwrap().1;
        let (got, text) = run(bytes, variant);
        if &got == want {
            equal += 1;
            if want == "err" {
                errs += 1;
            }
        } else {
            *by_variant.entry(variant.clone()).or_default() += 1;
            diffs.push(format!("{key} {variant}: want {want} got {got}"));
            if let (Some(dir), Some(t)) = (&dump, text) {
                std::fs::create_dir_all(dir).unwrap();
                std::fs::write(dir.join(format!("{}.{variant}.rust", key.replace('/', "__"))), t).unwrap();
            }
        }
    }
    (equal, errs, by_variant, diffs)
}

#[test]
fn exporters_equal_the_frozen_converter_over_the_slides_core_model() {
    let rows = rows(&captures().join("export.tsv"));
    assert!(rows.len() >= 6 * 600, "the capture has {} cases", rows.len());
    let (equal, errs, by_variant, diffs) = compare(&rows);
    eprintln!("export replay: {equal}/{} equal ({errs} errors on both sides), differing by variant {by_variant:?}", rows.len());
    for d in diffs.iter().take(20) {
        eprintln!("  {d}");
    }
    assert!(diffs.is_empty(), "{} cases differ", diffs.len());
}

#[test]
fn shipped_converter_differences_are_counted() {
    let Some(file) = std::env::var_os("UO_EXPORT_SHIPPED") else { return };
    let rows = rows(Path::new(&file));
    let (equal, _, by_variant, diffs) = compare(&rows);
    eprintln!("shipped converter: {equal}/{} equal, differing by variant {by_variant:?}", rows.len());
    for d in &diffs {
        eprintln!("  {d}");
    }
}

/// The PDF cases of `uo-slides-export.wasm` (`crates/uo-wasm/tests/slides_export.test.mjs` compares the module's PDFs with these
/// native digests): the tracked `.pptx` samples and the first decks of the generated groups, the open fonts in the order the test
/// gives them to the module (Liberation Sans first: the fallback), PowerPoint's rules and the TS rules. `UO_BLESS=1` writes the file.
/// The digests are of the build the module is: with the shaper.
#[cfg(feature = "shape")]
#[test]
fn pdf_digests_of_the_export_module_cases() {
    let fonts = open_fonts::open_fonts();
    let mut keys: Vec<String> = Vec::new();
    let tracked = std::process::Command::new("git").arg("-C").arg(root()).args(["ls-files", "slides/samples"]).output().unwrap();
    let mut samples: Vec<String> = String::from_utf8(tracked.stdout)
        .unwrap()
        .lines()
        .map(uo_jsnum::text::trim)
        .filter(|s| s.to_ascii_lowercase().ends_with(".pptx"))
        .map(|s| format!("samples/{}", s.trim_start_matches("slides/samples/")))
        .collect();
    if samples.is_empty() {
        // not a git checkout (an exported tree: `git archive` has only the tracked files) — walk the folder
        fn walk(dir: &Path, rel: &str, out: &mut Vec<String>) {
            let Ok(entries) = std::fs::read_dir(dir) else { return };
            for e in entries.filter_map(Result::ok) {
                let name = e.file_name().to_string_lossy().into_owned();
                let sub = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
                if e.path().is_dir() {
                    walk(&e.path(), &sub, out);
                } else if name.to_ascii_lowercase().ends_with(".pptx") {
                    out.push(format!("samples/{sub}"));
                }
            }
        }
        walk(&root().join("slides/samples"), "", &mut samples);
    }
    samples.sort();
    keys.extend(samples);
    for (g, n) in [("b1a", 8), ("b5b", 4), ("b6a", 4), ("c1d", 8)] {
        let mut names: Vec<String> = std::fs::read_dir(captures().join("decks").join(g))
            .unwrap()
            .filter_map(Result::ok)
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|f| f.ends_with(".pptx"))
            .collect();
        names.sort();
        keys.extend(names.into_iter().take(n).map(|f| format!("{g}/{f}")));
    }
    let mut lines = vec!["# uo-pptx tests/export_replay.rs pdf_digests_of_the_export_module_cases (open fonts, compressed)".to_owned()];
    for key in &keys {
        let bytes = std::fs::read(deck_path(key)).unwrap();
        for (rules, strict) in [("powerpoint", false), ("ts-strict", true)] {
            let mut deck = Deck::open(&bytes, Limits::default()).unwrap();
            let mut o = PdfOptions::new(&fonts);
            if strict {
                deck.set_rules(uo_dml_render::SlidesRules::ts_strict());
                o.ts_hidden_slides = true;
                o.ts_link_rects = true;
            }
            let got = match uo_pptx::pdf(&mut deck, &o) {
                Ok(out) => format!("{}:{}", out.bytes.len(), hex(&uo_testkit::sha256::sha256(&out.bytes))),
                Err(uo_pptx::pdf::PdfFail::NoVisibleSlides) => "err:8".to_owned(),
                Err(e) => format!("err:{e}"),
            };
            lines.push(format!("{key}	{rules}	{got}"));
        }
    }
    let text = lines.join(
        "
",
    ) + "
";
    let file = captures().join("export-pdf.tsv");
    if uo_testkit::env_flag("UO_BLESS") {
        std::fs::write(&file, &text).unwrap();
        return;
    }
    let want = std::fs::read_to_string(&file).unwrap();
    assert_eq!(want, text, "the native PDF digests moved (UO_BLESS=1 after an intended change)");
}

#[test]
fn base64_is_btoa() {
    assert_eq!(base64(b""), "");
    assert_eq!(base64(b"f"), "Zg==");
    assert_eq!(base64(b"fo"), "Zm8=");
    assert_eq!(base64(b"foo"), "Zm9v");
    assert_eq!(base64(&[0xff, 0xfe, 0xfd, 0x00]), "//79AA==");
}

#[test]
fn hostile_decks_never_panic() {
    // the committed samples cut, flipped and emptied: an error or a string, never a panic
    let bytes = std::fs::read(root().join("slides/samples/gaps-smoke.pptx")).unwrap();
    for cut in [0, 1, 22, 100, bytes.len() / 2, bytes.len() - 1] {
        let (_, _) = run(&bytes[..cut], "md-data");
        let (_, _) = run(&bytes[..cut], "html-data-full");
    }
    let mut flipped = bytes.clone();
    for i in (30..flipped.len()).step_by(97) {
        flipped[i] ^= 0x5a;
    }
    let _ = run(&flipped, "md-omit");
    let _ = run(&flipped, "html-omit");
}
