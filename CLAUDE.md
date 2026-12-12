# Universal Office — repository rules

## Name, license and what goes into the library

- **Name**: the product is **UniversalOffice** / Universal Office (the folder is
  still called `OfficeNext`, the old name — do not use it in new code, packages
  or docs). npm: scope `@universal-office/*`. .NET: projects, assemblies and namespaces `UniversalOffice.*`,
  the NuGet packages `UniversalOffice.Docx`, `.Xlsx`, `.Pptx`, `.Converter` in `core/dotnet`
  (`UniversalOffice.Core` is discontinued; the old `dotnet/` solution is gone).
- **License**: MIT on EVERYTHING (`LICENSE` at the root, copyright Eric Kono) — no
  paid edition and no non-commercial clause. The only exceptions are
  third-party data, each with its license texts in its own package:
  `@universal-office/font-files` = `OFL-1.1 AND Apache-2.0` (Liberation and
  Carlito OFL, Caladea Apache; also the OFL symbol-font stand-ins Shearwater 1-3, Skein and
  Countersign from open-metric-fonts, which are also compiled into the native library: the NuGet
  `UniversalOffice.Native` is `MIT AND OFL-1.1`, their texts in `licenses/rust/texts/symbol-fonts/`), Hunspell `MPL-1.1 AND MIT` (with the
  emscripten runtime), pt-BR dictionary MPL-1.1, en-US SCOWL license, es
  `GPL-3.0-or-later OR LGPL-3.0-or-later OR MPL-1.1+`, hyphenation patterns
  from hyph-utf8 (notices in `THIRD-PARTY-NOTICES.md`, on npm and on
  NuGet). The third-party notices also cover the Rust crates compiled into the
  engine modules and the native library (`core/licenses`; `licenses/uo-*-wasm/`
  in each npm package, `licenses/rust/` in the Docx NuGet).
- **Nothing consumer-specific in the library**: code that only serves one
  host app (e.g. clickCompliance's conversion of Quill Delta/HTML to .docx)
  stays IN the host. The library offers the generic API
  (in .NET: `DocxBodyWriter`, `DocxRunFormat`, `DocxParagraphFormat`,
  `DocxParagraphProperties`, `DocxParagraphSamples`; in the editor: plugins,
  `formatting-policy`, the `side` slot, `setNotice`, the bar kit).
- **History and publishing**: what changes in each version goes in the root
  `CHANGELOG.md`; the npm and NuGet step-by-step is in `docs/publishing.md`.
- **Repository, site and README**: the repository is
  `https://github.com/erichideyuki/universal-office` (it left the
  `tools-universal` organization). The format converter, which was the
  `tools-universal/office-converter` submodule, now lives in `converter/` (see below). **A version goes out whole, from one
  commit of main, through ONE workflow**: Release (`.github/workflows/publish-packages.yml`). Run by hand from main, it
  BUILDS everything once (engine modules, tests, npm tarballs, NuGet packages, the desktop installers through
  `release-desktop.yml`, the site through `pages.yml`, with every desktop download link pointed at that version's release —
  `tools/lib/release-links.mjs`) and keeps it as run artifacts; pushing the tag `v<version>` on that commit PUBLISHES the
  build without rebuilding: stages the npm packages (`npm stage publish`, approved with 2FA), pushes the NuGet packages,
  creates the draft release, waits for the npm approvals and the NuGet listing, makes the release public and only then
  deploys the site. Nothing else deploys the site or releases the app: a push to main does not, and the tag is pushed only
  after a successful build of its commit, by the maintainer (`docs/publishing.md`). The desktop IDs use the
  project's domain: app ID and Flatpak ID `org.universaloffice.UniversalOffice`
  (Windows AppUserModelIDs `<appId>.write`/`.sheet`/`.slides`). The site is
  `https://universaloffice.org/` (the content of `site/`, in English), deployed to GitHub
  Pages by `.github/workflows/pages.yml` within a release (`dist/site` from `tools/site/build-dist.mjs`). The root
  `README.md` is the public SHOWCASE, in English (products, quick start,
  packages, desktop app, sponsorship); maintenance material (structure,
  commands, the desktop app in detail) lives in `docs/development.md`. All
  `.md` files in the repository are in English.
  `homepage`/`repository`/`bugs`/`funding` of the npm packages come from `PROJECT`
  in `tools/build-pkg.mjs`, and `PackageProjectUrl`/`RepositoryUrl` of the NuGet packages from
  `core/dotnet/Directory.Build.props`. Sponsorship: GitHub Sponsors
  (`https://github.com/sponsors/erichideyuki`, `.github/FUNDING.yml`).
- **GitHub issues in English**: issue titles and bodies (and comments on them) are written in English, like the
  README and the site — the repository is public. Title with the product first (`Write: …`, `Sheet: …`, `Slides: …`),
  body with what is missing, what Word/Excel/PowerPoint does and notes on where it goes in the code; label
  `enhancement` for a feature, `bug` for a defect. Missing features not in the app's backlog become issues (the
  Write's, already listed in `write/BACKLOG.md`, stay there).

## Proprietary fonts: NEVER commit

No proprietary font file goes into the repository — not in a lab, fixture,
demo or site folder, and not through a "temporary" commit. This applies to
any Microsoft/Monotype font (Aptos, Aptos Narrow, Aptos Display,
Calibri, Arial, Segoe, Cambria, Tahoma, Times New Roman…) and to any
commercial font (e.g. Proxima Nova) or font with restricted embedding. The license
embedded in them ("Microsoft supplied font") only allows using them in the product
they came with and embedding them in documents; the font FILE cannot be
redistributed — a private repository is also distribution. Disguised copies
are not allowed either: extracted `.odttf` files, an Office document used as a
container to extract the font, a bundle with the font in base64.

- **Local use** (demos, fidelity labs, PDF tests): `npm run
  fonts:sync` copies the fonts installed on the machine (Windows\Fonts, user
  fonts, the Office 365 CloudFonts cache) to the paths the code
  expects — all in `.gitignore`. Without them, the app falls back to the open substitute
  (Liberation Sans) and the tests use versioned open fonts.
- **Automatic blocking** (by content, not just by name):
  `tools/fonts/check-fonts.mjs`, run by the pre-commit hook
  (`.githooks/`, enabled by `npm run hooks:install` / `npm install` at the root)
  and by CI (`.github/workflows/fonts.yml`). Never work around it with `git add -f`,
  `--no-verify` or by changing the checker so it passes.
- **Open fonts** (OFL, Apache, Ubuntu Font Licence…) may be
  versioned. If the file does not declare its license in a readable way (or is
  EOT/`.fntdata`), record sha256 + license + origin in
  `tools/fonts/allowed-fonts.txt`.
- **Sample documents** (`.pptx`/`.docx`/`.xlsx`) with an EMBEDDED font only
  go in if the license of each font allows embedding (fsType 0/8) — and
  they also have to be listed in `allowed-fonts.txt`. Third-party template decks
  with embedded commercial fonts stay out of the repository.
- Found a proprietary font that is already versioned? Deleting it at the tip is not enough:
  it stays in the history — report it so the history can be rewritten.

## Font resolution: one place only

Write, Sheet and Slides resolve fonts the SAME way. The browser side is `shared/fonts` (`@universal-office/fonts`): the
resolver of the web components (`FontResolver`: host → Local Font Access → embedded → the page's `@font-face` → installed by
name → metric-compatible substitute → Liberation Sans; the Write engine measures and embeds only with the font FILE, so
"installed by name" becomes the substitute, the same on screen and in the PDF), the catalog of substitutes (also the symbol
fonts: Wingdings/Wingdings 2/Wingdings 3/Webdings/Symbol → Shearwater/Shearwater 2/Shearwater 3/Skein/Countersign, OFL, same
codes and advances, drawn through their symbol `cmap`; `tools/fonts/symbols/`; the native library has them compiled in,
uo-fonts feature `symbol-fonts`), the desktop app's
OS font module (`node/system-fonts.cjs`) and the OPEN substitutes (`files/`: Carlito, Caladea, Liberation Serif/Mono —
`npm run fonts:sync` copies them to the demos/site). The engine side is `core/crates/uo-fonts` (sfnt parsing, metrics,
kerning, subsetting, embedding, the hyphenation patterns, the system font index of the native library). Fonts embedded in the
document are read by each format's crate. The "fonts in the file" option is also one: the settings and `COMMON_FONTS` in
`shared/fonts/src/embedding.ts`, the dialog of the two apps in `shared/ui/src/font-embedding-dialog.ts`, the plan and the
writing in the engine (`uo-fonts` `embed`, `uo-docx` `write/fonts`, `uo-pptx` `edit/fonts`); Sheet has none — `.xlsx` does
not store fonts (Excel does not offer it). Measured facts that guide the design: `document.fonts.check` returns `true` for any
family (useless to know whether a font exists); no browser sees the Office font cache (Aptos); only Chromium enumerates and
gives bytes (`queryLocalFonts`, with permission); Firefox private/strict ETP only sees the base system fonts.

## Charts and number formatting: one place only

DrawingML charts (`c:chartSpace`, and the Office 2016 `cx:chartSpace`) are `core/crates/uo-charts`, and the Office number
formatting is `core/crates/uo-numfmt` — Slides and Sheet use the SAME crates; do not reimplement them in the apps. The host
crate gives the parsed XML and its theme colour resolver (clrMap/modifiers of the app); the chart crate does the layout, the
scale and the painting as display-list items (text measured through advance tables). `formatNumeric` of
`@universal-office/sheet` answers from the sheet module. Facts measured in the oracle (PowerPoint 365 pt-BR, the lab's
synthetic charts): an area without `spPr` is transparent in PowerPoint; a line without `c:smooth` is SMOOTH; series past the
6th and the monochromatic styles vary in linear RGB; the short date "m/d/yyyy" follows the locale.

## DrawingML shapes and effects: one place only

The preset shapes (the official definitions), the colour modifiers (`apply_color_mods`: shade/tint in linear RGB — Word too),
the raster effects (shadow, glow, soft edges, reflection), the 3D bevel (light measured in PowerPoint and, for pictures, in
Word), the Office 2010 picture adjustments and the wrap contour are `core/crates/uo-drawingml`; shapes, pictures, tables,
SmartArt and metafiles as a display list for Slides and Sheet drawings are `core/crates/uo-dml-render`. Write, Slides and Sheet
use the same crates and the .NET facades the same native library; do not reimplement them in the apps. `uo-charts` and
`uo-dml-render` still have their own copies of part of the colour math (moving them to `uo-drawingml` is a follow-up). The
frozen TS tables of 0.9 (`core/tests/fixtures/drawingml-ts/`) are test data only.

## Viewer controls: one place only

The control bar of the viewers (`<universal-slides-viewer>`, `<universal-document-viewer>`) is in `shared/ui`
(`@universal-office/ui`, `viewer-controls.ts`): buttons, progress, counter, auto-hide, SVG icons and the CSS. Each viewer
declares only its own items. Model agreed with the user: visible by default; `nocontrols` turns everything off; one boolean
attribute per item (`nodownload`, `nofullscreen`…) — no `controlslist`. Variables `--upv-*`/`--udv-*` falling back to the
common `--uo-*`; `::part()` for the rest. The canvas painters are one per display list, in the engine's JS glue: Write's pages
(editor and viewer) are painted by `core/crates/uo-wasm/js/paint.ts` (`paintItems`), Slides and Sheet by
`core/crates/uo-wasm/js/paint-slides.ts` (`SlidesPainter`); the PDF is written by the engine (`uo-pdf`), never from the canvas.

## Editor bars: one place only

The editor bar framework lives in `shared/ui/src/toolbar`
(`@universal-office/ui`): command registry (label `{ en, pt, es }`, icon,
shortcut, `supports`/`isEnabled`/`isChecked`/`run`), a Google Docs-style COMPACT
bar (menus + a row that collapses by priority — `data-prio`, triggers, "⋮",
"☰") and a Word-style RIBBON (tabs, groups with a launcher, contextual tabs),
menus/submenus (the single engine — do not copy menu.ts/context-menu.ts into the demos),
a dialog on top of the native `<dialog>` (u-dialog hangs on close without an
animation clock), notices, gallery, side panel (`pane.ts`), the RULER (`ruler.ts`:
margins, indents, tab stops, columns/cells, dragging with snapping and the tab
selector — the app only provides the geometry in twips) and the Material Symbols
as SVG (`symbols.ts`, generated by
`shared/ui/tools/extract-symbols.py`). Everything works inside a shadow root
(outside clicks via `composedPath()`). The app only DECLARES commands on top of its own
API and the layouts: Write in `editor/src/chrome-*.ts`, Sheet in
`sheet/packages/sheet/src/chrome-*.ts` and Slides in
`slides/packages/slides/src/chrome-*.ts`, all three wired through the same attributes
(`topbar`, `bottombar`, `toolbar="compact|ribbon"`, compact by default, with the
title above the menus — `titlePlacement` is `'above-menus'` whenever there is a
title, also in the minimal row of `createBarRow`, and `'inline'` only when
requested) and loaded on demand; without the attributes the element
does not mount any bar. All three have the full menus ("Arquivo · Editar ·
Exibir · Inserir · Formatar… · Ajuda" in the Portuguese interface: File · Edit · View ·
Insert · Format… · Help) and the ribbon with the Office tabs; in
Slides the notes pane edits the slide notes (`setSlideNotes`). A command whose API does not exist yet stays hidden
(`supports = typeof editor[m] === 'function'`) — a new workstream only implements the
method. What depends on the host app (the desktop app) comes in through the optional `element.host`
(in Slides, `appHost`, because the viewer already uses `host` for the shadow
root), with the web path as the fallback; the demo only hosts the component. The tests
for the Sheet and Slides bars use Write's fake DOM
(`write/test-support/fake-dom.ts`), so they need Write's `node_modules`.

## Interface language: one place only

The INTERFACE texts of all web components (`<universal-write>`,
`<universal-sheet>`, `<universal-slides>`, the two viewers,
`<universal-write-diff>`, the fonts dialog and the mentions plugin) pick
the language in `shared/ui` (`@universal-office/ui`, `i18n.ts`) — do not reimplement it in the
apps. Languages: English, Portuguese and Spanish (`UiLang = 'en' | 'pt' | 'es'`;
`es`, `es-ES`, `es-419`, `es-MX`… → neutral Spanish with the Office
terminology in Spanish and the "tú" of Microsoft 365). Rule agreed with the user:
English by default; the 1st translated language in `navigator.languages` (pt-* →
Portuguese, es-* → Spanish); the `lang` attribute on the element ITSELF forces it
(`lang` on an ancestor, such as `<html lang>`, does not count; a language without a translation falls
back to English). Each component keeps its own `{ en, pt, es }` table and uses
`pickLabels`/`uiLang`; the tables are `Record<UiLang, …>` (and the helpers
`L`/`tr` require all three texts), so a label without Spanish does not compile — a new
language goes into `UiLang` and the compiler points out the rest. For the OUTSIDE (host
plugins, `Lbl`, `createBarButton`) the label is a `LabelTable` `{ en, pt, es? }`:
`es` is optional and, without it, the Spanish interface shows the English text — do not
make it required, that breaks hosts. Measurements and numbers OF THE
INTERFACE (cm × inches, decimal comma, revision dates) follow
`uiLocale`/`uiDecimal` (pt and es = metric with a comma; en = inches with a
period) — do not compare `lang === 'pt'`. Keyboard shortcuts are the same in
all languages. This is only the interface: numbers, dates and function names in
Sheet follow `formula-locale` (formula error messages too, as in
Excel), which only has pt-BR (oracle) and en-US — there are no Spanish function
names —, and data fidelity is still pt-BR. The Spanish names of
Word's built-in styles (`core/crates/uo-docx/src/data/style_names_es.rs`) and the Spanish watermark
texts are written by hand (there is no es oracle).

## Light/dark: one place only

The light/dark theme of `<universal-write>` and `<universal-document-viewer>`
lives in `shared/ui` (`color-scheme.ts`). Rule agreed with the user: the
component follows the CSS `color-scheme` property of the CONTEXT (inherited from the
page, it crosses the shadow DOM) — it never looks for classes (`u-dark`/`u-light`
from @universal-material only change `color-scheme`). The colors are
`--u-color-*` tokens or `light-dark()`, so switching is CSS only; without `color-scheme`
the browser's applies (`normal` = light) and `light dark` follows the OS. `theme=
"light|dark"` forces it (sets `color-scheme` on the host); `auto`/absent inherits.
The JS that needs the theme (canvas, window controls, the
`uw-theme-change`/`udv-theme-change` event, the `effectiveTheme` getter) uses
`ColorSchemeWatcher`: it probes `light-dark(rgb(0,0,1), rgb(0,0,2))` read through
`getComputedStyle` + a 1 ms transition (`transitionend`) + `matchMedia` +
ResizeObserver (an element with `display:none` does not transition) — measured in
Chromium; no polling and no MutationObserver. The document page stays
white in dark mode (full dark/`setDarkPage` is an option). A SINGLE background (Google
Docs/Drive style): desk, bars, ruler and panels in `--uw-background` /
`--udv-background` (default `--u-color-surface-container-low`).

## Spell checking: one place only

Spell checking for all apps lives in `shared/spell`
(`@universal-office/spell`): Hunspell 1.7.2 in WASM in a Worker, open
LibreOffice dictionaries (pt-BR VERO, en-US SCOWL, es RLA-ES — one `es` for
all variants) loaded on demand, language
by BCP 47 tag (`w:lang`) and a user dictionary stored by the
host. The engine and the dictionaries come from a page registry
(`src/sources.ts`): when published, they are separate and OPTIONAL packages
(`@universal-office/spellcheck`, `@universal-office/dictionary-<id>`), which the
host registers by loader (`registerSpellcheck`/`registerDictionary`) or by
folder (`spellcheck-url`); without them, there is no spell checking. Tests and demos use
`registerBuiltinSources()` (pt-BR, en-US and es; `PUBLISHED_DICTIONARIES` is the
default list for `spellcheck-url`). In Write, text whose language the document does not
state (no `w:lang` on the run, in the styles or in the defaults) is checked in
`spellcheck-default-lang` (default `pt-BR`, `DEFAULT_SPELL_LANG` in
`editor/src/spell.ts`), and `newDocument()` is created in that language
(the engine's blank document, `uo-docx` `read/blank.rs`, writes the `w:lang` of the defaults and
`w:themeFontLang`, like Word with the editing language); the desktop app puts the
interface language there (`es` → `es-ES`). New dictionary: step-by-step in
`shared/spell/src/dicts/README.md`. Rule agreed with the user: ONLY Hunspell, also in
Electron (the desktop app turns off Chromium's spell checker in the Write window:
`webPreferences.spellcheck: false`). In Write, `editor/src/spell.ts` only resolves language/noProof per run and
keeps the errors per paragraph; the underline is an on-screen adornment of the editor (not of
`paintItems` — never in the PDF, in printing or in the viewer). Measured:
nspell cannot load the VERO .aff (more than 5 min and more than 1 GB); the choice and the
numbers are in the package README.

## Desktop app: one place only

`desktop/` is the ONLY Electron app: the Universal Office (Beta) suite, with the
three editors in one executable (one window per document; the extension decides the
editor). What changes from one editor to another is DATA in `desktop/editors.cjs`
(page, extensions, save/export formats, theme, pop-ups, printing,
AppUserModelID); `main.cjs` does windows, files, saving, exporting,
printing, theme and closing once — a new editor or a new format goes into the
profile, not into another `if`; text the user sees lives in `desktop/i18n.cjs`
(pt-BR, en-US, es). `preload.cjs` (sandboxed, does not import local
files) exposes each page's bridge with the names the demo and the component
host already use (`wordnext`, `universalSheet`, `universalSlides`):
renaming breaks both. The interface language belongs to the app (welcome screen and the Language
menu injected through each component's `use()` API) and reaches the editors
through the `lang` attribute, which the preload applies; the editor itself does not store a
language. The icons come from `site/assets/icons` rasterized by Chromium
(`build/gen-icons.mjs`) — do not redraw icons in the app. The editor switch is
`--editor=` (`--app=` is a Chrome switch name; it stays only as an alias; the
snap launchers use `UO_APP`, because snapd does not accept `=`), and
`--new-window` opens a new document. The open fonts ship only once
(`resources/fonts`, served to the three demos); a proprietary font never goes into
the package — the server reads the one installed in the OS (Sheet/Slides) or returns 404
(Write uses the metric substitute). Tests: `npm --prefix desktop run smoke`
(dev, hidden windows) and `smoke:packaged` (the three editors in the packaged
executable, with a 2nd instance). Release: tag `v<version>`
(`desktop/RELEASING.md`).

## Packages: a boundary only with a reason

The npm packages of the tree: the 7 PRODUCTS `write`, `document-viewer`, `compare`, `sheet`, `slides-viewer`, `slides` (web
components) and `converter` (a library); the DATA packages `font-files` (`shared/fonts/packages/`), `spellcheck`,
`dictionary-pt-br`, `dictionary-en-us`, `dictionary-es` (`shared/spell/packages/`); and 3 internal, `private` ones that only
exist inside the bundles: `@universal-office/fonts` (the font resolver), `@universal-office/ui` (bars, dialogs, i18n,
light/dark, viewer controls) and `@universal-office/spell`. The engine is not an npm package: the crates have
`publish = false` and reach users only as the modules in `chunks/` and the native library in `UniversalOffice.Docx`.

A new package only comes in with a real reason: (1) it is a separate PRODUCT — a web component published on its own; or
(2) it is shell code shared by more than one app (`fonts`, `ui`, `spell`). Engine code is a crate (or a module of one) in
`core/crates`, never a TS package; a new format conversion is a feature of the owning crate (and, for the browser, a
`uo-wasm` feature and module).

Publishing: the products and the data packages go to the registry; `npm run build:pkg` (`tools/build-pkg.mjs`) writes
`<package>/publish/` (outside git) with all the shell code inside, the engine modules in `chunks/` (each checked: the right
exports, no test build, the third-party notices of its crates from `core/licenses`), one `.d.ts` per entry (`write` has two:
`index.js` = editor, `viewer.js` = only `<universal-document-viewer>`). The only dependency of the products with fonts is
`@universal-office/font-files` at the EXACT version; the converter also depends on `pdfjs-dist`. The spell checking engine
and dictionaries never go into a product (the build fails). Publish from inside `publish/` (`npm pack` there, `npm publish
<tgz> --access public`; `docs/publishing.md`; for a release, only the Release workflow `publish-packages.yml`). All packages, npm and NuGet,
share ONE version; `write`/`document-viewer` and `slides`/`slides-viewer` always go together, and `font-files` is published
BEFORE the products that require its version. The `dist/` of each package is only the tsc output the monorepo packages
consume among themselves (build order: write → slides → sheet).

Product documentation: each product's README is the ONLY source. The site (`site/docs/<product>/`) is generated from it by
`npm run docs:site` (`tools/site/gen-docs.mjs`); only the `<universal-write>` and diff pages are written by hand. The GIFs live
once in `site/assets/gifs/` (`npm run docs:gifs`); `build:pkg` copies each one to `publish/media/`.

## .NET: facades over the Rust core

`core/dotnet` holds the four NuGet packages, C# facades (net8.0) over the native library `uo-ffi` — the SAME engine as the
browser components, so a server PDF, a Markdown export or a template edit gives what the editors give:
`UniversalOffice.Docx` (Editing API, `.docx`/`.doc` → PDF with the layout engine, Markdown/HTML, `.doc` → `.docx`, comparison;
it carries the native library of win-x64, win-arm64, linux-x64, linux-arm64, osx-x64 and osx-arm64 in
`runtimes/<rid>/native/`), `UniversalOffice.Xlsx`, `UniversalOffice.Pptx` and `UniversalOffice.Converter` (they depend on the
EXACT Docx version; the converter reads PDF input with PdfPig). `UniversalOffice.Core` is discontinued (deprecated on
nuget.org; its surviving types live in Docx). Common metadata and the version (= the npm version) in
`core/dotnet/Directory.Build.props`. Tests: `dotnet test core/dotnet/UniversalOffice.<Docx|Xlsx|Pptx|Converter>.Tests` (each
builds `uo-ffi` with the memory counters); the native library of every runtime is built by the `nuget-native` matrix of
`publish-packages.yml`. On a Linux server the metric substitutes (`fonts-liberation`, `fonts-crosextra-carlito`,
`fonts-crosextra-caladea`) are installed in the OS or passed as `FontDirectories`; they are not in the NuGet. The API shape
of 0.10 is as built, pending the maintainer's gate N1. There is no second implementation to keep in parity any more: a rule
changes once, in the crate.

## Write editor features: backlog and workflow

The gaps of `<universal-write>` relative to Word and the agreed workflow to
close them are in `write/BACKLOG.md`: each workstream in a session with its own
worktree (approved scope → measure against the oracle → API → render → lossless save
→ interface → tests → docs → delivery), up to 4 in parallel. A worktree is set up
with `node tools/parallel/worktree-setup.mjs --build` and torn down with
`worktree-teardown.mjs` (never `rm -rf`); all Office use via COM goes
through `tools/parallel/word-lock.mjs`. Workstream sessions do not commit versioned
bundles nor edit the BACKLOG: the coordinating session merges into main,
rebuilds and updates the status.

## The Rust core: one engine

Since 0.10 the Rust core (`core/`, map in `core/README.md`) is the ONLY engine of every product: the web components, the
desktop app and `@universal-office/converter` run it as WebAssembly (`core/crates/uo-wasm`, one build per feature set, shipped
in each package's `chunks/`), the NuGet packages as a native library (`core/crates/uo-ffi`, C ABI, P/Invoked by the facades in
`core/dotnet`). The TS engines of 0.9 (`docx-core`, `docx-layout`, `sheet-core`, `calc`, `slides-core`, `shared/charts`,
`shared/drawingml`), the converter's `*-processing` packages and the C#-only port in `dotnet/` were deleted — do not bring
them back, not even as a copy. The packages in `write/`, `sheet/`, `slides/` and `converter/` are SHELLS: input, bars, plugins,
scrolling, the canvas painter of the engine's display list, and the JS glue of the modules (`core/crates/uo-wasm/js`).

- No WebAssembly = no engine: every component shows an error (`*-engine-error` / `us-error`) and there is no JS fallback
  (except the viewer's optional `wasm2js` build). A strict CSP needs `'wasm-unsafe-eval'`.
- **The frozen reference**: parity with 0.9 is measured against the last TS release OUTSIDE the repository, only through
  `tools/lib/frozen-ts.mjs` (`UO_TS_ROOT`; Write `clickcompliance-docx` at `6c69a5a9`, Sheet/Slides `ts-ref-092` at
  `v0.9.2`). `tools/check-no-ts-engine.mjs` (`npm run check:ts-engine`, CI) fails when a deleted tree is tracked again or any
  file imports it otherwise.
- **New rules**: measured in Word/Excel/PowerPoint (the COM labs, through `tools/parallel/word-lock.mjs`), implemented in the
  crate that owns them with a test, recorded in the crate's module record (`core/docs/modules/`). The workflow (models per
  role, the memory gate M1–M6, security, benchmarks) is `.claude/skills/rust-port/SKILL.md`; the state is
  `core/docs/HANDOFF.md`; the open decisions are `core/docs/gate-0.10-decisions.md`.
- Build a module: `cargo build -p uo-wasm --features <set> --target wasm32-unknown-unknown --profile wasm`, copied to
  `core/target/pkg-wasm/<module>` (the table of modules and features: `core/README.md`, `docs/publishing.md`); never ship a
  build with `count` or a `*-selftest` feature (`build-pkg` refuses it by content).


## Old hardware and old systems: a goal

Directive agreed with the user (2026-12-02): Universal Office runs on old hardware and old operating systems — ideally
Windows 95 onward. On Linux the minimum is a CURRENT distribution: old hardware runs a current lightweight distribution,
so there is no old-glibc or old-distribution baseline. A document too big for the machine is handled honestly, never by
freezing or crashing: estimate the cost before opening (file size, pages/cells/slides, the machine's memory and CPU), warn,
and let the user choose (read-only, part of the document, costly rendering off…). The limits are measured on the old
machines, not guessed. For now this is SPECIFICATION only — nothing is implemented; the desktop GUI for these systems will
be built on a separate preservation project the user is starting. Facts and constraints (2026-12-02; the design is open):

- The engine is the part that travels: the Rust core already runs natively (`uo-ffi`). Stable Rust targets need Windows 10
  since 1.78; Windows 7 has the official Tier 3 targets `{i686,x86_64}-win7-windows-msvc` (no rustup artifacts: build-std
  or a prebuilt community toolchain); Windows 95/98/ME/NT 4 have the rust9x fork (`i586`/`i686-rust9x-windows-msvc`, ANSI
  `OsString` on 9x, no unicows), whose std picks the API at run time, so one 32-bit build is meant to run from 95 to 11
  (to be confirmed). Windows 7 is not the hard case: as a system it has everything 9x lacks (Unicode, NT memory, more
  APIs); only its toolchain is off the beaten path, as 9x's is. The hard part is 9x itself: ANSI file names and text input,
  no `AlphaBlend` on 95, little memory. Period hardware has no SSE2 (an i586 build) and tens of MB of RAM, so the engine's
  memory budgets become a product feature.
- One build per architecture, not one 32-bit build for everything: a 32-bit process on 64-bit Windows keeps the 2 GB (4 GB
  large-address-aware) address space, and an i586 build has no SSE2, so it is slower and computes doubles on the x87 (80-bit
  intermediates: rounding can differ from SSE2 and move layout or numbers). Same code, the target chosen by the machine:
  x86_64/arm64 for 64-bit Windows, i686 (SSE2) for 32-bit Windows on Pentium 4-class CPUs, i586 for the 9x-era machines —
  and a test that the i586 build lays out and formats exactly as the others.
- Toolchain policy (agreed with the user): the CURRENT stable Rust wherever it reaches — Windows 10/11, macOS, Linux,
  WebAssembly — so the supported systems never run a build from an old compiler or std with known vulnerabilities. The
  forks (rust9x, the win7 toolchain) build ONLY the legacy targets, and a legacy build is never what a current system gets
  (the installer/launcher picks by OS version). On Windows 95 a vulnerability from an older fork is one more among the
  many the system already has; it is accepted there and never carried to a current system. The engine's code therefore
  compiles with both: the current toolchain and the fork's (older) one — features of a newer Rust wait, or get a fallback.
- The web components and Electron (Windows 10+) cannot reach those systems: they need a native shell (Win32 is the one
  API from Windows 95 to 11). Proposal, not decided: the display list painted by a software rasterizer in Rust and handed
  to the OS as a bitmap (`SetDIBitsToDevice` exists since Windows 95), so the pixels are the same on every system. It is a
  second shell next to the web components; new rules still land in the engine first, never in a shell.
