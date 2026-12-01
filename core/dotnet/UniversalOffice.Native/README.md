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
(`THIRD-PARTY-NOTICES.md`, `notices.json` and the licence texts).

License: MIT.
