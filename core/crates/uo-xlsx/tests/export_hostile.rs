//! Untrusted input of the exporters (`--features export,xls`): a merge over the whole sheet is a limit for every dense
//! format (SpreadsheetML writes merges as attributes and stays small), truncated and bit-flipped workbooks never panic,
//! a font that is not a TrueType program is refused.
#![cfg(all(feature = "export", feature = "xls"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::path::{Path, PathBuf};
use std::sync::Arc;

use uo_xlsx::book::ReadLimits;
use uo_xlsx::export::{self, CsvOptions, ExportError, ExportOptions, HtmlOptions, PdfFont, PdfOptions};
use uo_xlsx::rules::SheetRules;

fn dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/captures/workbooks")
}

fn repo() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn font() -> PdfFont {
    PdfFont {
        bytes: Arc::from(std::fs::read(repo().join("shared/fonts/files/carlito-regular.ttf")).unwrap()),
        bold: false,
        italic: false,
        name: None,
    }
}

fn run(bytes: &[u8], format: &str, rules: SheetRules) -> Result<usize, ExportError> {
    let mut book = export::open(bytes, ReadLimits::default(), rules)?;
    let b = &mut book;
    let base = ExportOptions::default();
    match format {
        "csv" => export::to_csv(b, &CsvOptions { base, delimiter: None }).map(|s| s.len()),
        "tsv" => export::to_tsv(b, &base).map(|s| s.len()),
        "ods" => export::to_ods(b, &base).map(|v| v.len()),
        "xml" => export::to_xml2003(b, &base).map(|s| s.len()),
        "html" => export::to_html(b, &HtmlOptions { base, full_document: false }).map(|s| s.len()),
        "md" => export::to_markdown(b, &base).map(|s| s.len()),
        "pdf" => export::to_pdf(b, &PdfOptions { base, fonts: vec![font()], ..PdfOptions::default() }).map(|v| v.len()),
        "pdfc" => {
            export::to_pdf(b, &PdfOptions { base, fonts: vec![font()], pagination: export::Pagination::Converter, ..PdfOptions::default() })
                .map(|v| v.len())
        }
        _ => unreachable!(),
    }
}

const FORMATS: [&str; 8] = ["csv", "tsv", "ods", "xml", "html", "md", "pdf", "pdfc"];

/// `ex-merge.xlsx` with the first sheet's merges replaced by `merge`.
fn with_merge(merge: &str) -> Vec<u8> {
    let src = std::fs::read(dir().join("export/ex-merge.xlsx")).unwrap();
    let entries = uo_opc::zip::read(&src, 1000).unwrap();
    let mut files: Vec<(String, Vec<u8>)> = Vec::new();
    for e in &entries {
        let mut data = uo_opc::flate::inflate_raw(e.compressed(&src), Some(e.size), 1 << 26).unwrap();
        if e.name == "xl/worksheets/sheet1.xml" {
            let xml = String::from_utf8(data).unwrap();
            let from = xml.find("<mergeCells").unwrap();
            let to = xml.find("</mergeCells>").unwrap() + "</mergeCells>".len();
            data = format!("{}<mergeCells count=\"1\"><mergeCell ref=\"{merge}\"/></mergeCells>{}", &xml[..from], &xml[to..]).into_bytes();
        }
        files.push((e.name.clone(), data));
    }
    uo_opc::zip::write(files.iter().map(|(n, d)| (n.as_str(), d.as_slice())), uo_opc::zip::WriteOptions::default()).unwrap()
}

#[test]
fn a_merge_over_the_whole_sheet_is_a_limit_for_the_dense_formats() {
    let all = with_merge("A1:XFD1048576");
    for f in FORMATS {
        let r = run(&all, f, SheetRules::default());
        if f == "xml" {
            assert!(r.unwrap() < 1 << 16, "xml");
        } else {
            assert!(matches!(r, Err(ExportError::Limit(_))), "{f}: {r:?}");
        }
    }
    // a huge row number in a merge (a number the TS would loop over)
    let far = with_merge("A1:B999999999999");
    for f in ["csv", "ods", "html", "md", "pdf", "pdfc"] {
        assert!(matches!(run(&far, f, SheetRules::default()), Err(ExportError::Limit(_))), "{f}");
    }
}

/// A word as long as a cell can hold, wrapped in a column of two characters: linear, not a measure of the rest at each line
/// (which took a minute a cell).
#[test]
fn a_long_word_in_a_narrow_column_prints_at_once() {
    const NS: &str = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    const RELS: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const PKG: &str = "http://schemas.openxmlformats.org/package/2006/relationships";
    let (x, half) = ("x".repeat(32_767), "x".repeat(16_383));
    let files = [
        (
            "[Content_Types].xml",
            "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" \
             ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" \
             ContentType=\"application/xml\"/></Types>"
                .to_owned(),
        ),
        (
            "_rels/.rels",
            format!(
                "<Relationships xmlns=\"{PKG}\"><Relationship Id=\"r1\" Type=\"{RELS}/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>"
            ),
        ),
        (
            "xl/workbook.xml",
            format!(
                "<workbook xmlns=\"{NS}\" xmlns:r=\"{RELS}\"><sheets><sheet name=\"A\" sheetId=\"1\" r:id=\"r1\"/></sheets></workbook>"
            ),
        ),
        (
            "xl/_rels/workbook.xml.rels",
            format!(
                "<Relationships xmlns=\"{PKG}\"><Relationship Id=\"r1\" Type=\"{RELS}/worksheet\" Target=\"worksheets/sheet1.xml\"/>\
                 <Relationship Id=\"r2\" Type=\"{RELS}/styles\" Target=\"styles.xml\"/></Relationships>"
            ),
        ),
        (
            "xl/styles.xml",
            format!(
                "<styleSheet xmlns=\"{NS}\"><fonts><font><sz val=\"11\"/><name val=\"Calibri\"/></font></fonts><cellXfs><xf/>\
                 <xf applyAlignment=\"1\"><alignment wrapText=\"1\"/></xf></cellXfs></styleSheet>"
            ),
        ),
        (
            "xl/worksheets/sheet1.xml",
            format!(
                "<worksheet xmlns=\"{NS}\"><cols><col min=\"1\" max=\"1\" width=\"2\" customWidth=\"1\"/></cols><sheetData>\
                 <row r=\"1\"><c r=\"A1\" s=\"1\" t=\"inlineStr\"><is><t>{x}</t></is></c></row><row r=\"2\"><c r=\"A2\" s=\"1\" \
                 t=\"inlineStr\"><is><r><t>{half}</t></r><r><rPr><b/></rPr><t>{half}</t></r></is></c></row></sheetData></worksheet>"
            ),
        ),
    ];
    let book = uo_opc::zip::write(files.iter().map(|(n, d)| (*n, d.as_bytes())), uo_opc::zip::WriteOptions::default()).unwrap();
    let start = std::time::Instant::now();
    assert!(run(&book, "pdf", SheetRules::default()).unwrap() > 10_000);
    assert!(start.elapsed().as_secs() < 20, "{:?}", start.elapsed());
    println!("{:?}", start.elapsed());
}

#[test]
fn damaged_workbooks_never_panic() {
    let mut rng = 0x2545_F491u32;
    let mut next = move || {
        rng ^= rng << 13;
        rng ^= rng >> 17;
        rng ^= rng << 5;
        rng
    };
    let mut files: Vec<PathBuf> = Vec::new();
    for g in ["export", "x1", "xls"] {
        let mut v: Vec<PathBuf> = std::fs::read_dir(dir().join(g)).unwrap().flatten().map(|e| e.path()).collect();
        v.sort();
        files.extend(v.into_iter().take(8));
    }
    let (mut ok, mut refused) = (0, 0);
    for path in &files {
        let bytes = std::fs::read(path).unwrap();
        for k in 0..6 {
            let mut b = bytes.clone();
            match k {
                0 => b.truncate(b.len() / 2),
                1 => b.truncate(b.len().saturating_sub(25)),
                _ => {
                    for _ in 0..6 {
                        let at = (next() as usize) % b.len();
                        b[at] ^= (next() & 0xFF) as u8 | 1;
                    }
                }
            }
            for f in FORMATS {
                for rules in [SheetRules::default(), SheetRules::ts_strict()] {
                    match run(&b, f, rules) {
                        Ok(_) => ok += 1,
                        Err(_) => refused += 1,
                    }
                }
            }
        }
    }
    eprintln!("damaged: {ok} exported, {refused} refused");
    assert!(ok + refused > 1000);
}

#[test]
fn a_font_that_is_not_truetype_is_refused() {
    let bytes = std::fs::read(repo().join("sheet/samples/demo.xlsx")).unwrap();
    let mut book = export::open(&bytes, ReadLimits::default(), SheetRules::default()).unwrap();
    for junk in [Vec::new(), vec![0u8; 12], b"not a font at all, really".to_vec()] {
        let f = PdfFont { bytes: Arc::from(junk), bold: false, italic: false, name: None };
        let r = export::to_pdf(&mut book, &PdfOptions { base: ExportOptions::default(), fonts: vec![f], ..PdfOptions::default() });
        assert!(matches!(r, Err(ExportError::Font(_))), "{r:?}");
    }
}

// ───────────────────────────── the drawings on paper ─────────────────────────────

/// Parts replaced in a workbook: name, bytes.
type Parts<'a> = Vec<(&'a str, Vec<u8>)>;

/// `dr-break-row.xlsx` of the drawings print oracle (a picture and a chart over two pages) with parts replaced.
fn drawing_case(replace: &[(&str, Vec<u8>)]) -> Vec<u8> {
    let src = std::fs::read(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/oracle/excel-print/dr/in/dr-break-row.xlsx")).unwrap();
    let entries = uo_opc::zip::read(&src, 1000).unwrap();
    let mut files: Vec<(String, Vec<u8>)> = Vec::new();
    for e in &entries {
        let raw = e.compressed(&src);
        let data = if e.method == 0 { raw.to_vec() } else { uo_opc::flate::inflate_raw(raw, Some(e.size), 1 << 26).unwrap() };
        let data = replace.iter().find(|(n, _)| *n == e.name).map_or(data, |(_, d)| d.clone());
        files.push((e.name.clone(), data));
    }
    uo_opc::zip::write(files.iter().map(|(n, d)| (n.as_str(), d.as_slice())), uo_opc::zip::WriteOptions::default()).unwrap()
}

const XDR: &str = r#"xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships""#;

fn anchor(from: (u32, u32), to: (u32, u32), body: &str) -> String {
    format!(
        r#"<xdr:twoCellAnchor><xdr:from><xdr:col>{}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>{}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>{}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>{}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>{body}<xdr:clientData/></xdr:twoCellAnchor>"#,
        from.0, from.1, to.0, to.1
    )
}

fn pic(rid: &str) -> String {
    format!(
        r#"<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="P"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="{rid}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>"#
    )
}

fn rect() -> &'static str {
    r#"<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="3" name="S"/><xdr:cNvSpPr/></xdr:nvSpPr><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="100000" cy="100000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></xdr:spPr></xdr:sp>"#
}

fn drawing(objs: &str) -> Vec<u8> {
    format!("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<xdr:wsDr {XDR}>{objs}</xdr:wsDr>").into_bytes()
}

/// A PNG whose header claims `w` x `h` pixels (the data is a few bytes).
fn huge_png(w: u32, h: u32) -> Vec<u8> {
    let mut v = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];
    let chunk = |v: &mut Vec<u8>, ty: &[u8], data: &[u8]| {
        v.extend_from_slice(&u32::try_from(data.len()).unwrap().to_be_bytes());
        v.extend_from_slice(ty);
        v.extend_from_slice(data);
        v.extend_from_slice(&[0, 0, 0, 0]);
    };
    let mut ihdr = Vec::new();
    ihdr.extend_from_slice(&w.to_be_bytes());
    ihdr.extend_from_slice(&h.to_be_bytes());
    ihdr.extend_from_slice(&[8, 2, 0, 0, 0]);
    chunk(&mut v, b"IHDR", &ihdr);
    chunk(&mut v, b"IDAT", &[0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1]);
    chunk(&mut v, b"IEND", &[]);
    v
}

/// Hostile drawings never panic and keep the limits: a picture claiming 100,000 x 100,000 px, 300 nested groups, a broken
/// chart part, an anchor at the sheet's last cell (the printed range reaches it: a limit, not 17 billion cells), absolute
/// anchors at 1e30 EMU, negative sizes, 2,000 pictures.
#[test]
fn hostile_drawings_never_panic() {
    let deep = {
        let mut s = String::from(rect());
        for _ in 0..300 {
            s = format!(
                r#"<xdr:grpSp><xdr:nvGrpSpPr><xdr:cNvPr id="9" name="G"/><xdr:cNvGrpSpPr/></xdr:nvGrpSpPr><xdr:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="100000" cy="100000"/><a:chOff x="0" y="0"/><a:chExt cx="100000" cy="100000"/></a:xfrm></xdr:grpSpPr>{s}</xdr:grpSp>"#
            );
        }
        s
    };
    let abs = |x: &str, y: &str, cx: &str, cy: &str| {
        format!(
            r#"<xdr:absoluteAnchor><xdr:pos x="{x}" y="{y}"/><xdr:ext cx="{cx}" cy="{cy}"/>{}<xdr:clientData/></xdr:absoluteAnchor>"#,
            rect()
        )
    };
    let many: String = (0..2000u32).map(|i| anchor((i % 10, i / 10), (i % 10 + 1, i / 10 + 1), &pic("rId1"))).collect();
    let cases: Vec<(&str, Parts<'_>)> = vec![
        ("huge picture", vec![("xl/media/image1.png", huge_png(100_000, 100_000))]),
        ("deep groups", vec![("xl/drawings/drawing1.xml", drawing(&anchor((1, 1), (5, 10), &deep)))]),
        ("broken chart", vec![("xl/charts/chart1.xml", br#"<c:chartSpace xmlns:c="x"><c:chart><c:plotArea><c:barChart><c:ser>"#.to_vec())]),
        ("garbage chart", vec![("xl/charts/chart1.xml", vec![0xff, 0xfe, 0, 1, 2, 3])]),
        ("last cell", vec![("xl/drawings/drawing1.xml", drawing(&anchor((16_383, 1_048_575), (16_383, 1_048_575), rect())))]),
        ("far absolute", vec![("xl/drawings/drawing1.xml", drawing(&abs("1e30", "1e30", "1e30", "-5")))]),
        ("negative", vec![("xl/drawings/drawing1.xml", drawing(&abs("-1000000", "-1000000", "-1000000", "-1000000")))]),
        ("nan", vec![("xl/drawings/drawing1.xml", drawing(&abs("NaN", "Infinity", "x", "")))]),
        ("many", vec![("xl/drawings/drawing1.xml", drawing(&many))]),
    ];
    for (name, parts) in cases {
        let bytes = drawing_case(&parts);
        for rules in [SheetRules::default(), SheetRules::ts_strict()] {
            let r = run(&bytes, "pdf", rules);
            eprintln!("{name}: {:?}", r.as_ref().map_err(ToString::to_string));
            if name == "last cell" {
                assert!(matches!(r, Err(ExportError::Limit(_))), "{name}: {r:?}");
            }
        }
    }
}

/// Damaged workbooks of the drawings set (truncated, bit-flipped) never panic in the Excel-paginated PDF.
#[test]
fn damaged_drawing_workbooks_never_panic() {
    let mut rng = 0x9E37_79B9u32;
    let mut next = move || {
        rng ^= rng << 13;
        rng ^= rng >> 17;
        rng ^= rng << 5;
        rng
    };
    let d = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/oracle/excel-print/dr/in");
    let mut files: Vec<PathBuf> = std::fs::read_dir(&d).unwrap().flatten().map(|e| e.path()).collect();
    files.sort();
    let (mut ok, mut refused) = (0, 0);
    for path in files.iter().step_by(3) {
        let bytes = std::fs::read(path).unwrap();
        for k in 0..4 {
            let mut b = bytes.clone();
            if k == 0 {
                b.truncate(b.len() * 2 / 3);
            } else {
                for _ in 0..8 {
                    let at = (next() as usize) % b.len();
                    b[at] ^= (next() & 0xFF) as u8 | 1;
                }
            }
            match run(&b, "pdf", SheetRules::default()) {
                Ok(_) => ok += 1,
                Err(_) => refused += 1,
            }
        }
    }
    eprintln!("damaged drawings: {ok} exported, {refused} refused");
    assert!(ok + refused >= 40);
}
