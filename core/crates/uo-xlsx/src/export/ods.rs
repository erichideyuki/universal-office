//! `ods.ts`: OpenDocument Spreadsheet, v1 of the TS. `content.xml` with TYPED values (`office:value-type`) and the
//! displayed text, bold/italic/size/font colour and solid fills per cell, column widths and row heights, merges as
//! `table:number-columns/rows-spanned` + `covered-table-cell`. No data styles. `mimetype` first and stored.

use std::collections::HashMap;

use uo_calc::key::{Area, MAX_COL, MAX_ROW};
use uo_opc::zip::{self, WriteOptions};

use super::cellvalue::{TypedKind, iso_date, iso_date_time, iso_duration};
use super::model::{
    Ctx, MergeIndex, PosMap, Scope, Src, TsCell, at, check_cells, col_width_px, for_each_row, pos_key, push_num, push_units, ref_pos,
    select_sheets, sheet_ix, ts_cell, typed_merges, worksheet,
};
use super::{ExportError, ExportOptions};
use crate::book::Book;
use crate::read::model::Worksheet;

/// A row element of a sheet with a file order: its height and its cells `(ref col, row0, src)`.
type RowCells = (Option<f64>, Vec<(f64, u32, Src)>);

const MIMETYPE: &str = "application/vnd.oasis.opendocument.spreadsheet";

const OFFICE_NS: &str = "xmlns:office=\"urn:oasis:names:tc:opendocument:xmlns:office:1.0\" \
xmlns:table=\"urn:oasis:names:tc:opendocument:xmlns:table:1.0\" \
xmlns:text=\"urn:oasis:names:tc:opendocument:xmlns:text:1.0\" \
xmlns:style=\"urn:oasis:names:tc:opendocument:xmlns:style:1.0\" \
xmlns:fo=\"urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0\" \
xmlns:of=\"urn:oasis:names:tc:opendocument:xmlns:of:1.2\" \
office:version=\"1.2\"";

/// `esc` (`&`, `<`, `>`), or `escA` (and `"`) when `attr`.
pub(crate) fn push_esc(out: &mut String, units: &[u16], attr: bool) {
    let mut start = 0;
    for (i, &u) in units.iter().enumerate() {
        let rep = match u {
            0x26 => "&amp;",
            0x3C => "&lt;",
            0x3E => "&gt;",
            0x22 if attr => "&quot;",
            _ => continue,
        };
        push_units(out, units.get(start..i).unwrap_or(&[]));
        out.push_str(rep);
        start = i + 1;
    }
    push_units(out, units.get(start..).unwrap_or(&[]));
}

pub(crate) fn push_esc_str(out: &mut String, s: &str, attr: bool) {
    let units: Vec<u16> = s.encode_utf16().collect();
    push_esc(out, &units, attr);
}

/// `pxToIn`: `(px / 96).toFixed(4) + 'in'`.
fn px_to_in(out: &mut String, px: f64) {
    match uo_jsnum::format::to_fixed(px / 96.0, 4) {
        Ok(s) => out.push_str(&s),
        Err(_) => out.push_str("NaN"),
    }
    out.push_str("in");
}

/// The `CellStyleKey` of a cell format: `JSON.stringify` of `{bold, italic, size, color, bg}` (the dedup key).
fn style_key(book: &Book, style: Option<f64>) -> Option<(String, StyleKey)> {
    let styles = &book.styles;
    let xf = at(&styles.cell_xfs, style?)?;
    let font = at(&styles.fonts, xf.font_id);
    let fill = at(&styles.fills, xf.fill_id);
    let key = StyleKey {
        bold: font.is_some_and(|f| f.bold),
        italic: font.is_some_and(|f| f.italic),
        size: font.and_then(|f| f.size),
        color: font.and_then(|f| f.color.clone()),
        bg: fill.filter(|f| f.pattern.as_deref() == Some("solid")).and_then(|f| f.fg_color.clone()),
    };
    let truthy_num = |x: Option<f64>| x.is_some_and(|x| x != 0.0 && !x.is_nan());
    let truthy_str = |s: &Option<String>| s.as_deref().is_some_and(|s| !s.is_empty());
    if !key.bold && !key.italic && !truthy_num(key.size) && !truthy_str(&key.color) && !truthy_str(&key.bg) {
        return None;
    }
    let mut json = String::from("{");
    let mut first = true;
    let mut field = |json: &mut String, name: &str, value: &str| {
        if !first {
            json.push(',');
        }
        first = false;
        json.push('"');
        json.push_str(name);
        json.push_str("\":");
        json.push_str(value);
    };
    if key.bold {
        field(&mut json, "bold", "true");
    }
    if key.italic {
        field(&mut json, "italic", "true");
    }
    if let Some(s) = key.size {
        field(&mut json, "size", &uo_jsnum::json::number(s));
    }
    if let Some(c) = &key.color {
        field(&mut json, "color", &uo_jsnum::json::string(c));
    }
    if let Some(b) = &key.bg {
        field(&mut json, "bg", &uo_jsnum::json::string(b));
    }
    json.push('}');
    Some((json, key))
}

struct StyleKey {
    bold: bool,
    italic: bool,
    size: Option<f64>,
    color: Option<String>,
    bg: Option<String>,
}

struct Styles {
    auto: String,
    cell_ids: HashMap<String, u32>,
    seq: u64,
}

impl Styles {
    /// `cellStyleFor`: the `ce<n>` of a cell format, created on first use.
    fn cell_style(&mut self, book: &Book, style: Option<f64>) -> Option<u32> {
        let (json, key) = style_key(book, style)?;
        if let Some(&id) = self.cell_ids.get(&json) {
            return Some(id);
        }
        let id = u32::try_from(self.cell_ids.len() + 1).unwrap_or(u32::MAX);
        self.cell_ids.insert(json, id);
        let a = &mut self.auto;
        a.push_str("<style:style style:name=\"ce");
        a.push_str(&id.to_string());
        a.push_str("\" style:family=\"table-cell\">");
        if let Some(bg) = &key.bg {
            a.push_str("<style:table-cell-properties fo:background-color=\"");
            a.push_str(bg);
            a.push_str("\"/>");
        }
        let mut txt: Vec<String> = Vec::new();
        if key.bold {
            txt.push("fo:font-weight=\"bold\"".to_owned());
        }
        if key.italic {
            txt.push("fo:font-style=\"italic\"".to_owned());
        }
        if let Some(s) = key.size.filter(|s| *s != 0.0 && !s.is_nan()) {
            let mut t = String::from("fo:font-size=\"");
            push_num(&mut t, s);
            t.push_str("pt\"");
            txt.push(t);
        }
        if let Some(c) = key.color.as_deref().filter(|c| !c.is_empty()) {
            txt.push(format!("fo:color=\"{c}\""));
        }
        if !txt.is_empty() {
            a.push_str("<style:text-properties ");
            a.push_str(&txt.join(" "));
            a.push_str("/>");
        }
        a.push_str("</style:style>");
        Some(id)
    }
}

/// The column of a `<col>` list: the FIRST `<col>` with a width containing `col` (`widthOf`).
fn widths_of(ws: &Worksheet, max_col: u32) -> Vec<Option<f64>> {
    let mut out: Vec<Option<f64>> = vec![None; max_col as usize];
    for cd in &ws.cols {
        let Some(w) = cd.width else { continue };
        for (k, slot) in out.iter_mut().enumerate() {
            let col = k as f64 + 1.0;
            if slot.is_none() && col >= cd.min && col <= cd.max {
                *slot = Some(col_width_px(w));
            }
        }
    }
    out
}

pub(crate) fn to_ods(book: &mut Book, opts: &ExportOptions) -> Result<Vec<u8>, ExportError> {
    let sheets = select_sheets(book, &opts.sheet, Scope::All)?;
    let loc = opts.locale.clone().unwrap_or_else(|| uo_numfmt::pt_br().clone());
    let book: &Book = book;
    let mut ctx = Ctx::new(book, &loc);
    let mut st = Styles { auto: String::new(), cell_ids: HashMap::new(), seq: 0 };
    let mut tables = String::new();
    for sel in &sheets {
        let ix = sheet_ix(sel.index);
        let ws = worksheet(book, sel.index);
        // used area: every row element; the cells' columns
        let mut max_col = 0.0f64;
        let mut max_row = 0.0f64;
        // `rowByNum`: the last row element of each number, with its cells by column (the last `<c>` of a column wins).
        // Only a sheet with a file order (TS rules) needs it: an ascending sheet has one element per row, its cells at
        // their store columns.
        let ordered = book.store.sheet(ix).is_some_and(|s| s.file_order.is_some());
        let mut by_row: HashMap<u32, RowCells> = HashMap::new();
        for_each_row(book, ix, |el| {
            let r = f64::from(el.row0) + 1.0;
            if r > max_row {
                max_row = r;
            }
            let mut cells = Vec::new();
            for &src in &el.cells {
                let (c, _) = ref_pos(book, ix, el.row0, src);
                if c > max_col {
                    max_col = c;
                }
                if ordered {
                    cells.push((c, el.row0, src));
                }
            }
            if ordered {
                by_row.insert(el.row0, (el.height(), cells));
            }
            Ok(())
        })?;
        let merges = typed_merges(ws)?;
        let mut span_at: PosMap<(f64, f64)> = PosMap::new();
        for m in &merges {
            span_at.insert(pos_key(m.c0, m.r0), (m.c1 - m.c0 + 1.0, m.r1 - m.r0 + 1.0));
            if m.c1 > max_col {
                max_col = m.c1;
            }
            if m.r1 > max_row {
                max_row = m.r1;
            }
        }
        if max_col == 0.0 {
            max_col = 1.0;
        }
        if max_row == 0.0 {
            max_row = 1.0;
        }
        check_cells(max_row, max_col, &opts.limits)?;
        let max_col_n = uo_jsnum::conv::to_uint32(uo_jsnum::math::ceil(max_col));
        let max_row_n = uo_jsnum::conv::to_uint32(uo_jsnum::math::ceil(max_row));
        let mut covered = MergeIndex::new(merges);

        tables.push_str("<table:table table:name=\"");
        push_esc_str(&mut tables, &sel.name, true);
        tables.push_str("\">");
        // columns: a width style per column with a width
        for w in widths_of(ws, max_col_n) {
            match w {
                Some(px) => {
                    st.seq += 1;
                    let id = format!("co{}", st.seq);
                    st.auto.push_str("<style:style style:name=\"");
                    st.auto.push_str(&id);
                    st.auto.push_str("\" style:family=\"table-column\"><style:table-column-properties style:column-width=\"");
                    px_to_in(&mut st.auto, px);
                    st.auto.push_str("\"/></style:style>");
                    tables.push_str("<table:table-column table:style-name=\"");
                    tables.push_str(&id);
                    tables.push_str("\"/>");
                }
                None => tables.push_str("<table:table-column/>"),
            }
        }
        let mut text: Vec<u16> = Vec::new();
        let sheet_cells = book.store.sheet(ix);
        let mut by_col: HashMap<u64, (u32, Src)> = HashMap::new();
        for rnum in 1..=max_row_n {
            let row0 = rnum - 1;
            // the row element's height and its cells by column
            by_col.clear();
            let height = if ordered {
                let row = by_row.get(&row0);
                if let Some((_, cells)) = row {
                    for &(c, r0, src) in cells {
                        by_col.insert(pos_key(c, 0.0).0, (r0, src));
                    }
                }
                row.and_then(|r| r.0)
            } else {
                if row0 <= MAX_ROW {
                    book.store.each(Area { sheet: ix, r1: row0, c1: 0, r2: row0, c2: MAX_COL }, |_, c, _| {
                        by_col.insert(pos_key(f64::from(c) + 1.0, 0.0).0, (row0, Src::Live(c)));
                    });
                }
                sheet_cells.and_then(|s| s.row_meta(row0)).and_then(|m| m.height)
            };
            tables.push_str("<table:table-row");
            if let Some(h) = height {
                st.seq += 1;
                let id = format!("ro{}", st.seq);
                st.auto.push_str("<style:style style:name=\"");
                st.auto.push_str(&id);
                st.auto.push_str("\" style:family=\"table-row\"><style:table-row-properties style:row-height=\"");
                push_num(&mut st.auto, h);
                st.auto.push_str("pt\" style:use-optimal-row-height=\"false\"/></style:style>");
                tables.push_str(" table:style-name=\"");
                tables.push_str(&id);
                tables.push('"');
            }
            tables.push('>');
            let rf = f64::from(rnum);
            for cnum in 1..=max_col_n {
                let cf = f64::from(cnum);
                if covered.covered(rf, cf) {
                    tables.push_str("<table:covered-table-cell/>");
                    continue;
                }
                let cell: Option<TsCell> = by_col.get(&pos_key(cf, 0.0).0).and_then(|&(row0, src)| ts_cell(book, ix, row0, src));
                let tv = ctx.typed(cell.as_ref());
                let mut attrs = String::new();
                if let Some(&(cols, rows)) = span_at.get(&pos_key(cf, rf)) {
                    attrs.push_str(" table:number-columns-spanned=\"");
                    push_num(&mut attrs, cols);
                    attrs.push_str("\" table:number-rows-spanned=\"");
                    push_num(&mut attrs, rows);
                    attrs.push('"');
                }
                if let Some(c) = &cell
                    && let Some(id) = st.cell_style(book, c.style())
                {
                    attrs.push_str(" table:style-name=\"ce");
                    attrs.push_str(&id.to_string());
                    attrs.push('"');
                }
                if let Some(f) = tv.formula {
                    attrs.push_str(" table:formula=\"of:=");
                    push_esc(&mut attrs, &f.as_js().to_utf16(), true);
                    attrs.push('"');
                }
                text.clear();
                if let Some(c) = &cell {
                    match tv.kind {
                        TypedKind::Number | TypedKind::Date | TypedKind::Time => {
                            ctx.format(tv.num, c.style(), &mut text);
                        }
                        TypedKind::Boolean => text.extend(if tv.boolean { "VERDADEIRO" } else { "FALSO" }.encode_utf16()),
                        _ => text.extend_from_slice(&tv.text),
                    }
                }
                let serial = if book.workbook.date1904 { tv.num + 1462.0 } else { tv.num };
                match tv.kind {
                    TypedKind::Number => {
                        attrs.push_str(" office:value-type=\"float\" office:value=\"");
                        push_num(&mut attrs, tv.num);
                        attrs.push('"');
                    }
                    TypedKind::Date => {
                        attrs.push_str(" office:value-type=\"date\" office:date-value=\"");
                        let frac = tv.num % 1.0;
                        // `(tv.num % 1) ? isoDateTime : isoDate` (0, -0 and NaN are falsy)
                        if frac != 0.0 && !frac.is_nan() {
                            attrs.push_str(&iso_date_time(serial));
                        } else {
                            attrs.push_str(&iso_date(serial));
                        }
                        attrs.push('"');
                    }
                    TypedKind::Time => {
                        attrs.push_str(" office:value-type=\"time\" office:time-value=\"");
                        attrs.push_str(&iso_duration(tv.num));
                        attrs.push('"');
                    }
                    TypedKind::Boolean => {
                        attrs.push_str(" office:value-type=\"boolean\" office:boolean-value=\"");
                        attrs.push_str(if tv.boolean { "true" } else { "false" });
                        attrs.push('"');
                    }
                    TypedKind::String | TypedKind::Error => {
                        if !text.is_empty() {
                            attrs.push_str(" office:value-type=\"string\"");
                        }
                    }
                    TypedKind::Empty => {}
                }
                tables.push_str("<table:table-cell");
                tables.push_str(&attrs);
                if text.is_empty() {
                    tables.push_str("/>");
                } else {
                    tables.push_str("><text:p>");
                    push_esc(&mut tables, &text, false);
                    tables.push_str("</text:p></table:table-cell>");
                }
            }
            tables.push_str("</table:table-row>");
        }
        tables.push_str("</table:table>");
    }

    // the head goes in front of the tables in place: the content is never held twice
    let mut head = String::with_capacity(st.auto.len() + 512);
    head.push_str("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<office:document-content ");
    head.push_str(OFFICE_NS);
    head.push_str("><office:automatic-styles>");
    head.push_str(&st.auto);
    drop(st);
    head.push_str("</office:automatic-styles><office:body><office:spreadsheet>");
    let tail = "</office:spreadsheet></office:body></office:document-content>";
    let mut content = tables;
    content.reserve_exact(head.len() + tail.len());
    content.insert_str(0, &head);
    drop(head);
    content.push_str(tail);

    let styles_xml = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<office:document-styles {OFFICE_NS}><office:styles/></office:document-styles>"
    );
    let manifest = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n\
<manifest:manifest xmlns:manifest=\"urn:oasis:names:tc:opendocument:xmlns:manifest:1.0\" manifest:version=\"1.2\">\
<manifest:file-entry manifest:full-path=\"/\" manifest:media-type=\"{MIMETYPE}\"/>\
<manifest:file-entry manifest:full-path=\"content.xml\" manifest:media-type=\"text/xml\"/>\
<manifest:file-entry manifest:full-path=\"styles.xml\" manifest:media-type=\"text/xml\"/>\
</manifest:manifest>"
    );
    let files: [(&str, &[u8]); 4] = [
        ("mimetype", MIMETYPE.as_bytes()),
        ("content.xml", content.as_bytes()),
        ("styles.xml", styles_xml.as_bytes()),
        ("META-INF/manifest.xml", manifest.as_bytes()),
    ];
    let opts = WriteOptions { stored: vec!["mimetype".to_owned()], ..WriteOptions::default() };
    zip::write(files, opts).map_err(ExportError::Zip)
}
