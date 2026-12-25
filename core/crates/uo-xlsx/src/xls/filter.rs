//! The criteria of an AutoFilter → `<filterColumn>`: AUTOFILTER ([MS-XLS] 2.4.31, up to two conditions or a top N) and, from
//! Excel 2007 on, AUTOFILTER12 (2.4.32) with the values of a list in the CONTINUEFRT12 records after it.

use std::fmt::Write as _;

use super::biff::{Codepage, Rd, read_chars};
use super::formula::err_text;
use super::xmlw::xml_text_s;

/// Most values of a list (a sheet has no more rows).
const MAX_VALUES: usize = 65_536;
/// The columns of a sheet of the format.
const COLUMNS: u16 = 256;

/// A condition: the operator and the value.
#[derive(Clone, Debug, PartialEq)]
struct Criterion {
    sign: u8,
    value: Operand,
}

#[derive(Clone, Debug, PartialEq)]
enum Operand {
    Text(String),
    Blank,
    NotBlank,
}

#[derive(Clone, Debug, PartialEq)]
enum Kind {
    /// The rows with one of these values.
    Values(Vec<Operand>),
    /// One or two conditions; both have to hold (`and`) or one of them.
    Custom {
        and: bool,
        of: Vec<Criterion>,
    },
    Top {
        top: bool,
        percent: bool,
        n: u16,
    },
}

/// A column of the AutoFilter that hides rows.
#[derive(Clone, Debug)]
pub struct FilterColumn {
    col: u16,
    kind: Kind,
    /// How many CONTINUEFRT12 records with a value still come.
    waiting: usize,
}

/// An AFDOper: the condition without the characters of its text, whose number comes in the second value.
fn operand(r: &Rd<'_>, p: usize) -> Option<(Criterion, usize)> {
    let number = |v: f64| Operand::Text(uo_jsnum::format::to_js_string(v));
    let (value, cch) = match r.u8(p) {
        0x02 => (number(super::sheet::rk_value(r.u32(p + 2))), 0),
        0x04 => (number(r.f64(p + 2)), 0),
        0x06 => (Operand::Text(String::new()), usize::from(r.u8(p + 6))),
        0x08 if r.u8(p + 3) != 0 => (Operand::Text(err_text(r.u8(p + 2)).to_owned()), 0),
        0x08 => (Operand::Text(if r.u8(p + 2) != 0 { "TRUE" } else { "FALSE" }.to_owned()), 0),
        0x0c => (Operand::Blank, 0),
        0x0e => (Operand::NotBlank, 0),
        _ => return None,
    };
    Some((Criterion { sign: r.u8(p + 1), value }, cch))
}

/// The characters of a condition at `p` (BIFF8: after an options byte), and where they end.
fn text(r: &Rd<'_>, p: usize, cch: usize, b8: bool, cp: &Codepage) -> (String, usize) {
    if b8 { read_chars(r, p + 1, cch, r.u8(p) & 1 != 0, &[]) } else { (cp.decode(r.sub(p, p + cch)), p + cch) }
}

/// AUTOFILTER: iEntry, the flags (join, two "is one value", top N), two conditions and their characters.
pub fn read_auto_filter(r: &Rd<'_>, b8: bool, cp: &Codepage) -> Option<FilterColumn> {
    let (col, fl) = (r.u16(0), r.u16(2));
    if col >= COLUMNS {
        return None;
    }
    if fl & 0x10 != 0 {
        return Some(FilterColumn { col, kind: Kind::Top { top: fl & 0x20 != 0, percent: fl & 0x40 != 0, n: fl >> 7 }, waiting: 0 });
    }
    let mut p = 24;
    let mut of = Vec::new();
    for at in [4, 14] {
        let Some((mut c, cch)) = operand(r, at) else { continue };
        if cch > 0 {
            let (t, end) = text(r, p, cch, b8, cp);
            c.value = Operand::Text(t);
            p = end;
        }
        of.push(c);
    }
    let first = of.first()?;
    // "is this value" (and "or this one"): the list of values of the .xlsx
    let or = fl & 3 == 1 || of.len() == 1;
    let simple = or && fl & 4 != 0 && (of.len() == 1 || fl & 8 != 0);
    let kind = if simple || (of.len() == 1 && first.value == Operand::Blank) {
        Kind::Values(of.into_iter().map(|c| c.value).collect())
    } else {
        Kind::Custom { and: !or, of }
    };
    Some(FilterColumn { col, kind, waiting: 0 })
}

/// Keeps the criterion of a column: the first one it has.
pub fn add(columns: &mut Vec<FilterColumn>, c: Option<FilterColumn>) {
    columns.extend(c.filter(|c| columns.iter().all(|o| o.col != c.col)));
}

/// AUTOFILTER12 (FrtRefHeader, iEntry, fHideArrow, ft, cft, cCriteria…): a list of values follows when ft and cft are 0. The
/// other kinds (a colour, an icon, a dynamic date) have no equivalent here: the hidden rows stay hidden.
pub fn read_auto_filter12(r: &Rd<'_>, columns: &mut Vec<FilterColumn>) {
    let (col, waiting) = (r.u16(12), usize::try_from(r.u32(26)).unwrap_or(0).min(MAX_VALUES));
    if r.u32(18) != 0 || r.u32(22) != 0 || waiting == 0 || col >= COLUMNS {
        return;
    }
    // it says the same as an AUTOFILTER of the column, in full
    columns.retain(|c| c.col != col);
    columns.push(FilterColumn { col, kind: Kind::Values(Vec::new()), waiting });
}

/// A value of the list of the last AUTOFILTER12: FrtRefHeader, AFDOper and its characters.
pub fn more_criteria(r: &Rd<'_>, cp: &Codepage, columns: &mut [FilterColumn]) {
    let Some(c) = columns.last_mut().filter(|c| c.waiting > 0) else { return };
    c.waiting -= 1;
    let Some((criterion, cch)) = operand(r, 12) else { return };
    let value = if cch > 0 { Operand::Text(text(r, 22, cch, true, cp).0) } else { criterion.value };
    if let Kind::Values(v) = &mut c.kind {
        v.push(value);
    }
}

/// The operator of a condition; none for "equal", the default.
fn operator(sign: u8) -> &'static str {
    match sign {
        1 => " operator=\"lessThan\"",
        3 => " operator=\"lessThanOrEqual\"",
        4 => " operator=\"greaterThan\"",
        5 => " operator=\"notEqual\"",
        6 => " operator=\"greaterThanOrEqual\"",
        _ => "",
    }
}

/// `<filterColumn>` for each column of the AutoFilter with a criterion, in the order of the columns.
pub fn filter_columns_xml(columns: &[FilterColumn], width: u32) -> String {
    let mut columns: Vec<&FilterColumn> = columns.iter().filter(|c| u32::from(c.col) < width).collect();
    columns.sort_by_key(|c| c.col);
    columns.dedup_by_key(|c| c.col);
    let mut out = String::new();
    for c in columns {
        let _ = write!(out, "<filterColumn colId=\"{}\">", c.col);
        match &c.kind {
            Kind::Values(v) => {
                out.push_str(if v.contains(&Operand::Blank) { "<filters blank=\"1\">" } else { "<filters>" });
                for t in v.iter().filter_map(|v| if let Operand::Text(t) = v { Some(t) } else { None }) {
                    let _ = write!(out, "<filter val=\"{}\"/>", xml_text_s(t));
                }
                out.push_str("</filters>");
            }
            Kind::Custom { and, of } => {
                out.push_str(if *and { "<customFilters and=\"1\">" } else { "<customFilters>" });
                for c in of {
                    let (sign, val) = match &c.value {
                        Operand::Text(t) => (c.sign, xml_text_s(t)),
                        Operand::Blank => (2, String::new()),
                        // "not blank" is "not a space" in the .xlsx
                        Operand::NotBlank => (5, " ".to_owned()),
                    };
                    let _ = write!(out, "<customFilter{} val=\"{val}\"/>", operator(sign));
                }
                out.push_str("</customFilters>");
            }
            Kind::Top { top, percent, n } => {
                let _ = write!(
                    out,
                    "<top10{}{} val=\"{n}\"/>",
                    if *top { "" } else { " top=\"0\"" },
                    if *percent { " percent=\"1\"" } else { "" }
                );
            }
        }
        out.push_str("</filterColumn>");
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// iEntry 2 and the flags, then the conditions, then the characters.
    fn record(flags: u16, a: [u8; 10], b: [u8; 10], text: &[u8]) -> Vec<u8> {
        [&[2, 0][..], &flags.to_le_bytes(), &a, &b, text].concat()
    }

    fn xml(rec: &[u8]) -> String {
        let c: Vec<_> = read_auto_filter(&Rd(rec), true, &Codepage::new(1200)).into_iter().collect();
        filter_columns_xml(&c, 4)
    }

    #[test]
    fn the_conditions_of_a_column() {
        let text = |sign, n| [6, sign, 0, 0, 0, 0, n, 1, 0, 0];
        let none = [0; 10];
        assert_eq!(
            xml(&record(4, text(2, 2), none, b"\0ab")),
            r#"<filterColumn colId="2"><filters><filter val="ab"/></filters></filterColumn>"#
        );
        // 7 as RK, below 7 and not "ab"
        let below = [2, 1, 30, 0, 0, 0, 0, 0, 0, 0];
        assert_eq!(
            xml(&record(0, below, text(5, 2), b"\0ab")),
            r#"<filterColumn colId="2"><customFilters and="1"><customFilter operator="lessThan" val="7"/><customFilter operator="notEqual" val="ab"/></customFilters></filterColumn>"#
        );
        assert_eq!(
            xml(&record(0x10 | 0x40 | 10 << 7, none, none, b"")),
            r#"<filterColumn colId="2"><top10 top="0" percent="1" val="10"/></filterColumn>"#
        );
        assert!(xml(&record(0, none, none, b"")).is_empty());
    }

    #[test]
    fn a_list_of_values_comes_in_the_records_after_it() {
        let mut head = vec![0u8; 60];
        head[26] = 2;
        let mut columns = Vec::new();
        read_auto_filter12(&Rd(&head), &mut columns);
        let value = |oper: [u8; 10], text: &[u8]| [&[0u8; 12][..], &oper, text].concat();
        let cp = Codepage::new(1200);
        more_criteria(&Rd(&value([6, 2, 0, 0, 0, 0, 1, 0, 0, 0], b"\0x")), &cp, &mut columns);
        more_criteria(&Rd(&value([0x0c, 2, 0, 0, 0, 0, 0, 0, 0, 0], b"")), &cp, &mut columns);
        more_criteria(&Rd(&value([6, 2, 0, 0, 0, 0, 1, 0, 0, 0], b"\0y")), &cp, &mut columns);
        assert_eq!(
            filter_columns_xml(&columns, 4),
            r#"<filterColumn colId="0"><filters blank="1"><filter val="x"/></filters></filterColumn>"#
        );
    }
}
