//! The fonts of the slides: the repository's open ones, and stand-ins for what they lack, made in memory from the advances
//! PowerPoint wrote in its own PDF (the `w`, `c` and `k` lines of the record), so the lines break where PowerPoint broke them.
//!
//! A font without an open twin (Aptos, MS Gothic, Mangal…) is Liberation Sans with its advances, its kerning and its vertical
//! numbers. A character no glyph is there for (Arabic, the Indic scripts, Thai, Han, kana, Hangul, symbols) gets one that is a
//! plain box, in the font PowerPoint drew it with: Arial's twin has boxes for the Arabic letters. The shapes are nobody's, the
//! order, the place, the size and the colour of the text are what the engine makes of it. The Arabic letters have a box for
//! each of their forms and the syllables of the Indic scripts one each, both by the shaper the real fonts go through (the
//! presentation forms in the character map; a `ccmp` lookup). So what the harness does not run is the inside of such a
//! syllable: its order, its conjuncts and the marks over it.

use std::collections::{BTreeMap, HashMap};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use uo_dml_render::text::fallback::FallbackCtx;
use uo_fonts::{Face, FontLimits};
use uo_pptx::pdf::{FaceSet, FontSource, fallback_chain, powerpoint_chain};

use super::drawing::{Widths, is_mark, norm, style};

#[path = "../../../uo-pptx/tests/support/open_fonts.rs"]
mod open_fonts;

/// The vertical numbers of a font (2048 units per em): hhea, typo and win ascent, descent, gap; the PANOSE.
struct Vertical {
    name: &'static str,
    hhea: [i16; 3],
    typo: [i16; 3],
    win: [u16; 2],
    /// OS/2 `fsSelection` bit 7
    use_typo: bool,
    panose: [u8; 10],
}

const VERTICAL: [Vertical; 17] = [
    Vertical {
        name: "aptos",
        hhea: [1923, -577, 0],
        typo: [1923, -577, 0],
        win: [2068, 563],
        use_typo: true,
        panose: [2, 11, 0, 4, 2, 2, 2, 2, 2, 4],
    },
    Vertical {
        name: "aptosdisplay",
        hhea: [1923, -577, 0],
        typo: [1923, -577, 0],
        win: [2068, 563],
        use_typo: true,
        panose: [2, 11, 0, 4, 2, 2, 2, 2, 2, 4],
    },
    Vertical {
        name: "segoeui",
        hhea: [2210, -514, 0],
        typo: [1491, -431, 269],
        win: [2210, 514],
        use_typo: false,
        panose: [2, 11, 5, 2, 4, 2, 4, 2, 2, 3],
    },
    Vertical {
        name: "verdana",
        hhea: [2059, -430, 0],
        typo: [1566, -423, 202],
        win: [2059, 430],
        use_typo: false,
        panose: [2, 11, 6, 4, 3, 5, 4, 4, 2, 4],
    },
    Vertical {
        name: "trebuchetms",
        hhea: [1923, -455, 0],
        typo: [1510, -420, 0],
        win: [1923, 455],
        use_typo: false,
        panose: [2, 11, 6, 3, 2, 2, 2, 2, 2, 4],
    },
    Vertical {
        name: "angsananew",
        hhea: [1927, -840, 0],
        typo: [1890, -490, 0],
        win: [1927, 840],
        use_typo: false,
        panose: [2, 2, 6, 3, 5, 4, 5, 2, 3, 4],
    },
    Vertical {
        name: "cambriamath",
        hhea: [1595, -455, 353],
        typo: [1593, -455, 353],
        win: [6383, 5045],
        use_typo: true,
        panose: [2, 4, 5, 3, 5, 4, 6, 3, 2, 4],
    },
    Vertical {
        name: "leelawadeeui",
        hhea: [2210, -514, 0],
        typo: [1491, -431, 269],
        win: [2210, 514],
        use_typo: false,
        panose: [2, 11, 5, 2, 4, 2, 4, 2, 2, 3],
    },
    Vertical {
        name: "malgungothic",
        hhea: [2229, -495, 0],
        typo: [1638, -410, 0],
        win: [2229, 495],
        use_typo: false,
        panose: [2, 11, 5, 3, 2, 0, 0, 2, 0, 4],
    },
    Vertical {
        name: "mangal",
        hhea: [2542, -898, 0],
        typo: [2542, -898, 0],
        win: [2542, 898],
        use_typo: false,
        panose: [2, 4, 5, 3, 5, 2, 3, 3, 2, 2],
    },
    Vertical {
        name: "microsoftjhenghei",
        hhea: [2203, -521, 0],
        typo: [1823, -225, 0],
        win: [2203, 521],
        use_typo: false,
        panose: [2, 11, 6, 4, 3, 5, 4, 4, 2, 4],
    },
    Vertical {
        name: "msgothic",
        hhea: [1760, -288, 0],
        typo: [1760, -288, 0],
        win: [1760, 288],
        use_typo: false,
        panose: [2, 11, 6, 9, 7, 2, 5, 8, 2, 4],
    },
    Vertical {
        name: "nirmalaui",
        hhea: [2210, -514, 0],
        typo: [1491, -431, 269],
        win: [2210, 514],
        use_typo: false,
        panose: [2, 11, 5, 2, 4, 2, 4, 2, 2, 3],
    },
    Vertical {
        name: "segoeuiemoji",
        hhea: [1491, -431, 269],
        typo: [1491, -431, 269],
        win: [2210, 514],
        use_typo: false,
        panose: [2, 11, 5, 2, 4, 2, 4, 2, 2, 3],
    },
    Vertical {
        name: "segoeuisymbol",
        hhea: [2210, -514, 0],
        typo: [1491, -431, 269],
        win: [2210, 514],
        use_typo: false,
        panose: [2, 11, 5, 2, 4, 2, 4, 2, 2, 3],
    },
    Vertical {
        name: "simsun",
        hhea: [1760, -288, 288],
        typo: [1760, -288, 288],
        win: [1760, 288],
        use_typo: false,
        panose: [2, 1, 6, 0, 3, 1, 1, 1, 1, 1],
    },
    Vertical {
        name: "yugothic",
        hhea: [1802, -455, 1024],
        typo: [1802, -246, 1024],
        win: [2017, 619],
        use_typo: false,
        panose: [2, 11, 4, 0, 0, 0, 0, 0, 0, 0],
    },
];

/// The fonts with an open twin, as `family` writes them, and the names the twins go by.
const TWINS: [(&str, &str); 10] = [
    ("arial", "arial"),
    ("timesnewroman", "times new roman"),
    ("couriernew", "courier new"),
    ("calibri", "calibri"),
    ("cambria", "cambria"),
    ("liberationsans", "liberation sans"),
    ("liberationserif", "liberation serif"),
    ("liberationmono", "liberation mono"),
    ("carlito", "carlito"),
    ("caladea", "caladea"),
];

/// The family of a font of PowerPoint's PDF, in small letters and without spaces: `arial` of `Arial-BoldMT`.
fn family(font: &str) -> String {
    let mut name = font.split(',').next().unwrap_or_default().to_lowercase().replace('-', "");
    while let Some(n) = ["bold", "italic", "regular", "psmt", "mt", "ps"].iter().find_map(|end| name.strip_suffix(end)) {
        name.truncate(n.len());
    }
    name
}

/// The advances of Segoe UI Symbol for the signs PowerPoint draws as emoji pictures in the room of its glyphs: its PDF has no
/// text for them.
fn signs() -> Widths {
    #[rustfmt::skip]
    const EM: [i16; 200] = [
        480, 654, 773, 826, 862, 472, 733, 732, 733, 733, 863, 863, 843, 596, 1120, 684, 747, 747, 723, 723, 822, 822, 609,
        1000, 904, 1000, 596, 1000, 861, 861, 861, 861, 861, 861, 861, 861, 861, 861, 861, 843, 869, 769, 704, 910, 1000, 861,
        769, 830, 800, 500, 1000, 815, 900, 610, 861, 861, 861, 861, 1000, 1000, 551, 694, 968, 969, 859, 973, 800, 968, 905,
        958, 839, 1101, 1096, 710, 1000, 685, 685, 685, 685, 861, 882, 815, 646, 778, 684, 761, 479, 935, 741, 843, 816, 881,
        861, 456, 774, 843, 843, 1000, 546, 902, 861, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000,
        1000, 861, 1000, 861, 1000, 1000, 1000, 1000, 861, 1000, 1000, 998, 992, 1000, 1000, 500, 720, 1000, 1000, 801, 817,
        610, 690, 1000, 888, 888, 888, 888, 1000, 1000, 1000, 1000, 500, 500, 492, 972, 1000, 1000, 1000, 1000, 1000, 1000,
        733, 733, 1000, 546, 546, 861, 861, 861, 861, 1000, 1000, 1000, 1000, 702, 655, 861, 861, 861, 861, 861, 977, 977,
        977, 977, 977, 977, 977, 977, 977, 977, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000,
        1000, 1000,
    ];
    let signs = ('\u{a0}'..='\u{1f2ff}').filter(|c| uo_dml_render::text::emoji::is_emoji(*c));
    Widths { font: "SegoeUISymbol".into(), em: signs.zip(EM).collect(), syllables: Vec::new(), kern: Vec::new() }
}

/// The advances of Cambria Math for the signs PowerPoint draws as emoji pictures in the room of its glyphs.
fn math_signs() -> Widths {
    let em = [('⌨', 1288), ('↗', 652), ('▶', 835)];
    Widths { font: "CambriaMath".into(), em: em.into_iter().collect(), syllables: Vec::new(), kern: Vec::new() }
}

/// The advance of nearly every glyph of Segoe UI Emoji, and of no sign of a text font.
pub const EMOJI: i16 = 1373;

/// The advances of Segoe UI Emoji: every deck has it, since PowerPoint draws the emoji as pictures and its PDF does not tell
/// (`norm` leaves them out of the text; what is compared is the room they take in it). The letters of the flags have their own.
fn emoji() -> Widths {
    const FLAGS: [i16; 26] =
        [469, 484, 462, 550, 417, 417, 529, 577, 320, 298, 497, 385, 702, 586, 586, 462, 586, 454, 424, 410, 534, 479, 723, 459, 417, 452];
    let of = |r: std::ops::RangeInclusive<char>| r.map(|c| (c, EMOJI));
    let mut em: HashMap<char, i16> = of('\u{1f300}'..='\u{1f64f}').chain(of('\u{1f680}'..='\u{1f6ff}')).collect();
    em.extend(of('\u{1f900}'..='\u{1f9ff}').chain(of('\u{1fa70}'..='\u{1faff}')).chain(of('\u{fe0f}'..='\u{fe0f}')).chain(of('❤'..='❤')));
    // the signs that are emoji without a selector: only that the font has them counts, their room is the one of the text
    em.extend(('\u{a0}'..='\u{1f2ff}').filter(|c| uo_dml_render::text::emoji::is_emoji(*c)).map(|c| (c, EMOJI)));
    em.extend(('\u{1f1e6}'..='\u{1f1ff}').zip(FLAGS));
    em.insert(uo_dml_render::text::emoji::KEYCAP, 0);
    em.insert('\u{200d}', 0);
    // the emoji of a family are one glyph, narrower than the others (`slides/text/emoji`)
    let family = "👨\u{200d}👩\u{200d}👧\u{200d}👦".to_owned();
    Widths { font: "SegoeUIEmoji".into(), em, syllables: vec![(family, 1247)], kern: Vec::new() }
}

/// The characters of a font and their glyphs.
type Map = Arc<Vec<(u32, u16)>>;

/// The open fonts, for every document.
pub struct Open {
    signs: [Widths; 2],
    set: FaceSet,
    emoji: Widths,
    /// the character maps of the ones a stand-in was made of, by the address of the file
    maps: Mutex<HashMap<usize, Map>>,
}

impl Open {
    pub fn new() -> Open {
        let mut set = open_fonts::open_fonts();
        for (family, stem) in [
            ("shearwater", "shearwater"),
            ("shearwater 2", "shearwater2"),
            ("shearwater 3", "shearwater3"),
            ("skein", "skein"),
            ("countersign", "countersign"),
        ] {
            let path = crate::repo().join(format!("shared/fonts/files/{stem}-regular.ttf"));
            let bytes: Arc<[u8]> = std::fs::read(path).unwrap().into();
            set.insert(family, false, false, Arc::new(Face::parse(bytes, &FontLimits::NATIVE).unwrap()));
        }
        Open { set, emoji: emoji(), signs: [signs(), math_signs()], maps: Mutex::default() }
    }

    /// A source that only tells which fonts are asked for.
    pub fn probe(&self, without: &[(String, String)]) -> Probe {
        Probe {
            without: without.to_vec(),
            run: self.set.face("liberation sans", false, false).and_then(|f| ascii(&f)),
            asked: Mutex::default(),
            tried: Mutex::default(),
            faces: Answers::default(),
        }
    }

    /// The fonts of a document: the open ones and a stand-in for each font of `widths`.
    pub fn with(&self, widths: &[Widths]) -> Fonts<'_> {
        // the widths of each variant of a family; one PowerPoint did not write, and a character it did not write in it, has the
        // ones of the nearest
        let mut have: BTreeMap<String, [Option<&Widths>; 4]> = BTreeMap::new();
        for w in widths.iter().chain([&self.emoji]) {
            have.entry(family(&w.font)).or_default()[usize::from(style(&w.font))] = Some(w);
        }
        // (next to the record's own of that font)
        for signs in &self.signs {
            if let Some(free) = have.entry(family(&signs.font)).or_default().iter_mut().find(|h| h.is_none()) {
                *free = Some(signs);
            }
        }
        let all = |have: &[Option<&Widths>; 4], i: usize| {
            let mut near = [i, i ^ 2, i ^ 1, i ^ 3].into_iter().filter_map(|k| have[k]);
            let mut w = near.next()?.clone();
            for o in near {
                for (c, v) in &o.em {
                    w.em.entry(*c).or_insert(*v);
                }
                let more: Vec<_> = o.syllables.iter().filter(|s| w.syllables.iter().all(|t| t.0 != s.0)).cloned().collect();
                w.syllables.extend(more);
            }
            Some(w)
        };
        // what the PDF does not tell of two fonts: Times New Roman has a sign its twin has not, which is a picture there; and Arabic
        // written from the left has the ligature of Arial under another name
        let plain = |font: &str, em: &[(char, i16)]| Widths {
            font: font.into(),
            em: em.iter().copied().collect(),
            syllables: Vec::new(),
            kern: Vec::new(),
        };
        let more =
            [plain("TimesNewRomanPSMT", &[('ℹ', 327)]), plain("ArialMT", &[('\u{fefc}', 601), ('\u{fee0}', 207), ('\u{fe8e}', 229)])];
        for w in &more {
            if let Some(free) = have.get_mut(&family(&w.font)).and_then(|h| h.iter_mut().find(|h| h.is_none())) {
                *free = Some(w);
            }
        }
        let have = have.into_iter().map(|(name, h)| (name, std::array::from_fn(|i| all(&h, i)))).collect();
        Fonts {
            open: self,
            have,
            stand: Answers::default(),
            faces: Answers::default(),
            known: Answers::default(),
            lacking: AtomicBool::default(),
        }
    }

    fn map(&self, face: &Face) -> Map {
        let of = |face: &Face| (0x20..0x1_0000).filter_map(|c| Some((c, face.glyph_id(c) as u16)).filter(|g| g.1 != 0)).collect();
        Arc::clone(self.maps.lock().unwrap().entry(face.bytes().as_ptr() as usize).or_insert_with(|| Arc::new(of(face))))
    }
}

/// The tables of a font, to be changed and written again.
struct Tables(BTreeMap<[u8; 4], Vec<u8>>);

fn word(b: &[u8], at: usize) -> u16 {
    u16::from_be_bytes([b[at], b[at + 1]])
}

fn put(b: &mut [u8], at: usize, v: u16) {
    b[at..at + 2].copy_from_slice(&v.to_be_bytes());
}

fn words(v: impl IntoIterator<Item = u16>) -> Vec<u8> {
    v.into_iter().flat_map(u16::to_be_bytes).collect()
}

fn longs(v: impl IntoIterator<Item = u32>) -> Vec<u8> {
    v.into_iter().flat_map(u32::to_be_bytes).collect()
}

impl Tables {
    fn read(b: &[u8]) -> Tables {
        let long = |at: usize| u32::from_be_bytes([b[at], b[at + 1], b[at + 2], b[at + 3]]) as usize;
        let records = (0..usize::from(word(b, 4))).map(|i| 12 + i * 16);
        Tables(records.map(|at| ([b[at], b[at + 1], b[at + 2], b[at + 3]], b[long(at + 8)..][..long(at + 12)].to_vec())).collect())
    }

    fn write(&self) -> Vec<u8> {
        let mut at = 12 + 16 * self.0.len();
        let mut out = [longs([0x0001_0000]), words([self.0.len() as u16, 0, 0, 0])].concat();
        for (tag, t) in &self.0 {
            out.extend(tag);
            out.extend(longs([0, at as u32, t.len() as u32]));
            at += t.len().next_multiple_of(4);
        }
        for t in self.0.values() {
            out.extend(t);
            out.resize(out.len().next_multiple_of(4), 0);
        }
        out
    }

    fn get(&mut self, tag: &[u8; 4]) -> &mut Vec<u8> {
        self.0.entry(*tag).or_default()
    }

    /// Glyphs that are a box, one for each of these advances, after the ones there are; the number of the first.
    fn boxes(&mut self, advances: &[u16]) -> u16 {
        let first = word(self.get(b"maxp"), 4);
        let all = first + advances.len() as u16;
        put(self.get(b"maxp"), 4, all);
        let given = usize::from(word(self.get(b"hhea"), 34));
        put(self.get(b"hhea"), 34, all);
        let hmtx = self.get(b"hmtx");
        let last = word(hmtx, 4 * given - 4);
        let mut wide: Vec<u8> = hmtx[..4 * given].to_vec();
        for side in hmtx[4 * given..].as_chunks::<2>().0.iter().take(usize::from(first) - given) {
            wide.extend([last.to_be_bytes(), *side].concat());
        }
        wide.extend(advances.iter().flat_map(|w| words([*w, 0])));
        *hmtx = wide;
        let short = word(self.get(b"head"), 50) == 0;
        put(self.get(b"head"), 50, 1);
        let loca = self.get(b"loca");
        let mut at: Vec<u32> = if short {
            loca.as_chunks().0.iter().map(|v| 2 * u32::from(u16::from_be_bytes(*v))).collect()
        } else {
            loca.as_chunks().0.iter().map(|v| u32::from_be_bytes(*v)).collect()
        };
        at.truncate(usize::from(first) + 1);
        let glyf = self.get(b"glyf");
        glyf.truncate(at.last().map_or(0, |v| *v as usize));
        for w in advances {
            // one contour of four points on the curve: up, right, down
            let (w, h) = ((*w).max(100), 1400);
            glyf.extend(words([1, 0, 0, w, h, 3, 0]));
            glyf.extend([1u8; 4]);
            glyf.extend(words([0, 0, w, 0, 0, h, 0, h.wrapping_neg()]));
            at.push(glyf.len() as u32);
        }
        *self.get(b"loca") = longs(at);
        first
    }

    /// A character map of these characters, in order.
    fn map(&mut self, map: &BTreeMap<u32, u16>) {
        // version, one table (Windows, all of Unicode) at 12: format 12
        let mut b = words([0, 1, 3, 10, 0, 12, 12, 0]);
        b.extend(longs([16 + 12 * map.len() as u32, 0, map.len() as u32]));
        b.extend(map.iter().flat_map(|(c, g)| longs([*c, *c, u32::from(*g)])));
        *self.get(b"cmap") = b;
    }

    /// The one glyph of each of these sequences of glyphs, for every script and before anything else a shaper does.
    fn syllables(&mut self, list: &BTreeMap<u16, Vec<(Vec<u16>, u16)>>) {
        let n = list.len() as u16;
        // the scripts (the default one), the features (`ccmp`) and the lookups (one of ligatures), each at its place
        let mut b = words([1, 0, 10, 30, 44, 1]);
        b.extend(b"DFLT");
        b.extend(words([8, 4, 0, 0, 0xFFFF, 1, 0, 1]));
        b.extend(b"ccmp");
        b.extend(words([8, 0, 1, 0]));
        // the lookup is at 4 of its list and its only table at 8 of it
        b.extend(words([1, 4, 4, 0, 1, 8]));
        // the table: its cover after the places of the sets, then the sets
        b.extend(words([1, 6 + 2 * n, n]));
        let mut at = 6 + 2 * n + 4 + 2 * n;
        let mut sets = Vec::new();
        for all in list.values() {
            b.extend(words([at]));
            let mut set = words([all.len() as u16]);
            let mut from = 2 + 2 * all.len() as u16;
            for (rest, _) in all {
                set.extend(words([from]));
                from += 4 + 2 * rest.len() as u16;
            }
            for (rest, glyph) in all {
                set.extend(words([*glyph, 1 + rest.len() as u16].into_iter().chain(rest.iter().copied())));
            }
            at += set.len() as u16;
            sets.extend(set);
        }
        b.extend(words([1, n].into_iter().chain(list.keys().copied())));
        b.extend(sets);
        *self.get(b"GSUB") = b;
    }
}

/// `base` with the advances of another font, boxes for the characters it lacks and, when it is not the twin of that font
/// (`v`), the vertical numbers and the pair kerning of it.
fn stand_in(base: &Face, map: &Map, v: Option<&Vertical>, twin: bool, w: &Widths) -> Option<Face> {
    let mut t = Tables::read(base.bytes());
    let units = |w: i16| ((i32::from(w) * 2048 + 500).div_euclid(1000)) as u16;
    let em = |ch: char| w.em.get(&if ch == ' ' || ch == '\u{a0}' { '\u{2423}' } else { ch });
    let mut map: BTreeMap<u32, u16> = map.iter().copied().collect();
    if family(&w.font) == "calibri" {
        // the twin has a sign that Calibri has not
        map.remove(&u32::from('☀'));
    }
    // what the syllables are made of counts as there, so that the font is asked for them; and a Thai vowel that the shaper
    // takes apart
    let parts = w
        .syllables
        .iter()
        .flat_map(|s| s.0.chars())
        .chain(w.em.contains_key(&'\u{e33}').then_some(['\u{e4d}', '\u{e32}']).into_iter().flatten());
    let mut new: BTreeMap<char, i16> = parts.map(|c| (c, if is_mark(c) { 0 } else { 500 })).collect();
    new.extend(w.em.iter().filter(|(c, _)| **c != '\u{2423}').map(|(c, w)| (*c, *w)));
    // a mark over a letter of Thai or Lao that the record has no advance for (PowerPoint's file has some with their letter) has none
    for (letters, marks) in [('\u{e01}'..='\u{e30}', '\u{e31}'..='\u{e4e}'), ('\u{e81}'..='\u{eb0}', '\u{eb1}'..='\u{ece}')] {
        if w.em.keys().any(|c| letters.contains(c)) {
            marks.filter(|c| is_mark(*c)).for_each(|c| _ = new.entry(c).or_insert(0));
        }
    }
    // a ligature of lam and alef is made of forms that were never drawn
    for (ligature, forms) in [('\u{fefb}', ['\u{fedf}', '\u{fe8e}']), ('\u{fefc}', ['\u{fee0}', '\u{fe8e}'])] {
        if w.em.contains_key(&ligature) {
            forms.into_iter().for_each(|c| _ = new.entry(c).or_insert(207));
        }
    }
    new.retain(|c, _| !map.contains_key(&u32::from(*c)));
    let advances: Vec<u16> = new.values().copied().chain(w.syllables.iter().map(|s| s.1)).map(units).collect();
    let own = usize::from(base.num_glyphs());
    let first = t.boxes(&advances);
    let hmtx = t.get(b"hmtx");
    for (c, g) in &map {
        let Some(w) = char::from_u32(*c).and_then(em).map(|w| units(*w)) else { continue };
        // the twin has the same advances, not rounded to 1/1000 em
        let at = 4 * usize::from(*g);
        if usize::from(*g) < own && (!twin || word(hmtx, at).abs_diff(w) > 3) {
            put(hmtx, at, w);
        }
    }
    map.extend(new.keys().zip(first..).map(|(c, g)| (u32::from(*c), g)));
    t.map(&map);
    let glyph = |c: char| map.get(&u32::from(c)).copied();
    let mut list: BTreeMap<u16, Vec<(Vec<u16>, u16)>> = BTreeMap::new();
    for ((text, _), g) in w.syllables.iter().zip(first + new.len() as u16..) {
        let glyphs: Vec<u16> = text.chars().filter_map(glyph).collect();
        list.entry(*glyphs.first()?).or_default().push((glyphs[1..].to_vec(), g));
    }
    // the longest first
    list.values_mut().for_each(|l| l.sort_by_key(|s| std::cmp::Reverse(s.0.len())));
    if !twin {
        t.0.remove(b"GPOS");
        t.0.remove(b"GSUB");
        // a `kern` table of one subtable, format 0
        let mut pairs: Vec<[u16; 3]> = w.kern.iter().filter_map(|([l, r], v)| Some([glyph(*l)?, glyph(*r)?, units(*v)])).collect();
        pairs.sort_unstable();
        let n = pairs.len() as u16;
        *t.get(b"kern") = words([0, 1, 0, 14 + 6 * n, 1, n, 0, 0, 0].into_iter().chain(pairs.into_iter().flatten()));
    }
    if !list.is_empty() {
        t.syllables(&list);
    }
    if let Some(v) = v {
        for i in 0..3 {
            put(t.get(b"hhea"), 4 + 2 * i, v.hhea[i] as u16);
            put(t.get(b"OS/2"), 68 + 2 * i, v.typo[i] as u16);
        }
        put(t.get(b"OS/2"), 74, v.win[0]);
        put(t.get(b"OS/2"), 76, v.win[1]);
        put(t.get(b"OS/2"), 62, base.metrics().fs_selection & !0x80 | u16::from(v.use_typo) << 7);
        t.get(b"OS/2")[32..42].copy_from_slice(&v.panose);
    }
    Face::parse(t.write().into(), &FontLimits::NATIVE).ok()
}

/// The answers for a family in its four variants.
type Answers = Mutex<HashMap<String, [Option<Option<Arc<Face>>>; 4]>>;

pub struct Fonts<'a> {
    open: &'a Open,
    /// the fonts of the record
    have: BTreeMap<String, [Option<Widths>; 4]>,
    stand: Answers,
    /// `face` and `face_known` so far: a layout asks for the same few families for every character
    faces: Answers,
    known: Answers,
    /// a character of the text had no font at all
    lacking: AtomicBool,
}

fn kept(answers: &Answers, family: &str, bold: bool, italic: bool, find: impl FnOnce() -> Option<Arc<Face>>) -> Option<Arc<Face>> {
    let i = usize::from(bold) * 2 + usize::from(italic);
    if let Some(Some(f)) = answers.lock().unwrap().get(family).map(|a| &a[i]) {
        return f.clone();
    }
    let f = find();
    answers.lock().unwrap().entry(family.to_owned()).or_default()[i] = Some(f.clone());
    f
}

impl Fonts<'_> {
    fn stand_in(&self, family: &str, bold: bool, italic: bool) -> Option<Arc<Face>> {
        let name = super::english(family).to_lowercase().replace(' ', "");
        let have = self.have.get(&name)?;
        kept(&self.stand, &name, bold, italic, || {
            let twin = TWINS.iter().find(|t| t.0 == name);
            let base = self.open.set.face(twin.map_or("liberation sans", |t| t.1), bold, italic)?;
            let w = have[usize::from(bold) | usize::from(italic) << 1].as_ref()?;
            stand_in(&base, &self.open.map(&base), VERTICAL.iter().find(|v| v.name == name), twin.is_some(), w).map(Arc::new)
        })
    }

    /// Whether text was left out for want of a glyph, or of the advance PowerPoint gave it.
    pub fn lacking(&self) -> bool {
        self.lacking.load(Ordering::Relaxed)
    }

    /// `last`, the last font there is for `cp`; none for a character that is compared is taken note of.
    fn noted(&self, cp: u32, last: Option<Arc<Face>>) -> Option<Arc<Face>> {
        if last.is_none() && char::from_u32(cp).is_some_and(|c| !norm(c.encode_utf8(&mut [0; 4])).is_empty()) {
            self.lacking.store(true, Ordering::Relaxed);
        }
        last
    }

    /// The font PowerPoint drew `cp` with, when the engine's own list has none for it.
    fn any(&self, cp: u32, bold: bool, italic: bool) -> Option<Arc<Face>> {
        let c = char::from_u32(cp)?;
        let has = |w: &Widths| w.em.contains_key(&c) || w.syllables.iter().any(|s| s.0.contains(c));
        let name = self.have.iter().find(|h| h.1[0].as_ref().is_some_and(has))?.0;
        self.stand_in(name, bold, italic).filter(|f| f.glyph_id(cp) != 0)
    }
}

impl FontSource for Fonts<'_> {
    fn face(&self, family: &str, bold: bool, italic: bool) -> Option<Arc<Face>> {
        kept(&self.faces, family, bold, italic, || self.stand_in(family, bold, italic).or_else(|| self.open.set.face(family, bold, italic)))
    }

    fn face_known(&self, family: &str, bold: bool, italic: bool) -> Option<Arc<Face>> {
        kept(&self.known, family, bold, italic, || {
            self.stand_in(family, bold, italic).or_else(|| self.open.set.face_known(family, bold, italic))
        })
    }

    fn fallback(&self, cp: u32, bold: bool, italic: bool, primary: &Face) -> Option<Arc<Face>> {
        let font = fallback_chain(self, cp, bold, italic, primary).or_else(|| self.any(cp, bold, italic));
        self.noted(cp, font.or_else(|| self.open.set.fallback(cp, bold, italic, primary)))
    }

    fn fallback_ctx(&self, cp: u32, bold: bool, italic: bool, primary: &Face, ctx: &FallbackCtx<'_>) -> Option<Arc<Face>> {
        let font = powerpoint_chain(self, cp, bold, italic, primary, ctx).or_else(|| self.any(cp, bold, italic));
        self.noted(cp, font.or_else(|| self.open.set.fallback_ctx(cp, bold, italic, primary, ctx)))
    }
}

/// The run's font and nothing else: what the engine then asks for, character by character, is the font it takes in
/// PowerPoint's place. Every font named is one with the latin letters only and its own PANOSE (serif or not).
pub struct Probe {
    run: Option<Vec<u8>>,
    /// the record's `without`: Office loads the fonts it has in the cloud only for a run that names them, so a font without
    /// characters here is passed over as a fallback, not as the font of the run's slot
    without: Vec<(String, String)>,
    /// the first family for a character, by language and character
    asked: Mutex<BTreeMap<(String, char), String>>,
    /// the families asked for since the last character: the faces of a complex script are tried before the fallback
    tried: Mutex<Vec<String>>,
    faces: Answers,
}

/// The run fonts of the oracle and their PANOSE (Liberation's own is Arial's: one digit tells them apart).
const RUNS: [(&str, [u8; 10]); 7] = [
    ("Calibri", [2, 15, 5, 2, 2, 2, 4, 3, 2, 4]),
    ("Times New Roman", [2, 2, 6, 3, 5, 4, 5, 2, 3, 4]),
    ("Arial", [2, 11, 6, 4, 2, 2, 2, 2, 2, 4]),
    ("Aptos", [2, 17, 0, 4, 2, 2, 2, 2, 2, 4]),
    ("Cambria", [2, 4, 5, 3, 5, 4, 6, 3, 2, 4]),
    ("Georgia", [2, 4, 5, 2, 5, 4, 5, 2, 3, 3]),
    ("Liberation Sans", [2, 11, 6, 4, 2, 2, 2, 2, 2, 3]),
];

/// `base` with a character map of the printable ASCII only.
fn ascii(base: &Face) -> Option<Vec<u8>> {
    let mut b = base.bytes().to_vec();
    let cmap =
        (0..usize::from(u16::from_be_bytes([*b.get(4)?, *b.get(5)?]))).map(|i| 12 + i * 16).find(|at| b[*at..].starts_with(b"cmap"))?;
    let at = b.len();
    let glyphs: Vec<u16> = (0x20..0x7F).map(|c| base.glyph_id(c) as u16).collect();
    // version, one table (Windows, Unicode BMP) at 12: format 4, the segment of the letters and the last one
    let n = glyphs.len() as u16;
    for v in [0, 1, 3, 1, 0, 12, 4, 32 + 2 * n, 0, 4, 4, 1, 0, 0x7E, 0xFFFF, 0, 0x20, 0xFFFF, 0, 1, 4, 0].into_iter().chain(glyphs) {
        b.extend(u16::to_be_bytes(v));
    }
    let len = (b.len() - at) as u32;
    b[cmap + 8..cmap + 12].copy_from_slice(&(at as u32).to_be_bytes());
    b[cmap + 12..cmap + 16].copy_from_slice(&len.to_be_bytes());
    Some(b)
}

impl Probe {
    pub fn asked(self) -> BTreeMap<(String, char), String> {
        self.asked.into_inner().unwrap_or_default()
    }
}

impl FontSource for Probe {
    fn face(&self, family: &str, bold: bool, italic: bool) -> Option<Arc<Face>> {
        self.face_known(family, bold, italic).or_else(|| self.face_known("Arial", bold, italic))
    }

    fn face_known(&self, family: &str, _bold: bool, _italic: bool) -> Option<Arc<Face>> {
        self.tried.lock().unwrap().push(family.to_owned());
        let (_, panose) = RUNS.iter().find(|r| r.0.eq_ignore_ascii_case(family))?;
        kept(&self.faces, &family.to_lowercase(), false, false, || {
            let mut b = self.run.clone()?;
            let tables = usize::from(u16::from_be_bytes([b[4], b[5]]));
            let os2 = (0..tables).map(|i| 12 + i * 16).find(|at| b[*at..].starts_with(b"OS/2"))?;
            let at = u32::from_be_bytes(b[os2 + 8..os2 + 12].try_into().ok()?) as usize + 32;
            b[at..at + 10].copy_from_slice(panose);
            Face::parse(b.into(), &FontLimits::NATIVE).ok().map(Arc::new)
        })
    }

    fn fallback_ctx(&self, cp: u32, bold: bool, italic: bool, primary: &Face, ctx: &FallbackCtx<'_>) -> Option<Arc<Face>> {
        let own = RUNS.iter().find(|r| primary.metrics().panose == Some(r.1)).map_or("", |r| r.0);
        let see = |family: &str, bold: bool, italic: bool| self.face_known(family, bold, italic);
        let _ = powerpoint_chain(&see, cp, bold, italic, primary, ctx);
        let script = uo_fonts::catalog::script_fallbacks::script_of(cp);
        let first = std::mem::take(&mut *self.tried.lock().unwrap()).into_iter().find(|f| {
            let named = uo_dml_render::text::fallback::slot_face(cp, ctx).is_some_and(|s| super::english(s) == super::english(f));
            let lacks = |(family, chars): &(String, String)| {
                // the font asked for next is the stand-in this product has for it
                let ours = script.and_then(|s| uo_fonts::catalog::script_substitute_for(&family.to_lowercase(), s));
                (family == super::english(f) || ours == Some(f.as_str()))
                    && if chars.is_empty() { !named } else { char::from_u32(cp).is_some_and(|c| chars.contains(c)) }
            };
            !f.eq_ignore_ascii_case(own) && !self.without.iter().any(lacks)
        });
        if let (Some(family), Some(ch)) = (first, char::from_u32(cp)) {
            self.asked.lock().unwrap().entry((ctx.lang.unwrap_or_default().to_owned(), ch)).or_insert(family);
        }
        None
    }
}
