//! Benchmarks of the numeric functions behind the distributions and the engineering family (record `uo-calc.md` "Excel's
//! numeric helpers"), native:
//!
//!   cargo bench -p uo-calc --bench dist
//!
//! One row per worksheet function: a full recalc of a column of 2,000 different calls (median of 7 after one warm-up), in µs per
//! call, and the bits of the sum of the results. The time of a trivial formula is the first row.
#![allow(clippy::unwrap_used)]

use std::hint::black_box;
use std::time::Instant;

use uo_calc::cell::FileCell;
use uo_calc::engine::{Engine, EngineInput, EngineOptions};
use uo_calc::store::RowMeta;
use uo_calc::{Clock, JsString, RandomSource, Scalar, SheetIx, Store, ValueLocale};

const CALLS: u32 = 2000;
const CLOCK: Clock = Clock { now_serial: 45658.5 };

/// The formulas: `P` is a probability in (0, 1) and `X` a number up to 20, both different on each row.
const CLASSES: &[&str] = &[
    "P+X",
    "ERF(X/5)",
    "ERFC(X/5)",
    "NORM.S.DIST(X/3,TRUE)",
    "NORM.S.INV(P)",
    "T.DIST(X/4,7,TRUE)",
    "T.INV(P,7)",
    "T.INV(P,1000)",
    "T.INV.2T(P,30)",
    "CONFIDENCE.T(P,2,40)",
    "F.DIST(X/5,5,9,TRUE)",
    "F.INV(P,5,9)",
    "F.INV(P,200,3000)",
    "F.INV.RT(P,5,9)",
    "BETA.DIST(P,2.5,30.5,TRUE)",
    "BETA.INV(P,2.5,3.5)",
    "GAMMA.DIST(X,0.3,2,TRUE)",
    "GAMMA.DIST(X*10,100,1,TRUE)",
    "GAMMA.INV(P,7.5,2)",
    "CHISQ.INV(P,9)",
    "CHISQ.INV.RT(P,300)",
    "POISSON.DIST(X*10,100,TRUE)",
    "BINOM.DIST(X*20,1000,0.2,TRUE)",
    "HYPGEOM.DIST(X,40,100,300,TRUE)",
    "HYPGEOM.DIST(X,40,100,300,FALSE)",
    "BESSELJ(X,3)",
    "BESSELY(X,3)",
    "BESSELI(X,3)",
    "BESSELK(X,3)",
    "VDB(10000,500,20,0,X,1.5,TRUE)",
];

fn store_of(class: &str) -> Store {
    let mut st = Store::new();
    let s = st.add_sheet().unwrap();
    let mut l = st.load_sheet(s).unwrap();
    for i in 0..CALLS {
        let p = format!("{}", f64::from(i * 7919 % 2003 + 1) / 2004.0);
        let x = format!("{}", f64::from(i * 6007 % 2003 + 1) / 100.2);
        // (the names of the functions have neither letter alone)
        let f: String = class
            .split_inclusive(|c: char| !c.is_ascii_alphanumeric())
            .map(|t| match (t.strip_prefix('P'), t.strip_prefix('X')) {
                (Some(rest), _) if rest.len() < 2 => format!("{p}{rest}"),
                (_, Some(rest)) if rest.len() < 2 => format!("{x}{rest}"),
                _ => t.to_owned(),
            })
            .collect();
        l.row(i, RowMeta::default()).unwrap();
        l.cell(0, &FileCell { f: Some(JsString::from_str_js(&f)), ..FileCell::default() }).unwrap();
    }
    l.finish().unwrap();
    st
}

fn main() {
    println!("formula | us per call | errors | sum bits");
    for class in CLASSES {
        let mut st = store_of(class);
        let input = EngineInput { sheet_names: vec![JsString::from_str_js("P")], ..EngineInput::default() };
        let mut e = Engine::new(&mut st, &input, &EngineOptions::new(ValueLocale::pt_br()), None).unwrap();
        let mut rnd = RandomSource::seeded(1);
        e.recalc(&mut st, CLOCK, &mut rnd).unwrap();
        let mut rounds: Vec<f64> = (0..7)
            .map(|_| {
                let t = Instant::now();
                black_box(e.recalc(&mut st, CLOCK, &mut rnd).unwrap());
                t.elapsed().as_secs_f64() * 1e6 / f64::from(CALLS)
            })
            .collect();
        rounds.sort_by(f64::total_cmp);
        let (mut errors, mut sum) = (0u32, 0.0f64);
        for r in 0..CALLS {
            match e.value(&st, SheetIx(0), r, 0) {
                Some(Scalar::Num(x)) => sum += x,
                _ => errors += 1,
            }
        }
        println!("{class} | {:.3} | {errors} | {:016x} ({sum:e})", rounds[3], sum.to_bits());
    }
}
