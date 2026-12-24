//! `!steps`: an editing session of Excel, replayed on [`Session`].
//!
//! A line starting with `>` is what was done; the lines under it are cells as Excel showed them afterwards:
//!
//! ```text
//! > open
//! A1<tab>2.5<tab>t:2,5             the value, and what else Excel was asked (below)
//! > clear<tab>A1:B3
//! A1<tab>
//! > undo
//! ```
//!
//! A value is a number, `'text`, `TRUE`/`FALSE`, an error (`#N/A`), nothing (an empty cell), `+1` (more than before
//! the step) or `?` (not compared). After it: `f:` the formula in English (nothing: the cell has none), `a:` the area of
//! its array, `b:` the formula bar, `t:` the text shown in the column, `s:` 1 when the cell has a style.
//!
//! **A cell stays what its last line says**: after every step all the cells named so far are compared, so a step lists
//! only what Excel changed. `undo` and `redo` give back the cells of that moment. After a `>?` Excel was asked only for the
//! cells listed under it.
//!
//! | step | |
//! |---|---|
//! | `open` | the workbook opened anew (a blank one when the document has no parts) |
//! | `set REF TEXT` | the text typed in the cell (pt-BR) |
//! | `clear`, `clearall`, `clearformats RANGE` | the three commands of the ribbon |
//! | `filldown RANGE`, `copy RANGE`, `paste REF [TEXT]` | |
//! | `undo`, `redo`, `calc` | |
//! | `replace HOW QUERY [TEXT]` | Replace All, undone before the next step |
//! | `find HOW FROM QUERY [CELLS]`, then `= REF …` | every cell Find Next stops at, searching from FROM (CELLS: not asked) |
//! | `fold QUERY [+TEXT …] [-TEXT …]` | whether each character is found by QUERY, without match case (code points) |
//!
//! HOW is any of `part`, `whole`, `case`, `values`.
//!
//! The distances are `STEP:CELL` and `STEP:CELL:formula` (`array`, `bar`, `text`, `style`), with the number of the step
//! from 1: how many digits, or how many characters, are wrong ([`apart`]). `STEP:find` counts the cells found too many or
//! too few, `STEP:U+CODE` is a character that a search takes otherwise, and `STEP:refused` an edit that was not made.

use std::collections::BTreeMap;

use uo_calc::value::Scalar;
use uo_calc::{RandomSource, SheetIx};
use uo_jsnum::math::{abs, ceil, log10, max, min};
use uo_testkit::corpus::Case;
use uo_xlsx::export::PdfFont;
use uo_xlsx::grid::cf::CfClock;
use uo_xlsx::grid::measure::{FontDesc, IdentityEnv, Measurer};
use uo_xlsx::session::{ClearKind, FindOptions, Session, SessionOpts};

use super::{a1, clock, fields, saved, words};
use crate::Outcome;

/// A value as a record writes it.
#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Num(f64),
    Text(String),
    Bool(bool),
    Err(String),
    Empty,
}

/// How far a value is from Excel's: the significant digits lost of a number, the characters that differ of a text (1 to
/// 15); 16 for a value of another kind.
pub fn apart(a: &Value, b: &Value) -> f64 {
    match (a, b) {
        (a, b) if a == b => 0.0,
        (Value::Num(a), Value::Num(b)) => {
            let near = abs(a - b) / max(abs(*a), abs(*b));
            min(15.0, max(1.0, 16.0 + ceil(log10(near))))
        }
        (Value::Text(a), Value::Text(b)) => letters(a, b),
        _ => 16.0,
    }
}

/// The characters between the first and the last that differ (at most 15).
fn letters(a: &str, b: &str) -> f64 {
    let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
    let same = |x: &mut dyn Iterator<Item = (&char, &char)>| x.take_while(|(x, y)| x == y).count();
    let head = same(&mut a.iter().zip(&b));
    let tail = same(&mut a[head..].iter().rev().zip(b[head..].iter().rev()));
    (a.len().max(b.len()) - head - tail).min(15) as f64
}

impl std::fmt::Display for Value {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Value::Num(x) => write!(f, "{x}"),
            Value::Text(t) => write!(f, "'{t}"),
            Value::Bool(b) => f.write_str(if *b { "TRUE" } else { "FALSE" }),
            Value::Err(e) => f.write_str(e),
            Value::Empty => f.write_str("nothing"),
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
enum Expected {
    Is(Value),
    More(f64),
    Any,
}

impl std::fmt::Display for Expected {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Expected::Is(v) => v.fmt(f),
            Expected::More(n) => write!(f, "{n} more"),
            Expected::Any => f.write_str("?"),
        }
    }
}

/// A cell as Excel showed it; `None` = not asked.
#[derive(Debug, Clone, PartialEq)]
struct Want {
    value: Expected,
    formula: Option<String>,
    array: Option<String>,
    bar: Option<String>,
    text: Option<String>,
    styled: Option<bool>,
}

type Cells = BTreeMap<String, Want>;

struct Step {
    action: Vec<String>,
    /// `>?`
    only_listed: bool,
    cells: Vec<(String, Want)>,
    /// `= REF …`
    found: Vec<String>,
}

fn want(f: &[String]) -> Result<Want, String> {
    let v = f.get(1).map_or("", String::as_str);
    let value = match v {
        "?" => Expected::Any,
        "" => Expected::Is(Value::Empty),
        "TRUE" => Expected::Is(Value::Bool(true)),
        "FALSE" => Expected::Is(Value::Bool(false)),
        v if v.starts_with('#') => Expected::Is(Value::Err(v.to_owned())),
        v if v.starts_with('+') => Expected::More(super::num(&v[1..])?),
        v => match v.strip_prefix('\'') {
            Some(t) => Expected::Is(Value::Text(t.to_owned())),
            None => Expected::Is(Value::Num(super::num(v)?)),
        },
    };
    let mut w = Want { value, formula: None, array: None, bar: None, text: None, styled: None };
    for x in f.iter().skip(2) {
        let (k, v) = x.split_once(':').ok_or_else(|| format!("\"{x}\" has no f:, a:, b:, t: or s:"))?;
        let v = v.to_owned();
        match k {
            "f" => w.formula = Some(v),
            "a" => w.array = Some(v),
            "b" => w.bar = Some(v),
            "t" => w.text = Some(v),
            "s" => w.styled = Some(v == "1"),
            _ => return Err(format!("unknown \"{k}:\"")),
        }
    }
    Ok(w)
}

fn parse(record: &str) -> Result<Vec<Step>, String> {
    let mut steps: Vec<Step> = Vec::new();
    for (n, line) in record.lines().enumerate() {
        let at = |e: String| format!("!steps line {}: {e}", n + 1);
        if let Some(a) = line.strip_prefix('>') {
            let only_listed = a.starts_with('?');
            let action = fields(a.trim_start_matches('?').trim_start_matches(' '));
            steps.push(Step { action, only_listed, cells: Vec::new(), found: Vec::new() });
            continue;
        }
        let step = steps.last_mut().ok_or_else(|| at("a cell before the first step".into()))?;
        if let Some(r) = line.strip_prefix('=') {
            step.found.extend(words(r).map(str::to_owned));
            continue;
        }
        let f = fields(line);
        a1(&f[0]).map_err(at)?;
        step.cells.push((f[0].clone(), want(&f).map_err(at)?));
    }
    Ok(steps)
}

pub fn check(case: &Case, record: &str, fonts: &[PdfFont], out: &mut Outcome) -> Result<(), String> {
    let mut r = Replay {
        case,
        bytes: super::workbook(case)?,
        fonts: Advances::new(fonts)?,
        session: None,
        now: Cells::new(),
        undo: Vec::new(),
        redo: Vec::new(),
        number: 0,
        out: &mut *out,
    };
    let steps = parse(record)?;
    for step in &steps {
        r.number += 1;
        r.step(step).map_err(|e| format!("{}: {e}", step.action.join(" ")))?;
    }
    let Some(mut s) = r.session else { return Err("!steps never opens the workbook".into()) };
    if let Some(repaired) = case.prop("repaired") {
        let ours = s.book.repaired_elements > 0;
        out.add("repaired", f64::from(u8::from(ours != (repaired == "yes"))));
        if ours != (repaired == "yes") {
            out.note(|| format!("repaired: {}", s.book.repaired_elements));
        }
    }
    if let Some(sheet) = case.record("saved") {
        saved::check(&mut s, sheet, out)?;
    }
    Ok(())
}

struct Replay<'a> {
    case: &'a Case,
    bytes: Option<Vec<u8>>,
    fonts: Advances,
    session: Option<Session>,
    now: Cells,
    undo: Vec<Cells>,
    redo: Vec<Cells>,
    /// of the step, from 1
    number: usize,
    out: &'a mut Outcome,
}

impl Replay<'_> {
    fn differs(&mut self, step: &Step, key: &str, by: f64, what: impl FnOnce() -> String) {
        self.out.add(format!("{}:{key}", self.number), by);
        self.out.note(|| format!("after \"{}\": {}", step.action.join(" "), what()));
    }

    fn open(&mut self) -> Result<Session, String> {
        let opts = SessionOpts { clock: clock(self.case)?, ..SessionOpts::default() };
        let random = RandomSource::seeded(7);
        match &self.bytes {
            Some(b) => Session::open(b, opts, random),
            None => Session::new_blank(opts, random),
        }
        .map_err(|e| e.to_string())
    }

    fn step(&mut self, step: &Step) -> Result<(), String> {
        let arg = |i: usize| step.action.get(i).map(String::as_str).ok_or_else(|| format!("no argument {i}"));
        let action = arg(0)?;
        if action == "open" {
            self.session = Some(self.open()?);
            self.now.clear();
            self.undo.clear();
            self.redo.clear();
            return self.compare(step, &BTreeMap::new());
        }
        let mut s = self.session.take().ok_or("the workbook is not open")?;
        // what `+n` counts from
        let mut before = BTreeMap::new();
        for (r, w) in &step.cells {
            if matches!(w.value, Expected::More(_)) {
                before.insert(r.clone(), value(&mut s, r)?);
            }
        }
        let mut replaced = None;
        match action {
            "undo" | "redo" => {
                let done = if action == "undo" { s.undo() } else { s.redo() };
                let (from, to) = if action == "undo" { (&mut self.undo, &mut self.redo) } else { (&mut self.redo, &mut self.undo) };
                let cells = from.pop().ok_or("Excel had nothing to go back to")?;
                to.push(std::mem::replace(&mut self.now, cells));
                if !done {
                    self.differs(step, "refused", 1.0, || "refused".into());
                }
            }
            "find" => {
                self.find(&mut s, step)?;
                self.session = Some(s);
                return Ok(());
            }
            "fold" => {
                self.fold(step)?;
                self.session = Some(s);
                return Ok(());
            }
            "replace" => {
                self.undo.push(self.now.clone());
                replaced = Some(s.replace_all(&units(arg(2)?), &units(arg(3).unwrap_or_default()), options(arg(1)?)?));
            }
            _ => {
                self.undo.push(self.now.clone());
                self.redo.clear();
                if !edit(&mut s, &step.action)? {
                    self.differs(step, "refused", 1.0, || "refused".into());
                }
            }
        }
        self.session = Some(s);
        self.compare(step, &before)?;
        if let Some(n) = replaced {
            // what was replaced goes back; a search that found nothing left nothing to undo
            if n > 0 {
                let _ = self.session.as_mut().is_some_and(Session::undo);
            }
            self.now = self.undo.pop().unwrap_or_default();
        }
        Ok(())
    }

    /// The cells against the engine's: all of them, or the ones listed after a `>?`.
    fn compare(&mut self, step: &Step, before: &BTreeMap<String, Value>) -> Result<(), String> {
        let listed: Cells = step.cells.iter().cloned().collect();
        let asked = if step.only_listed {
            listed
        } else {
            self.now.extend(listed);
            self.now.clone()
        };
        let mut s = self.session.take().ok_or("the workbook is not open")?;
        let shown = if asked.values().any(|w| w.text.is_some()) { self.shown(&mut s)? } else { BTreeMap::new() };
        for (r, w) in &asked {
            let got = value(&mut s, r)?;
            let by = match &w.value {
                Expected::Any => 0.0,
                Expected::Is(v) => apart(&got, v),
                Expected::More(n) => match (before.get(r), &got) {
                    (Some(Value::Num(a)), Value::Num(b)) => apart(&Value::Num(b - a), &Value::Num(*n)),
                    // a cell of an earlier step
                    (None, _) => 0.0,
                    _ => 16.0,
                },
            };
            if by > 0.0 {
                self.differs(step, r, by, || format!("{r} is {got}, Excel {}", w.value));
            }
            let (formula, array) = formula(&s, r)?;
            let (col, row) = a1(r)?;
            let styled = s.book.store.style_at(SheetIx(0), row - 1, col - 1) != 0.0;
            let bar = w.bar.as_ref().map(|_| String::from_utf16_lossy(&s.bar_text(0, col, row).edit));
            let text = shown.get(r).cloned().unwrap_or_default();
            let pairs = [
                ("formula", w.formula.as_ref(), formula),
                ("array", w.array.as_ref(), array),
                ("bar", w.bar.as_ref(), bar.unwrap_or_default()),
                ("text", w.text.as_ref(), text),
            ];
            for (what, want, got) in pairs {
                if let Some(by) = want.map(|w| letters(w, &got)).filter(|by| *by > 0.0) {
                    self.differs(step, &format!("{r}:{what}"), by, || {
                        format!("the {what} of {r} is \"{got}\", Excel \"{}\"", want.map_or("", String::as_str))
                    });
                }
            }
            if w.styled.is_some_and(|x| x != styled) {
                self.differs(step, &format!("{r}:style"), 1.0, || format!("{r} has {} style", if styled { "a" } else { "no" }));
            }
        }
        self.session = Some(s);
        Ok(())
    }

    /// The text of every cell in the width of its column.
    fn shown(&self, s: &mut Session) -> Result<BTreeMap<String, String>, String> {
        let clock = CfClock { year: 2025.0, month: 1.0, day: 15.0, seconds: 43_200.0 };
        let cells = s.debug_cell_displays(uo_xlsx::MAX_COLS, uo_xlsx::MAX_ROWS, clock, &IdentityEnv, Some(&self.fonts));
        Ok(cells.ok_or("a text was not measured")?.into_iter().map(|(r, t)| (r, String::from_utf16_lossy(&t))).collect())
    }

    fn find(&mut self, s: &mut Session, step: &Step) -> Result<(), String> {
        let [_, how, from, query, rest @ ..] = &step.action[..] else { return Err("find HOW FROM QUERY".into()) };
        let not_asked: Vec<&str> = rest.first().map(|r| words(r).collect()).unwrap_or_default();
        s.select_range(from).map_err(|e| e.to_string())?;
        let mut got: Vec<String> = Vec::new();
        while let Some((_, a)) = s.find(&units(query), options(how)?) {
            if got.contains(&a) {
                break;
            }
            got.push(a);
        }
        got.retain(|a| !not_asked.contains(&a.as_str()));
        got.sort();
        let mut want = step.found.clone();
        want.sort();
        if got != want {
            let only = |a: &[String], b: &[String]| a.iter().filter(|x| !b.contains(x)).count();
            let by = only(&got, &want) + only(&want, &got);
            self.differs(step, "find", by as f64, || format!("found {got:?}, Excel {want:?}"));
        }
        Ok(())
    }

    fn fold(&mut self, step: &Step) -> Result<(), String> {
        let char = |x: &str| {
            let c = u32::from_str_radix(x, 16).ok().and_then(char::from_u32);
            c.map(String::from).ok_or_else(|| format!("\"{x}\" is not a code point"))
        };
        let query = char(step.action.get(1).ok_or("fold QUERY")?)?;
        let mut s = Session::new_blank(SessionOpts::default(), RandomSource::seeded(1)).map_err(|e| e.to_string())?;
        for t in step.action.iter().skip(2).flat_map(|f| words(f)) {
            let (found, cp) = (t.starts_with('+'), t.trim_start_matches(['+', '-']));
            if !s.set_cell_value(1, 1, &units(&char(cp)?)).ok() {
                return Err(format!("U+{cp} was not entered"));
            }
            if (s.replace_all(&units(&query), &units("{}"), FindOptions::default()) > 0) != found {
                self.differs(step, &format!("U+{cp}"), 1.0, || format!("U+{cp} is {} by it", if found { "not found" } else { "found" }));
            }
        }
        Ok(())
    }
}

/// An edit; false when the session refused it.
fn edit(s: &mut Session, action: &[String]) -> Result<bool, String> {
    let arg = |i: usize| action.get(i).map(String::as_str).ok_or_else(|| format!("no argument {i}"));
    let select = |s: &mut Session, r: &str| s.select_range(r).map_err(|e| e.to_string());
    match arg(0)? {
        "set" => {
            let (col, row) = a1(arg(1)?)?;
            return Ok(s.set_cell_value(col, row, &units(arg(2)?)).ok());
        }
        "calc" => s.recalculate(),
        name => {
            select(s, arg(1)?)?;
            match name {
                "clear" => s.clear(ClearKind::Contents),
                "clearall" => s.clear(ClearKind::All),
                "clearformats" => s.clear(ClearKind::Formats),
                "filldown" => s.fill(true),
                "copy" => drop(s.copy(false)),
                "paste" => {
                    let text = action.get(2).map(|t| units(t));
                    s.paste(text.as_deref(), false);
                }
                _ => return Err("unknown step".into()),
            }
        }
    }
    Ok(true)
}

fn units(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

fn options(how: &str) -> Result<FindOptions, String> {
    let mut o = FindOptions::default();
    for w in words(how) {
        match w {
            "part" => {}
            "whole" => o.whole_cell = true,
            "case" => o.match_case = true,
            "values" => o.look_in_values = true,
            _ => return Err(format!("unknown \"{w}\"")),
        }
    }
    Ok(o)
}

/// The value of a cell of the first sheet.
fn value(s: &mut Session, r: &str) -> Result<Value, String> {
    let (col, row) = a1(r)?;
    let ix = SheetIx(0);
    // the store has no value for a result that is still the initial 0
    let v = s.book.engine.as_ref().and_then(|e| e.value(&s.book.store, ix, row - 1, col - 1));
    match v {
        Some(v) => Ok(shown_value(&s.book, v)),
        None => super::values::stored(&mut s.book, ix, row - 1, col - 1),
    }
}

/// `v` as a record writes it.
pub fn shown_value(book: &uo_xlsx::book::Book, v: Scalar) -> Value {
    match v {
        Scalar::Empty => Value::Empty,
        Scalar::Num(x) => Value::Num(x),
        Scalar::Str(uo_calc::StrRef::Pooled(id)) => Value::Text(book.store.strings.get(id).to_string_lossy()),
        Scalar::Str(_) => Value::Text("?".to_owned()),
        Scalar::Bool(b) => Value::Bool(b),
        Scalar::Err(e) => Value::Err(error_name(e).to_owned()),
    }
}

fn error_name(e: uo_calc::ErrorCode) -> &'static str {
    use uo_calc::ErrorCode as E;
    match e {
        E::Null => "#NULL!",
        E::Div0 => "#DIV/0!",
        E::Value => "#VALUE!",
        E::Ref => "#REF!",
        E::Name => "#NAME?",
        E::Num => "#NUM!",
        E::NA => "#N/A",
        E::Calc => "#CALC!",
        E::Spill => "#SPILL!",
        _ => "#ERROR",
    }
}

/// The formula of a cell (its own or the one of its array) and the area of a legacy array.
fn formula(s: &Session, r: &str) -> Result<(String, String), String> {
    let (col, row) = a1(r)?;
    let ix = SheetIx(0);
    let Some(e) = s.book.engine.as_ref() else { return Ok(Default::default()) };
    let owner = || e.owner_info(ix, row - 1, col - 1).filter(|o| !o.dynamic);
    let Some(i) = e.formula_info(ix, row - 1, col - 1).or_else(owner) else { return Ok(Default::default()) };
    let text = e.formula_text(&s.book.store, i.sheet, i.row, i.col);
    // `Formula2` gives the name without the prefix of the file
    let text = text.map_or(String::new(), |t| format!("={}", t.as_js().to_string_lossy().replace("_xlfn.", "")));
    let array = i.area.filter(|_| i.array && !i.dynamic).map_or(String::new(), |a| {
        let col = uo_calc::a1::col_to_letters;
        format!("{}{}:{}{}", col(a.c1), a.r1 + 1, col(a.c2), a.r2 + 1)
    });
    Ok((text, array))
}

/// The advances of the open twins, for the fonts the GDI tables of the engine do not have.
struct Advances(Vec<(bool, bool, uo_fonts::FontProgram)>);

impl Advances {
    fn new(fonts: &[PdfFont]) -> Result<Advances, String> {
        // Carlito: the regular, bold, italic and bold italic of the first family
        let faces = fonts.iter().step_by(4).map(|f| {
            let p = uo_fonts::FontProgram::parse(std::sync::Arc::clone(&f.bytes), &uo_fonts::FontLimits::default())
                .map_err(|e| format!("{e:?}"))?;
            Ok((f.bold, f.italic, p))
        });
        Ok(Advances(faces.collect::<Result<_, String>>()?))
    }

    fn width(&self, font: &FontDesc, text: impl Iterator<Item = u32>) -> i32 {
        let Some((_, _, p)) = self.0.iter().find(|f| (f.0, f.1) == (font.bold, font.italic)) else { return 0 };
        let units: f64 = text.map(|c| uo_pdf::FontProgram::advance_width(p, uo_pdf::FontProgram::glyph_id(p, c))).sum();
        uo_jsnum::conv::to_int32(uo_jsnum::math::round(units * f64::from(font.ppem) / uo_pdf::FontProgram::units_per_em(p)))
    }
}

impl Measurer for Advances {
    fn advance(&self, font: &FontDesc, cp: u32) -> i32 {
        self.width(font, std::iter::once(cp))
    }

    fn text_width(&self, font: &FontDesc, s: &[u16]) -> i32 {
        self.width(font, char::decode_utf16(s.iter().copied()).map(|c| c.map_or(0xfffd, u32::from)))
    }

    fn font_box(&self, _: &FontDesc) -> (Option<f64>, Option<f64>) {
        (None, None)
    }
}
