# Changelog

Changes per version of the published UniversalOffice packages (npm
`@universal-office/*` and NuGet `UniversalOffice.*`). How to publish:
`docs/publishing.md`.

## Unreleased

### The ribbon is painted by universal-ui

`toolbar="ribbon"` in `<universal-write>`, `<universal-sheet>` and `<universal-slides>` is now painted by
[universal-ui](https://github.com/erichideyuki/universal-ui). The commands, menus, plugins, `hidden-commands` and formatting policies are
the same. The compact bar, the default, did not change.

- **Toolbars**: Ctrl+F1, the button at the end of the tabs or View › Toolbar turns the ribbon into the toolbars of the old Office, in
  rows below a menu bar or loose over the document. They can be moved and locked, and their places are remembered with
  `storage-key`.
- **Looks**: `ribbon-look`, or View › Toolbar › Ribbon look: Material (default, in the colors and the font of the page), Material dense, WinUI,
  Windows 10/11, 7, XP, 95 and 3.11 styles, macOS and iOS.
- **What can break in a page**: the buttons of the ribbon are not HTML elements any more. CSS for `.uo-*` inside it and `::part(tabs)`
  do not reach it, and in the looks other than Material the colors of the page do not either. `ribbon-engine="dom"` gives the HTML
  ribbon back; it also comes by itself with forced colors, without WebAssembly or when the module does not load.
- **Weight**: `chunks/uui-web.wasm`, 1.4 MB (0.5 MB with gzip), loaded only for a ribbon. A strict Content Security Policy needs
  `'wasm-unsafe-eval'`, as for the engines. The license and the notices are in `licenses/universal-ui/`.
- Tested in Chrome only so far; not in Safari, in Firefox or with a screen reader.

### Bars

- Enter in the font size field, in both bars, gives the keyboard back to the document, as in Word (Write and Slides kept it in the
  field).

### License: MPL-2.0

- Universal Office's own code goes from the MIT License to the **Mozilla Public License 2.0** (`LICENSE`), without the
  "Incompatible With Secondary Licenses" notice: the web components, the converter, the Rust core, the .NET packages and the
  desktop app. The packages can still be used in any product, closed source included; whoever distributes changed files of
  Universal Office keeps those files under the MPL-2.0 and makes their source available.
- What was published up to 0.12.0 (npm, NuGet, desktop app) stays under the MIT License for whoever has it.
- Third-party code and data keep their licenses and notices: the fonts, Hunspell, the dictionaries, the hyph-utf8 patterns, the
  Rust crates and the ports of fflate, V8 and optimized-routines. The compound expressions change in our part only:
  `UniversalOffice.Native` is `MPL-2.0 AND OFL-1.1` and `@universal-office/spellcheck` is `MPL-1.1 AND MIT AND MPL-2.0` (its Worker
  is ours; the MIT is the emscripten runtime's).
- The NuGet packages carry the text of the MPL-2.0 (`licenses/LICENSE`), as the npm packages and the desktop app do.
- Each package and the desktop app say where the source of their minified code and binaries is: this repository, at the tag of
  the version.

## 0.12.0 — 2026-12-28

All npm and NuGet packages ship as 0.12.0: documents laid out, drawn and calculated closer to Office. No public API was removed
or changed, but the results are other: a document can break its pages at other places than in 0.11, in the editors, in the PDF
and in .NET, and some financial and statistical functions give other digits. Hosts that keep page numbers or compare PDFs should
check them.

About 6,200 documents, with the answers of Word, Excel and PowerPoint kept as text, are now compared with Office on every
change (`cargo conformance`, `core/tests/corpus/README.md`). The differences they showed, closed in this version:

- **Write**: line heights, justification, tabs, character formatting, borders, merged cells that go on over pages, nested and
  floating tables, footnotes, and shapes, text boxes and WordArt read from VML and DrawingML as Word lays them out and draws
  them. Without the Office fonts, the open twins (Carlito, Caladea, Liberation) take the line heights and underlines of the fonts
  they stand for; tables beside floating objects, text after a floating table, borders around characters and automatic hyphens
  in justified lines follow Word.
- **Write and Slides, saving**: characters that XML does not allow (U+0001, U+FFFE and the other control characters), pasted or
  typed, no longer make an invalid `.docx` (`UniversalOffice.Docx` refused to open it) or `.pptx`: they are dropped, as in Office.
  In Write U+001E and U+001F become the nonbreaking and the optional hyphen, as in Word; in Slides U+000B, the line break of a
  text copied from PowerPoint, is a line break. A custom inline with a page or column break inside is saved valid too.
- **Write and Slides, pictures**: a WebP becomes PNG when it goes in (in Write also inside pasted HTML, as a shape or page fill, a
  watermark or a picture bullet), as in Office; it was saved as WebP and the PDF left it out. AVIF and HEIC too, where the
  browser reads them. The type of a new picture comes from its bytes, not from the name of the file: a JPEG saved as `.png` is
  declared as JPEG.
- **Sheet**: printed pages as Excel prints them (page scaling, wrapping, borders, overflow, headers, charts); formulas shown and
  saved as Excel writes them (`@`, structured references, chains of ranges); the COUP* functions near the start of the calendar;
  Fill Down and Fill Right leave the cells of an array alone; a row of turned text
  is as tall as Excel makes it, on the screen and printed; turned numbers turn, turned text that wraps has lines, and oblique
  gradients have the angle Excel gives them. Financial and statistical functions (RATE, IRR, XIRR, PRICE, YIELD, ODDF*, ACCRINT,
  VDB, the distributions, CONVERT and others) give the value of Excel to its last digit in most cases, and #NUM! or #VALUE!
  where it does. FORECAST.ETS and its family use the model of Excel: the same forecasts, intervals and statistics for the same
  season, months and years by the calendar; the detected season is the one of Excel in nine of ten noisy series.
- **Sheet, saving**: a workbook whose parts carry a namespace prefix (`<x:worksheet>`, `<x:sheetData>`), as the Open XML SDK writes
  them, is saved after an edit; it opened and took edits, and saving failed. The parts that are edited lose the prefix (the same XML
  for Excel), the others are copied as they are.
- **Slides**: text (line pitch, autofit, columns, tabs, hanging punctuation, stacked and vertical text), colours, gradients,
  compound and dashed lines, table borders, charts (axis steps, labels, markers, pies), and the playback of effects and
  transitions as PowerPoint; `.ppt` pictures of text and groups. Thai breaks between words; the language of a run decides its
  breaks, order and fonts; line joints are round by default; shadows, radar charts and turned chart labels as PowerPoint has them.
- **Conversions**: `.odt` keeps page sizes, headers and the place of comments; HTML has no tracked deletions of nested tables;
  spaces around deleted words as Word has them.
- **Robustness**: hostile `.docx`, `.odt`, `.xlsx`, `.xls` and `.pptx` files that asked for gigabytes or minutes are bounded.

What still differs is listed in `core/docs/conformance-gaps.md`.

## 0.11.1 — 2026-12-23

All npm and NuGet packages ship as 0.11.1: a fix in applying content to a template in .NET, and the Sheet editor's new commands
(sort, filter, borders, data validation, page setup, names, links and protection, among others).

### .NET (Docx): applying content keeps the size of the template's pictures

- `DocxTemplate.ApplyContent` with `FitPictures` (the default) shrinks only the pictures of the applied content that do not
  fit the template's page or column. It also shrank the template's own: a full-page cover anchored to the page came out at
  the width of the text area (71% on A4 with 3 cm margins). `DocxPictures.FitToPage` still fits the whole body.

### Sheet: Protect Sheet and cell protection

- Review tab (new) › Protect, Tools menu and Home › Format: Protect Sheet protects the active sheet with an optional
  password (typed twice) and Excel's "Allow all users of this worksheet to" boxes; Unprotect Sheet asks for the password.
  The password is saved as Excel saves it (SHA-512, salted, 100,000 rounds), never in clear; files protected by Excel,
  also with the older short hash, open with their password.
- While a sheet is protected, its locked cells refuse typing, pasting, filling, clearing and the other changes, with
  Excel's message; formatting, inserting, deleting, sorting, filtering and links follow the boxes. Hidden formulas leave
  the formula bar.
- Format Cells › Protection (new tab) and Home › Format › Lock Cell set a cell's Locked and Hidden.
- New API: `getSheetProtection`, `protectSheet`, `unprotectSheet`, `canEditCell`, `setFormat({ protection })`,
  `getCellFormat().locked/hidden`, the `us-protected` event, `PROTECT_BOXES` and types `SheetProtection`, `ProtectBox`,
  `ProtectRefusal`.

### Sheet: Insert Link and Clear Hyperlinks

- Insert › Links (new ribbon group), the Insert menu, the grid's context menu and Ctrl+K: Insert Hyperlink links the
  selection to a web page or file address, a place in the workbook (a sheet and a cell, or a defined name) or an e-mail
  address with a subject, with Text to display and ScreenTip; over a link it opens as Edit Hyperlink, with Remove Link.
  The cells take the hyperlink look (underline and the theme's hyperlink color). One undo step, saved in the sheet.
- Home › Clear › Clear hyperlinks removes the selection's links and keeps their text and look.
- New API: `getHyperlinkState`, `setHyperlink`, `clearHyperlinks`, types `HyperlinkState`, `HyperlinkRefusal`.

### Sheet: Name Manager and Define Name

- Formulas › Defined Names (new ribbon group) and the Insert menu: the Name Manager (Ctrl+F3) lists the workbook's names
  with what they refer to and their scope, with New, Edit and Delete (several at once); Define Name opens New Name with the
  selection in Refers to. A new name, an edited formula and a deletion are one undo step each; a rename rewrites every
  formula that uses the name, also where a sheet's own name of the same spelling hides the workbook's.
- New API: `getDefinedNames`, `setDefinedName`, `deleteDefinedNames`, types `SheetDefinedName`, `NameRefusal`.

### Sheet: Page Setup

- Page Layout (new ribbon tab), File › Page Setup and Format › Page layout: Margins (Normal, Wide, Narrow, Custom),
  Orientation, Size, Print Area (set from the selection, or clear), Print Titles, and print Gridlines and Headings.
- The Page Setup dialog, as Excel's: Page (orientation, adjust to a percentage or fit to pages wide by tall, paper size,
  first page number), Margins (in cm, or inches in English, and center on page), Header/Footer (left, center and right
  sections of each, with `&P`, `&N`, `&D`, `&T`, `&F` and `&A`) and Sheet (print area, rows and columns to repeat, print
  options, page order). Print and PDF follow what it saves. One undo step; what the dialog does not show is kept.
- New API: `getPageSetup`, `setPageSetup`, types `SheetPageSetup`, `PageSetupRefusal`.

### Sheet: insert and delete rows, columns and cells

- Home › Cells › Insert and Delete, the Insert menu, the grid's context menu and Ctrl+Shift+= / Ctrl+- insert or delete cells
  (shifting right or down, left or up), whole rows or whole columns, as Excel: formulas in every sheet, defined names, formats,
  sizes, hidden lines, merges, conditional formats, data validations, hyperlinks and the autofilter follow; references to
  deleted cells become `#REF!`. One undo step. New API: `insertCells`, `deleteCells`, `selectionLines`, type `LinesRefusal`.
- Refused, with a message and nothing changed, where the editor cannot move something yet: tables, pivot tables and their
  source ranges, comments, drawings and charts in the moving area, charts reading the sheet, multi-cell arrays or merges cut
  by the change, data tables, and column changes across a filter with criteria.

### Sheet: sort, filter and remove duplicates

- Data (new ribbon tab and menu) and Home › Editing › Sort & Filter: Sort A to Z / Z to A by the active column, Custom sort
  (up to three levels, "My data has headers"), Filter (Ctrl+Shift+L) with a menu on each arrow (sort, clear, search, value
  list with Select All and Blanks), Clear, Reapply and Remove Duplicates, as Excel: numbers, then text ignoring case, then
  logicals and errors, blanks last; formulas follow their rows; filtered rows are hidden and the criteria saved in the file.
  One undo step each. New API: `sort`, `sortQuick`, `removeDuplicates`, `currentRegion`, `toggleFilter`, `filterRange`,
  `filterItems`, `setFilter`, `setFilterExcept`, `clearFilters`, `reapplyFilter`, `sortFilterColumn`, `cellText`, event `us-filter-menu`, types
  `SortRefusal`, `SheetRange`, `SheetFilterItems`.
- Refused, with a message and nothing changed: merges, CSE arrays, data tables and spilling formulas in the range, tables or
  pivot tables overlapping it, comments and multi-cell links in it, and Remove Duplicates over hidden rows. Filter criteria other than value lists (dates, custom,
  top 10, colors) are kept as they were.


### Sheet: text orientation

- Home › Alignment › Orientation turns the text: angle counterclockwise or clockwise, vertical text, rotate up or down,
  each a toggle as in Excel, and Format Cells › Alignment takes any angle from -90 to 90 degrees or vertical text.
- The row's height grows to hold turned text, as it does for wrapped text.
- `setAlignment({ rotation })` writes `textRotation`; `getCellFormat().rotation` reads it.
- Fixed: two styles that differed only in their text rotation could be merged into one when a format was applied.

### Sheet: Paste Special and Format Painter

- Home › Paste › Paste Special (Ctrl+Alt+V, also in the Edit and context menus) pastes the last Copy as all, formulas,
  values, formats, validation, all except borders, column widths, or formulas or values with number formats; with add,
  subtract, multiply or divide; with Skip blanks and Transpose; Paste Link writes formulas to the copied cells. A
  selection holding several copies is filled with them. One undo step each.
- Home › Clipboard › Format Painter: one press paints the next selection, two quick presses keep painting until Escape.
- API: `pasteSpecial`, `pasteLink`, `getClipState`, `formatPainter`, `cancelFormatPainter`, `formatPainterMode` and the
  `us-painter` event.

### Sheet: data validation

- Data › Data Tools › Data Validation: the dialog with Settings (any value, whole number, decimal, list, date, time, text
  length or a custom formula, the eight comparisons, Ignore blank, In-cell dropdown), Input Message and Error Alert (Stop,
  Warning, Information), and Clear All. A list cell shows its arrow beside it when selected; click it or press Alt+Down to
  pick an item (typed lists, ranges, other sheets and names). A value typed against the rule opens Excel's alert under the
  editor, and the input message shows beside the selected cell. Validations follow the existing file's rules and the save
  keeps the others in place. One undo step. New API: `getValidationState`, `setValidation`, `clearValidation`,
  `validationList`, `validationPrompt`, types `SheetValidation`, `ValidationState`, `ValidationRefusal`, `ValidationKind`,
  `ValidationOperator`, `ValidationErrorStyle`, `ValidationAlert`.

### Sheet: full borders

- Format Cells has a Border tab (also Home › Font › Borders › More Borders): 13 line styles, any color, the None, Outline and
  Inside presets, a button per edge including the lines inside the selection and both diagonals, and a preview that shows
  mixed edges. The Borders menu adds Excel's other presets (bottom double, thick bottom, top and bottom, top and thick bottom,
  top and double bottom) and Line Color, which the border buttons then draw with. Diagonal borders are now saved. One undo
  step. New API: `setBorderEdges`, `getBorderState`, `BORDER_LINE_STYLES`, `BORDER_EDGE_KEYS`, types `BorderPen`,
  `BorderEdges`, `BorderState`, `BorderLineStyle`, `BorderEdgeKey`.

### Sheet: fill handle

- The fill handle on the selection's corner: drag it down, up, right or left to copy the cells or continue their series, as
  Excel: numbers (one is copied, two or more follow their trend), dates by day or by month, times by hour, month and weekday
  names in English, Portuguese and Spanish (case kept) and text ending in a number (`Item 9` → `Item 10`); formulas are
  copied with their references shifted. Ctrl at release swaps series and copy; a double click fills down beside the data.
  One undo step. New API: `autoFill`, `autoFillDown`, type `FillRefusal`.

### Sheet: rename, delete, move, hide and color sheet tabs

- Double-click a tab to rename it; right-click for Insert, Delete, Rename, Move, Tab Color, Hide and Unhide (also in Home ›
  Cells › Format and the Format menu), as Excel: a rename rewrites formulas in every sheet, defined names, validations,
  conditional formats, links, charts and pivot sources; a delete asks first, turns references to the sheet into `#REF!` and
  removes its drawings, tables and comments. Hidden sheets have no tab and Ctrl+PageUp/PageDown skip them. Not undoable, as in
  Excel. New API: `getSheetStates`, `getTabColors`, `renameSheet`, `deleteSheet`, `moveSheet`, `setSheetHidden`,
  `setTabColor`, types `SheetVisibility`, `SheetTabResult`.
- Refused, with a message and nothing changed: invalid or taken names, hiding or deleting the last visible sheet, deleting a
  sheet a pivot table reads, and any of them when the workbook structure is protected.

## 0.11.0 — 2026-12-14

All npm and NuGet packages ship as 0.11.0 (the products depend on `@universal-office/fonts` 0.11.0 and name
`@universal-office/fonts-cjk` 0.11.0 as an optional peer; the NuGet packages `UniversalOffice.Docx`, `.Xlsx`, `.Pptx` and `.Converter`
on `UniversalOffice.Native` and on each other at exactly [0.11.0]). New packages: `@universal-office/fonts-cjk`
(npm) and the optional `UniversalOffice.Fonts` (NuGet).

0.11 brings every script to the three editors and the .NET packages: right-to-left paragraphs and complex-script shaping
laid out as Word, PowerPoint and Excel do, Office's fallback font per script, and open fonts for every script and for the
symbol fonts where Office's are not installed — measured in Office throughout.

### Packages: the font packages are `@universal-office/fonts` and `@universal-office/fonts-cjk`

- The open fonts ship as `@universal-office/fonts` (was `@universal-office/font-files`, which stays at 0.10.0 and is
  deprecated) and the CJK slices as `@universal-office/fonts-cjk` (new). Hosts that point the `fonts` attribute or
  `FontResolver.configure({ baseUrl })` at `node_modules/@universal-office/font-files` point it at
  `node_modules/@universal-office/fonts`; the CJK slices are looked for in `<fonts>/cjk/` or the sibling `../fonts-cjk/`.
- The internal font resolver package (never published, bundled into the products) is `@universal-office/font-resolver`
  (was `@universal-office/fonts`).

### Slides and Sheet: bullets and text in Wingdings, Symbol and Webdings drawn as PowerPoint

- PowerPoint draws a symbol font's own glyph. The Slides layout (shapes, tables, the Sheet drawings) now keeps the codes in
  that font wherever the host draws them — the font installed, or its open stand-in with the same codes and advances
  (Shearwater 1-3, Skein, Countersign: compiled into the native library, shipped in `@universal-office/fonts`) — and
  shows their Unicode equivalents only where it has neither. Before, they always became Unicode in Segoe UI Symbol, so on a
  server without that font (the clickCompliance Linux image, any `UniversalOffice.Pptx` PDF on Linux) the Wingdings,
  Wingdings 2/3 and Webdings bullets and most text typed in those fonts were missing from the PDF. On Windows the screen now
  draws Wingdings' own ➢ ✓ ❖ as PowerPoint does.
- The text copied from the PDF is PowerPoint's: the Unicode equivalent of the common bullets (▪ ➢ ✓ ❖ ◼ • −) and the
  symbol-area code of the rest.
- One rule for the three apps: `uo_fonts::symbol::stand_in` decides, for Write as before and now for Slides and Sheet; the
  host answers whether it draws a symbol font's codes through the new measurement question `SymbolFace`.

### Write layout: CJK line breaks as Word

- Korean breaks its lines at spaces, never between two Hangul syllables (Word, every font); a Korean run without spaces
  goes to the next line whole. Before, a line could end in the middle of a Korean word.
- A Japanese or Chinese run whose East Asian font is Times New Roman (named on the run, in a style or in the document
  defaults — common in documents made by older Word versions) keeps its ideographs together like one word, as Word does;
  so does every run of a compatibility-mode 11/12 document whose default East Asian font is not an East Asian one. Any
  other font breaks between ideographs as before. Measured in Word 365 on 316 cases.

### Fonts: Segoe UI Symbol's open stand-in has its widths

- Where Segoe UI Symbol is missing (a Linux server, a browser outside Windows), the symbols Word draws with it (☐ ☒ ⮚ ➢ ✓
  ★…) are drawn with Casement Signs (open-metric-fonts, SIL OFL 1.1), which has Segoe UI Symbol's code points, advances
  and line height, instead of Noto Sans Symbols 2 (other widths, which could move a line break; no longer bundled). It ships in
  `@universal-office/fonts` (4.6 MB, fetched only when a document needs it) and in the optional
  `UniversalOffice.Fonts` NuGet package; `npm run fonts:scripts` generates it.

### Write layout: nine rules found on the real-document corpus against Word

The 993 corpus documents exported natively on Windows (Office's fonts installed) now break 988 of 991 like Word's own
PDFs (969 before), with every page count equal and no document worse. Each rule was measured in Word on a synthetic
document (record `uo-docx-layout.md` "Corpus against Word"):

- justified lines compress their spaces with a per-space slack of 0.0125 tw (0.025 compressed lines Word moves down);
- in compatibility modes up to 14 a default tab left of the margin goes strictly past the pen;
- the en spaces of a blank form field (FORMTEXT) give the line its height;
- a text box without wrapping never breaks its text, also with a right indent;
- a negative right indent does not narrow a table column below an inline picture;
- a float in a table cell grows the row only to its wrap polygon;
- a paragraph that starts with a column break keeps its space before in the new column;
- lines moved to the next page by widow/orphan control are broken again in that page's frame;
- WMF text in a stretched frame is stretched with it (Equation 3.0 objects).

### Write: right-to-left paragraphs, mixed lines and complex scripts as Word lays them out

- Measured in Word (45 cases, `write/tools/bidi-lab/layout.mjs`, `core/tests/fixtures/bidi-oracle/layout`): a
  `w:bidi` paragraph is now laid out right to left — `jc` left/start align to the right edge and right/end to the left,
  `w:ind left`/`start` is the right indent and the first-line/hanging indent is on the right, tab stops (custom and
  default) count from the right edge, the list number sits at the right edge (".1"); justified RTL lines widen their
  spaces without compressing them, as Word does. Every line with right-to-left text is drawn in Word's visual order
  (`uo_text::bidi`, Word's rules: runs as isolates, per line), brackets and other mirrored characters at odd levels
  take their mirror's glyph.
- Arabic, Hebrew with points, Persian, the Indic scripts, Thai and the other complex scripts are shaped (harfrust,
  with the features Word applies: joining, lam-alef and Allah ligatures, marks, conjuncts, reordering), across colour
  changes as Word joins them; ZWJ/ZWNJ act as in Word. Glyph ids equal to Word's on Arial, Times New Roman and Leelawadee
  UI; every round-2 line within 1 pt of Word's XPS. Thai breaks between characters, as Word without a dictionary. In the
  PDF, shaped text stays text (one CID per glyph and cluster with its ToUnicode, Word's model): it copies in logical
  order.
- The caret sits at the leading edge of the character at its offset (the right edge of a right-to-left one), a click
  on a right-to-left character's right half goes before it, and a selection over mixed text is one rectangle per visual
  stretch.
- Not yet: kashida justification (`jc` lowKashida/mediumKashida/highKashida is laid out as `both`), `w:dir`/`w:bdo`,
  visual arrow-key movement. Latin-only documents are laid out exactly as before; `uo-write.wasm` grows by the shaper.

### Right-to-left text in Slides and Sheet (Hebrew, Arabic), measured in PowerPoint and Excel

- Slides: a paragraph with `rtl="1"` is laid out as PowerPoint draws it (measured on 60 text boxes): margins, indents, tab
  stops and the bullet from the right edge, numbered bullets as ".1" / "(1", the last justified line at the right, columns
  right to left (`rtlCol`, or a right-to-left first paragraph), and every line in its visual order (the bidi preset measured
  in PowerPoint). The alignment values stay absolute, as in PowerPoint (`algn="l"` is the left). On screen each right-to-left
  piece is drawn with an RTL base direction and Arabic is never stretched by the fit's letter spacing; the Slides PDF shapes
  Arabic, Hebrew and the other complex scripts with harfrust (the glyphs PowerPoint draws, checked on Times New Roman) and
  keeps their text copyable (one ToUnicode entry per cluster). The text box in place edits right to left.
- Sheet: general text aligns by its first strong character (Hebrew right, Latin left) and overflows on that side; the cell's
  reading order (context = its first character) gives the line's direction, drawn by the browser on screen and ordered and
  shaped in the Excel-paginated PDF, where a right-to-left sheet now prints mirrored (column A at the right). The cell editor
  takes the direction of what is typed. Mirroring the grid of a right-to-left sheet on screen is a follow-up.
- The frozen 0.9.2 behaviour stays behind `SlidesRules::ts_no_bidi` (on in `ts_strict`); Latin text does not move.

### Fonts: Office's fallback font per script, measured (Write, Slides)

- Which font Word, PowerPoint and Excel draw a character with when the run's font lacks it was measured per script and
  East Asian language (40 samples, 6 run fonts, the script slots unset/named/theme, with and without a language;
  `write/tools/fallback-lab`, `core/tests/fixtures/fallback-oracle`) and is now one rule of the engine,
  `uo_fonts::catalog::script_fallbacks`, used by the Write layout, Slides and the Slides PDF. Write (with the fonts
  installed) now picks Word's face where it differed: Nirmala UI for the Indic scripts, Arial/Times New Roman for
  Arabic and Hebrew by the run font's class, Sylfaen for Georgian and Armenian, MS Gothic for Han in a sans run without
  an eastAsia font, Batang/PMingLiU for Hangul/Bopomofo in a serif one, Segoe UI Emoji, Cambria Math for 𝐀𝑥𝔸, and the
  Syriac, Thaana, Tibetan, Myanmar, Ethiopic, Cherokee, Mongolian and Yi fonts. Slides: serif Han and Bopomofo fall back
  to Yu Gothic/SimSun when MS Mincho/PMingLiU are not loaded, Arabic/Hebrew under a named `a:cs` by that font's class,
  Thai under a named `a:cs` to Leelawadee UI, Lao and Khmer take the theme's script fonts. The language of a run does not
  change Word's or Excel's choice. With the open fonts only, nothing moves.
- The catalog (`shared/fonts` `SCRIPT_SUBSTITUTES`, `uo_fonts::catalog::script_substitute`) maps each of those Microsoft
  fonts to an open TrueType substitute (MS Mincho → Noto Serif JP, Malgun Gothic → Noto Sans KR, Nirmala UI in Tamil →
  Noto Sans Tamil, …); delivering those fonts is a later step.

### Fonts: Write draws every script with the open fonts when Office's font is absent

- Where Word draws a character with a font the machine or the browser does not have (MS Gothic, Malgun Gothic, SimSun,
  Arial for Arabic, Leelawadee UI, Nirmala UI…: the run's own CJK/Indic font, or Word's measured fallback of the script),
  the Write layout now uses that font's open substitute (`SCRIPT_SUBSTITUTES`: Noto Sans JP, Noto Sans KR, Noto Serif
  SC, Noto Sans Arabic, Noto Sans Thai, Noto Sans Devanagari…) instead of leaving the missing glyph — in the browser
  components (fetched from the fonts folder like Carlito), the desktop app, and the server PDF/NuGet (found in the
  `UniversalOffice.Fonts` folder or the OS). A metric-compatible stand-in of Word's font that has the script keeps its
  place (Arial → Liberation Sans for Hebrew). On a machine with the Office fonts nothing changes. The lines of such text
  take the line height Word gives them with Office's font, measured in Word (`write/tools/fallback-lab/lines.mjs`): a
  character drawn by a fallback font grows the line exactly as a run in that font, so the open substitute lends its
  glyphs and the line is measured with the Microsoft font's ascent and descent (`uo_fonts::catalog::office_metrics`, the
  numbers of 60 fonts): ☐ in a Calibri line is Segoe UI Symbol's 14.8 pt at 11 pt (Noto Sans Symbols 2 alone gave
  18.7 and added pages), ・ MS Mincho's. A symbol of a run whose own font is absent (Aptos, the MS Gothic of a check
  box) is measured as that font.
- Simplified Chinese no longer loses characters in a Japanese-font run: Word draws what MS Mincho/MS Gothic lack with
  Microsoft JhengHei, then Yu Gothic, Malgun Gothic and MingLiU-ExtB (measured, whatever the run's language), and the
  layout now continues down that order to the next font that has the character — with the open fonts, Noto Sans SC for
  the simplified ideographs JhengHei's substitute Noto Sans TC lacks; in the browser, a code point absent from every
  slice of a family moves on to the next family's slices. New substitutes: MingLiU-ExtB, PMingLiU-ExtB,
  MingLiU_HKSCS-ExtB → Noto Serif TC.
- PDF: text copied from Symbol and Wingdings codes drawn with their open stand-ins (Countersign, Shearwater) is Word's
  (− for Symbol `-`, ⚫ for Wingdings `l`), as with the Microsoft fonts.
- In the browser the CJK families come from `@universal-office/fonts-cjk` in slices: only when a document has CJK
  text the fonts lack does the component fetch the slice table (`<fonts>/cjk/cjk-slices.bin`, 137 KB, generated with the
  slices) and then exactly the slices the text uses (`<fonts>/cjk/<file>-400-<id>.ttf`, the 700 file for bold), from
  `<fonts>/cjk/` or, in the npm layout, `<fonts>/../fonts-cjk/`. The table is not compiled into the engine module.
  Write engine binding: `WriteEnv.setCjkSlices(bytes)`; the PDF worker receives it with the other fonts.
- `@universal-office/fonts-cjk`: the slices now keep the whole font's OS/2 code page ranges, so every slice gives
  CJK text the same line height as the whole font (they were pruned: most slices measured shorter lines). Every slice
  file changed (the manifest's sha256 column); the slice ids and ranges did not.
- The font pickers no longer list the open script substitutes (the 34 Noto script families and the CJK ones): they draw
  a script where Office's font is absent, they are not fonts to pick. `@universal-office/font-resolver` exports
  `scriptSubstitute`, `SCRIPT_SUBSTITUTES`, `CJK_SLICED`, `parseSliceFamily`, `sliceFileName` and
  `isScriptSubstituteFamily`; `FontResolver` resolves the slice families `"<Family>#<id>"` and gains `cjkSliceTable()`.

### Fonts: Slides and Sheet draw every script with the open fonts, on screen and in the PDF

- On screen, `<universal-slides>`, `<universal-slides-viewer>` and `<universal-sheet>` now end their font stacks with
  PowerPoint's (Slides, Sheet's drawings) or Excel's (Sheet's cells) measured fallback font of every script, each
  followed by its open substitute (Excel: Thai → Tahoma → Noto Sans Thai, Han → MS Gothic → Noto Sans JP; PowerPoint:
  Thai → Angsana New → Noto Serif Thai…; a Slides run's own `a:ea`/`a:cs` faces first, with theirs), serif or sans by the
  latin face as Office does, so the browser falls back per character as the engine does. The 34 Noto script families
  and the 8 CJK families are declared once per page as `FontFace`s with a `unicode-range` and fetched only when text on
  screen needs them; a CJK family first registers a placeholder, and only when the browser needs it for CJK text is the
  slice table (`<fonts>/cjk/cjk-slices.bin`) fetched and one `FontFace` per slice and weight declared with the slice's
  own ranges — the browser then downloads just the slices of the text it draws. Faces that load make the components
  measure again. One place: `@universal-office/font-resolver` (`FontResolver.scriptFallbacks`, `officeStack`,
  `scriptGeneration`; `ScriptFaces`, `scriptFallbackFamilies`, `withFallbacks`, `decodeCjkSliceTable`; the tables
  `OFFICE_FALLBACKS`, `SCRIPT_FACE_RANGES`, `CJK_RANGES` are generated from `uo_fonts::catalog` and checked by its tests).
- The Slides PDF: a character PowerPoint draws with a fallback font the fonts given lack is drawn with that font's open
  substitute (or the slice of it that has the character); the Sheet PDF (Excel's print layout) gains the script fallback
  it lacked: Excel's measured family of the character's script (`script_fallbacks` for Excel, by the cell font's PANOSE),
  its metric stand-in, else its open substitute, one glyph run per font. In the browser both exports report what they
  asked for and lacked (`deck.wanted()`/`book.wanted()`, uo-wasm `uo_slides_export_wanted`/`uo_sheet_export_wanted`), and
  the components fetch the open substitutes among them from the fonts folder and export again (`PdfScriptFonts`; for a
  CJK family the slice table, `setCjkSlices`, then its slices) — only what the document's text needs. The export modules
  take up to 512 fonts (was 64).
- The deployed shells carry the fonts: the site build (`tools/site/build-dist.mjs`) and the desktop app
  (`resources/fonts`, `fonts/cjk`, with their licence notices) include the generated script fonts and the CJK slices with
  `cjk-slices.bin` (`tools/lib/generated-fonts.mjs` lists them; the build fails without them). The Release workflow's npm
  job hands them to the site and desktop builds (artifact `generated-fonts`); a hand-run Site workflow generates them.

### Fonts: the open fonts of every other script in `@universal-office/fonts`

- `@universal-office/fonts` now also carries the 34 open Noto families the catalog names outside CJK: Noto Sans
  Arabic, Noto Naskh Arabic, Noto Sans/Serif Hebrew, Syriac, Thaana, the ten Indic families (Devanagari to Sinhala), Noto
  Sans/Serif Thai, Lao, Khmer, Myanmar, Noto Serif Tibetan, Georgian, Armenian, Ethiopic, NKo, Tifinagh, Cherokee,
  Canadian Aboriginal, Mongolian, Yi, Noto Sans Math, Noto Sans Symbols 2 and Noto Emoji (monochrome) — 62 static
  TrueType files, regular and bold where the family has a weight axis, 13 MB (the tarball grows from about 4 to 10 MB).
  They are in the catalog's `BUNDLED` table (`<file>-regular.ttf`, `<file>-bold.ttf`, the stem the family name in lower
  case without spaces), so the resolver serves them from the fonts folder like Carlito (the font pickers do not list
  them: see above).
- They are generated, not versioned: `npm run fonts:scripts` (`tools/fonts/scripts`) downloads the google/fonts files at
  the commit of the CJK slices, checks their sha256, instances the variable ones at weight 400 and 700 with fontTools and
  writes them to `tools/fonts/scripts/out/`, deterministically (the committed `script-fonts.json` holds each file's
  sha256). `build-pkg` refuses to build `fonts` without them, and `npm run fonts:sync` copies them to the demos and
  the site.

### Fonts: `@universal-office/fonts-cjk`, the CJK slices as a package

- New data package `@universal-office/fonts-cjk` (SIL OFL 1.1): the 2,324 TrueType slices of Noto Sans and Noto
  Serif JP, SC, TC and KR (`npm run fonts:cjk`), their licences and `cjk-slices.json` — 158 MB, a 93 MB tarball. The host
  serves it as the `cjk/` subfolder of the fonts folder (`<fonts>/cjk/<file>-<weight>-<slice>.ttf`); `npm run fonts:sync`
  puts the slices there for the demos and the site.
- OPTIONAL: `write`, `document-viewer`, `sheet`, `slides-viewer`, `slides` and `converter` name it as an optional peer
  dependency at the exact version, so npm does not install it — a host with Chinese, Japanese or Korean documents runs
  `npm install @universal-office/fonts-cjk@<version>`. Without it, CJK text uses the machine's fonts on the Slides and
  Sheet screens and shows the missing glyph in Write and in the PDF exports. No other suite forces a CJK download
  (LibreOffice, ONLYOFFICE and the .NET libraries all rely on the fonts of the machine); the desktop app and the site ship
  the slices themselves. It is published before the products. The Release workflow generates the script fonts and the CJK
  slices (downloads cached by the pins) and fails when they do not reproduce the committed manifests.

### NuGet: `UniversalOffice.Fonts` (optional)

- New package `UniversalOffice.Fonts` (SIL OFL 1.1, no code, no dependency, a 90 MB package): the 34 Noto script families of
  `fonts` and the WHOLE Noto Sans/Serif JP, SC, TC and KR (static 400 and 700, not sliced), 78 files, 159 MB on
  disk. Its `buildTransitive` targets copy them into the `universal-office-fonts` folder of the app's output and publish
  folders (`UniversalOfficeFontsCopy=false` turns it off), and `DocxPdfConverter` and `SlidesPdfConverter` (so `DocxPdf`,
  `PptxPdf` and `UniversalOffice.Converter`) index that folder when it is there, after the machine's fonts and
  `FontDirectories`. Without the package nothing changes.

### Fonts: open stand-ins for Wingdings, Wingdings 2, Wingdings 3, Webdings and Symbol (no extra package)

- `@universal-office/fonts` now carries five open symbol fonts from
  [open-metric-fonts](https://github.com/open-metric-fonts/open-metric-fonts) (SIL OFL 1.1, regular only, 476 KB in all):
  **Shearwater** (for Wingdings), **Shearwater 2**, **Shearwater 3**, **Skein** (Webdings) and **Countersign** (Symbol).
  Measured against the Microsoft files: every code 0x20–0xFF of the original in the symbol `cmap`, every advance equal,
  the same ascent, descent and line gap, TrueType outlines, fsType 0. The catalog maps the requested family to them
  (as Calibri → Carlito), so a document's Wingdings bullets, check marks and arrows keep their codes and Word's widths
  without the Microsoft fonts — in the browser, the desktop app and the converter. The Unicode stand-in of the previous
  entry stays as the fallback when no symbol substitute is there.
- NuGet: the native library (`UniversalOffice.Native`, and so `.Docx`, `.Xlsx`, `.Pptx`, `.Converter`) has the same five
  fonts compiled in and finds them with no `FontDirectories` and no OS package; the machine's own fonts still win. The
  package licence becomes `MIT AND OFL-1.1`; the font licences and FONTLOGs are in `licenses/rust/texts/symbol-fonts/`.
- The fonts keep their own names (Wingdings and Webdings are Microsoft trademarks). `tools/fonts/symbols/fetch.mjs`
  downloads them at a pinned commit and checks their sha256; `tools/fonts/symbols/measure.py` measures any candidate
  against the Microsoft files of a Windows machine.

### Write layout: symbol fonts without the font (server PDF, open-font viewer)

- A run or a list bullet in Wingdings, Wingdings 2, Wingdings 3 or Webdings, when the machine does not have the font
  (a Linux server, a browser outside Windows), is drawn as the Unicode character its code stands for (U+F0A7 → ▪,
  U+F0D8 → ⮚, U+F0FC → ✓…), as Symbol already was — before, it was the substitute's missing glyph (Carlito's box with a
  "?") or the raw letter. List bullets in Symbol (U+F0B7 → •) now take the same rule; before, only text runs did. The
  document is unchanged (the `.docx` keeps `w:sym`/the PUA codes); the PDF's text is the Unicode character.
- Where Word's fallback fonts (Segoe UI Symbol and the rest, proprietary) are missing, the layout now also tries the open
  `Noto Sans Symbols 2`, `Noto Sans Symbols`, `DejaVu Sans` and `OpenSymbol` when installed; Word's choices are
  unchanged (they come after Word's list). On a Linux server install `fonts-dejavu-core` (the common bullets and
  marks) or `fonts-noto-core` for these symbols.
- The symbol-font tables are one module, `uo_fonts::symbol`, shared by Write, Slides and Sheet (they were in
  `uo-dml-render`); the third-party notice of `dingbat-to-unicode` moves with them (`texts/uo-fonts/`).

### PDF (Write, Slides, Sheet, converter): missing glyphs keep their text

- A character the font lacks (drawn as the font's missing glyph) now copies as itself. Before, all of a font's
  missing characters shared one ToUnicode entry, so copying the PDF repeated the first one for all of them; each now
  gets its own CID mapped to `.notdef` (`/CIDToGIDMap` is a stream only in a font with missing characters).

### Write layout: textboxes in nested groups

- A document with a textbox inside a group that is itself inside a group (common in `.doc` files with grouped
  drawings) failed to lay out ("textbox not derived"); the box's text is now laid out and drawn.

## 0.10.0 — 2026-12-02

All npm and NuGet packages ship as 0.10.0 (the products depend on
`@universal-office/font-files` 0.10.0; the NuGet packages `UniversalOffice.Docx`, `.Xlsx`, `.Pptx` and
`.Converter` on `UniversalOffice.Native` and on each other at exactly [0.10.0]). `UniversalOffice.Core` has
no 0.10 (deprecated on nuget.org).

0.10 replaces the TS engines and the .NET port with one Rust core (`core/`), module
by module; the behaviour changes decided for each module are listed here. The crates
are not published: they reach users only as the engine modules of the npm packages and
the native library of `UniversalOffice.Native`.

### Release: everything goes out together

- One workflow releases a version WHOLE, from one commit of main: Release (`publish-packages.yml`).
  Run by hand, it builds and tests everything once (the engine modules once for every job) and keeps
  it as run artifacts; pushing the tag `v<version>` on that commit publishes that build without
  rebuilding: stages the npm packages (`npm stage publish`, each approved with 2FA), pushes the NuGet
  packages, puts the desktop installers into a draft release, waits for the approvals and the NuGet
  listing, makes the release public and only then deploys the site. A push to main no longer deploys
  the site (`docs/publishing.md`).
- The site's desktop download links (and the npm READMEs') always point at the release going out
  with them (`tools/lib/release-links.mjs`); the root README links to the site's download section.
- Landing page: the three editors' cards only describe (with the formats each opens); under them ONE
  download panel (the app is one install): a button for the visitor's OS, every file per platform
  (Windows, macOS Apple Silicon/Intel, Linux x64/arm64 AppImage/.deb/.rpm/.tar.gz, the stores) and one
  "Try it live" with a menu of the three editors — on a phone, only "Try it live". The hero now also
  speaks to developers: "Embed it in your product", the web components on npm and the NuGet packages
  over the same Rust core.
- Landing order: the hero, "Why Universal Office?", the desktop app ("Three editors, one install"), the developers
  ("Embed the editors in your product"); one card per tested browser, with its logo (alrra/browser-logos, MIT) and each platform with a device icon and
  the version.
- The site counts page views with GoatCounter (`site/assets/analytics.js`: no cookies, no personal data), only on
  universaloffice.org itself.

### Compare (`@universal-office/compare`): on the Rust engine

- The reading and the diff run in the Rust core as `chunks/uo-compare.wasm` (1.3 MB, about 360 KB
  brotli), fetched on the first comparison. `configureCompare(source)` serves it from elsewhere;
  WebAssembly is required. The package's own JS drops from about 160 KB (with the TS reader) to 17 KB
  plus a 6 KB chunk, and it no longer depends on docx-core.
- New: `compareDocx(a, b, opts)` → `Promise<DiffView>` (`{ diff, a, b, limited }`: the `DocDiff` and
  both documents' final views); `diffDocx(a, b, opts)` → `Promise<DocDiff>`; `configureCompare`,
  `loadCompareModule`, `CompareError`, the view types; `<universal-write-diff>.loadView(view, opts)`.
- Changed: `loadPair` is asynchronous. It resolves when the comparison is shown and rejects with a
  `CompareError` (`status` 5, `side` `'a'`/`'b'`) for an unreadable file instead of throwing; a newer
  call wins; it takes `algorithm`/`intraWord`, and its `diff` option is ignored.
- Removed: `diffDocuments`, `diffBlocks`, `intraWordMarks`, `myersDiff`, `histogramDiff`,
  `tokenizeBlock`, `tokenizeBlocks`, `tokensEqual`, `bytesEqual`, `fnv1a`, the types `BlockToken`,
  `DiffOp`, `EqFn`, the re-exports `DocxPackage`, `readFullDocument`, `FullDocument`, and the element's
  `loadDocuments`. Migration: `diffDocuments(readFullDocument(DocxPackage.load(a)), …, opts)` →
  `await diffDocx(a, b, opts)` (the same object, the same JSON); `loadDocuments(docA, docB)` →
  `loadPair(bytesA, bytesB)` or `loadView(await compareDocx(a, b))`.
- Same results as 0.9 (the diff and the rendered comparison are identical over 6,347 document pairs).
  The diff's work is now bounded: a pathological pair gets a valid but not minimal script
  (`limited: true`), where 0.9 could run out of memory or time.
- .NET: `UniversalOffice.Export.DocxCompare` (`Diff`, `DiffJson`, `ViewBuffer`) in
  `UniversalOffice.Docx`.

### Container layer (`uo-opc`: zip, deflate, XML, OPC packages)

- Sheet: an unclosed comment, CDATA section, processing instruction or tag at the
  end of an XML part is an error; the 0.9 parser looped forever on it.
- `&constructor;` and the other names of JavaScript object members stay literal
  text in XML, like any named entity other than the five predefined ones (Sheet and
  Slides replaced them with the JS member, as in `function Object() { [native code] }`).
- An entry whose deflate stream is empty but declares a size is corrupt (0.9 read
  it as that many zero bytes: a 132-byte file could make a reader allocate 256 MiB
  for a part).
- A part parsed as XML may hold at most 20,000,000 elements (about 10 times the
  largest real part, `giant-1m.xlsx`): one hostile 256 MiB part could otherwise
  become several GB of tree. The XML part cap (256 MiB) applies to every part
  parsed as XML, whatever its name. The nesting limit of 1,000 levels, which Write
  had, now applies to Sheet and Slides parts too (decided: no real part is deeper
  than 25 levels; the 0.9 parsers overflowed the JS stack past about 8,000).
- Entries after one named `__proto__` are kept (0.9 dropped those whose names are
  numbers that are not valid indices, such as `-1` or `1.5`).
- Saving copies an untouched entry as is only when its data really is what the zip
  declares (size, CRC-32, range inside the file); otherwise it is written again from
  the bytes read (deflated, or stored if it was stored), and an entry that cannot be
  read fails the save. An entry whose data overlaps another entry's is always read
  and written again. A stored entry that is copied keeps its method (0.9 deflated
  every entry again).
- In the browser (wasm32) a package may hold at most 512 MiB per binary part and
  1 GiB in total (2 GiB and 4 GiB natively), so the limit error comes before an
  allocation failure.
- Saved zips carry a fixed timestamp (2000-01-01 00:00) instead of the time of the
  save, so the same package saves to the same bytes.
- Saved zips use zip64 records when they need them (more than 65,535 entries, or a
  size or offset of 4 GiB), which fflate, the zip writer of 0.9, does not write.
- Relationship targets are resolved by one rule in Write, Sheet and Slides: the OPC
  rule of the .NET `OpcPartName` (relative to the source part, `.` and `..`
  segments resolved, `%xx` unescaped, the `#fragment` dropped) with part names
  compared ignoring ASCII case. 0.9 had one rule per app: Write joined `word/` to
  the target without resolving `..` and looked the name up exactly, so a Word
  document's `../customXml/item1.xml` (the sample `demo.docx`) was not found;
  Sheet and Slides only resolved leading `../`, and Slides looked names up
  exactly. No part that 0.9 found is lost.
- Sheet compares part names ignoring ASCII case only, the OPC rule; 0.9 used the
  full Unicode lowercase, under which `K` (U+212A KELVIN SIGN) named a part `k`.
  No real file is affected.
- Saves deflate at level 4 by default instead of 6: saving a 31.7 MB sheet takes
  160 ms instead of 790 ms, for an archive 0.8% larger (0.13–0.17% over ordinary
  documents). The contents of the parts are the same. An explicit level is the
  zlib level of the Rust compressor (miniz_oxide), 0–9.
- Internal API (`uo-opc`, not published): `Package::xml_part` is the one way to parse
  a part as XML, and `Package::resolve_target` the one way to resolve a relationship
  target (the OPC rule of the .NET `OpcPartName`, ASCII case folding);
  `Limits::bounded` gives the parse options of a package's limits, and the
  `.rels`/`[Content_Types].xml`/raw XML edit helpers take the package's `Limits`;
  `Package::entry` exposes the declared method, sizes and CRC of an entry for host
  validators; `Package::take_part` hands a part's bytes over without a copy (an edit
  of a large part holds it twice instead of three times); XML errors from
  `xml_part` name the part; `ContentTypes::content_type_of_part` and
  `override_of_part` follow the OPC name rule (the Slides exact rule is
  `content_type_of_exact`); `CaseFold::Unicode` is gone (`None` or `Ascii`);
  `zip::DEFAULT_LEVEL` is the default save level; `part_name::safe_relative_path`
  checks a part name before a host extracts it to disk; `xml::parse` takes the text
  by value (`String` or `Arc<str>`, kept by the tree without a copy).

### Write layout (Rust engine): rules measured in Word where 0.9 differed

Found by comparing with the WordCraft engine and measured in Word 365 for Windows
(pt-BR); each rule is in `core/docs/modules/uo-docx-layout.md` ("WordCraft study —
lines / page / tables / fields") with its cases. The 0.9 behaviour stays behind a
`LayoutOptions::ts_*` switch (wasm layout flag bits 18–21), used only by the parity
tests. The .NET port and the 0.9 TS engine keep the 0.9 rules.

- Lines: spaces of the space-like set give no line height; Arial's space after a list
  number; the jc=both compression tolerance; kinsoku per East Asian language with
  hanging punctuation; the character grid (linesAndChars, snapToChars) and the
  `*Chars` indents; doNotExpandShiftReturn; `w:ptab` relative to margin or indent; jc=
  distribute spreads over character gaps; a default tab left of the margin; bar tabs
  do not move the default stops; emphasis marks (`w:em`) are drawn and grow the line;
  superscript/subscript sizes above 24 pt per font.
- Page: no space before a paragraph that opens with a page break (compat 15); odd/even
  section starts with blank pages as Word; gutter, rtlGutter, gutterAtTop, mirror
  margins, book fold and two-on-one printing; inside/outside floats by the page's
  document parity; a float sits on the page and column of its anchor line, and Word's
  re-layout around it; mirrorIndents.
- Tables: a row kept with the next by its first cell's first paragraph; conditional
  table-style borders by region (insideH/insideV); floating-table wrap edges; wrapping
  objects clamped into the cell; a word that does not fit beside a float (mode 15 goes
  below it); a `w:tblStyle` after other `w:tblPr` children discards those before it.
- Fields and fonts: `\*` format switches on PAGE/NUMPAGES/SECTIONPAGES/PAGEREF/SEQ and
  formulas with the number words of pt-BR, en-US and es-ES; STYLEREF per page in
  headers/footers, by the style's UI name; SECTIONPAGES on shared pages; REF `\r`
  relative and `\p` per language; Word's formula grammar and error texts (header/footer
  and table formulas); list words per paragraph-mark language and `w:isLgl`; Symbol
  and Wingdings line metrics when missing and multiple spacing by the tallest run;
  PostScript, camel-case and full font names, charset-suffix names ("Arial CE",
  "Times New Roman Cyr"), a missing symbol-charset font, Thai and East Asian fallbacks.
- Hyphenation equal to Word (decision W14): English, Portuguese and Spanish hyphenate
  with Liang patterns generated from the break points Microsoft Word itself uses,
  measured on 204,497 English, 410,423 Portuguese and 178,120 Spanish words of public
  word lists (every one of them comes out as Word's; words not measured: about 94–98%
  pt, 96–99.5% es, 84–90% en). New pattern sets `pt-word` (78,915 B raw, 38,699 B
  gzip) and `es-word` (33,965 B, 16,450 B gzip) and a regenerated `en-us-word`
  (360,935 B, 175,902 B gzip; it was 593,877 B), fetched instead of `pt`, `es` and
  `en-us`. Word's line-end rules measured with them: in compatibility mode 15 a
  non-justified word is hyphenated from a gap of the column (or cell) width / 25.6
  (was a fixed 421 twips, right only for 10,772-twip columns); modes ≤ 14 never
  hyphenate the part of a compound after its hyphen; a line that continues a hyphenated
  word may start with a one-letter piece, and the rest of a word broken by character is
  hyphenated as a word of its own. Paragraphs equal to Word, generated text in pt-BR,
  en-US and es (864 paragraphs, mostly words not among the measured): 662 → 856 (line
  counts 843 → 863); the wave-7c per-word measurement: pt 877 → 900, en 809 → 900, es
  898 → 900 of 900.
- Hyphenation equal to Word in French, German, Italian, Dutch and Portugal's Portuguese
  (W14b, measured with the Office language accessory packs): new pattern sets `fr-word`
  (18,187 B raw, 9,960 B gzip), `de-word` (187,912 B, 92,290 B), `it-word` (4,534 B,
  2,621 B), `nl-word` (88,757 B, 44,805 B) and `pt-pt-word` (20,432 B, 10,477 B), from
  180,000–300,000 words each (words not measured: 95.6–99.9%), fetched instead of `fr`,
  `de-1996`, `it`, `nl` and (for `pt-PT`) `pt-word`. Word's own rules with them: a
  language tag is hyphenated only when Windows gives it a locale id of its own (a region
  Windows only knows as a custom locale, such as `pt-AO`, `de-BE` or `en-NG`, is not
  hyphenated; `es-CU` and `en-AE` are); German may hyphenate after one letter
  ("e-le-na"); in French and Italian a word after an elision ("l'", "dell'") hyphenates as
  Word does there ("all'a-zio-nan-do"). Paragraphs equal to Word (1,440 generated, mostly
  words not measured): 1,144 → 1,417 (line counts 1,414 → 1,437). Fixed: 1,049 Spanish
  words had been captured with only their last point (a document Word never exported);
  `es-word` is regenerated (18,717 B raw, 10,017 B gzip; it was 33,965 B).

### Sheet (`@universal-office/sheet`): Rust is the only engine

- `<universal-sheet>` has no TypeScript engine any more: the workbook, the calculation, the editing session with its undo,
  the save, the display list of the grid and the exports run in the Rust core as WebAssembly. The `engine` attribute is
  gone (ignored), as are the fallbacks to the TS engine. The package's JavaScript drops from 2.28 MB (752 KB gzip; 1.15 MB
  in `index.js`) to 675 KB (207 KB gzip; 88 KB in `index.js`); `chunks/` carries `uo-sheet-editor.wasm` (fetched with
  the first workbook), `uo-xls.wasm` (only for `.xls`) and `uo-sheet-export.wasm` (the first export). `uo-sheet.wasm` is
  no longer shipped: a workbook opens once, in the editor module (giant-1m: one open instead of two, half the WebAssembly
  memory).
- WebAssembly is required. Without it (or when the module cannot be fetched) `loadXlsx` rejects, the element shows a
  message (`role="alert"`, part `error`, English/Portuguese/Spanish) and fires `us-error` (`detail.code`
  `no-webassembly` or `open`); new `error` property. `UniversalSheetElement.configureEngine({ wasm, xlsWasm, exportWasm })`
  serves the modules from elsewhere (`wasm` is now the editor module; `configureEditor` is a deprecated alias).
- Changed: `loadXlsx(bytes)` and `newWorkbook()` return a promise that resolves when the workbook is open (also the new
  `ready` property and the `us-ready` event) and rejects on an invalid file instead of throwing. Before it the element
  has no sheets: reads answer an empty workbook and the editing methods throw. Migration: `el.loadXlsx(b); el.setCellValue(…)`
  → `await el.loadXlsx(b); el.setCellValue(…)`. `openWorkbook` resolves after the open (false for an invalid file).
- Changed: `formatNumeric(value, code)` answers only from a sheet module on the page: after any element opened a workbook,
  or after `await loadFormatNumeric()` (which now loads the editor module); before that it throws (0.9 had a TypeScript
  formatter).
- Changed: hyperlinks follow the Write viewer's rule. A click fires the cancelable `us-link-click` (`{ ref, address,
  location }`); not cancelled, only `http:`, `https:` and `mailto:` addresses open (with `noopener,noreferrer`) — 0.9
  passed any target to `window.open`; internal locations still select their sheet and cell.
- Changed: the element's exports are `exportAs(kind, xlsx, opts)` (rejects on an error); `exportWithRust` and the TS
  exporters are gone. A failed command is reported (`us-error`, `code: 'command'`) and changes nothing.
- Removed: `getEngine()`, `shouldRecalcOnOpen` (the open recalculates as Excel in automatic mode: SH3), the
  `FontChange`/`AlignChange` re-exports from the TS calc (they are the element's own types now, with `Border`,
  `BorderEdge`, `EditResult`); `fileName` no longer feeds `CELL("filename")`.
- Fixed: the extents grown by `debugGridEdges`/`renderRegionToCanvas` stay after an edit and across sheet switches; the
  header-drag preview also answers `columnWidth()`/`rowHeightPt()` and survives a redraw of the grid; fonts that arrive
  after the open (a web font, a family the host resolves) re-measure the cells and the wrapped rows.
- Same behaviour as the frozen 0.9 TS element on every compared facet (851 editor facets, 10,968 read facets + 24
  declared, 1,350 keyboard moves, 97 exports).

### Slides (`@universal-office/slides-viewer`, `@universal-office/slides`): Rust is the only engine

- `<universal-slides-viewer>` and `<universal-slides>` have no TypeScript engine any more: the deck, the layout and painting,
  animations, the slide show and the playback, the editing session with its undo, the save with fonts and the exports run in
  the Rust core as WebAssembly. The `engine` attribute is gone (ignored), as are the fallbacks to the TS engine. The packages'
  JavaScript: `slides-viewer` from 1.50 MB (493 KB gzip; 887 KB in `index.js`) to 192 KB (64 KB gzip; 73 KB in `index.js`),
  `slides` from 2.20 MB (711 KB gzip) to 694 KB (212 KB gzip). `chunks/` carries `uo-slides.wasm` (viewer),
  `uo-slides-editor.wasm` (editor: the viewer's engine and the editing), `uo-slides-ppt.wasm` (only for `.ppt`) and
  `uo-slides-export.wasm` (the first File › Download).
- WebAssembly is required. Without it (or when the module cannot be fetched) the elements show a message (`role="alert"`,
  part `error`, English/Portuguese/Spanish) and fire `us-engine-error` with `detail.reason` `no-webassembly` or `load`.
- Module readiness: the module loads when the element connects (`src` waits for it). With it ready, `loadPptx`,
  `openPresentation` and `newPresentation` are synchronous (an invalid file throws and the open deck stays); before that,
  or for a `.ppt`, the deck opens when the module arrives — `await el.rustReady()`, or `us-loaded` / `us-engine-error`.
  Migration: code that read the deck right after an early `loadPptx` awaits `rustReady()` first.
- A stop of the module (a WebAssembly trap) no longer loses the presentation: the viewer reopens the file in a fresh instance;
  the editor rebuilds its presentation from the opened bytes and a journal of every change since (package, undo/redo history
  and unsaved state as before the operation that met the stop; a long session checkpoints the journal), then fires the new
  `us-engine-recovered` (`{ replayed, dropped }` in the editor). `us-engine-error` carries `recovering: true` meanwhile.
- Changed: File › Download as PDF writes the Slides PDF with PowerPoint's rules (the engine's slides as drawn on screen,
  hidden slides left out, hyperlinks and slide jumps as links), not 0.9's simpler converter painter; HTML and Markdown are
  the Rust port of 0.9's converter (byte-equal on 4,188 cases).
- Changed (PDF): a latin font that is not available (neither the font nor a metric-compatible substitute: a brand font, or
  Aptos without Office) is drawn in Calibri, as PowerPoint does — the installed Calibri, else its open substitute Carlito
  (0.9's PDF used Liberation Sans). The viewer and the editor on screen already did; now File › Download as PDF, the
  converter's `pptxToPdf` and the .NET `PptxPdf` do too (gate P10).
- Changed: hyperlinks open only `http`, `https` and `mailto` (`noopener,noreferrer`) unless `link-schemes="any"`; shape
  clicks and slide/show jumps are followed. `play()` returns `{ slides: { index, startMs, endMs, animStartMs, transitionMs,
  animEndMs }[], durationMs, tickMs, mediaClock }` (0.9: the TS timeline with the placed effects); the types
  `PlaybackOptions`, `PlaybackTimeline`, `PlaybackSlide`, `SlideShowAction` are now the viewer's own.
- Fixed: `fontsReady()` also waits for the resolution of the families the deck names (0.9 resolved them in the background: a
  capture right after `await fontsReady()` could still use the interim font stack for the first frames).
- Removed: `getEngine()`, the `us-engine` event, `blankDeck`/`BlankDeckOptions` (migration: `el.newPresentation()` then
  `await el.savePptx()`), and the protected TS-model members of the viewer class (`pkg`, `pres`, `slides`, `rereadDeck`,
  `rereadSlide`, `slidePartPath`, `warmImage`, `readyImages`, `registerEmbeddedFonts`, `ensureDeckFonts`). A clip's `source`
  (`copyShape`) is an opaque identity of the presentation, no longer the TS package.
- Same behaviour as the frozen 0.9 TS elements on every compared facet (see uo-bindings.md "Slides Rust-only (as built)").

### Write (`@universal-office/write`, `@universal-office/document-viewer`): Rust is the only engine

- `<universal-write>` and `<universal-document-viewer>` have no TypeScript engine any more: the document model, editing,
  undo, layout, painting, the PDF/HTML/Markdown/ODT/XPS exports and `.doc` opening run in the Rust core as WebAssembly. The
  `engine` attribute is gone (ignored), as are `layout="legacy"` and the element's `engine` getter. The packages' JavaScript
  (all entries and chunks): `write` from 6.04 MB (`index.js` 660 KB) to 2.95 MB (`index.js` 74 KB, `viewer.js` 64 KB);
  `document-viewer` from 3.29 MB (`index.js` 870 KB) to 1.21 MB (`index.js` 70 KB). Neither bundles a module of docx-core,
  docx-layout, charts or drawingml (`build:pkg` now fails if one does). `chunks/` carries `uo-write-editor.wasm` (the editor),
  `uo-write.wasm` (the viewer), `uo-doc.wasm` (only for `.doc`) and `uo-compare.wasm` (File › Compare).
- WebAssembly is required. Without it (or when the module cannot be loaded) the element shows a message where the pages would
  be (`role="alert"`, part `engine-error`, English/Portuguese/Spanish) and fires `uw-engine-error` / `udv-engine-error`
  (`detail: { reason: 'no-webassembly' | 'load', error }`); `initialize()`, `whenReady()` and the viewer's `loadDocx` reject with
  an `EngineStartError` (exported by both packages). The viewer's wasm2js option (`configureEngine({ js })`) stays.
- New (editor): `whenReady()` (resolves when the engine is ready and the first document is open, with `uw-ready`) and `ready`.
  A load asked for before that (`load`, `loadDocx`, `loadOdt`, `newDocument`) is queued and runs when the engine is ready (the
  last one wins, over `src`/`document`); any other method of the document API called before it throws. Migration: call the API
  after `uw-ready` or `await el.whenReady()` (0.9 ran an early call on the TS engine).
- Changed (editor): the formatting policy (`formattingPolicy`/`formatting-policy`) is applied by the engine as in 0.9: the API
  and the keyboard shortcuts refuse what it does not allow, pasted content (HTML, plain text, the editor's own clipboard,
  tables, pictures) is converted to it — fonts, sizes, styles, lists, tables and images it does not allow are dropped or
  mapped — and Increase Indent/Tab stop at its list level limit.
- Changed (editor): dropping image files inserts them at the drop point (the engine's hit test).
- Changed (editor) signatures: `pasteCells(mode)` (the second, TS-clipboard parameter is gone: the engine pastes its own ring);
  `PasteData.rich` is gone (the engine never read it); `editEmbeddedObject(at?: DocPosition | null)` takes the object's position
  (0.9 took a TS run); `revisionSpans()` returns `RevisionEntry` `{ span, story, loc }` (the engine's entries; 0.9 returned TS
  model objects); `UniversalWriteFontAsset.advances` is ignored (the engine measures with the font files). The instance field
  `engineStats` (0.9's TS layout timings) is gone; the static `UniversalWriteElement.engineStats()` stays.
- The public types (`RunProps`, `ParaProps`, `SectionInfo`, `TableState`, `PictureFormat`, `ShapeFormat`, `TextEffects`, …) are
  the packages' own copies (the same shapes as 0.9's docx-core types); `CustomInline`, `DocumentLink` and the inline renderer
  contract (`InlineRenderer`, `InlineDrawContext`, `InlineMeasureContext`) are exported by both packages without docx-core.
- Removed (viewer): the TS path (`collectAnnotations`, `levelResolver`, `webDocument`, `ViewerFonts` were internal); a link
  click's `text` always comes from the engine.
- Changed (viewer): when no `<universal-document-viewer>` of the page holds a document any more (the last one was removed),
  the engine module is released and its WebAssembly memory returned (after a 500-page document: the tab's renderer at 181 MiB
  instead of 367 MiB); the next document instantiates it again from the compiled module (about +30 ms) and pushes the fonts
  again. A page with a `<universal-write>` keeps the module.
- Fixed (viewer): no false `hyphenation patterns not registered` warning when a document is replaced while its fonts load
  (seen in Safari), and no requests for `liberationsans-*-advances.json` (404 on every page).
- Same behaviour as the frozen 0.9 TS elements on every compared facet (the editor harnesses at their recorded counts, the
  viewer harness over the fixtures; see uo-bindings.md "Write Rust-only (as built)").

### Cancellable PDF with progress (gate W5)

Every PDF entry point takes the platform's options (the WHATWG DOM pattern for aborting an activity; the `monitor` of the
built-in AI APIs): `{ signal, monitor }` (type `PdfExportOptions` in `write` and `document-viewer`).

- `signal` (an `AbortSignal`): already aborted, the promise rejects at once with `signal.reason`; aborted later, the work stops
  and the promise rejects with `signal.reason` — an `AbortError` `DOMException` by default, a `TimeoutError` from
  `AbortSignal.timeout(ms)`, `x` from `controller.abort(x)`.
- `monitor(m)`: called synchronously, once, with an `EventTarget` that dispatches `progress` events,
  `ProgressEvent('progress', { lengthComputable: true, loaded: pagesDone, total: pages })` (`loaded` 0 when the page count is
  known, then after each page).
- The Write PDF is written in a **Web Worker** (`chunks/uo-pdf-worker.js`, a module worker loaded by URL: it works under
  `script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'`; it instantiates the page's compiled module, so nothing is fetched
  or compiled again): the page stays responsive, and an abort terminates the worker (a new one per PDF; its memory goes with
  it). Where no worker can start (no `Worker`, a CSP that refuses it, a worker file that does not load, the wasm2js engine,
  Node.js) the PDF is written on the main thread page by page, giving the event loop a turn every few milliseconds; the abort
  is seen between two pages. The bytes are the same either way.
- `<universal-document-viewer>` — **breaking**: `exportPdf(o?)` returns `Promise<Uint8Array>` (it was synchronous);
  `print(o?)` and `downloadPdf(o?)` return promises and take the options. Migration: `await viewer.exportPdf()`.
- `<universal-write>`: `exportPdf(o?)`, `save('pdf', { signal, monitor })`, `print(o?)` (the pages are painted one by one;
  the progress counts them, an abort closes the print window) and the new `downloadPdf(o?)` (`uw-download-pdf`, cancelable,
  `detail: { pdf, filename }`). The editor's PDF of an edited document is now the TS rule (the document saved, laid out and
  painted), as the PDF without edits already was, with the screen's tracked changes (with or without edits): the Display for
  Review mode, the Show Markup filters and the author colours, which follow the session's author order (a saved and reopened
  document reads its authors in another order).
- The bars: File › Download/Export as PDF and Print of both elements show a progress dialog when they take longer than half a
  second, with a Cancel button (English, Portuguese, Spanish; part `progress-dialog`).
- `@universal-office/converter`: `docxToPdf` writes the pages one by one on the calling thread (`signal` stops it between two
  pages; `monitor` counts them); a pass that needs more open fonts no longer paints the pages before laying out again.
  `xlsxToPdf`/`pptxToPdf` (one engine call each) and `<universal-sheet>`'s `exportAs('pdf', …)` take the same options: the abort
  rejects with `signal.reason` at once (the running call cannot be interrupted, its result is dropped) and `monitor` gets one
  event at the end (`loaded` = `total` = pages). An abort now rejects with `signal.reason` instead of the module's status 10.
- Engine: `uo_pdf::PdfRender` (the PDF page by page, the bytes of `render_pdf_to`), the wasm exports `uo_layout_pdf_begin`,
  `uo_pdf_job_step`, `uo_pdf_job_finish`, `uo_pdf_job_free`, `uo_write_document_revision_view` (an editor's revision view for
  a document's layouts; JS `LayoutOptions.revisionView`) and `uo_docx_export_pdf_begin/step/finish/cancel`. .NET: the
  `CancellationToken` of `ToPdf` was already checked before each page (and every 256 items, before each raster effect); unchanged.

### .NET (NuGet): facades over the Rust core

The C#-only port of 0.9 (`dotnet/`, a second implementation of every format) is gone. The NuGet ids now belong to C#
facades over the Rust core's native library (`core/dotnet`, P/Invoke into the C ABI of `uo-ffi`): the same engine as the
browser components, so a server PDF, a Markdown export or a template edit gives what the editors give.

- **Packages.** New `UniversalOffice.Native` holds the native library for win-x64, win-arm64, linux-x64, linux-musl-x64
  (Alpine), linux-arm64, osx-x64 and osx-arm64 (`runtimes/<rid>/native/`, plus the notices of the Rust crates and of the
  hyphenation patterns in `licenses/rust/`) and no managed code; nobody references it directly. `UniversalOffice.Docx`,
  `UniversalOffice.Xlsx` and `UniversalOffice.Pptx` depend on its exact version (and `.Xlsx`/`.Pptx` on the exact
  `UniversalOffice.Docx`, whose managed native layer and exception types they share); `UniversalOffice.Converter` depends on
  the exact three. All five are published, in that order (Native first). The packages are no longer "pure .NET"; 32-bit
  runtimes have no library in 0.10.
- **`UniversalOffice.Core` is discontinued** (deprecated on nuget.org, no 0.10). What a host still uses from it lives in
  `UniversalOffice.Docx` under the same names: `UniversalOffice.Core.OfficeLimitExceededException` (now derived from the new
  `UniversalOffice.UniversalOfficeException`, with `Stage` and `Maximum`), `OfficeLimit`, `OpcPackageLimits`,
  `OpcPartName`. Gone with no replacement: `OpcPackage`, `MiniXml`, `JsNumber`, the units, `SfntFont`, `SystemFontIndex`,
  the hyphenation API, the PDF writer (`PdfDocument`, `PdfFontSource`) and the DrawingML interpreter
  (`UniversalOffice.DrawingML`). Remove the `UniversalOffice.Core` reference; the engine is inside the native library.
- **Docx, kept (source compatible)**: the Editing API (`UniversalOffice.Docx.Editing`: `DocxDocument`, `DocxSanitizer`,
  `DocxTemplate`, `DocxText`, `DocxTableRowTemplate`, `DocxShapes`, `DocxBodyWriter`, `DocxRunFormat`,
  `DocxParagraphFormat`, …), `CustomInlineTag`, `DocxLayoutPipeline.ToPdf(docx, SubstituteFontProvider.Shared, options)`,
  `DocxPdf.ToPdf(byte[])`, `DocBinary.IsWordBinary`/`ConvertDocToDocx`/`ConvertDocToParts` (with `ConvertOptions.DocProps`
  and `DocFormatException`), `FromDocx.DocxToMarkdown`/`DocxToHtml` with `DocxMarkdownOptions`/`DocxHtmlOptions` (`Title`,
  `Images`, `FullDocument`).
- **Docx, changed**: `DocxLayoutPipeline.ToPdf` takes a `DocxPdfConverter` (thread-safe, `IDisposable`; options
  `SystemFonts`, `FontDirectories`, `TrustedInput`) and a `CancellationToken`; `SubstituteFontProvider.Shared` is a
  `DocxPdfConverter`. `LayoutOptions` keeps `Lang`, `Now`, `Hyphenation`, `HyphenationLanguages` and `Revisions.Mode`, adds
  `UtcOffset` and `MaxPages`, and drops `AdvanceEm`, `AdvanceRound`, `JustifyShrink`, `OnWordFit` and the other `Revisions`
  fields. `PdfRenderOptions` keeps `Compress` (`DecodeImage` and `Navigation` are gone: links and the outline always come
  from the document). Errors: damaged input is `InvalidDataException`, a limit `OfficeLimitExceededException`, cancellation
  `OperationCanceledException`, anything else `UniversalOfficeException` (`Code`, `Stage`); messages are in English.
  `DocxDocument` is `IDisposable` (the document lives in native memory; the finalizer releases it too). New:
  `DocxExport.ToMarkdown`/`ToHtml`/`ToPdf`, `DocxMarkdownOptions.TrustedInput`/`DocxHtmlOptions.TrustedInput`,
  `DocxCompare`, `NativeCore` (version, caches). A `.doc` is accepted by the PDF and the Markdown/HTML exports.
- **Docx, removed**: the read model and its readers (`DocxPackage`, `DocumentReader`, `FullDocReader`, `FullDocument`, the
  `Model` types, `ModelOps`, `Serialize`, `StylesReader`, `EmbeddedFonts`, `Drawing`, `PictureXml`, `PageBackground`,
  `Revisions`), the layout tree and its tools (`LayoutEngine`, `DocxLayoutPipeline.Layout`, `LayoutResult`, `LayoutDump`,
  `PdfRenderer`, `PdfNavigation`, `RunBoxes`), the font provider types (`IFontProvider`, `FontFace`, `SystemFontProvider`,
  `DocxPdf.FixedFontProvider`, `DocxPdf.ToPdf(byte[], List<PdfFontSource>)` and `ToPdf(byte[], IFontProvider, …)`: font
  folders are `DocxPdfConverterOptions.FontDirectories`), the export model (`ExportDoc`, `DocxExportModel`,
  `DocxMarkdown.ToMarkdown(ExportDoc, …)`, `DocxHtml.ToHtml(ExportDoc, …)`, `FromDocx.ExportDocFromFullDocument`: call
  `DocxExport` with the bytes), the `Regex` overloads of `DocxText.Replace` and `ParagraphText.Find`, and
  `DocxCustomInlines.Create`.
- **Xlsx**: `XlsxPackage`, `XlsxReader`, `Worksheet` and the XML setters (`XlsxSerialize.SetCell*`, `UpdateWorksheetXml`)
  are replaced by `XlsxWorkbook` (`Open`/`Create`, `Sheets`, `ReadRange`/`ReadSheet`/`GetCell`, `SetCellText` with Excel's
  entry rules, `SetNumberFormat`, `Merge`, `Clear`, `AddSheet`, `Undo`/`Redo`, `Recalculate`, `Save`), with `.xls` input
  and `XlsConverter.ToXlsx`. The exporters moved to `UniversalOffice.Xlsx.XlsxExport` (`ToCsv`, `ToTsv`, `ToOds`,
  `ToXml2003`, `ToHtml`, `ToMarkdown`, `ToPdf`); `SheetExportOptions` → `XlsxExportOptions` (`Locale` → `Culture`, new
  `Trusted`); the CSV delimiter and the HTML `fullDocument` moved into `XlsxCsvOptions`/`XlsxHtmlOptions`;
  `SheetPdfOptions` → `XlsxPdfOptions` (fonts as `XlsxPdfFont`, still required). Gone: column widths, row heights,
  hyperlinks, comments, conditional formats, drawings, tables and validations as objects, `SheetModelOps`, `CellValueOps`,
  `XlsxOds.BuildContentXml` and the 0.9 `Format.FormatValue`.
- **Pptx**: `PptxPdf.ToPdf(bytes, opts)` keeps its shape but needs no fonts (`SlidesPdfOptions.Fonts` is gone: the
  machine's fonts and the metric substitutes, `SlidesPdfConverter`), with a `CancellationToken` overload;
  `PptxMarkdown`/`PptxHtml` → `PptxExport.ToMarkdown`/`ToHtml` (`PptxMarkdownOptions.EmbedImages`,
  `PptxHtmlOptions.EmbedImages`/`FullDocument`). New: `PptxDeck` (`Open`, `SlideCount`, `SlideWidthEmu`/`SlideHeightEmu`,
  `GetSlideNotes`, `Save`, `ToPdf`/`ToMarkdown`/`ToHtml`) and `PptConverter.ToPptx` (`.ppt` → `.pptx`); `.ppt` is accepted
  everywhere. Gone: `PptxPackage`, `PptxReader` and the slide model (`Slide`, `Shape`, `TextBody`, …), `Theme`,
  `TextStyle`, `PresetPath`, `LayoutTextBody` and `PptxManipulate.SetRunText`. A latin font the server lacks (and has no
  metric substitute for) is drawn in Calibri or Carlito, as PowerPoint does (0.9: Liberation Sans).
- **Converter**: `OfficeConverter` (`Default`, `CreateDefault`, `Register`, `CanConvert`, `ConvertAsync`), `Converter`
  (`Convert`, `ToMarkdown`), `ConversionRequest`/`ConversionResult`/`ConversionHandler`, `FormatDetector`/`DocumentFormat`
  and `PdfMarkdown`/`PdfMarkdownOptions` keep their shape. The built-in handlers call the facades: DOCX → PDF is the full
  layout engine and takes `LayoutOptions` (or nothing) instead of a mandatory `List<PdfFontSource>`; PPTX → PDF takes
  `SlidesPdfOptions` and needs no fonts; XLSX → PDF takes `XlsxPdfOptions`; DOCX/XLSX/PPTX → HTML/Markdown take the facades'
  options (`DocxHtmlOptions`, `XlsxHtmlOptions` and `PptxHtmlOptions` default to a whole document, as before). Options of
  another type are an `ArgumentException` (0.9 ignored them). PDF input is still read with PdfPig; SkiaSharp is no longer a
  dependency, and the package's own C# copies of the converter's processors and PDF writer are gone.
- **Output** follows the Rust core, which equals the 0.9 TS engines (the reference), not the 0.9 C# port where the two
  differed: PDF bytes change (deflate by miniz_oxide); the converter's DOCX HTML/Markdown now shows the final view of tracked
  changes (as `UniversalOffice.Docx` did); the Slides PDF draws the gradients, effects and charts the C# approximated; the
  converter's DOCX → PDF is the paginated layout.
- **Migration**: replace `UniversalOffice.Core` + `UniversalOffice.Docx` 0.9 by `UniversalOffice.Docx` 0.10; dispose
  `DocxDocument`, `XlsxWorkbook`, `PptxDeck` and the converters you create; replace a font list by
  `DocxPdfConverterOptions.FontDirectories` (or install `fonts-liberation`, `fonts-crosextra-carlito` and
  `fonts-crosextra-caladea` on Linux); read a workbook through `XlsxWorkbook` instead of the package reader; catch
  `UniversalOfficeException` for engine errors. The NuGet API shape of 0.10: static one-call helpers plus disposable
  document objects, the native library in `UniversalOffice.Native` (gate N1).

### Converter (`@universal-office/converter`): on the Rust core

The converter keeps its API shape (`convert`, `detectFormat`, `OfficeConverter`, `createOfficeConverter`,
`defaultOfficeConverter`, the per-format functions) but DOCX, XLSX and PPTX now go through the exporters of the Rust core,
the same code as the components' File › Download: three WebAssembly modules in the package's `chunks/`
(`uo-docx-export.wasm`, `uo-sheet-export.wasm`, `uo-slides-export.wasm`, 1.3–1.6 MB gzip each), each loaded on first use, a
fresh instance per conversion. The 0.9 readers (`docs-processing`, `sheets-processing`, `slides-processing`, older copies of the
engines) and the converter's own TS exporters and PDF writer are gone. `index.js` is 32 KB (11 KB gzip); PDF input still uses
`pdfjs-dist`. WebAssembly is required (Node.js 20+ and current browsers).

- **API breaks.** `docxToHtml`, `docxToMarkdown`, `docxToPdf`, `xlsxToHtml`, `xlsxToMarkdown`, `xlsxToPdf`, `pptxToHtml`,
  `pptxToMarkdown` and `pptxToPdf` return promises (they were synchronous; `convert` was already async). Removed:
  `docxModelToHtml`, `docxModelToMarkdown` and the `DocxExportModel` type (the 0.9 TS model; convert the bytes). Option types
  keep their names; `DocxPdfOptions.marginPt` is gone (the PDF follows the document's page setup). The `fflate` dependency is
  gone; `@universal-office/font-files` (exact version) is a new one.
- **New.** `configureConverter({ wasm, fonts })`: where the engine modules are (default `new URL('./chunks/…',
  import.meta.url)`) and the open fonts of the PDFs (Node.js default: the installed `@universal-office/font-files`; browsers:
  its URL). PDF fonts are optional: `fonts` (`{ bytes, family?, bold?, italic? }`, family and style read from the file when
  absent) come first, then the open fonts (`openFonts: false` to use only yours). Every Office conversion takes `trusted`
  (the engine's default limits instead of the caps for untrusted uploads) and `signal`. XLSX options: `pagination`, `rules`,
  `now`, `fileName`, `filePath`, `defaultPaper`, `maxPages`; PPTX: `rules`, `compress`; DOCX PDF: `compress`, `now`,
  `tzOffsetMin`, `hyphenation`. Engine errors are `DocxExportError`, `SheetExportError` or `SlidesExportError` with a
  `status` (3 unreadable, 5 invalid argument, 6 no such sheet, 7 a limit, 13 no font for a PDF…).
- **Output: DOCX.** HTML and Markdown are the editor's File › Download (`uo_docx::export`, byte-exact with 0.9's docx-core
  exporters over the 2,753 corpus documents × 5 option sets): the classes are `uw-…` (`.wn-note`, `.wn-comment`,
  `.wn-comments`, `.wn-notes`, `.wn-author`, `.wn-img-placeholder` were the converter's; rename your CSS selectors), and the
  Write reader replaces the 0.9 `docs-processing`: tracked changes in their final view, drawings anchored as U+FFFC, soft
  hyphens kept, list numbers as Word computes them. Against 0.9 as shipped: 6,986 of 13,765 outputs equal, 5,319 differ only
  in the class prefix, 1,460 in the reader. **`docxToPdf` is the full page layout** of the viewer (pages, fonts, tables,
  pictures, headers and footers, links and outline; Word's hyphenation when the document asks for it) instead of 0.9's
  single-column text dump; fonts are optional (the families the layout asks for are loaded from the open fonts).
- **Output: XLSX.** HTML and Markdown are byte-exact with 0.9's converter code over the Sheet engine's reader and number
  formatter (834/834); against 0.9 as shipped 521 of 834 equal: theme tints rounded as Excel does, serials before
  1900-03-01, pattern fills (the older reader); workbooks 0.9 refused ("Referência de célula inválida", cells without a
  reference) now convert; a malformed sheet is read as Excel repairs it (`rules: 'ts-strict'` keeps 0.9's file order).
  **The PDF is paginated as Excel prints** (page setup, print areas and titles, breaks, scaling, headers and footers);
  `pagination: 'converter'` gives 0.9's A4 grid (with `marginPt`), drawn by the core's PDF writer (same pages and content
  streams, other object order and deflate bytes). A `.xls` is still not accepted by the converter (`detectFormat` needs a ZIP).
- **Output: PPTX.** HTML and Markdown are byte-exact with 0.9's converter code over the Slides engine's reader (4,188/4,188);
  against 0.9 as shipped 552 of 4,188 equal (slide-number fields, backgrounds, theme colours with the clrMap and colour
  transforms of the real reader; `rules: 'ts-strict'` for 0.9's `sysClr`). **The PDF is the Slides PDF** with PowerPoint's
  rules (hidden slides left out, links kept, gradients, effects and charts drawn) instead of 0.9's simple painter; a deck
  whose every slide is hidden is refused (status 8).
- **Migration.** `await` the per-format functions; drop `docxModelTo*`; rename `.wn-` CSS selectors to `.uw-`; in a
  browser, serve `@universal-office/font-files` and call `configureConverter({ fonts: '<its URL>' })` before a PDF (and
  `configureConverter({ wasm: '<folder>' })` if your bundler does not copy `new URL(…, import.meta.url)` assets); pass
  `pagination: 'converter'` for 0.9's spreadsheet PDF.

### Damaged text and links to other programs (gate SEC2, round 2)

- **.NET: a document whose XML is not valid UTF-8 is refused by default**, as Word, System.Xml and the Open XML SDK refuse
  it: `InvalidDataException` naming the part. Opt in to open it with U+FFFD for the bytes that could not be read:
  `DocxOpenOptions.ReplaceInvalidUtf8` (new `DocxDocument.Open(byte[], DocxOpenOptions)`; `DocxOpenOptions.Limits` carries the
  caps), `XlsxOpenOptions.ReplaceInvalidUtf8`, `PptxOpenOptions.ReplaceInvalidUtf8` (new `PptxDeck.Open(byte[],
  PptxOpenOptions)`); `ReplacedTextParts` on the opened object names the repaired parts. New `TryOpen` on the three
  (`DocxDocument.TryOpen`, `XlsxWorkbook.TryOpen`, `PptxDeck.TryOpen`): `false` instead of an exception for a file that is not
  readable (damaged, not the format, invalid UTF-8); limits, cancellation and null arguments still throw. Source break:
  `DocxDocument.Open(bytes, null)` is ambiguous now (cast the `null`). C ABI: `UoDocxLimits.reserved` is `flags`
  (`REPLACE_INVALID_UTF8` = 1), `XLSX_REPLACE_INVALID_UTF8` = 2, `DECK_REPLACE_INVALID_UTF8` = 4, and
  `uo_{docx,xlsx,deck}_replaced_text_parts`.
- **Web components: damaged text opens with a notice.** `<universal-write>`, `<universal-document-viewer>`,
  `<universal-sheet>`, `<universal-slides-viewer>` and `<universal-slides>` keep opening such a file (the replacement happens
  before the XML is read and cannot change the structure or make a link) and now say so: `recovered` / `recoveredParts` on the
  element, the event `uw-text-recovered` / `udv-text-recovered` / `us-text-recovered` (`detail: { parts }`) before the
  loaded/ready event, and in the three editors a notice in the notice band ("This file had damaged text, which was recovered…",
  en/pt/es, with Dismiss) unless the host has its own notice there. `shared/ui`: `createRecoveryNotice`, `reportRecovery`.
- **Links to files and other programs** (`file:`, paths, registered protocols): the three editors hand them to a new optional
  host hook `openLink(url)` (`UniversalWriteHost`, `UniversalSheetHost`, `UniversalSlidesHost`); without it they do not open,
  as before. The desktop app now does what Word does: Office's hyperlink security notice ("Universal Office has identified a
  potential security concern… Do you want to continue?", default No; for a program or script the "Opening …" form with the virus
  warning), then the system opens the target; `javascript:`, `vbscript:`, `data:`, `ms-msdt:` and the like are refused.

### Sanitizer: a closed list at the package root (gate SEC2, S2)

- **.NET: `DocxSanitizer.RemoveUnsafeContent`** (on in `DocxSanitizeOptions.Content` and `.Output`) keeps at the package
  root (`_rels/.rels`) only the main document, the core, extended (app) and custom properties, the thumbnail and the
  sensitivity label (`docMetadata/LabelInfo.xml`), in their Transitional and Strict spellings and with internal targets.
  Everything else at the root is removed, and the parts only it reached are dropped at save: ribbon customizations
  (`customUI`, both versions), add-in task panes that open with the document, the digital signature (invalid anyway once the
  bytes change), unknown relationship types and every external relationship. Before, the root went through the same deny
  rules as the parts only (unsafe types, external non-hyperlinks, disallowed link schemes), so unknown types and their parts
  were carried along. No new option. Text, properties, the sensitivity label and the thumbnail are kept, and Word opens the
  result without repair (measured). The web components and the desktop app never read the package root and do not change.

### Cancellable replace (gate SEC2, S7)

- **.NET: `CancellationToken ct = default`** (last optional parameter) on `DocxText.Replace`, `DocxText.ReplaceParameter`,
  `DocxText.ReplaceParameters`, `DocxShapes.ReplaceTextWithImage`, `DocxCustomInlines.ReplaceText` and
  `DocxTableRowTemplate.Append` — the calls whose work grows with the occurrences of a marker, which a template sent by a
  user can make take minutes. The native core checks the token at every occurrence and every 256 items of the work inside
  one (stop measured at 2–21 ms on templates of 20,000 and 80,000 markers in one paragraph), throws `OperationCanceledException` with the token,
  and leaves the document **exactly as it was before the call** (no partial replace, no image part added; a cancelled
  `ReplaceParameters` undoes the parameters it had already replaced; a cancelled `Append` adds no row). Without a token the
  calls work as before; with a token that is never cancelled they cost 0–6 % more on hostile templates and up to ~25 % on
  a plain one (an undo journal of the nodes they change). Source compatible; binary break for callers compiled against the old signatures. C ABI: a
  `UoCancel*` parameter (null = not cancellable) in `uo_docx_text_replace`, `uo_docx_text_replace_parameter`,
  `uo_docx_text_replace_parameters`, `uo_docx_shapes_replace_text_with_image`, `uo_docx_inlines_replace_text` and
  `uo_row_template_append`.
- **Linear replace, same output.** The same six calls rewrite each paragraph once instead of once per occurrence, so a
  paragraph with many markers no longer costs time and memory with the square of their number: 20,000 markers in one
  text went from 10–17 s and 2.7 GB to 5 ms and 29 MB, 80,000 (killed above 36 GB before) take 18 ms, and 20,000
  pictures one per run went from over 10 minutes to 120 ms (release, through the .NET facade). The saved documents are byte for byte the 0.9 ones (2,802 parity
  documents, and random paragraphs against the 0.9 algorithm, its failures included).
- **Edit cap.** Before changing anything, those calls estimate what they would add to each part (elements and XML bytes);
  above the document's caps — `DocxLimits.Package.MaxPartBytes` (256 MiB) or the new `DocxLimits.MaxXmlElements`
  (20,000,000) per part, `MaxTotalBytes` in all — they throw `OfficeLimitExceededException` (`Limit` = `PartBytes`,
  `XmlElements` or `TotalBytes`, the new `Stage = "edit"`) and leave the document as it was. One call never adds to a part
  more than the open path accepts for a whole part; the defaults refuse no ordinary template. **`DocxDocument.Limits` is
  now settable** on an open document (it applies from then on, `Clone` included). C ABI: `uo_docx_set_limits`,
  `UoDocxLimits.max_xml_elements` (was `reserved2`), error stage 4 = edit.

### 0.9.4 on the Rust engine

Everything 0.9.4 added (below) is in 0.10 too, on the Rust engine:

- Write `link-schemes` / `linkSchemes` / `checkLinkAddress`: the element checks the Link dialog and the API
  (`setLink` now returns a boolean, `insertHyperlink` returns `false` for a refused address) with
  `@universal-office/ui`'s `normalizeLinkAddress`; what is pasted (rich copies, HTML, cells, text boxes, Paste Link)
  goes through the engine's port of the same rule (identical on 30,583 cases generated from the TS, the WHATWG host
  check included except the full IDNA mapping of non-ASCII hosts). One difference: a refused pasted link no longer adds
  the built-in Hyperlink style to a document that lacked it (the TS compared with `builtinStyleId`, which defined it).
  The `rIdWnLink<n>` relationships the editor created leave the `.rels` with their links at save.
- Spell checking under a strict CSP (`worker.js`/`hunspell.js`), `SpellChecker.engineState`/`retry()`,
  `spellingState`/`retrySpelling()` and the F7 "unavailable" message.
- Slides: hidden slides out of the viewer (the deck's slide list in the engine; the slide-show range by file position),
  hidden shapes (`cNvPr hidden`, groups and layout/master too) not painted — screen, thumbnails, the PDF export — nor
  clickable, nor in the accessible text, nor selectable in the editor; each text link where it is painted (the painter
  collects the areas as it draws, so a rotated or animated link is hit where it shows; a filled shape, picture, table or
  chart on top hides it), the hand pointer only over a link, `noopener,noreferrer` (also with `link-schemes="any"`). The
  viewer keeps 0.10's shape click actions and slide/show jumps (a filled shape on top answers with its own action). The
  run boxes are the engine's (the run's width, 0.9 × to 0.3 × the font size around the baseline; 0.9.4 took the line's
  height).
- `BarContribution.ribbon.trailing` and Help › About only with the `about` attribute (shell code, unchanged).

## Between 0.9.4 and 0.10.0: the `engine="rust"` preview (never released on its own)

The steps of the 0.9 line that brought the Rust engine in behind an `engine="rust"` switch. 0.10.0 made Rust the only
engine and removed the switch; these notes stay as the history of that transition.

### Document viewer: engine switch (`engine="rust"`)

- New attribute `engine` on `<universal-document-viewer>` (and the viewer entry of
  `@universal-office/write`): `ts` (default, the 0.9 engine, unchanged) or `rust`, the
  Rust core compiled to WebAssembly. With `rust` the document is laid out by the Rust
  engine, painted by the same canvas code from the pages it encodes, and the text
  layer, find, comments, headings, link boxes, print and "Save as PDF" come from it. On
  all 74 committed fixture documents (579 pages) both engines give the same page count and sizes,
  headings, link boxes, text layer, find hits, canvas pixels (byte for byte) and
  uncompressed PDF. Changing the attribute reloads the open document. The editor
  `<universal-write>` has its own switch (next entry).
- The `.wasm` ships as `chunks/uo-write.wasm` and is fetched on first use only: a viewer
  without `engine="rust"` never requests it. `UniversalDocumentViewerElement.configureEngine({
  wasm, js, engine })` points to another source (bytes, URL, `Response`, or the wasm2js
  build); one module per page, so the first load wins.
- A strict `script-src` needs `'wasm-unsafe-eval'` for `engine="rust"` (Chrome/Edge 97,
  Firefox 102, Safari/iOS 16.0; Safari 15 needs `'unsafe-eval'`). Hosts that cannot allow
  it keep `ts` or use the wasm2js build. See the viewer README, "Content Security Policy".
- Not yet in `rust`: plugin inline renderers are not painted and `udv-inline-click` is not
  fired; `getLinks()`, `getCustomInlines()` and `goToBookmark(name)` read the document with
  the TS reader on first use; `udv-link-click` `detail.text` is the text of the link box, not
  of the whole run when the run wraps. Closing or moving the element frees the engine's
  memory; reconnecting reopens the document (the scroll position resets).
- `rust` follows Word where `ts` does not (measured in Word): a PAGEREF field (a table of
  contents' page numbers, a cross-reference to a page) in a section with chapter page
  numbering shows the chapter number and its separator before the page (`1-i`), where `ts`
  shows the page alone (`i`); the editor also writes it so in the TOC entries it builds.

### Editor: engine switch (`engine="rust"`, preview)

- New attribute `engine` on `<universal-write>`: `ts` (default, the 0.9 engine,
  unchanged and fetching nothing) or `rust`, the editing session of the Rust core compiled
  to WebAssembly. With `rust` the document model, the editing commands, undo, the
  incremental layout and the page painting come from the engine; the element keeps the
  input, the bars, scrolling and zoom. The attribute is read at initialization.
- What `rust` takes: every public method (511) and every bar command (462) of the `ts` editor is
  routed to the engine or the element's shell; nothing is grayed out. It is not yet 1:1 with `ts` everywhere (the
  open items are listed below). That covers opening
  `.docx`/`.doc`/`.odt`, saving `.docx` (with or without fonts), `.odt`, PDF, HTML, Markdown and XPS, Print,
  Compare, Mail Merge, Word Count; typing and IME, the keyboard and mouse selection; the Ruler, Gridlines, Bookmark
  marks and the Read, Web, Draft and Outline views; character formatting (the Font dialog, colors, text effects,
  OpenType features, the Format Painter), paragraph formatting (the Paragraph, Tabs and Borders dialogs, hyphenation)
  and styles; lists (libraries, new bullets and numbers, multilevel lists, list styles, numbering values and indents);
  the clipboard (keyboard, buttons, Paste Special and Paste Link, the ring, the Paste Options, the paste-cells
  options); tables (Quick Tables, table styles, Draw Table, an embedded spreadsheet), headers and footers, notes, text
  boxes, pictures and shapes as objects (wrap points, transparent color, the text box gallery), page setup, sections,
  page design (color, watermark, page borders), the cover/watermark/header/footer/TOC galleries, plugin custom inlines,
  the context menu, comments and tracked changes, Find and Replace, fields, table of contents, captions,
  cross-references, bookmarks and links, and spelling with the shared Hunspell. Checked against `ts` over the 74
  committed fixture documents with 12 scripted steps of real input each, plus one harness per family; every remaining
  difference is declared in `core/docs/modules/uo-bindings.md`. Where `ts` and Word differ, the engine follows Word
  (measured; each case is declared there).
- The `.wasm` ships as `chunks/uo-write-editor.wasm` (the session build, about 10.4 MB, 3.5 MB
  gzip) and is fetched only with `engine="rust"`. `UniversalWriteElement.configureEngine({
  wasm, engine })` points to another source and `UniversalWriteElement.engineStats()`
  reports memory and live handles. One engine module per page: the editor's module also
  serves a `<universal-document-viewer engine="rust">` of the package loaded after it; a viewer
  engine loaded first makes `engine="rust"` on the editor fail with an error naming the
  editor module. `build:pkg` refuses to ship a test build (exports `test_`/`selftest_`/
  `memtest_`/`fixture_`, the counting allocator) as either module.
- Compare: see "Compare (`@universal-office/compare`): on the Rust engine" below.
- A strict `script-src` needs `'wasm-unsafe-eval'` (Safari 15: `'unsafe-eval'`); see the
  viewer README, "Content Security Policy".
- Nothing stays disabled in `rust`. A command or method added later without a route is shown grayed out and
  does nothing (it never runs on the TS model). Declared differences a host can see: events fire after the mutation;
  call `load*()` after `uw-ready`; reconnecting reopens the document without undo history; XPS is written from the
  engine's pages (no text, shape or picture effects, pattern fills or EMF/WMF/SVG pictures); `ts` and `rust` editors
  on one page do not share the Office Clipboard. Not yet 1:1 with `ts` (open, none disabled): the Web, Draft and
  Outline views are one sheet per section, not the `ts` continuous canvas; no live text reflow while a wrap point is
  dragged and no drop caret while an inline picture is dragged (the result at the drop is the same); the gray field
  shading outside the body (headers, footers, notes) and the frame of a text box edited inside another box are not
  painted; a gallery preview can show a cross-reference's page from the previous layout right after an edit; whether
  `ts` also keeps the `Table Grid` style after a save between a table insert and its undo has not been compared.

### Slides editor: engine switch (`engine="rust"`, preview)

- New attribute `engine` on `<universal-slides>`: `ts` (default, unchanged, fetching nothing) or `rust`. With `rust` the
  package, every editing method, undo/redo and `savePptx()` (font embedding included) run in the Rust editing session, in
  the same WebAssembly instance as the viewer's Rust engine, which paints the slides, thumbnails, slide show and playback
  from the edited package. The module is `chunks/uo-slides-editor.wasm` (it contains the viewer's engine too);
  `UniversalSlidesElement.configureEngine({ wasm, ppt })` sets the source of both elements (one module per page).
- Same results as `ts`, checked in Chromium step by step on scripted sessions (the package, the UI state, the slide and
  main-canvas pixels, the saved file). A command that fails throws and leaves the presentation exactly as it was (the `ts`
  editor could keep part of a multi-part change in the package without showing it). Not yet in `rust`: the selection, hit
  tests, the bars' state, find and the accessible text read a TS copy of the package that the engine keeps in step.

### Slides viewer: engine switch (`engine="rust"`)

- `<universal-slides-viewer engine="rust">` opens the deck in the Rust engine only (no TS model): the element instantiates
  `chunks/uo-slides.wasm` when it connects and `src` waits for it, so `loadPptx` opens synchronously in Rust. Slides,
  thumbnails, exports, the accessible text, hyperlinks, pictures, media, embedded fonts, `present()` and `play()` all come
  from the engine; pixels, accessible text, link hit-tests and media requests are equal to `ts` (Chromium). Opening costs
  about 40% less memory and 34% less time than the 0.9 hybrid. A `loadPptx` before the module is ready (or a `.ppt`) opens
  with the TS model first, which is dropped when the engine has the deck.
- Behaviour differences with `rust`: shape-level hyperlinks (`hlinkClick` on the shape) and slide/show jumps
  (`ppaction://hlinksldjump`, `hlinkshowjump`) are followed (the TS viewer only opened run addresses); `play()` returns a
  timeline whose `slides` carry the times of each slide (index, start, end, animation start, transition), not the TS placed
  effects; a picture whose embedded EMF+ bitmap is still decoding leaves the slide unpainted for that moment (the TS painted
  the rest of the slide). Metafile, PICT and TIFF pictures are painted by the engine (before, `engine="rust"` left them out).
- The Slides PDF (`uo_pptx::pdf`, .NET `UniversalOffice.Pptx`) writes hyperlinks as link annotations over the drawn text, and
  shape clicks and slide jumps as links (internal jumps go to the page).
- A font that arrives while a deck is open (from the network, or a bold/italic face fetched on first use) no longer leaves
  `engine="rust"` text laid out with the fallback face's widths and drawn with the real one (seen in real Safari 26 and iOS 26).
  Safari applies a face added to `document.fonts` to canvas text only at a later rendering update, with no event. For 1 s after a
  font change the engine now measures at every paint, as the TS engine does, and both engines measure again and repaint two
  frames later and when that window ends. The engine measures on a DOM canvas (before: an `OffscreenCanvas` when available).
  A face that takes effect later than that window is also caught now (seen on iOS 26: a WordArt kept the fallback's ink box,
  since Courier New and Liberation Mono share their advances). Before every paint the engine measures a probe text in each
  font of the layout on the canvas it paints. When the probe's width or ink box changed, the engine measures again.

### Safari 15.0–16.3

- Every product failed to load in Safari before 16.4 (macOS Safari 15.6, iOS 15.5; also in 0.9.2): the chart engine's word
  wrap used a regex lookbehind, which those versions reject when they parse the script, so the whole bundle failed. The split
  is now written without it (same words, proven over 300,000 random strings). The spell checker's address filter (`/usr/bin`,
  `./a/b`) had a lookbehind too, built when its module loads: on those versions spell checking would not start.
- Slides (both engines): path gradients and picture colour effects (duotone, grayscale, brightness/contrast) could come out
  one shade darker in Safari 15, depending on how long the page had been running. Once a loop is optimized, Safari 15's JIT
  truncates a fractional value stored into canvas pixel data instead of rounding it (91.7 became 91). The rasters now round
  in code (round half to even, the rule the store follows everywhere else) and store whole numbers. Other browsers paint
  exactly as before.
- Slides viewer `engine="rust"`: when the browser refuses a canvas to measure text (on iOS 15 that happens once the page's
  canvas memory is used up), the engine now measures on the canvas it paints, as the TS engine does, instead of failing
  the paint. Its measuring canvas is now 1 x 1 px.

## 0.9.4 — 2026-11-12

All npm and NuGet packages ship as 0.9.4 (the products depend on
`@universal-office/font-files` 0.9.4).

### Hyperlink addresses in Write

- New `link-schemes` attribute (and `linkSchemes` property) on `<universal-write>`:
  the schemes allowed in links inserted by the Link dialog (Ctrl+K), by the API
  (`insertHyperlink`, `setLink`) or pasted. Without it nothing changes (links to files
  keep working), except that `www.…` becomes `http://www.…`. With a list, an address
  without a scheme becomes `mailto:` (e-mail) or `http://` (web address; `https://`
  when only it is allowed) and anything else is refused (web addresses also need a
  valid host and a port up to 65535): the dialog shows the reason
  and stays open, the API returns `false` (`setLink` now returns a boolean) and a
  pasted link becomes plain text. `javascript:`, `vbscript:`, `data:` and `blob:` are
  never accepted. `checkLinkAddress(address)` tells the normalized address or why it
  is refused; `normalizeLinkAddress`/`parseLinkSchemes` live in `@universal-office/ui`.
- A hyperlink relationship created by the editor (`rIdWnLink<n>`) leaves the part's
  `.rels` when no link uses it anymore. The package is reused between saves, so a
  removed link (e.g. one with an address the host refuses) used to stay in the file
  for good.

### Spell checking under a strict Content Security Policy

- `@universal-office/spellcheck` now ships `worker.js` (the engine Worker) and
  `hunspell.js` (the emscripten glue) next to `index.js`, which exports their URLs
  (`workerUrl`, `glueUrl`). The Worker and the glue load from those files, so
  `script-src 'self' 'wasm-unsafe-eval'` is enough — no `blob:` or `data:` (before,
  both were blocked and spell checking did nothing). Hosts that serve the package
  folder (`spellcheck-url`) must serve the two new files too.
- An engine that does not start (in the Worker nor on the main thread) stays
  unavailable until `SpellChecker.retry()` or a change in the registry: it used to
  be started again for every paragraph on every repaint (thousands of console
  errors and a stuttering editor). The WASM binary is decoded only after the glue
  loads. New `SpellChecker.engineState`.
- F7 (Spelling) retries an unavailable engine once and says "Spell checking is
  unavailable" instead of "The spelling check is complete". New
  `spellingState` and `retrySpelling()` on `<universal-write>`.

### Slides: hidden slides, hidden shapes and links

- `<universal-slides-viewer>` skips hidden slides (`show="0"`), as PowerPoint's slide
  show does: navigation, counter, thumbnails, screen-reader text, `getSlideCount()`
  and `us-loaded` only count the visible ones (if every slide is hidden, all are
  shown). The slide show range (`sldRg`) still counts by position in the file. The
  editor keeps showing hidden slides.
- Shapes hidden in PowerPoint's Selection Pane (`cNvPr hidden`, also inside hidden
  groups and on the layout/master) are no longer drawn (viewer, editor, thumbnails,
  export), take no clicks and stay out of the accessible text. In the editor they
  can no longer be selected (there is no Selection Pane yet to show them again);
  they are kept in the file.
- Each text hyperlink opens its own address (any click on the shape used to open its
  first link); the pointer is a hand only over a link, a link covered by a filled
  shape does not open, and the new tab opens with `noopener,noreferrer`. New in
  slides-core: `PaintSlideOptions.linkAreas`, `hitLinkArea`, `visibleSlideIndexes`.

### Bars

- `BarContribution.ribbon.trailing`: host items to the right of the ribbon's title
  row (until now only the compact bar took them, so a host's title actions vanished
  when the user switched to the ribbon).
- Help › About only appears with the new `about` attribute on `<universal-write>`,
  `<universal-sheet>` and `<universal-slides>` (the demos and the desktop app set it;
  an embedded editor does not show the library's About box).

### Opening documents on slower machines

- `<universal-write>` lays the document out far fewer times while it opens
  (15 → 5 for the site's sample): background re-layouts (a font arriving from the
  network, hyphenation patterns, fonts the layout asked for) now wait 80 ms after
  the last request (300 ms at most after the first) instead of one full layout per
  arrival, and any direct `refresh()` covers a pending one.
- The fonts embedded in a .docx are measured before the first layout: the text is
  laid out with them from the start (no second layout when they arrive) and the
  browser `FontFace` only triggers a repaint. This also fixes text laid out with the
  fallback metrics and painted with the real font (uneven spacing in a title).
  A font the browser rejects is removed and the layout redone, as before.
- `SfntFont` keeps the GPOS kerning it read per font file (the same bytes were
  parsed again for every registration — 71 reads for 19 fonts).
- Measured with the CPU slowed down 4× (a mid-range machine): time until the
  editor is interactive 11.2 s → 5.6 s, main thread blocked 7.7 s → 2.6 s, 3.7 MB
  downloaded instead of 5.3 MB, JS heap 32 → 21 MB.

## 0.9.3 — 2026-10-31

All npm and NuGet packages ship as 0.9.3 (the products depend on
`@universal-office/font-files` 0.9.3). The desktop app's first public release is
0.9.3 (the 0.9.2 desktop build stayed a draft).

### Phones (compact bar)

- Below 600px the compact bar of `<universal-write>`, `<universal-sheet>` and
  `<universal-slides>` becomes a phone bar, like Google's mobile apps: the
  `leading` item, the title, the `trailing` actions and "⋮" (the menus) on one
  line; trailing pills with an icon show only the icon. The bar root gets the
  class `uo-narrow`; `COMPACT_NARROW_WIDTH` (600) is exported.
- New `BarContext.dock`: in the phone bar the toolbar row moves into that
  element (`<universal-write>` passes its bottom bar, so the formatting tools sit
  at the bottom of the screen, like Google Docs). The row gets `uo-docked`.
- `<universal-write>` on a phone (the host gets the class `uw-narrow`, the status
  bar is hidden): like Google Docs, it opens in **Web Layout** at 100%, the text
  reflowing to the screen width with 16px margins (the continuous views keep
  0.42" margins on wider screens); **Print Layout** is a choice in View, with the
  page zoomed to the screen width. The view and the zoom are kept per side of the
  breakpoint: crossing it (a resize, turning the phone) restores the other side's.
  New `pageWidthZoom()`: the zoom at which the page fills the visible width
  (Word's "Page width"). `setView()` now also syncs the bars.
- Touch selection in `<universal-write>`: a long press selects the word under the
  finger without opening the virtual keyboard, and dragging without lifting the
  finger extends the selection (the page does not scroll meanwhile). A text
  selection made with the finger shows two **selection handles** below its start and
  end, like Google Docs on a phone (a canvas has no native ones): dragging one moves
  that end of the selection. While a handle (or the finger after the long press)
  is dragged near the top or bottom of the visible area, the document scrolls by
  itself, faster the closer to the edge; the drag moves once per frame, repaints
  only the pages between the old and the new end, and syncs the bars on release.
  Above the selection (below it when there is no room
  under the top bar) a floating **action bar** offers Cut, Copy, Paste and Select
  all, as the native one does over DOM text: it hides while a handle is dragged,
  the selection is extended or the page scrolls, comes back when the finger
  lifts, and closes after an action until the next selection. Cut and Paste are
  left out of read-only documents. There is no context menu on touch — browsers
  do not let a page add its items to the native one, and a menu of our own over
  the text got in the way; formatting is in "⋮" and in the toolbar. On Android the native long-press
  `contextmenu` becomes this selection, and the click on release no longer moves
  the caret. Pages have no system callout or loupe on long press.
- Toolbar snackbar (`.uo-toast`): the text color now reads the theme's
  `--u-color-on-inverse-surface` (it used a token that does not exist and fell
  back to near-white, unreadable on the light inverse surface of dark themes).
- Menus on narrow screens: a submenu opens in place of its parent, with a
  "← <parent>" row on top, instead of a cascade that does not fit. On touch
  screens menu items are 44px tall and keyboard shortcuts are not shown.
- Menus, the collapsed groups' popovers and the galleries follow their button when
  the window changes only in height (the virtual keyboard, the browser's own bars on
  phones) or the page scrolls, instead of closing — on phones the bottom toolbar's
  menus opened and closed at once. A width change, or the button leaving the screen,
  still closes them.

### Fixes

- `<universal-write>`, `<universal-sheet>` and `<universal-slides>` contain their
  z-index (`isolation: isolate` on the host): the sticky bars no longer paint over
  a sticky header of the page when the component scrolls under it.
- The editors' menus no longer stay fixed on screen when the page scrolls: they follow
  their button (and a context menu, which has none, closes).
- The keyboard shortcuts of `<universal-write>`, `<universal-sheet>` and
  `<universal-slides>` no longer throw on a `keydown` without `code` (synthetic
  events, some automation drivers).

## 0.9.2 — 2026-10-30

### Versions and packages

- **New:** `@universal-office/converter` (npm) and `UniversalOffice.Converter`
  (NuGet), first publication: DOCX, XLSX, PPTX and PDF to HTML, PDF or Markdown,
  in the browser, in Node.js and in .NET. It is the converter the editors already
  used for their exports (the `@tools-universal/office-converter` submodule, never
  published), now in this repository (`converter/`), with its OOXML processors
  bundled in.
- All packages ship as 0.9.2, including the ones that were at 0.0.1: npm
  `write`, `document-viewer`, `compare`, `sheet`, `slides`, `slides-viewer`,
  `font-files`, `spellcheck`, `dictionary-pt-br`, `dictionary-en-us` and
  `dictionary-es`; NuGet `UniversalOffice.Core`, `.Docx`, `.Xlsx` and `.Pptx`
  (`.Docx` depends on `.Core` 0.9.2). First publication of `sheet`,
  `slides`, `slides-viewer` and `dictionary-es`.
- **Renamed:** the Slides viewer now carries the product name, like the
  `<universal-slides>` editor. The `@universal-office/presentation-viewer` package
  became `@universal-office/slides-viewer`, the
  `<universal-presentation-viewer>` element became `<universal-slides-viewer>` and the
  `UniversalPresentationViewerElement` class became
  `UniversalSlidesViewerElement` (also re-exported by
  `@universal-office/slides`, whose `UniversalSlidesElement` extends it).
  There is no alias for the old name: change the import, the tag and the CSS selector. The
  events (`us-*`), the attributes, the `::part()`s and the CSS variables
  (`--upv-*`) do not change. `@universal-office/presentation-viewer` was
  published only as 0.0.1 and is deprecated on npm, pointing to the new one
  (`npm deprecate @universal-office/presentation-viewer "Renamed to
  @universal-office/slides-viewer"`). Write keeps
  `@universal-office/document-viewer` / `<universal-document-viewer>`.

### .NET

- Fonts on Linux: `JsPath.Join` (port of Node's `path.join` in
  `UniversalOffice.Core`) joined paths with `\` outside Windows as well,
  so no system font folder was found, the system font index
  was empty and PDF generation failed with "nenhuma
  fonte disponível" (no font available) (not even Liberation Serif was found). Outside Windows it
  now joins with the OS separator; on Windows the behavior (parity with
  the JS) does not change.

### Desktop app

- The three desktop apps (Universal Write, Universal Sheet and Universal Slides,
  each with its own Electron) became ONE app, **Universal Office (Beta)**
  0.9.2 (`desktop/`, appId `org.universaloffice.UniversalOffice`): one
  installer and one runtime for the three editors, one window per document, and
  a file opened by the system (association, 2nd instance, macOS
  open-file) goes to the editor for its extension. Everything the three apps did still works: single
  instance, recent files and Jump List (now per editor), native Open/Save/Save
  As/Export, printing through the system dialog, confirmation of
  unsaved changes on close (including the Slides note not yet
  saved), frameless window with the OS controls in the theme color, navigation
  and IPC guards, OS fonts, offline Write spell checking.
  The preload bridges keep each editor's names (`wordnext`,
  `universalSheet`, `universalSlides`).
- Per-editor welcome screen (like the JetBrains IDEs'): the editor's shortcut
  (`--editor=write|sheet|slides`) opens its welcome window — icon,
  name and version, New document/spreadsheet/presentation, Open…, the recent files
  OF that editor (search, open with click/Enter, remove, clear; a file that
  disappeared shows as unavailable), shortcuts to the other two, language and
  third-party licenses. Without an argument: the welcome screen of the last editor used.
- Interface language (Portuguese, English, Spanish) on the welcome screen and in a
  Language menu in each editor (through the component's plugin API), stored
  in the profile; default = the spell-checking language, from the system. It applies
  immediately, without reloading: app texts (dialogs, notices, Jump List) and the
  editors' `lang`.
- Icons: the REAL ones of each app (`site/assets/icons`), rasterized by
  Electron's Chromium (the SVGs use CSS that librsvg does not render), in every
  place — windows and taskbar, shortcuts, file types,
  Linux/Flatpak launchers, welcome screen.
- License notices for everything the app bundles in `resources/licenses`
  (Hunspell, pt-BR/en-US/es dictionaries, hyphenation, fonts, libraries),
  opened by "Licenças de terceiros" (Third-party licenses).
- Snap with four apps (the generic one and Write/Sheet/Slides, each with its own
  launcher); Windows installer in pt-BR/en-US/es depending on the system.
- Windows: each editor with its own AppUserModelID, icon and taskbar
  group (`setAppDetails`); the installer creates the "Universal Write
  (Beta)", "Universal Sheet (Beta)" and "Universal Slides (Beta)" shortcuts in the Start
  menu and on the desktop, with a single entry in Apps.
- Size: the Windows installer is ~106 MB, versus ~322 MB for the three
  separate installers — a single Chromium, the open fonts only once and
  only the interface languages (en-US, pt-BR, es, es-419).
- Linux: one AppImage/deb/rpm/tar.gz/snap `universal-office`; the deb and the rpm
  install the three launchers, and so does the Flatpak
  (`org.universaloffice.UniversalOffice`, replacing the three
  manifests). Release by the `v<version>` tag; the
  `write-v*`, `sheet-v*` and `slides-v*` tags and the `*/apps/electron` folders are gone.

### Sheet

- `<universal-sheet>` got its own bars, like those of `<universal-write>`
  and on the same framework (`@universal-office/ui`), wired through the same
  attributes: `topbar` (compact bar, the default — title above the menus
  "Arquivo · Editar · Exibir · Inserir · Formatar · Ferramentas · Ajuda" (File · Edit · View · Insert · Format · Tools · Help) and a
  tools row that collapses by priority — or `toolbar="ribbon"`,
  with the tabs "Página Inicial · Inserir · Fórmulas · Exibir · Ajuda" (Home · Insert · Formulas · View · Help)), a formula
  bar with Name Box and `fx`, and `bottombar` (sheet tabs
  with Insert Sheet and a status bar with average, count and sum of the
  selection, and zoom). `lang`, `theme`/`color-scheme`, `accent`, `storage-key`,
  `hidden-commands`, plugins with `toolbar` (`use`/`register`), `setNotice`,
  Excel shortcuts, context menu, drag and drop, dialogs (Format
  Cells, Find and Replace, Go To, Insert Function, Column
  Width, Row Height, Properties) and the optional `host` of the host
  app (native dialogs, confirmation on close, frameless window with
  `.uo-wco`). Without the attributes the element stays as it was.
- New editing API (used by the bars and public): range selection
  (`selectRange`, `getSelection`, `selectAll`, Shift/Ctrl+arrows), undo/
  redo, copy/cut/paste with relative references adjusted,
  Paste Values, Fill Down/Right, Clear, `setFormat` (font,
  fill, borders, alignment, wrap, number formats, decimal
  places), merge, freeze panes, gridlines, width/height,
  AutoFit, hide/unhide, find/replace, AutoSum, Insert
  Function, Calculate Now, `newWorkbook`, `addSheet`, `selectionStats`,
  `getProperties`, `isDirty`, events `us-change`, `us-load`,
  `us-theme-change`. Everything goes into the .xlsx: styles.xml gets only the
  new fonts/fills/borders/xfs and the worksheet rewrites
  `<mergeCells>`/`<sheetView>` only when they changed.
- sheet-core: `blankWorkbook`/`blankXlsx` and the `merges`/`sheetView` options
  of `updateWorksheetXml`.
- Desktop app (in Universal Office, see above): the frameless window shows the
  component's bar with the OS controls overlaid; native Open/Save/
  Export, confirmation of unsaved changes on close, and
  spreadsheets opened by the OS come in through the component API (`openWorkbook`)
  instead of a synthetic "drop".

### Slides

- `<universal-slides>` got its own bars, like those of `<universal-write>`
  and on the same framework (`@universal-office/ui`), wired through the same
  attributes: `topbar` (compact bar, the default — logo, editable title above
  the menus "Arquivo · Editar · Exibir · Inserir · Formatar · Slide ·
  Apresentação · Ajuda" (File · Edit · View · Insert · Format · Slide · Slideshow · Help), a tools row that collapses by priority and the
  Present button — or `toolbar="ribbon"`, with the tabs "Página Inicial ·
  Inserir · Design · Transições · Animações · Apresentação de Slides · Exibir" (Home ·
  Insert · Design · Transitions · Animations · Slide Show · View)
  and the contextual Shape Format tab), a THUMBNAILS pane (drag to
  reorder, context menu), a NOTES pane, Slide Sorter
  and Reading modes, Animation Pane (read-only) and `bottombar` (Slide n of N,
  view modes, zoom). `lang`, `theme`/`color-scheme`, `storage-key`,
  `hidden-commands`, plugins with `toolbar` (`use`/`register`), `setNotice`,
  `loadBarKit`, PowerPoint shortcuts (F5, Shift+F5, Ctrl+M, Ctrl+D…), shape
  clipboard, drag and drop (a presentation opens, an image
  goes into the slide), dialogs (Find and Replace, Properties,
  Set Up Slide Show, Size and Position, Link, Shortcuts) and the optional `appHost`
  of the host app (native dialogs, printing, confirmation on
  close, frameless window with `.uo-wco`). Without the attributes the element stays
  as it was.
- Editing goes into the FILE (before, edited text only changed the screen):
  `deck-edit.ts` replaces only the edited span of each part and the model is reread
  from the package. New API (used by the bars and public): `openPresentation`,
  `newPresentation` (Office theme, six layouts, notes master),
  `documentName`, undo/redo, `isDirty`/`markClean`, slides (new from
  a layout, duplicate with the notes, delete, move, hide,
  layout, background, transition — 21 effects —, "Set Up Slide Show"),
  shapes (selection, text box, 28 shapes, image, position/size,
  fill, outline, order, delete with their animations, copy/paste,
  link), shape text formatting, notes, properties,
  find/replace, zoom, `previewSlide`, `getSlideAnimations`. Events
  `us-change`, `us-selection`, `us-dirty`, `us-title-change`, `us-zoom`,
  `us-theme-change`, `us-file-drop`.
- slides-viewer: protected hooks for the editor (`rereadDeck`,
  `rereadSlide`, `slidePartPath`, `deskColor`); the viewer's behavior does not
  change. slides-core: `PptxPackage.fromParts`, and the slide number (field
  `slidenum`) follows slide insertion/deletion/moves.
- Desktop app (in Universal Office, see above): the frameless window shows the
  component's bar with the OS controls overlaid (without the drag
  region injected into the demo);
  native Open/Save (to the same file)/Export, printing through the system
  dialog, confirmation of unsaved changes on close, and presentations
  opened by the OS come in through the component API (`openPresentation`) instead
  of a synthetic "drop". The demo is now just the component.

### Spell checking

- New package `@universal-office/dictionary-es` 0.9.2: the Spanish Hunspell
  dictionary (RLA-ES 2.9, from LibreOffice, `es_ES` variant — LibreOffice's `es/` folder
  has no neutral dictionary), a single one for all variants: `es`, `es-ES`,
  `es-MX`, `es-419`, `es-AR`… resolve to it (id `es`). License
  `(GPL-3.0-or-later OR LGPL-3.0-or-later OR MPL-1.1+)`, with the three texts in
  `licenses/`. Optional like the others: `registerDictionary('es', () =>
  import('@universal-office/dictionary-es'))` or the
  `<base>/dictionary-es/` folder with `spellcheck-url` (`es` is in the default list
  of `PUBLISHED_DICTIONARIES`; with `spellcheck-languages`, list `es`).
- `<universal-write>`: `spellcheck-default-lang` attribute (property
  `spellcheckDefaultLang`), the language of text whose language the document does not state (no
  `w:lang` on the run, in the styles or in the defaults); the default is still `pt-BR`. A
  new document (`newDocument()`) is created in that language: `blankDocxPackage({ lang })`
  writes the `w:lang` of the defaults and `w:themeFontLang`, as Word does with the
  editing language.

### Spanish interface

- Spanish is the third interface language of all web components
  (`<universal-write>`, `<universal-sheet>`, `<universal-slides>`,
  `<universal-document-viewer>`, `<universal-slides-viewer>`,
  `<universal-write-diff>`, the fonts dialog and the mentions plugin):
  `lang="es"` (any region — `es-ES`, `es-419`, `es-MX`…) or a browser
  in Spanish. Menus, ribbon tabs and groups, tooltips, dialogs, panes,
  status bars, notices, error messages, accessibility labels and the
  shortcuts help, in neutral Spanish with the Office terminology in
  Spanish (Archivo, Inicio, Insertar, Diseño, Disposición, Referencias,
  Revisar, Vista; Guardar como, Deshacer, Buscar y reemplazar, Autosuma,
  Presentación con diapositivas…) and the "tú" of Microsoft 365. Measurements in cm and
  decimal comma, as in Portuguese. Keyboard shortcuts do not change.
- `@universal-office/ui`: `UiLang` is now `'en' | 'pt' | 'es'`, with
  `UI_LANGS`, `uiLocale(lang)` and `uiDecimal(lang)`. The internal label tables
  are `Record<UiLang, …>`, so an internal label without Spanish does not
  compile. Nothing breaks for the host: in the `{ en, pt }` label passed to the
  bars (plugins, `Lbl`, `createBarButton`) `es` is optional, and without it the
  Spanish interface shows the English text.
- Write: Spanish names of Word's built-in styles and of the table
  styles (galleries and styles pane; the written `w:name` does not change), texts
  of the watermarks, the header/footer templates, cover page and text
  boxes, the quick tables and the descriptions of formatting revisions
  ("Con formato: …"). The texts that Word writes according to the interface
  language (text box name, "[sin valor]", caption labels,
  "Título N" of the manual table of contents) come out in Spanish with `lang="es"`.
- Sheet: formulas do not change with the interface language — they follow
  `formula-locale`, which has function names in Portuguese (oracle) and in
  English; there is no table of Spanish names (`formula-locale="es-ES"` uses the
  English names with the region's separators: `=SUM(A1;1,5)`).

## 0.9.1 — 2026-10-29

First version published with the final name and license.

### Name and license

- The product is called **UniversalOffice**. npm: scope `@universal-office/*`.
  .NET: projects, assemblies and
  namespaces `UniversalOffice.*` (`OfficeNext.*` is gone; `UniversalOffice.Layout`
  became `UniversalOffice.Fonts`), solution `dotnet/UniversalOffice.sln`.
- **MIT on everything** (`LICENSE` at the root, copyright Eric Kono). Third-party data with their own
  licenses, inside each package: `@universal-office/font-files` =
  `OFL-1.1 AND Apache-2.0` (Caladea is Apache-2.0), Hunspell `MPL-1.1 AND MIT`,
  pt-BR dictionary MPL-1.1, en-US SCOWL license, notices for the hyph-utf8
  hyphenation patterns.

### npm packages

- Published as 0.9.1: `@universal-office/write` (editor, with the
  `./viewer` entry that only registers `<universal-document-viewer>` and shares the
  chunks), `@universal-office/document-viewer` (viewer only),
  `@universal-office/font-files`, `@universal-office/spellcheck`,
  `@universal-office/dictionary-pt-br` and `@universal-office/dictionary-en-us`.
  Published as 0.0.1: `@universal-office/compare` and
  `@universal-office/presentation-viewer`. `@universal-office/sheet` and
  `@universal-office/slides` (0.0.1) are generated, but not published yet.
- The open fonts moved out of each product (they were the same 7 MB in
  each one) into `@universal-office/font-files`, the only dependency of the
  products, at an exact version. The host serves the package folder and points the
  `fonts` attribute to it; without the attribute, the viewer looks for the sibling folder
  `font-files/`.
- Spell checking no longer comes inside write: the engine
  (`@universal-office/spellcheck`) and each dictionary are OPTIONAL packages,
  registered by loader (`registerSpellcheck`, `registerDictionary`, with a
  bundler) or by folder (`spellcheck-url`, `spellcheck-languages`,
  `configureSpellcheck`). Without them there is no spell checking and no error.
- A host that loads by URL: one subdirectory per package,
  `/vendor/universal-office/<package>/` (`write/`, `font-files/`,
  `spellcheck/`, `dictionary-pt-br/`…).
- No vendored tgz: each package comes out of `tools/build-pkg.mjs` in
  `<package>/publish/` and is packed with `npm pack`.

### NuGet packages

- Published as 0.9.1: `UniversalOffice.Core` (Core + Fonts + Pdf +
  DrawingML) and `UniversalOffice.Docx` (Docx + Editing + DocxLayout + DocBinary
  + the docx exporters). `UniversalOffice.Xlsx` and `UniversalOffice.Pptx` are
  packed, but not published yet. Common metadata in
  `dotnet/Directory.Build.props`, an English README inside each package,
  `.snupkg` symbols.
- Server-side .docx editing (`UniversalOffice.Docx.Editing`): sanitizing
  untrusted content with ceilings (`DocxLimits`, `OpcPackageLimits`,
  `OfficeLimitExceededException`), a single rule for relationship targets
  (`OpcPartName.ResolveRelationshipTarget`), templates, `#{...}` parameters,
  plugin inlines (`CustomInlineTag`), plain text, links and bookmarks in the PDF,
  metric substitutes (`SubstituteFontProvider`).
- Nothing consumer-specific in the library: the Quill conversion moved
  to the app that uses it. In its place, the generic API `DocxBodyWriter`,
  `DocxRunFormat`, `DocxParagraphFormat`, `DocxParagraphProperties` and
  `DocxParagraphSamples`.

### Layout (JS and .NET engines, measured in Word)

- `NUMPAGES` excludes the cover when the body has a cover page from Word's
  gallery (sdt "Cover Pages") and the 1st section starts numbering at 0;
  `SECTIONPAGES` never excludes it and is calculated per section.
- Formula fields recalculated like Word (`{ = { NUMPAGES } - 1 }`, the
  total without the cover), with small and safe evaluation.
- A table that continues in another column stays at the new column's x.
- "Inside"/"outside" on an even page: position and inside/outside margins switch
  sides, for text boxes and floating tables.
- Balancing of 3 or more columns at a continuous section break.
- Wrap contour of rotated objects: between 45° and 135° (and 225°–315°) width and
  height are swapped.
- PDF with spaces between words written (search and copy), clickable links and
  bookmarks from the headings.
- Differences that remain: Word prefers the installed (or cloud) font over the
  embedded one; mirrored margins and gutter not applied; rotated box above the
  anchor paragraph; data-bound content controls. Details in the
  `docx-layout` README.

### Editor and viewer for host apps

- Compact bar with the title row above the menus, like Google Docs
  (`compact.titlePlacement: 'above-menus'`, the default when there is a title;
  `'inline'` goes back to a single row); `loadBarKit()` and `createBarRow()` build the same bar
  outside the editor (preview, read-only).
- `side` slot (and `side-start`) in `<universal-write>` and in
  `<universal-document-viewer>`: host side panel below the bars;
  `uw-side-resize` event.
- `setNotice(el, { tone })`: host notice strip between the menus and the
  tools.
- `formatting-policy="template-document"` (and the
  `formattingPolicy` property): the user only formats what the policy allows; paste
  converts the rest.
- `uw-file-drop` (cancelable) and `nofiledrop`: the host decides what to do with
  dropped files.
- Light/dark through the context's CSS `color-scheme` property (`theme` forces it);
  `effectiveTheme` and `uw-theme-change` / `udv-theme-change`.
- Plugins in the viewer too (the same `inlineRenderers`) and a global registry
  (`register`/`unregister`); `isEmpty`, `isDirty`/`setDirty`, `getLinks`,
  `getCustomInlines`; Ctrl+click opens only http/https/mailto, with no opener and no
  Referer.
