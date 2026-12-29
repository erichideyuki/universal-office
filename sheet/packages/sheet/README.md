# @universal-office/sheet

The `<universal-sheet>` web component — an **.xlsx editor** that draws the grid
to a **canvas** with the look of Microsoft Excel: column widths and row heights
from the workbook, number formats, fonts, borders, merged cells, conditional
formatting, charts, images and shapes. Formulas are recalculated by a built-in
engine with Excel's functions. The engine (the workbook, the calculation, undo,
the save, the exports and what the grid draws) is written in Rust and runs as
WebAssembly; the element is the shell around it.

![The spreadsheet: navigating sheets, editing cells and formulas](../../../site/assets/gifs/sheet.gif)

- Opens .xlsx and .xls (Excel 97–2003, converted in memory); saves .xlsx,
  rewriting only what was edited
- Inline cell editing typed like Excel (numbers, dates, percentages, currency,
  booleans, formulas) with function autocomplete
- Recalculation of dependent cells across all sheets on every edit
- Formula language and number separators follow the user's locale
  (`=SUM(A1,1.5)` or `=SOMA(A1;1,5)`)
- Range selection, undo/redo, copy and paste (formulas adjusted), fill
  down/right, find and replace
- Formatting saved to the .xlsx: font, fill, borders, alignment, wrap, number
  formats, merge cells, column widths and row heights, hide/unhide, frozen
  panes, gridlines
- Optional built-in bars, like Excel: a compact toolbar (default) or a
  ribbon, formula bar, sheet tabs and a status bar with sum/average/count;
  English, Portuguese and Spanish UI; light and dark
- Frozen panes, hidden rows/columns, hyperlinks, comments
- Zoom, resizable rows and columns (double-click to autofit)

Just want to edit spreadsheets? The same editor is **Universal Sheet (Beta)** in the
ready-to-run desktop app **Universal Office (Beta)** — Write, Sheet and Slides in
one install — for Windows, macOS and Linux:
[download it from the releases page](https://github.com/erichideyuki/universal-office/releases/tag/v0.9.3) —
or [try it live in your browser](https://universaloffice.org/live-sheet.html).

**One engine everywhere.** This package runs the Universal Office core, written in Rust and compiled to
WebAssembly. The other npm packages, the .NET packages on NuGet (the same core as a native library) and the desktop
app (Electron) are built from the same code at the same version: with the same fonts, a document gives the same
pages and the same exports in each.

## Installation

```bash
npm install @universal-office/sheet
```

All the code is inside the package; its dependency is `@universal-office/fonts` (pinned to an exact version), the
open fonts; the CJK slices, `@universal-office/fonts-cjk`, are optional: `npm install @universal-office/fonts-cjk` at this package's version when your documents have Chinese, Japanese or Korean text — it is not installed with this package (93 MB). Serve
these paths:

| Path | What it is |
|---|---|
| `index.js` | The component (registers `<universal-sheet>` on import) |
| `chunks/` | Parts loaded on demand: the built-in bars, the engine's JavaScript and its WebAssembly modules — `uo-sheet-editor.wasm` (the engine, fetched with the first workbook), `uo-xls.wasm` (only when a `.xls` is opened), `uo-sheet-export.wasm` (on the first PDF/ODS/CSV… export) and `uui-web.wasm` (only for `toolbar="ribbon"`) |
| `@universal-office/fonts` | Open fonts used as metric-compatible substitutes (see [Fonts](#fonts)) |
| `@universal-office/fonts-cjk` | Optional: the Chinese, Japanese and Korean substitutes in slices, served as `<fonts>/cjk/` or next to `fonts` (see [Fonts](#fonts)) |

```js
import { FontResolver } from '@universal-office/sheet';

FontResolver.shared().configure({ baseUrl: '/node_modules/@universal-office/fonts' });

const sheet = document.querySelector('universal-sheet');
await sheet.loadXlsx(new Uint8Array(await (await fetch('/budget.xlsx')).arrayBuffer()));
sheet.addEventListener('us-selection', (e) => console.log(e.detail.ref, e.detail.edit));
```

### WebAssembly is required

The engine runs only as WebAssembly: there is no JavaScript fallback. Serve
the `.wasm` files of `chunks/` next to the chunk that loads them (the
element finds them by URL relative to its own module), preferably as
`application/wasm`; a Content Security Policy must allow
`'wasm-unsafe-eval'` in `script-src`. To serve the modules from somewhere else,
call `UniversalSheetElement.configureEngine({ wasm, xlsWasm, exportWasm })`
(each a URL, bytes or a `Response`) before the first workbook. Without
WebAssembly (or when the module cannot be fetched) `loadXlsx` rejects, the
element shows a message (`role="alert"`, part `error`) and fires `us-error`
(`detail.code`: `no-webassembly` or `open`).

### Opening is asynchronous

`loadXlsx(bytes)` and `newWorkbook()` return a promise that resolves when the
workbook is open in the engine (also `sheet.ready`, the promise of the last
load). Until then the element has no sheets: reads answer an empty workbook
(`getSheetNames()` → `[]`, `getCellFormat()` → the defaults, `isDirty()` →
`false`) and the editing methods (`setCellValue`, `setFormat`, `saveXlsx`…)
throw. Await the load before editing:

```js
await sheet.loadXlsx(bytes);
sheet.selectRange('B2');
sheet.setActiveCellText('=SUM(B3:B9)');
```

```html
<universal-sheet style="display:block; height:100vh"></universal-sheet>
```

Give the element a size with CSS — it fills its box. For a complete
spreadsheet app with menus, formula bar and sheet tabs, add the bars:

```html
<universal-sheet topbar bottombar style="display:block; height:100vh"></universal-sheet>
```

## Attributes and properties

| Attribute / property | Description |
|---|---|
| `formula-locale` / `formulaLocale` | Locale of formulas and numbers (BCP 47). `pt*` uses Portuguese function names, errors and booleans (`=SOMA`, `#N/D`, `VERDADEIRO`); anything else uses English (`=SUM`, `#N/A`, `TRUE`). The decimal separator comes from the region; the argument separator is `;` when the decimal is `,`. Default: the browser's language. |
| `lang` | UI language (`en` · `pt` · `es`; any region: `es-MX`, `es-419`… → Spanish) of the component and its bars. Without it: the first of Spanish/Portuguese/English the browser prefers (`es-*` → Spanish, `pt-*` → Portuguese), otherwise English. It does not change the formulas: function names follow `formula-locale`, which has Portuguese and English names only (`formula-locale="es-ES"` keeps English names with the Spanish separators: `=SUM(A1;1,5)`). |
| `topbar` | Built-in top bar: title, menus, tools and the formula bar (see [Built-in bars](#built-in-bars)). |
| `toolbar` | `compact` (default — title above the File · Edit · View · Insert · Format · Tools · Help menus and one toolbar row that collapses by priority, like Google Sheets) or `ribbon` (File · Home · Insert · Formulas · View · Help tabs, like Excel). |
| `ribbon-look` | `material` (default) · `material-dense` · `winui` · `w10` · `7-like` · `xp-like` · `w9x` · `w311` · `macos` · `ios`: how the ribbon is drawn (see [The painted ribbon](#the-painted-ribbon)). It wins over the look chosen in View › Toolbar, and a choice made there changes it. |
| `ribbon-engine="dom"` | The ribbon in HTML elements, as up to 0.12, in place of the painted one. |
| `bottombar` | Built-in sheet tabs and status bar (sum, average, count of the selection; zoom). |
| `theme` | `auto` (default) · `light` · `dark`. Without it the bars follow the CSS `color-scheme` the element inherits; `light`/`dark` force it. The grid stays light, like Excel's. |
| `accent` | `green` (default) · `teal` · `blue` · `amber` · `red` · `purple` · `neutral`: the element's own palette for the bars and the selection (used even when the page has `--u-color-*` tokens). |
| `storage-key` | Remembers this instance's bar choices (toolbar style, formula bar, sheet tabs, theme, accent) in `localStorage`. Falls back to `id`; with neither, choices last only for the session. |
| `hidden-commands` / `hiddenCommands` | Commands, menus, groups, tabs and bar controls to hide (comma- or space-separated), everywhere: bars, menus, context menu and shortcuts — like the Write's. Example: `hidden-commands="file title save print sheet:insert"`. |
| `about` | Shows Help › About (the demo and the desktop app set it; embedded spreadsheets usually do not). |
| `nofiledrop` | The bars never open dropped files (the cancelable `us-file-drop` still fires). |
| `nounloadprompt` | No browser "leave page?" prompt for unsaved changes. |
| `host` | Optional integration with the host app (Electron): native dialogs, OS fonts, close confirmation, window controls (see [Host integration](#host-integration)). |
| `fileName` | The workbook's file name (the bars set it from the title): the name the exports print for `&F` in headers and footers. |
| `ready` | The promise of the last `loadXlsx`/`newWorkbook` (see [Opening is asynchronous](#opening-is-asynchronous)). |
| `error` | `{ code, message }` of what went wrong, or `null`: `no-webassembly`, `open` (the last load), `engine` (the engine stopped). |
| `onSelectionChange` | Callback form of `us-selection`. |
| `activeCellEditText` | What a formula bar should show for the active cell. |
| `effectiveTheme` | `'light'` · `'dark'`: the theme in effect (see `us-theme-change`). |

## Built-in bars

`topbar` and `bottombar` turn the element into a complete spreadsheet app —
nothing to wire. The bars are a chunk loaded on demand: without the attributes
the element loads none of it and looks exactly as before. They are built with
the same toolbar framework as `<universal-write>` (`@universal-office/ui`), so
both products share menus, dialogs, keyboard handling, colors and plugins.

- **Compact** (`toolbar="compact"`, default): the workbook title above the
  menus (editable — it is the name suggested when saving), a **Save .xlsx**
  button, and one toolbar row — undo, redo, print, zoom, currency, percent,
  decimals, number formats, font, size, bold, italic, strikethrough, font
  color, fill color, borders, merge, alignment, wrap, AutoSum; when space runs
  out the lowest-priority groups collapse into their own buttons and then into
  "⋮", and the menus into "☰".
- **Ribbon** (`toolbar="ribbon"`): quick access toolbar (save, undo, redo),
  File menu and the **Home** tab (Clipboard, Font, Alignment, Number, Cells,
  Editing groups, with the Format Cells launchers), **Insert** (sheet,
  function, AutoSum), **Formulas** (Function Library, Calculate Now),
  **View** (formula bar, gridlines, sheet tabs, status bar, zoom, Freeze
  Panes, theme, accent, toolbar style) and **Help**.
- **Formula bar** under either bar: the Name Box (shows the selection; type a
  reference — `B12`, `A1:C5`, `Sheet2!A1` — and Enter to go there), the
  **fx** button (Insert Function) and the formula of the active cell with
  function autocomplete. View › Formula bar hides it.
- **Bottom bar** (`bottombar`): sheet tabs with previous/next and **+**
  (Insert Sheet), and the status bar with Average · Count · Sum of the
  selection (when two or more cells are selected, like Excel) and the zoom
  slider.
- Menus:
  - **File** — New, Open (.xlsx, .xlsm, .xls), Save, Save as, Download as PDF,
    OpenDocument Spreadsheet (.ods), CSV and TSV (active sheet), Web page,
    Markdown, XML Spreadsheet 2003; Print (a PDF of the workbook);
    Properties.
  - **Edit** — Undo, Redo, Cut, Copy, Paste, Paste values, Fill (down,
    right), Clear (all, formats, contents), Select all, Find, Replace, Go to.
  - **View** — Formula bar, Gridlines, Sheet tabs, Status bar, Freeze (panes
    at the active cell, top row, first column, unfreeze), Zoom, previous/next
    sheet, Theme, Accent color, Toolbar (compact or ribbon).
  - **Insert** — Cells…, Rows, Columns, Sheet, Function, AutoSum (Sum, Average, Count numbers, Max,
    Min).
  - **Format** — Number (General, Number, Currency, Accounting, Short date,
    Long date, Time, Percentage, Fraction, Scientific, Text, More number
    formats…, Comma style, Percent style, Increase/Decrease decimal), Text
    (bold, italic, underline, strikethrough, bigger/smaller), Font color,
    Fill color, Alignment (horizontal, vertical, indent, wrap), Merge cells
    (merge & center, merge across, merge cells, unmerge), Borders (bottom,
    top, left, right, none, all, outside, thick outside, bottom double, thick
    bottom, top and bottom, top and thick bottom, top and double bottom, Line
    color, More borders…), Rows and Columns (height/width, AutoFit, hide,
    unhide), Format Cells… (Number, Alignment, Font, Border and Fill tabs; the
    Border tab has 13 line styles, colors, the None/Outline/Inside presets, the
    inside lines and both diagonals), Clear formats.
  - **Tools** — Calculate now. **Help** — Keyboard shortcuts, About.
- Home › Cells: Insert and Delete (cells, rows, columns; Ctrl+Shift+= and Ctrl+-).
- Data (ribbon tab and menu) and Home › Editing › Sort & Filter: Sort A to Z, Sort Z to A, Custom sort (three levels,
  headers), Filter (Ctrl+Shift+L), Clear, Reapply, Remove Duplicates; the filter arrow's menu (sort, clear, search, values).
- Sheet tabs: double-click to rename, right-click for Insert, Delete, Rename, Move, Tab Color, Hide and Unhide (also under
  Home › Cells › Format › Organize sheets and Hide & unhide, and the Format menu); Ctrl+PageUp/PageDown skip hidden sheets.
- Fill handle: drag the square on the selection's corner to copy or continue a series (numbers, dates by day or month,
  month and weekday names in English, Portuguese and Spanish, text ending in a number); Ctrl swaps series and copy;
  double-click fills down beside the data.
- Data validation (Data › Data Tools): the dialog with Settings (any value, whole number, decimal, list, date, time,
  text length, custom formula, with the eight comparisons), Input Message and Error Alert (Stop, Warning, Information),
  and Clear All. A list cell shows its arrow; click it or press Alt+Down to pick an item. A typed value that breaks the
  rule opens the alert under the editor (Retry/Cancel, Yes/No/Cancel or OK/Cancel), and the input message shows beside
  the selected cell.
- Text orientation (Home › Alignment › Orientation, and Format Cells › Alignment): angle up or down, vertical text,
  rotate up or down, or any angle from -90 to 90 degrees; the row grows to hold the turned text.
- Paste Special (Home › Paste, Ctrl+Alt+V): all, formulas, values, formats, validation, all except borders, column
  widths, formulas or values with number formats; add, subtract, multiply or divide; Skip blanks, Transpose and Paste
  Link. Format Painter (Home › Clipboard): one press paints the next selection, two quick presses keep it on until
  Escape.
- Page Setup (Page Layout tab, File › Page Setup, Format › Page layout): margins (Normal, Wide, Narrow or custom),
  orientation, paper size, print area, print titles, gridlines and headings; the Page Setup dialog adds scaling (adjust
  to a percentage or fit to pages), first page number, centering, header and footer sections, black and white, draft and
  page order. Saved in the sheet and followed by print and PDF.
- Defined names (Formulas › Defined Names, Insert menu): the Name Manager lists the workbook's names with what they refer
  to and their scope, and makes, edits, renames and deletes them; Define Name makes one from the selection. A rename
  rewrites every formula that uses the name.
- Hyperlinks (Insert › Links, Ctrl+K): link the selection to a web page or file, a place in the workbook or an e-mail
  address, with the text to display and a ScreenTip; edit or remove a link, and Clear hyperlinks from Home › Clear.
- Sheet protection (Review › Protect, Home › Format): Protect Sheet with an optional password and the actions every
  user keeps, Unprotect Sheet, and a cell's Locked and Hidden in Format Cells › Protection or Lock Cell. Locked cells of a
  protected sheet refuse changes with Excel's message.
- Context menu on the grid (cut, copy, paste, paste values, paste special, insert, delete, insert function, link,
  clear, merge, rows, columns, Format Cells), drag and drop of a spreadsheet
  to open it, unsaved-changes prompt on leaving the page.
- A command whose API the element does not have stays hidden.

### The painted ribbon

`toolbar="ribbon"` is painted by [universal-ui](https://github.com/erichideyuki/universal-ui), from
`chunks/uui-web.wasm` (1.4 MB, 0.5 MB with gzip), which is loaded only for a ribbon. The title row, the
notices, the galleries, the font and number fields and the menus with a grid of colors are still HTML; they take
the colors, the sizes and the font of the look, and so do the dialogs and the other bars of the component. In a page from right to left it is
turned over with the rest.

- **Two forms**: the ribbon, and toolbars as in the old Office — each group is a toolbar and the tabs are a menu bar.
  Ctrl+F1, the button at the end of the tabs or View › Toolbar changes it. The toolbars move by
  their handles, stay in rows below the menus or loose over the document, and can be locked (right-click on one). Until
  one is moved, those that do not fit in a row go on in the next.
- **Looks**: Material takes the colors of the page (`--u-color-*`) and the font of the element (`--us-font`). The others
  look like a system — Windows (`winui`, `w10`, `7-like`, `xp-like`, `w9x`, `w311`), `macos`, `ios` — and have colors and a font of
  their own. Material, `winui`, `macos` and `ios` are light and dark; the other Windows ones are light only, and stay light in a dark page. `ribbon-look` or View › Toolbar › Ribbon look
  chooses.
- **What it remembers**: the form, the places of the toolbars, the lock and the look, with `storage-key` (or `id`) in
  `localStorage`; without a key, while the element exists.
- **The HTML ribbon** is still there, with one look and one form: `ribbon-engine="dom"` asks for it, and it comes by itself
  with forced colors (high contrast), without WebAssembly, when a policy refuses it (`script-src` needs `'wasm-unsafe-eval'`)
  or when the module does not load or stops. `hidden-commands`, plugins, notices and the interface language work the same in both.
- **Styling**: in Material, `--uo-accent`, `--uo-bar-bg`, `--uo-bar-container`, `--uo-bar-color`, `--uo-bar-color-2`, `--uo-bar-divider`,
  `--uo-menu-bg`, `--uo-hover-bg` and `--uo-contextual` reach what is painted. In `winui`, `macos` and `ios` only the accent does, and in
  the others none. CSS cannot reach inside it: `::part(ribbon)` is the box of the painted area, `::part(tabs)` is only in the HTML ribbon,
  and `::part(menu)` and `::part(popover)` only style what is HTML. `toolbar`, `titlebar` and `notice` are as before. A page
  that styles or automates the buttons themselves needs `ribbon-engine="dom"`.
- Tested in Chrome. Touch was tested only as Chrome emulates it; Safari, Firefox, pens and screen readers were not.

### Light and dark

Like `<universal-write>`: the bars follow the **CSS `color-scheme` of their
context** (it crosses the shadow DOM) and every color is a `--u-color-*` token
or a `light-dark()` color, so the switch is pure CSS and live; `theme` forces
it. Without `accent`, the bars use the page's `--u-color-*` tokens when it
defines them, otherwise the element's own palette (green). The grid stays
light, like Excel's.

CSS variables: `--us-font` (UI font), `--us-background` (one background for
the bars, formula bar, sheet tabs and status bar; default
`--u-color-surface-container-low`), `--uo-bar-bg`, `--uo-bar-container` (the
toolbar pill), `--uo-accent`, `--us-formula-font`. Parts: `topbar`,
`bottombar`, `toolbar`, `titlebar`, `menubar`, `toolrow`, `tabs`, `ribbon`,
`menu`, `popover`, `dialog`, `notice`, `formula-bar`, `sheet-tabs`,
`statusbar`.

### Host integration

What only the host application can do comes in through the optional
`sheet.host` object (an Electron shell, for example); without it the bars use
the browser (File System Access, downloads, a PDF window for printing,
`beforeunload`):

```js
sheet.host = {
  openFile: () => bridge.open(),              // → { name, bytes, path? } | null
  saveFile: (bytes, { name, saveAs, path }) => bridge.save(bytes, name, path), // → name | { name, path } | null
  exportFile: (kind, name, data) => bridge.export(kind, name, data),        // data() → bytes/text after the user picks
  print: ({ pdf, title }) => bridge.print(pdf, title),                      // system print dialog
  listFonts: bridge.listFonts, resolveFonts: bridge.resolveFonts,           // OS fonts
  setDirty: (dirty, name) => bridge.setDirty(dirty, name),                  // confirm on close
  onSaveBeforeClose: (cb) => bridge.onSaveBeforeClose(cb),
  closeWindow: () => bridge.close(),
  setTitleTheme: (dark, barColor) => bridge.setTitleTheme(dark, barColor),  // window buttons
  setTitle: (title) => { document.title = title; },
  openLink: (url) => bridge.openLink(url),  // a hyperlink to file:, a path or a registered protocol
  windowControlsOverlay: true, // frameless window: reserve the OS window buttons, drag by the title row
};
```

`openLink(url)` receives, after a `us-link-click` nobody cancelled, the
hyperlinks the sheet does not open by itself (a scheme other than `http`,
`https`, `mailto`; a file path). Without it they do not open. The desktop app
shows Word's hyperlink security notice first.

`openWorkbook(sheet, bytes, name, { path })` (exported) opens a workbook the
way File › Open does: title, file name and, with `path`, where Save writes.
When the page saves and opens files itself, handle the cancelable
`us-save-request` (`detail: { saveAs, format }`) and `us-open-request` events
and call `preventDefault()`: the bars then do nothing for those actions.
`sheet.setNotice(element, { tone })` shows a notice band between the title
row and the tools (`tone`: `info` · `warning` · `error`; `null` removes it).

### Plugins

The same model as `<universal-write>`: install per instance with
`sheet.use(plugin)` / `sheet.unuse(id)`, or for every instance with
`UniversalSheetElement.register(plugin)` / `unregister(id)`. A plugin may
declare `setup({ sheet })` (returns its cleanup) and
`toolbar({ sheet, lang, theme, ui })`, returning commands and their places in
the bars — `{ commands, compact: { title, leading, menus, groups, trailing },
ribbon: { title, tabs, groups: [{ tab, … }], qat } }`; items accept
`before: '<id>'`. `ui` is the widget kit (`createBarButton`, `createBarIcon`,
`createBarRow`, `barCss`…), also available as `loadBarKit()`. Labels take a
string or `{ en, pt, es }`; `es` is optional, and without it the Spanish UI
shows the English text.

```js
sheet.use({
  id: 'acme.audit',
  toolbar: () => ({
    commands: [{ id: 'acme:audit', label: { en: 'Audit', pt: 'Auditar' }, icon: 'info', run: () => audit(sheet) }],
    compact: { groups: [{ id: 'acme', label: 'Acme', items: ['acme:audit'] }] },
    ribbon: { groups: [{ tab: 'home', id: 'acme', label: 'Acme', cells: [{ cmd: 'acme:audit', size: 'large' }] }] },
  }),
});
```

## Methods

| Method | Description |
|---|---|
| `loadXlsx(bytes: Uint8Array): Promise<void>` | Opens .xlsx or .xls on the workbook's active sheet; resolves when it is open, rejects on an invalid file. Workbooks whose saved values are out of date are recalculated on open, as Excel does in automatic mode. |
| `newWorkbook(): Promise<void>` | A blank workbook (one sheet, `Sheet1`/`Planilha1`, Aptos Narrow 11). |
| `saveXlsx(): Uint8Array` | Commits any edit in progress and returns the .xlsx. Parts that were not edited are kept as they were. |
| `exportAs(kind, xlsx, { fonts, signal, monitor }): Promise<Uint8Array \| string>` | Exports .xlsx bytes (usually `saveXlsx()`) as `'pdf'` (paginated as Excel prints; `fonts(fallback)` gives the TrueType faces), `'ods'`, `'csv'`, `'tsv'`, `'html'`, `'md'` or `'xml'` (text formats as a string). `signal` (an `AbortSignal`) rejects with `signal.reason`, at once when it is already aborted or when it fires (the engine writes the file in one call, which finishes in the background; its result is dropped); `monitor(m)` is called once, synchronously, and `m` dispatches one `progress` event at the end (`loaded` = `total` = the pages of the PDF). |
| `UniversalSheetElement.configureEngine({ wasm, xlsWasm, exportWasm })` | Where the WebAssembly modules come from (see [WebAssembly is required](#webassembly-is-required)). |
| `isDirty()` · `setDirty(v)` | Changed since loading (or since `setDirty(false)`, which the bars call after saving). |
| `getSheetNames()` · `selectSheet(i)` · `activeSheet` | Sheets (tabs). |
| `addSheet(name?)` | Inserts an empty sheet at the end and selects it; returns its name. (The workbook is rewritten and reopened: undo starts over.) |
| `goToRef('B12')` | Selects a cell. |
| `selectRange('B2:D8')` · `getSelection()` · `selectAll()` | Range selection (`'C:C'` columns, `'3:5'` rows, `'Sheet2!A1'`); `getSelection()` → `{ sheet, ref, range, col, row, c1, r1, c2, r2 }`. |
| `setZoom(z)` · `getZoom()` | Zoom, 0.4–3. |
| `setCellValue(col, row, text)` | Writes text as if typed (1-based column and row): `''` clears, `=…` is a formula. Returns `{ ok: true }` or `{ ok: false, message }`. |
| `setActiveCellText(text, { validate })` | Same, for the active cell (formula-bar commit; undoable). `validate: true` runs the cell's data validation first, as typing does: a Stop rule refuses, Warning and Information ask. |
| `beginEdit(col, row, text?)` · `commitEdit()` · `cancelEdit()` | Inline editor. |
| `undo()` · `redo()` · `canUndo()` · `canRedo()` | Undo and redo of typing, pasting, clearing, filling, formatting, merging, sizes, hiding, freezing and gridlines (100 steps). |
| `copy()` · `cut()` · `paste(text?, { valuesOnly })` | The selection as tab-separated text (what goes to the clipboard); pasting inside the element brings formulas (relative references adjusted; a cut moves them unchanged) and formats; outside text becomes cells, as typed. |
| `getPageSetup()` · `setPageSetup(p)` | The active sheet's Page Setup as a `SheetPageSetup`: `paper` (Excel's `paperSize` code, `null` = not set), `landscape`, `scale` (10 to 400), `fit` (`[wide, tall]` pages, 0 = automatic; `null` = adjust to `scale`), `firstPage` (`null` = auto), `overThenDown`, `blackAndWhite`, `draft`, `margins` (left, right, top, bottom, header, footer in inches; `null` = not set), `centerH`, `centerV`, `gridlines`, `headings`, `header` and `footer` (left, center and right sections, with Excel's `&P`, `&N`, `&D`, `&T`, `&F`, `&A` codes), `scaleWithDoc`, `alignWithMargins`, `printArea`, `titleRows`, `titleCols` (as typed, like `A1:D20`, `$1:$2`, `$A:$B`). `getPageSetup()` is `null` on a chart sheet. `setPageSetup` writes only what changed, in one undo step, and returns `'ok'`, `'same'` or a `PageSetupRefusal` (`'noSheet'`, `'scale'`, `'fit'`, `'firstPage'`, `'margins'`, `'tooLong'`, `'area'`, `'titleRows'`, `'titleCols'`, `'error'`). |
| `getDefinedNames()` · `setDefinedName(name, scope, refersTo, old?)` · `deleteDefinedNames(names)` | The Name Manager. `getDefinedNames()` lists the names the user made as `SheetDefinedName` (`name`, `scope`: the sheet tab index or `null` for the workbook, `refersTo` in the formula language); hidden and built-in names (print area, print titles, filter range) are left out. `setDefinedName` makes a name (no `old`) or edits the one `old` names (`{ name, scope }`, as listed; the scope stays); references without a sheet take the active sheet's. A new name, a changed formula and a deletion are one undo step each; a rename rewrites every formula that uses the name and, like a sheet rename, starts the undo history over. Returns `'ok'`, `'same'` or a `NameRefusal` (`'noBook'`, `'name'`, `'taken'`, `'formula'`, `'missing'`, `'error'`). |
| `getHyperlinkState()` · `setHyperlink(link)` · `clearHyperlinks()` | Insert Link. `getHyperlinkState()` is the active cell's link as a `HyperlinkState` (`has`, `target`, `location`, `tooltip`, and `text`: the text to display, `null` when it cannot be changed, on a formula or several cells). `setHyperlink({ target?, location?, tooltip?, text? })` links the selection to an address (`target`, also `mailto:`) or a place (`location`: `Sheet!A1` or a defined name), one of the two; an empty cell gets the address or place as text, `text` replaces the active cell's; the cells take the hyperlink look; links inside the selection are replaced. `clearHyperlinks()` removes the selection's links and keeps text and look. One undo step each; they return `'ok'`, `'same'` or a `HyperlinkRefusal` (`'noSheet'`, `'address'`, `'location'`, `'partial'`, `'large'`, `'error'`). |
| `getSheetProtection()` · `protectSheet(password, allow?)` · `unprotectSheet(password?)` · `canEditCell(col, row)` | Sheet protection. `getSheetProtection()` is a `SheetProtection` (`on`, `password`: whether it has one, `allow`: the boxes of `PROTECT_BOXES`, from `selectLockedCells` to `scenarios`). `protectSheet` protects the active sheet; the password (may be empty) is saved hashed as Excel does (SHA-512, salted, 100,000 rounds) and `allow` sets the boxes (the others as Excel opens them: only the two selections). `unprotectSheet` lifts it when the password matches (SHA-512 or the older short hash; another algorithm answers `'unsupported'`). Both clear the undo history, as Excel does, and return `'ok'`, `'same'` or a `ProtectRefusal` (`'nosheet'`, `'password'`, `'unsupported'`, `'protected'`, `'failed'`, `'error'`). While protected, a change to a locked cell, or one a box forbids, is refused with the `us-protected` event and changes nothing; `canEditCell` says whether a cell takes typing. A cell's Locked and Hidden are `setFormat({ protection: { locked, hidden } })` (refused while protected) and `getCellFormat().locked/hidden`; a hidden formula leaves the formula bar while the sheet is protected. |
| `pasteSpecial({ what, operation, skipBlanks, transpose })` · `pasteLink()` · `getClipState()` | Paste Special of the last Copy made in the element: `what` is a `PasteWhat` (`'all'`, `'formulas'`, `'values'`, `'formats'`, `'validation'`, `'allExceptBorders'`, `'columnWidths'`, `'formulasAndNumberFormats'`, `'valuesAndNumberFormats'`), `operation` a `PasteOperation` (`'none'`, `'add'`, `'subtract'`, `'multiply'`, `'divide'`). One copy at the selection's top-left, or tiled over a selection that holds a whole number of copies; one undo step. Returns `'ok'`, `'same'` or a `PasteRefusal` (`'noClip'`, `'cut'`, `'size'`, `'edge'`, `'locked'`, `'error'`). `pasteLink()` writes formulas that point at the copied cells. `getClipState()` says whether a copy is held, whether it was a Cut and whether the Format Painter is on. |
| `formatPainter(lock?)` · `cancelFormatPainter()` · `formatPainterMode` | Format Painter: picks the selection's formats and paints them on the next selection made with the mouse (`lock`: on every one, until Escape or `cancelFormatPainter()`). The `us-painter` event reports `{ active, locked }`. |
| `fill('down' \| 'right')` · `clear('contents' \| 'formats' \| 'all')` | Fill down/right (formulas adjusted) and Clear. |
| `autoFill(target, { copy })` · `autoFillDown()` | AutoFill, the fill handle: fills `target` (the selection extended down, up, right or left) with copies or series as Excel, formulas shifted; `copy` swaps a series and a copy (Ctrl). `autoFillDown()` is the double click (down as far as the column beside holds data). Return `null`, or a `FillRefusal` (`'shape'`, `'merge'`, `'array'`, `'noSheet'`, `'error'`); nothing changes then. |
| `setFormat({ font, fill, border, align, numFmt })` | Formats the selection in one undo step: `font: { bold, italic, underline, strike, size, name, color }`, `fill: '#RRGGBB' \| null`, `align: { horizontal, vertical, wrapText, indent, rotation }` (`rotation` is the file's `textRotation`: 1 to 90 degrees up, 91 to 180 for 1 to 90 down, 255 vertical, 0 straight), `numFmt: 'percent' \| { code }`. Also `setFont`, `setAlignment`, `setNumberFormat`, `adjustDecimals(±1)`, `setBorders(kind)`. Whole columns/rows get the column/row style, like Excel. |
| `setBorderEdges(edges)` · `getBorderState()` | Format Cells › Border: each edge of the selection (`top`, `bottom`, `left`, `right`, `insideH`, `insideV`, `diagUp`, `diagDown`) drawn with a pen `{ style, color }` (`BORDER_LINE_STYLES`: the 13 Excel line styles), cleared (`null`) or left out (kept). One undo step. `getBorderState()` reads each edge as a pen, `null` or `'mixed'`, and `multiRow`/`multiCol` (whether the selection has inside lines). |
| `getCellFormat()` | Formatting of the active cell (font, fill, alignment, wrap, indent, `rotation` as the file's `textRotation`, number format code, merged). |
| `merge('center' \| 'across' \| 'cells')` · `unmerge()` · `mergeLosesData()` | Merge cells (only the upper-left value is kept, like Excel). |
| `insertCells('down' \| 'right' \| 'rows' \| 'cols')` · `deleteCells('up' \| 'left' \| 'rows' \| 'cols')` · `selectionLines()` | Insert or delete cells, whole rows or whole columns at the selection (formulas, names, formats, conditional formats and validations follow, as Excel). Returns `null` when done, or a `LinesRefusal` (`'offSheet'`, `'array'`, `'merge'`, `'table'`, `'object'`, `'filter'`, `'noSheet'`, `'error'`) when it would break something the editor cannot move yet; nothing changes then. `selectionLines()` says whether whole rows or columns are selected. |
| `sort(keys, { header, range })` · `sortQuick(descending?)` · `removeDuplicates(cols, { header, range })` · `currentRegion()` | Sort rows by up to any number of columns, as Excel (numbers, text ignoring case, logicals, errors; blanks last; ties keep their order; formulas follow their rows), and Remove Duplicates. Without `range`, the block around the active cell. Return `null` (or `{ removed, remaining }`) when done, or a `SortRefusal` (`'empty'`, `'merge'`, `'array'`, `'table'`, `'object'`, `'hidden'`, `'noSheet'`, `'error'`); nothing changes then. |
| `getValidationState()` · `setValidation(rule)` · `clearValidation()` · `validationList(col, row)` · `validationPrompt(col, row)` | Data Validation: `setValidation` sets a `SheetValidation` (`kind`, `operator`, `source1`/`source2` typed in the workbook's formula language, the dropdown, blank, input message and error alert options) on the selection, whose cells leave any other validation first; one undo step. Returns `'ok'`, `'same'` or a `ValidationRefusal` (`'noSheet'`, `'locked'`, `'bad'`, `'source1'`, `'source2'`, `'order'`, `'listTooLong'`, `'listComma'`, `'tooLong'`, `'error'`). `getValidationState()` reads the active cell's rule and whether the selection holds several (`mixed`), one only in part (`partial`) or one this editor does not change (`locked`). Typing in a cell runs its rule as Excel does (the `us-validation-alert` event), and a refused value keeps the editor open: clicks and commands wait until it is fixed or cancelled. |
| `toggleFilter()` · `filterRange` · `filterItems(col)` · `setFilter(col, values \| null, blanks?)` · `setFilterExcept(col, excluded, blanks?)` · `clearFilters()` · `reapplyFilter()` · `sortFilterColumn(col, descending?)` | The AutoFilter: arrows on the header row, value lists per column (rows that fail are hidden and the criteria saved in the file). A click on an arrow fires `us-filter-menu` (`{ col, x, y }`); the bars open the filter menu. |
| `getSheetStates()` · `getTabColors()` · `renameSheet(i, name)` · `deleteSheet(i)` · `moveSheet(i, to)` · `setSheetHidden(i, hidden)` · `setTabColor(i, color \| null)` | Sheet tabs, as Excel: a rename rewrites every formula, name, link and chart that names the sheet; a delete turns references to it into `#REF!` and removes its parts. Not undoable (as in Excel); unsaved edits stay. Return a `SheetTabResult`: `'ok'`, or `'badName'`, `'taken'`, `'lastVisible'`, `'pivot'`, `'protected'`, `'noSheet'`, `'error'` (nothing changes). `getSheetStates()` gives `SheetVisibility` per sheet (`'visible'`, `'hidden'`, `'veryHidden'`). |
| `freezePanes(cols?, rows?)` · `frozenPanes` | Freeze panes (no arguments: at the active cell; `0, 0` unfreezes). |
| `showGridlines` | Gridlines on the active sheet (saved). |
| `columnWidth(col?)` · `setColumnWidth(w)` · `rowHeightPt(row?)` · `setRowHeight(pt)` · `autofitColumns()` · `autofitRows()` · `setHidden('cols' \| 'rows', hidden)` | Sizes (column width in characters, as Excel shows it; row height in points) and hide/unhide for the selection. |
| `find(query, opts)` · `replace(query, text, opts)` · `replaceAll(query, text, opts)` | Find (moves to the next match), Replace, Replace All (count). Options: `matchCase`, `wholeCell`, `lookIn: 'formulas' \| 'values'`, `allSheets`, `backwards`. |
| `autoSum(fn)` · `insertFunction(name)` · `getFunctionNames()` · `recalculate()` | AutoSum (`SUM`, `AVERAGE`, `COUNT`, `MAX`, `MIN`), Insert Function, Calculate Now. |
| `selectionStats()` | `{ cells, count, numericCount, sum, average, min, max }` of the selection. |
| `getProperties()` | Title, author, dates and application from docProps, and the sheet names. |
| `attachFormulaBar(input)` | Adds function autocomplete to your formula-bar `<input>`; returns a detach function. |
| `renderRegionToCanvas(sheet, canvas, cols, rows)` | Draws a range at 100% (no headers) — e.g. to export a PNG. |
| `drawingsReady(): Promise<void>` | Resolves when fonts, images and drawings are ready. |
| `use(plugin)` · `unuse(id)` · `setNotice(el, opts)` | Plugins and the notice band (see [Built-in bars](#built-in-bars)). |

A minimal formula bar of your own (the built-in one does this):

```js
const bar = document.querySelector('#formula');
sheet.attachFormulaBar(bar);
sheet.addEventListener('us-selection', () => { bar.value = sheet.activeCellEditText; });
bar.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') sheet.setActiveCellText(bar.value);
});
```

## Events

| Event | `detail` | When |
|---|---|---|
| `us-selection` | `{ ref, range, display, formula, edit, ghost }` | The selected cell, range or sheet changed (also after edits). `ghost` = part of a spilled array. |
| `us-edit` | `{ ref, text }` | A cell was written. |
| `us-change` | `{ kind }` | The workbook changed (edit, format, resize, merge, view, undo…) — once per task. |
| `us-load` | `{ reload }` | A workbook is being loaded (`loadXlsx`, `newWorkbook`). |
| `us-text-recovered` | `{ parts }` | Just before `us-ready`: the workbook had damaged text (an XML part that is not valid UTF-8), read with U+FFFD for the bytes that could not be decoded (Word and System.Xml refuse such a file). The notice band shows the recovery notice unless the host has its own notice there; `sheet.recovered` / `sheet.recoveredParts` say the same. |
| `us-ready` | — | The loaded workbook is open in the engine (`ready` resolved). |
| `us-error` | `{ code, message }` | Something failed: `no-webassembly`, `open` (the workbook could not be opened), `engine` (the engine stopped; open the workbook again), `command` (one operation failed and changed nothing). |
| `us-link-click` | `{ ref, address, location }` | Cancelable: a hyperlink was clicked. Not cancelled, an `http:`, `https:` or `mailto:` address opens in a new window and an internal location selects its sheet and cell; other schemes open only if the page handles the event. |
| `us-protected` | `{ op }` | The protection of the sheet refused a change (a locked cell, or an action its boxes forbid); nothing changed. |
| `us-entry-error` | `{ message }` | Input was refused (invalid formula, part of an array) — Excel's message, in the formula language. |
| `us-zoom` | `{ zoom }` | Zoom changed. |
| `us-theme-change` | `{ theme }` | The effective light/dark theme changed. |
| `us-save-request` · `us-open-request` | `{ saveAs, format }` · `{}` | Cancelable: the bars are about to save/open (see [Host integration](#host-integration)). |
| `us-file-drop` | `{ files }` | Cancelable: files were dropped on the element (with `topbar`). |

## Fonts

The default font of a workbook (Aptos Narrow, Calibri…) defines the column
widths, so it matters. Families resolve, in order: fonts the browser can see
by name (installed or declared with `@font-face`) → **metric-compatible open
substitutes** from the folder given to `FontResolver` (Calibri → Carlito,
Cambria → Caladea, Arial → Liberation Sans, Times New Roman → Liberation
Serif, Courier New → Liberation Mono) → Liberation Sans. Those fonts come in
`@universal-office/fonts`, installed with this package: serve its folder
and point `FontResolver.shared().configure({ baseUrl })` at it. The PDF
export uses the workbook's Normal font when its file is available, otherwise
Liberation Sans.

Text in a script the cell's font lacks is drawn as Excel draws it: with
Excel's fallback font of that script (MS Gothic or Yu Gothic for Japanese and
Chinese, Malgun Gothic for Korean, Arial or Times New Roman for Arabic and
Hebrew, Tahoma for Thai, Nirmala UI for the Indic scripts…) and, without that
font, with its **open substitute** (Noto Sans JP, Noto Sans Arabic, Noto Sans
Thai, Noto Sans Devanagari…), on screen and in the PDF. The non-CJK
substitutes are in `@universal-office/fonts`; the CJK ones come in
slices from `@universal-office/fonts-cjk` (optional, installed by the host), read from `<fonts>/cjk/` or,
when it is not there, from the sibling `../fonts-cjk/` folder (the npm
layout). Nothing is downloaded for them until text needs them: on screen the
browser fetches only the faces and the slices of the text it draws (the slice
table `cjk-slices.bin` first, once); the PDF export fetches the ones its text
asks for. Without them, that text keeps the browser's own fallback on screen
and the missing glyph in the PDF.

## Keyboard and mouse

Arrows move (leaving merged cells by their edge), Shift+arrows extend the
selection, Ctrl+arrows jump to the edge of the data, Home · End go to the
first and last column, Ctrl+Home · Ctrl+End to A1 and the last used cell,
PageUp · PageDown move 10 rows, Tab · Shift+Tab move sideways, Ctrl+A selects
all, Ctrl+Space · Shift+Space the column · row, Ctrl+PageUp · Ctrl+PageDown
switch sheets. Typing starts editing, F2 or Enter edit the current content,
Delete · Backspace clear the selection, Ctrl+Z · Ctrl+Y undo and redo,
Ctrl+C · Ctrl+X · Ctrl+V copy, cut and paste. While editing: Enter commits and
moves down, Tab · Shift+Tab commit and move sideways, Escape cancels.
Click and drag (or Shift+click) select a range; click a column letter or row
number to select it (drag for several); the corner selects all. Wheel
scrolls (Shift for horizontal); drag a header border to resize, double-click
it to autofit; double-click a cell to edit; hover a red-cornered cell to read
its comment.

With `topbar`, Excel's shortcuts for the bar commands: Ctrl+O open, Ctrl+S
save, F12 save as, Ctrl+P print, Ctrl+F find, Ctrl+H replace, Ctrl+G · F5 go
to, Ctrl+B · I · U · 5 bold, italic, underline, strikethrough, Ctrl+1 Format
Cells, Ctrl+D · Ctrl+R fill down/right, Alt+= AutoSum, Shift+F3 insert
function, F9 calculate, Shift+F11 insert sheet, Ctrl+9 · Ctrl+0 hide rows ·
columns, Ctrl+Shift+9 unhide rows, Ctrl+Shift+1 · 2 · 3 · 4 · 5 · 6 number,
time, date, currency, percent, scientific formats, Ctrl+Shift+` General,
Ctrl+Shift+7 outside borders, Ctrl+Shift+- no border (keys by position, so
they work on any keyboard layout). Help › Keyboard shortcuts lists them all.

## Current limitations

Not yet available (and so not in the bars): inserting charts, images, shapes,
comments and hyperlinks; editing conditional formatting and cell styles;
copying sheets; page breaks, the header and footer presets and a different
first or odd and even page header in Page Setup; right-to-left editing (right-to-left sheets are drawn only by
`renderRegionToCanvas`); hiding the row and column headings.

## License

[MPL-2.0](https://www.mozilla.org/MPL/2.0/) (`LICENSE`). The minified code and the WebAssembly modules are built from the source at
[github.com/erichideyuki/universal-office](https://github.com/erichideyuki/universal-office),
tag `v` + the package's version. Using the package does not change the license of
your application; changed files of Universal Office stay under the MPL-2.0.

The painted ribbon (`chunks/uui-web.wasm` and its JavaScript) is [universal-ui](https://github.com/erichideyuki/universal-ui), also
MPL-2.0: `licenses/universal-ui/` has its license, the notices of the third-party code in it and, in `vendor.json`, the commit it was
built from.

The fonts (`@universal-office/fonts`) are under the SIL OFL 1.1
and the Apache License 2.0.
