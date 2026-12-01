# Publishing — npm and NuGet

How a version of the UniversalOffice packages is released. Everything is MIT (see `LICENSE`);
third-party data (fonts, Hunspell, dictionaries, hyphenation patterns)
carries its own license texts inside the package. What changed in each
version goes in `CHANGELOG.md`.

## What exists and what is published

| Package | Source | Current version | Notes |
|---|---|---|---|
| `@universal-office/write` | `write/packages/editor` (+ `./viewer` entry) | 0.9.3 | |
| `@universal-office/document-viewer` | `write/packages/viewer` | 0.9.3 | |
| `@universal-office/font-files` | `shared/fonts/packages/font-files` | 0.9.3 | |
| `@universal-office/spellcheck` | `shared/spell/packages/spellcheck` | 0.9.3 | |
| `@universal-office/dictionary-pt-br` | `shared/spell/packages/dictionary-pt-br` | 0.9.3 | |
| `@universal-office/dictionary-en-us` | `shared/spell/packages/dictionary-en-us` | 0.9.3 | |
| `@universal-office/dictionary-es` | `shared/spell/packages/dictionary-es` | 0.9.3 | 1st publication in 0.9.2 (`--access public`) |
| `@universal-office/compare` | `write/packages/compare` | 0.9.3 | previously 0.0.1 |
| `@universal-office/slides-viewer` | `slides/packages/viewer` | 0.9.3 | 1st publication in 0.9.2 (`--access public`); replaces `@universal-office/presentation-viewer` (0.0.1 only, deprecated) |
| `@universal-office/sheet` | `sheet/packages/sheet` | 0.9.3 | 1st publication in 0.9.2 (`--access public`) |
| `@universal-office/slides` | `slides/packages/slides` | 0.9.3 | 1st publication in 0.9.2 (`--access public`) |
| `@universal-office/converter` | `converter/packages/converter` | 0.9.3 | 1st publication in 0.9.2 (`--access public`); was `@tools-universal/office-converter`, never published |
| `UniversalOffice.Docx` (NuGet) | `core/dotnet/UniversalOffice.Docx` (C# facade over the Rust core: Editing API, PDF, Markdown/HTML, .doc, comparison) + the native library `uo-ffi` of six runtimes | 0.9.3 | from 0.10 the facade (0.9.x was the C#-only port) |
| `UniversalOffice.Xlsx` (NuGet) | `core/dotnet/UniversalOffice.Xlsx` (facade; native library through Docx) | 0.9.3 | 0.9.x packed, never published; 0.10 publishes it (gate N1) |
| `UniversalOffice.Pptx` (NuGet) | `core/dotnet/UniversalOffice.Pptx` (facade; native library through Docx) | 0.9.3 | 0.9.x packed, never published; 0.10 publishes it (gate N1) |
| `UniversalOffice.Converter` (NuGet) | `core/dotnet/UniversalOffice.Converter` (over Docx, Xlsx and Pptx; PdfPig for PDF input) | 0.9.3 | 1st publication in 0.9.2; from 0.10 it depends on the three facades |
| `UniversalOffice.Core` (NuGet) | — (the 0.9 `dotnet/src/UniversalOffice.Core`, removed) | 0.9.x only | discontinued in 0.10: deprecate on nuget.org (below) |

`@universal-office/presentation-viewer` (0.0.1) became
`@universal-office/slides-viewer` in 0.9.2 (element `<universal-slides-viewer>`,
class `UniversalSlidesViewerElement`), with no alias for the old name. After
publishing the new one, deprecate the old one:

```bash
npm deprecate @universal-office/presentation-viewer "Renamed to @universal-office/slides-viewer"
```

The monorepo's internal packages (`fonts`, `charts`, `drawingml`, `ui`, `spell`,
`docx-core`, `docx-layout`, `sheet-core`, `sheet-calc`, `slides-core`) are
`private` and never go to the registry: they only exist inside the bundles.

## Version rules

- `write` and `document-viewer` ALWAYS have the same version (write carries the same
  viewer as its 2nd entry, `@universal-office/write/viewer`). The `slides` /
  `slides-viewer` pair too.
- The products with fonts (`write`, `document-viewer`, `sheet`,
  `slides-viewer`, `slides`) depend on `@universal-office/font-files`
  at the EXACT version in its `package.json` at build time
  (currently 0.9.3). If `font-files` changed: publish it
  BEFORE the products, and only republish the products that need the new version.
- `spellcheck` and the dictionaries are optional and independent of write; the
  recommendation is to install them at the same version as write.
- NuGet: the version comes from `<Version>` in `core/dotnet/Directory.Build.props` (the
  same for the four packages) and follows that of `write`. `UniversalOffice.Xlsx`,
  `.Pptx` and `.Converter` depend on the EXACT version of `UniversalOffice.Docx`
  (`[x.y.z]`: they call its internals and its native library), so the four always go
  out together.
- A published version is not republished (npm and nuget.org refuse the same number):
  any fix, even in the README only, is a new version. The package README
  goes inside the package — what is in the repository only shows up on the registry with the
  next version.

## From GitHub Actions (preferred)

`.github/workflows/publish-packages.yml` (Actions → Publish packages → Run
workflow) does the npm and NuGet steps below for one version:

1. Bump the version everywhere (every `package.json` and lock of the packages,
   `desktop/package.json`, `core/dotnet/Directory.Build.props`, the site's download
   links in `site/assets/downloads.js`) and add the `## <version>` section to
   `CHANGELOG.md` — the `check` job refuses to run otherwise.
2. Run it with `dry_run` on: it installs, builds, runs `npm test` and the
   facades' `dotnet test`, builds the native library of every runtime (job
   `nuget-native`, below), builds every `publish/` folder, packs the `.tgz`,
   `.nupkg` and `.snupkg` (kept as run artifacts) and runs
   `npm stage publish --dry-run` (NuGet lists what it would push).
3. Run it again with `dry_run` off. npm stages the packages in the order below
   with `--provenance`; NuGet pushes `UniversalOffice.Docx`, `.Xlsx`, `.Pptx` and
   `.Converter`, in that order. Versions already on a registry are skipped, so a
   failed run can be repeated. `registries` limits the run to npm or NuGet.
4. Approve each staged package with 2FA, in the same order: on npmjs.com (the
   package page) or with `npm stage list` and `npm stage approve <stage-id>`.
   Only then is the version installable. With `npm_mode` = `direct` the run
   publishes with `npm publish` instead, with no approval; the Trusted
   Publisher must then allow "npm publish" (npm recommends stage-only).
5. Push the `v<version>` tag: it builds the desktop release (draft).

Credentials, with no long-lived secret: npm **Trusted Publishing** (on
npmjs.com, each package › Settings › Trusted publisher › GitHub Actions:
repository `erichideyuki/universal-office`, workflow `publish-packages.yml`,
permission "npm stage publish") and
nuget.org **Trusted Publishing** (Account › Trusted Publishing: a policy for the
same repository and workflow, plus the nuget.org user name in the `NUGET_USER`
secret). Fallbacks: an npm automation token in `NPM_TOKEN` and a nuget.org API key
(push scope, glob `UniversalOffice.*`) in `NUGET_API_KEY`.

## npm

Prerequisites: dependencies installed (`npm run install:all`) and an account
that is a member of the `@universal-office` organization on npmjs.com, with 2FA enabled.

1. Set the version in the `package.json` of each package being released (and of the pairs
   above) and record the version in `CHANGELOG.md`.
2. With the Rust engine (0.10, `engine="rust"`): build the two engine modules first, from `core/`, without the
   test features (`build-pkg` refuses a module with `count` or test exports), and put them where `build-pkg` looks
   (`core/target/pkg-wasm/`, or point `UO_WRITE_WASM` / `UO_WRITE_EDITOR_WASM` at them;
   `UO_REQUIRE_ENGINE_WASM=1` turns a missing module into a failure):

   ```bash
   cargo build -p uo-wasm --features write --target wasm32-unknown-unknown --profile wasm
   ```

   copy `core/target/wasm32-unknown-unknown/wasm/uo_wasm.wasm` to `core/target/pkg-wasm/uo-write.wasm` (the
   viewer's), then

   ```bash
   cargo build -p uo-wasm --features session --target wasm32-unknown-unknown --profile wasm
   ```

   and copy the same output to `core/target/pkg-wasm/uo-write-editor.wasm` (the editor's). The
   `publish-packages.yml` workflow does exactly this (steps "Rust toolchain" and "Engine modules") before
   "Build the publishable folders", which runs with `UO_REQUIRE_ENGINE_WASM=1`.

   `@universal-office/sheet` ships four modules in `chunks/` (each its own build, same command with
   `--no-default-features --features <f>`; file in `core/target/pkg-wasm/` or the variable): `uo-sheet.wasm`
   (`sheet`, `UO_SHEET_WASM`), `uo-sheet-editor.wasm` (`sheet,sheet-edit`, `UO_SHEET_EDITOR_WASM`), `uo-xls.wasm`
   (`sheet-xls`, `UO_XLS_WASM`) and `uo-sheet-export.wasm` (`sheet-export`, `UO_SHEET_EXPORT_WASM`: the exporters,
   loaded on the first File > Download / Print). `build-pkg` checks each one's exports and its licence notices
   (`core/licenses`, artifacts `wasm-sheet`, `wasm-sheet-editor`, `wasm-xls`, `wasm-sheet-export`).
   `@universal-office/slides-viewer` ships `uo-slides.wasm` (`slides`, `UO_SLIDES_WASM`) and `@universal-office/slides`
   `uo-slides-editor.wasm` (`slides,slides-edit`, `UO_SLIDES_EDITOR_WASM`); both add `uo-slides-ppt.wasm`
   (`slides-ppt`, `UO_SLIDES_PPT_WASM`: the `.ppt` converter, loaded on demand). `@universal-office/converter`
   ships `uo-docx-export.wasm` (`docx-export`, `UO_DOCX_EXPORT_WASM`), `uo-sheet-export.wasm` and `uo-slides-export.wasm`
   (`slides-export`, `UO_SLIDES_EXPORT_WASM`); for the converter a missing module always fails `build-pkg` (it has no other
   engine; notices artifact `wasm-docx-export`). The `publish-packages.yml` workflow builds every module (step "Engine
   modules") into `core/target/pkg-wasm/` with these names.
3. Generate the publishable folder of each package (or of all of them, with no arguments):

   ```bash
   node tools/build-pkg.mjs font-files write document-viewer
   ```

   `tools/build-pkg.mjs` (also `npm run build:pkg`) writes
   `<package>/publish/` (outside git, recreated on every build): the bundle with all
   the code (internal packages from src, npm dependencies, on-demand
   `chunks/`), one `.d.ts` per entry, third-party `licenses/`, README (with the
   GIFs in `media/`), `LICENSE` and the publishable `package.json` (description,
   keywords and license come from the `publish` block of the folder's `package.json`).
   The build fails if a product embeds the spell-checking engine or a dictionary.
4. Pack from inside `publish/`, with the `.tgz` outside it (the next build
   deletes the folder), and check the contents:

   ```bash
   cd write/packages/editor/publish
   npm pack --pack-destination ../../../../out
   tar -tzf ../../../../out/universal-office-write-0.9.3.tgz
   ```

5. Publish the `.tgz` (a scoped package needs `--access public` on its 1st
   publication; npm asks for the 2FA code, or pass `--otp <code>`):

   ```bash
   npm publish ../../../../out/universal-office-write-0.9.3.tgz --access public
   ```

   Order: `font-files` → `spellcheck` and dictionaries (`dictionary-pt-br`,
   `dictionary-en-us`, `dictionary-es`) → `document-viewer` and `write` (together)
   → the other products; `converter` (a library, with `pdfjs-dist` and the exact
   `font-files` as dependencies) after `font-files`. The dictionaries do not depend on anything: a new
   dictionary can be released on its own, without republishing
   write — with write already published, the host enables it through
   `registerDictionary('es', …)` or by listing `es` in `spellcheck-languages`.
   Only the DEFAULT list of `spellcheck-url` (without `spellcheck-languages`,
   `PUBLISHED_DICTIONARIES`) depends on the write build: starting with the build that has
   `es`, it requests `<base>/dictionary-es/index.js` when checking text
   in Spanish (a folder without it = 404 = no spell checking, no error).
6. Check: `npm view @universal-office/write version dependencies homepage repository funding`.
   The `homepage` (https://universaloffice.org/), the `repository` (this
   repository, with the package folder), `bugs` and `funding` (GitHub
   Sponsors) come from `PROJECT` in `tools/build-pkg.mjs`, the same in all
   packages.

How the host consumes them (bundler × static folder `/vendor/universal-office/<package>/`,
the `fonts`, `spellcheck-url`, `spellcheck-languages` attributes,
`registerSpellcheck`/`registerDictionary`/`configureSpellcheck`): the package READMEs
(`write/packages/editor/README.md`, sections "Installation" and "Spelling").

## NuGet

Since 0.10 the packages are C# facades over the Rust core (`core/dotnet`, record
`core/docs/modules/uo-bindings.md`, ".NET on the Rust facades (as built)"). The engine is
the native library `uo-ffi` (`core/crates/uo-ffi`), one per runtime, carried by
`UniversalOffice.Docx` in `runtimes/<rid>/native/`:

| RID | Library | Built on (workflow `nuget-native`) |
|---|---|---|
| `win-x64` | `uo_ffi.dll` | `windows-latest`, `x86_64-pc-windows-msvc` |
| `win-arm64` | `uo_ffi.dll` | `windows-latest`, `aarch64-pc-windows-msvc` (cross) |
| `linux-x64` | `libuo_ffi.so` | `ubuntu-22.04` (glibc 2.35), `x86_64-unknown-linux-gnu` |
| `linux-arm64` | `libuo_ffi.so` | `ubuntu-22.04-arm`, `aarch64-unknown-linux-gnu` |
| `osx-x64` | `libuo_ffi.dylib` | `macos-latest`, `x86_64-apple-darwin` (cross, macOS 11+) |
| `osx-arm64` | `libuo_ffi.dylib` | `macos-latest`, `aarch64-apple-darwin` (macOS 11+) |

The shipped library is `cargo build -p uo-ffi --release --target <triple>` with the
default features — never `count` (the memory counters the tests build with).

Prerequisites: .NET 8+ SDK, the Rust toolchain (stable), Node 24 (the notices check)
and a nuget.org account that owns (or is a member with publish permission of) the
organization that owns the packages.

1. Set `<Version>` in `core/dotnet/Directory.Build.props` (common metadata: author,
   copyright, `PackageLicenseExpression` MIT, `PackageProjectUrl`, `RepositoryUrl`,
   `.snupkg` symbols, deterministic build; the README of each package comes from
   `core/dotnet/Directory.Build.targets`).
2. Test the facades (each test project builds `uo-ffi` with the counters):

   ```bash
   for p in Docx Xlsx Pptx Converter; do dotnet test core/dotnet/UniversalOffice.$p.Tests -c Release; done
   ```

3. Gather the native libraries in `core/target/native-pack/<rid>/` (CI: the artifacts of
   `nuget-native`; locally only the machine's own runtime, e.g.
   `cargo build -p uo-ffi --release --target x86_64-pc-windows-msvc` and copy
   `uo_ffi.dll` to `core/target/native-pack/win-x64/`), check the Rust notices
   (`node core/tools/licenses/gen-notices.mjs --check`; they go into the Docx package in
   `licenses/rust/`) and pack:

   ```bash
   for p in Docx Xlsx Pptx Converter; do
     dotnet pack core/dotnet/UniversalOffice.$p -c Release -o out/nuget \
       "-p:UoRequireRids=win-x64 win-arm64 linux-x64 linux-arm64 osx-x64 osx-arm64"
   done
   ```

   `UoRequireRids` makes the Docx pack fail when a runtime's library is missing (a
   local pack for testing passes only the RIDs it has). One `.nupkg` and one `.snupkg`
   per package; each project's `README.md` goes at the package root. To try a pack
   before publishing, restore it in a small project from a folder feed with a version
   of its own (`-p:Version=0.10.0-local.1`) and an isolated `NUGET_PACKAGES`, so the
   global cache never holds a local build under a published number.
4. Publish `UniversalOffice.Docx` first, then `.Xlsx`, `.Pptx` and `.Converter` (exact
   dependencies), through one of these paths:
   - **CI** (preferred): the workflow with nuget.org *Trusted Publishing* (a
     short-lived OIDC token issued to the workflow), with no key stored as a secret;
   - **web upload** (nuget.org › Upload): upload the `.nupkg`; the `.snupkg` with the
     same name goes along or right after;
   - **short-lived API key** with restricted scope (only "Push new packages and package
     versions", glob `UniversalOffice.*`, a few days of validity), deleted after use:

     ```bash
     dotnet nuget push out/nuget/UniversalOffice.Docx.<version>.nupkg --api-key <key> --source https://api.nuget.org/v3/index.json
     ```

     (`dotnet nuget push` sends the `.snupkg` from the same folder automatically).
5. nuget.org validation and indexing take a few minutes; check each package page
   (README, MIT license, the dependencies, `runtimes/` in the Docx package).
6. Prefix: ask nuget.org to reserve the `UniversalOffice.` prefix for the owning
   organization — packages with the prefix get the verified badge and nobody else can
   publish with it.

### `UniversalOffice.Core` (discontinued in 0.10)

0.10 has no `UniversalOffice.Core`: its surviving types (`OfficeLimitExceededException`,
`OfficeLimit`, `OpcPackageLimits`, `OpcPartName`) live in `UniversalOffice.Docx` under the
same namespace, and the rest (OPC, XML, fonts, PDF writer, DrawingML) is inside the native
library. After the 0.10 packages are on nuget.org, deprecate every version of
`UniversalOffice.Core` (nuget.org › Manage package › Deprecation: "This package is legacy
and is no longer maintained", alternate package `UniversalOffice.Docx`) with this message:

> UniversalOffice.Core is discontinued. From 0.10 the UniversalOffice NuGet packages are
> facades over the Rust core and need no Core package: reference UniversalOffice.Docx
> (it carries OfficeLimitExceededException, OpcPackageLimits and OpcPartName in the
> UniversalOffice.Core namespace, and the native engine). See the 0.10 changelog:
> https://github.com/erichideyuki/universal-office/blob/main/CHANGELOG.md

Deprecation does not delete anything: projects that pin 0.9.x keep restoring it.

## Desktop apps

The desktop app (Universal Office (Beta), with the Universal Write, Sheet
and Slides editors) is not released here — see the "Desktop app (Beta)" section of
`docs/development.md` and `desktop/RELEASING.md`. The `v<version>` tag marks the
whole release: the npm packages, the NuGet packages and the desktop app always share
the version, so push the tag once everything for that version is published.
