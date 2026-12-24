# Where the engine is not Office yet

What the conformance corpus (`core/tests/corpus`) showed when it was made, December 2026: differences of the ENGINE, not of
the comparison. The exact distance of every document is in `core/tests/corpus/expected.tsv`, and most documents name their
cause in an `@ why`; this list groups them by cause. A name such as `rc-table/tb-diagonal` is a document: see it with
`cargo conformance rc-table/tb-diagonal -v`, and open it with `cargo conformance unpack`. The number after some causes is how
many documents share it.

To close one: fix the crate that owns the rule, run `cargo conformance <group>`, record the gain with `--bless`, and remove
the line and the `@ why`.

## Word (`word/`)

- Presets that Write does not know (callouts, scrolls, moon …) are drawn as rectangles: txgeom/tg-02, tg-09, tg-12,
  tg-17, tg-18 (13 documents).
- Text is laid out against the wrong side of the picture with wrapping on the largest side of a centred contour:
  wrapcontour/ct-diamond-tight-center-largest.
- w:outline, emboss and imprint are not drawn: rc-toggles/tg-outline, tg-emboss, tg-imprint.
- w:vanish in both the paragraph and the character style is a toggle, so the text is seen in Word:
  rc-toggles/tg-vanish.
- A linked text box with id 0 shows the overflow of the first one; Word shows nothing: txbxlink/lk-id0.
- In mode 12 a table does not go to the right of a text box of its own cell with layoutInCell 0:
  w7c-txbxcell/lc-cell-lic0-c12.
- Text wider than a centred or right tab stop allows starts left of the margin; Word starts it at the margin in mode
  14: tabs/tabs-overflow-c14.
- wp14:sizeRelH and sizeRelV are not applied: rc-draw/dw-sizerel-margin, rc-draw/dw-sizerel-page.
- Word draws the empty nodes of a SmartArt without text: dgmspace/dgm-empty-189.
- The picture anchored to a paragraph with space before is 10 to 20 pt too low: anchorbefore/ab-after-b400 (7).
- docDefaults without w:pPrDefault: Word puts 10 pt after each paragraph: looks/no-pprdefault.
- w:beforeLines and w:afterLines without w:before and w:after are ignored: rc-para/pa-lines.
- Automatic text colour: white on a dark run shading in Word; on paragraph and cell shading it turns white only on a
  darker fill than in ours: looks/run-shading, looks/paragraph-shading, tblshd/ts-cellsp, rc-table/tb-corners-all.
- Word fills the space between two shaded paragraphs: looks/paragraph-shading.
- Some words are divided at another point than by Word's own patterns: wc-hyphen/hw-en-03, wc-hyphword/hw-de-0,
  wc-hyphpara/hp-pt-lim2 (89 documents, up to 1 page apart).
- A page of 11.5 pt lines (Times New Roman) holds one line more: wc-hyphpara/hp-pp-serif, hp-de-serif (7).
- A table going on to the next page has no bottom border under its last row (floating tables, tables with a header row
  or a nested table): ftrowbdr/frb-1770, tblhdr2/hdr-float, tblstyletr/tst-header-cant (28).
- A table cut inside vertically merged cells leaves the merged column open at the cut, on both pages:
  vmsplit/vms-center, vmshd/vmsh-cont, ftvmsplit/ftvm-page-fit, wc-rowkeep/kn-vmcont-kn (15).
- The height of a row with a nested table cut by the page, and the nested table's border at the cut:
  nestsplit/ns-orphan, ns-space.
- Without a table style the cells have no side margins in Word, 5.4 pt in ours: looks/table, lab/D-d1-after-table, and the
  lines of lab/tblind break elsewhere for it.
- A cell border of w:val none removes the border of the neighbour: rc-table/tb-noneborders; the border between rows of
  different extent: rc-table/tb-wafter.
- A VML shape without mso-wrap-distance-left and -right keeps the text 9 pt away in Word, 0 in ours: rc-vml/vm-rect,
  vm-gradient, vm-path (6).
- Word keeps the text away by the effectExtent of the shadow: rc-draw/dw-shadow.
- A PAGE field after a page break in its paragraph gives the page the paragraph starts on: rc-fields/fl-simple.
- w:wordWrap 0 also breaks where the word would fit less than whole: rc-para/pa-off-wordWrap.
- w:textAlignment is not applied: rc-para/pa-textalign-bottom (3).
- A table in a linked text box is 9 pt narrower: txbxlink/lk-table2.
- In a cell, a line beside a tight or through picture breaks one word earlier: wc-cellclamp/lic-tight-l (8).
- The vertical line of a bar tab stop is not drawn: wc-l-tabs/tabs-bar-c14.
- A form drop-down without a result has no gap (Word: about 30 pt): hidetext/ff-dropdown; an empty form text field is
  15 pt too wide: objects/form-fields; the box of a check box is 0.6 to 1.9 pt too small: cbline/cbl-l240-s0.
- The between border of paragraphs comes after the space after the paragraph in Word: rc-para/pa-between.
- Corners of double and thick borders: Word ends the inner line at the inner corner; ours do not (they cross in
  tables): bdrw/bdrw-p-double, bdrw-t-double, tables/tb-styles-c14, vmdouble/vmd-merge-both, looks/paragraph-borders,
  pbdrshadow/pbs-c11.
- A last justified line that only fits with squeezed spaces is drawn up to 7 pt past the margin:
  justify/just-times-new-roman, compat-text/txt-arial-c15, formtext/ft-en5-both.
- A hyphenated line of a justified paragraph ends up to 5 pt before the margin in Word: hyphfit/hf-just8,
  jkind/jk-arial-hyph.
- Squeezed punctuation at the end of an East Asian justified line, 1 to 3.6 pt: fecompress/fh-ko-c15,
  fehangcomp/fhc-c11, hang15/h15-ko-kr-cjk-c15-both (9).
- Order inside w:bdo and w:dir that go against the paragraph: bidi/bdo-rtl-in-ltr, bdo-ltr-in-rtl, dir-ltr-in-rtl;
  more embeddings than Unicode allows: bidi/ctl-depth-overflow.
- 'Segoe UI Baltic', 'Segoe UI CE' and 'CalibriLight' are Segoe UI and Calibri Light in Word, no known font in ours:
  wc-fonts_sys/c2x-segoe_ui_baltic, c2y-segoe_ui_ce, c5x-calibrilight.
- The font Word takes for a character the text's font does not have: fallback/set-cambria, han-unset-calibri (9).
- The text beside a frame with a border starts 3.3 pt further right in Word: frames/fr-body-border.
- Autofit columns: 1.2 to 1.7 pt in tables squeezed into the page (tblsqueeze/to-pct-letters), 2 pt with cell spacing
  (cellsp2/cs2f-200-3col), 3 pt with 6 pt borders, whose side borders are also cut between two rows
  (tblbdmin/tbm-pct-m0), 0.4 pt fitted to pictures (cellpic/cp-hdr-full).
- A horizontal line (o:hr) is 1.3 to 1.7 pt too far right: hrfont/hrf-body-0 (7).
- The strikeout stands on yStrikeoutPosition in ours and hangs from it in Word, 0.7 pt: rc-toggles/tg-dstrike,
  looks/text.
- The strike and underline of a tracked change are 0.6 pt thick and 0.5 pt lower in Word: revisions/mk-text.
- A border around characters changes the height of the line (1.1 pt) and moves its text: rc-toggles/tv-bdr.
- The highlight colours darkBlue, darkCyan, darkGreen, darkRed, darkGray and lightGray have other values in Word's
  PDF: looks/highlight; w:themeTint A5 of black: answers/tint.
- A table border without side borders starts 0.7 pt further left in Word: rowpitch/rp-min-bd8,
  docgrid/grid-calibri-after, colbreak/cb-tbl-sp-text (27).
- The side borders of a floating table are 0.3 to 0.4 pt too far right: ftanchor/fa-text-break,
  cellftbl/cft-text-margin-left-0, hftable/hft-hdr-mid (20).
- Small ones: a REF of several paragraphs (w7c-refbm/rb-multi), the bold formula error message in an English document
  (wc-formula25/b25-en-US), the colour of a cut ligature (ligwidth/lw-calibri), a line with en spaces in Calibri
  (enspace/es-calibri), the character grid (wc-l-cgrid/cgrid-lc-4096, wc-l-charsind/charsind-grid), a word or a leader
  dot that fits by hundredths of a point (jsweep/js-arial-11, wc-l-jdist/m-jdist-carlito, tdsweep/tds-arb11), metafile
  text (wmftext/wt-vml), the paragraph after a VML group (rc-vml/vm-group), one subscript size of Courier New
  (supraise/sr-courier-new), an empty paragraph with a text shadow (shadowh/shh-empty-18), the outline of a styled
  text box (tbinset/ti-style-noln).
- A text box without wrapping that fits its text (wrap none, spAutoFit) and is aligned to the left of the page: Word puts its
  right side on the left margin: lab/hdr-ind, lab/hdr-noind. In a document without styles Word's text is 12 pt, 10 in ours.
- The en spaces of a MERGEFIELD result make the line higher in Word: lab/A-a9-mergefield-5en.
- Without w:pPrDefault a paragraph has 1.15 lines and 10 pt after it in Word: lab/Arial-left (5), looks/no-pprdefault.
- A subscript of Cambria after letters of 100 pt and more is 65 % of the text, 60 % in Word:
  wc-l-supbig/supbig-cambria.
- A double diagonal border of a cell is drawn as one line: rc-table/tb-diagonal.

## PowerPoint (`slides/`)

- samples/pb-graficos, samples/pb-graficos-partes: the chart text 'Vendas' is bold, black and 18 pt in ours;
  PowerPoint has it regular, 595959 and 18.6 pt.
- samples/pb-graficos, pb-midia, ppt/pb-graficos-partes, samples/stress-table-chart: axis labels and bars of a chart
  are about 0.5 to 1.2 pt higher than PowerPoint's, and the legend keys are 5 to 12 pt too far left.
- samples/stress-table-chart: the chart on page 4 shows axis values where PowerPoint shows dates (05/01/2002,
  06/01/2002).
- samples/showcase_animado (and its .ppt twin): page 2 has other picture tones and shapes, chart axis labels differ
  ('100' and '60' for '10' and '30'), series markers have another colour, and lines are 1 pt for 0.75.
- Colour modifiers: a:green, a:greenMod, a:blueMod, a:blue, a:redMod and similar look ignored. greenMod and redMod do
  not occur in uo-drawingml. b1a/0086 (background 0078d7 for 00786a), b1a/0180 (4eccd5 for 4ecced), b1a/0156,
  b1a/0175.
- Backgrounds: b1a/0055 (1c2541 for ffffff) and b1a/0067 (e7e6e6 for ffffff) take another colour; b1a/0100 and
  b1a/0139 are a plain colour where PowerPoint has a gradient; the gradient colours differ in b3a/0030, b3a/0070,
  b3a/0090, b5b/0009 and b6a/0008.
- samples/stress-media: a cropped or tinted picture is about 3.4 pt smaller on each side and of another tone, and its
  outline is 2 pt further in.
- samples/pb-365: the pictures on page 2 cover a smaller box (300 x 300 pt for 439 x 439), and a filled box and an
  outline differ by up to 1.3 pt.
- samples/stress-shapes, ppt/lo-stress-shapes, samples/stress-advanced: paths of another form in the same box (blocks
  with full ink for 78 %, inner boxes 4 pt smaller) and another gradient fill. The chart in samples/stress-shapes also
  has two axis labels ('15', '45') that PowerPoint does not draw.
- samples/stress-text: 'Subscript' line: the 'e' is joined in ours and a separate line in PowerPoint; expanded letter
  spacing is 5.8 pt too long; one size is 13.5 for 14.29; underline 0.3 to 0.7 pt lower and strikethrough about 1.2 pt
  lower. 0.75 pt outlines are 1 pt thick, also in gaps-smoke and stress-advanced.
- samples/gaps-smoke: 'TituloHerdado' (inherited title) is 15 pt lower than PowerPoint's.
- samples/pb-texto-2 and its .ppt twin: the vertical text on page 6 is off by 3.5 pt on both axes; the .ppt also lacks
  8 lines of page 5, such as 'Um'.
- ppt/lo-footer-test, lo-reference, lo-wordart-test: the subtitle placeholder prompt PowerPoint prints ('Clique para
  editar o estilo do subtitulo Mestre') is missing.
- samples/reference and stress-text: bullet items after the first are 0.5 to 1.6 pt higher than PowerPoint's.
- samples/stress-advanced: 'est' stays on the line that PowerPoint breaks before it.
- samples/pb-midia: a picture on page 1 is slightly off in tone (about 2.6 of 255).
- rtl/columns, rtl/columns2: the right-to-left columns are filled in the wrong order (307 pt away) and start one line
  lower.
- rtl/onerun, runlang, rundir: '!' and brackets between Hebrew and Latin are on the wrong side or mirrored differently
  ('!abc' for 'abc!').
- rtl/mixed: a number next to Latin text in a Hebrew line is ordered the other way ('123 abc' for 'abc 123'), and a
  bold run starts 6.2 pt to the left.
- rtl/bullets: the bracket of '1)' is mirrored and on another side in one line; '.a' starts 1 pt to the left.
- bidi/ctl-lri: the room of the isolate controls is in another place (24 pt).
- bidi/wrap-heb-rtl: PowerPoint keeps the room of the trailing space when a right-to-left line ends in Latin text, so
  that text starts 5.4 pt further left than ours.
- fallback/set-cambria, set-georgia, set-times-new-roman and unset-cambria, unset-georgia, unset-times-new-roman: Han
  text without an East Asian language falls to MS Mincho in ours and to Yu Gothic in PowerPoint (28 to 84 characters).
- fallback/unset-aptos, unset-arial, unset-calibri: Hangul in a ja-JP run is drawn in Yu Gothic for Malgun Gothic (3
  characters).
- links/pp-jumps, links/pp-clicks, samples/stress-media: click areas of links differ by up to 4 to 12 pt on one side.
- b5b/0009: 'Hello', 'ABCxyz' and 'Thequickbrownfox' are regular in ours and bold in PowerPoint.
- b1a/0193: '•aute' is italic in ours and regular in PowerPoint; b1a/0151 has a bold line PowerPoint has regular.
  Bullets in several b1a and b3a decks take the weight or slant of the text.
- b1a/0010: the text highlight (a:highlight) is not drawn.
- c1d/0041: ours draws a chart ('34%' and other labels) that PowerPoint does not draw.
- b1a, b3a, b5b, b6a, c1d (all 86 synthetic stress decks): text that overflows or autofits is placed, sized or broken
  elsewhere. Mixed-script lines in b3a are the farthest: 3,674 PowerPoint lines without an equal one in the last whole
  count.
- samples/pb-trajetorias (and its .ppt twin), b1a/0028: arrows and U+2714 are text glyphs in ours and emoji pictures
  in PowerPoint.
- b3a/0095, b1a/0151, ppt/lo-wordart-test: WordArt on a circle or a wave has another letter size and breaks its lines
  elsewhere.
- samples/stress-text page 4: roman list numbers ('i)') are arabic ('6.') in ours.
- ppt/pb-texto-2 page 5, ppt/showcase_animado page 3: a text box is drawn as one picture, without its lines.
- c1d/0016, 0031, 0033, 0043: chart dates such as 'jan/20' are written in another form.

## PowerPoint: a presentation that plays (`playback/`)

The times are frames of the export (33 ms). `painter:` is what the canvas painter does (`uo-wasm/js/slides-transition.ts`,
`slides-reveal.ts`), measured by `core/tests/playback/painter.test.mjs`; the rest is the engine.

- decks/pb-texto (slides 5 and 6), pb-texto-2 (slide 4): `p:subTnLst` is not read, so a text is neither dimmed nor hidden after
  its animation, nor hidden on the next click.
- decks/pb-trajetorias, pb-trajetorias-2, pb-tempo (slide 7): with a smooth start and end (accel and decel 50 %) PowerPoint goes
  t - sin(2 pi t) / (2 pi) of the way at the time t; ours goes two parabolas, up to 6 % of the way off.
- decks/pb-tempo (slide 7): a path with a bounce at its end does not bounce.
- decks/pb-tempo-2 (slide 2): an effect repeated until the next click counts one of its times (0.5 s here) when the free time
  is shared between the clicks; ours counts none, so the click comes 0.25 s early.
- painter: a mask of an EXIT is the inverse of the entrance at the same time (what `box(in)` has not uncovered yet stays): ours
  runs the entrance backwards, so the other half of the shape stays. pb-saida: box, circle, diamond and wheel, wipe, split and wedge.
- painter: PowerPoint's wedge has soft edges too; ours only the wipe.
- probes/calib-iter, bg-probe, media-probe: a first slide with a plain cut lasts one frame less in the film than in ours.
- decks/pb-enfase, pb-midia, showcase_animado: one frame less in all: a slide with repeated or turned effects of emphasis ends
  one frame later in PowerPoint (slides 3 and 4 of pb-enfase).
- decks/pb-enfase (slide 3, shape 6): a complementary colour goes through the hues at another pace and from another side.
- decks/pb-entrada, pb-saida-2: the course of Zipper, Compress, Curve up, Boomerang, Center revolve and Rise up differs (up to
  60 pt), and Curve down, Float and Pinwheel on the way out; slide 5 of pb-entrada: the first effect is seen 0.5 s late.
- decks/pb-texto-2 (slide 7): PowerPoint shows all the text from the start; ours brings it in by paragraphs.
- decks/pb-midia-2: at its end a film is 2 to 4 frames behind ours in the export; ppt/pb-midia-2 (slide 7): PowerPoint does not
  play the linked film of a `.ppt`.
- decks/showcase_animado: effects of a hand-made main sequence begin up to 12 frames apart from PowerPoint's.
- painter: the 3D transitions (cube, box, rotate, orbit, doors, gallery, vortex, honeycomb, shred …) are 2D approximations, 15 to 70 levels of
  255 away; also checkerboard and blinds (perspective), comb, reveal through black, and random ones.
- painter: Cut through black holds the old slide for one frame more than ours.

## Excel: printing, values and editing (`sheet/`)

- sheet/print/gridlines (and nearly every document that prints gridlines): Excel draws the outer frame of the
  gridlines 8 dots wide (1 pt), the engine 1 dot.
- sheet/print/headings, grid-head, dr-center-head: Excel draws the lines of the printed headings 8 dots wide, the
  engine 1 dot.
- sheet/print/dr-draft, bw-draft: in draft Excel prints no gridlines; the engine does.
- sheet/print/bw-draft: in black and white Excel prints the text in black and no fill; the engine keeps the colours.
- sheet/print/s-showcase: the print has no table style and no data bars; underlines and double borders have other
  widths, and booleans, errors and dates sit at other places.
- sheet/print/dr-chart-one (also dr-chart-col, -bar, -stacked, -line, -area and dr-chartsheet): axes, labels and plot
  area are up to about 5 pt from Excel's.
- sheet/print/dr-chart-one, dr-chart-line: chart lines are printed 1 pt wide where Excel has 0.5 pt (axes, gridlines)
  and 0.75 pt (frame); the axis line is painted twice.
- sheet/print/dr-chartsheet-p: Excel cuts a chart wider than the page at the margin and lays it out in what is left;
  texts are up to 89 pt apart.
- sheet/print/dr-chart-pie: the labels of the slices are up to 31 pt away (across plus down).
- sheet/print/dr-chart-scatter: the horizontal axis has another width, and the markers move with it.
- sheet/print/dr-shapes: a 0.75 pt outline is printed 1 pt wide, and the dash pattern is 2.25 pt off: Excel's 'dash'
  is 4:3 line widths, the engine's 5:3 (dash_pattern in uo-dml-render).
- sheet/print/dr-shapes: Excel rasterizes the shadow of a shape and of its text as pictures; the engine has no such
  pictures.
- sheet/print/dr-rich, s-gaps-smoke: rich text in a cell is painted as one run; in dr-rich its row also has another
  height.
- sheet/print/s-gaps-smoke: a gradient fill of a cell is printed in one colour.
- sheet/print/merge-break, cal-calibri, fonts-cal: Excel prints no gridlines inside a merged cell, where a text
  overflows its column, or under a filled cell; the engine does.
- sheet/print/nf-calibri-20: Excel cuts the last column of a page at the right margin; the engine prints it whole.
- sheet/print/dr-widths, numbers-hash: General numbers in narrow columns are shortened or replaced by #### at other
  widths.
- sheet/print/dr-hf-text-image: Excel lays the picture of a header inline with its text; the engine puts it at the
  edge of the section.
- sheet/print/dr-group-cxn: Excel fills the outline of a connector and the engine strokes it; the turned shape of the
  group is about 2 pt off.
- sheet/print/dr-formats: the shapes of a metafile have a black outline here and none in Excel.
- sheet/print/dr-crop-rot: Excel embeds only the cropped pixels; the engine embeds the whole picture and clips it.
- sheet/print/dr-pic-offsets: Excel prints a sliver of a picture whose offset is past its cell, and resamples a low
  picture; the engine does neither.
- sheet/print/papers, overflow, hf-codes, hf-styles, s-demo, cal-calibri16: single texts moved by 0.7 pt up to tens of
  points (header text, overflowing text, accounting format, 16 pt Normal font).
- sheet/open/sh1-other-row (and the other sh1 and sh7 documents): a formula without a stored value whose result is 0
  is shown empty; Excel shows 0.
- sheet/find/find-part, find-whole: for a lone ~ Excel finds the cell the search starts from; the engine finds
  nothing.
- sheet/edit/undo-restore: Fill Down writes a 17-digit number with 15 digits.
- sheet/text/right-to-left: lines with an indent or past the left edge of the page start about 20 pt from where Excel
  puts them.
- Not explained, may be Excel: in files/xls/a-cells and sheet/values/a-cells Excel stores #NAME? for TRANSPOSE and an
  array SUM, and the engine calculates them. The circular references of b-book move on at every calculation.

## Formulas (`calc/`)

- Excel rewrites a formula on entry and the engine keeps it as typed: 1E-10 becomes 0.0000000001, literals are cut to
  15 digits, P2!A1 becomes 'P2'!A1, A1:A1048576 becomes A:A, Tbl[[:]] becomes Tbl[:]. Nearly all of the `formula` and
  `local` distances: math/COS, cmp/NUM, stat-dist/F.INV.RT.
- GROUPBY and PIVOTBY with PERCENTOF give #VALUE!: dyn/GROUPBY, dyn/PIVOTBY.
- General in a narrow column loses a digit when the number rounds up to one more integer digit (9.5168879 is 9,51689
  here and 9,516888 in Excel): `text` distances, eng/BESSELI. Probably `general_body` in `uo-numfmt/src/digits.rs`.
- The legacy formula =INDEX(A1:A3*10,2) is shown by Excel 365 with an @: core/II.
- The COUP* functions with settlement on serial 0: fin/COUPDAYBS.
- The 15th digit of some statistical, complex and financial functions (order of the operations): stat-dist, eng/IMCSC,
  fin/PPMT.

## Other formats and saving (`files/`)

- files/xls/biff5-demo (also sheet/values/biff5-demo): the five formulas of a BIFF5 file are read as constant values,
  0 in this file.
- files/xls/xls1-0040, xls1-0058, xls1-0073: IFERROR, COUNTIFS and XLOOKUP keep a `_xludf._xlfn.` prefix, and their
  values then differ.
- files/xls/a-cells: EDATE, YEARFRAC and ISEVEN come out as _xll.DATAM, _xll.FRAÇÃOANO and _xll.ÉPAR, and IFERROR
  keeps the prefix.
- files/xls/d-sheet, xls1-0058: colour scale, data bar, icon set and above-average rules end up on C instead of their
  range (Excel: B1:B30, and the data bars on A).
- files/xls/d-sheet, xls1-0040, xls1-0058: top-10 and contains-text rules become formula rules.
- files/xls/d-sheet: the criterion of the AutoFilter and a split that is not frozen are lost.
- files/xls/d-sheet: hyperlink cells are 0000FF; Excel gives 467886.
- files/xls/e-charts: chart sheets become worksheets with cells, every legend goes to the right, some automatic titles
  are missing, and a hidden secondary axis comes back.
- files/xls/f-shapes: shapes take the Office 2007 theme (fill 4F81BD, 2 pt lines) where Excel uses 156082 and 1.5 pt.
- files/xls/f-shapes: Excel anchors WordArt by one corner and the engine by two; row 3 is 39.75 pt instead of 39.95.
- files/xls/biff5-gaps: fill of A3 is E3E3E3 instead of C0C0C0, default row height 19.5 instead of 20.1, and an extra
  width for columns B to XFD.
- files/xls/c-styles: row 22 is 4.5 pt high instead of 5.1.
- files/ppt/pb-texto-2: the text box in columns on slide 5 (8 paragraphs) becomes a picture.
- files/ppt/pb-texto-2: a box with East Asian vertical text comes out as vert=vert instead of eaVert.
- files/ppt/lo-stress-shapes: PowerPoint reads four shapes as custom geometry; the engine names a trapezoid, a heart,
  a donut and a block arc, and flips the trapezoid.
- files/odt/notes: the text of footnotes and endnotes is put inside the paragraph instead of in notes.
- files/odt/page: the header or footer text with the page number is lost, and the page settings differ.
- files/odt/text-box, links: the text box and the hyperlink are lost.
- files/odt/lists, table, table-merged: indents and numbering of lists, cell widths, vertical alignment and merges
  differ from the .odt.
- files/odt/characters, paragraphs, styles, text: extra highlight and shading, border widths, automatic style names
  instead of the named style, lost keep-with-next and outline level, and spaces at another place.
- files/sweep/word on word/lab/lab-mention: HTML, Markdown and `.odt` lose the text of an inline content control written by a
  plugin of the editor (the `@Ada Lovelace` of a mention).
- files/edits/font-change: setting a size also writes w:szCs; Word writes only w:sz.
- files/revisions/size-font, join-props-untracked, other-del-all: the tracked changes are written differently from
  Word (one paragraph in each document).
- Outside `files/`'s single documents, from its sweeps of the Word corpus: `.docx` to `.odt` loses the text of notes;
  Markdown loses nested tables; HTML drops list items when a list starts at a deeper level than a later item; HTML and
  Markdown lose the text of text boxes.
- files/revisions/join-props-untracked: joining two paragraphs with Backspace keeps the alignment of the second; Word
  keeps the first's.
