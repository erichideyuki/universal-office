//! Symbol fonts without the font (C6 extended, 2026-12-10; record `uo-docx-layout.md` "Symbol fonts without the
//! font"): with only the repository's open fonts (a server), text and list bullets in Wingdings, Wingdings 2/3,
//! Webdings and Symbol are laid out as the Unicode characters their codes stand for, never as the private-use code
//! (the substitute's missing glyph); `ts_strict()` keeps the frozen TS's behaviour.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::indexing_slicing)] // test harness

mod common;

use common::open_fonts::OpenFonts;
use uo_docx::DocView;
use uo_docx::read::{ReadOptions, read_document};
use uo_docx_layout::{LayoutEngine, LayoutOptions};
use uo_fonts::symbol::SymbolFont;
use uo_render::Item;

fn run(font: &str, text: &str) -> String {
    format!(r#"<w:r><w:rPr><w:rFonts w:ascii="{font}" w:hAnsi="{font}"/></w:rPr><w:t xml:space="preserve">{text}</w:t></w:r>"#)
}

fn sym(font: &str, code: &str) -> String {
    format!(r#"<w:r><w:sym w:font="{font}" w:char="{code}"/></w:r>"#)
}

/// A bullet list (numId 2) in Wingdings ▪ and one (numId 3) in Symbol •.
const BULLETS: &str = concat!(
    r#"<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="&#xF0A7;"/><w:rPr><w:rFonts w:ascii="Wingdings" w:hAnsi="Wingdings" w:hint="default"/></w:rPr></w:lvl></w:abstractNum>"#,
    r#"<w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="&#xF0B7;"/><w:rPr><w:rFonts w:ascii="Symbol" w:hAnsi="Symbol" w:hint="default"/></w:rPr></w:lvl></w:abstractNum>"#,
    r#"<w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="3"><w:abstractNumId w:val="2"/></w:num>"#,
);

/// Every laid-out code point of the document.
fn code_points(opts: &LayoutOptions) -> Vec<u32> {
    let body = [
        format!("<w:p>{}{}{}</w:p>", run("Calibri", "Texto "), run("Wingdings", "&#xF0FC;&#xF0D8;J"), sym("Wingdings", "F0E0")),
        format!("<w:p>{}{}</w:p>", run("Wingdings 3", "&#xF021;"), run("Webdings", "&#xF061;")),
        format!("<w:p>{}{}</w:p>", run("Symbol", "&#xF061;"), sym("Symbol", "F0E5")),
        r#"<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr><w:r><w:t>um</w:t></w:r></w:p>"#.to_owned(),
        r#"<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr></w:pPr><w:r><w:t>dois</w:t></w:r></w:p>"#.to_owned(),
    ]
    .concat();
    let bytes = common::docgen::docx_with_numbering(&body, "", "", BULLETS);
    let pkg = uo_opc::Package::open(&bytes, &Default::default(), &Default::default()).unwrap();
    let doc = read_document(&pkg, &ReadOptions::default()).unwrap();
    let fonts = OpenFonts::at(&common::repo());
    let mut eng = LayoutEngine::with_hyphenation(common::hyph::hyph_registry());
    let l = eng.layout(DocView::new(&doc), &fonts, opts).unwrap();
    let mut out = Vec::new();
    for lp in &l.pages {
        let cols = &lp.page.list.glyphs;
        for it in &lp.page.list.items {
            if let Item::Glyphs { glyphs, .. } = it {
                let s = glyphs.start as usize;
                out.extend_from_slice(&cols.cp[s..s + glyphs.len as usize]);
            }
        }
    }
    out
}

#[test]
fn symbol_fonts_draw_their_unicode_equivalents() {
    let cps = code_points(&common::hyph::hyph_opts());
    let wd = |c| SymbolFont::Wingdings.unicode(c).unwrap();
    for (what, cp) in [
        ("Wingdings check", wd(0xfc)),
        ("Wingdings arrow", wd(0xd8)),
        ("Wingdings J (a smiley)", wd(0x4a)),
        ("Wingdings w:sym", wd(0xe0)),
        ("Wingdings 3", SymbolFont::Wingdings3.unicode(0x21).unwrap()),
        ("Webdings", SymbolFont::Webdings.unicode(0x61).unwrap()),
        ("Symbol alpha", 0x3b1),
        ("Symbol w:sym sum", 0x2211),
        ("Wingdings bullet", 0x25aa),
        ("Symbol bullet", 0x2022),
    ] {
        assert!(cps.contains(&cp), "{what}: U+{cp:04X} missing from {cps:x?}");
    }
    assert!(!cps.iter().any(|c| (0xf020..=0xf0ff).contains(c)), "a private-use code was laid out: {cps:x?}");
    assert!(!cps.contains(&u32::from('J')), "the raw letter of a Wingdings run");
}

#[test]
fn ts_strict_keeps_the_frozen_behaviour() {
    let cps = code_points(&common::hyph::hyph_opts().ts_strict());
    assert!(cps.contains(&0xf0fc) && cps.contains(&0xf0a7), "the TS lays out the private-use codes: {cps:x?}");
}
