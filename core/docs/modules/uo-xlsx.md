# uo-xlsx — the xlsx writer (Sheet track C, writing side)

Record of the first piece of track C (plan `core/docs/slides-sheet-port-plan.md` §7, C1 "uo-xlsx read/write"):
the **writer** only, from scratch, for the export of `<u-grid>` (`@universal-material/data-grid`, spec 29,
approved by the maintainer 2026-11-23) and the Sheet track that follows. Hybrid-mode run, one Opus session
(2026-11-23): design, implementation, tests, Excel check.

## Scope

- **TS covered: none.** The frozen TS writer (`sheet/packages/sheet-core/src/serialize.ts`, `ts-ref-092`) is
  *surgical*: it replaces `<sheetData>`, `<cols>`, `<mergeCells>` and the first `<sheetView>` inside the worksheet
  XML of an OPENED package (`blank.ts` provides the empty one). There is no from-scratch TS writer to port, so there
  is no parity target: the oracle is **Excel** (open without repair, values and formats read back through COM) plus
  the repo's own TS reader. What the crate takes from the TS: `encodeXstring` (ST_Xstring escapes), the pane
  attributes of `paneXml`, the schema order of `AFTER_MERGES`, the blank workbook's `styles.xml` skeleton and
  `calcId="191029"`.
- C# covered: none (`UniversalOffice.Xlsx` writes through its own code; the facades come with C1 proper).
- Left for later (track C): the reader, the surgical save of an opened workbook (the TS `updateWorksheetXml`),
  formulas/calc, charts, drawings, conditional formatting, pivots, `.xls`, themes, rich text runs.

## Requirements (the consumer: `D:\Projects\data-grid\.specs\29-export-xlsx.md`)

Workbook with one or more sheets, sheet name, `rightToLeft`; shared strings, numbers, booleans, dates from a
wall-clock date (no time zone), text cells never formulas, hyperlinks; a deduplicated XF pool (numFmt with custom
codes, fills, fonts bold/italic/colour, thin/medium borders per side, alignment start/end/center/centerContinuous,
wrap); column widths, row outline with the summary below, frozen top rows, merges (optional), print titles, a
`ColumnTitle…` defined name; `docProps/core.xml` with title, creator and `dc:language`; rows appended in order with
bounded memory (10k × 40 and beyond); no threads, no file system, usable from a `cdylib` (`grid-xlsx`, pinned by git
`rev` like `grid-pdf` pins `uo-fonts`).

## Design

- **One state machine, no borrowed sub-writers**: `XlsxWriter::new(WorkbookOptions)` → `add_style` (any time) →
  per sheet `begin_sheet(SheetOptions)`, `append_row(&RowOptions, &[Cell])`…, `merge(CellRange)`, `end_sheet` →
  `finish() -> Vec<u8>`. A C-ABI or wasm wrapper keeps one writer in a thread-local (the grid-pdf pattern).
- **Streaming**: the worksheet XML is buffered up to 64 KiB and deflated into the archive as it grows, through a
  streamed zip entry added to `uo-opc` (`ZipWriter::stream_begin` / `stream_write` / `stream_end`,
  `Deflater::stream_begin` / `stream_feed` / `stream_finish`; the local header is patched with the CRC and sizes at
  the end; the streamed deflate output is byte-equal to the one-shot one, `streamed_deflate_equals_one_shot`). The
  shared-string table is deflated as it grows by its own `Deflater` and added raw at `finish`. Everything that the
  worksheet XML puts BEFORE `<sheetData>` (sheet properties, view and pane, `outlineLevelRow`, `<cols>`) is in
  `SheetOptions`; what comes after (merges, hyperlinks) is kept per sheet until `end_sheet`.
- **Styles**: `add_style(&Style) -> StyleId` interns the description once (a `u32` per cell afterwards: the heat map
  costs 4 bytes of style per cell). The `xf` is resolved when a cell is written, keyed by (style, sheet direction,
  implied date format): `Start`/`End` become `left`/`right` by the sheet's direction, and a date cell without a
  number format gets built-in 14 (or 22 with a time). Equal resolved formats share one `xf`; fonts, fills,
  borders and custom codes are pooled. A custom code equal to an INVARIANT built-in (ids 0-4, 9-13, 45-49, read from
  `uo_numfmt::builtin_format`) is written as that id; the locale-dependent built-ins (5-8, 14-22, 37-44) are never
  chosen for a custom code (their display changes with the reader's locale). `Style::builtin_num_fmt: Option<u32>`
  (2026-11-24, asked by the data-grid's `grid-xlsx`) writes a built-in id explicitly, as is (14 short date, 22 date
  and time in the reader's regional settings): no `<numFmts>` entry, it wins over `num_fmt`, a date cell keeps it
  (no implied 14/22), and an id `uo_numfmt::builtin_format` does not know is `Error::NumFmt`.
- **AutoFilter** (2026-11-24, asked by `grid-xlsx`): `XlsxWriter::set_auto_filter(AutoFilter { range, sort:
  Vec<SortKey { col, descending }> })` while the sheet is open (the last row is known only at the end; a second call
  replaces the first). `end_sheet` writes `<autoFilter ref>` right after `</sheetData>` (before `<mergeCells>`,
  CT_Worksheet order) with a `<sortState ref="range minus the header row">` of one `<sortCondition>` per key, in order
  (omitted without keys or without a data row); `finish` adds the hidden `_xlnm._FilterDatabase` name
  (`localSheetId`, absolute range), sorted with the other names. `SortKey::col` is 1-based and absolute like
  `CellRange`. A range outside the sheet, a key outside the range or more than `MAX_SORT_KEYS` (64) keys is
  `Error::InvalidRange` (no new error variant, so exhaustive matches downstream keep compiling).
- **Part order** in the archive: worksheets (streamed), their hyperlink relationships, shared strings, styles,
  workbook, workbook relationships, core and app properties, root relationships, `[Content_Types].xml` last (the
  sheets are not known before `finish`; Excel, LibreOffice and the TS reader do not depend on the order).
- Deterministic: no clock, no hash-order output (maps are lookups only); `dcterms:created` is the caller's string.

## Decisions outside "what Excel writes"

| # | Decision | Why |
|---|---|---|
| X1 | `<sst>` without `count`/`uniqueCount`, worksheets without `<dimension>` and `spans`. | Optional in the schema; they precede data that is streamed. Excel opens the files without repair (below). |
| X2 | NaN/±Infinity are written as empty cells (kept when styled). | No `<v>` can hold them; an error value would be data the caller did not give. |
| X3 | A date outside 1900-01-01..9999-12-31 is written as ISO 8601 text (`1850-03-09 07:05:00`); invalid fields (month 13, 30 Feb) are `Error::InvalidDate` and the row is not written. | Excel has no serial for it; text keeps the information visible. |
| X4 | Serials follow Excel's 1900 system with the fictitious 1900-02-29 (1900-03-01 = 61); 1904 is not offered. | What Excel shows for these serials. |
| X5 | Text longer than 32,767 UTF-16 units is cut (never inside a surrogate pair) and counted (`cut_texts`). | Excel's cell limit; longer cells are repaired. |
| X6 | External links: only `http:`, `https:`, `mailto:`, `ftp:`, `ftps:`, `tel:`; targets up to 2,079 units; 65,530 links per sheet. Others are dropped and counted (`dropped_links`), the cell keeps its value. | The hyperlink scheme rule of the Write viewer (`docs/security.md`), Excel's limits. |
| X7 | Sheet names are validated (`validate_sheet_name`: 1-31 units, no `[]:*?/\`, no leading/trailing `'`, not `History`, no control characters; unique without case); `sanitize_sheet_name(name, fallback)` makes any text valid. | Excel's rules; the grid cleans names from the host. |
| X8 | Defined names are validated (letter/`_`/`\` first, then letters, digits, `_ . \ ?`; not an A1 or R1C1 reference; not `_xlnm.`; ≤ 255) and are sheet-scoped (`localSheetId`) or workbook-scoped by choice; they are written sorted by name as Excel does. | The `ColumnTitle` convention needs the same name on several sheets. |
| X9 | Limits are errors raised BEFORE writing anything of the call (the writer stays usable): rows past 1,048,576, columns past 16,384, outline levels above the declared one or 7, more than 64,000 cell formats or 1,024 fonts (the failing row is undone), row heights outside 0-409.5, widths outside 0-255. | A grid export must not produce a file Excel repairs. |
| X10 | `SheetOptions::outline_levels` must be declared up front (it is `outlineLevelRow`, before the rows). | Streaming. |
| X11 | The Normal font defaults to Aptos Narrow 11 (Excel 365, as `blank.ts`); fonts carry no `scheme` and no theme colours (there is no theme part). | Only the name is stored; no proprietary file involved. |
| X12 | Column width is Excel's file unit (it includes the 5 px padding: Excel's UI shows 24 as 23.29); `column_width_from_px(px, mdw)` gives the smallest width that Excel draws as exactly `px` pixels (`grid-metrics.ts` formula; unit-tested for every px 0-399 at MDW 5-11). | The grid knows pixels. |

## Verification (2026-11-23)

### Tests (`cargo test -p uo-xlsx`)

| File | What |
|---|---|
| `src/*` unit tests (11) | column names, numbers (`1e+21`, `-0` → `0`), ST_Xstring, cutting, sheet/defined-name validation, widths, ranges, style pools and resolution |
| `tests/package.rs` (16) | package structure (every part strict-parses, overrides ↔ parts, relationships resolve, `uo_opc::Package::open` + `verify`), determinism, shared strings and values, inline strings, long text, dates (serials, implied formats 14/22, ISO fallback, invalid fields), hyperlinks (rels, location, schemes, length), style deduplication (counts, XML), Start/End by direction, sheet layout (cols, panes, outline, merges, element order of `CT_Worksheet`/`CT_Workbook`, defined names), summary above / frozen columns, document properties, several sheets and names, limits and errors, 1,048,576 rows, 64,000 formats |
| `tests/golden.rs` | every part of the `features` sample byte for byte against `tests/golden/features/` (the sample checked in Excel; bless with `UO_XLSX_BLESS=1` after rerunning the Excel check) |
| `tests/memory.rs` | M1, M2, M3 (below) |
| `tests/no_panic.rs` | 3,000 seeded call sequences (0.4 s); finished workbooks must be valid packages. Local run with `UO_XLSX_NOPANIC_N=200000`: 200,000 sequences, 83,507 finished workbooks (491 MB), 0 panics |
| `uo-opc/tests/zip_write.rs` (+3) | streamed entries at levels 0/1/4/9 in pieces of 1 B to the whole part, stored names, misuse, an open entry dropped by `finish`, streamed deflate = one-shot deflate |

### Excel open check (Excel 365 pt-BR, COM, invisible, read-only)

`tools/excel-open-check.ps1` (through `tools/parallel/word-lock.mjs`): with `DisplayAlerts` off a workbook Excel would
repair FAILS `Workbooks.Open`. **Negative controls** (`examples/samples.rs` writes them to `controls/`): a
shared-string index past the table and overlapping merges both FAIL — the check detects a repair. Samples
(`cargo run --release -p uo-xlsx --example samples -- <dir>`):

| Sample | Result |
|---|---|
| `minimal.xlsx` (one cell) | opens |
| `features.xlsx`, `features-inline.xlsx` (2 sheets, the second RTL; every style kind; band row with `centerContinuous`; outline; frozen rows; frozen row+column on sheet 2; hidden row and column; links; merge; dates; `ColumnTitle` and print titles) | open; read back: values, `R$ #.##0,00;[Vermelho]-R$ #.##0,00`, `0,0%`, `dd/mm/aaaa`, built-in 14 → `dd/mm/aaaa`, 22 → `dd/mm/aaaa hh:mm`, bold/italic/colours/fills, `HorizontalAlignment` 7 (center across) / -4108 / -4131 / -4152 (Start → right on the RTL sheet), wrap, thin/medium borders, outline levels 1/2 with `SummaryRow` below, row height 30 and hidden row, widths (24 → 23.29), 3 links (the `javascript:` one dropped, a location link), `FreezePanes` with SplitRow 2 / SplitRow 1 + SplitColumn 1, `DisplayRightToLeft`, names `'Vendas & metas'!ColumnTitle` = `$A$2` and `Print_Titles` = `$1:$2`, title and author, `=SUM(A1:A2)` as text, the literal `_x0041_` kept |
| `heatmap-10k.xlsx` (10,000 users × 40 documents, 10-step styled scale, band and header rows, 200 groups) | opens; 10,202 rows × 41 columns, panes, names |
| `heatmap-inline-1k.xlsx` | opens |
| `wasm-heatmap-10k.xlsx` (written by the wasm consumer, 10,000 `mailto:` links) | opens; 10,000 hyperlinks |

The TS reader of the product (`tools/ts-read-check.mjs` over `UO_TS_ROOT`, `openSpreadsheet` + `readWorkbook` +
`readWorksheet`) reads every sample (rows, cells, columns, merges, panes as written).

**Not checked: LibreOffice and Google Sheets.** LibreOffice is not installed on this machine (installing it is a
download, the maintainer's call); Google Sheets needs an upload of the file. Both are open items for the grid's
"opens without repair in Excel, LibreOffice and Google Sheets" criterion.

### Memory (measured, `tests/memory.rs`, release, native)

| Check | Result | Numbers |
|---|---|---|
| M1 no leak | pass | minimal, features (both string modes), heat map 500 × 20, a writer dropped half-way: live bytes back to the start exactly |
| M2 soak | pass | 20,000 rows × 40 cells after a 20,000-row warm-up: live bytes minus the archive buffer's capacity = 393,406 B at every sample (0 B spread): the writer state does not grow with rows |
| M3 10,000 × 40, shared strings | — | file 1.95 MB, peak 4.47 MB, working set (peak − file) 2.52 MB, 36.1 MB allocated in total |
| M3 10,000 × 40, inline | — | file 1.95 MB, peak 3.17 MB, working set 1.22 MB |
| M3 40,000 × 40, inline | — | file 7.87 MB, peak 11.46 MB, working set 3.59 MB (the archive `Vec`'s doubling slack; the M2 line shows nothing else grows) |

What grows with the data: the archive (the output), the compressed shared-string table and its index (up to
`SST_DEDUP_CAP` = 2^20 distinct strings; later new strings are appended without lookup), and the open sheet's merges
and links. `shared_strings: false` (inline strings) leaves only the archive. Speed: the 10,000 × 40 heat map takes
133-138 ms natively (release, this machine) and 475 ms in wasm (Node 24, including the JS-side encoding of the
consumer's buffers).

### wasm size (the minimal consumer, `wasm-consumer/`)

A `cdylib` with the shape of `grid-xlsx` (thread-local writer, `alloc`, `create` / `add_style` / `begin_sheet` /
`append_row` / `finish`, no wasm-bindgen), the grid-pdf release profile (`lto`, `codegen-units = 1`, `panic =
"abort"`, `strip`). `wasm32-unknown-unknown`, rustc 1.100 (`gzip -9` CLI):

| Profile | raw | gzip -9 | brotli 11 |
|---|---|---|---|
| `opt-level = 3` (grid-pdf's) | **231,210** | **93,825** | 78,176 |
| `opt-level = "s"` | 189,089 | 83,768 | — |
| `opt-level = "z"` | 155,531 | 74,997 | — |
| 3 + `wasm-opt -O3` | 203,591 | 91,569 | — |

Code by owner (opt 3, names kept): uo_xlsx 49 KB, core 25 KB, miniz_oxide 20 KB, hashbrown 17 KB, the consumer's
exports 37 KB (inlined writer code), uo_opc 11 KB, dlmalloc 8 KB; data 42 KB (CRC-32 slicing tables, deflate tables,
ryu-js). The spec's estimate was 150-300 KB. `node wasm-consumer/smoke.mjs <wasm> <out.xlsx>` runs it.

### Security

Inputs are the caller's calls (no file is parsed). Fuzz target `xlsx_write` (`fuzz/src/xlsx.rs`, the call
interpreter `tests/support/ops.rs` shared with the no-panic test): fallback driver 120 s, **515,698 executions, 0
crashes**, slowest 8.7 ms; every finished workbook is checked (entries inflate to their CRC, every part parses in
strict XML mode, every part has its content-type override). The fuzz crate did not compile at the base commit
(`fuzz/src/ppt.rs` missed `ConvertOptions::ts_ppt_charts`): fixed with `..ConvertOptions::default()`.

## Open items

- LibreOffice and Google Sheets open checks (see above).
- `[Content_Types].xml` is the last entry; tools that sniff the zip's first entry for OOXML (some `file`/libmagic
  versions) may not label the file as xlsx. A `sheet_count` hint in `WorkbookOptions` would allow writing it first.
- Start/End → left/right in RTL sheets is the writer's rule, not measured in Excel's UI (the COM read-back confirms
  what is stored, not how it looks); the alternative is `general` + `readingOrder`.
- For track C proper: the reader, the surgical save (TS `updateWorksheetXml`) and its parity, rich text, themes.

## Track C architecture (2026-11-24, Opus) — reader, store, save, `.xls`, grid, viewport, editor

Architecture pass for plan §4.0/§7 (record of the store and the calc: `uo-calc.md`; plan §16). Decisions applied:
T2, R1, C1 (HANDOFF 2026-11-24) and the maintainer's PERF rule (performance and memory first-class; internal
representation may differ from the TS when the observable output is equal). Behaviour source: the frozen TS
(`ts-ref-092` at `5332dbfa`), paths under `sheet/packages/`, raw line numbers, sizes in non-blank lines.
**The writer above is untouched**: everything below is behind features (`read`, `save`, `xls`, `grid`, `edit`;
`Cargo.toml`), the default build is the writer that `grid-xlsx` pins. Skeleton: `src/book.rs` (`read`),
`src/grid.rs` (`grid`), `src/session.rs` (`edit`).

### T1. Crate placement

| Piece | Where | Why |
|---|---|---|
| cell store, strings, formulas (file side), calc | `uo-calc` (new crate) | lowest Sheet layer; the calc must not depend on the file format; `uo-calc.md` "Why a crate" |
| workbook model outside the cells, reader, surgical save, save-calc, XfPool | `uo-xlsx` `read`/`save` | the TS `sheet-core` + the styles half of `sheet-calc.ts` |
| `.xls` → OOXML parts | `uo-xlsx` `xls` (lazily loaded `uo-xls.wasm`) | as `uo-pptx` `ppt`; uses `uo-opc` CFB, `uo-drawingml` odraw, `uo-charts` `biff` |
| grid model (cell text, entry, CF incl. `cf-formula.ts` 1:1, table/pivot styles, borders/fills, metrics, geometry) and the viewport display list | `uo-xlsx` `grid` | Sheet-only (reuse rule: a module of the owning crate) |
| drawings and charts in the grid | `uo-dml-render` (`read_drawing_elements`, `emit_shapes`, `special_image`; `uo-dml-render.md` "What Sheet calls") and `uo-charts` | already shared; `uo-xlsx` implements `uo_dml_render::PartSource` over its package |
| editor session, change-set undo | `uo-xlsx` `edit` | as `uo-pptx` `edit` |
| exporters csv/ods/xml2003/html/markdown/pdf (`export/`, 696) | `uo-xlsx` `export` feature, after C5 (**done** 2026-11-25, section "Export (as built)") | not on the viewer path |
| streaming inflate, XML pull reader with the sheet-core grammar | `uo-opc` (`flate::Inflater::stream_*`, `xml::pull`) | shared pieces (none exists today: `uo-opc` streams only deflate, its XML is a tree); C1a adds them |

### T2. The workbook model (feature `read`, frontier C1a)

- `model.ts` (300) and `styles.ts` types are ported as plain Rust structs, mechanically: every TS `?:` is an
  `Option`, booleans the TS always sets are `bool`, string fields are `Box<str>` (attribute texts) or `JsString`
  (cell/user text), every `Map` whose iteration is behaviour is an ordered `Vec` (`Styles.numFmts`: the XfPool's
  first match, `sheet-calc.ts:589`), `Record` key order through `uo_jsnum::object`. The cell fields of
  `Worksheet.rows` are NOT in the model: they are the `uo-calc` store (row attributes: `store::RowMeta`).
- `Worksheet` keeps: merges (A1 texts + the parsed areas), cols, pane, flags, CF (`read-cf.ts`), comments, charts and
  drawing objects (anchors + the element as a subtree of the frame's DOM), chart-sheet view, hyperlinks,
  `sheetFormatPr`, tables, autoFilter, pivots (`read-pivot.ts`), list validations, `ignoredErrors`.
- `Book` (session root): package, `WorkbookModel`, `Styles`, theme/colour context, per sheet the `SheetFrame` and
  the model, the store, the lazily built engine.

### T3. The reader (C1a): streaming, lazy, no DOM of the sheet

The TS reads every worksheet at open (`universal-sheet.ts:584-585`) by decoding the whole part to a string and
parsing it into a recursive DOM (`read.ts:285-305`, `xml.ts:40-140`): 969 MB RSS after giant-1m in Node.

1. **Open** = zip directory, `[Content_Types]`, workbook, workbook rels, styles, theme/indexed colours, the
   shared-string **index** (one pass that records the byte offset of each `<si>`; entries are decoded into the pool
   on demand; the TS decodes all of them, `universal-sheet.ts:560`), and the **active sheet** (`activeTab`) — enough
   for the first viewport.
2. **Worksheet parse** = streaming inflate (new `uo_opc::flate::Inflater` streaming API) → pull tokenizer
   (`uo_opc::xml::pull`) with the sheet-core grammar: closing-tag names are not checked (`xml.ts:100-104`),
   comments/CDATA/PI skipped as `xml.ts:47-64, 106-116`, `\r\n`/`\r` → `\n` in text (`normalizeEol`), attribute
   white-space normalization (`normalizeAttr`), entities as `decodeEntities` (`&#x…;` through `fromCodePoint`, which
   THROWS past U+10FFFF: the open fails, as the TS), the SpreadsheetML main prefix stripped (`xml.ts:142-153`), UTF-8
   decoded per token (equal to decoding the whole text: markup bytes are ASCII and never inside a sequence). The
   bytes before `<sheetData>` and after `</sheetData>` are kept as the **frame** (`SheetFrame.prefix/suffix`,
   typically < 10 KB) and parsed into a `uo_opc::xml` DOM for the model; the `<sheetData>` content goes straight into
   the store row by row (`readRow`/`readCell` rules, `read.ts:573-621`: implicit `r`, `refToRowCol` failure →
   position-derived ref, `t` cast, `parseInt` of `s`, `cm`/`vm` only when all digits, `<f>` attributes, inline
   strings).
3. **Canonical vs extra**: a cell whose `<v>` text equals the canonical print of its parsed value (`numberLiteral`
   for numbers, the decimal of an SST index, `1`/`0`…) stores only lanes; anything else adds a `CellExtra`
   (`uo-calc.md` S2). Rows or cells out of order or duplicated switch the sheet to `FileOrder` (save order kept; the
   lookup keeps the LAST duplicate, as the component's index, `universal-sheet.ts:4226-4231`).
4. **Remaining sheets**: `Book::load_step(budget)` driven by the shell (idle callbacks) or synchronously by anything
   that needs a sheet (tab switch, cross-sheet formula, find in all sheets, save, open-recalc). The open-recalc
   decision (`shouldRecalcOnOpen`, `open-recalc.ts:93-131`) needs every formula: a workbook that is not decided by the
   workbook-level tests (manual / fullCalcOnLoad / forceFullCalc / not Excel / old calcId, lines 95-100) loads all
   sheets before the first recalc, as the TS did at open.
5. **Not parsed at open**: chart XML and drawing elements are parsed when first painted (the TS keeps chart XML raw
   and parses on demand too, `model.ts:340-353`).

### T4. Surgical save (feature `save`, frontier C1b)

- Untouched sheets are not re-serialized (the TS rewrites only `dirtySheets` + the calc's `touched`,
  `universal-sheet.ts:909-928`). A rewritten worksheet is `frame.prefix (patched) + <sheetData>… + frame.suffix
  (patched)`: `<cols>` lives in the prefix, `<mergeCells>` in the suffix, the first `<sheetView>` in the prefix — the
  same string surgery as `updateWorksheetXml`/`replaceMergeCells`/`updateSheetView` (`serialize.ts:138-254`), ported
  1:1 on the frame text.
- `<sheetData>` is generated **streaming from the store into the deflater** (64 KiB buffers, `ZipWriter::stream_*`),
  never as one string: rows ascending (the TS `sort` is stable; `FileOrder` sheets replay the TS order), the
  `rowXml`/`cellXml` rules (`serialize.ts:62-102`: `spans` recomputed, `s … customFormat="1"`, `ht` by `String(n)`,
  `t`, `cm`, `vm`, `<f>` attributes in the TS order, `<is>` with `xml:space`, `t="str"` empty `<v></v>`, 365-only
  errors as `#VALUE!`, `encodeXstring`), the value text from `CellExtra::raw_value` or the canonical print.
- `save-calc.ts` (178: calcChain removal, `calcPr`, `metadata.xml` XLDAPR, defined names) and `calc/save.ts`
  `prepareForSave` (formula attributes, shared children whose anchor vanished, `ca`/`aca`) run before; then the
  XfPool patch of `styles.xml` (`sheet-calc.ts:556-853`, regex surgery ported with the same matching).
- Other parts: copied. Parity is on decompressed bytes (as Write); the package writer may copy unchanged compressed
  entries raw (PERF; not observable).

### T5. `.xls` (feature `xls`, frontier C2)

`sheet-core/src/xls/*` (4,420) → the same in-memory OOXML part bytes as the TS converter, then the normal reader.
Sonnet, closed scope (plan §7 C2). `uo-xls.wasm` is a separate, lazily loaded instance (as `uo-ppt.wasm`).

### T6. The grid model (feature `grid`, frontier C3)

| TS | Rust (`uo_xlsx::grid::…`) | Notes |
|---|---|---|
| `grid-metrics.ts` 75, `glyph-widths.ts` 22 + `glyph-widths-data.ts` 841, `excel-metrics-data.ts` 112, `row-descent-data.ts` 60 | `metrics` | static tables (`&'static`), no cache |
| `cell-text.ts` 190, `number-formats.ts` 81 (+ `uo-numfmt`) | `text` | `layoutCellText`: `####`, General fit, fill/skip, widths from the measurement table |
| `entry.ts` 244, `entry-format.ts` 125, `edit-text.ts` 51, `formula-locale.ts` 35 | `entry` | typed text → value/format/formula (C1 hook for the locale) |
| `cond-format.ts` 438, `cf-formula.ts` 443 (**ported 1:1**, its own evaluator), `cf-icons.ts` 173 | `cf` | per viewport; results memoized per cell with a cap |
| `table-styles.ts` 242 + `table-styles-data.ts` 146, `pivot-styles.ts` 102 | `table_style` (+ `data.rs` generated, `pivot.rs`) | specs per style name once per sheet; the format of a cell on demand (no per-cell maps) |
| `borders.ts` 127, `fills.ts` 96, `spill-border.ts` 11, `grid-layout.ts` 173 | `paint_rules` (+ `paint` for the layers and the border pass) | border conflict per edge, pattern masks, rich lines (the merge index and `bisectLE` were C3a's) |
| `text-metrics.ts` 115 | `measure` | `CellFonts` → a measurement table (two-phase, below) |
| `universal-sheet.ts`: `resolveStyle`, `fitRowHeights` (747-…), `recalcGrid` (1172-1184), `colWidth`/`rowHeight` (1142-1149), geometry helpers, `mergeAt`; `cell-format.ts` `xfIndexAt` | `geometry`, `style` | ≈ 900 lines of private methods |

- **Resolved styles**: one `ResolvedXf` per cellXfs index (font face key, size, colours, fill, border ids,
  alignment, number-format code), built once per workbook and extended when the XfPool adds an xf; a cell resolves to
  `ResolvedXf` + table/pivot layer + CF overlay per viewport.
- **Geometry**: the TS prefix arrays are `Float64Array`s of sequential `acc += size × zoom`
  (`universal-sheet.ts:1172-1184`); an arithmetic shortcut over default rows is not bit-equal. `grid::Geometry`
  stores a checkpoint every 256 entries and replays the same sequential additions inside a block: bit-equal
  `edge(i)` for 8/256 bytes per row; `bisectLE`/`pxToIndex` (`grid-layout.ts:16-90`) binary-search the checkpoints
  then scan one block. Built per sheet and zoom, only for the active sheet (as the TS).
- **Row auto-fit at open** (`fitRowHeights`, `universal-sheet.ts:747-…`, walks every cell): folded column-wise over
  the store's style lanes into per-row maxima (a uniform-style chunk applies once to its rows).
- **Text widths** (T2): the GDI tables (`gdiGlyphFixes`) first, then the shell's measurements of the CSS font
  (`text-metrics.ts:54-99`: `'Hg'` font box, `measureText(ch)` rounded per character, whole-string widths for
  complex scripts); a missing entry makes the emission return `NeedMeasures` (two-phase, as Slides; the table
  persists across frames, so steady scrolling never round-trips).

### T7. The viewport display list (frontier C4)

- **List format**: the Slides canvas-IR list (`schema/slides.uos` `SlidesList`, same codec, same TS painter in
  `uo-wasm/js`) — the Sheet paint is a subset of it (`fillRect`, paths, clip, stroke, line dash, linear gradients for
  data bars, pattern fills, `drawImage` for pictures, `save`/`restore`/`translate`/`scale` for RTL). Two new items
  (record `uo-render.md` "Sheet extensions"):
  - `SheetFont(FontRef + italic)`: sets `ctx.font` to the CellFont string `${italic}${400|700} ${ppem}px ${stack}`
    (`text-metrics.ts:58`, `universal-sheet.ts:733`), the stack built by the shell's `FontResolver` (T2);
  - `GlyphRun { text, x, y, advances, min_x, max_x, complex, mirrored }`: the painter replays `drawCellText`
    (`text-metrics.ts:104-130`: one `fillText(ch, cx, y)` per non-space character at integer advances, one
    whole-string `fillText` for complex scripts, the RTL un-mirroring) — one item per text piece instead of one
    `FillText` per glyph (≈ 8,000 items per 1080p viewport otherwise). Op-stream parity is checked after expansion.
- **Emission** follows `paint`/`paintRegion` (`universal-sheet.ts:3222-3261, 3390-…`): up to four regions (frozen
  panes), grid lines first, three phases (fills, texts with overflow, borders + markers), merges crossing the split,
  then drawings/charts (`paintDrawings` 3569: `uo_dml_render::emit_shapes` per anchored object, `uo_charts` for
  charts, form controls as Sheet items), filter arrows, comment indicators, headers (`paintHeaders` 4050), selection
  (`paintSelection` 4003; the selection comes with the request). Scrollbars and the empty-state text stay shell.
- **Per-frame work is viewport-only**: gather the visible columns' chunks into a row-major block, resolve styles, CF
  and tables only for those cells, emit. Scratch buffers are reused across frames (≤ 64 KiB allocated per frame after
  warm-up). Tile caching of lists across scroll steps is evolution after M5 (measured).
- **What crosses the wasm boundary per viewport**: in, the `ViewportRequest` (≈ 64 B); out, the encoded list (budget
  ≤ 48 KiB at 1080p, ≤ 192 KiB at 4K) and, only when a font or zoom is new, one `NeedMeasures` round trip. No cell
  data, no change lists (`uo_calc::engine::Changes` is a per-sheet rectangle + count). Hyperlinks: Write's scheme
  filter (listed).

### T8. Editor session and undo (feature `edit`, frontier C5)

- No bridge: `Session { book: Book, history, … }`; `edit(sheet, col, row, text)` = `entry::parse`
  (`sheet-calc.ts:144-195`) → XfPool derive → `Engine::set_cell(&mut store)` → `calculate` → formula format hint
  (`inferFormulaFormat`) → `Changes`. Bar text, copy text, value text (`sheet-calc.ts:268-381`) are queries on the
  store + engine.
- **Undo = the TS change set**, not a store snapshot (`universal-sheet.ts:1900-2040`): per touched cell the edit
  text + style + existence, restored by RE-ENTERING the text through the same `edit` path (formats and xfs follow the
  same derivation), plus `StructSnap` for cols/rows/merges/panes/grid (`universal-sheet.ts:1968-1983, 4439-4452`).
  100 steps (`UNDO_LIMIT`, 4431) + a byte cap (new; 64 MiB wasm32 / 1 GiB native since SH5, oldest dropped first). Plan
  §7's "snapshot undo" is corrected: a snapshot of a 1M-cell store would cost what the change set avoids.
- `addSheet` re-saves and reopens the package (`universal-sheet.ts:2118-2122`): kept (the store is rebuilt by the
  reader).
- Extraction first (C5a): the edit operations are private methods of the 4,593-line element; they are captured by
  scripts driven in Chromium (or the fake DOM) before the port (plan §7 C5).

### T9. Frontiers (track C; models per `SKILL.md`)

| # | Scope | Model | Closed scope | Needs |
|---|---|---|---|---|
| C1a (**done** 2026-11-24, section "C1a — as built") | `read`: model types, package, workbook/styles/theme/SST index, streaming worksheet → store, frame, CF/pivot/table/comments/hyperlinks/drawing-anchor/chart-data readers; `uo-opc` streaming inflate + pull reader | Sonnet | **yes** (this section + `uo-calc.md` S) | S0 |
| C1b (**done** 2026-11-24, section "C1b — as built") | `save`: frame surgery, streamed `<sheetData>`, save-calc, `prepareForSave` glue, XfPool + patch | Sonnet | **yes** | C1a, A5 (save rules) |
| C2 (**done** 2026-11-24, section "C2 — as built") | `xls`: BIFF → OOXML parts | Sonnet | **yes** | C1a |
| C3a (**done** 2026-11-24, section "C3a — as built") | `grid`: metrics, cell text, entry/entry-format/edit-text, geometry, resolved styles, row auto-fit | Sonnet | **yes** | C1a |
| C3b (**done** 2026-11-24, section "C3b — as built") | CF: `cond-format.ts` + `cf-formula.ts` (1:1) + `cf-icons.ts` | **Opus** (formula evaluation) | yes | C1a, A2 |
| C3c (**done** 2026-11-24, section "C3c — as built") | table/pivot styles, borders, fills, spill border, grid-layout helpers | Sonnet | **yes** | C3a |
| C4 (**done** 2026-11-24: section "C4 — as built" and its completion C4b, section "C4b — as built": drawings, charts, form controls, chart sheets, open-recalc in the lazily loaded `uo-sheet-calc.wasm`, camera, dropdown, budgets) | viewport emission + `SheetFont`/`GlyphRun` (uo-render) + drawings/charts hookup + `<universal-sheet engine="rust">` read path + `uo-sheet.wasm` + viewer harness | Sonnet (Opus review of the emission order) | yes | C3*, A5, B4 (done) |
| C5a (**done** 2026-11-24, section "C5a — as built") | extraction of the edit operations into capture scripts | Sonnet | yes | C4 |
| C5b (**done** 2026-11-24, section "C5b — as built") | session, change-set undo, routing, editor harness, `uo-sheet-editor.wasm` | Sonnet; session core reviewed by Opus (run on Opus 5.5) | yes | C5a, C1b |

Order: S0 → C1a → (C1b ∥ C2 ∥ C3a) → (C3b ∥ C3c) → C4 → C5a → C5b, inside the ≤ 3-agent cap shared with track A.

### T10. Parity (captures)

| Capture | TS entry | Compared |
|---|---|---|
| Model JSON | `readWorkbook`, `readStyles`, `readTheme`, `readWorksheet` minus `rows` | canonical JSON, keys sorted (§14 rule), `Record`-order sites as facets |
| Store facet | the sheet-core model's rows (`uo-calc.md` "Parity") | per cell |
| Save bytes | `saveXlsx` after scripted edits | every part, decompressed, exact |
| `.xls` | the converter's in-memory parts | every part's bytes |
| Cell text | `layoutCellText` with its measurement log | text pieces, x, colour by bits |
| CF | `CfEngine` results per cell over generated CF workbooks | per cell |
| Viewport op stream | a recording context over `paint()` (frozen panes, zoom, RTL, merges, CF, tables, drawings) | canonical op stream after `GlyphRun` expansion; Chromium pixels second |
| Editor | scripted edits + undo/redo (C5a) | save bytes + store facet after each step |

Corpus: the 7 committed workbooks (`sheet/samples`) + the seeded workbook generator of plan §4.3 + generated `.xls`
(Excel COM), open fonts only.

### T10a. Captures (harnesses built 2026-11-24)

Scripts in `core/crates/uo-xlsx/js/` (Node only; no Office, no browser window). The frozen TS runs headless: the
real `<universal-sheet>` element on the fake DOM of the TS's own editing tests (`write/test-support/fake-dom.ts`),
bundled from the TS sources by `harness/build-harness.mjs` (esbuild of the frozen checkout, the aliases of its
`build:demo`; `vitest` → `harness/vitest-shim.mjs`) into `core/target/sheet-cap/harness/`. Host injection (C1):
`TZ=UTC`, `Date` frozen at 2025-01-15 12:00 UTC, `Math.random` = a seeded xorshift32 recorded in call order.
Captures are deterministic (two runs give identical files, checked). The calc groups (bank, calc-traps, calc-tests,
calc-order) are in `uo-calc.md` "Captures".

| Group | Command | Committed (CI) | Local run | Covers |
|---|---|---|---|---|
| workbook generator | `node core/crates/uo-xlsx/js/gen-workbooks.mjs --gen x1` (`--check`: committed == regenerated; `--stats`; `--heavy <rows>`) | `tests/captures/workbooks/x1/`: 30 `.xlsx`, 291 KiB; every feature in ≥ 5 workbooks | `--gen x1-big` (400 workbooks, ≤ 120 rows, ≤ 4 sheets) into `core/target/sheet-cap` | seeded (xorshift32), byte-stable; features: styles, numFmt (custom + built-in), CF (cellIs, 2/3-colour scales, data bar, icon sets, expression, top10, duplicates, containsText), merges, frozen panes, defined names (global, local, `_xlnm.Print_Area`, undefined name), tables + structured refs, cross-sheet formulas (quoted non-ASCII names), shared formulas, CSE arrays, spills + `metadata.xml` (and a `#SPILL!` blocker), volatiles, cycles (+ iterative calcPr), drawings (shape) and a bar chart, rich SST runs, inline strings, non-canonical `<v>` (`1.50`, `1E3`, ` 7`, `-0`, `Infinity`, `0x10`…), rows/cells out of order and duplicated, `<c r>` on another `<row r>` (SH1), cells/rows without `r`, errors, booleans, dates (+ date1904), hidden rows/cols, widths/heights, formula cached values (absent, stale, typed, `ca`), calcPr variants (old calcId, fullCalcOnLoad, manual, forceFullCalc, none), astral/combining/lone-surrogate entities, columns past Z. `CALC_CLASSES`/`buildCalcHeavy`: the benchmark workbooks |
| `sheet-x1` | `node core/crates/uo-xlsx/js/capture-sheet.mjs --gen x1 --workbooks core/crates/uo-xlsx/tests/captures/workbooks/x1` | `sheet-x1.capture` 99 KiB + `.side.gz` 550 KiB (30 workbooks, 8 edit steps each) | `--gen x1-big --out core/target/sheet-cap/sheet-x1-big.capture`: 400 workbooks in 91 s, 1.4 MiB + 25 MiB sidecar (2026-11-24; no part XML unless `--parts`) | model JSON with sorted keys (`readWorkbook`, `readStyles`, theme, `readSharedStrings`, each `readWorksheet` minus rows), the store facet per sheet (component index rule: `<row r>` row, last duplicate wins) + file order + row metadata, the open-recalc plan (17 full / 4 none / 9 partial in x1), evaluation order + RAND values + `circular` + `internalErrors` of the open, engine values, the model after the open's write-back, display text per sheet (`debugCellDisplays`, the Range.Text equivalent), surgical save after a no-op (decompressed part digests + the changed parts' XML in the sidecar), and 8 seeded edit steps through the element's public API (text and formula entry in pt-BR, font, number format, borders, fill, merge, fill down/right, clear, freeze, width, hide, replaceAll, autoSum, copy/paste, undo, redo, recalculate) with the order/RAND/save/display after each |
| `sheet-samples` | `node --max-old-space-size=8192 core/crates/uo-xlsx/js/capture-sheet.mjs --samples` | `sheet-samples.capture` 18 KiB + `.side.gz` 232 KiB (7 samples; giant-1m 7.8 s, giant-200k 1.9 s) | — | the same facets; for giant-1m/giant-200k the digests cover every cell but the sidecars keep the first 200 rows (store, display of A1:AN200) and no edit steps |
| `sheet-cf` (C3b) | `node core/crates/uo-xlsx/js/capture-cf.mjs` (`--write-workbooks` rewrites `workbooks/cf1`) | `sheet-cf.capture` 6.5 KiB + `.side.gz` 42 KiB; `workbooks/cf1/` 40 `.xlsx`, 200 KiB | `--big`: 300 `cf-big` + 400 `x1-big` → `core/target/sheet-cap/cf-big.capture` (5 s) | per CF sheet the `CfResult` of every cell of its ranges, `evalFormula` traps + 3,000 seeded formulas, icon/bar canvas calls ("C3b — as built") |
| `sheet-paint` (C3c) | `node core/crates/uo-xlsx/js/capture-paint.mjs` (`--write-workbooks` rewrites `workbooks/paint1`; `--lines` keeps the border/display lines) | `sheet-paint.capture` 35 KiB + `.side.gz` 188 KiB; `workbooks/paint1/` 14 `.xlsx`, 218 KiB | `--big`: 160 `paint-big` + 400 `x1-big` → `core/target/sheet-cap/paint-big.capture` (15 s) | per sheet the table layer, filters, resolved specs, final `styleAt`, `paintCellFill`/`paintDiagonals` calls, the `fillRect`s of the real `paintGridBorders`, displays through `styleAt`; the pure helpers ("C3c — as built") |
| `--dir <folder>` | `capture-sheet.mjs --dir <folder>` | — | any folder (the `.xls` hook) | the same facets over arbitrary files |

Not captured here, and why: `.xls` (captured by frontier C2 with `js/capture-xls.mjs`, section "C2 — as built"; the generator writes `.xlsx` only and Excel refuses its hostile workbooks, hence the `xls1` group); the
viewport op stream (frontier C4: a recording context over `paint()` → `paintRegion`, `universal-sheet.ts:3257-3260`,
and `renderRegionToCanvas`, 3340); fonts outside the measured GDI tables (the fake canvas measures 0, so families the
component would measure in the browser — `mdwFromCanvas` — get the table fallback here; open fonts only in the
committed groups); the async font loading of the element (never awaited by the capture); copy/paste through the OS
clipboard (the script uses the element's internal clipboard); Excel's own recalculation of the generated workbooks
(`xl-calc.ps1`, needs COM).

### T11. JS traps (Sheet side; the calc's are in `uo-calc.md`)

| Site | Trap | Helper |
|---|---|---|
| `refToRowCol` (`model.ts:531-538`): `/([A-Z]+)(\d+)/` unanchored, `parseInt` of the row | `$A$1`, `A1B2`, lowercase refs | hand matcher, `uo_jsnum::parse` |
| `parseInt(s)`/`parseFloat(ht)` (`read.ts:575-584, 604`) | NaN printed back as `NaN` by the save | `CellExtra::raw_style`, `uo_jsnum::format` |
| `decodeEntities` (`xml.ts:18-24`) | `fromCodePoint` throws past U+10FFFF; lone surrogates from `&#xD800;` | the pull reader's decision table |
| `String(row.height)` in the save (`serialize.ts:96`) | shortest digits | `uo_jsnum::format` |
| `Math.round` in geometry (`universal-sheet.ts:3417-3421`) | half toward +∞ | `uo_jsnum::math` |
| glyph loop `for (const ch of s)` (`text-metrics.ts:115, 125`) | code points, not units | `uo_text::utf16` |
| `toLocaleLowerCase()` of find (`universal-sheet.ts:2867-2869`) | host locale | root mapping (SH2) |
| CF `each` / replace-all iterating `Map` insertion order (`universal-sheet.ts:4205, 2964`) | order of created rows/cells | order-insensitive (values only); declared, checked by the CF facet |

### T12. Memory (M1–M5) and the M2 soak

M5 caps (Sheet side):

| TS cache | Rust | Cap |
|---|---|---|
| `rowMapCache` (`universal-sheet.ts:241`) | gone (the store is the index) | — |
| `CellFonts.cache` (`text-metrics.ts:34`) + per-font advances | measurement table | 64 fonts × 4,096 characters, cleared on font-set change |
| `cond-format.ts:109` `memo` (per cell, unbounded per sheet) | CF memo | 65,536 cells per sheet (open-addressing table, slot replaced when full; C3b-5) |
| `cf-formula.ts:162` parse cache | `cf` | none: each rule's formulas are compiled once at build (C3b-1); 16,384 rules per sheet |
| `table-styles.ts:49` (WeakMap per `Styles`) | per `Styles` | 256 specs |
| `fills.ts:26` `tileCache` | shell | 64 tiles |
| `chartCache` (`universal-sheet.ts:3528`) | per book | 32 models |
| `drawings.ts:198` `parsed` | per book | 256 objects, LRU |
| `ignoreRects` (`universal-sheet.ts:725`) | per sheet | the sheet's `ignoredErrors` |
| SST entries | data (decoded on demand) | `uo-calc` `Limits` |
| geometry | active sheet × zoom | 1 |
| viewport lists | per view | 2 retained, scratch reused |
| `History` | session | 100 steps + byte cap |

**M1**: open (ok and each error), `load_step`, save, `.xls` convert, every grid query, `emit_viewport` (both phases),
every editor operation + undo/redo — live bytes back after `clear_caches`. **M2 soak (giant-1m, plan §10):** open →
1,000 frames of scrolling (smooth steps, page jumps, zoom changes every 100, a frozen pane toggled every 250), live
bytes sampled every 50 frames: flat after warm-up (the measurement table stops growing), 0 B retained per frame; then
1,000 edits (number, text, formula `=A1*2`, a spilling `=SEQUENCE(5)`, clear, paste of 10×10, undo/redo every 10),
sampled every 50: flat except the history, which is capped; after `clear_caches` and drop, back to the initial
value. In wasm, `memory.buffer.byteLength` stops growing after warm-up. **iOS budget**: peak wasm memory ≤ 64 MiB for
the giant-1m viewer session, ≤ 96 MiB with the 1,000 edits. **M3**: the budgets of T13. **M4**: `Book`, `Session`,
encoded lists, measurement tables: 10,000 × create/drop on both bindings.

### T13. Performance budgets and benchmarks (PERF)

Baselines measured 2026-11-24 (frozen TS in Node 24, this machine, `--expose-gc`): giant-1m read 1.05–1.39 s + cell
index 0.11 s (+ engine 0.56 s when built), retained 228 MB, RSS 969 MB; giant-200k read 0.31 s, retained 52.6 MB,
RSS 377 MB. The browser baselines (open to first paint, scroll frame, edit latency in Chromium) are recorded by the
C4/C5 harness first.

| Benchmark (frontier) | Budget | Fail |
|---|---|---|
| giant-1m open → first viewport list (C1a, C4) | ≤ 250 ms native, ≤ 500 ms wasm; peak live ≤ input + 24 MiB; retained ≤ 8 MiB | > 1.10× previous record, or slower than TS |
| giant-200k open → first list | ≤ 60 ms native / 120 ms wasm; retained ≤ 4 MiB | same |
| load all sheets of a generated 20-sheet workbook (C1a) | ≤ 0.3× TS read | > 1.0× TS |
| save after one edit, giant-1m (C1b) | ≤ 400 ms native / 800 ms wasm; peak ≤ output + 16 MiB | > 1.0× TS |
| `.xls` conversion (C2) | ≤ 0.5× TS | > 1.0× TS |
| cell text layout, 100k cells (C3a); CF over 1M cells with a colour scale + a formula rule, per viewport (C3b) | ≤ 0.5× TS | > 1.0× TS |
| viewport emission 1080p / 4K (C4) | ≤ 1 ms / 4 ms native, ≤ 2.5 ms / 8 ms wasm; ≤ 48 / 192 KiB | > 1.10× previous |
| scroll frame total in Chromium (emit + decode + paint), 1080p (C4) | ≤ 8 ms p95 and ≤ the TS `paint()` | slower than TS |
| edit latency (entry → store → list ready), giant-1m (C5) | ≤ 16 ms p95 wasm | slower than TS |
| paste 10k cells / fill 100k / replace-all 1M / undo of each (C5) | ≤ 0.5× TS | > 1.0× TS |

Harness: `tools/bench/speed/run.mjs` `sheet` suite (TS frozen dist × rust-core native/wasm, Node and Chromium),
results in this record per frontier; a frontier does not close with a failing row unless the maintainer approves it.

**TS baseline, sheet suite (measured 2026-11-24, the numbers to beat).** `node core/tools/bench/speed/sheet.mjs`
(built beside `run.mjs`, which is docx-specific; TS only today, the rust-core engines join per frontier), frozen TS
`5332dbfa`, Node 24.15, each scenario in its own `--expose-gc` process, 1 warm-up + 3 rounds, medians; retained = heap
after GC with the result alive minus before. Results: `core/tools/bench/speed/results/sheet-ts-2026-11-24.{json,md}`;
the calc classes are in `uo-calc.md` "TS baseline".

| Scenario | Workbook | ms (median / min) | Retained MB | RSS MB after |
|---|---|---|---|---|
| open, sheet-core read (every part, every sheet) | giant-1m (1M cells) | **994** / 911 | 125 | 1,075 |
| | giant-200k | **212** / 209 | 27.2 | 397 |
| | calc-heavy-20k (129k cells, 49k formulas) | **176** / 166 | 19.3 | 334 |
| open, the `<universal-sheet>` element (`loadXlsx`: model, index, geometry, open-recalc) | giant-1m | **1,524** / 1,475 | 686 | 1,949 |
| | giant-200k | **394** / 343 | 150 | 610 |
| | calc-heavy-20k | **1,330** / 1,321 | 352 | 828 |
| save after one edit (`saveXlsx`, surgical) | giant-1m | **997** / 993 | — | 1,120 |
| | giant-200k | **214** | — | 469 |
| edit latency (`setActiveCellText`, engine built), calc-heavy-20k | head of a 20k chain | p50 **604**, p95 611 | — | 513 |
| | isolated cell | p50 **1.7**, p95 4.1 | — | — |

The element builds the calc engine at open on both giants (their open-recalc plan is `full`: the files do not pass
the "saved by a recent Excel" tests of `open-recalc.ts`), which is why its retained heap (686 B/cell on giant-1m) is
far above the 239 B/cell of S1 in `uo-calc.md` (model + index + engine only).

### T14. Security and fuzz

Limits: `uo_opc::Limits` (zip bombs, part sizes), `uo_calc::store::Limits` (cells, sheets, formulas, strings),
`book::ReadLimits` (sheets, nesting depth with an explicit stack instead of the TS recursion), CF rules, merges,
drawing objects, history bytes. Fuzz: `xlsx_read` (built in C1a, `core/fuzz/src/xlsx_read.rs`: package bytes, or one mutated part in a minimal package → open + load all + every shared string + a viewport; the plan's `xlsx_open`), `xlsx_sheetdata`
(structure-aware mutation of `<sheetData>`: order, duplicates, refs, types, values, entities), `xlsx_roundtrip` (open
→ random edits → save → reopen: store facet equal), `xls_read` (built in C2), `cf_formula`, plus `uo-calc`'s targets.

### T15. Wasm split (plan §9 budgets)

| Module | Contents | Budget (gzip) |
|---|---|---|
| `uo-sheet.wasm` | `uo-xlsx` read + grid, `uo-calc` (open-recalc needs it), `uo-numfmt`, `uo-dml-render`, `uo-charts`, the uo-render Slides+Sheet encoder | ≤ 1.6 MB |
| `uo-sheet-editor.wasm` | the above + save + edit + exporters | ≤ 3.5 MB |
| `uo-xls.wasm` | `.xls` → parts (lazily loaded, separate instance) | not in the viewer budget |

### T16. Questions for the M5 gate (batched; SH1, SH2, SH4 in `uo-calc.md`)

- SH3: `uo-sheet.wasm` holds the calc for the open-recalc rule; if it exceeds 1.6 MB gzip, load the calc lazily
  (fetched only when the open plan is not `none` or at the first edit) or raise the budget? **Measured in C4b**: with the calc the
  module is 2.04 MB gzip (over), so C4b built the lazy variant (C4b-7; viewer 1.39 MB gzip); the question left for the gate is whether
  showing the file's values until the calc module arrives is acceptable (the TS recalculates before the first paint).
  **Excel (2026-11-24)**: with automatic calculation the open returns after the recalculation (cached values never exposed); only
  with manual calculation set before the open does Excel show the file's values: "Excel oracle for the M3/M5 questions" (SH3).
  **Resolved (2026-11-24)**: decided by the maintainer (no stale frame in automatic mode; manual shows the file's values; the
  no-recalc path not slower), options measured and built: "SH3/SH6 — as built" (option c with the editor module as the calc module).
- SH5: the history byte cap (64 MiB wasm32 / 1 GiB native since SH5, oldest steps dropped) on top of the 100 steps — accept?
  **Excel (2026-11-24)**: 100 levels (registry default, `UndoHistory` absent); nothing else is observable through COM (automation never
  enters the undo stack): "Excel oracle for the M3/M5 questions" (SH5).
  **Resolved (2026-11-24)**: decided by the maintainer after "Excel as the reference for SH4/SH5" (100 steps, native cap 1 GiB, wasm32
  64 MiB, the newest step always kept, no prompt) and built with compact steps (≈ 5 B per cell instead of ≈ 130; the wasm32 cap now
  holds ≈ 13M cells of bulk history): "SH5 — compact undo (as built)".
- SH6: `uo-xls.wasm` as a separate lazily loaded instance (the same question as Slides' SP4) — accept?
  **Resolved (2026-11-24)**: approved by the maintainer and built: "SH3/SH6 — as built" (`uo-xls.wasm`, 314 KB gzip).


---

## C1a — as built (2026-11-24, Sonnet 5.5)

Frontier C1a of T9: the reader (feature `read`) and its two shared pieces in `uo-opc`. The default build (no feature) is the
writer, byte for byte as before (`grid-xlsx` pins it: the four writer files are untouched; `lib.rs` gains one `cfg`ed
module line, `Cargo.toml` the features and an example with `required-features`). Everything below was verified against the
frozen TS (`ts-ref-092` at `5332dbfa`) through the captures of T10a.

### Code

| Piece | Where | TS source |
|---|---|---|
| Streaming inflate | `uo-opc` `flate::Inflater` (resumable, 43 KiB of state), `Package::stream_part` → `PartStream::next_chunk` (64 KiB pieces, part cap and total counted, declared size truncates) | `fflate` `unzipSync` |
| XML pull tokenizer | `uo-opc` `xml::pull` (`Pull::feed`, `Token`, `StartTag::attrs`, `decode_text`/`decode_attr`/`decode_cdata` to UTF-16, `is_plain`) | `sheet-core/src/xml.ts` |
| Model types | `read/model.rs` (`Workbook`, `Styles`, `Theme`, `Worksheet`, `CondRule`, `DrawingObject`, `TableInfo`, `PivotInfo`, `XEl`…) | `model.ts`, `styles.ts`, `theme.ts` |
| Workbook, rels, external links, dynamic-array `cm` | `read/workbook.rs` | `read.ts:59-217`, `package.ts` helpers |
| Theme, indexed palette, `resolveColorEl`, `applyTint` (Windows integer HLS) | `read/theme.rs` | `theme.ts` |
| Styles, dxf, fills, borders | `read/styles.rs` | `styles.ts` |
| Shared strings: element tree from tokens (`MEl`/`MiniBuilder`), `readSharedStringEntry`, run properties table, the INDEX | `read/sst.rs` | `read.ts:21-34, 219-282` |
| Conditional formats (classic + x14) | `read/cf.rs` | `read-cf.ts` |
| Drawing: anchors, charts (raw XML kept), objects as `XEl`, OLE previews, form controls | `read/drawing.rs` | `drawing.ts` |
| Worksheet minus rows: merges, cols, pane, flags, hyperlinks, comments, tables, pivots, validations, autofilter, chart-sheet view | `read/sheet.rs` | `read.ts:285-571`, `read-pivot.ts` |
| Streaming `<sheetData>` → store | `read/stream.rs` (`read_sheet`) | `read.ts:573-635` |
| `Book` (open, active sheet first, `load_sheet`/`load_step`/`load_all`, `resolve_sst`) | `book.rs` | `universal-sheet.ts` open path |
| Canonical JSON of the model (feature `facet`) | `read/facet.rs` | `canon-json.mjs` |

### How a worksheet is read

`Package::stream_part` inflates 64 KiB at a time, `Pull` tokenizes, a `Sink` state machine (depth-tracked, no stack of
elements) takes `<row>`/`<c>`/`<v>`/`<f>`/`<is>` and feeds `SheetLoader` directly. The bytes before `<sheetData` and after
`</sheetData>` are collected raw (the frame); the part is never held whole and no tree of it exists. After the stream the
frame (prefix + the original `<sheetData…/>` tag + suffix) is parsed with the DOM reader for the sheet model. A canonical
cell (plain number, `1`/`0`, error text, shared-string index; no formula, no `<is>`, no `cm`/`vm`, `s` an integer, `r`
absent or equal to the position) takes `SheetLoader::cell_raw` (lanes only: no `String`, no allocation); everything else
builds a `FileCell`. `<is><t>text</t></is>` has a fast shape without an element tree; anything else under `<is>` builds the
`MEl` tree (replaying what the fast shape had seen). `Book::open` reads package, workbook, styles, theme, the SST index
and the active sheet; other sheets load on demand.

### Decisions (declared; the observable model equals the TS on every capture)

| Id | Decision |
|---|---|
| C1a-1 | **Lazy package**: entries inflate when read. The TS `unzipSync` inflates every entry at load, so a damaged unrelated entry fails the TS open; here it fails when that part is read. |
| C1a-2 | **Streaming inflate = `miniz_oxide`'s `InflateState`**, not the fflate port (that port is whole-buffer). Same bytes (differential test, any piece sizes); on a damaged stream the error comes where the damage is, not before the first byte; a declared size truncates, as `inflate_raw`. |
| C1a-3 | Texts of cells, inline strings and shared strings are UTF-16 (`JsString`): `&#xD800;` stays a lone surrogate (tested against the capture). Strings of the model read through the `uo-opc` DOM (sheet names, attributes, formulas of CF…) are UTF-8: a lone-surrogate reference there reads as U+FFFD (the existing lenient DOM's declared deviation; no capture exercises it). |
| C1a-4 | Numbers the TS gets from `parseInt`/`parseFloat` are `f64` in the model (NaN kept, printed `{"$num":"NaN"}`); `?:` booleans the TS sets only when true are `bool`; lists it sets only when non-empty are `Vec`s. |
| C1a-5 | Drawing objects, theme fill styles and OLE/control pictures are owned `XEl` trees (T2 said "a subtree of the frame's DOM": the frame's DOM is dropped after the model is read, which keeps the 8 MiB retention). |
| C1a-6 | **Cells outside A1:XFD1048576 are dropped and counted** (`Book::dropped_cells`; S0-8: the store refuses them; the TS model keeps them). A `<row r>` past 1,048,576 drops its cells. |
| C1a-7 | `load_step(budget)` loads whole sheets: the step ends after the sheet that crossed the budget. `SheetLoad::Streaming` is reserved (resuming inside a sheet needs the loader's state to outlive the borrow of the store). |
| C1a-8 | `RowMeta.spans` goes in as the empty-string placeholder while streaming (the loader borrows the store, so the pool is out of reach) and is patched after the sheet (`patch_spans`, distinct strings interned once, both holders of a `FileOrder` sheet patched). **Proposal for uo-calc (not applied: another agent works there)**: `SheetLoader::strings(&mut self) -> &mut StrPool` or `row_with_spans(row, meta, Option<JsStr>)`; then the patch goes away. |
| C1a-9 | The shared-string INDEX records `[start, end)` of each `<si>` in the decompressed part; the part's bytes stay in the package (`Package::find` keeps what it inflates) and entries decode on demand by pulling the slice. Retained cost: the decompressed part, not a decoded copy. |
| C1a-10 | `SheetFrame` gains `data_name`, `data_attrs`, `has_sheet_data`, `data_self_closing`: `prefix` is the text before the `<sheetData` TAG, whose qualified name is `data_name` (with the feature `save` or `export` the frame has no prefix, C1b-1). Trailing content after `</sheetData>` is validated by the frame's DOM parse only. |
| C1a-11 | Limits added to `ReadLimits`: `max_shared_strings` (8 Mi native / 2 Mi wasm32; the index costs 8 B and the store's table 16 B per entry) and `max_cell_text` (4 MiB of bytes of one `<v>`, `<f>` or `<is>`; Excel holds 32,767 characters). The pull tokenizer's pending token is capped by the latter. |
| C1a-12 | **Not ported: `chart-data.ts` (333 lines).** It is not on `readWorksheet`'s path: the TS keeps the chart XML raw (`DrawingChart.chartXml`, kept here the same way) and the chart engine parses it on first paint (T3.5). Frontier C4 calls `uo-charts`' own parser. |
| C1a-13 | Open-recalc (`shouldRecalcOnOpen`, the `plan` facet) is not here: it needs every formula and the calc (C1b/A5). |

### Parity (`cargo test -p uo-xlsx --features facet --test read_parity`)

Per workbook: `read`, `wb`, `styles`, `theme`, `sst` (every entry decoded, rich runs and `rPr` included), `sheets`, and per
worksheet `ws<i>` (the whole model minus rows, canonical JSON, sorted keys), `st<i>` (the store facet of every cell),
`fo<i>` (file order), `rw<i>` (row attributes).

| Run | Input | Result |
|---|---|---|
| CI (`x1_model_and_store`) | the 30 committed generated workbooks: 65 sheets, 6,510 cells | 440 facets equal, **0 mismatches** |
| CI (`samples_model_and_store`) | 5 samples (giants skipped) | 106 equal, **0 mismatches** |
| `UO_XLSX_BIG=1` (release, 1 s) | + `giant-1m` and `giant-200k`: 7 workbooks, 21 sheets, **1,200,304 cells** | 126 equal, **0 mismatches** |

All of it passed at the first complete run (no round with the parity verifier: the harness was built beside the port; the
corrections found afterwards were performance and limits, below). Hand-made corners that no capture reaches are
`tests/read_hostile.rs`: `x:`-prefixed SpreadsheetML + BOM, `<c>` without `r`, CDATA in `<v>`, `_x0042_`, trimming and
`xml:space`, `&#xD800;`, `&#13;`, the `<is>` shapes (two `<t>`, nested elements, runs), a cell past XFD, a row past 1,048,576,
`$C$1` (no reference: the position after the previous cell), duplicates (last wins) and the file order. Not captured: `.xls`
(C2), the open-recalc plan, the viewport.

### Memory (`tests/read_memory.rs`, `uo-alloc` counting allocator)

| Gate | Result |
|---|---|
| M1 | open + load every sheet + decode every shared string + drop: live bytes back to exact zero for the 30 x1 workbooks and 5 samples; 72 damaged packages (truncated, bit-flipped) leave nothing behind (some are refused, some open) |
| M2 | open/drop of one workbook, 300 times: flat at tolerance 0 B |
| M3 (release, `UO_XLSX_BIG=1`) | **giant-1m: retained 4,494,708 B = 4.49 B/cell = the store's lanes (4,485,184) + 9,524 B** (frames, model, indexes); peak above start 5.11 MB; 12.3 MB allocated in total. giant-200k: retained 2,327,815 B (11.6 B/cell, strings pool included), peak 2.66 MB. 20-sheet workbook (840k cells): retained 13.2 MB (lanes 12.7 MB), peak 13.7 MB |

### Performance (native, i5-14600KF, release, medians of 5; `examples/read_bench.rs`; TS = the baseline of T13)

| Benchmark (T13 row) | Budget | TS | Rust | Verdict |
|---|---|---|---|---|
| giant-1m: open (zip, workbook, styles, theme, SST index, active sheet streamed) → first viewport gather (45×15: 5 µs) | ≤ 250 ms native, ≤ 500 ms wasm; peak ≤ input + 24 MiB; retained ≤ 8 MiB | 994 ms | **162 ms** (158–165); peak above start 5.1 MB; retained 4.49 MB | within (6.1× faster than TS); wasm not measured |
| giant-200k (28,000 inline strings, styles) | ≤ 60 ms native, ≤ 120 wasm; retained ≤ 4 MiB | 212 ms | **49.2 ms**; retained 2.33 MB | within (4.3×); wasm not measured |
| 20 generated sheets × 3,000 rows × 14 cols (840k cells, numbers/shared/inline/styled, formulas), load all (`js/bench-20sheets.mjs`) | ≤ 0.3× TS | 976 ms | **242 ms = 0.25×** | within (thin margin) |

Phases of `giant-1m`'s worksheet (31.7 MB inflated, 5.02 M tokens): inflate alone 15 ms, inflate + tokenize 68 ms, the rest
(attribute parse, lanes, store fill) ≈ 90 ms. History of the numbers (the 10% rule starts here): first version 282 ms /
101 ms; allocation-free cell references and `s`/`t` fast paths: 159 / 60 ms; `<is><t>` without an element tree: 162 / 49 ms
(giant-200k allocated 34 MB before, now a fraction).

### Security and fuzz

`tests/read_hostile.rs`: 20,000 nested elements in a cell → `Limit XmlDepth` (explicit stack, no recursion anywhere); 5,000 in
`styles.xml` → the DOM's depth limit; 5,000 `<si/>` over `max_shared_strings` → `Limit`; 300 KB and 10,000 CDATA pieces over
`max_cell_text` → `Limit`; a 64 MiB part of spaces under a 4 MiB cap → `Limit` with a peak of 8.5 MB (the pending text token
with its doubling; the part is never allocated); damaged XML, a bad character reference, no workbook part, junk zip → typed
errors. `uo-opc/tests/stream_part.rs`: the `Inflater` equals `inflate_raw` for any input/output piece size (stored, fixed and
dynamic blocks, 0 to 300 KB), truncated and garbage streams are `Corrupt`, `stream_part` equals `part`, the part cap and the
total are enforced, a bomb stops at the cap. Fuzz target **`xlsx_read`** (`core/fuzz/src/xlsx_read.rs`): the stable fallback driver (`cargo run --release --no-default-features --features fallback --bin fallback -- --secs 170 xlsx_read`, 127 seeds: the 30 generated workbooks as packages and as single parts, the minimal package and hostile corners): **5,431,605 executions in 170 s, 0 crashes, slowest input 6.6 ms** (memory bounded by the target's own limits: 8 MiB parts, 64 Ki shared strings, 64 KiB of cell text, depth 200). No `unsafe` in the reader; Miri not applicable.

### Lint and files

`clippy -D warnings` (native and wasm32, `--all-targets --all-features`) clean on `uo-opc` and `uo-xlsx` (also without
features), and on the dependents of `uo-opc`: `uo-docx`, `uo-pptx`, `uo-pdf`, `uo-fonts`, `uo-image`, `uo-drawingml`,
`uo-charts`, `uo-dml-render`, `uo-docx-layout`, `uo-wasm`, `uo-ffi`, `uo-calc` (native); `tests/grep-bans.sh` and
`float-casts.sh` clean; `rustfmt` on the new files. `uo-opc`'s own suite (18 unit tests and every integration binary, plus the 5 new) passes; the tests of the dependents `uo-calc`, `uo-fonts`, `uo-image`, `uo-pptx` and `uo-docx` ran in the snapshot (988 passed, 54 failed): every failure reads a fixture that the snapshot/worktree lacks (the open fonts of `shared/fonts/files` are not synced here, `site/assets/samples`, `write/…` documents), and none touches the changed code; the one numeric difference, uo-pptx `links` (943 of 945 run-URL boxes), is text measured without the open fonts. Not compared with a pristine baseline run.

**Process metrics.** C1a (Sonnet 5.5, closed scope): one session, about 55 minutes of wall time, about 150 tool calls, no
round with a verifier. Rework inside the session: (1) performance, 282 → 162 ms (cell references and attributes allocated per
cell; found with the phase timings of `read_bench`); (2) `read_sheet` leaked a `Box::leak`ed prefix list per inline cell in
the first draft (caught by reading it back, before M1 ran: the builder takes the prefixes per call now); (3) the first
`rustfmt` of `lib.rs` also reformatted the writer's four files (`mod` declarations are followed): reverted with
`git checkout`, the writer is untouched. Environment note: `uo-calc` was mid-edit by frontier A3 (a module missing), so the
build ran in a snapshot of `HEAD` (`git archive`) with the files of `uo-opc`/`uo-xlsx`/`fuzz` copied in; nothing in `uo-calc` was touched.

## C1b — as built (2026-11-24, Sonnet 5.5)

Frontier C1b of T9: the surgical save of an opened workbook (feature `save`, module `src/save/`). Behaviour source: the frozen TS `saveXlsx`
(`universal-sheet.ts:909-928`), `serialize.ts`, `save-calc.ts`, `calc-io.ts` and the XfPool of `sheet-calc.ts`; the calc rules are `uo-calc`'s
`save::prepare_for_save` (A5). Verified against the `sheet-x1` and `sheet-samples` captures (save facets) — below.

### Code

| Piece | Where | TS source |
|---|---|---|
| API, orchestration (`save`, `SaveRequest`, `Saved`, `SaveError`, `sheet_xml`) | `save/mod.rs` | `saveXlsx` |
| `<sheetData>` streamed from the store (row/cell/formula XML, `FileOrder` replay, created cells placed like `createCell`) | `save/sheet_data.rs` | `serialize.ts:30-109`, `sheet-calc.ts:202-222` |
| Frame surgery: `<cols>`, `<mergeCells>`, first `<sheetView>` (pane, gridlines) | `save/frame.rs` | `serialize.ts:138-254` |
| Calc parts: calc chain, `<calcPr>`, `metadata.xml` (XLDAPR), defined names | `save/calc.rs` | `save-calc.ts` |
| XfPool (`apply`, `derive`, `format_id`, `quote_prefix`, `patch`) and its change types | `save/xfpool.rs` | `sheet-calc.ts:511-853` |
| The engine of an opened book (`build_engine`, `engine_input`, `open_recalc_plan`, `open_recalc`) | `save/engine.rs` | `fromSheetCore`, `SheetCalc.ensure/reset` |
| JS text helpers (UTF-16 to UTF-8, `escXml`/`escAttr`/`encodeXstring`, JS number print) and the regex wrapper | `save/text.rs`, `save/rx.rs` | — |
| `Package::save_with` + `HostEntries` (the host writes some entries through the `ZipWriter`; the rest as `save`: verified compressed entries raw) | `uo-opc/src/package.rs` | `XlsxPackage.save` |

### API for C5 (and C4)

- `uo_xlsx::save::save(&mut Book, &SaveRequest { dirty_sheets, merge_dirty, view_dirty, pool, level }) -> Result<Saved, SaveError>`. Sheet numbers are
  workbook sheet indexes. `dirty_sheets` = the TS `dirtySheets` **plus the sheets the calc wrote** (the TS `touched` hook marks them: use
  `Changes.sheets` of every `calculate`/`recalc`/open-recalc); `merge_dirty`/`view_dirty` as the TS sets. With `book.engine` present `prepare_for_save` runs
  for the dirty sheets (`ca`/`aca`, `cm`, shared orphans, `fullCalcOnLoad` when `!sure`), its `touched` sheets are rewritten too; the calc chain goes
  whenever a sheet is rewritten (also without an engine, as the TS). `Saved { bytes, rewritten, sure }`.
- `XfPool::new(&book.styles)` once per open; `apply(&mut styles, from_xf, &StyleChange)`, `derive`, `format_id`, `quote_prefix`; the pool appends to
  `book.styles` as the TS does and `SaveRequest.pool` patches `styles.xml` at save (idempotent: a second save does not duplicate).
- `save::engine::build_engine(&mut book, &EngineOptions)` (loads every sheet, fills merges and filtered rows, hands names/tables/externals/calc options to
  the engine) and `open_recalc(&mut book, &opts, clock, &mut random) -> (OpenRecalcPlan, Changes)`.
- `calc::{ensure_dynamic_array_cm, remove_calc_chain, update_calc_pr, update_defined_names}` are public for the session (defined names).
- A `FileOrder` sheet (rows/cells out of order or duplicated in the file) is written in the TS order; a live cell the file order does not list (created
  after the open) goes into the first element of its row at the place `createCell`'s binary search finds, or into a row element of its own. C5 must keep
  `RowMeta` edits of such a sheet in `FileRow::meta` too (the save writes an element's own meta there, `sh.rows` for canonical sheets).

### Decisions (declared; the observable output equals the TS on every capture)

| Id | Decision |
|---|---|
| C1b-1 | **A prefixed part is edited without its prefix** (`unprefix.rs`, 2026-12-27; it was a typed error, as in the TS, whose `<sheetData[\s/>]` does not match `<x:sheetData>`). The Open XML SDK writes `<x:worksheet xmlns:x="…/main">` in every part it serializes. The frame of a worksheet is rewritten when it is read (features `save` and `export`), the other parts by `part_for_edit` when an edit reads them: the main namespace becomes the default one, its elements lose the prefix, elements of other namespaces keep theirs, and `xmlns:x` stays. No text surgery has to know the prefix, and a part nobody edits keeps its bytes. `tests/edit_prefixed.rs` runs the package-editing commands on one workbook in both forms and compares every part. |
| C1b-2 | **The text surgery runs on the same ECMAScript regex engine as uo-calc** (the vendored `regress`, new optional dependency of feature `save`), with the TS patterns: `save-calc.ts`, the XfPool patch and `updateWorksheetXml` match exactly what the TS matches (first occurrence, `\b`, lazy `[^>]*?`, JS `\s`) by construction. A part with an unclosed block the TS would garble (`indexOf` = -1) is `SaveError::Frame`. |
| C1b-3 | The frame surgery runs on `prefix + <sheetData/> + suffix` (the frame, a few KB), then the streamed `<sheetData>` replaces the sentinel: no search ever sees the data. After a save the frame holds the patched text (a second save starts from it, as the TS package does). |
| C1b-4 | **Canonical cells never allocate**: a cell without extra or formula (the 99% case) is written straight from the lanes (`cell_fast`); anything else goes through `Store::file_cell` and the general `cellXml` port (`cell_file`). Rows come from `Store::each` merged with the row metas; a row is kept when it has cells, `ht`, `hidden` or `s` (`serializeSheetData`). |
| C1b-5 | `t="${c.type}"` is written unescaped, as the TS (a hostile `t` with a quote gives a part that does not parse); the fuzz target accepts it (read back is best effort). |
| C1b-6 | The reader writes `RowMeta.spans` through `SheetLoader::strings()` (A4a's one-line change): `patch_spans`, the placeholder and `uniq` are gone, a one-entry cache (own reference) avoids re-interning per row. The save recomputes `spans` (as the TS), so the stored text only feeds the `rw<i>` facet. `<col style>` now goes into the store (`Store::set_col_styles`, C3c open item 1): `default_style` answers the file's value. |
| C1b-7 | `Package::save_with` is the only change in `uo-opc`: the planner skips the host's names (their parts are never read or compressed), reserves the host's estimate (the replaced entry's compressed size + 25%) and calls the host in archive order. |
| C1b-8 | `build_engine` loads every sheet (the TS loads all at open) and sets merges (`a1ToArea`) and filtered rows (hidden rows inside an active filter, or every hidden row of a `filterMode` sheet) in the store, which the reader does not fill. |

### Parity (`cargo test -p uo-xlsx --features save,facet --test save_parity`; compares every part decompressed — name, length, SHA-256 prefix, archive order — and the set of parts that differ from the input)

| Run | Result |
|---|---|
| `sheet-x1`, save after the open (open-recalc applied, its sheets dirty: the TS `touched` hook), 30 workbooks | **27 equal, 0 mismatches**; 3 deferred to SH1 (`gen/x1/0002`, `0007`, `0008`: a `<c r>` on another `<row r>`; the TS engine places the cell by its ref, the store by its element, so the open-recalc itself differs — the store after the open (`pv<i>`) differs in exactly those 4 sheets, 61 of 65 equal; the SH1 decision of `uo-calc.md` T16) |
| `sheet-samples`, 7 workbooks including `giant-1m` and `giant-200k` (`UO_XLSX_BIG=1`, release) | **7 equal, 0 mismatches** (5 in CI) |
| store after the open (`pv<i>`), through the real reader + `build_engine` + `open_recalc` | 65 + 21 sheets compared, 4 differ (SH1, above); the plan facet equal on all 35 |
| edit steps (`e<k>.save`, `e<k>.chg`): the steps this crate replays with the APIs that exist (`font`, `fill`, `numfmt` over a range through the XfPool + undo/redo that did nothing; the XfPool patch of `styles.xml` is verified here) | **5 compared, 5 equal, 0 mismatches** |
| edit steps deferred to C5 | **211** of the 240 (27 workbooks that match × 8 steps = 216, 5 replayed): from the first step that needs the session — merge, fill down/right, paste, find/replace, clear, text and formula entry (grid entry + engine write + dirty tracking), borders, width, hide, freeze, autosum, undo/redo of a real edit, recalculate — on, because the scripts are cumulative. Not captured by the committed scripts at all: merge/pane XML (`frame.rs` `<mergeCells>`/`<sheetView>`, covered by unit tests of shapes only) and defined names (`update_defined_names`); both run the TS regular expressions, see C1b-2 |

### Hostile and memory (`tests/save_hostile.rs`, `tests/save_memory.rs`)

Odd frames (comment holding `<sheetData>`, self-closing `<cols/>`, `<sheetView/>`, panes with `1e400`/negative splits, `s="4294967295"`/`-1`/`1e999`,
`cm` past 2^64, `t` with a quote, a cell at XFD1048576 with control characters and `_x0001_`), the prefixed element (written without the prefix, untouched copy), the TS rules on a
hand-made sheet (order kept, `spans`, `s` + `customFormat`, `ht`, a customHeight-only row dropped, `xml:space`, 365 error as `#VALUE!`), the XfPool on an
xf that does not exist with a styles part lacking fonts/fills/borders (created in schema order, escaped `formatCode`, the result opens), 300 seeded
mutations of `<sheetData>` (save, reopen, save: the same part, the same cell count), and the corpus (30 workbooks saved with every sheet edited reads back
with the same cell count; a worksheet part damaged at 3 random bytes, 4 times each: no panic, a typed error or a file that opens). **M1**: open, build the
engine, edit, save twice, drop: live bytes back to zero for the 30 workbooks and the samples after one warm-up run of each (the lazily built static tables
of the catalogue/languages show once: 4-8 KB on the first run of a workbook), and the failing save leaves nothing. **Peak** (release, `UO_XLSX_BIG=1`):
giant-200k output 760,847 B, peak above the start 1.31 MiB; giant-1m output 2,867,274 B, peak 3.78 MiB (output + 1.05 MiB; budget output + 16 MiB).
The fuzz target `xlsx_roundtrip` (`core/fuzz/src/xlsx_roundtrip.rs`, same inputs and seeds as `xlsx_read`; the crate did not build here because `uo-pptx`
was mid-edit by another agent, so the target itself was not run; the corpus + mutation tests above do what it does) is registered.

### Performance (native, i5-14600KF, release; `examples/save_bench.rs`, TS `tools/bench/speed/sheet.mjs --only save`, Node 24, same machine and day; medians of 5)

| Benchmark (T13 row) | Budget | TS | Rust | Verdict |
|---|---|---|---|---|
| giant-1m (1M cells): one edit, then the surgical save of the edited sheet | ≤ 400 ms native; peak ≤ output + 16 MiB | **1,081 ms** (968 min; the 2026-11-24 baseline: 997) | **163.7 ms** (158.9-170.0); peak 3.78 MiB above the start | within; 0.15x of the TS (6.6x faster); wasm not measured |
| giant-200k | — | **216 ms** (213 min) | **43.5 ms** (42.4-44.3); peak 1.31 MiB | 0.20x of the TS |

What the time is: the sheet part is 31.7 MB of XML written and deflated (about 95% of it); untouched parts are copied raw (verified by a CRC pass). The
engine build (26 ms on giant-1m) and the edit are outside the timing, as in the TS scenario. First measured numbers (the 10% rule starts here).

### Lint and files

`clippy -D warnings` clean native (`--all-targets --features save,facet`) and wasm32 (`--lib --features save`); with `--all-features` it stops in
`src/view/` (frontier C4, mid-edit). `grep-bans.sh` flags only `src/view/chrome.rs:372` (C4); `float-casts.sh` clean; `rustfmt` on the new files only.
The default build and the C1a/C2/C3a-c suites are unchanged and green (`cargo test -p uo-xlsx --features save,grid,facet --lib --tests`).
Changes outside `src/save/`: `uo-opc/src/package.rs` (`save_with`, `HostEntries`), `uo-xlsx/Cargo.toml` (feature `save` = `read` + `uo-text` + `regress`, the
`save_bench` example), `uo-xlsx/src/lib.rs` (the one `cfg`ed module line), `uo-xlsx/src/read/stream.rs` (spans through the loader's pool; `<col style>` into
the store), `core/fuzz` (`xlsx_roundtrip` target: `Cargo.toml`, `src/lib.rs`, `src/bin/seed.rs`, `src/xlsx_roundtrip.rs`, `fuzz_targets/xlsx_roundtrip.rs`;
`src/xlsx_read.rs` made `package`/`limits` crate-visible), `Cargo.lock`.

### Open items

1. SH1 (T16): the engine places `<c r>` by ref in the TS and by element here; until decided, the three x1 workbooks above cannot match after the open.
2. The edit steps listed as deferred to C5, and a replay of the merge/pane/defined-name XML against the TS (no committed capture reaches them): C5a should add the
   scripts, since every step after the first unsupported one is lost to the parity today.
3. The engine is built lazily by the TS (displays, formula bar) and only by the open-recalc here (`build_engine`): the save writes the same bytes with or
   without it until a sheet is dirty; C5 builds it at the first edit.
4. `FileOrder` sheets edited in the session (C5 must update `FileRow::meta`; duplicates and out-of-order rows are otherwise preserved).
5. `xlsx_roundtrip` not run under libFuzzer/the fallback driver (the fuzz crate did not build: `uo-pptx` mid-edit).
6. wasm timing of the save not measured (T13: 800 ms budget).

**Process metrics.** C1b (Sonnet 5.5, closed scope): about 70 minutes of wall time (11:49 to about 12:57, with a pause for a disk-full stop and a reboot),
about 150 tool calls, no round with a verifier. Rework inside the session: (1) the `FileOrder` replay needed the `createCell` placement of cells created after
the open (3 of 30 workbooks differed until then); (2) the first design of the frame surgery was hand-written scanners, replaced by the TS regular expressions on
`regress` (C1b-2) because the committed captures never reach the merge/pane paths; (3) the leak found by M1 was the lazily built static tables (warm-up per
file); (4) the python edits turned LF into CRLF twice and a cp1252 write corrupted one file (fixed; keep edits to the file tools or `newline=''`/`utf-8`).
Environment: the C: volume was full once (the tool temp directory), a machine reboot interrupted the run, and `uo-pptx`/`src/view` were mid-edit by other agents.

## C3a — as built (2026-11-24, Sonnet 5.5)

Frontier C3a of T9: the grid model (feature `grid`, `src/grid/`): the Excel metric tables, the displayed text of a cell for
a width, typed text → value/format/formula, geometry, resolved styles, the row auto-fit at open. The default build is the
writer as before (the module is behind the feature; `Cargo.toml` gains the optional `uo-text` and an example with
`required-features`). Verified against the frozen TS (`ts-ref-092` at `5332dbfa`) through the captures below.

### Code

| Module | Where | TS source |
|---|---|---|
| Tables measured in Excel (generated from the TS by `js/gen-grid-data.mjs`; `--check` compares) | `data.rs` (74 KB, `&'static`, sorted, binary search) | `excel-metrics-data.ts`, `glyph-widths-data.ts`, `row-descent-data.ts` |
| MDW, row px, column px, default widths, GDI glyph fixes, descents | `metrics.rs` | `grid-metrics.ts`, `glyph-widths.ts`, `rowDescentPx` of `text-metrics.ts` |
| Displayed text for a width, `####`, General fit, `*x`/`_x`, wrapped lines, "number as text", ISO dates, errors | `text.rs` | `cell-text.ts`, `wrapLines` of `cell-paint.ts` |
| A store cell as the layout reads it (the FILE model's type + `<v>`, shared strings, a shadowed duplicate) | `cellval.rs` | `cellTextInput`, `displayText`, `formatCell` of `universal-sheet.ts` |
| xf → font → indent → layout of a cell | `layout.rs` | `cellLayout`, `scriptFont`, `indentUnitPx` |
| Entry, entry formats, edit text, formula locale | `entry.rs` | `entry.ts`, `entry-format.ts`, `edit-text.ts`, `formula-locale.ts` |
| Toolbar number formats, ± decimals | `numbar.rs` | `number-formats.ts` |
| Cell fonts, the two-phase measurement table | `measure.rs` | `CellFonts` of `text-metrics.ts` |
| One resolved xf per `cellXfs` index + the row facts of its font | `style.rs` | `resolveStyle`, the font part of `fitRowHeights` |
| Geometry (checkpointed edges, runs of sizes, merge index, sheet extents/defaults) | `geometry.rs` | `recalcGrid`, `colWidth`/`rowHeight`, `mergeAt`, the `SheetView` fields built at load, `bisectLE` |
| Row auto-fit at open | `fit.rs` | `fitRowHeights` |

### API for C3b, C3c, C4, C5

- **Styles**: `StyleTable::build(&book.styles)` (`sync` when the XfPool adds xfs; `xf(index)`, `fit_of(index)`, `code_of`,
  `mdw`, `normal_row_px`, `set_canvas_mdw`). `ResolvedXf { font/fill/border (indices), num_fmt_id, code/code16, align, valign,
  wrap, indent, rotation, fit }`. C3b/C3c layer CF/table styles by replacing the xf/format BEFORE `layout_cell`.
- **Sheet**: `SheetGrid::open(&book, sheet, &styles)` (extents, widths, hidden, frozen panes, merges, defaults) then
  `fit_row_heights(&mut book, sheet, &styles, &grid, &mut FitEnv{ fonts, env, ctx })` → `RowFit` → `grid.set_row_fit(fit)`;
  `grid.col_geometry(zoom)` / `row_geometry(zoom)` → `Geometry { edge(i), edge0, fill_edges(from, &mut [f64]), size_of,
  bisect_le(x), total, len }` (rebuilt per zoom change, O(n) additions, active sheet only). `grid.merges.merge_at(col,row)`,
  `grid.col_width(col)`/`row_height(row)` (zoom 1, hidden = 0), `grid.row_desc(row, &styles)`.
- **Text**: `layout_cell(&CellView{store, fonts, styles, ctx}, &mut table, env, sheet, row, col, raw, col_px, zoom, &mut
  scratch, &mut CellText)` → `Laid::{Empty, NeedSst(i), Done(font)}`; `CellText { text, color, pieces (start,len,x into buf),
  width, hashes, filled, overflows }` is reused, `piece_text(i)`. Lower level: `text_input`/`file_text_input`,
  `layout_cell_text`, `display_text`, `wrap_lines` (ranges into the text), `cell_margin_px`, `autofit_wrap_width_px`.
- **Measurements** (two phases): `MeasureTable::{font(req, env), metrics(id), begin_frame, has_needs, take_needs → NeedMeasures,
  provide_advance/provide_text/provide_box, satisfy(&dyn Measurer)}`. The frame loop is: lay out; `has_needs()` → ask the
  shell → `provide_*` → lay out again. `begin_frame` clears the table past its caps. `CellFont::xl_ascent_descent()`,
  `hg_box()` for the painter.
- **Entry**: `parse_entry(&[u16], &EntryContext{locale, current, row, col, date1904, year, names, in_table}, &dyn FormulaSyntax)`
  → `Entry::{Clear, Value{value, fmt, quote_prefix}, Formula{text, ast, root}, Invalid{message}, Unsupported}`;
  `format_category`, `should_apply_format`, `infer_formula_format`, `currency_hint`, `edit_text`, `number_edit_text`,
  `auto_close`, `FormulaLocale::{pt_br, en_us, for_tag}`, `number_format_for`, `adjust_decimals`.

### Decisions (declared; the observable output equals the TS on every capture)

| Id | Decision |
|---|---|
| C3a-1 | **Tables are data, not code**: the three TS data files are generated into `&'static` slices of strings (one base-62 character per ppem, as in the TS); decoding walks the string, nothing is cached or allocated. A family name that is a property of a JS object (`constructor`, `__proto__`) is not a family here (the TS reads garbage from the prototype); the name is `normalize('NFKC').trim().toLowerCase()` through `uo-text`. |
| C3a-2 | **Text is UTF-16** (`&[u16]`, code points via `uo_text::utf16`), as `FmtPart::Text` of `uo-numfmt`: a lone surrogate keeps its width. `CellText` is a reusable buffer (text + piece arena): a warm frame allocates nothing for text and General integers; a formatted/fractional number costs the parts vector of `uo_numfmt::format_value_parts` (not this frontier). |
| C3a-3 | **General integers skip the format engine**: with no code (or `General`) and a whole number of at most 11 digits that fits, the text is its digits (what `formatGeneral` gives; verified over the layout capture). Everything else goes through `uo-numfmt` as the TS. |
| C3a-4 | **Measurement is a table + a protocol** (`measure.rs`): fonts keyed by (name, alt name, size, bold, italic, zoom), widths = the GDI table first, then the shell's rounded canvas advance, whole strings for complex scripts (`is_complex`); a missing width answers 0 and is recorded; caps 64 fonts × 4,096 non-ASCII characters × 256 strings (T12 M5), cleared at `begin_frame` when passed, hard limit 4,096 fonts (the extra font measures as font 0). The `'Hg'` box is asked only when the GDI descent is unknown (as the TS uses it only then). The canvas MDW (a Normal font outside the Excel table) is `StyleTable::mdw_from_canvas` + `set_canvas_mdw`; the host asks the shell (`NeedMeasures::canvas_mdw` is the slot for it). |
| C3a-5 | **Resolved styles per xf index**, not per cell: an index outside `cellXfs` is the empty style for painting and `fonts[0]` for the fit (the TS does both). The row facts of a font (`pxOf`, `descOf`, `row0Desc` with the super/subscript extra) are computed once per xf. |
| C3a-6 | **Geometry** = checkpoint every 256 entries + the same sequential `acc += size × zoom` inside a block: `edge(i)` bit-equal to the TS `Float64Array` at every index and zoom (5 zooms captured). Sizes are runs (hidden = 0; only the sizes that differ from the default); `<col min max>` is clamped to 16,384 (the TS loops to `max`), `maxRow`/`maxCol` to Excel's limits (a hostile anchor must not ask for billions of edges). `bisect_le` equals `bisectLE` for non-decreasing edges; a NaN size makes the TS array unordered and the result unspecified in both. Per-axis memory: 8/256 B per row (320 B for 10,000 rows). |
| C3a-7 | **Row fit = a column-wise fold** over the store's lanes into the accumulators of a 16,384-row block (one constant per uniform-style chunk); only cells with rich text or wrapped text are read one by one. Results are stored as `Runs` (equal adjacent rows merge). Shared strings the sheet references are decoded first (rich runs and wrapped text need them: open item 4). |
| C3a-8 | **Formulas in the entry go through `FormulaSyntax`** (the TS `fromLocal`, `functionKind`, `acceptsArgCount` of `calc/src/i18n`, which belong to the calc's i18n frontier A5). `CanonicalSyntax` covers `.` decimal / `,` list (en-US): function names upper-cased and given their `_xlfn.` prefix, booleans upper-cased; arity from the registered functions' min/max. Not covered: pt-BR names, LET/LAMBDA parameters (`_xlpm.`), structured references, `_xleta.`, R1C1, the catalogue's step counts and small-count lists. A pt-BR formula (and any formula `CanonicalSyntax` declines) answers `Entry::Unsupported`; it is never silently text. |
| C3a-9 | **A sheet whose `<sheetData>` is out of order or duplicated** (a `FileOrder`) is fitted element by element in file order, as the TS walks its model: shadowed duplicate cells count (`file_text_input` reads them as the model holds them) and a later `<row>` of the same number replaces the height of the earlier one. Displays use the last duplicate, as the component's index. |
| C3a-10 | **The capture opens the TS without the open-recalc** (`shouldRecalcOnOpen = () => false`, the host hook): the model then holds the file's values — what the Rust store holds — and the grid is the one of the open, not of a recalculation that writes spill/array cells and grows `maxRow`. The ordinary open-recalc facets stay in `sheet-x1` (C1b/A5). |
| C3a-11 | The typed-entry year is a context field (`EntryContext::year`, the host clock: `new Date().getFullYear()`); the capture freezes it at 2025. The language of booleans/errors in cells is `CellCtx::lang`. |

### Parity (`cargo test -p uo-xlsx --features grid,facet --test grid_parity`; capture `tests/captures/sheet-grid.{capture,side.gz}`, 28 KiB + 299 KiB, made by `js/capture-grid.mjs`)

The capture runs the real element headless (the harness of T10a, fake canvas: 6 px per UTF-16 unit, `'Hg'` box 9/3) and its
pure modules, deterministically (seeded, `Date` frozen).

| Facet | Compared | Equal |
|---|---|---|
| `metrics` — `excelRowPx`/`excelMdw`/`rowDescentPx`/`measuredFamily` over 73 names (aliases, NFKC, unknown, empty) × 67 sizes × bold; `gdiGlyphFixes` of every family/bold/ppem 6–34 (digest + size per line); `colWidthToPx`/`defaultColPx`/`rowPtToPx` | 13,657 lines | 13,657 |
| `layout` — `layoutCellText`: 4,200 numbers (34 values × 35 codes incl. `*x`, `_x`, conditions, dates, fractions, indent, edge, `showZeros`, 1904) + 1,600 texts (20 texts incl. RTL, Thai, CJK, emoji, lone surrogate × 15 codes) + 240 booleans/errors, 15 fonts (incl. zoom 1.25/0.75, an unmeasured family, bold/italic), 14 widths; 900 `wrapLines`; 15 font facts (ppem, ascent, descent, xlAscent, xlDescent); 139 helpers (`cellMarginPx`, `autofitWrapWidthPx`, `looksLikeNumberPtBR`, `isoToSerial`, `localizeError`) | 7,094 lines | 7,094 |
| `entry` — `parseEntry` pt-BR 2,068 + en-US 1,984 (hand-picked: numbers, %, currency, groups, exponents, fractions, dates/times, booleans, errors, apostrophe, formulas incl. invalid and auto-close; × 6 current formats; + 700 seeded decorated strings per language); `editText` 2,396; `formatCategory`/`shouldApplyFormat`/`currencyHint`/`numberFormatFor`/`adjustDecimals`/`inferFormulaFormat` 603; `autoClose` 19 | 7,070 lines | 7,070, of which **232 inputs are not compared** (226 pt-BR + 6 en-US formulas answering `Unsupported`, C3a-8; their line is taken from the TS); 6,838 truly compared |
| Workbooks, CI: the 30 `x1` + 5 non-giant samples: 84 sheets × (`g` grid summary: mdw, defaults, extents, frozen panes, widths, row heights after the fit, descents, hidden, merges; edges `xs`+`ys` at zoom 1, 0.4, 1.1, 1.75, 3) | 504 facets | 504 |
| displays of every cell (`debugCellDisplays`) | 4,612 cells | 4,612 (91 cells whose position is named by another `ref` are skipped; 22 sheets with conditional formats are skipped: C3b) |
| `UO_XLSX_BIG=1` (release): + giant-1m, giant-200k (the first 200 rows × 40 columns of the displays) | 516 facets, 20,612 cells | all |
| local `UO_GRID_BIG=1` (`x1-big`: 400 generated workbooks, 1,204 sheets; commands in the header of `capture-grid.mjs`; 20,843 rows with a height off the default) | 7,224 facets, 341,690 cells | all (8,354 cells at a position named by another ref and 555 sheets with CF skipped) |

Mismatches: **0** in every run. Round history: the first complete run had 4 classes (an unsorted alias table, `Infinity`
text cells, the pt-BR error/complex-script single-character measure request, the wrapped rows of sheets with duplicate
cells) — all fixed in the code, none in the capture. Not compared and why: pt-BR formula entry (needs the calc's i18n,
C3a-8); cells under conditional formats/table styles (C3b/C3c); glyph advances of the browser canvas (the fake measures 6 px;
Chromium comes with the C4 harness); the `NeedMeasures` round trip with a real shell; zoom changes of the live element.

### Memory (`tests/grid_memory.rs`, `uo-alloc`)

| Gate | Result |
|---|---|
| M1 | styles + grid + fit + geometry at 1.1 + a layout of every present cell of every sheet, then drop and clear the thread caches of `uo-numfmt`/`uo-text`: live bytes back to exact zero for the 30 x1 workbooks and the 5 samples (the process statics — the pt-BR locale, the empty style — are built once before the gate) |
| M2 | 600 scrolling frames (gather + `layout_cell` per cell, `begin_frame`) are flat at tolerance 0 B after warm-up |
| M5 caps | more than 64 fonts → cleared at `begin_frame`; the non-ASCII advances stop growing at 4,096 |
| M3 (giant-1m, release) | grid model of the active sheet: allocated 1,211 B, kept 863 B (style table 473 B, grid 36 B, geometry rows 320 B = 0.03 B/row = the 8/256 budget, columns 8 B); the fit's transient accumulators are 5 × 16,384 × 4 B ≈ 330 KB |

### Security (`tests/grid_hostile.rs`)

40,000 random typed strings (signs, separators, currency, exponents, dates, formulas, lone surrogates, NUL, U+2028; three
locales; seeded) through `parse_entry`/`edit_text`/`auto_close`; layout over NaN/±∞/negative/1e300 widths, indents and values
(a `####` column cannot allocate more than 65,536 characters); geometry with NaN/∞ sizes and absurd runs; 120 bit-flipped
workbooks through open → styles → grid → fit → geometry. No panics, no unbounded work.

### Performance (native, i5-14600KF, release, medians; `examples/grid_bench.rs`; TS: `js/bench-grid.mjs`, Node 24, same machine and day)

| Benchmark (T13 row) | Budget | TS | Rust | Verdict |
|---|---|---|---|---|
| giant-1m: open → active-sheet grid ready (reader + styles + grid + fit + geometry; the first viewport gather is 5 µs) | ≤ 250 ms | `loadXlsx` 1,495 ms | **167–202 ms** (reader 165–192 ms, noisy: other agents share the CPU; this frontier's part **1.7 ms**) | within |
| giant-1m `fitRowHeights` | — | 138.1 ms | **1.7 ms** (81×) | within |
| giant-1m `recalcGrid` (both axes, zoom 1) | — | 0.16 ms | **0.01 ms** | within |
| giant-1m 1080p viewport (1,537 cells: gather + resolve + text input + layout) | well under 1 ms | 4.39 ms | **0.094 ms** (61 ns/cell, 0 B allocated warm) | within (47×) |
| giant-1m layout of 100,000 cells | ≤ 0.5× TS | 345.6 ms | **7.1 ms** (49×) | within |
| giant-200k: grid ready | ≤ 60 ms | `loadXlsx` 371 ms | **49 ms** (fit 0.6 ms; TS 31.5 ms) | within |
| giant-200k viewport / 100k cells | — | 4.08 ms / 446 ms | **0.168 ms** (21 B/cell: fractional numbers in `uo-numfmt`) / **12.6 ms** | within |

History (the 10% rule starts here): the first fit took 9.4 ms on giant-1m (every lane went through the per-cell path because
the cells have no `s`); a chunk of uniform style with no row styles is now one constant: 1.7 ms. The first viewport frame
took 1.35 ms (879 ns/cell, 144 B/cell: the format engine's parts vector per number); General integers now skip it (C3a-3):
0.094 ms. wasm is not measured here (the build is clean for `wasm32-unknown-unknown`).

### Lint and files

`clippy -D warnings` clean native and `wasm32-unknown-unknown` on `uo-xlsx` (`--lib --tests --examples` with `grid,facet`; the
all-features run fails only inside `src/xls/` of frontier C2, mid-edit); `tests/grep-bans.sh` clean, `float-casts.sh` clean for
`uo-xlsx`; `rustfmt` on the new files (`data.rs` is `#[rustfmt::skip]`, generated). Files: `src/grid/*.rs` (11 + `data.rs`),
`tests/grid_parity.rs`, `grid_memory.rs`, `grid_hostile.rs`, `examples/grid_bench.rs`, `js/capture-grid.mjs`,
`js/gen-grid-data.mjs`, `js/bench-grid.mjs`, the capture pair. Outside the module: `Cargo.toml` (optional `uo-text` with its
`collation` feature, the `grid` feature, the `grid_bench` example) and `Cargo.lock` (one line); nothing in `uo-calc`, `src/xls*`,
`js/capture-sheet.mjs` or `js/harness`.

### Open items

1. **pt-BR formula entry** (and the rest of C3a-8) wait for the calc's i18n (A5): `from_local`, `functionKind` (reserved),
   the catalogue's `argStep`/`smallCounts`, `scopeParams` (`_xlpm.`/`_xlop.`), structured references, R1C1. Implement
   `FormulaSyntax` over it; the 232 skipped capture lines then compare.
2. (**closed by C3b and C3c**) **Conditional formats, table/pivot styles, borders, fills** (C3b/C3c) layer over `layout_cell`: the displays of 22 of 84 CI
   sheets and 555 of 1,204 `x1-big` sheets are not compared until the CF number-format override and the table-layer fonts
   exist.
3. **Allocations of formatted numbers**: `uo_numfmt::format_value_parts` returns a vector of parts per call (and `format_general`
   strings): ~20 B per fractional/formatted cell in a warm frame. A `format_value_parts_into(&mut Vec<FmtPart>)` or a
   specialised General path in `uo-numfmt` would remove it.
4. **The fit decodes every shared string the sheet references** (the TS decodes all): needed for rich runs and wrapped text.
   A raw `<si>` scan (`<r>` present?) would avoid the decode for sheets of plain strings; only wrapped cells need the text.
5. **The canvas MDW** (a Normal font outside the Excel tables) and the `NeedMeasures` round trip are tested with a native
   `Measurer`, not with a browser; `NeedMeasures::canvas_mdw` is not yet raised by any code (the host reads
   `StyleTable::mdw_from_canvas`).
6. `Geometry` is rebuilt per zoom (O(n) additions) and per sheet; an edit that changes one size should patch the runs and the
   checkpoints after it (C5).
7. wasm timings (the budgets of T13 are native-only here).

**Process metrics.** C3a (Sonnet 5.5, closed scope): one session, about 3.5 hours of wall time (an estimate: no timer was
kept), about 230 tool calls, no round with a verifier. Rework inside the session: (1) the capture first compared against the
`sheet-x1` displays, which hold the values AFTER the open-recalc (spill/array cells, grown `maxRow`): the new capture opens the
TS without the recalc (C3a-10) and carries its own displays; (2) the 400-workbook run found the shadowed-duplicate rows (C3a-9:
51 sheets, first excluded, then implemented), `Infinity` text cells and a complex-script single-character measure that never
settled; (3) performance, 9.4 → 1.7 ms (fit) and 1.35 → 0.094 ms (frame). Environment notes: the first `cargo` run used a relative
`CARGO_TARGET_DIR`, which created a stray `core/core/target` (build output only; left because a recursive delete was refused);
the C2 agent's `xls_dump` example has no `required-features`, so `cargo test -p uo-xlsx` needs `--lib --tests` until it does.


---

## C3b — as built (2026-11-24, Opus 5.5)

Frontier C3b of T9: the conditional formats (feature `grid`, `src/grid/cf/`): `cond-format.ts` (the engine),
`cf-formula.ts` (its OWN formula evaluator, ported 1:1 — merging it into the calc is evolution after M5) and `cf-icons.ts`.
Declared with one line in `src/grid/mod.rs`; the default build is the writer as before. Verified against the frozen TS
(`ts-ref-092` at `5332dbfa`) through the captures below.

### Code

| Module | Where | TS source |
|---|---|---|
| Values, `toNum`/`toStr`/`toBool`, `compare`, V8 `Date` (`serialOf`/`dateOf`, `Date.UTC` with 0–99 years, `TimeClip`), the wildcard `RegExp`s (`is` flags, `~*`/`~?`, leftmost match) | `cf/value.rs` | `cf-formula.ts:12-15, 175-220, 284-319, 392` |
| Tokenizer (`REF_RE` as a hand matcher with the regex's backtracking outcomes), `parseRef`, recursive-descent parser into an arena, evaluation (59 functions, `COUNTIF` criteria, implicit intersection, wrap-around of shifted references) | `cf/formula.rs` | `cf-formula.ts` |
| `parseSqref`, `cellCfValue` over the lanes, rules by priority (stable), `compute`, `mergeDxf`, `test` (every rule type), `inPeriod`, statistics, `cfvoValue`/`cfvoFormula`, `scaleColor`/`lerpTrunc`, `bar`, `icon`, the memo | `cf/engine.rs` | `cond-format.ts` |
| The text layout of a cell under its layer (`applyCfLayer` + `cellLayout`: the dxf number format for NUMBERS, bold/italic of the measured font, `showValue="0"`) | `cf/layer.rs` | `universal-sheet.ts:4403-4425, 4364-4376` |
| The canvas operations of an icon (`CanvasOp`, every set) and the rectangles of a data bar (`BarRect`) | `cf/icons.rs` | `cf-icons.ts`, `paintDataBar` (`cond-format.ts:489-522`) |

### API for C4 and C5

- **Build**: `CfEngine::for_book(&book, sheet, CfClock, CfLimits) -> Option<CfEngine>` (`None` without CF), or
  `CfEngine::new(&[CondFormat], &CfContext{sheet, views: &[(name, SheetIx)], styles, date1904, clock, limits})`. Then
  `prepare_book(&mut book, &eng)`: loads the sheets the engine may read and decodes the shared strings their cells use
  (an undecoded string reads `""` and is counted in `missing_strings()`, asserted 0 by the tests).
- **Per cell**: `eng.at(&store, row, col) -> Option<CfCell>` (0-based; `None` = the TS `undefined`, `Some(default)` = its
  `{}`). `CfCell` is 48 bytes, `Copy`: `fill: CfFill::{None, Dxf(i), Stop{rule, stop}, Rgb([u16;3])}`, `font_color()`,
  `bold()`/`italic()`/`underline()`/`strike()`, `border() -> [Option<dxf>; 4]` (left, right, top, bottom), `num_fmt()`,
  `hide_value()`, `bar_rule()`, `icon() -> Option<CfIcon{rule, custom, index}>`. Dxf indices are into `eng.dxf(i) ->
  CfDxf{dxf, code}` (`code` = the UTF-16 number format the layer applies).
- **Paint (C4)**: `eng.fill_color(cell.fill)` (the TS `fgColor` string of a colour-scale fill; a `Dxf` fill is the dxf's
  `Fill`), `eng.bar_paint(&cell) -> BarPaint{from, to, color, gradient, border, axis, axis_color, legacy, negative}` →
  `bar_rects(&paint, x, y, w, h) -> Vec<BarRect>`, `eng.icon_of(&icon) -> (set, index)` → `icon_ops(set, index, x, y, s)
  -> Vec<CanvasOp>` (the TS draws at `(round(left) + 2·zoom, round(top + h) − 17·zoom)`, side `16·zoom`).
- **Text**: `layout_cell_cf(&CellView, table, env, ix, row, col, cell, col_px, zoom, scratch, out, &eng, cf.as_ref())`
  (`None` = `layout_cell`).
- **Edits (C5)**: `eng.invalidate()` (statistics, preparations, memo); `clear_caches()`; rebuild the engine when
  formats, dxfs, number formats or sheet names change. The TS drops ONLY the edited sheet's engine (`touched(view)`,
  `universal-sheet.ts:449`): a CF formula reading another sheet stays stale there until that sheet is edited — C5 decides
  whether to keep that (parity) or invalidate every engine.

### Decisions (declared; the observable output equals the TS on every capture)

| Id | Decision |
|---|---|
| C3b-1 | **`cf-formula.ts` ported 1:1 as its own evaluator** (not the calc): its coercions (`toNum` turns `,` into `.`), comparison (lower-cased UTF-16 order), `criterion`, date arithmetic through V8's `Date` (no 1900 leap-day correction in `serialOf`), `formatGeneral`/`formatValue` of `uo-numfmt` for `&` and `TEXT`. Strings are UTF-16; `FErr` keeps one bit (`code === '#N/A'`), the only thing any call site reads. Its parse cache (`cf-formula.ts:162`) is replaced by compiling each rule's formulas once at build. |
| C3b-2 | **Depth limits** (`formula::MAX_DEPTH` = 384 for the AST depth and for parenthesis/function/unary nesting; texts over 65,536 units): deeper formulas are "unsupported". The TS parses them until V8's stack overflows (then `null`), and an overflow while evaluating becomes `#VALUE!`; every call site treats unsupported and error alike (`cellIs`, `expression`, text rules, `cfvoFormula`). The limits fit a 1 MiB stack in debug builds (tested on such a thread). |
| C3b-3 | `MAX`/`MIN` over more values than V8 can spread (`Math.max(...v)`, ≈ 10^5) return the extreme here; the TS throws a `RangeError` → `#VALUE!`. Not captured (machine-dependent). |
| C3b-4 | **Statistics once per sheet version**: every per-rule constant the TS recomputes per cell (`cfvoValue`, top-N threshold, average limit, colour-scale points) is computed once (`Prep`) from statistics computed once per DISTINCT range list (`Group`, shared by the rules of formats with the same sqref); the sorted numbers live only while the group's rules are prepared (O(n log n) once; the ascending sort is kept because the mean/standard deviation are summed in that order). Duplicate tables are keyed structurally (number bits with `-0` as `0`, lower-cased text, booleans: `keyOf`'s strings) and built from the lanes without a string per cell. |
| C3b-5 | **The memo** is an open-addressing table (keys and 48-byte cells in separate arrays, ≤ 16 probes, load ≤ ½ while growing) whose home slot keeps a row's cells consecutive (viewport rows are runs of columns); at its largest — the power of two ≤ `CfLimits::memo_cap` (65,536, T12) — an insert with no free slot replaces the cell at its home slot. The TS clears its `Map` past 200,000 entries. |
| C3b-6 | `CfCell` carries the data bar's rule and the cell's number, not the bar: `bar_paint` recomputes the geometry from the rule's preparation (pure arithmetic); after `invalidate` an old `CfCell`'s bar is `None`. |
| C3b-7 | **Hostile limits** (`CfLimits`): 16,384 rules per sheet (the first by priority), 65,536 range rectangles (formats past it are ignored), duplicate tables ≤ 64 MiB at once (the other groups' tables are dropped and rebuilt on demand); the dotted axis of a data bar is bounded to 65,536 px of height. The TS has none of these. |
| C3b-8 | **The clock is a host input** (`CfClock{year, month, day, seconds}`: `todaySerial`'s local date and `NOW`'s whole seconds, decision C1; `CfClock::from_now_serial` from the calc's `Clock`). The captures freeze 2025-01-15 12:00 (TZ = UTC). |
| C3b-9 | Sheet names of references are resolved at build (the first view whose lower-cased name matches, as `names.findIndex`); an unknown name is `#REF!` for a cell and nothing for a range. `each` is the store's row-major iteration: inside a row the TS iterates the row's cells in insertion order when the range is wider than the row (`universal-sheet.ts:4205`) — only a `FileOrder` sheet with cells out of order inside a row could order a multi-column `SUM` or the first `MATCH` hit differently (T11, not reached by any capture). |
| C3b-10 | `layout_cell_cf` repeats `layout_cell`'s composition in `cf/layer.rs` (C3a's `layout.rs` untouched) with the two overrides; a text cell keeps its own format (`numCode` applies to numbers only). |
| C3b-11 | Faithful oddities kept: `lerpTrunc` with a `NaN` factor gives `#NaNNaNNaN`; an empty stop colour is falsy (no fill); `box.roundRect(…) ?? box.rect(…)` adds BOTH paths (`roundRect` returns undefined); a token whose TEXT is `,`/`)`/`(` steers the parser whatever its kind (`IF(",",1)`); `COUNTIF` with more than two arguments behaves as `COUNTIFS`; `ROW(A5)` is `#VALUE!` (a single reference evaluates to its value). |

### Parity (`cargo test -p uo-xlsx --features grid,facet --test cf_parity`; capture `tests/captures/sheet-cf.{capture,side.gz}`, 6.5 KiB + 42 KiB, made by `js/capture-cf.mjs`; 40 generated workbooks `tests/captures/workbooks/cf1/`, 200 KiB, by `js/lib/gen-cf.mjs`)

The capture runs the real element headless (the harness of T10a, `shouldRecalcOnOpen = () => false` as C3a, `Date` frozen,
TZ = UTC) and calls its own `cfEngine().at(col, row)` for every cell of the sheet's CF ranges inside the used area + 2;
per cell with a result, the canonical JSON of the `CfResult` (the dxf `Fill` as the model's, bars and icons with their
colours). The `cf1` group: 16 hand-made workbooks (every `cellIs` operator with blanks/text/errors; 2/3-colour scales with
every cfvo type, a middle point clamped above and below, min = max, text in the range; 2007 and x14 data bars with
negatives, the three axis modes, lengths, gradient/border/negative colours, `showValue`; all 20 icon sets + `NoIcons` +
an unknown set, reverse, `gte="0"`, custom x14 icons; top/bottom N and % with ties, rank 0/huge/NaN; above/below average
with `equalAverage` and standard deviations; duplicates/unique over numbers, case-folded text, booleans, blanks, errors,
overlapping ranges; the four text rules with and without formulas; blanks/errors; the ten time periods around the
month/week boundaries of 2025-01-15 in the 1900 and 1904 systems; priorities, `stopIfTrue`, shared priorities, overlapping
dxfs, multi-range formats; cross-sheet formulas with quoted/accented/missing names; dxf number formats over numbers/text;
99 formulas of the evaluator's functions) + 24 seeded random workbooks (random data kinds incl. non-canonical `<v>`,
inline/shared strings, `t="d"`, formulas; random rules of every family).

| Run | Input | Result |
|---|---|---|
| CI (`cf_ci`) | 30 `x1` + 40 `cf1` + 5 samples: 67 CF sheets, **3,417 cells evaluated, 1,682 results** | 0 mismatches |
| CI (`cf_ci`) | `evalFormula` over a fixed table in 3 contexts (relative shift, A1, XFD1048576 + 1904): 361 hand-picked traps (number printing, `-0`, `1e21`, wrap-around, sheet names, every function's edges, `SEARCH`/`FIND` starts 0/−1/1.5/NaN, `MID`/`LEFT`/`RIGHT` with NaN/∞, wildcards, criteria, dates out of range, surrogates, `ß`/`İ`/Σ case mapping, odd syntax) + 3,000 seeded random formulas (token soup) | **3,361 × 3 equal** |
| CI (`cf_ci`) | `paintCfIcon` (22 sets × 8 indices incl. −1/7/NaN × 2 boxes) and `paintDataBar` (6 bars × 5 geometries) over a recording canvas | 382 equal |
| local (`UO_CF_BIG=1`, release, 0.9 s; capture 5 s by `capture-cf.mjs --big`) | 300 `cf-big` generated workbooks (20–200 rows) + the 400 `x1-big`: 911 CF sheets, **129,276 cells, 75,471 results** | **0 mismatches** |

Every count passed at the first complete run except one: `3TrafficLights2` (the `roundRect ?? rect` fall-through,
C3b-11), fixed in the code. **Displays under CF** (`grid_parity`, the C3a capture's `d<i>` facets, which already hold the
TS `debugCellDisplays` with the CF layer): the 22 CI sheets C3a skipped are compared now through `layout_cell_cf` except
the 3 that also have tables/pivots (C3c): CI 6,404 cells equal, of which **1,792 cells of 19 CF sheets**; local x1-big
589,637 equal, of which **247,947 cells of 471 CF sheets** (84 sheets with CF and tables/pivots left to C3c). 0 mismatches.

### Memory (`tests/cf_memory.rs`, `uo-alloc`)

| Gate | Result |
|---|---|
| M1 | an engine per CF sheet of the 40 `cf1` + 30 `x1` workbooks, every cell of its ranges (≤ 60 × 20 per range), the book dropped and the `uo-numfmt`/`uo-text` caches cleared: live bytes back to exact zero; `invalidate` after a warm pass returns the engine to its built size exactly |
| M2 | 800 scrolling frames (45 × 10 cells, a new window each frame) over 20,000 rows with ten rules, memo cap 4,096: flat at tolerance 0 B after warm-up (full tables replace slots in place) |
| M5 | memo cap 1,000 → 512 slots, `memo_len() ≤ 1000` over 30,000 cells; a 1-byte duplicate-table budget keeps only the table in use; `invalidate` empties both |
| M3 (`cf_bench`, release) | engine after the bench: ten rules 100k rows **280,692 B** (memo 4,096 slots × 56 B = 229 KB + rules + 977 distinct duplicate keys), giant-1m 230,400 B; a warm viewport allocates **0 B** |

### Security (`tests/cf_hostile.rs`, `tests/cf_fuzz.rs`, fuzz target `cf_eval`)

On a 1 MiB stack (debug): 100,000 nested parentheses, 200,000 unary minuses, 200,000-term `+` and `^` chains, 50,000
nested `ABS(`, 100,000 `%`, 70,000 quotes, 30,000 `A1:` → refused in < 2 s each; the deepest accepted shapes (383-term
chain, 120 parentheses, 60 nested functions) parse and evaluate. 20,000 seeded token-soup formulas through parse and two
contexts (incl. a NaN clock). A sqref covering the whole sheet three times with a colour scale, duplicates, a 10^20 rank
and `COUNTIF($A:$XFD,A1)`; 30,000 rules; 100,000 rectangles; absurd attributes (dxf ids out of range, a 10^29 priority,
`99999Arrows`, ±1e999 cfvos, `0/0` formulas, broken colours, `minLength=-5`), NaN/huge clocks, `bar_rects` at 1e12/NaN
sizes: no panic, bounded time. Fuzz target **`cf_eval`** (`core/fuzz/src/cf_eval.rs`, appended; mode 0 = a formula over a
table in three contexts, mode 1 = any `<conditionalFormatting>`/`<extLst>` tail in a minimal package, 30 × 12 cells twice +
after `invalidate`, bars and icons painted; 15 seeds in `seed.rs`): the stable fallback driver could not be relinked
(its `fallback.exe` was held open by another session), so the target ran through `tests/cf_fuzz.rs`, which includes the
same file under a seeded mutation loop (bit flips, inserts, deletes, token splices, crossover): **8,872,235 executions in
170 s, 0 crashes, slowest input 6.1 ms**. No `unsafe`.

### Performance (native, i5-14600KF, release, medians; `examples/cf_bench.rs`; TS: `js/bench-cf.mjs`, Node 24, same machine and day; other agents shared the CPU: the quiet runs)

Viewport = 45 rows × 34 columns (1,530 cells, C3a's 1080p). `cold` = a new engine + statistics + the viewport; `warm` = the
same viewport again; `scroll` = a new viewport per frame with the statistics kept; `stats` = the statistics alone.

| Scenario | Rust | TS | Ratio |
|---|---|---|---|
| ten rules over 100,000 rows × 10 columns (2 colour scales, data bar, icon set, top 10 %, above average, `between`, two expressions, duplicates): cold | **12.5 ms** (12.5–21 under load) | 141–168 ms | 0.09× |
| — warm (the user's budget: well under 1 ms) | **0.0057 ms**, 0 B allocated | 0.0126–0.0138 ms | 0.45× |
| — scroll | **0.066 ms** | 0.32–0.49 ms | 0.2× |
| — statistics | **12.4 ms** | 145–164 ms | 0.09× |
| T13 row: giant-1m (10,000 × 100) with a 3-colour scale + a formula rule over all of it: cold | **8.4 ms** | 78–115 ms | 0.11× |
| — warm | **0.0054–0.0062 ms**, 0 B | 0.0059–0.0096 ms | 0.6–1.0× |
| — scroll | **0.21 ms** | 1.5–2.6 ms | 0.1× |
| — statistics (1,000,000 numbers sorted once) | **8.0–8.4 ms** | 74–96 ms | 0.1× |

History (the 10% rule starts here): the first engine kept a two-generation `HashMap` memo of 120-byte results: warm 9.8 µs
on giant-1m (TS 6.4): slower than the TS. A 48-byte `CfCell` (bars recomputed from the rule, C3b-6) and the open-addressing
memo brought it to 6.4 µs, the row-local home slot (C3b-5) to 5.7 µs. The duplicate table built from the lanes (no string
per cell) took the ten-rule statistics from ≈ 20 ms to 12.4 ms. Warm on giant-1m is at parity with the TS rather than
below it (3.7 ns per `at`, mostly the 48-byte copy and the probe): see open item 1. wasm is not measured here (the build is
clippy-clean for `wasm32-unknown-unknown`).

### Lint and files

`clippy -D warnings` clean native and `wasm32-unknown-unknown` on `uo-xlsx` (`--lib --tests --examples`, `grid,facet`) and
without features; `tests/grep-bans.sh` clean; `float-casts.sh` clean for `uo-xlsx` and no float→int cast in `cf/` with
`grid` either; `rustfmt` on the new files. `check-changed.mjs` not run (it selects the whole workspace; the orchestrator
asked not to, disk). Files: `src/grid/cf/{mod,value,formula,engine,layer,icons}.rs`, `tests/cf_{parity,memory,hostile,fuzz}.rs`,
`tests/support/cf_pkg.rs`, `examples/cf_bench.rs`, `js/capture-cf.mjs`, `js/lib/gen-cf.mjs`, `js/bench-cf.mjs`, the capture
pair and `tests/captures/workbooks/cf1/` (40 files). Outside the module: one line in `src/grid/mod.rs`; `Cargo.toml` (the
`cf_bench` example with `required-features`); `tests/grid_parity.rs` (CF sheets compared through the layer, the totals);
`core/fuzz` (appended: `src/cf_eval.rs`, `fuzz_targets/cf_eval.rs`, its `[[bin]]`, the `lib.rs` registration, the seeds in
`seed.rs`, and `"grid"` added to the `uo-xlsx` features of its dependency line). Nothing in `uo-calc`, `src/xls*`,
`capture-sheet.mjs`, `capture-grid.mjs`.

**Additive helpers wished from uo-calc** (not applied; the module is being restructured by another agent): `dates::{date_utc,
utc fields of new Date(t) incl. getUTCDay}` public (the same V8 port is repeated in `cf/value.rs`); a `Store::each` that
reuses its cursor buffer (one `Vec` per call today; the CF statistics and the formula `each` call it per range).

### Open items

1. **Warm path vs the TS**: at parity on giant-1m (5.7 µs vs 5.9–9.6), 0.45× on the ten-rule sheet. A row-run API for C4
   (`at_run(store, row, c1..=c2, &mut [Option<CfCell>])`, one probe per run) or keeping the previous frame's layer block would
   take it well below; decide with C4's emission loop.
2. Statistics sort each range list (O(n log n)); only the average/standard-deviation sums need the ascending order —
   colour scales, top-N and percentiles could use selection (O(n)).
3. C4: paint the fills/fonts/borders of the dxfs, the bars and icons (`CanvasOp`/`BarRect` → display-list items), the
   hidden values. C5: `invalidate` on edits (the TS drops only the edited sheet's engine), rebuild on format/name changes.
4. (**closed by C3c**) CF sheets that also have tables/pivots: their displays are compared with C3c's table layer.
5. Run the real fallback driver on `cf_eval` when `core/fuzz/target/release/fallback.exe` is free (`cargo run --release
   --no-default-features --features fallback --bin fallback -- --secs 170 cf_eval`).
6. Merging `cf-formula` into the calc (one formula language) is evolution after M5 (as decided).
7. wasm timings.

**Process metrics.** C3b (Opus 5.5): one session, **56 minutes** of wall time measured (11:36:37 → 12:33:10 UTC), about 130
tool calls, no round with a verifier. Rework inside the session: (1) the only parity difference of the first complete run
(the `roundRect ?? rect` fall-through of `3TrafficLights2`), fixed in the code; (2) performance: the warm viewport was slower
than the TS with the first memo (9.8 vs 6.4 µs) — compact `CfCell` + open-addressing memo + row-local slots (5.7 µs); the
duplicate tables built without a string per cell (20 → 12.4 ms); (3) clippy (disallowed `f64::min`/`max` in tests, redundant
guards). Environment: the fuzz crate's `fallback.exe` was locked by another session (C3b-security above); disk D: at
≈ 10 GB free, so everything was built in `core/target/sheet-c1` only.

## C3c — as built (2026-11-24, Sonnet 5.5)

Frontier C3c of T9: table and pivot styles, the cell's paint layers, borders, fills, the spill border and the rest of
`grid-layout.ts` (feature `grid`, `src/grid/`). The default build is the writer as before. Verified against the frozen TS
(`ts-ref-092` at `5332dbfa`) through the captures below. Closes C3a open item 2 (the table layer of the displays) and C3b
open item 4 (CF sheets with tables/pivots).

### Code

| Module | Where | TS source |
|---|---|---|
| Colours (`Color`: packed `#rrggbb`, else a palette text), `Palette` | `paint_rules/mod.rs` | the CSS strings of every `Fill`/`BorderEdge`/`Font`/`Dxf` |
| Border styles and ranks, `winning_edge`, `edge_extent`, corners, the 1-px runs of a segment (`emit_edge`), diagonals | `paint_rules/border.rs` | `borders.ts` |
| Fills as paint data (`FillRef`, `PaintFill`, `fill_paint`, `path_gradient_rgba`), the 17 pattern masks | `paint_rules/fill.rs` | `fills.ts`, `PATTERN_MASKS` |
| Spill rectangle, table-handle rectangles, `frozen_extent`/`px_to_index`/`index_screen_pos`/`boundary_at`/`px_to_col_width_chars`/`px_to_row_height_pt` | `paint_rules/misc.rs` | `spill-border.ts`, `paintTableHandle`, `grid-layout.ts` |
| `layout_rich_lines` | `paint_rules/rich.rs` | `layoutRichLines` |
| Elements, specs (built-in + custom), `apply_element`, `table_cell_format`, `apply_outline`, `parse_range` | `table_style/mod.rs` | `table-styles.ts` |
| The 144 built-in definitions (generated by `js/gen-paint-data.mjs`, `--check`; `&'static`, binary search) | `table_style/data.rs` | `table-styles-data.ts` |
| Pivot regions: the page fields, the main loop, the filter buttons | `table_style/pivot.rs` | `pivot-styles.ts` |
| `PaintBook` (fills/fonts/borders of `styles.*`), `CfPaint`, `SheetPaint`, `PaintFrame` (+ the border pass), `PxEdges`, `layout_cell_layers` | `paint.rs` | `styleAt`, `applyTableLayer`, `applyCfLayer`, `buildTableLayer`, `paintGridBorders` |

`merge index` and `bisectLE` of `grid-layout.ts` were C3a's (`MergeIndex`, `Geometry::bisect_le`): not repeated.

### API for C4

- **Per workbook**: `PaintBook::build(&book.styles)` (`sync` when the XfPool adds fills/fonts/borders); `palette().text(color)`;
  `arena()`; `fill_paint(fill_ref, x, y, w, h, ox, oy) -> FillPaint` (= the canvas calls of `paintCellFill`: `Solid(c)`,
  `Pattern{rows, fg, bg, phase}`, `Linear{p0, p1, stops}`, `Path{inner, stops, w, h}` + `path_gradient_rgba` for the raster,
  `Nothing`); `border(i).diagonal_strokes(x, y, w, h)` (`paintDiagonals`: colour, width, dash, clip, 1–4 lines).
- **Per CF engine**: `pbook.attach_cf(&eng) -> CfPaint` (dxfs and stop colours as paint data; rebuild with the engine).
- **Per sheet**: `SheetPaint::build(&mut pbook, &worksheet, &styles, &cx)`: O(tables) (the regions, their specs resolved once
  per distinct style name; **no per-cell map**). `filter_at(col, row)`, `table_end_at`, `format_at` (1-based; scan everything:
  tests) and `xf_index(store, ix, row0, col0, cell)` (the TS `xfIndexAt`, with the column styles).
- **Per frame**: `PaintFrame::resolve(&PaintInputs{book, sheet, styles, store, ix}, cf: Option<(&mut CfEngine, &CfPaint)>,
  first_col, last_col, first_row, last_row)` (1-based, inclusive; resolves the region + 1 cell around it, the border pass
  needs the neighbours). `frame.cell(col, row) -> &CellPaint { fill: FillRef, filled, font: FontPaint{color, bold, italic,
  underline, strike}, border: [Edge; 4], table_border: [Edge; 4], border_ix, has_cf, … }` (`Copy`, 104 bytes; the final result
  of xf → table/pivot → CF), `frame.filter_at(&inp, col, row)`.
- **Border pass**: `frame.border_segments(&merges, show_grid, first_col, last_col, first_row, last_row, &px, &py, ax, ay,
  &mut |seg: BorderSegment|)` in the TS drawing order (all vertical segments row by row, then all horizontal ones);
  `seg.rects(clip, &mut |r: BorderRect{rect: PaintRect{x, y, w, h, erase}, color}|)` = the `fillRect`s of `paintHEdge`/
  `paintVEdge` (an erasing rectangle is `#ffffff`). `PxEdges::fill(&geometry, first, last, scroll)` / `.at(c)` give `px`/`py`
  (`Math.round(xs[c-1] - scroll)`) from one sequential pass (`Geometry::edge` costs up to 256 additions: do not call it per
  boundary). **Pass `clip = Some((0, viewport_px))`**: the TS has none and a hostile column width of 10^9 px would loop that long.
- **Text under the layers**: `layout_cell_layers(&CellView, table, env, ix, row, col, cell, col_px, zoom, scratch, out,
  tf: Option<&TableCellFormat>, cf: Option<(&CfEngine, &CfCell)>)` (the table layer's bold/italic and the CF's; `showValue="0"`
  hides). `SheetPaint::format_at` gives the `tf` of a cell (a frame-less call; C4 can keep the frame's `font` and ask only for
  the flags).
- Data bars, icons: C3b's `bar_rects`/`icon_ops` (unchanged).

### Decisions (declared; the observable output equals the TS on every capture)

| Id | Decision |
|---|---|
| C3c-1 | **Colours are `Copy`**: `Color(u32)` = `0x00RRGGBB` for the exact `#rrggbb` text (any case: the case is not observable on a canvas and the TS `sameColor` lower-cases), else a slot of the book's `Palette` holding the lower-cased text (`#abc`, `#NaNNaNNaN` of a NaN colour-scale factor, `#red`…). The palette only grows at build (book, dxfs, specs, CF stops); a frame never adds to it. |
| C3c-2 | **JS object-property names are not styles**: a table style named `constructor`/`__proto__`/`toString` makes `parseBuiltin` throw in the TS (the definition is a function), a border style or pattern name of that kind reads `BORDER_RANK`/`PATTERN_MASKS` garbage. Here they are unknown names (no table style; border rank 6 like any unknown style, solid dashes; the pattern paints `bg`). Not captured (the TS throws). |
| C3c-3 | **The dash quirk is kept**: `run()` marks "no dash open" with `start = -1` and tests `start < 0`, so at a NEGATIVE coordinate every lit pixel restarts the dash and none is emitted (a dash crossing 0 begins at 0). Found by the parity run (scrolled sheets: the first column). `emit_edge`'s `clip` only intersects the run with the viewport: with `lo >= 0` the rectangles are the TS's. |
| C3c-4 | **Layers on demand, in the TS order**: a table replaces what an earlier table gave a cell when its own format is non-empty, its `tableBorderDxfId` outline lays over it side by side; then the pivots (page-field cells merge onto what is there; the main loop replaces). Filter buttons: last writer wins (table filters, sheet autofilter, pivot buttons). A table whose `ref` is not a range gives nothing, not even its filter buttons. A frame lists the regions that touch it once (`collect`), so a cell pays only for those. |
| C3c-5 | **Fills**: `FillRef::{None, Solid, Id}`; a fill that paints nothing is `None` (`hasFill` false); a table element keeps `Option<FillRef>` because the TS object can exist and paint nothing (a gradient without stops overrides the earlier element's fill with nothing). A one-stop gradient is its colour; a name without a mask paints `bg`; the path gradient's stops are sorted stably (a NaN position keeps its place: V8's sort of an inconsistent comparator is unspecified); past 4,000,000 pixels the TS paints the first stop (the same here). |
| C3c-6 | **Final font facets** follow `applyTableLayer` then `applyCfLayer`: the table's colour only when the cell's own is missing or equals the Normal font's (`sameColor`, a missing one is `#000000`), `bold`/`italic`/`underline`/`strike` only turn ON; the CF sets them either way. Colours, sizes and names of the font stay in `fonts[xf.font]`. |
| C3c-7 | **Absent cells take the row/column style here, not from the store**: the reader (C1a) never calls `Store::set_col_styles` and `Store::default_style` reads a style as `u32` (NaN/negative → 0); `SheetPaint::xf_index` keeps its own `colXf` (`defaultXfMaps`: later `<col>` wins, style 0 skipped, columns up to 16,384, built newest-first with a next-free pointer: O(columns + definitions)) and answers the TS double (a NaN or out-of-range index is the empty style). **Open item for C1a**: load `<col style>` into the store and make `default_style` return the double. |
| C3c-8 | **Hostile caps**: at most `MAX_REGIONS` = 16,384 tables, pivots and filters per sheet (the first ones); pages of a pivot at most 10^6. The TS has none (a table over `A1:XFD1048576` builds 17 billion map entries and never returns; here it is a rectangle). |
| C3c-9 | **Frame cap**: past `MAX_FRAME_CELLS` = 262,144 cells (a 1080p window holds ≈ 1,500) the frame holds nothing and the pass draws no border; the TS stops at 4,000,000 (400 MB of cell data here). |
| C3c-10 | The edge style `none` and `""` are never edges (the reader drops them); `BStyle::Other` (an unknown non-empty text) ranks 6 like `thin`, has no extent and paints solid dashes (`dashOn` default). |
| C3c-11 | Pixel positions are `i32` (wrapping arithmetic, `Math.round` through `uo_jsnum`); region coordinates of tables and pivots are `f64` like the TS (`parseInt` of the reference digits: any double), so stripes of a weird size (`size="2.5"`) and hostile references behave as the TS. |
| C3c-12 | **The TS `debugCellDisplays` applies the table layer only when the sheet has conditional formats** (it reads `styleAt` then, `resolveStyle` otherwise), but the painter always uses `styleAt`. `grid_parity` compares the displays accordingly (CF + tables through `layout_cell_layers`, tables alone without the layer); the paint capture's own display facet always goes through `styleAt` (what is painted). |
| C3c-13 | `CellPaint` carries no `CfCell`: C4 asks the engine again for bars/icons (a memo hit) when `has_cf`. A pivot's `bbox` includes its page-field rows and filter buttons above the range. |

### Parity (`cargo test -p uo-xlsx --features grid,facet --test paint_parity`; capture `tests/captures/sheet-paint.{capture,side.gz}`, 35 KiB + 188 KiB, made by `js/capture-paint.mjs`; 14 generated workbooks `tests/captures/workbooks/paint1/`, 218 KiB, by `js/lib/gen-paint.mjs`; total committed 441 KiB)

The capture runs the real element headless (the harness of T10a, `shouldRecalcOnOpen = () => false`, `Date` frozen, fake DOM with
recording canvases for the pattern tiles and the path-gradient raster) over, per workbook and sheet, the region A1 to (used area
+ 2, at most 60 x 120): the table layer of every cell (`tableFmt`), the filter buttons and handles, the resolved spec of each
style name, the final `styleAt` (fill as paint, font facets, own and table borders, diagonal, layer flags), the canvas calls of
`paintCellFill` (zoom 1.1, scroll 29.25 x 13.5) and `paintDiagonals`, the `fillRect`s of the REAL `paintGridBorders` at two
zoom/scroll settings (digests; `--lines` keeps the lines), and the displayed text through `styleAt`. `misc/*`: the pattern
masks, `winningEdge`/`edgeExtent` over every style pair, `paintHEdge`/`paintVEdge` over 14 styles x 4 corner pairs x 4 anchors x
erase x direction, the 144 built-in styles under 3 themes (+ unknown and JS-property names), the grid-layout helpers over
zoomed edges with frozen panes, spill/handle rectangles, `layoutRichLines`. The `paint1` group: every built-in family (21
light, 28 medium, 11 dark), 84 pivot styles over compact/tabular layouts with subtotals, sub-headings, blank rows and page
fields, the 64 banding/header/total/first/last combinations, custom styles (stripe sizes 1.5/2/3, dxf borders and outlines,
gradient and pattern dxf fills, unknown elements and dxf ids, a style with no elements), overlapping tables, direct formatting
and conditional formats over tables and pivots, filters (hidden/active buttons, header-less tables, the sheet autofilter),
every border-style pair (13 x 13) and dense random borders with merges, hidden columns, row/column default styles, all 17
patterns and 14 gradients, diagonals, and hostile references. Pivots are minimal definitions (no cache: the TS reader reads
`location`, the items and the flags only).

| Run | Input | Result |
|---|---|---|
| CI (`ci_paint`) | 14 `paint1` + 30 `x1` + 5 samples: 101 sheets (46 with a table/pivot/CF layer), 68,047 cells resolved, 9,346 displays | **151,600 lines + 832 facets equal, 0 mismatches**; + 20,123 lines of 27 sheets with a cell at a position named by another `r` (accepted if different; all equal) |
| CI (`grid_parity`) | the displays of the 3 sheets with CF AND tables (skipped in C3b) through `layout_cell_layers` | 6,723 cells equal in total (+319 cells), 0 mismatches |
| local (`UO_PAINT_BIG=1`, release, 4 s; capture 15 s by `capture-paint.mjs --big`) | 160 `paint-big` (random mixes) + 400 `x1-big`: 1,525 sheets (967 with a layer), 2,587,909 cells resolved, 93,789 displays | **2,659,579 strict lines + 12,519 facets equal, 0 mismatches**; 580 odd-ref sheets: 1,876,328 of 1,893,349 lines equal, the rest are 9 facets of 2 workbooks (`x1-big/0007`, `/0257`: cells whose `r` names another position, C3a-9), accepted |
| local (`UO_GRID_BIG=1`) | `grid_parity` over the 400 `x1-big` | 627,929 display cells equal, of which 286,239 under CF and **84 CF+table sheets (38,292 cells now compared)**, 0 mismatches |

Round history: the first complete run found two classes — the dash quirk of negative coordinates (C3c-3) and the column default
styles the reader does not load (C3c-7) — then NaN geometry beyond `maxCol`/`maxRow` in my own capture lines (the TS reads
`undefined` past a `Float64Array`: the test now reads `edge()` as `NaN` there) and the 9 odd-ref facets. Not compared and why:
Chromium pixels (C4's harness); the pixels of the pattern tiles (compared as mask, colours and phase) and gradients (as
endpoints/stops; the path gradient raster by SHA-256 of its RGBA); the `save`/`clip`/`restore` calls of `paintDiagonals`
(strokes are compared); displays of x1/sample sheets with tables and no CF (the TS helper skips the layer, C3c-12: the `paint1`
displays cover it); a table style named like a JS property (the TS throws, C3c-2); real Excel pivot tables (none in the
corpus: the generated ones carry the same attributes the reader reads).

### Memory (`tests/paint_memory.rs`, `uo-alloc`)

| Gate | Result |
|---|---|
| M1 | the whole pipeline (paint book, sheet layer, CF engine, a frame 30 x 60, the border pass) over the 14 `paint1` + 40 `cf1` + 30 `x1` workbooks, dropped and the `uo-numfmt`/`uo-text` caches cleared: live bytes back to exact zero |
| M2 | 800 scrolling frames (resolve 45 x 34 + the border pass + every rectangle) over a 20,000-row sheet with two tables: flat at tolerance 0 B after warm-up; **a warm frame allocates 0 B** |
| M3 | table A1:H20000 → the sheet layer is **544 B** (its definition, not its cells); 600 tables 131,104 B (218 B per table); the paint book 548–1,076 B; a frame 172,741 B for 46 x 36 cells (104 B per cell, reused) |
| M5 | past `MAX_FRAME_CELLS` the frame is empty and the pass emits nothing; at the cap it resolves; 16,484 tables keep `MAX_REGIONS` |

### Security (`tests/paint_hostile.rs`)

Absurd style indices (cells `s=9999`/`4294967295`/`-5`, rows and columns with NaN/negative/1e30 styles, xfs with `fillId`/`borderId`
9999/-1/NaN/4294967295, custom elements with dxf ids -1/99999999999 and sizes 0/NaN); 12 tables that overlap, cover
`A1:XFD1048576`, have impossible references (`A0`, `:`, `nope`, a third part, `$B$2`, rows past the sheet) + a pivot with
page counts of 2,000,000 and negative header offsets, frames at the far corners of the sheet (rows 1,048,570, `u32::MAX - 3`);
2,000 tables over one viewport (< 30 s in debug; 1.7 s in total here); 400 seeded attribute mutations of a workbook with
tables, a pivot, custom styles, dxfs with gradients and borders, a merge and filters (tokens such as `NaN`, `1e308`,
`4294967295`, `A1:ZZZ9`, `""`: > 150 of them open and run end to end); `emit_edge` at the edges of `i32` with and without a clip,
fills over NaN/∞/negative geometry and a path gradient past the pixel cap, `px_to_index`/`boundary_at` with NaN/∞,
`layout_rich_lines` over a 2,000-character word, lone surrogates and NaN widths. No panics, bounded time. No `unsafe`. No fuzz
target was added (open item 4).

### Performance (native, i5-14600KF, release, medians; `examples/paint_bench.rs`; TS: `js/bench-paint.mjs`, Node 24, same machine and day; other agents shared the CPU)

The work of one 1080p frame (45 rows x 34 columns + 1 around): resolve every cell (xf, table/pivot layer, fill, font facets,
borders), the border pass with every rectangle, the fill paint data. TS = `styleAt` per cell + the real `paintGridBorders` +
`paintCellFill` on counting canvases. `layer build` = the sheet layer (TS: `buildTableLayer`, which maps EVERY cell of every table).

| Scenario | Rust warm | TS warm | Ratio | Rust scroll | TS scroll | layer build (Rust / TS) | cold frame (Rust / TS) |
|---|---|---|---|---|---|---|---|
| `table`: 50,000 x 12, one table A1:H50000 + fills/borders | **0.086 ms**, 0 B | 0.721 ms | 0.12× | 0.087 ms | 0.861 ms | **0.003 ms** / 189 ms | 0.20 / 3.8 ms |
| `many`: 600 tables stacked | **0.075 ms**, 0 B | 0.529 ms | 0.14× | 0.078 ms | 0.545 ms | **0.079 ms** / 7.6 ms | 0.12 / 1.5 ms |
| `borders`: 300 x 40, 52 xfs (every style x 4 fills), 19,917 rectangles | **0.370 ms**, 0 B | 2.161 ms | 0.17× | 0.364 ms | 2.203 ms | 0.001 ms / — | 0.61 / 6.7 ms |
| `giant`: giant-1m.xlsx, no layers | **0.030 ms**, 0 B | 0.439 ms | 0.07× | 0.030 ms | 0.263 ms | — | 0.06 / 0.37 ms |

History (the 10% rule starts here): no earlier record. `PxEdges` exists because `Geometry::edge` replays up to 256 additions per
call and the pass asks for every boundary of every row. The first allocation measure of a warm frame found 640 B: the test's own
per-frame `col_geometry`/`row_geometry` (geometry is cached per zoom, as C3a says). wasm is not measured here (the build is
clippy-clean for `wasm32-unknown-unknown`).

### Lint and files

`clippy -D warnings` clean native (`--all-targets --all-features --no-deps`) and `wasm32-unknown-unknown` (`--lib --features
grid,facet`) on `uo-xlsx` (the dependency `uo-calc` is mid-edit by another agent and does not pass clippy now); `tests/grep-bans.sh`
clean; `float-casts.sh` clean for `uo-xlsx` and no float→int cast in `grid/` with `grid` either; `rustfmt` on the new files
only (`table_style/data.rs` is generated and `#[rustfmt::skip]`; the pre-existing drift of other files is left). `cargo test -p
uo-xlsx --features grid,facet --lib --tests` green. Files: `src/grid/{paint.rs, paint_rules/{mod,border,fill,misc,rich}.rs,
table_style/{mod,pivot,data}.rs}`, `tests/paint_{parity,memory,hostile}.rs`, `tests/support/paint_{pkg,pkg_dense,run}.rs`,
`examples/paint_bench.rs`, `js/{capture-paint,gen-paint-data,bench-paint}.mjs`, `js/lib/{gen-paint,masks}.mjs`, the capture pair
and `tests/captures/workbooks/paint1/` (14 files). **Outside the module (additive)**: `src/grid/mod.rs` (the three module lines,
the doc rows, the re-exports), `src/grid/cf/engine.rs` (two methods: `CfEngine::stop_colors(rule)` — the stop colours without the
allocation `fill_color` makes — and `rule_count()`), `tests/grid_parity.rs` (the CF + table sheets compared through
`layout_cell_layers`, totals text), `Cargo.toml` (the `paint_bench` example). Nothing in `uo-calc`, `src/xls*`,
`capture-grid.mjs`/`capture-cf.mjs`/`capture-sheet.mjs`, `js/harness`.

### Open items

1. **C1a**: load `<col style>` into the store (`Store::set_col_styles`) and make `Store::default_style` return the double (NaN/
   negative = the empty style); then `SheetPaint::xf_index` shrinks to a store call (C3c-7).
2. C4: the emission order of the three passes (fills with the grid lines, text, borders, then markers) and the clip of every run
   to the canvas; `Pattern` tiles and `Path` rasters become display-list resources (`fill_paint` already says which); the
   overlay of the active selection and the spill border (`spill_border_rect`) are C4's.
3. `layout_cell_layers` repeats `layout_cell_cf`'s composition (C3a/C3b files untouched): once C4 settles the flow, fold the CF
   and table layers into one function and drop the other.
4. No fuzz target (the seeded mutation test of `paint_hostile.rs` stands in); add `paint_layers` to `core/fuzz` with the stable
   fallback driver when the fuzz crate is free.
5. `PaintFrame::resolve` asks the store per cell (`gather` + `row_meta` per absent cell); a run API over the lanes would halve the
   warm frame on sheets that are mostly absent cells (0.03 ms on giant-1m: not needed now).
6. Real Excel pivot workbooks (none in the corpus): the generated ones exercise the reader's attributes, not Excel's layouts.
7. wasm timings.

**Process metrics.** C3c (Sonnet 5.5, closed scope): one session, **53 minutes** of wall time measured (09:38:40 →
10:32:08 local, `date`), about 170 tool calls, no round with a verifier. Rework inside the session: (1) the parity run's first
real mismatches: the dash quirk of negative coordinates (C3c-3) and the column styles absent from the store (C3c-7); (2) my own
capture lines past `maxCol` (NaN edges) and the odd-ref sheets (accepted, as C3a-9); (3) the capture's tile cache is module-global
in the TS, so the pattern-tile stub had to be live for the whole element, not only around the recorded calls; (4) `uo-calc` did
not compile for ~4 minutes while another agent restructured it (waited); (5) clippy (`then`/`map_or`, an 8-argument test helper).
Environment: everything built in `core/target/sheet-c1` only; disk D: at ≈ 11 GB free.


---

## C5a — as built (2026-11-24, Sonnet 5.5)

Scope: JS and docs only. The edit operations of the frozen TS `<universal-sheet>` (`ts-ref-092`, `sheet/packages/sheet/src/universal-sheet.ts`, 4,593 lines;
line numbers below are that file unless a file is named) were inventoried and captured by `js/capture-edit.mjs`, so C5b can port the editor session against
them. No Rust, no TS source touched.

### Code

| File | Role |
|---|---|
| `crates/uo-xlsx/js/capture-edit.mjs` | the capture script (same harness, host injection and `CaptureWriter` as `capture-sheet.mjs`; imports its helpers, does not edit them) |
| `crates/uo-xlsx/tests/captures/sheet-edit.capture` (415 KiB) + `sheet-edit.side.gz` (363 KiB) | 80 scripts, 800 steps, 778 KiB in total, byte-identical across runs |

Run: `node core/crates/uo-xlsx/js/capture-edit.mjs` (3.2 s; `--only <substring of the script key>`, `--out`, `--no-xml`, `--ts-root`).

### What the element does NOT have (so C5b does not port it)

The TS element has no (insert/delete rows, columns and cells, sort and the filter UI were added natively later, see "Insert and delete rows, columns and cells" and "Sort, Remove Duplicates and the AutoFilter" below): insert/delete rows, columns or cells; sort; filter UI (the autofilter/table layer is read and painted only); series fill and the fill handle
(Fill Down/Right only); delete, rename, move or copy of a sheet (only `addSheet` at the end); defined-name editing (`updateDefinedNames` is a `sheet-core` library
function the host calls, `save-calc.ts:190`; the element never does); conditional-format, table, validation, comment, hyperlink or chart editing; page setup; outline
groups; paste-special other than values. They are absent from the inventory and from the capture; a backlog item, not part of the port.

### Operation inventory (47 operation ids; the id is the tag in the capture)

Common machinery (every row uses it): `record(label, cells, op, struct)` 2051-2062 snapshots `CellSnap`s before/after (`snapCells` 1953: `{col,row,edit,style,exists}`,
`edit` = the bar text), plus a `StructSnap` (`structSnap` 1968) when `struct`; it pushes an `UndoEntry {label, before[], after[], sel}` (`pushUndo` 1912; `UNDO_LIMIT`
100, 4431; clears redo) unless the call is non-struct and every cell's text and style are unchanged. `afterCells` 2198 re-derives the row/col xf maps, drops the CF
engine, regrids, repaints and fires `changed` (2078). `calc.edit` (`sheet-calc.ts:144`) marks `dirtySheets` through `host.touched` (`universal-sheet.ts:448`) for every
view whose values moved. XfPool = `sheet-calc.ts:556-853` (`apply` 600, `patch` 689 at save). "Dirty" columns: **D** = `dirtySheets`, **M** = `mergeDirty`, **V** = `viewDirty`
(the three sets `saveXlsx`, 909-930, reads: D picks the sheets whose `<sheetData>`/`<cols>` are regenerated, M adds `<mergeCells>`, V adds `<sheetView>`).
Row/col style, width, hidden and height changes are in the sheet part only (`<cols>`, `<row>` attributes); styles.xml grows only through the XfPool (`patchStyles` at save).

| Op id | Public API / UI command (`chrome-commands.ts` ids) | Private methods (lines) | Mutates | Undo record | Dirty | Proposed `Session` method |
|---|---|---|---|---|---|---|
| `entry.text` / `entry.clear` / `entry.formula` / `entry.refused` | `setActiveCellText` 3145; formula bar, `commitEdit` 3082 | `setCellValue` 3123 → `SheetCalc.edit` (`sheet-calc.ts:144-195`: `parseEntry`, `XfPool.derive`, `Engine.setCell`, `calculate`, `inferFormulaFormat`, `writeBack`); `recordCells` 2064 | cells (value/formula/type), cell xf (format hint, quote prefix), dependents on all sheets, maxCol/maxRow, spill ranges | label `typing`, 1 cell, edit text + style; not pushed when text and style are unchanged; refused entry (`ok:false`, localised message) pushes nothing | D (all touched views) | `enter(text) -> EditResult` on the active cell; core `edit(sheet, col, row, text)` |
| `entry.set` | `setCellValue` 3123 (host API, also used by every writer below) | as above | as above | none by itself | D | `set_cell_text(sheet, col, row, text) -> EditResult` (no undo) |
| `entry.editor` | `beginEdit` 2987, `commitEdit`, `cancelEdit` 3104, keys F2 / Enter / printable char (`onKeyDown` 1588-1700); `insertFunction` 2154 | editor `<input>` overlay (DOM), `barText` 1056 | nothing until commit; commit = `entry.text` (`typing`) | as `entry.text` | D | shell owns the input; Session offers `edit_text(col, row) -> String` (the `barText().edit`) and `enter` |
| `key.delete` | Delete/Backspace (`onKeyDown` 1633) | single cell: `recordCells('clearContents')` + `setCellValue('')`; range: `clear('contents')` | cell content | `clearContents` | D | `clear(Contents)` / `enter("")` |
| `fmt.font` / `fmt.fill` / `fmt.border` / `fmt.numfmt` / `fmt.decimals` / `fmt.align` / `fmt.format` | `setFont` 2454, `setFormat` 2414, `setBorders` 2484, `setNumberFormat` 2460, `adjustDecimals` 2465, `setAlignment` 2457; `bold`..`strike`, `fontColor`, `fillColor`, `grow`/`shrink`, `align:*`, `indent`/`outdent`, `wrap`, `borders:*`, `numfmt:*`, `decimal:inc/dec`, `dlg:formatCells` | `applyStyle` 2509 → `SheetCalc.styleFor` → `XfPool.apply`; `resolveNumFmt` 2425; `fitRowHeights` 747 when size/name/wrap/bold changes | cell xf of every cell in the range (empty cells are created, up to 100,000 cells, `MAX_FORMAT_CELLS`; beyond that only existing ones); cellXfs/fonts/fills/borders/numFmts growth; row heights (auto-fit, view only) | label `format` or `borders`, one `CellSnap` per cell of the range (style) | D | `format(range, StyleChange)`, `set_borders(range, kind, color)`, `set_number_format(range, NumFmtSpec)`, `adjust_decimals(range, i8)` |
| `fmt.lines` | same calls with a whole-column or whole-row or select-all range | `applyStyle` with `whole` → `setLineStyles` 2544 | `<col style>` runs (split/merged), `<row s customFormat>`, plus the xf of existing cells | one `StructSnap` + the cells that exist | D | same `format`/`set_borders` (the range type decides) |
| `merge` / `unmerge` | `merge` 2626 (`center` / `across` / `cells`), `unmerge` 2658, `mergeLosesData` 2616; `merge:*`, `merge:off` | `setMerges` 2602 (`ws.merges`, `mergedAreas`, view index), clears the covered cells (`setCellValue('')`), centre style on the origin | merge list (overlaps replaced), covered cells, origin xf | label `merge`/`unmerge`, cells of the range + `StructSnap` | D, **M** | `merge(range, MergeKind)`, `unmerge(range)`, `merge_loses_data(range) -> bool` (the confirm dialog is the shell's) |
| `fill.down` / `fill.right` | `fill` 2239; `fill:down` Ctrl+D, `fill:right` Ctrl+R | `writeCopy` 2264 (`SheetCalc.copyText` shifts relative references; xf copied) | target cells | `fillDown`/`fillRight`, the target cells | D | `fill(range, Dir)` |
| `clip.copy` / `clip.cut` | `copy` 2284, `cut` 2312; the DOM `copy`/`cut` events 2379; `copy`, `cut` | builds `InternalClip {sheet, rect, cells, text, cut}` + the TSV text (formatted values) | nothing (the clip) | none | none | `copy(range, cut) -> ClipText` (Session keeps the internal clip, `has_clipboard`) |
| `clip.pasteValues` / `clip.pasteText` / paste of the internal clip | `paste` 2314 (internal clip when text is absent or equals the last copy; else TSV text; `valuesOnly`); `paste`, `paste:values` | `copyText` (shifted unless cut), `valueText`; cut clears the origin; `writeCopy`; selection moves to the pasted block | destination cells and xf; origin cells on cut | label `paste` / `cutPaste`, destination + (same-sheet cut) origin cells; foreign TSV: one entry | D | `paste(at, Option<&str>, PasteMode)` |
| `clear.contents` / `clear.formats` / `clear.all` | `clear` 2211; `clear:*`, Delete | `setCellValue('')`, `delete cell.style` + `dropIfEmpty`; whole row/col: `setLineStyles(() => 0)` | content, xf, empty cells dropped, line styles when whole | `clearContents`/`clearFormats`/`clearAll`; `StructSnap` too when formats are cleared on whole lines | D | `clear(range, ClearKind)` |
| `find` | `find` 2877 (`allSheets`, `backwards`, `lookIn`, `wholeCell`, `matchCase`); `find`, `goto` | `matcher`, `searchText` 2857 | selection (and the active sheet) only | none | none | `find(opts) -> Option<(sheet, ref)>` (pure query; Session owns the selection) |
| `replace` / `replaceAll` | `replace` 2942, `replaceAll` 2954; `replace` | `replaceIn` 2923 → `setCellValue` per cell (edit text, case-insensitive RegExp-escaped) | cells (formula text too) | `replace` (1 cell); `replaceAll`: ONE entry with the before/after of every hit on every touched sheet | D (each sheet) | `replace(opts, text)`, `replace_all(opts, text) -> usize` |
| `view.freeze` | `freezePanes` 2683; `freeze:panes` / `topRow` / `firstCol` / `off` | `ws.pane = {xSplit, ySplit, topLeftCell, state:'frozen'}` or deleted; `v.frozenCols/Rows` | pane, scroll reset | `freeze`, `StructSnap`; no entry when unchanged | D, **V** | `freeze_panes(sheet, cols, rows)` |
| `view.gridlines` | setter `showGridlines` 2698; `view:gridlines` | `ws.showGridLines` | grid flag | `gridlines`, `StructSnap` | D, **V** | `set_gridlines(sheet, bool)` |
| `size.colwidth` / `size.rowheight` | `setColumnWidth` 2754, `setRowHeight` 2767; `col:width`, `row:height` | `applyResizePreview` 1255 + `commitResize` 1273 (the `<col>` run split, `customWidth`; `<row ht customHeight>`; 0 = hidden) | `ws.cols`, `Row.height`, view metrics | `columnWidth`/`rowHeight`, `StructSnap` (always pushed) | D | `set_col_width(cols, chars)`, `set_row_height(rows, pt)` |
| `size.drag` | mouse drag on a header edge (`onMouseDown` 1440-1470 → `onResizeDragMove/End` 1334-1358) | `resizeBefore = structSnap()`, preview, `commitResize`, `pushUndo` | same | `columnWidth`/`rowHeight`, `StructSnap` | D | `resize_commit(kind, index, px)` (the drag preview is shell) |
| `size.autofit` | `autofitColumns` 2779 (`autofitCol` 1308: widest formatted text, 2,000 rows scanned, canvas font measure), `autofitRows` 2786 (the row returns to automatic height); `col:autofit`, `row:autofit` | as above, `fitRowHeights` | widths / heights | `columnWidth`/`rowHeight`, `StructSnap` (pushed even when nothing changes) | D | `autofit_cols(cols)` (needs the `NeedMeasures` round trip, T7), `autofit_rows(rows)` |
| `size.hide` / `size.unhide` | `setHidden` 2804; `col:hide` Ctrl+0, `row:hide` Ctrl+9, unhide (also the hidden neighbours of the selection) | `ws.cols` run split with `hidden`, `<row hidden>`, view sets | hidden flags | `hide`/`unhide`, `StructSnap`; unhide with nothing hidden returns early | D | `set_hidden(kind, lines, bool)` |
| `fn.autosum` / `fn.insert` | `autoSum` 2164, `insertFunction` 2154, `getFunctionNames` 2149; `autosum:*` Alt+=, `function` | range: `record('autoSum')` + `setCellValue` per column below the range; single cell: only `beginEdit` with the guessed formula (nothing written until commit) | cells below the range | `autoSum`, one cell per column; single cell: the later `typing` | D | `auto_sum(range, Fn) -> AutoSum::{Written, EditText(String)}`, `function_names(lang)` |
| `sheet.add` | `addSheet` 2119; `sheet:insert` Shift+F11 | `saveXlsx` → `XlsxPackage.load` → `addSheetPart` → `loadXlsx` (the whole workbook is rebuilt; `dirty` carried; zoom kept; new sheet selected) | a blank worksheet part, workbook.xml, workbook rels, content types | the undo and redo stacks are EMPTY afterwards (observed) | all dirty sets cleared, the sheet is in the package | `add_sheet(name) -> String` (re-save + reopen, T8) |
| `sheet.select` | `selectSheet` 1002; `sheet:prev/next` Ctrl+PgUp/PgDn | selection reset to A1, scroll reset | selection only | none | none | `select_sheet(i)` |
| `book.new` | `newWorkbook` 2093; `new` | `loadXlsx(blankXlsx)` | everything | stacks reset | cleared | `Session::new_blank(lang)` |
| `undo` / `redo` | `undo` 1919, `redo` 1931 (Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z in `onKeyDown`); an open editor: Ctrl+Z cancels it and returns true | `restoreSnaps` 1985: struct via `restoreStruct` 2014, then per cell `calc.edit(edit text)` only when the bar text differs, style restored, `dropIfEmpty` when the cell did not exist; rows/cols xf maps rebuilt; `fitRowHeights`; selection restored (`restoreSelection` 1942) | the same facets as the op | moves the entry between stacks | D, plus **M** and **V** for every struct restore | `undo() -> bool`, `redo() -> bool` |
| `calc.recalc` | `recalculate` 2140; `calc:now` F9 | `SheetCalc.recalcAll` (`engine.recalc`, `writeBack`) | calculated values (volatile functions) | none | D only for sheets whose values moved (`writeBack` → `touched`); the capture's `entry-formula` scripts show no save change when nothing volatile exists | `recalculate()` |
| `host.defineName` (not an element op) | host calls `updateDefinedNames(pkg, upserts, removals)` (`sheet-core/src/save-calc.ts:190`) before `saveXlsx` | `<definedNames>` block rewritten in workbook.xml, unknown attributes kept | workbook.xml only | none | none (the host's package edit) | not a Session method: `save_calc::update_defined_names` of C1b (already ported) |

Also element state the shell keeps (no capture): `setZoom` 1017 (zoom is not saved), `goToRef`, `selectRange` 1791, `selectAll`, selection by mouse/keys, `ensureVisible`,
scroll, `getSelection`, `selectionStats` 1879, `isDirty`/`setDirty` 902-2090 (`changed` sets `dirty`; the host clears it after saving).

### Proposed `Session` API (C5b)

```
Session::open(bytes, SessionOpts { lang }) / Session::new_blank(lang)
// selection travels with undo (UndoEntry.sel): Session keeps { sheet, active, range } as data; the shell paints it
select(sheet, range) ; select_sheet(i) ; selection() -> Selection
// pure store/engine operations (everything below pushes one undo entry unless said otherwise)
enter(text) -> EditResult            set_cell_text(sheet, col, row, text) -> EditResult (no undo)
format(range, StyleChange) ; set_borders(range, kind, color) ; set_number_format(range, spec) ; adjust_decimals(range, delta)
merge(range, kind) ; unmerge(range) ; merge_loses_data(range) -> bool
fill(range, dir) ; clear(range, kind) ; copy(range, cut) -> ClipText ; paste(at, Option<&str>, mode) ; has_clipboard()
find(opts) -> Option<(sheet, ref)> (no undo) ; replace(opts, text) ; replace_all(opts, text) -> usize
freeze_panes(sheet, cols, rows) ; set_gridlines(sheet, bool)
set_col_width(cols, chars) ; set_row_height(rows, pt) ; autofit_cols(cols, &Measures) ; autofit_rows(rows) ; set_hidden(kind, lines, bool) ; resize_commit(kind, index, px)
auto_sum(range, fn) -> AutoSum ; function_names() -> Vec<String> ; edit_text(col, row) -> String (the bar text, pt-BR/en-US via the Translator)
add_sheet(name) -> String ; recalculate() ; undo() -> bool ; redo() -> bool ; undo_label()/redo_label() ; can_undo()/can_redo()
save() -> Vec<u8> (C1b `save::save` with dirty_sheets / merge_dirty / view_dirty accumulated by the ops above) ; is_dirty() ; set_dirty(bool)
```

Pure store/engine: everything above. Needs the shell (listed, not captured): the cell editor `<input>` and its keys (Enter moves down, Tab right, Escape cancels, blur commits;
autocomplete of function names), OS clipboard events (`onCopyEvent`/`onPasteEvent` 2379; the Session takes and returns text), every dialog and prompt (`chrome-dialogs.ts`:
column width / row height / go to / find / custom number format / format cells / merge data-loss confirm / sheet name for Insert Sheet), entry-error display (`us-entry-error`, the
`us-edit` and `us-change` events), mouse selection and the header-edge drag preview, zoom/scroll/`ensureVisible`, repaint, hyperlink following and comment tips, font loading
(`ensureSheetFonts`), the canvas measurement of autofit (a `NeedMeasures` round trip) and `recalcGrid` metrics.

### Capture format (`sheet-edit.capture` + `.side.gz`; the header comment of the script has the full list)

A record per script, key `edit/<scenario>/<workbook>/<lang>` (workbook = `x1/<NNNN>` from `tests/captures/workbooks/x1` or `samples/<file>`; lang = `formula-locale` pt-BR or
en-US, which also picks the entry texts and the localised refusal messages). A script opens the workbook FRESH in a new element, then runs 5-12 steps (one operation each; every
scenario ends with undo/redo pairs); scripts do not depend on each other. Literal arguments, no random choice; the coverage is the scenario table in the script (16 scenarios, each on
4 x1 workbooks chosen by feature hint (merge, frozen, hidden, names) with alternating languages, plus 1 sample). After the open (`o.*`) and after every step (`e<k>.*`):

| Facet | Content |
|---|---|
| `e<k>` / `e<k>.r` | `<op id> \| <description>`; the call's result (JSON; `EditResult`, find hit, widths, `throw:` text) |
| `.sel` `.sheets` `.dirty` `.xf` `.st<i>` `.ws<i>` `.rw<i>` `.d<i>` | carried forward: written only when the text differs from the previous step's (`o` always). Selection (sheet, active, range); sheet names + zoom + panes + gridlines + clipboard + canUndo/canRedo; `dirty` and the three private sets; cellXfs:numFmts counts; **store facet** per sheet (`count:digest` of the canonical cell lines of `sheet-x1`); worksheet model without rows (`cols`, `merges`, `pane`, `showGridLines`…); row metadata; display text of the ACTIVE sheet |
| `.undo` `.redo` `.utop` | stack shape `n:label[sheet:cells:S>sheet:cells:S] …` oldest first (S = has a `StructSnap`); digest of the top entry's before/after (cells `{col,row,edit,style,exists}`, struct canonical JSON) |
| `.save` `.chg` `.chgp` `.xmlfeat` | digest of the package after `saveXlsx` (name/len/sha lines); the parts that differ from the INPUT and from the PREVIOUS step (`-name` = removed); counts of the structural XML in the saved package (merge, pane, `<col>`, hidden cols/rows, row `ht`, `customFormat`, gridlines off, defined names, calcPr, sheets) |
| sidecar | the changed store lines (`+line`, `-r,c`), changed display lines, the model JSON when it changed, the top undo entry (≤ 4,000 chars), and for every part in `.chgp` the XML as a diff against the part's previous version (the input's on first change): `<prefix length>,<suffix length>,<JSON of the middle>` — the full text is `prev[..prefix] + middle + prev[len-suffix..]`. Drawings, charts, media and parts over 60 KB are digests only. The store/ws/rw/display lines of the open (`o`) are not repeated: `sheet-x1` has them |

The sidecar of step `o` holds the part digests of the opened package; the capture metadata has `@ops <op>=<steps>/<workbooks>/<languages>`.

Counts (steps / distinct workbooks; every operation has both languages and at least one sample): `entry.text` 70/13, `entry.formula` 35/11, `entry.editor` 25/5, `entry.clear` 5/5, `entry.refused` 5/5,
`entry.set` 5/5, `key.delete` 10/5, `fmt.font` 20/9, `fmt.fill` 10/5, `fmt.border` 20/5, `fmt.numfmt` 20/5, `fmt.decimals` 10/5, `fmt.align` 15/5, `fmt.format` 5/5, `fmt.lines` 20/5, `merge` 20/5, `unmerge` 10/5,
`fill.down` 10/5, `fill.right` 5/5, `clip.copy` 5/5, `clip.cut` 5/5, `clip.pasteValues` 5/5, `clip.pasteText` 5/5, `clear.contents` 10/5, `clear.formats` 10/10, `clear.all` 10/5, `find` 15/5, `replace` 5/5,
`replaceAll` 15/5, `view.freeze` 25/5, `view.gridlines` 10/5, `size.colwidth` 10/5, `size.rowheight` 5/5, `size.drag` 20/5, `size.autofit` 10/5, `size.hide` 10/5, `size.unhide` 15/5, `fn.autosum` 20/5,
`fn.insert` 10/5, `sheet.add` 10/5, `sheet.select` 5/5, `book.new` 5/5, `calc.recalc` 10/6, `host.defineName` 15/5, `undo` 145/21, `redo` 70/21. Total 800 steps in 80 scripts.

Reachability of the structural XML (scripts in which an edit CHANGED the saved package's count; the C1b open item "no committed capture reaches merge, pane or defined-name XML"): `<mergeCell>` 6 scripts,
`<pane>` 5, `<col>` definitions 18 (hidden cols 13), row `ht` 12, row `hidden` 13, row `customFormat` 6, `showGridLines="0"` 5, new sheets 5, `<calcPr>` 3, `<definedName>` 7 (the 5 `host.defineName` scripts, plus 2 `sheets` scripts where `newWorkbook` replaced a workbook that had names;
none through an element edit). Zero steps threw; `entry.refused` returns `ok:false` with the localised message (en-US and pt-BR texts differ).

### Observed behaviours C5b must reproduce (all in the capture)

- Undo never snapshots the store: the entry holds edit texts + xf indexes; undo RE-ENTERS the text (`calc.edit`) only when the bar text differs, so undoing an overwrite of a spill anchor restores the spill through the engine, and the xf indexes come back as numbers (the XfPool does not shrink; `.xf` shows it).
- Non-struct ops that change nothing push no entry; struct ops (`size.*`, `merge`, `freeze`, `gridlines`, autofit) push even when nothing visibly changed (the `.undo` shapes show it).
- `addSheet` empties both stacks (the package is reloaded) and keeps `dirty`; `newWorkbook` resets `dirty`.
- `replaceAll` is one entry across all touched sheets (`before`/`after` lists with a sheet index each); `paste` of a same-sheet cut records the origin cells too.
- Redo after a new edit is gone (`pushUndo` clears the redo stack); an undo restores the selection (sheet, active cell, range).
- The save marks: cell ops set D only; `merge`/`unmerge` D+M; `freeze`/`gridlines` D+V; undo of a struct entry sets D+M+V (observed in `.dirty` after `undo`). `host.defineName` is a package edit outside the three sets.

### Not captured, and why

The OS clipboard (the script calls `copy()`/`paste(text)` and the internal clip), dialogs, prompts, focus, the editor overlay beyond its value (the captured paths drive `beginEdit`/`commitEdit`/`cancelEdit` and the key handler with fake events),
mouse selection (the resize drag drives `onResizeDragMove/End` with synthetic events), zoom/scroll/paint (the display text is captured, the pixels are C4's), the font measurement of `autofitColumns` (the fake canvas measures 0, so the widths come
from the GDI tables fallback like the other captures; the result is in `e<k>.r`), the async font loading, and Excel's own opening of the saved files (the sheet-x1 caveat; `word-open`-style COM checks are C5b's gate).

### Lint and files

`node --check` clean; only `js/capture-edit.mjs` and the two capture files are new (`capture-sheet.mjs`, the other scripts, every Rust crate and the Sheet TS were not touched). No proprietary font anywhere (the workbooks are the committed x1 and samples).
Two runs (separate processes) give byte-identical `.capture` and `.side.gz` (checked with `cmp`).

### Open items

1. The capture saves after EVERY step (as `sheet-x1` does); the TS save has side effects on the package (`patchStyles`, `saveCalc` attribute rewrites), so a Rust session that saves only at the end can differ in the intermediate package digests — C5b compares the Session's step-wise save, or the final step only.
2. Defined-name XML is reachable only through the host function; a C5b `Session` need not expose it.
3. `size.autofit` widths depend on the measurement tables (no canvas text here): the Rust autofit uses the same `NeedMeasures` path; parity of the widths is only as good as the measured tables (C3a).
4. Sheets with more than 4 sheets, giant workbooks, tables/pivots edit and CF edit are not covered (the element has no such operations, or the sample is out of the budget); a 400-workbook `x1-big` run is possible by pointing `combos()` at `workbooks/x1-big` if C5b needs more breadth.

**Process metrics.** C5a (Sonnet 5.5, closed scope): one session, about 10 minutes (12:50-13:00) of wall time, about 50 tool calls, no verifier round. Rework: (1) the first run was 1.9 MiB (a sheet part per step plus whole display tables), cut to 778 KiB by carry-forward facets, a prefix/suffix XML diff and 4+1 combos per scenario; (2) a bash heredoc ate the backslashes of the first reachability regexes (they became backspace characters and counted nothing), so the audit patterns use character classes instead of `\b`; (3) the TS element has no insert/delete rows, sort, filter, series or sheet delete/rename/move, which the scope list assumed, so the inventory records the absence instead of capturing them.

## C2 — as built (2026-11-24, Sonnet 5.5)

Frontier C2 of T9: the `.xls` converter (feature `xls` = `read` + `uo-drawingml` with its `legacy` feature). A `.xls` (BIFF8, and BIFF5/7
inside a Compound File) becomes, in memory, **the same OOXML parts, byte for byte, as the frozen TS converter**
(`sheet-core/src/xls/*`, `ts-ref-092` at `5332dbfa`: 17 files, 5,542 lines), which then go through the normal reader (`Book::from_package`).
The default build is unchanged: the new dependency is optional, `lib.rs` gains one `cfg`ed line, `Cargo.toml` the dependency, the feature
edge and two `required-features` examples.

### Entry API (`uo_xlsx::xls`)

| Item | What |
|---|---|
| `convert(&[u8]) -> Result<XlsParts, XlsError>`, `convert_with(bytes, &XlsLimits)` | the package parts, in the order of the TS `Map` (`[Content_Types].xml` and `_rels/.rels` first, then workbook, its rels, each sheet with its comments/drawing/charts/media, styles, shared strings, theme) |
| `XlsParts` (`pub items: Vec<(String, Vec<u8>)>`, `get`, `contains`, `len`) | an insertion-ordered part map (a repeated name keeps its first place and takes the last bytes, as the JS `Map`); feed `uo_opc::Package::from_parts(parts.items, …)` |
| `Book::open_xls(bytes, ReadLimits) -> Result<Book, XlsOpenError>` | convert + `Package::from_parts` + `Book::from_package` (an inherent impl in `xls/mod.rs`; `book.rs` is untouched) |
| `is_xls_bytes(&[u8])` | the Compound File signature (`isXlsBytes`) |
| `XlsError::{Format(String), Encrypted, Limit(&str)}`, `XlsOpenError::{Xls, Read}` | typed errors; the TS throws `XlsFormatError` / `XlsEncryptedError` (Portuguese messages; here English, the shell localizes) |
| `XlsLimits { max_sheet_bytes, max_total_bytes }` | bounds of the output (defaults: the XML part cap and the total cap of `uo_opc::Limits`) |

### Code map (`crates/uo-xlsx/src/xls/`)

| Rust | TS (`sheet-core/src/xls/`) | Notes |
|---|---|---|
| `mod.rs` (`convert`, names, workbook.xml, `<definedNames>`, `<calcPr>`, content types, order) | `index.ts` | |
| `biff.rs` (records with CONTINUE joined, `Rd`, strings) | `biff.ts` | `Records` is an iterator over the stream, zero-copy when a record has no CONTINUE |
| `globals.rs` | `globals.ts` | fonts, formats, XFs, XFEXT, palette, SST, names, THEME, SUPBOOK/EXTERNSHEET |
| `formula.rs` (`decompile_into`, `formula_areas`, `num_text`) | `formula.ts` | single-buffer stack (C2-9); the function table is `data.rs` |
| `sheet.rs` (cells into an arena, rows, columns, merges, window, HLINK, NOTE/OBJ/TXO, CF/DV hooks) | `sheet.ts` | |
| `sheet_xml.rs`, `styles_xml.rs`, `theme_xml.rs`, `cf.rs`, `dv.rs`, `xmlw.rs` | `sheet-xml.ts`, `styles-xml.ts`, `theme-xml.ts`, `cf.ts`, `dv.ts`, `xmlw.ts` | |
| `officeart.rs` (the shape tree, `BlipStore`) | `officeart.ts` | records, FOPT (`Flavor::Sheet`), BStore, BLIP decoding and the msospt preset table are `uo_drawingml::odraw` |
| `geom.rs` (custGeom, arc, WordArt warps) | `odraw-geom.ts` | |
| `shapes.rs` (fills, lines, text bodies, metroBlob, pictures, groups) | `shapes.ts` | |
| `drawing.rs`, `metrics.rs` | `drawing.ts`, `grid-metrics.ts` + `excel-metrics-data.ts` | |
| `chart.rs` | `chart.ts` | C2-4 |
| `data.rs` | `FTAB_SRC` of `formula.ts`, `excel-metrics-data.ts` | generated by `js/gen-xls-data.mjs` (`--check` compares with the frozen TS) |

### Decisions (declared; the observable output equals the TS on every capture)

| Id | Decision |
|---|---|
| C2-1 | **Reuse**: `uo_opc::cfb` (the Compound File reader), `uo_opc::zip`/`flate` (the theme zip, the metroBlob zip, BLIP inflate), `uo_drawingml::odraw` with `Flavor::Sheet` (records, FOPT incl. the Sheet rule of keeping complex properties apart, BStore, BLIP decode, msospt → preset with `PresetVariant::Sheet`; its table already carried the Sheet differences), `uo_jsnum` (every number printed, `Math.*` through fdlibm), `uo_numfmt` (built-in format codes of the chart axes), the C1a `read::theme::INDEXED_COLORS_DEFAULT` and the `uo_opc` DOM (metroBlob XML with the `SHEET_XML` options). Nothing from `uo-pptx`: its `.ppt` OfficeArt reader is tied to `OaShape`. |
| C2-2 | **Strings are Rust `String`s.** Where the TS holds a lone surrogate (a split pair at a CONTINUE boundary, `fromCharCode` of a lone unit) the decoder writes U+FFFD, which is what `xmlText` writes for it, so every output is identical; the one place it can differ is the shared-string de-duplication of the strings added by LABEL/RSTRING (two different lone surrogates merge). UTF-16 slices (rich-text runs, the 31-character sheet name, text-box runs) are cut over UTF-16 units. `TextDecoder('utf-16le')` removes a leading BOM: so does `biff::utf16`. |
| C2-3 | **Cells go into one arena `String`**, one 16-byte entry each (`row u16, col u16, xf u16, off, len`), not a `Vec<String>` per row. The entries keep the file order; the sheet writer orders them (stable, by row and column, the last write of a column wins) only when the file was not in order, and the arena is freed as soon as the sheet XML is written. The `<f>` of the first cell of a shared/array/table formula (it arrives AFTER the cell) is a patch applied at write time (`patchF`: the first patch wins, found through `last_idx` of the cells that wait). |
| C2-4 | **`chart.ts` is ported again, not taken from `uo_charts::biff`.** That module started from the same file for the `.ppt` charts but reads the Office 2007 extension records (`ShapePropsStream`, `TextPropsStream`, `CrtLayout12`), the trendlines/error bars and a chart-only workbook, so it does not give this converter's bytes (Excel 2007+ writes those records into `.xls` charts). A flag that disables the extensions would be the way to unify them (open item). |
| C2-5 | **BIFF5/7 text in a non-Western codepage** decodes as Windows-1252 (437, 850, 367, 32769 and 1252 are what the TS decodes that way too); the TS uses the `TextDecoder` of 1250/1251/1253–1258, 874, 932, 936, 949, 950, … (no encoding tables in the workspace). BIFF8 is UTF-16/Latin-1 and not affected. |
| C2-6 | `metrics.rs` is the converter's own copy of `grid-metrics.ts` + the measured tables (it needs them to turn the cell anchors of shapes into EMU). The grid port (C3a, `grid::metrics`) has another copy: unify when the crates settle. The TS normalizes the font name with NFKC first; here only ASCII and the CJK names of the alias table are exact (full-width/compatibility forms are not normalized). |
| C2-7 | Where the TS **throws** inside a shape (a `DataView` past its data in `custGeomXml`: an `IMsoArray` with 1–3-byte elements) the caller leaves that shape out (`geom::Thrown`), as its `try/catch` does; the id and the media already taken stay taken. The other `try/catch` sites of the TS (formulas, CF, DV, charts) guard exceptions that cannot happen in Rust. |
| C2-8 | **Bounds the TS does not have** (they change the output only on hostile files): `XlsLimits` (a sheet's XML ≤ 256 MiB, all parts ≤ 4 GiB native; wasm32 per `uo_opc::Limits`), a file hyperlink's `../` steps ≤ 1,024 (`cAnti` is a u16: 65,535 × 3 bytes per 30-byte record), chart areas kept per sheet 512 (the TS 4,096, tested against every cell), values read per series ≤ 1,000,000 and per chart ≤ 2,000,000, shapes per drawing ≤ 65,536 (the odraw bound), chart records ≤ 500,000, metroBlob bytes inflated per workbook ≤ 64 MiB (each part ≤ 4 MiB as in the TS). |
| C2-9 | **The decompiler keeps its operands in one buffer** (the stack holds start offsets; operators, commas and parentheses are inserted), where the TS keeps a stack of strings: the benchmark file's 150,000 formulas took 107 ms of the first 219 ms; the whole conversion is 103 ms now, same text. |
| C2-10 | The default sheet name stays `Planilha<n>` and the nested-chart/`Gráfico n`/`Caixa de Texto n` names stay Portuguese: they are part of the bytes the TS writes. |
| C2-11 | A nested chart substream whose EOF never comes keeps its records up to the end of the stream (the TS fills the array as the records arrive): found by the record-level mutants. |
| C2-12 | The `uo-xls.wasm` module (T15) is the bindings' job: the feature compiles for `wasm32-unknown-unknown` (clippy clean) and has no I/O or clock. |

### Parity (`cargo test -p uo-xlsx --features xls,facet --test xls_parity`; capture `tests/captures/xls.capture` + `.side.gz`, 19 KiB + 116 KiB, made by `js/capture-xls.mjs`)

Per file: `read` (ok, or the class of the error), `names` (the part names in order), `parts` and `p<i>` (the digest of EVERY part's bytes), then the
C1a facets of the converted package as sheet-core reads it (`wb`, `styles`, `theme`, `sst`, `ws<i>`, `st<i>`, `fo<i>`, `rw<i>`, `sheets`).
Sources are `.xls` files saved by **Excel COM** `SaveAs` (FileFormat 56; 39 for BIFF5): the generated `xls1` group (the generator group
with the features Excel refuses removed, `js/lib/gen-workbook.mjs`), six feature workbooks built by `tools/xls-features.ps1` (every kind of formula, shared/array/data-table
formulas, names, styles, notes, hyperlinks, validations, every conditional format, autofilters, about 30 chart types and two chart sheets, over 150 autoshapes,
WordArt, freeforms, nested groups, connectors, text boxes, five picture formats, picture fills, a form button, a chart in a group), the five sample workbooks, and the 60,000-row benchmark
workbook. No `.xls` exists in the repository or on this machine.

| Run | Input | Files | Parts | Result |
|---|---|---|---|---|
| CI | `tests/captures/workbooks/xls/` (947 KiB, 14 files: 6 feature workbooks, 3 `xls1`, BIFF5 ×4, a sample) | 14 | 182 | 408 facets equal, **0 mismatches** |
| local | `xls1` (120 Excel-saved generated workbooks, 315 sheets, 117,410 cells) | 120 | 1,948 | 4,288 equal, 0 |
| local | the feature workbooks | 6 | 110 | 228 equal, 0 |
| local | BIFF5 (`SaveAs` 39 of 40 generated + the samples) | 45 | 450 | 1,387 equal, 0 |
| local | samples (5) and the benchmark workbook (389,615 cells) | 6 | 71 | 205 equal, 0 |
| local, hostile | byte-level mutants (truncations, flips, zeroed/0xFF runs, swapped blocks; `js/mutate-xls.mjs`) | 1,548 (746 refused by both, same class) | 11,045 | 28,583 equal, 0 |
| local, hostile | **record-level mutants** (Compound File repacked, BIFF records flipped/deleted/duplicated/swapped/truncated/retyped/inserted; `js/mutate-xls-records.mjs`), two seeds | 1,780 + 5,200 | 27,082 + 72,955 | 61,936 + 175,426 equal, **0** |

In all: 8,705 files, **113,661 parts byte-equal**, 0 mismatches (the first full run of the first corpus passed at once; the record-level mutants found C2-11, and
the byte-level ones nothing). The committed files are repacked by `js/pack-xls-subset.mjs` as a Compound File holding only the `Workbook` stream, with the WRITEACCESS record
(the user name) blanked and the author of the notes swapped for a same-length text; everything else in the stream is Excel's.

### Performance and memory (native, i5-14600KF, release; `examples/xls_bench.rs`, TS `js/bench-xls.mjs`, Node 24 `--expose-gc`, same machine and day; medians)

`calc-heavy-60000.xls` (`gen-workbooks.mjs --heavy 60000` saved by Excel: 9.44 MiB, 60,003 rows, 389,615 cells, 150,000 formulas; the output is 20.4 MiB):

| Benchmark (T13 row) | Budget | TS (two runs) | Rust | Verdict |
|---|---|---|---|---|
| `.xls` conversion (convert alone) | ≤ 0.5× TS | 424 / 445 ms (min 400 / 392) | **102.3 ms** (min 101.7) = **0.23–0.24×** | within |
| convert + read of every sheet (TS: `readWorkbook`/`readStyles`/`readSharedStrings`/`readWorksheet` of each; Rust: `Book::open_xls` + `load_all`) | — | 1,078 / 1,178 ms | **267.6 ms** = 0.23–0.25× | |
| retained after the conversion | — | 20.4 MiB (the parts) | **20.4 MiB** (the parts) | equal |
| peak while converting | — | process peak RSS 1.47 / 1.49 GiB (7 rounds, garbage included) | **73.5 MiB above the start** (input 9.4 MiB + the stream copy + the cell arena + the XML) | |
| retained by `open_xls` + `load_all` | — | — | 34.3 MiB (the package 20.4 + the store and model) | |

Small files (15–40 rounds): `f-shapes.xls` (0.46 MiB, over 150 shapes, 5 pictures) TS 22.8 ms, Rust 7.7 ms (0.34×); `e-charts.xls` (36 charts) 5.1 → 3.2 ms (0.63×);
`a-cells.xls` 1.6 → 0.8 ms (0.5×). History of the heavy number (the 10% rule starts here): first version 219 ms (formulas 107 ms of it: one `String` per
token), single-buffer decompiler and cells written straight into the arena: 103 ms.

Memory gates (`tests/xls_hostile.rs`, `uo-alloc`): **M1** convert, `open_xls`, `load_all` and drop leave exactly 0 B for every committed file and for 3 bit-flipped copies of each, for
one in 15 of 3,000 mutants, and for the error paths; **M2** 300 conversions of `e-charts.xls` are flat at tolerance 0.

### Security and fuzz

`tests/xls_hostile.rs`: junk, a header only, a Compound File without `Workbook`, a Word/PowerPoint/encrypted container, BIFF2–4, a stream without a BOF, FILEPASS, no sheets;
a file hyperlink with 65,535 steps (capped); a shared formula of ~4,000 bytes decompiled by 30,000 cells (passes under the default bound, `Limit("sheet size")`
under 1 MiB); 200 nested OfficeArt groups and 100,000 empty shapes (bounded in time); a chart that references A1:IV65536 3,000 times (bounded); a seeded loop of **3,000 record
mutants** of a workbook with cells, a formula, a hyperlink and a drawing (2,616 convert, none panics, each in < 3 s, one in 15 under the leak check) and 1,500
bit-flipped/truncated containers. Fuzz target **`xls_read`** (`core/fuzz/src/xls_read.rs`, appended to the fuzz crate: `Cargo.toml` feature on the `uo-xlsx` line + a `[[bin]]`,
`lib.rs`, `seed.rs`): byte 0 picks the container bytes, a `Workbook` stream in a minimal Compound File, or the records of one sheet between a fixed valid globals; what converts is
opened with the normal reader and loaded whole. The stable fallback driver, 28 seeds (the committed files and their streams): **1,352,907 executions in 170 s, 0 crashes, slowest
192 ms**. No `unsafe`.

### Tools (all under `crates/uo-xlsx/`)

`tools/xls-saveas.ps1` (Excel COM `SaveAs` of a folder: invisible, alerts off, read-only open, `-Format 56|39`; relative paths are resolved before Excel sees them),
`tools/xls-features.ps1` (the feature workbooks; UTF-8 BOM, `[string]` casts for COM), `js/gen-workbooks.mjs --gen xls1`, `js/capture-xls.mjs`, `js/dump-xls-parts.mjs` ↔
`examples/xls_dump.rs` (diff the parts of one file), `js/bench-xls.mjs` ↔ `examples/xls_bench.rs`, `js/mutate-xls.mjs`, `js/mutate-xls-records.mjs`, `js/pack-xls-subset.mjs`,
`js/gen-xls-data.mjs`. Excel cannot open the hostile `x1`/`x1-big` workbooks (a repair makes `Workbooks.Open` fail with alerts off), nor `LET` without `_xlpm.` names, nor
`cm` cells without `metadata.xml`: hence the `xls1` group.

### Lint and files

`clippy -D warnings` (native `--all-targets` with `xls,facet`, and wasm32 `--lib`) clean; `grep-bans.sh` clean; no float → integer `as` casts (checked with
`--features xls`: `float-casts.sh` runs the default features); `rustfmt` on the new files only (`src/xls/**`, the two tests, the two examples, `fuzz/src/xls_read.rs`). The default
`cargo build -p uo-xlsx` and its dependency tree are unchanged. `node tools/check-changed.mjs` (`--all-features`) stops in `src/grid/cf/` (frontier C3b, mid-edit: 7 clippy errors
in `engine.rs`/`formula.rs`/`value.rs`), before reaching this module; `uo-calc` was also mid-edit (a missing `stats` module for a while), so the benchmarks and the
parity runs of this record were made in a `git archive` snapshot of `HEAD` with the files of this module copied in (the tests were re-run in the working tree when it compiled again).
Changes outside the module: `core/fuzz` (the `xls_read` target: `Cargo.toml`, `src/lib.rs`, `src/bin/seed.rs`, new `src/xls_read.rs`, `fuzz_targets/xls_read.rs`) and `js/lib/gen-workbook.mjs`
(the added `xls1` group; the `x1` workbooks are byte-identical, `--check`). `Cargo.lock` and `fuzz/Cargo.lock` follow (the new edge `uo-xlsx` → `uo-drawingml`). Nothing in `uo-calc`, `grid/`, `capture-sheet.mjs`, `book.rs`.

### Open items

1. Unify the two copies of the grid metrics (C2-6) and, if wanted, the two chart ports (C2-4: an "Excel 97 only" flag in `uo_charts::biff`).
2. BIFF5/7 text in codepages other than the Windows-1252 family (C2-5): needs encoding tables.
3. The `uo-xls.wasm` binding and a browser run (C2-12); not measured in wasm.
4. Not captured: `.xls` with embedded OLE objects, external-workbook references (`SUPBOOK` of another file), pivot tables (the TS converter drops them too), VBA modules in BIFF5,
   and real-world files — no corpus exists here and none was deleted from this machine (the C1a corpus lab was erased on 2026-11-14).
5. Peak memory could drop ~25 MiB on the benchmark file by streaming the sheet XML straight from the records (the arena is needed for the patches and the ordering; sorted files without
   pending shared formulas could skip it).

**Process metrics.** C2 (Sonnet 5.5, closed scope): one session, about 2 hours of wall time, about 190 tool calls, no round with a verifier. Rework inside the session: (1) the generated
workbooks of C1a are hostile on purpose and Excel refuses them, so the `xls1` group had to be found by bisecting what Excel rejects (LET parameter names, file-only errors, `cm` without metadata);
(2) a relative destination path made every `SaveAs` fail (Excel resolves it against its own directory); (3) the record-level mutants found the nested-chart rule (C2-11) after the
first 100% on every Excel-made file; (4) performance, 219 → 103 ms (formula text built token by token as `String`s; `head()` allocated per cell). Environment notes: `uo-calc` and `grid/cf` were
mid-edit by other agents (see Lint and files); a bash heredoc eats double backslashes (the PowerShell and JS files with regexes were written with the file tool).


---

### What Excel reads and the TS did not (2026-12-24)

Measured with the twins of `core/tests/corpus/files/xls.uoc` (the `.xls` and what Excel 365 pt-BR saved as `.xlsx`). The parity
replay lists them (`tests/xls_parity.rs`, `DIVERGENCES`).

- **Functions**: a name `_xlfn.X` is the function X with the prefix the .xlsx has for it (`uo_calc` catalogue): IFERROR and
  COUNTIFS none, XLOOKUP `_xlfn.`. An add-in function with a translated name (`ÉPAR`, `DATAM`) is the ToolPak function in English;
  an English name still depends on the language of the Excel that reads it (`uo_calc::addin`). A name without a formula that is a
  function of Excel (`SUM`, called through ptgName) is a user function: `_xludf.SUM`, `#NAME?`.
- **BIFF5/7 formulas** are decompiled: 14-bit rows with the relative bits, one byte per column, 3D references with the sheets
  themselves (`itabFirst`/`itabLast`, negative `ixals`), 8-bit strings, the array constants' own counts; names with their
  formulas, and an EXTERNSHEET list per sheet.
- **CFEX**: with fIsCF12 the CF12 after it is a rule of the CONDFMT with its nID (before, it went to the last range); its template
  gives the type of the rule (top 10, text, blanks, errors, dates), and the text of a text rule is the constant of its formula.
- **AUTOFILTER** and **AUTOFILTER12** become `filterColumn`s; **PANE** without fFrozen a split in twips.
- **THEME** without a package is the default of its version: 124226 Office 2007, from 150000 Office 2013, 202300 Office 2023.
- **Row heights** are twips / 20, not adjusted to the pixel; the pixel rule (`floor(px + 0.1)`) is the grid's for every file.
- A COLINFO with the STANDARDWIDTH, the default format and no fUserSet is not a column of its own.
- A **chart sheet** is a `chartsheet` part with an `absoluteAnchor` of the size in the CHART record.
- **Charts**: the place of the legend is in CRTLAYOUT12 (the legend itself says "not docked"); an axis whose line has no fAxisOn is
  deleted; a chart without series is a chart; a 3D group without fCluster stands in depth (`standard`, a series axis); the
  automatic title of a pie is its first series.
- A shape whose text does not wrap and that fits its text has one corner (`oneCellAnchor`).
- Not explained: the fill with the index 47 of a palette of its own is C0C0C0 in Excel (`biff5-gaps`, one cell; the font with
  the same index has the colour of the palette).

## C4 — as built (2026-11-24, Sonnet 5.5)

Frontier C4 of T9: the viewport display list of the Sheet viewer (feature `view`, `src/view/`), the two Sheet items of the
Slides list (`SheetFont`, `GlyphRun`), `uo-sheet.wasm` (`uo-wasm` feature `sheet`) and the read path of
`<universal-sheet engine="rust">`. Verified against the frozen TS (`ts-ref-092` at `5332dbfa`) with a recording 2D context over
the real element's `paint()` on the fake DOM (T10a).

### Code map

| Piece | Where | TS source |
|---|---|---|
| The list builder (arenas, symbol/face caches, canvas-state elision with the save/restore stack) | `src/view/out.rs` | the canvas calls |
| `paint()`, `paintRegion` (clip, white fill, grid lines, three phases, merges crossing the split, border pass), `paintCell`, overflow, `paintSelection`, `paintHeaders`, pane separators | `src/view/region.rs` | `universal-sheet.ts:3222-3500, 3861-3935, 4003, 4050` |
| `paintCellText` (plain, wrapped, justified, rotated, stacked, fill, centre-across, underline/strike, shrink to fit), the error mark | `src/view/text.rs`, shrink in `region.rs` | `cell-paint.ts` |
| Rich text (`paintRichText`, `richRunStyle`) | `src/view/rich.rs` | `cell-paint.ts`, `universal-sheet.ts:3935-3980` |
| Fills (solid, pattern tiles, linear, path rasters), data bars, icons, diagonals, comment indicator, filter arrow, table handle, spill border, `mix`/`rgba` | `src/view/chrome.rs` | `fills.ts`, `borders.ts`, `cf-icons.ts`, `universal-sheet.ts` |
| `Viewer` (activate: load, fit rows, CF engine, table layer; `emit`) | `src/view/mod.rs` | `loadXlsx`, `selectSheet`, `paint` |
| The two items | `schema/slides.uos` (`SheetFontItem`, `GlyphRunItem`, `advances: list<i32>`), generated codec Rust + TS | `text-metrics.ts:58, 104-130` |
| The TS painter replay (`paintGlyphRun`, `sheetFont`) | `uo-wasm/js/paint-slides.ts` | `drawCellText` |
| Module | `uo-wasm/src/sheet.rs`, `js/sheet.mjs`, `js/sheet-engine.ts` | |
| Component | `sheet/packages/sheet/src/{rust-engine.ts, sheet-engine.d.ts}`, hooks in `universal-sheet.ts` (`engine` attribute, `paintRust`) | |
| Harness | `js/capture-viewport.mjs`, `tests/viewport_parity.rs`, `tests/support/vp_canon.rs`, `tests/captures/sheet-viewport.capture` | |

### Wasm API (`uo-sheet.wasm`, handle `UoSheet`; layouts in `sheet.rs`)

`uo_sheet_open(bytes, clock)` → handle (`uo_sheet_error`), `uo_sheet_free`, `uo_sheet_sheets`, `uo_sheet_activate(i)` (0 or 12 =
measurements), `uo_sheet_viewport(h, sheet, w, h, dpr, sx, sy, zoom, sel*, flags, edit_col, edit_row)` → one message of the list stream
(status 0) or 12, `uo_sheet_needs` / `uo_sheet_font(id)` / `uo_sheet_provide` (the two-phase protocol of the Slides module: the table
asks for advances, whole strings of complex scripts and `'Hg'` boxes; the shell answers with `measureText`), `uo_sheet_bitmap(handle)`,
`uo_sheet_extent`, `uo_sheet_set_accent`, `uo_sheet_set_spill`, `uo_sheet_link_at` (Write's scheme filter: http, https, mailto, tel;
`#ref` for a location), `uo_sheet_recalc_plan` (open-recalc decision). JS: `sheet.mjs` `bindSheet` (explicit `free()` + a
`FinalizationRegistry`), `sheet-engine.ts` (loader, `SheetBook.paint`).

### Emission order (the TS line numbers are `universal-sheet.ts` of `5332dbfa`)

| Step | TS | Rust |
|---|---|---|
| `setTransform(dpr)`, `clearRect` | 3226-3229 | `region::paint` |
| `save`, `translate(46, 22)` | 3250-3252 | same |
| the four regions (main, top, left, corner) | 3254-3260 | `paint_region` x 4, same order |
| per region: `save`, clip, white fill, grid lines (one stroke), 3 phases | 3395-3422 | same |
| phase 0: merge white, `paintCellFill`, data bar, icon | 3470-3480 | `phase_fill` |
| phase 1: text (or the white patch of the cell in edition), error mark | 3482-3492, 3861-3935 | `phase_text`, `text.rs`, `rich.rs` |
| phase 2: border pass first, then diagonals, comment triangle, filter arrow, table handle | 3436, 3494-3516 | `border_pass`, `phase_marks` |
| quadrant clips of the drawings | 3263-3272 | clip + restore (drawings: C4-8) |
| selection, spill border | 4003 | `paint_selection` |
| headers, pane separators | 4050, 3300-3310 | `paint_headers`, `paint` |
| scrollbars, empty-state text | 3311, 3244 | shell |

### Decisions (declared)

| Id | Decision |
|---|---|
| C4-1 | **The list is the Slides list** with two items: `SheetFont { font: FontRef?, italic, css: sym? }` (the CellFont string `${italic}${400|700} ${ppem}px ${stack}`; a literal `css` for the headers; the face family is `name` or `name\|altName`, the shell's `fontStack` splits it) and `GlyphRun { text, x, y, advances, min_x, max_x, width, complex, mirrored }` with a new `advances: list<i32>` arena (one advance per code point). The schema gains the `advances` field: every producer of `SlidesList` literal gained `advances: Vec::new()` (list below); the Slides painter, PDF interpreters and tests are unchanged otherwise. |
| C4-2 | **Canvas-state elision** (`OutState`, with the save/restore stack): a repeated `fillStyle`/`strokeStyle`/`font`/`lineWidth`/`textBaseline`/`textAlign` is not emitted. The parity harness canonicalises both sides the same way (the state at the start of a frame is unknown), so the compared stream is "every canvas call that changes state". |
| C4-3 | **Canonical op stream**: floats as IEEE bits with the sign of zero normalised (`Math.round(-0.3)` is -0 in the TS and an `i32` here: not observable on a canvas), colours lower case, cell fonts reduced to `weight ppem family`, paths flushed at `fill`/`stroke`/`clip` (a `Path2D` call is the same path), gradients and pattern tiles by value (the RGBA of a tile by SHA-256), `GlyphRun` expanded as `drawCellText`. |
| C4-4 | **Icons**: C3b's op list folds `strokeStyle = c` into `Stroke(c)`; the TS sets it before the `lineWidth`/`lineCap` of the stroke (and, in the `!` symbol, sets it and never strokes). `emit_icon` re-places the assignment so the stream is the TS's. |
| C4-5 | **Borders**: the colour of an edge is set once per segment (`paintHEdge`/`paintVEdge`), the erasing gaps in white and back, as `run()`; the clip of the pass is `(-65536, 65536 + size)` (never the hostile width of a column) so scrolled sheets keep the rectangles the TS emits off the clip. |
| C4-6 | **Open-recalc**: `uo-sheet.wasm` reports the plan (`uo_sheet_recalc_plan`) and shows the file's values; applying it needs the engine that C1b's `save/engine.rs` is building (`Book::engine` glue). The module therefore does not contain the calc yet (wasm size below). |
| C4-7 | **Measurement**: the font table answers `NeedMeasures` after one frame (nothing is appended); `Viewer::activate` also loops (the row fit measures wrapped text). A face is cached by font id and checked against the font's identity (the table drops its fonts past its caps and reuses ids: found by the big run). |
| C4-8 | **Drawings and charts are not emitted** (open item 1): `paintDrawings` needs the `xdr` shape reader (uo-pptx) and `uo_charts` with the sheet-data host. The quadrant clips around them are in the stream; the capture stubs `paintDrawings`. Chart sheets paint the white page only. |
| C4-9 | Not in v1 (open items): list-validation dropdown of the selected cell, RTL camera render (`renderRegionToCanvas`: `GlyphRun.mirrored` and the painter replay exist, the region entry point does not), `SheetFont` face alt-name in the parity canon. |

### Parity (`cargo test -p uo-xlsx --features view,facet --test viewport_parity`; capture `tests/captures/sheet-viewport.capture` made by `js/capture-viewport.mjs`)

Per workbook, sheet and state (4 states: zoom 1/1.75/0.75/1.25, scrolls (0,0), (41.5,17.25), (123,57), (700.5,333), DPR 1/2/1/1.5, selections
A1, a range with a non-origin active cell, a cell, a range; the frozen panes of the model; the capture sets the 640 x 360 canvas) the canonical op stream after
`GlyphRun` expansion.

| Run | Input | Result |
|---|---|---|
| CI (`ci_viewport`) | 30 `x1` + 14 `paint1` + 40 `cf1` + 5 samples = 89 workbooks | **600 streams, 269,243 ops compared, 269,243 equal, 0 mismatches** |
| local (`UO_VP_CAPTURE=core/target/sheet-cap/viewport-big.capture`, release, `capture-viewport.mjs --big` 36 s) | 400 `x1-big` + `paint-big` + `cf-big`: 860 workbooks | **7,524 streams, 4,941,345 ops compared, 4,941,345 equal; 4 streams accepted**: sheets with a cell at a position named by another `r` (C3a-9: `x1-big/0257`, `/0267`) |

Round history: the first run was 241/303 equal. Classes found and fixed: rich text (not yet ported), the erase/colour order of the border
segments (C4-5), the line spans of wrapped text (`wrap_lines` returns `(start, end)`), the icon assignment order (C4-4, three variants), shrink to fit,
the face cache reused across font-table clears (C4-7), the sign of zero (C4-3).

### Memory, performance, size (native i5-14600KF, release, 1920 x 1080, zoom 1, `examples/view_bench.rs`; TS: `js/bench-viewport.mjs`)

| Scenario (1080p, zoom 1, scroll steps of the bench) | Rust emit (median) | TS `paint()` (median) | Ratio | Rust allocated / warm frame | Message crossing |
|---|---|---|---|---|---|
| showcase.xlsx | 0.006 ms | 0.013 ms | 0.46x | 5.0 KiB | 2.4 KiB (max 10.2 KiB) |
| giant-200k | 1.45 ms | 9.41 ms (24,938 canvas calls) | 0.15x | 236 KiB | 199 KiB |
| giant-1m | 1.12 ms | 14.71 ms (24,065 canvas calls) | 0.08x | 146 KiB | 194 KiB |
| giant-1m, zoom 0.5 (3,000+ cells, not a budget row) | 11.2 ms | - | - | 1.76 MiB | 717 KiB |

| Open | Rust (native) | TS (`loadXlsx`, Node) | Budget |
|---|---|---|---|
| giant-1m open -> first list | **171 ms** (open 166 ms) | 2,023 ms | <= 250 ms native: **met** (wasm 500 ms: not measured, see open items) |
| giant-200k open -> first list | **54 ms** | 337 ms | <= 60 ms native: **met** |

**Budgets missed**: the 1080p emission on the two dense giants (1.1-1.5 ms against 1 ms; 146-236 KiB allocated against 64 KiB; a 194-199 KiB message
against 48 KiB). The sample 1,500-cell viewport carries 25,000 glyphs (four-byte advances + two-byte units per glyph: 150 KB of the message). The rule
"slower than the TS or > 10% over the previous record fails" holds (8x to 13x faster than the TS); the absolute budgets are open item 2. Memory
gates (`tests/view_memory.rs`): M1 open + emit + drop leaves no live byte over the 84 committed workbooks, M2 600 scrolling frames flat at tolerance 0.
Slides regression: `uo-render`, `uo-dml-render` and `uo-pptx` suites green (the two PDF interpreters got arms for the Sheet items).

### Open items

Items 1-5 and 7 were taken by C4b (section "C4b — as built": what closed and what carried over); item 6 is the design.

1. **Drawings and charts** (C4-8): `emit_shapes` hookup (xdr reader, theme colours, media), `uo_charts` host over the sheet's cells, form controls, chart sheets.
2. **Budgets missed on dense sheets** (table above): the message is dominated by the glyph advances (4 B per code point) and the `texts` arena; options: advances as `u8` varints (a column of digits has 3-4 distinct values), a per-font advance table in the list (the painter already knows the faces), tile caching across scroll steps (evolution after M5), and a pooled `PathOp` buffer.
3. **Engine in the module** (C4-6) and the wasm size with the calc (SH3): load the calc lazily when the plan is not `none`.
4. RTL camera render, list-validation dropdown, alt-name in the canon (C4-9).
5. Browser: the component hooks are typechecked, not run in Chromium here (no node_modules in the worktree; the Write `node_modules` are needed for the existing bar tests); Chromium pixels second check not made.
6. The viewer's first frame measures after one round trip per new font/zoom: the shell answers with `measureText` (`sheet-engine.ts`).

### Wasm and size

`uo-sheet.wasm` = `cargo build -p uo-wasm --features sheet --target wasm32-unknown-unknown --profile wasm`: **1,505,770 B raw, 579,305 B gzip** (budget 1.6 MB gzip:
**met with a wide margin**), WITHOUT the calc engine (C4-6): `uo-calc` is linked only for the open-recalc decision. SH3 (calc inside or lazy) stays open
until C1b's engine glue exists; the margin (1.0 MB gzip) is the room for it. Tests: `tests/sheet_api.test.mjs` (open, sheets, measure loop, the viewport message
decoded with the generated TS codec and replayed by `paint-slides.ts` on a recording context, errors, M4 10,000 create/drop) passes in Node against the built module;
the WebKit run (`browser/run.mjs`) and Safari items were not run. Wasm timings of the emission were not measured (open item 7).

### Lint and files

`clippy -D warnings` clean native (`uo-xlsx --features view,facet --all-targets`, `uo-render --all-targets`) and `wasm32-unknown-unknown` (`uo-xlsx --features view --lib`,
`uo-wasm --features sheet`); `tests/grep-bans.sh` and `float-casts.sh` (`uo-xlsx uo-render uo-wasm`) clean; rustfmt on the new files. Slides regression: `uo-render`,
`uo-dml-render`, `uo-pptx` suites green; the Slides wasm tests are listed in the process metrics. TS: the component hooks typecheck (no new `tsc` error in
`rust-engine.ts`, `sheet-engine.d.ts` or the edited regions of `universal-sheet.ts`; the worktree has no `node_modules`, so the package's baseline `tsc` errors
and its vitest suites could not be compared or run).

Files (new): `src/view/{mod,out,text,rich,region,chrome}.rs`, `tests/{viewport_parity,view_memory}.rs`, `tests/support/vp_canon.rs`, `tests/captures/sheet-viewport.capture`
(89 workbooks, digests only: the lines are local, `--lines <dir>`), `examples/view_bench.rs`, `js/{capture-viewport,bench-viewport}.mjs`, `uo-wasm/src/sheet.rs`,
`uo-wasm/js/{sheet.mjs,sheet-engine.ts}`, `uo-wasm/tests/sheet_api.test.mjs`, `sheet/packages/sheet/src/{rust-engine.ts,sheet-engine.d.ts}`.
**Outside the module**: `schema/slides.uos` + the generated codec and `js/gen/slides*.ts`, `uo-render/src/slides.rs` (re-exports, validation), `uo-wasm/js/paint-slides.ts` (the two cases +
`paintGlyphRun`), `advances: Vec::new()` in the `SlidesList` literals of `uo-dml-render/src/emit/cx.rs`, `uo-pptx/tests/{pdf_slides,pdf_effects}.rs`,
`uo-render/tests/s_support/mod.rs`, `fuzz/src/slides.rs`; arms for the two Sheet items in `uo-pptx/src/pdf/{interp,raster}.rs`; `uo-wasm/{Cargo.toml,src/lib.rs}`;
`uo-xlsx/{Cargo.toml (feature view), src/lib.rs (one module line), src/grid/mod.rs (re-export), src/grid/paint.rs (layout_cell_layers split: `layout_cell_final` with
the final font flags, the kind of the value and a size override; same behaviour)}`, `tests/support/mod.rs`; `tools/build-pkg.mjs` (alias `@universal-office/sheet-engine`);
`sheet/packages/sheet/src/universal-sheet.ts` (the `engine` hooks: `startRust`, `openRust`, `paintRust`, `configureEngine`, `getEngine`; the TS path is unchanged
and default).

7. wasm timings of the emission; the WebKit/Safari run; `uo-sheet-editor.wasm` (C5).

**Process metrics.** C4 (Sonnet 5.5, closed scope): one session interrupted by a machine reboot; start 11:49:40, last gate about 13:10 local (`date`; about 1 h 20 min of
wall time including the reboot), about 330 tool calls, no round with a verifier. Rework inside the session: (1) the first parity run was
241/303 streams (rich text, border erase order, the `wrap_lines` span bug, three icon assignment orders, shrink to fit, the face cache across font-table clears, the
sign of zero); (2) the 4-state big run found the cf-big icon order and the stale face cache; (3) lint (disallowed `trim_start`/`is_whitespace`, float parse,
argument counts); (4) bash heredocs eat quotes and backslashes: scripts with quotes went through the Write tool; (5) the C: disk full: `TMP` on D:. Environment:
`core/target/sheet-c4` only.

---

## C4b — as built (2026-11-24, Opus 5.5)

Completion of C4 (T9): nothing of the viewer stays switched off. Drawings, charts, form controls and chart sheets in the viewport; the
open-recalc in the module (a second, lazily loaded module: SH3); the 1080p budgets; the RTL camera render, the list-validation dropdown
and the font alt-name in the canon; a headless browser check of `engine="rust"` against the TS. Verified against the frozen TS
(`ts-ref-092` at `5332dbfa`), as C4.

### Code map

| Piece | Where | TS source |
|---|---|---|
| `paintDrawings` per quadrant (anchor → px, the object re-placed at its anchor, rotation 45-135° swapping the box, Excel text defaults `tx1`/11 pt, the workbook theme as a DrawingML theme), `paintAnchoredChart`, `paintChartsheet`, form controls | `src/view/drawing.rs` | `universal-sheet.ts:3569-3660`, `drawings.ts` |
| The chart host (Office 2023 theme when the workbook has none, `chartFileFormat`, Excel's chart profile) and `chart-data.ts` (caches rewritten from the cells: `numCache`/`strCache`/`multiLvlStrCache`, chartex data, hidden rows/columns, defined names, duplicate sheet names) | `src/view/chart.rs` | `sheet-core/src/chart.ts`, `chart-data.ts` |
| The package as a DrawingML `PartSource` (case-insensitive part names, parsed-XML LRU, the media table) | `src/view/source.rs` | `SheetDrawings.dml`, `XlsxPackage.getPart` |
| The calc glue moved out of `save` (`engine::{open_recalc_plan, open_recalc}`; `save::engine` stays as a re-export for C5b) | `src/engine.rs` (feature `calc` or `save`) | `sheet-calc.ts` |
| Camera render (`renderRegionToCanvas`, RTL included), dropdown arrow of a list validation | `src/view/region.rs` (`paint_camera`, `paint_list_dropdown`), `Viewer::emit_region` | `universal-sheet.ts` `renderRegionToCanvas`, `paintSelection` |
| `CellText` peephole (one item per plain cell text) | `src/view/out.rs` (`OutState::restore` → `cell_text`) | — (encoding) |
| Shapes and charts in a context whose list IS the viewport's list | `uo-dml-render` `emit_shapes_into`, `emit_host_chart`, `Cx::face_tag`, `chart_host::TaggedMeasure` | `paintShapesTo`, `paintChart` |
| Wasm: open-recalc, the DrawingML measure protocol, media, rules switch | `uo-wasm/src/sheet.rs` (`uo_sheet_dml_needs/dml_answer/media/is_recipe/set_image_size/font_names/set_metrics/set_rules/has_calc/recalc_status`), `js/sheet.mjs`, `js/sheet-engine.ts` | |
| Component | `sheet/packages/sheet/src/{rust-engine.ts (calcWasm), sheet-engine.d.ts, universal-sheet.ts (rustHost: shapeFontStack, metricFamily, invalidate; chart sheets on the Rust path)}` | |
| Harness | `js/capture-viewport.mjs` (drawings recorded in the draw form, chart sheets, camera state 4), `js/compare-drawings.mjs`, `examples/view_dump.rs`, `js/lib/gen-drawings.mjs` (`dr1` 16 committed workbooks, 216 KB; `dr-big` 160 local), `tests/support/stub_measure.rs`, `js/browser-pixels.mjs`, `js/bench-wasm.mjs` | |

### Decisions

| Id | Decision |
|---|---|
| C4b-1 | **No splice**: a drawing is emitted by `uo-dml-render` into a `Cx` whose list is the viewport's own (`std::mem::swap` in, out after the object), so the arenas, symbols and faces are shared and nothing is copied. The drawing phase of each quadrant is reported as an item range (`Viewer::drawing_spans`) for the parity of the drawings. |
| C4b-2 | **Rules**: the viewer uses the Office-measured `SlidesRules` by default (as the Slides viewer); the parity harnesses switch to `ts_strict` (`set_rules`, `uo_sheet_set_rules`, `setTsRules`). |
| C4b-3 | **Face tags**: the faces of charts are tagged (`"\u{1}"` before the family) so the shell gives them the TS chart stack (`'F', Calibri, 'Liberation Sans', Arial, sans-serif`); shapes untagged get the shape stack; cell fonts the new `cellFontStack` hook. The tag is stripped by every measurer. |
| C4b-4 | **Chart caches**: the TS rewrites the parsed tree in place; here the canonical tree is written back as XML with the rewritten caches and reparsed (same elements, attributes, texts). Chart models are cached per part, 32 at most (LRU; the TS cache is unbounded). Reference areas over 100,000 cells or 10 levels keep the file's cache (the TS bound). |
| C4b-5 | **`uo_charts` renders through `&mut dyn Canvas`** (`Renderer<C: Canvas + ?Sized>`, one instantiation): the generic version linked one copy per canvas type into the wasm module (Slides canvas + Sheet canvas); `emit_chart`/`trace_layout` keep their generic signatures. |
| C4b-6 | **`CellText` item** (record `uo-render.md` "Sheet extensions"): the clip/font/`drawCellText` group of a plain cell as one fixed-point item reading its units and advances from the `advances` arena; produced by a peephole after the group is emitted, so the emission code and the op stream are unchanged. |
| C4b-7 | **Open-recalc = a second module (SH3)**: `uo-sheet.wasm` (viewer) shows the file's values; when the plan is not `none` the shell loads `uo-sheet-calc.wasm` (features `sheet-calc`: the same viewer + `uo-calc`'s engine), reopens the bytes there, swaps the book and repaints (`invalidate`). The TS recalculates before the first paint; the Rust path shows the file's values for the load time of the calc module (numbers below). |
| C4b-8 | **Metric family**: the cell metrics follow the TS `cellFont` (`metric = 'arial'` when the resolver's source is `default`, i.e. the font is not available): the shell reports the family it measured with (`metricFamily`), the module applies it (`uo_sheet_set_metrics`). |
| C4b-9 | **Canvas caches are history**: the TS keeps module-level canvases (pattern tiles, gradients of `paintChart`); their calls (`@cv` lines of the recording context) depend on what was painted before and are filtered on both sides. |
| C4b-10 | The camera render is `Viewer::emit_region(book, params, n_cols, n_rows)`: the region of `renderRegionToCanvas` at zoom 1 with the extent rounded up, mirrored on RTL sheets; the capture's state 4 records it (`w<i>@4`). The dropdown arrow is drawn after the selection when the active cell has a list validation and is not being edited. The alt-name of a face is in the canon (`name|alt` → the stack the TS builds). |

### Parity

| Run | Input | Result |
|---|---|---|
| CI `viewport_parity` (`tests/captures/sheet-viewport.capture`, regenerated) | 89 C4 workbooks + 16 `dr1` = 105 | **973 streams (the camera state included), 391,378 ops compared, all equal, 0 mismatches** |
| CI drawings (`js/compare-drawings.mjs`, the `paintDrawings`/`paintChartsheet` ranges replayed by `paint-slides.ts` on the recording context, draw form) | 35 workbooks with drawings | **473 frames, 142,047 draw lines, all equal** |
| local `UO_VP_CAPTURE` (`capture-viewport.mjs --big`, 64 s) | 1,020 workbooks (C4's 860 + `dr-big` 160) | **11,519 streams, 6,673,515 ops compared, all equal; 6 streams accepted** (C3a-9, as C4) |
| local drawings | 414 workbooks with drawings | **5,999 frames, 1,610,817 draw lines, all equal** |

Round history (drawings): the first full run was 4,813/4,844 frames; classes fixed: images drawn before the TS prepared them (the
capture now clears the layer's caches), `@cv` canvas caches (C4b-9), duplicate sheet names in chart references (the last sheet of the
exact name), the camera of RTL sheets (the recorder's `getTransform` was a stub: it now tracks the real transform).

### Budgets (native i5-14600KF, release, 1920 x 1080, zoom 1, `examples/view_bench.rs`, medians; wasm: `js/bench-wasm.mjs`, Node 24)

| Scenario (1080p, zoom 1) | Emission native: before → after (budget ≤ 1 ms) | Emission wasm (≤ 2.5 ms) | Allocated / warm frame: before → after (≤ 64 KiB) | Message crossing, median (max): before → after (≤ 48 KiB = 49,152 B) |
|---|---|---|---|---|
| showcase.xlsx | 0.006 → **0.005 ms** | **0.017 ms** | 5,067 → **4,319 B** | 2,435 → **2,435 B** (8,589) |
| giant-200k | 1.550 → 1.065 ms (min 0.965): **missed by 6%** | **1.339 ms** | 242,156 → 81,190 B (79 KiB): **missed** | 203,428 → 50,978 B (54,355): **missed natively by 4%**; wasm **48,529 B** |
| giant-1m | 1.148 → **0.842 ms** | **1.133 ms** | 149,205 → **12,374 B** | 198,561 → **45,167 B** (47,947) |

"Before" is the C4 viewer at the start of C4b (`view_bench`, same machine and day); the encoder itself allocates 0 B per frame. The wasm
column runs `uo-sheet.wasm` in Node with the harness's fixed measurer (6 px per unit), so its message differs slightly from the native
one (the stub measurer of the Rust tests). What moved the numbers: the `CellText` item (C4b-6: one fixed-point item per plain cell
instead of seven, the units and advances as varints in one arena), `sym::intern_str` on the stack, the scratch buffers of
`overflow_extent`/`center_across_extent`/rich text kept in `RegionScratch`, `has_content` fast paths for empty cells, and General
→ text in place. **Why giant-200k still misses**: its cells are formatted numbers, dates and currency, and `uo-numfmt`'s
`format_value_parts` allocates its part strings per formatted cell (the remaining 79 KiB, found with a temporary allocation histogram);
its texts are mostly distinct, so the message carries more units and advances than giant-1m's. Open item 1.

**Stage 5b (2026-11-25, record `uo-calc.md` "Stage 5b").** Formatting into reused buffers (`CellText` keeps the
`uo_numfmt::FormatBuf` and the parsed codes; the overflow neighbours' display text through `display_text_into`), and
the measurement the profile found larger than the formatting (≈ 33% of the frame against ≈ 13%): ASCII advances
merged with the GDI corrections, Excel's ascent/descent per font computed once, a memo of `excel_row_px`/
`row_descent_px`, header labels and the grid path without allocation. Output identical (view/grid/edit parity
suites, the `first list` bytes and every message size unchanged). `view_bench`, 1080p zoom 1, before (HEAD) and after
alternated in the same hour, medians (min):

| Scenario | Emission native (≤ 1 ms) | Emission wasm (≤ 2.5 ms) | Allocated / warm frame (≤ 64 KiB) | Message median (max) (≤ 48 KiB) |
|---|---|---|---|---|
| giant-200k | 1.014 (0.941) → **0.558 (0.518) ms: met** | 1.322 (1.233) → **0.915 (0.848) ms** | 58,533 → **5,355 B: met** | 50,978 (54,355) → 50,978 (54,355): **missed by 3.7%** (unchanged by construction) |
| giant-1m | 0.824 (0.782) → **0.465 (0.440) ms** | 1.138 (1.033) → **0.769 (0.722) ms** | 12,374 → **279 B** | 45,167 (47,947) → 45,167 (47,947) |
| showcase.xlsx | 0.005 → **0.004 ms** | 0.016 → 0.016 ms | 4,319 → **279 B** | 2,435 (8,589) → 2,435 (8,589) |

At zoom 0.5 giant-200k went from 9.37 ms and 1.13 MB per frame to 4.70 ms and 44 KB. Wasm: `uo-sheet.wasm` built from HEAD and from the change (`--features sheet --profile wasm`), `js/bench-wasm.mjs`, three alternated runs (its message uses the harness's fixed measurer: 48,529 B for giant-200k, unchanged); the module grew 3,847,797 → 3,877,564 B raw, 1,377,544 → 1,384,591 B gzip (budget 1.6 MB: met). `sheet_api` (viewer and `uo-sheet-calc.wasm`) and `sheet_edit` green on the rebuilt modules. The giant-200k message is the
one budget left: its arena carries ≈ 20,200 values per frame (units and advances, ≈ 1,160 of them two-byte varints,
the ASCII letters) beside ≈ 1,960 items; making every unit one byte would save ≈ 1.2 KB of the ≈ 1.8 KB needed, so
the fix is the per-font advance table of open item 1 (≈ 10,000 advance values per frame become a per-frame table),
a codec change (`slides.uos`, both codecs, `paint-slides.ts`, `validate`, the parity canon) — not stage 5b's.

| Open → first list | Native | Wasm (`uo-sheet.wasm`) | Wasm with the calc (`uo-sheet-calc.wasm`, recalc at open) | Budget |
|---|---|---|---|---|
| giant-1m | 173.7 ms | 225.6 ms | 263.2 ms | ≤ 250 ms native, ≤ 500 ms wasm: **met** |
| giant-200k | 56.3 ms | 84.3 ms | 96.6 ms | ≤ 60 ms native: **met** |

Wasm memory after the first frame: giant-1m 9.8 MiB (10.3 MiB with the calc), giant-200k 5.9 MiB (6.4 MiB).

### Wasm size and SH3

`cargo build -p uo-wasm --features <f> --target wasm32-unknown-unknown --profile wasm` (no `wasm-opt`), gzip -9:

| Module | Raw | Gzip | Budget 1.6 MB gzip |
|---|---|---|---|
| `uo-sheet.wasm` (feature `sheet`: viewer, drawings, charts, the open-recalc decision) | 3,833,744 B | **1,388,296 B** | **met** |
| `uo-sheet-calc.wasm` (feature `sheet-calc`: the same viewer + the calc engine) | 5,880,534 B | 2,037,957 B | over: hence lazy (SH3) |
| C4's `uo-sheet.wasm` (no drawings, for comparison) | 1,505,770 B | 579,305 B | |
| `uo-slides.wasm` (same `uo-dml-render` + `uo-charts`, for comparison) | 2,987,899 B | 1,076,886 B | |

The drawings cost 0.8 MB gzip (the DrawingML reader and emitter, presets, effects, `uo_charts`); C4b-5 (`dyn Canvas`) keeps one copy of the
chart renderer. **SH3 = lazy**: the calc engine adds 0.65 MB gzip, which does not fit the budget inside the viewer, so `uo-sheet.wasm`
paints first with the file's values and `uo-sheet-calc.wasm` is fetched only when the open-recalc plan is not `none` (C4b-7). Cost
measured in Node (`js/bench-wasm.mjs`): the open with the recalc is +12 ms (giant-200k) and +38 ms (giant-1m) over the viewer's open; the
fetch and compile time of the calc module in a browser is not measured (open item 2).

### Browser (headless Playwright; `js/browser-pixels.mjs`: the frozen TS element and `engine="rust"` on the same page, same fonts, canvases compared pixel by pixel)

Samples: the tracked `sheet/samples` without the giants and five `dr1` workbooks (shapes, pictures, charts, controls, RTL, list
validations), every sheet, three states (zoom/scroll/selection), 1000 x 700, DPR 1, both paths with the TS rules (`setTsRules`).

| Browser | Frames | Pixel-identical | Differing |
|---|---|---|---|
| Chromium headless shell 1248 (`UO_PX_EXE`: the main checkout's Playwright now asks for build 1228, which is not downloaded) | 99 | 90 | 9, max channel delta 1-2 (antialiasing on chart and shape edges of `dr1-0001` and `dr1-0007`; no geometry difference) |
| WebKit 2311 (Playwright) | 99 | **99** | 0 |

The first browser runs found two real differences, both fixed: the metric family (C4b-8) and the rules default (C4b-2). Safari on a real
device is the user's gate (not run).

### Memory

`tests/view_memory.rs` with the drawings: M1 (open + emit + drop: no live byte) over the committed workbooks including `dr1` and the
chart sheets, M2 (600 scrolling frames, flat at tolerance 0) with drawings in view; `uo_dml_render::clear_caches` between workbooks.
The viewer's drawing caches are bounded (parsed drawings 256, XML parts 64, chart models 32, the DrawingML measure table's caps); the
media table lives as long as the viewer (the list's media ids refer to it). Wasm: `uo_sheet_live_bytes` returned the total instead of
the live bytes (C4 bug, fixed); the 10,000 create/drop M4 test passes for both modules.

### Lint and files

`clippy -D warnings --no-deps` clean native (`uo-render uo-dml-render uo-charts --all-targets`, `uo-pptx --lib --tests`, `uo-xlsx
--features view,save,grid,facet,calc --lib --tests` + the two view examples, `uo-wasm --features sheet-calc,count`) and wasm32
(`uo-xlsx --features view,calc`, `uo-wasm --features sheet-calc`, `uo-wasm --features slides`); `grep-bans.sh` clean; float-casts
clean (`tests/float-casts.sh` on the touched crates, and the same lints with the view features: `uo-xlsx --features view,calc`, `uo-wasm
--features sheet-calc`, which found four casts C4 had left in `view/region.rs` and `view/text.rs`: now `uo_jsnum::conv`); rustfmt on the touched files. Suites: `uo-xlsx --features view,save,grid,facet,calc --lib --tests`, `uo-render`,
`uo-dml-render`, `uo-charts`, `uo-pptx` (`emit`, `pdf_*`, `ppt_charts`, `ppt_parity` with `canon,pdf,ppt`) green; wasm JS:
`slides_api` 9/9 (with the `.ppt` module), `slides_anim` 3/3, `slides_drawops` 3/3 (op streams equal the frozen TS: the
Slides lists are unchanged), `sheet_api` 4/4 + the calc test skipped on `uo-sheet.wasm` and 5/5 on `uo-sheet-calc.wasm` (drawings
message replayed, open-recalc values, M4 10,000 create/drop). Notices: `core/tools/licenses/gen-notices.mjs` has the artifacts `wasm-sheet` and `wasm-sheet-calc`; a path crate under
`core/vendor/` is now listed as vendored third-party code (`regress`, MIT OR Apache-2.0), which also added `regress` and `memchr` to the
`native` artifact, where they were missing since A4 (`--check` green).

**Outside the module**: `uo-dml-render` (`emit_shapes_into`, `emit_host_chart`, `Cx::face_tag`, `TaggedMeasure`), `uo-charts`
(`?Sized` canvas, `dyn Canvas` in `run`), `uo-render` (`CellText` in `slides.uos`, codec Rust + TS regenerated, `validate`,
`sym::intern_str` on the stack), `uo-pptx` (PDF skip arms), `uo-wasm` (`Cargo.toml` features `sheet` + `sheet-calc`, `src/sheet.rs`,
`js/{sheet.mjs, sheet-engine.ts, paint-slides.ts}`, `tests/sheet_api.test.mjs`), `sheet/packages/sheet/src/{rust-engine.ts,
sheet-engine.d.ts, universal-sheet.ts}`, `core/tools/licenses/gen-notices.mjs` + `core/licenses/`. `grid/metrics.rs`
(`measured_family` returns the family, the stack normalisation) and `tests/grid_parity.rs` adapted.

### Open items

1. **giant-200k budgets** (native emission 1.065 ms against 1 ms, 79 KiB allocated against 64 KiB, message 49.8 KiB native / 47.4 KiB
   wasm against 48 KiB): a scratch-buffer entry in `uo-numfmt` (`format_value_parts` into caller buffers) removes the allocation and most
   of the time; the message needs a per-font advance table or `u8` advances for the next step. giant-1m and showcase meet all budgets.
   **Stage 5b**: emission (0.56 ms) and allocation (5.4 KB) met; the message (50,978 B) is what remains — the per-font
   advance table (see "Budgets", stage 5b note).
2. **SH3 cost in a browser**: `uo-sheet-calc.wasm` is a full second viewer (2.04 MB gzip, the viewer reopens the bytes there and swaps
   the book); its fetch/compile time in Chromium/WebKit is not measured, and a workbook that needs the recalc downloads both modules.
   A calc-only module would need the store to cross modules. `wasm-opt` is not applied to either module.
3. **Packaging**: `tools/build-pkg.mjs` has the `@universal-office/sheet-engine` alias but no ship step for `chunks/uo-sheet.wasm` and
   `chunks/uo-sheet-calc.wasm` yet (the notices artifacts `wasm-sheet`/`wasm-sheet-calc` exist).
4. Metafile pictures (EMF/WMF) in sheets go through the DrawingML path (`MetaText`/`MetaDecode` measures) but no captured workbook has one.
5. Chromium: 9 frames with antialiasing deltas of 1-2 (above); Safari on a real device is the user's gate.
6. C5b's editor module rebuilds its viewer after every change (C5b open item 3); incremental invalidation of the viewer's caches
   (`clear_drawing_caches`, the chart models) per edited range is the next step.

**Process metrics.** C4b (Opus 5.5): one session, start 13:45:39, end 16:36 local (`date`), **2 h 50 min** of wall time (about 40 min of it
waiting for the final test and measurement runs, shared with C5b's builds), one context compaction (tool calls not counted across it), no verifier round. Rework inside the session: (1) the first drawings run 4,813/4,844 frames (classes above); (2) the
browser run found the metric family (C4b-8) and the rules default (C4b-2) as the only differences besides antialiasing; (3) the
budgets took several rounds (allocation sources found with a temporary allocation histogram, reverted; then the `CellText` item);
(4) clippy (range checks, type complexity); (5) the C: volume filled up (7.3 GB of WSL crash dumps in `%TEMP%\wsl-crashes`, not
this session's): outputs went to D:. Environment: `core/target/sheet-c4` only; incremental directories removed at the end.

---

## C5b — as built (2026-11-24, Opus 5.5; the wasm/TS part by a forked agent of the same session)

Frontier C5b of T9: the editor session of `<universal-sheet>` on the Rust store and engine (feature `edit`, `src/session/`), the
change-set undo/redo, the save through C1b, `uo-sheet-editor.wasm` (`uo-wasm` features `sheet` + `sheet-edit`) and the routing of
the element's edit paths behind `engine="rust"`. Behaviour source: the frozen TS (`ts-ref-092` at `5332dbfa`), `universal-sheet.ts`
(the 47 operations of the C5a inventory) and `sheet-calc.ts`. Verified against `sheet-edit.capture` (C5a) and the `sheet-x1` edit
steps C1b deferred.

### Code map

| Piece | Where | TS source |
|---|---|---|
| `Session` (open = `loadXlsx`, the views, selection, dirty sets, save, the engine built where `SheetCalc.ensure` runs) | `session/mod.rs` | `loadXlsx` 554, `selectRange` 1791, `activate`/`extendTo`/`expandMerges` 1709-1740, `selectSheet` 1002, `saveXlsx` 909 |
| Entry and the texts of a cell (`calc_edit`, `bar_text`, `copy_text`, `value_text`, `ensure_cell`, `drop_if_empty`, the cell editor, `prune_file_order`) | `session/cell.rs` | `sheet-calc.ts:144-382`, `setCellValue` 3123, `setActiveCellText` 3145, `beginEdit`/`commitEdit`/`cancelEdit` 2987-3110 |
| Undo/redo (`CellSnap`, `StructSnap`, `record`, `push_undo`, `restore_snaps`, `restore_struct`, the byte cap) | `session/history.rs` | 1900-2062 |
| The operations (formats, line styles, merges, fill, clipboard, clear, find/replace, panes, grid lines, sizes, hide, AutoSum, Delete, recalc, add sheet, new workbook) | `session/ops.rs` | 2140-2985, 1255-1300 |
| The formula language of the entry: `FormulaSyntax` over A5's `Translator` (closes C3a-8) | `session/syntax.rs` | `entry.ts:214-232`, `formula-locale.ts` |
| Blank workbook, Insert › Sheet | `session/pkg.rs` | `blank.ts`, `addSheetPart` 4559 |
| Engine additions (`formula_info`, `owner_info`, `table_name_at`, `sheet_index`, `write_back`, `set_dynamic_cms`), `Store::{strip_content, strip_meta}`, `RowSet::remove`; `set_cell` strips (keeps) the cell for an entry | `uo-calc/src/engine/{mod,recalc}.rs`, `cell.rs`, `store.rs` | `getFormula`/`getOwner`/`tableAt`/`sheetIndex`, `writeBack`, `stripContent` |
| Wasm module, JS binding, routing, harness | `uo-wasm/src/sheet_edit.rs`, `js/sheet-editor.mjs`, `js/sheet-editor-engine.ts`, `sheet/packages/sheet/src/{rust-engine.ts, universal-sheet.ts, sheet-engine.d.ts}`, `uo-wasm/tests/sheet_edit_element.mjs` | B8's shape (`uo-bindings.md`) |
| Tests | `tests/edit_parity.rs` + `tests/support/edit_run.rs` (C5a replay), `tests/edit_x1.rs` (the deferred `sheet-x1` steps), `tests/edit_hostile.rs` (random sequences, M1, M2, M5), `uo-wasm/tests/sheet_edit.test.mjs` (wasm API, M4), `examples/edit_bench.rs` + `js/bench-edit.mjs` (Rust × TS), `uo-wasm/tests/sheet_edit_bench.mjs` (wasm latency) | |

### Session API (`uo_xlsx::session`)

`Session::open(bytes, SessionOpts { locale, clock, year, file_name, history, limits }, RandomSource)`, `open_with(.., Option<Box<dyn
Measurer>>)`, `new_blank(opts, random)`. Selection: `select_range(ref)` (`B2:D8`, `C:C`, `3:5`, `Plan2!A1`), `select_all`,
`select_sheet(i)`, `selection() -> Selection { sheet, col, row, range: Rect, corner }`. Entry: `set_active_cell_text(text) ->
EditResult` (`typing` entry), `set_cell_value(col, row, text)` (no entry), `bar_text(view, col, row) -> BarText { formula, edit,
ghost }`, the editor `begin_edit(col, row, initial, keep_current)` / `set_editor_text` / `commit_edit() -> bool` / `cancel_edit`,
`delete_key()`. Formats: `set_format(&StyleChange)`, `set_font`, `set_alignment`, `set_number_format(&NumFmtArg)`, `adjust_decimals(±1)`,
`set_borders(BorderKind, color)`. `merge(MergeKind)`, `unmerge()`, `merge_loses_data()`, `fill(down)`, `copy(cut) -> TSV`,
`paste(Option<text>, values_only)`, `clear(ClearKind)`, `find(q, FindOptions) -> Option<(sheet, ref)>`, `replace`, `replace_all ->
count`, `freeze_panes(cols?, rows?)`, `set_show_gridlines`, `set_column_width(chars, cols?)`, `set_row_height(pt, rows?)`,
`resize_drag(cols, index, px)`, `autofit_columns`, `autofit_rows`, `set_hidden(cols, hidden)`, `column_width`, `row_height_pt`,
`auto_sum(fn) -> AutoSum`, `insert_function(name)`, `function_names()`, `recalculate()`, `add_sheet(name?) -> name`, `new_workbook()`,
`insert_lines(cols)`, `delete_lines(cols)`, `insert_cells(right)`, `delete_cells(left)` (each `Result<(), LinesRefusal>`),
`current_region()`, `guess_header(rect)`, `sort(range?, keys, header)`, `remove_duplicates(range?, cols, header) -> (removed, remaining)`,
`toggle_auto_filter() -> on`, `auto_filter_range()`, `filter_items(col) -> FilterItems`, `set_column_filter(col, values?, blanks)`,
`set_column_filter_except(col, excluded, blanks)`,
`clear_filters()`, `reapply_filter()`, `sort_filter_column(col, descending)` (each `Result<_, SortRefusal>`),
`undo()`, `redo()`, `can_undo/can_redo`, `undo_label/redo_label`, `undo_entries/redo_entries`, `save() -> bytes`, `is_dirty/set_dirty`,
`history_bytes`, `clear_caches`. Public state: `book`, `pool`, `styles`, `views` (per sheet the `SheetGrid` the TS `SheetView` is),
`dirty_sheets`/`merge_dirty`/`view_dirty`, `editing`, `measure`/`measurer`.

### Insert and delete rows, columns and cells (`session/lines.rs`, `save/lines.rs`; added 2026-12-16)

Not a port: the TS element never had it. Rules, as Excel:

- **What moves.** Whole rows/columns (`insert_lines`/`delete_lines`, the selection's rows or columns) or a band of cells
  (`insert_cells(right)` shifts the selection's rows right / its columns down; `delete_cells(left)` the reverse). Cells, styles,
  row heights and column widths (runs), hidden lines, merges, and the sheet's XML that names cells move: conditional formats,
  data validations, their x14 forms, sparklines, hyperlinks, ignored errors, protected ranges, the autoFilter ref, its
  sortState (shifted once), the dimension. Defined names and formulas in every sheet are rewritten by `uo_calc::shift`.
- **References.** A reference to a deleted cell becomes `#REF!`; a range loses the deleted lines and is `#REF!` only when all are
  gone; an insert inside a range grows it; a range that leaves the band of a cell shift stays as written. A conditional format or
  validation whose first cell is deleted keeps its formula, translated to the new first cell (relative references follow).
- **Inserted lines** take the format of the line before them (above or left), are never hidden, and the inherited formats stop
  past 1,048,576 cells (`MAX_INHERITED`) so a huge insert stays cheap.
- **Arrays.** A multi-cell CSE array that moves whole goes with its cells; one that does not move but reads moved cells is cleared
  and rewritten (its `clear_scope`), so the store never holds two copies.
- **Refusals** (`LinesRefusal`, nothing changes and no undo entry): `NoSheet` (a chartsheet), `OffSheet` (cells would be pushed past
  the last row or column), `Array` (a multi-cell array cut by the change, or any data table on the sheet), `Merge` (a merge cut
  by a cell shift), `Table` (a table or pivot table in the moving zone, or a pivot cache whose source range is on the sheet in
  the zone, or reads a defined name on it), `Object` (comments, drawings or chart anchors in the zone, or a chart that reads the
  sheet), `Filter` (a column change across an autoFilter with criteria). These are things the save cannot yet rewrite.
- **Undo** holds the cells of the whole moved area (as other entries) plus a `BookStep`: each touched sheet's XML frame and the
  defined names before and after. Undo and redo of these entries clear the sheet's cells first (whole-sheet `clear_scope`), then
  write the snapshot.
- Not adjusted yet: frozen panes, print areas set as sheet XML (the defined name moves), rich-text runs of moved cells (kept as text).

### Sort, Remove Duplicates and the AutoFilter (`session/sort.rs`, `session/filter.rs`; added 2026-12-16)

Not a port: the TS element never had them. Rules, as Excel:

- **Range.** An explicit range, or the current region: the selection when it has several cells, else the block of filled cells
  around the active cell (grown by filled rows and columns, diagonals included). The header guess: the first row is all text and
  some column holds a non-text value below it.
- **Order.** Per key: numbers, then text (locale collation of `uo_text`, case ignored), then logicals, then errors; blanks last
  in both directions. The sort is stable, so ties keep their order. Only rows move (top to bottom); no case-sensitive or
  left-to-right option yet.
- **What moves.** Contents and styles of the range's cells, row by row; formulas are adjusted as if copied to their new row
  (relative references move with them, absolute ones stay), as Excel does. Hyperlinks of single cells move with their row.
  When the AutoFilter has criteria and the range meets the filter range, only shown rows are sorted (hidden ones stay in place).
- **Remove Duplicates.** Rows whose compared columns are equal (case ignored, numbers to 15 digits, errors by kind) after the
  first are removed (one hash pass); the kept rows are packed up, the freed rows at the bottom are cleared, the links of removed
  rows dropped. Refused (`hidden`) when a row of the range is hidden, filtered or by hand, as the kept rows would move into it.
- **AutoFilter.** `toggle_auto_filter` writes `<autoFilter ref="current region"/>` in the sheet frame (or removes it and shows
  every row). A column's criteria are a value list (`<filters blank="1"><filter val/>…</filters>`); a row passes when the text it
  displays (number format applied) matches a value, case ignored, or is blank with `blank`. Rows that fail are hidden (row
  attribute `hidden`), the rest shown. Criteria this editor cannot evaluate (date groups, custom, top 10, dynamic, color, icon)
  are kept and leave their rows as they were; a new value list for that column replaces them. Clear removes every
  `<filterColumn>`; Reapply evaluates again. Setting a column, Clear and Reapply first grow the `ref` over the filled rows right
  below it, as Excel does. The menu lists at most 10,000 values (`truncated`); for such a column the shell sends what was
  unticked (`set_column_filter_except`) and the list written is every other distinct value. Only the worksheet's own
  `<autoFilter>` is read and written, never one inside `<customSheetViews>`. The filter arrows are painted from the parsed `auto_filter`, re-read after each change.
- **Refusals** (`SortRefusal`, nothing changes): `empty` (no data), `merge` (a merge inside the range), `array` (a CSE array,
  a data table or a dynamic formula that spills over several cells, or a cell an array or a spill fills from anywhere), `hidden`
  (Remove Duplicates over hidden rows), `table` (a table or pivot table overlaps), `object` (a comment,
  or a hyperlink over several cells, in the range), `noSheet` (a chartsheet).
- **Undo.** One entry (`sort`, `removeDuplicates`, `filter`): cells, row attributes and the sheet frame (`BookStep`).
- Not written yet: the `_xlnm._FilterDatabase` defined name Excel adds with a filter, `<sortState>` after a sort.

### Sheet tabs: rename, delete, move, hide, tab color (`session/tabs.rs`, `save/tabs.rs`; added 2026-12-16)

Not a port: the TS element never had them. Each command, like `add_sheet`, saves the session, edits the package and opens it
again (`Book::open_owned_with_rules`), so the undo history restarts and unsaved edits are carried by the save; Excel cannot undo
these either. Indexes are view (tab) indexes; the package side works on `<sheet>` positions in `workbook.xml`.

- **Rename.** Name rules as Excel (`BadName`): not blank, at most 31 UTF-16 units, none of `: \ / ? * [ ]`, no leading or
  trailing `'`, not `History`; `Taken` when another sheet has it (case ignored). Every formula naming the sheet is rewritten
  through `uo_calc::sheets::edit_sheet_refs` (case-insensitive, 3-D endpoints too, external references untouched): cell
  formulas (`<f>`), defined names, data validations and conditional formats (`formula1`/`formula2`/`formula`), table
  calculated columns and totals, hyperlink `location`, shape `textlink`, form control `fmlaLink`/`fmlaRange` (and the VML
  controls' `FmlaLink`/`FmlaRange`), and the formulas of charts, drawings, control properties, chartsheets and pivot cache
  sources (`worksheetSource@sheet`). A part is only parsed when it contains the old name (also in its quoted form, `'Bob''s'`;
  a name with an XML special character always parses). A rewritten formula is printed again from its tree, so spaces and line
  breaks typed in it are not kept (Excel keeps them).
- **Delete.** References to the sheet become `#REF!` (a 3-D range whose endpoint is the sheet moves inward, or collapses to one
  sheet); structured references to its tables become `#REF!`. Defined names scoped to it go and `localSheetId` of later sheets
  shifts; an emptied `<definedNames>` is removed. The sheet's relationship and every part reachable only through it (drawings,
  charts, tables, comments, printer settings…) leave the package with their content-type overrides; `calcChain.xml` is dropped
  (Excel rebuilds it). Deleting the active sheet shows the next visible one; deleting another keeps the active sheet and its
  selection. Refused: the last visible sheet (`LastVisible`), a sheet a pivot cache reads (`Pivot`: `worksheetSource@sheet`, or
  a `name` that is one of its tables or a defined name whose formula names it).
- **Move.** `<sheet>` order changes; `localSheetId` and `activeTab` follow; the moved sheet is selected.
- **Hide / unhide.** `state="hidden"` on `<sheet>` (`veryHidden` is never set or cleared here, and Unhide lists only `hidden`);
  hiding the active sheet selects the next visible one, hiding another keeps it; Unhide shows the sheet. `LastVisible` keeps one
  sheet visible.
- **The shown sheet.** After every command the file's first `<workbookView activeTab>` points at the sheet shown, and only that
  sheet's `<sheetView workbookViewId="0">` keeps `tabSelected` (one left elsewhere opens the two grouped in Excel). When the
  active sheet stays, its selection stays too (the shell keeps its scroll).
- **Recalculation.** Rename, Delete and Move recalculate the book after reopening it: a book Excel saved (current `calcId`)
  would otherwise keep the cached values of formulas that now read `#REF!` or a different 3-D span.
- **Tab color.** `<sheetPr><tabColor rgb="FFRRGGBB"/>` (first child of `sheetPr`); no color removes it (and an emptied
  `sheetPr`). `tab_colors()` resolves theme and indexed colors for the tabs.
- **Protection.** Every command is refused (`Protected`) when `<workbookProtection lockStructure="1">`.
- Not done: Copy sheet; `docProps/app.xml` titles of parts are left as they were (Excel rewrites them on its next save).

### AutoFill, the fill handle (`session/autofill.rs`; added 2026-12-16)

Not a port: the TS element had only Fill Down/Right. `auto_fill(target, ctrl)` fills `target`, the selection extended on
exactly one side (`Shape` otherwise), and selects it; one undo entry `autoFill`. Each line along the drag (a column for a
vertical drag, a row for a horizontal one) repeats the source cells as a block (`i mod n`, the block index `i div n`, negative
when dragging up or left, so series run backwards there), and consecutive source cells of one kind form a run that continues
as one series:

- **Numbers.** One number is copied; two follow their step; three or more their linear least-squares fit over 0, 1, 2…
  (Excel's Fill Series trend). One date (Date format category) counts by a day, one time (Time category) by an hour. Dates that
  share a day of the month and a time of day and step by a constant number of months continue by months, the day capped at the
  month's end (31 Jan, 31 Mar → 31 May, 31 Jul, 30 Sep); other dates follow the linear fit.
- **Names.** Month and weekday names, full and short, in English, Portuguese and Spanish (the workbook's language first, short
  lists before full ones, so `mar` is a month); a run must share one list and step evenly (otherwise it is copied). The case
  typed is kept: all capitals, a capital first, or lower case.
- **Counted text.** Text ending in 1-15 digits counts that number up by its step (`Item 9` → `Item 10`; `Lote 007` → `Lote
  008`, zero padding kept). Below zero the number's absolute value is written. A leading number (`1st`) and Excel's quarter
  cycle (`Q1`…`Q4`) are not recognised.
- **Copies.** Formulas (relative references shifted, through `copy_text`), plain text, logicals, errors and empty cells.
- **Ctrl** (`ctrl`): a lone plain number counts by 1; every other run is copied.

Series values are written as stored content (`restore_stored`, no entry parse), then the source cell's style: a number keeps
every digit of its trend and stays a number over a Text-formatted cell, a name or a count stays text (`1-2` is not read as a
date). Copies go through `write_copy` (the entry of `copy_text`, as Fill Down). Refused, nothing changed: merged cells meeting
the target (`Merge`), a data table, a legacy array formula over more than one cell, or a cell of an array or spill outside the
source in the target (`Array`); a one-cell legacy array is written over like any formula. `auto_fill_down_target()` is the
double click: the selection filled down while the column on its left (else its right) holds data and no selected column below
holds anything. The view draws the handle (6 px, the accent, on a white square) on the bottom-right corner of the selection,
except on whole rows or columns and while editing.

### Borders: edges, styles, diagonals (`session/borders.rs`; added 2026-12-16)

Not a port: the TS element had only the Borders button (`set_borders`, thin or medium, black or one colour). `set_border_edges(
spec)` is Format Cells ▸ Border and the Borders gallery's other presets: a `BorderSpec` holds eight edges of the selection
(clamped to the used range), each `None` (left as it is), `Some(None)` (cleared) or `Some(Some(edge))` (drawn): the range's
top, bottom, left and right, the lines between its rows (`inside_h`) and columns (`inside_v`), and the cells' diagonals. Per
cell, an outline edge applies on the range's side and the inside edge elsewhere, so a cell's top is `top` on the first row and
`inside_h` below it. The file has one `<diagonal>` per border with `diagonalUp`/`diagonalDown` flags, so the last diagonal
drawn gives the line both directions share; clearing both drops it. One undo entry `borders` (`apply_style`; nothing at all
when the spec is empty, and a cell whose border would not change keeps its xf). A border left with no edge falls back to the
empty border (`border: Some(None)`). Any of the 13 `ST_BorderStyle` line styles (`BORDER_STYLES`, Excel's Style list order) and
any colour; the save writes `diagonalUp`/`diagonalDown`, which `border_xml` and the pool's new borders dropped before.
`border_state()` is what the tab shows: each edge `None`, `Edge(edge)` (the same line on every cell; colours compared in upper
case) or `Mixed`. An inside line counts as drawn by either neighbour (the upper cell's bottom, else the lower cell's top; the
left cell's right, else the right cell's left), and is `None` on a one-row or one-column range; `multi_row`/`multi_col` say
whether the range has inside lines at all (a range that is exactly one merged cell has none, and `set_border_edges` drops
the inside edges there rather than write them onto the hidden cells). Past `MAX_FORMAT_CELLS` cells only the existing cells
are read; a cell that does not exist counts as no border for the edges it lies on (an outline edge only when its own row or
column has a gap). Not done: Draw Border and
Draw Border Grid (the pen tools), Erase Border, Line Style as a pen for the buttons (the buttons use the Line Color only), and
the shared edge of a neighbouring cell outside the range (as Excel, clearing a range's top leaves the bottom line of the cell
above).

### Data validation (`session/validation.rs`, `save/validations.rs`; added 2026-12-16)

Not a port: the TS element only painted the list arrow (`listValidations`). The rules live in the sheet frame's suffix, the main
`<dataValidations>` block (`save/validations.rs` reads and rewrites it; the `x14:dataValidation`s of `extLst` are read for their
ranges only). `set_validation(&ValidationRule)` is the dialog's OK: the selection (cut at the grid) leaves every validation first
(`subtract`: a validation's `sqref` loses those cells, a validation left empty is dropped; when its first range's top-left moves,
its relative formulas are moved by the same offset), then the new element is appended with the selection as its `sqref`, so the
rule other cells keep is untouched (a formula `uo_calc` cannot parse keeps its text rather than drop the rest of its cells). The
dialog shows relative formulas from the selection's top-left (`shift_formula`), the cell OK reads them back at, so OK on part of a
validation keeps every cell checking the same neighbours. A rule of kind `any` with no input message text only clears
(`clear_validation`). One undo entry
(`validation` / `clearValidation`, a `BookStep` on the frame, as the filter). The sources are typed as the dialog shows them, in
the locale's formula language: a number, date or time (`parse_entry`), `=` and a formula, or for a list its items with the
locale's list separator (`;` in pt-BR; an item with a comma there is refused as `ListComma`, as Excel; over 255 characters is
`ListTooLong`); a list may also be a reference, a reference to another sheet or a defined name (local first). Refusals
(`ValidationRefusal`): no worksheet, a selection that touches an x14 validation (`Locked`: read-only here), a bad kind or style, a
source missing or unreadable, a minimum above the maximum (`Order`), titles over 32 and messages over 255 (error 225).
`validation_state()` is what the dialog opens on: the active cell's rule, `mixed` (the selection holds more than one), `partial`
(one covers only part of it), `locked`. `validation_list(col,row)` gives a list cell's items as displayed (a one-row or
one-column range of at most 10 000 cells, relative references shifted from the validation's anchor); `validation_prompt` the
input message; `check_entry(text)` the alert of a typed value as Excel checks it: empty text and formulas pass, the value is typed
as the cell would type it (its number-format category, `entry_category`, as the commit), a list compares without case (and numbers by value), a custom rule is evaluated with the CF formula
evaluator (`eval_validation_formula`, the typed value standing in the cell), text length ignores a leading quote, and a source
that cannot be evaluated accepts. `showDropDown="1"` (the in-cell dropdown OFF) keeps a list out of `list_validations`, so no
arrow is painted. Not done: typed formulas are not checked before they are committed; INDIRECT, OFFSET and other formula sources
of a list give no dropdown and no check; x14 validations are not edited; Circle Invalid Data; paste and fill are not checked
(as Excel).

### Sheet protection (`session/protection.rs`, `save/protection.rs`; added 2026-12-16)

Not a port, and nothing here was measured in Excel. `sheet_protection()` reads the active worksheet's `<sheetProtection>`
(`sheet="1"` on), whether it carries a password (`hashValue` or the legacy `password`) and its fifteen flags, each read
against its schema default (`objects`, `scenarios`, `selectLockedCells`, `selectUnlockedCells` default to false; the others
to true, where true means the action is protected). `protect_sheet(pw, allow)` writes the element with `algorithmName=
"SHA-512"`, a 16-byte salt the host passes (the shell's `crypto.getRandomValues`; without one, derived from the password
and the sheet, never from RAND's source), `spinCount="100000"`, `sheet="1"` and only the flags that
differ from their defaults, placed before the first of the elements that follow it in `CT_Worksheet`. The hash is ECMA-376
Part 1 §18.3.1.85's: SHA-512 of salt + UTF-16LE password, then `spinCount` rounds of SHA-512 of hash + the round as a
little-endian u32 (SHA-512 and base64 are written here, with FIPS 180-4 test vectors). An empty password writes no hash.
`unprotect_sheet(pw)` checks SHA-512 and the legacy 16-bit hash (`password="CBEB"`); another algorithm, a bad base64 or a
`spinCount` over 10,000,000 is `Unsupported`, never a pass. Both are `Ok(false)` when nothing changes and clear the undo
history (as Excel's Protect Sheet does), so no step can bring a protection back or take it off.

Locked: a cell format's `<protection locked="0">` (and `hidden="1"`) on the `cellXfs` record; every cell is locked unless
its xf says otherwise. `any_locked(rect)` looks at the present cells, then at rows with a custom format (their row style),
then at the column styles for plain rows, so an empty cell of an unlocked column is unlocked; the `cellStyleXfs` record is
not consulted. `protection_refusal(act)` is the one gate: content changes need every cell unlocked; formatting cells,
columns and rows, inserting columns and rows, sorting, AutoFilter and hyperlinks follow their flags (sort and hyperlinks
also need the cells unlocked; deleting rows or columns needs them allowed and every cell of the whole rows or columns
unlocked); the Format Painter needs Format Cells and must change no painted cell's Locked or Hidden; merges, validation,
Remove Duplicates and Insert/Delete Cells are refused. The wasm layer maps each op to its act before it runs: a paste
checks the cells it writes (transposed for a transposed Paste Special; Column Widths is Format Columns), AutoSum the
active cell or the row under a range, and Replace All each of its matches (on every sheet with All sheets,
`replace_all_locked`). The shell opens no editor on a locked cell, and an editor left empty over a hidden formula keeps it. `set_cell_protection(locked, hidden)` writes `applyProtection="1"` and the `<protection>` child (after
`<alignment>`), refused while the sheet is protected. A hidden formula's cell gives an empty formula bar while protected.
Not done: the selection flags are stored but not enforced; objects, scenarios and pivot tables are stored only; workbook
structure protection and Allow Edit Ranges have no editor; Format Cells shows the active cell's Locked and Hidden only.

### Hyperlinks (`session/links.rs`, `save/hyperlinks.rs`; added 2026-12-16)

Not a port, and nothing here was measured in Excel. `hyperlink_state()` reads the active cell's link from the frame's
`<hyperlinks>` (the address through the sheet's relationships), with the text to display only for one cell (or the active
merge) that holds no formula. `set_hyperlink(spec)` takes exactly one of an address (at most `MAX_LINK_LEN` UTF-16 units)
or a place (`Sheet!A1` with a known sheet, an A1 reference, or a defined name that is not hidden). The link covers the
whole selection (a whole column links `A1:A1048576`), widened to the one link that holds it, so one cell of `B2:C3` edits
or clears all of `B2:C3`; the look and the text go only to cells of the used range. Links wholly inside are replaced; one
that only overlaps is refused (`Partial`), where Excel would split it. The new element is written in the order `ref`,
`r:id`, `location`, `tooltip`, `display`, the `<hyperlinks>` block before the elements that follow it in `CT_Worksheet`;
`r:id` is always spelled so (the reader looks for it), with its own `xmlns:r` when the root binds `r` otherwise. An
address gets a new external relationship, and relationships no kept link uses go. Text: the given text on the active cell,
else the address or place only when that cell is empty. It is written as typed when the cell then shows it (`5` stays a
number), else with the text prefix (`007`, `1/2`, `TRUE`); a leading `=`, `@`, `'` or a sign before something that is no
number always gets it. Look: each cell's font gets a single underline and the theme's `hlink` color (`#0563C1` without a
theme), not the built-in Hyperlink cell style. The same link, look and text again change nothing (`Ok(false)`, no undo
step). `clear_hyperlinks()` removes the selection's links (the cells keep text and look, as Excel's Clear Hyperlinks
without its Clear Formats). Both are one undo step (label `hyperlink`): the cells, the frame and the relationships part
through `BookStep.parts`. Not done: Create New Document and Browse; a Text to display over several cells. The dialog
(`chrome-dialogs.ts`) gives a web address typed without a scheme `http://`, as Excel does, and keeps a `mailto:`'s cc and
body.

### Defined names (`session/names.rs`, `save/tabs.rs` `rename_name`, `uo_calc::sheets::rename_name_refs`; added 2026-12-16)

Not a port. `defined_names()` lists the user's names (not `hidden`, not `_xlnm.`), with the scope as a view index and Refers
to in the formula language. `set_defined_name(old, name, scope, refers_to)` makes or edits one and `delete_defined_names`
removes several; both go through a `BookStep` of the names (undo label `name`), so the engine is rebuilt and recalculated.
Name rules (Excel's documented ones, not measured here): 1 to 255 characters; a letter, `_` or `\` first, then letters,
digits, `_`, `.`, `\` or `?`; not an A1 reference up to XFD1048576 nor an R1C1 one (`R`, `C`, `R2`, `C3`, `R2C3`); no
`_xlnm.` prefix; unique, case ignored, within its scope, hidden and built-in names included (`Taken`; the file keeps one
definedName per spelling and scope). A rename takes a spelling that no scope has, a limit of this editor (Excel allows it):
otherwise uses on a sheet would come to mean that sheet's own name, or the workbook's. Refers to is read as a cell entry at A1
of the active sheet: a formula (unqualified cell and area references get the active sheet, as Excel writes them; Excel reads
relative references from the active cell, this dialog from A1), a number, `TRUE`/`FALSE`, or text, written as a quoted
string (unmeasured). An edited name keeps its scope, as Excel's Edit Name. A rename rewrites the workbook (cells, conditional
formats, validations, charts, tables, hyperlinks, controls, the other names, and the `worksheetSource name` of pivot caches
for a workbook name) with `rename_name`, through `rebuild` like a sheet rename, so the undo history starts over. A use
follows when it means the renamed name: unqualified, on its host sheet (a sheet's own name of the same spelling hides the
workbook's); `Fev!Total`, by its sheet; `[0]!Total`, the workbook's. A table, drawing, chart or control part reads names as
the sheet whose relationships reach it (`owners`; a part two sheets reach has no host). The bar shows a sheet's name used
through another sheet as `@Fev!Loc` (the `@` rule looks the name up on the host sheet), an older limit of `implicit.rs`.

### Page Setup (`session/page_setup.rs`, `save/page_setup.rs`; added 2026-12-16)

Not a port. `page_setup()` reads the active worksheet's print setup from its frame (`None` on a chart sheet or without a
frame) and `set_page_setup(&PageSetup)` writes it back in one undo step (`pageSetup`, a `BookStep` carrying the frame and the
defined names). Only what changed against the current setup is written, so attributes and elements the dialog does not show
(`r:id`, `copies`, `useFirstPageNumber` pairs, `differentFirst` and `differentOddEven` with their `firstHeader`, `evenHeader`…,
`printOptions@gridLinesSet`, page breaks) are kept. The search for each element starts after `</customSheetViews>`, whose
views hold their own copies of `printOptions`, `pageMargins`, `pageSetup` and `headerFooter`. New elements go in the schema's
place (`AFTER_MERGES` in `save/frame.rs`); an element left with no attributes (or, for `headerFooter`, no children) is removed.
Fit to pages is `sheetPr/pageSetUpPr@fitToPage` plus `pageSetup@fitToWidth`/`fitToHeight` (0 = automatic, 1 omitted, as
Excel writes them); Adjust to is `scale` with `fitToPage` off. A header or footer is split into its `&L`, `&C` and `&R`
sections (`split_sections`; text before any section code is the center section, a `&"font"` code is kept whole) and joined
back with only the non-empty ones; each joined text has at most 255 characters (`TooLong`, as Excel's limit).
Print area and print titles are the sheet's `_xlnm.Print_Area` and `_xlnm.Print_Titles` names (`localSheetId` = the sheet's
index in the workbook): typed text is checked as an A1 range (an optional sheet name must be this sheet's), written as
`'Sheet'!$A$1:$D$20`, and titles as `'Sheet'!$A:$B,'Sheet'!$1:$2` (columns first, as Excel); a cell range is taken for rows or
columns too. Unchanged text keeps the name as it was, so a name Excel wrote in another form is not rewritten. Undo of a step
that added a name now removes it (`apply_book_step` passes the other side's missing names to `update_defined_names`).
The shell's margin presets (Normal 0.7/0.7/0.75/0.75/0.3/0.3, Wide 1/1/1/1/0.5/0.5, Narrow 0.25/0.25/0.75/0.75/0.3/0.3
inches) are Excel's English presets from its documentation, not measured here. A sheet without `pageMargins` or `<pageSetup>`
shows what print and the PDF use for it (the pt-BR margins and A4, `PT_BR_DEFAULT_MARGINS` and the export's default paper) and
keeps them unset until edited; a `<pageSetup>` without `paperSize` reads as Letter (1), the schema's default, so a
`<pageSetup>` created for another change (orientation, scale…) names A4 (`DEFAULT_PAPER`) and the sheet keeps printing on the
paper it printed on. The first page number is refused above 32767 (`FirstPage`), a limit of this editor, not measured in Excel. Not done: page breaks, the header and footer presets, Different first page and odd and even pages, and chart
sheets.

### Text orientation (`AlignChange::rotation`; added 2026-12-16)

Not a port. `set_alignment(AlignChange { rotation })` writes the xf's `textRotation`: 1..=90 degrees counterclockwise,
91..=180 for 1 to 90 degrees clockwise, 255 vertical text; 0, a fraction or any other value clears it. The pool now tells xfs
apart by their rotation (`same_xf`), and a changed rotation rewrites `<alignment>` (`applyAlignment`). The shell's
Orientation menu offers Excel's five angles (45, 135, 255, 90, 180), each a toggle, and Format Cells ▸ Alignment any whole angle
from -90 to 90 (positive counterclockwise) or vertical text. A rotation change refits the rows as a wrap change does: turned text
(text values only, one line whether wrapped or not, as the paint draws it; the fit's one-style fast path is skipped for a turned xf) asks for the height of its turned box (`grid::fit::rotated_height_px`; the cell's font
only, not rich runs), measured in Excel 365 (2026-12-25, 312 rows of Calibri and Arial, 8 to 36 pt, 1 to 359 characters):
one line per code point and 2 px for vertical text (exact); straight up or down `1.025·width + 4 + ppem/4`, other angles
`width·|sin| + line·|cos| + ppem/5` (2 px off on average); never over 409.5 pt. The turned text adds neither the line nor the
descent of its own font to the row. Paste Special and the Format Painter refit the rows when they change styles.
**Rule** `SheetRules::ts_fit_ignores_rotation` (on in `ts_strict()`, so the TS parity replays keep their font-only rows; off
= the default): turned text grows its row on open as well as after an edit. Numbers are not turned
(the paint turns text only). The print takes the same height, not the saved `ht` (an edit does not clear it), and stands the
other texts of the row on its bottom (`RowFacts::turned`; `sheet/cells/cell-turned-auto`, `-80`).
`SheetRules::ts_no_fill_handle` (on in `ts_strict()`): the selection of the parity replays has no fill handle.

### Paste Special, Paste Link and the Format Painter (`session/paste_special.rs`; added 2026-12-16)

Not a port. `paste_special(&PasteSpecial)` pastes the internal clip (the last Copy made here; after a Cut it refuses `Cut`, as
Excel offers it only after Copy) at the selection: one copy at its top-left, or tiled when the selection holds a whole number of
copies (otherwise `Size`; past the grid `Edge`). Everything is read before anything is written, so the copy may cover its source.
What is pasted (`PasteWhat`): formulas move as Ctrl+V moves them (`copy_text`); values and constants are stored as they are,
without the entry rules (`restore_stored` with the value's code), so a number keeps every digit, stays a number in a Text cell
and brings no number format, and a text such as `123` or `1/2` stays text; formats
are the cell style; the "and number formats" kinds graft the source's `numFmtId` onto the destination's xf and All except borders
grafts the destination's `borderId` onto the source's (`XfPool::graft`); Column widths copies the source columns' widths
(`columnWidth` undo label, structural). An operation (add, subtract, multiply, divide) combines two numbers, an empty cell
counting as 0 (an empty source over an empty cell leaves it empty); a number held as text in the destination counts as that
number and is written back as one (`parse_number_text`, the `VALUE` rules: Excel's way of converting text to numbers); when either
side is a formula the result is one formula `=(dest)op(src)`; text, logicals and errors in the source paste as they are and in the
destination stay; a division by zero writes `#DIV/0!`. Skip blanks leaves the destination of an
empty source cell untouched. Transpose swaps rows and columns of the block and of every reference whose row and column are both
relative (`transpose_formula`: the parsed AST's `Cell`/`Area` parts swapped); a reference with an absolute part (`$A1`, `A$1`,
`$A$1`) keeps pointing at the same cells. Not measured in Excel for mixed references. Column widths checks only the last column
against the grid's edge.
All, All except borders and Validation also carry the source's data validations: each one cut to the copied range, moved (or
transposed) to every tile, its formulas re-anchored (`pasted_validations`), each element rebuilt from its attributes (`Dv::element`: no `xr:uid` or other attribute of a namespace
the destination sheet may not declare), and the destination range taken out of the others
(`validation_step`); an x14 validation on either side refuses `Locked`. Cells and the frame change in one undo step
(`pasteSpecial`). `paste_link()` writes `=$A$1` for one cell and relative references for a range, with the quoted sheet name when
copied from another sheet (`pasteLink`). The Format Painter keeps its own clip (`format_painter_pick`), apart from the copy:
`format_painter_apply` paints the styles over the selection from its top-left, the picked block repeated and cut at the
selection's edge (one cell takes the block's size); one undo step (`formatPainter`). Not done: Paste Special of text from the
system clipboard (HTML, Unicode text, picture); comments, merges and conditional formats are not carried by Paste Special or the
painter; the painter does not copy row heights or column widths; Paste Special does not check the destination's validations (as
Excel).

### Undo design and cap

The TS change set, as T8: an entry holds per touched cell `{col, row, edit text, style, exists}` and, for structural actions, a
`StructSnap` (`ws.cols`, the row attributes, merges, pane, grid lines and the view's sizes as runs, frozen panes); undo re-enters the
text through `calc_edit` only when the bar text differs, so formats, spills and dependents follow the same path as typing. 100 entries
(`HistoryLimits::max_steps`) and a byte cap (`max_bytes`: 64 MiB on wasm32, 1 GiB native since SH5 ("SH5 — compact undo")) over undo + redo; the oldest undo entries
go first, the last one stays even when alone over the cap (SH5). `redo` pushes back without the step cap, as the TS.

### Decisions (declared)

| Id | Decision |
|---|---|
| C5b-1 | **The engine is built exactly where the TS builds it** (`SheetCalc.ensure`): any entry, a bar text of a formula cell or of a sheet with arrays (`emitSelection`), the spill border of a sheet with arrays (`paint`), the open-recalc. Its presence changes what a save writes (`prepareForSave`), so it is not built eagerly. |
| C5b-2 | **The `writeBack` the one write path lacked**: the TS writes every cell `setCell` touched; the store writes only changed values, so a typed formula evaluating to its initial 0 kept no `<v>` and kept `t="array"` — `Engine::write_back` writes it (`writeScalar` + `setDynamicAttrs`). `Workbook.dynamicArrayCm` is read live by the TS: the save passes a new `metadata.xml` cm to the engine (`set_dynamic_cms`). An entry strips the cell and keeps it (`Store::strip_content`): only a clear deletes an unstyled cell, as `writeBack` (the cell's `r` and file position stay). |
| C5b-3 | **The view's size maps are not kept in Map insertion order**: the TS `StructSnap` holds `colWidths`/`rowHeights`/`hiddenCols`/`hiddenRows` as Maps/Sets (every row of the model at its auto-fit height, insertion order = history); the session keeps runs (8/256 B per row instead of a map of 1M rows on giant-1m). Undo entries are compared without the four maps when the TS JSON is in the capture, and by byte length when it is not (structural entries over 4,000 characters). The geometry they give is the same (the `d`, `save`, `rw`, `ws` facets compare it). |
| C5b-4 | Replace All visits the cells row-major; the TS walks its cell index in Map insertion order (T11): entries compared with the cells sorted. The EditResult `views` of `sheet-x1` (insertion order of the calc's changes) compared as a set. |
| C5b-5 | **Duplicated positions** (a shadowed `<c>`, an implicit `<row>` holding refs of another row: the SH1 family): when the live cell is removed the TS model leaves a zombie (its `removeCell` looks in the wrong `<row>` element) or its shadow surfaces in the model's facets; the store keeps one cell per position. 4 scripts, 55 facets (store/display/save), declared. |
| C5b-6 | The display list of `debugCellDisplays` follows the TS model's row array, which `createCell` binary-searches even when `<row>` elements are out of order: on such a sheet the same lines come in another order (5 `sheet-x1` steps, compared as sets). A `FileOrder` sheet is walked in file order with `createCell`'s placement (also by the save: a removed cell leaves its element, `prune_file_order`, C1b open item 4). |
| C5b-7 | Autofit measures the displayed text with the shell's `Measurer::text_width` (rounded px; the TS takes the unrounded canvas width); the harness's fake canvas gives integers, so the capture compares exactly. Without a measurer the widths do not change and the fit records its needs. |
| C5b-8 | Row/column default styles (`defaultXfMaps`) are the store's (`col_styles` re-synced from `ws.cols` after every line-style or size change; row styles read live); `hasArrays` cached per load as the TS. |
| C5b-9 | `has_sh1`-style hostile refs, `x1` merge steps: the kind of `merge` is drawn by the TS script after generation, so the `sheet-x1` replay tries center/across/cells and keeps the one whose save matches (5 steps). |

### Parity

`sheet-edit` (C5a, 80 scripts, 800 steps, pt-BR and en-US; `cargo test -p uo-xlsx --features edit,facet --test edit_parity`): **16,064
facets compared, 16,009 equal, 55 declared (C5b-5), 0 unexplained; 800/800 call results equal.** Per facet: sel 880/880, undo
880/880, redo 880/880, utop 880/880 (725 exact, 142 + 11 under C5b-3, 2 under C5b-4), dirty 880/880, sheets 880/880, st 2,100/2,128,
ws 2,128/2,128, rw 2,128/2,128, d 869/880, save 864/880, chg 880/880, chgp 880/880, xf 880/880 (the non-equal st/d/save are the 55 of
C5b-5). Steps with every facet equal, per operation: entry.text 70/70, entry.formula 34/35, entry.editor 25/25, entry.clear 5/5,
entry.refused 5/5, entry.set 5/5, key.delete 10/10, fmt.font 20/20, fmt.fill 10/10, fmt.border 20/20, fmt.numfmt 20/20, fmt.decimals
10/10, fmt.align 15/15, fmt.format 5/5, fmt.lines 20/20, merge 16/20, unmerge 8/10, fill.down 10/10, fill.right 5/5, clip.copy 5/5,
clip.cut 5/5, clip.pasteValues 5/5, clip.pasteText 5/5, clear.contents 8/10, clear.formats 9/10, clear.all 7/10, find 15/15, replace
5/5, replaceAll 15/15, view.freeze 25/25, view.gridlines 10/10, size.colwidth 10/10, size.rowheight 5/5, size.drag 20/20, size.autofit
10/10, size.hide 10/10, size.unhide 15/15, fn.autosum 20/20, fn.insert 10/10, sheet.add 10/10, sheet.select 5/5, book.new 5/5,
calc.recalc 10/10, host.defineName 12/15, undo 141/145, redo 68/70, open 79/80 (every non-equal step is in a C5b-5 script).

`sheet-x1` deferred steps (`--test edit_x1`; 30 workbooks × 8 seeded steps): **216 of 216 steps on the 27 non-SH1 workbooks equal**
(save, changed parts, display text, call result; 5 with the display lines as a set, C5b-6; 5 merge kinds found by trial, C5b-9); the
24 steps of the 3 SH1 workbooks (`0002`, `0007`, `0008`) stay with SH1. C1b's 211 deferred steps are all among the 216.

Round history: first full run 15,537/16,064 facets. Classes found and fixed in the code: the typed formula's `<v>` and attributes
(C5b-2), the live dynamic `cm`, the cell kept by an entry (row style leaked into a re-entered unstyled cell, `r` lost), the file-order
placement of re-created cells, the duplicate-row zombie (declared), Map orders (declared); harness fixes: `oneLine` of the results,
the SH1 rule decided on the open's store, the carried TS undo JSON.

### Wasm and routing (`uo-sheet-editor.wasm`)

`cargo build -p uo-wasm --no-default-features --features sheet,sheet-edit --target wasm32-unknown-unknown --profile wasm`:
**6,672,684 B raw, 2,279,790 B gzip** (T15 budget 3.5 MB gzip: met). Handle `UoSheetEditor` = a `Session` + its own `Viewer`:
`uo_sheet_edit_open(bytes, locale, clock, seed)` (empty bytes = blank workbook), `_error`, `_free`, `_cmd(h, "op\targ…")` → JSON
`{ok, result | error, state}` (selection, sheets, undo/redo flags and labels, dirty, panes, grid lines, clipboard, the bar text, the
editor), `_save`, `_viewport` (the viewer's frame with the selection as scalars), `_extent`, `_needs`/`_font`/`_provide` (the two-phase
measurement), `_bitmap`, `_set_accent`, `_live_bytes`. After a change the next frame rebuilds the viewer (keeping its measurement table)
and re-activates the sheet. JS: `js/sheet-editor.mjs` (`bindSheetEditor`, explicit `free()` + `FinalizationRegistry`),
`js/sheet-editor-engine.ts`. Element: with `engine="rust"` the edit paths (entry, editor, formats, merges, fill, clipboard, clear,
find/replace, panes, sizes, AutoSum, sheets, recalc, undo/redo, save, dirty) go to the editor handle; the TS model becomes a mirror
reloaded from the Rust save after structural operations; any Rust error resyncs the mirror and falls back to the TS path (the default
stays TS).

Tests (Node, against the built module): `tests/sheet_edit.test.mjs` 7/7 (every op family, save reopened by the editor and by the viewer
exports, refusals, junk and null handles; **M4**: 10,000 open/free with live bytes back exactly + 2,000 handles collected by the
finalizer; M2: 600 edits with undo/redo within 64 KiB). Editor harness `tests/sheet_edit_element.mjs`: the worktree element on the fake
DOM, `engine="ts"` × `engine="rust"`, 5 scripts × 2 languages, 98 steps, after every step the saved package part by part, the displays,
selection, undo/redo/dirty flags and sheet names: **491/491 equal, 0 fall-backs** (+ an injected-failure check of the fall-back).
`clippy -D warnings --no-deps` clean on wasm32 and native.

### Performance and memory (i5-14600KF, release, medians; Rust `examples/edit_bench.rs`, TS `js/bench-edit.mjs` on the frozen element, Node 24, same machine and day; the C: volume filled during the TS run, so the TS numbers may be slow by some percent)

| Benchmark (T13) | Budget | TS | Rust native | Rust wasm (Node) | Verdict |
|---|---|---|---|---|---|
| giant-1m: one entry + dependents + 1080p list ready | ≤ 16 ms p95 wasm | entry p50/p95 0.043/0.065 ms (paint not counted) | entry 0.003/0.004 ms | entry 0.02/0.06 ms; **entry + list 4.75/7.35 ms** | **met** |
| calc-heavy-20k: entry at the head of a 20k chain, p50/p95 | slower than TS fails | **2,232/2,342 ms** (the 2026-11-24 baseline: 604/611) | **8.7/9.1 ms** (0.004×) | 12.5/97 ms (one wasm memory growth in the p95) | met |
| calc-heavy-20k: isolated cell / a formula entry | — | 2.58 / 19.5 ms | 0.018 / 0.022 ms | 0.08 ms | met |
| paste 100×100 (giant-1m) / undo / redo | ≤ 0.5× TS | 378 / 323 / 340 ms | **40.2 / 14.2 / 15.4 ms** (0.11×) | — | met |
| Fill Down 10,000 (giant-1m) / undo | ≤ 0.5× TS | 377 / 403 ms | **31.2 / 20.5 ms** (0.08×) | — | met |
| Fill Down 10,000 (giant-200k) | ≤ 0.5× TS | 1,229 ms | **26.2 ms** (0.02×) | — | met |
| Replace All scanning every cell (no hit), giant-1m / giant-200k / calc-heavy | ≤ 0.5× TS | 2,397 / 214 / 620 ms | **724 / 149 / 443 ms** (0.30× / 0.70× / 0.71×) | — | **two rows miss 0.5×** (faster than the TS: no failure) |
| calc-heavy: Fill Down B1:B21 (each cell recalculates its 20k dependents, as the TS) / undo | ≤ 0.5× TS | 25,180 / 23,403 ms | 7,573 / 8,672 ms (0.30× / 0.37×) | — | met |
| calc-heavy: paste 30×30 / Fill Down 1,000 isolated | ≤ 0.5× TS | 3,624 / 3,068 ms | 22.5 / 47.1 ms | — | met |
| open (session: read, fit, open-recalc) giant-1m / giant-200k / calc-heavy | — | 2,491 / 400 / 2,602 ms | 196 / 57 / 437 ms | 348 / 105 / 646 ms | — |
| save after the edits, giant-1m | ≤ 400 ms native | — | 148 ms | — | met |

Memory: live bytes after the open 7.0 MiB (giant-1m), 3.0 MiB (giant-200k), 10.0 MiB (calc-heavy); wasm memory 14-15 MiB for the
giant-1m editor session (iOS budget ≤ 96 MiB with edits: met). Peak above the start: paste 100×100 3.7 MiB, Fill Down 10,000 1.5 MiB,
Replace All scan 8.0 MiB (giant-1m); history after them 2.5 MiB. **M1** (`edit_hostile`): open + 30 random operations + undo all + redo
all + save + drop, every x1 workbook and the samples: live bytes back exactly (after a warm-up run per workbook). **M2**: 1,000 edits
(numbers, text, formula, a spill, clears, a 10×10 paste every 25, undo/redo every 10) sampled every 50: flat at 134,479 B ± 32 B after
the history fills. **M5**: a 64 KiB cap keeps 1 of 60 range-format entries; the step cap keeps 100 of 150. Native after drop in the
bench: 480 B (giant-1m) left by process statics.

### Hostile

`edit_hostile::random_sequences_hold_invariants_and_round_trip`: 35 workbooks × 3 seeds × 40 random operations (every family, hostile
arguments: NaN/0/409/−1 sizes, a 500 pt row, `=SOMA(`, U+FFFF and astral text, tabs and newlines, empty find), alternating languages:
**4,200 steps, the store's and the engine's invariants after every step, 144 save/reopen round trips** (the reopened file has the
session's cells, SH1/C5b-5 workbooks excepted), undo-all and redo-all at the end. No panic.

### Lint and files

`clippy -D warnings --no-deps` clean native (`uo-xlsx --features edit,facet --lib` + the three test files + the example; `uo-calc
--lib`) and wasm32 (`uo-xlsx --features edit --lib`, `uo-wasm --features sheet,sheet-edit`); `grep-bans.sh` and `float-casts.sh`
clean; rustfmt on the new files only. Existing suites green: `uo-xlsx --features edit,view,facet --lib --tests` (all but `grid_parity`,
which does not compile because of another frontier's in-progress `measured_family` change in `grid/metrics.rs`), `uo-calc --tests`
green except the three `*_calc_tests` that read `calc-tests.calls.gz`, truncated to 21 bytes by another agent's capture run at 13:46.
TS: the worktree has no `node_modules`; the main checkout's `tsc` output filtered for the touched files shows no error on them.

Changes outside `src/session/`: `uo-calc` (`engine/mod.rs`: `FormulaInfo`, `formula_info`, `owner_info`, `table_name_at`,
`sheet_index`, `write_back`, `set_dynamic_cms`; `engine/recalc.rs`: `write_back`, `set_cell` strips instead of clearing for an entry;
`cell.rs`: `strip_content`; `store.rs`: `strip_meta`, `RowSet::remove`), `uo-xlsx/src/grid/geometry.rs` (`merge_rect` crate-visible),
`uo-xlsx/Cargo.toml` (the `edit_bench` example), `uo-wasm` (`Cargo.toml` feature, `src/lib.rs` one line, the new files),
`sheet/packages/sheet/src/{universal-sheet.ts, rust-engine.ts, sheet-engine.d.ts}`, `tools/build-pkg.mjs` (alias). The fork also
touched one line of C4b's viewer code in `universal-sheet.ts` (`paintRust` takes the editor's viewer when present) and wrapped the C4
reset of `loadXlsx` in `if (!this.rustSyncing)`.

### Open items

1. **Closed by the Excel rules (2026-11-24)**: Excel calculates once per operation, now the default (`ts_recalc_per_cell` keeps the
   TS for the replays; Fill Down B1:B21 on calc-heavy 7,311 → 278 ms): "Excel oracle for the M3/M5 questions". Was: **Multi-cell
   writes recalculate per cell** (the TS `setCellValue` loop): Fill/Paste over cells with many dependents cost the
   dependents once per cell (calc-heavy B1:B21: 7.6 s, 0.30× the TS). Batching the writes and calculating once is equal when no volatile
   or iterative formula exists (RAND draws and cycle passes depend on the count): a maintainer decision.
2. Replace All scans the bar text of every cell (0.70× the TS on giant-200k/calc-heavy, budget 0.5×): skipping cells whose value cannot
   contain the query (numbers and the query's characters) would cut it.
3. The editor module rebuilds its viewer after every change; incremental invalidation (the edited rows, the styles grown) belongs with
   C4b's viewer. The element's TS mirror reloads from the Rust save after structural operations (≈ 1.5 s on giant-1m) — the mirror goes
   away when the remaining reads of the element move to the session.
4. The editor module has no measurer (`measurer: None`): autofit and the wrapped-text fit record their needs; the shell's answers are
   not yet wired into the session (the viewer's two-phase protocol is).
5. `uo-sheet-editor.wasm` is not yet in the `build-pkg` ship step (only the alias); WebKit and real-Safari runs not made.
6. SH1 (T16) and C5b-5 (duplicated positions) stay declared; SH5 (the byte cap) for the M5 gate.
7. `grid_parity` and the `*_calc_tests` could not be run green in this worktree for reasons outside C5b (see Lint).

**Process metrics.** C5b (Opus 5.5): one session, 13:45 to 15:40 (`date`), about 1 h 55 min of wall time and about 220 tool calls
in the main thread; the wasm/TS/harness part ran in a forked agent in parallel (24 min, 83 tool calls, no rework round). Parity rounds:
6 (first full run 527 non-equal facets → 0 unexplained); rework inside the session: the C5b-2 engine gaps, the file-order placement,
four harness classes (oneLine, SH1 timing, carried JSON, `x1` merge kind and code parsing); a pathological bench (calc-heavy Fill Down of
1,000 cells with 20k dependents each) replaced by the B1:B21 / isolated-column pair. Environment: the C: volume filled up during the TS
benchmark (not by this session's files: 21 MB of task output); `core/target/sheet-c1` (main) and `core/target/sheet-c5w` (fork) only.

---

## Excel oracle for the M3/M5 questions (2026-11-24, Opus 5.5)

The maintainer's rule: where the frozen TS and Excel differ, measure Excel and follow it; the TS stays only as the strict replay
mode. Excel 365 pt-BR (16.0 build 20625, language 1046) through COM on this machine: invisible, alerts/screen updating/events
off, macros disabled, nothing activated, `Quit` at the end, every run under `tools/parallel/word-lock.mjs` (the lock directory is
in the user's `%TEMP%`: run the lock with the default `TMP`, not the agents' `core/target/tmp`, or two sessions would not see each
other's lock). No clipboard (a first `Copy()` without a destination was replaced by a formula written into a range: it would have
used the user's clipboard), no screen capture, no window brought forward.

Files (all committed, 358 KiB, no fonts): `js/gen-excel-m3.mjs` (deterministic generator: `tests/oracle/excel-m3/in/*.xlsx`,
`cases.json`, `sh2.json`, `sh2-pairs.json`; `--check`; `--collect <dir>` = Excel's saved worksheets into `saved/`; `--results <dir>`
= the runs into `results/*.jsonl`, the repair-log paths cut to the file name), `tools/excel-m3.ps1` (modes `files`, `sh3`, `sh2`,
`sh2pairs`, `multi`, `undo`), `tools/win-case-tables.ps1` (Windows' `LCMapStringEx` tables, used only to rule them out),
`js/gen-excel-case.mjs` (writes `src/session/excel_case.rs` from the measurement; `--check`).

```
node core/crates/uo-xlsx/js/gen-excel-m3.mjs
node tools/parallel/word-lock.mjs -- powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File core/crates/uo-xlsx/tools/excel-m3.ps1 -Mode files -Dir core/crates/uo-xlsx/tests/oracle/excel-m3 -Out <scratch> > <scratch>/excel-m3-files.jsonl
   (the same for -Mode sh3 | sh2 | sh2pairs | multi | undo, without -Out, into <scratch>/excel-m3-<mode>.jsonl)
node core/crates/uo-xlsx/js/gen-excel-m3.mjs --collect <scratch>
node core/crates/uo-xlsx/js/gen-excel-m3.mjs --results <scratch>
node core/crates/uo-xlsx/js/gen-excel-case.mjs
```

### The switches (`src/rules.rs`)

`SheetRules` (feature `read`), the shape of the Slides `SlidesRules`: every `ts_*` switch off = Excel (the `Default`);
`SheetRules::ts_strict()` = all on, the frozen TS. Threaded through `Book::{open_with_rules, open_owned_with_rules,
from_package_with_rules}` (`Book::open` and the other constructors use the default) and `SessionOpts::rules` (`Session::open`
passes it to the book). The FFI and wasm handles build `SessionOpts`/`Book` with the defaults, so they run Excel's rules; the
editor module's open takes a `rules` argument (`uo_sheet_edit_open(…, seed, rules)`: 1 = `ts_strict`) that only the TS × Rust
element harness sets (second pass, below).

| Switch | Question | TS (`ts_strict`) | Excel (default) |
|---|---|---|---|
| `ts_cell_positions` | SH1, SH7 | every `<c>` at its element's row; out-of-order/duplicate cells kept in a file order the save replays | Excel's repair (below); the sheet is canonical |
| `ts_find_case` | SH2 | find: `toLocaleLowerCase()` (root, full mapping) + `includes`; replace: the RegExp `i` canonicalization | one measured per-UTF-16-unit case table for both |
| `ts_recalc_per_cell` | multi-cell writes (C5b open item 1) | a calculation after every written cell | one calculation per operation |
| `ts_clear_drops_cell` | SH8 (found here) | Clear Contents deletes an unstyled cell | the cell stays, empty, style 0, when its row/column has a default style |
| `ts_find_wildcards` | Find/Replace wildcards (second pass) | `*`, `?`, `~` are characters | Excel's glob (below): `session/glob.rs` |
| `ts_circular` | circular references (second pass; uo-calc `EngineOptions::excel_circular`) | a cycle is recalculated only when dirty or volatile; the dependents after the sweeps; ≥ 2 sweeps; iteration off still calculates what reads a cycle | every calculation recalculates every cycle; the sweeps take the dependents in sheet order and stop after any sweep under the limit; iteration off leaves the cycle and what reads it uncalculated |

### SH1 and SH7 — where cells land (mode `files`, 25 workbooks)

Steps: `Workbooks.Open(path, 0, true)` with alerts off (it throws exactly when Excel would show its repair prompt), then, when it
threw, `Workbooks.Open` with `CorruptLoad = xlRepairFile` through `InvokeMember` named arguments (the repair log Excel writes to
`%TEMP%` is kept: "Registros Removidos: Informações sobre a célula de parte de /xl/worksheets/sheet1.xml"), the used range cell by
cell (`Formula`, `Value2`, `Text`), rows 1–12 (`RowHeight`, `Hidden`), `SaveAs` xlsx. Every workbook has formulas on row 20 probing
the positions, with `fullCalcOnLoad`.

| File (`in/`) | `<sheetData>` | Excel |
|---|---|---|
| `sh1-other-row` | `<row r="3">` A3=1, `<c r="B5">`=7 | **repair**; the B5 cell dropped (B3 = B5 = 0) |
| `sh1-earlier-row` | `<row r="5"><c r="B3">` | repair; dropped |
| `sh1-collide` / `sh1-collide-later` | B5 inside row 3, then row 5 B5=8 / row 3 B3=1, then B3 inside row 5 | repair; the cell inside the wrong row dropped, the other kept |
| `sh1-noref-after-other` | row 3: `<c r="B5">`, `<c>` | repair; B5 dropped, the `<c>` lands at **C3** (the column still follows the dropped reference) |
| `sh1-noref-cells`, `sh1-noref-rows`, `sh1-noref-row-first` | cells/rows without `r` | no repair; previous + 1 (as the TS) |
| `sh1-bad-ref` | `<c r="zz">` after A3 | no repair; B3 (an unparsable `r` = absent, as the TS) |
| `sh1-cells-out-of-order`, `sh1-cells-c-a-b` | C3, A3 (, B3) | repair; only C3 (the column must pass the last ACCEPTED one) |
| `sh1-other-then-lower` | row 3: B5, A3 | repair; A3 kept (a dropped cell does not move the column check) |
| `sh1-dropped-then-noref` | C3, A3, `<c>` | repair; the `<c>` is B3 (after the dropped A3) and is dropped too |
| `sh1-rows-out-of-order`, `sh1-rows-5-3-4`, `sh1-rows-5-3-6`, `sh1-rows-5-3-noref`, `sh1-rows-back-attrs` | row 5, then 3 (then 4 / 6 / no `r` / 3 with `ht`) | repair; a row below the last ACCEPTED row is dropped with its cells and attributes; 6 is kept; a row without `r` after the dropped 3 is row 4 (last seen + 1) and dropped |
| `sh7-dup-row-adjacent` | row 3 (A3, B3=2), row 3 (B3=20, C3) | **no repair**; merged: A3, B3=**20**, C3 |
| `sh7-dup-row-lower-col`, `sh7-dup-row-noref` | row 3 (B3, C3), row 3 (A3 / `<c>`) | no repair; A3 accepted (the column check restarts per element); the `<c>` is A3 and overwrites |
| `sh7-dup-row-attrs`, `sh7-dup-row-attrs-none` | row 3 `ht=30`, row 3 `hidden` / no attributes | no repair; the row takes the LAST element's attributes (`hidden` only / the defaults: `ht` gone) |
| `sh7-dup-row-apart` | row 3, row 4, row 3 | repair; the second row 3 dropped (B3=2 stays, C3 empty) |
| `sh7-dup-cell` | row 3: B3=2, B3=20 | repair; the FIRST kept (20 dropped) |

The rule now in code (`read/stream.rs`: the `excel` state of the sink and `excel_canonical`), Excel's default: a `<row>` whose
number is below the last accepted row is dropped (attributes and cells); a `<row>` repeating the last accepted number merges (its
attributes replace the row's — none = the defaults —, its cells overwrite, the column check restarts); a `<c>` is dropped when its
row element was dropped, when its reference names another row, or when its column is not after the last accepted cell of its
element; the next cell without `r` follows the column of the previous `<c>`, dropped or not; rows without `r` follow the last SEEN
row. After the sheet, the file order the loader recorded for a merge is discarded (Excel saves row-major; the merged rows' hidden
set follows their last element), and `Book::repaired_elements` counts what Excel's repair drops. The TS question of SH1 (the TS
engine placed the cell by its ref, the paint by the element) is moot: Excel keeps neither. The three x1 workbooks SH1 deferred
(`0002`, `0007`, `0008`) now open, under the default rules, exactly as Excel would after its repair; the TS replays keep them
deferred (`ts_strict`).

### SH8 — rows emptied by a clear (mode `files`, ops `clear:`/`clearall:`, `saved/sh8-*.sheet1.xml`)

`sh8-base`: ClearContents of A2 (row without attributes), A3 (`ht="30" customHeight`), A4 (an `s="1"` cell), A5 (B5 stays), A9
(an unstyled cell in a row with `s="1" customFormat="1"`), A10 (`hidden` row); also empty `<row r="6" spans/>`, `<row r="7"/>`,
`<row r="8" ht="20" customHeight/>`. Excel's save: row 2 gone; row 3 `<row ht customHeight/>` (empty); `<c r="A4" s="1"/>`; row 5
with B5; rows 6 and 7 gone; row 8 kept (`ht="20.100000000000001"`: Excel snaps a typed height to pixels — not compared); row 9
`<row s="1" customFormat="1"><c r="A9"/></row>`; row 10 `<row hidden="1"/>`. `sh8-noop` (only `SaveAs`): the attribute-less empty
rows are dropped too. `sh8-clearall` (`Clear` of styled cells): row 2 gone, row 3 kept by its height.

So Excel writes an empty `<row>` only when it has attributes (`ht`, `hidden`, `s`): that is already the TS `serializeSheetData`
filter and the C1b writer's, so nothing changed for rows (SH8's premise — the TS saving an emptied `<row r/>` — does not hold for
`serializeSheetData`, which filters such rows; the question is answered "drop", as the writer does). The difference found is the
cell: the TS (`writeBack`) deletes the cleared unstyled A9, which then takes the row's style on reopen; Excel keeps it as
`<c r="A9"/>` (style 0). The Excel rule in code (`session/cell.rs` `calc_edit`, `ts_clear_drops_cell` off): a Clear Contents of an
existing cell whose row or column has a default style (`Store::default_style ≠ 0`) leaves an empty cell. Measured on a row style;
the column case follows the same `default_style` (not measured).

### SH2 — case-insensitive Find/Replace (modes `sh2`, `sh2pairs`)

`sh2`: 33 texts in A1:A33 (written as text), 39 queries, `Range.Replace(q, "{}", xlPart | xlWhole, xlByRows, MatchCase = false,
MatchByte = false)` on A1:A33: which cells changed and to what. `sh2pairs`: every ordered pair of the 3,088 code-point pairs that
JavaScript's one-code-point `toLowerCase`/`toUpperCase` connect (Node 24, Unicode 17, up to U+1FFFF): the text in `A<i>`,
`Replace(query)` on `A<i>:B<i>` (a one-cell range would search the whole sheet), the column read back at once (7 s).

Result: 2,102 pairs matched, symmetric and transitive: 1,031 classes, 10 of them with three members (K/k/Kelvin sign,
Å/å/Angstrom sign, Ǆ/ǅ/ǆ, Ǉ/ǈ/ǉ, Ǌ/ǋ/ǌ, Ǳ/ǲ/ǳ, Ι/ι/U+1FBE, Ε/ε/ϵ, Σ/ς/σ, Ω/ω/Ohm sign). Nothing astral matches (Deseret
U+10400/U+10428 do not). No special casing: `İ` and `ı` match only themselves (not `i`/`I`, and `i̇` does not find `İstanbul`), `ſ`
not `s`, `ß` not `ss` (`ß`/`ẞ` do match), `ﬃ` not `ffi`, `µ` not `μ`; no width folding (`ａ` ≠ `a`), no canonical equivalence (`é` ≠
`e` + U+0301). The pairs of Unicode 8 and later (Cherokee lower case, Georgian Mtavruli, the Latin Extended-D additions) and the
Greek symbol variants (`ϐ`, `ϑ`, `ϕ`, `ϖ`, `ϰ`, `ϱ`) do not match. Windows' tables (`LCMapStringEx` upper/lower, invariant and pt-BR,
plain and linguistic, alone or combined) each disagree on 130–164 pairs: Excel carries its own table. The rule in code:
`src/session/excel_case.rs` (generated from the run: 1,041 `(unit, representative)` entries, about 4 KB) and `excel_fold` (binary
search), used for find, Replace and Replace All, part and whole cell, when "match case" is off (`ts_find_case` off). Measured
through Replace; Find is assumed to share the comparison (the second pass confirmed it: Find and Replace hit the same cells on 112 runs).
Excel's Find/Replace wildcards `*`, `?`, `~`, which the TS matches literally: measured in the second pass (below).

### Multi-cell writes — one calculation per operation (mode `multi`, `in/mc-counters.xlsx`)

A fresh workbook, `Iteration = true`, `MaxIterations = 1`: A1 `=A1+1` (circular), G1 `=G1+1+0*RAND()` (circular and volatile), B1
`=RAND()`, K1 `=SUM(C1:J10)`; after each COM operation the counters. Single write; array write to `C1:C10` (`Range.Value2`); `Copy`
to `D1:D10`; a formula into `F1:F10` at once; a formula into E1; `FillDown E1:E10`; `ClearContents D1:D10`; `Replace` in C1:C10;
`Clear E1:E10`; `Application.Calculate`; the array write again: **A1 and G1 advance by exactly 1 per operation**, whatever the
number of cells (A1 4 → 15, G1 3 → 14 over 11 operations). The TS calculates after every cell (`setCellValue` loop): a volatile
draws, and an iterative cycle steps, once per written cell.

Rule in code (`src/session/excel.rs`, `ts_recalc_per_cell` off): `Session::batch_writes` / `begin_batch` / `end_batch` defer the
calculation of `calc_edit` (`Engine::set_cell` only; the formula cells' `writeBack` queued) to one `calculate` at the end of the
operation, then the views' bookkeeping (`absorb_changes`, factored out of `calc_edit`). Wrapped: every recorded operation that
touches more than one cell (`record`: paste, Fill, Clear, merge, AutoSum…), Replace All (all sheets at once), and the undo/redo of
an entry with more than one cell (`restore_snaps`; the row heights fit after the calculation). One-cell entries keep their own
calculation and result. The undo of a multi-cell operation is not observable through COM (SH5 below); one calculation is the
natural reading of one operation.

Also observed here: Excel recalculates a circular reference on every calculation even when nothing it reads changed (A1 `=A1+1`,
not volatile, moved +1 per operation); the uo-calc engine, as the TS, recalculated only dirty and volatile formulas — measured
and implemented in the second pass (below, `ts_circular`).

### SH5 — undo depth (mode `undo`)

The registry value `HKCU\Software\Microsoft\Office\16.0\Excel\Options\UndoHistory` is absent on this machine: the documented default
of 100 levels applies. Through COM nothing else is observable: `Application.Undo` after a COM change fails (`0x800A03EC`) —
changes made by automation never enter the user's undo stack, so the depth, which operations clear the stack (save, sheet
insert/delete, macros) and any memory cap cannot be measured without driving the UI (keyboard input to a visible window — outside
the oracle rules). The 100 steps match the TS and the session; whether Excel caps by memory stays undocumented and unmeasured:
SH5 (the byte cap) remains a maintainer decision.

**Update (same day)**: ribbon commands through `CommandBars.ExecuteMso` DO record undo in an invisible instance, and the Standard
bar's Undo control lists the steps: depth 100 confirmed, huge operations (up to 32.5M cells, ≈ 0.8 GB of history) kept without a
cap or a warning — section "Excel as the reference for SH4/SH5".

### SH3 — cached values before the recalculation (mode `sh3`)

`sh3-fullcalc` (`fullCalcOnLoad`), `sh3-oldcalcid` (`calcId="124519"`), `sh3-current` (`calcId="191029"`): A1=1, B1 `=A1+1` cached
99, C1 `=RAND()` cached 5. With automatic calculation (Excel's default), `Value2` right after `Workbooks.Open` is already
recalculated in all three (B1 = 2; `sh3-current` too, because its RAND has no `ca`: the open-recalc rule of uo-calc A5): Excel
never exposes the cached values — the open returns after the recalculation. With `Calculation = manual` set before the open (it
needs a workbook open), all three show the file's values (99, 5) until `Calculate`. So the C4b lazy module (the file's values
first, the calculated ones when the calc module arrives) matches Excel's manual mode, not its default: the decision stays with the
maintainer (SH3).

### Typed dates with the host's date separator (added by the orchestrator; asserted, not measured)

`uo-calc` `coerce.rs` accepts `/ - space ,` between the numbers of a date (as the TS), whatever the locale, so `15.01.2025` under a
de-DE host (`HostFormat`, the .NET facade's culture) stayed text. Excel parses a typed date with the system's regional date
separator; this machine's Excel is pt-BR (separator `/`, already in the set) and changing the system locale is outside the oracle
rules, so the rule is asserted from Excel's documented behaviour, not measured. In code: `coerce::parse_date_time_parts_host` (and
`host_date_sep`: the `ValueLocale::date_sep` when it is one unit other than `/ - , :`, a space or a digit) takes it as one more
separator of the date part (the time part is parsed first, as before), `EntryContext::host_date_sep` (the entry's switch) and
`SheetRules::ts_date_entry` (off = Excel); the format the entry derives reads the separator as `/` (`15.01.2025` → the short date,
not `mmm/yy`). `parse_date_time_parts` (DATEVALUE and the text coercions of formulas) is unchanged: whether Excel's formula
coercion also takes the regional separator is the same unmeasured question. Tests: `coerce::tests` (accepted only when asked;
mixed separators refused) and `excel_m3::typed_dates_take_the_host_date_separator` (de-DE host: `15.01.2025`, `15.01.2025 12:00`,
`15.1.25`, `15/01/2025`, `15.13.2025` under both rules).

### The .NET facade's native digests (`uo-ffi/tests/parity/sheet-native.tsv`)

The Excel defaults change 62 of the 147 committed digests (25 of 49 workbooks; `cargo test -p uo-ffi --test sheet_abi`,
`CARGO_TARGET_DIR=core/target/sheet-ffi`). Classified by forcing each switch back to the TS one at a time (a temporary
`Default` hook, removed): with every switch on TS the file matches exactly; the read and save digests of 19 x1 workbooks change
by `ts_cell_positions` alone (their hostile orders: SH1/SH7); edit digests change by `ts_cell_positions` (the same 19),
`ts_recalc_per_cell` (12: the script's merge and undo/redo on workbooks with volatile formulas — x1 `0002 0003 0010 0011 0013 0014
0019 0022 0025 0026 0028` and `xls/a-cells.xls`) and `ts_clear_drops_cell` (1: x1 `0025`); `ts_find_case` and `ts_date_entry`
change nothing there. The re-bless (`UO_BLESS=1`) of the committed file was not done by this session (writing `uo-ffi` was outside
its scope and the action was refused): the file the Excel defaults produce was kept at `core/target/tmp/tsv-none.tsv` for the
orchestrator.

### Tests

`tests/excel_m3.rs` (`cargo test -p uo-xlsx --features edit --test excel_m3`), 8 tests: the 25 SH1/SH7 workbooks under the Excel
rules (every cell Excel shows with its value, nothing else, `repaired_elements > 0` exactly on the files Excel repaired, the saved
`<sheetData>` equal to Excel's rows, row attributes, refs and formulas — formula `<v>` excluded, below) and the TS rules keeping the
frozen positions; the 3 SH8 workbooks (saved rows and cells equal to Excel's; the TS rules drop A9; undo restores A9's value); SH2:
the 78 Replace runs of `sh2` and the 3,088 pairs of `sh2pairs` through `replace_all` (+ the TS rules finding `İstanbul` with `i̇`);
the counters (Excel rules: +1 per operation over 9 session operations; TS rules: +1, +10, +10, +1, +9, +10, +10, +10, +10, one per
written cell); one calculation per operation equal to the TS when nothing is volatile (values bit for bit and the saved bytes); the
30 x1 workbooks under the Excel rules (no file order left, store invariants, save → reopen without repairs and with the same
cells). Unit tests in `session/excel.rs` (table sorted and canonical, measured letters). Noticed while comparing, not in these
questions: the save writes no `<v>` for a formula whose result stayed at the engine's initial 0 (C5b-2's open-recalc side), where
Excel writes `<v>0</v>` (Excel recomputes such a cell on open, so it is harmless; the test compares formula values through the
engine instead).

Every TS-parity replay now opens with `SheetRules::ts_strict()`: `cf_parity`, `grid_parity`, `paint_parity` (2 opens),
`read_parity`, `save_parity`, `viewport_parity`, the session replays through `tests/support/edit_run.rs` (`edit_parity`,
`edit_x1`), and the TS-rule tests of `read_hostile`/`save_hostile` (their `book_of` helpers). The hostile, memory and robustness
tests (`edit_hostile` with its 4,200 random steps, `no_panic`, every `*_memory`, the rest of `*_hostile`) run the default — Excel's
rules — and pass.

Results (2026-11-24, debug, this worktree): `cargo test -p uo-xlsx --features edit,view,xls,facet` **155 passed, 0 failed** (29
binaries; `excel_m3` 9, the `session::excel` unit tests 2); the replays unchanged under `ts_strict` (`sheet-edit` 16,009/16,064 + 55
declared C5b-5, `sheet-x1` edit steps 216/216, saves 27 equal + 3 SH1-deferred, read facets 440 equal); `cargo test -p uo-calc`
**112 passed, 1 ignored** (+ `coerce::tests`). `clippy -D warnings` native `--all-targets --all-features` and wasm32 `--no-deps
--lib --all-features` clean on `uo-xlsx` and `uo-calc`; `grep-bans.sh` and `float-casts.sh` (`CRATES=uo-xlsx`) clean; rustfmt on the
new files and on the edited regions only (`lib.rs`'s module order and `tests/save_parity/edits.rs` keep their earlier, unformatted
state). `cargo test -p uo-ffi --test sheet_abi` (`core/target/sheet-ffi`): 18 passed, 1 ignored (release only), 1 failed — the
digest file above, until it is re-blessed (the C# facade's `FacadeTests` read the same file). `uo-wasm` was not rebuilt.

### Performance of one calculation per operation (native, i5-14600KF, release, `examples/edit_bench.rs`, `UO_EDITS=10`; `UO_TS_RULES=1` = the TS rules)

| calc-heavy-20000 | TS rules (a calculation per cell) | Excel rules (one per operation) |
|---|---|---|
| Fill Down B1:B21 (20,000 dependents) / undo / redo | 7,311 / 8,884 / 9,084 ms | **278 / 235 / 259 ms** (26×; the frozen TS: 25,180 ms) |
| Fill Down AA1:AA1000 (isolated) / undo | 54.5 / 48.9 ms | **3.0 / 2.7 ms** |
| paste 30×30 / undo | 22.9 / 7.3 ms | **4.1 / 1.6 ms** |
| Replace All, no hit (every cell scanned) | 240 ms | **120 ms** (the case table instead of the root lower case) |

C5b open item 1 (multi-cell writes per cell) is closed by the Excel default; open item 2 (Replace All at 0.70× the TS on
calc-heavy) moves to about 0.19× (120 vs the TS's 620 ms of the C5b table).

### Process metrics

| Stage | Agent | Wall time | Notes |
|---|---|---|---|
| Excel oracle + Excel rules (measure, implement, tests, record) | Opus 5.5 | ≈ 52 min wall (19:03-19:55, `date`) | Excel runs: `files` ×3 (the second and third added the cases the first results asked for: the column check after a dropped cell, rows 5/3/6, merged rows' attributes), `sh3`, `sh2`, `sh2pairs` (7 s), `multi` ×3 (a PowerShell enum error on `CutCopyMode`, then the clipboard step replaced), `undo` ×2; no Excel window or prompt. Rework: (1) the first test run with the Excel default failed 9 parity binaries as expected → `ts_strict` threaded into them; (2) `edit_parity` still differed on 10 facets: `add_sheet`/`new_workbook` reopened the book with the default rules → they take the session's; (3) the saved-XML comparison of SH1 found the formula `<v>0</v>` difference (not in scope, recorded); (4) clippy: `read_sheet` 8 arguments (allowed, as three other readers), two disallowed methods in the test's JSON reader; (5) a Bash heredoc halved backslashes in a test line (fixed through Python with `chr(92)`, the memory note); (6) the orchestrator's two additions (host date separator; the facade digests, classified with a temporary hook) |

### Second pass (2026-11-24, Opus 5.5): wildcards, circular references, the element harness

Three follow-ups of the first pass, same oracle rules (Excel 365 pt-BR 16.0 build 20625 through COM, invisible, under
`word-lock` with the default `TMP`, no clipboard, no screen, `Quit` at the end). New modes of `tools/excel-m3.ps1`: `wild`
(Find/Replace wildcards over the texts of `wild.json`, plus typed cells), `wildx` (escaped wildcards after a star), `cycles`
(circular references); `js/gen-excel-m3.mjs` writes `wild.json` and the four empty books `in/cy-*.xlsx` (iteration 1, 5, 100
sweeps and off) and collects `results/{wild,wildx,cycles}.jsonl`. Runs: `cycles` ×3 (an alias clash: `R` is
`Invoke-History`; then the lag and iteration-off scenarios added), `wild` ×3 (an alias clash: `Diff` is `Compare-Object`; then
backtracking cases added), `wildx` ×1; each under a minute, no window or prompt.

#### Wildcards (`ts_find_wildcards`; modes `wild`, `wildx`)

`wild`: 35 texts written as text in A1:A35, 56 queries, `Range.Replace(q, "{}")` part and whole, match case off and on (224
runs), `Range.Find` + `FindNext` from the last cell (112 runs), 9 replacements containing wildcard characters; then ten typed
cells (a number, a date, formulas, a percent, a boolean, a text) searched by `Find` in formulas and in values (116 runs) and
changed by `Replace` (18 runs). `wildx`: 17 texts × 15 patterns with `~*`/`~?`/`~~` after a star (30 runs). Findings:

| Question | Excel |
|---|---|
| `*` | any run of units, empty included; `a**c` = `a*c` |
| `?` | **one UTF-16 unit**: `x?y` does not find `x𐐀y`, `x??y` does; Replace of `x?` in `x𐐀y` leaves the low surrogate alone (`{}\uDC00y`); a lone surrogate is one unit; `e?` finds `e` + U+0301 |
| `~` | the next unit is literal whatever it is (`~*`, `~?`, `~~`, and `~a` = `a`, `a~b` = `ab`); a trailing `~` is dropped (`a~` = `a`, `*~` = `*`); a lone `~` is empty: Replace finds nothing (`Range.Find` returns the After cell; Find gives the active cell since 2026-12, `sheet/find`) |
| part-of-cell matches | the leftmost start, then the **shortest** match (lazy stars: `a*c` in `abcabc` → `{}{}`, `(*)` in `a(b)c(d)e` → `a{}c{}e`, `*a` in `banana` → `{}{}{}`, `*?` in `abc` → `{}{}{}`), with backtracking (`a*bc` finds `abxbc`, `*ab` finds `aab`) — **except a pattern ending in `*`, which runs to the end** (`a*` in `banana` → `b{}`, `?*` and `*b*` → the whole text); never an empty match |
| whole cell | the whole text matches the pattern |
| match case | off: the SH2 table applies to the literal units (`ABC` finds `AbC`, `X?Y` finds `xéy`); on: exact units |
| replacement text | literal: `*`, `?`, `~` are inserted as typed |
| Find in formulas | the formula bar: the local formula (`=SOMA(A1;A3)`, not `SUM`), a date as `15/01/2025` (not the serial), a percent as `50%`, `VERDADEIRO`, a number as `1234,5` (`1234.5` finds nothing) — what `bar_text` gives |
| Find in values | the displayed text (Excel's run also showed `#########` for a too narrow boolean: a column-width effect the session's `format_cell_text`, wide column, does not reproduce — declared) |
| Replace | always on the formula bar text, then entered again: `/2025` → `/2026` gives the date 15/01/2026, `2` → `9` turns `15/01/2025` into the date 15/01/9095 and `=A1*2` into `=A1*9`; a replacement that makes an invalid formula leaves the cell alone (`A?` → `B1` in `=SOMA(A1;A3)`) — the session refuses that entry too |

Rule in code: `src/session/glob.rs` (`Glob`: the pattern as fixed-length pieces between stars; each piece placed at its first
fit after the previous one — the first fits give the shortest end, and when the rest does not fit after the first start it
fits after no later one, so no backtracking search: `O(text × pattern)`, a test runs a 200-star pattern over 20,000 units),
used by `find`, `replace` and `replace_all` through `Search` in `session/ops.rs` (built once per operation: the case folding of
SH2 with match case off, identity with it on; the TS rules keep the literal comparison). Matching runs on folded units and
Replace copies the original units around the matches (the folding keeps lengths).

#### Circular references (`ts_circular`; mode `cycles`)

Eight scenarios (iteration with 1, 5 and 100 sweeps and off; counters, a two-cell cycle, a converging cycle, a volatile cycle,
dependents before and after a member, frozen dependents, a cycle broken and re-made) × (formulas entered one by one, a value
written elsewhere, F9, `Worksheet.Calculate`, `Range.Calculate` of an unrelated cell and of a member, Ctrl+Alt+F9,
`CalculateFullRebuild`, a formula and a Clear Contents elsewhere, switching the iteration). Findings and the rule in code:
`uo-calc.md` "A3 — circular references under Excel's rules". In short: with iteration on every calculation recalculates every
cycle (an edit anywhere, F9, the calculation of an unrelated range, the full ones alike), the sweeps include the cycle's
dependents in sheet order and stop after the first sweep under the change limit; with iteration off the cycle and what reads it
stay uncalculated (a formula entered there shows 0). uo-xlsx threads it: `build_engine` sets `EngineOptions::excel_circular =
!rules.ts_circular` (so the wasm viewer's open-recalc and the FFI follow the book's rules too).

#### The element harness (`uo-wasm/tests/sheet_edit_element.mjs`)

The editor module's open takes the rules (`uo_sheet_edit_open(…, seed, rules)`, `rules` 1 = `ts_strict`); the JS binding passes
`open(bytes, { rules: 'ts-strict' })`, `js/sheet-editor-engine.ts` takes `rules` in `LoadSheetEditorOptions` (each load call with
it replaces it; default `'excel'`), and the element passes `configureEditor(source)` through unchanged (the ambient type in
`sheet/packages/sheet/src/sheet-engine.d.ts` gains the optional field). Only the harness sets it: the comparison runs with
`configureEditor({ wasm, rules: 'ts-strict' })` — **10 scripts, 98 steps, 491/491 facets equal, 0 fall-backs** (as C5b). A last run under Excel's rules (no TS) opens `in/cy-iter1.xlsx` in
the Rust element and checks what Excel answered: wildcard Replace All (lazy star, escaped star, trailing star, `?` per unit,
a lone `~`), the case table (`i̇`, `ISTANBUL` vs `İstanbul`), a circular `=B1+1` moving by one on an edit elsewhere, on
Recalculate and on a 10-cell paste (one calculation) — **12/12 as Excel**. Build: `cargo build -p uo-wasm --no-default-features --features
sheet,sheet-edit,count --target wasm32-unknown-unknown --profile wasm` (6,718,152 B with `count`). `tests/sheet_edit.test.mjs`: 5 of 7
pass; "the viewport shows the edit" (the frame after typing into A1 of `showcase.xlsx` lacks the text) and, as its consequence, the
M4 finalizer count (that test's editor is never freed) fail **on HEAD 3c00b821 as well** (built from `git archive HEAD` and run with
the same test file): not this pass's, left for the C4b/C5b owners.

#### Tests

`tests/excel_m3.rs` (16 tests, `cargo test -p uo-xlsx --features edit --test excel_m3`): the 9 of the first pass (the
multi-cell values test now replaces `~*2` under Excel's wildcards — the literal `*2` it meant) and
`wildcards_replace_as_excel` (224 `wild` + 30 `wildx` Replace All runs, cell for cell), `wildcards_find_as_excel` (112 runs: every
match from the last cell to the wrap), `wildcards_replacement_text_is_literal` (9), `wildcards_on_numbers_dates_and_formulas`
(the formula-bar texts, 116 Find runs in formulas and values, 18 Replace runs: formulas, values and texts afterwards),
`wildcards_ts_rules_match_literally`, `cycles_recalculate_on_every_calculation_as_excel` (103 steps bit for bit),
`cycles_ts_rules_recalculate_only_what_changed`. Unit tests `session::glob::tests` (3). Every TS-parity replay opens with
`ts_strict()` (now including `ts_find_wildcards` and `ts_circular`) and stays green. Results (2026-11-24, debug, this worktree): `cargo test -p uo-xlsx --features edit,view,xls,facet`
**165 passed, 0 failed, 2 ignored** (29 binaries; `excel_m3` 16, `session::glob` 3); `cargo test -p uo-calc` **112 passed, 1
ignored** (+ `a3_robust` re-run after its change: 7/7). `clippy -D warnings --no-deps`: native `--all-targets --all-features` on
`uo-calc` and `uo-xlsx`, wasm32 `--lib --all-features` on both, `uo-wasm` (`sheet,sheet-edit,count`) wasm32 and native `--lib`;
`grep-bans.sh`, `float-casts.sh` (`CRATES="uo-xlsx uo-calc uo-wasm"`) and `gen-excel-m3.mjs --check` clean; rustfmt on the new and
edited files. Not run: `uo-ffi` (`sheet_abi`'s digests already wait for the re-bless of the first pass; the wildcard and cycle
rules only change books with `*`/`?`/`~` in a Replace script or with cycles).

#### Process metrics

| Stage | Agent | Wall time | Notes |
|---|---|---|---|
| Second pass: wildcards, cycles, element harness (measure, implement, tests, record) | Opus 5.5 | ≈ 46 min wall (20:19-21:05, `date`) | Excel runs as above (two PowerShell alias clashes, one rerun each; two runs to add cases the first results asked for). Rework: (1) the iteration-off freeze did not apply to session-entered formulas: they carry the `ARRAY` flag (dynamic), which a first version excluded; (2) a test summary filtered the new texts and suggested a wrong `*~*` reading — the `wildx` run settled it (Excel is consistent); (3) the multi-cell test's literal `*2` became a wildcard under the new default; (4) Bash heredocs halved backslashes in two edit scripts (scripts written with the file tool instead) |

## Excel as the reference for SH4/SH5 (2026-11-24, Opus 5.5)

The maintainer, before any optimization of the SH4 misses: "vamos comparar com o excel antes de investir em melhorar". Measured
only (no product code changed): Excel 365 pt-BR 16.0 build 20625, 64-bit (`C:\Program Files\Microsoft Office\Root\Office16`),
on the machine of every other record (i5-14600KF, 20 logical CPUs, 64 GB), through COM: invisible, alerts/events off, macros
disabled, nothing brought forward, no clipboard (copies only with a `Destination`), no screen capture, `Quit` at the end, every
run under `tools/parallel/word-lock.mjs` with the default `TMP`. Excel's `MultiThreadedCalculation` was automatic with 20
threads; the "1 thread" columns set `Enabled = false` (Rust calculates on one thread) and the script restores the setting.

Files: `tools/excel-perf.ps1` (modes `calc`, `edit`, `view`, `undo`; header = the command line), `examples/recalc_bench.rs` (the
Rust side of `calc`: `Session::open` + `Session::recalculate`, the engine's full recalc, on the same files), results in
`tests/oracle/excel-perf/` (`calc.jsonl`, `edit.jsonl`, `view.jsonl`, `undo.jsonl`, `rust-recalc.txt`, `rust-edit.txt`).
Workbooks: the `gen-workbook.mjs` `CALC_CLASSES` files (`core/target/sheet-cap/bench/*.xlsx`), `sheet/samples/giant-{1m,200k}.xlsx`;
the A3/A4d classes that exist only in memory (`text-50k` of `benches/a3.rs` = `text-50k-ops` here, `text-fn-50k`, `regex-5k`)
are built cell for cell through COM. Times: `[Diagnostics.Stopwatch]` around the COM call, 1 warm-up + 7 runs (5 for the edit
operations), p50 (p95 where it matters); each Excel time includes one COM round trip, 0.5–0.8 ms p50 (`comCallMs`), so Excel
numbers under ≈ 2 ms are COM-bound. Rust: native release, same day, `CARGO_TARGET_DIR=core/target/sheet-excel3`; TS = the
records (frozen `ts-ref-092`, Node 24).

```
node tools/parallel/word-lock.mjs -- powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File core/crates/uo-xlsx/tools/excel-perf.ps1 -Mode calc|edit|view|undo -Out <scratch>
cargo run -p uo-xlsx --features edit --release --example recalc_bench -- core/target/sheet-cap/bench/<class>.xlsx …
cargo run -p uo-xlsx --features edit --release --example edit_bench -- sheet/samples/giant-1m.xlsx sheet/samples/giant-200k.xlsx core/target/sheet-cap/bench/calc-heavy-20000.xlsx
cargo bench -p uo-calc --bench a4d
```

### SH4 — full recalculation (ms, p50; `Application.CalculateFull` × `Session::recalculate` / the engine benches)

| Workload | Excel 20 thr | Excel 1 thr | TS | Rust native | Rust / Excel 1 thr | Rust / Excel 20 thr |
|---|---|---|---|---|---|---|
| chain-100k (file) | 4.04 | 3.95 | 72.7 | 21.3 (session; engine 17.5) | **5.4** | 5.3 |
| sum-ranges-100k (file) | 5.53 | 37.7 | 199 | 40.7 | 1.08 | 7.4 |
| lookup-10k×10k (file) | 45.0 (p95 134) | 12.3 | 93.7 | 3.89 | **0.32** | 0.09 |
| volatile-10k (file) | 2.76 | 2.36 | 18.4 | 4.33 | 1.8 | 1.6 |
| calc-heavy-20000 (file) | 89.8 | 98.2 (min 53) | 677 | 316 | **3.2** | 3.5 |
| shared-1m (file) | 17.5 | 35.6 | 1,390 | 202 (session; engine 167) | **5.7** | 11.5 |
| **text-ts-50k** = `text-50k.xlsx` (UPPER, LEN&"x", SUBSTITUTE, TEXT, LEFT&RIGHT) | 12.8 | 21.3 | 72.8 | 40.5 (engine, a4d); 45.1 (session) | **1.9** | 3.2 |
| **text-50k-ops** (`A{i}&"x"&i`, A3) | 10.5 | 14.4 | 61.6 | 38.8–40.1 (A3 record) | **2.7** | 3.7 |
| **text-fn-50k** (A4d) | 12.6 | 22.8 | 66.7 | 38.6 | **1.7** | 3.1 |
| **regex-5k** (A4d; REGEX* exist in this Excel build) | 11.6 | 17.3 | 6.93 | 7.15 | **0.41** | 0.62 |
| cycles-iterate (file) | 1.9 | 1.6 | 42.0 | 1.06 | — | — |
| dynamic-1k (file) | — | — | 9.8 | 0.19 | — | — |

Not comparable: `cycles-iterate` shows `#VALOR!` in every cell in Excel (also with `Iteration` on, 100/0.001; not investigated:
the timing is of an error sheet); `dynamic-1k` is refused by Excel's strict open (its spill formulas sit in `<c r="E1">` inside
`<row r="2">` etc. — the SH1 repair case: Excel would drop them). Excel's open of the files (load + its recalc, no cached values):
chain 415, sum-ranges 594, text-50k 359, calc-heavy 371, shared-1m 1,809 ms.

### SH4 — editor operations (ms, p50; Excel default threads unless said)

| Workload | Excel | TS | Rust native | Rust / Excel |
|---|---|---|---|---|
| open giant-1m / giant-200k / calc-heavy (Excel: `Workbooks.Open` read-only, load + recalc; Rust: session open = read, fit, open-recalc) | 422 / 163 / 378 | 2,491 / 400 / 2,602 | 195 / 56.7 / 452 | 0.46 / 0.35 / 1.19 |
| entry at the head of the 20k chain (calc-heavy), with recalc | 86.2 (p95 98); 1 thr 28.3 (p95 32) | 2,232 | 9.5 (p95 13.7) | **0.34** of 1 thr |
| entry, isolated cell / a formula (giant-1m) | 0.47 / 0.62 (= one COM call) | 0.043 | 0.003 / 0.006 | below COM resolution |
| paste 100×100 giant-1m / giant-200k (Excel: `Range.Copy(Destination)`, records NO undo) | 85.7 / 62.0 | 378 / — | 37.7 / 36.8 (with undo) | 0.44 / 0.59 |
| paste 30×30 calc-heavy | 88.8 | 3,624 | 4.2 | 0.05 |
| Fill Down 10,000 giant-1m: ribbon (`ExecuteMso FillDown`, records undo) / its undo / `Range.FillDown` (COM, no undo) | 20.3 / 16.6 / 2.5 | 377 / 403 | 29.8 / 20.1 | **1.47** / 1.21 (ribbon) |
| Fill Down 10,000 giant-200k (same three) | 19.4 / 18.6 / 1.9 | 1,229 | 25.1 / 13.8 | 1.30 / 0.74 |
| Fill Down B1:B21 calc-heavy (dependents): ribbon / undo / COM; 1 thr: ribbon / undo / COM | 114 / 75 / 56; 89 / 45 / 61 | 25,180 / 23,403 | 268 / 257 | **3.0** / 5.7 (1 thr ribbon / undo) |
| Fill Down AA1:AA1000 calc-heavy (isolated): ribbon / undo / COM | 55.5 / 51.8 / 2.0 (the ribbon path costs ≈ 50 ms by itself here) | 3,068 | 3.2 / 2.8 | 1.6 (COM) |
| **Replace All, no hit** (`Cells.Replace`), giant-1m / **giant-200k** / **calc-heavy** | 507 / 109 / 108 (`Cells.Find` no hit: 492 / 107 / 107) | 2,397 / 214 / 620 | 705 / 139 / 117 | **1.39 / 1.28 / 1.08** |
| save giant-1m / giant-200k / calc-heavy (Excel `SaveCopyAs`) | 446 / 150 / 155 | 1,081 / — / — | 147 / 45 / 78 | 0.33 / 0.30 / 0.50 |

### SH4 — the frame (giant-200k 1080p: emission 1.065 ms vs 1 ms, 81 KB allocated vs 64 KiB, message 51 KB vs 48 KiB)

Excel's paint is not measurable without a visible window (oracle rules: no visible window, no screen capture). What was measured
(`view`): the invisible instance's window is 1,904 × 927 pt (visible range `A1:AN61`, 2,440 cells); setting `Window.ScrollRow`
costs **15.3 ms p50 (p95 57) on giant-200k and 12.2 ms on giant-1m with `ScreenUpdating` on**, 0.25–0.43 ms with it off — so
Excel does lay out and draw the window on each scroll even when it is invisible, ≈ 12–15 ms per scrolled frame, a whole-pipeline
number (layout + formatting + GDI drawing into the hidden window) where the Rust 1.065 ms is the display-list emission only (the
canvas raster is the browser's). `Range.Text` per cell over a 54 × 30 block was 1.76 s vs 1.85 s for a trivial property over the
same cells (COM round trips, ≈ 1 ms per call): Excel's per-cell formatting cost drowns in COM and is NOT measured. Allocation
and message size have no Excel counterpart.

### SH4 — recommendations per miss

| Miss (budget against the TS) | Excel says | Recommendation |
|---|---|---|
| text-result formula write path, 0.54–0.65× TS (budget 0.5×) | Excel 1 thread is **1.7–2.7× faster** than Rust (≈ 0.3–0.45 µs per text formula vs Rust ≈ 0.75 µs); 20 threads 3.1–3.7× | **Excel clearly faster → target = Excel 1 thread × 1.0** (text-ts-50k ≤ 21 ms, text-fn-50k ≤ 23 ms, text-50k-ops ≤ 15 ms ≈ 0.5× of today's Rust; stricter than the TS budget). Same gap without text: chain-100k 5.4×, shared-1m 5.7×, calc-heavy 3.2× — the evaluator itself (A3: ≈ 100 ns per `A1+1`) is the larger lever: the stage-5 "flat instruction lists for hash-consed trees" item, then the string path. |
| regex functions 1.0× TS (budget ≤ 1.0×) | Rust **0.41×** Excel 1 thread (0.62× of 20 threads) | **Rust ≤ Excel → accept** (no regex work). |
| Replace All 0.70–0.71× TS (giant-200k, calc-heavy; budget 0.5×) | calc-heavy: Rust 117 vs Excel 108 (1.08×; Excel rules already took it from 443 to 117 = 0.19× TS); giant-200k 1.28×; giant-1m 1.39× | **calc-heavy: accept** (≈ Excel). **giant sheets: Excel moderately faster → target = Excel × 1.0** (giant-200k ≤ 110 ms, giant-1m ≤ 510 ms), low priority (both under a second, one shot per command). |
| giant-200k frame: emission 1.065 ms (≤ 1 ms), 81 KB/frame (≤ 64 KiB), 51 KB message (≤ 48 KiB) | Excel's comparable cost is not measurable; its scroll-with-redraw of an invisible window is 12–15 ms per frame | **Accept as far as Excel can tell** (Rust's emission is 7% of a 60 fps frame); the allocation is memory churn (open item 1 of C4b: `format_value_parts` into caller buffers), not a speed gap with Excel — the maintainer's call whether the internal budgets stay. |

Elsewhere the comparison favours Rust: chain-head entry (0.34× Excel 1 thread: the reverse index; Excel 20 threads is 3× slower
than its own 1 thread here), lookups (0.32×), regex, open of the giant books (0.35–0.46×), paste (0.05–0.59×, and Excel's
COM copy records no undo), save (0.30–0.50×). Excel wins on full recalc of simple formulas (above) and Fill Down (1.3–1.5×
ribbon on 10,000 cells; 3× with 20,000 dependents, where Excel's recalc of the dependents is the difference). Multi-threading
helps Excel only on independent formulas (sum-ranges 6.8×, shared-1m 2×) and hurts chains and lookups (lookup 3.7× slower with
20 threads, chain-head entry 3×).

### SH5 — Excel's undo on huge operations (mode `undo`)

Measurable path found: **ribbon commands run through `Application.CommandBars.ExecuteMso` ("FillDown", "ClearAll",
"SortAscendingExcel", "Undo") enter the undo stack in an invisible instance**, and the Standard bar's Undo control (id 128, type 6
= split dropdown: `CommandBars("Standard").FindControl(, 128)`) lists the steps (`ListCount`, `List(i)`: "Preencher", "Limpar",
"Classificar"); `GetEnabledMso("Undo")` says whether one is available. Observed:

- **Depth**: registry `UndoHistory` absent; 130 ribbon fills → the list holds **100**, and exactly 100 undos are available.
- **What enters / clears**: every COM write — `Range.Value2`, `Range.Formula`, `Range.Copy(Destination)`, `Range.Replace` — **empties
  the whole stack** (not only "does not enter it"); `Calculate`, reads and `Select` leave it. So the undo of Replace All and of a
  paste cannot be observed through COM (Replace has no ribbon command without its dialog; the clipboard paste is forbidden).
- **Huge single operations are recorded and kept, the older steps too** (5 small steps before each): Fill Down 1M cells 111 ms
  (undo 62), 4M 267 ms (undo 198), 16M 847–882 ms (undo 708–724), 32.5M (`A1:AE1048576`) 1,597 ms (undo 1,334); Clear All 1M
  50 ms (undo 63), 16M 450 ms (undo 711); Sort ascending 1M random numbers 1,122 ms (undo 139). No message, no step dropped, every
  undo restored the cells.
- **Memory**: the undo of Clear All keeps ≈ **12–13 B per cleared number cell** (16M cells: +199 MB private bytes, −187 MB after the
  undo). Accumulation: 64M constant cells, then 8 × Clear All of 8M cells → +97 MB per step, **≈ 780 MB of history over 11 steps,
  none dropped**; undoing all 11 took 5.1 s. No memory cap was reached (the machine has 64 GB; nothing larger was tried).
  The Rust history costs ≈ 125–135 B per cell (C5b: paste 100×100 → 1.2 MiB, Fill Down 10,000 → +1.3 MiB), ≈ 10× Excel's.
- **The large-operation alert**: Excel's "Alert the user when a potentially time-consuming operation occurs" (Advanced options;
  `Application.EnableLargeOperationAlert`, threshold `Application.LargeOperationCellThousandCount` = **33,554** thousand cells, the
  default) is a **visible modal dialog even in an invisible instance with `DisplayAlerts = false`**: a ribbon Fill Down of
  `A1:AF1048576` (33,554,432 cells) raised it on the user's screen during this pass; the maintainer answered OK with "don't show
  again", so the option is now off on this machine (registry `HKCU\…\Excel\Options\AlertForLargeOperations = 0`, the COM property
  `false`; recorded, not changed back — the maintainer's setting). That run's 11.5 s included the wait and was discarded; the
  script now refuses any operation at or over the threshold (`fill-31m` replaces it). It is a **before-the-operation "this may take
  a long time, continue?" prompt (OK/Cancel), not a "cannot undo" warning**; no "Excel cannot undo this action / continue without
  undo" prompt appeared in any operation measured.
- **Not measured**: Excel's behaviour at memory exhaustion (whether it then offers "continue without undo"), which operations clear
  the stack through the UI (save, sheet insert/delete: their COM calls clear it anyway), the undo of Replace All and Paste.

**Recommendations (SH5)**: keep 100 steps (= Excel). Excel has no observable byte cap (≈ 0.8 GB kept) — on native, raise the cap
(e.g. 1 GiB) or drop it; on wasm keep a cap (the browser's memory, the iOS budget) but make it count for more: the cheapest lever is
the entry size (≈ 130 B per cell vs Excel's ≈ 12 B: lanes instead of per-cell records), which at 64 MiB would hold ≈ 5M cells
instead of ≈ 0.5M. Keep "the last entry stays even when alone over the cap" (Excel kept a 32.5M-cell step). No Excel precedent for
a "cannot undo" warning when the cap drops old steps; if the product wants Excel's only large-operation UI, it is an optional
confirmation before operations touching ≥ 33,554,000 cells (a host setting, off when the user ticks "don't show again").

### Memory-worthy facts (for the orchestrator)

- Excel's large-operation alert is a visible dialog despite `Visible = false` and `DisplayAlerts = false` (threshold 33,554K cells);
  this machine now has it off (`AlertForLargeOperations = 0`, the maintainer's choice). Keep COM operations under the threshold.
- `ExecuteMso` ribbon commands record undo in an invisible Excel; the Standard bar control 128 lists the steps; COM writes clear the
  whole stack.
- PowerShell: `if (…) { @(@(a, b)) } else { … }` as an expression unrolls a one-element array of arrays — assign inside the branches.

### Process metrics

| Stage | Agent | Wall time | Notes |
|---|---|---|---|
| Excel as the reference for SH4/SH5 (measure, record; no product code) | Opus 5.5 | ≈ 25 min wall (21:36-22:01, `date`) | Excel runs: two probes of the undo path, `undo` ×4 (the first with the 33.5M-cell fill that raised the visible alert; then the accumulation, then two re-runs below the threshold — one refused by a too-strict guard), `calc` ×2 (cycles re-run with iteration), `edit` ×3 (two PowerShell array-unrolling failures on the giant books' Fill Down), `view` ×1; Rust: one release build (1 min 9 s), `recalc_bench`, `edit_bench`, `cargo bench a4d`. Rework: (1) the visible alert (see SH5) — guard added, run discarded and re-measured; (2) the PowerShell unrolling; (3) a Bash heredoc halved backslashes in a patch script (rewritten with the file tool) |

---

## SH3/SH6 — as built (2026-11-24, Opus 5.5)

The two Sheet items of T16 the maintainer decided, in the browser path `<universal-sheet engine="rust">`:

- **SH3** (verbatim): "when the plan needs a recalc, the first frame the user sees must show recalculated values (honour the
  workbook's `calcPr calcMode="manual"`: then show stored values, as Excel) … No intermediate frame with stale values in automatic
  mode; the no-recalc path must not get slower." Options to measure: (a) the lazy calc module without painting until it recalculated,
  (b) the calc back in `uo-sheet.wasm`, (c) a hybrid.
- **SH6** (verbatim): "`.xls` in a separate lazily loaded `uo-xls.wasm`" — converts/opens `.xls` with `uo_xlsx`, loaded only when a
  `.xls` is opened under `engine="rust"`, the TS fallback on any error.

### Code map

| Piece | Where |
|---|---|
| The exact plan in the viewer: every sheet loaded before the plan (C4b computed it on the active sheet only: a volatile or uncached formula on another sheet was missed), plus `calc` = the plan is not `none` and a formula exists (a full plan over a workbook without formulas calculates nothing: giant-1m/200k, data exports without `calcPr`) | `uo-wasm/src/sheet.rs` (`uo_sheet_recalc_plan` → `mode u8, calc u8`; `has_formula_cells`), `js/sheet.mjs` (`needsCalc`) |
| The calc viewer skips the engine for a workbook without formulas (its open equals the viewer's: giant-1m 281 → 241 ms in Node) | `uo-wasm/src/sheet.rs` (`open_recalc`, feature `sheet-calc`) |
| The editor module is a calc module: `sheet-edit` implies `sheet-calc`, so `uo-sheet-editor.wasm`'s viewer exports open with the open-recalc | `uo-wasm/Cargo.toml` |
| Loader: compiled modules and instances cached by URL and shared with the editor loader (one download and one instance for the calc viewer and the editing session), streaming compile when the server says `application/wasm` | `uo-wasm/js/sheet-engine.ts` (`compileSheetWasm`, `instantiateSheetWasm`), `js/sheet-editor-engine.ts` |
| The probe (`probeRecalc`): before any module, the zip's central directory, `xl/workbook.xml` (`<calcPr>`, `<fileVersion appName>`) and the first 256 KiB of each worksheet (a `<f>`) through `DecompressionStream('deflate-raw')` | `uo-wasm/js/sheet-engine.ts` |
| The routing (`openSheetWorkbook`, `SheetRoute`): `probe` (default), `viewer-first`, `prefetch`, `calc-only` — the measured options | `uo-wasm/js/sheet-engine.ts` |
| `.xls`: `uo-xls.wasm` (feature `sheet-xls` = `uo-xlsx/xls` + `uo-opc`, nothing of the viewer), `uo_xls_convert` → the `.xlsx` bytes (the C2 parts, stored); JS `bindSheetXls` (heap reserve, `lastGrew`), `convertXls` (compiled once, a fresh instance per conversion, trap retry) | `uo-wasm/src/sheet_xls.rs`, `js/sheet.mjs`, `js/sheet-engine.ts` |
| Component: `.xls` converted once and the `.xlsx` given to the viewer and the editor; the book is set only when it can paint a correct frame (until then, or on any error, the TS engine paints); the editor module after the viewer's first frame (it no longer competes with the viewer's download); the default modules `uo-sheet.wasm`, `uo-sheet-editor.wasm` (the calc module), `uo-xls.wasm` | `sheet/packages/sheet/src/{rust-engine.ts, universal-sheet.ts, sheet-engine.d.ts}` |
| Packaging: `shipSheetWasm` ships `chunks/uo-sheet.wasm`, `uo-sheet-editor.wasm`, `uo-xls.wasm` next to the Sheet engine chunk (content checks, notices under `licenses/uo-sheet-wasm/`); notices artifacts `wasm-sheet-editor` and `wasm-xls` replace `wasm-sheet-calc` (never shipped) | `tools/build-pkg.mjs`, `core/tools/licenses/gen-notices.mjs`, `core/licenses/` |
| Harnesses | `uo-xlsx/js/bench-sh3.mjs` (the options in a browser over a throttled link), `js/browser-pixels.mjs --route`, `js/capture-viewport.mjs --xls` + `tests/viewport_parity.rs` `ci_viewport_xls`, `js/compare-drawings.mjs` (`.xls` keys through `uo-xls.wasm`), `uo-wasm/tests/{sheet_route,sheet_xls}.test.mjs` |

### SH3 — the options measured

`js/bench-sh3.mjs`: one page per run in a fresh browser context (no HTTP cache), the engine's JS served as is, the `.wasm` served
**gzip -9** over a throttled link (one shared link: parallel downloads split the bandwidth; one round trip before the first byte: 20 ms
at 50 Mbit/s, 40 ms at 10 Mbit/s) or unthrottled (`local`); the clock starts when the workbook's bytes are in memory and stops when
the first `SheetBook.paint` of a CORRECT frame returned (`openSheetWorkbook` + activation + measurement + emission + painting on a
1000 x 700 canvas). Bytes = the `.wasm` bytes downloaded (gzip), a speculative download included. Medians of 3 (local) and 2
(throttled). Headless Chromium 1248 (`UO_PX_EXE`) and WebKit 2311 (Playwright) on the i5-14600KF.

| Option | Route (`SheetRoute`) | Modules |
|---|---|---|
| a | `viewer-first`: open in the viewer, the exact plan, then the calc module | `uo-sheet.wasm`, then `uo-sheet-calc.wasm` (1.92 MiB gzip) |
| a-prefetch | `prefetch`: a, with the calc module downloaded from the start | both, always |
| b | `calc-only`: the calc in the only module | `uo-sheet-calc.wasm` for every workbook |
| c | `probe`: the probe picks the module before any download (the viewer's plan behind it) | one of the two |
| c-editor | c with `uo-sheet-editor.wasm` (2.19 MiB gzip) as the calc module | one of the two |

Cells: first correct frame in ms (wasm MiB downloaded); **bold** = the best of the row. "needs calc" = the viewer's exact plan.

**Chromium** (the first row of a run is cold: giant-1m local `a` 448 ms here, 268 ms in the quiet rerun below)

| Workbook | Link | needs calc | a | a-prefetch | b | c | c-editor |
|---|---|---|---|---|---|---|---|
| giant-1m.xlsx | local | no | 448 (1.33) | 315 (3.28) | 303 (1.95) | **269** (1.33) | 270 (1.33) |
| giant-200k.xlsx | local | no | 125 (1.33) | 149 (3.28) | 128 (1.95) | **118** (1.33) | 119 (1.33) |
| calc-heavy-20000.xlsx | local | yes | 656 (3.28) | 640 (3.28) | 586 (1.95) | 551 (3.28) | **550** (3.56) |
| shared-1m.xlsx | local | yes | 3532 (3.28) | 2645 (3.28) | 1757 (1.95) | **1616** (3.28) | 1725 (3.56) |
| dynamic-1k.xlsx | local | yes | 84 (3.28) | 81 (3.28) | **58** (1.95) | 64 (3.28) | 68 (3.56) |
| calc-heavy-60000.xls | local | yes | 988 (3.58) | 967 (3.58) | **704** (2.25) | 999 (3.58) | 989 (3.86) |
| giant-1m.xlsx | 50 Mbit/s | no | 528 (1.33) | 743 (3.28) | 624 (1.95) | **514** (1.33) | 579 (1.33) |
| giant-200k.xlsx | 50 Mbit/s | no | 363 (1.33) | 590 (3.28) | 455 (1.95) | **361** (1.33) | 364 (1.33) |
| calc-heavy-20000.xlsx | 50 Mbit/s | yes | 1218 (3.28) | 1131 (3.28) | 896 (1.95) | **879** (1.95) | 934 (2.23) |
| shared-1m.xlsx | 50 Mbit/s | yes | 3476 (3.28) | 3209 (3.28) | 1976 (1.95) | **1966** (1.95) | 2005 (2.23) |
| dynamic-1k.xlsx | 50 Mbit/s | yes | 663 (3.28) | 620 (3.28) | 390 (1.95) | **387** (1.95) | 438 (2.23) |
| calc-heavy-60000.xls | 50 Mbit/s | yes | 1652 (3.58) | 1497 (3.58) | **1118** (2.25) | 1650 (3.58) | 1736 (3.86) |
| giant-1m.xlsx | 10 Mbit/s | no | **1408** (1.33) | 2548 (3.28) | 1967 (1.95) | 1424 (1.33) | 1415 (1.33) |
| giant-200k.xlsx | 10 Mbit/s | no | 1271 (1.33) | 2386 (3.28) | 1802 (1.95) | **1265** (1.33) | 1276 (1.33) |
| calc-heavy-20000.xlsx | 10 Mbit/s | yes | 3816 (3.28) | 3640 (3.28) | 2233 (1.95) | **2217** (1.95) | 2452 (2.23) |
| shared-1m.xlsx | 10 Mbit/s | yes | 6589 (3.28) | 6213 (3.28) | **3526** (1.95) | 3541 (1.95) | 3952 (2.23) |
| dynamic-1k.xlsx | 10 Mbit/s | yes | 2928 (3.28) | 2850 (3.28) | 1736 (1.95) | **1733** (1.95) | 1961 (2.23) |
| calc-heavy-60000.xls | 10 Mbit/s | yes | 4469 (3.58) | 4160 (3.58) | **2679** (2.25) | 4493 (3.58) | 4747 (3.86) |
| showcase.xlsx | local | no | **46** (1.33) | 51 (3.28) | 53 (1.95) | 47 (1.33) | 47 (1.33) |
| sheets20.xlsx | local | no | 76 (1.33) | 89 (3.28) | 382 (1.95) | **75** (1.33) | 78 (1.33) |
| e-charts.xls | local | no | 95 (1.63) | 96 (3.58) | 90 (2.25) | **83** (1.63) | 84 (1.63) |
| showcase.xlsx | 50 Mbit/s | no | 297 (1.33) | 531 (3.28) | 388 (1.95) | 299 (1.33) | **293** (1.33) |
| sheets20.xlsx | 50 Mbit/s | no | **316** (1.33) | 542 (3.28) | 724 (1.95) | 324 (1.33) | 329 (1.33) |
| e-charts.xls | 50 Mbit/s | no | 425 (1.63) | 637 (3.58) | 518 (2.25) | **412** (1.63) | 421 (1.63) |
| showcase.xlsx | 10 Mbit/s | no | 1191 (1.33) | 2307 (3.28) | 1725 (1.95) | 1202 (1.33) | **1190** (1.33) |
| sheets20.xlsx | 10 Mbit/s | no | **1216** (1.33) | 2340 (3.28) | 2081 (1.95) | 1235 (1.33) | 1240 (1.33) |
| e-charts.xls | 10 Mbit/s | no | 1539 (1.63) | 2652 (3.58) | 2076 (2.25) | **1530** (1.63) | 1543 (1.63) |

**WebKit** (throttled rows: medians of 2, a single slow run remains in some, e.g. calc-heavy 10 Mbit/s `c`)

| Workbook | Link | needs calc | a | a-prefetch | b | c | c-editor |
|---|---|---|---|---|---|---|---|
| giant-1m.xlsx | local | no | **459** (1.33) | 492 (3.28) | 472 (1.95) | 489 (1.33) | 481 (1.33) |
| giant-200k.xlsx | local | no | 183 (1.33) | 230 (3.28) | 198 (1.95) | **180** (1.33) | 198 (1.33) |
| calc-heavy-20000.xlsx | local | yes | 950 (3.28) | 776 (3.28) | **745** (1.95) | 877 (3.28) | 870 (3.56) |
| dynamic-1k.xlsx | local | yes | 144 (3.28) | 129 (3.28) | **98** (1.95) | 115 (3.28) | 131 (3.56) |
| calc-heavy-60000.xls | local | yes | 1870 (3.58) | 1283 (3.58) | **1235** (2.25) | 1841 (3.58) | 1860 (3.86) |
| giant-1m.xlsx | 50 Mbit/s | no | 675 (1.33) | 908 (3.28) | 773 (1.95) | **658** (1.33) | 664 (1.33) |
| giant-200k.xlsx | 50 Mbit/s | no | 403 (1.33) | 623 (3.28) | 499 (1.95) | **400** (1.33) | 405 (1.33) |
| calc-heavy-20000.xlsx | 50 Mbit/s | yes | 1432 (3.28) | 1298 (3.28) | 1108 (1.95) | **1071** (1.95) | 1117 (2.23) |
| dynamic-1k.xlsx | 50 Mbit/s | yes | 676 (3.28) | 629 (3.28) | **396** (1.95) | 441 (1.95) | 478 (2.23) |
| calc-heavy-60000.xls | 50 Mbit/s | yes | 2456 (3.58) | 2454 (3.58) | **1588** (2.25) | 2586 (3.58) | 2492 (3.86) |
| giant-1m.xlsx | 10 Mbit/s | no | 1576 (1.33) | 2778 (3.28) | 2177 (1.95) | **1560** (1.33) | 1565 (1.33) |
| giant-200k.xlsx | 10 Mbit/s | no | **1296** (1.33) | 2415 (3.28) | 1830 (1.95) | 1308 (1.33) | 1301 (1.33) |
| calc-heavy-20000.xlsx | 10 Mbit/s | yes | 4415 (3.28) | 4175 (3.28) | **2396** (1.95) | 3187 (1.95) | 2661 (2.23) |
| dynamic-1k.xlsx | 10 Mbit/s | yes | 2958 (3.28) | 2868 (3.28) | **1740** (1.95) | 1765 (1.95) | 2008 (2.23) |
| calc-heavy-60000.xls | 10 Mbit/s | yes | 5536 (3.58) | 5336 (3.58) | **3446** (2.25) | 5652 (3.58) | 5867 (3.86) |
| shared-1m.xlsx | local | yes | 27612 (3.28) | - | **14036** (1.95) | - | 16443 (2.23) |
| showcase.xlsx | local | no | **81** (1.33) | 134 (3.28) | 102 (1.95) | 82 (1.33) | **81** (1.33) |
| sheets20.xlsx | local | no | 174 (1.33) | 775 (3.28) | 747 (1.95) | 174 (1.33) | **128** (1.33) |
| e-charts.xls | local | no | **134** (1.63) | 168 (3.58) | 152 (2.25) | 137 (1.63) | 138 (1.63) |
| showcase.xlsx | 50 Mbit/s | no | **301** (1.33) | 525 (3.28) | 400 (1.95) | 304 (1.33) | **301** (1.33) |
| sheets20.xlsx | 50 Mbit/s | no | **347** (1.33) | 572 (3.28) | 1040 (1.95) | 348 (1.33) | 349 (1.33) |
| e-charts.xls | 50 Mbit/s | no | 434 (1.63) | 641 (3.58) | 510 (2.25) | **417** (1.63) | 447 (1.63) |
| showcase.xlsx | 10 Mbit/s | no | **1201** (1.33) | 2313 (3.28) | 1738 (1.95) | 1632 (1.33) | 1228 (1.33) |
| sheets20.xlsx | 10 Mbit/s | no | **1245** (1.33) | 2362 (3.28) | 2398 (1.95) | 1255 (1.33) | 1254 (1.33) |
| e-charts.xls | 10 Mbit/s | no | 1555 (1.63) | 2667 (3.58) | 2070 (2.25) | **1553** (1.63) | 1564 (1.63) |

WebKit `shared-1m` (local, one run): a 27,612 ms (3.28 MiB), b 14,036 ms (1.95), c-editor 16,443 ms (2.23); this build of WebKit runs the
1M-formula open about 10 times slower than Chromium, so the workbook was measured once and left out of the WebKit table. The WebKit
50 and 10 Mbit/s rows overlapped with a clippy/test run of this session (the CPU was shared; the order of the options is the same as
Chromium's).

What the numbers say:

- **a** (the lazy module, no stale frame) is the fastest for the workbooks that need no calc, by definition (it is C4b's path), and
  the slowest for the ones that do: both modules (3.28 MiB) and two opens — shared-1m 3.5 s instead of 1.7 s locally, calc-heavy at
  10 Mbit/s 3.8 s instead of 2.2 s (Chromium).
- **a-prefetch** gains a little on the recalc workbooks and costs every workbook the second module: the no-recalc ones get 0.2–1.1 s
  slower on a throttled link (the downloads split the bandwidth), and always 3.28 MiB.
- **b** (the calc back in the one module) is the best on the recalc workbooks and costs every other workbook 0.62 MiB more and the
  larger compilation: +0.1 s at 50 Mbit/s, +0.5 s (40%) at 10 Mbit/s — against "the no-recalc path must not get slower". It is also
  over the 1.6 MB budget (2.01 MB gzip -9).
- **c** is within the noise of the best on every row the probe can see — the no-recalc ones as a, the recalc ones as b — except
  the `.xls` benchmark workbook, whose partial plan (Excel's current `calcId`; its `RAND`/`NOW` carry `ca="1"`, which makes them
  partial-plan cells) the probe cannot see: it goes the viewer's way (a's cost). Median of first frame / best of the row: Chromium
  c 1.00, c-editor 1.02, b 1.09, a 1.14, a-prefetch 1.60; WebKit c 1.01, a 1.03, c-editor 1.04, b 1.13, a-prefetch 1.59. The viewer's
  download starts with the probe and is cancelled when it says `calc` (SH3-8 below): on a throttled link the recalc rows download
  only the calc module; unthrottled (`local`) the viewer arrives whole before the cancel, hence 3.28/3.56 MiB in those rows.
- **b** also reads every sheet before its first frame (the calc module's open decides the plan over the whole workbook): sheets20
  382 ms against 76 ms in the viewer (Chromium local).
- **c-editor** = c with the editor module as the calc module: the recalc workbooks download 0.28 MiB more than with the calc
  module (+0.25 s at 10 Mbit/s, ~10%; +50 ms at 50 Mbit/s). In the component that module is the editor, which it downloads for
  editing anyway, so the totals per workbook drop (next table).

**Choice: c-editor in the component** (`route: 'probe'` by default; `calcWasm` = `uo-sheet-editor.wasm`, shared by URL with the
editor loader: one download, one compilation and one instance for the recalculated frame and the editing session).
`uo-sheet-calc.wasm` stays a build (`sheet-calc`, the measured alternative; a viewer-only host can pass it as `calcWasm`) and is no
longer packaged. Option b would be the choice only if the recalc workbooks were the common case and 0.62 MiB more for every other
workbook were acceptable; option a and its prefetch lose on both axes.

What the component downloads per workbook (bench bytes, gzip -9; C4b loaded the editor next to the viewer at once, and the calc
module whenever the plan was not `none`, also for a full plan over a workbook without formulas):

| Workbook | C4b | Now (c-editor; the editor after the first frame) |
|---|---|---|
| no recalc (showcase, sheets20) | 1.33 + 2.23 = 3.56 MiB (both at once) | 1.33, then 2.23 = 3.56 MiB |
| full plan, no formula (giant-1m, giant-200k) | 1.33 + 2.23 + 1.95 = 5.51 MiB | 3.56 MiB |
| needs the calc, seen by the probe | 5.51 MiB, the first frame STALE | **2.23 MiB** (one module: the frame and the editor) |
| needs the calc, partial plan (the viewer decides) | 5.51 MiB, stale first frame | 1.33 + 2.23 = 3.56 MiB |
| `.xls` | not opened by Rust (the TS converts it) | + 0.30 MiB (`uo-xls.wasm`) |

The C4b path measured (`c4b`: HEAD's `sheet-engine.ts` served from git, with HEAD's modules built from HEAD), Chromium, against
the choice. "file values" = C4b's first frame showed the file's cached values (the stale frame SH3 removes); C4b downloaded the
calc module whenever the plan was not `none`, also for the formula-free giants:

| Workbook | Link | C4b first frame | C4b correct frame | Now (c-editor), first = correct frame | C4b MiB | Now MiB |
|---|---|---|---|---|---|---|
| giant-1m.xlsx | local | 268 (no formula: correct) | 268 (the calc module still fetched; swapped at 575) | 270 | 3.27 | 1.33 |
| giant-200k.xlsx | local | 124 (no formula: correct) | 124 (the calc module still fetched; swapped at 258) | 119 | 3.27 | 1.33 |
| calc-heavy-20000.xlsx | local | 106 (file values) | 645 | 550 | 3.27 | 3.56 |
| shared-1m.xlsx | local | 1010 (file values) | 2616 | 1725 | 3.27 | 3.56 |
| dynamic-1k.xlsx | local | 42 (file values) | 88 | 68 | 3.27 | 3.56 |
| showcase.xlsx | local | 48 | 48 | 47 | 1.33 | 1.33 |
| sheets20.xlsx | local | 75 | 75 | 78 | 1.33 | 1.33 |
| giant-1m.xlsx | 50 Mbit/s | 527 (no formula: correct) | 527 (the calc module still fetched; swapped at 1172) | 579 | 3.27 | 1.33 |
| giant-200k.xlsx | 50 Mbit/s | 374 (no formula: correct) | 374 (the calc module still fetched; swapped at 851) | 364 | 3.27 | 1.33 |
| calc-heavy-20000.xlsx | 50 Mbit/s | 355 (file values) | 1239 | 934 | 3.27 | 2.23 |
| shared-1m.xlsx | 50 Mbit/s | 1260 (file values) | 3226 | 2005 | 3.27 | 2.23 |
| dynamic-1k.xlsx | 50 Mbit/s | 292 (file values) | 684 | 438 | 3.27 | 2.23 |
| showcase.xlsx | 50 Mbit/s | 302 | 302 | 293 | 1.33 | 1.33 |
| sheets20.xlsx | 50 Mbit/s | 325 | 325 | 329 | 1.33 | 1.33 |
| giant-1m.xlsx | 10 Mbit/s | 1423 (no formula: correct) | 1423 (the calc module still fetched; swapped at 3386) | 1415 | 3.27 | 1.33 |
| giant-200k.xlsx | 10 Mbit/s | 1267 (no formula: correct) | 1267 (the calc module still fetched; swapped at 3131) | 1276 | 3.27 | 1.33 |
| calc-heavy-20000.xlsx | 10 Mbit/s | 1264 (file values) | 3870 | 2452 | 3.27 | 2.23 |
| shared-1m.xlsx | 10 Mbit/s | 2163 (file values) | 6577 | 3952 | 3.27 | 2.23 |
| dynamic-1k.xlsx | 10 Mbit/s | 1191 (file values) | 2945 | 1961 | 3.27 | 2.23 |
| showcase.xlsx | 10 Mbit/s | 1199 | 1199 | 1190 | 1.33 | 1.33 |
| sheets20.xlsx | 10 Mbit/s | 1222 | 1222 | 1240 | 1.33 | 1.33 |

The no-recalc rows, quiet, medians of 7 (Chromium local, ms): giant-1m.xlsx: C4b 268/571, a 268, now 277; giant-200k.xlsx: C4b 121/248, a 119, now 119; showcase.xlsx: C4b 51, a 47, now 48; sheets20.xlsx: C4b 76, a 74, now 75 (a/b in
C4b = first/correct frame). The probe's main-thread work (`xl/workbook.xml` and 256 KiB of the head of each sheet inflated through
`DecompressionStream`) is the +9 ms of giant-1m (3%); the other rows are within ±4 ms; on a throttled link the no-recalc rows are within
±2% of C4b's.

### Browser (headless Playwright; `js/browser-pixels.mjs --route target/sh36`: the frozen TS element WITH its open-recalc vs `openSheetWorkbook` with the three modules)

| Run | Browser | Frames | Pixel-identical | Differing |
|---|---|---|---|---|
| viewer path: showcase, demo, `dr1-0002`, `dr1-0004` and five `.xls` (`e-charts`, `c-styles`, `f-shapes`, `d-sheet`, `b-book`) converted by `uo-xls.wasm` | Chromium 1248 | 96 | **96** | 0 |
| same | WebKit 2311 | 96 | **96** | 0 |
| calc path (the TS element recalculates; Rust in the calc module = the editor module): calc-heavy-20000, dynamic-1k, text-50k and the viewer set, `a-cells.xls`, `biff5-demo.xls` (the first workbook loads the calc module, the next ones open in it) | Chromium 1248 | 87 | 81 | 6 |
| same | WebKit 2311 | 87 | 81 | 6 |

The 6 differing frames, explained: `dynamic-1k` (3) puts the cells `E1`…`M1` inside `<row r="2">`… (a hostile generator order):
under Excel's rules (the product default, "Excel oracle", SH1) the cells whose reference names another row are dropped as by
Excel's repair, so only `D1`'s spill shows, where the frozen TS keeps them all; `a-cells.xls` (3) has a `RAND()` in view (the two
engines draw different numbers: declared since C4b). No frame showed a cached value where the TS shows a recalculated one.
### SH6 — `uo-xls.wasm`

`cargo build -p uo-wasm --no-default-features --features sheet-xls --target wasm32-unknown-unknown --profile wasm`: **811,793 B raw,
314,277 B gzip -9** (the converter of C2, `uo-opc`'s Compound File reader and zip writer, `uo-drawingml`'s OfficeArt reader; no viewer,
no calc: `uo-wasm`'s `uo-xlsx` dependency lost its unconditional `view` feature, which the `sheet` feature now enables). Loaded only
when a `.xls` is opened (`isCompoundFile`), compiled once per page, a fresh instance per conversion that is dropped afterwards.

**Handoff: the `.xlsx` bytes, entries stored.** The alternatives were (1) the bytes of an `.xlsx` (the `.ppt` converter's
interface) or (2) a direct handoff of the parts to new `open_parts` exports of the viewer and the editor. (1) needs nothing new in
the two modules (the component converts once and gives the same bytes to the viewer, the editor and its save), and its cost is
small when the zip is stored: `uo_xls_convert` on `calc-heavy-60000.xls` (9.9 MB in, 21.4 MB of `.xlsx` out) takes **133 ms** in
wasm (Node 24, fresh instance, heap reserve included; native `convert` alone 102 ms, the TS converter 424 ms: C2), the viewer reads
stored entries without inflating them, and the parts are released one by one as they are copied (peak = the parts plus one part).
Deflating would shrink what the viewer keeps (about 3 MB instead of 21 MB for that workbook) at hundreds of ms of deflate; not done
(open item). Errors come back as statuses (3 not a workbook, 4 password-protected, 7 a bound) and the component falls back to the TS
engine, which converts the file with its own converter.

**Memory**: the conversion heap reaches 12.6 times the input on the benchmark workbook (124.6 MB for 9.9 MB in: the input, its
stream, the cell arena, the sheet XML as it grows, the parts, the zip); the small files stay within the 8 MiB minimum. The reserve
before each conversion (`XLS_RESERVE_MIN` 8 MiB + `XLS_RESERVE_PER_BYTE` 14 × input, the iOS 15.4 rule of the `.ppt` converter) keeps
every committed file and the benchmark workbook from growing memory inside the call; the instance (and its heap) is dropped after
each conversion, so the page keeps only the `.xlsx` bytes.

**Parity** (the C2 parity carried to wasm and to the frame):

| Check | Input | Result |
|---|---|---|
| `tests/sheet_xls.test.mjs`: the wasm output unzipped, part names in order and every part's digest against `xls.capture` (the frozen TS converter) | the 14 committed `.xls` (6 feature workbooks, 3 `xls1`, 4 BIFF5, a sample) | **14 files, 182 parts, all equal** |
| `viewport_parity` `ci_viewport_xls` (`capture-viewport.mjs --xls`: the frozen element converts in `loadXlsx`; Rust: `uo_xlsx::xls::convert` + the viewer, `ts_strict`) | the 14 committed `.xls`, every sheet, the 4 states + the camera | **125 streams, 44,021 ops, all equal** |
| `compare-drawings.mjs --capture sheet-viewport-xls.capture` (the `.xls` converted by `uo-xls.wasm`, the drawing phases replayed) | the `.xls` with drawings | 4 workbooks, **30 frames, 39,053 draw lines, all equal** |
| browser pixels (`browser-pixels.mjs --route`: the frozen element vs `openSheetWorkbook` with `uo-xls.wasm`) | five `.xls` (viewer path) and two (calc path) | see "Browser" |

**M4** (`sheet_xls.test.mjs`, the `count` build): 10,000 refused conversions and 300 conversions of `smoke.xls` in one instance
leave the live bytes exactly where they were (every `UoBuf` freed by `take()`).
### Decisions (declared)

| Id | Decision |
|---|---|
| SH3-1 | **No frame from a module that has not applied the open-recalc** when it changes something: `openSheetWorkbook` resolves only with a book that can paint a correct first frame (the viewer's, or the calc module's after its open applied the recalculation); the component sets its Rust book only then (the TS engine, which recalculates before its first paint, paints until then). `calcMode="manual"` is the plan `none` (uo-calc's `shouldRecalcOnOpen`): the file's values, as Excel in manual mode. |
| SH3-2 | **A full plan over a workbook without formulas needs no calc** (giant-1m/200k: no `calcPr`, so "not Excel" → full): the viewer opens them, and the calc viewer builds no engine for them. |
| SH3-3 | **Per sheet, not per workbook, in the viewer**: the first frame needs only the sheet shown to be final (`uo_sheet_sheet_final`: manual; no formula on it; or nothing of the plan over the sheets read on it and no formula of it that can read another sheet — `!`, `[`, `INDIRECT` or a defined name in its text, conservative). Otherwise the exact plan reads every sheet (`uo_sheet_recalc_plan`; C4b's plan read only the active sheet and missed a candidate elsewhere). A sheet shown later goes through the same test in `SheetBook.activate`; one that can change throws `SheetError` 15 and the component reopens the workbook in the calc module (`route: 'calc-only'`; the TS paints meanwhile). Without this, the exact plan before the first frame cost `sheets20` 299 ms in Node (20 sheets read for nothing). |
| SH3-4 | **The probe is a router, not the rule**: `probeRecalc` reads only the flags and the head of the sheets; when it says `calc` the workbook needs the calc (a full plan by the flags and a formula seen); everything else goes to the viewer, whose exact plan decides. A wrong `calc` costs bytes (the calc module also opens a workbook that needs nothing), never a stale frame; without `DecompressionStream` (Safari before 16.4) it answers `unknown` (= option a). |
| SH3-5 | **The editor module is the component's calc module** (c-editor): `sheet-edit` implies `sheet-calc`, the loaders share compiled modules and instances by URL, the component's default `calcWasm` is `uo-sheet-editor.wasm`. `uo-sheet-calc.wasm` is not packaged. |
| SH3-6 | **The editor after the viewer's first frame** (C5b started both downloads at the load): the viewer's download does not share the link with the editor's; edits before the editor is ready go through the TS engine, as before when the editor was still loading. |
| SH3-7 | **Streaming compilation** (`WebAssembly.compileStreaming`) when the server sends `application/wasm`, else the bytes (C4b compiled after the whole download). |
| SH3-8 | **The viewer's download starts with the probe** and is cancelled (`AbortController`) when the probe says `calc`: the probe costs the no-recalc path almost nothing (the +9 ms of giant-1m is its main-thread share) and a recalc workbook only what the link delivered of the viewer meanwhile. |
| SH6-1 | **The `.xlsx` bytes as the interface** (stored entries; the `.ppt` converter's pattern) instead of a parts handoff: no new open exports in the viewer and the editor, one conversion for both; cost and memory in "SH6". |
| SH6-2 | **A fresh instance per conversion**, dropped afterwards (the conversion heap, 12.6 × the input on the benchmark workbook, is not kept by the page); the compiled module is kept. |

### Tests

| Test | Result |
|---|---|
| `uo-wasm/tests/sheet_route.test.mjs` (new; Node, the viewer + the editor module as the calc module): 7 generated workbooks (full by `fullCalcOnLoad`, not Excel, an old `calcId`; partial by an uncached formula; Excel's current file; manual with `fullCalcOnLoad`; no formula) × the 4 routes — the frame shows the recalculated B1 exactly when the plan changes it and the file's B1 otherwise (manual included); the probe's answers; the probe without `DecompressionStream`; no calc module → refused (status 14), never the file's values; the viewer's exact plan and the probe on the committed `x1`/`cf1`/`dr1`/`paint1` workbooks (the probe never says `calc` for a workbook that needs none); a second sheet that reads the first and has no cached value: shown later → status 15 in the viewer, the recalculated value in the calc module | **5/5** |
| `uo-wasm/tests/sheet_xls.test.mjs` (new; `UO_XLS_WASM` = the `count` build): parts of the 14 committed `.xls` = `xls.capture`, a frame of each in the viewer; errors; the heap reserve (+ `UO_XLS_HEAVY` = the 9.9 MB benchmark workbook); **M4** | **4/4** |
| `uo-wasm/tests/sheet_api.test.mjs` on `uo-sheet.wasm` (`count`) / on `uo-sheet-editor.wasm` (`count`, the calc test runs: the editor module is a calc module now) | 4/4 + 1 skipped / **5/5** (M4 10,000 create/drop both) |
| `uo-wasm/tests/sheet_edit.test.mjs` (the editor module, `count`) | **7/7** (the two failures C5b's second pass noted on 3c00b821 pass now) |
| `uo-wasm/tests/sheet_edit_element.mjs` (the worktree element on the fake DOM; `configureEngine({ wasm, calcWasm: wasm })` added) | **491/491 facets, 0 fall-backs**; Excel rules 12/12 |
| `viewport_parity` (`--features view,xls,facet`): `ci_viewport` / `ci_viewport_xls` (new) / `local_viewport` | 973 streams, 391,378 ops, **0 mismatches** / 14 `.xls`, 125 streams, 44,021 ops, **0 mismatches** / ok |
| `compare-drawings.mjs`: the main capture / the `.xls` capture through `uo-xls.wasm` | **473/473 frames** (142,047 draw lines) / **30/30 frames** (39,053 lines) |
| browser pixels | see "Browser" |

### Lint and files

`clippy -D warnings --no-deps` clean: wasm32 `uo-wasm` with `sheet`, `sheet-calc`, `sheet,sheet-edit`, `sheet-xls`, `sheet,sheet-edit,count`,
`sheet-xls,count`; native `uo-wasm --lib` with `sheet-xls,count`, `sheet,sheet-edit,count`, `sheet-calc`; `uo-xlsx --features
view,xls,facet --test viewport_parity`. `tests/grep-bans.sh` clean; no float → integer cast in the new Rust (the `as` casts are `usize →
u64` and `u32 → usize`); rustfmt on the touched Rust files (`uo-wasm/src/{sheet,sheet_xls,buf}.rs`, `uo-xlsx/tests/viewport_parity.rs`,
`uo-xlsx/examples/view_dump.rs`). `node core/tools/licenses/gen-notices.mjs --check` green (artifacts `wasm-sheet-editor` and `wasm-xls`
added, `wasm-sheet-calc` removed; `THIRD-PARTY-NOTICES.md` and `notices.json` regenerated). TS: the Sheet package's own `tsc`
(path-mapped config over the main checkout's TypeScript, `noEmit`) reports nothing in `rust-engine.ts`, `universal-sheet.ts`,
`sheet-engine.d.ts` (only the 6 unresolved `@universal-office/converter` imports of `sheet-core`/`slides-core`, a mapping the
config lacks); `sheet-engine.ts`/`sheet-editor-engine.ts` under `strict` + `allowJs`: no error in the new code (6 in C4b's
`SheetBook`, from the types `allowJs` infers for `sheet.mjs`, as at HEAD).

Files (new): `uo-wasm/src/sheet_xls.rs`, `uo-wasm/tests/{sheet_route,sheet_xls}.test.mjs`, `uo-xlsx/js/bench-sh3.mjs`,
`uo-xlsx/tests/captures/sheet-viewport-xls.capture` (14 KiB). Changed: `uo-wasm/{Cargo.toml, src/{lib,buf,sheet}.rs,
js/{sheet.mjs, sheet-engine.ts, sheet-editor-engine.ts}, tests/sheet_edit_element.mjs}`, `uo-xlsx/{tests/viewport_parity.rs,
examples/view_dump.rs, js/{capture-viewport,compare-drawings,browser-pixels}.mjs}`, `sheet/packages/sheet/src/{rust-engine.ts,
universal-sheet.ts, sheet-engine.d.ts}`, `tools/build-pkg.mjs` (`shipSheetWasm`), `core/tools/licenses/gen-notices.mjs`,
`core/licenses/{THIRD-PARTY-NOTICES.md, notices.json}`. **Outside the two items**: `examples/view_dump.rs` opened with the default
rules since the Excel-rules pass (3c00b821), so `compare-drawings.mjs` found 13 frames of `gen/x1/0004` different (a hostile cell
order moved by SH1/SH7); it now opens with `SheetRules::ts_strict()` like every TS replay (473/473 again).

### Items of earlier sections closed here

C2 open item 3 (the `uo-xls.wasm` binding and a browser run); C4b open items 2 (the SH3 cost in a browser: measured above) and 3
(packaging: `shipSheetWasm`, exercised alone — the full `build-pkg sheet` in this worktree stops earlier, on `pdfjs-dist` of the
converter package, which the worktree's tools path does not resolve); C5b open item 5 (the editor module in the ship step).

### Open items

1. **Partial plans the probe cannot see** (Excel's current `calcId` with volatile functions — `ca="1"` is a candidate — or uncached
   formulas): the workbook goes to the viewer first and then to the calc module (a's cost: `calc-heavy-60000.xls`). Reading the
   cells' `ca`/`<v>` in the probe (the sheet heads it already inflates) would route most of them directly; not done (two
   implementations of the plan).
2. `uo-xls.wasm` writes stored entries: the viewer keeps the whole `.xlsx` (21 MB for the 9.9 MB benchmark workbook). A fast deflate
   level, or the parts handed over, would cut it; measured cost of the conversion now 133 ms.
3. The conversion heap (12.6 × the input; C2 open item 5: streaming the sheet XML would cut ~25 MiB of it).
4. Not run: real Safari 15/iOS (the user's gate), the WebKit run of the new wasm JS tests (`browser/run.mjs` shims do not cover
   `node:zlib`), the full `build-pkg sheet` (see "Items of earlier sections closed here").
5. WebKit (Playwright 2311, Windows) opens `shared-1m` ten times slower than Chromium (14–28 s): a WebKit build matter to keep an eye
   on with real Safari, not an SH3 one.

### Process metrics

| Stage | Agent | Wall time | Notes |
|---|---|---|---|
| SH3/SH6 (options built and measured, the choice, `uo-xls.wasm`, parity, tests, record) | Opus 5.5 | ≈ 1 h 10 min wall (21:36–22:46, `date`) | Builds in `core/target/sheet-c4` (the wasm modules about 2 s each after the first, the editor 37 s; `view_dump` release 1 min 25 s). Benchmarks: Chromium 9 workbooks × 5 options × 3 links (≈ 12 min), WebKit (the first run stopped: `shared-1m` takes 15–36 s per open in this WebKit, measured once apart), the C4b baseline from git, quiet reruns of the no-recalc rows (medians of 7). Rework: (1) the exact plan before the first frame cost `sheets20` 299 ms (all 20 sheets read) — found by the C4b baseline comparison; replaced by the per-sheet rule (SH3-3) and the affected rows re-measured; (2) the probe cost the no-recalc path 10–20 ms on giant-1m (256 KiB of sheet XML inflated before the download) — the viewer's download now starts with the probe (cancelled when it says `calc`), c/c-editor re-measured; (3) the first route test assumed a probe on every open (the calc module, once loaded, opens the next workbooks directly); (4) the `.xls` heap reserve measured short (6 × input) on the benchmark workbook: 14 ×; (5) `view_dump` with the Excel rules (outside the item, see Lint); (6) a duplicate constant in `rust-engine.ts` found by the element harness's bundler; (7) the bench's throttle at first ran at a third of its rate (Windows timers): it now budgets real elapsed time; (8) `browser-pixels.mjs`: Git Bash `/d/...` paths reached Node as `D:\d\...` (404 bodies), `UO_PX_EXE` was handed to WebKit too, and in route mode the page's first `loadSheetModule` kept C4b's old viewer as the source (all three fixed in the harness). The concurrent agent measuring Excel edited this record's earlier sections at the same time (appended here at the end only). |

---

## SH5 — compact undo (as built) (2026-11-24, Opus 5.5)

The maintainer's decision after "Excel as the reference for SH4/SH5": keep Excel's 100 steps, raise the native byte cap to 1 GiB, keep
64 MiB on wasm32 but make it hold far more cells by shrinking the step, keep "the newest step stays even alone over the cap", no
"cannot undo" prompt (Excel has none). What a step holds and what undo/redo do with it are unchanged: the TS change set (per touched
cell the edit text, `cell.style`, whether the cell existed, before and after; the `StructSnap`), restored by re-entering the text
through `calc_edit` when the bar differs. Only the representation and the cost of the restore path changed.

### Layout (`src/session/lanes.rs`; `history.rs` keeps the entry, the caps and the restore)

An entry is `UndoEntry { label, sel, bytes, sheets: Vec<SheetStep> }`; a `SheetStep` is `{ sheet, cells: Option<Cells>, before,
after: Option<Box<StructSnap>> }`. `Cells` is ONE `Box<[u8]>` with seven sections (offsets `[u32; 7]`) and the cell count:

| Section | Encoding |
|---|---|
| positions | the visiting order as row-major rectangles `(c1, r1, w, h)`, greedily grown from the `at` list (an incomplete last row splits off); varints, rows and columns delta-coded against the previous rectangle (zigzag): a range is a few bytes whatever its size, an isolated cell (Replace All hits) ≈ 3 B; any order, duplicates included, decodes back exactly |
| before / after texts | runs `(count << 3 \| kind)`: empty; as the other side at the same position (after only); as the previous cell; the cell above in the rectangle (`UP`) or to the left (`LEFT`) with its relative A1 references moved by one row/column (a constant: the same text); a repeat of a recent literal (4,096-slot direct-mapped table while encoding, the ordinal while decoding); a literal — number-like texts (`0-9 , . - / :` and space) two characters per byte, Latin-1 one byte per character, otherwise UTF-16 |
| before / after styles | runs `(count << 2 \| kind)`: absent; as the other side; an integer xf (varint); any other `f64` by its bits (`-0`, NaN, 1.5 survive bit for bit) |
| before / after existence | runs: no; yes; as the other side |

The reference mover is a lexical scan (string literals and quoted names skipped, `$` anchors kept, a reference must stand alone and not
precede `(`), a pure function of the text: the encoder keeps a prediction only when it reproduces the recorded text exactly and the
decoder runs the same function, so decoding returns the recorded texts bit for bit whatever the formula (a reference it cannot move,
`1:1`, an unquoted sheet name that looks like a cell, falls back to a literal). Recording streams: the before side is encoded while the
cells are read (`Pending::record`), the after side is encoded against the before side decoded alongside (`Pending::finish`, which also
gives the TS `same` test: every edit text and style `==`); no per-cell record exists at any time. `UndoEntry::before()` / `after()`
decode a step into the TS `SheetSnap`/`CellSnap` records (the parity facets and the hosts' inspection); undo/redo walk a `Cursor`
over the lanes (≈ 60 ns per cell to decode). `bytes` is the heap the entry owns (tested: a clone of a step allocates exactly
`bytes − size_of::<UndoEntry>()`).

### B per cell (`history_bytes` of the step; giant-1m `A1:CV10000`, 1M number cells; `examples/edit_bench.rs` with `UO_UNDO=1`)

| Operation | Cells | Before (C5b) | Now | Excel (measured) |
|---|---|---|---|---|
| Fill Down (`A1:CV10000`) | 999,900 | 133.8 | **4.9** | — |
| Clear All | 1,000,000 | 125.8 | **4.9** | ≈ 12–13 (Clear All, 16M cells) |
| Clear Contents | 1,000,000 | 125.8 | **4.9** | — |
| Bold (format) | 1,000,000 | 139.6 | **4.9** | — |
| Paste 100 × 100 | 10,000 | 121.9 | **3.9** | — |
| Replace All `5` → `6` (468,559 hits, scattered) | 468,559 | 139.6 | **9.5** | — |
| Fill Down 10,000 (one column) | 9,999 | 133.8 | **4.9** | — |

The 4.9 B are the before side's 7–8 digit numbers (one length byte + four packed bytes); the after side of a Fill is one `UP` run, of
a Clear one empty run, of a format one "as the other side" run plus one style run. `tests/edit_hostile.rs::sh5_compact_steps` gates
≤ 16 B per cell for Fill Down, Clear All, Clear Contents, Bold and Borders over a 200 × 50 block of numbers with a column of formulas
and some texts (measured 3.96–3.97 B per cell). Peak live bytes during the 1M-cell Fill fell from 146.3 to 28.5 MiB (the remaining peak is the operation's own position
lists).

### Caps

`SessionOpts::history: HistoryLimits { max_steps: 100, max_bytes }`, defaults `HistoryLimits::NATIVE_MAX_BYTES` = 1 GiB and
`HistoryLimits::WASM_MAX_BYTES` = 64 MiB (wasm32); the hosts may override both. At ≈ 5 B per cell the wasm32 cap holds ≈ 13M cells of
bulk-operation history (≈ 0.5M before), the native cap ≈ 200M. Oldest undo steps go first; the newest stays even when alone over the
cap; no prompt. The wasm editor module (`uo_sheet_edit_open`) and the FFI (`uo-ffi/src/sheet.rs`, `UoXlsxOptions`) build their
sessions with the defaults: exposing the caps there needs a new field in the versioned C ABI struct and in the C# facade (not done:
not trivial, listed).

### Speed (native i5-14600KF, release, giant-1m, medians of 2 runs; Excel from "SH5 — Excel's undo on huge operations")

| Operation (1M cells unless said) | Before: op / undo / redo (ms) | Now: op / undo / redo (ms) | Excel: op / undo (ms) |
|---|---|---|---|
| Fill Down | 3,460 / 3,545 / 3,392 | **640 / 389 / 401** | 111 / 62 (1M); 847–882 / 708–724 (16M) |
| Clear All | 2,245 / 2,371 / 2,355 | **506 / 397–500 / 878–943** | 50 / 63 (1M); 450 / 711 (16M) |
| Clear Contents | 2,247 / 2,373 / 2,376 | **896 / 687 / 946** | — |
| Bold | 2,797 / 1,149 / 1,153 | **1,092 / 270 / 281** | — |
| Replace All (468,559 hits) | 3,977 / 1,699 / 1,642 | **950 / 328 / 347** | — (not observable through COM) |
| Paste 100 × 100 | 138 / 41 / 43 | **34 / 28 / 29** | — |
| Fill Down 10,000 | 88 / 58 / 58 | **12 / 27 / 28** | — |

Undo of a 1M-cell Fill is now ≈ 6× Excel's (was 57×), of a Clear All 6–8× (was 38×). Where the time went (temporary timers, removed):
the restore re-entered every text through `parse_entry` (≈ 1.4 µs per number) and read every bar text through `number_edit_text`
(≈ 0.75 µs) and `format_category` (≈ 0.3 µs). Three exact fast paths in the session (`cell.rs`) cut that, each equal to the general
path by a test: `general_xf` (the cell's format is General — `numFmtId` 0, no custom code 0, the built-in code `General` — without
building the code string; `tests::general_xf_is_the_general_category`), `int_edit_text` (the bar text of an integer under 1e15 in a
General cell is its digits; `tests::integer_edit_text_is_number_edit_text`, 20,000 drawn values and the edges, both decimal marks) and
`plain_int_entry` (an entry of plain digits, `-`? and 1–15 digits without a leading zero, in a General cell is that integer without a
format; `tests::plain_integer_entry_is_parse_entry`, 20,000 drawn texts × pt-BR/en-US × both date-separator rules against
`parse_entry`), plus the empty entry, which `parse_entry` clears before reading anything else. They also speed up every operation's
snapshots (the Fill itself 3.5 s → 0.64 s). What is left per cell: the engine's `set_cell` (≈ 0.35 µs over a value, ≈ 0.7 µs into an
empty cell; `uo-calc`), ≈ 0.5 µs of entry bookkeeping, ≈ 0.06 µs of decoding. Reaching Excel's 60 ns per cell needs a bulk restore
into the store (an engine "set many" in `uo-calc`) and, if it restored the stored values instead of re-entering the texts, a behaviour
change (the TS re-entry of a 16–17-digit number is lossy; Excel restores the exact values): both outside this item, left for the
maintainer (open item 1).

### Parity and tests (debug, this worktree)

The undo facets compare what undo/redo RESTORE, decoded from the lanes (`entry_json`/`stack_text` read `UndoEntry::before()` /
`after()`), with the same content and canonical JSON as before; nothing compared was dropped. `sheet-edit` (`edit_parity`,
`ts_strict`): **16,064 facets, 16,009 equal, 55 declared (C5b-5), 0 unexplained**; utop 880/880 = **725 exact + 153 under C5b-3 (142
size maps in insertion order + 11 long structural entries) + 2 under T11**; undo 880/880, redo 880/880; 800/800 call results.
`sheet-x1` (`edit_x1`, `ts_strict`): **216/216** non-SH1 steps, results 240/240. `cargo test -p uo-xlsx --features edit,view,xls,facet`: **174 passed, 0 failed, 2 ignored** (30 binaries;
`excel_m3`, `edit_hostile` with its 4,200 random steps and M1/M2, every `*_parity` and `*_memory`). New tests: `session::lanes::tests`
(positions in any order with duplicates; the reference mover; lanes round trip bit for bit — NaN and `-0` styles, astral and lone
units, tabs and newlines, the literal repeats — with the compression bounds), the three fast-path equivalences in
`session::cell::tests`, `edit_hostile::sh5_compact_steps` (B per cell ≤ 16, `bytes` = the heap the step owns, decoded side sizes,
undo/redo/undo of each). **M5** (`m5_history_byte_cap_holds`) had to change: its fixed 64 KiB cap now held all 60 compact format steps,
so the cap is five measured steps (1,575 B): 4 of 60 kept; the step cap keeps 100 of 150 as before. wasm
(`cargo build -p uo-wasm --no-default-features --features sheet,sheet-edit,count --target wasm32-unknown-unknown --profile wasm`,
`node --expose-gc --test crates/uo-wasm/tests/sheet_edit.test.mjs`): **7/7** including M4 (10,000 editors, free and finalizer, live
bytes back) and M2 (600 edits with undo/redo flat). `cargo check -p uo-ffi` builds unchanged (it does not read the entries).

### Lint and files

`clippy -D warnings --no-deps` clean native (`uo-xlsx --features edit,view,xls,facet --all-targets`) and wasm32 (`uo-xlsx
--all-features --lib`); `grep-bans.sh` clean; `float-casts.sh` (`CRATES=uo-xlsx`, plus the same lint run with `--features edit,view,xls`
over the session: no float → int cast); rustfmt on `session/{lanes,history,cell}.rs` and `examples/edit_bench.rs` (`ops.rs`,
`tests/edit_hostile.rs`, `tests/support/edit_run.rs` already formatted). Files: new `src/session/lanes.rs`; changed
`src/session/{history,cell,ops,mod}.rs`, `tests/support/edit_run.rs` (the facets read `before()`/`after()`), `tests/edit_hostile.rs`
(M5 sizing, `sh5_compact_steps`), `examples/edit_bench.rs` (`UO_UNDO=1`). Nothing outside `uo-xlsx` changed.

### Open items

1. Undo/redo of 1M-cell operations is 6–8× Excel's: the remaining cost is the per-cell `set_cell` of the engine and the entry's
   bookkeeping; a bulk restore needs a `uo-calc` API (and a maintainer decision if it restores values instead of texts).
2. The caps are `SessionOpts` fields; the wasm editor module and the FFI/C# facade do not expose them yet (a field in `UoXlsxOptions`
   and in the facade's options).
3. Clear's redo (≈ 0.9 s for 1M cells) is mostly the engine's removal of each cell (`set_cell(None)`).

Update: items 1–3 are taken up in "SH5 follow-ups — bulk restore, Excel's undo, caps in the bindings" below (undo restores
the stored content, Excel's measured behaviour; the deferred marking; the caps in the FFI, C# and wasm options).

### Process metrics

| Stage | Agent | Wall time | Notes |
|---|---|---|---|
| SH5 compact undo (lanes, caps, fast paths, tests, record) | Opus 5.5 | ≈ 45 min wall (22:16–23:01, `date`), ≈ 100 tool calls | Builds in `core/target/sheet-undo` only (release bench ≈ 1 min 10 s–1 min 30 s each, six of them: the baseline, two with temporary timers, three after changes; the debug suite; the wasm count module 53 s). Parity rounds: 0 (the first `edit_parity`/`edit_x1` run after the lanes was equal to the C5b counts). Rework: (1) the bench's first step measure read `history_bytes` deltas, which the dropped redo step skewed — it reads the step's own `bytes`; (2) a Bash heredoc broke a Python patch (written with the file tool instead, the memory note); (3) the lanes test compared NaN styles with `==` (now bit for bit); (4) M5's fixed cap held every compact step (resized from a measured step); (5) clippy: six `is_multiple_of` and one complex type in tests; (6) one release build blocked about 3 minutes while the concurrent SH4 agent had `uo-calc` mid-edit (it did not compile; retried when it did). Incremental directories deleted at the end (no junctions inside); `core/target/sheet-undo` keeps 4.2 GB of build output. |

## SH5 follow-ups — bulk restore, Excel's undo, caps in the bindings (as built) (2026-11-25, Opus 5.5)

The three open items of "SH5 — compact undo": (1) a bulk path for undo/redo and the multi-cell operations, (2) restoring the
stored content instead of re-entering the bar text — Excel's behaviour, measured, as the default rule — and (3) the history caps
in the FFI, the C# facade and the wasm editor. `ts_strict()` replays are unchanged (parity below).

### 1. Excel's undo restores the stored content (measured; rule `ts_undo_reenters_text`)

**Measurement** (Excel 365 pt-BR, 16.0 build 20625, language 1046; the "Excel oracle for the M3/M5 questions" rules: invisible,
alerts off, nothing written through COM, no clipboard, no screen capture, under `tools/parallel/word-lock.mjs` with the default
`TMP`). New mode `restore` of `tools/excel-m3.ps1`; generator `js/gen-excel-m3.mjs` writes `tests/oracle/excel-m3/in/undo-restore.xlsx`
and `undo-restore.json` (the cases); results `tests/oracle/excel-m3/results/restore.jsonl` (`--results`). The workbook is opened
read-only, a ribbon command runs through `CommandBars.ExecuteMso` (which records undo — any COM write would empty the stack), the
Standard bar's Undo list shows the step ("Limpar", "Preencher"), `ExecuteMso("Undo")` undoes it, and every cell is read back
(`Value2` with the round-trip `R` format, `Formula`, `Formula2`, `Text`, `NumberFormat`, `PrefixCharacter`, `CurrentArray`,
`HasSpill`). Steps: Clear All and Clear Contents of `A1:C30`, Fill Down of `A1:A30` (row 1 holds a 17-digit number), and Clear All
of 15 single cells (one-cell steps).

| Cell | Content (style) | What re-entering the bar text gives (the TS, measured on the session under `ts_strict`) | Excel after undo |
|---|---|---|---|
| A1 | 12345678901234567 (bar `12345678901234600`) | rounded to 15 digits | the exact double |
| A2 | 0.30000000000000004 (bar `0,3`) | 0.3 | exact |
| A3, A4, A18, A22 | 16–17 significant digits (General, `0.00E+00`) | rounded to 15 | exact |
| A5, A6, A21 | date-times past the second / the minute (`dd/mm/aaaa`, `hh:mm:ss`, `dd/mm/aaaa hh:mm`) | cut at what the bar shows | exact |
| A8 | 0.12345678901234568 under `0,00%` | rounded | exact |
| A9, A23 | texts `123`, `12345678901234567890` | numbers | texts |
| A10 | `00123` with quotePrefix | the number 123 (Clear All drops the prefix before the re-entry) | the text, prefix kept |
| A11 | the number 123 in a Text-format (`@`) cell | the text `123` (Clear Contents keeps the format) | the number |
| A12, A13, A14, A15, A20, A24, A26 | texts `1/2`, `=1+1`, `VERDADEIRO`, `#N/D`, ` 42 `, `1,5`, `50%` | a date, a formula, a boolean, an error, numbers | texts |
| C1 | legacy formula `A7:A8*2` (implicit intersection, `#VALOR!`) | `=_xlfn.SINGLE(A7:A8)*2` (the bar's `@` typed) | the legacy formula (`Formula2` `=@A7:A8*2`) |
| C5:C6 | CSE array | (not cleared: the session refuses a write into a multi-cell array; since "Clearing whole arrays" the default clears it and its undo restores it) | the array |
| A7, A16, A17, A19, A25 | controls (`0.00` number, boolean, error, whole date, 2.675) | equal | equal |

**Excel**: in all 18 steps every cell read back equals the open, bit for bit: undo restores the stored value, its type, the
formula with its kind (legacy, CSE), the format and the prefix. It never re-parses anything.

**Rule.** `SheetRules::ts_undo_reenters_text` (on in `ts_strict()`; off = Excel, the default). Off, a step keeps per cell the code
of its STORED content (`src/session/stored.rs`) where the TS kept the bar text, in the same lanes (`CellSnap::edit`):

| Code | Content |
|---|---|
| empty | no value and no formula (or no cell) |
| `<` | a member of an array or a data table: left alone while it still is one, emptied otherwise (its anchor fills it at the calculation) |
| the shortest round-trip text (`12`, `-0`, `0.30000000000000004`, `1.2345678901234568e+21`) | a number |
| `'` + text, `?0`/`?1`, `#` + `ERROR.TYPE` number | text, boolean, error |
| `=` + canonical formula | a formula that is not an array (legacy) |
| `~` + flags (`a` array, `d` dynamic) + `[ref]` (CSE area) + `=` + canonical formula | an array formula |

Undo/redo write the code back (`Session::restore_stored`) when it differs from what the cell holds: the entry's path without the
entry rules (no parse, no derived format: the step's style is put back after, as before), through the engine's
`CellInput` directly; a cell of a multi-cell array or data table is refused as an entry is. Numbers and formulas keep the lanes'
compression (digits two per byte; a filled formula predicted from the cell above/left), so the step sizes are unchanged (4.9 B per
cell on the bench). Not part of the code: a formula's `ca` attribute (recomputed by the engine) and cell metadata `strip_meta`
drops (the TS re-entry drops them too).

Tests: `tests/excel_m3.rs` `undo_restores_the_stored_content_as_excel` (Excel's 18 steps equal the open; the session replays
every step on the same file — Clear All, Clear Contents, Fill Down, one-cell Clear All — and every cell after its undo equals
Excel's: type, value bit for bit, formula, CSE area) and `undo_ts_rules_reenter_the_bar_text` (under `ts_strict` the Clear All
step differs exactly on A1 A2 A3 A4 A5 A6 A8 A9 A10 A12 A13 A14 A15 A18 A20 A21 A22 A23 A24 A26 C1 C3 C8 C6, Clear Contents on
A11 too); `tests/edit_hostile.rs` `excel_undo_restores_the_cells_exactly` (default rules, the 35 committed workbooks × 3 seeds × 30
random operations of every family: **1,659 steps** undone and redone, the content facet — value bits, text, formula text and kind,
style, existence — equal to the one before/after the step; the same test under the TS restore fails at its first AutoSum: the
formulas come back as dynamic arrays); `session::stored::tests` (20,000 random doubles, `-0`, subnormals, `f64::MAX` round trip
bit for bit; every code decodes).

Not measurable through COM (kept as built, the same rule): the undo of typing, of Paste and of Replace All (COM writes empty the
stack; the clipboard is forbidden). The rule is uniform: every step restores stored content.

Process note: the first `restore` run ran Fill Down over `A1:C30`, which includes part of the CSE array `C5:C6`; the Excel
process died there ("RPC server unavailable") — most likely on Excel's "cannot change part of an array" message, which may have
been shown as a modal window. The script now fills only column A and never clears one cell of the array.

### 2. The bulk path (`Engine::set_cells` split around the session's per-cell work)

`uo-calc` gained `Engine::set_cell_deferred(store, sheet, row, col, input, &mut DeferredMarks)` and
`Engine::mark_deferred(store, marks)`: `set_cells`' two halves, so the session can do its per-cell bookkeeping (strip, create,
styles) between the writes. A write next to the previous one grows its area instead of adding one (the marking queries the
union: the same formulas; 1M cells = a few areas, not 20 MB). Under Excel's rules every multi-cell operation already runs in a
`CalcBatch` (one calculation per operation); the batch now also holds the deferred marks, and `flush_batch` marks once before its
calculation. So Fill Down/Right, Clear, paste, Replace All, merge, AutoSum and the undo/redo of all of them write through the
deferred path; under the TS rules (`ts_recalc_per_cell`) nothing is batched and every write is `set_cell` as before. Equality:
`tests/stage5.rs` `set_cells_equals_set_cell` now alternates `set_cells` and the split path (the trace, changes, values bit for bit,
circular set equal to one `set_cell` per cell), plus every session test above.

The restore itself (`restore_stored`) compares a plain value with the store directly (no code built per cell when the engine
exists), looks the formula/owner records up once, and prunes a file-order sheet once per sheet instead of once per cell.

### Numbers (i5-14600KF shared with other agents, release, giant-1m `A1:CV10000` = 1M number cells; `examples/edit_bench.rs`
`UO_UNDO=1 UO_UNDO_OP=<n>`: one operation per process; before = HEAD's binary, after = this change, alternated in the same
minutes; minimum of 3 runs, ms)

| Operation (1M cells unless said) | Before: op / undo / redo | **After: op / undo / redo** | Excel: op / undo | SH5 record (other hour) |
|---|---|---|---|---|
| Fill Down | 766 / 470 / 485 | **642 / 209 / 227** | 111 / 62 | 640 / 389 / 401 |
| Clear All | 588 / 468 / 668 | **523 / 317 / 318** | 50 / 63 | 506 / 397–500 / 878–943 |
| Clear Contents | 583 / 480 / 653 | **507 / 317 / 311** | — | 896 / 687 / 946 |
| Bold | 636 / 154 / 172 | **584 / 62 / 78** | — | 1,092 / 270 / 281 |
| Replace All `5` → `6` (468,559 hits) | 599 / 229 / 244 | **542 / 105 / 116** | — (not observable) | 950 / 328 / 347 |
| Paste 100 × 100 | 20 / 7 / 6 | **19 / 4 / 5** | — | 34 / 28 / 29 |
| Fill Down 10,000 | 8 / 6 / 6 | **6 / 4 / 4** | — | 12 / 27 / 28 |

Undo of a 1M-cell Fill is now 3.4× Excel's (was 7.6× in the same hour), of a Clear All 5.0× (was 7.4×); the operations themselves
gain 5–16% (the deferred marking; the rest of their per-cell cost is the snapshots and the entry's bookkeeping). The step sizes are
unchanged (4.9 B per cell; 9.5 for Replace All). Peak live bytes are unchanged (28.5 MiB for the 1M-cell Fill/Clear) except Replace
All, 13.8 → 16.3 MiB (the deferred areas of scattered hits: one per row run). What is left per restored cell (≈ 0.2–0.3 µs): the
engine's `set_cell_unmarked` (a `Run` per call, the store write; into an empty cell also `ensure_cell`'s creation), the lanes'
decode, the style/existence pass of the step.

### Parity and tests

Debug, this worktree. `cargo test -p uo-xlsx --all-features --lib --tests`: **179 passed, 0 failed** (29 binaries). `edit_parity`
(`ts_strict`): **16,064 facets, 16,009 equal, 55 declared (C5b-5), 0 unexplained**, 800/800 call results; utop 880 = 725 + 142 + 11
(C5b-3) + 2; undo 880/880, redo 880/880 — unchanged. `edit_x1`: **216/216** non-SH1 steps, results 240/240. `excel_m3`: 18/18
(the two new ones included). `cargo test -p uo-calc --all-features`: **118 passed, 1 ignored** (`stage5` with the split path).
`cargo test -p uo-ffi`: every binary green except `sheet_abi::m1_every_export_leaves_nothing_ok_refused_or_cancelled` (a 5-byte
global leak, **pre-existing**: the same failure with this change's `uo-calc`/`uo-xlsx`/`uo-ffi` sources reverted to HEAD
69566390; the measured block opens an `.xls` the warm-up does not, so likely a lazily built table); the parity digests
(`tests/parity/sheet-native.tsv`) are **unchanged** (the edit script's undo/redo restores the same cells either way).
`dotnet test core/dotnet/UniversalOffice.Xlsx.Tests`: **38/38** (digests included). Wasm
(`cargo build -p uo-wasm --no-default-features --features sheet,sheet-edit,count --target wasm32-unknown-unknown --profile wasm`,
`node --expose-gc --test crates/uo-wasm/tests/sheet_edit.test.mjs`): **8/8** (M4 and M2 included). Lint: clippy `-D warnings
--no-deps` native (`uo-xlsx`, `uo-calc`, `uo-ffi`, `--all-targets --all-features`) and wasm32 (`uo-xlsx --all-features --lib`;
`uo-wasm --features sheet,sheet-edit`) clean; `float-casts.sh` (`CRATES="uo-xlsx uo-calc uo-ffi uo-wasm"`) and `grep-bans.sh` clean
(the code parse goes through `uo_jsnum::parse::to_number`); rustfmt clean on every touched file (the crates hold older unformatted
files, left as they were).

### Files

New: `crates/uo-xlsx/src/session/stored.rs`; `tests/oracle/excel-m3/in/undo-restore.xlsx`, `undo-restore.json`,
`results/restore.jsonl`. Changed: `uo-calc/src/engine/mod.rs` (`DeferredMarks`, `set_cell_deferred`, `mark_deferred`),
`uo-calc/tests/stage5.rs`; `uo-xlsx/src/rules.rs` (`ts_undo_reenters_text`), `src/session/{history,cell,excel,mod}.rs`,
`js/gen-excel-m3.mjs` (`RESTORE`, a `styles` option of `book()`), `tools/excel-m3.ps1` (mode `restore`), `tests/excel_m3.rs`,
`tests/edit_hostile.rs`, `examples/edit_bench.rs` (`UO_UNDO_OP`); `uo-ffi/src/sheet.rs`, `tests/sheet_abi.rs`;
`uo-wasm/src/sheet_edit.rs`, `js/sheet-editor.mjs`, `tests/sheet_edit.test.mjs`; `dotnet/UniversalOffice.Xlsx/{Model.cs,
XlsxWorkbook.cs, Native/SheetNative.cs}`, `UniversalOffice.Xlsx.Tests/FacadeTests.cs`; `docs/modules/uo-bindings.md` ("Undo history
caps"). Nothing in `sheet/` (the TS) changed; the shell's `rust-engine.ts` passes no caps (the defaults).

### What is left

1. Undo/redo of 1M cells is 3.4–5× Excel's: the engine's per-cell write (`Run` setup per `set_cell_unmarked`, a store insert per
   created cell) is now the floor; a store-level bulk insert of a column run would be the next lever (uo-calc).
2. The operations themselves stay 5–10× Excel's (Fill Down 642 vs 111 ms): the before/after snapshots and the entry's per-cell
   bookkeeping (`copy_text` of the same source per target, `sync_styles`, `absorb_changes` per cell) — not undo work.
3. Clear All / Clear Contents of a range holding a whole CSE array: Excel clears the array, the session refuses every cell of it
   (the TS rule of entries); the undo then has nothing to restore there. A separate Excel-rule gap. **Done**: section
   "Clearing whole arrays — Excel measured (as built)" (rule `ts_clear_refuses_arrays`).
4. A formula's `ca` attribute is not in the stored code (the engine recomputes volatility); cell metadata `strip_meta` drops on a
   rewrite (`cm`/`vm`) are not restored — the TS re-entry loses them too.
5. `sheet_abi` M1's 5-byte leak (pre-existing, above) belongs to whoever owns the `.xls`/calc lazy state.

### Process metrics

| Stage | Agent | Wall time | Notes |
|---|---|---|---|
| SH5 follow-ups (Excel measurement, stored-content undo, deferred marking, caps in FFI/C#/wasm, tests, record) | Opus 5.5 | ≈ 50 min wall (00:58–01:48, `date`), ≈ 110 tool calls | Builds in `core/target/sheet-perf` (warm). Excel: 2 runs of `restore` (the first lost the Excel process on a Fill Down over part of a CSE array — re-scoped). Parity rounds: 0 (the `ts_strict` replays equal at the first run). Rework: (1) array members coded `<` were skipped even when an entry had taken their place (hostile test, AutoSum over a spill) → emptied when they are not members now; (2) the hostile facet read formulas only once the engine existed → the engine is built up front; (3) the legacy formula compares with Excel's `Formula2`; (4) the deferred areas (20 MB per 1M cells) → coalesced; (5) a Bash heredoc broke twice on quotes (memory note) → the file tool; (6) the M1 leak traced to HEAD by reverting the three crates' sources (a diff saved, re-applied with `--include`). |

## Clearing whole arrays — Excel measured (as built) (2026-11-25, Opus 5.5)

SH5 follow-up 3: a Clear All / Clear Contents over a range holding a whole multi-cell CSE array. The frozen TS clears a range
cell by cell through the entry path, which refuses any cell of a multi-cell array ("You can't change part of an array"), so the
array stayed and the rest was cleared.

**Measurement** (Excel 365 pt-BR, build 20625; the "Excel oracle for the M3/M5 questions" rules: own invisible instance — the
script now records the Excel PIDs running before it starts and stops without touching anything if `New-Object` handed it one of
them —, alerts off, no clipboard, no screen capture, `tools/parallel/word-lock.mjs` with the default `TMP`). Mode `cleararrays` of
`tools/excel-m3.ps1`; `js/gen-excel-m3.mjs` writes `tests/oracle/excel-m3/in/clear-arrays.xlsx` and `clear-arrays.json`;
results `tests/oracle/excel-m3/results/cleararrays.jsonl`. The workbook: numbers in A1:B3, CSE arrays `{=A1:A2*2}` in C1:C2
(format `0.00`) and `{=A1:A3+B1:B3}` in E1:E3, constants G1 (`0.00`) and G2, a dynamic `=SEQUENCE(3)` spilling K1:K3, a
one-variable data table N10:O13 (results O11:O13, `{=TABLE(,M10)}`), and outside every range `H1 =SUM(C1:C2)+SUM(E1:E3)`,
`H2 =SUM(K1:K3)`, `H3 =SUM(O11:O13)`. Each step opens the file read-only, selects the range, runs the ribbon command through
`CommandBars.ExecuteMso` (`ClearAll`, `ClearContents` — the Delete key's command —, `ClearFormats`), reads 24 cells
(`Value2`, `Formula`, `Formula2`, `NumberFormat`, `CurrentArray`, `HasSpill`), runs `ExecuteMso("Undo")` and reads them again.
Every range holds each array it touches whole: an operation over part of one makes Excel raise its modal message and the COM
process dies.

| Range | What it holds | Clear All / Clear Contents (Excel) | Clear Formats | Undo |
|---|---|---|---|---|
| `C1:C2` | exactly the CSE array | the array is gone (C1:C2 empty; Contents keeps `0.00`); H1 72 → 66 | the format only; the array stays | everything back, bit for bit |
| `C1:D4` | the array and empty cells around it | the same | the same | back |
| `C1:E3` | two CSE arrays | both gone; H1 → 0 | formats only | back |
| `A1:G3` | both arrays among constants | everything cleared; H1 → 0 | formats only | back |
| `K1:K3`, `J1:L4` | the whole spill (anchor in the range) | the anchor and its spill gone; H2 → 0 | formats only, still spilling | back |
| `O11:O13`, `M10:O13` | the data table's results; the whole table | cleared (the results alone are allowed); H3 → 0 | formats only | back |

Every step's Undo list shows one "Limpar" step. **Not measurable**: a range holding only part of an array (the modal); Fill
Right of `B1:C2` (B1:B2 into the whole array C1:C2) through `ExecuteMso` lost the Excel process at the first try ("RPC server
unavailable", the same symptom as the Fill Down over part of an array in the `restore` run) — the step was taken out of the
script and Copy/Replace over a whole array were not tried after it. Fill, paste and Replace All over arrays keep the TS
behaviour (each array cell refused as an entry).

**The session before** (replayed on the same file): the dynamic spill, the data table (read without its formula: its results are
constants to the engine) and every Clear Formats already equalled Excel; the CSE arrays were kept by Clear All / Clear Contents
in the 8 steps over `C1:C2`, `C1:D4`, `C1:E3`, `A1:G3` (with H1), and the 3 Clear Contents over arrays alone left nothing to undo.

**Rule** `SheetRules::ts_clear_refuses_arrays` (on in `ts_strict()`; off = Excel, the default). Off, `Session::clear` (Clear All
and Clear Contents) sets `clear_scope` to its range for the operation; the entry's refusal of a multi-cell CSE array or data table
(`calc_edit`) lets an EMPTY write through when the array's whole area lies inside the scope. The anchor comes first in the
range's row-major walk, so the engine drops the array with it and the members are cleared as plain cells; the step snapshots
every cell before (the anchor's stored code `~a[C1:C2]=…`, the members `<`), so the undo writes the array back and the members
fill from it (`restore_stored`). The redo of a Clear All / Clear Contents step sets the same scope (the step's selection) so
`restore_stored` empties the array again instead of refusing it. Clear Formats does not touch contents. A range holding part of an array still refuses just
those cells (Excel refuses the whole operation; not measurable, kept).

**Tests** (`tests/excel_m3.rs`): `clearing_whole_arrays_as_excel` replays the 24 steps under the default rules — every cell after
the clear and after its undo equals Excel's (type and value bit for bit, the formula of the CSE/plain formula cells, the CSE
area, formatted or not), and a redo gives Excel's after-clear state again (Excel's redo itself not measured); `clearing_whole_arrays_ts_rules_keep_them` replays them under `ts_strict()`: the only differences are
the CSE cells and H1 after Clear All / Clear Contents over the four CSE ranges (and "nothing to undo"), exactly those 8 steps.
`undo_restores_the_stored_content_as_excel` (its Clear All / Clear Contents of `A1:C30` now clears the CSE array C5:C6 too)
stays equal to Excel.

**Parity**: `ts_strict()` replays unchanged — `edit_parity` 16,064 facets, 16,009 equal, 55 declared C5b-5, 0 unexplained;
`edit_x1` equal; `edit_hostile` green.

### Files

`src/rules.rs` (`ts_clear_refuses_arrays`), `src/session/mod.rs` (`clear_scope`), `src/session/ops.rs` (`clear`),
`src/session/cell.rs` (the refusal, `in_clear_scope`), `src/session/stored.rs` and `src/session/history.rs` (the redo),
`tools/excel-m3.ps1` (mode `cleararrays`, the PID guard), `js/gen-excel-m3.mjs`
(`CLEAR_ARRAYS`, `book({ dyn })`), `tests/oracle/excel-m3/{clear-arrays.json,in/clear-arrays.xlsx,results/cleararrays.jsonl}`,
`tests/excel_m3.rs`.

### What is left

1. A clear over part of an array: Excel refuses the whole operation with its message; the session clears the other cells.
   Not measurable through COM without the modal (an interactive check by hand would settle it).
2. Fill / paste / Replace All over a whole CSE array: not measured (the Fill Right try killed Excel); the TS refusal stays.
3. Data tables: Excel writes `<f t="dataTable" …/>` without text, which the engine skips (`formula_of`: empty text = no
   formula), so the results are constants and clear as Excel's. A hand-made `<f t="dataTable">` WITH text loads as a formula
   record without an area (`areas` holds CSE ones only), and a clear still refuses its anchor.

## Export (as built) (2026-11-25, Opus 5.5)

The last Sheet TS code without a Rust counterpart: the exporters of `sheet-core/src/export` (CSV/TSV, ODS, SpreadsheetML
2003) and the converter's `xlsx/` behind its adapters (HTML, Markdown, PDF). Feature `export` of `uo-xlsx` (`read` +
`uo-pdf` + `uo-fonts`), module `src/export/`; a `.xls` input is accepted when `xls` is also on. Opt-in: no viewer or editor
wasm enables it (see "Wasm"). Behaviour source: the frozen TS `clickcompliance-docx` (`6c69a5a9`, `dist` built), whose
`@universal-office/converter` resolves to `converter/packages/converter` (the same `xlsx/` code as `vendor/office-converter`
but for the package scope of its imports).

### Inventory (TS → Rust)

| TS (lines) | Rust |
|---|---|
| `export/model.ts` (285; the converter's `xlsx/model.ts` is the same file over `sheets-processing`): `loadModel`, `selectSheets`, `displayValue`, `buildGrid`, `colWidthPx(s)`, `rowHeightsPt`, `hiddenCols/Rows`, `fillColor` | `export/model.rs`: `select_sheets` (loads the sheets, decodes every shared string), `for_each_row` (the TS `ws.rows`), `TsCell` + `ts_cell`/`ref_pos` (the TS `Cell` from the store), `Ctx::display`, `build_grid` + `Grid`/`GridRow`/`MergeIndex`, `col_width_px`, `col_widths_px`, `row_heights_pt`, `hidden_cols/rows`, `fill_color` |
| `export/cellvalue.ts` (96): `isDateTimeCode`, `effectiveCode`, `typedValue`, `isoDate/DateTime/Duration` | `export/cellvalue.rs` (`is_date_time_code` over UTF-16 units, the four regexes by hand), `Ctx::code`/`Ctx::typed` in `model.rs` |
| `export/csv.ts` (53) | `export/csv.rs` |
| `export/ods.ts` (235) | `export/ods.rs` |
| `export/xml2003.ts` (175) | `export/xml2003.rs` |
| converter `xlsx/html.ts` (131), `xlsx/markdown.ts` (70) | `export/html.rs`, `export/markdown.rs` |
| converter `xlsx/pdf.ts` (303) | `export/pdf.rs` over `uo-pdf` (`PdfDocument`, `PageWriter::{fill_rect, line, encode, glyphs}`) |
| converter `xlsx/sfnt.ts` (137, `TtfProgram`) | `uo_fonts::FontProgram` (already its port, G6 of uo-fonts) |
| converter `pdf-writer/` (660: an older copy of docx-layout's) | `uo-pdf` (the port of the newer copy; EX-3) |
| `export/{html,markdown,pdf}.ts` adapters, `index.ts` | `export/mod.rs` (`open`, `to_csv`, `to_tsv`, `to_ods`, `to_xml2003`, `to_html`, `to_markdown`, `to_pdf`, options, `ExportError`) |

API: `export::open(bytes, ReadLimits, SheetRules) -> Book` (a `.xls` through the C2 converter, as `openSpreadsheet`), then
`to_*(&mut Book, &Options)`. `ExportOptions { sheet: SheetChoice (Default | Index(f64) | Name), locale: Option<FormatLocale>
(None = pt-BR), limits: ExportLimits { max_grid_cells } }`; `CsvOptions.delimiter`, `HtmlOptions.full_document`,
`PdfOptions { fonts: Vec<PdfFont>, margin_pt }`. Errors are typed (`NoSheets`, `SheetIndex`, `SheetName`, `NoPart`,
`BadReference`, `NoFonts`, `Font`, `Limit`, `Read`, `Xls`, `Pdf`, `Zip`): the TS throws an `Error` for the same cases.

### Decisions (declared)

| # | Decision | Why |
|---|---|---|
| EX-1 | **One reader and one formatter for every format.** The converter's HTML/Markdown/PDF read and format through `sheets-processing`, an OLDER copy of `sheet-core`'s reader and number formatter. The port reads with `Book` and formats with `uo-numfmt` (the `sheet-core`/`@universal-office/charts` engine, measured against Excel pt-BR). The replay reference runs the converter's own code with `@universal-office/sheets-processing` resolved to `sheet-core/dist/core.js` (a Node module hook in `capture-export.mjs`; nothing in the frozen tree is edited). What the older engine changes is counted by `--raw` + `--compare` (below): theme tints rounded the old way (`#ffa366` vs Excel's `#ffa466`), serials before 1900-03-01 (`30/12/1899`, and off by one day, vs Excel's `00/01/1900`, `15/01/1900`), a pattern fill without `fgColor` (no colour vs the resolved `#000000`). | The SKILL replaces the vendor converter by Rust; two engines for one product would be a finding; the older engine's outputs are not Excel's. |
| EX-2 | **A `.xls` through every format.** The converter's `XlsxPackage.load` refuses a `.xls` (HTML/Markdown/PDF throw); `sheet-core`'s `openSpreadsheet` (CSV/TSV/ODS/SpreadsheetML) converts it. The port converts for all seven. Declared replay class (132 facets: the 14 `.xls` of the corpus × the HTML/MD/PDF variants). | The same input works for every format. |
| EX-3 | **PDF through `uo-pdf`.** The converter carries an older `pdf-writer`: the same content-stream operators and number format (`fmt`), the same Type0/CIDFontType2 font objects, the same TrueType subsetter (`subsetTrueType` with the default table set = the `uo-fonts` subset), but another object ORDER (it allocates the content stream before its page; `uo-pdf` allocates the pages first) and fflate's zlib vs `miniz_oxide`. Its `fmt` also writes `NaN`/`Infinity`/exponents where `uo-pdf` writes `0`/±1e9 (a malformed colour or width only; none in the corpus). Comparison: "Comparison per format". | A second PDF writer would duplicate `uo-pdf`; byte equality is impossible with another deflater anyway. |
| EX-4 | **The dense grid is a lookup.** `buildGrid` makes `rowCount × colCount` arrays and a map entry per merged cell; the port walks the store row by row (`for_each_row` in 4,096-row bands; a grid row's cells by `Store::each` on that row), finds merges with a sweep over the rows (`MergeIndex`: the last merge in list order wins, as the TS map), and builds a sparse map only for a sheet whose positions are not the store's (a file order or a `<c r>` naming another row: TS rules only). | giant-1m: 1M × 10 cells never exist as objects (memory in "Benchmarks"). |
| EX-5 | **Limits.** `ExportLimits::max_grid_cells` (2^28 by default; the C ABI uses 2^24 for untrusted input) bounds the walk of the dense formats (CSV/TSV, ODS, HTML, Markdown, PDF: rows × columns, merges included): a merge `A1:XFD1048576` is `Limit` instead of 17 billion cells (the TS runs out of memory or hangs). A numeric cell's `####` fill past V8's string limit is `Limit` (the TS throws `RangeError`). SpreadsheetML walks only existing cells and is not capped. | Untrusted input (stage-4 security). |
| EX-6 | **Text.** Outputs are UTF-8 Rust strings; a lone surrogate of a cell becomes U+FFFD, as `TextEncoder`/`Buffer.from` writes the TS string (the capture digests UTF-8 bytes on both sides). The PDF iterates code points over the UTF-16 text (a lone surrogate is its own code point, as `for (const ch of text)`). `is_date_time_code` works on UTF-16 units (`\.` removes one unit) with ASCII case folding (the JS `i` flag without `u`). | Same bytes as the TS. |
| EX-7 | **Reading rules.** `export::open` takes `SheetRules`: the default reads a malformed sheet as Excel repairs it; the replays use `ts_strict()` (the TS keeps duplicates and out-of-order rows; the exporters then follow the TS model's file order). | The `SheetRules` pattern of C1–C5. |
| EX-8 | **ODS container.** `uo_opc::zip::write` with `mimetype` first and stored, the rest deflated by `miniz_oxide` (fflate in the TS): compared entry by entry (names, order, decompressed bytes); the compressed sizes differ (demo: 1,370 vs 1,360 B). | `uo-opc` deflate decision G2. |
| EX-9 | **Output assembly in place.** ODS `content.xml` and the SpreadsheetML document put their head (automatic styles / `<Styles>`, known only after the body) in front of the body with `insert_str` instead of a second buffer: giant-1m ODS peak 417 → 212 MiB, SpreadsheetML 134 → 91 MiB. | M3. |

Not changed from the TS (no Excel measurement run here; listed in "Left"): booleans are `VERDADEIRO`/`FALSO` and the HTML
document is `lang="pt-BR"` whatever the locale; the PDF is the converter's grid pagination, not Excel's print layout.

### Comparison per format

- CSV, TSV, SpreadsheetML, HTML, Markdown: the UTF-8 bytes (`len:sha256[0..32]`), byte-exact.
- ODS: `name\tsize\tsha256` of every entry in central-directory order (names, order and decompressed bytes exact).
- PDF: the CANONICAL form, the same procedure in `capture-export.mjs` (`pdfCanon`) and `tests/export_parity.rs`
  (`canon_pdf`): the objects through the xref; streams inflated, `/Filter /FlateDecode` and `/Length` dropped from the
  dictionary, runs of white space collapsed; objects renumbered in breadth-first order of first reference from `/Root`
  (references in text order); one line per object with its dictionary/body (references as `#n`), a stream adding its
  length and sha256 and, unless it is a font program (`/Length1`), its whole text. So the page tree, the MediaBoxes, the
  resources, every content stream byte for byte, the font objects (`/W`, descriptor, ToUnicode) and the subset font
  programs (digest) are equal; only object numbers and the deflate bytes may differ.
- Errors: the class (`err:index`, `err:name`, `err:nosheets`, `err:ref`, `err:nofont`, `err:read`, …).

### Parity (captures `js/capture-export.mjs`, Windows Node 24.15; replay `tests/export_parity.rs`)

Capture sources: (1) `sheet/samples` + the committed corpus of C1a–C4 (`workbooks/{x1,cf1,dr1,paint1,xls}`); (2) the
seeded generator `x1-big` (400 workbooks, big set); (3) traps, `js/lib/gen-export.mjs` → `workbooks/export/` (CSV quoting
and every escape; non-canonical `<v>` texts `1.50`, ` 7`, `12abc`, `0x10`, `-0`, `1E21`, `Infinity`, 2^53+1, denormals,
17 digits; lone surrogates, astral text; every typed kind, `t="d"`, raw `s` = NaN/-1/1.5; fonts, fills (solid, gradient,
patterns), borders of every style, alignments, wrap; merges reversed, overlapping, beyond the data, invalid; hidden rows
and columns, heights, `defaultColWidth`/`baseColWidth`, 75 rows over several pages, a landscape sheet, overflowing text,
`####`; sheet states, `activeTab` on a hidden sheet, all sheets hidden, an empty workbook; the 1904 system; duplicates,
rows out of order and a `<c r>` naming another row); (4) the calls of the TS test suite `sheet-core/test/export/*.test.ts`
(`js/record-export-tests.mjs`: vitest with the export module aliased to a recorder; 36 calls, their 12 synthetic workbooks
in `workbooks/export-tests/`, the PDF fonts replayed on Liberation Sans faces: the test machine's Aptos bytes are never
stored). Options per workbook: every format by default; CSV `;`/`,`/a custom en locale/each sheet (up to 4); ODS and
SpreadsheetML each sheet and the en locale; HTML full document and each sheet; Markdown each sheet and en; PDF with the
four Carlito faces and with Liberation Sans alone + margin 18 + sheet 0; a missing sheet name, an index out of range, the
PDF without fonts.

| Set | Workbooks | Facets equal | Declared | Unexplained |
|---|---|---|---|---|
| CI (`tests/captures/sheet-export.capture`, committed) | 128 + 36 test calls | 3,205 | 132 (EX-2) | 0 |
| big (`capture-export.mjs --big`, `core/target/sheet-cap`; `UO_XLSX_BIG=1`, release) | 400 `x1-big` + giant-200k + giant-1m (giant-1m PDF: 293 MB of canonical text) | 12,576 | 0 | 0 |

The first replay was clean: 0 port rounds. EX-1 measured (`--raw` + `--compare`, the converter as shipped vs the
reference): CI 197 HTML, 149 Markdown and 76 PDF facets differ (of 1,474 HTML/MD/PDF facets); big 1,946 HTML, 1,941
Markdown, 789 PDF (the generator puts number formats, theme colours and early serials in nearly every workbook).

### Memory (`tests/export_memory.rs`, release, counting allocator)

- **M1**: every format on 72 workbooks (x1, the traps, the `.xls`, paint1, five samples: 504 exports) and the refusals
  (a missing sheet, an index, no fonts, an invalid merge, a truncated package, a grid limit of 3 cells) leave nothing once
  the output is dropped and `uo_numfmt::clear_caches()` ran (after one warm-up pass over the same files: the one-time
  statics of the locale tables and of the `.xls` converter).
- **M2**: 210 exports of showcase (the seven formats in turn), sampled every 10: flat after 3 samples (tolerance 0).
- **M3** (MB allocated / peak above start, open + export; `UO_XLSX_BIG=1` for the giants):

| Workbook | CSV | ODS | SpreadsheetML | HTML (full) | Markdown | PDF (3 Carlito faces) |
|---|---|---|---|---|---|---|
| demo | 0.30 / 0.17 | 0.64 / 0.38 | 0.31 / 0.17 | 0.31 / 0.17 | 0.30 / 0.17 | 1.12 / 0.53 |
| showcase | 0.56 / 0.23 | 2.96 / 0.57 | 2.56 / 0.32 | 2.56 / 0.32 | 2.49 / 0.32 | 3.90 / 0.69 |
| giant-200k | 43.5 / 5.2 | 126.6 / 31.1 | 99.7 / 26.2 | 101.4 / 16.5 | 71.4 / 5.2 | 383.8 / 13.4 |
| giant-1m | 134.9 / 15.8 | 693.5 / 222.8 | 324.7 / 95.4 | 367.6 / 60.9 | 246.3 / 24.2 | 1,793 / 49.3 |

M4 (the buffer loops) and M1 of the C ABI are in `uo-ffi` `tests/sheet_export_abi.rs` (`uo-bindings.md`). No cache of its
own (M5): the formatter's parse cache is `uo-numfmt`'s.

### Security

`tests/export_hostile.rs`: a merge over the whole sheet is `Limit` for the six dense formats (SpreadsheetML: a small
output), a merge to row 999,999,999,999 likewise; 144 damaged workbooks (truncated, bit-flipped; x1, traps, `.xls`) × 7
formats × both reading rules = 2,016 exports: 510 exported, 1,506 refused, no panic; a font that is not TrueType is `Font`.
Fuzz target `xlsx_export` (`core/fuzz/src/xlsx_export.rs`: byte 0 the format, byte 1 the package or one XML part as
`xlsx_read`, bit 7 the TS rules; grid cap 2^18; the PDF with a font built in code; seeds = `xlsx_read`'s under each format
byte, 890): the stable fallback driver ran 2,123,650 executions in 90 s, 0 crashes (libFuzzer not run here). The fuzz crate
did not compile at HEAD (`ParseOptions::ts_table_colon`, added by `eae7786f`, was missing in `fuzz/src/calc.rs`): fixed,
the `formula_parse` target reads it from flag bit 16.

### Benchmarks (i5-14600KF, Windows, one process per workbook × format × side, min of 5 runs (giants 3), open + export)

TS: the frozen `sheet-core/export` with the converter over `sheet-core` (`js/bench-export.mjs`), peak RSS of the process
over its RSS before the first run. Rust: `examples/export_bench.rs` (release), peak of the counting allocator above the
start (the heap; RSS adds the binary and the runtime, a few MB).

| Workbook | Format | TS ms | Rust ms | × | TS peak RSS MiB | Rust peak heap MiB |
|---|---|---|---|---|---|---|
| demo | CSV / ODS / XML / HTML / MD / PDF | 0.94 / 1.49 / 0.91 / 0.95 / 0.91 / 4.21 | 0.26 / 0.40 / 0.25 / 0.25 / 0.24 / 2.07 | 2.0–3.8 | 3.3–11.6 | 0.2–0.5 |
| showcase | CSV / ODS / XML / HTML / MD / PDF | 2.11 / 5.26 / 3.35 / 4.13 / 3.71 / 10.27 | 0.49 / 1.66 / 1.34 / 1.36 / 1.37 / 4.67 | 2.2–4.3 | 5.3–24.3 | 0.2–0.7 |
| giant-200k | CSV | 394 | 127 | 3.1 | 494 | 5.0 |
| giant-200k | ODS | 709 | 240 | 3.0 | 589 | 29.6 |
| giant-200k | SpreadsheetML | 289 | 120 | 2.4 | 525 | 25.0 |
| giant-200k | HTML | 447 | 157 | 2.8 | 534 | 15.6 |
| giant-200k | Markdown | 396 | 195 | 2.0 | 500 | 5.0 |
| giant-200k | PDF | 2,240 | 959 | 2.3 | 695 | 12.5 |
| giant-1m | CSV | 1,882 | 558 | 3.4 | 1,846 | 15.0 |
| giant-1m | ODS | 3,480 | 975 | 3.6 | 1,365 | 212.4 |
| giant-1m | SpreadsheetML | 1,247 | 452 | 2.8 | 2,000 | 91.0 |
| giant-1m | HTML | 2,149 | 675 | 3.2 | 2,013 | 57.6 |
| giant-1m | Markdown | 2,059 | 894 | 2.3 | 1,881 | 23.0 |
| giant-1m | PDF | 16,802 | 4,229 | 4.0 | 2,935 | 47.1 |

(TSV equals CSV within 2%. The ODS and SpreadsheetML Rust rows are after EX-9; before it ODS took 250/1,015 ms and peaked
at 70.6/417 MiB. One vitest run overlapped the giant-1m rows for a few seconds.)

### Wasm

`uo-sheet.wasm` (`cargo build -p uo-wasm --features sheet --target wasm32-unknown-unknown --profile wasm`) built before the
change (the manifests and `lib.rs` of HEAD) and after: identical bytes, 3,877,631 B raw, 1,384,823 B gzip -9, sha256
`96ced214…3c64302d92`. The default `uo-xlsx` build (the grid-xlsx writer) does not compile the module. The wasm exposure is
its own module since: `uo-sheet-export.wasm` (`uo-wasm` feature `sheet-export`), record `uo-bindings.md` "Sheet export in the
browser (as built)".

### Bindings

C ABI `uo_xlsx_export` (`uo-ffi` `src/sheet_export.rs`: one call, bytes → bytes, a format code, `UoXlsxExportOptions`
versioned by size) and the C# `XlsxExport` (`ToCsv/ToTsv/ToOds/ToXml2003/ToHtml/ToMarkdown/ToPdf`): `uo-bindings.md`
"Sheet .NET facade", "Exporters", with the mapping of the old C#-only `dotnet/src/UniversalOffice.Xlsx/Export` classes.

### Files

`crates/uo-xlsx/{Cargo.toml (feature export, example), src/lib.rs, src/export/{mod,model,cellvalue,csv,ods,xml2003,html,markdown,pdf}.rs,
tests/{export_parity,export_memory,export_hostile}.rs, examples/export_bench.rs, js/{capture-export,bench-export,record-export-tests}.mjs,
js/lib/gen-export.mjs, tests/captures/{sheet-export.capture,sheet-export.side.gz,workbooks/export/,workbooks/export-tests/}}`;
`crates/uo-ffi/{Cargo.toml, src/lib.rs, src/sheet.rs (helpers pub(crate)), src/sheet_export.rs, tests/sheet_export_abi.rs,
tests/parity/sheet-export-native.tsv}`; `dotnet/UniversalOffice.Xlsx/{Native/SheetNative.cs, XlsxExport.cs}`,
`dotnet/UniversalOffice.Xlsx.Tests/ExportTests.cs`; `fuzz/{Cargo.toml, src/lib.rs, src/xlsx_export.rs, src/bin/seed.rs,
src/calc.rs, fuzz_targets/xlsx_export.rs}`; `docs/modules/{uo-xlsx,uo-bindings}.md`.

### Left

1. ~~Excel's print layout for the PDF~~: built and measured, section "Print pagination — Excel measured (as built)" (the
   default of `to_pdf`; this section's PDF is `Pagination::Converter`).
2. ~~Wasm exposure of the exporters~~: built, `uo-sheet-export.wasm` (`uo-wasm` feature `sheet-export`, lazily loaded by
   `<universal-sheet engine="rust">` on the first export, 1.61 MB gzip; 540 cases byte-equal to this module's native output;
   `uo-bindings.md` "Sheet export in the browser (as built)").
3. **Locale of the booleans and of the HTML `lang`**: `VERDADEIRO`/`FALSO` and `lang="pt-BR"` whatever `locale` (as the
   TS); Excel writes the booleans of its UI language. Measure Excel's `SaveAs` xlCSV/xlCSVUTF8 under en-US before changing.
4. **Streaming ODS/SpreadsheetML**: the document is held whole once (212 MiB for giant-1m ODS); the head is known only after
   the body, so streaming needs a first pass for the automatic styles.
5. **Export of an edited session** without saving first: in the browser ~~done~~ as the TS does it — the element exports
   `saveXlsx()`, which with `engine="rust"` is the editor session's in-memory save (206 ms on giant-1m), and the export module
   reads those bytes (`uo-bindings.md` "Sheet export in the browser", "The live session"; a direct session → exporter path inside
   one module was not built). The C# facade likewise exports bytes (`XlsxWorkbook.Save()` then `XlsxExport`).
6. The PDF allocates 1.8 GB over giant-1m (peak 49 MB): a `GridRow` and its texts per page row; reuse the buffers if it
   matters.

### Process metrics

Orchestrator (Opus): reading the TS and the Rust it reuses (≈ 40 min), the module (≈ 50 min; clippy-clean after 6 lint
fixes), captures + replay (≈ 30 min; the first replay had 0 mismatches), memory/hostile/fuzz/bench/wasm/record (≈ 70 min).
Bindings (C ABI + C# + `uo-bindings.md`) by one Sonnet agent in parallel (≈ 13 min); one correction after review: it
documented ODS as uncapped, but ODS is dense and refuses the whole-sheet merge (its test and the doc fixed).

## Print pagination — Excel measured (as built) (2026-11-25, Opus 5.5)

The Sheet PDF now prints as Excel does (`slides-sheet-port-plan.md` §9: "print pagination exists nowhere in the TS; its own
item with an Excel PDF oracle"). `export::to_pdf` takes `PdfOptions.pagination`: **`Pagination::Excel` (the default)** = the
page setup of each sheet in Excel's printer geometry; `Pagination::Converter` = the converter's A4 grid of "Export (as
built)", which `export_parity` (the TS replay) now asks for explicitly. Inputs that are not in the workbook are
`PdfOptions.print: PrintOptions { now, file_name, file_path, default_margins, default_paper, max_pages }`. Code:
`src/export/print.rs` (plans, layout, paint), `print_setup.rs` (the page setup, print areas/titles, paper sizes),
`print_metrics.rs` (the printer metrics); feature `export` now also turns on `grid` (the screen MDW and row tables).

### Oracle

- **Excel 365** 16.0 build 20625, pt-BR UI (lang 1046), its own invisible instance through `tools/parallel/word-lock.mjs`
  (`tools/excel-print.ps1`: strict open, `PageSetup` and `HPageBreaks`/`VPageBreaks` as Excel read them,
  `Workbook.ExportAsFixedFormat(0, …)` and, with `-PerSheet`, `Worksheet.ExportAsFixedFormat` per visible sheet).
  **Printer: "Microsoft Print to PDF"** (`ActivePrinter` "Microsoft Print to PDF em Ne00:", already the Windows default;
  the registry `Device` value was read before and after every run: unchanged). It was not changed, so no other printer was
  measured: the geometry below is that printer's (600 dpi); another printer's resolution and printable area would move it
  (left).
- **Cases** (`js/gen-print.mjs` → `tests/oracle/excel-print/in/*.xlsx`: 90 synthetic workbooks, and 7 real ones by repository
  path in `samples.json`: `sheet/samples` demo, showcase, smoke, gaps-smoke, merge-smoke and the exporter traps ex-layout,
  ex-sheets; the generated x1/paint1/dr1 corpus and the other traps need Excel's repair and were left out): paper sizes and
  orientations, margins, no page setup, scale 10–400, fit 1×1 / 1×auto / auto×1 / 2×3 / small / without the attributes /
  with a manual break, page order, first page number, print areas (one, three, beyond the data), titles (rows,
  rows+columns, with an area), manual breaks (inside, mixed with automatic, outside the range), headers/footers (every
  code, styles, multi-line, odd/even/first, first only, scaled/unscaled, aligned/unaligned, tall), hidden rows/columns,
  merges across a break, overflow across a break, the printed range (formatted empty cell, border only, row/column style,
  custom height, sparse), fonts/alignment/wrap/numbers, `####`, several sheets with a hidden one, an empty sheet,
  black-and-white/draft, and 25 calibration workbooks (`cal-*`: 20 column widths and 20 row heights per Normal font;
  `nf-*`: 20 Normal fonts/sizes of 11 families).
- **Geometry** (`tools/pdf-geom.py`, pdfminer.six over the PDFs in `core/target/excel-print/`): per page the media box and
  every text run (the glyphs of one text object on one baseline: text, origin x, baseline from the top, size). Excel's
  PDFs embed Calibri/Aptos and are never stored: `tools/build-print-oracle.py` keeps the visible runs (origin on the page,
  non-blank; a page of more than 250 runs keeps its count and a sample: the first and last 100, every 25th) in
  `tests/oracle/excel-print/excel.tsv.gz` (139 KB; 97 cases, 85,795 lines).
- **Replay** (`tests/excel_print.rs`): `export::printed_pages` (the runs the PDF paints, `#[doc(hidden)]`) with the fonts
  Carlito, Liberation Sans, Liberation Serif and Caladea (4 faces each), `now` = the time Excel printed `&D`/`&T` with,
  `file_name`/`file_path` = Excel's. **Equal** = the same page count, page sizes to 0.01 pt, the same number of visible runs
  per page, and every stored run found with the same text at |dx|, |dy| ≤ **0.5 pt** and the same size (±0.05). The
  tolerance: Excel's column edges carry a ±0.5-dot (0.06 pt) fraction we do not reproduce (below) and GDI's hinted advances
  differ from the linear ones by up to a dot per glyph; 0.5 pt (4 dots) covers both on a page of dozens of columns, while a
  wrong rule (a padding, a row height, a break) moves runs by 8 dots (0.96 pt) or more. The Rust PDF paints exactly the
  plan: `pdf-geom.py` over all 97 Rust PDFs gives the plan's runs (478 pages; 2 runs differ by the 0.1 pt rounding of the
  extraction).

| Set | Cases | Equal | Declared | Unexplained | Runs compared (equal cases) | Worst deviation |
|---|---|---|---|---|---|---|
| synthetic + calibration + real | 97 | 84 | 13 | 0 | 35,190 | 0.48 pt |

Declared (`DECLARED` in the test; each still differs, the test fails when one becomes equal):

| Case | Cause |
|---|---|
| papers, letter-land, land-nopaper | printer: "Microsoft Print to PDF" prints Letter (paperSize 1, also the default of a `<pageSetup>` without paperSize) on an **A4 page with the Letter layout scaled** (×0.9457); the pagination (rows/columns per page) is Letter's and equal; we write a real Letter page |
| fonts, overflow | Aptos Narrow (the theme-less minor font) has no metric-compatible open font: right/centred and overflowing texts move (their `*-cal` twins in Calibri are equal) |
| hf-styles | Excel writes "a&B" for `a&&b`; the bold-italic Aptos Narrow of `&"-,Bold Italic"` substituted |
| hf-codes | the Arial Bold 14 header: GDI's VDMX ascent (+6 dots = 0.72 pt) |
| numbers-hash, s-smoke | General numbers in narrow columns: Excel shortens the decimals before `####` (1.5 → "2"); the position of the hashes |
| s-showcase | charts are not painted (one page less); wrapped text in a merged cell. **Since "Drawings on paper"**: its charts print and the page count is Excel's; left: booleans and errors centred by Excel, date/time texts 2–6 pt off, the wrapped merged text |
| s-gaps-smoke | rich-text runs are painted as one run (their sizes and the row fit) |
| cal-calibri16 | a 55.7-character column of a 16 pt Normal font: 6 dots of Excel's column fraction |
| s-demo | an accounting format: GDI advances of the padded number (0.56 pt) |

### Excel facts (measured; one line each)

- Excel's PDF export lays out in **printer dots** (600 dpi on "Microsoft Print to PDF"), written as multiples of 0.12 pt;
  ISO pages are rounded to the dot (A4 = 4961 × 7016 dots = 595.32 × 841.92 pt; A3, A5, A6, B5 JIS likewise).
- A sheet **without `<pageSetup>`** prints on the printer's paper (A4 here); a `<pageSetup>` **without `paperSize`** is Letter.
- **Without `<pageMargins>`** Excel pt-BR uses 1.3 cm sides, 2 cm top/bottom, 0.8 cm header/footer (36.85/56.69/22.68 pt).
- A font prints at **em = round(size · 600 · zoom / 72) dots** (11 pt → 92 dots = 11.04 pt; 8 pt → 67 = 8.04 pt).
- **Column width** = screen px × MDWp / MDWs, MDWp = round(em × largest digit advance / unitsPerEm) (Calibri 11 → 47 dots;
  15 families/sizes); Excel's edges carry a further ±0.5-dot fraction.
- **Default row** = round(winAscent·em/upem) + round(winDescent·em/upem) + round(extLeading·em/upem) + **8 dots** (Calibri
  8–20, Cambria, Verdana, Tahoma, Liberation Sans exact; VDMX-hinted fonts: Arial ±1 at 10/11 pt, Times New Roman +2/+3,
  Segoe UI +6 (all in the descent), Courier New −6, Aptos/Aptos Narrow +1).
- A **custom row** of `ht` pt prints floor(ht · 4/3 · rowP / rowS) dots (rowS = the screen default row px); an
  **automatic row** prints its screen auto-fit px the same way (Calibri 20 in an Aptos Narrow 11 sheet: 35 px → 222 dots).
- **Scale and fit**: the grid is laid out at 100 % and scaled linearly (rows rounded, columns a whole number of dots, up),
  the fonts are created at the zoomed em; the fit zoom = min over the dimensions asked of floor(100 · printable · N /
  total at 100 %), 10–100; fit with an automatic height honours a manual break.
- A page band ends when its rows + **8 dots** pass the printable height (columns likewise).
- **Cell text**: left x = column + ceil(MDWp(cell font)/4) + 8; right = column end − ceil(MDWp/4) − width; centre = middle
  + 8; widths are whole-dot GDI advances (Excel's PDF fits each glyph with `Tc`).
- **Bottom-aligned baseline** = row bottom − the row's largest descent − 1 at 100 %; at another zoom the font's row from the
  top (top + rowP(em) − descent − 1); top-aligned = top + 8 + ascent − 1.
- **Centring** places a block 16 dots wider than the columns/rows.
- **Headings**: the row-number column is 3 digits × MDWp + 32 dots wide (with 2 or 3-digit rows alike), the letter row a
  default row; the labels centred + 8 dots.
- Gridlines sit 4.5 dots inside each edge, 1 dot wide (plus an 8-dot frame); a **thin border prints 8 dots wide**.
- **Printed range without a print area** = A1 to the last cell with a value or a visible fill/border, merged areas whole;
  row/column styles and custom heights do not extend it; **trailing empty pages are dropped**, empty pages between printed
  ones are kept; a print area prints all its pages (empty or not).
- Several print areas → each on its own pages, in order; `&N` counts them all.
- **Print titles** repeat on a page whose band starts after them (they count in the band's height).
- `<brk id>` = the last row/column of its page; only `man="1"` breaks count.
- **Page numbers** continue across the sheets of a workbook export; `firstPageNumber` restarts them; `&N` = the pages of
  the whole export (of the sheet when one sheet is exported): "Page 7 of 2" is Excel's.
- `differentFirst` = the first page of each sheet; odd/even by page number.
- **Header/footer**: the first baseline = header margin + ascent; a section of **one line and one run** is drawn 8 dots in
  (x and y; a size code alone keeps it so, a font/style code that splits the text does not); a footer's last baseline =
  page − footer margin − (lineH − ascent) − 7 (plain) / + 1; lines spaced by the row height; `alignWithMargins="0"` =
  0.75 in from the edges; `scaleWithDoc="0"` keeps them at 100 %.
- `&"-,…"` is the theme's minor font (Aptos Narrow without a theme part); a `<scheme val="minor"/>` font of a package without
  a theme part prints in **Aptos Narrow** (cells too).
- Header super/subscript: em × 2/3, raised em/2, lowered em/5; after an italic run ≈ 0.2 em of overhang.
- `&D` = dd/mm/yyyy, `&T` = hh:mm (pt-BR).
- Hidden sheets are skipped, **except the active tab** (printed with `state="hidden"`).
- A cell text that overflows into another page's columns is drawn there, clipped.

### Decisions (declared)

| # | Decision | Why |
|---|---|---|
| PR-1 | **Excel is the default** pagination; the converter's grid stays behind `Pagination::Converter`, which the TS replay (`export_parity`), the benchmark against the TS and the native digest rows use. | The target is Excel; the replay stays at 0 unexplained. |
| PR-2 | **The printer is "Microsoft Print to PDF" at 600 dpi**, fixed: no printable-area input. Its Letter → A4 scaling is NOT reproduced (we write Letter). | One printer measured; the scaling is a driver quirk, not Excel's layout. |
| PR-3 | **Font metrics**: a table of the families Excel prints with (`print_metrics.rs` `KNOWN`: upem, digit advance, win ascent/descent, external leading, measured corrections; numbers only) and `ROW_FIXES` for the measured VDMX sizes; another family takes the caller font's metrics. Text widths come from the caller fonts (whole dots per glyph). | No proprietary font file; the open substitutes have the same advances (Carlito, Liberation, Caladea). |
| PR-4 | **The pages of every sheet are planned first** (bands of rows and columns: `&N` known), then each page is laid out and painted at once. | Memory bounded by one page. |
| PR-5 | **The printed range** reads the raw cells (a value, or a fill/border style; no formatting pass). | Speed; a value that formats to nothing still counts (rare). |
| PR-6 | `max_pages` (untrusted C ABI: 100,000) and the grid cap of the export bound a hostile page setup (a print area `A1:XFD1048576` is `Limit`). | Untrusted input. |

### Results

- `cargo test -p uo-xlsx --all-features --lib --tests`: green; `edit_parity` unchanged (16,064 facets, 16,009 equal, 55
  declared, 0 unexplained); `export_parity` CI with the converter option unchanged (3,205 equal, 132 declared, 0
  unexplained); big set (release, `UO_XLSX_BIG=1`): 12,576 equal, 0 mismatches; `excel_print` 84 equal / 13 declared /
  0 unexplained. `export_memory` (M1–M3) and `export_hostile` run the Excel PDF besides the converter's (`pdfc`).
- **Speed** (`examples/export_bench.rs`, `UO_PAGINATION=excel`, release, i5-14600KF, min of 3): demo 2.18 ms (converter
  2.09), showcase 4.72 (4.64), giant-200k 1,921 ms / heap peak 7.7 MB (converter 966 ms / 13.1 MB; the TS converter
  2,240 ms): each row is formatted once per column band and the text boxes follow the Excel rules.
- **Bindings**: C ABI `UoXlsxExportOptions` grows to 144 bytes (`pagination`, `default_paper`, `now`, `file_name`,
  `file_path`, `max_pages`); C# `XlsxPdfOptions { Pagination, Now, FileName, FilePath, DefaultPaper, MaxPages }` and
  `XlsxPdfPagination` (`uo-bindings.md` "Exporters"). `sheet-export-native.tsv`: **no digest changed** (its rows ask for the
  converter). `uo-sheet.wasm` byte-identical (export is not in it).

### Files

`crates/uo-xlsx/{Cargo.toml (export → grid; example print_oracle), src/export/{mod,model,print,print_setup,print_metrics}.rs,
examples/{print_oracle,export_bench}.rs, tests/{excel_print,export_parity,export_memory,export_hostile}.rs, js/gen-print.mjs,
js/lib/gen-export.mjs (definedNames), tools/{excel-print.ps1,pdf-geom.py,build-print-oracle.py},
tests/oracle/excel-print/{cases.json,samples.json,in/*.xlsx,excel.tsv.gz}}`; `crates/uo-ffi/{src/sheet_export.rs,
tests/sheet_export_abi.rs}`; `dotnet/UniversalOffice.Xlsx/{XlsxExport.cs,Native/SheetNative.cs}`,
`dotnet/UniversalOffice.Xlsx.Tests/ExportTests.cs`; `fuzz/src/xlsx_export.rs` (bit 7 of the format byte = converter);
`docs/modules/{uo-xlsx,uo-bindings}.md`.

To measure again: `node core/crates/uo-xlsx/js/gen-print.mjs`, the Excel command in the head of `tools/excel-print.ps1`
(`-PerSheet` for the per-sheet PDFs), `python -I tools/pdf-geom.py <pdfs> > geom.jsonl`, `python -I
tools/build-print-oracle.py <excel jsonl>… -- <geom jsonl>…`; the Rust side `cargo run --release -p uo-xlsx --features export
--example print_oracle -- <oracle dir> <out> [now] [path]`.

### Left

1. ~~Charts, pictures and shapes; `&G`~~: built and measured, section "Drawings on paper — Excel measured (as built)" (its
   "Left" has what remains: form controls, cropped pictures, inline `&G` beside text, chart-engine rules).
2. ~~Rich-text runs of a cell~~: "The cells on paper — Excel measured".
3. ~~General numbers in narrow columns, the `####` position, the other alignments, rotated text~~: same section.
4. **Wrapped text auto height**: a non-custom row with a wrapped cell prints its saved `ht` (Excel re-fits it on open).
5. **Other printers** (resolution, printable area, Letter on a driver that keeps it), `printOptions`/`pageSetup` `errors`, `cellComments`, copies/dpi, right-to-left sheets.
6. **Hinted fonts outside the table** (VDMX: Arial at other sizes, Segoe UI, Courier New…) and the VDMX ascent of header
   fonts; Excel's ±0.5-dot column fraction.
7. **Speed**: giant-200k is 2× the converter (one formatting pass per column band of a row; keeping the formatted row
   across the bands would remove it).
8. ~~Wasm exposure of the exporters~~: `uo-sheet-export.wasm`, the Excel pagination is the browser's default PDF
   (`uo-bindings.md` "Sheet export in the browser (as built)"; giant-1m takes 18 s there).

### Process metrics

One agent (Opus 5.5), with one restart of the process in the middle (the first Excel run was redone in full). Measuring and
fitting the model ≈ 2 h (three Excel runs for the 97 cases), the module ≈ 1.5 h (the first comparison: 50 of 87 equal; then
65, 70, 77, 84 of 97), bindings, tests and the record ≈ 1 h.

## Drawings on paper — Excel measured (as built) (2026-11-25, Opus 5.5)

The Excel-paginated PDF (`Pagination::Excel`) now prints the drawings of the sheets: charts (embedded `xdr:graphicFrame`
and chart sheets), pictures (PNG with and without alpha, JPEG, GIF, BMP, EMF/WMF through the metafile recipes), shapes,
text boxes, groups (a chart inside a group too), connectors, and the header/footer pictures (`&G`). Nothing new is
re-ported: an object is emitted by the viewer's own path (C4b: `uo-dml-render` for shapes and pictures, the Sheet chart
host and `chart-data.ts` port for charts) into a Slides display list of the page (1 unit = 1 pt), and that list is
painted by the Slides PDF interpreter (`uo_pptx::pdf`, R-S5 and wave 5) into the print's own page, over the cells. No
option changed (`PdfOptions`, the C ABI and the C# facade are as they were: the drawings print by default, as Excel).

### Code

| Piece | Where |
|---|---|
| Anchors at the print geometry, the printed range, the panes of a page, `fPrintsWithSheet`, `&G` pictures (VML of `legacyDrawingHF`), the oracle's picture walk | `src/export/print_draw.rs` (a child module of `print.rs`) |
| One page's drawings as one Slides list (pane clips, charts at `px_per_pt` = the zoom, shapes at `zoom / 12700` px per EMU, `&G` pictures) | `src/view/drawing.rs` `emit_print_page`, `print_shapes`, `print_theme` (`#[cfg(feature = "export")]`: the viewer's functions are untouched, `uo-sheet.wasm` byte-identical) |
| The page: the cells as before, then the drawings' content stream (`PageWriter::raw`); the measure rounds answered from the caller fonts | `src/export/print.rs` (`DrawCtx`, `face_set`, `run`, `to_pdf`, `paint_page`); the plan learns the printed range from the drawings, the chart sheets, the trailing pages with only a drawing |
| A list interpreted over pages a host writes itself; the measure filler without a deck | `uo-pptx` `pdf::{Overlay, with_overlay, fill_measures_with, MeasureRules}` (additive: `pdf`/`pdf_from_lists` and the Slides PDF bytes unchanged) |
| Feature | `uo-xlsx` `export` now also turns on `view` and depends on `uo-pptx` (`pdf`) and `uo-image` (the oracle's pixel sizes) |

`Overlay::paint` wraps the interpreter's content in `q 1 w 0 J 0 j 10 M [] 0 d 0 g 0 G … Q`: the cells set their own
line width (1 dot) before, and the interpreter starts from the canvas defaults (found by the first comparison: every shape
outline came out 0.12 pt).

### Oracle

- **Excel 365** 16.0 build 20625 pt-BR, its own invisible instance through `tools/parallel/word-lock.mjs`, the same
  `tools/excel-print.ps1` (now also recording `Worksheet.Shapes`: name, type, screen Left/Top/Width/Height, placement,
  `PrintObject`, top-left and bottom-right cells). Printer "Microsoft Print to PDF" (registry `Device` unchanged before and
  after both runs). Two Excel runs (39 cases, then 44 with the questions the first left).
- **Cases** (`js/gen-print-drawings.mjs` → `tests/oracle/excel-print/dr/in/*.xlsx`, 44 workbooks, 384 KB; pictures generated
  by `tools/gen-print-images.py` with Pillow: patterns, an alpha ramp, a hand-written EMF; no third-party image): the three
  anchor kinds with offsets (past the cell, negative, inside one cell), every picture format, crop/rotation/flip/outline,
  custom widths and heights, hidden rows and columns (`editAs` twoCell/oneCell, one-cell, absolute), objects across
  automatic and manual row/column breaks, scale 50/150/60 and fit 1×1, centring with headings, landscape, an object
  beyond the data, a chart beyond the data, a sheet with only a shape, `fPrintsWithSheet="0"` on a picture/shape/chart,
  a print area cutting a picture, two print areas, title rows and title columns holding objects, `draft="1"`, eight
  chart families (column, bar with labels, stacked, line, area, pie, doughnut, scatter) and a one-cell chart, chart sheets
  (landscape, portrait with margins and header, no page setup), shapes (presets, gradient, dashed outline, text, rotation,
  text box, callout, shadow), groups with a picture and a chart, connectors, `&G` alone and beside text, rich-text cells.
- **Committed** (`tests/oracle/excel-print/dr/`): `cases.json`, the inputs, and `excel.tsv.gz` (34 KB: per page the size,
  the visible text runs as before, and `img` lines: the bounds of every image/form pdfium places and its pixel size).
  Excel's PDFs stay in `core/target/excel-print/dr/pdf` (they embed Calibri/Aptos).
- **Replay** (`tests/excel_print.rs` `excel_print_drawings`, CI): equal = the same pages (count, size to 0.01 pt); every
  Excel run is a Rust cell/header run at ≤ 0.5 pt with the same size, or lies in an object's box on that page (± 3 pt: a
  chart label, a shape's text; their positions are the local comparison's), and the counts add up (Excel's runs = the Rust
  cell runs + those drawing texts on a page stored whole); every Excel picture is a Rust picture with the same pixel size and
  bounds within **0.5 pt** (the list's transforms applied: rotation, flips, the pane offset), a metafile form inside the
  Rust picture's box (± 2 pt: pdfium bounds a form by its content), and no Rust picture is left over.
- **Local comparison** (`tools/print-draw-compare.py`, pdfium + pdfminer over Excel's and the Rust PDFs, not in CI: it needs
  Excel's PDFs): per page the pictures (bounds ≤ 0.5 pt, the decoded pixels' sha256 by the same decoder on both sides), a
  raster of the drawings (both PDFs at 144 dpi; inside the union of the Rust drawing boxes a pixel differs when no pixel of
  the other image within 1 px is within 40 on every channel — the Slides oracle's rule), and the drawing texts matched by
  text (|dx|, |dy|).

Tolerances: pictures 0.5 pt because Excel places them on whole printer dots (0.12 pt) and so do we (anchors in dots, the
offsets rounded as Excel), so a wrong rule (a column ratio, a rounding) moves them by a dot or more and anything above a
few hundredths is a real difference; drawing texts 2 pt in the local comparison because the chart engine's text layout is
`uo-charts`' (measured against PowerPoint, wave 5), not this frontier's; raster: no budget is asserted, the agreement is
reported per kind (the differences are antialiasing, JPEG re-encoding, shadows and the chart rules below).

### Excel facts (measured; one line each)

- Drawings print **over the cells and gridlines, under the page frame**; every page draws every object that reaches it.
- An anchor **cell edge is the printed edge, in whole dots at every zoom** (a 64 px Calibri column is 430 dots under a
  drawing, where the cell text keeps 429.71 at 100 %).
- An **offset** prints as screen px × the printer's dots per screen px of its axis (MDW print / MDW screen across, default
  row print / screen down) × the zoom, **rounded half away from zero**; it never passes its cell (a hidden column/row is 0);
  a negative offset counts as is.
- **One-cell size, absolute position and size** are points (EMU / 12700) × the zoom, not scaled by the column/row ratios.
- `editAs` does not matter on paper: a two-cell anchor is placed by its from/to cells (hidden rows/columns shrink it).
- Rotation 45–135° swaps the anchor box around its centre (the viewer's rule); the picture is drawn turned.
- **Each pane** (title rows/columns and the body) draws the objects that reach it, at the pane's offset, **clipped to the
  pane**: an object across a break is cut on both pages; an object in title rows repeats with them; the part past a print
  area is cut.
- An object whose left edge is the pane's right edge is drawn (clipped out), one whose right edge is the pane's left edge
  is not; the clip is the pane in whole dots (a sliver past the cells' fractional edge shows).
- **Without a print area the printed range reaches every printed object's bottom-right cell** (`BottomRightCell`): a
  picture or chart beyond the data adds pages; a sheet with only a shape prints; a page with only a drawing is not a
  trailing empty page.
- `fPrintsWithSheet="0"` objects are left out; **`draft="1"` prints no drawing (and no gridline)**.
- A **chart sheet** prints one page: the chart at its absolute anchor's size from the top-left margins (not fitted, not
  zoomed; clipped by the page); without `orientation` (or without `<pageSetup>`) it is **landscape**; page numbers continue.
- Pictures keep their pixels (PNG/GIF/BMP as Flate, GIF indexed), except **JPEG, which Excel re-encodes** (smaller, other
  pixels) with `/Interpolate true`; a PNG with alpha is written **premultiplied with `/Matte [0 0 0]`** on its SMask; a
  **cropped picture is embedded cropped** (34 × 30 px of 48 × 32); a 10 px high picture was resampled to 48 × 20 px.
- EMF/WMF pictures are vector forms; shape **shadows are rasters** (the shape's and, for a filled shape, its text's).
- Charts are vector paths and real text (the cell fonts' em rounded to dots: 10 pt labels print at 9.96 pt).
- A `&G` picture is its VML box rounded to whole screen px (`20pt` → 27 px), × the column/row ratios × the header zoom;
  head: top at the header margin; foot: bottom at the footer margin; left/right at the section edge, centre floored.
- A **section with text and `&G`** lays the picture inline: 16 dots down from the edge, the text after it (12 dots) on a
  baseline 16 dots above the picture's bottom (not built: declared).
- An offset past its cell leaves a 0.02 pt sliver of the picture's first pixel column (Excel), nothing (us).

### Decisions (declared)

| # | Decision | Why |
|---|---|---|
| DR-1 | **One emission, one interpreter**: the print emits each page's drawings with the viewer's code into a Slides list and paints it with the Slides PDF interpreter (`Overlay`), into the same document as the cells (fonts, pictures, forms embedded once). | No second renderer of shapes or charts; the viewer and the PDF agree by construction. |
| DR-2 | **Rules**: the drawings use `SlidesRules::default()` (the Office-measured rules) and the Sheet chart profile, as the viewer; the fonts are the caller's (`PdfOptions.fonts` as a `FaceSet`, Liberation Sans the fallback), measured and embedded by the interpreter. | The viewer's defaults; no proprietary font. |
| DR-3 | **Per page, fresh resources** (`SlidesResources`, `EmitCaches`), the parse/chart/measure caches kept for the export (`Drawings`), pictures embedded once by part. | Memory bounded by a page; M1 0 B. |
| DR-4 | **No-print flags are read from the drawing part in the export** (`no_print_orders`), not stored in the reader's model. | The reader is in `uo-sheet.wasm`, which stays byte-identical. |
| DR-5 | **Form controls are not printed** (`xdr` objects with a `control`). | Excel draws the control itself; not measured on paper. |
| DR-6 | **A cropped picture** is the whole picture placed and clipped (Excel embeds the cropped pixels); **JPEG** passes through (Excel re-encodes); **alpha** is straight (Excel premultiplies with `/Matte`). | Same picture on paper; no re-encoding. |
| DR-7 | **`&G` beside text** is drawn at the section edge, the text as without it. | The inline rule measured on one case only. |

### Results

| Set | Cases | Equal | Declared | Unexplained | Compared |
|---|---|---|---|---|---|
| drawings (`excel_print_drawings`, CI) | 44 (102 pages) | 38 | 6 | 0 | 9,420 cell runs, 347 drawing texts, 42 pictures |
| the 97 cases before (`excel_print_oracle`) | 97 | 84 | 13 | 0 | 35,190 runs (unchanged); `s-showcase` now has Excel's page count (its charts print); its remaining differences are cells |

Local comparison (`tools/print-draw-compare.py`, 44 cases): **page count and size equal on all 44**; pictures 57 placed by
Excel, **48 within 0.5 pt with identical decoded pixels** (the other 9: 3 shadows, the cropped picture, the JPEG and the
alpha PNG — placed exactly, other pixels by DR-6 —, the 0.02 pt sliver and the resampled 10 px picture of
`dr-pic-offsets`, the two `&G` beside text); raster agreement inside the drawings **0.972** (11.3 M px compared):

| Kind | Cases | Pages | Raster agreement | Texts within 1 pt / 2 pt | Pictures ≤ 0.5 pt |
|---|---|---|---|---|---|
| pictures and anchors | 22 | 52 | 0.9745 | 447 / 451 of 455 | 44 of 50 |
| charts (incl. chart sheets) | 15 | 32 | 0.9712 | 408 / 412 of 483 | 1 of 1 |
| shapes, groups, connectors, titles, areas | 7 | 18 | 0.9746 | 15 / 15 of 16 | 3 of 6 (the 3 shadows) |

The raster differences are antialiasing of edges and text (no geometry difference in the side-by-side renders), Excel's
JPEG re-encoding and interpolation, and the chart rules below.

Declared (`DECLARED_DR`): `dr-pic-offsets` (the sliver and the resampled picture), `dr-crop-rot` (DR-6 crop), `dr-shapes`
(raster shadows: Excel's shadow images, ours a colour + soft mask), `dr-hf-text-image` (DR-7), `dr-widths` and `dr-rich`
(cells: `####` in a 0.5-character column and rich-text runs — the print oracle's existing classes, not drawings).

**Chart text differences** (local comparison, 71 of 483 runs over 2 pt; rules of `uo-charts`, not of the print):
a rich title run without a typeface prints in **Arial** in Excel (our theme minor font, Calibri) — 13 titles; **bar data
labels** 3.6 pt further out in Excel; **pie data labels** at Excel's best-fit position (8–64 pt off); the spacing of a
**top legend**'s entries (2.5–5 pt). To measure in the chart oracle (`uo-charts.md`) before changing the engine.

### Memory, security, speed

- `tests/export_memory.rs` `m1_drawings_leave_nothing`: the Excel PDF of the 44 cases and the 16 `dr1` workbooks leaves 0 B.
- `tests/export_hostile.rs`: a picture claiming 100,000 × 100,000 px (refused by the decoder: left out), 300 nested groups,
  a broken and a garbage chart part, absolute anchors with `1e30`/`NaN`/negative sizes, 2,000 pictures — no panic, each
  under both reading rules; an anchor at `XFD1048576` extends the printed range to the whole sheet and is the grid `Limit`
  (not 17 billion cells); 60 damaged drawing workbooks (truncated, bit-flipped): no panic.
- A page with drawings re-emits until the measure table answers (≤ `MAX_ROUNDS`, the table kept for the export).

### Files

`crates/uo-xlsx/{Cargo.toml, src/export/{print.rs, print_draw.rs, print_setup.rs (chart sheets in landscape), mod.rs},
src/view/drawing.rs (export-only functions), examples/print_oracle.rs (drawings and pictures in `<id>.runs.json`),
tests/{excel_print, export_memory, export_hostile}.rs, js/{gen-print-drawings.mjs, lib/gen-drawings.mjs (THEME exported)},
tools/{excel-print.ps1 (shapes), gen-print-images.py, print-draw-compare.py, build-print-oracle.py (`--dir`, `--pdfs`,
`img`)}, tests/oracle/excel-print/dr/{cases.json, in/*.xlsx, excel.tsv.gz}}`; `crates/uo-pptx/src/pdf/{mod.rs (Overlay),
measure.rs (fill_measures_with)}`; `docs/modules/uo-xlsx.md`.

To measure again: `node core/crates/uo-xlsx/js/gen-print-drawings.mjs`; the Excel command of `tools/excel-print.ps1` with
`-Dir core/crates/uo-xlsx/tests/oracle/excel-print/dr -Out core/target/excel-print/dr`; `python -I tools/pdf-geom.py
<pdfs> > geom.jsonl`; `python -I tools/build-print-oracle.py --dir tests/oracle/excel-print/dr --pdfs
core/target/excel-print/dr/pdf <excel jsonl> -- <geom jsonl>`; the Rust side `cargo run --release -p uo-xlsx --features
export --example print_oracle -- core/crates/uo-xlsx/tests/oracle/excel-print/dr core/target/excel-print/dr/rust`, then
`python -I tools/print-draw-compare.py core/target/excel-print/dr/pdf core/target/excel-print/dr/rust out.json`.

### Left

1. **Chart rules** found by the comparison (above): Arial for rich titles without a typeface, bar and pie data label
   positions, top legend spacing — `uo-charts` (Excel and PowerPoint may share them: measure there).
2. ~~`&G` beside text~~: "The cells on paper — Excel measured"; `&G` in the even/first variants is read (`LHEVEN`, `LHFIRST`…) but not measured.
3. **Cropped pictures** as cropped pixels, JPEG re-encoding and alpha premultiplication (DR-6) — only if a byte-level match
   is wanted; the page looks the same.
4. **Form controls** on paper (DR-5); sparklines on paper (conditional formats and table styles print since "The cells on paper").
5. **Shadows**: Excel's raster shadows (and a filled shape's text shadow) against our colour + soft mask.
6. Rich-text runs of cells are painted; the case `dr-rich` still stands 1.3 to 2.2 pt too high.
7. ~~Draft mode drops the gridlines~~: done.
8. **Speed** of pages with drawings not benchmarked (`export_bench` has no drawing workbook): each page re-emits its objects
   (the parse, chart and measure caches are kept for the export; pictures are embedded once).

### Process metrics

One agent (Opus 5.5). Generator and first Excel run ≈ 40 min; the emission/overlay ≈ 1 h; comparison rounds (whole-dot
anchor edges, the pane touch rule, the overlay's graphics state, chart-sheet orientation, `&G` px rounding) ≈ 1 h; tests,
hostile/memory, record ≈ 1 h. Rework: the first wasm-safety review moved the no-print flag out of the reader and the
viewer's shape reader back to its original form (DR-4).

---

## Sheet without the TS mirror (as built) (2026-11-25, Opus 5.5; S1 + S2 of `rust-only-plan.md`)

`<universal-sheet engine="rust">` no longer builds the TS model. Before: every workbook was parsed by sheet-core
(`openSpreadsheet` in `loadXlsx`), kept as a mirror reloaded from the Rust save after each structural operation
(`syncTsFromRust`, ≈ 1.5 s on giant-1m), and served most reads and all hit tests. Now `loadXlsx` under `engine="rust"`
(`loadRust`) only resets the element and starts the modules; the views of the element are *light* (`rustView`: the
facts the hit tests, the hover and the keyboard read, an empty `worksheet`), the edges `xs`/`ys` are the painting
viewer's `recalcGrid`, and every cell read is a command of the session. The TS path (`engine` absent or `ts`, and the
fall-backs) is unchanged; it goes in 0.10 step 2.

### What moved to Rust (element member → source)

| Member / internal | Rust | Wasm |
|---|---|---|
| views: merges, comments, hyperlinks, list validations, frozen panes, grid lines, chart sheet, RTL; sheet names (`getSheetNames`, `selectRange` with a sheet, hyperlinks to a sheet); Normal font (`defaultFontName`) | `read::facts::SheetFacts::of`, `normal_font`; `Session::sheet_facts`, `workbook_sheet_names` | `uo_sheet_info` (viewer), cmds `info` / `names` (editor) |
| `recalcGrid` and so every hit test (`cellAt`, `resizeHitAt`, `ensureVisible`, scrollbars, editor overlay, `colWidth`/`rowHeight`), `debugGridEdges` | `Viewer::edges` (the active sheet's `Geometry`; extents grown as the TS does) | `uo_sheet_edges`, `uo_sheet_edit_edges` (`which`: columns/rows) |
| header-edge drag preview (`applyResizePreview`) | `Viewer::preview_size` (the viewer only, until its next rebuild) | cmd `preview_size` |
| `getCellFormat` | `Session::cell_format` | cmd `cell_format` |
| display text of `us-selection` (`displayText`) | `Session::display_text_at` | cmd `display` |
| `selectionStats`, `formatStat` | `Session::selection_stats`, `format_stat` | cmds `stats`, `format_stat` |
| Ctrl+arrows (`dataEdge`), Ctrl+End (`lastUsedCell`), `getUsedRangeRect` | `Session::data_edge`, `last_cell`, `used_extent` | cmds `data_edge`, `last_cell`, `used` |
| `getProperties` (the docProps parts; the tag parsing stays in the shell) | `Session::part_text` | cmd `part` |
| `debugCellDisplays` | `Session::debug_cell_displays` (moved from the test support's `display_lines`: model order, shadowed duplicates, CF and table layers) | cmd `displays` (two-phase: `{"$need":1}`) |
| `mergeLosesData`, `columnWidth`, `rowHeightPt` | existing session methods, now routed | cmds `merge_loses_data`, `column_width`, `row_height_pt` |
| `renderRegionToCanvas` | `Viewer::emit_region` (C4b) | `uo_sheet_region`, `uo_sheet_edit_region` |
| chart sheets and drawings painted by the EDITOR module | the editor's viewer gets the viewer module's protocol: DrawingML measures, media, recipes, image sizes, metric families, rules | `uo_sheet_edit_{dml_needs,dml_answer,media,is_recipe,set_image_size,font_names,set_metrics,set_rules}` |
| `formula-locale` changed after the open | `Session::set_host_format` | cmd `set_locale` |
| `drawingsReady` | the editor open, the fonts of the styles, a frame, the pictures decoded (`SheetFrames.settled`) | — |
| S2: the row fit of wrapped text, measured | the session's table answered by the shell (`fit_pending`, `refit`; state `fit`) | `uo_sheet_edit_fit_{needs,font,provide}`, cmd `refit` |
| S2: autofit (double-click on a header edge, `autofitColumns`) | `Session::autofit_needs` / `provide_text_widths` (`TextWidths`: whole-text widths measured as the TS `autofitCol` measures them) | cmds `autofit_needs`, `text_widths` |
| S2: function names (autocomplete, Insert Function, `getFunctionNames`) | `uo_calc::catalogue` → the generated `sheet/packages/sheet/src/function-names-data.ts` (`js/sheet-gen-function-names.mjs`; `sheet_edit.test.mjs` fails when it is stale) | cmd `function_catalog` |
| S2: formula language/region of the shell | `formula-tag.ts` (no calc: the decimal of pt-BR/en-US and `Intl`) | — |
| S2: `formatNumeric` | `uo_numfmt` through `grid::display_text` | `uo_sheet_format_numeric` |

Shell code without the engine packages: `refs.ts` (A1 references, the Compound File signature; the element and the bars use
it instead of sheet-core's), `formula-tag.ts`, `function-names.ts`, `format-numeric.ts`. The TS `SheetCalc` is built on
first use only (the `calc` getter; the Rust path never builds it). `formula-locale.ts` keeps the full calc locale for the
TS path, over `formulaTag`.

JS glue: `SheetFrames` (`js/sheet-engine.ts`) is the painter of a list stream shared by the viewer's `SheetBook` and the
editor's `SheetEditBook`; pictures are decoded once per PART (the editor rebuilds its viewer after a change with a new
stream generation, which renumbers the media). `sheet.mjs` exports the layouts (`decodeNeeds`, `encodeAnswers`,
`decodeDmlNeeds`, `decodeEdges`, `decodeRegion`, `readFontDesc`) the editor binding reuses; `SheetEditor.query`,
`settleFit`, `provideAutofit`. The wasm side shares the same helpers (`needs_out`, `font_out`, `provide_in`,
`dml_needs_out`, `dml_answer_in`, `media_out`, `font_names_out`, `ShellEnv`, `facts_json`, `edges_out`).

### Decisions

| Id | Decision |
|---|---|
| S1-1 | **Geometry from the painting viewer**, not from the session's views: the hit tests must match the frame. The editor's viewer is rebuilt after every model change (C5b) with a NEW stream generation; before, every rebuild restarted at generation 1, the shell's decoder rejected the delta and the TS mirror painted instead (hidden by the mirror). |
| S1-2 | **Light views** carry an empty `worksheet`; every read of the TS model in the element has a `rustMode` branch. The facts of a sheet are read when it becomes active and after structural operations; the edges after any change whose extent (the zoom-1 totals) moved. |
| S1-3 | Before the editor session is open the reads come from the viewer (facts, edges, camera); cell reads answer defaults until then (step 2: module readiness of the sync APIs). |
| S1-4 | Module failures keep the TS fall-backs (open → `rustToTs`, an editing command → `rustFallback`, exports → the TS exporters). They are the only way the Rust path reaches the engine packages; the guard proves the scripts never take them. |
| S2-1 | **`formatNumeric`** keeps its name and signature: it answers from the sheet module on the page (any Rust element, or after `await loadFormatNumeric()`, new); without one, the TS formatter until step 3, after which it throws until `loadFormatNumeric()` resolves. |
| S2-2 | The session's row fit has no native measurer in wasm: a fit that lacks measurements is recorded (`fit_pending`), the shell answers the session's table and `refit` runs. An undo entry taken in between keeps the unmeasured heights (only the first time a font/character is met). |
| S1-D1 | Declared: a row whose fit depends on a value the open-recalc computes (x1-0015 Plan3 row 8: a wrapped `CONCATENATE` without `<v>`) — Rust fits after the recalculation (as Excel shows the row), the TS fits before its recalculation and never again. 24 read facets (`edges`, `used` of that sheet). |

### Verification

| Run | Result |
|---|---|
| `uo-wasm/tests/sheet_edit_element.mjs` (TS side = the FROZEN element of `UO_TS_ROOT`, default `clickcompliance-docx`; Rust side = this repository's element; `ts-strict`) | **851/851** facets (C5b's 491 — 98 steps × save, displays, selection, undo flags, sheets, plus the fall-back — and 360 of the read-only pass), 0 fall-backs; **read facets 10,968/10,992 equal + 24 declared (S1-D1), 0 unexplained** (17 facets — format, properties, stats, formatStat, bar, sizes, panes, mergeLosesData, used range, clipboard flag, Normal font, function names, locale/zoom/sheet, undo labels, grid edges, camera size, view facts — after every step and over 18 read-only workbooks × 6 selections × ≤ 3 sheets × 2 languages); **keyboard 1,350/1,350** (Ctrl+arrows, Ctrl+End/Home, Shift, Tab, PageDown, End); Excel rules 12/12 |
| the guard (both element harnesses): the Rust bundle reaches `sheet-core`, `sheet-calc`, `slides-core`, `charts`, `drawingml` only through counting shims (`tests/sheet_element_support.mjs`: every export wrapped — calls, constructions, table reads; export lists from esbuild's metafile) | **0 uses** by `engine="rust"`; self-check: the injected TS fall-back IS seen by the shims |
| `uo-wasm/tests/sheet_export_element.mjs` (TS side frozen; EX-1 alias on both sides) | **97/97**, 0 fall-backs, guard 0 |
| `uo-wasm/tests/sheet_edit.test.mjs` | 12/12 (new: S1 reads, S2 autofit and fit, the function catalogue against the module, `formatNumeric`) |
| `uo-wasm/tests/sheet_api.test.mjs` | viewer 5 + 1 skipped (new: facts, edges, camera, `formatNumeric`); editor module 5/5 |
| `cargo test -p uo-xlsx --all-features --lib --tests` | 34 test binaries green; `edit_parity` 16,064 facets, 16,009 equal, 55 declared (C5b-5), 0 unexplained; 800/800 results |
| `sheet_route`, `sheet_xls` | 5/5, 4/4 |
| sheet package vitest (path-mapped config over the main checkout's tools) | 117/117 |
| `tsc` of the package (path-mapped) | only the 6 known unresolved `@universal-office/converter` imports; the engine glue's strict `tsc`: 3 of C4b's 6 `SheetBook` literal-type errors left |
| viewer budgets (`js/bench-wasm.mjs`, `uo-sheet.wasm` before → after; the emission code is untouched) | giant-1m 1080p frame 0.836 → 0.815 ms, message 42,963 B (unchanged); giant-200k 0.962 → 0.966 ms, 48,529 B |
| open (`tests/sheet_open_bench.mjs`, fake DOM, Node 24, giant-1m, medians of 3, HEAD element and modules vs now) | `loadXlsx` blocks **1,723.6 → 0.0 ms**; editor session ready (views built from it) **2,248.3 → 487.3 ms** |

### Wasm sizes (`--profile wasm`, no `wasm-opt`, gzip -9; before = `435f44d2`)

| Module | Raw before → after | Gzip before → after |
|---|---|---|
| `uo-sheet.wasm` (`sheet`) | 3,877,631 → 3,892,293 B | 1,384,824 → **1,389,358 B** (+4.5 KB: facts, edges, camera, formatNumeric) |
| `uo-sheet-editor.wasm` (`sheet,sheet-edit`) | 6,825,347 → 6,897,037 B | 2,338,539 → **2,365,385 B** (+26.8 KB: the viewer protocol of the editor, the reads, displays) |
| `uo-xls.wasm` (`sheet-xls`) | 811,954 → 811,954 B | 314,383 → **314,383 B** (unchanged) |
| `uo-sheet-export.wasm` (`sheet-export`) | 4,387,551 → 4,387,551 B | 1,592,032 → **1,592,032 B** (unchanged) |

Also verified: `sheet_export_browser.mjs` (Chromium, the published package built with these modules; the TS side = the frozen root's published package on its own page): 6/6 formats = native digests, PDF, live edit, `engine="ts"` not routed, displays and names = the frozen TS element's, a chart sheet painted by the EDITOR module (dr1-0001). `sheet_export.test.mjs` 8/8 (+1 heavy skipped), `sheet_xls` 4/4 (count build), `cargo test -p uo-ffi` green (digests untouched), clippy `-D warnings --no-deps` clean (uo-xlsx native all-targets all-features; uo-wasm native lib and wasm32 for `sheet`, `sheet,sheet-edit`, `sheet-xls`, `sheet-export`; uo-xlsx wasm32 per feature), `grep-bans.sh` and `float-casts.sh` clean (the same lints with the view/edit features: no cast in the new code; 7 older ones in `save/`), rustfmt on the touched files. `core/fuzz` `cargo check --lib --bins` stops on the Slides frontier's in-progress `slides_edit` codec (`QueryOp` not covered), not on the Sheet.

### Files

Rust: `uo-xlsx/src/session/read.rs` (new), `uo-xlsx/src/read/facts.rs` (new), `session/mod.rs` (fields `fit_pending`,
`text_widths`; `fit_rows` records a fit that lacked measurements), `session/ops.rs` (`autofit_col` over `autofit_texts` /
`autofit_width`; two helpers crate-visible), `view/mod.rs` (`Viewer::grid`, `edges`, `preview_size`), `read/mod.rs` (one
module line); `uo-wasm/src/sheet.rs` (shared helpers, `uo_sheet_info`, `uo_sheet_edges`, `uo_sheet_region`,
`uo_sheet_format_numeric`), `uo-wasm/src/sheet_edit.rs` (the viewer protocol of the editor, the fit exports, edges, region, the
read commands, a new stream generation per rebuild). JS: `uo-wasm/js/{sheet.mjs, sheet-editor.mjs, sheet-engine.ts,
sheet-editor-engine.ts, sheet-gen-function-names.mjs}`. Element: `sheet/packages/sheet/src/{universal-sheet.ts,
rust-engine.ts, sheet-engine.d.ts, formula-locale.ts, formula-autocomplete.ts, chrome-app.ts, index.ts}` and the new
`{refs, formula-tag, function-names, function-names-data, format-numeric}.ts`. Harnesses: `uo-wasm/tests/
{sheet_element_support.mjs (new), sheet_edit_element.mjs, sheet_export_element.mjs, sheet_export_browser.mjs,
sheet_open_bench.mjs (new), sheet_edit.test.mjs, sheet_api.test.mjs}`.

### Left for step 2 (removing the switch) in the Sheet

1. Module readiness of the sync APIs: `loadXlsx` returns before the session is open; until then the cell reads answer
   defaults, `getSheetNames()` is empty, `addSheet` throws (S1-3). Step 2: an explicit ready promise (as the Slides viewer) or
   sync reads that wait.
2. The fall-backs to the TS engine (S1-4: `rustToTs`, `rustFallback`/`syncTsFromRust`, the TS exporters in `chrome-app.ts`,
   `formatNumeric`'s TS answer) and then the `rustMode` branches, `SheetView`'s TS fields, the painters (`paintRegion`,
   `cell-paint`, `fills`, `borders`, `cond-format`, `table-styles`, `drawings.ts`), `sheet-calc.ts`, `calc-io.ts`,
   `edit-text.ts`, `entry*.ts`, `text-metrics.ts`, `cell-text.ts`.
3. The viewer-first open opens giant workbooks twice (viewer + editor session: 487 ms on giant-1m in Node); one module could
   serve both once the editor module is always loaded.
4. `renderRegionToCanvas`/`debugGridEdges` grow the extents of the painting viewer; the TS keeps them for the view's life, the
   editor's viewer loses them at its next rebuild (no harness difference: the scripts read inside the minimum extents).
5. The live drag preview lives in the editor's viewer only (no TS-like `colWidths` map in the shell); the session's
   `rowHeightPt` follows after `resize_drag`.
6. The session's fit is refitted after the shell measures (S2-2): an undo entry taken between keeps the unmeasured heights.
7. Fonts arriving later (`onFontsChanged`) do not drop the Rust measurement tables (as before S1: the C4 path).
8. Hyperlink targets are opened as the TS does (no scheme filter in the shell; the viewer's `linkAt` has Write's filter).

### Process metrics

One agent (Opus 5.5), one session: reading the records and the element ≈ 45 min; Rust (session reads, facts, viewer
edges/preview, the wasm protocol of the editor's viewer, the read commands) ≈ 1 h; JS glue (`SheetFrames`, the bindings)
≈ 40 min; the element ≈ 1 h 10 min; harnesses (frozen TS side, guard shims, read and keyboard passes) and the rounds ≈ 1 h;
verification and record ≈ 1 h. Rework: the displays needed one measurement round for all cells (first run: "does not settle",
the element fell back); the read-only list first held workbooks with RAND/NOW (open-recalc draws differ by design) and an
SH1 workbook (C5b-5); the export harness needed EX-1's alias on both sides. Environment: D: filled up during the lint run
(the shared target `sheet-perf` at 31 GB with three frontiers): 7 GB of incremental caches older than 30 minutes removed
(no links inside, checked); the later cargo runs with `CARGO_INCREMENTAL=0`.

## Sheet Rust-only (as built) (2026-11-26, Opus 5.5; Step 2 of `rust-only-plan.md` for `<universal-sheet>`, wave C1)

`<universal-sheet>` has one engine: the editor module. Every workbook opens once, in `uo-sheet-editor.wasm` (the viewer's
display list, the calc and the editing session in one instance per page); `.xls` is converted first by `uo-xls.wasm`; the
exports go only through `uo-sheet-export.wasm`. The `engine` attribute, the TS fall-backs (`rustToTs`, `rustFallback`,
`syncTsFromRust`, the TS exporters of `chrome-app.ts`, `formatNumeric`'s TS answer), the `rustMode` branches, the TS fields of
`SheetView` and the TS painters are gone; nothing in the product imports `sheet-core`, `calc`, `slides-core`, `charts`,
`drawingml` or the engine parts of `fonts` (the packages themselves stay until wave C2).

### What was deleted (`sheet/packages/sheet`)

| | |
|---|---|
| `src/` (21 files) | `cell-paint`, `cell-text`, `borders`, `fills`, `table-styles`, `table-styles-data`, `pivot-styles`, `cf-icons`, `cf-formula`, `cond-format`, `spill-border`, `text-metrics`, `row-descent-data`, `sheet-calc`, `calc-io`, `entry`, `entry-format`, `edit-text`, `drawings`, `cell-format`, `formula-locale` |
| reduced | `universal-sheet.ts` 5,381 → 2,451 lines (the shell only); `number-formats.ts` → the `NumberFormatKind` type (the codes and Increase/Decrease Decimal are the session's); `grid-layout.ts` → the hit tests and `MergeIndex`; `rust-engine.ts`, `format-numeric.ts`, `sheet-engine.d.ts` (the viewer-workbook surface the element no longer uses) |
| `test/` | `cell-styles`, `cell-text`, `cond-format`, `drawings`, `entry` (+ `fixtures/entry-ptbr.json`), `sheet-calc`, `style-pool`, `text-metrics` (TS-path only); the parts of `grid-layout.test.ts` for the deleted helpers |
| lines | `src/` +974 −9,131; `test/` +75 −1,398 |

Kept and converted to the Rust element (vitest over the fake DOM, `uo-sheet-editor.wasm` from `UO_SHEET_EDITOR_WASM` or
`core/target/pkg-wasm/`, skipped without it): `editing.test.ts` (+3 tests: readiness, an unreadable file, `formatNumeric`), `chrome.test.ts`,
`i18n-es.test.ts`, `grid-layout.test.ts` (+`MergeIndex`), `formula-autocomplete.test.ts` — 48/48 (35 skipped without the module).

### Readiness (item 1) and errors

| | |
|---|---|
| `loadXlsx(bytes)` / `newWorkbook()` | return the promise of the open (also `el.ready`): resolved when the session answers, rejected when the workbook cannot be opened; `us-load` fires at once (the bars rename the title on it, also for `newWorkbook` on an open session), `us-ready` when open; a later load supersedes an earlier one (whose promise then resolves without opening) |
| before `ready` | the element has no sheets: reads answer an empty workbook (`getSheetNames()` `[]`, `getCellFormat()` defaults, `isDirty()`/`canUndo()` false, `undo()` false); the editing methods throw (`… no workbook is open (await loadXlsx() or the ready promise)`); `setDirty`, selection, zoom and sheet switches are harmless no-ops. The bars' commands are disabled meanwhile (`loaded` = sheet names) |
| no WebAssembly | `typeof WebAssembly === 'undefined'`: the load rejects, `error` = `{ code: 'no-webassembly' }`, `us-error`, a message box over the grid (`role="alert"`, part `error`, `UI_TEXT` en/pt/es through `pickLabels`) |
| the module or the file fails | `open` (same path); a trap (`WebAssembly.RuntimeError`) in any command: `engine` — the session is dropped, the views cleared (the bars disable), the message asks to open the workbook again |
| a refused command | `us-error` `{ code: 'command', op, message }` + a console warning; nothing changes; the API answers its "nothing happened" value (`{ ok: false }`, `null`, `0`); `addSheet` throws |
| decided | queued operations were rejected: a queued edit cannot give its synchronous answer (`setCellValue` → `EditResult`, `addSheet` → the name) before the open, so editing before `ready` throws instead |

### The eight items of "Left for step 2"

| # | Item | Fix |
|---|---|---|
| 1 | readiness | above |
| 2 | TS fall-backs, `rustMode`, TS painters, bridge, exporters | deleted (table above); exports: `exportAs(kind, xlsx, opts)` (rejects on an error) — `chrome-app.ts` has no TS exporter; `formatNumeric` (S2-1 → step 2): synchronous, answers from a sheet module on the page (any element that opened a workbook, or `await loadFormatNumeric()`, which now loads the EDITOR module), throws before one |
| 3 | double open | decided: **the editor module only**, numbers below. The viewer-first path (`openSheetWorkbook`, the probe, `moveRustToCalc`) is gone from the element; `uo-sheet.wasm` is no longer shipped (build-pkg) — the module and its JS stay for `sheet_api`/`sheet_route` and C2 |
| 4 | extents lost at a rebuild | `Viewer::extents` (`uo-xlsx/src/view/mod.rs`): the minimum extents asked per workbook sheet (`edges` min cols/rows, `emit_region`), applied in `activate` — kept across sheet switches; the editor carries them over its rebuilds (`sync_viewer`) as it carries the measurement table |
| 5 | drag preview only in the editor's viewer | `Session::preview_size` / `ResizePreview` (`session/read.rs`): the session's `column_width`/`row_height_pt` answer the dragged size (as the TS `colWidths` map did), the viewer draws it and `sync_viewer` re-applies it after a rebuild (an edit during a drag); `resize_drag` ends it (also through its undo) |
| 6 | undo after a waiting fit | measured, no change needed: `restore_step` fits every restored view again, so an entry whose "after" side was taken while the fit waited restores measured heights at once (`tests/edit_shell.rs`: a shell-driven session — no native measurer — equals a native one over format/undo/redo; the only waits after undo/redo are characters never measured, answered by the shell's settle in the same command) |
| 7 | late fonts | `reset_measures` (wasm command; `Session::reset_measures`): the session's measurement table and autofit widths start over and every view is fitted again (waits for the shell: `state.fit`), the viewer's table too (its rebuild re-fits); `SheetFrames.resetMetrics` re-sends the metric families (a family the browser lacked may be there now). The element calls it from `onFontsChanged` only when the workbook's fonts measure differently (a signature: the metric family and a probe width, regular and bold, per font name) — the fake DOM never changes, so the harnesses are untouched |
| 8 | hyperlinks without a scheme filter | Write's rule (`SAFE_LINK = /^(https?:\|mailto:)/i` of `universal-document-viewer.ts`, opened with `noopener,noreferrer`, other schemes only through the host on a cancelable event): `us-link-click` `{ ref, address, location }` first; not cancelled → `http(s):`/`mailto:` opens, other targets do not, an internal location selects its sheet and cell. (`uo_sheet_link_at` of the viewer module also hands out `tel:`; the element follows Write's list.) |

### Double open: the numbers (giant-1m; Node 24, i5-14600KF shared with the two other C1 frontiers' builds, so absolute times are high)

| | Before (`89d147bd` element: viewer, then the editor) | Now (the editor module only) |
|---|---|---|
| `tests/sheet_open_bench.mjs` (fake DOM, 3 runs, medians): `loadXlsx` blocks / editor ready | 0.1 / 3,973.8 ms | 0.1 / **1,893.6 ms** |
| wasm linear memory after the open | 19.1 MiB in 2 instances | **9.9 MiB in 1** |
| first frame, the modules alone (median of 5): open + activate/settleFit + one 1080p viewport | viewer module 1,951 ms (giant-1m needs the full plan) | editor module **1,492 ms** (open 1,460) |
| downloads before the first frame | `uo-sheet.wasm` 1.39 MB gzip, then `uo-sheet-editor.wasm` 2.37 MB | `uo-sheet-editor.wasm` 2.37 MB |

The viewer-first path did not show the first frame earlier on giant-1m (its open is not cheaper), held two copies of the
workbook, and downloaded 1.39 MB more in total; a small workbook's first frame now waits for the larger module (≈ 1 MB more
before it on a cold cache). Chosen by memory and total time.

### Verification

| Run | Result |
|---|---|
| `uo-wasm/tests/sheet_edit_element.mjs` (TS side = the FROZEN element, `ts-strict`; `uo-sheet-editor` count build) | **851/851** (the fall-back facet is now the injected-failure facet: `us-error` `command`, nothing changed, the session keeps editing), 0 failed commands; read facets **10,968/10,992 + 24 declared** (S1-D1); keyboard **1,350/1,350**; Excel rules **12/12** |
| `uo-wasm/tests/sheet_export_element.mjs` | **97/97** (the fall-back facet → an injected failure of the export module rejects the export; the next export works), 12 Excel-paginated PDFs from the module |
| guard (both harnesses, `sheet_element_support.mjs`) | the counting shims are replaced by the bundle itself: **0 TS engine modules in the Rust bundle** (133 inputs with code; `ENGINE_MODULES` of `tools/build-pkg.mjs` + `sheet-core` + `calc`); self-check: the frozen TS bundle has 194 (export harness 186) |
| `uo-wasm/tests/sheet_export_browser.mjs` (Chromium, the published package) | 6/6 formats = native digests, PDF, live edit, **no WebAssembly → `no-webassembly` and the message shown**, displays and names = the frozen element's, a chart sheet painted (39,411 px); wasm fetched: only `uo-sheet-editor.wasm`, `uo-sheet-export.wasm` |
| `tools/build-pkg.mjs sheet` | `rustOnly` + `engineModules: ['sheet/packages/sheet-core/', 'sheet/packages/calc/']` on the generic `assertNoEngineModules` (added by the Slides frontier): **0 TS engine modules (93 inputs checked)** |
| `uo-wasm/tests/sheet_edit.test.mjs` | 15/15 (+3: extents across a rebuild and a sheet switch, the drag preview, `reset_measures`) |
| `sheet_api` / `sheet_route` / `sheet_xls` / `sheet_export.test` | 5 + 1 skipped / 5/5 / 4/4 / 8 + 1 skipped |
| `cargo test -p uo-xlsx --features edit,facet --test edit_shell` (new) | 3/3 (items 5, 6, 7) |
| `cargo test -p uo-xlsx --all-features --lib --tests` | 35 test binaries green; `edit_parity` 16,064 facets, 16,009 equal, 55 declared (C5b-5), 0 unexplained; 800/800 results |
| `cargo test -p uo-ffi` | 16 binaries green (digests untouched) |
| clippy `-D warnings --no-deps` | clean: uo-xlsx native all-targets all-features; uo-wasm native (`sheet,sheet-edit`) and wasm32 (`sheet`, `sheet,sheet-edit`, `sheet-xls`, `sheet-export`); uo-xlsx wasm32 `view`, `edit`. `float-casts.sh` (uo-xlsx, uo-wasm) and the float-cast lints with `view,edit`: none; `grep-bans.sh` clean; rustfmt clean |
| viewport budgets (`examples/view_bench.rs`, native release; `js/bench-wasm.mjs` and the editor module's viewport, wasm; CPU shared) | native giant-1m **0.589 ms**, giant-200k 0.668 ms (≤ 1 ms); wasm viewer giant-1m 1.595 ms, editor module (the element's path) giant-1m **1.659 ms**, giant-200k 2.033 ms (≤ 2.5 ms); messages unchanged (42,963 / 48,529 B) |
| sheet vitest, `tsc` of the package (path-mapped over the main checkout's tools) | 48/48; `tsc` clean (the 6 unresolved converter imports went with the TS exporters) |
| the demo (`npm run build:demo` → `demo/build.mjs`: splitting, the engine aliases, the modules copied to `demo/chunks/`) | builds; in Chromium the showcase opens, edits and paints through the engine with the bars |

### Sizes

| | Before | After |
|---|---|---|
| the product's JS (as `build-pkg`: minified, split; pdfjs external) | 13 files, 2,275,089 B (751,750 B gzip); `index.js` 1,147,795 B; 190 engine inputs | 12 files, **674,802 B (206,601 B gzip)**; `index.js` **87,591 B**; 0 |
| `uo-sheet-editor.wasm` (`--profile wasm`, gzip -9) | 6,897,037 B / 2,365,385 B | 6,901,206 B / 2,366,365 B (+1 KB: preview, reset, extents) |
| `uo-sheet.wasm` | 3,892,293 B / 1,389,358 B (shipped) | 3,894,895 B / 1,390,845 B (not shipped) |
| `uo-xls.wasm`, `uo-sheet-export.wasm` | 314,383 B, 1,592,032 B gzip | unchanged |

### API changes (CHANGELOG 0.10, "Sheet (`@universal-office/sheet`): Rust is the only engine")

`loadXlsx`/`newWorkbook` → `Promise<void>`; new `ready`, `error`, `us-ready`, `us-error`, `us-link-click`; `formatNumeric` throws
before a module is loaded; `exportWithRust` → `exportAs` (rejects); `configureEngine({ wasm, xlsWasm, exportWasm, rules })` with
`wasm` = the editor module (`configureEditor` a deprecated alias); removed `getEngine()`, `shouldRecalcOnOpen`, the `engine`
attribute; `FontChange`/`AlignChange` (and new `Border`, `BorderEdge`, `EditResult`, `SheetErrorCode`) are the element's own
types; `fileName` no longer reaches `CELL("filename")` (the session has no command for it; the exports' `&F` still use it);
`us-edit` now fires for the single-cell writes (`setCellValue`, `setActiveCellText`, the editor's commit), as the TS did.

### Files

Rust: `uo-xlsx/src/view/mod.rs` (`Viewer::extents`), `session/{read.rs (ResizePreview, preview_size, reset_measures), mod.rs,
ops.rs (column_width/row_height_pt read the preview; resize_drag ends it)}`, `tests/edit_shell.rs` (new); `uo-wasm/src/sheet_edit.rs`
(`preview_size` through the session, `reset_measures`, `sync_viewer` carries extents and the preview). JS glue:
`uo-wasm/js/{sheet-engine.ts (SheetFrames.resetMetrics), sheet-editor-engine.ts (resetMetrics)}`. Element:
`sheet/packages/sheet/{src/{universal-sheet.ts, rust-engine.ts, format-numeric.ts, number-formats.ts, grid-layout.ts, index.ts,
chrome-app.ts, chrome.ts, sheet-engine.d.ts}, test/*, demo/{build.mjs (new), .gitignore (new)}, package.json, tsconfig.json,
vitest.config.ts, README.md}`. Harnesses: `uo-wasm/tests/{sheet_element_support.mjs, sheet_edit_element.mjs,
sheet_export_element.mjs, sheet_export_browser.mjs, sheet_open_bench.mjs, sheet_edit.test.mjs}`. Shared: `tools/build-pkg.mjs`
(`sheet`: `rustOnly`, `engineModules`; `shipSheetWasm` without `uo-sheet.wasm`; the call passes the product's extra modules),
`CHANGELOG.md`.

### Left for C2/D

- C2: delete `sheet/packages/sheet-core` and `sheet/packages/calc` (nothing in the product imports them); `sheet/package.json`'s
  `build` still builds them first; the viewer-workbook JS of `uo-wasm/js/sheet-engine.ts` (`openSheetWorkbook`, the probe,
  `SheetBook`) and `uo-sheet.wasm` serve only `sheet_api`/`sheet_route` now — keep or drop with them.
- D (Step 6): the tracked `demo/bundle.js` is the 0.9 TS bundle (not rebuilt here: the coordinator rebuilds versioned bundles);
  `build:demo` now writes `demo/bundle.js` + `demo/chunks/*.js` and copies the three modules (ignored) — the desktop app must
  ship them; `build:site-live` (single file) needs the modules next to `site/assets/universal-sheet.js`; Write's
  `build:demo-sheet` (`write/packages/editor/package.json`) has no `sheet-engine` aliases (it did not build the engine before
  either); `publish-packages.yml` no longer needs `uo-sheet.wasm` for the sheet.
- `fileName` → `CELL("filename")`: a session command to set the file name (the TS had it through `SheetCalc.fileName`).
- The bars' commands run before `ready` are disabled, but a host calling an editing method then gets an exception (decided above).

## Script fallback in the PDF (2026-12-12)

Excel's print layout (`export/print.rs`, `Pagination::Excel`) drew a character the cell's font lacked as `.notdef`. Now
`Fonts::glyph_var(var, cp)` answers the caller font that draws it: the cell's font when it has the glyph, else Excel's
measured fallback of the character's script (`uo_fonts::catalog::script_fallbacks(OfficeApp::Excel, script,
{serif: the font's PANOSE, slot_named: false})` — record `uo-fonts.md` "Script fallbacks measured in Office": Han in MS
Gothic, or Yu Gothic under a serif face; Hangul in Malgun Gothic; Arabic and Hebrew in Arial or Times New Roman; Thai in
Tahoma; the Indic scripts in Nirmala UI…), each family a caller font of that family or its metric stand-in with the
glyph (the same style first), else its open substitute (`script_substitute`: Tahoma in Thai → Noto Sans Thai, MS Gothic
→ Noto Sans JP), found by the family in its name table — so the slices of a CJK family (given with `name` =
`"Noto Sans JP#12"`) all answer as Noto Sans JP and the one with the glyph is taken. Widths (`Fonts::width`, the wraps,
`####`) and the painting (`paint_page`: one glyph run per font) both use it. The script substitutes never stand in for a
cell's absent family (`pick` skips them in its style-only fallbacks). What it asked for and lacked goes to
`PdfOptions::wanted` (the substitute, or the slice family when `PdfOptions::cjk_slices` is given), as the drawings' face
set (the Slides `FaceSet`, record `uo-pdf.md` "Script substitutes in the Slides and Sheet PDFs"). The converter's grid
(`Pagination::Converter`, the frozen TS port) is unchanged.

Tests: `tests/pdf_script_fallback.rs` — a Calibri workbook (Carlito given) with Japanese, Arabic and Thai asks for Noto
Sans JP, Noto Sans Arabic and Noto Sans Thai; given (fonts built in code), the PDF draws 日本語 and مرحبا with them
(read back through each font's ToUnicode) and the Latin cell with Carlito; with the slice table it asks for and draws the
slices. Native digests: `tests/export_wasm_cases.rs` (`uo-wasm/tests/parity/sheet-export-cases.tsv`) was NOT stale before
it: bisected, it passes at `b944d525` and its 14 PDF rows move only at `a15ad459` (below) — re-blessed.

## Missing characters keep their own text (2026-12-12)

Since uo-pdf `a15ad459` (record `uo-pdf.md`) a character no font given has is written as a CID of its own past the
font's glyphs (`maxp.numGlyphs`), mapped to `.notdef` by a `/CIDToGIDMap` stream, with its own ToUnicode entry; the
Sheet PDF takes the rule in both paginations, because `impl uo_pdf::FontProgram for uo_fonts::FontProgram` gives the
glyph count. The frozen TS wrote every one on CID 0, so the TS replay (`export_parity`, 41 PDF facets of `x1`, `cf1` and
the text trap: same content-stream length, `<0000>` → `<0ade>`…) asks for the TS's behaviour with
`PdfOptions::frozen_notdef` (default false; `export::EmbeddedProgram` hides the glyph count), as Write's server replays do
(`uo-ffi` `PdfJob::frozen_notdef`). Test: `tests/pdf_script_fallback.rs`
`a_missing_character_keeps_its_own_text_unless_frozen`.

## Right-to-left text (front D, 2026-12-13)

Measured in Excel 365 pt-BR (16.0) through the front D lab (`write/tools/bidi-lab/layout-run.mjs`: a generated workbook,
`core/tests/fixtures/rtl-layout-oracle/xl.xlsx` — font names only — with Liberation Serif 14 pt cells, a left-to-right and a
right-to-left sheet with the same 40 rows, exported to XPS by COM through `word-lock.mjs`; `xl.json`, numbers and text only).

**Rules:**

- General alignment of TEXT follows its first strong character, whatever the reading order: right for Hebrew/Arabic first,
  left for Latin first; leading digits and spaces are skipped ("123 שלום" right), a leading bracket is not ("(שלום)" left);
  "Hello world" with readingOrder RTL is left-aligned, "שלום abc" with readingOrder LTR right-aligned. Numbers stay right.
- `readingOrder` gives the base direction: 1 LTR, 2 RTL, 0 (context) = the direction of the FIRST character (not the first
  strong one: "(שלום)" and "123 שלום" are LTR). The line is ordered by the EXCEL preset (`uo-text-bidi.md`, with the new
  `AfterCloseElseBefore` bracket context); "-5,5" with readingOrder RTL is drawn "5,5-".
- Explicit `left`/`right` are absolute; the indent follows the alignment side (as LTR). Overflow follows the alignment: a
  right-aligned (Hebrew) text overflows to the LEFT, whatever the reading order.
- A right-to-left sheet (`sheetView rightToLeft`) mirrors the COLUMNS (A at the right; in the printed page too), not the cells'
  content: every text keeps its offset inside its cell (a left-aligned "X" at the cell's left + padding), a centred one is
  mirrored whole (Excel's +DEV centring offset turns with it); a left-aligned Latin text overflows to the right — into the
  columns before it.

**Implemented (viewer, `!SlidesRules::ts_no_bidi`; the TS replays set `ts_strict`):** `view/text.rs` `general_is_right` and
`base_is_rtl` (public as `uo_xlsx::view::{general_is_right, base_is_rtl}`; `ResolvedXf::reading_order`); a right-to-left base
draws the line as ONE `GlyphRun` with `rtl` (`schema/slides.uos`; never compacted into a `CellText`), which the painter fills
with `ctx.direction = 'rtl'` (the browser orders and shapes it, as for the complex scripts before); justified RTL lines place
their words from the right. The cell editor's `<input>` is `dir="auto"` (the cell's own reading order is not exposed to the
shell yet).

**Implemented (PDF, Excel pagination, feature `shape` — uo-sheet-export, uo-ffi):** `export/print.rs` aligns general text by
the same rule and keeps each line's base direction (`TextItem::rtl`); `export/print_shape.rs` orders a line that needs it (an
RTL base, an RTL or complex-script character) by the EXCEL preset, cuts it by the caller font that draws each character
(`Fonts::glyph_var`; marks and joiners stay with the font before them), shapes each run with `uo_fonts::shape` in its level's
direction and rounds each advance to printer dots (Excel's GDI widths), and the page writes the glyphs with
`uo_pdf::PageWriter::shaped_glyphs` (one CID per glyph and cluster text, the marks' offsets as baseline shifts). A right-to-left
sheet's page is mirrored about the print area (`mirror_cells`: fills, gridlines, borders; each text with its cell or heading).
The converter pagination (`export/pdf.rs`, the TS replays) is unchanged.

`uo-wasm/tests/parity/sheet-export-cases.tsv` (the native digests of the wasm export cases): 2 rows re-blessed, the
Excel-paginated PDFs of `dr1-0002` and `dr1-0003`, the two workbooks with a right-to-left sheet (now printed mirrored); the
wasm module gives the same 540/540.

**Tests:** `tests/rtl_text.rs` — the general alignment on 25 rows and the visual order on 29 rows against Excel; the printed
lines' left edges on both sheets, 76/76 within 1 pt (the long Hebrew rows overflowing the page and the indented rows left out:
the Excel print does not apply the indent yet, in either direction — outside front D).

**Not done (follow-up):** the viewer does not mirror the grid of a right-to-left sheet (column A at the right: headers,
hit testing, scrolling, frozen panes, selection — a shell and viewport change of its own; the camera render already mirrors);
the drawings of a printed right-to-left sheet are not mirrored; rich-text cells with an RTL base keep their pieces' logical
order; the overflow of a mirrored sheet keeps the extent its left-to-right neighbours give; asymmetric print margins of an RTL
sheet are mirrored about the print area (not measured).

## The cells on paper — Excel measured (2026-12, the conformance corpus)

`export/print_cells.rs` (fills, borders, gridlines, headings, marks) and `export/print_text.rs` (texts) replace the first cut of
"Print pagination": the print reads the formats of the SCREEN (`PaintFrame`: own format, table and pivot style, conditional
format), so `Ctx`'s `GridCell` only gives the displayed value. Measured with Excel 365 pt-BR on "Microsoft Print to PDF"
(`sheet/print`, and `sheet/cells`, 15 small workbooks made for it); dots of 600 dpi.

- A cell is painted 4 dots inside its edges. **Gridlines** are 1 dot at the edge + 4.5; there is none inside a merged cell, at
  the edges of a filled cell, where a border is, or where an overflowing text crosses it. The **outer frame** is 8 dots, and
  the last line of each direction is drawn under it (not the first). The lines of the **headings** are 8 dots.
- **Black and white**: no fill, black texts and lines, the gridlines go through the filled cells. **Draft**: no fill, border,
  gridline or drawing; the texts keep their colours.
- **Borders** (dots): hair 1; thin 8; medium 16; thick 24; double two lines of 8 with 8 between. Dashes: dashed 24 8; dash-dot
  72 24 24 24; dash-dot-dot 72 24 24 24 24 24; medium dashed 72 24; all counted from the corner of the page, but "dashed", whose
  dashes and ends are 4 dots further along. Dotted is a tile of 4 on and 4 off. Slanted dash-dot has parallelograms whose upper
  (or left) side is 16 dots further along than the other one. At the edge of a page only the page's own cells have a say. An
  overflowing text hides the borders it crosses, as it does the gridlines; with gridlines the frame cuts the borders at its
  outer side (at the left and the top at its inner side).
- **Corners** (`Meet` in `print_cells.rs`; `sheet/cells/edge-*`: 7 x 7 pairs of styles in a crossing, the four T joints, a box,
  and a change of style along a line). One border has the corner: hair < dash-dot-dot < dash-dot < dotted < dashed < thin <
  medium-dash-dot-dot < slanted < medium-dash-dot < medium-dashed < medium < thick, the order of the edge of two cells. A
  double border is before all when it goes on over the corner and after all when it ends there. The owner covers the whole
  width of the strongest one across, the others end at its side; so a gridline does too. Of two alike the horizontal one has
  the corner, but the one at the top left of a box is the vertical one's. A line that nothing crosses goes to the dot of the
  corner. Of two double ones the inner line stops 4 dots from the corner, on the side of the other, and the outer one goes 12
  past it.
- **Automatic rows** are the fit of the screen (`grid/fit.rs`) x the printer's row / screen row; the fit now also wraps justified
  and distributed texts, takes the indent off the width and measures each run of a rich text with its font.
- **The printed range** without a print area takes in the columns an overflowing text covers. A column wider than the page is
  cut at the margin.
- **Texts**: booleans and errors are centred, and errors are in the language of the formats; an indent is three spaces of the
  Normal font; top = 8 + ascent, centred = floor((height - rows of the lines) / 2) + 8 + ascent; vertical justify and
  distribute spread the lines, the horizontal ones the words; `fill` repeats what fits; `centerContinuous` centres over the
  empty cells after it; shrink to fit lowers the size by whole dots; a word wider than the cell is cut.
- **Where a text stands** (`SheetGeom::under`; `sheet/cells/base-*`: ten families, 6 to 36 pt, three zooms, seven Normal fonts).
  At the bottom of a row the line is `round(n q)` dots over it, `n` = the largest descent in the row on the SCREEN (px; the
  Normal font counts always, a cell's font when the cell is at the bottom and not turned, also an empty one's and the row's own),
  `q` = (the Normal font's descent on the printer + 8) / (its descent on the screen + 1). At a zoom `z` it is `(that + 8) z - 8`. A
  merged range stands on its own font. A **rich text** stands `2 u - d` over the bottom when that is more than `u`, `u` = the
  above and `d` = the descent of its last line (a lowered run goes a fifth of its size further down). At the top the line is 8
  dots and the font's height over it down, which for the hinted families is the one of the hinted glyphs (`TOPS`); in the middle
  half of what is left is cut to whole dots towards 0.
- **Rows with accounting underlines or raised and lowered texts** are as high as what their fonts have over the line and under
  it, each the largest: both accounting underlines take 3 times their thickness under it; a raised text what its font of 2/3 has
  over the line half an em up; a lowered one what it has more under it, and as much over it. The second line of the double
  underline is cut at the bottom of a row that is only as high as its text.
- **Turned text**: general is left for 1 to 89 and -90 degrees, right for 90 and -1 to -89, centred when stacked. The margins
  of the turned box are in `turned`. The **row** it asks for (`rotated_height_px`, exact in 480 rows): `round(w sin + line cos) + 2
  round(pad sin) + 1`, `pad` = ceil(digit width / 4), and 2 px more for a number; straight up or down `w + 2 pad + 1 + max(2,
  floor(w / 28))`. Straight up or down a text that **wraps** has as many lines as fit side by side in the column, `floor((column -
  2 pad - 1) / line)`, and the row is as low as they allow (`turned_wrap_px`); on paper the lines are as long as the row less 24
  dots. The screen draws these lines too, and turned numbers (`TextArgs::turned_as_text` off).
- **The pane of the drawings** goes on 8 dots at the right and at the bottom of the page without gridlines; with them it ends at
  their frame. A row with a thick border under it (`thickBot`) has a pixel more under its line.
- **Headers**: Excel makes the letter after each `&` a capital when it reads the file, also after the second one of `&&`:
  `a&&b` prints `a&B` (all code letters; `sheet/print/hf-escape-*`).
- **Rich text**: a run with properties has only those (no colour = black, whatever the cell's font); a run without any is as the
  cell. Superscript is raised half an em and subscript lowered a fifth, both 2/3 of the size.
- **Lines**: the underline is at (position + half the thickness) of the font Office has, the double one a thickness over and
  under it, the strike a quarter of an em up; the accounting ones run along the cell at the descent (under a number: along
  it) and take 4 screen pixels a thickness from the row.
- **General** takes floor(pixels / digit width) - 1 characters, and one digit is always written; `#` are 46.5 dots each,
  15.5 from the end.
- **Conditional formats**: colour scales, formats and borders as on the screen; a bar has 16 dots around it and 8 at the right;
  icons are vectors of 100 dots after Excel's pictures of 24 px (the arrows and circles; the others are those of the screen).
  **Gradients** are exact shadings (Excel rasterizes the oblique ones): the gradient is turned in a square and stretched to the
  cell, on the screen too (`ts_gradient_axis`), so at 45 degrees the lines of one colour go from corner to corner; 20 angles and 5
  rectangles are Excel's pixels but for its 40 steps (3 of 255 in the middle).
- **Header with `&G` and text**: the picture stands in the line, 16 dots under the baseline, with 12 dots to the text.

Not there: an oblique text that wraps (Excel breaks it letter by letter in an automatic row).

**What keeps it fast** (against the first cut, seven sheets of 50,000 to 200,000
cells cost -40 to +8 % in CPU cycles; before this, +48 to +82 % in CPU time):

- A page loads of each row its own columns, the turned texts, and on each side only as far as a cell with a text
  (`GridRow::load_print`): a sheet of n columns no longer formats n cells on each of its n / 10 pages.
- A text is written with a clip only when its ink reaches it (`outside_clip`, the outlines of the ASCII glyphs), and the texts of
  a row that only go under it (every descender of a page printed small) share one; the fills and
  the solid lines of one look that follow each other go in one path; the gradients of the same colours share one function.
- Nothing is quadratic in a text: lines add the widths of their words (a shaped line is measured whole only within 5 % of the
  limit), and what is over or under the page is not written. The width of a character and its fallback font are kept.
- A page has at most 200,000 rectangles of data bars, and a path gradient no more pixels than the page shows.

**Rules that came with it** (`SheetRules`, all on in `ts_strict()`, off = Excel): `ts_unwritten_zero` (a formula without a stored
value whose result is 0 stays empty; Excel shows 0), `ts_fill_retypes` (Fill Down enters the text of a number again, 15 digits;
Excel copies the value), `ts_last_clr` (a theme's `sysClr` is its `lastClr`; Excel takes the system's window and text colours),
`ts_fit_wrap_only` (the row fit wraps only `wrapText`, with the cell's font), `ts_gradient_axis` (above).

**BIFF5/7 fills**: Excel reads the colour 47 of a fill as 22, the silver, whatever the palette has at 47; a font takes the palette's
(measured with the indexes 8 to 63 as the first colour, 22 and 46 to 48 as the second: `files/xls/biff5-gaps`).
