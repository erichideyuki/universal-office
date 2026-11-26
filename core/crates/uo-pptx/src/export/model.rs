//! `pptx/model.ts` of the converter: the deck loaded once (slides with the style cascade resolved, the speaker notes),
//! the text and title helpers, base64 and data URIs.

use std::sync::Arc;

use uo_dml_render::model::{ImageRef, Paragraph, Shape, TextBody};
use uo_dml_render::source::find_rel_target;
use uo_dml_render::{PartSource, R};
use uo_jsnum::text::{is_js_space, trim};
use uo_opc::xml::{Element, Node};

use super::ExportError;
use crate::{Deck, SlideModel};

/// A slide and its speaker notes (one entry per non-empty `<a:p>`).
pub(super) struct DeckSlide {
    pub slide: Arc<SlideModel>,
    pub notes: Vec<String>,
}

/// `Deck` of the converter: the slide size and the slides with a part, in presentation order.
pub(super) struct Loaded {
    pub slide_w: f64,
    pub slide_h: f64,
    pub slides: Vec<DeckSlide>,
}

/// `loadDeck`: a reference without a target is skipped, a slide that does not read becomes empty.
pub(super) fn load(deck: &mut Deck) -> Result<Loaded, ExportError> {
    let (slide_w, slide_h, targets) = {
        let p = deck.presentation()?;
        let t: Vec<(usize, Box<str>)> = p.slides.iter().enumerate().filter_map(|(i, r)| r.target.clone().map(|t| (i, t))).collect();
        (p.slide_w, p.slide_h, t)
    };
    let mut slides = Vec::with_capacity(targets.len());
    for (i, target) in targets {
        let slide = u32::try_from(i).ok().and_then(|i| deck.slide(i).ok()).unwrap_or_else(|| Arc::new(SlideModel::default()));
        let notes = read_notes(&deck.source(), &target)?;
        slides.push(DeckSlide { slide, notes });
    }
    Ok(Loaded { slide_w, slide_h, slides })
}

/// `readNotes`: the `body` placeholder of the slide's notesSlide part, one paragraph per `<a:p>` whose text is not blank.
fn read_notes(src: &dyn PartSource, slide_path: &str) -> R<Vec<String>> {
    let Some(notes_path) = find_rel_target(src, slide_path, "notesSlide")? else { return Ok(Vec::new()) };
    if notes_path.is_empty() {
        return Ok(Vec::new());
    }
    let Some(doc) = src.xml(&notes_path)? else { return Ok(Vec::new()) };
    let Some(tree) = doc.root().descend("p:spTree") else { return Ok(Vec::new()) };
    let mut out = Vec::new();
    for sp in tree.children_named("p:sp") {
        if sp.descend("p:ph").and_then(|p| p.attr("type")) != Some("body") {
            continue;
        }
        let Some(body) = sp.first_child("p:txBody") else { continue };
        for p in body.children_named("a:p") {
            let text = para_xml_text(p);
            if !trim(&text).is_empty() {
                out.push(text);
            }
        }
    }
    Ok(out)
}

/// The raw text of an `<a:p>`: runs and fields (their `<a:t>`), breaks as `\n`.
fn para_xml_text(p: Element<'_>) -> String {
    let mut out = String::new();
    for c in p.children() {
        if let Node::Element(e) = c {
            match e.name() {
                "a:r" | "a:fld" => {
                    if let Some(t) = e.first_child("a:t") {
                        out.push_str(&t.text_content());
                    }
                }
                "a:br" => out.push('\n'),
                _ => {}
            }
        }
    }
    out
}

/// `paragraphText`: the runs' text.
pub(super) fn paragraph_text(p: &Paragraph) -> String {
    p.runs.iter().map(|r| &*r.text).collect()
}

/// `bodyText`: the paragraphs joined by `\n`.
pub(super) fn body_text(tb: &TextBody) -> String {
    tb.paragraphs.iter().map(paragraph_text).collect::<Vec<_>>().join("\n")
}

/// `isTitleShape`.
pub(super) fn is_title_shape(sh: &Shape) -> bool {
    matches!(sh.ph_type.as_deref(), Some("title" | "ctrTitle"))
}

/// `s.replace(/\s+/g, ' ')`.
pub(super) fn collapse_space(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut in_space = false;
    for c in s.chars() {
        if is_js_space(c) {
            if !in_space {
                out.push(' ');
            }
            in_space = true;
        } else {
            out.push(c);
            in_space = false;
        }
    }
    out
}

/// `slideTitle`: the title placeholder with text, else the first shape with text: the text on one line and the shape's
/// index.
pub(super) fn slide_title(slide: &SlideModel) -> Option<(String, usize)> {
    let pick = |want_title: bool| {
        slide.shapes.iter().enumerate().find_map(|(i, sh)| {
            if want_title && !is_title_shape(sh) {
                return None;
            }
            let tb = sh.tx_body.as_deref()?;
            let text = body_text(tb);
            (!trim(&text).is_empty()).then(|| (trim(&collapse_space(&text)).to_owned(), i))
        })
    };
    pick(true).or_else(|| pick(false))
}

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/// Standard base64 with padding (`btoa`).
#[must_use]
pub fn base64(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk.first().copied().unwrap_or(0);
        let b1 = chunk.get(1).copied().unwrap_or(0);
        let b2 = chunk.get(2).copied().unwrap_or(0);
        let n = (u32::from(b0) << 16) | (u32::from(b1) << 8) | u32::from(b2);
        let sym = |shift: u32| char::from(B64[((n >> shift) & 63) as usize]);
        out.push(sym(18));
        out.push(sym(12));
        out.push(if chunk.len() > 1 { sym(6) } else { '=' });
        out.push(if chunk.len() > 2 { sym(0) } else { '=' });
    }
    out
}

/// `dataUri`: `data:<mime>;base64,<bytes>`.
pub(super) fn data_uri(deck: &Deck, img: &ImageRef) -> String {
    let bytes = deck.source().media_entry(img.media).map(|(_, b)| b);
    format!("data:{};base64,{}", img.mime, base64(bytes.as_deref().unwrap_or(&[])))
}
