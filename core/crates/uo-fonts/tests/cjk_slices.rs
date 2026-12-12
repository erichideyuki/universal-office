//! The CJK slice table (`uo_fonts::cjk_slices`, record uo-fonts.md "CJK slices (2026-12)"):
//!
//! - the committed `cjk_slices_tables.rs` is what `tools/fonts/cjk/gen-table.mjs` makes of the committed manifest (Node
//!   is part of the dev environment; `UO_CJK_SKIP_REGEN=1` skips it knowingly);
//! - lookups of well-known characters;
//! - when the generated slices are present (`npm run fonts:cjk` writes `tools/fonts/cjk/out`; `UO_CJK_SLICES` overrides
//!   the directory), every slice of every weight opens in the engine's `Face`, is TrueType glyf, keeps the whole
//!   font's vertical metrics, and has a glyph for every code point the table sends to it. Skipped (with a note) without
//!   the slices: they are not committed.
#![allow(clippy::unwrap_used, clippy::panic)]

use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;

use uo_fonts::cjk_slices::{self, CjkFamily};
use uo_fonts::{Face, FontLimits, has_true_type_outlines};

fn repo() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

#[test]
fn committed_table_equals_a_fresh_generation() {
    if std::env::var_os("UO_CJK_SKIP_REGEN").is_some() {
        eprintln!("UO_CJK_SKIP_REGEN set: gen-table.mjs not checked");
        return;
    }
    let out = Command::new("node")
        .arg(repo().join("tools/fonts/cjk/gen-table.mjs"))
        .arg("--check")
        .output()
        .unwrap_or_else(|e| panic!("node is not on PATH ({e}): install Node or set UO_CJK_SKIP_REGEN=1"));
    assert!(
        out.status.success(),
        "gen-table.mjs --check failed:\n{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
}

#[test]
fn well_known_characters_find_their_slices() {
    let names: Vec<&str> = cjk_slices::families().iter().map(|f| f.family).collect();
    assert_eq!(
        names,
        [
            "Noto Sans JP",
            "Noto Serif JP",
            "Noto Sans SC",
            "Noto Serif SC",
            "Noto Sans TC",
            "Noto Serif TC",
            "Noto Sans KR",
            "Noto Serif KR"
        ]
    );
    for f in cjk_slices::families() {
        assert_eq!(f.weights, [400, 700]);
        // Latin letters are in Google's last-declared alphabetic slice, which wins over the numbered ones
        assert_eq!(f.slice_of(u32::from('A')), Some("latin"), "{}", f.family);
        // the ideographic full stop and 中 are in every CJK font
        assert!(f.slice_of(0x3002).is_some(), "{}", f.family);
        assert!(f.slice_of(u32::from('中')).is_some(), "{}", f.family);
        assert_eq!(f.slice_of(0x10_ffff), None);
        assert_eq!(f.slice_of(0xe000), None, "{}: private use", f.family);
        assert_eq!(f.nearest_weight(300), 400);
        assert_eq!(f.nearest_weight(550), 400);
        assert_eq!(f.nearest_weight(600), 700);
        assert_eq!(f.nearest_weight(900), 700);
    }
    assert!(cjk_slices::slice_of("noto sans jp", u32::from('あ')).is_some());
    assert!(cjk_slices::slice_of("Noto Sans KR", u32::from('한')).is_some());
    assert_eq!(cjk_slices::slice_of("Carlito", u32::from('中')), None);
    let jp = cjk_slices::family("Noto Sans JP").unwrap();
    assert_eq!(jp.slice_file_name(700, "latin"), "notosansjp-700-latin.ttf");
    assert!(jp.slice_ranges("latin").contains(&(0x41, 0x5a)) || jp.slice_ranges("latin").iter().any(|&(a, b)| a <= 0x41 && 0x5a <= b));
    assert!(jp.slice_ranges("no such slice").is_empty());
}

fn slices_dir() -> PathBuf {
    std::env::var_os("UO_CJK_SLICES").map_or_else(|| repo().join("tools/fonts/cjk/out"), PathBuf::from)
}

/// units per em, hhea ascender/descender/line gap and OS/2 typo values, OS/2 win ascent/descent.
type VerticalMetrics = (u16, [i16; 6], [u16; 2]);

fn check_slice(f: &CjkFamily, weight: u16, id: &str, bytes: Vec<u8>, metrics: &mut Option<VerticalMetrics>) -> usize {
    let name = f.slice_file_name(weight, id);
    assert!(has_true_type_outlines(&bytes), "{name}: not TrueType glyf");
    let face = Face::parse(Arc::from(bytes), &FontLimits::default()).unwrap_or_else(|e| panic!("{name}: {e:?}"));
    let m = face.metrics();
    let these = (
        m.units_per_em,
        [m.ascender, m.descender, m.line_gap, m.s_typo_ascender, m.s_typo_descender, m.s_typo_line_gap],
        [m.us_win_ascent, m.us_win_descent],
    );
    assert_eq!(*metrics.get_or_insert(these), these, "{name}: vertical metrics differ from the font's other slices");
    let mut checked = 0;
    for (a, b) in f.slice_ranges(id) {
        for cp in a..=b {
            let gid = face.glyph_id(cp);
            assert_ne!(gid, 0, "{name}: no glyph for U+{cp:04X}");
            checked += 1;
        }
    }
    // .notdef is kept with its outline
    assert!(face.glyph_outline(0).is_some_and(|o| !o.is_empty()), "{name}: .notdef has no outline");
    checked
}

#[test]
fn generated_slices_open_in_face_and_cover_their_code_points() {
    let dir = slices_dir();
    if !dir.join("cjk-slices.json").exists() {
        eprintln!("no generated slices in {} (npm run fonts:cjk): skipped", dir.display());
        return;
    }
    let mut files = 0;
    let mut code_points = 0;
    for f in cjk_slices::families() {
        for &weight in f.weights {
            let mut metrics = None;
            for id in f.slices {
                let path = dir.join(f.slice_file_name(weight, id));
                if f.slice_ranges(id).is_empty() && !path.exists() {
                    continue; // the family lacks every code point of this region slice: no file
                }
                let bytes = std::fs::read(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
                code_points += check_slice(f, weight, id, bytes, &mut metrics);
                files += 1;
            }
        }
    }
    eprintln!("{files} slices opened, {code_points} code points have their glyph");
}
