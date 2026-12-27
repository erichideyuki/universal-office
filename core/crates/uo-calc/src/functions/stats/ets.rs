//! FORECAST.ETS, FORECAST.ETS.CONFINT, FORECAST.ETS.SEASONALITY, FORECAST.ETS.STAT — additive triple exponential
//! smoothing (AAA) over a regular timeline, as Excel does it (`docs/modules/uo-calc.md`, "The ETS model of Excel"):
//! the first states from a moving average of two cycles, the weights from a short fixed list, the trend given up when it
//! wavers too much. `build_series` (step = the most frequent difference, gaps completed or zeroed, duplicates aggregated)
//! is `ets.ts`.
//!
//! Bounded where the TS is not (decision A4b-5): the series length that would make `new Array(n)` throw throws the
//! same `RangeError` before any allocation, and a series with too many gaps answers `#NUM!` before it is built;
//! the seasonality detection (quadratic in n), the search and CONFINT's horizon loop stop with a `RangeError`
//! past [`BUDGET`] steps — the TS runs for minutes (or never returns: `CONFINT` with a target date of 1e21).

use core::f64::consts::PI;

use uo_jsnum::math::{abs, ceil, cos, floor, max_n, min, min_n, round, sin, sqrt, trunc};

use super::{absent, an, nf, sn};
use crate::fnreg::{CallArgs, FnBody, FnContext, Throw};
use crate::functions::shared::statw::zip_cells;
use crate::functions::shared::{EMPTY, R, Stop, arg, bodies, err, num, scalar};
use crate::special::qnorm;
use crate::value::{ErrorCode, Scalar, Value};

/// The bodies of `ets.ts`.
pub(super) const BODIES: &[(&str, FnBody)] = bodies![
    "FORECAST.ETS" => forecast_ets,
    "FORECAST.ETS.CONFINT" => forecast_ets_confint,
    "FORECAST.ETS.SEASONALITY" => forecast_ets_seasonality,
    "FORECAST.ETS.STAT" => forecast_ets_stat,
];

/// The most steps of one quadratic loop or of the search (multiply-adds): past it a `RangeError` (`#NUM!` in the
/// engine).
const BUDGET: f64 = 2_147_483_648.0;

/// The largest JS array length (`new Array(n)` throws past it).
const MAX_JS_ARRAY: f64 = 4_294_967_295.0;

fn range() -> Stop {
    Stop::Throw(Throw::Range)
}

/// A regular series (`Series`).
struct Series {
    y: Vec<f64>,
    /// The date of the last value.
    last: f64,
    step: f64,
    calendar: Option<Calendar>,
}

/// A timeline that goes by months, quarters, half years or years and not by days.
#[derive(Clone, Copy)]
struct Calendar {
    /// The months of a step.
    months: f64,
    date1904: bool,
}

impl Calendar {
    /// The calendar of the dates `keys` (ascending), if every distance is a whole number of steps of it. Dates that are all
    /// 30 or 31 days apart go by days, years of 365 days by years.
    fn of(keys: &[f64], date1904: bool) -> Option<Calendar> {
        let last = *keys.last()?;
        if keys.len() < 4 || keys[0] < 0.0 || last > crate::dates::max_serial(date1904) {
            return None;
        }
        let distances = || keys.windows(2).map(|w| w[1] - w[0]);
        let least = distances().fold(f64::INFINITY, min);
        let (months, slack) = match least {
            28.0..=31.0 => (1.0, 2.5),
            89.0..=92.0 => (3.0, 2.5),
            181.0..=184.0 => (6.0, 3.5),
            _ if least >= 355.0 => (12.0 * round(least / DAYS_OF_YEAR), 10.0),
            _ => return None,
        };
        let days = months * DAYS_OF_YEAR / 12.0;
        let whole = distances().all(|d| abs(d - round(d / days) * days) <= slack);
        let steady = months < 12.0 && distances().all(|d| d == least);
        (whole && !steady).then_some(Calendar { months, date1904 })
    }

    /// The date `steps` after `from`: the same day of the month, or as many days past the end of a shorter month.
    fn after(self, from: f64, steps: f64) -> f64 {
        let day = crate::dates::serial_to_ymd(floor(from), self.date1904);
        crate::dates::ymd_to_serial(day.y, day.m + steps * self.months, 1.0, self.date1904) + day.d - 1.0 + (from - floor(from))
    }

    /// The steps from `from` to `to`, a part of one as its days over the days of that step.
    fn between(self, from: f64, to: f64) -> f64 {
        let mut k = floor((to - from) / (self.months * DAYS_OF_YEAR / 12.0));
        while self.after(from, k) > to {
            k -= 1.0;
        }
        while self.after(from, k + 1.0) <= to {
            k += 1.0;
        }
        let start = self.after(from, k);
        k + (to - start) / (self.after(from, k + 1.0) - start)
    }
}

const DAYS_OF_YEAR: f64 = 365.2425;

/// `AGG[aggregation](xs)` (1 mean, 2/3 count, 4 max, 5 median, 6 min, 7 sum).
fn agg(aggregation: f64, xs: &[f64]) -> f64 {
    let sum = || xs.iter().fold(0.0, |a, &b| a + b);
    match crate::cast::trunc_usize(aggregation) {
        1 => sum() / nf(xs.len()),
        2 | 3 => nf(xs.len()),
        4 => max_n(xs),
        5 => {
            let mut s = xs.to_vec();
            uo_jsnum::sort::js_sort_by(&mut s, |a, b| a - b);
            let n = s.len();
            if n % 2 == 1 { s[(n - 1) / 2] } else { (s[n / 2 - 1] + s[n / 2]) / 2.0 }
        }
        6 => min_n(xs),
        _ => sum(),
    }
}

/// `buildSeries(values, timeline, completion, aggregation, ctx)`.
fn build_series(values_v: &Value, timeline_v: &Value, completion: f64, aggregation: f64, ctx: &mut dyn FnContext) -> R<Series> {
    // the points (t, v) in the walk's order; `Map` keys read `-0` as `+0`
    let mut pts: Vec<(f64, f64)> = Vec::new();
    zip_cells(timeline_v, values_v, ctx, &mut |_, t, v| {
        if let Scalar::Err(e) = t {
            return Err(Stop::Err(e));
        }
        if let Scalar::Err(e) = v {
            return Err(Stop::Err(e));
        }
        if let (Scalar::Num(t), Scalar::Num(v)) = (t, v) {
            pts.push((if t == 0.0 { 0.0 } else { t }, v));
        }
        Ok(())
    })?;
    // the distinct keys ascending (`[...pts.keys()].sort((a, b) => a − b)`), each key's values in walk order: a
    // stable sort of the points by key
    uo_jsnum::sort::js_sort_by(&mut pts, |a, b| a.0 - b.0);
    let mut keys: Vec<f64> = Vec::new();
    for &(t, _) in &pts {
        if keys.last() != Some(&t) {
            keys.push(t);
        }
    }
    if keys.len() < 2 {
        return Err(Stop::Err(if keys.is_empty() { ErrorCode::Num } else { ErrorCode::Div0 }));
    }
    // step = the most frequent difference (a tie takes the smaller), which over uneven dates has to be that of more than
    // half of them, or it is the smallest one
    let calendar = Calendar::of(&keys, ctx.date1904());
    let mut freq: Vec<(f64, usize)> = Vec::new();
    let mut at: std::collections::HashMap<u64, usize> = std::collections::HashMap::new();
    for w in keys.windows(2) {
        let d = w[1] - w[0];
        let k = if d == 0.0 { 0 } else { uo_jsnum::conv::canonicalize_nan(d).to_bits() };
        match at.get(&k) {
            Some(&i) => freq[i].1 += 1,
            None => {
                at.insert(k, freq.len());
                freq.push((d, 1));
            }
        }
    }
    let (mut step, mut best_f) = (0.0, 0usize);
    for &(d, f) in &freq {
        if f > best_f || (f == best_f && d < step) {
            best_f = f;
            step = d;
        }
    }
    if best_f * 2 < keys.len() && calendar.is_none_or(|c| c.months > 1.0) {
        step = freq.iter().fold(step, |a, &(d, _)| min(a, d));
    }
    if step.partial_cmp(&0.0) != Some(core::cmp::Ordering::Greater) {
        return Err(Stop::Err(ErrorCode::Num));
    }
    let t0 = keys[0];
    let last = keys[keys.len() - 1];
    let index = |t: f64| match calendar {
        Some(c) => round((t - t0) / (c.months * DAYS_OF_YEAR / 12.0)),
        None => round((t - t0) / step),
    };
    let n = index(last) + 1.0;
    // `new Array(n)`: past the JS limit a RangeError
    if !matches!(n.partial_cmp(&MAX_JS_ARRAY), Some(core::cmp::Ordering::Less | core::cmp::Ordering::Equal)) {
        return Err(range());
    }
    // the indices filled (ascending: the keys are), and the gaps decided before anything of size n is built
    let mut distinct = 0usize;
    let mut last_idx = f64::NAN;
    for &k in &keys {
        let idx = index(k);
        if idx != last_idx {
            distinct += 1;
            last_idx = idx;
        }
    }
    let missing = n - nf(distinct);
    if missing > 0.3 * n {
        return Err(Stop::Err(ErrorCode::Num));
    }
    let nu = crate::cast::trunc_usize(n);
    let mut y: Vec<f64> = vec![0.0; nu];
    let mut set: Vec<bool> = vec![false; nu];
    // each index's values: the keys' lists concatenated in key order (the indices ascend with the keys)
    let mut list: Vec<f64> = Vec::new();
    let mut g = 0;
    while g < pts.len() {
        let idx = index(pts[g].0);
        list.clear();
        list.push(pts[g].1);
        let mut j = g + 1;
        while j < pts.len() && index(pts[j].0) == idx {
            list.push(pts[j].1);
            j += 1;
        }
        if let Some(at) = uo_jsnum::conv::js_index(idx, nu) {
            y[at] = agg(aggregation, &list);
            set[at] = true;
        }
        g = j;
    }
    // the gaps: zero, or interpolated from the previous value (already completed) and the next known one
    let mut next = vec![nu; nu];
    let mut nx = nu;
    for j in (0..nu).rev() {
        next[j] = nx;
        if set[j] {
            nx = j;
        }
    }
    for i in 0..nu {
        if set[i] {
            continue;
        }
        if completion == 0.0 {
            y[i] = 0.0;
            continue;
        }
        // `a` = i − 1: every index before i holds a value by now (index 0 is the first key)
        let b = next[i];
        let has_a = i > 0;
        let ya = if has_a { y[i - 1] } else { y.get(b).copied().unwrap_or(f64::NAN) };
        let yb = if b < nu { y[b] } else { ya };
        y[i] = if has_a && b < nu { ya + (yb - ya) * (nf(i) - nf(i - 1)) / (nf(b) - nf(i - 1)) } else { ya };
    }
    Ok(Series { y, last, step, calendar })
}

/// The straight line of least squares through `y` at 0, 1, 2…: its slope and the mean of `y`.
fn line(y: &[f64]) -> (f64, f64) {
    let n = nf(y.len());
    let middle = (n - 1.0) / 2.0;
    let mean = sum(y) / n;
    let (mut xy, mut xx) = (0.0, 0.0);
    for (i, &v) in y.iter().enumerate() {
        let x = nf(i) - middle;
        xy += x * (v - mean);
        xx += x * x;
    }
    (if xx > 0.0 { xy / xx } else { 0.0 }, mean)
}

fn sum(y: &[f64]) -> f64 {
    y.iter().fold(0.0, |a, &b| a + b)
}

/// The slope of the line of least squares through `y`, and the sum of the squares it leaves.
fn fit_line(y: &[f64]) -> (f64, f64) {
    let (slope, mean) = line(y);
    let middle = (nf(y.len()) - 1.0) / 2.0;
    let left = y.iter().enumerate().fold(0.0, |s, (i, &v)| {
        let e = v - mean - slope * (nf(i) - middle);
        s + e * e
    });
    (slope, left)
}

/// The season Excel detects (0 = none), from the residual of the series about its line: the lag of a hill of the
/// autocorrelation near a period that is strong in the spectrum (AUTOPERIOD, Vlachos et al.), else the period of the
/// strongest frequency when it stands out. At least three whole cycles, and a season of at most 0.4 n.
fn detect_season(y: &[f64]) -> R<usize> {
    let n = y.len();
    let nn = nf(n);
    if n < 8 {
        return Ok(0);
    }
    if nn * nn > BUDGET {
        return Err(range());
    }
    let (slope, mean) = line(y);
    let r: Vec<f64> = y.iter().enumerate().map(|(i, &v)| v - mean - slope * (nf(i) - (nn - 1.0) / 2.0)).collect();
    let variance = r.iter().fold(0.0, |s, &v| s + v * v);
    if variance <= 1e-24 * y.iter().fold(1e-300, |s, &v| s + v * v) {
        return Ok(0);
    }
    let power = spectrum(&r);
    let bins = nf(power.len());
    let average = sum(&power) / bins;
    let longest = 2 * n / 5;
    // the frequencies from the strongest down
    let mut order: Vec<usize> = (0..power.len()).collect();
    order.sort_by(|&a, &b| power[b].total_cmp(&power[a]).then(a.cmp(&b)));
    let strongest = power[order[0]];
    let dominant = strongest > (2.0 - 3.0 / nn) * power[order[1]];
    let deviation = sqrt((power.iter().fold(0.0, |s, &p| s + (p - average) * (p - average)) + average * average) / (bins - 1.0));
    let peak = {
        let m = crate::cast::trunc_usize(ceil(nn / nf(order[0] + 1) - 0.5)).max(2);
        if m <= longest && (dominant || (m >= 6 && strongest > average + 2.5 * deviation)) { m } else { 0 }
    };
    // the unbiased autocorrelation, each lag once
    let mut known: Vec<f64> = vec![f64::NAN; n];
    let mut correlation = |lag: usize| -> f64 {
        if known[lag].is_nan() {
            let c = r[lag..].iter().zip(&r).fold(0.0, |s, (&a, &b)| s + a * b);
            known[lag] = c / variance * nn / nf(n - lag);
        }
        known[lag]
    };
    for &i in &order {
        let k = nf(i + 1);
        if power[i] <= average {
            break;
        }
        if i < 2 {
            continue;
        }
        // from half the way to the period of the next frequency to half the way to that of the one before
        let from = crate::cast::trunc_usize((nn / (k + 1.0) + nn / k) / 2.0).max(1);
        let to = (crate::cast::trunc_usize((nn / k + nn / (k - 1.0)) / 2.0) + 1).min(n - 2);
        if to < from + 2 {
            continue;
        }
        let window: Vec<f64> = (from..=to).map(&mut correlation).collect();
        if !is_hill(&window) {
            continue;
        }
        let mut top = 0;
        for (j, &v) in window.iter().enumerate() {
            if v > window[top] {
                top = j;
            }
        }
        let m = from + top;
        if (4..=longest).contains(&m) && window[top] >= 0.45 {
            return Ok(if m < 6 && dominant && peak > 0 { peak } else { m });
        }
    }
    Ok(peak)
}

/// Whether two lines that share a point, the pair that leaves the least, go up and then down.
fn is_hill(v: &[f64]) -> bool {
    let mut best = (f64::INFINITY, false);
    for t in 1..v.len() - 1 {
        let ((up, a), (down, b)) = (fit_line(&v[..=t]), fit_line(&v[t..]));
        if a + b < best.0 {
            best = (a + b, up > 0.0 && down < 0.0);
        }
    }
    best.1
}

/// The power of `r` at 1, 2 … n/2 cycles, a tenth of the points at each end tapered with a cosine (R's `spec.pgram`).
fn spectrum(r: &[f64]) -> Vec<f64> {
    let n = r.len();
    let ends = n / 10;
    let mut x = r.to_vec();
    for i in 0..ends {
        let w = 0.5 * (1.0 - cos(PI * nf(2 * i + 1) / nf(2 * ends)));
        x[i] *= w;
        x[n - 1 - i] *= w;
    }
    let turn: Vec<(f64, f64)> = (0..n).map(|i| 2.0 * PI * nf(i) / nf(n)).map(|a| (cos(a), sin(a))).collect();
    (1..=n / 2)
        .map(|k| {
            let (mut re, mut im, mut at) = (0.0, 0.0, 0);
            for &v in &x {
                re += v * turn[at].0;
                im += v * turn[at].1;
                at += k;
                if at >= n {
                    at -= n;
                }
            }
            re * re + im * im
        })
        .collect()
}

/// The weights Excel tries without a season (α, β), in the order in which the first of equal ones wins.
const WEIGHTS: &[(f64, f64)] = &[
    (0.9, 0.001),
    (0.002, 0.001),
    (0.1, 0.001),
    (0.126, 0.001),
    (0.25, 0.001),
    (0.5, 0.001),
    (0.75, 0.001),
    (0.1, 0.099),
    (0.126, 0.125),
    (0.25, 0.249),
    (0.5, 0.499),
    (0.75, 0.749),
    (0.9, 0.899),
    (0.5, 0.25),
    (0.998, 0.099),
    (0.998, 0.249),
    (0.998, 0.499),
    (0.998, 0.749),
    (0.998, 0.899),
    (0.166667, 0.0833333),
    (0.333333, 0.166667),
    (0.666667, 0.166667),
    (0.666667, 0.5),
    (0.833333, 0.0833333),
    (0.833333, 0.75),
];

/// The weights Excel tries with a season (α, β, γ).
const SEASONAL_WEIGHTS: &[(f64, f64, f64)] = &[
    (0.751, 0.001, 0.001),
    (0.002, 0.001, 0.125),
    (0.002, 0.001, 0.25),
    (0.002, 0.001, 0.5),
    (0.002, 0.001, 0.75),
    (0.1, 0.001, 0.899),
    (0.1, 0.099, 0.899),
    (0.25, 0.001, 0.749),
    (0.25, 0.249, 0.749),
    (0.5, 0.001, 0.499),
    (0.5, 0.499, 0.499),
    (0.75, 0.001, 0.249),
    (0.75, 0.749, 0.249),
    (0.9, 0.001, 0.099),
    (0.9, 0.899, 0.099),
    (0.126, 0.001, 0.001),
    (0.251, 0.001, 0.001),
    (0.501, 0.001, 0.001),
    (0.126, 0.125, 0.001),
    (0.251, 0.25, 0.001),
    (0.501, 0.5, 0.001),
    (0.751, 0.75, 0.001),
    (0.998, 0.099, 0.001),
    (0.998, 0.249, 0.001),
    (0.998, 0.499, 0.001),
    (0.998, 0.749, 0.001),
    (0.998, 0.899, 0.001),
    (0.251, 0.001, 0.25),
    (0.251, 0.25, 0.25),
    (0.5, 0.25, 0.001),
    (0.5, 0.25, 0.25),
    (0.166667, 0.0833333, 0.0833333),
    (0.166667, 0.0833333, 0.75),
    (0.833333, 0.0833333, 0.0833333),
    (0.833333, 0.75, 0.0833333),
    (0.333333, 0.166667, 0.166667),
    (0.333333, 0.166667, 0.5),
    (0.666667, 0.166667, 0.166667),
    (0.666667, 0.5, 0.166667),
];

/// The states of the smoothing: the level, the trend and the season (one 0 without a season).
#[derive(Clone)]
struct States {
    level: f64,
    trend: f64,
    season: Vec<f64>,
}

impl States {
    /// One step: `v` is the value at `i`; its error, after which the states have moved.
    fn step(&mut self, i: usize, v: f64, (alpha, beta, gamma): (f64, f64, f64)) -> f64 {
        let at = i % self.season.len();
        let e = v - (self.level + self.trend + self.season[at]);
        self.level += self.trend + alpha * e;
        self.trend += beta * e;
        self.season[at] += gamma * e;
        e
    }
}

/// A short series as the first states and the search see it: up to three and a half cycles (of 2 without a season), the
/// first cycle repeated along the trend, which is the mean of the slopes of the phases.
fn lengthened(y: &[f64], m: usize) -> Vec<f64> {
    let n = y.len();
    let cycle = if m == 0 { 2 } else { m };
    let mut z = y.to_vec();
    let whole = (7 * cycle).div_ceil(2);
    if n >= whole {
        return z;
    }
    let trend = if m == 0 {
        line(y).0
    } else {
        let phase = |j: usize| y.iter().skip(j).step_by(m).copied().collect::<Vec<f64>>();
        (0..m).fold(0.0, |s, j| s + line(&phase(j)).0 / nf(m)) / nf(m)
    };
    z.extend((n..whole).map(|t| y[t % cycle] + nf(t - t % cycle) * trend));
    z
}

/// The states before the first value (which the first forecast meets): the season is the mean distance of up to three
/// cycles from the moving average of two, the trend the slope of what is left.
fn first_states(z: &[f64], m: usize) -> States {
    let season = if m == 0 {
        vec![0.0]
    } else {
        let mut about = vec![0.0; m];
        let mut count = vec![0usize; m];
        let shift = m / 2 - 1;
        let mut total = sum(&z[..2 * m]);
        for i in 0..(z.len() - 2 * m).min(3 * m) {
            let at = (i + shift) % m;
            about[at] += z[i + shift] - total / nf(2 * m);
            count[at] += 1;
            total += z[i + 2 * m] - z[i];
        }
        about.iter().zip(&count).map(|(&s, &c)| if c == 0 { 0.0 } else { s / nf(c) }).collect()
    };
    let left: Vec<f64> = z.iter().enumerate().map(|(i, &v)| v - season[i % season.len()]).collect();
    let trend = line(&left).0;
    States { level: z[0] - season[0] - trend, trend, season }
}

/// How many of `n` values the weights are followed over step by step; the rest is forecast from there. All of up to 10.
fn followed(n: usize, m: usize) -> usize {
    if n <= 10 { n } else { n - (n - 4 * n / 5).max((2 * n / 5).min((2 * m).max(10))) }
}

/// The fitted model.
struct Model {
    alpha: f64,
    beta: f64,
    gamma: f64,
    errs: Vec<f64>,
    /// After the last value.
    end: States,
    /// The length of the season (0 = none).
    m: usize,
}

/// The weights of the least squares, one step ahead over the first part and as one forecast over the rest, and the model
/// they give. A trend that varies too much over the second half of the series is given up: the level is then the last
/// value and the trend the first one. A season needs a series about one and a half times as long.
fn fit(y: &[f64], m: usize) -> R<Model> {
    let n = y.len();
    let m = if m >= 2 && 7 * n / 10 > m { m } else { 0 };
    let z = lengthened(y, m);
    if nf(SEASONAL_WEIGHTS.len() + 1) * nf(z.len()) > BUDGET {
        return Err(range());
    }
    let first = first_states(&z, m);
    let known = followed(z.len(), m);
    // what rounding leaves of an exact series is 0
    let nothing = 1e-24 * z.iter().fold(0.0, |s, &v| s + v * v);
    let mut states = first.clone();
    let mut squares = |w: (f64, f64, f64)| -> f64 {
        states.level = first.level;
        states.trend = first.trend;
        states.season.copy_from_slice(&first.season);
        let mut s = 0.0;
        for (i, &v) in z[..known].iter().enumerate() {
            let e = states.step(i, v, w);
            s += e * e;
        }
        for (i, &v) in z.iter().enumerate().skip(known) {
            let e = v - (states.level + nf(i + 1 - known) * states.trend + states.season[i % states.season.len()]);
            s += e * e;
        }
        if s <= nothing { 0.0 } else { s }
    };
    let mut best = ((0.0, 0.0, 0.0), f64::INFINITY);
    let mut offer = |w: (f64, f64, f64)| {
        let s = squares(w);
        if s < best.1 || best.0.0 == 0.0 {
            best = (w, s);
        }
    };
    if m == 0 {
        WEIGHTS.iter().for_each(|&(a, b)| offer((a, b, 0.0)));
    } else {
        SEASONAL_WEIGHTS.iter().for_each(|&w| offer(w));
    }
    let weights = best.0;
    let mut end = first.clone();
    let mut trends = Vec::with_capacity(n);
    let errs = y
        .iter()
        .enumerate()
        .map(|(i, &v)| {
            let e = end.step(i, v, weights);
            trends.push(end.trend);
            e
        })
        .collect();
    let (alpha, mut beta, gamma) = weights;
    if wavers(&trends) {
        beta = 0.001;
        end.level = y[n - 1] - end.season[(n - 1) % end.season.len()];
        end.trend = first.trend;
    }
    Ok(Model { alpha, beta, gamma, errs, end, m })
}

/// Whether the trends deviate from their mean by more than the mean: over all but the first of up to 10, else over the
/// second half. Excel counts one too few where the half is not whole.
fn wavers(trends: &[f64]) -> bool {
    let n = trends.len();
    let (count, used) = if n <= 10 { (n, n - 1) } else { (n / 2, n.div_ceil(2) - 1) };
    let last = &trends[n - used..];
    let c = nf(count);
    let total = sum(last);
    let mean = total / (c - 1.0);
    last.iter().fold(0.0, |s, &t| s + t * t) / (c - 1.0) - mean * mean > (total / c) * (total / c)
}

/// The series and its model.
struct Prepared {
    series: Series,
    /// What SEASONALITY answers.
    detected: usize,
    model: Model,
}

/// The arguments already placed: values, timeline, seasonality, data completion, aggregation.
fn prepare(
    values_v: &Value,
    timeline_v: &Value,
    season: Option<Scalar>,
    completion: Option<Scalar>,
    aggregation: Option<Scalar>,
    ctx: &mut dyn FnContext,
) -> R<Prepared> {
    let opt = |v: Option<Scalar>, d: f64| -> Result<f64, ErrorCode> { if absent(v) { Ok(d) } else { an(ctx, v) } };
    let season = opt(season, 1.0)?;
    let completion = opt(completion, 1.0).map(trunc)?;
    let aggregation = opt(aggregation, 1.0).map(trunc)?;
    // the hours of a leap year are the longest season
    if !(0.0..=8784.0).contains(&season)
        || season != trunc(season)
        || (completion != 0.0 && completion != 1.0)
        || !(1.0..=7.0).contains(&aggregation)
    {
        return Err(Stop::Err(ErrorCode::Num));
    }
    let series = build_series(values_v, timeline_v, completion, aggregation, ctx)?;
    let detected = if season == 1.0 { detect_season(&series.y)? } else { crate::cast::trunc_usize(season) };
    let model = fit(&series.y, detected)?;
    Ok(Prepared { series, detected, model })
}

/// The steps from the last date to `target`, by days or by the calendar.
fn steps_ahead(p: &Prepared, target: f64) -> f64 {
    let last = p.series.last;
    match p.series.calendar {
        Some(c) if target >= 0.0 && target <= crate::dates::max_serial(c.date1904) => c.between(last, target),
        _ => (target - last) / p.series.step,
    }
}

/// The forecast `h` steps from the last value, a fraction on the line from the whole step towards the last value to the
/// one after it. A date in the past is on the same line, not a fitted value; before the first one there is none.
fn value_at(p: &Prepared, h: f64) -> Result<f64, ErrorCode> {
    let n = nf(p.series.y.len());
    let whole = trunc(h);
    if whole <= -n || !h.is_finite() {
        return Err(ErrorCode::Num);
    }
    let end = &p.model.end;
    let cycle = nf(end.season.len());
    let at = |k: f64| -> f64 {
        let i = n - 1.0 + k;
        let phase = i - floor(i / cycle) * cycle;
        end.level + k * end.trend + uo_jsnum::conv::js_index(phase, end.season.len()).map_or(0.0, |j| end.season[j])
    };
    let v = at(whole);
    Ok(if whole == h { v } else { v + (at(whole + 1.0) - v) * (h - whole) })
}

fn forecast_ets(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    let t = an(ctx, scalar(a, 0))?;
    let p = prepare(arg(a, 1).unwrap_or(&EMPTY), arg(a, 2).unwrap_or(&EMPTY), scalar(a, 3), scalar(a, 4), scalar(a, 5), ctx)?;
    Ok(match value_at(&p, steps_ahead(&p, t)) {
        Ok(v) => sn(v),
        Err(e) => err(e),
    })
}

fn forecast_ets_confint(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    let t = an(ctx, scalar(a, 0))?;
    let mut conf = 0.95;
    let cr = scalar(a, 3);
    if !absent(cr) {
        let c = an(ctx, cr)?;
        if c <= 0.0 || c >= 1.0 {
            return Ok(err(ErrorCode::Num));
        }
        conf = c;
    }
    let p = prepare(arg(a, 1).unwrap_or(&EMPTY), arg(a, 2).unwrap_or(&EMPTY), scalar(a, 4), scalar(a, 5), scalar(a, 6), ctx)?;
    let h = steps_ahead(&p, t);
    if h.partial_cmp(&0.0) != Some(core::cmp::Ordering::Greater) {
        return Ok(err(ErrorCode::Num));
    }
    // the horizon loop runs ⌈h⌉ times: a target date of 1e21 never returns in the TS (decision A4b-5)
    if h > BUDGET {
        return Err(range());
    }
    let md = &p.model;
    let sigma2 = md.errs.iter().fold(0.0, |s, &e| s + e * e) / nf(md.errs.len());
    // the variance in units of σ²: 1 at the first step; a fraction of a step takes that part of the next term
    let steps = crate::cast::trunc_u64(ceil(h));
    let mut v = 0.0;
    for j in 0..steps {
        let k = crate::cast::u53_to_f64(j);
        let mut term = 1.0;
        if j > 0 {
            let cycle = md.m > 0 && j % (md.m as u64) == 0;
            let c = md.alpha + md.beta * k + if cycle { md.gamma } else { 0.0 };
            term = c * c;
        }
        v += term * min(1.0, h - k);
    }
    Ok(sn(qnorm(0.5 + conf / 2.0) * sqrt(sigma2 * v)))
}

fn forecast_ets_seasonality(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    let p = prepare(arg(a, 0).unwrap_or(&EMPTY), arg(a, 1).unwrap_or(&EMPTY), None, scalar(a, 2), scalar(a, 3), ctx)?;
    Ok(num(nf(p.detected)))
}

fn forecast_ets_stat(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    let st = an(ctx, scalar(a, 2))?;
    let k = trunc(st);
    if !(1.0..=8.0).contains(&k) {
        return Ok(err(ErrorCode::Num));
    }
    let p = prepare(arg(a, 0).unwrap_or(&EMPTY), arg(a, 1).unwrap_or(&EMPTY), scalar(a, 3), scalar(a, 4), scalar(a, 5), ctx)?;
    let y = &p.series.y;
    let n = y.len();
    // the errors are those of the part that was forecast as a whole, one step ahead
    let known = if n <= 10 { 0 } else { followed(n, p.model.m) };
    let errs = &p.model.errs[known..];
    let mean_abs = errs.iter().fold(0.0, |s, &e| s + abs(e)) / nf(errs.len());
    let nothing = 1e-12 * max_n(&y.iter().map(|&v| abs(v)).collect::<Vec<f64>>());
    let clean = |v: f64| if v <= nothing { 0.0 } else { v };
    Ok(match crate::cast::trunc_usize(k) {
        1 => num(p.model.alpha),
        2 => num(p.model.beta),
        3 => num(if p.model.m > 0 { p.model.gamma } else { f64::EPSILON }),
        4 => {
            // over the mean change from one value to the next in the part before
            let before = if known == 0 { &y[..] } else { &y[..known] };
            let change = before.windows(2).fold(0.0, |s, w| s + abs(w[1] - w[0])) / nf(before.len() - 1);
            if change > 0.0 { sn(clean(mean_abs) / change) } else { num(0.0) }
        }
        5 => {
            let total = errs.iter().zip(&y[known..]).fold(0.0, |s, (&e, &v)| {
                let size = (abs(v) + abs(v - e)) / 2.0;
                s + if size > 0.0 { abs(e) / size } else { 0.0 }
            });
            let v = total / nf(errs.len());
            sn(if clean(mean_abs) == 0.0 { 0.0 } else { v })
        }
        6 => sn(clean(mean_abs)),
        7 => sn(clean(sqrt(errs.iter().fold(0.0, |s, &e| s + e * e) / nf(errs.len())))),
        _ => num(p.series.step),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The quadratic seasonality detection and the search stop before their loops past the budget.
    #[test]
    fn budgets() {
        let y = vec![1.0; 120_000];
        assert!(matches!(detect_season(&y), Err(Stop::Throw(Throw::Range))));
        // under the budget: computed
        let y: Vec<f64> = (0..48).map(|i| f64::from(i % 12) + f64::from(i) * 0.5).collect();
        assert_eq!(detect_season(&y).ok(), Some(12));
    }

    /// Months of the calendar: the day of the month past the end of a short one, and a part of a month over its days.
    #[test]
    fn calendar_steps() {
        // the last days of the months of 2023
        let ends = [44957.0, 44985.0, 45016.0, 45046.0, 45077.0, 45107.0];
        let c = Calendar::of(&ends, false).unwrap();
        assert_eq!((c.months, c.between(45291.0, 45322.0)), (1.0, 1.0));
        // the 31st of a February of 29 days is the 2 March
        assert_eq!(c.after(45322.0, 1.0), 45353.0);
        assert_eq!(c.between(45275.0, 45320.0), 1.0 + 14.0 / 31.0);
        assert_eq!(c.between(45275.0, 45245.0), -1.0);
        assert!(Calendar::of(&[45000.0, 45030.0, 45060.0, 45090.0], false).is_none());
        assert!(Calendar::of(&[45000.0, 45007.0, 45014.0, 45021.0], false).is_none());
    }

    /// A trend that turns around is given up for the first one, from the last value.
    #[test]
    fn a_wavering_trend_is_given_up() {
        assert!(!wavers(&[1.0, 1.1, 0.9, 1.0, 1.05]));
        assert!(wavers(&[1.0, -1.1, 0.9, -1.0, 1.05]));
    }
}
