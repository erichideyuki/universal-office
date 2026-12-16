//! Sort, Remove Duplicates and AutoFilter (`session/sort.rs`, `session/filter.rs`): Excel's order, formulas and
//! hyperlinks moving with their rows, the filter's XML and hidden rows, undo/redo and the saved file.
//!
//! Run: `cargo test -p uo-xlsx --features edit,facet --test edit_sort`
#![cfg(all(feature = "edit", feature = "facet"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_calc::{Clock, RandomSource};
use uo_opc::package::{CaseFold, OpenOptions, SaveOptions};
use uo_opc::{Limits, Package};
use uo_xlsx::session::{Rect, Session, SessionOpts, SortKey, SortRefusal};

const HEAD: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>"#;
const NS: &str = r#"xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships""#;

fn n(r: &str, v: f64) -> String {
    format!(r#"<c r="{r}"><v>{v}</v></c>"#)
}

fn f(r: &str, formula: &str) -> String {
    format!(r#"<c r="{r}"><f>{formula}</f></c>"#)
}

fn t(r: &str, s: &str) -> String {
    format!(r#"<c r="{r}" t="inlineStr"><is><t>{s}</t></is></c>"#)
}

/// Nome / Valor / Dobro with five rows (a blank name, a text value, a repeated name in another case) and a link on A2.
fn book(extra: &str) -> Vec<u8> {
    let rows = [
        format!("{}{}{}", t("A1", "Nome"), t("B1", "Valor"), t("C1", "Dobro")),
        format!("{}{}{}", t("A2", "banana"), n("B2", 3.0), f("C2", "B2*2")),
        format!("{}{}{}", t("A3", "Abacaxi"), n("B3", 1.0), f("C3", "B3*2")),
        format!("{}{}", n("B4", 2.0), f("C4", "B4*2")),
        format!("{}{}{}", t("A5", "cereja"), t("B5", "x"), f("C5", "B5")),
        format!("{}{}{}", t("A6", "abacaxi"), n("B6", 1.0), f("C6", "B6*2")),
    ];
    let mut data = String::new();
    for (i, r) in rows.iter().enumerate() {
        data.push_str(&format!(r#"<row r="{}">{r}</row>"#, i + 1));
    }
    let sheet = format!(
        r#"{HEAD}<worksheet {NS}><sheetData>{data}</sheetData>{extra}<hyperlinks><hyperlink ref="A2" location="Dados!B2" display="b"/></hyperlinks><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>"#
    );
    let ct = format!(
        r#"{HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>"#
    );
    let rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>"#
    );
    let wb = format!(r#"{HEAD}<workbook {NS}><sheets><sheet name="Dados" sheetId="1" r:id="rId1"/></sheets></workbook>"#);
    let wb_rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>"#
    );
    let parts = vec![
        ("[Content_Types].xml".to_owned(), ct.into_bytes()),
        ("_rels/.rels".to_owned(), rels.into_bytes()),
        ("xl/workbook.xml".to_owned(), wb.into_bytes()),
        ("xl/_rels/workbook.xml.rels".to_owned(), wb_rels.into_bytes()),
        ("xl/worksheets/sheet1.xml".to_owned(), sheet.into_bytes()),
    ];
    let o = OpenOptions { case_fold: CaseFold::Ascii, ..OpenOptions::default() };
    Package::from_parts(parts, &Limits::DEFAULT, &o).save(&SaveOptions::default()).unwrap()
}

fn open(bytes: Vec<u8>) -> Session {
    let opts = SessionOpts { locale: "en-US".to_owned(), clock: Clock { now_serial: 45672.5 }, year: 2025.0, ..SessionOpts::default() };
    Session::open_with(bytes, opts, RandomSource::seeded(7), None).unwrap()
}

fn u(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

/// The bar text of a cell (`=` + the formula, or the value).
fn bar(s: &mut Session, vi: usize, a1: (u32, u32)) -> String {
    String::from_utf16_lossy(&s.bar_text(vi, a1.0, a1.1).edit)
}

/// The displayed value of a cell of sheet `vi`.
fn shown(s: &mut Session, vi: usize, col: u32, row: u32) -> String {
    let keep = s.selection().sheet;
    s.select_sheet(vi);
    let t = String::from_utf16_lossy(&s.display_text_at(col, row));
    s.select_sheet(keep);
    t
}

fn sheet_xml(s: &Session, n: u32) -> String {
    s.part_text(&format!("xl/worksheets/sheet{n}.xml")).unwrap()
}

fn column(s: &mut Session, col: u32) -> Vec<String> {
    (2..=6).map(|r| shown(s, 0, col, r)).collect()
}

fn whole() -> Option<Rect> {
    Some(Rect { c1: 1, r1: 1, c2: 3, r2: 6 })
}

#[test]
fn sort_follows_excel_order_and_moves_formulas_and_links() {
    let mut s = open(book(""));
    s.sort(whole(), &[SortKey { col: 1, descending: false }], true).unwrap();
    assert_eq!(column(&mut s, 1), ["Abacaxi", "abacaxi", "banana", "cereja", ""]);
    assert_eq!(column(&mut s, 3), ["2", "2", "6", "x", "4"]);
    assert_eq!(bar(&mut s, 0, (3, 2)), "=B2*2");
    assert_eq!(bar(&mut s, 0, (3, 4)), "=B4*2");
    assert_eq!(s.undo_label().as_deref(), Some("sort"));
    let x = sheet_xml(&open(s.save().unwrap()), 1);
    assert!(x.contains(r#"<hyperlink ref="A4""#), "{x}");
    // descending: text above numbers, blanks still last
    s.sort(whole(), &[SortKey { col: 2, descending: true }], true).unwrap();
    assert_eq!(column(&mut s, 2), ["x", "3", "2", "1", "1"]);
    assert!(s.undo() && s.undo());
    assert_eq!(column(&mut s, 1), ["banana", "Abacaxi", "", "cereja", "abacaxi"]);
    let x = sheet_xml(&open(s.save().unwrap()), 1);
    assert!(x.contains(r#"<hyperlink ref="A2""#), "{x}");
}

#[test]
fn quick_sort_takes_the_region_and_guesses_the_header() {
    let mut s = open(book(""));
    s.select_range("B3").unwrap();
    assert_eq!(s.current_region(), Rect { c1: 1, r1: 1, c2: 3, r2: 6 });
    assert!(s.guess_header(s.current_region()));
    s.sort(None, &[SortKey { col: 2, descending: false }], true).unwrap();
    assert_eq!(shown(&mut s, 0, 1, 1), "Nome");
    assert_eq!(column(&mut s, 2), ["1", "1", "2", "3", "x"]);
}

#[test]
fn remove_duplicates_packs_the_rows_up() {
    let mut s = open(book(""));
    assert_eq!(s.remove_duplicates(whole(), &[1, 2], true), Ok((1, 4)));
    assert_eq!(column(&mut s, 1), ["banana", "Abacaxi", "", "cereja", ""]);
    assert_eq!(shown(&mut s, 0, 3, 6), "");
    assert_eq!(bar(&mut s, 0, (3, 6)), "");
    assert!(s.undo());
    assert_eq!(shown(&mut s, 0, 1, 6), "abacaxi");
    assert_eq!(s.remove_duplicates(whole(), &[3], true), Ok((1, 4)));
}

#[test]
fn filter_hides_rows_writes_criteria_and_undoes() {
    let mut s = open(book(""));
    s.select_range("A1").unwrap();
    assert_eq!(s.toggle_auto_filter(), Ok(true));
    assert_eq!(s.auto_filter_range(), Some(Rect { c1: 1, r1: 1, c2: 3, r2: 6 }));
    let all = s.filter_items(1).unwrap();
    assert_eq!(all.values.iter().map(|v| v.0.as_str()).collect::<Vec<_>>(), ["Abacaxi", "banana", "cereja"]);
    assert_eq!(all.blanks, Some(true));
    s.set_column_filter(1, Some(&["banana".to_owned(), "CEREJA".to_owned()]), false).unwrap();
    let hidden: Vec<bool> = (2..=6).map(|r| s.row_height_pt(r) == 0.0).collect();
    assert_eq!(hidden, [false, true, true, false, true]);
    let items = s.filter_items(1).unwrap();
    assert!(items.active && items.values.iter().any(|v| v.0 == "banana" && v.1) && items.values.iter().any(|v| v.0 == "Abacaxi" && !v.1));
    assert_eq!(items.blanks, Some(false));
    // the other columns list only the rows column A shows
    assert_eq!(s.filter_items(2).unwrap().values.iter().map(|v| v.0.as_str()).collect::<Vec<_>>(), ["3", "x"]);
    let x = sheet_xml(&open(s.save().unwrap()), 1);
    assert!(x.contains(r#"<autoFilter ref="A1:C6"><filterColumn colId="0"><filters><filter val="banana"/><filter val="CEREJA"/></filters></filterColumn></autoFilter>"#), "{x}");
    let r = open(s.save().unwrap());
    assert!(r.row_height_pt(3) == 0.0 && r.row_height_pt(2) > 0.0);
    // a sort under the filter moves only the visible rows
    s.sort_filter_column(1, true).unwrap();
    assert_eq!(column(&mut s, 1), ["cereja", "Abacaxi", "", "banana", "abacaxi"]);
    assert!(s.undo());
    assert!(s.undo());
    assert!((2..=6).all(|r| s.row_height_pt(r) > 0.0));
    assert!(!sheet_xml(&open(s.save().unwrap()), 1).contains("filterColumn"));
    assert!(s.redo());
    assert!(s.row_height_pt(3) == 0.0);
    s.clear_filters().unwrap();
    assert!((2..=6).all(|r| s.row_height_pt(r) > 0.0));
    s.set_column_filter(2, Some(&["1".to_owned()]), false).unwrap();
    assert_eq!(s.toggle_auto_filter(), Ok(false));
    assert!((2..=6).all(|r| s.row_height_pt(r) > 0.0));
    assert!(!sheet_xml(&open(s.save().unwrap()), 1).contains("autoFilter"));
}

#[test]
fn refusals_change_nothing() {
    let mut s = open(book(r#"<mergeCells count="1"><mergeCell ref="A3:B3"/></mergeCells>"#));
    assert_eq!(s.sort(whole(), &[SortKey { col: 1, descending: false }], true), Err(SortRefusal::Merge));
    assert_eq!(s.remove_duplicates(whole(), &[], true), Err(SortRefusal::Merge));
    assert!(!s.can_undo());
    assert_eq!(s.sort(Some(Rect { c1: 5, r1: 1, c2: 6, r2: 4 }), &[SortKey { col: 5, descending: false }], false), Err(SortRefusal::Empty));
}

#[test]
fn arrays_and_spills_cut_by_the_range_are_refused() {
    // a CSE array E2:E3 whose anchor sits above the sorted rows: its member E3 cannot move alone
    let mut s = open(book(""));
    let mut s2 = open({
        let b = book("");
        let mut p = Package::open(&b, &Limits::DEFAULT, &OpenOptions { case_fold: CaseFold::Ascii, ..OpenOptions::default() }).unwrap();
        let x = String::from_utf8(p.part("xl/worksheets/sheet1.xml").unwrap().unwrap().to_vec()).unwrap();
        let x = x
            .replace(r#"</row><row r="3">"#, r#"<c r="E2"><f t="array" ref="E2:E3">B2:B3*2</f><v>6</v></c></row><row r="3">"#)
            .replace(r#"</row><row r="4">"#, r#"<c r="E3"><v>2</v></c></row><row r="4">"#);
        p.set_part("xl/worksheets/sheet1.xml", x.into_bytes());
        p.save(&SaveOptions::default()).unwrap()
    });
    let r = Some(Rect { c1: 1, r1: 3, c2: 5, r2: 6 });
    assert_eq!(s2.sort(r, &[SortKey { col: 1, descending: false }], false), Err(SortRefusal::Array));
    assert!(!s2.can_undo());
    // the same rows without the array sort
    assert_eq!(s.sort(r, &[SortKey { col: 1, descending: false }], false), Ok(()));
}

#[test]
fn a_custom_view_filter_is_not_the_sheet_filter() {
    let view = r#"<customSheetViews><customSheetView guid="{00000000-0000-0000-0000-000000000001}"><autoFilter ref="A1:C6"><filterColumn colId="0"><filters><filter val="x"/></filters></filterColumn></autoFilter></customSheetView></customSheetViews>"#;
    let mut s = open(book(view));
    assert_eq!(s.auto_filter_range(), None);
    s.select_range("A1").unwrap();
    assert_eq!(s.toggle_auto_filter(), Ok(true));
    let x = sheet_xml(&open(s.save().unwrap()), 1);
    assert!(x.contains(r#"<autoFilter ref="A1:C6"/><customSheetViews>"#), "{x}");
    assert!(x.contains(r#"<filter val="x"/>"#), "{x}");
    // a sort elsewhere is not limited to shown rows by the view's criteria
    assert!((2..=6).all(|r| s.row_height_pt(r) > 0.0));
}

#[test]
fn remove_duplicates_keeps_distinct_errors_and_refuses_hidden_rows() {
    let mut s = open(book(""));
    for (row, f) in [(7, "=NA()"), (8, "=1/0"), (9, "=NA()")] {
        s.set_cell_value(5, row, &u(f));
    }
    let r = Some(Rect { c1: 5, r1: 7, c2: 5, r2: 9 });
    assert_eq!(s.remove_duplicates(r, &[5], false), Ok((1, 2)));
    assert_eq!(shown(&mut s, 0, 5, 8), "#DIV/0!");
    assert!(s.undo());
    s.select_range("A4").unwrap();
    s.set_hidden(false, true);
    assert_eq!(s.remove_duplicates(whole(), &[1], true), Err(SortRefusal::Hidden));
}

#[test]
fn the_filter_grows_over_new_rows_and_a_sort_elsewhere_moves_every_row() {
    let mut s = open(book(""));
    s.select_range("A1").unwrap();
    assert_eq!(s.toggle_auto_filter(), Ok(true));
    s.set_cell_value(1, 7, &u("banana"));
    s.set_cell_value(1, 8, &u("kiwi"));
    s.set_column_filter(1, Some(&["banana".to_owned()]), false).unwrap();
    assert_eq!(s.auto_filter_range(), Some(Rect { c1: 1, r1: 1, c2: 3, r2: 8 }));
    assert!(s.row_height_pt(8) == 0.0 && s.row_height_pt(7) > 0.0);
    // every value but the excluded ones, for a menu that listed only part of the column
    s.set_column_filter_except(1, &["KIWI".to_owned()], false).unwrap();
    assert!(s.row_height_pt(8) == 0.0 && s.row_height_pt(3) > 0.0 && s.row_height_pt(4) == 0.0);
    // data outside the filter range sorts whole, hidden rows included
    for (row, v) in [(2, 3.0), (3, 1.0), (4, 2.0)] {
        s.set_cell_value(6, row, &u(&v.to_string()));
    }
    s.sort(Some(Rect { c1: 6, r1: 2, c2: 6, r2: 4 }), &[SortKey { col: 6, descending: false }], false).unwrap();
    assert_eq!((2..=4).map(|r| shown(&mut s, 0, 6, r)).collect::<Vec<_>>(), ["1", "2", "3"]);
}
