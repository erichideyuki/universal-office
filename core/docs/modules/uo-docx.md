# uo-docx — the Write document engine (model, reader, lossless writer, editing session, Editing API, `.doc`, exporters)

Record of the rust-port workflow. Status: **milestone-1 gate approved 2026-11-03** (hybrid mode, `SKILL.md` "Hybrid mode":
milestone 1 = the read path, uo-docx D1a → uo-docx-layout → uo-render → uo-pdf). Planner and reuse
analysis together (one Opus agent), then the analysis skeptic (section "Analysis skeptic", kept as
written), then this revision. *(revised after the skeptic)* Under the hybrid mode there are no
gate-1b briefs for the Sonnet parts: the architecture below closes the shapes, the Sonnet frontiers
port 1:1 inside it and declare every decision outside the source semantics in this record, and
verification runs continuously. Opus writes a short design note only where the verdict table says
Opus (D1b core, D2a, find/paste, D3 DOM, `odraw` shape).

All line counts below are non-test source lines on `main` 0.9.x (frozen), counted in this worktree.

## Scope

### Behaviour sources

| Source | Lines | Content |
|---|---|---|
| `write/packages/docx-core/src/**` | 24,653 (72 files) | model types and readers (`document.ts` 2,312, `fulldoc.ts` 868, `ooxml/props.ts` 821, `ooxml/parts.ts` 576, `drawing.ts` 600, …), the lossless writer (`serialize.ts` 1,821, `lossless.ts` 599, `source.ts` 331, `rev-xml.ts`, `table-xml.ts`, `settings-xml.ts`, `hf-ops.ts`, `notes.ts`, `page-background.ts`, `watermark.ts`), edit operations (`model-ops.ts` 455, `table-ops.ts` 1,198, `section-ops.ts` 213, `revisions.ts` 566, `style-sheet.ts` 427, `picture-xml.ts` 1,057, `shape-xml.ts` 607, `table-sort.ts`, `table-formula.ts`, `table-style-edit.ts`), `export/` 623, `odf/` 1,700, `doc/` 6,017 |
| `write/packages/editor/src/universal-write.ts` | 23,473 | one custom element with ≈ 1,140 methods (532 public). Classified by a script over method bodies (DOM/canvas/event tokens vs model tokens): model-only 7,081 lines, mixed 6,699, DOM-only 3,504, neither 4,577 (mostly the legacy canvas layout and its PDF/XPS painters). **≈ 10–11k lines of model behaviour move** (the model-only methods and the model half of the mixed ones, incl. undo `stringifyState`/`popHistory` 9,406–9,680, `installFullDoc` 2,340, `saveDocxBody` 8,546, the 141 `snapshot()` call sites, and *(revised after the skeptic, U1)* the model mutations of the layout pass: `syncSections`, `syncRunRPr`, `refreshFieldCache`/`setFieldResult`); ≈ 12.5–13k stay as the shell |
| editor model files (pure, no DOM) | ≈ 6,000 | `numbering-store.ts` 325, `styles.ts` 541, `references.ts` 525, `notes.ts` 160, `revisions.ts` 143, `find-engine.ts` 562, `toc.ts` 223, `paste-html.ts` 323 (rules; DOM parsing stays), `engine-doc.ts` 465 (`reconcileBlocks`, bookmarks; caret helpers go to layout), `picture-ops.ts` 391, `shape-ops.ts` 187, `text-case.ts`, `edit-guard.ts` 87, `navigation.ts` 211, `text-layout.ts` 222, `page-design.ts` 106, `formatting-policy.ts` 546, data: `hf-templates.ts` 260, `cover-templates.ts` 231, `list-library.ts` 331 (generated), `text-effects-presets.ts` 132 |
| `write/packages/compare/src/**` | 1,756 | document comparison (Myers/histogram diff over blocks, intra-word marks); *(revised after the skeptic, U20)* of which `universal-write-diff.ts` (702) is a shell element and stays TS: **1,054 move** |
| Moved in from other records | 513 | `shared/fonts/src/ooxml.ts` embedding read/write (uo-fonts G2, 345, with its regex spec table); `shared/drawingml` `contour.ts` 80 + `shape-styles.ts` 88 (uo-drawingml G3) |

### C# (type guide; what exists only in C# moves too)

- **C#-only, moves**: `dotnet/src/UniversalOffice.Docx/Editing/**` (4,699 lines, 26 files: `DocxDocument`
  with strict System.Xml reading and its own serializer, `DocxBodyWriter`, `DocxSanitizer`,
  `DocxTemplate` (empty / apply content / sections), `DocxFields` (allow-list, `ConvertHyperlinkFields`),
  `DocxCustomInlines`, `DocxText` (replace, `#{param}`), `DocxShapes`, `DocxPictures` + `ImageInfo`,
  `DocxNumbering`, `DocxStyles`, `DocxSections`, `DocxProperties`, `DocxReview`, `DocxImporter`,
  `DocxParagraphSamples`, `DocxTableRowTemplate`, `DocxStructure`, `DocxLimits`), plus the
  top-level `CustomInlineTag.cs`. Its test suite (`dotnet/tests/UniversalOffice.Tests/Editing`, 3,249
  lines) is the behaviour spec. The clickCompliance host uses exactly this surface
  (`DocxSanitizer` with input sanitization and its `IsCustomInlineValid` callback, `DocxDocuments.Open`
  with `DocxLimits`, `DocxFields.ConvertHyperlinkFields`, `CustomInlineTag`, `DocxBodyWriter`,
  `DocxParagraphSamples`, the template emptying).
- **Ports of the TS (type guide only)**: `DocumentReader.cs`, `Model.cs`, `FullDoc.cs`, `Serialize.cs`
  (a subset), `Drawing.cs`, `PictureXml.cs`, `Ooxml/*`, `DocBinary/*` (7,030), `Export/*`
  (`DocxMarkdown`/`DocxHtml`/`FromDocx`). `Export/DocxPdf.cs` and `DocxLayout/*` (18,797) belong to
  uo-docx-layout/uo-pdf.

### Left for other modules

- `uo-docx-layout`: layout (`docx-layout` engine, para, table, lines, context, resolve, fonts,
  geometry, math, numbering render, hyphenate, outline, underline, revisions marks, frames,
  `field-formula`, `datefmt`, the 600-DPI measuring model), the caret/hit-test helpers of
  `engine-doc.ts` (`caretXIn`, `offsetAtX`, `locateRef`, `findItems`), the editor's incremental
  relayout (`tryFastLayout`/`tryFastTable`/`installEngineResult`), gallery/TOC/style previews, the
  `LayoutOracle` implementation *(revised after the skeptic, U1, U10)*, font usage, and the
  web/draft views (G19).
- `uo-render` (display list), `uo-pdf` (writer + painter), `uo-image` (codecs, EMF/WMF), XPS export
  (`editor/src/xps.ts` + `exportXps`).
- `uo-drawingml`: `apply_color_mods` (stage 3 now), plus the colour resolver and theme reader
  **designed here** (G12) and the msospt map and OfficeArt records **placed there** by this plan (G11).

### Stays in the TS shell

Input (keyboard, IME, pointer, drag), the hidden textarea, DOM events (re-dispatched from the
session's events), chrome (`chrome-*.ts` ≈ 14.4k), canvas painting of the display list,
scrolling/zoom, dialogs, `DOMParser` and the inline CSSOM for pasted HTML (G15), image decode/encode
through the browser codecs (G25), `FontFace` loading and Local Font Access, spellcheck (Hunspell
worker; Rust gives text and gets ranges back), the OLE spreadsheet editor bridge, plugins registry
and plugin inline renderers (`draw`; `measure` is a layout callback), policy-driven UI hiding, the
`<universal-write-diff>` element.

## Plan

### The split

One crate `uo-docx` (crate rule: one app, one binding boundary), modules behind cargo features so
hosts link only what they use. Seven sub-modules. *(revised after the skeptic: model column from the
skeptic's verdict; D2b's dependency on the `LayoutOracle`; D5 lines; hybrid-mode milestones.)*

| # | Sub-module (module, feature) | Behaviour source | Lines | Port model | Depends on | Milestone |
|---|---|---|---|---|---|---|
| **D1a** | model + reader (`model`, `read`, `formatting`) | `document.ts`, `fulldoc.ts`, `ooxml/props.ts`, `ooxml/parts.ts`, `drawing.ts`, `source.ts` (reader side), `styles.ts`, `table-styles*.ts`, `word-styles.ts`, `style-names-es.ts`, `text-effects.ts`, `vml-shape.ts`, `fonts.ts`, `inspect.ts`, `blank.ts`, read parts of `page-background.ts`/`watermark.ts` | 6,800 | types **Opus** (done in "Architecture (milestone 1)"); reader **Sonnet** frontiers R1–R6 | uo-opc, uo-jsnum A+B, uo-fonts (odttf), uo-drawingml (resolver, theme) | **1** |
| **D1b** | lossless writer (`write`) | `serialize.ts`, `lossless.ts`, `rev-xml.ts`, `table-xml.ts`, `settings-xml.ts`, `hf-ops.ts`, `notes.ts` (parts), `page-background.ts`, `watermark.ts`, fonts `ooxml.ts` embedding | 4,180 | **split**: Opus for `source.ts` store/signatures (U6), `lossless.ts`, `WriteCtx`, the dynamic regexes (U7), fonts `ooxml.ts`; **Sonnet** for the element emitters inside them | D1a | 2 |
| **D2a** | editing session core (`session`, `history`) | session state, edit contexts, undo/redo, dirty, install/save orchestration, the settle step (U1), guarded and tracked text ops (`model-ops.ts`, `revisions.ts`, `edit-guard.ts`), clipboard model, formatting policy, the `Command` skeleton, the per-op identity rule (U3), the two-phase protocol (U9), the event table (U16) | ≈ 7,000 | **Opus** | D1a, D1b | 2 |
| **D2b** | edit-operation families (`session::ops::*`) | tables, sections/page, styles + numbering stores, notes, revision commands, drawing objects, headings/navigation, text layout options, paste rules, find; **after uo-docx-layout gate:** references/TOC/fields/captions/galleries/hyphenation (U1) | ≈ 14,300 | **Sonnet** frontiers; **Opus** find matcher and paste-tree boundary | D2a, uo-text (G10), `LayoutOracle` for the layout family | 2 |
| **D3** | Editing API (`api`, feature `editing-api`) | C# `Editing/**`, `CustomInlineTag.cs` | 4,750 (C#) | DOM + strict reading + serializer + host-callback design **Opus**; API translation **Sonnet** with the .NET-semantics table (U13); sanitizer reviewed by security (Opus) | uo-opc (strict mode, D6 resolution) | separate (.NET), G27 |
| **D4** | `.doc` conversion (`doc`, feature `doc`) | `doc/**` minus `cfb.ts`, `xmlw.ts` (uo-opc), `preset-map.ts` (uo-drawingml msospt), `officeart.ts` (shared, G11) | 5,090 (+ 580 shared) | **Sonnet**; the `odraw` API shape across the three copies is a short Opus note | uo-opc (cfb, flate, xml write), uo-drawingml (`msospt`, `odraw`) | separate |
| **D5** | derived documents (`export`, `odf`, `compare`; features) | `export/**`, `odf/**` (minus `zip.ts`), `compare/**` minus the shell element | 3,320 | **Sonnet** | D1a (D1b for ODF → docx round-trip tests) | 2 (export may join milestone 1 for the server) |

Total ≈ 46.0k lines of behaviour source (≈ 41.3k TS + 4.75k C#).

Records of the D5 port (2026-11-05): `../uo-docx-d5/D5a.md` (export and compare) and `../uo-docx-d5/D5b.md`
(ODF). Record of the W4 emitter frontier (notes, settings, header/footer parts): `../uo-docx-d1b/W4.md`.
Record of the D3 port (Editing API: architecture, .NET-semantics table, C ABI design, C# differential harness,
parity, memory, security review of the sanitizer): `uo-docx-d3.md`.

### Crate placement and reuse

- **uo-docx** (Write-only): everything above except the shared pieces below. Features:
  `session` (editor), `editing-api` (.NET hosts), `doc`, `odf`, `export`, `compare`. The browser
  editor build enables `session, doc, odf, export, compare`; the .NET package
  `editing-api, doc, export` plus the read path for PDF.
- **Shared, new or extended**:
  - *(revised after the skeptic, U11)* **`uo_docx::history`, a module, not a crate yet**: Write's
    undo semantics (state before the step; undo pushes the current state; partial states; dirty
    point; never clean after an undo) and the private `PVec<T>`. The three apps' semantics differ
    (Slides: before/after pairs, clean point, limit 100; Sheet: before/after snaps); a crate
    `uo-history` is created when Slides or Sheet port and the semantics converge (crate rule).
  - `uo-text` (new, G10): Windows word-sort collation (`sheet/packages/calc/src/collation.ts`, 182
    lines, already used by Write's table sort through `@universal-office/collation`), and Unicode
    property tables pinned to Node 24.15's V8/ICU (`\p{L}`, `\p{N}`, `\p{P}`, simple case folding
    for `/iu`) for find/replace and word boundaries. Sheet (SORT, MATCH, text functions) and
    Slides (find) reuse both. JS case mapping stays in `uo_jsnum::text` (uo-fonts S15). Needed by
    D2b only (milestone 2).
  - `uo-drawingml` additions (G11, G12): the colour resolver (`color::resolve(&DmlColor,
    &ThemeColors, &ClrMap, Variant)`, with a reader `color::read(&Element) -> DmlColor`) and the
    theme part reader (`a:theme` clrScheme/fontScheme/fmtScheme — the same part in docx, pptx, xlsx;
    today `ooxml/parts.ts` `readTheme`, `slides-core/theme.ts`, `sheet-core/theme.ts`), both in
    milestone 1; module `odraw` (feature `legacy`): the [MS-ODRAW] record reader, FOPT, shape tree,
    BStore/BSE/BLIP decode — three copies today (`docx-core/doc/officeart.ts` 304,
    `slides-core/ppt/officeart.ts` 376, `sheet-core/xls/officeart.ts` 400); `msospt` (uo-drawingml
    G6). The Word-only `contour.ts`/`shape-styles.ts` come **here** (G3 there).
- **Existing crates used as they are**: uo-opc (`Package` lazy, `xml_part` with the `docx-pos`
  preset, `resolve_target` (D6 only), `rels`, `ContentTypes`, `xml::raw` surgery
  (`split_element`, `set_kid`, `join_kids`, `with_attrs`, `insert_child`, `expand_self_closing`),
  `XmlWriter` and escapes, strict mode for D3, `cfb` and `flate` for D4); uo-jsnum A (`to_number`,
  `parse_int`, `round`, `conv`, the fdlibm trig used by `drawing.ts`) and **B** (`parse_float`, `Js`
  Display, `to_fixed` — the writers print numbers with `String(n)`, so B gates D1a/D1b);
  uo-fonts (`odttf::deobfuscate` for embedded fonts, `embed` plan two-phase for save-with-fonts,
  `face_info`); uo-testkit; uo-alloc.
- **Duplicates removed** (list in "Reuse").

### Data model, ownership, public API

*(revised after the skeptic, U2–U4, U10, U12, U17, U19)* The D1a model and the D2a session model
are designed together in **"Architecture (milestone 1)"** below: storage, identity ids, the flat
editing representation, UTF-16 text, the cleared mask, the undo snapshot shape, the layout-facing
API, the reader's output contract and the canonical digest. What follows here is the rest of the
crate (D1b, D3, D4, D5) and the session's outer API.

**D1b — writer**: no stored state. The TS module-level state of `serialize.ts` (`mediaOut`,
`drawingId`, `active`, `shapeTheme`, `chainNext`, `vmlSpid`, `vmlOnly`, `emittedShapes`, `freshId`),
`rev-xml.ts` (`nextId`, `usedUtc`) and *(revised after the skeptic, U17)* `picture-xml.ts`
`rawSrc` becomes one `WriteCtx` per `write_document` call; `emittedShapes`/`chainNext`/the per-save
`memo` are keyed by `DrawingId` (identity, U3), the source lookup of a textbox by its `SourceKey`
(so the `w:sdt`/`w:customXml` wrappers survive undo — U4c, fixed by name). Pristine signatures
(`runSig`/`propsSig`/`tableSig`) are computed over an order-insensitive canonical encoding (G23,
U6). Media dedupe by full byte equality (G24, U8). The writer borrows `&Document` and `&mut Package`.

**D3 — Editing API**: a mutable DOM `api::dom::Dom` (arena of nodes, interned `(namespace, local)`
names, free list with generations; `NodeId { index: u32, gen: u32 }` — a stale id is an error, never
UB), built from the uo-opc strict parser (namespaces resolved, DTD prohibited, depth 256 as the
C# `Parse`); `DocxDocument { pkg: Package, parts: lazily parsed Dom per XML part with dirty flags,
structure_changed, limits: DocxLimits }`. Views (`Shape`, `CustomInline`, `TableRowTemplate`,
`BodyWriter`) borrow the document or hold `NodeId`s. Save re-serializes dirty parts with a port of
the C# `Serialize` (XmlWriter rules: no BOM, no indent, `NewLineHandling.Entitize`, declaration
`encoding="utf-8"`, `CheckCharacters`, namespace declarations ensured on the root in the C#
`HashSet<XNamespace>` order) so saved parts are byte-equal to C# (G13). *(revised after the skeptic,
U13)* Host callbacks (`IsCustomInlineValid`, `UnwrapInvalid`, `ImportBody`'s section mapper) become
two-phase APIs (list `(type, json)` → host verdicts → apply); the `Regex`-taking APIs are dropped from
the facade (unused by clickCompliance; CHANGELOG); the brief carries a .NET-semantics table
(`OrdinalIgnoreCase`, `int.TryParse` styles, the .NET regex sites, `System.Text.Json` in
`CustomInlineTag`), and D3 regexes are differential against .NET 10, not JS.

**D4 — `.doc`**: `DocReader` (FIB, piece table text, FKP CHPX/PAPX, STSH, LST/LFO, SEP, PLCs for
notes/fields/bookmarks/comments, DOP, OfficeArt) as borrowed views over the CFB streams
(`uo_opc::cfb`), properties as small structs (`Chp`, `Pap`, `Tap`, `Sep`) with the "marked" bits of
`doc/props.ts`; output is docx bytes (`convert_doc_to_docx`), then the normal reader. Every offset in
`u64`, every count against the stream length, a work budget per input (uo-fonts pattern). Media keyed
by full bytes (G24), not `ext:length:FNV` of samples.

**D5 — export/ODF/compare**: `ExportDoc` borrows `&Document`; ODF reader produces a `Document`
(through uo-opc XML), writer consumes `&Document`; `compare` produces `DocDiff` over two
`&Document`s with a cap on edit distance work; the compare element queries documents through the
binding.

```rust
// uo_docx — outer API (session internals in "Architecture (milestone 1)")
pub struct DocxLimits { pub package: uo_opc::Limits, pub max_nesting: u32 /* 64 */, pub max_field_depth: u32, … }
pub enum DocxError { Package(uo_opc::Error), NotWordprocessing, Limit{..}, Corrupt{..} }
pub fn is_word_binary(bytes: &[u8]) -> bool;

pub mod read  { pub fn read_document(pkg: &Package, o: &ReadOptions) -> Result<Document, DocxError>;
                pub fn read_embedded_fonts(pkg: &Package) -> Vec<EmbeddedFont>; }
pub mod write { pub fn write_document(pkg: &mut Package, doc: &Document, o: &WriteOptions) -> Result<(), DocxError>;
                pub fn write_font_embedding(pkg: &mut Package, plan: &uo_fonts::embed::Plan, s: &EmbeddingSettings); }
pub mod session {
    impl Session {
        pub fn open(bytes: Vec<u8>, o: OpenOptions, env: Box<dyn Env>) -> Result<Session, OpenError>; // docx, .doc, .odt
        pub fn new_blank(o: BlankOptions, env: Box<dyn Env>) -> Session;
        pub fn exec(&mut self, cmd: Command, cx: &mut ExecCx<'_>) -> Result<Outcome, CommandError>;
        pub fn complete(&mut self, job: JobId, result: JobResult, cx: &mut ExecCx<'_>) -> Result<Outcome, CommandError>; // two-phase (G25)
        pub fn query(&self, q: Query) -> Answer;
        pub fn undo(&mut self, cx: &mut ExecCx<'_>) -> ChangeSet; pub fn redo(&mut self, cx: &mut ExecCx<'_>) -> ChangeSet;
        pub fn save_docx(&mut self) -> Result<Vec<u8>, SaveError>;
        pub fn save_docx_with_fonts(&mut self, faces: &[uo_fonts::embed::Face]) -> Result<Vec<u8>, SaveError>;
        pub fn export(&self, f: ExportFormat) -> Result<Vec<u8>, ExportError>; // odt, html, markdown
        pub fn view(&self) -> DocView<'_>;          // what uo-docx-layout reads
        pub fn edits_since_load(&self) -> u32;      // PDF from the original bytes when 0 (TS rule)
        pub fn clear_caches(&mut self);
    }
    pub struct ExecCx<'a> { pub layout: &'a mut dyn LayoutOracle, pub clipboard: &'a mut ClipboardRing }
    pub enum Outcome { Done(ChangeSet), NeedsJobs(Vec<Job>) }  // Job = decode/encode/clipboard read for the shell (G25)
}
pub mod api { pub struct DocxDocument; … }                 // feature editing-api (D3)
pub mod doc { pub fn convert_doc_to_docx(b: &[u8], l: &DocxLimits) -> Result<Vec<u8>, DocError>; }
pub mod odf { pub fn read_odt(b: &[u8], l: &DocxLimits) -> Result<Document, DocxError>; pub fn write_odt(d: &Document, o: &OdtOptions) -> Vec<u8>; }
pub mod export { pub fn to_html(d: &ExportDoc, o: &HtmlOptions) -> String; pub fn to_markdown(d: &ExportDoc, o: &MarkdownOptions) -> String;
                 pub fn docx_to_html(b: &[u8], o) -> Result<String, DocxError>; pub fn docx_to_markdown(b: &[u8], o) -> Result<String, DocxError>; }
pub mod compare { pub fn diff_documents(a: &Document, b: &Document, o: &DocDiffOptions) -> Result<DocDiff, CompareError>; }
```

`Command` is an enum of family enums (`Text`, `Format`, `Paragraph`, `List`, `Style`, `Table`,
`Section`, `HeaderFooter`, `Note`, `Reference`, `Revision`, `Comment`, `Find`, `Drawing`,
`Picture`, `Page`, `Clipboard`, `Context`, …), one variant per model-changing public method of
`UniversalWriteElement` (≈ 300 of the 532) plus *(revised after the skeptic, U16)* the context
entries the TS reaches through private methods (`enterCell`, `enterNote`, `enterTextbox`); D2a owns
the enum and `Session`, each D2b frontier one `impl Session` module. `ChangeSet { stories:
Vec<StoryChange>, selection, events: Vec<Event>, dirty, can_undo, can_redo }`.

**Changed from 0.9 for the better** (CHANGELOG at the switch): one session object instead of model
state scattered over the element; clock/RNG/locale injected (deterministic tests); the C#
`UniversalOffice.Docx` public API replaced by the facade over `api` (names kept where clickCompliance
uses them: `DocxDocument.Open/Save`, `DocxSanitizer.Sanitize`, `DocxTemplate.*`, `DocxFields.*`,
`CustomInlineTag`, `DocxBodyWriter`; host callbacks two-phase); the C# reader/model/export classes are
no longer public; standalone docx → Markdown/HTML goes through the model (G14).

### The interface the TS shell needs (wasm boundary, M4)

Not the binding design (that is the `uo-wasm` plan); what it must carry:

- **One handle per open document**: `UoWriteSession` (owns `uo_docx::Session` and, in the binding
  crate, the uo-docx-layout state, which also implements `LayoutOracle` — so uo-docx does not depend
  on layout). `free()` plus a `FinalizationRegistry` path, as the foundation's `UoDocument`. One
  `ClipboardRing` per wasm instance (G7). No other long-lived handles: views and results are values.
- **Hot paths as dedicated exports** (called per keystroke/pointer move): insert typed text, delete
  backward/forward, split paragraph, set selection, move caret (with layout), hit-test and caret
  rectangles (layout), returning a compact `ChangeSet`. *(revised after the skeptic, U16)* The
  cancelable `uw-before-input` stays in the shell, before the call.
- **Everything else through `exec(handle, cmd)` / `query(handle, q)`** with a schema-generated
  binary codec (one generator emits the Rust enums and the TS encoder/decoder; the same generator
  serves the uo-render display list — G15). Queries cover the toolbar state (`getSelectionState`,
  list info, styles in use, table state, picture/shape format), revisions/comments/bookmarks/
  headings/notes lists, find hits, ruler info, paragraph texts and languages for the spellchecker,
  and the documents for the compare element.
- **Events** *(revised after the skeptic, U16)*: the session emits the model-derived `uw-*` events
  (`change`, `cellmode`, `notemode`, `hfmode`, `tbmode`, `protected`, `font-embedding`,
  `revisions-changed`, `comments-changed`, `bookmarks-change`, `styles-change`, `dirty-change`,
  `caption-settings`, `track-changes`, `sort-error`, `pasted`, `custom-inline-inserted`, `blocked`,
  `theme-change`; the full ≈ 38-type table with which are shell-only is in the D2a note); the shell
  re-dispatches them in order.
- **Two-phase jobs** *(revised after the skeptic, U9, G25)*: commands that need browser codecs or the
  system clipboard (`compressImages`, `changeImage*`, `setShapePictureFill`, `insertImage`,
  `setImageAdjust`, `renderClipPng`, `paste`) return `Outcome::NeedsJobs`; the shell runs them and
  calls `complete`. Parity feeds the shell's bytes to both sides; re-encoded bytes are not a parity
  output.
- **Bytes**: open (JS writes into `uo_alloc_bytes`, ownership moves in), save/export (Rust-owned
  buffer, JS copies and frees), images in, clipboard fragments out/in (an opaque versioned
  fragment format with the session id + generation instead of the TS document identity/`WeakRef`
  (U3), plain text, HTML from `export`).
- **Fonts on save**: two phases, no callbacks: font usage (layout) → the shell gathers the face bytes
  it holds → `save_docx_with_fonts`.
- **Paste HTML** *(revised after the skeptic, U16)*: the shell keeps `DOMParser` and sends a neutral
  paste tree: per element the tag, the **inline CSSOM longhands** it reads today
  (`el.style.fontWeight`…, colours as `rgb()`), the raw `style` attribute (mso-list), comment nodes,
  text, list and image refs; depth- and size-limited. Chromium's CSSOM is the reference. The rules of
  `paste-html.ts` and the policy sanitization run in Rust.

### .NET (D3 and the PDF path)

C# facade in `dotnet/`: `DocxDocument : SafeHandle`; view types are `readonly struct`s of
(document handle, `NodeId`), so no extra native handles exist; byte buffers are returned owned and
copied; host verdicts passed as arrays (two-phase, U13). M4: 10,000 documents opened/disposed and
finalized; LeakSanitizer on the Linux CI. Whether D3 ships before the Rust PDF path (a NuGet with the
Rust Editing API next to the C# reader/layout/PDF) is G27.

### Crate vs own port

| Need | Candidates | Recommendation |
|---|---|---|
| XML, zip, rels, raw surgery | uo-opc | use (done) |
| Mutable DOM for D3 | `roxmltree` (read-only), `xmltree`/`minidom` (own parsers: DTD and entity behaviour differ from the strict mode; `minidom` MPL-2.0) | **own** `api::dom` on the uo-opc strict parser |
| Regex for XML surgery *(revised after the skeptic, U7: parser count ≈ 550–740 sites — docx-core 350 literals + 34 `new RegExp`, editor model files 156 + 13, universal-write.ts 181 + 7; ≈ 55 built at run time from document data; 14 with `u`)* | `regex` (linear; `\s`, `\b`, `i`, lookaround differ from JS; ≈ 0.3–0.6 MB wasm), `regress` (ECMAScript semantics, backtracking — ReDoS on untrusted XML) | **own hand matchers** per site from a spec table, differential-fuzzed against JS `RegExp`; shared templates for the dynamic sites (element by tag/attribute with the value matched as a literal; the TS metacharacter/`SyntaxError` behaviour accepted by name); `fieldCodeXml` as a bounded lazy-group matcher with a work budget (G9) |
| Find/replace engine | `regress`, `fancy-regex` | **own matcher** over the Word query AST, Unicode tables from `uo-text`, step budget (Opus) |
| Persistent vectors for undo | `im`/`imbl`/`rpds` (MPL-2.0) | **own** `PVec` in `uo_docx::history` |
| Ordered maps (TS `Map` order) | `indexmap` (MIT/Apache, already allowed in uo-opc) | use |
| Collation | `icu_collator` (ICU order ≠ Windows/Excel word sort) | **own port** of `collation.ts` in `uo-text` |
| Unicode properties | `unicode-general-category`, `icu_properties` (versions not pinned to V8's) | **generated tables** pinned to Node 24.15 |
| HTML parsing for paste | `html5ever` (≈ 0.5 MB wasm; not the CSSOM the TS reads) | **none**: the shell's `DOMParser` + CSSOM (G15) |
| Diff (compare) | `similar` (different tie-breaking) | **own port** |
| Date formatting | `chrono`, `icu_datetime` | **own**: `Env::now()` gives local date parts; Word date pictures belong to `datefmt` (uo-docx-layout) |
| Small vectors (`BlockPath`) | `smallvec` (MIT/Apache) | optional; a fixed `[u32; 8]` + overflow `Vec` is enough |

`#![forbid(unsafe_code)]` in uo-docx.

### Parity

*(revised after the skeptic, U5, U6, U8, U15, U16)* Common infrastructure, built alongside the port
(hybrid mode):

- **Canonical model stream**: specified in "Architecture (milestone 1)" (TS walker + Rust `Canon`).
- **Where captures run**: D1a, D1b, D4 and D5 capture in **Node 24.15 x64** (uo-jsnum G2: the math
  reference). The D2 editor harness runs in Chromium (Playwright) with `Math.sin/cos/tan/atan2/pow/
  hypot/exp/log` replaced by the uo-jsnum wasm exports through `addInitScript` (recorded in the
  capture metadata), one element per page, checkpoints taken after the queued refresh, the idle
  relayout, hyphenation and font loads have settled, and TS-`private` entry points called on an
  unminified bundle.
- **Determinism**: `Math.random` replaced by the testkit xorshift32 seeded per item, `Date` fixed;
  Rust uses an `Env` with the same generator and clock (G8).
- **Key order** (U6): the TS signatures and `sameJson` comparisons are order-sensitive; Rust's are
  not. The harness counts the steps where the order-sensitive and order-insensitive verdicts differ
  **and** the output bytes differ; 0 on the corpus → accepted by name (G23); otherwise an order tag on
  the affected objects.

| Sub-module | Capture points | Corpus | Compared |
|---|---|---|---|
| D1a | `readFullDocument(pkg, {sources: true})`, `readDocFormatting`, `readEmbeddedFonts`, `readStyleSheet`, `inspect` queries, per-frontier facets (props, parts, drawing, paragraph, full) | 2,742 oracle docx, docx-core fixtures, the uo-opc quirk corpus, a **generated attribute-quirk corpus** (numbers as `"1e3"`, `" 12 "`, `"12pt"`, `"0x10"`, `"-0"`, `"NaN"`, empty, missing; integer-like keys; duplicate ids; deep nesting past 64; `basedOn` cycles and 10k chains; non-BMP text) | canonical model stream, exact |
| D1b | `writeDocument` after install with no edit; after every D2 script checkpoint; `serializeBlocks` on generated models; fonts `writeDocxEmbedding` | oracle + scripts + a media quirk pair (same length, bytes differing off the 509-byte samples — U8) | every part's decompressed bytes exact; re-read → model stream equal |
| D2a/D2b | the Chromium harness: public API, synthetic input events, private context entries; at each checkpoint `stringifyState(true)` canonicalized + selection + `saveDocx()` + events | scripts from the lab oracles, the test suites, generated sequences; non-BMP scripts included (G6) | state stream after every step and every undo/redo, saved bytes, events |
| D3 | the C# suite ported to Rust tests; C# API over the oracle corpus | oracle + `dotnet/tests` fixtures + hostile corpus | dirty parts byte-exact to C#, results exact, exceptions by class |
| D4 | `convertDocToDocx` + `DocReader` facets | 11 repo `.doc` (CI); **Word-generated `.doc` from the oracle docx** (`doc-lab/gen-fixtures.ps1`, `SaveAs2` format 0) and the local third-party corpus — generators and hashes committed, files local (G18); CFB/FIB/FKP/sprm mutations | docx parts exact; error class |
| D5 | `toHtml`/`toMarkdown(exportDocFromFullDocument(…))`, `writeOdt`, `readOdt` on **Word-generated (`SaveAs2` 23) and LibreOffice-generated `.odt`** and on `writeOdt` output, `diffDocuments` pairs | oracle + scripts + generated `.odt` | strings and parts exact |

The C# ports (reader, DocBinary, Export) are not parity references (TS is); differences found
between them are reported, not fixed (C# is frozen).

### Memory (measured gate)

| Sub-module | M1 (no leak per op, incl. error paths) | M2 soak (tolerance) | M3 budgets (first record; references) | M5 caches and caps |
|---|---|---|---|---|
| D1a | read, every reader error (limit hit mid-part, corrupt) | 1,000 × (open → read → drop) over 20 corpus docs incl. the largest oracle; 0 B; wasm `byteLength` flat | model bytes vs TS heap delta of `readFullDocument` (node `--expose-gc`), per doc class; peak ≤ 1.5× the XML text read; UTF-16 text cost reported separately | style resolution cache (per document; 100k generated styles) |
| D1b | save untouched, save after edits, writer errors | 1,000 × (open → read → save → reopen → drop); 0 B | allocated ≤ 3× the XML bytes written | none |
| D2a | every `Command` family, undo, redo, jobs, error paths | 1,000 × (open → 100 scripted edits incl. tables, notes, header/footer, tracked changes → 50 undo → 50 redo → save → close); 0 B after `clear_caches`; wasm flat | **per keystroke on a generated 500-page document with ≈ 2k bookmarks, many tables and sections (U19): allocated ≤ 64 KiB**; step cost = bytes not shared with the next state; 200-step history ≤ 2× model bytes | history: 200 steps **and** a byte cap (64 MiB wasm32 / 256 MiB native) counted without double-counting shared chunks; *(revised after the skeptic, U12)* the style/numbering version stores collected with the history and inside its cap (10,000 list toggles); `ClipboardRing` 24 clips + byte cap |
| D2b | per family, with the D2a harness | in the D2a soak | per family where heavy (sort, find all, TOC update on the largest doc) | find: none stored beyond the last query |
| D3 | every API call | 1,000 × (`Open` → `Sanitize(Content)` → `ApplyContent(template)` → `Save`); 0 B | vs C# `GC.GetAllocatedBytesForCurrentThread` (reference only) | parsed DOM per part (dropped on save/close) |
| D4 | convert each fixture, every error | 1,000 × convert the fixtures; 0 B | allocated ≤ k × input, worst case per limit | none |
| D5 | export, ODF read/write, diff | 1,000 × (read → html → markdown → odt → read_odt → diff) | diff work capped | none |

M4: `UoWriteSession` (10,000 create/free and finalizer path; with layout state inside), owned
result buffers, `ClipboardRing`; .NET `DocxDocument` SafeHandle. M6: Miri only if `unsafe` appears
(none planned); LeakSanitizer for the FFI path.

### Security

Untrusted inputs: docx/docm/dotx (browser and server), `.doc`, `.odt`, pasted HTML trees,
clipboard fragments, find patterns, table formulas, field instructions/codes, custom-inline JSON in
`w:tag`, images.

- Limits: `uo_opc::Limits` (depth 1,000 for `docx-pos`, 256 strict for D3), `DocxLimits` (C# fields
  plus `max_nesting` 64, `max_field_depth`, runs/paragraphs per part, numbering levels 9, `basedOn`
  resolved iteratively with a seen set), D4 work budget, paste tree depth and size, find step
  budget, formula parser depth, `fieldCodeXml` matcher budget (U7), diff work cap.
- *(revised after the skeptic, U18)* **Outcome past `max_nesting`**: content deeper than 64 levels
  (tables in cells, textboxes, groups) is read as plain text paragraphs in place (accepted by name),
  the file is not rejected; one wasm test at the limit runs read → write → layout → digest with the
  configured stack size.
- The **sanitizer** (D3) is the security boundary of clickCompliance: parity with C# plus the security
  review; the host's `DocxPackageValidationService` keeps resolving targets with uo-opc D6.
- Exported HTML of an untrusted document: escaping and link schemes as the TS does them; anything
  unsafe listed for the maintainer.
- Fuzz targets: `read_docx` (small limits), `read_part_{styles,numbering,theme,settings,document,notes}`,
  `roundtrip`, `lossless_surgery`, `edit_script` (no panic, positions valid, undo restores the state
  stream exactly, save → reopen succeeds), `paste_tree`, `find_query`, `table_formula`,
  `field_code_xml`, `api_open_sanitize_save`, `api_template_apply`, `field_instruction`,
  `custom_inline_tag`, `doc_convert`, `odraw_records`, `odt_read`, `diff`.

### JS semantics and risks (each becomes a facet or an accepted difference)

1. *(revised after the skeptic, U2)* **UTF-16 text and positions.** Backspace and caret-left move one
   code unit (universal-write.ts:9809–9812, 9964), so the TS model holds lone surrogates after
   editing non-BMP text; the save writes them as U+FFFD (`TextEncoder`). The model stores UTF-16
   (G6), so this is reproduced, not snapped.
2. **`JSON.stringify` as equality, signature and undo**: key order (U6), dropped `undefined` keys
   and symbols, `NaN`→`null`, `-0`→`0`, lost identity (U3, U4) — see the architecture.
3. **Object identity**: `reconcileBlocks` by paragraph identity, the three aliased views of a table
   cell re-aliased by `TOps.relink` after undo, `SourceStore.txbx` (`WeakMap` by textbox),
   `emittedShapes`/`memo` per save, `RichClip.doc`/`WeakRef`, `a.rpr === b.rpr` fast paths,
   `secs.find((s) => s.sectPr === sb.sectPr)`, the image pool, `floatSel` (U3): explicit ids.
4. **Iteration order**: `Map`/`Set` insertion order; integer-like keys of plain objects ascending.
5. **Numbers**: `parseInt`/`Number()`/`parseFloat` (≈ 170 sites in docx-core), `Math.round`
   (≈ 150), trig in `drawing.ts`, `String(n)`/`toFixed` in writers — all through uo-jsnum A/B.
6. **Regex** (≈ 550–740 sites, ≈ 55 dynamic, U7).
7. **Locale and time**: `toLocaleDateString('pt-BR')`, `toLocaleUpperCase('pt-BR')`,
   `Intl.Collator('pt-BR')`, `Math.random` ids, `Date.now()` → `Env`.
8. **Process and instance state** (G7, U17): `wrapIds`, `blockSdtKeys`, `keySeq` never reset;
   `nextBmId` not reset on load; `nextSectionId`, `docToken`; per-save counters; the cross-instance
   `OFFICE_CLIPBOARD`.
9. **Exceptions as control flow** (`try {…} catch {}` with partial results): explicit `Result` paths.
10. **Recursion depth**: iterative or limited (U18).
11. **Sort**: stable on both sides; inconsistent comparators captured.
12. **The TS flat editing representation** (G3) kept, including the cell views (U3).
13. *(revised after the skeptic, U1)* **The layout pass mutates the model** (`syncSections`,
    `syncRunRPr`, field results): the settle step and the `LayoutOracle`.

### Order of work (hybrid mode)

*(revised after the skeptic and the hybrid mode)*

```
milestone 1 (read path):  uo-jsnum B ┐  uo-drawingml (+ resolver, theme) ┐
                                     ├── D1a model+reader (R1–R6, Sonnet, inside the architecture)
                                     │        └── uo-docx-layout (Opus; editor-facing API and LayoutOracle specified in its plan)
                                     │               └── uo-render ── uo-pdf ──► viewer + server PDF  [one maintainer gate]
milestone 2 (editor):     D1b ── D2a (Opus) ── D2b frontiers (Sonnet; layout family after uo-docx-layout) ── D5 ── bindings ──► editor switch [one gate]
separate:                 D3 Editing API (now; ships per G27)      D4 .doc (+ odraw, msospt)
```

The browser editor switches at once (fixed decision). Milestone 1 is internal or a preview; 0.10 is
released at the editor switch (U10; maintainer).

### Models (closed vs open scope)

*(revised after the skeptic)* As the skeptic's "Model verdict per sub-module", adopted as is. In
short: Opus for the architecture (done below), D1b core, D2a, the find matcher and paste boundary,
the D3 DOM/serializer/callbacks and the `odraw` shape; Sonnet for the D1a reader (R1–R6), the D1b
emitters, D2b, the D3 API translation, D4 and D5. The orchestrator moves a part to Opus after
repeated parity rounds on the same issue.

## Architecture (milestone 1)

*(new, after the skeptic and the hybrid mode)* The big shapes for the read path, designed together
with the editing session so that milestone 2 does not reshape what uo-docx-layout already reads (U10).
Everything here is a decision for the milestone-1 gate (list at the end of the record).

### A1. Principles

1. **One document model** for the viewer, the PDF path and the editor. The TS has three overlapping
   shapes (the `FullDocument` blocks, the editor's flat paragraphs + table anchors, and the aliased
   views inside cells, header/footer sets and notes); Rust stores each story **once**, in the editor's
   flat shape (G3), and derives the block order.
2. **A tree with structural sharing, not a graph with interior mutability**: nodes are immutable
   behind `Arc` and changed by copy-on-write (`Arc::make_mut`); a snapshot is a clone of the roots.
   Cross references (textbox chains, notes, comments, bookmarks, header/footer parts, media) are
   typed ids, never pointers. No `Rc<RefCell>`, no `Weak`.
3. **Identity is a value** (U3, G22): what the TS decides by `===` (paragraph, table, drawing object)
   is an explicit id; `Arc::ptr_eq` is only a "content unchanged" fast path (layout caches), never
   identity — copy-on-write changes the pointer where the TS object keeps its identity.
4. **Text is UTF-16** in the model (U2, G6): `Box<[u16]>` per run; positions are code units;
   UTF-8 exists only at the XML boundaries (reader decodes, writer encodes lone surrogates as U+FFFD
   like `TextEncoder`). uo-docx-layout indexes UTF-16 too and passes code units (lone surrogates
   included, as the TS `codePointAt`) to uo-fonts.
5. **The TS-visible state is the parity contract**: every field the TS can observe (including an
   explicit `undefined` key, a stored `NaN`, a `null` after undo) has a representation.

### A2. Storage

```rust
// ── ids (per document; allocated by IdAlloc; Copy, 4 bytes) ───────────────────────────────
pub struct ParaId(u32);  pub struct TableId(u32);  pub struct DrawingId(u32); // textbox/shape/group/image object
pub struct HfPartId(u16); pub struct MediaId(u32); pub struct SourceKey(u32);   // SourceKey = TS `src`, a value
pub struct SectionBreakId(u32);                                                // TS sectionBreak.id (nextSectionId)

pub struct Document {
    pub body: Story,
    pub sections: Arc<[Section]>,            // reader output: sectPr, SectionProps, block range, HfPartId per slot
    pub hf: PVec<HfPart>,                    // HfPartId: path, rid, kind, story
    pub notes: Arc<Notes>,                   // footnotes/endnotes: IndexMap<i32, Story> (TS Map order) + special ids
    pub comments: Arc<[Comment]>,
    pub bookmarks: Arc<Bookmarks>,           // IndexMap<name, BookmarkPos { block, offset, end }> (TS Map order)
    pub formatting: Arc<DocFormatting>,      // resolved styles, numbering, theme, settings, font table, raw part texts
    pub core_props: Option<CoreProps>, pub background: Option<Arc<PageBackground>>,
    pub media: MediaStore,                   // MediaId -> Arc<[u8]> + ext; dedupe by full bytes (G24)
    pub sources: Option<Arc<SourceStore>>,   // immutable after read
    pub ids: IdAlloc,
}

/// One story, in the editor's flat shape (G3): paragraphs + tables anchored "before paragraph N".
/// The body, every table cell, every header/footer part, every note and every textbox is a Story.
pub struct Story {
    pub paras: PVec<Paragraph>,              // persistent chunked vector of Arc<Paragraph>
    pub tables: PVec<TableAnchor>,           // { before_para: u32, table: Arc<Table> }, in TS anchor order
}
pub struct Paragraph { pub id: ParaId, pub runs: Vec<Run>, pub props: Arc<ParaProps>,
                       pub ppr: Option<Arc<PPr>>, pub ppr_edited: bool }
pub struct Run {
    pub text: Utf16,                         // Box<[u16]>
    pub props: Arc<RunProps>,                // incl. `rpr_link`: the TS symbol keys RPR_REF/RPR_EDITED live on the props
                                             // object, so the spread copies them; invisible to equality and the digest,
                                             // dropped by normalisation
    pub rpr: Option<Arc<RPr>>, pub rpr_edited: bool,
    pub ext: Option<Box<RunExt>>,            // rare fields: image, textbox, shape, group (each with a DrawingId), note_ref,
                                             // field, field_code, field_result: Vec<Run>, custom, ptab, sym_font, in_toc,
                                             // form_field, math, bookmark, field_begin, field_end, field_open
}
pub struct Table { pub id: TableId, pub rows: Vec<Row>, pub grid_cols: Vec<i32>, pub borders: Option<TableBorders>,
                   pub tbl_pr: Option<Arc<TblPr>>, pub src: Option<SourceKey> }
pub struct Cell { pub content: Story, pub tc_pr: Option<Arc<TcPr>>, pub width: Option<i32>, pub shading: …,
                  pub grid_span: u32, pub borders: …, pub src: Option<SourceKey>, pub view: CellView }
```

- **Cells** (U3): the TS `paragraphs`/`tables`/`blocks` triple is one `Story`; `CellView` records
  which TS view is current, because the TS keeps `blocks` stale while a cell is edited through
  `paragraphs` and merges them back by `reconcileBlocks` (identity placement). The reader always
  produces `CellView::Synced`; D2a implements the stale/reconcile rule on top (placement by `ParaId`).
  The same for header/footer sets (`headers.default` vs `headerBlocks.default`), notes
  (`footnotes` vs `footnoteBlocks`) and textboxes (`paras` vs `blocks`).
- **Block order** is derived: `Story::blocks()` yields `Block::{Paragraph(&Paragraph), Table(&Table)}`
  by merging the anchors (TS `buildEngineDoc` order: anchors of paragraph N before it, in anchor
  order; anchors ≥ len at the end). `Section` block ranges and `BookmarkPos.block` are indices in
  that order, exactly as the TS reader gives them.
- **Props** (U4, the cleared mask): `RunProps`/`ParaProps` (and `SectPr`) are structs of `Option<T>`
  with the TS field names plus `cleared: FieldMask` (one bit per field: "the TS object has this key
  with the value `undefined`"). `Patch::Clear` sets the bit; one helper `spread_over(base, over)`
  reproduces `{ ...base, ...over }` (an `over` field present → it; cleared bit → `None` and the bit
  kept; else `base`); `Object.assign` is `assign_into`. Equality used by the TS through
  `JSON.stringify` ignores the mask; the canonical digest does not (`'U'` entries).
- **Stored `NaN`/`±∞`** (U4b): numeric fields the reader can fill from `parseFloat`/`Number` of a
  bad attribute are `JsNumber` (`Absent` in the `Option`, `Num(f64)` including NaN/±∞, and `Null`
  for the state after a JSON round trip, which compares as `!== undefined` and is 0 in arithmetic).
  Which fields need it is a declaration of the R1–R6 frontiers, checked by the quirk corpus; the rest
  stay `Option<f64>`/integers.
- **Colours**: `DmlColor { base: ColorBase /* Srgb(u32) | Scheme(slot) | Sys{name,last} | Prst(name) */,
  mods: Vec<ColorMod> }` (uo-drawingml, G12); the reader applies `parse_int` at read time (the TS
  string encoding `"RRGGBB|mods"` is not ported).
- **Sources** (`SourceStore`): `ParaSource { raw: Span, open: Span, at: Option<u32>, ppr: Option<Span>,
  segs: Vec<SegSource> }`, `RunSource`, `TableSource`, `WrapSeg`, `StorySource`, `NotesPartSource`;
  `Span { part: PartSrc(u16), start: u32, end: u32 }` (UTF-8 offsets into the part's
  `uo_opc::xml::Source`, `Arc<str>`). Keyed by `SourceKey` (the TS `src` numbers, values that survive
  undo); the textbox lookup is by `SourceKey` too, which fixes the TS loss of the textbox's
  `w:sdt`/`w:customXml` wrappers after an undo (U4c, accepted by name). The baseline signatures
  (`sig`) are not in the reader output: the session takes them at install (milestone 2), over the
  order-insensitive encoding (G23).
- **Formatting**: `DocFormatting { styles: StyleSheet (IndexMap by styleId, TS order), resolved:
  StylesMap (basedOn + docDefaults, resolved iteratively), numbering, theme: uo_drawingml::Theme,
  settings, font_table, parts: raw texts for the lossless stores }`. In the session the
  styles/numbering stores keep versions as `Arc<str>` collected with the history (U12, G26).
- **Generated data** (`word-styles.ts`, `style-names-es.ts`, `table-styles-builtin.ts`, `blank.ts`
  parts, later `list-library.ts` and galleries): checked-in tables + generator + regeneration diff test.
- **Nesting**: `max_nesting` 64 with the text fallback (U18, G20); the reader, digest and writer walk
  stories iteratively (explicit stack of `(story, cursor)`).

Memory scopes: **per document** — `Document` (the session owns it; the viewer/PDF path owns it
alone); **per history step** — `EditState` holding `Arc`/`PVec` roots (shared chunks); **per
operation** — temporaries; **per layout pass** — only in uo-docx-layout, keyed by ids.

### A3. The session model (milestone 2, fixed now so the types do not move)

```rust
pub struct Session {
    pkg: uo_opc::Package, doc: Document,
    ctx: EditContext,          // Body | Cell { anchor: u32, hops: CellHops } | Note { kind, id }
                               // | HeaderFooter { part: HfPartId, page: u32 } | Textbox { drawing: DrawingId, … }
    selection: Selection,      // anchor/focus: Pos { para: u32, offset: u32 } — UTF-16, in the context's story
    table_sel: Option<TableSel>, float_sel: Option<DrawingId>,
    styles: VersionStore, numbering: VersionStore,     // part texts by version, collected (U12)
    settings: SettingsEdits,   // even/odd, default tab, hyphenation, note settings, background, font embedding, tracking
    counters: SessionCounters, // next_section_id, next_bm_id (reset per document, U17), ref seed, …
    policy: Option<ResolvedPolicy>, author: Box<str>,
    history: History<EditState>, dirty: DirtyState, env: Box<dyn Env>,
}
/// One undo step = the TS `stringifyState` fields, as shared roots (U19: every collection persistent).
pub struct EditState {
    m: Story /* or the context story */, s: Selection, anc: Option<(PVec<TableAnchor>, Arc<Bookmarks>)>,
    sv: VersionId, nv: VersionId, dt: Option<i32>, hy: Option<Arc<Hyphenation>>,
    tb: Option<PVec<TableAnchor>>, ce: Option<CellCtx>, ts: Option<TableSel>,
    hf: Option<Arc<[[Option<Story>; 6]]>>, nt: Option<NoteCtx>, nb: Option<Arc<[(NoteKind, i32, Story)]>>,
    np: Option<Arc<NoteSettings>>, te: Option<TextboxCtx>, fs: Option<u32>,
    hp: Option<(HfKey, Story, Selection)>, hx: Option<Arc<[(HfKey, Story)]>>, eo: Option<bool>,
    bg: Option<Option<Arc<PageBackground>>>, bgd: Option<bool>,
}
```

- **Snapshot**: clone of the roots, O(touched chunks); `PVec` chunks of 64 `Arc<T>` shared between
  steps; step cost for the byte cap = bytes not shared with the next state (pointer comparison at
  push), so shared chunks are not double-counted (U19).
- **Restore** applies `EditState::normalize` once (U4: at restore, not at snapshot): drops the
  cleared masks and `rpr_link`s (symbols), maps stored `NaN`/`±∞` to `Null`, `-0` to `0`, and gives
  fresh `ParaId`/`TableId`/`DrawingId`s (the JSON copies are new objects); `SourceKey`s and media
  ids survive (values / the image pool). O(document) per undo, as in the TS.
- **Identity rule per op** (U3, G22): `story.para_mut(i)` keeps the id (TS in-place mutation);
  `story.replace_para(i, p)` / `insert_para` takes a new id (TS literal or `{ ...p }`); each D2 op
  states which, per TS construction site.
- **The settle step** (U1, G21): `Session::settle()` runs at the end of every `exec`/`undo`/`redo`
  where the TS `refresh()` runs: the layout-independent normalisations `syncSections` (section
  break ids from `next_section_id`, `p.props` replaced, header/footer refs migrated) and the rpr
  inheritance of `syncRunRPr`. Layout-dependent mutations go through the `LayoutOracle` (A4). The TS
  fallback "layout failed → legacy layout + `exitCell()`" is dropped (layout errors are values;
  accepted by name).

### A4. The layout-facing API

What uo-docx-layout reads and calls; enough for its plan to start.

```rust
/// Read-only view of what the layout needs; borrowed from a Document or a Session.
pub struct DocView<'a> { doc: &'a Document, context: Option<ContextView<'a>> /* the edited story, editor only */ }
impl<'a> DocView<'a> {
    pub fn body(&self) -> &'a Story;                   // Story::blocks() for the block order
    pub fn sections(&self) -> &'a [Section];           // block ranges, SectPr, SectionProps, hf slots
    pub fn hf_story(&self, part: HfPartId) -> &'a Story;
    pub fn notes(&self) -> &'a Notes; pub fn comments(&self) -> &'a [Comment];
    pub fn bookmarks(&self) -> &'a Bookmarks;          // name -> block/offset/end (REF, PAGEREF)
    pub fn formatting(&self) -> &'a DocFormatting;     // styles (resolved + raw), numbering, theme, settings, fonts
    pub fn core_props(&self) -> Option<&'a CoreProps>; // CREATEDATE/SAVEDATE/PRINTDATE
    pub fn background(&self) -> Option<&'a PageBackground>;
    pub fn media(&self, id: MediaId) -> Option<&'a [u8]>;
    pub fn revision_authors(&self) -> Vec<&'a str>;    // TS revisionAuthors order
    pub fn formatting_version(&self) -> u64;           // bumps on any style/numbering/settings/section change
}
/// References from layout output back to the model (TS "b12", "b3/r0/c1/b0").
pub struct DocRef { pub story: StoryRef, pub path: BlockPath, pub offset: u32 /* UTF-16 */ }
pub enum StoryRef { Body, HeaderFooter(HfPartId), Note(NoteKind, i32), Textbox(DrawingId), Context }

/// Implemented in the binding by uo-docx-layout; uo-docx never depends on layout.
pub trait LayoutOracle {
    /// Full layout with `onField`: the last value of each dynamic field run (TS refreshFieldCache).
    fn field_values(&mut self, doc: DocView<'_>, scope: FieldScope) -> Result<Vec<(RunRef, Utf16)>, LayoutError>;
    fn pages_of(&mut self, doc: DocView<'_>, at: &[DocRef]) -> Vec<Option<u32>>;   // TOC, PAGEREF, captions, go-to
    fn next_hyphenation(&mut self, doc: DocView<'_>, from: DocRef, skip: &HyphenSkips) -> Option<HyphenCandidate>;
    fn font_usage(&mut self, doc: DocView<'_>) -> Vec<FontUsage>;                    // save with fonts
}
```

- **Incremental relayout** (the TS `tryFastLayout`/`tryFastTable`): the layout caches per
  `ParaId`/`TableId` and checks `Arc::ptr_eq` of the node it laid out (unchanged pointer ⇒ unchanged
  content, free from copy-on-write); `ChangeSet.stories` lists `StoryChange { story, changed:
  Vec<ParaId>, structure: bool }` (insert/delete/split/merge set `structure`), and
  `formatting_version` invalidates everything. The idle full relayout after a fast one (1.5 s) and the
  "one paragraph, same line heights" rule stay layout/binding decisions.
- **Field values** are applied by the session (`setFieldResult`) inside `exec(UpdateFields{..})`,
  never by the layout; DATE/TIME in layout comes from `LayoutOptions.now` (the binding passes
  `Env::now()`).
- **Hyphenation skips** are keyed by `(ParaId, offset)` (TS `hyphenationSkip(para, offset)` by
  paragraph object).
- **Callbacks into the shell during layout** (plugin `InlineRenderer.measure`): a layout-side trait
  `InlineMeasurer` implemented in the binding by a synchronous wasm import (cheap; no re-entry into the
  session); on .NET no renderers exist (fallback text). Specified in the uo-docx-layout plan.
- **Previews** (TOC/header-footer/style gallery thumbnails): the binding lays out a small
  `Document` built by a session query (`Query::PreviewDocument{..}`), no oracle call.

### A5. The reader's output contract

`read_document(pkg, &ReadOptions { sources: bool, limits })` returns a `Document` that is the TS
`readFullDocument(pkg, { sources })` output in the A2 shapes:

- every field the TS sets, with the same value; keys the TS stores as `undefined` carry the cleared
  bit; stored `NaN`/`±∞` as `JsNumber::Num`; numbers through uo-jsnum (`parse_int`, `to_number`,
  `parse_float`, `round`, fdlibm trig in `drawing.ts`);
- text in UTF-16 from the UTF-8 XML (uo-opc already maps bad references to U+FFFD);
- maps and lists in TS order (`IndexMap` where the TS uses `Map`; ascending for integer-like keys of
  plain objects);
- **no session work**: no `markSectionBreaks`, `syncRunRPr`, note-run marking, DATE text or baseline
  (those are the D2a install, in TS order);
- per-read counters for the TS process-global ones (`wrapIds`, `blockSdtKeys` → keys relabelled in the
  digest); `ParaId`/`TableId`/`DrawingId` allocated in document order (not observable; relabelled);
- relationship targets resolved with `Package::resolve_target` only (uo-opc D6/R1, accepted there);
- XML through `xml_part` with the `docx-pos` preset (positions for sources), depth 1,000; nesting
  past 64 as text (G20);
- errors: `DocxError` values; the TS `try {…} catch {}` sites keep their partial results.

### A6. The canonical model digest (parity)

- **TS side** (`uo-testkit/js`, Node 24.15): a generic walker over the TS objects: object keys
  sorted; an own key with value `undefined` emitted as `U`; numbers by f64 bits (NaN canonical,
  `-0` kept); strings as UTF-16 code units; `Uint8Array` by length + SHA-256; `Map` entries in
  iteration order; arrays in order; aliased views (cell `paragraphs`/`tables` vs `blocks`,
  `headers` vs `headerBlocks`, notes, textbox `paras` vs `blocks`) emitted once from the block view
  plus a boolean "views consistent by identity"; process-global ids relabelled by first appearance;
  `SourceStore` raw strings by content hash, positions `at` converted UTF-16 → UTF-8 with
  `utf8Offsets`. A separate, **non-compared** facet records the key insertion order of the props
  objects (input to G23).
- **Rust side**: a `Canon` trait implemented with a `macro_rules!` per type listing the fields under
  their TS names (no proc-macro crate), emitting the same stream; ids are not emitted.
- **Facets** per frontier (`props`, `parts`, `drawing`, `paragraph`, `full`, `sources`), so a
  mismatch points at one frontier and one input; the stream is the uo-testkit `Stream` encoding, the
  capture the `.cap` format of uo-opc.

### A7. The Sonnet D1a reader port (closed scope)

Prerequisites (Opus, part of this architecture, written before the frontiers start): the types of A2
in `model/` (≈ 260 TS types: 195 exported by docx-core outside `doc/odf/export`, plus the ones of
`ooxml/*`), `ids.rs`, `text.rs` (`Utf16`), `js_number.rs`, `FieldMask` + `spread_over`/`assign_into`,
`canon.rs` (+ the TS walker), `ReadCtx` (limits, `IdAlloc`, `MediaStore`, rels through D6, the element
adapter over `uo_opc::xml::Element`), `DocxLimits`, `DocxError`, the regex-site helper templates
(`find_tag`, `attr_value`, `element_span`, literal-value matching), the data-table generator, and the
uo-drawingml `color::read`/`resolve` + `theme::read` API (ported with uo-drawingml's Sonnet frontier).

| Frontier | Rust files | TS source | Lines |
|---|---|---|---|
| R1 | `ooxml/props.rs`, `text_effects.rs` | `ooxml/props.ts`, `text-effects.ts` (read side) | ≈ 1,060 |
| R2 | `ooxml/parts.rs`, `styles.rs`, `table_styles.rs`, `data/*` | `ooxml/parts.ts`, `styles.ts`, `table-styles.ts`, `table-styles-builtin.ts`, `word-styles.ts`, `style-names-es.ts` | ≈ 1,280 |
| R3 | `drawing.rs`, `vml_shape.rs`, `page_background.rs` (read), `watermark.rs` (read) | `drawing.ts`, `vml-shape.ts`, read parts of `page-background.ts`, `watermark.ts` | ≈ 1,010 |
| R4a | `props_map.rs` | `document.ts`: `runPropsFromRPr`, `paraPropsFromPPr`, `editBaseProps`, `revInfo`, `readSectPr`, `readBorderEdge` | ≈ 550 |
| R4b | `inline_objects.rs` | `document.ts`: images, textboxes, shapes, groups, math, form fields, `syncImageFromXml`/`syncShapeFromXml`, `blipFxImageEffects` | ≈ 800 |
| R4c | `paragraph.rs` | `document.ts`: `ReadContext`, `buildReadContext`, `readParagraph`, runs, fields (simple/complex/nested codes), bookmarks, revisions marks, `readDocument` | ≈ 960 |
| R5 | `fulldoc.rs`, `inspect.rs`, `blank.rs`, `fonts.rs` | `fulldoc.ts`, `inspect.ts`, `blank.ts`, `fonts.ts` | ≈ 1,090 |
| R6 | `source.rs` (reader side) | `source.ts`: building `ParaSource`/`SegSource`/`TableSource`/`WrapSeg`/`StorySource` during the read (signatures excluded) | ≈ 250 |

Order: R1, R2, R3 and R4a in parallel; R4b and R4c after R4a; R5 and R6 last (R6 can start with R4c).
Each frontier compiles with clippy clean against the A2 types, runs its facet of the capture
continuously, and **declares in this record** (section "Stage 3 — D1a reader", per frontier):

1. every numeric parse/rounding site and the uo-jsnum function used;
2. every regex site and its matcher (a row of the spec table), with the dynamic ones named;
3. every field that can store `NaN`/`±∞` (→ `JsNumber`) and every key stored as `undefined`
   (→ cleared bit);
4. every `Map`/object iteration order relied on;
5. every recursion and how it was made iterative or limited;
6. every module-level or process-global state and its per-read replacement;
7. every `try {…} catch {}` and the partial result kept;
8. every place two model positions share one TS object (aliasing) and how the A2 storage gives the
   same observable result;
9. every saturating/wrapping/truncating choice and every data-shape deviation from A2 (needs an Opus
   check before it lands).

## Reuse

**Inside the repository**

| Need | Copies today | Placement |
|---|---|---|
| XML, package, rels, CFB, XML writer | docx-core `xml.ts`, `package.ts`, `doc/cfb.ts`, `doc/xmlw.ts`, `odf/zip.ts` (+ sheet/slides copies) | uo-opc (done) |
| OfficeArt records, FOPT, BStore/BLIP | `doc/officeart.ts`, `slides-core/ppt/officeart.ts`, `sheet-core/xls/officeart.ts` | `uo_drawingml::odraw` (G11) |
| msospt → `prst` | `doc/preset-map.ts`, `ppt/preset-map.ts`, `xls/odraw-geom.ts`, C# `PresetMap.cs` | `uo_drawingml::msospt` (uo-drawingml G6) |
| DrawingML colour resolver | `drawingml/color.ts`, `charts/dml-color.ts`, `slides-core/theme.ts`, C# `DmlColorMods.cs`, Write's string path (`drawing.ts:259` → `resolve.ts:397`) and `serialize.ts:shapeColor` | `uo_drawingml::color` (G12, milestone 1) |
| Theme part | `ooxml/parts.ts readTheme`, `slides-core/theme.ts`, `sheet-core/theme.ts` | `uo_drawingml::theme` (G12, milestone 1) |
| Embedded fonts | docx-core `fonts.ts`, slides-core `fonts.ts`, three `deobfuscateFont` | uo-fonts `odttf` (done) + docx part writer here |
| Undo by snapshot | Write JSON, Slides `history.ts`, Sheet snaps | *(revised after the skeptic, U11)* `uo_docx::history` now; a crate when a second app's semantics converge (G5) |
| Collation | `sheet/calc/collation.ts` (used by Write) | `uo-text` (G10) |
| Docx → Markdown/HTML | TS `docx-core/export` (model path, used by the editor), TS `docxToMarkdown` → converter `docs-processing`, C# `Export` (model path) | `uo_docx::export`, model path (G14) |
| Docx reader/model in C# | C# `DocumentReader`, `Model`, `FullDoc`, `Serialize`, `DocBinary`, `Export` | replaced by uo-docx through the facade |

Not shared (checked): Word text effects (w14) vs Slides `a:` effects are different schemas; Sheet's
integer HLS `tint` is a different spec (uo-drawingml); the Word field engine, numbering, styles and
TOC are Word-only.

**Third-party**: only `indexmap` (already allowed), optionally `smallvec`. Everything else is an own
port for parity or size reasons (table in "Crate vs own port"); the evidence against `regress`/`regex`/
`icu_*` is the documented semantic differences, not measurements.

## Remaining Write work (estimate)

*(revised after the skeptic, U20, and the hybrid mode)* Behaviour source lines on the Write 0.10 path
(TS, plus C#-only), counted in this worktree.

| Crate / part | Behaviour source | Lines | State |
|---|---|---|---|
| uo-opc (Write share) | `xml.ts`, `package.ts`, `doc/cfb.ts`, `doc/xmlw.ts`, `odf/zip.ts` (+ fflate subset, C# Opc*) | 730 | **done** (gate 3) |
| uo-fonts | `shared/fonts` minus `ooxml.ts` (1,354) + `docx-layout/typography` font/hyphen (1,367) | 2,720 | **done** (gate 2) |
| uo-jsnum A | V8 numerics (no Write TS lines) | — | **done** (gate 2) |
| uo-drawingml | `shared/drawingml` minus `contour`/`shape-styles` (1,890) + blip effects of `images.ts` (≈ 200) | 2,090 | in progress (stage 3) |
| uo-jsnum B | V8 formatters, `parseFloat` (no Write TS lines) | — | in progress |
| **uo-docx D1a** model + reader | | 6,800 | milestone 1 |
| **uo-docx D1b** lossless writer + fonts `ooxml` | | 4,180 | milestone 2 |
| **uo-docx D2a+D2b** session, undo, ops | docx-core ops 5,150 + editor model files ≈ 5,500 + `universal-write.ts` model ≈ 10,500 + contour/shape styles 170 | ≈ 21,300 | milestone 2 |
| **uo-docx D3** Editing API | C# | 4,750 | separate |
| **uo-docx D4** `.doc` (+ shared odraw/msospt 580) | | 5,670 | separate |
| **uo-docx D5** export, ODF, compare (minus the shell element) | | 3,320 | milestone 2 |
| uo-docx-layout | `docx-layout` minus fonts, PDF, canvas, images, tree | ≈ 12,000 | milestone 1 (Opus) |
| uo-render | `tree.ts` + the display-list codec (new design) | 275 | milestone 1 |
| uo-pdf | `pdf-writer/*` 840 + PDF painter 953 | 1,790 | milestone 1 |
| uo-image | codecs of `images.ts` ≈ 400 + `emf.ts`/`wmf.ts` 781 | ≈ 1,180 | milestone 1 |
| XPS export | `editor/xps.ts` + the XPS painter paths | ≈ 350 | milestone 2 |

- **Behaviour source**: done ≈ 3,450 (5%), in progress ≈ 2,090 (3%), **remaining ≈ 61,600 (92%)**
  of ≈ 67,100 lines. uo-docx ≈ 46,000 (69% of the total); uo-docx-layout ≈ 12,000 (18%).
  **Milestone 1** is ≈ 22,000 lines (D1a, uo-docx-layout, uo-render, uo-pdf, uo-image: 36% of the
  remaining), most of it Opus (layout). By model: ≈ 23,000 of the remaining lines are Opus-only
  (uo-docx-layout, D1b core, D2a, find/paste), ≈ 39,000 Sonnet-portable.
- **Not behaviour source, not in the percentages** (skeptic U20): the regex spec work at the real
  count (U7), the TS canonical walker and the `Canon` impls for ≈ 260 types, the Playwright harness
  with the uo-jsnum math override (U5), the C# differential harness, the generated `.doc`/`.odt`
  corpora (U15), the `LayoutOracle` and the editor-facing layout API (U1, U10), the identity and
  version machinery (U3, U12), the bindings (uo-wasm Write session + codec ≈ 3k Rust and ≈ 2k TS;
  uo-ffi + C# facade ≈ 1.5k Rust and ≈ 3k C#), stages 5–6, BrowserStack, maintainer latency, G19.
- **TS shell switch**: `universal-write.ts` keeps ≈ 12.5–13k lines, of which ≈ 6–8k are touched; the
  canvas painter (1,816) is rewritten to decode the display list; the viewer (2,396) ≈ 0.8k touched;
  the chrome (≈ 14.4k) ≈ 1–2k touched; the compare element re-plumbed to session queries; the legacy
  canvas layout removed or replaced (G19).

**Time, through gate 2, before maintainer latency.**

| Basis | Hours | Measured or assumed |
|---|---|---|
| Floor: the uo-fonts rate (2.7k TS lines through gate 2 in ≈ 4.7 h wall ≈ 560 lines/h) × 61.6k | ≈ 110 | rate **measured** on a closed-scope module; applying it to Write is an assumption |
| Working band without the hybrid mode (skeptic U20: D1b/D2 at 1.5–2× the uo-fonts rate, plus the harness work above) | **150–180** | multiplier **assumed** |
| With the hybrid mode | **≈ 105–145** (≈ 125 midpoint) | see below |

How the hybrid figure is built:
- **Measured** (process metrics of the records): the port itself is a small share of a module's wall
  time — uo-opc ≈ 19% (port 33 min of ≈ 176 through the gate-2 decisions: plan + skeptic 17, stage 4
  86, decisions 40), uo-fonts ≈ 24% (port 67 min of ≈ 280: plan + reuse + skeptic + revision 53,
  stage 4 ≈ 160 with the parity verifier as the long pole); Sonnet ports had 0 parity rounds in both
  Sonnet modules, and their stage-4 defects came from plan gaps.
- **Assumed**: with verification running continuously and overlapping the next frontier's port, no
  per-module plan/skeptic/gate-1b for the Sonnet parts (seven briefs not written) and one gate per
  milestone, the Sonnet-portable share (≈ 63% of the lines, ≈ 95–113 h of the band) loses 25–40% of
  its wall time and the Opus share (≈ 37%, ≈ 55–67 h; layout and D2a keep their rigor) 10–15%.
- **Not reduced**: the harness and corpus work, the Opus design work, maintainer latency, stages 5–6.
- The first Write-specific rate comes from the D1a frontiers R1–R6: their wall times and parity
  rounds go into "Process metrics", and this table is re-based on them.

## Milestone-1 gate — consolidated questions (G1–G27)

*(revised after the skeptic: one list; the skeptic's revisions and G21–G27 merged; final
recommendation per question.)* **When**: **A** = decide before the D1a port starts; **L** = before
the uo-docx-layout plan starts (still inside milestone 1); **M2** = with milestone 2 (D1b/D2/D5); **S**
= with the separate D3/D4 work. Decisions already taken by the maintainer are marked.

| # | Question | Final recommendation | When |
|---|---|---|---|
| G1 | One crate `uo-docx` with modules + features (`session`, `editing-api`, `doc`, `odf`, `export`, `compare`) vs a crate per sub-module | **One crate, features**; sub-crate only for compile time | A |
| G2 | Read path first | **Decided** (hybrid mode, milestone 1). Conditions (U10): the D1a types designed with the D2a model (done in "Architecture (milestone 1)"); the editor-facing layout API in the uo-docx-layout plan before milestone 1 closes; milestone 1 internal or a preview, **0.10 released at the editor switch** — confirm | A (confirm) |
| G3 | Representation: the TS flat shape (paragraphs + tables anchored before paragraph N; edit contexts select the story), for every story incl. table cells, header/footer sets, notes, textboxes, stored once with the `CellView` stale/reconcile rule (A2) vs a block tree | **Flat, stored once** (A2); block tree a stage-5 candidate | A |
| G4 | Undo: (a) literal JSON, (b) structural sharing + explicit normalisation, (c) inverse ops; with the cleared mask, `JsNumber::Null` after undo, normalisation at restore, and the textbox-wrapper loss **fixed by name** (U4) | **(b) with all four** (A2, A3). The types part (mask, `JsNumber`) is needed now | A (types) / M2 (mechanics) |
| G5 | `uo-history` crate vs module | **`uo_docx::history` module**; a crate when Slides/Sheet converge (U11) | M2 |
| G6 | Text: (a) UTF-16 storage in the model, positions native, lone surrogates as in the TS (U2); (b) code-point editing, accepted by name | **(a)** — the TS keyboard creates lone surrogates; (b) would diverge on every non-BMP script; cost 2 B/char | **A** |
| G7 | Process/instance state explicit: per-read counters (`wrapIds`, `blockSdtKeys`), per-save `WriteCtx` (incl. `rawSrc`), per-session counters reset per document (`nextBmId`, `nextSectionId`, `docToken`; TS carry-over accepted by name), clipboard ring in the binding, `RichClip` identity as session id + generation; digests relabel ids | **Yes** (U17) | A (reader counters) / M2 |
| G8 | `Env` per session (clock with local date parts, RNG, locale); captures with seeded `Math.random` and fixed `Date` | **Yes** | A (capture) / M2 (API) |
| G9 | No regex engine: hand matchers per site from a spec table (real count ≈ 550–740), literal-value templates for the ≈ 55 dynamic sites (TS metacharacter/`SyntaxError` behaviour accepted by name), bounded `fieldCodeXml` matcher, differential against JS `RegExp`; D3 regexes against .NET; own find matcher | **Yes** (U7, U13) | A (reader sites) |
| G10 | New shared crate `uo-text` (collation; Unicode tables pinned to Node 24.15) | **Yes** | M2 |
| G11 | OfficeArt into `uo_drawingml::odraw` (feature `legacy`) next to `msospt` | **Yes** (alternative: crate `uo-odraw`) | S |
| G12 | Colour resolver (`color::read`/`resolve`) and theme reader in uo-drawingml, structured `DmlColor` in the model, no `"RRGGBB|mods"` string, Write quirks as a named variant until stage 5 | **Yes** | **A** |
| G13 | D3: own mutable DOM on the strict parser, saved parts byte-equal to C#, Rust-first API with the clickCompliance names in the facade, views as (handle, `NodeId`); host callbacks two-phase (or `[UnmanagedCallersOnly]` with exception containment); `Regex`-taking APIs dropped from the facade; .NET-semantics table | **Yes; two-phase callbacks** (U13) | S |
| G14 | Standalone docx → Markdown/HTML through the model, not the converter path | **Yes**; reference = TS `toMarkdown(exportDocFromFullDocument(readFullDocument(…)))` | M2 (or milestone 1 if the server needs export) |
| G15 | Shell boundary: one `UoWriteSession`; hot-path exports; `exec`/`query` through a schema-generated codec shared with the uo-render display list; `ChangeSet` with `StoryChange`s and the full event table; paste tree with CSSOM longhands, raw `style`, comments; context-entry commands | **Yes** (U16). The codec generator is shared with uo-render, so its choice is needed when uo-render starts | L (codec) / M2 |
| G16 | Models per part | **The skeptic's verdict table** (adopted in "Models") | A |
| G17 | Editor capture: Playwright Chromium over the frozen bundle, uo-jsnum math override, checkpoints after timers settle, private entry points on an unminified bundle; **all other captures in Node 24.15 x64** | **Yes** (U5, U16) | A (Node-only for D1a) / M2 (harness) |
| G18 | Corpora: Word-generated `.doc` and `.odt` from the oracle docx (`doc-lab/gen-fixtures.ps1`), LibreOffice `.odt`, the local third-party `.doc` corpus; generators and hashes committed, files local; the D1a attribute-quirk corpus | **Yes** (U15) | A (D1a quirk corpus) / S, M2 |
| G19 | The TS legacy canvas layout (web/draft/outline views, HF/textbox composition) cannot survive the switch: port the views into uo-docx-layout or drop them | **Decide in the uo-docx-layout plan**; excluded from the estimate | L |
| G20 | `max_nesting` 64; content past it read as plain text in place (not rejected); iterative walks; one wasm test at the limit through read → write → layout → digest | **Yes** (U18) | **A** |
| G21 | Layout-pass mutations: `Session::settle()` for `syncSections`/`syncRunRPr`; `LayoutOracle` (field values, pages, hyphenation, font usage) implemented by uo-docx-layout in the binding; the layout-dependent D2b family after uo-docx-layout; the "layout failed → legacy + `exitCell`" fallback dropped by name | **Yes** (A3, A4). The trait shape is needed by the layout plan | L |
| G22 | Explicit identity ids (`ParaId`, `TableId`, `DrawingId`) with a per-op "in place vs new object" rule; `Arc::ptr_eq` only as a content-unchanged fast path | **Yes** (A1, A3) | **A** |
| G23 | Pristine signatures order-insensitive; accepted by name if the harness finds no byte difference, else an order tag | **Yes** (U6) | M2 |
| G24 | Media dedupe by full byte equality (writer and `.doc` converter) | **Yes** (U8) | M2 / S |
| G25 | Two-phase commands for codec/clipboard/async work (`Outcome::NeedsJobs` + `complete`); shell bytes fed to both sides | **Yes** (U9) | M2 |
| G26 | Style/numbering version stores collected with the history, inside its byte cap | **Yes** (U12) | M2 |
| G27 | D3 ships as a hybrid NuGet (Rust Editing API + C# reader/layout/PDF) before the Rust PDF path, or waits for it | **Maintainer.** Planner's view: ship the hybrid with the C# reader classes made internal, and have the host validator and the Rust API resolve targets with the same D6 rule (already required), so "the part checked is the part opened" holds within the Rust side; the two parsers only meet in the PDF path, which reads the sanitized bytes | S |

**Needed before the D1a port starts (A):** G1, G2 (confirm the release condition), G3, G4 (types:
cleared mask, `JsNumber`), G6, G7 (reader counters), G8 (capture determinism), G9 (reader regex
sites), G12, G16, G17 (Node-only captures), G18 (attribute-quirk corpus), G20, G22.
**Before the uo-docx-layout plan (L):** G15 (codec), G19, G21.
Everything else waits for its sub-module.

## Analysis skeptic (verified in the code)

Stage 2, Opus, 2026-11-03. Every claim below was checked in the frozen TS (`write/packages/**`,
`slides`/`sheet` where named), the C# (`dotnet/src/UniversalOffice.Docx/**`) and the clickCompliance
host; regex sites were counted with the TypeScript parser (regular-expression literal tokens and
`new RegExp`), not by grep. Line numbers are of the `rust-core` worktree. Claims of the plan that held
are not repeated; the counts that held are listed in U20.

| # | Finding (evidence) | Blocking | Proposed decision |
|---|---|---|---|
| U1 | **The layout pass mutates the model, so the session is not layout-free.** `layout()` (universal-write.ts:12448–12465) runs `syncSections` (11004–11019: new `sectionBreak.id` from `nextSectionId`, `p.props` replaced, header/footer refs migrated) and `syncRunRPr` (16068–16081); `layoutEngine` (16144–16166) runs `syncRunRPr` and, on a layout exception, falls back to the legacy layout and calls `exitCell()` (state change on layout failure); `refreshFieldCache` (6457–6466) runs a **full `layoutDocument` with `onField`** and writes the values into runs (`setFieldResult`, 6471–6500) — 12 call sites (update fields, TOC, cross-references, captions); a fast layout schedules a full refresh 1.5 s later (16270–16273, 16393); hyphenation relayouts (17337–17353). The plan says uo-docx does not depend on layout and gives D2b only D2a and uo-text as dependencies; the D2 capture (state after each step) includes these mutations. | **yes** | New **G21**: (a) the layout-independent normalisations (`syncSections`, the rpr inheritance of `syncRunRPr`) become an explicit `Session` step run at the end of every `exec`/`undo`/`redo` (where the TS `refresh()` runs), each one named in the D2a brief; (b) `trait LayoutOracle` in uo-docx (field values, page of a position, preview pages, hyphenation points) implemented in the binding by uo-docx-layout; (c) the D2b family references/TOC/fields/captions/galleries/hyphenation starts after uo-docx-layout gate 2; (d) the layout-failure fallback (`exitCell`) is dropped, accepted by name (Rust layout errors are values). |
| U2 | **Lone surrogates come from the keyboard.** Backspace deletes one code unit (`deleteRange(offset - 1, offset)`, universal-write.ts:9809–9812) and caret-left moves one unit (9964): after an emoji (or any non-BMP character) the TS model holds a lone high surrogate, which the save writes through `TextEncoder` as U+FFFD. G6 and risk 1 assume lone surrogates "cannot exist" and that offsets snap to the pair start: every script touching non-BMP text diverges in offsets from the first Backspace on. | **yes** | G6 revised (maintainer): (a) **faithful** — run text in the model stored as UTF-16 code units (`Box<[u16]>`), positions native (no per-op conversion; uo-docx-layout indexes UTF-16 too), UTF-8 only at the XML boundaries with the `TextEncoder` rule (lone → U+FFFD); cost 2 B/char (Latin 2 vs 1, CJK 2 vs 3); or (b) fix — delete/move by code point (Word's behaviour), accepted by name, non-BMP scripts excluded from D2 equality. Recommend (a). |
| U3 | **Object identity is load-bearing beyond the plan's list.** `reconcileBlocks` (engine-doc.ts:229–261) places paragraphs by identity (`p === flat[i]`, `Set` of paragraph objects); `TableCell` keeps three aliased views of one content — `paragraphs`, `tables`, `blocks` (fulldoc.ts:37–50) — re-aliased after every undo by `TOps.relink` (table-ops.ts:1166–1181, universal-write.ts:9614); `SourceStore.txbx` is a `WeakMap` keyed by textbox objects (source.ts:181) read at save (serialize.ts:220); per-save `memo`/`emittedShapes`; `RichClip.doc` (document identity) and `src: WeakRef` (718–730). `Arc::ptr_eq` cannot stand in: copy-on-write changes the pointer on an in-place mutation, where the TS object keeps its identity. | **yes** | New **G22**: explicit identity ids (`ParaId`, `TableId`, `TextboxId`: per-session `u32`) in the D1a types; the D2 briefs carry, per TS construction site (`{ ...p }`, literals, `splice`), whether the op mutates in place (keeps the id) or builds a new object (new id); undo normalisation assigns fresh ids (= the JSON copies); a cell stores its blocks once with the paragraph view as indices, plus the TS "stale until reconcile" rule. Designed with D2a before D1a stage 3 (U10). |
| U4 | **The JSON round trip has more observable effects than G4 lists, one of them data loss.** (a) `Object.assign(props, patch)` stores explicit `undefined` keys (model-ops.ts:366; `CLEARED_RUN`, universal-write.ts:890–896); they override when stored props are spread after another object (paste: `{ ...DEFAULT_RUN_PROPS, ...base, ...r.props }`, 5536) and vanish after an undo — `Option<T>` storage cannot give both behaviours; (b) a `NaN` stored by a reader becomes `null` after undo, and `null` passes `!== undefined` and is 0 in arithmetic, unlike `NaN`; (c) after an undo the textbox object is a copy, the `txbx` lookup misses and the textbox's block `w:sdt`/`w:customXml` wrappers are dropped at its next save (serialize.ts:219–222); (d) `imgPool` keeps every image ever snapshotted (9401–9402, never shrinks). | **yes** | G4 (b) stays, with: `RunProps`/`ParaProps` carry a `cleared: FieldMask` (explicit `undefined`) set by `Patch::Clear`, honoured by one `spread_over` helper, dropped by normalisation; the D1a quirk capture lists every field that stores NaN/±∞, each one either a `Null` state or accepted by name; (c) **fixed** (wrappers survive undo), accepted by name, the harness flags it; normalisation runs at restore, not at snapshot (the snapshot stays O(touched)). |
| U5 | **The D2 harness runs in Chromium, which uo-jsnum G2 (approved, uo-jsnum.md:570) excludes as a reference for any output that goes through math.** Model paths call `Math.sin/cos/tan/atan2` (drawing.ts ×10 — the D1a reader —, picture-ops.ts ×8, universal-write.ts ≈ 47 incl. `hypot`, part of them in painting) and `Math.pow` (table-formula.ts ×3). | **yes** (G17 wording) | G17: the harness page replaces `Math.sin/cos/tan/atan2/pow/hypot/exp/log` with the uo-jsnum wasm exports (proven equal to Node 24.15) by `addInitScript`, recorded in the capture metadata; the D1a, D1b, D4 and D5 captures run in Node 24.15 x64 as G2 requires. |
| U6 | **Pristine signatures depend on key order.** `runSig`/`propsSig`/`tableSig` hash `JSON.stringify` of the run, the paragraph props and the whole table (source.ts:141–149, 329) and decide raw vs re-serialized output (`pristine`, 294); `lossless.ts` compares by `sameJson` too (239–292). The plan's key-order list names only `sameJson`/`sameRPr` of model-ops, `bgKey` and the note settings. | no | Rust signatures over an order-insensitive canonical encoding; the harness counts the steps where the TS order-sensitive signature disagrees with the order-insensitive one **and** the saved bytes differ; accepted by name if that count is 0 on the corpus, else an order tag on the affected objects. |
| U7 | **G9 under-counts the regex sites, and ≈ 55 patterns are built at run time from document data.** Parser count: docx-core 350 literals + 34 `new RegExp`; editor model files 156 + 13; universal-write.ts 181 + 7 (part stays in the shell) → ≈ 550–740 sites, not ≈ 350; 14 with the `u` flag. Dynamic patterns interpolate unescaped values (`Id="${prev.rid}"`, page-background.ts:189; `w:abstractNumId="${id}"`, numbering-store.ts:149; `Id="${rid}"`, universal-write.ts:8521): metacharacters change the match or throw `SyntaxError`. `fieldCodeXml` builds `^lit([\s\S]*?)lit…$` from the field code (serialize.ts:627–628): k lazy groups, O(n^k) backtracking on untrusted input. | no | G9 revised: shared helper templates for the dynamic sites (element by tag/attribute value, value matched as a literal — TS metacharacter/`SyntaxError` behaviour accepted by name); `fieldCodeXml` as a bounded lazy-group matcher with a work budget; the spec table and the estimate use the real count. |
| U8 | **Media are deduplicated by sampled bytes.** `mediaRelId` takes an existing part whose length, every 509th byte and last byte match (serialize.ts:170–175); the `.doc` converter keys media by `ext:length:FNV` of ≤ 4,096 sampled bytes (doc/docx-writer.ts:824, 1254–1259). Two different images of the same length that agree on the samples become one part (the wrong picture) — likely with the uncompressed DIBs of `.doc`. | no | New **G24**: full byte equality in Rust, accepted by name (TS false positives only); a quirk pair (same length, differing off-sample) in the D1b and D4 corpora. |
| U9 | **Some commands need browser codecs and are async.** `compressImages` resamples with `OffscreenCanvas` and re-encodes with `convertToBlob` (JPEG 0.85, universal-write.ts:15669–15697); `changeImage`, `changeImageFromClipboard`, `setShapePictureFill`, `insertImage` and `setImageAdjust` are async; `renderClipPng` lays out and paints the clip for the clipboard (5604–5621); `paste()` reads the system clipboard (4991–5009). The plan's `exec` is synchronous with no protocol for these. | no | New **G25**: two-phase commands (Rust returns the decode/encode jobs, the shell runs them, Rust applies the bytes); parity feeds the shell's bytes to both sides, and re-encoded bytes are not a parity output. |
| U10 | **"Read-only first" freezes two APIs the editor reshapes.** The representation decisions of U2–U4 (UTF-16 storage, identity ids, cleared masks, cell views, rpr provenance) live in the D1a types that uo-docx-layout reads. The layout API must also serve the editor: incremental relayout (`tryFastLayout`/`tryFastTable`/`installEngineResult`, 16235–16552), field values (U1), gallery and TOC previews (`paintTocTemplate` 7086, `paintHeaderFooterTemplate` 18484, `paintStyleThumb` 20169), hyphenation, and the plugin `InlineRenderer.measure` callback (docx-layout inline-renderer.ts:35). | no | G2 yes, on conditions: the D1a type brief and the D2a session model are designed together at gate 1b (Opus) before D1a stage 3; the uo-docx-layout plan specifies the editor-facing API before the read-only milestone; the milestone is internal (or a preview) and the 0.10 release stays at the editor switch — maintainer. |
| U11 | **`uo-history` would share less than it seems.** Write snapshots the state **before** a step and undo pushes the **current** state to the other stack (9570, 9586), so changes made without a snapshot (`quietChange`, layout mutations) land in redo; states are partial (`deep`, `parts`); `dirtiedAt`/`discardSnapshot`; never clean after an undo (9561). Slides (`history.ts:44–60`): before/after pairs, `savedPos` (undo returns to clean), limit 100. Sheet: before/after sheet snaps. The common part is a capped deque. | no | G5 revised: `uo_docx::history` (module) with Write's semantics and `PVec` private; a crate when Slides/Sheet port and their semantics converge (crate rule: no second user yet). |
| U12 | **Version stores grow without bound.** `DocNumbering` and `DocStyles` keep every XML version forever ("as versões ficam todas", numbering-store.ts:50, 140–144; styles.ts:85–89); history steps hold only the indices (`sv`, `nv`). | no | A monotonic version counter → `Arc<str>` map, entries dropped when no live step or the current state refers to them; inside the history byte cap; M5 test with 10,000 list toggles. |
| U13 | **D3 calls back into host code, and the C# has its own semantics table.** `DocxSanitizeOptions.IsCustomInlineValid: Func<string, string, bool>` (DocxSanitizer.cs:52) is set by clickCompliance in both sanitizations (`DocxEditingOptions.cs`); `DocxCustomInlines.UnwrapInvalid(doc, Func)` (179); `DocxImporter.ImportBody(Func<XElement, XElement>)` (61); `DocxText.Replace(doc, Regex)` and `ParagraphText.Find(Regex)` take a .NET `Regex` (DocxText.cs:53, ParagraphText.cs:107). .NET semantics a Sonnet translator would otherwise decide: `OrdinalIgnoreCase`, `int.TryParse` number styles, enumeration order of the `HashSet<XNamespace>` that orders the added `xmlns` (DocxDocument.cs:542–575), the `XmlWriter` declaration (`encoding="utf-8"`), .NET regex sites (Colors.cs:9, DocxPictures.cs:168, DocxDocument.cs:177), `System.Text.Json` in `CustomInlineTag`. G9's "differential against JS `RegExp`" does not apply to D3. | no | G13 revised: the validator as a two-phase API (list `(type, json)` → host verdicts → apply) or an `[UnmanagedCallersOnly]` callback with exception containment — maintainer; the `Regex`-taking APIs dropped (unused by clickCompliance) or two-phase in the facade; the D3 brief carries a .NET-semantics table and D3 regexes are differential against .NET 10. |
| U14 | **Shipping D3 first makes a hybrid package.** The server PDF path is `UniversalOfficeWordToPdfConversionService` → C# reader, `DocxLayout`, `DocxPdf`. Group (i) before group (iii) ships the Rust Editing API next to the C# reader/layout in one NuGet: two parsers of the same docx in one process, and "the library opens exactly the part the sanitizer checked" then spans both. | no | New **G27**: ship the hybrid (C# reader classes internal until uo-pdf) or hold D3 for group (iii) — maintainer. |
| U15 | **The corpus gaps can be filled with the repo's own tools.** `write/tools/doc-lab/gen-fixtures.ps1` already drives Word (COM, `SaveAs2` format 0 → `.doc`, 16 → docx); run over the 2,742 oracle docx it gives a Word-written `.doc` corpus; `SaveAs2` format 23 gives `.odt` from Word, and LibreOffice headless a second producer. Today `readOdt` (odf/index.ts:88, 807 lines) is covered only by `writeOdt` output. | no | G18 extended: generated `.doc` and `.odt` corpora (generator and hashes committed, files regenerated locally); targeted mutations for what Word does not write (fast-save piece tables, other producers). |
| U16 | **Boundary details the D2a brief must carry.** Events: ≈ 38 `uw-*` types; model-derived beyond the six of G15: `uw-revisions-changed`, `-comments-changed`, `-bookmarks-change`, `-styles-change`, `-tbmode`, `-dirty-change`, `-caption-settings`, `-track-changes`, `-sort-error`, `-pasted`, `-custom-inline-inserted`, `-blocked`, `-theme-change`; the cancelable `uw-before-input` precedes the snapshot of every keystroke (9737–9743). Paste: `paste-html.ts` reads the inline CSSOM (`el.style.fontWeight`…, shorthand-expanded longhands, colours as `rgb()`), the raw `style` attribute (mso-list), comment nodes (171, 227) and `:scope` selectors (universal-write.ts:20549) — not a computed style. Cell, note and textbox editing are entered through private methods (`enterCell` 18738, `enterNote` 18798, `enterTextbox` 2700), not the public API. | no | G15/G17: the event table in the D2a brief; the paste tree carries CSSOM longhands + raw `style` + comments (Chromium's CSSOM is the reference); `Command`s for the context entries; the harness calls TS-`private` methods (reachable at run time) on an unminified bundle. |
| U17 | **More instance and module state.** `nextBmId` (6105, 6167–6171) is not reset on load (`resetSections`, 10955–10963), so bookmark ids depend on the documents opened before in the same element; `nextSectionId`; `docToken`; `picture-xml.ts:353` module `rawSrc` (set/reset 475/551, 955/988). | no | G7: per-session counters (reset per document, accepted by name for the TS carry-over); digests relabel them; one element per page in the harness. |
| U18 | **G20 leaves the outcome open.** The TS reads deeper nesting; with the limit, the viewer either rejects the document or drops content. Each level costs several Rust frames (table → row → cell → blocks → paragraph → run → textbox) in reader, writer, layout, digest, export and compare. | no | G20: state the outcome (recommend: content past depth 64 read as text, accepted by name, rather than rejecting the file) and one wasm test at the limit through read → write → layout → digest with the configured stack size. |
| U19 | **The 64 KiB/keystroke budget holds only if every `EditState` collection is persistent.** `bookmark_paras: Vec<(Box<str>, u32)>` clones every name per snapshot (a 500-page document with a TOC has ≈ 1–2k `_Toc` bookmarks, ≈ 50 KB); `table_anchors` is O(tables); a flat `PVec` chunk list costs O(n/64) pointers per snapshot (≈ 2 KB at 15k paragraphs), not size-independent. A byte cap through `HeapSize` double-counts shared chunks. | no | Anchors and bookmarks behind `Arc`/`PVec`; step cost = bytes not shared with the next state (pointer comparison when the next step is pushed); the budget document generated with many bookmarks, tables and sections. |
| U20 | **Counts and the estimate.** Verified: docx-core 24,653 lines / 72 files; universal-write.ts 23,473 (≈ 1,143 methods, 141 `snapshot()` calls); editor model files 6,000; D1a 6,798; D1b 3,836 + 345; ops 5,147; C# `Editing` 4,699 / 26 files; 2,742 oracle docx; 11 `.doc`; 0 `.odt`; 195 exported types in docx-core (outside doc/odf/export) + 66 in universal-write.ts. Off: `compare` 1,756 includes the 702-line `<universal-write-diff>` element (shell; its `loadDocuments` takes TS `FullDocument`s, so it needs a document query after the switch): D5 ≈ 3,320. Not in the ≈ 110 h: the regex doubling (U7), the TS canonical walker and `to_ts_canonical` for ≈ 260 types, the Playwright harness and math override (U5), the C# differential harness, the generated corpora (U15), the `LayoutOracle` and the editor-facing layout API (U1, U10), the identity/version machinery (U3, U12), seven gate-1b briefs, stages 5–6, BrowserStack, maintainer latency, G19. The 560 lines/h comes from a closed-scope module. | no | Present ≈ 110 h as a floor and 150–180 h through gate 2 as the working band (D1b/D2 at 1.5–2× the uo-fonts rate) until the D1a process metrics give a Write-specific rate. |

### Model verdict per sub-module (skeptic)

The comparison in uo-fonts.md says Sonnet ports are faithful and that the risk is a decision the plan
left open. So the question per part is whether the gate-1b brief can close every decision.

| Part | Plan | Verdict |
|---|---|---|
| D1a types, colour resolver/theme API | Opus | **Opus**, and designed together with the D2a model (U2–U4, U10) |
| D1a reader translation | Sonnet | **Sonnet**, once the types, the quirk corpus and the Node-only capture (U5) exist |
| D1b | Opus (all) | **Split**: Opus for `source.ts`, `lossless.ts`, signatures (U6), `WriteCtx`, dynamic regexes (U7), fonts `ooxml.ts`; **Sonnet** for the element emitters (`serialize.ts` string building, `table-xml`, `settings-xml`, `hf-ops`, `page-background`, `watermark`) inside the Opus-defined `WriteCtx` and helpers |
| D2a | Opus | **Opus** (U1, U3, U4, U9, U11, U16 are all here) |
| D2b families | Sonnet | **Sonnet** only after D2a fixes the `Command` skeleton (one owner of the enum and `Session`, one module of `impl Session` per frontier), the per-op identity rule (U3), the two-phase protocol (U9) and the event table (U16); references/TOC/fields/captions/galleries/hyphenation wait for the `LayoutOracle` (U1). Find matcher and paste boundary: **Opus** |
| D3 DOM, strict reading, serializer | Opus | **Opus**, plus the callback/two-phase design (U13) |
| D3 API translation | Sonnet | **Sonnet** with the .NET-semantics table (U13); sanitizer reviewed by security (Opus) |
| D4 | Sonnet | **Sonnet**; the `odraw` API shape across the three copies (Word: PlcSpa/`foDelay`; Slides: ClientAnchor; Excel: OBJ order) is a short Opus brief |
| D5 | Sonnet | **Sonnet**; the compare element stays in the shell |

### Revisions to "Questions for the maintainer (gate 1)"

| # | Revision |
|---|---|
| G2 | Yes, with the conditions of U10: D1a types and the D2a model designed together at gate 1b; the editor-facing layout API specified in the uo-docx-layout plan before the read-only milestone; the milestone internal or a preview, 0.10 at the editor switch. |
| G3 | Faithful also for table cells: one storage with the `paragraphs`/`tables`/`blocks` views and the `reconcileBlocks` rule (U3). |
| G4 | (b), with the cleared-field mask, the NaN list, normalisation at restore, and the textbox-wrapper loss fixed by name (U4). |
| G5 | `uo_docx::history` as a module now; a crate when Slides/Sheet converge (U11). |
| G6 | Maintainer: UTF-16 storage in the model (recommended) or code-point editing accepted by name (U2). |
| G7 | Adds `nextBmId`, `nextSectionId`, `docToken`, `rawSrc`, and `RichClip`'s document identity and `WeakRef` (session id + generation) (U3, U17). |
| G9 | Real count ≈ 550–740 sites; dynamic patterns as literal-value templates; bounded `fieldCodeXml` matcher; D3 regexes against .NET (U7, U13). |
| G13 | Plus the validator callback design and the `Regex`-taking APIs (U13). |
| G15 | Plus the full event table, the CSSOM paste tree and the context-entry commands (U16). |
| G16 | As the verdict table above (D1b split; D2b gated on D2a's skeleton and on the `LayoutOracle`). |
| G17 | Plus the uo-jsnum math override in the harness page, Node-only captures elsewhere, checkpoints after timers settle (queued refresh, idle relayout, hyphenation, fonts), private entry points allowed (U1, U5, U16). |
| G18 | Plus Word-generated `.doc`/`.odt` corpora and a LibreOffice `.odt` producer (U15). |
| G20 | Plus the outcome at depth 65 and the wasm stack test (U18). |
| **G21** | Layout-pass mutations move into the session; `LayoutOracle` trait; the layout-dependent D2b family after uo-docx-layout gate 2 (U1). **Yes** |
| **G22** | Explicit identity ids with a per-op "new object vs in place" rule; `Arc::ptr_eq` is not identity (U3). **Yes** |
| **G23** | Pristine signatures order-insensitive, accepted by name if the harness finds no byte difference (U6). **Yes** |
| **G24** | Media dedupe by full byte equality (U8). **Yes** |
| **G25** | Two-phase commands for codec/async work; shell bytes fed to both sides (U9). **Yes** |
| **G26** | Version stores collected with the history and inside its byte cap (U12). **Yes** |
| **G27** | D3 ships as a hybrid NuGet (Rust Editing + C# reader/layout/PDF) or waits for group (iii) (U14). **Maintainer** |

## Verification (gate 2 — per sub-module)

Pending.

## Evolution

Pending.

## Final review and benchmarks (gate 3 — per group)

Pending.

## Process metrics

| Stage | Agent (model) | Time | Tool calls |
|---|---|---|---|
| 1 | planner + reuse, umbrella plan (Opus) | (orchestrator) | ≈ 60 |
| 1 (revision) | planner: U1–U20 written in, "Architecture (milestone 1)", consolidated milestone-1 gate list (Opus) | (orchestrator) | ≈ 20 |
| M1 D1a foundation | A2 model types, A4 view and `LayoutOracle`, `ReadCtx`, A6 digest (Rust + TS walker, self-test), G9 matcher templates, data generator, G12 colour/theme API with TS differentials, M1 tests, R1–R6 brief (Opus) | one session, ≈ 3 h | ≈ 130 |
| R4a props mapping (`read/props_map.rs`) | Sonnet | one session, ≈ 30 min (plus short waits on other frontiers' transient build breakage) | ≈ 85 |
| R1 props + text effects (`read/props.rs`, `read/text_effects.rs`, props parity facet, quirk corpus generator) | Sonnet | one session, ≈ 20 min by file timestamps (plus two short waits on other frontiers' transient build breakage); no verifier round yet | ≈ 85 |
| R2 formatting parts + styles + table styles (`read/parts.rs`, `read/styles.rs`, `read/table_styles.rs`, `read/style_names_es.rs`; facets `parts`, `styles`, `table-styles`; synthetic parts generator) | Sonnet | one session; time not measured by the agent; no verifier round yet (0 mismatches on the first full replay of every facet after two small fixes) | ≈ 115 |
| R3 drawing + VML + page background + watermark read (`read/drawing.rs`, `read/vml_shape.rs`, `read/page_background.rs`, `read/watermark.rs`; facet `drawing`, `js/capture-drawing.mjs`, regex rows `r3`, unit, M1 and no-panic tests; declarations in `uo-docx-d1a/R3.md`) | Sonnet | one session, ≈ 45 min by file timestamps (plus short waits on other frontiers' transient build breakage); 0 parity rounds, rework only on the capture corpus | ≈ 105 |
| R4b inline objects (`read/inline_objects.rs`, `read/picture_format.rs`; facet `drawing-runs` with `js/capture-drawing-runs.mjs`, generated corpus `js/quirk-objects.mjs`, `ObjectHost` for R4c's `ReadContext`, regex rows `r4b`, unit cases from the TS, M1 and no-panic tests; declarations in `uo-docx-d1a/R4b.md`) | Sonnet | one session (time not measured by the agent; plus short waits on other frontiers' transient build breakage); 0 verifier rounds (29,877 comparisons equal on the first complete replay after one bug the corpus found and one named difference), rework only on the corpus and the capture normalisation | ≈ 170 |
| R4c paragraphs, runs, fields and the custom-inline `JSON.parse` (`read/paragraph.rs` = `ReadContext`/`readParagraph`, `read/json_parse.rs`; facets `paragraph` (+ sources variants) and `custom-tag` with `js/capture-paragraph.mjs`, `js/capture-custom-tag.mjs`, generated corpus `js/quirk-paragraph.mjs`, regex rows `r4c`, unit, M1 and no-panic tests; declarations in `uo-docx-d1a/R4c.md`) | Sonnet | one session (time not measured by the agent); 0 verifier rounds (22,000+ facets equal after the corpus and the capture normalisation were corrected; one port bug found by the first replay: key marks of `ins`/`del`/`commentIds`), rework on the no-panic findings (comment-id memory, stack cost of nested stories) | ≈ 140 |
| R6 source store build (`read/sources.rs`, `SourcePart` no-copy change; facets `sources-para`, `sources-blocks`, `sources` (replay waits for R5), `js/capture-sources*.mjs`, synthetic package generator `js/quirk-sources.mjs`, regex rows `r6`, unit, M1 and no-panic tests; declarations in `uo-docx-d1a/R6.md`) | Sonnet | one session (time not measured by the agent; plus short waits on other frontiers' transient build breakage); 0 parity rounds (the interim facets matched on the first full replay), rework only on my own test expectations | ≈ 100 |
| R5 whole-document read (`read/fulldoc.rs`, `read/inspect.rs`, `read/blank.rs`, `read/fonts.rs`; `read_document`/`read_embedded_fonts` real; facet `full` with `js/capture-full.mjs` and the generated corpus `js/quirk-full.mjs` (371 packages), unblocks the `sources` and `hyphlangs` replays; regex rows `r5`, unit (34), M1/M2/M3 (with the TS heap reference `js/measure-memory-full.mjs`) and no-panic tests; declarations in `uo-docx-d1a/R5.md`) | Sonnet | one session (time not measured by the agent); 0 verifier rounds (the facet over 2,753 documents equal on the first full replay; the five differing quirk inputs were two port bugs, one R4c bug, one data shape and one named difference), rework only on the quirk corpus and my own test expectations | ≈ 140 |
| contour and shape styles (uo-drawingml G3: `drawing/contour.rs`, `drawing/shape_styles.rs`, generated `data/shape_styles.rs` + `tools/gen-shape-styles.mjs`; facets `contour`, `shape-styles` with `js/capture-contour.mjs`, unit, M1/M3 and no-panic tests; decisions C1–C7 in "contour and shape styles") | Sonnet | one session (time not measured by the agent); 0 parity rounds (every facet equal on the first replay: 2,369 contour cases + 776 gallery lines), rework only on my own tests (an ill-posed expectation, clippy lints) and one fix of line endings (the editor tool wrote CRLF) | ≈ 75 |
| D1b font embedding, from uo-fonts G2 (`write/fonts/{docx,ooxml}.rs`: `read_docx_embedding`, `write_docx_embedding`, the app-neutral helpers; regex rows `d1b-fonts` (71 sites × 233 inputs), `js/capture-font-embedding.mjs` with 500 synthetic packages and seeded plans of open fonts, `TargetRule` for the D6 proof, unit, M1, no-panic and linear-time tests; section "D1b — font embedding") | Opus | one session (time not measured); 0 parity rounds (regex rows equal to V8 on the first run; corpus equal on the first replay; the synthetic differences were all D6) | ≈ 80 |
| D1b writer core (architecture; `write/{ctx,sig,lossless,story,parts,rev,matchers,js,roundtrip}.rs`, emitter stubs and frontier files, additive signature mode of `JsonWriter`, the `Write` error; captures `write-roundtrip` (corpus + R6/R5 synthetic, `none`/`all`/`gen`), `lossless` (30,000), regex rows `d1b-core` (14,790); M1, M3, no-panic, linear-time tests; briefs W1–W6; section "D1b — writer (architecture)") | Opus | one session (time not measured; R5 landed during it); 0 parity rounds (round trip, surgery and regex rows equal on their first complete runs; rework: three quadratic matchers and the 20 × save allocation found by my own no-panic and M3 tests, fixed before the record) | ≈ 160 |
| D4 frontier briefs (written with the uo-drawingml `odraw` port, record there) | Opus | one session with the odraw port | ≈ 8 (of the session's ≈ 95, row in uo-drawingml.md) |
| D4 F0-F3 + F5 .doc converter, reader core and part emitters (`src/doc/{bytes,xmlw,mod,open,fib,text,fkp,sprm,fonts,props,stsh,lists,ooxml_props,styles_xml,numbering,settings}.rs`; `js/capture-doc.mjs` with 1,644 generated mutations, 4,700 generated grpprls/style sheets/list tables/DOPs and a worker that survives the TS running out of memory; `tests/parity_doc.rs`, `memory_doc.rs`, `nopanic_doc.rs`; fuzz `doc_convert`; section "Stage 3 — D4") | Sonnet | one session (time not measured by the agent; two waits of 3-8 min on other frontiers' transient build breakage) | ≈ 215 |
| D4 F4 + F6a/F6b verification (records, memory/no-panic/fuzz for the reader and the converter, fuzz target fixed; code written earlier) | Sonnet | one session | ≈ 70 |
| Nested-story stack fix (R4b/R4c frames split; `tests/nested_stack.rs`, the wasm32 probe `examples/nested_stack_wasm.rs` + `js/wasm-stack.mjs`, the native probe; section "Nested-story stack — fixed") | Opus | one session (time not measured; in parallel with R5, `odraw` and the D1b writer, short waits on their transient breakage); 0 parity rounds (every facet equal after the splits), one split reverted on measurement | ≈ 160 |
| R5 follow-ups (Opus check of R5 item 9 — G20 cell fallback accepted with the per-part count fix, D6, `PageFill.image.path` kept out, `__proto__` slot; hyphenation languages in one visit (F2-21) with the equality and depth tests; fuzz target `read_docx` (stable 150 s, libFuzzer 332 s); model-size analysis on an interning prototype and the plan; section "R5 follow-ups") | Opus | one session (time not measured; in parallel with the reader slimming, the D1b writer and the `.doc` port, waits on their transient build breakage); 0 parity rounds (every facet equal after the changes), 0 fuzz findings; rework: a test depth above the XML depth limit, one clippy `type_complexity` | ≈ 95 |
| D2a session core (architecture; `src/session/**`: the step protocol, contexts, undo/redo with the JSON-round-trip normalisation, history caps and byte accounting, version stores, settle step, two-phase protocol, event table, guarded/tracked text ops, clipboard ring, formatting policy, open/install/save over D1b; the `Command` skeleton with 19 D2b family stubs and their hooks; captures `capture-d2a-ops.mjs` (Node) and `capture-d2a-session.mjs` (Chromium harness, built); tests `session_d2a`, `parity_d2a_ops`, `parity_d2a_session`, `memory_d2a`, `nopanic_d2a`; section "D2a — session (architecture)" with the D2b briefs) | Opus | one session continuing an interrupted one (time not measured; in parallel with the layout, `.doc` and docs agents); parity rounds: 1 on the Node capture (textbox views after undo) and 4 on the Chromium capture (tracked-delete caret, `toggleTrackChanges` as an edit, the harness's missing default font, the run key order of U6), all D2a findings; rework from M3: boxed history entries, the `syncSections` fast paths, the bookmark shift log, `doomedMarks` scope | ≈ 230 |
| D2b-F7 drawing objects, text boxes and pictures (`ops/drawing.rs`, `ops/drawing/{loc,pure,rx,textbox}.rs`, `ops/pictures.rs`; pure-file capture `capture-d2b-f7-ops.mjs` (12,200 facets), Chromium harness `capture-d2b-f7-session.mjs` (40 × 60 steps, 54 op codes, fact log of the layout and pixel reads, 29,647 equal, 0 mismatches, 8 accepted by name), regex rows `d2b-f7` (3,990), M1/M2/M3 and no-panic tests; record `uo-docx-d2b/F7.md`; open: F7-D10 run identity of `floatSel`, F7-D11) | Sonnet (continuation of the partial implementation 9df09610; fix round after review) | first version not measured; fix round: capture 41 s, session replay 11–14 s, build + tests ≈ 1 min | ≈ 330 (20 parity recaptures) |

## Milestone-1 gate — approved 2026-11-03

Maintainer, verbatim: "Approve all" — every final recommendation of the milestone-1 questions accepted (G1–G27). Cross-record changes from the uo-render/uo-pdf plans (RQ1–RQ3, RQ13, PQ1, PQ8) apply to this record where listed there.

## Milestone 1 — D1a foundation

*(Opus, 2026-11-03, hybrid mode.)* The prerequisites of A7, so that the Sonnet frontiers R1–R6 port
the reader 1:1 inside fixed shapes. Crate `core/crates/uo-docx` (G1 features: `canon`, `session`,
`editing-api`, `doc`, `odf`, `export`, `compare`; the read path is always built), plus additions to
`uo-drawingml` (G12) and `uo-jsnum` (`json`). Nothing committed by this stage.

### A. What exists

| Piece | Where | Content |
|---|---|---|
| JS value plumbing | `src/js/` | `JsNumber` (`Num(f64)` \| `Null`), `Nullable<T>`, `NumKey` (SameValueZero `Map` key), `FieldMask` (cleared = explicit `undefined`), `KeyOrder` (insertion order), `JsRecord<V>` (plain-object dictionary in JS own-key order: integer-like keys first), `JsMap` (= `IndexMap`, TS `Map`), `JsonValue`, the `JsValue` trait (digest + `JSON.stringify`), the `js_object!` macro (`opt`/`req` fields under their TS names, `hidden {}` Rust-only fields, `custom_value:` for hand-written aliases; generates `JsObject` with compile-time sorted keys, `mark`/`mark_undefined`, the digest and the JSON) |
| Model (A2) | `src/model/` | ≈ 165 TS types field by field: `props` (ooxml/props.ts), `effects` (text-effects.ts), `drawing` + `color` (drawing.ts), `picture` (picture-xml.ts read types), `run`, `para` (document.ts), `table`, `section`, `story`, `document` (fulldoc.ts), `formatting` (parts.ts, styles.ts), `background`, `media` (`MediaStore`, dedupe by full bytes, G24), `sources` (`SourceStore` with `SrcText` spans into the parts' text) |
| Identity and text | `src/ids.rs`, `src/text.rs`, `src/pvec.rs` | `ParaId`/`TableId`/`DrawingId`/`HfPartId`/`MediaId`/`SectionBreakId`/`TxbxSrc` + `IdAlloc`; `SourceKey` (a value); `Utf16` (`Box<[u16]>`, lone surrogates kept, G6); `PVec<T>` (chunks of 64–128 `Arc<T>`, start index for O(log n) `get`, copy-on-write `make_mut`, `shared_chunks` for the U19 step cost) |
| Layout-facing API (A4, G21) | `src/view.rs` | `DocView` (body, sections, `hf_part`/`hf_story`, `hf_slots(section, Header \| Footer)` = the K13 slot → part map, notes, comments, bookmarks, formatting, styles, core props, background, `media`/`media_arc`, `formatting_version`, `story(StoryRef)`, `block`/`paragraph(StoryRef, BlockPath)`, `run(RunRef)`, `find_table`/`cell(CellKey)`/`find_textbox` (O(document) walks), `revision_authors` = `revisions.ts`, iterative); `DocRef`, `StoryRef`, `BlockPath` (inline up to two table levels, `Display` = `b3/r0/c1/b0`), `RunRef` + `RunSub` (field result, group item), `CellKey`, `NoteKind`, `HfWhich`; `LayoutOracle { field_values, next_hyphenation }`, `FieldScope`, `HyphenSkips` (`(ParaId, offset)`), `HyphenCandidate`, `LayoutError` + kind |
| Reader context (A5, G7, G20) | `src/read/ctx.rs`, `src/read/plain.rs`, `src/read/mod.rs`, `src/limits.rs`, `src/error.rs` | `ReadCtx` (limits, `IdAlloc`, `MediaStore`, per-read `wrapIds`/`blockSdtKeys`, `enter_nested`/`leave_nested` at `max_nesting` 64, per-part paragraph/run counts, `xml_part` with the docx presets, `rels`, `resolve_target` = uo-opc D6 only, `media_part`, `source_part`); `plain_paragraphs` (the G20 text fallback); the `DOCX`/`DOCX_POS` presets (`CANONICAL_PREFIX` table moved here from the uo-opc tests); `ReadOptions`; the `read_document` and `read_embedded_fonts` signatures (stubs until R5); `EmbeddedFont { data: Arc<[u8]> }`; `DocxLimits`, `DocxError`; one empty module per frontier file (§B), so that parallel frontiers never edit a shared Rust file |
| Canonical digest (A6) | `src/canon.rs` (feature `canon`), `js/canon.mjs`, `js/canon-selftest.mjs`, `tests/canon_selftest.rs` | the item encoding (in `canon.rs`), `CanonWriter` (media, source parts, relabel spaces, key-order facet), `Document::canon_full` / `canon_sources`; the TS walker with the alias rules (`@views`: `synced` \| `phantom` \| `split`), relabelling, `at` UTF-16 → UTF-8 by the part where `raw` sits. **Self-test: the TS walker over a hand-built TS document (aliased views, Maps, explicit `undefined`, NaN, `-0`, a lone surrogate, bytes, colour specs, custom paths, integer-like record keys, source spans, wrap ids) and the Rust `Canon` of the equivalent hand-built model give identical streams: full 726 items, key-order facet 384, sources 196** |
| Regex templates (G9) | `src/read/matchers.rs`, `js/regex-diff.mjs`, `js/regex-sites/templates.mjs`, `tests/regex_templates.rs` | `Cur` (literal, ASCII-`/i` literal, `\s*`, `\s+`, `\d+`, classes, `\b`, `$`) and the templates `is_one_of`, `find_word`, `find_lit_then_boundary`, `keep_ascii_digits`, `all_in`, `replace_char`, `newlines_to_space`, `self_closing_to_open`, `element_text` (dynamic from a constant), `find_attr_literal` (dynamic from data); the per-site template in the module doc. **12 template rows × 47 tricky inputs = 564 results, all equal to V8** |
| Data tables | `tools/gen-data.mjs`, `src/data/` (generated, committed, `#[rustfmt::skip]`), `tests/data_tables.rs` | `word-styles.ts` (blank parts, `WORD_BUILTIN_STYLES`), `style-names-es.ts` (`BUILTIN_STYLE_NAMES_ES` evaluated, JS order), `table-styles-builtin.ts` (`BUILTIN_TABLE_STYLES`); deterministic (two runs, 0 changed); headers carry the sources' SHA-256 (`data_sources_unchanged`); opt-in `data_regenerates_identically` (`UO_TS_PARITY=1`, `--check`) passes |
| JSON (LQ20) | `uo_jsnum::json` | `push_number` (`null` for NaN/±∞, `0` for `-0`, else `String(x)`), `push_string`, `push_string_utf16` (`QuoteJSONString`, lone surrogates as `\udxxx`); uo-docx `JsonWriter` + `JsValue::json` for every model type (insertion order through `KeyOrder`, `undefined` omitted, `Uint8Array` as V8 prints it, `Map`/`Set` → `{}`): the base of uo-docx-layout's `json_key`/`json_eq` |
| Colour + theme (G12) | `uo_drawingml::{dml, theme, CustPath, CustCmd}` | §C |
| Memory (M1) | `tests/memory.rs`, uo-drawingml `tests/memory_dml.rs` | every allocating operation of the foundation (values, `PVec`, model clone, view walks, digest, JSON, `ReadCtx` incl. error paths, `plain_paragraphs`, matchers; colour and theme readers): live bytes back to the start, 0 B |

Sizes: ≈ 7.5k lines of Rust in uo-docx (model ≈ 2.7k), ≈ 0.5k lines of JS tooling, 0.49 MB of
generated data; uo-drawingml +≈ 0.7k lines (colour, theme, custom paths, tests). Checks: `cargo fmt
--check`; `cargo clippy -p uo-docx -p uo-drawingml -p uo-jsnum --all-targets --all-features -- -D
warnings` (and for wasm32); the float-cast script and the grep bans on both crates; `cargo test -p
uo-docx -p uo-drawingml --all-features`; the wasm32 build (`--profile wasm`): all clean.

### Decisions taken beyond the architecture (for the milestone gate; none changes a result)

| # | Decision | Why |
|---|---|---|
| F1 | Every TS `number` of the model is `JsNumber` (`Option<JsNumber>` for `?:`), not a per-field choice | `Option<JsNumber>` is 16 bytes like `Option<f64>`; every NaN/±∞ and the post-undo `null` is representable without a declaration; the frontiers still declare the NaN sites (item 3) |
| F2 | TS string-literal unions are `Str`; a frontier narrows one only when its reader validates the value (item 9, Opus check) | the readers cast attributes with `as`: any string can be stored |
| F3 | `RunProps`'s required booleans are `Option` | `Partial<RunProps>` (resolved styles, patches) is the same type; the reader always sets them |
| F4 | Every model object carries `cleared: FieldMask` + `keys: KeyOrder` (24 B); field declaration order = the reader's fixed assignment order; data-dependent orders (`readRPr`, `readPPr`, `readSpPr` fills…) are recorded with `mark` after **every** assignment | K9/LQ20 need the insertion order; most objects never allocate a `KeyOrder` |
| F5 | TS unions of object literals (`FxFill`, `MathNode`, `PageFill`…) are permissive structs (every variant key optional, `type` a `Str`) | every combination the reader or an edit builds is representable; the digest is the TS object's |
| F6 | All ids are `u32` (`HfPartId` included) | no truncation decision |
| F7 | Notes are keyed by `NumKey`, not `i32` | `parseInt` of a note id can be NaN, a valid TS `Map` key |
| F8 | `Bookmarks` = `starts` (TS `bookmarks` + `bookmarkOffsets`: same keys, same order) + `ends` (its own order) | the TS keeps three maps; two orders are observable |
| F9 | A section's header/footer slots are `JsRecord<HfPartId>` (slot type → part); parts stored once per path (`hfCache`) | the slot type is any string the file wrote; one part serves several slots and sections (K13) |
| F10 | `TextboxView { Synced, Phantom, ParasOnly }`; the phantom empty paragraph of `textboxBlocks` is not stored | the TS `paras` of a textbox without paragraphs is a fresh object outside `blocks`; `ParasOnly` is the comments path (`readBlocks` absent) |
| F11 | Digest specifics: synthetic `@views` key (last in the order facet); the `SourceStore` facet has the store's maps only (`paraRefs`/`tableRefs`/`memo` out); `at` compared in UTF-8 (the walker finds the part where `raw` sits) | A6 left the encoding open; fixed in `canon.rs` and `canon.mjs` |
| F12 | Drawing colours are `DrawingColor(uo_drawingml::dml::WordSpec)` (the structured `srgbOf` output); digest and JSON write the TS spec string back. The picture-xml colour (`{kind, val, lastClr?, mods?}`, parsed numbers) stays its own type `PicColor` | G12 structured colours; the two TS colour shapes are two different values |
| F13 | `CustPath` numbers are `f64` (uo-drawingml type, shared with uo-render); D2a normalisation maps NaN to 0.0 there | after an undo the TS holds `null`, which every use of these numbers (arithmetic) reads as 0 |
| F14 | `SourceStore` raw strings are `SrcText` (a span into the part text the XML reader parsed, or owned when the TS builds the string); the store keeps the parts' text (`Arc<str>`) | A2 spans; the digest and the writer need the text |
| F15 | `PVec` is public (`Story` exposes it); `uo_docx::history` (G5) builds on it | the layout reads stories |
| F16 | `json` always compiled, `canon` behind the feature | the layout's JSON keys run in production; the digest is tooling |
| F17 | Recursion across stories (cell → table → cell, textbox content) may stay recursive, bounded by `enter_nested` (64); walks inside a story are iterative | item 5 is "made iterative **or limited**"; the wasm stack test at the limit (G20) comes with R5 |
| F18 | G20 fallback = every `w:p` below the element, in order, as one run of its text (`w:t`, TAB, LF for `w:br`/`w:cr`, U+2011, U+00AD) with `DEFAULT_RUN_PROPS` | U18 asked to state the outcome |
| F19 | `LayoutOracle::next_hyphenation(view, &DocRef, &HyphenSkips) -> Result<Option<HyphenCandidate>, LayoutError>`, `HyphenCandidate { at }` = the line's `hyph` position (body only, as `nextManualHyphenation`) | the approved shape had no error path; layout errors are values (LQ2) |
| F20 | `RunRef.sub` addresses one nesting level (`FieldResult(i)`, `GroupItem(i)`); deeper is an R4b declaration if it occurs | K1 reach without a path type per run |
| F21 | New `DocxLimits`: `max_paragraphs_per_part` 4 M, `max_runs_per_part` 16 M, `max_numbering_levels` 9, `max_based_on_chain` 10 k (with `max_fields_per_story` 100 k and `max_field_depth` 64 from C#) | proposals for the milestone security review (a limit is an error, not a different result) |
| F22 | `Document.styles` (TS `FullDocument.styles`) is top-level, next to `formatting` | the TS shape (A2 sketched it inside `DocFormatting`) |
| F23 | The data generator imports the TS **sources** of the three self-contained data modules (Node 24 type stripping), not `dist/` | `style-names-es.js` is missing from the built `dist/` of main; the sources are the frozen truth; `TABLE_FIXED`/`TABLE_FAMILY` are code → R2 |
| F24 | Theme: `uo_drawingml::theme::read` gives an app-neutral as-written view (`ThemePart`); Word's `readTheme` rules live in uo-docx (R2) | the same part serves Slides/Sheet with other rules; `readSpPr` is Word's |
| F25 | uo-drawingml depends on uo-opc (the `Element` of `read_color`/`theme::read`) | G12 `color::read(&Element)` |
| F26 | `srgbOf`'s `toUpperCase` uses Rust `to_uppercase` | identical on ASCII (every real colour value); a non-ASCII hex string could differ by Unicode version — listed, not measured |
| F27 | Named difference (G12): the TS splits the spec string on `\|`, `,` and `=` when it resolves; a raw modifier value containing one of them resolves differently in Rust (the structure read from the XML) | accepted by name; R1's quirk corpus counts it |

### B. Brief for the Sonnet reader frontiers R1–R6

**Common to every frontier** (give this section, A2, A5, A7 and the TS files to the agent):

- Worktree `rust-core`, no commit/push/stash, LF, `CARGO_TARGET_DIR=core/target/docx-<rN>`. Edit only
  your files: your `src/read/<module>.rs` (already declared in `src/read/mod.rs`), your tests
  (`tests/parity_<facet>.rs`, `tests/regex_<rN>.rs`, `tests/memory_<rN>.rs`), your scripts
  (`js/capture-<facet>.mjs`, `js/regex-sites/<rN>.mjs`) and your declaration file
  `core/docs/modules/uo-docx-d1a/<RN>.md` (pre-created with the nine sections). Never change a model
  type: a needed change is an item-9 row and a stop for the Opus check.
- Port 1:1 (same algorithm, same order of floating-point operations, same results). TS is the
  behaviour source; C# `DocumentReader.cs`/`FullDoc.cs`/`Ooxml/*` only for types.
- XML: `uo_opc::xml::Element` — `firstChild(el, n)` → `el.first_child(n)`, `childElements(el, n)` →
  `el.children_named(n)`, `childElements(el)` → `el.child_elements()`, `el.attrs['x']` →
  `el.attr("x")`, `el.s/cs/ce/e` → `el.positions()` (UTF-8), `el.raw` → `el.raw()`, `textContent` →
  `text_content()`, `findDeep` → `descend`; `Object.entries(el.attrs)` is JS object order
  (`uo_jsnum::object::js_object_order`). Parts through `ReadCtx::xml_part` (positions when reading
  with sources) or `xml_part_plain`, relationships through `rels` + `resolve_target` (D6 only, no
  `word/${target}` rules), media through `media_part`.
- Numbers through uo-jsnum: `parseInt` → `parse::parse_int` (`parse_int_utf16` over units),
  `Number()` → `parse::to_number`, `parseFloat` → `parse::parse_float`, `Math.*` → `math::*`,
  `x || 0` → `conv::truthy`, `x | 0` → `conv::to_int32`, `String(n)` → `format::to_js_string`. Text:
  `trim` → `text::trim`, `split(/\s+/)` → `text::split_js_space`, `toLowerCase` →
  `text::to_lowercase`, UTF-16 lengths/slices → `text::utf16_len`/`utf16_slice`.
- Regex sites → `read::matchers` (the per-site template in its module doc) + one row per site in
  `js/regex-sites/<rN>.mjs` (`SITES`, optional `INPUTS`) and a Rust test `tests/regex_<rN>.rs` over
  `tests/regex/<rN>.expected` / `<rN>.inputs.txt` (pattern: `tests/regex_templates.rs`); regenerate
  with `node core/crates/uo-docx/js/regex-diff.mjs`.
- Model writes: ids from `ctx.ids` (`para()`, `table()`, `drawing()`) when the TS creates the
  object, in document order; `obj.mark("k")` after every assignment of a data-dependent order
  (declared in item 4); `obj.mark_undefined("k")` for a key the TS writes as `undefined`
  (`{ widthTwips: x ? … : undefined }`); `Arc::new` for `props`/`ppr`/`rpr`; colours through
  `uo_drawingml::dml::word_spec` into `DrawingColor`.
- Process-global TS counters: `ctx.next_wrap_id()`, `ctx.next_block_sdt_key()`. Nested stories:
  `if ctx.enter_nested() { …; ctx.leave_nested() } else { plain::plain_paragraphs(el, &mut ctx.ids) }`.
  Per part: `ctx.begin_part(name)`, `count_paragraph()`, `count_run()`.
- No panic, no `unwrap`/`expect`/indexing that can panic on document data; a `try {…} catch {}`
  keeps its partial result as a value (item 7); float → int only through `uo_jsnum::conv`.
- Done = `cargo fmt --check`; `cargo clippy -p uo-docx --all-targets --all-features -- -D warnings`
  (also `--target wasm32-unknown-unknown`); `bash core/tests/float-casts.sh` and
  `bash core/tests/grep-bans.sh` clean for uo-docx; `cargo test -p uo-docx --all-features` green
  (canon self-test, regex, data, memory, your parity replay at 0 mismatches or only named
  acceptances); an M1 test per public function incl. error paths; the nine declaration sections
  filled; wall time, rounds and rework in your declaration file's process metrics.

**The nine declarations** (A7; one table per kind in `uo-docx-d1a/<RN>.md`, each row with the TS
file:line): (1) numeric parse/rounding sites and the uo-jsnum function used; (2) regex sites and
their matcher, the dynamic ones named; (3) fields that can store NaN/±∞ and keys stored as
`undefined`; (4) `Map`/object orders relied on and key orders recorded; (5) recursions and how they
are made iterative or bounded; (6) module-level/process-global state and its per-read replacement;
(7) `try/catch` sites and the partial result kept; (8) aliasing (two model positions sharing one TS
object) and how A2 gives the same observable result; (9) saturating/wrapping/truncating choices and
data-shape deviations from A2 (Opus check first).

**Parity** (Node 24.15 x64 only, G17; captures hold digests only):
`UO_TS_ROOT=<built checkout of main> node core/crates/uo-docx/js/capture-<facet>.mjs` writes
`core/crates/uo-docx/tests/parity/<facet>.capture` (uo-testkit `CaptureWriter`, `@platform`, keys
`<docx path relative to the corpus>#<part>#<ordinal>`), each value the hex digest of the `Canon`
walk (`js/canon.mjs`) of the TS function's output for that input; `tests/parity_<facet>.rs`
replays with `uo_testkit::{Capture, Replay}` (`assert_clean`; `Replay::accept` only for differences
accepted by name in this record). Corpus: `write/packages/docx-layout/test/oracle/**/*.docx` (2,742),
the docx-core test fixtures, and the generated attribute-quirk corpus (G18: R1 writes
`js/quirk-corpus.mjs`, a seeded generator of docx parts with `"1e3"`, `" 12 "`, `"12pt"`, `"0x10"`,
`"-0"`, `"NaN"`, empty and missing attributes, integer-like keys, duplicate ids, nesting past 64,
`basedOn` cycles and 10 k chains, non-BMP text and surrogate character references; the others
extend it). Traces: `UO_PARITY_TRACE=<key>` on both sides (traced `Stream`s), as
`tests/canon_selftest.rs` does with `UO_CANON_TRACE`.

| Frontier | Rust files (`src/read/`) | TS source | Facet (input → digest of) | Notes |
|---|---|---|---|---|
| **R1** | `props.rs`, `text_effects.rs` | `ooxml/props.ts` (all readers, `int`, `measureTwips`, `onOffVal`), `text-effects.ts` read side (`readColor`, `readFill`, `readTextEffects`, `elementXml`) | `props`: every `w:rPr`, `w:pPr`, `w:tblPr`, `w:tblPrEx`, `w:trPr`, `w:tcPr` of document, styles, numbering, headers, footers, notes → the read object | `readRPr`/`readPPr`/`readTblPr`/`readTrPr`/`readTcPr` orders are data-dependent: `mark` every key; `measureTwips` is a `Cur` walk; also writes `js/quirk-corpus.mjs` |
| **R2** | `parts.rs`, `styles.rs`, `table_styles.rs`, `style_names_es.rs` | `ooxml/parts.ts`, `styles.ts`, `table-styles.ts` read side, `style-names-es.ts` (the code; the tables are `data::`) | `parts`: `DocFormatting` per docx; `styles`: `StylesMap` per docx | theme = Word rules over `uo_drawingml::theme::read` (the mapping in uo-drawingml `tests/theme_parity.rs` is the reference to lift); `fillStyles`/`bgFillStyles`/`effectStyles` call R3's `drawing::read_sp_pr(sp_pr: Option<Element<'_>>, style_el: Option<Element<'_>>) -> ShapeStyle` (signature fixed here); `partByRelType` → D6; `basedOn` iterative with a seen set and `max_based_on_chain` |
| **R3** | `drawing.rs`, `vml_shape.rs`, `page_background.rs`, `watermark.rs` | `drawing.ts` (all), `vml-shape.ts`, `page-background.ts` `readPageBackground`, `watermark.ts` `isWatermarkXml`/`readWatermarkXml` | `drawing`: every `wp:anchor`/`wp:inline` (anchor, spPr style), every VML shape style, the page background | `srgbOf` = `uo_drawingml::dml::word_spec` (validated on 1,500 cases); `readCustGeom` with uo-jsnum fdlibm trig into `uo_drawingml::CustPath`; `WatermarkInfo` is a result type R3 defines in its file (not part of `FullDocument`) |
| **R4a** | `props_map.rs` | `document.ts`: `readBorderEdge`, `runPropsFromRPr`, `themeRefOf`, `revInfo`, `editBaseProps`, `paraPropsFromPPr`, `readSectPr` | `props-map`: every rPr/pPr/sectPr of the corpus → the editing props | `RunProps`/`ParaProps` are declared in these functions' assignment order; `fontAscii: rpr.rFonts.ascii` can write `undefined` (`mark_undefined`) |
| **R4b** | `inline_objects.rs`, `picture_format.rs` | `document.ts` lines 185–1583 (images, textboxes, shapes, groups, SmartArt, VML runs, `sync*FromXml`, `blipFxImageEffects`); `picture-xml.ts` lines 100–556 (read side) | `drawing-runs`: every `w:drawing`/`w:pict`/`w:object`/`mc:AlternateContent` run → the `Run` | after R4a; textbox content through R5's block reader (`fulldoc::read_blocks_of`, grouped) inside `enter_nested`; `TextboxView` per F10; `rawSrc` (module state of picture-xml.ts) becomes a parameter |
| **R4c** | `paragraph.rs`, `json_parse.rs` | `document.ts` lines 1583–2213 (`ReadContext` as a struct borrowing `ReadCtx`, `readRunsInto`, fields and nested field codes, custom inlines, math, `readSingleRun`, `readParagraph`, `collectInstrText`, `buildReadContext`); `JSON.parse` of the custom-inline tag | `paragraph`: every `w:p` of every story → the `Paragraph` | after R4a; callbacks (`onBookmark`, `resolveImage`, `readBlocks`…) become methods or returned events, never stored closures; the field stack is bounded by `max_field_depth`; `captureParagraph` is R6's (call it) |
| **R5** | `fulldoc.rs`, `inspect.rs`, `blank.rs`, `fonts.rs` | `fulldoc.ts` (read side: tables, `unwrapRaw`, blocks, header/footer parts, notes, comments, sections, `linkVmlTextboxes`, `readFullDocument`, `readCoreProps`, `readSectionProps`, `readBodyFragment`), `inspect.ts`, `blank.ts`, `fonts.ts` | `full`: `Document::canon_full` per docx (sources off and on) | last (after R2, R3, R4c); `read_document`/`read_embedded_fonts` replace the stubs; `markSectionBreaks` is the session's (not ported here, A5); the wasm test at depth 65 (G20) |
| **R6** | `sources.rs` | `source.ts` reader side (`id`, `addPara`/`addTable`/`addRow`/`addCell`/`addTextboxGroups`), `document.ts` `captureParagraph`, the source parts of fulldoc's `storyOf`/`groupOf`/`wrapOf` | `sources`: `Document::canon_sources` per docx | starts with R4c (shared `ReadCtx::sources`), finishes after R5; spans via `ReadCtx::source_part` + `positions()`; `openOf` = `matchers::self_closing_to_open` (owned `SrcText`); signatures excluded |

**Order:** R1, R2, R3 and R4a in parallel; R4b and R4c after R4a; R6 with R4c; R5 last (R6
finishes with it). The `parity-verifier` and `memory-verifier` (Sonnet) run on each frontier as it
lands; the orchestrator folds the eight declaration files into this record at the milestone gate.

### C. Colour and theme API (G12) — status

**Implemented 1:1, with TS differentials** (uo-drawingml):
- `dml::DmlColor` / `ColorMod` / `ColorKind` (as-written colour elements: name, `val`, `lastClr`,
  every child; parsed at use), `read_color(el, attr_prefix)` (`""` for `a:`, `"w14:"` for Word's
  text effects), `first_child_by_priority`, `first_child_in`, `SchemeColors` (+ impls for slices and
  uo-docx's `JsRecord<Str>`), `NoScheme`.
- The Word variant: `word_spec(parent, theme)` = `srgbOf` (priority srgb → scheme → sys → prst,
  read-time theme lookup, `@key` references, alpha, raw modifiers), `WordSpec::to_ts_string` (the
  TS spec string), `WordSpec::parsed_mods`, `resolve_word_spec` = `resolveDrawingColor`
  (`THEME_ALIAS`, six-digit check, `apply_color_mods`, `toHex` including its `NAN` print),
  `word_theme_slot`, `is_hex6`, `hex6_rgb`, `to_hex_upper`. **Differential
  (`tools/capture-dml-color.mjs`): 1,500 seeded `a:spPr` fills through the frozen `readSpPr` and
  `resolveDrawingColor` (every kind, priority pairs, invalid hex, missing/empty attributes, 19
  modifier names with numeric, empty, `1e3`, `abc`, ` 5000` and fractional values): 1,500/1,500
  equal** (spec string, alpha, resolved colour).
- `theme::read(&Document) -> ThemePart` (font sets, scheme entries, line widths, style-list element
  ids; `find` = `descend`). **Differential (`tools/capture-theme.mjs`): the distinct theme parts of
  the oracle corpus (2) and 300 seeded synthetic themes through the frozen `readTheme`; the Word
  rules applied to the view rebuild the TS theme exactly on all 302** (`tests/theme_parity.rs`).
- `CustPath`/`CustCmd` (the custGeom value shared by the model and uo-render).

**Stub list** (each with its first consumer; none is on milestone 1's read path):
1. charts `dmlColor` (`shared/charts/src/dml-color.ts`: `#`-prefixed result, its own preset table and
   modifier walk) — uo-charts;
2. the Slides resolver (`slides-core/src/theme.ts`: `clrMap`, `phClr` substitution) — the Slides port;
3. picture-xml `dmlColorSpec` (numeric modifiers into `resolve_word_spec`) — R4b/D2b, a few lines
   over the existing API;
4. the w14 `FxColor` resolution of text effects (layout `textfx.ts`) — uo-docx-layout, over
   `apply_color_mods`.

### D. Not done here (by design, or left)

- The reader itself (R1–R6), its parity corpus and captures, the attribute-quirk generator (R1), the
  G20 wasm stack test (R5), the D1a M2 soak and M3 budgets (memory-verifier once R5 lands).
- `uo_docx::word` (LQ3) is an empty module for uo-docx-layout F2; `JSON.parse` for custom inlines is
  R4c's; the session types of A3 come with milestone 2.
- The CI workflow is unchanged: uo-docx joins `cargo test --workspace --all-features`, clippy and the
  ban scripts by being a workspace member; the Node scripts (captures, canon self-test, regex
  reference, data generator) are manual steps whose outputs are committed.

### E. Integration fixes (after R1–R3, before the milestone gate)

Three small changes decided by the orchestrator while integrating the frontiers; the first two close
declarations of R1 and R2, the third a defect of the foundation walker.

| # | Change | Result |
|---|---|---|
| I1 | **R1 item 9, row 1 (A1)**: `TblBorders` (model, `model/props.rs`) gets `tl2br` and `tr2bl` (`opt`, after `insideV`, the order `readBorders` assigns them in); `read::props::tbl_borders_of` copies them from `borders_of` like the TS (`p.tblBorders = readBorders(el)`). The capture normalisation and the `@accepted A1-tblBorders-diagonals=51` line are gone from `js/capture-props.mjs`; `props.capture` regenerated (Node 24.15 x64) | `parity_props`: 28,467 facets, 0 mismatches, **0 accepted for A1** (the 2 accepted are A2 and A3, unchanged); `props_parity_table_diagonals_are_kept` pins the three keys. Every other uo-docx test green (`TblBorders` is shared with `table_styles`/`props_map`) |
| I2 | **R2 items R2-4/R2-5**: `DocxLimitKind::{NumberingLevels, BasedOnChain}` added (`error.rs`); the two `DocxError::Corrupt` sites for `max_numbering_levels` (`parts::read_numbering`) and `max_based_on_chain` (`styles::read_styles_xml`) are now `DocxError::Limit { kind, max, part }`, the part name filled in by `DocxError::in_part` at the two `ReadCtx` call sites (`read_doc_formatting`, `read_styles`; the `*_text` helpers leave it `None`). **Limit values unchanged**: the 9-level numbering limit (the TS reads every level; the oracle corpus has none above) stays on the milestone security review's list | `r2_unit` (22 tests) and `parity_parts` (the `R2-limit` acceptance now matches on the `Limit` kinds; 5 accepted as before) updated |
| I3 | **Canon walker**: `js/canon.mjs` looks the context rules up with `Object.hasOwn(RULES, key) ? RULES[key] : undefined` (a dictionary key such as `constructor` found `Object` and broke the destructuring). R2's workaround in `js/capture-r2-common.mjs` (the `object` override that renamed `Object.prototype` keys) is removed; `R2Canon` stays for its lone-surrogate `str` | canon self-test output identical; `parts`, `styles`, `table-styles`, `props-map`, `drawing` captures regenerated **byte-identical** (`props` changes only by I1). `capture-word.mjs` (F2's) was not rerun |

### E. `word` (uo-docx-layout frontier F2, LQ3) and its addition to the D1a foundation

`src/word/` holds the Word semantics shared by the layout and the session (record
`uo-docx-layout.md`, "Wave 1 — F2"). Two additions outside it, both additive: the `js_object!` macro
also implements `js::JsAssign` (`assign_slot`/`remove_slot`: typed per-key copy and removal, the base
of `word::obj`'s `{ ...a, ...b }`, `Object.assign` and `delete` with the key insertion order, K9/LQ20),
and the crate depends on uo-text (UTF-16 case mapping and JS white space over units).

## Stop point (2026-11-03, maintainer asked to stop after this round)

Done in D1a: foundation (Opus), R1, R2, R3, R4a, R4b, R4c, R6 (Sonnet) and the integration fixes
I1–I3; every frontier's facets equal to the frozen TS (accepted only by name). Parity rounds:
R4b 1 (found by its own first replay: `linkedTxbx seq` is `|| 1`), all others 0.

Next: **R5** (fulldoc/inspect/blank/fonts — the whole-document read; it unlocks the `sources`,
`full` and `hyphlangs` facets and the text box `Blocks`/`Grouped` modes R4b leaves as `Err`).

Open, for the next round or the milestone-1 review:
- ~~**Nested-story stack** (R4c): a text box inside a text box costs ~14 KB of native stack per level
  in release (~50 KB debug), mostly R4b's VML/drawing readers; 64 levels do not fit the 1 MiB wasm
  stack.~~ **Fixed**: see "Nested-story stack — fixed" below (64 levels ≤ 104 KB of the wasm32
  shadow stack, budget 256 KiB).
- **Open comment ranges** (R4c item 9.2): >64 concurrently open ranges is `Corrupt` today; the TS has
  the same O(n²) memory. Proposal: a `DocxLimits` field and a `DocxLimitKind` variant (security review).
- **`MathNode.rpr`** cloned per node (R4c 9.6): proposal `Arc<RPr>` in the model.
- **Legacy flat `readDocument`** (R4c 9.7) not ported: confirm no consumer remains.
- **9-level numbering limit** (R2), unbounded `Math.min` over wrap polygons (R3), the R4b item 9 rows:
  milestone security review.

### Nested-story stack — fixed (2026-11-03)

*(Opus, hybrid mode, in parallel with R5, `odraw` and the D1b writer foundation; nothing committed.)*

**Finding.** A text box in a text box is read from inside the run that holds it, so each level of
nesting (bounded by `max_nesting` 64, G20/F17) puts the whole chain on the native stack once:
`read_paragraph` → R4c's run walk → `run_object` → R4b's object reader (`w:drawing`: `drawing_run`
→ `read_graphic_object` → `read_wsp` / `read_group`; `w:pict`: `vml_runs` → `vml_group` →
`vml_shape_of`) → `textbox_blocks` → `ObjectHost::read_textbox_content` → `read_paragraph`. The frames
on it held the large values of the object being built across the read of its content: the
`DrawingTextbox` (784 B), its `DrawingAnchor` (576 B), the `ShapeStyle` (368 B), the parsed VML style,
every `RunExt` (376 B) returned up the chain, and the inlined code before and after the recursion
(`vml_shape_of` was 4.5 KB in release and 31 KB in debug, `read_drawing_run` 4.3/15.8 KB).

**Approach: smaller frames, chosen by measurement.** Every function on the chain now keeps only
element handles, a few scalars and boxes across the recursive call; the work before the content and
after it is in `#[inline(never)]` functions that return first or start after:

- R4b (`read/inline_objects.rs`): `vml_shape_of` = `vml_shape_start` (everything up to the text box:
  hidden, WordArt, picture, shape; returns the object, or the text box on the heap with its style and
  anchor) + `textbox_blocks` + `vml_textbox_finish` (insets, fit, wrap, flow, ids, shape style, the
  DrawingML twin) with `apply_vml_anchor`; `vml_group` = `vml_group_geom` + loop + `push_vml_item` +
  `vml_group_run`; `read_wsp` = `boxed_sp_pr` + `new_textbox` + `textbox_blocks` + `wsp_textbox` /
  `wsp_shape`; `read_group` = `group_scale` + loop (`group_child_box`, `push_group_item`) + `group_run`;
  `read_drawing_run` = `drawing_run` (`diagram_or_rect`, `finish_drawing_run`); `textbox_blocks` keeps
  the guard and the host call, `textbox_plain` (G20 fallback) and `textbox_store` do the rest; the OLE
  preview of `w:object` is `inline_ole_image`. Internally the readers return `Box<RunExt>`
  (`drawing_run`, `vml_runs`, `object_runs`, `read_graphic_object`…): the box becomes the run's `ext`
  as it is (`with_context::object_run`, `item_run`), no `RunExt` crosses a frame by value.
- R4c (`read/paragraph.rs`): `read_paragraph` + `finish_paragraph` (open fields, TOC instruction, id,
  sources); the run walk leaves the frame on top of its heap stack in place instead of popping and
  pushing it, sends `w:drawing`/`w:pict`/`w:object`/`mc:AlternateContent` straight to `run_object`
  (`run_child` is no longer on the chain), and the other steps are `container_step`, `end_run`,
  `ruby_base`, `run_text`; `run_object` = `object_start` + `object_runs` (R4b, boxed, the same dispatch
  as `read_object_runs`) + `object_finish`; with sources, `read_with_segments` keeps the loop and
  `segment_of_child` does the bookkeeping.

The public functions (`read_paragraph`, `read_runs_into`, `read_drawing_run`, `read_vml_runs`,
`read_object_runs`, `with_context::*`, the `ObjectHost` trait) keep their signatures.
**Results are identical**: the same operations in the same order (drawing ids before the content,
media and the VML→DrawingML twin after it, key marks in the same order, every object read before the
first push as the TS), pure functions (`parse_vml_style`, `vml_anchor`) recomputed in place of carried
values; every parity facet replays with 0 mismatches against the committed captures (none
regenerated), and `cargo test -p uo-docx --all-features` is green.

*Not chosen:* an explicit work-list of pending stories. It needs every loop on the chain (VML and group
children, the paragraphs of a text box, R5's block reader) turned into resumable state; the frames
alone meet the target 2.5 times over. One split that measured worse (the start of `read_paragraph` in
a function of its own: +3 KB of wasm32 stack at 64 levels) was reverted.

**Measured** (stack used by the read of 64 levels, `levels` = 64 text boxes each holding the next; the
65th is read with plain paragraphs, G20; the before column is HEAD 8bda5b36 with the same probe):

| 64 levels, paragraph reader | wasm32 (`--profile wasm`), before → after | native release, before → after | native debug, before → after |
|---|---|---|---|
| VML shape (`v:textbox`) | 508,735 → **79,619 B** | 868,255 → 207,999 B | 3,233,519 → 580,775 B |
| VML, sources kept | 519,135 → 82,691 B | 915,055 → 240,703 B | 3,330,239 → 639,143 B |
| DrawingML shape (`wps:txbx`) | 489,279 → 80,399 B | 950,175 → 220,303 B | 3,255,023 → 578,879 B |
| text box in a `wpg` group | 672,575 → 87,567 B | 1,248,159 → 242,831 B | 3,897,071 → 646,463 B |
| group, sources kept (worst before) | 682,975 → 90,687 B | 1,294,959 → 276,111 B | 3,993,791 → 705,743 B |
| text box in a `v:group` | 508,735 → 87,299 B | 868,255 → 228,495 B | 3,738,351 → 630,815 B |
| `mc:AlternateContent` / the five in turn | 489,279 / 534,415 → 80,399 / 83,443 B | 950,175 / 977,423 → 220,303 / 223,631 B | 3,255,023 / 3,479,247 → 578,879 / 604,143 B |

Per level, VML: wasm32 ≈ 7.9 KB → **1.2 KB**; native release ≈ 13.4 KB → 3.1 KB; native debug ≈ 50 KB →
8.6 KB. Through R5's block reader (`BlocksMode::Blocks`/`Grouped`, which did not exist before; the chain
adds `fulldoc::read_textbox_content` → `read_blocks_grouped`/`read_blocks_of` → `read_children_into`,
≈ 0.2 KB per level on wasm32, 0.55 KB release, 3.3 KB debug) the worst is the `wpg` group with sources:
**103,999 B** wasm32, 311,951 B release, 1,043,663 B debug. Digest of 64 levels (the canonical walk is
recursive): 13.5–25.8 KB wasm32, ≤ 147 KB release, ≤ 369 KB debug; drop: 1.6 KB wasm32 (flat), ≤ 62 KB
release, ≤ 190 KB debug.

**Budget.** G20's target is **256 KiB of the wasm32 shadow stack for 64 levels** (read, digest and drop;
the 1 MiB stack keeps 0.75 MiB for the rest of the call): the worst measured is 104 KB (2.5× headroom).
Natively the same chain costs more — on x86-64 Windows each frame pushes the callee-saved registers
(XMM6–15 included) and a 32-byte home area, and a debug build has no stack colouring (every temporary
has its own slot) — so the native tests run on `NESTED_STACK_KIB` (`tests/support/nested_stories.rs`):
384 KiB in an optimized build (worst 312 KB), 1,536 KiB in a debug build (worst 1.04 MB, R5's reader
with sources; 0.71 MB with the paragraph reader).

**How it is measured.** wasm32: `examples/nested_stack_wasm.rs` (a `cdylib` example: one export per
phase — read and keep, digest, drop — and a probe of the shadow stack pointer) and
`js/wasm-stack.mjs`, which paints the shadow stack below the probe with 0xA5 and then 0x5A, runs one
phase and scans for the lowest byte it touched (the uo-jsnum method), over 6 kinds of nesting × both
readers × sources off/on × 0, 1, 8, 64, 65 levels, and fails above 256 KiB:

```
cargo build -p uo-docx --example nested_stack_wasm --target wasm32-unknown-unknown --profile wasm
node core/crates/uo-docx/js/wasm-stack.mjs <target>/wasm32-unknown-unknown/wasm/examples/nested_stack_wasm.wasm [levels…]
```

Native: `cargo run -p uo-docx [--release] --example nested_stack_native -- 64 [vml|dml|dml-group|vml-group|alternate|mixed] [sources] [blocks]`
paints the thread's stack the same way (volatile writes below the caller, top-down so that the guard
page of a Windows stack moves as it would for a call). Windows 11 x64, rustc 1.97.1, Node 24.15. Frame
sizes were read from `--emit asm` (`subq $N, %rsp`) to find the functions to split.

**Tests.** `tests/nested_stack.rs`: 64, 65 and 80 levels (and 1) of each kind (VML shape, DrawingML
shape, `wpg` group, `v:group`, `mc:AlternateContent`, the five in turn) × sources off/on × paragraph and
block reader, read, digested and dropped on a `NESTED_STACK_KIB` thread; the depth of text boxes is
`min(levels, 65)` and the text past the limit is kept as plain paragraphs. `nopanic_r4c`'s
`textboxes_nested_past_the_limit_do_not_overflow_the_stack` runs on `NESTED_STACK_KIB` instead of
32 MiB. The documents come from `tests/support/nested_stories.rs`, shared with both examples.

**Files.** `src/read/inline_objects.rs`, `src/read/paragraph.rs`; `tests/nested_stack.rs` (new),
`tests/support/nested_stories.rs` (new), `tests/nopanic_r4c.rs`; `examples/nested_stack_native.rs`,
`examples/nested_stack_wasm.rs`, `js/wasm-stack.mjs` (new); `Cargo.toml` (`[[example]]
nested_stack_wasm`, `crate-type = ["cdylib"]`).

**For R5 / G20.** The block reader is now on the chain of every text box of the full document; its
frames (`read_textbox_content`, `read_blocks_grouped`, `read_blocks_of`, `read_children_into`, and the
table → row → cell recursion of a table inside a text box, not measured here) should stay small in
the same way. The probe already covers `BlocksMode::Blocks`/`Grouped`; R5's full-document G20 test
(read → write → layout → digest at depth 65) can reuse `nested_stories::nested_part`.

### R5 follow-ups (Opus, 2026-11-03)

*(Opus, hybrid mode; in parallel with the reader slimming, the D1b writer and the `.doc` port;
nothing committed.)* The four follow-ups of frontier R5 (record `uo-docx-d1a/R5.md`). Files:
`src/read/fulldoc.rs` (the G20 cell fallback), `src/word/hyphlangs.rs` (the single visit),
`tests/r5_followups.rs`, `tests/memory_model_size.rs` (new); `core/fuzz/src/docx.rs`,
`fuzz_targets/read_docx.rs` (new) and additive lines in `fuzz/Cargo.toml`, `src/lib.rs`,
`src/bin/seed.rs`; F2-21 and the security list in `uo-docx-layout.md`.

**1. Opus check of R5's item-9 rows** (rows 1–4 of R5 item 9; rows 5–11 need no check: A2 shapes,
signatures and limits already decided).

| R5 item 9 | Decision | Reason |
|---|---|---|
| 1 (G20: a cell past `max_nesting` read as plain text) | **Accepted, with one fix.** The fallback is G20/U18 as approved (text kept in place, one paragraph per `w:p`, default run props, no `src` on the paragraphs, the cell's own source kept, so the lossless writer can write the cell from its source). **Fix**: the plain paragraphs of the cell were not counted against `max_paragraphs_per_part`/`max_runs_per_part`, so content buried below the nesting limit escaped the per-part limits; `plain_cell_content` now counts them (the `w:p` count first, before anything is built). Parity unchanged (`parity_full`: 16,518 + 4,506 facets equal, the same 44 G20 acceptances); `r5_followups::a_cell_past_the_nesting_limit_counts_against_the_part_limits` pins it | a limit that content can go around is no limit (F21, A5); the TS has no limit, so a limit error is the only difference, and only past 4 M paragraphs in one part |
| — (found by the check) | **Handed on**: R4b's text-box fallback (`inline_objects.rs` `textbox_plain`) has the same gap (its plain paragraphs are not counted). Not edited here (the reader-slimming session owns the file): the same lines as `plain_cell_content` (count the `w:p` below the `w:txbxContent` with `count_paragraph`, then `count_run` per non-empty paragraph; `textbox_plain` needs the `ReadCtx` or a counting callback through `ObjectHost`). The `read_docx` fuzz invariant leaves those paragraphs out of its count until then | security review |
| 2 (D6: header/footer and font relationship targets) | **Accepted.** `HfRef.path` and the font part are the part `Package::resolve_target` gives (the OPC rule: relative to the source part, absolute `/…`, `..`, case-insensitive name match, fragment removed, percent-decoded), and `TargetMode` is not looked at, like the TS | A5 fixes "relationship targets resolved with `Package::resolve_target` only" (uo-opc D6, accepted in R1/R3); Word resolves targets with the same rule, and the C# host validator resolves them with it too, so the part the host checked is the part the reader opens (G27). A target that resolves to any part still reads an in-package part, once (`hfCache`), within the package limits. Behaviour change vs the TS (user review list below): the forms `/word/header1.xml`, `../word/header1.xml`, `HEADER1.XML`, `header1.xml#x`, `header%31.xml` find the part (the TS finds none), and a font target already written as `word/fonts/x.odttf` resolves to `word/word/fonts/x.odttf` (the TS keeps it as is) |
| 3 (`PageFill.image.path` not stored) | **Keep as is** (no `path` in the model; the capture keeps deleting `background.fill.image.path` on the TS side, named) | `path` is not in the TS type (`image?: { data: Uint8Array; ext: string }`): it leaks from `resolveImage`'s return value (`document.ts:2186`). Nothing reads it: `writePageBackground` reads `img.data`/`img.ext` and picks a new `word/media/imageN.ext` (`page-background.ts:199`); the editor builds `{ data, ext }` (`page-design.ts:81, 85`); the layout and the exporters never touch it (searched in docx-core, docx-layout and editor). It is visible only in the undo JSON (`bg` of `stringifyState`), which nothing compares by field. Adding it would change a model type while D1b builds on the model, for a key no consumer reads |
| 4 (`__proto__` header/footer slot) | **Accepted.** The slot is not an own key; the reference stays in `headerRefs`/`footerRefs` (the writer sees it) | in JS `set['__proto__'] = part.paras` sets the prototype of the set (an `Array`): no own key, no JSON, and every consumer reads `.default`/`.first`/`.even` (`engine.ts` `pick` and `blocksOfParas`, `engine-doc.ts` `reconcileSet`), which an `Array` prototype does not have, or spreads own keys. `JsRecord` would store an own key; the digest (own keys) is equal |

**2. Hyphenation languages in one visit** (uo-docx-layout F2-21; `word/hyphlangs.rs`). The walk visits
each paragraph once: a text box's `blocks` view is no longer visited after its `paras` view (the F2 port
already visited a cell once). Same list, same order: a repeated visit of a subtree adds nothing to the
`Set`. Proof: `parity_full` (`hyphlangs` facet, 2,753 documents + 771 synthetic packages) and
`f2_parity` 0 mismatches as before; `r5_followups` compares the single visit with the TS double visit
(`document_hyphenation_languages_ts_walk`, feature `canon`, test-only) on 420 cases (7 nesting patterns
× depth 0–14 × sources × `force`) and reads 30, 64, 65 and 80 levels of each pattern in under 2 s.
Measured (release, nested `wps` boxes): single visit 26–38 µs at depths 10–24; the TS double visit
2.2 ms at 10, 1.43 s at 20, 23.9 s at 24 (×2 per level, ≈ 25 min at 30). The TS has the same bug (not
edited); listed for the security review (uo-docx-layout "Security").

**3. Fuzz target `read_docx`** (`core/fuzz/src/docx.rs`). Input: a selector byte (bit 0 sources, bit 1
`max_nesting` 3, bit 2 `read_embedded_fonts`), then the package bytes → `Package::open` with small
package limits (1 MiB per part, 4 MiB in total, 256 entries, XML depth 256, 100,000 elements) →
`read_document` with small `DocxLimits` (4,096 paragraphs and 16,384 runs per part, field depth 16,
2,000 fields per story, `basedOn` chain 64) → `document_is_empty`, `document_links`,
`document_custom_inlines`, `document_hyphenation_languages` (forced), `revision_authors`. Invariants:
no panic; a limit error names one of the limits of the read (Word or package); stories nest at most
`max_nesting` deep plus one level of plain paragraphs, with no table and no object below the limit;
the body part's paragraphs ≤ `max_paragraphs_per_part` + one empty paragraph per cell (text-box
fallback paragraphs left out until R4b counts them, above); media within the package limits; embedded
fonts within the binary part limit. Seeds (`seed` binary, `docx_seeds`): the docx-core fixtures and
the 40 smallest oracle documents, as given and re-saved with every entry **stored** (the reader does not
check the CRC, so byte mutations reach the XML instead of stopping in inflate), the 371 R5 synthetic
packages (`full.inputs`) and one in four of the 400 R6 packages (`sources.inputs`), stored, with the
selector rotating: 574 seeds.

| Run | Executions | Time | Crashes / timeouts / OOM | Notes |
|---|---|---|---|---|
| stable driver (Windows, release with overflow checks and debug assertions, `--secs 150`) | 3,250,870 (21,672/s) | 150 s | 0 / 0 / 0 | slowest call 24.6 ms |
| libFuzzer (WSL Ubuntu 24.04, cargo-fuzz 0.13.2, nightly, AddressSanitizer, `-fork=6 -max_total_time=330 -timeout=10 -rss_limit_mb=2048 -max_len=262144`) | 986,429 | 332 s | 0 / 0 / 0 | coverage 14,023 → 15,675 edges, features 55,167 → 63,507, corpus 485 → 2,119 |

**4. Model size — analysis** (R5's M3 finding: the model is 1.7–1.9× the TS heap on paragraph and
table documents). Measured on a prototype (`tests/memory_model_size.rs`, `--ignored`): the model read
as today, then the same read with the props `Arc`s interned after the read (equal values share one
`Arc`; the interning table dropped before the measurement ends), then also with each paragraph's
`Vec<Run>` at its exact capacity. Native x86-64, release; the TS column is R5's M3 (`heapUsed`).

| Class | Model today | Props interned | + exact `Vec<Run>` | TS heap |
|---|---|---|---|---|
| text, 2,000 paragraphs | 4,412,404 B | 924,149 B (−79%) | 636,149 B (−86%, 0.25× the TS) | 2,571,864 B |
| tables, 3,000 rows × 3 | 17,566,308 B | 7,379,440 B (−58%) | 5,435,440 B (−69%, 0.58× the TS) | 9,429,568 B |
| Word oracle, one in four (686 documents) | 44,948,929 B | 27,846,097 B (−38%) | 24,329,329 B (−46%) | — |

Where the bytes go:

- **Props allocated per run and per paragraph, almost all equal.** 2,000 paragraphs: 2,000 `ParaProps`
  (392 B + 16 B of `Arc` header), 4,000 `RunProps` (480 + 16) and 2,000 `RPr` (328 + 16) for 1, 2 and 1
  distinct values: 1,744 B of each paragraph's 2,206 B. Oracle sample: 17,018 `ParaProps` for 6,111
  distinct values, 19,520 `RunProps` for 1,559, 6,998 `RPr` for 974, 7,983 `PPr` for 5,725, 1,904 `TcPr`
  (208 B) for 344 (distinct per document; the equality includes the cleared mask and the key order).
- **`Vec<Run>` over capacity**: 8,000 slots for 4,000 runs, 36,000 for 9,000 (tables), 68,364 for
  19,520 (oracle), 72 B a slot: 144–216 B per paragraph.
- **The fixed size of the props structs** (what V8 does not pay: it stores the keys that are set):
  `RunProps` 480 B = 9 `Option<Str>` (144), two inline `ThemeColorAttrs` (`underline_theme`,
  `color_theme`: 2 × 72, rare), 5 `Option<JsNumber>` (80), 5 boxes (40), `comment_ids` (24),
  `cleared` + `keys` (24), the bools and `src`; `ParaProps` 392 B, `RPr` 328, `PPr` 232, `TcPr` 208.
  After interning this is paid once per distinct value, not per run.
- **Story and cell overhead** (tables after both fixes: 604 B per cell): `Cell` 208 B inline in
  `Row.cells` (its `Story` is 112 B: two `PVec`s), a one-paragraph `PVec` allocates four blocks (chunk
  list, starts, chunk `Arc<Vec>`, the element `Arc`), the `Paragraph` `Arc` (88 B).
- UTF-16 run text is 3% (2,000 paragraphs) to 4% (oracle) of the model.

Options weighed:

| Option | Type change | Effect (measured or estimated) | Cost / risk |
|---|---|---|---|
| A. Intern the props `Arc`s per read (`RunProps`, `RPr`, `ParaProps`, `PPr`, `TcPr`; also `TrPr`, `TblPr`), keyed by **bitwise** value equality (f64 bits, so `-0`/`0` stay apart as in the digest; the cleared mask and the key order included — not `PartialEq`, which merges `-0` and `0` and never matches NaN) | none: `Arc<RunProps>` stays; the reader's `Arc::new` sites call `ReadCtx::intern_*` | −38% (oracle) to −79% (2,000 paragraphs); the peak falls too (a duplicate is dropped as soon as it is built). Variant: memoise by the `w:rPr`/`w:pPr` text before building (skips the build; needs the mapping to be a pure function of the element) | a hash per run, small next to the XML parse. Constraints for D2a below |
| B. Exact `Vec<Run>` capacity when a paragraph is finished | none | −7 to −11 points more (−144 to −216 B per paragraph) | one line in `finish_paragraph` (R4c) |
| C. Shrink fields: one `Option<Box<…>>` for the rare `RunProps` colour themes (144 → 8 B); a NaN-boxed `JsNumber` (absent and `null` as two reserved NaN payloads, which JS never observes) making `Option<JsNumber>` 8 B (−40 B `RunProps`, −56 B `ParaProps`); `cleared` + `keys` (24 B on every model object) as one `Option<Box<ObjMeta>>` (8 B). **Narrower integers are not allowed**: twips and half-points come from `parseInt`/`Number` and can be NaN, fractions, ±∞ or beyond `i32` (F1) | yes: every model type and every consumer (canon, JSON, `JsAssign`, D1b writer, layout, `word`) | after A, < 3% of the model on the measured classes (paid per distinct value); it matters for documents with many distinct props and for the editor's copy-on-write (each edited props is a clone) | broad; would collide with D1b now |
| D. `PVec` single-chunk fast path (an inline first chunk) | internal to `PVec` | ≈ 100 B per cell story (estimate: the three small blocks of a one-chunk `PVec`) | `PVec` is the base of the history (U19): its sharing tests must stay |

Effect on the consumers. **D1b writer**: reads props only; no change, as long as it never uses
`Arc::ptr_eq` of props as TS identity (A1.3 already forbids it); a serialisation cache keyed by the props
pointer would gain hits. **uo-docx-layout**: read-only; its `Arc::ptr_eq` "content unchanged" fast path
stays valid (interned `Arc`s hold equal values) and hits more often; caches keyed by the props pointer
(run style resolution, `json_key`) can be memoised per pointer. **Session (D2a)**: an edit goes through
`Arc::make_mut`, which clones a shared `Arc` (as it does anyway once an undo snapshot holds it).
Interning creates sharing the TS does not have, so two rules are needed: the TS aliasing of a props
object (`{ ...run }` copies share it, and an in-place mutation is seen by both) must never be emulated
through `Arc` pointer identity; and `rpr_link` (A2 puts it on the props object) must be part of the
interning key or, better, live on `Run` (it is per-run data). `normalize` at restore can re-intern.
**Digest, JSON, parity**: values only, unaffected. **wasm32**: pointers are 4 B, so every number above
is smaller there; the ratios hold (the props structs dominate).

**Model size — plan** (for the orchestrator, after D1b's foundation; no model type changes now):

1. **P1, reader only (one session, Opus or a briefed Sonnet), after the reader slimming lands**
   (`paragraph.rs` is being edited): `ReadCtx::intern_*` with the bitwise key (a small `InternKey` trait
   generated by `js_object!`, or a hash of the canonical stream), used at every `Arc::new` of `RunProps`,
   `RPr`, `ParaProps`, `PPr`, `TcPr`, `TrPr`, `TblPr` in R4a/R4c/R5 (including `plain_paragraphs`'
   `DEFAULT_RUN_PROPS`); exact `Vec<Run>` capacity in `finish_paragraph`. Gates: every parity facet 0
   mismatches (values unchanged), M1/M2 0 B, M3 re-measured with tightened budgets (expected: 2,000
   paragraphs ≤ 0.7 MB, tables ≤ 5.5 MB; the model below the TS heap on every class), and
   `memory_model_size` kept as the measurement.
2. **P2, with D2a**: `rpr_link` on `Run`; the rule "props aliasing is never pointer identity" written into
   A3's per-op identity table.
3. **P3, optional, measured after P1**: the `PVec` single-chunk fast path (D); option C only if a class
   stays above the TS heap after P1 or the editor's undo byte cap (U19) needs it, scheduled with the
   consumers that would move with it.

**For the user to review** (decisions that change behaviour vs the TS):

- D6 for header/footer and font targets: `/word/header1.xml`, `../word/header1.xml`, `HEADER1.XML`, `header1.xml#x`, `header%31.xml` now find the part (the TS finds none); a font target `word/fonts/x.odttf` resolves to `word/word/fonts/x.odttf` (the TS keeps it).
- G20: a cell nested past 64 is plain text in place (formatting, objects, bookmarks and fields inside it are dropped); its paragraphs now count against the per-part limits (an error past 4 M paragraphs in one part, where the TS reads on).
- `PageFill.image` has no `path` key (no consumer reads it; visible only in the TS undo JSON).
- Not a behaviour change, for completeness: the hyphenation languages walk visits each paragraph once (same list; the TS takes 2^depth time on nested text boxes and tables).

**Checks.** `rustfmt --check` on my files; `cargo clippy -p uo-docx --lib --all-features --test
r5_followups --test memory_model_size --test parity_full --test r5_unit -- -D warnings`, the uo-docx lib
for `wasm32-unknown-unknown`, `cargo clippy -p uo-docx-layout --all-targets --all-features` (and its lib
for wasm32), and in `core/fuzz` `cargo clippy --all-targets` (default and `--no-default-features
--features fallback`) and `cargo fmt --check`: clean; `tests/grep-bans.sh`, `tests/float-casts.sh`:
clean. Tests: `cargo test -p uo-docx --all-features` green — the lib (104) and every integration target (75), run per target while the writer and `.doc` sessions had transient breakage (`parity_page_background` failed once mid-edit of the writer and passed on the rerun; `parity_write_roundtrip` run in `--release`, its debug run did not finish in 25 min) —, `cargo test -p uo-docx-layout --all-features` green (11 targets) (`CARGO_TARGET_DIR=core/target/r5-followups`; the fuzz crate built in
`core/target/r5-followups-fuzz`, the WSL build in `~/r5-docx-fuzz-target`).

### contour and shape styles (from uo-drawingml G3)

*(Sonnet, hybrid mode, 2026-11-03; nothing committed.)* The last two files of `shared/drawingml`
moved here by gate decision G3 of uo-drawingml: `contour.ts` (`wrapContour`, the
`wp:wrapPolygon` of a picture with transparency, 21600 units) and `shape-styles.ts`
(`SHAPE_STYLE_PRESETS`, the Shape Styles gallery: `wps:spPr` tail + `wps:style`, 77 entries).

**Ported 1:1** into the new module `uo_docx::drawing` (`src/drawing/{mod,contour,shape_styles}.rs`,
generated `src/data/shape_styles.rs`, generator `tools/gen-shape-styles.mjs`):

| TS | Rust |
|---|---|
| `wrapContour(rgba, w, h)` (96-cell grid on the longer side, 2-cell square dilation, row extremes, Douglas–Peucker with 1 cell, `Math.round` to 21600ths, closed ring) | `wrap_contour(&[u8], u32, u32) -> Result<Option<Vec<[f64; 2]>>, ContourError>` |
| `SHAPE_STYLE_PRESETS[n - 1]` (`setShapeStyle`, `styleLook`) | `shape_style_preset(n: f64)` (`js_index`), `SHAPE_STYLE_PRESETS: &[ShapeStylePreset { sp_pr, style }]` |
| the comparison loop of `shapeStyleIndex` (`shape-ops.ts`: `s === st && p === fillLn`, `i + 1`) | `find_shape_style(sp_pr, style) -> Option<u32>` (the regex half of that function is the session's, D2b) |

TS users that fixed the API: `universal-write.ts` `pictureContour` (draws the visible part, at most
480 px on the long side, into an `OffscreenCanvas`, passes `getImageData().data`, `cw`, `ch`, puts
the points in `WrapPolygon.pts`), `chrome-shape.ts` (`styleLook` reads both strings, the gallery
has `len` items), `shape-ops.ts` (`shapeStyleIndex`), `universal-write.ts` `setShapeStyle` (a
number from the UI, `undefined` for a bad one). The canvas half of `pictureContour` is the shell's.

**Parity (differential, V8 x64 Node 24.15, `js/capture-contour.mjs` from `UO_TS_ROOT`, committed
inputs and captures in `tests/parity/contour.*`, `shape-styles.*`, replay `tests/parity_contour.rs`).**
0 mismatches, 0 accepted, 0 not replayed:

- contour: **2,369 cases**, 7,107 facets (`in` = digest of the RGBA bytes, so the Rust case generator is checked against the JS one; `out` = digest of the exact bits of every vertex; `len`), of which 489 `null` and 1,880 polygons (21,988 vertices, up to 84 per polygon). Families: rect, ellipse, ring, triangle, box unions, noise (alpha 0 with a per-mille probability, partial alphas), sparse pixels, frames, checkers; the filled/dilated-to-the-whole-grid family (boxes inset 0–7 cells on 10 sizes); the three cases of the TS test; hostile sizes (0 x N, N x 0, 1 x 100000, 100000 x 1, 3 x 99999, 20000 x 7, 1500 x 1500, 2000 x 1200); 80 truncated buffers and 40 over-long ones; **every one of the 187 preset shapes at five sizes** with margins (the alpha comes from `uo_drawingml` `preset_outline`/`flatten_path`/`fill_polygons` in Rust and from the TS drawingml dist in JS, and the `in` facet proves they agree). The script also runs the dist build of `wrapContour` next to the source on every case and aborts if they differ (2,369 equal).
- shape styles: 776 lines, 778 facets: the table digest (77 entries), the `SHAPE_STYLE_PRESETS[n - 1]` lookups over hostile numbers as f64 bits (NaN, ±∞, ±0, 1.0000000000000002, 76.99999999999999, 2^32 + 1, 2^53, 1e300…; 83 hit), and the comparison loop over every entry and six variants (swapped, mixed, trailing space, `<wps:style >`) plus explicit pairs: 214 found, the first-match order checked (entries 1–42 share `<a:ln/>`).
- no `pow` and no libm call is involved (`Math.hypot` of V8 is software, `uo_jsnum::math::hypot`), so there is no WSL/FMA facet; the capture is one Windows x64 run (platform line in the file).
- Mutation check on `contour.rs` (13 one-line mutants, file restored after each): 10 killed (dilation radius, grid size 96, DP tolerance and `>=`, `round` to `floor` on the output and on the grid size, the all-filled test of the dilation, `d > best` to `>=`, the ring not reversed, the alpha-0 test); 3 survivors are equivalent mutants: `filled === gw * gh` is implied by `dil.every` (a full occupancy dilates to a full grid), `|| 1` of the DP length (a zero-length first segment, reachable when the grid is one cell wide, gives numerator 0, so `best` is 0 or -1 and nothing is above eps either way) and the `Math.min(gw - 1, …)`/`Math.min(gh - 1, …)` clamps (dead for integer sizes: `x * gw / w` stays at least `gw / w >= 2e-8` below `gw`, far above one ulp).
- unit: 12 (the TS test's three cases, a one-pixel contour, the null exits, alpha-only reads, the grid on non-square pictures, buffers, a 2000 x 1500 picture, the gallery table and lookups, the source SHA of the generated table, the opt-in regeneration check); no-panic: 4 loops (1,500 random pictures with cut buffers, `u32` edge sizes, degenerate shapes, 20,000 random gallery numbers); M1: 3 tests (every path of `wrap_contour` returns every byte, 0 B for the gallery lookups).
- **Memory (M1/M3).** Live bytes back to the start on the polygon, the four `None` exits and both errors. One contour allocates 31,012 B with a 24,576 B peak, **the same for a 96 x 96 and a 1920 x 1920 picture** (the work buffers are the 96 x 96 grid's; asserted). No cache (M5), no state (M2 does not apply).

**Decisions outside the source semantics (none changes a result on an input the TS can be given):**

| # | Decision | Why |
|---|---|---|
| C1 | **Module `uo_docx::drawing`**, not `word` and not under a future `write`/`session`. | `word` holds Word semantics over the model that the layout and the session share (resolution, numbering, fields); these are generators/inputs of two edit operations (`setImageWrap`, `setShapeStyle`) that the session (D2b) and the Editing API can both call, and neither reads the model. A module of their own avoids a dependency of one on the other and leaves `write/` to the fonts embedding. Additive edits to shared files: `lib.rs` (`pub mod drawing;`) and `data/mod.rs` (`pub mod shape_styles;`). |
| C2 | `wrap_contour` takes `w`, `h` as `u32` and returns `Err(ContourError::BufferSize)` when `rgba.len() < w * h * 4` (checked in `u64`, no allocation before it). Zero sizes are `Ok(None)` before the buffer check, as `w < 1 \|\| h < 1 → null`. The error is local to the module, not a `DocxError` variant. | **Declared divergence.** The TS takes any JS number (NaN and fractional sizes run through the loops and read `undefined`) and a short buffer reads `undefined`, which is not `0`, so the missing pixels count as opaque. `getImageData` never gives either; a fractional or NaN size is not representable in `u32`, and a short buffer would make the work depend on a declared size instead of the buffer. The replay checks the error and then compares the TS result on the short buffer with the Rust result on the same buffer padded with 255 (80 cases, all equal). Same convention as `uo_drawingml::adjust_sharpen` / `Mask::from_vec`. |
| C3 | Vertices are `[f64; 2]` (exact integers in `0..=21600`, never `-0`, asserted on every polygon), not integers. | no float-to-integer conversion to decide; the model's `WrapPolygon.pts` holds `JsNumber` pairs anyway. |
| C4 | **No change of arithmetic semantics.** Everything the TS computes in `number` stays `f64` through `uo_jsnum::math` (`round`, `floor`, `min`, `max`, `hypot`, `abs`): the grid sizes, `(y * gh) / h`, `(x * 21600) / gw`, the DP distance with `hypot(...) \|\| 1`. Integers appear only as indexes (`u32` cell coordinates, `u64` for the byte offset `(y * w + x) * 4 + 3`), where they are exact; no saturating, wrapping or truncating conversion is introduced (`to_uint32` of a value in 1..=96, `checked_add_signed` for the dilation bounds). The dead clamps are kept. | R1. |
| C5 | The brief said `wrapContour` uses `uo_drawingml`'s raster and presets: it does not. The TS uses only `Math.*` and its own Douglas–Peucker. `uo_drawingml` appears only in the differential, to build the preset-shaped test pictures. | read from the source. |
| C6 | The gallery table is generated (`tools/gen-shape-styles.mjs`, deterministic, header with the SHA-256 of `shape-styles.ts`, `--check`, test `shape_styles_source_unchanged`, opt-in `shape_styles_regenerate_identically`), with its own generator rather than a section of `gen-data.mjs`. | the other generator belongs to D1a and reads `docx-core`; this one reads `shared/drawingml` and was written while D1b worked in parallel. |
| C7 | `shape_style_preset(n: f64)` takes the JS number the UI passes and does `n - 1` then `js_index`; `find_shape_style` takes the strings already squashed and cut by the caller. | `setShapeStyle` receives any number; the squash/cut regexes of `shapeStyleIndex` are editor code (D2b). |

**Not done:** a `core/fuzz` target for `wrap_contour` (the no-panic loops cover it; the work is O(w * h) over the caller's buffer); a browser/WebKit run of these two functions (they are not wasm-specific: the library builds and clippy passes for `wasm32-unknown-unknown`); the regex half of `shapeStyleIndex` and the canvas half of `pictureContour` (D2b and the shell); a `CHANGELOG.md` line (goes with the switch); of `contour.test.ts` only its three cases are ported (as Rust unit tests).

**Gate commands (from `core/`, `CARGO_TARGET_DIR=$PWD/target/dml-move`).** `rustfmt --edition 2024 --check` on my files; `cargo clippy -p uo-docx --lib --all-features --test parity_contour --test drawing_contour_unit --test memory_contour --test nopanic_contour -- -D warnings` and `cargo clippy -p uo-docx --lib --all-features --target wasm32-unknown-unknown -- -D warnings` clean; `bash tests/grep-bans.sh` and `bash tests/float-casts.sh` clean; `cargo test --release -p uo-docx --all-features` all green (a debug run of the four new test files also green); the capture script is deterministic (two runs, identical files).

## D1b — font embedding (from uo-fonts G2)

*(Opus, 2026-11-03, hybrid mode.)* The first piece of D1b: the docx side of `shared/fonts/src/ooxml.ts`
(`readDocxEmbedding`, `writeDocxEmbedding` and their helpers), deferred from uo-fonts to the writer that
owns `fontTable.xml` and `settings.xml` (uo-fonts gate 1, G2 (a); Opus, G10). It is a documented step over
a saved `uo_opc::Package`, as the TS editor runs it (`saveDocxWithFonts`: `DocxPackage.load(saveDocx())`,
the step, `save()`). Nothing committed by this stage.

### API

Module `uo_docx::write::fonts` (always built; `src/write/mod.rs`, `src/write/fonts/{mod,docx,ooxml}.rs`):

```rust
pub fn read_docx_embedding(pkg: &Package) -> Result<DocxEmbedding, DocxError>;
pub struct DocxEmbedding { pub settings: StoredEmbeddingSettings, pub embedded: Vec<String> /* lower-cased, TS Set order */ }
impl DocxEmbedding { pub fn embedded_set(&self) -> FxHashSet<String>; }      // already_embedded of uo-fonts
pub struct StoredEmbeddingSettings { pub embed: bool, pub subset: Option<bool>, pub skip_common_fonts: Option<bool> }
impl StoredEmbeddingSettings { pub fn over(&self, defaults: FontEmbeddingSettings) -> FontEmbeddingSettings; } // { ...DEFAULT_EMBEDDING.write, ...stored }
pub fn word_embedding_policy(s: &FontEmbeddingSettings) -> EmbeddingPolicy<'static>; // WORD_COMMON_FONTS, used variants only
pub fn write_docx_embedding(pkg: &mut Package, plan: &EmbeddingPlan, settings: &FontEmbeddingSettings,
    guid: &mut dyn FnMut() -> [u8; 16]) -> Result<(), DocxError>;
pub const CT_ODTTF: &str;
// parity only: the same with a relationship-target rule
pub enum TargetRule { Opc /* default, uo-opc D6 */, Fonts09 /* the 0.9 ooxml.ts rule */ }
pub fn read_docx_embedding_with(pkg, rule); pub fn write_docx_embedding_with(pkg, plan, settings, guid, rule);
```

The host sequence (uo-fonts R-EMBED): `read_docx_embedding` → `embedding_requests(usage,
&word_embedding_policy(&settings), &embedded_set())` → the host fetches the faces → `plan_font_embedding`
→ `write_docx_embedding` with 16 random bytes per face (the host's `crypto.getRandomValues` /
`RandomNumberGenerator`; the TS `randomGuid` formatting is `ooxml::guid_of`) → `Package::save`. On error the
package may be partly edited, as in the TS; the caller drops it (the editor loads it only for this step).

`write::fonts::ooxml` holds the app-neutral pieces, written without Word assumptions: the seam for the pptx
writer (`readPptxEmbedding`/`writePptxEmbedding`, uo-pptx), which reuses them as they are (they move to
uo-opc / uo-fonts when that crate lands): `read_rels_text`/`attr_value` (the regex `.rels` reader),
`add_rel`, `remove_rels_of_type`, `rel_target_of_type`, `has_default_extension`,
`ensure_default_content_type`, `ensure_override`, `FontPartNames`, `find_element`/`element_end`,
`remove_elements`, `find_start_tag`, `last_close_trimmed`, `esc_attr`/`unesc_attr`,
`substitute`/`replace_range` (GetSubstitution), `guid_of`, `group_by_family`. `write::fonts::docx` holds
the Word matchers (public for the regex differential).

### Regex sites (every one a hand matcher, linear; V8 rows in `js/regex-sites/d1b-fonts.mjs`)

| TS (ooxml.ts) | Rust | Note |
|---|---|---|
| `/<Relationship\b[^>]*\/?>/g`, `\bId="([^"]*)"` (Type, Target, TargetMode) | `ooxml::read_rels_text`, `attr_value` | exact (not the uo-opc parser: F1) |
| `unescAttr` / `escAttr` chains | `unesc_attr` / `esc_attr` | one pass, proven equal to the chains |
| `/<Relationships\b([^>]*?)\s*\/>/`, `/<\/Relationships>\s*$/` | uo-opc `rels::add_rel(.., BeforeLastCloseTrimmed)` | from `RELS_TEMPLATE` (LF), not `empty_rels` (CRLF) |
| `/<Default\b[^>]*Extension="odttf"/i` | `has_default_extension` | ASCII case folding (Canonicalize keeps non-ASCII out of ASCII) |
| `/(<Types\b[^>]*>)/`, `/<\/Types>\s*$/` | uo-opc `content_types::add_default(AfterRootOpen)`, `add_override(BeforeLastCloseTrimmed)` | |
| `findElement` `<qname(?=[\s/>])` + `elementEnd`, and the removal loop | `find_element`, `remove_elements` | the loop in one pass (joins across a removed element handled); equal to the literal loop on 40,000 random texts |
| `<w:NAME(?![^>]*w:val="(?:false\|0\|off)")[\s/>]` | `docx::setting_on` | |
| `/<w:font\b[^>]*w:name="([^"]*)"[^>]*>([\s\S]*?)<\/w:font>/g` | `docx::font_entries` | V8 backtracking: the last `w:name="` of the tag, else the second-to-last (whose value closes before `>`) |
| `/<w:embed(?:Regular\|Bold\|Italic\|BoldItalic)\b/`, its `[^>]*\/>/g` replace | `has_embed_tag`, `strip_embed_tags` | |
| `/<w:fonts\b[^>]*xmlns:r=/`, `/<w:fonts\b/`, `/<w:fonts\b[^>]*\/>/`, `/(<w:fonts\b[^>]*)\/>/` | `fonts_has_xmlns_r` (every start, not only the first — the uo-fonts spec row said "first"), `fonts_add_xmlns_r`, `fonts_self_closing` | |
| family element `…w:name="F"[^>]*?(\/>\|>[\s\S]*?<\/w:font>)`, `i` | `docx::find_font_element_ci` | per UTF-16 unit with uo-text `regexp_canonicalize` (`é`/`É` fold; `ſ`, the Kelvin sign do not); KMP once per tag |
| `/<\/w:font>$/` (case-sensitive), `/<\/w:fonts>\s*$/` | `strip_suffix`, `last_close_trimmed` + `replace_range` | an element closed by `</W:FONT>` gets no embeds (TS) |
| `/<w:settings\b[^>]*>/` and `xml.replace(root[0], …)` | `find_start_tag`, `replace_range` | |
| `table.replace(el, merged)`, the new `<w:font>` template, `xml.replace(root[0], …)` | `replace_range` (`$$`, `$&`, `` $` ``, `$'`; `$n`, `$<` literal) | F5 |

### Parity (Node 24.15 x64, frozen TS from `UO_TS_ROOT`)

- **Regex differential** (`tests/regex_d1b_fonts.rs`): 71 sites (39 of them the family regex over 39
  family names: escapes, `$`, `ſ`/`s`, Kelvin sign/`k`, `ß`/`SS`, `İ`/`ı`, `Σσς`, `µ`/`μ`, `ǅ`, ligatures,
  astral) × 233 inputs = **16,543 results, all equal to V8** on the first run.
- **TS differential** (`js/capture-font-embedding.mjs` → `tests/parity/font-embedding.{capture,inputs}`,
  `tests/parity_font_embedding.rs`): 3,253 records — the 2,753 corpus docx (2,742 oracle + the docx-core
  fixtures) and 500 synthetic packages (odd settings, font tables, relationships and content types:
  self-closing roots, uppercase tags, `$` in attributes and names, entities, folded names, dangling and
  external targets, existing font parts) — each with a seeded plan of open fonts only
  (`shared/fonts/files/*.ttf`, 16 files; 9,687 plan faces in total) and seeded settings,
  `crypto.getRandomValues` replaced by the testkit xorshift32. Compared: `readDocxEmbedding` before and
  after, the part order, the set of parts written, every written part byte for byte (an `.odttf` by its
  length, its 32 obfuscated bytes and the equality of its tail with the font file), and the settings,
  font table, both `.rels` and content types by digest.
  - corpus: **27,530 facets equal, 0 accepted**;
  - synthetic: **4,419 equal, 566 accepted in 126 records, 0 mismatches**. Every accepted record is D6
    (relationship targets through `Package::resolve_target`: case folding, fragments, `%XX`), and the
    replay accepts it only when the step rerun with `TargetRule::Fonts09` gives the captured record
    exactly. The 2 TS `TypeError`s (settings without `w:settings`) are `DocxError::Corrupt` in Rust.
  - Parity rounds: 0 (the first full replay matched the corpus; the synthetic differences were all D6,
    which led to `TargetRule` for the proof).

### Decisions outside the TS semantics (or the uo-fonts spec table)

| # | Decision | Why |
|---|---|---|
| F1 | `.rels` read by the hand matcher of the TS regex, not the uo-opc parser the uo-fonts spec row named | exact (no accepted difference on malformed `.rels`) and no failure path: a `.rels` the parser refuses would have failed the save |
| F2 | `removeRelsOfType` cuts each tag at its own position; the TS removes `out.replace(r.xml, '')`, the first occurrence of the same text | equal unless that text also occurs earlier (inside another tag's value or joined across a removed tag: text no writer produces); the literal rule is O(n²). Accepted by name; not met on the corpora |
| F3 | Every relationship target through uo-opc D6 (`docxPart`, the removal of font parts) | "Relationship targets: D6 only" (uo-opc record). 126 synthetic records, 0 corpus; proven D6-only by `TargetRule::Fonts09` |
| F4 | A relationship that names no part counts as a missing part | the TS keeps the path of a missing part and every caller reads it as missing: same outcome |
| F5 | `$` patterns of `String.prototype.replace` reproduced (a family `` x$`y `` inserts the text before `</w:fonts>`, as the TS does); a result over `Limits::max_xml_part_bytes` is `DocxError::Package(Limit { PartBytes })` | exact; the TS has no cap, and a list of families holding `` $` `` doubles the table per family |
| F6 | The TS `TypeError` (`exec(…)!` on settings without `w:settings`) is `DocxError::Corrupt` | the error class is the parity unit |
| F7 | The GUID bytes come from the caller (`FnMut() -> [u8; 16]`) | no RNG dependency in the engine; deterministic tests |
| F8 | `uniquePartName` keeps the lower-cased names and the next `n` across faces | equal: within one write the names only grow and each chosen name is set right away |
| F9 | Lower case by `uo_jsnum::text::to_lowercase` | the function uo-fonts `embed` compares `already_embedded` with |
| F10 | `TargetRule::Fonts09` lives in the production module, documented as parity only | the D6 proof needs the step itself under the old rule |
| F11 | The pptx side is not ported (`readPptxEmbedding`, `writePptxEmbedding`, `PRES_AFTER`, `P_EMBED`, EOT parts) | uo-pptx; `write::fonts::ooxml` is its seam |

### Memory, work and security

- **M1** (`tests/memory_d1b_fonts.rs`): 240 read → write → read runs over 120 synthetic packages (on and
  off), the TypeError path, the cap path and every matcher: 0 B left each. No cache (M5 n/a). Peaks: the
  cap path 3.2 MB (six faces obfuscated before the refusal), the TypeError path 0.3 MB.
- **Work**: every matcher is linear (memoised "next occurrence" queries, one KMP pass per tag);
  `tests/nopanic_d1b_fonts.rs` runs all of them over ten hostile texts of 2–4.6 MB (200,000 elements,
  joins, starts without `>` or close, names crossing `>`, case-folded starts) in ≤ 1 s each (debug). The
  step itself is O(faces × (font-table `.rels` + font table)), as the TS (`addRel` rereads the `.rels`, each
  family scans the table).
- **No panic**: 3,000 runs over mutated synthetic packages with hostile plans (junk family names,
  3,000-character names, every variant, random panose and GUID bytes; both target rules): 2,868 written,
  5,168 added font parts checked (de-obfuscated to the face with a key of the table; 487 without their
  entry, the TS behaviour when the table has no final `</w:fonts>` or a `$` pattern rewrote it); 20,000
  `odttf` round trips with hostile keys (astral, BMP, separators, any length).
- For the security review (TS behaviour, kept): a hostile document's font relationships can name any part
  (`document.xml`), which the step removes when the option is off; the font table can grow by `$`
  patterns up to the XML part cap.

### Checks

From `core/`, `CARGO_TARGET_DIR=target/fonts-ooxml`: `rustfmt --check` on the new files; `cargo clippy -p
uo-docx --all-targets --all-features -- -D warnings`, native and `--target wasm32-unknown-unknown`;
`tests/clippy-ban/check.sh`, `tests/grep-bans.sh`, the float-cast check for uo-docx (0 in `write/fonts`);
`cargo test -p uo-docx --all-features` (56 test binaries, all green). Regenerate: `node
core/crates/uo-docx/js/regex-diff.mjs`; `UO_TS_ROOT=… node core/crates/uo-docx/js/capture-font-embedding.mjs`
(`--dump <key>` / `UO_PARITY_TRACE=<key>` write both sides' parts).

### Not done

The pptx side (F11); `ooxml_*` libFuzzer targets (the no-panic loops stand in); the wasm/.NET exports of
the step and the editor's `saveDocxWithFonts` orchestration (session, milestone 2); M2/M3 for the step
(the D1b save soak of milestone 2 covers it).

## D1b — writer (architecture)

*(Opus, 2026-11-03, hybrid mode; nothing committed.)* The Opus part of D1b by the skeptic's verdict ("Opus
for `source`/`lossless`/signatures/`WriteCtx`/dynamic regexes; Sonnet for the XML element emitters"): the
shapes of the lossless writer, its core ported 1:1, and the briefs of the emitter frontiers W1–W6. Module
`uo_docx::write` (always built; `src/write/`); the font embedding of "D1b — font embedding" is
`write::fonts` beside it.

### The model of the save

**What the TS does.** `writeDocument(pkg, model, hfParts, opts)` writes into the editor's `DocxPackage`
(the same object at every save). With `opts.sources` (the document was read with sources) the save is
*lossless*: every top-level child of a part whose blocks are all present, in order and **pristine** goes
out as its raw source; a pristine paragraph (one copy) is its raw `w:p`; a changed one keeps its original
start tag (first copy), its raw `w:pPr` with only the differences applied (`patchPPr`) and each top-level
segment raw when its runs are intact; tables, rows and cells the same by id. Without sources everything is
generated (`serializeBlocks`). *Pristine* = the node's signature equals the baseline taken right after the
install (`SourceStore.baseline()`): a paragraph whose runs have the same source keys and the same
`runSig`, and the same `propsSig`; a table whose `tableSig` is the same.

**Rust shapes.**

| TS | Rust | Why |
|---|---|---|
| module state of `serialize.ts` (`mediaOut`, `drawingId`, `active`, `shapeTheme`, `chainNext`, `vmlSpid`, `vmlOnly`, `emittedShapes`) and `rev-xml.ts` (`nextId`, `usedUtc`) | `write::ctx::WriteCtx` (+ `rev::RevState`) inside one `ctx::Writer<'a> { doc: &'a Document, pkg: &'a mut Package, cx, fresh_id, lossless: Option<Lossless<'a>> }` per `write_document` call | G7: no process state; one borrow of the document for the whole save, so nodes are `&'a` and the per-save memo can key on addresses |
| `active` (`Lossless`: `claimed`, `claimedSegs`, `remaining`, `paraRuns`, `emittedObj`, `genNumbering`, `numIds`, `relsPath`) | `ctx::Lossless<'a>` (sets of `SourceKey`, `paraRuns: Option<&'a [Run]>`) | the TS keys are already numbers |
| `SourceStore.sig`, `genNumIds` (mutable on the store), `freshId` (a process-global `let`, never reset) | `ctx::SaveState { baseline, gen_num_ids, fresh_id }`, owned by the caller (the session keeps one per document) | the store is immutable after the read (A2); `freshId` per document (G7, declared W-D9) |
| `memo` (a `WeakMap` by object, reset by `beginSave`) | `sig::Pristine` (by node address, per save) | the save borrows the document: addresses are stable for its duration |
| `emittedShapes` (`WeakSet` by object), `chainNext` (`Map` by textbox) | `HashSet<DrawingId>`, `HashMap<DrawingId, Str>` | identity is a value (G22) |
| `store.txbx` (`WeakMap` by textbox) | `DrawingTextbox::txbx_src` → `store.txbx_groups` | survives undo (U4c, fixed by name) |
| text from the model (UTF-16, lone surrogates) | `String::from_utf16_lossy` at the emitter (= `TextEncoder`) | A1.4 |

`write_document(pkg, doc, body, sect_pr, hf_parts, opts, save) -> Result<(), DocxError>` is
`writeDocument`: `body`/`sect_pr` are the TS `model` (the session passes its body story and the last
section's `SectPr`), `hf_parts: &[HfPartOut { kind, type, rid, path, story: &Story, dirty }]`,
`opts: WriteOptions { comments, body_sect_refs, track_revisions, footnotes/endnotes: NotesOut, notes,
blocks }`. A TS `throw` in the writer and, until a frontier lands, an emitter stub are `DocxError::Write`
(added, additive).

**Signatures (G23, U6).** `sig::{sig_hash, run_sig, props_sig, table_sig}` are `cyrb53` over the UTF-16
units of a signature text built by the model's own `JsValue::json` (`JsonWriter::for_signature`, added):
media as `"#bytes:<length>"` (`sigReplacer`), and in `SigMode::Canonical` — the **default, G23** — the keys of
every declared object sorted, so two objects differing only in insertion order sign the same.
`SigMode::Ts` keeps the insertion order: its value is the TS `runSig` of the same object (pinned in a unit
test), and it is what the U6 harness of D2 compares the canonical verdict against. The same mode drives
`sameJson` in `lossless.rs` (`write::js::same_json`). Signatures are only ever compared with signatures of
the same code (baseline vs save), never with TS values. Two departures from the TS text, neither changing a
verdict on synced content:
- **W-S1, fast path**: the baseline keeps the installed node (`Arc<Paragraph>`, `Arc<Table>`, shared, not
  copied); a node still behind the same `Arc` at save is pristine without computing anything (A1.3:
  `Arc::ptr_eq` as a content-unchanged fast path, never identity). Cost: the installed version of an edited
  source node stays alive (at most one per node). Save of an unchanged 188 KB body: 3.7 MB → 0.36 MB
  allocated.
- **W-S2, one view**: in a signature text a cell writes its content once (the block view) and a textbox
  once (its blocks plus the view kind). The TS writes a cell's `paragraphs`, `tables` and `blocks` and a
  textbox's `paras` and `blocks`, so the text **doubles per nesting level**: the TS save of
  `quirk/full/nest-tables-31` (31 nested tables) does not finish in 10 minutes. Rust: linear in depth ×
  content (`nest-*-70` round trips in well under a second).

**Media (G24).** `Writer::media_rel_id` and the `mediaOut` flush reuse an existing `word/media/` part only on
full byte equality (the TS compares the length, every 509th / 1009th byte and the last: a different image of
the same length that agrees on the samples became the wrong picture).

**Dynamic regexes (G9, U7).** `write::matchers`: every regex site of the core is a hand matcher, linear
(memoised forward scans), checked against V8. The patterns the TS builds from document values are
templates with the values as **literals** (TS metacharacter / `SyntaxError` behaviour accepted by name):
- `TagPattern { names, name_boundary, attr, attr_boundary, values, tail: SelfClose | SelfCloseOrElement }`
  = `<NAME\b[^>]*ATTR="(?:v1|…)"<tail>`: `dropCommentMarks` (both regexes; the run one is
  `comment_reference_runs`), `patchComments` (commentsIds / commentsExtended / commentsExtensible), and for
  W4/W5 `page-background.ts:189/228`, `hf-ops.ts:71`. A value holding `"` or `>` never matches (in the TS it
  could match across the tag's `>`; only a `durableId` can hold `>`) — accepted by name (W-D6).
- `field_code_groups` = `fieldCodeXml`'s `^lit([\s\S]*?)…lit$`: the lexicographically smallest group lengths
  (what backtracking returns first) by one right-to-left feasibility pass and one left-to-right greedy pass,
  O(k·n); past a 64 MiB work budget the cached results are dropped as when the flat instruction does not fit
  (W-D7; V8 is O(n^k) there).
- `find_literal_ci` = `new RegExp(literal, 'i')` without `u` (uo-text `regexp_canonicalize`, KMP).
- `element_matches` / `remove_elements_lazy` = `<NAME\b[^>]*?(?:\/>|>[\s\S]*?<\/NAME>)` (settings, notes).
- static sites: `has_xmlns`, `has_prefixed_attr`, `max_w_id`, `free_num_ids`, `grid_of`, `rel_id_of`,
  `is_word_rels_path`, `is_empty_element`, `strip_pg_num_attrs`, `replace_txbx_contents`,
  `count_txbx_contents`, `comment_elements`, `para_ids`, `durable_id`, `merge_numbering`, `with_namespaces`,
  `ensure_revision_namespaces`, `track_revisions_on`.
- `String.prototype.replace` with a string replacement is a template (`$&`, `` $` ``, `$'`, `$$`):
  `parts::js_replace_first` / `replace_last_close` (a `$` in a header path or a comment's text does what
  it does in the TS); a function replacement is literal (`insert_before_first`). `slice(…, -1)` on a text
  without `>` cuts a final non-BMP character between its surrogates in the TS, which then encode as two
  U+FFFD: `parts::split_last_unit` gives exactly those bytes.

**The session-free entry (`write::roundtrip`).** D1b parity cannot wait for D2a's `installFullDoc` and
`saveDocxBody`, so it uses docx-core's own lossless harness (`test/lossless.test.ts` `open` + `save`), the
docx-core-level contract of the writer: `install(doc, mode)` = `markSectionBreaks` (ported here: it is the
session's in A5, and this is its only use until D2a) + `SaveState::install` (the baseline); `save(pkg, doc,
state, DirtyHf::{None, All})` = the harness's `hfParts` (unique by path, slots that hold a part), the last
section's references on the body, the comments, the blocks, the sources → `write_document`. The editor's own
install (`syncRunRPr`, the DATE text, note-run marks, `syncSections`, the settle step) and save (notes,
settings, styles, numbering store, background, even/odd headers) are D2a's; their parity is the D2 harness's
(edit scripts, U6 count).

**Parity strategy.** (1) **Round trip** — `js/capture-write-roundtrip.mjs` → `tests/parity_write_roundtrip.rs`:
the harness over the 2,753 corpus docx and the 400 + 352 synthetic packages of R6/R5, variants `none`,
`all` (lossless, headers/footers clean or dirty) and `gen` (read without sources, every part generated:
the gate of the emitter frontiers); per record the part order, which parts differ from the input and the
short SHA-256 of each changed part, decompressed. A Rust save that stops at an emitter stub is skipped and
counted, never accepted. (2) **Surgery** — `js/capture-lossless.mjs` → `tests/parity_lossless.rs`:
`patchRPr`/`patchPPr`/`patchSectPr` over every distinct `w:rPr` (1,041), `w:pPr` (1,500) and `w:sectPr` (163)
of the corpus × 13/10/9 named prop mutations. (3) **Regex** — `js/regex-sites/d1b-core.mjs` →
`tests/regex_d1b_core.rs`. (4) Later, D2's edit scripts compare the saved bytes after every checkpoint.

**Limits.** Every raw parse of the writer (`splitElement`, settings/theme, the notes part, `partByRelType`) is
bounded by the package limits (`Limits::bounded`, uo-opc S1); recursion follows the model's nesting
(bounded at 64 by the reader, G20; `patchRPr`/`patchPPr`'s rejected-change recursion is a loop); every
matcher is linear (memoised scans; `field_code_groups` budgeted).

### What exists (Opus)

| File | Content |
|---|---|
| `write/ctx.rs` | `WriteCtx`, `Writer`, `Lossless`, `SaveState`, `GenNumIds`/`DEFAULT_NUM_IDS`, `MediaOut`, `DEFAULT_SHAPE_THEME` |
| `write/sig.rs` | `sig_hash`/`sig_hash_units` (cyrb53), `SigMode`, `sig_text`, `run_sig`/`props_sig`/`table_sig`, `ParaSig`, `Baseline::take` (iterative over every story), `for_each_node`, `Pristine` (memo + W-S1), `block_src` |
| `write/lossless.rs` | lossless.ts complete: `RPR_ORDER`/`PPR_ORDER`/`SECT_ORDER`/`W14_RPR`, `split`, `attrs_with` + `AttrChanges` (JS object order), `rpr_from_props`, `cleared_rpr`/`cleared_ppr`, `patch_rpr`, `ppr_from_props`, `patch_ppr` (`SectArg`), `cols_xml`, `pg_num_type_xml`, `ln_num_type_xml`, `patch_sect_pr`, `wrap_in`/`inner_of`, `HfRefXml` |
| `write/story.rs` | serialize.ts core: `groups_xml`, `story_blocks_xml`, `story_pristine`, `count_copies`, `blocks_xml`, `para_xml` (+ generated path), `runs_lossless`, `para_sect_pr`, `section_break_xml`, `rpr_xml`, `table_xml`/rows/cells/`wrapped_xml`, `txbx_inner`, `drawing_with_paras`, `object_xml`, `note_xml` |
| `write/parts.rs` | `write_document` / `write_parts`, `patch_comments`, `write_notes_part`, `serialize_blocks`, `serialize_hf_part`, numbering (`numbering_xml`, `merge_numbering`, `write_numbering_part`), `with_namespaces`, `rev_root`, `media_rel_id`, `link_rel_id`, the media flush, `part_by_rel_type` (D6), the replace helpers |
| `write/rev.rs` | rev-xml.ts complete: `RevState` (`begin`, `attrs`, `mark_xml`, `wrap`, `take_used_date_utc`), `ensure_revision_namespaces`, `track_revisions_on`, `write_track_revisions` |
| `write/matchers.rs` | the regex sites above |
| `write/js.rs` | `num_str`, `strict_ne`, `or_num`, `rel_num`, `truthy`, `same_json`, escapes |
| `write/roundtrip.rs` | `mark_section_breaks`, `install`, `save`, `DirtyHf` |
| `write/emit/*` | the frontier files with stubs and the pieces the core needs now: `comment_marks`, `sect_pr_inner` (W1), `once_shape`, `Geometry` (W2), `border_xml`, `pg_borders_xml`, `grid_xml` (W3), `note_props_inner/xml`, `same_note_props`, `empty_notes_part` (W4), `HF_NS` (W4b), the empty case of `text_effects_xml` (W6) |
| shared, additive | `DocxError::Write`; `JsonWriter::for_signature`/`is_signature`/`sorted_keys` + `SigEncoding`; the sorted branch of `object_json`/`object_json_with`; the signature branch of `Cell` and `DrawingTextbox` JSON |
| tests | `parity_write_roundtrip.rs`, `parity_lossless.rs`, `regex_d1b_core.rs`, `memory_d1b_writer.rs`, `nopanic_d1b_writer.rs`, unit tests in `matchers.rs`/`sig.rs`; scripts `js/capture-write-roundtrip.mjs`, `js/capture-lossless.mjs`, `js/regex-sites/d1b-core.mjs` |

### Results (Node 24.15 x64, frozen TS from `UO_TS_ROOT`; R5 landed during this session, so the round trip runs on the real reader)

- **Round trip** (`none`, `all`): corpus 5,506 records, 11,012 facets equal — the TS no-edit save gives every
  part byte-identical to the input for every corpus document, and so does Rust; synthetic (R6/R5 packages,
  `nest-*` deeper than 16 out of the capture, W-S2) 1,482 records, **7,731 facets equal, 30 accepted (D6:
  the five `rel-*` inputs, where uo-opc finds the header the TS `word/${target}` rule misses, so Rust keeps
  it and adds its content type), 0 mismatches**; 0 records stopped at a stub. The synthetic records do write
  (1,288 of them change parts in the TS: body `w:sectPr` surgery, the generated `w:sectPr` of a body without
  one, missing content types and relationships, `withNamespaces`, header references the reader dropped,
  comments): every one equal. Parity rounds: 0 (the replay was clean on its first complete run; the only
  fixes were the capture's own error-class encoding and the D6 acceptance). `gen` (3,494 records): 4 equal,
  3,490 stopped at a stub and skipped (`revisionRuns` 3,167, `paraXmlInner` 197, `legacyOrTypedTblPr` 126):
  the frontiers' gate.
- **Surgery**: 30,000 results (1,041 rPr × 13, 1,500 pPr × 10, 163 sectPr × 9) **equal on the first run**.
- **Regex**: 30 sites × 493 inputs = **14,790 results equal to V8** (5 of them, a numbering text without its
  closing tag that ends in an emoji, equal only after W-D8's U+FFFD rule — byte-exact to what the TS saves).
- **M1** (`memory_d1b_writer.rs`): 92 round trips over corpus documents (both variants), the reader-error
  path, the emitter-stub path, the matchers and the baseline in both modes: 0 B left each.
- **M3**: the save step of the five documents with the most body XML (`sw-*`, 124–188 KB): allocated
  1.8–2.3 × the XML written (budget ≤ 3 × + 64 KiB, asserted), peak 1.4 ×; the install (baseline of 665
  paragraphs) allocates 2.2 MB and keeps 66 KB. Before the fixes found by M3 (W-S1, the story buffer sized
  from the raw groups and the part built in place, the revision-id scan without copies) the same save
  allocated 20 ×.
- **Work**: `nopanic_d1b_writer.rs`: 1,500 corpus documents with mutated parts (document, header, footer,
  settings, numbering, comments, content types, relationships, theme), random signature mode and variant:
  695 saved and reopened, 805 refused by the reader or the writer, no panic; eight 2–3.5 MB hostile texts
  through every core matcher and a 2,000-group field code: each under a second (the first version of three
  matchers was quadratic on texts without `>`/closing tags — fixed with memoised scans before this record).

### Decisions outside the TS semantics (for the milestone-2 gate)

| # | Decision | Why |
|---|---|---|
| W-D1 | `SigMode::Canonical` default (G23), `SigMode::Ts` for the harness; `sameJson` of lossless.ts in the same mode | G23 approved; the TS order-dependence only matters after edits (D2's U6 count decides) |
| W-D2 | W-S1 (`Arc` fast path; the installed node kept) | A1.3; M3 (20 × → 2 ×) |
| W-D3 | W-S2 (one view per cell/textbox in signature texts) | the TS text is exponential in nesting (a hang at depth 31); same verdict on synced content |
| W-D4 | Media dedupe by full bytes | G24 |
| W-D5 | Dynamic patterns with values as literals | G9 |
| W-D6 | `TagPattern` values holding `"` or `>` never match | linear matcher; only a hostile `durableId` differs |
| W-D7 | `field_code_groups` budget 64 MiB scanned (k·n) | U7 |
| W-D8 | `slice(…, -1)` over a final non-BMP character: two U+FFFD | the TS bytes exactly (lone surrogates through `TextEncoder`) |
| W-D9 | `freshId` per document (`SaveState`), `shapeTheme` per save | G7: the TS carries both across documents in the process |
| W-D10 | A part is set only when its text changed | same decompressed bytes; keeps the raw copy of unchanged entries (uo-opc D5) |
| W-D11 | `partByRelType`, relationship targets: uo-opc D6 | "Relationship targets: D6 only" |
| W-D12 | `MEDIA_MIME` own keys only (`constructor` is not a type) | the TS reads `Object.prototype` there |
| W-D13 | The `rel-*` D6 records accepted by name in the round trip | consequence of W-D11 (5 inputs, 30 facets) |
| W-D14 | Emitter stubs return `DocxError::Write("emitter Wn …")` | never a silent wrong string; the replay counts them |

### Emitter frontiers (briefs for the orchestrator; Sonnet, hybrid mode)

**Common to every frontier.** Worktree `rust-core`, no commit/push/stash, LF only,
`CARGO_TARGET_DIR=core/target/d1b-<wN>`. Edit only your `src/write/emit/<file>.rs` (already declared; replace
the stub bodies, keep the signatures — a needed signature change is a stop for the Opus owner of the core),
your tests (`tests/<facet>_<wN>.rs`, `tests/regex_<wN>.rs`, `tests/memory_<wN>.rs`, `tests/nopanic_<wN>.rs`),
your scripts (`js/capture-<facet>.mjs`, `js/regex-sites/<wN>.mjs`) and your declaration file
`core/docs/modules/uo-docx-d1b/<WN>.md` (the nine kinds below). Port 1:1 from the TS (same order of
evaluation — revision ids are numbered in call order, `RevState::attrs` must run exactly where the template
literal evaluates `revisionAttrs` —, same numbers through uo-jsnum, same escapes per site: `esc_text` = `& < >`,
`esc_attr` = `& < > "`, and unescaped where the TS does not escape). Use the core's API: `Writer::{rpr_xml,
para_xml, block_xml, blocks_xml, table_xml, txbx_inner, drawing_with_paras, object_xml, link_rel_id,
media_rel_id, src_text, active, store}`, `w.cx.{rev, limits, mode, media_out, drawing_id, shape_theme,
chain_next, vml_spid, vml_only, emitted_shapes}`, `*w.fresh_id`, `lossless::{split, attrs_with, AttrChanges,
wrap_in, inner_of}`, `uo_opc::xml::raw::set_kid`, `write::js::*`, `write::matchers::*` (and its templates for
your dynamic regexes), `parts::{js_replace_first, insert_before_first, replace_last_close, part_by_rel_type,
split_last_unit}`. Text from the model: `Utf16::to_string_lossy` (U+FFFD for lone surrogates = `TextEncoder`).
No panic on any model or package; float → int only through `uo_jsnum::conv`. Done = `rustfmt --check` on
your files; `cargo clippy -p uo-docx --all-targets --all-features -- -D warnings` (and `--lib --target
wasm32-unknown-unknown`); `tests/grep-bans.sh`, the float-cast check; `cargo test -p uo-docx --all-features`
green with your facet at 0 mismatches (acceptances only by name in this record) and **the round trip with no
new skips** (`cargo test --release -p uo-docx --all-features --test parity_write_roundtrip -- --nocapture`
prints the stubs still hit: your frontier's must be gone from the `gen` variant); an M1 test per public
function incl. error paths.

**The nine declarations** (one table per kind, each row with the TS file:line): (1) numeric parse/format
sites and the uo-jsnum function; (2) regex sites and their matcher (dynamic ones through a core template,
named); (3) template-literal values printed without escaping; (4) object/Map orders relied on (JSON keys,
`Object.entries`); (5) recursions and their bound; (6) module state and where it lives in `WriteCtx`;
(7) `throw` sites → `DocxError::Write`; (8) evaluation order around `revisionAttrs`/`mediaRelId`/
`linkRelId` (side effects on ids and on the package); (9) any deviation (Opus check first).

| Frontier | File | TS source (functions) | Parity facet (besides the round trip) | Order |
|---|---|---|---|---|
| **W1** runs, fields, generated paragraphs | `emit/run.rs` | serialize.ts: `textXml`, `fldCharXml`, `markXml`, `runXml` (custom inline `w:sdt`, notes refs, `ptab`, `sym`, math, `delText`), `fieldOrRunXml`, `nestedFieldXml`, `fieldCodeXml` (over `matchers::{code_parts, field_code_groups}`), `fieldResultXml`, `revKey`, `revisionRuns`, `formulaFieldXml`, `withNoProof`, `genRuns`, `paraXmlInner`, the custom-inline type check | `gen` variant of the round trip (body and headers generated); a function-level capture `js/capture-runs.mjs` over corpus runs read without sources (`runXml`/`fieldOrRunXml` reached through `serializeBlocks` of one-paragraph blocks) | first (the `gen` variant needs it everywhere) |
| **W2** drawing objects | `emit/object.rs` | serialize.ts: `drawingXml`, `oleObjectXml`, `patchDrawingGeometry`, `pictureXml`, `shapeOut`, `docPrName`, `beginShapeContext` (+ fulldoc `forEachTextbox` order), `shapeColor` (uo-jsnum math), `editedShapeXml`, `fillMedia`, `editedGroupXml`, `freshDrawingIds`; shape-xml.ts (all: read half `readShapeFormat` too) | `gen` variant on the drawing-heavy oracle docs; `js/capture-shape-xml.mjs` (`patchShape`, `vmlFallback`, `textboxAlternateContent` over every `wps:wsp` of the corpus × named changes) | with W1 |
| **W3** table props | `emit/table.rs` | table-xml.ts (all), serialize.ts legacy `tblPrXml`, `legacyOrTypedTblPr`, `tcPrXml`, `borderXml`, `borderSetXml`, `TBL_SIDES`/`CELL_SIDES` | `gen` variant on tables; `js/capture-table-xml.mjs` (`patch*`/`*Xml` over every `tblPr`/`tblPrEx`/`trPr`/`tcPr` of the corpus × named changes, as `capture-lossless.mjs`) | with W1 |
| **W4** notes (+ W4b settings, header/footer parts) | `emit/notes.rs`, `emit/settings.rs` | notes.ts (`ensureNoteParts`, `patchSettingsNotes`, `NOTE_STYLES`, `noteMarkField`, `noteRefRun`, `newNoteParagraphs`), settings-xml.ts (all), hf-ops.ts (`hfPartXml`, `copyHfPartXml`, `dropUnusedHfParts`, `pageNumberGroupIds`) | `js/capture-settings-xml.mjs` (each function over the corpus settings/rels/content types × seeded arguments; `ensureNoteParts` on packages without notes) | after W1 |
| **W5** page background and watermark | `emit/background.rs` | page-background.ts write half (`vmlColorAttr`, `pageBackgroundXml`, `writePageBackground`, `WORD_PATTERNS`, `patternGif` + `lzwEncode`, `oneColorGradientColor2`, `resolveColor2`), watermark.ts write half (`watermarkRunXml`, `autoTextBox`, `explicitTextBox`, `pictureBox`, galleries) | `js/capture-page-background.mjs` (every background read by R3 written back, seeded fills; GIF bytes compared) | any time |
| **W6** DrawingML write halves | `emit/fx.rs` | text-effects.ts write half (`fxColorXml`, `fillXml`, `textEffectsXml`), picture-xml.ts write half (all `*Xml`, `patch*`, `newPictureXml`, `DEFAULT_WRAP_POLYGON`, the line-45 dynamic regex through `TagPattern`-like literal matching) | `js/capture-picture-xml.mjs` (`patchPicture` over every picture of the corpus × named `PictureChange`s; `textEffectsXml` over every `textFx`/`openType` R1 reads) | any time |

W1–W3 unblock the `gen` variant and every edited paragraph/table (the D2 harness); W4–W6 are called by D2
commands, not by `write_document`.

### Not done

- Edit-driven parity (needs D2a/D2b ops; the U6 order-tag count runs there — *D2a: done for the D2a scripts, the U6 count and its decision D2a-U6 in "D2a — session (architecture)"*); the `gen` variant is captured
  and waits for W1–W3.
- The emitters W1–W6 (stubs).
- M2 soak of the save (1,000 × open → read → save → reopen: the memory-verifier's, now that R5 exists).
- `write_font_embedding` is `write::fonts` (done earlier); the editor's `saveDocxWithFonts` orchestration is
  D2a's.
- CHANGELOG lines (with the switch).

## D2a — session (architecture)

*(Opus, 2026-11-05, hybrid mode; continues an interrupted D2a session; nothing committed.)* The Opus part of D2
by the skeptic's verdict: the editing session core and the frame every D2b family ports into. Module
`uo_docx::session` (feature `session`, `src/session/`). The TS sources are `universal-write.ts` (the model
half: `installFullDoc` 2340, `saveDocxBody` 8546, `stringifyState`/`popHistory` 9406–9680, `snapshot` 9530,
`type`/`pressEnter`/`pressBackspace`/`pressDelete`/`trackedKey` 9701–9930, `shiftAnchors` 2872, `syncSections`
11004, `syncRunRPr` 16068, the contexts 18738–18850, `toggleTrackChanges` 7944), docx-core `model-ops.ts`,
`revisions.ts`, editor `edit-guard.ts` and `formatting-policy.ts`.

### Shapes

```rust
pub struct Session {
    pkg: Package, doc: Document,                 // the package is written in place at every save (as the TS)
    ctx: EditContext,                            // Body | Cell{anchor,hops,saved} | Note{footnote,id,saved}
                                                 // | HeaderFooter{part,page,saved} | Textbox{outer,para,run,host,focus,page,saved}
    selection: Selection, table_sel: Option<TableSel>, float_sel: Option<u32>,
    bookmark_paras: BookmarkParas,               // name → body paragraph, shifts in a log (U19)
    styles: VersionStore, numbering: VersionStore,   // part texts by version, collected (U12, G26)
    settings: Arc<SettingsStep>,                 // eo/dt/hy/np/bg/bgd: the EDITED values (None = the file's)
    sections: SectionState,                      // sectionProps, nextSectionId, hfParts, last ids/refs, body sectPr/refs
    save: SaveState,                             // D1b: baseline, generated num ids, freshId (per document, W-D9)
    history: History<EditState>, env: Box<dyn Env>, opts: SessionOptions,  // author, tracking, protected, read view, markup
    rev_authors, pending_props, pending: Option<Pending>, next_job, dirty_hf: HashSet<HfPartId>,
    policy: Option<(FormattingPolicy, ResolvedPolicy)>, session_id, generation, quiet, tx: Tx,
}
pub struct EditState {                           // one step = the `stringifyState` keys as shared roots
    body: Story,                                 // m + tb + anc.t (anchors live in the story)
    selection: Selection,                        // s (the body's; a context's is in `context`)
    bookmarks: BookmarkParas,                    // anc.b
    context: ContextStep,                        // ce | nt (+ the note story) | hp (+ the part story) | te
    table_sel, float_sel,                        // ts, fs
    styles, numbering: Option<VersionId>,        // sv, nv
    settings: Arc<SettingsStep>,                 // eo, dt, hy, np, bg, bgd
    deep_hf, deep_notes,                         // hf, nb (deep steps: accept/reject all)
    hf_parts: Arc<[(HfPartId, Story)]>,          // hx
}
```

- **O(touched) snapshot** (U19): a step clones roots only — `Story` is two `PVec`s (chunk pointers), the
  bookmarks two `Arc`s, the settings one `Arc`; a context story (note, header part) is a `Story` clone too.
  Measured on a 15,000-paragraph document: ≤ 18 KB allocated per typed key, the whole keystroke included.
- **`BookmarkParas`** (U19, D2a-M1): the TS rewrites every bookmark value after the edit point at each
  `shiftAnchors`; here a shift `(from, delta)` is appended to a log shared by the steps (`v > from ? max(0,
  v + delta) : v`, applied in order, exactly the TS values) and folded into the base map every 512 shifts.
  An Enter costs O(log) instead of a copy of every bookmark name (2,000 bookmarks ≈ 96 KB before).
- **`SettingsStep`** keeps the edited values only, so the save writes exactly what the TS writes (`evenOdd !==
  null`, `defaultTab !== null`, `hyph`, the note settings, `bgKey` changed).
- **Contexts**: the TS swaps `this.model` to the context's paragraphs; here the context is a path and the
  story is reached through it (`ops::context::story_of`/`story_of_mut`, copy-on-write down to it). Stories are
  stored once (A2), so `reconcileBlocks` has nothing to do; `CellHop { row, col, block }` is the TS
  `{ r, c, b? }` (grid column, `cellAtGrid`).

### The `Command` skeleton (one owner, one `impl Session` module per family)

`Command` is an enum of family enums; `exec(cmd, cx)` dispatches to `exec_<family>`; each family enum and its
`impl Session` block live in one file of `session/ops/` owned by one frontier. A frontier adds variants and
arms in its file only; a family that needs a hook from another family calls a `pub(crate)` method that the
owner declared in its own file (D2a declared every hook the text family needs, with a "not handled" body
until the owner lands: `clear_selected_cells` (F3), `list_enter_on_empty`/`list_backspace_at_start` (F2),
`apply_next_style` (F2); `complete_clipboard`/`complete_pictures`/`complete_drawing` for two-phase commands).

| File | Family | Owner |
|---|---|---|
| `ops/text.rs` | typing, Enter, Backspace, Delete, `trackedKey`, `setSelection` | **D2a** |
| `ops/context.rs` | `enterCell`/`exitCell`, `enterNote`/`exitNote`, `enterHeaderFooter`/`exit…`, `enterTextbox`/`exit…` | **D2a** |
| `ops/settings.rs` | `toggleTrackChanges`, `author`, protected mode, read view, `setMarkupMode`, `formattingPolicy` | **D2a** |
| `ops/format.rs`, `ops/paragraph.rs` | character and paragraph formatting | D2b-F1 |
| `ops/lists.rs`, `ops/styles.rs` | numbering store and lists, styles store and styles | D2b-F2 |
| `ops/tables.rs` | tables (`table-ops.ts`, sort, formulas, styles) | D2b-F3 |
| `ops/sections.rs`, `ops/header_footer.rs`, `ops/page.rs`, `ops/text_layout.rs` | sections/page setup, headers/footers, page design, text-layout options | D2b-F4 |
| `ops/notes.rs` | notes | D2b-F5 |
| `ops/revision_cmds.rs`, `ops/comments.rs`, `ops/bookmarks.rs` | review, comments, bookmarks/links | D2b-F6 |
| `ops/drawing.rs`, `ops/pictures.rs` | shapes, textboxes, pictures (two-phase) | D2b-F7 |
| `ops/clipboard.rs` | copy/cut/paste (two-phase; the paste-tree boundary is Opus) | D2b-F8 |
| `ops/find.rs`, `ops/navigation.rs` | find/replace (the matcher is Opus), headings/navigation | D2b-F9 |
| `ops/references.rs` | fields, TOC, captions, cross-references, manual hyphenation, galleries (`LayoutOracle`) | D2b-F10, after the uo-docx-layout gate |

**The step protocol** (every family): `locked()` → `begin_step(deep, parts)` (`snapshot()`: the state BEFORE
the change; `dirty_hf` of the part being edited; `uw-dirty-change` when it leaves the saved state, `uw-change`
unless quiet) → the change through `paras_mut()`/`story_mut()` → `touch_para(i)`/`touch_structure()`/
`touch_formatting()` → `discard_step()` when nothing changed (`discardSnapshot`: clean again if this step
dirtied it) → `finish()` (the settle step, the history pricing, the version-store collection, the
`ChangeSet`). An `Err` after `begin_step` drops the change set; every op checks its positions before changing
anything (D2a-T1), so no partial change is left.

**The formatting policy** (`policy.rs`, the pure half of `formatting-policy.ts` ported 1:1: `resolve`,
`style_key`, `style_allowed`, `nearest_allowed_style`, `builtin_name_of_key`, `policy_splits_to_plain`,
`sanitize_run_props`, `sanitize_para_props`, `list_kind_of_format`, `policy_list`, `POLICY_GUARDS` as
`guard_allows`): each family enum implements `guard()` → `(TS method name, GuardArg)`; `exec` refuses a
guarded command before it runs (no effect, `uw-blocked`), as the TS wrapper `Kp(rn.prototype)` does.
`policyHiddenIds` stays in the shell (UI).

**Queries**: no `Query` enum in D2a: the session exposes typed accessors (`document`, `view`, `story`,
`paras`, `selection`, `context`, `bookmark_paras`, `styles_store`, `settings`, `history`, `is_dirty`, …); the
binding's codec (G15) builds its queries on them, so a family adds an accessor in its own file instead of a
variant in a shared enum (D2a-Q1).

### The identity rule per TS construction site (U3, G22)

`paras.make_mut(i)` = the TS mutates the object in place: the `ParaId` stays. A TS literal, spread or
`JSON.parse` copy = a new object: `ids.para()` (or `table()`/`drawing()`). Runs are values (no run identity:
the guard decides by text, `edit-guard.ts` `r !== o.run`, D2a-G1); their TS **key order** is part of the state
(U6, below).

| TS site | Rust | Id |
|---|---|---|
| `splitParagraph`: `tail = { runs, props: { ...p.props } }` | `text::split_paragraph` | head keeps; tail new |
| `mergeWithPrevious`: `prev.runs.push(...)`, `splice(i, 1)` | `text::merge_with_previous` | prev keeps; the merged one goes |
| `deleteRange` across paragraphs: first rebuilt in place, the rest spliced out | `text::delete_range` | first keeps |
| `normalizeParagraph`: `{ ...run, props: { ...run.props } }`; `splitAt`: `{ ...textExtras(run), text, props }` | runs rebuilt | key order `rpr, text, props` set on split pieces (U6) |
| `enterCell`/`enterNote` on an empty story: `{ runs: [], props: {} }`; install of an empty body | `ops::context`, `io` | new |
| revisions `mergeNext` (accept a deleted mark, reject an inserted one) | `revisions::merge_next` | as `mergeWithPrevious` |
| `parseState` (undo/redo): every object new | `normalize::JsNormalize` | every `ParaId`/`TableId`/`DrawingId` fresh |

### The two-phase protocol (U9, G25)

A command that needs the shell returns `Outcome::NeedsJobs(jobs)` through `Session::defer(command, jobs)`;
`Job` = `DecodeImage`, `EncodeImage { width, height, rgba, mime, quality }`, `ReadClipboard`, `RenderClip`,
each with a per-session `JobId`. While a command is pending every other `exec` answers `CommandError::Busy`
(the TS awaits inside the element; the shell serialises). `complete(job, result)` takes one answer; when the
last job is in, the owning family's `complete_<family>` applies the results and **only then takes its undo
step** (a cancelled command — `cancel_pending` — leaves no step and no change). Parity feeds the shell's bytes
to both sides; re-encoded bytes are not compared.

### The settle step (G21a) and the `LayoutOracle` (G21b)

`finish()` runs, where the TS `refresh()` runs its layout pass, the layout-independent mutations by name:

| TS | Here | When |
|---|---|---|
| `syncSections()` (body context only) | `SectionState::sync` | after a body step that changed the paragraph list or a section break, after every undo/redo, at install and save |
| `syncRunRPr(this.model.paragraphs)` (`layoutEngine`, `tryFastLayout`, `tryFastTable`) | `settle::sync_paras` over the context's paragraphs | every `finish()` |
| `syncTableRPr` of every body table (`popHistory`) | `settle::sync_story(body, cells)` | every undo/redo |
| install: `syncRunRPr` (body, tables, header/footer slots), `markSectionBreaks`, section ids, DATE/PAGE placeholders, `markNoteRuns` (body, tables, notes) + `syncRunRPr` of the notes, `syncSections`, the baseline | `io::Session::install` | open, new document |

`syncSections` has a no-change path (D2a-S2): with the same break ids and the same `sectPr`/references the
sections are kept, or only their block ranges are moved; block indices come from a binary search over the
table anchors (the TS walks every paragraph and rebuilds every section at every layout; same result —
checked by the scripts test against a full rebuild after every step). The TS fallback "layout failed →
legacy layout + `exitCell()`" does not exist (G21d). The `LayoutOracle` is A4's trait as approved (G21:
`field_values`, `next_hyphenation`), carried by `ExecCx`; no D2a command calls it (the test oracle panics
if one does); F10 uses it.

### The event table (U16)

The session emits the model-derived events in TS order in `ChangeSet.events`; the shell re-dispatches them.

| Event | Source | Emitted by |
|---|---|---|
| `uw-change`, `uw-dirty-change` | session | `begin_step`, `changed`, `discard_step`, undo/redo, `set_dirty` |
| `uw-input` | session | typing |
| `uw-track-changes`, `uw-protected`, `uw-markup`, `uw-formatting-policy-change`, `uw-blocked` | session | settings, the policy guard |
| `uw-cellmode`, `uw-notemode`, `uw-hfmode`, `uw-tbmode` | session | contexts, undo/redo |
| `uw-revisions-changed`, `uw-comments-changed`, `uw-bookmarks-change`, `uw-styles-change`, `uw-theme-change`, `uw-caption-settings`, `uw-sort-error`, `uw-pasted`, `uw-paste-options`, `uw-custom-inline-inserted`, `uw-font-embedding`, `uw-toc-update` | session | the D2b families (variants declared in `command::Event`) |
| `uw-before-input` (cancelable, before the command), `uw-ready`, `uw-zoom`, `uw-hfhover`, `uw-tabletool`, `uw-borderpen`, `uw-side-resize`, `uw-select-objects`, `uw-comment-click`, `uw-file-drop`, `uw-paste-special`, `uw-toc-menu`, `uw-plugin-added`, `uw-plugin-removed` | shell | — |

### Undo: normalisation, history caps, byte accounting (U4, U11, U12, U19)

- **History** (`history.rs`, G5: Write's semantics, a module): the state before the step on undo; undo pushes
  the current state on the other stack (so changes without a step land in redo); 200 steps (`shift()`); dirty on
  every step, undo and redo, never clean after an undo; `discardSnapshot` of the dirtying step makes clean.
  Entries are boxed (24-byte deque slots; the deque growth was 115 KB on one keystroke before).
- **Byte cap** (U19): 64 MiB wasm32 / 256 MiB native. A step's cost is the bytes it does not share with the
  state after it (chunk pointers compared, neighbours inside a changed chunk compared by `Arc`), priced once
  when its successor is final; the version stores' texts are added (G26). Past the cap the oldest undo steps go,
  then the farthest redo steps. Measured: 200 steps on the 15,000-paragraph document count 7.2 MB against
  69 MB of session; the real growth of the session with 200 steps is 1.1 MB.
- **Version stores** (U12, G26): `VersionStore` keeps a version while a step or the current state refers to it;
  collected at every pricing (10,000 versions → ≤ 202 kept).
- **Normalisation at restore** (A3, U4): `JsNormalize` (the `js_object!` macro emits it for every model type,
  `src/js/object.rs`; `normalize.rs` for leaves and containers) reproduces `JSON.parse(JSON.stringify(state))`:
  cleared keys dropped (and their place in the key order), `NaN`/`±∞` → `null`, `-0` → `0`, symbol keys
  (`rpr_link`) dropped, fresh identities, media kept (the image pool), the textbox wrappers kept (U4c, fixed by
  name), and — found by the parity capture — **a textbox's two views become copies** (`ViewsCopied`, the TS
  relinks only the body tables after an undo, so a textbox's `paras` and `blocks` are no longer the same
  objects: the canon writes both, "split"). O(document) per undo, as the TS.

### Save and install over D1b

`save_docx` is `saveDocxBody`: `syncSections` (body context), the header/footer parts of every section
(unique by path, `dirty` = edited since the install), the last section's references on the body, comments,
`blocks` when there are tables or sources, the notes referenced in the body (`noteRefIds`), `trackRevisions` =
the session's tracking, then `write_document` into the session's package with its `SaveState`; then the
settings the session edited (`write_even_and_odd_headers`, `write_display_background_shape`,
`write_default_tab_stop`, `write_hyphenation_settings`), `drop_unused_hf_parts` for the parts no section refers
to any more, and `pkg.save()`. The stores whose writers belong to a family (numbering → F2, styles → F2, page
background → F4, note settings → F5) answer `DocxError::Write("… frontier D2b-Fn")` if dirty — never a silent
wrong file (no D2a command dirties them). Open = `loadDocx`: `.doc` through `doc::convert_doc_to_docx` (feature
`doc`), the reader with sources, the style/numbering stores from the part texts, `readTrackRevisions`, install.

### Parity

Two captures, both replayed exactly (`cargo test --release -p uo-docx --features canon,session --test
parity_d2a_ops --test parity_d2a_session`):

1. **Model ops, Node 24.15** (`js/capture-d2a-ops.mjs` → `tests/parity_d2a_ops.rs`): the docx-core ops through
   the editor's guard (`edit-guard.ts` imported as TypeScript by Node 24's type stripping), `syncRunRPr` with its
   symbol keys after every op, and the JSON round trip of an undo step; 394 corpus documents × 80 seeded ops
   (typing incl. non-BMP text and one-unit deletes that leave lone surrogates, deletes across paragraphs,
   Enter, joins, run props with explicit-`undefined` keys, clear formatting, the tracked twins with two
   authors, accept/reject one or all, undo round trips): **126,868 facets equal, 0 mismatches**. One parity
   round: the textbox views after the round trip (`ViewsCopied`, above).
2. **The element in Chromium** (G17: `js/capture-d2a-session.mjs` → `tests/parity_d2a_session.rs`): Playwright
   1.61 over a local HTTP server of the frozen root, the `<universal-write>` bundle (`publish/index.js`, its
   SHA in the capture), the open default font so the layout pass (and its model mutations) runs after every
   step, `Math.random` = the testkit xorshift32 and `Date` fixed by `addInitScript`, timezone UTC; TS-private
   entry points called directly (`type`, `pressEnter`, `pressBackspace`, `pressDelete`, `stringifyState`,
   `parseState`). Per step: the body as an undo would restore it, the selection, `anc` (table anchors and
   bookmark paragraphs), the events, dirty/can-undo/can-redo/`editsSinceLoad`, and every 8 steps the saved
   `word/document.xml`. 120 documents × 80 steps: **59,256 facets equal, 0 mismatches, 264 accepted by name**
   (D2a-T4: after the first Enter on an empty list item or Backspace at the start of a list item the document
   follows a list rule of D2b-F2; detected by the replay, every later facet of that document accepted).
   Parity rounds: four, each a D2a finding — the tracked delete of a selection leaves the caret at the END
   (`trackedDelete(range, 'end')`); `toggleTrackChanges` is an edit (`changed()`, `editsSinceLoad++`); the
   harness itself must give the element its default font, or the layout pass and its `syncRunRPr` never run;
   the run key order (U6, next).
   The math override of G17 is not installed: no value of these scripts goes through math (recorded in the
   capture metadata); the D2b harness adds it before any family whose model values use math.
3. **The U6 count (G23)**: with the canonical (order-insensitive) signatures of G23 the saved
   `document.xml` differs on **20 facets in 5 of 120 documents**: a run split by an op is the TS object
   `{ ...textExtras(run), text, props }` (key order `rpr, text, props`), its order-sensitive `runSig` differs
   from the baseline, so the TS regenerates the run where the canonical signature calls it pristine (e.g.
   `<w:t>` without the source's `xml:space="preserve"`). G23's own condition ("accepted by name if the harness
   finds no byte difference, else an order tag") applies: the split pieces now record the TS key order
   (`text::text_piece`) and the session signs with `SigMode::Ts` (D2a-U6): **0 differences**. The reader's and
   the writer's no-edit round trip is the same in both modes (D1b); for the gate: confirm `Ts` for the session
   (the alternative, a per-run order tag inside the canonical signature, is a change in `write::sig`).

### Memory (measured)

| Gate | Test | Result |
|---|---|---|
| M1 | `memory_d2a.rs` `m1_session_lives_return_the_memory`: 19 corpus sessions (100 scripted commands of every D2a family incl. contexts, tracking and selections, 50 undo, 50 redo, save, drop), the refusal/lock/bad-job/blank path, the open error, the clipboard ring | 0 B left each |
| M2 | `m2_soak_edit_undo_redo_save`: 1,000 × (open → 100 edits → 50 undo → 50 redo → save → close) over 10 corpus documents | flat: 0 B after warm-up (34,049 B of test scaffolding throughout) |
| M3 | `m3_per_keystroke_on_a_500_page_document` (generated: 15,000 paragraphs, 2,143 bookmarks, 200 tables, 50 sections, 500 PAGEREF fields; 69 MB live after open) | per keystroke, worst of 30: typing 18.3 KB, Backspace 11.5 KB, Enter 52.4 KB, join 51.0 KB (budget 64 KiB, asserted); 200 steps: 7.2 MB counted (≤ 2 × model, asserted), 1.1 MB real growth |
| M5 | `m5_caps` | version stores (10,000 versions → ≤ 202), clipboard ring (24 clips and the byte cap), the bookmark shift log (≤ 512 entries), the history byte cap (64 KiB → 39 steps kept) |

Found by M3 and fixed before this record: the history deque growth (115 KB on one keystroke → boxed entries);
`syncSections` rebuilding 50 sections and a 15,000-entry block index at every Enter (105 KB → the no-change and
moved-ranges paths); the bookmark rewrite on Enter (the shift log); `doomedMarks` walking the whole story
with a map of every bookmark start on each delete (80 KB with 2,000 bookmarks → only the range's paragraphs for
bookmarks and the field stack from `start.para`, same result, D2a-T5).

### Security (no panic)

`nopanic_d2a.rs`: 251 corpus documents × 150 hostile steps (selections at `u32::MAX`, cells by random hops
nested past the tables, notes with ids NaN/−0/1e300, header/footer parts and textbox runs by random index,
every context entered from every other, markup modes, the policy, the read view, typing lone surrogates and
NUL, 300 undo + 300 redo past both ends), then a save that reopens: every save reopened; 75 byte-mutated
documents (17 opened and hammered, 58 refused by the reader). No `unwrap`/`expect`/`panic!`/indexing in
`src/session`; positions from the shell are clamped (D2a-C4).

### Decisions outside the TS semantics (for the milestone-2 gate)

| # | Decision | Why |
|---|---|---|
| D2a-T1 | An op whose position is outside the story returns `OpError::Position` before changing anything | the TS throws a `TypeError`, sometimes after a partial change |
| D2a-T2 | `sameComments`: two `NaN` comment ids are equal | the TS answers by array identity, which every split of a run shares |
| D2a-T3 | `hiddenChar` takes the run rule of `revDisplay` for the markup views without an author filter | the author-filtered views are D2b-F6's |
| D2a-T4 | The list rules of Enter/Backspace (`listEnterOnEmpty`, `listBackspaceAtStart`) and `applyNextStyle` are hooks answering "not handled" until D2b-F2 | the families own them; the session replay detects and accepts them by name |
| D2a-T5 | `doomedMarks` walks only what can change its answer | the per-keystroke budget; same result (proof in the code comment) |
| D2a-S1 | The settle runs `syncRunRPr` over the whole context story every time | the TS fast paths sync only the edited paragraph; the others are already synced (idempotent) |
| D2a-S2 | `syncSections` keeps or relocates the sections when nothing else changed | the TS rebuilds them at every layout with the same result (checked after every scripted step) |
| D2a-M1 | Bookmark shifts in a log folded every 512 | U19; the values are the TS ones |
| D2a-U6 | The session signs with `SigMode::Ts` and the split runs carry the TS key order | G23's condition failed on 20 facets; 0 with this |
| D2a-C1 | A note is edited through its top-level paragraphs | the TS flattens the note's cells into its editing list (`flattenBlocks`); D2b-F5 decides with the notes family |
| D2a-C2 | After an undo in header/footer mode the session re-enters the part edited before the pop | the TS asks the layout which part shows on the same page; D2b-F4 replaces it with an oracle question |
| D2a-C3 | Re-entering a textbox after an undo (`reenterTextbox`) is D2b-F7's; D2a returns to the outer context | needs `contextTextboxRuns` and the layout's object |
| D2a-C4 | Carets given to `enterCell`/`enterNote` are clamped to the story | the TS takes them as given (an out-of-range caret then throws later) |
| D2a-E1 | No change set at open | `loadDocx` dispatches `uw-protected`; the shell knows it opened |
| D2a-Q1 | No `Query` enum; typed accessors | a shared enum would be edited by every frontier |
| D2a-G1 | The guard decides "the original run" by its text | runs are values; same verdict on every capture |
| D2a-A1 | Default author "Author" | the TS default follows the UI language; the shell passes the name |

### For the milestone-2 gate

1. D2a-U6: confirm the order-sensitive signatures in the session (with the TS key order recorded where the ops
   build runs), or ask for a per-run order tag inside the canonical signature (`write::sig`, D1b).
2. D2a-C2: the header/footer re-entry after an undo needs "which part does page N show" from the layout —
   one more `LayoutOracle` method (`hf_part_on_page`) or a shell argument to `undo`.
3. The note editing list (D2a-C1): the TS flattens the cells of a note into its editing paragraphs — keep the
   TS shape (a second story view) or edit notes as stories like cells (a behaviour change on notes with tables).

### D2b frontier briefs (Sonnet unless named; hybrid mode)

**Common to every frontier.** Worktree `rust-core`, no commit/push/stash, LF only, `CARGO_TARGET_DIR=
core/target/d2b-<fN>`. Edit only your `src/session/ops/<files>.rs` (the family enum, its `impl Session` block,
its `guard()`, the hooks declared for you there), your tests (`tests/*d2b_<fN>*`), your scripts
(`js/capture-d2b-<fN>*.mjs`) and your declaration file `core/docs/modules/uo-docx-d2b/<FN>.md`. Port 1:1 from
`universal-write.ts` (the model half of each method; DOM, canvas and chrome stay in the shell) and the docx-core
/ editor model files named below. Every model-changing method follows the step protocol (above) exactly where
the TS calls `snapshot()`, `discardSnapshot()`, `changed()` and `refresh()`; every object the TS creates by a
literal or spread takes a new id and the TS key order (`obj::set`, `obj::assign`, `obj::spread`,
`obj::set_key_order`); every number through uo-jsnum; every regex a hand matcher with its V8 rows. Hooks of
another family: call the owner's `pub(crate)` method; if it does not exist yet, add a stub in the OWNER's
file with a "not handled" body and name it in your declaration (the owner fills it). Done = clippy clean
(native and wasm32), `tests/grep-bans.sh` and the float-cast check, `cargo test -p uo-docx --all-features`
green, an M1 test per command incl. error paths, a no-panic test with hostile arguments, and **parity through
both harnesses**: (a) a Node capture of your pure model files (as `capture-d2a-ops.mjs`), (b) your commands
added to `capture-d2a-session.mjs` (new op codes: the TS public method or private entry; the `paras`, `sel`,
`anc`, `ev`, `flags`, `docxml` facets, plus a facet of your own state where the body does not show it — e.g.
`parseState(...).hp`, `.nt`, `.sv` — and the part texts you write). Declarations (one table per kind, TS
file:line): numeric sites; regex sites; key orders built; identity per construction site; two-phase jobs;
events; the hooks used/declared; decisions outside the TS semantics (Opus check first).

| Frontier | Files | TS source | Notes |
|---|---|---|---|
| **F1** character + paragraph formatting | `ops/format.rs`, `ops/paragraph.rs` | `toggleRunProp`, `setUnderline*`, text effects, `setFontSize`/`growFont`, `setFontFamily`, colours, highlight, `clearFormatting`, `changeCase` (`text-case.ts`), char spacing, format painter, `selectSimilarFormatting`, the `pendingProps` of a caret; alignment, indents, spacing, shading, borders, tabs (`setTabStops`), `setParagraphLayout`; `CLEARED_RUN`/`CLEARED_PARA` (899–896) | uses `guarded::apply_run_props`/`track_apply_*`; `pending_props` is the session's (`set_pending_props`) |
| **F2** lists + styles | `ops/lists.rs`, `ops/styles.rs` | `numbering-store.ts`, `list-library.ts` (generated data), `styles.ts`, `style-sheet.ts`, `word-styles.ts`; `toggleList`…`setListLevel`, `applyStyle`…`deleteStyle`, `syncStyleSheet`, `syncNumbering`; the hooks `list_enter_on_empty`, `list_backspace_at_start`, `apply_next_style`; the save of the stores (`writeNumberingPart(numberingOut)`, `writeStylesPart`) — replace the two `DocxError::Write` refusals in `io.rs` by calls to your `pub(crate) fn save_*` | the stores are `VersionStore`s (set/restore/collect) |
| **F3** tables | `ops/tables.rs` | docx-core `table-ops.ts` (incl. `TOps.relink`: no-op here, stories stored once), `table-sort.ts` (uo-text collation), `table-formula.ts` (uo-jsnum `pow`), `table-style-edit.ts`; the editor's table methods, `tableSel`, `clearSelectedCells` | the cell context is D2a's (`EnterCell`); the D2b harness needs the math override for formulas |
| **F4** sections, page, header/footer, text layout | `ops/sections.rs`, `ops/page.rs`, `ops/header_footer.rs`, `ops/text_layout.rs` | `section-ops.ts`, `hf-ops.ts`, `page-background.ts`/`watermark.ts` write halves (W5 emitters exist), `page-design.ts`, `cover-templates.ts`, `hf-templates.ts`, `text-layout.ts`; `effectiveSection`'s refresh of line numbers/columns/vertical alignment (complete `SectionState::effective`, D2a's file: hand the change back to the D2a owner); `settings.even_odd`/`default_tab`/`hyphenation`/`background` | D2a-C2 |
| **F5** notes | `ops/notes.rs` | editor `notes.ts`, docx-core `notes.ts` (W4 emitters), `insertFootnote`…`convertNotes`, the note settings (`settings.note_settings` + its save) | D2a-C1 |
| **F6** review, comments, bookmarks | `ops/revision_cmds.rs`, `ops/comments.rs`, `ops/bookmarks.rs` | `revisions.ts` (editor) and the review methods (accept/reject with deep steps: `begin_step(true, …)`), `revisionAuthors` colours, markup options; comments; bookmarks (`BookmarkParas::map_mut`, `nextBmId` per document) | `revisions.rs` (docx-core) is D2a's and ported |
| **F7** drawing objects and pictures | `ops/drawing.rs`, `ops/pictures.rs` | `shape-ops.ts`, `picture-ops.ts`, `picture-xml.ts`/`shape-xml.ts` (W2/W6 emitters exist), `insertImage`/`changeImage*`/`setImageAdjust`/`compressImages` as two-phase commands, `floatSel`, `reenterTextbox` (D2a-C3) | math override in the harness; textbox `ViewsCopied` after undo (decide with the gate) — **done** (record `uo-docx-d2b/F7.md`: parity 12,200 + 29,647 equal over 2,400 Chromium steps, 0 mismatches, 8 accepted by name (F7-D1, F7-D6); open decisions F7-D1–D4, D10 and D11 for the gate) |
| **F8** clipboard (Opus for the paste-tree boundary) | `ops/clipboard.rs` | `copy`/`cut`/`paste` (two-phase `ReadClipboard`/`RenderClip`), `paste-html.ts` rules over the neutral tree (G15), `ClipboardRing` (D2a), policy sanitize (`policy::sanitize_*`) | the `Clip` value type is D2a's (`clipboard.rs`) |
| **F9** find + navigation (Opus for the matcher) | `ops/find.rs`, `ops/navigation.rs` | `find-engine.ts` (uo-text tables, step budget), `navigation.ts`, `moveHeading`… `selectAll`, `setSelectionRanges` (the extra ranges: add them to the session through an accessor in your file) | |
| **F10** the layout family (after uo-docx-layout gate 2) | `ops/references.rs` | `references.ts`, `toc.ts`, fields (`refreshFieldCache` → `LayoutOracle::field_values`, `setFieldResult`, quiet steps `set_quiet`), captions, cross-references, manual hyphenation (`next_hyphenation`), galleries (previews through a session query) | Opus review of the oracle use |

### What exists

| File | Content |
|---|---|
| `session/mod.rs` | `Session`, `ExecCx`, `SessionOptions`, `MarkupMode`, the step protocol, `exec`/`defer`/`complete`/`cancel_pending`, `undo`/`redo` (`popHistory` with the note pre-entry, the deep steps, the contexts), the settle step, the pricing, `take_state` |
| `session/io.rs` | `OpenOptions`, `OpenError`, `open` (docx, `.doc`), `new_blank`, `install`, `save_docx` |
| `session/state.rs` | `EditState`, `ContextStep`, `CellHop`, `TableSel`, `SettingsStep`, `BookmarkParas`, `VersionId`, step cost |
| `session/history.rs`, `versions.rs` | the history (caps, dirty, pricing), the version stores |
| `session/text.rs`, `revisions.rs`, `guard.rs` | model-ops.ts, revisions.ts, edit-guard.ts complete, and the guarded wrappers |
| `session/settle.rs` | `syncRunRPr`, `markNoteRuns`, the DATE/PAGE placeholders, `SectionState` (`resetSections`, `syncSections`, `effectiveSection` D2a part) |
| `session/normalize.rs` | `JsNormalize` (the undo JSON round trip) |
| `session/policy.rs`, `clipboard.rs`, `command.rs`, `env.rs` | formatting policy, clipboard ring, `Command`/`Job`/`Event`/`ChangeSet`, `Env`/`FixedEnv` |
| `session/ops/{text,context,settings}.rs` + 19 family stubs | D2a's families; the D2b files with their enums, `guard()`, hooks |
| outside `session/` | `lib.rs` (`pub mod session` under the feature); `model/run.rs` `ViewsCopied` + `DrawingTextbox::copies` (hidden, additive; the canon writes the copied views); `js/object.rs` already emitted `JsNormalize` |
| tests | `session_d2a.rs` (8), `parity_d2a_ops.rs`, `parity_d2a_session.rs`, `memory_d2a.rs` (M1/M2/M3/M5), `nopanic_d2a.rs` (2), `d2a_support/`; unit tests in `history.rs`, `policy.rs`, `clipboard.rs` (8); captures `js/capture-d2a-ops.mjs`, `js/capture-d2a-session.mjs` |

### Not done

- The D2b families (briefs above); the save of the stores they own (refused loudly until then).
- `EditState.settings.note_settings` and `hyphenation` are typed but never set by D2a (F4/F5).
- The math override of the Chromium harness (designed; needed from F3/F7 on) and the multi-range selection
  (`extraSel`, F9).
- The wasm binding (`UoWriteSession`, M4) and the codec (G15): uo-wasm's.
- CHANGELOG lines (with the switch).

## D4 — .doc (frontier briefs)

*(Opus brief, 2026-11-03, written with the `odraw` port; the D4 port itself is Sonnet, hybrid mode.)*
Scope: the rest of `write/packages/docx-core/src/doc/**` (frozen `main`) after what already moved:
`cfb.ts` → `uo_opc::cfb` (done), `officeart.ts` + the record half of `bytes.ts` + `loadDrawings` of
`reader.ts` + `preset-map.ts` → `uo_drawingml::odraw` (done, feature `legacy`; record in
uo-drawingml.md, "odraw — OfficeArt"). Output: `uo_docx::doc::convert_doc_to_docx(bytes, &DocLimits)
-> Result<Vec<u8>, DocError>` (feature `doc`, which enables `uo-drawingml/legacy`), then the normal
D1a reader opens the docx. C# `DocBinary/*` (7,030 lines) is the type guide only.

### Frontiers, files and order

Non-blank lines of the TS; Rust files under `crates/uo-docx/src/doc/`.

| Frontier | TS | Lines | Rust | Needs |
|---|---|---|---|---|
| **F0** foundation (first, small) | `index.ts`, `bytes.ts` (the `ByteReader` half: `u8/i8/u16/i16/u32/i32/sub/utf16`), `xmlw.ts`, `DocFormatError` of `fib.ts` | 45 + 50 + 78 | `mod.rs` (`is_word_binary`, `convert_doc_to_docx`, `DocError`, `DocLimits`), `bytes.rs`, `xmlw.rs` | uo-opc `cfb`, `zip` |
| **F1** reader core | `fib.ts`, `text.ts`, `fkp.ts`, `sprm.ts`, `fonts.ts` | 107 + 115 + 144 + 66 + 75 | `fib.rs`, `text.rs`, `fkp.rs`, `sprm.rs`, `fonts.rs` | F0 |
| **F2** properties | `props.ts` (`Chp`/`Pap`/`Tap`/`Sep`, the "marked" keys, `applyChp/Pap/Tap/Sep`) | 771 | `props.rs` | F1 (`sprm`) |
| **F3** styles and lists | `stsh.ts` (`readStsh`, `StyleResolver`), `lists.ts` | 218 + 146 | `stsh.rs`, `lists.rs` | F2 |
| **F4** reader assembly | `reader.ts` (`DocReader` minus `loadDrawings`), `pictures.ts` (PICF, `picFxOf`, `shapeBlip`, `blipAt`), `formfields.ts` | 431 + 130 + 93 | `reader.rs`, `pictures.rs`, `formfields.rs` | F1–F3, `odraw` |
| **F5** OOXML part emitters | `ooxml-props.ts`, `styles-xml.ts`, `numbering.ts`, `settings.ts` | 323 + 190 + 77 + 263 | `ooxml_props.rs`, `styles_xml.rs`, `numbering.rs`, `settings.rs` | F2, F3 (parallel to F4) |
| **F6a** body writer | `docx-writer.ts`: build/package, stories, paragraphs and runs, fields and form fields, tables (`renderBlocks`), sections, notes, comments, headers/footers, bookmarks | ≈ 1,000 | `docx_writer/{mod,body,fields,tables,stories}.rs` | F4, F5 |
| **F6b** drawing writer | `docx-writer.ts`: anchors (`Fspa`), `wsp`/`wpg`/`pic`, `oaFillXml`, `oaColor`, line/arrow/dash, `wordArtXml`, `backgroundXml`, `xfrmXml`, media (`mediaTarget`) | ≈ 500 | `docx_writer/drawing.rs`, `docx_writer/media.rs` | F6a skeleton, `odraw` |

Order: F0 → F1 → F2 → F3 → (F4 ∥ F5) → F6a → F6b (F6b can start once F6a's `StoryCtx`/rels/`out`
types compile). Each frontier compiles with clippy clean (native and wasm32) before its facet runs.

### What `odraw` gives D4 (use it, do not re-port)

- `DocReader.loadDrawings` → `odraw::read_word_drawings(table, fc, lcb, &OdrawLimits::WORD)` (after
  D4's own `lcb`/range check is the same; `read_word_drawings` repeats it); `shape(spid, hdr)`,
  `backgroundShape()`, `bse(pib)`, `masters.has(spid)` are methods/fields of `WordDrawings`.
- `decodeBlip(rec, r.blipBudget)` → `odraw::decode_blip(&rec, &mut budget, Flavor::Word, &limits)`
  with **one** `BlipBudget::document()` per conversion, shared by `shapeBlip`, `blipAt` and the PICF
  pictures in the TS call order (the order changes which picture the budget refuses).
- `readSpContainer`/`readFbse`/`recsIn`/`readRec` (PICF in `pictures.ts`) → `odraw::read_sp_container(..,
  Flavor::Word)`, `read_fbse`, `recs_in`, `read_rec`; `OA.*` → `odraw::rt::*`; `FSP.*` → `odraw::fsp::*`.
- `shape.props.get(id)?.value` / `.complex` → `PropTable::value(id)` / `get_complex(id)` (the 0x197
  dash array, 0x145/0x146 vertices, 0x380 names).
- `presetFor(type, adjust, box.cx || 1, box.cy || 1)` → `msospt::preset_for(.., PresetVariant::WordSlides)`
  with the caller's `|| 1` kept; the adjust loop (`pv(0x147 + i) | 0`) is `msospt::raw_adjust`.
- Blip bytes are `Cow` borrowed from the streams: media go into the zip without a copy.

### Parity (Node 24.15 x64, frozen TS from `UO_TS_ROOT`)

- **Capture** (F0 writes it with the harness, each frontier adds its facet):
  `UO_TS_ROOT=<frozen checkout> node core/crates/uo-docx/js/capture-doc.mjs` → `tests/parity/doc.capture`.
  Per input `.doc`: (1) `convertDocToDocx(bytes)` unzipped: the part list in zip order and each part's
  decompressed bytes as `len:SHA-256` (`parts`), or the error class (`error`: which `DocFormatError`
  branch — encrypted, pre-Word-97, not CFB, missing stream, corrupt); (2) the model of the result:
  `readFullDocument(DocxPackage.load(docx))` through `js/canon.mjs` `document` (`model`, the A6
  digest), so a part difference that the reader does not see is told apart from one it does;
  (3) per-frontier `DocReader` facets, digests of the canonical stream: `fib` (the FIB fields and every
  `fcLcb` pair), `text` (pieces, `decodeText` as UTF-16 code units), `fkp` (CHPX/PAPX runs and their
  grpprls), `props` (`applyChp/Pap/Tap/Sep` results per run/paragraph, marked keys in insertion
  order), `stsh`, `lists`, `reader` (sections, notes, comments, bookmarks, FSPAs, textboxes, form
  fields, PICF infos), and for F5 each emitted part's text (`styles.xml`, `numbering.xml`,
  `settings.xml`) before the body writer exists.
- **Replay**: `cargo test --release -p uo-docx --features doc,canon --test parity_doc` (CI corpus);
  the local corpus under `UO_DOC_CORPUS=<dir> cargo test … --test parity_doc_local` (opt-in, hashes
  committed).
- **Zip bytes are not compared** (fflate `zipSync` level 6 vs uo-opc's writer); parts are, exactly.
- **Corpus**: the 11 repo fixtures (`write/packages/docx-core/test/fixtures/doc`, CI; their twins
  `*.word.docx` are Word's own conversion, a reference for reports only, not parity); **the U15/G18
  gap**: the repository's Word COM tool `write/tools/doc-lab/gen-fixtures.ps1` (`SaveAs2` format 0)
  can turn the 2,742 oracle docx into Word-written `.doc` files — run by the maintainer on a machine
  with Word, never by an agent; the generator invocation and the SHA-256 list are committed
  (`tests/parity/doc-corpus.sha256`), the files stay local (G18); plus generated mutations of the
  fixtures recorded as edits (as `odraw.capture` does: `edits=pos:val`, cuts) aimed at the CFB
  directory, the FIB `fcLcb` table, the piece table (odd compressed `fc`, overlapping and reversed CPs),
  FKP pages (`crun`, offsets), grpprls (truncated sprms, unknown opcodes, `sprmPHugePapx`), STSH and
  LST/LFO counts, PLC counts larger than their stream.
- **Memory**: M1 convert each fixture and each error class; M2 1,000 × convert the fixtures, flat at
  0 B; M3 allocated ≤ k × input recorded per fixture and per limit (`odraw` alone: ≤ 30 × the
  OfficeArt content).
- **Fuzz**: `doc_convert` (whole `.doc` bytes, small `DocLimits`; seeds: the fixtures, their mutations,
  `odraw_seeds` for the drawing part); `odraw_records` already runs.

### What each frontier declares (in this record, "Stage 3 — D4", one block per frontier)

As A7's nine items, with the `.doc`-specific cases named:

1. **Numbers**: every `parseInt`/`Number`/`Math.round` (`docx-writer.ts` ×22 hot spots, e.g.
   `parseInt(c1, 16)` at 1414) and the uo-jsnum function used; every `x | 0` / `x >>> 0` /
   `(x << 16) >> 16` as an explicit wrap; **fractional offsets**: `text.ts` stores
   `fc: compressed ? fcVal / 2 : fcVal`, so an odd `fcVal` gives a fractional `fc` and `r.u8(fc + i)`
   reads `bytes[1.5]` = `undefined`, which `compressedChar` passes on and `String.fromCharCode` turns
   into U+0000 — capture it, do not round it away.
2. **Text**: everything is UTF-16 code units (`String.fromCharCode` per CP in `decodeText`,
   `docx-writer.ts` 653–701, `fonts.ts`, `formfields.ts`); keep `Vec<u16>` until `xmlw` escapes, which
   drops lone surrogates and C0/`FFFE`/`FFFF` (`stripInvalid`); the 8-bit pieces map through
   `compressedChar` (the cp1252 table of `text.ts`); `toUpperCase` in `styles-xml.ts` through
   `uo_jsnum::text`.
3. **Regex sites** (spec-table rows, hand matchers, linear): `/^\s*FORM(TEXT|CHECKBOX|DROPDOWN)\b/i`,
   `/^\s*SHAPE\b/i`, the field-argument `re.exec` loop at `docx-writer.ts:1229`, `/^\s|\s$/` (space
   preserve), `styles-xml.ts` `split(/\s+/)` and `replace(/[^A-Za-z0-9-]/g, '')`, `fonts.ts` alt-name
   test; JS `\s` (Unicode space set) is not ASCII space.
4. **Iteration order**: `attrs()` emits `Object.entries` order (insertion, integer-like keys first —
   check every attribute object built with numeric keys); the marked-key sets of `props.ts` decide
   which properties are written and in which order; `Map` orders of rels/media/styles.
5. **Recursion**: `renderBlocks` recurses on the table depth (`itap`, a `u16` from the file), field
   nesting, groups (bounded in `odraw`); each made iterative or bounded by `DocLimits` with the
   outcome past the bound named.
6. **State**: `DocxWriter` instance counters (`docPrId`, ids, rels, media keys) are per conversion;
   no process-global state.
7. **`try/catch`**: `convertDocToDocx` turns any throw into `DocFormatError` ("corrupt or not
   supported"); every internal catch with the partial result kept.
8. **Bounds and budgets**: every offset `u64`, every count checked against its stream length before
   allocating (PLCs, FKP `crun`, STSH `cstd`, LST/LFO, SttbF), a work budget per input (CP × runs,
   pieces), `DocLimits` with the C# `DocBinary` caps where they exist; media deduplicated by full bytes
   (G24, not `ext:length:FNV` of samples: accepted by name, with the U8 quirk pair in the corpus).
9. **Errors**: `DocError` variants mirror the 14 `DocFormatError` throw sites by class; messages in
   English (parity compares the class, never the Portuguese text — a CHANGELOG line for the hosts that
   showed it).

Plus, for F6: the docx part names, order and the `[Content_Types].xml`/rels emission order exactly
as the TS (they are compared as parts), and `ConvertOptions.docProps` (default true).

## Stage 3 — D4 (.doc converter): declarations per frontier

Sonnet port, hybrid mode, the frontiers F0 → F1 → F2 → F3 → F5 of the brief above (F4 and F6 are the next
agents'). Rust files in `core/crates/uo-docx/src/doc/` (feature `doc`, which turns on `uo-drawingml/legacy`);
capture `js/capture-doc.mjs` → `tests/parity/doc.capture`, replay `tests/parity_doc.rs` (one test, every
facet that exists, `Report::assert_clean`); `tests/memory_doc.rs`, `tests/nopanic_doc.rs`; shared test
corpus `tests/doc_support/mod.rs`; fuzz target `doc_convert` (`fuzz/src/doc.rs`). TS paths are in
`write/packages/docx-core/src/doc/`.

### Corpus and harness (all frontiers)

`doc.capture`: the 11 fixtures (`doc/<name>`), **1,644 generated mutations** (`mut/<name>/<tag>-<k>`: `edits=pos:val,...`
on the file bytes and `cut=len`, aimed by walking the CFB sectors of the fixture at: the CFB header, directory and
FAT; the FIB counters, flags, `nFib`, the fc/lcb pairs and the `ccp` counts; the Clx (odd compressed `fc`,
reversed and overlapping CPs, `lcbPcdt`, markers); FKP pages (`crun`, offsets, page numbers); grpprl sprm bytes
(unknown opcodes, `sprmTDefTable`, `sprmPChgTabs`, `sprmPHugePapx`); the STSH (`cbStshi`, `cstd`, `cbStd`, name
`cch`); `PlfLst`/`PlfLfo` counts; PLC sizes; random noise; cuts) and generated inputs: **2,500 grpprls** (`gen/grpprl/<k>`,
sprms drawn from every opcode `props.ts` handles plus random ones, truncated ones, long and short `PChgTabs`,
`TDefTable` with right and wrong sizes, table rows, `sprmCMajority`), **700 style sheets**, **700 list tables** and **800 DOPs**
(see F3 and F5). The capture is 7.7 MB (the generated tables are stored as hex). Per input the facets `input` (`len:sha16` of the rebuilt file),
`isword`, `rd` (the class of the `new DocReader(bytes)` failure or `ok`), `convert`, `parts`, `model` (F6, captured
now, replayed when F6 lands) and the digests of each frontier. **Run twice: byte-identical.**
The TS runs in a worker with a 1.5 GB heap: V8 aborts the process on out-of-memory, and a worker dies alone; an
input that exhausts it (1 of 1,645 so far: a mutation that makes the TS writer loop on a huge count) is left out and
counted in the capture metadata (`left-out-ts-memory`). The mutation generator keeps the `ccp` counts at or below
10^6 for the same reason (`decodeText` builds `totalCp` characters).

### F0 — foundation (`bytes.rs`, `xmlw.rs`, `mod.rs`)

1. **Numbers.** `ByteReader` takes `u64` offsets (a `usize` wraps on wasm32) and reads zero past the end, as the
   TS. The one fractional offset of the format, `fc / 2` of an odd compressed piece (`text.ts`), reads
   `bytes[1.5]` = `undefined` in the TS: `ByteReader::at_f64` is `uo_jsnum::conv::js_index` (the typed-array
   index rule), and the callers decide what undefined becomes (item 1 of F1). No `parseInt`/`Math.round` in F0.
   `String(v)` of a number attribute: `AttrVal::Int` is `i64::to_string` (every number of the `.doc` writer is
   integer-valued; `i64` is exact where the TS number is, below 2^53), `AttrVal::Num` is
   `uo_jsnum::format::to_js_string`. No float → integer `as` cast (`float-casts.sh`, run by hand with `doc` on).
2. **Text.** UTF-16 code units end to end: `ByteReader::utf16` returns `Vec<u16>` (a lone surrogate stays), the
   model of the strings is `crate::text::Utf16`; `esc_text_units`/`esc_attr_units` drop what `stripInvalid` drops
   (C0 but TAB/LF/CR, U+FFFE, U+FFFF, lone surrogates) before escaping `& < > "` in that order, so the result is
   valid UTF-8; `esc_text`/`esc_attr` are the same over `&str` for the writer's own constants.
3. **Regex sites.** None in F0 (`stripInvalid` is a loop in the TS).
4. **Iteration order.** `Attrs` is a vector of `(name, Option<value>)` in insertion order; `set` of an existing
   key keeps its first position (JS object semantics), `None` is `undefined` (not written), `Bool(true)` is `"1"`,
   `Bool(false)` is not written, `Str("")` is written (`=""`). JavaScript moves integer-like keys first; no
   attribute name of the `.doc` writer is integer-like (all are `w:...`, `xmlns:...`), and F6 declares any that is.
5. **Recursion.** None.
6. **State.** None: `content_ns()` rebuilds its string per call, `ns::*` are constants.
7. **`try/catch`.** `isWordBinary` (try/catch → false) is `read_cfb(..).is_ok_and(..)`; `convertDocToDocx`'s
   catch-all ("corrupt or not supported") is `DocError::Corrupt`.
8. **Bounds and budgets.** Reads are checked (`usize::try_from`, `checked_add`); `DocLimits` is defined with the
   limits the frontiers need (`max_text_units` 2^28 native / 2^26 wasm32, `max_string_units`, `max_work`,
   `string_units_per_byte`); a limit is a `DocError::Limit` value.
9. **Errors.** `DocError` mirrors the 14 `DocFormatError` throw sites by class: `NotCfb` (index.ts:37), `Cfb` (reader.ts:110),
   `Encrypted` (reader.ts:114, 135), `Obfuscated` (reader.ts:135, the `fObfuscated` variant), `NoWordDocument` (117),
   `PreWord97` (125, 132), `FibTruncated` (fib.ts:65), `FibSignature` (68), `NoTableStream{one}` (140), `NoClx`
   (text.ts:43), `NoPcdt` (54), `EmptyPieceTable` (58) and `Corrupt` (index.ts:43, the catch-all); plus `Limit`
   (the Rust port's limits: a difference listed by name where the TS has none) and `NotYet`. `class()` gives the
   names the capture uses (`classOf` of the script maps the Portuguese messages to them). Messages are English.
   **Not done in F0:** `convert_doc_to_docx` answers `NotYet` for a Compound File (F4 + F6), `NotCfb` otherwise.

Replay: `input`, `isword` on 1,655 inputs: equal.

### F1 — reader core (`fib.rs`, `text.rs`, `fkp.rs`, `sprm.rs`, `fonts.rs`, and `open.rs`)

`open.rs` is the head of `DocReader`'s constructor (`reader.ts` 106-142: the CFB, the encryption and pre-97
checks in the TS order, the FIB, the table and `Data` streams): the replay of the `rd` facet needs it, and F4's
`DocReader` borrows its `DocStreams`. `text::total_cp` is the constructor's `totalCp`.

1. **Numbers.** `fc + lcb > table.length` in `u64`. `n = Math.floor((lcbPlc - 4) / 12)`, `readPlc`'s
   `Math.floor((lcb - 4) / (4 + cbData))` and `Math.floor(lcb / 4) - 1`: `i64::div_euclid` (floor of a possibly
   negative dividend). `pn & 0x3fffff` and `pn * 512` in `u64`. `Math.max(0, cb)` of an `i16`: `.max(0).unsigned_abs()`.
   `(lo + hi) >> 1` in the binary searches (`i64`/`usize`, no overflow). **Fractional offsets (the brief's
   item):** `Piece.fc` is an `f64` (`fcVal / 2` is exactly representable), `decode_text` reads a compressed piece with
   an integer `fc` in place and one with a fractional `fc` as `bytes[x.5]`: undefined → U+0000, captured, not
   rounded away (the `clx-fc` mutations with `fcRaw = 0x40000000 | (fc*2+1)` are in the corpus); `fc_of_cp`, `run_at`
   and `run_index_from` take and compare `f64`. The FIB `ccp*` are `i32` (`r.i32`); the pairs are `u32`. No `x | 0`,
   `>>> 0` or `(x << 16) >> 16` in F1; no float → integer `as` cast.
2. **Text.** `decode_text` builds `Vec<u16>`: gaps `0x20`, the end `0x0D`, `compressedChar` (the cp1252 table of
   0x80-0x9F; the five unmapped bytes stay as they are), `String.fromCharCode(...chunk)` and its 8,192 flush are not
   observable and not ported. Font and alternative names are `Utf16`; an empty name is `Font{i}` (decimal `i`).
3. **Regex sites.** One: the `fonts.ts` alt-name test, a class over code units (no `u` flag; `\udddd` is a lone
   surrogate unit): `is_garbage_unit` (units 0-0x1F, 0xFDFD, 0xCDCD, 0xDDDD, 0xFFFD, 0xFFFF); linear.
4. **Iteration order.** `sortRuns` is a stable sort by `fcStart` (V8's TimSort is stable): `sort_by_key` (stable);
   pieces stay in table order (the table is not sorted, a corrupt one is binary-searched as is, as the TS);
   FKP pages are visited in PLC order with a `seen` set (membership only).
5. **Recursion.** None (the `prls` generator is an iterator; PLC and FKP walks are loops bounded by their stream).
6. **State.** None: every function is pure over its streams (`readPlc` returns a per-call value).
7. **`try/catch`.** None in these files. In `DocStreams::open` a Compound File chain cycle met while reading a stream
   is a plain `Error` of the TS (not a `DocFormatError`, outside the constructor's `try`): `DocError::Corrupt`.
8. **Bounds and budgets.** Every `fc + lcb` is checked against its stream before any read; `read_plc` allocates `n + 1`
   `u32` with `n` bounded by `lcb` ≤ the stream. The piece loop stops at the end of the table: an entry whose first
   CP is past it reads zeros (`cpEnd <= cpStart`, skipped), so the TS's walk of up to 357 million zero entries
   (`lcbPcdt` up to 2^32) adds nothing (an exact equivalence, not a limit). `decode_text` counts the units it pushes
   (overlapping pieces push again: a text longer than `totalCp`) and fails with `DocError::Limit{TextUnits}` past
   `DocLimits::max_text_units`: the TS builds the string until V8's limit (2^29 - 24) and throws a RangeError (class
   `corrupt`) or exhausts memory; **a listed difference on hostile input only**. FKP: pages visited once, `crun` ≤ 255,
   so runs ≤ 255 × pages ≤ stream / 2; grpprls are borrowed slices (no copy); fonts ≤ `cData` ≤ 65,535 and each name is
   bounded by its own record (`lim = min(o + cb, end)`). Measured (M3, `tests/memory_doc.rs`): the whole F1 pipeline
   allocates 0.8-1.2 × the input on the 11 fixtures (peak 0.5-0.8 ×), asserted ≤ 3 ×; M1 0 B on every fixture and
   every error class; M2 1,000 passes flat at 0 B.
9. **Errors.** As F0: `open` and `read_piece_table` return the classes of item 9 of F0; the facet `rd` compares the
   class on all 1,655 inputs (the corpus has 12 classes: ok 1,395, no-clx 61, cfb 53, no-pcdt 30, fib-signature 30,
   no-table-stream 18, obfuscated 17, encrypted 15, empty-pieces 14, pre-word97 13, no-word-document 5,
   fib-truncated 4).
   **Data-shape deviations from the TS:** `Fib` keeps the 93 named pairs (`fc_lcb(i)` for `i` ≥ 93 is zeros, the TS
   would read the file's real pair; no caller asks); `PieceTable.prcs` and `FcRun.grpprl` borrow the streams
   (`'a`), so a `DocReader` in F4 borrows its `DocStreams`.

Replay (facets `rd`, `fib`, `text`, `fkp`, `fonts`, `sprm`): **12,045 comparisons equal, 0 mismatches, 0 accepted**
over 1,655 files and 1,500 grpprls.

### F2 — properties (`props.rs`)

`Chp` and `Pap` are structs of `Option` fields generated with their key enums (`ChpKey`, `PapKey`, 56 and 60 keys, in
the order of the TS interfaces up to the capture's `chp-keys`/`pap-keys` metadata, which the replay compares) by one
`macro_rules!`: `has`, `copy_key` (`chp[k] = style[k]`), `clear_key` (`delete chp[k]`), `same_json` and `field` (the
digest). `Tc`, `Tap`, `Sep` are plain structs. `apply_chp(chp, &prl, &mut ChpCtx, &mut KeySet)`, `apply_pap(.., &mut
PapCtx)`, `apply_tap`, `apply_sep`, `finish_tap`, `prune_none_borders`, `brc_none` and the readers (`brc80`, `brc_new`,
`shd80`, `shd_new`, `color_ref`, `ico_color`, `lspd`, `default_chp`, `default_sep`) are the TS functions one to one;
`ChpCtx` carries `base`, the `applyCharStyle` function (`&mut dyn FnMut(u16) -> Chp`) and `paraStyle`.

1. **Numbers.** Every operand is a typed `ByteReader` read (`opU8` → `p.u8()`, `opI16` → `p.i16()`, …), kept in a
   field of its own type (u8, u16, i16, i32, u32). Fields the sprms accumulate are wider: `hps` is `i32`
   (`Math.max(2, (hps ?? 20) + i8 * 2)`: a `u16` plus at most 254 per sprm, below 2^31 for any grpprl), `dxaLeft` and
   `itap` are `i64` (`(dxaLeft ?? 0) + i16`; `Math.max(0, (itap ?? 0) + i32)`), the table `centers` are `i64`
   (`+= dxa`, `-= w`, `+= delta`), all exact where the TS number is (below 2^53; a grpprl cannot reach 2^37
   sprms). `Math.min(9, Math.max(1, istd + d))` and the outline level `Math.min(9, Math.max(0, …))` are `clamp`s in
   `i32` over an `i8` step. `colorRef`: `(v >>> 24) === 0xff` on a `u32`, `(r << 16) | (g << 8) | b` of three bytes
   (24 bits, no wrap). `tbd & 7`, `(tbd >> 3) & 7`, `grf >> n & m` on `u8`/`u16`. `(i - first) % 2` in `usize`.
   No `x | 0`, `>>> 0` (outside `colorRef`) or `(x << 16) >> 16`; no float → integer `as` cast.
2. **Text.** None (no strings in `props.ts`).
3. **Regex sites.** None.
4. **Iteration order.** The touched sets are `KeySet`, an insertion-ordered set (a JS `Set`: `add` of a present key keeps
   its place, `delete` then `add` moves it to the end); their order is in the digest (`chp`… facets). `tabsCleared` is
   `[...Set]`: insertion order, no duplicates. The key order of the TS `Chp`/`Pap` objects is not observable (only
   `Object.keys` in `setAll`, which deletes them all) and is not kept. `setAll`'s restore of the `PRESERVED` keys is dead
   code in the TS (both call sites pass the target itself as `keep`, emptied first): `*chp = st.clone()`. `sprmCMajority`
   compares `JSON.stringify(chp[k]) === JSON.stringify(probe[k])`: equal when both are absent or the values and the key
   order of the objects are equal: `Option` equality, and a border read by `brcNew` (key order `color, width, …`) never
   equals one read by `brc80` (`width, type, color, …`), so `Brc` carries `from_new`, an extra field that exists only for
   this comparison (Shd and Symbol have one key order). The probe's own `dummy` set order does not matter (the keys are
   independent).
5. **Recursion.** `sprmCMajority` applies its embedded grpprl with an empty context, whose `paraStyle` is absent, so a
   nested `sprmCMajority` returns at once: depth 1.
6. **State.** None; `applyChp` and the others take every input as a parameter (`ChpCtx` is mutated by `sprmCIstd` and
   `sprmCPlain`, as the TS).
7. **`try/catch`.** None.
8. **Bounds and budgets.** The structural sprms of a table row and the tab sprms cost time and memory the TS leaves
   unbounded; three **listed differences on hostile input only**: `MAX_TABS` = 256 tab stops per paragraph (the filter
   per added tab makes a grpprl of thousands of `sprmPChgTabs` quadratic; Word allows 64), `MAX_TAP_CELLS` = 4,096 cells
   per row (Word: 63) and `MAX_TAP_WORK` = 2^24 elements visited by the structural sprms of one row (`sprmTInsert`,
   `sprmTDelete`, `sprmTDxaCol`; a private `Tap.work_left`), past which those sprms are ignored. A real file never nears
   them (the corpus, 1,655 files and 2,500 grpprls, never reaches them: 0 mismatches). `sprmTDefTable` has at most
   255 cells and `shdArray` is bounded by its operand. Measured (`tests/memory_doc.rs`): M1 0 B on 400 generated grpprls
   and on every run of the 11 fixtures (at most 52,856 B allocated for one grpprl); M2 1,000 passes flat at 0 B; M3 the
   hostile grpprl of 10,000 × `sprmTInsert` of 255 cells allocates 917 KB (peak 459 KB) where the TS builds 2.55 million
   cells, and 10,000 more `sprmTDxaCol` over the full row take 88 ms.
9. **Errors.** None: every function is total (an operand past the end reads 0 as in the TS). **Data-shape deviations from
   the TS:** `Brc.from_new` (item 4); `Tap.work_left` (item 8); `Pap.istd` is a plain `u16` (the TS interface has it
   required); `Tap.shdRaw/shdDef/shd80` are `Vec<Shd>` (the TS type admits `undefined` entries, no producer writes
   one); `Sep.colWidths/colSpacings` are `Vec<Option<i16>>` (JS array holes); `Tc.brcSet` and `mar` and `Tap.padding` are
   arrays `[top, left, bottom, right]`; `tableGrpprl` is in `Pap` (the interface has it; no code of the TS sets or reads
   it). The `Pap` spread `{ ...base.pap, … }` the writer uses is `Pap::clone` plus `clear_key`.

Facets `chp` (no style context), `chp2` (a paragraph style, a character-style function and `sprmCPlain`/`sprmCMajority`),
`pap`, `pap2`, `pap3` (three starting states: empty, `istd 3` with indents and tabs, `istd 12` with an outline level;
each with the `onIstd` calls and `pruneNoneBorders`), `tap` (with `finishTap`), `sep`: every CHPX and PAPX grpprl of
each file (all prls through every applier, which ignore the other classes), the `Sepx` of each `PlcfSed` entry
through `applySep`, and 2,500 generated grpprls (a third are table rows: a `sprmTDefTable` then table sprms with small
operands; a tenth a character grpprl ending in a `sprmCMajority` over values of the style; the rest random sprms of
every class). Coverage of the generated set (TS side): 794 rows with cells (46 with more than 7, 20 built by
`sprmTInsert` alone), 759 rows with touched cells, 219 `pap` runs with tab changes (52 with several cleared
positions), 90 `onIstd` calls, 284 `sprmCMajority`, 31 `sprmCIstd` applications.

Replay: **40,310 comparisons equal, 0 mismatches** (all facets so far, 1,655 files and 2,500 grpprls). One port bug
found by the first replay: three `t('rmarkDel' | 'rmarkIns' | 'fldVanish')` marks I had left out (628 `chp`/`chp2` facets
mismatched, all of them that one cause).

### F3 — styles and lists (`stsh.rs`, `lists.rs`)

`read_stsh(&Fib, table, &DocLimits) -> Result<StyleSheet, DocError>` and `read_stsh_at(FcLcb, ..)` (the pair `fc`/`lcb`:
the generated inputs and F4/F5 share it), `StyleResolver::{new, resolve, apply_char_style, resolve_char, style, clear}`,
`read_lists(&Fib, table) -> Lists` and `read_lists_at(lst, lfo, table)`. The structs borrow the table (`DocStyle.papx/chpx/tapx`,
`Lvl.grpprl_*`).

1. **Numbers.** Typed reads (`u16`, `i16`, `i32`, `u32`, `u8`) with the masks and shifts of the TS (`w0 & 0x0fff`,
   `(w1 >> 4) & 0x0fff`, `w2 & 0x0f`, `grf & 0x0001`…, `bits & 0xf`); `(off - fc) & 1` and `(o - std) & 1`
   (`ToInt32` keeps the parity of a number below 2^34): the parity of the `u64`; `cbSTDBaseInFile || 10` (0 → 10);
   `o += 2 + cch * 2 + 2` and the UPX walk in `u64`; `Math.min(cch, 0x100)`; `cLst` is an `i16` (a negative count makes no
   list, at most 32,767), `lfoMac` a `u32`, `counts[i]` a `u8`; the depth tests `depth < 32` and `chain.length < 32`.
   `DocStyle.istd` is a `u16` (the loop runs below `cstd` ≤ 65,535). No float → integer `as` cast.
2. **Text.** Names are UTF-16 (`Utf16`): `utf16(o + 2, cch)`, the first `,` found in code units splits the name from the
   aliases (`indexOf(',')`, `slice`), the aliases may be empty (`Some(empty)`, the TS `''`); list text `xst` is
   `utf16(o + 2, min(cch, 0x100))` units, the markers 0-8 are units too.
3. **Regex sites.** None.
4. **Iteration order.** `styles` is in `istd` order with `None` for the `cbStd` 0 slots; the memo `Map`s are only looked up;
   `charChain` builds root → leaf (`unshift` is `insert(0, ..)`); `seen` is a membership set. **The results depend on the
   order of the `resolve` calls** (a chain longer than 32 links and a cycle are cut at the depth the first call reached,
   and the memo keeps that result): `stsh` resolves ascending, `stsh2` with a fresh resolver descending, and 28 of the 700
   generated sheets give different results in the two orders (replayed equal to the TS in both). F4/F5 keep the TS call
   order of `resolve`.
5. **Recursion.** `resolve` recurses to at most 33 frames (`depth < 32`): a loop collects the frames that miss the memo
   down to a memo hit or a style without a usable parent, then computes them from the deepest up and memoizes each, which
   is what the returns do (a cycle repeats the same `istd` in several frames: each frame is computed and the last write
   wins, as in the TS). `charChain` is a loop (it continues through styles without a CHPX but stops at a repeated one or
   at 32 CHPXs).
6. **State.** The memo and the character-chain memo live in the `StyleResolver` (one per reader; `clear()` empties
   them); nothing is global. The TS returns the memoized object itself and callers copy it with a spread before changing
   it: `resolve` returns an `Arc<ResolvedStyle>` and the callers `clone()` the `Pap`/`Chp`.
7. **`try/catch`.** None.
8. **Bounds and budgets.** A style name is read at the offset the style gives, **not bounded by its own record**, so
   overlapping records multiply a small table (65,535 styles of 3 bytes each claiming 65,535 units: the TS allocates
   8 GB): `read_stsh` counts the units it reads and fails with `DocError::Limit { StringUnits }` past
   `DocLimits::string_budget` (`min(max_string_units, max(2^20, 8 × table length))`): **a listed difference on hostile
   input only** (the corpus never hits it). `cstd` ≤ 65,535 styles; the UPX walk is bounded by `cupx` ≤ 15 and `stdEnd`;
   the memo holds at most one result per style. Lists: `cLst` ≤ 32,767 entries (a count past the table reads zeros, as
   the TS), levels are read only while 28 bytes remain in the table, `lfoMac` entries only while 16 bytes remain in the
   LFO range, and every LFOLVL consumes 8 bytes of it, so one LFO adds at most 255 zero overrides past the end. Measured
   (`tests/memory_doc.rs`): M1 0 B on every fixture and every error class and the string-budget error path; M2 1,000
   passes of styles + resolution + lists flat at 0 B; M3 1.6-2.2 × the input allocated on the fixtures (asserted ≤ 20), and
   the hostile sheet of 65,535 styles (262 KB) peaks at 45 MB, 692 B per resolved style (a `Pap` and a `Chp` of `Option`
   fields), the worst case that `cstd` allows.
9. **Errors.** `read_stsh`: `DocError::Limit` only (item 8); `read_lists`, `StyleResolver`: total. **Data-shape deviations from
   the TS:** `StyleResolver` owns its `StyleSheet` (`resolver.sheet`; the TS has `reader.stsh` and `reader.styles.sheet` as
   one object), results are `Arc`-shared, `Lvl`/`DocStyle` borrow the table (`'a`), `DocStyle.priority` is `Some` exactly when
   `cbSTDBaseInFile >= 18`.

Facets: `stsh` (the sheet's tables, then every style resolved in ascending order, then the ids past the end, 0xFFF and
0xFFFF), `stsh2` (a fresh resolver, descending), `stsh3` (`resolveChar`, `applyCharStyle` over the root CHP and over a
paragraph's CHP), `lists`; over the files and mutations (`PlfLst`/`PlfLfo` counts, STSH counts, `cbStd` and name `cch`), and
**700 generated style sheets** (`gen/stsh`: up to 40 styles with chains past the 32 cut-off, cycles, self and missing and
nil bases, empty slots, `cbSTDBaseInFile` 10 and 18, names with aliases and wrong `cch`, grpprls from the generator,
truncated bodies: 13,132 styles in all) and **700 generated list tables** (`gen/lists`: 1,413 lists, 2,864 levels, 1,773
overrides of which 837 with formatting, wrong `cch` and counts, truncated tables).

Replay: **48,690 comparisons equal, 0 mismatches, 0 accepted** (all facets so far: 1,655 files, 2,500 grpprls, 1,400
generated tables). No port bug found by the first replay of F3.

### F5 — OOXML part emitters (`ooxml_props.rs`, `styles_xml.rs`, `numbering.rs`, `settings.rs`)

`ooxml_props`: `r_pr_inner(&Chp, &KeySet<ChpKey>, &PropCtx, with_style) -> String`, `p_pr_inner(&Pap, &KeySet<PapKey>, &PropCtx,
&PPrOpts)`, `brc_xml`, `shd_xml`, `tabs_xml`, `jc_val`, `lcid_tag`, `hex`, `num_fmt_of`, `PropCtx { fonts, style_id }` (`style_id: &dyn
Fn(u16) -> Option<Cow<str>>`, two lifetimes), `PPrOpts { base_tabs, num_id, r_pr, sect_pr, with_style }`. `styles_xml`: `sti_name`,
`style_name`, `style_id_map(&styles) -> StyleIds`, `build_styles(&mut StyleResolver, fonts, &PropCtx, &StyleIds, num_id_of)`.
`numbering`: `lvl_text`, `build_numbering(&Lists, &PropCtx) -> Option<String>`. `settings`: `read_dop(bytes, n_fib) -> Dop`,
`build_settings(dop_bytes, n_fib, fonts, ftc_fe, footnotes, endnotes)`. They take the pieces of the `DocReader` they read, not a
reader (F4 does not exist yet).

1. **Numbers.** Every attribute number is an integer: `AttrVal::Int(i64)` (`String(v)` of an integer; `Math.abs(ls.line)` of an `i16`,
   `-l1` and `-dxcLeft1` negations in `i64`, `Math.min(8, ilvl)`, `Math.abs(ilfo)`); a colour is `toString(16).toUpperCase().padStart(6,
   '0')` of 0-0xFFFFFF (`format!("{c:06X}")`, `auto` for -1), `hex8(v)` is `(v >>> 0).toString(16).toUpperCase().padStart(8, '0')`:
   `format!("{:08X}", v as u32)` (`as u32` on the `i32` `lsid`/`tplc` is the `>>> 0`). `Dop`: `f32 & (1 << n)` for n ≤ 30 reads the bit
   of the `u32` (the TS number is converted to int32, which does not change bits below 31); `copts80hi`/`copts60` bit tests with
   `1 << bit` for bit ≤ 15; `(copts | 0xffffdc00)` and `(copts2 | 1)` are `u32` ORs: the TS holds the signed int32 result, which
   only `>>> bit & 1` reads afterwards, the same bits (the replay's `dop` digest reads them as `i32` where the TS has the signed value);
   `r.u16(10) || 720`; the zoom range test. `(pap.dxaLeft ?? …)` etc. as in F2. No `parseInt`/`Math.round`; no float → integer cast.
2. **Text.** Attribute text is UTF-16 (`AttrVal::Units`): font names, style names, aliases, `lvlText`; `escAttr` of the writer strips and
   escapes as in F0. The Portuguese literal `Estilo {istd}` (the name of a nameless built-in-range style) is output text and stays
   as the TS writes it, as the other literals of the parts. `toUpperCase` of the first character of each word of an English built-in
   name: the names are the fixed table and ASCII, so `char::to_uppercase` (identical on ASCII) is enough, no document text reaches it;
   user style ids drop every code unit that is not `[A-Za-z0-9-]`.
3. **Regex sites.** `/^toc (\d)$/` (the prefix `toc ` and one ASCII digit: `\d` is `[0-9]` without the `u` flag), `split(/\s+/)` over
   the ASCII English names (runs of the ASCII space), `replace(/[^A-Za-z0-9-]/g, '')` (a unit filter, over the English id and over the
   document's style name): all hand matchers, linear, none dynamic.
4. **Iteration order.** `attrs()` in insertion order (F0; `Attrs::set` keeps the first position, `w:u`'s `w:color` is added after
   `w:val`); `[...clearPos].sort((p, q) => p - q)` is a numeric sort of unique values; `COMPAT` is a table in the order of
   `CT_Compat`; `styleIdMap` is a JS `Map` in insertion order (built-in styles by `istd`, then the others by `istd`): its consumers only
   `get`/`has` and build a lowercase set, so `StyleIds` is a hash map and the replay digests the pairs in the TS order (`styleids`);
   `sti_name` is computed by index (no table kept: nothing global, the M1 gate).
5. **Recursion.** None (the resolver's recursion is F3's). `build_styles` resolves style 0 first, then each style and its parent in
   the TS order: **the resolver memo makes the output depend on the calls made before it** (the TS body writer renders the paragraphs,
   which resolve styles, before `styles.xml` is built): F6 must call `build_styles` after the body, with the same resolver.
6. **State.** None: `styleIdMap`'s `used` set and `freeId`'s are per call, no counters survive a call.
7. **`try/catch`.** None.
8. **Bounds and budgets.** `style_id_map` is linear where the TS is quadratic: for each style the TS probes `base`, `base2`, `base3`…
   from the start, so 20,000 styles with one name cost 2×10^8 probes; ids that are taken stay taken, so the port resumes each base
   (lower-cased) at the last suffix it used (and the "a", "a0", "a1" sequence of the nameless ones likewise) and gives the same ids
   (unit test with 20,000 styles under 2 s; the generated sheets with repeated names are in the replay). `tabs_xml` is O(final × base)
   over at most `MAX_TABS` (F2). Output size is proportional to the input (a style, a level, an override per record). Measured
   (`tests/memory_doc.rs`): M1 0 B on every fixture and error class for the whole part pipeline (styles, numbering, two settings, DOP) and for
   the property emitters over 300 generated grpprls; M2 1,000 passes flat at 0 B; M3 4.3-11.4 × the input allocated on the fixtures
   (peak 1.5-2.2 ×; the generated XML is the output), asserted ≤ 15.
9. **Errors.** None: every emitter is total. **Data-shape deviations from the TS:** the emitters take the readers' pieces (resolver, fonts,
   lists, DOP bytes + `nFib` + `ftcFE`) instead of a `DocReader`; `PropCtx` has two lifetimes and returns `Cow<str>` ids; `PPrOpts.with_style` is
   a `bool` defaulting to true (`withStyle !== false`); `Dop.copts`/`copts2` are `Option<u32>` bit patterns (item 1); `StyleIds` is a hash
   map (item 4).

Facets: `xml.styles`, `styleids`, `xml.numbering`, `xml.settings`, `xml.settings2` (with notes), `dop` over the files and their mutations (the TS
`buildStyles`/`buildNumbering`/`buildSettings` over a fresh `DocxWriter`'s `propCtx`/`styleIds`/`numIdOf`); `rpr` and `ppr` (the
`rPrInner` with and without the style and `pPrInner` with three option sets, over every run grpprl of each file and every generated grpprl,
with fonts that need escaping and a `styleId` that is sometimes absent); the same `xml.styles` over the 700 generated style sheets (long
chains, cycles, repeated and non-ASCII names), `xml.numbering` over the 700 generated list tables, and **800 generated DOPs** (`gen/dop`:
sizes 0 to 640 around the thresholds 88, 92, 410, 520, 600, `nFib` 0xC1 to 0x112, random flag bits).

Replay: **69,350 comparisons equal, 0 mismatches, 0 accepted** (all facets so far: 1,655 files, 2,500 grpprls, 2,200 generated tables).
Port bugs found by the first replay of F5: none; the only mismatch was in my `dop` digest (signed versus unsigned `copts`, item 1).

### Results, checks and what is left

- `cargo test -p uo-docx --features doc,canon` (parity, memory, no-panic, unit tests of every file), `rustfmt`, `clippy` native and
  `wasm32-unknown-unknown` with `--features doc` on `src/doc/**` and the doc tests (clean), `core/tests/float-casts.sh` (run by hand with
  `doc` on: no float → integer cast), `core/tests/grep-bans.sh` (clean on my files; it currently fails on another agent's
  `tests/parity_shape_xml.rs`).
- Fuzz: `doc_convert` (`fuzz/src/doc.rs`, selector byte for the small `DocLimits`, seeds: the 11 fixtures and a spread of the capture's
  mutations): 3.5 million executions in 90 s of the stable driver, overflow checks on, 0 crashes, slowest execution 128 ms. It runs
  the converter (which answers `NotYet`) and every structure reader and emitter that exists.
- **What F4 needs from F0-F3 and F5** (all in `uo_docx::doc`): `open::DocStreams::open` (the constructor head of `reader.ts`: streams, FIB,
  encrypted/pre-97 checks in the TS order) and its `Fib`; `text::{read_piece_table, total_cp, decode_text, piece_at, fc_of_cp}`
  (`Piece.fc` is an `f64`, `fc_of_cp` gives `None` for the TS `-1`); `fkp::{read_plc, read_chpx_runs, read_papx_runs, run_at,
  run_index_from, expand_huge_papx}` (runs borrow the streams: **`DocReader<'a>` borrows its `DocStreams`**); `fonts::read_fonts`;
  `stsh::{read_stsh, StyleResolver}` (the resolver **owns** the `StyleSheet`: `reader.styles.sheet` is `reader.stsh`; keep the TS call
  order of `resolve`); `lists::read_lists`; `props::{apply_*, default_sep, finish_tap, ...}`; the DOP slice of the reader (`dop.lcb &&
  dop.fc + dop.lcb <= table.length ? table.subarray(...) : empty`) for `settings`. Its facets (`reader`: sections, notes, comments,
  bookmarks, FSPAs, textboxes, form fields, PICF) are not in `doc.capture` yet; the capture already holds `convert`, `parts` and
  `model` for every input, which F6's replay turns on (`NOT_YET` in `tests/parity_doc.rs`). F6: the `ConvertOptions.docProps` and the
  limits are not defined yet; `DocLimits::max_work` is reserved for the body writer.
- (Superseded by the F4 and F6 blocks below: F4, F6a and F6b exist and `convert_doc_to_docx` writes the package.) Not done by scope in F0-F5: a local-corpus replay (`parity_doc_local`, the Word COM
  `.doc` files of the 2,742 oracle documents: run by the maintainer on a machine with Word, G18; nothing committed for it yet).

### F4 — reader assembly (`reader.rs`, `pictures.rs`, `formfields.rs`)

TS `reader.ts` (minus `loadDrawings` = `odraw::read_word_drawings`, called in `DocReader::new`), `pictures.ts`, `formfields.ts`.
`DocReader<'a>` borrows its `DocStreams`; `styles: StyleResolver` owns the sheet; `drawings: Rc<WordDrawings>`; `blip_budget: Cell<BlipBudget>`
is the ONE budget of the conversion (`BlipBudget::document()`), spent by `shape_blip`, `blip_at` and the PICF pictures in the TS call order.

1. **Numbers.** CPs are `i64` (a story base plus a `u32`); file offsets `u64`. `Math.ceil((fc - base) / width)` is `int_of(ceil(..))` (`numeric.rs`:
   an exact integer below 2^53 rebuilt from two `ToUint32` halves, else 0: no float -> int cast); `Piece.fc` stays `f64` (an odd compressed `fc`
   gives x.5, as in the TS). Story counts are `max(0, i32)`. `readSections`: `Math.abs(i16)` is `i16.max(0)` then `unsigned_abs`; a `fcSepx` of
   `0xFFFFFFFF` is the "no SEPX" sentinel. FSPA flags are `>>`/`&` on a `u16`. PICF: sizes are `i16`, scale `u16` (0 -> 1000),
   `(dxa - cropL - cropR) * mx / 1000` in `i64` then `f64` (exact), `Math.max(1, ..) * 635` and `Math.round` through `uo_jsnum::math`; `picFxOf`:
   contrast/brightness `/ 65536` (`pictureBrightness` is read as `i32`, the TS `| 0`), `Math.round(x * 100000)`; the Boolean bits test
   `(v >> (bit + 16)) & 1` on a `u32` (bits <= 18: the same as the TS int32). `ffDataXml`: `cch` is `min(u16, 0x7fff)`; `fc + 0x44 + 10` is a `u64`
   sum (the TS adds JS numbers); a negative `fc` is refused as in the TS.
2. **Text.** Strings are `Utf16` (`Xst`, STTB entries, form-field text; Latin-1 PICF names are widened unit by unit); authors and bookmark names
   are `Rc<Utf16>` shared with the owners table. Comment initials are `min(cch, 9)` units.
3. **Regex sites.** None in these files.
4. **Iteration order.** The annotation-bookmark ranges are a JS `Map` keyed by tag (a later tag replaces the earlier): a `HashMap` only queried by
   key, never iterated. Notes, comments, bookmarks, FSPAs and text boxes come out in PLC order.
5. **Recursion.** None (`paragraph_at` is a loop with the TS guard of 100,000 iterations; `sttb`/`xst_array` are loops).
6. **State.** The BLIP budget and the string budget are per `DocReader`; no globals.
7. **`try/catch`.** None in these TS files; a hostile read is a value: `None`, an empty list or `DocError::Limit`.
8. **Bounds and budgets.** PLC counts go through `read_plc` (checked against the stream); `spend_strings` charges every `Xst`/STTB string against
   `DocLimits::string_budget(table.len())` (**a declared difference on hostile input only**: the TS allocates what the cch fields claim); `sttb`
   stops at `lcb`; `read_inline_picture` clamps `lcb` to the stream; BLIP inflation is bounded by the shared `BlipBudget`. Measured
   (`tests/memory_doc.rs`): M1 0 B on every fixture, error class and the string-limit path (`m1_f4_reader`); M2 1,000 passes flat at 0 B; M3
   1.3-2.0 x the input allocated on the fixtures (asserted <= 20).
9. **Errors.** `DocReader::new`: `NoClx`, `NoPcdt`, `EmptyPieceTable`, `Limit { TextUnits | StringUnits }`; `comments`, `sttb`, `bookmarks`,
   `revision_authors`: `Limit { StringUnits }`; the rest is total. **Data-shape deviations:** plain structs for the TS object literals;
   `shape(spid: i64, hdr)` refuses a negative spid (never in the map).

Facets: `sections`, `notes`, `comments`, `bookmarks`, `subs`, `fspas`, `textboxes`, `ffdata`, `picf`, `shapes`.

### F6a/F6b — the writer (`docx_writer/{mod,body,fields,tables,stories,drawing,media}.rs`)

TS `docx-writer.ts` (1,599 lines): `mod.rs` (package, relationships, `[Content_Types].xml`, `fontTable`, `ConvertOptions { doc_props }`, the work
budget), `body.rs` (`collectParas`, `renderParagraph`, `renderRuns`, run buffer, revisions, bookmark and comment markers, special characters,
form-field data), `fields.rs` (field-instruction matchers), `tables.rs` (`renderBlocks`, `renderTable`, tblPr/trPr/tcPr), `stories.rs`
(`renderMain`, `sectPr`, header/footer parts, notes, comments), `drawing.rs` (anchors, `wsp`/`wpg`/`pic`, fills, lines, WordArt, background,
`xfrm`), `media.rs`. The call order of the TS is kept (the style resolver's memo and `rev_next` depend on it): the body is rendered BEFORE
`build_styles`, as F5 required.

1. **Numbers.** Attribute integers are `AttrVal::Int(i64)`; the TS numbers that can be fractional (`Math.round(x / 12700 * 10) / 10`, gradient
   positions, rotations) are `AttrVal::Num` formatted by `uo_jsnum::format::to_js_string`; every `Math.round/max/min/abs` is `uo_jsnum::math`;
   `(rot | 0)` is `to_int32`; `(v >>> 0).toString(16).toUpperCase().padStart(n, '0')` is `format!("{:0nX}")` of the `u32`; `parseInt(c1, 16)` of
   `oaColor` reads the 6-digit hex string the code itself produced (no free text reaches it). `Math.ceil((fcEnd - p.fc) / cs)` as in F4
   (`int_of`). EMU products (`twips x 635`) are `i64`. Ids (`docPrId`, bookmark ids, `rev_next`, note ids) are per-conversion counters (note
   ids saturate at `u32::MAX`, unreachable under the limits). No float -> int `as` cast (`core/tests/float-casts.sh` clean with `doc` on).
2. **Text.** UTF-16 until `xmlw` escapes (lone surrogates and C0/`FFFE`/`FFFF` dropped, F0). The run buffer merges text by the revision wrapper key
   (`ins|author|date`, units). The Portuguese literals the TS writes (`Autor desconhecido`, the `docProps/app.xml` application name) are output
   text and stay.
3. **Regex sites.** `/^\s*FORM(TEXT|CHECKBOX|DROPDOWN)\b/i`, `/^\s*SHAPE\b/i`, the HYPERLINK argument loop and `/^\s|\s$/` are hand matchers in
   `fields.rs`/`body.rs` over UTF-16: JS `\s` is the Unicode space set plus line terminators, `i` folds ASCII letters only (no `u` flag), `\b` is
   the ASCII word boundary; unit-tested and covered by the field fixtures and mutations. Linear, none dynamic.
4. **Iteration order.** Every JS `Map`/`Set` whose order shows in the output is insertion ordered: package files (`Files`: setting a name again
   keeps its place), `[Content_Types]` overrides, media extensions, relationships (`PartRels`: same type/target/mode gives the same id). The
   `HashMap`s (`chp_cache`, `fspa_*`, `txbx_*`, bookmark/comment starts and ends, `media`) are only looked up by key; the vectors under a key keep
   the TS push order. The table grid is a `BTreeSet<i64>` where the TS sorts a numeric array of unique values. Attribute objects follow the TS key
   order (no integer-like keys).
5. **Recursion.** `renderTable` (itap, a field of the file) and the text-box content of a shape recurse; both go through one counter `nest`
   bounded by `DocLimits::max_nesting` (64 native, 32 wasm32). Past it the converter answers `DocError::Limit { kind: Nesting }` (**N1, accepted
   by name**: the TS recurses until the JavaScript stack overflows and its catch-all gives the `corrupt` class; the replay accepts the `limit`
   answer exactly where the capture says `corrupt`; 4 of the 4,019 files). Groups are bounded in `odraw`. `collectParas` keeps the TS guard of
   2,000,000 iterations.
6. **State.** `DocxWriter` is per conversion and consumed by `build`: counters, caches (`chp_cache`, the field-begin search, `media`) and
   relationship tables; nothing global. `next_field_begin` memoizes the last `indexOf('\x13', from)` (the TS rescans: quadratic on a long text
   without fields); same answers.
7. **`try/catch`.** The TS wraps `convertDocToDocx` in a catch-all ("corrupt or not supported"); here no panic path exists (no-panic tests, fuzz)
   and failures are values: `Limit { Work | Nesting | TextUnits | StringUnits }`, `Corrupt("writing the package")` when the zip writer refuses.
8. **Bounds and budgets.** `DocLimits::max_work` (2^26 native, 2^24 wasm32) is the work budget: one unit per paragraph collected, per CP of every
   rendered paragraph (`renderRuns`, `formFieldData`), per table row and per extra column; past it `Limit { Work }` (**a listed difference on
   hostile input**: the TS has only the 2,000,000 guard). Measured worst case at the default limits: a 25-30 KB mutated file takes up to 2.1 s
   in the fuzz driver (native, release; a `Limit { Work }` answer takes 0.7 s, about 11 ns per unit), so the wasm32 default is about 4x lower.
   Media are deduplicated by FULL bytes (G24: a hash only picks candidates, equality decides), so the U8 quirk (same length, equal samples)
   cannot merge two pictures; media bytes are `Cow` borrowed from the streams. Measured: M1 0 B on every fixture, error class and limit
   (`m1_f6_converter`: tight work, nesting, text and a small `DocLimits`); M2 1,000 conversions flat at 0 B; M3 23-31 x the input allocated on
   the fixtures (a fixed cost of 400-600 KB for the package and parts; peak 0.38-0.45 MB; asserted <= 40).
9. **Errors.** As item 7; the `convert` facet is `ok` or the class of F0. **Data-shape deviations:** `DocxWriter<'a>` owns the `DocReader<'a>`;
   `StoryCtx` is `Story { kind, hdr }` plus `&mut PartRels` passed explicitly; the CHP cache key is `(istd, grpprl spans)` where the TS keys by
   a joined string; `ConvertOptions.doc_props` defaults to true; the zip is written by `uo_opc::zip` (parts compared, not zip bytes).

Facets: `convert` (`ok` or the error class), `parts` (part names in zip order and each part's `len:SHA-256`), `model` (`readFullDocument` of the
result through `canon`) over the 11 fixtures and 4,008 mutations.

Replay (`cargo test --release -p uo-docx --features doc,canon --test parity_doc`): **179,929 comparisons equal, 0 mismatches, 4 accepted (N1),
0 not replayed**; `NOT_YET` is gone.

### F4/F6 — verification session: results

- The code of F4, F6a and F6b was in the tree (committed in the Milestone 2 wave) without records; this session verified it and wrote these
  blocks. The session that wrote the code left no note of parity rounds (unknown); in this session the replay sent nothing back.
- **`js/capture-doc.mjs` is a 0-byte file in HEAD (lost; no copy in any worktree, branch or unreachable object).** `tests/parity/doc.capture` is
  intact and the replay passes against it, but the capture cannot be re-run: the "twice byte-identical" check and a recapture need the script
  rewritten (the replay's canonical streams are its specification; the inputs of the mutations and generated tables are recorded in the
  capture as `edits`/`cut`/`hex`).
- Added: `m1_f4_reader`, `m2_f4_soak_flat`, `m3_f4_budgets`, `m1_f6_converter`, `m2_f6_soak_flat`, `m3_f6_budgets` (`tests/memory_doc.rs`); the reader
  assembly and the converter in `nopanic_doc.rs` (mutated fixtures; all 4,008 capture mutations with tight and default limits); the fuzz target
  `doc_convert` also runs `DocReader`, pictures and form fields, and its small `DocLimits` got the `max_nesting` field (it no longer compiled).
- Fuzz (stable driver, release): 1.3 M executions in 90 s and 0.9 M in 60 s, 0 crashes; slowest 2.1 s (item 8 of F6).
- `cargo clippy -p uo-docx --features doc,canon --tests --no-deps -- -D warnings` clean native and `wasm32-unknown-unknown`.
- **`js/capture-doc.mjs` rewritten (2026-11-05) and proved byte-identical:** two runs (about 46 s each, Node 24.15, worker with a 1.5 GB heap) wrote
  files with the same SHA-256 as the committed `tests/parity/doc.capture` (`7781e939…20376d7`, 12,216,932 bytes), `cmp` clean. The inputs are rebuilt
  from the capture itself (`edits`/`cut` over the fixtures, `hex`/`lst`/`lfo`/`nfib`/`ftcfe`), `--inputs <capture>`; the mutation and table
  generators are not in the script (their PRNG was lost), and `left-out-ts-memory` carries over from the inputs' `@corpus` line.

<!-- D4-END -->

## Text and defaults as Word reads them (2026-12)

Measured for the conformance corpus (`core/tests/corpus/word/textrules.uoc`). The frozen TS's reading stays behind
`ReadOptions::ts_text` and the session's `OpenOptions::ts_text`, which the strict replays of the captures turn on.

| Rule | Word | 0.9 | Where |
|---|---|---|---|
| Spaces at the ends of a `w:t` | dropped (space, tab, line break) without its OWN `xml:space="preserve"`; an ancestor's does not count | kept | `read/paragraph.rs` `run_text` |
| `w:bdo`, `w:dir` | the bidirectional controls LRO/RLO, LRE/RLE … PDF of the text | dropped, their runs kept | `read/paragraph.rs` `push_control` |
| No `styles.xml`, no `w:docDefaults`, or without `w:rPrDefault` or `w:pPrDefault` | for the missing one Word's own: the theme's body font (Aptos without a theme part) at 12 pt, kerned, with contextual ligatures; 8 pt after, lines of 1.16. One that is there and empty sets nothing | nothing (Times New Roman 10 pt) | `read/parts.rs` `WORD_DOC_DEFAULTS`, `read/styles.rs` |
| `w:dstrike` in a paragraph and a character style | struck: it is no toggle (nor in ECMA-376 17.7.3) | not struck | `word/resolve.rs` `TOGGLES` |
| `w:themeTint`, `w:themeShade` | integer HLS on a circle of 1,530 steps, every division truncated: 3,356 of 3,356 measured samples | HSL in floats, 2,323 of them | `word/resolve.rs` `apply_tint_shade` (`ts_apply_tint_shade`) |
| Highlight names | six dark and grey ones have the web colours in Word's PDF | the VGA ones | `word_highlight_hex` |

Tests: `tests/word_text_rules.rs`; the samples in uo-docx-layout `word_w7c` `tint_shade_samples`.
## Conformance: VML shapes (2026-12-24)

Measured in Word (corpus rc-vml, wrapextent, vmlpath, hrind):

- **Geometry** (`read/vml_path.rs`): the `path` of a `v:shape`, or of the `v:shapetype` it names, with its formulas, `adj`,
  `coordsize` and `coordorigin`, becomes numeric paths (`ShapeStyle.vml`). The types are kept per read (`ReadCtx::vml_type`):
  Word writes each one once, before its first shape. A shape whose type is nowhere in the document has the built-in geometry of
  the number in the name of the type (`_x0000_t13`) or in `o:spt`: the preset of `uo_drawingml::msospt`, with the `adj` of the
  shape; the brackets and braces (85 to 88, 185, 186) have no fill of their own (vmlpath/vp-type-missing, vp-types-missing; the can
  and the document flowchart shape, 22 and 114, are close to the presets but have other bounds in Word). A path that is the whole box stays `rect`. `v:roundrect` keeps its `arcsize`.
  The shapes of a document read at most 16 Mi characters of the geometry of their types (`MAX_VML_GEOMETRY`); after that they are
  rectangles.
- **Text distance**: 9 pt on each side without `mso-wrap-distance-left/-right`. `DrawingAnchor.vml_extent` is how far the outline
  (half of it in whole pixels of 0.75 pt, at least one; exact in a group) and the shadow go outside the box; the layout uses it as
  `effectExtent`, for the wrap and for an aligned position.
- **Text rectangle**: `DrawingTextbox.vml_text`, from `v:path textboxrect`, the oval or the corners of a `v:roundrect`: fractions
  of the room that is left inside the insets (a DrawingML shape adds its text rectangle to the insets instead).
- **Shadow**: `v:shadow on="t"` is read (`offset` 2 pt without one, grey 808080).
- **`o:hr`**: without `o:hrpct` the line has the whole width, whatever `width` says; `o:hrpct="0"` is a width in points; the relief
  is only of the standard line (`o:hrstd`).

- **Default look**: a `v:shape` that names no colour is white with a black 0.75 pt outline and is drawn (it was dropped), unless its
  type says `filled="f"` or `stroked="f"`; a `v:shape` without a path and a type is nothing.

DrawingML: `DrawingAnchor.size_rel_h/v` (`wp14:sizeRelH/V` above 0 %); a size set by hand clears them.

All of it is in fields that the canon of the TS model does not have (`hidden` in `js_object!`), so the parity captures hold.

## XML characters and picture types (2026-12-28)

A host's three reports on 0.11.1. Measured in Word 16.0.20625 (COM: `Range.InsertAfter`, `Range.InsertFile` of a UTF-16 text,
`InlineShapes.AddPicture`):

| Input | Word saves | Here |
|---|---|---|
| U+0001, U+0002, U+FFFE, U+FFFF in a text | nothing | the same: dropped |
| U+001E, U+001F | `w:noBreakHyphen`, `w:softHyphen` | the same (the model has U+2011 and U+00AD) |
| a WebP, named `.webp` or `.png` | a PNG part | the same, converted by the shell: the browser has the codec |
| a JPEG named `.png` | the JPEG bytes in a `.png` part, `image/png` | the type of the bytes: `.jpeg`, `image/jpeg` |

One rule, one place (Write and Slides share all three): the characters in `uo_opc::xml::write` (`esc_text_valid`,
`esc_attr_valid`, `is_xml_char`), the type in `uo_image::image_kind`, the conversion in `shared/ui/src/picture-file.ts`.

- **Characters**: the text is cleaned where it comes in (`text::text_units`: `TextCmd::Type`, the paste family, the text nodes and
  table cells of a pasted HTML), so the document on the screen is the one of the file, and Word's two hyphens are made there; every
  escape of the writer (`write/js.rs`, `esc_pb`) is the shared one, which drops what is left: names, descriptions, authors, field
  codes. U+000B and U+000C
  stay in the text of a run (column and page breaks).
- **Picture types**: `uo_image::picture_ext` at each place a picture comes in (insert, change,
  clipboard image, `data:` URL, shape fill, page fill, watermark, picture bullet). An extension that already names the type stays
  (`jpg`), and so does one of bytes without a signature (SVG). Pictures of a loaded file are not touched.
- **0.9**: its captures keep the picture type the shell says (`OpenOptions::ts_editing`). The writer's replays declare what 0.9 wrote
  invalid: control characters in field codes (`regex_w1`) and the page or column break of a custom inline in `w:alias` (six documents
  of `parity_runs_w1`).
- **Not done**: a WebP already inside a `.docx` is still left out of the PDF (no decoder in `uo-image`).

Tests: `tests/session_xml_and_pictures.rs`; the shell's in `shared/ui/src/picture-file.test.ts` and
`write/packages/editor/src/rust-picture-file.test.ts`.

## Pictures beside other inlines, and the media nothing uses (0.12.1, 2026-12-29)

- `insertImage` and `insertField` cut the run at the caret and made its pieces from the text and the properties only: with the caret
  at the edge of a run that is more than its text (picture, custom inline, note reference), the piece was a bare U+FFFC. The rule is in
  one place now (`session::text::insert_in_run`): such a run stays whole at its edges. Word: the Insert Picture dialog (dialog 163)
  three times in a row, the last with the first picture selected, leaves three pictures.
- `save_docx` leaves out of the bytes the picture relationships no attribute of their part cites and the `word/media/` parts no
  relationship reaches (`session::save_media`). Only what lost its use since the open: a file saved without an edit has the same
  parts (the conformance sweep, `save`), so the unused media it came with stays. The session's package keeps both: undo brings back raw XML that cites the
  relationship. Off under `ts_stale_parts` (the strict replays).
- Pictures at the size they are shown with: `uo-image.md`, "Pictures at save".
