// The continued fraction in `Sides::fraction` has the terms of Boost.Math 1.86.0,
// include/boost/math/special_functions/beta.hpp, `ibeta_fraction2_t`:
// https://raw.githubusercontent.com/boostorg/math/boost-1.86.0/include/boost/math/special_functions/beta.hpp
//
//  (C) Copyright John Maddock 2006.
//  Use, modification and distribution are subject to the
//  Boost Software License, Version 1.0. (See accompanying file
//  LICENSE_1_0.txt or copy at http://www.boost.org/LICENSE_1_0.txt)

//! The regularized incomplete beta function `I_x(a, b)` and its complement.
//!
//! Every distribution of the worksheet that is a beta in disguise (BETA, T, F, BINOM, NEGBINOM) and every inverse of one comes here.
//! The argument is first put on the side of the smaller tail, and then one of four forms answers: the power series, a series of the
//! other side, steps of 1 in `b`, or a continued fraction; beside the mean of very large parameters, a normal distribution does. The formulas
//! are those of the Digital Library of Mathematical Functions, sections 8.17 and 8.18. The limits between the forms are kept because Excel's
//! digits follow them; whose choice they were first is in the record `uo-calc.md`, "Origin of the numeric functions".

mod stirling;

use uo_jsnum::math::{abs, ceil, exp, log, max, min, sqrt};

use crate::horner::horner;
use crate::libm::{cr_log, two_prod, two_sum, xl_exp};
use crate::special::{erfc_xl, lgamma2p};
use crate::xlnum::{LogSum, deviance, expm1, ln_beta, log1p};
use stirling::{ATANH_REST, ln_gamma_rise, stirling_error};

/// `(I_x(a, b), 1 − I_x(a, b))`, a and b > 0. An x under 0 is taken as 0 and one over 1 as 1.
///
/// Parameters that are not positive and finite, and an x that is NaN, give NaN.
#[must_use]
pub fn beta_inc(x: f64, a: f64, b: f64) -> (f64, f64) {
    if x.is_nan() || !(a > 0.0 && a.is_finite() && b > 0.0 && b.is_finite()) {
        return (f64::NAN, f64::NAN);
    }
    if x <= 0.0 {
        return (0.0, 1.0);
    }
    if x >= 1.0 {
        return (1.0, 0.0);
    }
    if min(a, b) < f64::MIN_POSITIVE {
        // the reciprocal of a subnormal parameter is not finite; with one so near 0 the function no longer depends on x
        return (b / (a + b), a / (a + b));
    }
    if b == 1.0 {
        return power(a * cr_log(x));
    }
    if a == 1.0 {
        return swapped(power(b * log1p(-x)));
    }
    let from_here = Sides { x, y: 1.0 - x, a, b };
    let far = if min(a, b) <= 1.0 { x > 0.5 } else { !from_here.is_under(a, b) };
    if far { swapped(from_here.other().both()) } else { from_here.both() }
}

/// `(e^l, 1 − e^l)`, l ≤ 0.
fn power(l: f64) -> (f64, f64) {
    (xl_exp(l), -expm1(l))
}

fn swapped((p, q): (f64, f64)) -> (f64, f64) {
    (q, p)
}

/// A tail that was computed, and what is left to 1.
fn with_rest(tail: f64) -> (f64, f64) {
    if tail.is_nan() {
        return (tail, tail);
    }
    let tail = min(max(tail, 0.0), 1.0);
    (tail, 1.0 - tail)
}

/// The arguments of `I_x(a, b)`, with `y = 1 − x` as it was formed once. The other side, `I_y(b, a) = 1 − I_x(a, b)`, is
/// the same four numbers in another order.
#[derive(Clone, Copy)]
struct Sides {
    x: f64,
    y: f64,
    a: f64,
    b: f64,
}

/// Terms of the power series, at most.
const SERIES_TERMS: u32 = 10_000;

/// Terms of the series that the steps in `b` begin with, at most.
const START_TERMS: u32 = 11_000;

/// Levels of the continued fraction, at most.
const FRACTION_LEVELS: u32 = 100_000;

/// Where the change of a continued fraction from a level to the next is only rounding.
const SETTLED: f64 = 2.3e-16;

/// With both parameters over this, what the normal distribution leaves out is under some 1E−11 of the answer.
const NEARLY_NORMAL: f64 = 1e12;

/// With a parameter under this one tail may be so small that nothing of it is left in 1 less the other. (No t, F or binomial distribution has one.)
const TINY: f64 = 0.5;

/// Where the plain sum of logarithms and the helper's deviance begin to lose digits that count.
const LARGE: f64 = 1000.0;

/// With a sum of the parameters over this, the product of two factors of its size may be over the doubles.
const HUGE: f64 = 1e150;

const TWO_PI: f64 = 2.0 * core::f64::consts::PI;

impl Sides {
    fn other(self) -> Sides {
        Sides { x: self.y, y: self.x, a: self.b, b: self.a }
    }

    /// `(I, 1 − I)` by the form for these arguments.
    fn both(self) -> (f64, f64) {
        let Sides { x, y, a, b } = self;
        let small = min(a, b) <= 1.0;
        if a < TINY && a < b {
            // the upper tail is of the size of a
            return if b * x <= 1.0 { self.beside_one() } else { swapped(with_rest(self.other().fraction())) };
        }
        if self.series_is_short() {
            with_rest(self.series())
        } else if small && x >= 0.3 {
            swapped(with_rest(self.other().series()))
        } else if !small && b < 40.0 && x > 0.7 && (y >= 0.004 || b == ceil(b)) {
            with_rest(self.steps())
        } else if self.is_nearly_normal() {
            with_rest(self.nearly_normal())
        } else if self.is_under(a + 1.0, b + 1.0) {
            // where the fraction of this side is quick
            with_rest(self.fraction())
        } else {
            swapped(with_rest(self.other().fraction()))
        }
    }

    /// Whether the power series of this side takes few terms and loses no digits.
    fn series_is_short(self) -> bool {
        let Sides { x, a, b, .. } = self;
        let power_of = |base: f64| exp(a * log(base));
        if min(a, b) > 1.0 {
            b * x <= 0.7
        } else if max(a, b) > 1.0 {
            b <= 1.0 || (x < 0.1 && power_of(b * x) <= 0.7)
        } else {
            a >= min(0.2, b) || power_of(x) <= 0.9
        }
    }

    /// `x < u/(u+v)`. It is asked of the smaller of x and y: the other one is rounded, and with a parameter over 1E16 both sides of its
    /// comparison may be 1.
    fn is_under(self, u: f64, v: f64) -> bool {
        if self.x <= self.y { self.x < u / (u + v) } else { self.y > v / (u + v) }
    }

    /// Whether the parameters are so large that the fraction would take too many levels, some `√min(a, b)`: within a seventh of a standard deviation
    /// from the mean, and anywhere once a standard deviation is of the size of the rounding of x.
    fn is_nearly_normal(self) -> bool {
        let Sides { a, b, .. } = self;
        min(a, b) > NEARLY_NORMAL && (a + b > 1e25 || self.exponent() < 0.01)
    }

    /// `½·erfc(±√D) + e^−D·(b−a)/(3·√(2π·a·b·n))`, n = a + b, D as in [`Sides::exponent`] and the root under 0 when x is over the mean: the first
    /// terms of DLMF 8.18.9, with `c₀` at the mean, `(1−2x₀)/(3·√(x₀(1−x₀)))` for `x₀ = a/n`. What is left out is of the size of 1/a or 1/b.
    fn nearly_normal(self) -> f64 {
        let Sides { a, b, .. } = self;
        let n = a + b;
        let d = self.exponent();
        let root = if self.gap() < 0.0 { -sqrt(d) } else { sqrt(d) };
        let skew = (b - a) / n / (3.0 * sqrt(a / n) * sqrt(b / n) * sqrt(TWO_PI * n));
        0.5 * erfc_xl(root) + xl_exp(-d) * skew
    }

    /// `D(a, nx) + D(b, ny)`, half the square of the distance to the mean in standard deviations.
    fn exponent(self) -> f64 {
        let (of_a, of_b) = self.distances();
        of_a + of_b
    }

    /// `a − nx`, which is also `ny − b`: how far x is from the mean, over 0 under it.
    ///
    /// It is formed from the smaller of x and y, which is the exact one (the other one is 1 less it, rounded), with what the sum n and the
    /// product lose. Formed from the larger one, with b = 1E30 beside a = 1E15, its rounding alone would be a million standard deviations.
    fn gap(self) -> f64 {
        if self.x > self.y {
            return -self.other().gap();
        }
        let (n, of_sum) = two_sum(self.a, self.b);
        let (mean, of_product) = two_prod(n, self.x);
        // (the parts of a number over 1E299 are not finite, and there is no telling what was lost)
        let lost = of_product + of_sum * self.x;
        self.a - mean - if lost.is_finite() { lost } else { 0.0 }
    }

    /// `D(a, nx)` and `D(b, ny)`.
    fn distances(self) -> (f64, f64) {
        let Sides { x, y, a, b } = self;
        let n = a + b;
        let gap = self.gap();
        (distance(a, n, x, gap), distance(b, n, y, -gap))
    }

    /// `ab/(a+b)`. When a is so far under b that their quotient is no normal number, it is a.
    fn product_over_sum(self) -> f64 {
        let Sides { a, b, .. } = self;
        let part = a / (a + b);
        if part >= f64::MIN_POSITIVE { part * b } else { a }
    }

    /// `I_x(a, b)` by its power series (DLMF 8.17.7).
    fn series(self) -> f64 {
        self.series_factor().exp() * ((1.0 + self.series_rest()) / self.a)
    }

    /// `(I, 1 − I)` for an a under 1/2 that is also under b, `b·x ≤ 1`: the same series by its logarithm, `I = e^L`, `1 − I = 1 − e^L`.
    ///
    /// `a·B(a, b)` is `Γ(a+1)·Γ(b)/Γ(a+b)`, so L is `a·ln x + ln(Γ(a+b)/Γ(b)) − ln Γ(1+a) + ln(1 + rest)`. Each term is of the size of a and is formed
    /// without a difference of larger ones, so the upper tail has its digits however small it is. The two logarithms that a multiplies are taken as one:
    /// with x near 1/b they would cancel.
    fn beside_one(self) -> (f64, f64) {
        let Sides { x, a, b, .. } = self;
        let (rise, m) = ln_gamma_rise(b, a);
        // (a product under the normal numbers has lost digits)
        let ln_xm = if x * m >= f64::MIN_POSITIVE { cr_log(x * m) } else { cr_log(x) + cr_log(m) };
        let l = LogSum::new(a * ln_xm).plus(rise).plus(-lgamma2p(a)).plus(log1p(a)).plus(log1p(self.series_rest()));
        (l.exp(), -expm1(l.sum))
    }

    /// The terms of that series after its 1.
    ///
    /// The sum is the hypergeometric function `F(a, 1−b; a+1; x)`, so the quotient of two neighbouring terms is read off its definition (DLMF
    /// 15.2.1): `(a+n−1)(n−b)x/((a+n)n)`. The terms after the 1 are added apart from it, which keeps their digits when a is tiny.
    fn series_rest(self) -> f64 {
        let Sides { x, a, b, .. } = self;
        let mut term = a / (a + 1.0) * ((1.0 - b) * x);
        let mut rest = term;
        // where this is called |n−b|·x/n is under 1 for every n > 1, so the terms fall, and one that changes nothing is followed by none that does
        for n in 2..=SERIES_TERMS {
            let n = f64::from(n);
            term *= (n - b) * x / n * ((a + (n - 1.0)) / (a + n));
            let next = rest + term;
            if next == rest {
                break;
            }
            rest = next;
        }
        rest
    }

    /// The logarithm of `x^a/B(a, b)`.
    ///
    /// Of large parameters the two logarithms are large and nearly cancel; there it is the density of the fraction without its y^b, which is near 1
    /// because b·x is under 0.7.
    fn series_factor(self) -> LogSum {
        let Sides { x, a, b, .. } = self;
        if min(a, b) > 1.0 && max(a, b) > LARGE {
            self.ln_density().plus(-b * log1p(-x)).plus(0.5 * cr_log(self.product_over_sum() / TWO_PI))
        } else {
            LogSum::new(a * cr_log(x)).plus(-ln_beta(a, b))
        }
    }

    /// From `c`, the part of `b` in (0, 1], up to `b` in steps of 1. Each step adds a positive term (DLMF 8.17.21):
    /// `I_x(a, c+1) = I_x(a, c) + x^a·y^c/(c·B(a, c))`.
    fn steps(self) -> f64 {
        let Sides { y, a, b, .. } = self;
        let count = ceil(b) - 1.0;
        let c = b - count;
        // x is over 0.7, and may be the rounded 1 − y
        let ln_x = log1p(-y);
        let (start, first) = if c == 1.0 {
            let whole = xl_exp(a * ln_x);
            (whole, a * y * whole)
        } else {
            let l = LogSum::new(a * ln_x).plus(c * cr_log(y)).plus(-ln_beta(a, c));
            let common = l.exp();
            (common / a * self.start_series(c), common / c)
        };
        // Excel has 0 where the first term is under the range of a double, though the sum may not be: so the terms start from it, and
        // it is not left in the logarithm
        let (mut term, mut sum, mut i) = (first, start + first, 0.0);
        while i + 1.0 < count {
            term *= (a + c + i) * y / (c + 1.0 + i);
            sum += term;
            i += 1.0;
        }
        sum
    }

    /// `1 + s₀ + s₀s₁ + ...`, `sᵢ = (a+c+i)·x/(a+1+i)`: with `x^a·y^c/(a·B(a, c))` it is `I_x(a, c)` (DLMF 8.17.8).
    fn start_series(self, c: f64) -> f64 {
        let Sides { x, a, .. } = self;
        let (mut term, mut sum, mut i) = (1.0, 1.0, 0.0);
        for _ in 0..START_TERMS {
            term *= (a + c + i) * x / (a + 1.0 + i);
            let next = sum + term;
            if next == sum {
                break;
            }
            sum = next;
            i += 1.0;
        }
        sum
    }

    /// `I = W/(B₀ + A₁/(B₁ + A₂/(B₂ + ...)))`, the even part of DLMF 8.17.22.
    ///
    /// With `Pₘ/Qₘ` the value up to the level m, both follow `Zₘ = Bₘ·Zₘ₋₁ + Aₘ·Zₘ₋₂`. Only the growths `p = Pₘ/Pₘ₋₁` and `q = Qₘ/Qₘ₋₁`
    /// are kept (`p = Bₘ + Aₘ/p`, the same for q), so nothing overflows, and a level changes the value by `p/q`. This is the modified method
    /// of Lentz. NaN when the levels do not suffice.
    fn fraction(self) -> f64 {
        let Sides { x, y, a, b } = self;
        let density = self.density();
        if density == 0.0 {
            // so far from the mean the levels may be over the doubles
            return 0.0;
        }
        // a·y − b·x + 1: the distance to the mean. With x < (a+1)/(n+2) it is over 0; where the rounding of that quotient lets an x through that is
        // over it, it is a little under 0, and the fraction holds as well. (Only a 0 would end it.)
        let gap = if max(a, b) > LARGE { self.gap() } else { a * y - b * x };
        let ahead = if gap == -1.0 { f64::EPSILON } else { gap + 1.0 };
        // `u·v/w`, in the order that stays inside the doubles
        let huge = a + b > HUGE;
        let part_of = |u: f64, v: f64, w: f64| if huge { u / w * v } else { u * v / w };
        let mut p = part_of(a, ahead, a + 1.0);
        let mut q = f64::INFINITY;
        let mut value = p;
        let mut m = 0.0;
        for _ in 0..FRACTION_LEVELS {
            m += 1.0;
            // the small whole numbers first: a may be 1E−5
            let below = a + (2.0 * m - 1.0);
            let above = a + (2.0 * m + 1.0);
            let (before, sum) = (a + (m - 1.0), a + b + (m - 1.0));
            let (part, rest) = if huge {
                ((b - m) * x * m / below, before / below * (sum * x))
            } else {
                (m * (b - m) * x / below, before * sum * x / below)
            };
            let over = rest * part;
            let level = m + part + part_of(a + m, ahead + m * (1.0 + y), above);
            p = level + over / p;
            q = level + over / q;
            let change = p / q;
            value *= change;
            if abs(change - 1.0) <= SETTLED {
                return density / value;
            }
            if change.is_nan() {
                break;
            }
        }
        f64::NAN
    }

    /// `W = x^a·y^b/B(a, b)`, by Stirling's formula with its errors apart, so that the large logarithms cancel on paper:
    /// `√(ab/(2πn))·exp(S(n) − S(a) − S(b) − D(a, nx) − D(b, ny))`, n = a + b.
    fn density(self) -> f64 {
        self.ln_density().exp() * sqrt(self.product_over_sum() / TWO_PI)
    }

    /// The exponent of that formula.
    fn ln_density(self) -> LogSum {
        let Sides { a, b, .. } = self;
        let n = a + b;
        let (of_a, of_b) = self.distances();
        LogSum::new(-of_a).plus(-of_b).plus(-stirling_error(a)).plus(-stirling_error(b)).plus(stirling_error(n))
    }
}

/// `D(u, m) = u·ln(u/m) + m − u` for `m = n·share`, with `gap = u − m`. Over 1000 the helper's form loses digits to cancellation; with
/// `v = (u−m)/(u+m)`, `ln(u/m)` is `2·atanh(v)`, and the terms of the first degree cancel on paper: `D = (u−m)·v + 2u·(v³/3 + v⁵/5 + ...)`.
fn distance(u: f64, n: f64, share: f64, gap: f64) -> f64 {
    let m = n * share;
    if !(u / m).is_normal() {
        // u is nothing beside m, or m beside u: the quotient or m itself is under the doubles, the three logarithms are not
        return u * (cr_log(u) - cr_log(n) - cr_log(share)) + m - u;
    }
    let v = gap / (u + m);
    if (u <= LARGE && m <= LARGE) || abs(v) > 0.2 {
        return deviance(u, m);
    }
    let square = v * v;
    gap * v + 2.0 * u * (v * square * horner(square, &ATANH_REST))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn near(got: f64, want: f64, tolerance: f64) {
        assert!((got - want).abs() <= tolerance * want.abs(), "{got:e} {want:e}");
    }

    #[test]
    fn polynomials() {
        // I_x(2, 3) = 6x² − 8x³ + 3x⁴
        near(beta_inc(0.25, 2.0, 3.0).0, 0.26171875, 1e-15);
        near(beta_inc(0.25, 2.0, 3.0).1, 0.73828125, 1e-15);
        near(beta_inc(0.75, 3.0, 2.0).1, 0.26171875, 1e-15);
        near(beta_inc(0.25, 3.0, 1.0).0, 0.015625, 1e-15);
        near(beta_inc(0.25, 1.0, 2.0).1, 0.5625, 1e-15);
    }

    #[test]
    fn no_parameters_no_answer() {
        for (x, a, b) in [(f64::NAN, 1.0, 1.0), (0.5, 0.0, 1.0), (0.5, 1.0, -1.0), (0.5, f64::NAN, 2.0), (0.5, 2.0, f64::INFINITY)] {
            assert!(beta_inc(x, a, b).0.is_nan() && beta_inc(x, a, b).1.is_nan(), "{x} {a} {b}");
        }
    }

    #[test]
    fn subnormal_parameters() {
        for x in [1e-300, 0.3, 0.999] {
            assert_eq!(beta_inc(x, 5e-324, 5e-324), (0.5, 0.5));
            assert_eq!(beta_inc(x, 5e-324, 2.5).0, 1.0);
            assert_eq!(beta_inc(x, 1e17, 5e-324).0, 0.0);
        }
    }

    /// Where two forms can both answer, they agree.
    #[test]
    fn forms_agree() {
        for (x, a, b) in [(0.72f64, 12.5, 7.25), (0.75, 8.0, 3.0), (0.8, 60.5, 20.5), (0.71, 3.3, 2.2), (0.9, 1.5, 1.5)] {
            let s = Sides { x, y: 1.0 - x, a, b };
            let p = 1.0 - s.other().fraction();
            near(s.steps(), p, 2e-14);
            // (the series alternates: of large parameters it loses digits)
            assert!(a > 20.0 || abs(1.0 - s.other().series() - p) < 2e-14, "{x} {a} {b}");
        }
        for (x, a, b) in [(0.001, 2.5, 600.0), (0.0002, 5.5, 3000.0), (0.0001, 30.5, 6000.0)] {
            let s = Sides { x, y: 1.0 - x, a, b };
            near(s.series(), s.fraction(), 1e-13);
        }
    }

    /// With one tiny parameter the smaller tail is of its size, and has all its digits (values: 60 digits; more of them in `tests/numerics.rs`).
    #[test]
    fn small_tail_of_a_tiny_parameter() {
        near(beta_inc(0.85, 3.0, 1e-6).0, 6.858_701_219_899_88e-7, 4e-15);
        near(beta_inc(0.85, 3.0, 1e-10).0, 6.858_699_848_995_917e-11, 4e-15);
        near(beta_inc(0.105_263_157_924_972_16, 3.2e-10, 7.5).1, 1.031_144_087_199_661_8e-10, 4e-15);
        // from both sides of b·x = 1, where the series gives way to the fraction, and of the largest a that goes here
        for a in [1e-250, 1e-9, 0.01, 0.3] {
            for b in [2.5, 30.0, 1e8] {
                let (p, q) = (beta_inc((1.0 - 1e-15) / b, a, b), beta_inc((1.0 + 1e-15) / b, a, b));
                near(p.1, q.1, 5e-14);
            }
        }
        for (x, b) in [(0.001, 3.0), (0.4, 0.9), (0.01, 200.0)] {
            near(beta_inc(x, 0.5 - 1e-16, b).1, beta_inc(x, 0.5, b).1, 1e-14);
        }
    }

    /// Where the distance to the mean and the 1 of the fraction cancel, its first level is near 0, of either sign.
    #[test]
    fn first_level_near_zero() {
        for (x, a, b, upper) in [
            (3.377_665_756_309_801e-5, 999_999_999_999.999_9, 2.960_524_502_684_745_6e16, 0.499_999_468_037_623),
            (0.212_765_957_447_517_72, 3e11, 1.11e12, 0.499_999_021_898_873_6),
            (3.377_693_711_072_08e-5, 1e10, 2.9605e14, 0.499_994_680_770_521_17),
            (1.522_092_621_501_617e-5, 578_403.0, 3.8e10, 0.499_300_587_946_282_95),
        ] {
            near(beta_inc(x, a, b).1, upper, 3e-15 + 5e-19 * sqrt(a));
        }
    }

    /// Excel's answer where the first of the steps is under the doubles.
    #[test]
    fn underflow_of_the_first_step() {
        assert_eq!(beta_inc(0.7363, 2621.0, 37.3), (0.0, 1.0));
    }

    /// The two branches of the deviance meet.
    #[test]
    fn distance_beside_the_limit() {
        let u = 1000.0 + 1e-9;
        for m in [990.0, 1100.0, 810.0] {
            near(distance(u, m, 1.0, u - m), deviance(u, m), 1e-13);
        }
        near(distance(3e9, 1e9, 1.0, 2e9), 3e9 * cr_log(3.0) - 2e9, 1e-15);
        assert_eq!(distance(1e17, 1e17, 1.0, 0.0), 0.0);
        // a quotient under the doubles, and a mean under them
        near(distance(1e-300, 1e25, 0.9, -0.9e25), 0.9e25, 1e-15);
        near(distance(1e-5, 1.0, 1e-320, 1e-5), 1e-5 * (cr_log(1e-5) - cr_log(1e-320) - 1.0), 1e-13);
    }

    /// Where the fraction would not end, and where 1 − x is rounded to 1: always an answer, and on the right side (values: `tests/numerics.rs`).
    #[test]
    fn very_large_parameters() {
        for n in [1e13, 1e15, 1e18, 1e30, 1e100, 1e150] {
            assert_eq!(beta_inc(0.5, n, n), (0.5, 0.5), "{n:e}");
            assert!(beta_inc(0.25, n, 3.0 * n).0.is_finite() && beta_inc(0.7, n, 0.5 * n).0.is_finite(), "{n:e}");
        }
        assert_eq!(beta_inc(5e-17, 1.5, 1e18).0, 1.0);
        assert_eq!(beta_inc(5e-17, 40.0, 1e19).0, 1.0);
        // from both sides of the limit of the fraction and of the normal distribution
        let sd = 0.5 / sqrt(2e13);
        let mut last = 0.0;
        for i in -40..=40 {
            let p = beta_inc(0.5 + f64::from(i) * 0.01 * sd, 1e13, 1e13).0;
            assert!(p > last, "{i}: {p:e} after {last:e}");
            last = p;
        }
    }

    /// Any size of the parameters: an answer inside [0, 1], and the two of them are 1 together. Over 1E299 the products overflow, and
    /// NaN will do.
    #[test]
    fn large_parameters_end() {
        let sizes = [1e-300, 1e-17, 1e-5, 0.3, 1.0, 1.5, 39.5, 1000.5, 1e6, 1e10, 1e13, 1e17, 1e300];
        for a in sizes {
            for b in sizes {
                let mean = a / (a + b);
                for x in [1e-300, 1e-10, 0.1, mean * (1.0 - 1e-9), mean, mean * (1.0 + 1e-9), 0.7, 0.999] {
                    let (p, q) = beta_inc(x, a, b);
                    let inside = |v: f64| (0.0..=1.0).contains(&v);
                    assert!(a + b > 1e299 || (inside(p) && inside(q)), "{x:e} {a:e} {b:e}: {p:e} {q:e}");
                    assert!(p.is_nan() || (p + q - 1.0).abs() <= 4.5e-16, "{x:e} {a:e} {b:e}: {p:e} {q:e}");
                }
            }
        }
    }
}
