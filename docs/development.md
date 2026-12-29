# Development

Maintenance guide for the Universal Office repository
(<https://github.com/erichideyuki/universal-office>). The public showcase is the root
`README.md` and the site <https://universaloffice.org/> (the content of
`site/`, in English), published on GitHub Pages by `.github/workflows/pages.yml` as the last step of a
release (the Release workflow, `docs/publishing.md`; a push to `main` does not deploy it;
custom domain in Settings → Pages; the deploy publishes
`dist/site` from `tools/site/build-dist.mjs`, the versioned files plus the open fonts — the generated script faces and
CJK slices included (`npm run fonts:scripts`, `npm run fonts:cjk`) — never the proprietary ones that `fonts:sync` copies
locally). The repository folder is still called `OfficeNext`, the project's
old name — do not use it in new code, packages or docs.

Office suite with format compatibility and rendering faithful to
Office: word processor (Write, .docx), spreadsheet (Sheet, .xlsx) and presentation
(Slides, .pptx). Each editor exists as a **web component**, as a **desktop
app** and, for servers, as a **.NET library**. MPL-2.0 license (`LICENSE`).

Repository rules (proprietary fonts, "one place only" for each engine,
packages, publishing): `CLAUDE.md`. History: `CHANGELOG.md`. npm and
NuGet publishing: `docs/publishing.md`. Untrusted documents (threat model, antivirus,
open findings): `docs/security.md`.

Since 0.10 the **Rust core** (`core/`) is the only engine of every product: the web
components, the desktop app and `@universal-office/converter` run it as WebAssembly, the
NuGet packages as a native library. The TypeScript engines of 0.9 (docx-core,
docx-layout, sheet-core, calc, slides-core, charts, drawingml), the converter's
processing packages and the C#-only port in `dotnet/` were removed
(`core/docs/rust-only-plan.md`). The packages in `write/`, `sheet/` and `slides/` are
the shells around the engine: input, bars, plugins, scrolling, the canvas painter of the
engine's display list.

## Structure

| Folder | Contents |
|---|---|
| `core/` | The Rust core: crates, the WebAssembly modules (`uo-wasm`), the C ABI (`uo-ffi`), the .NET facades (`core/dotnet`), fixtures, fuzzing, the port records — `core/README.md` |
| `write/` | Write: `editor` (`<universal-write>`), `viewer` (`<universal-document-viewer>`), `compare` (`<universal-write-diff>`), Word labs (`tools/`) — `write/ARCHITECTURE.md` |
| `sheet/` | Sheet: `sheet` (`<universal-sheet>`), Excel labs (`tools/excel-lab`) — `sheet/ARCHITECTURE.md` |
| `slides/` | Slides: `slides` (`<universal-slides>`), `viewer` (`<universal-slides-viewer>`), PowerPoint labs (`tools/ppt-lab`) — `slides/ARCHITECTURE.md` |
| `shared/` | Shared shell code: `fonts` (the font resolver, catalog and `node/system-fonts.cjs`; the open fonts in `files/`), `ui` (bars, menus, dialogs, i18n, light/dark), `spell` (Hunspell); the data packages `fonts`, `fonts-cjk`, `spellcheck`, `dictionary-*` |
| `converter/` | `@universal-office/converter`: a JS shell over the core's export modules (PDF input on `pdfjs-dist`) |
| `desktop/` | The suite's desktop app (Electron): the three editors in a single app — `desktop/RELEASING.md` |
| `site/` | Static site (landing + documentation), published at <https://universaloffice.org/> |
| `tools/` | Publishing build (`build-pkg.mjs`), the converter's modules (`build-converter-wasm.mjs`), the TS-engine guard (`check-no-ts-engine.mjs`), the frozen reference helper (`lib/frozen-ts.mjs`), fonts, site, GIFs, worktrees (`parallel/`) |
| `docs/` | This guide, the publishing step-by-step and the security notes |

## Commands

```bash
npm run install:all          # hooks, local fonts, converter, fonts/ui/spell, the write/sheet/slides workspaces, desktop app
npm run build                # fonts, ui, spell, converter, write → slides → sheet (tsc dist/ of each package)
npm test                     # converter, fonts, ui, spell, write, sheet, slides (vitest)
npm run check:ts-engine      # nothing imports the deleted TS engines (tools/check-no-ts-engine.mjs; CI)
npm run build:converter-wasm # the converter's three engine modules into core/target/pkg-wasm (needs the Rust toolchain)
npm run build:pkg            # publishable folders in <package>/publish/ (with the engine modules of core/target/pkg-wasm)
npm run docs:site            # site pages generated from the package READMEs
npm run docs:dist            # publishable site in dist/site (what the Pages deploy publishes)
npm run docs:gifs            # re-records the GIFs in site/assets/gifs
npm run desktop              # desktop app in dev (-- --editor=sheet, a file, or nothing: welcome screen)
npm run lab:word             # (and lab:excel, lab:ppt) the Office COM labs: Windows with Office only
```

The workspaces are `write/`, `sheet/` and `slides/` (`packages/*`, each with its own
lock file), `converter/`, and the single packages `shared/fonts`, `shared/ui`,
`shared/spell` and `desktop/`; `install:all` installs each one. The Rust side has its own
commands (`cargo test --workspace --all-features`, clippy, fuzzing): `core/README.md`.

Proprietary fonts (Aptos, Calibri…) never go into the repository:
`npm run fonts:sync` (part of `install:all`) copies the ones installed on the machine
to the local folders, which are in `.gitignore` (see `CLAUDE.md`).

The open fonts of the other scripts (the Noto families the catalog's `SCRIPT_SUBSTITUTES` name outside CJK: Arabic,
Hebrew, the Indic scripts, Thai, Ethiopic, Math, Symbols 2, Emoji…) are generated, not versioned: `npm run fonts:scripts`
(`tools/fonts/scripts/fonts-scripts.mjs`; Node plus a Python 3.10+ for the fontTools venv, the same pin as the CJK slices)
downloads the google/fonts TTFs at the CJK commit (sha256-checked) into `<os tmpdir>/uo-fonts-scripts` (`--cache`,
`UO_SCRIPTS_CACHE`), instances the variable ones at wght 400 and 700 (the other axes at their default; the static ones
are copied, regular only) and writes `<file>-regular.ttf`, `<file>-bold.ttf` and `LICENSE-<file>.txt` to
`tools/fonts/scripts/out/` (git-ignored; 62 faces of 34 families, 13 MB, in about 15 s). The manifest
`tools/fonts/scripts/script-fonts.json` (committed) has the bytes and sha256 of each file; `--check` compares `out/`
with it. `npm run fonts:sync` copies them to the demos and the site, and `build-pkg.mjs fonts` refuses to build
without them.

The CJK fonts (Noto Sans/Serif JP, SC, TC, KR — the open substitutes of Word's East Asian fallback fonts) are delivered
like Google Fonts: cut into unicode-range slices so a page downloads only the slices a document uses. `npm run fonts:cjk`
(`tools/fonts/cjk/fonts-cjk.mjs`; Node, plus a Python 3.10+ that creates a fontTools venv in its cache) downloads the
pinned variable TTFs of google/fonts (checked by sha256) into `<os tmpdir>/uo-cjk` (`--cache`, `UO_CJK_CACHE`),
instances 400 and 700, cuts them along Google's slice boundaries (`tools/fonts/cjk/plans/*.json`, fetched once by
`fetch-plans.mjs`) plus extra slices for what Google leaves out, and writes the slices, their OFL licences and
`cjk-slices.json` to `tools/fonts/cjk/out/` (git-ignored, 2,324 slices, 164 MB; copied by `build-pkg.mjs` into
`@universal-office/fonts-cjk` at publish time, and by `npm run fonts:sync` into the `cjk/` folder of the demos' and the
site's font folders). What is committed: the generator, the plans, the manifest
`tools/fonts/cjk/cjk-slices.json` (deterministic: the same sources and fontTools give the same sha256) and the engine's
table `core/crates/uo-fonts/src/cjk_slices_tables.rs` (`gen-table.mjs`, checked by `cargo test -p uo-fonts --test
cjk_slices`, which also opens every generated slice in the engine when `out/` is present). `measure.mjs` prints the
sizes and the download of the sample texts (`samples/`). Record: `core/docs/modules/uo-fonts.md`, "CJK slices (2026-12)".

## The engine modules

Every product loads its engine as WebAssembly modules from its package's `chunks/`
(table in `core/README.md`). A module is a build of `core/crates/uo-wasm` with a feature
set, never with the test features (`count`, `*-selftest`, `render-fixture`):

```bash
cd core
cargo build -p uo-wasm --features session --target wasm32-unknown-unknown --profile wasm
cp target/wasm32-unknown-unknown/wasm/uo_wasm.wasm target/pkg-wasm/uo-write-editor.wasm
```

`tools/build-pkg.mjs` copies each module from `core/target/pkg-wasm/` (or the variable
named in `docs/publishing.md`, e.g. `UO_WRITE_EDITOR_WASM`) into `chunks/` with its
third-party notices (`core/licenses`), after checking its exports; without a module it
only warns, unless `UO_REQUIRE_ENGINE_WASM=1` (CI) — the converter always fails. The
packages' vitest suites find the modules through the same variables
(`write/test-support/write-engine-setup.ts`: `UO_WRITE_EDITOR_WASM`, `UO_WRITE_WASM`,
`UO_DOC_WASM`); a test that needs a missing module is skipped or fails. The demos and the
desktop app serve the modules next to their bundles.

## The frozen TS reference and the labs

Parity with 0.9 is measured against the **frozen** TS engines, a checkout of the last TS
release outside this repository: `tools/lib/frozen-ts.mjs` (`frozenRoot(app)` =
`UO_TS_ROOT`, else the Write reference `clickcompliance-docx` at `6c69a5a9` or the
Sheet/Slides reference `ts-ref-092` at `v0.9.2`; `frozenPath`/`frozenImport`,
`frozenAliases` for esbuild/vite, `@frozen-ts/<path>` for TS lab scripts). Nothing else
may import the deleted trees: `tools/check-no-ts-engine.mjs` (`npm run check:ts-engine`,
run by `ci.yml` and `rust-core.yml`) fails when a deleted tree is tracked again or a file
imports it without that helper. The CI harnesses of `rust-core.yml` check the frozen
references out and build them in the same run.

The labs (`write/tools/*-lab`, `write/tools/layout-oracle`, `sheet/tools/excel-lab`,
`slides/tools/ppt-lab`) measure Word, Excel and PowerPoint through COM (Windows with
Office; every Word use goes through `tools/parallel/word-lock.mjs`). Their "ours" side
either bundles a product element (`tools/build-pkg.mjs` `productAliases()`: the Rust
engine) or, for the old Node-side comparisons, loads the frozen TS through
`tools/lib/frozen-ts.mjs`; generators that wrote a TS engine table write to
`core/target/regenerated/<old path>` (outside git), and the crates' `tools/gen-*.mjs`
turn them into the Rust tables. New rules are measured in the reference application,
land in the crate with its test, and are recorded in the crate's module record
(`core/docs/modules/`).

What Office answered stays in the repository as text: `core/tests/corpus/` holds the
documents and the answers, `cargo conformance` (from `core/`) compares the engines with
them in seconds on any machine, and CI does the same. A comparison with Office starts
there: `tools/conformance/office.mjs` asks Office about the documents of a group, stores
the answer and deletes the files it made (`core/tests/corpus/README.md`).

## Web components (npm)

All packages ship with the SAME version (currently 0.12.0), including the NuGet ones.

| Package | Component | Version |
|---|---|---|
| `@universal-office/write` | `<universal-write>` (.docx editor; `./viewer` entry with the viewer only) | 0.12.0 |
| `@universal-office/document-viewer` | `<universal-document-viewer>` (read-only, .docx/.doc) | 0.12.0 |
| `@universal-office/compare` | `<universal-write-diff>` + .docx diff engine | 0.12.0 |
| `@universal-office/slides-viewer` | `<universal-slides-viewer>` (.pptx/.ppt; replaces `@universal-office/presentation-viewer`, deprecated) | 0.12.0 |
| `@universal-office/sheet` | `<universal-sheet>` (.xlsx editor) | 0.12.0 |
| `@universal-office/slides` | `<universal-slides>` (.pptx editor) | 0.12.0 |
| `@universal-office/fonts` | metric-compatible open fonts, symbol-font stand-ins and the Noto faces of the scripts outside CJK (OFL-1.1 and Apache-2.0) | 0.12.0 |
| `@universal-office/fonts-cjk` | the CJK slices of Noto Sans/Serif JP, SC, TC, KR, served as `<fonts>/cjk/` (OFL-1.1) | 0.12.0 |
| `@universal-office/spellcheck`, `@universal-office/dictionary-pt-br`, `@universal-office/dictionary-en-us` | optional spell checking for write (Hunspell in WASM and dictionaries) | 0.12.0 |
| `@universal-office/dictionary-es` | Spanish dictionary (RLA-ES, all variants) for spell checking | 0.12.0 |
| `@universal-office/converter` | DOCX, XLSX, PPTX and PDF to HTML, PDF or Markdown (library, browser and Node.js) | 0.12.0 |

The published manifest (generated by `tools/build-pkg.mjs`) carries `homepage`
(<https://universaloffice.org/>), `repository` (this repository, with the package
folder), `bugs` and `funding` (GitHub Sponsors).

Each product's documentation is the package README (in English, it goes to npm) and
the site (`site/`): `npm run docs:site` (`tools/site/gen-docs.mjs`) generates the
pages for `document-viewer`, `sheet`, `slides` and `slides-viewer` from
the READMEs and rewrites the sidebar of all of them; the Write pages
(`site/docs/write/`) and the diff pages (`site/docs/universal-write-diff/`) are written
by hand. A generated page is not edited: change the README and run the generator.

## .NET library (NuGet)

Since 0.10 the NuGet packages are C# facades over the Rust core's native library (`core/dotnet`,
P/Invoke into `uo-ffi`; the C#-only port of 0.9 in `dotnet/` was removed): `UniversalOffice.Docx`
(Editing API, .docx/.doc to PDF with the layout engine, Markdown/HTML, .doc to .docx, comparison),
`UniversalOffice.Xlsx`, `UniversalOffice.Pptx` and `UniversalOffice.Converter` (they depend on Docx; the
converter reads PDF input with PdfPig); the native library of every runtime is the package
`UniversalOffice.Native` (`runtimes/<rid>/native/`, no managed code; Docx, Xlsx and Pptx depend on its
exact version — gate N1). `UniversalOffice.Core` has no successor (deprecated on nuget.org). Common metadata
(version, `PackageProjectUrl`, `RepositoryUrl`) in `core/dotnet/Directory.Build.props`; the tests are
`dotnet test core/dotnet/<project>.Tests` (each builds `uo-ffi`); the record is
`core/docs/modules/uo-bindings.md` (".NET on the Rust facades (as built)"); publishing in
`docs/publishing.md`.

## Desktop app (Beta)

The three editors ship together in a single desktop app, **Universal Office (Beta)**
0.12.0 (`desktop/`), for Windows (installer), macOS (dmg, Apple Silicon and
Intel) and Linux (AppImage, deb, rpm, tar.gz and Snap; Flathub planned). One
installation, one runtime, three editors, each with its own shortcut, icon and
window:

| Editor | Opens |
| --- | --- |
| **Universal Write (Beta)** | .docx, .doc, .odt; built-in pt-BR, en-US and es spell checker |
| **Universal Sheet (Beta)** | .xlsx, .xlsm, .xls; exports PDF, ODS, CSV, TSV, HTML, Markdown and XML 2003 |
| **Universal Slides (Beta)** | .pptx, .ppt; slideshow with animations |

Download: [Windows](https://github.com/erichideyuki/universal-office/releases/download/v0.9.4/Universal-Office-0.9.4-beta-Setup.exe)
· [all formats](https://github.com/erichideyuki/universal-office/releases/tag/v0.9.4)

The Windows installer creates the "Universal Write (Beta)", "Universal
Sheet (Beta)" and "Universal Slides (Beta)" shortcuts; each one opens the editor's
welcome screen (new, open, recent files, language), and a file opened by the system goes
to the editor for its extension. Interface in Portuguese, English or Spanish
(on the welcome screen or in each editor's Language menu, stored in the profile;
default: the system language). Command line: `--editor=write|sheet|slides`
opens the editor's welcome screen (`--app=` is an alias), `--new-window` opens a
new document and the files passed open in the editor for their extension. On Linux, the
deb, the rpm and the Flatpak install the three launchers; the AppImage has only one (the
welcome screen of the last editor used). The app works offline: the open fonts
ship with it, the system fonts (such as Calibri) are read from the machine and never
distributed, and the theme follows the system's light/dark setting. The builds are not
signed yet, so SmartScreen and Gatekeeper show warnings on installation.

- **Linux stores:** Snap Store (`universal-office`, beta channel), Flathub
  (`org.universaloffice.UniversalOffice`, with the three launchers) and
  AppImageHub. Publishing to the stores is still manual.
- **Releases:** the Release workflow (`publish-packages.yml`, `docs/publishing.md`)
  builds them with `.github/workflows/release-desktop.yml` (the build run, by hand) and,
  when the `v<version>` tag is pushed on that commit, publishes them to this repository's
  Releases, as a pre-release, together with the npm and NuGet packages and the site. Step-by-step,
  tests (`smoke`, `smoke:packaged`) and store configuration in
  `desktop/RELEASING.md`.
- On the site, the download links live in one place only: `site/assets/downloads.js`.
  The deployed site always points them (and the links of the pages) at the release
  going out with it (`build-dist --release`, `tools/lib/release-links.mjs`).
