// Ported from Boost.Math 1.86.0, include/boost/math/special_functions/erf.hpp, `erf_imp` for 53 bits:
// https://raw.githubusercontent.com/boostorg/math/boost-1.86.0/include/boost/math/special_functions/erf.hpp
//
//  (C) Copyright John Maddock 2006.
//  Use, modification and distribution are subject to the
//  Boost Software License, Version 1.0. (See accompanying file
//  LICENSE_1_0.txt or copy at http://www.boost.org/LICENSE_1_0.txt)

//! The error functions of the worksheet, and the same ones with the exponential that Excel uses inside its distributions.
//!
//! For z >= 1/2, erfc z = g(z) e^(-z^2) / z with g a slowly varying function, rational by ranges. The two flavours share g and differ only in how
//! the exponential is taken. What is not Boost's: that split, the two exponentials from 1/2 on instead of 1.5, Dekker's splitting for the error
//! of the square, and erfc(-x) = 2 - erfc(x) for every x > 0.

use crate::horner::horner;
use crate::libm::xl_exp;
use uo_jsnum::math::exp;

/// From here on 1 - erf z is under half a unit of the last place of 1.
const ERF_IS_ONE: f64 = 5.93;
/// From here on erfc z is 0 as a double.
const ERFC_IS_ZERO: f64 = 28.0;

/// 2/sqrt(pi) - 1.125, for arguments whose cube no longer counts.
const TWO_OVER_ROOT_PI_REST: f64 = 0.003379167095512573896158903121545171688;

/// erf z / z = `NEAR_ZERO_BASE` + P(z^2) / Q(z^2) for z < 1/2.
#[allow(clippy::excessive_precision, reason = "the digits of the source")]
const NEAR_ZERO_BASE: f64 = 1.044948577880859375;
#[allow(clippy::excessive_precision, reason = "the digits of the source")]
const NEAR_ZERO_P: [f64; 5] = [
    0.0834305892146531832907,
    -0.338165134459360935041,
    -0.0509990735146777432841,
    -0.00772758345802133288487,
    -0.000322780120964605683831,
];
#[allow(clippy::excessive_precision, reason = "the digits of the source")]
const NEAR_ZERO_Q: [f64; 5] =
    [1.0, 0.455004033050794024546, 0.0875222600142252549554, 0.00858571925074406212772, 0.000370900071787748000569];

/// One range of g: g = `base` + P(t) / Q(t).
struct Range {
    base: f64,
    p: &'static [f64],
    q: &'static [f64],
}

/// 0.5 <= z < 1.5, t = z - 0.5.
#[allow(clippy::excessive_precision, reason = "the digits of the source")]
const FROM_HALF: Range = Range {
    base: 0.405935764312744140625,
    p: &[
        -0.098090592216281240205,
        0.178114665841120341155,
        0.191003695796775433986,
        0.0888900368967884466578,
        0.0195049001251218801359,
        0.00180424538297014223957,
    ],
    q: &[
        1.0,
        1.84759070983002217845,
        1.42628004845511324508,
        0.578052804889902404909,
        0.12385097467900864233,
        0.0113385233577001411017,
        0.337511472483094676155e-5,
    ],
};

/// 1.5 <= z < 2.5, t = z - 1.5.
#[allow(clippy::excessive_precision, reason = "the digits of the source")]
const FROM_ONE_AND_HALF: Range = Range {
    base: 0.50672817230224609375,
    p: &[
        -0.0243500476207698441272,
        0.0386540375035707201728,
        0.04394818964209516296,
        0.0175679436311802092299,
        0.00323962406290842133584,
        0.000235839115596880717416,
    ],
    q: &[
        1.0,
        1.53991494948552447182,
        0.982403709157920235114,
        0.325732924782444448493,
        0.0563921837420478160373,
        0.00410369723978904575884,
    ],
};

/// 2.5 <= z < 4.5, t = z - 3.5.
#[allow(clippy::excessive_precision, reason = "the digits of the source")]
const FROM_TWO_AND_HALF: Range = Range {
    base: 0.5405750274658203125,
    p: &[
        0.00295276716530971662634,
        0.0137384425896355332126,
        0.00840807615555585383007,
        0.00212825620914618649141,
        0.000250269961544794627958,
        0.113212406648847561139e-4,
    ],
    q: &[
        1.0,
        1.04217814166938418171,
        0.442597659481563127003,
        0.0958492726301061423444,
        0.0105982906484876531489,
        0.000479411269521714493907,
    ],
};

/// z >= 4.5, t = 1/z.
#[allow(clippy::excessive_precision, reason = "the digits of the source")]
const FAR: Range = Range {
    base: 0.5579090118408203125,
    p: &[
        0.00628057170626964891937,
        0.0175389834052493308818,
        -0.212652252872804219852,
        -0.687717681153649930619,
        -2.5518551727311523996,
        -3.22729451764143718517,
        -2.8175401114513378771,
    ],
    q: &[
        1.0,
        2.79257750980575282228,
        11.0567237927800161565,
        15.930646027911794143,
        22.9367376522880577224,
        13.5064170191802889145,
        5.48409182238641741584,
    ],
};

/// g(z) = z e^(z^2) erfc z, for z >= 1/2.
fn scaled_tail(z: f64) -> f64 {
    let (range, t) = if z < 1.5 {
        (&FROM_HALF, z - 0.5)
    } else if z < 2.5 {
        (&FROM_ONE_AND_HALF, z - 1.5)
    } else if z < 4.5 {
        (&FROM_TWO_AND_HALF, z - 3.5)
    } else {
        (&FAR, 1.0 / z)
    };
    range.base + horner(t, range.p) / horner(t, range.q)
}

/// z^2 as a rounded square and its exact error (T. J. Dekker, 1971), for 1E-140 < z < 1E140.
fn square_and_error(z: f64) -> (f64, f64) {
    let c = 134_217_729.0 * z; // 2^27 + 1: the upper half gets 26 bits
    let high = c - (c - z);
    let low = z - high;
    let square = z * z;
    (square, ((high * high - square) + 2.0 * high * low) + low * low)
}

/// e^(-z^2) with the error of the square put back.
fn bell(z: f64) -> f64 {
    let (square, error) = square_and_error(z);
    exp(-square) * exp(-error)
}

/// e^(-z^2) as Excel's distributions take it: its EXP of the rounded square.
fn bell_xl(z: f64) -> f64 {
    xl_exp(-(z * z))
}

/// erf z for 0 <= z < 1/2.
fn erf_near_zero(z: f64) -> f64 {
    if z < 1e-10 {
        return z * 1.125 + z * TWO_OVER_ROOT_PI_REST;
    }
    let square = z * z;
    z * (NEAR_ZERO_BASE + horner(square, &NEAR_ZERO_P) / horner(square, &NEAR_ZERO_Q))
}

/// erfc z for 1/2 <= z < 28.
fn tail(z: f64, bell: fn(f64) -> f64) -> f64 {
    scaled_tail(z) * (bell(z) / z)
}

fn erf_with(x: f64, bell: fn(f64) -> f64) -> f64 {
    if x.is_nan() {
        return f64::NAN;
    }
    let z = x.abs();
    let v = if z < 0.5 {
        erf_near_zero(z)
    } else if z < ERF_IS_ONE {
        1.0 - tail(z, bell)
    } else {
        1.0
    };
    if x.is_sign_negative() { -v } else { v }
}

fn erfc_with(x: f64, bell: fn(f64) -> f64) -> f64 {
    if x.is_nan() {
        return f64::NAN;
    }
    let z = x.abs();
    let v = if z < 0.5 {
        1.0 - erf_near_zero(z)
    } else if z < ERFC_IS_ZERO {
        tail(z, bell)
    } else {
        0.0
    };
    if x < 0.0 { 2.0 - v } else { v }
}

/// The worksheet's ERF and ERF.PRECISE.
#[must_use]
pub fn erf(x: f64) -> f64 {
    erf_with(x, bell)
}

/// The worksheet's ERFC and ERFC.PRECISE.
#[must_use]
pub fn erfc(x: f64) -> f64 {
    erfc_with(x, bell)
}

/// erf inside the distributions: e^(-x^2) loses the digits that Excel loses there.
#[must_use]
pub fn erf_xl(x: f64) -> f64 {
    erf_with(x, bell_xl)
}

/// erfc inside the distributions, with a relative error that grows as x^2. Phi(x) is `0.5 * erfc_xl(-x * FRAC_1_SQRT_2)`.
#[must_use]
pub fn erfc_xl(x: f64) -> f64 {
    erfc_with(x, bell_xl)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn near(got: f64, want: f64, tolerance: f64) {
        assert!((got - want).abs() <= tolerance * want.abs(), "got {got:e}, want {want:e}");
    }

    /// The Maclaurin series of DLMF 7.6.1, enough for z <= 1.
    fn erf_by_series(z: f64) -> f64 {
        let (mut power, mut sum) = (z, z);
        for n in 1..40 {
            power *= -(z * z) / f64::from(n);
            sum += power / f64::from(2 * n + 1);
        }
        sum * 2.0 / uo_jsnum::math::sqrt(core::f64::consts::PI)
    }

    /// The continued fraction of DLMF 7.9.1 for z e^(z^2) erfc z, enough for z >= 2.
    fn tail_by_fraction(z: f64) -> f64 {
        let mut s = z;
        for n in (1..400).rev() {
            s = z + f64::from(n) / 2.0 / s;
        }
        z / s / uo_jsnum::math::sqrt(core::f64::consts::PI)
    }

    #[test]
    fn agrees_with_the_series() {
        for i in 1..=1000 {
            let z = f64::from(i) / 1000.0;
            near(erf(z), erf_by_series(z), 1.5e-15);
            near(erf_xl(z), erf_by_series(z), 1.5e-15);
        }
    }

    #[test]
    fn agrees_with_the_fraction() {
        for i in 0..=2600 {
            let z = 2.0 + f64::from(i) / 100.0;
            near(scaled_tail(z), tail_by_fraction(z), 1e-15);
        }
    }

    #[test]
    fn the_ranges_meet() {
        for z in [0.5f64, 1.5, 2.5, 4.5] {
            // one step of the argument moves erfc by some 2 z dz
            let step = 2.0 * z * (z - z.next_down());
            for f in [erf, erfc, erf_xl, erfc_xl] {
                near(f(z.next_down()), f(z), 1.5e-15 + step);
            }
        }
        assert_eq!(erf(ERF_IS_ONE.next_down()), 1.0);
        assert_eq!(erfc(ERFC_IS_ZERO.next_down()), 0.0);
        near(erf(1e-10f64.next_down()), erf(1e-10), 5e-16);
    }

    #[test]
    fn the_square_is_exact() {
        for i in 1..2000u64 {
            let z = 28.0 * f64::from_bits(0x3FE0_0000_0000_0000 | (i * 0x1_2345_6789_ABCD) >> 12);
            // in whole units of the last place squared
            let (square, error) = square_and_error(z);
            let bits = |v: f64| i128::from(v.to_bits() & 0xF_FFFF_FFFF_FFFF | 0x10_0000_0000_0000);
            let place = |v: f64| i32::try_from(v.to_bits() >> 52).unwrap() - 1075;
            let shift = place(square) - 2 * place(z);
            let rest = bits(z) * bits(z) - (bits(square) << shift);
            let unit = f64::from_bits(u64::try_from(2 * place(z) + 1023).unwrap() << 52);
            assert_eq!(rest as f64 * unit, error, "{z:e}");
        }
    }

    #[test]
    fn the_flavours_part_only_far_out() {
        near(erfc_xl(1.0), erfc(1.0), 5e-16);
        // F6: NORM.DIST(-30, 0, 1, TRUE), and the true value
        let y = 30.0 * core::f64::consts::FRAC_1_SQRT_2;
        assert_eq!(format!("{:.14e}", 0.5 * erfc_xl(y)), "4.90671392714791e-198");
        assert_ne!(erfc(y).to_bits(), erfc_xl(y).to_bits());
    }
}
