using System.IO.Compression;
using System.Text;
using UniversalOffice.Core;
using UniversalOffice.Docx.Editing;
using Xunit;
using static UniversalOffice.Docx.Tests.EditingFixtures;

namespace UniversalOffice.Docx.Tests;

/// <summary>Gate SEC2 round 2: an XML part that is not valid UTF-8 is refused by default (Word, System.Xml), opened with
/// U+FFFD on request, and <c>TryOpen</c> answers false instead of throwing.</summary>
public class InvalidUtf8Tests
{
    /// <summary>The package with the first <c>@@</c> of <paramref name="part"/> replaced by the byte 0xE9 (invalid UTF-8).</summary>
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
                    int at = bytes.AsSpan().IndexOf("@@"u8);
                    Assert.True(at >= 0, $"no @@ in {part}");
                    bytes = [.. bytes.AsSpan(0, at).ToArray(), 0xE9, .. bytes.AsSpan(at + 2).ToArray()];
                }
                using var w = output.CreateEntry(e.FullName).Open();
                w.Write(bytes);
            }
        }
        return ms.ToArray();
    }

    private static byte[] Bad() => Damage(EditingFixtures.Docx("<w:p><w:r><w:t>caf@@</w:t></w:r></w:p>"), "word/document.xml");

    [Fact]
    public void Open_refuses_invalid_utf8_by_default()
    {
        var e = Assert.Throws<InvalidDataException>(() => DocxDocument.Open(Bad()));
        Assert.Contains("word/document.xml", e.Message);
        Assert.Contains("ReplaceInvalidUtf8", e.Message);
        Assert.Throws<InvalidDataException>(() => DocxDocument.Open(Bad(), DocxLimits.Default));
        Assert.Throws<InvalidDataException>(() => DocxDocument.Open(Bad(), DocxOpenOptions.Default));
    }

    [Fact]
    public void ReplaceInvalidUtf8_opens_with_the_replacement_and_names_the_part()
    {
        using var d = DocxDocument.Open(Bad(), new DocxOpenOptions { ReplaceInvalidUtf8 = true });
        Assert.Equal(new[] { "word/document.xml" }, d.ReplacedTextParts);
        // the clone keeps the choice (its untouched part still carries the byte); the save goes on
        using var c = d.Clone();
        Assert.Equal(new[] { "word/document.xml" }, c.ReplacedTextParts);
        Assert.NotEmpty(d.Save());
        using var sound = DocxDocument.Open(EditingFixtures.Docx("<w:p><w:r><w:t>café</w:t></w:r></w:p>"));
        Assert.Empty(sound.ReplacedTextParts);
    }

    [Fact]
    public void TryOpen_answers_false_for_damaged_input_and_still_throws_for_policy()
    {
        Assert.False(DocxDocument.TryOpen(Bad(), out var none));
        Assert.Null(none);
        Assert.False(DocxDocument.TryOpen(Encoding.ASCII.GetBytes("not a zip"), out none));
        Assert.False(DocxDocument.TryOpen(Fixture("not-word"), out none));
        Assert.True(DocxDocument.TryOpen(Bad(), new DocxOpenOptions { ReplaceInvalidUtf8 = true }, out var opened));
        using (opened)
        {
            Assert.Equal(new[] { "word/document.xml" }, opened.ReplacedTextParts);
        }
        Assert.True(DocxDocument.TryOpen(EditingFixtures.Docx("<w:p/>"), out var ok));
        ok.Dispose();
        // a cap is the host's policy, not a damaged file: still an exception
        var tiny = new DocxOpenOptions { Limits = new DocxLimits { Package = new OpcPackageLimits { MaxPartBytes = 10 } } };
        Assert.Throws<OfficeLimitExceededException>(() => DocxDocument.TryOpen(EditingFixtures.Docx("<w:p/>"), tiny, out _));
        Assert.Throws<ArgumentNullException>(() => DocxDocument.TryOpen(null!, out _));
    }
}
