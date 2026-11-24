//! The host-locale argument of the Sheet exports (`sheet.rs`): the culture the .NET facade (or any host) formats and parses
//! numbers and dates with, the counterpart of the browser's C1 hook. The host sends a versioned blob (below); this module
//! validates it and builds what the core takes: the value conventions of the entry parsing and the engine
//! (`uo_calc::locale::ValueLocale`) and the format locale of the display (`uo_numfmt::FormatLocale`, with the codes of the
//! built-in numFmtIds of that culture). Record: `core/docs/modules/uo-bindings.md` ("Sheet .NET facade", "Host culture").
//!
//! pt-BR and en-US select the MEASURED tables, as the browser does by id (`valueLocaleFor`): the Excel 365 pt-BR built-ins
//! (`dd/mm/yyyy`, minus-sign number formats, `R$`) and the Excel en-US ones (`m/d/yyyy`, parentheses) - provided the blob's
//! separators agree with them (a user who customised the decimal separator of en-US gets the derived path). Any other culture
//! is derived from the blob (the browser's `deriveValueLocale`), its built-ins from the short date and time patterns, the
//! currency patterns and the negative number pattern.
//!
//! Blob, version 1 (little-endian; a string is a `u32` byte length then UTF-8; no control characters; no null string):
//!
//! | Field | Content |
//! |---|---|
//! | `u32` | version, 1 (any other is refused) |
//! | `str` x 11 | `id` (BCP 47 of the culture), `decimal`, `group` (may be empty), `date_sep`, `time_sep`, `am`, `pm`, `short_date` and `short_time` (the .NET patterns, `d/M/yyyy`, `h:mm tt`), `currency` (the symbol), `list` (the list separator) |
//! | `u8` x 4 | `date_order` (0 MDY, 1 DMY, 2 YMD), `currency_positive` (.NET 0 `$n`, 1 `n$`, 2 `$ n`, 3 `n $`), `currency_negative` (.NET 0..15), `number_negative` (.NET 0..4) |
//! | `str` x 38 | the 12 month names, the 12 abbreviations, the 7 day names (Sunday first), the 7 abbreviations |
//!
//! Bounds: the blob is at most 16 KiB; an id 64 bytes, a separator 8, a name or designator 64, a pattern 128, the symbol 16;
//! the decimal is not empty and no separator is a digit; the group differs from the decimal.

use uo_calc::JsString;
use uo_calc::locale::{DateOrder, ValueLocale};
use uo_numfmt::FormatLocale;
use uo_xlsx::session::HostFormat;

/// The version of the blob this build reads.
pub const HOST_LOCALE_VERSION: u32 = 1;
/// The most bytes of a blob (a real one is about 3 KiB).
pub const HOST_LOCALE_MAX_BYTES: usize = 16 * 1024;

const MAX_ID: usize = 64;
const MAX_SEP: usize = 8;
const MAX_NAME: usize = 64;
const MAX_PATTERN: usize = 128;
const MAX_SYMBOL: usize = 16;

struct Reader<'a> {
    b: &'a [u8],
    at: usize,
}

impl<'a> Reader<'a> {
    fn u8(&mut self) -> Result<u8, &'static str> {
        let v = *self.b.get(self.at).ok_or("host locale: truncated")?;
        self.at += 1;
        Ok(v)
    }

    fn u32(&mut self) -> Result<u32, &'static str> {
        let s = self.b.get(self.at..self.at.saturating_add(4)).ok_or("host locale: truncated")?;
        self.at += 4;
        Ok(u32::from_le_bytes([s[0], s[1], s[2], s[3]]))
    }

    /// A string of at most `max` bytes: valid UTF-8, no control characters.
    fn str(&mut self, max: usize) -> Result<&'a str, &'static str> {
        let n = self.u32()? as usize;
        if n > max {
            return Err("host locale: a text is too long");
        }
        let s = self.b.get(self.at..self.at.saturating_add(n)).ok_or("host locale: truncated")?;
        self.at += n;
        let s = std::str::from_utf8(s).map_err(|_| "host locale: a text is not UTF-8")?;
        if s.chars().any(char::is_control) {
            return Err("host locale: a control character in a text");
        }
        Ok(s)
    }

    fn names<const N: usize>(&mut self) -> Result<[&'a str; N], &'static str> {
        let mut out = [""; N];
        for o in &mut out {
            *o = self.str(MAX_NAME)?;
        }
        Ok(out)
    }
}

/// The blob, validated.
struct Raw<'a> {
    id: &'a str,
    decimal: &'a str,
    group: &'a str,
    date_sep: &'a str,
    time_sep: &'a str,
    am: &'a str,
    pm: &'a str,
    short_date: &'a str,
    short_time: &'a str,
    currency: &'a str,
    list: &'a str,
    date_order: u8,
    currency_positive: u8,
    currency_negative: u8,
    number_negative: u8,
    months: [&'a str; 12],
    months_abbr: [&'a str; 12],
    days: [&'a str; 7],
    days_abbr: [&'a str; 7],
}

fn read(blob: &[u8]) -> Result<Raw<'_>, &'static str> {
    if blob.len() > HOST_LOCALE_MAX_BYTES {
        return Err("host locale: too large");
    }
    let mut r = Reader { b: blob, at: 0 };
    if r.u32()? != HOST_LOCALE_VERSION {
        return Err("host locale: unknown version");
    }
    let id = r.str(MAX_ID)?;
    let decimal = r.str(MAX_SEP)?;
    let group = r.str(MAX_SEP)?;
    let date_sep = r.str(MAX_SEP)?;
    let time_sep = r.str(MAX_SEP)?;
    let am = r.str(MAX_NAME)?;
    let pm = r.str(MAX_NAME)?;
    let short_date = r.str(MAX_PATTERN)?;
    let short_time = r.str(MAX_PATTERN)?;
    let currency = r.str(MAX_SYMBOL)?;
    let list = r.str(MAX_SEP)?;
    let (date_order, currency_positive, currency_negative, number_negative) = (r.u8()?, r.u8()?, r.u8()?, r.u8()?);
    if date_order > 2 || currency_positive > 3 || currency_negative > 15 || number_negative > 4 {
        return Err("host locale: a pattern code is out of range");
    }
    let months = r.names::<12>()?;
    let months_abbr = r.names::<12>()?;
    let days = r.names::<7>()?;
    let days_abbr = r.names::<7>()?;
    if r.at != blob.len() {
        return Err("host locale: trailing bytes");
    }
    let digit = |s: &str| s.chars().any(|c| c.is_ascii_digit());
    if id.is_empty() || decimal.is_empty() || [decimal, group, date_sep, time_sep].iter().any(|s| digit(s)) {
        return Err("host locale: a bad id or separator");
    }
    if !group.is_empty() && group == decimal {
        return Err("host locale: the group separator equals the decimal one");
    }
    Ok(Raw {
        id,
        decimal,
        group,
        date_sep,
        time_sep,
        am,
        pm,
        short_date,
        short_time,
        currency,
        list,
        date_order,
        currency_positive,
        currency_negative,
        number_negative,
        months,
        months_abbr,
        days,
        days_abbr,
    })
}

fn js(s: &str) -> JsString {
    JsString::from_str_js(s)
}

fn js_arr<const N: usize>(v: &[&str; N]) -> [JsString; N] {
    v.map(js)
}

fn owned<const N: usize>(v: &[&str; N]) -> [String; N] {
    v.map(str::to_owned)
}

// ───────────────────────────── .NET pattern → Excel code ─────────────────────────────

/// A literal of an Excel code: `/`, `:`, `-`, space and the digits-free ASCII Excel prints as they are stand; the rest is quoted.
fn literal(out: &mut String, s: &str) {
    for c in s.chars() {
        if matches!(c, ' ' | '-' | '/' | ':') {
            out.push(c);
        } else if c == '"' {
            out.push_str("\\\"");
        } else {
            out.push('"');
            out.push(c);
            out.push('"');
        }
    }
}

/// A .NET date/time pattern (`dd/MM/yyyy`, `h:mm tt`) as an Excel code (`dd/mm/yyyy`, `h:mm AM/PM`): `/` and `:` become the
/// culture's separators, `M` and `m` both `m` (Excel tells month from minute by context), `H` `h`, `tt` `AM/PM`; the fractions of
/// a second, the era and the zone are dropped.
fn excel_code(pattern: &str, date_sep: &str, time_sep: &str) -> String {
    let c: Vec<char> = pattern.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while i < c.len() {
        let ch = c[i];
        let mut run = 1;
        while i + run < c.len() && c[i + run] == ch {
            run += 1;
        }
        match ch {
            'd' => out.push_str(&"d".repeat(run.min(4))),
            'M' => out.push_str(&"m".repeat(run.min(4))),
            'y' => out.push_str(if run >= 3 { "yyyy" } else { "yy" }),
            'h' | 'H' => out.push_str(&"h".repeat(run.min(2))),
            'm' => out.push_str(&"m".repeat(run.min(2))),
            's' => out.push_str(&"s".repeat(run.min(2))),
            't' => out.push_str(if run >= 2 { "AM/PM" } else { "A/P" }),
            'f' | 'F' | 'g' | 'z' | 'K' => {}
            '/' => {
                literal(&mut out, date_sep);
                i += run;
                continue;
            }
            ':' => {
                literal(&mut out, time_sep);
                i += run;
                continue;
            }
            '\'' => {
                // a quoted literal (`''` inside is one quote)
                let mut j = i + 1;
                let mut text = String::new();
                while j < c.len() {
                    if c[j] == '\'' {
                        if c.get(j + 1) == Some(&'\'') {
                            text.push('\'');
                            j += 2;
                            continue;
                        }
                        break;
                    }
                    text.push(c[j]);
                    j += 1;
                }
                literal(&mut out, &text);
                i = j + 1;
                continue;
            }
            '\\' => {
                if let Some(n) = c.get(i + 1) {
                    literal(&mut out, &n.to_string());
                }
                i += 2;
                continue;
            }
            _ => {
                for _ in 0..run {
                    literal(&mut out, &ch.to_string());
                }
            }
        }
        i += run;
    }
    out
}

fn quoted(s: &str) -> String {
    format!("\"{}\"", s.replace('"', ""))
}

/// The currency code of a built-in (ids 5-8, 63-66): `decimals` 0 or 2, `red` for the `[Red]` negative.
fn currency_code(r: &Raw<'_>, decimals: usize, red: bool, parens: bool) -> String {
    let body = if decimals == 0 { "#,##0" } else { "#,##0.00" };
    let sym = r.currency.replace('"', "");
    let pos = match r.currency_positive {
        0 => format!("{}{body}", quoted(&sym)),
        1 => format!("{body}{}", quoted(&sym)),
        2 => format!("{}{body}", quoted(&format!("{sym} "))),
        _ => format!("{body}{}", quoted(&format!(" {sym}"))),
    };
    let tint = if red { "[Red]" } else { "" };
    if parens { format!("{pos}_);{tint}({pos})") } else { format!("{pos};{tint}\\-{pos}") }
}

/// The built-ins of a derived culture: the pt-BR table of `uo-numfmt` is the list of ids Excel localises (the date, time,
/// currency and number ids), each replaced by its role in the culture.
fn builtins(r: &Raw<'_>) -> Vec<(u32, String)> {
    let date = excel_code(r.short_date, r.date_sep, r.time_sep);
    let hour12 = r.short_time.contains('t');
    let colon = {
        let mut s = String::new();
        literal(&mut s, r.time_sep);
        s
    };
    let h = if hour12 { "h" } else { "hh" };
    let hm = format!("{h}{colon}mm");
    let hms = format!("{h}{colon}mm{colon}ss");
    let dsep = {
        let mut s = String::new();
        literal(&mut s, r.date_sep);
        s
    };
    // Excel's en-US default for the month-first order is `d-mmm-yy`; the other orders put the separator of the culture
    let (d15, d16, d17) = match r.date_order {
        0 => (None, None, None),
        2 => (Some(format!("yy{dsep}mmm{dsep}dd")), Some(format!("mmm{dsep}dd")), Some(format!("yy{dsep}mmm"))),
        _ => (Some(format!("dd{dsep}mmm{dsep}yy")), Some(format!("dd{dsep}mmm")), Some(format!("mmm{dsep}yy"))),
    };
    let parens_number = r.number_negative == 0;
    let parens_currency = matches!(r.currency_negative, 0 | 4 | 14 | 15);
    let mut out: Vec<(u32, String)> = vec![(18, format!("h{colon}mm AM/PM")), (19, format!("h{colon}mm{colon}ss AM/PM"))];
    for (id, code) in &uo_numfmt::pt_br().builtins {
        let id = *id;
        let new: Option<String> = match code.as_str() {
            "dd/mm/yyyy" => Some(date.clone()),
            "dd/mmm/yy" => d15.clone(),
            "dd/mmm" => d16.clone(),
            "mmm/yy" => d17.clone(),
            "hh:mm" => Some(hm.clone()),
            "hh:mm:ss" => Some(hms.clone()),
            "dd/mm/yyyy hh:mm" => Some(format!("{date} {hm}")),
            "General" => Some("General".to_owned()),
            "mm:ss" | "[h]:mm:ss" | "mm:ss.0" => Some(code.replace(':', &colon)),
            c if c.contains("R$") => match id {
                5 | 63 => Some(currency_code(r, 0, false, parens_currency)),
                6 | 64 => Some(currency_code(r, 0, true, parens_currency)),
                7 | 65 => Some(currency_code(r, 2, false, parens_currency)),
                8 | 66 => Some(currency_code(r, 2, true, parens_currency)),
                _ => Some(c.replace("\"R$ \"", &quoted(&format!("{} ", r.currency.replace('"', ""))))),
            },
            // the number ids (37-44, 59-62, 67-70): Excel pt-BR measured minus signs; the parentheses are the table's default
            c => (!parens_number).then(|| c.to_owned()),
        };
        if let Some(n) = new {
            out.push((id, n));
        }
    }
    out
}

fn format_locale(r: &Raw<'_>, am: &str, pm: &str) -> FormatLocale {
    FormatLocale {
        decimal: r.decimal.to_owned(),
        group: r.group.to_owned(),
        months_short: owned(&r.months_abbr),
        months_long: owned(&r.months),
        days_short: owned(&r.days_abbr),
        days_long: owned(&r.days),
        ampm: [am.to_owned(), pm.to_owned()],
        builtins: Vec::new(),
        sys_date: None,
        sys_time: None,
    }
}

/// The host's culture from its blob: the measured tables for pt-BR and en-US when the separators agree, else derived. `Err` is
/// the reason a hostile or damaged blob is refused (the facade's argument error).
pub fn parse(blob: &[u8]) -> Result<HostFormat, &'static str> {
    let r = read(blob)?;
    let list = (!r.list.is_empty()).then(|| r.list.to_owned());
    let id = r.id.to_ascii_lowercase();
    if id == "pt-br" && r.decimal == "," && r.group == "." {
        return Ok(HostFormat { values: ValueLocale::pt_br(), format: uo_numfmt::pt_br().clone(), list });
    }
    if id == "en-us" && r.decimal == "." && r.group == "," {
        // the measured English names and Excel's own built-ins (the blob's names may be ICU's)
        let v = ValueLocale::en_us();
        let text = |s: &JsString| s.as_js().to_string_lossy();
        let f = FormatLocale {
            decimal: ".".to_owned(),
            group: ",".to_owned(),
            months_short: std::array::from_fn(|i| text(&v.month_abbr[i])),
            months_long: std::array::from_fn(|i| text(&v.month_names[i])),
            days_short: std::array::from_fn(|i| text(&v.day_abbr[i])),
            days_long: std::array::from_fn(|i| text(&v.day_names[i])),
            ampm: [text(&v.am), text(&v.pm)],
            builtins: Vec::new(),
            sys_date: None,
            sys_time: None,
        };
        return Ok(HostFormat { values: v, format: f, list });
    }
    let order = match r.date_order {
        0 => DateOrder::Mdy,
        2 => DateOrder::Ymd,
        _ => DateOrder::Dmy,
    };
    let (am, pm) = (if r.am.is_empty() { "AM" } else { r.am }, if r.pm.is_empty() { "PM" } else { r.pm });
    let values = ValueLocale {
        id: r.id.into(),
        decimal: js(r.decimal),
        group: js(r.group),
        true_text: js("TRUE"),
        false_text: js("FALSE"),
        date_order: order,
        date_sep: js(if uo_jsnum::text::trim(r.date_sep).is_empty() { "/" } else { uo_jsnum::text::trim(r.date_sep) }),
        time_sep: js(if r.time_sep.is_empty() { ":" } else { r.time_sep }),
        am: js(am),
        pm: js(pm),
        month_names: js_arr(&r.months),
        month_abbr: js_arr(&r.months_abbr),
        day_names: js_arr(&r.days),
        day_abbr: js_arr(&r.days_abbr),
        currency: js(if r.currency.is_empty() { "$" } else { r.currency }),
        general_name: None,
        format_letters: None,
        r1c1: None,
    };
    let format = FormatLocale { builtins: builtins(&r), ..format_locale(&r, am, pm) };
    Ok(HostFormat { values, format, list })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn put(b: &mut Vec<u8>, s: &str) {
        b.extend_from_slice(&u32::try_from(s.len()).unwrap().to_le_bytes());
        b.extend_from_slice(s.as_bytes());
    }

    /// A blob of a culture shaped like de-DE.
    fn de() -> Vec<u8> {
        let mut b = HOST_LOCALE_VERSION.to_le_bytes().to_vec();
        for s in ["de-DE", ",", ".", ".", ":", "", "", "dd.MM.yyyy", "HH:mm", "\u{20ac}", ";"] {
            put(&mut b, s);
        }
        b.extend_from_slice(&[1, 3, 8, 1]);
        for s in [
            "Januar",
            "Februar",
            "M\u{e4}rz",
            "April",
            "Mai",
            "Juni",
            "Juli",
            "August",
            "September",
            "Oktober",
            "November",
            "Dezember",
            "Jan",
            "Feb",
            "M\u{e4}r",
            "Apr",
            "Mai",
            "Jun",
            "Jul",
            "Aug",
            "Sep",
            "Okt",
            "Nov",
            "Dez",
            "Sonntag",
            "Montag",
            "Dienstag",
            "Mittwoch",
            "Donnerstag",
            "Freitag",
            "Samstag",
            "So",
            "Mo",
            "Di",
            "Mi",
            "Do",
            "Fr",
            "Sa",
        ] {
            put(&mut b, s);
        }
        b
    }

    #[test]
    fn patterns_become_excel_codes() {
        assert_eq!(excel_code("dd.MM.yyyy", ".", ":"), "dd\".\"mm\".\"yyyy");
        assert_eq!(excel_code("M/d/yyyy", "/", ":"), "m/d/yyyy");
        assert_eq!(excel_code("h:mm tt", "/", ":"), "h:mm AM/PM");
        assert_eq!(excel_code("HH:mm:ss", "/", "."), "hh\".\"mm\".\"ss");
        assert_eq!(excel_code("yyyy'\u{5e74}'M'\u{6708}'d", "/", ":"), "yyyy\"\u{5e74}\"m\"\u{6708}\"d");
    }

    #[test]
    fn a_derived_culture_has_its_builtins() {
        let h = parse(&de()).unwrap();
        let b = |id: u32| uo_numfmt::builtin_format_code(id, &h.format).unwrap().to_owned();
        assert_eq!(b(14), "dd\".\"mm\".\"yyyy");
        assert_eq!(b(22), "dd\".\"mm\".\"yyyy hh:mm");
        assert_eq!(b(7), "#,##0.00\" \u{20ac}\";\\-#,##0.00\" \u{20ac}\"");
        assert_eq!(h.list.as_deref(), Some(";"));
    }

    #[test]
    fn hostile_blobs_are_refused_not_trusted() {
        let good = de();
        assert!(parse(&good).is_ok());
        for n in 0..good.len() {
            assert!(parse(&good[..n]).is_err(), "truncated at {n}");
        }
        let mut v2 = good.clone();
        v2[0] = 2;
        assert_eq!(parse(&v2).err(), Some("host locale: unknown version"));
        let mut extra = good.clone();
        extra.push(0);
        assert!(parse(&extra).is_err());
        assert!(parse(&vec![0u8; HOST_LOCALE_MAX_BYTES + 1]).is_err());
        // a string length that overruns, and one far over its bound
        let mut big = good.clone();
        big[4..8].copy_from_slice(&u32::MAX.to_le_bytes());
        assert!(parse(&big).is_err());
    }
}
