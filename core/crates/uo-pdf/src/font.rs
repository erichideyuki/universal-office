//! `pdf-writer/font.ts`: a TrueType font embedded as Type0/CIDFontType2 with Identity-H (CID =
//! glyph id), the used glyphs recorded for `/W` and the ToUnicode CMap (searchable, copyable text).
//!
//! Past the font's glyphs (`maxp.numGlyphs`) the CIDs are allocated by first use, one allocator for two kinds: a
//! character the font lacks ([`EmbeddedFont::encode`], drawn with `.notdef`) and a shaped glyph whose cluster text is
//! not the one its own CID stands for ([`EmbeddedFont::encode_gid`]); the CIDToGIDMap stream maps each to its glyph.

use std::fmt::Write as _;
use std::sync::Arc;

use rustc_hash::FxHashMap;
use uo_fonts::subset_true_type;
use uo_jsnum::format::Js;
use uo_jsnum::math;
use uo_jsnum::text::is_js_space;

use crate::error::{PdfError, PdfLimits, Result};
use crate::num::{latin1, utf16be_hex_units};
use crate::sink::PdfSink;
use crate::writer::PdfWriter;

/// What the writer needs to know of a TrueType font program: the TS `FontProgram`. The numbers
/// are JS numbers, so a host program that gives a fraction, NaN or a huge value gets what the TS
/// would write.
pub trait FontProgram {
    /// `unitsPerEm` of `head`.
    fn units_per_em(&self) -> f64;
    /// The glyph of a Unicode code point (0 when absent).
    fn glyph_id(&self, code_point: u32) -> u32;
    /// The advance width of a glyph, in font units.
    fn advance_width(&self, glyph_id: u32) -> f64;
    /// The font box in font units (`head.xMin..yMax`); `None` derives one from the ascent and descent.
    fn font_bbox(&self) -> Option<[f64; 4]> {
        None
    }
    /// Ascent in font units; `None` is 0.8 em.
    fn ascender(&self) -> Option<f64> {
        None
    }
    /// Descent in font units (negative); `None` is -0.2 em.
    fn descender(&self) -> Option<f64> {
        None
    }
    /// `post.italicAngle` in degrees; `None` is 0.
    fn italic_angle(&self) -> Option<f64> {
        None
    }
    /// The number of glyphs (`maxp.numGlyphs`): the CIDs from there on are free for the characters the font
    /// lacks ([`EmbeddedFont::encode`]); `None` keeps every missing character on CID 0.
    fn num_glyphs(&self) -> Option<u32> {
        None
    }
}

/// The face of the layout (hhea ascender and descender, no bounding box and no angle: what the
/// TS `fontFor` hands over).
impl FontProgram for uo_fonts::Face {
    fn units_per_em(&self) -> f64 {
        f64::from(self.metrics().units_per_em)
    }

    fn glyph_id(&self, code_point: u32) -> u32 {
        uo_fonts::Face::glyph_id(self, code_point)
    }

    fn advance_width(&self, glyph_id: u32) -> f64 {
        f64::from(uo_fonts::Face::advance_width(self, glyph_id))
    }

    fn ascender(&self) -> Option<f64> {
        Some(f64::from(self.metrics().ascender))
    }

    fn descender(&self) -> Option<f64> {
        Some(f64::from(self.metrics().descender))
    }

    fn num_glyphs(&self) -> Option<u32> {
        Some(u32::from(uo_fonts::Face::num_glyphs(self)))
    }
}

/// The converter's font program (head bounding box, hhea ascent and descent, the `post` angle).
impl FontProgram for uo_fonts::FontProgram {
    fn units_per_em(&self) -> f64 {
        f64::from(uo_fonts::FontProgram::units_per_em(self))
    }

    fn glyph_id(&self, code_point: u32) -> u32 {
        uo_fonts::FontProgram::glyph_id(self, code_point)
    }

    fn advance_width(&self, glyph_id: u32) -> f64 {
        f64::from(uo_fonts::FontProgram::advance_width(self, glyph_id))
    }

    fn font_bbox(&self) -> Option<[f64; 4]> {
        let [a, b, c, d] = uo_fonts::FontProgram::font_bbox(self);
        Some([f64::from(a), f64::from(b), f64::from(c), f64::from(d)])
    }

    fn ascender(&self) -> Option<f64> {
        Some(f64::from(uo_fonts::FontProgram::ascender(self)))
    }

    fn descender(&self) -> Option<f64> {
        Some(f64::from(uo_fonts::FontProgram::descender(self)))
    }

    fn italic_angle(&self) -> Option<f64> {
        Some(uo_fonts::FontProgram::italic_angle(self))
    }

    fn num_glyphs(&self) -> Option<u32> {
        uo_fonts::FontProgram::num_glyphs(self).map(u32::from)
    }
}

/// The CID and advance [`EmbeddedFont::encode`] found for a code point ([`EmbeddedFont::encode_gid`] for a shaped
/// glyph).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Encoded {
    /// the CID to write: the glyph id, or a CID of its own past the font's glyphs — for a character the font lacks
    /// (it draws `.notdef`, see [`EmbeddedFont::encode`]) or for a shaped glyph with another cluster text (it draws
    /// its glyph, see [`EmbeddedFont::encode_gid`])
    pub gid: u32,
    /// the advance in font units
    pub advance_width: f64,
}

/// The longest text of one ToUnicode entry, in UTF-16 units (a `bfchar` destination is at most 512 bytes): a longer
/// cluster keeps the code points that fit.
pub const MAX_CLUSTER_UNITS: usize = 256;

/// The code points of multi-code-point cluster texts one font keeps (4 MiB): past it a new cluster gets no CID of its
/// own (the fallback of [`EmbeddedFont::encode_gid`]).
const MAX_TEXT_ARENA: usize = 1 << 20;

/// No next CID in a chain of [`ExtraCid`].
const NO_CID: u32 = u32::MAX;

/// The text a CID stands for in ToUnicode.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CidText {
    /// no entry: a glyph after the first of a shaped cluster
    Empty,
    /// one code point (the Symbol/Wingdings equivalents apply)
    One(u32),
    /// several code points: `EmbeddedFont::text[start..start + len]`
    Many { start: u32, len: u32 },
}

/// A CID past the font's glyphs (index = CID − `num_glyphs`).
#[derive(Debug, Clone, Copy)]
struct ExtraCid {
    /// the glyph it draws (0 for a missing character)
    gid: u16,
    text: CidText,
    /// the next alias CID of the same glyph ([`NO_CID`] ends the chain; missing characters are not chained)
    next: u32,
}

/// An embedded TrueType font. The document creates it ([`crate::PdfDocument::embed_font`]) and
/// writes its object graph at `build`, with the subset of the glyphs used.
pub struct EmbeddedFont {
    index: u32,
    base_name: Box<str>,
    bytes: Arc<[u8]>,
    program: Box<dyn FontProgram + Send>,
    /// glyph id (= CID) → the first text that used it (for ToUnicode): a code point from [`EmbeddedFont::encode`]
    used: FxHashMap<u32, CidText>,
    /// the characters the font lacks: code point → its own CID (`num_glyphs..next_cid`), drawn with glyph 0
    missing: FxHashMap<u32, u32>,
    /// shaped glyphs with a cluster text of their own: glyph id → the first CID of its chain in `extra`
    aliases: FxHashMap<u32, u32>,
    /// the CIDs past the font's glyphs, in CID order (missing characters and aliases)
    extra: Vec<ExtraCid>,
    /// the code points of the multi-code-point texts
    text: Vec<u32>,
    /// the first CID past the font's glyphs (`maxp.numGlyphs`), when known
    num_glyphs: Option<u32>,
    /// the next free CID past the font's glyphs
    next_cid: u32,
    scale: f64,
}

impl EmbeddedFont {
    pub(crate) fn new(index: u32, base_name: &str, bytes: Arc<[u8]>, program: Box<dyn FontProgram + Send>) -> Self {
        let scale = 1000.0 / program.units_per_em();
        // CID 0 stays .notdef itself; a font without glyphs (or a bogus count) gets no CIDs of its own
        let num_glyphs = program.num_glyphs().filter(|&n| (1..=0xffff).contains(&n));
        EmbeddedFont {
            index,
            base_name: base_name.into(),
            bytes,
            program,
            used: FxHashMap::default(),
            missing: FxHashMap::default(),
            aliases: FxHashMap::default(),
            extra: Vec::new(),
            text: Vec::new(),
            num_glyphs,
            next_cid: num_glyphs.unwrap_or(0),
            scale,
        }
    }

    /// The resource name in the content stream, `F<index>`.
    pub fn resource_name(&self) -> String {
        format!("F{}", self.index)
    }

    pub fn index(&self) -> u32 {
        self.index
    }

    /// The CIDs recorded so far (the ones `/W` will list): the glyphs used, plus one per missing character and one per
    /// alias of a shaped glyph.
    pub fn used_glyphs(&self) -> usize {
        self.used.len() + self.extra.len()
    }

    /// Maps a code point to its glyph and advance and records the use. Identity-H has 2 bytes per
    /// glyph: an id outside 0..=0xFFFF (an invalid font or cmap) becomes `.notdef`.
    ///
    /// A character the font lacks (glyph 0) gets a CID of its own past the font's glyphs, which the CIDToGIDMap
    /// sends to `.notdef`: the page draws the same missing glyph, and ToUnicode keeps each character, so the copied
    /// text is not the first missing character repeated (the frozen TS's one entry for glyph 0). Without the glyph
    /// count, once the 0xFFFF CIDs run out, or for a code point past U+10FFFF, the character stays on CID 0. A glyph
    /// id the cmap gives past the glyph count (a broken font) is `.notdef` too: its CID would be one of the CIDs past
    /// the glyphs.
    pub fn encode(&mut self, code_point: u32) -> Encoded {
        let g0 = self.program.glyph_id(code_point);
        let gid = if g0 <= 0xffff && self.num_glyphs.is_none_or(|n| g0 < n) { g0 } else { 0 };
        if gid == 0
            && let Some(cid) = self.missing_cid(code_point)
        {
            return Encoded { gid: cid, advance_width: self.program.advance_width(0) };
        }
        self.used.entry(gid).or_insert(CidText::One(code_point));
        Encoded { gid, advance_width: self.program.advance_width(gid) }
    }

    /// Records a SHAPED glyph (a glyph id from the shaper, not from the cmap) and returns the CID to write: Word's PDF
    /// model (measured, `uo-fonts-shape.md` "Feasibility probes") — a CID per distinct (glyph, cluster text), the
    /// cluster's whole text on the CID of its FIRST glyph (a ligature is one CID with several code points), no entry for
    /// the following glyphs of the cluster (pass an empty `cluster` for them).
    ///
    /// - The pair a CID = glyph id already stands for (one code point the cmap maps to this glyph, recorded first by
    ///   [`EmbeddedFont::encode`] or here) reuses that CID, so unshaped text and shaped text with plain glyphs write
    ///   the same bytes.
    /// - Any other pair gets a CID of its own past the font's glyphs (allocated on first use, the same allocator as the
    ///   missing characters), which the CIDToGIDMap stream sends to the glyph.
    /// - A glyph id past 0xFFFF or the glyph count is `.notdef`: a single code point takes the missing-character CID of
    ///   [`EmbeddedFont::encode`]; any other text its own CID drawing `.notdef`.
    /// - The text: code points past U+10FFFF and surrogates become U+FFFD; at most [`MAX_CLUSTER_UNITS`] UTF-16 units
    ///   (whole code points).
    /// - Without the glyph count, once the CIDs past it reach 0xFFFF or the text store is full, the glyph keeps CID =
    ///   glyph id, which ToUnicode maps to the first text that used it.
    pub fn encode_gid(&mut self, gid: u32, cluster: &[u32]) -> Encoded {
        let g = if gid > 0xffff || self.num_glyphs.is_some_and(|n| gid >= n) { 0 } else { gid };
        let text = cluster.get(..cluster_len(cluster)).unwrap_or_default();
        let advance_width = self.program.advance_width(g);
        Encoded { gid: self.shaped_cid(g, text), advance_width }
    }

    /// The CID of a shaped glyph `g` (valid or 0) with its (capped) cluster text.
    fn shaped_cid(&mut self, g: u32, text: &[u32]) -> u32 {
        if let &[cp] = text {
            let cp = sanitize(cp);
            if g == 0 {
                if let Some(cid) = self.missing_cid(cp) {
                    return cid;
                }
            } else if self.program.glyph_id(cp) == g && self.used.get(&g).is_none_or(|&t| t == CidText::One(cp)) {
                self.used.insert(g, CidText::One(cp));
                return g;
            }
        }
        let base = self.num_glyphs.unwrap_or(0);
        let head = self.aliases.get(&g).copied().unwrap_or(NO_CID);
        let mut cid = head;
        while let Some(e) = cid.checked_sub(base).and_then(|i| self.extra.get(i as usize)) {
            if self.text_eq(e.text, text) {
                return cid;
            }
            cid = e.next;
        }
        if self.has_free_cid()
            && let Some(t) = self.store_text(text)
            && let Some(cid) = self.alloc_cid(g, t, head)
        {
            self.aliases.insert(g, cid);
            return cid;
        }
        // no CID of its own: CID = glyph id, whose text is the first one recorded
        if !self.used.contains_key(&g) {
            let t = self.store_text(text).unwrap_or_else(|| text.first().map_or(CidText::Empty, |&c| CidText::One(sanitize(c))));
            self.used.insert(g, t);
        }
        g
    }

    /// Whether a CID past the glyphs is still free.
    fn has_free_cid(&self) -> bool {
        self.num_glyphs.is_some() && self.next_cid <= 0xffff
    }

    /// The next CID past the glyphs for glyph `gid` (`None` without the glyph count or past 0xFFFF).
    fn alloc_cid(&mut self, gid: u32, text: CidText, next: u32) -> Option<u32> {
        if !self.has_free_cid() {
            return None;
        }
        let cid = self.next_cid;
        self.next_cid += 1;
        self.extra.push(ExtraCid { gid: u16::try_from(gid).unwrap_or(0), text, next });
        Some(cid)
    }

    /// A cluster text as a [`CidText`] (sanitized); `None` when the text store is full.
    fn store_text(&mut self, text: &[u32]) -> Option<CidText> {
        match *text {
            [] => Some(CidText::Empty),
            [cp] => Some(CidText::One(sanitize(cp))),
            _ => {
                if self.text.len() + text.len() > MAX_TEXT_ARENA {
                    return None;
                }
                let start = u32::try_from(self.text.len()).ok()?;
                let len = u32::try_from(text.len()).ok()?;
                self.text.extend(text.iter().map(|&c| sanitize(c)));
                Some(CidText::Many { start, len })
            }
        }
    }

    /// The code points of a [`CidText::Many`] (empty for the other kinds).
    fn many(&self, start: u32, len: u32) -> &[u32] {
        self.text.get(start as usize..start as usize + len as usize).unwrap_or_default()
    }

    /// Whether a recorded text is the (unsanitized) cluster `q`.
    fn text_eq(&self, t: CidText, q: &[u32]) -> bool {
        match t {
            CidText::Empty => q.is_empty(),
            CidText::One(c) => matches!(q, &[x] if sanitize(x) == c),
            CidText::Many { start, len } => {
                let s = self.many(start, len);
                s.len() == q.len() && s.iter().zip(q).all(|(&a, &b)| a == sanitize(b))
            }
        }
    }

    /// The own CID of a missing character (allocated on first use).
    fn missing_cid(&mut self, code_point: u32) -> Option<u32> {
        self.num_glyphs?;
        if code_point > 0x10ffff {
            return None;
        }
        if let Some(&cid) = self.missing.get(&code_point) {
            return Some(cid);
        }
        let cid = self.alloc_cid(0, CidText::One(code_point), NO_CID)?;
        self.missing.insert(code_point, cid);
        Some(cid)
    }

    /// The glyph a CID draws: a missing character's CID draws `.notdef`, an alias its glyph.
    fn glyph_of(&self, cid: u32) -> u32 {
        match self.num_glyphs {
            Some(n) if cid >= n => self.extra.get((cid - n) as usize).map_or(cid, |e| u32::from(e.gid)),
            _ => cid,
        }
    }

    /// The advance of a CID's glyph in thousandths of an em (the text space of the PDF), as a JS number.
    pub fn width_thousandths(&self, gid: u32) -> f64 {
        math::round(self.program.advance_width(self.glyph_of(gid)) * self.scale)
    }

    /// `BaseFont` cannot hold spaces: only `[A-Za-z0-9+-]` is kept.
    fn ps_name(&self) -> String {
        self.base_name.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '+' || *c == '-').collect()
    }

    /// The Symbol/Wingdings equivalents the Word writes in ToUnicode, by the font name
    /// (`replace(/^[A-Z]{6}\+/, '')`, `replace(/[\s,]+/g, '')`, then `/^Symbol(?:MT)?(?:-|$)/i` or
    /// `/^Wingdings(?:-|$)/i`; the `i` flag folds ASCII only).
    fn symbol_table(&self) -> Option<&'static [(u32, u32)]> {
        let name = &*self.base_name;
        let b = name.as_bytes();
        let untagged = match (b.get(..6), b.get(6)) {
            (Some(tag), Some(b'+')) if tag.iter().all(u8::is_ascii_uppercase) => name.get(7..)?,
            _ => name,
        };
        let squeezed: String = untagged.chars().filter(|&c| !is_js_space(c) && c != ',').collect();
        let ends = |s: &str| s.is_empty() || s.starts_with('-');
        if let Some(rest) = strip_prefix_ignore_ascii_case(&squeezed, "symbol") {
            let after_mt = strip_prefix_ignore_ascii_case(rest, "mt");
            if ends(rest) || after_mt.is_some_and(ends) {
                return Some(WORD_SYMBOL_UNICODE);
            }
        }
        if let Some(rest) = strip_prefix_ignore_ascii_case(&squeezed, "wingdings")
            && ends(rest)
        {
            return Some(WORD_WINGDINGS_UNICODE);
        }
        // the open stand-ins of the two (uo-fonts "Symbol font substitutes": Countersign for Symbol, Shearwater for
        // Wingdings — not Shearwater 2/3) draw the same codes: the text copied is what Word's PDF has with the font
        if strip_prefix_ignore_ascii_case(&squeezed, "countersign").is_some_and(ends) {
            return Some(WORD_SYMBOL_UNICODE);
        }
        if strip_prefix_ignore_ascii_case(&squeezed, "shearwater").is_some_and(ends) {
            return Some(WORD_WINGDINGS_UNICODE);
        }
        None
    }

    /// Writes the object graph of the font (FontFile2 with the subset of the used glyphs, the
    /// descriptor, the CIDFont, ToUnicode, the Type0 font) and returns the Type0 object number.
    pub(crate) fn write<S: PdfSink>(&self, w: &mut PdfWriter<S>, limits: &PdfLimits) -> Result<u32> {
        let name = self.ps_name();
        let um = self.program.units_per_em();
        let asc = math::round(self.program.ascender().unwrap_or(um * 0.8) * self.scale);
        let desc = math::round(self.program.descender().unwrap_or(-um * 0.2) * self.scale);
        let bbox = match self.program.font_bbox() {
            Some(b) => b.map(|v| math::round(v * self.scale)),
            None => [-200.0, desc, 1200.0, asc],
        };
        let italic = self.program.italic_angle().unwrap_or(0.0);
        // 32 = non-symbolic (Latin text), bit 7 (64) when italic
        let flags: u32 = 32 | if italic != 0.0 { 64 } else { 0 };

        // FontFile2: the TrueType program with only the used glyphs (tens of KB instead of ~1 MB);
        // /Length1 is the uncompressed length of the subset
        let mut gids: Vec<u32> = self.used.keys().copied().collect();
        gids.sort_unstable();
        // the CIDs past the glyphs (so after them) draw .notdef (a missing character), which the subset keeps, or the
        // glyph of an alias, which the subset gets too
        let base = self.num_glyphs.unwrap_or(0);
        let extra_cids = || (base..self.next_cid).zip(self.extra.iter());
        let subset =
            subset_true_type(&self.bytes, gids.iter().copied().chain(self.extra.iter().map(|e| u32::from(e.gid))), false, &limits.font);
        let mut dict = String::new();
        let _ = write!(dict, "/Length1 {}", subset.len());
        let font_file = w.add_stream(&dict, &subset, true)?;
        drop(subset);

        dict.clear();
        let _ = write!(
            dict,
            "<< /Type /FontDescriptor /FontName /{name} /Flags {flags} /FontBBox [{} {} {} {}] /ItalicAngle {} \
             /Ascent {} /Descent {} /CapHeight {} /StemV 80 /FontFile2 {font_file} 0 R >>",
            Js(bbox[0]),
            Js(bbox[1]),
            Js(bbox[2]),
            Js(bbox[3]),
            Js(italic),
            Js(asc),
            Js(desc),
            Js(asc),
        );
        let descriptor = w.add_dict(&dict)?;

        // /W: the width of each used glyph in thousandths of an em
        dict.clear();
        let _ = write!(
            dict,
            "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /{name} \
             /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> \
             /FontDescriptor {descriptor} 0 R /CIDToGIDMap {} /DW 1000 /W [",
            match self.cid_to_gid_map() {
                // CID = glyph id, except the missing characters' CIDs (→ 0)
                Some(map) => format!("{} 0 R", w.add_stream("", &map, true)?),
                None => "/Identity".to_owned(),
            }
        );
        for (i, cid) in gids.iter().copied().chain(extra_cids().map(|(cid, _)| cid)).enumerate() {
            if i > 0 {
                dict.push(' ');
            }
            let _ = write!(dict, "{cid} [{}]", Js(self.width_thousandths(cid)));
        }
        dict.push_str("] >>");
        let cid_font = w.add_dict(&dict)?;

        // the CIDs with a text (a glyph after the first of a shaped cluster has none)
        let cids: Vec<(u32, CidText)> = gids
            .iter()
            .map(|&gid| (gid, self.used.get(&gid).copied().unwrap_or(CidText::One(0))))
            .chain(extra_cids().map(|(cid, e)| (cid, e.text)))
            .filter(|&(_, t)| t != CidText::Empty)
            .collect();
        let to_unicode = self.build_to_unicode(&cids)?;
        let to_unicode = w.add_stream("", &to_unicode, true)?;

        dict.clear();
        let _ = write!(
            dict,
            "<< /Type /Font /Subtype /Type0 /BaseFont /{name} /Encoding /Identity-H \
             /DescendantFonts [{cid_font} 0 R] /ToUnicode {to_unicode} 0 R >>"
        );
        w.add_dict(&dict)
    }

    /// The CIDToGIDMap stream when some CID past the font's glyphs exists (two bytes per CID, big endian: CID = glyph
    /// id below the font's glyph count, past it 0 for a missing character and the glyph of an alias); `None` is
    /// `/Identity`.
    fn cid_to_gid_map(&self) -> Option<Vec<u8>> {
        if self.extra.is_empty() {
            return None;
        }
        let mut map = Vec::with_capacity(self.next_cid as usize * 2);
        for cid in 0..self.next_cid {
            let gid = u16::try_from(self.glyph_of(cid)).unwrap_or(0);
            map.extend_from_slice(&gid.to_be_bytes());
        }
        Some(map)
    }

    /// The ToUnicode CMap: each CID used with a text (a glyph id, a missing character's own CID, an alias) to its code
    /// point(s), in chunks of 100.
    fn build_to_unicode(&self, cids: &[(u32, CidText)]) -> Result<Vec<u8>> {
        let mut b = Vec::new();
        latin1(
            &mut b,
            "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n\
             /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n\
             /CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n\
             1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n",
        );
        let table = self.symbol_table();
        let mut line = String::new();
        for chunk in cids.chunks(100) {
            line.clear();
            let _ = writeln!(line, "{} beginbfchar", chunk.len());
            for &(gid, text) in chunk {
                let cp0 = match text {
                    CidText::One(cp) => cp,
                    // a shaped cluster: every code point (sanitized when recorded), the symbol tables do not apply
                    CidText::Many { start, len } => {
                        let units = self.many(start, len).iter().flat_map(|&cp| utf16_units(cp)).flatten();
                        let _ = writeln!(line, "<{gid:04x}> <{}>", utf16be_hex_units(units));
                        continue;
                    }
                    CidText::Empty => continue,
                };
                // symbol font (private area F020-F0FF): the Word writes the Unicode equivalent of
                // some codes only (the bullet, the minus, the arrows...); the rest keep the private code
                let sym = table.filter(|_| (0xf020..=0xf0ff).contains(&cp0)).and_then(|t| lookup(t, cp0 - 0xf000));
                let cp = sym.unwrap_or(cp0);
                let hex = if let Ok(unit) = u16::try_from(cp) {
                    utf16be_hex_units([unit])
                } else if cp <= 0x10ffff {
                    let v = cp - 0x10000;
                    utf16be_hex_units([0xd800 + (v >> 10) as u16, 0xdc00 + (v & 0x3ff) as u16])
                } else {
                    // String.fromCodePoint throws a RangeError
                    return Err(PdfError::Invalid("code point past U+10FFFF in a ToUnicode map"));
                };
                let _ = writeln!(line, "<{gid:04x}> <{hex}>");
            }
            line.push_str("endbfchar\n");
            latin1(&mut b, &line);
        }
        latin1(&mut b, "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n");
        Ok(b)
    }
}

/// A cluster code point as ToUnicode writes it: past U+10FFFF and the surrogates become U+FFFD.
fn sanitize(cp: u32) -> u32 {
    if cp > 0x10ffff || (0xd800..=0xdfff).contains(&cp) { 0xfffd } else { cp }
}

/// The UTF-16 units of a sanitized code point (one or a surrogate pair).
fn utf16_units(cp: u32) -> [Option<u16>; 2] {
    match u16::try_from(cp) {
        Ok(u) => [Some(u), None],
        Err(_) => {
            let v = cp.saturating_sub(0x10000);
            [Some(0xd800 | ((v >> 10) & 0x3ff) as u16), Some(0xdc00 | (v & 0x3ff) as u16)]
        }
    }
}

/// How many code points of a cluster fit in [`MAX_CLUSTER_UNITS`] UTF-16 units.
fn cluster_len(cluster: &[u32]) -> usize {
    let mut units = 0;
    for (i, &cp) in cluster.iter().enumerate() {
        units += if sanitize(cp) > 0xffff { 2 } else { 1 };
        if units > MAX_CLUSTER_UNITS {
            return i;
        }
    }
    cluster.len()
}

fn lookup(table: &[(u32, u32)], key: u32) -> Option<u32> {
    table.iter().find(|(k, _)| *k == key).map(|(_, v)| *v)
}

fn strip_prefix_ignore_ascii_case<'a>(s: &'a str, prefix: &str) -> Option<&'a str> {
    let head = s.get(..prefix.len())?;
    if head.eq_ignore_ascii_case(prefix) { s.get(prefix.len()..) } else { None }
}

/// Codes of the Symbol font (0x20-0xFF) that the Word writes as Unicode in the ToUnicode of its
/// PDFs (measured: the 224 codes through w:sym); the others, Greek letters included, keep the
/// private code F0xx.
const WORD_SYMBOL_UNICODE: &[(u32, u32)] = &[
    (0x28, 0x28),
    (0x29, 0x29),
    (0x2b, 0x2b),
    (0x2d, 0x2212),
    (0x3d, 0x3d),
    (0x5e, 0x22a5),
    (0xae, 0x2192),
    (0xb7, 0x2022),
    (0xbe, 0x23af),
    (0xd3, 0xa9),
    (0xe3, 0xa9),
];

/// The same for Wingdings (Wingdings 2/3 and Webdings: none, everything stays in the private code).
const WORD_WINGDINGS_UNICODE: &[(u32, u32)] = &[
    (0x4a, 0x263a),
    (0x6c, 0x26ab),
    (0x6e, 0x25fc),
    (0x71, 0x2751),
    (0x73, 0x2b27),
    (0x74, 0x29eb),
    (0x75, 0x25c6),
    (0x76, 0x2756),
    (0xa7, 0x25aa),
    (0xd8, 0x27a2),
    (0xe0, 0x2192),
    (0xe8, 0x2794),
    (0xfc, 0x2713),
];
