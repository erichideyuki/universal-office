//! The hypergeometric distribution: `x` marked ones in a sample of `n`, taken without return from `pop` things of which `m` are marked.
//!
//! The arguments are whole numbers that the caller has checked: 0 ≤ n, m ≤ pop < 2³¹ − 1, pop ≥ 1, x ≥ 0.

use uo_jsnum::math::{floor, max, min};

use crate::xlnum::binomial_density;

/// Terms added on each side, at most.
const TERMS: u32 = 1_000_000;

/// In a sum, one density of so many comes from the three binomials, and the others from their neighbour: the errors of the quotients do not
/// pile up, and the cost of the logarithms is shared.
const BLOCK: u32 = 16;

/// The arguments that do not change along a sum, with what depends only on them.
struct Draw {
    n: f64,
    m: f64,
    others: f64,
    /// Any p in (0, 1) gives the same density; with n/pop the three binomial densities are near their largest.
    p: f64,
    whole: f64,
    lowest: f64,
    highest: f64,
    mean: f64,
}

impl Draw {
    fn new(n: f64, m: f64, pop: f64) -> Draw {
        let p = n / pop;
        // with n = 0 or n = pop there is a single value of x, and p is no probability to work with
        let whole = if 0.0 < p && p < 1.0 { binomial_density(n, pop, p) } else { 1.0 };
        Draw { n, m, others: pop - m, p, whole, lowest: max(0.0, n - pop + m), highest: min(n, m), mean: n / pop * m }
    }

    /// The marked and the others are two binomial samples, and n is their sum:
    /// `b(x; m, p)/b(n; pop, p)·b(n−x; pop−m, p)`. In this order more of Excel's answers are met to the last bit than in the two others.
    /// x is from the lowest to the highest value.
    fn density(&self, x: f64) -> f64 {
        if self.lowest == self.highest {
            return 1.0;
        }
        binomial_density(x, self.m, self.p) / self.whole * binomial_density(self.n - x, self.others, self.p)
    }

    /// The density at x + 1 over the one at x, by the binomial coefficients: `C(m, x+1)/C(m, x) = (m−x)/(x+1)`, and so for the others.
    fn growth(&self, x: f64) -> f64 {
        (self.m - x) * (self.n - x) / ((x + 1.0) * (self.others - self.n + x + 1.0))
    }

    /// The first value from `from` to `to` with a density over 0, or `to`. Up to the mean they rise, so the zeros are at the start.
    fn first_seen(&self, from: f64, to: f64) -> f64 {
        let (mut unseen, mut seen) = (from, to);
        if self.density(from) > 0.0 {
            return from;
        }
        // (the distance is under 2^31)
        for _ in 0..32 {
            if seen - unseen <= 1.0 {
                break;
            }
            let middle = floor((unseen + seen) / 2.0);
            if self.density(middle) > 0.0 {
                seen = middle;
            } else {
                unseen = middle;
            }
        }
        seen
    }

    /// The sum of the densities from `first` upwards to `last`.
    ///
    /// It goes from a density to the next by their quotient, and starts again from the binomials every [`BLOCK`] terms, or at each
    /// one while they are under the normal numbers.
    ///
    /// Two groups of terms are left out, which would not change the sum: the zeros at the start, and those over the mean, where the densities
    /// fall, from the first one that is too small for the sum. A standard deviation is at most √(pop/16) = 11,600, and a density is 0
    /// farther than 39 of them from the mean: whatever the arguments, the limit of terms is not reached.
    fn sum(&self, first: f64, last: f64) -> f64 {
        let mut x = if first < self.mean { self.first_seen(first, min(floor(self.mean), last)) } else { first };
        let (mut sum, mut term) = (0.0, 0.0);
        for i in 0..TERMS {
            if x > last {
                break;
            }
            term = if i % BLOCK != 0 && term >= f64::MIN_POSITIVE { term * self.growth(x - 1.0) } else { self.density(x) };
            let next = sum + term;
            if next == sum && x > self.mean + 1.0 {
                break;
            }
            sum = next;
            x += 1.0;
        }
        sum
    }
}

/// The probability of exactly `x` marked ones in the sample.
#[must_use]
pub(super) fn hypergeometric_density(x: f64, n: f64, m: f64, pop: f64) -> f64 {
    let draw = Draw::new(n, m, pop);
    if x < draw.lowest || x > draw.highest { 0.0 } else { draw.density(x) }
}

/// The probability of at most `x` marked ones in the sample: the smaller side is the one that is added up, as in Excel.
#[must_use]
pub(super) fn hypergeometric_cdf(x: f64, n: f64, m: f64, pop: f64) -> f64 {
    let draw = Draw::new(n, m, pop);
    if x < draw.lowest {
        return 0.0;
    }
    if x >= draw.highest {
        return 1.0;
    }
    let lower = draw.sum(draw.lowest, x);
    if lower < 0.5 { lower } else { max(1.0 - draw.sum(x + 1.0, draw.highest), 0.0) }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn near(got: f64, want: f64, tolerance: f64) {
        assert!((got - want).abs() <= tolerance * want, "{got:e} {want:e}");
    }

    #[test]
    fn by_counting() {
        // 2 of 3 from 5 with 2 marked: C(2,2)·C(3,1)/C(5,3)
        near(hypergeometric_density(2.0, 3.0, 2.0, 5.0), 0.3, 1e-15);
        near(hypergeometric_cdf(1.0, 3.0, 2.0, 5.0), 0.7, 1e-15);
        near(hypergeometric_cdf(0.0, 3.0, 2.0, 5.0), 0.1, 1e-15);
    }

    #[test]
    fn outside_and_single_values() {
        assert_eq!(hypergeometric_density(3.0, 3.0, 2.0, 5.0), 0.0);
        assert_eq!(hypergeometric_density(0.0, 4.0, 2.0, 5.0), 0.0);
        assert_eq!(hypergeometric_cdf(0.0, 4.0, 2.0, 5.0), 0.0);
        assert_eq!(hypergeometric_cdf(2.0, 4.0, 2.0, 5.0), 1.0);
        for (x, n, m) in [(0.0, 0.0, 2.0), (2.0, 5.0, 2.0), (0.0, 3.0, 0.0), (3.0, 3.0, 5.0)] {
            assert_eq!(hypergeometric_density(x, n, m, 5.0), 1.0);
            assert_eq!(hypergeometric_cdf(x, n, m, 5.0), 1.0);
        }
    }

    /// The sum without the terms that do not count, and with most of the others from their neighbour, is the plain one.
    #[test]
    fn what_is_left_out_changes_nothing() {
        for (x, n, m, pop) in
            [(900.0, 20_000.0, 3000.0, 60_000.0), (1000.0, 20_000.0, 3000.0, 60_000.0), (2900.0, 9000.0, 9000.0, 20_000.0)]
        {
            let draw = Draw::new(n, m, pop);
            let plain = |first: f64, last: f64| {
                let (mut sum, mut at) = (0.0, first);
                while at <= last {
                    sum += draw.density(at);
                    at += 1.0;
                }
                sum
            };
            near(draw.sum(0.0, x), plain(0.0, x), 5e-13);
            near(draw.sum(x + 1.0, draw.highest), plain(x + 1.0, draw.highest), 5e-13);
        }
    }

    /// Long sums, against the quotient of whole numbers.
    #[test]
    fn long_sums() {
        near(hypergeometric_cdf(480.0, 1000.0, 5000.0, 10_000.0), 9.679_011_140_011_744e-2, 2e-14);
        near(hypergeometric_cdf(500.0, 1000.0, 5000.0, 10_000.0), 5.132_947_149_806_47e-1, 2e-14);
        near(hypergeometric_cdf(3591.0, 4825.0, 5673.0, 7297.0), 1.566_046_670_248_211_3e-22, 2e-13);
        near(hypergeometric_cdf(489.0, 568.0, 2531.0, 2857.0), 2.347_777_446_606_405_5e-2, 2e-14);
    }

    /// n and m are half of the population, so x and n − x are alike: with an odd n, x under the half has the probability 1/2.
    #[test]
    fn largest_population() {
        let (half, pop) = (1_073_741_823.0, 2_147_483_646.0);
        let middle = 536_870_911.0;
        near(hypergeometric_cdf(middle, half, half, pop), 0.5, 1e-13);
        assert!(hypergeometric_cdf(middle + 1e6, half, half, pop) > 0.999_999);
        assert!(hypergeometric_cdf(middle - 1e6, half, half, pop) < 1e-300);
    }
}
