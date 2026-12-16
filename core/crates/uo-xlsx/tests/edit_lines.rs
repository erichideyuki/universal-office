//! Insert and delete of rows, columns and cells (`session/lines.rs`): formulas of every sheet, defined names,
//! conditional formats, validations, hyperlinks, merges, sizes, undo/redo and the saved file.
//!
//! Run: `cargo test -p uo-xlsx --features edit,facet --test edit_lines`
#![cfg(all(feature = "edit", feature = "facet"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_calc::{Clock, RandomSource};
use uo_opc::package::{CaseFold, OpenOptions, SaveOptions};
use uo_opc::{Limits, Package};
use uo_xlsx::session::{LinesRefusal, Session, SessionOpts};

const HEAD: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>"#;
const NS: &str = r#"xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships""#;

fn n(r: &str, v: f64) -> String {
    format!(r#"<c r="{r}"><v>{v}</v></c>"#)
}

fn f(r: &str, formula: &str) -> String {
    format!(r#"<c r="{r}"><f>{formula}</f></c>"#)
}

/// Two sheets: Dados (numbers, a total, a merge, a tall row, a wide column, a hyperlink, a conditional format, a list
/// validation) and Resumo (formulas and a name that read Dados).
fn workbook() -> Vec<u8> {
    let dados = format!(
        r#"{HEAD}<worksheet {NS}><dimension ref="A1:D7"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols><col min="2" max="2" width="20" customWidth="1"/></cols><sheetData><row r="1">{}</row><row r="2">{}{}</row><row r="3" ht="30" customHeight="1">{}{}</row><row r="4">{}</row><row r="5">{}</row><row r="6">{}</row></sheetData><mergeCells count="1"><mergeCell ref="B6:C7"/></mergeCells><conditionalFormatting sqref="A2:A4"><cfRule type="expression" dxfId="0" priority="1"><formula>A2&gt;1</formula></cfRule></conditionalFormatting><dataValidations count="1"><dataValidation type="list" allowBlank="1" sqref="D2:D3"><formula1>$F$1:$F$3</formula1></dataValidation></dataValidations><hyperlinks><hyperlink ref="C3" location="Resumo!A1" display="ir"/></hyperlinks><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>"#,
        n("A1", 10.0),
        n("A2", 1.0),
        f("B2", "A2*2"),
        n("A3", 2.0),
        f("B3", "A3*2"),
        n("A4", 3.0),
        f("A5", "SUM(A2:A4)"),
        n("B6", 7.0),
    );
    let resumo = format!(
        r#"{HEAD}<worksheet {NS}><dimension ref="A1:A4"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><sheetData><row r="1">{}</row><row r="2">{}</row><row r="3">{}</row><row r="4">{}</row></sheetData><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>"#,
        f("A1", "Dados!A5"),
        f("A2", "SUM(Dados!A2:A4)"),
        f("A3", "Total*1"),
        f("A4", "Dados!A3"),
    );
    let ct = format!(
        r#"{HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>"#
    );
    let rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>"#
    );
    let wb = format!(
        r#"{HEAD}<workbook {NS}><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="Dados" sheetId="1" r:id="rId1"/><sheet name="Resumo" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="Total">Dados!$A$5</definedName></definedNames><calcPr calcId="191029"/></workbook>"#
    );
    let wb_rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>"#
    );
    let styles = format!(
        r#"{HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Aptos Narrow"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="1"><dxf><font><b/></font></dxf></dxfs><tableStyles count="0"/></styleSheet>"#
    );
    let parts = vec![
        ("[Content_Types].xml".to_owned(), ct.into_bytes()),
        ("_rels/.rels".to_owned(), rels.into_bytes()),
        ("xl/workbook.xml".to_owned(), wb.into_bytes()),
        ("xl/_rels/workbook.xml.rels".to_owned(), wb_rels.into_bytes()),
        ("xl/worksheets/sheet1.xml".to_owned(), dados.into_bytes()),
        ("xl/worksheets/sheet2.xml".to_owned(), resumo.into_bytes()),
        ("xl/styles.xml".to_owned(), styles.into_bytes()),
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

/// What insert row 2 of Dados leaves, checked on the session (`saved`: on a reopened copy).
fn check_inserted(s: &mut Session) {
    assert_eq!(bar(s, 0, (1, 6)), "=SUM(A3:A5)");
    assert_eq!(bar(s, 0, (2, 4)), "=A4*2");
    assert_eq!(bar(s, 0, (1, 2)), "");
    assert_eq!(shown(s, 0, 1, 6), "6");
    assert_eq!(bar(s, 1, (1, 1)), "=Dados!A6");
    assert_eq!(bar(s, 1, (1, 2)), "=SUM(Dados!A3:A5)");
    assert_eq!(bar(s, 1, (1, 4)), "=Dados!A4");
    assert_eq!(shown(s, 1, 1, 3), "6");
    assert_eq!(shown(s, 1, 1, 4), "2");
    // the tall row moved with its cells; the inserted row took the height of row 1
    assert!((s.row_height_pt(4) - 30.0).abs() < 0.01, "{}", s.row_height_pt(4));
    assert!((s.row_height_pt(3) - 30.0).abs() > 1.0);
}

#[test]
fn insert_rows_moves_everything_that_reads_the_cells() {
    let mut s = open(workbook());
    s.select_range("A2").unwrap();
    s.insert_lines(false).unwrap();
    check_inserted(&mut s);
    let wb = s.book.workbook.defined_names.iter().map(|d| d.formula.clone()).collect::<Vec<_>>();
    assert_eq!(wb, ["Dados!$A$6"]);

    let saved = s.save().unwrap();
    let mut r = open(saved);
    check_inserted(&mut r);
    let x = sheet_xml(&r, 1);
    assert!(x.contains(r#"<mergeCell ref="B7:C8"/>"#), "{x}");
    assert!(x.contains(r#"sqref="A3:A5""#) && x.contains("<formula>A3&gt;1</formula>"), "{x}");
    assert!(x.contains(r#"sqref="D3:D4""#) && x.contains("<formula1>$F$1:$F$4</formula1>"), "{x}");
    assert!(x.contains(r#"<hyperlink ref="C4""#), "{x}");
    let wbx = r.part_text("xl/workbook.xml").unwrap();
    assert!(wbx.contains(">Dados!$A$6</definedName>"), "{wbx}");
}

#[test]
fn undo_and_redo_restore_cells_xml_and_names() {
    let mut s = open(workbook());
    let before = sheet_xml(&s, 1);
    s.select_range("A2:B3").unwrap();
    s.insert_lines(false).unwrap();
    assert_eq!(bar(&mut s, 0, (1, 7)), "=SUM(A4:A6)");
    assert!(s.undo());
    assert_eq!(bar(&mut s, 0, (1, 5)), "=SUM(A2:A4)");
    assert_eq!(bar(&mut s, 1, (1, 1)), "=Dados!A5");
    assert_eq!(shown(&mut s, 1, 1, 3), "6");
    assert_eq!(s.book.workbook.defined_names[0].formula, "Dados!$A$5");
    assert!((s.row_height_pt(3) - 30.0).abs() < 0.01);
    let back = s.save().unwrap();
    let r = open(back);
    let x = sheet_xml(&r, 1);
    for frag in [r#"sqref="A2:A4""#, r#"<hyperlink ref="C3""#, r#"<mergeCell ref="B6:C7"/>"#] {
        assert!(x.contains(frag), "{frag} in {x}");
    }
    assert!(before.contains(r#"<hyperlink ref="C3""#));
    assert!(s.redo());
    assert_eq!(bar(&mut s, 0, (1, 7)), "=SUM(A4:A6)");
    assert_eq!(bar(&mut s, 1, (1, 1)), "=Dados!A7");
    assert_eq!(s.book.workbook.defined_names[0].formula, "Dados!$A$7");
}

#[test]
fn delete_rows_gives_ref_errors_and_shrinks_ranges() {
    let mut s = open(workbook());
    s.select_range("A3").unwrap();
    s.delete_lines(false).unwrap();
    assert_eq!(bar(&mut s, 0, (1, 4)), "=SUM(A2:A3)");
    assert_eq!(shown(&mut s, 0, 1, 4), "4");
    assert_eq!(bar(&mut s, 1, (1, 4)), "=Dados!#REF!");
    assert_eq!(bar(&mut s, 1, (1, 1)), "=Dados!A4");
    assert_eq!(shown(&mut s, 1, 1, 3), "4");
    let saved = s.save().unwrap();
    let x = sheet_xml(&open(saved), 1);
    assert!(x.contains(r#"sqref="A2:A3""#), "{x}");
    assert!(x.contains(r#"sqref="D2""#) && x.contains("<formula1>$F$1:$F$2</formula1>"), "{x}");
    // the hyperlink was on the deleted row
    assert!(!x.contains("<hyperlink"), "{x}");
    assert!(x.contains(r#"<mergeCell ref="B5:C6"/>"#), "{x}");
}

#[test]
fn columns_move_widths_and_references() {
    let mut s = open(workbook());
    let wide = s.column_width(2);
    s.select_range("B1").unwrap();
    s.insert_lines(true).unwrap();
    assert_eq!(bar(&mut s, 0, (3, 2)), "=A2*2");
    assert_eq!(s.column_width(3), wide);
    // the inserted column took the width of column A (the default)
    assert_eq!(s.column_width(2), s.column_width(1));
    assert!((s.column_width(2) - wide).abs() > 1.0);
    s.select_range("A1").unwrap();
    s.delete_lines(true).unwrap();
    assert_eq!(bar(&mut s, 0, (2, 2)), "=#REF!*2");
    assert_eq!(bar(&mut s, 1, (1, 2)), "=SUM(Dados!#REF!)");
}

#[test]
fn cell_shifts_move_only_the_band() {
    let mut s = open(workbook());
    s.select_range("A3").unwrap();
    s.insert_cells(false).unwrap();
    // column A moved down, column B stayed
    assert_eq!(bar(&mut s, 0, (1, 4)), "2");
    assert_eq!(bar(&mut s, 0, (1, 6)), "=SUM(A2:A5)");
    assert_eq!(bar(&mut s, 0, (2, 3)), "=A4*2");
    assert_eq!(bar(&mut s, 0, (2, 2)), "=A2*2");
    s.select_range("A2").unwrap();
    s.delete_cells(false).unwrap();
    assert_eq!(bar(&mut s, 0, (1, 2)), "");
    assert_eq!(bar(&mut s, 0, (2, 2)), "=#REF!*2");
}

#[test]
fn refusals_change_nothing() {
    let mut s = open(workbook());
    // the cell shift would cut the merge B6:C7
    s.select_range("B2").unwrap();
    assert_eq!(s.insert_cells(false), Err(LinesRefusal::Merge));
    assert!(!s.can_undo());
    // non-empty cells would leave the sheet
    s.select_range("A1048576").unwrap();
    s.set_active_cell_text(&u("x"));
    s.select_range("A2").unwrap();
    assert_eq!(s.insert_lines(false), Err(LinesRefusal::OffSheet));
    assert_eq!(bar(&mut s, 0, (1, 5)), "=SUM(A2:A4)");
}

/// One sheet, Dados, with `body` inside `<worksheet>`, and extra parts (`(name, content type, xml)`).
fn one_sheet(body: &str, extra: &[(&str, &str, String)]) -> Vec<u8> {
    let sheet = format!("{HEAD}<worksheet {NS}>{body}</worksheet>");
    let mut over = String::new();
    for (name, ct, _) in extra {
        over.push_str(&format!(r#"<Override PartName="/{name}" ContentType="{ct}"/>"#));
    }
    let ct = format!(
        r#"{HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>{over}</Types>"#
    );
    let rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>"#
    );
    let wb = format!(r#"{HEAD}<workbook {NS}><sheets><sheet name="Dados" sheetId="1" r:id="rId1"/></sheets></workbook>"#);
    let wb_rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>"#
    );
    let mut parts = vec![
        ("[Content_Types].xml".to_owned(), ct.into_bytes()),
        ("_rels/.rels".to_owned(), rels.into_bytes()),
        ("xl/workbook.xml".to_owned(), wb.into_bytes()),
        ("xl/_rels/workbook.xml.rels".to_owned(), wb_rels.into_bytes()),
        ("xl/worksheets/sheet1.xml".to_owned(), sheet.into_bytes()),
    ];
    for (name, _, xml) in extra {
        parts.push(((*name).to_owned(), xml.clone().into_bytes()));
    }
    let o = OpenOptions { case_fold: CaseFold::Ascii, ..OpenOptions::default() };
    Package::from_parts(parts, &Limits::DEFAULT, &o).save(&SaveOptions::default()).unwrap()
}

#[test]
fn arrays_lists_and_sort_states_move_once() {
    let body = format!(
        r#"<sheetData><row r="3"><c r="C3"><f t="array" ref="C3:C4">A10:A11*2</f><v>2</v></c></row><row r="4"><c r="C4"><v>4</v></c></row><row r="10">{}</row><row r="11">{}</row></sheetData><autoFilter ref="A1:C11"><sortState ref="A2:C11"><sortCondition ref="B2:B11"/></sortState></autoFilter><conditionalFormatting sqref="A1:A11"><cfRule type="expression" priority="1"><formula>A1&gt;5</formula></cfRule></conditionalFormatting>"#,
        n("A10", 1.0),
        n("A11", 2.0),
    );
    let mut s = open(one_sheet(&body, &[]));
    assert_eq!(shown(&mut s, 0, 3, 4), "4");
    s.select_range("A5").unwrap();
    s.insert_lines(false).unwrap();
    // the array above the change reads the moved cells
    assert!(bar(&mut s, 0, (3, 3)).contains("A11:A12*2"), "{}", bar(&mut s, 0, (3, 3)));
    assert_eq!(shown(&mut s, 0, 3, 3), "2");
    assert_eq!(shown(&mut s, 0, 3, 4), "4");
    let x = sheet_xml(&open(s.save().unwrap()), 1);
    assert!(x.contains(r#"<autoFilter ref="A1:C12">"#), "{x}");
    assert!(x.contains(r#"<sortState ref="A2:C12">"#) && x.contains(r#"<sortCondition ref="B2:B12"/>"#), "{x}");
    // deleting the first row of the conditional format keeps its formula on the new first cell
    s.select_range("A1").unwrap();
    s.delete_lines(false).unwrap();
    let x = sheet_xml(&open(s.save().unwrap()), 1);
    assert!(x.contains(r#"sqref="A1:A11""#) && x.contains("<formula>A1&gt;5</formula>"), "{x}");
    assert!(bar(&mut s, 0, (3, 2)).contains("A10:A11*2"));
    assert_eq!(shown(&mut s, 0, 3, 3), "4");
    assert!(s.undo() && s.undo());
    assert!(bar(&mut s, 0, (3, 3)).contains("A10:A11*2"));
    assert_eq!(shown(&mut s, 0, 3, 4), "4");
}

#[test]
fn undo_of_a_moved_array_leaves_one_array() {
    let body = format!(
        r#"<sheetData><row r="3"><c r="A3"><f t="array" ref="A3:A4">B3:B4</f><v>1</v></c>{}</row><row r="4"><c r="A4"><v>2</v></c>{}</row></sheetData>"#,
        n("B3", 1.0),
        n("B4", 2.0),
    );
    let mut s = open(one_sheet(&body, &[]));
    s.select_range("A3:A4").unwrap();
    s.insert_lines(false).unwrap();
    assert_eq!(shown(&mut s, 0, 1, 5), "1");
    assert_eq!(shown(&mut s, 0, 1, 6), "2");
    assert_eq!(bar(&mut s, 0, (1, 3)), "");
    assert!(s.undo());
    assert_eq!(shown(&mut s, 0, 1, 3), "1");
    assert_eq!(shown(&mut s, 0, 1, 4), "2");
    assert_eq!(bar(&mut s, 0, (1, 5)), "");
    assert_eq!(bar(&mut s, 0, (1, 6)), "");
    assert!(s.redo());
    assert_eq!(shown(&mut s, 0, 1, 6), "2");
    assert_eq!(bar(&mut s, 0, (1, 3)), "");
}

#[test]
fn inserted_lines_inside_hidden_ones_are_visible() {
    let body = r#"<cols><col min="2" max="4" width="9" hidden="1" customWidth="1"/></cols><sheetData><row r="3" hidden="1"/><row r="4" hidden="1"/><row r="5" hidden="1"/><row r="6" hidden="1"/></sheetData>"#;
    let mut s = open(one_sheet(body, &[]));
    s.select_range("A5").unwrap();
    s.insert_lines(false).unwrap();
    assert!(s.row_height_pt(5) > 0.0);
    assert!(s.row_height_pt(4) == 0.0 && s.row_height_pt(6) == 0.0 && s.row_height_pt(7) == 0.0);
    s.select_range("C1").unwrap();
    s.insert_lines(true).unwrap();
    assert!(s.column_width(3) > 0.0);
    assert!(s.column_width(2) == 0.0 && s.column_width(4) == 0.0 && s.column_width(5) == 0.0);
    let r = open(s.save().unwrap());
    assert!(r.row_height_pt(5) > 0.0 && r.row_height_pt(6) == 0.0);
    assert!(r.column_width(3) > 0.0 && r.column_width(4) == 0.0);
}

#[test]
fn pivot_sources_and_lone_extensions() {
    let cache = format!(
        r#"{HEAD}<pivotCacheDefinition {NS}><cacheSource type="worksheet"><worksheetSource ref="A1:B10" sheet="Dados"/></cacheSource></pivotCacheDefinition>"#
    );
    let ct = "application/vnd.openxmlformats-officedocument.spreadsheetml.pivotCacheDefinition+xml";
    let body = r#"<sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData><extLst><ext uri="{05C60535-1F16-4fd2-B633-F4F36F0B64E0}" xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main"><x14:sparklineGroups xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main"><x14:sparklineGroup><x14:sparklines><x14:sparkline><xm:f>Dados!A20:D20</xm:f><xm:sqref>E20</xm:sqref></x14:sparkline></x14:sparklines></x14:sparklineGroup></x14:sparklineGroups></ext></extLst>"#;
    let mut s = open(one_sheet(body, &[("xl/pivotCache/pivotCacheDefinition1.xml", ct, cache)]));
    s.select_range("A5").unwrap();
    assert_eq!(s.insert_lines(false), Err(LinesRefusal::Table));
    assert!(!s.can_undo());
    // below the source: allowed; the lone sparkline's row goes and its extension with it
    s.select_range("A20").unwrap();
    s.delete_lines(false).unwrap();
    let x = sheet_xml(&open(s.save().unwrap()), 1);
    assert!(!x.contains("sparkline") && !x.contains("<extLst") && !x.contains("<ext "), "{x}");
}
