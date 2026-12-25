//! Numbers and strings of the content streams, exactly as the TS writes them (`document.ts`
//! `fmt`, the template strings, `ByteBuilder.str`, `utf16beHex`).

use std::fmt::{self, Write as _};

use uo_jsnum::conv::to_uint32;
use uo_jsnum::format::Js;
use uo_jsnum::math;

/// The largest modulus written in a PDF number (no exponent notation from `String()`).
const MAX_REAL: f64 = 1e9;

/// The value `fmt` writes: NaN is 0, the modulus is clamped to 1e9 (so ±Infinity is ±1e9), the
/// result is rounded to 3 decimals with `Math.round` (ties toward +Infinity).
pub fn fmt_value(n: f64) -> f64 {
    if n.is_nan() {
        return 0.0;
    }
    let r = math::round(math::max(-MAX_REAL, math::min(MAX_REAL, n)) * 1000.0) / 1000.0;
    if r == 0.0 { 0.0 } else { r }
}

/// `fmt(n)` of the TS: up to 3 decimals, no trailing zeros, never an exponent, NaN, or Infinity.
pub fn fmt(n: f64) -> String {
    Js(fmt_value(n)).to_string()
}

/// A `Vec<u8>` that formats into itself: the bytes of what the TS builds with template strings.
pub(crate) struct Out<'a>(pub &'a mut Vec<u8>);

impl fmt::Write for Out<'_> {
    fn write_str(&mut self, s: &str) -> fmt::Result {
        latin1(self.0, s);
        Ok(())
    }
}

/// Appends `s` as the TS `ByteBuilder.str` does: one byte per UTF-16 code unit, the low 8 bits.
pub(crate) fn latin1(out: &mut Vec<u8>, s: &str) {
    if s.is_ascii() {
        out.extend_from_slice(s.as_bytes());
    } else {
        out.extend(s.encode_utf16().map(|u| (u & 0xff) as u8));
    }
}

/// `utf16beHex`: each UTF-16 code unit as 4 lowercase hex digits, big-endian.
pub fn utf16be_hex_units(units: impl IntoIterator<Item = u16>) -> String {
    let mut out = String::new();
    for u in units {
        // writing into a String cannot fail
        let _ = write!(out, "{u:04x}");
    }
    out
}

/// `utf16beHex` of a string (its UTF-16 code units).
pub fn utf16be_hex(s: &str) -> String {
    utf16be_hex_units(s.encode_utf16())
}

/// `fmt(n)` as a `Display` value, to write into a content stream without a temporary string.
#[derive(Clone, Copy)]
pub(crate) struct F(pub f64);

impl fmt::Display for F {
    /// The digits of `Js(fmt_value(n))`, which are those of the whole number of thousandths: a content stream is mostly these.
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        if self.0.is_nan() {
            return f.write_str("0");
        }
        // at most 1e12, exact
        let n = math::round(math::max(-MAX_REAL, math::min(MAX_REAL, self.0)) * 1000.0);
        let k = n.abs();
        let whole = math::floor(k / 1000.0);
        let (mut int, mut frac) = (to_uint32(whole), to_uint32(k - whole * 1000.0));
        // sign, 10 digits, point, 3 decimals
        let mut buf = [0u8; 15];
        let mut at = buf.len();
        let mut digit = |d: u8| {
            at -= 1;
            if let Some(b) = buf.get_mut(at) {
                *b = d;
            }
        };
        if frac != 0 {
            let mut places = 3;
            while frac % 10 == 0 {
                frac /= 10;
                places -= 1;
            }
            for _ in 0..places {
                digit(b'0' + (frac % 10) as u8);
                frac /= 10;
            }
            digit(b'.');
        }
        loop {
            digit(b'0' + (int % 10) as u8);
            int /= 10;
            if int == 0 {
                break;
            }
        }
        if n < 0.0 {
            digit(b'-');
        }
        f.write_str(std::str::from_utf8(buf.get(at..).unwrap_or(&[])).unwrap_or(""))
    }
}

/// `String(n)` of a JS number as a `Display` value (NaN, Infinity and exponents included).
#[derive(Clone, Copy)]
pub(crate) struct J(pub f64);

impl fmt::Display for J {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        Js(self.0).fmt(f)
    }
}

/// The three components of a colour: `fmt(r) fmt(g) fmt(b)`.
#[derive(Clone, Copy)]
pub(crate) struct Rgb<'a>(pub &'a [f64; 3]);

impl fmt::Display for Rgb<'_> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let [r, g, b] = *self.0;
        write!(f, "{} {} {}", F(r), F(g), F(b))
    }
}

/// `values.map(fmt).join(' ')`.
#[derive(Clone, Copy)]
pub(crate) struct FList<'a>(pub &'a [f64]);

impl fmt::Display for FList<'_> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        for (i, v) in self.0.iter().enumerate() {
            if i > 0 {
                f.write_str(" ")?;
            }
            write!(f, "{}", F(*v))?;
        }
        Ok(())
    }
}

/// Formats into a `Vec<u8>` (writing into a vector cannot fail).
macro_rules! put {
    ($buf:expr, $($arg:tt)*) => {{
        use std::fmt::Write as _;
        let _ = write!($crate::num::Out(&mut $buf), $($arg)*);
    }};
}
pub(crate) use put;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_digits_are_those_of_the_js_number() {
        let mut all = vec![0.0, -0.0, f64::NAN, f64::INFINITY, f64::NEG_INFINITY, 1e9, 999_999_999.999_5, 1e300, 5e-324, 0.0005, -0.0005];
        let mut x = 1.234_567_891_234e-5;
        while x < 1e11 {
            all.extend([x, -x, math::round(x), math::round(x * 10.0) / 10.0, math::round(x * 100.0) / 100.0]);
            x *= 1.003;
        }
        for i in 0..20_000 {
            all.extend([f64::from(i) / 1000.0, f64::from(i) / -2000.0]);
        }
        for n in all {
            assert_eq!(F(n).to_string(), fmt(n), "{n}");
        }
    }
}
