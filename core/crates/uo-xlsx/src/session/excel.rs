//! The Excel rules of the editor session (record `core/docs/modules/uo-xlsx.md` "Excel oracle for the M3/M5
//! questions"; switches in [`crate::rules::SheetRules`]):
//!
//! - **one calculation per multi-cell operation** (`ts_recalc_per_cell` off): Excel recalculates once per paste, Fill,
//!   Clear, Replace All… (measured: a volatile counter and a circular `=A1+1` with one iteration both advance by exactly
//!   1 per operation), while the TS calculates after every cell (a volatile draws, and an iterative cycle steps, once per
//!   cell). [`Session::batch_writes`] runs the cell writes of an operation with the calculation deferred to its end;
//! - **Excel's case table for Find/Replace** (`ts_find_case` off, SH2): [`excel_fold`] over UTF-16 units, the measured
//!   classes of `excel_case.rs`.

#[path = "excel_case.rs"]
mod excel_case;

use uo_calc::engine::DeferredMarks;
use uo_calc::key::SheetIx;

use super::Session;

/// The cell writes of a multi-cell operation waiting for its one calculation.
#[derive(Debug, Default)]
pub(crate) struct CalcBatch {
    /// Formula cells the entry wrote: their `writeBack` after the calculation (`setCell` touched them).
    write_backs: Vec<(SheetIx, u32, u32)>,
    /// The dependents marking of the operation's writes (`Engine::set_cell_deferred`), done once before its calculation.
    pub(crate) marks: DeferredMarks,
}

impl CalcBatch {
    /// A cell was written (`formula`: it holds a typed formula).
    pub(crate) fn note(&mut self, sheet: SheetIx, row0: u32, col0: u32, formula: bool) {
        if formula {
            self.write_backs.push((sheet, row0, col0));
        }
    }
}

/// Excel's case-insensitive form of a UTF-16 unit (the representative of its measured class; itself when it has none).
#[must_use]
pub(crate) fn excel_fold(u: u16) -> u16 {
    match excel_case::EXCEL_FOLD.binary_search_by_key(&u, |&(k, _)| k) {
        Ok(i) => excel_case::EXCEL_FOLD[i].1,
        Err(_) => u,
    }
}

/// [`excel_fold`] of every unit (same length: positions carry over to the original text).
#[must_use]
pub(crate) fn excel_fold_units(s: &[u16]) -> Vec<u16> {
    s.iter().map(|&u| excel_fold(u)).collect()
}

impl Session {
    /// Runs the cell writes of one operation: under the Excel rules the calculation runs once, at the end (nested calls
    /// join the outer operation); under the TS rules every write calculates, as before.
    pub(crate) fn batch_writes<T>(&mut self, op: impl FnOnce(&mut Self) -> T) -> T {
        let started = self.begin_batch();
        let res = op(self);
        self.end_batch(started);
        res
    }

    /// Starts a batched operation when the Excel rules ask for one and none is open; pass the result to
    /// [`Session::end_batch`].
    pub(crate) fn begin_batch(&mut self) -> bool {
        if self.opts.rules.ts_recalc_per_cell || self.batch.is_some() {
            return false;
        }
        self.batch = Some(CalcBatch::default());
        true
    }

    /// Ends what [`Session::begin_batch`] started (its one calculation).
    pub(crate) fn end_batch(&mut self, started: bool) {
        if started {
            self.flush_batch();
        }
    }

    /// The one calculation of a batched operation, the `writeBack` of its formula cells and the views' bookkeeping.
    pub(crate) fn flush_batch(&mut self) {
        let Some(batch) = self.batch.take() else { return };
        let changes = {
            let crate::book::Book { engine, store, .. } = &mut self.book;
            let Some(e) = engine.as_mut() else { return };
            e.mark_deferred(store, batch.marks);
            let Ok(changes) = e.calculate(store, self.opts.clock, &mut self.random) else { return };
            for &(ix, r0, c0) in &batch.write_backs {
                let _ = e.write_back(store, ix, r0, c0);
            }
            changes
        };
        let _ = self.absorb_changes(&changes);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fold_table_is_sorted_and_canonical() {
        let t = &excel_case::EXCEL_FOLD;
        assert!(t.windows(2).all(|w| w[0].0 < w[1].0));
        // a representative is never itself folded further, and is smaller than its members
        for &(u, rep) in t.iter() {
            assert!(rep < u);
            assert_eq!(excel_fold(rep), rep);
        }
    }

    #[test]
    fn measured_letters() {
        let f = |c: char| excel_fold(u16::try_from(u32::from(c)).unwrap_or(0));
        // ASCII, Latin-1, Greek final sigma, Kelvin and Angstrom signs, the title-case digraphs
        assert_eq!(f('a'), f('A'));
        assert_eq!(f('é'), f('É'));
        assert_eq!(f('ς'), f('σ'));
        assert_eq!(f('Σ'), f('σ'));
        assert_eq!(f('\u{212A}'), f('k'));
        assert_eq!(f('\u{212B}'), f('å'));
        assert_eq!(f('ǅ'), f('ǆ'));
        // no special casing: the Turkish i's, long s, sharp s match only themselves
        assert_ne!(f('İ'), f('i'));
        assert_ne!(f('ı'), f('I'));
        assert_ne!(f('ſ'), f('s'));
        assert_ne!(f('ß'), f('s'));
        // nothing the table predates (Cherokee lower case, Georgian Mtavruli) and no width folding
        assert_ne!(f('\u{AB70}'), f('\u{13A0}'));
        assert_ne!(f('\u{1C90}'), f('\u{10D0}'));
        assert_ne!(f('\u{FF21}'), f('A'));
    }
}
