//! The text exporters of a presentation (feature `export`): Markdown and static HTML, ported from the frozen converter's
//! `pptx/{markdown,html,model}.ts` (`@tools-universal/office-converter` 0.1.0, `f4d00f4`, the version the frozen 0.9.2 TS
//! resolves; the in-repo `converter/packages/converter/src/pptx` differs only in the import specifiers). Record:
//! `core/docs/modules/uo-pptx.md` "Exporters (Markdown, HTML; as built)".
//!
//! The model is this crate's read model ([`Deck::slide`], the port of slides-core's `readSlide`, parity-proven): the frozen
//! converter read its decks with its own older copy of the model (`slides-processing`), so the frozen converter's bytes differ
//! from these wherever the two readers differ (the record counts and classifies them); the exporter LOGIC is byte-exact
//! against the converter's TS run over slides-core's model (`js/capture-export.mjs`, `tests/export_replay.rs`).
//!
//! Every number is printed as JS prints it (`String(n)`, `toFixed`, `Math.round`: `uo-jsnum`), every `trim`/`\s` is JS's.
//! The deck's [`crate::Deck::rules`] apply to the read: PowerPoint's by default, `SlidesRules::ts_strict()` for the parity
//! replays (`sysClr` colours are the visible difference).

mod html;
mod markdown;
mod model;

use crate::{Deck, PptxError};

pub use model::base64;

/// Where the pictures go.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Images {
    /// Embedded as `data:` URIs.
    Data,
    /// Left out (Markdown: the `[imagem]` placeholder).
    Omit,
}

/// `MarkdownOptions` of the converter (`images` defaults to `'omit'`).
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct MarkdownOptions {
    pub images: Images,
}

impl Default for MarkdownOptions {
    fn default() -> Self {
        MarkdownOptions { images: Images::Omit }
    }
}

/// `HtmlOptions` of the converter (`images` defaults to `'data'`).
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct HtmlOptions {
    pub images: Images,
    /// A whole HTML5 document (`<!DOCTYPE html>`, `<meta charset>`), else the `<section>`s alone.
    pub full_document: bool,
}

impl Default for HtmlOptions {
    fn default() -> Self {
        HtmlOptions { images: Images::Data, full_document: false }
    }
}

/// Why an export failed (where the TS throws).
#[derive(Clone, PartialEq, Debug)]
pub enum ExportError {
    /// The presentation could not be read (`readPresentation`, a malformed notes part or relationship part).
    Deck(PptxError),
    /// `' '.repeat(level)` of a bulleted paragraph with a negative `lvl` (the TS throws `RangeError: Invalid count value`).
    InvalidCount(f64),
}

impl std::fmt::Display for ExportError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ExportError::Deck(e) => write!(f, "{e}"),
            ExportError::InvalidCount(n) => {
                f.write_str("invalid count value: ")?;
                f.write_str(&uo_jsnum::format::to_js_string(*n))
            }
        }
    }
}

impl std::error::Error for ExportError {}

impl From<PptxError> for ExportError {
    fn from(e: PptxError) -> Self {
        ExportError::Deck(e)
    }
}

impl From<uo_dml_render::ReadError> for ExportError {
    fn from(e: uo_dml_render::ReadError) -> Self {
        ExportError::Deck(PptxError::from(e))
    }
}

/// `pptxToMarkdown`: one `## Slide N — <title>` section per slide, bullets and numbering, GFM tables, pictures as data
/// URIs or `[imagem]`, the speaker notes as a block quote. Ends with `\n`.
///
/// # Errors
/// [`ExportError`]: the presentation part does not read, a notes part is malformed, a negative bullet level.
pub fn markdown(deck: &mut Deck, options: &MarkdownOptions) -> Result<String, ExportError> {
    let loaded = model::load(deck)?;
    markdown::write(deck, &loaded, options)
}

/// `pptxToHtml`: one absolutely positioned `<section class="slide">` per slide (shapes, text, tables, pictures).
///
/// # Errors
/// [`ExportError`]: the presentation part does not read, a notes part is malformed.
pub fn html(deck: &mut Deck, options: &HtmlOptions) -> Result<String, ExportError> {
    let loaded = model::load(deck)?;
    Ok(html::write(deck, &loaded, options))
}
