//! The Excel-over-TS switches of the Sheet track (record `core/docs/modules/uo-xlsx.md` "Excel oracle for the M3/M5
//! questions"). Where the frozen TS and Excel differ, the default follows Excel as measured through COM (the files and
//! results in `tests/oracle/excel-m3/`); [`SheetRules::ts_strict`] keeps the TS behaviour for the parity replays only.
//! The same shape as the Slides `SlidesRules`/`ChartRules`: every `ts_*` switch off is Excel.

/// Which behaviours follow the frozen TS instead of Excel (default: none, i.e. Excel everywhere).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct SheetRules {
    /// SH1/SH7, reading `<sheetData>`: the TS keeps every `<c>` at its `<row>` element's row (a `<c r>` naming another row
    /// included), out-of-order and duplicate cells as a file order that the save replays. Excel (measured) repairs the
    /// part: a `<row>` whose `r` is below the last accepted row is dropped with its attributes and cells; a `<c>` whose
    /// reference names another row, or whose column is not after the last accepted cell of its element, is dropped (the
    /// next cell without `r` still follows the dropped one's column); a `<row>` repeating the last row number merges
    /// into it (its attributes replace the row's, its cells overwrite, the column order restarts). The sheet is then
    /// canonical: no file order, saved row-major.
    pub ts_cell_positions: bool,
    /// SH2, find/replace without "match case": the TS lowercases with `toLocaleLowerCase()` (the root full mapping)
    /// for find and canonicalizes with the RegExp `i` flag for replace. Excel compares UTF-16 units through one measured
    /// case table (1,031 classes; no special casing: `İ`, `ı`, `ſ`, `ß` match only themselves; nothing astral; the
    /// Unicode 8+ pairs are absent): [`crate::session`]'s `excel_fold`.
    pub ts_find_case: bool,
    /// Find/Replace wildcards: the TS matches `*`, `?` and `~` literally. Excel (measured, `wild` mode) reads them as a
    /// glob: `*` any run (empty included), `?` one UTF-16 unit, `~` makes the next unit literal (whatever it is; a
    /// trailing `~` is dropped); in part of a cell the leftmost, shortest match (a pattern ending in `*` runs to the end of
    /// the text), Replace substituting every such match: `session/glob.rs`.
    pub ts_find_wildcards: bool,
    /// Multi-cell writes (paste, Fill, Clear, Replace All, merge, AutoSum, undo/redo of them): the TS recalculates after
    /// every cell; Excel once per operation (measured with a volatile and a circular counter: +1 per operation).
    pub ts_recalc_per_cell: bool,
    /// SH8, Clear Contents of an unstyled cell in a row or column that has a default style: the TS deletes the cell (it
    /// then takes the line's style); Excel keeps it as an empty cell of style 0 (`<c r="A9"/>` in a `<row s="1">`).
    pub ts_clear_drops_cell: bool,
    /// A typed date: the TS accepts `/ - space ,` between its numbers whatever the locale; Excel also takes the system's
    /// regional date separator (the host's `ValueLocale::date_sep`: `15.01.2025` under de-DE). Asserted from Excel's
    /// behaviour, not measured here (the oracle machine is pt-BR, whose separator `/` the TS set already has).
    pub ts_date_entry: bool,
    /// Circular references (`uo_calc::engine::EngineOptions::excel_circular`): the TS recalculates a cycle only when
    /// something it reads changed (dirty or volatile), sweeps only the cycle (its dependents after, with the final
    /// values), always sweeps twice before testing the change limit, and with iteration off calculates the formulas that
    /// read a cycle. Excel (measured, `cycles` mode) recalculates every cycle on every calculation (an edit anywhere,
    /// F9, Ctrl+Alt+F9), sweeps the cycles together with their dependents in sheet order, stops after the first sweep
    /// whose largest change is below `iterateDelta`, and with iteration off leaves the cycle and everything that reads
    /// it uncalculated (a formula entered there shows 0).
    pub ts_circular: bool,
    /// Undo/redo (SH5 follow-up): the TS keeps per cell the formula bar's edit text and re-enters it through the entry
    /// rules (`parseEntry`), so a 16–17-digit number comes back rounded to 15 digits, a date-time to the second, a text
    /// of digits (`123`, `1/2`, `=1+1`, `VERDADEIRO`) as a number/date/formula/boolean, a number in a Text-format cell as
    /// text and a legacy formula as a dynamic array. Excel (measured, `restore` mode: ribbon Clear All, Clear Contents,
    /// Fill Down and one-cell Clear All, each undone through ExecuteMso) restores the stored content exactly: every value
    /// bit for bit, texts as texts, the formula with its kind (legacy, CSE array). The session keeps the cell's stored
    /// content instead of its bar text and writes it back without the entry rules.
    pub ts_undo_reenters_text: bool,
    /// Clear All / Clear Contents (the Delete key) of a range that holds a whole multi-cell CSE array: the TS refuses
    /// every cell of it (as an entry into part of an array) and clears the rest. Excel (measured, `cleararrays` mode:
    /// the array alone, a range around it, two arrays, arrays among constants) clears the array with the range, the
    /// formulas reading it recalculate, and its undo restores it; the session does the same (`Session::clear_scope`).
    /// Equal on both sides already: a dynamic spill whose anchor is cleared, a data table's results (the session reads
    /// them as constants), Clear Formats. A range holding only PART of an array is refused by Excel as a whole ("You
    /// can't change part of an array"), not measurable through COM: the session keeps refusing just the array's cells.
    pub ts_clear_refuses_arrays: bool,
    /// A formula the file has no value for whose result is 0: the TS leaves the cell without a value, so it shows nothing.
    /// Excel shows 0 (`sheet/open/sh1-other-row` of the conformance corpus): `EngineOptions::write_zero`.
    pub ts_unwritten_zero: bool,
    /// Fill Down and Right of a number with 16 or 17 digits: the TS types the edit text, which has 15. Excel copies the value
    /// (`sheet/edit/undo-restore`).
    pub ts_fill_retypes: bool,
    /// A theme colour of the system (`a:sysClr`): the TS takes its `lastClr`, Excel the system's window and text colours
    /// (`sheet/print/s-gaps-smoke`: black for a `windowText` saved as 111111).
    pub ts_last_clr: bool,
    /// The automatic height of a row: the TS wraps only the texts with `wrapText`, with the cell's font. Excel also those
    /// justified or distributed, narrower by their indent, and a rich text with the font of each run (`sheet/cells`).
    pub ts_fit_wrap_only: bool,
    /// Row auto-fit of turned text (`textRotation`): the TS fits a row to its fonts only, so turned text is clipped to a
    /// one-line row; Excel grows the row to the turned box (`grid::fit::rotated_height_px`, measured), turns numbers too, and
    /// breaks a text straight up or down that wraps into lines side by side.
    pub ts_fit_ignores_rotation: bool,
    /// An oblique linear gradient of a cell: the TS runs it along the diagonal; Excel turns it in a square and stretches it to
    /// the cell (`grid::paint_rules::fill`, measured with 20 angles).
    pub ts_gradient_axis: bool,
    /// The selection has no fill handle on its corner (the 0.9 editor could not drag it).
    pub ts_no_fill_handle: bool,
}

impl SheetRules {
    /// Every switch on: the frozen TS behaviour, for parity replays only.
    #[must_use]
    pub fn ts_strict() -> SheetRules {
        SheetRules {
            ts_cell_positions: true,
            ts_find_case: true,
            ts_find_wildcards: true,
            ts_recalc_per_cell: true,
            ts_clear_drops_cell: true,
            ts_date_entry: true,
            ts_circular: true,
            ts_undo_reenters_text: true,
            ts_clear_refuses_arrays: true,
            ts_unwritten_zero: true,
            ts_fill_retypes: true,
            ts_last_clr: true,
            ts_fit_wrap_only: true,
            ts_fit_ignores_rotation: true,
            ts_gradient_axis: true,
            ts_no_fill_handle: true,
        }
    }

    /// Excel as measured (the default).
    #[must_use]
    pub fn excel() -> SheetRules {
        SheetRules::default()
    }
}
