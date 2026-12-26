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
- The circular references of files/xls/b-book and sheet/values/b-book move on at every calculation.

## Formulas (`calc/`)

Outside the ETS models, IMCSC and IMCOT near 0, random/left and the statistics of LINEST and LOGEST with collinear columns, every value agrees
to 11 digits or more. What is left is the last digits, of an algorithm that was not identified (`docs/modules/uo-calc.md`,
"Excel's numeric helpers", says what was measured):

- The incomplete gamma and beta functions: Q of a half-integer over the mean, the expansion near a large mean, the steps and the
  continued fraction of the beta function: CHISQ.DIST.RT, BETA.DIST, T.DIST*, F.DIST*, BINOM.DIST*, NEGBINOM.DIST, T.TEST, F.TEST.
- The error function: ERFC of a small negative number, NORM.S.DIST under -10, Z.TEST. GAMMA of a fraction and over 100.
- The search of the inverses (`*.INV`, CONFIDENCE.T, NORM.S.INV of 0.2): Excel ends on a value whose probability is exact.
- HYPGEOM.DIST; LINEST, LOGEST, TREND and GROWTH (the order of the sums of the decomposition); MINVERSE of an ill-conditioned
  matrix; BESSELK; CUMIPMT of 10.5 periods; a YIELD of 0.4%; IMTAN, IMCOT, IMCSC, IMCSCH and IMLOG2, one or two digits.
- IMCSC and IMCOT near 0 lose up to 8 digits in Excel, in a subtraction; the engine loses fewer in IMCSC.
- stat-ets: the initial states and the optimiser of FORECAST.ETS are not documented; exact series agree, noisy ones do not.
- fix-elapsed: with less than 1E-6 s to half a second, `s [h]` rounds up in Excel, and `ss,00 [h]` only from 1E-10 s.
- entry/table-brackets-lost: `Tbl[ [#All] ]` comes back as `Tbl [#All] `, a defect of Excel that is not copied.
- XIRR answers 2.98E-09 when the first flow is 0 (no document has it), and ODDFPRICE and ODDFYIELD lose a coupon or refuse the dates
  when the first coupon or the maturity is at the end of some months (random/left): defects of Excel that are not copied.
- random/left: the rows of the blind sample that differ, some 50 of them in the last digits; ODDFYIELD settled on the last day of
  February has 10 to 12 digits; IRR and RATE of amounts from 5E+11 on have a rate in one and `#NUM!` in the other when the rounding
  that is left is near 1E-4; T.DIST and F.DIST with more than 10,000 degrees of freedom have 10 to 14 digits.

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
