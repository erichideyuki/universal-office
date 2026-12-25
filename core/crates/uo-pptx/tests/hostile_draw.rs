//! Slides whose outlines, gradients, lines of text and charts are far larger than any real one: the emission takes the time
//! and the memory of what the file has (each of these took minutes, gigabytes, or never ended).
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::path::Path;
use std::time::{Duration, Instant};

use uo_dml_render::emit::{Emission, EmitCaches};
use uo_dml_render::text::MeasureTable;
use uo_pptx::{Deck, EmitFail, Limits, View, emit_slide};
use uo_render::slides::SlidesResources;

#[path = "support/stub_measure.rs"]
mod stub;

/// Far over what each takes (a second or two), far under what the square of its size takes.
const LIMIT: Duration = Duration::from_secs(if cfg!(debug_assertions) { 120 } else { 15 });

fn deck(sample: &str) -> Deck {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../slides/samples").join(sample);
    Deck::open(&std::fs::read(path).unwrap(), Limits::default()).unwrap()
}

/// The first slide with `shape` alone on it, emitted; and the most memory it took, MB.
fn emitted(shape: &str) -> (Emission, i64) {
    let mut d = deck("reference.pptx");
    let part = d.presentation().unwrap().slides[0].target.clone().unwrap();
    let xml = format!(
        r#"<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>{shape}</p:spTree></p:cSld></p:sld>"#
    );
    d.set_part(&part, xml.into_bytes().into());
    emit(&mut d, 0)
}

fn emit(d: &mut Deck, slide: u32) -> (Emission, i64) {
    let start = Instant::now();
    uo_alloc::reset_peak();
    let live = uo_alloc::thread_stats().live;
    let mut table = MeasureTable::default();
    let (mut res, mut caches) = (SlidesResources::new(), EmitCaches::default());
    for _ in 0..64 {
        match emit_slide(d, slide, View { scale: 1.0 / 9525.0, ox: 0.0, oy: 0.0 }, &table, &mut res, &mut caches) {
            Ok(e) => {
                assert!(start.elapsed() < LIMIT, "{:?}", start.elapsed());
                return (e, (uo_alloc::thread_stats().peak - live) >> 20);
            }
            Err(EmitFail::Need(n)) => stub::answer(d, &mut table, &n.0),
            Err(EmitFail::Deck(e)) => panic!("{e}"),
        }
    }
    panic!("the measures never end")
}

fn shape(x: &str, geom: &str, props: &str, text: &str) -> String {
    format!(
        r#"<p:sp><p:nvSpPr><p:cNvPr id="2" name="s"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="{x}" y="0"/><a:ext cx="8000000" cy="4000000"/></a:xfrm>{geom}{props}</p:spPr>{text}</p:sp>"#
    )
}

const RECT: &str = r#"<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>"#;

fn text(body: &str, run: &str, letters: &str) -> String {
    format!(
        r#"<p:txBody><a:bodyPr{body}/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1800"{run}/><a:t>{letters}</a:t></a:r></a:p></p:txBody>"#
    )
}

/// A path of `n` segments, each written by `seg`.
fn path(n: u32, seg: impl Fn(u32) -> String) -> String {
    let segs: String = (0..n).map(seg).collect();
    format!(
        r#"<a:custGeom><a:pathLst><a:path w="1000" h="1000" fill="none"><a:moveTo><a:pt x="0" y="0"/></a:moveTo>{segs}</a:path></a:pathLst></a:custGeom>"#
    )
}

#[test]
fn a_gradient_of_many_stops() {
    let stops: String = (0..300_000).map(|i| format!(r#"<a:gs pos="{i}"><a:srgbClr val="FF0000"/></a:gs>"#)).collect();
    let fill = format!(r#"<a:gradFill><a:gsLst>{stops}</a:gsLst><a:lin ang="0"/></a:gradFill>"#);
    let (e, _) = emitted(&shape("0", RECT, &fill, ""));
    assert!(e.list.stops.len() >= 100_000);
}

#[test]
fn an_arrowhead_longer_than_a_line_of_many_points() {
    let line = r#"<a:ln w="2000000000"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill><a:headEnd type="triangle"/><a:tailEnd type="triangle"/></a:ln>"#;
    let geom = path(150_000, |i| format!(r#"<a:lnTo><a:pt x="{}" y="0"/></a:lnTo>"#, i % 2));
    let (e, _) = emitted(&shape("0", &geom, line, ""));
    assert!(!e.list.paths.is_empty());
}

#[test]
fn the_area_of_a_line_of_many_curves() {
    let line = r#"<a:ln w="20000" cmpd="tri"><a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="FF0000"/></a:gs><a:gs pos="100000"><a:srgbClr val="00FF00"/></a:gs></a:gsLst></a:gradFill></a:ln>"#;
    let curve = |i: u32| {
        format!(
            r#"<a:cubicBezTo><a:pt x="{}" y="5"/><a:pt x="{}" y="50"/><a:pt x="{}" y="500"/></a:cubicBezTo>"#,
            i % 1000,
            i % 991,
            i % 977
        )
    };
    let (e, mb) = emitted(&shape("0", &path(100_000, curve), line, ""));
    assert!(e.list.paths.len() > 500_000, "the three stripes of the line are drawn: {}", e.list.paths.len());
    assert!(mb < 600, "{mb} MB");
}

#[test]
fn an_underline_too_far_away_for_its_dashes() {
    for u in ["dotted", "dotDash", "wavy"] {
        emitted(&shape("1400000000000000000000", RECT, "", &text("", &format!(r#" u="{u}""#), "underlined")));
    }
}

#[test]
fn a_long_line_of_vertical_text() {
    for vert in ["eaVert", "wordArtVert"] {
        let letters = "\u{5b57}".repeat(20_000);
        let before = uo_alloc::thread_stats().total;
        emitted(&shape("0", RECT, "", &text(&format!(r#" vert="{vert}" wrap="none""#), "", &letters)));
        // each letter with a copy of the line would be 1200 MB more
        let mb = (uo_alloc::thread_stats().total - before) >> 20;
        assert!(mb < 700, "{vert}: {mb} MB");
    }
}

/// The first chart of a sample, with another plot area, on the slide that has it.
fn chart(plot: &str) -> i64 {
    let mut d = deck("stress-table-chart.pptx");
    let xml = format!(
        r#"<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><c:chart><c:plotArea>{plot}</c:plotArea></c:chart></c:chartSpace>"#
    );
    let parts: Vec<String> =
        d.parts().names().filter(|n| n.starts_with("ppt/charts/chart") && n.ends_with(".xml")).map(ToString::to_string).collect();
    assert!(!parts.is_empty());
    let slides = u32::try_from(d.presentation().unwrap().slides.len()).unwrap();
    for p in &parts {
        d.set_part(p, xml.clone().into_bytes().into());
    }
    (0..slides).map(|i| emit(&mut d, i).1).max().unwrap()
}

fn cache(tag: &str, values: impl Iterator<Item = String>) -> String {
    let pts: String = values.enumerate().map(|(i, v)| format!(r#"<c:pt idx="{i}"><c:v>{v}</c:v></c:pt>"#)).collect();
    format!(r"<c:{tag}><c:numRef><c:numCache>{pts}</c:numCache></c:numRef></c:{tag}>")
}

#[test]
fn a_date_axis_of_many_series() {
    let dates = cache("cat", [45_000, 45_001, 64_000].iter().map(ToString::to_string));
    let values = cache("val", (1..4).map(|v| v.to_string()));
    let series: String = (0..1000).map(|i| format!(r#"<c:ser><c:idx val="{i}"/><c:order val="{i}"/>{dates}{values}</c:ser>"#)).collect();
    let axes = r#"<c:dateAx><c:axId val="1"/><c:scaling/><c:crossAx val="2"/></c:dateAx><c:valAx><c:axId val="2"/><c:scaling/><c:crossAx val="1"/></c:valAx>"#;
    let mb = chart(&format!(r#"<c:lineChart><c:grouping val="standard"/>{series}<c:axId val="1"/><c:axId val="2"/></c:lineChart>{axes}"#));
    assert!(mb < 300, "{mb} MB");
}

#[test]
fn a_pie_whose_total_is_not_a_number() {
    let labels = r#"<c:dLbls><c:showVal val="0"/><c:showPercent val="1"/></c:dLbls>"#;
    let values = cache("val", (0..50_000).map(|_| "1e308".to_owned()));
    chart(&format!(r#"<c:pieChart><c:varyColors val="1"/><c:ser><c:idx val="0"/><c:order val="0"/>{labels}{values}</c:ser></c:pieChart>"#));
}
