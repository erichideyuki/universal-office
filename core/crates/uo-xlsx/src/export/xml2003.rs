//! `xml2003.ts`: SpreadsheetML 2003, the classic "XML Spreadsheet" Excel opens natively. v1 of the TS: typed values
//! (`ss:Type` Number/String/Boolean/DateTime/Error), the OOXML format code as `ss:Format`, basic styles (bold, italic,
//! underline, size, colour, font, solid fill, alignment), column widths and row heights in points, merges. No formulas
//! (they are R1C1 there): the cached value, as the CSV.

use std::collections::HashMap;

use super::cellvalue::{TypedKind, iso_date_time};
use super::model::{
    Ctx, MergeIndex, PosMap, RowEl, Scope, at, col_width_px, for_each_row, pos_key, push_num, ref_pos, select_sheets, sheet_ix, ts_cell,
    typed_merges, worksheet,
};
use super::ods::{push_esc, push_esc_str};
use super::{ExportError, ExportOptions};
use crate::book::Book;

/// `colWidthPt`: the MDW pixels as points, to two decimals (`Math.round(px * 72 / 96 * 100) / 100`).
fn col_width_pt(width: f64) -> f64 {
    uo_jsnum::math::round(((col_width_px(width) * 72.0) / 96.0) * 100.0) / 100.0
}

/// `s[0].toUpperCase() + s.slice(1)` (the first UTF-16 unit upper-cased).
fn capitalize(s: &str) -> String {
    let mut chars = s.chars();
    match chars.next() {
        // an astral first character: `s[0]` is a lone surrogate, which `toUpperCase` keeps
        Some(c) if (c as u32) < 0x10000 => c.to_uppercase().chain(chars).collect(),
        _ => s.to_owned(),
    }
}

/// A JS number truthy as a boolean (not 0, -0 or NaN).
fn truthy(x: f64) -> bool {
    x != 0.0 && !x.is_nan()
}

pub(crate) fn to_xml2003(book: &mut Book, opts: &ExportOptions) -> Result<String, ExportError> {
    let sheets = select_sheets(book, &opts.sheet, Scope::All)?;
    let loc = opts.locale.clone().unwrap_or_else(|| uo_numfmt::pt_br().clone());
    let book: &Book = book;
    let ctx = Ctx::new(book, &loc);
    let styles = &book.styles;

    // the `s` of every cell of the selected sheets (`usedStyles`)
    let mut used: Vec<f64> = Vec::new();
    let mut used_nan = false;
    {
        let mut seen: std::collections::HashSet<u64> = std::collections::HashSet::new();
        for sel in &sheets {
            let ix = sheet_ix(sel.index);
            for_each_row(book, ix, |el| {
                for &src in &el.cells {
                    if let Some(s) = ts_cell(book, ix, el.row0, src).and_then(|c| c.style()) {
                        if s.is_nan() {
                            used_nan = true;
                        } else if seen.insert((s + 0.0).to_bits()) {
                            used.push(s + 0.0);
                        }
                    }
                }
                Ok(())
            })?;
        }
    }
    used.sort_by(f64::total_cmp);
    let is_used = |s: f64| if s.is_nan() { used_nan } else { used.binary_search_by(|x| x.total_cmp(&(s + 0.0))).is_ok() };

    let mut style_xml = String::new();
    for &idx in &used {
        let Some(xf) = at(&styles.cell_xfs, idx) else { continue };
        let font = at(&styles.fonts, xf.font_id);
        let fill = at(&styles.fills, xf.fill_id);
        let code = styles.num_fmts.iter().find(|(k, _)| *k == xf.num_fmt_id || (k.is_nan() && xf.num_fmt_id.is_nan())).map(|(_, c)| c);
        style_xml.push_str("<Style ss:ID=\"s");
        push_num(&mut style_xml, idx);
        style_xml.push_str("\">");
        if let Some(font) = font {
            let mut fa: Vec<String> = Vec::new();
            if font.bold {
                fa.push("ss:Bold=\"1\"".to_owned());
            }
            if font.italic {
                fa.push("ss:Italic=\"1\"".to_owned());
            }
            if font.underline {
                fa.push("ss:Underline=\"Single\"".to_owned());
            }
            if let Some(s) = font.size.filter(|s| truthy(*s)) {
                let mut t = String::from("ss:Size=\"");
                push_num(&mut t, s);
                t.push('"');
                fa.push(t);
            }
            if let Some(c) = font.color.as_deref().filter(|c| !c.is_empty()) {
                fa.push(format!("ss:Color=\"{c}\""));
            }
            if let Some(n) = font.name.as_deref().filter(|n| !n.is_empty()) {
                let mut t = String::from("ss:FontName=\"");
                push_esc_str(&mut t, n, true);
                t.push('"');
                fa.push(t);
            }
            if !fa.is_empty() {
                style_xml.push_str("<Font ");
                style_xml.push_str(&fa.join(" "));
                style_xml.push_str("/>");
            }
        }
        if let Some(fill) = fill
            && fill.pattern.as_deref() == Some("solid")
            && let Some(fg) = fill.fg_color.as_deref().filter(|c| !c.is_empty())
        {
            style_xml.push_str("<Interior ss:Color=\"");
            style_xml.push_str(fg);
            style_xml.push_str("\" ss:Pattern=\"Solid\"/>");
        }
        let h = xf.horizontal.as_deref().filter(|s| !s.is_empty());
        let v = xf.vertical.as_deref().filter(|s| !s.is_empty());
        if h.is_some() || v.is_some() {
            let mut aa: Vec<String> = Vec::new();
            if let Some(h) = h {
                aa.push(format!("ss:Horizontal=\"{}\"", capitalize(h)));
            }
            if let Some(v) = v {
                aa.push(format!("ss:Vertical=\"{}\"", capitalize(v)));
            }
            style_xml.push_str("<Alignment ");
            style_xml.push_str(&aa.join(" "));
            style_xml.push_str("/>");
        }
        if let Some(code) = code.filter(|c| !c.is_empty()) {
            style_xml.push_str("<NumberFormat ss:Format=\"");
            push_esc_str(&mut style_xml, code, true);
            style_xml.push_str("\"/>");
        }
        style_xml.push_str("</Style>");
    }

    // implicit date styles (a date cell without a style of its own), one per code
    let mut date_styles: HashMap<Vec<u16>, u32> = HashMap::new();
    let mut ws_xml = String::new();
    for sel in &sheets {
        let ix = sheet_ix(sel.index);
        let ws = worksheet(book, sel.index);
        let merges = typed_merges(ws)?;
        let mut span_at: PosMap<(f64, f64)> = PosMap::new();
        for m in &merges {
            span_at.insert(pos_key(m.c0, m.r0), (m.c1 - m.c0, m.r1 - m.r0));
        }
        let mut covered = MergeIndex::new(merges);

        ws_xml.push_str("<Worksheet ss:Name=\"");
        push_esc_str(&mut ws_xml, &sel.name, true);
        ws_xml.push_str("\"><Table>");
        for cd in &ws.cols {
            let Some(w) = cd.width else { continue };
            ws_xml.push_str("<Column ss:Index=\"");
            push_num(&mut ws_xml, cd.min);
            ws_xml.push('"');
            if cd.max > cd.min {
                ws_xml.push_str(" ss:Span=\"");
                push_num(&mut ws_xml, cd.max - cd.min);
                ws_xml.push('"');
            }
            ws_xml.push_str(" ss:Width=\"");
            push_num(&mut ws_xml, col_width_pt(w));
            ws_xml.push_str("\" ss:AutoFitWidth=\"0\"/>");
        }

        // the row elements sorted by `r` (stable): in file order unless the sheet records one
        let ordered = book.store.sheet(ix).and_then(|s| s.file_order.as_ref()).map(|fo| {
            let mut idx: Vec<usize> = (0..fo.rows.len()).collect();
            idx.sort_by_key(|&i| fo.rows.get(i).map_or(0, |r| r.row));
            idx
        });
        let mut last_row = 0.0f64;
        let mut emit = |el: &RowEl, out: &mut String| -> Result<(), ExportError> {
            let r = f64::from(el.row0) + 1.0;
            out.push_str("<Row");
            if r != last_row + 1.0 {
                out.push_str(" ss:Index=\"");
                push_num(out, r);
                out.push('"');
            }
            last_row = r;
            if let Some(h) = el.height() {
                out.push_str(" ss:Height=\"");
                push_num(out, h);
                out.push_str("\" ss:AutoFitHeight=\"0\"");
            }
            out.push('>');
            let mut last_col = 0.0f64;
            for &src in &el.cells {
                let (col, _) = ref_pos(book, ix, el.row0, src);
                if covered.covered(r, col) {
                    continue;
                }
                let Some(cell) = ts_cell(book, ix, el.row0, src) else { continue };
                let tv = ctx.typed(Some(&cell));
                out.push_str("<Cell");
                if col != last_col + 1.0 {
                    out.push_str(" ss:Index=\"");
                    push_num(out, col);
                    out.push('"');
                }
                last_col = col;
                if let Some(&(across, down)) = span_at.get(&pos_key(col, r)) {
                    if truthy(across) {
                        out.push_str(" ss:MergeAcross=\"");
                        push_num(out, across);
                        out.push('"');
                    }
                    if truthy(down) {
                        out.push_str(" ss:MergeDown=\"");
                        push_num(out, down);
                        out.push('"');
                    }
                }
                let mut has_style = false;
                if let Some(s) = cell.style()
                    && is_used(s)
                {
                    out.push_str(" ss:StyleID=\"s");
                    push_num(out, s);
                    out.push('"');
                    has_style = true;
                }
                let mut data = String::new();
                match tv.kind {
                    TypedKind::Number => {
                        data.push_str("<Data ss:Type=\"Number\">");
                        push_num(&mut data, tv.num);
                        data.push_str("</Data>");
                    }
                    TypedKind::Date | TypedKind::Time => {
                        let serial = if book.workbook.date1904 { tv.num + 1462.0 } else { tv.num };
                        data.push_str("<Data ss:Type=\"DateTime\">");
                        data.push_str(&iso_date_time(serial));
                        data.push_str(".000</Data>");
                        // a DateTime without a number format shows as a serial: give it one
                        if !has_style {
                            let code = ctx.code(cell.style()).to_vec();
                            let n = date_styles.len();
                            let sid = match date_styles.get(&code) {
                                Some(&id) => id,
                                None => {
                                    let id = u32::try_from(n + 1).unwrap_or(u32::MAX);
                                    style_xml.push_str("<Style ss:ID=\"d");
                                    style_xml.push_str(&id.to_string());
                                    style_xml.push_str("\"><NumberFormat ss:Format=\"");
                                    push_esc(&mut style_xml, &code, true);
                                    style_xml.push_str("\"/></Style>");
                                    date_styles.insert(code, id);
                                    id
                                }
                            };
                            out.push_str(" ss:StyleID=\"d");
                            out.push_str(&sid.to_string());
                            out.push('"');
                        }
                    }
                    TypedKind::Boolean => {
                        data.push_str("<Data ss:Type=\"Boolean\">");
                        data.push(if tv.boolean { '1' } else { '0' });
                        data.push_str("</Data>");
                    }
                    TypedKind::Error => {
                        data.push_str("<Data ss:Type=\"Error\">");
                        push_esc(&mut data, &tv.text, false);
                        data.push_str("</Data>");
                    }
                    TypedKind::String => {
                        data.push_str("<Data ss:Type=\"String\">");
                        push_esc(&mut data, &tv.text, false);
                        data.push_str("</Data>");
                    }
                    TypedKind::Empty => {}
                }
                out.push('>');
                out.push_str(&data);
                out.push_str("</Cell>");
            }
            out.push_str("</Row>");
            Ok(())
        };
        match ordered {
            None => for_each_row(book, ix, |el| emit(el, &mut ws_xml))?,
            Some(idx) => {
                let Some(fo) = book.store.sheet(ix).and_then(|s| s.file_order.as_ref()) else { continue };
                let mut el = RowEl::default();
                for i in idx {
                    let Some(fr) = fo.rows.get(i) else { continue };
                    el.row0 = fr.row;
                    el.meta = fr.meta;
                    el.cells.clear();
                    el.cells.extend(fr.cells.iter().map(|&item| {
                        if item & uo_calc::load::FileRow::SHADOW != 0 {
                            super::model::Src::Shadow(item & !uo_calc::load::FileRow::SHADOW)
                        } else {
                            super::model::Src::Live(item)
                        }
                    }));
                    emit(&el, &mut ws_xml)?;
                }
            }
        }
        ws_xml.push_str("</Table></Worksheet>");
    }

    // the head goes in front of the worksheets in place: the document is never held twice
    let mut head = String::with_capacity(style_xml.len() + 512);
    head.push_str(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<?mso-application progid=\"Excel.Sheet\"?>\n\
<Workbook xmlns=\"urn:schemas-microsoft-com:office:spreadsheet\" \
xmlns:o=\"urn:schemas-microsoft-com:office:office\" \
xmlns:x=\"urn:schemas-microsoft-com:office:excel\" \
xmlns:ss=\"urn:schemas-microsoft-com:office:spreadsheet\" \
xmlns:html=\"http://www.w3.org/TR/REC-html40\">\
<Styles><Style ss:ID=\"Default\" ss:Name=\"Normal\"/>",
    );
    head.push_str(&style_xml);
    drop(style_xml);
    head.push_str("</Styles>");
    let mut out = ws_xml;
    out.reserve_exact(head.len() + "</Workbook>".len());
    out.insert_str(0, &head);
    out.push_str("</Workbook>");
    Ok(out)
}
