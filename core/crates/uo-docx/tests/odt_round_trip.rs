//! `.docx` → `.odt` → document: what a round trip keeps, and `.odt` files that ask for more than they are.
#![cfg(feature = "odf")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::time::Instant;

#[allow(unused_imports)]
use crate::nested_stories;

use nested_stories::on_nested_stack;
use uo_docx::limits::DocxLimits;
use uo_docx::model::Document;
use uo_docx::odf::write_odt::{OdtOptions, write_odt};
use uo_docx::odf::{odt_to_docx, read_odt};
use uo_docx::read::{ReadOptions, read_document};
use uo_opc::Package;
use uo_opc::package::OpenOptions;

const W: &str = "xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\" \
xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\" \
xmlns:wp=\"http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing\" \
xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" \
xmlns:wps=\"http://schemas.microsoft.com/office/word/2010/wordprocessingShape\"";
const REL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";

fn package(parts: Vec<(&str, String)>) -> Package {
    let parts = parts.into_iter().map(|(n, x)| (n.to_owned(), x.into_bytes()));
    Package::from_parts(parts, &uo_opc::Limits::DEFAULT, &OpenOptions::default())
}

fn docx(body: &str, comments: &str, styles: &str) -> Document {
    let rels = format!(
        "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">\
<Relationship Id=\"c\" Type=\"{REL}comments\" Target=\"comments.xml\"/><Relationship Id=\"s\" Type=\"{REL}styles\" Target=\"styles.xml\"/></Relationships>"
    );
    let pkg = package(vec![
        ("word/document.xml", format!("<w:document {W}><w:body>{body}</w:body></w:document>")),
        ("word/_rels/document.xml.rels", rels),
        ("word/comments.xml", format!("<w:comments {W}>{comments}</w:comments>")),
        ("word/styles.xml", format!("<w:styles {W}>{styles}</w:styles>")),
    ]);
    read_document(&pkg, &ReadOptions::default()).unwrap()
}

fn round(d: &Document) -> Document {
    read_odt(&write_odt(d, &OdtOptions::default()).unwrap(), &DocxLimits::DEFAULT).unwrap()
}

fn p(text: &str) -> String {
    format!("<w:p><w:r><w:t xml:space=\"preserve\">{text}</w:t></w:r></w:p>")
}

fn sect(width: u32, more: &str) -> String {
    format!("<w:sectPr>{more}<w:pgSz w:w=\"{width}\" w:h=\"12000\"/></w:sectPr>")
}

fn widths(d: &Document) -> Vec<f64> {
    d.sections.iter().map(|s| s.sect_pr.page_width_twips.to_number()).collect()
}

#[test]
fn a_section_that_starts_with_a_table_is_kept() {
    let table = format!("<w:tbl><w:tblGrid><w:gridCol w:w=\"2000\"/></w:tblGrid><w:tr><w:tc>{}</w:tc></w:tr></w:tbl>", p("cell"));
    let first = format!("<w:p><w:pPr>{}</w:pPr><w:r><w:t>one</w:t></w:r></w:p>", sect(10_000, ""));
    let start = "<w:pgNumType w:start=\"7\"/>";
    let d = docx(&format!("{first}{table}{}<w:sectPr><w:pgSz w:w=\"14000\" w:h=\"12000\"/>{start}</w:sectPr>", p("two")), "", "");
    let back = round(&d);
    assert_eq!(widths(&back), [10_000.0, 14_000.0]);
    assert_eq!(back.sections[1].sect_pr.pg_num_start.unwrap().to_number(), 7.0);
}

#[test]
fn the_page_of_a_section_is_of_its_first_paragraph_not_of_the_text_box_in_it() {
    let shape = "<w:r><w:drawing><wp:inline><wp:extent cx=\"900000\" cy=\"900000\"/><wp:docPr id=\"1\" name=\"b\"/><a:graphic><a:graphicData uri=\"http://schemas.microsoft.com/office/word/2010/wordprocessingShape\">\
<wps:wsp><wps:cNvSpPr txBox=\"1\"/><wps:spPr><a:prstGeom prst=\"rect\"/></wps:spPr><wps:txbx><w:txbxContent><w:p><w:r><w:t>boxed</w:t></w:r></w:p></w:txbxContent></wps:txbx><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>";
    let first = format!("<w:p><w:pPr>{}</w:pPr><w:r><w:t>one</w:t></w:r></w:p>", sect(10_000, ""));
    let back = round(&docx(&format!("{first}<w:p>{shape}<w:r><w:t>two</w:t></w:r></w:p>{}", sect(14_000, "")), "", ""));
    assert_eq!(widths(&back), [10_000.0, 14_000.0]);
}

#[test]
fn a_comment_stays_on_its_text() {
    let body = "<w:p><w:r><w:t xml:space=\"preserve\">before </w:t></w:r><w:commentRangeStart w:id=\"3\"/><w:r><w:t>on it</w:t></w:r></w:p>\
<w:p><w:r><w:t>and here</w:t></w:r><w:commentRangeEnd w:id=\"3\"/><w:r><w:commentReference w:id=\"3\"/></w:r><w:r><w:t xml:space=\"preserve\"> after</w:t></w:r></w:p>";
    let comment = format!("<w:comment w:id=\"3\" w:author=\"Ana\">{}</w:comment>", p("why?"));
    let on = |d: &Document| -> Vec<String> {
        let runs = d.body.paras.iter().flat_map(|p| p.runs.iter());
        runs.filter(|r| r.props.comment_ids.as_ref().is_some_and(|c| !c.is_empty())).map(|r| r.text.to_string_lossy()).collect()
    };
    let d = docx(body, &comment, "");
    assert_eq!(on(&d), ["on it", "and here"]);
    let back = round(&d);
    assert_eq!(on(&back), ["on it", "and here"]);
    assert_eq!((back.comments.len(), back.comments[0].author.as_deref()), (1, Some("Ana")));
}

#[test]
fn many_styles_with_one_name_are_told_apart_in_linear_time() {
    let styles: String =
        (0..20_000).map(|i| format!("<w:style w:type=\"paragraph\" w:styleId=\"s{i}\"><w:name w:val=\"Same\"/></w:style>")).collect();
    let t = Instant::now();
    let back = round(&docx(&p("x"), "", &styles));
    assert!(back.formatting.styles.styles.iter().count() >= 20_000);
    assert!(t.elapsed().as_secs() < 20, "{:?}", t.elapsed());
}

// ───────────────────────── hostile .odt files ─────────────────────────

const N: &str = "xmlns:office=\"o\" xmlns:style=\"s\" xmlns:text=\"t\" xmlns:table=\"tb\" xmlns:draw=\"d\" xmlns:fo=\"f\" xmlns:svg=\"v\" xmlns:dc=\"dc\"";

fn odt(auto: &str, text: &str) -> Package {
    let x = format!(
        "<office:document-content {N}><office:automatic-styles>{auto}</office:automatic-styles><office:body><office:text>{text}</office:text></office:body></office:document-content>"
    );
    package(vec![("content.xml", x)])
}

/// `word/document.xml` of the converted file.
fn converted(pkg: &Package) -> String {
    odt_to_docx(pkg, &DocxLimits::DEFAULT).unwrap().part_text("word/document.xml").unwrap().unwrap().into_owned()
}

#[test]
fn repetitions_do_not_multiply_without_end() {
    const MOST: usize = 100 << 20;
    // tables of 512 × 1,024 cells, each in every cell of another
    let mut x = "<text:p>x</text:p>".to_owned();
    for _ in 0..6 {
        x = format!(
            "<table:table><table:table-column table:number-columns-repeated=\"512\"/><table:table-row table:number-rows-repeated=\"1024\">\
<table:table-cell table:number-columns-repeated=\"512\">{x}</table:table-cell></table:table-row></table:table>"
        );
    }
    assert!(converted(&odt("", &x)).len() < MOST);
    // spaces
    let spaces = format!("<text:p>{}</text:p>", "<text:s text:c=\"4096\"/>".repeat(60_000));
    assert!(converted(&odt("", &spaces)).len() < MOST);
    // merged cells over rows without cells
    let cell = "<table:table-cell table:number-rows-spanned=\"65535\"/>".repeat(512);
    let rows = "<table:table-row/>".repeat(20_000);
    assert!(converted(&odt("", &format!("<table:table><table:table-row>{cell}</table:table-row>{rows}</table:table>"))).len() < MOST);
    // columns
    let t = "<table:table><table:table-column table:number-columns-repeated=\"512\"/></table:table>".repeat(20_000);
    assert!(converted(&odt("", &t)).len() < MOST);
    // a long font name in a style many spans have
    let name = "n".repeat(1 << 20);
    let auto =
        format!("<style:style style:name=\"T\" style:family=\"text\"><style:text-properties style:font-name=\"{name}\"/></style:style>");
    let spans = "<text:span text:style-name=\"T\">a</text:span><text:span>b</text:span>".repeat(2_000);
    assert!(converted(&odt(&auto, &format!("<text:p>{spans}</text:p>"))).len() < MOST);
}

#[test]
fn a_legitimate_repetition_is_whole() {
    let x = "<table:table><table:table-column table:number-columns-repeated=\"3\"/><table:table-row table:number-rows-repeated=\"4\">\
<table:table-cell table:number-columns-repeated=\"3\"><text:p>c</text:p></table:table-cell></table:table-row></table:table>";
    assert_eq!(converted(&odt("", x)).matches(">c</w:t>").count(), 12);
}

#[test]
fn a_damaged_date_does_not_lose_the_document() {
    for date in ["aaaaaaaaaaaaaaaaa&amp;b", "2026-01-15", "", "2026-01-15T10:00:00Z"] {
        let info = format!("<office:change-info><dc:creator>A</dc:creator><dc:date>{date}</dc:date></office:change-info>");
        let x = format!(
            "<text:tracked-changes><text:changed-region text:id=\"d\"><text:deletion>{info}<text:p>go<text:s text:c=\"2\"/>n<text:tab/>e</text:p></text:deletion></text:changed-region></text:tracked-changes>\
<text:p>a<text:change text:change-id=\"d\"/><office:annotation><dc:date>{date}</dc:date><text:p>note</text:p></office:annotation></text:p>"
        );
        let pkg = odt_to_docx(&odt("", &x), &DocxLimits::DEFAULT).unwrap();
        let d = read_document(&pkg, &ReadOptions::default()).unwrap();
        assert_eq!(d.comments.len(), 1, "{date}");
        let x = pkg.part_text("word/document.xml").unwrap().unwrap().into_owned();
        assert_eq!(x.contains("w:date="), date.len() == 20, "{date}");
        assert!(x.contains(">go  n</w:delText><w:tab/><w:delText xml:space=\"preserve\">e<"), "{x}");
    }
}

#[test]
fn a_note_in_a_note_is_its_text() {
    let note =
        |x: &str| format!("<text:note text:note-class=\"footnote\"><text:note-body><text:p>{x}</text:p></text:note-body></text:note>");
    let pkg =
        odt_to_docx(&odt("", &format!("<text:p>a{}</text:p>", note(&format!("outer {}", note("inner"))))), &DocxLimits::DEFAULT).unwrap();
    let x = pkg.part_text("word/footnotes.xml").unwrap().unwrap().into_owned();
    assert!(x.contains(">outer inner</w:t>"), "{x}");
}

#[test]
fn deep_content_is_read_within_the_stack() {
    // the parser stops at 1,000 levels: spans in boxes, tables in tables, lists
    let spans = |x: &str| format!("{}{x}{}", "<text:span>".repeat(60), "</text:span>".repeat(60));
    let mut boxes = "end".to_owned();
    for _ in 0..15 {
        boxes = spans(&format!("<draw:frame><draw:text-box><text:p>{boxes}</text:p></draw:text-box></draw:frame>"));
    }
    let boxes = format!("<text:p>{boxes}</text:p>");
    let (open, close) = ("<table:table><table:table-row><table:table-cell>", "</table:table-cell></table:table-row></table:table>");
    let tables = format!("{}<text:p>end</text:p>{}", open.repeat(300), close.repeat(300));
    let lists = format!("{}<text:p>end</text:p>{}", "<text:list><text:list-item>".repeat(480), "</text:list-item></text:list>".repeat(480));
    for x in [boxes, tables, lists] {
        let found = on_nested_stack(move || converted(&odt("", &x)).contains("end"));
        assert!(found);
    }
}
