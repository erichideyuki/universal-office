//! The numeric helpers of Excel's statistical, financial and combinatorial functions, bit for bit where they could be
//! told apart: each was found by asking Excel 365 for thousands of values and keeping the one algorithm that gives all of
//! them (record `uo-calc.md`, "Excel's numeric helpers"). The incomplete gamma and beta functions ([`gamma_inc`],
//! [`beta_inc`]) are in files of their own.
//!
//! The sums of logarithms ([`LogSum`]) keep the rounding error of each addition, as Excel does: without it an exponent
//! near −700 loses three digits of the density.

mod beta_inc;
mod gamma_inc;

pub use beta_inc::beta_inc;
pub use gamma_inc::gamma_inc;

use uo_jsnum::math::{abs, max, sqrt};

use crate::libm::{cr_log, xl_exp};
use crate::special::{erfc_xl, lgamma};

const TWO_PI: f64 = 2.0 * core::f64::consts::PI;
/// `1/√(2π)`.
pub const INV_SQRT_2PI: f64 = 0.398_942_280_401_432_7;
/// `ln √(2π)`.
const LN_SQRT_2PI: f64 = 0.918_938_533_204_672_8;
/// `ln √(4π)`.
const LN_SQRT_4PI: f64 = 1.265_512_123_484_645_4;

/// Terms of the series of `atanh` (|v| ≤ 0.24: the last one is under 1E−20).
const ATANH_TERMS: u32 = 20;

/// `atanh(v)` for |v| ≤ 0.24, by its series: `v + v·s`.
fn atanh_series(v: f64) -> f64 {
    let z = v * v;
    let mut s = 0.0;
    let mut k = ATANH_TERMS;
    while k > 0 {
        s = (s + 1.0 / f64::from(2 * k + 1)) * z;
        k -= 1;
    }
    v + v * s
}

/// `ln(1 + x)`.
#[must_use]
pub fn log1p(x: f64) -> f64 {
    if abs(x) < 0.375 { 2.0 * atanh_series(x / (2.0 + x)) } else { cr_log(1.0 + x) }
}

/// `e^x − 1`; under 1 it is corrected by the logarithm of the rounded `e^x`.
#[must_use]
pub fn expm1(x: f64) -> f64 {
    let u = xl_exp(x);
    if abs(x) >= 1.0 {
        return u - 1.0;
    }
    if u == 1.0 { x } else { (u - 1.0) * x / cr_log(u) }
}

/// The standard normal distribution.
#[must_use]
pub fn normal_cdf(x: f64) -> f64 {
    0.5 * erfc_xl(-x * core::f64::consts::FRAC_1_SQRT_2)
}

/// A sum of the terms of a logarithm with the rounding errors of its additions.
#[derive(Clone, Copy, Debug)]
pub struct LogSum {
    sum: f64,
    lost: f64,
}

impl LogSum {
    #[must_use]
    pub fn new(first: f64) -> LogSum {
        LogSum { sum: first, lost: 0.0 }
    }

    /// Adds a term.
    #[must_use]
    pub fn plus(self, x: f64) -> LogSum {
        let sum = self.sum + x;
        let b = sum - self.sum;
        LogSum { sum, lost: self.lost + ((self.sum - (sum - b)) + (x - b)) }
    }

    /// `1 + lost`; an infinite term leaves no error to correct.
    fn correction(self) -> f64 {
        if self.lost.is_finite() { 1.0 + self.lost } else { 1.0 }
    }

    /// `e^sum`.
    #[must_use]
    pub fn exp(self) -> f64 {
        xl_exp(self.sum) * self.correction()
    }

    /// `e^sum / d`.
    #[must_use]
    pub fn exp_over(self, d: f64) -> f64 {
        xl_exp(self.sum) * (self.correction() / d)
    }
}

/// `a·ln x − x − ln Γ(a + 1)` to the power of e, each rounding error corrected on its own.
fn direct_density(a: f64, x: f64) -> f64 {
    let first = LogSum::new(a * cr_log(x)).plus(-x);
    let all = LogSum { sum: first.sum, lost: 0.0 }.plus(-gammaln(a + 1.0));
    xl_exp(all.sum) * first.correction() * all.correction()
}

/// Coefficients of Stirling's series, `B₂ₖ / (2k(2k − 1))`.
const STIRLING: [f64; 10] = [
    1.0 / 12.0,
    -1.0 / 360.0,
    1.0 / 1260.0,
    -1.0 / 1680.0,
    1.0 / 1188.0,
    -691.0 / 360_360.0,
    1.0 / 156.0,
    -3617.0 / 122_400.0,
    43867.0 / 244_188.0,
    -174_611.0 / 125_400.0,
];

/// Stirling's error of the integers 1 to 6, with the 16 decimals Excel has.
const STIRLING_ERROR: [f64; 6] = [
    0.081_061_466_795_327_2,
    0.041_340_695_955_409_2,
    0.027_677_925_684_998_3,
    0.020_790_672_103_765_0,
    0.016_644_691_189_821_1,
    0.013_876_128_823_070_7,
];

fn stirling_series(x: f64) -> f64 {
    let z = 1.0 / (x * x);
    let mut s = 0.0;
    for &c in STIRLING.iter().rev() {
        s = s * z + c;
    }
    s / x
}

/// `ln Γ(a + 1) − ln(√(2πa)·(a/e)^a)`, a > 0: the series from 6 on, and under it one step at a time.
#[must_use]
pub fn stirling_error(a: f64) -> f64 {
    if let Some(i) = uo_jsnum::conv::js_index(a - 1.0, STIRLING_ERROR.len()) {
        return STIRLING_ERROR[i];
    }
    let (mut a, mut t) = (a, 0.0);
    // at most 7 steps
    while a <= 6.0 {
        t += (a + 0.5) * log1p(1.0 / a) - 1.0;
        a += 1.0;
    }
    t + stirling_series(a)
}

/// `ln Γ(x)`, x > 0.
#[must_use]
pub fn gammaln(x: f64) -> f64 {
    if x >= 8.0 && x.is_finite() {
        return (x - 0.5) * cr_log(x) - x + LN_SQRT_2PI + stirling_series(x);
    }
    if (3.0..8.0).contains(&x) {
        let (mut y, mut prod) = (x, 1.0);
        while y >= 3.0 {
            y -= 1.0;
            prod *= y;
        }
        return lgamma(y) + cr_log(prod);
    }
    lgamma(x)
}

/// The deviance `x·ln(x/m) + m − x` (C. Loader, Fast and Accurate Computation of Binomial Probabilities, 2000); near `x = m` by the series, without cancellation.
#[must_use]
pub fn deviance(x: f64, m: f64) -> f64 {
    let d = x - m;
    if abs(d) <= 0.2 * (x + m) {
        let v = d / (x + m);
        return d * v + 2.0 * (x * atanh_series(v) - x * v);
    }
    x * cr_log(x / m) - d
}

/// `x^a·e^−x / Γ(a + 1)`, a > 0 and x > 0: the Poisson density of `a` with the mean `x`, a real too.
#[must_use]
pub fn poisson_density(a: f64, x: f64) -> f64 {
    if x <= 1.1 || a <= 1.0 {
        return direct_density(a, x);
    }
    xl_exp(-stirling_error(a) - deviance(a, x)) / sqrt(TWO_PI * a)
}

/// The density of the gamma distribution, x > 0.
#[must_use]
pub fn gamma_density(x: f64, a: f64, b: f64) -> f64 {
    a / x * poisson_density(a, x / b)
}

/// The logarithm of `Γ(n+1)/(Γ(k+1)Γ(n−k+1))·p^k·q^(n−k)`, 0 < k < n.
#[must_use]
pub fn ln_binomial_density(k: f64, n: f64, p: f64, q: f64) -> LogSum {
    let m = n - k;
    let core = stirling_error(n) - stirling_error(k) - deviance(k, n * p) - stirling_error(m) - deviance(m, n * q);
    LogSum::new(core).plus(0.5 * cr_log(n)).plus(-0.5 * cr_log(k)).plus(-0.5 * cr_log(m)).plus(-LN_SQRT_2PI)
}

/// The binomial density, 0 ≤ k ≤ n integers and 0 < p < 1.
#[must_use]
pub fn binomial_density(k: f64, n: f64, p: f64) -> f64 {
    if k == 0.0 {
        return xl_exp(n * log1p(-p));
    }
    if k == n {
        return xl_exp(n * cr_log(p));
    }
    ln_binomial_density(k, n, p, 1.0 - p).exp()
}

/// `ln B(a, b)`, a and b > 0, bit for bit on 81 pairs. Over 8 the large terms of Stirling's formula cancel on paper.
#[must_use]
pub fn ln_beta(a: f64, b: f64) -> f64 {
    let (lo, hi) = if a < b { (a, b) } else { (b, a) };
    let n = lo + hi;
    if hi <= 8.0 {
        return gammaln(lo) + (gammaln(hi) - gammaln(n));
    }
    let r = log1p(lo / hi);
    let c = stirling_error(hi) - stirling_error(n);
    if lo <= 8.0 {
        return gammaln(lo) + c + 0.5 * r + lo - lo * cr_log(n) - hi * r;
    }
    -lo * cr_log(1.0 + hi / lo) - hi * r + LN_SQRT_2PI + c + stirling_error(lo) - 0.5 * cr_log(lo * hi / n)
}

/// The density of the beta distribution, 0 < x < 1.
#[must_use]
pub fn beta_density(x: f64, a: f64, b: f64) -> f64 {
    if a == 1.0 && b == 1.0 {
        return 1.0;
    }
    if a == 1.0 {
        return LogSum::new((b - 1.0) * log1p(-x)).plus(cr_log(b)).exp();
    }
    if b == 1.0 {
        return LogSum::new((a - 1.0) * cr_log(x)).plus(cr_log(a)).exp();
    }
    // (with a parameter of 1E+17 the other one is lost in their sum)
    if a > 1.0 && b > 1.0 && a + b - 2.0 > max(a, b) - 1.0 {
        return ln_binomial_density(a - 1.0, a + b - 2.0, x, 1.0 - x).plus(cr_log(a + b - 1.0)).exp();
    }
    LogSum::new((a - 1.0) * cr_log(x)).plus((b - 1.0) * log1p(-x)).plus(-ln_beta(a, b)).exp()
}

/// The density of the negative binomial distribution: `f ≥ 0` failures before the success `s ≥ 1`.
#[must_use]
pub fn negative_binomial_density(f: f64, s: f64, p: f64) -> f64 {
    if f == 0.0 {
        return xl_exp(s * cr_log(p));
    }
    p / (f + s) * beta_density(p, s, f + 1.0)
}

/// The density of Student's t.
#[must_use]
pub fn t_density(t: f64, n: f64) -> f64 {
    let t2 = t * t;
    if n == 1.0 {
        return 1.0 / (core::f64::consts::PI * (1.0 + t2));
    }
    if n == 2.0 {
        return xl_exp(-1.5 * cr_log(2.0 + t2));
    }
    let h = n / 2.0;
    let c = stirling_error((n + 1.0) / 2.0) - stirling_error(h) - deviance(h, (n + 1.0) / 2.0);
    let r = t2 / n;
    let u = if r <= 1.0 { t2 / 2.0 - deviance(h, (n + t2) / 2.0) } else { h * log1p(r) };
    INV_SQRT_2PI / sqrt(1.0 + r) * xl_exp(c - u)
}

/// The density of Snedecor's F, x > 0.
#[must_use]
pub fn f_density(x: f64, m: f64, n: f64) -> f64 {
    let (a, b) = (m / 2.0, n / 2.0);
    let (lo, hi) = if m < n { (m, n) } else { (n, m) };
    // 1/B(a, b), and x^a/(1 + xm/n)^(a+b) over its value at 1
    let power = if m * x > n {
        -b * cr_log(x) - (a + b) * (log1p(n / (m * x)) - log1p(n / m))
    } else {
        a * cr_log(x) - (a + b) * (log1p(m * x / n) - log1p(m / n))
    };
    LogSum::new(stirling_error(a + b))
        .plus(-stirling_error(a))
        .plus(-stirling_error(b))
        .plus(-LN_SQRT_4PI)
        .plus(0.5 * (cr_log(lo) - log1p(lo / hi)))
        .plus(power)
        .exp_over(x)
}

/// The density of the lognormal distribution. The error of the sum enters with the wrong sign, as in Excel: it is half a
/// unit of the last place of the exponent.
#[must_use]
pub fn lognormal_density(x: f64, m: f64, s: f64) -> f64 {
    let l = cr_log(x);
    let d = l - m;
    let t = LogSum::new(-(d * d) / (2.0 * s * s)).plus(-cr_log(s)).plus(-LN_SQRT_2PI).plus(-l);
    xl_exp(t.sum) * (2.0 - t.correction())
}
