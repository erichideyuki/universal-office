using System.Globalization;
using System.IO.Compression;
using System.Text;
using Xunit;

namespace UniversalOffice.Xlsx.Tests;

/// <summary>The Sheet exporters of the facade (<see cref="XlsxExport"/>) over <c>uo_xlsx_export</c>: every format, the sheet by
/// index and by name, errors by class, a .xls, cancellation, and the byte-for-byte equality with the native digests
/// (uo-ffi tests/parity/sheet-export-native.tsv, written by tests/sheet_export_abi.rs).</summary>
public class ExportTests
{
    private static byte[] Demo() => Fixtures.Read("sheet/samples/demo.xlsx");
    private static byte[] Sheets() => Fixtures.Read("core/crates/uo-xlsx/tests/captures/workbooks/export/ex-sheets.xlsx");

    /// <summary>The four Carlito faces, as the Rust test loads them.</summary>
    private static List<XlsxPdfFont> Carlito() =>
        new[] { ("regular", false, false), ("bold", true, false), ("italic", false, true), ("bolditalic", true, true) }
            .Select(f => new XlsxPdfFont { Data = Fixtures.Read($"shared/fonts/files/carlito-{f.Item1}.ttf"), Bold = f.Item2, Italic = f.Item3 })
            .ToList();

    private static Dictionary<string, string> NativeDigests() =>
        File.ReadLines(Path.Combine(Fixtures.Core, "crates", "uo-ffi", "tests", "parity", "sheet-export-native.tsv"))
            .Where(l => l.Length > 0).Select(l => l.Split('\t')).ToDictionary(p => p[0], p => p[1]);

    private static byte[] Utf8(string s) => new UTF8Encoding(false).GetBytes(s);

    [Fact]
    public void Every_format_exports_demo_with_its_marks()
    {
        var xlsx = Demo();
        var csv = XlsxExport.ToCsv(xlsx, new XlsxCsvOptions { Trusted = true });
        Assert.Contains(';', csv);
        Assert.EndsWith("\r\n", csv);
        Assert.Contains("Produto;Quantidade", csv);
        Assert.NotEmpty(XlsxExport.ToTsv(xlsx));
        Assert.Contains('\t', XlsxExport.ToTsv(xlsx));
        var ods = XlsxExport.ToOds(xlsx);
        using (var zip = new ZipArchive(new MemoryStream(ods)))
        {
            Assert.Equal("mimetype", zip.Entries[0].FullName);
            Assert.Equal("application/vnd.oasis.opendocument.spreadsheet", new StreamReader(zip.Entries[0].Open()).ReadToEnd());
        }
        Assert.Contains("mso-application", XlsxExport.ToXml2003(xlsx));
        Assert.Contains("<table", XlsxExport.ToHtml(xlsx));
        Assert.Contains("|", XlsxExport.ToMarkdown(xlsx));
        var pdf = XlsxExport.ToPdf(xlsx, new XlsxPdfOptions { Fonts = Carlito() });
        Assert.Equal("%PDF-", Encoding.ASCII.GetString(pdf, 0, 5));
    }

    [Fact]
    public void The_exports_of_demo_equal_the_native_digests_byte_for_byte()
    {
        var xlsx = Demo();
        var want = NativeDigests();
        var opt = new XlsxExportOptions { Trusted = true };
        Assert.Equal(want["csv"], Fixtures.Digest(Utf8(XlsxExport.ToCsv(xlsx, new XlsxCsvOptions { Trusted = true }))));
        Assert.Equal(want["tsv"], Fixtures.Digest(Utf8(XlsxExport.ToTsv(xlsx, opt))));
        Assert.Equal(want["ods"], Fixtures.Digest(XlsxExport.ToOds(xlsx, opt)));
        Assert.Equal(want["xml2003"], Fixtures.Digest(Utf8(XlsxExport.ToXml2003(xlsx, opt))));
        Assert.Equal(want["html"], Fixtures.Digest(Utf8(XlsxExport.ToHtml(xlsx, new XlsxHtmlOptions { Trusted = true }))));
        Assert.Equal(want["markdown"], Fixtures.Digest(Utf8(XlsxExport.ToMarkdown(xlsx, opt))));
        // the native digest is the converter's grid (the Excel print layout has its own oracle in uo-xlsx)
        Assert.Equal(want["pdf"], Fixtures.Digest(XlsxExport.ToPdf(xlsx, new XlsxPdfOptions { Trusted = true, Fonts = Carlito(), Pagination = XlsxPdfPagination.Converter })));
        // untrusted (the default) is the same output
        Assert.Equal(want["csv"], Fixtures.Digest(Utf8(XlsxExport.ToCsv(xlsx))));
    }

    [Fact]
    public void The_sheet_is_picked_by_index_or_by_name()
    {
        var xlsx = Sheets();
        var first = XlsxExport.ToCsv(xlsx, new XlsxCsvOptions { SheetIndex = 0 });
        Assert.Equal(first, XlsxExport.ToCsv(xlsx, new XlsxCsvOptions { SheetName = "Vis \"1\"" }));
        var fourth = XlsxExport.ToCsv(xlsx, new XlsxCsvOptions { SheetIndex = 3 });
        Assert.Equal(fourth, XlsxExport.ToCsv(xlsx, new XlsxCsvOptions { SheetName = "Vis <4>" }));
        Assert.NotEqual(first, fourth);
        // the index wins over the name
        Assert.Equal(first, XlsxExport.ToCsv(xlsx, new XlsxCsvOptions { SheetIndex = 0, SheetName = "nope" }));
        // every visible sheet by default: the HTML names them
        var html = XlsxExport.ToHtml(xlsx);
        Assert.Contains("Vis &lt;4&gt;", html);
    }

    [Fact]
    public void A_missing_sheet_is_an_argument_out_of_range()
    {
        var xlsx = Sheets();
        Assert.Throws<ArgumentOutOfRangeException>(() => XlsxExport.ToCsv(xlsx, new XlsxCsvOptions { SheetIndex = 99 }));
        Assert.Throws<ArgumentOutOfRangeException>(() => XlsxExport.ToCsv(xlsx, new XlsxCsvOptions { SheetIndex = -5 }));
        Assert.Throws<ArgumentOutOfRangeException>(() => XlsxExport.ToHtml(xlsx, new XlsxHtmlOptions { SheetName = "nope" }));
        Assert.Throws<ArgumentOutOfRangeException>(() => XlsxExport.ToOds(xlsx, new XlsxExportOptions { SheetName = "" }));
    }

    [Fact]
    public void A_pdf_needs_fonts_and_a_finite_margin()
    {
        var xlsx = Demo();
        Assert.Throws<ArgumentException>(() => XlsxExport.ToPdf(xlsx, new XlsxPdfOptions()));
        Assert.Throws<ArgumentException>(() => XlsxExport.ToPdf(xlsx, new XlsxPdfOptions { Fonts = new List<XlsxPdfFont> { new() { Data = new byte[] { 1, 2, 3 } } } }));
        Assert.Throws<ArgumentException>(() => XlsxExport.ToPdf(xlsx, new XlsxPdfOptions { Fonts = Carlito(), MarginPt = -1 }));
        Assert.Throws<ArgumentException>(() => XlsxExport.ToPdf(xlsx, new XlsxPdfOptions { Fonts = Carlito(), MarginPt = double.PositiveInfinity }));
        Assert.Throws<ArgumentNullException>(() => XlsxExport.ToPdf(xlsx, null!));
        var wide = XlsxExport.ToPdf(xlsx, new XlsxPdfOptions { Fonts = Carlito(), MarginPt = 72, Pagination = XlsxPdfPagination.Converter });
        Assert.NotEqual(Fixtures.Digest(wide), NativeDigests()["pdf"]);
    }

    private static int Pages(byte[] pdf) =>
        System.Text.RegularExpressions.Regex.Matches(Encoding.Latin1.GetString(pdf), @"/Type\s*/Page[^s]").Count;

    [Fact]
    public void The_pdf_is_excels_print_layout_by_default_with_the_header_fields()
    {
        // hf-codes: 70 rows of a 3-column sheet on A4 with a header and a footer of fields (2 pages in Excel)
        var xlsx = Fixtures.Read("core/crates/uo-xlsx/tests/oracle/excel-print/in/hf-codes.xlsx");
        var now = new DateTime(2026, 11, 25, 10, 49, 0);
        var excel = XlsxExport.ToPdf(xlsx, new XlsxPdfOptions { Fonts = Carlito(), Now = now, FileName = "hf-codes.xlsx" });
        Assert.Equal(2, Pages(excel));
        Assert.Equal(Fixtures.Digest(excel), Fixtures.Digest(XlsxExport.ToPdf(xlsx, new XlsxPdfOptions { Fonts = Carlito(), Now = now, FileName = "hf-codes.xlsx", Pagination = XlsxPdfPagination.Excel })));
        Assert.NotEqual(Fixtures.Digest(excel), Fixtures.Digest(XlsxExport.ToPdf(xlsx, new XlsxPdfOptions { Fonts = Carlito(), Now = now.AddDays(1), FileName = "hf-codes.xlsx" })));
        Assert.NotEqual(Fixtures.Digest(excel), Fixtures.Digest(XlsxExport.ToPdf(xlsx, new XlsxPdfOptions { Fonts = Carlito(), Now = now, FileName = "other.xlsx" })));
        Assert.NotEqual(Fixtures.Digest(excel), Fixtures.Digest(XlsxExport.ToPdf(xlsx, new XlsxPdfOptions { Fonts = Carlito(), Pagination = XlsxPdfPagination.Converter })));
        // the page cap and the arguments
        Assert.Throws<UniversalOffice.Core.OfficeLimitExceededException>(() => XlsxExport.ToPdf(xlsx, new XlsxPdfOptions { Fonts = Carlito(), MaxPages = 1 }));
        Assert.Throws<ArgumentOutOfRangeException>(() => XlsxExport.ToPdf(xlsx, new XlsxPdfOptions { Fonts = Carlito(), MaxPages = -1 }));
        // a sheet without a page setup on the paper asked (Letter: 612 x 792 pt)
        var demo = XlsxExport.ToPdf(Demo(), new XlsxPdfOptions { Fonts = Carlito(), DefaultPaper = 1 });
        Assert.Contains("612 792", Encoding.Latin1.GetString(demo));
    }

    [Fact]
    public void The_delimiter_the_html_document_flag_and_the_culture_reach_the_core()
    {
        var xlsx = Demo();
        var comma = XlsxExport.ToCsv(xlsx, new XlsxCsvOptions { Delimiter = "," });
        Assert.DoesNotContain("Produto;Quantidade", comma);
        Assert.Contains("Produto,Quantidade", comma);
        Assert.Throws<ArgumentException>(() => XlsxExport.ToCsv(xlsx, new XlsxCsvOptions { Delimiter = new string(';', 17) }));
        Assert.StartsWith("<!DOCTYPE html>", XlsxExport.ToHtml(xlsx, new XlsxHtmlOptions { FullDocument = true }), StringComparison.Ordinal);
        Assert.DoesNotContain("<!DOCTYPE", XlsxExport.ToHtml(xlsx));
        // the default is the pt-BR display whatever the thread's culture; a culture changes it
        var saved = CultureInfo.CurrentCulture;
        try
        {
            CultureInfo.CurrentCulture = CultureInfo.GetCultureInfo("en-US");
            var byDefault = XlsxExport.ToCsv(xlsx);
            Assert.Equal(NativeDigests()["csv"], Fixtures.Digest(Utf8(byDefault)));
            var en = XlsxExport.ToCsv(xlsx, new XlsxCsvOptions { Culture = CultureInfo.GetCultureInfo("en-US") });
            Assert.NotEqual(byDefault, en);
            Assert.Equal(byDefault, XlsxExport.ToCsv(xlsx, new XlsxCsvOptions { Culture = CultureInfo.GetCultureInfo("pt-BR") }));
        }
        finally { CultureInfo.CurrentCulture = saved; }
    }

    [Fact]
    public void A_legacy_xls_exports_like_its_xlsx_conversion()
    {
        var xls = Fixtures.Read("core/crates/uo-xlsx/tests/captures/workbooks/xls/a-cells.xls");
        var csv = XlsxExport.ToCsv(xls);
        Assert.NotEmpty(csv);
        Assert.Equal(csv, XlsxExport.ToCsv(xls, new XlsxCsvOptions { Trusted = true }));
        Assert.Contains("<table", XlsxExport.ToHtml(xls));
        Assert.Equal("%PDF-", Encoding.ASCII.GetString(XlsxExport.ToPdf(xls, new XlsxPdfOptions { Fonts = Carlito() }), 0, 5));
    }

    [Fact]
    public void Garbage_is_an_invalid_data_exception_and_null_is_an_argument_null()
    {
        Assert.Throws<InvalidDataException>(() => XlsxExport.ToCsv(Utf8("not a workbook")));
        Assert.Throws<InvalidDataException>(() => XlsxExport.ToMarkdown(Array.Empty<byte>()));
        Assert.Throws<ArgumentNullException>(() => XlsxExport.ToCsv(null!));
        var half = Demo();
        Array.Resize(ref half, half.Length / 2);
        Assert.ThrowsAny<Exception>(() => XlsxExport.ToHtml(half));
    }

    [Fact]
    public void A_cancelled_token_cancels_before_and_a_live_one_does_not_get_in_the_way()
    {
        var xlsx = Demo();
        using var cts = new CancellationTokenSource();
        cts.Cancel();
        Assert.Throws<OperationCanceledException>(() => XlsxExport.ToCsv(xlsx, ct: cts.Token));
        Assert.Throws<OperationCanceledException>(() => XlsxExport.ToPdf(xlsx, new XlsxPdfOptions { Fonts = Carlito() }, cts.Token));
        using var live = new CancellationTokenSource();
        Assert.Equal(NativeDigests()["csv"], Fixtures.Digest(Utf8(XlsxExport.ToCsv(xlsx, new XlsxCsvOptions { Trusted = true }, live.Token))));
    }
}
