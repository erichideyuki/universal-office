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

The inventory (2026-11-25, worktree at `435f44d2`) that this plan follows is summarised per step; line counts are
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

### Step 3 as built (2026-12-01)

Deleted with `git rm` (non-test + test lines of every text file):

| Tree | Files | Lines |
|---|---|---|
| `write/packages/docx-core` | 120 | 31,173 |
| `write/packages/docx-layout` | 90 | 21,566 |
| `sheet/packages/sheet-core` | 72 | 14,070 |
| `sheet/packages/calc` | 96 | 22,791 |
| `slides/packages/slides-core` | 88 | 28,137 |
| `shared/charts` | 18 | 9,979 |
| `shared/drawingml` (all of it: no shell code imported it) | 20 | 2,247 |
| `shared/fonts`: `ooxml.ts`, `subset.ts`, `eot.ts`, `embedding.test.ts`; `planFontEmbedding` and its types out of `embedding.ts`, `faceInfo`/`glyphIdsFor`/`hasTrueTypeOutlines` out of `sfnt.ts` | 4 (+2 trimmed) | 746 (+~190) |
| `tools/check-universal.mjs`, `tools/universal-packages.mjs`, `tools/browser-smoke.mjs` (audits of the TS export packages) | 3 | 371 |
| editor `shell-pure.test.ts` (shell data against docx-core) | 1 | 102 |

The fonts shell keeps `resolver`, `catalog`, `environment`, `types`, `embedding` (settings, `COMMON_FONTS`, the dialog's types),
`sfnt` (`isFontFile`, `isEmbeddable`, `standaloneFace`), `node/system-fonts.cjs`, `files/`, `packages/font-files`.

- **The frozen reference, one helper**: `tools/lib/frozen-ts.mjs` (`frozenRoot(app)` = `UO_TS_ROOT`, else
  `clickcompliance-docx` for Write and `ts-ref-092` for Sheet/Slides; `frozenPath`/`frozenUrl`/`frozenImport`; `frozenAliases`
  incl. `@frozen-ts/<repository path>` for TS lab scripts; `regeneratedPath` for the lab generators below).
- **Guard**: `tools/check-no-ts-engine.mjs` (`npm run check:ts-engine`; CI: `ci.yml` js job and `rust-core.yml` lint job) fails
  when a deleted tree is tracked again or a code file imports the packages or a path into the trees without the frozen
  mechanism (a path relative to the file itself fails even in a frozen-root file). Named exceptions: the bundle/harness guards
  that list the trees on purpose. `PENDING`: `desktop/build/gen-licenses.mjs` still copies the deleted
  `docx-layout/.../hyphen/patterns/THIRD-PARTY-NOTICES.md` (desktop frontier: use `core/crates/uo-fonts/data/hyphen/`).
- **Rust tests**: `uo_testkit::ts_root(what)` (the `UO_TS_ROOT` directory or a `SKIPPED` line). `uo-docx` `data_tables.rs`
  and `drawing_contour_unit.rs` check the `// source:` sha256 against the frozen checkout (skipped without it); `uo-opc`
  `cfb_ts_parity.rs` reads the three `cfb.ts` there. **Frozen as data**: `core/tests/fixtures/drawingml-ts/` (`preset-defs`,
  `light3d`, `bevel-word`, `patterns`, `adjust`: byte-identical, README with the origin) — `uo-drawingml` `src/tables/tests.rs`
  re-parses them on every `cargo test` (no skip), and `uo-pptx/js/lib/rust-paint.mjs` takes its default `light`/`patternRows`
  from them (CI codec and wasm jobs). The Word-measured Date & Time pictures of the editor's `hf-templates.test.ts` (they
  exercised docx-layout's `formatWordDate`) moved to `uo-docx` `tests/word_unit.rs`
  (`date_time_dialog_pictures_as_measured_in_word`, 32 pictures pt-BR/en-US).
- **Workspaces**: root scripts without `install:/build:/test:charts|drawingml`, `check:universal`, `smoke:browser`; `write`,
  `sheet`, `slides` build only the products; the lockfiles regenerated offline (`npm install --package-lock-only --offline`,
  stale `extraneous` entries dropped); `fflate` declared where it is used (the editor's `ole-sheet.ts` as a dependency, the three
  workspaces' tools and tests as a devDependency: it came through docx-core/sheet-core before); editor `tsconfig`/`vitest`
  without the docx-core/docx-layout/collation paths; `build:demo-sheet` on the Sheet engine glue; viewer demo samples from
  `core/tests/fixtures/docx/doc` (serve the repository root). `tools/build-pkg.mjs`: `INTERNAL` without the engines, exports
  `ENGINE`/`INTERNAL`/`productAliases()` for the labs; `ENGINE_MODULES` stays as the bundle guard.
- **CI**: `ci.yml` and the npm job of `publish-packages.yml` (and `release-desktop.yml`) install without charts/drawingml;
  `rust-core.yml` `viewer`/`editor` check out and build the frozen references (`ts-main` = 6c69a5a9, `ts-ref-092` = 5332dbfa)
  and point every harness's `UO_TS_ROOT` there (they pointed at the checkout itself); the viewer job runs the viewer's own vitest
  with `UO_WRITE_WASM` (its `engine-switch.test.ts` was gone since C1).
- **Harnesses (core)**: the in-repo alias tables of `editor_switch_lib/_tsc/_vitest`, `viewer_switch`, `slides_switch`,
  `slides_edit_switch` lost the deleted packages; `support/slides-guard.mjs` skips a deleted package (as `write-guard.mjs`);
  `sheet_element_support.mjs` gives the engine aliases only to the frozen bundle; `sheet_open_bench.mjs` takes them from the
  frozen root (an earlier `--head` element); `uo-opc` `ts_budgets.mjs` and the `experiments/` scripts default to the frozen root.
- **Labs** (the COM side unchanged; nothing run here — no Office in this step):
  - *generators that wrote a TS engine source* (`styles-oracle/gen-word-styles`, `table-lab/gen-builtin-styles`,
    `textbox-lab/gen-shape-styles`, `image-lab/bevel-fit --write`, `excel-lab/gen-glyph-widths`, `gen-grid-metrics`,
    `slides/tools/gen-preset-defs.py`): write to `core/target/regenerated/<old path>` (outside git); the Rust tables come from
    those modules through the crates' `tools/gen-*.mjs`. `gen-row-descents` reads the regenerated metrics, else the frozen ones.
    `hyphen/gen-patterns.mjs` writes the Rust glue's `core/crates/uo-wasm/js/hyphen/<id>.ts` and the notices of
    `core/crates/uo-fonts/data/hyphen`.
  - *"ours" = the old TS engine in Node* (layout-oracle `report`/`analyze-vm`, textlayout `ln-diff`, revisions-oracle, notes-lab,
    nav-lab, refs-lab, textbox/image/home/page/table/doc/sections labs, corpus-lab `run-engine`/`lossless-check`/`node-fonts`,
    `pdf-smoke`, `debug-fulldoc`, `gen-plugin-sample`, excel-lab `audit-format`, ppt-lab `model-regress`, `sync-os-fonts`,
    `playback/inspect-timing`, `ppt-binary/*` through `run-ts.mjs` + `@frozen-ts`): retargeted to the frozen checkout — they
    now measure the FROZEN TS. Their Rust counterparts are the crates' oracle tests (e.g. the 2,742 Word layout documents of
    `uo-docx-layout`); porting a lab's "ours" side to the native/wasm path is left to Step 6 where wanted.
  - *harnesses that bundle a product element* (corpus-lab `run-ours`/`edit-check`/`styles-check`, page-lab `ui-shot`, ppt-lab
    `regress`/`render-deck`/`viewer-check`/`ppt-binary/render-compare`/`playback/capture-ours`): bundle with `productAliases()`
    (the elements are Rust-only, so they measure Rust); `edit-harness.ts` keeps the frozen docx-core to build inputs and the
    playback harness the frozen `playbackStateAt`. Serving the engine `.wasm` next to their bundles is Step 6 (not run here).
- **Converter (with Step 4)**: root `test` runs `test:converter`; `build:converter-wasm` (`tools/build-converter-wasm.mjs`)
  builds the three export modules into `core/target/pkg-wasm` (CI `ci.yml` runs it before `npm test`); the guard also covers
  `converter/packages/{docs,sheets,slides}-processing`; the harness alias tables lost them (frozen bundles only);
  `uo-pptx/js/capture-export.mjs` takes the office-converter checkout from `--converter`/`UO_OFFICE_CONVERTER` (no default).
- **Verification**: `uo-docx` release all features 981 passed / 0 failed (+ the three changed tests with `UO_TS_ROOT`: sources
  unchanged, shape styles, the 32 date pictures); `uo-drawingml` (the 5 re-parse tests on the frozen data), `uo-opc` (216, and
  `cfb_ts_parity` with `UO_TS_PARITY=1`; `other_fixtures` green once the .NET/converter frontiers moved their fixtures),
  `uo-testkit`; clippy `-D warnings` on the four crates (20 `needless_borrow` of
  Step 0's `fixtures::path(&root, &rel)` fixed), rustfmt, grep-bans, float-casts, `core/fuzz` check. `build-pkg` of the six
  products with fresh engine modules: 0 TS engine modules, every chunk resolved. Vitest (main checkout's tools): fonts 18,
  ui 79, spell 47, compare 9 + guard, editor 156, viewer 25, sheet 48, slides-viewer 1, slides 32; editor/viewer `tsc` clean.
  `uo-pptx/js/selftest-drawops.mjs` fails 11/12 at HEAD too (its hand-built lists lack the codec's `advances`).
- **Left**: the committed demo/site bundles and `slides/tools/ppt-lab/harness.bundle.js` still hold old TS code (rebuilt in
  Step 6, not imports); READMEs, `docs/`, `CLAUDE.md` still describe the packages (Step 6); `desktop/build/gen-licenses.mjs`
  (PENDING above).

## Step 4 — converter on Rust

npm: `convert`/`OfficeConverter`/`detectFormat` stay as the JS shell dispatching to wasm modules (docx export entry,
`uo-sheet-export.wasm`, `slides-pdf` + pptx MD/HTML), fonts from `@universal-office/font-files`; `pdfToHtml/Markdown`
keep `pdfjs-dist` for the first release. Then delete `docs-`/`sheets-`/`slides-processing` and the converter's TS
`docx/`, `xlsx/`, `pptx/`, `pdf-writer/`. Output changes (e.g. `docxToPdf` now the full layout PDF) go in the CHANGELOG.

**Done 2026-12-01** (wave D; uo-bindings.md "Converter on Rust (as built)", CHANGELOG 0.10 "Converter"): the JS shell
(`detect`, registry, `runtime.ts` for the modules and the fonts) over `uo-docx-export.wasm` (new feature `docx-export`: the
editor's HTML/Markdown exporters and the viewer's layout PDF with fonts as bytes, 4.29 MB / 1.54 MB gzip, no session),
`uo-sheet-export.wasm` and `uo-slides-export.wasm`; `pdfTo*` on `pdfjs-dist`. The three processing packages and the TS `docx/`,
`xlsx/`, `pptx/`, `pdf-writer/` deleted (their test fixtures moved to `core/tests/fixtures/converter-{docs,sheets,slides}`, keys
unchanged). Parity through the shell's public functions: HTML/Markdown byte-exact with the exporters' references (docx 13,765,
xlsx 834, pptx 4,188 outputs; the wasm module also replays the 279 synthetic D5a packages and 57 PDFs = native); against 0.9 as
shipped the differences are the declared classes. `build:pkg converter`: 0 TS engine modules, the three modules in `chunks/`
with their notices; Node and Chromium smoke 9/9 each on the published folder.

## Step 5 — .NET

Facades take the NuGet ids (Docx gains `.doc` conversion and Markdown/HTML; Pptx gains Markdown/HTML;
`UniversalOffice.Converter` facade with PdfPig for PDF input in the first release); native-pack CI (G14) and
`publish-packages.yml` switched to `core/dotnet`; `UniversalOffice.Core` deprecated; delete `dotnet/` and
`tools/gen-parity-*.mjs`.

- **Done 2026-12-01** (after wave C1, uo-bindings.md ".NET on the Rust facades (as built)"): `uo-ffi` exports `.doc` → `.docx` and
  docx/`.doc` → Markdown/HTML (`src/docx_text.rs`; 22 conversions + 110 exports = the library and pinned digests,
  `tests/parity/docx-text-native.tsv`); `UniversalOffice.Docx` gains `DocBinary` and `DocxExport`/`FromDocx` (0.9 names
  kept); Pptx already had Markdown/HTML (P4); new `core/dotnet/UniversalOffice.Converter` (the 0.9 registry over the facades,
  PdfPig for PDF input). The four packable projects take the NuGet ids with metadata and the npm version from
  `core/dotnet/Directory.Build.props` (README per package, exact inter-package versions); the native library ships in Docx for
  six RIDs (`nuget-native` matrix in `publish-packages.yml`, `-p:UoRequireRids`); `UniversalOffice.Core` gets no 0.10 (its
  deprecation text is in `docs/publishing.md`). `dotnet/`, `tools/gen-parity-*.mjs`, `tools/bench-export-pdf.mjs`,
  `tools/docx-pdf-ref.mjs` and `write/tools/doc-lab/parity-net.mjs` deleted; the 14 inputs Rust captures key moved to
  `core/tests/fixtures/dotnet` (one more row of the moved-fixtures table). `ci.yml` runs the facades' tests; the API shape
  stays as built, pending N1.

## Step 6 — infrastructure

Root scripts (`install:all`, `build`, `test`, `lab:*`), `ci.yml`, `rust-core.yml`, demos and desktop (wasm chunks),
site bundles (`site/assets/*.js` rebuilt with chunks), labs (the COM side stays; the "ours" side moves to Rust or the
frozen roots), READMEs (`engine="rust"` text), `docs/`, `CLAUDE.md` (package map and the "um lugar só" sections).

### Step 6a as built (2026-12-01) — demos, the desktop app and the site on the Rust products

- **One helper, `tools/lib/engine-wasm.mjs`**: the engine JS sources → the modules each loads with
  `new URL('<name>.wasm', import.meta.url)` (`ENGINE_WASM`, as `build-pkg`'s `ENGINE_SOURCES`), each module's env variable,
  features and identifying exports (`MODULES`, the checks of `ship*Wasm`: compiles, `needs`/`never`, no test exports, no
  counting allocator); `shipEngineModules(metafile, …)` copies, next to EVERY esbuild output that holds an engine source,
  the modules it loads (from `core/target/pkg-wasm` or the variable; missing = warning, fatal with
  `UO_REQUIRE_ENGINE_WASM=1`); `recordSiteModules` writes `site/assets/engine-modules.json` (per site bundle, each module
  with the sha256 of its sorted export names). `UO_TOOLS_ROOT` = a checkout with node_modules (as `build-pkg`).
- **Demos** — every build is a `demo/build.mjs` over the helper (package scripts `build:demo`, `build:offline-demo`,
  `build:site-live` call it; the modules are git-ignored in each demo, `*.wasm` + `chunks/*.wasm`):
  - editor (`write/packages/editor/demo`): `bundle.js` + `sheet-bundle.js` (the embedded `<universal-sheet>`, now one
    esbuild with the editor: shared chunks; versioned, `write/.gitignore` no longer ignores it) in `chunks/`, with
    `uo-write-editor`, `uo-write`, `uo-doc`, `uo-compare`, `uo-sheet-editor`, `uo-xls`, `uo-sheet-export` beside their chunks;
    `--offline` embeds the editor's module (`configureEngine({ wasm })`, binary loader: still no fetch) — it needs the local
    proprietary fonts of `tools/word-lab/fonts`, absent here, so not built; `--site` → `site/assets/universal-office.js`.
  - document-viewer (`uo-write`, `uo-doc` next to `bundle.js`; samples from `core/tests/fixtures/docx/doc`), compare
    (`uo-compare`; default pair = `site/assets/samples/rel-v{1,2}.docx`, serve the repository root), sheet (splitting:
    `chunks/` + its three modules; `--site`), slides-viewer (`bundle.js`/`controls-bundle.js` + `uo-slides`, `uo-slides-ppt`),
    slides (`chunks/` + `uo-slides`, `uo-slides-editor`, `uo-slides-ppt`, `uo-slides-export`; `--site`).
  - Headless Chromium (Playwright 1.61 of the main checkout, `chromium-1248`; screenshots `core/target/tmp/s6a/*.png`): 8/8 —
    editor (opens `estilos.word.docx`, types, `save` docx/pdf/html, opens `tabelas.doc` through `uo-doc.wasm`), the embedded
    sheet bundle (`=2+3` → CSV `5`), document-viewer (`.docx` 5 pages, `.doc`), compare (stats), sheet (`=6*7`, xlsx, CSV, PDF),
    slides-viewer (`.pptx`, `.ppt`) and its controls page, slides (add slide, `savePptx`, Markdown + PDF through
    `uo-slides-export.wasm`). The only 404s are the proprietary fonts and the open fonts `fonts:sync` copies (not synced here).
- **Desktop**: `build:demos` builds the three pages with their modules; `package.json` `extraResources` ships `*.wasm` and
  `chunks/*.{js,wasm}` for the three (the Sheet page has chunks now); the server types `.wasm` as `application/wasm` and sends a
  CSP on the editor pages (`script-src 'self' 'wasm-unsafe-eval'`, `worker-src 'self' blob:` for the spell checker,
  `object-src 'none'`, `base-uri 'self'`, `form-action 'none'`; the welcome page keeps its own `<meta>`).
  `build/gen-licenses.mjs`: hyphenation notice from `core/crates/uo-fonts/data/hyphen`, the Rust engine's notices
  (`core/licenses`, `verifyNotices` for the eleven modules' artifacts → `licenses/rust-engine/`), pdfjs-dist dropped (went with
  the converter), lit / `@material/material-color-utilities` / tslib added (they were in the pages and missing), fflate kept.
  `build/smoke.mjs` checks the engine of each editor (`whenReady`/`ready`/`rustReady`, the main module fetched) and that the CSP
  is in force (eval blocked, WebAssembly running, no other violation): **45/45** with Electron 42.5.2 (the frozen worktree's,
  hidden windows). `smoke:packaged` **not run** (the packaged app shows real windows: never on the user's desktop); instead
  `electron-builder --dir` with the cached Electron (no download) → `dist/win-unpacked` (79 MB resources, every chunk and
  module present), and the three pages served from those resources with the packaged routes in headless Chromium: 3/3.
  `release-desktop.yml`: an `engine` job builds the eleven modules once (ubuntu) → artifact → the OS jobs download them into
  `core/target/pkg-wasm` and run `build:demos` with `UO_REQUIRE_ENGINE_WASM=1`; the release job downloads only `dist-*`;
  `install:converter` dropped (no editor imports it). `RELEASING.md` says so.
- **Site**: the three live bundles rebuilt from the Rust-only products, one minified file each (`universal-office.js`
  5,494 → 2,862 KB, `universal-sheet.js` 4,560 → 663 KB, `universal-slides.js` 3,520 → 680 KB), their modules next to them
  (git-ignored, `site/assets/.gitignore`), `engine-modules.json` versioned; `live*.html` cache keys bumped.
  `tools/site/build-dist.mjs` copies the listed modules into `dist/site/assets` (skips `.gitignore`) and fails on a missing
  module or one whose exports changed since the bundles were built; `pages.yml` builds the eleven modules first (and runs on
  `tools/lib/engine-wasm.mjs`). Headless Chromium on `dist/site`: 5/5 (index; live Write/Sheet/Slides open, edit, save/export;
  `docs/write/examples.html` editor + diff). `site/assets/README.md` describes the bundles and modules.
- **GIFs**: `tools/gifs/record.mjs` over the new `publish/` (types `.wasm`; `UO_TOOLS_ROOT`, `UO_CHROMIUM`): the six GIFs
  re-recorded (39 s, ffmpeg installed, no download).
- `tools/check-no-ts-engine.mjs`: `PENDING` empty (gen-licenses fixed); green. `build-pkg` all packages green (0 TS engine
  modules; converter with `UO_TOOLS_ROOT` = the frozen worktree, the main checkout has no converter toolchain). Fonts check:
  no proprietary font.
- **Left**: `site/docs/write/examples.html` imports `universal-office.js?v=37` (docs frontier: bump the cache key);
  `slides/tools/ppt-lab/harness.bundle.js` (lab) still holds old TS code; `smoke:packaged` to run by the maintainer (shows
  windows).

### Step 6b as built (2026-12-01) — documentation, READMEs and CI

- **READMEs**: root `README.md` (one Rust engine, WebAssembly and the CSP `'wasm-unsafe-eval'` in "Browser support", how the
  `chunks/*.wasm` are served and `whenReady()` in the quick start, the NuGet table = the four facades `Docx`/`Xlsx`/`Pptx`/
  `Converter`, `UniversalOffice.Core` discontinued); `core/README.md` rewritten (crate map, the twelve `uo-wasm` modules with
  their features and packages, commands); product READMEs: viewer (`udv-engine-error` in the events, readiness and
  `configureEngine({ wasm, doc })`, the CSP directives `connect-src`/`img-src blob:`/`frame-src blob:` of SEC-M1-9, the wasm2js
  `engine: 'auto'` wording), editor (`uw-engine-error`, `uw-ready` = engine ready, `uw-change` after the edit,
  `editEmbeddedObject(at?)`), slides (the PDF limitation was 0.9's converter painter; the viewer's events on the editor). The
  NuGet READMEs were already consistent. `npm run docs:site` regenerated the four generated pages (the Sheet page was stale
  since C1); the hand-written `<universal-write>` pages (index: engine section, no `layout` attribute; events; api:
  `whenReady`/`ready`/`configureEngine`; examples: `diffDocx`) and the diff page (async `loadPair`, `loadView`, `compareDocx`/
  `diffDocx`/`configureCompare`, the engine section).
- **docs/**: `development.md` (structure without the TS packages, commands incl. `check:ts-engine`/`build:converter-wasm`/labs,
  workspaces, "The engine modules", "The frozen TS reference and the labs"), `publishing.md` (step 2 = the table of the twelve
  modules with features, variables and packages; the internal packages are `fonts`/`ui`/`spell`), `security.md` (link filters
  in every component and the Rust Editing API's scheme allowlist; S1/S6 were the 0.9 C#, gone in 0.10, gates SEC1/SEC2).
  Architecture docs: `write/`, `sheet/`, `slides/ARCHITECTURE.md` point at the crates and painters; `write/BACKLOG.md` and
  `write/COMPATIBILITY.md` only where they named deleted modules; `slides/tools/ppt-lab/playback/README.md`;
  `core/docs/HANDOFF.md` "Where things are". `core/licenses` text (and `gen-notices.mjs`, `--check` green) without
  `engine="rust"`; `uo-sheet.wasm` marked as not shipped.
- **CI**: `uo-pptx/js/selftest-drawops.mjs` passes 12/12 locally with the frozen root, 10 + 2 skipped without (its lists lacked
  the codec's `advances`). Every workflow parses; a checker (`core/target/tmp/check-workflows.py`, not committed) resolved 381
  references (paths, `npm run` scripts in the targeted `package.json`, `cargo -p`, `--features`, `--test` targets) and the
  contexts of job-level `name`/`if`/`runs-on`/`env`/`environment`/`strategy`: the only broken reference was
  `publish-packages.yml` check job reading `dotnet/Directory.Build.props` (→ `core/dotnet/`). Also in `publish-packages.yml`:
  "Test" ran before the engine modules (the converter's tests need them) → moved after "Engine modules"; the unshipped
  `uo-sheet.wasm` build dropped. `rust-core.yml` comments without `engine="rust"`.
- **CLAUDE.md**: not edited; the proposed replacement of its outdated sections is `core/target/tmp/claude-md-proposal.md`.
- **Left**: `release-desktop.yml` builds the demos without building the engine modules (the desktop frontier's demos warn and
  ship without them); historical records (`core/docs/modules/**`, `port-status.md`, `slides-sheet-port-plan.md`,
  `REVIEW-*.md`, `PLAN-VIEWER.md`, `experiments/`) keep naming the deleted packages on purpose.

## 0.9.4 brought into 0.10 (2026-12-01, gate X1)

The maintainer's answer to X1: merge `origin/main` (0.9.4, `d67463a4`; `rust-core` branched at `6c69a5a9` before it) and do
on the Rust path what the deleted TS engines did. Prepared in a scratch worktree (`.claude/worktrees/merge-094`, a real
`git merge --no-commit --no-ff origin/main` on `67ed5ba6`), transferred to the `rust-core` worktree as a staged merge.

| 0.9.4 change | Class | Done |
|---|---|---|
| Versions 0.9.3 → 0.9.4 (every package.json, lock files, NuGet, desktop, site/README links) | shell | merged; `core/dotnet/Directory.Build.props` and `docs/publishing.md` rows of the facades set to 0.9.4 too (one version for all) |
| `shared/ui` `link-address.ts` (`normalizeLinkAddress`, `parseLinkSchemes`) + tests | shell | merged as is |
| Write `link-schemes`/`linkSchemes`/`checkLinkAddress`; `setLink` → boolean; `insertHyperlink` refuses | shell + engine | element (`universal-write.ts`) checks and normalizes before the engine; `BookmarkCmd::SetLink` gained `text` (without a selection the address goes in as typed, the link is the normalized one, as 0.9.4's `insertTyped(url.trim())`); the glue returns `false` for no document/locked/no field allowed |
| Write: pasted links filtered (`withAllowedLink`, `filterPastedLinks*`) | engine (TS deleted) | `uo-docx` `session::link_address` (port of the rule; the WHATWG host check of `new URL()` ported for http/https: user info, port ≤ 65535, forbidden host code points after percent-decoding, IPv4/IPv6, `xn--` labels; non-ASCII hosts without the IDNA table), `SettingsCmd::SetLinkSchemes` (pushed by `rust-engine.ts` `syncLinkSchemes` at every document and attribute/property change), `ops/clipboard/links.rs` on rich paragraphs and tables, HTML paragraphs, cells (`paste_cells`, so HTML tables too), text box text and Paste Link; a copy only when an address changes (ids as 0.9.3 otherwise) |
| Write: `rIdWnLink<n>` relationships pruned at save (`link-rels.ts`) | engine (TS deleted) | `uo-docx` `write::parts::prune_editor_link_rels` after a lossless save (the TS regex rules ported) |
| Write dialog: Link dialog error and `decodeUri` (chrome-refs), F7 "unavailable", `linkDialog` and its labels gone | shell | merged as is |
| Spell under strict CSP (`worker.js`, `hunspell.js`, `engineState`, `retry()`), build-pkg's `entries`/`glueFile` | shell | merged as is; Write's Rust spell glue: a failing engine stores an empty list (no re-queue per paint), `spellingState`/`retrySpelling` on the element |
| Slides viewer: hidden slides skipped, `sldRg` by file position | shell + engine | `uo_slides_set_skip_hidden` (the deck's viewer map without hidden slides, all when every one is hidden), the show range compared with the presentation index; the viewer calls it at every install, the editor never |
| Slides: hidden shapes (`cNvPr hidden`, groups, layout/master) | engine (TS deleted) | `uo-dml-render` `Shape::hidden` + `is_hidden_drawing` (marked, not pruned); the emitter skips them (screen, thumbnails, PDF export), layout/master decorations dropped, `links.rs` gives them no box, the outline flag bit 6 (a11y), the editor's wire `EdShape.hidden` (schema `slides_edit.uos`) for `selectable`/`isEmptyPlaceholder`; `SlidesRules::ts_hidden_shapes` (in `ts_strict`) keeps the 0.9.2 reading for the parity replays |
| Slides: one link per run where painted, covered by filled shapes, hand only over a link, `noopener,noreferrer` | engine + shell | `Emission::covers` (`LinkCover`: list item + box) next to the existing `RunLink`s; `uo_slides_view_link_marks` (still emission or stage); `paint-slides.ts` collects the areas as it draws (the transform of each run and cover; replacement lists collect none); the viewer's `hitTestLink` = area on top (a covering shape answers with its own click action, kept from 0.10), shape clicks of unfilled shapes from the read model; `noreferrer` also with `link-schemes="any"`. Under `configureEngine({ tsStrict: true })` (the parity harnesses only) the viewer keeps the 0.9.2 rules: every slide, the shape-wide hit-test |
| `ribbon.trailing`, Help › About only with `about` (three editors), demos set `about` | shell | merged as is |
| "Opening documents on slower machines" (TS layout debounce, embedded fonts measured first, GPOS cache) | obsolete | already in the branch's base (`6c69a5a9`); the TS layout is gone (the Rust engine measures embedded fonts itself) |
| Deleted TS trees touched by 0.9.4 (`slides-core`, `docx-core`, `converter/*-processing`, `dotnet/`) | — | stay deleted (`git rm`) |

- **Declared differences** (CHANGELOG 0.10 "0.9.4 on the Rust engine"): a refused pasted link does not define the Hyperlink
  style (0.9.4's `builtinStyleId` did); the Slides link box is the engine's run box (0.9.4 took the line); the full IDNA
  mapping of non-ASCII hosts is not ported (accepted unless control/format characters). The parity references stay
  `clickcompliance-docx`/`ts-ref-092` (0.9.2/0.9.3): decks with hidden shapes and pastes of refused links now differ from
  them by design.
- **Verification** (scratch worktree, the engine modules rebuilt from it into `core/target/pkg-wasm-m094`): `uo-docx` all
  features 159 + 832 (`link_address_094`: the 30,583 TS vectors identical, paste, `setLink` text, `.rels` pruning;
  `parity_d2b_f6_session` 44,397 equal + 3 accepted by name — `PRUNED_LINK_ID_SAVES`, the freed `rIdWnLink` number reused,
  mirrored in `uo-wasm/tests/session_replay.test.mjs`); `uo-pptx` + `uo-dml-render` all green (`links.rs`
  `hidden_shapes_are_marked_not_painted_nor_clicked`; `export-pdf.tsv` re-blessed: only the PowerPoint rows of the five decks
  with hidden shapes moved, the ts-strict rows equal; `pdf_slides` `PP_LINKS` 11,713 → 11,674 links); clippy `-D warnings
  --no-deps` native (all targets) and wasm32, rustfmt per crate, grep-bans, float-casts, `uo-schema check`; strict tsc line,
  editor/viewer and slides tsc; vitest: ui 94, spell 52, fonts 18, editor 169 (`links.test.ts` 6 with the engine,
  `spelling-dialog`, `toolbar-title` +3), viewer 23 (+2 skipped as before), sheet 50, slides-viewer 9
  (`hidden-and-links.test.ts` 8: fail against the old module), slides 35; `selftest-drawops` 12/12; `slides_switch --mode
  parity` (tsStrict) 71 decks, 640 slides, 614,400 link probes, 0 different; `editor_switch_review --mode clipboard` 155 facets
  equal and `editor_switch_completion --mode all` ok (vs the frozen TS); `check-no-ts-engine` ok; `build-pkg` spellcheck
  (`worker.js`, `hunspell.js`), write, slides-viewer, slides, sheet: 0 TS engine modules.
- **Left for the coordinator**: `site/assets/engine-modules.json` (the export names of `uo-slides.wasm`/`uo-slides-editor.wasm`
  changed: rebuild the site bundles and modules); the hand-written `site/docs/write/` pages do not document `link-schemes`/`about`
  (0.9.4 did not either); `uo-wasm/tests/session_replay.test.mjs` still opens the pre-Step-0 fixture paths (fails at HEAD too).

## Order and parallelism

Wave A (parallel, separate files): Step 0 · Sheet S1+S2 · Slides P1+P2+P4+P5. Wave B: Write W1–W3, W5, then W4.
Wave C: Step 2 + 3 per product as each one's gaps close. Wave D: Steps 4–6. Each wave verified in an isolated snapshot
and committed on `rust-core`; nothing pushed or published.
