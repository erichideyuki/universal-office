//! Excel: the value, the displayed text and the translation of formulas against Excel 365 pt-BR.
//!
//! A case is a function (or a theme) and its record `!cases` holds one formula per line, tab-separated:
//!
//! ```text
//! :cells  A1:B2  1,"x";TRUE,#N/A  C1  =A1*2     the sheet of the next formulas, as array constants (nothing = no cell)
//! :cells+  A2  5                                the same workbook with these cells changed
//! :sheet  Dados  A1  7                          (after :cells) another sheet; the first one is then Sheet1
//! :name  Taxa  =Sheet1!$A$1   :table  T  A1:B2  [totals]   :hidden  2,3   :filtered  4   :1904
//! 12  =SUM(A1:B1)  1                            id, formula, Excel's value ({…} when it spills)
//! 13 C5 legacy  =A1:A3  1.25  '1,3  =@A1:A3     in C5 (without it, Z100), entered without dynamic arrays
//! ```
//!
//! After the value: `'` the text Excel displayed in a column of the default width, `=` the formula as Excel gives it
//! back, `~` the formula in Portuguese. Each is written only when it is not the plain one: the value itself, the formula
//! as entered, its words and separators replaced by those of `locale.uoc`. So a column that is not there is an answer of
//! Excel too; what Excel was not asked is written `=?` and `~?`. `'#` is a value that did not fit the column (its text is
//! not known) and `refused` a formula Excel did not accept (whether the engine takes it is not checked). None of these four
//! is compared, and the document counts as compared in part. Control characters are written as their pictures (`␊`).
//!
//! The other records: `!known` (why formulas are known to differ), `!translations`, `!syntax` and `!international` (the
//! language layer), `!implicit` (where Excel shows `@` in a formula of an old file) and `!formats` (number formats).
//!
//! A distance is named after the line: `id` is the value, `id:text`, `id:formula`, `id:local`… the other columns.
//!
//! - Two numbers: how many of the 15 digits Excel shows are lost, 1 (the last one) to 15 (another number altogether).
//!   Numbers equal to 15 digits are equal, and an empty cell equals 0, as in Excel.
//! - Two texts: the characters to change, 1 to 15 for a value and 1 to 99 for the other columns.
//! - 16: another type, another error, or a spill of another size.
//! - An array is as far as its worst cell; when more than one cell differs, `id:cells` is the sum of them all, so that one
//!   more wrong cell shows even when it is not the worst.

use std::collections::{BTreeMap, HashMap};
use std::panic::{AssertUnwindSafe, catch_unwind};

use uo_calc::a1::a1_to_area;
use uo_calc::ast::Ast;
use uo_calc::cell::{FileCell, InlineText, a1_ref, error_from_text, error_text, number_literal};
use uo_calc::engine::{Engine, EngineInput, EngineOptions, NameInput, TableInput};
use uo_calc::formula::{FormulaAttrs, FormulaType};
use uo_calc::i18n::{
    LangSpec, NameSet, SyntaxOptions, Translator, canonical_error, get_language, localize_bool, localize_error, resolve_syntax,
};
use uo_calc::implicit::{NoNames, legacy_to_dynamic};
use uo_calc::parse::{FormulaParser, ParseOptions};
use uo_calc::print::{PrintOptions, print_formula};
use uo_calc::store::RowMeta;
use uo_calc::{Clock, DateOrder, JsString, RandomSource, Scalar, SheetIx, Store, StrRef, ValueLocale};
use uo_jsnum::format::{to_js_string, to_precision};
use uo_jsnum::math::{abs, floor, log10, max, min};
use uo_jsnum::parse::to_number;
use uo_numfmt::{FormatBuf, FormatOptions, Value, builtin_format_code, format_general_into, format_value};
use uo_testkit::corpus::{Case, Library, load};

use crate::Outcome;

/// 2026-10-15 12:00: a date without a year takes the one Excel was asked in.
const NOW: f64 = 46310.5;
/// The characters of a General number in a column of the default width.
const GENERAL_WIDTH: i32 = 8;
/// The `cm` of a dynamic array formula.
const DYNAMIC: f64 = 1.0;
const PT: &str = "pt-BR";

pub struct Calc {
    /// Excel's Portuguese words for functions, errors and constants
    words: HashMap<String, String>,
    locale: ValueLocale,
}

impl Default for Calc {
    fn default() -> Self {
        let file = crate::corpus().join("calc/locale.uoc");
        let mut words: HashMap<String, String> = [("TRUE", "VERDADEIRO"), ("FALSE", "FALSO")].map(|(a, b)| (a.into(), b.into())).into();
        for c in load(&file, &Library::default()).unwrap_or_default() {
            for l in c.record("translations").into_iter().flat_map(str::lines) {
                let word = |f: &str| f.trim_start_matches('=').split('(').next().unwrap_or_default().to_owned();
                if let [_, en, pt] = l.split('\t').collect::<Vec<_>>()[..] {
                    words.insert(word(en), word(pt));
                }
            }
        }
        Calc { words, locale: ValueLocale::pt_br() }
    }
}

impl Calc {
    /// The lines of the records of `case` against the engine.
    pub fn check(&self, case: &Case) -> Result<Outcome, String> {
        let mut out = Report { known: known(case), ..Report::default() };
        for (record, run) in [
            ("cases", Calc::formulas as fn(&Calc, &Case, &str, &mut Report) -> Result<(), String>),
            ("translations", Calc::translations),
            ("international", Calc::international),
            ("syntax", Calc::syntax),
            ("implicit", Calc::implicit),
            ("formats", Calc::formats),
        ] {
            if let Some(text) = case.record(record) {
                run(self, case, text, &mut out)?;
            }
        }
        if out.lines == 0 {
            return Err("nothing to compare: no record with an answer of Excel".into());
        }
        Ok(out.outcome)
    }

    // ───────────── formulas ─────────────

    fn formulas(&self, _: &Case, text: &str, out: &mut Report) -> Result<(), String> {
        let mut book = Book::default();
        let mut tr = Translator::new();
        for line in text.lines() {
            let bad = |e: String| format!("{line}: {e}");
            if let Some(setup) = line.strip_prefix(':') {
                book.setup(setup).map_err(bad)?;
                continue;
            }
            let f = Formula::read(line).map_err(bad)?;
            let Some(excel) = &f.value else {
                out.outcome.in_part = true;
                continue;
            };
            out.lines += 1;
            // a panic of the engine is the distance of its own formula
            let ours = catch_unwind(AssertUnwindSafe(|| self.calculate(&book, &f)))
                .unwrap_or_else(|_| Err("the engine panicked".into()))
                .unwrap_or_else(|e| Ours { value: Array { cols: 1, data: vec![V::Str(e)] }, formula: String::new() });
            let (worst, sum) = array_distance(&ours.value, excel, f.spills);
            let texts = || (ours.value.to_string(), excel.to_string());
            out.compare(f.id, worst, texts);
            if sum > worst {
                out.compare(&format!("{}:cells", f.id), sum, texts);
            }
            if let (Some(text), Some(v)) = (self.text(&f, excel), ours.value.data.first()) {
                out.same(f.id, "text", &display(v, &text), &text);
            }
            match f.shown.unwrap_or(f.formula) {
                "=?" => out.outcome.in_part = true,
                shown => out.same(f.id, "formula", &ours.formula, &real(shown)),
            }
            match f.local {
                Some("?") => out.outcome.in_part = true,
                local => {
                    let local = local.map_or_else(|| self.plain_local(f.formula), str::to_owned);
                    // `FormulaLocal` of a formula without dynamic arrays does not show the `@`
                    let ours = if f.legacy { ours.formula.replace('@', "") } else { ours.formula };
                    out.same(f.id, "local", &to_local(&mut tr, &ours, &pt(None)), &real(&local));
                }
            }
            out.outcome.in_part |= f.text == Some("#");
        }
        Ok(())
    }

    /// The workbook with the formula, calculated.
    fn calculate(&self, book: &Book, f: &Formula<'_>) -> Result<Ours, String> {
        let (mut store, input) = book.build(f)?;
        let options = EngineOptions {
            excel_circular: true,
            // the name Excel gave the workbook it was asked in: CELL("address") shows it
            file_name: Some(js("Pasta1")),
            ..EngineOptions::new(self.locale.clone())
        };
        let mut e = Engine::new(&mut store, &input, &options, None).map_err(|e| format!("{e:?}"))?;
        let mut random = RandomSource::sequence(vec![0.5; 256]);
        e.recalc(&mut store, Clock { now_serial: NOW }, &mut random).map_err(|e| format!("{e:?}"))?;
        let (sheet, (row, col)) = (SheetIx(0), f.at);
        let value = |r, c| match e.value(&store, sheet, r, c).unwrap_or(Scalar::Empty) {
            Scalar::Empty => V::Empty,
            Scalar::Num(x) => V::Num(x),
            Scalar::Bool(b) => V::Bool(b),
            Scalar::Err(x) => V::Err(error_text(x).to_owned()),
            Scalar::Str(StrRef::Pooled(id)) => V::Str(store.strings.get(id).to_string_lossy()),
            Scalar::Str(r) => V::Str(format!("{r:?}")),
        };
        let value = match e.spill_of(sheet, row, col) {
            Some(a) => {
                let cells = (a.r1..=a.r2).flat_map(|r| (a.c1..=a.c2).map(move |c| (r, c)));
                Array { cols: (a.c2 - a.c1 + 1) as usize, data: cells.map(|(r, c)| value(r, c)).collect() }
            }
            None => Array { cols: 1, data: vec![value(row, col)] },
        };
        let formula =
            e.formula_text(&store, sheet, row, col).map(|f| format!("={}", text_of(&f).trim_start_matches('='))).unwrap_or_default();
        Ok(Ours { value, formula })
    }

    /// The text Excel displayed (`None`: it did not fit, or it is the text of the value).
    fn text(&self, f: &Formula<'_>, value: &Array) -> Option<String> {
        let plain = match value.data.first()? {
            V::Str(_) => return None,
            V::Empty => String::new(),
            V::Num(x) => number_literal(*x).replace('.', ","),
            v => self.words.get(&v.to_string()).cloned().unwrap_or_else(|| v.to_string()),
        };
        match f.text {
            Some("#") => None,
            Some(t) => Some(real(t)),
            None => Some(plain),
        }
    }

    /// The Portuguese formula with nothing but its words and separators replaced.
    fn plain_local(&self, f: &str) -> String {
        let mut out = String::with_capacity(f.len() + 8);
        let mut depth = 0;
        let mut rest = f;
        while let Some(c) = rest.chars().next() {
            let run = |ok: fn(char) -> bool| rest.find(|c| !ok(c)).unwrap_or(rest.len());
            let quoted = |end: char| {
                let mut from = c.len_utf8();
                loop {
                    from += rest[from..].find(end).map_or(rest.len() - from, |i| i + end.len_utf8());
                    // a doubled quote is part of the text
                    if end == ']' || !rest[from..].starts_with(end) {
                        return from;
                    }
                    from += end.len_utf8();
                }
            };
            let len = match c {
                '"' | '\'' => quoted(c),
                '[' => quoted(']'),
                // `#REF!`, or the operator of a spill
                '#' => ERRORS.iter().find(|e| rest.starts_with(**e)).map_or(1, |e| e.len()),
                _ if c.is_ascii_digit() => run(|c| c.is_ascii_digit() || c == '.'),
                _ if c.is_alphabetic() || c == '_' => run(|c| c.is_alphanumeric() || "_.".contains(c)),
                _ => c.len_utf8(),
            };
            let (token, after) = rest.split_at(len);
            match c {
                '{' | '}' => {
                    depth += if c == '{' { 1 } else { -1 };
                    out.push(c);
                }
                ',' => out.push(if depth > 0 { '\\' } else { ';' }),
                '.' if after.starts_with(|c: char| c.is_ascii_digit()) => out.push(','),
                _ if c.is_ascii_digit() => out.push_str(&token.replace('.', ",")),
                // a name is a function before a parenthesis, and a constant only without one
                _ if (c.is_alphabetic() || c == '_') && !after.starts_with('(') && !matches!(token, "TRUE" | "FALSE") => {
                    out.push_str(token)
                }
                _ => out.push_str(self.words.get(token).map_or(token, String::as_str)),
            }
            rest = after;
        }
        out
    }

    // ───────────── the language ─────────────

    /// `id  formula  formula in Portuguese`, both ways.
    fn translations(&self, _: &Case, text: &str, out: &mut Report) -> Result<(), String> {
        let mut tr = Translator::new();
        for line in text.lines() {
            let [id, en, local] = fields(line)?;
            out.lines += 1;
            if en.starts_with('#') {
                let lang = get_language(PT).ok_or("no pt-BR")?;
                let code = error_from_text(js(en).as_js()).ok_or_else(|| format!("no error {en}"))?;
                let units = |s: String| s.encode_utf16().collect::<Vec<_>>();
                out.same(id, "local", localize_error(code, lang), local);
                for typed in [local.to_owned(), local.to_lowercase()] {
                    let back = canonical_error(&units(typed), lang).map_or("", error_text);
                    out.same(id, "canonical", back, en);
                }
                continue;
            }
            out.same(id, "local", &to_local(&mut tr, en, &pt(None)), local);
            out.same(id, "canonical", &from_local(&mut tr, local, &pt(None)), en);
        }
        Ok(())
    }

    /// `Application.International`.
    fn international(&self, _: &Case, text: &str, out: &mut Report) -> Result<(), String> {
        let l = &self.locale;
        let s = resolve_syntax(&pt(None));
        let letters = l.format_letters.as_ref().ok_or("no letters")?;
        let order = match l.date_order {
            DateOrder::Mdy => "0",
            DateOrder::Dmy => "1",
            DateOrder::Ymd => "2",
        };
        for line in text.lines() {
            let [id, excel] = fields(line)?;
            out.lines += 1;
            let ours = match id {
                "decimal" => [&s.decimal, &l.decimal].map(text_of).join("|"),
                "group" => text_of(&l.group),
                "list" => text_of(&s.list),
                "row" => s.lang.row_letter().to_owned(),
                "column" => s.lang.col_letter().to_owned(),
                "array-column" => text_of(&s.array_col),
                "array-row" => text_of(&s.array_row),
                "date" => text_of(&l.date_sep),
                "time" => text_of(&l.time_sep),
                "year" => text_of(&letters.year),
                "month" => text_of(&letters.month),
                "day" => text_of(&letters.day),
                "hour" => text_of(&letters.hour),
                "minute" => text_of(&letters.minute),
                "second" => text_of(&letters.second),
                "currency" => text_of(&l.currency),
                "general" => l.general_name.as_ref().map(text_of).unwrap_or_default(),
                "date-order" => order.to_owned(),
                _ => return Err(format!("no setting {id}")),
            };
            // the translator and the value locale both have the decimal separator
            let want = if id == "decimal" { format!("{excel}|{excel}") } else { excel.to_owned() };
            out.compare(id, text_distance(&ours, &want), || (ours.clone(), want.clone()));
        }
        Ok(())
    }

    /// One formula entered in Excel and every form it gives back (the first line names the columns; an empty one is the
    /// plain form, `-` was not measured). The id is followed by the table the formula is in.
    fn syntax(&self, case: &Case, text: &str, out: &mut Report) -> Result<(), String> {
        let names: Vec<JsString> = case.prop("names").unwrap_or_default().split(' ').map(js).collect();
        let names = NameSet::new(names.iter().map(JsString::as_js));
        let mut tr = Translator::new();
        for line in text.lines().skip(1) {
            let c: Vec<&str> = line.split('\t').collect();
            let or = |i: usize, plain: &'static str| match c.get(i).copied().unwrap_or_default() {
                "" => c_plain(&c, plain),
                x => x,
            };
            let [head, set, input] = [0, 1, 2].map(|i| c.get(i).copied().unwrap_or_default());
            let (canonical, local, r1c1) = (or(3, "input"), or(4, "canonical"), or(5, "canonical"));
            let (r1c1_local, file, shown, shown_canonical) = (or(6, "local"), or(7, "canonical"), or(8, "local"), or(9, "canonical"));
            let (id, table) = head.split_once(' ').unwrap_or((head, ""));
            let table = (!table.is_empty()).then(|| js(table));
            out.lines += 1;
            let a1 = SyntaxOptions { names: Some(&names), ..pt(table.as_ref()) };
            let rc = SyntaxOptions { r1c1: true, ..a1 };
            out.same(id, "local", &to_local(&mut tr, canonical, &a1), local);
            out.same(id, "canonical", &from_local(&mut tr, local, &a1), canonical);
            out.same(id, "r1c1-local", &to_local(&mut tr, r1c1, &rc), r1c1_local);
            out.same(id, "r1c1", &from_local(&mut tr, r1c1_local, &rc), r1c1);
            if shown != "-" {
                // an @ the file does not have (`=@A1:A3` is saved as `A1:A3`) comes back when it is opened, before any
                // translation: the engine's reader puts it there too
                let legacy = canonical.contains('@') && !file.contains("SINGLE") && !file.contains('@') && !file.contains('[');
                let opened = legacy.then(|| opened_legacy(file));
                out.same(id, "shown", &to_local(&mut tr, opened.as_deref().unwrap_or(file), &a1), shown);
                out.same(id, "shown-canonical", &from_local(&mut tr, shown, &a1), shown_canonical);
            }
            match set {
                "f2Local" => out.same(id, "typed", &from_local(&mut tr, input, &a1), canonical),
                "r1c1Local" => out.same(id, "typed", &from_local(&mut tr, input, &rc), r1c1),
                _ => {}
            }
            // in English the translation changes nothing
            if !canonical.contains("_xludf.") {
                let en = SyntaxOptions { lang: LangSpec::Id("en-US"), ..a1 };
                out.same(id, "en-local", &to_local(&mut tr, canonical, &en), canonical);
                out.same(id, "en-canonical", &from_local(&mut tr, canonical, &en), canonical);
            }
        }
        Ok(())
    }

    /// Formulas of an old file as Excel shows them: the file has them without the `@`.
    fn implicit(&self, _: &Case, text: &str, out: &mut Report) -> Result<(), String> {
        let bare = |f: &str| f.replace("_xlfn.", "").replace("_xlws.", "");
        for excel in text.lines() {
            let f = excel.replace('@', "");
            out.lines += 1;
            let ours = opened_legacy(&f);
            // the formula without the `@` is the id
            let id = f.trim_start_matches('=').replace(['=', ' '], "_");
            out.compare(&id, text_distance(&bare(&ours), &bare(excel)), || (ours.clone(), excel.to_owned()));
        }
        Ok(())
    }

    // ───────────── number formats ─────────────

    /// `id  format code  value  text  value  text…` (`builtin:14` is a format id of the file).
    fn formats(&self, _: &Case, text: &str, out: &mut Report) -> Result<(), String> {
        for line in text.lines() {
            let c: Vec<&str> = line.split('\t').collect();
            let [id, code, pairs @ ..] = &c[..] else { return Err(format!("{line}: no format")) };
            let code = match code.strip_prefix("builtin:").and_then(|n| n.parse().ok()) {
                Some(n) => builtin_format_code(n, uo_numfmt::pt_br()).map(str::to_owned),
                None => Some(real(code)),
            };
            let code: Option<Vec<u16>> = code.map(|c| c.encode_utf16().collect());
            for (i, p) in pairs.chunks(2).enumerate() {
                let [v, excel] = p else { return Err(format!("{line}: a value without its text")) };
                let v = Array::read(v)?;
                let units: Vec<u16>;
                let value = match v.data.first() {
                    Some(V::Num(x)) => Value::Num(*x),
                    Some(V::Str(s)) => {
                        units = s.encode_utf16().collect();
                        Value::Str(&units)
                    }
                    _ => return Err(format!("{line}: a value is a number or a text")),
                };
                out.lines += 1;
                let ours = format_value(value, code.as_deref(), &FormatOptions::default()).text_lossy();
                out.compare(&format!("{id}.{}", i + 1), text_distance(&ours, &real(excel)), || (ours.clone(), real(excel)));
            }
        }
        Ok(())
    }
}

// ───────────────────────── the report ─────────────────────────

#[derive(Default)]
struct Report {
    outcome: Outcome,
    known: HashMap<String, String>,
    lines: usize,
}

impl Report {
    /// Records how far the line `id` is; `texts` are ours and Excel's.
    fn compare(&mut self, id: &str, by: f64, texts: impl FnOnce() -> (String, String)) {
        if by == 0.0 {
            return;
        }
        // a form asked twice (`:canonical`) adds up
        match self.outcome.off.iter_mut().find(|(k, _)| k == id) {
            Some((_, was)) => *was += by,
            None => self.outcome.add(id, by),
        }
        let why = self.known.get(id);
        self.outcome.note(|| {
            let (ours, excel) = texts();
            format!("{id}: {ours}, Excel {excel}{}", why.map(|w| format!(" ({w})")).unwrap_or_default())
        });
    }

    fn same(&mut self, id: &str, what: &str, ours: &str, excel: &str) {
        self.compare(&format!("{id}:{what}"), text_distance(ours, excel), || (ours.to_owned(), excel.to_owned()));
    }
}

/// `!known`: a reason and the ids it is about.
fn known(case: &Case) -> HashMap<String, String> {
    let lines = case.record("known").into_iter().flat_map(str::lines);
    lines.filter_map(|l| l.split_once('\t')).flat_map(|(why, ids)| ids.split(' ').map(|i| (i.to_owned(), why.to_owned()))).collect()
}

// ───────────────────────── the lines ─────────────────────────

const ERRORS: [&str; 16] = [
    "#NULL!",
    "#DIV/0!",
    "#VALUE!",
    "#REF!",
    "#NAME?",
    "#NUM!",
    "#N/A",
    "#GETTING_DATA",
    "#SPILL!",
    "#CALC!",
    "#FIELD!",
    "#BLOCKED!",
    "#CONNECT!",
    "#UNKNOWN!",
    "#BUSY!",
    "#PYTHON!",
];

#[derive(Debug, Clone, PartialEq)]
enum V {
    Empty,
    Num(f64),
    Str(String),
    Bool(bool),
    Err(String),
}

/// Rows of values.
#[derive(Debug, Clone, PartialEq)]
struct Array {
    cols: usize,
    data: Vec<V>,
}

struct Ours {
    value: Array,
    /// as the formula bar shows it
    formula: String,
}

impl std::fmt::Display for V {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            V::Empty => f.write_str("(empty)"),
            V::Num(x) => f.write_str(&to_js_string(*x)),
            V::Str(s) => write!(f, "{s:?}"),
            V::Bool(b) => f.write_str(if *b { "TRUE" } else { "FALSE" }),
            V::Err(e) => f.write_str(e),
        }
    }
}

impl std::fmt::Display for Array {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        for (i, v) in self.data.iter().enumerate() {
            f.write_str(if i == 0 {
                ""
            } else if i % self.cols == 0 {
                ";"
            } else {
                ","
            })?;
            write!(f, "{v}")?;
        }
        Ok(())
    }
}

impl Array {
    /// `1,"x";TRUE,#N/A`.
    fn read(text: &str) -> Result<Array, String> {
        let (mut data, mut cols, mut rest) = (Vec::new(), 0, text);
        loop {
            let len = if rest.starts_with('"') {
                let mut from = 1;
                loop {
                    from += rest[from..].find('"').ok_or_else(|| format!("{text}: a text without its end"))? + 1;
                    if !rest[from..].starts_with('"') {
                        break from;
                    }
                    from += 1;
                }
            } else {
                rest.find([',', ';']).unwrap_or(rest.len())
            };
            let (v, after) = rest.split_at(len);
            data.push(match v {
                "" => V::Empty,
                "TRUE" => V::Bool(true),
                "FALSE" => V::Bool(false),
                _ if v.starts_with('"') => V::Str(real(&v[1..len - 1].replace("\"\"", "\""))),
                _ if ERRORS.contains(&v) => V::Err(v.to_owned()),
                _ => V::Num(v.parse().map_err(|_| format!("{v} is not a value"))?),
            });
            let Some(end) = after.chars().next() else { break };
            if end == ';' && cols == 0 {
                cols = data.len();
            }
            rest = &after[1..];
        }
        let cols = if cols == 0 { data.len() } else { cols };
        if !data.len().is_multiple_of(cols) {
            return Err(format!("{text}: rows of different lengths"));
        }
        Ok(Array { cols, data })
    }
}

/// A line of `!cases`.
struct Formula<'a> {
    id: &'a str,
    at: (u32, u32),
    legacy: bool,
    formula: &'a str,
    /// `None`: Excel refused the formula
    value: Option<Array>,
    spills: bool,
    text: Option<&'a str>,
    shown: Option<&'a str>,
    local: Option<&'a str>,
}

impl<'a> Formula<'a> {
    fn read(line: &'a str) -> Result<Formula<'a>, String> {
        let mut it = line.split('\t');
        let (Some(head), Some(formula), Some(value)) = (it.next(), it.next(), it.next()) else {
            return Err("not \"id<TAB>formula<TAB>value\"".into());
        };
        let mut words = head.split(' ');
        let id = words.next().unwrap_or_default();
        let mut f = Formula { id, at: (99, 25), legacy: false, formula, value: None, spills: false, text: None, shown: None, local: None };
        for w in words {
            if w == "legacy" {
                f.legacy = true;
            } else {
                f.at = area(w).map(|a| (a.r1, a.c1))?;
            }
        }
        if matches!(value, "" | "?") {
            return Err("no value: ask Excel (tools/conformance/calc-cases.py excel)".into());
        }
        if value != "refused" {
            let spill = value.strip_prefix('{').and_then(|v| v.strip_suffix('}'));
            f.spills = spill.is_some();
            f.value = Some(Array::read(spill.unwrap_or(value))?);
        }
        for c in it {
            match c.chars().next() {
                Some('\'') => f.text = Some(&c[1..]),
                Some('=') => f.shown = Some(c),
                Some('~') => f.local = Some(&c[1..]),
                _ => return Err(format!("{c}: not a column")),
            }
        }
        Ok(f)
    }
}

/// `v` as the cell shows it, in the format Excel gave the cell on entry (told by its text `like`).
fn display(v: &V, like: &str) -> String {
    let lang = get_language(PT);
    let x = match v {
        V::Empty => return String::new(),
        V::Str(s) => return s.clone(),
        V::Bool(b) => return lang.map(|l| localize_bool(*b, l).to_owned()).unwrap_or_default(),
        V::Err(e) => {
            let code = error_from_text(js(e).as_js());
            return lang.zip(code).map(|(l, c)| localize_error(c, l).to_owned()).unwrap_or_default();
        }
        V::Num(x) => *x,
    };
    let code = if like.contains("R$ ") {
        "\"R$\" #,##0.00;[Red]-\"R$\" #,##0.00"
    } else if like.ends_with('%') {
        "0%"
    } else if like.ends_with("AM") || like.ends_with("PM") {
        "h:mm AM/PM"
    } else {
        let mut out = String::new();
        // the sign takes a place, and is not counted by the formatter
        let width = if x < 0.0 { GENERAL_WIDTH - 1 } else { GENERAL_WIDTH };
        format_general_into(x, uo_numfmt::pt_br(), width, &mut FormatBuf::new(), &mut out);
        return out;
    };
    let code: Vec<u16> = code.encode_utf16().collect();
    format_value(Value::Num(x), Some(&code), &FormatOptions::default()).text_lossy()
}

/// Control characters from their pictures.
fn real(text: &str) -> String {
    let picture = |c: char| ('\u{2400}'..'\u{2420}').contains(&c);
    if !text.contains(picture) {
        return text.to_owned();
    }
    text.chars().map(|c| if picture(c) { char::from((u32::from(c) - 0x2400) as u8) } else { c }).collect()
}

fn js(s: &str) -> JsString {
    JsString::from_str_js(&real(s))
}

fn text_of(s: &JsString) -> String {
    s.as_js().to_string_lossy()
}

fn fields<const N: usize>(line: &str) -> Result<[&str; N], String> {
    <[&str; N]>::try_from(line.split('\t').collect::<Vec<_>>()).map_err(|_| format!("{line}: not {N} columns"))
}

/// The plain form of a column of `!syntax`: the column it repeats.
fn c_plain<'a>(c: &[&'a str], plain: &str) -> &'a str {
    let col = |i: usize| c.get(i).copied().filter(|x| !x.is_empty());
    let canonical = || col(3).or(col(2)).unwrap_or_default();
    match plain {
        "local" => col(4).unwrap_or_else(canonical),
        _ => canonical(),
    }
}

fn pt(table: Option<&JsString>) -> SyntaxOptions<'_> {
    SyntaxOptions { lang: LangSpec::Id(PT), in_table: table.map(JsString::as_js), ..SyntaxOptions::default() }
}

/// A formula of a file from before the dynamic arrays as the engine opens it, with the `@` Excel puts in.
fn opened_legacy(f: &str) -> String {
    let mut ast = Ast::new();
    match FormulaParser::new().parse(&mut ast, js(f.trim_start_matches('=')).as_js(), &ParseOptions::default()) {
        Ok(n) => {
            let root = legacy_to_dynamic(&mut ast, n, &NoNames).root;
            let p = print_formula(&ast, root, &PrintOptions { ui: true, ..PrintOptions::default() });
            format!("={}", p.as_js().to_string_lossy())
        }
        Err(e) => format!("{e:?}"),
    }
}

fn to_local(tr: &mut Translator, f: &str, o: &SyntaxOptions<'_>) -> String {
    text_of(&tr.to_local(js(f).as_js(), o))
}

fn from_local(tr: &mut Translator, f: &str, o: &SyntaxOptions<'_>) -> String {
    text_of(&tr.from_local(js(f).as_js(), o))
}

// ───────────────────────── distances ─────────────────────────

/// Another type, another error, another size.
const OTHER: f64 = 16.0;

/// Equal as Excel shows them: 15 significant digits.
fn same_number(a: f64, b: f64) -> bool {
    let digits = |x: f64| to_precision(x, 15).map(|s| to_number(&s));
    a == b || matches!((digits(a), digits(b)), (Ok(x), Ok(y)) if x == y)
}

/// The digits lost: 1 when only the 15th differs, 15 when the first does.
fn number_distance(ours: f64, excel: f64) -> f64 {
    if same_number(ours, excel) {
        return 0.0;
    }
    // next to 0 there is no first digit: the difference itself counts
    let scale = if excel == 0.0 { 1.0 } else { abs(excel) };
    let agree = floor(-log10(abs(ours - excel) / scale));
    max(1.0, min(15.0, 15.0 - agree))
}

/// The characters to insert, delete or replace, up to 99.
fn text_distance(a: &str, b: &str) -> f64 {
    if a == b {
        return 0.0;
    }
    let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
    let head = a.iter().zip(&b).take_while(|(x, y)| x == y).count();
    let (a, b) = (&a[head..], &b[head..]);
    let tail = a.iter().rev().zip(b.iter().rev()).take_while(|(x, y)| x == y).count();
    let (a, b) = (&a[..a.len() - tail], &b[..b.len() - tail]);
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, x) in a.iter().enumerate() {
        let mut corner = std::mem::replace(&mut row[0], i + 1);
        for (j, y) in b.iter().enumerate() {
            let here = (corner + usize::from(x != y)).min(row[j] + 1).min(row[j + 1] + 1);
            corner = std::mem::replace(&mut row[j + 1], here);
        }
    }
    row[b.len()].min(99) as f64
}

fn value_distance(ours: &V, excel: &V) -> f64 {
    match (ours, excel) {
        (V::Num(a), V::Num(b)) => number_distance(*a, *b),
        // Excel gives 0 for a reference to an empty cell
        (V::Empty, V::Num(b)) if *b == 0.0 => 0.0,
        (V::Str(a), V::Str(b)) => min(text_distance(a, b), 15.0),
        (a, b) if a == b => 0.0,
        _ => OTHER,
    }
}

/// The worst cell and the sum of all of them.
fn array_distance(ours: &Array, excel: &Array, spills: bool) -> (f64, f64) {
    if (!spills && ours.data.len() != 1) || ours.cols != excel.cols || ours.data.len() != excel.data.len() {
        return (OTHER, OTHER);
    }
    let cells = ours.data.iter().zip(&excel.data).map(|(a, b)| value_distance(a, b));
    cells.fold((0.0, 0.0), |(worst, sum), by| (max(worst, by), sum + by))
}

// ───────────────────────── the workbook ─────────────────────────

#[derive(Clone)]
enum Cell {
    Value(V),
    Formula(String),
}

type Cells = BTreeMap<(u32, u32), Cell>;

/// The workbook the setup lines describe.
#[derive(Default)]
struct Book {
    cells: Cells,
    sheets: Vec<(String, Cells)>,
    names: Vec<(String, String)>,
    /// name, range, with a totals row
    tables: Vec<(String, String, bool)>,
    hidden: Vec<u32>,
    filtered: Vec<u32>,
    date1904: bool,
}

fn area(a1: &str) -> Result<uo_calc::Area, String> {
    a1_to_area(js(a1).as_js(), SheetIx(0)).ok_or_else(|| format!("{a1} is not a range"))
}

/// `range  values` pairs into `cells`; a value of nothing takes the cell away.
fn fill(cells: &mut Cells, pairs: &[&str]) -> Result<(), String> {
    for p in pairs.chunks(2) {
        let [range, values] = p else { return Err("a range without its values".into()) };
        let a = area(range)?;
        if let Some(f) = values.strip_prefix('=') {
            cells.insert((a.r1, a.c1), Cell::Formula(f.to_owned()));
            continue;
        }
        let v = Array::read(values)?;
        let at = (a.r1..=a.r2).flat_map(|r| (a.c1..=a.c2).map(move |c| (r, c)));
        if ((a.c2 - a.c1 + 1) as usize, ((a.r2 - a.r1 + 1) as usize)) != (v.cols, v.data.len() / v.cols) {
            return Err(format!("{range} has another size than its values"));
        }
        for (k, v) in at.zip(v.data) {
            match v {
                V::Empty => drop(cells.remove(&k)),
                v => drop(cells.insert(k, Cell::Value(v))),
            }
        }
    }
    Ok(())
}

impl Book {
    fn setup(&mut self, line: &str) -> Result<(), String> {
        let c: Vec<&str> = line.split('\t').collect();
        let rows = |list: &str| list.split(',').map(|r| r.parse::<u32>().ok()?.checked_sub(1)).collect::<Option<Vec<u32>>>();
        match &c[..] {
            ["cells", pairs @ ..] => {
                *self = Book::default();
                fill(&mut self.cells, pairs)?;
            }
            ["cells+", pairs @ ..] => fill(&mut self.cells, pairs)?,
            ["sheet", name, pairs @ ..] => {
                let mut cells = Cells::new();
                fill(&mut cells, pairs)?;
                self.sheets.push(((*name).to_owned(), cells));
            }
            ["name", name, f] => self.names.push(((*name).to_owned(), f.trim_start_matches('=').to_owned())),
            ["table", name, range] => self.tables.push(((*name).to_owned(), (*range).to_owned(), false)),
            ["table", name, range, "totals"] => self.tables.push(((*name).to_owned(), (*range).to_owned(), true)),
            ["hidden", list] => self.hidden = rows(list).ok_or("not row numbers")?,
            ["filtered", list] => self.filtered = rows(list).ok_or("not row numbers")?,
            ["1904"] => self.date1904 = true,
            _ => return Err("an unknown setup line".into()),
        }
        Ok(())
    }

    /// The store and the engine's input with the formula in its cell.
    fn build(&self, f: &Formula<'_>) -> Result<(Store, EngineInput), String> {
        let mut store = Store::new();
        store.date1904 = self.date1904;
        let mut input = EngineInput { dynamic_cm: vec![DYNAMIC], ..EngineInput::default() };
        let first = (if self.sheets.is_empty() { "Planilha1" } else { "Sheet1" }, &self.cells);
        for (i, (name, cells)) in std::iter::once(first).chain(self.sheets.iter().map(|(n, c)| (n.as_str(), c))).enumerate() {
            let err = |e| format!("{e:?}");
            let sheet = store.add_sheet().map_err(err)?;
            input.sheet_names.push(js(name));
            let own = (i == 0).then(|| (f.at, file_formula(f.formula.trim_start_matches('='), f.at, !f.legacy)));
            let mut all: BTreeMap<(u32, u32), FileCell> = cells.iter().map(|(k, c)| (*k, file_cell(c, *k))).collect();
            all.extend(own);
            let mut load = store.load_sheet(sheet).map_err(err)?;
            let mut row = None;
            for ((r, c), cell) in &all {
                if row != Some(*r) {
                    load.row(*r, RowMeta::default()).map_err(err)?;
                    row = Some(*r);
                }
                load.cell(*c, cell).map_err(err)?;
            }
            load.finish().map_err(err)?;
        }
        if let Some(s) = store.sheets.first_mut() {
            // measured: with a filter on, SUBTOTAL 1 to 11 leave out the rows hidden by hand too
            let by_hand = if self.filtered.is_empty() { &[][..] } else { &self.hidden };
            self.hidden.iter().for_each(|&r| s.hidden.insert(r));
            self.filtered.iter().chain(by_hand).for_each(|&r| s.filtered.insert(r));
        }
        input.names = self.names.iter().map(|(n, f)| NameInput { name: js(n), formula: js(f), sheet: None }).collect();
        for (name, range, totals) in &self.tables {
            let a = area(range)?;
            let columns = (a.c1..=a.c2).map(|c| match self.cells.get(&(a.r1, c)) {
                Some(Cell::Value(V::Str(s))) => js(s),
                Some(Cell::Value(v)) => js(&v.to_string()),
                _ => js(&format!("Coluna{}", c - a.c1 + 1)),
            });
            input.tables.push(TableInput {
                name: js(name),
                sheet: 0,
                r#ref: js(range),
                header_rows: 1,
                totals_rows: u32::from(*totals),
                columns: columns.collect(),
            });
        }
        Ok((store, input))
    }
}

fn file_cell(cell: &Cell, at: (u32, u32)) -> FileCell {
    let v = match cell {
        Cell::Formula(f) => return file_formula(f, at, true),
        Cell::Value(v) => v,
    };
    let (t, text) = match v {
        V::Num(x) => (None, if *x == 0.0 && x.is_sign_negative() { "-0".to_owned() } else { to_js_string(*x) }),
        V::Bool(b) => (Some("b"), u8::from(*b).to_string()),
        V::Err(e) => (Some("e"), e.clone()),
        V::Str(s) => {
            let is = Some(InlineText { text: Some(JsString::from_str_js(s)), runs: None });
            return FileCell { r#ref: Some(js(&a1_ref(at.0, at.1))), t: Some(js("inlineStr")), is, ..FileCell::default() };
        }
        V::Empty => (None, String::new()),
    };
    FileCell { r#ref: Some(js(&a1_ref(at.0, at.1))), t: t.map(js), v: Some(js(&text)), ..FileCell::default() }
}

fn file_formula(f: &str, at: (u32, u32), dynamic: bool) -> FileCell {
    FileCell {
        r#ref: Some(js(&a1_ref(at.0, at.1))),
        f: Some(js(f)),
        fa: dynamic.then(|| FormulaAttrs { t: Some(FormulaType::Array), ..FormulaAttrs::default() }),
        cm: dynamic.then_some(DYNAMIC),
        ..FileCell::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The distances of one line of `!cases`.
    fn off(line: &str) -> Vec<(String, f64)> {
        let mut case = Case { name: "x".into(), ..Case::default() };
        case.set_record("cases", Some(line.into()));
        Calc::default().check(&case).unwrap().off
    }

    #[test]
    fn a_distance_grows_with_the_difference() {
        for (a, b, by) in [
            (1.0, 1.0, 0.0),
            (1.0 / 3.0, 0.333333333333333, 0.0),
            (6.879686542820605, 6.879686542820613, 1.0),
            (1.2345678, 1.2345679, 8.0),
            (1.5, 1.25, 15.0),
            (1e-9, 0.0, 6.0),
            (3.0, -3.0, 15.0),
        ] {
            assert_eq!(number_distance(a, b), by, "{a} {b}");
        }
        assert_eq!(text_distance("=SUM(A1:A3)", "=SUM(@A1:A3)"), 1.0);
        assert_eq!(text_distance("abc", ""), 3.0);
        assert_eq!(value_distance(&V::Str("1".into()), &V::Num(1.0)), OTHER);
        assert_eq!(value_distance(&V::Err("#N/A".into()), &V::Err("#NUM!".into())), OTHER);
    }

    #[test]
    fn each_column_is_compared_and_what_was_not_asked_is_told() {
        assert_eq!(off("1\t=1/4\t0.25"), []);
        // `1:text` too: the text Excel displayed is the one of its value
        assert_eq!(off("1\t=1/4\t0.2500000001")[0], ("1".to_owned(), 6.0));
        assert_eq!(off("1\t={1,2;3,4}\t{1,2;3,5}"), [("1".to_owned(), 15.0)]);
        assert_eq!(off("1\t={1,2;3,4}\t{1,2.1;3,5}"), [("1".to_owned(), 15.0), ("1:cells".to_owned(), 29.0)]);
        assert_eq!(off("1\t={1,2;3,4}\t{1,2}"), [("1".to_owned(), 16.0)]);
        assert_eq!(off("1\t=SUM(1)\t1\t=SUM(1,2)\t~=SOMA(1;2)"), [("1:formula".to_owned(), 2.0), ("1:local".to_owned(), 2.0)]);
        assert_eq!(off("1\t=SUM(1)\t1\t=?\t~?"), []);
        let mut case = Case { name: "x".into(), ..Case::default() };
        case.set_record("cases", Some("1\t=1\t1\t~?".into()));
        assert!(Calc::default().check(&case).unwrap().in_part);
        case.set_record("cases", Some("1\t=1\trefused".into()));
        assert!(Calc::default().check(&case).is_err());
    }
}
