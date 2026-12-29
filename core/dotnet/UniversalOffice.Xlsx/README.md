# UniversalOffice.Xlsx

Excel workbooks in .NET (net8.0) with the [Universal Office](https://universaloffice.org/) Rust core, no Office
install:

- **Open** `.xlsx` and Excel 97-2003 `.xls`; list sheets; read cells (typed value, displayed text, formula in your
  language and canonical, style essentials).
- **Edit** with Excel's entry rules (numbers, dates, formulas in `pt-BR` or `en-US`), number formats, merges, clear,
  new sheets, recalculate, undo and redo; **save** without losing what the file holds; `.xls` → `.xlsx`.
- **Export** to CSV, TSV, ODS, SpreadsheetML 2003, HTML, Markdown and PDF (as Excel prints, or the converter's grid).

The native library travels in `UniversalOffice.Native` (a dependency at the same exact version, as is
`UniversalOffice.Docx`).

**One engine everywhere.** The native library is the Universal Office core, written in Rust — the same code, at the
same version, that runs as WebAssembly in the npm web components and converter and in the desktop app (Electron):
with the same fonts, a document gives the same pages and the same exports on the server as in the editors.

## Install

```
dotnet add package UniversalOffice.Xlsx
```

## Read and edit

```csharp
using UniversalOffice.Xlsx;

using var wb = XlsxWorkbook.Open(File.ReadAllBytes("budget.xlsx"));
foreach (var cell in wb.ReadSheet(0, XlsxReadOptions.Formulas))
    Console.WriteLine($"{cell.Column},{cell.Row}: {cell.Display}");
wb.SetCellText(0, "B2", "=SUM(B3:B10)");
byte[] saved = wb.Save();
```

A workbook whose XML is not valid UTF-8 is refused (`InvalidDataException`), as Word, System.Xml and the Open XML SDK refuse
such a file; `XlsxOpenOptions.ReplaceInvalidUtf8 = true` opens it with U+FFFD for the bytes that could not be read
(`XlsxWorkbook.ReplacedTextParts` names the parts), and `XlsxWorkbook.TryOpen(bytes, options, out var wb)` answers `false`
instead of throwing for an unreadable file (limits and cancellation still throw).

## Export

```csharp
string md = XlsxExport.ToMarkdown(bytes);
string csv = XlsxExport.ToCsv(bytes, new XlsxCsvOptions { Delimiter = "," });
byte[] pdf = XlsxExport.ToPdf(bytes, new XlsxPdfOptions
{
    Fonts = new List<XlsxPdfFont> { new() { Data = File.ReadAllBytes("Carlito-Regular.ttf") } },
});
```

Displayed numbers and dates follow `XlsxExportOptions.Culture` / `XlsxOpenOptions` (the pt-BR display when none is
given). Untrusted workbooks are bounded (`OfficeLimitExceededException`); damaged ones are `InvalidDataException`.

## Upgrading from 0.9

0.10 replaced the C#-only port with this facade over the Rust core: the package reader (`XlsxPackage`, `XlsxReader`,
`Worksheet`) and the XML setters became `XlsxWorkbook`; the exporters moved to `XlsxExport` with the same outputs. The
full mapping is in the [changelog](https://github.com/erichideyuki/universal-office/blob/main/CHANGELOG.md).

## License

[MPL-2.0](https://www.mozilla.org/MPL/2.0/). The assembly is built from the source at
<https://github.com/erichideyuki/universal-office>, tag `v` + the package's version.
