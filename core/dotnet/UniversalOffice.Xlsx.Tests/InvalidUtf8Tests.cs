using System.IO.Compression;
using System.Text;
using UniversalOffice.Core;
using UniversalOffice.Xlsx;
using Xunit;

namespace UniversalOffice.Xlsx.Tests;

/// <summary>Gate SEC2 round 2: a workbook whose XML is not valid UTF-8 is refused by default (Word, System.Xml), opened with
/// U+FFFD on request, and <c>TryOpen</c> answers false instead of throwing.</summary>
public class InvalidUtf8Tests
{
    /// <summary>The package with a comment holding the byte 0xE9 (invalid UTF-8) before the last end tag of <paramref name="part"/>.</summary>
    internal static byte[] Damage(byte[] package, string part)
    {
        using var src = new MemoryStream(package);
        using var ms = new MemoryStream();
        using (var input = new ZipArchive(src, ZipArchiveMode.Read))
        using (var output = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var e in input.Entries)
            {
                using var buf = new MemoryStream();
                using (var s = e.Open()) s.CopyTo(buf);
                byte[] bytes = buf.ToArray();
                if (e.FullName == part)
                {
                    int at = bytes.AsSpan().LastIndexOf("</"u8);
                    bytes = [.. bytes.AsSpan(0, at).ToArray(), .. "<!--"u8.ToArray(), 0xE9, .. "-->"u8.ToArray(), .. bytes.AsSpan(at).ToArray()];
                }
                using var w = output.CreateEntry(e.FullName).Open();
                w.Write(bytes);
            }
        }
        return ms.ToArray();
    }

    private static byte[] Bad() => Damage(Fixtures.SmallBook(), "xl/worksheets/sheet1.xml");

    [Fact]
    public void Open_refuses_invalid_utf8_by_default()
    {
        var e = Assert.Throws<InvalidDataException>(() => XlsxWorkbook.Open(Bad(), Fixtures.Opts()));
        Assert.Contains("xl/worksheets/sheet1.xml", e.Message);
        Assert.Contains("ReplaceInvalidUtf8", e.Message);
    }

    [Fact]
    public void ReplaceInvalidUtf8_opens_and_names_the_part()
    {
        var o = Fixtures.Opts();
        o.ReplaceInvalidUtf8 = true;
        using var wb = XlsxWorkbook.Open(Bad(), o);
        Assert.Equal(new[] { "xl/worksheets/sheet1.xml" }, wb.ReplacedTextParts);
        using var sound = XlsxWorkbook.Open(Fixtures.SmallBook(), Fixtures.Opts());
        Assert.Empty(sound.ReplacedTextParts);
        // the shared strings are checked too
        using var sst = XlsxWorkbook.Open(Damage(Fixtures.SmallBook(), "xl/sharedStrings.xml"), o);
        Assert.Contains("xl/sharedStrings.xml", sst.ReplacedTextParts);
    }

    [Fact]
    public void TryOpen_answers_false_for_damaged_input_and_still_throws_for_policy()
    {
        Assert.False(XlsxWorkbook.TryOpen(Bad(), Fixtures.Opts(), out var none));
        Assert.Null(none);
        Assert.False(XlsxWorkbook.TryOpen(Encoding.ASCII.GetBytes("not a workbook"), out none));
        var o = Fixtures.Opts();
        o.ReplaceInvalidUtf8 = true;
        Assert.True(XlsxWorkbook.TryOpen(Bad(), o, out var opened));
        using (opened) Assert.Single(opened.ReplacedTextParts);
        Assert.True(XlsxWorkbook.TryOpen(Fixtures.SmallBook(), Fixtures.Opts(), out var ok));
        ok.Dispose();
        using var cts = new CancellationTokenSource();
        cts.Cancel();
        Assert.ThrowsAny<OperationCanceledException>(() => XlsxWorkbook.TryOpen(Fixtures.SmallBook(), Fixtures.Opts(), out _, cts.Token));
        Assert.Throws<ArgumentNullException>(() => XlsxWorkbook.TryOpen(null!, out _));
    }
}
