# UniversalOffice.Pptx

PowerPoint presentations in .NET (net8.0) with the [Universal Office](https://universaloffice.org/) Rust core, no
Office install:

- **Open** `.pptx` and PowerPoint 97-2003 `.ppt`: slide count and size, speaker notes, save (`.ppt` → `.pptx`).
- **PDF** (one page per slide) with the Slides renderer: gradients, effects, charts, links.
- **Markdown and HTML** of the slides' text and pictures.

The native library travels in `UniversalOffice.Native` (a dependency at the same exact version, as is
`UniversalOffice.Docx`).

**One engine everywhere.** The native library is the Universal Office core, written in Rust — the same code, at the
same version, that runs as WebAssembly in the npm web components and converter and in the desktop app (Electron):
with the same fonts, a document gives the same pages and the same exports on the server as in the editors.

## Install

```
dotnet add package UniversalOffice.Pptx
```

## Use

```csharp
using UniversalOffice.Export;
using UniversalOffice.Pptx;

byte[] pdf = PptxPdf.ToPdf(File.ReadAllBytes("deck.pptx"));      // the machine's fonts + metric substitutes
string md = PptxExport.ToMarkdown(bytes);
string html = PptxExport.ToHtml(bytes, new PptxHtmlOptions { FullDocument = true });

using var deck = PptxDeck.Open(File.ReadAllBytes("old.ppt"));
Console.WriteLine($"{deck.SlideCount} slides, notes of the first: {deck.GetSlideNotes(0)}");
byte[] pptx = deck.Save();
```

A server keeps one `SlidesPdfConverter` (thread-safe; `SlidesPdfConverterOptions.FontDirectories` for extra fonts)
and passes its request's `CancellationToken`.

A deck whose XML is not valid UTF-8 is refused by `PptxDeck.Open` (`InvalidDataException`), as Word, System.Xml and the
Open XML SDK refuse such a file; `PptxDeck.Open(bytes, new PptxOpenOptions { ReplaceInvalidUtf8 = true })` opens it with
U+FFFD for the bytes that could not be read (`PptxDeck.ReplacedTextParts` names the parts), and `PptxDeck.TryOpen(bytes,
out var deck)` answers `false` instead of throwing for an unreadable file.

## Upgrading from 0.9

0.10 replaced the C#-only port with this facade over the Rust core: `PptxPdf.ToPdf` no longer needs fonts in the
options; the read model (`PptxReader`, `Slide`, `Shape`, `LayoutTextBody`) and `SetRunText` are gone; `PptxMarkdown`
and `PptxHtml` are `PptxExport.ToMarkdown`/`ToHtml`. The full mapping is in the
[changelog](https://github.com/erichideyuki/universal-office/blob/main/CHANGELOG.md).

## License

[MPL-2.0](https://www.mozilla.org/MPL/2.0/). The assembly is built from the source at
<https://github.com/erichideyuki/universal-office>, tag `v` + the package's version.
