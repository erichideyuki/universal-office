# Rust as the only engine — removal plan (0.10)

Decided by the maintainer on 2026-11-25: the TS engines of Write, Sheet and Slides go away and the `engine` attribute
disappears; the old C#-only port in `dotnet/` goes too (the NuGet ids move to the facades in `core/dotnet`);
`@universal-office/converter` stays, implemented on Rust. Further decisions:

- **No WebAssembly = no fallback.** The components show a clear error without WebAssembly; wasm2js for the modules other
  than the Write viewer is a possible later opt-in package, not part of this plan.
- **PDF → HTML/Markdown**: the first 0.10 release keeps `pdfjs-dist` (npm) and PdfPig (NuGet) for reading PDF, so the
  Rust converter ships now; a Rust PDF reader replaces them afterwards.
- **Public APIs may break in 0.10** (CHANGELOG + migration notes): `@universal-office/compare`'s TS-model exports,
  `formatNumeric`, the Write type re-exports from docx-core, the old NuGet read models, `UniversalOffice.Core`
  (deprecated on nuget.org).
- The parity reference stays the FROZEN TS outside the repo (`UO_TS_ROOT` = `clickcompliance-docx`, `ts-ref-092`) and
  the frozen C#; nothing in the repo may depend on the in-repo TS engines afterwards.

The inventory (2026-11-25, worktree at `fde84f7b`) that this plan follows is summarised per step; line counts are
non-test TS lines.

## Step 0 — move what the Rust side reads from the TS packages

- Fixtures read by Rust tests: `write/packages/docx-layout/test/oracle` (32 MB, Word oracle), `docx-core/test/fixtures`
  (an `include_bytes!` in `uo-opc/tests/parity_support/quirks.rs`), `sheet/packages/calc/test/oracle`,
  `slides-core/test/fixtures`, `write/tools/layout-oracle/cases` → under `core/tests/` (or the owning crate).
- `core/crates/uo-wasm/js/hyphen-patterns.mjs` imports the 7 hyphenation pattern modules from docx-layout → move them
  into `uo-wasm/js/hyphen/`.
- Browser A/B harnesses (`uo-wasm/tests/browser/*_switch*.mjs`, `sheet_edit_element.mjs`, `sheet_export_*.mjs`) build
  the TS element from this repo → point the TS side at the frozen roots. `uo-text/js/capture-oracle.mjs` and
  `wasm-check.mjs` import the in-repo `calc/src/collation.ts` → frozen root.
- .NET: `UniversalOffice.Docx.FrozenSuite`/`.Parity` link C# files from `dotnet/tests`; `uo-docx/dotnet-harness`
  references `dotnet/src` → point at a frozen C# checkout.

### Step 0 as built

Convention: fixture trees shared by several crates live in **`core/tests/fixtures/<tree>/`** (moved with `git mv`, no
content edits); data only one crate reads stays in that crate's `tests/` (as `uo-docx-layout/tests/oracle_wc` already
does).

| Old path (= the capture key prefix) | New path | Files |
|---|---|---|
| `write/packages/docx-layout/test/oracle` | `core/tests/fixtures/word-layout-oracle` | 5,506 (2,742 `.docx` + `.word.json`, 32 MB) |
| `write/packages/docx-core/test/fixtures` | `core/tests/fixtures/docx` | 23 (`doc/*.doc` + `.word.docx`, `revisions/word.json`) |
| `sheet/packages/calc/test/oracle` | `core/tests/fixtures/calc-oracle` | 71 (9.1 MB) |
| `slides/packages/slides-core/test/fixtures` | `core/tests/fixtures/slides` | 2 (`Chivo-regular.fntdata`, README) |

- **Capture keys stay the old repository paths**: the committed captures (`uo-opc` `opc.cap`, `uo-docx` `parity/*.capture`
  and `d3/corpus.list`, `uo-image` `image.capture`, `uo-fonts` `fonts.cap`) were written by the frozen TS over the old
  layout, which the frozen checkouts still have. One table maps them: `uo_testkit::fixtures` (`path(root, key)`,
  `key(root, file)`, the `WORD_LAYOUT_ORACLE`/`DOCX`/`CALC_ORACLE`/`SLIDES` constants), its twin in
  `uo-testkit/js/testkit.mjs` (`MOVED_FIXTURES`, `corpusKey`, `corpusPath`, `fixtureDir`) for the capture scripts, and
  `Scripts.CorpusPath` in `uo-docx/dotnet-harness` (falls back to the key under a frozen checkout). No capture changed.
- `write/tools/layout-oracle/cases` did **not** move: Rust reads nothing from it at run time (only doc comments name the
  generators), and it is the COM side of the Word lab, which stays (Step 6). The lab now writes and reads its groups in
  `core/tests/fixtures/word-layout-oracle` (`run.mjs`, `report.mjs`, the `analyze-*`, `wcpage*` cases).
- Hyphenation: the 7 hyph-utf8 pattern modules are copied (licence headers kept; the type import of `../liang.js`
  inlined) to `core/crates/uo-wasm/js/hyphen/<id>.ts`, which `hyphen-patterns.mjs` imports. Until the TS layout is
  deleted a bundle with both engines carries each language twice (lazy chunks). `write/tools/hyphen/gen-patterns.mjs`
  still writes the TS copies only.
- `uo-text/js/capture-oracle.mjs` and `wasm-check.mjs` import `collation.ts` from `UO_TS_ROOT` (default
  `clickcompliance-docx`; identical to the in-repo file).
- .NET: the frozen `Editing/*.cs` (12 files, byte-identical to `dotnet/tests/UniversalOffice.Tests/Editing` and to the
  frozen checkout) are copied to `core/dotnet/FrozenTests/Editing`, linked by `FrozenSuite` (all), `Parity` and the D3
  harness (`DocxBuilder.cs`, `SampleTemplate.cs`). The D3 harness references the frozen C# through
  `-p:UoFrozenCsRoot=<checkout>/dotnet/src/UniversalOffice.Docx` (default `clickcompliance-docx`, whose `dotnet/src`
  is identical to the in-repo one).
- The TS packages' own tests and tools (docx-layout, docx-core, calc, slides-core), the old `dotnet/tests`, the desktop
  smoke tests, `tools/gen-parity-*`, `tools/bench/opc` and the Write labs read the new paths, so they keep passing until
  the deletion.
- Left for later steps: TS **sources** some Rust tests hash or read (`uo-docx` `data_tables.rs` and
  `drawing_contour_unit.rs` check the `// source:` sha256 of `docx-core/src/{word-styles,style-names-es,table-styles-builtin}.ts`
  and `shared/drawingml/src/shape-styles.ts`; `uo-drawingml` `src/tables/tests.rs` reads `shared/drawingml/src`;
  `uo-opc` `cfb_ts_parity.rs` reads the three TS `cfb.ts` when present) — Step 3 must freeze or drop those checks;
  the viewer demo's sample list (`write/packages/viewer/demo/main.ts`, served from `write/`) still points at
  `docx-core/test/fixtures/doc`.

## Step 1 — port the gaps (per product)

| Id | Gap | Est. |
|---|---|---|
| W1 | `.doc` open in the editor and viewer through a `uo-doc.wasm` (Rust D4), like `uo-xls.wasm` | 1 h  **Done 2026-11-25** (uo-bindings.md "Write viewer and .doc without the TS engine (as built)"; `uo-doc.wasm` bytes = native D4 over the 4,019-input D4 corpus; the editor's `.doc` load is asynchronous, W12-1) |
| W2 | Viewer: `goToBookmark`/`getLinks`/`getCustomInlines` (SW-5) and plugin inline renderers (SW-7) from Rust | 3 h  **Done 2026-11-25** (same record; SW-6 closed too; guard: 0 engine uses; viewer harness on the frozen TS) |
| W3 | Editor chrome previews off docx-core/drawingml (data to shell, pixel helpers as wasm exports) | 3 h  **Done 2026-11-25** (uo-bindings.md "Write editor chrome without the TS engine (as built)"; chrome kit + `shell_chrome.rs`; guard: 0 engine uses over every editor harness routine and a full gallery crawl; editor harnesses on the frozen TS) |
| W4 | `<universal-write>`: extract the shell from `universal-write.ts` (23.5k), Rust as the only path | 8 h  **Done 2026-11-26** (wave C1; uo-bindings.md "Write Rust-only (as built)": the element 23,526 → 4,401 lines, the document API delegates to `engineImpl`; 0 TS engine modules in `write`/`document-viewer`) |
| W5 | `<universal-write-diff>` + `@universal-office/compare` on the Rust diff (diff-view export, bytes API) | 4 h  **Done 2026-11-25** (uo-bindings.md "Diff on Rust (as built)"; `uo-compare.wasm`; guard: 0 engine modules) |
| S1 | Sheet: reads, grid geometry, hit tests, comments/links/validation from the session (TS mirror gone); chart sheets in the editor module | 8 h  **Done 2026-11-25** (uo-xlsx.md "Sheet without the TS mirror (as built)"; guard: 0 engine uses) |
| S2 | Sheet: measurer in the editor module (autofit, wrap fit); calc function/locale tables as data | 2.5 h  **Done 2026-11-25** (same record; `formatNumeric` kept, Rust-backed) |
| P1 | Slides editor: read queries (hit tests, selection, getters, layouts, find, a11y) from Rust | 5 h  **Done 2026-11-25** (uo-bindings.md "Slides without the TS model (as built)"; guard: 0 engine uses) |
| P2 | Slides: blank deck from Rust (`uo_slides_editor_blank`); module readiness for the sync APIs | 1 h  **Done 2026-11-25** (same record: no TS model under `engine="rust"`, ever) |
| P4 | Slides: `slides-pdf` wasm feature + pptx Markdown/HTML port (converter parity) | 4 h  **Done 2026-11-25** (`uo-slides-export.wasm`; uo-pptx.md "Exporters", uo-bindings.md "Slides export in the browser") |
| P5 | Slides: transitions, media math and light tables into shell/wasm | 1.5 h  **Done 2026-11-25** (same record as P1) |

## Step 2 — Rust as the only path, per product

Remove `engine`, the fail-closed and fallback paths and the TS mirrors; module readiness explicit (sync `load*` /
`newPresentation` wait for the module, as the Slides viewer does); clear error without WebAssembly.

- **Sheet: done 2026-11-26** (wave C1; uo-xlsx.md "Sheet Rust-only (as built)"): one engine — every workbook opens once in
  `uo-sheet-editor.wasm` (`uo-sheet.wasm` no longer shipped; giant-1m 9.9 MiB instead of 19.1); `loadXlsx`/`newWorkbook`
  return the open's promise (`ready`), editing before it throws, `us-error` + a visible message without WebAssembly; the 21
  TS engine files of the package deleted (`src/` −9,131 lines), exports only through `uo-sheet-export.wasm`, `formatNumeric`
  Rust-only; the eight "Left for step 2" items closed (extents, drag preview, late fonts, Write's hyperlink rule; the undo
  after a waiting fit measured as already correct). Element harnesses vs the frozen TS: 851/851, read 10,968 + 24 declared,
  keyboard 1,350, Excel 12/12, exports 97/97, Chromium 6/6 + no-WebAssembly; build-pkg and the harnesses: 0 TS engine
  modules in the bundle (JS 2.28 MB → 675 KB). Nothing in the product imports `sheet-core`/`calc` (C2 deletes them).

- **Write: done 2026-11-26** (wave C1, with W4; uo-bindings.md "Write Rust-only (as built)"): `<universal-write>` and
  `<universal-document-viewer>` have no TS path, no `engine` attribute, no routing/fail-closed machinery; module readiness
  explicit (`whenReady()`/`ready`, loads before it queued, other calls throw); `uw-engine-error`/`udv-engine-error` + a visible
  message without WebAssembly; public types re-homed in `write/packages/editor/src/write-types.ts`; 20 TS-only editor/viewer
  modules deleted; build-pkg and the harnesses: 0 TS engine modules (JS: `write` 6.04 → 2.95 MB, `document-viewer` 3.29 →
  1.21 MB). The formatting policy reaches the session (paste conversion and list levels as 0.9; record, Left 1 closed). Nothing in the
  products imports docx-core/docx-layout (C2 deletes them; `shell-pure.test.ts` and `hf-templates.test.ts` use them as reference).

- **Slides: done 2026-12-01** (wave C1; uo-bindings.md "Slides Rust-only (as built)"): `<universal-slides-viewer>` and
  `<universal-slides>` have no TS path and no `engine` attribute; module readiness (`rustReady()`) is the only path, the engine code
  cached per page; `us-engine-error` (`reason` `no-webassembly`/`load`) + a visible message without WebAssembly; exports only
  through `uo-slides-export.wasm`, `.ppt` only through `uo-slides-ppt.wasm`; `deck-edit`/`xml-edit`/`history`/`blank-deck` deleted
  (−2,295 lines; public types in `edit-types.ts`). A trap no longer loses the editor's presentation: a journal of the calls since
  the opened bytes is replayed on a fresh instance (`edit-journal.ts`, `uo_slides_editor_session_id`). The animation gap is closed
  (cause: `fontsReady()` did not wait for the deck's family resolution; fixed). Harnesses vs the frozen TS: editor 2,460/2,460
  steps, saves 360/360, reads 2,780/2,780, trap recovery 6/6 + checkpoint; viewer 1,040/1,040 slides, anim 7,221/7,221, links
  998,400 points 0 different; build-pkg and the harnesses: 0 TS engine modules (JS: `slides-viewer` 1.50 MB → 192 KB, `slides`
  2.20 MB → 694 KB). Nothing in the products imports slides-core/charts/drawingml (C2 deletes them).

## Step 3 — delete the TS engines (dependents first)

Write: editor/viewer TS bodies → `compare` TS → `docx-layout` → `docx-core`. Sheet: painters and mirror → `calc` →
`sheet-core`. Slides: `deck-edit`/`xml-edit`/`history`/`blank-deck` → `slides-core`. Then `shared/charts`, and the
engine parts of `shared/drawingml` and `shared/fonts` (the resolver, catalog, embedding dialog data and
`system-fonts.cjs` stay; `shared/ui` and `shared/spell` stay).

## Step 4 — converter on Rust

npm: `convert`/`OfficeConverter`/`detectFormat` stay as the JS shell dispatching to wasm modules (docx export entry,
`uo-sheet-export.wasm`, `slides-pdf` + pptx MD/HTML), fonts from `@universal-office/font-files`; `pdfToHtml/Markdown`
keep `pdfjs-dist` for the first release. Then delete `docs-`/`sheets-`/`slides-processing` and the converter's TS
`docx/`, `xlsx/`, `pptx/`, `pdf-writer/`. Output changes (e.g. `docxToPdf` now the full layout PDF) go in the CHANGELOG.

## Step 5 — .NET

Facades take the NuGet ids (Docx gains `.doc` conversion and Markdown/HTML; Pptx gains Markdown/HTML;
`UniversalOffice.Converter` facade with PdfPig for PDF input in the first release); native-pack CI (G14) and
`publish-packages.yml` switched to `core/dotnet`; `UniversalOffice.Core` deprecated; delete `dotnet/` and
`tools/gen-parity-*.mjs`.

## Step 6 — infrastructure

Root scripts (`install:all`, `build`, `test`, `lab:*`), `ci.yml`, `rust-core.yml`, demos and desktop (wasm chunks),
site bundles (`site/assets/*.js` rebuilt with chunks), labs (the COM side stays; the "ours" side moves to Rust or the
frozen roots), READMEs (`engine="rust"` text), `docs/`, `CLAUDE.md` (package map and the "um lugar só" sections).

## Order and parallelism

Wave A (parallel, separate files): Step 0 · Sheet S1+S2 · Slides P1+P2+P4+P5. Wave B: Write W1–W3, W5, then W4.
Wave C: Step 2 + 3 per product as each one's gaps close. Wave D: Steps 4–6. Each wave verified in an isolated snapshot
and committed on `rust-core`; nothing pushed or published.
