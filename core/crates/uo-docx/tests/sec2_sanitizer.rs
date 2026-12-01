//! Gate SEC2 (2026-12-01): the sanitizer's findings S1-S5 and S7 of `uo-docx-d3.md` §9, fixed by the rules of
//! §9 "SEC2 — rules from other libraries and Word"; `SanitizeOptions::csharp_09` keeps the C# 0.9 behaviour for
//! the parity replays.
#![cfg(feature = "editing-api")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_docx::api::document::DocxDocument;
use uo_docx::api::sanitizer::{self, SanitizeOptions};
use uo_docx::api::shapes;
use uo_opc::Package;
use uo_opc::package::{OpenOptions, SaveOptions};

const W: &str = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PR: &str = "http://schemas.openxmlformats.org/package/2006/relationships";
const HL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink";

fn ns() -> String {
    format!(r#"xmlns:w="{W}" xmlns:r="{R}" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office""#)
}

fn ct(extra: &str) -> String {
    format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>{extra}</Types>"#
    )
}

fn rels(list: &str) -> String {
    format!(r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="{PR}">{list}</Relationships>"#)
}

fn pkg_rels(extra: &str) -> String {
    rels(&format!(r#"<Relationship Id="rId1" Type="{R}/officeDocument" Target="word/document.xml"/>{extra}"#))
}

fn document(body: &str) -> String {
    format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document {}><w:body>{body}<w:sectPr/></w:body></w:document>"#,
        ns()
    )
}

fn docx(parts: &[(&str, String)]) -> Vec<u8> {
    let mut p = Package::new_empty(&uo_opc::Limits::DEFAULT, &OpenOptions::default());
    for (name, text) in parts {
        p.set_part(*name, text.clone().into_bytes());
    }
    p.save(&SaveOptions::default()).unwrap()
}

fn sanitized(bytes: &[u8], opts: &SanitizeOptions) -> Package {
    let mut d = DocxDocument::open(bytes).unwrap();
    sanitizer::sanitize(&mut d, opts).unwrap();
    let out = d.save().unwrap();
    Package::open(&out, &uo_opc::Limits::DEFAULT, &OpenOptions::default()).unwrap()
}

fn text(p: &Package, name: &str) -> String {
    p.part_text(name).unwrap().map(|t| t.into_owned()).unwrap_or_default()
}

fn content() -> SanitizeOptions {
    SanitizeOptions::content()
}

fn legacy() -> SanitizeOptions {
    SanitizeOptions { csharp_09: true, ..SanitizeOptions::content() }
}

/// S1: hyperlink relationships whose target has a disallowed scheme go whatever their mode; the link becomes text.
#[test]
fn s1_internal_hyperlink_with_a_url_target_is_scheme_checked() {
    let body = r#"<w:p><w:hyperlink r:id="rId90"><w:r><w:t>js</w:t></w:r></w:hyperlink></w:p><w:p><w:hyperlink r:id="rId91"><w:r><w:t>web</w:t></w:r></w:hyperlink></w:p><w:p><w:hyperlink r:id="rId92"><w:r><w:t>file</w:t></w:r></w:hyperlink></w:p>"#;
    let bytes = docx(&[
        ("[Content_Types].xml", ct("")),
        ("_rels/.rels", pkg_rels("")),
        ("word/document.xml", document(body)),
        (
            "word/_rels/document.xml.rels",
            rels(&format!(
                r#"<Relationship Id="rId90" Type="{HL}" Target="javascript:alert(1)"/><Relationship Id="rId91" Type="{HL}" Target="https://example.com/"/><Relationship Id="rId92" Type="{HL}" Target="file:///C:/x"/>"#
            )),
        ),
    ]);
    let p = sanitized(&bytes, &content());
    let r = text(&p, "word/_rels/document.xml.rels");
    assert!(!r.contains("javascript:"), "{r}");
    assert!(!r.contains("file:"), "{r}");
    assert!(r.contains("https://example.com/"), "an allowed URL stays: {r}");
    let d = text(&p, "word/document.xml");
    assert_eq!(d.matches("<w:hyperlink").count(), 1, "{d}");
    assert!(d.contains(">js<") && d.contains(">file<"), "the text of the dropped links stays: {d}");
    // the C# 0.9 kept the internal javascript: relationship
    let old = sanitized(&bytes, &legacy());
    assert!(text(&old, "word/_rels/document.xml.rels").contains("javascript:"));
}

/// S1: an internal relationship with a relative target is a part reference, not a URL: untouched.
#[test]
fn s1_relative_internal_targets_are_not_urls() {
    let bytes = docx(&[
        ("[Content_Types].xml", ct("")),
        ("_rels/.rels", pkg_rels("")),
        ("word/document.xml", document(r#"<w:p><w:hyperlink r:id="rId90"><w:r><w:t>part</w:t></w:r></w:hyperlink></w:p>"#)),
        ("word/_rels/document.xml.rels", rels(&format!(r#"<Relationship Id="rId90" Type="{HL}" Target="other.xml"/>"#))),
    ]);
    let p = sanitized(&bytes, &content());
    assert!(text(&p, "word/_rels/document.xml.rels").contains("other.xml"));
}

/// S2: the package's own relationships go through the same rules.
#[test]
fn s2_package_relationships_are_examined() {
    let extra = format!(
        r#"<Relationship Id="rId91" Type="{HL}" Target="javascript:alert(2)" TargetMode="External"/><Relationship Id="rId96" Type="http://example.com/unknown" Target="https://example.com/x" TargetMode="External"/><Relationship Id="rId97" Type="{HL}" Target="javascript:alert(3)"/><Relationship Id="rId98" Type="{R}/oleObject" Target="word/x.bin"/>"#
    );
    let bytes = docx(&[("[Content_Types].xml", ct("")), ("_rels/.rels", pkg_rels(&extra)), ("word/document.xml", document("<w:p/>"))]);
    let p = sanitized(&bytes, &content());
    let r = text(&p, "_rels/.rels");
    assert!(r.contains("officeDocument"), "{r}");
    for gone in ["rId91", "rId96", "rId97", "rId98"] {
        assert!(!r.contains(gone), "{gone}: {r}");
    }
    let old = sanitized(&bytes, &legacy());
    assert!(text(&old, "_rels/.rels").contains("rId91"));
}

/// S3: VML `href`/`o:href` keep only allowed URLs and internal anchors.
#[test]
fn s3_vml_href_is_scheme_checked() {
    let body = r##"<w:p><w:r><w:pict><v:rect id="a" href="javascript:alert(1)" style="width:9pt;height:9pt"/><v:rect id="b" href="https://example.com/v" style="width:9pt;height:9pt"/><v:rect id="c" o:href="vbscript:x" style="width:9pt;height:9pt"/><v:shape id="d" href="#_Toc1" style="width:9pt;height:9pt"/></w:pict></w:r></w:p>"##;
    let bytes = docx(&[("[Content_Types].xml", ct("")), ("_rels/.rels", pkg_rels("")), ("word/document.xml", document(body))]);
    let d = text(&sanitized(&bytes, &content()), "word/document.xml");
    assert!(!d.contains("javascript:") && !d.contains("vbscript:"), "{d}");
    assert!(d.contains(r#"href="https://example.com/v""#), "{d}");
    assert!(d.contains(r##"href="#_Toc1""##), "{d}");
    assert!(d.contains(r#"id="a""#) && d.contains(r#"id="c""#), "the shapes stay: {d}");
    let old = text(&sanitized(&bytes, &legacy()), "word/document.xml");
    assert!(old.contains("javascript:"));
}

/// S4: the glossary document and the comments are swept like the stories (objects, fields, links).
#[test]
fn s4_glossary_and_comments_are_sanitized() {
    let gl = format!(
        r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:glossaryDocument {}><w:docParts><w:docPart><w:docPartPr><w:name w:val="P"/></w:docPartPr><w:docPartBody><w:p><w:r><w:object/></w:r><w:fldSimple w:instr=" DDEAUTO x y "><w:r><w:t>dde</w:t></w:r></w:fldSimple><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> INCLUDETEXT "x" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>inc</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r><w:hyperlink r:id="rId1"><w:r><w:t>gl</w:t></w:r></w:hyperlink></w:p></w:docPartBody></w:docPart></w:docParts></w:glossaryDocument>"#,
        ns()
    );
    let bytes = docx(&[
        (
            "[Content_Types].xml",
            ct(
                r#"<Override PartName="/word/glossary/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.glossary+xml"/>"#,
            ),
        ),
        ("_rels/.rels", pkg_rels("")),
        ("word/document.xml", document("<w:p/>")),
        (
            "word/_rels/document.xml.rels",
            rels(&format!(r#"<Relationship Id="rId92" Type="{R}/glossaryDocument" Target="glossary/document.xml"/>"#)),
        ),
        ("word/glossary/document.xml", gl),
        (
            "word/glossary/_rels/document.xml.rels",
            rels(&format!(r#"<Relationship Id="rId1" Type="{HL}" Target="javascript:void(0)" TargetMode="External"/>"#)),
        ),
    ]);
    let p = sanitized(&bytes, &content());
    let g = text(&p, "word/glossary/document.xml");
    assert!(!g.contains("w:object"), "{g}");
    assert!(!g.contains("DDEAUTO") && !g.contains("INCLUDETEXT"), "{g}");
    assert!(g.contains(">dde<") && g.contains(">inc<") && g.contains(">gl<"), "the cached results and link text stay: {g}");
    assert!(!g.contains("w:hyperlink"), "{g}");
    let old = text(&sanitized(&bytes, &legacy()), "word/glossary/document.xml");
    assert!(old.contains("DDEAUTO") && old.contains("w:object"));
}

/// S5: a field that never closes becomes plain text, its instruction included (what Word shows and saves).
#[test]
fn s5_unterminated_fields_lose_their_instruction() {
    let body = r#"<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> DDEAUTO c:\\x y </w:instrText></w:r><w:r><w:t>after</w:t></w:r></w:p><w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> MACROBUTTON M x </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>cached</w:t></w:r></w:p><w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>"#;
    let bytes = docx(&[("[Content_Types].xml", ct("")), ("_rels/.rels", pkg_rels("")), ("word/document.xml", document(body))]);
    let d = text(&sanitized(&bytes, &content()), "word/document.xml");
    assert_eq!(d.matches("<w:instrText").count(), 1, "only the closed PAGE keeps an instruction: {d}");
    assert!(
        d.contains(r#"<w:t xml:space="preserve"> DDEAUTO"#) && d.contains(r#"<w:t xml:space="preserve"> MACROBUTTON M x </w:t>"#),
        "{d}"
    );
    assert!(d.contains(">after<") && d.contains(">cached<"), "{d}");
    // the closed PAGE field (allowed) is whole
    assert_eq!(d.matches("w:fldCharType=\"begin\"").count(), 1, "{d}");
    assert!(d.contains("PAGE"), "{d}");
    let old = text(&sanitized(&bytes, &legacy()), "word/document.xml");
    assert_eq!(old.matches("<w:instrText").count(), 3);
}

/// S7: replacing many matches with a picture gives consecutive `wp:docPr` ids (computed once, counted up).
#[test]
fn s7_replace_text_with_image_ids_are_consecutive() {
    let mut runs = String::new();
    for _ in 0..200 {
        runs.push_str("<w:r><w:t xml:space=\"preserve\">X </w:t></w:r>");
    }
    let body = format!("<w:p>{runs}</w:p>");
    let bytes = docx(&[("[Content_Types].xml", ct("")), ("_rels/.rels", pkg_rels("")), ("word/document.xml", document(&body))]);
    let mut d = DocxDocument::open(&bytes).unwrap();
    // a 1x1 PNG
    let png: &[u8] = &[
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1F,
        0x15, 0xC4, 0x89, 0, 0, 0, 0x0A, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0, 1, 0, 0, 5, 0, 1, 0x0D, 0x0A, 0x2D, 0xB4, 0, 0, 0, 0,
        0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
    ];
    let n = shapes::replace_text_with_image(&mut d, "X", png, None, None).unwrap();
    assert_eq!(n, 200);
    let out = d.save().unwrap();
    let p = Package::open(&out, &uo_opc::Limits::DEFAULT, &OpenOptions::default()).unwrap();
    let x = text(&p, "word/document.xml");
    let mut ids: Vec<i32> =
        x.match_indices("<wp:docPr id=\"").map(|(i, m)| x[i + m.len()..].split('"').next().unwrap().parse().unwrap()).collect();
    ids.sort_unstable();
    assert_eq!(ids, (1..=200).collect::<Vec<i32>>());
}

/// S5 at scale (the frozen C# test `Campos_Sem_Fim_Sao_Ignorados_Em_Tempo_Linear`, whose 0.9 expectation — the 50,000
/// field characters kept — the SEC2 rule replaces): 50,000 `begin` without `end` become text in linear time.
#[test]
fn s5_fifty_thousand_unclosed_begins_in_linear_time() {
    let begins = "<w:r><w:fldChar w:fldCharType=\"begin\"/></w:r>".repeat(50_000);
    let body = format!("<w:p><w:r><w:t>a</w:t></w:r>{begins}<w:r><w:t>x</w:t></w:r></w:p>");
    let bytes = docx(&[("[Content_Types].xml", ct("")), ("_rels/.rels", pkg_rels("")), ("word/document.xml", document(&body))]);
    let limits = uo_docx::api::document::DocxLimits { max_field_nesting: 100_000, ..uo_docx::api::document::DocxLimits::default() };
    let mut d = DocxDocument::open_with(&bytes, limits).unwrap();
    let t0 = std::time::Instant::now();
    sanitizer::sanitize(&mut d, &content()).unwrap();
    let took = t0.elapsed();
    let out = d.save().unwrap();
    let p = Package::open(&out, &uo_opc::Limits::DEFAULT, &OpenOptions::default()).unwrap();
    let x = text(&p, "word/document.xml");
    assert_eq!(x.matches("w:fldChar").count(), 0);
    assert!(x.contains(">a<") && x.contains(">x<"), "{}", &x[..x.len().min(400)]);
    assert!(took.as_secs() < 5, "{took:?}");
}
