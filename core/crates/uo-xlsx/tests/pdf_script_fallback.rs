//! The script fallback of the Sheet PDF (Excel's print layout, 2026-12, record `core/docs/modules/uo-xlsx.md` "Script
//! fallback in the PDF"): a character the cell's font lacks is drawn with Excel's measured fallback of its script
//! (`uo_fonts::catalog::script_fallbacks` for Excel: MS Gothic for Han, Arial for Arabic, Tahoma for Thai under a sans face),
//! each family through its OPEN substitute when the fonts given lack it (Noto Sans JP, Noto Sans Arabic, Noto Sans Thai);
//! what the PDF asked for and lacked is noted in `PdfOptions::wanted` (the browser's fetch loop), the slice of a sliced CJK
//! family when the slice table is given.
//!
//! The cell font is Calibri (Carlito given); the substitutes are fonts built in code (a cmap for the scripts of the test).
#![cfg(feature = "export")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)]

use std::path::{Path, PathBuf};
use std::sync::Arc;

use uo_fonts::cjk_slices::{CjkSliceTable, encode_builtin, slice_family};
use uo_xlsx::book::ReadLimits;
use uo_xlsx::export::{self, PdfFont, PdfOptions, Wanted};
use uo_xlsx::rules::SheetRules;

#[path = "../../uo-fonts/tests/b_support/mod.rs"]
mod b_support;
#[path = "../../uo-pptx/tests/support/pdf_view.rs"]
mod pdf_view;

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

const JAPANESE: &str = "日本語";
const ARABIC: &str = "مرحبا";
const THAI: &str = "ภาษาไทย";

/// A one-sheet workbook (Calibri 11) with one text per row.
fn workbook(texts: &[&str]) -> Vec<u8> {
    let ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    let rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    let pr = "http://schemas.openxmlformats.org/package/2006/relationships";
    let rows: String = texts
        .iter()
        .enumerate()
        .map(|(i, t)| format!(r#"<row r="{n}"><c r="A{n}" t="inlineStr"><is><t>{t}</t></is></c></row>"#, n = i + 1))
        .collect();
    let parts: Vec<(&str, String)> = vec![
        ("[Content_Types].xml", r#"<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>"#.to_owned()),
        ("_rels/.rels", format!(r#"<?xml version="1.0"?><Relationships xmlns="{pr}"><Relationship Id="rId1" Type="{rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>"#)),
        ("xl/workbook.xml", format!(r#"<?xml version="1.0"?><workbook xmlns="{ns}" xmlns:r="{rel}"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>"#)),
        ("xl/_rels/workbook.xml.rels", format!(r#"<?xml version="1.0"?><Relationships xmlns="{pr}"><Relationship Id="rId1" Type="{rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="{rel}/styles" Target="styles.xml"/></Relationships>"#)),
        ("xl/styles.xml", format!(r#"<?xml version="1.0"?><styleSheet xmlns="{ns}"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellXfs></styleSheet>"#)),
        ("xl/worksheets/sheet1.xml", format!(r#"<?xml version="1.0"?><worksheet xmlns="{ns}"><sheetData>{rows}</sheetData></worksheet>"#)),
    ];
    uo_opc::zip::write(parts.iter().map(|(n, b)| (*n, b.as_bytes())), uo_opc::zip::WriteOptions::default()).unwrap()
}

/// A TrueType font named `family` with a box glyph of its own for every code point of `cps`.
fn synth_font(family: &str, cps: &[u32]) -> Arc<[u8]> {
    let boxy = b_support::simple_glyph(&[&[(50, 0, true), (450, 0, true), (450, 700, true), (50, 700, true)]]);
    let mut cps = cps.to_vec();
    cps.sort_unstable();
    cps.dedup();
    let groups: Vec<(u32, u32, u32)> = cps.iter().zip(1u32..).map(|(&c, g)| (c, c, g)).collect();
    let mut glyphs = vec![Vec::new()];
    glyphs.extend(cps.iter().map(|_| boxy.clone()));
    let name = b_support::utf16be(family);
    b_support::font_with_glyphs(&glyphs, false)
        .set(b"hhea", b_support::hhea(800, -200, 90, 2))
        .set(b"hmtx", b_support::hmtx(&[(500, 0), (1000, 50)], cps.len() - 1))
        .set(b"cmap", b_support::cmap(&[(3, 10, b_support::format12(&groups))]))
        .set(b"name", b_support::name_table(&[(3, 1, 0x409, 1, name.clone()), (3, 1, 0x409, 4, name)]))
        .build()
        .into()
}

fn cps(s: &str) -> Vec<u32> {
    s.chars().map(u32::from).collect()
}

fn carlito() -> PdfFont {
    let bytes: Arc<[u8]> = std::fs::read(root().join("shared/fonts/files/carlito-regular.ttf")).unwrap().into();
    PdfFont { bytes, bold: false, italic: false, name: Some("Carlito".into()) }
}

fn font(name: &str, family: &str, text: &str) -> PdfFont {
    PdfFont { bytes: synth_font(family, &cps(text)), bold: false, italic: false, name: Some(name.into()) }
}

/// The PDF of `texts` with `fonts` (and the slice table) and what it asked for and lacked.
fn pdf(texts: &[&str], fonts: Vec<PdfFont>, cjk: Option<Arc<CjkSliceTable>>) -> (Vec<u8>, Vec<(String, bool)>) {
    let mut book = export::open(&workbook(texts), ReadLimits::default(), SheetRules::default()).unwrap();
    let wanted = Wanted::default();
    let o = PdfOptions { fonts, cjk_slices: cjk, wanted: Some(wanted.clone()), ..PdfOptions::default() };
    let bytes = export::to_pdf(&mut book, &o).unwrap();
    (bytes, wanted.take())
}

fn has(wanted: &[(String, bool)], family: &str) -> bool {
    wanted.iter().any(|(f, _)| f == family)
}

/// The text the PDF draws with the fonts whose base name starts with `base` (a slice's adds its id), read back through its ToUnicode CMap.
fn drawn_with(pdf: &[u8], base: &str) -> String {
    let v = pdf_view::view(pdf).unwrap();
    let mut out = String::new();
    for n in 1..=v.objs.len() {
        let d = v.dict_of(u32::try_from(n).unwrap());
        let named = d.contains(&format!("/BaseFont /{base}")) || d.contains(&format!("+{base}"));
        if !d.contains("/Subtype /Type0") || !named {
            continue;
        }
        let at = d.find("/ToUnicode ").unwrap() + 11;
        let obj: u32 = d[at..].chars().take_while(char::is_ascii_digit).collect::<String>().parse().unwrap();
        let cmap = String::from_utf8_lossy(&pdf_view::split(v.objs[obj as usize - 1]).1.unwrap()).into_owned();
        for line in cmap.lines() {
            let parts: Vec<&str> = line.split(' ').collect();
            if parts.len() == 2 && parts[0].starts_with('<') && parts[1].starts_with('<') {
                let hex = parts[1].trim_matches(|c| c == '<' || c == '>');
                let units: Vec<u16> = (0..hex.len() / 4).map(|i| u16::from_str_radix(&hex[i * 4..i * 4 + 4], 16).unwrap()).collect();
                out.push_str(&String::from_utf16_lossy(&units));
            }
        }
    }
    out
}

#[test]
fn excel_fallback_asks_for_the_open_substitutes() {
    let (_, wanted) = pdf(&[JAPANESE, ARABIC, THAI], vec![carlito()], None);
    // Excel under a sans face: Han in MS Gothic, Arabic in Arial, Thai in Tahoma; none given: their open substitutes
    for fam in ["Noto Sans JP", "Noto Sans Arabic", "Noto Sans Thai"] {
        assert!(has(&wanted, fam), "{fam} not asked: {wanted:?}");
    }
}

#[test]
fn japanese_and_arabic_are_drawn_with_the_substitutes() {
    let fonts = vec![carlito(), font("Noto Sans JP", "Noto Sans JP", JAPANESE), font("Noto Sans Arabic", "Noto Sans Arabic", ARABIC)];
    let (bytes, wanted) = pdf(&[JAPANESE, ARABIC, "Latin"], fonts, None);
    assert!(!has(&wanted, "Noto Sans JP") && !has(&wanted, "Noto Sans Arabic"), "{wanted:?}");
    let jp = drawn_with(&bytes, "NotoSansJP");
    assert!(JAPANESE.chars().all(|c| jp.contains(c)), "{jp:?}");
    let ar = drawn_with(&bytes, "NotoSansArabic");
    assert!(ARABIC.chars().all(|c| ar.contains(c)), "{ar:?}");
    // the Latin cell stays in the cell's font
    let latin = drawn_with(&bytes, "Carlito");
    assert!(latin.contains('L') && !latin.contains('日'), "{latin:?}");
}

#[test]
fn a_sliced_family_is_asked_for_and_drawn_per_slice() {
    let table = Arc::new(CjkSliceTable::parse(&encode_builtin()).unwrap());
    let (_, wanted) = pdf(&[JAPANESE], vec![carlito()], Some(Arc::clone(&table)));
    let slices: Vec<String> =
        cps(JAPANESE).iter().map(|&c| slice_family("Noto Sans JP", table.slice_of("Noto Sans JP", c).unwrap())).collect();
    for s in &slices {
        assert!(has(&wanted, s), "{s} not asked: {wanted:?}");
    }
    // the slices given (their family "Noto Sans JP", named as the slice): the text is drawn
    let mut fonts = vec![carlito()];
    for (s, c) in slices.iter().zip(JAPANESE.chars()) {
        fonts.push(PdfFont { bytes: synth_font("Noto Sans JP", &[u32::from(c)]), bold: false, italic: false, name: Some(s.clone()) });
    }
    let (bytes, wanted) = pdf(&[JAPANESE], fonts, Some(table));
    assert!(!wanted.iter().any(|(f, _)| f.starts_with("Noto Sans JP")), "{wanted:?}");
    let jp = drawn_with(&bytes, "NotoSansJP");
    assert!(JAPANESE.chars().all(|c| jp.contains(c)), "{jp:?}");
}

/// A character no font given has keeps its own text (its own CID past the font's glyphs, drawn with `.notdef`, its own
/// ToUnicode entry: uo-pdf `EmbeddedFont::encode`), in both paginations; `frozen_notdef` (the TS replays only) keeps every
/// one on CID 0 with one ToUnicode entry, as the frozen TS wrote them.
#[test]
fn a_missing_character_keeps_its_own_text_unless_frozen() {
    for pagination in [export::Pagination::Excel, export::Pagination::Converter] {
        let run = |frozen_notdef: bool| {
            let mut book = export::open(&workbook(&[THAI]), ReadLimits::default(), SheetRules::default()).unwrap();
            let o = PdfOptions { fonts: vec![carlito()], pagination, frozen_notdef, ..PdfOptions::default() };
            drawn_with(&export::to_pdf(&mut book, &o).unwrap(), "Carlito")
        };
        let own = run(false);
        assert!(THAI.chars().all(|c| own.contains(c)), "{pagination:?}: {own:?}");
        let frozen = run(true);
        assert_eq!(THAI.chars().filter(|&c| frozen.contains(c)).count(), 1, "{pagination:?}: {frozen:?}");
    }
}
