//! The session as the wasm shell drives it (record `core/docs/modules/uo-xlsx.md` "Sheet Rust-only (as built)"): no native
//! measurer — a row fit that lacks measurements waits (`fit_pending`), the shell answers the table and `refit` runs. Checked
//! against a session with the native measurer over the same script: the row heights after every step, after undo and redo
//! (item 6 of "Left for step 2": an undo entry taken while a fit waited), after the measurement tables start over (item 7,
//! `reset_measures`), and the live preview of a header-edge drag (item 5).
//!
//! Run: `cargo test -p uo-xlsx --features edit,facet --test edit_shell`
#![cfg(all(feature = "edit", feature = "facet"))]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

#[path = "support/edit_run.rs"]
mod edit_run;

use edit_run::*;
use uo_xlsx::save::{AlignChange, StyleChange};
use uo_xlsx::session::Session;

fn u16s(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

/// The shell's loop after a command: answer what the fit asked, fit again, until nothing waits.
fn settle(s: &mut Session) {
    for _ in 0..8 {
        if !s.fit_pending() {
            return;
        }
        s.measure.satisfy(&Fake);
        s.refit();
    }
    panic!("the fit does not settle");
}

fn shell(bytes: Vec<u8>) -> Session {
    let mut s = Session::open_with(bytes, opts("pt-BR"), random_for("edit_shell"), None).unwrap();
    settle(&mut s);
    s
}

/// The heights (pt) of rows 1..=12 of the active sheet.
fn heights(s: &Session) -> Vec<f64> {
    (1..=12).map(|r| s.row_height_pt(r)).collect()
}

/// One step of a script, run on both sessions.
type Step = Box<dyn Fn(&mut Session)>;

fn wrap() -> StyleChange {
    StyleChange { align: Some(AlignChange { wrap_text: Some(true), ..AlignChange::default() }), ..StyleChange::default() }
}

#[test]
fn undo_after_a_waiting_fit_restores_measured_heights() {
    let bytes = wb_bytes("samples/demo.xlsx").expect("samples/demo.xlsx");
    let mut native = open(bytes.clone(), "edit_shell", "pt-BR");
    let mut sh = shell(bytes);
    assert_eq!(heights(&native), heights(&sh), "open");
    // texts with characters never measured before (the shell's table lacks them) in wrapped cells: the fit waits
    let steps: Vec<Step> = vec![
        Box::new(|s| {
            s.select_range("B3").unwrap();
            s.set_active_cell_text(&u16s("ŵŷẑ ǆǉǌ ȸȹ ɐɑɒ ʃʄʅ ʒʓ ϗϘ ϙϚ ϛϜ ϝϞ"));
        }),
        Box::new(|s| {
            s.select_range("B3:C4").unwrap();
            s.set_format(&wrap());
        }),
        Box::new(|s| {
            s.select_range("C4").unwrap();
            s.set_active_cell_text(&u16s("ᴀᴁᴂ ᴃᴄᴅ ᴆᴇᴈ ᴉᴊᴋ ᴌᴍᴎ ᴏᴐᴑ ᴒᴓᴔ ᴕᴖᴗ"));
        }),
        Box::new(|s| {
            s.undo();
        }),
        Box::new(|s| {
            s.undo();
        }),
        Box::new(|s| {
            s.redo();
        }),
        Box::new(|s| {
            s.redo();
        }),
    ];
    for (k, step) in steps.iter().enumerate() {
        step(&mut native);
        step(&mut sh);
        // the wrap format fits rows with characters the table lacks: the fit waits for the shell
        assert!(k != 1 || sh.fit_pending(), "step {k}: the fit should wait for the shell");
        // undo/redo restore the entry's sizes and fit again with the table the shell completed: measured at once, also for the
        // entry whose "after" side was taken while the fit waited (the format of step 1, undone at step 4, redone at step 5); the
        // redo of step 6 re-enters a text whose characters were never measured (typing does not fit, as the TS): it waits
        if k == 4 || k == 5 {
            assert!(!sh.fit_pending(), "step {k}: the restore waits for the shell");
            assert_eq!(heights(&native), heights(&sh), "step {k} before the shell answers");
        }
        settle(&mut sh);
        assert_eq!(heights(&native), heights(&sh), "step {k}");
    }
}

#[test]
fn reset_measures_fits_again_after_the_shell_answers() {
    let bytes = wb_bytes("samples/demo.xlsx").expect("samples/demo.xlsx");
    let mut sh = shell(bytes);
    sh.select_range("B3").unwrap();
    sh.set_active_cell_text(&u16s("ŵŷẑ ǆǉǌ ȸȹ ɐɑɒ ʃʄʅ ʒʓ ϗϘ ϙϚ ϛϜ ϝϞ"));
    sh.set_format(&wrap());
    settle(&mut sh);
    let before = heights(&sh);
    sh.reset_measures();
    assert!(sh.fit_pending(), "a reset table makes the fit wait for the shell");
    settle(&mut sh);
    assert_eq!(before, heights(&sh));
}

#[test]
fn the_drag_preview_answers_the_size_reads_until_the_drag_ends() {
    let bytes = wb_bytes("samples/demo.xlsx").expect("samples/demo.xlsx");
    let mut sh = shell(bytes);
    let (w0, h0) = (sh.column_width(2), sh.row_height_pt(3));
    sh.preview_size(true, 2, 103.0);
    let previewed = sh.column_width(2);
    assert_ne!(previewed, w0);
    assert_eq!(sh.row_height_pt(3), h0, "a column drag leaves the rows");
    sh.preview_size(false, 3, 40.0);
    assert_eq!(sh.row_height_pt(3), 30.0);
    assert_eq!(sh.column_width(2), w0, "the newest drag replaces the previous preview");
    sh.preview_size(true, 2, 0.0);
    assert_eq!(sh.column_width(2), 0.0, "0 px hides");
    // the drag ends: the model takes the size and the preview goes
    sh.resize_drag(true, 2, 103.0);
    assert!(sh.preview().is_none());
    assert_eq!(sh.column_width(2), previewed, "the preview showed the committed width");
    assert!(sh.undo());
    assert_eq!(sh.column_width(2), w0);
}
