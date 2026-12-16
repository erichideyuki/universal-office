//! Page Setup (`Session::page_setup` / `set_page_setup`): the page, margins, header and footer and sheet options
//! written to the worksheet frame, the print area and titles as the sheet's `_xlnm` names, undo, and what the
//! session reads back after a save.
//!
//! Run: `cargo test -p uo-xlsx --features edit,facet --test edit_page_setup`
#![cfg(all(feature = "edit", feature = "facet"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_calc::{Clock, RandomSource};
use uo_opc::package::{CaseFold, OpenOptions};
use uo_opc::{Limits, Package};
use uo_xlsx::session::{PageSetup, PageSetupRefusal, Session, SessionOpts};

fn opts() -> SessionOpts {
    SessionOpts { locale: "en-US".to_owned(), clock: Clock { now_serial: 45672.5 }, year: 2025.0, ..SessionOpts::default() }
}

fn part_xml(s: &mut Session, name: &str) -> String {
    let b = s.save().unwrap();
    let p = Package::open(&b, &Limits::DEFAULT, &OpenOptions { case_fold: CaseFold::Ascii, ..OpenOptions::default() }).unwrap();
    String::from_utf8(p.part(name).unwrap().unwrap().to_vec()).unwrap()
}

fn sheet1(s: &mut Session) -> String {
    part_xml(s, "xl/worksheets/sheet1.xml")
}

#[test]
fn the_page_tab_and_margins_reach_the_file_and_undo() {
    let mut s = Session::new_blank(opts(), RandomSource::seeded(7)).unwrap();
    let start = s.page_setup().unwrap();
    assert_eq!(start.scale, 100);
    assert!(start.fit.is_none() && !start.landscape);
    let mut p = start.clone();
    p.paper = Some(9);
    p.landscape = true;
    p.fit = Some((1, 0));
    p.margins = Some([0.25, 0.25, 0.75, 0.75, 0.3, 0.3]);
    p.center_h = true;
    p.gridlines = true;
    p.headings = true;
    p.first_page = Some(3);
    p.over_then_down = true;
    assert_eq!(s.set_page_setup(&p), Ok(true));
    assert_eq!(s.undo_label(), Some("pageSetup"));
    assert_eq!(s.page_setup().unwrap(), p);
    let x = sheet1(&mut s);
    assert!(x.contains(r#"<pageSetUpPr fitToPage="1"/>"#), "{x}");
    assert!(x.contains(r#"<printOptions horizontalCentered="1" gridLines="1" headings="1"/>"#), "{x}");
    assert!(x.contains(r#"left="0.25" right="0.25""#), "{x}");
    for a in [
        r#"paperSize="9""#,
        r#"orientation="landscape""#,
        r#"fitToHeight="0""#,
        r#"pageOrder="overThenDown""#,
        r#"useFirstPageNumber="1""#,
        r#"firstPageNumber="3""#,
    ] {
        assert!(x.contains(a), "{a} in {x}");
    }
    assert!(!x.contains("fitToWidth"), "1 is the default: {x}");
    // the schema order: printOptions, pageMargins, pageSetup
    let (a, b, c) = (x.find("<printOptions").unwrap(), x.find("<pageMargins").unwrap(), x.find("<pageSetup ").unwrap());
    assert!(a < b && b < c, "{x}");
    // the same again changes nothing
    assert_eq!(s.set_page_setup(&p), Ok(false));
    // undo brings the blank sheet back; redo the setup
    assert!(s.undo());
    assert_eq!(s.page_setup().unwrap(), start);
    assert!(!sheet1(&mut s).contains("fitToPage"));
    assert!(s.redo());
    assert_eq!(s.page_setup().unwrap(), p);
    // the saved file reads back the same
    let mut back = Session::open(&s.save().unwrap(), opts(), RandomSource::seeded(7)).unwrap();
    assert_eq!(back.page_setup().unwrap(), p);
    // Adjust to 80 % takes fitToPage off and keeps the other attributes
    let mut q = p.clone();
    q.fit = None;
    q.scale = 80;
    q.gridlines = false;
    q.headings = false;
    q.center_h = false;
    assert_eq!(back.set_page_setup(&q), Ok(true));
    let y = sheet1(&mut back);
    assert!(!y.contains("fitToPage") && !y.contains("<printOptions"), "{y}");
    assert!(y.contains(r#"scale="80""#) && y.contains(r#"paperSize="9""#), "{y}");
}

#[test]
fn header_footer_sections_and_their_limits() {
    let mut s = Session::new_blank(opts(), RandomSource::seeded(7)).unwrap();
    let mut p = s.page_setup().unwrap();
    p.header = ["&D".to_owned(), "Budget & plan".to_owned(), String::new()];
    p.footer = [String::new(), "Page &P of &N".to_owned(), "&A".to_owned()];
    p.align_with_margins = false;
    assert_eq!(s.set_page_setup(&p), Ok(true));
    let x = sheet1(&mut s);
    assert!(
        x.contains(r#"<headerFooter alignWithMargins="0"><oddHeader>&amp;L&amp;D&amp;CBudget &amp; plan</oddHeader><oddFooter>&amp;CPage &amp;P of &amp;N&amp;R&amp;A</oddFooter></headerFooter>"#),
        "{x}"
    );
    assert_eq!(s.page_setup().unwrap(), p);
    // emptied: the element goes once nothing is left in it
    p.header = Default::default();
    p.footer = Default::default();
    p.align_with_margins = true;
    assert_eq!(s.set_page_setup(&p), Ok(true));
    assert!(!sheet1(&mut s).contains("headerFooter"));
    // Excel's limit of 255 characters
    p.header[1] = "x".repeat(254);
    assert_eq!(s.set_page_setup(&p), Err(PageSetupRefusal::TooLong));
    let mut bad = s.page_setup().unwrap();
    bad.scale = 401;
    assert_eq!(s.set_page_setup(&bad), Err(PageSetupRefusal::Scale));
    bad.scale = 100;
    bad.margins = Some([-1.0, 0.7, 0.75, 0.75, 0.3, 0.3]);
    assert_eq!(s.set_page_setup(&bad), Err(PageSetupRefusal::Margins));
}

#[test]
fn print_area_and_titles_are_the_sheets_names() {
    let mut s = Session::new_blank(opts(), RandomSource::seeded(7)).unwrap();
    let mut p = s.page_setup().unwrap();
    p.print_area = "a1:d20; F1:G5".to_owned();
    p.title_rows = "1:2".to_owned();
    p.title_cols = "$A$3:$B$3".to_owned();
    assert_eq!(s.set_page_setup(&p), Ok(true));
    let wb = part_xml(&mut s, "xl/workbook.xml");
    assert!(
        wb.contains(r#"<definedName name="_xlnm.Print_Area" localSheetId="0">'Sheet1'!$A$1:$D$20,'Sheet1'!$F$1:$G$5</definedName>"#),
        "{wb}"
    );
    assert!(wb.contains(r#"<definedName name="_xlnm.Print_Titles" localSheetId="0">'Sheet1'!$A:$B,'Sheet1'!$1:$2</definedName>"#), "{wb}");
    let read = s.page_setup().unwrap();
    assert_eq!(read.print_area, "$A$1:$D$20,$F$1:$G$5");
    assert_eq!((read.title_rows.as_str(), read.title_cols.as_str()), ("$1:$2", "$A:$B"));
    // a reference to another sheet, or columns where rows go, is refused
    let mut bad = read.clone();
    bad.print_area = "Other!A1:B2".to_owned();
    assert_eq!(s.set_page_setup(&bad), Err(PageSetupRefusal::Area));
    bad.print_area = read.print_area.clone();
    bad.title_rows = "A:B".to_owned();
    assert_eq!(s.set_page_setup(&bad), Err(PageSetupRefusal::TitleRows));
    // Clear Print Area removes the name from the file, and undo puts it back
    let mut clear = read.clone();
    clear.print_area = String::new();
    assert_eq!(s.set_page_setup(&clear), Ok(true));
    assert!(!part_xml(&mut s, "xl/workbook.xml").contains("Print_Area"));
    assert!(s.undo());
    assert!(part_xml(&mut s, "xl/workbook.xml").contains("_xlnm.Print_Area"));
    assert_eq!(s.page_setup().unwrap().print_area, "$A$1:$D$20,$F$1:$G$5");
}

#[test]
fn what_the_editor_does_not_edit_is_kept() {
    let mut s = Session::new_blank(opts(), RandomSource::seeded(7)).unwrap();
    let mut p: PageSetup = s.page_setup().unwrap();
    p.paper = Some(1);
    p.header[1] = "&F".to_owned();
    assert_eq!(s.set_page_setup(&p), Ok(true));
    // the paper and header survive a change of the orientation alone
    p.landscape = true;
    assert_eq!(s.set_page_setup(&p), Ok(true));
    let x = sheet1(&mut s);
    assert!(x.contains(r#"paperSize="1""#) && x.contains("<oddHeader>&amp;C&amp;F</oddHeader>"), "{x}");
    // the margins of a sheet without <pageMargins> are left to the locale until set
    let q = s.page_setup().unwrap();
    if q.margins.is_none() {
        assert!(!x.contains("<pageMargins"), "{x}");
    }
}

#[test]
fn a_new_page_setup_keeps_the_paper_and_unchanged_names_are_no_step() {
    let mut s = Session::new_blank(opts(), RandomSource::seeded(7)).unwrap();
    // a blank sheet names no paper; turning it landscape must not make it Letter (a bare `<pageSetup>` is Letter)
    let start = s.page_setup().unwrap();
    assert_eq!(start.paper, None);
    let mut p = start.clone();
    p.landscape = true;
    assert_eq!(s.set_page_setup(&p), Ok(true));
    let x = sheet1(&mut s);
    assert!(x.contains(r#"paperSize="9""#), "{x}");
    assert_eq!(s.page_setup().unwrap().paper, Some(9));

    // the first page number has a limit
    let mut q = s.page_setup().unwrap();
    q.first_page = Some(40_000);
    assert_eq!(s.set_page_setup(&q), Err(PageSetupRefusal::FirstPage));
    assert_eq!(PageSetupRefusal::FirstPage.code(), "firstPage");

    // the print area typed again in another form is no change
    let mut a = s.page_setup().unwrap();
    a.print_area = "A1:C10".to_owned();
    assert_eq!(s.set_page_setup(&a), Ok(true));
    let mut b = s.page_setup().unwrap();
    b.print_area = "$a$1:$c$10".to_owned();
    assert_eq!(s.set_page_setup(&b), Ok(false));
    assert_eq!(s.undo_label(), Some("pageSetup"));
    s.undo();
    assert_eq!(s.page_setup().unwrap().print_area, "");
}
