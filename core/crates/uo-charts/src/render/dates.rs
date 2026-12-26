//! The date axis: Office gives each day, month or year of the axis its own place, whether there is a value for it or not, and
//! puts a point where its date is (`slides/charts/dates` of the conformance corpus). The painters know categories only, so the
//! points of such a chart are spread over a category for each unit before the layout.

use std::borrow::Cow;

use uo_jsnum::conv::to_int32;
use uo_jsnum::math::{floor, max, min, round};

use crate::model::{AxisKind, ChartSpace, DispBlanksAs, GroupKind, JsNumKey, PointMap};

/// An axis of more units than this stays as it is.
const MAX_UNITS: f64 = 20_000.0;
/// Nor one whose series would have more points than this together (each series is written out whole).
const MAX_POINTS: f64 = 1_000_000.0;

/// The base unit of a date axis.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Unit {
    Days,
    Months,
    Years,
}

/// Year, month (0..11) and day of a serial.
fn ymd(serial: f64) -> Option<(f64, f64, f64)> {
    let u = uo_numfmt::utc_fields(round((serial - 25_569.0) * 86_400_000.0))?;
    Some((u.year as f64, u.month as f64, u.day as f64))
}

/// The serial of the first day of the month `m` (0 = January of the year 0).
fn month_start(m: f64) -> f64 {
    // the days before the first of March count the leap days of the years before
    let (y, mo) = (floor(m / 12.0), m - 12.0 * floor(m / 12.0));
    let (y, k) = if mo < 2.0 { (y - 1.0, mo + 10.0) } else { (y, mo - 2.0) };
    let days = 365.0 * y + floor(y / 4.0) - floor(y / 100.0) + floor(y / 400.0) + floor((153.0 * k + 2.0) / 5.0);
    days - 693_900.0 + 1.0
}

impl Unit {
    /// The number of the unit a date is in.
    fn of(self, serial: f64) -> Option<f64> {
        if self == Unit::Days {
            return Some(floor(serial));
        }
        let (y, m, _) = ymd(serial)?;
        Some(if self == Unit::Years { y } else { y * 12.0 + m })
    }

    /// The first day of a unit.
    fn start(self, n: f64) -> f64 {
        match self {
            Unit::Days => n,
            Unit::Months => month_start(n),
            Unit::Years => month_start(n * 12.0),
        }
    }

    /// The unit written in the file, else the largest one that keeps the dates apart: the shortest time between two of them.
    fn choose(written: Option<&str>, dates: &[f64]) -> Unit {
        match written {
            Some("days") => return Unit::Days,
            Some("months") => return Unit::Months,
            Some("years") => return Unit::Years,
            _ => {}
        }
        let mut d = dates.to_vec();
        d.sort_by(f64::total_cmp);
        let gap = d.windows(2).map(|w| w[1] - w[0]).filter(|g| *g > 0.0).fold(f64::INFINITY, min);
        if gap >= 365.0 && gap.is_finite() {
            Unit::Years
        } else if gap >= 28.0 && gap.is_finite() {
            Unit::Months
        } else {
            Unit::Days
        }
    }
}

/// The chart with a category for each unit of its date axes; the chart itself when nothing changes.
pub(super) fn spread(cs: &ChartSpace) -> Cow<'_, ChartSpace> {
    let mut out = Cow::Borrowed(cs);
    for a in cs.axes.iter().filter(|a| a.kind == AxisKind::Date) {
        let on_axis = |g: &crate::model::Group| g.ax_ids.first() == Some(&a.id) && !g.three_d;
        let series = || cs.groups.iter().filter(|g| on_axis(g)).flat_map(|g| &g.series);
        let Some(nums) = series().find_map(|s| s.cat_nums.as_ref()) else { continue };
        // every category has a date, and every series the same number of them at most
        let Some(dates) = nums.iter().copied().collect::<Option<Vec<f64>>>().filter(|d| d.len() > 1) else { continue };
        if dates.iter().any(|d| !d.is_finite() || !(1.0..3_000_000.0).contains(d)) || series().any(|s| s.values.len() > dates.len()) {
            continue;
        }
        let unit = Unit::choose(a.base_time_unit.as_deref(), &dates);
        let Some(at) = dates.iter().map(|d| unit.of(*d)).collect::<Option<Vec<f64>>>() else { continue };
        let first = at.iter().fold(f64::INFINITY, |m, v| min(m, *v));
        let last = at.iter().fold(f64::NEG_INFINITY, |m, v| max(m, *v));
        let n = last - first + 1.0;
        // where each point goes
        let Some(to) = at.iter().map(|v| usize::try_from(to_int32(v - first)).ok()).collect::<Option<Vec<usize>>>() else { continue };
        if n > MAX_UNITS
            || n * series().count() as f64 > MAX_POINTS
            || (n == dates.len() as f64 && to.iter().enumerate().all(|(i, k)| i == *k))
        {
            continue;
        }
        let n = usize::try_from(to_int32(n)).unwrap_or(0);
        let mut days: Vec<Option<f64>> = (0..n).map(|k| Some(unit.start(first + k as f64))).collect();
        for (d, k) in dates.iter().zip(&to) {
            if let Some(slot) = days.get_mut(*k) {
                *slot = Some(*d);
            }
        }
        let moved = |i: f64| uo_jsnum::conv::js_index(i, to.len()).and_then(|i| to.get(i)).map(|k| *k as f64);
        let cs = out.to_mut();
        let mut whole = true;
        for g in cs.groups.iter_mut().filter(|g| on_axis(g)) {
            for s in &mut g.series {
                whole &= s.values.iter().all(Option::is_some) || g.kind == GroupKind::Bar;
                // a line goes through every point of a unit (`slides/charts/dates`); the last one is its value
                s.before = before(&s.values, &to, n);
                s.values = place(&s.values, &to, n);
                s.pt_fmts = s.pt_fmts.as_ref().map(|f| place(f, &to, n));
                s.cats = None;
                s.cat_levels = None;
                s.cat_nums = Some(days.clone());
                s.d_pts = rename(std::mem::take(&mut s.d_pts), &moved);
                if let Some(l) = &mut s.d_lbls {
                    l.points = l.points.take().map(|p| rename(p, &moved));
                }
            }
        }
        // a line runs over the units without a value
        if whole {
            cs.disp_blanks_as = DispBlanksAs::Span;
        }
    }
    out
}

/// The points at their new places; of two at one place the last stays.
fn place<T: Clone>(of: &[Option<T>], to: &[usize], n: usize) -> Vec<Option<T>> {
    let mut out = vec![None; n];
    for (v, k) in of.iter().zip(to) {
        if let (Some(slot), Some(_)) = (out.get_mut(*k), v) {
            slot.clone_from(v);
        }
    }
    out
}

/// The points that [`place`] leaves out: their places and values, in order.
fn before(of: &[Option<f64>], to: &[usize], n: usize) -> Vec<(usize, f64)> {
    let mut later = vec![false; n];
    let mut out = Vec::new();
    for (v, k) in of.iter().zip(to).rev() {
        if let (Some(v), Some(taken)) = (v, later.get_mut(*k)) {
            if *taken {
                out.push((*k, *v));
            }
            *taken = true;
        }
    }
    out.reverse();
    out
}

fn rename<T>(of: PointMap<T>, moved: &impl Fn(f64) -> Option<f64>) -> PointMap<T> {
    let entries = of.entries.into_iter().filter_map(|(k, v)| Some((JsNumKey::new(moved(k.value())?), v)));
    PointMap { entries: entries.collect() }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn units_and_their_first_days() {
        // 2024-01-01 = 45292, 2024-03-01 = 45352
        assert_eq!(month_start(2024.0 * 12.0), 45_292.0);
        assert_eq!(month_start(2024.0 * 12.0 + 2.0), 45_352.0);
        assert_eq!(Unit::Months.of(45_352.0), Some(2024.0 * 12.0 + 2.0));
        assert_eq!(Unit::choose(None, &[45_292.0, 45_323.0, 45_352.0]), Unit::Months);
        assert_eq!(Unit::choose(None, &[43_831.0, 44_196.0]), Unit::Years);
        assert_eq!(Unit::choose(None, &[45_292.0, 45_294.0, 45_400.0]), Unit::Days);
        assert_eq!(place(&[Some(1), Some(2), None], &[0, 3, 1], 4), [Some(1), None, None, Some(2)]);
        // two dates of 2020: the first one is not the value of the year, but the line begins there
        assert_eq!(before(&[Some(2.0), Some(3.0), None, Some(4.0)], &[0, 0, 0, 1], 2), [(0, 2.0)]);
    }
}
