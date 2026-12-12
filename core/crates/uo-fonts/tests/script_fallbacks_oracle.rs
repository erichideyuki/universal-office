//! The script fallback tables (`uo_fonts::catalog::script_fallbacks`) against the Office measurements of
//! `write/tools/fallback-lab` (`core/tests/fixtures/fallback-oracle/{word,ppt,xl}.json`): every character Word,
//! PowerPoint or Excel drew with a face other than the run's own is answered by the table with that face — the first
//! family of the list, or (PowerPoint/Excel serif Han and Bopomofo) the family the list keeps for when the cloud font
//! before it is not loaded. PowerPoint samples with a language under an unset slot are the theme's `a:font script` face
//! (the slot's resolution in `uo-dml-render`, not this table) and are skipped here.
#![allow(clippy::indexing_slicing, clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::collections::BTreeMap;
use std::path::PathBuf;

use uo_fonts::catalog::script_fallbacks::{
    FallbackStyle, OfficeApp, Script, WordChain, panose_serif, script_fallbacks, script_of, word_chain,
};

// ───────────────────────── a minimal JSON reader (the fixtures are JSON.stringify output) ─────────────────────────

#[derive(Debug)]
enum J {
    Null,
    Bool(bool),
    Num,
    Str(String),
    Arr(Vec<J>),
    Obj(BTreeMap<String, J>),
}

impl J {
    fn get(&self, k: &str) -> &J {
        match self {
            J::Obj(m) => m.get(k).unwrap_or(&J::Null),
            _ => &J::Null,
        }
    }
    fn arr(&self) -> &[J] {
        match self {
            J::Arr(a) => a,
            _ => &[],
        }
    }
    fn str(&self) -> Option<&str> {
        match self {
            J::Str(s) => Some(s),
            _ => None,
        }
    }
    fn bool(&self) -> bool {
        matches!(self, J::Bool(true))
    }
}

struct P<'a> {
    b: &'a [u8],
    i: usize,
}

impl P<'_> {
    fn ws(&mut self) {
        while self.i < self.b.len() && matches!(self.b[self.i], b' ' | b'\n' | b'\r' | b'\t') {
            self.i += 1;
        }
    }
    fn value(&mut self) -> J {
        self.ws();
        match self.b[self.i] {
            b'{' => {
                self.i += 1;
                let mut m = BTreeMap::new();
                loop {
                    self.ws();
                    if self.b[self.i] == b'}' {
                        self.i += 1;
                        break;
                    }
                    let J::Str(k) = self.value() else { panic!("key") };
                    self.ws();
                    assert_eq!(self.b[self.i], b':');
                    self.i += 1;
                    let v = self.value();
                    m.insert(k, v);
                    self.ws();
                    if self.b[self.i] == b',' {
                        self.i += 1;
                    }
                }
                J::Obj(m)
            }
            b'[' => {
                self.i += 1;
                let mut a = Vec::new();
                loop {
                    self.ws();
                    if self.b[self.i] == b']' {
                        self.i += 1;
                        break;
                    }
                    a.push(self.value());
                    self.ws();
                    if self.b[self.i] == b',' {
                        self.i += 1;
                    }
                }
                J::Arr(a)
            }
            b'"' => {
                self.i += 1;
                let mut out: Vec<u16> = Vec::new();
                loop {
                    let c = self.b[self.i];
                    if c == b'"' {
                        self.i += 1;
                        break;
                    }
                    if c == b'\\' {
                        let e = self.b[self.i + 1];
                        self.i += 2;
                        match e {
                            b'n' => out.push(10),
                            b't' => out.push(9),
                            b'r' => out.push(13),
                            b'b' => out.push(8),
                            b'f' => out.push(12),
                            b'u' => {
                                let h = std::str::from_utf8(&self.b[self.i..self.i + 4]).unwrap();
                                out.push(u16::from_str_radix(h, 16).unwrap());
                                self.i += 4;
                            }
                            other => out.push(u16::from(other)),
                        }
                        continue;
                    }
                    // one UTF-8 sequence
                    let len = match c {
                        0..=0x7f => 1,
                        0xc0..=0xdf => 2,
                        0xe0..=0xef => 3,
                        _ => 4,
                    };
                    let s = std::str::from_utf8(&self.b[self.i..self.i + len]).unwrap();
                    out.extend(s.encode_utf16());
                    self.i += len;
                }
                J::Str(String::from_utf16(&out).unwrap())
            }
            b't' => {
                self.i += 4;
                J::Bool(true)
            }
            b'f' => {
                self.i += 5;
                J::Bool(false)
            }
            b'n' => {
                self.i += 4;
                J::Null
            }
            _ => {
                let s = self.i;
                while self.i < self.b.len() && matches!(self.b[self.i], b'-' | b'+' | b'.' | b'e' | b'E' | b'0'..=b'9') {
                    self.i += 1;
                }
                // numbers are not read (the rule needs none): only skipped
                assert!(self.i > s, "JSON value at {s}");
                J::Num
            }
        }
    }
}

fn fixture(app: &str) -> Option<J> {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../tests/fixtures/fallback-oracle").join(format!("{app}.json"));
    let text = std::fs::read_to_string(path).ok()?;
    Some(P { b: text.as_bytes(), i: 0 }.value())
}

// ───────────────────────── the rule ─────────────────────────

/// The PANOSE of the measured run fonts (numbers from the fonts' OS/2 tables, not font data).
fn panose(font: &str) -> [u8; 10] {
    match font {
        "Calibri" => [2, 15, 5, 2, 2, 2, 4, 3, 2, 4],
        "Times New Roman" => [2, 2, 6, 3, 5, 4, 5, 2, 3, 4],
        "Arial" => [2, 11, 6, 4, 2, 2, 2, 2, 2, 4],
        "Aptos" => [2, 17, 0, 4, 2, 2, 2, 2, 2, 4],
        "Cambria" => [2, 4, 5, 3, 5, 4, 6, 3, 2, 4],
        "Georgia" => [2, 4, 5, 2, 5, 4, 5, 2, 3, 3],
        other => panic!("no PANOSE for {other}"),
    }
}

fn east_asian(s: Script) -> bool {
    matches!(s, Script::Hani | Script::Hang | Script::Bopo)
}

fn ppt_complex(s: Script) -> bool {
    matches!(
        s,
        Script::Arab
            | Script::Hebr
            | Script::Thai
            | Script::Laoo
            | Script::Khmr
            | Script::Deva
            | Script::Beng
            | Script::Guru
            | Script::Gujr
            | Script::Orya
            | Script::Taml
            | Script::Telu
            | Script::Knda
            | Script::Mlym
            | Script::Sinh
    )
}

/// The style the engine computes for a measured configuration (what the layout's `fallback_style` and the Slides
/// PDF's `slot_serif` derive from the document).
fn style(app: OfficeApp, config: &str, font: &str, script: Script) -> FallbackStyle {
    let serif = panose_serif(Some(&panose(font)));
    match app {
        OfficeApp::Word => match config {
            // a named eastAsia slot: MS Mincho for Han; Hangul/Bopomofo serif only under Times New Roman by name
            "set" if east_asian(script) => FallbackStyle { serif: font == "Times New Roman", slot_named: true },
            // the theme reference resolves to nothing (no w:themeFontLang)
            "theme" if east_asian(script) => FallbackStyle { serif: false, slot_named: true },
            _ => FallbackStyle { serif, slot_named: false },
        },
        OfficeApp::PowerPoint => FallbackStyle { serif, slot_named: config == "set" && ppt_complex(script) },
        OfficeApp::Excel => FallbackStyle { serif, slot_named: false },
    }
}

/// Measured and not modelled: Word draws Hangul and Bopomofo under a named Cambria eastAsia slot in Gadugi.
fn known_exception(app: OfficeApp, config: &str, font: &str, family: &str) -> bool {
    app == OfficeApp::Word && config == "set" && font == "Cambria" && family == "Gadugi"
}

#[test]
fn every_measured_fallback_is_the_tables_answer() {
    let mut checked = 0usize;
    let mut skipped = 0usize;
    for (name, app) in [("word", OfficeApp::Word), ("ppt", OfficeApp::PowerPoint), ("xl", OfficeApp::Excel)] {
        let Some(j) = fixture(name) else {
            eprintln!("{name}.json not found");
            continue;
        };
        for cfg in j.get("configs").arr() {
            let config = cfg.get("config").str().unwrap();
            let font = cfg.get("font").str().unwrap();
            for s in cfg.get("samples").arr() {
                let lang = s.get("lang").str();
                for face in s.get("faces").arr() {
                    let Some(family) = face.get("family").str() else { continue };
                    if family == font || face.get("notdef").bool() {
                        continue;
                    }
                    if app == OfficeApp::PowerPoint && config == "unset" && lang.is_some() {
                        // the theme's a:font script face of the run's language (uo-dml-render slot_face)
                        skipped += 1;
                        continue;
                    }
                    for ch in face.get("chars").str().unwrap().chars() {
                        let cp = u32::from(ch);
                        let script = script_of(cp).unwrap_or_else(|| panic!("{name} {config}/{font}: no script for {ch}"));
                        if known_exception(app, config, font, family) {
                            skipped += 1;
                            continue;
                        }
                        let st = style(app, config, font, script);
                        let list = script_fallbacks(app, script, st);
                        let ok = if list.is_empty() {
                            // Word's symbols, arrows, operators: the layout's class rule and the general tail
                            let chain = word_chain(cp, Some(&panose(font)), WordChain { scripts: Some(st), ..WordChain::default() });
                            chain.contains(&family)
                        } else {
                            list.first() == Some(&family) || (list.len() == 2 && list[1] == family && app != OfficeApp::Word)
                        };
                        assert!(ok, "{name} {config}/{font} {ch} ({script:?}, lang {lang:?}): measured {family}, table {list:?}");
                        checked += 1;
                    }
                }
            }
        }
    }
    eprintln!("{checked} measured fallback characters checked, {skipped} skipped (theme slots, known exception)");
    if fixture("word").is_some() {
        assert!(checked > 1000, "{checked}");
    }
}
