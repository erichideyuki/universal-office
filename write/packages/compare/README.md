# @universal-office/compare

Compare two .docx documents: `compareDocx` (the diff of two Word documents,
computed by the Universal Office Rust engine compiled to WebAssembly) and the
`<universal-write-diff>` web component that shows the result side by side.

![Comparing two versions of a report](../../../site/assets/gifs/compare.gif)

- Paragraphs aligned side by side in one scroll, with insertions, deletions
  and changes highlighted — down to the word inside a changed paragraph
- Table rows compared one by one; images compared by their bytes
- Same text with different formatting is reported as a formatting change
- Unchanged runs collapse into clickable "N unchanged blocks" bands
- Selectable, copyable text (rendered in the DOM, not a canvas)
- English, Portuguese and Spanish UI; light and dark (follows `color-scheme`)

**One engine everywhere.** This package runs the Universal Office core, written in Rust and compiled to
WebAssembly. The other npm packages, the .NET packages on NuGet (the same core as a native library) and the desktop
app (Electron) are built from the same code at the same version: with the same fonts, a document gives the same
pages and the same exports in each.

## Installation

```bash
npm install @universal-office/compare
```

The package is self-contained: one ES module plus `chunks/` (loaded on
demand), served next to it. The engine is `chunks/uo-compare.wasm` (1.3 MB,
about 360 KB with brotli), fetched on the first comparison; serve it with
`Content-Type: application/wasm` for streaming compilation, or point
`configureCompare(urlOrBytes)` at another copy. WebAssembly is required. No
fonts are needed — the comparison is drawn with the page's CSS fonts.

```js
import '@universal-office/compare';
```

```html
<universal-write-diff id="diff" left-label="v1" right-label="v2"
  style="display:flex; height:80vh"></universal-write-diff>
```

```js
const diff = document.getElementById('diff');
const [a, b] = await Promise.all(['/v1.docx', '/v2.docx'].map(async (u) =>
  new Uint8Array(await (await fetch(u)).arrayBuffer())));

diff.addEventListener('ready', (e) => console.log(e.detail.stats));
// { inserted, deleted, changed, formatOnly, equal }
await diff.loadPair(a, b); // rejects with a CompareError if a file is not a readable .docx
```

## Attributes and properties

| Attribute | Values | Description |
|---|---|---|
| `view` | `all` (default) · `diffs` | `all` shows every block; `diffs` collapses unchanged runs into bands. The **Only changes** button toggles it. |
| `left-label` · `right-label` | text | Column titles (default "Original" / "Modified"). |
| `lang` | `en` · `pt` · `es` | UI language (any region: `es-MX`, `es-419`… → Spanish). Without it: the first of Spanish/Portuguese/English the browser prefers (`es-*` → Spanish, `pt-*` → Portuguese), otherwise English. |

Properties: `view` (get/set) and `stats` (the last result's counts, or `null`).

## Methods

| Method | Description |
|---|---|
| `loadPair(aBytes, bBytes, { leftLabel?, rightLabel?, algorithm?, intraWord? })` | Compares two .docx and shows the result. Returns a promise: it resolves when the comparison is shown (then `ready` fires) and rejects with a `CompareError` when a file is not a readable .docx (the previous comparison stays). A newer call wins over one still running. |
| `loadView(view, { leftLabel?, rightLabel? })` | Shows a comparison already computed with `compareDocx`. |

## Events

All bubble and cross shadow roots.

| Event | `detail` | When |
|---|---|---|
| `ready` | `{ stats }` | The comparison is shown. |
| `block-click` | `{ editIndex, side: 'a' \| 'b', blockIndex }` | A block was clicked (e.g. to jump to it in an editor). |
| `close-request` | — | The ✕ button. The element does not close itself. |

## Styling

Set these on the element (they use `light-dark()`):
`--uwd-insert-bg`, `--uwd-insert-bg-intra`, `--uwd-delete-bg`,
`--uwd-delete-bg-intra`, `--uwd-minor-bg`, `--uwd-stripe-insert`,
`--uwd-stripe-delete`, `--uwd-stripe-minor`, `--uwd-border`, `--uwd-text`,
`--uwd-text-2`, `--uwd-chrome`, `--uwd-page`.

## Comparison API (no UI)

The engine runs without the DOM (browser or Node):

```js
import { compareDocx, diffDocx, configureCompare } from '@universal-office/compare';

// in Node (or to serve the module from elsewhere): give the module's bytes or URL once
configureCompare(await readFile('node_modules/@universal-office/compare/chunks/uo-compare.wasm'));

const view = await compareDocx(a, b);              // a, b: Uint8Array (or ArrayBuffer) of .docx files
view.diff.edits;  // equal / insert / delete / change blocks, with word-level marks and table row diffs
view.diff.stats;  // { inserted, deleted, changed, formatOnly, equal }
view.a.blocks;    // document A as compared: paragraphs (props, runs, images) and tables
view.b.blocks;    // document B

const diff = await diffDocx(a, b, { algorithm: 'myers', intraWord: false }); // only the diff
```

Options: `{ algorithm: 'histogram' | 'myers', intraWord: boolean }`
(defaults: histogram, word-level marks on; `DEFAULT_DOC_DIFF_OPTIONS`). Both
documents are compared in the final view of their tracked changes. The work
is bounded: on a pathological pair the result is still a valid script, not a
minimal one, and `view.limited` is `true`. Errors are `CompareError`s
(`status` 5 and `side` `'a'`/`'b'` for an unreadable file, 14 when the module
cannot be loaded).

`loadCompareModule()` fetches and compiles the module ahead of the first
comparison.

### From 0.9

0.10 moves the reading and the diff to the Rust engine. Removed: `diffDocuments`,
`diffBlocks`, `intraWordMarks`, `tokenizeBlock`, `tokenizeBlocks`,
`tokensEqual`, `bytesEqual`, `fnv1a`, `myersDiff`, `histogramDiff` and the
types `BlockToken`, `DiffOp`, `EqFn`; the re-exports `DocxPackage`,
`readFullDocument` and `FullDocument`; the element's `loadDocuments`. Instead
of `diffDocuments(readFullDocument(DocxPackage.load(a)), …)` call
`diffDocx(a, b)` (the same `DocDiff` object); instead of `loadDocuments`, pass
the bytes to `loadPair` or a `compareDocx` result to `loadView`. `loadPair` is
now asynchronous, and its `diff` option is ignored.

## License

[MPL-2.0](https://www.mozilla.org/MPL/2.0/) (`LICENSE`). The minified code and the WebAssembly modules are built from the source at
[github.com/erichideyuki/universal-office](https://github.com/erichideyuki/universal-office),
tag `v` + the package's version. Using the package does not change the license of
your application; changed files of Universal Office stay under the MPL-2.0.
