//! The print settings of a worksheet as Excel reads them (record `core/docs/modules/uo-xlsx.md` "Print pagination —
//! Excel measured (as built)"): `<sheetPr><pageSetUpPr fitToPage>`, `<printOptions>`, `<pageMargins>`, `<pageSetup>`,
//! `<headerFooter>`, `<rowBreaks>`/`<colBreaks>` of the sheet part (read from the frame the reader kept) and the
//! `_xlnm.Print_Area`/`_xlnm.Print_Titles` defined names of the workbook.
//!
//! Measured defaults (Excel 365 pt-BR, printer "Microsoft Print to PDF"): a sheet WITHOUT `<pageSetup>` prints on the
//! printer's paper (A4 here); a `<pageSetup>` without `paperSize` is Letter (the schema default); without
//! `<pageMargins>` the margins are Excel's own defaults of the UI locale (pt-BR: 1.3 cm sides, 2 cm top/bottom, 0.8 cm
//! header/footer). `fitToWidth`/`fitToHeight` count only under `fitToPage="1"` (default 1 × 1; 0 = automatic); the
//! scale is clamped to 10..400.

use uo_jsnum::math;
use uo_jsnum::parse::parse_float;

use crate::book::Book;
use crate::read::ref_to_row_col;

/// The margins Excel pt-BR gives a sheet without `<pageMargins>` (inches: left, right, top, bottom, header, footer).
pub(crate) const PT_BR_DEFAULT_MARGINS: [f64; 6] = [1.3 / 2.54, 1.3 / 2.54, 2.0 / 2.54, 2.0 / 2.54, 0.8 / 2.54, 0.8 / 2.54];

/// The header/footer texts and switches of a sheet.
#[derive(Clone, Debug, Default)]
pub(crate) struct HeaderFooter {
    pub odd_header: Option<String>,
    pub odd_footer: Option<String>,
    pub even_header: Option<String>,
    pub even_footer: Option<String>,
    pub first_header: Option<String>,
    pub first_footer: Option<String>,
    pub different_odd_even: bool,
    pub different_first: bool,
    pub scale_with_doc: bool,
    pub align_with_margins: bool,
}

/// A rectangle of 1-based rows/columns, inclusive.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Rect {
    pub r0: u32,
    pub c0: u32,
    pub r1: u32,
    pub c1: u32,
}

/// The page setup of one sheet.
#[derive(Clone, Debug)]
pub(crate) struct Setup {
    pub paper: u32,
    pub landscape: bool,
    /// Percent (10..=400).
    pub scale: f64,
    /// `fitToPage`: pages wide and tall (0 = automatic).
    pub fit: Option<(u32, u32)>,
    /// Inches: left, right, top, bottom, header, footer.
    pub margins: [f64; 6],
    pub center_h: bool,
    pub center_v: bool,
    pub gridlines: bool,
    pub headings: bool,
    pub over_then_down: bool,
    pub first_page: Option<f64>,
    /// Recorded only (not applied): `blackAndWhite`, `draft`.
    pub black_and_white: bool,
    pub draft: bool,
    pub hf: HeaderFooter,
    /// Manual breaks: a page ends AFTER row/column `id` (1-based).
    pub row_breaks: Vec<u32>,
    pub col_breaks: Vec<u32>,
    /// `_xlnm.Print_Area` (each area prints on its own pages).
    pub areas: Vec<Rect>,
    /// `_xlnm.Print_Titles`: rows and columns repeated on every page.
    pub title_rows: Option<(u32, u32)>,
    pub title_cols: Option<(u32, u32)>,
}

fn on(v: Option<&str>) -> bool {
    matches!(v, Some("1" | "true"))
}

fn num(v: Option<&str>) -> Option<f64> {
    v.map(parse_float).filter(|x| x.is_finite())
}

fn uint(v: Option<&str>) -> Option<u32> {
    num(v).filter(|x| *x >= 0.0 && *x <= f64::from(u32::MAX)).map(|x| uo_jsnum::conv::to_uint32(math::floor(x)))
}

/// Reads the setup of sheet `i` (a loaded sheet; a missing frame reads as the defaults).
pub(crate) fn read_setup(book: &Book, i: usize, default_margins: [f64; 6], default_paper: u32) -> Setup {
    let mut s = Setup {
        paper: default_paper,
        landscape: false,
        scale: 100.0,
        fit: None,
        margins: default_margins,
        center_h: false,
        center_v: false,
        gridlines: false,
        headings: false,
        over_then_down: false,
        first_page: None,
        black_and_white: false,
        draft: false,
        hf: HeaderFooter { scale_with_doc: true, align_with_margins: true, ..HeaderFooter::default() },
        row_breaks: Vec::new(),
        col_breaks: Vec::new(),
        areas: Vec::new(),
        title_rows: None,
        title_cols: None,
    };
    if let Some(Some(frame)) = book.frames.get(i) {
        let text =
            if frame.has_sheet_data { format!("{}<{}/>{}", frame.prefix, frame.data_name, frame.suffix) } else { frame.prefix.to_string() };
        let opts = book.pkg.limits().bounded(&crate::read::SHEET_XML);
        if let Ok(dom) = uo_opc::xml::parse(text, &opts) {
            read_frame(dom.root(), &mut s);
        }
    }
    read_names(book, i, &mut s);
    s
}

fn read_frame(root: uo_opc::xml::Element<'_>, s: &mut Setup) {
    let fit_to_page = root.first_child("sheetPr").and_then(|p| p.first_child("pageSetUpPr")).is_some_and(|p| on(p.attr("fitToPage")));
    if let Some(po) = root.first_child("printOptions") {
        s.center_h = on(po.attr("horizontalCentered"));
        s.center_v = on(po.attr("verticalCentered"));
        s.gridlines = on(po.attr("gridLines"));
        s.headings = on(po.attr("headings"));
    }
    if let Some(pm) = root.first_child("pageMargins") {
        let keys = ["left", "right", "top", "bottom", "header", "footer"];
        for (slot, k) in s.margins.iter_mut().zip(keys) {
            if let Some(v) = num(pm.attr(k)).filter(|v| *v >= 0.0) {
                *slot = v;
            }
        }
    }
    let mut fit = (1u32, 1u32);
    if root.name() == "chartsheet" {
        s.landscape = true;
    }
    if let Some(ps) = root.first_child("pageSetup") {
        s.paper = uint(ps.attr("paperSize")).filter(|p| *p > 0).unwrap_or(1);
        s.landscape = match ps.attr("orientation") {
            Some(o) => o == "landscape",
            // a chart sheet prints in landscape unless it says otherwise (measured: no <pageSetup>, no orientation)
            None => root.name() == "chartsheet",
        };
        if let Some(sc) = num(ps.attr("scale")) {
            s.scale = math::max(10.0, math::min(400.0, math::floor(sc)));
        }
        fit = (uint(ps.attr("fitToWidth")).unwrap_or(1), uint(ps.attr("fitToHeight")).unwrap_or(1));
        s.over_then_down = ps.attr("pageOrder") == Some("overThenDown");
        if on(ps.attr("useFirstPageNumber")) {
            s.first_page = num(ps.attr("firstPageNumber")).map(math::trunc);
        }
        s.black_and_white = on(ps.attr("blackAndWhite"));
        s.draft = on(ps.attr("draft"));
    }
    if fit_to_page {
        s.fit = Some(fit);
    }
    if let Some(hf) = root.first_child("headerFooter") {
        let text = |name: &str| hf.first_child(name).map(|e| e.text_content());
        s.hf.odd_header = text("oddHeader");
        s.hf.odd_footer = text("oddFooter");
        s.hf.even_header = text("evenHeader");
        s.hf.even_footer = text("evenFooter");
        s.hf.first_header = text("firstHeader");
        s.hf.first_footer = text("firstFooter");
        s.hf.different_odd_even = on(hf.attr("differentOddEven"));
        s.hf.different_first = on(hf.attr("differentFirst"));
        s.hf.scale_with_doc = hf.attr("scaleWithDoc").is_none_or(|v| on(Some(v)));
        s.hf.align_with_margins = hf.attr("alignWithMargins").is_none_or(|v| on(Some(v)));
    }
    let breaks = |name: &str, out: &mut Vec<u32>| {
        if let Some(b) = root.first_child(name) {
            for brk in b.children_named("brk") {
                if on(brk.attr("man"))
                    && let Some(id) = uint(brk.attr("id")).filter(|id| *id > 0)
                {
                    out.push(id);
                }
            }
        }
        out.sort_unstable();
        out.dedup();
    };
    breaks("rowBreaks", &mut s.row_breaks);
    breaks("colBreaks", &mut s.col_breaks);
}

/// Column letters (`AB`) → 1-based number.
fn col_number(s: &str) -> Option<u32> {
    if s.is_empty() || s.len() > 3 || !s.bytes().all(|b| b.is_ascii_alphabetic()) {
        return None;
    }
    let n = s.bytes().fold(0u32, |acc, b| acc * 26 + u32::from(b.to_ascii_uppercase() - b'A' + 1));
    (1..=16_384).contains(&n).then_some(n)
}

fn row_number(s: &str) -> Option<u32> {
    if s.is_empty() || !s.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    s.parse::<u32>().ok().filter(|r| (1..=1_048_576).contains(r))
}

/// One reference of a print-area/titles formula without its sheet prefix and `$`s.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Ref {
    Cells(Rect),
    Rows(u32, u32),
    Cols(u32, u32),
}

fn parse_ref(part: &str) -> Option<Ref> {
    // the sheet prefix: the last `!` outside quotes
    let mut in_q = false;
    let mut bang = None;
    for (k, ch) in part.char_indices() {
        match ch {
            '\'' => in_q = !in_q,
            '!' if !in_q => bang = Some(k),
            _ => {}
        }
    }
    let body: String = part[bang.map_or(0, |k| k + 1)..].chars().filter(|&c| c != '$').collect();
    let (a, b) = match body.split_once(':') {
        Some((a, b)) => (a.to_owned(), b.to_owned()),
        None => (body.clone(), body.clone()),
    };
    if let (Some(r0), Some(r1)) = (row_number(&a), row_number(&b)) {
        return Some(Ref::Rows(r0.min(r1), r0.max(r1)));
    }
    if let (Some(c0), Some(c1)) = (col_number(&a), col_number(&b)) {
        return Some(Ref::Cols(c0.min(c1), c0.max(c1)));
    }
    let cell = |t: &str| -> Option<(u32, u32)> {
        let up = t.to_ascii_uppercase();
        let (c, r) = ref_to_row_col(up.as_bytes())?;
        let ok = |x: f64, max: f64| x >= 1.0 && x <= max && x.fract() == 0.0;
        (ok(c, 16_384.0) && ok(r, 1_048_576.0)).then(|| (uo_jsnum::conv::to_uint32(r), uo_jsnum::conv::to_uint32(c)))
    };
    let (ra, ca) = cell(&a)?;
    let (rb, cb) = cell(&b)?;
    Some(Ref::Cells(Rect { r0: ra.min(rb), c0: ca.min(cb), r1: ra.max(rb), c1: ca.max(cb) }))
}

/// Splits a formula on the commas outside quotes.
fn split_refs(f: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut in_q = false;
    let mut start = 0;
    for (k, ch) in f.char_indices() {
        match ch {
            '\'' => in_q = !in_q,
            ',' if !in_q => {
                out.push(&f[start..k]);
                start = k + 1;
            }
            _ => {}
        }
    }
    out.push(&f[start..]);
    out
}

fn read_names(book: &Book, i: usize, s: &mut Setup) {
    let local = i as f64;
    for dn in &book.workbook.defined_names {
        if dn.local_sheet_id != Some(local) {
            continue;
        }
        let name = dn.name.to_ascii_lowercase();
        if name == "_xlnm.print_area" {
            for part in split_refs(&dn.formula) {
                match parse_ref(part) {
                    Some(Ref::Cells(r)) => s.areas.push(r),
                    Some(Ref::Rows(r0, r1)) => s.areas.push(Rect { r0, c0: 1, r1, c1: 16_384 }),
                    Some(Ref::Cols(c0, c1)) => s.areas.push(Rect { r0: 1, c0, r1: 1_048_576, c1 }),
                    None => {}
                }
            }
        } else if name == "_xlnm.print_titles" {
            for part in split_refs(&dn.formula) {
                match parse_ref(part) {
                    Some(Ref::Rows(r0, r1)) => s.title_rows = Some((r0, r1)),
                    Some(Ref::Cols(c0, c1)) => s.title_cols = Some((c0, c1)),
                    _ => {}
                }
            }
        }
    }
}

/// The paper size (width, height) in printer dots at 600 dpi for an Excel `paperSize` code (portrait); `None` =
/// unknown code. ISO sizes are rounded to the dot as Excel's PDF writes them (A4 = 4961 × 7016 = 595.32 × 841.92 pt).
pub(crate) fn paper_dots(code: u32) -> Option<(f64, f64)> {
    let mm = |w: f64, h: f64| Some((math::round(w / 25.4 * 600.0), math::round(h / 25.4 * 600.0)));
    let inch = |w: f64, h: f64| Some((math::round(w * 600.0), math::round(h * 600.0)));
    match code {
        1 | 2 | 18 => inch(8.5, 11.0),
        3 | 17 => inch(11.0, 17.0),
        4 => inch(17.0, 11.0),
        5 => inch(8.5, 14.0),
        6 => inch(5.5, 8.5),
        7 => inch(7.25, 10.5),
        8 => mm(297.0, 420.0),
        9 | 10 => mm(210.0, 297.0),
        11 => mm(148.0, 210.0),
        12 => mm(257.0, 364.0),
        13 => mm(182.0, 257.0),
        14 => inch(8.5, 13.0),
        15 => mm(215.0, 275.0),
        16 => inch(10.0, 14.0),
        19 => inch(3.875, 8.875),
        20 => inch(4.125, 9.5),
        21 => inch(4.5, 10.375),
        22 => inch(4.75, 11.0),
        23 => inch(5.0, 11.5),
        24 => inch(17.0, 22.0),
        25 => inch(22.0, 34.0),
        26 => inch(34.0, 44.0),
        27 => mm(110.0, 220.0),
        28 => mm(162.0, 229.0),
        29 => mm(324.0, 458.0),
        30 => mm(229.0, 324.0),
        31 => mm(114.0, 162.0),
        32 => mm(114.0, 229.0),
        33 => mm(250.0, 353.0),
        34 => mm(176.0, 250.0),
        35 => mm(176.0, 125.0),
        36 => mm(110.0, 230.0),
        37 => inch(3.875, 7.5),
        38 => inch(3.625, 6.5),
        39 => inch(14.875, 11.0),
        40 => inch(8.5, 12.0),
        41 => inch(8.5, 13.0),
        66 => mm(420.0, 594.0),
        70 => mm(105.0, 148.0),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refs() {
        assert_eq!(parse_ref("Sheet1!$B$3:$F$20"), Some(Ref::Cells(Rect { r0: 3, c0: 2, r1: 20, c1: 6 })));
        assert_eq!(parse_ref("'My, sheet'!$1:$2"), Some(Ref::Rows(1, 2)));
        assert_eq!(parse_ref("Sheet1!$A:$C"), Some(Ref::Cols(1, 3)));
        assert_eq!(parse_ref("Sheet1!$C$5"), Some(Ref::Cells(Rect { r0: 5, c0: 3, r1: 5, c1: 3 })));
        assert_eq!(parse_ref("#REF!"), None);
        assert_eq!(split_refs("'a,b'!$1:$2,Sheet1!$A:$A"), vec!["'a,b'!$1:$2", "Sheet1!$A:$A"]);
        assert_eq!(paper_dots(9), Some((4961.0, 7016.0)));
        assert_eq!(paper_dots(70), Some((2480.0, 3496.0)));
    }
}
