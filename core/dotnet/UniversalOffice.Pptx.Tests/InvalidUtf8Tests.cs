using System.IO.Compression;
using System.Text;
using UniversalOffice.Pptx;
using Xunit;

namespace UniversalOffice.Pptx.Tests;

/// <summary>Gate SEC2 round 2: a deck whose XML is not valid UTF-8 is refused by default (Word, System.Xml), opened with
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

    private static byte[] Bad() => Damage(Fixtures.SmallDeck(), "ppt/slideMasters/slideMaster1.xml");

    [Fact]
    public void Open_refuses_invalid_utf8_by_default()
    {
        var e = Assert.Throws<InvalidDataException>(() => PptxDeck.Open(Bad()));
        Assert.Contains("ppt/slideMasters/slideMaster1.xml", e.Message);
        Assert.Contains("ReplaceInvalidUtf8", e.Message);
        Assert.Throws<InvalidDataException>(() => PptxDeck.Open(Bad(), new PptxOpenOptions()));
    }

    [Fact]
    public void ReplaceInvalidUtf8_opens_and_names_the_part()
    {
        using var deck = PptxDeck.Open(Bad(), new PptxOpenOptions { ReplaceInvalidUtf8 = true });
        Assert.Equal(new[] { "ppt/slideMasters/slideMaster1.xml" }, deck.ReplacedTextParts);
        Assert.True(deck.SlideCount > 0);
        using var sound = PptxDeck.Open(Fixtures.SmallDeck());
        Assert.Empty(sound.ReplacedTextParts);
    }

    [Fact]
    public void TryOpen_answers_false_for_damaged_input()
    {
        Assert.False(PptxDeck.TryOpen(Bad(), out var none));
        Assert.Null(none);
        Assert.False(PptxDeck.TryOpen(Encoding.ASCII.GetBytes("not a deck"), out none));
        Assert.True(PptxDeck.TryOpen(Bad(), new PptxOpenOptions { ReplaceInvalidUtf8 = true }, out var opened));
        using (opened) Assert.Single(opened.ReplacedTextParts);
        Assert.True(PptxDeck.TryOpen(Fixtures.SmallDeck(), out var ok));
        ok.Dispose();
        Assert.Throws<ArgumentNullException>(() => PptxDeck.TryOpen(null!, out _));
    }
}
