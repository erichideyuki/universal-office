//! Paste Special, Paste Link and the Format Painter (`session/paste_special.rs`): each kind of paste, the
//! operations, Skip blanks, Transpose (formulas and validations), tiling, the refusals, undo and the saved XML.
//!
//! Run: `cargo test -p uo-xlsx --features edit,facet --test edit_paste_special`
#![cfg(all(feature = "edit", feature = "facet"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_calc::{Clock, RandomSource};
use uo_opc::package::{CaseFold, OpenOptions, SaveOptions};
use uo_opc::{Limits, Package};
use uo_xlsx::session::{BorderKind, NumFmtArg, PasteOp, PasteRefusal, PasteSpecial, PasteWhat, Session, SessionOpts, ValidationRule};

const HEAD: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>"#;
const NS: &str = r#"xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships""#;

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
        r#"{HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="{ws}"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="{ws}"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>"#
    );
    let rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>"#
    );
    let wb = format!(
        r#"{HEAD}<workbook {NS}><sheets><sheet name="Dados" sheetId="1" r:id="rId1"/><sheet name="Listas" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="Opcoes">Listas!$A$1:$A$3</definedName></definedNames></workbook>"#
    );
    let ty = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet";
    let wb_rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{ty}" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="{ty}" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>"#
    );
    let styles = format!(
        r#"{HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Aptos Narrow"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><tableStyles count="0"/></styleSheet>"#
    );
    let parts = vec![
        ("xl/styles.xml".to_owned(), styles.into_bytes()),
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
    part_xml(s, "xl/worksheets/sheet1.xml")
}

fn part_xml(s: &mut Session, name: &str) -> String {
    let b = s.save().unwrap();
    let p = Package::open(&b, &Limits::DEFAULT, &OpenOptions { case_fold: CaseFold::Ascii, ..OpenOptions::default() }).unwrap();
    String::from_utf8(p.part(name).unwrap().unwrap().to_vec()).unwrap()
}

/// The saved `<c>` element of the cell `r` (empty when there is none).
fn cell_xml(x: &str, r: &str) -> String {
    let Some(i) = x.find(&format!(r#"<c r="{r}""#)) else { return String::new() };
    let rest = &x[i..];
    let open_end = rest.find('>').unwrap();
    let end = if rest.as_bytes()[open_end - 1] == b'/' { open_end + 1 } else { rest.find("</c>").unwrap() + 4 };
    rest[..end].to_owned()
}

fn u(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

fn bar(s: &mut Session, col: u32, row: u32) -> String {
    let b = s.bar_text(s.selection().sheet, col, row);
    String::from_utf16_lossy(if b.formula.is_empty() { &b.edit } else { &b.formula })
}

fn ps(what: PasteWhat) -> PasteSpecial {
    PasteSpecial { what, op: PasteOp::None, skip_blanks: false, transpose: false }
}

fn type_at(s: &mut Session, r: &str, text: &str) {
    s.select_range(r).unwrap();
    assert!(s.set_active_cell_text(&u(text)).ok());
}

#[test]
fn formulas_values_and_formats_each_alone() {
    let mut s = open(book(""), "en-US");
    type_at(&mut s, "C2", "=B2*2");
    s.select_range("C2").unwrap();
    s.set_number_format(&NumFmtArg::Code("0.00%".to_owned()));
    s.select_range("C2:C3").unwrap();
    s.copy(false);
    // formulas: moved, the destination's format kept
    s.select_range("G5").unwrap();
    assert_eq!(s.paste_special(&ps(PasteWhat::Formulas)), Ok(true));
    assert_eq!(s.undo_label(), Some("pasteSpecial"));
    assert_eq!(bar(&mut s, 7, 5), "=F5*2");
    s.select_range("G5").unwrap();
    assert_eq!(s.cell_format().num_fmt_code, "General");
    // values: what C2 shows (B2 = 2, so 4), in the destination's way
    s.select_range("H5").unwrap();
    assert_eq!(s.paste_special(&ps(PasteWhat::Values)), Ok(true));
    assert_eq!(bar(&mut s, 8, 5), "4");
    // formats: the percent, no contents
    type_at(&mut s, "I5", "0.5");
    s.select_range("I5").unwrap();
    assert_eq!(s.paste_special(&ps(PasteWhat::Formats)), Ok(true));
    assert_eq!(bar(&mut s, 9, 5), "50%");
    s.select_range("I5").unwrap();
    assert_eq!(s.cell_format().num_fmt_code, "0.00%");
    // values and number formats: the value, with the percent
    s.select_range("J5").unwrap();
    assert_eq!(s.paste_special(&ps(PasteWhat::ValuesAndNumberFormats)), Ok(true));
    assert_eq!(bar(&mut s, 10, 5), "400%");
    assert!(s.undo());
    assert_eq!(bar(&mut s, 10, 5), "");
}

#[test]
fn all_except_borders_keeps_the_destinations_borders() {
    let mut s = open(book(""), "en-US");
    s.select_range("E4").unwrap();
    s.set_borders(BorderKind::All, "#000000");
    let framed = s.border_state();
    s.select_range("B2").unwrap();
    s.set_number_format(&NumFmtArg::Code("0.0".to_owned()));
    s.copy(false);
    s.select_range("E4").unwrap();
    assert_eq!(s.paste_special(&ps(PasteWhat::AllExceptBorders)), Ok(true));
    assert_eq!(s.border_state(), framed);
    assert_eq!(s.cell_format().num_fmt_code, "0.0");
    assert_eq!(bar(&mut s, 5, 4), "2");
    // a plain paste of all takes the border away
    s.select_range("E4").unwrap();
    assert_eq!(s.paste_special(&ps(PasteWhat::All)), Ok(true));
    assert_ne!(s.border_state(), framed);
}

#[test]
fn operations_and_skip_blanks() {
    let mut s = open(book(""), "en-US");
    // B2:B6 = 2..6, E2:E6 = 20..60
    type_at(&mut s, "F2", "=E2+1");
    type_at(&mut s, "G2", "abc");
    s.select_range("B2:B3").unwrap();
    s.copy(false);
    s.select_range("E2").unwrap();
    let op = |o| PasteSpecial { op: o, ..ps(PasteWhat::Values) };
    assert_eq!(s.paste_special(&op(PasteOp::Multiply)), Ok(true));
    assert_eq!((bar(&mut s, 5, 2), bar(&mut s, 5, 3)), ("40".to_owned(), "90".to_owned()));
    // over a formula: one formula; over text: the text stays
    s.select_range("F2").unwrap();
    assert_eq!(s.paste_special(&op(PasteOp::Add)), Ok(true));
    assert_eq!(bar(&mut s, 6, 2), "=(E2+1)+(2)");
    s.select_range("G2").unwrap();
    s.paste_special(&op(PasteOp::Add)).unwrap();
    assert_eq!(bar(&mut s, 7, 2), "abc");
    assert_eq!(bar(&mut s, 7, 3), "3");
    // division by an empty cell
    s.select_range("H2").unwrap();
    s.copy(false);
    s.select_range("B4").unwrap();
    s.paste_special(&op(PasteOp::Divide)).unwrap();
    assert_eq!(bar(&mut s, 2, 4), "#DIV/0!");
    // skip blanks: the empty source cell leaves the destination alone
    s.select_range("A2:B2").unwrap();
    s.copy(false);
    s.select_range("E5").unwrap();
    assert_eq!(s.paste_special(&PasteSpecial { skip_blanks: true, ..ps(PasteWhat::All) }), Ok(true));
    assert_eq!((bar(&mut s, 5, 5), bar(&mut s, 6, 5)), ("50".to_owned(), "2".to_owned()));
}

#[test]
fn transpose_moves_formulas_and_validations() {
    let mut s = open(book(""), "en-US");
    type_at(&mut s, "C2", "=B2+$E$2");
    type_at(&mut s, "C3", "=B3");
    s.select_range("C2:C3").unwrap();
    assert!(
        s.set_validation(&ValidationRule {
            kind: "custom".to_owned(),
            source1: "=C2<B2".to_owned(),
            show_error: true,
            error_style: "stop".to_owned(),
            ..ValidationRule::default()
        })
        .unwrap()
    );
    s.copy(false);
    s.select_range("H10").unwrap();
    assert_eq!(s.paste_special(&PasteSpecial { transpose: true, ..ps(PasteWhat::All) }), Ok(true));
    assert_eq!(bar(&mut s, 8, 10), "=H9+$E$2");
    assert_eq!(bar(&mut s, 9, 10), "=I9");
    let x = sheet_xml(&mut s);
    assert!(x.contains(r#"sqref="H10:I10"><formula1>H10&lt;H9</formula1>"#), "{x}");
    assert_eq!(s.selection().range.c2, 9);
    // one undo step takes both the cells and the validation away
    assert!(s.undo());
    assert_eq!(bar(&mut s, 8, 10), "");
    assert!(!sheet_xml(&mut s).contains("H10:I10"));
}

#[test]
fn tiles_refusals_and_link() {
    let mut s = open(book(""), "en-US");
    s.select_range("H2").unwrap();
    assert_eq!(s.paste_special(&ps(PasteWhat::All)), Err(PasteRefusal::NoClip));
    s.select_range("B2:B3").unwrap();
    s.copy(false);
    // a selection two copies tall is filled; one three tall is refused
    s.select_range("H2:H5").unwrap();
    assert_eq!(s.paste_special(&ps(PasteWhat::Values)), Ok(true));
    assert_eq!((bar(&mut s, 8, 4), bar(&mut s, 8, 5)), ("2".to_owned(), "3".to_owned()));
    s.select_range("I2:I4").unwrap();
    assert_eq!(s.paste_special(&ps(PasteWhat::Values)), Err(PasteRefusal::Size));
    s.select_range("H1048576").unwrap();
    assert_eq!(s.paste_special(&ps(PasteWhat::Values)), Err(PasteRefusal::Edge));
    // Paste Link: relative references for a range, an absolute one for a cell, the sheet's name elsewhere
    s.select_range("J2").unwrap();
    assert_eq!(s.paste_link(), Ok(true));
    assert_eq!((bar(&mut s, 10, 2), bar(&mut s, 10, 3)), ("=B2".to_owned(), "=B3".to_owned()));
    s.select_range("B2").unwrap();
    s.copy(false);
    s.select_sheet(1);
    s.select_range("A5").unwrap();
    assert_eq!(s.paste_link(), Ok(true));
    assert_eq!(bar(&mut s, 1, 5), "=Dados!$B$2");
    // after a Cut there is no Paste Special
    s.select_range("A1").unwrap();
    s.copy(true);
    s.select_range("C9").unwrap();
    assert_eq!(s.paste_special(&ps(PasteWhat::All)), Err(PasteRefusal::Cut));
    // the copied column's width
    s.select_sheet(0);
    s.set_column_width(30.0, Some(vec![2]));
    s.select_range("B2").unwrap();
    s.copy(false);
    s.select_range("K7").unwrap();
    assert_eq!(s.paste_special(&ps(PasteWhat::ColumnWidths)), Ok(true));
    assert_eq!(s.column_width(11), 30.0);
    assert_eq!(bar(&mut s, 11, 7), "");
}

#[test]
fn the_format_painter_repeats_over_the_selection() {
    let mut s = open(book(""), "en-US");
    s.select_range("B2").unwrap();
    s.set_number_format(&NumFmtArg::Code("0.00".to_owned()));
    assert!(!s.format_painter_active());
    s.select_range("B2:B3").unwrap();
    assert!(s.format_painter_pick());
    s.select_range("E2:E5").unwrap();
    assert_eq!(s.format_painter_apply(), Ok(true));
    assert_eq!(s.undo_label(), Some("formatPainter"));
    let codes = [2, 3, 4, 5].map(|r| {
        s.select_range(&format!("E{r}")).unwrap();
        s.cell_format().num_fmt_code
    });
    assert_eq!(codes, ["0.00", "General", "0.00", "General"].map(str::to_owned));
    // one cell takes the picked shape
    s.select_range("H1").unwrap();
    assert_eq!(s.format_painter_apply(), Ok(true));
    assert_eq!(s.selection().range.r2, 2);
    s.format_painter_clear();
    assert_eq!(s.format_painter_apply(), Err(PasteRefusal::NoClip));
}

#[test]
fn values_keep_every_digit_and_their_type() {
    let mut s = open(book(""), "en-US");
    type_at(&mut s, "C2", "=1/3");
    type_at(&mut s, "C3", "'123");
    s.select_range("G5:G6").unwrap();
    s.set_number_format(&NumFmtArg::Code("@".to_owned()));
    s.select_range("H5:H6").unwrap();
    s.set_number_format(&NumFmtArg::Code("dd/mm/yyyy hh:mm".to_owned()));
    s.select_range("C2:C3").unwrap();
    s.copy(false);
    for at in ["G5", "H5"] {
        s.select_range(at).unwrap();
        assert_eq!(s.paste_special(&ps(PasteWhat::Values)), Ok(true));
    }
    let x = sheet_xml(&mut s);
    // a number stays a number, every digit of it, in a Text cell or a date cell
    for r in ["G5", "H5"] {
        let c = cell_xml(&x, r);
        assert!(c.contains("<v>0.333333333333333") && !c.contains(" t="), "{c}");
    }
    // a text that looks like a number stays text
    for r in ["G6", "H6"] {
        let c = cell_xml(&x, r);
        assert!(c.contains(r#" t=""#) && c.contains(">123<"), "{c}");
    }
}

#[test]
fn an_operation_converts_numbers_held_as_text_and_leaves_empty_cells_empty() {
    let mut s = open(book(""), "en-US");
    type_at(&mut s, "H2", "'12");
    type_at(&mut s, "H3", "abc");
    // an empty copied cell, added over the column
    s.select_range("C9").unwrap();
    s.copy(false);
    s.select_range("H2:H4").unwrap();
    assert_eq!(s.paste_special(&PasteSpecial { op: PasteOp::Add, ..ps(PasteWhat::All) }), Ok(true));
    let x = sheet_xml(&mut s);
    assert!(cell_xml(&x, "H2").contains("<v>12</v>") && !cell_xml(&x, "H2").contains(" t="), "{x}");
    assert_eq!(bar(&mut s, 8, 3), "abc");
    assert_eq!(cell_xml(&x, "H4"), "");
    // a number multiplied over a number held as text
    type_at(&mut s, "H5", "'7");
    s.select_range("B2").unwrap();
    s.copy(false);
    s.select_range("H5").unwrap();
    assert_eq!(s.paste_special(&PasteSpecial { op: PasteOp::Multiply, ..ps(PasteWhat::Values) }), Ok(true));
    assert!(cell_xml(&sheet_xml(&mut s), "H5").contains("<v>14</v>"));
}

#[test]
fn transpose_keeps_the_target_of_mixed_references() {
    let mut s = open(book(""), "en-US");
    type_at(&mut s, "C2", "=$B2+B$2");
    type_at(&mut s, "D2", "=C2");
    s.select_range("C2:D2").unwrap();
    s.copy(false);
    s.select_range("G10").unwrap();
    assert_eq!(s.paste_special(&PasteSpecial { transpose: true, ..ps(PasteWhat::Formulas) }), Ok(true));
    // a reference with an absolute part points at the same cells; a fully relative one turns with the block
    assert_eq!(bar(&mut s, 7, 10), "=$B2+B$2");
    assert_eq!(bar(&mut s, 7, 11), "=G10");
}

#[test]
fn column_widths_go_to_the_last_row_and_validations_to_another_sheet() {
    let dv = r#"<dataValidations count="1"><dataValidation type="whole" operator="greaterThan" allowBlank="1" showErrorMessage="1" xmlns:xr="http://schemas.microsoft.com/office/spreadsheetml/2014/revision" xr:uid="{00000000-0002-0000-0000-000000000000}" sqref="B2:B6"><formula1>0</formula1></dataValidation></dataValidations>"#;
    let mut s = open(book(dv), "en-US");
    s.set_column_width(30.0, Some(vec![2]));
    s.select_range("B2:B3").unwrap();
    s.copy(false);
    // only columns change, so the last row is no edge for the widths
    s.select_range("K1048576").unwrap();
    assert_eq!(s.paste_special(&ps(PasteWhat::ColumnWidths)), Ok(true));
    assert_eq!(s.column_width(11), 30.0);
    // the validation, rebuilt on the other sheet (no attribute of the source's namespaces)
    s.select_sheet(1);
    s.select_range("C1").unwrap();
    assert_eq!(s.paste_special(&ps(PasteWhat::Validation)), Ok(true));
    let x = part_xml(&mut s, "xl/worksheets/sheet2.xml");
    assert!(x.contains(r#"sqref="C1:C2"><formula1>0</formula1>"#), "{x}");
    assert!(!x.contains("xr:"), "{x}");
}
