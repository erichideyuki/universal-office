# Publishing — npm and NuGet

How a version of the UniversalOffice packages is released. Everything is MIT (see `LICENSE`);
third-party data (fonts, Hunspell, dictionaries, hyphenation patterns)
carries its own license texts inside the package. What changed in each
version goes in `CHANGELOG.md`.

## What exists and what is published

| Package | Source | Current version | Notes |
|---|---|---|---|
| `@universal-office/write` | `write/packages/editor` (+ `./viewer` entry) | 0.9.4 | |
| `@universal-office/document-viewer` | `write/packages/viewer` | 0.9.4 | |
| `@universal-office/font-files` | `shared/fonts/packages/font-files` | 0.9.4 | since 0.10 also the symbol-font stand-ins (Shearwater 1-3, Skein, Countersign; OFL; `tools/fonts/symbols/fetch.mjs`) |
| `@universal-office/spellcheck` | `shared/spell/packages/spellcheck` | 0.9.4 | |
| `@universal-office/dictionary-pt-br` | `shared/spell/packages/dictionary-pt-br` | 0.9.4 | |
| `@universal-office/dictionary-en-us` | `shared/spell/packages/dictionary-en-us` | 0.9.4 | |
| `@universal-office/dictionary-es` | `shared/spell/packages/dictionary-es` | 0.9.4 | 1st publication in 0.9.2 (`--access public`) |
| `@universal-office/compare` | `write/packages/compare` | 0.9.4 | previously 0.0.1 |
| `@universal-office/slides-viewer` | `slides/packages/viewer` | 0.9.4 | 1st publication in 0.9.2 (`--access public`); replaced `@universal-office/presentation-viewer` (0.0.1; no longer on npm) |
| `@universal-office/sheet` | `sheet/packages/sheet` | 0.9.4 | 1st publication in 0.9.2 (`--access public`) |
| `@universal-office/slides` | `slides/packages/slides` | 0.9.4 | 1st publication in 0.9.2 (`--access public`) |
| `@universal-office/converter` | `converter/packages/converter` | 0.9.4 | 1st publication in 0.9.2 (`--access public`); was `@tools-universal/office-converter`, never published |
| `UniversalOffice.Native` (NuGet) | `core/dotnet/UniversalOffice.Native` (no managed code: the native library `uo-ffi` of seven runtimes and the Rust notices) | 0.9.4 | new in 0.10 (gate N1); every facade depends on its exact version |
| `UniversalOffice.Docx` (NuGet) | `core/dotnet/UniversalOffice.Docx` (C# facade over the Rust core: Editing API, PDF, Markdown/HTML, .doc, comparison; native library through Native) | 0.9.4 | from 0.10 the facade (0.9.x was the C#-only port) |
| `UniversalOffice.Xlsx` (NuGet) | `core/dotnet/UniversalOffice.Xlsx` (facade over Native and Docx) | 0.9.4 | on nuget.org at 0.9.1 and 0.9.2 (0.9.3/0.9.4 packed, not published); 0.10 publishes it (gate N1) |
| `UniversalOffice.Pptx` (NuGet) | `core/dotnet/UniversalOffice.Pptx` (facade over Native and Docx) | 0.9.4 | on nuget.org at 0.9.1 and 0.9.2 (0.9.3/0.9.4 packed, not published); 0.10 publishes it (gate N1) |
| `UniversalOffice.Converter` (NuGet) | `core/dotnet/UniversalOffice.Converter` (over Docx, Xlsx and Pptx; PdfPig for PDF input) | 0.9.4 | 1st publication in 0.9.2; from 0.10 it depends on the three facades |
| `UniversalOffice.Core` (NuGet) | — (the 0.9 `dotnet/src/UniversalOffice.Core`, removed) | 0.9.x only | discontinued in 0.10: deprecate on nuget.org (below) |

`@universal-office/presentation-viewer` (0.0.1) became `@universal-office/slides-viewer` in 0.9.2 (element
`<universal-slides-viewer>`, class `UniversalSlidesViewerElement`), with no alias for the old name; the old name is no
longer on npm (checked 2026-12-02: 404), so there is nothing to deprecate.

The monorepo's internal packages (`@universal-office/fonts`, `@universal-office/ui`,
`@universal-office/spell`) are `private` and never go to the registry: they only exist inside
the bundles. The engine is not an npm package either: the Rust core (`core/`, crates with
`publish = false`) reaches the registry only as the WebAssembly modules in each product's
`chunks/` (step 2) and as the native library inside `UniversalOffice.Native`.

## Version rules

- `write` and `document-viewer` ALWAYS have the same version (write carries the same
  viewer as its 2nd entry, `@universal-office/write/viewer`). The `slides` /
  `slides-viewer` pair too.
- The products with fonts (`write`, `document-viewer`, `sheet`,
  `slides-viewer`, `slides`) depend on `@universal-office/font-files`
  at the EXACT version in its `package.json` at build time
  (currently 0.9.4). If `font-files` changed: publish it
  BEFORE the products, and only republish the products that need the new version.
- `spellcheck` and the dictionaries are optional and independent of write; the
  recommendation is to install them at the same version as write.
- NuGet: the version comes from `<Version>` in `core/dotnet/Directory.Build.props` (the
  same for the five packages) and follows that of `write`. `UniversalOffice.Docx`,
  `.Xlsx` and `.Pptx` depend on the EXACT version of `UniversalOffice.Native` (the one
  native library), `.Xlsx` and `.Pptx` also on the exact `UniversalOffice.Docx` (they call
  its internals) and `.Converter` on the exact three (`[x.y.z]`), so the five always go
  out together.
- A published version is not republished (npm and nuget.org refuse the same number):
  any fix, even in the README only, is a new version. The package README
  goes inside the package — what is in the repository only shows up on the registry with the
  next version.

## From GitHub Actions: the Release workflow (the only way to release)

A version goes out WHOLE, from one commit of `main`: the npm packages, the NuGet packages, the desktop
app and the site. `.github/workflows/publish-packages.yml` ("Release"; the file keeps its old name
because the Trusted Publisher policies name it) does it all; nothing else deploys the site or creates a
desktop release (`pages.yml` and `release-desktop.yml` are only called by it — a push to `main` no
longer deploys the site). It runs twice: a BUILD run (by hand, from `main`) builds and tests everything
and keeps it as run artifacts; pushing the tag `v<version>` on that same commit starts the PUBLISH run,
which releases those artifacts without rebuilding anything.

1. Bump the version everywhere (every `package.json` and lock of the packages,
   `desktop/package.json`, `core/dotnet/Directory.Build.props`) and turn the
   "Unreleased" section of `CHANGELOG.md` into `## <version> — <date>` — the `check`
   job refuses to run otherwise. Push it to `main`.
2. **Build: Actions → Release → Run workflow**, from `main`, with the version (keep
   "run tests" on). The run is named `Build <version>`: it installs, builds the engine
   modules once, runs `npm test` and the facades' `dotnet test`, builds the native
   library of every runtime (job `nuget-native`, below), every `publish/` folder, the
   `.tgz`, `.nupkg` and `.snupkg`, the desktop installers of the three OSes and the
   site, and checks each tarball with `npm stage publish --dry-run`. Everything is kept
   as run artifacts for 90 days; nothing is uploaded or deployed. A run without the
   tests is named `Build <version> (no tests)` and cannot be published.
3. **Publish: push the tag** on the commit that was built:
   `git tag v<version> <commit> && git push origin v<version>`. The tag's run (`Publish
   v<version>`) takes the latest successful `Build <version>` of that commit (it fails
   if there is none — build first) and, from its artifacts (each `.tgz` and `.nupkg`
   checked first by `tools/lib/check-release-artifacts.mjs`: its version, and that of its
   dependencies on the project's other packages, must be exactly the tag's — so the tag
   and the version on npm and nuget.org cannot differ):
   - **npm**: each package is STAGED with `--provenance`, in the order below; it is
     not installable until a maintainer approves it with 2FA (on npmjs.com, the
     package page, or `npm stage list` and `npm stage approve <stage-id>`), in the same order.
   - **NuGet**: `UniversalOffice.Native`, `.Docx`, `.Xlsx`, `.Pptx` and `.Converter`
     are pushed, in that order (nuget.org has no staging: what is pushed is what the
     build run tested).
   - **Desktop**: the installers of the build go into a DRAFT pre-release of the tag.
   - **Go live**: the job waits (up to ~6 h) until every staged npm package is approved
     and nuget.org lists the five packages, then makes the desktop release public.
   - **Site**: only then is universaloffice.org deployed (the build's site), with
     every desktop download link pointing at this release (`build-dist --release`,
     `tools/lib/release-links.mjs` — the badges of `site/assets/downloads.js` and
     the links of the pages; the npm READMEs get the same from `build-pkg`).

   Versions already on a registry are skipped, so a failed publish can be repeated
   ("Re-run failed jobs"; if "Go live" timed out, approve the packages and re-run it).
   A staged npm version is not on npm until approved, so a NEW publish run before
   approving stages it again. A fix after the build is a new commit: build it, then tag
   that commit (delete a tag pushed on the wrong commit before its run publishes).

To redeploy the site of a release (a failed deployment, Pages lost it): **Actions →
Site → Run workflow**, from `main`, with the release tag (`v<version>`). The
`github-pages` environment accepts deployments from `main` and from the tags `v*`
(the publish run).

Credentials, with no long-lived secret: npm **Trusted Publishing** (on
npmjs.com, each package › Settings › Trusted publisher › GitHub Actions:
repository `erichideyuki/universal-office`, workflow `publish-packages.yml`,
permission "npm stage publish"; the workflow never runs `npm publish`) and
nuget.org **Trusted Publishing** (Account › Trusted Publishing: a policy for the
same repository and workflow, plus the nuget.org user name in the `NUGET_USER`
secret). Fallbacks: an npm automation token in `NPM_TOKEN` and a nuget.org API key
(push scope, glob `UniversalOffice.*`) in `NUGET_API_KEY`.

## npm

Prerequisites: dependencies installed (`npm run install:all`) and an account
that is a member of the `@universal-office` organization on npmjs.com, with 2FA enabled.

1. Set the version in the `package.json` of each package being released (and of the pairs
   above) and record the version in `CHANGELOG.md`.
2. Build the engine modules (every product runs on the Rust core as WebAssembly, `core/README.md`), from `core/`, without
   the test features (`build-pkg` refuses a module with `count` or test exports), one `uo-wasm` build per module, and put
   each one where `build-pkg` looks — `core/target/pkg-wasm/<module>`, or the variable of the table:

   ```bash
   cargo build -p uo-wasm --features <features> --target wasm32-unknown-unknown --profile wasm
   cp target/wasm32-unknown-unknown/wasm/uo_wasm.wasm target/pkg-wasm/<module>
   ```

   | Module | `--features` | Variable | Packages |
   |---|---|---|---|
   | `uo-write.wasm` | `write` | `UO_WRITE_WASM` | `document-viewer`, `write` |
   | `uo-write-editor.wasm` | `session` | `UO_WRITE_EDITOR_WASM` | `write` |
   | `uo-doc.wasm` | `write-doc` | `UO_DOC_WASM` | `document-viewer`, `write` |
   | `uo-compare.wasm` | `compare` | `UO_COMPARE_WASM` | `compare`, `write` |
   | `uo-sheet-editor.wasm` | `sheet,sheet-edit` | `UO_SHEET_EDITOR_WASM` | `sheet` |
   | `uo-xls.wasm` | `sheet-xls` | `UO_XLS_WASM` | `sheet` |
   | `uo-sheet-export.wasm` | `sheet-export` | `UO_SHEET_EXPORT_WASM` | `sheet`, `converter` |
   | `uo-slides.wasm` | `slides` | `UO_SLIDES_WASM` | `slides-viewer` |
   | `uo-slides-editor.wasm` | `slides,slides-edit` | `UO_SLIDES_EDITOR_WASM` | `slides` |
   | `uo-slides-ppt.wasm` | `slides-ppt` | `UO_SLIDES_PPT_WASM` | `slides-viewer`, `slides` |
   | `uo-slides-export.wasm` | `slides-export` | `UO_SLIDES_EXPORT_WASM` | `slides`, `converter` |
   | `uo-docx-export.wasm` | `docx-export` | `UO_DOCX_EXPORT_WASM` | `converter` |

   `build-pkg` checks each module's exports (the right build, no test exports, no counting allocator) and copies the
   third-party notices of its Rust crates (`core/licenses`, `licenses/uo-*-wasm/` in the package); stale notices fail the
   build (`node core/tools/licenses/gen-notices.mjs` regenerates them). A missing module is only a warning unless
   `UO_REQUIRE_ENGINE_WASM=1`; the converter always fails without its three modules (`npm run build:converter-wasm`
   builds those). The `publish-packages.yml` workflow builds every module ONCE (job "Engine modules"), and the npm, desktop and site
   jobs download them; the npm job runs "Test" and "Build the publishable folders" with `UO_REQUIRE_ENGINE_WASM=1`.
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
   tar -tzf ../../../../out/universal-office-write-0.9.4.tgz
   ```

5. Publish the `.tgz` (a scoped package needs `--access public` on its 1st
   publication; npm asks for the 2FA code, or pass `--otp <code>`):

   ```bash
   npm publish ../../../../out/universal-office-write-0.9.4.tgz --access public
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
`UniversalOffice.Native` in `runtimes/<rid>/native/` (gate N1: a package of native files only,
with the Rust notices in `licenses/rust/`; `.Docx`, `.Xlsx` and `.Pptx` depend on it). The library
also has the open symbol-font stand-ins compiled in (Shearwater 1-3, Skein, Countersign from
`shared/fonts/files`, uo-fonts feature `symbol-fonts`), so the Native package is `MIT AND OFL-1.1`
(its csproj) and their licences and FONTLOGs travel in `licenses/rust/texts/symbol-fonts/`
(generated with the Rust notices):

| RID | Library | Built on (workflow `nuget-native`) |
|---|---|---|
| `win-x64` | `uo_ffi.dll` | `windows-latest`, `x86_64-pc-windows-msvc` |
| `win-arm64` | `uo_ffi.dll` | `windows-latest`, `aarch64-pc-windows-msvc` (cross) |
| `linux-x64` | `libuo_ffi.so` | `ubuntu-22.04` (glibc 2.35), `x86_64-unknown-linux-gnu` |
| `linux-arm64` | `libuo_ffi.so` | `ubuntu-22.04-arm`, `aarch64-unknown-linux-gnu` |
| `linux-musl-x64` | `libuo_ffi.so` | `ubuntu-22.04`, inside the `rust:1-alpine` container, `x86_64-unknown-linux-musl` with `RUSTFLAGS=-C target-feature=-crt-static` (a static musl target cannot build the shared library; gate G14: Alpine) |
| `osx-x64` | `libuo_ffi.dylib` | `macos-latest`, `x86_64-apple-darwin` (cross, macOS 11+) |
| `osx-arm64` | `libuo_ffi.dylib` | `macos-latest`, `aarch64-apple-darwin` (macOS 11+) |

The shipped library is `cargo build -p uo-ffi --release --target <triple>` with the
default features — never `count` (the memory counters the tests build with). macOS Intel
(`osx-x64`) stays (gate G14).

Prerequisites: .NET 8+ SDK, the Rust toolchain (stable), Node 24 (the notices check)
and a nuget.org account that owns (or is a member with publish permission of) the
organization that owns the packages.

1. Set `<Version>` in `core/dotnet/Directory.Build.props` (common metadata: author,
   copyright, `PackageLicenseExpression` MIT — `MIT AND OFL-1.1` in the Native csproj, for the
   fonts —, `PackageProjectUrl`, `RepositoryUrl`,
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
   (`node core/tools/licenses/gen-notices.mjs --check`; they go into the Native package in
   `licenses/rust/`) and pack:

   ```bash
   for p in Native Docx Xlsx Pptx Converter; do
     dotnet pack core/dotnet/UniversalOffice.$p -c Release -o out/nuget \
       "-p:UoRequireRids=win-x64 win-arm64 linux-x64 linux-musl-x64 linux-arm64 osx-x64 osx-arm64"
   done
   ```

   `UoRequireRids` makes the Native pack fail when a runtime's library is missing, and it
   fails without any library at all (a local pack for testing passes only the RIDs it has).
   One `.nupkg` per package and one `.snupkg` per facade (Native has no managed code, so no
   symbols); each project's `README.md` goes at the package root. To try a pack
   before publishing, restore it in a small project from a folder feed with a version
   of its own (`-p:Version=0.10.0-local.1`) and an isolated `NUGET_PACKAGES`, so the
   global cache never holds a local build under a published number.
4. Publish `UniversalOffice.Native` first, then `.Docx`, `.Xlsx`, `.Pptx` and `.Converter`
   (exact dependencies), through one of these paths:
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
   (README, MIT license, the dependencies, `runtimes/` in the Native package).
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
> UniversalOffice.Core namespace, and brings the native engine, UniversalOffice.Native).
> See the 0.10 changelog:
> https://github.com/erichideyuki/universal-office/blob/main/CHANGELOG.md

Deprecation does not delete anything: projects that pin 0.9.x keep restoring it.

## Desktop apps

The desktop app (Universal Office (Beta), with the Universal Write, Sheet
and Slides editors) goes out in the same Release run (above) — the installers and the
stores are in the "Desktop app (Beta)" section of `docs/development.md` and
`desktop/RELEASING.md`. The `v<version>` tag marks the whole release (the npm packages,
the NuGet packages and the desktop app share the version); pushing it on a commit that a
Release build run built and tested publishes that build.
