# UniversalOffice.Converter

Convert DOCX, XLSX, PPTX and PDF files to HTML, PDF or Markdown in .NET, without Microsoft Office. The .NET
counterpart of the [`@universal-office/converter`](https://www.npmjs.com/package/@universal-office/converter) npm
package, part of [Universal Office](https://universaloffice.org/): the Office formats go through the Rust core
(`UniversalOffice.Docx`, `.Xlsx` and `.Pptx`, whose native library this package uses); PDF input is read with
[PdfPig](https://github.com/UglyToad/PdfPig).

| Input | HTML | PDF | Markdown |
| --- | --- | --- | --- |
| DOCX | yes | yes (layout engine) | yes |
| XLSX | yes | yes (needs a TrueType font) | yes |
| PPTX | yes | yes | yes |
| PDF | text-based HTML | identity | text-based Markdown |

```csharp
using UniversalOffice.Converter;

ConversionResult result = await OfficeConverter.Default.ConvertAsync(bytes, new ConversionRequest("markdown"));
string markdown = result.Text!;

byte[] pdf = Converter.Convert(docx, new ConversionRequest("pdf")).Bytes!;
```

The source format is detected from the file contents; pass `Source` in the request to override it. The options of
each pair are the facades' own: `DocxHtmlOptions`, `DocxMarkdownOptions`, `LayoutOptions` (DOCX → PDF),
`XlsxHtmlOptions`, `XlsxExportOptions`, `XlsxPdfOptions` (with `Fonts`), `PptxHtmlOptions`, `PptxMarkdownOptions`,
`SlidesPdfOptions`, `PdfMarkdownOptions`. `OfficeConverter.Register(source, target, handler)` adds new pairs, on an
instance from `OfficeConverter.CreateDefault()`.

**One engine everywhere.** The native library is the Universal Office core, written in Rust — the same code, at the
same version, that runs as WebAssembly in the npm web components and converter and in the desktop app (Electron):
with the same fonts, a document gives the same pages and the same exports on the server as in the editors.

## Upgrading from 0.9

0.10 converts with the Rust core instead of the package's own C# copies: DOCX → PDF no longer needs a
`List<PdfFontSource>` (it is the full layout engine with the machine's fonts), PPTX → PDF no longer needs fonts,
XLSX → PDF takes `XlsxPdfOptions`. Outputs change where the old copies differed from the engines. Details in the
[changelog](https://github.com/erichideyuki/universal-office/blob/main/CHANGELOG.md).

## License

[MPL-2.0](https://www.mozilla.org/MPL/2.0/). The assembly is built from the source at
<https://github.com/erichideyuki/universal-office>, tag `v` + the package's version.
PdfPig is Apache-2.0 (a NuGet dependency).
