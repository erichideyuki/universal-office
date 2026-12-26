//! Excel: each workbook against what Excel 365 (pt-BR) did with it. A document is compared by the records it has:
//!
//! | record | Excel's answer | compared by |
//! |---|---|---|
//! | `!print` | the texts, fills, edges, drawings and pictures of every printed page | [`print`] |
//! | `!steps` | cells after the open and after each edit, undo, find, replace | [`steps`] |
//! | `!saved` | the `<sheetData>` Excel wrote after the steps | [`saved`] |
//! | `!order` | the visual order and the ends of the printed lines of each cell | [`text`] |
//! | `!faces` | the font Excel took for the characters the cell's font lacks | [`text`] |
//!
//! A workbook Excel itself saved (`docProps/app.xml`, or `@ saved-by Excel` for a `.xls`) needs no record: its stored
//! values are Excel's answer, and a full recalculation has to give them again ([`values`]).
//!
//! Each distance has the page, the step or the cell in its name, so that one cannot get worse behind another that got
//! better. Compared in part ([`Outcome::in_part`]): the prints with pictures or gradients, whose pixels and colours are not
//! compared, and the workbooks with values Excel would not give twice.
//!
//! In a record a line has fields separated by tabs; `\t`, `\n`, `\r` and `\\` stand for the characters in a field.
//! `tools/conformance/xlsx-corpus.py` writes the documents and records from the Excel runs.

use uo_calc::locale::Clock;
use uo_testkit::corpus::Case;
use uo_xlsx::export::PdfFont;

use crate::Outcome;

#[cfg(test)]
mod mutations;
mod pdf;
mod print;
mod saved;
mod steps;
mod text;
pub mod values;

/// The clock of a document without `@ now` (15 January 2025, noon): the default of the engine's sessions.
const NOW: f64 = 45672.5;

pub struct Sheet {
    fonts: Vec<PdfFont>,
}

impl Default for Sheet {
    fn default() -> Self {
        Sheet { fonts: print::fonts(&crate::repo()) }
    }
}

impl Sheet {
    /// The workbook of `case` against every record it has.
    pub fn check(&self, case: &Case) -> Result<Outcome, String> {
        let mut out = Outcome::default();
        let mut compared = false;
        if let Some(r) = case.record("print") {
            print::check(case, r, &self.fonts, &mut out)?;
            compared = true;
        }
        if let Some(r) = case.record("steps") {
            steps::check(case, r, &self.fonts, &mut out)?;
            compared = true;
        }
        if let Some(r) = case.record("order") {
            text::order(case, r, &self.fonts, &mut out)?;
            compared = true;
        }
        if let Some(r) = case.record("faces") {
            text::faces(r, &mut out)?;
            compared = true;
        }
        if values::saved_by_excel(case) {
            compared |= values::check(case, &mut out)?;
        }
        if compared { Ok(out) } else { Err("nothing of Excel's to compare with: no record and no formula Excel calculated".into()) }
    }
}

/// `@ now`: the date and time of the Excel run as a serial.
fn now(case: &Case) -> Result<f64, String> {
    case.prop("now").map_or(Ok(NOW), |v| v.parse().map_err(|_| format!("@ now {v}: not a serial date")))
}

/// The bytes of the workbook, a `.xls` converted as the editor does; `None` for a document without parts.
fn workbook(case: &Case) -> Result<Option<Vec<u8>>, String> {
    if case.parts.iter().all(|p| p.name.starts_with('!') && !p.name.starts_with("!raw")) {
        return Ok(None);
    }
    let bytes = crate::pack::bytes(case)?;
    if !uo_xlsx::xls::is_xls_bytes(&bytes) {
        return Ok(Some(bytes));
    }
    let parts = uo_xlsx::xls::convert(&bytes).map_err(|e| e.to_string())?.items;
    let zip = uo_opc::zip::write(parts.iter().map(|(n, d)| (n.as_str(), d.as_slice())), uo_opc::zip::WriteOptions::default());
    Ok(Some(zip.map_err(|e| e.to_string())?))
}

fn clock(case: &Case) -> Result<Clock, String> {
    Ok(Clock { now_serial: now(case)? })
}

/// The fields of a line of a record.
fn fields(line: &str) -> Vec<String> {
    line.split('\t').map(plain).collect()
}

fn plain(field: &str) -> String {
    let mut out = String::with_capacity(field.len());
    let mut it = field.chars();
    while let Some(c) = it.next() {
        match c {
            '\\' => out.push(match it.next() {
                Some('t') => '\t',
                Some('n') => '\n',
                Some('r') => '\r',
                other => other.unwrap_or('\\'),
            }),
            c => out.push(c),
        }
    }
    out
}

/// The words of a field.
fn words(field: &str) -> impl Iterator<Item = &str> {
    field.split(' ').filter(|w| !w.is_empty())
}

fn num(s: &str) -> Result<f64, String> {
    s.parse().map_err(|_| format!("\"{s}\" is not a number"))
}

/// `B12` as (column, row), 1-based.
fn a1(r: &str) -> Result<(u32, u32), String> {
    let l = r.bytes().take_while(u8::is_ascii_uppercase).count();
    let col = r.bytes().take(l).fold(0u32, |a, c| a.saturating_mul(26) + u32::from(c - b'A' + 1));
    match r[l..].parse() {
        Ok(row) if col > 0 && row > 0 => Ok((col, row)),
        _ => Err(format!("\"{r}\" is not a cell")),
    }
}

#[cfg(test)]
mod tests {
    use uo_testkit::corpus::Case;

    #[test]
    fn a_wrong_value_can_get_worse() {
        use super::steps::{Value::*, apart};
        assert_eq!(apart(&Num(0.1 + 0.2), &Num(0.3)), 1.0);
        assert!(apart(&Num(1.0), &Num(1.000_001)) < apart(&Num(1.0), &Num(1.1)));
        assert!(apart(&Num(1.0), &Num(999.0)) < apart(&Num(1.0), &Err("#N/A".into())));
        assert!(apart(&Text("a b".into()), &Text("a c".into())) < apart(&Text("a b".into()), &Text("no".into())));
    }

    #[test]
    fn a_session_is_compared_with_its_record() {
        let mut case = Case { name: "c".into(), ..Case::default() };
        let steps = "> open\n> set\tA1\t2,5\nA1\t2.5\tf:\tt:2,5\n> set\tB1\t=A1*2\nB1\t5\tf:=A1*2\n> clear\tA1\nA1\nB1\t0\n> undo\n";
        case.set_record("steps", Some(steps.into()));
        let sheet = super::Sheet::default();
        assert_eq!(sheet.check(&case).unwrap().off, []);
        // the undo gives back 2.5 and 5: a wrong answer for each is two cells of one step
        case.set_record("steps", Some(format!("{steps}A1\t3\nB1\t'5\n")));
        assert_eq!(sheet.check(&case).unwrap().off, [("5:A1".to_owned(), 15.0), ("5:B1".to_owned(), 16.0)]);
        assert!(sheet.check(&Case::default()).is_err(), "a document without an answer is an error");
    }
}
