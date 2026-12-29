//! Special functions of the distributions and of the engineering family: the error functions ([`erf`], [`erfc`] and their
//! forms inside the distributions), the normal density and its inverse ([`qnorm`]), Γ and its logarithm. The incomplete gamma and beta functions
//! are in [`crate::xlnum`]. Where each algorithm comes from: record `uo-calc.md`, "Origin of the numeric functions".
#![expect(clippy::neg_cmp_op_on_partial_ord, reason = "`!(x > 0)`: NaN takes the negated branch")]
#![expect(clippy::excessive_precision, reason = "the coefficients with all their digits")]
#![expect(clippy::approx_constant, reason = "Euler's constant with all its digits")]

mod erf;
mod qnorm;

pub use erf::{erf, erf_xl, erfc, erfc_xl};
pub use qnorm::qnorm;

use uo_jsnum::math::{exp, floor, log, log1p, sin};

/// `1/√(2π)`.
const INV_SQRT_2PI: f64 = 0.398942280401432677939946059934;
/// `ln √(2π)`.
const LN_SQRT_2PI: f64 = 0.918938533204672741780329736406;
const PI: f64 = core::f64::consts::PI;

/// `dnorm(x)`: the standard normal density.
#[must_use]
pub fn dnorm(x: f64) -> f64 {
    INV_SQRT_2PI * exp(-0.5 * x * x)
}

// ---------------------------------------------------------------- gamma

/// Coefficients of `ln Γ(2+z) = (1−γ)z + Σ c_k z^k`, k = 2..=46.
const LG2_COEF: [f64; 45] = [
    0.3224670334241132,
    -0.067352301053198102,
    0.020580808427784546,
    -0.0073855510286739857,
    0.0028905103307415234,
    -0.001192753911703261,
    0.00050966952474304245,
    -0.00022315475845357939,
    0.000099457512781808531,
    -0.000044926236738133142,
    0.000020507212775670691,
    -0.0000094394882752683967,
    0.0000043748667899074882,
    -0.0000020392157538013662,
    9.5514121304074194e-7,
    -4.4924691987645662e-7,
    2.1207184805554665e-7,
    -1.0043224823968099e-7,
    4.7698101693639804e-8,
    -2.2711094608943164e-8,
    1.0838659214896955e-8,
    -5.1834750419700466e-9,
    2.4836745438024785e-9,
    -1.1921401405860912e-9,
    5.7313672416788623e-10,
    -2.7595228851242334e-10,
    1.3304764374244489e-10,
    -6.4229645638380996e-11,
    3.1044247747322276e-11,
    -1.5021384080754142e-11,
    7.2759744802390792e-12,
    -3.5277424765759151e-12,
    1.711991790559618e-12,
    -8.315385841420285e-13,
    4.0422005252894402e-13,
    -1.9664756310966165e-13,
    9.5736303878385556e-14,
    -4.6640760264283744e-14,
    2.2737369600659724e-14,
    -1.1091399470834522e-14,
    5.4136591567253633e-15,
    -2.6438800178609949e-15,
    1.2918959062789966e-15,
    -6.3159355041984482e-16,
    3.089316266963393e-16,
];
const EULER_GAMMA: f64 = 0.57721566490153286061;

/// `ln Γ(2+z)`, |z| ≤ 0.5.
pub(crate) fn lgamma2p(z: f64) -> f64 {
    let mut s = 0.0;
    for k in (0..LG2_COEF.len()).rev() {
        s = (s + LG2_COEF[k]) * z;
    }
    (s + (1.0 - EULER_GAMMA)) * z
}

/// `stirling_tail(x)`: Stirling's correction `ln Γ(x) − ((x − ½)ln x − x + ln √(2π))`, x ≥ 10.
#[must_use]
pub fn stirling_tail(x: f64) -> f64 {
    let x2 = 1.0 / (x * x);
    (1.0 / 12.0
        - x2 * (1.0 / 360.0 - x2 * (1.0 / 1260.0 - x2 * (1.0 / 1680.0 - x2 * (1.0 / 1188.0 - x2 * (691.0 / 360360.0 - x2 / 156.0))))))
        / x
}

/// `lgamma(x)`: `ln Γ(x)` for x > 0 (NaN otherwise).
#[must_use]
pub fn lgamma(x: f64) -> f64 {
    if !(x > 0.0) || !x.is_finite() {
        return f64::NAN;
    }
    if x < 0.5 {
        return lgamma2p(x) - log1p(x) - log(x);
    }
    if x < 1.5 {
        return lgamma2p(x - 1.0) - log1p(x - 1.0);
    }
    if x <= 2.5 {
        return lgamma2p(x - 2.0);
    }
    if x < 12.0 {
        let mut y = x;
        let mut prod = 1.0;
        while y > 2.5 {
            y -= 1.0;
            prod *= y;
        }
        return lgamma2p(y - 2.0) + log(prod);
    }
    (x - 0.5) * log(x) - x + LN_SQRT_2PI + stirling_tail(x)
}

/// `gamma(x)`: Γ(x) for real x (poles → NaN).
#[must_use]
pub fn gamma(x: f64) -> f64 {
    if !x.is_finite() {
        return f64::NAN;
    }
    if x == floor(x) {
        if x <= 0.0 {
            return f64::NAN;
        }
        if x <= 171.0 {
            let mut f = 1.0;
            let mut i = 2.0;
            while i < x {
                f *= i;
                i += 1.0;
            }
            return f;
        }
        return f64::INFINITY;
    }
    if x < 0.5 {
        return PI / (sin(PI * x) * gamma(1.0 - x));
    }
    if x > 171.7 {
        return f64::INFINITY;
    }
    exp(lgamma(x))
}
