// The coefficients `TEMME`, their degrees and the sum in `near_shape` are ported from Boost.Math 1.86.0,
// include/boost/math/special_functions/detail/igamma_large.hpp, `igamma_temme_large` for 53 bits:
// https://raw.githubusercontent.com/boostorg/math/boost-1.86.0/include/boost/math/special_functions/detail/igamma_large.hpp
//
//  Copyright John Maddock 2006.
//  Use, modification and distribution are subject to the
//  Boost Software License, Version 1.0. (See accompanying file
//  LICENSE_1_0.txt or copy at http://www.boost.org/LICENSE_1_0.txt)

//! The regularized incomplete gamma function: P(a, x), the distribution of a gamma variable of shape `a`, and Q = 1 − P.
//!
//! Each form gives the tail that is small where the form is used, and the other tail is its complement. The formulas are those of the
//! DLMF, chapter 8 (<https://dlmf.nist.gov/8>); which one is used where was chosen by the digits of Excel's answers.

use uo_jsnum::conv::js_index;
use uo_jsnum::math::{abs, floor, max, min, sqrt};

use crate::horner::horner;
use crate::libm::{cr_log, xl_exp};
use crate::special::{erf_xl, erfc_xl, lgamma, lgamma2p};
use crate::xlnum::{expm1, log1p, poisson_density};

const TWO_PI: f64 = 2.0 * core::f64::consts::PI;

/// Over this shape, and far from it, the smaller tail is under the subnormals.
const LARGE_SHAPE: f64 = 1e5;

/// A term under this part of its sum no longer changes it.
const NEGLIGIBLE: f64 = 1e-17;

/// More steps than any sum or fraction here takes (under 100, the most where the shape is under 1 and x just over 1).
const MAX_STEPS: u32 = 1000;

/// `1/k!`, k = 0 to 18. The factorials are exact, so each quotient is rounded once.
const INVERSE_FACTORIAL: [f64; 19] = {
    let mut t = [1.0; 19];
    let (mut k, mut factorial) = (1, 1.0);
    while k < t.len() {
        factorial *= k as f64;
        t[k] = 1.0 / factorial;
        k += 1;
    }
    t
};

/// `Cₖ(η)` of Temme's expansion, one row for each k, lowest power of η first; the shortest digits that give Boost's doubles.
const TEMME: [&[f64]; 10] = [
    &[
        -0.333_333_333_333_333_3,
        0.083_333_333_333_333_33,
        -0.014_814_814_814_814_815,
        0.001_157_407_407_407_407_3,
        0.000_352_733_686_067_019_4,
        -0.000_178_755_144_032_921_8,
        3.919_263_178_522_438e-5,
        -2.185_448_510_679_992_4e-6,
        -1.854_062_210_715_16e-6,
        8.296_711_340_953_087e-7,
        -1.766_595_273_682_607_8e-7,
        6.707_853_543_401_498e-9,
        1.026_180_978_424_030_9e-8,
        -4.382_036_018_453_353e-9,
        9.147_699_582_236_79e-10,
    ],
    &[
        -0.001_851_851_851_851_852,
        -0.003_472_222_222_222_222,
        0.002_645_502_645_502_645_4,
        -0.000_990_226_337_448_559_6,
        0.000_205_761_316_872_427_98,
        -4.018_775_720_164_609e-7,
        -1.809_855_033_448_997_7e-5,
        7.649_160_916_081_11e-6,
        -1.612_090_089_456_344_6e-6,
        4.647_127_802_807_434e-9,
        1.378_633_446_915_721e-7,
        -5.752_545_603_517_705e-8,
        1.195_162_859_977_814_8e-8,
    ],
    &[
        0.004_133_597_883_597_883,
        -0.002_681_327_160_493_827_3,
        0.000_771_604_938_271_604_9,
        2.009_387_860_082_304_7e-6,
        -0.000_107_366_532_263_651_61,
        5.292_344_882_912_012_5e-5,
        -1.276_063_518_861_872_8e-5,
        3.423_578_734_096_138e-8,
        1.372_195_730_906_293_2e-6,
        -6.298_992_138_380_055e-7,
        1.428_061_420_606_424_2e-7,
    ],
    &[
        0.000_649_434_156_378_600_8,
        0.000_229_472_093_621_399_17,
        -0.000_469_189_494_395_255_7,
        0.000_267_720_632_062_838_85,
        -7.561_801_671_883_977e-5,
        -2.396_505_113_867_297e-7,
        1.108_265_411_534_730_2e-5,
        -5.674_952_826_991_596_5e-6,
        1.423_090_073_243_588_3e-6,
    ],
    &[
        -0.000_861_888_290_916_711_7,
        0.000_784_039_221_720_066_6,
        -0.000_299_072_480_303_190_2,
        -1.463_845_257_884_341_8e-6,
        6.641_498_215_465_122e-5,
        -3.968_365_047_179_435e-5,
        1.137_572_697_067_841_9e-5,
    ],
    &[
        -0.000_336_798_553_366_358_13,
        -6.972_813_758_365_858e-5,
        0.000_277_275_324_495_939_2,
        -0.000_199_325_705_161_888_47,
        6.797_780_477_937_208e-5,
        1.419_062_920_643_967e-7,
        -1.359_404_818_976_869_3e-5,
        8.018_470_256_334_202e-6,
        -2.291_481_176_508_095e-6,
    ],
    &[
        0.000_531_307_936_463_992_2,
        -0.000_592_166_437_353_693_9,
        0.000_270_878_209_671_804_5,
        7.902_353_232_660_328e-7,
        -8.153_969_367_561_969e-5,
        5.611_682_753_106_25e-5,
        -1.832_911_658_284_337_5e-5,
    ],
    &[
        0.000_344_367_606_892_377_65,
        5.171_790_908_260_592e-5,
        -0.000_334_931_610_811_422_34,
        0.000_281_269_515_476_323_7,
        -0.000_109_765_822_446_847_31,
    ],
    &[-0.000_652_623_918_595_309_4, 0.000_839_498_720_672_087_3, -0.000_438_297_098_541_721],
    &[-0.000_596_761_290_192_746_3],
];

/// `(P(a, x), Q(a, x))`, a > 0. For x ≤ 0 or NaN it is (0, 1).
#[must_use]
pub fn gamma_inc(a: f64, x: f64) -> (f64, f64) {
    if x.is_nan() || x <= 0.0 {
        return (0.0, 1.0);
    }
    if x == f64::INFINITY {
        return (1.0, 0.0);
    }
    if a.is_nan() || a <= 0.0 {
        return (f64::NAN, f64::NAN);
    }
    if a == 1.0 {
        return (-expm1(-x), xl_exp(-x));
    }
    if a == 0.5 {
        let root = sqrt(x);
        return (erf_xl(root), erfc_xl(root));
    }
    if a < 1.0 {
        return if x <= 1.0 { small_shape(a, x) } else { from_upper(a * poisson_density(a, x) * upper_fraction(a, x)) };
    }
    if a > 30.0 && x > 0.6 * a && x < 1.5 * a {
        return near_shape(a, x);
    }
    if a > LARGE_SHAPE {
        return if x < a { (0.0, 1.0) } else { (1.0, 0.0) };
    }
    if x <= a { from_lower(poisson_density(a, x) * lower_series(a, x)) } else { from_upper(upper_over_shape(a, x)) }
}

/// Both tails from P; the rounding of its factors may not take it out of [0, 1].
fn from_lower(p: f64) -> (f64, f64) {
    let p = max(0.0, min(p, 1.0));
    (p, 1.0 - p)
}

/// Both tails from Q.
fn from_upper(q: f64) -> (f64, f64) {
    let (q, p) = from_lower(q);
    (p, q)
}

/// `1 + x/(a+1) + x²/((a+1)(a+2)) + …` (DLMF 8.7.1), 0 < x ≤ a.
fn lower_series(a: f64, x: f64) -> f64 {
    let (mut term, mut sum) = (1.0, 1.0);
    for n in 1..=MAX_STEPS {
        term *= x / (a + f64::from(n));
        sum += term;
        if term <= NEGLIGIBLE * sum {
            break;
        }
    }
    sum
}

/// Q for a > 1 and x > a.
fn upper_over_shape(a: f64, x: f64) -> f64 {
    if x < 31.0
        && let Some(terms) = js_index(a, INVERSE_FACTORIAL.len() + 1)
    {
        return xl_exp(-x) * horner(x, &INVERSE_FACTORIAL[..terms]);
    }
    let d = poisson_density(a, x);
    if a == floor(a) { d * (a / x) * upper_sum(a, x) } else { a * d * upper_fraction(a, x) }
}

/// `1 + (a−1)/x + (a−1)(a−2)/x² + …` (DLMF 8.8.6 used downwards), whole a < x: a sum of positive terms that ends.
fn upper_sum(a: f64, x: f64) -> f64 {
    let (mut term, mut sum) = (1.0, 1.0);
    for n in 1..=MAX_STEPS {
        term *= (a - f64::from(n)) / x;
        sum += term;
        if term <= NEGLIGIBLE * sum {
            break;
        }
    }
    sum
}

/// `1/(x+1−a − 1(1−a)/(x+3−a − 2(2−a)/(x+5−a − …)))` (the even part of DLMF 8.9.2), x > a or x > 1, by Lentz's method.
///
/// Neither quotient can meet a zero: the first denominator is at least 1, and if the one of step n−1 is at least n, the one of step n
/// is at least `x + 2n + 1 − a − (n − a) = x + n + 1` for n > a, and `x + 2n + 1 − a` for n ≤ a.
fn upper_fraction(a: f64, x: f64) -> f64 {
    let first = x + 1.0 - a;
    let (mut above, mut below) = (f64::INFINITY, 1.0 / first);
    let mut value = below;
    for n in 1..=MAX_STEPS {
        let n = f64::from(n);
        let numerator = n * (a - n);
        let denominator = first + 2.0 * n;
        above = denominator + numerator / above;
        below = 1.0 / (denominator + numerator * below);
        let factor = above * below;
        value *= factor;
        if abs(factor - 1.0) <= f64::EPSILON {
            break;
        }
    }
    value
}

/// Both tails for a < 1 and x ≤ 1. With `x^a/Γ(1+a) = e^E` and P = `e^E·(1 + u)`, Q is formed without taking P from 1, since
/// it is of the size of a when a is small.
fn small_shape(a: f64, x: f64) -> (f64, f64) {
    let ln_gamma = if a < 0.5 { lgamma2p(a) - log1p(a) } else { lgamma(1.0 + a) };
    let e = a * cr_log(x) - ln_gamma;
    let u = a * alternating_sum(a, x);
    let q = small_shape_upper(e, u);
    if q < 0.5 { from_upper(q) } else { from_lower(xl_exp(e) * (1.0 + u)) }
}

/// `Q = 1 − e^E·(1 + u)`, with the digits of a Q near 0.
///
/// `P = e^(E + ln(1+u))`, so `Q = −expm1(ln P)`. The one subtraction is in the exponent, between two numbers of the size of a, and not of a
/// number near 1 from 1.
fn small_shape_upper(e: f64, u: f64) -> f64 {
    -expm1(e + log1p(u))
}

/// The sum of `(−x)^n/(n!·(a+n))` over n ≥ 1, 0 < x ≤ 1: the second series of DLMF 8.7.1 without its first term, 1/a.
///
/// From the term of n to the next one the quotient is `−x/(n+1) · (a+n)/(a+n+1)`: both factors are at most 1 in size, so the terms fall.
fn alternating_sum(a: f64, x: f64) -> f64 {
    let mut term = -x / (a + 1.0);
    let mut sum = term;
    for n in 1..=MAX_STEPS {
        let n = f64::from(n);
        term *= -x / (n + 1.0) * ((a + n) / (a + n + 1.0));
        let next = sum + term;
        if next == sum {
            break;
        }
        sum = next;
    }
    sum
}

/// Temme's uniform expansion (DLMF 8.12), a > 30 and x near a.
fn near_shape(a: f64, x: f64) -> (f64, f64) {
    let d = shape_deviance(a, x);
    let below = x < a;
    let distance = sqrt(2.0 * d / a);
    let eta = if below { -distance } else { distance };
    let mut by_order = [0.0; TEMME.len()];
    for (value, row) in by_order.iter_mut().zip(TEMME) {
        *value = horner(eta, row);
    }
    let correction = xl_exp(-d) / sqrt(TWO_PI * a) * horner(1.0 / a, &by_order);
    let half = 0.5 * erfc_xl(sqrt(d));
    if below { from_lower(half - correction) } else { from_upper(half + correction) }
}

/// `a·ln(a/x) + x − a` for 0.6a < x < 1.5a, as `(a−x)·v + 2a·(v³/3 + v⁵/5 + …)`, v = (a−x)/(a+x): all terms are positive and a−x is
/// exact. `xlnum::deviance` is the same quantity, but its rounding error grows with the arguments: from a shape of some 250 on it
/// was over the tolerance in places, and under that both give the same digits of Excel.
fn shape_deviance(a: f64, x: f64) -> f64 {
    let v = 0.5 * (a - x) / (0.5 * a + 0.5 * x);
    let z = v * v;
    // |v| ≤ 1/4, so the terms left out are under 1E−20 of the first
    let mut s = 0.0;
    for k in (1..=16).rev() {
        s = (s + 1.0 / f64::from(2 * k + 1)) * z;
    }
    (a - x) * v + 2.0 * (a * v * s)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::xlnum::deviance;

    fn near(got: f64, want: f64, tolerance: f64, what: &str) {
        assert!(abs(got - want) <= tolerance * abs(want), "{what}: {got:e} for {want:e}");
    }

    #[test]
    fn closed_forms() {
        for x in [1e-300, 1e-9, 0.25, 1.0, 1.7, 3.0, 12.0, 30.5, 31.0, 80.0, 700.0] {
            let e = xl_exp(-x);
            // of shape 1 to 4, by hand; the exponent rounds too
            let off = 3e-15 + 7e-16 * x;
            near(gamma_inc(1.0, x).1, e, 1e-15, "1");
            near(gamma_inc(2.0, x).1, e * (1.0 + x), off, "2");
            near(gamma_inc(3.0, x).1, e * (1.0 + x + x * x / 2.0), off, "3");
            near(gamma_inc(4.0, x).1, e * (1.0 + x + x * x / 2.0 + x * x * x / 6.0), off, "4");
            // of shape 1/2, and 3/2 by one step of the recurrence
            let root = sqrt(x);
            assert_eq!(gamma_inc(0.5, x), (erf_xl(root), erfc_xl(root)));
            let step = 2.0 * root * e / sqrt(core::f64::consts::PI);
            near(gamma_inc(1.5, x).1, erfc_xl(root) + step, 2.0 * off, "3/2");
        }
    }

    /// `P(a, x) = P(a+1, x) + d(a, x)`, across all the forms.
    #[test]
    fn recurrence() {
        for a in [1e-8, 0.01, 0.3, 0.49, 0.51, 0.8, 0.999, 1.5, 4.0, 6.3, 18.0, 19.0, 19.7, 29.5, 30.0, 30.5, 77.0, 640.3] {
            for ratio in [0.01, 0.3, 0.59, 0.61, 0.9, 0.999, 1.0, 1.001, 1.2, 1.49, 1.51, 2.0, 5.0] {
                let x = if a < 1.0 { ratio } else { a * ratio };
                let (low, high) = (gamma_inc(a, x), gamma_inc(a + 1.0, x));
                let d = poisson_density(a, x);
                let what = format!("{a} {x}");
                if low.0 < low.1 {
                    near(high.0 + d, low.0, 1e-13, &what);
                } else {
                    near(low.1 + d, high.1, 1e-13, &what);
                }
            }
        }
    }

    /// Where two forms meet, each is asked for the same point.
    #[test]
    fn forms_agree() {
        // P's series and Q's fraction add up to 1
        for (a, x) in [(1.2, 1.3), (2.5, 2.5), (7.3, 9.0), (19.5, 19.6), (29.9, 31.0)] {
            let d = poisson_density(a, x);
            near(d * lower_series(a, x) + a * d * upper_fraction(a, x), 1.0, 4e-15, "series and fraction");
        }
        // under a shape of 1, on both sides of x = 1
        for a in [1e-6, 0.2, 0.4999, 0.5, 0.7, 0.9999] {
            for x in [0.9, 1.0, 1.3] {
                near(small_shape(a, x).1, a * poisson_density(a, x) * upper_fraction(a, x), 1e-14, "small shape");
            }
        }
        // the sums and the fraction for a whole shape
        for (a, x) in [(2.0, 2.5), (12.0, 14.0), (19.0, 30.0)] {
            let q = a * poisson_density(a, x) * upper_fraction(a, x);
            near(upper_over_shape(a, x), q, 4e-15, "table");
            near(poisson_density(a, x) * (a / x) * upper_sum(a, x), q, 4e-15, "sum");
        }
        // Temme's expansion at its limits
        for a in [30.5, 31.0, 60.0, 400.0] {
            let (x, y) = (0.6 * a, 1.5 * a);
            near(near_shape(a, x).0, poisson_density(a, x) * lower_series(a, x), 2e-14, "Temme, lower limit");
            near(near_shape(a, y).1, a * poisson_density(a, y) * upper_fraction(a, y), 2e-14, "Temme, upper limit");
        }
    }

    #[test]
    fn deviance_forms_agree() {
        for ratio in [0.61, 0.8, 0.95, 1.05, 1.3, 1.49] {
            near(shape_deviance(40.0, 40.0 * ratio), deviance(40.0, 40.0 * ratio), 1e-14, "the helper");
            let by_logarithm = 5e9 * (ratio - 1.0 - cr_log(ratio));
            near(shape_deviance(5e9, 5e9 * ratio), by_logarithm, 2e-13, "the logarithm");
        }
        assert_eq!(shape_deviance(5e9, 5e9), 0.0);
    }

    /// A step up in x takes nothing from P but rounding noise.
    #[test]
    fn monotone() {
        for a in [1e-5, 0.3, 0.5, 0.9, 1.0, 1.01, 3.0, 19.0, 20.0, 29.9, 30.1, 500.0, 1e5, 5e9] {
            let mut last = (0.0, 1.0);
            for i in 1..=600 {
                let x = if a < 2.0 { f64::from(i) * 0.02 } else { a * f64::from(i) * 0.005 };
                let (p, q) = gamma_inc(a, x);
                assert!((0.0..=1.0).contains(&p) && (0.0..=1.0).contains(&q), "{a} {x}: {p} {q}");
                assert!(abs(p + q - 1.0) <= 4.5e-16, "{a} {x}: {p} {q}");
                assert!(p >= last.0 * (1.0 - 3e-13) && q <= last.1 * (1.0 + 3e-13), "{a} {x}: {p} {q} after {last:?}");
                last = (p, q);
            }
        }
    }

    #[test]
    fn far_arguments() {
        assert_eq!(gamma_inc(1e300, 1.0), (0.0, 1.0));
        assert_eq!(gamma_inc(2.0, 1e300), (1.0, 0.0));
        assert_eq!(gamma_inc(f64::INFINITY, 1e300), (0.0, 1.0));
        assert_eq!(gamma_inc(1e-300, 1e300), (1.0, 0.0));
        assert!(gamma_inc(f64::NAN, 1.0).0.is_nan() && gamma_inc(-1.0, 1.0).0.is_nan());
        for a in [5e-324, 1e-300, 0.3, 0.999, 2.7, 40.0, 1e300, 1.7e308] {
            for x in [5e-324, 1e-300, 0.999, 1e5, a, a * 0.7, a * 1.2, 1e300, f64::MAX] {
                let (p, q) = gamma_inc(a, x);
                assert!((0.0..=1.0).contains(&p) && (0.0..=1.0).contains(&q), "{a:e} {x:e}: {p} {q}");
            }
        }
        // as for a normal variable, half of it is under the mean
        near(gamma_inc(5e9, 5e9).0, 0.5 + 1.0 / (3.0 * sqrt(TWO_PI * 5e9)), 1e-15, "5e9");
        assert_eq!(floor(gamma_inc(1e300, 1e300).0 * 2.0 + 0.5), 1.0);
    }
}
