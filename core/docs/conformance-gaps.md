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
- Of a SmartArt without a node and with an empty drawing part, Word lays out three empty nodes from the layout
  definition: dgmspace/dgm-empty-189. Real files carry the drawing part, which is what we draw.
- Word rasterizes the shadow of a shape, and with it its text, as pictures; the comparison finds no partner for them:
  rc-draw/dw-shadow.
- Words that are in none of the measured lists of `core/tools/hyphen/word-points` are divided at another point than by
  Word's own dictionary, which is Microsoft's and cannot be copied: wc-hyphen/hw-en-03, wc-hyphword/hw-de-0,
  wc-hyphpara/hp-de-left14z (22 documents, one to eight words each).
- Seen while measuring the documents without run defaults, not in the corpus: a left-aligned line that ends in hanging
  punctuation is spread to the margin (zh-CN); several punctuation marks in a row, some of them full-width, are set closer in MS Gothic.
- A line in the middle of more embeddings than Unicode allows (130 controls): bidi/ctl-depth-overflow.
- MS Mincho and PMingLiU are cloud fonts: until a document of the session has loaded them, Word does not know every character
  they have, and draws 你 of a Times New Roman run with Yu Gothic. Ours takes the font as it is: cjkbreak/def-en, def-ja, f-en
  (equal in what is compared; 2 to 6 pt a line in height with UO_CONF_INSTALLED=1).
- Small ones: a line with en spaces in Calibri, which Word breaks with their nominal width and draws narrower
  (enspace/es-calibri), the character grid, whose rounding drifts by up to 1 pt along a line (wc-l-cgrid/cgrid-lc-4096,
  wc-l-charsind/charsind-grid), a word that fits by hundredths of a point (jsweep/js-arial-11, wc-l-jdist/m-jdist-carlito), a
  leader dot over the rounded widths of Caladea (tocdots/tocdots-font-Cambria, equal with Cambria), metafile
  text without its own spacing (wmftext/wt-vml: Windows sets each letter to whole pixels of the picture's size, by the
  hinted widths of the font, from 1.4 % narrower to 6 % wider in 6 measured pictures).
- The bounds of a heavy wavy underline: Word cuts the line into pieces of 75 pt whose crests are up to 0.36 pt apart in height, and
  only the bounds of each piece are in the record, not its curve: ulstyles/ul-wavyHeavy (0.2 pt).
- A text box without wrapping (`wrap="none"`) IN the line of text is as wide as its text in Word, and as high with auto fit; ours keeps the
  size of the file, which is the same one when Word saved it: nowrapbox/nw-inline*. The ones with an anchor are done.
- The en spaces of a MERGEFIELD result make the line higher in Word, below its text: lab/A-a9-mergefield-5en. Word does it
  in this file each time, and in none of 28 others with the same field (textrules/tr-field-en, tr-field-en-cal: one run or
  several, other fields, other fonts), so no rule was found.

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

- decks/pb-texto, ppt/pb-texto: three frames in which the part of the text that is seen is 0.13 off (0.12 is the tolerance of the
  estimate). A paragraph that flies in starts 6 to 35 pt lower in PowerPoint, which gives `#ppt_h` of a text a margin that depends on the font
  (measured in four fonts and sizes, `uo-pptx.md`; the measure of the font was not found).
- ppt/pb-midia-2 (slide 7): PowerPoint does not play the linked film of a `.ppt`, also with the film in its place; the engine does.
- What the build list does to the effects of a text (`uo-pptx.md`) was measured in films only. In a show the engine does the same: after
  an entrance by paragraphs, an exit or a spin of the whole shape moves the background and leaves the text. A live show of PowerPoint was not
  looked at.
- The live show waits for a click before a step with a time of its own; the export of the same slide does not (`probes/delays`). What the
  live show does was not measured.
- painter: the transitions that take the picture to pieces (honeycomb, shred, vortex, fracture, checkerboard) have pieces of the size and the
  course of PowerPoint's, not the same pieces; origami and airplane are the outline of the folded paper, wind, curtains, drape and the page
  curls a sheet without the light of PowerPoint's. The ones of the content (rotate, orbit, window, fly through, ferris wheel, conveyor,
  pan) tell the content from the background by its colour: with a background that is not of one colour the whole slide moves.
- painter: Random is one of the others, at random in PowerPoint too; ours is a cross-fade.

## Excel: printing, values and editing (`sheet/`)

- sheet/print/dr-chart-pie, dr-chartsheet-p: labels in the slices of a pie are up to 1.5 pt off, along the edge.
- sheet/print/s-showcase: the charts are in Aptos Narrow, which the open fonts of the suite do not have: other widths and lines. With
  the font (UO_CONF_INSTALLED=1) only the pie of page 12 differs: its legend, 1 pt of a slice, and its sixth colour.
- sheet/print/dr-shapes: Excel rasterizes the shadow of a shape and of its text as pictures; the engine has no such
  pictures.
- sheet/print/dr-pic-offsets: Excel prints a sliver of 0.02 pt of a picture whose offset is past its cell, and writes a low picture
  with 200 pixels to the inch; the engine does neither.
- sheet/print/dr-scale150, dr-chartsheet, dr-chartsheet-default: the title of a chart is up to 1.3 pt off its middle, to one side or
  the other, and the letters of a chart are whole dots (9.96 for 10 pt) before the zoom. No rule was found for the first.
- sheet/cells/base-tops: the screen descent of Segoe UI from 20 pt, and of Verdana and Aptos from 24 pt, is a pixel off, and with it
  the text at the bottom of the row (0.7 to 1.8 pt). Rows of italic Arial are a pixel higher at 14 and 24 pt in Excel, those of bold
  Arial and Times at 32 and 36 pt one or two.
- An oblique text in another size than 11 pt stands up to 2 pt away, and one that wraps goes on one line: Excel breaks it where the
  height of the row allows, letter by letter in an automatic row (not in the corpus).
- sheet/random (random workbooks, asked after the rules were written): turned: oblique texts of 9 and 14 pt are 0.5 to 1.7 pt off;
  turned-wrap: a few of 70 texts break a word sooner or later than in Excel; borders, borders-grid: up to 0.3 pt of a line where three
  styles meet; fonts-zoom: one text of 70 is 0.7 pt off.

## Formulas (`calc/`)

Outside IMCSC and IMCOT near 0, the season that FORECAST.ETS detects, random/left and the statistics of LINEST and LOGEST with collinear columns, every value agrees
to 11 digits or more. What is left is the last digits, of an algorithm that was not identified (`docs/modules/uo-calc.md`,
"Excel's numeric helpers", says what was measured):

- The incomplete gamma and beta functions: Q of a half-integer over the mean, the expansion near a large mean, the steps and the
  continued fraction of the beta function: CHISQ.DIST.RT, BETA.DIST, T.DIST*, F.DIST*, BINOM.DIST*, NEGBINOM.DIST, T.TEST, F.TEST.
- The error function: ERFC of a small negative number, NORM.S.DIST under -10, Z.TEST. GAMMA of a fraction and over 100.
- The search of the inverses (`*.INV`, CONFIDENCE.T, NORM.S.INV of 0.2): Excel ends on a value whose probability is exact.
- HYPGEOM.DIST; LINEST, LOGEST, TREND and GROWTH (the order of the sums of the decomposition); MINVERSE of an ill-conditioned
  matrix; BESSELK; CUMIPMT of 10.5 periods; a YIELD of 0.4%; IMTAN, IMCOT, IMCSC, IMCSCH and IMLOG2, one or two digits.
- IMCSC and IMCOT near 0 lose up to 8 digits in Excel, in a subtraction; the engine loses fewer in IMCSC.
- stat-ets: the model is Excel's, to the last digits; the season it detects is another one in about one of ten noisy series, and
  the forecast with it (a rule for the hill of the autocorrelation is missing: `docs/modules/uo-calc.md`, "The ETS model of
  Excel"). With the season given in the formula there is no difference. Dates by half months have a step of 15.5 days in Excel.
- fix-elapsed: with less than 1E-6 s to half a second, `s [h]` rounds up in Excel, and `ss,00 [h]` only from 1E-10 s.
- entry/table-brackets-lost: `Tbl[ [#All] ]` comes back as `Tbl [#All] `, a defect of Excel that is not copied.
- XIRR answers 2.98E-09 when the first flow is 0 (no document has it), and ODDFPRICE and ODDFYIELD lose a coupon or refuse the dates
  when the first coupon or the maturity is at the end of some months (random/left): defects of Excel that are not copied.
- random/left: the rows of the blind sample that differ, some 50 of them in the last digits; ODDFYIELD settled on the last day of
  February has 10 to 12 digits; IRR and RATE of amounts from 5E+11 on have a rate in one and `#NUM!` in the other when the rounding
  that is left is near 1E-4; T.DIST and F.DIST with more than 10,000 degrees of freedom have 10 to 14 digits.

## Other formats and saving (`files/`)

- files/ppt/lo-stress-shapes: PowerPoint reads a trapezoid, a heart, a donut and a block arc without the data of newer versions as custom
  geometry; the engine names the preset, which keeps the handles for editing. Every type from 1 to 202 was asked: the ones it turns
  into custom geometry are 8, 19, 23, 57, 74, 76, 83, 89, 90, 91, 93, 95, 99, 100, 101 and 182. Whether each outline is the same was not compared.
- Saving a document with tracked changes as `.odt` writes the final text, without the changes (`text:tracked-changes` is read, not
  written).
- `.odt` of word/numbering2/ovr-after-virtual: a number that overrides the start of an upper level starts the list again.
- files/revisions/size-font: the record has the size set by a macro (`Font.Size`), which writes `w:sz` alone. The commands of
  Word's ribbon write `w:sz` and `w:szCs`, and so does the engine: files/edits/font-change has Word's answer to Grow Font. With changes
  tracked Grow Font leaves another value in `w:szCs` (28 beside 32), so the size box itself, which no macro reaches, was not asked.
- Deleting a selection from the middle of a paragraph to the middle of the next one: with another format in each, Word leaves two
  paragraphs when nothing is tracked (measured); the engine joins them, with the format of the last.
