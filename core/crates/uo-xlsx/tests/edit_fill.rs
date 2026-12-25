//! AutoFill, the fill handle (`session/autofill.rs`): copies, number and date series, month and weekday names, text
//! that counts, formulas shifted, Ctrl, dragging up or left, the double click and the refusals.
//!
//! Run: `cargo test -p uo-xlsx --features edit,facet --test edit_fill`
#![cfg(all(feature = "edit", feature = "facet"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_calc::{Clock, RandomSource};
use uo_xlsx::session::{FillRefusal, Rect, Session, SessionOpts};

fn blank(locale: &str) -> Session {
    let opts = SessionOpts { locale: locale.to_owned(), clock: Clock { now_serial: 45672.5 }, year: 2025.0, ..SessionOpts::default() };
    Session::new_blank(opts, RandomSource::seeded(7)).unwrap()
}

fn u(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

/// Types `v` at `a1` (`A1`).
fn put(s: &mut Session, a1: &str, v: &str) {
    s.select_range(a1).unwrap();
    let sel = s.selection();
    s.set_cell_value(sel.col, sel.row, &u(v));
}

/// The displayed text (the file's pt-BR display: dates as dd/mm/yyyy).
fn shown(s: &mut Session, col: u32, row: u32) -> String {
    String::from_utf16_lossy(&s.display_text_at(col, row))
}

fn bar(s: &mut Session, col: u32, row: u32) -> String {
    String::from_utf16_lossy(&s.bar_text(0, col, row).edit)
}

fn col(s: &mut Session, c: u32, rows: std::ops::RangeInclusive<u32>) -> Vec<String> {
    rows.map(|r| shown(s, c, r)).collect()
}

fn rect(c1: u32, r1: u32, c2: u32, r2: u32) -> Rect {
    Rect { c1, r1, c2, r2 }
}

#[test]
fn numbers_copy_alone_and_follow_their_step_together() {
    let mut s = blank("en-US");
    put(&mut s, "A1", "5");
    put(&mut s, "B1", "1");
    put(&mut s, "B2", "3");
    put(&mut s, "C1", "1");
    put(&mut s, "C2", "2");
    put(&mut s, "C3", "4");
    s.select_range("A1").unwrap();
    s.auto_fill(rect(1, 1, 1, 3), false).unwrap();
    assert_eq!(col(&mut s, 1, 1..=3), ["5", "5", "5"]);
    assert_eq!(s.selection().range, rect(1, 1, 1, 3));
    s.select_range("A1").unwrap();
    s.auto_fill(rect(1, 1, 1, 3), true).unwrap();
    assert_eq!(col(&mut s, 1, 1..=3), ["5", "6", "7"], "Ctrl counts a lone number");
    s.select_range("B1:B2").unwrap();
    s.auto_fill(rect(2, 1, 2, 5), false).unwrap();
    assert_eq!(col(&mut s, 2, 1..=5), ["1", "3", "5", "7", "9"]);
    s.select_range("B1:B2").unwrap();
    s.auto_fill(rect(2, 1, 2, 4), true).unwrap();
    assert_eq!(col(&mut s, 2, 1..=4), ["1", "3", "1", "3"], "Ctrl copies a series");
    // three numbers: the linear best fit, b = 1.5
    s.select_range("C1:C3").unwrap();
    s.auto_fill(rect(3, 1, 3, 4), false).unwrap();
    assert_eq!(bar(&mut s, 3, 4), "5.33333333333333");
    assert_eq!(s.undo_label(), Some("autoFill"));
    assert!(s.undo());
    assert_eq!(shown(&mut s, 3, 4), "");
    // the trend keeps every digit (stored, not typed): C4*3 is 16
    s.select_range("C1:C3").unwrap();
    s.auto_fill(rect(3, 1, 3, 4), false).unwrap();
    put(&mut s, "D4", "=C4*3=16");
    assert_eq!(shown(&mut s, 4, 4), "TRUE");
}

#[test]
fn dates_step_by_day_or_month() {
    let mut s = blank("en-US");
    put(&mut s, "A1", "1/31/2025");
    put(&mut s, "B1", "1/31/2025");
    put(&mut s, "B2", "2/28/2025");
    put(&mut s, "C1", "1/31/2025");
    put(&mut s, "C2", "3/31/2025");
    s.select_range("A1").unwrap();
    s.auto_fill(rect(1, 1, 1, 3), false).unwrap();
    assert_eq!(col(&mut s, 1, 1..=3), ["31/01/2025", "01/02/2025", "02/02/2025"]);
    // different days of the month: by days (28)
    s.select_range("B1:B2").unwrap();
    s.auto_fill(rect(2, 1, 2, 3), false).unwrap();
    assert_eq!(shown(&mut s, 2, 3), "28/03/2025");
    // the same day, two months apart: by months, the day capped at the month's end
    s.select_range("C1:C2").unwrap();
    s.auto_fill(rect(3, 1, 3, 5), false).unwrap();
    assert_eq!(col(&mut s, 3, 3..=5), ["31/05/2025", "31/07/2025", "30/09/2025"]);
}

#[test]
fn names_count_in_their_list_and_case() {
    let mut s = blank("pt-BR");
    put(&mut s, "A1", "Janeiro");
    put(&mut s, "B1", "SEG");
    put(&mut s, "C1", "jan");
    put(&mut s, "C2", "mar");
    put(&mut s, "D1", "Nov");
    s.select_range("A1:D1").unwrap();
    s.auto_fill(rect(1, 1, 4, 1), false).unwrap();
    s.select_range("A1").unwrap();
    s.auto_fill(rect(1, 1, 1, 3), false).unwrap();
    assert_eq!(col(&mut s, 1, 1..=3), ["Janeiro", "Fevereiro", "Março"]);
    s.select_range("B1").unwrap();
    s.auto_fill(rect(2, 1, 2, 3), false).unwrap();
    assert_eq!(col(&mut s, 2, 2..=3), ["TER", "QUA"]);
    s.select_range("C1:C2").unwrap();
    s.auto_fill(rect(3, 1, 3, 4), false).unwrap();
    assert_eq!(col(&mut s, 3, 3..=4), ["mai", "jul"]);
    // the year wraps
    s.select_range("D1").unwrap();
    s.auto_fill(rect(4, 1, 4, 3), false).unwrap();
    assert_eq!(col(&mut s, 4, 2..=3), ["Dez", "Jan"]);
}

#[test]
fn text_with_a_number_counts_and_plain_text_copies() {
    let mut s = blank("en-US");
    put(&mut s, "A1", "Item 9");
    put(&mut s, "B1", "Lote 007");
    put(&mut s, "C1", "abc");
    put(&mut s, "D1", "'1-1");
    s.select_range("A1:D1").unwrap();
    s.auto_fill(rect(1, 1, 4, 3), false).unwrap();
    assert_eq!(col(&mut s, 1, 2..=3), ["Item 10", "Item 11"]);
    assert_eq!(col(&mut s, 2, 2..=3), ["Lote 008", "Lote 009"]);
    assert_eq!(col(&mut s, 3, 2..=3), ["abc", "abc"]);
    // the count stays text, not a date
    assert_eq!(col(&mut s, 4, 2..=3), ["1-2", "1-3"]);
}

#[test]
fn a_text_formatted_target_takes_the_series_and_the_source_style() {
    let mut s = blank("en-US");
    s.select_range("A2:A3").unwrap();
    s.set_number_format(&uo_xlsx::session::NumFmtArg::Code("@".to_owned()));
    put(&mut s, "A1", "Item 1");
    put(&mut s, "B1", "Mon");
    put(&mut s, "C1", "4");
    put(&mut s, "C2", "6");
    s.select_range("C3").unwrap();
    s.set_number_format(&uo_xlsx::session::NumFmtArg::Code("@".to_owned()));
    s.select_range("A1:B1").unwrap();
    s.auto_fill(rect(1, 1, 2, 3), false).unwrap();
    assert_eq!(col(&mut s, 1, 2..=3), ["Item 2", "Item 3"]);
    assert_eq!(col(&mut s, 2, 2..=3), ["Tue", "Wed"]);
    // a number over a Text cell stays a number (the source's General style)
    s.select_range("C1:C2").unwrap();
    s.auto_fill(rect(3, 1, 3, 3), false).unwrap();
    put(&mut s, "D1", "=ISNUMBER(C3)");
    assert_eq!(shown(&mut s, 4, 1), "TRUE");
}

#[test]
fn formulas_shift_and_patterns_repeat() {
    let mut s = blank("en-US");
    put(&mut s, "A1", "10");
    put(&mut s, "A2", "20");
    put(&mut s, "B1", "=A1*2");
    put(&mut s, "C1", "1");
    put(&mut s, "C2", "2");
    put(&mut s, "C3", "x");
    s.select_range("B1").unwrap();
    s.auto_fill(rect(2, 1, 2, 2), false).unwrap();
    assert_eq!(bar(&mut s, 2, 2), "=A2*2");
    assert_eq!(shown(&mut s, 2, 2), "40");
    // a run and a copy repeat as a block: 1 2 x | 3 4 x
    s.select_range("C1:C3").unwrap();
    s.auto_fill(rect(3, 1, 3, 6), false).unwrap();
    assert_eq!(col(&mut s, 3, 4..=6), ["3", "4", "x"]);
}

#[test]
fn dragging_up_or_left_runs_backwards() {
    let mut s = blank("en-US");
    put(&mut s, "C3", "1");
    put(&mut s, "C4", "2");
    put(&mut s, "E1", "Mon");
    s.select_range("C3:C4").unwrap();
    s.auto_fill(rect(3, 1, 3, 4), false).unwrap();
    assert_eq!(col(&mut s, 3, 1..=2), ["-1", "0"]);
    s.select_range("E1").unwrap();
    s.auto_fill(rect(3, 1, 5, 1), false).unwrap();
    assert_eq!(shown(&mut s, 4, 1), "Sun");
    assert_eq!(shown(&mut s, 3, 1), "Sat");
}

#[test]
fn double_click_fills_beside_data() {
    let mut s = blank("en-US");
    for r in 1..=5 {
        put(&mut s, &format!("A{r}"), &r.to_string());
    }
    put(&mut s, "B1", "=A1+1");
    s.select_range("B1").unwrap();
    assert_eq!(s.auto_fill_down_target(), Some(rect(2, 1, 2, 5)));
    put(&mut s, "B4", "keep");
    s.select_range("B1").unwrap();
    assert_eq!(s.auto_fill_down_target(), Some(rect(2, 1, 2, 3)), "stops above a filled cell");
    s.select_range("A5").unwrap();
    assert_eq!(s.auto_fill_down_target(), None);
    // two columns: a filled cell under either one stops it
    put(&mut s, "C1", "x");
    put(&mut s, "C3", "keep");
    s.select_range("B1:C1").unwrap();
    assert_eq!(s.auto_fill_down_target(), Some(rect(2, 1, 3, 2)));
}

#[test]
fn refusals_change_nothing() {
    let mut s = blank("en-US");
    put(&mut s, "A1", "1");
    s.select_range("A1").unwrap();
    assert_eq!(s.auto_fill(rect(1, 1, 2, 2), false), Err(FillRefusal::Shape));
    s.select_range("C1:D1").unwrap();
    s.merge(uo_xlsx::session::MergeKind::Cells);
    put(&mut s, "C2", "7");
    s.select_range("C2").unwrap();
    assert_eq!(s.auto_fill(rect(3, 1, 3, 2), false), Err(FillRefusal::Merge));
    // a spill below: its cells cannot be written alone
    put(&mut s, "F1", "=SEQUENCE(3)");
    put(&mut s, "E2", "1");
    s.select_range("E2").unwrap();
    assert_eq!(s.auto_fill(rect(5, 2, 6, 2), false), Err(FillRefusal::Array));
    assert_eq!(shown(&mut s, 6, 2), "2");
    // a one-cell legacy array is overwritten like any formula
    put(&mut s, "H1", "{=SUM(A1)}");
    put(&mut s, "G1", "5");
    s.select_range("G1").unwrap();
    assert_eq!(s.auto_fill(rect(7, 1, 8, 1), false), Ok(()));
    assert_eq!(shown(&mut s, 8, 1), "5");
}
