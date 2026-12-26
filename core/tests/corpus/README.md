# The conformance corpus

Office documents kept as text, and what Word, Excel and PowerPoint made of each one. `cargo conformance` runs them through
the engines and says how far each result is from Office's. A run needs no Office, no Office font and no file on disk
besides this folder, so it is the same on a developer's machine and on GitHub (`.github/workflows/conformance.yml`).

| Path | What it is |
|---|---|
| `<area>/<group>.uoc` | a group of related documents: `word/`, `slides/`, `playback/` (presentations that play: `playback.rs`), `sheet/`, `calc/` (formulas), `files/` (other formats, saving, editing) |
| `_shared.uoc` | the parts that several groups have; written by `cargo conformance fmt` |
| other files in `files/` | the parts named by `: file name`: embedded **open** fonts, listed in `tools/fonts/allowed-fonts.txt` when their license is not readable |
| `playback/painter.tsv` | the same for what the canvas paints of a presentation that plays (`core/tests/playback`) |
| `expected.tsv` | the known distances from Office: `document<TAB>key=distance …`; a document that is not there is equal. The line of a group counts its documents |

The format is described in `core/crates/uo-testkit/src/corpus.rs`, the suite is `core/crates/uo-conformance` (one module
per area: its documentation says which records it reads and what each distance means).

## Running it

From `core/`:

```sh
cargo conformance                      # everything
cargo conformance word/left            # the documents whose area/group/name holds the text
cargo conformance calc/ sheet/ -v      # several, with a line for each document that is not equal
cargo test -p uo-conformance --profile conformance      # what CI runs
node --test tests/playback/painter.test.mjs              # and this: the transitions and masks the canvas paints
```

`WORSE` is a failure: a distance grew, or a new one appeared. Getting closer to Office never fails. A group that lost
documents, or that compares fewer of them whole, fails too.

"Compared only in part" counts the documents where a piece of Office's answer cannot be checked here: most of them use a font
that cannot be in the repository (`@ needs-font`). `UO_CONF_INSTALLED=1` runs with the fonts of your machine instead, which
tells a font difference from an engine one; it cannot bless. `UO_CONF_DUMP=<document>` prints both sides of one document. The
suite takes seconds in this profile and minutes without optimization, so a debug build skips it.

What the engine still does differently, by cause, is in `core/docs/conformance-gaps.md`.

## Adding a document by hand

A new group is a new `.uoc` file in its area. This one is complete:

```text
uo-corpus 1

=== indent-0
--- [Content_Types].xml < @[Content_Types].xml-8
@@ 1 1
@@ 4 7
<Default Extension="xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
--- _rels/.rels < @.rels-1
@@ 1 1
@@ 3 1
<Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
--- word/document.xml
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>
<w:p>
<w:pPr>
<w:ind w:left="0"/>
</w:pPr>
<w:r>
<w:rPr>
<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>
<w:sz w:val="24"/>
</w:rPr>
<w:t>An indented line</w:t>
</w:r>
</w:p>
<w:sectPr>
<w:pgSz w:w="11906" w:h="16838"/>
<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
</w:sectPr>
</w:body>
</w:document>
--- !office
page 595.32 841.92
l 83.28 72.02 157.56 12 Anindentedline

=== indent-720
--- [Content_Types].xml = indent-0
--- _rels/.rels = indent-0
--- word/document.xml < indent-0
@@ 5 1
<w:ind w:left="720"/>
--- !office
page 595.32 841.92
l 83.28 108.02 193.56 12 Anindentedline
```

- `=== name` starts a document, `@ key value` is a property (`@ ext xlsx`; without one it is a `.docx`), `--- name` a part.
- XML is broken after each `>` that a `<` follows; the break is not content. A real newline is `\n`.
- `= indent-0` is the same part of an earlier document. `< indent-0` is that part with changes: `@@ 5 1` replaces 1 line
  from line 5 with the lines below it. `@@ 5 0` inserts before line 5, and nothing below `@@ 5 1` deletes the line. Every
  number is a line of the base, not of the result.
- `= @name` and `< @name` take the part from `_shared.uoc`.
- `--- !name` is a record, not a part of the document. Leave `!office` out: Office writes it (below).

Then `cargo conformance fmt` rewrites every group in its shortest form. It changes no document, but `#` comments are lost, as with every
command that writes a group: an explanation goes in a property (`@ why …`).

## Adding a real file

```sh
cargo conformance pack word/left D:/lab/left-7.docx      # a file, or a folder with files
cargo conformance unpack word/left/left-7 target/tmp/x   # and back, to open it in Office
```

**Never a customer's document, nor one taken from the internet or a private corpus: this repository is public, and a
deleted file stays in its history.** Reproduce the problem in a small document of your own, with invented text. `pack`
refuses a document with an embedded font, and `tools/fonts/check-fonts.mjs` (the commit hook and CI) finds the fonts
written inside a `.uoc`.

## Getting Office's answer

On Windows, with Office and its fonts, and Python with `pypdfium2`, `pypdf`, `pdfminer.six` and `pillow`:

```sh
node tools/conformance/office.mjs word/left                  # the documents without an answer
node tools/conformance/office.mjs word/left --only left-7    # these ones
node tools/conformance/office.mjs word/left --force          # all of them again
```

It writes a few documents at a time to a temporary folder in `core/target/tmp`, has Word, PowerPoint or Excel make their
PDFs, stores what they drew and deletes the folder, also when it fails. It waits for the repository's Office lock and
does not touch what you have open. Review the difference it leaves in the group: after an Office update an old answer
may change.

It answers the pages: `word/`, `slides/` and the `!print` of `sheet/` (texts, fills, edges and drawings with their colours).
What it does not answer, or answers with care:

- **Missing fonts** (`word/wc-fonts_sys`, `word/fallback`): add `--fresh`. Word remembers a substitution for its whole
  session, and the answer then depends on the document before.
- **Measured in a lab, not read from a PDF** (`slides/links`, `fallback`, `rtl`, `bidi`, `dates`): `pptx-oracles.py` made
  these records from the measurements in `core/tests/fixtures`. Do not ask `office.mjs` for them: its answer has no `e` lines, where each
  piece of a line stands. (`bidi/ctl-lri` and `bidi/digits-persian` have the answer of the whole page, for the lab's contradicted it;
  `rtl/bullets` too, with the `e` lines of the lab but the one of `a.`, which was measured in another font.)
- **`without FONT` in a record of `slides/fallback`**: a font the measured machine did not have, with its spaces as `_`. Office's
  cloud fonts (MS Mincho, PMingLiU) load only for a run that names them, so a character that falls back to one is drawn in the
  next font of the engine's list, and the suite passes over the font and its open stand-in; a run whose slot names the font
  still gets it. `without FONT CHARS` is a font that is there but has no glyph for these characters (Hangul in Yu Gothic).
  Neither line changes what the engine asks for: on a machine with MS Mincho the engine takes it first.
- **A workbook that prints the date or its folder** is refused, since `@ now` and `@ path` have to change with the answer:
  `xlsx-corpus.py answer`. `@ printer` names the printer driver its page depends on.
- **Formulas**: `calc-cases.py excel <group>` asks Excel for the values, `calc-cases.py readback <group>` for the formula as
  Excel writes it back.
- **Presentations that play** (`playback/`): the answer is read from a film. PowerPoint makes it
  (`slides/tools/ppt-lab/playback/run-playback.mjs`, or `capture-ppt.ps1`), `cargo conformance timeline` says where to look
  and `playback.py` writes `<name>.office`, which `cargo conformance office playback/<group> <folder>` stores. Export a deck three times
  (`ppt-2.mp4`, `ppt-3.mp4`): the export draws a wrong frame now and then, and `playback.py` says what to do when it stops. The live show
  (`!show`) is what `f5-probe.ps1` recorded.
- **Edits** (`files/revisions`, `files/edits`): the body Word saved after the same commands, from
  `write/tools/revisions-oracle` and `run-experiment.ps1` of the Word lab.
- **`.xls` and `.ppt`**: `files-twins.ps1` has Office save the binary file in the new format, and the engine's reading of the
  binary is compared with that twin.

A workbook that Excel saved is compared with the values in it.

## Recording a distance

```sh
cargo conformance word/left --bless     # the filtered documents
cargo conformance --bless               # everything; also drops the lines of removed documents
```

Bless when the engine got closer, so that it cannot go back, or for a new document that is not equal yet. A distance
that grew is a regression until someone shows that Office does the same. Read the difference of `expected.tsv` before
committing it. No tolerance is widened to make a document equal.

## What it replaces

The PDFs, images and measurement folders that the labs left on disk. A run needs none of them, and neither does a new answer:
`office.mjs` makes its files and deletes them. The films of PowerPoint are not kept either: their records are.

What the corpus does **not** cover: the pixels of a page or of a slide anywhere (antialiasing, the detail of a picture, the
inside of a 3D transition beyond 16 x 9 cells), the sound of a film, and the look of Office's own windows. The Rust tests that
read `core/tests/fixtures` and `core/crates/*/tests` still need those folders.
