//! Protect Sheet and the cells' Locked and Hidden (`session/protection.rs`, `save/protection.rs`): protecting with and
//! without a password, the hash written in Excel's form and checked on unprotect, the legacy hash of older files,
//! which edits a protected sheet refuses (locked cells through the cells, the row styles and the column styles, and
//! the boxes of Protect Sheet), the hidden formula, and Locked/Hidden written to the cell's xf.
//!
//! Run: `cargo test -p uo-xlsx --features edit,facet --test edit_protection`
#![cfg(all(feature = "edit", feature = "facet"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_calc::{Clock, RandomSource};
use uo_opc::package::{CaseFold, OpenOptions, SaveOptions};
use uo_opc::{Limits, Package};
use uo_xlsx::session::{Act, DEFAULT_ALLOW, FindOptions, PROTECT_BOXES, ProtectRefusal, Rect, Session, SessionOpts};

const HEAD: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>"#;
const NS: &str = r#"xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships""#;
const WS: &str = "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml";
const REL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/// Jan: A1 = 5 (locked), B1 = A1*2 (locked and Hidden), C1 = 3 (unlocked); row 3 has the unlocked style (B3 too, D3 is locked), column E
/// too. Fev is protected by an older writer with the legacy hash of "test".
fn book() -> Vec<u8> {
    let jan = format!(
        r#"{HEAD}<worksheet {NS}><cols><col min="5" max="5" width="9" style="1" customWidth="1"/></cols><sheetData><row r="1"><c r="A1"><v>5</v></c><c r="B1" s="2"><f>A1*2</f></c><c r="C1" s="1"><v>3</v></c></row><row r="3" s="1" customFormat="1"><c r="B3" s="1"><v>1</v></c><c r="D3"><v>2</v></c></row></sheetData><mergeCells count="1"><mergeCell ref="G1:H1"/></mergeCells><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>"#
    );
    let fev = format!(
        r#"{HEAD}<worksheet {NS}><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData><sheetProtection password="CBEB" sheet="1" objects="1" scenarios="1"/></worksheet>"#
    );
    let ct = format!(
        r#"{HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="{WS}"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="{WS}"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>"#
    );
    let styles = format!(
        r#"{HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Aptos Narrow"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyProtection="1"><protection locked="0"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyProtection="1"><protection hidden="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><tableStyles count="0"/></styleSheet>"#
    );
    let rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>"#
    );
    let wb = format!(
        r#"{HEAD}<workbook {NS}><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="Jan" sheetId="1" r:id="rId1"/><sheet name="Fev" sheetId="2" r:id="rId2"/></sheets></workbook>"#
    );
    let wb_rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="{REL}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="{REL}/styles" Target="styles.xml"/></Relationships>"#
    );
    let parts = vec![
        ("[Content_Types].xml".to_owned(), ct.into_bytes()),
        ("_rels/.rels".to_owned(), rels.into_bytes()),
        ("xl/workbook.xml".to_owned(), wb.into_bytes()),
        ("xl/_rels/workbook.xml.rels".to_owned(), wb_rels.into_bytes()),
        ("xl/worksheets/sheet1.xml".to_owned(), jan.into_bytes()),
        ("xl/worksheets/sheet2.xml".to_owned(), fev.into_bytes()),
        ("xl/styles.xml".to_owned(), styles.into_bytes()),
    ];
    let o = OpenOptions { case_fold: CaseFold::Ascii, ..OpenOptions::default() };
    Package::from_parts(parts, &Limits::DEFAULT, &o).save(&SaveOptions::default()).unwrap()
}

fn opts() -> SessionOpts {
    SessionOpts { locale: "en-US".to_owned(), clock: Clock { now_serial: 45672.5 }, year: 2025.0, ..SessionOpts::default() }
}

fn open() -> Session {
    Session::open_with(book(), opts(), RandomSource::seeded(7), None).unwrap()
}

fn rect(c1: u32, r1: u32, c2: u32, r2: u32) -> Rect {
    Rect { c1, r1, c2, r2 }
}

fn cells(a: &str) -> Act {
    // "A1" or "A1:B2" with one-letter columns
    let p = |t: &str| (u32::from(t.as_bytes()[0] - b'A' + 1), t[1..].parse::<u32>().unwrap());
    let (x, y) = a.split_once(':').unwrap_or((a, a));
    let ((c1, r1), (c2, r2)) = (p(x), p(y));
    Act::Content(rect(c1, r1, c2, r2))
}

fn allow(boxes: &[&str]) -> [bool; 15] {
    let mut a = DEFAULT_ALLOW;
    for b in boxes {
        a[PROTECT_BOXES.iter().position(|x| x == b).unwrap()] = true;
    }
    a
}

#[test]
fn a_protection_without_a_password() {
    let mut s = open();
    s.select_range("A1").unwrap();
    s.set_cell_value(1, 2, &"7".encode_utf16().collect::<Vec<u16>>());
    assert!(!s.sheet_protection().on);
    assert_eq!(s.protection_refusal(cells("A1")), None);
    assert_eq!(s.protect_sheet("", &DEFAULT_ALLOW, Some([7; 16])), Ok(true));
    // the undo history is gone: an undo cannot take the protection off
    assert!(!s.undo());
    let p = s.sheet_protection();
    assert!(p.on && !p.has_password);
    assert_eq!(p.allow, DEFAULT_ALLOW);
    assert_eq!(s.protect_sheet("x", &DEFAULT_ALLOW, Some([7; 16])), Ok(false));
    assert_eq!(s.protection_refusal(cells("A1")), Some(ProtectRefusal::Protected));
    assert_eq!(s.protection_refusal(cells("C1")), None);
    assert_eq!(s.protection_refusal(Act::FormatCells), Some(ProtectRefusal::Protected));
    assert_eq!(s.protection_refusal(Act::Never), Some(ProtectRefusal::Protected));
    assert_eq!(s.unprotect_sheet(""), Ok(true));
    assert!(!s.sheet_protection().on);
    assert_eq!(s.protection_refusal(Act::Never), None);
    assert_eq!(s.unprotect_sheet(""), Ok(false));
}

#[test]
fn the_password_is_hashed_saved_and_checked() {
    let mut s = open();
    assert_eq!(s.protect_sheet("Senha ção", &allow(&["formatCells", "sort"]), Some([7; 16])), Ok(true));
    assert!(s.sheet_protection().has_password);
    let bytes = s.save().unwrap();
    let mut t = Session::open_with(bytes, opts(), RandomSource::seeded(7), None).unwrap();
    let xml = t.part_text("xl/worksheets/sheet1.xml").unwrap();
    let at = xml.find("<sheetProtection algorithmName=\"SHA-512\" hashValue=\"").unwrap_or_else(|| panic!("{xml}"));
    // in the schema's place: after <sheetData>, before <mergeCells>
    assert!(xml.find("</sheetData>").unwrap() < at && at < xml.find("<mergeCells").unwrap());
    assert!(xml.contains(r#" spinCount="100000" sheet="1" formatCells="0" sort="0" objects="1" scenarios="1"/>"#), "{xml}");
    let p = t.sheet_protection();
    assert!(p.on && p.has_password);
    assert_eq!(p.allow, allow(&["formatCells", "sort"]));
    assert_eq!(t.protection_refusal(Act::FormatCells), None);
    assert_eq!(t.protection_refusal(Act::FormatColumns), Some(ProtectRefusal::Protected));
    assert_eq!(t.unprotect_sheet("senha ção"), Err(ProtectRefusal::WrongPassword));
    assert!(t.sheet_protection().on);
    assert_eq!(t.unprotect_sheet("Senha ção"), Ok(true));
    let bytes = t.save().unwrap();
    let u = Session::open_with(bytes, opts(), RandomSource::seeded(7), None).unwrap();
    assert!(!u.part_text("xl/worksheets/sheet1.xml").unwrap().contains("sheetProtection"));
}

#[test]
fn an_older_files_password_opens_too() {
    let mut s = open();
    s.select_sheet(1);
    let p = s.sheet_protection();
    assert!(p.on && p.has_password);
    assert_eq!(s.protection_refusal(cells("A1")), Some(ProtectRefusal::Protected));
    assert_eq!(s.unprotect_sheet("tests"), Err(ProtectRefusal::WrongPassword));
    assert_eq!(s.unprotect_sheet("test"), Ok(true));
    assert!(!s.sheet_protection().on);
}

#[test]
fn the_cells_rows_and_columns_decide_what_is_locked() {
    let mut s = open();
    assert_eq!(s.protect_sheet("", &DEFAULT_ALLOW, Some([7; 16])), Ok(true));
    // column E has the unlocked style, row 3 too
    assert_eq!(s.protection_refusal(cells("E1:E40")), None);
    assert_eq!(s.protection_refusal(Act::Content(rect(5, 1, 5, 1_048_576))), None);
    // D3 is a cell of its own with the default (locked) format
    assert_eq!(s.protection_refusal(cells("A3:C3")), None);
    assert_eq!(s.protection_refusal(cells("A3:Z3")), Some(ProtectRefusal::Protected));
    assert_eq!(s.protection_refusal(cells("E3:Z3")), None);
    assert_eq!(s.protection_refusal(cells("D1")), Some(ProtectRefusal::Protected));
    assert_eq!(s.protection_refusal(cells("E1:F1")), Some(ProtectRefusal::Protected));
    assert_eq!(s.protection_refusal(cells("C1:C1")), None);
    assert_eq!(s.protection_refusal(cells("B1:C1")), Some(ProtectRefusal::Protected));
    // deleting rows: the box, and every cell of the rows unlocked
    assert_eq!(s.protection_refusal(Act::DeleteRows(rect(1, 3, 1, 3))), Some(ProtectRefusal::Protected));
    assert_eq!(s.unprotect_sheet(""), Ok(true));
    assert_eq!(s.protect_sheet("", &allow(&["deleteRows", "insertRows", "insertHyperlinks"]), Some([7; 16])), Ok(true));
    assert_eq!(s.protection_refusal(Act::DeleteRows(rect(1, 3, 1, 3))), Some(ProtectRefusal::Protected));
    s.select_range("D3").unwrap();
    assert_eq!(s.unprotect_sheet(""), Ok(true));
    assert_eq!(s.set_cell_protection(Some(false), None), Ok(()));
    assert_eq!(s.protect_sheet("", &allow(&["deleteRows", "insertRows", "insertHyperlinks"]), Some([7; 16])), Ok(true));
    assert_eq!(s.protection_refusal(Act::DeleteRows(rect(1, 3, 1, 3))), None);
    assert_eq!(s.protection_refusal(Act::DeleteRows(rect(1, 1, 1, 1))), Some(ProtectRefusal::Protected));
    assert_eq!(s.protection_refusal(Act::DeleteColumns(rect(5, 1, 5, 1))), Some(ProtectRefusal::Protected));
    assert_eq!(s.protection_refusal(Act::InsertRows), None);
    assert_eq!(s.protection_refusal(Act::InsertColumns), Some(ProtectRefusal::Protected));
    assert_eq!(s.protection_refusal(Act::Hyperlinks(rect(3, 1, 3, 1))), None);
    assert_eq!(s.protection_refusal(Act::Hyperlinks(rect(1, 1, 1, 1))), Some(ProtectRefusal::Protected));
}

#[test]
fn a_hidden_formula_leaves_the_bar_while_protected() {
    let mut s = open();
    let bar = |s: &mut Session| String::from_utf16_lossy(&s.bar_text(0, 2, 1).edit);
    assert_eq!(bar(&mut s), "=A1*2");
    assert_eq!(s.protect_sheet("", &DEFAULT_ALLOW, Some([7; 16])), Ok(true));
    assert_eq!(bar(&mut s), "");
    // a constant still shows
    assert_eq!(String::from_utf16_lossy(&s.bar_text(0, 1, 1).edit), "5");
    assert_eq!(s.unprotect_sheet(""), Ok(true));
    assert_eq!(bar(&mut s), "=A1*2");
}

#[test]
fn locked_and_hidden_are_written_to_the_cells_format() {
    let mut s = open();
    s.select_range("D1:D2").unwrap();
    let f = s.cell_format();
    assert!(!f.unlocked && !f.hidden);
    assert_eq!(s.set_cell_protection(Some(false), Some(true)), Ok(()));
    let f = s.cell_format();
    assert!(f.unlocked && f.hidden);
    s.select_range("C1").unwrap();
    assert!(s.cell_format().unlocked);
    // undo takes it back
    s.select_range("D1").unwrap();
    assert!(s.undo());
    assert!(!s.cell_format().unlocked);
    assert!(s.redo());
    assert!(s.cell_format().unlocked);
    assert_eq!(s.protect_sheet("", &DEFAULT_ALLOW, Some([7; 16])), Ok(true));
    assert_eq!(s.protection_refusal(cells("D1:D2")), None);
    assert_eq!(s.set_cell_protection(Some(true), None), Err(ProtectRefusal::Protected));
    let bytes = s.save().unwrap();
    let mut t = Session::open_with(bytes, opts(), RandomSource::seeded(7), None).unwrap();
    let styles = t.part_text("xl/styles.xml").unwrap();
    assert!(styles.contains(r#"applyProtection="1"><protection locked="0" hidden="1"/></xf>"#), "{styles}");
    t.select_range("D2").unwrap();
    let f = t.cell_format();
    assert!(f.unlocked && f.hidden);
    assert_eq!(t.protection_refusal(cells("D1:D2")), None);
}

#[test]
fn an_unprotected_sheet_refuses_nothing() {
    // the refusal is only for a protected sheet: an unprotected one lets every act through
    let s = open();
    for act in [Act::FormatCells, Act::FormatColumns, Act::FormatRows, Act::InsertColumns, Act::Never, Act::AutoFilter, cells("A1:Z9")] {
        assert_eq!(s.protection_refusal(act), None);
    }
}

#[test]
fn the_painter_replace_all_and_a_transposed_paste_respect_the_locks() {
    let mut s = open();
    let u = |t: &str| t.encode_utf16().collect::<Vec<u16>>();
    // Format Cells allowed: painting C1 (unlocked) over A2 (locked) would unlock it, so it is refused; painting A1
    // (locked) over A2 changes no lock and goes
    assert_eq!(s.protect_sheet("", &allow(&["formatCells"]), Some([7; 16])), Ok(true));
    s.select_range("C1").unwrap();
    assert!(s.format_painter_pick());
    s.select_range("A2").unwrap();
    assert_eq!(s.protection_refusal(Act::Paint), Some(ProtectRefusal::Protected));
    s.select_range("A1").unwrap();
    assert!(s.format_painter_pick());
    s.select_range("A2").unwrap();
    assert_eq!(s.protection_refusal(Act::Paint), None);
    // Replace All: only the matches count; C1 (unlocked) may change, A1 (locked) may not; with every sheet, Fev's
    // locked A1 counts too
    let o = FindOptions::default();
    assert!(!s.replace_all_locked(&u("3"), o));
    assert!(s.replace_all_locked(&u("5"), o));
    assert!(!s.replace_all_locked(&u("1"), o));
    assert!(s.replace_all_locked(&u("1"), FindOptions { all_sheets: true, ..o }));
    // a transposed paste of a row is a column
    assert_eq!(s.unprotect_sheet(""), Ok(true));
    s.select_range("A1:C1").unwrap();
    s.copy(false);
    s.select_range("J5").unwrap();
    assert_eq!(s.paste_rect(None, false), rect(10, 5, 12, 5));
    assert_eq!(s.paste_rect(None, true), rect(10, 5, 10, 7));
}
