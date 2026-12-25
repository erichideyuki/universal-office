use super::*;

const NAMESPACES: &str = "xmlns:office=\"o\" xmlns:style=\"s\" xmlns:text=\"t\" xmlns:table=\"tb\" xmlns:draw=\"d\" xmlns:fo=\"f\" xmlns:svg=\"v\" xmlns:xlink=\"x\"";

/// `word/<part>` of the document with these automatic styles, this text and these parts of `styles.xml`.
fn converted(auto: &str, text: &str, styles: &str, part: &str) -> String {
    let content = format!(
        "<office:document-content {NAMESPACES}><office:automatic-styles>{auto}</office:automatic-styles><office:body><office:text>{text}</office:text></office:body></office:document-content>"
    );
    let styles = format!("<office:document-styles {NAMESPACES}>{styles}</office:document-styles>");
    let parts = [("content.xml".to_owned(), content.into_bytes()), ("styles.xml".to_owned(), styles.into_bytes())];
    let pkg = Package::from_parts(parts, &Default::default(), &OpenOptions::default());
    let docx = odt_to_docx(&pkg, &DocxLimits::DEFAULT).unwrap();
    docx.part_text(&format!("word/{part}")).unwrap().unwrap_or_default().into_owned()
}

fn body(auto: &str, text: &str) -> String {
    let x = converted(auto, text, "", "document.xml");
    let (a, b) = (x.find("<w:body>").unwrap() + 8, x.rfind("<w:sectPr>").unwrap());
    x[a..b].to_owned()
}

#[test]
fn white_space_collapses_across_spans() {
    let x = body("", "<text:p>  a <text:span> b</text:span>\n<text:s text:c=\"2\"/>c </text:p>");
    assert_eq!(x, "<w:p><w:pPr></w:pPr><w:r><w:t xml:space=\"preserve\">a b   c</w:t></w:r></w:p>");
}

#[test]
fn only_the_first_paragraph_of_an_item_has_the_mark_and_a_second_list_starts_again() {
    let list = "<text:list text:style-name=\"L\"><text:list-item><text:p>a</text:p><text:p>b</text:p></text:list-item></text:list>";
    let style = "<text:list-style style:name=\"L\"><text:list-level-style-number text:level=\"1\" style:num-format=\"1\" style:num-suffix=\".\"/></text:list-style>";
    let x = body(style, &format!("{list}<text:p>c</text:p>{list}"));
    let nums: Vec<&str> = x.split("<w:numId w:val=\"").skip(1).filter_map(|r| r.split('"').next()).collect();
    assert_eq!(nums, ["1", "0", "2", "0"]);
    let numbering = converted(style, &format!("{list}{list}"), "", "numbering.xml");
    assert!(
        numbering.contains("<w:num w:numId=\"2\"><w:abstractNumId w:val=\"0\"/><w:lvlOverride w:ilvl=\"0\"><w:startOverride w:val=\"1\"/>")
    );
    assert!(numbering.contains("<w:lvlText w:val=\"%1.\"/>"));
}

#[test]
fn merged_cells_have_a_cell_in_every_row() {
    let x = body(
        "",
        "<table:table><table:table-column table:number-columns-repeated=\"3\"/>\
<table:table-row><table:table-cell table:number-rows-spanned=\"2\" table:number-columns-spanned=\"2\"/><table:covered-table-cell/><table:table-cell/></table:table-row>\
<table:table-row><table:covered-table-cell table:number-columns-repeated=\"2\"/><table:table-cell/></table:table-row></table:table>",
    );
    assert_eq!((x.matches("<w:tc>").count(), x.matches("<w:gridSpan w:val=\"2\"/>").count()), (4, 2));
    assert_eq!((x.matches("<w:vMerge w:val=\"restart\"/>").count(), x.matches("<w:vMerge/>").count()), (1, 1));
}

#[test]
fn another_master_page_starts_a_section() {
    let auto = "<style:style style:name=\"P\" style:family=\"paragraph\" style:master-page-name=\"Wide\"/>";
    let layout = |n: &str, w: &str| {
        format!(
            "<style:page-layout style:name=\"{n}\"><style:page-layout-properties fo:page-width=\"{w}\" fo:page-height=\"20cm\"/></style:page-layout>"
        )
    };
    let styles = format!(
        "<office:automatic-styles>{}{}</office:automatic-styles><office:master-styles>\
<style:master-page style:name=\"Standard\" style:page-layout-name=\"a\"><style:header><text:p>H</text:p></style:header></style:master-page>\
<style:master-page style:name=\"Wide\" style:page-layout-name=\"b\"/></office:master-styles>",
        layout("a", "10cm"),
        layout("b", "30cm")
    );
    let x = converted(auto, "<text:p>one</text:p><text:p text:style-name=\"P\">two</text:p>", &styles, "document.xml");
    let sections: Vec<&str> = x.split("<w:sectPr>").skip(1).collect();
    assert_eq!(sections.len(), 2);
    assert!(sections[0].contains("w:w=\"5669\"") && sections[1].contains("w:w=\"17008\""));
    // the second has no header: said, or it would show the first one's
    assert!(sections[1].contains("<w:headerReference w:type=\"default\""));
    assert!(converted(auto, "<text:p>one</text:p>", &styles, "header1.xml").contains(">H</w:t>"));
}

#[test]
fn tracked_changes_are_insertions_and_deletions() {
    let info = "<office:change-info><dc:creator xmlns:dc=\"dc\">Ana</dc:creator><dc:date xmlns:dc=\"dc\">2026-01-15T10:00:00.5</dc:date></office:change-info>";
    let x = body(
        "",
        &format!(
            "<text:tracked-changes><text:changed-region text:id=\"i\"><text:insertion>{info}</text:insertion></text:changed-region>\
<text:changed-region text:id=\"d\"><text:deletion>{info}<text:p>gone</text:p></text:deletion></text:changed-region></text:tracked-changes>\
<text:p>a<text:change-start text:change-id=\"i\"/>new<text:change-end text:change-id=\"i\"/><text:change text:change-id=\"d\"/>z</text:p>"
        ),
    );
    let by = "w:author=\"Ana\" w:date=\"2026-01-15T10:00:00Z\"";
    assert!(x.contains(&format!("{by}><w:r><w:t xml:space=\"preserve\">new</w:t></w:r></w:ins>")), "{x}");
    assert!(x.contains(&format!("{by}><w:r><w:delText xml:space=\"preserve\">gone</w:delText></w:r></w:del>")), "{x}");
}

#[test]
fn nesting_past_the_limit_is_text() {
    let deep = format!("{}<text:p>x</text:p>{}", "<text:list><text:list-item>".repeat(90), "</text:list-item></text:list>".repeat(90));
    assert!(body("", &deep).contains(">x</w:t>"));
    let spans = format!("<text:p>{}y{}</text:p>", "<text:span>".repeat(300), "</text:span>".repeat(300));
    assert!(body("", &spans).contains(">y</w:t>"));
}
