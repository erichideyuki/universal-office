# Site assets

Static assets for the documentation site. Most are hand-written
(`style.css`), but a few are **generated / copied** build artifacts used by the
live demos on `docs/write/examples.html`:

## Live bundles (generated): `universal-office.js`, `universal-sheet.js`, `universal-slides.js`

The three web components on the Rust engine (0.10: the only engine), one minified file each, used by `live.html`,
`live-sheet.html`, `live-slides.html` and `docs/write/examples.html`:

- `universal-office.js` — `<universal-write>` and `<universal-write-diff>`, plus the API used by the examples
  (`createMentionPlugin`, `diffDocx`) on `window.UniversalOffice`, and the `@universal-material/web` button +
  icon-button the demos use. Built from `write/packages/editor/demo/site-live.ts`.
- `universal-sheet.js` — `<universal-sheet>` (`sheet/packages/sheet/src/index.ts`).
- `universal-slides.js` — `<universal-slides>` (`slides/packages/slides/src/index.ts`).

Each bundle loads its engine modules from this folder (`new URL('<name>.wasm', import.meta.url)`):
`uo-write-editor.wasm`, `uo-write.wasm`, `uo-doc.wasm`, `uo-compare.wasm`; `uo-sheet-editor.wasm`, `uo-xls.wasm`,
`uo-sheet-export.wasm`; `uo-slides.wasm`, `uo-slides-editor.wasm`, `uo-slides-ppt.wasm`, `uo-slides-export.wasm`.
The modules are build outputs (`core/target/pkg-wasm`) and are **not versioned** (`.gitignore` here): the bundle
builds copy them here for a local preview, and `tools/site/build-dist.mjs` copies them into the published site (the
Pages workflow builds them first). `engine-modules.json` (versioned, written by the bundle builds) lists the modules
of each bundle with a digest of their export names; `build-dist` refuses a module whose exports changed since the
bundle was built — then rebuild the bundles:

The bundle build of `universal-office.js` also writes `uo-pdf-worker.js` here (gate W5: the Web Worker that writes the PDF,
started by URL next to the bundle; `tools/lib/pdf-worker.mjs`). It is a JavaScript build output of this tree like the bundle,
so it is **versioned** with it (`build-dist` copies the tracked files).

```bash
npm --prefix write/packages/editor run build:site-live
npm --prefix sheet/packages/sheet run build:site-live
npm --prefix slides/packages/slides run build:site-live
```

(`UO_TOOLS_ROOT=<checkout with node_modules>` in a worktree without them; where the modules come from:
`tools/lib/engine-wasm.mjs`.)

## `fonts/` (partly versioned)

The editor fetches its fonts at runtime via the `fonts="/assets/fonts"`
attribute. Only open fonts are versioned here: Liberation Sans (the required
default font, four variants, `LICENSE-liberation.txt`) and the advance-width
JSON tables (metrics only) of Aptos and Calibri. The Aptos and Calibri TTFs
themselves are proprietary and are **never** committed: `npm run fonts:sync`
copies them from the fonts installed on the machine (they are in
`.gitignore`), together with the other open substitutes (Carlito, Caladea,
Liberation Serif/Mono). Without them the demos fall back to the open fonts.

## `downloads.js` (hand-written)

The downloads of the desktop app, Universal Office (Beta), which ships Universal Write, Sheet and Slides
together — so ONE set of installers. It is the **one place** with their links, and fills two kinds of
markup: the landing's panel (`<div class="get" data-download-panel>`, in `index.html` #download: the
version, a primary button for the visitor's OS — hidden on a phone, where "Try it live" is the main
action —, every file per platform, the release page, and the "Try it live" editor menu), and the compact
badges of the documentation pages (`<div class="downloads" data-downloads="write|sheet|slides">`). A
store that is not published yet (`url: null`) shows as "soon", not as a link. The deployed site points
every link at the release going out with it: the site build sets `VERSION` (`build-dist --release`,
`tools/lib/release-links.mjs`). Styles: `.get`, `.platforms`, `.live-pick` and `.dl-badge` in `style.css`.

## `analytics.js` (hand-written)

Page views of the published site with [GoatCounter](https://www.goatcounter.com) — no cookies, no personal data,
so no consent banner. Every page loads it next to `theme.js` (the generated documentation pages through
`tools/site/gen-docs.mjs`); it only loads the counter (`gc.zgo.at/count.js`, site code `universaloffice`,
dashboard `https://universaloffice.goatcounter.com`) when the page is on universaloffice.org, so local copies,
previews, screenshots and tests are never counted. A new page loads it too.

## Icons

`browsers/`: the logos of the browsers the editors were tested in (the landing's "Tested in the browsers
you use"), unmodified SVGs from [alrra/browser-logos](https://github.com/alrra/browser-logos) (MIT; the
license and the origin are in `browsers/LICENSE.txt`). The logos stay trademarks of their owners and are
used only to name the tested browsers. Each card's device icons are Material Symbols Rounded (Apache 2.0),
inline in `index.html`.


The demo button icons are **inline Material Symbols SVGs** (Rounded, 400 weight)
embedded directly in `docs/write/examples.html` — no icon font is shipped. They
were pulled from `@material-symbols/svg-400/rounded/<name>.svg` and styled by the
`.micon` class (`fill: currentColor`).

## `samples/` (copied)

Small sample documents for the live demos:

- `demo.docx` — the editor demo (from `write/samples/`)
- `rel-v1.docx`, `rel-v2.docx` — the comparison demo (from `write/temp/`)
