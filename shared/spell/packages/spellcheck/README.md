# @universal-office/spellcheck

The spell checking engine of `<universal-write>`: **Hunspell 1.7.2 compiled to
WebAssembly** (the emscripten glue and the binary, in one ES module). It is
**optional** — `@universal-office/write` does not depend on it. Install it
together with the dictionaries you need; without them the editor simply does
not check spelling.

| Package | Language |
|---|---|
| `@universal-office/spellcheck` | the engine (this package, 1.1 MB, ~360 KB brotli) |
| `@universal-office/dictionary-pt-br` | Brazilian Portuguese (VERO) |
| `@universal-office/dictionary-en-us` | American English (SCOWL) |
| `@universal-office/dictionary-es` | Spanish, all variants (RLA-ES) |

Nothing is downloaded until it is needed: the engine on the first check, each
dictionary on the first text in that language. The editor runs the engine in a
Web Worker (on the main thread when a Worker is not allowed).

The package has three modules side by side: `index.js` (the engine, with the URLs
of the other two), `worker.js` (the Worker) and `hunspell.js` (the emscripten glue).
Serve them together: with them, a Content Security Policy with
`script-src 'self' 'wasm-unsafe-eval'` is enough — no `blob:` or `data:`.
`'wasm-unsafe-eval'` exists from Chrome/Edge 97, Firefox 102 and Safari/iOS 16.0;
Safari 15 needs `'unsafe-eval'` instead. Without it there is no spell checking.

## Installation

```bash
npm install @universal-office/spellcheck @universal-office/dictionary-pt-br @universal-office/dictionary-en-us @universal-office/dictionary-es
```

All Universal Office packages of the same release share one version; install
the engine and the dictionaries with the same version as `@universal-office/write`.

## With a bundler

Register lazy loaders once, before or after the editor is created:

```js
import { registerSpellcheck, registerDictionary } from '@universal-office/write';

registerSpellcheck(() => import('@universal-office/spellcheck'));
registerDictionary('pt-BR', () => import('@universal-office/dictionary-pt-br'));
registerDictionary('en-US', () => import('@universal-office/dictionary-en-us'));
registerDictionary('es', () => import('@universal-office/dictionary-es'));
```

The `import()` calls make each package a separate file in your bundle,
fetched only when used.

## From a static folder

When the component is loaded by URL (no bundler at runtime), copy each package
to its own subfolder — the names without the `@universal-office/` scope, as npm
lays them out — and point the editor at the parent folder:

```
/vendor/universal-office/
  write/                  index.js, viewer.js, chunks/…
  fonts/             *.ttf, LICENSE-*.txt
  spellcheck/             index.js          ← this package
  dictionary-pt-br/       index.js
  dictionary-en-us/       index.js
  dictionary-es/          index.js
```

```html
<universal-write fonts="/vendor/universal-office/fonts"
  spellcheck-url="/vendor/universal-office"></universal-write>
```

The editor then imports `/vendor/universal-office/spellcheck/index.js` and
`/vendor/universal-office/dictionary-<language>/index.js` (`pt-BR` →
`dictionary-pt-br`, `es` → `dictionary-es`). `spellcheck-languages="pt-BR"` lists the dictionaries you
copied (default: all published ones — `pt-BR`, `en-US` and `es`), so a missing one is never requested. The
same without the attribute:

```js
import { configureSpellcheck } from '@universal-office/write';

configureSpellcheck({ baseUrl: '/vendor/universal-office', languages: ['pt-BR'] });
```

A dictionary or engine that fails to load just turns spell checking off for
that language (or for all, for the engine) — no error reaches the page.

## Language of the text

Each run is checked with the dictionary of its language (`w:lang` of the run,
its styles or the document defaults); `es-MX`, `es-419` or `es-ES` use the one
Spanish dictionary, `pt-PT` the pt-BR one, `en-GB` the en-US one. Text whose
language the document doesn't say is checked in the editor's
`spellcheck-default-lang` (`pt-BR` by default) — set it to your users'
language, e.g. `spellcheck-default-lang="es"`, and make that dictionary
available. A new document (`newDocument()`) is created in that language too.

## What it exports

```ts
export const glue: string;        // source of the emscripten ES module
export const wasmBase64: string;  // the WebAssembly binary, base64
```

## License

Hunspell is licensed under LGPL-2.0, GPL-2.0 **or** MPL-1.1 and is used here
under the **Mozilla Public License 1.1** (`licenses/COPYING.MPL`; the other two
texts are next to it). The binary comes unmodified from the npm package
[hunspell-wasm 0.3.0](https://github.com/rotemdan/hunspell-wasm) by Rotem Dan;
the Hunspell source code is at https://github.com/hunspell/hunspell (tag
`v1.7.2`) and the WebAssembly build in the hunspell-wasm repository. The
emscripten runtime inside the glue is MIT (or UIUC/NCSA), used under the MIT
license (`licenses/LICENSE-emscripten.txt`).

The Worker (`worker.js`) is Universal Office's own code, under the
[MPL-2.0](https://www.mozilla.org/MPL/2.0/) (`licenses/LICENSE`), built from the
source at [github.com/erichideyuki/universal-office](https://github.com/erichideyuki/universal-office),
tag `v` + the package's version. Hence `"license": "MPL-1.1 AND MIT AND MPL-2.0"`.
