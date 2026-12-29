//! The numeric functions behind the distributions against exact values (record `uo-calc.md`, "Origin of the numeric functions").
//! `tools/numerics.py` computes the table with 60 digits, on arguments that cross each limit between the forms of a function by one unit of
//! the last place; `UO_NUMERICS_ERRORS=1` prints the largest and the mean error of each function. Excel's own digits are compared by the conformance corpus.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

mod support;

use std::collections::BTreeMap;

use uo_calc::{special, xlnum};

struct Row {
    function: String,
    args: Vec<f64>,
    exact: Vec<f64>,
    tolerance: f64,
}

fn number(t: &str) -> f64 {
    uo_jsnum::parse::to_number(t)
}

fn table() -> Vec<Row> {
    let row = |l: &str| {
        let cells: Vec<&str> = l.split('\t').collect();
        let (function, args, values) = (cells[0].to_owned(), cells[1], &cells[2..cells.len() - 1]);
        Row {
            function,
            args: args.split(' ').map(number).collect(),
            exact: values.iter().map(|v| number(v)).collect(),
            tolerance: number(cells[cells.len() - 1]),
        }
    };
    support::gunzip(&support::captures_dir().join("numerics.tsv.gz")).lines().filter(|l| !l.starts_with('#')).map(row).collect()
}

/// The values of the table that a public function gives (the hypergeometric distribution is tested through its worksheet function).
fn values(r: &Row) -> Vec<f64> {
    let a = &r.args;
    let pair = |(p, q): (f64, f64)| vec![p, q];
    match r.function.as_str() {
        "erf" => vec![special::erf(a[0])],
        "erfc" => vec![special::erfc(a[0])],
        "erf_xl" => vec![special::erf_xl(a[0])],
        "erfc_xl" => vec![special::erfc_xl(a[0])],
        "qnorm" => vec![special::qnorm(a[0])],
        "gamma_inc" => pair(xlnum::gamma_inc(a[0], a[1])),
        "beta_inc" => pair(xlnum::beta_inc(a[0], a[1], a[2])),
        "hypergeometric" => vec![hypergeometric(a, false), hypergeometric(a, true)],
        f => panic!("{f}"),
    }
}

fn hypergeometric(a: &[f64], cumulative: bool) -> f64 {
    worksheet(&format!("HYPGEOM.DIST({},{},{},{},{})", a[0], a[1], a[2], a[3], if cumulative { "TRUE" } else { "FALSE" }))
}

/// The number that a formula gives.
fn worksheet(f: &str) -> f64 {
    let json = format!(r#"{{"id":"x","fn":"X","args":[],"f":"={f}","at":"Z100"}}"#);
    let got = support::fnmock::run_formula(&support::parse(&json), uo_calc::ValueLocale::en_us()).unwrap();
    f64::from_bits(u64::from_str_radix(got.strip_prefix('n').unwrap_or_else(|| panic!("{f}: {got}")), 16).unwrap())
}

/// Under the normal numbers any value under them will do.
fn error(got: f64, want: f64) -> f64 {
    if got == want || (want.abs() < f64::MIN_POSITIVE && got.abs() < f64::MIN_POSITIVE && got * want >= 0.0) {
        return 0.0;
    }
    (got - want).abs() / want.abs()
}

#[test]
fn exact_values() {
    let rows = table();
    let mut bad = Vec::new();
    let mut errors: BTreeMap<&str, (f64, f64, u32)> = BTreeMap::new();
    for r in &rows {
        let got = values(r);
        let tails = matches!(r.function.as_str(), "gamma_inc" | "beta_inc");
        // of two tails the tolerance is of the smaller one, and together they are 1
        let off = if tails {
            let small = usize::from(r.exact[1] < r.exact[0]);
            if (got[0] + got[1] - 1.0).abs() > 4.5e-16 { f64::INFINITY } else { error(got[small], r.exact[small]) }
        } else {
            got.iter().zip(&r.exact).map(|(g, w)| error(*g, *w)).fold(0.0, uo_jsnum::math::max)
        };
        let ok = off <= r.tolerance;
        if !ok {
            bad.push(format!("{}{:?}: {got:?} for {:?}, off by {off:e}", r.function, r.args, r.exact));
        }
        // (a tolerance over 1 is for a tail that is lost in the rounding of 1)
        let e = errors.entry(r.function.as_str()).or_default();
        let off = if r.tolerance < 1.0 { off } else { 0.0 };
        *e = (uo_jsnum::math::max(e.0, off), e.1 + off, e.2 + 1);
    }
    if std::env::var_os("UO_NUMERICS_ERRORS").is_some() {
        for (f, (largest, sum, n)) in &errors {
            eprintln!("{f}: {n} rows, largest error {largest:.2e}, mean {:.2e}", sum / f64::from(*n));
        }
    }
    assert!(rows.len() > 10_000 && errors.len() == 8, "{} rows of {} functions", rows.len(), errors.len());
    assert!(bad.is_empty(), "{} of {} rows:\n{}", bad.len(), rows.len(), bad.join("\n"));
}

/// BETA.INV where the root is so near 0 that a search from 0 to 1 does not arrive, and with parameters whose square is not finite. The
/// roots have closed forms: of a = 1 and b = 1, of a = 2 and a large b (`(1 + z)·e^−z = 1/2` for `z = b·x`), and of an x so small that
/// `I = x^a/(a·B(a, b))`. Those with a very small probability were computed with 60 digits.
#[test]
fn inverse_beta_far_out() {
    let half_of_two = 1.678_346_990_016_660_5;
    for (f, want) in [
        ("BETA.INV(0.5,1,1E+200)", core::f64::consts::LN_2 * 1e-200),
        ("BETA.INV(0.5,2,1E+152)", half_of_two * 1e-152),
        ("BETA.INV(0.5,2,1E+200)", half_of_two * 1e-200),
        ("BETA.INV(0.5,2,1E+300)", half_of_two * 1e-300),
        // 2^−1000
        ("BETA.INV(0.5,0.001,1)", 9.332_636_185_032_189e-302),
        // (1E−200·1.5·B(1.5, 5))^(2/3)
        ("BETA.INV(1E-200,1.5,5)", 1.070_907_574_374_499_8e-134),
        ("BETA.INV(1E-160,2,5)", 2.581_988_897_471_611_5e-81),
        ("BETA.INV(1E-170,2,5)", 2.581_988_897_471_611_4e-86),
        ("BETA.INV(1E-190,2,5)", 2.581_988_897_471_611e-96),
        ("BETA.INV(1E-145,1.5,5)", 4.970_712_639_048_025e-98),
        ("BETA.INV(1E-200,2.5,5)", 2.830_491_499_664_572_6e-81),
        ("BETA.INV(1E-150,5,1E+60)", 2.605_171_084_697_352e-90),
        ("BETA.INV(1E-256,4,1E+30)", 2.213_363_839_400_643e-94),
        // under the doubles
        ("BETA.INV(0.5,1E-305,1E+20)", 0.0),
        ("BETA.INV(0.5,1E-300,1E+300)", 0.0),
        ("BETA.INV(0.5,1E+200,2)", 1.0),
        ("BETA.INV(0.5,1E+300,1.000001)", 1.0),
        ("BETA.INV(0.5,1E+300,1E-300)", 1.0),
        ("BETA.INV(0.5,1E+200,3E+200)", 0.25),
    ] {
        let got = worksheet(f);
        assert!((got - want).abs() <= 2e-13 * want, "{f}: {got:e} for {want:e}");
    }
}

/// No gap between the two searches of BETA.INV: roots from 1E−15 down to the end of the doubles, for probabilities down to 1E−300. With b = 5,
/// `a·B(a, b)` is `4!/((a+1)(a+2)(a+3)(a+4))`.
#[test]
fn inverse_beta_of_small_probabilities() {
    let mut roots = 0;
    for a in [1.2, 1.5, 2.0, 2.5, 3.5, 5.0, 12.0] {
        let share = 24.0 / ((a + 1.0) * (a + 2.0) * (a + 3.0) * (a + 4.0));
        for power in (20..=300).step_by(4) {
            let p = number(&format!("1E-{power}"));
            let want = uo_jsnum::math::pow(p * share, 1.0 / a);
            if want < 1e-15 {
                let got = worksheet(&format!("BETA.INV(1E-{power},{a},5)"));
                assert!((got - want).abs() <= 3e-13 * want, "BETA.INV(1E-{power},{a},5): {got:e} for {want:e}");
                roots += 1;
            }
        }
    }
    assert!(roots > 400, "{roots}");
}

/// Any argument: an answer inside [0, 1] or NaN, soon.
#[test]
fn any_argument_ends() {
    const ANY: [f64; 30] = [
        0.0,
        -0.0,
        5e-324,
        2.3e-308,
        1e-300,
        1e-17,
        1e-5,
        0.1,
        0.3,
        0.5,
        0.7,
        0.999,
        1.0,
        1.1,
        1.5,
        2.0,
        3.7,
        20.0,
        31.0,
        40.0,
        1000.5,
        1e5,
        1e9,
        5e9,
        1e15,
        1e17,
        1e300,
        -1.0,
        f64::INFINITY,
        f64::NAN,
    ];
    let inside = |(p, q): (f64, f64)| [p, q].iter().all(|v| v.is_nan() || (0.0..=1.0).contains(v));
    for x in ANY {
        let _ = (special::erf(x), special::erfc(x), special::erf_xl(x), special::erfc_xl(x), special::qnorm(x));
        for a in ANY {
            let t = std::time::Instant::now();
            let v = xlnum::gamma_inc(a, x);
            // NaN when `a` is not over 0
            let domain = a > 0.0;
            assert!(!domain || inside(v), "gamma_inc({a:e}, {x:e}) = {v:?}");
            for b in ANY {
                let v = xlnum::beta_inc(x, a, b);
                // (under 1E-300 the reciprocal of a parameter is not finite)
                let domain = a >= 1e-300 && b >= 1e-300;
                assert!(!domain || inside(v), "beta_inc({x:e}, {a:e}, {b:e}) = {v:?}");
            }
            assert!(t.elapsed().as_millis() < 1500, "{x:e} {a:e}: {:?}", t.elapsed());
        }
    }
}
