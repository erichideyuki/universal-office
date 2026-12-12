# UniversalOffice.Fonts

Open fonts for the [Universal Office](https://universaloffice.org/) .NET converters — **optional**. Without it,
`UniversalOffice.Docx`, `.Pptx` and `.Converter` use the machine's fonts with the metric-compatible substitutes
(Carlito, Caladea, Liberation) and the symbol-font stand-ins of the native library; text in a script those fonts lack
(Arabic, Hindi, Thai, Japanese…) comes out as empty boxes on a server that has no font for it. This package brings the
open Noto families of the fonts Word, PowerPoint and Excel fall back to for those scripts:

- Noto Sans Arabic, Noto Naskh Arabic, Noto Sans/Serif Hebrew, Noto Sans Syriac, Noto Sans Thaana;
- Noto Sans Devanagari, Bengali, Gurmukhi, Gujarati, Oriya, Tamil, Telugu, Kannada, Malayalam, Sinhala;
- Noto Sans/Serif Thai, Noto Sans Lao, Khmer, Myanmar, Noto Serif Tibetan;
- Noto Serif Georgian and Armenian, Noto Sans Ethiopic, NKo, Tifinagh, Cherokee, Canadian Aboriginal, Mongolian, Yi;
- Noto Sans Math, Noto Sans Symbols 2, Noto Emoji (monochrome);
- Noto Sans and Noto Serif JP, SC, TC and KR (Japanese, Simplified and Traditional Chinese, Korean), whole.

Regular and bold where the family has them, as static TrueType files (about 165 MB on disk).

```
dotnet add package UniversalOffice.Fonts
```

Nothing else to do: the package's build targets copy the fonts into the `universal-office-fonts` folder of your app's
output (and `dotnet publish`) folder, and every converter indexes that folder when it is there — after the machine's
fonts and your `FontDirectories`, so a font installed on the machine still wins. To keep the files out of the output,
set the MSBuild property `UniversalOfficeFontsCopy` to `false` (and pass the package's `fonts/` folder in
`FontDirectories` yourself, if you want them).

The fonts are not metric-compatible with the Microsoft fonts they stand in for (a line can break elsewhere than in
Office), but they draw the text. A document that names a Noto family gets it directly.

## License

The fonts are under the **SIL Open Font License 1.1**, from the [google/fonts](https://github.com/google/fonts)
repository at a pinned commit (static instances at weight 400 and 700 of the variable files, checked by sha256); each
family's `LICENSE-<file>.txt` is next to its fonts in the package and in `universal-office-fonts`.
