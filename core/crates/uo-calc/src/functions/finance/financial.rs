//! `functions/financial.ts`: time value of money (PV, FV, PMT, IPMT, PPMT, NPER, RATE…), cash flows (NPV, IRR,
//! MIRR, XNPV, XIRR, FVSCHEDULE), depreciation (SLN, SYD, DB, DDB, VDB, AMOR*), bonds (PRICE, YIELD, DURATION,
//! COUP*, discount securities, ACCRINT*, T-bills, ODDF*/ODDL*). The day counts and coupon dates are [`super::daycount`].
//!
//! Every body is the TS one in the same order of floating-point operations. Where the TS loop has no bound of its
//! own (a TS hang or minutes per cell), the loop carries a step budget and answers `#NUM!` past it (decision A4c-2;
//! the record lists each one); where the remaining iterations of a TS loop are provably identical (DB, AMORDEGRC),
//! the loop stops at the fixed point with the TS result.
#![expect(clippy::neg_cmp_op_on_partial_ord, reason = "the TS `!(x > y)` tests: NaN takes the negated branch")]

use uo_jsnum::conv::truthy;
use uo_jsnum::math::{abs, ceil, floor, log, log10, max, min, pow, round, sign, sqrt, trunc};

use super::daycount::{
    Bond, CDate, coup_day_bs, coup_days, coup_days_nc, coup_ncd, coup_num, coup_pcd, coupon_period, days_in_year, diff_date, dim, edate,
    year_frac, year_frac_parts,
};
use super::{F64Buf, LOOP_BUDGET, PRICE_BUDGET, Steps, type_error};
use crate::dates::serial_to_ymd;
use crate::fnreg::{CallArgs, FnBody, FnContext};
use crate::functions::shared::mathu::{MAX_NUM_ARGS, NumSpec, Nums, Raw, atp_fn, atp_num, atp_raw, each_number_ref, lift_scalars, num_fn};
use crate::functions::shared::{EMPTY, R, Stop, arg, bodies, err, len, num, num_or_err, scalar, to_num};
use crate::libm::{cr_log, xl_exp};
use crate::math_util::{Num, RoundMode, decimal_round, excel_power, fin};
use crate::value::{ErrorCode, Scalar, Value};
use crate::xlnum;

/// The bodies of `financial.ts`.
pub(super) const BODIES: &[(&str, FnBody)] = bodies![
    "FV" => fv,
    "PV" => pv,
    "PMT" => pmt,
    "IPMT" => ipmt,
    "PPMT" => ppmt,
    "NPER" => nper,
    "RATE" => rate,
    "ISPMT" => ispmt,
    "RRI" => rri,
    "PDURATION" => pduration,
    "NPV" => npv,
    "IRR" => irr,
    "MIRR" => mirr,
    "XNPV" => xnpv,
    "XIRR" => xirr,
    "FVSCHEDULE" => fvschedule,
    "CUMIPMT" => cumipmt,
    "CUMPRINC" => cumprinc,
    "EFFECT" => effect,
    "NOMINAL" => nominal,
    "SLN" => sln,
    "SYD" => syd,
    "DB" => db,
    "DDB" => ddb,
    "VDB" => vdb,
    "AMORDEGRC" => amordegrc,
    "AMORLINC" => amorlinc,
    "DOLLARDE" => dollarde,
    "DOLLARFR" => dollarfr,
    "COUPDAYBS" => coupdaybs,
    "COUPDAYS" => coupdays,
    "COUPDAYSNC" => coupdaysnc,
    "COUPNCD" => coupncd,
    "COUPNUM" => coupnum,
    "COUPPCD" => couppcd,
    "PRICE" => price,
    "YIELD" => yield_fn,
    "DURATION" => duration,
    "MDURATION" => mduration,
    "DISC" => disc,
    "INTRATE" => intrate,
    "RECEIVED" => received,
    "PRICEDISC" => pricedisc,
    "YIELDDISC" => yielddisc,
    "PRICEMAT" => pricemat,
    "YIELDMAT" => yieldmat,
    "ACCRINTM" => accrintm,
    "ACCRINT" => accrint,
    "TBILLPRICE" => tbillprice,
    "TBILLYIELD" => tbillyield,
    "TBILLEQ" => tbilleq,
    "ODDLPRICE" => oddlprice,
    "ODDLYIELD" => oddlyield,
    "ODDFPRICE" => oddfprice,
    "ODDFYIELD" => oddfyield,
];

/// `pw(x, y)`: `excelPower`, an Excel error as NaN.
#[inline]
fn pw(x: f64, y: f64) -> f64 {
    excel_power(x, y).unwrap_or(f64::NAN)
}

/// A number or an error as a body result (`fin` is applied by the factory).
#[inline]
fn val(r: Num) -> R<Value> {
    Ok(num_or_err(r))
}

/// An error as a body result.
#[inline]
fn e(c: ErrorCode) -> R<Value> {
    Ok(err(c))
}

/// `fin(x)` as a body result (the bodies that are not factories).
#[inline]
fn finv(x: f64) -> R<Value> {
    Ok(num_or_err(fin(x)))
}

/// An Excel error of a helper as the body's value (a host throw goes on).
fn err_value(r: R<()>) -> R<Option<Value>> {
    match r {
        Ok(()) => Ok(None),
        Err(Stop::Err(c)) => Ok(Some(err(c))),
        Err(t) => Err(t),
    }
}

// ---------------------------------------------------------------- time value of money

/// `fvOf(r, n, pmt, pv, t)`.
pub(super) fn fv_of(r: f64, n: f64, pmt: f64, pv: f64, t: f64) -> f64 {
    if r == 0.0 {
        return -(pv + pmt * n);
    }
    let q = pw(1.0 + r, n);
    -(pv * q + annuity(r, q, pmt, t))
}

/// `pvOf(r, n, pmt, fv, t)`.
fn pv_of(r: f64, n: f64, pmt: f64, fv: f64, t: f64) -> f64 {
    if r == 0.0 {
        return -(fv + pmt * n);
    }
    let q = pw(1.0 + r, n);
    if q == 0.0 {
        return f64::NAN;
    }
    if !q.is_finite() {
        return f64::INFINITY;
    }
    (-fv - annuity(r, q, pmt, t)) / q
}

/// `annuity(r, q, pmt, t)`: pmt·(1+r·t)·(q−1)/r in Excel's order.
#[inline]
fn annuity(r: f64, q: f64, pmt: f64, t: f64) -> f64 {
    let k = (q - 1.0) / r;
    if truthy(t) { pmt * (k * (1.0 + r)) } else { pmt * k }
}

/// A loan with Excel's own `ln(1 + r)` and `e^x − 1` ([`crate::xlnum`]), so that a small rate keeps its digits: every
/// payment is a part of `(pv + fv) / ((1 + r)^−n − 1)`. Bit for bit on 2,220 payments and 1,790 of their parts.
struct Loan {
    /// `ln(1 + r)`
    l: f64,
    b: f64,
    fv: f64,
    n: f64,
    /// the rate; discounted a period when the payments come first
    w: f64,
}

impl Loan {
    /// `None` when the growth is not a number (r ≤ −1).
    fn new(r: f64, n: f64, pv: f64, fv: f64, t: f64) -> Option<Loan> {
        let l = xlnum::log1p(r);
        let d = xlnum::expm1(-n * l);
        if !l.is_finite() || !d.is_finite() {
            return None;
        }
        Some(Loan { l, b: (pv + fv) / d, fv, n, w: if truthy(t) { 1.0 / (1.0 / r + 1.0) } else { r } })
    }

    fn payment(&self) -> f64 {
        (self.fv + self.b) * self.w
    }

    /// The interest of the payment `per`.
    fn interest(&self, per: f64) -> f64 {
        (self.fv - self.b * xlnum::expm1((per - 1.0 - self.n) * self.l)) * self.w
    }

    /// The principal of the payment `per`.
    fn principal(&self, per: f64) -> f64 {
        self.b * xl_exp((per - 1.0 - self.n) * self.l) * self.w
    }
}

/// Excel has no subnormal numbers: they are 0.
fn no_rate(r: f64) -> bool {
    abs(r) < f64::MIN_POSITIVE
}

/// `pmtOf(r, n, pv, fv, t)`.
pub(super) fn pmt_of(r: f64, n: f64, pv: f64, fv: f64, t: f64) -> f64 {
    if no_rate(r) {
        return -(pv + fv) / n;
    }
    Loan::new(r, n, pv, fv, t).map_or(f64::NAN, |l| l.payment())
}

/// `ipmtOf(r, per, n, pv, fv, t)`; the first payment has no interest when it comes first.
fn ipmt_of(r: f64, per: f64, n: f64, pv: f64, fv: f64, t: f64) -> f64 {
    if no_rate(r) || (truthy(t) && per == 1.0) {
        return 0.0;
    }
    Loan::new(r, n, pv, fv, t).map_or(f64::NAN, |l| l.interest(per))
}

/// The principal of the payment `per`.
fn ppmt_of(r: f64, per: f64, n: f64, pv: f64, fv: f64, t: f64) -> f64 {
    if no_rate(r) || (truthy(t) && per == 1.0) {
        return pmt_of(r, n, pv, fv, t);
    }
    Loan::new(r, n, pv, fv, t).map_or(f64::NAN, |l| l.principal(per))
}

/// `typeArg(t)`.
#[inline]
fn type_arg(t: f64) -> f64 {
    if t != 0.0 { 1.0 } else { 0.0 }
}

const TVM: NumSpec = NumSpec::new(3, 5).defaults(&[0.0, 0.0]);
const TVM_PER: NumSpec = NumSpec::new(4, 6).defaults(&[0.0, 0.0]);

fn fv(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    num_fn(a, ctx, &TVM, |x, _| Ok(num(fv_of(x.at(0), x.at(1), x.at(2), x.at(3), type_arg(x.at(4))))))
}

fn pv(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    num_fn(a, ctx, &TVM, |x, _| {
        let v = pv_of(x.at(0), x.at(1), x.at(2), x.at(3), type_arg(x.at(4)));
        // measured by the TS: PV(−1;10;−100) = #DIV/0!
        if v.is_nan() { e(ErrorCode::Div0) } else { Ok(num(v)) }
    })
}

fn pmt(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    num_fn(a, ctx, &TVM, |x, _| {
        if x.at(1) == 0.0 {
            return e(ErrorCode::Num);
        }
        Ok(num(pmt_of(x.at(0), x.at(1), x.at(2), x.at(3), type_arg(x.at(4)))))
    })
}

fn ipmt(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    num_fn(a, ctx, &TVM_PER, |x, _| {
        let (per, n) = (x.at(1), x.at(2));
        if per < 1.0 || per >= n + 1.0 {
            return e(ErrorCode::Num);
        }
        Ok(num(ipmt_of(x.at(0), per, n, x.at(3), x.at(4), type_arg(x.at(5)))))
    })
}

fn ppmt(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    num_fn(a, ctx, &TVM_PER, |x, _| {
        let (r, per, n, p, f) = (x.at(0), x.at(1), x.at(2), x.at(3), x.at(4));
        if per < 1.0 || per >= n + 1.0 {
            return e(ErrorCode::Num);
        }
        let tt = type_arg(x.at(5));
        Ok(num(ppmt_of(r, per, n, p, f, tt)))
    })
}

fn nper(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    num_fn(a, ctx, &TVM, |x, _| {
        let (r, p, v, f) = (x.at(0), x.at(1), x.at(2), x.at(3));
        let tt = type_arg(x.at(4));
        if r == 0.0 {
            return if p == 0.0 { e(ErrorCode::Div0) } else { Ok(num(-(v + f) / p)) };
        }
        let a = p * (1.0 + r * tt) - f * r;
        let b = p * (1.0 + r * tt) + v * r;
        if b == 0.0 {
            return e(ErrorCode::Num);
        }
        let q = a / b;
        if !(q > 0.0) || r <= -1.0 {
            return e(ErrorCode::Num);
        }
        Ok(num(log(q) / log(1.0 + r)))
    })
}
/// `x^n` as RATE has it: by squaring for whole periods.
fn power_by_squaring(x: f64, n: f64) -> f64 {
    if n < 0.0 || n != floor(n) || !n.is_finite() {
        return log_pow(x, n);
    }
    let (mut x, mut n, mut r) = (x, n, 1.0);
    // at most 1,024 halvings
    while n > 0.0 {
        if n % 2.0 != 0.0 {
            r *= x;
        }
        x *= x;
        n = floor(n / 2.0);
    }
    r
}

/// `rateOf(n, p, v, f, t, guess)`: Excel's secant, bit for bit on 457 of 467 rates, also the ones near 0, where the balance
/// is only rounding.
fn rate_of(n: f64, p: f64, v: f64, f: f64, t: f64, guess: f64) -> Num {
    let balance = |r: f64| -> f64 {
        if r == 0.0 {
            return v + p * n + f;
        }
        let q = power_by_squaring(1.0 + r, n);
        v * q + p * ((q - 1.0) / r * (1.0 + r * t)) + f
    };
    // a rate of −100% loses everything in a period: it solves the equation, but is no rate
    excel_secant(guess, true, balance).and_then(|r| if 1.0 + r > 1e-9 { Ok(r) } else { Err(ErrorCode::Num) })
}

fn rate(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    const S: NumSpec = NumSpec::new(3, 6).defaults(&[0.0, 0.0, 0.1]);
    num_fn(a, ctx, &S, |x, _| val(rate_of(x.at(0), x.at(1), x.at(2), x.at(3), type_arg(x.at(4)), x.at(5))))
}

fn ispmt(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    num_fn(a, ctx, &NumSpec::new(4, 4), |x, _| {
        let (r, per, n, v) = (x.at(0), x.at(1), x.at(2), x.at(3));
        if n == 0.0 { e(ErrorCode::Div0) } else { Ok(num(v * r * (per / n - 1.0))) }
    })
}

fn rri(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    num_fn(a, ctx, &NumSpec::new(3, 3), |x, _| {
        let (n, v, f) = (x.at(0), x.at(1), x.at(2));
        if n <= 0.0 || v == 0.0 {
            return e(ErrorCode::Num);
        }
        Ok(num(pw(f / v, 1.0 / n) - 1.0))
    })
}

fn pduration(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    num_fn(a, ctx, &NumSpec::new(3, 3), |x, _| {
        let (r, v, f) = (x.at(0), x.at(1), x.at(2));
        if r <= 0.0 || v <= 0.0 || f <= 0.0 {
            return e(ErrorCode::Num);
        }
        Ok(num((log(f) - log(v)) / log(1.0 + r)))
    })
}

// ---------------------------------------------------------------- cash flows

/// `eachNumber([v], ctx, f)` for one argument: a reference or an array visits its numbers (an error stops), a direct
/// scalar converts (empty skipped), a LAMBDA is `#CALC!`.
fn each_flow(v: &Value, ctx: &mut dyn FnContext, f: &mut dyn FnMut(f64)) -> R<()> {
    match v {
        Value::Ref(r) => each_number_ref(r, ctx, f),
        Value::Array(x) => {
            for &s in x.data.iter() {
                match s {
                    Scalar::Num(n) => f(n),
                    Scalar::Err(c) => return Err(Stop::Err(c)),
                    _ => {}
                }
            }
            Ok(())
        }
        Value::Lambda(_) => Err(Stop::Err(ErrorCode::Calc)),
        Value::Scalar(Scalar::Empty) => Ok(()),
        Value::Scalar(s) => {
            f(to_num(ctx, *s)?);
            Ok(())
        }
    }
}

fn npv(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    let r = match to_num(ctx, scalar(a, 0).unwrap_or(Scalar::Empty)) {
        Ok(r) => r,
        Err(c) => return e(c),
    };
    if r == -1.0 {
        return e(ErrorCode::Div0);
    }
    // the flows are summed as they are visited (the TS collects them first: same terms in the same order)
    let (mut s, mut i) = (0.0, 0.0);
    let mut add = |x: f64| {
        i += 1.0;
        s += x / pw(1.0 + r, i);
    };
    for k in 1..len(a) {
        // measured by the TS: an omitted argument counts as a period of value 0 (NPV(10%;;2) = 2/1,1²)
        let v = match arg(a, k) {
            None | Some(Value::Scalar(Scalar::Empty)) => &Value::Scalar(Scalar::Num(0.0)),
            Some(v) => v,
        };
        if let Some(x) = err_value(each_flow(v, ctx, &mut add))? {
            return Ok(x);
        }
    }
    finv(s)
}

/// `arrayFlows(v, ctx)`: the numbers of a matrix/reference (IRR, MIRR: text and empty skipped; an error inside a
/// matrix of flows = `#VALUE!`).
fn array_flows(v: Option<&Value>, ctx: &mut dyn FnContext, out: &mut F64Buf) -> R<()> {
    let v = v.unwrap_or(&EMPTY);
    if let Value::Scalar(Scalar::Err(c)) = v {
        return Err(Stop::Err(*c));
    }
    match each_flow(v, ctx, &mut |x| out.push(x)) {
        Err(Stop::Err(_)) if matches!(v, Value::Array(_) | Value::Ref(_)) => Err(Stop::Err(ErrorCode::Value)),
        r => r,
    }
}
/// The secant of RATE and IRR: from `start` and 0.001 beside it, against the sign of `f` when `falls` (the side where `f`
/// goes down) and with it otherwise. It ends when the last step and `f` are both under 1E−7. With large amounts the rounding of `f` alone
/// is over that: where it stops changing, 1E−4 is enough (of 70 flows of 1E+9 to 1E+13 the ones left at 8.0E−5 have a rate, and
/// the ones at 1.1E−4 are `#NUM!`). 198 steps are enough for Excel and 201 are not.
fn excel_secant(start: f64, falls: bool, f: impl Fn(f64) -> f64) -> Num {
    let (mut a, mut fa) = (start, f(start));
    let mut b = if (fa > 0.0) == falls { a - 0.001 } else { a + 0.001 };
    let mut fb = f(b);
    for _ in 0..200 {
        if !fb.is_finite() {
            return Err(ErrorCode::Num);
        }
        if abs(b - a) < 1e-7 && (abs(fb) < 1e-7 || (fb == fa && abs(fb) < 1e-4)) {
            return Ok(b);
        }
        let next = b - fb * (b - a) / (fb - fa);
        (a, fa) = (b, fb);
        b = next;
        fb = f(b);
    }
    Err(ErrorCode::Num)
}

/// `irrOf(vs, guess)`: the secant over the discount of a period, `1/(1 + r)` (all of 745 rates to 14 digits, two thirds
/// bit for bit).
fn irr_of(vs: &[f64], guess: f64) -> Num {
    if !vs.iter().any(|&x| x > 0.0) || !vs.iter().any(|&x| x < 0.0) {
        return Err(ErrorCode::Num);
    }
    // no growth for a discount, or one that is lost beside 1: 1E+15 is a guess for Excel and 1E+16 is not
    if guess <= -1.0 || 1.0 + 1.0 / (1.0 + guess) == 1.0 {
        return Err(ErrorCode::Value);
    }
    let discount = excel_secant(1.0 / (1.0 + guess), false, |v| {
        let (mut f, mut d) = (0.0, 1.0);
        for x in vs {
            f += x / d;
            d *= 1.0 / v;
        }
        f
    })?;
    // under 0 the growth is over −100%
    if discount > 0.0 { Ok(1.0 / discount - 1.0) } else { Err(ErrorCode::Num) }
}

fn irr(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    let mut vs = F64Buf::new();
    if let Some(x) = err_value(array_flows(arg(a, 0), ctx, &mut vs))? {
        return Ok(x);
    }
    let mut g = 0.1;
    if len(a) > 1 {
        match scalar(a, 1) {
            None | Some(Scalar::Empty) => {}
            Some(s) => match to_num(ctx, s) {
                Ok(n) => g = n,
                Err(c) => return e(c),
            },
        }
    }
    val(irr_of(vs.as_slice(), g))
}

fn mirr(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    let mut vs = F64Buf::new();
    if let Some(x) = err_value(array_flows(arg(a, 0), ctx, &mut vs))? {
        return Ok(x);
    }
    let fr = to_num(ctx, scalar(a, 1).unwrap_or(Scalar::Empty));
    let rr = to_num(ctx, scalar(a, 2).unwrap_or(Scalar::Empty));
    let fr = match fr {
        Ok(x) => x,
        Err(c) => return e(c),
    };
    let rr = match rr {
        Ok(x) => x,
        Err(c) => return e(c),
    };
    let vs = vs.as_slice();
    let n = vs.len() as f64;
    let (mut pos, mut neg) = (0.0, 0.0);
    let mut i = 0.0;
    for &v in vs {
        if v > 0.0 {
            pos += v * pow(1.0 + rr, n - 1.0 - i);
        } else if v < 0.0 {
            neg += v / pow(1.0 + fr, i);
        }
        i += 1.0;
    }
    // measured by the TS: no positive flow = −100%; no negative = #DIV/0!
    if neg == 0.0 || n < 2.0 {
        return e(ErrorCode::Div0);
    }
    finv(pow(-pos / neg, 1.0 / (n - 1.0)) - 1.0)
}

/// `atpNum(atpRaw(v))` of `math-util.ts` for a scalar position: an array reaches `toNumber` as an object (the TS
/// `TypeError`).
fn atp_scalar(v: Option<&Value>, ctx: &mut dyn FnContext) -> R<Num> {
    match atp_raw(v, ctx)? {
        Raw::S(s) => Ok(atp_num(ctx, s)),
        Raw::A(_) => Err(type_error()),
    }
}

/// `atpArray(v, ctx)`: the values/dates of XNPV/XIRR (measured by the TS: text, boolean or empty inside a list =
/// `#NUM!`).
fn atp_array(v: Option<&Value>, ctx: &mut dyn FnContext, items: bool, out: &mut Vec<f64>) -> R<()> {
    let one = |x: Scalar, multi: bool, ctx: &dyn FnContext, out: &mut Vec<f64>| -> R<()> {
        match x {
            Scalar::Err(c) => Err(Stop::Err(c)),
            Scalar::Num(n) => {
                out.push(n);
                Ok(())
            }
            _ if multi => Err(Stop::Err(ErrorCode::Num)),
            Scalar::Empty | Scalar::Bool(_) => Err(Stop::Err(ErrorCode::Value)),
            Scalar::Str(_) => {
                out.push(atp_num(ctx, x)?);
                Ok(())
            }
        }
    };
    match v {
        None | Some(Value::Scalar(Scalar::Empty)) => Err(Stop::Err(ErrorCode::NA)),
        Some(Value::Scalar(s)) => one(*s, false, ctx, out),
        // a LAMBDA in a 1 × 1 matrix reaches `toNumber` (the TS `TypeError`)
        Some(Value::Lambda(_)) => Err(type_error()),
        Some(Value::Array(m)) => {
            let multi = m.data.len() > 1 && !items;
            m.data.iter().try_for_each(|&x| one(x, multi, ctx, out))
        }
        Some(Value::Ref(r)) => {
            if r.single().is_none() {
                return Err(Stop::Err(ErrorCode::Value));
            }
            let m = ctx.values(r, 0)?;
            let multi = m.data.len() > 1;
            m.data.iter().try_for_each(|&x| one(x, multi, ctx, out))
        }
    }
}

/// `xArgs(args, ctx, vi)`: values and truncated dates (same length, every date ≥ the first and ≥ 0).
fn x_args(a: &CallArgs<'_>, ctx: &mut dyn FnContext, vi: usize, xirr: bool, vs: &mut Vec<f64>, ds: &mut Vec<f64>) -> R<()> {
    // XIRR reads the items of an array as it does a number (a text of one is the number, any other text #VALUE!), once it
    // knows that there are as many dates; XNPV answers #NUM! to all of them
    if let (true, Some(Value::Array(v)), Some(Value::Array(d))) = (xirr, arg(a, vi), arg(a, vi + 1))
        && v.data.len() != d.data.len()
    {
        return Err(Stop::Err(ErrorCode::Num));
    }
    atp_array(arg(a, vi), ctx, xirr, vs)?;
    atp_array(arg(a, vi + 1), ctx, xirr, ds)?;
    if vs.len() != ds.len() {
        return Err(Stop::Err(ErrorCode::Num));
    }
    let d0 = trunc(ds.first().copied().unwrap_or(f64::NAN));
    for d in ds.iter_mut() {
        *d = trunc(*d);
        if *d < d0 || *d < 0.0 {
            return Err(Stop::Err(ErrorCode::Num));
        }
    }
    Ok(())
}

fn xnpv(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    let r = match atp_scalar(arg(a, 0), ctx)? {
        Ok(r) => r,
        Err(c) => return e(c),
    };
    let (mut vs, mut ds) = (Vec::new(), Vec::new());
    if let Some(x) = err_value(x_args(a, ctx, 1, false, &mut vs, &mut ds))? {
        return Ok(x);
    }
    // measured by the TS: XNPV(0;…) and a negative rate = #NUM!
    if r <= 0.0 {
        return e(ErrorCode::Num);
    }
    let mut s = 0.0;
    for (v, d) in vs.iter().zip(&ds) {
        s += v / pw(1.0 + r, (d - ds[0]) / 365.0);
    }
    finv(s)
}

/// Doublings of the guess, and halvings of the distance to −1, before XIRR gives up.
const XIRR_BRACKETS: u32 = 1100;
/// The powers those may take: with more than 18,000 flows the search gives up sooner, but not before 100 doublings.
const XIRR_POWERS: usize = 20_000_000;

/// Excel halves an interval (3,940 rates of 4,526 bit for bit, the rest an edge of the search). The sign of the plain sum
/// of the flows says on which side of 0 the rate is: over it the intervals are `0..guess`, then the guess doubled each
/// time; under it `−guess..0`, then half of what is left to −1. The last middle is the result when half the interval is
/// under `1E−8·(|r| + 0.5)`, so it is up to 6E−9 away from the root of a usual rate.
fn xirr_of(vs: &[f64], ds: &[f64], guess: f64) -> Num {
    if !vs.iter().any(|&x| x > 0.0) || !vs.iter().any(|&x| x < 0.0) {
        return Err(ErrorCode::Num);
    }
    // an investment is negative first; a loan is the same rate with the signs changed. (Excel answers 2.98E−09 when the
    // first flow is 0, a known error that is not copied: the first flow that is not 0 counts.)
    let sign = if vs.iter().find(|&&x| x != 0.0).is_some_and(|&x| x > 0.0) { -1.0 } else { 1.0 };
    // the value of the flows at a rate, and the sum of their sizes
    let value = |r: f64| {
        let (mut f, mut size) = (0.0, 0.0);
        for (v, dt) in vs.iter().zip(ds) {
            let x = v / pw(1.0 + r, (dt - ds[0]) / 365.0);
            f += x;
            size += abs(x);
        }
        (f * sign, size)
    };
    let guess = if guess == 0.0 { 1e-5 } else { guess };
    let total = vs.iter().sum::<f64>() * sign;
    let up = total > 0.0 || (total == 0.0 && guess > 0.0);
    let (mut lo, mut hi) = if up { (0.0, guess) } else { (-abs(guess), 0.0) };
    if hi < lo || lo <= -1.0 {
        return Err(ErrorCode::Num);
    }
    let most = u32::try_from(XIRR_POWERS / vs.len().max(1)).unwrap_or(XIRR_BRACKETS);
    let mut brackets = Steps::new(most.clamp(100, XIRR_BRACKETS));
    loop {
        let (f, _) = value(if up { hi } else { lo });
        if f.is_nan() {
            return Err(ErrorCode::Num);
        }
        if (f > 0.0) != up {
            break;
        }
        brackets.tick()?;
        if up {
            (lo, hi) = (hi, hi * 2.0);
        } else {
            (lo, hi) = (lo - (1.0 + lo) / 2.0, lo);
        }
        if !hi.is_finite() || lo <= -1.0 {
            return Err(ErrorCode::Num);
        }
    }
    loop {
        let half = (hi - lo) / 2.0;
        let mid = hi - half;
        let (f, size) = value(mid);
        let near = half <= 1e-8 * (abs(mid) + 0.5);
        // under 0, where the value is steep, it has to be small as well
        if near && (up || abs(f) <= 1e-8 * size) || mid == hi || mid == lo {
            return Ok(mid);
        }
        if f > 0.0 {
            lo = mid;
        } else {
            hi = mid;
        }
    }
}

fn xirr(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    let (mut vs, mut ds) = (Vec::new(), Vec::new());
    if let Some(x) = err_value(x_args(a, ctx, 0, true, &mut vs, &mut ds))? {
        return Ok(x);
    }
    let mut g = 0.1;
    if len(a) > 2 && !matches!(arg(a, 2), None | Some(Value::Scalar(Scalar::Empty))) {
        match atp_scalar(arg(a, 2), ctx)? {
            Ok(n) => g = n,
            Err(c) => return e(c),
        }
    }
    val(xirr_of(&vs, &ds, g))
}

fn fvschedule(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    let p = match atp_scalar(arg(a, 0), ctx)? {
        Ok(p) => p,
        Err(c) => return e(c),
    };
    let mut v = p;
    match arg(a, 1).unwrap_or(&EMPTY) {
        s @ (Value::Ref(_) | Value::Array(_)) => {
            let m = match s {
                Value::Array(m) => m.clone(),
                Value::Ref(r) => match r.single() {
                    Some(_) => ctx.values(r, 0)?,
                    None => return e(ErrorCode::Value),
                },
                _ => return e(ErrorCode::Value),
            };
            // every rate is checked before the product (an error after a valid rate wins)
            for &x in m.data.iter() {
                match x {
                    Scalar::Err(c) => return e(c),
                    Scalar::Empty | Scalar::Num(_) => {}
                    _ => return e(ErrorCode::Value),
                }
            }
            for &x in m.data.iter() {
                let r = if let Scalar::Num(r) = x { r } else { 0.0 };
                v *= 1.0 + r;
            }
        }
        Value::Lambda(_) => return e(ErrorCode::Value),
        s => match atp_scalar(Some(s), ctx)? {
            Ok(r) => v *= 1.0 + r,
            Err(c) => return e(c),
        },
    }
    finv(v)
}

/// `cumArgs(a)`: rate, periods and value positive, 1 ≤ start ≤ end ≤ periods, type 0 or 1.
fn cum_args(x: &Nums) -> Option<ErrorCode> {
    let (r, n, v, s, e, t) = (x.at(0), x.at(1), x.at(2), x.at(3), x.at(4), x.at(5));
    if r <= 0.0 || n <= 0.0 || v <= 0.0 || s < 1.0 || e < 1.0 || s > e || e > n || (t != 0.0 && t != 1.0) {
        return Some(ErrorCode::Num);
    }
    None
}

/// The periods `s..=e` of CUMIPMT/CUMPRINC, each passed to `f` (`#NUM!` past [`LOOP_BUDGET`] periods: the TS loop
/// never ends for an infinite end and takes seconds past a few million).
fn cum_periods(s: f64, e: f64, mut f: impl FnMut(f64)) -> Result<(), ErrorCode> {
    if e - s >= f64::from(LOOP_BUDGET) {
        return Err(ErrorCode::Num);
    }
    let mut steps = Steps::new(LOOP_BUDGET);
    let mut i = s;
    while i <= e {
        steps.tick()?;
        f(i);
        i += 1.0;
    }
    Ok(())
}

/// The sum of the principal of the payments, or their interest: the payments less that sum.
fn cumulative(a: &CallArgs<'_>, ctx: &mut dyn FnContext, interest: bool) -> R<Value> {
    atp_fn(a, ctx, &NumSpec::new(6, 6), |x, _| {
        if let Some(c) = cum_args(x) {
            return e(c);
        }
        let (r, n, v, t) = (x.at(0), x.at(1), x.at(2), x.at(5));
        // measured by the TS: CUMIPMT(…;1,5;3,7;…) = periods 2 and 3
        let (start, end) = (ceil(x.at(3)), trunc(x.at(4)));
        let loan = if no_rate(r) { None } else { Loan::new(r, n, v, 0.0, t) };
        if loan.is_none() && !no_rate(r) {
            return e(ErrorCode::Num);
        }
        let pmt = pmt_of(r, n, v, 0.0, t);
        let mut z = 0.0;
        let step = |i: f64| z += loan.as_ref().filter(|_| !truthy(t) || i != 1.0).map_or(pmt, |l| l.principal(i));
        if let Err(c) = cum_periods(start, end, step) {
            return e(c);
        }
        Ok(num(if interest { pmt * (end - start + 1.0) - z } else { z }))
    })
}

fn cumipmt(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    cumulative(a, ctx, true)
}

fn cumprinc(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    cumulative(a, ctx, false)
}

fn effect(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &NumSpec::new(2, 2), |x, _| {
        let (nom, n) = (x.at(0), trunc(x.at(1)));
        if nom <= 0.0 || n < 1.0 {
            return e(ErrorCode::Num);
        }
        Ok(num(pw(1.0 + nom / n, n) - 1.0))
    })
}

fn nominal(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &NumSpec::new(2, 2), |x, _| {
        let (eff, n) = (x.at(0), trunc(x.at(1)));
        if eff <= 0.0 || n < 1.0 {
            return e(ErrorCode::Num);
        }
        Ok(num((pw(1.0 + eff, 1.0 / n) - 1.0) * n))
    })
}

// ---------------------------------------------------------------- depreciation

fn sln(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    num_fn(a, ctx, &NumSpec::new(3, 3), |x, _| {
        let (c, s, l) = (x.at(0), x.at(1), x.at(2));
        if l == 0.0 { e(ErrorCode::Div0) } else { Ok(num((c - s) / l)) }
    })
}

fn syd(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    num_fn(a, ctx, &NumSpec::new(4, 4), |x, _| {
        let (c, s, l, p) = (x.at(0), x.at(1), x.at(2), x.at(3));
        if l <= 0.0 || p <= 0.0 || p > l {
            return e(ErrorCode::Num);
        }
        Ok(num(((c - s) * (l - p + 1.0) * 2.0) / (l * (l + 1.0))))
    })
}

/// The same double, or NaN for NaN (a fixed point of an iteration).
#[inline]
fn same(a: f64, b: f64) -> bool {
    a.to_bits() == b.to_bits() || (a.is_nan() && b.is_nan())
}

fn db(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    num_fn(a, ctx, &NumSpec::new(4, 5).defaults(&[12.0]), |x, _| {
        let (c, s, l, p) = (x.at(0), x.at(1), x.at(2), x.at(3));
        let months = trunc(x.at(4));
        // a NaN month passes, as the TS comparisons
        if months < 1.0 || months > 12.0 || s < 0.0 || c < 0.0 || l < 1.0 || p <= 0.0 {
            return e(ErrorCode::Num);
        }
        let per = trunc(p);
        let extra = if months < 12.0 { 1.0 } else { 0.0 };
        if per > l + extra || p > l + 1.0 {
            return e(ErrorCode::Num);
        }
        if c == 0.0 {
            return Ok(num(0.0));
        }
        let mut rate_d = 1.0 - pw(s / c, 1.0 / l);
        rate_d = round(rate_d * 1000.0) / 1000.0;
        let first = (c * rate_d * months) / 12.0;
        if per == 1.0 {
            return Ok(num(first));
        }
        let mut book = c - first;
        let mut d = 0.0;
        let imax = trunc(min(l, per));
        // `book` decays (or grows) geometrically: it reaches a fixed point (0, a subnormal, ±∞, NaN) within ≈ 1.5M
        // steps, after which every step repeats — the loop stops there with the TS result
        let mut steps = Steps::new(LOOP_BUDGET);
        let mut i = 2.0;
        while i <= imax {
            if let Err(c) = steps.tick() {
                return e(c);
            }
            let before = book;
            d = book * rate_d;
            book -= d;
            if same(before, book) {
                break;
            }
            i += 1.0;
        }
        if per > l {
            d = (book * rate_d * (12.0 - months)) / 12.0;
        }
        Ok(num(d))
    })
}

/// `ddbOf(c, s, l, p, f)`: min(book·rate; book − salvage), book = cost·(1−rate)^(period−1).
fn ddb_of(c: f64, s: f64, l: f64, p: f64, f: f64) -> f64 {
    let rr = min(f / l, 1.0);
    let book = if p <= 1.0 { c } else { c * pw(1.0 - rr, p - 1.0) };
    max(0.0, min(book * rr, book - s))
}

fn ddb(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    num_fn(a, ctx, &NumSpec::new(4, 5).defaults(&[2.0]), |x, _| {
        let (c, s, l, p, f) = (x.at(0), x.at(1), x.at(2), x.at(3), x.at(4));
        if c < 0.0 || s < 0.0 || f <= 0.0 || l <= 0.0 || p <= 0.0 || p > l {
            return e(ErrorCode::Num);
        }
        Ok(num(ddb_of(c, s, l, p, f)))
    })
}

/// The declining balance from `st` to `en` that turns to the straight line when this gives more, period by period from the
/// book value: bit for bit on 650 calls. A start inside a period shifts them all: its fraction is the first, and the
/// periods of one follow. `#NUM!` past the step budget.
fn declining_to_linear(c: f64, s: f64, l: f64, st: f64, en: f64, f: f64, steps: &mut Steps) -> Num {
    if !steps.fits(ceil(en)) {
        return Err(ErrorCode::Num);
    }
    let rate = f / l;
    let (mut book, mut at, mut sum) = (c, st - floor(st), 0.0);
    // a salvage over the cost is written off, with the sign it has, in the first whole period
    if at > 0.0 && book > s {
        book -= max(min(book * rate, book - s), (book - s) / l) * at;
    }
    while at < en {
        steps.tick()?;
        let declining = min(book * rate, book - s);
        let linear = (book - s) / max(1.0, l - at);
        if linear > declining && book > s {
            return Ok(sum + linear * (en - max(st, at)));
        }
        book -= declining;
        if at >= st {
            sum += declining * min(1.0, en - at);
        }
        at += 1.0;
    }
    Ok(sum)
}

fn vdb(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    let mut xs = [0.0; 7];
    for (i, x) in xs.iter_mut().enumerate() {
        if i >= len(a) {
            *x = if i == 5 { 2.0 } else { 0.0 };
            continue;
        }
        let v = scalar(a, i).unwrap_or(Scalar::Empty);
        if i == 6 && matches!(v, Scalar::Str(_)) {
            return e(ErrorCode::Value);
        }
        *x = match to_num(ctx, v) {
            Ok(n) => n,
            Err(c) => return e(c),
        };
    }
    let [c, s, l, st, en, f, ns] = xs;
    if st < 0.0 || en < st || en > l || c < 0.0 || s < 0.0 || f < 0.0 || l <= 0.0 {
        return e(ErrorCode::Num);
    }
    let int_start = floor(st);
    let int_end = ceil(en);
    // the periods: a step budget (the TS takes seconds past a few million periods, forever for an infinite life)
    let mut steps = Steps::new(LOOP_BUDGET);
    if truthy(ns) {
        if !steps.fits(int_end - int_start) {
            return e(ErrorCode::Num);
        }
        let mut res = 0.0;
        let mut i = int_start + 1.0;
        while i <= int_end {
            if let Err(c) = steps.tick() {
                return e(c);
            }
            let mut term = ddb_of(c, s, l, i, f);
            if i == int_start + 1.0 {
                term *= min(en, int_start + 1.0) - st;
            } else if i == int_end {
                term *= en + 1.0 - int_end;
            }
            res += term;
            i += 1.0;
        }
        return finv(res);
    }
    match declining_to_linear(c, s, l, st, en, f, &mut steps) {
        Ok(x) => finv(x),
        Err(c) => e(c),
    }
}

/// `basisArg(b)`: the truncated basis 0–4 (NaN passes, as the TS).
fn basis_arg(b: f64) -> Num {
    let x = trunc(b);
    if x < 0.0 || x > 4.0 { Err(ErrorCode::Num) } else { Ok(x) }
}

/// `ROUND(x;0)` of Excel (15 digits: 327,49999999999994 → 328).
fn round_half(x: f64) -> f64 {
    decimal_round(x, 0.0, RoundMode::Half)
}

/// The usual rounding of AMORDEGRC (`sign(x)·floor(|x| + 0.5)`).
fn rnd(x: f64) -> f64 {
    sign(x) * floor(abs(x) + 0.5)
}

const AMOR: NumSpec = NumSpec::new(6, 7).defaults(&[0.0]);

fn amordegrc(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &AMOR, |x, ctx| {
        let (cost, date, first, salv, per, r) = (x.at(0), x.at(1), x.at(2), x.at(3), x.at(4), x.at(5));
        let basis = match basis_arg(x.at(6)) {
            Ok(b) if b != 2.0 => b,
            _ => return e(ErrorCode::Num),
        };
        if r <= 0.0 || per < 0.0 || salv < 0.0 || cost < 0.0 || salv > cost {
            return e(ErrorCode::Num);
        }
        let use_per = 1.0 / r;
        let coeff = if use_per < 3.0 {
            1.0
        } else if use_per < 5.0 {
            1.5
        } else if use_per <= 6.0 {
            2.0
        } else {
            2.5
        };
        let rr = r * coeff;
        // measured by the TS: at the second-to-last period of the life (⌈1/rate⌉) the rate becomes 50%; at the last,
        // the rest
        let life = ceil(use_per);
        let mut c = cost;
        let nr0 = year_frac(trunc(date), trunc(first), basis, ctx.date1904()) * rr * c;
        let n = trunc(per);
        if n == 0.0 {
            return Ok(num(round_half(nr0)));
        }
        let mut nr = rnd(nr0);
        c -= nr;
        let mut rest = c - salv;
        let mut steps = Steps::new(LOOP_BUDGET);
        let mut i = 0.0;
        while i < n {
            if let Err(c) = steps.tick() {
                return e(c);
            }
            let p = i + 1.0;
            let (c0, rest0) = (c, rest);
            nr = if p == life - 2.0 {
                rnd(c * 0.5)
            } else if p == life - 1.0 {
                c
            } else if p >= life {
                0.0
            } else {
                rnd(rr * c)
            };
            rest -= nr;
            if rest < 0.0 {
                return Ok(num(if n - i <= 1.0 { rnd(c * 0.5) } else { 0.0 }));
            }
            c -= nr;
            // the remaining steps repeat this one: past the life every step is 0 and changes nothing (`rest` was
            // checked); before it, a step that changed neither the book value nor the rest repeats until the
            // second-to-last period
            if p >= life {
                break;
            }
            if same(c0, c) && same(rest0, rest) {
                let special = life - 3.0;
                if !(special < 9_007_199_254_740_992.0) || special >= n {
                    // never reached (a NaN or infinite life, or past the last period): this step repeats to the end
                    break;
                }
                if special > i {
                    i = special;
                    continue;
                }
            }
            i += 1.0;
        }
        Ok(num(nr))
    })
}

fn amorlinc(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &AMOR, |x, ctx| {
        let (cost, date, first, salv, per, r) = (x.at(0), x.at(1), x.at(2), x.at(3), x.at(4), x.at(5));
        let basis = match basis_arg(x.at(6)) {
            Ok(b) if b != 2.0 => b,
            _ => return e(ErrorCode::Num),
        };
        if r <= 0.0 || per < 0.0 || salv < 0.0 || cost < 0.0 || salv > cost {
            return e(ErrorCode::Num);
        }
        let n = trunc(per);
        let one = cost * r;
        let delta = cost - salv;
        let r0 = year_frac(trunc(date), trunc(first), basis, ctx.date1904()) * r * cost;
        let full = trunc((cost - salv - r0) / one);
        let res = if n == 0.0 {
            r0
        } else if n <= full {
            one
        } else if n == full + 1.0 {
            delta - one * full - r0
        } else {
            0.0
        };
        Ok(num(if res > 0.0 { res } else { 0.0 }))
    })
}

fn dollarde(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &NumSpec::new(2, 2), |x, _| {
        let (d, fr) = (x.at(0), trunc(x.at(1)));
        if fr < 0.0 {
            return e(ErrorCode::Num);
        }
        if fr == 0.0 {
            return e(ErrorCode::Div0);
        }
        let i = trunc(d);
        let frac = d - i;
        Ok(num(i + (frac * pw(10.0, ceil(log10(fr)))) / fr))
    })
}

fn dollarfr(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &NumSpec::new(2, 2), |x, _| {
        let (d, fr) = (x.at(0), trunc(x.at(1)));
        if fr < 0.0 {
            return e(ErrorCode::Num);
        }
        if fr == 0.0 {
            return e(ErrorCode::Div0);
        }
        let i = trunc(d);
        let frac = d - i;
        Ok(num(i + (frac * fr) / pw(10.0, ceil(log10(fr)))))
    })
}

// ---------------------------------------------------------------- bonds

/// `bondOf(settle, mat, freq, basis)`: settlement < maturity, frequency 1/2/4, basis 0–4.
fn bond_of(settle: f64, mat: f64, freq: f64, basis: f64, d1904: bool) -> Result<Bond, ErrorCode> {
    let b = basis_arg(basis)?;
    let f = trunc(freq);
    let (s, m) = (trunc(settle), trunc(mat));
    if f != 1.0 && f != 2.0 && f != 4.0 {
        return Err(ErrorCode::Num);
    }
    if s < 0.0 || m < 0.0 || s >= m {
        return Err(ErrorCode::Num);
    }
    Ok(Bond { settle: s, mat: m, freq: f, basis: b, d1904 })
}

/// `bondOf1`: PRICE/YIELD/DURATION — settlement at serial 0 = `#NUM!` (the COUP* accept it).
fn bond_of1(settle: f64, mat: f64, freq: f64, basis: f64, d1904: bool) -> Result<Bond, ErrorCode> {
    if trunc(settle) <= 0.0 {
        return Err(ErrorCode::Num);
    }
    bond_of(settle, mat, freq, basis, d1904)
}

/// `coupFn(name, f)`: a COUP* body (`None` from a coupon walk = a TS hang: `#NUM!`).
fn coup_fn(a: &CallArgs<'_>, ctx: &mut dyn FnContext, f: fn(&Bond) -> Option<f64>) -> R<Value> {
    atp_fn(a, ctx, &NumSpec::new(3, 4).defaults(&[0.0]), |x, ctx| match bond_of(x.at(0), x.at(1), x.at(2), x.at(3), ctx.date1904()) {
        Ok(b) => val(f(&b).ok_or(ErrorCode::Num)),
        Err(c) => e(c),
    })
}

/// Whether the coupon before the settlement falls before the calendar. Excel then counts it as day 0: COUPPCD gives 0, the
/// days are counted from it, and COUPNUM is `#NUM!` (measured on every basis, `calc/rates/COUP-day-0` of the conformance
/// corpus).
fn before_calendar(b: &Bond) -> bool {
    coup_pcd(b).is_some_and(|p| p < 0.0)
}

/// A basis of months of 30 days.
fn days_30(b: &Bond) -> bool {
    b.basis == 0.0 || b.basis == 4.0
}

fn coupdaybs(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    coup_fn(a, ctx, |b| {
        if !days_30(b) {
            return Some(b.settle - max(0.0, coup_pcd(b)?));
        }
        if !before_calendar(b) {
            return coup_day_bs(b);
        }
        if b.settle < 1.0 {
            return Some(b.settle);
        }
        // from day 0 of the first year
        let (d, y0) = (serial_to_ymd(b.settle, b.d1904), serial_to_ymd(1.0, b.d1904).y);
        let day = if b.basis == 4.0 { min(d.d, 30.0) } else { d.d };
        Some((d.y - y0) * 360.0 + (d.m - 1.0) * 30.0 + day)
    })
}
fn coupdays(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    coup_fn(a, ctx, |b| {
        // the days of the real calendar: the 29 February 1900 of the serial numbers is not one of them
        let extra = b.basis == 1.0 && !b.d1904 && before_calendar(b) && coup_ncd(b)? > 60.0;
        Some(coup_days(b)? - f64::from(u8::from(extra)))
    })
}
fn coupdaysnc(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    coup_fn(a, ctx, |b| if days_30(b) { coup_days_nc(b) } else { Some(coup_ncd(b)? - b.settle) })
}
fn coupncd(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    coup_fn(a, ctx, coup_ncd)
}
fn coupnum(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    coup_fn(a, ctx, |b| if before_calendar(b) { None } else { coup_num(b) })
}
fn couppcd(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    coup_fn(a, ctx, |b| Some(max(0.0, coup_pcd(b)?)))
}

/// The coupon data of `priceOf`/`durationOf`: E (`couponPeriod`), N (`coupNum`), A (`coupDayBs`), computed once per call
/// (they do not depend on the yield; the TS recomputes the same values at each price).
#[derive(Clone, Copy)]
struct Coupons {
    e: f64,
    n: f64,
    a: f64,
}

impl Coupons {
    fn of(b: &Bond) -> Option<Self> {
        Some(Self { e: coupon_period(b)?, n: coup_num(b)?, a: coup_day_bs(b)? })
    }
}

/// The power of the bond functions: always through the logarithm, unlike POWER (249 of 250 zero-coupon prices).
fn log_pow(x: f64, y: f64) -> f64 {
    xl_exp(y * cr_log(x))
}

/// `priceOf(b, rate, yld, red)` (Excel's help; measured by the TS: DSC = E − A). `pws` counts the powers computed.
fn price_of(f: f64, c: &Coupons, rate: f64, yld: f64, red: f64, pws: &mut f64) -> f64 {
    let (e, n, a) = (c.e, c.n, c.a);
    let dsc = e - a;
    let t1 = (100.0 * rate) / f;
    if n == 1.0 {
        return (red + t1) / (1.0 + (dsc / e) * yld / f) - (t1 * a) / e;
    }
    let t2 = 1.0 + yld / f;
    let mut coupons = 0.0;
    let mut k = 1.0;
    // N coupons: bounded by the JS `Date` range (≈ 1.1M)
    while k <= n {
        coupons += t1 / log_pow(t2, k - 1.0 + dsc / e);
        k += 1.0;
    }
    *pws += n + 1.0;
    red / log_pow(t2, n - 1.0 + dsc / e) + coupons - (t1 * a) / e
}

/// A bond as its yield sees it: `slope` is the derivative of the price Excel uses, and `years` the time to the redemption.
struct Quote<'a> {
    rate: f64,
    price: f64,
    years: f64,
    freq: f64,
    value: &'a mut dyn FnMut(f64) -> Num,
    slope: &'a dyn Fn(f64) -> f64,
}

/// The years from the settlement to the maturity as [`newton_yield`] starts from: the whole ones, and the days after the
/// last anniversary over those of the year of the maturity (which is not YEARFRAC). 30/360 in bases 0 and 4.
fn years_to(s: f64, m: f64, basis: f64, d1904: bool) -> f64 {
    if basis == 0.0 || basis == 4.0 {
        return year_frac(s, m, basis, d1904);
    }
    let at = |y: f64| edate(s, 12.0 * y, d1904);
    let mut y = max(0.0, floor((m - s) / 366.0));
    // at most the leap days of the span away
    while at(y + 1.0) <= m {
        y += 1.0;
    }
    y + (m - at(y)) / days_in_year(m, basis, d1904)
}

/// Newton's method as in YIELD and ODDFYIELD, found on 1,900 yields (all but 6 of them to 15 digits, 9 of 10 bit for bit).
/// It starts at the approximate yield that weighs the price and the par (always 100) by the time to the redemption, and
/// answers the yield whose next step would be under 1E−10, without that step.
fn newton_yield(q: &mut Quote<'_>) -> Num {
    let (p, t) = (q.price, q.years);
    let mut y = (q.rate * t * 100.0 + (100.0 - p)) / (100.0 * t + (p - 100.0) * (0.5 * t + 0.25));
    for _ in 0..100 {
        // the discount of a period has no logarithm under this
        if !(1.0 + y / q.freq > 0.0) {
            return Err(ErrorCode::Num);
        }
        let step = ((q.value)(y)? - p) / (q.slope)(y);
        if !step.is_finite() {
            return Err(ErrorCode::Num);
        }
        if abs(step) < 1e-10 {
            return Ok(y);
        }
        y -= step;
    }
    Err(ErrorCode::Num)
}

/// The slope of a price: the redemption at the time of the coupon `n`, and the coupons `t` from `first` to `n`, the
/// coupon `k` at the time `at(k)` in periods.
fn price_slope(f: f64, y: f64, t: f64, red: f64, first: f64, n: f64, at: impl Fn(f64) -> f64) -> f64 {
    let q = 1.0 + y / f;
    let mut coupons = 0.0;
    let mut k = first;
    while k <= n {
        coupons += at(k) * t / f / log_pow(q, at(k) + 1.0);
        k += 1.0;
    }
    -(red * at(n) / f / log_pow(q, at(n) + 1.0) + coupons)
}

/// `yieldOf(b, rate, pr, red)`. The powers computed are budgeted ([`PRICE_BUDGET`]: never reached by dates up to 9999).
fn yield_of(b: &Bond, rate: f64, pr: f64, red: f64) -> Num {
    let f = b.freq;
    let n = coup_num(b).ok_or(ErrorCode::Num)?;
    if n <= 1.0 {
        let e = coupon_period(b).ok_or(ErrorCode::Num)?;
        let a = coup_day_bs(b).ok_or(ErrorCode::Num)?;
        let dsr = e - a;
        let t = (rate / f) * (a / e);
        return Ok(((red / 100.0 + rate / f - (pr / 100.0 + t)) / (pr / 100.0 + t)) * ((f * e) / dsr));
    }
    let c = Coupons::of(b).ok_or(ErrorCode::Num)?;
    let x = (c.e - c.a) / c.e;
    let t = (100.0 * rate) / f;
    let mut pws = 0.0;
    let mut value = |y: f64| -> Num {
        if pws > PRICE_BUDGET {
            return Err(ErrorCode::Num);
        }
        Ok(price_of(f, &c, rate, y, red, &mut pws))
    };
    let slope = |y: f64| price_slope(f, y, t, red, 1.0, c.n, |k| k - 1.0 + x);
    newton_yield(&mut Quote {
        rate,
        price: pr,
        years: years_to(b.settle, b.mat, b.basis, b.d1904),
        freq: f,
        value: &mut value,
        slope: &slope,
    })
}

const BOND7: NumSpec = NumSpec::new(6, 7).defaults(&[0.0]);
const BOND6: NumSpec = NumSpec::new(5, 6).defaults(&[0.0]);
const DISC5: NumSpec = NumSpec::new(4, 5).defaults(&[0.0]);

fn price(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &BOND7, |x, ctx| {
        let b = match bond_of1(x.at(0), x.at(1), x.at(5), x.at(6), ctx.date1904()) {
            Ok(b) => b,
            Err(c) => return e(c),
        };
        let (r, y, red) = (x.at(2), x.at(3), x.at(4));
        if r < 0.0 || y < 0.0 || red <= 0.0 {
            return e(ErrorCode::Num);
        }
        let Some(c) = Coupons::of(&b) else { return e(ErrorCode::Num) };
        Ok(num(price_of(b.freq, &c, r, y, red, &mut 0.0)))
    })
}

fn yield_fn(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &BOND7, |x, ctx| {
        let b = match bond_of1(x.at(0), x.at(1), x.at(5), x.at(6), ctx.date1904()) {
            Ok(b) => b,
            Err(c) => return e(c),
        };
        let (r, pr, red) = (x.at(2), x.at(3), x.at(4));
        if r < 0.0 || pr <= 0.0 || red <= 0.0 {
            return e(ErrorCode::Num);
        }
        val(yield_of(&b, r, pr, red))
    })
}

/// `durationOf(b, coup, yld)`: Macaulay with t_k = k − 1 + DSC/E, DSC = E − A (measured by the TS).
fn duration_of(b: &Bond, coup: f64, yld: f64) -> Num {
    let c = Coupons::of(b).ok_or(ErrorCode::Num)?;
    let (e, a, n) = (c.e, c.a, c.n);
    let x = (e - a) / e;
    let cf = (coup * 100.0) / b.freq;
    let y = 1.0 + yld / b.freq;
    let (mut nu, mut den) = (0.0, 0.0);
    let mut k = 1.0;
    while k <= n {
        let t = k - 1.0 + x;
        let v = cf / log_pow(y, t);
        nu += t * v;
        den += v;
        k += 1.0;
    }
    // the redemption at the end (bit for bit on 693 of 700)
    let v = log_pow(y, n - 1.0 + x);
    Ok((nu + (x + n - 1.0) * 100.0 / v) / (den + 100.0 / v) / b.freq)
}

fn duration(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &BOND6, |x, ctx| {
        let b = match bond_of1(x.at(0), x.at(1), x.at(4), x.at(5), ctx.date1904()) {
            Ok(b) => b,
            Err(c) => return e(c),
        };
        let (c, y) = (x.at(2), x.at(3));
        if c < 0.0 || y < 0.0 {
            return e(ErrorCode::Num);
        }
        val(duration_of(&b, c, y))
    })
}

fn mduration(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &BOND6, |x, ctx| {
        let b = match bond_of1(x.at(0), x.at(1), x.at(4), x.at(5), ctx.date1904()) {
            Ok(b) => b,
            Err(c) => return e(c),
        };
        let (c, y) = (x.at(2), x.at(3));
        if c < 0.0 || y < 0.0 {
            return e(ErrorCode::Num);
        }
        val(duration_of(&b, c, y).map(|d| d / (1.0 + y / b.freq)))
    })
}

/// `discArgs(s, m, b)`: settlement < maturity, valid basis → (settlement, maturity, basis).
fn disc_args(s: f64, m: f64, b: f64) -> Result<(f64, f64, f64), ErrorCode> {
    let basis = basis_arg(b)?;
    let (ss, mm) = (trunc(s), trunc(m));
    if ss < 0.0 || mm < 0.0 || ss >= mm {
        return Err(ErrorCode::Num);
    }
    Ok((ss, mm, basis))
}

/// The shape of DISC/INTRATE/YIELDDISC: `k(x2, x3) · (year/days)` with both positive.
fn disc_like(a: &CallArgs<'_>, ctx: &mut dyn FnContext, k: fn(f64, f64) -> f64) -> R<Value> {
    atp_fn(a, ctx, &DISC5, |x, ctx| {
        let (s, m, b) = match disc_args(x.at(0), x.at(1), x.at(4)) {
            Ok(v) => v,
            Err(c) => return e(c),
        };
        let (p, q) = (x.at(2), x.at(3));
        if p <= 0.0 || q <= 0.0 {
            return e(ErrorCode::Num);
        }
        let (days, year) = year_frac_parts(s, m, b, ctx.date1904());
        Ok(num(k(p, q) * (year / days)))
    })
}

fn disc(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    disc_like(a, ctx, |pr, red| 1.0 - pr / red)
}

fn intrate(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    disc_like(a, ctx, |inv, red| (red - inv) / inv)
}

fn yielddisc(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    disc_like(a, ctx, |pr, red| (red - pr) / pr)
}

fn received(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &DISC5, |x, ctx| {
        let (s, m, b) = match disc_args(x.at(0), x.at(1), x.at(4)) {
            Ok(v) => v,
            Err(c) => return e(c),
        };
        let (inv, d) = (x.at(2), x.at(3));
        if inv <= 0.0 || d <= 0.0 {
            return e(ErrorCode::Num);
        }
        let den = 1.0 - d * year_frac(s, m, b, ctx.date1904());
        if den <= 0.0 { e(ErrorCode::Num) } else { Ok(num(inv / den)) }
    })
}

fn pricedisc(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &DISC5, |x, ctx| {
        let (s, m, b) = match disc_args(x.at(0), x.at(1), x.at(4)) {
            Ok(v) => v,
            Err(c) => return e(c),
        };
        let (d, red) = (x.at(2), x.at(3));
        if d <= 0.0 || red <= 0.0 {
            return e(ErrorCode::Num);
        }
        Ok(num(red * (1.0 - d * year_frac(s, m, b, ctx.date1904()))))
    })
}

/// PRICEMAT/YIELDMAT: `(B, DIM, DSM, A)` (Excel's help: B = days in the year, basis 1 = the settlement's year).
fn mat_days(s: f64, m: f64, is: f64, b: f64, d1904: bool) -> (f64, f64, f64, f64) {
    let bb = days_in_year(s, b, d1904);
    let dc = |x: f64, z: f64| year_frac_parts(x, z, b, d1904).0;
    (bb, dc(is, m), dc(s, m), dc(is, s))
}

fn pricemat(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &BOND6, |x, ctx| {
        let (s, m, b) = match disc_args(x.at(0), x.at(1), x.at(5)) {
            Ok(v) => v,
            Err(c) => return e(c),
        };
        let is = trunc(x.at(2));
        let (r, y) = (x.at(3), x.at(4));
        if r < 0.0 || y < 0.0 || is > s {
            return e(ErrorCode::Num);
        }
        let (bb, dim, dsm, aa) = mat_days(s, m, is, b, ctx.date1904());
        Ok(num((100.0 + (dim / bb) * r * 100.0) / (1.0 + (dsm / bb) * y) - (aa / bb) * r * 100.0))
    })
}

fn yieldmat(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &BOND6, |x, ctx| {
        let (s, m, b) = match disc_args(x.at(0), x.at(1), x.at(5)) {
            Ok(v) => v,
            Err(c) => return e(c),
        };
        let is = trunc(x.at(2));
        let (r, pr) = (x.at(3), x.at(4));
        if r < 0.0 || pr <= 0.0 || is > s {
            return e(ErrorCode::Num);
        }
        let (bb, dim, dsm, aa) = mat_days(s, m, is, b, ctx.date1904());
        let t = pr / 100.0 + (aa / bb) * r;
        Ok(num(((1.0 + (dim / bb) * r - t) / t) * (bb / dsm)))
    })
}

/// `accrArgs(args, ctx, n, parIdx, boolIdx)`: the ATP rules, but an omitted par = 1000 and the omitted positions after
/// it take their defaults (basis 0, calc_method TRUE).
fn accr_args(a: &CallArgs<'_>, ctx: &mut dyn FnContext, n: usize, par_idx: usize, bool_idx: Option<usize>) -> R<[Raw; 8]> {
    let mut raw: [Raw; 8] = core::array::from_fn(|_| Raw::S(Scalar::Empty));
    let after = par_idx + usize::from(bool_idx.is_some());
    for (i, slot) in raw.iter_mut().enumerate().take(n) {
        let v = arg(a, i);
        let missing = matches!(v, None | Some(Value::Scalar(Scalar::Empty)));
        *slot = if missing && i == par_idx {
            Raw::S(Scalar::Num(1000.0))
        } else if missing && i > after {
            Raw::S(if Some(i) == bool_idx { Scalar::Bool(true) } else { Scalar::Num(0.0) })
        } else {
            atp_raw(v, ctx)?
        };
    }
    Ok(raw)
}

/// `accrNums(s, ctx, boolIdx)`: the numbers (a boolean only at the calc_method position).
fn accr_nums(sc: &[Scalar], ctx: &dyn FnContext, bool_idx: Option<usize>) -> Result<[f64; MAX_NUM_ARGS], ErrorCode> {
    let mut out = [0.0; MAX_NUM_ARGS];
    for (i, (&v, o)) in sc.iter().zip(out.iter_mut()).enumerate() {
        *o = match v {
            Scalar::Bool(b) if Some(i) == bool_idx => {
                if b {
                    1.0
                } else {
                    0.0
                }
            }
            v => atp_num(ctx, v)?,
        };
    }
    Ok(out)
}

fn accrintm(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    let raw = accr_args(a, ctx, 5, 3, None)?;
    lift_scalars(&raw[..5], ctx, |sc, ctx| {
        let x = match accr_nums(sc, ctx, None) {
            Ok(x) => x,
            Err(c) => return e(c),
        };
        let [iss, s, r, par, b, ..] = x;
        let basis = match basis_arg(b) {
            Ok(b) => b,
            Err(c) => return e(c),
        };
        let (is, ss) = (trunc(iss), trunc(s));
        if r <= 0.0 || par <= 0.0 || is >= ss {
            return e(ErrorCode::Num);
        }
        let (days, year) = diff_date(is, ss, basis, ctx.date1904());
        finv(par * r * (days / year))
    })
}

/// The quasi-coupon date `k` periods of `months` from `anchor` (`at(k)` of ACCRINT/ODDF*/ODDL*).
#[inline]
fn quasi_at(anchor: &CDate, k: f64, months: f64, d1904: bool) -> f64 {
    let mut c = *anchor;
    c.add_months(k * months);
    c.serial(d1904)
}

/// `dayCounter(basis, d1904)`: 30/360 by the `ScaDate` rule in bases 0 and 4, actual days otherwise.
#[inline]
fn day_count(basis: f64, d1904: bool, x: f64, z: f64) -> f64 {
    if basis == 0.0 || basis == 4.0 { CDate::diff(&CDate::of(x, basis, d1904), &CDate::of(z, basis, d1904)) } else { z - x }
}

/// Below every finite serial: the JS `Date` range starts at −8.64·10^15 ms = 100,000,000 days before 1970, serial
/// ≈ −99,974,431 (1900 system) or −99,975,893 (1904); a margin of a million days.
const MIN_DATE_SERIAL: f64 = -101_000_000.0;

/// The cap of the quasi-coupon walks (ACCRINT, ODDF*, ODDL*): the JS `Date` range bounds them to ≈ 2.4M periods.
const QUASI_CAP: u32 = 1 << 23;

fn accrint(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    let raw = accr_args(a, ctx, 8, 4, Some(7))?;
    lift_scalars(&raw, ctx, |sc, ctx| {
        let x = match accr_nums(sc, ctx, Some(7)) {
            Ok(x) => x,
            Err(c) => return e(c),
        };
        let [iss, first, s, r, par, fr, b, ..] = x;
        let basis = match basis_arg(b) {
            Ok(b) => b,
            Err(c) => return e(c),
        };
        let f = trunc(fr);
        if f != 1.0 && f != 2.0 && f != 4.0 {
            return e(ErrorCode::Num);
        }
        let (is, fi, ss) = (trunc(iss), trunc(first), trunc(s));
        if r <= 0.0 || par <= 0.0 || is >= ss || is <= 0.0 || fi <= 0.0 {
            return e(ErrorCode::Num);
        }
        match accrued_periods(is, fi, ss, f, basis, x[7] != 0.0, ctx.date1904()) {
            Ok(n) => finv(((par * r) / f) * n),
            Err(c) => e(c),
        }
    })
}

/// The coupon periods of ACCRINT, measured on 1,700 calls. The periods are counted from the first coupon: the one of the
/// issue has the days it really has (in 30/360 days too, so 181 from 28 February to 30 August), the whole ones after it
/// count 1 each, and the rest is a part of a period as long as the one before the first coupon. With `calc_method` FALSE
/// the whole periods between the issue's own and the one before the first coupon do not count.
fn accrued_periods(issue: f64, first: f64, settle: f64, f: f64, basis: f64, from_issue: bool, d1904: bool) -> Num {
    let months = 12.0 / f;
    let anchor = CDate::of(first, basis, d1904);
    let at = |k: f64| quasi_at(&anchor, k, months, d1904);
    let days = |x: f64, z: f64| if z < x { -day_count(basis, d1904, z, x) } else { day_count(basis, d1904, x, z) };
    let nominal = (if basis == 3.0 { 365.0 } else { 360.0 }) / f;
    let last = at(-1.0);
    let period = if basis == 1.0 { first - last } else { nominal };
    // the period of the issue, at(k) < issue <= at(k + 1)
    let mut steps = Steps::new(QUASI_CAP);
    let mut k = 0.0;
    while at(k) >= issue {
        steps.tick()?;
        k -= 1.0;
    }
    while at(k + 1.0) < issue {
        steps.tick()?;
        k += 1.0;
    }
    let next = at(k + 1.0);
    if issue >= last && (settle <= next || !from_issue) {
        return Ok(days(issue, settle) / period);
    }
    let own = if basis == 2.0 || basis == 3.0 { nominal } else { days(at(k), next) };
    let part = days(issue, next) / own;
    if !from_issue {
        return Ok(part + days(last, settle) / period);
    }
    if settle < first {
        return Ok(part + ((-2.0 - k) + days(last, settle) / period));
    }
    let mut j = 0.0;
    while at(j + 1.0) < settle {
        steps.tick()?;
        j += 1.0;
    }
    let (before, after) = (max(0.0, -(k + 1.0)), j - max(0.0, k + 1.0));
    Ok(part + (before + (after + days(at(j), settle) / period)))
}

/// `tbillDays(s, m)`: actual days, more than a year = `#NUM!`.
fn tbill_days(s: f64, m: f64) -> Num {
    let (ss, mm) = (trunc(s), trunc(m));
    if ss >= mm || mm - ss > 365.0 {
        return Err(ErrorCode::Num);
    }
    Ok(mm - ss)
}

fn tbillprice(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &NumSpec::new(3, 3), |x, _| {
        let dsm = match tbill_days(x.at(0), x.at(1)) {
            Ok(d) => d,
            Err(c) => return e(c),
        };
        let d = x.at(2);
        if d <= 0.0 {
            return e(ErrorCode::Num);
        }
        let p = 100.0 * (1.0 - (d * dsm) / 360.0);
        if p <= 0.0 { e(ErrorCode::Num) } else { Ok(num(p)) }
    })
}

fn tbillyield(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &NumSpec::new(3, 3), |x, _| {
        let dsm = match tbill_days(x.at(0), x.at(1)) {
            Ok(d) => d,
            Err(c) => return e(c),
        };
        let pr = x.at(2);
        if pr <= 0.0 {
            return e(ErrorCode::Num);
        }
        Ok(num(((100.0 - pr) / pr) * (360.0 / dsm)))
    })
}

fn tbilleq(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &NumSpec::new(3, 3), |x, _| {
        let dsm = match tbill_days(x.at(0), x.at(1)) {
            Ok(d) => d,
            Err(c) => return e(c),
        };
        let d = x.at(2);
        if d <= 0.0 {
            return e(ErrorCode::Num);
        }
        if dsm <= 182.0 {
            return Ok(num((365.0 * d) / (360.0 - d * dsm)));
        }
        // more than half a year: equivalent yield with semiannual compounding
        let p = 100.0 * (1.0 - (d * dsm) / 360.0);
        if p <= 0.0 {
            return e(ErrorCode::Num);
        }
        let bq = dsm / 365.0;
        let c = (p - 100.0) / p;
        Ok(num((-2.0 * bq + 2.0 * sqrt(bq * bq - (2.0 * bq - 1.0) * c)) / (2.0 * bq - 1.0)))
    })
}

/// The ODDF*/ODDL* checks of basis and frequency → (basis, frequency).
fn odd_basis_freq(b: f64, fr: f64) -> Result<(f64, f64), ErrorCode> {
    let basis = basis_arg(b)?;
    let f = trunc(fr);
    if f != 1.0 && f != 2.0 && f != 4.0 {
        return Err(ErrorCode::Num);
    }
    Ok((basis, f))
}

/// `oddlQuasi(s, m, last, f, basis)` summed as the bodies sum it: (Σ DC/NL, Σ DSC/NL, Σ A/NL) over the quasi-coupons
/// from `last` to the maturity.
fn oddl_sums(s: f64, m: f64, last: f64, f: f64, basis: f64, d1904: bool) -> Result<(f64, f64, f64), ErrorCode> {
    let anchor = CDate::of(last, basis, d1904);
    let at = |k: f64| quasi_at(&anchor, (k * 12.0) / f, 1.0, d1904);
    let dc = |x: f64, z: f64| day_count(basis, d1904, x, z);
    let (mut sdc, mut sdsc, mut sa) = (0.0, 0.0, 0.0);
    let mut steps = Steps::new(QUASI_CAP);
    let mut k = 0.0;
    // each quasi-coupon date is computed once (a pure function of k; the TS computes it up to three times)
    let mut cur = at(k);
    while cur < m {
        steps.tick()?;
        let st = cur;
        let en = at(k + 1.0);
        cur = en;
        let nl = if basis == 1.0 || basis == 3.0 { en - st } else { 360.0 / f };
        let end_in = min(en, m);
        let qdc = dc(st, end_in);
        let qa = if s > st { dc(st, min(en, s)) } else { 0.0 };
        let qdsc = if s < end_in { dc(max(s, st), end_in) } else { 0.0 };
        sdc += qdc / nl;
        sdsc += qdsc / nl;
        sa += qa / nl;
        k += 1.0;
    }
    Ok((sdc, sdsc, sa))
}

const ODDL: NumSpec = NumSpec::new(7, 8).defaults(&[0.0]);

fn oddlprice(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &ODDL, |x, ctx| {
        let (basis, f) = match odd_basis_freq(x.at(7), x.at(6)) {
            Ok(v) => v,
            Err(c) => return e(c),
        };
        let (ss, mm, ll) = (trunc(x.at(0)), trunc(x.at(1)), trunc(x.at(2)));
        let (r, y, red) = (x.at(3), x.at(4), x.at(5));
        if r < 0.0 || y < 0.0 || red <= 0.0 || !(ll < ss && ss < mm) {
            return e(ErrorCode::Num);
        }
        let (sdc, sdsc, sa) = match oddl_sums(ss, mm, ll, f, basis, ctx.date1904()) {
            Ok(v) => v,
            Err(c) => return e(c),
        };
        let t = (100.0 * r) / f;
        Ok(num((red + sdc * t) / (1.0 + sdsc * (y / f)) - sa * t))
    })
}

fn oddlyield(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &ODDL, |x, ctx| {
        let (basis, f) = match odd_basis_freq(x.at(7), x.at(6)) {
            Ok(v) => v,
            Err(c) => return e(c),
        };
        let (ss, mm, ll) = (trunc(x.at(0)), trunc(x.at(1)), trunc(x.at(2)));
        let (r, pr, red) = (x.at(3), x.at(4), x.at(5));
        if r < 0.0 || pr <= 0.0 || red <= 0.0 || !(ll < ss && ss < mm) {
            return e(ErrorCode::Num);
        }
        let (sdc, sdsc, sa) = match oddl_sums(ss, mm, ll, f, basis, ctx.date1904()) {
            Ok(v) => v,
            Err(c) => return e(c),
        };
        let t = (100.0 * r) / f;
        let base = pr + sa * t;
        Ok(num(((red + sdc * t - base) / base) * (f / sdsc)))
    })
}

/// The yield-independent part of `oddfPrice`: the quasi-coupons of the irregular first period (Σ DC/NL, Σ A/NL, the
/// discount exponent Nq + DSC/NL) and the regular coupons up to the maturity. `Err` = the TS walk never ends (a date
/// before the JS `Date` range) or the cap.
struct OddF {
    sdc: f64,
    sa: f64,
    x: f64,
    n: f64,
    /// The time to the first coupon and the coupons from the settlement on, as the slope of ODDFYIELD has them.
    slope: (f64, f64),
}

fn oddf_setup(s: f64, m: f64, iss: f64, first: f64, f: f64, basis: f64, d1904: bool) -> Result<OddF, ErrorCode> {
    let anchor = CDate::of(first, basis, d1904);
    let at = |k: f64| quasi_at(&anchor, (k * 12.0) / f, 1.0, d1904);
    let dc = |x: f64, z: f64| day_count(basis, d1904, x, z);
    let actual = basis == 2.0 || basis == 3.0;
    let nominal = (if basis == 3.0 { 365.0 } else { 360.0 }) / f;
    let nl_of = |st: f64, en: f64| if basis == 1.0 { en - st } else { nominal };
    let (mut sdc, mut sa, mut nq, mut dsc, mut nl) = (0.0, 0.0, 0.0, 0.0, 0.0);
    // every finite quasi-coupon lies after the first day of the JS `Date` range (serial ≈ −99,974,000 in both systems):
    // an issue before it is never reached and the TS walk never ends
    if iss < MIN_DATE_SERIAL {
        return Err(ErrorCode::Num);
    }
    let mut steps = Steps::new(QUASI_CAP);
    let mut k = 0.0;
    let mut en = at(k);
    loop {
        steps.tick()?;
        let st = at(k - 1.0);
        let len = nl_of(st, en);
        if en <= iss {
            break;
        }
        let from = max(st, iss);
        // a whole period is 1, also where its real days are not those of the nominal one (measured on 570 prices), but not the
        // one that begins with the issue on bases 2 and 3
        sdc += if st > iss || (st == iss && !actual) { 1.0 } else { dc(from, en) / len };
        if s > from && !actual {
            sa += if st >= iss && s >= en { 1.0 } else { dc(from, min(en, s)) / len };
        }
        if s >= st && s < en {
            // of a long first coupon in 30/360 days what is left of the period, as COUPDAYSNC has it, and of a short one the days:
            // they differ when the settlement is at the end of a month (46 prices and yields)
            dsc = if basis == 0.0 && at(-1.0) > iss { len - dc(st, s) } else { dc(s, en) };
            nl = len;
            nq = -k;
        }
        if st <= iss {
            break;
        }
        if st.is_nan() {
            // a quasi-coupon before the JS `Date` range: every later one is NaN and the TS loop never ends
            return Err(ErrorCode::Num);
        }
        k -= 1.0;
        en = st;
    }
    // a first coupon of one whole period is not odd (18 of 18, on the five bases)
    if sdc == 1.0 {
        return Err(ErrorCode::Num);
    }
    if actual {
        sa = (s - iss) / nominal;
    }
    let mut n = 0.0;
    while at(n) < m {
        steps.tick()?;
        n += 1.0;
    }
    // the maturity has to be a coupon date; at the end of a month the two need not have the same number of days
    let month_end = |x: f64| {
        let d = serial_to_ymd(x, d1904);
        d.d == dim(d.m, d.y)
    };
    if at(n) != m && !(at(n) - m <= 3.0 && month_end(first)) {
        return Err(ErrorCode::Num);
    }
    Ok(OddF { sdc, sa, x: nq + dsc / nl, n, slope: (dc(s, first) / nl, nq + n) })
}

/// `oddfPrice(…)` over a prepared [`OddF`]; `pws` counts the powers computed.
fn oddf_price(o: &OddF, rate: f64, yld: f64, red: f64, f: f64, pws: &mut f64) -> f64 {
    let t = (100.0 * rate) / f;
    let q = 1.0 + yld / f;
    let mut coupons = 0.0;
    let mut k = 1.0;
    while k <= o.n {
        coupons += t / log_pow(q, o.x + k);
        k += 1.0;
    }
    *pws += o.n + 2.0;
    red / log_pow(q, o.x + o.n) + t * o.sdc / log_pow(q, o.x) + coupons - t * o.sa
}

const ODDF: NumSpec = NumSpec::new(8, 9).defaults(&[0.0]);

/// The common checks of ODDFPRICE/ODDFYIELD → (settlement, maturity, issue, first coupon, basis, frequency).
fn oddf_args(x: &Nums, p: f64) -> Result<(f64, f64, f64, f64, f64, f64), ErrorCode> {
    let (basis, f) = odd_basis_freq(x.at(8), x.at(7))?;
    let (ss, mm, is, fc) = (trunc(x.at(0)), trunc(x.at(1)), trunc(x.at(2)), trunc(x.at(3)));
    let (r, red) = (x.at(4), x.at(6));
    if r < 0.0 || p < 0.0 || red <= 0.0 || !(is < ss && ss < fc && fc < mm) {
        return Err(ErrorCode::Num);
    }
    Ok((ss, mm, is, fc, basis, f))
}

fn oddfprice(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &ODDF, |x, ctx| {
        let (ss, mm, is, fc, basis, f) = match oddf_args(x, x.at(5)) {
            Ok(v) => v,
            Err(c) => return e(c),
        };
        let o = match oddf_setup(ss, mm, is, fc, f, basis, ctx.date1904()) {
            Ok(o) => o,
            Err(c) => return e(c),
        };
        Ok(num(oddf_price(&o, x.at(4), x.at(5), x.at(6), f, &mut 0.0)))
    })
}

fn oddfyield(a: &CallArgs<'_>, ctx: &mut dyn FnContext) -> R<Value> {
    atp_fn(a, ctx, &ODDF, |x, ctx| {
        let pr = x.at(5);
        // the price must be positive (`pr <= 0`): checked with the others, in the TS order
        let (ss, mm, is, fc, basis, f) = match oddf_args(x, if pr <= 0.0 { -1.0 } else { 0.0 }) {
            Ok(v) => v,
            Err(c) => return e(c),
        };
        let (r, red) = (x.at(4), x.at(6));
        let o = match oddf_setup(ss, mm, is, fc, f, basis, ctx.date1904()) {
            Ok(o) => o,
            Err(c) => return e(c),
        };
        let t = (100.0 * r) / f;
        let mut pws = 0.0;
        let mut value = |y: f64| -> Num {
            if pws > PRICE_BUDGET {
                return Err(ErrorCode::Num);
            }
            Ok(oddf_price(&o, r, y, red, f, &mut pws))
        };
        // Excel's slope has a whole first coupon, whatever its length, and goes on for as many periods after it as there are
        // from the settlement to the maturity (also the ones before it): the steps end a little before the root
        let (x, n) = o.slope;
        let slope = |y: f64| price_slope(f, y, t, red, 0.0, n, |k| x + k);
        val(newton_yield(&mut Quote {
            rate: r,
            price: pr,
            years: years_to(ss, mm, basis, ctx.date1904()),
            freq: f,
            value: &mut value,
            slope: &slope,
        }))
    })
}
