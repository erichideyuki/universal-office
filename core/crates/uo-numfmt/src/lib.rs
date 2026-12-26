//! Excel number/date format engine of the UniversalOffice Rust core: a `numFmt` formatCode
//! (`#,##0.00`, `dd/mm/yyyy`, `[Red]0%;[Blue]-0%`, `# ?/?`, `[h]:mm:ss`, `@`...) applied to a number
//! or a text, giving the text Excel shows (and, for whoever knows the column width, the PARTS of it).
//! The 1:1 port of `shared/charts/src/numfmt.ts`: same algorithm, same floating-point operation
//! order, same results (record: `core/docs/modules/uo-numfmt.md`).
//!
//! - [`format_value`] / [`format_value_parts`]: the entry points (`formatValue`, `formatValueParts`); their
//!   `_into` forms write into a reusable [`FormatBuf`] (no allocation once warm) and the `_with` forms take a
//!   [`Format`] parsed beforehand.
//! - [`format_general`], [`decimal_digits`]: the General format and the 15-significant-digit rounding.
//! - [`FormatLocale`], [`pt_br`], [`builtin_format_code`], [`builtin_format`]: locales and numFmtIds.
//! - [`serial_to_date_ms`], [`utc_fields`]: the OLE serial as a `Date` (UTC).
//!
//! Strings are UTF-16 code units (`&[u16]`, [`FmtPart::Text`]): the TS indexes by code unit, and a
//! lone surrogate (for instance the high half after `_` or `*`) is a value it carries. A parsed
//! code is cached per thread ([`clear_caches`], capped as documented on the constants of
//! `parse.rs`); nothing else is stateful. No panics, no `unsafe`.
#![forbid(unsafe_code)]

mod date;
mod digits;
mod emit;
mod locale;
mod parse;

pub use date::{UtcFields, serial_to_date_ms, utc_fields};
pub use digits::{DEFAULT_GENERAL_BUDGET, MAX_GENERAL_BUDGET, decimal_digits, decimal_digits_into, format_general};
pub use emit::FmtPart;
pub use locale::{FormatLocale, builtin_format, builtin_format_code, pt_br};
pub use parse::{cache_len, clear_caches};

use std::sync::Arc;

use date::DateScratch;
use digits::GenScratch;
use emit::{NumScratch, Part, Sink};
use parse::{CondOp, Kind, Parsed, is_general, parse};
use uo_jsnum::math;

/// A value to format: a number (numeric or date) or a text.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Value<'a> {
    Num(f64),
    Str(&'a [u16]),
}

/// `FormatOptions`.
#[derive(Clone, Copy, Debug)]
pub struct FormatOptions<'a> {
    /// `None` = [`pt_br()`].
    pub locale: Option<&'a FormatLocale>,
    /// Column width in characters: `*x` repeats x to fill it (without it, once). `None`, 0 and NaN are "unknown".
    pub col_width_chars: Option<f64>,
    /// 1904 date system (legacy Mac): epoch 1904-01-01 (serial + 1462).
    pub date1904: bool,
    /// `<sheetView showZeros="0">` is `show_zeros: false`: a zero without its own zero section comes out empty.
    pub show_zeros: bool,
}

impl Default for FormatOptions<'_> {
    fn default() -> Self {
        FormatOptions { locale: None, col_width_chars: None, date1904: false, show_zeros: true }
    }
}

/// `FormatParts`.
#[derive(Clone, Debug, PartialEq)]
pub struct FormatParts {
    pub parts: Vec<FmtPart>,
    /// Colour asked by `[Red]`/`[Color12]`... as `#RRGGBB`.
    pub color: Option<String>,
    /// No applicable section / date out of range: Excel shows "####".
    pub overflow: bool,
}

/// `FormatResult`.
#[derive(Clone, Debug, PartialEq)]
pub struct FormatResult {
    /// The displayed text, UTF-16 as the TS string (a lone surrogate stays).
    pub text: Vec<u16>,
    pub color: Option<String>,
}

impl FormatResult {
    /// The text as a Rust string (a lone surrogate becomes U+FFFD).
    #[must_use]
    pub fn text_lossy(&self) -> String {
        String::from_utf16_lossy(&self.text)
    }
}

/// Most `*x` repetitions `format_value` writes. The TS `repeat(count)` throws a `RangeError` past
/// the V8 string limit (about 5e8 units; also for an infinite width); a column is at most 255
/// characters in Excel.
pub const MAX_FILL_REPS: usize = 65_536;

fn cond_test(op: CondOp, v: f64, x: f64) -> bool {
    match op {
        CondOp::Lt => x < v,
        CondOp::Gt => x > v,
        CondOp::Eq => x == v,
        CondOp::Le => x <= v,
        CondOp::Ge => x >= v,
        CondOp::Ne => x != v,
    }
}

/// A condition that only accepts negatives: Excel omits the "-" ([<0], [<-1], [<=-1], [=-5]; not [<=0]).
fn neg_only(op: CondOp, v: f64) -> bool {
    (op == CondOp::Lt && v <= 0.0) || (op == CondOp::Le && v < 0.0) || (op == CondOp::Eq && v < 0.0)
}

struct Pick {
    sec: Option<usize>,
    abs: bool,
    overflow: bool,
    general: Option<f64>,
}

/// Chooses the section and whether the value comes out unsigned (a "negative" section). Measured in Excel pt-BR.
fn pick_section(p: &Parsed, x: f64) -> Pick {
    let n = &p.nums;
    let sec_of = |k: usize| n.get(k).copied();
    let none = |abs: bool, general: Option<f64>, overflow: bool| Pick { sec: None, abs, overflow, general };
    let some = |k: usize, abs: bool| Pick { sec: sec_of(k), abs, overflow: false, general: None };
    if n.is_empty() {
        return none(false, Some(x), false); // only a text section: the number in General
    }
    if !p.has_cond {
        if n.len() == 1 {
            return some(0, false);
        }
        if n.len() == 2 {
            return if x < 0.0 { some(1, true) } else { some(0, false) };
        }
        return if x > 0.0 {
            some(0, false)
        } else if x < 0.0 {
            some(1, true)
        } else {
            some(2, false)
        };
    }
    let cond_of = |k: usize| sec_of(k).and_then(|i| p.secs.get(i)).and_then(|s| s.cond);
    // the 1st section without a condition (only the 2nd has one) accepts the positives
    let (c0op, c0v) = cond_of(0).map_or((CondOp::Gt, 0.0), |c| (c.op, c.v));
    if cond_test(c0op, c0v, x) {
        return some(0, cond_of(0).is_some() && neg_only(c0op, c0v));
    }
    // implicit "else" after a 1st condition: shows the sign after [=t] and after [>t]/[>=t] with t > 0
    let else_sign = cond_of(0).is_some() && (c0op == CondOp::Eq || ((c0op == CondOp::Gt || c0op == CondOp::Ge) && c0v > 0.0));
    if n.len() == 1 {
        return none(!else_sign, Some(if else_sign { x } else { x.abs() }), false);
    }
    let c1 = cond_of(1);
    let take_second = match c1 {
        Some(c) => cond_test(c.op, c.v, x),
        None => n.len() == 2 || x < 0.0,
    };
    if take_second {
        let abs = match c1 {
            Some(c) => neg_only(c.op, c.v),
            None => n.len() >= 3 || !else_sign,
        };
        return some(1, abs);
    }
    if n.len() >= 3 {
        return some(2, false);
    }
    none(false, None, true)
}

/// A parsed format code, for a caller that formats many values with one code (a column, a style, a TEXT pass):
/// [`format_value_parts_with`] / [`format_value_with`] skip the per-call lookup of the code in the parse cache.
/// `None`, an empty code and `General` (any case) are the General format. Cheap to clone (a shared pointer);
/// `Send + Sync`.
#[derive(Clone, Debug, Default)]
pub struct Format {
    /// `None` = General.
    parsed: Option<Arc<Parsed>>,
}

impl Format {
    /// The General format.
    #[must_use]
    pub fn general() -> Format {
        Format { parsed: None }
    }

    /// Parses `code` (through the per-thread parse cache, as the formatting functions do).
    #[must_use]
    pub fn parse(code: Option<&[u16]>) -> Format {
        match code.filter(|c| !c.is_empty() && !is_general(c)) {
            Some(c) => Format { parsed: Some(parse(c)) },
            None => Format::general(),
        }
    }

    /// Whether this is the General format.
    #[must_use]
    pub fn is_general(&self) -> bool {
        self.parsed.is_none()
    }
}

/// One part of a [`FormatBuf`] (the borrowed form of [`FmtPart`]).
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum PartRef<'a> {
    /// text
    Text(&'a [u16]),
    /// `_x`: the width of x
    Skip(u16),
    /// `*x`: repeat x to fill the column
    Fill(u16),
    /// a number in General format whose precision depends on the column width
    General(f64),
}

/// The scratch of one formatting call (cleared at every call).
#[derive(Clone, Debug, Default)]
struct Scratch {
    raw: Vec<Part>,
    raw_units: Vec<u16>,
    num: NumScratch,
    date: DateScratch,
    general: GenScratch,
    gen_text: String,
}

/// Reusable buffers of the formatting functions: the result of [`format_value_parts_into`] (parts whose texts live
/// in one unit arena, the colour, the overflow flag) and every scratch vector the engine needs. Keep one per
/// formatting loop: once warm, formatting allocates nothing (except the rare paths documented on
/// [`format_value_parts_into`]).
#[derive(Clone, Debug, Default)]
pub struct FormatBuf {
    parts: Vec<Part>,
    units: Vec<u16>,
    color: String,
    has_color: bool,
    overflow: bool,
    s: Scratch,
}

impl FormatBuf {
    /// Empty buffers.
    #[must_use]
    pub fn new() -> FormatBuf {
        FormatBuf::default()
    }

    /// Number of parts of the last result.
    #[must_use]
    pub fn len(&self) -> usize {
        self.parts.len()
    }

    /// The last result has no part.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.parts.is_empty()
    }

    /// Part `i` of the last result.
    #[must_use]
    pub fn part(&self, i: usize) -> Option<PartRef<'_>> {
        self.parts.get(i).map(|&p| self.view(p))
    }

    /// The parts of the last result, in order.
    pub fn parts(&self) -> impl ExactSizeIterator<Item = PartRef<'_>> + '_ {
        self.parts.iter().map(|&p| self.view(p))
    }

    fn view(&self, p: Part) -> PartRef<'_> {
        match p {
            Part::Text { start, len } => PartRef::Text(self.units.get(start..start + len).unwrap_or(&[])),
            Part::Skip(c) => PartRef::Skip(c),
            Part::Fill(c) => PartRef::Fill(c),
            Part::General(v) => PartRef::General(v),
        }
    }

    /// Colour asked by `[Red]`/`[Color12]`... as `#RRGGBB`.
    #[must_use]
    pub fn color(&self) -> Option<&str> {
        self.has_color.then_some(self.color.as_str())
    }

    /// No applicable section / date out of range: Excel shows "####".
    #[must_use]
    pub fn overflow(&self) -> bool {
        self.overflow
    }

    /// The last result as an owned [`FormatParts`].
    #[must_use]
    pub fn to_parts(&self) -> FormatParts {
        let parts = self
            .parts()
            .map(|p| match p {
                PartRef::Text(t) => FmtPart::Text(t.to_vec()),
                PartRef::Skip(c) => FmtPart::Skip(c),
                PartRef::Fill(c) => FmtPart::Fill(c),
                PartRef::General(v) => FmtPart::General(v),
            })
            .collect();
        FormatParts { parts, color: self.color().map(str::to_owned), overflow: self.overflow }
    }

    /// [`format_general`] appended to `out` with this buffer's scratch (no allocation once warm).
    pub fn general_into(&mut self, x: f64, loc: &FormatLocale, budget: i32, out: &mut String) {
        digits::general_into(x, loc, budget, out, &mut self.s.general);
    }

    fn reset(&mut self) {
        self.parts.clear();
        self.units.clear();
        self.color.clear();
        self.has_color = false;
        self.overflow = false;
    }

    fn set_color(&mut self, c: Option<&String>) {
        self.color.clear();
        self.has_color = c.is_some();
        if let Some(c) = c {
            self.color.push_str(c);
        }
    }

    fn set_overflow(&mut self, c: Option<&String>) {
        self.parts.clear();
        self.units.clear();
        self.set_color(c);
        self.overflow = true;
    }

    fn one_text(&mut self, s: &[u16]) {
        // a single text part, kept even when empty (the TS `[{ kind: 'text', text: s }]`)
        self.units.extend_from_slice(s);
        self.parts.push(Part::Text { start: 0, len: s.len() });
    }

    /// `mergeParts(lastFillOnly(raw))` (after a "-" when `minus`) into the result.
    fn finish_raw(&mut self, minus: bool) {
        let FormatBuf { parts, units, s, .. } = self;
        emit::finish(&s.raw, &s.raw_units, minus, &mut Sink { parts, units });
    }
}

/// Formats in PARTS (text, `_x`, `*x`, General), for whoever knows the column width (Sheet).
/// `code` `None` or empty is General.
#[must_use]
pub fn format_value_parts(value: Value<'_>, code: Option<&[u16]>, opts: &FormatOptions<'_>) -> FormatParts {
    let mut b = FormatBuf::new();
    format_value_parts_into(value, code, opts, &mut b);
    b.to_parts()
}

/// [`format_value_parts`] into reusable buffers: the result is read from `buf` ([`FormatBuf::parts`],
/// [`FormatBuf::color`], [`FormatBuf::overflow`]). Once `buf` is warm nothing is allocated, except: a code seen
/// for the first time (the parse cache), a `[$-F800]`/`[$-F400]` section (the system format is parsed per call),
/// a non-ASCII AM/PM initial whose case changes.
pub fn format_value_parts_into(value: Value<'_>, code: Option<&[u16]>, opts: &FormatOptions<'_>, buf: &mut FormatBuf) {
    let code = code.filter(|c| !c.is_empty());
    match value {
        Value::Str(s) => {
            buf.reset();
            match code {
                None => buf.one_text(s),
                Some(c) if is_general(c) => buf.one_text(s),
                Some(c) => str_parts(s, &parse(c), buf),
            }
        }
        Value::Num(x) => {
            let x = shown(x);
            // a non-finite number overflows before the code is looked at
            if !x.is_finite() {
                buf.reset();
                buf.set_overflow(None);
                return;
            }
            match code.filter(|c| !is_general(c)) {
                None => {
                    buf.reset();
                    general_parts(x, opts, buf);
                }
                Some(c) => num_parts(x, &parse(c), opts, buf),
            }
        }
    }
}

/// [`format_value_parts_into`] with a code parsed beforehand.
pub fn format_value_parts_with(value: Value<'_>, fmt: &Format, opts: &FormatOptions<'_>, buf: &mut FormatBuf) {
    match value {
        Value::Str(s) => {
            buf.reset();
            match &fmt.parsed {
                None => buf.one_text(s),
                Some(p) => str_parts(s, p, buf),
            }
        }
        Value::Num(x) => {
            if !x.is_finite() {
                buf.reset();
                buf.set_overflow(None);
                return;
            }
            let x = shown(x);
            match &fmt.parsed {
                None => {
                    buf.reset();
                    general_parts(x, opts, buf);
                }
                Some(p) => num_parts(x, p, opts, buf),
            }
        }
    }
}

/// A text with a code that is not General: the text section, or the text itself.
fn str_parts(s: &[u16], p: &Parsed, buf: &mut FormatBuf) {
    let Some(t) = p.text.and_then(|i| p.secs.get(i)) else {
        buf.one_text(s);
        return;
    };
    {
        let Scratch { raw, raw_units, .. } = &mut buf.s;
        let mut sink = Sink { parts: raw, units: raw_units };
        sink.clear();
        emit::emit_text(t, s, &mut sink);
    }
    buf.finish_raw(false);
    buf.set_color(t.color.as_ref());
}

/// A finite number in General.
fn general_parts(x: f64, opts: &FormatOptions<'_>, buf: &mut FormatBuf) {
    if x == 0.0 && !opts.show_zeros {
        return;
    }
    buf.parts.push(Part::General(x));
}

/// A finite number with a parsed code.
fn num_parts(x: f64, p: &Parsed, opts: &FormatOptions<'_>, buf: &mut FormatBuf) {
    buf.reset();
    let loc = opts.locale.unwrap_or_else(|| pt_br());
    let pick = pick_section(p, x);
    if !opts.show_zeros && x == 0.0 && !(p.nums.len() >= 3 && pick.sec.is_some() && pick.sec == p.nums.get(2).copied()) {
        return;
    }
    let Some(sec) = pick.sec.and_then(|i| p.secs.get(i)) else {
        if pick.overflow {
            buf.set_overflow(None);
            return;
        }
        buf.parts.push(Part::General(pick.general.unwrap_or(x)));
        return;
    };
    let v = if pick.abs { x.abs() } else { x };
    let neg = v < 0.0;
    let mut over = false;
    let mut nonzero = false;
    {
        let Scratch { raw, raw_units, num, date, .. } = &mut buf.s;
        let mut out = Sink { parts: raw, units: raw_units };
        out.clear();
        match sec.kind {
            Kind::Empty => {}
            Kind::Text => out.general(v), // a number with a text format: General
            Kind::Gen => emit::emit_general_section(sec, v, &mut out),
            Kind::Lit => emit::emit_literals(sec, &mut out),
            Kind::Date => over = !date::emit_date(sec, v.abs(), loc, opts.date1904, neg, &mut out, date),
            Kind::Num => nonzero = emit::emit_number(sec, v.abs(), loc, &mut out, num),
        }
    }
    if over {
        buf.set_overflow(sec.color.as_ref());
        return;
    }
    // "-" at the start of the whole section (before the literals); gone when the displayed value rounded to zero;
    // a single section of only literals also gets the "-"
    let minus = neg && ((sec.kind == Kind::Num && nonzero) || sec.kind == Kind::Lit || sec.kind == Kind::Empty);
    buf.finish_raw(minus);
    buf.set_color(sec.color.as_ref());
}

/// Formats (text + colour). `*x` repeats x up to `col_width_chars` (without it, once) and `_x`
/// becomes one space, like the Range.Text of a column of unknown width.
#[must_use]
pub fn format_value(value: Value<'_>, code: Option<&[u16]>, opts: &FormatOptions<'_>) -> FormatResult {
    let mut b = FormatBuf::new();
    let mut text = Vec::new();
    format_value_into(value, code, opts, &mut b, &mut text);
    FormatResult { text, color: b.color().map(str::to_owned) }
}

/// [`format_value`] with the text APPENDED to `out` and the colour left in `buf` ([`FormatBuf::color`]); no
/// allocation once `buf` and `out` are warm (see [`format_value_parts_into`]).
pub fn format_value_into(value: Value<'_>, code: Option<&[u16]>, opts: &FormatOptions<'_>, buf: &mut FormatBuf, out: &mut Vec<u16>) {
    format_value_parts_into(value, code, opts, buf);
    text_of_parts(opts, buf, out);
}

/// [`format_value_into`] with a code parsed beforehand.
pub fn format_value_with(value: Value<'_>, fmt: &Format, opts: &FormatOptions<'_>, buf: &mut FormatBuf, out: &mut Vec<u16>) {
    format_value_parts_with(value, fmt, opts, buf);
    text_of_parts(opts, buf, out);
}

/// The text of the parts in `buf` appended to `out` (`formatValue` after `formatValueParts`).
fn text_of_parts(opts: &FormatOptions<'_>, buf: &mut FormatBuf, out: &mut Vec<u16>) {
    let loc = opts.locale.unwrap_or_else(|| pt_br());
    if buf.overflow {
        out.push(u16::from(b'#'));
        return;
    }
    let base = out.len();
    let mut fill: Option<(usize, u16)> = None;
    let FormatBuf { parts, units, s, .. } = buf;
    for p in parts.iter() {
        match *p {
            Part::Text { start, len } => out.extend_from_slice(units.get(start..start + len).unwrap_or(&[])),
            Part::Skip(_) => out.push(u16::from(b' ')),
            Part::General(v) => {
                s.gen_text.clear();
                digits::general_into(v, loc, DEFAULT_GENERAL_BUDGET, &mut s.gen_text, &mut s.general);
                out.extend(s.gen_text.encode_utf16());
            }
            Part::Fill(c) => fill = Some((out.len() - base, c)),
        }
    }
    if let Some((at, ch)) = fill {
        let len = out.len() - base;
        let reps = match opts.col_width_chars {
            Some(w) if uo_jsnum::conv::truthy(w) => math::max(0.0, w - len as f64),
            _ => 1.0,
        };
        let reps = uo_jsnum::conv::js_index(math::trunc(math::min(reps, MAX_FILL_REPS as f64)), MAX_FILL_REPS + 1).unwrap_or(0);
        // the repetitions go in at `at`: the tail moves right
        let at = base + at.min(len);
        let tail = out.len() - at;
        out.resize(out.len() + reps, ch);
        out.copy_within(at..at + tail, at + reps);
        if let Some(gap) = out.get_mut(at..at + reps) {
            gap.fill(ch);
        }
    }
}

/// The number Excel shows: a subnormal one, which a cell can hold, is 0 (`calc/math/EXP`).
fn shown(x: f64) -> f64 {
    if x.is_subnormal() { 0.0 } else { x }
}

/// [`format_general`] appended to `out` with the scratch of `buf` (no allocation once both are warm).
pub fn format_general_into(x: f64, loc: &FormatLocale, budget: i32, buf: &mut FormatBuf, out: &mut String) {
    buf.general_into(x, loc, budget, out);
}

#[cfg(test)]
mod into_tests;
#[cfg(test)]
mod reference;
