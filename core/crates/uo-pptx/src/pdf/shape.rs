//! Shaped placement of a run (front D, feature `shape`; records `uo-pptx.md` "Right-to-left and complex-script text in the
//! PDF", `uo-fonts-shape.md`): the run's text ordered by UAX #9 with its base direction (a right-to-left `TextRun` is one
//! odd level of its paragraph, so it orders as a whole; a bullet like "1." becomes ".1"), each visual run cut where the face
//! changes (a mark or a joiner stays with the face before it), each face run itemized by script and shaped by
//! `uo_fonts::shape` (harfrust, the face's own cmap and advances) in the level's direction. Glyphs come out left to right
//! with their x (px from the run's start), their y offset and their cluster text, which `uo_pdf::EmbeddedFont::encode_gid`
//! turns into one CID per (glyph, cluster text) with a multi-code-point ToUnicode entry (Office's own PDF model).
//!
//! Features: the shaper's required ones only (joining forms, marks, `rlig`, the Indic/USE set), plus `kern` when the run
//! kerns. A face the shaper cannot read, or a limit, falls back to [`super::measure::place_plain`].

use std::ops::Range;
use std::sync::Arc;

use uo_fonts::Face;
use uo_fonts::read::Tag;
use uo_fonts::shape::{ClusterLevel, Dir, FeatureSetting, Script, ShapeItem, ShapeRequest, ShapeScratch, ShapedGlyph, itemize};
use uo_text::bidi::{BaseDirection, BidiParagraph, BidiRules, BidiScratch, Level, VisualRun, line_levels, line_visual_runs, resolve_utf16};

use super::measure::{FaceChooser, Placed, Shaped};

/// `kern` (the run kerns: PowerPoint's `a:rPr kern` threshold reached).
const KERN: [FeatureSetting; 1] = [FeatureSetting::on(Tag(*b"kern"))];

/// A mark, a joiner or a variation selector: it stays in the face of the character before it, so the shaper sees the
/// cluster whole (a mark the face lacks is the face's dotted circle or `.notdef`, as in Office).
fn continues(cp: u32) -> bool {
    matches!(cp, 0x200C | 0x200D | 0x034F | 0xFE00..=0xFE0F | 0xE0100..=0xE01EF | 0x0300..=0x036F | 0x0591..=0x05C7 | 0x0610..=0x061A
        | 0x064B..=0x065F | 0x0670 | 0x06D6..=0x06ED | 0x0E31 | 0x0E34..=0x0E3A | 0x0E47..=0x0E4E)
        || matches!(uo_text::bidi::bidi_class(cp), uo_text::bidi::BidiClass::NSM)
}

/// The code point at UTF-16 offset `i` and its length (a lone surrogate is U+FFFD).
fn cp_at(t: &[u16], i: usize) -> (u32, usize) {
    match char::decode_utf16(t.get(i..).unwrap_or(&[]).iter().copied()).next() {
        Some(Ok(c)) => (u32::from(c), c.len_utf16()),
        _ => (0xFFFD, 1),
    }
}

/// The glyphs of `text` shaped and placed (see the module), and the total advance; `None` when a face run could not be
/// shaped (the caller places the run one glyph per code point).
pub(crate) fn place_shaped(
    ch: &mut FaceChooser<'_>,
    size_px: f64,
    kerning: bool,
    spacing_px: f64,
    text: &str,
) -> Option<(Vec<Placed>, f64)> {
    // the layout has chosen the direction of the whole text and says it with an override before it
    let forced = match text.chars().next() {
        Some('\u{202e}') => Some(Level::RTL),
        Some('\u{202d}') => Some(Level::LTR),
        _ => None,
    };
    let text = text.trim_start_matches(['\u{202d}', '\u{202e}']);
    let t16: Vec<u16> = text.encode_utf16().collect();
    let n = u32::try_from(t16.len()).ok()?;
    let mut para = BidiParagraph::default();
    let mut bs = BidiScratch::new();
    let base = if ch.rtl { BaseDirection::Rtl } else { BaseDirection::Ltr };
    resolve_utf16(&t16, base, &[], &[], &BidiRules::UAX9, &mut bs, &mut para);
    let mut lv: Vec<Level> = Vec::new();
    line_levels(&para, 0..n, &mut bs, &mut lv);
    let mut levels: Vec<u8> = lv.iter().map(|l| l.number()).collect();
    let mut vruns: Vec<VisualRun> = Vec::new();
    match forced {
        Some(level) => {
            levels.fill(level.number());
            vruns.push(VisualRun { range: 0..n, level });
        }
        None => line_visual_runs(&para, 0..n, &mut bs, &mut vruns),
    }

    // a space before the text: a mark at its start is drawn without the dotted circle a shaper gives one at the beginning
    let spaced: Vec<u16> = std::iter::once(0x20).chain(t16.iter().copied()).collect();
    let mut out: Vec<Placed> = Vec::with_capacity(t16.len());
    let mut pen = 0.0f64;
    let mut scratch = ShapeScratch::new();
    let mut glyphs: Vec<ShapedGlyph> = Vec::new();
    let mut items: Vec<ShapeItem> = Vec::new();
    let mut fruns: Vec<(Range<usize>, Option<Arc<Face>>)> = Vec::new();
    for vr in &vruns {
        let odd = vr.level.is_rtl();
        // the face runs of the visual run, in logical order
        fruns.clear();
        let (s, e) = (vr.range.start as usize, vr.range.end as usize);
        let mut i = s;
        while i < e {
            let (cp, len) = cp_at(&t16, i);
            let face = match fruns.last() {
                Some((_, prev)) if continues(cp) => prev.clone(),
                _ => ch.face_for(cp),
            };
            match fruns.last_mut() {
                Some((r, f)) if same_face(f.as_ref(), face.as_ref()) => r.end = i + len,
                _ => fruns.push((i..i + len, face)),
            }
            i += len;
        }
        let order: Vec<usize> = if odd { (0..fruns.len()).rev().collect() } else { (0..fruns.len()).collect() };
        for k in order {
            let Some((range, face)) = fruns.get(k).cloned() else { continue };
            let Some(face) = face else {
                // no face has these characters: the primary's `.notdef` advance each, nothing drawn (as `place_plain`)
                let upem = f64::from(ch.primary.metrics().units_per_em);
                let adv = f64::from(ch.primary.advance_width(0)) * size_px / upem;
                let mut cps: Vec<u32> = Vec::new();
                let mut j = range.start;
                while j < range.end {
                    let (cp, len) = cp_at(&t16, j);
                    cps.push(cp);
                    j += len;
                }
                if odd {
                    cps.reverse();
                }
                for cp in cps {
                    out.push(Placed { face: None, gid: 0, cp, x: pen, shaped: None });
                    pen += adv + spacing_px;
                }
                continue;
            };
            items.clear();
            let lvl = levels.get(range.clone()).unwrap_or(&[]);
            itemize(t16.get(range.clone()).unwrap_or(&[]), lvl, face.limits().max_shape_units, &mut items);
            let item_order: Vec<usize> = if odd { (0..items.len()).rev().collect() } else { (0..items.len()).collect() };
            let upem = f64::from(face.metrics().units_per_em);
            let k_px = size_px / upem;
            for ii in item_order {
                let Some(it) = items.get(ii) else { continue };
                let r = (range.start + it.range.start as usize)..(range.start + it.range.end as usize);
                glyphs.clear();
                let req = ShapeRequest {
                    text: &spaced,
                    range: u32::try_from(r.start + 1).ok()?..u32::try_from(r.end + 1).ok()?,
                    script: it.script,
                    direction: Dir::of_level(it.level),
                    language: None,
                    features: if kerning { &KERN } else { &[] },
                    cluster_level: ClusterLevel::MonotoneCharacters,
                };
                face.shape(&req, &mut scratch, &mut glyphs).ok()?;
                for g in &mut glyphs {
                    g.cluster = g.cluster.saturating_sub(1);
                    // PowerPoint draws the marks of an isolate where the font has a glyph for them; a shaper hides them
                    let cp = cp_at(&t16, g.cluster as usize).0;
                    if g.x_advance == 0 && matches!(cp, 0x2066..=0x2069) {
                        g.x_advance = i32::from(face.advance_width(face.glyph_id(cp)));
                    }
                }
                // the cluster starts of the item, for each glyph's cluster text
                let mut starts: Vec<u32> = glyphs.iter().map(|g| g.cluster).collect();
                starts.sort_unstable();
                starts.dedup();
                let mut seen: Vec<u32> = Vec::new();
                for (gi, g) in glyphs.iter().enumerate() {
                    let c0 = g.cluster;
                    let c1 = starts.iter().copied().find(|&c| c > c0).unwrap_or(u32::try_from(r.end).ok()?);
                    let first = !seen.contains(&c0);
                    let cluster: Box<[u32]> = if first {
                        seen.push(c0);
                        let mut v = Vec::new();
                        let mut j = c0 as usize;
                        while j < c1 as usize {
                            let (cp, len) = cp_at(&t16, j);
                            v.push(cp);
                            j += len;
                        }
                        v.into_boxed_slice()
                    } else {
                        Box::new([])
                    };
                    let cp = cluster.first().copied().unwrap_or_else(|| cp_at(&t16, c0 as usize).0);
                    out.push(Placed {
                        face: Some(Arc::clone(&face)),
                        gid: g.gid,
                        cp,
                        x: pen + f64::from(g.x_offset) * k_px,
                        shaped: Some(Shaped { cluster, dy: f64::from(g.y_offset) * k_px }),
                    });
                    pen += f64::from(g.x_advance) * k_px;
                    // the letter spacing after each cluster (the canvas adds it per character)
                    let last_of_cluster = glyphs.get(gi + 1).is_none_or(|n| n.cluster != c0);
                    if last_of_cluster && spacing_px != 0.0 {
                        let mut chars = 0usize;
                        let mut j = c0 as usize;
                        while j < c1 as usize {
                            j += cp_at(&t16, j).1;
                            chars += 1;
                        }
                        pen += spacing_px * chars as f64;
                    }
                }
            }
        }
    }
    Some((out, pen))
}

/// The advance (em) of the one glyph the font makes of a sequence of emoji (`👨‍👩‍👧‍👦`, an emoji with a skin tone).
pub(crate) fn sequence_advance(face: &Face, sequence: &str) -> Option<f64> {
    let text: Vec<u16> = sequence.encode_utf16().collect();
    let req = ShapeRequest {
        text: &text,
        range: 0..u32::try_from(text.len()).ok()?,
        script: Script::COMMON,
        direction: Dir::Ltr,
        language: None,
        features: &[],
        cluster_level: ClusterLevel::MonotoneCharacters,
    };
    let mut glyphs: Vec<ShapedGlyph> = Vec::new();
    face.shape(&req, &mut ShapeScratch::new(), &mut glyphs).ok()?;
    match &glyphs[..] {
        [one] => Some(f64::from(one.x_advance) / f64::from(face.metrics().units_per_em)),
        _ => None,
    }
}

fn same_face(a: Option<&Arc<Face>>, b: Option<&Arc<Face>>) -> bool {
    match (a, b) {
        (Some(a), Some(b)) => Arc::ptr_eq(a, b),
        (None, None) => true,
        _ => false,
    }
}
