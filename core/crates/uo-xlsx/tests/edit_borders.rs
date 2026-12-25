//! Format Cells ▸ Border (`session/borders.rs`): the edges of a selection drawn in any line style and colour, the lines
//! inside it, the diagonals, clearing one edge, the state the Border tab reads, undo, and the round trip through a save.
//!
//! Run: `cargo test -p uo-xlsx --features edit,facet --test edit_borders`
#![cfg(all(feature = "edit", feature = "facet"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_calc::{Clock, RandomSource};
use uo_xlsx::read::model::BorderEdge;
use uo_xlsx::session::{BORDER_STYLES, BorderKind, BorderSpec, EdgeState, Session, SessionOpts};

fn opts() -> SessionOpts {
    SessionOpts { locale: "en-US".to_owned(), clock: Clock { now_serial: 45672.5 }, year: 2025.0, ..SessionOpts::default() }
}

fn blank() -> Session {
    Session::new_blank(opts(), RandomSource::seeded(7)).unwrap()
}

fn edge(style: &str, color: &str) -> BorderEdge {
    BorderEdge { style: style.to_owned(), color: color.to_owned() }
}

fn is(style: &str, color: &str) -> EdgeState {
    EdgeState::Edge(edge(style, color))
}

/// A 3×3 block with a value in each cell, so the used range covers it.
fn block(s: &mut Session) {
    for row in 2..=4 {
        for col in 2..=4 {
            s.set_cell_value(col, row, &"1".encode_utf16().collect::<Vec<_>>());
        }
    }
}

#[test]
fn outline_inside_and_diagonals_in_any_style() {
    let mut s = blank();
    block(&mut s);
    s.select_range("B2:D4").unwrap();
    let spec = BorderSpec {
        top: Some(Some(edge("double", "#FF0000"))),
        bottom: Some(Some(edge("thick", "#FF0000"))),
        left: Some(Some(edge("dashDot", "#0000FF"))),
        right: Some(Some(edge("dashDot", "#0000FF"))),
        inside_h: Some(Some(edge("dotted", "#00B050"))),
        inside_v: Some(Some(edge("hair", "#00B050"))),
        ..BorderSpec::default()
    };
    s.set_border_edges(&spec);
    let st = s.border_state();
    assert_eq!(st.top, is("double", "#FF0000"));
    assert_eq!(st.bottom, is("thick", "#FF0000"));
    assert_eq!(st.left, is("dashDot", "#0000FF"));
    assert_eq!(st.inside_h, is("dotted", "#00B050"));
    assert_eq!(st.inside_v, is("hair", "#00B050"));
    assert_eq!(st.diag_up, EdgeState::None);
    assert_eq!(s.undo_label(), Some("borders"));

    // a part of the block reads its own outline: C3 alone has the dotted and hair lines all round
    s.select_range("C3").unwrap();
    let one = s.border_state();
    assert_eq!((one.top, one.left), (is("dotted", "#00B050"), is("hair", "#00B050")));
    assert_eq!(one.inside_h, EdgeState::None, "one row has no inside line");

    // a diagonal and the clearing of one edge leave the others
    s.select_range("B2:D4").unwrap();
    s.set_border_edges(&BorderSpec { diag_down: Some(Some(edge("thin", "#000000"))), top: Some(None), ..BorderSpec::default() });
    let st = s.border_state();
    assert_eq!(st.top, EdgeState::None);
    assert_eq!(st.diag_down, is("thin", "#000000"));
    assert_eq!(st.diag_up, EdgeState::None);
    assert_eq!(st.bottom, is("thick", "#FF0000"));

    // the round trip keeps every style and the diagonal's direction
    let bytes = s.save().unwrap();
    let mut back = Session::open(&bytes, opts(), RandomSource::seeded(7)).unwrap();
    back.select_range("B2:D4").unwrap();
    assert_eq!(back.border_state(), st);

    assert!(s.undo());
    let st = s.border_state();
    assert_eq!(st.top, is("double", "#FF0000"), "undo brings the top back");
    assert_eq!(st.diag_down, EdgeState::None);
}

#[test]
fn mixed_edges_and_the_old_buttons_meet() {
    let mut s = blank();
    block(&mut s);
    s.select_range("B2").unwrap();
    s.set_borders(BorderKind::Bottom, "#000000");
    s.select_range("B2:D2").unwrap();
    let st = s.border_state();
    assert_eq!(st.bottom, EdgeState::Mixed, "one cell of three has a bottom");
    assert_eq!(st.top, EdgeState::None);
    // one drawn edge with the same pen everywhere is no longer mixed
    s.set_border_edges(&BorderSpec { bottom: Some(Some(edge("medium", "#000000"))), ..BorderSpec::default() });
    assert_eq!(s.border_state().bottom, is("medium", "#000000"));
    // the No Border button clears what the tab drew
    s.set_borders(BorderKind::None, "#000000");
    assert_eq!(s.border_state().bottom, EdgeState::None);
}

#[test]
fn an_inside_line_drawn_by_either_neighbour_counts() {
    let mut s = blank();
    block(&mut s);
    // B2's bottom and B3's top are the same line on screen
    s.select_range("B2").unwrap();
    s.set_border_edges(&BorderSpec { bottom: Some(Some(edge("thin", "#000000"))), ..BorderSpec::default() });
    s.select_range("B2:B3").unwrap();
    assert_eq!(s.border_state().inside_h, is("thin", "#000000"));
    s.select_range("C2").unwrap();
    s.set_border_edges(&BorderSpec { left: Some(Some(edge("thin", "#000000"))), ..BorderSpec::default() });
    s.select_range("B2:C2").unwrap();
    assert_eq!(s.border_state().inside_v, is("thin", "#000000"), "C2's left is the line between B2 and C2");
}

#[test]
fn nothing_to_do_records_nothing() {
    let mut s = blank();
    block(&mut s);
    s.select_range("B2").unwrap();
    s.set_border_edges(&BorderSpec::default());
    assert_eq!(s.undo_label(), None);
    assert_eq!(BORDER_STYLES.len(), 13);
}

#[test]
fn a_big_range_reads_its_outline_from_the_cells_that_exist() {
    let mut s = blank();
    let one = "1".encode_utf16().collect::<Vec<_>>();
    s.set_cell_value(1, 1, &one);
    s.set_cell_value(1, 200_000, &one);
    s.select_range("A1").unwrap();
    s.set_border_edges(&BorderSpec { top: Some(Some(edge("double", "#000000"))), ..BorderSpec::default() });
    s.select_range("A1:A200000").unwrap();
    let st = s.border_state();
    assert_eq!(st.top, is("double", "#000000"), "the top row's only cell exists and has the line");
    assert_eq!(st.left, EdgeState::None, "the column's missing cells have no left");
    assert!(st.multi_row && !st.multi_col);
}

#[test]
fn one_merged_cell_has_no_inside_lines() {
    let mut s = blank();
    block(&mut s);
    s.select_range("B2:C3").unwrap();
    s.merge(uo_xlsx::session::MergeKind::Cells);
    s.select_range("B2:C3").unwrap();
    let st = s.border_state();
    assert!(!st.multi_row && !st.multi_col);
    s.set_border_edges(&BorderSpec {
        inside_h: Some(Some(edge("thin", "#000000"))),
        top: Some(Some(edge("thin", "#000000"))),
        ..BorderSpec::default()
    });
    s.unmerge();
    s.select_range("B2").unwrap();
    let b2 = s.border_state();
    assert_eq!(b2.top, is("thin", "#000000"));
    assert_eq!(b2.bottom, EdgeState::None, "no inside line hidden under the merge");
}
