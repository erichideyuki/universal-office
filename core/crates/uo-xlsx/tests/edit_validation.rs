//! Data Validation (`session/validation.rs`): the dialog's state, the list a dropdown offers (typed, a reference on
//! another sheet, a defined name, a relative reference), the check of a typed entry, setting and clearing a
//! validation on part of another, the sources in the locale's language, undo and the saved XML.
//!
//! Run: `cargo test -p uo-xlsx --features edit,facet --test edit_validation`
#![cfg(all(feature = "edit", feature = "facet"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_calc::{Clock, RandomSource};
use uo_opc::package::{CaseFold, OpenOptions, SaveOptions};
use uo_opc::{Limits, Package};
use uo_xlsx::session::{Session, SessionOpts, ValidationRefusal, ValidationRule};

const HEAD: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>"#;
const NS: &str = r#"xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships""#;

const DVS: &str = r#"<dataValidations count="3"><dataValidation type="whole" allowBlank="1" showErrorMessage="1" sqref="B2:B6"><formula1>1</formula1><formula2>10</formula2></dataValidation><dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" promptTitle="Fruta" prompt="Escolha uma" sqref="D2:D6"><formula1>Listas!$A$1:$A$3</formula1></dataValidation><dataValidation type="custom" errorStyle="warning" showErrorMessage="1" errorTitle="Ops" error="Maior que B" sqref="C2:C6"><formula1>C2&gt;B2</formula1></dataValidation></dataValidations>"#;
const X14: &str = r#"<extLst><ext uri="{CCE6A557-97BC-4b89-ADB6-D9C93CAAB3DF}" xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main"><x14:dataValidations count="1" xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main"><x14:dataValidation type="list" allowBlank="1"><x14:formula1><xm:f>Listas!$A$1:$A$2</xm:f></x14:formula1><xm:sqref>F2</xm:sqref></x14:dataValidation></x14:dataValidations></ext></extLst>"#;

fn n(r: &str, v: f64) -> String {
    format!(r#"<c r="{r}"><v>{v}</v></c>"#)
}

fn t(r: &str, s: &str) -> String {
    format!(r#"<c r="{r}" t="inlineStr"><is><t>{s}</t></is></c>"#)
}

fn book(dvs: &str) -> Vec<u8> {
    let mut data = String::new();
    for row in 2..=6 {
        data.push_str(&format!(
            r#"<row r="{row}">{}{}</row>"#,
            n(&format!("B{row}"), f64::from(row)),
            n(&format!("E{row}"), f64::from(row) * 10.0)
        ));
    }
    let dados = format!(
        r#"{HEAD}<worksheet {NS}><sheetData><row r="1">{}{}</row>{data}</sheetData>{dvs}<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>{X14}</worksheet>"#,
        t("A1", "Nome"),
        t("B1", "Qtd")
    );
    let listas = format!(
        r#"{HEAD}<worksheet {NS}><sheetData><row r="1">{}</row><row r="2">{}</row><row r="3">{}</row></sheetData></worksheet>"#,
        t("A1", "Sim"),
        t("A2", "Não"),
        t("A3", "Talvez")
    );
    let ws = "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml";
    let ct = format!(
        r#"{HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="{ws}"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="{ws}"/></Types>"#
    );
    let rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>"#
    );
    let wb = format!(
        r#"{HEAD}<workbook {NS}><sheets><sheet name="Dados" sheetId="1" r:id="rId1"/><sheet name="Listas" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="Opcoes">Listas!$A$1:$A$3</definedName></definedNames></workbook>"#
    );
    let ty = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet";
    let wb_rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{ty}" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="{ty}" Target="worksheets/sheet2.xml"/></Relationships>"#
    );
    let parts = vec![
        ("[Content_Types].xml".to_owned(), ct.into_bytes()),
        ("_rels/.rels".to_owned(), rels.into_bytes()),
        ("xl/workbook.xml".to_owned(), wb.into_bytes()),
        ("xl/_rels/workbook.xml.rels".to_owned(), wb_rels.into_bytes()),
        ("xl/worksheets/sheet1.xml".to_owned(), dados.into_bytes()),
        ("xl/worksheets/sheet2.xml".to_owned(), listas.into_bytes()),
    ];
    let o = OpenOptions { case_fold: CaseFold::Ascii, ..OpenOptions::default() };
    Package::from_parts(parts, &Limits::DEFAULT, &o).save(&SaveOptions::default()).unwrap()
}

fn open(bytes: Vec<u8>, locale: &str) -> Session {
    let opts = SessionOpts { locale: locale.to_owned(), clock: Clock { now_serial: 45672.5 }, year: 2025.0, ..SessionOpts::default() };
    Session::open_with(bytes, opts, RandomSource::seeded(7), None).unwrap()
}

fn sheet_xml(s: &mut Session) -> String {
    let b = s.save().unwrap();
    let p = Package::open(&b, &Limits::DEFAULT, &OpenOptions { case_fold: CaseFold::Ascii, ..OpenOptions::default() }).unwrap();
    String::from_utf8(p.part("xl/worksheets/sheet1.xml").unwrap().unwrap().to_vec()).unwrap()
}

fn u(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

fn texts(v: Option<Vec<Vec<u16>>>) -> Option<Vec<String>> {
    v.map(|v| v.iter().map(|x| String::from_utf16_lossy(x)).collect())
}

fn rule(kind: &str, operator: &str, a: &str, b: &str) -> ValidationRule {
    ValidationRule {
        kind: kind.to_owned(),
        operator: operator.to_owned(),
        source1: a.to_owned(),
        source2: b.to_owned(),
        ignore_blank: true,
        dropdown: true,
        show_error: true,
        error_style: "stop".to_owned(),
        ..ValidationRule::default()
    }
}

#[test]
fn the_dialog_reads_the_files_validations() {
    let mut s = open(book(DVS), "en-US");
    s.select_range("B3").unwrap();
    let st = s.validation_state();
    let r = st.rule.unwrap();
    assert_eq!((r.kind.as_str(), r.operator.as_str(), r.source1.as_str(), r.source2.as_str()), ("whole", "between", "1", "10"));
    assert!(r.ignore_blank && r.show_error && !r.show_input && !st.mixed && !st.partial && !st.locked);
    s.select_range("D4").unwrap();
    let r = s.validation_state().rule.unwrap();
    assert_eq!((r.kind.as_str(), r.source1.as_str(), r.dropdown), ("list", "=Listas!$A$1:$A$3", true));
    assert_eq!((r.prompt_title.as_str(), r.prompt.as_str()), ("Fruta", "Escolha uma"));
    assert_eq!(s.validation_prompt(4, 4), Some(("Fruta".to_owned(), "Escolha uma".to_owned())));
    assert_eq!(s.validation_prompt(2, 4), None);
    assert_eq!(texts(s.validation_list(4, 4)), Some(vec!["Sim".to_owned(), "Não".to_owned(), "Talvez".to_owned()]));
    assert_eq!(s.validation_list(2, 4), None);
    // the selection over two validations, over part of one, and over the x14 one
    s.select_range("B2:C2").unwrap();
    assert!(s.validation_state().mixed);
    s.select_range("B6:B7").unwrap();
    let st = s.validation_state();
    assert!(st.partial && !st.mixed && st.rule.is_some());
    s.select_range("F2").unwrap();
    assert!(s.validation_state().locked);
    assert_eq!(s.set_validation(&rule("list", "between", "a,b", "")), Err(ValidationRefusal::Locked));
    assert_eq!(s.clear_validation(), Err(ValidationRefusal::Locked));
}

#[test]
fn a_typed_entry_is_checked_as_excel_does() {
    let mut s = open(book(DVS), "en-US");
    s.select_range("B2").unwrap();
    assert_eq!(s.check_entry(&u("5")), None);
    let a = s.check_entry(&u("11")).unwrap();
    assert_eq!((a.style.as_str(), a.title.as_str(), a.message.as_str()), ("stop", "", ""));
    assert!(s.check_entry(&u("2.5")).is_some());
    assert!(s.check_entry(&u("abc")).is_some());
    assert_eq!(s.check_entry(&u("")), None);
    assert_eq!(s.check_entry(&u("=B3")), None);
    // a list: any case, the items of the other sheet
    s.select_range("D2").unwrap();
    assert_eq!(s.check_entry(&u("talvez")), None);
    assert!(s.check_entry(&u("Nunca")).is_some());
    // a formula relative to the cell, the typed value standing in it (B3 holds 3)
    s.select_range("C3").unwrap();
    assert_eq!(s.check_entry(&u("4")), None);
    let a = s.check_entry(&u("2")).unwrap();
    assert_eq!((a.style.as_str(), a.title.as_str(), a.message.as_str()), ("warning", "Ops", "Maior que B"));
    // no alert when the validation shows none
    s.select_range("A2").unwrap();
    assert!(s.set_validation(&ValidationRule { show_error: false, ..rule("whole", "equal", "1", "") }).unwrap());
    assert_eq!(s.check_entry(&u("7")), None);
}

#[test]
fn set_on_part_of_another_then_undo_and_save() {
    let mut s = open(book(DVS), "en-US");
    s.select_range("B4").unwrap();
    assert_eq!(s.set_validation(&rule("decimal", "greaterThan", "0", "")), Ok(true));
    assert_eq!(s.undo_label(), Some("validation"));
    let x = sheet_xml(&mut s);
    assert!(x.contains(r#"<dataValidations count="4">"#), "{x}");
    assert!(x.contains(r#"sqref="B2:B3 B5:B6"><formula1>1</formula1><formula2>10</formula2>"#), "{x}");
    assert!(
        x.contains(r#"<dataValidation type="decimal" operator="greaterThan" allowBlank="1" showErrorMessage="1" sqref="B4"><formula1>0</formula1></dataValidation></dataValidations><pageMargins"#),
        "{x}"
    );
    assert!(x.contains("<xm:sqref>F2</xm:sqref>"), "{x}");
    s.select_range("B5").unwrap();
    assert_eq!(s.validation_state().rule.unwrap().kind, "whole");
    s.select_range("B4").unwrap();
    assert_eq!(s.validation_state().rule.unwrap().kind, "decimal");
    assert!(s.undo());
    assert_eq!(s.validation_state().rule.unwrap().kind, "whole");
    let x = sheet_xml(&mut s);
    assert!(x.contains(r#"<dataValidations count="3">"#) && x.contains(r#"sqref="B2:B6""#), "{x}");
    assert!(s.redo());
    assert_eq!(s.validation_state().rule.unwrap().kind, "decimal");
    // the anchor taken: the rest's relative formula moves to its new first cell
    s.select_range("C2").unwrap();
    assert_eq!(s.clear_validation(), Ok(true));
    let x = sheet_xml(&mut s);
    assert!(x.contains(r#"sqref="C3:C6"><formula1>C3&gt;B3</formula1>"#), "{x}");
    s.select_range("C4").unwrap();
    assert!(s.check_entry(&u("3")).is_some());
    assert_eq!(s.check_entry(&u("5")), None);
    // clearing what has no validation changes nothing
    s.select_range("H9").unwrap();
    assert_eq!(s.clear_validation(), Ok(false));
}

#[test]
fn lists_typed_by_name_and_relative() {
    let mut s = open(book(""), "en-US");
    s.select_range("A2:A4").unwrap();
    assert_eq!(s.set_validation(&rule("list", "between", "a,b, c", "")), Ok(true));
    assert_eq!(texts(s.validation_list(1, 3)), Some(vec!["a".to_owned(), "b".to_owned(), " c".to_owned()]));
    assert_eq!(s.validation_state().rule.unwrap().source1, "a,b, c");
    assert!(sheet_xml(&mut s).contains(r#"<dataValidations count="1"><dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="A2:A4"><formula1>"a,b, c"</formula1></dataValidation></dataValidations><pageMargins"#));
    s.select_range("G2:G3").unwrap();
    assert_eq!(s.set_validation(&rule("list", "between", "=Opcoes", "")), Ok(true));
    assert_eq!(texts(s.validation_list(7, 3)).map(|v| v.len()), Some(3));
    // relative: the second cell reads one row down (E holds 10·row)
    s.select_range("H2:H3").unwrap();
    assert_eq!(s.set_validation(&rule("list", "between", "=E2:E3", "")), Ok(true));
    assert_eq!(texts(s.validation_list(8, 3)), Some(vec!["30".to_owned(), "40".to_owned()]));
    s.select_range("H3").unwrap();
    assert_eq!(s.check_entry(&u("40")), None);
    assert!(s.check_entry(&u("20")).is_some());
    // a hidden dropdown offers nothing
    s.select_range("I2").unwrap();
    assert_eq!(s.set_validation(&ValidationRule { dropdown: false, ..rule("list", "between", "x,y", "") }), Ok(true));
    assert_eq!(s.validation_list(9, 2), None);
    assert!(sheet_xml(&mut s).contains(r#"showDropDown="1""#));
    // refusals
    s.select_range("J2").unwrap();
    assert_eq!(s.set_validation(&rule("whole", "between", "10", "1")), Err(ValidationRefusal::Order));
    assert_eq!(s.set_validation(&rule("whole", "between", "1.5", "3")), Err(ValidationRefusal::Source1));
    assert_eq!(s.set_validation(&rule("whole", "between", "1", "")), Err(ValidationRefusal::Source2));
    assert_eq!(s.set_validation(&rule("list", "between", &"x,".repeat(130), "")), Err(ValidationRefusal::ListTooLong));
    assert_eq!(s.set_validation(&rule("nope", "between", "1", "")), Err(ValidationRefusal::Bad));
    assert_eq!(
        s.set_validation(&ValidationRule { error_title: "t".repeat(33), ..rule("any", "", "", "") }),
        Err(ValidationRefusal::TooLong)
    );
}

#[test]
fn sources_in_portuguese() {
    let mut s = open(book(""), "pt-BR");
    s.select_range("A2").unwrap();
    assert_eq!(s.set_validation(&rule("list", "between", "Sim;Não", "")), Ok(true));
    assert_eq!(s.validation_state().rule.unwrap().source1, "Sim;Não");
    assert_eq!(s.set_validation(&rule("list", "between", "1,5;2", "")), Err(ValidationRefusal::ListComma));
    s.select_range("B2").unwrap();
    assert_eq!(s.set_validation(&rule("decimal", "between", "1,5", "2,5")), Ok(true));
    let r = s.validation_state().rule.unwrap();
    assert_eq!((r.source1.as_str(), r.source2.as_str()), ("1,5", "2,5"));
    assert_eq!(s.check_entry(&u("2")), None);
    assert!(s.check_entry(&u("3")).is_some());
    s.select_range("C2").unwrap();
    assert_eq!(s.set_validation(&rule("date", "between", "01/01/2025", "31/12/2025")), Ok(true));
    let r = s.validation_state().rule.unwrap();
    assert_eq!((r.source1.as_str(), r.source2.as_str()), ("01/01/2025", "31/12/2025"));
    assert_eq!(s.check_entry(&u("15/06/2025")), None);
    assert!(s.check_entry(&u("15/06/2026")).is_some());
    s.select_range("D2").unwrap();
    assert_eq!(s.set_validation(&rule("custom", "", "=SOMA($B$2:$B$3)>0", "")), Ok(true));
    assert_eq!(s.validation_state().rule.unwrap().source1, "=SOMA($B$2:$B$3)>0");
    let x = sheet_xml(&mut s);
    assert!(x.contains(r#"<formula1>"Sim,Não"</formula1>"#), "{x}");
    assert!(x.contains("<formula1>1.5</formula1><formula2>2.5</formula2>"), "{x}");
    assert!(x.contains("<formula1>45658</formula1><formula2>46022</formula2>"), "{x}");
    assert!(x.contains("<formula1>SUM($B$2:$B$3)&gt;0</formula1>"), "{x}");
}

#[test]
fn shown_sources_follow_the_selection_and_nothing_is_lost() {
    let bad = r#"<dataValidation type="custom" showErrorMessage="1" sqref="G2:G4"><formula1>G2&gt;</formula1></dataValidation></dataValidations>"#;
    let mut s = open(book(&DVS.replace("</dataValidations>", bad).replace(r#"count="3""#, r#"count="4""#)), "en-US");
    // a relative formula shown from the selection's top-left, and OK keeps it checking the same neighbours
    s.select_range("C4:C6").unwrap();
    let r = s.validation_state().rule.unwrap();
    assert_eq!(r.source1, "=C4>B4");
    assert_eq!(s.set_validation(&ValidationRule { error: "Outro".to_owned(), ..r }), Ok(true));
    s.select_range("C4").unwrap();
    assert!(s.check_entry(&u("3")).is_some());
    assert_eq!(s.check_entry(&u("5")), None);
    s.select_range("C2").unwrap();
    assert!(s.check_entry(&u("1")).is_some());
    assert_eq!(s.validation_state().rule.unwrap().source1, "=C2>B2");
    // Clear All then OK (any value, the input message box still ticked, nothing typed) removes the validation
    s.select_range("B2:B6").unwrap();
    assert_eq!(s.set_validation(&ValidationRule { show_input: true, ..rule("any", "between", "", "") }), Ok(true));
    assert!(s.validation_state().rule.is_none());
    assert!(!sheet_xml(&mut s).contains(r#"sqref="B2:B6""#));
    // a formula that cannot be moved keeps its text instead of losing the rest of its cells
    s.select_range("G2").unwrap();
    assert_eq!(s.clear_validation(), Ok(true));
    let x = sheet_xml(&mut s);
    assert!(x.contains(r#"sqref="G3:G4"><formula1>G2&gt;</formula1>"#), "{x}");
}

#[test]
fn a_typed_entry_is_read_with_the_cells_format() {
    let mut s = open(book(""), "en-US");
    s.select_range("H2").unwrap();
    assert_eq!(s.set_validation(&rule("whole", "between", "1", "10")), Ok(true));
    assert_eq!(s.check_entry(&u("5")), None);
    // a Text cell keeps "5" as text: not a whole number
    s.set_number_format(&uo_xlsx::session::NumFmtArg::Code("@".to_owned()));
    assert!(s.check_entry(&u("5")).is_some());
}
