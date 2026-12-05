# Frozen DrawingML tables of the TS engine (data)

Byte-identical copies of five data modules of `shared/drawingml/src` from the frozen TS
reference (the same files at `clickcompliance-docx` commit 6c69a5a9 and at `ts-ref-092`,
tag v0.9.2), kept as test data when `shared/drawingml` left the repository with the other TS
engines (`core/docs/rust-only-plan.md` Step 3). They are not built, bundled or shipped: no
product imports them.

| File | What | Read by |
|---|---|---|
| `preset-defs.ts` | the 187 preset shape definitions (from ECMA-376 `presetShapeDefinitions.xml`) | `uo-drawingml` `src/tables/tests.rs` |
| `light3d.ts` | the bevel light tables measured in PowerPoint, the profiles and the three lookups | `uo-drawingml` `src/tables/tests.rs`; `uo-pptx/js/lib/rust-paint.mjs` (the default `light`) |
| `bevel-word.ts` | the bevel tables measured in Word | `uo-drawingml` `src/tables/tests.rs` |
| `patterns.ts` | the 8 x 8 rows of the preset patterns | `uo-drawingml` `src/tables/tests.rs`; `uo-pptx/js/lib/rust-paint.mjs` (the default `patternRows`) |
| `adjust.ts` | the Office 2010 picture adjustment tables | `uo-drawingml` `src/tables/tests.rs` |

The Rust tables (`uo-drawingml/src/tables/*.rs`) are generated from the frozen checkout by
`core/crates/uo-drawingml/tools/gen-tables.mjs` (`UO_TS_ROOT`); the tests re-parse these copies
with an independent tokenizer and compare. Never edit them: a new measurement changes the Rust
table (and its generator input), not this record.
