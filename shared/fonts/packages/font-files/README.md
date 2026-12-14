# @universal-office/font-files

The open, **metric-compatible fonts** used by the Universal Office web
components (`<universal-write>`, `<universal-document-viewer>`,
`<universal-sheet>`, `<universal-slides>`, `<universal-slides-viewer>`).
They have the same character widths as the Microsoft Office fonts they stand
in for, so line, page and column breaks come out as in Office even when the
reader does not have those fonts. With them, the open Noto families that draw
the scripts the Office fonts' substitutes lack (Arabic, Hebrew, Indic, Thai…).

| Files | Family | Stands in for | License |
|---|---|---|---|
| `liberationsans-*.ttf` | Liberation Sans | Arial (and the default font of last resort) | SIL OFL 1.1 — `LICENSE-liberation.txt` |
| `liberationserif-*.ttf` | Liberation Serif | Times New Roman | SIL OFL 1.1 — `LICENSE-liberation.txt` |
| `liberationmono-*.ttf` | Liberation Mono | Courier New | SIL OFL 1.1 — `LICENSE-liberation.txt` |
| `carlito-*.ttf` | Carlito | Calibri | SIL OFL 1.1 — `LICENSE-carlito.txt` |
| `caladea-*.ttf` | Caladea | Cambria | Apache License 2.0 — `LICENSE-caladea.txt` |
| `shearwater-regular.ttf` | Shearwater | Wingdings | SIL OFL 1.1 — `LICENSE-shearwater.txt` |
| `shearwater2-regular.ttf` | Shearwater 2 | Wingdings 2 | SIL OFL 1.1 — `LICENSE-shearwater2.txt` |
| `shearwater3-regular.ttf` | Shearwater 3 | Wingdings 3 | SIL OFL 1.1 — `LICENSE-shearwater3.txt` |
| `skein-regular.ttf` | Skein | Webdings | SIL OFL 1.1 — `LICENSE-skein.txt` |
| `countersign-regular.ttf` | Countersign | Symbol | SIL OFL 1.1 — `LICENSE-countersign.txt` |
| `noto*-regular.ttf`, `noto*-bold.ttf` | 34 Noto families (below) | the fonts Office falls back to for other scripts | SIL OFL 1.1 — `LICENSE-noto*.txt` |

Each text family comes in four files: `-regular`, `-bold`, `-italic` and
`-bolditalic`. The components download a file only when a document uses that
family and style.

The five symbol fonts (from [open-metric-fonts](https://github.com/open-metric-fonts/open-metric-fonts),
regular only) hold every code of the Office font they stand in for at the same
place (the symbol `cmap`) with the same advance and line height, so a document's
Wingdings bullets, check marks and arrows keep their codes and their widths
without the Microsoft fonts. They have their own names and their own glyphs
(from Noto Sans Symbols and Symbols 2, Noto Sans Math, STIX Two Math); the
components ask for them when a document asks for the Microsoft font.

The script faces are the open [Noto](https://github.com/google/fonts) families of the
fonts Word, PowerPoint and Excel fall back to when a run's font lacks a script
(Arabic, Hebrew, the Indic scripts, Thai, Ethiopic, mathematics, emoji…). They
are not metric-compatible — the lines can break elsewhere than in Office — but
they draw the text that would otherwise show as empty boxes. Static TrueType
faces (wght 400 and 700) of the google/fonts files, made by `npm run
fonts:scripts` in the repository; each `LICENSE-<file>.txt` names the source
and its sha256.

| Files | Family | Faces | Stands in for |
|---|---|---|---|
| `notosansarabic-*.ttf` | Noto Sans Arabic | regular and bold | Arial |
| `notonaskharabic-*.ttf` | Noto Naskh Arabic | regular and bold | Times New Roman |
| `notosanshebrew-*.ttf` | Noto Sans Hebrew | regular and bold | Arial |
| `notoserifhebrew-*.ttf` | Noto Serif Hebrew | regular and bold | Times New Roman |
| `notosanssyriac-*.ttf` | Noto Sans Syriac | regular and bold | Segoe UI Historic |
| `notosansthaana-*.ttf` | Noto Sans Thaana | regular and bold | MV Boli |
| `notosansdevanagari-*.ttf` | Noto Sans Devanagari | regular and bold | Nirmala UI, Mangal |
| `notosansbengali-*.ttf` | Noto Sans Bengali | regular and bold | Nirmala UI, Vrinda |
| `notosansgurmukhi-*.ttf` | Noto Sans Gurmukhi | regular and bold | Nirmala UI, Raavi |
| `notosansgujarati-*.ttf` | Noto Sans Gujarati | regular and bold | Nirmala UI, Shruti |
| `notosansoriya-*.ttf` | Noto Sans Oriya | regular and bold | Nirmala UI, Kalinga |
| `notosanstamil-*.ttf` | Noto Sans Tamil | regular and bold | Nirmala UI, Latha |
| `notosanstelugu-*.ttf` | Noto Sans Telugu | regular and bold | Nirmala UI, Gautami |
| `notosanskannada-*.ttf` | Noto Sans Kannada | regular and bold | Nirmala UI, Tunga |
| `notosansmalayalam-*.ttf` | Noto Sans Malayalam | regular and bold | Nirmala UI, Kartika |
| `notosanssinhala-*.ttf` | Noto Sans Sinhala | regular and bold | Nirmala UI, Iskoola Pota |
| `notosansthai-*.ttf` | Noto Sans Thai | regular and bold | Leelawadee UI, Leelawadee, Tahoma, Cordia New, Browallia New |
| `notoserifthai-*.ttf` | Noto Serif Thai | regular and bold | Angsana New |
| `notosanslao-*.ttf` | Noto Sans Lao | regular and bold | Leelawadee UI, Dokchampa, Lao UI |
| `notosanskhmer-*.ttf` | Noto Sans Khmer | regular and bold | Leelawadee UI, Daunpenh, Khmer UI |
| `notosansmyanmar-*.ttf` | Noto Sans Myanmar | regular and bold | Myanmar Text |
| `notoseriftibetan-*.ttf` | Noto Serif Tibetan | regular and bold | Microsoft Himalaya |
| `notoserifgeorgian-*.ttf` | Noto Serif Georgian | regular and bold | Sylfaen |
| `notoserifarmenian-*.ttf` | Noto Serif Armenian | regular and bold | Sylfaen |
| `notosansethiopic-*.ttf` | Noto Sans Ethiopic | regular and bold | Ebrima |
| `notosansnko-*.ttf` | Noto Sans NKo | regular only | Ebrima |
| `notosanstifinagh-*.ttf` | Noto Sans Tifinagh | regular only | Ebrima |
| `notosanscherokee-*.ttf` | Noto Sans Cherokee | regular and bold | Gadugi |
| `notosanscanadianaboriginal-*.ttf` | Noto Sans Canadian Aboriginal | regular and bold | Gadugi |
| `notosansmongolian-*.ttf` | Noto Sans Mongolian | regular only | Mongolian Baiti |
| `notosansyi-*.ttf` | Noto Sans Yi | regular only | Microsoft Yi Baiti |
| `notosanssymbols2-*.ttf` | Noto Sans Symbols 2 | regular only | Segoe UI Symbol |
| `notosansmath-*.ttf` | Noto Sans Math | regular only | Cambria Math |
| `notoemoji-*.ttf` | Noto Emoji | regular and bold | Segoe UI Emoji |

Chinese, Japanese and Korean are a separate, OPTIONAL package,
`@universal-office/font-files-cjk` (Noto Sans/Serif JP, SC, TC and KR cut
into small slices served from a `cjk/` subfolder of this folder; 93 MB, so
the components do not install it).

## Installation

You normally do not install this package yourself: the components depend on
it with an exact version, so npm installs it next to them.

```bash
npm install @universal-office/write   # also installs @universal-office/font-files
```

## Serving the fonts

Serve the package folder as static files and point the component at it — the
folder itself, not a `fonts/` subfolder:

```html
<universal-write fonts="/node_modules/@universal-office/font-files"></universal-write>
```

or, for every component on the page:

```js
import { FontResolver } from '@universal-office/write';

FontResolver.shared().configure({ baseUrl: '/node_modules/@universal-office/font-files' });
```

If you copy the packages to your own static folder, keep one subfolder per
package, as npm lays them out in the scope:

```
/vendor/universal-office/
  write/          ← @universal-office/write
  font-files/     ← @universal-office/font-files (this package)
```

and use `fonts="/vendor/universal-office/font-files"`. The
`<universal-document-viewer>` finds this sibling folder on its own when the
`fonts` attribute is not set.

## License

The fonts are not MIT-licensed: Liberation, Carlito, the symbol fonts and the
Noto families are under the **SIL Open Font License 1.1** and Caladea under the
**Apache License 2.0**, as
stated in the `LICENSE-*.txt` files next to them (keep those files with any
copy of the fonts).
