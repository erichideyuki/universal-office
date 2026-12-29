# UniversalOffice.Native

The native engine of the [Universal Office](https://universaloffice.org/) .NET packages: the Rust core compiled for
each runtime, in `runtimes/<rid>/native/`:

| Runtime | File |
|---|---|
| `win-x64`, `win-arm64` | `uo_ffi.dll` |
| `linux-x64`, `linux-arm64` (glibc: Ubuntu, Debian, RHEL…), `linux-musl-x64` (Alpine) | `libuo_ffi.so` |
| `osx-x64`, `osx-arm64` (macOS 11 or later) | `libuo_ffi.dylib` |

You do not reference this package yourself: it comes with the facade you install, at the same exact version —

```
dotnet add package UniversalOffice.Docx    # Word: Editing API, PDF, Markdown/HTML, .doc
dotnet add package UniversalOffice.Xlsx    # Excel: read, edit, save, exports
dotnet add package UniversalOffice.Pptx    # PowerPoint: PDF, Markdown/HTML, .ppt
dotnet add package UniversalOffice.Converter
```

The third-party notices of the Rust crates compiled into the library are in `licenses/rust/` of the package
(`THIRD-PARTY-NOTICES.md`, `notices.json` and the licence texts). The library also carries five open fonts, the
stand-ins of the Office symbol fonts (Shearwater, Shearwater 2, Shearwater 3, Skein and Countersign from
open-metric-fonts, for Wingdings, Wingdings 2, Wingdings 3, Webdings and Symbol): SIL Open Font License 1.1, with their
licences and FONTLOGs in `licenses/rust/texts/symbol-fonts/`.

**One engine everywhere.** This is the Universal Office core, written in Rust — the same code, at the same version,
that runs as WebAssembly in the npm web components and converter and in the desktop app (Electron): with the same
fonts, a document gives the same pages and the same exports on the server as in the editors.

## License

[MPL-2.0](https://www.mozilla.org/MPL/2.0/), and SIL OFL 1.1 for the five fonts (`MPL-2.0 AND OFL-1.1`).
The library is built from the source at <https://github.com/erichideyuki/universal-office> (`core/`), tag `v` + the
package's version.
