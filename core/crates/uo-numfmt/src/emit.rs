//! Section emission of `numfmt.ts`: decor tokens, digits, scientific, fractions, text and the
//! merge of parts.
//!
//! The emission writes into a [`Sink`]: parts whose texts are ranges of one unit arena, adjacent texts joined as
//! they come. The TS builds one string per piece and joins adjacent texts at the end (`mergeParts` after
//! `lastFillOnly`); [`finish`] does that last step, so the parts a caller sees are the same (stage 5b, record
//! `uo-calc.md` "Stage 5b"). Nothing here allocates once the caller's buffers are warm.

use uo_jsnum::format::with_js_str;
use uo_jsnum::math;

use crate::digits::{Digits, decimal_digits_into};
use crate::locale::FormatLocale;
use crate::parse::{Section, Tok};

/// A piece of the formatted text (`FmtPart`). Texts and characters are UTF-16 code units: the TS
/// indexes `raw[i + 1]` by code unit, so `_` or `*` before a supplementary character takes only its
/// high surrogate and the low half stays in the next literal.
#[derive(Clone, Debug, PartialEq)]
pub enum FmtPart {
    /// text
    Text(Vec<u16>),
    /// `_x`: the width of x
    Skip(u16),
    /// `*x`: repeat x to fill the column
    Fill(u16),
    /// a number in General format whose precision depends on the column width
    General(f64),
}

/// A part of a [`Sink`]: a text is a range of the sink's unit arena.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum Part {
    Text { start: usize, len: usize },
    Skip(u16),
    Fill(u16),
    General(f64),
}

/// Where the emission writes (see the module comment).
pub(crate) struct Sink<'a> {
    pub parts: &'a mut Vec<Part>,
    pub units: &'a mut Vec<u16>,
}

impl Sink<'_> {
    pub(crate) fn clear(&mut self) {
        self.parts.clear();
        self.units.clear();
    }

    /// The last part grows by the `n` units just written at `at` when it is a text, else a text part opens.
    fn grow(&mut self, at: usize, n: usize) {
        if let Some(Part::Text { start, len }) = self.parts.last_mut()
            && *start + *len == at
        {
            *len += n;
            return;
        }
        self.parts.push(Part::Text { start: at, len: n });
    }

    /// Appends text units.
    pub(crate) fn units(&mut self, s: &[u16]) {
        let at = self.units.len();
        self.units.extend_from_slice(s);
        self.grow(at, s.len());
    }

    /// Appends a Rust string.
    pub(crate) fn str(&mut self, s: &str) {
        let at = self.units.len();
        self.units.extend(s.encode_utf16());
        let n = self.units.len() - at;
        self.grow(at, n);
    }

    /// Appends ASCII bytes (the digit vectors).
    pub(crate) fn ascii(&mut self, s: &[u8]) {
        let at = self.units.len();
        self.units.extend(s.iter().map(|&b| u16::from(b)));
        self.grow(at, s.len());
    }

    /// Appends one ASCII byte.
    pub(crate) fn byte(&mut self, b: u8) {
        let at = self.units.len();
        self.units.push(u16::from(b));
        self.grow(at, 1);
    }

    /// Appends `n` copies of a unit.
    pub(crate) fn repeat(&mut self, c: u16, n: usize) {
        let at = self.units.len();
        self.units.resize(at + n, c);
        self.grow(at, n);
    }

    /// `String(v).padStart(width, '0')`.
    pub(crate) fn padded(&mut self, v: f64, width: usize) {
        with_js_str(v, |s| {
            let at = self.units.len();
            self.units.resize(at + width.saturating_sub(s.len()), u16::from(b'0'));
            self.units.extend(s.bytes().map(u16::from));
            let n = self.units.len() - at;
            self.grow(at, n);
        });
    }

    pub(crate) fn skip(&mut self, c: u16) {
        self.parts.push(Part::Skip(c));
    }

    pub(crate) fn fill(&mut self, c: u16) {
        self.parts.push(Part::Fill(c));
    }

    pub(crate) fn general(&mut self, v: f64) {
        self.parts.push(Part::General(v));
    }
}

/// `mergeParts(lastFillOnly(raw))`, after an `unshift('-')` when `minus`: `raw` (with its units) → `out` (cleared
/// first). Only the LAST `*x` counts; empty texts go; adjacent texts join.
pub(crate) fn finish(raw: &[Part], raw_units: &[u16], minus: bool, out: &mut Sink<'_>) {
    out.clear();
    if minus {
        out.byte(b'-');
    }
    let last_fill = raw.iter().rposition(|p| matches!(p, Part::Fill(_)));
    for (i, p) in raw.iter().enumerate() {
        match *p {
            Part::Fill(_) if Some(i) != last_fill => {}
            Part::Text { start, len } => {
                if len > 0 {
                    out.units(raw_units.get(start..start + len).unwrap_or(&[]));
                }
            }
            other => out.parts.push(other),
        }
    }
}

pub(crate) fn push_decor(t: &Tok, out: &mut Sink<'_>) {
    match t {
        Tok::Lit { s, .. } => out.units(s),
        Tok::Skip(c) => out.skip(*c),
        Tok::Fill(c) => out.fill(*c),
        _ => {}
    }
}

pub(crate) fn emit_text(sec: &Section, text: &[u16], out: &mut Sink<'_>) {
    for t in &sec.toks {
        if matches!(t, Tok::At) {
            out.units(text);
        } else {
            push_decor(t, out);
        }
    }
}

pub(crate) fn emit_literals(sec: &Section, out: &mut Sink<'_>) {
    for t in &sec.toks {
        push_decor(t, out);
    }
}

pub(crate) fn emit_general_section(sec: &Section, v: f64, out: &mut Sink<'_>) {
    for t in &sec.toks {
        if matches!(t, Tok::Gen) {
            out.general(v);
        } else {
            push_decor(t, out);
        }
    }
}

/// Scratch of the numeric emission: the digit vectors and the fraction's pieces.
#[derive(Clone, Debug, Default)]
pub(crate) struct NumScratch {
    pub d: Digits,
    pub f: FracScratch,
}

/// Emits the numeric section; returns whether the DISPLAYED value is non-zero (for the sign).
pub(crate) fn emit_number(sec: &Section, a: f64, loc: &FormatLocale, out: &mut Sink<'_>, s: &mut NumScratch) -> bool {
    let v = a * sec.scale;
    if sec.exp {
        emit_scientific(sec, v, loc, out, &mut s.d);
        return v > 0.0;
    }
    if sec.frac.is_some() {
        return emit_fraction(sec, v, out, &mut s.f);
    }
    let d = &mut s.d;
    decimal_digits_into(v, sec.n_frac, &mut d.int, &mut d.frac);
    emit_digits(sec, &d.int, &d.frac, loc, out, sec.toks.len());
    !d.int.is_empty() || d.frac.iter().any(|b| (b'1'..=b'9').contains(b))
}

fn pad_unit(c: u16) -> &'static str {
    if c == u16::from(b'0') {
        "0"
    } else if c == u16::from(b'?') {
        " "
    } else {
        ""
    }
}

/// Emits the tokens `[0, end)` with the integer/fraction digits spread over the placeholders.
fn emit_digits(sec: &Section, ib: &[u8], fb: &[u8], loc: &FormatLocale, out: &mut Sink<'_>, end: usize) {
    let toks = &sec.toks;
    let n = sec.n_int as i64;
    let len = ib.len() as i64;
    let extra = (len - n).max(0);
    let mut int_seen = 0i64;
    let mut frac_seen = 0usize;
    let mut after_pt = false;
    // last significant fraction digit (trailing zeros follow the placeholder's rule)
    let last_sig: i64 = fb.iter().rposition(|&b| b != b'0').map_or(-1, |p| p as i64);
    let sep_after = |pos: i64| -> &str { if sec.group && pos > 0 && pos % 3 == 0 { loc.group.as_str() } else { "" } };
    let digit = |k: i64| -> Option<u8> { usize::try_from(k).ok().and_then(|k| ib.get(k)).copied() };
    for t in toks.iter().take(end) {
        match t {
            Tok::Pt => {
                if n == 0 && len > 0 {
                    out.ascii(ib);
                }
                out.str(&loc.decimal);
                after_pt = true;
            }
            Tok::Dig(c) => {
                if !after_pt {
                    let j = int_seen;
                    int_seen += 1;
                    let pos = n - 1 - j; // position of the placeholder (from the right)
                    if j == 0 && extra > 0 {
                        // the extra digits go into the 1st placeholder
                        for q in 0..=extra {
                            let p2 = len - 1 - q;
                            if let Some(d) = digit(q) {
                                out.byte(d);
                            }
                            out.str(sep_after(p2));
                        }
                    } else {
                        let k = len - 1 - pos; // index into the integer digits
                        if k >= 0 {
                            if let Some(d) = digit(k) {
                                out.byte(d);
                            }
                            out.str(sep_after(pos));
                        } else if *c == u16::from(b'0') {
                            out.byte(b'0');
                            out.str(sep_after(pos));
                        } else if *c == u16::from(b'?') {
                            out.byte(b' ');
                            if !sep_after(pos).is_empty() {
                                out.byte(b' ');
                            }
                        } else {
                            // "#" with 0 -> "": an empty text
                            out.str("");
                        }
                    }
                } else {
                    let j = frac_seen;
                    frac_seen += 1;
                    if (j as i64) <= last_sig {
                        out.byte(fb.get(j).copied().unwrap_or(b'0'));
                    } else {
                        out.str(pad_unit(*c));
                    }
                }
            }
            Tok::Pct => out.byte(b'%'),
            _ => push_decor(t, out),
        }
    }
    if n == 0 && !toks.iter().any(|t| matches!(t, Tok::Pt)) && len > 0 {
        out.ascii(ib);
    }
}

fn emit_scientific(sec: &Section, a: f64, loc: &FormatLocale, out: &mut Sink<'_>, d: &mut Digits) {
    let toks = &sec.toks;
    let exp_at = toks.iter().position(|t| matches!(t, Tok::Exp { .. })).unwrap_or(0);
    let plus = matches!(toks.get(exp_at), Some(Tok::Exp { plus: true }));
    // with a thousands separator the mantissa has at least 4 integer positions ("#,#" = "#,###")
    let n_int = 1usize.max(if sec.group { 4usize.max(sec.n_int) } else { sec.n_int });
    let ni = n_int as f64;
    let mut e = 0.0f64;
    let mut mant = 0.0f64;
    if a > 0.0 {
        e = math::floor(math::log10(a));
        // engineering step = number of integer placeholders (##0.0E+0 -> multiples of 3)
        if n_int > 1 {
            e = math::floor(e / ni) * ni;
        }
        mant = a / math::pow(10.0, e);
        decimal_digits_into(mant, sec.n_frac, &mut d.int, &mut d.frac);
        let ip_len = d.int.len();
        if ip_len > n_int {
            e += if n_int > 1 { ni } else { 1.0 };
            mant = a / math::pow(10.0, e);
        } else if n_int == 1 && ip_len > 1 {
            e += 1.0;
            mant = a / math::pow(10.0, e);
        }
    }
    decimal_digits_into(mant, sec.n_frac, &mut d.int, &mut d.frac);
    // zero: every integer placeholder becomes 0
    let positive = a > 0.0;
    if !positive {
        d.int.clear();
        d.int.resize(n_int, b'0');
    }
    emit_digits(sec, &d.int, &d.frac, loc, out, exp_at);
    // E+ always signed; E- only when the exponent is negative; the sign sticks to the exponent digits
    out.byte(b'E');
    let sign = if e < 0.0 {
        "-"
    } else if plus {
        "+"
    } else {
        ""
    };
    let exp_toks = toks.get(exp_at + 1..).unwrap_or(&[]);
    let min_exp = exp_toks.iter().filter(|t| matches!(t, Tok::Dig(c) if *c == u16::from(b'0'))).count();
    let mut done = false;
    for t in exp_toks {
        if matches!(t, Tok::Dig(_)) {
            if !done {
                out.str(sign);
                out.padded(e.abs(), min_exp);
                done = true;
            }
            continue;
        }
        push_decor(t, out);
    }
    if !done && !sign.is_empty() {
        out.str(sign);
    }
}

fn ph(toks: &[Tok], i: usize) -> u16 {
    // a placeholder's character; 0 for a token that is not one (a fixed-denominator literal the TS
    // reads `.c` from, giving `undefined`)
    match toks.get(i) {
        Some(Tok::Dig(c)) => *c,
        _ => 0,
    }
}

/// The number texts a fraction spreads over its placeholders.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Src {
    Whole,
    Num,
    Den,
    Zero,
    One,
}

/// The text of one placeholder: a static pad or a range of one of the number texts (the TS builds a string per
/// placeholder).
#[derive(Clone, Copy, Debug)]
pub(crate) enum Piece {
    Static(&'static str),
    Digits { src: Src, start: usize, len: usize },
}

/// Scratch of [`emit_fraction`] (cleared at every call).
#[derive(Clone, Debug, Default)]
pub(crate) struct FracScratch {
    whole: String,
    num: String,
    den: String,
    fixed: String,
    int_ph: Vec<u16>,
    num_ph: Vec<u16>,
    den_ph: Vec<u16>,
    int_out: Vec<Piece>,
    num_out: Vec<Piece>,
    den_out: Vec<Piece>,
    num_zero: Vec<Piece>,
    den_one: Vec<Piece>,
    slots: Vec<bool>,
    order: Vec<usize>,
}

/// The number texts of a fraction.
struct Texts<'a> {
    whole: &'a str,
    num: &'a str,
    den: &'a str,
}

impl Texts<'_> {
    fn of(&self, p: Piece) -> &str {
        match p {
            Piece::Static(s) => s,
            Piece::Digits { src, start, len } => {
                let t = match src {
                    Src::Whole => self.whole,
                    Src::Num => self.num,
                    Src::Den => self.den,
                    Src::Zero => "0",
                    Src::One => "1",
                };
                t.get(start..start + len).unwrap_or("")
            }
        }
    }

    fn piece(&self, v: &[Piece], k: usize) -> &str {
        v.get(k).map_or("", |&p| self.of(p))
    }
}

fn has_digit(s: &str) -> bool {
    s.bytes().any(|b| b.is_ascii_digit())
}

/// `rightAlign`: digits right-aligned in the placeholders (the extra ones go in the 1st).
fn right_align(src: Src, len: usize, p: &[u16], out: &mut Vec<Piece>) {
    out.clear();
    let n = p.len();
    for (j, &c) in p.iter().enumerate() {
        if j == 0 && len > n {
            out.push(Piece::Digits { src, start: 0, len: len - n + 1 });
            continue;
        }
        match (len + j).checked_sub(n).filter(|&k| k < len) {
            Some(k) => out.push(Piece::Digits { src, start: k, len: 1 }),
            None => out.push(Piece::Static(pad_unit(c))),
        }
    }
}

/// Denominator: the digits take the `?` from the left and, when short, the non-`?` from the right.
fn den_of(src: Src, den_ph: &[u16], db: usize, slots: &mut Vec<bool>, order: &mut Vec<usize>, res: &mut Vec<Piece>) {
    let n = den_ph.len();
    slots.clear();
    slots.resize(n, false);
    let mut count = 0usize;
    let q = u16::from(b'?');
    for j in 0..n {
        if count >= db {
            break;
        }
        if den_ph.get(j) == Some(&q) {
            if let Some(s) = slots.get_mut(j) {
                *s = true;
            }
            count += 1;
        }
    }
    for j in (0..n).rev() {
        if count >= db {
            break;
        }
        if den_ph.get(j) != Some(&q) && slots.get(j) == Some(&false) {
            if let Some(s) = slots.get_mut(j) {
                *s = true;
            }
            count += 1;
        }
    }
    order.clear();
    order.extend((0..n).filter(|&j| slots.get(j) == Some(&true)));
    res.clear();
    res.extend(den_ph.iter().map(|&c| Piece::Static(pad_unit(c))));
    for (qi, &j) in order.iter().enumerate() {
        let piece = if qi + 1 == order.len() {
            Piece::Digits { src, start: qi.min(db), len: db.saturating_sub(qi) }
        } else if qi < db {
            Piece::Digits { src, start: qi, len: 1 }
        } else {
            Piece::Static("")
        };
        if let Some(r) = res.get_mut(j) {
            *r = piece;
        }
    }
}

/// Fractions ("# ?/?", "0/x#", "#\:? ?=/=#"...): see the comment of `emitFraction` in numfmt.ts.
fn emit_fraction(sec: &Section, a: f64, out: &mut Sink<'_>, s: &mut FracScratch) -> bool {
    let Some(f) = sec.frac.as_ref() else { return false };
    let toks = &sec.toks;
    let has_int = !f.int_idx.is_empty();
    let mut whole = if has_int { math::floor(a) } else { 0.0 };
    let frac = a - whole;
    let fixed = f.fixed_den != 0.0;
    let den_digits = if fixed { 0 } else { f.den_idx.len() };
    let max_den = if fixed { f.fixed_den } else { math::pow(10.0, den_digits as f64) - 1.0 };
    let (mut best_n, best_d);
    if fixed {
        best_d = f.fixed_den;
        best_n = math::round(frac * f.fixed_den);
    } else {
        // last CONVERGENT of the continued fraction (in double) with denominator <= max: no
        // semiconvergents; without an integer part the fraction is improper
        let a0 = math::floor(frac);
        let (mut h0, mut k0, mut h1, mut k1) = (1.0f64, 0.0f64, a0, 1.0f64);
        let mut r = frac - a0;
        for _it in 0..64 {
            if r.is_nan() || r <= 0.0 {
                break;
            }
            let y = 1.0 / r;
            let an = math::floor(y);
            r = y - an;
            let h2 = an * h1 + h0;
            let k2 = an * k1 + k0;
            if !k2.is_finite() || k2 > max_den {
                break;
            }
            h0 = h1;
            k0 = k1;
            h1 = h2;
            k1 = k2;
        }
        best_n = h1;
        best_d = k1;
    }
    if has_int && best_n >= best_d && best_d > 0.0 {
        whole += math::floor(best_n / best_d);
        best_n %= best_d;
    }
    let FracScratch {
        whole: t_whole,
        num: t_num,
        den: t_den,
        fixed: t_fixed,
        int_ph,
        num_ph,
        den_ph,
        int_out,
        num_out,
        den_out,
        num_zero,
        den_one,
        slots,
        order,
    } = s;
    int_ph.clear();
    int_ph.extend(f.int_idx.iter().map(|&i| ph(toks, i)));
    num_ph.clear();
    num_ph.extend(f.num_idx.iter().map(|&i| ph(toks, i)));
    den_ph.clear();
    if !fixed {
        den_ph.extend(f.den_idx.iter().map(|&i| ph(toks, i)));
    }
    t_whole.clear();
    t_num.clear();
    t_den.clear();
    t_fixed.clear();
    let zero_num = best_n == 0.0;
    let c0 = u16::from(b'0');
    let cq = u16::from(b'?');
    let last_int_q = has_int && int_ph.last() == Some(&cq);
    // the fraction disappears (numerator 0 without a '0' placeholder)
    let suppress = has_int && zero_num && !num_ph.contains(&c0);
    let spaced = last_int_q || num_ph.contains(&cq) || den_ph.first() == Some(&cq);
    // integer part
    int_out.clear();
    if has_int {
        if whole > 0.0 {
            uo_jsnum::format::to_js_string_into(whole, t_whole);
            right_align(Src::Whole, t_whole.len(), int_ph, int_out);
        } else {
            int_out.extend(int_ph.iter().map(|&c| Piece::Static(pad_unit(c))));
            let last = int_out.len().saturating_sub(1);
            let num0_not_zero = num_ph.first() != Some(&c0);
            if zero_num
                && (suppress || last_int_q || num0_not_zero)
                && int_out.get(last).is_some_and(|&p| !has_digit(Texts { whole: "", num: "", den: "" }.of(p)))
                && let Some(l) = int_out.get_mut(last)
            {
                *l = Piece::Static("0");
            }
        }
    }
    uo_jsnum::format::to_js_string_into(best_n, t_num);
    if !fixed {
        uo_jsnum::format::to_js_string_into(best_d, t_den);
    }
    uo_jsnum::format::to_js_string_into(f.fixed_den, t_fixed);
    let tx = Texts { whole: t_whole.as_str(), num: t_num.as_str(), den: t_den.as_str() };
    let int_shows_digit = has_int && int_out.last().is_some_and(|&p| has_digit(tx.of(p)));
    let last_int: i64 = if has_int { f.int_idx.last().map_or(-1, |&x| x as i64) } else { -1 };
    let num_from = f.num_idx.first().copied().unwrap_or(0);
    let frac_to = f.den_idx.last().copied().unwrap_or(0);
    right_align(Src::Num, t_num.len(), num_ph, num_out);
    den_out.clear();
    if !fixed {
        den_of(Src::Den, den_ph, t_den.len(), slots, order, den_out);
    }
    // in the suppression, numerator and denominator take the width of "0" and "1"
    let num_zero: &[Piece] = if suppress {
        right_align(Src::Zero, 1, num_ph, num_zero);
        num_zero
    } else {
        num_out
    };
    let den_one: &[Piece] = if suppress && !fixed {
        den_of(Src::One, den_ph, 1, slots, order, den_one);
        den_one
    } else {
        den_out
    };
    let fixed_text = t_fixed.as_str();
    for (i, t) in toks.iter().enumerate() {
        let ii = i as i64;
        if suppress && ii > last_int && i <= frac_to {
            if !spaced {
                if matches!(t, Tok::Dig(c) if *c == cq) && f.den_idx.contains(&i) {
                    out.byte(b' ');
                }
                continue;
            }
            // every text in the suppressed range is ASCII or a literal: its width in units as spaces
            let n: usize = match t {
                Tok::Dig(c) => {
                    let ni = f.num_idx.iter().position(|&x| x == i);
                    let di = f.den_idx.iter().position(|&x| x == i);
                    if let Some(ni) = ni {
                        tx.piece(num_zero, ni).len()
                    } else if let Some(di) = di {
                        tx.piece(den_one, di).len()
                    } else {
                        pad_unit(*c).len()
                    }
                }
                Tok::Slash => 1,
                Tok::Lit { s, .. } => {
                    if fixed && f.den_idx.contains(&i) {
                        fixed_text.len()
                    } else {
                        s.len()
                    }
                }
                Tok::Skip(_) => 1,
                _ => {
                    push_decor(t, out);
                    continue;
                }
            };
            out.repeat(u16::from(b' '), n);
            continue;
        }
        if has_int && ii > last_int && i < num_from {
            // separator between the integer and the numerator
            if int_shows_digit {
                push_decor(t, out);
            } else if last_int_q || num_ph.first() == Some(&cq) {
                match t {
                    Tok::Lit { s, .. } => out.repeat(u16::from(b' '), s.len()),
                    Tok::Skip(_) | Tok::Dig(_) => out.byte(b' '),
                    _ => push_decor(t, out),
                }
            }
            continue;
        }
        if matches!(t, Tok::Dig(_)) && f.int_idx.contains(&i) {
            let k = f.int_idx.iter().position(|&x| x == i).unwrap_or(0);
            out.str(tx.piece(int_out, k));
            continue;
        }
        if matches!(t, Tok::Dig(_)) && f.num_idx.contains(&i) {
            let k = f.num_idx.iter().position(|&x| x == i).unwrap_or(0);
            out.str(tx.piece(num_out, k));
            continue;
        }
        if matches!(t, Tok::Slash) {
            out.byte(b'/');
            continue;
        }
        if f.den_idx.contains(&i) {
            if fixed {
                out.str(fixed_text);
                continue;
            }
            let k = f.den_idx.iter().position(|&x| x == i).unwrap_or(0);
            out.str(tx.piece(den_out, k));
            continue;
        }
        if matches!(t, Tok::Pct) {
            out.byte(b'%');
            continue;
        }
        if let Tok::Dig(c) = t {
            out.str(pad_unit(*c));
            continue;
        }
        push_decor(t, out);
    }
    whole > 0.0 || best_n > 0.0
}
