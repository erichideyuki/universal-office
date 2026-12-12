//! UAX #9 conformance of `uo_text::bidi` under `BidiRules::UAX9`: every case of the Unicode 17.0 `BidiTest.txt` (by
//! class, each class played by one representative character) and `BidiCharacterTest.txt` (by character, brackets
//! included), levels after L1 and the L2 order, at 100%. The two files are the unmodified Unicode files (Unicode
//! License v3, `core/licenses/texts/unicode`), stored zlib-compressed (`<name>.zz`, 14.8 MB → 1.7 MB) and sha256-pinned
//! here on the decompressed bytes.
#![cfg(feature = "bidi")]
#![allow(clippy::unwrap_used, clippy::panic, clippy::expect_used)]

use std::path::Path;

use uo_text::bidi::{
    BaseDirection, BidiClass, BidiParagraph, BidiRules, BidiScratch, Dir, Level, bidi_class, line_levels, resolve_utf16, visual_to_logical,
};

const BIDI_TEST_SHA256: &str = "888bdfc8090652272d1f859cdb00ae659e2dc6c26740be61ef1d03998a687620";
const BIDI_CHARACTER_TEST_SHA256: &str = "a3e6e905ab5afbe318a96df5401d0372a04cd73ef139ab5e3cf0ae241c255488";

fn read_pinned(name: &str, sha: &str) -> String {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests").join("data").join("unicode-17.0").join(format!("{name}.zz"));
    let packed = std::fs::read(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    let bytes = miniz_oxide::inflate::decompress_to_vec_zlib(&packed).unwrap_or_else(|e| panic!("{}: {e:?}", path.display()));
    let digest: String = uo_testkit::sha256::sha256(&bytes).iter().map(|b| format!("{b:02x}")).collect();
    assert_eq!(digest, sha, "{name} is not the pinned Unicode 17.0 file");
    String::from_utf8(bytes).unwrap()
}

/// One character per class for BidiTest.txt (no bracket among them: the file assumes none).
const REPRESENTATIVES: [(&str, u16, BidiClass); 23] = [
    ("L", 0x61, BidiClass::L),
    ("R", 0x5D0, BidiClass::R),
    ("AL", 0x627, BidiClass::AL),
    ("EN", 0x31, BidiClass::EN),
    ("ES", 0x2B, BidiClass::ES),
    ("ET", 0x23, BidiClass::ET),
    ("AN", 0x660, BidiClass::AN),
    ("CS", 0x2C, BidiClass::CS),
    ("NSM", 0x300, BidiClass::NSM),
    ("BN", 0xAD, BidiClass::BN),
    ("B", 0x2029, BidiClass::B),
    ("S", 0x09, BidiClass::S),
    ("WS", 0x20, BidiClass::WS),
    ("ON", 0x21, BidiClass::ON),
    ("LRE", 0x202A, BidiClass::LRE),
    ("LRO", 0x202D, BidiClass::LRO),
    ("RLE", 0x202B, BidiClass::RLE),
    ("RLO", 0x202E, BidiClass::RLO),
    ("PDF", 0x202C, BidiClass::PDF),
    ("LRI", 0x2066, BidiClass::LRI),
    ("RLI", 0x2067, BidiClass::RLI),
    ("FSI", 0x2068, BidiClass::FSI),
    ("PDI", 0x2069, BidiClass::PDI),
];

/// The levels after L1 of the whole text as one line, and its visual order without the X9-removed characters.
fn run(text: &[u16], base: BaseDirection, scratch: &mut BidiScratch, p: &mut BidiParagraph) -> (Vec<Level>, Vec<u32>) {
    resolve_utf16(text, base, &[], &[], &BidiRules::UAX9, scratch, p);
    let mut levels = Vec::new();
    line_levels(p, 0..u32::try_from(text.len()).unwrap(), scratch, &mut levels);
    let mut order = Vec::new();
    visual_to_logical(&levels, &mut order);
    (levels, order)
}

fn expected_levels(field: &str) -> Vec<Option<u8>> {
    field.split([' ', '\t']).filter(|w| !w.is_empty()).map(|t| if t == "x" { None } else { Some(t.parse().unwrap()) }).collect()
}

#[test]
fn representatives_have_their_class() {
    for (name, cp, class) in REPRESENTATIVES {
        assert_eq!(bidi_class(u32::from(cp)), class, "{name}");
    }
}

#[test]
fn bidi_test_txt_passes_completely() {
    let data = read_pinned("BidiTest.txt", BIDI_TEST_SHA256);
    let mut scratch = BidiScratch::new();
    let mut p = BidiParagraph::default();
    let (mut want_levels, mut want_order) = (Vec::new(), Vec::new());
    let (mut cases, mut failures) = (0usize, Vec::new());
    for (n, line) in data.lines().enumerate() {
        let line = line.split('#').next().unwrap().trim_matches([' ', '\t']);
        if line.is_empty() {
            continue;
        }
        if let Some(rest) = line.strip_prefix("@Levels:") {
            want_levels = expected_levels(rest);
            continue;
        }
        if let Some(rest) = line.strip_prefix("@Reorder:") {
            want_order = rest.split([' ', '\t']).filter(|w| !w.is_empty()).map(|t| t.parse::<u32>().unwrap()).collect();
            continue;
        }
        if line.starts_with('@') {
            continue;
        }
        let (input, bits) = line.split_once(';').unwrap();
        let text: Vec<u16> = input
            .split([' ', '\t'])
            .filter(|w| !w.is_empty())
            .map(|c| REPRESENTATIVES.iter().find(|r| r.0 == c).unwrap_or_else(|| panic!("class {c}")).1)
            .collect();
        let bits = u8::from_str_radix(bits.trim_matches([' ', '\t']), 16).unwrap();
        for (bit, base) in [(1, BaseDirection::FirstStrong { default: Dir::Ltr }), (2, BaseDirection::Ltr), (4, BaseDirection::Rtl)] {
            if bits & bit == 0 {
                continue;
            }
            cases += 1;
            let (levels, order) = run(&text, base, &mut scratch, &mut p);
            let got_levels: Vec<Option<u8>> =
                levels.iter().zip(&text).map(|(l, &u)| (!bidi_class(u32::from(u)).is_removed_by_x9()).then_some(l.number())).collect();
            let got_order: Vec<u32> = order.into_iter().filter(|&i| want_levels[i as usize].is_some()).collect();
            if got_levels != want_levels || got_order != want_order {
                failures.push(format!(
                    "line {}: {input} para {base:?}: levels {got_levels:?} want {want_levels:?}; order {got_order:?} want {want_order:?}",
                    n + 1
                ));
            }
        }
    }
    assert!(cases > 700_000, "{cases} cases read");
    assert!(
        failures.is_empty(),
        "{} of {cases} BidiTest.txt cases fail; first:\n{}",
        failures.len(),
        failures[..failures.len().min(20)].join("\n")
    );
    println!("BidiTest.txt: {cases} cases, all pass");
}

#[test]
fn bidi_character_test_txt_passes_completely() {
    let data = read_pinned("BidiCharacterTest.txt", BIDI_CHARACTER_TEST_SHA256);
    let mut scratch = BidiScratch::new();
    let mut p = BidiParagraph::default();
    let (mut cases, mut failures) = (0usize, Vec::new());
    for (n, line) in data.lines().enumerate() {
        if line.starts_with('#') || line.trim_matches([' ', '\t']).is_empty() {
            continue;
        }
        let f: Vec<&str> = line.split(';').collect();
        let cps: Vec<u32> = f[0].split([' ', '\t']).filter(|w| !w.is_empty()).map(|h| u32::from_str_radix(h, 16).unwrap()).collect();
        let base = match f[1] {
            "0" => BaseDirection::Ltr,
            "1" => BaseDirection::Rtl,
            _ => BaseDirection::FirstStrong { default: Dir::Ltr },
        };
        let want_para: u8 = f[2].parse().unwrap();
        let want_levels = expected_levels(f[3]);
        let want_order: Vec<u32> = f[4].split([' ', '\t']).filter(|w| !w.is_empty()).map(|t| t.parse().unwrap()).collect();
        // UTF-16, with the index of the first unit of each character
        let mut text = Vec::new();
        let mut first = Vec::new();
        for &cp in &cps {
            first.push(text.len());
            uo_text::utf16::push(&mut text, cp);
        }
        cases += 1;
        let (levels, order) = run(&text, base, &mut scratch, &mut p);
        let got_levels: Vec<Option<u8>> =
            cps.iter().zip(&first).map(|(&cp, &i)| (!bidi_class(cp).is_removed_by_x9()).then(|| levels[i].number())).collect();
        // the visual order by character (a character's units are adjacent: keep its first visited unit)
        let mut seen = vec![false; cps.len()];
        let mut got_order = Vec::new();
        for u in order {
            let c = first.partition_point(|&f| f <= u as usize) - 1;
            if !seen[c] && want_levels[c].is_some() {
                seen[c] = true;
                got_order.push(u32::try_from(c).unwrap());
            }
        }
        if p.base_level().number() != want_para || got_levels != want_levels || got_order != want_order {
            failures.push(format!(
                "line {}: {} para {}: base {} want {want_para}; levels {got_levels:?} want {want_levels:?}; order {got_order:?} want {want_order:?}",
                n + 1,
                f[0],
                f[1],
                p.base_level().number()
            ));
        }
    }
    assert!(cases > 90_000, "{cases} cases read");
    assert!(
        failures.is_empty(),
        "{} of {cases} BidiCharacterTest.txt cases fail; first:\n{}",
        failures.len(),
        failures[..failures.len().min(20)].join("\n")
    );
    println!("BidiCharacterTest.txt: {cases} cases, all pass");
}
