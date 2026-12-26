//! Stage 5b: the buffer paths (`format_value_parts_into`/`_with`, `format_value_into`/`_with`,
//! `format_general_into`, `decimal_digits_into`) against the pre-stage-5b engine (`reference`) on seeded random
//! codes, values, locales and options, with ONE dirty buffer reused across every call (what the callers do).
#![allow(clippy::unwrap_used, clippy::panic, clippy::cast_possible_truncation, clippy::cast_sign_loss, clippy::cast_precision_loss)]

use crate::reference;
use crate::{
    Format, FormatBuf, FormatLocale, FormatOptions, FormatParts, Value, decimal_digits_into, format_general_into, format_value_into,
    format_value_parts_into, format_value_parts_with, format_value_with, pt_br,
};

struct Rng(u32);

impl Rng {
    fn next(&mut self) -> u32 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.0 = x;
        x
    }
    fn below(&mut self, n: usize) -> usize {
        (self.next() as usize) % n.max(1)
    }
    fn pick<'a, T>(&mut self, v: &'a [T]) -> &'a T {
        &v[self.below(v.len())]
    }
    fn unit(&mut self) -> f64 {
        f64::from(self.next()) / 4_294_967_296.0
    }
}

fn strs<const N: usize>(f: impl Fn(usize) -> String) -> [String; N] {
    std::array::from_fn(f)
}

fn english() -> FormatLocale {
    let ms = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    let ml = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    let ds = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    let dl = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    FormatLocale {
        decimal: ".".into(),
        group: ",".into(),
        months_short: strs(|i| ms[i].to_owned()),
        months_long: strs(|i| ml[i].to_owned()),
        days_short: strs(|i| ds[i].to_owned()),
        days_long: strs(|i| dl[i].to_owned()),
        ampm: ["AM".into(), "PM".into()],
        builtins: Vec::new(),
        sys_date: Some("dddd, mmmm d, yyyy".into()),
        sys_time: Some("h:mm:ss AM/PM".into()),
    }
}

fn odd() -> FormatLocale {
    FormatLocale {
        decimal: "::".into(),
        group: "'".into(),
        months_short: strs(|i| format!("m\u{e9}{}", i + 1)),
        months_long: strs(|i| format!("\u{c9}month-{}", i + 1)),
        days_short: strs(|i| format!("d{i}")),
        days_long: strs(|i| format!("day-{i}")),
        // non-ASCII initials: the case-mapping path of `a/p`
        ampm: ["\u{e1}m".into(), "\u{d1}m".into()],
        builtins: vec![(14, "dd-mm".into()), (5, "0.0".into())],
        sys_date: Some("yyyy\"/\"mm".into()),
        sys_time: Some("[$-409]hh".into()),
    }
}

fn empty_names() -> FormatLocale {
    FormatLocale { decimal: String::new(), group: String::new(), ampm: [String::new(), String::new()], ..english() }
}

const PIECES: &[&str] = &[
    "General",
    "general",
    "0",
    "0.00",
    "#,##0",
    "#,##0.00",
    "#,##0.00_);[Red](#,##0.00)",
    "0%",
    "0.0%",
    "0.00E+00",
    "##0.0E+0",
    "#,#E+0",
    "0E-0",
    "# ?/?",
    "# ??/??",
    "?/8",
    "0/x#",
    "# ?/10",
    "#\\:? ?=/=#",
    "0 0/0",
    "dd/mm/yyyy",
    "d/m/yy h:mm",
    "mmm",
    "mmmm",
    "mmmmm",
    "dddd",
    "ddd",
    "aaa",
    "aaaa",
    "h:mm:ss AM/PM",
    "h:mm a/p",
    "hh:mm:ss.000",
    "ss.0",
    "[h]:mm:ss",
    "[mm]:ss",
    "[ss]",
    "[h]:mm",
    "mm:ss.00",
    "yyyy-mm-dd\"T\"hh:mm",
    "e",
    "b",
    "bbbb",
    "[$-F800]dddd",
    "[$-F400]h:mm",
    "[$-409]mmm",
    "[$-416]mmmm",
    "[$-411]ddd",
    "[$\u{20ac}-2] #,##0.00",
    "R$ #,##0.00",
    "@",
    "\"x\"@\"y\"",
    "@*.",
    "*-0",
    "_(0_)",
    "0*x",
    "[Red]0;[Blue]-0;[Green]0;@",
    "[<100]0;[>=100]0.0",
    "[=0]\"zero\";0",
    "[<>3]0;0.00",
    "[<0]\"neg\" 0;0",
    "[>5]0",
    "0;-0;;@",
    ";;;",
    "\"lit\"",
    "\\a\\b",
    "0.0,",
    "#,##0,,",
    "000-00",
    "?.??",
    "#.#",
    "00.00%",
    "0.00\"%\"",
    "[Color12]0",
    "[$-F800]",
    "\u{1F600}0",
    "_\u{1F600}0",
    "*\u{1F600}0",
    "0;\"-\"",
    "#",
    "0.###############",
    "0.0000000000000000000000",
    "[h]:mm:ss;@",
    "hh \"h\" mm",
    "AM/PM h",
    "dd/mm/yyyy;\"neg\"",
    "0.00;[Red]-0.00;\"zero\"",
];

const SEPS: &[&str] = &["", "", "", " ", ";", ";;", "\"t\"", "%", "_x", "*.", ".", ","];

fn gen_code(r: &mut Rng) -> String {
    match r.below(8) {
        0 => String::new(),
        1..=4 => (*r.pick(PIECES)).to_owned(),
        _ => {
            let n = 1 + r.below(3);
            let mut s = String::new();
            for _ in 0..n {
                s.push_str(r.pick(PIECES));
                s.push_str(r.pick(SEPS));
            }
            s
        }
    }
}

fn gen_num(r: &mut Rng) -> f64 {
    const EDGE: &[f64] = &[
        0.0,
        -0.0,
        1.0,
        -1.0,
        0.5,
        2.5,
        -2.5,
        0.005,
        0.015,
        1e-7,
        1e-300,
        5e-324,
        -5e-324,
        2.2250738585072014e-308,
        1e15,
        1e16,
        123_456_789.123_456_79,
        1e21,
        -1e21,
        1.7976931348623157e308,
        -1.7976931348623157e308,
        45_678.5,
        60.0,
        61.0,
        0.999_999_999,
        2_958_465.0,
        2_958_466.0,
        9_007_199_254_740_993.0,
        1.0 / 3.0,
        2.0 / 3.0,
        0.1,
        0.7,
        99.995,
        f64::INFINITY,
        f64::NEG_INFINITY,
        f64::NAN,
    ];
    match r.below(6) {
        0 => *r.pick(EDGE),
        1 => f64::from(r.next() % 100_000) / 7.0 * if r.below(3) == 0 { -1.0 } else { 1.0 },
        2 => f64::from(r.next()) * if r.below(2) == 0 { -1.0 } else { 1.0 },
        3 => f64::from_bits(u64::from(r.next()) << 32 | u64::from(r.next())),
        4 => uo_jsnum::math::floor(r.unit() * 3e6) + r.unit(),
        _ => (r.unit() - 0.5) * uo_jsnum::math::pow(10.0, r.below(40) as f64 - 20.0),
    }
}

fn gen_text(r: &mut Rng) -> Vec<u16> {
    let pool: &[&[u16]] = &[&[], &[0x61, 0x62], &[0xd83d, 0xde00], &[0xd800], &[0x20, 0xe7, 0xe3, 0x6f], &[0x31, 0x2c, 0x35]];
    r.pick(pool).to_vec()
}

fn same_parts(a: &FormatParts, b: &FormatParts) -> bool {
    a.overflow == b.overflow
        && a.color == b.color
        && a.parts.len() == b.parts.len()
        && a.parts.iter().zip(&b.parts).all(|(x, y)| match (x, y) {
            (crate::FmtPart::General(p), crate::FmtPart::General(q)) => p.to_bits() == q.to_bits(),
            _ => x == y,
        })
}

/// A number whose exponent may be 99 or −99: the reference is from before the rule that it takes the room of three digits
/// (`general_with_an_exponent_of_99`).
fn far(x: f64) -> bool {
    let a = x.abs();
    (1e98..1e101).contains(&a) || (1e-101..1e-97).contains(&a)
}

/// Excel 365: `TEXT(x;"Geral")`, 11 characters, and a column of 8.
#[test]
fn general_with_an_exponent_of_99() {
    let pt = pt_br();
    for (x, budget, want) in [
        (7.285_972_090_643e98, 11, "7,28597E+98"),
        (7.285_972_090_643e99, 11, "7,286E+99"),
        (7.285_972_090_643e-99, 11, "7,286E-99"),
        (7.285_972_090_643e-100, 11, "7,286E-100"),
        (9.999_999_96e-99, 11, "1E-98"),
        (9.8e-99, 8, "9,8E-99"),
        (9.8e-99, 7, "1E-98"),
        (9.96e-99, 8, "1E-98"),
        (3.36e99, 7, "3E+99"),
    ] {
        assert_eq!(crate::format_general(x, pt, budget), want, "{x:e} {budget}");
    }
}

#[test]
fn into_paths_equal_the_reference_engine() {
    let locs = [english(), odd(), empty_names(), pt_br().clone()];
    let mut r = Rng(0x5b5b_1234);
    let mut buf = FormatBuf::new();
    let mut buf2 = FormatBuf::new();
    let mut out: Vec<u16> = Vec::new();
    let cases = if cfg!(debug_assertions) { 60_000 } else { 400_000 };
    for case in 0..cases {
        let code_s = gen_code(&mut r);
        let code: Vec<u16> = code_s.encode_utf16().collect();
        let code_opt = if code.is_empty() && r.below(2) == 0 { None } else { Some(code.as_slice()) };
        let text = gen_text(&mut r);
        let v = if r.below(6) == 0 { Value::Str(&text) } else { Value::Num(gen_num(&mut r)) };
        let locale = match r.below(5) {
            0 => None,
            k => Some(&locs[k - 1]),
        };
        let widths = [None, Some(12.0), Some(0.0), Some(3.7), Some(f64::NAN), Some(40.0)];
        let opts = FormatOptions { locale, col_width_chars: *r.pick(&widths), date1904: r.below(5) == 0, show_zeros: r.below(4) != 0 };
        // the reference is from before the rule that a subnormal number shows as 0
        let vr = if let Value::Num(x) = v { Value::Num(crate::shown(x)) } else { v };
        if matches!(v, Value::Num(x) if far(x)) {
            continue;
        }
        let want = reference::format_value_parts(vr, code_opt, &opts);
        // fresh-buffer wrapper, reused buffer, pre-parsed code
        let got = crate::format_value_parts(v, code_opt, &opts);
        assert!(same_parts(&want, &got), "case {case}: {code_s:?} {v:?}\nwant {want:?}\n got {got:?}");
        format_value_parts_into(v, code_opt, &opts, &mut buf);
        assert!(same_parts(&want, &buf.to_parts()), "case {case} (into): {code_s:?} {v:?}");
        let fmt = Format::parse(code_opt);
        format_value_parts_with(v, &fmt, &opts, &mut buf2);
        assert!(same_parts(&want, &buf2.to_parts()), "case {case} (with): {code_s:?} {v:?}");
        // text: appended after whatever `out` holds
        let want_t = reference::format_value(vr, code_opt, &opts);
        out.clear();
        out.resize(case % 7, 0x7a);
        let pre = out.len();
        format_value_into(v, code_opt, &opts, &mut buf, &mut out);
        assert_eq!(&out[pre..], want_t.text.as_slice(), "case {case} (text): {code_s:?} {v:?}");
        assert!(out[..pre].iter().all(|&u| u == 0x7a));
        assert_eq!(buf.color(), want_t.color.as_deref());
        out.clear();
        format_value_with(v, &fmt, &opts, &mut buf2, &mut out);
        assert_eq!(out, want_t.text, "case {case} (text with): {code_s:?} {v:?}");
        assert_eq!(crate::format_value(v, code_opt, &opts), want_t);
    }
}

#[test]
fn general_and_digits_into_equal_the_reference() {
    let locs = [english(), odd(), empty_names(), pt_br().clone()];
    let mut r = Rng(0x0dd1_9e75);
    let mut buf = FormatBuf::new();
    let mut s = String::new();
    let (mut int, mut frac) = (Vec::new(), Vec::new());
    let cases = if cfg!(debug_assertions) { 40_000 } else { 300_000 };
    for case in 0..cases {
        let x = gen_num(&mut r);
        let loc = r.pick(&locs);
        let budget = *r.pick(&[-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 20, 400, i32::MAX, i32::MIN]);
        s.truncate(case % 3);
        let pre = s.len();
        format_general_into(x, loc, budget, &mut buf, &mut s);
        if !far(x) {
            assert_eq!(&s[pre..], reference::digits::format_general(crate::shown(x), loc, budget), "case {case}: {x:e} {budget}");
            assert_eq!(crate::format_general(x, loc, budget), reference::digits::format_general(crate::shown(x), loc, budget));
        }
        let nf = r.below(40);
        decimal_digits_into(x, nf, &mut int, &mut frac);
        let (wi, wf) = reference::digits::decimal_digits(x, nf);
        assert_eq!((int.as_slice(), frac.as_slice()), (wi.as_bytes(), wf.as_bytes()), "case {case}: {x:e} {nf}");
        assert_eq!(crate::decimal_digits(x, nf), (wi, wf));
    }
}

/// Once warm, a formatted number, date, percent, scientific, fraction and text allocate nothing.
#[test]
fn warm_buffers_do_not_allocate() {
    let codes =
        ["#,##0.00", "0.0%", "dd/mm/yyyy hh:mm:ss", "[h]:mm:ss.00", "0.00E+00", "# ??/??", "[Red]0.00;[Blue]-0.00", "@\" x\"", "0*."];
    let en = english();
    let opts = FormatOptions { locale: Some(&en), ..FormatOptions::default() };
    let values = [1234.5678, -0.25, 45_678.512_3, 1e-9, 3.75, 0.0];
    let fmts: Vec<(Vec<u16>, Format)> = codes
        .iter()
        .map(|c| {
            let u: Vec<u16> = c.encode_utf16().collect();
            let f = Format::parse(Some(&u));
            (u, f)
        })
        .collect();
    let mut buf = FormatBuf::new();
    let mut out = Vec::new();
    let mut gtext = String::new();
    let run = |buf: &mut FormatBuf, out: &mut Vec<u16>, gtext: &mut String| {
        for (u, f) in &fmts {
            for &v in &values {
                out.clear();
                format_value_with(Value::Num(v), f, &opts, buf, out);
                format_value_parts_into(Value::Num(v), Some(u), &opts, buf);
                format_value_parts_with(Value::Str(&[0x61]), f, &opts, buf);
                gtext.clear();
                format_general_into(v, &en, 11, buf, gtext);
            }
        }
    };
    run(&mut buf, &mut out, &mut gtext);
    let ((), used) = uo_alloc::measure(|| run(&mut buf, &mut out, &mut gtext));
    assert_eq!(used.allocated, 0, "a warm pass allocated {} bytes", used.allocated);
}
