//! The symbol fonts of Office (Symbol, Wingdings, Wingdings 2, Wingdings 3, Webdings) as Unicode: what their 8-bit codes
//! (0x20–0xFF, the same as U+F020–U+F0FF, the "symbol area" of a `cmap` 3,0) stand for. Those fonts ship only with
//! Windows/Office and cannot be redistributed, so where they are missing (a server, a browser on another system) every
//! app draws the equivalent Unicode character with an open font instead of the raw letter or a missing glyph.
//!
//! Two sources, one place: [`dingbats`] (the tables of every symbol font, from the Unicode document L2/12-368 through
//! `dingbat-to-unicode`; Slides and Sheet use them for all five fonts) and [`adobe`] (the public Adobe Symbol encoding,
//! written by hand; Write uses it for Symbol). The two disagree on five Symbol codes (0x27, 0x2A, 0x7E, 0xE1/0xF1 and
//! the Apple logo 0xF0); each app keeps the table its results were built on until that is decided (record
//! `core/docs/modules/uo-docx-layout.md`, "Symbol fonts without the font").

pub mod adobe;
mod dingbats;

pub use adobe::symbol_unicode as adobe_symbol_unicode;

/// One of the symbol fonts with a known table.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SymbolFont {
    Symbol,
    Wingdings,
    Wingdings2,
    Wingdings3,
    Webdings,
}

impl SymbolFont {
    /// The font of a family name, compared without case, white space, `_` and `-` ("Wingdings 2", "wingdings-2").
    #[must_use]
    pub fn of_name(family: &str) -> Option<Self> {
        Some(match norm(family).as_str() {
            "symbol" => Self::Symbol,
            "wingdings" => Self::Wingdings,
            "wingdings2" => Self::Wingdings2,
            "wingdings3" => Self::Wingdings3,
            "webdings" => Self::Webdings,
            _ => return None,
        })
    }

    /// The font's table: the character of each code 0x20..=0xFF (index `code - 0x20`), 0 for none.
    #[must_use]
    pub fn table(self) -> &'static [u32; 224] {
        match self {
            Self::Symbol => &dingbats::SYMBOL,
            Self::Wingdings => &dingbats::WINGDINGS,
            Self::Wingdings2 => &dingbats::WINGDINGS2,
            Self::Wingdings3 => &dingbats::WINGDINGS3,
            Self::Webdings => &dingbats::WEBDINGS,
        }
    }

    /// The character of code `code` (0x20..=0xFF, or its PUA form U+F020..=U+F0FF) in the font's table; `None` for a
    /// code outside that range or one the table does not map.
    #[must_use]
    pub fn unicode(self, code: u32) -> Option<u32> {
        let c = if (0xf020..=0xf0ff).contains(&code) { code - 0xf000 } else { code };
        let i = usize::try_from(c.checked_sub(0x20)?).ok()?;
        self.table().get(i).copied().filter(|&u| u != 0)
    }
}

/// The table a symbol font's codes are read with when they become Unicode. Symbol has two that disagree on five codes (see
/// the module documentation); each app passes the one its results were built on.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SymbolTable {
    /// [`SymbolFont::unicode`] for every font (Slides and Sheet).
    Dingbats,
    /// The Adobe Symbol encoding for Symbol ([`adobe_symbol_unicode`]), [`SymbolFont::unicode`] for the others (Write).
    AdobeSymbol,
}

/// THE rule of the symbol fonts, one for Write, Slides and Sheet: what code `code` (0x20..=0xFF or U+F020..=U+F0FF) of
/// `font` is drawn as. Office draws the font's own glyph, so when the host draws the font's codes — the font itself, or its
/// open stand-in with the same codes and advances (Shearwater for Wingdings, Skein for Webdings, Countersign for Symbol…,
/// compiled into the native library and shipped in the font files) — the code stays: `None`. Only a host with neither shows
/// the code's Unicode equivalent, drawn by another font, instead of the raw letter or a missing glyph: `Some`. A code without
/// an equivalent stays too.
#[must_use]
pub fn stand_in(font: SymbolFont, code: u32, host_draws_codes: bool, table: SymbolTable) -> Option<u32> {
    if host_draws_codes {
        return None;
    }
    match (font, table) {
        (SymbolFont::Symbol, SymbolTable::AdobeSymbol) => adobe_symbol_unicode(code),
        (f, _) => f.unicode(code),
    }
}

/// [`stand_in`] over a text: `None` when the text stays as written (the host draws the codes), else the text with every code
/// that has an equivalent replaced (the others kept).
#[must_use]
pub fn stand_in_text(font: SymbolFont, text: &str, host_draws_codes: bool, table: SymbolTable) -> Option<String> {
    if host_draws_codes {
        return None;
    }
    Some(text.chars().map(|ch| stand_in(font, u32::from(ch), false, table).and_then(char::from_u32).unwrap_or(ch)).collect())
}

/// The codes of a symbol font kept for its own glyphs, as Office keeps them: 0x21..=0xFF moved to the symbol area
/// U+F021..=U+F0FF (a `cmap` 3,0 draws either form; the PDF's ToUnicode then writes Office's text for them — the Unicode
/// equivalent of some, the symbol-area code of the rest, `uo-pdf` `symbol_table`). The space stays a space: lines break there.
#[must_use]
pub fn symbol_area_text(text: &str) -> String {
    text.chars().map(|c| if ('\u{21}'..='\u{ff}').contains(&c) { char::from_u32(u32::from(c) + 0xf000).unwrap_or(c) } else { c }).collect()
}

/// The name as compared: lower case without white space, `_` and `-` (`symbol-fonts.ts:417`).
#[must_use]
pub fn norm(family: &str) -> String {
    uo_jsnum::text::to_lowercase(family).chars().filter(|c| !uo_jsnum::text::is_js_space(*c) && *c != '_' && *c != '-').collect()
}

#[cfg(test)]
mod tests {
    use super::SymbolFont;

    #[test]
    fn names_and_codes() {
        assert_eq!(SymbolFont::of_name("Wingdings"), Some(SymbolFont::Wingdings));
        assert_eq!(SymbolFont::of_name("Wing dings-3"), Some(SymbolFont::Wingdings3));
        assert_eq!(SymbolFont::of_name("WEBDINGS"), Some(SymbolFont::Webdings));
        assert_eq!(SymbolFont::of_name("Arial"), None);
        // the common list bullets and marks
        assert_eq!(SymbolFont::Wingdings.unicode(0xf0a7), Some(0x25aa));
        assert_eq!(SymbolFont::Wingdings.unicode(0xf0d8), Some(0x2b9a));
        assert_eq!(SymbolFont::Wingdings.unicode(0xfc), Some(0x2713));
        assert_eq!(SymbolFont::Wingdings3.unicode(0xf021), Some(0x2b60));
        assert_eq!(SymbolFont::Symbol.unicode(0x61), Some(0x3b1));
        // outside the range, or unmapped
        assert_eq!(SymbolFont::Wingdings.unicode(0x1f), None);
        assert_eq!(SymbolFont::Wingdings.unicode(0xf100), None);
        assert_eq!(SymbolFont::Wingdings.unicode(0xff), None);
    }

    #[test]
    fn the_code_stays_where_the_host_draws_it() {
        use super::{SymbolTable, stand_in, stand_in_text};
        // the font or its stand-in is there: the code itself, as Office draws it
        assert_eq!(stand_in(SymbolFont::Wingdings, 0xf0fc, true, SymbolTable::Dingbats), None);
        assert_eq!(stand_in_text(SymbolFont::Wingdings, "\u{f0d8}x", true, SymbolTable::Dingbats), None);
        // neither: the Unicode equivalent; a code without one, or outside the range, stays
        assert_eq!(stand_in(SymbolFont::Wingdings, 0xfc, false, SymbolTable::Dingbats), Some(0x2713));
        assert_eq!(
            stand_in_text(SymbolFont::Wingdings, "\u{fc} \u{f0a7}\u{100}", false, SymbolTable::Dingbats).as_deref(),
            Some("\u{2713} \u{25aa}\u{100}")
        );
        // Symbol's two tables: Write reads it with the Adobe encoding
        assert_eq!(stand_in(SymbolFont::Symbol, 0x61, false, SymbolTable::AdobeSymbol), Some(0x3b1));
        assert_eq!(stand_in(SymbolFont::Wingdings, 0xfc, false, SymbolTable::AdobeSymbol), Some(0x2713));
        // kept codes in the symbol area, the space and the codes already there untouched
        assert_eq!(super::symbol_area_text("J \u{fc}\u{f0a7}\u{2022}"), "\u{f04a} \u{f0fc}\u{f0a7}\u{2022}");
    }
}
