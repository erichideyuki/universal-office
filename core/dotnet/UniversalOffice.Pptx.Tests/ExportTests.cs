using System.Security.Cryptography;
using System.Text;
using UniversalOffice.Export;
using UniversalOffice.Pptx;
using Xunit;
using Xunit.Abstractions;

namespace UniversalOffice.Pptx.Tests;

/// <summary>Markdown and HTML (<c>PptxExport</c>, <c>PptxDeck.ToMarkdown/ToHtml</c>) against the frozen converter's digests
/// (<c>crates/uo-pptx/tests/captures/export.tsv</c>: the converter's TS over the frozen slides-core model) for the committed
/// samples, the six option sets, with the TS rules; the default rules; refusals.</summary>
public class ExportTests(ITestOutputHelper log)
{
    private static readonly (string Variant, bool Md, bool Images, bool Full)[] Variants =
    [
        ("md-omit", true, false, false), ("md-data", true, true, false), ("html-data", false, true, false),
        ("html-data-full", false, true, true), ("html-omit", false, false, false), ("html-omit-full", false, false, true),
    ];

    private static string Digest(string text)
    {
        byte[] b = Encoding.UTF8.GetBytes(text);
        return $"{b.Length}:{Convert.ToHexString(SHA256.HashData(b)).ToLowerInvariant()}";
    }

    [Fact]
    public void The_samples_equal_the_frozen_converter_on_both_routes()
    {
        var want = File.ReadLines(Path.Combine(Fixtures.Core, "crates", "uo-pptx", "tests", "captures", "export.tsv"))
            .Where(l => l.StartsWith("samples/", StringComparison.Ordinal)).Select(l => l.Split('\t', 3))
            .ToDictionary(p => (p[0], p[1]), p => p[2]);
        var keys = want.Keys.Select(k => k.Item1).Distinct().ToList();
        Assert.True(keys.Count >= 20, $"{keys.Count} samples");
        int n = 0;
        foreach (string key in keys)
        {
            byte[] bytes = Fixtures.Read("slides/" + key);
            using var deck = PptxDeck.Open(bytes, trusted: true);
            foreach (var (variant, md, images, full) in Variants)
            {
                string expected = want[(key, variant)];
                string a = md
                    ? PptxExport.ToMarkdown(bytes, new PptxMarkdownOptions { EmbedImages = images, TsStrict = true })
                    : PptxExport.ToHtml(bytes, new PptxHtmlOptions { EmbedImages = images, FullDocument = full, TsStrict = true });
                string b = md
                    ? deck.ToMarkdown(new PptxMarkdownOptions { EmbedImages = images, TsStrict = true })
                    : deck.ToHtml(new PptxHtmlOptions { EmbedImages = images, FullDocument = full, TsStrict = true });
                Assert.Equal(expected, Digest(a));
                Assert.Equal(expected, Digest(b));
                n++;
            }
        }
        log.WriteLine($"{n} cases over {keys.Count} samples equal to the frozen converter");
    }

    [Fact]
    public void Defaults_and_refusals()
    {
        byte[] bytes = Fixtures.Read("slides/samples/gaps-smoke.pptx");
        string md = PptxExport.ToMarkdown(bytes);
        Assert.StartsWith("## Slide 1", md);
        Assert.EndsWith("\n", md);
        string html = PptxExport.ToHtml(bytes, new PptxHtmlOptions { FullDocument = true });
        Assert.StartsWith("<!DOCTYPE html>", html);
        using (var deck = PptxDeck.Open(bytes)) Assert.Equal(md, deck.ToMarkdown());
        Assert.Throws<InvalidDataException>(() => PptxExport.ToMarkdown([1, 2, 3]));
        Assert.Throws<ArgumentNullException>(() => PptxExport.ToHtml(null!));
    }
}
