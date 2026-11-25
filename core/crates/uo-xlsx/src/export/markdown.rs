//! The converter's `xlsx/markdown.ts`: GitHub-flavoured Markdown, `## <sheet>` and a table per sheet. The first used
//! row is the header; a merge keeps its value in the top-left cell and leaves the absorbed cells empty; a column whose
//! non-empty data cells are mostly numeric aligns right (`---:`); `|` is escaped and line breaks become `<br>`.

use super::model::{Ctx, Grid, GridRow, Scope, build_grid, push_units, select_sheets};
use super::{ExportError, ExportOptions};
use crate::book::Book;

/// `mdEscape`.
fn push_md(out: &mut String, units: &[u16]) {
    let mut start = 0;
    let mut i = 0;
    while let Some(&u) = units.get(i) {
        let (rep, len) = match u {
            0x7C => ("\\|", 1),
            0x0D => ("<br>", if units.get(i + 1) == Some(&0x0A) { 2 } else { 1 }),
            0x0A => ("<br>", 1),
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

fn row_line(out: &mut String, ctx: &mut Ctx<'_>, grid: &mut Grid, row: &mut GridRow, r: u32) {
    row.load(ctx, grid, r);
    out.push_str("| ");
    for c in 1..=grid.col_count {
        if c > 1 {
            out.push_str(" | ");
        }
        if let Some(m) = grid.merge_at(r, c)
            && (m.r0 != f64::from(r) || m.c0 != f64::from(c))
        {
            continue;
        }
        if let Some(g) = row.get(c) {
            push_md(out, &g.text);
        }
    }
    out.push_str(" |");
}

fn sheet_to_markdown(out: &mut String, ctx: &mut Ctx<'_>, grid: &mut Grid) {
    out.push_str("## ");
    out.push_str(&grid.name);
    if grid.row_count == 0 {
        return;
    }
    let mut row = GridRow::new();
    // the first used row is the header
    let mut header = 1;
    let mut cells = Vec::new();
    for r in 1..=grid.row_count {
        grid.row(ctx.book, r, &mut cells);
        if !cells.is_empty() {
            header = r;
            break;
        }
    }
    // alignment per column: right when MOST non-empty data cells are numeric
    let n = grid.col_count as usize;
    let mut numeric = vec![0u64; n];
    let mut non_empty = vec![0u64; n];
    for r in header + 1..=grid.row_count {
        row.load(ctx, grid, r);
        for (c, g) in &row.cells {
            if g.text.is_empty() {
                continue;
            }
            let k = *c as usize - 1;
            if let (Some(ne), Some(nu)) = (non_empty.get_mut(k), numeric.get_mut(k)) {
                *ne += 1;
                if g.numeric {
                    *nu += 1;
                }
            }
        }
    }
    out.push_str("\n\n");
    row_line(out, ctx, grid, &mut row, header);
    out.push_str("\n| ");
    for k in 0..n {
        if k > 0 {
            out.push_str(" | ");
        }
        let (ne, nu) = (non_empty.get(k).copied().unwrap_or(0), numeric.get(k).copied().unwrap_or(0));
        out.push_str(if ne > 0 && nu * 2 > ne { "---:" } else { "---" });
    }
    out.push_str(" |");
    for r in header + 1..=grid.row_count {
        out.push('\n');
        row_line(out, ctx, grid, &mut row, r);
    }
}

pub(crate) fn to_markdown(book: &mut Book, opts: &ExportOptions) -> Result<String, ExportError> {
    let sheets = select_sheets(book, &opts.sheet, Scope::All)?;
    let loc = opts.locale.clone().unwrap_or_else(|| uo_numfmt::pt_br().clone());
    let book: &Book = book;
    let mut ctx = Ctx::new(book, &loc);
    let mut out = String::new();
    for (i, sel) in sheets.iter().enumerate() {
        if i > 0 {
            out.push_str("\n\n");
        }
        let mut grid = build_grid(book, sel, &opts.limits)?;
        sheet_to_markdown(&mut out, &mut ctx, &mut grid);
    }
    out.push('\n');
    Ok(out)
}
