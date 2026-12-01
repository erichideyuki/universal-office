# Security — untrusted documents

Maintenance notes on opening third-party documents (`.docx`/`.doc`, `.xlsx`/`.xls`, `.pptx`/`.ppt`, `.odt`) in the
web components and on the server. Written on 2026-11-06 from a reading of the code and brought up to date for 0.10
(the Rust core is the only engine; the C#-only port is gone); every finding names its file.

## Is an antivirus required before showing a file in a viewer?

**No, not for showing it in the browser** (`<universal-document-viewer>`, `<universal-slides-viewer>`,
`<universal-sheet>`, `<universal-write>`, `<universal-slides>`). What makes an Office file dangerous is what **Office**
does with it, and the components do none of it:

- **VBA macros** (`.docm`/`.pptm`/`.xlsm`) are never run (Write only preserves `vbaProject.bin`);
- **embedded OLE objects**: only the preview picture stored in the file is drawn; the object is never activated
  (Slides: `core/crates/uo-pptx`, `p:oleObj`);
- **DDE / executable fields**: fields are text computed by the engine;
- **memory-corruption exploits of Office's native parsers**: the parsers are safe Rust compiled to WebAssembly, inside
  the browser sandbox (and the WebAssembly sandbox) — a malformed file ends in an error, not in code execution; on a
  server the same code runs as the native library of the NuGet packages;
- **network**: the components fetch no external resource named by the file (linked images/media are not
  downloaded); the only `fetch` calls are the document itself (`src` attribute) and the demos'.

## Real risks and what mitigates them

1. **Hyperlinks with a dangerous scheme** — a file can carry `Target="javascript:…"` (or `data:`, `file:`…) in a link.
   A click may only open `http:`, `https:` and `mailto:`.
   Every component filters (0.10), with the same rule `/^(https?:|mailto:)/i` and `noopener,noreferrer`, after a
   cancelable click event the host can handle itself:
   - Write: `write/packages/viewer/src/universal-document-viewer.ts` (`SAFE_LINK`, `udv-link-click`) and
     `write/packages/editor/src/external-link.ts` (`EXTERNAL_LINK`);
   - Slides: `slides/packages/viewer/src/universal-slides-viewer.ts` (`SAFE_LINK`; `link-schemes="any"` opts out);
   - Sheet: `sheet/packages/sheet/src/universal-sheet.ts` (`SAFE_LINK`, `us-link-click`);
   - the Rust Editing API (server): hyperlink fields and plugin-inline URLs are checked against an allowlist of schemes
     (`core/crates/uo-docx/src/api/fields.rs`, `DEFAULT_ALLOWED_SCHEMES` = `http`, `https`, `mailto`).
   The 0.9.x line (Slides viewer and Sheet) opened the file's target unfiltered; 0.10 closes it.
2. **Denial of service** — a zip bomb, a huge image, a document built to burn CPU or memory: it freezes the tab (or
   the process, on a server). An antivirus does not catch it. Mitigation: size, decompression and work limits; the
   Rust core applies limits to every untrusted input (`uo-opc` `Limits`, `DocxLimits`, `LayoutLimits`, `PdfLimits`,
   work budgets). On a server, run conversions isolated, with time and memory caps.
3. **Phishing** — a plain `https://` link to a malicious site. Not an antivirus matter; it is the user's (or an
   allow-list of domains in the host application).

## When an antivirus does make sense

- the platform **stores the original and lets other people download it** to open in Office (macros, OLE and Office
  exploits matter again) — scanning on upload is defence in depth;
- a **compliance policy** requires every upload to be scanned;
- **server-side processing** (conversion, extraction): isolation and limits come first; the antivirus is extra.

## Content Security Policy of the host page

WebAssembly needs `'wasm-unsafe-eval'` in a CSP that restricts `script-src` (it allows compiling WebAssembly only;
`eval()`/`new Function()` stay blocked). Supported from Chrome/Edge 97, Firefox 102 and Safari/iOS 16.0; **Safari 15
does not know it** (a strict policy there needs `'unsafe-eval'`). Since 0.10 every engine is WebAssembly, so every
component needs it; the optional spell checker also needs `worker-src blob:` for its Worker (`write` and
`@universal-office/spellcheck` READMEs). Without WebAssembly the components show an error and fire their engine-error
event; only `<universal-document-viewer>` can run a plain-JS `wasm2js` build instead (`configureEngine({ js })`, not
shipped; `core/docs/modules/uo-bindings.md` "No-WebAssembly fallback").

## Sanitizer and importer findings (.NET)

The security review of the Editing API port (D3, `core/docs/modules/uo-docx-d3.md` §9) found points in the **C# of
0.9.x** (`UniversalOffice.Docx` 0.9.x): **S1** — a `javascript:` hyperlink without `TargetMode="External"` survives the
sanitizer; **S6** — the importer recurses per chained style, list or note, so a hostile document overflows the stack and
kills a server process. That C# is **gone in 0.10**: the NuGet packages are facades over the Rust core, where S6 is fixed
(the depth is bounded at 256) and each conversion runs on its own thread with a large stack. The Rust sanitizer was ported
with parity, so S1–S5, S7 and S8 behave as in 0.9 until the maintainer decides otherwise (gate SEC2 in
`core/docs/gate-0.10-decisions.md`); whether to patch the 0.9.x line is gate SEC1.
