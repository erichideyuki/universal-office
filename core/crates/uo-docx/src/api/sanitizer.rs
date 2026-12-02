//! C# `DocxSanitizer` / `DocxSanitizeOptions`: the cleaning of a .docx before storing received
//! content or delivering a generated document — the security boundary of the host (record
//! `uo-docx-d3.md`, "Security review of the sanitizer").
//!
//! Steps, in this order: revisions → metadata → headers/footers → sections → unsafe content →
//! fields → hyperlink fields → plugin inlines (two-phase) → customXml.

use super::custom_inlines::{self, CustomInline};
use super::document::DocxDocument;
use super::dom::{Dom, NS_NONE, NS_O, NS_V, NodeId, n};
use super::error::Result;
use super::fields::{self, DEFAULT_ALLOWED_FIELDS, DEFAULT_ALLOWED_SCHEMES, DEFAULT_OUTPUT_ALLOWED_FIELDS};
use super::net;
use super::ooxml::rel_types;
use super::paragraph_text::remove_if_empty;
use super::review;

/// What the sanitization does (C# `DocxSanitizeOptions`; use [`SanitizeOptions::content`] and
/// [`SanitizeOptions::output`]).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SanitizeOptions {
    pub accept_revisions: bool,
    pub remove_comments: bool,
    pub remove_macros: bool,
    pub remove_protection_and_attached_template: bool,
    pub remove_personal_metadata: bool,
    pub remove_headers_and_footers: bool,
    pub merge_sections: bool,
    pub remove_custom_xml: bool,
    pub remove_unsafe_content: bool,
    /// fields kept; the others become their cached result. `None` = fields untouched.
    pub allowed_fields: Option<Vec<String>>,
    pub allowed_hyperlink_schemes: Vec<String>,
    pub convert_hyperlink_fields: bool,
    /// plugin inlines are judged by the host (C# `IsCustomInlineValid` not null): the two-phase
    /// [`sanitize_begin`] lists them
    pub validate_custom_inlines: bool,
    /// The C# 0.9 behaviour of the findings S1-S5 (record `uo-docx-d3.md` §9 "SEC2"): hyperlink relationships
    /// checked only when external, the package relationships, VML `href`, the glossary and comments parts and
    /// unterminated fields left alone. For the parity replays against the frozen C# only; no product path sets it.
    #[doc(hidden)]
    pub csharp_09: bool,
}

impl Default for SanitizeOptions {
    fn default() -> Self {
        SanitizeOptions {
            accept_revisions: true,
            remove_comments: true,
            remove_macros: true,
            remove_protection_and_attached_template: true,
            remove_personal_metadata: false,
            remove_headers_and_footers: false,
            merge_sections: false,
            remove_custom_xml: false,
            remove_unsafe_content: true,
            allowed_fields: Some(DEFAULT_ALLOWED_FIELDS.iter().map(|s| (*s).to_owned()).collect()),
            allowed_hyperlink_schemes: DEFAULT_ALLOWED_SCHEMES.iter().map(|s| (*s).to_owned()).collect(),
            convert_hyperlink_fields: true,
            validate_custom_inlines: false,
            csharp_09: false,
        }
    }
}

impl SanitizeOptions {
    /// Received content (uploaded, to store or apply to a template): revision, metadata,
    /// headers/footers, sections, unsafe content, fields and customXml.
    pub fn content() -> Self {
        SanitizeOptions {
            remove_personal_metadata: true,
            remove_headers_and_footers: true,
            merge_sections: true,
            remove_custom_xml: true,
            ..SanitizeOptions::default()
        }
    }

    /// A document generated from a template: revision, unsafe content and fields (the wider
    /// output list); headers, sections and metadata stay.
    pub fn output() -> Self {
        SanitizeOptions {
            allowed_fields: Some(DEFAULT_OUTPUT_ALLOWED_FIELDS.iter().map(|s| (*s).to_owned()).collect()),
            ..SanitizeOptions::default()
        }
    }
}

/// Between the two phases of a sanitization with host validation: the plugin inlines to judge.
#[derive(Debug, Clone)]
#[must_use = "finish the sanitization with the host's verdicts"]
pub struct SanitizeStage {
    inlines: Vec<CustomInline>,
    remove_custom_xml: bool,
}

impl SanitizeStage {
    /// The inlines to judge, in document order: `(type, json)` of each.
    pub fn inlines(&self) -> &[CustomInline] {
        &self.inlines
    }

    /// Applies the verdicts (one per inline: false unwraps it) and the remaining steps.
    pub fn finish(self, doc: &mut DocxDocument, verdicts: &[bool]) -> Result<usize> {
        let unwrapped = custom_inlines::unwrap_where(doc, &self.inlines, verdicts)?;
        if self.remove_custom_xml {
            remove_custom_xml(doc)?;
        }
        doc.mark_changed();
        Ok(unwrapped)
    }
}

/// Runs the steps up to the plugin-inline validation and lists the inlines to judge (empty when
/// the options do not validate).
pub fn sanitize_begin(doc: &mut DocxDocument, options: &SanitizeOptions) -> Result<SanitizeStage> {
    if options.accept_revisions {
        review::accept_all_revisions(doc)?;
        review::disable_track_changes(doc)?;
    }
    if options.remove_comments {
        review::remove_comments(doc)?;
    }
    if options.remove_macros {
        review::remove_macros(doc)?;
    }
    if options.remove_protection_and_attached_template {
        review::remove_protection(doc)?;
        review::remove_attached_template(doc)?;
    }
    if options.remove_personal_metadata {
        doc.properties().remove_personal_metadata()?;
    }
    if options.remove_headers_and_footers {
        remove_headers_and_footers(doc)?;
    }
    if options.merge_sections {
        merge_sections(doc)?;
    }
    let schemes: Vec<&str> = options.allowed_hyperlink_schemes.iter().map(String::as_str).collect();
    if options.remove_unsafe_content {
        remove_unsafe(doc, &schemes, options.csharp_09)?;
    }
    if let Some(allowed) = &options.allowed_fields {
        let a: Vec<&str> = allowed.iter().map(String::as_str).collect();
        if options.csharp_09 {
            fields::replace_disallowed_with_result(doc, Some(&a), Some(&schemes))?;
        } else {
            // S4: the glossary and comments parts too; S5: fields that never close become plain text, the
            // instruction included (what Word shows and saves; ECMA-376 17.16.18 generates no field for them)
            let stories = sanitized_stories(doc)?;
            fields::replace_disallowed_in(doc, &stories, &a, &schemes)?;
            for (part, root) in &stories {
                fields::unterminated_to_text(doc, *root, part)?;
            }
        }
    }
    if options.convert_hyperlink_fields {
        fields::convert_hyperlink_fields(doc, Some(&schemes))?;
    }
    let inlines = if options.validate_custom_inlines { custom_inlines::find(doc, None)? } else { Vec::new() };
    Ok(SanitizeStage { inlines, remove_custom_xml: options.remove_custom_xml })
}

/// The one-shot sanitization (every plugin inline judged valid when the options ask for
/// validation: use [`sanitize_begin`] to judge them).
pub fn sanitize(doc: &mut DocxDocument, options: &SanitizeOptions) -> Result<()> {
    let stage = sanitize_begin(doc, options)?;
    let verdicts = vec![true; stage.inlines.len()];
    stage.finish(doc, &verdicts)?;
    Ok(())
}

/// Removes the headers and footers of every section (references; the parts go at save).
pub fn remove_headers_and_footers(doc: &mut DocxDocument) -> Result<()> {
    let root = doc.main_root()?;
    let dom = doc.dom_mut();
    for sect in dom.descendants_named(root, n::sectPr) {
        let refs: Vec<NodeId> = dom.elements(sect).filter(|&e| dom.is_any(e, &[n::headerReference, n::footerReference])).collect();
        for r in refs {
            dom.remove_if_attached(r);
        }
    }
    doc.mark_changed();
    Ok(())
}

/// Merges every section into the last one: the section breaks (`w:sectPr` in paragraphs) leave.
pub fn merge_sections(doc: &mut DocxDocument) -> Result<()> {
    let body = doc.body()?;
    let dom = doc.dom_mut();
    let breaks: Vec<NodeId> =
        dom.descendants_named(body, n::sectPr).into_iter().filter(|&s| dom.parent(s).is_some_and(|p| dom.is(p, n::pPr))).collect();
    for s in breaks {
        dom.remove(s)?;
    }
    doc.mark_changed();
    Ok(())
}

/// Removes the custom XML data (`customXml/`) and the relationships to it.
pub fn remove_custom_xml(doc: &mut DocxDocument) -> Result<()> {
    for part in doc.part_names() {
        if net::starts_with_ignore_case(&part, "customXml/") && !net::ends_with_ignore_case(&part, ".rels") {
            doc.delete_part(&part)?;
        }
    }
    for part in doc.part_names().into_iter().filter(|p| net::ends_with_ignore_case(p, ".rels")) {
        let Some(d) = doc.try_xml(&part)? else { continue };
        let dom = doc.dom_mut();
        let Some(root) = dom.root(d) else { continue };
        let doomed: Vec<NodeId> = dom
            .elements_named(root, n::Relationship)
            .into_iter()
            .filter(|&r| {
                rel_types::is(dom.attr(r, n::Type).unwrap_or(""), "customXml")
                    || net::contains_ignore_case(dom.attr(r, n::Target).unwrap_or(""), "customXml/")
            })
            .collect();
        for r in doomed {
            dom.remove_if_attached(r);
        }
    }
    doc.mark_changed();
    Ok(())
}

const UNSAFE_RELATIONSHIP_TYPES: &[&str] = &[
    "oleObject",
    "package",
    "aFChunk",
    "control",
    "subDocument",
    "attachedTemplate",
    "frame",
    "vbaProject",
    "activeXControlBinary",
    "activeXControl",
];

/// The relationship types the package root (`_rels/.rels`) keeps (S2, gate SEC2 answer (b) of 2026-12-01: a
/// closed list; every other root relationship goes, external ones included, and the parts only it reached are
/// collected at save). Compared ASCII-case-insensitively, as the API itself resolves the main part and the
/// properties. Sources: ECMA-376 Part 2 (OPC) for the `package/2006` types, which Transitional and Strict share;
/// ECMA-376 Part 1 (the Strict `purl.oclc.org` spellings) and Part 4 (the Transitional `2006` ones); the Open XML
/// SDK Strict→Transitional table (`OpenXmlNamespaceResolver.cs`); [MS-OI29500] "Sensitivity Label Information
/// Part" for `classificationlabels`; Word 365's own Transitional and Strict saves (record `uo-docx-d3.md` §9
/// "S2 as built").
pub const PACKAGE_ROOT_ALLOWED_TYPES: &[&str] = &[
    // main document: Transitional, Strict
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument",
    "http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument",
    // core properties (OPC; the ECMA-376 1st edition spelling, which Apache POI and LibreOffice also read; the
    // Strict spelling LibreOffice reads)
    "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties",
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships/metadata/core-properties",
    "http://purl.oclc.org/ooxml/officeDocument/relationships/metadata/core-properties",
    // extended (application) properties: Transitional, Strict
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties",
    "http://purl.oclc.org/ooxml/officeDocument/relationships/extendedProperties",
    // custom properties: Transitional, Strict
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties",
    "http://purl.oclc.org/ooxml/officeDocument/relationships/customProperties",
    // thumbnail: OPC, Strict
    "http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail",
    "http://purl.oclc.org/ooxml/officeDocument/relationships/metadata/thumbnail",
    // sensitivity label (`docMetadata/LabelInfo.xml`): one spelling, Microsoft's namespace in both conformance classes
    "http://schemas.microsoft.com/office/2020/02/relationships/classificationlabels",
];

/// Whether the package root keeps a relationship of this type (S2).
pub fn is_allowed_root_relationship_type(rel_type: &str) -> bool {
    PACKAGE_ROOT_ALLOWED_TYPES.iter().any(|t| net::eq_ignore_case(t, rel_type))
}

fn is_unsafe_element(dom: &Dom, e: NodeId) -> bool {
    dom.is_any(e, &[n::object, n::control, n::altChunk, n::subDoc])
        || (dom.is(e, n::o_OLEObject) && dom.parent(e).is_some_and(|p| dom.is(p, n::pict)))
}

/// Removes OLE objects, ActiveX controls, altChunk, subdocuments, frames and their
/// relationships; external relationships stay only as hyperlinks with an allowed scheme (a
/// forbidden hyperlink becomes text, other external references leave). Every hyperlink
/// relationship is checked by its target's scheme whatever its mode (S1), the package root keeps
/// only the types of [`PACKAGE_ROOT_ALLOWED_TYPES`], internal (S2), VML `href`/`o:href` keep only allowed URLs and internal anchors (S3),
/// and the glossary and comments parts are swept like the stories (S4) - record `uo-docx-d3.md` 9.
pub fn remove_unsafe_content(doc: &mut DocxDocument, allowed_schemes: Option<&[&str]>) -> Result<()> {
    remove_unsafe(doc, allowed_schemes.unwrap_or(DEFAULT_ALLOWED_SCHEMES), false)
}

/// [`remove_unsafe_content`] as the C# 0.9 did it (the parity replays only).
#[doc(hidden)]
pub fn remove_unsafe_content_csharp_09(doc: &mut DocxDocument, allowed_schemes: Option<&[&str]>) -> Result<()> {
    remove_unsafe(doc, allowed_schemes.unwrap_or(DEFAULT_ALLOWED_SCHEMES), true)
}

/// The story parts the sanitizer sweeps: the main document, headers, footers, notes, and (S4) the
/// glossary document (building blocks, which Word inserts from Quick Parts) and the comments.
fn sanitized_stories(doc: &mut DocxDocument) -> Result<Vec<(String, NodeId)>> {
    let mut out = doc.stories(true, true)?;
    let main = doc.main_part_path().to_owned();
    for rel in doc.get_relationships(&main)? {
        if !(rel_types::is(&rel.rel_type, "glossaryDocument") || rel_types::is(&rel.rel_type, "comments")) {
            continue;
        }
        let Some(target) = doc.resolve_target(&main, &rel) else { continue };
        if out.iter().any(|(p, _)| net::eq_ignore_case(p, &target)) {
            continue;
        }
        if let Some(root) = doc.root_of(&target)? {
            out.push((target, root));
        }
    }
    Ok(out)
}

/// Whether `target` names a URI scheme (`scheme:` first): an absolute URI, which an internal
/// relationship must not be (OPC: internal targets are relative references).
fn has_scheme(target: &str) -> bool {
    let t = net::trim_start(target);
    let Some(colon) = t.find(':') else { return false };
    let scheme = t.get(..colon).unwrap_or("");
    scheme.chars().next().is_some_and(|c| c.is_ascii_alphabetic())
        && scheme.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'))
}

/// A VML shape link kept by S3: an internal anchor (`#bookmark`) or an absolute URL with an allowed scheme.
fn is_allowed_vml_href(value: &str, schemes: &[&str]) -> bool {
    net::trim_start(value).starts_with('#') || fields::is_allowed_url(net::trim(value), schemes)
}

fn remove_unsafe(doc: &mut DocxDocument, schemes: &[&str], csharp_09: bool) -> Result<()> {
    let schemes: Vec<&str> = schemes.to_vec();
    let stories = if csharp_09 { doc.stories(true, true)? } else { sanitized_stories(doc)? };
    for (_, root) in stories {
        let dom = doc.dom_mut();
        if !csharp_09 {
            // S3: legacy VML shape links (`href`, `o:href`) outside the allowed schemes go
            for e in dom.descendants(root) {
                if dom.ns_of(e) != NS_V && dom.ns_of(e) != NS_O {
                    continue;
                }
                dom.remove_attrs_where(e, |d, a| {
                    let ns = d.name_ns(a.name);
                    (ns == NS_NONE || ns == NS_O) && d.local(a.name) == "href" && !is_allowed_vml_href(&a.value, &schemes)
                });
            }
        }
        let found: Vec<NodeId> = dom.descendants(root).into_iter().filter(|&e| is_unsafe_element(dom, e)).collect();
        for e in found {
            let Some(run) = dom.parent(e) else { continue };
            let target = if dom.ns_of(e) == super::dom::NS_O || (dom.is(e, n::control) && dom.is(run, n::pict)) { run } else { e };
            let container = dom.parent(target);
            dom.remove(target)?;
            if let Some(c) = container {
                remove_if_empty(dom, c);
            }
        }
    }
    if let Some(ws) = doc.main_related_part("webSettings")? {
        let d = doc.xml(&ws)?;
        let dom = doc.dom_mut();
        if let Some(root) = dom.root(d) {
            let framesets: Vec<NodeId> = dom.elements_named(root, n::frameset);
            for f in framesets {
                dom.remove_if_attached(f);
            }
        }
    }
    let mut sources = doc.part_names();
    if !csharp_09 {
        // S2: the package's own relationships (`_rels/.rels`), against the closed list (`root_not_allowed`)
        sources.push(String::new());
    }
    for part in sources {
        if net::ends_with_ignore_case(&part, ".rels") || part == "[Content_Types].xml" {
            continue;
        }
        let rels = doc.get_relationships(&part)?;
        let mut removed: Vec<String> = Vec::new();
        for rel in rels {
            let unsafe_type = UNSAFE_RELATIONSHIP_TYPES.iter().any(|t| net::eq_ignore_case(t, rel_types::last(&rel.rel_type)));
            let hyperlink = rel_types::is(&rel.rel_type, "hyperlink");
            let external_not_allowed = rel.external && !(hyperlink && fields::is_allowed_url(&rel.target, &schemes));
            // S1: an internal hyperlink relationship whose target is an absolute URI is checked like an external one
            let internal_url_not_allowed =
                !csharp_09 && !rel.external && hyperlink && has_scheme(&rel.target) && !fields::is_allowed_url(&rel.target, &schemes);
            // S2: the package root keeps only the closed list, internal (customUI, add-in task panes, signature
            // origin, unknown types and every external relationship go)
            let root_not_allowed = !csharp_09 && part.is_empty() && (rel.external || !is_allowed_root_relationship_type(&rel.rel_type));
            if !unsafe_type && !external_not_allowed && !internal_url_not_allowed && !root_not_allowed {
                continue;
            }
            doc.remove_relationship(&part, &rel.id)?;
            if !removed.contains(&rel.id) {
                removed.push(rel.id);
            }
        }
        if !removed.is_empty() && !part.is_empty() {
            drop_references(doc, &part, &removed)?;
        }
    }
    doc.mark_changed();
    Ok(())
}

/// Takes out of the part's XML what pointed to removed relationships.
fn drop_references(doc: &mut DocxDocument, part: &str, removed: &[String]) -> Result<()> {
    let d = match doc.xml(part) {
        Ok(d) => d,
        Err(super::error::ApiError { kind: super::error::ErrorKind::Xml, .. }) => return Ok(()),
        Err(e) => return Err(e),
    };
    let dom = doc.dom_mut();
    let Some(root) = dom.root(d) else { return Ok(()) };
    let is_removed = |dom: &Dom, e: NodeId| removed.iter().any(|r| r == dom.attr(e, n::r_id).unwrap_or(""));
    let hs: Vec<NodeId> = dom.descendants_named(root, n::hyperlink).into_iter().filter(|&h| is_removed(dom, h)).collect();
    for h in hs {
        let kids = dom.children(h).to_vec();
        dom.replace_with(h, &kids)?;
    }
    let clicks: Vec<NodeId> = dom
        .descendants(root)
        .into_iter()
        .filter(|&e| matches!(dom.local_of(e), "hlinkClick" | "hlinkHover") && is_removed(dom, e))
        .collect();
    for e in clicks {
        dom.remove(e)?;
    }
    // settings that only exist with the relationship (attached template, mail merge)
    let settings: Vec<NodeId> = dom
        .descendants(root)
        .into_iter()
        .filter(|&e| dom.is_any(e, &[n::attachedTemplate, n::dataSource, n::headerSource]) && is_removed(dom, e))
        .collect();
    for e in settings {
        let mail = dom.ancestor(e, n::mailMerge);
        dom.remove(mail.unwrap_or(e))?;
    }
    for el in dom.descendants(root) {
        dom.remove_attrs_where(el, |d, a| (d.name_ns(a.name) == super::dom::NS_R || a.name == n::o_relid) && removed.contains(&a.value));
    }
    Ok(())
}
