//! The fonts of the Word documents: the repository's open files, each answering for the Microsoft family it is a metric
//! twin of. Any other family is missing, as on a server, so a name Word did not have either goes through its substitution
//! chain. The list is the one in git: other files in the same folders (`npm run fonts:sync`) are never read.

use std::collections::BTreeSet;
use std::path::Path;
use std::sync::Arc;

use uo_fonts::FontLimits;
use uo_fonts::registry::{AnswerParts, CachedFace, FaceCache, FontAnswer, FontBudget, FontProfile, FontProvider};
use uo_jsnum::math as jm;

const TEXT: &str = "shared/fonts/files";
const SANS: &str = "site/assets/fonts";

/// Folder, file stem, whether it has the four variants, the family it answers.
const FILES: [(&str, &str, bool, &str); 15] = [
    (TEXT, "carlito", true, "calibri"),
    (TEXT, "carlito", true, "carlito"),
    (TEXT, "caladea", true, "cambria"),
    (TEXT, "caladea", true, "caladea"),
    (SANS, "liberationsans", true, "arial"),
    (SANS, "liberationsans", true, "liberation sans"),
    (TEXT, "liberationserif", true, "times new roman"),
    (TEXT, "liberationserif", true, "liberation serif"),
    (TEXT, "liberationmono", true, "courier new"),
    (TEXT, "liberationmono", true, "liberation mono"),
    (TEXT, "countersign", false, "symbol"),
    (TEXT, "shearwater", false, "wingdings"),
    (TEXT, "shearwater2", false, "wingdings 2"),
    (TEXT, "shearwater3", false, "wingdings 3"),
    (TEXT, "skein", false, "webdings"),
];

/// The numbers of the Microsoft fonts that the twins do not share, in the order of the faces: average width, strikeout size
/// and position (OS/2), underline position and thickness (post), in units of the twin. Word draws the underlines and
/// compresses the lines by them (numbers only, as `uo_fonts::catalog::office_metrics`).
const NUMBERS: [(&str, [[i16; 5]; 4]); 5] = [
    ("calibri", [[1067, 134, 512, -232, 134], [1098, 186, 512, -232, 134], [1067, 134, 512, -232, 134], [1099, 186, 512, -232, 134]]),
    ("cambria", [[615, 50, 249, -61, 57], [600, 50, 249, -51, 76], [542, 50, 249, -61, 57], [585, 50, 249, -51, 76]]),
    ("arial", [[904, 102, 530, -217, 150], [980, 102, 530, -217, 215], [904, 102, 530, -217, 150], [980, 102, 530, -217, 215]]),
    ("times new roman", [[821, 102, 530, -223, 100], [874, 102, 530, -223, 195], [823, 102, 530, -223, 100], [844, 102, 530, -223, 195]]),
    ("courier new", [[1229, 102, 530, -477, 84], [1229, 102, 530, -477, 205], [1229, 102, 530, -477, 84], [1229, 102, 530, -477, 205]]),
];

/// Writes [`NUMBERS`] into the font file.
fn with_numbers(mut font: Vec<u8>, n: &[i16; 5]) -> Vec<u8> {
    let table = |font: &[u8], tag: &[u8; 4]| {
        let record = font.get(12..)?.as_chunks::<16>().0.iter().take(64).find(|r| r.starts_with(tag))?;
        usize::try_from(u32::from_be_bytes(record.get(8..12)?.try_into().ok()?)).ok()
    };
    let (os2, post) = (table(&font, b"OS/2").expect("OS/2"), table(&font, b"post").expect("post"));
    for (at, v) in [(os2 + 2, n[0]), (os2 + 26, n[1]), (os2 + 28, n[2]), (post + 8, n[3]), (post + 10, n[4])] {
        font[at..at + 2].copy_from_slice(&v.to_be_bytes());
    }
    font
}

/// `FAMILY<TAB>FACE<TAB>…`: of the characters whose ink ends elsewhere in the twin, the character and the right end of its
/// ink in the Microsoft font (1/1000 em, more than 1 from the twin's). The end of a line of Word's PDF is the ink of its
/// last character. Numbers only, as [`NUMBERS`].
const INK: &str = include_str!("ink.txt");

/// The right end of the ink of a character in the Microsoft font `family`, in ems (none: the twin's is the same).
pub fn ink_end(family: &str, bold: bool, italic: bool, cp: u32) -> Option<f64> {
    type Ends = std::collections::HashMap<(&'static str, usize, char), f64>;
    static ENDS: std::sync::OnceLock<Ends> = std::sync::OnceLock::new();
    let ends = ENDS.get_or_init(|| {
        let mut all = Ends::new();
        for l in INK.lines() {
            let [family, face, list] = l.split('\t').collect::<Vec<_>>()[..] else { panic!("ink.txt: \"{l}\"") };
            let face: usize = face.parse().expect("ink.txt: the face");
            for x in list.split(' ') {
                let mut c = x.chars();
                let ch = c.next().expect("ink.txt: a character");
                all.insert((family, face, ch), c.as_str().parse::<f64>().expect("ink.txt: an end") / 1000.0);
            }
        }
        all
    });
    let name = uo_jsnum::text::to_lowercase(family);
    let name = NUMBERS.iter().find(|n| n.0 == name)?.0;
    ends.get(&(name, usize::from(bold) + 2 * usize::from(italic), char::from_u32(cp)?)).copied()
}

/// Whether `family` is one of Office's symbol fonts: Word's PDF has their private-use codes, a stand-in may have others.
pub fn is_symbol(family: &str) -> bool {
    let f = uo_jsnum::text::to_lowercase(family);
    FILES.iter().any(|(_, _, variants, name)| !variants && *name == f)
}

struct Family {
    name: &'static str,
    symbol: bool,
    /// regular, bold, italic, bold italic (only the first of a symbol font)
    faces: Vec<CachedFace>,
}

pub struct TwinFonts(Vec<Family>);

impl TwinFonts {
    pub fn at(repo: &Path) -> TwinFonts {
        let cache = FaceCache::new(FontBudget::of(FontProfile::Desktop), FontLimits::default());
        let load = |dir: &str, stem: &str, name: &str, i: usize| {
            let path = repo.join(dir).join(format!("{stem}-{}.ttf", ["regular", "bold", "italic", "bolditalic"][i]));
            let mut bytes = std::fs::read(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
            if let Some((_, faces)) = NUMBERS.iter().find(|n| n.0 == name) {
                bytes = with_numbers(bytes, &faces[i]);
            }
            cache.get_or_parse(Arc::from(bytes)).unwrap_or_else(|e| panic!("{}: {e:?}", path.display()))
        };
        let family = |&(dir, stem, variants, name): &(&str, &str, bool, &'static str)| Family {
            name,
            symbol: !variants,
            faces: (0..if variants { 4 } else { 1 }).map(|i| load(dir, stem, name, i)).collect(),
        };
        TwinFonts(FILES.iter().map(family).collect())
    }

    fn answer(&self, family: &str, bold: bool, italic: bool) -> Option<Arc<FontAnswer>> {
        let name = uo_jsnum::text::to_lowercase(family);
        let f = self.0.iter().find(|f| f.name == name)?;
        let at = if f.symbol { 0 } else { usize::from(bold) + 2 * usize::from(italic) };
        Some(FontAnswer::new(AnswerParts {
            key: format!("{name}|{at}"),
            family: family.to_owned(),
            face: f.faces.get(at)?.clone(),
            bold,
            italic,
            synth_bold: bold && f.symbol,
            synth_italic: italic && f.symbol,
            stand_in: f.symbol,
            advances: None,
            ticket: None,
        }))
    }

    /// A provider for one document: the same request is the same answer.
    pub fn provider(self: &Arc<Self>) -> Arc<dyn FontProvider> {
        Arc::new(Provider { fonts: Arc::clone(self), asked: std::sync::Mutex::default() })
    }
}

/// The styles in the full names of the fonts, in Portuguese and in English, in the order of the faces.
const STYLES: [[&str; 4]; 2] = [["", " negrito", " itálico", " negrito itálico"], ["", " bold", " italic", " bold italic"]];

/// The styles that follow the name of a family of Microsoft's in a full name: Portuguese (the only language Word's answers
/// were taken in), "Arial Negrito", except in the fonts that have only English names, "Calibri Bold". ("Verdana Bold" is no
/// font of a Portuguese Word, which draws it with the regular one.)
fn styles(family: &str, ui_lcid: u16) -> [&'static str; 4] {
    const PT: u16 = 0x0416;
    let english = matches!(family, "calibri" | "cambria" | "candara" | "consolas" | "constantia" | "corbel");
    STYLES[usize::from(ui_lcid != PT || english)]
}

type Asked = std::collections::HashMap<(String, bool, bool), Option<Arc<FontAnswer>>>;

struct Provider {
    fonts: Arc<TwinFonts>,
    asked: std::sync::Mutex<Asked>,
}

impl FontProvider for Provider {
    fn full_name_face(&self, name: &str, ui_lcid: u16) -> Option<(String, bool, bool)> {
        let name = uo_jsnum::text::to_lowercase(uo_jsnum::text::trim(name));
        NUMBERS.iter().find_map(|(family, _)| {
            let i = styles(family, ui_lcid).iter().position(|s| name.strip_prefix(family) == Some(s))?;
            Some(((*family).to_owned(), i & 1 == 1, i & 2 == 2))
        })
    }

    fn face(&self, family: &str, bold: bool, italic: bool) -> Option<Arc<FontAnswer>> {
        let key = (uo_jsnum::text::to_lowercase(family), bold, italic);
        self.asked.lock().ok()?.entry(key).or_insert_with(|| self.fonts.answer(family, bold, italic)).clone()
    }
}

/// The twins, with the families of `missing` (no open font has their widths) as a twin with the widths times `wide` and
/// the heights times `high`: what two of these layouts agree on does not come from the font. `chars`: the characters of the
/// document, which Word's font had; one that the twin does not have gets the glyph of the x.
pub fn scaled(
    fonts: &Arc<TwinFonts>,
    missing: &str,
    chars: &BTreeSet<char>,
    [wide, high]: [f64; 2],
) -> Result<Arc<dyn FontProvider>, String> {
    let cache = FaceCache::shared();
    // (with what a formula makes of its letters, and the forms of the Arabic ones)
    let chars: BTreeSet<u32> =
        (0x20..0x180).chain(0x1d400..0x1d800).chain(0xfb50..0xff00).chain(chars.iter().copied().map(u32::from)).collect();
    let mut families = std::collections::HashMap::new();
    for family in missing.split(',').map(uo_jsnum::text::trim) {
        let mut faces = Vec::new();
        for i in 0..4 {
            let of = |family: &str| fonts.answer(family, i & 1 == 1, i & 2 == 2);
            let base = of(family).or_else(|| of("Arial")).ok_or("no base font")?;
            let x = base.face().glyph_id(u32::from('x'));
            let glyph = |c: u32| match base.face().glyph_id(c) {
                0 => x,
                g => g,
            };
            let map: Vec<(u32, u32)> = chars.iter().map(|&c| (c, glyph(c))).collect();
            let bytes = stand_in(base.bytes(), &map, None, None).and_then(|b| with_scale(b, wide, high));
            let bytes = bytes.ok_or("a base font without metrics")?;
            faces.push(cache.get_or_parse(Arc::from(bytes)).map_err(|e| format!("{family}: {e:?}"))?);
        }
        families.insert(uo_jsnum::text::to_lowercase(family), (family.to_owned(), faces));
    }
    Ok(Arc::new(Named {
        families,
        synth: false,
        size: format!("|{wide}x{high}"),
        twins: fonts.provider(),
        asked: std::sync::Mutex::default(),
    }))
}

/// The advances times `wide`, the ascents, descents and gaps times `high`.
fn with_scale(mut font: Vec<u8>, wide: f64, high: f64) -> Option<Vec<u8>> {
    let table = |font: &[u8], tag: &[u8; 4]| {
        let record = font.get(12..)?.as_chunks::<16>().0.iter().take(64).find(|r| r.starts_with(tag))?;
        usize::try_from(u32::from_be_bytes(record.get(8..12)?.try_into().ok()?)).ok()
    };
    let (hhea, os2, hmtx) = (table(&font, b"hhea")?, table(&font, b"OS/2")?, table(&font, b"hmtx")?);
    let count = usize::from(u16::from_be_bytes(font.get(hhea + 34..hhea + 36)?.try_into().ok()?));
    let high = [hhea + 4, hhea + 6, hhea + 8, os2 + 68, os2 + 70, os2 + 72, os2 + 74, os2 + 76].map(|at| (at, high));
    for (at, by) in high.into_iter().chain((0..count).map(|k| (hmtx + 4 * k, wide))) {
        let v = i16::from_be_bytes(font.get(at..at + 2)?.try_into().ok()?);
        font.get_mut(at..at + 2)?.copy_from_slice(&(jm::round(f64::from(v) * by) as i16).to_be_bytes());
    }
    Some(font)
}

/// The twins and, before them, stand-ins for every family of a `!covers` record: `FAMILY<TAB>PANOSE<TAB>CHARACTERS`, the
/// characters of the samples that the font of that name on Word's machine has. A stand-in maps those and no other to one
/// glyph and has the vertical metrics of the font it is named after, so the layout chooses among them as Word chose
/// among its fonts.
pub fn covering(fonts: &Arc<TwinFonts>, record: &str) -> Result<Arc<dyn FontProvider>, String> {
    let cache = FaceCache::shared();
    let mut families = std::collections::HashMap::new();
    for l in record.lines() {
        let [family, panose, chars] = l.split('\t').collect::<Vec<_>>()[..] else { return Err(format!("!covers: \"{l}\"")) };
        let twin = fonts.answer(family, false, false);
        let base = twin.clone().or_else(|| fonts.answer("Carlito", false, false)).ok_or("no base font")?;
        let name = uo_jsnum::text::to_lowercase(family);
        let metrics = uo_fonts::catalog::office_metrics::office_vertical(&name).filter(|_| twin.is_none());
        let x = base.face().glyph_id(u32::from('x'));
        let map: Vec<(u32, u32)> = chars.chars().map(u32::from).collect::<BTreeSet<u32>>().into_iter().map(|c| (c, x)).collect();
        let bytes = stand_in(base.bytes(), &map, Some(panose), metrics).ok_or("!covers: no font")?;
        let face = cache.get_or_parse(Arc::from(bytes)).map_err(|e| format!("{family}: {e:?}"))?;
        families.insert(name, (family.to_owned(), vec![face; 4]));
    }
    Ok(Arc::new(Named { families, synth: true, size: String::new(), twins: fonts.provider(), asked: std::sync::Mutex::default() }))
}

/// Faces for some families, before the twins.
struct Named {
    /// regular, bold, italic, bold italic
    families: std::collections::HashMap<String, (String, Vec<CachedFace>)>,
    /// whether the bold and the italic are made from the regular
    synth: bool,
    /// of the scaled ones, in their keys
    size: String,
    twins: Arc<dyn FontProvider>,
    asked: std::sync::Mutex<Asked>,
}

impl FontProvider for Named {
    fn full_name_face(&self, name: &str, ui_lcid: u16) -> Option<(String, bool, bool)> {
        let lower = uo_jsnum::text::to_lowercase(uo_jsnum::text::trim(name));
        let of = |family: &String| {
            let i = styles(family, ui_lcid).iter().position(|s| lower.strip_prefix(family.as_str()) == Some(s))?;
            Some((family.clone(), i & 1 == 1, i & 2 == 2))
        };
        let own = self.families.keys().find_map(of);
        own.or_else(|| self.twins.full_name_face(name, ui_lcid))
    }

    fn face(&self, family: &str, bold: bool, italic: bool) -> Option<Arc<FontAnswer>> {
        let name = uo_jsnum::text::to_lowercase(family);
        let Some((family, faces)) = self.families.get(&name) else { return self.twins.face(family, bold, italic) };
        let answer = || {
            Some(FontAnswer::new(AnswerParts {
                // (the engine keeps the shaped words by it)
                key: format!("{name}|{}{}{}", u8::from(bold), u8::from(italic), self.size),
                family: family.clone(),
                face: faces.get(usize::from(bold) + 2 * usize::from(italic))?.clone(),
                bold,
                italic,
                synth_bold: bold && self.synth,
                synth_italic: italic && self.synth,
                stand_in: false,
                advances: None,
                ticket: None,
            }))
        };
        self.asked.lock().ok()?.entry((name.clone(), bold, italic)).or_insert_with(answer).clone()
    }
}

/// `base` with only the characters of `map` (in order, each with its glyph), no layout tables, and the PANOSE and the
/// vertical metrics given.
fn stand_in(
    base: &[u8],
    map: &[(u32, u32)],
    panose: Option<&str>,
    metrics: Option<&uo_fonts::catalog::office_metrics::OfficeVertical>,
) -> Option<Vec<u8>> {
    let u32_at = |at: usize| usize::try_from(u32::from_be_bytes(base.get(at..at + 4)?.try_into().ok()?)).ok();
    let mut tables: Vec<([u8; 4], Vec<u8>)> = Vec::new();
    for r in (12..).step_by(16).take(usize::from(u16::from_be_bytes(base.get(4..6)?.try_into().ok()?))) {
        let tag: [u8; 4] = base.get(r..r + 4)?.try_into().ok()?;
        if ![b"cmap", b"GSUB", b"GPOS", b"GDEF", b"kern"].contains(&&tag) {
            let at = u32_at(r + 8)?;
            tables.push((tag, base.get(at..at + u32_at(r + 12)?)?.to_vec()));
        }
    }
    // cmap: one subtable (3, 10) of format 12, a group per character
    let n = u32::try_from(map.len()).ok()?;
    let mut cmap = vec![0, 0, 0, 1, 0, 3, 0, 10, 0, 0, 0, 12, 0, 12, 0, 0];
    for v in [16 + 12 * n, 0, n].into_iter().chain(map.iter().flat_map(|&(c, glyph)| [c, c, glyph])) {
        cmap.extend(v.to_be_bytes());
    }
    tables.push((*b"cmap", cmap));
    tables.sort();
    let mut put = |tag: &[u8; 4], at: usize, v: &[u8]| {
        let t = &mut tables.iter_mut().find(|t| t.0 == *tag)?.1;
        t.get_mut(at..at + v.len())?.copy_from_slice(v);
        Some(())
    };
    for (i, panose) in panose.into_iter().flat_map(|p| (0..10).map(move |i| (i, p))) {
        put(b"OS/2", 32 + i, &[u8::from_str_radix(panose.get(2 * i..2 * i + 2)?, 16).ok()?])?;
    }
    if let Some(m) = metrics {
        put(b"head", 18, &m.units_per_em.to_be_bytes())?;
        for (i, v) in [m.hhea.0, m.hhea.1, m.hhea.2].into_iter().enumerate() {
            put(b"hhea", 4 + 2 * i, &v.to_be_bytes())?;
        }
        for (i, v) in [m.typo.0, m.typo.1, m.typo.2].into_iter().enumerate() {
            put(b"OS/2", 68 + 2 * i, &v.to_be_bytes())?;
        }
        put(b"OS/2", 74, &m.win.0.to_be_bytes())?;
        put(b"OS/2", 76, &m.win.1.to_be_bytes())?;
        put(b"OS/2", 62, &m.fs_selection.to_be_bytes())?;
        put(b"OS/2", 78, &m.code_page_range1.to_be_bytes())?;
    }
    assemble(base, &tables)
}

/// `base` as a font of `family`, its advances times `wide`: a font no one has, for what depends on its widths.
pub fn named(base: &[u8], family: &str, wide: f64) -> Option<Vec<u8>> {
    let u32_at = |at: usize| usize::try_from(u32::from_be_bytes(base.get(at..at + 4)?.try_into().ok()?)).ok();
    let mut tables: Vec<([u8; 4], Vec<u8>)> = Vec::new();
    for r in (12..).step_by(16).take(usize::from(u16::from_be_bytes(base.get(4..6)?.try_into().ok()?))) {
        let at = u32_at(r + 8)?;
        let tag: [u8; 4] = base.get(r..r + 4)?.try_into().ok()?;
        if tag != *b"name" {
            tables.push((tag, base.get(at..at + u32_at(r + 12)?)?.to_vec()));
        }
    }
    // one name: the family, in English for Windows
    let text: Vec<u8> = family.encode_utf16().flat_map(u16::to_be_bytes).collect();
    let words = [0, 1, 18, 3, 1, 0x409, 1, u16::try_from(text.len()).ok()?, 0];
    let mut name: Vec<u8> = words.into_iter().flat_map(u16::to_be_bytes).collect();
    name.extend(text);
    tables.push((*b"name", name));
    tables.sort();
    with_scale(assemble(base, &tables)?, wide, 1.0)
}

/// A font file of `tables`, which are in the order of their tags; the kind is that of `base`.
fn assemble(base: &[u8], tables: &[([u8; 4], Vec<u8>)]) -> Option<Vec<u8>> {
    let count = u16::try_from(tables.len()).ok()?;
    let mut font = base.get(..4)?.to_vec();
    font.extend(count.to_be_bytes());
    font.extend([0; 6]);
    let mut at = 12 + 16 * u32::from(count);
    for (tag, data) in tables {
        let len = u32::try_from(data.len()).ok()?;
        font.extend(tag);
        font.extend([0; 4]);
        font.extend(at.to_be_bytes());
        font.extend(len.to_be_bytes());
        at += len.next_multiple_of(4);
    }
    for (_, data) in tables {
        font.extend(data);
        font.resize(font.len().next_multiple_of(4), 0);
    }
    Some(font)
}

/// WebAssembly has no installed fonts (the crate is only checked for it, with the workspace).
#[cfg(target_family = "wasm")]
pub fn installed() -> Arc<dyn FontProvider> {
    unreachable!("no machine and no variable: the suite only runs natively")
}

/// The fonts installed on this machine (`UO_CONF_INSTALLED=1`): a developer's check that what a document is away
/// from Word is the font and not the layout.
#[cfg(not(target_family = "wasm"))]
pub fn installed() -> Arc<dyn FontProvider> {
    use uo_fonts::policy::{PolicyName, provider};
    use uo_fonts::registry::{FaceSource, FontRegistry};
    static REGISTRY: std::sync::OnceLock<Arc<FontRegistry>> = std::sync::OnceLock::new();
    let registry = REGISTRY.get_or_init(|| {
        let source: Arc<dyn FaceSource> = uo_fonts::system::SystemFontIndex::shared();
        Arc::new(FontRegistry::new(FontBudget::of(FontProfile::Desktop), FaceCache::shared()).with_source(source))
    });
    Arc::from(provider(registry, PolicyName::Oracle).expect("the registry has a source"))
}

/// Prints the fonts a layout draws with: what `@ needs-font` has to name, with `UO_CONF_INSTALLED=1`.
pub fn dump(layout: &uo_docx_layout::Layout) {
    for f in &layout.resources.faces {
        println!("O font {} bold {} italic {}", String::from_utf16_lossy(layout.resources.symbols.get(f.family)), f.bold, f.italic);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_ink_is_of_the_microsoft_font() {
        // the foot of the 1, which only the twin has
        let one = ink_end("Arial", false, false, u32::from('1')).unwrap();
        assert!(one < 0.42, "{one}");
        assert_eq!(ink_end("Liberation Sans", false, false, u32::from('1')), None);
    }

    #[test]
    fn a_scaled_family_has_other_advances_and_the_twins_do_not() {
        let twins = Arc::new(TwinFonts::at(&crate::repo()));
        let scaled = scaled(&twins, "Verdana, Tahoma", &BTreeSet::from(['\u{e01}']), [1.5, 1.6]).unwrap();
        let advance = |p: &Arc<dyn FontProvider>, family: &str| {
            let a = p.face(family, true, false)?;
            Some((a.face().advance_width(a.face().glyph_id(u32::from('m'))), a.face().metrics().units_per_em))
        };
        // a character of the document that no open font has
        let thai = |p: &Arc<dyn FontProvider>, family: &str| p.face(family, false, false).map(|a| a.face().glyph_id(0xe01));
        assert_eq!((thai(&scaled, "Arial"), thai(&scaled, "Verdana") == Some(0)), (Some(0), false));
        assert_eq!(scaled.full_name_face("Verdana Negrito", 0x416), Some(("verdana".into(), true, false)));
        let (plain, twin) = (twins.provider(), advance(&twins.provider(), "Arial").unwrap());
        assert_eq!(advance(&plain, "Verdana"), None);
        assert_eq!(advance(&scaled, "Arial"), Some(twin));
        let wide = advance(&scaled, "tahoma").unwrap();
        assert!((f64::from(wide.0) - 1.5 * f64::from(twin.0)).abs() <= 1.0 && wide.1 == twin.1, "{wide:?} {twin:?}");
    }
}
