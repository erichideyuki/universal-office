//! Editing sessions: the same commands Word was given (`!steps`), and the body it saved after them (`!office`).
//!
//! ```text
//! track on             select P:O P:O       type TEXT        enter        backspace     delete
//! bold                 italic               underline       size 16          font Arial   color FF0000
//! align center         left 720             after 480        line 360     style ID
//! accept N             reject N             accept-all       reject-all   bullet      tab           break
//! ```
//!
//! Ids, dates and revision-save ids are not compared, nor is a run Word leaves in two pieces with the same properties.

use uo_docx::session::ops::format::{ColorArg, FormatCmd, RunToggle};
use uo_docx::session::ops::lists::ListCmd;
use uo_docx::session::ops::paragraph::{IndentPatch, ParagraphCmd};
use uo_docx::session::ops::revision_cmds::RevisionCmd;
use uo_docx::session::ops::settings::SettingsCmd;
use uo_docx::session::ops::styles::StyleCmd;
use uo_docx::session::ops::tables::formula::{FormulaEnv, formula_instr, formula_result_text};
use uo_docx::session::ops::tables::table_ops::{NewTableOptions, new_table};
use uo_docx::session::ops::text::TextCmd;
use uo_docx::session::{ClipboardRing, Command, DocPosition, ExecCx, FixedEnv, OpenOptions, Session, SessionOptions};
use uo_docx::view::{DocRef, DocView, FieldScope, HyphenCandidate, HyphenSkips, LayoutError, LayoutErrorKind, LayoutOracle, RunRef};
use uo_docx::word::LocalDateTime;
use uo_opc::xml::{Element, Node};
use uo_testkit::corpus::Case;

use super::dump::unlike;
use super::wordx::part;
use crate::Outcome;

fn no_layout() -> LayoutError {
    LayoutError { kind: LayoutErrorKind::Internal, detail: "a step asked for the layout".into() }
}

/// None of the commands asks for the layout.
struct NoLayout;

impl LayoutOracle for NoLayout {
    fn field_values(&mut self, _: DocView<'_>, _: &FieldScope) -> Result<Vec<(RunRef, uo_docx::text::Utf16)>, LayoutError> {
        Err(no_layout())
    }
    fn next_hyphenation(&mut self, _: DocView<'_>, _: &DocRef, _: &HyphenSkips) -> Result<Option<HyphenCandidate>, LayoutError> {
        Err(no_layout())
    }
}

fn options() -> OpenOptions {
    OpenOptions { session: SessionOptions { author: "Eric Kono".into(), ..Default::default() }, ..Default::default() }
}

/// An `.odt` as the editor saves it in `.docx`.
pub fn odt_as_docx(bytes: &[u8]) -> Result<uo_opc::Package, String> {
    let mut s = Session::open_odt(bytes, options(), Box::new(FixedEnv::default())).map_err(|e| format!("{e:?}"))?;
    super::open(s.save_docx().map_err(|e| e.to_string())?)
}

pub fn check(case: &Case) -> Result<Outcome, String> {
    let mut s = Session::open(case.zip(), options(), Box::new(FixedEnv::default())).map_err(|e| format!("{e:?}"))?;
    let mut clipboard = ClipboardRing::default();
    for step in case.record("steps").unwrap_or_default().lines().filter(|l| !l.is_empty()) {
        let command = command(step).ok_or_else(|| format!("not a step: {step}"))?;
        let mut cx = ExecCx { layout: &mut NoLayout, clipboard: &mut clipboard };
        s.exec(command, &mut cx).map_err(|e| format!("{step}: {e:?}"))?;
    }
    let pkg = super::open(s.save_docx().map_err(|e| e.to_string())?)?;
    let ours = part(&pkg, "word/document.xml")?.ok_or("no document")?;
    let word = format!("<w:body>{}</w:body>", uo_jsnum::text::trim_end(case.record("office").ok_or("no !office record")?));
    let options = uo_opc::xml::ParseOptions { raw_capture: &[], ..uo_docx::read::DOCX };
    let word = uo_opc::xml::parse(word, &options).map_err(|e| format!("!office: {e}"))?;
    let (word, ours) = (body(word.root()), body(ours.root().first_child("w:body").ok_or("no w:body")?));
    let mut out = Outcome::default();
    // 1 for a paragraph that differs and the share of it that does, 2 for one that is only on one side
    let mut off = 2.0 * word.len().abs_diff(ours.len()) as f64;
    for (w, o) in word.iter().zip(&ours).filter(|(w, o)| w != o) {
        off += 1.0 + unlike(w, o);
        out.note(|| format!("Word {w}, ours {o}"));
    }
    out.note(|| if off > 0.0 { format!("{} paragraphs, ours {}", word.len(), ours.len()) } else { String::new() });
    out.add("paragraphs", off);
    Ok(out)
}

fn command(step: &str) -> Option<Command> {
    let (verb, arg) = step.split_once(' ').unwrap_or((step, ""));
    let num = || arg.parse::<f64>().ok();
    let toggle = |key| Command::Format(FormatCmd::ToggleRunProp { key, button: String::new() });
    let indents = |ind| Command::Paragraph(ParagraphCmd::SetParagraphIndents { ind });
    Some(match verb {
        "track" => Command::Settings(SettingsCmd::SetTracking { on: arg == "on" }),
        "select" => {
            let mut at = arg.split(' ').map(|p| {
                let (p, o) = p.split_once(':')?;
                Some(DocPosition::new(p.parse().ok()?, o.parse().ok()?))
            });
            let anchor = at.next()??;
            Command::Text(TextCmd::SetSelection { anchor, focus: at.next().unwrap_or(Some(anchor))? })
        }
        "type" => Command::Text(TextCmd::Type { text: arg.into() }),
        "tab" => Command::Text(TextCmd::Type { text: "\t".into() }),
        "break" => Command::Text(TextCmd::Type { text: "\n".into() }),
        "bullet" => Command::List(ListCmd::ToggleList { bullet: true }),
        "enter" => Command::Text(TextCmd::Enter),
        "backspace" => Command::Text(TextCmd::Backspace),
        "delete" => Command::Text(TextCmd::Delete),
        "bold" => toggle(RunToggle::Bold),
        "italic" => toggle(RunToggle::Italic),
        "underline" => Command::Format(FormatCmd::ToggleUnderline { style: None, button: "single".into() }),
        "size" => Command::Format(FormatCmd::SetFontSize { pt: num()? }),
        "font" => Command::Format(FormatCmd::SetFontFamily { name: arg.into() }),
        "color" => Command::Format(FormatCmd::SetColor { color: Some(ColorArg::Hex(arg.into())) }),
        "align" => Command::Paragraph(ParagraphCmd::SetAlignment { alignment: arg.into() }),
        "left" => indents(IndentPatch { left: num(), right: None, first_line: None }),
        "after" => Command::Paragraph(ParagraphCmd::SetSpaceAfter { twips: num() }),
        "line" => Command::Paragraph(ParagraphCmd::SetLineSpacing { line: num()? }),
        "style" => Command::Style(StyleCmd::ApplyStyle { style_id: Some(arg.into()) }),
        "accept" => Command::Revision(RevisionCmd::AcceptAt { index: arg.parse().ok()? }),
        "reject" => Command::Revision(RevisionCmd::RejectAt { index: arg.parse().ok()? }),
        "accept-all" => Command::Revision(RevisionCmd::AcceptAll { shown: false, stop_tracking: false }),
        "reject-all" => Command::Revision(RevisionCmd::RejectAll { shown: false, stop_tracking: false }),
        _ => return None,
    })
}

/// The blocks of a body in one spelling, without the section at its end.
fn body(e: Element<'_>) -> Vec<String> {
    e.child_elements().filter(|b| b.name() != "w:sectPr").map(spell).filter(|s| !s.is_empty()).collect()
}

fn spell(e: Element<'_>) -> String {
    let name = e.name();
    if matches!(name, "w:proofErr" | "w:lang" | "w:bookmarkEnd") || e.attr("w:name") == Some("_GoBack") {
        return String::new();
    }
    let mut kids: Vec<String> = Vec::new();
    for c in e.children() {
        match c {
            Node::Text(t) if matches!(name, "w:t" | "w:delText" | "w:instrText") => kids.push(t.replace('&', "&amp;").replace('<', "&lt;")),
            Node::Element(c) => {
                let s = spell(c);
                // a run with the same properties goes on where the one before it ended
                match kids.last_mut().and_then(|last| join(last, &s)) {
                    Some(joined) => *kids.last_mut().expect("there is one") = joined,
                    None => kids.push(s),
                }
            }
            _ => {}
        }
    }
    let inner = kids.concat();
    if inner.is_empty() && name == "w:rPr" {
        // an empty w:rPr says something only in a change of format
        return if in_change(e) { "<w:rPr/>".into() } else { String::new() };
    }
    let mut attrs = String::new();
    for a in e.attrs() {
        let v = match a.name {
            n if n.starts_with("w:rsid") || n.starts_with("w14:") || n.starts_with("xml") => continue,
            "w:id" => "#",
            "w:date" => "D",
            "w16du:dateUtc" => "U",
            _ => a.value,
        };
        attrs.push_str(&format!(" {}=\"{v}\"", a.name));
    }
    if inner.is_empty() { format!("<{name}{attrs}/>") } else { format!("<{name}{attrs}>{inner}</{name}>") }
}

/// Two runs with the same properties as one, their texts as one.
fn join(a: &str, b: &str) -> Option<String> {
    // the length of a run up to its content
    let props = |r: &str| {
        let r = r.strip_prefix("<w:r>")?;
        (!r.contains("<w:rPrChange")).then(|| r.split_once("</w:rPr>").map_or(5, |p| p.0.len() + 13))
    };
    let (i, j) = (props(a)?, props(b)?);
    if a[..i] != b[..j] {
        return None;
    }
    let (head, tail) = (a.strip_suffix("</w:r>")?, &b[j..]);
    for t in ["t", "delText"] {
        if let (Some(h), Some(t)) = (head.strip_suffix(&format!("</w:{t}>")), tail.strip_prefix(&format!("<w:{t}>"))) {
            return Some(format!("{h}{t}"));
        }
    }
    Some(format!("{head}{tail}"))
}

fn in_change(e: Element<'_>) -> bool {
    e.document().root().descendants().any(|p| p.name() == "w:rPrChange" && p.child_elements().any(|c| c.id() == e.id()))
}

/// The lines of a record; an empty one is an error.
fn lines<'a>(case: &'a Case, record: &str) -> Result<std::str::Lines<'a>, String> {
    let some = case.record(record).filter(|r| !uo_jsnum::text::trim(r).is_empty());
    Ok(some.ok_or_else(|| format!("nothing to compare: !{record} is empty"))?.lines())
}

/// `!formulas`: `= FORMULA<tab>RESULT` of Word (pt-BR), in a table without numbers.
pub fn formulas(case: &Case) -> Result<Outcome, String> {
    let mut out = Outcome::default();
    let mut ids = uo_docx::ids::IdAlloc::new();
    let table = new_table(2.0, 2.0, &mut NewTableOptions::new(9000.0), &mut ids);
    let mut off = 0.0;
    for l in lines(case, "formulas")? {
        let (formula, want) = l.split_once('\t').ok_or_else(|| format!("no tab: {l}"))?;
        let instr = formula_instr(&formula.encode_utf16().collect::<Vec<_>>(), None);
        let got = formula_result_text(&instr, &FormulaEnv { table: &table, r: 0, c: 0, bookmarks: None, word: true });
        if got.as_deref() != Some(want) {
            off += 1.0 + got.as_deref().map_or(1.0, |g| unlike(g, want));
            out.note(|| format!("{formula}: Word {want}, ours {got:?}"));
        }
    }
    out.add("formulas", off);
    Ok(out)
}

/// `!dates`: `LANGUAGE<tab>PICTURE<tab>TEXT` of Word (`\@` of a field) for Thursday 5 February 2026, 14:07:09.
pub fn dates(case: &Case) -> Result<Outcome, String> {
    let d = LocalDateTime { year: 2026.0, month: 1.0, date: 5.0, day: 4.0, hours: 14.0, minutes: 7.0, seconds: 9.0 };
    let mut out = Outcome::default();
    let mut off = 0.0;
    for l in lines(case, "dates")? {
        let [lang, picture, want] = l.splitn(3, '\t').collect::<Vec<_>>()[..] else { return Err(format!("not a date: {l}")) };
        let picture: Vec<u16> = picture.encode_utf16().collect();
        let got = String::from_utf16_lossy(&uo_docx::word::format_word_date(&d, &picture, lang));
        if got != want {
            off += 1.0 + unlike(&got, want);
            out.note(|| format!("{l}: ours {got}"));
        }
    }
    out.add("dates", off);
    Ok(out)
}
