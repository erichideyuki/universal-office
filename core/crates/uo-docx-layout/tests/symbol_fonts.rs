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

/// The open symbol substitutes through the system font index (not in the wasm).
#[cfg(not(target_family = "wasm"))]
mod substitutes {
    use super::*;

    /// The advance of a code in the Microsoft font, in units of its 2048-unit em (numbers measured from the files of a
    /// Windows machine with `tools/fonts/symbols/measure.py`; only numbers, never outlines).
    const WORD_ADVANCES: [(&str, u32, u16); 12] = [
        ("Wingdings", 0xfc, 1609),
        ("Wingdings", 0xd8, 1627),
        ("Wingdings", 0x4a, 1727),
        ("Wingdings", 0xa7, 937),
        ("Wingdings", 0xe0, 2006),
        ("Wingdings 2", 0x50, 1568),
        ("Wingdings 3", 0x21, 1825),
        ("Wingdings 3", 0x7d, 1085),
        ("Webdings", 0x61, 2048),
        ("Symbol", 0x61, 1292),
        ("Symbol", 0xe5, 1460),
        ("Symbol", 0xb7, 942),
    ];

    /// One laid-out glyph: its code point, x (twips), whether its face is symbol-encoded, and its family.
    type Placed = (u32, f64, bool, String);

    /// Each symbol font's codes at 12 pt, every run closed by a Calibri `|` so its last advance is measured, laid out with
    /// the server policy (`server-substitute`) over the font folders `roots`.
    fn placed_with(roots: Vec<std::path::PathBuf>) -> Vec<Placed> {
        let r12 = |font: &str, text: &str| {
            format!(
                r#"<w:r><w:rPr><w:rFonts w:ascii="{font}" w:hAnsi="{font}"/><w:sz w:val="24"/></w:rPr><w:t xml:space="preserve">{text}</w:t></w:r>"#
            )
        };
        let bar = r12("Calibri", "|");
        let mut body = String::new();
        for font in ["Wingdings", "Wingdings 2", "Wingdings 3", "Webdings", "Symbol"] {
            let text: String = WORD_ADVANCES.iter().filter(|(f, ..)| *f == font).map(|(_, c, _)| format!("&#x{:X};", 0xf000 + c)).collect();
            body.push_str(&format!("<w:p>{}{bar}</w:p>", r12(font, &text)));
        }
        // a typed letter (the code itself, not the PUA form) and a w:sym
        body.push_str(&format!(
            r#"<w:p>{}{bar}<w:r><w:rPr><w:sz w:val="24"/></w:rPr><w:sym w:font="Wingdings" w:char="F0FC"/></w:r>{bar}</w:p>"#,
            r12("Wingdings", "J")
        ));
        let bytes = common::docgen::docx_with_numbering(&body, "", "", "");
        let pkg = uo_opc::Package::open(&bytes, &Default::default(), &Default::default()).unwrap();
        let doc = read_document(&pkg, &ReadOptions::default()).unwrap();
        let cache = std::sync::Arc::new(uo_fonts::registry::FaceCache::new(
            uo_fonts::registry::FontBudget::of(uo_fonts::registry::FontProfile::Desktop),
            uo_fonts::FontLimits::default(),
        ));
        let index = uo_fonts::system::SystemFontIndex::with_roots(roots, std::sync::Arc::clone(&cache));
        let registry = std::sync::Arc::new(
            uo_fonts::registry::FontRegistry::new(uo_fonts::registry::FontBudget::of(uo_fonts::registry::FontProfile::Desktop), cache)
                .with_source(std::sync::Arc::new(index)),
        );
        let provider = uo_fonts::policy::provider(&registry, uo_fonts::policy::PolicyName::ServerSubstitute).unwrap();
        let mut eng = LayoutEngine::with_hyphenation(common::hyph::hyph_registry());
        let l = eng.layout(DocView::new(&doc), provider.as_ref(), &common::hyph::hyph_opts()).unwrap();
        let mut out = Vec::new();
        for lp in &l.pages {
            let cols = &lp.page.list.glyphs;
            for it in &lp.page.list.items {
                if let Item::Glyphs { face, glyphs, .. } = it {
                    let res = l.resources.faces.get(face.index());
                    let sym = res.and_then(|f| f.face.as_ref()).is_some_and(uo_docx_layout::fonts::is_symbol_font);
                    let fam = res.map(|f| String::from_utf16_lossy(l.resources.sym(f.family))).unwrap_or_default();
                    let s = glyphs.start as usize;
                    for k in s..s + glyphs.len as usize {
                        out.push((cols.cp[k], cols.x[k], sym, fam.clone()));
                    }
                }
            }
        }
        out
    }

    /// Plan A5: with only the repository's open fonts (a server, the browser without the Microsoft fonts), a run in
    /// Wingdings, Wingdings 2, Wingdings 3, Webdings or Symbol is drawn by the catalog's symbol-encoded substitute
    /// (Shearwater 1-3, Skein, Countersign) through its symbol cmap: the document's codes stay (no Unicode stand-in) and
    /// every advance is the Microsoft font's.
    #[test]
    fn the_open_symbol_substitutes_keep_the_codes_and_words_advances() {
        let placed = placed_with(vec![common::repo().join("shared/fonts/files")]);
        let mut checked = 0;
        for (font, code, adv) in WORD_ADVANCES {
            let sub = match font {
                "Wingdings" => "Shearwater",
                "Wingdings 2" => "Shearwater 2",
                "Wingdings 3" => "Shearwater 3",
                "Webdings" => "Skein",
                _ => "Countersign",
            };
            let k = placed
                .iter()
                .position(|p| p.0 == 0xf000 + code && p.2 && p.3 == sub)
                .unwrap_or_else(|| panic!("{font} {code:02X} not drawn by {sub}: {placed:x?}"));
            let want = f64::from(adv) / 2048.0 * 12.0 * 20.0;
            let got = placed[k + 1].1 - placed[k].1;
            assert!((got - want).abs() < 0.01, "{font} {code:02X}: advance {got} twips, Word's {want}");
            checked += 1;
        }
        assert_eq!(checked, WORD_ADVANCES.len());
        // the families that drew them
        for (font, sub) in
            [(0xf0fc, "Shearwater"), (0xf050, "Shearwater 2"), (0xf021, "Shearwater 3"), (0xf061, "Skein"), (0xf0e5, "Countersign")]
        {
            assert!(placed.iter().any(|p| p.0 == font && p.2 && p.3 == sub), "{font:X} by {sub}: {placed:x?}");
        }
        // the typed J and the w:sym: the code, at Wingdings' advance (J 1727, F0FC 1609)
        let j = placed.iter().position(|p| p.0 == u32::from('J')).expect("the typed J");
        assert!(placed[j].2 && (placed[j + 1].1 - placed[j].1 - 1727.0 / 2048.0 * 240.0).abs() < 0.01, "{:?}", &placed[j..j + 2]);
        let s = placed.iter().rposition(|p| p.0 == 0xf0fc).expect("the w:sym");
        assert!(placed[s].2 && (placed[s + 1].1 - placed[s].1 - 1609.0 / 2048.0 * 240.0).abs() < 0.01);
        // no Unicode stand-in was laid out (the fallback of fonts without a symbol substitute)
        for (font, code, _) in WORD_ADVANCES {
            let sf = SymbolFont::of_name(font).unwrap();
            let u = if font == "Symbol" { uo_fonts::symbol::adobe_symbol_unicode(code) } else { sf.unicode(code) };
            assert!(!placed.iter().any(|p| Some(p.0) == u), "{font} {code:02X}: its Unicode stand-in was laid out");
        }
    }

    /// … and the line is the one the Microsoft fonts give: the same x for every glyph (when this machine has them).
    #[test]
    fn the_open_symbol_substitutes_lay_out_as_the_microsoft_fonts() {
        let win = std::path::PathBuf::from(std::env::var_os("WINDIR").unwrap_or_else(|| "C:/Windows".into())).join("Fonts");
        if !["wingding.ttf", "WINGDNG2.TTF", "WINGDNG3.TTF", "webdings.ttf", "symbol.ttf", "calibri.ttf"]
            .iter()
            .all(|f| win.join(f).exists())
        {
            eprintln!("the Microsoft symbol fonts are not on this machine: skipped");
            return;
        }
        let open = placed_with(vec![common::repo().join("shared/fonts/files")]);
        let ms = placed_with(vec![win]);
        assert_eq!(open.len(), ms.len());
        for (o, m) in open.iter().zip(&ms) {
            assert_eq!(o.0, m.0);
            assert!((o.1 - m.1).abs() < 1e-6, "{o:?} / {m:?}");
            assert_eq!(o.2, m.2, "{o:?} / {m:?}");
        }
        assert!(ms.iter().any(|p| p.3 == "Wingdings") && open.iter().any(|p| p.3.contains("Shearwater")), "{open:?}");
    }
}
