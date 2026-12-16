//! The Name Manager and Define Name (`session/names.rs`, `save/tabs.rs` `rename_name`): the list, a new name, an
//! edited formula, a rename that every formula follows (a sheet's own name hiding the workbook's), deletion, undo
//! and the refusals.
//!
//! Run: `cargo test -p uo-xlsx --features edit,facet --test edit_names`
#![cfg(all(feature = "edit", feature = "facet"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_calc::{Clock, RandomSource};
use uo_opc::package::{CaseFold, OpenOptions, SaveOptions};
use uo_opc::{Limits, Package};
use uo_xlsx::session::{NameEntry, NameRefusal, Session, SessionOpts};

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

fn sheet(rows: &[String]) -> String {
    let mut data = String::new();
    for (i, r) in rows.iter().enumerate() {
        data.push_str(&format!(r#"<row r="{}">{r}</row>"#, i + 1));
    }
    format!(r#"{HEAD}<worksheet {NS}><sheetData>{data}</sheetData></worksheet>"#)
}

/// Jan and Fev. The workbook's `Total` is Fev!A1 (10); Fev has its own `Total`, Fev!A3 (3), which hides the
/// workbook's on Fev. Jan A2 reads the workbook's, Fev A2 Fev's own, Jan A3 Fev's by its sheet. A print area and a
/// hidden name are not the user's.
fn book() -> Vec<u8> {
    let jan = sheet(&[n("A1", 1.0), f("A2", "Total*2"), f("A3", "Fev!Total+0")]);
    let fev = sheet(&[n("A1", 10.0), f("A2", "Total+1"), n("A3", 3.0)]);
    let ct = format!(
        r#"{HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="{WS}"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="{WS}"/></Types>"#
    );
    let rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>"#
    );
    let wb = format!(
        r#"{HEAD}<workbook {NS}><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="Jan" sheetId="1" r:id="rId1"/><sheet name="Fev" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">Jan!$A$1:$B$4</definedName><definedName name="Oculto" hidden="1">Jan!$A$1</definedName><definedName name="Total" localSheetId="1">Fev!$A$3</definedName><definedName name="Total">Fev!$A$1</definedName></definedNames></workbook>"#
    );
    let wb_rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="{REL}/worksheet" Target="worksheets/sheet2.xml"/></Relationships>"#
    );
    let parts = vec![
        ("[Content_Types].xml".to_owned(), ct.into_bytes()),
        ("_rels/.rels".to_owned(), rels.into_bytes()),
        ("xl/workbook.xml".to_owned(), wb.into_bytes()),
        ("xl/_rels/workbook.xml.rels".to_owned(), wb_rels.into_bytes()),
        ("xl/worksheets/sheet1.xml".to_owned(), jan.into_bytes()),
        ("xl/worksheets/sheet2.xml".to_owned(), fev.into_bytes()),
    ];
    let o = OpenOptions { case_fold: CaseFold::Ascii, ..OpenOptions::default() };
    Package::from_parts(parts, &Limits::DEFAULT, &o).save(&SaveOptions::default()).unwrap()
}

fn open() -> Session {
    let opts = SessionOpts { locale: "en-US".to_owned(), clock: Clock { now_serial: 45672.5 }, year: 2025.0, ..SessionOpts::default() };
    Session::open_with(book(), opts, RandomSource::seeded(7), None).unwrap()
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

fn entry(name: &str, scope: Option<usize>, refers_to: &str) -> NameEntry {
    NameEntry { name: name.to_owned(), scope, refers_to: refers_to.to_owned() }
}

#[test]
fn the_list_holds_the_users_names_only() {
    let mut s = open();
    assert_eq!(s.defined_names(), [entry("Total", Some(1), "=Fev!$A$3"), entry("Total", None, "=Fev!$A$1")]);
    assert_eq!(shown(&mut s, 0, 1, 2), "20");
    assert_eq!(shown(&mut s, 1, 1, 2), "4");
    assert_eq!(shown(&mut s, 0, 1, 3), "3");
    assert_eq!(bar(&mut s, 0, 1, 3), "=Fev!Total+0");
}

#[test]
fn a_new_name_is_one_undo_step_and_formulas_use_it() {
    let mut s = open();
    s.select_sheet(0);
    assert_eq!(s.set_defined_name(None, "Taxa", None, "=0.1"), Ok(true));
    assert_eq!(s.undo_label(), Some("name"));
    s.select_range("B1").unwrap();
    s.set_active_cell_text(&"=Taxa*100".encode_utf16().collect::<Vec<u16>>());
    assert_eq!(shown(&mut s, 0, 2, 1), "10");
    assert!(workbook(&s).contains(r#"<definedName name="Taxa">0.1</definedName>"#), "{}", workbook(&s));
    // references without a sheet take the active sheet's; constants and text are kept as typed
    assert_eq!(s.set_defined_name(None, "Faixa", Some(0), "=A1:A2"), Ok(true));
    assert_eq!(s.set_defined_name(None, "Cinco", None, "5"), Ok(true));
    assert_eq!(s.set_defined_name(None, "Rotulo", None, "abc"), Ok(true));
    let wb = workbook(&s);
    assert!(wb.contains(r#"<definedName name="Faixa" localSheetId="0">Jan!A1:A2</definedName>"#), "{wb}");
    assert!(wb.contains(r#"<definedName name="Cinco">5</definedName>"#), "{wb}");
    assert!(wb.contains(r#"<definedName name="Rotulo">"abc"</definedName>"#), "{wb}");
    // undo takes the names away one by one
    for _ in 0..3 {
        assert!(s.undo());
    }
    assert!(!workbook(&s).contains("Faixa"));
    assert!(s.undo()); // the typed formula
    assert!(s.undo()); // Taxa
    assert!(!workbook(&s).contains("Taxa"));
    assert!(s.redo());
    assert!(workbook(&s).contains(r#"name="Taxa""#));
}

#[test]
fn bad_names_taken_names_and_bad_formulas_are_refused() {
    let mut s = open();
    for bad in ["", "1a", "a b", "A1", "R1C1", "r", "a-b"] {
        assert_eq!(s.set_defined_name(None, bad, None, "=1"), Err(NameRefusal::Name), "{bad:?}");
    }
    assert_eq!(s.set_defined_name(None, "TOTAL", None, "=1"), Err(NameRefusal::Taken));
    assert_eq!(s.set_defined_name(None, "total", Some(1), "=1"), Err(NameRefusal::Taken));
    // the same name on another sheet is free
    assert_eq!(s.set_defined_name(None, "Total", Some(0), "=1"), Ok(true));
    assert!(s.undo());
    assert_eq!(s.set_defined_name(None, "Nova", None, "=SUM("), Err(NameRefusal::Formula));
    assert_eq!(s.set_defined_name(Some(("Nada", None)), "Nada", None, "=1"), Err(NameRefusal::Missing));
    assert_eq!(s.set_defined_name(None, "Nova", Some(9), "=1"), Err(NameRefusal::NoBook));
    assert_eq!(s.delete_defined_names(&[("Nada".to_owned(), None)]), Err(NameRefusal::Missing));
    // a hidden or built-in name of the scope holds the spelling; `_xlnm.` names are Excel's
    assert_eq!(s.set_defined_name(None, "oculto", None, "=1"), Err(NameRefusal::Taken));
    assert_eq!(s.set_defined_name(None, "_xlnm.Print_Area", Some(0), "=Jan!A1"), Err(NameRefusal::Name));
    // a rename takes a spelling no scope has (so no formula comes to mean another name)
    assert_eq!(s.set_defined_name(None, "Meta", Some(0), "=2"), Ok(true));
    assert_eq!(s.set_defined_name(Some(("Total", None)), "META", None, "=Fev!$A$1"), Err(NameRefusal::Taken));
    assert_eq!(s.set_defined_name(Some(("Total", Some(1))), "Meta", None, "=Fev!$A$3"), Err(NameRefusal::Taken));
    // the built-in and hidden names are not the user's to change
    assert_eq!(s.set_defined_name(Some(("Oculto", None)), "Oculto", None, "=1"), Err(NameRefusal::Missing));
}

#[test]
fn an_edited_formula_recalculates_and_the_same_text_is_no_step() {
    let mut s = open();
    assert_eq!(s.set_defined_name(Some(("Total", None)), "Total", None, "=Fev!$A$1"), Ok(false));
    assert_eq!(s.set_defined_name(Some(("total", None)), "Total", None, "=Fev!$A$1*3"), Ok(true));
    assert_eq!(shown(&mut s, 0, 1, 2), "60");
    assert!(s.undo());
    assert_eq!(shown(&mut s, 0, 1, 2), "20");
}

#[test]
fn a_renamed_workbook_name_follows_where_it_is_meant() {
    let mut s = open();
    assert_eq!(s.set_defined_name(Some(("Total", None)), "Meta", None, "=Fev!$A$1"), Ok(true));
    assert_eq!(bar(&mut s, 0, 1, 2), "=Meta*2");
    // on Fev, Total means Fev's own, and Fev!Total too
    assert_eq!(bar(&mut s, 1, 1, 2), "=Total+1");
    assert!(s.part_text("xl/worksheets/sheet1.xml").unwrap().contains("<f>Fev!Total+0</f>"));
    assert_eq!(shown(&mut s, 0, 1, 2), "20");
    let wb = workbook(&s);
    assert!(wb.contains(r#"<definedName name="Meta">Fev!$A$1</definedName>"#), "{wb}");
    assert!(wb.contains(r#"<definedName name="Total" localSheetId="1">Fev!$A$3</definedName>"#), "{wb}");
}

#[test]
fn a_renamed_sheet_name_follows_on_its_sheet_and_by_its_sheet() {
    let mut s = open();
    assert_eq!(s.set_defined_name(Some(("Total", Some(1))), "Loc", None, "=Fev!$A$3"), Ok(true));
    assert_eq!(bar(&mut s, 1, 1, 2), "=Loc+1");
    // (the bar reads a sheet's name through another sheet as `@Fev!Loc`, an older limit of the `@` rule)
    assert!(s.part_text("xl/worksheets/sheet1.xml").unwrap().contains("<f>Fev!Loc+0</f>"));
    assert_eq!(shown(&mut s, 0, 1, 3), "3");
    assert_eq!(bar(&mut s, 0, 1, 2), "=Total*2");
    assert_eq!(shown(&mut s, 1, 1, 2), "4");
    assert!(workbook(&s).contains(r#"<definedName name="Loc" localSheetId="1">Fev!$A$3</definedName>"#), "{}", workbook(&s));
    assert_eq!(s.defined_names()[0], entry("Loc", Some(1), "=Fev!$A$3"));
}

#[test]
fn deleted_names_leave_name_errors_and_come_back_with_undo() {
    let mut s = open();
    let both = [("Total".to_owned(), None), ("Total".to_owned(), Some(1))];
    assert_eq!(s.delete_defined_names(&both), Ok(true));
    assert!(s.defined_names().is_empty());
    assert_eq!(shown(&mut s, 0, 1, 2), "#NAME?");
    assert_eq!(shown(&mut s, 1, 1, 2), "#NAME?");
    // the print area stays
    assert!(workbook(&s).contains("_xlnm.Print_Area"));
    assert!(s.undo());
    assert_eq!(s.defined_names().len(), 2);
    assert_eq!(shown(&mut s, 0, 1, 2), "20");
}

#[test]
fn a_renamed_lambda_name_keeps_its_calls() {
    let mut s = open();
    s.select_sheet(0);
    assert_eq!(s.set_defined_name(None, "Dobro", None, "=LAMBDA(x,x*2)"), Ok(true));
    s.select_range("C1").unwrap();
    s.set_active_cell_text(&"=Dobro(4)".encode_utf16().collect::<Vec<u16>>());
    assert_eq!(shown(&mut s, 0, 3, 1), "8");
    assert_eq!(s.set_defined_name(Some(("Dobro", None)), "Duplo", None, "=LAMBDA(x,x*2)"), Ok(true));
    assert_eq!(shown(&mut s, 0, 3, 1), "8");
    assert!(s.part_text("xl/worksheets/sheet1.xml").unwrap().contains("DUPLO(4)"));
}
