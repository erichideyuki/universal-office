# Where the engine is not Office yet

What the conformance corpus (`core/tests/corpus`) showed when it was made, December 2026: differences of the ENGINE, not of
the comparison. The exact distance of every document is in `core/tests/corpus/expected.tsv`, and most documents name their
cause in an `@ why`; this list groups them by cause. A name such as `rc-table/tb-diagonal` is a document: see it with
`cargo conformance rc-table/tb-diagonal -v`, and open it with `cargo conformance unpack`. The number after some causes is how
many documents share it.

To close one: fix the crate that owns the rule, run `cargo conformance <group>`, record the gain with `--bless`, and remove
the line and the `@ why`.

## Word (`word/`)

- Wavy borders (w:val wave, doubleWave) are pictures in Word, and lines of another form in ours: tblbdrs/gaps-other.
- A box around characters between two others with another border is about 1 pt lower on both sides: tblbdrs/run-border.
- In mode 12 a table does not go to the right of a text box of its own cell with layoutInCell 0:
  w7c-txbxcell/lc-cell-lic0-c12.
- Of a SmartArt without a node and with an empty drawing part, Word lays out three empty nodes from the layout
  definition: dgmspace/dgm-empty-189. Real files carry the drawing part, which is what we draw.
- The built-in geometry of a VML shape whose v:shapetype is not in the document: vmlpath/vp-type-missing.
- Word rasterizes the shadow of a shape, and with it its text, as pictures; the comparison finds no partner for them:
  rc-draw/dw-shadow.
- Words that are in none of the measured lists of `core/tools/hyphen/word-points` are divided at another point than by
  Word's own dictionary, which is Microsoft's and cannot be copied: wc-hyphen/hw-en-03, wc-hyphword/hw-de-0,
  wc-hyphpara/hp-de-left14z (about 25 documents). In five of some 450 justified lines Word moves the whole word although
  its first piece fits: wc-hyphpara/hp-en-both15.
- Seen while measuring the documents without run defaults, not in the corpus: a left-aligned line that ends in hanging
  punctuation is spread to the margin (zh-CN); several punctuation marks in a row, some of them full-width, are set closer in MS Gothic.
- A line in the middle of more embeddings than Unicode allows (130 controls): bidi/ctl-depth-overflow.
- 'Segoe UI Baltic' and 'Segoe UI CE' are Segoe UI in Word and in ours, but no open font has its widths, so the documents
  differ except with the installed fonts (UO_CONF_INSTALLED=1): wc-fonts_sys/c2x-segoe_ui_baltic, c2y-segoe_ui_ce (3).
- The font Word takes for a character the text's font does not have: for Chinese it changes from one character to the next
  within a run, and no rule was found: fallback/set-cambria, han-unset-calibri (9).
- Small ones: a line with en spaces in Calibri, which Word breaks with their nominal width and draws narrower
  (enspace/es-calibri), the character grid, whose rounding drifts by up to 1 pt along a line (wc-l-cgrid/cgrid-lc-4096,
  wc-l-charsind/charsind-grid), a word or a leader dot that fits by hundredths of a point (jsweep/js-arial-11,
  wc-l-jdist/m-jdist-carlito, tdsweep/tds-arb11), metafile
  text without its own spacing (wmftext/wt-vml: Windows sets each letter to whole pixels of the picture's size, by the
  hinted widths of the font, from 1.4 % narrower to 6 % wider in 6 measured pictures),
  one subscript size of Courier New (supraise/sr-courier-new), w:textAlignment by 0.3 to 0.6 pt with several sizes and
  fonts (textrules/tr-align-sizes, tr-align-fonts) and in lines of an exact height (textrules/tr-align-spaced).
- A text box without wrapping that fits its text (wrap none, spAutoFit) and is aligned to the left of the page: Word puts its
  right side on the left margin: lab/hdr-ind, lab/hdr-noind.
- The en spaces of a MERGEFIELD result make the line higher in Word, below its text: lab/A-a9-mergefield-5en. Word does it
  in this file each time, and in none of 28 others with the same field (textrules/tr-field-en, tr-field-en-cal: one run or
  several, other fields, other fonts), so no rule was found.
- The line of a paragraph beside a floating table that goes on from the page before is 1 pt lower, the width of the table's
  border: vmpages/vmf-float-fill, vmf-float-long.
- A hairline of the shading of the cells under a double border (0.12 pt): vmpages/vmf-nest-double.

## PowerPoint (`slides/`)

- b1a, b3a, b6a: glows, soft edges, 3-D and the shadow of a text are pictures of PowerPoint's own; ours have other pixels and
  another box. (The shadow of a shape is measured: `draw/shadow-lab`; not the one of a half transparent shape with a line, of
  an enlarged or a turned one, `draw/shadow-line`, nor of a text, `draw/shadow-lab2`. The shadow of a picture with an outline is
  one picture there: samples/stress-media.)
- samples/showcase_animado: an underline is 0.4 pt longer, and one small icon has slightly other colours in a quarter. Its .ppt
  twin: also the colours of the chart titles, and markers of a radar chart 1 pt larger.
- slides/charts/cat-long: the first turned label starts 0.6 pt further right; the widths of Aptos in PowerPoint's layout are not the
  ones of its file.
- slides/charts/pie-labels, pie-labels2, pie-labels3: a label PowerPoint puts where it fits best (no position, `bestFit`) and the
  labels in the end of six equal slices are up to 4 pt off.
- slides/holdout: decks made to try the rules of the charts, lines and shadows on fonts, sizes and frames they were not found with. The
  labels of a radar are cut earlier than ours (`radar-hold`, `radar-cut`); one step less on the axis over turned labels (`cut-hold`,
  `cut-hold2`); labels inside of a pie up to 1.2 pt off, and one broken two letters earlier (`pie-hold`, `pie-cut`); the shadow of a rounded, a
  star or a slanted form up to 3 pt larger (`shadow-hold`).
- b5b/0016, b5b/0036: a pen without a width in a WMF that maps no window is about twice as wide here.
- c1d/0041: PowerPoint draws nothing of the chart: it refuses a part whose `c:dLbl` has a `c:layoutTarget` in its layout. Ours does.
- b1a/0061, b1a/0175, slides/draw/lines: the dashes of a compound line on an ellipse or a heart are up to 2 pt further along.
- samples/pb-365: the circle of an SVG picture is 1.3 pt smaller on each side in PowerPoint, and PowerPoint renders the 3-D
  model anew, with other colours than the picture in the file.
- ppt/lo-stress-shapes: three preset shapes of page 1 and one of page 3 have other inner parts.
- samples/stress-text: 'Subscript' line: the 'e' is joined in ours and a separate line in PowerPoint; one size is 13.5 for
  14.29; underline 0.3 to 0.7 pt lower and strikethrough about 1.2 pt lower.
- samples/stress-advanced: 'est' stays on the line that PowerPoint breaks before it.
- samples/pb-midia: a picture on page 1 is slightly off in tone (about 2.6 of 255).
- b5b/0009: 'Hello', 'ABCxyz' and 'Thequickbrownfox' are regular in ours and bold in PowerPoint.
- b1a/0193: '•aute' is italic in ours and regular in PowerPoint; b1a/0151 has a bold line PowerPoint has regular.
- b1a, b3a, b5b, b6a, c1d (the 86 synthetic stress decks): about 2,700 PowerPoint lines without an equal one. Known causes:
  they are decks of every feature at once, and one other break moves every line after it (most text of b3a); text on a path or a wave (`textArchUp`, `textCircle`, `textWave1`: b1a/0146, 0151, 0197, b3a/0070, 0095,
  0100, 0105, ppt/lo-wordart-test) is outlines here and turned letters in PowerPoint's PDF, and its place on an ellipse is not
  explained (`uo-dml-render.md`); some stacked letters (`wordArtVert`) and columns of `eaVert` are 1 to 25 pt away.
- links/pp-jumps: the areas are up to 1.5 pt off. The deck is in Aptos, which is not in the repository and whose widths were not measured.
- bidi/digits-persian, bidi-pages/digits-persian: PowerPoint draws the word rial as one ligature, 0.9 pt narrower than the open font's letters.
- text/vertical, text/decoration2: upright and turned letters mixed in one column; the pitch of the dashes under a text of two sizes.
- text/breaks, hanging3: a simplified Chinese sign that MS Gothic or Malgun Gothic lacks comes from another font, whose line is 0.5 to
  0.9 pt lower: the layout does not know the signs of a font.
- text/lang-hebrew, lang-order, lang-digits, holdout/rtl-brackets (the same texts in paragraphs that run from the right): PowerPoint turns the Latin letters of some pieces of a Hebrew or an Arabic run around (beside a
  tab, a quote or a bracket that closes); some widths of Hebrew and Arabic letters there. text/lang-signs: breaks beside `¥`.
- text/thai-words, thai-mix: a line filled to a tenth of a point ends elsewhere. A word missing from `uo-text/data/thai-words.txt` is not broken.
- samples/stress-advanced: Aptos has other widths in PowerPoint's layout than in its file.
- text/waves: one wave more under a text; ppt/lo-footer-test: a bold line of 28 pt is one space longer, not explained.
- slides/text: vertical2, stacked: insets and spaces of stacked letters, up to 1 pt a line; a turned shape with vertical text is
  outlines in PowerPoint.
- slides/charts/mixed: the title of a vertical axis is 0.6 pt higher, and a line of 85 points has a little less ink. mixed2: a pie with
  labels that PowerPoint puts where they fit best.
- slides/draw/lines: a gradient and a pattern on a line have slightly other colours at the corners. draw/table-merged: the line between two
  merged cells that ends under a thicker one, and one that begins at a line of another colour.
- slides/draw/gradients-tile: a gradient towards the middle (`path="rect"` and `shape`) is a picture in both files. All of it has the same
  mean colour; one quarter of it reads 6.5 of 255 apart, where the pixels fall.

## PowerPoint: a presentation that plays (`playback/`)

The times are frames of the export (33 ms). `painter:` is what the canvas painter does (`uo-wasm/js/slides-transition.ts`,
`slides-reveal.ts`), measured by `core/tests/playback/painter.test.mjs`; the rest is the engine.

- probes/bg-probe: slide 2 lasts 2 frames less and slide 7 about 2 more than the same slides next to them, a hiccup of that film. Before the
  frame of the first slide was right the two errors hid each other, so this one grew (3 to 4 frames).
- decks/pb-enfase, pb-midia, showcase_animado: one frame less in all: a slide with repeated or turned effects of emphasis ends
  one frame later in PowerPoint (slides 3 and 4 of pb-enfase).
- decks/pb-entrada, pb-saida-2: slide 5 of pb-entrada: the first effect is seen 0.5 s late (the film stops for that time); on slides 6
  and 8 the record takes another shape of a like colour for the letters that come in.
- decks/pb-trajetorias, pb-trajetorias-2, pb-saida-2: what is left is of the record: the box of the film joins two shapes of a like colour.
- decks/pb-texto-2 (slide 7): PowerPoint shows all the text from the start; ours brings it in by paragraphs.
- ppt/pb-midia-2 (slide 7): PowerPoint does not play the linked film of a `.ppt`.
- decks/showcase_animado: effects of a hand-made main sequence begin up to 12 frames apart from PowerPoint's.
- painter: the transitions that take the picture to pieces (honeycomb, shred, vortex, fracture, checkerboard) have pieces of the size and the
  course of PowerPoint's, not the same pieces; origami and airplane are the outline of the folded paper, wind, curtains, drape and the page
  curls a sheet without the light of PowerPoint's. The ones of the content (rotate, orbit, window, fly through, ferris wheel, conveyor,
  pan) tell the content from the background by its colour: with a background that is not of one colour the whole slide moves.
- painter: Random is one of the others, at random in PowerPoint too; ours is a cross-fade.

## Excel: printing, values and editing (`sheet/`)

- sheet/print/dr-chart-pie, dr-chartsheet, dr-chartsheet-p: labels in the slices of a pie are up to 1.5 pt off, along the edge.
- sheet/print/s-showcase: the charts are in Aptos Narrow, which the open fonts of the suite do not have: other widths and lines.
- sheet/print/dr-shapes: Excel rasterizes the shadow of a shape and of its text as pictures; the engine has no such
  pictures.
- sheet/print/dr-rich: in a row made higher by another size, the texts of a rich cell stand 1.3 to 2.2 pt higher.
- sheet/print/overflow, fonts, s-showcase: right-aligned and centred texts in Aptos Narrow (a workbook without a theme, whose
  font the suite does not have) are up to 10 pt from Excel's: the stand-in has other widths.
- sheet/print/dr-crop-rot: Excel embeds only the cropped pixels; the engine embeds the whole picture and clips it.
- sheet/print/dr-pic-offsets: Excel prints a sliver of a picture whose offset is past its cell, and resamples a low
  picture; the engine does neither.
- sheet/print/papers: a Letter page on an A4 printer (the driver scales it). hf-codes: a header in 14 pt Arial is 0.7 pt lower
  in Excel. hf-styles: Excel prints `a&&b` after other codes as `a&B`. s-demo, cal-calibri16: single texts 0.7 pt apart.
- sheet/cells/cell-gradient: Excel prints oblique and path gradients as pictures of the screen's pixels; ours are shadings.
- sheet/cells/cell-borders, -borders-grid, -bw, cell-edges, sheet/print/fonts-cal: where borders or gridlines of different
  cells meet in a corner, up to 2 pt of a line.
- sheet/cells/cell-cf: Excel prints the icons of a conditional format as pictures of 24 pixels; ours are vectors.
- sheet/cells/cell-rich: the last line of a wrapped rich text in a smaller font is 0.7 pt too low.
- sheet/cells/cell-turned-auto, -80: the automatic height of a row of turned text is up to 3 px off, since Excel measures it
  without whole-pixel widths. cell-turned-wrap: Excel breaks a wrapped turned text into lines; ours stays on one.
- The circular references of files/xls/b-book and sheet/values/b-book move on at every calculation.

## Formulas (`calc/`)

- The bar shows ='TRUE'!A1 where Portuguese Excel has =TRUE!A1: the quotes follow the language: entry/rewrite.
- entry/table-spaces: Excel keeps spaces around the brackets of a column (`Tbl[ [ A] ]`, `Tbl[ @B ]`); the engine drops some.
- entry/spill-corner: Excel applies the # of B2:A1# to the whole range (#REF!), the engine to A1 alone.
- The 15th digit of some statistical, complex and financial functions (order of the operations): stat-dist, eng/IMCSC,
  fin/PPMT.
- XIRR: Excel ends at a value `guess * n / 2^k` 1E-9 to 6E-9 from the root, so it halves an interval; when it stops was not
  found: rates/XIRR, fin/XIRR. RATE, IRR and YIELD stop before full convergence too.
- COUPDAYS on basis 1 with four coupons a year, settled on 31 August: 92 days in Excel: fin/COUPDAYS.

## Other formats and saving (`files/`)

- files/xls/biff5-gaps: the fill of A3 has the index 47 of the workbook's own palette (E3E3E3) and is C0C0C0 in Excel; the font
  with the same index is E3E3E3 there too.
- files/xls/xls1-0073: a cell that adds 1 to itself keeps the empty text the file has in Excel; the engine calculates 0.
- files/ppt/lo-stress-shapes: PowerPoint reads four shapes (a trapezoid, a heart, a donut and a block arc of LibreOffice) as custom
  geometry; the engine names the preset, which draws the same.
- Saving a document with tracked changes as `.odt` writes the final text, without the changes (`text:tracked-changes` is read, not
  written).
- `.odt` of word/numbering2/ovr-after-virtual: a number that overrides the start of an upper level starts the list again.
- files/revisions/size-font: the record has the size set by a macro (`Font.Size`), which writes `w:sz` alone. The commands of
  Word's ribbon write `w:sz` and `w:szCs` (measured with Grow Font), and so does the engine.
- Deleting a selection from the middle of a paragraph to the middle of the next one: with another format in each, Word leaves two
  paragraphs when nothing is tracked (measured); the engine joins them, with the format of the last.
