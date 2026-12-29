//! A4 parity (the function bodies, every family): the `bank` capture (the TS `runCase` over the Excel oracle bank:
//! `callFn` over the mock context, or parse + `Engine.recalc` for whole-formula cases) and the `calc-traps` capture
//! (every function × parameter × trap value) replayed through the same entry points in Rust
//! (`tests/support/fnmock.rs`). A case whose evaluation reaches a function without a body yet is **deferred**
//! (counted, not compared); everything else must be equal. A family that lands needs no harness change: its
//! cases turn from deferred into compared.
//!
//! Accepted, by decision (record `uo-calc.md` "A4a — as built"): NaN payloads (A1-2); a TS call that never returned
//! (`timeout:5000ms`) — Rust must return, and quickly (A4a-3). `UO_A4_FN=SUM,ROUND` restricts the replay and prints
//! every difference.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

mod support;

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;
use std::time::Instant;

use support::fnmock::{self, Mock, Rnd, TestArg, a1_cell, call_fn, clip, is_nan_text, outcome_text, ref_union, ts_outcome};
use support::{J, parse};
use uo_calc::cell::error_from_text;
use uo_calc::value::{ArrayValue, ErrorCode, Value};
use uo_calc::{JsStr, Scalar, ValueLocale};
use uo_testkit::Capture;

fn oracle_dir() -> std::path::PathBuf {
    uo_testkit::fixtures::dir(env!("CARGO_MANIFEST_DIR"), uo_testkit::fixtures::CALC_ORACLE)
}

/// Every oracle case by id (and its file order).
fn cases() -> HashMap<String, J> {
    let mut out = HashMap::new();
    let mut files: Vec<_> = std::fs::read_dir(oracle_dir()).unwrap().map(|e| e.unwrap().path()).collect();
    files.sort();
    for f in files {
        if !f.to_string_lossy().ends_with(".cases.json") {
            continue;
        }
        let j = parse(uo_jsnum::text::trim(&std::fs::read_to_string(&f).unwrap()));
        for c in j.arr() {
            let id = c.get("id").unwrap().js().unwrap().as_js().to_string_lossy();
            out.insert(id, c.clone());
        }
    }
    out
}

fn only() -> Option<HashSet<String>> {
    std::env::var("UO_A4_FN").ok().map(|s| s.split(',').map(|x| uo_jsnum::text::trim(x).to_uppercase()).collect())
}

#[derive(Default, Debug)]
struct Tally {
    compared: usize,
    equal: usize,
    nan: usize,
    /// Equal but for last digits that follow Excel now (`LAST_DIGITS`).
    last_digits: usize,
    deferred: usize,
    /// Legacy formulas the TS rewrites with `@` (frontier A5): compared now / deferred because the rewrite reaches
    /// `SINGLE` (A4e).
    deferred_a5: usize,
    legacy_compared: usize,
    /// Whole-column trap calls skipped in a debug build.
    skipped_debug: usize,
    timeouts: usize,
    slowest_ms: f64,
    random: usize,
    mismatch: Vec<String>,
    /// Compared and equal, per function.
    per_fn: BTreeMap<String, (usize, usize)>,
}

impl Tally {
    fn report(&self, what: &str) -> String {
        format!(
            "{what}: compared {} equal {} (NaN payload accepted {}, last digits of Excel {}) deferred {} (legacy @ cases, A5: {} compared, {} deferred by SINGLE (A4e); {} whole-column calls skipped in debug) | TS timeouts answered {} (slowest {:.1} ms) | random records {} | mismatch {}",
            self.compared,
            self.equal,
            self.nan,
            self.last_digits,
            self.deferred,
            self.legacy_compared,
            self.deferred_a5,
            self.skipped_debug,
            self.timeouts,
            self.slowest_ms,
            self.random,
            self.mismatch.len()
        )
    }

    fn check(&mut self, f: &str, key: &str, ours: Option<String>, ts: &str) {
        let Some(ours) = ours else {
            self.deferred += 1;
            return;
        };
        self.compared += 1;
        let e = self.per_fn.entry(f.to_owned()).or_default();
        e.0 += 1;
        if ours == ts {
            self.equal += 1;
            e.1 += 1;
        } else if is_nan_text(&ours) && is_nan_text(ts) {
            self.nan += 1;
            e.1 += 1;
        } else if DIVERGENCES.iter().any(|(k, _)| k.strip_suffix('$').map_or(key.starts_with(k), |k| key == k))
            || support::far_exponent_digits(&ours, ts)
        {
            e.1 += 1;
        } else if LAST_DIGITS
            .iter()
            .any(|(n, relative, absolute, _)| n.split(' ').any(|n| n == f) && support::last_digits(&ours, ts, *relative, *absolute))
        {
            self.last_digits += 1;
            e.1 += 1;
        } else {
            self.mismatch.push(format!("{key}: rust {ours} ts {ts}"));
        }
    }
}

// ---------------------------------------------------------------- bank

fn replay_bank(path: &Path) -> Tally {
    let cap = Capture::read(path).unwrap();
    let side: HashMap<String, String> = support::gunzip(&path.with_extension("values.gz"))
        .lines()
        .filter_map(|l| l.split_once('\t').map(|(k, v)| (k.to_owned(), v.to_owned())))
        .collect();
    let all = cases();
    let filter = only();
    let mut t = Tally::default();
    for r in cap.records() {
        let (id, loc) = match r.key.split_once('@') {
            Some((id, l)) => (id, l),
            None => (r.key.as_str(), "pt-BR"),
        };
        let c = all.get(id).unwrap_or_else(|| panic!("case {id} not in the oracle files"));
        let f = c.get("fn").unwrap().js().unwrap().as_js().to_string_lossy().to_uppercase();
        if filter.as_ref().is_some_and(|s| !s.contains(&f)) {
            continue;
        }
        let ts_raw = r.get("ts").unwrap();
        let ts = if ts_raw.starts_with('#') {
            side.get(r.key.as_str()).map_or_else(|| ts_raw.to_owned(), |v| clip(v.clone()))
        } else {
            ts_raw.to_owned()
        };
        let ts = ts_outcome(&ts);
        let locale = if loc == "en-US" { ValueLocale::en_us() } else { ValueLocale::pt_br() };
        if fnmock::legacy_deferred(c) {
            t.deferred_a5 += 1;
            continue;
        }
        let ours = if fnmock::is_formula_case(c) { fnmock::run_formula(c, locale) } else { fnmock::run_plain(c, locale) };
        if fnmock::legacy_case(c) {
            if ours.is_some() {
                t.legacy_compared += 1;
            } else {
                t.deferred_a5 += 1;
            }
        }
        t.check(&f, &r.key, ours, &ts);
    }
    t
}

// ---------------------------------------------------------------- calc-traps

/// A trap/base encoding → a test argument (`toArg` of `capture-traps.mjs`).
fn trap_arg(m: &mut Mock, enc: &str) -> TestArg {
    match enc.as_bytes()[0] {
        b'O' => TestArg::Omitted,
        b'R' => TestArg::Val(Value::Ref(ref_union(&enc[1..], 0))),
        b'A' => {
            let rows: Vec<Vec<Scalar>> = parse(&enc[1..])
                .arr()
                .iter()
                .map(|r| r.arr().iter().map(|x| scalar_enc(m, &x.js().unwrap().as_js().to_string_lossy())).collect())
                .collect();
            TestArg::Val(Value::Array(ArrayValue::of(&rows)))
        }
        _ => TestArg::Val(Value::Scalar(scalar_enc(m, enc))),
    }
}

/// A value text (`n…`, `s…`, `b…`, `e…`, `_`) → scalar.
fn scalar_enc(m: &mut Mock, t: &str) -> Scalar {
    let b = t.as_bytes();
    match b[0] {
        b'_' => Scalar::Empty,
        b'n' => Scalar::Num(f64::from_bits(u64::from_str_radix(&t[1..17], 16).unwrap())),
        b'b' => Scalar::Bool(b[1] == b'1'),
        b'e' => Scalar::Err(error_from_text(JsStr::Latin1(&b[1..])).unwrap()),
        b's' => {
            let u = match parse(&t[1..]) {
                J::Str(u) => u,
                j => panic!("string encoding {j:?}"),
            };
            m.str(&u)
        }
        _ => panic!("value text {t}"),
    }
}

/// The mock sheet of a trap call: the trap cells, then the bank case's own cells (strings that name an error code
/// become the error, as `capture-traps.mjs` does).
fn trap_mock(trap_cells: &J, case: Option<&J>, loc: ValueLocale, rnd: Vec<f64>) -> Mock {
    let mut m = Mock::new(loc);
    m.at = a1_cell("Z100").unwrap();
    m.array_context = Some(true);
    m.rnd = Rnd::Seq(rnd, 0);
    if let J::Obj(o) = trap_cells {
        for (k, v) in o {
            let s = scalar_enc(&mut m, &v.js().unwrap().as_js().to_string_lossy());
            m.grids[0].insert(a1_cell(k).unwrap(), s);
        }
    }
    if let Some(J::Obj(o)) = case.and_then(|c| c.get("cells")) {
        for (k, v) in o {
            let s = match v {
                J::Str(u) => {
                    let t = String::from_utf16_lossy(u);
                    match error_from_text(JsStr::Latin1(t.as_bytes())) {
                        Some(e) if t.starts_with('#') && t.is_ascii() => Scalar::Err(e),
                        _ => fnmock::case_scalar(&mut m, v),
                    }
                }
                _ => fnmock::case_scalar(&mut m, v),
            };
            m.grids[0].insert(a1_cell(k).unwrap(), s);
        }
    }
    m
}

/// One trap call: key, the trapped positions and their encodings, the TS outcome, the random values it consumed.
type Call = (String, Vec<(usize, String)>, String, Vec<f64>);

fn replay_traps(path: &Path) -> Tally {
    let cap = Capture::read(path).unwrap();
    let trap_cells = parse(cap.meta("trap-cells").unwrap());
    let all = cases();
    let filter = only();
    let mut t = Tally::default();
    let mut base: HashMap<&str, (Vec<String>, Option<&J>)> = HashMap::new();
    for r in cap.records() {
        if r.key.contains('#') {
            continue;
        }
        let b: Vec<String> = parse(r.get("base").unwrap()).arr().iter().map(|x| x.js().unwrap().as_js().to_string_lossy()).collect();
        let case = r.get("case").and_then(|id| all.get(id));
        base.insert(r.key.as_str(), (b, case));
    }
    for r in cap.records() {
        let Some((fname, rest)) = r.key.split_once('#') else { continue };
        if filter.as_ref().is_some_and(|s| !s.contains(fname)) {
            continue;
        }
        let (pos, loc) = match rest.split_once('@') {
            Some((p, l)) => (p, l),
            None => (rest, "pt-BR"),
        };
        let (b, case) = &base[fname];
        let ix = uo_calc::fnreg::lookup_fn(JsStr::Latin1(fname.as_bytes())).unwrap();
        if uo_calc::functions::body(ix).is_none() {
            // no body yet: every call stops at it (deferred) — not run (the whole-column traps cost a 1M-cell fill)
            t.deferred += r.facets.iter().filter(|(f, _)| !f.ends_with(".rnd") && f != "at" && f != "t").count();
            continue;
        }
        let min = usize::from(ix.entry().def.unwrap().min_args);
        let loc_v = || if loc == "en-US" { ValueLocale::en_us() } else { ValueLocale::pt_br() };
        let hex_list = |s: Option<&str>| -> Vec<f64> {
            s.map(|s| s.split(',').map(|h| f64::from_bits(u64::from_str_radix(h, 16).unwrap())).collect()).unwrap_or_default()
        };
        // the calls of the record: one per trap facet (`#p<i>`), or the pair (`#x<k>`: `at`, `t`, `v`)
        let mut calls: Vec<Call> = Vec::new();
        if let Some(p) = pos.strip_prefix('p') {
            let p: usize = p.parse().unwrap();
            for (facet, ts) in &r.facets {
                if facet.ends_with(".rnd") {
                    continue;
                }
                let trap = cap.meta(&format!("trap.{facet}")).unwrap().to_owned();
                calls.push((format!("{}/{facet}", r.key), vec![(p, trap)], ts.clone(), hex_list(r.get(&format!("{facet}.rnd")))));
            }
        } else if pos.starts_with('x') {
            let at: Vec<usize> = r.get("at").unwrap().split(',').map(|x| x.parse().unwrap()).collect();
            let ids: Vec<&str> = r.get("t").unwrap().split(',').collect();
            let traps = vec![
                (at[0], cap.meta(&format!("trap.{}", ids[0])).unwrap().to_owned()),
                (at[1], cap.meta(&format!("trap.{}", ids[1])).unwrap().to_owned()),
            ];
            calls.push((r.key.clone(), traps, r.get("v").unwrap().to_owned(), hex_list(r.get("rnd"))));
        }
        for (key, traps, ts, rnd) in calls {
            if cfg!(debug_assertions) && traps.iter().any(|(_, tr)| tr == "RAX:AX") {
                // a whole column: the mock fills 1,048,576 cells and the result text is hashed (≈ 10 s in a debug
                // build for the ported families); compared by the release runs (`cargo test --release`)
                t.skipped_debug += 1;
                continue;
            }
            let mut m = trap_mock(&trap_cells, *case, loc_v(), rnd.clone());
            let mut xs: Vec<String> = b.clone();
            while xs.len() < b.len().max(min) {
                xs.push("n4000000000000000".into());
            }
            for (p, trap) in &traps {
                if *p < xs.len() {
                    xs[*p] = trap.clone();
                } else {
                    xs.push(trap.clone());
                }
            }
            let args: Vec<TestArg> = xs.iter().map(|e| trap_arg(&mut m, e)).collect();
            let t0 = Instant::now();
            let res = call_fn(fname, &args, &mut m, true);
            let ms = t0.elapsed().as_secs_f64() * 1000.0;
            if std::env::var("UO_A4_SLOW").is_ok() && ms > 20.0 {
                eprintln!("slow {key} {ms:.1} ms");
            }
            let res = match res {
                Ok(Value::Ref(rv)) => match rv.single() {
                    None => Ok(Value::Scalar(Scalar::Err(ErrorCode::Value))),
                    Some(a) if a.r1 == a.r2 && a.c1 == a.c2 => {
                        uo_calc::fnreg::FnContext::cell(&mut m, a.sheet, a.r1, a.c1).map(Value::Scalar)
                    }
                    Some(_) => uo_calc::fnreg::FnContext::values(&mut m, &rv, 0).map(Value::Array),
                },
                r => r,
            };
            let ours = outcome_text(&m, &res);
            if ts.starts_with("timeout:") {
                if ours.is_some() {
                    t.timeouts += 1;
                    t.slowest_ms = uo_jsnum::math::max(t.slowest_ms, ms);
                    assert!(ms < 2000.0, "{key}: the TS never returned; Rust took {ms:.0} ms");
                } else {
                    t.deferred += 1;
                }
                continue;
            }
            if ours.is_some() && !rnd.is_empty() {
                t.random += 1;
            }
            let ours = ours.map(|o| {
                // the random values consumed must be the TS's
                if m.consumed() != rnd.len() { format!("{o} [random {} / {}]", m.consumed(), rnd.len()) } else { o }
            });
            t.check(fname, &key, ours, &ts_outcome(&ts));
        }
    }
    t
}

fn print(t: &Tally, what: &str) {
    eprintln!("{}", t.report(what));
    let ported: HashSet<&str> = uo_calc::functions::ported().collect();
    let (mut c, mut e, mut nf) = (0, 0, 0);
    for (f, (cc, ee)) in &t.per_fn {
        if ported.contains(f.as_str()) {
            c += cc;
            e += ee;
            nf += 1;
        }
    }
    eprintln!(
        "  of which the {nf} functions with a body: compared {c} equal {e}; the rest are formula/operator cases or argument errors applyFn answers"
    );
    let n = if only().is_some() { usize::MAX } else { 40 };
    for m in t.mismatch.iter().take(n) {
        eprintln!("  {m}");
    }
}

/// Where the frozen TS was not Excel, measured in the conformance corpus: the calls (by the start of their key, the whole
/// key before a `$`) and what
/// Excel does.
const DIVERGENCES: &[(&str, &str)] = &[
    ("stat-ets-", "calc/stat-ets: Excel's own model, 0.9 had a guess of it"),
    ("FORECAST.ETS", "calc/stat-ets: Excel's own model, 0.9 had a guess of it"),
    ("fin-coupdaybs-224", "calc/fin/COUPDAYBS: settlement on day 0"),
    ("fin-coupdays-224", "calc/fin/COUPDAYS: the 29 February 1900 is not a day of the period"),
    ("fin-coupdaysnc-224", "calc/fin/COUPDAYSNC: settlement on day 0"),
    ("fin-coupnum-224", "calc/fin/COUPNUM: settlement on day 0"),
    ("fin-couppcd-224", "calc/fin/COUPPCD: settlement on day 0"),
    ("fin-coupdays-72", "calc/fin/COUPDAYS: the quarter of a settlement on 31 August"),
    ("date-second-390", "calc/date/SECOND: hours, minutes and seconds are cut one after the other"),
    ("fin-accrint-5", "calc/fin/ACCRINT: the calculation method FALSE"),
    ("fin-oddfprice-4", "calc/fin/ODDFPRICE: a whole quasi-coupon period counts 1"),
    ("fin-vdb-57", "calc/fin/VDB: a salvage over the cost"),
    ("RATE#p0/ptnum", "calc/fin/RATE: the secant reaches rates that Newton's method did not"),
    ("RATE#p0@en-US/ennum", "calc/fin/RATE: the secant reaches rates that Newton's method did not"),
    ("RATE#p1/rCell", "calc/fin/RATE: the secant reaches rates that Newton's method did not"),
    ("RATE#p2/e21", "calc/fin/RATE: the secant reaches rates that Newton's method did not"),
    ("RATE#p2/p53p", "calc/fin/RATE: the secant reaches rates that Newton's method did not"),
    ("fin-rate-2$", "calc/fin/RATE"),
    ("fin-rate-20", "calc/fin/RATE"),
    ("fin-rate-50", "calc/fin/RATE"),
    ("fin-xirr-9", "calc/fin/XIRR: a text in an array"),
    ("fin-xirr-10", "calc/fin/XIRR: a text in an array"),
    ("XIRR#p0/aRagged", "calc/fin/XIRR: the number of dates is looked at first"),
    ("XIRR#p1/aRagged", "calc/fin/XIRR: the number of dates is looked at first"),
    ("IRR#p1/inf", "calc/fin/IRR: a guess with no discount is an error, any other one converges"),
    ("IRR#p1/ninf", "calc/fin/IRR: a guess with no discount is an error, any other one converges"),
    ("IRR#p1/e21", "calc/fin/IRR: a guess with no discount is an error, any other one converges"),
    ("IRR#p1/p53p", "calc/fin/IRR: a guess with no discount is an error, any other one converges"),
    ("fin-yield-64", "calc/fin/YIELD: a yield under 0"),
    ("YIELD#p0", "110 years of coupons: 0.9 gave up after 100 steps, 2E-7 from the root"),
    ("YIELD#p2/ptnum", "a coupon of 123456%: the steps of Excel do not converge"),
    ("YIELD#p2@en-US/ennum", "a coupon of 123456%: the steps of Excel do not converge"),
    ("YIELD#p3/denorm", "calc/fin/YIELD: a price near 0 or over the flows"),
    ("YIELD#p3/ptnum", "calc/fin/YIELD: a price near 0 or over the flows"),
    ("YIELD#p3@en-US/ennum", "calc/fin/YIELD: a price near 0 or over the flows"),
    ("fix-cube-64", "calc/fix-cube/ISERROR: a pending function"),
    ("fix-cube-65", "calc/fix-cube/ERROR.TYPE: a pending function"),
    ("eng-imsin-44", "calc/eng/IMSIN"),
    ("eng-imcos-44", "calc/eng/IMCOS"),
    ("eng-imsec-15", "calc/eng/IMSEC"),
    ("eng-imsec-44", "calc/eng/IMSEC"),
    ("eng-imcsc-15", "calc/eng/IMCSC"),
    ("eng-imcsc-44", "calc/eng/IMCSC"),
    ("eng-imsech-44", "calc/eng/IMSECH"),
    ("eng-imcsch-1", "calc/eng/IMCSCH"),
    ("eng-imcsch-44", "calc/eng/IMCSCH"),
    // the true value; 0.9 lost it in a cancellation or stopped the search early
    ("CUMPRINC#p0", "calc/fin/CUMPRINC: a rate over 100%"),
    ("BINOM.INV#p0", "BINOM.INV(7,0.5,0.5) is 3: its cumulative probability is 0.5 exactly"),
    ("BETAINV#p2/e21", "BETAINV(0.95,2.5,1E+21) is 5.5E-21"),
    ("BETAINV#p2/p53p", "BETAINV(0.95,2.5,2^53) is 6.1E-16"),
    ("GAMMAINV#p0/denorm", "GAMMAINV(5E-324,2.5,2) is 1.8E-129"),
    ("LOGNORM.DIST#p0/denorm", "LOGNORM.DIST(5E-324,...): the density is 0, not an error"),
    ("fix-text-756", "calc/fix-text/TEXT: a time with only fractions of a second"),
    ("text-concatenate-27", "calc/text/CONCATENATE: 14 digits from an exponent of 99"),
    ("F.DIST.RT#p0/em7", "F.DIST.RT(1E-7,1,50) is 0.999748945086016: 0.9 lost it in 1 - x"),
    ("F.DIST.RT#p2/ptnum", "F.DIST.RT(0.001,1,1234) is 0.974777993099702: 0.9 lost it in 1 - x"),
    ("F.DIST.RT#p2@en-US/ennum", "F.DIST.RT(0.001,1,1234) is 0.974777993099702: 0.9 lost it in 1 - x"),
    // Student's t with so many degrees of freedom is the normal distribution; 0.9 lost it in the rounding of a + b
    ("T.DIST.RT#p1/e21", "T.DIST.RT(10,1E+21) is 7.61985302416E-24"),
    ("T.DIST.RT#p1/p53p", "T.DIST.RT(10,2^53) is 7.61985302416E-24"),
    ("T.DIST.2T#p1/e21", "T.DIST.2T(10,1E+21) is 1.52397060483E-23"),
    ("T.DIST.2T#p1/p53p", "T.DIST.2T(10,2^53) is 1.52397060483E-23"),
    ("T.INV#p1/e21", "T.INV(1E-10,1E+21) is -6.36134090240406"),
    ("T.INV#p1/p53p", "T.INV(1E-10,2^53) is -6.36134090240406"),
    ("TINV#p1/e21", "TINV(0.05,1E+21) is 1.95996398454005"),
    ("TINV#p1/p53p", "TINV(0.05,2^53) is 1.95996398454005"),
    ("CONFIDENCE.T#p2/e21", "CONFIDENCE.T(0.001,0.5,1E+21) is 5.20277958659E-11"),
    ("CONFIDENCE.T#p2/p53p", "CONFIDENCE.T(0.001,0.5,2^53) is 1.73356664591E-08"),
    // the roots of 0.9 at a probability of 5E-324 were far from it
    ("CHISQ.INV#p0/denorm", "CHISQ.INV(5E-324,10) is 1.0E-64"),
    ("CHIINV#p0/denorm", "CHIINV(5E-324,10) is 1536"),
    ("GAMMA.INV#p0/denorm", "GAMMA.INV(5E-324,100,2) is 0.0443"),
    ("T.INV#p0/denorm", "T.INV(5E-324,1000) is -58.3"),
    ("BETAINV#p0/denorm", "BETAINV(5E-324,2.5,2) is 2.9E-130: the search of 0.9 ended before it"),
    // the root is 0.95 to the power of 1E+7 and more, under the doubles: 0.9 gave where its search ended, 5.8E-151
    ("BETAINV#p1/em7", "BETAINV(0.95,1E-7,2) is 0"),
    ("BETAINV#p1/denorm", "BETAINV(0.95,5E-324,2) is 0"),
    // a parameter near 0
    ("BETADIST#p2/em7", "BETADIST(0.8,2.5,1E-7) is 6.2138874623E-08, one less a value near 1: 8 digits"),
    ("BETADIST#p2/denorm", "BETADIST(0.8,2.5,5E-324) is 0: 0.9 had a probability under 0"),
    // e to a power under 1E-308 is 1; 0.9 had an error
    ("EXP#p0/denorm", "EXP(5E-324) is 1"),
    ("COSH#p0/denorm", "COSH(5E-324) is 1"),
    ("TANH#p0/denorm", "TANH(5E-324) is 0"),
    ("SECH#p0/denorm", "SECH(5E-324) is 1"),
    ("IMPOWER#p1/denorm", "IMPOWER(x,5E-324) is 1"),
    // parts of a number text, which has 14 digits from an exponent of 99
    ("LEN#p0/denorm", "calc/text/CONCATENATE"),
    ("LENB#p0/denorm", "calc/text/CONCATENATE"),
    ("LOWER#p0/denorm", "calc/text/CONCATENATE"),
    ("MIDB#p0/denorm", "calc/text/CONCATENATE"),
    ("REPLACE#p0/denorm", "calc/text/CONCATENATE"),
    ("REPLACEB#p0/denorm", "calc/text/CONCATENATE"),
    ("TEXTSPLIT#p0/denorm", "calc/text/CONCATENATE"),
    ("ENCODEURL#p0/denorm", "calc/text/CONCATENATE"),
    // a NaN is not a value a cell can have
    ("MULTINOMIAL#p0/nan", "no NaN in Excel"),
    ("MULTINOMIAL#p1/nan", "no NaN in Excel"),
    ("MULTINOMIAL#p2/nan", "no NaN in Excel"),
    ("MULTINOMIAL#p3/nan", "no NaN in Excel"),
    ("BESSELI#p1/nan", "no NaN in Excel"),
    ("BESSELJ#p1/nan", "no NaN in Excel"),
    ("BESSELK#p1/nan", "no NaN in Excel"),
    ("ERF#p1/nan", "no NaN in Excel"),
    ("ERF.PRECISE#p0/nan", "no NaN in Excel"),
    ("ERFC#p0/nan", "no NaN in Excel"),
    ("ERFC.PRECISE#p0/nan", "no NaN in Excel"),
    ("VDB#p3/nan", "no NaN in Excel"),
    ("COUPDAYBS#p0", "calc/fin/COUPDAYBS: settlement on day 0"),
    ("COUPDAYS#p0", "calc/fin/COUPDAYS: the 29 February 1900 is not a day of the period"),
    ("COUPDAYSNC#p0", "calc/fin/COUPDAYSNC: settlement on day 0"),
    ("COUPNUM#p0", "calc/fin/COUPNUM: settlement on day 0"),
    ("COUPPCD#p0", "calc/fin/COUPPCD: a coupon before day 0 is day 0"),
    ("math-ceiling.math-27", "calc/math/CEILING.MATH: an empty cell as the significance is 0"),
    ("CEILING.MATH#p1/null", "calc/math/CEILING.MATH: an empty cell as the significance is 0"),
    ("CEILING.MATH#p1/rEmpty", "calc/math/CEILING.MATH: an empty cell as the significance is 0"),
    ("CEILING.MATH#p1/rCol", "calc/math/CEILING.MATH: an empty cell as the significance is 0"),
    ("CEILING.MATH#p1/a22", "calc/math/CEILING.MATH: an empty cell as the significance is 0"),
    ("math-floor.math-27", "calc/math/FLOOR.MATH: an empty cell as the significance is 0"),
    ("FLOOR.MATH#p1/null", "calc/math/FLOOR.MATH: an empty cell as the significance is 0"),
    ("FLOOR.MATH#p1/rEmpty", "calc/math/FLOOR.MATH: an empty cell as the significance is 0"),
    ("FLOOR.MATH#p1/rCol", "calc/math/FLOOR.MATH: an empty cell as the significance is 0"),
    ("FLOOR.MATH#p1/a22", "calc/math/FLOOR.MATH: an empty cell as the significance is 0"),
    ("math-ceiling.precise-15", "calc/math/CEILING.PRECISE: an empty cell as the significance is 0"),
    ("CEILING.PRECISE#p1/null", "calc/math/CEILING.PRECISE: an empty cell as the significance is 0"),
    ("CEILING.PRECISE#p1/rEmpty", "calc/math/CEILING.PRECISE: an empty cell as the significance is 0"),
    ("CEILING.PRECISE#p1/rCol", "calc/math/CEILING.PRECISE: an empty cell as the significance is 0"),
    ("CEILING.PRECISE#p1/a22", "calc/math/CEILING.PRECISE: an empty cell as the significance is 0"),
    ("math-iso.ceiling-15", "calc/math/ISO.CEILING: an empty cell as the significance is 0"),
    ("ISO.CEILING#p1/null", "calc/math/ISO.CEILING: an empty cell as the significance is 0"),
    ("ISO.CEILING#p1/rEmpty", "calc/math/ISO.CEILING: an empty cell as the significance is 0"),
    ("math-floor.precise-15", "calc/math/FLOOR.PRECISE: an empty cell as the significance is 0"),
    ("FLOOR.PRECISE#p1/null", "calc/math/FLOOR.PRECISE: an empty cell as the significance is 0"),
    ("FLOOR.PRECISE#p1/rEmpty", "calc/math/FLOOR.PRECISE: an empty cell as the significance is 0"),
];

/// The functions whose value is computed in Excel's own order now, how far 0.9 was from it (relative, absolute) and where
/// Excel's digits are compared: the corpus, not this replay, says that they are Excel's.
const LAST_DIGITS: &[(&str, f64, f64, &str)] = &[
    ("COMBIN COMBINA MULTINOMIAL EXP", 2.5e-13, 0.0, "calc/math"),
    ("PMT IPMT CUMIPMT CUMPRINC", 1e-13, 0.0, "calc/fin"),
    // the methods of Excel, bit for bit or nearly, where 0.9 went to the root
    ("PRICE DURATION MDURATION ODDFPRICE CONVERT ACCRINT VDB", 2.5e-13, 0.0, "calc/fin, calc/eng/CONVERT"),
    ("RATE", 1e-10, 1e-8, "calc/fin/RATE"),
    ("IRR", 1e-10, 0.0, "calc/fin/IRR"),
    ("XIRR", 0.0, 1.3e-8, "calc/rates/XIRR"),
    ("YIELD ODDFYIELD", 1e-9, 2e-10, "calc/fin/YIELD"),
    // 0.9 subtracted the interest from the payment
    ("PPMT", 1e-13, 1e-9, "calc/fin/PPMT"),
    (
        "NORM.DIST NORMDIST NORM.S.DIST GAMMALN LOGNORM.DIST LOGNORMDIST LOGNORM.INV LOGINV EXPON.DIST EXPONDIST",
        2.5e-13,
        0.0,
        "calc/stat-dist",
    ),
    ("WEIBULL.DIST WEIBULL GAMMA.DIST GAMMADIST GAMMA.INV GAMMAINV POISSON.DIST POISSON", 2.5e-13, 0.0, "calc/stat-dist"),
    ("CHISQ.TEST CHISQ.DIST CHISQ.DIST.RT CHIDIST CHISQ.INV.RT CHIINV", 2.5e-13, 0.0, "calc/stat-dist"),
    ("BETA.DIST BETADIST BETA.INV BETAINV T.DIST T.DIST.RT T.DIST.2T TDIST", 2.5e-13, 0.0, "calc/stat-dist"),
    ("F.DIST F.DIST.RT FDIST F.INV.RT FINV", 2.5e-13, 0.0, "calc/stat-dist"),
    ("BINOM.DIST BINOMDIST BINOM.DIST.RANGE NEGBINOM.DIST NEGBINOMDIST", 2.5e-13, 0.0, "calc/stat-dist"),
    ("Z.TEST ZTEST T.TEST TTEST F.TEST FTEST", 2.5e-13, 0.0, "calc/stat-dist"),
    // other algorithms than 0.9 (record `uo-calc.md`, "Origin of the numeric functions")
    ("ERF ERF.PRECISE ERFC ERFC.PRECISE", 2.5e-13, 0.0, "calc/eng/ERF*"),
    ("NORMSDIST GAUSS NORM.S.INV NORMSINV NORM.INV NORMINV CONFIDENCE CONFIDENCE.NORM", 2.5e-13, 0.0, "calc/stat-dist"),
    ("CONFIDENCE.T T.INV T.INV.2T TINV F.INV CHISQ.INV HYPGEOM.DIST HYPGEOMDIST", 2.5e-13, 0.0, "calc/stat-dist"),
];

/// The bank (35,299 cases in pt-BR): every case of a function with a body equal.
#[test]
fn a4_bank() {
    let t = replay_bank(&support::captures_dir().join("bank.capture"));
    print(&t, "bank");
    assert!(t.mismatch.is_empty(), "{}", t.report("bank"));
}

/// The calc-traps capture (CI: 54,120 calls): every call of a function with a body equal (or a TS hang answered).
#[test]
fn a4_traps() {
    let t = replay_traps(&support::captures_dir().join("calc-traps.capture"));
    print(&t, "calc-traps");
    assert!(t.mismatch.is_empty(), "{}", t.report("calc-traps"));
}

/// The local big captures (`UO_A4_BIG=1`: `core/target/sheet-cap/bank-big.capture`, `calc-traps-big.capture`).
#[test]
fn a4_big() {
    if !uo_testkit::opt_in("UO_A4_BIG", "the big bank and calc-traps captures") {
        return;
    }
    let dir = support::captures_dir().join("../../../../target/sheet-cap");
    let b = replay_bank(&dir.join("bank-big.capture"));
    print(&b, "bank-big");
    let t = replay_traps(&dir.join("calc-traps-big.capture"));
    print(&t, "calc-traps-big");
    assert!(b.mismatch.is_empty() && t.mismatch.is_empty());
}
