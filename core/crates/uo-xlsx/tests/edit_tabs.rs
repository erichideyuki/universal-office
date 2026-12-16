//! The sheet tab commands (`session/tabs.rs`, `save/tabs.rs`): Rename, Delete, Move, Hide/Unhide and Tab Color, the
//! formulas, names, links and tables that follow, and the refusals.
//!
//! Run: `cargo test -p uo-xlsx --features edit,facet --test edit_tabs`
#![cfg(all(feature = "edit", feature = "facet"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_calc::{Clock, RandomSource};
use uo_opc::package::{CaseFold, OpenOptions, SaveOptions};
use uo_opc::{Limits, Package};
use uo_xlsx::session::{Session, SessionOpts, SheetState, TabRefusal};

const HEAD: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>"#;
const NS: &str = r#"xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships""#;
const WS: &str = "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml";
const REL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

fn n(r: &str, v: f64) -> String {
    format!(r#"<c r="{r}"><v>{v}</v></c>"#)
}

fn f(r: &str, formula: &str) -> String {
    format!(r#"<c r="{r}"><f>{formula}</f></c>"#)
}

fn t(r: &str, s: &str) -> String {
    format!(r#"<c r="{r}" t="inlineStr"><is><t>{s}</t></is></c>"#)
}

fn sheet(rows: &[String], extra: &str) -> String {
    let mut data = String::new();
    for (i, r) in rows.iter().enumerate() {
        data.push_str(&format!(r#"<row r="{}">{r}</row>"#, i + 1));
    }
    format!(r#"{HEAD}<worksheet {NS}><sheetData>{data}</sheetData>{extra}</worksheet>"#)
}

/// Jan, Fev, Mar. Jan reads Fev, a 3-D sum over the three and Fev's table "Vendas"; Fev links to Mar; the names
/// `Total` (Fev) and `Local` (Mar's own).
fn book(protect: bool) -> Vec<u8> {
    let jan = sheet(&[n("A1", 1.0), f("A2", "Fev!A1*2"), f("A3", "SUM(Jan:Mar!A1)"), f("A4", "SUM(Vendas[Qtd])")], "");
    let fev = sheet(
        &[format!("{}{}", n("A1", 10.0), t("C1", "Qtd")), n("C2", 5.0), n("C3", 7.0)],
        r#"<hyperlinks><hyperlink ref="A1" location="Mar!A1" display="m"/></hyperlinks><tableParts count="1"><tablePart r:id="rId1"/></tableParts>"#,
    );
    let mar = sheet(&[format!("{}{}", n("A1", 100.0), f("B1", "Fev!A1+1"))], "");
    let table = format!(
        r#"{HEAD}<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="1" name="Vendas" displayName="Vendas" ref="C1:C3" totalsRowShown="0"><tableColumns count="1"><tableColumn id="1" name="Qtd"/></tableColumns></table>"#
    );
    let ct = format!(
        r#"{HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="{WS}"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="{WS}"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="{WS}"/><Override PartName="/xl/tables/table1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/></Types>"#
    );
    let rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>"#
    );
    let lock = if protect { r#"<workbookProtection lockStructure="1"/>"# } else { "" };
    let wb = format!(
        r#"{HEAD}<workbook {NS}>{lock}<bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="Jan" sheetId="1" r:id="rId1"/><sheet name="Fev" sheetId="2" r:id="rId2"/><sheet name="Mar" sheetId="3" r:id="rId3"/></sheets><definedNames><definedName name="Local" localSheetId="2">Mar!$A$1</definedName><definedName name="Total">Fev!$A$1</definedName></definedNames></workbook>"#
    );
    let wb_rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="{REL}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="{REL}/worksheet" Target="worksheets/sheet3.xml"/></Relationships>"#
    );
    let fev_rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{REL}/table" Target="../tables/table1.xml"/></Relationships>"#
    );
    let parts = vec![
        ("[Content_Types].xml".to_owned(), ct.into_bytes()),
        ("_rels/.rels".to_owned(), rels.into_bytes()),
        ("xl/workbook.xml".to_owned(), wb.into_bytes()),
        ("xl/_rels/workbook.xml.rels".to_owned(), wb_rels.into_bytes()),
        ("xl/worksheets/sheet1.xml".to_owned(), jan.into_bytes()),
        ("xl/worksheets/sheet2.xml".to_owned(), fev.into_bytes()),
        ("xl/worksheets/_rels/sheet2.xml.rels".to_owned(), fev_rels.into_bytes()),
        ("xl/worksheets/sheet3.xml".to_owned(), mar.into_bytes()),
        ("xl/tables/table1.xml".to_owned(), table.into_bytes()),
    ];
    let o = OpenOptions { case_fold: CaseFold::Ascii, ..OpenOptions::default() };
    Package::from_parts(parts, &Limits::DEFAULT, &o).save(&SaveOptions::default()).unwrap()
}

fn open(bytes: Vec<u8>) -> Session {
    let opts = SessionOpts { locale: "en-US".to_owned(), clock: Clock { now_serial: 45672.5 }, year: 2025.0, ..SessionOpts::default() };
    Session::open_with(bytes, opts, RandomSource::seeded(7), None).unwrap()
}

fn bar(s: &mut Session, vi: usize, col: u32, row: u32) -> String {
    String::from_utf16_lossy(&s.bar_text(vi, col, row).edit)
}

fn shown(s: &mut Session, vi: usize, col: u32, row: u32) -> String {
    let keep = s.selection().sheet;
    s.select_sheet(vi);
    let t = String::from_utf16_lossy(&s.display_text_at(col, row));
    s.select_sheet(keep);
    t
}

fn workbook(s: &Session) -> String {
    s.part_text("xl/workbook.xml").unwrap()
}

#[test]
fn rename_carries_formulas_names_links_and_unsaved_edits() {
    let mut s = open(book(false));
    s.select_sheet(0);
    s.select_range("B1").unwrap();
    let text: Vec<u16> = "=Fev!A1+5".encode_utf16().collect();
    s.set_active_cell_text(&text);
    s.rename_sheet(1, "Fev 2026").unwrap();
    assert_eq!(s.sheet_names(), ["Jan", "Fev 2026", "Mar"]);
    assert_eq!(bar(&mut s, 0, 1, 2), "='Fev 2026'!A1*2");
    assert_eq!(bar(&mut s, 0, 2, 1), "='Fev 2026'!A1+5");
    assert_eq!(shown(&mut s, 0, 2, 1), "15");
    assert_eq!(bar(&mut s, 2, 2, 1), "='Fev 2026'!A1+1");
    assert!(workbook(&s).contains("<definedName name=\"Total\">'Fev 2026'!$A$1</definedName>"), "{}", workbook(&s));
    assert!(s.part_text("xl/worksheets/sheet2.xml").unwrap().contains(r#"location="Mar!A1""#));
    assert!(s.is_dirty());
    assert_eq!(s.selection().sheet, 0);
    // Mar renamed: the link on Fev follows
    s.rename_sheet(2, "Março").unwrap();
    assert!(s.part_text("xl/worksheets/sheet2.xml").unwrap().contains(r#"location="Março!A1""#));
    assert!(workbook(&s).contains(r#"<definedName name="Local" localSheetId="2">Março!$A$1</definedName>"#));
    // a case change of the same sheet is allowed
    s.rename_sheet(0, "JAN").unwrap();
    assert_eq!(s.sheet_names()[0], "JAN");
}

#[test]
fn bad_and_taken_names_are_refused() {
    let mut s = open(book(false));
    assert_eq!(s.rename_sheet(1, "jan"), Err(TabRefusal::Taken));
    for bad in ["", "  ", "a/b", "x:y", "[1]", "'q", "q'", "History", &"x".repeat(32)] {
        assert_eq!(s.rename_sheet(1, bad), Err(TabRefusal::BadName), "{bad:?}");
    }
    assert_eq!(s.rename_sheet(9, "X"), Err(TabRefusal::NoSheet));
    assert_eq!(s.sheet_names(), ["Jan", "Fev", "Mar"]);
    assert!(!s.is_dirty());
}

#[test]
fn delete_turns_references_into_ref_and_drops_the_sheet_parts() {
    let mut s = open(book(false));
    assert_eq!(shown(&mut s, 0, 1, 4), "12");
    s.select_sheet(1);
    s.delete_sheet(1).unwrap();
    assert_eq!(s.sheet_names(), ["Jan", "Mar"]);
    // the sheet after takes the tab
    assert_eq!(s.selection().sheet, 1);
    assert_eq!(bar(&mut s, 0, 1, 2), "=#REF!*2");
    assert_eq!(shown(&mut s, 0, 1, 2), "#REF!");
    // a 3-D reference keeps its ends
    assert_eq!(bar(&mut s, 0, 1, 3), "=SUM(Jan:Mar!A1)");
    assert_eq!(shown(&mut s, 0, 1, 3), "101");
    assert_eq!(bar(&mut s, 0, 1, 4), "=SUM(#REF!)");
    assert_eq!(bar(&mut s, 1, 2, 1), "=#REF!+1");
    let wb = workbook(&s);
    assert!(wb.contains(r#"<definedName name="Local" localSheetId="1">Mar!$A$1</definedName>"#), "{wb}");
    assert!(wb.contains(r#"<definedName name="Total">#REF!</definedName>"#), "{wb}");
    assert!(wb.contains(r#"activeTab="1""#), "{wb}");
    // the table went with its sheet, out of the content types too
    let saved = s.save().unwrap();
    let p = Package::open(&saved, &Limits::DEFAULT, &OpenOptions { case_fold: CaseFold::Ascii, ..OpenOptions::default() }).unwrap();
    assert!(!p.contains("xl/tables/table1.xml"));
    assert!(!p.contains("xl/worksheets/sheet2.xml"));
    assert!(!p.contains("xl/worksheets/_rels/sheet2.xml.rels"));
    let ct = p.find_text("[Content_Types].xml").unwrap().unwrap().into_owned();
    assert!(!ct.contains("table1.xml") && !ct.contains("sheet2.xml"), "{ct}");
    let rels = p.find_text("xl/_rels/workbook.xml.rels").unwrap().unwrap().into_owned();
    assert!(!rels.contains("sheet2.xml"), "{rels}");
    // the last visible sheet stays
    s.delete_sheet(0).unwrap();
    assert_eq!(s.delete_sheet(0), Err(TabRefusal::LastVisible));
    assert_eq!(s.sheet_names(), ["Mar"]);
}

#[test]
fn move_reorders_tabs_and_local_names() {
    let mut s = open(book(false));
    s.move_sheet(2, 0).unwrap();
    assert_eq!(s.sheet_names(), ["Mar", "Jan", "Fev"]);
    assert_eq!(s.selection().sheet, 0);
    let wb = workbook(&s);
    assert!(wb.contains(r#"<definedName name="Local" localSheetId="0">Mar!$A$1</definedName>"#), "{wb}");
    assert_eq!(bar(&mut s, 1, 1, 2), "=Fev!A1*2");
    s.move_sheet(0, 2).unwrap();
    assert_eq!(s.sheet_names(), ["Jan", "Fev", "Mar"]);
    assert_eq!(s.selection().sheet, 2);
    assert!(workbook(&s).contains(r#"localSheetId="2""#));
    assert_eq!(s.move_sheet(0, 5), Err(TabRefusal::NoSheet));
}

#[test]
fn hide_unhide_and_tab_color() {
    let mut s = open(book(false));
    s.set_sheet_hidden(0, true).unwrap();
    assert_eq!(s.sheet_states(), [SheetState::Hidden, SheetState::Visible, SheetState::Visible]);
    assert_eq!(s.selection().sheet, 1);
    assert!(workbook(&s).contains(r#"<sheet name="Jan" sheetId="1" r:id="rId1" state="hidden"/>"#), "{}", workbook(&s));
    s.set_sheet_hidden(1, true).unwrap();
    assert_eq!(s.set_sheet_hidden(2, true), Err(TabRefusal::LastVisible));
    assert_eq!(s.delete_sheet(2), Err(TabRefusal::LastVisible));
    s.set_sheet_hidden(0, false).unwrap();
    assert_eq!(s.sheet_states()[0], SheetState::Visible);
    assert_eq!(s.selection().sheet, 0);
    s.set_tab_color(1, Some("#c00000")).unwrap();
    assert_eq!(s.tab_colors(), [None, Some("#C00000".to_owned()), None]);
    assert!(s.part_text("xl/worksheets/sheet2.xml").unwrap().contains(r#"<sheetPr><tabColor rgb="FFC00000"/></sheetPr>"#));
    s.set_tab_color(1, None).unwrap();
    assert_eq!(s.tab_colors(), [None, None, None]);
    assert!(s.set_tab_color(1, Some("red")).is_err());
}

#[test]
fn a_protected_structure_refuses_every_tab_command() {
    let mut s = open(book(true));
    assert_eq!(s.rename_sheet(1, "X"), Err(TabRefusal::Protected));
    assert_eq!(s.delete_sheet(1), Err(TabRefusal::Protected));
    assert_eq!(s.move_sheet(1, 0), Err(TabRefusal::Protected));
    assert_eq!(s.set_sheet_hidden(1, true), Err(TabRefusal::Protected));
    assert_eq!(s.set_tab_color(1, Some("#FF0000")), Err(TabRefusal::Protected));
    assert_eq!(s.sheet_names(), ["Jan", "Fev", "Mar"]);
}

/// `book(false)` as Excel saves it: `appName="xl"`, a current `calcId` (so the open does not recalculate), cached
/// values, Jan's view `tabSelected`, and a calculated column of `Vendas` that reads Mar.
fn excel_book() -> Vec<u8> {
    let o = OpenOptions { case_fold: CaseFold::Ascii, ..OpenOptions::default() };
    let mut p = Package::open(&book(false), &Limits::DEFAULT, &o).unwrap();
    let edit = |p: &mut Package, part: &str, from: &str, to: &str| {
        let x = p.find_text(part).unwrap().unwrap().into_owned();
        assert!(x.contains(from), "{part}: {from}");
        p.set_part_text(part, x.replacen(from, to, 1));
    };
    edit(&mut p, "xl/workbook.xml", "<bookViews>", r#"<fileVersion appName="xl"/><bookViews>"#);
    edit(&mut p, "xl/workbook.xml", "</definedNames>", r#"</definedNames><calcPr calcId="191029"/>"#);
    edit(
        &mut p,
        "xl/worksheets/sheet1.xml",
        "<sheetData>",
        r#"<sheetViews><sheetView tabSelected="1" workbookViewId="0"/></sheetViews><sheetData>"#,
    );
    edit(&mut p, "xl/worksheets/sheet1.xml", "<f>Fev!A1*2</f>", "<f>Fev!A1*2</f><v>20</v>");
    edit(&mut p, "xl/worksheets/sheet1.xml", "<f>SUM(Jan:Mar!A1)</f>", "<f>SUM(Jan:Mar!A1)</f><v>111</v>");
    edit(&mut p, "xl/worksheets/sheet3.xml", "<sheetData>", r#"<sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetData>"#);
    edit(
        &mut p,
        "xl/tables/table1.xml",
        r#"<tableColumn id="1" name="Qtd"/>"#,
        r#"<tableColumn id="1" name="Qtd"><calculatedColumnFormula>Mar!A1*2</calculatedColumnFormula></tableColumn>"#,
    );
    p.save(&SaveOptions::default()).unwrap()
}

#[test]
fn delete_and_move_recalculate_a_book_excel_saved() {
    let mut s = open(excel_book());
    assert_eq!(shown(&mut s, 0, 1, 2), "20");
    s.delete_sheet(1).unwrap();
    assert_eq!(bar(&mut s, 0, 1, 2), "=#REF!*2");
    assert_eq!(shown(&mut s, 0, 1, 2), "#REF!");
    // Jan:Mar no longer spans Fev's 10 (it is gone): 1 + 100
    assert_eq!(shown(&mut s, 0, 1, 3), "101");
    // a move: Fev leaves the Jan:Mar span (10 + 100 + 1 cached, 101 now)
    let mut s = open(excel_book());
    assert_eq!(shown(&mut s, 0, 1, 3), "111");
    s.move_sheet(1, 2).unwrap();
    assert_eq!(s.sheet_names(), ["Jan", "Mar", "Fev"]);
    assert_eq!(shown(&mut s, 0, 1, 3), "101");
}

#[test]
fn the_shown_sheet_alone_is_tab_selected() {
    let mut s = open(excel_book());
    s.move_sheet(2, 0).unwrap();
    assert_eq!(s.sheet_names(), ["Mar", "Jan", "Fev"]);
    assert!(s.part_text("xl/worksheets/sheet3.xml").unwrap().contains(r#"<sheetView workbookViewId="0" tabSelected="1"/>"#));
    assert!(!s.part_text("xl/worksheets/sheet1.xml").unwrap().contains("tabSelected"), "Jan would open grouped with Mar");
}

#[test]
fn a_command_on_another_sheet_keeps_the_active_sheet_and_selection() {
    let mut s = open(book(false));
    s.select_range("D7").unwrap();
    let before = s.selection();
    s.set_sheet_hidden(2, true).unwrap();
    assert_eq!(s.selection(), before);
    s.set_tab_color(1, Some("#00B050")).unwrap();
    assert_eq!(s.selection(), before);
    s.delete_sheet(1).unwrap();
    assert_eq!(s.sheet_names()[s.selection().sheet], "Jan");
    assert_eq!((s.selection().col, s.selection().row), (4, 7));
}

#[test]
fn names_with_an_apostrophe_and_table_columns_follow_a_rename() {
    let mut s = open(excel_book());
    s.rename_sheet(1, "Bob's").unwrap();
    assert_eq!(bar(&mut s, 0, 1, 2), "='Bob''s'!A1*2");
    s.rename_sheet(1, "Dados").unwrap();
    assert_eq!(bar(&mut s, 0, 1, 2), "=Dados!A1*2");
    s.rename_sheet(2, "Z").unwrap();
    assert!(s.part_text("xl/tables/table1.xml").unwrap().contains("<calculatedColumnFormula>Z!A1*2</calculatedColumnFormula>"));
}
