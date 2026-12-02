//! C# `DocxText`: find, replace and extract text, per paragraph (as Word does); a replacement
//! takes the formatting of the first unit found. The `Regex` overloads are not ported (U13);
//! the one regex the API uses itself (`#\{[A-Za-z0-9]+\}`) is a hand matcher.

use super::cancel::Cancel;
use super::document::DocxDocument;
use super::dom::{Dom, NodeId, n};
use super::error::{ApiError, Result};
use super::net;
use super::ooxml;
use super::paragraph_text::{self as pt, ParagraphText};
use super::replace_engine::{self, Growth, With};
use super::structure::is_block;

/// Where to search.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum TextScope {
    /// body, headers, footers and notes (DocIO's Replace)
    #[default]
    Document,
    /// the main part only (tables and text boxes included)
    Body,
}

/// The template parameter form `#{Name}`.
pub fn parameter(name: &str) -> String {
    format!("#{{{name}}}")
}

fn roots(doc: &mut DocxDocument, scope: TextScope) -> Result<Vec<NodeId>> {
    Ok(story_roots(doc, scope)?.into_iter().map(|(_, r)| r).collect())
}

/// The roots to search, with their part names.
fn story_roots(doc: &mut DocxDocument, scope: TextScope) -> Result<Vec<(String, NodeId)>> {
    Ok(match scope {
        TextScope::Body => {
            let root = doc.main_root()?;
            vec![(doc.main_part_path().to_owned(), root)]
        }
        TextScope::Document => doc.stories(true, true)?,
    })
}

/// Replaces every occurrence of `find` (`None` replacement = empty); returns how many.
pub fn replace(
    doc: &mut DocxDocument,
    find: &str,
    replacement: Option<&str>,
    case_sensitive: bool,
    whole_word: bool,
    scope: TextScope,
) -> Result<usize> {
    replace_with_cancel(doc, find, replacement, case_sensitive, whole_word, scope, Cancel::NONE)
}

/// [`replace`] that stops when `cancel` is raised (S7): checked before each paragraph and each
/// occurrence and inside the walks of one occurrence; a cancelled call fails with
/// `ErrorKind::Cancelled` and leaves the document as it was ([`DocxDocument::all_or_nothing`]).
///
/// S7 "Linear + Teto": the occurrences are found first (nothing changes yet); when what they
/// would add to a part exceeds the document's limits the call fails with `LimitExceeded` (the
/// edit cap, [`DocxDocument::check_edit_growth`]) and changes nothing; then each paragraph is
/// rewritten once, in work linear in the paragraph and its occurrences, giving the tree the 0.9
/// path gave ([`super::replace_engine`]).
pub fn replace_with_cancel(
    doc: &mut DocxDocument,
    find: &str,
    replacement: Option<&str>,
    case_sensitive: bool,
    whole_word: bool,
    scope: TextScope,
    cancel: Cancel,
) -> Result<usize> {
    if find.is_empty() {
        return Err(ApiError::argument("The value cannot be an empty string. (Parameter 'find')"));
    }
    doc.all_or_nothing_if(cancel, |doc| {
        let replacement = replacement.unwrap_or("");
        let plans = plan(doc, scope, &[find], case_sensitive, whole_word, cancel)?;
        let repl = net::units(&ooxml::remove_invalid_chars(replacement));
        let growth: Vec<(String, Growth)> = plans.iter().map(|s| (s.part.clone(), s.text_growth(0, &repl))).collect();
        doc.check_edit_growth(&growth)?;
        let mut count = 0;
        for story in &plans {
            for para in &story.paras {
                cancel.check()?;
                let Some(matches) = para.hits.first() else { continue };
                replace_engine::replace_all(doc.dom_mut(), &para.text, matches, With::Text(replacement), cancel)?;
                count += matches.len();
            }
        }
        Ok(count)
    })
}

/// The paragraphs of one story with occurrences of a call's needles, found before anything
/// changes (S7): the text of each (reused by the replace — a paragraph changes only when its own
/// turn comes) and the occurrences of each needle in it.
pub(crate) struct StoryPlan {
    pub part: String,
    pub paras: Vec<ParaPlan>,
}

pub(crate) struct ParaPlan {
    pub text: ParagraphText,
    /// the occurrences of each needle, in the order of the needles
    pub hits: Vec<Vec<(usize, usize)>>,
}

impl StoryPlan {
    /// What replacing the occurrences of needle `k` by `repl` (invalid characters removed) adds
    /// to the part.
    pub(crate) fn text_growth(&self, k: usize, repl: &[u16]) -> Growth {
        let mut g = Growth::default();
        for para in &self.paras {
            for &(s, l) in para.hits.get(k).map_or(&[][..], Vec::as_slice) {
                g.add(replace_engine::text_growth(repl, para.text.text.get(s..s + l).unwrap_or(&[])));
            }
        }
        g
    }
}

/// Finds the occurrences of the needles in every paragraph of the scope (the 0.9 search, per
/// paragraph, left to right) and keeps the paragraphs that have some.
pub(crate) fn plan(
    doc: &mut DocxDocument,
    scope: TextScope,
    needles: &[&str],
    case_sensitive: bool,
    whole_word: bool,
    cancel: Cancel,
) -> Result<Vec<StoryPlan>> {
    let mut out = Vec::new();
    for (part, root) in story_roots(doc, scope)? {
        let dom = doc.dom();
        let mut paras = Vec::new();
        for p in pt::paragraphs(dom, root) {
            cancel.check()?;
            let text = ParagraphText::build_with_cancel(dom, p, cancel)?;
            let mut hits = Vec::with_capacity(needles.len());
            for needle in needles {
                hits.push(text.find_with_cancel(needle, case_sensitive, whole_word, cancel)?);
            }
            if hits.iter().any(|h| !h.is_empty()) {
                paras.push(ParaPlan { text, hits });
            }
        }
        out.push(StoryPlan { part, paras });
    }
    Ok(out)
}

/// Replaces the parameter `#{name}` (case-insensitive, whole word).
pub fn replace_parameter(doc: &mut DocxDocument, name: &str, value: Option<&str>) -> Result<usize> {
    replace_parameter_with_cancel(doc, name, value, Cancel::NONE)
}

/// [`replace_parameter`] that stops when `cancel` is raised (as [`replace_with_cancel`]).
pub fn replace_parameter_with_cancel(doc: &mut DocxDocument, name: &str, value: Option<&str>, cancel: Cancel) -> Result<usize> {
    replace_with_cancel(doc, &parameter(name), value, false, true, TextScope::Document, cancel)
}

/// Replaces several parameters, in order.
pub fn replace_parameters(doc: &mut DocxDocument, parameters: &[(&str, Option<&str>)]) -> Result<usize> {
    replace_parameters_with_cancel(doc, parameters, Cancel::NONE)
}

/// [`replace_parameters`] that stops when `cancel` is raised; a cancel undoes the parameters
/// already replaced by this call too (the whole call is one unit).
///
/// Each parameter is a pass over the document, in order, as in 0.9 (a value holding a later
/// parameter gets replaced by it). The paragraphs are read once: one that no earlier parameter
/// changed keeps the occurrences found at the start, one that changed is searched again. The
/// edit cap is checked for all the parameters before anything changes, with the occurrences
/// found at the start, and again before each parameter with what earlier values added.
pub fn replace_parameters_with_cancel(doc: &mut DocxDocument, parameters: &[(&str, Option<&str>)], cancel: Cancel) -> Result<usize> {
    doc.all_or_nothing_if(cancel, |doc| {
        let names: Vec<String> = parameters.iter().map(|(k, _)| parameter(k)).collect();
        let needles: Vec<&str> = names.iter().map(String::as_str).collect();
        let mut plans = plan(doc, TextScope::Document, &needles, false, true, cancel)?;
        let repls: Vec<Vec<u16>> = parameters.iter().map(|(_, v)| net::units(&ooxml::remove_invalid_chars(v.unwrap_or("")))).collect();
        let upfront: Vec<(String, Growth)> = plans
            .iter()
            .map(|s| {
                let mut g = Growth::default();
                for (k, r) in repls.iter().enumerate() {
                    g.add(s.text_growth(k, r));
                }
                (s.part.clone(), g)
            })
            .collect();
        doc.check_edit_growth(&upfront)?;
        let mut so_far: Vec<(String, Growth)> = plans.iter().map(|s| (s.part.clone(), Growth::default())).collect();
        let mut changed: Vec<Vec<bool>> = plans.iter().map(|s| vec![false; s.paras.len()]).collect();
        let mut total = 0;
        for (k, (needle, (_, value))) in needles.iter().zip(parameters).enumerate() {
            if k > 0 {
                for (story, flags) in plans.iter_mut().zip(&changed) {
                    for (para, _) in story.paras.iter_mut().zip(flags).filter(|(_, was)| **was) {
                        cancel.check()?;
                        para.text = ParagraphText::build_with_cancel(doc.dom(), para.text.paragraph, cancel)?;
                        let hits = para.text.find_with_cancel(needle, false, true, cancel)?;
                        if let Some(h) = para.hits.get_mut(k) {
                            *h = hits;
                        }
                    }
                }
                let repl = repls.get(k).map_or(&[][..], Vec::as_slice);
                for (story, (_, g)) in plans.iter().zip(so_far.iter_mut()) {
                    g.add(story.text_growth(k, repl));
                }
                doc.check_edit_growth(&so_far)?;
            } else {
                let repl = repls.first().map_or(&[][..], Vec::as_slice);
                for (story, (_, g)) in plans.iter().zip(so_far.iter_mut()) {
                    g.add(story.text_growth(0, repl));
                }
            }
            for (story, flags) in plans.iter().zip(changed.iter_mut()) {
                for (para, flag) in story.paras.iter().zip(flags.iter_mut()) {
                    let Some(matches) = para.hits.get(k).filter(|m| !m.is_empty()) else { continue };
                    cancel.check()?;
                    replace_engine::replace_all(doc.dom_mut(), &para.text, matches, With::Text(value.unwrap_or("")), cancel)?;
                    *flag = true;
                    total += matches.len();
                }
            }
        }
        Ok(total)
    })
}

/// Replaces the occurrences of `find` in one paragraph (the row template's per-cell replace).
pub(crate) fn replace_in_paragraph(
    dom: &mut Dom,
    p: NodeId,
    find: &str,
    replacement: &str,
    case_sensitive: bool,
    whole_word: bool,
    cancel: Cancel,
) -> Result<usize> {
    let text = ParagraphText::build_with_cancel(dom, p, cancel)?;
    let matches = text.find_with_cancel(find, case_sensitive, whole_word, cancel)?;
    replace_engine::replace_all(dom, &text, &matches, With::Text(replacement), cancel)?;
    Ok(matches.len())
}

/// `Replace(paragraph, AnyParameter, replacement)`.
pub(crate) fn replace_any_parameter(dom: &mut Dom, p: NodeId, replacement: &str, cancel: Cancel) -> Result<usize> {
    let text = ParagraphText::build_with_cancel(dom, p, cancel)?;
    let matches = text.find_any_parameter();
    replace_engine::replace_all(dom, &text, &matches, With::Text(replacement), cancel)?;
    Ok(matches.len())
}

/// Does the text occur in some paragraph?
pub fn contains(doc: &mut DocxDocument, find: &str, case_sensitive: bool, whole_word: bool, scope: TextScope) -> Result<bool> {
    for root in roots(doc, scope)? {
        for p in pt::paragraphs(&doc.dom, root) {
            if !ParagraphText::build(&doc.dom, p).find(find, case_sensitive, whole_word).is_empty() {
                return Ok(true);
            }
        }
    }
    Ok(false)
}

/// The paragraphs containing the text, in document order (body first).
pub(crate) fn find_paragraphs(
    doc: &mut DocxDocument,
    find: &str,
    case_sensitive: bool,
    whole_word: bool,
    scope: TextScope,
) -> Result<Vec<NodeId>> {
    let mut out = Vec::new();
    for root in roots(doc, scope)? {
        for p in pt::paragraphs(&doc.dom, root) {
            if !ParagraphText::build(&doc.dom, p).find(find, case_sensitive, whole_word).is_empty() {
                out.push(p);
            }
        }
    }
    Ok(out)
}

/// Removes the paragraphs containing any of the texts (the only block of a cell or text box
/// is emptied instead); returns how many.
pub fn remove_paragraphs_containing(
    doc: &mut DocxDocument,
    texts: &[&str],
    case_sensitive: bool,
    whole_word: bool,
    scope: TextScope,
) -> Result<usize> {
    let mut count = 0;
    for root in roots(doc, scope)? {
        for p in pt::paragraphs(&doc.dom, root) {
            if doc.dom.parent(p).is_none() {
                continue;
            }
            let text = ParagraphText::build(&doc.dom, p);
            if !texts.iter().any(|t| !text.find(t, case_sensitive, whole_word).is_empty()) {
                continue;
            }
            remove_paragraph(&mut doc.dom, p)?;
            count += 1;
        }
    }
    Ok(count)
}

/// Removes the paragraph; the only block of its container keeps an empty paragraph with the
/// same properties.
pub(crate) fn remove_paragraph(dom: &mut Dom, p: NodeId) -> Result<()> {
    if let Some(parent) = dom.parent(p)
        && !dom.is(parent, n::body)
        && !dom.elements_before(p).into_iter().any(|e| is_block(dom, e))
        && !dom.elements_after(p).into_iter().any(|e| is_block(dom, e))
    {
        let doomed: Vec<NodeId> = dom.elements(p).filter(|&e| !dom.is(e, n::pPr)).collect();
        for e in doomed {
            dom.remove_if_attached(e);
        }
        return Ok(());
    }
    dom.remove(p)
}

/// Plain text: one paragraph per line (CRLF), tab `\t`, line break `\n`; tables cell by cell;
/// text boxes after their paragraph; plugin inlines by their fallback text; field codes and
/// deleted text left out.
pub fn get_plain_text(doc: &mut DocxDocument, include_headers_and_footers: bool) -> Result<String> {
    let mut out = String::new();
    for (_, root) in doc.stories(include_headers_and_footers, false)? {
        let dom = &doc.dom;
        for p in pt::paragraphs(dom, root) {
            if dom.ancestors(p).into_iter().any(|a| dom.is(a, n::mc_Fallback) || dom.is(a, n::del)) {
                continue;
            }
            if !out.is_empty() {
                out.push_str("\r\n");
            }
            out.push_str(&pt::plain_text(dom, p));
        }
    }
    Ok(out)
}
