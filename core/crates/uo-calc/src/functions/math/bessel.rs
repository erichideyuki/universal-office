//! The Bessel functions of whole order J, Y, I and K, with the values that Excel gives.
//!
//! Rational and polynomial approximations for the orders 0 and 1, and the recurrence in the order for the others. They have 7 to 9
//! digits, some of the coefficients carry known slips and the phases are rounded. All of that is Excel's, measured (record
//! `uo-calc.md`, "Excel's Bessel functions"), so it is kept. The order of the operations counts: the results are compared bit for bit.

use uo_jsnum::math::{abs, exp, log, sqrt, trunc};

use crate::horner::horner;
use crate::libm::{xl_cos, xl_sin};

/// The most steps of a recurrence; an order that needs more has no answer.
const MAX_STEPS: f64 = 4_194_304.0;

/// `2/π` with the 9 decimals of Excel.
#[allow(clippy::approx_constant, reason = "Excel's rounded constant, not the exact one")]
const TWO_OVER_PI: f64 = 0.636619772;

/// From here on J and Y are a wave with a slowly changing phase and amplitude.
const WAVE_FROM: f64 = 8.0;
/// `π/4` and `3π/4`, the phases of the orders 0 and 1, with 9 decimals.
const PHASE_0: f64 = 0.785398164;
const PHASE_1: f64 = 2.356194491;

/// The limit between the two approximations of I, and the scale of both.
const I_SPLIT: f64 = 3.75;
/// The limit between the two approximations of K.
const K_SPLIT: f64 = 2.0;

// J and Y for x < 8: numerators and denominators in x².
// (These numbers and the next ones came as a table with the specification, from the former version of this code, which named Numerical Recipes in C
// as its source; SheetJS/bessel has them too. They are kept because Excel has them: uo-calc.md, "Excel's Bessel functions".)
const J0_NUM: [f64; 6] = [57568490574.0, -13362590354.0, 651619640.7, -11214424.18, 77392.33017, -184.9052456];
const J0_DEN: [f64; 6] = [57568490411.0, 1029532985.0, 9494680.718, 59272.64853, 267.8532712, 1.0];
const J1_NUM: [f64; 6] = [72362614232.0, -7895059235.0, 242396853.1, -2972611.439, 15704.48260, -30.16036606];
const J1_DEN: [f64; 6] = [144725228442.0, 2300535178.0, 18583304.74, 99447.43394, 376.9991397, 1.0];
const Y0_NUM: [f64; 6] = [-2957821389.0, 7062834065.0, -512359803.6, 10879881.29, -86327.92757, 228.4622733];
const Y0_DEN: [f64; 6] = [40076544269.0, 745249964.8, 7189466.438, 47447.26470, 226.1030244, 1.0];
const Y1_NUM: [f64; 6] = [-0.4900604943e13, 0.1275274390e13, -0.5153438139e11, 0.7349264551e9, -0.4237922726e7, 0.8511937935e4];
const Y1_DEN: [f64; 7] = [0.2499580570e14, 0.4244419664e12, 0.3733650367e10, 0.2245904002e8, 0.1020426050e6, 0.3549632885e3, 1.0];

// J and Y for x ≥ 8, in (8/x)². J and Y should share these; in Excel they do not (measured on 80 values of each).
const J0_COS: [f64; 5] = [1.0, -0.1098628267e-2, 0.2734510407e-4, -0.2073370639e-5, 0.2093887211e-6];
const Y0_COS: [f64; 5] = [1.0, -0.1098628627e-2, 0.2734510407e-4, -0.2073370639e-5, 0.2093887211e-6];
const J0_SIN: [f64; 5] = [-0.1562499995e-1, 0.1430488765e-3, -0.6911147651e-5, 0.7621095161e-6, -0.934935152e-7];
const Y0_SIN: [f64; 5] = [-0.1562499995e-1, 0.1430488765e-3, -0.6911147651e-5, 0.7621095161e-6, -0.934945152e-7];
/// The third term is there twice, which moves the next ones up a degree.
const J1_COS: [f64; 6] = [1.0, 0.183105e-2, -0.3516396496e-4, -0.3516396496e-4, 0.2457520174e-5, -0.240337019e-6];
const Y1_COS: [f64; 5] = [1.0, 0.183105e-2, -0.3516396496e-4, 0.2457520174e-5, -0.240337019e-6];
const ORDER_1_SIN: [f64; 5] = [0.04687499995, -0.2002690873e-3, 0.8449199096e-5, -0.88228987e-6, 0.105787412e-6];

// I and K: Abramowitz and Stegun, Handbook of Mathematical Functions, pages 378 and 379.
/// 9.8.1, in (x/3.75)².
const I0_SMALL: [f64; 7] = [1.0, 3.5156229, 3.0899424, 1.2067492, 0.2659732, 0.0360768, 0.0045813];
/// 9.8.2, in 3.75/x.
const I0_LARGE: [f64; 9] = [0.39894228, 0.01328592, 0.00225319, -0.00157565, 0.00916281, -0.02057706, 0.02635537, -0.01647633, 0.00392377];
/// 9.8.3, in (x/3.75)².
const I1_SMALL: [f64; 7] = [0.5, 0.87890594, 0.51498869, 0.15084934, 0.02658733, 0.00301532, 0.00032411];
/// 9.8.4, in 3.75/x.
const I1_LARGE: [f64; 9] =
    [0.39894228, -0.03988024, -0.00362018, 0.00163801, -0.01031555, 0.02282967, -0.02895312, 0.01787654, -0.00420059];
/// 9.8.5, in (x/2)².
#[allow(clippy::approx_constant, reason = "the handbook's 8 decimals of Euler's constant")]
const K0_SMALL: [f64; 7] = [-0.57721566, 0.42278420, 0.23069756, 0.03488590, 0.00262698, 0.00010750, 0.00000740];
/// 9.8.6, in 2/x.
const K0_LARGE: [f64; 7] = [1.25331414, -0.07832358, 0.02189568, -0.01062446, 0.00587872, -0.00251540, 0.00053208];
/// 9.8.7, in (x/2)².
const K1_SMALL: [f64; 7] = [1.0, 0.15443144, -0.67278579, -0.18156897, -0.01919402, -0.00110404, -0.00004686];
/// 9.8.8, in 2/x.
const K1_LARGE: [f64; 7] = [1.25331414, 0.23498619, -0.03655620, 0.01504268, -0.00780353, 0.00325614, -0.00068245];

fn j0(x: f64) -> f64 {
    let r = abs(x);
    if r < WAVE_FROM {
        let y = x * x;
        return horner(y, &J0_NUM) / horner(y, &J0_DEN);
    }
    let z = WAVE_FROM / r;
    let y = z * z;
    let t = r - PHASE_0;
    sqrt(TWO_OVER_PI / r) * (xl_cos(t) * horner(y, &J0_COS) - z * xl_sin(t) * horner(y, &J0_SIN))
}

fn j1(x: f64) -> f64 {
    let r = abs(x);
    if r < WAVE_FROM {
        let y = x * x;
        return x * horner(y, &J1_NUM) / horner(y, &J1_DEN);
    }
    let z = WAVE_FROM / r;
    let y = z * z;
    let t = r - PHASE_1;
    let v = sqrt(TWO_OVER_PI / r) * (xl_cos(t) * horner(y, &J1_COS) - z * xl_sin(t) * horner(y, &ORDER_1_SIN));
    if x < 0.0 { -v } else { v }
}

fn y0(x: f64) -> f64 {
    if x < WAVE_FROM {
        let y = x * x;
        return horner(y, &Y0_NUM) / horner(y, &Y0_DEN) + TWO_OVER_PI * j0(x) * log(x);
    }
    let z = WAVE_FROM / x;
    let y = z * z;
    let t = x - PHASE_0;
    sqrt(TWO_OVER_PI / x) * (xl_sin(t) * horner(y, &Y0_COS) + z * xl_cos(t) * horner(y, &Y0_SIN))
}

fn y1(x: f64) -> f64 {
    if x < WAVE_FROM {
        let y = x * x;
        return x * horner(y, &Y1_NUM) / horner(y, &Y1_DEN) + TWO_OVER_PI * (j1(x) * log(x) - 1.0 / x);
    }
    let z = WAVE_FROM / x;
    let y = z * z;
    let t = x - PHASE_1;
    sqrt(TWO_OVER_PI / x) * (xl_sin(t) * horner(y, &Y1_COS) + z * xl_cos(t) * horner(y, &ORDER_1_SIN))
}

fn i0(x: f64) -> f64 {
    let r = abs(x);
    if r < I_SPLIT {
        let q = x / I_SPLIT;
        return horner(q * q, &I0_SMALL);
    }
    exp(r) / sqrt(r) * horner(I_SPLIT / r, &I0_LARGE)
}

fn i1(x: f64) -> f64 {
    let r = abs(x);
    let v = if r < I_SPLIT {
        let q = x / I_SPLIT;
        r * horner(q * q, &I1_SMALL)
    } else {
        exp(r) / sqrt(r) * horner(I_SPLIT / r, &I1_LARGE)
    };
    if x < 0.0 { -v } else { v }
}

fn k0(x: f64) -> f64 {
    if x <= K_SPLIT {
        return -log(x / 2.0) * i0(x) + horner(x * x / 4.0, &K0_SMALL);
    }
    exp(-x) / sqrt(x) * horner(2.0 / x, &K0_LARGE)
}

fn k1(x: f64) -> f64 {
    if x <= K_SPLIT {
        return log(x / 2.0) * i1(x) + 1.0 / x * horner(x * x / 4.0, &K1_SMALL);
    }
    exp(-x) / sqrt(x) * horner(2.0 / x, &K1_LARGE)
}

/// How the value two orders away enters a step of the recurrence: J and Y have a minus where I and K have a plus.
#[derive(Clone, Copy)]
enum Kind {
    Wave,
    Growth,
}

/// One step, upwards or downwards: `factor·near ∓ far`, the factor being `2j/x`.
fn step(kind: Kind, factor: f64, near: f64, far: f64) -> f64 {
    match kind {
        Kind::Wave => factor * near - far,
        Kind::Growth => factor * near + far,
    }
}

/// Order `n` ≥ 1 from the orders 0 and 1, upwards. It ends at the first value that is not finite.
fn upwards(kind: Kind, n: f64, x: f64, order_0: f64, order_1: f64) -> Option<f64> {
    // (a NaN is refused too)
    let few = n - 1.0 <= MAX_STEPS;
    if !few {
        return None;
    }
    let t = 2.0 / x;
    let (mut below, mut at) = (order_0, order_1);
    let mut j = 1.0;
    while j < n && at.is_finite() {
        (below, at) = (at, step(kind, j * t, at, below));
        j += 1.0;
    }
    Some(at)
}

/// What a recurrence downwards leaves, all in the same unknown scale.
struct Descent {
    /// The value of the order that was asked.
    wanted: f64,
    /// The value of order 0.
    order_0: f64,
    /// The sum of the values of the even orders, 0 included, without the one it starts from.
    evens: f64,
}

/// The recurrence in the order from `top` (even, over `n`) down to 0. `None` when it would take more than [`MAX_STEPS`] steps.
///
/// Miller's algorithm (DLMF 3.6(iii)) on the recurrences DLMF 10.6.1 and 10.29.1. As `top` is even, the orders are taken in pairs, an odd one and the
/// even one under it: the second of each pair is what the sum of DLMF 10.12.4 wants.
fn downwards(kind: Kind, n: f64, x: f64, top: f64) -> Option<Descent> {
    // (a NaN is refused too)
    let few = top <= MAX_STEPS;
    if !few {
        return None;
    }
    let t = 2.0 / x;
    let mut kept = Kept { above: 0.0, at: 1.0, wanted: 0.0, evens: 0.0 };
    let mut order = top;
    while order >= 2.0 {
        for from in [order, order - 1.0] {
            kept = kept.lowered(step(kind, from * t, kept.at, kept.above));
            if from - 1.0 == n {
                kept.wanted = kept.at;
            }
        }
        kept.evens += kept.at;
        order -= 2.0;
    }
    Some(Descent { wanted: kept.wanted, order_0: kept.at, evens: kept.evens })
}

/// All that the recurrence downwards carries from an order to the next, in one common scale.
#[derive(Clone, Copy)]
struct Kept {
    above: f64,
    at: f64,
    wanted: f64,
    evens: f64,
}

impl Kept {
    /// One order further down, where the value is `next`. Over 1E10 everything is made smaller by 1E−10, a factor that is Excel's (record
    /// `uo-calc.md`, "Excel's Bessel functions"): it is not a power of two, so it rounds.
    fn lowered(self, next: f64) -> Kept {
        let Kept { at: above, wanted, evens, .. } = self;
        if abs(next) > 1e10 {
            Kept { above: above * 1e-10, at: next * 1e-10, wanted: wanted * 1e-10, evens: evens * 1e-10 }
        } else {
            Kept { above, at: next, wanted, evens }
        }
    }
}

/// `v` for the argument |x|, given the sign of `x`: the functions of odd order are odd.
fn with_parity(n: f64, x: f64, v: f64) -> f64 {
    let odd = n - 2.0 * trunc(n / 2.0) == 1.0;
    if x < 0.0 && odd { -v } else { v }
}

/// `J_n(x)`, for whole `n` ≥ 0 and any `x`: worksheet BESSELJ. `None` when the recurrence would be too long.
#[must_use]
pub(super) fn bessel_j(n: f64, x: f64) -> Option<f64> {
    if n == 0.0 {
        return Some(j0(x));
    }
    if x == 0.0 {
        return Some(0.0);
    }
    if n == 1.0 {
        return Some(j1(x));
    }
    let r = abs(x);
    let v = if r > n {
        upwards(Kind::Wave, n, r, j0(r), j1(r))?
    } else {
        let top = 2.0 * trunc((n + trunc(sqrt(40.0 * n))) / 2.0);
        let d = downwards(Kind::Wave, n, r, top)?;
        // 1 = J₀ + 2J₂ + 2J₄ + ...
        d.wanted / (2.0 * d.evens - d.order_0)
    };
    Some(with_parity(n, x, v))
}

/// `Y_n(x)`, for whole `n` ≥ 0 and `x` > 0: worksheet BESSELY. `None` when the recurrence would be too long.
#[must_use]
pub(super) fn bessel_y(n: f64, x: f64) -> Option<f64> {
    if n == 0.0 { Some(y0(x)) } else { upwards(Kind::Wave, n, x, y0(x), y1(x)) }
}

/// `I_n(x)`, for whole `n` ≥ 0 and any `x`: worksheet BESSELI. `None` when the recurrence would be too long.
#[must_use]
pub(super) fn bessel_i(n: f64, x: f64) -> Option<f64> {
    if n == 0.0 {
        return Some(i0(x));
    }
    if x == 0.0 {
        return Some(0.0);
    }
    if n == 1.0 {
        return Some(i1(x));
    }
    let top = 2.0 * (n + trunc(sqrt(40.0 * n)));
    let d = downwards(Kind::Growth, n, abs(x), top)?;
    Some(with_parity(n, x, d.wanted * (i0(x) / d.order_0)))
}

/// `K_n(x)`, for whole `n` ≥ 0 and `x` > 0: worksheet BESSELK. `None` when the recurrence would be too long.
#[must_use]
pub(super) fn bessel_k(n: f64, x: f64) -> Option<f64> {
    if n == 0.0 { Some(k0(x)) } else { upwards(Kind::Growth, n, x, k0(x), k1(x)) }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Within `tolerance`, relative: these approximations have 7 digits or so.
    fn near(got: Option<f64>, want: f64, tolerance: f64) {
        let got = got.unwrap();
        assert!(abs(got - want) <= tolerance * abs(want), "{got:e} {want:e}");
    }

    #[test]
    fn values_of_the_handbook_tables() {
        near(bessel_j(0.0, 1.0), 0.765_197_686_6, 1e-7);
        near(bessel_j(1.0, 1.0), 0.440_050_585_7, 1e-7);
        near(bessel_y(0.0, 1.0), 0.088_256_964_2, 1e-6);
        near(bessel_y(1.0, 1.0), -0.781_212_821_3, 1e-7);
        near(bessel_i(0.0, 1.0), 1.266_065_877_8, 1e-6);
        near(bessel_i(1.0, 1.0), 0.565_159_104_0, 1e-6);
        near(bessel_k(0.0, 1.0), 0.421_024_438_2, 1e-6);
        near(bessel_k(1.0, 1.0), 0.601_907_230_2, 1e-6);
    }

    /// J_{n+1} Y_n − J_n Y_{n+1} = 2/(πx) and I_n K_{n+1} + I_{n+1} K_n = 1/x (DLMF 10.5.2 and 10.28.2).
    #[test]
    fn wronskians() {
        for x in [0.5, 2.0, 3.75, 7.9, 12.5, 30.0] {
            for n in [0.0, 1.0, 2.0, 5.0, 12.0] {
                let at = |f: fn(f64, f64) -> Option<f64>, n: f64| f(n, x).unwrap();
                let w = at(bessel_j, n + 1.0) * at(bessel_y, n) - at(bessel_j, n) * at(bessel_y, n + 1.0);
                near(Some(w), 2.0 / (core::f64::consts::PI * x), 3e-5);
                let w = at(bessel_i, n) * at(bessel_k, n + 1.0) + at(bessel_i, n + 1.0) * at(bessel_k, n);
                near(Some(w), 1.0 / x, 3e-6);
            }
        }
    }

    #[test]
    fn parity_and_zero() {
        for x in [0.3, 3.0, 5.0, 9.0, 60.0] {
            for n in [0.0, 1.0, 2.0, 3.0, 7.0, 8.0] {
                let sign = if n == 1.0 || n == 3.0 || n == 7.0 { -1.0 } else { 1.0 };
                assert_eq!(bessel_j(n, -x), bessel_j(n, x).map(|v| sign * v), "J {n} {x}");
                assert_eq!(bessel_i(n, -x), bessel_i(n, x).map(|v| sign * v), "I {n} {x}");
            }
        }
        for n in [1.0, 2.0, 1e9, f64::INFINITY] {
            assert_eq!((bessel_j(n, 0.0), bessel_i(n, 0.0)), (Some(0.0), Some(0.0)));
        }
    }

    /// The limit of steps, on both of its sides and in both directions.
    #[test]
    fn limit_of_steps() {
        let last = MAX_STEPS + 1.0;
        assert!(bessel_j(last, 1e7).is_some() && bessel_y(last, 1e7).is_some() && bessel_k(last, 1e7).is_some());
        let first = MAX_STEPS + 2.0;
        assert!(bessel_j(first, 1e7).is_none() && bessel_y(first, 1e7).is_none() && bessel_k(first, 1e7).is_none());
        // the start orders are 4,194,304 and 4,194,306
        assert!(bessel_j(4_181_372.0, 1.0).is_some() && bessel_j(4_181_374.0, 1.0).is_none());
        assert!(bessel_i(2_000_000.0, 1.0).is_some() && bessel_i(2_097_152.0, 1.0).is_none());
        // a value that is not finite ends the recurrence
        assert_eq!(bessel_y(1e6, 1e-3), Some(f64::NEG_INFINITY));
        assert_eq!(bessel_k(1e6, 1e-3), Some(f64::INFINITY));
    }

    #[test]
    fn no_panic_outside_the_domain() {
        for x in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY, -1.0, 0.0, 5e-324, 1e300] {
            for n in [f64::NAN, f64::INFINITY, -3.0, 0.0, 1.0, 2.5, 50.0] {
                let _ = (bessel_j(n, x), bessel_y(n, x), bessel_i(n, x), bessel_k(n, x));
            }
        }
    }
}
