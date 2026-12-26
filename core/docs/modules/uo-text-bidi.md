# uo-text — bidi (paragraph levels and visual order) and script

Record of the rust-port workflow for a NEW shared module (plan "every script", section B1). There is no TS/C# source:
the frozen 0.9 engines have no bidi. Parity is with Office measurements (Word for Write, PowerPoint for Slides, Excel for
Sheet), never with UAX #9 alone. Status: stage 1 plan, gate 1 pending.

## Scope

- TS covered: none (new behaviour). C#: none.
- In this module: `uo_text::bidi` — paragraph embedding levels per UTF-16 unit (explicit, weak, neutral and implicit
  rules), the line step (L1, whitespace and segment separators at line end), visual runs and the visual order (L2), the
  mirroring table (Bidi_Mirroring_Glyph) and Bidi_Class/Bidi_Paired_Bracket lookups. `uo_text::script` — Script and
  Script_Extensions per code point and script runs (Common/Inherited resolved to the surrounding script, paired brackets
  sharing the script of the opening bracket), the input of the shaper's itemization.
- Left for other modules: which runs are shaped and the shaping itself (`uo-fonts-shape.md`); line breaking, alignment,
  indents, tab stops, caret and selection in RTL (uo-docx-layout C2–C5, uo-dml-render D1, uo-xlsx D2); the editor input
  side (what Word writes when typing Arabic: `w:rtl`, `w:cs`).

## Plan (gate 1 — pending)

### Crate and reuse

Everything here is the same for Write, Slides and Sheet and needs no font: `uo-text` (dependencies today: `uo-jsnum`).
The app-specific parts are inputs, never code paths: the paragraph direction (Word `w:pPr/w:bidi` and `sectPr` bidi,
PowerPoint `a:pPr@rtl`, Excel `readingOrder` 0/1/2 with the sheet's `rightToLeft`), direction spans (Word `w:dir`,
`w:bdo`, run `w:rtl`; PowerPoint `a:rPr/a:rtl`), and the measured deviations as data (`BidiRules` presets).

| Caller | Paragraph text | Base | Spans | Rules |
|---|---|---|---|---|
| Write (`uo-docx-layout` `para.rs` Prep, `lines.rs`) | the glyph code points of the paragraph in logical order; inline objects and field results as U+FFFC / their text; tab U+0009 | `Rtl` when `w:bidi` | `w:dir` (embed), `w:bdo` (override), `w:rtl` runs (`RunRtl`) | `WORD` |
| Slides (`uo-dml-render` `text/layout.rs`) | the runs of the paragraph | `a:pPr@rtl` | `a:rtl` runs | `POWERPOINT` |
| Sheet (`uo-xlsx` `grid/measure.rs`, `view/text.rs`, `export/print.rs`) | the cell text | `readingOrder` 1/2, 0 = `FirstStrong` | none | `EXCEL` |

The Slides and Sheet screens measure and draw through the browser: they use the levels and visual runs only (pieces
placed in visual order, `ctx.direction` per piece), never the shaper.

### Data model and ownership

- `Level(u8)` (0..=125 plus the overflow rules), `Dir { Ltr, Rtl }`.
- `BaseDirection { Ltr, Rtl, FirstStrong { default: Dir } }`.
- `DirectionSpan { range: Range<u32> /* UTF-16 units */, kind: SpanKind }`, `SpanKind { Embed(Dir), Override(Dir),
  Isolate(Option<Dir>) /* None = FSI */, RunRtl }` — borrowed slice, owned by the caller.
- `BidiRules` (Copy): one field per measured deviation, e.g. `brackets_n0: bool`, `isolates: bool`,
  `run_rtl: RunRtlRule`, `l1_trailing: TrailingRule`, `tab_is_segment_separator: bool`, `max_depth: u8`; consts
  `BidiRules::UAX9` (conformance), `WORD`, `POWERPOINT`, `EXCEL` filled from the oracle groups. A field exists only with
  an oracle case that needs it.
- `BidiParagraph { base: Level, levels: Levels }` with `enum Levels { AllZero, PerUnit(Vec<Level>) }`: the fast path
  (base LTR, no R/AL/AN/explicit controls/spans) allocates nothing, so Latin documents cost one scan and the existing
  parity replays cannot move. A surrogate pair's two units carry the same level.
- `BidiScratch` (class buffer, bracket stack, isolating run sequences): owned per layout pass and reused, so the
  per-paragraph cost is the `levels` vector only.
- `VisualRun { range: Range<u32>, level: Level }`.
- Memory scopes: per paragraph per layout pass (`BidiParagraph`, owned by the paragraph prep; Write may keep it with its
  cached prep, per document); per pass (`BidiScratch`); per operation (line levels, visual runs — caller's vectors).
  No cache, no global state, `#![forbid(unsafe_code)]`.

### Public API

    bidi::resolve(text: &[u16], base: BaseDirection, spans: &[DirectionSpan], rules: &BidiRules,
                  scratch: &mut BidiScratch, out: &mut BidiParagraph)
    BidiParagraph::{base_level, level_at(unit), is_all_ltr}
    bidi::line_levels(p: &BidiParagraph, text: &[u16], line: Range<u32>, rules: &BidiRules, out: &mut Vec<Level>)  // L1
    bidi::visual_runs(levels: &[Level], line_start: u32, out: &mut Vec<VisualRun>)                                  // L2, visual order
    bidi::visual_to_logical(levels: &[Level], out: &mut Vec<u32>)   // index map for hit testing and the caret
    bidi::bidi_class(cp) -> BidiClass; bidi::mirror(cp) -> Option<u32>; bidi::paired_bracket(cp) -> Option<(u32, BracketType)>
    script::script(cp) -> Script; script::extensions(cp) -> &'static [Script]
    script::runs(text: &[u16], out: &mut Vec<ScriptRun { range, script }>)

Nothing crosses to JS or .NET directly (consumed in-process by the layout crates). The rules are inputs, so a Word
deviation never becomes a branch on "is Word".

### Crate vs own port

| Candidate | License | Measured | Verdict |
|---|---|---|---|
| `unicode-bidi` 0.3.18 (servo) | MIT/Apache-2.0 | +50–60 KB raw, +15–19 KB brotli in wasm32 (two throwaway probes in `%TEMP%`, Safari 15 feature set valid); 154–581 B allocated for 15–17 units; `utf16` module, public `levels`/`original_classes`, static `reorder_visual`, a `BidiDataSource` trait; Unicode 16.0 tables; explicit paragraph level accepted; resolution internals private | **decided by oracle round 1** (rule below) |
| own UAX #9 (about 1,200–2,000 lines + tables about 25 KB) | MIT | — | if the oracle requires it |
| `icu_properties` 2.4 | Unicode-3.0 (not in the allow-list) | larger | no |
| `unicode-bidi-mirroring` 0.4 | MIT/Apache-2.0 | Unicode 16 | no: the mirroring comes from the shaper (odd-level runs are always shaped) or the same generator as the classes |

Decision rule (agreed in advance so the measurement decides): run the Word group through unicode-bidi with only
pre-processing (explicit paragraph level, our own L1 and mirroring). **Wrap** if every mismatch is in paragraph-level
selection, the line step, the visual run step or mirroring (all outside its resolution). **Own port** if any mismatch is
inside the X/W/N/I resolution and depends on run properties (Word's `w:rtl` run giving neutrals or weak characters a
direction, `w:dir`/`w:bdo` spans), because `BidiDataSource` is per code point, not per position, and inserting control
characters into a copy of the text changes levels (embedding +1), not only neutral resolution. With the own port,
unicode-bidi stays a dev-dependency as a differential oracle under `BidiRules::UAX9`. (The planner expects the own port;
the reuse review expects the wrap — the first oracle run decides.)

Tables: V8 exposes `\p{Bidi_Mirrored}` and `\p{Bidi_Control}` but not Bidi_Class, so the uo-text rule "probed from V8"
cannot hold for bidi. If the own port is chosen: `js/gen-bidi.mjs` reads the Unicode 17.0 `DerivedBidiClass.txt`,
`BidiBrackets.txt` and `BidiMirroring.txt` (sha256 pinned, Unicode License v3 notice in `core/licenses`) and
cross-checks with V8's `\p{Bidi_Mirrored}`/`\p{Bidi_Control}` over every code point; `--check` in
`tests/regeneration.rs`. `script` tables ARE probed from V8 (`\p{Script=…}`, `\p{Script_Extensions=…}`), like `props`
(or taken from `harfrust::unicode::script` in the modules that link harfrust — see the reuse review in
`uo-fonts-shape.md`).

### Where Word may override UAX #9 (hypotheses, each a `BidiRules` field only if measured)

H1 paragraph level only from `w:bidi` (no P2/P3); H2 `w:rtl` runs give neutrals/weak characters RTL direction; H3 N0
bracket pairs applied or not; H4 isolates (LRI/RLI/FSI/PDI) honoured or treated as ON/BN; H5 L1 trailing whitespace and
tabs at a wrapped line end and before the paragraph mark; H6 numbers: CS/ES/ET between digits (`1,234.56`, `10:30`,
`12/05/2026`, `5%`, `$5`, `+972-3-…`, `-5`), EN after AL (W2), Arabic-Indic U+0660 (AN) vs Persian U+06F0 (EN); H7 inline
objects and field results class; H8 max depth overflow; H9 which characters are mirrored (Bidi_Mirroring_Glyph by
substitution vs the font's `rtlm`). PowerPoint and Excel: the same texts, plus Excel's context reading order
(first strong).

### Oracle groups (Office COM, always through `tools/parallel/word-lock.mjs`)

- Word: `write/tools/layout-oracle/cases/bidi.mjs` (about 60 cases), fixtures in
  `core/tests/fixtures/word-layout-oracle/bidi/`. Cases: pure Hebrew/Arabic RTL paragraphs; Hebrew word in LTR, English
  phrase in RTL; H6 number set in both directions; brackets (balanced, crossed `[א(ב]ג)`, unmatched; `« » ‹ › < > { }`);
  neutrals at L/R boundaries with and without `w:rtl` on the neutral run; `w:rtl` runs holding only digits, Latin or
  punctuation; `w:cs` runs; every explicit control (LRE RLE PDF LRO RLO LRM RLM ALM LRI RLI FSI PDI); `w:dir` and
  `w:bdo`; tabs and tab stops in RTL; long mixed paragraphs wrapping over 3–5 lines; `w:br` inside mixed text; list
  numbers, a PAGE field and a hyperlink inside RTL paragraphs; NSM after neutrals; ZWJ/ZWNJ and soft hyphen (BN);
  130 nested embeddings; `jc` both/start/end in RTL.
- Captured per case (Word's own outputs; XPS and PDF kept in `.out/`, never committed — they embed Microsoft fonts):
  1. XPS (`ExportAsFixedFormat` type 18, new `-Xps` switch of `word-export.ps1`) → `xps-glyphs.mjs` →
     `<case>.xps.json`: per `<Glyphs>`: page, `OriginX/Y`, `BidiLevel`, `UnicodeString`, cluster map and `Indices`.
     The first case verifies that Word writes `BidiLevel`; if it does not, (2) is the source of levels.
  2. COM per character (`<case>.chars.json`): for every UTF-16 index `Information(10)` line, `Information(5/6)` x/y.
  3. Word's line ranges, fed into `line_levels`, so a line-breaking difference never counts as a bidi mismatch.
- Compared exactly: the level of every UTF-16 unit (integers) and, per line, the visual sequence of unit indices.
  No tolerance.
- PowerPoint (`slides/tools/ppt-lab`, XPS export) and Excel (`ExportAsFixedFormat` XPS): a subset of about 20 of the same
  texts (paragraph `rtl`, `readingOrder` 0/1/2) for `POWERPOINT` and `EXCEL`.

### Memory

- M1: every public function on 12 inputs (empty, ASCII, pure RTL, mixed, numbers, brackets, every control, lone
  surrogates, deep nesting); live bytes return exactly; `AllZero` path allocates 0 bytes (asserted).
- M2: 10,000 random paragraphs (up to 2,000 units, controls and spans, all four presets), one `BidiScratch` reused,
  sampled every 50: flat to the byte (tolerance 0); wasm via the uo-text probe export: `memory.buffer` flat.
- M3: budgets from the committed run (allocated/peak for 100 and 1,000 units, mixed and pure RTL) + 10%; reference: the
  unicode-bidi probe allocated 154–581 B for 15–17 units.
- M4: none (no handle crosses). M5: none (no cache; the source scan test of uo-text covers the new files).
- M6: no `unsafe`.

### Security

Input: document text (untrusted) and spans from document XML. Limits: levels capped at 125 with the overflow counters
(no recursion), bracket stack 63 (BD16), linear time on any input (isolating run sequences built iteratively). Fuzz
targets in `core/fuzz`: `text_bidi` (random UTF-16 + base + spans + rules → resolve, line_levels, visual_runs;
invariants: levels ≤ 126, `visual_to_logical` is a permutation, runs cover the line), `text_script_runs`.

### Test plan

`BidiTest.txt` and `BidiCharacterTest.txt` (Unicode 17) at 100% under `BidiRules::UAX9`; the Word, PowerPoint and Excel
oracles at 100% under their presets; table regeneration `--check`; no-panic over 30,000 random UTF-16 strings, a
1,000,000-unit paragraph, 10,000 nested controls; script tables against V8 for every code point; wasm32 replay
through the probe export.

## Open questions for gate 1

1. Wrap or own (rule above). 2. Bidi data: unicode-bidi's Unicode 16.0 tables, or Unicode 17 UCD files (a new source of
truth for uo-text) if the oracle needs it. 3. Measure the PowerPoint/Excel presets in B (recommended) or defer to D.
4. Word's Numeral option (digit substitution) is an application setting: record the lab's value; rendering is C's
concern, not bidi.

## Process metrics

| Stage | Agent | Model | Wall time | Notes |
|---|---|---|---|---|
| 1 plan | port-planner | Opus | 12 min 39 s | throwaway size probes in `%TEMP%\uo-shape-size` |
| 1 reuse | reuse-specialist | Opus | (parallel) | throwaway probes in `%TEMP%\uo-reuse-shape` |
| 3 port | general-purpose (port of `uo_text::bidi`) | Opus | about 55 min | own UAX #9 + presets, tables, 6 test files, fuzz target; 0 parity rounds with a verifier (the replays were part of the port); 4 self-found defects fixed before delivery, listed under "Stage 3 — port" |

## Analysis skeptic (stage 2)

Stage 2, Opus, 2026-12-11. Checked in the code: `uo-docx-layout` `para.rs`, `options.rs`, `incr/memo.rs`; `uo-docx`
`read/paragraph.rs`, `read/sources.rs`, `model/props.rs`; `uo-dml-render` `text/`; `uo-pptx/src/pdf`; `uo-xlsx` tests;
unicode-bidi 0.3.18 and harfrust 0.16.2 in the cargo registry; `write/tools/word-lab`, `write/tools/corpus-lab`; the corpus
at `E:/UniversalWriteTest`. Not checked: what Word's, PowerPoint's and Excel's XPS really contain; styles.xml and the 133
`.doc` files of the corpus. (Read-only role: the orchestrator wrote this section from its report.)

| # | Finding (evidence) | Rank | Proposed decision |
|---|---|---|---|
| 1 | "The level of every UTF-16 unit, exactly" cannot be observed: `BidiLevel` is per `<Glyphs>` element; Word leaves out the advance of some one-glyph elements (`word-lab/extract-advances.mjs:72-87`); BN, controls, ZWJ and the paragraph mark draw nothing; COM `Information(5/6)` is the caret position of a collapsed range (`word-lab/probe-capabilities.ps1:41-53`), ambiguous at a direction boundary; levels 2 and 4 look the same unless the drawing differs. | blocker | Compare, per line, the visual order of the drawn units and the direction (parity) of each drawn unit; list undrawn units separately; restate the wrap/own rule in these terms. First a 3-document XPS probe (pure Hebrew, mixed numbers, nested embedding) in Word, PowerPoint and Excel: is `BidiLevel` written, real or only 0/1, how are `Glyphs` split, is `UnicodeString` logical? |
| 2 | The wrap-vs-own rule counts `w:dir`/`w:bdo` against wrapping, but they are embeddings/overrides (ECMA-376), exactly LRE/RLE…PDF and LRO/RLO…PDF: inserting controls is the right model. H2 (`w:rtl` on neutrals) can be wrapped by swapping each neutral unit, in a copy, for a strong R of the same UTF-16 length (U+05D0; U+10800 for a pair; not AL). | must-fix | Own port only if a measured deviation cannot be expressed by inserting controls or swapping classes in a copy; unicode-bidi stays the differential oracle either way. |
| 3 | The reader drops `w:dir`/`w:bdo` (transparent `INLINE_WRAPPERS`, `uo-docx/src/read/sources.rs:45`, `read/paragraph.rs:951`): Write's spans input does not exist yet. | must-fix | Direction spans in the uo-docx model (read and lossless save) as part of C; until then those cases are module-level only. |
| 4 | Slides works in UTF-8 (`uo-dml-render/src/text/layout.rs:567,572`, `uo-pptx/src/pdf/measure.rs:322,401`, `pdf/text.rs`); Write and Sheet in UTF-16. | must-fix | Resolve over a class array with `resolve_utf16(&[u16])` and `resolve_str(&str)`, positions in the caller's unit. |
| 5 | Write's text is not the model text: offsets in the upper-cased text with `caps` (`para.rs:1212`), list markers at `MARKER_IX = u32::MAX` (`para.rs:161,187`), ZWJ/ZWNJ/BOM without a glyph (`para.rs:1227-1237`), field results are copies. | must-fix | Write builds the bidi input from its prepared glyph sequence (ZWJ and similar as BN entries) and reads levels by index in it. |
| 6 | A reused `BidiScratch` keeps the capacity of the largest paragraph seen for the life of its owner (a document). | must-fix | Shrink at the end of `resolve` above a cap (e.g. 64 K units); M2 adds "huge paragraph, then small ones". |
| 7 | Three Unicode versions: unicode-bidi 16.0, harfrust 18.0, uo-text from Node 24.15's ICU; script runs can disagree on newer characters. | note | One script source for itemization; record each table's version. |
| 8 | Slides/Sheet screens: each piece drawn with `fillText` + `ctx.direction` goes through the browser's bidi again, and Arabic joining across separate `fillText` calls is lost. | note | Pieces are visual runs of a single level; measure joining across a style change in PowerPoint before D. |
| 9 | Corpus: 0 of 993 Word PDF texts contain Hebrew, Arabic, Indic or Thai; 0 of 860 `.docx` have `w:bidi`/`w:rtl`/`w:bidiVisual`. `corpus-lab/pdftext.py` builds lines in content-stream order with x increasing, so an RTL line falls apart. | must-fix (before C is verified) | The corpus neither moves nor gives evidence: generated RTL documents; an RTL-aware `pdftext.py` before C uses `compare.py`. |
| 10 | Tests D will move: `uo-dml-render/tests/text_layout.rs:97,327` (Arabic in the Slides replay), `uo-xlsx/tests/support/samples.rs:144-156` (RTL sheet with Hebrew). | note | New direction behaviour behind each crate's TS-parity switch (Write `ts_no_bidi` in `LayoutOptions::ts_strict`; Slides `ts_opts()`). |
| 11 | Word's COM range positions count field codes and field characters. | note | Map from `Range.Characters`, or capture those cases without per-character positions. |

Decisions for gate 1 (bidi): (a) the observable comparison of #1 in place of exact levels; (b) the restated wrap/own rule
of #2; (c) the API's text unit, #4; (d) the uo-docx direction-span model change, #3, in C; (e) the PowerPoint and Excel
presets measured in B or in D.

## Gate 1 (2026-12-11) — maintainer's decisions, verbatim

- Licences of harfrust 0.16.2's dependencies: **"Exceção só por crate (Recommended)"** — the global allow-list stays
  MIT, Apache-2.0, BSD-3-Clause; `deny.toml` gets named exceptions for yoke, zerofrom (Unicode-3.0), foldhash (Zlib) and
  the build-only unicode-ident; their notices go into the npm and NuGet third-party notices.
- Where shaping lives: **"Dentro dos módulos (Recommended)"** — feature `shape` in uo-write, uo-write-editor,
  uo-docx-export, uo-doc/uo-compare where they lay out, uo-slides-export, uo-sheet-export and uo-ffi; not in the Slides
  and Sheet viewers (the browser shapes on screen).
- Method and order: **"Aprovar (Recommended)"** — the stage-2 order: XPS/PDF feasibility probes in Word, PowerPoint and
  Excel first; the observable comparison (visual order and direction of drawn units); shaping measured at ≥ 400 pt; the
  PowerPoint and Excel presets measured in B; wrap unicode-bidi, own port only for a measured deviation that controls or
  class swaps cannot express; API in UTF-16 and UTF-8.

## Feasibility probes (2026-12-11, Word/PowerPoint/Excel 365 pt-BR, COM through `word-lock.mjs`)

Scripts and outputs in `%TEMP%\uo-probes` (outside the repository; the XPS/PDF embed Microsoft fonts). Word: four
generated `.docx` (pure Hebrew RTL; mixed numbers/brackets/Latin in Hebrew and Arabic RTL paragraphs and a Hebrew word in
an LTR paragraph; explicit LRE/RLE/RLO/RLI controls; Arabic joining, lam-alef and tashkeel) exported to XPS (type 18) and
PDF; PowerPoint (`SaveCopyAs` 33) and Excel (`ExportAsFixedFormat` XPS) with the same texts (paragraph RTL; Excel
`ReadingOrder` RTL/context/LTR).

- **`BidiLevel` is the direction only (0/1), not the level**, in all three apps: an LRE run inside an RTL paragraph is
  written 0 (UAX #9 level 2) and an RLE run inside it 1 (level 3). Stage-2 finding #1 confirmed: the oracle compares
  the visual order (`OriginX` and element order) and the direction parity of drawn units.
- `UnicodeString` is in logical order per `<Glyphs>`; an RTL element's `OriginX` is its right edge; Word splits elements
  at every direction and font change, and at spaces between runs of different direction.
- **The apps differ.** Same text "… 1,234.56 ש"ח (abc) English …" in an RTL paragraph: Word and Excel draw the `(` at
  level 0 with glyph 11 (left parenthesis), PowerPoint at level 1 with glyph 12 (mirrored): PowerPoint resolves the bracket
  pair differently (N0). The `POWERPOINT` preset is needed, as planned. The sentence-final `.` and the spaces at
  direction boundaries also differ per app (round 1 enumerates them).

## Oracle round 1 (2026-12-11, Word/PowerPoint/Excel 365 pt-BR, COM through `word-lock.mjs`)

Lab `write/tools/bidi-lab/` (`cases.mjs` the cases, `docx.mjs` the `.docx` generator, `office-export.ps1` the COM export to
XPS, `xps.mjs` + `extract.mjs` the extractor, `run.mjs` the driver, `compare.mjs` + `uax9/` the comparison). Fixtures (JSON
only, 183 files) in `core/tests/fixtures/bidi-oracle/<case>.<app>.json`, app = `word | ppt | xl | xl-context`; the XPS
(Microsoft fonts) and the generated `.docx/.pptx/.xlsx` stay in the git-ignored `.out/`. Re-run: `node
write/tools/bidi-lab/run.mjs all` then `node write/tools/bidi-lab/compare.mjs` (builds the throwaway harness with its target in
`%TEMP%\uo-bidi\target`). Word 16.0.20625, `Options.ArabicNumeral` = 0 (European digits drawn), `HebrewMode` 0,
`ArabicMode` 2.

**Cases.** Word 121, one paragraph per document, Times New Roman 14 pt for every slot: H1 14 (pure Hebrew/Arabic, Hebrew/Arabic
in LTR, Latin in RTL), H6 26 (`1,234.56` `10:30` `12/05/2026` `5%` `$5` `+972-3-555-1234` `-5` after Hebrew and after Arabic in
RTL, in LTR, U+0660 with Arabic and ASCII separators, U+06F0, EN after AL), H3 23 (balanced, crossed, unmatched, nested,
`« » ‹ › < > { } [ ]`, context before/after the pair), H2 18 (neutral runs with/without `w:rtl`, `w:rtl` runs of digits,
Latin, punctuation, a number; `w:cs`; "typed" documents), H4 16 (LRE RLE PDF LRO RLO LRM RLM ALM LRI RLI FSI PDI, unmatched,
nested, isolate inside an embedding), H8 1 (130 nested embeddings), spans 4 (`w:dir`, `w:bdo` — Word opens them), H5 13 (tabs,
3–5-line paragraphs, `w:br`, double spaces), W1 3 (NSM after a bracket, after a neutral, pointed Hebrew), BN 3 (ZWJ, ZWNJ,
soft hyphen), H7 2 (PAGE field). 17 texts also as "`-rtlrun`" twins with every run `w:rtl` (what Word writes when typing
with a Hebrew/Arabic keyboard). PowerPoint 29 and Excel 29 of the same texts (paragraph `TextDirection` / cell
`ReadingOrder` RTL or LTR; one slide or sheet per case), plus Excel context reading order on 4.

**Observable** (per the stage-2 finding #1): per line (XPS baseline), the drawn `<Glyphs>` in visual order — an LTR element's
`OriginX` is its left edge, an RTL element's its right edge — each element's `UnicodeString` mapped back to UTF-16 offsets of
the case text (an element with one possible place first, then by the nearest placed neighbours on the line), units of an
odd `BidiLevel` element reversed. Not compared: explicit controls, marks, BN, U+2028 (`w:br`); a tab's parity (no ink — its
position is compared); Excel's tabs (drawn as zero-width glyphs at no meaningful place); 10 spaces PowerPoint does not draw
(space between a number and Hebrew/Arabic, two line ends). Word's line ranges feed the harness, so line breaking never counts.

**Harness.** unicode-bidi 0.3.18, UTF-16 API, explicit paragraph level (P2/P3 only for Excel context), our L1, the crate's
`reorder_visual`. Mismatches are retried with pre-processing variants in a copy of the text (`compare.mjs` `VARIANTS`):
(a) paragraph level, L1 variants; (b) controls inserted around runs, isolate/override controls swapped for BN/ON/L, a
neutral swapped for a strong unit of the same length, brackets swapped for ON, each line resolved as its own paragraph with the
open controls re-inserted; (x) a probe that needs our own BD16 pairing and W1–W7 types (a case only it fixes is class c).
The preset of an app is the single combination matching most of its cases (best of three, greedy extension, leave-one-out
pruning).

### Agreement

| App | Cases | Plain unicode-bidi | Preset | Preset (the `BidiRules` it stands for) |
|---|---|---|---|---|
| Word | 121 | 72 | 121 | runs-isolate + isolates→BN + L1 tabs only + per-line + N0-after-context |
| PowerPoint | 29 | 11 | 29 | isolates→BN + overrides→BN + NSM→R + neutral→prev-strong |
| Excel RTL/LTR | 29 | 24 | 29 | isolates→BN + N0-after-context |
| Excel context | 4 | 4 | 4 | (plain, P2/P3) |

Word plain agreement by hypothesis: H6 26/26, H8 1/1, H4 10/16, H5 8/13, H2 8/18, H1 7/14, H3 7/23, spans 2/4, H7 1/2, W1 1/3,
BN 1/3. Without its preset nothing else in the variant set reaches 121.

### Every mismatch and its class (which preset component each plain mismatch needs; leave-one-out)

Word (49 plain mismatches):
- **runs-isolate (b)** — 43: ara-rtl, heb-rtl, en-in-heb-rtl, en-in-ara-rtl, en-only-rtl, en-end-rtl, heb-in-ltr-rtlrun,
  br-angle-curly-rtl, br-crossed-rtl, br-guillemets-rtl, br-heb-in-latin-rtl, br-latin-in-heb-rtl, br-latin-only-rtl,
  br-nested-rtl, br-rtl, br-unmatched-close-rtl, br-unmatched-open-rtl, ctl-fsi-l, ctl-isolate-in-embed, ctl-lre, ctl-lri,
  ctl-lrm, bdo-ltr-in-rtl, dir-ltr-in-rtl, field-page-rtl, nb-comma-rtl, nb-comma-rtl-rtlrun, nb-dash-ltr-rtlrun,
  nb-final-ltr-rtlrun, nb-space-rtl-plain, nb-space-rtl-rtlrun, nsm-after-bracket-rtl, nsm-pointed-rtl, rtlrun-latin-rtl,
  rtlrun-punct-ltr, typed-heb-in-ltr, typed-heb-rtl, wrap-ara-rtl, wrap-heb-rtl, wrap-rtl-english-span, wrap-rtl-spaces,
  zwj-ara-rtl, zwnj-persian-rtl. A run without `w:rtl` in an RTL paragraph is ordered as an LTR isolate: `heb-rtl`
  ("שלום עולם, זה טקסט בעברית." as one plain run) draws the final `.` at the RIGHT end (level 2 inside an LRI, not level 1
  at the left); `ctl-lre` draws "שלום … עולם" left to right. Symmetrically a `w:rtl` run in an LTR paragraph is an RTL isolate.
  Embeddings in place of isolates miss 3 (nb-comma-rtl-rtlrun, nb-space-rtl-rtlrun, rtlrun-latin-rtl); swapping neutrals of
  `w:rtl` runs for R explains only the LTR-paragraph half. `w:cs` changes nothing.
- **isolates→BN (b)** — 3: ctl-fsi-l, ctl-fsi-r, ctl-lri. Word does not isolate: LRI/RLI/FSI/PDI are drawn as visible
  glyphs about 1 em wide and resolve as neutrals (BN and ON give the same orders here; L misses one).
- **L1 tabs only (a)** — 4: wrap-ara-rtl, wrap-heb-rtl, wrap-rtl-english-span, wrap-rtl-spaces. Trailing whitespace at a
  wrapped line end keeps its resolved level (drawn inside the isolate it belongs to); a tab goes to the paragraph level and
  the tab-separated segments are ordered by the paragraph direction (tab-rtl, tab-rtl-latin, tab-ltr-heb).
- **per-line (b, line step)** — 4: wrap-ara-rtl, wrap-heb-rtl, wrap-heb-rtl-rtlrun, wrap-ltr-heb. Weak and neutral
  types are resolved per line: "1,234.56" opening line 2 of wrap-heb-rtl after Hebrew on line 1 is L (sos of the line), not
  EN in an R context as the paragraph-wide W7 gives.
- **N0-after-context (c)** — 6: br-crossed-ltr, br-crossed-rtl, br-next-strong-ltr, br-next-strong-rtl,
  br-next-strong-digits-rtl, br-probe-heb-rtl. A pair enclosing only the strong direction opposite to the embedding takes
  that direction when the first strong AFTER the closing bracket has it (UAX #9 N0 c.1 looks BEFORE the opening one);
  `x (א) ב y` in LTR: brackets R (UAX: L); `א (b) c ד` in RTL: L (UAX: R); `א (b) 12 ד`: L (EN after L is L, so the types
  are the W1–W7 ones). This is the probe's "Word draws `(` at level 0". Not expressible by controls or swaps without our own
  BD16 pairing and W1–W7 resolution, which unicode-bidi keeps private.

PowerPoint (18 plain mismatches): **neutral→prev-strong (b, needs W4/W5)** — 17: br-crossed-rtl, br-guillemets-rtl,
br-latin-in-heb-rtl, br-next-strong-digits-rtl, br-next-strong-ltr, br-next-strong-rtl, br-probe-heb-rtl, br-unmatched-open-rtl,
ctl-fsi-r, ctl-lre, ctl-lri, ctl-lrm, en-in-heb-rtl, en-only-rtl, heb-in-ltr, nsm-after-bracket-rtl, wrap-heb-rtl: no bracket
pairing; a neutral (WS, ON, and CS/ES/ET not next to a digit) takes the direction of the preceding strong L/R/AL (sos at the
start; EN/AN are not strong for it — counting them misses 2). **isolates→BN (b)** — ctl-fsi-r, ctl-lri. **overrides→BN
(b)** — ctl-rlo (RLO not honoured). **NSM→R (b)** — nsm-after-bracket-rtl (a Hebrew point after `)` drawn R).

Excel (5 plain mismatches): **N0-after-context (c)** — br-next-strong-ltr, br-next-strong-rtl, br-next-strong-digits-rtl,
br-probe-heb-rtl (the same rule as Word); **isolates→BN (b)** — ctl-fsi-r (FSI is not first-strong; FSI→LRI matches too).

### Measured `BidiRules` fields

| Field | WORD | POWERPOINT | EXCEL |
|---|---|---|---|
| paragraph level | explicit (`w:bidi`); P2/P3 never | explicit (`rtl`) | explicit for RTL/LTR, P2/P3 for context (4/4) |
| run direction | maximal groups of runs whose direction (`w:rtl` → R, else L) differs from the paragraph's are directional isolates; `w:cs` none | — (no run direction measured) | — |
| `w:dir` / `w:bdo` | embedding / override (4/4 with LRE/RLE/LRO/RLO…PDF) | — | — |
| embeddings, LRM/RLM/ALM | honoured | LRE/LRM consistent (not separable from the neutral rule) | honoured |
| overrides LRO/RLO | honoured | ignored (1 case) | (not in the subset) |
| isolates LRI/RLI/FSI/PDI | not honoured: visible glyphs, neutral | not honoured | FSI not first-strong (LRI or BN) |
| N0 brackets | pairs, context after the closing bracket | no pairing | pairs, context after the closing bracket |
| N1/N2 | UAX | neutral = preceding strong (L/R/AL) | UAX |
| NSM | UAX W1 | Hebrew point R (1 case) | UAX |
| weak types, numbers (W1–W7, AN/EN, U+0660/U+06F0, CS/ES/ET) | UAX, 26/26 | UAX in the subset | UAX |
| resolution scope | per line (explicit state carried) | paragraph | paragraph |
| L1 trailing whitespace | not reset | (not separable) | UAX |
| L1 tab | to paragraph level, segments in paragraph order | tab-rtl consistent | tabs not observable |
| depth overflow | UAX (1 case) | — | — |
| mirroring | Bidi_Mirroring_Glyph substitution at odd levels for `( ) [ ] { } < > « » ‹ ›` (every occurrence) | same where the subset font tells (`(` `)` 6/6) | same (all 16) |

### Verdict

**Own port** by the agreed rule: Word and Excel resolve bracket pairs with the context after the closing bracket (6 Word and
4 Excel cases, class c — needs BD16 and the W1–W7 types inside the resolution). The rest would wrap only through heavy
pre-processing: Word's run isolates (controls inserted, indices remapped), per-line resolution (the crate re-run on every
line with the open controls re-inserted), PowerPoint's preceding-strong neutral rule (a swap that needs W4/W5). unicode-bidi
0.3.18 stays the dev-only differential oracle under `BidiRules::UAX9`: Excel's preset differs from it only in N0 and FSI.

### Not measured in round 1

Exact levels (XPS gives parity: levels 2 and 4 look the same); whether Word's isolate controls are BN or ON; Excel tabs;
PowerPoint run direction (`a:rPr rtl` — the COM path sets the paragraph only), PowerPoint LRE/L1 separately from its neutral
rule; `w:dir` as embedding vs isolate (only the embedding model was run, and fits); lists, hyperlinks and inline objects (H7
has the PAGE field only); `jc` variants; caret and selection. The bracket and per-line rules rest on 6 and 4 cases: round 2
should add nested pairs with opposite text inside, brackets across an isolate/run boundary, digits and AN inside a pair, and
more wrapped mixed paragraphs (a number or bracket at a line start/end).

## API frozen after round 1 (orchestrator, 2026-12-11)

Verdict of round 1 (rule of gate 1): **own port**; `unicode-bidi` 0.3.18 stays a dev-dependency, the differential oracle
under `BidiRules::UAX9` (and `BidiTest.txt`/`BidiCharacterTest.txt`). Re-run confirmed: Word 121/121, Excel 29/29,
Excel context 4/4 under the measured presets. The planner's API stands with these changes:

- **Entry points in both units** (stage-2 #4): `resolve_utf16(&[u16], …)` and `resolve_str(&str, …)` over one class array;
  positions reported in the caller's unit.
- **Runs** replace the planner's `SpanKind::RunRtl`: the caller passes its runs as `RunSpan { range, rtl: bool }`;
  `BidiRules::runs: RunModel { Plain, Isolate }` — Word: a run's direction is an isolate (a run without `w:rtl` in an RTL
  paragraph orders as an LTR isolate, a `w:rtl` run in an LTR paragraph as an RTL isolate; `w:cs` has no effect).
- **Brackets**: `BidiRules::brackets: BracketRule { Uax9, AfterClose, None }` — Word and Excel decide a pair's direction
  from the resolved weak types (after W1–W7) AFTER the closing bracket; PowerPoint does no pairing.
- **Neutrals**: `BidiRules::neutrals: NeutralRule { Uax9, PrecedingStrong }` — PowerPoint: a neutral takes the direction of
  the preceding strong L/R/AL (with the W4/W5 number rules applied first).
- **Isolate controls**: `IsolateRule { Uax9, AsBn, AsOn, Ignored }` — Word: LRI/RLI/FSI/PDI not honoured (drawn as glyphs,
  BN vs ON not separable from the XPS: `AsBn` chosen by the ranking); Excel: FSI not first-strong; PowerPoint: ignored, and
  RLO ignored (`overrides: bool`).
- **Line step**: `L1Rule { Uax9, SegmentSeparatorsOnly }` — Word: tabs only, trailing whitespace keeps its level;
  `ResolveScope { Paragraph, Line }` — Word resolves each line on its own ("1,234.56" at a line start after Hebrew is L).
- Presets `WORD`, `POWERPOINT`, `EXCEL`, `UAX9` hold these values; every field is backed by an oracle case.
- Numbers, depth overflow and the PAGE field follow UAX #9 in all three apps; every mirrorable character at an odd level
  is drawn mirrored (`( ) [ ] { } < > « » ‹ ›`) — the shaper's `rtlm`/mirroring on odd-level items gives it.
- Round 2 (with the implementation): more cases for the after-close bracket rule (6 today) and per-line resolution (4),
  PowerPoint run direction (`a:rPr rtl`) and LRE, `w:dir` embedding vs isolate, Excel tabs.

## Stage 3 — port (2026-12-11)

Built in `core/crates/uo-text` behind the cargo feature `bidi` (default off; no new normal dependency; `unicode-bidi`
0.3.18 is a dev-dependency only, MIT/Apache-2.0):

- `src/bidi/mod.rs` — the API: `BidiClass`, `Level`, `Dir`, `BaseDirection`, `DirectionSpan`/`SpanKind`, `RunSpan`, the rule
  enums and `BidiRules` with the presets `UAX9`, `WORD`, `POWERPOINT`, `EXCEL`; `resolve_utf16`/`resolve_str` into a
  caller-owned `BidiParagraph` (`Levels::{AllZero, PerUnit}`), `BidiScratch` (shrunk at the end of every call to
  `SCRATCH_RETAIN` = 4,096 entries per buffer), `line_levels`, `line_visual_to_logical`, `line_visual_runs`, `bidi_class`,
  `mirror`, `paired_bracket`. The rules that rewrite classes (isolates/overrides as BN, NSM as R, PowerPoint's
  preceding-strong neutrals) and the virtual controls (spans; Word's run isolates) build one resolution sequence; nothing
  is inserted into a copy of the text.
- `src/bidi/resolve.rs` — UAX #9 over a class array: BD9, X1–X10 (stack of `MAX_DEPTH + 2`, overflow counters), FSI by
  P2/P3 jumping nested isolates through their matching PDI, W1–W7, N0 with BD16 (stack 63, canonical equivalents) and
  the `AfterClose` context, N1–N2, I1–I2 after every sequence. Iterative and linear.
- `src/bidi/line.rs` — L1 (`Uax9` / `SegmentSeparatorsOnly`), L2 (`reorder`), `visual_runs`, `visual_to_logical`.
- `src/bidi/tables.rs` — generated by `js/gen-bidi.mjs` from `data/unicode-17.0/{DerivedBidiClass,BidiBrackets,
  BidiMirroring}.txt` (sha256-pinned; @missing defaults applied; cross-checked with V8's `\p{Bidi_Control}` over every code
  point and `\p{Bidi_Mirrored}` over every mirrored/paired character, which are all ON; canonical bracket equivalents from
  `normalize('NFD')`): 763 class runs, 128 brackets (2 canonical), 428 mirrors, 10,696 bytes of tables.
  `tests/regeneration.rs` `committed_bidi_tables_equal_a_fresh_generation` runs `--check` (any Node on Unicode 17.0; Node
  24.15 in CI).
- `#![forbid(unsafe_code)]` (crate), no `unwrap`/indexing panics on data paths, no cache, no global state.

Decisions taken in the port (outside the frozen API's letter; each one checked against the oracle):

1. **Line ordering needs the virtual isolates.** Word's run isolates (`RunModel::Isolate`) are controls with levels of their
   own that separate the blocks in L2: `rtlrun-latin-rtl` ("שלום xyz עולם", plain–rtl–plain runs in an RTL paragraph) is
   ordered `L8 R12..9 L5..7 R3..0 L4` only with them. A level per unit cannot express it, so `line_visual_to_logical` and
   `line_visual_runs` reorder the line's entries (units and virtual controls, L1 applied to both) and drop the virtual
   ones; `visual_runs`/`visual_to_logical` over a level array stay as the pure L2 (exact for paragraphs without runs or
   isolate spans). Callers (Write, Slides, Sheet) use the `line_*` functions.
2. **`NsmRule { Uax9, AsR }`** is a field the frozen list lacked: PowerPoint's preset needs NSM → R
   (`nsm-after-bracket-rtl`). `IsolateRule` has `Uax9`, `AsBn`, `AsOn`; "ignored" in the frozen text is `AsBn` (the three
   apps), since the X9 removal is what ignoring means.
3. `line_levels(p, line, scratch, out)`: the rules live in the paragraph (not passed again), and Word's line scope needs
   the scratch. `ResolveScope::Line` keeps the sequence in the paragraph (12 bytes per unit); `level_at` stays the
   paragraph-scope resolution (for itemization before line breaking).
4. `BracketRule::AfterClose` with no strong type after the closing bracket falls back to eos (the lab's probe used the
   embedding direction; identical on every fixture).
5. A lone surrogate in a text is ON (U+FFFD, as unicode-bidi and `TextDecoder`); `bidi_class(0xD800)` is the file's L.
6. `FirstStrong` runs P2/P3 over the text's own characters after the isolate/override rewrites, before the NSM/neutral
   rewrites (which need the level); spans do not take part. P2 stops at a paragraph separator.
7. Spans: an empty or out-of-range span is skipped; the end is clamped; a span edge inside a character snaps to it. The
   rules (`isolates`, `overrides`) apply to the text's characters only; span controls are always honoured.

Self-found defects fixed before delivery (rework within the stage): I1/I2 applied per sequence made later sequences read
resolved levels for sos/eos (BidiTest 138 failures; now after all sequences); run isolates were triggered only by `rtl`
runs (a plain run in an RTL paragraph is an LTR isolate: Word 84/121 → 117/121); line ordering without the virtual
isolates (`rtlrun-latin-rtl`, decision 1); a line starting inside a surrogate pair lost that unit.

### Test results (`cargo test -p uo-text --features bidi`)

| Test | Result |
|---|---|
| `bidi_conformance`: `BidiTest.txt` 17.0 (sha256 `888bdfc8…`, stored zlib-compressed as `.zz`, 14.8 → 1.7 MB for both files) under `UAX9` | 770,241 / 770,241 cases (levels after L1 and L2 order) |
| `bidi_conformance`: `BidiCharacterTest.txt` 17.0 (sha256 `a3e6e905…`) | 91,707 / 91,707 (paragraph level, levels, order) |
| `bidi_oracle`: the 183 fixtures, per line visual order of drawn units + parity, the app's preset | Word 121/121, PowerPoint 29/29, Excel 29/29, Excel context 4/4; the mirroring the lab could tell (non-null `mirrored`) = Bidi_Mirroring_Glyph at odd levels, all agree |
| `bidi_differential`: 30,000 random paragraphs × 3 bases vs unicode-bidi 0.3.18 | 90,000 / 90,000 (paragraph level, unit levels, L1 levels, order) |
| `bidi_no_panic`: 30,000 random paragraphs (all presets, random runs/spans/lines), UTF-8 = UTF-16 (5,000), 1,000,000 units, 10,000 nested controls/brackets | pass; 1,000,000 units resolved and laid out in 120-unit lines in 0.8–1.9 s (debug build; Word's line scope the slowest) |
| `bidi_memory` M1/M2/M3/M5 | pass (numbers below) |
| `regeneration` `committed_bidi_tables_equal_a_fresh_generation` | pass (the three Node-24.15-pinned checks of uo-text fail on this machine's Node 26.14 before and after the change) |
| `node core/tools/check-changed.mjs` | selects the whole workspace (Cargo.lock changed); clippy native and wasm32 clean on the 22 workspace crates, float-casts and grep-bans pass; its only failure is the untracked `vendor/regress` patch (`feature(pattern)` under `--all-features` needs nightly), not part of this change |
| fuzz `text_bidi` (`core/fuzz/src/text_bidi.rs`; any rule combination, runs, spans, lines, UTF-8; invariants: levels ≤ 126, a level per unit, the order a permutation, the runs the order, a pure function) | fallback driver, 120 s from 19 seeds: 1,104,352 executions, 0 crashes, slowest 32 ms |

**unicode-bidi 0.3.18 defect found by the differential test** (why the generator never mixes brackets with isolate
controls): N0's preceding-context search walks the earlier level runs of an isolating run sequence forward within each
run (`iter_backwards_from` chains `prev_runs.iter().rev().flat_map(Clone::clone)`), so `a ב RLI x PDI { ٠ }` gets L
brackets where UAX #9 gives R. Pinned by `crate_bug_n0_context_across_isolates`; BidiCharacterTest does not cover it.

### Memory (`tests/bidi_memory.rs`, uo-alloc, debug build)

- M1: every public function of `src/bidi` (a coverage check fails on a new `pub fn` not called) on 12 inputs × 4 presets:
  live bytes back exactly. The `AllZero` path (resolve, `resolve_str`, `line_levels`, `visual_to_logical` on a Latin
  paragraph) allocates 0 bytes.
- M2: 10,000 random paragraphs (1–2,000 units, 8 runs, 4 spans, the four presets, every line op) through one scratch,
  sampled every 50: flat to the byte (tolerance 0) after a worst-case warm-up (223,328 live bytes: every buffer at its
  2,000-unit worst case); then 20,000-unit paragraphs of every shape: the scratch keeps 74,112 bytes more than before them
  (the buffers that outgrew `SCRATCH_RETAIN` = 4,096 entries come back to it), and 2,000 more small paragraphs are flat
  again.
- M3 (allocated / peak above start, bytes; budgets = these + 10%, asserted):

| Text | Preset | Cold (new scratch) | Warm (scratch reused) | `line_levels` (whole text) |
|---|---|---|---|---|
| mixed 100 | UAX9 | 4,180 / 2,572 | 200 / 200 | 2,264 / 1,152 |
| mixed 100 | WORD | 7,492 / 4,772 | 1,200 / 1,200 | 2,264 / 1,152 |
| mixed 1,000 | UAX9 | 35,124 / 21,644 | 2,000 / 2,000 | 18,392 / 9,216 |
| mixed 1,000 | WORD | 63,564 / 40,908 | 12,000 / 12,000 | 18,392 / 9,216 |
| RTL 100 | UAX9 | 4,116 / 2,508 | 200 / 200 | 2,264 / 1,152 |
| RTL 100 | WORD | 7,428 / 4,708 | 1,200 / 1,200 | 2,264 / 1,152 |
| RTL 1,000 | UAX9 | 34,612 / 21,356 | 2,000 / 2,000 | 18,392 / 9,216 |
| RTL 1,000 | WORD | 63,052 / 40,620 | 12,000 / 12,000 | 18,392 / 9,216 |

  Warm is the paragraph's own vectors: 2 bytes per unit (level, class), 12 with Word's line scope (the sequence kept for
  the lines). The planner's unicode-bidi reference (154–581 B for 15–17 units) is a cold number: ours cold is about 35 B
  per unit at 1,000 units, warm 2.
- M4: none (no handle crosses). M5: no cache, no interior mutability, no `unsafe` in `src/bidi` (source scan). M6: no
  `unsafe`.

### Open for stage 4

- The parity verifier: round 2 of the oracle (more after-close bracket and per-line cases, PowerPoint `a:rPr rtl`, `w:dir`
  as embedding vs isolate, Excel tabs) replays through `tests/bidi_oracle.rs` unchanged.
- Security: `line_levels` with `ResolveScope::Line` costs the line plus the explicit controls before it (the open stack
  is rebuilt from the control positions); a paragraph of N controls laid out in N lines is O(N²) in the controls (10,000
  nested controls run in well under a second per line set). L2 is at most 126 passes over a line.
- Not done here (other modules): `uo_text::script`, the notices of the data files when a shipped artifact enables `bidi`
  (`core/tools/licenses/gen-notices.mjs`), the callers in uo-docx-layout, uo-dml-render and uo-xlsx.

## Oracle round 2 — layout (2026-12-13, Word 365, with front C)

Round 2 measured what the Write layout needs around the algorithm (record `uo-docx-layout.md` "Bidi and shaping (front
C)", lab `write/tools/bidi-lab/layout.mjs`, fixtures `core/tests/fixtures/bidi-oracle/layout/`, 45 cases): paragraph
direction (jc, indents, tabs, lists), justification, shaping, Thai/Devanagari breaks, caret positions. The line orders
of its mixed cases (`mixed-rtl`, `mixed-ltr`, `mixed-brackets-rtl`, `mixed-wrap-rtl`, `tab-latin-rtl`, `caret-*`, the
list numbers) were laid out by `uo-docx-layout` with `BidiRules::WORD` and agree with Word's XPS line by line within
1 pt (`tests/word_bidi_layout.rs`): **no preset change**. Two facts for the callers:

- The list number of an RTL paragraph is drawn ".1" (EN then CS in an RTL context), the same as resolving "1." with an
  RTL base.
- At a wrapped line end Word draws the trailing white space at the end of the run it belongs to (an LTR run in the
  middle of an RTL line: over the next text), consistent with round 1's "trailing whitespace keeps its resolved level".

Still not measured (round 3): `w:dir` as embedding vs isolate (the reader drops `w:dir`/`w:bdo`), more after-close
bracket and per-line cases, hyperlinks and inline objects inside RTL text, PowerPoint `a:rPr rtl`, Excel tabs, the
arrow keys.

## Oracle round 2 — PowerPoint run languages, Excel brackets (front D, 2026-12-13)

Lab `write/tools/bidi-lab/layout-*.mjs` (front D: generated `.pptx`/`.xlsx`, so every run's `lang` and `a:rtl` is chosen,
not split by PowerPoint's typing), PowerPoint and Excel 365 pt-BR through `word-lock.mjs`; fixtures
`core/tests/fixtures/rtl-layout-oracle/{ppt,xl}.json`. The comparison is round 1's (`compare.mjs` observable: per line the
visual order of the drawn units and their parity), run by a throwaway harness over the round-1 replay code.

**PowerPoint.**

- `a:rPr <a:rtl val="1"/>` is ignored (4 cases: the same drawing as without it).
- The round-1 PowerPoint fixtures were typed through COM, and PowerPoint SPLITS such text into runs by language: "שלום (abc)
  עולם" was written as `he-IL "שלום ("` + `pt-BR "abc) "` + `he-IL "עולם"` (read back from round 1's `ppt.pptx`). The
  preceding-strong neutral rule of the POWERPOINT preset fits that split. With the runs as written:

  | Rules (run direction = the run's language is RTL) | Round 1 (29, PowerPoint's runs) | Round 2 (23 hand-made runs) |
  |---|---|---|
  | POWERPOINT (as committed) | 29 | 8 |
  | UAX #9 | 11 | 11 |
  | UAX #9 + runs as isolates (Word's model) | 26 | 16 |
  | UAX #9 + runs as isolates + isolates→BN, RLO ignored, NSM→R | 27 | 16 |
  | the same + preceding-strong neutrals | 28 | (not better) |

  What round 2 shows beyond the preset: a run's LANGUAGE gives its neutrals their direction (an `he-IL` run of Latin text
  "def !" in an LTR paragraph draws "!" right to left; the same text in `en-US` left to right); inside an RTL-language run
  European digits after Latin letters stay EN (W7 not applied: "שלום abc 123 def עולם" in one `he-IL` run draws abc, 123
  and def as three islands in right-to-left order; in an `en-US` run "abc 123 def" is one LTR run); and a one-letter Latin
  word in an `he-IL` run is drawn right to left ("א (b) c ד": `(b) c` at odd parity) — unexplained.
- **Not changed here** (the preset is round 1's, gated, and other sessions own `uo-text`): the Slides layout keeps
  `BidiRules::POWERPOINT`, which matches what PowerPoint writes when one types; decks with hand-made run languages can
  differ. Open for the preset's owner: a round 3 with typed and hand-made runs, and a run-language input (`RunSpan::rtl` from
  `lang`) with a "W7 off in RTL-language runs" field.

**Excel: `BracketRule::AfterCloseElseBefore`** (changed here, minimal, own commit). "שלום abc 123 (x)." in an RTL cell
(readingOrder 2) draws the pair left to right after "123": nothing strong follows the closing bracket (only "." and the
end), and Excel takes the context BEFORE the opening bracket (L: "123" is L after "abc" by W7) where `AfterClose` fell back to
eos (R). The EXCEL preset now uses the new variant (after the closing bracket, else before the opening one as UAX #9, else
sos); WORD keeps `AfterClose` (not measured for this case). Round 1 unchanged: Word 121/121, PowerPoint 29/29, Excel 29/29,
Excel context 4/4; the front D Excel rows 29/29 (`uo-xlsx` `tests/rtl_text.rs`). The fuzz target draws the new variant too.

**Excel context reading order** (readingOrder 0): the base is the direction of the FIRST character, not the first strong one
("(שלום)" and "123 שלום" are drawn left to right, "שלום abc" right to left) — the caller passes an explicit base
(`uo_xlsx::view::base_is_rtl`); round 1's four context cases all start with a letter, so P2/P3 also fit them.

## Oracle round 3 — PowerPoint's run languages (2026-12)

`BidiRules::POWERPOINT_LANGUAGES` (`RunModel::Language`, `RunSpan::rtl` = the run's `lang` is written right to left; a run
without one counts as left to right) replaces the open question of round 2. It is what the Slides layout uses. The rules, next
to UAX #9 with the POWERPOINT preset's isolates as BN, no overrides and NSM → R:

- The direction a neutral falls back to (N2), and the one a pair of brackets is tested against (N0), is that of its RUN's
  language, not the embedding's. Neutrals are resolved within the runs of one language: the end of such a stretch counts as
  that language's direction. Brackets in runs of two languages are no pair.
- White space right after a right-to-left letter of the same language goes with it, whatever follows.
- In a right-to-left language, a number after Latin letters is left to right (W7) but an ISLAND of its own: "abc 123 def" in
  one `he-IL` run is drawn def, 123, abc. `BidiParagraph::islands` gives the units where one starts; the layout keeps a
  virtual entry of the paragraph's level between two of them when it reorders.
- In a left-to-right language a number is one of its words (L), also after right-to-left letters: "שלום, 12 abc" in one
  `en-US` run puts ", 12 abc" after the Hebrew (`slides/text/bidi-language`).
- L1 leaves the white space at the end of a line alone. A line that wraps after text running against the paragraph keeps that
  space inside the line (`bidi/wrap-heb-rtl`).

Result: the 49 hand-made cases of `rtl-layout-oracle/ppt.json` (`uo-dml-render` `tests/rtl_layout.rs`; the seven groups it
used to skip are compared now) and the 10 decks of the corpus `slides/rtl`. The one-letter case of round 2 needed no rule.

Since then (`slides/text/lang-order`, 14 languages): a text that starts in a right-to-left run starts with R for W7, so a number before any
letter is not left to right. What the language makes of the letters is not UAX #9 and is done by the caller, which gives the resolver
other letters in their place (`uo-dml-render` `text/layout.rs` `ordered_as`): in Chinese, Japanese and Korean every letter is L, in
Hebrew and Arabic every letter but the Latin ones is R, in Arabic a digit is AN.

The preset POWERPOINT stays for a text whose runs are not known: with the runs PowerPoint makes of a typed text (the language
changes at a letter of the other direction, everything else stays with the letters before it) both presets agree. The decks of
`slides/bidi` had lost those runs when they were rebuilt from round 1's measurements; `tools/conformance/pptx-oracles.py`
writes them again.
