# @universal-office/converter

Convert DOCX, XLSX, PPTX and PDF bytes to HTML, PDF or Markdown in Node.js and
browsers, without Microsoft Office. Part of [Universal Office](https://universaloffice.org/):
the same conversions as the export menus of `<universal-write>`, `<universal-sheet>`
and `<universal-slides>` — the same Rust engine, compiled to WebAssembly — as a
standalone library.

| Input | HTML | PDF | Markdown |
| --- | --- | --- | --- |
| DOCX | yes | yes (the full page layout) | yes |
| XLSX | yes | yes (paginated as Excel prints) | yes |
| PPTX | yes | yes (as PowerPoint saves PDF) | yes |
| PDF | text-based HTML | identity | text-based Markdown |

```bash
npm install @universal-office/converter
```

```ts
import { convert } from '@universal-office/converter';

const markdown = await convert(bytes, { to: 'markdown' });
const html = await convert(bytes, { to: 'html' });
const pdf = await convert(bytes, { to: 'pdf' });
```

`bytes` is a `Uint8Array`, an `ArrayBuffer` or a Node.js `Buffer`. The source format
is detected from the file contents; pass `from` to override it. Every function is
asynchronous.

WebAssembly is required (Node.js 20 or later, and every current browser). The
engine is three modules in the package's `chunks/` folder — `uo-docx-export.wasm`,
`uo-sheet-export.wasm`, `uo-slides-export.wasm` — each loaded the first time a
format needs it; every conversion runs in a fresh instance, so a large file does
not keep its memory afterwards. Reading PDF input uses
[`pdfjs-dist`](https://www.npmjs.com/package/pdfjs-dist), loaded only when a PDF is
converted.

**One engine everywhere.** This package runs the Universal Office core, written in Rust and compiled to
WebAssembly. The other npm packages, the .NET packages on NuGet (the same core as a native library) and the desktop
app (Electron) are built from the same code at the same version: with the same fonts, a document gives the same
pages and the same exports in each.

## Fonts for PDF output

PDF output embeds TrueType fonts. The open, metric-compatible fonts of
[`@universal-office/fonts`](https://www.npmjs.com/package/@universal-office/fonts)
(Liberation Sans/Serif/Mono, Carlito for Calibri, Caladea for Cambria) are a
dependency of this package:

- **Node.js** reads them from the installed `@universal-office/fonts`; nothing to configure.
- **Browsers** need their URL: serve the `@universal-office/fonts` folder and call
  `configureConverter({ fonts: '/assets/fonts/' })` once.

A DOCX takes the fonts it needs from that folder on demand; an XLSX or PPTX PDF
takes all of them. Your own fonts go in the options and are used first:

```ts
import { configureConverter, docxToPdf } from '@universal-office/converter';

configureConverter({ fonts: new URL('/assets/fonts/', location.href) });   // browsers
const pdf = await docxToPdf(bytes, {
  fonts: [{ bytes: calibriRegular }, { bytes: calibriBold }],   // family and style read from the files
});
```

A face is `{ bytes, family?, bold?, italic? }`. Each run of text takes the face of
its family, else the family's metric-compatible substitute (Calibri → Carlito,
Cambria → Caladea, Arial → Liberation Sans, Times New Roman → Liberation Serif…),
else Word's or the format's fallback. `openFonts: false` uses only the faces you
pass (the first one is then the last fallback).

## Where the modules are

The package resolves its modules with `new URL('./chunks/…', import.meta.url)`,
which Node.js and the bundlers that understand that pattern (Vite, webpack 5,
esbuild with a copy step, Parcel) handle. Otherwise copy `chunks/*.wasm` next to
your assets and say where:

```ts
configureConverter({ wasm: '/assets/converter/' });                    // a folder
configureConverter({ wasm: { docx: docxWasmBytes, xlsx: '…', pptx: '…' } });   // or one source per module
```

## Per-format functions

Each pair is also exported as a function, with typed options:
`docxToHtml`, `docxToMarkdown`, `docxToPdf`, `xlsxToHtml`, `xlsxToMarkdown`,
`xlsxToPdf`, `pptxToHtml`, `pptxToMarkdown`, `pptxToPdf`, `pdfToHtml`,
`pdfToMarkdown`, plus `detectFormat(bytes)`.

- DOCX: `images` (`'data'` or `'omit'`), `title`, `fullDocument` (HTML); for the PDF
  `fonts`, `openFonts`, `compress`, `now` (the clock of date fields), `hyphenation`.
- XLSX: `sheet` (index or name; default every visible sheet), `locale` (the display
  locale of numbers and dates; default pt-BR), `fullDocument` (HTML); for the PDF
  `fonts`, `pagination` (`'excel'`, the default, or `'converter'`: one A4 grid per
  sheet, as 0.9), `marginPt`, `fileName` and `now` (headers and footers), `defaultPaper`,
  `maxPages`.
- PPTX: `images`, `fullDocument` (HTML); for the PDF `fonts`, `compress`.
- Every Office format: `trusted` (input you trust: the engine's default limits
  instead of the caps for untrusted uploads), `signal` (an `AbortSignal`).
- Every PDF: `signal` and `monitor`, the pattern of the web platform. An aborted `signal` rejects with
  `signal.reason` (at once when it is already aborted; an `AbortError` by default, a `TimeoutError` from
  `AbortSignal.timeout(ms)`). `monitor(m)` is called once, synchronously, with an `EventTarget` that dispatches
  `progress` events (`loaded` = pages written, `total` = pages). `docxToPdf` writes the pages one by one on the calling
  thread, giving the event loop a turn every few milliseconds: the abort stops it between two pages, and `progress` comes
  after each page. The XLSX and PPTX PDFs are one engine call: the abort rejects at once (the call finishes in the
  background and its result is dropped) and `monitor` gets one event at the end. In Node.js, run long conversions in a
  `worker_threads` Worker to keep the main thread free.

Errors from the engine carry a `status` (3 unreadable, 5 invalid argument, 6 no
such sheet, 7 a limit, 13 no font for a PDF…) and are exported as
`DocxExportError`, `SheetExportError` and `SlidesExportError`.

## Adding formats

`convert` uses a registry of source/target pairs. Create your own with
`createOfficeConverter()` and add pairs with `register(source, target, handler)`:

```ts
import { createOfficeConverter } from '@universal-office/converter';

const converter = createOfficeConverter()
  .register('docx', 'txt', async (input) => (await converter.convert(input, { to: 'markdown' })).replace(/[#*_`]/g, ''));

const text = await converter.convert(bytes, { to: 'txt' });
```

## Upgrading from 0.9

0.10 runs the Office formats on the Rust engine of the components. The
per-format functions are now `async`; `docxModelToHtml`, `docxModelToMarkdown`
and the `DocxExportModel` type are gone (convert the bytes); the DOCX HTML classes
are `uw-…` (they were `wn-…`); `docxToPdf` is the full page layout (no `marginPt`)
and fonts are optional; the XLSX PDF is paginated as Excel prints (pass
`pagination: 'converter'` for the 0.9 grid). The full list is in the
[changelog](https://github.com/erichideyuki/universal-office/blob/main/CHANGELOG.md).

The .NET port is the `UniversalOffice.Converter` NuGet package.

## License

[MPL-2.0](https://www.mozilla.org/MPL/2.0/) (`LICENSE`). The minified code and the WebAssembly modules are built from the source at
[github.com/erichideyuki/universal-office](https://github.com/erichideyuki/universal-office),
tag `v` + the package's version. Using the package does not change the license of
your application; changed files of Universal Office stay under the MPL-2.0.

The engine modules carry the notices of the Rust crates compiled into them in
`licenses/uo-converter-wasm/`.
