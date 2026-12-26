//! The Excel oracle of the M3/M5 gate questions (record `core/docs/modules/uo-xlsx.md` "Excel oracle for the M3/M5
//! questions"): the synthetic workbooks of `tests/oracle/excel-m3/in/` (`js/gen-excel-m3.mjs`), what Excel 365 pt-BR
//! did with them through COM (`tools/excel-m3.ps1`; `results/*.jsonl`, Excel's saved worksheets in `saved/`), and the
//! session under the default (Excel) rules reproducing it — plus the TS rules ([`SheetRules::ts_strict`]) keeping the
//! frozen behaviour on the same files.
//!
//! `cargo test -p uo-xlsx --features edit --test excel_m3`
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::cast_possible_truncation, clippy::too_many_lines)]
#![cfg(feature = "edit")]

use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;

use uo_calc::value::Scalar;
use uo_calc::{RandomSource, SheetIx};
use uo_xlsx::book::{Book, ReadLimits};
use uo_xlsx::rules::SheetRules;
use uo_xlsx::session::{ClearKind, FindOptions, Session, SessionOpts};

fn oracle() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests").join("oracle").join("excel-m3")
}

fn input(id: &str) -> Vec<u8> {
    std::fs::read(oracle().join("in").join(format!("{id}.xlsx"))).unwrap_or_else(|e| panic!("{id}: {e}"))
}

fn session(id: &str, rules: SheetRules) -> Session {
    let opts = SessionOpts { rules, ..SessionOpts::default() };
    Session::open(&input(id), opts, RandomSource::seeded(7)).unwrap_or_else(|e| panic!("{id}: {e:?}"))
}

fn u16s(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

// ---------------------------------------------------------------- a minimal JSON reader (the results files)

#[derive(Clone, Debug, PartialEq)]
enum J {
    Null,
    Bool(bool),
    Num(f64),
    Str(String),
    Arr(Vec<J>),
    Obj(Vec<(String, J)>),
}

impl J {
    fn get(&self, k: &str) -> Option<&J> {
        match self {
            J::Obj(v) => v.iter().find(|(n, _)| n == k).map(|(_, x)| x),
            _ => None,
        }
    }
    fn str(&self) -> Option<&str> {
        if let J::Str(s) = self { Some(s) } else { None }
    }
    fn num(&self) -> Option<f64> {
        if let J::Num(x) = self { Some(*x) } else { None }
    }
    /// An array, or a lone value as a one-element list (PowerShell's ConvertTo-Json unwraps one-element arrays).
    fn list(&self) -> Vec<&J> {
        match self {
            J::Arr(v) => v.iter().collect(),
            J::Null => Vec::new(),
            x => vec![x],
        }
    }
}

fn parse_json(s: &str) -> J {
    fn ws(b: &[u8], i: &mut usize) {
        while *i < b.len() && matches!(b[*i], b' ' | b'\t' | b'\n' | b'\r') {
            *i += 1;
        }
    }
    fn val(b: &[u8], i: &mut usize) -> J {
        ws(b, i);
        match b[*i] {
            b'{' => {
                *i += 1;
                let mut v = Vec::new();
                loop {
                    ws(b, i);
                    if b[*i] == b'}' {
                        *i += 1;
                        return J::Obj(v);
                    }
                    let J::Str(k) = val(b, i) else { panic!("key") };
                    ws(b, i);
                    *i += 1; // ':'
                    let x = val(b, i);
                    v.push((k, x));
                    ws(b, i);
                    if b[*i] == b',' {
                        *i += 1;
                    }
                }
            }
            b'[' => {
                *i += 1;
                let mut v = Vec::new();
                loop {
                    ws(b, i);
                    if b[*i] == b']' {
                        *i += 1;
                        return J::Arr(v);
                    }
                    v.push(val(b, i));
                    ws(b, i);
                    if b[*i] == b',' {
                        *i += 1;
                    }
                }
            }
            b'"' => {
                *i += 1;
                let mut units: Vec<u16> = Vec::new();
                loop {
                    match b[*i] {
                        b'"' => {
                            *i += 1;
                            return J::Str(String::from_utf16_lossy(&units));
                        }
                        b'\\' => {
                            let c = b[*i + 1];
                            *i += 2;
                            match c {
                                b'n' => units.push(10),
                                b'r' => units.push(13),
                                b't' => units.push(9),
                                b'b' => units.push(8),
                                b'f' => units.push(12),
                                b'u' => {
                                    let h = std::str::from_utf8(&b[*i..*i + 4]).unwrap_or("0");
                                    units.push(u16::from_str_radix(h, 16).unwrap_or(0));
                                    *i += 4;
                                }
                                x => units.push(u16::from(x)),
                            }
                        }
                        _ => {
                            // a UTF-8 sequence
                            let start = *i;
                            *i += 1;
                            while *i < b.len() && (b[*i] & 0xC0) == 0x80 {
                                *i += 1;
                            }
                            units.extend(std::str::from_utf8(&b[start..*i]).unwrap_or("?").encode_utf16());
                        }
                    }
                }
            }
            b't' => {
                *i += 4;
                J::Bool(true)
            }
            b'f' => {
                *i += 5;
                J::Bool(false)
            }
            b'n' => {
                *i += 4;
                J::Null
            }
            _ => {
                let start = *i;
                while *i < b.len() && matches!(b[*i], b'-' | b'+' | b'.' | b'e' | b'E' | b'0'..=b'9') {
                    *i += 1;
                }
                J::Num(std::str::from_utf8(&b[start..*i]).map_or(f64::NAN, uo_jsnum::parse::to_number))
            }
        }
    }
    let mut i = 0;
    val(s.as_bytes(), &mut i)
}

fn results(mode: &str) -> Vec<J> {
    let t = std::fs::read_to_string(oracle().join("results").join(format!("{mode}.jsonl"))).unwrap();
    t.lines().filter(|l| l.starts_with('{')).map(parse_json).collect()
}

// ---------------------------------------------------------------- A1 helpers

fn a1(r: &str) -> (u32, u32) {
    let l = r.bytes().take_while(u8::is_ascii_uppercase).count();
    let col = r.as_bytes()[..l].iter().fold(0u32, |a, &c| a * 26 + u32::from(c - b'A' + 1));
    (col, r[l..].parse().unwrap())
}

fn value_of(s: &Session, r: &str) -> Option<f64> {
    let (c, row) = a1(r);
    // a formula's value from the engine (the store keeps no `<v>` for a result equal to the initial 0, C5b-2)
    let from_engine = s.book.engine.as_ref().and_then(|e| e.value(&s.book.store, SheetIx(0), row - 1, c - 1));
    match from_engine.map_or_else(|| s.book.store.cell_value(SheetIx(0), row - 1, c - 1).ok(), Some) {
        Some(Scalar::Num(x)) => Some(x),
        _ => None,
    }
}

fn exists(s: &Session, r: &str) -> bool {
    let (c, row) = a1(r);
    s.book.store.get(SheetIx(0), row - 1, c - 1).is_some()
}

// ---------------------------------------------------------------- the worksheet XML Excel and the session wrote

/// `<row>` and `<c>` of a `<sheetData>`: per row its attributes (`ht` presence, `customHeight`, `hidden`, `s`,
/// `customFormat`), per cell `r`, `s`, `<f>`, `<v>`.
#[derive(Debug, PartialEq, Eq)]
struct RowX {
    r: String,
    attrs: Vec<(String, String)>,
    cells: Vec<(String, String, String, String)>,
}

fn attr(tag: &str, name: &str) -> Option<String> {
    let k = format!(" {name}=\"");
    let i = tag.find(&k)? + k.len();
    let j = tag[i..].find('"')? + i;
    Some(tag[i..j].to_owned())
}

fn inner<'a>(s: &'a str, open: &str, close: &str) -> Option<&'a str> {
    let i = s.find(open)?;
    let rest = &s[i..];
    let gt = rest.find('>')?;
    if rest.as_bytes()[gt - 1] == b'/' {
        return Some("");
    }
    let j = rest.find(close)?;
    Some(&rest[gt + 1..j])
}

fn sheet_rows(xml: &str) -> Vec<RowX> {
    let Some(data) = inner(xml, "<sheetData", "</sheetData>") else { return Vec::new() };
    let mut out = Vec::new();
    let mut rest = data;
    while let Some(i) = rest.find("<row") {
        rest = &rest[i..];
        let gt = rest.find('>').unwrap();
        let tag = &rest[..=gt];
        let self_closing = tag.ends_with("/>");
        let body = if self_closing { "" } else { &rest[gt + 1..rest.find("</row>").unwrap()] };
        let mut attrs = Vec::new();
        for n in ["customHeight", "hidden", "s", "customFormat"] {
            if let Some(v) = attr(tag, n) {
                attrs.push((n.to_owned(), v));
            }
        }
        if attr(tag, "ht").is_some() {
            // Excel snaps a typed height to pixels (20 -> 20.100000000000001): presence only
            attrs.push(("ht".to_owned(), String::new()));
        }
        let mut cells = Vec::new();
        let mut b = body;
        while let Some(k) = b.find("<c ") {
            b = &b[k..];
            let cgt = b.find('>').unwrap();
            let ctag = &b[..=cgt];
            let (cbody, next) = if ctag.ends_with("/>") {
                ("", cgt + 1)
            } else {
                let e = b.find("</c>").unwrap();
                (&b[cgt + 1..e], e + 4)
            };
            let f = inner(cbody, "<f", "</f>").unwrap_or_default().to_owned();
            let v = inner(cbody, "<v", "</v>").unwrap_or_default().to_owned();
            cells.push((attr(ctag, "r").unwrap_or_default(), attr(ctag, "s").unwrap_or_default(), f, v));
            b = &b[next..];
        }
        out.push(RowX { r: attr(tag, "r").unwrap_or_default(), attrs, cells });
        rest = &rest[if self_closing { gt + 1 } else { rest.find("</row>").unwrap() + 6 }..];
    }
    out
}

fn excel_saved(id: &str) -> Vec<RowX> {
    sheet_rows(&std::fs::read_to_string(oracle().join("saved").join(format!("{id}.sheet1.xml"))).unwrap())
}

fn our_saved(s: &mut Session) -> Vec<RowX> {
    // every sheet rewritten (Excel rewrites the whole package)
    s.dirty_sheets.insert(0);
    let bytes = s.save().unwrap();
    let pkg = uo_opc::Package::open(&bytes, &uo_opc::Limits::DEFAULT, &uo_opc::package::OpenOptions::default()).unwrap();
    let part = pkg.part("xl/worksheets/sheet1.xml").unwrap().unwrap().to_vec();
    sheet_rows(&String::from_utf8_lossy(&part))
}

/// Excel's cells as `(ref, formula, value)` (the used range after the open, Excel's repair applied).
fn excel_cells(o: &J) -> BTreeMap<String, (String, Option<f64>)> {
    o.get("before")
        .and_then(|b| b.get("cells"))
        .map(J::list)
        .unwrap_or_default()
        .into_iter()
        .map(|c| {
            (
                c.get("a").and_then(J::str).unwrap_or("").to_owned(),
                (c.get("f").and_then(J::str).unwrap_or("").to_owned(), c.get("v").and_then(J::num)),
            )
        })
        .collect()
}

// ---------------------------------------------------------------- SH1, SH7: where cells land

#[test]
fn sh1_sh7_positions_follow_excel() {
    let files = results("files");
    let mut checked = 0;
    for o in files.iter().filter(|o| o.get("id").and_then(J::str).is_some_and(|i| i.starts_with("sh1-") || i.starts_with("sh7-"))) {
        let id = o.get("id").and_then(J::str).unwrap();
        let want = excel_cells(o);
        let mut s = session(id, SheetRules::default());
        // every position Excel shows: the same value (constants and the formulas' results after the open recalc)
        for (r, (f, v)) in &want {
            assert!(exists(&s, r), "{id}: {r} missing (Excel has {f})");
            assert_eq!(value_of(&s, r), *v, "{id}: value of {r} (Excel: formula {f})");
        }
        // and nothing else: the used cells are exactly Excel's
        let mut ours = Vec::new();
        s.book.store.each(uo_calc::Area { sheet: SheetIx(0), r1: 0, c1: 0, r2: uo_calc::MAX_ROW, c2: uo_calc::MAX_COL }, |r, c, _| {
            ours.push((r, c));
        });
        assert_eq!(ours.len(), want.len(), "{id}: cell count");
        // Excel repaired exactly the files it opened only after the repair prompt
        let repaired = o.get("repaired") == Some(&J::Bool(true));
        assert_eq!(s.book.repaired_elements > 0, repaired, "{id}: repaired elements {}", s.book.repaired_elements);
        // the saved worksheet: Excel's rows, row attributes and cells (refs, formulas, values)
        // (formula values were compared above: the save writes no `<v>` for a result that stayed at the initial 0, where Excel
        // writes `<v>0</v>` — a TS rule outside these questions, recorded)
        let strip = |rows: Vec<RowX>| -> Vec<RowX> {
            rows.into_iter()
                .map(|mut r| {
                    for c in &mut r.cells {
                        if !c.2.is_empty() {
                            c.3.clear();
                        }
                    }
                    r
                })
                .collect()
        };
        let ex = strip(excel_saved(id));
        let us = strip(our_saved(&mut s));
        assert_eq!(us, ex, "{id}: saved sheetData");
        checked += 1;
    }
    assert_eq!(checked, 25, "SH1/SH7 cases");
}

#[test]
fn sh1_sh7_ts_rules_keep_the_frozen_positions() {
    // a `<c r="B5">` in `<row r="3">`: the TS rules keep it at B3 (element), Excel drops it
    let s = session("sh1-other-row", SheetRules::ts_strict());
    assert_eq!(value_of(&s, "B3"), Some(7.0));
    assert_eq!(s.book.repaired_elements, 0);
    let s = session("sh1-other-row", SheetRules::default());
    assert!(!exists(&s, "B3") && !exists(&s, "B5"));
    // out-of-order cells and a repeated row: kept in file order (the save replays it) under the TS rules
    let book = Book::open_with_rules(&input("sh1-cells-out-of-order"), ReadLimits::default(), SheetRules::ts_strict()).unwrap();
    assert!(book.store.sheet(SheetIx(0)).is_some_and(|sh| sh.file_order.is_some()));
    assert!(book.store.get(SheetIx(0), 2, 0).is_some(), "A3 kept");
    let book = Book::open(&input("sh7-dup-row-adjacent"), ReadLimits::default()).unwrap();
    assert!(book.store.sheet(SheetIx(0)).is_some_and(|sh| sh.file_order.is_none()), "Excel: canonical");
    book.store.check_invariants().unwrap();
}

// ---------------------------------------------------------------- SH8: rows emptied by a clear

fn clear_ops(s: &mut Session, ops: &[J]) {
    for op in ops {
        let op = op.str().unwrap();
        let (k, r) = op.split_once(':').unwrap();
        s.select_range(r).unwrap();
        s.clear(if k == "clear" { ClearKind::Contents } else { ClearKind::All });
    }
}

#[test]
fn sh8_saved_rows_follow_excel() {
    let cases = parse_json(&std::fs::read_to_string(oracle().join("cases.json")).unwrap());
    let mut checked = 0;
    for c in cases.list().into_iter().flat_map(J::list) {
        if c.get("q").and_then(J::str) != Some("SH8") {
            continue;
        }
        let id = c.get("id").and_then(J::str).unwrap();
        let ops = c.get("ops").map(J::list).unwrap_or_default().into_iter().cloned().collect::<Vec<_>>();
        let mut s = session(id, SheetRules::default());
        clear_ops(&mut s, &ops);
        assert_eq!(our_saved(&mut s), excel_saved(id), "{id}: saved sheetData");
        checked += 1;
    }
    assert_eq!(checked, 3);
    // the TS rules: the cleared A9 of the styled row 9 leaves the model (it would take the row's style on reopen)
    let mut s = session("sh8-base", SheetRules::ts_strict());
    s.select_range("A9").unwrap();
    s.clear(ClearKind::Contents);
    assert!(!exists(&s, "A9"));
    let mut s = session("sh8-base", SheetRules::default());
    s.select_range("A9").unwrap();
    s.clear(ClearKind::Contents);
    assert!(exists(&s, "A9"));
    assert_eq!(s.book.store.style_at(SheetIx(0), 8, 0), 0.0);
    // undo brings the value back (the kept cell re-enters it)
    assert!(s.undo());
    assert_eq!(value_of(&s, "A9"), Some(1.0));
}

// ---------------------------------------------------------------- SH2: case-insensitive find/replace

#[test]
fn sh2_replace_follows_excel_case_table() {
    let t = parse_json(&std::fs::read_to_string(oracle().join("sh2.json")).unwrap());
    let texts: Vec<String> = t.get("texts").unwrap().list().into_iter().map(|x| x.str().unwrap().to_owned()).collect();
    let mut s = Session::new_blank(SessionOpts::default(), RandomSource::seeded(1)).unwrap();
    for (i, tx) in texts.iter().enumerate() {
        let r = s.set_cell_value(1, u32::try_from(i + 1).unwrap(), &u16s(tx));
        assert!(r.ok(), "{tx}");
    }
    let mut runs = 0;
    for o in results("sh2").iter().filter(|o| o.get("q").is_some()) {
        let q = o.get("q").and_then(J::str).unwrap();
        let whole = o.get("look").and_then(J::str) == Some("whole");
        let mut want: BTreeMap<usize, String> = BTreeMap::new();
        for h in o.get("hits").map(J::list).unwrap_or_default() {
            let i = h.get("i").and_then(J::num).unwrap();
            want.insert(uo_jsnum::conv::to_uint32(i) as usize, h.get("now").and_then(J::str).unwrap().to_owned());
        }
        let opts = FindOptions { whole_cell: whole, ..FindOptions::default() };
        let n = s.replace_all(&u16s(q), &u16s("{}"), opts);
        let mut got = BTreeMap::new();
        for (i, tx) in texts.iter().enumerate() {
            let now = String::from_utf16_lossy(&s.bar_text(0, 1, u32::try_from(i + 1).unwrap()).edit);
            if &now != tx {
                got.insert(i, now);
            }
        }
        assert_eq!(got, want, "query {q:?} ({})", if whole { "whole" } else { "part" });
        assert_eq!(n, want.len());
        if n > 0 {
            assert!(s.undo());
        }
        runs += 1;
    }
    assert_eq!(runs, 78);
    // the TS rules: the root lower case maps İ to i̇, so "i̇" (with the dot) finds "İstanbul"; Excel does not
    let opts = FindOptions::default();
    let ts = SessionOpts { rules: SheetRules::ts_strict(), ..SessionOpts::default() };
    let mut s = Session::new_blank(ts, RandomSource::seeded(1)).unwrap();
    assert!(s.set_cell_value(1, 1, &u16s("\u{130}stanbul")).ok());
    assert!(s.find(&u16s("i\u{307}"), opts).is_some());
    let mut s = Session::new_blank(SessionOpts::default(), RandomSource::seeded(1)).unwrap();
    assert!(s.set_cell_value(1, 1, &u16s("\u{130}stanbul")).ok());
    assert!(s.find(&u16s("i\u{307}"), opts).is_none());
}

#[test]
fn sh2_every_measured_pair() {
    // the 3,088 ordered pairs of the Excel run: one cell holds the text, Replace All looks for the query
    let p = parse_json(&std::fs::read_to_string(oracle().join("sh2-pairs.json")).unwrap());
    let pairs = p.get("pairs").unwrap().list();
    let run = results("sh2pairs");
    let res = run.iter().find(|o| o.get("matched").is_some()).unwrap();
    let matched: std::collections::BTreeSet<usize> =
        res.get("matched").unwrap().list().into_iter().map(|x| uo_jsnum::conv::to_uint32(x.num().unwrap()) as usize).collect();
    let mut s = Session::new_blank(SessionOpts::default(), RandomSource::seeded(1)).unwrap();
    let cp = |x: &J| -> String { char::from_u32(uo_jsnum::conv::to_uint32(x.num().unwrap())).unwrap().to_string() };
    let mut agree = 0;
    for (i, pair) in pairs.iter().enumerate() {
        let pair = pair.list();
        let (q, text) = (cp(pair[0]), cp(pair[1]));
        assert!(s.set_cell_value(1, 1, &u16s(&text)).ok());
        let hit = s.replace_all(&u16s(&q), &u16s("{}"), FindOptions::default()) > 0;
        assert_eq!(
            hit,
            matched.contains(&i),
            "pair {i}: query U+{:04X} text U+{:04X}",
            u32::from(q.chars().next().unwrap()),
            u32::from(text.chars().next().unwrap())
        );
        agree += 1;
    }
    assert_eq!(agree, 3088);
}

// ---------------------------------------------------------------- multi-cell writes: one calculation per operation

/// The counters of `mc-counters.xlsx` (the `multi` mode of tools/excel-m3.ps1): G1 `=G1+1+0*RAND()` (iterative, one
/// iteration, volatile) moves by one per calculation.
fn g1(s: &Session) -> f64 {
    value_of(s, "G1").unwrap()
}

fn tsv(rows: &[&str]) -> Vec<u16> {
    u16s(&rows.iter().map(|r| format!("{r}\r\n")).collect::<String>())
}

/// The steps of the Excel run, on the session (Range.Replace on C1:C10 is the session's sheet-wide Replace All, so the
/// clear of E1:E10 comes first; every step is still one operation). Returns G1's moves per step.
fn counter_steps(s: &mut Session) -> Vec<(&'static str, f64)> {
    let mut out = Vec::new();
    let mut last = g1(s);
    let mut step = |s: &mut Session, name: &'static str, f: &dyn Fn(&mut Session)| {
        f(s);
        let now = g1(s);
        out.push((name, now - last));
        last = now;
    };
    step(s, "single write C1", &|s| {
        s.set_cell_value(3, 1, &u16s("5"));
    });
    step(s, "paste 10 values C1:C10", &|s| {
        s.select_range("C1").unwrap();
        s.paste(Some(&tsv(&["5"; 10])), false);
    });
    step(s, "copy C1:C10 -> D1:D10", &|s| {
        s.select_range("C1:C10").unwrap();
        let _ = s.copy(false);
        s.select_range("D1").unwrap();
        s.paste(None, false);
    });
    step(s, "formula E1", &|s| {
        s.set_cell_value(5, 1, &u16s("=C1*2"));
    });
    step(s, "Fill Down E1:E10", &|s| {
        s.select_range("E1:E10").unwrap();
        s.fill(true);
    });
    step(s, "Clear Contents D1:D10", &|s| {
        s.select_range("D1:D10").unwrap();
        s.clear(ClearKind::Contents);
    });
    step(s, "Clear All E1:E10", &|s| {
        s.select_range("E1:E10").unwrap();
        s.clear(ClearKind::All);
    });
    step(s, "Replace All 5 -> 6", &|s| {
        let _ = s.replace_all(&u16s("5"), &u16s("6"), FindOptions::default());
    });
    step(s, "undo Replace All", &|s| {
        s.undo();
    });
    out
}

#[test]
fn multi_cell_writes_calculate_once_per_operation() {
    // Excel (results/multi.jsonl): every operation, one cell or many, moves the counters by exactly 1
    let excel = results("multi");
    let steps: Vec<f64> = excel.iter().filter_map(|o| o.get("G1").and_then(J::num)).collect();
    assert!(steps.windows(2).all(|w| w[1] - w[0] == 1.0), "Excel moved G1 by one per operation: {steps:?}");
    let mut s = session("mc-counters", SheetRules::default());
    for (name, d) in counter_steps(&mut s) {
        assert_eq!(d, 1.0, "Excel rules, {name}");
    }
    // the TS rules calculate after every cell: the counter moves once per written cell
    let mut s = session("mc-counters", SheetRules::ts_strict());
    let got = counter_steps(&mut s);
    let want = [1.0, 10.0, 10.0, 1.0, 9.0, 10.0, 10.0, 10.0, 10.0];
    assert_eq!(got.iter().map(|x| x.1).collect::<Vec<_>>(), want, "TS rules: {got:?}");
}

#[test]
fn multi_cell_values_equal_without_volatiles() {
    // without volatile or iterative formulas one calculation per operation gives the TS values: a chain filled down,
    // a pasted block read by sums, Replace All over formulas (`~*2` under Excel's wildcards: the literal `*2`)
    let ops = |s: &mut Session, star2: &str| {
        s.set_cell_value(1, 1, &u16s("1"));
        s.set_cell_value(2, 1, &u16s("=A1*2"));
        s.select_range("A2:A30").unwrap();
        s.paste(Some(&tsv(&["=A1+1"; 29])), false);
        s.select_range("B1:B30").unwrap();
        s.fill(true);
        s.set_cell_value(3, 1, &u16s("=SUM(A1:B30)"));
        let _ = s.replace_all(&u16s(star2), &u16s("*3"), FindOptions::default());
        s.select_range("A5:A9").unwrap();
        s.clear(ClearKind::Contents);
        s.undo();
        s.undo();
        s.redo();
    };
    let mut a = Session::new_blank(SessionOpts::default(), RandomSource::seeded(3)).unwrap();
    let ts = SessionOpts { rules: SheetRules::ts_strict(), ..SessionOpts::default() };
    let mut b = Session::new_blank(ts, RandomSource::seeded(3)).unwrap();
    ops(&mut a, "~*2");
    ops(&mut b, "*2");
    for r in 1..=30 {
        for c in ["A", "B", "C"] {
            let at = format!("{c}{r}");
            assert_eq!(value_of(&a, &at).map(f64::to_bits), value_of(&b, &at).map(f64::to_bits), "{at}");
        }
    }
    assert_eq!(a.save().unwrap(), b.save().unwrap());
}

// ---------------------------------------------------------------- the hostile generated workbooks under the Excel rules

#[test]
fn x1_workbooks_open_canonical_and_round_trip() {
    // the 30 x1 workbooks (rows/cells out of order, duplicates, `<c r>` on another row, cells without `r`): under the
    // Excel rules no sheet keeps a file order, the store's invariants hold, and a save reopens with the same cells
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests").join("captures").join("workbooks").join("x1");
    let mut names: Vec<_> = std::fs::read_dir(&dir).unwrap().filter_map(|e| e.ok().map(|e| e.path())).collect();
    names.sort();
    let (mut repaired_books, mut books) = (0, 0);
    for p in names.iter().filter(|p| p.extension().is_some_and(|x| x == "xlsx")) {
        let bytes = std::fs::read(p).unwrap();
        let opts = SessionOpts::default();
        let mut s = Session::open(&bytes, opts.clone(), RandomSource::seeded(5)).unwrap();
        for (i, sh) in s.book.store.sheets.iter().enumerate() {
            assert!(sh.file_order.is_none(), "{}: sheet {i} kept a file order", p.display());
        }
        s.book.store.check_invariants().unwrap();
        if s.book.repaired_elements > 0 {
            repaired_books += 1;
        }
        let count = s.book.store.cell_count();
        for i in 0..s.views.len() {
            s.dirty_sheets.insert(i);
        }
        let saved = s.save().unwrap();
        let again = Session::open(&saved, opts, RandomSource::seeded(5)).unwrap();
        assert_eq!(again.book.repaired_elements, 0, "{}: the saved file needs no repair", p.display());
        assert_eq!(again.book.store.cell_count(), count, "{}", p.display());
        books += 1;
    }
    assert_eq!(books, 30);
    assert!(repaired_books > 0, "the x1 group has hostile orders");
}

// ---------------------------------------------------------------- typed dates with the host's date separator

#[test]
fn typed_dates_take_the_host_date_separator() {
    // a de-DE host (the .NET facade's `HostFormat`): day-month-year, date separator "."
    let mut values = uo_calc::locale::ValueLocale::pt_br();
    values.id = "de-DE".into();
    values.date_sep = uo_calc::strings::JsString::from_str_js(".");
    let host = uo_xlsx::session::HostFormat { values, format: uo_numfmt::pt_br().clone(), list: None };
    let cases: [(&str, Option<f64>); 5] = [
        ("15.01.2025", Some(45672.0)),
        ("15.01.2025 12:00", Some(45672.5)),
        ("15.1.25", Some(45672.0)),
        ("15/01/2025", Some(45672.0)),
        ("15.13.2025", None),
    ];
    for (rules, excel) in [(SheetRules::default(), true), (SheetRules::ts_strict(), false)] {
        let opts = SessionOpts { host_format: Some(host.clone()), rules, ..SessionOpts::default() };
        let mut s = Session::new_blank(opts, RandomSource::seeded(1)).unwrap();
        for (i, (text, want)) in cases.iter().enumerate() {
            let row = u32::try_from(i + 1).unwrap();
            assert!(s.set_cell_value(1, row, &u16s(text)).ok(), "{text}");
            let got = value_of(&s, &format!("A{row}"));
            // the TS rules keep "." dates as text; "/" is a date under both
            let want = if excel || text.contains('/') { *want } else { None };
            assert_eq!(got, want, "{text} ({})", if excel { "Excel rules" } else { "TS rules" });
        }
    }
}

// ---------------------------------------------------------------- circular references (mode `cycles`)

/// One `cycles` scenario of tools/excel-m3.ps1: the empty book with its iteration settings, the formulas entered one by
/// one, the cells observed, the operations (pt-BR formulas: `RAND` = `ALEATÓRIO`).
struct Cy {
    book: &'static str,
    entries: Vec<(&'static str, &'static str)>,
    cells: Vec<&'static str>,
    ops: Vec<&'static str>,
}

fn cycle_scenario(name: &str) -> Cy {
    let ops = vec![
        "value|Z1|1",
        "value|Z1|1",
        "value|E1|6",
        "calc",
        "sheetcalc",
        "rangecalc|Z1",
        "rangecalc|A1",
        "full",
        "rebuild",
        "formula|Z2|=1+1",
        "clear|Z1",
        "value|Z1|2",
    ];
    let s1 = vec![
        ("E1", "5"),
        ("A1", "=A1+1"),
        ("C1", "=C1+1"),
        ("B1", "=A1*10"),
        ("D1", "=D1+1+0*ALEATÓRIO()"),
        ("F1", "=E1*2"),
        ("H1", "=H1*0+E1+H1/1000"),
        ("I1", "=J1+1"),
        ("J1", "=I1+1"),
    ];
    let c1 = vec!["A1", "B1", "C1", "D1", "F1", "H1", "I1", "J1"];
    let s3 = vec![("A1", "=B1/2+1"), ("B1", "=A1"), ("C1", "=A1*3")];
    let ops3 = vec!["value|Z1|1", "calc", "value|Z1|2", "full", "value|Z1|3"];
    let s5 = vec![("B2", "=B2+1"), ("A1", "=B2*10"), ("C3", "=B2*10"), ("A5", "=A1+1"), ("A4", "=C3+1")];
    let c5 = vec!["A1", "B2", "C3", "A4", "A5"];
    let ops5 = vec!["value|Z1|1", "value|Z1|2", "calc", "full"];
    match name {
        "iter1" => Cy { book: "cy-iter1", entries: s1, cells: c1, ops },
        "iter5" => Cy { book: "cy-iter5", entries: s1, cells: c1, ops },
        "converge100" => Cy { book: "cy-iter100", entries: s3, cells: vec!["A1", "B1", "C1"], ops: ops3 },
        "converge1" => Cy { book: "cy-iter1", entries: s3, cells: vec!["A1", "B1", "C1"], ops: ops3 },
        "lag1" => Cy { book: "cy-iter1", entries: s5, cells: c5, ops: ops5 },
        "lag5" => Cy { book: "cy-iter5", entries: s5, cells: c5, ops: ops5 },
        "noiter" => Cy {
            book: "cy-noiter",
            entries: vec![("C2", "5"), ("A1", "=A1+1"), ("A2", "=B2+1"), ("B2", "=A2+C2"), ("D1", "=A1+A2+100")],
            cells: vec!["A1", "A2", "B2", "C2", "D1"],
            // the session cannot switch the iteration on (`calcPr` is the file's): the steps before Excel's `iterate|1`
            ops: vec!["value|Z1|1", "calc", "full", "value|C2|6", "value|Z1|2"],
        },
        _ => Cy {
            book: "cy-noiter",
            entries: vec![
                ("E1", "=A2*2"),
                ("A2", "5"),
                ("A2", "=B2+1"),
                ("B2", "=A2+1"),
                ("F1", "7"),
                ("G1", "=F1*2"),
                ("H1", "=E1+F1"),
                ("I1", "=B2*3"),
                ("J1", "=I1+F1"),
            ],
            cells: vec!["A2", "B2", "E1", "F1", "G1", "H1", "I1", "J1"],
            ops: vec!["value|F1|8", "calc", "full", "value|B2|3", "value|F1|9", "formula|B2|=A2+1", "value|F1|10", "full"],
        },
    }
}

type Steps = Vec<(String, Vec<Option<f64>>)>;

/// Replays one scenario on the session; per step the values of the observed cells (`None` = empty).
fn cycle_replay(name: &str, rules: SheetRules) -> Steps {
    let cy = cycle_scenario(name);
    let mut s = session(cy.book, rules);
    let mut out = Vec::new();
    let snap = |s: &Session, step: String, out: &mut Steps| out.push((step, cy.cells.iter().map(|c| value_of(s, c)).collect()));
    for (r, f) in &cy.entries {
        let (c, row) = a1(r);
        assert!(s.set_cell_value(c, row, &u16s(f)).ok(), "{name}: {r} {f}");
        snap(&s, format!("enter {r} {f}"), &mut out);
    }
    for op in &cy.ops {
        let p: Vec<&str> = op.split('|').collect();
        match p[0] {
            "value" | "formula" => {
                let (c, row) = a1(p[1]);
                assert!(s.set_cell_value(c, row, &u16s(p[2])).ok());
            }
            "clear" => {
                s.select_range(p[1]).unwrap();
                s.clear(ClearKind::Contents);
            }
            // F9 (Calculate), the sheet's and a range's Calculate, Ctrl+Alt+F9 and the rebuild: the session's one recalculation
            _ => s.recalculate(),
        }
        snap(&s, (*op).to_owned(), &mut out);
    }
    out
}

fn excel_cycle_steps(name: &str) -> Steps {
    let cy = cycle_scenario(name);
    results("cycles")
        .iter()
        .filter(|o| o.get("scenario").and_then(J::str) == Some(name))
        .map(|o| {
            let vals = cy.cells.iter().map(|c| o.get(c).and_then(J::str).map(uo_jsnum::parse::to_number)).collect();
            (o.get("step").and_then(J::str).unwrap().replace("RAND()", "ALEATÓRIO()"), vals)
        })
        .collect()
}

#[test]
fn cycles_recalculate_on_every_calculation_as_excel() {
    let mut steps = 0;
    for name in ["iter1", "iter5", "converge100", "converge1", "lag1", "lag5", "noiter", "noiter2"] {
        let want = excel_cycle_steps(name);
        let got = cycle_replay(name, SheetRules::default());
        assert!(got.len() <= want.len() && got.len() >= 8, "{name}: {} steps of {}", got.len(), want.len());
        for (g, w) in got.iter().zip(&want) {
            assert_eq!(g.0, w.0, "{name}: step order");
            assert_eq!(g.1, w.1, "{name}, {}: the values of {:?}", g.0, cycle_scenario(name).cells);
            steps += 1;
        }
    }
    assert_eq!(steps, 21 + 21 + 8 + 8 + 9 + 9 + 10 + 17);
}

/// Iteration off, the formulas of the FILE (asked in Excel, on opening and after `CalculateFull`, the same with a new, an old
/// and no `calcId`): a circular one and one that reads it keep the value of the file, and have an empty text without one.
#[test]
fn circular_formulas_of_the_file_keep_its_values_as_excel() {
    use uo_opc::package::{OpenOptions, SaveOptions};
    let mut pkg = uo_opc::Package::open(&input("cy-noiter"), &uo_opc::Limits::DEFAULT, &OpenOptions::default()).unwrap();
    pkg.set_part_text(
        "xl/worksheets/sheet1.xml",
        "<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetData><row r=\"1\"><c r=\"A1\"><f>A1+1</f></c>\
         <c r=\"B1\"><f>A1+1</f></c><c r=\"C1\"><f>C1+1</f><v>5</v></c><c r=\"D1\" t=\"str\"><f>D1+1</f><v></v></c>\
         <c r=\"E1\"><f>C1+1</f><v>9</v></c></row></sheetData></worksheet>",
    );
    let bytes = pkg.save(&SaveOptions::default()).unwrap();
    let mut s = Session::open(&bytes, SessionOpts::default(), RandomSource::seeded(7)).unwrap();
    for calculation in ["opened", "calculated"] {
        let shown = [1, 2, 3, 4, 5].map(|c| String::from_utf16(&s.display_text_at(c, 1)).unwrap());
        assert_eq!(shown, ["", "", "5", "", "9"], "{calculation}");
        s.recalculate();
    }
    // one that is entered shows 0
    assert!(s.set_cell_value(7, 1, &u16s("=G1+1")).ok());
    assert_eq!(value_of(&s, "G1"), Some(0.0));
}

#[test]
fn cycles_ts_rules_recalculate_only_what_changed() {
    // the TS: a cycle nothing touched keeps its value (A1 `=A1+1` stays at 1 while Excel counts the entries)
    let got = cycle_replay("iter1", SheetRules::ts_strict());
    let want = excel_cycle_steps("iter1");
    assert_eq!(got[2].1[0], Some(1.0), "TS: A1 after entering C1");
    assert_eq!(want[2].1[0], Some(2.0), "Excel: A1 after entering C1");
    // the TS: a dependent of a cycle with iteration off is calculated (D1 = A1 + A2 + 100); Excel leaves it at 0
    let got = cycle_replay("noiter", SheetRules::ts_strict());
    assert_eq!(got[4].1[4], Some(101.0));
    assert_eq!(excel_cycle_steps("noiter")[4].1[4], Some(0.0));
}

// ---------------------------------------------------------------- Find/Replace wildcards (modes `wild`, `wildx`)

fn wild_json() -> J {
    parse_json(&std::fs::read_to_string(oracle().join("wild.json")).unwrap())
}

fn strs(j: &J) -> Vec<String> {
    j.list().into_iter().map(|x| x.str().unwrap().to_owned()).collect()
}

/// A blank session with `texts` in A1:A<n> (as text).
fn texts_session(texts: &[String], rules: SheetRules) -> Session {
    let mut s = Session::new_blank(SessionOpts { rules, ..SessionOpts::default() }, RandomSource::seeded(1)).unwrap();
    for (i, tx) in texts.iter().enumerate() {
        let units: Vec<u16> = tx.encode_utf16().collect();
        assert!(s.set_cell_value(1, u32::try_from(i + 1).unwrap(), &units).ok(), "{tx:?}");
    }
    s
}

fn col_a(s: &mut Session, n: usize) -> Vec<Vec<u16>> {
    (0..n).map(|i| s.bar_text(0, 1, u32::try_from(i + 1).unwrap()).edit).collect()
}

/// The Replace runs of a `wild`/`wildx` results file against the session's Replace All (one undo per run).
fn replace_runs(mode: &str, texts: &[String]) -> usize {
    let mut s = texts_session(texts, SheetRules::default());
    let base = col_a(&mut s, texts.len());
    // the texts as the session stores them (a lone surrogate included)
    for (i, tx) in texts.iter().enumerate() {
        assert_eq!(String::from_utf16_lossy(&base[i]), *tx, "stored {i}");
    }
    let mut runs = 0;
    for o in results(mode).iter().filter(|o| o.get("kind").and_then(J::str) == Some("replace")) {
        let q = o.get("q").and_then(J::str).unwrap();
        let whole = o.get("look").and_then(J::str) == Some("whole");
        let case = o.get("case") == Some(&J::Bool(true));
        let mut want: BTreeMap<usize, String> = BTreeMap::new();
        for h in o.get("hits").map(J::list).unwrap_or_default() {
            want.insert(
                uo_jsnum::conv::to_uint32(h.get("i").and_then(J::num).unwrap()) as usize,
                h.get("now").and_then(J::str).unwrap().to_owned(),
            );
        }
        let opts = FindOptions { whole_cell: whole, match_case: case, ..FindOptions::default() };
        let n = s.replace_all(&u16s(q), &u16s("{}"), opts);
        let now = col_a(&mut s, texts.len());
        let got: BTreeMap<usize, String> =
            now.iter().enumerate().filter(|(i, t)| **t != base[*i]).map(|(i, t)| (i, String::from_utf16_lossy(t))).collect();
        assert_eq!(got, want, "query {q:?} ({}, case {case})", if whole { "whole" } else { "part" });
        assert_eq!(n, want.len());
        if n > 0 {
            assert!(s.undo());
        }
        runs += 1;
    }
    runs
}

#[test]
fn wildcards_replace_as_excel() {
    let w = wild_json();
    let texts = strs(w.get("texts").unwrap());
    // 56 queries × part/whole × match case off/on
    assert_eq!(replace_runs("wild", &texts), 224);
    let x = w.get("x").unwrap();
    assert_eq!(replace_runs("wildx", &strs(x.get("texts").unwrap())), 30);
}

#[test]
fn wildcards_find_as_excel() {
    let w = wild_json();
    let texts = strs(w.get("texts").unwrap());
    let mut s = texts_session(&texts, SheetRules::default());
    let mut runs = 0;
    for o in results("wild").iter().filter(|o| o.get("kind").and_then(J::str) == Some("find")) {
        let q = o.get("q").and_then(J::str).unwrap();
        let whole = o.get("look").and_then(J::str) == Some("whole");
        let mut want: Vec<usize> = o
            .get("found")
            .map(J::list)
            .unwrap_or_default()
            .into_iter()
            .map(|x| uo_jsnum::conv::to_uint32(x.num().unwrap()) as usize)
            .collect();
        want.sort_unstable();
        if q == "~" {
            // a pattern that reduces to nothing: Excel's Range.Find returns the After cell (A<n> here)
            assert_eq!(want, vec![texts.len() - 1]);
        }
        // every match, from the last cell (the After of the Excel run) until the search wraps
        let opts = FindOptions { whole_cell: whole, ..FindOptions::default() };
        let mut got = Vec::new();
        s.select_range(&format!("A{}", texts.len())).unwrap();
        while let Some((_, a)) = s.find(&u16s(q), opts) {
            let row = a1(&a).1 as usize - 1;
            if got.contains(&row) {
                break;
            }
            got.push(row);
        }
        got.sort_unstable();
        assert_eq!(got, want, "find {q:?} ({})", if whole { "whole" } else { "part" });
        runs += 1;
    }
    assert_eq!(runs, 112);
}

#[test]
fn wildcards_replacement_text_is_literal() {
    let w = wild_json();
    let texts = strs(w.get("texts").unwrap());
    let mut s = texts_session(&texts, SheetRules::default());
    let base = col_a(&mut s, texts.len());
    let mut runs = 0;
    for o in results("wild").iter().filter(|o| o.get("kind").and_then(J::str) == Some("repl")) {
        let (q, r) = (o.get("q").and_then(J::str).unwrap(), o.get("r").and_then(J::str).unwrap());
        let want: BTreeMap<usize, String> = o
            .get("hits")
            .map(J::list)
            .unwrap_or_default()
            .into_iter()
            .map(|h| {
                (
                    uo_jsnum::conv::to_uint32(h.get("i").and_then(J::num).unwrap()) as usize,
                    h.get("now").and_then(J::str).unwrap().to_owned(),
                )
            })
            .collect();
        let n = s.replace_all(&u16s(q), &u16s(r), FindOptions::default());
        let got: BTreeMap<usize, String> = col_a(&mut s, texts.len())
            .iter()
            .enumerate()
            .filter(|(i, t)| **t != base[*i])
            .map(|(i, t)| (i, String::from_utf16_lossy(t)))
            .collect();
        assert_eq!(got, want, "{q:?} -> {r:?}");
        if n > 0 {
            assert!(s.undo());
        }
        runs += 1;
    }
    assert_eq!(runs, 9);
}

/// The typed cells of the `wild` run's `vals` (what Excel's formula bar shows: the local formula, the date, the percent),
/// entered in a pt-BR session.
fn vals_session() -> Session {
    let mut s = Session::new_blank(SessionOpts::default(), RandomSource::seeded(1)).unwrap();
    let cells = ["1234,5", "15/01/2025", "=A1*2", "=\"abc\"&\"def\"", "50%", "VERDADEIRO", "=SOMA(A1;A3)", "12345", "1*5", "-7,25"];
    for (i, t) in cells.iter().enumerate() {
        assert!(s.set_cell_value(1, u32::try_from(i + 1).unwrap(), &u16s(t)).ok(), "{t}");
    }
    s
}

#[test]
fn wildcards_on_numbers_dates_and_formulas() {
    let res = results("wild");
    let mut s = vals_session();
    // Find in formulas searches the formula bar: the local formula, a date as a date, a percent as a percent
    let setup = res.iter().find(|o| o.get("kind").and_then(J::str) == Some("vals-setup")).unwrap();
    let bar: Vec<String> = (1..=10).map(|r| String::from_utf16_lossy(&s.bar_text(0, 1, r).edit)).collect();
    let fl: Vec<String> = setup.get("cells").unwrap().list().iter().map(|c| c.get("fl").and_then(J::str).unwrap().to_owned()).collect();
    for i in [0usize, 2, 3, 6, 7, 8, 9] {
        assert_eq!(bar[i], fl[i], "A{}", i + 1);
    }
    assert_eq!((bar[1].as_str(), bar[4].as_str(), bar[5].as_str()), ("15/01/2025", "50%", "VERDADEIRO"));
    // Find in values: the session searches the formatted value; Excel's run had mangled formats on A1/A2/A7 (the COM
    // NumberFormat is local) and A6 too narrow (`#########`): those four cells are left out of the values comparison
    let same_display = |a: &str| !matches!(a, "A1" | "A2" | "A6" | "A7");
    let mut runs = 0;
    for o in res.iter().filter(|o| o.get("kind").and_then(J::str) == Some("vals-find")) {
        let q = o.get("q").and_then(J::str).unwrap();
        let values = o.get("lookIn").and_then(J::str) == Some("values");
        let whole = o.get("look").and_then(J::str) == Some("whole");
        let mut want: Vec<String> = o.get("found").map(J::list).unwrap_or_default().iter().map(|x| x.str().unwrap().to_owned()).collect();
        let opts = FindOptions { whole_cell: whole, look_in_values: values, ..FindOptions::default() };
        let mut got = Vec::new();
        s.select_range("A10").unwrap();
        while let Some((_, a)) = s.find(&u16s(q), opts) {
            if got.contains(&a) {
                break;
            }
            got.push(a);
        }
        if values {
            want.retain(|a| same_display(a));
            got.retain(|a| same_display(a));
        }
        want.sort();
        got.sort();
        assert_eq!(got, want, "find {q:?} in {} ({})", if values { "values" } else { "formulas" }, if whole { "whole" } else { "part" });
        runs += 1;
    }
    assert_eq!(runs, 29 * 4);
    // Replace works on the formula bar text: what each cell holds afterwards
    let base: Vec<J> = setup.get("cells").unwrap().list().into_iter().cloned().collect();
    let mut reps = 0;
    for o in res.iter().filter(|o| o.get("kind").and_then(J::str) == Some("vals-replace")) {
        let (q, r) = (o.get("q").and_then(J::str).unwrap(), o.get("r").and_then(J::str).unwrap());
        let whole = o.get("look").and_then(J::str) == Some("whole");
        let mut want = base.clone();
        for c in o.get("changed").unwrap().list() {
            let a = c.get("a").and_then(J::str).unwrap();
            let i = a[1..].parse::<usize>().unwrap() - 1;
            want[i] = c.clone();
        }
        let mut s = vals_session();
        let _ = s.replace_all(&u16s(q), &u16s(r), FindOptions { whole_cell: whole, ..FindOptions::default() });
        for (i, w) in want.iter().enumerate() {
            let a = format!("A{}", i + 1);
            let wfl = w.get("fl").and_then(J::str).unwrap();
            let our_bar = String::from_utf16_lossy(&s.bar_text(0, 1, u32::try_from(i + 1).unwrap()).edit);
            let ctx = format!("{q:?} -> {r:?} ({}), {a}", if whole { "whole" } else { "part" });
            let formula = wfl.starts_with('=');
            if formula {
                assert_eq!(our_bar, wfl, "{ctx}: formula");
            }
            match w.get("v") {
                Some(J::Num(x)) => assert_eq!(value_of(&s, &a), Some(*x), "{ctx}: value"),
                Some(J::Str(t)) if !formula => assert_eq!(&our_bar, t, "{ctx}: text"),
                Some(J::Bool(true)) => assert_eq!(our_bar, "VERDADEIRO", "{ctx}"),
                _ => {}
            }
        }
        reps += 1;
    }
    assert_eq!(reps, 18);
}

#[test]
fn wildcards_ts_rules_match_literally() {
    let texts: Vec<String> = ["a*c", "abc", "a?c", "~"].iter().map(|s| (*s).to_owned()).collect();
    let mut s = texts_session(&texts, SheetRules::ts_strict());
    // the TS: `*` and `?` are characters
    assert_eq!(s.replace_all(&u16s("a*c"), &u16s("{}"), FindOptions::default()), 1);
    assert!(s.undo());
    assert_eq!(s.replace_all(&u16s("~"), &u16s("{}"), FindOptions::default()), 1);
    let mut s = texts_session(&texts, SheetRules::default());
    assert_eq!(s.replace_all(&u16s("a*c"), &u16s("{}"), FindOptions::default()), 3);
    assert!(s.undo());
    assert_eq!(s.replace_all(&u16s("~"), &u16s("{}"), FindOptions::default()), 0);
}

// ---------------------------------------------------------------- SH5 follow-up: what undo restores (mode `restore`)

/// One cell as the `restore` mode reads it: type (`n` `s` `b` `e` `empty`), value, formula (own or of its CSE
/// array), CSE area.
#[derive(Debug, PartialEq)]
struct Obs {
    ty: String,
    v: String,
    f: String,
    arr: String,
}

fn err_name(e: uo_calc::ErrorCode) -> &'static str {
    use uo_calc::ErrorCode as E;
    match e {
        E::Null => "#NULL!",
        E::Div0 => "#DIV/0!",
        E::Value => "#VALUE!",
        E::Ref => "#REF!",
        E::Name => "#NAME?",
        E::Num => "#NUM!",
        E::NA => "#N/A",
        _ => "#ERR",
    }
}

/// A number as its bits (Excel's `R` text and the session's value compare through the parsed double).
fn num_key(x: f64) -> String {
    format!("{:016x}", x.to_bits())
}

fn our_obs(s: &mut Session, r: &str) -> Obs {
    let (c, row) = a1(r);
    let (r0, c0) = (row - 1, c - 1);
    let ix = SheetIx(0);
    let eng = s.book.engine.as_ref();
    let rec = eng.and_then(|e| e.formula_info(ix, r0, c0).or_else(|| e.owner_info(ix, r0, c0).filter(|o| !o.dynamic)));
    let f = rec
        .and_then(|i| eng.and_then(|e| e.formula_text(&s.book.store, i.sheet, i.row, i.col)))
        .map_or(String::new(), |t| format!("={}", t.as_js().to_string_lossy()));
    let arr = rec.filter(|i| i.array && !i.dynamic).and_then(|i| i.area).map_or(String::new(), |a| {
        format!("{}{}:{}{}", uo_calc::a1::col_to_letters(a.c1), a.r1 + 1, uo_calc::a1::col_to_letters(a.c2), a.r2 + 1)
    });
    let from_engine = eng.and_then(|e| e.value(&s.book.store, ix, r0, c0));
    let v = match from_engine {
        Some(v) => v,
        None => match s.book.store.cell_value(ix, r0, c0) {
            Ok(v) => v,
            Err(uo_calc::store::NeedSst(i)) => {
                s.book.resolve_sst(i).unwrap();
                s.book.store.cell_value(ix, r0, c0).unwrap()
            }
        },
    };
    let (ty, v) = match v {
        Scalar::Empty => ("empty", String::new()),
        Scalar::Num(x) => ("n", num_key(x)),
        Scalar::Str(uo_calc::StrRef::Pooled(id)) => ("s", s.book.store.strings.get(id).to_string_lossy()),
        Scalar::Str(_) => ("s", "?".to_owned()),
        Scalar::Bool(b) => ("b", b.to_string()),
        Scalar::Err(e) => ("e", err_name(e).to_owned()),
    };
    Obs { ty: ty.to_owned(), v, f, arr }
}

/// Excel's observation; `formula`: the cell holds a formula (Excel's `Formula` of a text is the text).
fn excel_obs(o: &J, formula: bool) -> Obs {
    let ty = o.get("ty").and_then(J::str).unwrap_or("").to_owned();
    let v = match (ty.as_str(), o.get("v")) {
        ("n", Some(J::Str(x))) => num_key(uo_jsnum::parse::to_number(x)),
        ("n", Some(J::Num(x))) => num_key(*x),
        ("b", Some(J::Bool(b))) => b.to_string(),
        ("empty", _) => String::new(),
        (_, Some(J::Str(x))) => x.clone(),
        (_, x) => format!("{x:?}"),
    };
    // `Formula2` (the legacy formula with its `@`, as the engine prints it; equal to `Formula` for the others)
    let f = if formula { o.get("f2").and_then(J::str).unwrap_or("").to_owned() } else { String::new() };
    Obs { ty, v, f, arr: o.get("arr").and_then(J::str).unwrap_or("").to_owned() }
}

/// The cells of `undo-restore.json` holding formulas (kind `f`, `a`, and the CSE member `C6`).
fn restore_formulas() -> Vec<String> {
    let spec = parse_json(&std::fs::read_to_string(oracle().join("undo-restore.json")).unwrap());
    let mut out: Vec<String> = spec
        .get("cells")
        .unwrap()
        .list()
        .iter()
        .filter(|c| matches!(c.list()[1].str(), Some("f" | "a")))
        .map(|c| c.list()[0].str().unwrap().to_owned())
        .collect();
    out.push("C6".to_owned());
    out
}

/// Every step of `results/restore.jsonl` replayed on `in/undo-restore.xlsx`: the cells after the session's undo against
/// Excel's (the open's cells too). Returns the cells that differ, as `step cell: ours … excel …`.
fn restore_replay(rules: SheetRules) -> Vec<String> {
    let formulas = restore_formulas();
    let mut diffs = Vec::new();
    let mut single: Option<Session> = None;
    for o in results("restore") {
        let Some(step) = o.get("step").and_then(J::str) else { continue };
        let (op, at) = step.split_once(' ').unwrap_or((step, ""));
        let mut cmp = |s: &mut Session, cells: Vec<&J>| {
            for c in cells {
                let a = c.get("a").and_then(J::str).unwrap();
                let (ours, excel) = (our_obs(s, a), excel_obs(c, formulas.iter().any(|f| f == a)));
                if ours != excel {
                    diffs.push(format!("{step} {a}: ours {ours:?} excel {excel:?}"));
                }
            }
        };
        if op == "open" {
            let mut s = session("undo-restore", rules);
            cmp(&mut s, o.get("cells").unwrap().list());
            continue;
        }
        let range_step = o.get("cells").is_some();
        if range_step || single.is_none() {
            single = Some(session("undo-restore", rules));
        }
        let s = single.as_mut().unwrap();
        s.select_range(at).unwrap();
        match op {
            "ClearAll" => s.clear(ClearKind::All),
            "ClearContents" => s.clear(ClearKind::Contents),
            "FillDown" => s.fill(true),
            x => panic!("{x}"),
        }
        // the operation did what Excel's did (the probe Excel read before its undo: A1 of a range step, the cell)
        if let Some(mid) = o.get("afterOp") {
            let (a, probe) = if let J::Obj(_) = mid { ("A1", mid.get("A1").cloned()) } else { (at, Some(mid.clone())) };
            let want = match probe {
                Some(J::Str(x)) => num_key(uo_jsnum::parse::to_number(&x)),
                _ => String::new(),
            };
            assert_eq!(our_obs(s, a).v, want, "{step}: {a} after the operation");
        }
        assert!(s.undo(), "{step}: nothing to undo");
        let cells = if range_step {
            o.get("cells").unwrap().list()
        } else {
            vec![o.get("cell").unwrap(), o.get("C2").unwrap(), o.get("C6").unwrap()]
        };
        cmp(s, cells);
    }
    diffs
}

#[test]
fn undo_restores_the_stored_content_as_excel() {
    // Excel (results/restore.jsonl): every cell after the undo equals the open's, bit for bit
    let excel = results("restore");
    let open = excel.iter().find(|o| o.get("step").and_then(J::str) == Some("open")).unwrap();
    let key = |c: &J| format!("{:?}", excel_obs(c, true));
    let base: BTreeMap<String, String> =
        open.get("cells").unwrap().list().iter().map(|c| (c.get("a").and_then(J::str).unwrap().to_owned(), key(c))).collect();
    let mut steps = 0;
    for o in excel.iter().filter(|o| o.get("undo").is_some()) {
        assert_eq!(o.get("undo").and_then(J::str), Some("ok"));
        let cells = o.get("cells").map_or_else(|| vec![o.get("cell").unwrap(), o.get("C2").unwrap(), o.get("C6").unwrap()], J::list);
        for c in cells {
            assert_eq!(Some(&key(c)), base.get(c.get("a").and_then(J::str).unwrap()), "Excel {:?}", o.get("step"));
        }
        steps += 1;
    }
    assert_eq!(steps, 18);
    // the session under Excel's rules: the same cells after its undo
    let diffs = restore_replay(SheetRules::default());
    assert!(diffs.is_empty(), "{} cells differ from Excel:\n{}", diffs.len(), diffs.join("\n"));
}

#[test]
fn undo_ts_rules_reenter_the_bar_text() {
    // the frozen TS re-enters the bar text: what the entry rules make of it differs from what the cells held
    let diffs = restore_replay(SheetRules::ts_strict());
    let cells = |step: &str| -> Vec<String> {
        diffs.iter().filter_map(|d| d.strip_prefix(step)?.strip_prefix(' ')?.split(':').next().map(str::to_owned)).collect()
    };
    // Clear All: 17-digit numbers rounded to 15, date-times to the second, digit/date/formula/boolean/error/percent
    // texts typed as such, the legacy formula as `@` = SINGLE, and the formulas reading them (the controls come back)
    let want = "A1 A2 A3 A4 A5 A6 A8 A9 A10 A12 A13 A14 A15 A18 A20 A21 A22 A23 A24 A26 C1 C3 C8 C6";
    assert_eq!(cells("ClearAll A1:C30").join(" "), want);
    // Clear Contents keeps the Text format: the number 123 there comes back as the text "123"
    assert!(cells("ClearContents A1:C30").contains(&"A11".to_owned()));
    assert!(cells("ClearAll C1").contains(&"C1".to_owned()));
}

// ---------------------------------------------------------------- clearing whole arrays

/// One cell of `results/cleararrays.jsonl` or of the session: type, value, the formula of a CSE/plain formula cell, the
/// CSE area, whether the cell has a number format.
fn clear_obs_excel(o: &J) -> (String, String, String, String, bool) {
    let a = o.get("a").and_then(J::str).unwrap();
    let e = excel_obs(o, true);
    // the data table's `=TABELA(,M10)` (localized) and its whole-table `CurrentArray` are not compared; a dynamic
    // anchor's formula is (the members show it too in Excel, not in the engine's record)
    let dt = a.starts_with('O') && a != "O10";
    let f = if dt || (a.starts_with('K') && a != "K1") || !e.f.starts_with('=') { String::new() } else { e.f };
    let arr = if dt { String::new() } else { e.arr };
    (a.to_owned(), format!("{}:{}", e.ty, e.v), f.replace("SEQUENCE", "_xlfn.SEQUENCE"), arr, o.get("nf").and_then(J::str) != Some("Geral"))
}

fn clear_obs_ours(s: &mut Session, a: &str) -> (String, String, String, String, bool) {
    let o = our_obs(s, a);
    let (c, r) = a1(a);
    let dt = a.starts_with('O') && a != "O10";
    let f = if dt || (a.starts_with('K') && a != "K1") { String::new() } else { o.f };
    let styled = s.book.store.style_at(SheetIx(0), r - 1, c - 1) != 0.0;
    (a.to_owned(), format!("{}:{}", o.ty, o.v), f, if dt { String::new() } else { o.arr }, styled)
}

/// Every step of `results/cleararrays.jsonl` replayed on `in/clear-arrays.xlsx` under `rules`: the cells after the
/// clear, after its undo and after the redo against Excel's. Returns the differences as `step after|undo cell: ours … excel …`.
fn clear_arrays_replay(rules: SheetRules) -> Vec<String> {
    let mut diffs = Vec::new();
    for o in results("cleararrays") {
        let Some(step) = o.get("step").and_then(J::str) else { continue };
        let mut s = session("clear-arrays", rules);
        let cmp = |s: &mut Session, phase: &str, cells: &J| -> Vec<String> {
            let mut out = Vec::new();
            for c in cells.list() {
                let (want, a) = (clear_obs_excel(c), c.get("a").and_then(J::str).unwrap());
                let ours = clear_obs_ours(s, a);
                if ours != want {
                    out.push(format!("{step} {phase} {a}: ours {ours:?} excel {want:?}"));
                }
            }
            out
        };
        if step == "open" {
            diffs.extend(cmp(&mut s, "open", o.get("cells").unwrap()));
            continue;
        }
        assert_eq!(o.get("op").and_then(J::str), Some("ok"), "{step}");
        assert_eq!(o.get("undo").and_then(J::str), Some("ok"), "{step}");
        let (op, at) = step.split_once(' ').unwrap();
        s.select_range(at).unwrap();
        s.clear(match op {
            "ClearAll" => ClearKind::All,
            "ClearContents" => ClearKind::Contents,
            "ClearFormats" => ClearKind::Formats,
            x => panic!("{x}"),
        });
        diffs.extend(cmp(&mut s, "after", o.get("after").unwrap()));
        if !s.undo() {
            diffs.push(format!("{step}: nothing to undo"));
        }
        diffs.extend(cmp(&mut s, "undo", o.get("cells").unwrap()));
        // the redo gives the operation's result again (not measured in Excel: compared with its state after the clear)
        if s.redo() {
            diffs.extend(cmp(&mut s, "redo", o.get("after").unwrap()));
        }
    }
    diffs
}

#[test]
fn clearing_whole_arrays_as_excel() {
    // Excel (results/cleararrays.jsonl): a clear over a range holding a whole CSE array, dynamic spill or data table
    // clears it (the formulas reading it recalculate), and its undo restores everything
    let diffs = clear_arrays_replay(SheetRules::default());
    assert!(diffs.is_empty(), "{} cells differ from Excel:\n{}", diffs.len(), diffs.join("\n"));
}

#[test]
fn clearing_whole_arrays_ts_rules_keep_them() {
    // the frozen TS refuses every cell of a multi-cell CSE array, as an entry there: Clear All / Clear Contents over the
    // four ranges holding a CSE array keep it (and H1, which reads them); the rest equals Excel — a dynamic spill, the
    // data table (read without its formula: its results are constants to the engine), Clear Formats and every undo
    let diffs = clear_arrays_replay(SheetRules::ts_strict());
    let mut steps = BTreeSet::new();
    for d in &diffs {
        let cell = d.split(' ').nth(3).unwrap_or("");
        let kept = (d.contains(" after ") || d.contains(" redo ")) && matches!(cell, "C1:" | "C2:" | "E1:" | "E2:" | "E3:" | "H1:");
        assert!(kept || d.ends_with("nothing to undo"), "{d}");
        steps.insert(d.split(' ').take(2).collect::<Vec<_>>().join(" ").trim_end_matches(':').to_owned());
    }
    let want: BTreeSet<String> =
        ["C1:C2", "C1:D4", "C1:E3", "A1:G3"].iter().flat_map(|r| [format!("ClearAll {r}"), format!("ClearContents {r}")]).collect();
    assert_eq!(steps, want);
}

/// Fill Right over a part of an array: the entry is refused, and the digits of the source are not written either.
#[test]
fn fill_does_not_write_into_an_array() {
    // C1:C2 is an array
    let mut s = session("clear-arrays", SheetRules::default());
    let before = value_of(&s, "C2");
    assert!(before.is_some_and(|v| v != 7.0));
    assert!(s.set_cell_value(2, 2, &u16s("7")).ok());
    s.select_range("B2:C2").unwrap();
    s.fill(false);
    assert_eq!(value_of(&s, "C2"), before);
}
