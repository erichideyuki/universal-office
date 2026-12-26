//! The drawings on paper (record `core/docs/modules/uo-xlsx.md` "Drawings on paper — Excel measured (as built)"): charts,
//! pictures, shapes, text boxes, groups and connectors of the printed sheets, and the header/footer pictures (`&G`), placed
//! in Excel's printer geometry and painted over the cells as Slides display lists (the viewer's emission,
//! `crate::view::drawing::emit_print_page`, interpreted by `uo_pptx::pdf::Overlay`).
//!
//! Measured in Excel 365 (ExportAsFixedFormat on "Microsoft Print to PDF", 600 dpi):
//! - an anchor cell edge is the printed edge (the column/row geometry of the page); an offset is screen px × the
//!   printer's dots per screen px of its axis (MDW print / MDW screen across, default row print / screen down) at the zoom,
//!   rounded half away from zero, and never past its cell (a hidden column/row is 0); a negative offset counts as is;
//! - the size of a one-cell anchor and the position and size of an absolute anchor are points (EMU / 12700) at the zoom,
//!   not scaled by the column/row ratios;
//! - every page draws every object that reaches its panes (title rows/columns and the body each a pane), each object at
//!   the pane's offset and clipped to it: an object across a break is cut on both pages, an object in title rows repeats;
//! - without a print area the printed range reaches the bottom-right cell of every printed object (a page with only a
//!   drawing is printed); `fPrintsWithSheet="0"` objects are left out, and `draft="1"` prints no drawing;
//! - a chart sheet prints its chart at the absolute anchor's size from the top-left margins;
//! - a `&G` picture is its VML box (pt) scaled like the cells (× the column / row ratio and the header zoom), at the header
//!   margin (top) or the footer margin (bottom), at the left/right section edge or centred.

use uo_jsnum::math;

use super::{PT, Placed, RFont, SheetGeom, SheetPlan};
use crate::book::Book;
use crate::read::model::{AnchorKind, DrawingAnchor, Styles, Worksheet};
use crate::view::drawing::{PrintKind, PrintPicture, PrintPlaced, Rect as DRect, swaps_box};

/// EMU per point.
const EMU_PT: f64 = 12700.0;
/// EMU per screen px.
const EMU_PX: f64 = 9525.0;
/// Last column / row of a sheet (1-based).
const MAX_COL: u32 = 16_384;
const MAX_ROW: u32 = 1_048_576;

/// The printed drawings of a sheet.
#[derive(Default)]
pub(super) struct SheetDraws {
    /// Objects that print, in z-order, with their box (dots at the print zoom, from the top-left of A1; `x0, y0, x1, y1`)
    /// and the margin their rotation may reach past it.
    pub objs: Vec<(PrintKind, [f64; 4], f64)>,
    /// `&G` pictures by VML shape id (`LH`, `CF`, `LHEVEN`, …): the image part and the box in screen px.
    pub hf: Vec<(String, String, f64, f64)>,
    /// A chart sheet: its charts at the absolute anchor (dots from the top-left margins).
    pub chartsheet: bool,
    /// The sheet-absolute edges at the print zoom (the pages' stretches start at them).
    pub edges: Option<Edges>,
}

/// The printing objects of a sheet in z-order (`[...charts, ...drawings]` sorted by `order`, as the viewer), without the
/// ones whose order is in `no_print`.
pub(super) fn printing<'w>(ws: &'w Worksheet, no_print: &[f64]) -> Vec<(PrintKind, &'w DrawingAnchor, f64)> {
    let mut v: Vec<(f64, PrintKind, &DrawingAnchor, f64)> = Vec::with_capacity(ws.charts.len() + ws.drawings.len());
    v.extend(ws.charts.iter().enumerate().map(|(i, c)| (c.order.unwrap_or(0.0), PrintKind::Chart(i), &c.anchor, 0.0)));
    v.extend(ws.drawings.iter().enumerate().map(|(i, o)| (o.order, PrintKind::Object(i), &o.anchor, top_rot(&o.el))));
    v.sort_by(|a, b| (a.0 - b.0).partial_cmp(&0.0).unwrap_or(std::cmp::Ordering::Equal));
    v.into_iter().filter(|x| !no_print.contains(&x.0)).map(|(_, k, a, r)| (k, a, r)).collect()
}

/// The drawing orders (the reader's index of each anchor holding an object) whose `xdr:clientData fPrintsWithSheet` is
/// off: Excel's "Print object" (measured: such pictures, shapes and charts are left out).
pub(super) fn no_print_orders(book: &Book, index: usize) -> Vec<f64> {
    use crate::read::drawing::{read_anchor, resolved_children};
    use crate::read::workbook::{doc, rels_path_for, resolve_rel_target};
    let mut out = Vec::new();
    let Some(sheet_path) = book.workbook.sheets.get(index).and_then(|s| s.target.as_deref()) else { return out };
    let Ok(Some(rels)) = doc(&book.pkg, &rels_path_for(sheet_path)) else { return out };
    let Some(target) = rels
        .root()
        .children_named("Relationship")
        .find(|r| r.attr("Type").is_some_and(|t| t.ends_with("/drawing")))
        .and_then(|r| r.attr("Target").filter(|t| !t.is_empty()))
    else {
        return out;
    };
    let path = resolve_rel_target(sheet_path, target);
    let Ok(Some(d)) = doc(&book.pkg, &path) else { return out };
    let root_el = d.root();
    // the prefix of the part as the reader normalizes it (`xdr:`)
    let prefix = match root_el.name() {
        "wsDr" => Some(String::new()),
        n => n.strip_suffix(":wsDr").map(str::to_owned),
    };
    let Some(prefix) = prefix else { return out };
    let root = crate::read::theme::to_xel_with(root_el, &move |n: &str| {
        if prefix == "xdr" {
            n.to_owned()
        } else if prefix.is_empty() {
            if n.contains(':') { n.to_owned() } else { format!("xdr:{n}") }
        } else {
            match n.strip_prefix(&format!("{prefix}:")) {
                Some(rest) => format!("xdr:{rest}"),
                None => n.to_owned(),
            }
        }
    });
    let mut order = 0u32;
    for anchor_el in resolved_children(&root) {
        if read_anchor(anchor_el).is_none() {
            continue;
        }
        let has_obj = resolved_children(anchor_el)
            .into_iter()
            .any(|c| matches!(c.name.as_str(), "xdr:sp" | "xdr:pic" | "xdr:cxnSp" | "xdr:grpSp" | "xdr:graphicFrame"));
        if !has_obj {
            continue;
        }
        let off = anchor_el.first("xdr:clientData").and_then(|c| c.attr("fPrintsWithSheet")).is_some_and(|v| v == "0" || v == "false");
        if off {
            out.push(f64::from(order));
        }
        order += 1;
    }
    out
}

/// The rotation (1/60000 degree) of an object's own transform (0 for a chart frame).
fn top_rot(el: &crate::read::model::XEl) -> f64 {
    let holder = match el.name.as_str() {
        "xdr:grpSp" => el.first("xdr:grpSpPr"),
        "xdr:graphicFrame" => return 0.0,
        _ => el.first("xdr:spPr"),
    };
    let v = holder.and_then(|h| h.first("a:xfrm")).and_then(|x| x.attr("rot")).map_or(0.0, |s| uo_jsnum::parse::parse_int(s, 10));
    if v.is_finite() { v } else { 0.0 }
}

/// The column and row edges of a sheet in dots at a zoom (`col(i)` = the left edge of 0-based column `i` from A1).
pub(super) struct Edges {
    cols: Vec<f64>,
    /// `(0-based row, its top edge)` of the rows asked for, sorted
    rows: Vec<(u32, f64)>,
}

impl Edges {
    /// Edges up to the columns and rows asked (`rows` 0-based, any order).
    fn new(geom: &SheetGeom, styles: &Styles, facts: &super::RowFacts, n100: &RFont, k: f64, max_col: u32, rows: &[u32]) -> Edges {
        let max_col = max_col.min(MAX_COL);
        let mut cols = Vec::with_capacity(max_col as usize + 1);
        let mut x = 0.0;
        cols.push(0.0);
        for c in 1..=max_col {
            // an anchor's column edge is whole dots at every zoom (measured: 64 px Calibri columns print 430 dots under a
            // drawing, where the cell text keeps 429.71 at 100 %)
            x += math::ceil(geom.col_dots(c, n100) * k - 1e-9);
            cols.push(x);
        }
        let mut want: Vec<u32> = rows.iter().map(|r| (*r).min(MAX_ROW)).collect();
        want.sort_unstable();
        want.dedup();
        let mut out = Vec::with_capacity(want.len());
        let mut y = 0.0;
        let mut r = 0u32; // rows 1..=r summed
        for w in want {
            while r < w {
                r += 1;
                y += super::row_at(geom, styles, facts, n100, k, r);
            }
            out.push((w, y));
        }
        Edges { cols, rows: out }
    }

    fn col(&self, i: f64) -> f64 {
        let n = self.cols.len().saturating_sub(1);
        let i = if i.is_finite() && i > 0.0 {
            (uo_jsnum::conv::to_uint32(math::min(math::floor(i), f64::from(MAX_COL))) as usize).min(n)
        } else {
            0
        };
        self.cols.get(i).copied().unwrap_or(0.0)
    }

    fn row(&self, i: f64) -> f64 {
        let i = if i.is_finite() && i > 0.0 { uo_jsnum::conv::to_uint32(math::min(math::floor(i), f64::from(MAX_ROW))) } else { 0 };
        match self.rows.binary_search_by_key(&i, |x| x.0) {
            Ok(j) => self.rows.get(j).map_or(0.0, |x| x.1),
            Err(_) => 0.0,
        }
    }
}

/// `Math.round` half away from zero (Excel's offsets: -60.5 dots print as -61).
fn round_away(x: f64) -> f64 {
    if x < 0.0 { -math::round(-x) } else { math::round(x) }
}

/// The rows an anchor needs edges of (0-based: the start row and the next one).
fn anchor_rows(a: &DrawingAnchor, out: &mut Vec<u32>) {
    if a.kind == Some(AnchorKind::Absolute) {
        return;
    }
    let mut push = |r: f64| {
        if r.is_finite() && r >= 0.0 {
            let r = uo_jsnum::conv::to_uint32(math::min(math::floor(r), f64::from(MAX_ROW - 1)));
            out.push(r);
            out.push(r + 1);
        }
    };
    push(a.from.row);
    if a.kind.is_none() {
        push(a.to.row);
    }
}

/// The box of an anchor in dots (`x0, y0, x1, y1`, from the top-left of A1) at the zoom of `e`; `(kx, ky)` = dots per
/// screen px across/down; `k` = the zoom (1 = 100 %).
fn anchor_box(a: &DrawingAnchor, e: &Edges, kx: f64, ky: f64, k: f64) -> Option<[f64; 4]> {
    let dots = |emu: f64| math::round(emu / EMU_PT / PT * k);
    if a.kind == Some(AnchorKind::Absolute) {
        let (px, py) = a.pos.unwrap_or((0.0, 0.0));
        let (cx, cy) = a.ext.unwrap_or((0.0, 0.0));
        let (x, y) = (dots(px), dots(py));
        let b = [x, y, x + dots(cx), y + dots(cy)];
        return b.iter().all(|v| v.is_finite()).then_some(b);
    }
    let at = |edge: &dyn Fn(f64) -> f64, i: f64, off: f64, kk: f64| -> f64 {
        let s = edge(i);
        s + math::min(round_away(off / EMU_PX * kk), math::max(0.0, edge(i + 1.0) - s))
    };
    let ec = |i: f64| e.col(i);
    let er = |i: f64| e.row(i);
    let x = at(&ec, a.from.col, a.from.col_off, kx);
    let y = at(&er, a.from.row, a.from.row_off, ky);
    let b = if a.kind == Some(AnchorKind::OneCell) {
        let (cx, cy) = a.ext.unwrap_or((0.0, 0.0));
        [x, y, x + dots(cx), y + dots(cy)]
    } else {
        [x, y, at(&ec, a.to.col, a.to.col_off, kx), at(&er, a.to.row, a.to.row_off, ky)]
    };
    b.iter().all(|v| v.is_finite()).then_some(b)
}

/// The bottom-right cell (1-based) of each printing object at 100 %: the printed range reaches it (Excel's
/// `BottomRightCell`). Also returns the largest column any anchor names (the column table must cover it).
pub(super) fn bottom_right_cells(
    ws: &Worksheet,
    no_print: &[f64],
    geom: &SheetGeom,
    styles: &Styles,
    facts: &super::RowFacts,
    n100: &RFont,
) -> (Vec<(u32, u32)>, u32) {
    let objs = printing(ws, no_print);
    if objs.is_empty() || ws.chartsheet.is_some() {
        return (Vec::new(), 0);
    }
    let cell = |v: f64, max: u32| {
        if v.is_finite() && v >= 0.0 { uo_jsnum::conv::to_uint32(math::min(math::floor(v), f64::from(max - 1))) + 1 } else { 1 }
    };
    let mut out = Vec::with_capacity(objs.len());
    let mut max_col = 1u32;
    let mut pending = Vec::new();
    for (_, a, _) in &objs {
        match a.kind {
            None => {
                let br = (cell(a.to.col, MAX_COL), cell(a.to.row, MAX_ROW));
                max_col = max_col.max(br.0).max(cell(a.from.col, MAX_COL));
                out.push(br);
            }
            _ => pending.push(*a),
        }
    }
    if pending.is_empty() {
        return (out, max_col);
    }
    // one-cell and absolute anchors: the cell holding the bottom-right corner (edges at 100 %, a generous column table)
    let (kx, ky) = (n100.p().mdw() / geom.mdw_s, n100.p().row() / geom.row_s);
    let mut rows = Vec::new();
    for a in &pending {
        anchor_rows(a, &mut rows);
        max_col = max_col.max(cell(a.from.col, MAX_COL));
    }
    let e = Edges::new(geom, styles, facts, n100, 1.0, MAX_COL, &rows);
    for a in pending {
        let Some(b) = anchor_box(a, &e, kx, ky, 1.0) else { continue };
        let col = e.cols.iter().position(|&x| x > b[2]).map_or(MAX_COL, |i| u32::try_from(i).unwrap_or(MAX_COL).clamp(1, MAX_COL));
        // rows: walk the row heights from the top until past the corner (bounded by the sheet)
        let mut y = 0.0;
        let mut r = 0u32;
        while r < MAX_ROW && y <= b[3] {
            r += 1;
            y += super::row_at(geom, styles, facts, n100, 1.0, r);
            if r > 65_536 && y == 0.0 {
                break;
            }
        }
        max_col = max_col.max(col);
        out.push((col, r.max(1)));
    }
    (out, max_col)
}

/// The printed objects of a planned sheet: their boxes at the print zoom, and the `&G` pictures.
pub(super) fn plan_draws(book: &Book, index: usize, plan: &SheetPlan, styles: &Styles, n100: &RFont) -> SheetDraws {
    let ws = super::worksheet(book, index);
    let mut d = SheetDraws { hf: hf_pictures(book, index), chartsheet: ws.chartsheet.is_some(), ..SheetDraws::default() };
    if plan.setup.draft {
        return d;
    }
    let objs = printing(ws, &plan.no_print);
    if objs.is_empty() {
        return d;
    }
    if d.chartsheet {
        // the chart at its absolute anchor's size, from the margins (measured: landscape and portrait, no zoom)
        for (kind, a, _) in objs {
            if !matches!(kind, PrintKind::Chart(_)) {
                continue;
            }
            let (px, py) = a.pos.unwrap_or((0.0, 0.0));
            let (cx, cy) = a.ext.unwrap_or((0.0, 0.0));
            let dots = |emu: f64| math::round(emu / EMU_PT / PT);
            let b = [dots(px), dots(py), dots(px) + dots(cx), dots(py) + dots(cy)];
            if b.iter().all(|v| v.is_finite()) && b[2] > b[0] && b[3] > b[1] {
                d.objs.push((kind, b, 0.0));
            }
        }
        return d;
    }
    let k = plan.zoom / 100.0;
    let (kx, ky) = (n100.p().mdw() / plan.geom.mdw_s * k, n100.p().row() / plan.geom.row_s * k);
    let mut rows = Vec::new();
    let mut max_col = 0u32;
    for (_, a, _) in &objs {
        anchor_rows(a, &mut rows);
        for c in [a.from.col, a.to.col] {
            if c.is_finite() && c >= 0.0 {
                max_col = max_col.max(uo_jsnum::conv::to_uint32(math::min(c, f64::from(MAX_COL))) + 1);
            }
        }
    }
    // the edges of the title and band starts the pages ask for
    for t in &plan.title_rows {
        rows.extend([t.0 - 1, t.0]);
    }
    for a in &plan.areas {
        rows.extend(a.rows.iter().flat_map(|r| [r.0 - 1, r.0]));
        max_col = max_col.max(a.cols.last().map_or(0, |c| c.0));
    }
    max_col = max_col.max(plan.title_cols.last().map_or(0, |c| c.0));
    let e = Edges::new(&plan.geom, styles, &plan.facts, n100, k, max_col, &rows);
    for (kind, a, rot) in objs {
        let Some(b) = anchor_box(a, &e, kx, ky, k) else { continue };
        // a turned object reaches past its box (its rotated bounds; at most the half diagonal)
        let reach = if rot == 0.0 {
            0.0
        } else {
            let (w, h) = (b[2] - b[0], b[3] - b[1]);
            let (w, h) = if swaps_box(rot) { (h, w) } else { (w, h) };
            math::max(0.0, math::sqrt(w * w + h * h) / 2.0 - math::min(w, h) / 2.0)
        };
        d.objs.push((kind, b, reach));
    }
    d.edges = Some(e);
    d
}

/// The `&G` pictures of a sheet (`legacyDrawingHF`: the VML shapes `LH`, `CH`, `RH`, `LF`, `CF`, `RF` and their `EVEN`/`FIRST`
/// variants): image part and box in screen px.
fn hf_pictures(book: &Book, index: usize) -> Vec<(String, String, f64, f64)> {
    let mut out = Vec::new();
    let Some(sheet_path) = book.workbook.sheets.get(index).and_then(|s| s.target.clone()) else { return out };
    let Some(Some(frame)) = book.frames.get(index) else { return out };
    // the r:id of <legacyDrawingHF> (it sits after sheetData, in the frame's suffix)
    let text = format!("{}{}", frame.prefix, frame.suffix);
    let Some(at) = text.find("<legacyDrawingHF") else { return out };
    let tail = &text[at..];
    let end = tail.find('>').unwrap_or(tail.len());
    let tag = &tail[..end];
    let Some(rid) = attr_in(tag, "r:id") else { return out };
    let Ok(rels) = crate::read::workbook::read_rels(&book.pkg, &crate::read::workbook::rels_path_for(&sheet_path)) else { return out };
    let Some(target) = crate::read::workbook::rel_get(&rels, &rid) else { return out };
    let vml = crate::read::workbook::resolve_rel_target(&sheet_path, target);
    let Ok(Some(bytes)) = book.pkg.find(&vml) else { return out };
    let Ok(vrels) = crate::read::workbook::read_rels(&book.pkg, &crate::read::workbook::rels_path_for(&vml)) else { return out };
    let text = uo_jsnum::text::decode_utf8(bytes);
    let mut rest: &str = &text;
    while let Some(i) = rest.find("<v:shape ") {
        rest = &rest[i..];
        let close = rest.find("</v:shape>").unwrap_or(rest.len());
        let shape = &rest[..close];
        rest = &rest[close.min(rest.len())..];
        if rest.len() > 1 {
            rest = &rest[1..];
        }
        let head_end = shape.find('>').unwrap_or(shape.len());
        let head = &shape[..head_end];
        let Some(id) = attr_in(head, "id") else { continue };
        let style = attr_in(head, "style").unwrap_or_default();
        let (Some(w), Some(h)) = (css_len_px(&style, "width"), css_len_px(&style, "height")) else { continue };
        let Some(img_at) = shape.find("<v:imagedata") else { continue };
        let img_tag = &shape[img_at..];
        let img_tag = &img_tag[..img_tag.find('>').unwrap_or(img_tag.len())];
        let Some(rel) = attr_in(img_tag, "o:relid").or_else(|| attr_in(img_tag, "r:id")) else { continue };
        let Some(t) = crate::read::workbook::rel_get(&vrels, &rel) else { continue };
        out.push((id, crate::read::workbook::resolve_rel_target(&vml, t), w, h));
    }
    out
}

/// The value of attribute `name` in a start tag (`'` or `"` quoted).
fn attr_in(tag: &str, name: &str) -> Option<String> {
    let mut from = 0;
    while let Some(i) = tag.get(from..)?.find(name) {
        let at = from + i;
        let before_ok = at == 0 || tag[..at].chars().next_back().is_some_and(uo_jsnum::text::is_js_space);
        let after = uo_jsnum::text::trim_start(tag.get(at + name.len()..)?);
        if before_ok && let Some(v) = after.strip_prefix('=') {
            let v = uo_jsnum::text::trim_start(v);
            let q = v.chars().next()?;
            if q == '"' || q == '\'' {
                let body = v.get(1..)?;
                return body.find(q).and_then(|e| body.get(..e)).map(str::to_owned);
            }
        }
        from = at + name.len();
    }
    None
}

/// A CSS length of a VML style (`width:45pt`) in screen px (96 dpi).
fn css_len_px(style: &str, prop: &str) -> Option<f64> {
    for decl in style.split(';') {
        let Some((k, v)) = decl.split_once(':') else { continue };
        if !uo_jsnum::text::trim(k).eq_ignore_ascii_case(prop) {
            continue;
        }
        let v = uo_jsnum::text::trim(v);
        let (num, unit) = v.split_at(v.find(|c: char| c.is_ascii_alphabetic()).unwrap_or(v.len()));
        let n = uo_jsnum::parse::parse_float(uo_jsnum::text::trim(num));
        let px = match uo_jsnum::text::trim(unit) {
            "pt" | "" => n * 4.0 / 3.0,
            "px" => n,
            "in" => n * 96.0,
            "cm" => n * 96.0 / 2.54,
            "mm" => n * 96.0 / 25.4,
            _ => return None,
        };
        return (px.is_finite() && px > 0.0).then_some(px);
    }
    None
}

/// One stretch of a page across or down: the sheet-absolute start of its first column/row (dots) and its page span.
#[derive(Clone, Copy)]
pub(super) struct Seg {
    abs0: f64,
    /// the sheet-absolute end (whole dots: the drawing area may pass the cells' fractional edge by a dot or two)
    abs1: f64,
    page0: f64,
}

/// The stretches of placed columns or rows: the titles (when on the page) and the body, each contiguous in the sheet.
pub(super) fn segs(placed: &Placed, title_ids: &[(u32, f64)], with_titles: bool, edge: &dyn Fn(u32) -> f64) -> Vec<Seg> {
    let mut out = Vec::new();
    let n_t = if with_titles { title_ids.len() } else { 0 };
    let (t, b) = placed.split_at(n_t.min(placed.len()));
    for part in [t, b] {
        let (Some(first), Some(last)) = (part.first(), part.last()) else { continue };
        out.push(Seg { abs0: edge(first.0 - 1), abs1: edge(last.0), page0: first.1 });
    }
    out
}

impl SheetDraws {
    /// The objects of a page: each pane (row stretch × column stretch) draws the objects that reach it, at the pane's
    /// offset and clipped to it; the last one goes on `past` dots at the right and at the bottom. Points from the page's top left.
    pub(super) fn place(&self, rows: &[Seg], cols: &[Seg], past: f64) -> Vec<PrintPlaced> {
        let mut out = Vec::new();
        for (i, rs) in rows.iter().enumerate() {
            for (j, cs) in cols.iter().enumerate() {
                let (aw, ah) = (cs.abs1 - cs.abs0, rs.abs1 - rs.abs0);
                let after = |k: usize, n: usize| if k + 1 == n { past } else { 0.0 };
                if aw <= 0.0 || ah <= 0.0 {
                    continue;
                }
                for (kind, b, reach) in &self.objs {
                    let (x0, y0, x1, y1) = (b[0] - reach, b[1] - reach, b[2] + reach, b[3] + reach);
                    // an object whose left edge is the pane's right edge is drawn, one whose right edge is the pane's
                    // left edge is not (measured: a picture starting at the next band's column; one ending there)
                    if x1 <= cs.abs0 || x0 > cs.abs0 + aw || y1 <= rs.abs0 || y0 > rs.abs0 + ah {
                        continue;
                    }
                    let r = DRect {
                        x: (cs.page0 + b[0] - cs.abs0) * PT,
                        y: (rs.page0 + b[1] - rs.abs0) * PT,
                        w: (b[2] - b[0]) * PT,
                        h: (b[3] - b[1]) * PT,
                    };
                    let clip = DRect {
                        x: cs.page0 * PT,
                        y: rs.page0 * PT,
                        w: (aw + after(j, cols.len())) * PT,
                        h: (ah + after(i, rows.len())) * PT,
                    };
                    out.push(PrintPlaced { kind: *kind, r, clip });
                }
            }
        }
        out
    }

    /// A chart sheet's page: its charts from the top-left margins, cut at the other two (`sheet/print/dr-chartsheet-p`).
    pub(super) fn place_chartsheet(&self, m: [f64; 6], page_w: f64, page_h: f64) -> Vec<PrintPlaced> {
        let clip = DRect { x: 0.0, y: 0.0, w: (page_w - m[1]) * PT, h: (page_h - m[3]) * PT };
        self.objs
            .iter()
            .map(|(kind, b, _)| PrintPlaced {
                kind: *kind,
                r: DRect { x: (m[0] + b[0]) * PT, y: (m[2] + b[1]) * PT, w: (b[2] - b[0]) * PT, h: (b[3] - b[1]) * PT },
                clip,
            })
            .collect()
    }

    /// Whether an object covers part of a page band (the trailing-page rule: a page with only a drawing prints).
    pub(super) fn covers(&self, x: [f64; 2], y: [f64; 2]) -> bool {
        self.objs.iter().any(|(_, b, _)| b[2] > x[0] && b[0] < x[1] && b[3] > y[0] && b[1] < y[1])
    }

    /// A `&G` picture of a header/footer section (`k` 0 left, 1 centre, 2 right): its box in points, `None` without one.
    #[allow(clippy::too_many_arguments)]
    pub(super) fn hf_picture<'s>(
        &'s self,
        head: bool,
        k: usize,
        variant: &str,
        (left, right): (f64, f64),
        edge: f64,
        (kx, ky): (f64, f64),
    ) -> Option<PrintPicture<'s>> {
        let base = format!("{}{}", ["L", "C", "R"].get(k)?, if head { "H" } else { "F" });
        let with = format!("{base}{variant}");
        let (_, part, wpx, hpx) = self
            .hf
            .iter()
            .find(|h| h.0.eq_ignore_ascii_case(&with))
            .or_else(|| self.hf.iter().find(|h| h.0.eq_ignore_ascii_case(&base)))?;
        // the VML box in whole screen px (measured: a 20 pt height prints as 27 px), then the printer's ratios
        let (w, h) = (math::round(math::round(*wpx) * kx), math::round(math::round(*hpx) * ky));
        let x = match k {
            0 => left,
            2 => right - w,
            _ => math::floor((left + right - w) / 2.0),
        };
        let y = if head { edge } else { edge - h };
        Some(PrintPicture { r: DRect { x: x * PT, y: y * PT, w: w * PT, h: h * PT }, part })
    }
}

impl Edges {
    /// The left edge (dots from A1) of 0-based column `c0`.
    pub(super) fn col_edge(&self, c0: u32) -> f64 {
        self.col(f64::from(c0))
    }

    /// The top edge (dots from row 1) of 0-based row `r0` (a row the plan asked for).
    pub(super) fn row_edge(&self, r0: u32) -> f64 {
        self.row(f64::from(r0))
    }
}

/// The pictures a page's list draws, with the list's transforms applied (the oracle replay compares their boxes with
/// Excel's image placements): box in points from the top, pixel size of what is drawn of the media (0 for a generated or vector picture).
pub(super) fn list_images(
    list: &uo_render::slides::SlidesList,
    res: &uo_render::slides::SlidesResources,
    src: &dyn uo_dml_render::PartSource,
) -> Vec<super::PrintedImage> {
    use uo_render::slides::{ImageSrc, SItem};
    type M = [f64; 6];
    let mul = |m: M, n: M| -> M {
        [
            m[0] * n[0] + m[2] * n[1],
            m[1] * n[0] + m[3] * n[1],
            m[0] * n[2] + m[2] * n[3],
            m[1] * n[2] + m[3] * n[3],
            m[0] * n[4] + m[2] * n[5] + m[4],
            m[1] * n[4] + m[3] * n[5] + m[5],
        ]
    };
    let mut m: M = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0];
    let mut stack: Vec<M> = Vec::new();
    let mut regs: [M; 4] = [[1.0, 0.0, 0.0, 1.0, 0.0, 0.0]; 4];
    let mut out = Vec::new();
    for it in &list.items {
        match it {
            SItem::Save | SItem::SlotBegin(_) => stack.push(m),
            SItem::Restore | SItem::SlotEnd => m = stack.pop().unwrap_or(m),
            SItem::Translate(p) => m = mul(m, [1.0, 0.0, 0.0, 1.0, p.x, p.y]),
            SItem::Scale(p) => m = mul(m, [p.x, 0.0, 0.0, p.y, 0.0, 0.0]),
            SItem::Rotate(a) => m = mul(m, [math::cos(*a), math::sin(*a), -math::sin(*a), math::cos(*a), 0.0, 0.0]),
            SItem::Transform(t) => m = mul(m, [t.a, t.b, t.c, t.d, t.e, t.f]),
            SItem::SetTransform(t) => m = [t.a, t.b, t.c, t.d, t.e, t.f],
            SItem::ResetTransform => m = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0],
            SItem::CaptureCtm(i) => {
                if let Some(r) = regs.get_mut(*i as usize) {
                    *r = m;
                }
            }
            SItem::SetTransformReg(i) => m = regs.get(*i as usize).copied().unwrap_or(m),
            SItem::DrawImage(d) => {
                let px = match &d.src {
                    ImageSrc::Media(i) => res
                        .media_entries()
                        .get(*i as usize)
                        .and_then(|e| src.part(&String::from_utf16_lossy(res.sym_units(e.part))))
                        .and_then(|b| match uo_image::jpeg_info(&b) {
                            Some(j) => Some((j.width, j.height)),
                            None => uo_image::image_pixel_size(&b).map(|s| (s.width, s.height)),
                        })
                        .unwrap_or((0, 0)),
                    _ => (0, 0),
                };
                // of a cropped picture, the pixels that are drawn (Excel's PDF has only those)
                let px = match &d.s {
                    Some(s) if px.0 > 0 => (uo_jsnum::conv::to_uint32(math::round(s.w)), uo_jsnum::conv::to_uint32(math::round(s.h))),
                    _ => px,
                };
                let r = &d.d;
                let pts = [(r.x, r.y), (r.x + r.w, r.y), (r.x, r.y + r.h), (r.x + r.w, r.y + r.h)]
                    .map(|(x, y)| (m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]));
                let xs = pts.map(|p| p.0);
                let ys = pts.map(|p| p.1);
                let f = |v: [f64; 4], min: bool| {
                    v.into_iter().fold(if min { f64::INFINITY } else { f64::NEG_INFINITY }, |a, b| {
                        if min { math::min(a, b) } else { math::max(a, b) }
                    })
                };
                let r2 = |x: f64| math::round(x * 100.0) / 100.0;
                out.push(super::PrintedImage { rect: [r2(f(xs, true)), r2(f(ys, true)), r2(f(xs, false)), r2(f(ys, false))], px });
            }
            _ => {}
        }
    }
    out
}
