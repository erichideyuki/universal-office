//! Full recalculation of whole workbooks through the editor session, the Rust side of the Excel reference for SH4
//! (record `uo-xlsx.md` "Excel as the reference for SH4/SH5"; Excel side: `tools/excel-perf.ps1 -Mode calc`, which runs
//! `Application.CalculateFull` on the same files).
//!
//! `cargo run -p uo-xlsx --features edit --release --example recalc_bench -- core/target/sheet-cap/bench/chain-100k.xlsx …`
//! (`UO_RUNS` timed runs after one warm-up, default 7). Per file: the session open (read, fit, open-recalc), then
//! `Session::recalculate` (the engine's full recalc: every live formula), p50/p95/min.
#![allow(clippy::unwrap_used, clippy::print_stdout, clippy::cast_precision_loss)]

use std::time::Instant;

use uo_calc::{Clock, RandomSource};
use uo_xlsx::session::{Session, SessionOpts};

fn pct(v: &[f64], p: f64) -> f64 {
    let mut s = v.to_vec();
    s.sort_by(f64::total_cmp);
    s[((p * s.len() as f64) as usize).min(s.len() - 1)]
}

fn main() {
    let runs: usize = std::env::var("UO_RUNS").ok().and_then(|v| v.parse().ok()).unwrap_or(7);
    for f in std::env::args().skip(1) {
        let bytes = std::fs::read(&f).unwrap();
        let opts = SessionOpts { clock: Clock { now_serial: 45672.5 }, ..SessionOpts::default() };
        let t = Instant::now();
        let mut s = Session::open(&bytes, opts, RandomSource::seeded(1)).unwrap();
        let open = t.elapsed().as_secs_f64() * 1000.0;
        s.recalculate();
        let v: Vec<f64> = (0..runs)
            .map(|_| {
                let t = Instant::now();
                s.recalculate();
                t.elapsed().as_secs_f64() * 1000.0
            })
            .collect();
        println!(
            "{f}: open {open:.1} ms; full recalc p50 {:.2} ms, p95 {:.2} ms, min {:.2} ms ({runs} runs)",
            pct(&v, 0.5),
            pct(&v, 0.95),
            pct(&v, 0.0)
        );
    }
}
