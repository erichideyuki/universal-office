//! Tables, with what their style gives to the cells.

use std::sync::Arc;

use super::props::{border, num, pt};
use super::{Writer, esc};
use crate::error::DocxError;
use crate::model::props::{BorderSpec, RPr, TblPr, TcPr};
use crate::model::table::{Cell, Table};
use crate::word::resolve::{ResolvedTableStyle, merge_rpr, merge_tbl_pr, merge_tc_pr, shading_fill};

/// The most columns a table has (Word: 63).
const MAX_COLUMNS: usize = 1024;

/// A cell and the columns it covers.
struct Slot<'c> {
    cell: &'c Cell,
    at: usize,
    span: usize,
}

/// `n` cells a merge covers.
fn covered_cells(n: usize) -> String {
    match n {
        0 => String::new(),
        1 => "<table:covered-table-cell/>".to_owned(),
        n => format!("<table:covered-table-cell table:number-columns-repeated=\"{n}\"/>"),
    }
}

/// `n` columns a row leaves out.
fn empty_cells(n: usize, x: &mut String) {
    match n {
        0 => {}
        1 => x.push_str("<table:table-cell><text:p/></table:table-cell>"),
        n => x.push_str(&format!("<table:table-cell table:number-columns-repeated=\"{n}\"><text:p/></table:table-cell>")),
    }
}

/// Which parts of a table style a table shows.
struct Look {
    first_row: bool,
    last_row: bool,
    first_col: bool,
    last_col: bool,
    bands: bool,
}

impl Look {
    /// The conditional formats of a cell, the ones that win last.
    fn parts(&self, (row, rows): (usize, usize), (col, last): (usize, bool)) -> Vec<&'static str> {
        let mut out = vec!["wholeTable"];
        let body = row - usize::from(self.first_row).min(row);
        if self.bands && !(self.first_row && row == 0) {
            out.push(if body % 2 == 0 { "band1Horz" } else { "band2Horz" });
        }
        let on = [
            (self.first_col && col == 0, "firstCol"),
            (self.last_col && last, "lastCol"),
            (self.first_row && row == 0, "firstRow"),
            (self.last_row && row + 1 == rows, "lastRow"),
        ];
        out.extend(on.into_iter().filter(|o| o.0).map(|o| o.1));
        out
    }
}

impl Writer<'_> {
    pub fn table(&mut self, t: &Table, x: &mut String) -> Result<(), DocxError> {
        self.deeper(|w| w.table_inner(t, x))
    }

    fn table_inner(&mut self, t: &Table, x: &mut String) -> Result<(), DocxError> {
        let own = t.tbl_pr.as_deref();
        let style = self.resolver.table_style(self.fmt, own.and_then(|p| p.tbl_style.as_deref()));
        let pr = merge_tbl_pr(Some(&style.tbl_pr), own);
        let rows: Vec<Vec<Slot<'_>>> = t
            .rows
            .iter()
            .map(|r| {
                let mut at = r.tr_pr.as_deref().and_then(|p| num(p.grid_before)).map_or(0, |n| uo_jsnum::conv::to_uint32(n) as usize);
                let cells = r.cells.iter().map(|cell| {
                    let span = (uo_jsnum::conv::to_uint32(cell.grid_span.to_number()) as usize).clamp(1, MAX_COLUMNS);
                    at = at.saturating_add(span);
                    Slot { cell, at: at - span, span }
                });
                cells.collect()
            })
            .collect();
        let most = rows.iter().flatten().map(|s| s.at + s.span).max().unwrap_or(1);
        if most > MAX_COLUMNS {
            return Err(DocxError::Write("a table with too many columns"));
        }
        let mut widths: Vec<f64> = t.grid_cols_twips.iter().map(|w| w.to_number()).collect();
        // a grid without all the columns: the cells of a row say the rest
        if widths.len() < most || widths.iter().all(|w| *w <= 0.0) {
            widths.resize(most, 0.0);
            for s in rows.iter().flatten().filter(|s| s.span == 1) {
                let w = num(s.cell.width_twips).unwrap_or(0.0);
                if let Some(slot) = widths.get_mut(s.at).filter(|w| **w <= 0.0) {
                    *slot = w;
                }
            }
            widths.iter_mut().filter(|w| **w <= 0.0).for_each(|w| *w = 1440.0);
        }

        let mut attrs = format!(" style:width=\"{}\"", pt(widths.iter().sum()));
        match pr.jc.as_deref() {
            Some("center") => attrs.push_str(" table:align=\"center\""),
            Some("right" | "end") => attrs.push_str(" table:align=\"right\""),
            _ => {
                attrs.push_str(" table:align=\"left\"");
                let left = pr.tbl_ind.as_ref().filter(|i| &*i.r#type == "dxa").and_then(|i| num(Some(i.w))).filter(|v| *v != 0.0);
                left.into_iter().for_each(|v| attrs.push_str(&format!(" fo:margin-left=\"{}\"", pt(v))));
            }
        }
        if pr.bidi_visual == Some(true) {
            attrs.push_str(" style:writing-mode=\"rl-tb\"");
        }
        let mut master = String::new();
        if let Some(m) = self.master.take() {
            // the page number is after the name
            let (m, number) = m.split_once('|').unwrap_or((&m, ""));
            master = format!(" style:master-page-name=\"{m}\"");
            if !number.is_empty() {
                attrs.push_str(&format!(" style:page-number=\"{number}\""));
            }
        }
        let name = self.auto.name("Table", format!(" style:family=\"table\"{master}><style:table-properties{attrs}/></style:style>"));
        self.frames += 1;
        x.push_str(&format!("<table:table table:name=\"Table{}\" table:style-name=\"{name}\">", self.frames));
        for w in &widths {
            let rest =
                format!(" style:family=\"table-column\"><style:table-column-properties style:column-width=\"{}\"/></style:style>", pt(*w));
            x.push_str(&format!("<table:table-column table:style-name=\"{}\"/>", self.auto.name("Co", rest)));
        }

        let look = pr.tbl_look.as_deref();
        let on = |v: Option<bool>| v == Some(true);
        let look = Look {
            first_row: look.is_some_and(|l| on(l.first_row)),
            last_row: look.is_some_and(|l| on(l.last_row)),
            first_col: look.is_some_and(|l| on(l.first_column)),
            last_col: look.is_some_and(|l| on(l.last_column)),
            bands: look.is_none_or(|l| !on(l.no_h_band)),
        };
        let headers = t.rows.iter().take_while(|r| r.tr_pr.as_deref().is_some_and(|p| p.tbl_header == Some(true))).count();
        let outer = self.cell_format.take();
        for (r, (row, slots)) in t.rows.iter().zip(&rows).enumerate() {
            if r == 0 && headers > 0 {
                x.push_str("<table:table-header-rows>");
            }
            let tr = row.tr_pr.as_deref();
            let mut attrs = String::new();
            if let Some(h) = tr.and_then(|p| p.tr_height.as_ref()).filter(|h| &*h.h_rule != "auto") {
                let name = if &*h.h_rule == "exact" { "style:row-height" } else { "style:min-row-height" };
                attrs.push_str(&format!(" {name}=\"{}\"", pt(h.val.to_number())));
            }
            if tr.is_some_and(|p| p.cant_split == Some(true)) {
                attrs.push_str(" fo:keep-together=\"always\"");
            }
            let name = if attrs.is_empty() {
                String::new()
            } else {
                let rest = format!(" style:family=\"table-row\"><style:table-row-properties{attrs}/></style:style>");
                format!(" table:style-name=\"{}\"", self.auto.name("Ro", rest))
            };
            x.push_str(&format!("<table:table-row{name}>"));
            let mut at = 0;
            for (c, s) in slots.iter().enumerate() {
                // the columns a row leaves out before its cells
                empty_cells(s.at.saturating_sub(at), x);
                at = s.at + s.span;
                let pos = ((r, rows.len()), (c, c + 1 == slots.len()));
                self.cell(s, &rows, &style, &pr, &look, pos, x)?;
            }
            empty_cells(widths.len().saturating_sub(at), x);
            x.push_str("</table:table-row>");
            if r + 1 == headers {
                x.push_str("</table:table-header-rows>");
            }
        }
        self.cell_format = outer;
        x.push_str("</table:table>");
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    fn cell(
        &mut self,
        s: &Slot<'_>,
        rows: &[Vec<Slot<'_>>],
        style: &Arc<ResolvedTableStyle>,
        pr: &TblPr,
        look: &Look,
        ((r, n), (c, last)): ((usize, usize), (usize, bool)),
        x: &mut String,
    ) -> Result<(), DocxError> {
        let covered = covered_cells(s.span - 1);
        let merge = |c: &Cell| c.tc_pr.as_deref().and_then(|p| p.v_merge.clone());
        if merge(s.cell).as_deref() == Some("continue") && r > 0 {
            x.push_str(&covered_cells(s.span));
            return Ok(());
        }
        let mut down = 1;
        if merge(s.cell).as_deref() == Some("restart") {
            let goes_on = |row: &Vec<Slot<'_>>| row.iter().any(|o| o.at == s.at && merge(o.cell).as_deref() == Some("continue"));
            down += rows.iter().skip(r + 1).take_while(|row| goes_on(row)).count();
        }
        let (mut tc, mut text) = (style.tc_pr.clone(), style.r_pr.clone());
        for part in look.parts((r, n), (c, last)).into_iter().filter_map(|p| style.cond.get(p)) {
            tc = merge_tc_pr(Some(&tc), part.tc_pr.as_deref());
            text = merge_rpr(Some(&text), part.r_pr.as_deref());
        }
        let tc = merge_tc_pr(Some(&tc), s.cell.tc_pr.as_deref());
        let attrs = self.cell_attrs(&tc, pr, (r == 0, r + down >= n, s.at == 0, last));
        let name = self.auto.name("Ce", format!(" style:family=\"table-cell\"><style:table-cell-properties{attrs}/></style:style>"));
        let mut spans = String::new();
        if s.span > 1 {
            spans.push_str(&format!(" table:number-columns-spanned=\"{}\"", s.span));
        }
        if down > 1 {
            spans.push_str(&format!(" table:number-rows-spanned=\"{down}\""));
        }
        self.cell_format = Some(text).filter(|t| *t != RPr::default());
        let content = self.story_xml(&s.cell.content)?;
        self.cell_format = None;
        x.push_str(&format!(
            "<table:table-cell table:style-name=\"{}\"{spans} office:value-type=\"string\">{content}</table:table-cell>{covered}",
            esc(&name)
        ));
        Ok(())
    }

    /// The properties of a cell; the sides say whether they are of the table.
    fn cell_attrs(&self, tc: &TcPr, pr: &TblPr, (top, bottom, left, right): (bool, bool, bool, bool)) -> String {
        let theme = &self.fmt.theme;
        let (own, of) = (tc.tc_borders.as_deref(), pr.tbl_borders.as_deref());
        let mut x = String::new();
        type Edge = Option<Box<BorderSpec>>;
        let mut put = |side: &str, own: Option<&Edge>, table: Option<&Edge>| {
            let b = own.and_then(|b| b.as_deref()).or_else(|| table.and_then(|b| b.as_deref()));
            b.into_iter().for_each(|b| x.push_str(&format!(" fo:border-{side}=\"{}\"", border(b, theme))));
        };
        put("top", own.map(|b| &b.top), of.map(|b| if top { &b.top } else { &b.inside_h }));
        put("bottom", own.map(|b| &b.bottom), of.map(|b| if bottom { &b.bottom } else { &b.inside_h }));
        put("left", own.map(|b| &b.left), of.map(|b| if left { &b.left } else { &b.inside_v }));
        put("right", own.map(|b| &b.right), of.map(|b| if right { &b.right } else { &b.inside_v }));
        if let Some(c) = shading_fill(tc.shd.as_deref().or(pr.shd.as_deref()), theme).filter(|c| c.len() == 6) {
            x.push_str(&format!(" fo:background-color=\"#{c}\""));
        }
        let (own, of) = (tc.tc_mar.as_deref(), pr.tbl_cell_mar.as_deref());
        for (side, a, b) in [
            ("top", own.map(|m| &m.top), of.map(|m| &m.top)),
            ("bottom", own.map(|m| &m.bottom), of.map(|m| &m.bottom)),
            ("left", own.map(|m| &m.left), of.map(|m| &m.left)),
            ("right", own.map(|m| &m.right), of.map(|m| &m.right)),
        ] {
            let w = a.and_then(Option::as_ref).or_else(|| b.and_then(Option::as_ref)).filter(|w| &*w.r#type == "dxa");
            x.push_str(&format!(" fo:padding-{side}=\"{}\"", pt(w.and_then(|w| num(Some(w.w))).unwrap_or(0.0))));
        }
        match tc.v_align.as_deref() {
            Some("center") => x.push_str(" style:vertical-align=\"middle\""),
            Some("bottom") => x.push_str(" style:vertical-align=\"bottom\""),
            _ => {}
        }
        if matches!(tc.text_direction.as_deref(), Some("tbRl" | "tbRlV")) {
            x.push_str(" style:writing-mode=\"tb-rl\"");
        }
        x
    }
}
