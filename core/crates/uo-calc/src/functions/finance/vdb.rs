//! The worksheet function VDB with `no_switch` TRUE: a declining balance that never changes to the straight line.
//!
//! Written from Microsoft's help page of VDB. The book value of each period comes from a power, not from repeated subtractions,
//! because that is what gives the digits of Excel.

use uo_jsnum::math::{ceil, floor, max, min};

use super::LOOP_BUDGET;
use crate::math_util::pow_int;

/// The most periods that are added.
const MAX_PERIODS: f64 = LOOP_BUDGET as f64;

/// The depreciation between `start` and `end`, 0 ≤ start ≤ end ≤ life, in periods of `life`; a part of a period counts for its
/// length. `None` when more than 2²² periods would be added. The caller has checked the arguments.
#[must_use]
pub(super) fn vdb_declining(cost: f64, salvage: f64, life: f64, start: f64, end: f64, factor: f64) -> Option<f64> {
    if start == end {
        return Some(0.0);
    }
    let first = floor(start);
    let periods = ceil(end) - first;
    // (a NaN is refused too)
    let few = periods <= MAX_PERIODS;
    if !few {
        return None;
    }
    let rate = min(factor / life, 1.0);
    let kept = 1.0 - rate;
    let mut total = 0.0;
    let mut k = 0.0;
    while k < periods {
        let from = first + k;
        let book = cost * pow_int(kept, from);
        let whole = max(min(book * rate, book - salvage), 0.0);
        let inside = min(end, from + 1.0) - max(start, from);
        total += whole * inside;
        k += 1.0;
    }
    Some(total)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn near(got: Option<f64>, want: f64) {
        let got = got.unwrap();
        assert!(uo_jsnum::math::abs(got - want) <= 1e-12 * want, "{got:e} {want:e}");
    }

    /// Whole periods, by hand: 1000 loses 40 % of what is left, and stops at 100.
    #[test]
    fn by_hand() {
        let year = |i: f64| vdb_declining(1000.0, 100.0, 5.0, i, i + 1.0, 2.0);
        for (i, want) in [(0.0, 400.0), (1.0, 240.0), (2.0, 144.0), (3.0, 86.4), (4.0, 29.6)] {
            near(year(i), want);
        }
        // the straight line would give the last two years 58 each
        near(vdb_declining(1000.0, 100.0, 5.0, 0.0, 5.0, 2.0), 900.0);
    }

    /// An interval is the sum of its parts, wherever it is cut.
    #[test]
    fn parts_add_up() {
        let v = |a: f64, b: f64| vdb_declining(2400.0, 300.0, 10.0, a, b, 1.5).unwrap();
        for cut in [0.1, 1.0, 2.75, 6.5, 9.9] {
            near(Some(v(0.0, cut) + v(cut, 10.0)), v(0.0, 10.0));
        }
    }

    #[test]
    fn nothing_to_depreciate() {
        assert_eq!(vdb_declining(100.0, 200.0, 5.0, 0.0, 5.0, 2.0), Some(0.0));
        assert_eq!(vdb_declining(0.0, 0.0, 5.0, 0.0, 5.0, 2.0), Some(0.0));
        assert_eq!(vdb_declining(100.0, 10.0, 5.0, 0.0, 5.0, 0.0), Some(0.0));
        assert_eq!(vdb_declining(100.0, 10.0, 5.0, 2.5, 2.5, 2.0), Some(0.0));
    }

    #[test]
    fn limit_of_periods() {
        assert!(vdb_declining(1e9, 1.0, 1e7, 0.5, MAX_PERIODS, 2.0).is_some());
        assert_eq!(vdb_declining(1e9, 1.0, 1e7, 0.5, MAX_PERIODS + 0.5, 2.0), None);
        assert_eq!(vdb_declining(1.0, 0.0, f64::INFINITY, 0.0, f64::INFINITY, 2.0), None);
        assert_eq!(vdb_declining(1.0, 0.0, 1.0, f64::NAN, 1.0, 2.0), None);
    }
}
