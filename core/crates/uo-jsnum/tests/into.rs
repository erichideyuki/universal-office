//! Stage 5b (record `uo-calc.md` "Stage 5b"): the buffer forms of the number → text functions equal the allocating
//! ones, and `precision_digits` gives the digits `toPrecision`/`toExponential` print.
#![allow(clippy::unwrap_used, clippy::cast_possible_truncation, clippy::cast_sign_loss)]

use uo_jsnum::format::{
    precision_digits, to_exponential, to_exponential_into, to_js_string, to_js_string_into, to_precision, to_precision_into, with_js_str,
};

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x
    }
}

fn values() -> Vec<f64> {
    let mut v = vec![
        0.0,
        -0.0,
        1.0,
        -1.0,
        0.5,
        5e-324,
        -5e-324,
        2.2250738585072014e-308,
        1e21,
        1e-7,
        123.456,
        1.7976931348623157e308,
        f64::NAN,
        f64::INFINITY,
        f64::NEG_INFINITY,
        9_007_199_254_740_993.0,
        0.1 + 0.2,
    ];
    let mut r = Rng(0x5b5b_0001_2345_6789);
    for i in 0..20_000 {
        let x = match i % 3 {
            0 => f64::from_bits(r.next()),
            1 => (r.next() % 1_000_000) as f64 / 7.0,
            _ => (r.next() as f64) * 1e-12,
        };
        v.push(x);
    }
    v
}

#[test]
fn into_forms_equal_the_allocating_forms() {
    let mut s = String::new();
    for x in values() {
        s.clear();
        s.push('#');
        to_js_string_into(x, &mut s);
        assert_eq!(&s[1..], to_js_string(x));
        assert_eq!(with_js_str(x, str::to_owned), to_js_string(x));
        for p in [0u32, 1, 2, 15, 21, 100, 101] {
            s.clear();
            let r = to_precision_into(x, p, &mut s);
            match to_precision(x, p) {
                Ok(t) => assert_eq!((r, s.as_str()), (Ok(()), t.as_str()), "{x:e} toPrecision({p})"),
                Err(e) => assert_eq!((r, s.as_str()), (Err(e), "")),
            }
            s.clear();
            let r = to_exponential_into(x, p, &mut s);
            match to_exponential(x, p) {
                Ok(t) => assert_eq!((r, s.as_str()), (Ok(()), t.as_str()), "{x:e} toExponential({p})"),
                Err(e) => assert_eq!((r, s.as_str()), (Err(e), "")),
            }
        }
    }
}

#[test]
fn precision_digits_are_the_printed_digits() {
    let mut d = [0u8; 100];
    for x in values() {
        for p in [1u32, 2, 6, 15, 17, 21, 100] {
            let got = precision_digits(x, p, &mut d);
            if !x.is_finite() {
                assert_eq!(got, None);
                continue;
            }
            // toExponential(p - 1) of |x| = "d.ddd…e±n": its digits and n + 1
            let t = to_exponential(x.abs(), p - 1).unwrap();
            let (m, e) = t.split_once('e').unwrap();
            let digits: Vec<u8> = m.bytes().filter(|&b| b != b'.').collect();
            let point = e.parse::<i32>().unwrap() + 1;
            let n = p as usize;
            if x == 0.0 {
                // DoubleToAscii gives "0" at point 1; toExponential prints 0e+0
                assert_eq!(got, Some(1));
                assert!(d[..n].iter().all(|&b| b == b'0'));
                continue;
            }
            assert_eq!(got, Some(point), "{x:e} p={p}");
            assert_eq!(&d[..n], digits.as_slice(), "{x:e} p={p}");
        }
    }
    assert_eq!(precision_digits(1.0, 0, &mut d), None);
    assert_eq!(precision_digits(1.0, 101, &mut d), None);
}
