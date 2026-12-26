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

- samples/showcase_animado (and its .ppt twin), samples/stress-media, samples/stress-shapes, b1a, b3a, b6a: PowerPoint turns
  shadows, glows, soft edges and 3-D into pictures of its own; ours have other pixels and a box up to 4 pt larger or smaller.
- slides/charts (cat-long, dates, density-v, density-v2), samples/stress-shapes and ppt/lo-stress-shapes ('15', '45'):
  PowerPoint writes turned chart labels as outlines without text, so only ours has the words.
- slides/charts/radar: PowerPoint breaks a category that does not fit beside the chart and makes the radar smaller.
- slides/charts/pie-labels, pie-labels2, pie-labels3: labels at the edge of a slice are up to 3 pt off, and a long one that
  PowerPoint breaks ('Categoria 2; 3,2') is one line here.
- samples/showcase_animado, slides/charts/radar-scale: the values of a radar chart in Arial start 1.6 pt too far right.
- slides/charts/markers: PowerPoint also fills the two strokes of an x, star or plus marker, which leaves no ink.
- b5b/0016, b5b/0036: a pen without a width in a WMF that maps no window is about twice as wide here.
- slides/draw/arrow-sizes: an open arrowhead (`arrow`) of the shortest length has 2 to 4 % more ink.
- slides/draw/color-models: an a:scrgbClr above 100 % is cut before its modifiers; PowerPoint cuts the result.
- c1d/0041: PowerPoint does not draw the chart (it refuses the part); ours does.
- b1a/0061, b1a/0175: the dashes of a compound line on a closed shape start 2 to 6 pt further along.
- samples/pb-365: the circle of an SVG picture is 1.3 pt smaller on each side in PowerPoint, and PowerPoint renders the 3-D
  model anew, with other colours than the picture in the file.
- ppt/lo-stress-shapes: three preset shapes of page 1 and one of page 3 have other inner parts.
- samples/stress-text: 'Subscript' line: the 'e' is joined in ours and a separate line in PowerPoint; one size is 13.5 for
  14.29; underline 0.3 to 0.7 pt lower and strikethrough about 1.2 pt lower.
- samples/stress-advanced: 'est' stays on the line that PowerPoint breaks before it.
- samples/pb-midia: a picture on page 1 is slightly off in tone (about 2.6 of 255).
- b5b/0009: 'Hello', 'ABCxyz' and 'Thequickbrownfox' are regular in ours and bold in PowerPoint.
- b1a/0193: '•aute' is italic in ours and regular in PowerPoint; b1a/0151 has a bold line PowerPoint has regular.
  Bullets in several b1a and b3a decks take the weight or slant of the text.
- b1a, b3a, b5b, b6a, c1d (the 86 synthetic stress decks): about 3,300 PowerPoint lines without an equal one. Known causes:
  Thai is broken by a dictionary in PowerPoint and by letter here, and one other break moves every line after it (most
  text of b3a); text on a path or a wave (`textArchUp`, `textCircle`, `textWave1`: b1a/0146, 0151, 0197, b3a/0070, 0095,
  0100, 0105, ppt/lo-wordart-test) is outlines here and turned letters in PowerPoint's PDF, and its place on an ellipse is not
  explained (`uo-dml-render.md`); some stacked letters (`wordArtVert`) and columns of `eaVert` are 1 to 25 pt away.
- links/pp-jumps: the areas are up to 1.5 pt off. The deck is in Aptos, which is not in the repository and whose widths were not measured.
- bidi/digits-persian: PowerPoint draws the word rial as one ligature, 6 pt narrower; and 1.2 pt of the digits with their separators
  are not explained.
- text/vertical, text/breaks, text/decoration: upright and turned letters mixed in one column, Thai, and the ends of
  some underlines.
- slides/text: digits of a Hindi, Bengali, Tamil or Thai run are drawn in the font of the script in PowerPoint, up to 5 % wider or
  narrower (decimal-tab*, draw/arrow-thin); Hebrew in a run marked as Chinese is laid left to right there (bidi-language, hanging4).
- slides/text: vertical2, stacked: insets and spaces of stacked letters, up to 1 pt a line; a turned shape with vertical text is
  outlines in PowerPoint. bullet2: bullets of 400 % are told apart by the reader of the suite, not by their place.
- slides/charts/mixed2: the steps of a radar axis; a long label of a pie or a bar is broken by PowerPoint.
- slides/draw/lines, arrow-lines: dashes of compound lines on closed shapes start elsewhere; round dots with an arrowhead are one shape
  here and one each there.
- bidi-pages: the decks of `bidi` exported whole: a mark over a sign beside a bracket is 14 pt off, the word rial is one ligature.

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
