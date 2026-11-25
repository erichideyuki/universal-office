//! `csv.ts`: CSV/TSV, Excel pt-BR's "Save as CSV": displayed values, `;` (the decimal is a comma), CRLF between lines
//! and after the last one (measured in the bytes of an `xlCSV` SaveAs), RFC 4180 quoting; TSV quotes the same way.

use super::model::{Ctx, GridRow, Scope, build_grid, push_units, select_sheets};
use super::{ExportError, ExportOptions};
use crate::book::Book;

/// `csvField`: in quotes (quotes doubled) when it holds the delimiter, a quote, CR or LF.
fn push_field(out: &mut String, text: &[u16], delim: &[u16]) {
    if text.is_empty() {
        return;
    }
    let has_delim = delim.is_empty() || text.windows(delim.len()).any(|w| w == delim);
    if has_delim || text.iter().any(|&u| u == u16::from(b'"') || u == 0x0A || u == 0x0D) {
        out.push('"');
        let mut start = 0;
        for (i, &u) in text.iter().enumerate() {
            if u == u16::from(b'"') {
                push_units(out, text.get(start..=i).unwrap_or(&[]));
                out.push('"');
                start = i + 1;
            }
        }
        push_units(out, text.get(start..).unwrap_or(&[]));
        out.push('"');
    } else {
        push_units(out, text);
    }
}

pub(crate) fn to_csv(book: &mut Book, opts: &ExportOptions, delimiter: &str) -> Result<String, ExportError> {
    let sel = select_sheets(book, &opts.sheet, Scope::Active)?;
    let Some(sel) = sel.first() else { return Err(ExportError::NoSheets) };
    let loc = opts.locale.clone().unwrap_or_else(|| uo_numfmt::pt_br().clone());
    let book: &Book = book;
    let grid = build_grid(book, sel, &opts.limits)?;
    let mut ctx = Ctx::new(book, &loc);
    let delim: Vec<u16> = delimiter.encode_utf16().collect();
    let mut out = String::new();
    let mut row = GridRow::new();
    for r in 1..=grid.row_count {
        row.load(&mut ctx, &grid, r);
        let mut next = 0usize;
        for c in 1..=grid.col_count {
            if c > 1 {
                out.push_str(delimiter);
            }
            if let Some((cc, g)) = row.cells.get(next)
                && *cc == c
            {
                push_field(&mut out, &g.text, &delim);
                next += 1;
            }
        }
        out.push_str("\r\n");
    }
    Ok(out)
}
