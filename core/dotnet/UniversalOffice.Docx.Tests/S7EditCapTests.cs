using System.Diagnostics;
using System.Text;
using UniversalOffice.Core;
using UniversalOffice.Docx.Editing;
using Xunit;
using Xunit.Abstractions;

namespace UniversalOffice.Docx.Tests;

/// <summary>Gate SEC2, S7 "Linear + Teto" (answer of 2026-12-02): the replace calls are linear in the paragraph and its
/// occurrences, and what one call would add to a part is capped by the document's <see cref="DocxLimits"/> — checked
/// before anything changes (<see cref="OfficeLimitExceededException"/>, <c>Stage = "edit"</c>) and configurable at open
/// or on the open document (<see cref="DocxDocument.Limits"/>).</summary>
public class S7EditCapTests(ITestOutputHelper log)
{
    private const string Mark = "#{Nome}";

    private static byte[] OneText(int n)
    {
        var sb = new StringBuilder("<w:p><w:r><w:t xml:space=\"preserve\">");
        for (int i = 0; i < n; i++) sb.Append(Mark).Append(' ');
        return EditingFixtures.Docx(sb.Append("</w:t></w:r></w:p>").ToString());
    }

    [Fact]
    public void A_replace_that_would_exceed_the_part_cap_throws_before_changing_and_a_raised_cap_lets_it_pass()
    {
        var docx = OneText(2_000);
        var kb = new string('k', 1024);
        using var d = DocxDocument.Open(docx, new DocxLimits { Package = new OpcPackageLimits { MaxPartBytes = 1 << 20 } });
        var before = d.Save();
        var e = Assert.Throws<OfficeLimitExceededException>(() => DocxText.Replace(d, Mark, kb, caseSensitive: true, wholeWord: false));
        Assert.Equal(OfficeLimit.PartBytes, e.Limit);
        Assert.Equal(1 << 20, e.Maximum);
        Assert.Equal("word/document.xml", e.PartName);
        Assert.Equal("edit", e.Stage);
        Assert.Equal(before, d.Save());
        // with a token: the same refusal, the same document
        using var idle = new CancellationTokenSource();
        Assert.Throws<OfficeLimitExceededException>(() => DocxText.Replace(d, Mark, kb, caseSensitive: true, wholeWord: false, ct: idle.Token));
        Assert.Equal(before, d.Save());
        // the setting on the open document
        d.Limits = d.Limits with { Package = new OpcPackageLimits { MaxPartBytes = 8 << 20 } };
        Assert.Equal(8 << 20, d.Limits.Package.MaxPartBytes);
        Assert.Equal(2_000, DocxText.Replace(d, Mark, kb, caseSensitive: true, wholeWord: false));
    }

    [Fact]
    public void Pictures_count_elements_against_MaxXmlElements()
    {
        var docx = OneText(2_000);
        using var d = DocxDocument.Open(docx, new DocxLimits { MaxXmlElements = 20_000 });
        var before = d.Save();
        var e = Assert.Throws<OfficeLimitExceededException>(() => DocxShapes.ReplaceTextWithImage(d, Mark, EditingFixtures.Png));
        Assert.Equal(OfficeLimit.XmlElements, e.Limit);
        Assert.Equal(20_000, e.Maximum);
        Assert.Equal("edit", e.Stage);
        Assert.Equal(before, d.Save());
        Assert.DoesNotContain(d.PartNames, p => p.StartsWith("word/media/", StringComparison.Ordinal));
        d.Limits = DocxLimits.Default;
        Assert.Equal(2_000, DocxShapes.ReplaceTextWithImage(d, Mark, EditingFixtures.Png));
        // the open path still applies the elements cap of the open options
        Assert.Throws<OfficeLimitExceededException>(() => DocxDocument.Open(docx, new DocxLimits { MaxXmlElements = 3 }));
    }

    [Fact]
    public void ReplaceParameters_and_Append_check_before_the_first_change()
    {
        using var d = DocxDocument.Open(EditingFixtures.Small());
        using var row = DocxTableRowTemplate.Take(d, "#{Row}")!;
        d.Limits = new DocxLimits { Package = new OpcPackageLimits { MaxPartBytes = 4096 } };
        var before = d.Save();
        var big = new string('v', 8000);
        Assert.Throws<OfficeLimitExceededException>(() => DocxText.ReplaceParameters(d, [new("Name", "x"), new("Sample", big)]));
        Assert.Throws<OfficeLimitExceededException>(() => row.Append([new("Row", big)]));
        Assert.Equal(0, row.AppendedRows);
        Assert.Equal(before, d.Save());
        // a clone keeps the limits in force
        using var c = d.Clone();
        Assert.Equal(4096, c.Limits.Package.MaxPartBytes);
        Assert.Throws<OfficeLimitExceededException>(() => DocxText.ReplaceParameter(c, "Name", big));
        Assert.Throws<ArgumentNullException>(() => d.Limits = null!);
    }

    [Fact]
    public void The_hostile_shapes_are_linear()
    {
        foreach (var (n, perRun) in new[] { (80_000, false), (80_000, true) })
        {
            var sb = new StringBuilder("<w:p>");
            if (perRun)
                for (int i = 0; i < n; i++) sb.Append("<w:r><w:t xml:space=\"preserve\">").Append(Mark).Append(" </w:t></w:r>");
            else
            {
                sb.Append("<w:r><w:t xml:space=\"preserve\">");
                for (int i = 0; i < n; i++) sb.Append(Mark).Append(' ');
                sb.Append("</w:t></w:r>");
            }
            using var d = DocxDocument.Open(EditingFixtures.Docx(sb.Append("</w:p>").ToString()));
            var sw = Stopwatch.StartNew();
            Assert.Equal(n, DocxText.Replace(d, Mark, "VALOR", caseSensitive: true, wholeWord: false));
            log.WriteLine($"Replace, {n} markers (per run {perRun}): {sw.Elapsed.TotalMilliseconds:F0} ms");
            // the 0.9 path: 3.4 s (one per run) and over 36 GB, killed (one w:t)
            Assert.True(sw.Elapsed < TimeSpan.FromSeconds(3), $"{sw.Elapsed}");
        }
    }
}
