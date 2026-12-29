<p align="center">
  <img src="https://raw.githubusercontent.com/erichideyuki/universal-office/main/site/assets/icons/universal-office.svg" width="96" height="96" alt="Universal Office" />
</p>

<h1 align="center">Universal Office</h1>

<p align="center">
  <strong>Document, spreadsheet and presentation editors that open, render and save
  .docx, .xlsx and .pptx the way Microsoft Office does</strong> — as web components,
  as a desktop app and as a .NET library. MPL-2.0 licensed.
</p>

<p align="center">
  <a href="https://universaloffice.org/"><strong>Website &amp; documentation</strong></a> ·
  Try it live: <a href="https://universaloffice.org/live.html">Write</a>,
  <a href="https://universaloffice.org/live-sheet.html">Sheet</a>,
  <a href="https://universaloffice.org/live-slides.html">Slides</a> ·
  <a href="https://universaloffice.org/#download">Download the desktop app (Beta)</a>
</p>

<p align="center">
  <a href="https://github.com/erichideyuki/universal-office/actions/workflows/ci.yml"><img src="https://github.com/erichideyuki/universal-office/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/erichideyuki/universal-office/actions/workflows/publish-packages.yml"><img src="https://github.com/erichideyuki/universal-office/actions/workflows/publish-packages.yml/badge.svg?branch=main" alt="Release" /></a>
  <a href="https://github.com/erichideyuki/universal-office/releases"><img src="https://img.shields.io/github/v/release/erichideyuki/universal-office?include_prereleases&amp;label=desktop%20app" alt="Desktop app release" /></a>
  <a href="https://www.npmjs.com/package/@universal-office/write"><img src="https://img.shields.io/npm/v/@universal-office/write?label=npm" alt="npm" /></a>
  <a href="https://www.nuget.org/packages/UniversalOffice.Docx"><img src="https://img.shields.io/nuget/v/UniversalOffice.Docx?label=NuGet" alt="NuGet" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MPL--2.0-blue" alt="License: MPL-2.0" /></a>
  <a href="https://universaloffice.org/"><img src="https://img.shields.io/badge/docs-universaloffice.org-0a7cff" alt="Documentation" /></a>
  <a href="https://github.com/sponsors/erichideyuki"><img src="https://img.shields.io/badge/Sponsor-%E2%9D%A4-db61a2?logo=githubsponsors&amp;logoColor=white" alt="Sponsor" /></a>
</p>

---

Most editors convert Office files into their own model and back, and the
document comes out different. Universal Office keeps the file as it is: the
data model mirrors OOXML, parts it does not model are saved back byte for
byte, and pages are laid out with the real font metrics — the same line
breaks, page breaks and column widths as Word, Excel and PowerPoint. Every
rule is measured against the reference application, not guessed. One engine,
written in Rust, does the work everywhere: compiled to WebAssembly in the web
components and the desktop app, and as a native library in .NET. The npm
packages, the NuGet packages and the desktop app (Electron) are built from that
same core at the same version — a fix or a newly measured rule lands in all of
them at once, and with the same fonts a document gives the same pages and the
same exports in the browser, on the desktop and on the server.

- **Web components** — one HTML tag per editor, no backend, no Office install.
- **Desktop app (Beta)** — Universal Office for Windows, macOS and Linux, with
  the three editors, offline.
- **.NET library** — edit, sanitize and fill .docx templates, read and edit
  workbooks, and render documents, workbooks and presentations to PDF, HTML or
  Markdown on the server, with the same engine as the editors.

## Universal Write — documents

![Universal Write: typing, formatting, toolbar and status bar](https://raw.githubusercontent.com/erichideyuki/universal-office/main/site/assets/gifs/write.gif)

`<universal-write>` · [`@universal-office/write`](https://www.npmjs.com/package/@universal-office/write)

A .docx editor painted to a canvas with Word's layout: styles, lists, tables,
images, headers and footers, fields, table of contents, comments, track
changes, spell checking, and a compact toolbar or a Word-style ribbon. Opens
.docx, .doc and .odt; saves .docx, .odt, PDF, XPS, HTML and Markdown. Also:
`<universal-document-viewer>` (read-only viewer) and `<universal-write-diff>`
(side-by-side comparison of two .docx).
[Documentation](https://universaloffice.org/docs/write/index.html)

## Universal Sheet — spreadsheets

![Universal Sheet: navigating sheets, editing cells and formulas](https://raw.githubusercontent.com/erichideyuki/universal-office/main/site/assets/gifs/sheet.gif)

`<universal-sheet>` · [`@universal-office/sheet`](https://www.npmjs.com/package/@universal-office/sheet)

An .xlsx editor with the look of Excel: number formats, fonts, borders,
merged cells, conditional formatting, charts and images, and a built-in
formula engine with Excel's functions. Opens .xlsx and .xls; saves .xlsx,
rewriting only what was edited. Optional bars: menus or ribbon, formula bar,
sheet tabs and status bar.
[Documentation](https://universaloffice.org/docs/sheet/index.html)

## Universal Slides — presentations

![Universal Slides: navigating, editing text and presenting](https://raw.githubusercontent.com/erichideyuki/universal-office/main/site/assets/gifs/slides.gif)

`<universal-slides>` · [`@universal-office/slides`](https://www.npmjs.com/package/@universal-office/slides)

A .pptx editor on the same rendering as the viewer: transitions, animations,
slide show and automatic playback, plus editing that goes to the file —
slides, shapes, text, speaker notes — with PowerPoint-style bars. Opens .pptx
and .ppt; saves .pptx; exports PDF, HTML, Markdown and PNG. The read-only
player is `<universal-slides-viewer>`.
[Documentation](https://universaloffice.org/docs/slides/index.html)

## Quick start

### Web

```bash
npm install @universal-office/write
```

```js
import '@universal-office/write'; // registers <universal-write>
```

```html
<universal-write id="editor" src="/document.docx" fonts="/node_modules/@universal-office/fonts"
  topbar bottombar style="display:block; height:100vh"></universal-write>
```

`fonts` points at the folder of `@universal-office/fonts`, installed with
the editor (the open, metric-compatible fonts). `topbar` and `bottombar` add the
built-in bars. To get the file back:

```js
const docx = await document.getElementById('editor').save('docx'); // or 'pdf', 'markdown'
```

The engine is WebAssembly, loaded on demand from the package's `chunks/` folder:
bundlers that understand `new URL(…, import.meta.url)` copy it; otherwise serve
`chunks/*.wasm` next to the code (`Content-Type: application/wasm`) or point
`UniversalWriteElement.configureEngine({ wasm })` at it. `await editor.whenReady()`
(or the `uw-ready` event) tells when the engine is ready and the document open.
Without a bundler, serve the packages as static folders and import
`/vendor/universal-office/write/index.js` by URL — see the
[documentation](https://universaloffice.org/docs/write/index.html).

### .NET

```bash
dotnet add package UniversalOffice.Docx
```

```csharp
using UniversalOffice.DocxLayout;

byte[] pdf = DocxLayoutPipeline.ToPdf(File.ReadAllBytes("report.docx"), SubstituteFontProvider.Shared,
    new LayoutOptions { HyphenationLanguages = ["en", "pt-BR"] });
```

The engine is a native library that comes with the package (`UniversalOffice.Native`:
Windows, Linux — glibc and Alpine's musl — and macOS, x64 and arm64). `SubstituteFontProvider.Shared` uses the fonts embedded in the
document, then the installed ones, then installed metric-compatible open fonts —
on Linux servers, install `fonts-liberation`, `fonts-crosextra-carlito` and
`fonts-crosextra-caladea` (and `fonts-dejavu-core` for the bullets and symbols of Wingdings and Symbol). Workbooks and presentations: `UniversalOffice.Xlsx`
(`XlsxWorkbook`, `XlsxExport`) and `UniversalOffice.Pptx` (`PptxPdf`, `PptxExport`,
`PptxDeck`).

## Browser support

The editors, the documentation site and the phone layout were tested on real
browsers (BrowserStack, October 2026): typing, formatting, menus, the context
menu, comparison and the light and dark themes.

<p>
  <img src="https://img.shields.io/badge/Chrome-152-4285F4?logo=googlechrome&amp;logoColor=white" alt="Chrome 152" />
  <img src="https://img.shields.io/badge/Edge-156-0078D7?logo=microsoftedge&amp;logoColor=white" alt="Edge 156" />
  <img src="https://img.shields.io/badge/Firefox-159-FF7139?logo=firefoxbrowser&amp;logoColor=white" alt="Firefox 159" />
  <img src="https://img.shields.io/badge/Safari-27-006CFF?logo=safari&amp;logoColor=white" alt="Safari 27" />
  <img src="https://img.shields.io/badge/Safari_iOS-27-000000?logo=apple&amp;logoColor=white" alt="Safari on iOS 27" />
  <img src="https://img.shields.io/badge/Chrome_on_Android-152-3DDC84?logo=android&amp;logoColor=white" alt="Chrome 152 on Android" />
</p>

| Browser | Version tested | Platform |
|---|---|---|
| Chrome | 152 | Windows |
| Microsoft Edge | 156 | Windows |
| Firefox | 159 | Windows |
| Safari | 27 | macOS 27 |
| Safari | iOS 27 | iPhone 18 Pro |
| Chrome | 152 | Android 17 (Pixel 11) |

Any current evergreen browser with custom elements, shadow DOM, ES2022,
`<canvas>` and **WebAssembly** should work (without WebAssembly the components
show an error message and fire an engine-error event); on phones the editors
switch to a one-bar layout like Google's mobile apps (below 600px). A page with
a strict Content Security Policy must allow compiling WebAssembly:
`script-src 'self' 'wasm-unsafe-eval'` (Safari 15 needs `'unsafe-eval'`; see
[Content Security Policy](write/packages/viewer/README.md#content-security-policy)).

## Packages

| npm | | What it is |
|---|---|---|
| [`@universal-office/write`](https://www.npmjs.com/package/@universal-office/write) | [![npm](https://img.shields.io/npm/v/@universal-office/write?label=)](https://www.npmjs.com/package/@universal-office/write) | `<universal-write>`, the .docx editor (the `./viewer` entry registers only the viewer) |
| [`@universal-office/document-viewer`](https://www.npmjs.com/package/@universal-office/document-viewer) | [![npm](https://img.shields.io/npm/v/@universal-office/document-viewer?label=)](https://www.npmjs.com/package/@universal-office/document-viewer) | `<universal-document-viewer>`, read-only viewer for .docx and .doc |
| [`@universal-office/compare`](https://www.npmjs.com/package/@universal-office/compare) | [![npm](https://img.shields.io/npm/v/@universal-office/compare?label=)](https://www.npmjs.com/package/@universal-office/compare) | `<universal-write-diff>` and `compareDocx`/`diffDocx` for .docx |
| [`@universal-office/sheet`](https://www.npmjs.com/package/@universal-office/sheet) | [![npm](https://img.shields.io/npm/v/@universal-office/sheet?label=)](https://www.npmjs.com/package/@universal-office/sheet) | `<universal-sheet>`, the .xlsx editor |
| [`@universal-office/slides`](https://www.npmjs.com/package/@universal-office/slides) | [![npm](https://img.shields.io/npm/v/@universal-office/slides?label=)](https://www.npmjs.com/package/@universal-office/slides) | `<universal-slides>`, the .pptx editor |
| [`@universal-office/slides-viewer`](https://www.npmjs.com/package/@universal-office/slides-viewer) | [![npm](https://img.shields.io/npm/v/@universal-office/slides-viewer?label=)](https://www.npmjs.com/package/@universal-office/slides-viewer) | `<universal-slides-viewer>`, player for .pptx and .ppt |
| [`@universal-office/fonts`](https://www.npmjs.com/package/@universal-office/fonts) | [![npm](https://img.shields.io/npm/v/@universal-office/fonts?label=)](https://www.npmjs.com/package/@universal-office/fonts) | Open metric-compatible fonts (Liberation, Carlito, Caladea) used by all components |
| [`@universal-office/spellcheck`](https://www.npmjs.com/package/@universal-office/spellcheck) | [![npm](https://img.shields.io/npm/v/@universal-office/spellcheck?label=)](https://www.npmjs.com/package/@universal-office/spellcheck) | Optional spell checking engine: Hunspell in WebAssembly |
| [`@universal-office/dictionary-pt-br`](https://www.npmjs.com/package/@universal-office/dictionary-pt-br) | [![npm](https://img.shields.io/npm/v/@universal-office/dictionary-pt-br?label=)](https://www.npmjs.com/package/@universal-office/dictionary-pt-br) | Brazilian Portuguese dictionary (VERO) |
| [`@universal-office/dictionary-en-us`](https://www.npmjs.com/package/@universal-office/dictionary-en-us) | [![npm](https://img.shields.io/npm/v/@universal-office/dictionary-en-us?label=)](https://www.npmjs.com/package/@universal-office/dictionary-en-us) | American English dictionary (SCOWL) |
| [`@universal-office/dictionary-es`](https://www.npmjs.com/package/@universal-office/dictionary-es) | [![npm](https://img.shields.io/npm/v/@universal-office/dictionary-es?label=)](https://www.npmjs.com/package/@universal-office/dictionary-es) | Spanish dictionary (RLA-ES), for every variant of Spanish |
| [`@universal-office/converter`](https://www.npmjs.com/package/@universal-office/converter) | [![npm](https://img.shields.io/npm/v/@universal-office/converter?label=)](https://www.npmjs.com/package/@universal-office/converter) | DOCX, XLSX, PPTX and PDF to HTML, PDF or Markdown, in the browser and in Node.js |

| NuGet | | What it is |
|---|---|---|
| [`UniversalOffice.Docx`](https://www.nuget.org/packages/UniversalOffice.Docx) | [![NuGet](https://img.shields.io/nuget/v/UniversalOffice.Docx?label=)](https://www.nuget.org/packages/UniversalOffice.Docx) | Word documents: lossless editing, sanitizing, templates, .docx/.doc to PDF, .doc to .docx, Markdown and HTML, comparison |
| [`UniversalOffice.Xlsx`](https://www.nuget.org/packages/UniversalOffice.Xlsx) | [![NuGet](https://img.shields.io/nuget/v/UniversalOffice.Xlsx?label=)](https://www.nuget.org/packages/UniversalOffice.Xlsx) | Excel workbooks: read, edit with Excel's entry rules, recalculate, save; .xls to .xlsx; CSV, ODS, HTML, Markdown and PDF |
| [`UniversalOffice.Pptx`](https://www.nuget.org/packages/UniversalOffice.Pptx) | [![NuGet](https://img.shields.io/nuget/v/UniversalOffice.Pptx?label=)](https://www.nuget.org/packages/UniversalOffice.Pptx) | PowerPoint presentations: PDF, Markdown and HTML, notes, .ppt to .pptx |
| [`UniversalOffice.Converter`](https://www.nuget.org/packages/UniversalOffice.Converter) | [![NuGet](https://img.shields.io/nuget/v/UniversalOffice.Converter?label=)](https://www.nuget.org/packages/UniversalOffice.Converter) | DOCX, XLSX, PPTX and PDF to HTML, PDF or Markdown in .NET |

The four are C# facades over the Rust core and always share one version. The native
engine of every runtime is the package `UniversalOffice.Native`, which each of them brings
at the same exact version (no need to reference it). `UniversalOffice.Core` (0.9) is
discontinued: since 0.10 the engine lives in that native library (see the
[changelog](CHANGELOG.md)).

## Desktop app (Beta)

**Universal Office (Beta)** is one app with the three editors — Universal
Write, Universal Sheet and Universal Slides — each with its own shortcut,
icon and welcome window (new, open, recent files, language). Files opened from
the system go to the editor of their extension. It works offline: the open
fonts ship with it and the system fonts (such as Calibri) are read from the
machine.

- **Windows** (installer), **macOS** (dmg, Apple Silicon and Intel) and
  **Linux** (AppImage, deb, rpm, tar.gz and Snap; Flathub planned)
- [Download for Windows, macOS and Linux](https://universaloffice.org/#download) (the latest release)
  · [all releases](https://github.com/erichideyuki/universal-office/releases)

The builds are not signed yet, so SmartScreen and Gatekeeper warn on install.

## Languages and spell checking

The interface of every component and of the desktop app is in **English,
Portuguese and Spanish**: the `lang` attribute (`en`, `pt`, `es`, any region)
picks it, otherwise the browser's language does. Keyboard shortcuts are the
same in all languages.

Spell checking in `<universal-write>` runs Hunspell in a Web Worker with open
LibreOffice dictionaries — Brazilian Portuguese, American English and Spanish
— chosen by the language of each run of text. Engine and dictionaries are
separate, optional packages, downloaded only when a text in that language
appears; the squiggles are drawn on screen only, never in the PDF or print.

## Contributing / Development

Repository layout, build, tests and the desktop app: [docs/development.md](docs/development.md).
Repository rules: [CLAUDE.md](CLAUDE.md). Publishing to npm and
NuGet: [docs/publishing.md](docs/publishing.md). What changed in each version:
[CHANGELOG.md](CHANGELOG.md). Bugs and questions:
[issues](https://github.com/erichideyuki/universal-office/issues).

## Support the project

Universal Office is free and open source (MPL-2.0). If it saves you time or powers your
product, please consider
[sponsoring its development on GitHub Sponsors](https://github.com/sponsors/erichideyuki) ❤

## License

[MPL-2.0](LICENSE) © Eric Kono. You can use Universal Office in any product,
closed source included; the files of Universal Office that you change and
distribute stay under the MPL-2.0. The npm and NuGet packages and the desktop app
are built from this repository: the source of a version is its tag, `v<version>`.
Versions up to 0.12.0 were published under the MIT License, and what was obtained
under it stays under it.

> This Source Code Form is subject to the terms of the Mozilla Public License,
> v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain
> one at https://mozilla.org/MPL/2.0/.

This notice is for every file of the repository that has none of its own, except
third-party code and data, which keep their licenses and notices.

Third-party data keeps its own license, shipped
inside each package: the fonts (SIL OFL 1.1 and Apache 2.0), Hunspell (MPL
1.1) and the dictionaries (MPL 1.1, the SCOWL license and, for Spanish, GPL 3+ /
LGPL 3+ / MPL 1.1+ at your choice).

Microsoft, Word, Excel and PowerPoint are trademarks of Microsoft Corporation.
Universal Office is not affiliated with Microsoft.
