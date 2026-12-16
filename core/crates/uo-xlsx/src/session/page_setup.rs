//! Page Setup (Page Layout ribbon and the Page Setup dialog): the print settings of a worksheet read from its frame
//! and written back as one undo step. Page, margins, header and footer, print options, `fitToPage`, and the sheet's
//! `_xlnm.Print_Area` / `_xlnm.Print_Titles` defined names (record `core/docs/modules/uo-xlsx.md` "Page Setup").

use super::lines::BookStep;
use super::ops::{col_letters, parse_range, split_sheet_ref};
use super::{MAX_COLS, MAX_ROWS, Rect, Session};
use crate::read::model::DefinedName;
use crate::save::page_setup as xp;

/// Excel's "Normal" margins in inches (left, right, top, bottom, header, footer), the value of a margin attribute
/// a `<pageMargins>` lacks.
const NORMAL_MARGINS: [f64; 6] = [0.7, 0.7, 0.75, 0.75, 0.3, 0.3];
/// The longest header or footer Excel takes (UTF-16 units of the whole `&L…&C…&R…` text).
const MAX_HF: usize = 255;
/// The paper a new `<pageSetup>` names when the sheet named none: A4, the printer paper of the export.
const DEFAULT_PAPER: u32 = 9;

/// The print settings of a worksheet as the Page Setup dialog shows them.
#[derive(Clone, Debug, PartialEq)]
pub struct PageSetup {
    /// `paperSize`; `None` (read): the sheet has no `<pageSetup>` (A4 when printed; a `<pageSetup>` without one reads as 1,
    /// Letter); `None` (write): kept, and a `<pageSetup>` made for another change names A4.
    pub paper: Option<u32>,
    pub landscape: bool,
    /// Percent, 10..=400.
    pub scale: u32,
    /// Fit to (pages wide, pages tall), 0 = automatic; `None`: Adjust to `scale`.
    pub fit: Option<(u32, u32)>,
    /// First page number; `None`: automatic.
    pub first_page: Option<u32>,
    /// Page order Over, then down.
    pub over_then_down: bool,
    pub black_and_white: bool,
    pub draft: bool,
    /// Inches: left, right, top, bottom, header, footer; `None` (read): the sheet has no `<pageMargins>` (the
    /// export's defaults apply); `None` (write): kept.
    pub margins: Option<[f64; 6]>,
    pub center_h: bool,
    pub center_v: bool,
    pub gridlines: bool,
    pub headings: bool,
    /// The header's left, center and right sections (codes such as `&P` kept as typed).
    pub header: [String; 3],
    pub footer: [String; 3],
    pub scale_with_doc: bool,
    pub align_with_margins: bool,
    /// The print area as typed (`$A$1:$D$20`, several joined by `,`); empty: none.
    pub print_area: String,
    /// Rows to repeat at top (`$1:$2`); empty: none.
    pub title_rows: String,
    /// Columns to repeat at left (`$A:$B`); empty: none.
    pub title_cols: String,
}

/// Why Page Setup was not applied.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PageSetupRefusal {
    /// No worksheet with a frame is active (a chart sheet, nothing loaded).
    NoSheet,
    /// The scale is outside 10..=400.
    Scale,
    /// A fit count is above 32767.
    Fit,
    /// The first page number is not a whole number from 0 to 32767 (a limit of this editor, not measured in Excel).
    FirstPage,
    /// A margin is negative or not a number.
    Margins,
    /// A header or footer is longer than 255 characters.
    TooLong,
    /// The print area is not a reference to this sheet.
    Area,
    /// The rows to repeat are not rows of this sheet.
    TitleRows,
    /// The columns to repeat are not columns of this sheet.
    TitleCols,
}

impl PageSetupRefusal {
    /// The code the shells translate.
    #[must_use]
    pub fn code(self) -> &'static str {
        match self {
            PageSetupRefusal::NoSheet => "noSheet",
            PageSetupRefusal::Scale => "scale",
            PageSetupRefusal::Fit => "fit",
            PageSetupRefusal::FirstPage => "firstPage",
            PageSetupRefusal::Margins => "margins",
            PageSetupRefusal::TooLong => "tooLong",
            PageSetupRefusal::Area => "area",
            PageSetupRefusal::TitleRows => "titleRows",
            PageSetupRefusal::TitleCols => "titleCols",
        }
    }
}

fn on(v: Option<String>) -> bool {
    matches!(v.as_deref(), Some("1" | "true"))
}

fn num(v: Option<String>) -> Option<f64> {
    v.map(|t| uo_jsnum::parse::parse_float(&t)).filter(|x| x.is_finite())
}

fn uint(v: Option<String>) -> Option<u32> {
    num(v).filter(|x| *x >= 0.0 && *x <= f64::from(u32::MAX)).map(|x| uo_jsnum::conv::to_uint32(uo_jsnum::math::floor(x)))
}

/// `'Name'!` with the quotes of the name doubled.
fn sheet_prefix(name: &str) -> String {
    format!("'{}'!", name.replace('\'', "''"))
}

/// A rectangle (`parse_range`'s: rows 0 for whole columns, columns 0 for whole rows) as an absolute reference.
fn abs_ref(r: &Rect) -> String {
    if r.r1 == 0 {
        return format!("${}:${}", col_letters(r.c1), col_letters(r.c2));
    }
    if r.c1 == 0 {
        return format!("${}:${}", r.r1, r.r2);
    }
    let a = format!("${}${}", col_letters(r.c1), r.r1);
    if (r.c1, r.r1) == (r.c2, r.r2) { a } else { format!("{a}:${}${}", col_letters(r.c2), r.r2) }
}

/// The parts of a reference list split on `,` or `;` outside quotes.
fn split_list(text: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut in_q = false;
    let mut start = 0;
    for (k, ch) in text.char_indices() {
        match ch {
            '\'' => in_q = !in_q,
            ',' | ';' if !in_q => {
                out.push(&text[start..k]);
                start = k + 1;
            }
            _ => {}
        }
    }
    out.push(&text[start..]);
    out
}

/// One typed reference of sheet `sheet` (its name optional, `$` signs ignored) as a rectangle.
fn typed_rect(part: &str, sheet: &str) -> Option<Rect> {
    let part = part.trim_matches(' ');
    let (name, rest) = split_sheet_ref(part);
    if let Some(n) = name
        && !n.eq_ignore_ascii_case(sheet)
    {
        return None;
    }
    let bare: String = rest.chars().filter(|c| *c != '$').collect::<String>().to_ascii_uppercase();
    let r = parse_range(&bare)?;
    let cols_ok = r.c1 == 0 || (r.c1 >= 1 && r.c2 <= MAX_COLS);
    let rows_ok = r.r1 == 0 || (r.r1 >= 1 && r.r2 <= MAX_ROWS);
    (cols_ok && rows_ok).then_some(r)
}

/// A defined name's formula with this sheet's prefix taken out of each reference (what the dialog shows).
fn shown_formula(formula: &str, sheet: &str) -> String {
    split_list(formula)
        .into_iter()
        .map(|part| {
            let (name, rest) = split_sheet_ref(part);
            match name {
                Some(n) if n.eq_ignore_ascii_case(sheet) => rest.to_owned(),
                _ => part.to_owned(),
            }
        })
        .collect::<Vec<_>>()
        .join(",")
}

impl Session {
    /// The workbook sheet, its frame prefix and suffix of the active view (`None`: no worksheet frame).
    fn setup_frame(&self) -> Option<(usize, usize, String, String)> {
        let vi = self.sel.sheet;
        let si = self.views.get(vi)?.sheet;
        let Some(Some(ws)) = self.book.sheets.get(si) else { return None };
        let f = self.book.frames.get(si)?.as_ref()?;
        if ws.chartsheet.is_some() || !f.has_sheet_data {
            return None;
        }
        Some((vi, si, f.prefix.to_string(), f.suffix.to_string()))
    }

    /// The sheet's `_xlnm` name `name` (lowercase compare), its formula.
    fn sheet_name_formula(&self, si: usize, name: &str) -> Option<String> {
        let local = si as f64;
        self.book
            .workbook
            .defined_names
            .iter()
            .find(|d| d.local_sheet_id == Some(local) && d.name.eq_ignore_ascii_case(name))
            .map(|d| d.formula.clone())
    }

    /// What Page Setup opens on for the active sheet (`None`: a chart sheet or no sheet).
    #[must_use]
    pub fn page_setup(&self) -> Option<PageSetup> {
        let (_, si, prefix, suffix) = self.setup_frame()?;
        let sheet = self.book.workbook.sheets.get(si).map(|s| s.name.clone()).unwrap_or_default();
        let el = |n: &str| xp::element(&suffix, n).ok().flatten();
        let at = |e: &Option<String>, n: &str| e.as_deref().and_then(|e| xp::get_attr(e, n).ok().flatten());
        let po = el("printOptions");
        let pm = el("pageMargins");
        let ps = el("pageSetup");
        let hf = el("headerFooter");
        let margins = pm.as_ref().map(|_| {
            let keys = ["left", "right", "top", "bottom", "header", "footer"];
            let mut m = NORMAL_MARGINS;
            for (slot, k) in m.iter_mut().zip(keys) {
                if let Some(v) = num(at(&pm, k)).filter(|v| *v >= 0.0) {
                    *slot = v;
                }
            }
            m
        });
        let fit = xp::fit_to_page(&prefix)
            .unwrap_or(false)
            .then(|| (uint(at(&ps, "fitToWidth")).unwrap_or(1), uint(at(&ps, "fitToHeight")).unwrap_or(1)));
        let hf_text = |n: &str| hf.as_deref().and_then(|e| xp::child_text(e, n).ok().flatten()).unwrap_or_default();
        let shown = |n: &str| self.sheet_name_formula(si, n).map(|f| shown_formula(&f, &sheet)).unwrap_or_default();
        let (mut rows, mut cols) = (String::new(), String::new());
        for part in split_list(&shown("_xlnm.Print_Titles")) {
            match typed_rect(part, &sheet) {
                Some(r) if r.c1 == 0 => rows = part.to_owned(),
                Some(r) if r.r1 == 0 => cols = part.to_owned(),
                _ => {}
            }
        }
        Some(PageSetup {
            // a `<pageSetup>` without `paperSize` is Letter (the schema's default, as Excel and the export read it)
            paper: ps.as_ref().map(|_| uint(at(&ps, "paperSize")).filter(|p| *p > 0).unwrap_or(1)),
            landscape: at(&ps, "orientation").as_deref() == Some("landscape"),
            scale: num(at(&ps, "scale")).map_or(100, |s| {
                uo_jsnum::conv::to_uint32(uo_jsnum::math::max(10.0, uo_jsnum::math::min(400.0, uo_jsnum::math::floor(s))))
            }),
            fit,
            first_page: on(at(&ps, "useFirstPageNumber")).then(|| uint(at(&ps, "firstPageNumber")).unwrap_or(1)),
            over_then_down: at(&ps, "pageOrder").as_deref() == Some("overThenDown"),
            black_and_white: on(at(&ps, "blackAndWhite")),
            draft: on(at(&ps, "draft")),
            margins,
            center_h: on(at(&po, "horizontalCentered")),
            center_v: on(at(&po, "verticalCentered")),
            gridlines: on(at(&po, "gridLines")),
            headings: on(at(&po, "headings")),
            header: xp::split_sections(&hf_text("oddHeader")),
            footer: xp::split_sections(&hf_text("oddFooter")),
            scale_with_doc: at(&hf, "scaleWithDoc").is_none_or(|v| on(Some(v))),
            align_with_margins: at(&hf, "alignWithMargins").is_none_or(|v| on(Some(v))),
            print_area: shown("_xlnm.Print_Area"),
            title_rows: rows,
            title_cols: cols,
        })
    }

    /// Page Setup's OK: `s` written to the active sheet as one undo step (`Ok(false)`: nothing changed).
    pub fn set_page_setup(&mut self, s: &PageSetup) -> Result<bool, PageSetupRefusal> {
        let (vi, si, prefix, suffix) = self.setup_frame().ok_or(PageSetupRefusal::NoSheet)?;
        let current = self.page_setup().ok_or(PageSetupRefusal::NoSheet)?;
        if !(10..=400).contains(&s.scale) {
            return Err(PageSetupRefusal::Scale);
        }
        if s.fit.is_some_and(|(w, h)| w > 32_767 || h > 32_767) {
            return Err(PageSetupRefusal::Fit);
        }
        if s.first_page.is_some_and(|n| n > 32_767) {
            return Err(PageSetupRefusal::FirstPage);
        }
        if s.margins.is_some_and(|m| m.iter().any(|v| !v.is_finite() || *v < 0.0)) {
            return Err(PageSetupRefusal::Margins);
        }
        let header = xp::join_sections(&s.header);
        let footer = xp::join_sections(&s.footer);
        if header.encode_utf16().count() > MAX_HF || footer.encode_utf16().count() > MAX_HF {
            return Err(PageSetupRefusal::TooLong);
        }
        let sheet = self.book.workbook.sheets.get(si).map(|x| x.name.clone()).unwrap_or_default();
        let names = self.setup_names(si, &sheet, s, &current)?;
        let (new_prefix, new_suffix) =
            self.setup_frame_text(&prefix, &suffix, s, &current, &header, &footer).map_err(|()| PageSetupRefusal::NoSheet)?;
        let mut book = BookStep::default();
        if new_prefix != prefix || new_suffix != suffix {
            book.frames.push((si, [prefix.into(), suffix.into()], [new_prefix.into(), new_suffix.into()]));
        }
        if let Some(after) = names
            && after != self.book.workbook.defined_names
        {
            book.names = Some((self.book.workbook.defined_names.clone(), after));
        }
        if book.frames.is_empty() && book.names.is_none() {
            return Ok(false);
        }
        self.apply_book_step(&book, true);
        self.push_undo_with("pageSetup", Vec::new(), Some(Box::new(book)));
        self.dirty_sheets.insert(vi);
        self.after_cells();
        Ok(true)
    }

    /// The defined names with the print area and titles of sheet `si` replaced (`None`: they stay as they are).
    fn setup_names(
        &self,
        si: usize,
        sheet: &str,
        s: &PageSetup,
        current: &PageSetup,
    ) -> Result<Option<Vec<DefinedName>>, PageSetupRefusal> {
        let area_same = s.print_area.trim_matches(' ') == current.print_area;
        let titles_same = s.title_rows.trim_matches(' ') == current.title_rows && s.title_cols.trim_matches(' ') == current.title_cols;
        if area_same && titles_same {
            return Ok(None);
        }
        let pre = sheet_prefix(sheet);
        let mut names = self.book.workbook.defined_names.clone();
        let local = si as f64;
        let mut put = |name: &str, formula: Option<String>| {
            let at = names.iter().position(|d| d.local_sheet_id == Some(local) && d.name.eq_ignore_ascii_case(name));
            match (at, formula) {
                (Some(i), Some(f)) => names[i].formula = f,
                (Some(i), None) => {
                    names.remove(i);
                }
                (None, Some(f)) => {
                    names.push(DefinedName { name: name.to_owned(), formula: f, local_sheet_id: Some(local), hidden: false })
                }
                (None, None) => {}
            }
        };
        if !area_same {
            let text = s.print_area.trim_matches(' ');
            let formula = if text.is_empty() {
                None
            } else {
                let mut parts = Vec::new();
                for part in split_list(text) {
                    let r = typed_rect(part, sheet).ok_or(PageSetupRefusal::Area)?;
                    parts.push(format!("{pre}{}", abs_ref(&r)));
                }
                Some(parts.join(","))
            };
            put("_xlnm.Print_Area", formula);
        }
        if !titles_same {
            let one = |text: &str, refusal: PageSetupRefusal, rows: bool| -> Result<Option<String>, PageSetupRefusal> {
                let text = text.trim_matches(' ');
                if text.is_empty() {
                    return Ok(None);
                }
                let r = typed_rect(text, sheet).ok_or(refusal)?;
                // a cell range stands for its rows (columns)
                let r = if rows {
                    if r.r1 == 0 {
                        return Err(refusal);
                    }
                    Rect { c1: 0, r1: r.r1, c2: 0, r2: r.r2 }
                } else {
                    if r.c1 == 0 {
                        return Err(refusal);
                    }
                    Rect { c1: r.c1, r1: 0, c2: r.c2, r2: 0 }
                };
                Ok(Some(format!("{pre}{}", abs_ref(&r))))
            };
            let rows = one(&s.title_rows, PageSetupRefusal::TitleRows, true)?;
            let cols = one(&s.title_cols, PageSetupRefusal::TitleCols, false)?;
            // Excel writes the columns first
            let formula = match (cols, rows) {
                (Some(c), Some(r)) => Some(format!("{c},{r}")),
                (c, r) => c.or(r),
            };
            put("_xlnm.Print_Titles", formula);
        }
        Ok(Some(names))
    }

    /// The frame prefix and suffix with `s` written (the elements and attributes it does not edit kept).
    fn setup_frame_text(
        &self,
        prefix: &str,
        suffix: &str,
        s: &PageSetup,
        current: &PageSetup,
        header: &str,
        footer: &str,
    ) -> Result<(String, String), ()> {
        let e = |_| ();
        let p = xp::prefix(suffix).map_err(e)?;
        let flag = |b: bool| b.then_some("1");
        let mut x = suffix.to_owned();

        // <printOptions>
        let old = xp::element(&x, "printOptions").map_err(e)?;
        let mut po = old.clone().unwrap_or_else(|| format!("<{p}printOptions/>"));
        for (k, v) in
            [("horizontalCentered", s.center_h), ("verticalCentered", s.center_v), ("gridLines", s.gridlines), ("headings", s.headings)]
        {
            if v != (xp::get_attr(&po, k).map_err(e)?.as_deref().is_some_and(|a| a == "1" || a == "true")) {
                po = xp::set_attr(&po, k, flag(v)).map_err(e)?;
            }
        }
        if old.as_deref() != Some(po.as_str()) {
            x = xp::put_element(&x, "printOptions", xp::has_attrs(&po).then_some(po.as_str())).map_err(e)?;
        }

        // <pageMargins>
        if let Some(m) = s.margins
            && current.margins != Some(m)
        {
            let mut pm = xp::element(&x, "pageMargins").map_err(e)?.unwrap_or_else(|| format!("<{p}pageMargins/>"));
            for (k, v) in ["left", "right", "top", "bottom", "header", "footer"].into_iter().zip(m) {
                pm = xp::set_attr(&pm, k, Some(&xp::number_text(v))).map_err(e)?;
            }
            x = xp::put_element(&x, "pageMargins", Some(&pm)).map_err(e)?;
        }

        // <pageSetup>
        let old = xp::element(&x, "pageSetup").map_err(e)?;
        let mut ps = old.clone().unwrap_or_else(|| format!("<{p}pageSetup/>"));
        let set = |ps: &mut String, k: &str, v: Option<String>| -> Result<(), ()> {
            if xp::get_attr(ps, k).map_err(e)? != v {
                *ps = xp::set_attr(ps, k, v.as_deref()).map_err(e)?;
            }
            Ok(())
        };
        if let Some(paper) = s.paper
            && current.paper != Some(paper)
        {
            set(&mut ps, "paperSize", Some(paper.to_string()))?;
        }
        let paper_unset = s.paper.is_none() && old.is_none();
        if s.landscape != current.landscape {
            set(&mut ps, "orientation", Some(if s.landscape { "landscape" } else { "portrait" }.to_owned()))?;
        }
        if s.scale != current.scale {
            set(&mut ps, "scale", (s.scale != 100).then(|| s.scale.to_string()))?;
        }
        if let Some((w, h)) = s.fit
            && current.fit != s.fit
        {
            set(&mut ps, "fitToWidth", (w != 1).then(|| w.to_string()))?;
            set(&mut ps, "fitToHeight", (h != 1).then(|| h.to_string()))?;
        }
        if s.over_then_down != current.over_then_down {
            set(&mut ps, "pageOrder", s.over_then_down.then(|| "overThenDown".to_owned()))?;
        }
        if s.black_and_white != current.black_and_white {
            set(&mut ps, "blackAndWhite", flag(s.black_and_white).map(str::to_owned))?;
        }
        if s.draft != current.draft {
            set(&mut ps, "draft", flag(s.draft).map(str::to_owned))?;
        }
        if s.first_page != current.first_page {
            set(&mut ps, "useFirstPageNumber", s.first_page.map(|_| "1".to_owned()))?;
            set(&mut ps, "firstPageNumber", s.first_page.map(|n| n.to_string()))?;
        }
        // a new `<pageSetup>` with no paper would print on Letter: it names the paper the sheet printed on before (A4,
        // the export's printer paper)
        if paper_unset && xp::has_attrs(&ps) {
            set(&mut ps, "paperSize", Some(DEFAULT_PAPER.to_string()))?;
        }
        if old.as_deref() != Some(ps.as_str()) && (old.is_some() || xp::has_attrs(&ps)) {
            x = xp::put_element(&x, "pageSetup", Some(&ps)).map_err(e)?;
        }

        // <headerFooter>
        let old = xp::element(&x, "headerFooter").map_err(e)?;
        let mut hf = old.clone().unwrap_or_else(|| format!("<{p}headerFooter/>"));
        if xp::join_sections(&current.header) != header || old.is_none() {
            hf = xp::set_hf_child(&hf, &p, "oddHeader", Some(header)).map_err(e)?;
        }
        if xp::join_sections(&current.footer) != footer || old.is_none() {
            hf = xp::set_hf_child(&hf, &p, "oddFooter", Some(footer)).map_err(e)?;
        }
        if s.scale_with_doc != current.scale_with_doc {
            hf = xp::set_attr(&hf, "scaleWithDoc", (!s.scale_with_doc).then_some("0")).map_err(e)?;
        }
        if s.align_with_margins != current.align_with_margins {
            hf = xp::set_attr(&hf, "alignWithMargins", (!s.align_with_margins).then_some("0")).map_err(e)?;
        }
        if old.as_deref() != Some(hf.as_str()) {
            let keep = xp::hf_has_children(&hf) || xp::has_attrs(&hf);
            x = xp::put_element(&x, "headerFooter", keep.then_some(hf.as_str())).map_err(e)?;
        }

        // <sheetPr><pageSetUpPr fitToPage>
        let pre = if s.fit.is_some() != current.fit.is_some() {
            xp::set_fit_to_page(prefix, s.fit.is_some()).map_err(e)?
        } else {
            prefix.to_owned()
        };
        Ok((pre, x))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn references_read_and_write() {
        assert_eq!(abs_ref(&parse_range("A1:D20").unwrap()), "$A$1:$D$20");
        assert_eq!(abs_ref(&parse_range("1:2").unwrap()), "$1:$2");
        assert_eq!(abs_ref(&parse_range("B:C").unwrap()), "$B:$C");
        assert_eq!(abs_ref(&parse_range("C3").unwrap()), "$C$3");
        assert_eq!(typed_rect(" 'My sheet'!$a$1:$b$2 ", "my sheet"), parse_range("A1:B2"));
        assert_eq!(typed_rect("Other!A1", "Sheet1"), None);
        assert_eq!(shown_formula("'It''s'!$A$1:$B$2,'It''s'!$D$1", "It's"), "$A$1:$B$2,$D$1");
        assert_eq!(split_list("A1:B2;C3,'a,b'!D4"), vec!["A1:B2", "C3", "'a,b'!D4"]);
        assert_eq!(sheet_prefix("It's"), "'It''s'!");
    }
}
