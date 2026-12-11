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
}
