//! The OPC package, lazy (gate 1, G4): one type for Write, Sheet, Slides and ODF, unifying
//! `DocxPackage` (`write/packages/docx-core/src/package.ts`), `XlsxPackage`
//! (`sheet/packages/sheet-core/src/package.ts`), `PptxPackage`
//! (`slides/packages/slides-core/src/package.ts`), `OdfPackage`/`writeZip`
//! (`write/packages/docx-core/src/odf/zip.ts`) and the C# `OpcPackage`.
//!
//! The TS packages are a `Map<name, bytes>` filled by `unzipSync` (every part inflated at load)
//! and saved by `zipSync(…, { level: 6 })`. Here the names, their order and the duplicate rules
//! are the same (see `zip`), but nothing is inflated until it is read, and a save deflates at
//! miniz_oxide level 4 by default ([`zip::DEFAULT_LEVEL`], gate 3, R4).
//!
//! Memory scopes:
//! - the input archive is retained for the life of the package (owned, `open` copies it and
//!   `open_owned` takes it);
//! - a stored entry is read as a slice of the input (no copy);
//! - a deflated entry is inflated on its first read into a per-entry cache, kept until
//!   [`Package::release`], [`Package::release_all`], a `set_part`/`remove_part` of that name, or
//!   the drop of the package; except through [`Package::xml_part`], whose tree takes the
//!   inflated text as its source (no copy) and the package keeps nothing;
//! - parts given by `set_part`/`from_parts` are owned by the package until replaced or removed;
//! - [`Package::take_part`] hands a part's bytes to the caller without the package keeping a
//!   copy (the inflated copy or the caller's bytes are moved out), for edits of large parts;
//! - the ASCII case-folded index (the fallback of [`Package::resolve_target`] and of
//!   [`Package::find`] under [`CaseFold::Ascii`]) is built on the first fallback lookup and
//!   dropped on any change of the part set; it holds one folded name per part;
//! - what is known of an entry's stream (its output length, encoded length and CRC-32) is kept
//!   per entry, a few bytes, so a save verifies each entry once (D5).
//!
//! Limits: each raw read checks `Limits::part_cap(name)` on the bytes it produces, and the
//! running total of produced bytes (each entry counted once, the first time it is read) against
//! `max_total_bytes`. Declared sizes never reserve memory. Errors of
//! a damaged entry surface when that entry is read; [`Package::verify`] reproduces the TS
//! behaviour of failing at load.
//!
//! The format crates and hosts go through two entry points (gate 2, D3 and D6), so that "the
//! part checked" and "the part opened" are the same by construction:
//! - [`Package::xml_part`] is the only way to parse a part as XML: the XML part cap applies
//!   whatever the name (a main part may be `word/document.bin`; the content type decides), and
//!   the package's `max_xml_depth` and `max_xml_elements` bound the tree; relationships and
//!   content types are read from its result ([`crate::rels::from_document`],
//!   [`crate::content_types::ContentTypes::from_document`]);
//! - [`Package::resolve_target`] turns a relationship target into the exact name of the part the
//!   package opens (the OPC rule: [`part_name::resolve_relationship_target`], then ASCII case
//!   folding); a validator checks that name with [`Package::part`] or [`Package::xml_part`].
//!
//! Saving (gate 2, D5): an untouched entry is copied raw only when it is verified: the data the
//! reader locates through the local header inflates (or, stored, is) exactly to the declared
//! size, its CRC-32 is the declared one, and the declared compressed range lies inside the
//! archive. Anything else is written again from the bytes the reader produces (deflated at the
//! save level, or stored if it was stored), and an entry that cannot be read fails the save with
//! the read's error. Entries never read are verified by [`flate::check_raw`], which keeps no
//! output, so the save of a package whose media were never read holds none of them. That check
//! holds no memory, so it is not counted toward the total; its work is bounded instead by
//! excluding overlaps: an entry whose compressed range overlaps another entry's (a crafted
//! archive can point thousands of entries at one stream) is never verified nor copied raw, it is
//! read under the normal limits; every other entry is checked once with the most deflate can
//! produce from its bytes ([`MAX_DEFLATE_RATIO`]), so a save inflates at most that ratio times
//! the archive.
//!
//! `Package` is `Send`, not `Sync` (the caches are `OnceCell`s): reads borrow `&self`, so several
//! parts can be held at once.

use std::borrow::Cow;
use std::cell::{Cell, OnceCell, RefCell};
use std::collections::HashMap;

use crate::error::{Error, LimitKind, Result};
use crate::flate;
use crate::limits::Limits;
use crate::part_name;
use crate::xml::{self, ParseOptions, Source};
use crate::zip::{self, RawEntry, ZipEntry, ZipWriter};

/// The most output a save checks per compressed byte of an entry (with 1 MiB at least): deflate
/// cannot exceed 1,032:1, and Slides uses the same bound for its "impossible ratio" filter
/// ([`OpenOptions::skip_impossible_ratio`]).
pub const MAX_DEFLATE_RATIO: u64 = 1100;

/// Options of a save: level, STORED names, timestamp (see [`zip::WriteOptions`]).
pub use crate::zip::WriteOptions as SaveOptions;

/// How [`Package::find`] folds names for its fallback lookup when the exact name is missing.
/// Folding is ASCII only, the OPC rule (gate 3, R2: Sheet's `XlsxPackage.caseless` used the full
/// Unicode lowercase of JS `toLowerCase`, under which U+212A KELVIN SIGN names `k`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum CaseFold {
    /// exact names only (Write `DocxPackage`, Slides `PptxPackage`, ODF)
    #[default]
    None,
    /// ASCII case folding, the OPC rule (C# `OpcPartName`): Sheet
    Ascii,
}

/// Options of [`Package::open`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct OpenOptions {
    /// fallback lookup policy of [`Package::find`]
    pub case_fold: CaseFold,
    /// Slides: skip entries whose declared size is impossible for deflate,
    /// `originalSize > max(1 MiB, compressed × 1100)` (`slides-core/src/package.ts:26`)
    pub skip_impossible_ratio: bool,
    /// decode parts starting with a UTF-16 BOM as UTF-16 in [`Package::part_text`]; off, the
    /// TS behaviour (`TextDecoder` is UTF-8 only)
    pub utf16_text: bool,
}

/// What is known of an entry's stream once it was inflated or checked (D5).
#[derive(Debug, Clone, Copy)]
struct Known {
    /// the bytes the reader returns
    len: u64,
    /// the bytes the stream encodes (equal to `len` unless the declared size truncated it)
    stream_len: u64,
    /// CRC-32 of the bytes the reader returns (computed by a save or `verify`)
    crc32: Option<u32>,
}

enum Content {
    /// an entry of the input archive, inflated on demand
    Entry { entry: ZipEntry, inflated: OnceCell<Vec<u8>>, known: Cell<Option<Known>> },
    /// bytes given by the caller
    Owned(Vec<u8>),
}

struct Part {
    name: String,
    content: Content,
    /// the bytes of this part were added to the running total
    counted: Cell<bool>,
    /// its compressed range overlaps another entry's: a save reads it, never copies it raw
    shared: bool,
}

/// An OPC (or ODF) package: ordered named parts. See the module comment.
pub struct Package {
    source: Vec<u8>,
    parts: Vec<Part>,
    index: HashMap<String, usize>,
    /// ASCII-folded names: the fallback of [`Package::resolve_target`], and of
    /// [`Package::find`] under [`CaseFold::Ascii`]
    ascii: OnceCell<HashMap<String, usize>>,
    limits: Limits,
    options: OpenOptions,
    produced: Cell<u64>,
    /// parts whose text had invalid UTF-8 replaced by U+FFFD when read (gate SEC2 round 2), in reading order
    replaced: RefCell<Vec<String>>,
}

impl std::fmt::Debug for Package {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Package").field("parts", &self.parts.iter().map(|p| p.name.as_str()).collect::<Vec<_>>()).finish()
    }
}

/// The single-byte encoding an XML declaration names (`<?xml ... encoding="..."?>` at the start), for bytes that are
/// not UTF-8: Word decodes a part declared `windows-1252` as code page 1252 and one declared `ISO-8859-1` as Latin-1
/// (bytes 0x80-0x9F stay C1 controls), measured on Word 365 (record `uo-docx-d3.md` 9 "SEC2", S8).
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum SingleByte {
    Cp1252,
    Latin1,
}

fn declared_single_byte(bytes: &[u8]) -> Option<SingleByte> {
    let head = bytes.get(..bytes.len().min(256))?;
    let rest = head.strip_prefix(b"<?xml")?;
    let end = rest.windows(2).position(|w| w == b"?>")?;
    let decl = rest.get(..end)?;
    let at = decl.windows(8).position(|w| w == b"encoding")?;
    let after = decl.get(at + 8..)?;
    let after = after.get(after.iter().position(|&b| b == b'=')? + 1..)?;
    let open = after.iter().position(|&b| b == b'"' || b == b'\'')?;
    let quote = *after.get(open)?;
    let value = after.get(open + 1..)?;
    let label = value.get(..value.iter().position(|&b| b == quote)?)?;
    let label = std::str::from_utf8(label).ok()?.trim_matches(|c: char| matches!(c, ' ' | '\t' | '\r' | '\n')).to_ascii_lowercase();
    match label.as_str() {
        "windows-1252" | "cp1252" | "x-cp1252" => Some(SingleByte::Cp1252),
        "iso-8859-1" | "iso8859-1" | "iso_8859-1" | "latin1" | "l1" => Some(SingleByte::Latin1),
        _ => None,
    }
}

/// Code page 1252 over 0x80-0x9F (the five unassigned bytes map to the C1 control of the same value, as Windows does).
const CP1252_HIGH: [u16; 32] = [
    0x20AC, 0x0081, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0160, 0x2039, 0x0152, 0x008D, 0x017D, 0x008F, 0x0090,
    0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x009D, 0x017E, 0x0178,
];

fn decode_single_byte(bytes: &[u8], enc: SingleByte) -> String {
    bytes
        .iter()
        .map(|&b| match (enc, b) {
            (SingleByte::Cp1252, 0x80..=0x9F) => {
                CP1252_HIGH.get(usize::from(b - 0x80)).and_then(|&u| char::from_u32(u32::from(u))).unwrap_or('\u{FFFD}')
            }
            _ => char::from(b),
        })
        .collect()
}

/// Bytes that are not UTF-8 but declare `windows-1252` or `ISO-8859-1` decoded as Word decodes them; `None` for the
/// rest (decoded as UTF-8 with U+FFFD, as before).
fn decode_declared(bytes: &[u8]) -> Option<String> {
    declared_single_byte(bytes).map(|enc| decode_single_byte(bytes, enc))
}

/// Whether [`decode_text`] of these bytes replaces anything with U+FFFD (gate SEC2 round 2): bytes that are not UTF-8
/// (after the BOM), not UTF-16 with a BOM under `utf16`, and not under a `windows-1252`/`ISO-8859-1` declaration.
/// Word refuses such a part ("the file is corrupt"), System.Xml throws; the readers replace and report it.
#[must_use]
pub fn text_needs_replacement(bytes: &[u8], utf16: bool) -> bool {
    if utf16 && matches!(bytes, [0xFF, 0xFE, ..] | [0xFE, 0xFF, ..]) {
        return false;
    }
    let body = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    std::str::from_utf8(body).is_err() && declared_single_byte(bytes).is_none()
}

/// The parts the invalid-text checks look at: XML by name (`.xml`, `.rels`, `.vml`), whatever the content type says.
#[must_use]
pub fn is_text_part_name(name: &str) -> bool {
    let n = name.as_bytes();
    let ends = |suffix: &[u8]| n.len() >= suffix.len() && n.get(n.len() - suffix.len()..).is_some_and(|t| t.eq_ignore_ascii_case(suffix));
    ends(b".xml") || ends(b".rels") || ends(b".vml")
}

/// Bytes of the head kept by [`Utf8Check`] (the XML declaration is read from the first 256).
const HEAD: usize = 256;

/// A streaming UTF-8 check over the pieces of one part ([`PartStream`]): what [`text_needs_replacement`] says of
/// the whole, without holding it (the first bytes are kept for the BOM and the XML declaration).
#[derive(Debug, Default)]
pub struct Utf8Check {
    head: Vec<u8>,
    pending: [u8; 4],
    pending_len: usize,
    bad: bool,
    started: bool,
}

impl Utf8Check {
    /// Feeds the next piece.
    pub fn feed(&mut self, mut piece: &[u8]) {
        if self.head.len() < HEAD {
            let take = (HEAD - self.head.len()).min(piece.len());
            self.head.extend_from_slice(piece.get(..take).unwrap_or(&[]));
        }
        if self.bad {
            return;
        }
        if !self.started && !piece.is_empty() {
            self.started = true;
            // the BOM is not text (a UTF-16 BOM decides at the end, `finish`)
            if let Some(rest) = piece.strip_prefix(&[0xEF, 0xBB, 0xBF]) {
                piece = rest;
            }
        }
        if self.pending_len > 0 {
            let width = match self.pending.first() {
                Some(0xC2..=0xDF) => 2,
                Some(0xE0..=0xEF) => 3,
                Some(0xF0..=0xF4) => 4,
                _ => {
                    self.bad = true;
                    return;
                }
            };
            while self.pending_len < width {
                let Some((&b, rest)) = piece.split_first() else { return };
                if let Some(slot) = self.pending.get_mut(self.pending_len) {
                    *slot = b;
                }
                self.pending_len += 1;
                piece = rest;
            }
            if std::str::from_utf8(self.pending.get(..width).unwrap_or(&[])).is_err() {
                self.bad = true;
                return;
            }
            self.pending_len = 0;
        }
        if let Err(e) = std::str::from_utf8(piece) {
            match e.error_len() {
                Some(_) => self.bad = true,
                // a sequence cut at the end of the piece: completed by the next one
                None => {
                    let tail = piece.get(e.valid_up_to()..).unwrap_or(&[]);
                    for (slot, &b) in self.pending.iter_mut().zip(tail) {
                        *slot = b;
                    }
                    self.pending_len = tail.len().min(4);
                }
            }
        }
    }

    /// Whether the part, all pieces fed, needs replacement (as [`text_needs_replacement`] of the whole).
    #[must_use]
    pub fn finish(&self, utf16: bool) -> bool {
        if utf16 && matches!(self.head.as_slice(), [0xFF, 0xFE, ..] | [0xFE, 0xFF, ..]) {
            return false;
        }
        (self.bad || self.pending_len > 0) && declared_single_byte(&self.head).is_none()
    }
}

/// Decodes part bytes like `new TextDecoder().decode(bytes)`, optionally honouring a UTF-16 BOM. Bytes that are not
/// UTF-8 and whose XML declaration names `windows-1252` or `ISO-8859-1` are decoded with that code page, as Word does.
pub fn decode_text(bytes: &[u8], utf16: bool) -> Cow<'_, str> {
    if utf16 {
        let le = match bytes {
            [0xFF, 0xFE, ..] => Some(true),
            [0xFE, 0xFF, ..] => Some(false),
            _ => None,
        };
        if let Some(le) = le {
            let body = bytes.get(2..).unwrap_or(&[]);
            let units = body.chunks(2).map(|c| match c {
                [a, b] if le => u16::from_le_bytes([*a, *b]),
                [a, b] => u16::from_be_bytes([*a, *b]),
                // a trailing odd byte: replaced, as the WHATWG UTF-16 decoder does
                _ => 0xFFFD,
            });
            return Cow::Owned(char::decode_utf16(units).map(|c| c.unwrap_or('\u{FFFD}')).collect());
        }
    }
    if std::str::from_utf8(bytes).is_err()
        && let Some(text) = decode_declared(bytes)
    {
        return Cow::Owned(text);
    }
    zip::decode_utf8(bytes)
}

/// [`decode_text`] of bytes the caller gives up: UTF-8 keeps their buffer (the BOM removed in
/// place), so only invalid UTF-8 and UTF-16 are copied.
#[cfg(test)]
fn decode_text_owned(bytes: Vec<u8>, utf16: bool) -> String {
    decode_text_owned_flagged(bytes, utf16).0
}

/// [`decode_text`] of bytes the caller gives up, and whether invalid UTF-8 was replaced ([`text_needs_replacement`]).
fn decode_text_owned_flagged(mut bytes: Vec<u8>, utf16: bool) -> (String, bool) {
    if utf16 && matches!(bytes.as_slice(), [0xFF, 0xFE, ..] | [0xFE, 0xFF, ..]) {
        return (decode_text(&bytes, true).into_owned(), false);
    }
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        bytes.drain(..3);
    }
    match String::from_utf8(bytes) {
        Ok(s) => (s, false),
        Err(e) => match decode_declared(e.as_bytes()) {
            Some(s) => (s, false),
            None => (String::from_utf8_lossy(e.as_bytes()).into_owned(), true),
        },
    }
}

/// What [`Package::read`] found.
enum Read<'a> {
    /// bytes the package holds
    Held(&'a [u8]),
    /// bytes inflated by this read, not kept
    Inflated(Vec<u8>),
}

impl Package {
    fn with(source: Vec<u8>, limits: Limits, options: OpenOptions) -> Self {
        Package {
            source,
            parts: Vec::new(),
            index: HashMap::new(),
            ascii: OnceCell::new(),
            limits,
            options,
            produced: Cell::new(0),
            replaced: RefCell::new(Vec::new()),
        }
    }

    /// Opens a zip package (copies `bytes`; see [`Package::open_owned`]).
    pub fn open(bytes: &[u8], limits: &Limits, options: &OpenOptions) -> Result<Package> {
        Package::open_owned(bytes.to_vec(), limits, options)
    }

    /// Opens a zip package, keeping `bytes` as the source of its parts.
    pub fn open_owned(bytes: Vec<u8>, limits: &Limits, options: &OpenOptions) -> Result<Package> {
        let entries = if options.skip_impossible_ratio {
            zip::read_filtered(&bytes, limits.max_entries, &mut |e| {
                e.size <= (1u64 << 20).max(e.compressed_size.saturating_mul(MAX_DEFLATE_RATIO))
            })?
        } else {
            zip::read(&bytes, limits.max_entries)?
        };
        let shared = overlapping(&entries, bytes.len() as u64);
        let mut pkg = Package::with(bytes, limits.clone(), *options);
        pkg.parts.reserve_exact(entries.len());
        pkg.index.reserve(entries.len());
        for (entry, shared) in entries.into_iter().zip(shared) {
            pkg.index.insert(entry.name.clone(), pkg.parts.len());
            pkg.parts.push(Part {
                name: entry.name.clone(),
                content: Content::Entry { entry, inflated: OnceCell::new(), known: Cell::new(None) },
                counted: Cell::new(false),
                shared,
            });
        }
        Ok(pkg)
    }

    /// A package without parts (the format crates add their templates).
    pub fn new_empty(limits: &Limits, options: &OpenOptions) -> Package {
        Package::with(Vec::new(), limits.clone(), *options)
    }

    /// A package from parts in memory, in the given order; a repeated name keeps its first
    /// position and its last bytes (`new Map(parts)`). Slides' `fromParts` takes a JS object:
    /// pass the parts through [`zip::js_object_order`] for its order.
    pub fn from_parts(parts: impl IntoIterator<Item = (String, Vec<u8>)>, limits: &Limits, options: &OpenOptions) -> Package {
        let mut pkg = Package::with(Vec::new(), limits.clone(), *options);
        for (name, data) in parts {
            pkg.set_part(name, data);
        }
        pkg
    }

    pub fn limits(&self) -> &Limits {
        &self.limits
    }

    pub fn options(&self) -> &OpenOptions {
        &self.options
    }

    pub fn len(&self) -> usize {
        self.parts.len()
    }

    pub fn is_empty(&self) -> bool {
        self.parts.is_empty()
    }

    /// Bytes produced by reads so far (each entry counted once), checked against `max_total_bytes`.
    pub fn produced_bytes(&self) -> u64 {
        self.produced.get()
    }

    /// Part names in package order (the file order of `unzipSync`, then parts added later).
    pub fn part_names(&self) -> impl ExactSizeIterator<Item = &str> + '_ {
        self.parts.iter().map(|p| p.name.as_str())
    }

    /// The exact name is a part.
    pub fn contains(&self, name: &str) -> bool {
        self.index.contains_key(name)
    }

    /// The zip entry a part is read from, by exact name: its method, flags, CRC-32 and declared
    /// compressed and uncompressed sizes as the central directory states them (untrusted: reads
    /// check the bytes they produce, a save checks them before copying an entry raw). For host
    /// validators with rules of their own, such as a compression-ratio check, without a second
    /// [`zip::read`] (stage-6 finding S4). `None` for a part set by the caller or missing.
    pub fn entry(&self, name: &str) -> Option<&ZipEntry> {
        match self.parts.get(*self.index.get(name)?).map(|p| &p.content) {
            Some(Content::Entry { entry, .. }) => Some(entry),
            _ => None,
        }
    }

    /// The real name of a part: the exact name, else, under [`CaseFold::Ascii`], the first part
    /// (in order) equal under ASCII case folding (Sheet's `XlsxPackage.caseless`, R2).
    pub fn find_name(&self, name: &str) -> Option<&str> {
        self.find_index(name).and_then(|i| self.parts.get(i)).map(|p| p.name.as_str())
    }

    fn find_index(&self, name: &str) -> Option<usize> {
        if let Some(&i) = self.index.get(name) {
            return Some(i);
        }
        match self.options.case_fold {
            CaseFold::None => None,
            CaseFold::Ascii => self.folded(name),
        }
    }

    /// The first part (in order) equal to `name` under ASCII case folding, through the index of
    /// folded names built on first use.
    fn folded(&self, name: &str) -> Option<usize> {
        let index = self.ascii.get_or_init(|| {
            let mut m = HashMap::with_capacity(self.parts.len());
            for (i, p) in self.parts.iter().enumerate() {
                m.entry(part_name::fold_ascii(&p.name)).or_insert(i);
            }
            m
        });
        index.get(&part_name::fold_ascii(name)).copied()
    }

    /// The part a relationship `target` of `source_part` names (gate 2, D6): the OPC rule,
    /// [`part_name::resolve_relationship_target`], then the exact name, else the first part (in
    /// order) equal under ASCII case folding, whatever the [`CaseFold`] policy. Returns the name
    /// as stored, the one [`Package::part`] and [`Package::xml_part`] open; `None` for a target
    /// that names no part (external, malformed) or a part that does not exist.
    ///
    /// The one resolution path of format crates and hosts, Write, Sheet and Slides alike (gate 3,
    /// R1 and R3: the apps' own target rules of 0.9 are gone): a validator that checks the
    /// returned part checks exactly what the library opens.
    pub fn resolve_target(&self, source_part: &str, target: &str) -> Option<&str> {
        let name = part_name::resolve_relationship_target(source_part, target)?;
        let i = match self.index.get(&name) {
            Some(&i) => i,
            None => self.folded(&name)?,
        };
        self.parts.get(i).map(|p| p.name.as_str())
    }

    /// The bytes of a part by exact name (`getPart` of Write/Slides). Inflates on first read.
    pub fn part(&self, name: &str) -> Result<Option<&[u8]>> {
        match self.index.get(name) {
            Some(&i) => self.load(i).map(Some),
            None => Ok(None),
        }
    }

    /// The bytes of a part by name with the fallback of the [`CaseFold`] policy (`getPart` of Sheet).
    pub fn find(&self, name: &str) -> Result<Option<&[u8]>> {
        match self.find_index(name) {
            Some(i) => self.load(i).map(Some),
            None => Ok(None),
        }
    }

    /// Like [`Package::find`], but a missing part is `Error::MissingPart`.
    pub fn require(&self, name: &str) -> Result<&[u8]> {
        self.find(name)?.ok_or_else(|| Error::MissingPart(name.to_string()))
    }

    /// A part as text, by exact name: UTF-8 with U+FFFD for invalid sequences and the UTF-8 BOM
    /// removed (`new TextDecoder().decode`); UTF-16 only with `OpenOptions::utf16_text`.
    pub fn part_text(&self, name: &str) -> Result<Option<Cow<'_, str>>> {
        Ok(self.part(name)?.map(|b| self.decode_noted(name, b)))
    }

    /// [`Package::part_text`] with the fallback lookup (`XlsxPackage.getPartText`).
    pub fn find_text(&self, name: &str) -> Result<Option<Cow<'_, str>>> {
        Ok(self.find(name)?.map(|b| self.decode_noted(name, b)))
    }

    /// [`decode_text`] with the package's options, noting the part when the decode replaced bytes.
    fn decode_noted<'a>(&self, name: &str, bytes: &'a [u8]) -> Cow<'a, str> {
        let text = decode_text(bytes, self.options.utf16_text);
        // plain UTF-8 is borrowed: only a copy can carry a replacement
        if matches!(text, Cow::Owned(_)) && text_needs_replacement(bytes, self.options.utf16_text) {
            self.note_replaced(name);
        }
        text
    }

    /// Records that the text of `name` had invalid UTF-8 replaced by U+FFFD (the package's own decodes call it; readers
    /// that decode part bytes themselves use [`Package::check_text`]; a [`PartStream`] notes its part at the end).
    pub fn note_replaced(&self, name: &str) {
        let mut v = self.replaced.borrow_mut();
        if !v.iter().any(|n| n == name) {
            v.push(name.to_owned());
        }
    }

    /// Notes `name` when `bytes`, decoded as this package decodes text, would have invalid UTF-8 replaced (readers that
    /// decode part bytes themselves). Answers whether it did.
    pub fn check_text(&self, name: &str, bytes: &[u8]) -> bool {
        let bad = text_needs_replacement(bytes, self.options.utf16_text);
        if bad {
            self.note_replaced(name);
        }
        bad
    }

    /// The parts read so far whose text had invalid UTF-8 replaced by U+FFFD, in reading order (Word refuses such a
    /// file; the readers open it and report this list — gate SEC2 round 2). Empty for a sound package.
    #[must_use]
    pub fn replaced_text_parts(&self) -> Vec<String> {
        self.replaced.borrow().clone()
    }

    /// Every XML part ([`is_text_part_name`]) whose text is not valid UTF-8 under this package's rules
    /// ([`text_needs_replacement`]), read now whether or not a reader needs it (an entry inflated here is not kept; the
    /// caps apply). The check behind the Editing API's refusal at open, as Word refuses the file.
    pub fn invalid_text_parts(&self) -> Result<Vec<String>> {
        let mut out = Vec::new();
        for part in &self.parts {
            if !is_text_part_name(&part.name) {
                continue;
            }
            let cap = self.limits.part_cap(&part.name);
            let bad = match self.read(part, cap)? {
                Read::Held(b) => text_needs_replacement(b, self.options.utf16_text),
                Read::Inflated(b) => text_needs_replacement(&b, self.options.utf16_text),
            };
            if bad {
                out.push(part.name.clone());
            }
        }
        Ok(out)
    }

    fn limit_error(&self, name: &str, part_cap: u64, cap: u64) -> Error {
        if cap < part_cap {
            Error::Limit { kind: LimitKind::TotalBytes, max: self.limits.max_total_bytes, part: None }
        } else {
            Error::Limit { kind: LimitKind::PartBytes, max: part_cap, part: Some(name.to_string()) }
        }
    }

    /// The cap of the next read of `part` with `part_cap`: the part cap, and the rest of the
    /// total if it was never counted.
    fn cap_for(&self, part: &Part, part_cap: u64) -> (u64, u64) {
        if part.counted.get() {
            return (part_cap, part_cap);
        }
        let left = self.limits.max_total_bytes.saturating_sub(self.produced.get());
        (part_cap, part_cap.min(left))
    }

    fn count(&self, part: &Part, n: usize) {
        if !part.counted.replace(true) {
            self.produced.set(self.produced.get().saturating_add(n as u64));
        }
    }

    fn load(&self, i: usize) -> Result<&[u8]> {
        let Some(part) = self.parts.get(i) else { return Err(Error::MissingPart(String::new())) };
        self.load_capped(part, self.limits.part_cap(&part.name))
    }

    /// Reads `part`, inflating it (under `part_cap` and the total) if it was never read; the
    /// inflated bytes are kept for the next reads.
    fn load_capped<'a>(&'a self, part: &'a Part, part_cap: u64) -> Result<&'a [u8]> {
        match self.read(part, part_cap)? {
            Read::Held(b) => Ok(b),
            Read::Inflated(bytes) => match &part.content {
                Content::Entry { inflated, .. } => Ok(inflated.get_or_init(|| bytes)),
                Content::Owned(v) => Ok(v),
            },
        }
    }

    /// Reads `part` without keeping what it inflates: the bytes the package already holds (set
    /// by the caller, inflated before, or a stored entry, a slice of the input), or the output
    /// of an inflate that the caller takes. The part counts toward the total on its first read.
    fn read<'a>(&'a self, part: &'a Part, part_cap: u64) -> Result<Read<'a>> {
        let (entry, inflated, known) = match &part.content {
            Content::Owned(v) => return Ok(Read::Held(v)),
            Content::Entry { entry, inflated, known } => (entry, inflated, known),
        };
        if let Some(v) = inflated.get() {
            return Ok(Read::Held(v));
        }
        let (part_cap, cap) = self.cap_for(part, part_cap);
        let raw = entry.compressed(&self.source);
        if entry.method == 0 {
            // `slc(data, b, b + sc)`: the declared uncompressed size is ignored (browser.js:2682)
            if raw.len() as u64 > cap {
                return Err(self.limit_error(&part.name, part_cap, cap));
            }
            self.count(part, raw.len());
            return Ok(Read::Held(raw));
        }
        let (bytes, stream_len) = match flate::inflate_raw_counted(raw, Some(entry.size), cap) {
            Ok(b) => b,
            Err(Error::Limit { .. }) => return Err(self.limit_error(&part.name, part_cap, cap)),
            Err(e) => return Err(e),
        };
        self.count(part, bytes.len());
        if known.get().is_none() {
            known.set(Some(Known { len: bytes.len() as u64, stream_len, crc32: None }));
        }
        Ok(Read::Inflated(bytes))
    }

    /// Parses a part as XML (gate 2, D3): the one way the format crates parse a part. The part
    /// is found like [`Package::find`] (exact name, then the [`CaseFold`] policy) and read with
    /// `max_xml_part_bytes` whatever its name; its text is decoded like [`Package::part_text`]
    /// and parsed with `options`, whose depth and element limits are lowered to the package's
    /// `max_xml_depth` and `max_xml_elements` ([`Limits::bounded`]). A missing part is
    /// `Error::MissingPart`; limit and XML errors name the part. A part inflated by this call is not kept by the package (the tree
    /// owns its text; a later read inflates it again, without counting it again toward the
    /// total); bytes the package already holds are copied into the tree.
    pub fn xml_part(&self, name: &str, options: &ParseOptions<'_>) -> Result<xml::Document> {
        let part = self.find_index(name).and_then(|i| self.parts.get(i)).ok_or_else(|| Error::MissingPart(name.to_string()))?;
        let cap = self.limits.max_xml_part_bytes;
        // an entry inflated here is not kept by the package: the tree takes its bytes as its
        // source without a copy (the text is valid UTF-8 almost always)
        let text: Source = match self.read(part, cap)? {
            Read::Inflated(bytes) => {
                let (text, replaced) = decode_text_owned_flagged(bytes, self.options.utf16_text);
                if replaced {
                    self.note_replaced(&part.name);
                }
                text.into()
            }
            Read::Held(bytes) => {
                // read before through `part` with the binary cap of its name, or set by the caller
                if bytes.len() as u64 > cap {
                    return Err(Error::Limit { kind: LimitKind::PartBytes, max: cap, part: Some(part.name.clone()) });
                }
                self.decode_noted(&part.name, bytes).into()
            }
        };
        xml::parse(text, &self.limits.bounded(options)).map_err(|e| match e {
            Error::Limit { kind, max, part: None } => Error::Limit { kind, max, part: Some(part.name.clone()) },
            Error::Xml { offset, kind, part: None } => Error::Xml { offset, kind, part: Some(part.name.clone()) },
            e => e,
        })
    }

    /// Streams a part's bytes (found like [`Package::find`], read under the cap of its name, the total
    /// counted when the stream ends) in pieces of at most 64 KiB, without keeping what is inflated: the Sheet
    /// reader feeds a worksheet to its XML pull parser this way. Bytes the package already holds (set by the
    /// caller, inflated before, a stored entry) come as slices of them. A deflate entry stops at its declared
    /// size, as [`flate::inflate_raw`] does; a damaged stream fails when the damage is reached.
    pub fn stream_part(&self, name: &str) -> Result<Option<PartStream<'_>>> {
        let Some(i) = self.find_index(name) else { return Ok(None) };
        let Some(part) = self.parts.get(i) else { return Ok(None) };
        let part_cap = self.limits.part_cap(&part.name);
        let (part_cap, cap) = self.cap_for(part, part_cap);
        let src = match &part.content {
            Content::Owned(v) => StreamSrc::Held(v, 0),
            Content::Entry { entry, inflated, .. } => match inflated.get() {
                Some(v) => StreamSrc::Held(v, 0),
                None => {
                    let raw = entry.compressed(&self.source);
                    if entry.method == 0 {
                        StreamSrc::Held(raw, 0)
                    } else {
                        StreamSrc::Inflate { raw, pos: 0, inf: Box::new(flate::Inflater::new()), declared: entry.size }
                    }
                }
            },
        };
        if let StreamSrc::Held(b, _) = &src
            && b.len() as u64 > cap
        {
            return Err(self.limit_error(&part.name, part_cap, cap));
        }
        let utf8 = is_text_part_name(&part.name).then(Utf8Check::default);
        Ok(Some(PartStream { pkg: self, part, src, cap, part_cap, produced: 0, buf: Vec::new(), finished: false, utf8 }))
    }

    /// Whether a save may copy the entry raw (D5): the stream is verified once and the result
    /// kept. An entry whose range overlaps another's is not (the save reads it under the
    /// limits). Verifying a never-read entry inflates it without keeping the output
    /// ([`flate::check_raw`]), up to [`MAX_DEFLATE_RATIO`] times its compressed bytes and not
    /// counted toward the total (it holds no memory); a stream that would go past that ratio is
    /// not intact, and the read that follows reports the limit. Other errors are the read's.
    fn intact(&self, part: &Part) -> Result<bool> {
        let Content::Entry { entry, inflated, known } = &part.content else { return Ok(false) };
        if part.shared {
            return Ok(false);
        }
        let raw = entry.compressed(&self.source);
        let k = match known.get() {
            Some(k @ Known { crc32: Some(_), .. }) => k,
            Some(k) if let Some(out) = inflated.get() => Known { crc32: Some(flate::crc32(out)), ..k },
            // a stored entry is read as its compressed bytes (see `load_capped`)
            _ if entry.method == 0 => Known { len: raw.len() as u64, stream_len: raw.len() as u64, crc32: Some(flate::crc32(raw)) },
            _ => {
                let cap = (raw.len() as u64).saturating_mul(MAX_DEFLATE_RATIO).max(1 << 20);
                match flate::check_raw(raw, Some(entry.size), cap) {
                    Ok(c) => Known { len: c.len, stream_len: c.stream_len, crc32: Some(c.crc32) },
                    Err(Error::Limit { .. }) => return Ok(false),
                    Err(e) => return Err(e),
                }
            }
        };
        known.set(Some(k));
        // the local header only gives where the data starts (its name and extra lengths): data
        // found at a wrong place fails the size or CRC check; a compressed range cut by the end
        // of the archive means the central record lies about it
        let in_archive = entry.data_start.checked_add(entry.compressed_size).is_some_and(|end| end <= self.source.len() as u64);
        Ok(in_archive && k.len == entry.size && k.stream_len == entry.size && k.crc32 == Some(entry.crc32))
    }

    /// Inflates every entry not read yet without keeping the output ([`flate::check_raw`]), with
    /// the part caps and the total: the TS inflates everything at load, so a damaged entry fails
    /// the whole package there. What it finds serves a later save (D5).
    pub fn verify(&self) -> Result<()> {
        let mut total = 0u64;
        for part in &self.parts {
            let Content::Entry { entry, inflated, known } = &part.content else { continue };
            let part_cap = self.limits.part_cap(&part.name);
            let left = self.limits.max_total_bytes.saturating_sub(total);
            let cap = part_cap.min(left);
            let raw = entry.compressed(&self.source);
            let n = if let Some(v) = inflated.get() {
                v.len() as u64
            } else if entry.method == 0 {
                raw.len() as u64
            } else if let Some(k) = known.get() {
                k.len
            } else {
                // inflated without keeping the output; what it found serves a later save (D5)
                match flate::check_raw(raw, Some(entry.size), cap) {
                    Ok(c) => {
                        known.set(Some(Known { len: c.len, stream_len: c.stream_len, crc32: Some(c.crc32) }));
                        c.len
                    }
                    Err(Error::Limit { .. }) => return Err(self.limit_error(&part.name, part_cap, cap)),
                    Err(e) => return Err(e),
                }
            };
            if n > cap {
                return Err(self.limit_error(&part.name, part_cap, cap));
            }
            total += n;
        }
        Ok(())
    }

    /// The bytes of a part by exact name, handed to the caller without the package keeping a
    /// copy, so that an edit of a large part holds its old and new bytes only (stage-6 finding
    /// S5; `part` keeps the inflated copy, and an edit then also holds its own copy and the new
    /// text: 3 times the part):
    /// - an entry of the input stays as it is (it reads again from the archive): its inflated
    ///   copy is moved out if it has one, else it is inflated for the caller under the part cap
    ///   and the total (counted once, as any read), or, stored, copied from the input;
    /// - bytes set by the caller are moved out, and the part holds no bytes until the next
    ///   [`Package::set_part`] of that name (which keeps its position).
    ///
    /// `None` when there is no such part.
    pub fn take_part(&mut self, name: &str) -> Result<Option<Vec<u8>>> {
        let Some(&i) = self.index.get(name) else { return Ok(None) };
        match self.parts.get_mut(i).map(|p| &mut p.content) {
            Some(Content::Owned(v)) => return Ok(Some(std::mem::take(v))),
            Some(Content::Entry { inflated, .. }) => {
                if let Some(v) = inflated.take() {
                    return Ok(Some(v));
                }
            }
            None => return Ok(None),
        }
        let Some(part) = self.parts.get(i) else { return Ok(None) };
        Ok(Some(match self.read(part, self.limits.part_cap(&part.name))? {
            Read::Held(b) => b.to_vec(),
            Read::Inflated(v) => v,
        }))
    }

    /// Drops the inflated copy of a part (it is inflated again on the next read, without
    /// counting again toward the total). Returns whether a copy was dropped.
    pub fn release(&mut self, name: &str) -> bool {
        let Some(&i) = self.index.get(name) else { return false };
        match self.parts.get_mut(i).map(|p| &mut p.content) {
            Some(Content::Entry { inflated, .. }) => inflated.take().is_some(),
            _ => false,
        }
    }

    /// Drops every inflated copy.
    pub fn release_all(&mut self) {
        for p in &mut self.parts {
            if let Content::Entry { inflated, .. } = &mut p.content {
                inflated.take();
            }
        }
    }

    /// Sets a part: a new name goes last, an existing one keeps its position (`Map.set`).
    pub fn set_part(&mut self, name: impl Into<String>, data: Vec<u8>) {
        let name = name.into();
        match self.index.get(&name) {
            Some(&i) => {
                if let Some(p) = self.parts.get_mut(i) {
                    p.content = Content::Owned(data);
                }
            }
            None => {
                self.index.insert(name.clone(), self.parts.len());
                self.parts.push(Part { name, content: Content::Owned(data), counted: Cell::new(true), shared: false });
                self.ascii.take();
            }
        }
    }

    /// Sets a part as UTF-8 text (`new TextEncoder().encode(text)`, no BOM).
    pub fn set_part_text(&mut self, name: impl Into<String>, text: impl Into<String>) {
        self.set_part(name, text.into().into_bytes());
    }

    /// Removes a part by exact name; the others keep their order. Returns whether it existed.
    /// (Sheet's `deletePart` is `remove_part(find_name(name))`.)
    pub fn remove_part(&mut self, name: &str) -> bool {
        let Some(i) = self.index.remove(name) else { return false };
        if i < self.parts.len() {
            self.parts.remove(i);
        }
        for v in self.index.values_mut() {
            if *v > i {
                *v -= 1;
            }
        }
        self.ascii.take();
        true
    }

    /// Keeps only the parts for which `keep(name)` is true.
    pub fn retain(&mut self, mut keep: impl FnMut(&str) -> bool) {
        let before = self.parts.len();
        self.parts.retain(|p| keep(&p.name));
        if self.parts.len() != before {
            self.index.clear();
            for (i, p) in self.parts.iter().enumerate() {
                self.index.insert(p.name.clone(), i);
            }
            self.ascii.take();
        }
    }

    /// Writes the package as a zip like `zipSync(parts, { level })`: parts in JS object
    /// order (array-index names first, `zip::js_object_order`); parts set by the caller are
    /// compressed; entries never set are copied raw (same method, bytes, CRC and declared size)
    /// when they are verified (D5, see the module comment), else written again from the bytes
    /// the reader produces (deflated, or stored if they were stored); `stored` names held
    /// deflated are inflated and stored. An entry that cannot be read fails the save with the
    /// read's error.
    pub fn save(&self, options: &SaveOptions) -> Result<Vec<u8>> {
        self.save_with(options, None)
    }

    /// [`Package::save`] where the host writes some entries itself (a worksheet streamed from a store, never
    /// held whole): the names `host.replaces` accepts keep their place in the archive order and are written by
    /// `host.write` through the [`ZipWriter`] (`stream_begin` / `stream_write` / `stream_end`, or `add`); the
    /// parts of the package under those names are not read. Everything else is as [`Package::save`].
    pub fn save_with(&self, options: &SaveOptions, mut host: Option<&mut HostEntries<'_>>) -> Result<Vec<u8>> {
        let order = zip::js_object_order(self.parts.iter().map(|p| (p.name.clone(), p)).collect());
        // what each entry writes, decided (and compressed) first so that the archive is reserved
        // at its exact length: no growth by doubling, no unused capacity in the result
        let mut deflater = flate::Deflater::new(options.level);
        let mut deflated: Vec<u8> = Vec::new();
        let mut plan: Vec<(String, Planned<'_>)> = Vec::with_capacity(order.len());
        for (name, part) in order {
            // before anything is compressed: such a name fails the save whatever its bytes
            if name.len() > 65_535 {
                return Err(Error::NameTooLong { len: name.len() });
            }
            if host.as_ref().is_some_and(|h| (h.replaces)(&name)) {
                plan.push((name, Planned::Host));
                continue;
            }
            let planned = match &part.content {
                Content::Owned(data) => self.plan_bytes(&name, data, options, &mut deflater, &mut deflated)?,
                Content::Entry { entry, .. } => {
                    let restore = entry.method != 0 && options.stored.contains(&name);
                    if !restore && self.intact(part)? {
                        let raw = entry.compressed(&self.source);
                        Planned::Raw(RawEntry { method: entry.method, crc32: entry.crc32, size: entry.size, data: raw })
                    } else if entry.method == 0 {
                        let data = self.load_capped(part, self.limits.part_cap(&part.name))?;
                        Planned::Raw(RawEntry { method: 0, crc32: flate::crc32(data), size: data.len() as u64, data })
                    } else {
                        let data = self.load_capped(part, self.limits.part_cap(&part.name))?;
                        self.plan_bytes(&name, data, options, &mut deflater, &mut deflated)?
                    }
                }
            };
            plan.push((name, planned));
        }
        drop(deflater);
        let compressed = |p: &Planned<'_>| match p {
            Planned::Raw(r) => r.data.len() as u64,
            Planned::Deflated { range, .. } => range.len() as u64,
            Planned::Host => 0,
        };
        let len = zip::archive_len(plan.iter().map(|(n, p)| {
            let (method, size) = match p {
                Planned::Raw(r) => (r.method, r.size),
                Planned::Deflated { size, .. } => (8, *size),
                Planned::Host => (8, 0),
            };
            (n.len(), method, compressed(p), size)
        })) + host.as_ref().map_or(0, |h| h.reserve);
        let mut w = ZipWriter::with_capacity(options.clone(), len);
        for (name, p) in &plan {
            let raw = match p {
                Planned::Raw(r) => *r,
                Planned::Deflated { range, crc32, size } => {
                    RawEntry { method: 8, crc32: *crc32, size: *size, data: deflated.get(range.clone()).unwrap_or(&[]) }
                }
                Planned::Host => {
                    if let Some(h) = host.as_mut() {
                        (h.write)(name, &mut w)?;
                    }
                    continue;
                }
            };
            w.add_raw(name, raw)?;
        }
        Ok(w.finish())
    }

    /// The entry of bytes written again: deflated into `deflated` at the save level, or stored
    /// (level 0 or a `stored` name), as `ZipWriter::add` writes them.
    fn plan_bytes<'a>(
        &self,
        name: &str,
        data: &'a [u8],
        options: &SaveOptions,
        deflater: &mut flate::Deflater,
        deflated: &mut Vec<u8>,
    ) -> Result<Planned<'a>> {
        let crc32 = flate::crc32(data);
        let size = data.len() as u64;
        if options.level == 0 || options.stored.iter().any(|s| s == name) {
            return Ok(Planned::Raw(RawEntry { method: 0, crc32, size, data }));
        }
        let start = deflated.len();
        deflater.deflate_into(data, deflated)?;
        Ok(Planned::Deflated { range: start..deflated.len(), crc32, size })
    }
}

/// The entries a host writes itself during [`Package::save_with`].
pub struct HostEntries<'h> {
    /// The names the host writes (the package's parts under them are not read).
    pub replaces: &'h dyn Fn(&str) -> bool,
    /// Writes one such entry, in archive order, through the writer.
    pub write: &'h mut dyn FnMut(&str, &mut ZipWriter) -> Result<()>,
    /// Bytes to reserve in the archive buffer on top of the planned entries (an estimate of the host's entries).
    pub reserve: u64,
}

/// What [`Package::save`] writes for an entry: compressed bytes held elsewhere (copied raw, or
/// stored), or a range of the save's deflate output.
enum Planned<'a> {
    /// written by the host ([`HostEntries`])
    Host,
    Raw(RawEntry<'a>),
    Deflated {
        range: std::ops::Range<usize>,
        crc32: u32,
        size: u64,
    },
}

/// Which entries have a compressed range that overlaps another entry's (empty ranges never do):
/// one sweep over the ranges sorted by start, clamped to the archive as the reader clamps them.
fn overlapping(entries: &[ZipEntry], len: u64) -> Vec<bool> {
    let range = |e: &ZipEntry| {
        let start = e.data_start.min(len);
        (start, e.data_start.saturating_add(e.compressed_size).min(len).max(start))
    };
    let mut order: Vec<(u64, u64, usize)> =
        entries.iter().enumerate().map(|(i, e)| (range(e), i)).filter(|((s, e), _)| s < e).map(|((s, e), i)| (s, e, i)).collect();
    uo_jsnum::sort::sort_stable_by(&mut order, |a, b| a.cmp(b));
    let mut shared = vec![false; entries.len()];
    // the entry reaching furthest so far, and where it ends
    let mut furthest: Option<(usize, u64)> = None;
    for (start, end, i) in order {
        match furthest {
            Some((j, reach)) if start < reach => {
                for k in [i, j] {
                    if let Some(s) = shared.get_mut(k) {
                        *s = true;
                    }
                }
                if end > reach {
                    furthest = Some((i, end));
                }
            }
            _ => furthest = Some((i, end)),
        }
    }
    shared
}

enum StreamSrc<'a> {
    Held(&'a [u8], usize),
    Inflate { raw: &'a [u8], pos: usize, inf: Box<flate::Inflater>, declared: u64 },
}

/// A part read in pieces ([`Package::stream_part`]).
pub struct PartStream<'a> {
    pkg: &'a Package,
    part: &'a Part,
    src: StreamSrc<'a>,
    cap: u64,
    part_cap: u64,
    produced: u64,
    buf: Vec<u8>,
    finished: bool,
    /// the invalid-UTF-8 check of an XML part, noted on the package at its end
    utf8: Option<Utf8Check>,
}

/// Size of the pieces a [`PartStream`] hands out.
pub const STREAM_CHUNK: usize = 64 * 1024;

impl PartStream<'_> {
    /// The end of the part: its invalid-UTF-8 check noted on the package.
    fn end_text(&mut self) {
        if let Some(c) = self.utf8.take()
            && c.finish(self.pkg.options.utf16_text)
        {
            self.pkg.note_replaced(&self.part.name);
        }
    }

    /// The next piece (at most [`STREAM_CHUNK`] bytes), `None` at the end of the part.
    pub fn next_chunk(&mut self) -> Result<Option<&[u8]>> {
        if self.finished {
            return Ok(None);
        }
        match &mut self.src {
            StreamSrc::Held(b, pos) => {
                let end = (*pos + STREAM_CHUNK).min(b.len());
                let piece = b.get(*pos..end).unwrap_or(&[]);
                *pos = end;
                if piece.is_empty() {
                    self.finished = true;
                    self.pkg.count(self.part, b.len());
                    self.end_text();
                    return Ok(None);
                }
                if let Some(c) = &mut self.utf8 {
                    c.feed(piece);
                }
                Ok(Some(piece))
            }
            StreamSrc::Inflate { raw, pos, inf, declared } => {
                if self.buf.len() < STREAM_CHUNK {
                    self.buf.resize(STREAM_CHUNK, 0);
                }
                let mut filled = 0usize;
                while filled < STREAM_CHUNK && !inf.is_done() && self.produced < *declared {
                    let want = (STREAM_CHUNK - filled).min(usize::try_from(*declared - self.produced).unwrap_or(usize::MAX));
                    let out = self.buf.get_mut(filled..filled + want).unwrap_or(&mut []);
                    let step = inf.inflate(raw.get(*pos..).unwrap_or(&[]), out)?;
                    *pos += step.consumed;
                    filled += step.written;
                    self.produced += step.written as u64;
                    if self.produced > self.cap {
                        return Err(self.pkg.limit_error(&self.part.name, self.part_cap, self.cap));
                    }
                    if step.consumed == 0 && step.written == 0 && !step.done {
                        break;
                    }
                }
                if filled == 0 {
                    self.finished = true;
                    self.pkg.count(self.part, usize::try_from(self.produced).unwrap_or(usize::MAX));
                    self.end_text();
                    return Ok(None);
                }
                let piece = self.buf.get(..filled);
                if let (Some(c), Some(p)) = (&mut self.utf8, piece) {
                    c.feed(p);
                }
                Ok(piece)
            }
        }
    }
}

#[cfg(test)]
mod declared_encoding_tests {
    use super::*;

    fn part(decl: &str, body: &[u8]) -> Vec<u8> {
        let mut v = format!("<?xml version=\"1.0\" encoding=\"{decl}\" standalone=\"yes\"?><a>").into_bytes();
        v.extend_from_slice(body);
        v.extend_from_slice(b"</a>");
        v
    }

    #[test]
    fn windows_1252_and_latin1_decode_as_word_does() {
        let body = [0x63, 0x61, 0x66, 0xE9, 0x20, 0x80, 0x20, 0x9C];
        let t = decode_text(&part("windows-1252", &body), false).into_owned();
        assert!(t.contains("caf\u{e9} \u{20ac} \u{153}"), "{t}");
        let t = decode_text_owned(part("ISO-8859-1", &body), false);
        assert!(t.contains("caf\u{e9} \u{80} \u{9c}"), "{t}");
        // single quotes, other case
        let t = decode_text(b"<?xml version='1.0' encoding='Windows-1252'?><a>\x93x\x94</a>", false).into_owned();
        assert!(t.contains("\u{201c}x\u{201d}"), "{t}");
    }

    #[test]
    fn utf8_bytes_and_other_labels_are_unchanged() {
        // valid UTF-8 under a windows-1252 label: the bytes are UTF-8 (nothing to re-decode)
        let t = decode_text(&part("windows-1252", "caf\u{e9}".as_bytes()), false).into_owned();
        assert!(t.contains("caf\u{e9}"), "{t}");
        let t = decode_text(&part("UTF-8", &[0x63, 0xE9]), false).into_owned();
        assert!(t.contains("c\u{fffd}"), "{t}");
        let t = decode_text(&part("shift_jis", &[0x63, 0xE9]), false).into_owned();
        assert!(t.contains("c\u{fffd}"), "{t}");
        assert_eq!(declared_single_byte(b"<a/>"), None);
        assert_eq!(declared_single_byte(b"<?xml version=\"1.0\"?><a/>"), None);
    }

    /// A zip package (deflated) with the given parts.
    fn zipped(parts: &[(&str, Vec<u8>)]) -> Package {
        let src = Package::from_parts(parts.iter().map(|(n, b)| ((*n).to_owned(), b.clone())), &Limits::DEFAULT, &OpenOptions::default());
        let bytes = src.save(&SaveOptions::default()).unwrap();
        Package::open(&bytes, &Limits::DEFAULT, &OpenOptions::default()).unwrap()
    }

    #[test]
    fn replaced_text_is_reported_by_every_read() {
        let bad = part("UTF-8", &[0x63, 0xE9, 0x64]);
        let good = part("UTF-8", "caf\u{e9}".as_bytes());
        let cp = part("windows-1252", &[0x63, 0xE9]);
        let pkg = zipped(&[
            ("word/document.xml", bad.clone()),
            ("word/styles.xml", good.clone()),
            ("word/settings.xml", cp.clone()),
            ("word/media/image1.png", vec![0xFF, 0xD8, 0xE9]),
            ("xl/worksheets/sheet1.xml", bad.clone()),
            ("word/footer1.xml", bad.clone()),
        ]);
        assert!(pkg.replaced_text_parts().is_empty());
        // xml_part (inflated, not kept), part_text and find_text over the sound parts: nothing noted
        pkg.xml_part("word/styles.xml", &ParseOptions::default()).unwrap();
        pkg.part_text("word/settings.xml").unwrap();
        assert!(pkg.replaced_text_parts().is_empty());
        let doc = pkg.xml_part("word/document.xml", &ParseOptions::default()).unwrap();
        assert!(doc.root().text_content().contains("c\u{fffd}d"));
        assert_eq!(pkg.replaced_text_parts(), ["word/document.xml"]);
        // the same part read again is noted once; part_text of a held part too
        pkg.part_text("word/document.xml").unwrap();
        assert_eq!(pkg.replaced_text_parts(), ["word/document.xml"]);
        // a stream notes its part at the end
        let mut s = pkg.stream_part("xl/worksheets/sheet1.xml").unwrap().unwrap();
        while s.next_chunk().unwrap().is_some() {}
        assert_eq!(pkg.replaced_text_parts(), ["word/document.xml", "xl/worksheets/sheet1.xml"]);
        // a reader that decodes bytes itself
        assert!(!pkg.check_text("word/media/image1.png", &[0x41]));
        assert!(pkg.check_text("x.xml", &bad));
        // the full scan of the Editing API: every XML part, binary parts skipped, read or not
        assert_eq!(pkg.invalid_text_parts().unwrap(), ["word/document.xml", "xl/worksheets/sheet1.xml", "word/footer1.xml"]);
    }

    #[test]
    fn utf8_check_follows_text_needs_replacement_across_pieces() {
        let utf16 = [0xFF, 0xFE, 0x3C, 0x00, 0x00, 0xD8];
        let cases: Vec<Vec<u8>> = vec![
            "<a>caf\u{e9} \u{20ac} \u{1F600}</a>".as_bytes().to_vec(),
            [&[0xEF, 0xBB, 0xBF][..], "<a>\u{e9}</a>".as_bytes()].concat(),
            part("UTF-8", &[0xE9]),
            part("UTF-8", &[0xE2, 0x82]),
            part("UTF-8", &[0xED, 0xA0, 0x80]),
            part("UTF-8", &[0xF0, 0x9F, 0x98]),
            part("windows-1252", &[0x93, 0x94]),
            utf16.to_vec(),
            b"<a>\xC3".to_vec(),
        ];
        for bytes in &cases {
            for utf16 in [false, true] {
                let whole = text_needs_replacement(bytes, utf16);
                for size in 1..=bytes.len() {
                    let mut c = Utf8Check::default();
                    for piece in bytes.chunks(size) {
                        c.feed(piece);
                    }
                    assert_eq!(c.finish(utf16), whole, "{bytes:?} in pieces of {size}, utf16 {utf16}");
                }
            }
        }
        assert!(!text_needs_replacement(&cases[0], false));
        assert!(text_needs_replacement(&cases[2], false));
        assert!(!text_needs_replacement(&cases[6], false));
        assert!(text_needs_replacement(&utf16, false) && !text_needs_replacement(&utf16, true));
        assert!(is_text_part_name("_rels/.rels") && is_text_part_name("word/vmlDrawing1.VML") && !is_text_part_name("word/media/a.png"));
    }
}
