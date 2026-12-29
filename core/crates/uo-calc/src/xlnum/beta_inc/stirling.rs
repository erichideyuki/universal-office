//! Stirling's error to full precision: `S(z) = ln Γ(z+1) − ln(√(2πz)·(z/e)^z)`, z > 0 (DLMF 5.11.1).
//!
//! `xlnum::stirling_error` has the 16 decimals of Excel. The continued fraction of the incomplete beta function needs all the
//! digits, because its factor is a difference of three of these.

use uo_jsnum::conv::js_index;
use uo_jsnum::math::sqrt;

use crate::horner::horner;
use crate::libm::cr_log;
use crate::special::{lgamma, lgamma2p};
use crate::xlnum::log1p;

/// `S(i/2)`, i = 1 to 30. The rows are the output of `stirling.py`, with 50 digits in the comments.
#[rustfmt::skip]
const EXACT: [f64; 30] = [
    0.153_426_409_720_027_36, // 0.5: 0.15342640972002734529138393927091171596224993281987
    0.081_061_466_795_327_26, // 1: 0.08106146679532725821967026359438236013860252636222
    0.054_814_121_051_917_65, // 1.5: 0.05481412105191765389613870234838601131475937499712
    0.041_340_695_955_409_3, // 2: 0.04134069595540929409382208140711750802535232482183
    0.033_162_873_519_936_29, // 2.5: 0.03316287351993628748511050974106214155853778210559
    0.027_677_925_684_998_34, // 3: 0.02767792568499833914878929274624466659537626616560
    0.023_746_163_656_297_496, // 3.5: 0.02374616365629749597133027909008587122408765616556
    0.020_790_672_103_765_093, // 4: 0.02079067210376509311152277176784865633309227802343
    0.018_488_450_532_673_187, // 4.5: 0.01848845053267318523077935748259915259250211191101
    0.016_644_691_189_821_193, // 5: 0.01664469118982119216319486537359339114738739305740
    0.015_134_973_221_917_378, // 5.5: 0.01513497322191737887351383688220969995887342045141
    0.013_876_128_823_070_748, // 6: 0.01387612882307074799874572702376290856174603452772
    0.012_810_465_242_920_227, // 6.5: 0.01281046524292022692425065528107387005750687551467
    0.011_896_709_945_891_77, // 7: 0.01189670994589177009505572411765943862013479143516
    0.011_104_559_758_206_917, // 7.5: 0.01110455975820691732663075519731069448273910419725
    0.010_411_265_261_972_096, // 8: 0.01041126526197209649747856713253462919951724019337
    0.009_799_416_126_158_804, // 8.5: 0.00979941612615880329839037340200516316185030024143
    0.009_255_462_182_712_733, // 9: 0.00925546218271273291772863663310013611743118339314
    0.008_768_700_134_139_386, // 9.5: 0.00876870013413938546295504726946214831926406182098
    0.008_330_563_433_362_87, // 10: 0.00833056343336287125646931865962855220928764005204
    0.007_934_114_564_314_02, // 10.5: 0.00793411456431402054724956249094317784730380076616
    0.007_573_675_487_951_841, // 11: 0.00757367548795184079497202421159508389293130431127
    0.007_244_554_301_320_383, // 11.5: 0.00724455430132038317954619660154565211144849897208
    0.006_942_840_107_209_53, // 12: 0.00694284010720952986566415266347536265991561934408
    0.006_665_247_032_707_682, // 12.5: 0.00666524703270768244235618089539572480557977461289
    0.006_408_994_188_004_207, // 13: 0.00640899418800420706843963108297831257520164163224
    0.006_171_712_263_039_458, // 13.5: 0.00617171226303945764753460479777187121908323050712
    0.005_951_370_112_758_847_5, // 14: 0.00595137011275884773562441604646945832642323267647
    0.005_746_216_513_010_115_5, // 14.5: 0.00574621651301011568202610247708898949050586414418
    0.005_554_733_551_962_801, // 15: 0.00555473355196280137103868995979228464907103451378
];

/// Coefficients of the asymptotic series in `1/z²`, lowest power first: `B₂ₖ / (2k(2k − 1))`, k = 1 to 8. Over 15 the first
/// one left out is under 1E−18.
const SERIES: [f64; 8] =
    [1.0 / 12.0, -1.0 / 360.0, 1.0 / 1260.0, -1.0 / 1680.0, 1.0 / 1188.0, -691.0 / 360_360.0, 1.0 / 156.0, -3617.0 / 122_400.0];

/// Where the series begins.
const LARGE: f64 = 15.0;

/// `S(z)`, z > 15.
fn series(z: f64) -> f64 {
    let r = 1.0 / z;
    r * horner(r * r, &SERIES)
}

/// `1/3, 1/5, 1/7, ...`: what is left of `atanh(w)/w` without its 1, in powers of `w²`. With w ≤ 1/4 the first one left out is
/// under 1E−18 of the sum.
pub(super) const ATANH_REST: [f64; 15] = {
    let mut c = [0.0; 15];
    let mut k = 0;
    while k < c.len() {
        c[k] = 1.0 / (2 * k + 3) as f64;
        k += 1;
    }
    c
};

/// `S(z) − S(z+1) = (z + ½)·ln(1 + 1/z) − 1`, z ≥ 3/2. With `w = 1/(2z+1)` this is `atanh(w)/w − 1`, whose series has positive terms
/// only: the 1 is never subtracted.
fn step(z: f64) -> f64 {
    let w = 1.0 / (2.0 * z + 1.0);
    let square = w * w;
    square * horner(square, &ATANH_REST)
}

/// `S(z)`, z > 0.
pub(super) fn stirling_error(z: f64) -> f64 {
    if z > LARGE {
        return series(z);
    }
    if let Some(i) = js_index(2.0 * z - 1.0, EXACT.len()) {
        return EXACT[i];
    }
    if z < 1.5 {
        // here S is of the size of the logarithms, and they lose nothing that matters
        let ln_factorial = if z < 0.5 { lgamma2p(z) - log1p(z) } else { lgamma(z + 1.0) };
        return ln_factorial + z - z * cr_log(z) - cr_log(sqrt(2.0 * core::f64::consts::PI * z));
    }
    let (mut at, mut sum) = (z, 0.0);
    // at most 14 steps
    while at <= LARGE {
        sum += step(at);
        at += 1.0;
    }
    sum + series(at)
}

/// `ln Γ(z+a) − ln Γ(z) − a·ln m` and that `m`, a number of the size of `z+a`, for z > 0 and 0 < a < 1. It is of the size of `a` or under it, and keeps its digits
/// however small `a` is, where the difference of the two logarithms would have none.
///
/// `z` goes over 10 first, in steps of 1 (DLMF 5.5.1). There (DLMF 5.11.1), with `S` the series of this file and `m = z + a`,
/// `ln Γ(z+a) − ln Γ(z) = a·ln m + (z·ln(1+a/z) − a) − ½·ln(1+a/z) + S(z+a) − S(z)`.
pub(super) fn ln_gamma_rise(z: f64, a: f64) -> (f64, f64) {
    let (mut at, mut steps) = (z, 0.0);
    // at most 10 of them
    while at < 10.0 {
        steps += log1p(a / at);
        at += 1.0;
    }
    let w = log1p(a / at);
    // (a quotient under the doubles would leave −a of a difference that is nothing)
    let bend = if a / at >= f64::MIN_POSITIVE { at * w - a } else { 0.0 };
    // the odd powers of r = 1/(z+a) less those of s = 1/z, each from the one before: r³ − s³ = r²·(r − s) + s·(r² − s²)
    let (r, s) = (1.0 / (at + a), 1.0 / at);
    let mut difference = -a * r * s;
    let of_squares = difference * (r + s);
    let (mut power, mut sum) = (s, 0.0);
    for c in SERIES {
        sum += c * difference;
        difference = r * r * difference + power * of_squares;
        power *= s * s;
    }
    (bend - 0.5 * w + sum - steps, at + a)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn near(got: f64, want: f64, tolerance: f64) {
        assert!((got - want).abs() <= tolerance, "{got:e} {want:e}");
    }

    #[test]
    fn the_table_goes_on_as_the_series() {
        near(series(15.0), EXACT[29], 2e-18);
        near(stirling_error(15.0 + 1e-13), EXACT[29], 5e-17);
        assert_eq!(stirling_error(0.5), EXACT[0]);
    }

    /// Between the rows of the table, by the steps and by the logarithms, against the kept helper.
    #[test]
    fn other_arguments() {
        for z in [1e-5, 0.01, 0.25, 0.499, 0.75, 1.2, 1.499, 1.75, 2.3, 7.7, 14.99, 15.2, 40.1, 1e6] {
            near(stirling_error(z), crate::xlnum::stirling_error(z), 1e-14);
        }
        // one step of 1 from a row of the table
        for (i, pair) in EXACT.windows(3).enumerate().skip(2) {
            near(step(f64::from(u8::try_from(i + 1).unwrap()) / 2.0), pair[0] - pair[2], 2e-17);
        }
    }

    /// Against the logarithms where they keep some digits, and against the slope, `ψ(z)`, where they keep none.
    #[test]
    fn rise_of_the_gamma_function() {
        let rise = |z: f64, a: f64| {
            let (rest, m) = ln_gamma_rise(z, a);
            rest + a * cr_log(m)
        };
        for z in [0.3, 1.0, 2.5, 7.7, 10.0, 33.3, 1e5] {
            for a in [0.01, 0.2, 0.49] {
                near(rise(z, a), lgamma(z + a) - lgamma(z), 1e-14 * (1.0 + z * cr_log(z).abs()));
            }
        }
        // ψ(1/2) = −γ − 2·ln 2, ψ(2) = 1 − γ, ψ(10) = 7129/2520 − γ; of a large z it is ln z
        for (z, slope) in [
            (0.5, -1.963_510_026_021_423_5),
            (2.0, 0.422_784_335_098_467_1),
            (10.0, 2.251_752_589_066_721),
            (1e300, 300.0 * core::f64::consts::LN_10),
        ] {
            for a in [1e-17, 1e-100, 1e-300] {
                near(rise(z, a), a * slope, 1e-15 * a * slope.abs());
            }
        }
    }

    /// Next to a row of the table the function is the row and its slope, whatever way it takes.
    #[test]
    fn no_jump_beside_the_table() {
        for (i, row) in EXACT.iter().enumerate() {
            let z = f64::from(u8::try_from(i + 1).unwrap()) / 2.0;
            for side in [z * (1.0 - 1e-15), z * (1.0 + 1e-15)] {
                near(stirling_error(side), *row, 1.5e-15);
            }
        }
    }
}
