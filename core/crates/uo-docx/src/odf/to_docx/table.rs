//! `table:table` → `w:tbl`.

use uo_jsnum::math::{max, min, round};
use uo_jsnum::parse::parse_int;
use uo_opc::xml::Element;

use super::props::{borders_xml, hex, length, padding};
use super::{Conv, Part, Place, int};

/// Word's limits: the columns of a table, and the rows a repeated one is written as.
const MAX_COLUMNS: usize = 512;
const MAX_REPEAT: usize = 1024;
/// The width of a table that says none, in twips.
const WIDTH: f64 = 9638.0;

/// A column: its width and the style of the cells that have none.
#[derive(Clone, Copy, Default)]
struct Column<'d> {
    width: Option<f64>,
    share: Option<f64>,
    cell: Option<&'d str>,
}

/// A cell that goes on in the rows below.
#[derive(Clone)]
struct Merged {
    rows: usize,
    span: usize,
    look: String,
}

fn count(e: Element<'_>, attr: &str, most: usize) -> usize {
    let n = parse_int(e.attr(attr).unwrap_or("1"), 10);
    if n >= 1.0 { usize::try_from(uo_jsnum::conv::to_uint32(min(n, 1e6))).unwrap_or(1).min(most) } else { 1 }
}

/// The rows or the columns through the groups they are in; `true` for those of a header.
fn flat<'d>(e: Element<'d>, item: &str, header: bool, depth: u32, out: &mut Vec<(Element<'d>, bool)>) {
    for c in e.child_elements() {
        let name = c.name();
        if name == item {
            out.push((c, header));
        } else if depth < 32 && matches!(name.strip_prefix(item), Some("s" | "-group")) {
            flat(c, item, header, depth + 1, out);
        } else if depth < 32 && matches!(name, "table:table-header-rows" | "table:table-header-columns") && name.contains(&item[12..]) {
            flat(c, item, true, depth + 1, out);
        }
    }
}

impl<'d> Conv<'_, 'd> {
    pub fn table(&mut self, e: Element<'d>, part: &mut Part, at: Place) {
        if self.depth >= self.limits.max_nesting {
            let text = e.text_content();
            self.plain(&text, part);
            return;
        }
        if at == Place::Body {
            let style = e.attr("table:style-name");
            let master = style.and_then(|n| self.ix.automatic("table", n)).and_then(|s| s.attr("style:master-page-name"));
            self.new_page("table", style, master.filter(|m| !m.is_empty()), part);
        }
        self.depth += 1;
        self.table_inner(e, part);
        self.depth -= 1;
    }

    fn table_inner(&mut self, e: Element<'d>, part: &mut Part) {
        let own = |c: &Self, attr: &str| c.ix.property("table", e.attr("table:style-name"), "style:table-properties", attr);
        let said = length(own(self, "style:width"));
        if own(self, "fo:break-before") == Some("page") {
            self.pending_break = true;
        }
        let mut columns: Vec<Column<'d>> = Vec::new();
        let mut elements = Vec::new();
        flat(e, "table:table-column", false, 0, &mut elements);
        for (c, _) in elements {
            let of = |attr| self.ix.property("table-column", c.attr("table:style-name"), "style:table-column-properties", attr);
            let share =
                of("style:rel-column-width").and_then(|v| Some(uo_jsnum::parse::to_number(v.strip_suffix('*')?))).filter(|v| *v > 0.0);
            let column = Column { width: length(of("style:column-width")), share, cell: c.attr("table:default-cell-style-name") };
            let n = count(c, "table:number-columns-repeated", MAX_COLUMNS.saturating_sub(columns.len()).max(1));
            // each one is said in the grid
            let n = if n == 1 || self.repeat(n * 32) { n } else { 1 };
            columns.resize((columns.len() + n).min(MAX_COLUMNS), column);
        }
        let mut rows = Vec::new();
        flat(e, "table:table-row", false, 0, &mut rows);
        // a table may have more cells than it declares columns
        let cells = |r: Element<'d>| -> usize {
            let of = |c: Element<'_>| match c.name() {
                "table:table-cell" | "table:covered-table-cell" => count(c, "table:number-columns-repeated", MAX_COLUMNS),
                _ => 0,
            };
            r.child_elements().map(of).fold(0, usize::saturating_add)
        };
        let most = rows.iter().map(|r| cells(r.0)).max().unwrap_or(0).clamp(1, MAX_COLUMNS);
        if columns.len() < most {
            columns.resize(most, Column::default());
        }
        let widths = widths(&columns, said.unwrap_or(WIDTH));

        let total: f64 = widths.iter().sum();
        let mut pr = format!("<w:tblW w:w=\"{}\" w:type=\"dxa\"/>", int(total));
        match own(self, "table:align") {
            Some("center") => pr.push_str("<w:jc w:val=\"center\"/>"),
            Some("right") => pr.push_str("<w:jc w:val=\"right\"/>"),
            _ => {
                let left = length(own(self, "fo:margin-left")).filter(|v| *v != 0.0);
                left.into_iter().for_each(|v| pr.push_str(&format!("<w:tblInd w:w=\"{}\" w:type=\"dxa\"/>", int(v))));
            }
        }
        if matches!(own(self, "style:writing-mode"), Some("rl-tb" | "rl")) {
            pr = format!("<w:bidiVisual/>{pr}");
        }
        // the cells say their own padding: without it they have none
        pr.push_str("<w:tblCellMar><w:left w:w=\"0\" w:type=\"dxa\"/><w:right w:w=\"0\" w:type=\"dxa\"/></w:tblCellMar>");
        let grid: String = widths.iter().map(|w| format!("<w:gridCol w:w=\"{}\"/>", int(*w))).collect();
        part.x.push_str(&format!("<w:tbl><w:tblPr>{pr}</w:tblPr><w:tblGrid>{grid}</w:tblGrid>"));
        let start = part.x.len();
        let mut merged: Vec<Option<Merged>> = vec![None; columns.len()];
        for (r, header) in rows {
            for i in 0..count(r, "table:number-rows-repeated", MAX_REPEAT) {
                let before = part.x.len();
                if i > 0 && !self.repeat(0) {
                    break;
                }
                self.row(r, header, &columns, &widths, &mut merged, part);
                if i > 0 {
                    self.repeat(part.x.len() - before);
                }
            }
        }
        if part.x.len() == start {
            part.x.push_str("<w:tr><w:tc><w:p/></w:tc></w:tr>");
        }
        part.x.push_str("</w:tbl>");
        part.last_ppr = None;
    }

    fn row(
        &mut self,
        r: Element<'d>,
        header: bool,
        columns: &[Column<'d>],
        widths: &[f64],
        merged: &mut [Option<Merged>],
        part: &mut Part,
    ) {
        let of = |c: &Self, attr| c.ix.property("table-row", r.attr("table:style-name"), "style:table-row-properties", attr);
        let mut pr = String::new();
        if of(self, "fo:keep-together") == Some("always") {
            pr.push_str("<w:cantSplit/>");
        }
        let exact = length(of(self, "style:row-height")).map(|h| (h, "exact"));
        if let Some((h, rule)) = exact.or_else(|| length(of(self, "style:min-row-height")).map(|h| (h, "atLeast"))) {
            pr.push_str(&format!("<w:trHeight w:val=\"{}\" w:hRule=\"{rule}\"/>", int(h)));
        }
        if header {
            pr.push_str("<w:tblHeader/>");
        }
        let fill = of(self, "fo:background-color").and_then(hex);
        if !self.repeat(0) {
            merged.fill(None);
        }
        let mut x = String::new();
        let mut at = 0usize;
        // covered cells that belong to the one before
        let mut skip = 0usize;
        for c in r.child_elements().filter(|c| matches!(c.name(), "table:table-cell" | "table:covered-table-cell")) {
            for i in 0..count(c, "table:number-columns-repeated", MAX_COLUMNS) {
                if at >= columns.len() && skip == 0 || i > 0 && !self.repeat(0) {
                    break;
                }
                let start = x.len();
                let covered = c.name() == "table:covered-table-cell";
                if covered && skip > 0 {
                    skip -= 1;
                    continue;
                }
                if !covered {
                    // the writer left out the cells a merge covers
                    while let Some(n) = go_on(merged, at, widths, &mut x) {
                        at += n;
                    }
                    self.repeat(x.len() - start);
                }
                if covered {
                    if let Some(n) = go_on(merged, at, widths, &mut x) {
                        at += n;
                        skip = n - 1;
                    } else {
                        x.push_str(&format!("<w:tc>{}<w:p/></w:tc>", cell_pr(widths, at, 1, "", "")));
                        at += 1;
                    }
                    continue;
                }
                let span = count(c, "table:number-columns-spanned", columns.len().saturating_sub(at).max(1));
                let rows = count(c, "table:number-rows-spanned", 65_535);
                let name = c.attr("table:style-name").or_else(|| columns.get(at).and_then(|c| c.cell));
                let look = self.cell_look(name, fill.as_deref());
                let merge = if rows > 1 { "<w:vMerge w:val=\"restart\"/>" } else { "" };
                x.push_str("<w:tc>");
                x.push_str(&cell_pr(widths, at, span, merge, &look));
                x.push_str(&self.apart(part, |s, part| {
                    s.blocks(c, part, Place::Inside, None);
                    // a cell ends with a paragraph
                    if part.last_ppr.is_none() {
                        part.x.push_str("<w:p/>");
                    }
                }));
                x.push_str("</w:tc>");
                if let Some(m) = merged.get_mut(at).filter(|_| rows > 1) {
                    *m = Some(Merged { rows: rows - 1, span, look });
                }
                at += span;
                skip = span - 1;
                if i > 0 {
                    self.repeat(x.len() - start);
                }
            }
        }
        let start = x.len();
        while let Some(n) = go_on(merged, at, widths, &mut x) {
            at += n;
        }
        self.repeat(x.len() - start);
        if x.is_empty() {
            return;
        }
        part.x.push_str("<w:tr>");
        if !pr.is_empty() {
            part.x.push_str(&format!("<w:trPr>{pr}</w:trPr>"));
        }
        part.x.push_str(&x);
        part.x.push_str("</w:tr>");
    }

    /// The borders, the shading, the padding and the alignment of a cell.
    fn cell_look(&self, style: Option<&'d str>, row_fill: Option<&str>) -> String {
        let of = |attr| self.ix.property("table-cell", style, "style:table-cell-properties", attr);
        let e = self.ix.chain("table-cell", style).into_iter().find_map(|s| s.first_child("style:table-cell-properties"));
        let mut x = String::new();
        if let Some(b) = e.map(|e| borders_xml(e, false)).filter(|b| !b.is_empty()) {
            x.push_str(&format!("<w:tcBorders>{b}</w:tcBorders>"));
        }
        if let Some(c) = of("fo:background-color").and_then(hex).as_deref().or(row_fill) {
            x.push_str(&format!("<w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"{c}\"/>"));
        }
        let mar: String = ["top", "left", "bottom", "right"]
            .iter()
            .filter_map(|s| Some(format!("<w:{s} w:w=\"{}\" w:type=\"dxa\"/>", int(padding(e?, s).filter(|v| *v > 0.0)?))))
            .collect();
        if !mar.is_empty() {
            x.push_str(&format!("<w:tcMar>{mar}</w:tcMar>"));
        }
        if matches!(of("style:writing-mode"), Some("tb-rl" | "tb")) {
            x.push_str("<w:textDirection w:val=\"tbRl\"/>");
        }
        match of("style:vertical-align") {
            Some("middle") => x.push_str("<w:vAlign w:val=\"center\"/>"),
            Some("bottom") => x.push_str("<w:vAlign w:val=\"bottom\"/>"),
            _ => {}
        }
        x
    }
}

fn cell_pr(widths: &[f64], at: usize, span: usize, merge: &str, look: &str) -> String {
    let width: f64 = widths.iter().skip(at).take(span).sum();
    let span = if span > 1 { format!("<w:gridSpan w:val=\"{span}\"/>") } else { String::new() };
    format!("<w:tcPr><w:tcW w:w=\"{}\" w:type=\"dxa\"/>{span}{merge}{look}</w:tcPr>", int(width))
}

/// The cell from the rows above that covers the column, if there is one: written, and how many columns it has.
fn go_on(merged: &mut [Option<Merged>], at: usize, widths: &[f64], x: &mut String) -> Option<usize> {
    let slot = merged.get_mut(at)?;
    let m = slot.as_mut()?;
    x.push_str(&format!("<w:tc>{}<w:p/></w:tc>", cell_pr(widths, at, m.span, "<w:vMerge/>", &m.look)));
    let span = m.span;
    m.rows -= 1;
    if m.rows == 0 {
        *slot = None;
    }
    Some(span)
}

/// The width of every column: its own, its share of the table or an equal part of what is left.
fn widths(columns: &[Column<'_>], table: f64) -> Vec<f64> {
    if columns.iter().all(|c| c.width.is_none() && c.share.is_some()) {
        let all: f64 = columns.iter().filter_map(|c| c.share).sum();
        return columns.iter().map(|c| round(table * c.share.unwrap_or(0.0) / all)).collect();
    }
    let known: f64 = columns.iter().filter_map(|c| c.width).sum();
    let open = columns.iter().filter(|c| c.width.is_none()).count();
    let each = if open > 0 { max(round(max(table - known, 0.0) / open as f64), 240.0) } else { 0.0 };
    columns.iter().map(|c| c.width.unwrap_or(each)).collect()
}
