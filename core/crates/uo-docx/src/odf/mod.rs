//! docx-core `odf/**` (feature `odf`): OpenDocument Text (`.odt`) read and write for the Write
//! model. `zip.ts` is not here: the container is uo-opc's package (zip read and write, limits).
//!
//! | TS | module |
//! |---|---|
//! | `odf/index.ts` (`isOdt`, `readOdt`, the re-exports) | [`reader`] |
//! | `odf/units.ts` | [`units`] |
//! | `odf/props.ts` | [`props`] |
//! | `odf/styles.ts` | [`styles`] |
//! | `odf/write-odt.ts` | [`write_odt_ts`] |
//!
//! An `.odt` is read by conversion ([`to_docx`]): [`read_odt`] is the document of the `.docx` it becomes. The reader of 0.9
//! ([`reader::read_odt`]) had no notes, links, headers, list definitions or named styles, and its writer
//! ([`write_odt_ts`]) no styles either: both are only run by the replays of the TS captures.
//!
//! Declarations of the port (the nine kinds of the frontier brief): `core/docs/modules/uo-docx-d5/D5b.md`.

pub mod props;
pub mod reader;
pub mod styles;
pub mod to_docx;
pub mod units;
pub mod write_odt;
pub mod write_odt_ts;

pub use reader::{ODT_MIMETYPE, is_odt};
pub use to_docx::odt_to_docx;
pub use units::{length_to_half_pt, length_to_twips, length_to_twips_or};
pub use write_odt::{OdtImages, OdtOptions, write_odt};

use uo_opc::Package;
use uo_opc::package::OpenOptions;

use crate::error::DocxError;
use crate::limits::DocxLimits;
use crate::model::Document;
use crate::read::{ReadOptions, read_document};

/// Reads an `.odt` (the bytes of the zip) into the document model.
///
/// # Errors
/// A damaged zip, no `content.xml`, malformed XML, no `office:body/office:text`, or a limit.
pub fn read_odt(bytes: &[u8], limits: &DocxLimits) -> Result<Document, DocxError> {
    let pkg = Package::open(bytes, &limits.package, &OpenOptions::default())?;
    pkg.verify()?;
    read_package(&pkg, limits)
}

/// [`read_odt`] over a package already open.
///
/// # Errors
/// As [`read_odt`], but for the zip.
pub fn read_package(pkg: &Package, limits: &DocxLimits) -> Result<Document, DocxError> {
    read_document(&odt_to_docx(pkg, limits)?, &ReadOptions { sources: false, limits: limits.clone(), ..ReadOptions::default() })
}
