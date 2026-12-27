//! Workbooks whose parts carry a namespace prefix (`<x:worksheet>`, `<x:sheetData>`), as the Open XML SDK writes them:
//! every command that edits the package gives the file it gives for the same workbook without the prefix.
//!
//! Run: `cargo test -p uo-xlsx --features edit,facet --test edit_prefixed`. With `UO_PREFIXED_OUT=<folder>` the saved
//! files are left there (to open them in Excel: `tools/excel-open-check.ps1`).
#![cfg(all(feature = "edit", feature = "facet"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::collections::BTreeMap;

use uo_calc::{Clock, RandomSource};
use uo_opc::package::{CaseFold, OpenOptions, SaveOptions};
use uo_opc::{Limits, Package};
use uo_xlsx::save::FontChange;
use uo_xlsx::session::{
    BorderKind, ClearKind, DEFAULT_ALLOW, LinkSpec, MergeKind, NumFmtArg, Session, SessionOpts, SortKey, ValidationRule,
};

const HEAD: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>"#;
const M: &str = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const CT: &str = "application/vnd.openxmlformats-officedocument.spreadsheetml";

/// The parts of the workbook, as Excel writes them.
fn parts() -> Vec<(&'static str, String)> {
    let ns = format!(r#"xmlns="{M}" xmlns:r="{REL}""#);
    let over = |p: &str, t: &str| format!(r#"<Override PartName="/xl/{p}.xml" ContentType="{CT}.{t}+xml"/>"#);
    let rel = |id: u32, t: &str, to: &str| format!(r#"<Relationship Id="rId{id}" Type="{REL}/{t}" Target="{to}"/>"#);
    let rels = |s: String| {
        format!(r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{s}</Relationships>"#)
    };
    let types = [
        over("workbook", "sheet.main"),
        over("worksheets/sheet1", "worksheet"),
        over("worksheets/sheet2", "worksheet"),
        over("worksheets/sheet3", "worksheet"),
        over("styles", "styles"),
        over("sharedStrings", "sharedStrings"),
        over("metadata", "sheetMetadata"),
        over("calcChain", "calcChain"),
        over("tables/table1", "table"),
    ]
    .concat();
    let xda = "http://schemas.microsoft.com/office/spreadsheetml/2017/dynamicarray";
    vec![
        (
            "[Content_Types].xml",
            format!(
                r#"{HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>{types}</Types>"#
            ),
        ),
        ("_rels/.rels", rels(rel(1, "officeDocument", "xl/workbook.xml"))),
        (
            "xl/workbook.xml",
            format!(
                r#"{HEAD}<workbook {ns}><workbookPr/><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="Notas" sheetId="1" r:id="rId1"/><sheet name="Resumo" sheetId="2" r:id="rId2"/><sheet name="Vazia" sheetId="3" r:id="rId3"/></sheets><definedNames><definedName name="Local" localSheetId="1">Resumo!$A$1</definedName><definedName name="Media">Notas!$B$2:$B$4</definedName></definedNames><calcPr calcId="191029"/></workbook>"#
            ),
        ),
        (
            "xl/_rels/workbook.xml.rels",
            rels(
                [
                    rel(1, "worksheet", "worksheets/sheet1.xml"),
                    rel(2, "worksheet", "worksheets/sheet2.xml"),
                    rel(3, "worksheet", "worksheets/sheet3.xml"),
                    rel(4, "styles", "styles.xml"),
                    rel(5, "sharedStrings", "sharedStrings.xml"),
                    rel(6, "sheetMetadata", "metadata.xml"),
                    rel(7, "calcChain", "calcChain.xml"),
                ]
                .concat(),
            ),
        ),
        (
            "xl/worksheets/sheet1.xml",
            format!(
                r##"{HEAD}<worksheet {ns}><sheetPr><tabColor rgb="FF00B050"/></sheetPr><dimension ref="A1:C6"/><sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="1" width="20" customWidth="1"/></cols><sheetData><row r="1" ht="20" customHeight="1"><c r="A1" s="1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Bia</t></is></c><c r="B2"><v>7.5</v></c><c r="C2"><f>B2*2</f><v>15</v></c></row><row r="3"><c r="A3" t="inlineStr"><is><t xml:space="preserve"> Ana &amp; Eva</t></is></c><c r="B3"><v>9</v></c><c r="C3" t="str"><f>A3&amp;"x"</f><v xml:space="preserve"> Ana &amp; Evax</v></c></row><row r="4"><c r="A4" t="b"><v>1</v></c><c r="B4"><v>4</v></c></row><row r="6"><c r="A6" t="s"><v>2</v></c><c r="B6"><f>SUM(Media)</f><v>20.5</v></c></row></sheetData><mergeCells count="1"><mergeCell ref="D1:E1"/></mergeCells><conditionalFormatting sqref="B2:B4"><cfRule type="expression" dxfId="0" priority="1"><formula>$B2&gt;5</formula></cfRule></conditionalFormatting><dataValidations count="1"><dataValidation type="list" allowBlank="1" sqref="G1"><formula1>"a,b"</formula1></dataValidation></dataValidations><hyperlinks><hyperlink ref="A6" location="Resumo!A1" display="r"/></hyperlinks><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><extLst><ext xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main" uri="{{CCE6A557-97BC-4b89-ADB6-D9C93CAAB3DF}}"><x14:dataValidations xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main" count="1"><x14:dataValidation type="list" allowBlank="1"><x14:formula1><xm:f>Resumo!$A$1:$A$2</xm:f></x14:formula1><xm:sqref>H1</xm:sqref></x14:dataValidation></x14:dataValidations></ext></extLst></worksheet>"##
            ),
        ),
        (
            "xl/worksheets/sheet2.xml",
            format!(
                r#"{HEAD}<worksheet {ns}><dimension ref="A1:E3"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><sheetData><row r="1"><c r="A1"><f>Notas!B2+1</f><v>8.5</v></c><c r="C1" t="inlineStr"><is><t>Qtd</t></is></c><c r="E1" cm="1"><f t="array" ref="E1:E2">_xlfn.SEQUENCE(2)</f><v>1</v></c></row><row r="2"><c r="A2"><v>2</v></c><c r="C2"><v>5</v></c><c r="E2"><v>2</v></c></row><row r="3"><c r="C3"><v>7</v></c></row></sheetData><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><tableParts count="1"><tablePart r:id="rId1"/></tableParts></worksheet>"#
            ),
        ),
        ("xl/worksheets/_rels/sheet2.xml.rels", rels(rel(1, "table", "../tables/table1.xml"))),
        ("xl/worksheets/sheet3.xml", format!(r#"{HEAD}<worksheet {ns}><sheetData/></worksheet>"#)),
        (
            "xl/styles.xml",
            format!(
                r#"{HEAD}<styleSheet xmlns="{M}"><fonts count="2"><font><sz val="11"/><name val="Arial"/><family val="2"/></font><font><b/><sz val="11"/><name val="Arial"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="1"><dxf><font><b/></font></dxf></dxfs></styleSheet>"#
            ),
        ),
        (
            "xl/sharedStrings.xml",
            format!(
                r#"{HEAD}<sst xmlns="{M}" count="3" uniqueCount="3"><si><t>Aluno</t></si><si><r><rPr><b/><sz val="11"/><rFont val="Arial"/></rPr><t>No</t></r><r><t>ta</t></r></si><si><t>Soma</t></si></sst>"#
            ),
        ),
        (
            "xl/metadata.xml",
            format!(
                r#"{HEAD}<metadata xmlns="{M}" xmlns:xda="{xda}"><metadataTypes count="1"><metadataType name="XLDAPR" minSupportedVersion="120000" copy="1" pasteAll="1" pasteValues="1" merge="1" splitFirst="1" rowColShift="1" clearFormats="1" clearComments="1" assign="1" coerce="1" cellMeta="1"/></metadataTypes><futureMetadata name="XLDAPR" count="1"><bk><extLst><ext uri="{{bdbb8cdc-fa1e-496e-a857-3c3f30c029c3}}"><xda:dynamicArrayProperties fDynamic="1" fCollapsed="0"/></ext></extLst></bk></futureMetadata><cellMetadata count="1"><bk><rc t="1" v="0"/></bk></cellMetadata></metadata>"#
            ),
        ),
        ("xl/calcChain.xml", format!(r#"{HEAD}<calcChain xmlns="{M}"><c r="C2" i="1"/><c r="A1" i="2"/></calcChain>"#)),
        (
            "xl/tables/table1.xml",
            format!(
                r#"{HEAD}<table xmlns="{M}" id="1" name="Vendas" displayName="Vendas" ref="C1:C3" totalsRowShown="0"><autoFilter ref="C1:C3"/><tableColumns count="1"><tableColumn id="1" name="Qtd"/></tableColumns></table>"#
            ),
        ),
    ]
}

/// The part as the Open XML SDK writes it: the elements of its main namespace with the prefix `x`.
fn prefixed(xml: &str) -> String {
    let main = format!(r#" xmlns="{M}""#);
    if !xml.contains(&main) {
        return xml.to_owned();
    }
    let xml = xml.replace(&main, &format!(r#" xmlns:x="{M}""#));
    let mut out = String::new();
    for (i, piece) in xml.split('<').enumerate() {
        if i > 0 {
            out.push('<');
        }
        let (slash, body) = piece.strip_prefix('/').map_or(("", piece), |b| ("/", b));
        let name = &body[..body.find([' ', '/', '>']).unwrap_or(body.len())];
        out.push_str(slash);
        if i > 0 && !name.starts_with('?') && !name.contains(':') {
            out.push_str("x:");
        }
        out.push_str(body);
    }
    out
}

fn zip(parts: Vec<(&'static str, String)>) -> Vec<u8> {
    let o = OpenOptions { case_fold: CaseFold::Ascii, ..OpenOptions::default() };
    let parts: Vec<(String, Vec<u8>)> = parts.into_iter().map(|(n, t)| (n.to_owned(), t.into_bytes())).collect();
    Package::from_parts(parts, &Limits::DEFAULT, &o).save(&SaveOptions::default()).unwrap()
}

fn plain_book() -> Vec<u8> {
    zip(parts())
}

fn prefixed_book() -> Vec<u8> {
    zip(parts().into_iter().map(|(n, t)| (n, prefixed(&t))).collect())
}

fn open(bytes: Vec<u8>) -> Session {
    let opts = SessionOpts { locale: "en-US".to_owned(), clock: Clock { now_serial: 45672.5 }, year: 2025.0, ..SessionOpts::default() };
    Session::open_with(bytes, opts, RandomSource::seeded(7), None).unwrap()
}

fn texts(bytes: &[u8]) -> BTreeMap<String, String> {
    let pkg = Package::open(bytes, &Limits::NATIVE, &OpenOptions::default()).unwrap();
    let names: Vec<String> = pkg.part_names().map(str::to_owned).collect();
    names.into_iter().map(|n| (n.clone(), pkg.part_text(&n).unwrap().unwrap().into_owned())).collect()
}

/// A part of one of the two forms, never of a mixture: an element without a prefix under a root with one has no
/// namespace, and Excel refuses the file.
fn one_form(name: &str, xml: &str) {
    let root = xml.split('<').find(|p| !p.is_empty() && !p.starts_with(['?', '!'])).unwrap();
    let elements = || xml.split('<').skip(1).filter(|p| !p.starts_with(['?', '!', '/']));
    let bare = |p: &&str| !p[..p.find([' ', '/', '>']).unwrap()].contains(':');
    if root.starts_with("x:") {
        assert_eq!(elements().find(bare), None, "{name}: {xml}");
    } else {
        assert!(!elements().any(|p| p.starts_with("x:")), "{name}: {xml}");
        assert!(root.contains(" xmlns=\""), "{name}: {xml}");
    }
}

/// The text without the prefix and without the declarations of the main namespace.
fn same_form(xml: &str) -> String {
    xml.replace("<x:", "<").replace("</x:", "</").replace(&format!(r#" xmlns:x="{M}""#), "").replace(&format!(r#" xmlns="{M}""#), "")
}

fn utf16(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

fn type_in(s: &mut Session, sheet: usize, cell: &str, text: &str) {
    s.select_sheet(sheet);
    s.select_range(cell).unwrap();
    s.set_active_cell_text(&utf16(text));
}

type Command = (&'static str, fn(&mut Session));

/// The commands, each on a new session.
const COMMANDS: &[Command] = &[
    ("type", |s| type_in(s, 0, "A5", "Caio")),
    ("type-other-sheet", |s| type_in(s, 1, "B2", "=A2*3")),
    ("type-empty-sheet", |s| type_in(s, 2, "B2", "1")),
    ("dynamic-array", |s| type_in(s, 2, "A1", "=SEQUENCE(3)")),
    ("format", |s| {
        s.select_range("A2:B3").unwrap();
        s.set_font(FontChange { bold: Some(true), size: Some(14.0), ..FontChange::default() });
        s.set_number_format(&NumFmtArg::Code("0.000".to_owned()));
        s.set_borders(BorderKind::All, "#FF0000");
    }),
    ("cell-protection", |s| {
        s.select_range("A1:A2").unwrap();
        s.set_cell_protection(Some(false), Some(true)).unwrap();
    }),
    ("clear", |s| {
        s.select_range("A1:C3").unwrap();
        s.clear(ClearKind::All);
    }),
    ("merge", |s| {
        s.select_range("A5:B5").unwrap();
        s.merge(MergeKind::Center);
    }),
    ("unmerge", |s| {
        s.select_range("D1:E1").unwrap();
        s.unmerge();
    }),
    ("merge-first", |s| {
        s.select_sheet(2);
        s.select_range("A1:B1").unwrap();
        s.merge(MergeKind::Cells);
    }),
    ("widths", |s| {
        s.set_column_width(30.0, Some(vec![2, 3]));
        s.set_row_height(33.0, Some(vec![3]));
    }),
    ("width-first", |s| {
        s.select_sheet(2);
        s.set_column_width(30.0, Some(vec![2]));
    }),
    ("view", |s| {
        s.freeze_panes(Some(1.0), Some(2.0));
        s.set_show_gridlines(false);
    }),
    ("view-first", |s| {
        s.select_sheet(2);
        s.freeze_panes(Some(1.0), None);
        s.set_show_gridlines(false);
    }),
    ("insert-rows", |s| {
        s.select_range("A2:A3").unwrap();
        s.insert_lines(false).unwrap();
    }),
    ("delete-column", |s| {
        s.select_range("A1").unwrap();
        s.delete_lines(true).unwrap();
    }),
    ("sort", |s| {
        s.select_range("A2:B3").unwrap();
        s.sort(None, &[SortKey { col: 1, descending: false }], false).unwrap();
    }),
    ("filter", |s| {
        s.select_range("A1:B4").unwrap();
        s.toggle_auto_filter().unwrap();
        s.set_column_filter(2, Some(&["9".to_owned()]), false).unwrap();
    }),
    ("link", |s| {
        s.select_range("B4").unwrap();
        s.set_hyperlink(&LinkSpec { target: Some("https://example.com/?a=1&b=2".to_owned()), ..LinkSpec::default() }).unwrap();
    }),
    ("link-first", |s| {
        s.select_sheet(2);
        s.select_range("B4").unwrap();
        s.set_hyperlink(&LinkSpec { location: Some("Notas!A1".to_owned()), ..LinkSpec::default() }).unwrap();
    }),
    ("clear-link", |s| {
        s.select_range("A6").unwrap();
        s.clear_hyperlinks().unwrap();
    }),
    ("validation", |s| {
        s.select_range("B2:B4").unwrap();
        s.set_validation(&ValidationRule {
            kind: "whole".to_owned(),
            operator: "between".to_owned(),
            source1: "0".to_owned(),
            source2: "10".to_owned(),
            show_error: true,
            error_style: "stop".to_owned(),
            ..ValidationRule::default()
        })
        .unwrap();
    }),
    ("clear-validation", |s| {
        s.select_range("G1").unwrap();
        s.clear_validation().unwrap();
    }),
    ("page-setup", |s| {
        let mut p = s.page_setup().unwrap();
        p.landscape = true;
        s.set_page_setup(&p).unwrap();
    }),
    ("protect", |s| {
        s.protect_sheet("abc", &DEFAULT_ALLOW, Some([7; 16])).unwrap();
    }),
    ("name", |s| {
        s.set_defined_name(None, "Novo", None, "=Notas!$A$1").unwrap();
    }),
    ("rename-name", |s| {
        s.set_defined_name(Some(("Media", None)), "Notas_B", None, "=Notas!$B$2:$B$4").unwrap();
    }),
    ("delete-names", |s| {
        s.delete_defined_names(&[("Local".to_owned(), Some(1))]).unwrap();
    }),
    ("add-sheet", |s| {
        s.add_sheet(Some("Nova")).unwrap();
        type_in(s, 3, "A1", "=Notas!B2");
    }),
    ("rename-sheet", |s| s.rename_sheet(0, "Notas 2026").unwrap()),
    ("delete-sheet", |s| s.delete_sheet(1).unwrap()),
    ("move-sheet", |s| s.move_sheet(0, 2).unwrap()),
    ("hide-sheet", |s| s.set_sheet_hidden(0, true).unwrap()),
    ("tab-color", |s| s.set_tab_color(1, Some("#FF0000")).unwrap()),
    ("tab-color-off", |s| s.set_tab_color(0, None).unwrap()),
    ("undone", |s| {
        s.select_range("A2").unwrap();
        s.insert_lines(false).unwrap();
        s.select_range("A5:B5").unwrap();
        s.merge(MergeKind::Cells);
        while s.undo() {}
        s.redo();
    }),
];

#[test]
fn every_command_gives_the_file_of_the_form_without_prefix() {
    let out = std::env::var_os("UO_PREFIXED_OUT").map(std::path::PathBuf::from);
    for (name, command) in COMMANDS {
        let run = |bytes: Vec<u8>| -> (Vec<u8>, Vec<u8>) {
            let mut s = open(bytes);
            command(&mut s);
            let first = s.save().unwrap_or_else(|e| panic!("{name}: {e:?}"));
            // a second edit and save on the same session
            type_in(&mut s, 0, "J9", "fim");
            (first, s.save().unwrap_or_else(|e| panic!("{name}, again: {e:?}")))
        };
        let (plain, plain2) = run(plain_book());
        let (pre, pre2) = run(prefixed_book());
        for (a, b) in [(&plain, &pre), (&plain2, &pre2)] {
            let (a, b) = (texts(a), texts(b));
            assert_eq!(a.keys().collect::<Vec<_>>(), b.keys().collect::<Vec<_>>(), "{name}");
            for (part, x) in &b {
                one_form(part, x);
                assert_eq!(same_form(&a[part]), same_form(x), "{name}: {part}");
            }
        }
        if let Some(dir) = &out {
            std::fs::write(dir.join(format!("{name}.xlsx")), &pre2).unwrap();
        }
        // and the file opens and saves again
        let mut back = open(pre2);
        type_in(&mut back, 0, "J10", "2");
        back.save().unwrap_or_else(|e| panic!("{name}, reopened: {e:?}"));
    }
}

#[test]
fn an_untouched_workbook_keeps_its_bytes() {
    let bytes = prefixed_book();
    let mut s = open(bytes.clone());
    let (a, b) = (texts(&bytes), texts(&s.save().unwrap()));
    for (part, x) in &a {
        assert_eq!(Some(x), b.get(part), "{part}");
    }
    // one sheet edited: the others are copied with their prefix
    type_in(&mut s, 0, "A5", "1");
    let (before, after) = (texts(&bytes), texts(&s.save().unwrap()));
    for part in ["xl/worksheets/sheet2.xml", "xl/worksheets/sheet3.xml", "xl/styles.xml", "xl/sharedStrings.xml", "xl/tables/table1.xml"] {
        assert_eq!(before[part], after[part], "{part}");
    }
    assert!(after["xl/worksheets/sheet1.xml"].contains("<sheetData><row r=\"1\""));
}

/// The part `name` of the prefixed workbook changed by `f`.
fn with_part(name: &str, f: impl Fn(&str) -> String) -> Vec<u8> {
    zip(parts()
        .into_iter()
        .map(|(n, t)| {
            let t = prefixed(&t);
            (n, if n == name { f(&t) } else { t })
        })
        .collect())
}

#[test]
fn a_new_sheet_declares_the_prefix_the_root_does_not() {
    // the SDK writes `xmlns:r` on each `<x:sheet>` when the root was made without it
    let r = format!(r#" xmlns:r="{REL}""#);
    let bytes = with_part("xl/workbook.xml", |x| x.replace(&r, "").replace("<x:sheet ", &format!("<x:sheet{r} ")));
    let mut s = open(bytes);
    s.add_sheet(Some("Nova")).unwrap();
    s.move_sheet(3, 0).unwrap();
    type_in(&mut s, 0, "A1", "=Notas!B2");
    let saved = s.save().unwrap();
    let wb = &texts(&saved)["xl/workbook.xml"];
    assert!(wb.contains(&format!(r#"<sheet name="Nova" sheetId="4"{r} r:id="rId8"/>"#)), "{wb}");
    assert_eq!(wb.matches(&r).count(), 4, "{wb}");
    if let Some(dir) = std::env::var_os("UO_PREFIXED_OUT") {
        std::fs::write(std::path::Path::new(&dir).join("r-on-sheets.xlsx"), &saved).unwrap();
    }
}

#[test]
fn links_in_prefixed_relationships() {
    let rels = "xl/worksheets/_rels/sheet2.xml.rels";
    let ns = "http://schemas.openxmlformats.org/package/2006/relationships";
    let bytes = with_part(rels, |x| {
        x.replace(&format!(r#" xmlns="{ns}""#), &format!(r#" xmlns:p="{ns}""#))
            .replace("<Relationship", "<p:Relationship")
            .replace("</Relationship", "</p:Relationship")
    });
    let raw = texts(&bytes)[rels].clone();
    assert!(raw.contains("<p:Relationship Id="), "{raw}");
    let mut s = open(bytes);
    s.select_sheet(1);
    s.select_range("A2").unwrap();
    s.set_hyperlink(&LinkSpec { target: Some("https://example.com/".to_owned()), ..LinkSpec::default() }).unwrap();
    let saved = texts(&s.save().unwrap());
    // `rId1` is the table's
    assert!(saved["xl/worksheets/sheet2.xml"].contains(r#"<hyperlink ref="A2" r:id="rId2""#));
    assert!(saved[rels].contains(r#"<Relationship Id="rId2""#) && saved[rels].contains(r#"<Relationship Id="rId1""#), "{}", saved[rels]);
    s.clear_hyperlinks().unwrap();
    assert!(!texts(&s.save().unwrap())[rels].contains("rId2"));
    while s.undo() {}
    assert_eq!(texts(&s.save().unwrap())[rels], raw);
}
