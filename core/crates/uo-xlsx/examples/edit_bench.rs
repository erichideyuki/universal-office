//! C5b benchmark: the editor session on the benchmark workbooks (T13 rows "edit latency" and "paste / fill / replace-all
//! / undo"), the same scenarios as the TS baseline `js/bench-edit.mjs`.
//!
//! `cargo run -p uo-xlsx --features edit --release --example edit_bench -- sheet/samples/giant-1m.xlsx
//!  core/target/sheet-cap/bench/calc-heavy-20000.xlsx` (`UO_EDITS` edits per series, default 20; `UO_BIG_OPS=1` adds Fill
//! Down over 100,000 cells; `UO_TS_RULES=1` runs the TS rules: a calculation per written cell). Live bytes and the peak come
//! from the counting allocator. `UO_UNDO=1` runs the SH5 history bench instead (giant-1m: the bulk operations over 1M cells,
//! their undo/redo times and the bytes per cell of their steps; `UO_UNDO_OP=<n>` runs only the n-th operation, one workload per
//! process: the SH5 follow-ups' numbers).
#![allow(clippy::unwrap_used, clippy::print_stdout, clippy::cast_precision_loss)]

use std::time::Instant;

use uo_calc::{Clock, RandomSource};
use uo_xlsx::rules::SheetRules;
use uo_xlsx::session::{FindOptions, Session, SessionOpts};

fn live() -> i64 {
    uo_alloc::thread_stats().live
}

fn u(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

fn pct(v: &[f64], p: f64) -> f64 {
    let mut s = v.to_vec();
    s.sort_by(f64::total_cmp);
    s[((p * s.len() as f64) as usize).min(s.len() - 1)]
}

fn ms<T>(f: impl FnOnce() -> T) -> (f64, T) {
    let t = Instant::now();
    let r = f();
    (t.elapsed().as_secs_f64() * 1000.0, r)
}

/// SH5 (`UO_UNDO=1`): the history of the bulk operations over the whole of giant-1m (`A1:CV10000`, 1M number cells): per
/// operation the time, the undo and redo times, the bytes the step holds (`history_bytes`, and the live heap it keeps)
/// and B per cell; the step is undone again before the next one, so every operation starts from the file's data.
fn undo_bench(f: &str, bytes: &[u8]) {
    let history = uo_xlsx::session::HistoryLimits { max_steps: 100, max_bytes: usize::MAX };
    let opts = SessionOpts { clock: Clock { now_serial: 45672.5 }, history, ..SessionOpts::default() };
    let mut s = Session::open(bytes, opts, RandomSource::seeded(1)).unwrap();
    s.recalculate();
    println!("{f}: SH5 undo bench (1M cells = A1:CV10000)");
    let all = "A1:CV10000";
    type Op = (&'static str, &'static str, u64, Box<dyn Fn(&mut Session)>);
    let ops: Vec<Op> = vec![
        ("fill down", all, 999_900, Box::new(|s| s.fill(true))),
        ("clear all", all, 1_000_000, Box::new(|s| s.clear(uo_xlsx::session::ClearKind::All))),
        ("clear contents", all, 1_000_000, Box::new(|s| s.clear(uo_xlsx::session::ClearKind::Contents))),
        ("bold (format)", all, 1_000_000, Box::new(|s| s.set_font(uo_xlsx::save::FontChange { bold: Some(true), ..Default::default() }))),
        (
            "paste 100x100 (copy A1:CV100 to DA1)",
            "A1:CV100",
            10_000,
            Box::new(|s| {
                s.copy(false);
                s.select_range("DA1").unwrap();
                s.paste(None, false);
            }),
        ),
        (
            "replace all 5 -> 6 (hits)",
            all,
            0,
            Box::new(|s| {
                let n = s.replace_all(&u("5"), &u("6"), FindOptions::default());
                println!("    replaced {n} cells");
            }),
        ),
        ("fill down 10000 (B1:B10000)", "B1:B10000", 9_999, Box::new(|s| s.fill(true))),
    ];
    // the previous step sits in the redo stack and leaves with the next operation: its bytes are added back to the live delta
    // `UO_UNDO_OP=<n>` runs only the n-th operation (one workload per process: the shared machine's heap and load)
    let only: Option<usize> = std::env::var("UO_UNDO_OP").ok().and_then(|v| v.parse().ok());
    let mut prev = 0usize;
    for (i, (name, range, cells, op)) in ops.iter().enumerate() {
        if only.is_some_and(|o| o != i) {
            continue;
        }
        s.select_range(range).unwrap();
        let l0 = live();
        uo_alloc::reset_peak();
        let (t, ()) = ms(|| op(&mut s));
        let peak = uo_alloc::thread_stats().peak - l0;
        let kept = live() - l0 + prev as i64;
        let step = s.undo_entries().last().map_or(0, |e| e.bytes);
        prev = step;
        let cells = if *cells == 0 { s.undo_entries().last().map_or(1, |e| e.cells().max(1)) as u64 } else { *cells };
        let (tu, _) = ms(|| s.undo());
        let (tr, _) = ms(|| s.redo());
        let (tu2, _) = ms(|| s.undo());
        println!(
            "  {name}: {t:.0} ms; undo {tu:.0} ms, redo {tr:.0} ms, undo {tu2:.0} ms; step {:.2} MiB = {:.1} B/cell over {cells} cells (live kept {:.2} MiB, peak {:.1} MiB)",
            step as f64 / 1048576.0,
            step as f64 / cells as f64,
            kept as f64 / 1048576.0,
            peak as f64 / 1048576.0
        );
    }
}

fn main() {
    let n: usize = std::env::var("UO_EDITS").ok().and_then(|v| v.parse().ok()).unwrap_or(20);
    if std::env::var("UO_UNDO").is_ok_and(|v| v == "1") {
        for f in std::env::args().skip(1) {
            let bytes = std::fs::read(&f).unwrap();
            undo_bench(&f, &bytes);
        }
        return;
    }
    for f in std::env::args().skip(1) {
        let bytes = std::fs::read(&f).unwrap();
        let live0 = live();
        // `UO_TS_RULES=1`: the frozen TS behaviour (a calculation per written cell); default Excel (one per operation)
        let rules = if std::env::var("UO_TS_RULES").is_ok_and(|v| v == "1") { SheetRules::ts_strict() } else { SheetRules::default() };
        let opts = SessionOpts { clock: Clock { now_serial: 45672.5 }, rules, ..SessionOpts::default() };
        let (open, mut s) = ms(|| Session::open(&bytes, opts, RandomSource::seeded(1)).unwrap());
        s.recalculate();
        let live_open = live() - live0;
        let lat = |s: &mut Session, r: &str, texts: Vec<String>| -> Vec<f64> {
            texts
                .iter()
                .map(|t| {
                    s.select_range(r).unwrap();
                    ms(|| s.set_active_cell_text(&u(t))).0
                })
                .collect()
        };
        lat(&mut s, "A2", vec!["7".into(), "8".into()]);
        lat(&mut s, "Z1", vec!["1".into(), "2".into()]);
        let chain = lat(&mut s, "A2", (0..n).map(|i| (i + 3).to_string()).collect());
        let iso = lat(&mut s, "Z1", (0..n).map(|i| (i + 3).to_string()).collect());
        let formula = lat(&mut s, "Z2", (0..n).map(|i| format!("=Z1*{}", i + 2)).collect());
        println!(
            "{f}: open {open:.1} ms; live after open {:.1} MiB; edit p50/p95 ms: chain head {:.3}/{:.3}, isolated {:.3}/{:.3}, formula {:.3}/{:.3}",
            live_open as f64 / 1048576.0,
            pct(&chain, 0.5),
            pct(&chain, 0.95),
            pct(&iso, 0.5),
            pct(&iso, 0.95),
            pct(&formula, 0.5),
            pct(&formula, 0.95)
        );
        let op = |s: &mut Session, name: &str, f: &dyn Fn(&mut Session)| {
            let before = live();
            uo_alloc::reset_peak();
            let (t, ()) = ms(|| f(s));
            let peak = uo_alloc::thread_stats().peak - before;
            let (tu, _) = ms(|| s.undo());
            let (tr, _) = ms(|| s.redo());
            println!(
                "  {name}: {t:.1} ms (undo {tu:.1}, redo {tr:.1}); peak above start {:.1} MiB; history {:.1} MiB",
                peak as f64 / 1048576.0,
                s.history_bytes() as f64 / 1048576.0
            );
        };
        let heavy = f.contains("calc-heavy");
        op(&mut s, if heavy { "paste 30x30" } else { "paste 100x100" }, &|s| {
            s.select_range(if heavy { "A1:AD30" } else { "A1:CV100" }).unwrap();
            s.copy(false);
            s.select_range("DA1").unwrap();
            s.paste(None, false);
        });
        // every written cell recalculates (the TS `setCellValue` per cell): on calc-heavy, Fill Down of 20 cells of
        // column B (its 20,000 dependents recompute per cell) and of 1,000 cells of an isolated column
        if heavy {
            op(&mut s, "fill down B1:B21 (dependents)", &|s| {
                s.select_range("B1:B21").unwrap();
                s.fill(true);
            });
            op(&mut s, "fill down AA1:AA1000 (isolated)", &|s| {
                s.select_range("AA1").unwrap();
                s.set_active_cell_text(&u("5"));
                s.select_range("AA1:AA1000").unwrap();
                s.fill(true);
            });
        } else {
            op(&mut s, "fill down 10000", &|s| {
                s.select_range("B1:B10000").unwrap();
                s.fill(true);
            });
        }
        op(&mut s, "replaceAll (no hit, every cell scanned)", &|s| {
            s.replace_all(&u("§"), &u("8"), FindOptions::default());
        });
        let (ts, b) = ms(|| s.save().unwrap());
        println!("  save after the edits: {ts:.1} ms, {} bytes", b.len());
        drop(b);
        drop(s);
        uo_numfmt::clear_caches();
        println!("  live after drop and the format cache cleared: {} B", live() - live0);
    }
}
