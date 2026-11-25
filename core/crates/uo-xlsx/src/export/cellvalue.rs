//! `cellvalue.ts`: the typed value of a cell for the typed formats (ODS, SpreadsheetML 2003): besides the displayed text
//! they write the raw value with its type, a date/time type coming from the format code.

use uo_jsnum::format::to_js_string;
use uo_jsnum::math;

/// `TypedKind`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TypedKind {
    Number,
    Date,
    Time,
    Boolean,
    String,
    Error,
    Empty,
}

const fn lower(u: u16) -> u16 {
    if u >= b'A' as u16 && u <= b'Z' as u16 { u + 32 } else { u }
}

/// A JS line terminator (what `.` does not match).
const fn line_terminator(u: u16) -> bool {
    matches!(u, 0x0A | 0x0D | 0x2028 | 0x2029)
}

/// `.replace(/"[^"]*"/g, '')`.
fn strip_quoted(code: &[u16]) -> Vec<u16> {
    let mut out = Vec::with_capacity(code.len());
    let mut i = 0;
    while let Some(&u) = code.get(i) {
        if u == u16::from(b'"')
            && let Some(k) = code.get(i + 1..).and_then(|rest| rest.iter().position(|&x| x == u16::from(b'"')))
        {
            i += k + 2;
            continue;
        }
        out.push(u);
        i += 1;
    }
    out
}

/// `.replace(/\\./g, '')` (one UTF-16 unit after the backslash, not a line terminator).
fn strip_escapes(code: &[u16]) -> Vec<u16> {
    let mut out = Vec::with_capacity(code.len());
    let mut i = 0;
    while let Some(&u) = code.get(i) {
        if u == u16::from(b'\\') && code.get(i + 1).is_some_and(|&n| !line_terminator(n)) {
            i += 2;
            continue;
        }
        out.push(u);
        i += 1;
    }
    out
}

/// `.replace(/\[(?![hms])[^\]]*\]/gi, '')` (`keep_hms`) or `.replace(/\[[^\]]*\]/g, '')`.
fn strip_brackets(code: &[u16], keep_hms: bool) -> Vec<u16> {
    let mut out = Vec::with_capacity(code.len());
    let mut i = 0;
    while let Some(&u) = code.get(i) {
        if u == u16::from(b'[') {
            let elapsed = keep_hms && code.get(i + 1).is_some_and(|&n| matches!(lower(n), 0x68 | 0x6D | 0x73));
            if !elapsed && let Some(k) = code.get(i + 1..).and_then(|rest| rest.iter().position(|&x| x == u16::from(b']'))) {
                i += k + 2;
                continue;
            }
        }
        out.push(u);
        i += 1;
    }
    out
}

fn has_any(s: &[u16], set: &[u8]) -> bool {
    s.iter().any(|&u| set.iter().any(|&c| lower(u) == u16::from(c)))
}

/// `/am\/pm/i`.
fn has_ampm(s: &[u16]) -> bool {
    let pat: [u16; 5] = [0x61, 0x6D, 0x2F, 0x70, 0x6D];
    s.windows(5).any(|w| w.iter().zip(pat.iter()).all(|(&a, &b)| lower(a) == b))
}

/// `isDateTimeCode`: does the format code have date or time tokens outside literals? Literals (`"…"`, `\x`) and
/// brackets other than the elapsed `[h]`/`[m]`/`[s]` are removed; `h`/`s`/`AM/PM` make a time, `y`/`d` a date, and an
/// `m` a date only when the code has no time token (next to `h`/`s` it is minutes). ASCII case-insensitive (the JS `i`
/// flag without `u` folds no non-ASCII letter to an ASCII one).
#[must_use]
pub fn is_date_time_code(code: &[u16]) -> (bool, bool) {
    let bare = strip_brackets(&strip_escapes(&strip_quoted(code)), true);
    let stripped = strip_brackets(&bare, false);
    let time = has_any(&bare, b"hs") || has_ampm(&bare);
    let date = has_any(&stripped, b"yd") || (has_any(&stripped, b"m") && !time);
    (date, time)
}

/// `String(x).padStart(2, '0')`.
fn p2(out: &mut String, x: f64) {
    let s = to_js_string(x);
    if s.len() < 2 {
        out.push('0');
    }
    out.push_str(&s);
}

/// `isoDate(serialToDate(serial))`: `YYYY-MM-DD` in UTC (`NaN-NaN-NaN` for a date the TS `Date` cannot hold).
#[must_use]
pub fn iso_date(serial: f64) -> String {
    let mut out = String::new();
    push_iso_date(&mut out, uo_numfmt::serial_to_date_ms(serial));
    out
}

fn push_iso_date(out: &mut String, t: f64) {
    match uo_numfmt::utc_fields(t) {
        Some(f) => {
            out.push_str(&f.year.to_string());
            out.push('-');
            p2(out, (f.month + 1) as f64);
            out.push('-');
            p2(out, f.day as f64);
        }
        None => out.push_str("NaN-NaN-NaN"),
    }
}

/// `isoDateTime(serialToDate(serial))`: `YYYY-MM-DDTHH:MM:SS`.
#[must_use]
pub fn iso_date_time(serial: f64) -> String {
    let mut out = String::new();
    let t = uo_numfmt::serial_to_date_ms(serial);
    push_iso_date(&mut out, t);
    out.push('T');
    match uo_numfmt::utc_fields(t) {
        Some(f) => {
            p2(&mut out, f.hour as f64);
            out.push(':');
            p2(&mut out, f.minute as f64);
            out.push(':');
            p2(&mut out, f.second as f64);
        }
        None => out.push_str("NaN:NaN:NaN"),
    }
    out
}

/// `isoDuration`: the fraction of the day of a serial as an ISO duration `PTxxHxxMxxS` (`office:time-value`); the whole
/// days add 24 hours each.
#[must_use]
pub fn iso_duration(serial: f64) -> String {
    let frac = serial % 1.0;
    let total_sec = math::round((if frac < 0.0 { 1.0 + frac } else { frac }) * 86400.0);
    let h = math::floor(total_sec / 3600.0) + math::floor(serial) * 24.0;
    let m = math::floor((total_sec % 3600.0) / 60.0);
    let s = total_sec % 60.0;
    let mut out = String::from("PT");
    p2(&mut out, h);
    out.push('H');
    p2(&mut out, m);
    out.push('M');
    p2(&mut out, s);
    out.push('S');
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dt(s: &str) -> (bool, bool) {
        is_date_time_code(&s.encode_utf16().collect::<Vec<_>>())
    }

    #[test]
    fn date_time_codes() {
        assert_eq!(dt("dd/mm/yyyy"), (true, false));
        assert_eq!(dt("hh:mm:ss"), (false, true));
        assert_eq!(dt("[h]:mm:ss"), (false, true));
        assert_eq!(dt("mmm/yy"), (true, false));
        assert_eq!(dt("yyyy-mm-dd hh:mm"), (true, true));
        assert_eq!(dt("#,##0.00"), (false, false));
        assert_eq!(dt("\"d\"0"), (false, false));
        assert_eq!(dt("[Red]0.00"), (false, false));
        assert_eq!(dt("[$-409]d-mmm-yy"), (true, false));
        assert_eq!(dt("h AM/PM"), (false, true));
        assert_eq!(dt("\\d0"), (false, false));
        assert_eq!(dt("m"), (true, false));
    }

    #[test]
    fn iso() {
        assert_eq!(iso_date(45672.0), "2025-01-15");
        assert_eq!(iso_date_time(45672.5), "2025-01-15T12:00:00");
        assert_eq!(iso_duration(0.5), "PT12H00M00S");
        assert_eq!(iso_duration(1.25), "PT30H00M00S");
        assert_eq!(iso_date(f64::NAN), "NaN-NaN-NaN");
    }
}
