# UniversalOffice.Docx

Word documents in .NET (net8.0) with the [Universal Office](https://universaloffice.org/) Rust core, no Office
install:

- **Editing API**: open, sanitize, apply content to templates, replace `#{...}` parameters, write formatted content,
  fields, shapes and plugin inlines, save without losing what the file holds.
- **PDF** with a Word-compatible layout engine (the same engine as the `<universal-write>` editor), from `.docx` and
  Word 97-2003 `.doc`.
- **Markdown and HTML** (not paginated: the final view of tracked changes, tables, lists, notes, comments).
- **`.doc` → `.docx`** conversion and **document comparison**.

The engine is a native library (the Rust core over a C ABI) for win-x64, win-arm64, linux-x64, linux-musl-x64
(Alpine), linux-arm64, osx-x64 and osx-arm64, in the package `UniversalOffice.Native` (a dependency at the same
exact version, installed with this one: `runtimes/<rid>/native/`). `UniversalOffice.Xlsx`,
`UniversalOffice.Pptx` and `UniversalOffice.Converter` use the same library through this package.

**One engine everywhere.** The native library is the Universal Office core, written in Rust — the same code, at the
same version, that runs as WebAssembly in the npm web components and converter and in the desktop app (Electron):
with the same fonts, a document gives the same pages and the same exports on the server as in the editors.

## Install

```
dotnet add package UniversalOffice.Docx
```

## PDF

```csharp
using UniversalOffice.DocxLayout;
using UniversalOffice.Export;

byte[] pdf = DocxPdf.ToPdf(File.ReadAllBytes("contract.docx"));   // .docx or .doc

// a server: one converter per process (thread-safe), the request's token, the hyphenation languages
var pdf2 = DocxLayoutPipeline.ToPdf(docx, SubstituteFontProvider.Shared,
    new LayoutOptions { HyphenationLanguages = ["pt-BR", "en", "es"] }, null, cancellationToken);
```

Fonts: the machine's fonts with the metric-compatible substitutes (Calibri → Carlito, Cambria → Caladea, Arial →
Liberation Sans, Times New Roman → Liberation Serif, Courier New → Liberation Mono). On a Linux server install them
(`apt-get install fonts-liberation fonts-crosextra-carlito fonts-crosextra-caladea`) or pass folders in
`DocxPdfConverterOptions.FontDirectories`. Fonts embedded in the document come first. Text and bullets in Symbol,
Wingdings, Wingdings 2, Wingdings 3 or Webdings (proprietary, never on a Linux server) need nothing installed: the
native library carries their open stand-ins (Countersign, Shearwater, Shearwater 2, Shearwater 3, Skein — SIL OFL 1.1,
from open-metric-fonts), with every code of the original at its advance and line height, and finds them with no font
folder; the machine's own Wingdings still wins when it has it.

Other scripts (optional): `dotnet add package UniversalOffice.Fonts` adds the open Noto families of the scripts the
substitutes above lack — Arabic, Hebrew, the Indic scripts, Thai, Lao, Khmer, Myanmar, Tibetan, Georgian, Armenian,
Ethiopic, Cherokee, Mongolian, Yi, mathematics, symbols, emoji — and the whole Noto Sans/Serif JP, SC, TC and KR (SIL
OFL 1.1, about 165 MB on disk). Its build targets copy them into the `universal-office-fonts` folder of the app's output
and publish folders, and `DocxPdfConverter` (and so `DocxPdf`, the Slides converter of UniversalOffice.Pptx and
UniversalOffice.Converter) indexes that folder whenever it is there, after the machine's fonts and your
`FontDirectories`: no configuration, and the machine's own fonts still win. To keep the files out of the output set the
MSBuild property `UniversalOfficeFontsCopy` to `false` and pass a folder in `FontDirectories` yourself.

## Markdown, HTML, .doc

```csharp
using UniversalOffice.DocBinary;
using UniversalOffice.Export;

string md = DocxExport.ToMarkdown(docx);
string html = DocxExport.ToHtml(docx, new DocxHtmlOptions { Title = "Report", Images = "omit" });
byte[] converted = DocBinary.ConvertDocToDocx(File.ReadAllBytes("old.doc"));
```

## Editing

```csharp
using UniversalOffice.Docx.Editing;

using var doc = DocxDocument.Open(bytes);
DocxSanitizer.Sanitize(doc, DocxSanitizeOptions.Content);
DocxText.ReplaceParameter(doc, "Title", "Policy");
byte[] result = doc.Save();
```

`RemoveUnsafeContent` (on in `DocxSanitizeOptions.Content` and `.Output`) keeps a closed list at the package root
(`_rels/.rels`): the main document, the core, extended (app) and custom properties, the thumbnail and the sensitivity label
(`docMetadata/LabelInfo.xml`), in their Transitional and Strict spellings. Every other root relationship is removed, with the
parts only it reached (they are dropped at save): ribbon customizations (`customUI`, both versions), add-in task panes that
open with the document, the digital signature (no longer valid once the bytes change), unknown types and every external
relationship. Text, properties, the sensitivity label and the thumbnail are kept.

Untrusted input is bounded: package, XML depth, fields and layout limits throw `OfficeLimitExceededException`; damaged
input is `InvalidDataException`; every long call takes a `CancellationToken`.

Replacing markers in a template that came from a user: `DocxText.Replace` / `ReplaceParameter(s)`,
`DocxShapes.ReplaceTextWithImage`, `DocxCustomInlines.ReplaceText` and `DocxTableRowTemplate.Append` are linear in the
paragraph and its occurrences (20,000 markers in one paragraph take milliseconds), and each call is capped: before
changing anything it estimates what it would add to each part, and above `DocxLimits.Package.MaxPartBytes` (256 MiB) or
`DocxLimits.MaxXmlElements` (20,000,000) per part, or `MaxTotalBytes` in all, it throws `OfficeLimitExceededException`
(`Stage` = `"edit"`, `PartName` = the part) and leaves the document as it was — a 3 KB upload with a million markers
replaced by a 1 KB value would be a 1 GB document. The caps are those of the open options; change them on the open
document with `Limits`. Pass the request's token too, with a timeout if you want one; a cancelled call throws
`OperationCanceledException` within milliseconds and leaves the document exactly as it was before the call:

```csharp
using var cts = CancellationTokenSource.CreateLinkedTokenSource(requestAborted);
cts.CancelAfter(TimeSpan.FromSeconds(5));
doc.Limits = doc.Limits with { Package = new OpcPackageLimits { MaxPartBytes = 32L << 20 }, MaxXmlElements = 2_000_000 };
try
{
    DocxText.ReplaceParameters(doc, values, cts.Token);      // all replaced, or none
    DocxShapes.ReplaceTextWithImage(doc, "#{Logo}", png, maxWidthPt: 120, ct: cts.Token);
}
catch (OfficeLimitExceededException e) when (e.Stage == "edit")
{
    // the template would grow past the caps: nothing was replaced by this call
}
```

An XML part that is not valid UTF-8 is damaged input: refused by default, as Word, System.Xml and the Open XML SDK refuse
it. To open such a file anyway, with U+FFFD for the bytes that could not be read, opt in; `TryOpen` answers `false` instead
of throwing for any unreadable file (limits and null arguments still throw):

```csharp
var options = new DocxOpenOptions { Limits = DocxLimits.Default, ReplaceInvalidUtf8 = true };
if (DocxDocument.TryOpen(bytes, options, out var doc))
{
    using (doc)
    {
        if (doc.ReplacedTextParts.Count > 0) Console.WriteLine($"recovered: {string.Join(", ", doc.ReplacedTextParts)}");
    }
}
```

## Upgrading from 0.9

0.10 replaced the C#-only port with this facade over the Rust core. The Editing API and `DocxLayoutPipeline.ToPdf` are
source compatible; the read model (`DocumentReader`, `FullDocument`, `DocxPackage`, the layout tree) and the font
provider types are gone, and `UniversalOffice.Core` has no successor. The full list is in the
[changelog](https://github.com/erichideyuki/universal-office/blob/main/CHANGELOG.md).

## License

[MPL-2.0](https://www.mozilla.org/MPL/2.0/). The assembly is built from the source at
<https://github.com/erichideyuki/universal-office>, tag `v` + the package's version.
The native library carries third-party Rust code and the hyph-utf8 hyphenation patterns; their notices are in
`licenses/rust/` inside the `UniversalOffice.Native` package.
