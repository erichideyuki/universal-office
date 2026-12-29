// Ported from CPython v3.13.0, Lib/statistics.py, `_normal_dist_inv_cdf`:
// https://raw.githubusercontent.com/python/cpython/v3.13.0/Lib/statistics.py
//
// Copyright (c) 2001-2024 Python Software Foundation; All Rights Reserved
// Python Software Foundation License Version 2, https://raw.githubusercontent.com/python/cpython/v3.13.0/LICENSE
//
// Changes: written in Rust, the coefficients in arrays and one Horner helper for all of them, the mean and the deviation left out, the ends and
// the arguments outside [0, 1] answered here, and the logarithm of uo_jsnum.

//! The inverse of the standard normal distribution: M. J. Wichura, "Algorithm AS 241: The Percentage Points of the Normal Distribution",
//! Applied Statistics 37 (1988), 477-484, three rational functions of degree 7/7.

use crate::horner::horner;
use uo_jsnum::math::{log, min, sqrt};

/// |p - 1/2| <= 0.425, in 0.425^2 - (p - 1/2)^2.
#[allow(clippy::excessive_precision, reason = "the digits of the source")]
const MIDDLE_NUM: [f64; 8] = [
    3.3871328727963666080,
    1.3314166789178437745e+2,
    1.9715909503065514427e+3,
    1.3731693765509461125e+4,
    4.5921953931549871457e+4,
    6.7265770927008700853e+4,
    3.3430575583588128105e+4,
    2.5090809287301226727e+3,
];
#[allow(clippy::excessive_precision, reason = "the digits of the source")]
const MIDDLE_DEN: [f64; 8] = [
    1.0,
    4.2313330701600911252e+1,
    6.8718700749205790830e+2,
    5.3941960214247511077e+3,
    2.1213794301586595867e+4,
    3.9307895800092710610e+4,
    2.8729085735721942674e+4,
    5.2264952788528545610e+3,
];

/// r = sqrt(-ln(tail)) <= 5, in r - 1.6.
#[allow(clippy::excessive_precision, reason = "the digits of the source")]
const TAIL_NUM: [f64; 8] = [
    1.42343711074968357734,
    4.63033784615654529590,
    5.76949722146069140550,
    3.64784832476320460504,
    1.27045825245236838258,
    2.41780725177450611770e-1,
    2.27238449892691845833e-2,
    7.74545014278341407640e-4,
];
#[allow(clippy::excessive_precision, reason = "the digits of the source")]
const TAIL_DEN: [f64; 8] = [
    1.0,
    2.05319162663775882187,
    1.67638483018380384940,
    6.89767334985100004550e-1,
    1.48103976427480074590e-1,
    1.51986665636164571966e-2,
    5.47593808499534494600e-4,
    1.05075007164441684324e-9,
];

/// r > 5, in r - 5.
#[allow(clippy::excessive_precision, reason = "the digits of the source")]
const FAR_NUM: [f64; 8] = [
    6.65790464350110377720,
    5.46378491116411436990,
    1.78482653991729133580,
    2.96560571828504891230e-1,
    2.65321895265761230930e-2,
    1.24266094738807843860e-3,
    2.71155556874348757815e-5,
    2.01033439929228813265e-7,
];
#[allow(clippy::excessive_precision, reason = "the digits of the source")]
const FAR_DEN: [f64; 8] = [
    1.0,
    5.99832206555887937690e-1,
    1.36929880922735805310e-1,
    1.48753612908506148525e-2,
    7.86869131145613259100e-4,
    1.84631831751005468180e-5,
    1.42151175831644588870e-7,
    2.04426310338993978564e-15,
];

/// The x with Phi(x) = p. 0 and 1 give the infinities; anything outside [0, 1] gives NaN.
#[must_use]
pub fn qnorm(p: f64) -> f64 {
    if !(0.0..=1.0).contains(&p) {
        return f64::NAN;
    }
    if p == 0.0 {
        return f64::NEG_INFINITY;
    }
    if p == 1.0 {
        return f64::INFINITY;
    }
    let q = p - 0.5;
    if q.abs() <= 0.425 {
        let r = 0.180625 - q * q;
        return horner(r, &MIDDLE_NUM) * q / horner(r, &MIDDLE_DEN);
    }
    let r = sqrt(-log(min(p, 1.0 - p)));
    let x = if r <= 5.0 {
        horner(r - 1.6, &TAIL_NUM) / horner(r - 1.6, &TAIL_DEN)
    } else {
        horner(r - 5.0, &FAR_NUM) / horner(r - 5.0, &FAR_DEN)
    };
    if q < 0.0 { -x } else { x }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::special::erfc;
    use core::f64::consts::{FRAC_1_SQRT_2, PI};

    /// The error of x = qnorm(p) by one Newton step on the lower tail: (Phi(x) - p) / phi(x), for p <= 1/2.
    fn newton_step(p: f64, x: f64) -> f64 {
        (0.5 * erfc(-x * FRAC_1_SQRT_2) - p) * sqrt(2.0 * PI) / uo_jsnum::math::exp(-x * x / 2.0)
    }

    #[test]
    fn undoes_the_distribution() {
        let mut p = 0.499;
        while p > 1e-290 {
            let x = qnorm(p);
            // erfc's own relative error, seen through the density, is what this check can tell
            let blur = 4e-15 + 1e-15 / (x * x);
            assert!((newton_step(p, x) / x).abs() < blur, "{p:e}: {x}, step {:e}", newton_step(p, x));
            p *= 0.93;
        }
    }

    #[test]
    fn known_quantiles() {
        for (p, want) in [(0.975, 1.959_963_984_540_054_2), (0.75, 0.674_489_750_196_081_7), (0.0013498980316300946, -3.0)] {
            assert!((qnorm(p) - want).abs() <= 1e-15 * f64::abs(want), "{p}: {}", qnorm(p));
        }
    }

    #[test]
    fn odd_around_the_half() {
        // 1 - p is exact for these
        for i in 1..1024 {
            let p = f64::from(i) / 1024.0;
            assert_eq!(qnorm(1.0 - p), -qnorm(p), "{p}");
        }
        assert_eq!(qnorm(0.5).to_bits(), 0.0f64.to_bits());
    }

    #[test]
    fn the_ranges_meet() {
        // q = -0.425, and r = 5: p = e^-25
        for p in [0.075f64, 1.388_794_386_496_402e-11] {
            let (a, b) = (qnorm(p * (1.0 - 1e-15)), qnorm(p * (1.0 + 1e-15)));
            assert!(a <= b && (a - b).abs() < 3e-15 * b.abs(), "{a} {b}");
        }
    }

    #[test]
    fn ends() {
        assert_eq!((qnorm(0.0), qnorm(-0.0), qnorm(1.0)), (f64::NEG_INFINITY, f64::NEG_INFINITY, f64::INFINITY));
        assert!([f64::NAN, -1e-300, 1.0 + f64::EPSILON, f64::INFINITY].iter().all(|&p| qnorm(p).is_nan()));
        assert!(qnorm(5e-324).is_finite() && qnorm(1.0 - f64::EPSILON / 2.0) > 8.0);
    }
}
