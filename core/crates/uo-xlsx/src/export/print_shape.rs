//! Right-to-left and complex-script cell text in the Excel-paginated PDF (front D, feature `shape`; record `uo-xlsx.md`
//! "Right-to-left text"): a line is ordered by the `uo_text::bidi` EXCEL preset with the cell's base direction (the reading
//! order, the first character for context), each visual run cut where the caller font that draws a character changes
//! (`Fonts::glyph_var`; a mark or a joiner stays in the font before it), itemized by script and shaped by
//! `uo_fonts::shape` (harfrust) in the level's direction. Each glyph advance is rounded to whole printer dots, as Excel's
//! GDI advances (`Fonts::width`). Glyphs come out left to right with their caller font, cluster text (ToUnicode through
//! `uo_pdf::PageWriter::shaped_glyphs`) and offsets.

use uo_fonts::shape::{ClusterLevel, Dir, ShapeItem, ShapeRequest, ShapeScratch, ShapedGlyph, itemize};
use uo_jsnum::math;
use uo_text::bidi::{BaseDirection, BidiParagraph, BidiRules, BidiScratch, Level, VisualRun, line_levels, line_visual_runs, resolve_utf16};

use super::print::Fonts;

/// One glyph of a shaped line.
pub(crate) struct LineGlyph {
    /// the caller font (`Fonts::vars`)
    pub var: usize,
    pub gid: u32,
    /// the cluster's text for the first glyph of a cluster, empty for the next ones
    pub cluster: Vec<u32>,
    /// dots from the line's start
    pub x: f64,
    /// dots up
    pub dy: f64,
}

/// The line needs this path: a right-to-left base, or a character that is right to left or of a complex script.
pub(crate) fn needs_shaping(text: &[u16], rtl: bool) -> bool {
    rtl || char::decode_utf16(text.iter().copied()).any(|c| {
        let cp = c.map_or(0xFFFD, u32::from);
        cp >= 0x0590
            && (crate::grid::is_complex(&[u16::try_from(cp).unwrap_or(0)])
                || matches!(
                    uo_text::bidi::bidi_class(cp),
                    uo_text::bidi::BidiClass::R | uo_text::bidi::BidiClass::AL | uo_text::bidi::BidiClass::AN
                ))
    })
}

fn continues(cp: u32) -> bool {
    matches!(cp, 0x200C | 0x200D | 0x034F | 0xFE00..=0xFE0F) || matches!(uo_text::bidi::bidi_class(cp), uo_text::bidi::BidiClass::NSM)
}

fn cp_at(t: &[u16], i: usize) -> (u32, usize) {
    match char::decode_utf16(t.get(i..).unwrap_or(&[]).iter().copied()).next() {
        Some(Ok(c)) => (u32::from(c), c.len_utf16()),
        _ => (0xFFFD, 1),
    }
}

/// The glyphs of a line in caller font `var` at `emp` dots per em, left to right, and the line's width (dots); `None` when a
/// font run could not be shaped (the caller draws the line one glyph per code point).
pub(crate) fn shape_line(fonts: &Fonts, var: usize, text: &[u16], emp: f64, rtl: bool) -> Option<(Vec<LineGlyph>, f64)> {
    let n = u32::try_from(text.len()).ok()?;
    let mut para = BidiParagraph::default();
    let mut bs = BidiScratch::new();
    let base = if rtl { BaseDirection::Rtl } else { BaseDirection::Ltr };
    resolve_utf16(text, base, &[], &[], &BidiRules::EXCEL, &mut bs, &mut para);
    let mut lv: Vec<Level> = Vec::new();
    line_levels(&para, 0..n, &mut bs, &mut lv);
    let levels: Vec<u8> = lv.iter().map(|l| l.number()).collect();
    let mut vruns: Vec<VisualRun> = Vec::new();
    line_visual_runs(&para, 0..n, &mut bs, &mut vruns);

    let mut out = Vec::with_capacity(text.len());
    let mut pen = 0.0f64;
    let mut scratch = ShapeScratch::new();
    let mut glyphs: Vec<ShapedGlyph> = Vec::new();
    let mut items: Vec<ShapeItem> = Vec::new();
    let mut fruns: Vec<(std::ops::Range<usize>, usize)> = Vec::new();
    for vr in &vruns {
        let odd = vr.level.is_rtl();
        fruns.clear();
        let (s, e) = (vr.range.start as usize, vr.range.end as usize);
        let mut i = s;
        while i < e {
            let (cp, len) = cp_at(text, i);
            let v = match fruns.last() {
                Some(&(_, prev)) if continues(cp) => prev,
                _ => fonts.glyph_var(var, cp),
            };
            match fruns.last_mut() {
                Some((r, pv)) if *pv == v => r.end = i + len,
                _ => fruns.push((i..i + len, v)),
            }
            i += len;
        }
        let order: Vec<usize> = if odd { (0..fruns.len()).rev().collect() } else { (0..fruns.len()).collect() };
        for k in order {
            let Some((range, v)) = fruns.get(k).cloned() else { continue };
            let face = &fonts.vars.get(v)?.face;
            let upem = f64::from(face.metrics().units_per_em.max(1));
            let kd = emp / upem;
            items.clear();
            itemize(
                text.get(range.clone()).unwrap_or(&[]),
                levels.get(range.clone()).unwrap_or(&[]),
                face.limits().max_shape_units,
                &mut items,
            );
            let item_order: Vec<usize> = if odd { (0..items.len()).rev().collect() } else { (0..items.len()).collect() };
            for ii in item_order {
                let Some(it) = items.get(ii) else { continue };
                let r = (range.start + it.range.start as usize)..(range.start + it.range.end as usize);
                glyphs.clear();
                let req = ShapeRequest {
                    text,
                    range: u32::try_from(r.start).ok()?..u32::try_from(r.end).ok()?,
                    script: it.script,
                    direction: Dir::of_level(it.level),
                    language: None,
                    features: &[],
                    cluster_level: ClusterLevel::MonotoneCharacters,
                };
                face.shape(&req, &mut scratch, &mut glyphs).ok()?;
                let mut starts: Vec<u32> = glyphs.iter().map(|g| g.cluster).collect();
                starts.sort_unstable();
                starts.dedup();
                let mut seen: Vec<u32> = Vec::new();
                for g in &glyphs {
                    let c0 = g.cluster;
                    let c1 = starts.iter().copied().find(|&c| c > c0).unwrap_or(u32::try_from(r.end).ok()?);
                    let cluster = if seen.contains(&c0) {
                        Vec::new()
                    } else {
                        seen.push(c0);
                        let mut v = Vec::new();
                        let mut j = c0 as usize;
                        while j < c1 as usize {
                            let (cp, len) = cp_at(text, j);
                            v.push(cp);
                            j += len;
                        }
                        v
                    };
                    out.push(LineGlyph {
                        var: v,
                        gid: g.gid,
                        cluster,
                        x: pen + f64::from(g.x_offset) * kd,
                        dy: f64::from(g.y_offset) * kd,
                    });
                    // whole dots per advance (Excel's GDI advances at the printer resolution)
                    pen += math::round(f64::from(g.x_advance) * kd);
                }
            }
        }
    }
    Some((out, pen))
}
