//! Format Cells ▸ Alignment ▸ Orientation (`AlignChange::rotation`): the angles Excel's Orientation menu sets, vertical
//! text, the row that grows to hold the turned text, clearing, undo and the saved `textRotation`.
//!
//! Run: `cargo test -p uo-xlsx --features edit,facet --test edit_rotation`
#![cfg(all(feature = "edit", feature = "facet"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_calc::{Clock, RandomSource};
use uo_opc::package::{CaseFold, OpenOptions};
use uo_opc::{Limits, Package};
use uo_xlsx::save::AlignChange;
use uo_xlsx::session::{Session, SessionOpts};

fn opts() -> SessionOpts {
    SessionOpts { locale: "en-US".to_owned(), clock: Clock { now_serial: 45672.5 }, year: 2025.0, ..SessionOpts::default() }
}

fn u(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

fn rotate(s: &mut Session, r: f64) {
    s.set_alignment(AlignChange { rotation: Some(r), ..AlignChange::default() });
}

fn styles_xml(s: &mut Session) -> String {
    let b = s.save().unwrap();
    let p = Package::open(&b, &Limits::DEFAULT, &OpenOptions { case_fold: CaseFold::Ascii, ..OpenOptions::default() }).unwrap();
    String::from_utf8(p.part("xl/styles.xml").unwrap().unwrap().to_vec()).unwrap()
}

#[test]
fn the_orientation_angles_and_vertical_text() {
    let mut s = Session::new_blank(opts(), RandomSource::seeded(7)).unwrap();
    s.set_cell_value(2, 2, &u("Total geral"));
    s.select_range("B2").unwrap();
    let before = s.row_height_pt(2);
    rotate(&mut s, 90.0);
    assert_eq!(s.cell_format().rotation, 90.0);
    assert_eq!(s.undo_label(), Some("format"));
    // the row grows to hold the turned text
    let up = s.row_height_pt(2);
    assert!(up > before * 2.0, "{before} -> {up}");
    assert!(styles_xml(&mut s).contains(r#"<alignment textRotation="90"/>"#));
    // angled clockwise (135 is 45 degrees down): a shorter row than straight up
    rotate(&mut s, 135.0);
    assert_eq!(s.cell_format().rotation, 135.0);
    let angled = s.row_height_pt(2);
    assert!(angled > before && angled < up, "{before} < {angled} < {up}");
    // vertical text: one letter per line
    rotate(&mut s, 255.0);
    assert!(s.row_height_pt(2) > up);
    assert!(styles_xml(&mut s).contains(r#"textRotation="255""#));
    // anything else is no rotation; 0 clears it and the row comes back
    rotate(&mut s, 200.0);
    assert_eq!(s.cell_format().rotation, 0.0);
    rotate(&mut s, 45.0);
    rotate(&mut s, 0.0);
    assert_eq!(s.cell_format().rotation, 0.0);
    assert_eq!(s.row_height_pt(2), before);
    // the angle survives a save
    rotate(&mut s, 30.0);
    let mut back = Session::open(&s.save().unwrap(), opts(), RandomSource::seeded(7)).unwrap();
    back.select_range("B2").unwrap();
    assert_eq!(back.cell_format().rotation, 30.0);
    // undo brings the earlier angle back
    assert!(s.undo());
    assert!(s.undo());
    assert_eq!(s.cell_format().rotation, 45.0);
}

#[test]
fn a_rotated_style_is_not_shared_with_a_straight_one() {
    let mut s = Session::new_blank(opts(), RandomSource::seeded(7)).unwrap();
    s.set_cell_value(2, 2, &u("a"));
    s.set_cell_value(3, 2, &u("b"));
    s.select_range("B2").unwrap();
    rotate(&mut s, 90.0);
    // C2 takes a wrap; B2's rotation must not leak into it, nor C2's wrap into B2
    s.select_range("C2").unwrap();
    s.set_alignment(AlignChange { wrap_text: Some(true), ..AlignChange::default() });
    assert_eq!(s.cell_format().rotation, 0.0);
    s.select_range("B2").unwrap();
    assert_eq!(s.cell_format().rotation, 90.0);
    assert!(!s.cell_format().wrap);
    // the same rotation again reuses B2's style (one new xf only)
    s.select_range("D2").unwrap();
    s.set_cell_value(4, 2, &u("c"));
    rotate(&mut s, 90.0);
    assert_eq!(styles_xml(&mut s).matches(r#"textRotation="90""#).count(), 1);
}

#[test]
fn wrapped_and_formula_text_also_grow_their_row() {
    let mut s = Session::new_blank(opts(), RandomSource::seeded(7)).unwrap();
    // a text straight up that wraps goes on as many lines as fit side by side in the column, two here, and the row is as high as
    // the longer one: 38 px in Excel (`sheet/cells/turned-wrap-*` of the conformance corpus)
    s.set_cell_value(2, 2, &u("Total geral"));
    s.select_range("B2").unwrap();
    s.set_alignment(AlignChange { wrap_text: Some(true), ..AlignChange::default() });
    rotate(&mut s, 90.0);
    assert_eq!(s.row_height_pt(2), 28.5);
    // without the wrap it is on one line
    s.set_alignment(AlignChange { wrap_text: Some(false), ..AlignChange::default() });
    assert!(s.row_height_pt(2) > 50.0, "{}", s.row_height_pt(2));
    // a column of text formulas (one style, one kind: the fit's fast path) turned up
    for row in 4..=6 {
        s.set_cell_value(3, row, &u("=\"Total \"&ROW()"));
    }
    s.select_range("C4:C6").unwrap();
    let before = s.row_height_pt(5);
    rotate(&mut s, 90.0);
    assert!(s.row_height_pt(5) > before * 2.0, "{before} -> {}", s.row_height_pt(5));
}

#[test]
fn the_format_painter_carries_the_turn_and_the_row_follows() {
    let mut s = Session::new_blank(opts(), RandomSource::seeded(7)).unwrap();
    s.set_cell_value(2, 2, &u("Total geral"));
    s.set_cell_value(2, 4, &u("Subtotal"));
    s.select_range("B2").unwrap();
    rotate(&mut s, 90.0);
    let before = s.row_height_pt(4);
    assert!(s.format_painter_pick());
    s.select_range("B4").unwrap();
    assert_eq!(s.format_painter_apply(), Ok(true));
    assert_eq!(s.cell_format().rotation, 90.0);
    assert!(s.row_height_pt(4) > before * 2.0, "{before} -> {}", s.row_height_pt(4));
    assert!(s.undo());
    assert_eq!(s.row_height_pt(4), before);
}
