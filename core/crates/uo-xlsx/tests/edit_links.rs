//! Insert Link and Clear Hyperlinks (`session/links.rs`, `save/hyperlinks.rs`): an address and a place put on the
//! selection, the text to display and the Hyperlink look, the worksheet's relationships, replacing and clearing, undo
//! and the refusals.
//!
//! Run: `cargo test -p uo-xlsx --features edit,facet --test edit_links`
#![cfg(all(feature = "edit", feature = "facet"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_calc::{Clock, RandomSource};
use uo_opc::package::{CaseFold, OpenOptions, SaveOptions};
use uo_opc::{Limits, Package};
use uo_xlsx::session::{LinkFact, LinkRefusal, LinkSpec, Session, SessionOpts};

const HEAD: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>"#;
const NS: &str = r#"xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships""#;
const WS: &str = "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml";
const REL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const JAN_RELS: &str = "xl/worksheets/_rels/sheet1.xml.rels";

/// Jan: A1 holds 5, C1 a formula, D1 "Antigo" linked to an address, E1:E2 linked to Fev!A1. Fev is empty but for
/// A1. The workbook has a name `Total`.
fn book() -> Vec<u8> {
    let jan = format!(
        r#"{HEAD}<worksheet {NS}><sheetData><row r="1"><c r="A1"><v>5</v></c><c r="C1"><f>A1*2</f></c><c r="D1" t="inlineStr"><is><t>Antigo</t></is></c></row></sheetData><hyperlinks><hyperlink ref="D1" r:id="rId1"/><hyperlink ref="E1:E2" location="Fev!A1" display="Ir"/></hyperlinks><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>"#
    );
    let fev = format!(r#"{HEAD}<worksheet {NS}><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData></worksheet>"#);
    let ct = format!(
        r#"{HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="{WS}"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="{WS}"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>"#
    );
    let styles = format!(
        r#"{HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Aptos Narrow"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><tableStyles count="0"/></styleSheet>"#
    );
    let rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>"#
    );
    let wb = format!(
        r#"{HEAD}<workbook {NS}><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="Jan" sheetId="1" r:id="rId1"/><sheet name="Fev" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="Total">Fev!$A$1</definedName></definedNames></workbook>"#
    );
    let wb_rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="{REL}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="{REL}/styles" Target="styles.xml"/></Relationships>"#
    );
    let jan_rels = format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{REL}/hyperlink" Target="https://antigo.example/" TargetMode="External"/></Relationships>"#
    );
    let parts = vec![
        ("[Content_Types].xml".to_owned(), ct.into_bytes()),
        ("_rels/.rels".to_owned(), rels.into_bytes()),
        ("xl/workbook.xml".to_owned(), wb.into_bytes()),
        ("xl/_rels/workbook.xml.rels".to_owned(), wb_rels.into_bytes()),
        ("xl/worksheets/sheet1.xml".to_owned(), jan.into_bytes()),
        (JAN_RELS.to_owned(), jan_rels.into_bytes()),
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

fn shown(s: &mut Session, col: u32, row: u32) -> String {
    String::from_utf16_lossy(&s.display_text_at(col, row))
}

fn links(s: &Session) -> Vec<LinkFact> {
    s.sheet_facts(0).links
}

fn link(r: &str, target: Option<&str>, location: Option<&str>) -> LinkFact {
    LinkFact { r#ref: r.to_owned(), target: target.map(str::to_owned), location: location.map(str::to_owned) }
}

fn address(t: &str) -> LinkSpec {
    LinkSpec { target: Some(t.to_owned()), ..LinkSpec::default() }
}

fn place(p: &str) -> LinkSpec {
    LinkSpec { location: Some(p.to_owned()), ..LinkSpec::default() }
}

#[test]
fn the_dialog_reads_the_active_cells_link() {
    let mut s = open();
    s.select_range("D1").unwrap();
    let st = s.hyperlink_state();
    assert!(st.has);
    assert_eq!(st.target.as_deref(), Some("https://antigo.example/"));
    assert_eq!(st.text.as_deref(), Some("Antigo"));
    s.select_range("E2").unwrap();
    let st = s.hyperlink_state();
    assert_eq!((st.has, st.location.as_deref()), (true, Some("Fev!A1")));
    // a formula's text and a range's cannot be changed here
    s.select_range("C1").unwrap();
    assert_eq!(s.hyperlink_state().text, None);
    s.select_range("A1:B2").unwrap();
    let st = s.hyperlink_state();
    assert_eq!((st.has, st.text), (false, None));
}

#[test]
fn an_address_on_an_empty_cell_writes_it_and_undo_takes_all_back() {
    let mut s = open();
    let rels_before = s.part_text(JAN_RELS).unwrap();
    s.select_range("B1").unwrap();
    let spec = LinkSpec { tooltip: Some("Abrir o site".to_owned()), ..address("https://novo.example/") };
    assert_eq!(s.set_hyperlink(&spec), Ok(true));
    assert_eq!(s.undo_label(), Some("hyperlink"));
    assert!(links(&s).contains(&link("B1", Some("https://novo.example/"), None)));
    assert_eq!(shown(&mut s, 2, 1), "https://novo.example/");
    let f = s.cell_format();
    assert!(f.underline);
    // the theme's hyperlink color (the default theme's here)
    assert_eq!(f.color.as_deref(), Some("#467886"));
    let rels = s.part_text(JAN_RELS).unwrap();
    assert!(rels.contains(r#"Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://novo.example/" TargetMode="External""#), "{rels}");
    // one undo: the link, its relationship, the text and the look
    assert!(s.undo());
    assert!(!links(&s).iter().any(|l| l.r#ref == "B1"));
    assert_eq!(s.part_text(JAN_RELS).unwrap(), rels_before);
    assert_eq!(shown(&mut s, 2, 1), "");
    assert!(!s.cell_format().underline);
    assert!(s.redo());
    assert!(links(&s).contains(&link("B1", Some("https://novo.example/"), None)));
    assert_eq!(shown(&mut s, 2, 1), "https://novo.example/");
}

#[test]
fn the_link_is_saved_and_read_back() {
    let mut s = open();
    s.select_range("B2").unwrap();
    let spec = LinkSpec { text: Some("Clique".to_owned()), tooltip: Some("Dica".to_owned()), ..address("mailto:a@b.example?subject=Oi") };
    assert_eq!(s.set_hyperlink(&spec), Ok(true));
    let bytes = s.save().unwrap();
    let mut t = Session::open_with(bytes, opts(), RandomSource::seeded(7), None).unwrap();
    assert!(links(&t).contains(&link("B2", Some("mailto:a@b.example?subject=Oi"), None)));
    assert_eq!(shown(&mut t, 2, 2), "Clique");
    let xml = t.part_text("xl/worksheets/sheet1.xml").unwrap();
    assert!(xml.contains(r#"<hyperlink ref="B2" r:id="rId2" tooltip="Dica" display="Clique"/>"#), "{xml}");
    assert!(xml.find("</hyperlinks>").unwrap() < xml.find("<pageMargins").unwrap());
}

#[test]
fn a_place_in_the_workbook() {
    let mut s = open();
    s.select_range("A3").unwrap();
    assert_eq!(s.set_hyperlink(&place("Fev!B2")), Ok(true));
    assert!(links(&s).contains(&link("A3", None, Some("Fev!B2"))));
    assert_eq!(shown(&mut s, 1, 3), "Fev!B2");
    s.select_range("A4").unwrap();
    assert_eq!(s.set_hyperlink(&LinkSpec { text: Some("Total".to_owned()), ..place("Total") }), Ok(true));
    assert_eq!(shown(&mut s, 1, 4), "Total");
    // a cell with a value keeps it unless a text is given; a text with an apostrophe stays as given
    s.select_range("A1").unwrap();
    assert_eq!(s.set_hyperlink(&place("'Fev'!A1")), Ok(true));
    assert_eq!(shown(&mut s, 1, 1), "5");
    assert!(links(&s).contains(&link("A1", None, Some("'Fev'!A1"))));
    assert_eq!(s.set_hyperlink(&LinkSpec { text: Some("'Fev'!A1".to_owned()), ..place("Fev!A1") }), Ok(true));
    assert_eq!(shown(&mut s, 1, 1), "'Fev'!A1");
    assert!(s.undo());
    assert_eq!(shown(&mut s, 1, 1), "5");
    // a text that reads as a formula stays text
    s.select_range("A5").unwrap();
    assert_eq!(s.set_hyperlink(&LinkSpec { text: Some("=1+1".to_owned()), ..place("Fev!A1") }), Ok(true));
    assert_eq!(shown(&mut s, 1, 5), "=1+1");
}

#[test]
fn a_range_gets_one_link_and_the_formula_keeps_its_text() {
    let mut s = open();
    s.select_range("A6:B7").unwrap();
    assert_eq!(s.set_hyperlink(&address("https://faixa.example/")), Ok(true));
    assert!(links(&s).contains(&link("A6:B7", Some("https://faixa.example/"), None)));
    assert_eq!(shown(&mut s, 1, 6), "");
    s.select_range("C1").unwrap();
    assert_eq!(s.set_hyperlink(&LinkSpec { text: Some("x".to_owned()), ..address("https://f.example/") }), Ok(true));
    assert_eq!(shown(&mut s, 3, 1), "10");
}

#[test]
fn a_new_link_replaces_the_old_one_and_its_relationship_goes() {
    let mut s = open();
    s.select_range("D1").unwrap();
    assert_eq!(s.set_hyperlink(&address("https://outro.example/")), Ok(true));
    let ls = links(&s);
    assert_eq!(ls.iter().filter(|l| l.r#ref == "D1").count(), 1);
    assert!(ls.contains(&link("D1", Some("https://outro.example/"), None)));
    let rels = s.part_text(JAN_RELS).unwrap();
    assert!(!rels.contains("antigo.example"), "{rels}");
    assert_eq!(shown(&mut s, 4, 1), "Antigo");
    assert!(s.undo());
    assert!(s.part_text(JAN_RELS).unwrap().contains("antigo.example"));
    assert!(links(&s).contains(&link("D1", Some("https://antigo.example/"), None)));
}

#[test]
fn clearing_takes_the_links_off_and_keeps_the_cells() {
    let mut s = open();
    s.select_range("D1:E2").unwrap();
    assert_eq!(s.clear_hyperlinks(), Ok(true));
    assert!(links(&s).is_empty());
    assert!(!s.part_text(JAN_RELS).unwrap().contains("antigo.example"));
    assert_eq!(shown(&mut s, 4, 1), "Antigo");
    let t = Session::open_with(s.save().unwrap(), opts(), RandomSource::seeded(7), None).unwrap();
    assert!(!t.part_text("xl/worksheets/sheet1.xml").unwrap().contains("<hyperlinks"));
    assert!(s.undo());
    assert_eq!(links(&s).len(), 2);
    s.select_range("A1").unwrap();
    assert_eq!(s.clear_hyperlinks(), Ok(false));
}

#[test]
fn refusals() {
    let mut s = open();
    s.select_range("B1").unwrap();
    assert_eq!(s.set_hyperlink(&LinkSpec::default()), Err(LinkRefusal::Address));
    assert_eq!(s.set_hyperlink(&address("   ")), Err(LinkRefusal::Address));
    assert_eq!(
        s.set_hyperlink(&LinkSpec { location: Some("Fev!A1".to_owned()), ..address("https://a.example/") }),
        Err(LinkRefusal::Address)
    );
    assert_eq!(s.set_hyperlink(&address(&"a".repeat(2080))), Err(LinkRefusal::Address));
    assert_eq!(s.set_hyperlink(&place("Mar!A1")), Err(LinkRefusal::Location));
    assert_eq!(s.set_hyperlink(&place("Fev!ZZZZ1")), Err(LinkRefusal::Location));
    assert_eq!(s.set_hyperlink(&place("Nenhum")), Err(LinkRefusal::Location));
    // E1:E2 would be cut
    s.select_range("D1:E1").unwrap();
    assert_eq!(s.set_hyperlink(&address("https://a.example/")), Err(LinkRefusal::Partial));
    assert_eq!(s.clear_hyperlinks(), Err(LinkRefusal::Partial));
    assert_eq!(LinkRefusal::Partial.code(), "partial");
}

#[test]
fn one_cell_of_a_link_edits_and_clears_all_of_it() {
    let mut s = open();
    s.select_range("E2").unwrap();
    let st = s.hyperlink_state();
    assert!(st.has);
    assert_eq!(st.text, None, "the link covers two cells");
    assert_eq!(s.set_hyperlink(&LinkSpec { tooltip: Some("Dica".to_owned()), ..place("Fev!A1") }), Ok(true));
    assert!(links(&s).contains(&link("E1:E2", None, Some("Fev!A1"))));
    s.select_range("E1").unwrap();
    assert_eq!(s.clear_hyperlinks(), Ok(true));
    assert_eq!(links(&s), vec![link("D1", Some("https://antigo.example/"), None)]);
}

#[test]
fn a_whole_column_reaches_past_the_used_cells() {
    let mut s = open();
    s.select_range("E:E").unwrap();
    assert_eq!(s.clear_hyperlinks(), Ok(true));
    s.select_range("G:G").unwrap();
    assert_eq!(s.set_hyperlink(&address("https://g.example/")), Ok(true));
    assert!(links(&s).iter().any(|l| l.r#ref == "G1:G1048576"));
}

#[test]
fn the_text_to_display_stays_as_given_and_the_same_link_changes_nothing() {
    let mut s = open();
    s.select_range("B3").unwrap();
    assert_eq!(s.set_hyperlink(&LinkSpec { text: Some("007".to_owned()), ..address("https://a.example/") }), Ok(true));
    assert_eq!(shown(&mut s, 2, 3), "007");
    s.select_range("B4").unwrap();
    assert_eq!(s.set_hyperlink(&LinkSpec { text: Some("TRUE".to_owned()), ..address("https://a.example/") }), Ok(true));
    assert_eq!(shown(&mut s, 2, 4), "TRUE");
    s.select_range("B5").unwrap();
    assert_eq!(s.set_hyperlink(&LinkSpec { text: Some("12".to_owned()), ..place("Fev!A1") }), Ok(true));
    assert_eq!(shown(&mut s, 2, 5), "12");
    // Edit Hyperlink's OK with nothing changed
    assert_eq!(s.set_hyperlink(&LinkSpec { text: Some("12".to_owned()), ..place("Fev!A1") }), Ok(false));
}
