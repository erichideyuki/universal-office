# @universal-office/font-files-cjk

The open **CJK fonts** used by the Universal Office web components
(`<universal-write>`, `<universal-document-viewer>`, `<universal-sheet>`,
`<universal-slides>`, `<universal-slides-viewer>`) and by
`@universal-office/converter`: Noto Sans and Noto Serif in their Japanese (JP),
Simplified Chinese (SC), Traditional Chinese (TC) and Korean (KR) versions,
regular and bold. They are the open substitutes of the fonts Word, PowerPoint
and Excel fall back to for East Asian text:

| Family | Stands in for |
|---|---|
| Noto Serif JP | MS Mincho, MS PMincho, Yu Mincho |
| Noto Sans JP | MS Gothic, MS PGothic, MS UI Gothic, Yu Gothic (UI), Meiryo (UI) |
| Noto Serif SC | SimSun, NSimSun |
| Noto Sans SC | Microsoft YaHei (UI), DengXian, SimHei |
| Noto Serif TC | PMingLiU, MingLiU, MingLiU_HKSCS |
| Noto Sans TC | Microsoft JhengHei (UI) |
| Noto Serif KR | Batang, BatangChe, Gungsuh |
| Noto Sans KR | Malgun Gothic, Gulim, GulimChe, Dotum, DotumChe |

They are not metric-compatible with the Microsoft fonts (the lines can break
elsewhere than in Office), but they draw the text that would otherwise show as
empty boxes.

## Slices

A whole CJK font is 6 to 15 MB, so the fonts come cut into small slices, as
Google Fonts serves them: each slice holds a range of characters, and a page
downloads only the slices of the characters a document uses (a page of
business text in Japanese or Chinese is 0.5 to 0.9 MB, in Korean 0.2 to
0.4 MB). The 2,324 files are
`<file>-<weight>-<slice>.ttf`, for example `notosansjp-400-57.ttf`:

- `<file>`: `notosansjp`, `notoserifjp`, `notosanssc`, `notoserifsc`,
  `notosanstc`, `notoseriftc`, `notosanskr`, `notoserifkr`;
- `<weight>`: `400` (regular) or `700` (bold);
- `<slice>`: Google's slice numbers, plus `x0`, `x1`… for the characters
  Google leaves out (rare hanzi, old Hangul jamo), so nothing the fonts cover is
  lost.

`cjk-slices.json` lists, for each family, the characters of every slice and
the size and sha256 of every file. The components know the slices already (the
engine has the same table); the JSON is for checking and for other hosts.

The slices are static TrueType files (not WOFF2, not variable): instances at
weight 400 and 700 of the variable Noto TTFs of the
[google/fonts](https://github.com/google/fonts) repository, pinned by commit
and sha256.

## Installation

This package is OPTIONAL (93 MB): the components do not install it. They declare it as an optional peer
dependency at their own exact version, so install it, at that version, when your documents have Chinese,
Japanese or Korean text:

```bash
npm install @universal-office/write                 # installs font-files
npm install @universal-office/font-files-cjk@<the same version>
```

Without it, East Asian text uses the fonts of the machine on the Slides and Sheet screens, and shows the missing
glyph in Write and in the PDF exports. Like every other office suite, the components never force a CJK
download; the desktop app and universaloffice.org ship the slices themselves.

## Serving the slices

The components look for the slices in the `cjk/` subfolder of the fonts
folder (the folder of `@universal-office/font-files` that the `fonts`
attribute or `FontResolver.shared().configure({ baseUrl })` points at). Serve
THIS package's folder at that place:

```
/vendor/universal-office/
  write/              ← @universal-office/write
  font-files/         ← @universal-office/font-files
    cjk/              ← @universal-office/font-files-cjk (this package)
```

and `fonts="/vendor/universal-office/font-files"`. With a server route instead
of a copy, map `<fonts URL>/cjk/` to `node_modules/@universal-office/font-files-cjk/`.
Without the slices, East Asian text falls back to the fonts of the machine, if
any.

## License

The fonts are not MIT-licensed: they are under the **SIL Open Font License
1.1**, as stated in the `LICENSE-<file>.txt` file of each family (keep those
files with any copy of the fonts). The slices keep the fonts' names and their
licence records.
