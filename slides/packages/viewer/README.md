# @universal-office/slides-viewer

The `<universal-slides-viewer>` web component: plays **.pptx and .ppt**
presentations faithful to Microsoft PowerPoint — slide transitions, entrance,
emphasis and exit animations, timings, media, charts, SmartArt and tables —
with a player-style control bar, like the browser's `<video>`.

![The slides viewer: transitions, animations and controls](../../../site/assets/gifs/slides-viewer.gif)

- Slide show (F5-style) with click steps, or automatic playback with the
  file's timings
- Control bar: previous/next, play, mute, thumbnails, speaker notes,
  download, present, full screen and a seekable progress bar
- Fonts embedded in the file are used; missing ones fall back like PowerPoint
- Hidden items stay hidden, as in PowerPoint's slide show: hidden slides are
  skipped and hidden shapes (Selection Pane) are not drawn
- Text hyperlinks open in a new tab — each link its own address
- Accessible: a text version of each slide for screen readers, announced on
  every change; full keyboard support; English, Portuguese and Spanish UI
- Any control can be removed or restyled from outside

**One engine everywhere.** This package runs the Universal Office core, written in Rust and compiled to
WebAssembly. The other npm packages, the .NET packages on NuGet (the same core as a native library) and the desktop
app (Electron) are built from the same code at the same version: with the same fonts, a document gives the same
pages and the same exports in each.

## Installation

```bash
npm install @universal-office/slides-viewer
```

All the code is inside the package: one ES module plus a folder that must be
served next to it. Its dependency is `@universal-office/fonts` (pinned to an exact version), the open
fonts. The Chinese, Japanese and Korean substitutes, `@universal-office/fonts-cjk`, are optional: `npm install @universal-office/fonts-cjk` at this package's version when your documents have Chinese, Japanese or Korean text — it is not installed with this package (93 MB); without
them that text uses the fonts of the machine.

| Path | What it is |
|---|---|
| `index.js` | The component (registers `<universal-slides-viewer>` on import) |
| `chunks/` | Parts loaded on demand |
| `@universal-office/fonts` | Open fonts used as metric-compatible substitutes — point `fonts` at this package's folder |
| `@universal-office/fonts-cjk` | Optional: the Chinese, Japanese and Korean substitutes in slices, served as `<fonts>/cjk/` or as the sibling folder of `fonts` |

```js
import '@universal-office/slides-viewer';
```

```html
<universal-slides-viewer src="/pitch.pptx" fonts="/node_modules/@universal-office/fonts"
  style="display:block; aspect-ratio:16/9"></universal-slides-viewer>
```

Give the element a size with CSS — the slide is fitted inside, and the rest
is letterbox.

## Attributes

| Attribute | Description |
|---|---|
| `src` | Presentation to fetch (same origin or CORS). The file name is used for the download and the accessible name. |
| `fonts` | Folder with the open fonts (the `@universal-office/fonts` package). Read on the first load. Text in a script the deck's fonts lack falls back as in PowerPoint (MS Gothic, Arial for Arabic, Angsana New for Thai…) and, without those fonts, to their open substitutes from this folder (Noto Sans Arabic, Noto Serif Thai…; the CJK ones in slices from `<fonts>/cjk/` or `../fonts-cjk/`), each fetched only when text on screen needs it. |
| `nocontrols` | Removes the whole control bar. |
| `no<item>` | Removes one control: `nonav`, `nocounter`, `noplay`, `nomute`, `nothumbnails`, `nonotes`, `nodownload`, `nopresent`, `nofullscreen`, `noprogress`. Items that do not apply hide themselves (mute without media, notes without notes). |
| `lang` | UI language (`en` · `pt` · `es`; any region: `es-MX`, `es-419`… → Spanish). Without it: the first of Spanish/Portuguese/English the browser prefers (`es-*` → Spanish, `pt-*` → Portuguese), otherwise English. |
| `link-schemes` | Hyperlinks open only `http`, `https` and `mailto` (in a new tab, `noopener,noreferrer`); `link-schemes="any"` opens any address of the file. |

## The engine (WebAssembly required)

The presentation runs in the Rust core compiled to WebAssembly: layout, painting, animations, the slide show and the playback
all come from `chunks/uo-slides.wasm` (`chunks/uo-slides-ppt.wasm` is loaded only for a legacy `.ppt`). Serve both next to the
other files of `chunks/` with the `application/wasm` type; a strict CSP needs `'wasm-unsafe-eval'`. There is no other engine:
in a browser without WebAssembly (or when the module cannot be loaded) the element shows an error message in place of the
slide and dispatches `us-engine-error` with `reason: 'no-webassembly'` or `'load'`.

- The module is loaded when the element connects (`src` waits for it). With the module ready `loadPptx` opens the file at
  once; called before that (or for a `.ppt`), the file opens when the module arrives: `await viewer.rustReady()`, or listen
  for `us-loaded` / `us-engine-error`.
- One module per page: `UniversalSlidesViewerElement.configureEngine({ wasm, ppt })` gives other locations (a URL, bytes or a
  `Response`) before the first element connects.
- If the module stops (a WebAssembly trap), the viewer dispatches `us-engine-error`, reopens the file in a fresh instance by
  itself and dispatches `us-engine-recovered`.

## Methods

| Method | Description |
|---|---|
| `loadPptx(bytes: Uint8Array)` | Opens .pptx or .ppt. With the engine ready, throws on an invalid file and keeps the current one; before that, the file opens when the engine arrives (`rustReady()`). |
| `rustReady()` | Resolves when the last open (or a recovery) finished — `us-loaded` or `us-engine-error` tell which. |
| `getSlideCount()` · `getSlideIndex()` · `selectSlide(i)` · `next()` · `prev()` | Navigation (0-based) over the visible slides: hidden slides (`show="0"`) are left out of the count, the indexes, the thumbnails and the screen-reader text (when every slide is hidden, all are shown). |
| `present(from?, opts?)` · `stopPresentation()` · `isPresenting()` | Slide show. `from = 'start'` begins at the first visible slide. Call from a user gesture (full screen needs one). |
| `play(opts?)` · `stopPlayback()` · `isPlaying()` | Automatic playback with the file's timings. |
| `getSlideNotes(i)` | Speaker notes as plain text. |
| `renderSlideToCanvas(i, canvas, width = 1280)` | Renders a slide at an exact size — e.g. to export a PNG. |
| `renderThumbnail(i, canvas)` | Renders a slide fitted into a canvas. |
| `toggleFullscreen()` · `fontsReady()` | Full screen without presenting; wait for fonts. |

`present()` options (defaults come from the file's slide-show settings):
`{ useTimings, loop, fullscreen, animations, kiosk }`. `play()` options:
`{ from, loop, useTimings, defaultSlideMs, media: 'realtime' | 'seek' }`; it returns the timeline
`{ slides: { index, startMs, endMs, animStartMs, transitionMs, animEndMs }[], durationMs, tickMs, mediaClock }`.
The slide range of the file's slide-show settings counts the slides by their
position in the file, hidden ones included, as in PowerPoint.

Clicking a text hyperlink opens that link's address in a new tab
(`noopener,noreferrer`; only `http`, `https` and `mailto` unless `link-schemes="any"`),
and the pointer becomes a hand only over a link. A link covered by a filled shape
on top of it does not open.

## Events

| Event | `detail` | When |
|---|---|---|
| `us-text-recovered` | `{ parts }` | Just before `us-loaded`: the presentation had damaged text (an XML part that is not valid UTF-8), read with U+FFFD for the bytes that could not be decoded (Word refuses such a file); `viewer.recovered` / `viewer.recoveredParts` say the same. |
| `us-loaded` | `{ count }` | A presentation finished loading (`count` = visible slides). |
| `us-error` | `{ src, error }` | `src` could not be fetched or read. |
| `us-slide` | `{ index }` (`{ index, step, steps }` while presenting) | The slide changed. |
| `us-step` | `{ index, step, steps }` | A click step while presenting. |
| `us-present-end` | `{ index }` | The slide show ended. |
| `us-playback-end` | — | Automatic playback ended. |
| `us-image` | `{ part }` | An image finished decoding (redraw your own thumbnails). |
| `us-download` | `{ bytes, filename }` | Download button. **Cancelable** — `preventDefault()` to handle the file yourself. |
| `us-engine-error` | `{ engine: 'rust', error, reason? }` | The engine could not run (`reason: 'no-webassembly'` or `'load'`: the element shows an error), a file opened asynchronously was refused, or the module stopped. |
| `us-engine-recovered` | `{ engine: 'rust' }` | After a stop of the module, the file was reopened in a fresh instance. |

## Styling

Each property first reads `--upv-<name>`, then the shared `--uo-<name>`
(one theme for both viewers):

| Property | Default |
|---|---|
| `--upv-background` | `#000` (letterbox) |
| `--upv-focus-color` | `#4ea1ff` |
| `--upv-controls-color` · `--upv-controls-size` · `--upv-controls-bg` · `--upv-controls-hover-bg` | `#fff` · `22px` · dark gradient · translucent white |
| `--upv-progress-color` · `--upv-progress-track` · `--upv-progress-height` | `#fff` · translucent white · `3px` |
| `--upv-notes-height` · `--upv-thumbnails-bg` | `28%` · translucent black |

Parts for `::part()`: `controls`, `progress`, `progress-value`, `counter`,
`thumbnails`, `thumbnail`, `notes`, `slide-text`, `button` and
`button-<name>` (`prev`, `play`, `next`, `mute`, `thumbnails`, `notes`,
`download`, `present`, `fullscreen`), and `error` (the engine's error
message, `role="alert"`). The bar hides itself after 2.5 s without movement.

```css
universal-slides-viewer {
  --uo-progress-color: #e91e63;
  --upv-controls-size: 26px;
}
universal-slides-viewer::part(button-present) { display: none; }
```

## Keyboard

| Keys | Navigating | Presenting |
|---|---|---|
| → · PageDown · Space (also ↓ Enter N when presenting) | Next slide | Next step |
| ← · PageUp (also ↑ Backspace P when presenting) | Previous slide | Previous step |
| Home · End | First / last slide | First / last slide |
| F | Full screen | — |
| Esc | Stop playback | End the slide show |

## Formats

Input: `.pptx` (and `.pptm`, `.ppsx`, `.potx`…) and `.ppt` (PowerPoint
97–2003, converted in memory). Output: the original file (download), PNG via
`renderSlideToCanvas`.

## License

[MPL-2.0](https://www.mozilla.org/MPL/2.0/) (`LICENSE`). The minified code and the WebAssembly modules are built from the source at
[github.com/erichideyuki/universal-office](https://github.com/erichideyuki/universal-office),
tag `v` + the package's version. Using the package does not change the license of
your application; changed files of Universal Office stay under the MPL-2.0.

The fonts (`@universal-office/fonts`) are under the SIL OFL 1.1
and the Apache License 2.0.
