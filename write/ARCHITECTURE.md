# Write — Architecture

A word processor with maximum compatibility with the reference app — both in format
(.docx / OOXML) and in **rendering** (layout identical to the reference app's).

Deliverables: a **web component** (`<universal-write>`) and the Universal Write
(Beta) editor in the suite's **desktop app** (`desktop/`, Universal Office (Beta)). On npm: `@universal-office/write` (editor, with
the `./viewer` entry that only registers `<universal-document-viewer>`),
`@universal-office/document-viewer` (viewer only) and `@universal-office/compare`
— see `docs/publishing.md`. On NuGet, the layout engine and .docx editing
ship in `UniversalOffice.Docx` (`core/dotnet`, a facade over the same Rust core).

## Core methodology: the reference app as an oracle

We do not try to guess the reference app's behavior by reading only the ECMA-376 spec (the spec
describes the format, not the layout/editing behavior). Instead:

1. **`tools/word-lab`** drives the reference app through COM automation.
2. Each *experiment* applies ONE operation (typing, bold, Enter, paste, etc.)
   on a known state and saves before/after.
3. The lab extracts the `.docx` files (they are ZIPs), normalizes the XML and generates a **diff** —
   that diff is the observed specification of how the operation changes the structure.
4. For rendering: the reference app exports to PDF/XPS; we rasterize and compare
   pixel by pixel with the output of our layout engine (differential testing).
5. Each experiment becomes versioned knowledge in `tools/word-lab/results/`
   and, later, a regression test in the crate that owns the rule.

## Structure

Since 0.10 the engine is the Rust core (`core/`, see `core/README.md`); the packages here
are the shells around it. Each Word rule still lives in ONE place: the crate that owns it.

```
packages/
  editor/      Web component <universal-write>: the shell around the engine's
               editing session (`chunks/uo-write-editor.wasm`, the uo-wasm
               `session` build): input, caret and IME on a canvas (contenteditable
               CANNOT reproduce the reference app's layout), the bars, plugins,
               the formatting policy, notices, side panels, scrolling and zoom.
               `rust-engine*.ts` is the bridge to the session; the public types
               are the package's own (`write-types.ts`).
  viewer/      Web component <universal-document-viewer> (read-only) over the
               viewer build (`chunks/uo-write.wasm`, `write` feature; a `.doc`
               through `uo-doc.wasm`); same pages and same painter as the editor.
  compare/     <universal-write-diff> and `compareDocx`/`diffDocx` over
               `chunks/uo-compare.wasm` (the Myers/histogram engine ported from
               OpenCompare, now in `uo-docx` `compare`; fixes are synced in both
               directions). The element displays the diff in the DOM (selectable
               text), side by side in a single grid.

core/crates/ (the engine, Rust)
  uo-docx/         Document model, reader and LOSSLESS writer (parts/attributes
                   not understood are preserved byte for byte), the editing
                   session, the Editing API (server), .doc (`doc`), ODF (`odf`),
                   the HTML/Markdown exporters (`export`) and the comparison.
  uo-docx-layout/  LAYOUT ENGINE: full OOXML cascade, line breaking, pagination,
                   tables, sections and columns, headers/footers, notes, fields,
                   floating objects with wrap contour. Output: the display list
                   (`uo-render`) for the canvas and the PDF. Each Word rule is
                   MEASURED against the synthetic oracle (`tools/layout-oracle`,
                   cases in `core/tests/fixtures/word-layout-oracle/<group>`).
  uo-fonts, uo-pdf, uo-render, uo-drawingml, uo-image, uo-opc
                   fonts and hyphenation, the PDF/XPS writer, the display list,
                   DrawingML, images, containers.
  uo-wasm/js/paint.ts   the canvas painter of the display list (editor and viewer).
  uo-ffi + core/dotnet  the same engine for .NET (`UniversalOffice.Docx`).
tools/
  word-lab/    Oracle: COM experiments + diffs + PDF export for
               visual comparison.
  layout-oracle/ LAYOUT oracle: synthetic .docx cases → Word (invisible
               COM) → PDF → measured lines (<case>.word.json, versioned under
               core/tests/fixtures/word-layout-oracle; Word's PDFs stay out of
               git — they embed Microsoft fonts).
  corpus-lab/  Validation against real documents (outside the repository):
               run-ours (the product element → PDF), compare.py (lines/pages/pixels
               against Word's PDF), sbs.py (side by side). Nothing from the corpus
               goes into git.
```

Labs whose "ours" side was the old TS engine in Node now load the FROZEN 0.9 TS
(`tools/lib/frozen-ts.mjs`, outside the repository); see `docs/development.md`.

## Fundamental decisions

- **Canvas, not DOM/contenteditable.** "Identical rendering" requires controlling
  every line break and glyph position. The browser would never break lines
  exactly like the reference app. We build our own line breaker using real font
  metrics (TTF/OTF parsing — hmtx/kern/GPOS, `uo-fonts`), like post-2021 Google
  Docs.
- **The reference app's units internally**: twips (1/20 pt) for layout, EMUs for
  drawing, half-points for font size. Conversion to px only at the moment
  of painting.
- **A data model faithful to OOXML**, not a "pretty" abstraction. The internal
  tree mirrors w:body/w:p/w:r/w:t + props. Abstracting too early is what
  breaks the compatibility of all the other editors.
- **Fidelity > features.** Each new feature only comes in with: a word-lab
  experiment + a round-trip test + (when visual) a comparison with the reference app's PDF.

## Phases

1. **Oracle infrastructure** (word-lab) + the document model — implemented; incremental
   preservation of unknown OOXML after editing is still a critical gap.
2. **Base layout** — the layout engine (`uo-docx-layout`: canvas + PDF + .NET) validated rule by
   rule against the oracle and against ~1000 real documents with Word's PDFs
   (results in `COMPATIBILITY.md`).
3. **Editor** — caret, selection, IME, clipboard, undo/redo and Web Component in use.
4. **Formatting/document** — styles, lists, tables, HF and sections, partial.
5. **Objects/formats** — images, fields, notes, ODT/PDF/XPS/HTML/Markdown, partial.
6. **Advanced** — inline plugins and track changes implemented (revisions
   in the model, tracked editing and accept/reject measured in Word); shapes and equations
   remain in the backlog.

See `COMPATIBILITY.md` for the audited matrix and `PLUGINS.md` for plugins and
initialization without a backend.
