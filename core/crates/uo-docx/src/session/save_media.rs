//! The pictures that left the document leave the saved file (0.12.1; Word writes only what the document shows).
//!
//! The session's package is the same between saves, so the media of an earlier save (or of the opened file) stays in it
//! after its picture is deleted. It is left out of the BYTES only: the package keeps the part and its relationship, because
//! an undo brings back the raw XML of the picture, which cites that relationship.

use std::collections::{HashMap, HashSet};

use uo_opc::package::{HostEntries, SaveOptions};
use uo_opc::rels::{Relationship, parse_rels, remove_rels, source_part_of};
use uo_opc::{Limits, Package};

use uo_image::cited::Citations;

use crate::error::DocxError;
use crate::read::DOCX;

const MEDIA: &str = "word/media/";
const CONTENT_TYPES: &str = "[Content_Types].xml";

/// What the saved bytes leave out of the package.
#[derive(Debug, Default)]
pub(crate) struct UnusedMedia {
    /// media parts nothing refers to
    parts: HashSet<String>,
    /// the parts written with another text (`.rels`, the content types)
    texts: HashMap<String, String>,
}

/// A picture relationship: the picture, or the original an artistic effect or a colour adjustment keeps.
fn is_picture(r: &Relationship) -> bool {
    !r.external && (r.type_.ends_with("/image") || r.type_.ends_with("/hdphoto"))
}

/// The text of a part whose attributes can be read; `None` when it cannot be, so that nothing it may use is dropped.
fn source_text<'p>(pkg: &'p Package, part: &str) -> Option<std::borrow::Cow<'p, str>> {
    let bytes = pkg.part(part).ok()??;
    let utf16 = bytes.starts_with(&[0xff, 0xfe]) || bytes.starts_with(&[0xfe, 0xff]);
    if utf16 { None } else { pkg.part_text(part).ok()? }
}

/// The media parts and the picture relationships no part of `word/` uses. A part that cannot be read keeps its own, and a
/// picture relationship that leads nowhere keeps every media part: it may be one of them for another reader.
pub(crate) fn unused_media(pkg: &Package) -> Result<UnusedMedia, DocxError> {
    let mut out = UnusedMedia::default();
    let mut used: HashSet<&str> = HashSet::new();
    let mut left: HashSet<&str> = pkg.part_names().filter(|p| p.starts_with(MEDIA)).collect();
    for path in pkg.part_names().filter(|p| p.ends_with(".rels")) {
        let Some(source) = source_part_of(path) else { continue };
        let Some(text) = pkg.part_text(path)? else { continue };
        let Ok(rels) = parse_rels(&text, &DOCX, &Limits::DEFAULT) else { return Ok(UnusedMedia::default()) };
        let xml = if source.starts_with("word/") && rels.iter().any(is_picture) { source_text(pkg, &source) } else { None };
        let cited = xml.as_deref().map(Citations::read);
        let gone = |r: &Relationship| is_picture(r) && cited.as_ref().is_some_and(|c| !c.may_cite(&r.id));
        let mut any = false;
        for r in rels.iter().filter(|r| !r.external) {
            let target = pkg.resolve_target(&source, &r.target);
            if gone(r) {
                any = true;
                left.extend(target);
            } else if let Some(t) = target {
                used.insert(t);
            } else if is_picture(r) {
                return Ok(UnusedMedia::default());
            }
        }
        if any {
            let (next, _) = remove_rels(&text, &DOCX, &Limits::DEFAULT, gone)?;
            out.texts.insert(path.to_owned(), next);
        }
    }
    out.parts = left.into_iter().filter(|p| !used.contains(p)).map(str::to_owned).collect();
    if let Some(text) = pkg.part_text(CONTENT_TYPES)? {
        let mut ct = text.into_owned();
        let mut changed = false;
        for part in &out.parts {
            if ct.contains(part.as_str())
                && let Some(next) = uo_opc::content_types::remove_overrides_of_part(&ct, &DOCX, &Limits::DEFAULT, part)?
            {
                ct = next;
                changed = true;
            }
        }
        if changed {
            out.texts.insert(CONTENT_TYPES.to_owned(), ct);
        }
    }
    Ok(out)
}

/// The bytes of `pkg` without the media nothing uses.
pub(crate) fn save_used(pkg: &Package) -> Result<Vec<u8>, DocxError> {
    let unused = unused_media(pkg)?;
    let options = SaveOptions::default();
    if unused.parts.is_empty() && unused.texts.is_empty() {
        return Ok(pkg.save(&options)?);
    }
    let replaces = |name: &str| unused.parts.contains(name) || unused.texts.contains_key(name);
    let mut write = |name: &str, w: &mut uo_opc::zip::ZipWriter| match unused.texts.get(name) {
        Some(text) => w.add(name, text.as_bytes()),
        None => Ok(()),
    };
    let reserve = unused.texts.values().map(|t| t.len() as u64).sum();
    Ok(pkg.save_with(&options, Some(&mut HostEntries { replaces: &replaces, write: &mut write, reserve }))?)
}
