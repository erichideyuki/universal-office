//! How Excel writes a formula back (measured with `Formula2`, `calc/entry` of the conformance corpus): it keeps the
//! tokens, not the text, so what was typed comes back in one form. Spaces and parentheses stay.
//!
//! - Numbers: the 15 digits it read, without zeros that say nothing; written out while that takes 21 characters or
//!   fewer (`1E-10` → `0.0000000001`), else `1.23456789012345E-06`.
//! - References: upper case, the smaller corner first with the `$` of its own coordinates (`B$3:$A1` → `$A1:B$3`), and
//!   all the rows or columns of the sheet as `A:A` or `5:5` when both ends have the same `$`.
//! - Sheets: the quotes the name needs. Tables: the shortest form (`Tbl[[B]]` → `Tbl[B]`, `Tbl[]` → `Tbl`,
//!   `Tbl[[#This Row],[B]]` → `Tbl[@B]`).
//! - Names of sheets, tables and columns as they are spelled in the workbook; functions, TRUE and FALSE in upper case.

use crate::ast::{Ast, Node, NodeId, RefPart, TableItem};
use crate::jstext::js_trim;
use crate::key::{MAX_COL, MAX_ROW};
use crate::parse::{ParseOptions, Piece, pieces};
use crate::print::{PrintOptions, print_into, push_escaped_col, push_sheet_prefix, row_col_special, spaced};
use crate::strings::{JsStr, JsString};

/// The longest number Excel writes without an exponent (sign apart).
const MAX_PLAIN: i32 = 21;

/// How the workbook spells its names (`None` = as typed).
pub trait Spelling {
    /// A sheet.
    fn sheet(&self, _name: JsStr<'_>) -> Option<JsString> {
        None
    }
    /// A table.
    fn table(&self, _name: JsStr<'_>) -> Option<JsString> {
        None
    }
    /// A column of a table.
    fn column(&self, _table: JsStr<'_>, _col: JsStr<'_>) -> Option<JsString> {
        None
    }
}

/// The names as typed.
#[derive(Clone, Copy, Debug, Default)]
pub struct AsTyped;
impl Spelling for AsTyped {}

/// A number literal as Excel writes it back in a formula.
#[must_use]
pub fn formula_number(v: f64) -> String {
    let js = uo_jsnum::format::to_js_string(v);
    let (sign, body) = js.strip_prefix('-').map_or(("", js.as_str()), |b| ("-", b));
    let (mantissa, exp) = body.split_once('e').unwrap_or((body, "0"));
    let Ok(exp) = exp.parse::<i32>() else { return js };
    let (int, frac) = mantissa.split_once('.').unwrap_or((mantissa, ""));
    let all = format!("{int}{frac}");
    let digits = all.trim_start_matches('0');
    // the value is 0.<digits> * 10^point
    let point = int.len() as i32 + exp - (all.len() - digits.len()) as i32;
    let digits = digits.trim_end_matches('0');
    let n = digits.len() as i32;
    if n == 0 {
        return "0".to_owned();
    }
    let len = if point <= 0 {
        2 - point + n
    } else if n <= point {
        point
    } else {
        n + 1
    };
    if len <= MAX_PLAIN {
        let zeros = |k: i32| "0".repeat(usize::try_from(k).unwrap_or(0));
        return match usize::try_from(point) {
            Ok(p) if p > 0 && p < digits.len() => format!("{sign}{}.{}", &digits[..p], &digits[p..]),
            Ok(p) if p > 0 => format!("{sign}{digits}{}", zeros(point - n)),
            _ => format!("{sign}0.{}{digits}", zeros(-point)),
        };
    }
    let e = point - 1;
    let dot = if n > 1 { "." } else { "" };
    let mark = if e < 0 { '-' } else { '+' };
    format!("{sign}{}{dot}{}E{mark}{:02}", &digits[..1], &digits[1..], e.unsigned_abs())
}

/// The formula `text` (no `=`, English, A1) as Excel gives it back; `ui` also shortens the tables, which the file keeps
/// long. A text that is no formula comes back as it is.
#[must_use]
pub fn entry_form(text: JsStr<'_>, ui: bool, names: &dyn Spelling) -> JsString {
    let s = text.to_utf16();
    let mut ast = Ast::new();
    let Some(ps) = pieces(&mut ast, &s, &ParseOptions::default()) else { return text.to_owned_js() };
    let mut w = Writer { s: &s, ast: &ast, names, ui, out: Vec::with_capacity(s.len() + 8) };
    let mut i = 0;
    while let Some(&(p, a, b)) = ps.get(i) {
        i += 1;
        let kind = |k: usize| ps.get(k).map(|x| x.0);
        match p {
            Piece::Num(v) => w.ascii(&formula_number(v)),
            Piece::Sheet(ix) => w.sheet(ix),
            Piece::Table(id) => w.table(id, a, b),
            Piece::Ref(id) => {
                // A1:B2, of A1:B2:C3 and A1:B2# too
                if let Some(Piece::Ref(to)) = kind(i + 1)
                    && kind(i) == Some(Piece::Colon)
                    && (i < 2 || kind(i - 2) != Some(Piece::Colon))
                    && w.range(id, to)
                {
                    i += 2;
                } else {
                    w.reference(id);
                }
            }
            Piece::Func => w.func(&s[a..b]),
            Piece::Ident => {
                let up = uo_text::case::to_uppercase(&s[a..b]);
                let bool_text = JsStr::Utf16(&up).eq_str("TRUE") || JsStr::Utf16(&up).eq_str("FALSE");
                w.out.extend_from_slice(if bool_text { &up } else { &s[a..b] });
            }
            // -0 is 0; the `-` of A1-0 stays
            Piece::Other
                if &s[a..b] == b"-".map(u16::from).as_slice() && kind(i) == Some(Piece::Num(0.0)) && starts_operand(&ps[..i - 1], &s) => {}
            Piece::Colon | Piece::Other => w.out.extend_from_slice(&s[a..b]),
        }
    }
    JsString::from_utf16(&w.out)
}

/// Whether an operand comes after these tokens (so that a `-` is a sign).
fn starts_operand(before: &[(Piece, usize, usize)], s: &[u16]) -> bool {
    let mut rest = before.iter().rev().map(|&(p, a, b)| (p, &s[a..b])).skip_while(|(_, t)| js_trim(t).is_empty());
    match rest.next() {
        None | Some((Piece::Func, _)) => true,
        Some((Piece::Other, t)) => t.first().is_some_and(|&u| b"(,;=<>&+-*/^{".iter().any(|&c| u16::from(c) == u)),
        _ => false,
    }
}

struct Writer<'a> {
    s: &'a [u16],
    ast: &'a Ast,
    names: &'a dyn Spelling,
    ui: bool,
    out: Vec<u16>,
}

impl Writer<'_> {
    fn ascii(&mut self, t: &str) {
        self.out.extend(t.bytes().map(u16::from));
    }

    fn sheet(&mut self, ix: u32) {
        let Some(spec) = self.ast.spec(ix) else { return };
        let name = |x| {
            let typed = self.ast.str(x);
            // the sheet of another workbook is not one of this one
            let own = if spec.ext.is_some() { None } else { self.names.sheet(typed) };
            own.unwrap_or_else(|| typed.to_owned_js())
        };
        let (first, last) = (name(spec.sheet), spec.sheet2.map(name));
        push_sheet_prefix(&mut self.out, spec.ext, first.as_js(), last.as_ref().map(JsString::as_js));
    }

    fn func(&mut self, typed: &[u16]) {
        let name = typed.strip_suffix(&[0x28]).unwrap_or(typed);
        let up = uo_text::case::to_uppercase(name);
        let known = crate::fnreg::lookup_fn(JsStr::Utf16(&up)).or_else(|| crate::fnreg::catalog_entry(JsStr::Utf16(&up)));
        // a name with a file prefix (`_xlfn.`) is a name of the file, which has its case
        let as_typed = known.is_none() || name.first() == Some(&0x5f);
        self.out.extend_from_slice(if as_typed { name } else { &up });
        self.out.extend_from_slice(&typed[name.len()..]);
    }

    fn reference(&mut self, id: NodeId) {
        if let Node::Area { r1, c1, r2, c2, .. } = *self.ast.node(id) {
            // C:A or 5:3
            let [r1, c1, r2, c2] = [r1, c1, r2, c2].map(|p| self.ast.part(p));
            match (r1.zip(r2), c1.zip(c2)) {
                (Some((a, b)), None) => return self.rows(a, b),
                (None, Some((a, b))) => return self.cols(a, b),
                _ => {}
            }
        }
        print_into(self.ast, id, &PrintOptions { ui: true, ..PrintOptions::default() }, &mut self.out);
    }

    /// The range of two cells; `false` when they are not two cells.
    fn range(&mut self, from: NodeId, to: NodeId) -> bool {
        let cell = |id: NodeId| match *self.ast.node(id) {
            Node::Cell { row, col, .. } => self.ast.part(row).zip(self.ast.part(col)),
            _ => None,
        };
        let (Some((r1, c1)), Some((r2, c2))) = (cell(from), cell(to)) else { return false };
        let all = |a: RefPart, b: RefPart, max: u32| {
            let (a, b) = sorted(a, b);
            a.n == 0.0 && b.n == f64::from(max) && a.abs == b.abs
        };
        if all(c1, c2, MAX_COL) {
            self.rows(r1, r2);
        } else if all(r1, r2, MAX_ROW) {
            self.cols(c1, c2);
        } else {
            let ((r1, r2), (c1, c2)) = (sorted(r1, r2), sorted(c1, c2));
            self.col(c1);
            self.row(r1);
            self.out.push(0x3a);
            self.col(c2);
            self.row(r2);
        }
        true
    }

    fn rows(&mut self, a: RefPart, b: RefPart) {
        let (a, b) = sorted(a, b);
        self.row(a);
        self.out.push(0x3a);
        self.row(b);
    }

    fn cols(&mut self, a: RefPart, b: RefPart) {
        let (a, b) = sorted(a, b);
        self.col(a);
        self.out.push(0x3a);
        self.col(b);
    }

    fn row(&mut self, p: RefPart) {
        let dollar = if p.abs { "$" } else { "" };
        self.ascii(&format!("{dollar}{}", crate::cast::to_u32(p.n) + 1));
    }

    fn col(&mut self, p: RefPart) {
        let dollar = if p.abs { "$" } else { "" };
        self.ascii(&format!("{dollar}{}", crate::a1::col_to_letters(crate::cast::to_u32(p.n))));
    }

    /// `s[a..b]` is the table and its brackets.
    fn table(&mut self, id: NodeId, a: usize, b: usize) {
        let Node::Table { table, items, n_items, col1, col2 } = *self.ast.node(id) else { return };
        let ast = self.ast;
        let typed = &self.s[a..b];
        let name = ast.str(table);
        self.out.extend(self.names.table(name).unwrap_or_else(|| name.to_owned_js()).as_js().units());
        let inside = typed.get(name.len() + 1..typed.len().saturating_sub(1)).unwrap_or_default();
        let items = ast.items(items, n_items);
        if !self.ui {
            self.out.extend_from_slice(&typed[name.len().min(typed.len())..]);
            return;
        }
        let column = |ix: u32| {
            (ix != 0).then(|| {
                let c = ast.str(crate::ast::StrIx(ix - 1));
                self.names.column(name, c).unwrap_or_else(|| c.to_owned_js())
            })
        };
        let (c1, c2) = (column(col1), column(col2));
        let this_row = items == [TableItem::ThisRow];
        // of the spaces typed Excel keeps two facts: some at an end of the brackets (also after the @), some after a comma
        let spacing = Spacing::of(inside);
        let mut list: Vec<u16> = Vec::new();
        for it in items.iter().filter(|_| !this_row) {
            if !list.is_empty() {
                list.push(0x2c);
                list.extend(spacing.comma.then_some(0x20));
            }
            list.push(0x5b);
            list.extend(it.text().bytes().map(u16::from));
            list.push(0x5d);
        }
        let bracketed = |c: &JsString, out: &mut Vec<u16>| {
            out.push(0x5b);
            push_escaped_col(out, c.as_js(), true);
            out.push(0x5d);
        };
        match (&c1, &c2) {
            (None, _) if this_row => list.push(0x40),
            (None, _) if items.is_empty() => {
                // Tbl[] is Tbl
                if name.is_empty() {
                    self.ascii("[]");
                }
                return;
            }
            // one item needs no brackets of its own, but between spaces it is not read without them
            (None, _) if items.len() == 1 && !spacing.ends => list = items[0].text().bytes().map(u16::from).collect(),
            (None, _) => {}
            (Some(c), None) if this_row => {
                list.push(0x40);
                if row_col_special(c.as_js()) { bracketed(c, &mut list) } else { push_escaped_col(&mut list, c.as_js(), true) }
            }
            (Some(c), None) if items.is_empty() => {
                // a name that a space around it would change keeps brackets of its own
                if spaced(c.as_js()) || (spacing.ends && row_col_special(c.as_js())) {
                    bracketed(c, &mut list)
                } else {
                    push_escaped_col(&mut list, c.as_js(), true)
                }
            }
            (Some(c), _) => {
                if this_row {
                    list.push(0x40);
                } else if !list.is_empty() {
                    list.push(0x2c);
                    list.extend(spacing.comma.then_some(0x20));
                }
                bracketed(c, &mut list);
                if let Some(c2) = &c2 {
                    list.push(0x3a);
                    bracketed(c2, &mut list);
                }
            }
        }
        let space = spacing.ends.then_some(0x20);
        self.out.push(0x5b);
        self.out.extend(space);
        self.out.extend_from_slice(&list);
        self.out.extend(space);
        self.out.push(0x5d);
    }
}

/// The spaces between the brackets of a table reference, as a token of Excel has them.
struct Spacing {
    ends: bool,
    comma: bool,
}

impl Spacing {
    /// `inside` is the text between the outer brackets.
    fn of(inside: &[u16]) -> Spacing {
        let space = |u: Option<&u16>| u == Some(&0x20);
        let first = inside.iter().position(|&u| u != 0x20).and_then(|i| inside.get(i));
        let after_at = first == Some(&0x40) && inside.iter().skip_while(|&&u| u != 0x40).nth(1) == Some(&0x20);
        let (mut depth, mut comma, mut i) = (0i32, false, 0);
        while i < inside.len() {
            match inside[i] {
                // the character after a ' is of the name
                0x27 => i += 1,
                0x5b => depth += 1,
                0x5d => depth -= 1,
                0x2c if depth == 0 => comma |= space(inside.get(i + 1)),
                _ => {}
            }
            i += 1;
        }
        Spacing { ends: space(inside.first()) || space(inside.last()) || after_at, comma }
    }
}

fn sorted(a: RefPart, b: RefPart) -> (RefPart, RefPart) {
    if a.n <= b.n { (a, b) } else { (b, a) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_take_21_characters_without_an_exponent() {
        for (v, text) in [
            (1e20, "100000000000000000000"),
            (1e21, "1E+21"),
            (123_456_789_012_345_000_000.0, "123456789012345000000"),
            (1e-19, "0.0000000000000000001"),
            (1e-20, "1E-20"),
            (1.5e-18, "0.0000000000000000015"),
            (1.5e-19, "1.5E-19"),
            (0.000_001_234_567_890_123_4, "0.0000012345678901234"),
            (0.000_001_234_567_890_123_45, "1.23456789012345E-06"),
            (12_345_678_901_234.5, "12345678901234.5"),
            (-0.5, "-0.5"),
            (0.0, "0"),
            (1e300, "1E+300"),
        ] {
            assert_eq!(formula_number(v), text);
        }
    }

    #[test]
    fn what_is_not_a_token_stays() {
        let form = |f: &str| entry_form(JsString::from_str_js(f).as_js(), true, &AsTyped).as_js().to_string_lossy();
        for (typed, back) in [
            ("SUM( a1 ,B1 )", "SUM( A1 ,B1 )"),
            ("B2:A1:A5", "A1:B2:A5"),
            ("-0+(-0)*A1-0", "0+(0)*A1-0"),
            ("'P2'!A1:P2!A2", "'P2'!A1:'P2'!A2"),
            ("SUM(1", "SUM(1"),
            ("_xlfn.CONCAT(\"1E-10\",1E-10)", "_xlfn.CONCAT(\"1E-10\",0.0000000001)"),
            ("Tbl[[#This Row],[a b]]", "Tbl[@[a b]]"),
            ("[1]P2!A1", "'[1]P2'!A1"),
            ("\u{1}", "\u{1}"),
        ] {
            assert_eq!(form(typed), back);
        }
        // the file keeps the long form of a table
        let f = JsString::from_str_js("Tbl[[#This Row],[a]]*1E-10");
        assert_eq!(entry_form(f.as_js(), false, &AsTyped).as_js().to_string_lossy(), "Tbl[[#This Row],[a]]*0.0000000001");
    }
}
