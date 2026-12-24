# UniversalOffice Rust core (0.10)

The one implementation of the UniversalOffice engines (Write, Sheet, Slides, the converter): compiled to WebAssembly for
the web components, the desktop app and `@universal-office/converter`, and to a native library (`uo-ffi`, C ABI) for the
.NET facades in `dotnet/`. Since 0.10 it is the only engine — the TypeScript engines and the C#-only port of 0.9 are gone
(`docs/rust-only-plan.md`). Built module by module with the `rust-port` workflow (`.claude/skills/rust-port/SKILL.md`):
exact parity with the frozen 0.9 TS engines (outside the repository: `tools/lib/frozen-ts.mjs`, `UO_TS_ROOT`), a measured
memory-leak gate, security checks and benchmarks.

## Layout

| Path | What |
|---|---|
| `crates/uo-opc` | containers: zip, deflate, CFB, XML, OPC packages and their limits |
| `crates/uo-fonts` | sfnt fonts, metrics, kerning, outlines, subsetting, embedding, hyphenation patterns |
| `crates/uo-drawingml` | DrawingML: preset shapes, colour modifiers, raster effects, 3D bevel, image adjustments (Write and Slides) |
| `crates/uo-dml-render` | DrawingML shapes, pictures, tables, SmartArt and metafiles as a display list (Slides and Sheet drawings) |
| `crates/uo-charts` | the chart engine (`c:chartSpace`, `cx:chartSpace`) shared by Slides and Sheet |
| `crates/uo-numfmt` | Excel number and date formats |
| `crates/uo-image` | raster codecs (headers, RGBA decoders) with limits for untrusted input |
| `crates/uo-text`, `crates/uo-jsnum` | JavaScript text and number semantics the engines reproduce exactly |
| `crates/uo-render` | the display-list vocabulary shared by every producer and painter, and the painter helpers |
| `crates/uo-pdf` | the PDF writer (and XPS) |
| `crates/uo-docx` | Write: the document model, reader and lossless writer, the editing session, the Editing API, `.doc`, ODF, the exporters and the comparison |
| `crates/uo-docx-layout` | Write: the page layout engine (measured in Word) |
| `crates/uo-xlsx`, `crates/uo-calc` | Sheet: the workbook, the editing session, `.xls`, the exporters; the cell store and the calculation |
| `crates/uo-pptx` | Slides: the deck, animations and playback, the editing session, `.ppt`, PDF and Markdown/HTML |
| `crates/uo-wasm` | the WebAssembly modules (one build per feature set: see below) and their JS glue in `js/` |
| `crates/uo-ffi` | the C ABI the .NET facades P/Invoke |
| `crates/uo-codec`, `tools/uo-schema`, `schema/` | the schema-driven codec of the wasm messages (`cargo run -p uo-schema -- generate` / `check`) |
| `crates/uo-alloc`, `crates/uo-testkit` | the counting allocator of the memory gate; parity tooling (captures, replays, generators) and the text format of the conformance corpus |
| `crates/uo-conformance`, `tests/corpus/` | Office documents kept as text with the answers of Word, Excel and PowerPoint, and the suite that compares the engines with them (`tests/corpus/README.md`) |
| `dotnet/` | the NuGet facades `UniversalOffice.Docx`, `.Xlsx`, `.Pptx`, `.Converter` over `uo-ffi`, the boundary layer `UniversalOffice.Native`, their tests and smoke tools |
| `tests/fixtures/` | fixture trees shared by several crates (Word layout oracle, calc oracle, converter and `.NET` inputs) |
| `licenses/` | the third-party notices shipped in the npm modules and the NuGet (`node tools/licenses/gen-notices.mjs --check`) |
| `fuzz/` | fuzz targets (cargo-fuzz, its own workspace; a stable driver runs them without libFuzzer) |
| `docs/` | the plans, `HANDOFF.md` and one record per ported module (`docs/modules/`) |

## The WebAssembly modules

Each product ships the builds it needs in its package's `chunks/` (`tools/build-pkg.mjs` checks every module's exports
and notices and refuses a test build):

| Module | `uo-wasm` features | Shipped in |
|---|---|---|
| `uo-write.wasm` | `write` | `document-viewer`, `write` (viewer entry) |
| `uo-write-editor.wasm` | `session` | `write` |
| `uo-doc.wasm` | `write-doc` | `write`, `document-viewer` (only for a `.doc`) |
| `uo-compare.wasm` | `compare` | `compare`, `write` |
| `uo-sheet-editor.wasm` | `sheet,sheet-edit` | `sheet` |
| `uo-xls.wasm` | `sheet-xls` | `sheet` (only for a `.xls`) |
| `uo-sheet-export.wasm` | `sheet-export` | `sheet`, `converter` |
| `uo-slides.wasm` | `slides` | `slides-viewer` |
| `uo-slides-editor.wasm` | `slides,slides-edit` | `slides` |
| `uo-slides-ppt.wasm` | `slides-ppt` | `slides-viewer`, `slides` (only for a `.ppt`) |
| `uo-slides-export.wasm` | `slides-export` | `slides`, `converter` |
| `uo-docx-export.wasm` | `docx-export` | `converter` |

```shell
cargo build -p uo-wasm --features <features> --target wasm32-unknown-unknown --profile wasm
# then copy target/wasm32-unknown-unknown/wasm/uo_wasm.wasm to target/pkg-wasm/<module> (where build-pkg looks)
node ../tools/build-converter-wasm.mjs           # the converter's three modules into target/pkg-wasm
```

## Commands

```shell
cargo test --workspace --all-features            # tests, memory gate on (counting allocator)
cargo conformance                                # the engines against Office, about 15 s: no Office, no Office font
cargo clippy --workspace --all-targets --all-features -- -D warnings
node tools/check-changed.mjs [base]              # local lint gate: clippy native + wasm32 and the bans, only on the
                                                 # crates changed since base (default HEAD) and their dependents
cargo test -p uo-docx --all-features --test all parity_d2b_f7_ops::   # uo-docx's integration tests are ONE binary
                                                 # (tests/all.rs): pick a file with `<file>::`
cargo build -p uo-wasm --features count --target wasm32-unknown-unknown --profile wasm
node --expose-gc --test crates/uo-wasm/tests/boundary.test.mjs
dotnet test dotnet/UniversalOffice.Docx.Tests    # each facade's tests build uo-ffi with the counters
cargo run -p uo-schema -- check                  # the committed generated codec files match schema/*.uos (CI)
cargo +nightly miri test -p uo-alloc --features global --target x86_64-unknown-linux-gnu
node ../tools/check-no-ts-engine.mjs             # nothing imports the deleted TS engines (CI)
```

Fuzzing (from `fuzz/`; Linux, or Windows with the MSVC ASAN runtime on `PATH`):

```shell
cargo run --release --no-default-features --features fallback --bin seed   # corpus/ from repo documents
cargo +nightly fuzz run <target> -- -max_total_time=600
cargo run --release --no-default-features --features fallback --bin fallback -- --secs 60   # stable, no libFuzzer
```
