//! The converter's `xlsx/pdf.ts`: the sheet grid on A4 pages (portrait, landscape when the columns do not fit, as
//! Excel's basic print), column widths MDW px → pt, row heights in pt, General alignment, solid fills, straight borders;
//! pages break by ROWS; hidden rows and columns are left out. The fonts are the caller's TrueType files (no base-14),
//! read by the converter's font program (`sfnt.ts` = `uo_fonts::FontProgram`) and embedded by `uo-pdf` (Type0,
//! Identity-H, subset). Not Excel's print layout: record "Export (as built)".

use std::collections::HashSet;

use uo_fonts::FontLimits;
use uo_pdf::{FontId, GlyphOptions, PdfColor, PdfDocument, PlacedGlyph, hex_color};

use super::model::{
    Ctx, Grid, GridRow, Scope, at, build_grid, col_widths_px, fill_color, hidden_cols, hidden_rows, row_heights_pt, select_sheets,
    worksheet,
};
use super::{ExportError, PdfOptions};
use crate::book::Book;
use crate::read::model::{BorderEdge, Font};

/// A4 in points (210 × 297 mm).
const A4_W: f64 = 595.276;
const A4_H: f64 = 841.89;
/// Horizontal padding of a cell (about Excel's 3 px).
const CELL_PAD: f64 = 2.25;
/// Vertical slack of the text (Excel's bottom alignment).
const CELL_VPAD: f64 = 1.5;
/// Most `#` of a numeric cell that does not fit: V8's string limit (`'#'.repeat(n)` throws past it).
const MAX_HASHES: f64 = 536_870_888.0;

struct Variant {
    bold: bool,
    italic: bool,
    program: uo_fonts::FontProgram,
    font: FontId,
}

/// `borderStroke`: width in pt and dash per OOXML edge style.
fn border_stroke(edge: &BorderEdge) -> (f64, &'static [f64]) {
    match edge.style.as_str() {
        "hair" => (0.5, &[]),
        "dotted" => (0.75, &[1.0, 1.0]),
        "dashed" | "dashDot" | "dashDotDot" => (0.75, &[3.0, 2.0]),
        "medium" => (1.5, &[]),
        "mediumDashed" | "mediumDashDot" | "mediumDashDotDot" | "slantDashDot" => (1.5, &[3.0, 2.0]),
        "thick" | "double" => (2.25, &[]),
        _ => (0.75, &[]),
    }
}

/// `textWidthPt`: the advance of a text (code points; a lone surrogate is its own code point) in points.
fn text_width_pt(text: &[u16], program: &uo_fonts::FontProgram, size: f64) -> f64 {
    let mut units = 0.0;
    for cp in code_points(text) {
        units += f64::from(program.advance_width(program.glyph_id(cp)));
    }
    (units * size) / f64::from(program.units_per_em())
}

/// `for (const ch of text) ch.codePointAt(0)`.
fn code_points(text: &[u16]) -> impl Iterator<Item = u32> + '_ {
    char::decode_utf16(text.iter().copied()).map(|r| match r {
        Ok(c) => c as u32,
        Err(e) => u32::from(e.unpaired_surrogate()),
    })
}

fn pick(variants: &[Variant], bold: bool, italic: bool) -> Option<&Variant> {
    variants
        .iter()
        .find(|v| v.bold == bold && v.italic == italic)
        .or_else(|| variants.iter().find(|v| !v.bold && !v.italic))
        .or_else(|| variants.first())
}

pub(crate) fn to_pdf(book: &mut Book, opts: &PdfOptions) -> Result<Vec<u8>, ExportError> {
    if opts.fonts.is_empty() {
        return Err(ExportError::NoFonts);
    }
    let base = &opts.base;
    let margin = opts.margin_pt.unwrap_or(36.0);
    let mut doc = PdfDocument::new(Vec::new(), true);
    let mut variants = Vec::with_capacity(opts.fonts.len());
    for (i, f) in opts.fonts.iter().enumerate() {
        let program =
            uo_fonts::FontProgram::parse(f.bytes.clone(), &FontLimits::default()).map_err(|e| ExportError::Font(format!("{e:?}")))?;
        let name = f.name.clone().unwrap_or_else(|| format!("Font{i}"));
        let font = doc.embed_font(&name, f.bytes.clone(), super::EmbeddedProgram::new(program.clone(), opts));
        variants.push(Variant { bold: f.bold, italic: f.italic, program, font });
    }
    let sheets = select_sheets(book, &base.sheet, Scope::All)?;
    let loc = base.locale.clone().unwrap_or_else(|| uo_numfmt::pt_br().clone());
    let book: &Book = book;
    let mut ctx = Ctx::new(book, &loc);
    for sel in &sheets {
        let mut grid = build_grid(book, sel, &base.limits)?;
        render_sheet(&mut doc, &mut ctx, &mut grid, margin, &variants)?;
    }
    Ok(doc.build()?)
}

/// The geometry of one sheet.
struct Layout {
    widths: Vec<f64>,
    /// `xs[c - 1]` = left edge of column c; `xs[c]` = its right edge.
    xs: Vec<f64>,
    heights: Vec<f64>,
    hid_cols: Vec<bool>,
    margin: f64,
    page_h: f64,
}

fn render_sheet(
    doc: &mut PdfDocument<Vec<u8>>,
    ctx: &mut Ctx<'_>,
    grid: &mut Grid,
    margin: f64,
    variants: &[Variant],
) -> Result<(), ExportError> {
    if grid.row_count == 0 || grid.col_count == 0 {
        return Ok(()); // an empty sheet: no page
    }
    let book = ctx.book;
    let ws = worksheet(book, grid.index);
    // MDW px → pt; hidden columns are zero wide
    let mut widths: Vec<f64> = col_widths_px(ws, grid.col_count).into_iter().map(|px| (px * 72.0) / 96.0).collect();
    let hid_cols = hidden_cols(ws, grid.col_count);
    for (w, &h) in widths.iter_mut().zip(hid_cols.iter()) {
        if h {
            *w = 0.0;
        }
    }
    let heights = row_heights_pt(book, grid.index, grid.row_count)?;
    let hid_rows: HashSet<u32> = hidden_rows(book, grid.index)?;

    // landscape when the grid does not fit in portrait
    let total_w = widths.iter().fold(0.0, |a, &b| a + b);
    let landscape = total_w > A4_W - 2.0 * margin;
    let (page_w, page_h) = if landscape { (A4_H, A4_W) } else { (A4_W, A4_H) };
    let content_h = page_h - 2.0 * margin;

    let mut xs = Vec::with_capacity(widths.len() + 1);
    xs.push(margin);
    for (k, &w) in widths.iter().enumerate() {
        let prev = xs.get(k).copied().unwrap_or(margin);
        xs.push(prev + w);
    }

    // pages by visible rows, greedy, at least one row per page
    let mut pages: Vec<Vec<u32>> = Vec::new();
    let mut cur: Vec<u32> = Vec::new();
    let mut used = 0.0;
    for r in 1..=grid.row_count {
        if hid_rows.contains(&r) {
            continue;
        }
        let h = heights.get(r as usize - 1).copied().unwrap_or(0.0);
        if !cur.is_empty() && used + h > content_h {
            pages.push(std::mem::take(&mut cur));
            used = 0.0;
        }
        cur.push(r);
        used += h;
    }
    if !cur.is_empty() {
        pages.push(cur);
    }

    let lay = Layout { widths, xs, heights, hid_cols, margin, page_h };
    for rows in &pages {
        let mut page = doc.add_page(page_w, page_h);
        let drawn = draw_page(&mut page, ctx, grid, rows, &lay, variants);
        page.finish()?;
        drawn?;
    }
    Ok(())
}

struct CellBox {
    r: u32,
    c: u32,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    xf: Option<f64>,
    text: Vec<u16>,
    color: Option<String>,
    numeric: bool,
    merged: bool,
}

fn draw_page(
    page: &mut uo_pdf::PageWriter<'_, Vec<u8>>,
    ctx: &mut Ctx<'_>,
    grid: &mut Grid,
    rows: &[u32],
    lay: &Layout,
    variants: &[Variant],
) -> Result<(), ExportError> {
    let styles = ctx.styles();
    let page_bottom = lay.page_h - lay.margin;
    let xs = |k: f64| -> f64 { uo_jsnum::conv::js_index(k, lay.xs.len()).and_then(|i| lay.xs.get(i)).copied().unwrap_or(f64::NAN) };
    let height = |r: f64| -> f64 {
        uo_jsnum::conv::js_index(r - 1.0, lay.heights.len()).and_then(|i| lay.heights.get(i)).copied().unwrap_or(f64::NAN)
    };

    // the top of each row of this page
    let mut y_of: Vec<(u32, f64)> = Vec::with_capacity(rows.len());
    let mut y = lay.margin;
    for &r in rows {
        y_of.push((r, y));
        y += height(f64::from(r));
    }

    let mut boxes: Vec<CellBox> = Vec::new();
    // the displayed cells of each row of the page (the text pass reads the next cells of a row)
    let mut row_cells: Vec<GridRow> = Vec::with_capacity(rows.len());
    for &(r, y_top) in &y_of {
        let mut row = GridRow::new();
        row.load(ctx, grid, r);
        for c in 1..=grid.col_count {
            if lay.hid_cols.get(c as usize - 1).copied().unwrap_or(false) {
                continue;
            }
            let merge = grid.merge_at(r, c);
            // absorbed: only the top-left cell draws (a merge starting on an earlier page is blank here)
            if let Some(m) = merge
                && (m.r0 != f64::from(r) || m.c0 != f64::from(c))
            {
                continue;
            }
            let gc = row.get(c);
            let x = xs(f64::from(c) - 1.0);
            let mut w = lay.widths.get(c as usize - 1).copied().unwrap_or(f64::NAN);
            let mut h = height(f64::from(r));
            if let Some(m) = merge {
                w = xs(m.c1) - xs(m.c0 - 1.0);
                h = 0.0;
                let mut rr = m.r0;
                while rr <= m.r1 {
                    h += height(rr);
                    rr += 1.0;
                }
                h = uo_jsnum::math::min(h, page_bottom - y_top); // never past the page
            }
            if w <= 0.0 || h <= 0.0 {
                continue;
            }
            boxes.push(CellBox {
                r,
                c,
                x,
                y: y_top,
                w,
                h,
                xf: gc.and_then(|g| g.xf),
                text: gc.map(|g| g.text.clone()).unwrap_or_default(),
                color: gc.and_then(|g| g.color.clone()),
                numeric: gc.is_some_and(|g| g.numeric),
                merged: merge.is_some(),
            });
        }
        row_cells.push(row);
    }

    // pass 1: fills
    for b in &boxes {
        let xf = b.xf.and_then(|s| at(&styles.cell_xfs, s));
        if let Some(bg) = fill_color(xf.and_then(|x| at(&styles.fills, x.fill_id)))
            && !bg.is_empty()
        {
            page.fill_rect(b.x, b.y, b.w, b.h, &hex_color(bg));
        }
    }

    // pass 2: borders
    for b in &boxes {
        let xf = b.xf.and_then(|s| at(&styles.cell_xfs, s));
        let Some(border) = xf.and_then(|x| at(&styles.borders, x.border_id)) else { continue };
        let mut edge = |e: &Option<BorderEdge>, x0: f64, y0: f64, x1: f64, y1: f64| {
            if let Some(e) = e {
                let (width, dash) = border_stroke(e);
                page.line(x0, y0, x1, y1, &hex_color(&e.color), width, dash);
            }
        };
        edge(&border.top, b.x, b.y, b.x + b.w, b.y);
        edge(&border.bottom, b.x, b.y + b.h, b.x + b.w, b.y + b.h);
        edge(&border.left, b.x, b.y, b.x, b.y + b.h);
        edge(&border.right, b.x + b.w, b.y, b.x + b.w, b.y + b.h);
    }

    // pass 3: text
    for b in &boxes {
        if b.text.is_empty() {
            continue;
        }
        let xf = b.xf.and_then(|s| at(&styles.cell_xfs, s));
        let font: Option<&Font> = xf.and_then(|x| at(&styles.fonts, x.font_id));
        let Some(variant) = pick(variants, font.is_some_and(|f| f.bold), font.is_some_and(|f| f.italic)) else { continue };
        let size = font.and_then(|f| f.size).unwrap_or(11.0);
        // the format's colour ([Red]) wins over the font's
        let color: PdfColor = hex_color(b.color.as_deref().or_else(|| font.and_then(|f| f.color.as_deref())).unwrap_or("#000000"));
        // the first line only (no wrap in v1)
        let first_len = b.text.iter().position(|&u| u == 0x0A || u == 0x0D).unwrap_or(b.text.len());
        let mut text: Vec<u16> = b.text.get(..first_len).unwrap_or(&[]).to_vec();
        let mut text_w = text_width_pt(&text, &variant.program, size);

        // a number that does not fit becomes "####" (as Excel): truncated digits mislead
        if b.numeric && text_w > b.w - 2.0 * CELL_PAD {
            let hash_w = text_width_pt(&[u16::from(b'#')], &variant.program, size);
            let n = uo_jsnum::math::floor((b.w - 2.0 * CELL_PAD) / hash_w);
            if n <= 0.0 {
                continue;
            }
            // `'#'.repeat(n)`: NaN repeats nothing; past the V8 string limit (or infinite) the TS throws a RangeError
            if n > MAX_HASHES {
                return Err(ExportError::Limit("hash fill of a cell"));
            }
            let count = if n.is_nan() { 0 } else { uo_jsnum::conv::to_uint32(n) as usize };
            text = vec![u16::from(b'#'); count];
            text_w = hash_w * n;
        }

        // alignment: the format's; General puts numbers and dates on the right
        let mut ha = xf.and_then(|x| x.horizontal.as_deref()).filter(|h| !h.is_empty());
        match ha {
            Some("general" | "fill") => ha = None,
            Some("centerContinuous") => ha = Some("center"),
            _ => {}
        }
        let ha = ha.unwrap_or(if b.numeric { "right" } else { "left" });

        let start_x = match ha {
            "right" => b.x + b.w - CELL_PAD - text_w,
            "center" => b.x + (b.w - text_w) / 2.0,
            _ => b.x + CELL_PAD,
        };

        // a left-aligned text runs over the empty cells after it (as Excel)
        let mut clip_right = b.x + b.w - CELL_PAD;
        if ha == "left" && !b.merged && text_w > b.w - 2.0 * CELL_PAD {
            let row = y_of.iter().position(|&(r, _)| r == b.r).and_then(|k| row_cells.get(k));
            let mut cc = b.c + 1;
            while cc <= grid.col_count {
                let next = row.and_then(|g| g.get(cc));
                if next.is_some_and(|n| !n.text.is_empty()) || grid.merge_at(b.r, cc).is_some() {
                    break;
                }
                clip_right = xs(f64::from(cc));
                cc += 1;
            }
        }
        let clip_left = if ha == "left" { b.x } else { b.x - 0.01 };
        // baseline: Excel's bottom alignment (centre or top when asked)
        let upem = f64::from(variant.program.units_per_em());
        let asc = (f64::from(variant.program.ascender()) / upem) * size;
        let desc = (-f64::from(variant.program.descender()) / upem) * size;
        let baseline = match xf.and_then(|x| x.vertical.as_deref()) {
            Some("top") => b.y + CELL_VPAD + asc,
            Some("center") => b.y + (b.h - asc - desc) / 2.0 + asc,
            _ => b.y + b.h - CELL_VPAD - desc,
        };

        let mut glyphs: Vec<PlacedGlyph> = Vec::new();
        let mut pen = start_x;
        for cp in code_points(&text) {
            let Some(enc) = page.encode(variant.font, cp) else { continue };
            let adv = (enc.advance_width * size) / upem;
            if pen >= clip_left && pen + adv <= clip_right + 0.01 {
                glyphs.push(PlacedGlyph { gid: enc.gid, code_point: cp, x_pt: pen, baseline_from_top_pt: baseline });
            }
            pen += adv;
        }
        if !glyphs.is_empty() {
            page.glyphs(variant.font, size, &color, &glyphs, &GlyphOptions::default());
        }
    }
    Ok(())
}
