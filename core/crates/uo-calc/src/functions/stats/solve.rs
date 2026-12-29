//! The root of a function between two ends where it has opposite signs: the method of R. P. Brent (Algorithms for Minimization
//! Without Derivatives, 1973, chapter 4). It interpolates while that is quick and halves the interval when it is not.

use uo_jsnum::math::abs;

/// Steps, at most: each one calls the function once.
const STEPS: u32 = 500;

/// A place and the function there, less the target.
#[derive(Clone, Copy)]
struct Point {
    t: f64,
    off: f64,
}

/// The `t` in [lo, hi] with `f(t) = target`.
///
/// An end that is exact is the answer, `lo` first; ends on the same side of the target give NaN, and so do an end that is not finite, from
/// which there is no middle, and a function that is NaN on the way.
pub(super) fn solve(f: &dyn Fn(f64) -> f64, target: f64, lo: f64, hi: f64) -> f64 {
    let point = |t: f64| Point { t, off: f(t) - target };
    let low = point(lo);
    if low.off == 0.0 {
        return lo;
    }
    let high = point(hi);
    if high.off == 0.0 {
        return hi;
    }
    if !lo.is_finite() || !hi.is_finite() || !opposite(low, high) {
        return f64::NAN;
    }
    // the root is between `best` and `across`; `previous` is where `best` was, or `across` again when only two points are known
    let (mut best, mut across) = nearer_first(high, low);
    let mut previous = across;
    let mut last_step = best.t - across.t;
    let mut step_before = last_step;
    for _ in 0..STEPS {
        let half = across.t / 2.0 - best.t / 2.0;
        let tolerance = 2.0 * f64::EPSILON * abs(best.t) + 1e-300;
        if abs(half) <= tolerance || best.off == 0.0 {
            return best.t;
        }
        let interpolated = if abs(step_before) >= tolerance && abs(previous.off) > abs(best.off) {
            interpolate(best, previous, across).accepted(half, tolerance, step_before)
        } else {
            None
        };
        (step_before, last_step) = match interpolated {
            Some(step) => (last_step, step),
            None => (half, half),
        };
        let least = if half > 0.0 { tolerance } else { -tolerance };
        let next = point(best.t + if abs(last_step) > tolerance { last_step } else { least });

        if next.off.is_nan() {
            return f64::NAN;
        }

        previous = best;
        best = next;
        if !opposite(best, across) {
            // the root is now between the last two points, and the step that led here is the only one there is
            across = previous;
            last_step = best.t - previous.t;
            step_before = last_step;
        }
        if abs(across.off) < abs(best.off) {
            (best, across) = (across, best);
            previous = across;
        }
    }
    best.t
}

fn opposite(a: Point, b: Point) -> bool {
    (a.off < 0.0 && b.off > 0.0) || (a.off > 0.0 && b.off < 0.0)
}

/// The two points, the one with the value nearer to the target first.
fn nearer_first(a: Point, b: Point) -> (Point, Point) {
    if abs(b.off) < abs(a.off) { (b, a) } else { (a, b) }
}

/// A step `p/q` from the best point, not divided yet.
struct Step {
    p: f64,
    q: f64,
}

/// The step to where the inverse of the function, interpolated in the points known, meets the target.
///
/// With two points it is the secant: with `s = f(b)/f(a)`, the step is `(a−b)·s/(s−1)`. With three it is Lagrange's polynomial for
/// t as a function of the value, taken at 0. Its weights sum to 1, so the step is `(a−b)·A + (c−b)·C`; with `r = f(b)/f(c)`,
/// `A = s²/((1−s)(r−s))` and `C = r²/((1−r)(s−r))`. `s` is positive and `r` negative there, so `r − s` cancels nothing.
fn interpolate(best: Point, previous: Point, across: Point) -> Step {
    let s = best.off / previous.off;
    if previous.t == across.t {
        return Step { p: (previous.t - best.t) * s, q: s - 1.0 };
    }
    let r = best.off / across.off;
    Step { p: (previous.t - best.t) * s * s * (1.0 - r) - (across.t - best.t) * r * r * (1.0 - s), q: (1.0 - s) * (1.0 - r) * (r - s) }
}

impl Step {
    /// The step, or `None` when it is refused by Brent's two conditions.
    ///
    /// Both are limits L on the length of the step, and three quarters of the way are 3/2 of `half`. Each is asked as `|p| < |q|·L`, which is
    /// false for q = 0; only then is the quotient taken, and its sign compared with that of `half`. (A step that underflowed to 0 passes: the
    /// caller makes it the least step.)
    fn accepted(self, half: f64, tolerance: f64, step_before: f64) -> Option<f64> {
        let shorter_than = |limit: f64| abs(self.p) < abs(self.q) * limit;
        if !shorter_than(1.5 * abs(half) - 0.5 * tolerance) || !shorter_than(0.5 * abs(step_before)) {
            return None;
        }
        let step = self.p / self.q;
        let away = if half > 0.0 { step < 0.0 } else { step > 0.0 };
        // (a limit may be infinite in an interval of the size of the largest numbers)
        if away || !step.is_finite() { None } else { Some(step) }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    fn counted(f: impl Fn(f64) -> f64, target: f64, lo: f64, hi: f64) -> (f64, u32) {
        let calls = Cell::new(0);
        let g = |t: f64| {
            calls.set(calls.get() + 1);
            f(t)
        };
        (solve(&g, target, lo, hi), calls.get())
    }

    #[test]
    fn a_line_needs_no_search() {
        let (t, calls) = counted(|t| 2.0 * t, 1.0, -3.0, 5.0);
        assert!(t == 0.5 && calls <= 4, "{t} {calls}");
    }

    /// Interpolation makes a smooth root much quicker than the 50 halvings.
    #[test]
    fn smooth_roots_are_quick() {
        let (t, calls) = counted(|t| t * t * t, 8.5, 0.0, 10.0);
        assert!((t * t * t - 8.5).abs() < 1e-14 && calls <= 15, "{t} {calls}");
        let (t, calls) = counted(uo_jsnum::math::exp, 1e-9, -30.0, 0.0);
        assert!((t + 20.723_265_836_946_41).abs() < 1e-13 && calls <= 25, "{t} {calls}");
    }

    /// The points of the interpolation: exact for a function whose inverse is a parabola.
    #[test]
    fn inverse_parabola() {
        // t = 2 + v + v²/10, in the values 1, 3 and −2
        let at = |v: f64| Point { t: 2.0 + v + v * v / 10.0, off: v };
        let best = at(1.0);
        let step = interpolate(best, at(3.0), at(-2.0));
        assert!((best.t + step.p / step.q - 2.0).abs() < 1e-15);
    }

    /// A step function, an infinite value and ends in the wrong order.
    #[test]
    fn odd_functions() {
        let (t, _) = counted(|t| if t < 0.3 { -1.0 } else { 1.0 }, 0.0, 0.0, 1.0);
        assert!((t - 0.3).abs() < 1e-15, "{t}");
        let (t, _) = counted(|t| 1.0 / t - 4.0, 0.0, 0.0, 1.0);
        assert!((t - 0.25).abs() < 1e-15, "{t}");
        let (t, _) = counted(|t| t, 0.7, 1.0, 0.0);
        assert!((t - 0.7).abs() < 1e-15, "{t}");
        assert!(solve(&|t| t, f64::NAN, 0.0, 1.0).is_nan());
        assert!(solve(&|t| if t > 0.4 && t < 0.6 { f64::NAN } else { t }, 0.5, 0.0, 1.0).is_nan());
    }

    /// From an infinite end the middle is infinite too: no answer, and never the other end.
    #[test]
    fn infinite_ends() {
        let f = |t: f64| if t == f64::INFINITY { 1.0 } else { -1.0 / (1.0 + t) };
        assert!(solve(&f, 0.0, 0.0, f64::INFINITY).is_nan());
        assert!(solve(&f, 0.0, f64::INFINITY, 0.0).is_nan());
        assert_eq!(solve(&f, 1.0, 0.0, f64::INFINITY), f64::INFINITY);
    }
}
