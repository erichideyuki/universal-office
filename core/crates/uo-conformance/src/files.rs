//! The other formats and the file operations: conversion, export and saving.
//!
//! What a document of this area is compared with depends on what it is:
//!
//! - `@ sweep word|slides|sheet`: every document of that area opened, saved and exported (`files/sweep.rs`). No Office
//!   answer: a document must survive what the product does with files;
//! - a `.doc`, `.xls` or `.ppt` (`!raw.deflate`, the file deflated): what our converter writes against `!office`, the
//!   description of the file Office wrote when it opened the same one and saved it as `.docx`, `.xlsx` or `.pptx`
//!   (`tools/conformance/files-twins.ps1`). What each description has and leaves out is in `files/wordx.rs`, `book.rs` and
//!   `deck.rs`. A `.xls` is also recalculated, against the values stored in it, and every formula of the description has to
//!   be among the calculated ones;
//! - an `.odt`: the document we read against `!expected`, written by hand from the ODF text;
//! - `!steps`: the commands of an editing session, and the body Word saved after the same ones in `!office`;
//! - `!formulas`, `!dates`: table formulas and date pictures, and what Word shows for them.
//!
//! A document without an answer to compare with is an error.

use uo_opc::Package;
use uo_testkit::corpus::Case;

use crate::Outcome;

mod book;
mod deck;
mod dump;
mod steps;
mod sweep;
mod text;
mod wordx;

#[derive(Default)]
pub struct Files {
    sweep: sweep::Sweep,
}

impl Files {
    pub fn check(&self, case: &Case) -> Result<Outcome, String> {
        if let Some(area) = case.prop("sweep") {
            return self.sweep.check(area, case);
        }
        if case.record("formulas").is_some() {
            return steps::formulas(case);
        }
        if case.record("dates").is_some() {
            return steps::dates(case);
        }
        if case.record("steps").is_some() {
            return steps::check(case);
        }
        let bytes = crate::pack::bytes(case)?;
        let mut out = Outcome::default();
        if std::env::var("UO_CONF_DUMP").is_ok_and(|n| n == case.name) {
            println!("{}", description(case, &bytes)?);
        }
        let ext = case.prop("ext").unwrap_or("docx");
        match ext {
            "doc" => dump::compare(office(case)?, &wordx::dump(&from_doc(&bytes)?)?, &mut out),
            "ppt" => dump::compare(office(case)?, &deck::dump(&from_ppt(&bytes)?)?, &mut out),
            "xls" => {
                let pkg = from_xls(&bytes)?;
                dump::compare(office(case)?, &book::dump(&pkg)?, &mut out);
                // the values Excel stored in the file against ours, whatever the file has as a twin
                book::recalculated(&bytes, office(case)?, &mut out)?;
            }
            "odt" => odt(case, &bytes, &mut out)?,
            _ => return Err(format!("a .{ext} without steps has nothing to compare")),
        }
        Ok(out)
    }
}

/// Our description of a document, for `UO_CONF_DUMP`.
fn description(case: &Case, bytes: &[u8]) -> Result<String, String> {
    match case.prop("ext").unwrap_or("docx") {
        "doc" => wordx::dump(&from_doc(bytes)?),
        "xls" => book::dump(&from_xls(bytes)?),
        "ppt" => deck::dump(&from_ppt(bytes)?),
        "odt" => wordx::dump(&steps::odt_as_docx(bytes)?),
        _ => Ok(String::new()),
    }
}

fn office(case: &Case) -> Result<&str, String> {
    let some = case.record("office").filter(|r| !uo_jsnum::text::trim(r).is_empty());
    some.ok_or_else(|| "nothing to compare: no !office record".into())
}

/// The document as we read it, and again after we wrote it as `.odt`.
fn odt(case: &Case, bytes: &[u8], out: &mut Outcome) -> Result<(), String> {
    let want = case.record("expected").filter(|r| !uo_jsnum::text::trim(r).is_empty()).ok_or("nothing to compare: no !expected record")?;
    let got = wordx::dump(&steps::odt_as_docx(bytes)?)?;
    dump::compare(want, &got, out);
    out.note = out.note.replace("Office", "the .odt");
    let doc = uo_docx::odf::read_odt(bytes, &uo_docx::DocxLimits::DEFAULT).map_err(|e| e.to_string())?;
    let again = uo_docx::odf::write_odt(&doc, &Default::default()).map_err(|e| e.to_string())?;
    let mut second = Outcome::default();
    dump::compare(&got, &wordx::dump(&steps::odt_as_docx(&again)?)?, &mut second);
    for (k, v) in second.off {
        out.add(format!("again.{k}"), v);
    }
    out.note(|| if second.note.is_empty() { String::new() } else { format!("written again: {}", second.note) });
    Ok(())
}

/// The description of the file Office wrote next to a binary one, when the packer finds it (`<name>.word.docx`,
/// `<name>.xlsx`, `<name>.pptx`).
pub fn answer(path: &std::path::Path, ext: &str) -> Result<Option<String>, String> {
    let twin = path.with_extension(match ext {
        "doc" => "word.docx",
        "xls" => "xlsx",
        _ => "pptx",
    });
    if !twin.exists() {
        return Ok(None);
    }
    let pkg = open(std::fs::read(&twin).map_err(|e| e.to_string())?)?;
    match ext {
        "doc" => wordx::dump(&pkg),
        "xls" => book::dump(&pkg),
        _ => deck::dump(&pkg),
    }
    .map(Some)
}

pub(crate) fn open(bytes: Vec<u8>) -> Result<Package, String> {
    Package::open_owned(bytes, &Default::default(), &Default::default()).map_err(|e| e.to_string())
}

fn parts(items: impl IntoIterator<Item = (String, Vec<u8>)>) -> Package {
    Package::from_parts(items, &Default::default(), &Default::default())
}

fn from_doc(bytes: &[u8]) -> Result<Package, String> {
    open(uo_docx::doc::convert_doc_to_docx(bytes, &uo_docx::doc::DocLimits::DEFAULT).map_err(|e| e.to_string())?)
}

fn from_xls(bytes: &[u8]) -> Result<Package, String> {
    Ok(parts(uo_xlsx::xls::convert(bytes).map_err(|e| e.to_string())?.items))
}

fn from_ppt(bytes: &[u8]) -> Result<Package, String> {
    // the day of an automatic date is not part of the document
    let o = uo_pptx::ppt::ConvertOptions { today: Some((2026, 1, 15)), ..Default::default() };
    Ok(parts(uo_pptx::ppt::convert_ppt_to_pptx_parts(bytes, &o).map_err(|e| e.message().to_owned())?))
}

#[cfg(test)]
mod tests {
    use super::*;
    use uo_testkit::corpus::{Library, load};

    fn case(group: &str, name: &str) -> Case {
        let file = crate::corpus().join(format!("files/{group}.uoc"));
        load(&file, &Library::default()).unwrap().into_iter().find(|c| c.name == name).unwrap()
    }

    fn sum(case: &Case, key: &str) -> f64 {
        let out = Files::default().check(case).unwrap();
        out.off.iter().filter(|(k, _)| k == key).map(|x| x.1).sum()
    }

    /// Office's answer with another value in each of these places is further away, and named after it.
    #[test]
    fn every_kind_of_property_is_compared() {
        for (group, name, at, was, to, key) in [
            ("ppt", "pb-config", "sp 0.0;", "x=240", "x=246", "sp.x"),
            ("ppt", "pb-config", "sp 0.0;", "h=330", "h=300", "sp.h"),
            ("ppt", "lo-reference", "r ", "; font", "; b=1; font", "r.b"),
            ("ppt", "lo-reference", "r ", "sz=", "sz=1", "r.sz"),
            ("ppt", "pb-config", "r ", "color=", "color=A", "r.color"),
            ("ppt", "pb-trajetorias", "anim 0.0;", "effect=", "effect=x", "anim.effect"),
            ("ppt", "lo-stress-shapes", "cxnSp ", "dash=", "dash=x", "cxnSp.dash"),
            ("ppt", "lo-stress-shapes", "cxnSp ", "tail=", "tail=x", "cxnSp.tail"),
            ("ppt", "pb-config", "sp ", "anchor=", "anchor=x", "sp.anchor"),
            ("ppt", "pb-config", "p ", "algn=", "algn=x", "p.algn"),
            ("ppt", "pb-texto", "p ", "lvl=", "lvl=1", "p.lvl"),
            ("xls", "f-shapes", "draw ", "wrap=", "wrap=x", "draw.wrap"),
            ("xls", "c-styles", "col 0!A;", "w=22.71", "w=22", "col.w"),
            ("xls", "c-styles", "row 0!22;", "h=5.1", "h=9", "row.h"),
            ("xls", "c-styles", "c ", "bt=", "bt=x", "c.bt"),
            ("xls", "c-styles", "c ", "fill=", "fill=x", "c.fill"),
            ("xls", "d-sheet", "note 0!A1;", "text=", "text=x", "note.text"),
            ("xls", "d-sheet", "valid 0!G12;", "type=list", "type=whole", "valid.type"),
            ("xls", "e-charts", "chart 2.0;", "barChart", "lineChart", "chart.type"),
            ("xls", "f-shapes", "draw 0.8;", "geom=plus", "geom=star5", "draw.geom"),
        ] {
            let mut c = case(group, name);
            let before = sum(&c, key);
            let mut done = false;
            let mut change = |l: &str| {
                let hit = !done && l.starts_with(at) && l.contains(was);
                done |= hit;
                (if hit { l.replacen(was, to, 1) } else { l.to_owned() }) + "\n"
            };
            let changed: String = c.record("office").unwrap().lines().map(&mut change).collect();
            assert!(done, "{name}: no {at} {was}");
            c.set_record("office", Some(changed));
            assert!(sum(&c, key) > before, "{name} {at} {was}: {key} {before}");
        }
    }

    /// A formula of Excel that is not calculated is a distance of its own, however few are left to compare.
    #[test]
    fn a_formula_that_is_lost_is_counted() {
        let mut c = case("xls", "smoke");
        assert_eq!(sum(&c, "values-lost"), 0.0);
        let more = format!("{}c 0!ZZ9; f=1+1\n", c.record("office").unwrap());
        c.set_record("office", Some(more));
        assert_eq!(sum(&c, "values-lost"), 1.0);
    }

    #[test]
    fn a_document_without_an_answer_is_an_error() {
        for (group, name) in [("xls", "c-styles"), ("ppt", "pb-config"), ("doc", "cp1252")] {
            let mut c = case(group, name);
            c.set_record("office", None);
            assert!(Files::default().check(&c).is_err(), "{name}");
        }
        let mut c = case("formulas", "table-pt");
        c.set_record("formulas", Some(String::new()));
        assert!(Files::default().check(&c).is_err());
    }
}
