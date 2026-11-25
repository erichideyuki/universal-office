//! wasm32 full-recalc benchmark of the engine (record `uo-calc.md` "Stage 5 — evaluator to Excel's speed"): the classes
//! of `benches/a3.rs` and `benches/a4d.rs` that have an Excel 1-thread reference, built cell for cell in the module,
//! then `Engine::recalc` timed from JS (`js/bench-wasm-recalc.mjs`), Excel's rules for circular references as the
//! product.
//!
//! `cargo build -p uo-calc --example recalc_wasm --target wasm32-unknown-unknown --profile wasm`
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::cell::RefCell;

use uo_calc::cell::{FileCell, InlineText};
use uo_calc::engine::{Engine, EngineInput, EngineOptions};
use uo_calc::formula::{FormulaAttrs, FormulaType};
use uo_calc::store::{CellKind, RawCell, RowMeta, ValueTag};
use uo_calc::{Clock, JsString, RandomSource, Store, ValueLocale};

enum In {
    Num(f64),
    Text(String),
    F(String),
    Shared { text: String, r#ref: Option<String> },
}

/// The class names, by index (`recalc_setup(i)`).
const CLASSES: [&str; 7] = ["chain-100k", "shared-1m", "text-50k", "text-ts-50k", "text-fn-50k", "volatile-10k", "sum-ranges-100k"];

fn class(name: &str) -> Vec<(u32, u32, In)> {
    let mut v = Vec::new();
    match name {
        "chain-100k" => {
            for i in 0..100_000u32 {
                v.push((i, 0, if i == 0 { In::Num(1.0) } else { In::F(format!("A{i}+1")) }));
            }
        }
        "shared-1m" => {
            v.push((0, 0, In::Num(1.0)));
            v.push((0, 1, In::Shared { text: "A1*2".into(), r#ref: Some("B1:B1000000".into()) }));
            for j in 1..1_000_000u32 {
                v.push((j, 0, In::Num(f64::from(j + 1))));
                v.push((j, 1, In::Shared { text: String::new(), r#ref: None }));
            }
        }
        "text-50k" => {
            for i in 0..50_000u32 {
                v.push((i, 0, In::Text(format!("texto {} ção", i + 1))));
                v.push((i, 1, In::F(format!("A{}&\"x\"&{}", i + 1, i + 1))));
            }
        }
        "text-ts-50k" => {
            for i in 1..=50_000u32 {
                v.push((i - 1, 0, In::Text(format!("texto {i} ção"))));
                let t = match i % 5 {
                    0 => format!("UPPER(A{i})"),
                    1 => format!("LEN(A{i})&\"x\""),
                    2 => format!("SUBSTITUTE(A{i},\"o\",\"0\")"),
                    3 => format!("TEXT({i}/7,\"0.00\")"),
                    _ => format!("LEFT(A{i},5)&RIGHT(A{i},3)"),
                };
                v.push((i - 1, 1, In::F(t)));
            }
        }
        "text-fn-50k" => {
            for i in 1..=50_000u32 {
                v.push((i - 1, 0, In::Text(format!("  Linha {i} de texto com ação  "))));
                v.push((i - 1, 1, In::Num(f64::from((i * 7919) % 100_000) / 7.0)));
                let t = match i % 10 {
                    0 => format!("LEFT(A{i},4)"),
                    1 => format!("MID(A{i},3,5)"),
                    2 => format!("FIND(\"o\",A{i})"),
                    3 => format!("SUBSTITUTE(A{i},\"o\",\"0\")"),
                    4 => format!("UPPER(A{i})"),
                    5 => format!("TEXT(B{i},\"#.##0,00\")"),
                    6 => format!("CONCAT(A{i},\"-\",B{i})"),
                    7 => format!("TEXTJOIN(\";\",TRUE,A{i},B{i})"),
                    8 => format!("LOWER(A{i})"),
                    _ => format!("TRIM(A{i})"),
                };
                v.push((i - 1, 2, In::F(t)));
            }
        }
        "volatile-10k" => {
            // the .xlsx class of the Excel reference: RAND() and a dependent
            for i in 0..10_000u32 {
                v.push((i, 0, In::F("RAND()".into())));
                v.push((i, 1, In::F(format!("A{}*2+{}", i + 1, i + 1))));
            }
        }
        "sum-ranges-100k" => {
            for i in 1..=100_000u32 {
                v.push((i - 1, 0, In::Num(f64::from((i * 7919) % 1000))));
                v.push((i - 1, 1, In::F(format!("SUM(A{}:A{i})", i.saturating_sub(99).max(1)))));
            }
        }
        _ => {}
    }
    v
}

fn store_of(cells: &[(u32, u32, In)]) -> Store {
    let mut s = Store::new();
    let sheet = s.add_sheet().unwrap();
    let mut l = s.load_sheet(sheet).unwrap();
    let mut cur = None;
    for (r, c, x) in cells {
        if cur != Some(*r) {
            l.row(*r, RowMeta::default()).unwrap();
            cur = Some(*r);
        }
        match x {
            In::Num(n) => l
                .cell_raw(*c, RawCell { kind: CellKind::new(ValueTag::None, CellKind::HAS_VALUE), payload: n.to_bits(), style: 0 })
                .unwrap(),
            In::Text(t) => l
                .cell(
                    *c,
                    &FileCell {
                        t: Some(JsString::from_str_js("inlineStr")),
                        is: Some(InlineText { text: Some(JsString::from_str_js(t)), runs: None }),
                        ..FileCell::default()
                    },
                )
                .unwrap(),
            In::F(text) => l.cell(*c, &FileCell { f: Some(JsString::from_str_js(text)), ..FileCell::default() }).unwrap(),
            In::Shared { text, r#ref } => {
                let fa = FormulaAttrs {
                    t: Some(FormulaType::Shared),
                    r#ref: r#ref.as_deref().map(JsString::from_str_js),
                    si: Some(0.0),
                    ..FormulaAttrs::default()
                };
                l.cell(*c, &FileCell { f: Some(JsString::from_str_js(text)), fa: Some(fa), ..FileCell::default() }).unwrap();
            }
        }
    }
    l.finish().unwrap();
    s.shrink_to_fit();
    s
}

struct Bench {
    store: Store,
    engine: Engine,
    rnd: RandomSource,
}

thread_local! {
    static BENCH: RefCell<Option<Bench>> = const { RefCell::new(None) };
}

const CLOCK: Clock = Clock { now_serial: 45658.5 };

/// Builds class `i` and runs one recalc (warm-up); returns the formula count (-1 = no such class).
#[unsafe(no_mangle)]
pub extern "C" fn recalc_setup(i: u32) -> f64 {
    let Some(name) = CLASSES.get(i as usize) else { return -1.0 };
    BENCH.with(|b| *b.borrow_mut() = None);
    let cells = class(name);
    let mut store = store_of(&cells);
    drop(cells);
    let mut opts = EngineOptions::new(ValueLocale::pt_br());
    opts.excel_circular = true;
    let input = EngineInput { sheet_names: vec![JsString::from_str_js("Plan1")], dynamic_cm: vec![1.0], ..EngineInput::default() };
    let mut engine = Engine::new(&mut store, &input, &opts, None).unwrap();
    let mut rnd = RandomSource::seeded(1);
    engine.recalc(&mut store, CLOCK, &mut rnd).unwrap();
    let n = engine.formula_count() as f64;
    BENCH.with(|b| *b.borrow_mut() = Some(Bench { store, engine, rnd }));
    n
}

/// One full recalc of the class built by [`recalc_setup`].
#[unsafe(no_mangle)]
pub extern "C" fn recalc_run() {
    BENCH.with(|b| {
        if let Some(x) = b.borrow_mut().as_mut() {
            let Bench { store, engine, rnd } = x;
            engine.recalc(store, CLOCK, rnd).unwrap();
        }
    });
}

/// The engine's heap bytes.
#[unsafe(no_mangle)]
pub extern "C" fn recalc_heap() -> f64 {
    BENCH.with(|b| b.borrow().as_ref().map_or(0.0, |x| x.engine.heap_bytes() as f64))
}

fn main() {}
