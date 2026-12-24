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
- Without a table style the cells have no side margins in Word, 5.4 pt in ours: looks/table.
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
- A subscript of Cambria after letters of 100 pt and more is 65 % of the text, 60 % in Word:
  wc-l-supbig/supbig-cambria.
- A double diagonal border of a cell is drawn as one line: rc-table/tb-diagonal.

## PowerPoint (`slides/`)

- samples/showcase_animado (and its .ppt twin), samples/stress-media, samples/stress-shapes, b1a, b3a, b6a: PowerPoint turns
  shadows, glows, soft edges and 3-D into pictures of its own; ours have other pixels and a box up to 4 pt larger or smaller.
- slides/charts (cat-long, dates, density-v, density-v2), samples/stress-shapes and ppt/lo-stress-shapes ('15', '45'):
  PowerPoint writes turned chart labels as outlines without text, so only ours has the words.
- slides/charts/radar: PowerPoint breaks a category that does not fit beside the chart and makes the radar smaller.
- slides/charts/pie-labels, pie-labels2, pie-labels3: labels at the edge of a slice are up to 3 pt off, and a long one that
  PowerPoint breaks ('Categoria 2; 3,2') is one line here.
- samples/showcase_animado, slides/charts/radar-scale: a chart title in Arial and all under it are 0.45 pt too high (the line
  gap of the font); the values of a radar chart in Arial start 1.6 pt too far right.
- slides/charts/markers: PowerPoint also fills the two strokes of an x, star or plus marker, which leaves no ink.
- b5b/0016, b5b/0036: a pen without a width in a WMF that maps no window is about twice as wide here.
- slides/draw/arrow-sizes: an open arrowhead (`arrow`) of the shortest length has 2 to 4 % more ink.
- slides/draw/color-models: an a:scrgbClr above 100 % is cut before its modifiers; PowerPoint cuts the result.
- c1d/0041: PowerPoint does not draw the chart (it refuses the part); ours does.
- b1a/0061, b1a/0175: the dashes of a compound line on a closed shape start 2 to 6 pt further along.
- samples/pb-365: the circle of an SVG picture is 1.3 pt smaller on each side in PowerPoint, and PowerPoint renders the 3-D
  model anew, with other colours than the picture in the file.
- ppt/lo-stress-shapes: three preset shapes of page 1 and one of page 3 have other inner parts.
- samples/stress-text: 'Subscript' line: the 'e' is joined in ours and a separate line in PowerPoint; expanded letter
  spacing is 5.8 pt too long; one size is 13.5 for 14.29; underline 0.3 to 0.7 pt lower and strikethrough about 1.2 pt
  lower.
- samples/gaps-smoke: 'TituloHerdado' (inherited title) is 15 pt lower than PowerPoint's.
- samples/pb-texto-2 and its .ppt twin: the vertical text on page 6 is off by 3.5 pt on both axes.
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
- b1a, b3a, b5b, b6a, c1d (all 86 synthetic stress decks): text that overflows or autofits is placed, sized or broken
  elsewhere. Mixed-script lines in b3a are the farthest: 3,674 PowerPoint lines without an equal one in the last whole
  count.
- samples/pb-trajetorias (and its .ppt twin), b1a/0028: arrows and U+2714 are text glyphs in ours and emoji pictures
  in PowerPoint.
- b3a/0095, b1a/0151, ppt/lo-wordart-test: WordArt on a circle or a wave has another letter size and breaks its lines
  elsewhere.
- samples/stress-text page 4: roman list numbers ('i)') are arabic ('6.') in ours.

## Excel: printing, values and editing (`sheet/`)

- sheet/print/gridlines (and nearly every document that prints gridlines): Excel draws the outer frame of the
  gridlines 8 dots wide (1 pt), the engine 1 dot.
- sheet/print/headings, grid-head, dr-center-head: Excel draws the lines of the printed headings 8 dots wide, the
  engine 1 dot.
- sheet/print/dr-draft, bw-draft: in draft Excel prints no gridlines; the engine does.
- sheet/print/bw-draft: in black and white Excel prints the text in black and no fill; the engine keeps the colours.
- sheet/print/s-showcase: the print has no table style and no data bars; underlines and double borders have other
  widths, and booleans, errors and dates sit at other places.
- sheet/print/dr-chart-pie, dr-chartsheet, dr-chartsheet-p: labels in the slices of a pie are up to 1.5 pt off, along the edge.
- sheet/print/s-showcase: the charts are in Aptos Narrow, which the open fonts of the suite do not have: other widths and lines.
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
- files/revisions/size-font, join-props-untracked, other-del-all: the tracked changes are written differently from
  Word (one paragraph in each document).
- Outside `files/`'s single documents, from its sweeps of the Word corpus: `.docx` to `.odt` loses the text of notes;
  Markdown loses nested tables; HTML drops list items when a list starts at a deeper level than a later item; HTML and
  Markdown lose the text of text boxes.
- files/revisions/join-props-untracked: joining two paragraphs with Backspace keeps the alignment of the second; Word
  keeps the first's.
