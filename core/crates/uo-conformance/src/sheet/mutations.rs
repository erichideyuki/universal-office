//! The suite has to see a wrong engine. A wrong engine is played by a document that changed after Excel answered it: each
//! change below has to make a known distance grow or a new one appear, as `cargo conformance` judges it.

use std::sync::Arc;

use uo_testkit::corpus::{Case, Library, load};

use super::Sheet;
use crate::baseline::compare;

/// Group, document, part (`!name`: a record), what to replace (`A…B`: from A to B) and by what.
const CHANGES: &[(&str, &str, &str, &str, &str)] = &[
    // the texts and the parts of a chart
    ("print", "dr-chart-one", "xl/charts/chart1.xml", "One cell", "Two cell"),
    ("print", "dr-chart-one", "xl/charts/chart1.xml", "sz=\"1400\"", "sz=\"1500\""),
    ("print", "dr-chart-one", "xl/charts/chart1.xml", "sz=\"1400\" b=\"0\"", "sz=\"1400\" b=\"1\""),
    ("print", "dr-chart-one", "xl/charts/chart1.xml", "barDir val=\"col\"", "barDir val=\"bar\""),
    ("print", "dr-chart-one", "xl/charts/chart1.xml", "$B$2:$B$7", "$D$2:$D$7"),
    ("print", "dr-chart-one", "xl/charts/chart1.xml", "<c:barChart>…</c:valAx>", ""),
    ("print", "dr-chart-one", "xl/charts/chart1.xml", "<c:legend>…</c:legend>", ""),
    // a cell under the box of a chart, a chart that moved, one that is gone
    ("print", "dr-chart-one", "xl/worksheets/sheet1.xml", ">H18<", ">H19<"),
    ("print", "dr-chart-one", "xl/drawings/drawing1.xml", "<xdr:colOff>0", "<xdr:colOff>9525"),
    ("print", "dr-chart-one", "xl/worksheets/_rels/sheet1.xml.rels", "relationships/drawing", "relationships/none"),
    ("print", "dr-shapes", "xl/drawings/drawing1.xml", "Rect text", "Rest text"),
    ("print", "dr-shapes", "xl/drawings/drawing1.xml", "4472C4", "44C472"),
    // the lines of a drawing: wider, thinner than a known distance, not dashed; of a chart
    ("print", "dr-shapes", "xl/drawings/drawing1.xml", "<a:ln w=\"28575\">", "<a:ln w=\"31750\">"),
    ("print", "dr-shapes", "xl/drawings/drawing1.xml", "<a:prstDash val=\"dash\"/>", ""),
    ("print", "dr-shapes", "xl/drawings/drawing1.xml", "<a:prstDash val=\"dash\"/>", "<a:prstDash val=\"lgDash\"/>"),
    ("print", "dr-chart-line", "xl/charts/chart1.xml", "<a:ln w=\"9525\">", "<a:ln w=\"101600\">"),
    // a picture that is off already: farther, gone
    ("print", "dr-pic-offsets", "xl/drawings/drawing1.xml", "<xdr:colOff>285750<", "<xdr:colOff>381000<"),
    ("print", "dr-crop-rot", "xl/drawings/drawing1.xml", "<xdr:colOff>0<", "<xdr:colOff>95250<"),
    ("print", "dr-crop-rot", "xl/drawings/drawing1.xml", "<xdr:twoCellAnchor…</xdr:twoCellAnchor>", ""),
    // a page further right than it is known to be too high
    ("print", "s-gaps-smoke", "xl/worksheets/sheet1.xml", "left=\"0.7\"", "left=\"0.72\""),
    // appearance
    ("print", "fonts-cal", "xl/styles.xml", "FFFF0000", "FF00FF00"),
    ("print", "fonts-cal", "xl/styles.xml", "<font><b/><sz", "<font><sz"),
    ("print", "fonts-cal", "xl/styles.xml", "<font><i/><sz", "<font><sz"),
    ("print", "fonts-cal", "xl/styles.xml", "FFFFFF00", "FF0000FF"),
    // the left border of this cell is under the frame of the gridlines, in Excel as here: only a wider one is seen
    ("print", "fonts-cal", "xl/styles.xml", "<right style=\"thin\"><color indexed=\"64\"/></right>", "<right/>"),
    ("print", "fonts-cal", "xl/styles.xml", "<left style=\"thin\">", "<left style=\"thick\">"),
    ("print", "gridlines", "xl/worksheets/sheet1.xml", "gridLines=\"1\"", "gridLines=\"0\""),
    ("print", "default", "xl/worksheets/sheet1.xml", "</sheetData>", "</sheetData><printOptions gridLines=\"1\"/>"),
    // a page the printer scaled
    ("print", "letter-land", "xl/worksheets/sheet1.xml", "left=\"0.7\"", "left=\"0.71\""),
    ("print", "land-nopaper", "xl/worksheets/sheet1.xml", "left=\"0.7\"", "left=\"0.71\""),
    ("print", "papers", "xl/worksheets/sheet1.xml", "left=\"0.7\"", "left=\"0.71\""),
    // one more run away, nearer than the farthest that is known
    ("print", "s-showcase", "!print", "\t167.42 Tipos", "\t170 Tipos"),
    // sessions, saved sheets
    ("open", "sh1-other-row", "!steps", "D20\t1\tf:=COUNT(A3:Z3)\tt:1", "D20\t1\tf:=COUNT(A3:Z3)\tt:2"),
    ("open", "sh8-base", "xl/worksheets/sheet1.xml", "ht=\"20\"", "ht=\"21\""),
    ("open", "sh8-base", "!saved", "row 4\n", "row 4\nrow 4\n"),
    ("text", "right-to-left", "!order", "x:229.58", "x:232.58"),
];

fn change(case: &mut Case, part: &str, from: &str, to: &str) {
    let part = case.parts.iter_mut().find(|p| p.name == part).unwrap_or_else(|| panic!("no {part}"));
    let text = std::str::from_utf8(&part.data).unwrap();
    let (a, b) = from.split_once('…').unwrap_or((from, ""));
    let start = text.find(a).unwrap_or_else(|| panic!("no \"{a}\""));
    let end = start + a.len();
    let end = end + text[end..].find(b).unwrap() + b.len();
    part.data = Arc::from(format!("{}{to}{}", &text[..start], &text[end..]).into_bytes());
}

#[test]
fn a_change_after_excels_answer_is_a_distance() {
    if cfg!(debug_assertions) {
        println!("SKIPPED: a debug build takes minutes");
        return;
    }
    let dir = crate::corpus();
    let lib = Library::open(&dir).unwrap();
    let sheet = Sheet::default();
    let mut unseen = Vec::new();
    for group in ["print", "open", "text"] {
        let cases = load(&dir.join(format!("sheet/{group}.uoc")), &lib).unwrap();
        for &(_, name, part, from, to) in CHANGES.iter().filter(|c| c.0 == group) {
            let mut case = cases.iter().find(|c| c.name == name).unwrap_or_else(|| panic!("no {name}")).clone();
            let known = sheet.check(&case).unwrap().off.into_iter().collect();
            change(&mut case, part, from, to);
            if compare(Some(&known), &sheet.check(&case).unwrap()).0.is_empty() {
                unseen.push(format!("{name}: {from} → {to}"));
            }
        }
    }
    assert!(unseen.is_empty(), "not seen:\n{}", unseen.join("\n"));
}
