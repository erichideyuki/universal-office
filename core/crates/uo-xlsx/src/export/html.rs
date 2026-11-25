//! The converter's `xlsx/html.ts`: one `<table>` per sheet with inline styles (fills, borders, font, alignment), merges
//! as `colspan`/`rowspan`, column widths in pixels by the MDW formula. `full_document` wraps it in an HTML5 document.

use super::model::{
    Ctx, Grid, GridCell, GridRow, Scope, at, build_grid, col_widths_px, fill_color, push_num, push_units, row_heights_pt, select_sheets,
    worksheet,
};
use super::{ExportError, ExportOptions};
use crate::book::Book;
use crate::read::model::{BorderEdge, Styles};

/// `escapeHtml` (`&`, `<`, `>`, `"`) and, for a cell text, the line breaks as `<br>` (`htmlText`).
pub(crate) fn push_html(out: &mut String, units: &[u16], breaks: bool) {
    let mut start = 0;
    let mut i = 0;
    while let Some(&u) = units.get(i) {
        let (rep, len) = match u {
            0x26 => ("&amp;", 1),
            0x3C => ("&lt;", 1),
            0x3E => ("&gt;", 1),
            0x22 => ("&quot;", 1),
            0x0D if breaks => ("<br>", if units.get(i + 1) == Some(&0x0A) { 2 } else { 1 }),
            0x0A if breaks => ("<br>", 1),
            _ => {
                i += 1;
                continue;
            }
        };
        push_units(out, units.get(start..i).unwrap_or(&[]));
        out.push_str(rep);
        i += len;
        start = i;
    }
    push_units(out, units.get(start..).unwrap_or(&[]));
}

/// `borderCss`: an approximate CSS border per OOXML edge style.
fn border_css(out: &mut String, edge: &BorderEdge) {
    let style = if edge.style.is_empty() { "thin" } else { edge.style.as_str() };
    out.push_str(match style {
        "thin" | "hair" => "1px solid",
        "dotted" => "1px dotted",
        "dashed" | "dashDot" | "dashDotDot" => "1px dashed",
        "medium" => "2px solid",
        "mediumDashed" | "mediumDashDot" | "mediumDashDotDot" | "slantDashDot" => "2px dashed",
        "thick" => "3px solid",
        "double" => "3px double",
        _ => "1px solid",
    });
    out.push(' ');
    out.push_str(&edge.color);
}

/// `cellCss`: the inline CSS of a cell from its format (fill, borders, font, alignment).
fn cell_css(out: &mut String, gc: Option<&GridCell>, styles: &Styles) {
    let mut parts: Vec<String> = Vec::new();
    let xf = gc.and_then(|g| g.xf).and_then(|s| at(&styles.cell_xfs, s));
    let font = xf.and_then(|x| at(&styles.fonts, x.font_id));
    if let Some(bg) = fill_color(xf.and_then(|x| at(&styles.fills, x.fill_id)))
        && !bg.is_empty()
    {
        parts.push(format!("background-color:{bg}"));
    }
    if let Some(border) = xf.and_then(|x| at(&styles.borders, x.border_id)) {
        for (name, e) in [("top", &border.top), ("right", &border.right), ("bottom", &border.bottom), ("left", &border.left)] {
            if let Some(e) = e {
                let mut s = format!("border-{name}:");
                border_css(&mut s, e);
                parts.push(s);
            }
        }
    }
    if font.is_some_and(|f| f.bold) {
        parts.push("font-weight:700".to_owned());
    }
    if font.is_some_and(|f| f.italic) {
        parts.push("font-style:italic".to_owned());
    }
    if let Some(size) = font.and_then(|f| f.size) {
        let mut s = String::from("font-size:");
        push_num(&mut s, size);
        s.push_str("pt");
        parts.push(s);
    }
    if let Some(name) = font.and_then(|f| f.name.as_deref()).filter(|n| !n.is_empty()) {
        parts.push(format!("font-family:'{name}'"));
    }
    let mut deco: Vec<&str> = Vec::new();
    if font.is_some_and(|f| f.underline) {
        deco.push("underline");
    }
    if font.is_some_and(|f| f.strike) {
        deco.push("line-through");
    }
    if !deco.is_empty() {
        parts.push(format!("text-decoration:{}", deco.join(" ")));
    }
    // the format's colour ([Red] on negatives) wins over the font's
    let color = gc.and_then(|g| g.color.as_deref()).or_else(|| font.and_then(|f| f.color.as_deref()));
    if let Some(c) = color.filter(|c| !c.is_empty()) {
        parts.push(format!("color:{c}"));
    }
    // alignment: the format's; General puts numbers and dates on the right
    let mut ha = xf.and_then(|x| x.horizontal.as_deref()).filter(|h| !h.is_empty());
    match ha {
        Some("general") => ha = None,
        Some("centerContinuous") => ha = Some("center"),
        Some("fill") => ha = Some("left"),
        _ => {}
    }
    if ha.is_none() && gc.is_some_and(|g| g.numeric) {
        ha = Some("right");
    }
    if let Some(h) = ha {
        parts.push(format!("text-align:{h}"));
    }
    match xf.and_then(|x| x.vertical.as_deref()) {
        Some("top") => parts.push("vertical-align:top".to_owned()),
        Some("center") => parts.push("vertical-align:middle".to_owned()),
        _ => {}
    }
    if xf.is_some_and(|x| x.wrap_text) {
        parts.push("white-space:pre-wrap".to_owned());
    }
    out.push_str(&parts.join(";"));
}

fn sheet_to_html(out: &mut String, ctx: &mut Ctx<'_>, grid: &mut Grid, heading: bool) -> Result<(), ExportError> {
    let book = ctx.book;
    let styles = ctx.styles();
    if heading {
        out.push_str("<h2>");
        push_html(out, &grid.name.encode_utf16().collect::<Vec<_>>(), false);
        out.push_str("</h2>\n");
    }
    out.push_str("<table style=\"border-collapse:collapse;font-family:'Aptos Narrow',Calibri,sans-serif;font-size:11pt\">");
    if grid.col_count > 0 {
        out.push_str("\n<colgroup>");
        for w in col_widths_px(worksheet(book, grid.index), grid.col_count) {
            out.push_str("<col style=\"width:");
            push_num(out, w);
            out.push_str("px\">");
        }
        out.push_str("</colgroup>");
    }
    let heights = row_heights_pt(book, grid.index, grid.row_count)?;
    out.push_str("\n<tbody>");
    let mut row = GridRow::new();
    let mut css = String::new();
    for r in 1..=grid.row_count {
        row.load(ctx, grid, r);
        out.push_str("\n<tr style=\"height:");
        push_num(out, heights.get(r as usize - 1).copied().unwrap_or(0.0));
        out.push_str("pt\">");
        for c in 1..=grid.col_count {
            let merge = grid.merge_at(r, c);
            if let Some(m) = merge
                && (m.r0 != f64::from(r) || m.c0 != f64::from(c))
            {
                continue; // absorbed
            }
            let gc = row.get(c);
            out.push_str("<td");
            if let Some(m) = merge {
                let colspan = m.c1 - m.c0 + 1.0;
                let rowspan = m.r1 - m.r0 + 1.0;
                if colspan > 1.0 {
                    out.push_str(" colspan=\"");
                    push_num(out, colspan);
                    out.push('"');
                }
                if rowspan > 1.0 {
                    out.push_str(" rowspan=\"");
                    push_num(out, rowspan);
                    out.push('"');
                }
            }
            css.clear();
            cell_css(&mut css, gc, styles);
            if !css.is_empty() {
                out.push_str(" style=\"");
                out.push_str(&css);
                out.push('"');
            }
            out.push('>');
            if let Some(g) = gc {
                push_html(out, &g.text, true);
            }
            out.push_str("</td>");
        }
        out.push_str("</tr>");
    }
    out.push_str("\n</tbody>\n</table>");
    Ok(())
}

pub(crate) fn to_html(book: &mut Book, opts: &ExportOptions, full_document: bool) -> Result<String, ExportError> {
    let sheets = select_sheets(book, &opts.sheet, Scope::All)?;
    let loc = opts.locale.clone().unwrap_or_else(|| uo_numfmt::pt_br().clone());
    let book: &Book = book;
    let mut ctx = Ctx::new(book, &loc);
    let heading = sheets.len() > 1;
    let mut out = String::new();
    if full_document {
        out.push_str("<!DOCTYPE html>\n<html lang=\"pt-BR\">\n<head><meta charset=\"utf-8\"><title>Planilha</title></head>\n<body>\n");
    }
    for (i, sel) in sheets.iter().enumerate() {
        if i > 0 {
            out.push('\n');
        }
        let mut grid = build_grid(book, sel, &opts.limits)?;
        sheet_to_html(&mut out, &mut ctx, &mut grid, heading)?;
    }
    if full_document {
        out.push_str("\n</body>\n</html>");
    }
    Ok(out)
}
