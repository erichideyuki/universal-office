//! Gate P1 (2026-12-01): the editor's undo history follows PowerPoint — 20 levels by default, the "Maximum number of
//! undos" option settable from 3 to 150 (registry value `Number of Undos`; record `uo-pptx.md` "P1"), undo kept across
//! a save, one step per command, none for a command that changes nothing. The TS's 100 steps stay behind
//! `SlidesRules::ts_undo_levels` (`ts_strict()`, the parity replays).
#![cfg(feature = "edit")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use uo_pptx::Limits;
use uo_pptx::edit::blank::BlankDeckOptions;
use uo_pptx::edit::{EditHistory, EditState, Editor, Op, POWERPOINT_UNDO_LEVELS, TS_UNDO_LEVELS};
use uo_pptx::package::PartStore;

fn editor() -> Editor {
    Editor::blank(&BlankDeckOptions::default(), Limits::default())
}

fn notes(ed: &mut Editor, n: usize) {
    for i in 0..n {
        ed.apply(Op::SetSlideNotes { i: 0, text: format!("note {i}") }).unwrap();
    }
}

fn undo_all(ed: &mut Editor) -> usize {
    let mut n = 0;
    while ed.undo().is_some() {
        n += 1;
    }
    n
}

fn notes_text(ed: &mut Editor) -> String {
    ed.slide_notes(0).unwrap_or_default()
}

#[test]
fn powerpoint_default_is_20_levels() {
    assert_eq!(POWERPOINT_UNDO_LEVELS, 20);
    let mut ed = editor();
    assert_eq!(ed.undo_levels(), 20);
    notes(&mut ed, 30);
    assert_eq!(ed.history().len(), 20);
    assert_eq!(undo_all(&mut ed), 20);
    // the oldest 10 steps are gone: undo stops at the state after the 10th command
    assert_eq!(notes_text(&mut ed), "note 9");
    // redo walks all 20 back
    let mut redone = 0;
    while ed.redo().is_some() {
        redone += 1;
    }
    assert_eq!(redone, 20);
    assert_eq!(notes_text(&mut ed), "note 29");
}

#[test]
fn levels_are_clamped_to_powerpoints_range() {
    let mut ed = editor();
    assert_eq!(ed.set_undo_levels(0), 3);
    assert_eq!(ed.set_undo_levels(2), 3);
    assert_eq!(ed.set_undo_levels(3), 3);
    assert_eq!(ed.set_undo_levels(150), 150);
    assert_eq!(ed.set_undo_levels(151), 150);
    assert_eq!(ed.set_undo_levels(u32::MAX), 150);
    notes(&mut ed, 160);
    assert_eq!(undo_all(&mut ed), 150);
    ed.set_undo_levels(3);
    notes(&mut ed, 10);
    assert_eq!(undo_all(&mut ed), 3);
}

#[test]
fn lowering_drops_the_oldest_steps_at_once() {
    let mut ed = editor();
    notes(&mut ed, 20);
    ed.set_undo_levels(5);
    assert_eq!(ed.history().len(), 5);
    assert_eq!(undo_all(&mut ed), 5);
    assert_eq!(notes_text(&mut ed), "note 14");
    // raising it keeps what is there and lets the history grow again
    ed.set_undo_levels(150);
    assert_eq!(ed.history().len(), 5);
}

#[test]
fn lowering_with_everything_undone_keeps_redo_adjacent() {
    let mut ed = editor();
    notes(&mut ed, 10);
    assert_eq!(undo_all(&mut ed), 10);
    assert_eq!(notes_text(&mut ed), "");
    ed.set_undo_levels(4);
    // the farthest redo steps went: redo walks 1, 2, 3, 4 in order from the current state
    for i in 0..4 {
        ed.redo().unwrap();
        assert_eq!(notes_text(&mut ed), format!("note {i}"));
    }
    assert!(ed.redo().is_none());
}

#[test]
fn ts_strict_keeps_the_ts_100_steps() {
    let mut ed = editor();
    ed.deck_mut().set_rules(uo_dml_render::SlidesRules::ts_strict());
    notes(&mut ed, 150);
    assert_eq!(undo_all(&mut ed), TS_UNDO_LEVELS);
    // the session's option does not change the TS limit
    let mut ed = editor();
    ed.deck_mut().set_rules(uo_dml_render::SlidesRules::ts_strict());
    ed.set_undo_levels(5);
    notes(&mut ed, 120);
    assert_eq!(undo_all(&mut ed), 100);
}

#[test]
fn undo_survives_a_save_and_no_change_takes_no_step() {
    let mut ed = editor();
    notes(&mut ed, 3);
    let _ = ed.save().unwrap();
    ed.mark_clean();
    assert!(!ed.is_dirty());
    assert!(ed.can_undo(), "PowerPoint keeps the undo history after a save");
    ed.undo().unwrap();
    assert!(ed.is_dirty());
    ed.redo().unwrap();
    assert!(!ed.is_dirty());
    // a command that changes nothing takes no step (the same notes again)
    let before = ed.history().len();
    ed.apply(Op::SetSlideNotes { i: 0, text: "note 2".into() }).unwrap();
    assert_eq!(ed.history().len(), before);
}

#[test]
fn history_set_limit_bookkeeping() {
    let mut h = EditHistory::new(10, u64::MAX);
    let mut store = PartStore::new();
    for i in 0..10u8 {
        let before = store.snapshot();
        store.set("p", std::sync::Arc::from(vec![i; 8]));
        h.push("s", before, store.snapshot(), EditState::default(), EditState::default());
    }
    h.mark_saved();
    h.set_limit(4);
    assert_eq!(h.len(), 4);
    assert!(!h.dirty(), "the saved position moves with the dropped steps");
    assert_eq!(h.caps().0, 4);
    h.set_limit(0);
    assert_eq!(h.caps().0, 1, "the newest step is always kept");
    assert_eq!(h.len(), 1);
}
