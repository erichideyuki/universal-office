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
`DocxPdfConverterOptions.FontDirectories`. Fonts embedded in the document come first.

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

Untrusted input is bounded: package, XML depth, fields and layout limits throw `OfficeLimitExceededException`; damaged
input is `InvalidDataException`; every long call takes a `CancellationToken`.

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

MIT. The native library carries third-party Rust code and the hyph-utf8 hyphenation patterns; their notices are in
`licenses/rust/` inside the `UniversalOffice.Native` package.
