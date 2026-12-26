//! `decimalDigits` and the General format (`formatGeneral`) of `numfmt.ts`.
//!
//! Both write into caller buffers ([`decimal_digits_into`], [`general_into`]); the `String`-returning functions are
//! wrappers over them. The 15 significant digits come straight from `uo_jsnum::format::precision_digits` (the
//! digits `toPrecision(15)` prints, which the TS parses back out of the text).

use uo_jsnum::format::{precision_digits, with_js_str};
use uo_jsnum::math;
use uo_jsnum::parse::to_number;

use crate::locale::FormatLocale;

/// Budget of [`format_general`] in a wide column (the TS default `budget = 11`).
pub const DEFAULT_GENERAL_BUDGET: i32 = 11;

/// [`format_general`] clamps the budget to this: a finite double has at most 309 integer digits and
/// 15 significant ones, so for any budget from about 400 up the text is the same; the TS spends
/// `budget` characters on a zero run (and throws a `RangeError` past 2^29), Rust would allocate them.
pub const MAX_GENERAL_BUDGET: i32 = 4096;

/// The digit vectors of one [`decimal_digits_into`] call.
#[derive(Clone, Debug, Default)]
pub(crate) struct Digits {
    pub int: Vec<u8>,
    pub frac: Vec<u8>,
}

/// Scratch of [`general_into`].
#[derive(Clone, Debug, Default)]
pub(crate) struct GenScratch {
    d: Digits,
    dec: String,
    sci: String,
    tmp: String,
}

/// `s.slice(a, b)` of a byte vector for non-negative bounds.
fn slice(v: &[u8], a: usize, b: usize) -> &[u8] {
    let b = b.min(v.len());
    let a = a.min(b);
    v.get(a..b).unwrap_or(&[])
}

/// The digit vectors only ever hold ASCII digits.
fn ascii_str(v: &[u8]) -> &str {
    std::str::from_utf8(v).unwrap_or("")
}

/// Digits of `v` (>= 0) with `n_frac` decimal places, as Excel: only 15 significant digits (the
/// rest become 0) and "half away from zero" rounding over that decimal representation (0.005 ->
/// 0.01; 2.5 -> 3). Returns the integer part WITHOUT leading zeros (`""` for 0) and the fraction
/// part with `n_frac` digits. Both strings are ASCII digits.
#[must_use]
pub fn decimal_digits(v: f64, n_frac: usize) -> (String, String) {
    let (mut int, mut frac) = (Vec::new(), Vec::new());
    decimal_digits_into(v, n_frac, &mut int, &mut frac);
    (String::from_utf8(int).unwrap_or_default(), String::from_utf8(frac).unwrap_or_default())
}

/// [`decimal_digits`] into two reusable vectors of ASCII digits (both cleared first): no allocation once they
/// have the room.
pub fn decimal_digits_into(v: f64, n_frac: usize, int: &mut Vec<u8>, frac: &mut Vec<u8>) {
    int.clear();
    frac.clear();
    if v.is_nan() || v <= 0.0 || !v.is_finite() {
        frac.resize(n_frac, b'0');
        return;
    }
    let mut buf = [0u8; 100];
    let Some(point0) = precision_digits(v, 15, &mut buf) else {
        frac.resize(n_frac, b'0');
        return;
    };
    // value = 0.d1d2... x 10^point; `int` is the working vector of the digits
    let digits = int;
    digits.extend_from_slice(slice(&buf, 0, 15));
    let mut point = i64::from(point0);
    let mut lead = 0usize;
    while lead + 1 < digits.len() && digits.get(lead) == Some(&b'0') {
        lead += 1;
    }
    digits.drain(..lead);
    point -= lead as i64;
    let nf = n_frac as i64;
    let cut = point + nf;
    if cut < 0 {
        digits.clear();
        frac.resize(n_frac, b'0');
        return;
    }
    let cut = cut as usize;
    if cut < digits.len() {
        let up = digits.get(cut).is_some_and(|&d| d >= b'5');
        digits.truncate(cut);
        if up {
            let mut i = digits.len();
            let mut carried = true;
            while i > 0 {
                i -= 1;
                if digits.get(i) == Some(&b'9') {
                    if let Some(d) = digits.get_mut(i) {
                        *d = b'0';
                    }
                } else {
                    if let Some(d) = digits.get_mut(i) {
                        *d += 1;
                    }
                    carried = false;
                    break;
                }
            }
            if carried {
                digits.insert(0, b'1');
                point += 1;
            }
        }
    }
    let total = (point + nf) as usize;
    if digits.len() < total {
        digits.resize(total, b'0');
    }
    if point > 0 {
        let p = point as usize;
        frac.extend_from_slice(slice(digits, p, p + n_frac));
        digits.truncate(p);
    } else {
        frac.resize((-point) as usize, b'0');
        frac.extend_from_slice(digits);
        frac.truncate(n_frac);
        digits.clear();
    }
    // the integer part without leading zeros
    let z = digits.iter().take_while(|&&b| b == b'0').count();
    digits.drain(..z);
    if frac.len() < n_frac {
        frac.resize(n_frac, b'0');
    }
}

/// Length of `s` without its trailing zeros.
fn trimmed_len(s: &[u8]) -> usize {
    s.iter().rposition(|&b| b != b'0').map_or(0, |p| p + 1)
}

/// General format of Excel with `budget` characters (the sign does not count; 11 in a wide column).
/// Overflows to scientific when the integer part does not fit or the decimal would round to zero;
/// returns `""` when not even the minimal scientific form fits (or `x` is not finite).
///
/// The TS `budget` is a number; here an `i32` (the callers pass whole numbers).
#[must_use]
pub fn format_general(x: f64, loc: &FormatLocale, budget: i32) -> String {
    let mut out = String::new();
    general_into(x, loc, budget, &mut out, &mut GenScratch::default());
    out
}

/// [`format_general`] appended to `out`.
pub(crate) fn general_into(x: f64, loc: &FormatLocale, budget: i32, out: &mut String, g: &mut GenScratch) {
    let budget = budget.min(MAX_GENERAL_BUDGET);
    if crate::shown(x) == 0.0 {
        out.push('0');
        return;
    }
    if !x.is_finite() {
        return;
    }
    let start = out.len();
    if x < 0.0 {
        out.push('-');
    }
    let body = out.len();
    general_body(x.abs(), loc, budget, out, g);
    if out.len() == body {
        out.truncate(start);
    }
}

fn general_body(a: f64, loc: &FormatLocale, budget: i32, out: &mut String, g: &mut GenScratch) {
    let GenScratch { d, dec, sci, tmp } = g;
    // the digits of the integer part itself, not of the rounded number: 9.5168879 has one (Excel: 9.516888)
    decimal_digits_into(math::floor(a), 0, &mut d.int, &mut d.frac);
    let int_len = i64::try_from(d.int.len().max(1)).unwrap_or(i64::MAX);
    let budget64 = i64::from(budget);
    if int_len > budget64 {
        sci_general(a, loc, budget, out, d);
        return;
    }
    let avail = budget64 - int_len; // room for "," + places
    let decimals = if avail > 1 { avail - 1 } else { 0 };
    decimal_digits_into(a, usize::try_from(decimals).unwrap_or(0), &mut d.int, &mut d.frac);
    let frac_len = trimmed_len(&d.frac);
    if (d.int.is_empty() || d.int == b"0") && frac_len == 0 {
        // rounded to zero but the value is not zero -> scientific (if it fits)
        let before = out.len();
        sci_general(a, loc, budget, out, d);
        if out.len() == before {
            out.push('0');
        }
        return;
    }
    if i64::try_from(d.int.len()).unwrap_or(i64::MAX) > budget64 {
        sci_general(a, loc, budget, out, d);
        return;
    }
    dec.clear();
    dec.push_str(if d.int.is_empty() { "0" } else { ascii_str(&d.int) });
    if frac_len > 0 {
        dec.push_str(&loc.decimal);
        dec.push_str(ascii_str(slice(&d.frac, 0, frac_len)));
    }
    if a < 1.0 {
        // narrow column: scientific wins when it represents the value BETTER than the rounded decimal
        sci.clear();
        sci_general(a, loc, budget, sci, d);
        if !sci.is_empty() {
            let es = (read_decimal(sci, &loc.decimal, tmp) - a).abs();
            let ed = (read_decimal(dec, &loc.decimal, tmp) - a).abs();
            // of two that are equally far the decimal wins only when it is the number itself in 15 digits (which
            // 8.99999999999998E-06 is not: `calc/stat-dist/NEGBINOM.DIST`)
            let mut inexact = || {
                decimal_digits_into(a, 20, &mut d.int, &mut d.frac);
                trimmed_len(&d.frac) > frac_len
            };
            let equally_far = a < 1e-4 && es <= ed * (1.0 + 1e-9) && (ed > a * 1e-12 || inexact());
            if es < ed * (1.0 - 1e-9) || equally_far {
                out.push_str(sci);
                return;
            }
        }
    }
    out.push_str(dec);
}

/// `Number(s.replace(decimal, '.'))`: `s.replace(pat, rep)` with a string pattern replaces the first occurrence
/// only (an empty pattern matches at 0).
fn read_decimal(s: &str, pat: &str, tmp: &mut String) -> f64 {
    tmp.clear();
    match s.find(pat) {
        Some(at) => {
            tmp.push_str(s.get(..at).unwrap_or(""));
            tmp.push('.');
            tmp.push_str(s.get(at + pat.len()..).unwrap_or(""));
        }
        None => tmp.push_str(s),
    }
    to_number(tmp)
}

/// The scientific General form appended to `out` (nothing when it does not fit).
fn sci_general(a: f64, loc: &FormatLocale, budget: i32, out: &mut String, d: &mut Digits) {
    let mut e = math::floor(math::log10(a));
    let mut most = i64::MAX;
    for _pass in 0..2 {
        // `E±dd`: the exponent text on the stack
        let mut exp = [0u8; 40];
        let mut exp_len = 0usize;
        let mut put = |b: u8| {
            if let Some(slot) = exp.get_mut(exp_len) {
                *slot = b;
                exp_len += 1;
            }
        };
        put(b'E');
        put(if e < 0.0 { b'-' } else { b'+' });
        with_js_str(e.abs(), |s| {
            for _ in s.len()..2 {
                put(b'0');
            }
            for b in s.bytes() {
                put(b);
            }
        });
        let exp_str = ascii_str(slice(&exp, 0, exp_len));
        // Excel counts an exponent of 99 as one of three digits (`calc/math/EXP`, `calc/text/far-exponents`)
        let wide = i64::from(e.abs() == 99.0);
        let room = i64::from(budget) - i64::try_from(exp_str.len()).unwrap_or(i64::MAX) - wide; // mantissa digits + ","
        if room < 1 {
            return;
        }
        // (a number rounded up to the next power has no more decimals than it was rounded to)
        let dec = most.min(if room >= 3 { room - 2 } else { 0 });
        most = dec;
        decimal_digits_into(a / math::pow(10.0, e), usize::try_from(dec).unwrap_or(0), &mut d.int, &mut d.frac);
        if d.int.len() > 1 {
            e += 1.0;
            continue;
        }
        let frac_len = trimmed_len(&d.frac);
        out.push_str(if d.int.is_empty() { "0" } else { ascii_str(&d.int) });
        if frac_len > 0 {
            out.push_str(&loc.decimal);
            out.push_str(ascii_str(slice(&d.frac, 0, frac_len)));
        }
        out.push_str(exp_str);
        return;
    }
}
