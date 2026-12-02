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

const OD: &str = "http://purl.oclc.org/ooxml/officeDocument/relationships";

/// The allowed root types (S2, gate answer (b)): each spelling, its part and the part's content type.
fn allowed_root() -> Vec<(&'static str, String, &'static str, &'static str)> {
    vec![
        (
            "rId2",
            format!("{PR}/metadata/core-properties"),
            "docProps/core.xml",
            "application/vnd.openxmlformats-package.core-properties+xml",
        ),
        // the ECMA-376 1st edition spelling (POI `CORE_PROPERTIES_ECMA376`), lowercase `officedocument`
        (
            "rId3",
            "http://schemas.openxmlformats.org/officedocument/2006/relationships/metadata/core-properties".to_owned(),
            "docProps/core1.xml",
            "application/vnd.openxmlformats-package.core-properties+xml",
        ),
        (
            "rId4",
            format!("{OD}/metadata/core-properties"),
            "docProps/core2.xml",
            "application/vnd.openxmlformats-package.core-properties+xml",
        ),
        (
            "rId5",
            format!("{R}/extended-properties"),
            "docProps/app.xml",
            "application/vnd.openxmlformats-officedocument.extended-properties+xml",
        ),
        (
            "rId6",
            format!("{OD}/extendedProperties"),
            "docProps/app2.xml",
            "application/vnd.openxmlformats-officedocument.extended-properties+xml",
        ),
        (
            "rId7",
            format!("{R}/custom-properties"),
            "docProps/custom.xml",
            "application/vnd.openxmlformats-officedocument.custom-properties+xml",
        ),
        (
            "rId8",
            format!("{OD}/customProperties"),
            "docProps/custom2.xml",
            "application/vnd.openxmlformats-officedocument.custom-properties+xml",
        ),
        ("rId9", format!("{PR}/metadata/thumbnail"), "docProps/thumbnail.png", "image/png"),
        ("rId10", format!("{OD}/metadata/thumbnail"), "docProps/thumbnail2.png", "image/png"),
        (
            "rId11",
            "http://schemas.microsoft.com/office/2020/02/relationships/classificationlabels".to_owned(),
            "docMetadata/LabelInfo.xml",
            "application/vnd.ms-office.classificationlabels+xml",
        ),
    ]
}

const LABEL: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><clbl:labelList xmlns:clbl="http://schemas.microsoft.com/office/2020/mipLabelMetadata"><clbl:label id="{00000000-0000-0000-0000-000000000001}" enabled="1" method="Standard" siteId="{00000000-0000-0000-0000-000000000002}" removed="0"/></clbl:labelList>"#;

fn part_body(name: &str) -> String {
    if name.ends_with(".png") {
        return "png".to_owned();
    }
    if name.ends_with("LabelInfo.xml") {
        return LABEL.to_owned();
    }
    r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><x/>"#.to_owned()
}

/// S2: every allowed root type stays in each of its spellings, with its part; the Strict main-document spelling too.
#[test]
fn s2_root_allow_list_keeps_each_allowed_type() {
    let mut list = format!(r#"<Relationship Id="rId1" Type="{R}/officeDocument" Target="word/document.xml"/>"#);
    let mut overrides = String::new();
    let mut parts: Vec<(&str, String)> = Vec::new();
    for (id, ty, target, ctype) in allowed_root() {
        list.push_str(&format!(r#"<Relationship Id="{id}" Type="{ty}" Target="{target}"/>"#));
        overrides.push_str(&format!(r#"<Override PartName="/{target}" ContentType="{ctype}"/>"#));
        parts.push((target, part_body(target)));
    }
    parts.push(("[Content_Types].xml", ct(&overrides)));
    parts.push(("_rels/.rels", rels(&list)));
    parts.push(("word/document.xml", document("<w:p/>")));
    let bytes = docx(&parts);
    let p = sanitized(&bytes, &SanitizeOptions::output());
    let r = text(&p, "_rels/.rels");
    assert!(r.contains(r#"Id="rId1""#), "{r}");
    for (id, ty, target, _) in allowed_root() {
        assert!(r.contains(&format!(r#"Id="{id}""#)) && r.contains(&ty), "{ty} kept: {r}");
        assert!(p.part(target).unwrap().is_some(), "{target} kept");
    }
    assert!(text(&p, "docMetadata/LabelInfo.xml").contains("clbl:labelList"));
    // the Strict main-document spelling: the root keeps it and the main part is reached through it at save
    let strict = docx(&[
        ("[Content_Types].xml", ct("")),
        ("_rels/.rels", rels(&format!(r#"<Relationship Id="rId1" Type="{OD}/officeDocument" Target="word/document.xml"/>"#))),
        ("word/document.xml", document("<w:p><w:r><w:t>strict</w:t></w:r></w:p>")),
    ]);
    let p = sanitized(&strict, &SanitizeOptions::output());
    assert!(text(&p, "_rels/.rels").contains(&format!("{OD}/officeDocument")));
    assert!(text(&p, "word/document.xml").contains(">strict<"));
}

/// S2: the received-content profile keeps the sensitivity label (removing it would erase the classification).
#[test]
fn s2_sensitivity_label_survives_the_content_profile() {
    let label = "http://schemas.microsoft.com/office/2020/02/relationships/classificationlabels";
    let bytes = docx(&[
        (
            "[Content_Types].xml",
            ct(r#"<Override PartName="/docMetadata/LabelInfo.xml" ContentType="application/vnd.ms-office.classificationlabels+xml"/>"#),
        ),
        ("_rels/.rels", pkg_rels(&format!(r#"<Relationship Id="rId5" Type="{label}" Target="docMetadata/LabelInfo.xml"/>"#))),
        ("word/document.xml", document("<w:p/>")),
        ("docMetadata/LabelInfo.xml", LABEL.to_owned()),
    ]);
    let p = sanitized(&bytes, &content());
    assert!(text(&p, "_rels/.rels").contains(label));
    assert_eq!(text(&p, "docMetadata/LabelInfo.xml"), LABEL);
}

/// S2: everything else at the root goes — both customUI versions, the add-in task panes, the signature origin,
/// unknown types, external relationships (even of an allowed type) — and the parts only they reached, with their
/// own `.rels` and content-type overrides, disappear at save.
#[test]
fn s2_root_removes_everything_else_with_its_parts() {
    let ui = "http://schemas.microsoft.com/office/2006/relationships/ui/extensibility";
    let ui14 = "http://schemas.microsoft.com/office/2007/relationships/ui/extensibility";
    let panes = "http://schemas.microsoft.com/office/2011/relationships/webextensiontaskpanes";
    let ext = "http://schemas.microsoft.com/office/2011/relationships/webextension";
    let origin = format!("{PR}/digital-signature/origin");
    let sig = format!("{PR}/digital-signature/signature");
    let extra = format!(
        r#"<Relationship Id="rId20" Type="{ui}" Target="customUI/customUI.xml"/><Relationship Id="rId21" Type="{ui14}" Target="customUI/customUI14.xml"/><Relationship Id="rId22" Type="{panes}" Target="word/webextensions/taskpanes.xml"/><Relationship Id="rId23" Type="{origin}" Target="_xmlsignatures/origin.sigs"/><Relationship Id="rId24" Type="http://example.com/unknown" Target="extra/blob.bin"/><Relationship Id="rId25" Type="{PR}/metadata/thumbnail" Target="https://example.com/t.png" TargetMode="External"/><Relationship Id="rId26" Type="{R}/hyperlink" Target="https://example.com/" TargetMode="External"/>"#
    );
    let x = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><x/>"#.to_owned();
    let bytes = docx(&[
        (
            "[Content_Types].xml",
            ct(
                r#"<Default Extension="sigs" ContentType="application/vnd.openxmlformats-package.digital-signature-origin"/><Default Extension="bin" ContentType="application/octet-stream"/><Override PartName="/word/webextensions/taskpanes.xml" ContentType="application/vnd.ms-office.webextensiontaskpanes+xml"/><Override PartName="/word/webextensions/webextension1.xml" ContentType="application/vnd.ms-office.webextension+xml"/><Override PartName="/_xmlsignatures/sig1.xml" ContentType="application/vnd.openxmlformats-package.digital-signature-xmlsignature+xml"/>"#,
            ),
        ),
        ("_rels/.rels", pkg_rels(&extra)),
        ("word/document.xml", document("<w:p><w:r><w:t>kept</w:t></w:r></w:p>")),
        ("customUI/customUI.xml", x.clone()),
        ("customUI/customUI14.xml", x.clone()),
        ("customUI/_rels/customUI14.xml.rels", rels(&format!(r#"<Relationship Id="rId1" Type="{R}/image" Target="images/i.png"/>"#))),
        ("customUI/images/i.png", "png".to_owned()),
        ("word/webextensions/taskpanes.xml", x.clone()),
        (
            "word/webextensions/_rels/taskpanes.xml.rels",
            rels(&format!(r#"<Relationship Id="rId1" Type="{ext}" Target="webextension1.xml"/>"#)),
        ),
        ("word/webextensions/webextension1.xml", x.clone()),
        ("_xmlsignatures/origin.sigs", String::new()),
        ("_xmlsignatures/_rels/origin.sigs.rels", rels(&format!(r#"<Relationship Id="rId1" Type="{sig}" Target="sig1.xml"/>"#))),
        ("_xmlsignatures/sig1.xml", x.clone()),
        ("extra/blob.bin", "blob".to_owned()),
    ]);
    let p = sanitized(&bytes, &content());
    let r = text(&p, "_rels/.rels");
    assert!(r.contains(r#"Id="rId1""#), "{r}");
    for gone in ["rId20", "rId21", "rId22", "rId23", "rId24", "rId25", "rId26"] {
        assert!(!r.contains(gone), "{gone}: {r}");
    }
    let names: Vec<String> = p.part_names().map(str::to_owned).collect();
    for name in &names {
        assert!(
            !["customUI/", "word/webextensions/", "_xmlsignatures/", "extra/"].iter().any(|d| name.starts_with(d)),
            "{name} collected: {names:?}"
        );
    }
    let types = text(&p, "[Content_Types].xml");
    assert!(!types.contains("webextension") && !types.contains("sig1.xml"), "{types}");
    assert!(text(&p, "word/document.xml").contains(">kept<"));
    // the C# 0.9 (parity replays) kept every internal one, with its parts
    let old = sanitized(&bytes, &legacy());
    let r = text(&old, "_rels/.rels");
    for kept in ["rId20", "rId21", "rId22", "rId23", "rId24"] {
        assert!(r.contains(kept), "{kept}: {r}");
    }
    assert!(old.part("customUI/customUI14.xml").unwrap().is_some() && old.part("extra/blob.bin").unwrap().is_some());
}

/// S2 off the sanitizer: `remove_unsafe_content` alone applies the closed list; the C# 0.9 entry point does not.
#[test]
fn s2_remove_unsafe_content_applies_the_root_list() {
    let extra = r#"<Relationship Id="rId24" Type="http://example.com/unknown" Target="extra/blob.bin"/>"#;
    let bytes = docx(&[
        ("[Content_Types].xml", ct(r#"<Default Extension="bin" ContentType="application/octet-stream"/>"#)),
        ("_rels/.rels", pkg_rels(extra)),
        ("word/document.xml", document("<w:p/>")),
        ("extra/blob.bin", "blob".to_owned()),
    ]);
    let run = |legacy: bool| {
        let mut d = DocxDocument::open(&bytes).unwrap();
        if legacy {
            sanitizer::remove_unsafe_content_csharp_09(&mut d, None).unwrap();
        } else {
            sanitizer::remove_unsafe_content(&mut d, None).unwrap();
        }
        Package::open(&d.save().unwrap(), &uo_opc::Limits::DEFAULT, &OpenOptions::default()).unwrap()
    };
    let now = run(false);
    assert!(!text(&now, "_rels/.rels").contains("rId24") && now.part("extra/blob.bin").unwrap().is_none());
    let old = run(true);
    assert!(text(&old, "_rels/.rels").contains("rId24") && old.part("extra/blob.bin").unwrap().is_some());
}

/// S2 lab (not a test; `tools/sec2-lab/word-root.ps1`): for every `word-*.docx` of `$UO_SEC2_S2_LAB` (Word's own
/// Transitional and Strict saves), adds a thumbnail (`thumb.jpeg` of the lab folder, else a PNG) and a sensitivity
/// label (allowed) and the removed kinds (both customUI versions, an add-in task pane, a signature origin, an unknown
/// type, an external relationship); writes each addition alone (`single/<name>-<kind>.docx`), all of them
/// (`dirty/<name>-dirty.docx`) and the sanitized files (`check/<name>-clean.docx` = `content`, `-clean-output` =
/// `output`, and the parity fixture `sanitizer-gaps`) for Word to open.
#[test]
#[ignore = "lab: writes the Word check files"]
fn s2_lab_write_word_check_files() {
    let Ok(dir) = std::env::var("UO_SEC2_S2_LAB") else { return };
    let dir = std::path::PathBuf::from(dir);
    std::fs::create_dir_all(dir.join("check")).unwrap();
    std::fs::create_dir_all(dir.join("dirty")).unwrap();
    let png: &[u8] = &[
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1F,
        0x15, 0xC4, 0x89, 0, 0, 0, 0x0A, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0, 1, 0, 0, 5, 0, 1, 0x0D, 0x0A, 0x2D, 0xB4, 0, 0, 0, 0,
        0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82,
    ];
    let ui = r#"<customUI xmlns="http://schemas.microsoft.com/office/2006/01/customui"><ribbon><tabs><tab id="uoT" label="Enable content"><group id="uoG" label="x"/></tab></tabs></ribbon></customUI>"#;
    let ui14 = r#"<customUI xmlns="http://schemas.microsoft.com/office/2009/07/customui"><ribbon><tabs><tab id="uoT14" label="Enable content"><group id="uoG14" label="x"/></tab></tabs></ribbon></customUI>"#;
    let panes = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><wetp:taskpanes xmlns:wetp="http://schemas.microsoft.com/office/webextensions/taskpanes/2010/11"><wetp:taskpane dockstate="right" visibility="0" width="350" row="4"><wetp:webextensionref xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId1"/></wetp:taskpane></wetp:taskpanes>"#;
    let we = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><we:webextension xmlns:we="http://schemas.microsoft.com/office/webextensions/webextension/2010/11" id="{6E7A2B5C-0000-4000-8000-000000000001}"><we:reference id="wa000000000" version="1.0.0.0" store="en-US" storeType="OMEX"/><we:alternateReferences/><we:properties/><we:bindings/><we:snapshot xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/></we:webextension>"#;
    let label = "http://schemas.microsoft.com/office/2020/02/relationships/classificationlabels";
    // the SEC2 parity fixture (S1-S5 probes and a root javascript: hyperlink), sanitized for Word as well
    let gaps = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/parity/d3/fixtures/sanitizer-gaps.docx");
    let mut d = DocxDocument::open(&std::fs::read(gaps).unwrap()).unwrap();
    sanitizer::sanitize(&mut d, &content()).unwrap();
    std::fs::write(dir.join("check").join("sanitizer-gaps-clean.docx"), d.save().unwrap()).unwrap();
    for entry in std::fs::read_dir(&dir).unwrap() {
        let path = entry.unwrap().path();
        let name = path.file_stem().unwrap().to_string_lossy().into_owned();
        if !name.starts_with("word-") || name.ends_with("-dirty") || path.extension().is_none_or(|e| e != "docx") {
            continue;
        }
        let bytes = std::fs::read(&path).unwrap();
        // a real thumbnail (PowerPoint's JPEG of a repository deck) when the lab has one, for the variants
        let jpeg = std::fs::read(dir.join("thumb.jpeg")).unwrap_or_else(|_| png.to_vec());
        let sigs = "application/vnd.openxmlformats-package.digital-signature-origin";
        let wer = rels(
            r#"<Relationship Id="rId1" Type="http://schemas.microsoft.com/office/2011/relationships/webextension" Target="webextension1.xml"/>"#,
        );
        // (name, root relationship, [Content_Types].xml entries, parts)
        type Extra<'a> = (&'a str, String, String, Vec<(&'a str, Vec<u8>)>);
        let extras: Vec<Extra> = vec![
            (
                "thumbnail-png",
                format!(r#"<Relationship Id="rIdT" Type="{PR}/metadata/thumbnail" Target="docProps/thumbnail.png"/>"#),
                r#"<Override PartName="/docProps/thumbnail.png" ContentType="image/png"/>"#.to_owned(),
                vec![("docProps/thumbnail.png", png.to_vec())],
            ),
            (
                "thumbnail",
                format!(r#"<Relationship Id="rIdT" Type="{PR}/metadata/thumbnail" Target="docProps/thumbnail.jpeg"/>"#),
                r#"<Default Extension="jpeg" ContentType="image/jpeg"/>"#.to_owned(),
                vec![("docProps/thumbnail.jpeg", jpeg.clone())],
            ),
            (
                "thumbnail-pngdefault",
                format!(r#"<Relationship Id="rIdT" Type="{PR}/metadata/thumbnail" Target="docProps/thumbnail.png"/>"#),
                r#"<Default Extension="png" ContentType="image/png"/>"#.to_owned(),
                vec![("docProps/thumbnail.png", png.to_vec())],
            ),
            (
                "label",
                format!(r#"<Relationship Id="rIdL" Type="{label}" Target="docMetadata/LabelInfo.xml"/>"#),
                r#"<Override PartName="/docMetadata/LabelInfo.xml" ContentType="application/vnd.ms-office.classificationlabels+xml"/>"#.to_owned(),
                vec![("docMetadata/LabelInfo.xml", LABEL.as_bytes().to_vec())],
            ),
            (
                "customui",
                r#"<Relationship Id="rIdU1" Type="http://schemas.microsoft.com/office/2006/relationships/ui/extensibility" Target="customUI/customUI.xml"/>"#.to_owned(),
                String::new(),
                vec![("customUI/customUI.xml", ui.as_bytes().to_vec())],
            ),
            (
                "customui14",
                r#"<Relationship Id="rIdU2" Type="http://schemas.microsoft.com/office/2007/relationships/ui/extensibility" Target="customUI/customUI14.xml"/>"#.to_owned(),
                String::new(),
                vec![("customUI/customUI14.xml", ui14.as_bytes().to_vec())],
            ),
            (
                "taskpanes",
                r#"<Relationship Id="rIdW" Type="http://schemas.microsoft.com/office/2011/relationships/webextensiontaskpanes" Target="word/webextensions/taskpanes.xml"/>"#.to_owned(),
                r#"<Override PartName="/word/webextensions/taskpanes.xml" ContentType="application/vnd.ms-office.webextensiontaskpanes+xml"/><Override PartName="/word/webextensions/webextension1.xml" ContentType="application/vnd.ms-office.webextension+xml"/>"#.to_owned(),
                vec![
                    ("word/webextensions/taskpanes.xml", panes.as_bytes().to_vec()),
                    ("word/webextensions/_rels/taskpanes.xml.rels", wer.into_bytes()),
                    ("word/webextensions/webextension1.xml", we.as_bytes().to_vec()),
                ],
            ),
            (
                "signature",
                format!(r#"<Relationship Id="rIdS" Type="{PR}/digital-signature/origin" Target="_xmlsignatures/origin.sigs"/>"#),
                format!(r#"<Override PartName="/_xmlsignatures/origin.sigs" ContentType="{sigs}"/>"#),
                vec![("_xmlsignatures/origin.sigs", Vec::new())],
            ),
            (
                "unknown",
                r#"<Relationship Id="rIdX" Type="http://example.com/uo/unknown" Target="extra/blob.bin"/>"#.to_owned(),
                r#"<Override PartName="/extra/blob.bin" ContentType="application/octet-stream"/>"#.to_owned(),
                vec![("extra/blob.bin", b"blob".to_vec())],
            ),
            (
                "external",
                format!(r#"<Relationship Id="rIdE" Type="{R}/hyperlink" Target="https://example.com/" TargetMode="External"/>"#),
                String::new(),
                Vec::new(),
            ),
        ];
        let build = |only: Option<&str>| {
            let mut p = Package::open(&bytes, &uo_opc::Limits::DEFAULT, &OpenOptions::default()).unwrap();
            let (mut r, mut t) = (String::new(), String::new());
            for (n, rel, ty, parts) in &extras {
                // (one thumbnail per package: the variants only alone)
                if only.is_some_and(|o| o != *n) || (only.is_none() && n.contains('-')) {
                    continue;
                }
                r.push_str(rel);
                t.push_str(ty);
                for (name, data) in parts {
                    p.set_part(*name, data.clone());
                }
            }
            let root = text(&p, "_rels/.rels").replace("</Relationships>", &format!("{r}</Relationships>"));
            let types = text(&p, "[Content_Types].xml").replace("</Types>", &format!("{t}</Types>"));
            p.set_part("_rels/.rels", root.into_bytes());
            p.set_part("[Content_Types].xml", types.into_bytes());
            p.save(&SaveOptions::default()).unwrap()
        };
        std::fs::create_dir_all(dir.join("single")).unwrap();
        for (n, ..) in &extras {
            std::fs::write(dir.join("single").join(format!("{name}-{n}.docx")), build(Some(n))).unwrap();
        }
        std::fs::write(dir.join("single").join(format!("{name}-none.docx")), build(Some(""))).unwrap();
        let dirty = build(None);
        std::fs::write(dir.join("dirty").join(format!("{name}-dirty.docx")), &dirty).unwrap();
        // (the Editing API opens Transitional WordprocessingML only: a Strict main part is refused)
        let mut d = match DocxDocument::open(&dirty) {
            Ok(d) => d,
            Err(e) => {
                eprintln!("{name}: not opened by the Editing API: {e:?}");
                continue;
            }
        };
        sanitizer::sanitize(&mut d, &content()).unwrap();
        let clean = d.save().unwrap();
        let out = Package::open(&clean, &uo_opc::Limits::DEFAULT, &OpenOptions::default()).unwrap();
        eprintln!("{name}: {}", text(&out, "_rels/.rels"));
        eprintln!("{name}: parts {:?}", out.part_names().collect::<Vec<_>>());
        std::fs::write(dir.join("check").join(format!("{name}-clean.docx")), &clean).unwrap();
        // the same sanitized without removing the personal metadata (the custom property stays for Word to read)
        let mut d = DocxDocument::open(&dirty).unwrap();
        sanitizer::sanitize(&mut d, &SanitizeOptions::output()).unwrap();
        std::fs::write(dir.join("check").join(format!("{name}-clean-output.docx")), d.save().unwrap()).unwrap();
    }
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
