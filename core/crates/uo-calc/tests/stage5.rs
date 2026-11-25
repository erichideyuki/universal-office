//! Stage 5 (record `uo-calc.md` "Stage 5 — evaluator to Excel's speed"): the compiled formula lists and the pass cache's
//! kept walks change nothing observable. Differential: seeded workbooks (operators, filled-down columns that share
//! one tree, texts, the conditional functions over ranges, dynamic arrays spilling into the ranges they read, CSE
//! areas, cycles with and without iteration, both circular-reference rules, `ignoreCache`, duplicates, volatiles) and
//! random edits run on two engines, one with the shortcuts and one without (`Engine::set_stage5(false)`); after every
//! call the evaluation order, the changes, the values (bit for bit, `-0` included), the circular set and the
//! internal errors are equal. Plus the `wrapRow`/`wrapCol` fast path against the formula on doubles.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_calc::cell::{FileCell, InlineText};
use uo_calc::engine::{CalcOptions, CellInput, DeferredMarks, Engine, EngineInput, EngineOptions, FormulaInput};
use uo_calc::formula::{FormulaAttrs, FormulaType};
use uo_calc::store::RowMeta;
use uo_calc::{Clock, JsString, RandomSource, Scalar, SheetIx, Store, ValueLocale};
use uo_testkit::generate::Rng;

const CLOCK: Clock = Clock { now_serial: 45658.5 };

#[derive(Clone, Debug)]
enum In {
    Num(f64),
    Text(String),
    F(String, Option<FormulaType>, Option<String>, bool),
}

fn col(c: u32) -> String {
    uo_calc::a1::col_to_letters(c)
}

fn store_of(cells: &[(u32, u32, In)]) -> Store {
    let mut st = Store::new();
    let s = st.add_sheet().unwrap();
    let mut l = st.load_sheet(s).unwrap();
    let mut cur = None;
    for (r, c, x) in cells {
        if cur != Some(*r) {
            l.row(*r, RowMeta::default()).unwrap();
            cur = Some(*r);
        }
        let fc = match x {
            In::Num(n) => {
                let t = if *n == 0.0 && n.is_sign_negative() { "-0".to_owned() } else { uo_jsnum::format::to_js_string(*n) };
                FileCell { v: Some(JsString::from_str_js(&t)), ..FileCell::default() }
            }
            In::Text(t) => FileCell {
                t: Some(JsString::from_str_js("inlineStr")),
                is: Some(InlineText { text: Some(JsString::from_str_js(t)), runs: None }),
                ..FileCell::default()
            },
            In::F(t, ty, rf, dynamic) => FileCell {
                f: Some(JsString::from_str_js(t)),
                fa: (ty.is_some() || rf.is_some()).then(|| FormulaAttrs {
                    t: *ty,
                    r#ref: rf.as_deref().map(JsString::from_str_js),
                    ..FormulaAttrs::default()
                }),
                cm: dynamic.then_some(1.0),
                ..FileCell::default()
            },
        };
        l.cell(*c, &fc).unwrap();
    }
    l.finish().unwrap();
    st
}

const TEXTS: [&str; 9] = ["ana", "Ana", "fábio", "FÁBIO", "", "1,5", "TRUE", "ção x", "texto 7"];

fn rand_value(r: &mut Rng) -> In {
    match r.below(6) {
        0 | 1 => In::Text(TEXTS[r.below(TEXTS.len())].into()),
        2 => In::Num(-0.0),
        _ => In::Num(f64::from(r.below(200) as u32) / 8.0 - 3.0),
    }
}

/// A formula at `row` over a `h × w` block (`acyclic`: references only rows above).
fn rand_formula(r: &mut Rng, row: u32, h: u32, w: u32, acyclic: bool) -> String {
    let rref = |r: &mut Rng| {
        let rr = if acyclic && row > 0 { r.below(row as usize) as u32 } else { r.below(h as usize) as u32 };
        format!("{}{}{}", col(r.below(w as usize) as u32), if r.one_in(5) { "$" } else { "" }, rr + 1)
    };
    let (a, b) = (rref(r), rref(r));
    let (c1, c2) = (col(r.below(w as usize) as u32), col(r.below(w as usize) as u32));
    let lim = if acyclic { row.max(1) } else { h };
    match r.below(20) {
        0 => format!("{a}+{b}"),
        1 => format!("{a}*2-{b}"),
        2 => format!("-{a}%"),
        3 => format!("{a}&\"x\"&{b}"),
        4 => format!("{a}={b}"),
        5 => format!("({a}+1)^2"),
        6 => format!("{a}/{b}"),
        7 => format!("IF({a}>1,{a},{b})"),
        8 => format!("SUMIF(${c1}$1:${c1}${lim},{a},${c2}$1:${c2}${lim})"),
        9 => format!("COUNTIF({c1}1:{c1}{lim},\">1\")+COUNTIF({c1}1:{c1}{lim},{b})"),
        10 => format!("SUMIFS({c2}1:{c2}{lim},{c1}1:{c1}{lim},\"<>ana\",{c2}1:{c2}{lim},\">0\")"),
        11 => format!("UPPER({a})&\"-\"&LEN({b})"),
        12 => format!("TEXT({a},\"0.00\")&LOWER({b})"),
        13 => format!("AVERAGEIF({c1}1:{c1}{lim},{a})"),
        14 => format!("+{a}"),
        15 => format!("SUM({c1}1:{c1}{lim})*{a}"),
        16 => format!("{a}&{b}&1.5&TRUE"),
        17 => format!("-(-{a})+{b}%"),
        18 => format!("RAND()*0+{a}"),
        _ => format!("{a}+{b}+{}", rref(r)),
    }
}

/// The filled-down columns: one tree for the whole column (the compiled list is kept) or one per row.
fn filled(kind: usize, row: u32, h: u32) -> String {
    let r = row + 1;
    match kind {
        0 => format!("A{r}*2+B{r}"),
        1 => format!("IF(A{r}>1,A{r},B{r})"),
        2 => format!("SUMIF($C$1:$C${h},C{r},$A$1:$A${h})"),
        3 => format!("UPPER(C{r})&\"-\"&LEN(C{r})"),
        4 => format!("C{r}&\"x\"&{r}"),
        5 => format!("TEXT(A{r}/7,\"0.00\")"),
        _ => format!("{}+1", if row == 0 { "A1".to_owned() } else { format!("{}{}", col(9), row) }),
    }
}

fn values(e: &Engine, st: &Store) -> Vec<String> {
    let mut out = Vec::new();
    e.for_each_value(st, |s, r, c, v| {
        let t = match v {
            Scalar::Str(uo_calc::StrRef::Pooled(id)) => format!("s{}", st.strings.get(id).to_string_lossy()),
            Scalar::Num(x) => format!("n{:016x}", x.to_bits()),
            other => format!("{other:?}"),
        };
        out.push(format!("{},{r},{c}={t}", s.0));
    });
    out
}

/// Everything a caller can observe after a call.
fn state(e: &mut Engine, st: &Store, changes: &str) -> String {
    format!(
        "changes {changes}\ntrace {:?}\ncircular {:?}\ninternal {:?}\nnot ported {:?}\nvalues {:?}",
        e.take_trace(),
        e.circular(),
        e.internal_errors(),
        e.not_ported(),
        values(e, st)
    )
}

type Book = (Vec<(u32, u32, In)>, CalcOptions, EngineOptions, u32, u32);

fn book(seed: u32) -> Book {
    let mut r = Rng::new(seed * 7919 + 11);
    let (h, w) = (6 + r.below(18) as u32, 3 + r.below(5) as u32);
    let acyclic = !r.one_in(3);
    let mut cells = Vec::new();
    for row in 0..h {
        for c in 0..w {
            if r.one_in(7) {
                continue;
            }
            let x = match r.below(14) {
                0..=6 => rand_value(&mut r),
                7..=10 if row > 0 || !acyclic => In::F(rand_formula(&mut r, row, h, w, acyclic), None, None, false),
                11 => In::F(
                    ["_xlfn.UNIQUE(C1:C6)", "A1:B3+1", "_xlfn._xlws.SORT(A1:A5)", "-A1:A4", "{1,2;3,4}"][r.below(5)].into(),
                    Some(FormulaType::Array),
                    Some(format!("{}{}", col(c), row + 1)),
                    true,
                ),
                12 => In::F(
                    format!("{}{}:{}{}*2", col(c), row + 1, col(c), row + 2),
                    Some(FormulaType::Array),
                    Some(format!("{}{}:{}{}", col(c), row + 1, col(c), row + 2)),
                    false,
                ),
                _ => rand_value(&mut r),
            };
            cells.push((row, c, x));
        }
        // the filled columns J.. (one kind per column)
        for k in 0..3u32 {
            let kind = (seed as usize + k as usize) % 7;
            cells.push((row, 9 + k, In::F(filled(kind, row, h), None, None, false)));
        }
    }
    if r.one_in(3) && !cells.is_empty() {
        let d = cells[r.below(cells.len())].clone();
        cells.push(d);
    }
    cells.sort_by_key(|x| (x.0, x.1));
    let calc = CalcOptions { iterate: r.one_in(3), iterate_count: Some(f64::from(r.below(30) as u32)), iterate_delta: Some(0.01) };
    let mut o = EngineOptions::new(if r.one_in(2) { ValueLocale::pt_br() } else { ValueLocale::en_us() });
    o.ignore_cache = r.one_in(5);
    o.excel_circular = seed.is_multiple_of(2);
    o.trace = true;
    (cells, calc, o, h, w)
}

fn input(calc: CalcOptions) -> EngineInput {
    EngineInput { sheet_names: vec![JsString::from_str_js("S0")], calc, dynamic_cm: vec![1.0], ..EngineInput::default() }
}

#[test]
fn shortcuts_change_nothing() {
    let books: u32 = if cfg!(debug_assertions) { 150 } else { 1500 };
    let mut steps = 0usize;
    for seed in 1..=books {
        let (cells, calc, o, h, w) = book(seed);
        let (mut st_a, mut st_b) = (store_of(&cells), store_of(&cells));
        let mut a = Engine::new(&mut st_a, &input(calc), &o, None).unwrap();
        let mut b = Engine::new(&mut st_b, &input(calc), &o, None).unwrap();
        b.set_stage5(false);
        let (mut ra, mut rb) = (RandomSource::seeded(u64::from(seed)), RandomSource::seeded(u64::from(seed)));
        let ca = format!("{:?}", a.recalc(&mut st_a, CLOCK, &mut ra).unwrap());
        let cb = format!("{:?}", b.recalc(&mut st_b, CLOCK, &mut rb).unwrap());
        assert_eq!(state(&mut a, &st_a, &ca), state(&mut b, &st_b, &cb), "seed {seed}: recalc");
        let mut r = Rng::new(seed * 31 + 7);
        for step in 0..25 {
            let (row, c) = (r.below(h as usize + 1) as u32, r.below(w as usize + 2) as u32);
            let x = match r.below(8) {
                0 => None,
                1 => Some(CellInput::Value(Scalar::Num(f64::from(r.below(9) as u32) - 2.0))),
                2 => Some(CellInput::Text(JsString::from_str_js(TEXTS[r.below(TEXTS.len())]))),
                3 | 4 => Some(CellInput::Formula(FormulaInput {
                    text: JsString::from_str_js(&rand_formula(&mut r, row, h, w, false)),
                    ..FormulaInput::default()
                })),
                5 => Some(CellInput::Formula(FormulaInput {
                    text: JsString::from_str_js(["_xlfn.UNIQUE(C1:C6)", "A1:B2*2", "_xlfn._xlws.SORT(B1:B4)"][r.below(3)]),
                    array: true,
                    dynamic: true,
                    ..FormulaInput::default()
                })),
                6 => Some(CellInput::Formula(FormulaInput { text: JsString::from_str_js("A1+1"), ca: true, ..FormulaInput::default() })),
                _ => Some(CellInput::Value(Scalar::Num(-0.0))),
            };
            a.set_cell(&mut st_a, SheetIx(0), row, c, x.clone()).unwrap();
            b.set_cell(&mut st_b, SheetIx(0), row, c, x).unwrap();
            let (ca, cb) = if r.one_in(5) {
                (
                    format!("{:?}", a.recalc(&mut st_a, CLOCK, &mut ra).unwrap()),
                    format!("{:?}", b.recalc(&mut st_b, CLOCK, &mut rb).unwrap()),
                )
            } else {
                (
                    format!("{:?}", a.calculate(&mut st_a, CLOCK, &mut ra).unwrap()),
                    format!("{:?}", b.calculate(&mut st_b, CLOCK, &mut rb).unwrap()),
                )
            };
            assert_eq!(state(&mut a, &st_a, &ca), state(&mut b, &st_b, &cb), "seed {seed} step {step}");
            a.check_invariants(&st_a).unwrap();
            steps += 1;
        }
    }
    eprintln!("stage 5 differential: {books} workbooks, {steps} edit steps, every state equal");
}

/// `wrapRow`/`wrapCol` with the integer fast path give the formula's result bit for bit.
#[test]
fn wrap_fast_path_is_exact() {
    let reference = |x: f64, n: f64| ((x % n) + n) % n;
    let (nr, nc) = (f64::from(uo_calc::key::MAX_ROW) + 1.0, f64::from(uo_calc::key::MAX_COL) + 1.0);
    let mut xs = vec![0.0, -0.0, 1.0, -1.0, nr - 1.0, nr, nr + 1.0, nc - 1.0, nc, -nr, 0.5, -0.5, 1e300, -1e300, f64::INFINITY, f64::NAN];
    let mut r = Rng::new(99);
    for _ in 0..100_000 {
        let k = f64::from(r.below(1 << 22) as u32) - f64::from(1u32 << 21);
        xs.push(k);
        xs.push(k + 0.25);
    }
    for x in xs {
        let (a, b) = (uo_calc::a1::wrap_row(x), reference(x, nr));
        assert!(a.to_bits() == b.to_bits() || (a.is_nan() && b.is_nan()), "row {x}: {a} vs {b}");
        let (a, b) = (uo_calc::a1::wrap_col(x), reference(x, nc));
        assert!(a.to_bits() == b.to_bits() || (a.is_nan() && b.is_nan()), "col {x}: {a} vs {b}");
    }
}

/// `Engine::set_cells` = the same `set_cell`s one by one: after a `calculate`, the order, the changes and every value
/// are equal (pastes, fills and clears over formula ranges, spills and CSE areas).
#[test]
fn set_cells_equals_set_cell() {
    let books: u32 = if cfg!(debug_assertions) { 80 } else { 800 };
    for seed in 1..=books {
        let (cells, calc, o, h, w) = book(seed);
        let (mut st_a, mut st_b) = (store_of(&cells), store_of(&cells));
        let mut a = Engine::new(&mut st_a, &input(calc), &o, None).unwrap();
        let mut b = Engine::new(&mut st_b, &input(calc), &o, None).unwrap();
        let (mut ra, mut rb) = (RandomSource::seeded(u64::from(seed)), RandomSource::seeded(u64::from(seed)));
        a.recalc(&mut st_a, CLOCK, &mut ra).unwrap();
        b.recalc(&mut st_b, CLOCK, &mut rb).unwrap();
        let _ = (a.take_trace(), b.take_trace());
        let mut r = Rng::new(seed * 13 + 5);
        for step in 0..6 {
            // a block edit: one kind of input over a rectangle (a fill, a paste of mixed cells or a clear)
            let (r1, c1) = (r.below(h as usize) as u32, r.below(w as usize + 3) as u32);
            let (r2, c2) = (r1 + r.below(6) as u32, c1 + r.below(3) as u32);
            let kind = r.below(4);
            let mut batch = Vec::new();
            for row in r1..=r2 {
                for c in c1..=c2 {
                    let x = match kind {
                        0 => None,
                        1 => Some(CellInput::Value(Scalar::Num(f64::from(row + c)))),
                        2 => Some(CellInput::Formula(FormulaInput {
                            text: JsString::from_str_js(&rand_formula(&mut r, row, h, w, false)),
                            ..FormulaInput::default()
                        })),
                        _ => match r.below(3) {
                            0 => Some(CellInput::Text(JsString::from_str_js(TEXTS[r.below(TEXTS.len())]))),
                            1 => None,
                            _ => Some(CellInput::Formula(FormulaInput {
                                text: JsString::from_str_js("A1:B2*2"),
                                array: true,
                                dynamic: true,
                                ..FormulaInput::default()
                            })),
                        },
                    };
                    batch.push((row, c, x));
                }
            }
            for (row, c, x) in batch.clone() {
                a.set_cell(&mut st_a, SheetIx(0), row, c, x).unwrap();
            }
            if step % 2 == 0 {
                b.set_cells(&mut st_b, SheetIx(0), batch).unwrap();
            } else {
                // the same machinery split (the editor session's batched operations): writes, then one marking
                let mut marks = DeferredMarks::default();
                for (row, c, x) in batch {
                    b.set_cell_deferred(&mut st_b, SheetIx(0), row, c, x, &mut marks).unwrap();
                }
                b.mark_deferred(&mut st_b, marks);
            }
            a.check_invariants(&st_a).unwrap();
            b.check_invariants(&st_b).unwrap();
            let ca = format!("{:?}", a.calculate(&mut st_a, CLOCK, &mut ra).unwrap());
            let cb = format!("{:?}", b.calculate(&mut st_b, CLOCK, &mut rb).unwrap());
            assert_eq!(state(&mut a, &st_a, &ca), state(&mut b, &st_b, &cb), "seed {seed} step {step}");
        }
    }
}
