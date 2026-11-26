//! The diff VIEW (rust-only plan W5): what `<universal-write-diff>` renders, as one compact buffer, so the element
//! and the `compareDocx` API of `@universal-office/compare` need no document model in JS. Given the bytes of two
//! `.docx`, [`diff_view`] reads both (as the element's `readFullDocument(DocxPackage.load(bytes))`), diffs their
//! bodies in the final view of the track-changes state ([`super::diff_documents_with_limits`]) and encodes the
//! [`DocDiff`] plus, per side, the blocks of that final view with the fields the element reads: paragraph props
//! (alignment, indents, spacing, shading, numbering kind and level), runs (text, the style flags, size, colours,
//! highlight, font, vertical alignment, link, the inline image with its bytes), tables (rows, cells with their
//! span, shading, final paragraphs and nested tables as they are, as the TS `finalBlocks` leaves them).
//!
//! # Layout (version 1; every integer little-endian)
//!
//! ```text
//! header   "UODV" · u32 version · u32 flags (bit 0: limited) · u32 pool_offset · u32 pool_units · u32 blob_offset · u32 blob_len
//! body     stats (5 × u32: inserted, deleted, changed, formatOnly, equal) · edits · side A · side B
//! pool     pool_units UTF-16 code units (every string of the body is a slice of it)
//! blobs    the image bytes (each media payload once per side)
//! ```
//!
//! - `str` = u32 offset in the pool (`0xFFFFFFFF` = absent) · u32 length in code units.
//! - `list` = u32 n · n × u32.
//! - edit = u8 kind (0 equal, 1 insert, 2 delete, 3 change) · u8 bits (1 formatOnly, 2 importance present,
//!   4 importance minor, 8 intra present, 16 tableRows present) · u32 a.start, a.end, b.start, b.end · list aBlocks ·
//!   list bBlocks · [intra: u32 n · n × (u8 kind (0 insert, 1 delete) · u8 side (0 a, 1 b) · u32 pairOffset ·
//!   u32 startCh · u32 endCh)] · [tableRows: u32 n · n × (u8 present · [u32 m · m × (u8 kind · u8 formatOnly ·
//!   list aRows · list bRows)])]. The object keys of the JS decoder follow `DocDiff::to_json`.
//! - side = u32 n · n × block; block = u8 tag (0 paragraph, 1 table) · paragraph | table.
//! - paragraph = str alignment · f64 indentLeft, indentRight, indentFirstLine, spaceBefore, spaceAfter (twips) ·
//!   str shadingHex · u8 numbering · [str kind · f64 ilvl] · u32 runs · run*.
//! - run = str text · u16 flags (1 bold, 2 italic, 4 underline, 8 strike, 16 doubleStrike, 32 allCaps,
//!   64 smallCaps, 128 isMath, 256 image) · f64 szHalfPt · str underlineColor, color, highlight, fontAscii,
//!   vertAlign, link · [image: str ext · u32 blob offset · u32 blob length · f64 widthTwips · f64 heightTwips].
//! - table = u32 rows · rows × (u32 cells · cells × cell); cell = f64 gridSpan · str shadingHex · u32 n ·
//!   n × paragraph · u32 m · m × table.
//!
//! Numbers are the model's JS numbers: an absent or `null` number is written as 0 (the element only tests them for
//! truth or multiplies them, where `undefined`, `null` and 0 behave alike), NaN stays NaN.

use std::collections::HashMap;

use uo_opc::Package;
use uo_opc::package::OpenOptions;

use crate::ids::MediaId;
use crate::js::JsNumber;
use crate::model::run::{InlineImage, RunProps};
use crate::model::{Cell, Document, MediaStore, ParaProps, Paragraph, Table};
use crate::read::{ReadOptions, read_document};

use super::diff::{DiffLimits, DocDiff, DocDiffOptions, DocEdit, DocEditKind, Importance, IntraKind, Side, TableRowEdit};
use super::{DiffBlock, diff_documents_with_limits, final_blocks};

/// The magic of a view buffer.
pub const VIEW_MAGIC: [u8; 4] = *b"UODV";
/// The layout version written by [`encode_view`].
pub const VIEW_VERSION: u32 = 1;

/// Bytes of the fixed header.
const HEADER: usize = 28;
/// The deepest nested table written (the reader stops far earlier; a model built otherwise is cut here: the cell
/// lists no table below).
const MAX_DEPTH: usize = 512;
const ABSENT: u32 = u32::MAX;

/// Why a view could not be made.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ViewError {
    /// A document does not read: the side (`a` or `b`) and the reader's message.
    Read { side: Side, message: String },
    /// The view would not fit the 32-bit offsets of the layout (more than 4 GiB of text or images).
    TooLarge,
}

impl std::fmt::Display for ViewError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ViewError::Read { side, message } => write!(f, "{}: {message}", if *side == Side::A { "a" } else { "b" }),
            ViewError::TooLarge => f.write_str("the comparison is too large for the view buffer"),
        }
    }
}

impl std::error::Error for ViewError {}

/// `readFullDocument(DocxPackage.load(bytes))` of the diff element: the default package limits and read options.
///
/// # Errors
/// The package or the reader's message.
pub fn read_docx(bytes: &[u8]) -> Result<Document, String> {
    let pkg = Package::open(bytes, &uo_opc::Limits::DEFAULT, &OpenOptions::default()).map_err(|e| e.to_string())?;
    read_document(&pkg, &ReadOptions::default()).map_err(|e| e.to_string())
}

/// Reads both `.docx` and diffs them (`diffDocuments(read(a), read(b), opts)` under `limits`).
///
/// # Errors
/// [`ViewError::Read`] when a document does not read (side A is read first).
pub fn compare_docx(a: &[u8], b: &[u8], opts: &DocDiffOptions, limits: &DiffLimits) -> Result<(Document, Document, DocDiff), ViewError> {
    let da = read_docx(a).map_err(|message| ViewError::Read { side: Side::A, message })?;
    let db = read_docx(b).map_err(|message| ViewError::Read { side: Side::B, message })?;
    let diff = diff_documents_with_limits(&da, &db, opts, limits);
    Ok((da, db, diff))
}

/// The view buffer of two `.docx` (see the module comment).
///
/// # Errors
/// [`ViewError::Read`] when a document does not read, [`ViewError::TooLarge`] past the layout's offsets.
pub fn diff_view(a: &[u8], b: &[u8], opts: &DocDiffOptions, limits: &DiffLimits) -> Result<Vec<u8>, ViewError> {
    let (da, db, diff) = compare_docx(a, b, opts, limits)?;
    encode_view(&da, &db, &diff)
}

/// Encodes `diff` and the final view of the bodies of `a` and `b` (the documents it was computed from).
///
/// # Errors
/// [`ViewError::TooLarge`] when the pool or the blobs pass 32-bit offsets.
pub fn encode_view(a: &Document, b: &Document, diff: &DocDiff) -> Result<Vec<u8>, ViewError> {
    let mut w = Writer::default();
    let s = &diff.stats;
    for n in [s.inserted, s.deleted, s.changed, s.format_only, s.equal] {
        w.u32(n);
    }
    w.u32(diff.edits.len());
    for e in &diff.edits {
        w.edit(e);
    }
    for doc in [a, b] {
        w.media.clear();
        let blocks = final_blocks(&doc.body);
        w.u32(blocks.len());
        for block in &blocks {
            match block {
                DiffBlock::Paragraph(p) => {
                    w.u8(0);
                    w.paragraph(p, &doc.media);
                }
                DiffBlock::Table { table, final_cells } => {
                    w.u8(1);
                    w.table(table, *final_cells, &doc.media, 0);
                }
            }
        }
    }
    w.finish(diff.limited)
}

/// The writer of one view: the body, the string pool, the image blobs.
#[derive(Default)]
struct Writer {
    body: Vec<u8>,
    pool: Vec<u16>,
    blobs: Vec<u8>,
    /// a media payload of the current side → its blob (offset, length)
    media: HashMap<MediaId, (usize, usize)>,
    /// short strings of the props already in the pool (colours, fonts, alignments)
    strings: HashMap<Box<str>, (usize, usize)>,
    too_large: bool,
}

const fn kind_code(k: DocEditKind) -> u8 {
    match k {
        DocEditKind::Equal => 0,
        DocEditKind::Insert => 1,
        DocEditKind::Delete => 2,
        DocEditKind::Change => 3,
    }
}

/// A model number as the element reads it (see the module comment).
fn num(n: Option<JsNumber>) -> f64 {
    match n {
        Some(JsNumber::Num(x)) => x,
        _ => 0.0,
    }
}

fn flag(b: Option<bool>) -> bool {
    b.unwrap_or(false)
}

impl Writer {
    fn u8(&mut self, v: u8) {
        self.body.push(v);
    }

    fn u16(&mut self, v: u16) {
        self.body.extend_from_slice(&v.to_le_bytes());
    }

    fn u32(&mut self, v: usize) {
        let v = u32::try_from(v).unwrap_or_else(|_| {
            self.too_large = true;
            u32::MAX
        });
        self.body.extend_from_slice(&v.to_le_bytes());
    }

    fn f64(&mut self, v: f64) {
        self.body.extend_from_slice(&v.to_le_bytes());
    }

    fn list(&mut self, v: &[usize]) {
        self.u32(v.len());
        for &x in v {
            self.u32(x);
        }
    }

    /// A slice of the pool: offset and length.
    fn slice(&mut self, at: usize, len: usize) {
        self.u32(at);
        self.u32(len);
    }

    fn units(&mut self, units: &[u16]) {
        let at = self.pool.len();
        self.pool.extend_from_slice(units);
        self.slice(at, units.len());
    }

    fn absent(&mut self) {
        self.body.extend_from_slice(&ABSENT.to_le_bytes());
        self.body.extend_from_slice(&0u32.to_le_bytes());
    }

    /// An optional string of the props (deduplicated: they repeat on every run).
    fn str(&mut self, s: Option<&str>) {
        let Some(s) = s else {
            self.absent();
            return;
        };
        if let Some(&(at, len)) = self.strings.get(s) {
            self.slice(at, len);
            return;
        }
        let at = self.pool.len();
        self.pool.extend(s.encode_utf16());
        let len = self.pool.len() - at;
        self.strings.insert(s.into(), (at, len));
        self.slice(at, len);
    }

    fn edit(&mut self, e: &DocEdit) {
        self.u8(kind_code(e.kind));
        let mut bits = 0u8;
        if e.format_only {
            bits |= 1;
        }
        match e.importance {
            Some(Importance::Minor) => bits |= 2 | 4,
            Some(Importance::Important) => bits |= 2,
            None => {}
        }
        if e.intra.is_some() {
            bits |= 8;
        }
        if e.table_rows.is_some() {
            bits |= 16;
        }
        self.u8(bits);
        for n in [e.a.start, e.a.end, e.b.start, e.b.end] {
            self.u32(n);
        }
        self.list(&e.a_blocks);
        self.list(&e.b_blocks);
        if let Some(marks) = &e.intra {
            self.u32(marks.len());
            for m in marks {
                self.u8(u8::from(m.kind == IntraKind::Delete));
                self.u8(u8::from(m.side == Side::B));
                self.u32(m.pair_offset);
                self.u32(m.start_ch);
                self.u32(m.end_ch);
            }
        }
        if let Some(tables) = &e.table_rows {
            self.u32(tables.len());
            for t in tables {
                match t {
                    None => self.u8(0),
                    Some(rows) => {
                        self.u8(1);
                        self.u32(rows.len());
                        for r in rows {
                            self.row_edit(r);
                        }
                    }
                }
            }
        }
    }

    fn row_edit(&mut self, r: &TableRowEdit) {
        self.u8(kind_code(r.kind));
        self.u8(u8::from(r.format_only));
        self.list(&r.a_rows);
        self.list(&r.b_rows);
    }

    fn para_props(&mut self, p: &ParaProps) {
        self.str(p.alignment.as_deref());
        for n in [p.indent_left_twips, p.indent_right_twips, p.indent_first_line_twips, p.space_before_twips, p.space_after_twips] {
            self.f64(num(n));
        }
        self.str(p.shading_hex.as_deref());
        match &p.numbering {
            Some(n) => {
                self.u8(1);
                self.str(Some(&n.kind));
                self.f64(num(Some(n.ilvl)));
            }
            None => self.u8(0),
        }
    }

    fn run_props(&mut self, p: &RunProps, image: bool) {
        let bits = [p.bold, p.italic, p.underline, p.strike, p.double_strike, p.all_caps, p.small_caps, p.is_math]
            .iter()
            .enumerate()
            .fold(0u16, |acc, (i, b)| if flag(*b) { acc | (1 << i) } else { acc });
        self.u16(if image { bits | 256 } else { bits });
        self.f64(num(p.sz_half_pt));
        for s in [&p.underline_color, &p.color, &p.highlight, &p.font_ascii, &p.vert_align, &p.link] {
            self.str(s.as_deref());
        }
    }

    fn image(&mut self, img: &InlineImage, media: &MediaStore) {
        self.str(Some(&img.ext));
        let id = img.data.0;
        let (at, len) = match self.media.get(&id) {
            Some(&blob) => blob,
            None => {
                let bytes = media.get(id).unwrap_or(&[]);
                let blob = (self.blobs.len(), bytes.len());
                self.blobs.extend_from_slice(bytes);
                self.media.insert(id, blob);
                blob
            }
        };
        self.u32(at);
        self.u32(len);
        self.f64(num(Some(img.width_twips)));
        self.f64(num(Some(img.height_twips)));
    }

    fn paragraph(&mut self, p: &Paragraph, media: &MediaStore) {
        self.para_props(&p.props);
        self.u32(p.runs.len());
        for r in &p.runs {
            self.units(r.text.units());
            let image = r.ext().and_then(|e| e.image.as_deref());
            self.run_props(&r.props, image.is_some());
            if let Some(img) = image {
                self.image(img, media);
            }
        }
    }

    fn cell(&mut self, c: &Cell, final_cells: bool, media: &MediaStore, depth: usize) {
        self.f64(num(Some(c.grid_span)));
        self.str(c.shading_hex.as_deref());
        if final_cells {
            let paras = crate::final_view::final_paragraphs(c.content.paras.iter()).paras;
            self.u32(paras.len());
            for p in &paras {
                self.paragraph(p, media);
            }
        } else {
            self.u32(c.content.paras.len());
            for p in c.content.paras.iter() {
                self.paragraph(p, media);
            }
        }
        if depth < MAX_DEPTH {
            self.u32(c.content.tables.len());
            for a in c.content.tables.iter() {
                self.table(&a.table, false, media, depth + 1);
            }
        } else {
            self.u32(0);
        }
    }

    fn table(&mut self, t: &Table, final_cells: bool, media: &MediaStore, depth: usize) {
        self.u32(t.rows.len());
        for row in &t.rows {
            self.u32(row.cells.len());
            for c in &row.cells {
                self.cell(c, final_cells, media, depth);
            }
        }
    }

    fn finish(self, limited: bool) -> Result<Vec<u8>, ViewError> {
        let pad4 = |n: usize| n.div_ceil(4) * 4;
        let pool_offset = pad4(HEADER + self.body.len());
        let blob_offset = pad4(pool_offset + 2 * self.pool.len());
        let total = blob_offset + self.blobs.len();
        if self.too_large || u32::try_from(total).is_err() {
            return Err(ViewError::TooLarge);
        }
        let mut out = Vec::with_capacity(total);
        out.extend_from_slice(&VIEW_MAGIC);
        let fits = |n: usize| u32::try_from(n).unwrap_or(u32::MAX);
        for v in [VIEW_VERSION, u32::from(limited), fits(pool_offset), fits(self.pool.len()), fits(blob_offset), fits(self.blobs.len())] {
            out.extend_from_slice(&v.to_le_bytes());
        }
        out.extend_from_slice(&self.body);
        out.resize(pool_offset, 0);
        for u in &self.pool {
            out.extend_from_slice(&u.to_le_bytes());
        }
        out.resize(blob_offset, 0);
        out.extend_from_slice(&self.blobs);
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_empty_comparison_has_the_header_and_two_empty_sides() {
        let doc = Document::default();
        let diff = DocDiff { edits: Vec::new(), stats: super::super::DocDiffStats::default(), limited: false };
        let v = encode_view(&doc, &doc, &diff);
        assert!(v.is_ok());
        let v = v.unwrap_or_default();
        assert_eq!(&v[..4], b"UODV");
        assert_eq!(u32::from_le_bytes([v[4], v[5], v[6], v[7]]), VIEW_VERSION);
        // header + stats + edit count + two side counts
        assert_eq!(v.len(), HEADER + 5 * 4 + 4 + 2 * 4);
    }
}
