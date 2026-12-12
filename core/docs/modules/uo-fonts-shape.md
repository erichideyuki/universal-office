# uo-fonts — shape (OpenType shaping of complex-script runs)

Record of the rust-port workflow for a NEW shared module (plan "every script", section B2–B3), with the uo-pdf part
`EmbeddedFont::encode_gid`. No TS/C# source: parity is with Word's (and PowerPoint's/Excel's) output. harfrust is the
maintainer's choice of shaper. Status: gate 1 passed (2026-12-11); `uo_fonts::shape` stage 3 port done (section
"Stage 3 — port"); stage 4 verification next.

## Reconciliation of the two stage-1 reports (orchestrator, 2026-12-11)

- **Version and size.** The planner measured harfrust **0.3.2** (the version in the local cargo registry):
  +690,941 B raw / +222,504 gzip / +173,597 brotli. The reuse specialist measured the current release **0.16.2**
  (2026-11-27): **+1,060,925 B raw / +366,186 gzip / +277,592 brotli** on top of a uo-fonts probe. The current release is
  the one to pin, so the numbers for gate 1 are the 0.16.2 ones; the plan's 0.3.2 figures below are kept as measured.
- **Licences.** harfrust 0.16.2 depends on `yoke`/`zerofrom` (Unicode-3.0) and `foldhash` (Zlib); `deny.toml` allows
  only MIT, Apache-2.0, BSD-3-Clause. Adding `Unicode-3.0` and `Zlib` to the allow-list (and to
  `tools/licenses/gen-notices.mjs`) is a maintainer decision of gate 1. It also brings the workspace's first proc-macro
  crates (`syn`, `quote`, `proc-macro2`) at build time.
- **Size budgets.** `uo-slides.wasm` is at 1.31 of its 1.6 MB gzip budget: harfrust stays out of the Slides and Sheet
  viewers (they shape on screen through the browser); feature `shape` only in uo-write, uo-write-editor, uo-docx-export,
  uo-doc/uo-compare if they lay out, uo-slides-export, uo-sheet-export and uo-ffi.
- **Script itemization.** `harfrust::unicode::script` (public, Unicode 18) is free where harfrust is linked, so uo-fonts
  need not depend on uo-text for scripts; the caller passes the direction.
- **Outlines.** The painters draw gids from TrueType quadratic outlines only and uo-pdf embeds FontFile2 only, so the
  script fonts of plan section A must be TrueType (glyf) files — Google Fonts' Noto TTFs, not CFF OTFs.

## Scope

- In: `uo_fonts::shape` — shaping one item (one face, one script, one direction, one language, one feature set) with
  harfrust over the bytes of `uo_fonts::Face`; the itemization step (script runs × bidi level runs) and the policy of
  which items are shaped; uo-pdf `EmbeddedFont::encode_gid`.
- Not in: Latin, Greek, Cyrillic and CJK text at even levels — they keep the current per-code-point width model, the
  Word kerning emulation (`gpos.rs`) and ligature emulation (`gsub.rs`, `uo-docx-layout` `apply_ligatures`), so the
  parity replays and corpus numbers do not move. Word's width quantization of shaped advances, justification and kashida,
  the display list fields for shaped glyphs (`uo-render` `GlyphCols` has `cp, x, gid` but no y offset or cluster text)
  and the page operator for positioned gids are sections C/D.
- Revises the uo-docx-layout crate table ("Line breaking / shaping: none"): shaping is used for complex scripts and RTL
  only; the uo-fonts gate-1 "rustybuzz/harfrust: no" stays true for the Latin emulation.

## Plan (gate 1 — pending)

### Crate and reuse

`uo-fonts` (new optional dependency `harfrust`, feature `shape`). App-neutral: the result is in font units with clusters
as UTF-16 offsets; each app applies its own width model.

| Consumer | Uses | Notes |
|---|---|---|
| Write `uo-docx-layout` `para.rs` `push_chars` | itemize + shape for complex/odd-level items; ZWJ/ZWNJ kept in the shaped text | wasm (`uo-write`, `uo-write-editor`, `uo-doc`, `uo-compare` if it lays out) and native |
| Write PDF `uo-pdf` | `encode_gid` | |
| Slides PDF `uo-pptx/src/pdf` (`measure.rs`, `text.rs`) | shape + `encode_gid` | `uo-slides-export.wasm`, native |
| Sheet PDF `uo-xlsx/src/export/pdf.rs`, `print.rs` | shape + `encode_gid` | `uo-sheet-export.wasm`, native |
| Slides/Sheet screens | nothing (browser measures and shapes; `ctx.direction` from `uo_text::bidi`) | `uo-slides*.wasm`, `uo-sheet-editor.wasm` do not enable `shape` |

### Data model and ownership

- Per face (lives with `Face`, `Arc<FaceData>`): the harfrust font data in a `OnceLock` (created on the first shape;
  `None` when read-fonts rejects bytes `Face::parse` accepted, then callers fall back to the unshaped path);
  `plans: Mutex<PlanCache>` — `ShapePlan`s keyed by `(Script, Dir, language tag, features)`, LRU, cap 8 per face.
  Font bytes are shared, never copied (`Arc::new(face.bytes().clone())` into harfrust's `Blob::Shared`).
  `Face::heap_bytes()` adds a measured estimate for the shaper data and the plans so the registry budgets see them
  (about 35–45 KB per face measured).
- Per layout pass: `ShapeScratch` (a reusable harfrust buffer) and the caller's `Vec<ShapedGlyph>`.
- Per call: nothing kept.
- `ShapedGlyph { gid: u32, cluster: u32 /* UTF-16 offset into request.text */, x_advance: i32, x_offset: i32,
  y_offset: i32, flags: ShapeFlags /* UNSAFE_TO_BREAK, SAFE_TO_INSERT_TATWEEL */ }` (24 B), glyphs in visual order (an
  RTL item comes out right to left, clusters decreasing).
- `ShapeItem { range: Range<u32>, script: Script, level: Level }`.
- `FontFuncs` from `Face` (`glyph_id`, `advance_width`): the shaper then uses the engine's cmap rules (first-best
  subtable, U+F000 symbol fallback) and hmtx rule, so the unshaped path and the PDF `/W` widths stay consistent.

### Public API (feature `shape`)

    pub struct ShapeRequest<'a> {
        pub text: &'a [u16],            // the whole paragraph: context for joining across item boundaries
        pub range: Range<u32>,          // the item, UTF-16 units
        pub script: Script, pub direction: Dir,
        pub language: Option<&'a str>,  // BCP 47 (Word: w:lang/@w:bidi for cs runs, @w:val otherwise)
        pub features: &'a [FeatureSetting],   // tag, value, sub-range — an explicit list from each app's measured policy
        pub cluster_level: ClusterLevel,      // decided by the oracle's cluster maps
    }
    impl Face { pub fn shape(&self, req: &ShapeRequest, scratch: &mut ShapeScratch,
                             out: &mut Vec<ShapedGlyph>) -> Result<(), ShapeError>; }
    pub fn itemize(text: &[u16], levels: &Levels, out: &mut Vec<ShapeItem>);
    pub fn needs_shaping(script: Script, level: Level) -> bool;  // complex script OR odd level
    pub enum ShapeError { Unsupported, Limit(LimitKind) }       // caller falls back to the per-code-point path

Pre/post context is passed from `text` outside `range` (harfrust `set_pre_context/set_post_context`), so a style
change mid-word keeps Arabic joining if Word does (measured). Lone surrogates go in as U+FFFD with their own unit
offset. Complex = not in {Latin, Greek, Cyrillic, Armenian, Georgian, Han, Hiragana, Katakana, Bopomofo, precomposed
Hangul, Common/Inherited resolved to those}; Hangul conjoining jamo, Hebrew, Arabic, Syriac, Thaana, NKo, the Indic
scripts, Thai, Lao, Tibetan, Myanmar, Khmer, Mongolian and the rest are shaped. harfrust's default feature set is not
Word's: every app passes its explicit list. Every odd-level run goes through the shaper, so mirroring comes from it
(one probe showed a `)` mirrored when "(abc)" was shaped inside a Hebrew RTL buffer: items are split by bidi level first).

uo-pdf:

    impl EmbeddedFont {
        /// A shaped glyph: `cluster_code_points` is the text of its cluster for the first glyph of the cluster,
        /// empty for the following ones.
        pub fn encode_gid(&mut self, gid: u32, cluster_code_points: &[u32]) -> Encoded;
    }

- `gid` > 0xFFFF or ≥ `num_glyphs` → `.notdef` handled like a missing character (own CID past the glyphs).
- First use of a gid records its text in a per-font arena (`gid → (start, len)`); the same gid with the same text reuses
  the CID; with a different text it gets an alias CID past the glyphs, mapped to the gid by the CIDToGIDMap stream of
  a15ad459 (one allocator `next_cid` for missing and alias CIDs; still ≤ 0xFFFF, then CID = gid).
- ToUnicode: `<cid> <UTF-16BE of every code point>` (multi-code-point bfchar), cluster text capped at 256 units, CIDs with
  empty text omitted; the Symbol/Wingdings tables apply only to single code points F020–F0FF, as in `encode`.
- `encode` is unchanged: a document with no shaped text writes the same bytes (painter parity replays untouched).
- Word's own treatment (ToUnicode per cluster, `/ActualText` or `/ReversedChars` for RTL) is measured in the oracle;
  a marked-content API in `PdfPage` may follow in C/D. `render.rs` sends gid glyphs to paths today (`:983`, `:1073`):
  those become `encode_gid`, and `PlacedGlyph.code_point` becomes the cluster text.

### Crate vs own port

| Candidate | License | Measured (2026-12-11) | Verdict |
|---|---|---|---|
| `harfrust` 0.16.2 (+ `read-fonts` 0.47, `font-types`, `bytemuck`, `bitflags`, `smallvec`, `yoke`, `foldhash`) | MIT (deps MIT/Apache; bytemuck Zlib/Apache/MIT; **yoke/zerofrom Unicode-3.0; foldhash Zlib**) | on top of uo-fonts: **+1,060,925 B raw, +366,186 gzip, +277,592 brotli**; harfrust 0.3.2 (local registry): +690,941 raw / +173,597 brotli; valid against the Safari 15 feature set (no `v128`, no atomics); MSRV 1.85 (workspace 1.97; rust9x tracks current stable) | **use** (maintainer's choice), pinned `=0.16.2`, `default-features = false, features = ["std"]` |
| rustybuzz | MIT | earlier estimate +685–1,019 KB raw | no (superseded by harfrust) |
| own shaper | — | — | no |

Where the size goes (unstripped): harfrust about 488 KB (AAT `morx`/`kerx`/`trak` about 100 KB of it), read-fonts about
290 KB (glyf/CFF outlines, colour glyphs and the metrics model, not removable by a feature), data about 122 KB (UCD, USE,
Indic and emoji tables). For `uo-write.wasm` (1,465,195 B gzip in `size-optimization.md`) about +25% gzip.

Native measurements (x86_64 release, Windows fonts read in place, never copied):

| Font / text | font data | retained after 1st shape | alloc per call | peak per call | time per call |
|---|---|---|---|---|---|
| Arial, Arabic 17 cp, RTL (0.3.2) | 5,088 B, 24–41 µs | 11,364 B | 11,344 B | 17,316 B | 7.7–12.6 µs |
| Times New Roman, Hebrew + "(abc)" RTL (0.3.2) | 5,072 B | 33,964 B | 6,565 B | 37,420 B | 11.5–15.4 µs |
| Nirmala UI, Devanagari 13 units (0.3.2) | 6,400 B | 14,804 B | 13,180 B | 21,668 B | 14.5 µs |
| Leelawadee UI, Thai 10 units (0.3.2) | 4,704 B | 15,856 B | 6,719 B | 19,696 B | 8.8 µs |
| Noto Naskh Arabic, 67-unit sentence (0.16.2) | 2,312 B `Font::new` | 35,264 B (0 B more after 1,000 shapes) | — | 38.5 KB | 9.7 µs (1st call 0.3 ms) |
| Nirmala UI, Devanagari (0.16.2) | — | 45.2 KB | — | — | 12.2 µs |

### Oracle group (Word; PowerPoint/Excel subsets for their PDF paths)

- `write/tools/layout-oracle/cases/shape.mjs` (about 45 cases), fixtures in
  `core/tests/fixtures/word-layout-oracle/shape/`. Fonts: OFL Noto TTF (Naskh Arabic, Sans Arabic, Sans/Serif Hebrew, Sans
  Devanagari, Bengali, Tamil, Thai, Khmer, Myanmar) installed per user on the lab machine, sha256 recorded in each case
  (the replay refuses other bytes); a twin set with Arial, Times New Roman, Tahoma, Segoe UI, Nirmala UI, Leelawadee UI
  replayed only locally (`npm run fonts:sync`).
- Cases: Arabic joining in all positions, lam-alef, tashkeel stacks, joining across a run boundary (colour, bold, size
  change mid-word), ZWJ/ZWNJ, tatweel, Persian/Urdu letters with `w:lang` fa/ur (`locl`), a font without GSUB but with
  presentation forms (fallback shaping), Hebrew niqqud, Devanagari conjuncts, reph and pre-base matra, Bengali, Tamil,
  Thai marks and sara am, Khmer and Myanmar reordering, `w:kern` on/off on Arabic, `w:w` and `w:spacing` on Arabic.
- Captured: XPS `Indices` (glyph index, advance in 1/100 em, u/v offsets) and cluster maps; `BidiLevel`; Word's PDF
  ToUnicode entries and any `/ActualText`/`/ReversedChars`.
- Compared: glyph ids and cluster grouping exactly; offsets exactly within the XPS precision (0.01% em); advances
  through Write's width model (C) exactly — at module level, against the font units within the XPS precision; the
  `encode_gid` ToUnicode text per cluster exactly as Word's.

### Memory

- M1: shape on each committed OFL font × 8 texts, fresh `Face` dropped after: live bytes return exactly; `encode_gid`
  sequences then `build` and drop.
- M2: 10,000 iterations over 6 OFL fonts × 12 texts × rotating (language, features) = 20 plan keys per face (above the
  cap: evictions exercised), one `ShapeScratch`, sampled every 50, warm-up 200: tolerance 0 B; then faces dropped →
  initial value. wasm: `memory.buffer` flat after warm-up.
- M3: allocated/peak per call for 20 and 500 units per font, recorded at gate 2 + 10% (references: the table above).
- M4: no new handle; the 10,000-handle face test reruns with shaping used before the drop.
- M5: the plan cache (cap 8 per face, filled with 20 keys); the shaper data (one per face, bounded by the font's lookups;
  harfrust's own lazy-cache budget is 256 × table bytes clamped to 4–128 MB per font, not configurable).
- M6: no `unsafe` in our code; harfrust and read-fonts forbid it (the `unsafe` is in bytemuck, yoke, smallvec,
  once_cell, foldhash).

### Security (fonts and text are untrusted)

- harfrust bounds itself per call (`max_len`, `max_ops` factors; not configurable). New `FontLimits`:
  `max_shape_units` (1,024 per call: longer items split at spaces or grapheme boundaries, which never cross a joining
  context), `max_shape_glyphs` (8 × input) checked on the output, `max_shape_features` 64, language tag ≤ 35 bytes.
- `panic = "abort"` in wasm: a harfrust panic kills the module → fuzzing before gate 2. A malformed font returns an error
  (no HarfBuzz fallback shaper): the wrapper falls back to unshaped cmap + hmtx.
- Fuzz targets (`core/fuzz`): `fonts_shape` (font bytes from the seed corpus and generated fonts + random
  text/script/dir/lang/features; invariants: clusters inside the range, gids < numGlyphs, glyph count ≤ cap),
  `fonts_shape_text` (fixed good fonts × random text: Indic/Khmer/Myanmar/USE syllable machines, Arabic with random
  marks), `pdf_encode_gid` (random `encode`/`encode_gid` sequences then `build`; CIDs ≤ 0xFFFF, ToUnicode well formed).

### Test plan

Oracle replay at 100% (OFL in CI, Microsoft fonts locally); cluster invariants on random text; native = wasm (digests of
the oracle results recomputed in a selftest export); a counter test that the TS-parity corpus and replays never call
`shape` (Latin untouched); `writer_unit.rs` for `encode_gid` (multi-code-point entries, alias CIDs, empty-text CIDs,
mixed with missing CIDs) and `painter_parity.rs` unchanged; extraction of a generated Arabic/Hindi PDF with pdfjs-dist
gives the logical text; the i586 (x87) build shapes identically (old-systems directive).

## Reuse review (stage 1)

*Reuse specialist, 2026-12-11; throwaway builds in `%TEMP%\uo-reuse-shape` (profile `wasm`), crate facts from crates.io
and GitHub read the same day.*

- **What changed since uo-fonts rejected the shapers** (uo-fonts record, "Crate vs own port": "rustybuzz / harfrust …
  +685–1,019 KB raw; real OpenType shaping ≠ the Word emulation …"): the scope (the Latin Word emulation stays; harfrust
  only shapes complex scripts, which have no implementation today) and the size (now measured at +1.06 MB raw for
  0.16.2, above the old estimate).
- **What exists and is reused, not duplicated:** the three classifiers (`para.rs` `cs()`, `uo-xlsx` `is_complex`,
  `uo-dml-render` `per_char_unit`) are app measurement rules and stay; ONE new `needs_shaping` predicate serves every
  shaping path. No mirroring code exists (odd-level runs go through the shaper). `uo-text::grapheme` (UAX #29) gives the
  caret stops inside shaped clusters. The `FaceCache` cost (`bytes.len() + heap_bytes()`) already evicts the harfrust data
  with the face. `GlyphCols` needs a cluster column (generated codec, `uo-wasm/js/band.ts`, `gen/render.support.ts`).
  `EmbeddedFont.used` becomes `gid → cluster text`; missing CIDs keyed by cluster text.
- **Placement (no cycles):** `uo-text` feature `bidi` (unicode-bidi optional); `uo-fonts` feature `shape` (harfrust
  optional); `encode_gid` in uo-pdf without harfrust.
- **Weak evidence (to be measured):** whether Word/PowerPoint (DirectWrite/Uniscribe/LS) match HarfBuzz on Arabic
  `kern`/mark fallback, dotted-circle insertion, Indic/USE reordering and kashida; three Unicode versions in the engine
  (16 unicode-bidi, 17 uo-text, 18 harfrust), differing only for characters assigned after 16.0.

## Open questions for gate 1

1. **Licences:** add `Unicode-3.0` and `Zlib` to `deny.toml` and `gen-notices.mjs` (required by harfrust 0.16.2).
2. **Size:** accept +278 KB brotli (+366 KB gzip) in the modules with font bytes, behind feature `shape`, and keep it out
   of the Slides/Sheet viewers.
3. Shaped runs = complex scripts + odd levels; Latin OpenType features stay on the Word emulation; Latin with combining
   marks stays until measured.
4. harfrust pin `=0.16.2` (weekly 0.x releases with breaking changes; re-measure on each bump).
5. Cluster level (MonotoneCharacters vs MonotoneGraphemes) from Word's XPS cluster maps.
6. Word's PDF text model for RTL (ActualText/ReversedChars) — follow the measurement; may add a uo-pdf marked-content API.
7. Variable fonts out of v1; plan A instances the CJK and script fonts.
8. Lab fonts: OFL Noto TTF installed on the oracle machine; replay fonts from plan A's `font-files` or committed copies.

## Process metrics

| Stage | Agent | Model | Wall time | Notes |
|---|---|---|---|---|
| 1 plan | port-planner | Opus | 12 min 39 s | read-only role: the orchestrator wrote this record from its report |
| 1 reuse | reuse-specialist | Opus | 13 min 56 s | read-only role: section above from its report |

## Analysis skeptic (stage 2)

Stage 2, Opus, 2026-12-11. Checked in the code: `uo-pdf` `font.rs`, `render.rs`, `page.rs`; `uo-docx-layout` `para.rs`,
`paint.rs`, `fonts.rs`, `incr/memo.rs`; `uo-render` `list.rs`, `encode/to_wire.rs`, `encode/hints.rs`;
`uo-wasm/js/paint.ts`; `uo-fonts` `face.rs`, `registry/*`, `outline.rs`; `uo-pptx/src/pdf/text.rs`; harfrust 0.16.2 and
read-fonts 0.47.0 sources; `deny.toml`; `core/licenses`. Not checked: Word's XPS glyph-id identity, Word's PDF text for RTL
text, whether rust9x builds harfrust's MSRV 1.85. (Read-only role: the orchestrator wrote this section from its report.)

| # | Finding (evidence) | Rank | Proposed decision |
|---|---|---|---|
| 1 | The XPS precision claim is wrong: Word's XPS advances and offsets are its layout on a 1/600" grid with cumulative rounding (`word-lab/compare-advances.mjs:1-4`, `extract-advances.mjs:88-118`), ±1 unit ≈ 1% em at 11 pt; Office XPS embeds subset fonts, so `Indices` may not be the original gids. | blocker | Shaping cases at ≥ 400 pt (device em 3,333 > upem 2,048) compared through the cumulative-rounding model; at body sizes only through C's width model; the first case checks XPS gids against the original font's. |
| 2 | Word's PDF text model (ToUnicode, `/ActualText`, reversed text) must be measured BEFORE `encode_gid`. The alias-CID design conflicts with the code: `glyph_of` sends every CID ≥ `num_glyphs` to glyph 0 (`font.rs:213-222`); the CIDToGIDMap is written only when `missing` is non-empty (`font.rs:338-341`); the subset takes only `used.keys()` (`font.rs:273`); uo-pptx writes `g.gid` as the CID (`uo-pptx/src/pdf/text.rs:175,181`); no alias room in ~65,535-glyph fonts. | blocker for B3 | Weigh, after the measurement: CID = gid with its first text plus `/ActualText` around clusters that are not 1:1 (or around RTL runs). Every caller writes the code `encode_gid` returns. |
| 3 | The wire needs a y offset, not a cluster column: `paint.ts:563-575` draws an outline at `it.y`; cluster text is in-process only (uo-pdf reads `ItemList`; `RunSide.text` is not encoded, `list.rs:75`); outlines go once per glyph occurrence (`encode/hints.rs:87-97`); a gid glyph forces `AS_PATH` (`paint.rs:402-405`) and uo-pdf drops gid glyphs from the text path (`render.rs:983`). | must-fix | A `dy` column (absent when all zero); cluster text in-process; a per-page outline table keyed by (face, gid) and a `Path2D` cache in the painter, measured against the frame budgets; a third run mode "gid + text" that parity fixtures never take. |
| 4 | Memory: the document ledger charges `bytes.len()` at push only (`registry/store.rs:223`); harfrust's caches live in read-fonts' `Font` with an allowance of 256 × table bytes clamped to 4–128 MB (`harfrust/src/budget.rs:27-33`; real use < 5%); retained lookups can depend on use order (`budget.rs:5-6`). | must-fix | `heap_bytes` from GSUB+GPOS+GDEF(+morx) size × a factor measured on the shipped script fonts, checked in `tests/registry_memory.rs`; fuzz invariant: same output after a fresh `Face`. |
| 5 | Worst case per call: `max_len` = max(len × 512, 65,536), `max_ops` = len × 65,536 (`buffer.rs:1233-1245,2524-2530`): with 1,024-unit items up to ~524 k glyph records and ~67 M operations per item, not charged to the layout `Budget`; in wasm the peak is never returned. | must-fix | Items of ~256 units; charge `Budget` per shaped unit; drop and recreate a `ShapeScratch` grown past a threshold; M3 records the peak on a hostile generated font. |
| 6 | Itemization also splits by face: Write picks a face per code point (`para.rs:887-930`); spaces and ZWJ outside the complex range use the ascii/hAnsi font unless `w:rtl`/`w:cs` (`para.rs:896-901`), so a missing mark or a ZWJ splits the item and breaks joining. `itemize(text, &Levels)` would make uo-fonts depend on uo-text. | must-fix | Marks (Mn/Me), ZWJ/ZWNJ and variation selectors stay in their base's face, or follow Word's measured rule (oracle cases); `itemize` takes `&[u8]` levels. |
| 7 | Width model: Write floors each advance to 1/4096 pt (`para.rs:3095-3097`), kerning at the 600-DPI em (`fonts.rs:364`, `para.rs:3214`); harfrust's `x_advance` already includes GPOS; `Glyph` is one per code point with a single `sub_gid` (`para.rs:175-213`). | must-fix | C keeps hmtx advance and GPOS delta apart (hmtx recomputable from the gid); the large-size oracle decides the rounding; N:M clusters in a side table in `PreparedPara`, not new `Glyph` fields, so the memo fast path (`memo.rs:951-996`) and Latin memory stay. |
| 8 | Size: the Write viewer has no formal size budget (G7 open, `uo-bindings.md:899`); +366 KB gzip (+25%) reaches every viewer user. | must-fix (decision) | Shaping inside the module, or in a lazily loaded module like `uo-sheet-calc`/`uo-xls` (font bytes copied into a second wasm memory). |
| 9 | Checked and fine: `deny.toml` allows MIT, Apache-2.0, BSD-3-Clause; the Unicode-3.0 text is already in `core/licenses/texts/unicode`; harfrust with `std` pulls no libm/num-traits; read-fonts hashes deterministically (`foldhash::fast::FixedState`); `FontFuncs`, pre/post context and an owning `ShapePlan` exist. | note | Only the allow-list changes (Unicode-3.0, Zlib); the per-face `OnceLock` + plan cache is feasible. |
| 10 | harfrust's `Scale` uses f32 (`scale.rs:46-51`). | note | Always shape in font units (×1.0) so the i586/x87 build cannot diverge. |
| 11 | CJK slices (plan A): each slice is its own face → one Type0 font per slice in the PDF and a new run at every slice change (`face_key`). | note | Decide whether the PDF merges slices by family. |
| 12 | `w:szCs` is not in the model, so complex-script text would be sized with `w:sz`. | note (C) | uo-docx reads `szCs` and keeps it through lossless save. |
| 13 | No Hebrew/Arabic in `core/tests/fixtures` (except `calc-oracle`) or layout-oracle cases; corpus 0 of 993. | note | The Latin "no move" claim holds; keep the counter test "parity never calls `shape`". |

Order of work: (1) XPS feasibility probes in Word, PowerPoint and Excel, Word's PDF text model, Word's joining across runs
and fallback per cluster; (2) bidi oracle round 1; (3) freeze the API; (4) `encode_gid` after (1); (5) the wire `dy`
column and outline table before C4; (6) an RTL-aware `pdftext` before C is verified.

Decisions for gate 1 (shaping): (a) the large-size oracle method, #1; (b) the PDF text model once measured, alias CIDs vs
ActualText, #2; (c) the wire changes, #3; (d) the heap estimate and per-call limits, #4–5; (e) shaping inside the module
vs a lazy module, #8; (f) the Unicode-3.0 and Zlib allow-list; (g) the harfrust pin `=0.16.2`.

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

## Feasibility probes (2026-12-11, Word/PowerPoint/Excel 365 pt-BR)

Same probes as `uo-text-bidi.md` "Feasibility probes" (`%TEMP%\uo-probes`, outside the repository).

- **XPS glyph ids are the original font's ids** (not subset-renumbered): Word's `ש` is 697 in the XPS and in
  `times.ttf`'s cmap; Arabic letters appear as their shaped forms (Arial `ك` 985 in the cmap, 987 = `uniFEDB` initial in
  the XPS). `Indices` carry gid, advance (1/100 em, Word-rounded), u/v offsets for marks (`757,5.9744,0,-10.256` for a
  damma) and cluster maps (`(4:1)3021` = the Arial ligature for "ريال", `(2:1)1019` = lam-alef). PowerPoint and Excel
  write the same structure (same gids for the same fonts).
- **Word's PDF text model for RTL and Arabic: ToUnicode only** — no `/ActualText`, no `/ReversedChars`; CIDs are
  numbered by first use with a `CIDToGIDMap` stream; a ligature cluster is ONE CID with a multi-code-point ToUnicode entry
  (`'الله'`, `'لا'`); text extraction gives the logical order. Marked content `/Span <</MCID n/Lang (ar-SA)>>` per
  paragraph/language (tagging). So `encode_gid` follows this model: a CID per (gid, cluster text) with multi-code-point
  ToUnicode, allocated by first use with the CIDToGIDMap stream — stage-2 finding #2 resolved toward Word's own model, not
  ActualText.
- Joining across a formatting change (bold mid-word, Arial): the probe is inconclusive (the bold letter is drawn from
  Arial Bold, whose glyph ids differ); round 1 adds a dedicated case with the forms named per font.

## Stage 3 — port (2026-12-11)

Built inside the gate-1 plan (Opus, one session; no layout code calls `shape` yet — that is the next stage).

### What was built

- **Licences** (gate 1, "Exceção só por crate"): `core/deny.toml` keeps the global allow-list (MIT, Apache-2.0,
  BSD-3-Clause) and gains named `exceptions`: `yoke`, `zerofrom` (Unicode-3.0, linked), `yoke-derive`, `zerofrom-derive`
  (Unicode-3.0, proc-macros) and `unicode-ident` (`(MIT OR Apache-2.0) AND Unicode-3.0`, under `syn`) at build time only,
  `foldhash` (Zlib, read-fonts' hasher). `tools/licenses/gen-notices.mjs` reads the same exceptions (per crate), parses
  SPDX expressions with parentheses (AND binds tighter than OR; `WITH` still refused), and no longer drops proc-macro
  crates as if they were workspace crates (`cargo tree` marks them `(proc-macro)`, which the old regex took for a path).
  `core/licenses/` regenerated (19 new components, among them harfrust with its `LICENSE-UNICODE`); `--check` passes.
  The new rows appear for wasm, wasm-editor, wasm-slides-export, wasm-sheet-export, wasm-docx-export and native. cargo-deny
  is not installed locally: the CI job `cargo deny check bans licenses` is the first run of the exceptions.
- **Dependency**: `harfrust = "=0.16.2"`, `default-features = false, features = ["std"]`, optional, behind uo-fonts
  feature `shape` (read-fonts 0.47.0, font-types 0.12.7, bytemuck, bitflags, smallvec, yoke, zerofrom, foldhash, once_cell,
  stable_deref_trait; syn 3, quote, proc-macro2, synstructure and the `-derive` crates at build time).
- **Wiring**: uo-wasm features `write` (and `session` through it), `docx-export`, `slides-export`, `sheet-export` (which now
  names `dep:uo-fonts`) enable `uo-fonts/shape`; uo-ffi enables it; the Slides/Sheet viewer and editor modules, `uo-doc`
  and `uo-compare` do not. The fuzz workspace enables it for the two new targets.
- **`uo_fonts::shape`** (`src/shape.rs`), the API of the plan with these as-built choices:
  - `ShapeRequest { text: &[u16], range, script, direction: Dir, language: Option<&str>, features: &[FeatureSetting],
    cluster_level }`; `Script` and `ClusterLevel` are harfrust's, re-exported; `FeatureSetting { tag, value, range:
    Option<Range<u32>> }` (UTF-16 units of `text`, end exclusive).
  - `Face::shape(&req, &mut ShapeScratch, &mut Vec<ShapedGlyph>) -> Result<(), ShapeError>` APPENDS (several items into
    one vector); on an error `out` is untouched. `ShapedGlyph { gid, cluster, x_advance, x_offset, y_offset, flags }` is
    24 B, font units, visual order, clusters = UTF-16 offsets into `text`; a gid ≥ `num_glyphs` from a substitution is
    written as 0. `ShapeFlags::{UNSAFE_TO_BREAK, SAFE_TO_INSERT_TATWEEL}`.
  - `ShapeError::{Unsupported, InvalidRange, Limit(LimitKind)}` — `InvalidRange` is new (a range past the text is a
    caller bug, not an unsupported font). New `LimitKind`s: `ShapeUnits`, `ShapeGlyphs`, `ShapeFeatures`,
    `ShapeLanguage`, `ShapeWork` (harfrust's own `max_len`/`max_ops` reached: `allocation_successful() == false`).
  - `FontLimits` additions: `max_shape_units` 256, `max_shape_glyphs` 8 (per input unit, checked on the output),
    `max_shape_features` 64, `max_shape_language` 35 (bytes); same on native and wasm32. `Face::limits()` is public.
  - Explicit features only: `DISCRETIONARY_DEFAULTS` = harfrust's horizontal defaults `calt clig curs dist kern liga
    rclt` plus `rand`; each is passed as a global 0 unless the request lists it for the whole item (a ranged setting
    switches its feature on only in its range — measured: without the global 0, HarfBuzz's own global default kept `kern`
    on outside the range). The script shapers' own features (`ccmp locl rlig mark mkmk`, joining, Indic/USE) stay on.
  - `FontFuncs` from `Face` (`glyph_id`, gid < `num_glyphs` else not found; `advance_width`), so cmap/hmtx are the
    engine's; extents and variation selectors stay harfrust's. Shaped in font units always (no `set_scale`, no point
    size: no `f32` scale on any path).
  - Per face: `FaceData.shaper: OnceLock<Option<ShaperData>>` (harfrust `Font` over `Blob::Shared(Arc<Arc<[u8]>>)` — the
    face's bytes shared, one 16-byte Arc, never copied) and a plan cache `Mutex<Vec<Arc<ShapePlan>>>`, most recent
    first, cap `PLAN_CACHE_CAP` 8, matched with harfrust's `ShapePlanKey::matches` (script, direction, language,
    feature tags/values/globality — settings that differ only in range share a plan); plans are built outside the lock.
    `Face::shape_plan_count()` for the tests.
  - Pre/post context: up to 5 code points each side from `text` (`set_pre/post_context_codepoints`), lone surrogates as
    U+FFFD; `BEGINNING_OF_TEXT`/`END_OF_TEXT` when the item touches the paragraph's ends.
  - `ShapeScratch`: harfrust's `Buffer` + the merged feature list; the buffer is dropped (recreated on the next call)
    when the output passed `SCRATCH_KEEP_GLYPHS` (1,024) or the call failed. Residual (recorded for stage 4): a font that
    grows the buffer to harfrust's `max_len` (512 × units, at most 131,072 records ≈ 5 MB for 256 units) and then
    contracts it keeps that capacity in the scratch until the scratch is dropped (harfrust exposes no capacity).
  - `needs_shaping(script, level)`: odd level, or a script outside {Latin, Greek, Cyrillic, Armenian, Georgian, Han,
    Hiragana, Katakana, Bopomofo, Hangul, Common, Inherited, Unknown}. Hangul conjoining jamo need a code-point check by
    the caller (open point for stage C).
  - `itemize(text, levels: &[u8], max_units, out)`: runs of one script at one level (`harfrust::unicode::script`, no
    uo-text dependency); Common/Inherited/Unknown join the run they are in (a leading one takes the next script).
    `max_units` is a parameter (deviation from the plan's signature): items longer than it are cut after the last space,
    else before a code point that does not continue a cluster (combining class ≠ 0, Inherited, ZWJ/ZWNJ/CGJ, variation and
    Mongolian selectors) and not after a virama or a joiner, else at the limit — never inside a surrogate pair. Without
    the general category (harfrust keeps it private) a cut can still detach a spacing mark (e.g. Devanagari ा) or split
    a Thai syllable in a 256-unit run with no space; stage C may move the cut to `uo_text::grapheme`.
  - `heap_bytes`: `SHAPER_HEAP_BASE` 8 KiB + (GSUB+GPOS+GDEF+morx+kerx+kern bytes) × `SHAPER_HEAP_FACTOR_PERCENT` 170 / 100
    + plans × `SHAPER_HEAP_PER_PLAN` 4 KiB, measured below (between 1 and 2 × the kept bytes on all four fonts).
  - Not done here: the UTF-8 request (gate 1 names UTF-16 and UTF-8 for the bidi API; shaping stays UTF-16 as in the plan);
    `encode_gid` (uo-pdf, another agent).
- **Fixture fonts**: `core/tests/fixtures/fonts-shape/` — NotoNaskhArabic, NotoSansHebrew, NotoSansDevanagari,
  NotoSansThai Regular (hinted static TrueType/glyf, from `notofonts/notofonts.github.io` `fonts/<family>/hinted/ttf/`,
  2026-12-11) with the OFL text of each family's repository (`LICENSE-noto-<script>.txt`). `tools/fonts/font-license.mjs`
  classifies all four as open (OFL in the name table), so `check-fonts.mjs` accepts them without `allowed-fonts.txt`.
  sha256: Naskh `6f0a9203…2e6e`, Hebrew `cdefaf8e…02ee`, Devanagari `4e3c6663…2313`, Thai `61cf814e…ee44`. Tests skip
  (print and return) when a font is missing.

### Tests

`cargo test -p uo-fonts --features shape`: all pass (the whole crate, debug; plus the release memory run).

- `tests/shape.rs` (18): Arabic joining (init/medi/fina bases differ from the isolated form; Noto Naskh draws beh's dot
  as a GPOS-placed mark), lam-alef (Naskh uses contextual lam/alef forms, not one ligature glyph — Arial's ligature is
  the Word-oracle case), tashkeel (fatha above kasra, shadda stack via mkmk, zero advance, own base's cluster), joining
  across one-letter items through the context, Hebrew niqqud, bracket mirroring in an RTL item, Devanagari kssa conjunct,
  pre-base i-matra reorder, reph, Thai sara am decomposition and tone mark, the explicit feature list on Carlito (`liga`
  fi, `kern` AV only when listed, ranged settings), font units and determinism on a fresh face, itemization (scripts,
  levels, long-item cuts at spaces / cluster starts / never in a surrogate pair), limits and bad requests, the plan cache
  cap and LRU, the engine cmap/hmtx through `FontFuncs`, `Unsupported` for an sfnt version read-fonts refuses (Face::parse
  accepts it), `Face`/`ShapeScratch` `Send + Sync`, `ShapedGlyph` 24 B, no panic on hostile fonts (frontier-B quirk
  fonts, 40 mutations of the basic generated font, 25 mutations of each Noto font) and cluster/gid/cap invariants on
  1,200 random texts × 2 cluster levels.
- `tests/shape_memory.rs` (6, `uo-alloc`): M1, M2, M3 ×3, M5 — numbers below.
- Fuzz (`core/fuzz/src/fonts_shape.rs`): `fonts_shape` (hostile font bytes + random text from 16 complex-script blocks,
  lone and astral surrogates, script, direction, language incl. malformed tags, cluster level, features incl. ranged;
  invariants: clusters inside the item, gids < numGlyphs, glyph count ≤ cap, monotone clusters, an error leaves `out`
  untouched, the same output from a fresh face) and `fonts_shape_text` (the Noto fixtures + the generated base font,
  random text itemized at random levels, every item shaped with the paragraph as context). Seeds from
  `fonts_shape_seeds`. Fallback driver, 60 s each: `fonts_shape` 5,650,712 execs (94 k/s), `fonts_shape_text` 504,463
  execs (8.4 k/s), 0 crashes, slowest 23 ms. libFuzzer (nightly, Linux) not run here.

### Memory (release, x86_64 Windows, 2026-12-11)

| Gate | Result |
|---|---|
| M1 | a fresh face per font × 8 texts, shaped and dropped: live bytes back exactly; also a refused font, limit errors, `itemize` |
| M2 | 10,000 iterations × 4 fonts × 8 texts, 25 rotating (language × features) keys (> cap 8; 25 divides the 50-iteration sample period, so every sample sees the same cached plans), one scratch: flat to the byte after 200 iterations; 249,736 B kept above the start (4 faces' shaper data, 8 plans each, scratch); back to the start exactly when the faces go |
| M3 per face | kept after shaping 8 texts (1 plan) / estimate: Arabic 31,464 / 37,128 B (shaping tables 14,612 B); Hebrew 9,848 / 19,380 (4,172); Devanagari 134,192 / 144,347 (77,682); Thai 16,704 / 18,720 (3,784). First shape allocates 16.5–145 KB, peak 10–133 KB (the shaper's data). A plan is 1.0–3.6 KB |
| M3 per call (warm scratch) | 20 units: 616–1,136 B allocated (the output vector only), peak 360–672 B; 250 units: 7,136–12,296 B, peak 4,272–7,368 B |
| M3 hostile | worst over the generated hostile fonts, 256-unit item: peak 129,568 B, 145,128 B allocated per call |
| M3 scratch | an 800-syllable Thai item (> 1,024 glyphs) does not stay in the scratch: live after it ≤ live after the small calls |
| M5 | plan cache filled with 25 keys: count stays 8 from the 8th key on; live 51,236 B at the cap, 51,924 B after 25 keys; dropped with the face (M1 exact) |
| M4 | no new handle in this stage |
| M6 | no `unsafe` in uo-fonts (`#![forbid(unsafe_code)]` kept); harfrust and read-fonts forbid it |

For reference, the stage-1 numbers (Noto Naskh 35,264 B retained, Nirmala 45.2 KB) are the same order as M3 here.

### Wasm size (`uo-write.wasm`, `--features write`, profile `wasm`, 2026-12-11)

| Build | raw | gzip -9 | brotli -q 11 |
|---|---|---|---|
| A: without `uo-fonts/shape` | 4,591,503 | 1,624,912 | 1,163,763 |
| B: `shape` wired, nothing calls it (as committed) | 4,606,591 (+15,088) | 1,627,106 (+2,194) | 1,164,606 (+843) |
| C: B + a throwaway export calling `Face::shape` with a run-time script (not committed) | 5,644,088 (+1,052,585) | 1,982,183 (+357,271) | 1,429,782 (+266,019) |

C is what the module grows by once layout calls the shaper (+22% gzip; the stage-1 probe measured +366,186 gzip /
+277,592 brotli over a bare uo-fonts). B is the drop glue of the per-face shaper data, kept by LTO without a caller.
All three validate against the Safari 15 feature set (`wasm-tools validate --features=-all,wasm1,mutable-global,
saturating-float-to-int,sign-extension,reference-types,multi-value,bulk-memory`, the CI line); the negative check
(without bulk-memory) rejects. The Slides/Sheet viewer modules do not enable the feature, so they do not change.

### Process metrics (stage 3)

| Stage | Agent | Model | Wall time | Notes |
|---|---|---|---|---|
| 3 port | general-purpose (orchestrated) | Opus | about 1 h | rework inside the stage: tests rewritten after measuring Noto Naskh (dots as marks, lam-alef as contextual forms); ranged features needed the global 0 under them; M2/M5 printed inside the measured region (the harness's output capture counts as live bytes); `gen-notices` proc-macro parsing fixed |
