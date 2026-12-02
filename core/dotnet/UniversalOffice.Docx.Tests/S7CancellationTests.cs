using System.Diagnostics;
using System.Text;
using UniversalOffice.Docx.Editing;
using Xunit;
using Xunit.Abstractions;

namespace UniversalOffice.Docx.Tests;

/// <summary>Gate SEC2, S7 (answer of 2026-12-01): <c>Replace</c>, <c>ReplaceTextWithImage</c> and their kin take a
/// <see cref="CancellationToken"/>; a cancel stops the native work promptly even on a hostile template, throws
/// <see cref="OperationCanceledException"/> with the token, and leaves the document exactly as before the call.</summary>
public class S7CancellationTests(ITestOutputHelper log)
{
    private const string Mark = "#{Nome}";

    /// <summary><paramref name="n"/> markers in each of <paramref name="paragraphs"/> paragraphs: one run each, or all in
    /// one <c>w:t</c>.</summary>
    private static byte[] Hostile(int n, bool perRun, string extra = "", int paragraphs = 1)
    {
        var sb = new StringBuilder();
        for (int p = 0; p < paragraphs; p++)
        {
            sb.Append("<w:p>");
            if (perRun)
                for (int i = 0; i < n; i++) sb.Append("<w:r><w:t xml:space=\"preserve\">").Append(Mark).Append(" </w:t></w:r>");
            else
            {
                sb.Append("<w:r><w:t xml:space=\"preserve\">");
                for (int i = 0; i < n; i++) sb.Append(Mark).Append(' ');
                sb.Append("</w:t></w:r>");
            }
            sb.Append("</w:p>");
        }
        sb.Append(extra);
        return EditingFixtures.Docx(sb.ToString());
    }

    private static byte[] Saved(byte[] docx)
    {
        using var d = DocxDocument.Open(docx);
        return d.Save();
    }

    [Fact]
    public void A_token_cancelled_before_the_call_throws_and_changes_nothing()
    {
        var docx = EditingFixtures.Small();
        using var cts = new CancellationTokenSource();
        cts.Cancel();
        using var d = DocxDocument.Open(docx);
        var e = Assert.ThrowsAny<OperationCanceledException>(() => DocxText.Replace(d, "#{Name}", "x", ct: cts.Token));
        Assert.Equal(cts.Token, e.CancellationToken);
        Assert.ThrowsAny<OperationCanceledException>(() => DocxText.ReplaceParameter(d, "Name", "x", cts.Token));
        Assert.ThrowsAny<OperationCanceledException>(() => DocxText.ReplaceParameters(d, [new("Name", "x")], cts.Token));
        Assert.ThrowsAny<OperationCanceledException>(() => DocxShapes.ReplaceTextWithImage(d, "#{Name}", EditingFixtures.Png, ct: cts.Token));
        Assert.ThrowsAny<OperationCanceledException>(() => DocxCustomInlines.ReplaceText(d, "#{Name}", "t", "{}", "x", cts.Token));
        using (var row = DocxTableRowTemplate.Take(d, "#{Row}")!)
        {
            Assert.ThrowsAny<OperationCanceledException>(() => row.Append([new("Row", "a")], ct: cts.Token));
            Assert.Equal(0, row.AppendedRows);
        }
        // nothing but the Take changed the document; the same calls without a token work
        Assert.Equal(1, DocxText.Replace(d, "#{Name}", "x"));
    }

    [Fact]
    public void A_token_that_is_never_cancelled_gives_the_same_document()
    {
        var docx = Hostile(500, perRun: true, "<w:p><w:r><w:t>#{Nome} and #{Nome}</w:t></w:r></w:p>");
        using var idle = new CancellationTokenSource();
        using var a = DocxDocument.Open(docx);
        using var b = DocxDocument.Open(docx);
        Assert.Equal(DocxText.Replace(a, Mark, "V", caseSensitive: true, wholeWord: false),
            DocxText.Replace(b, Mark, "V", caseSensitive: true, wholeWord: false, ct: idle.Token));
        Assert.Equal(a.Save(), b.Save());
        using var c = DocxDocument.Open(docx);
        using var e = DocxDocument.Open(docx);
        Assert.Equal(DocxShapes.ReplaceTextWithImage(c, Mark, EditingFixtures.Png), DocxShapes.ReplaceTextWithImage(e, Mark, EditingFixtures.Png, ct: idle.Token));
        Assert.Equal(c.Save(), e.Save());
    }

    [Fact]
    public void Replace_on_20000_markers_in_one_text_stops_promptly_and_leaves_the_document_unchanged()
    {
        // since the linear replace (S7, 2026-12-02) one such paragraph takes milliseconds, so a fast machine can finish 20 of
        // them before a 30 ms cancel: the workload grows (x4) until the cancel lands during the call
        for (int paragraphs = 20; ; paragraphs *= 4)
        {
            var docx = Hostile(20_000, perRun: false, "<w:p><w:r><w:t>TAIL</w:t></w:r></w:p>", paragraphs: paragraphs);
            var before = Saved(docx);
            using var d = DocxDocument.Open(docx);
            var (latency, raised, finished) = TryCancelDuring(TimeSpan.FromMilliseconds(30),
                ct => DocxText.Replace(d, Mark, "VALOR", caseSensitive: true, wholeWord: false, ct: ct));
            if (finished)
            {
                Assert.True(paragraphs < 1280, $"the replace of {paragraphs} paragraphs ended before a 30 ms cancel");
                continue;
            }
            log.WriteLine($"S7 Replace wt 20000 x {paragraphs}: cancel latency {latency.TotalMilliseconds:F1} ms");
            Assert.True(raised, "the replace ended before the token was cancelled");
            Assert.True(latency < TimeSpan.FromMilliseconds(100), $"latency {latency.TotalMilliseconds:F1} ms");
            Assert.Equal(before, d.Save());
            Assert.Equal(1, DocxText.Replace(d, "TAIL", "END"));
            return;
        }
    }

    [Fact]
    public void ReplaceTextWithImage_on_20000_runs_stops_promptly_and_adds_no_picture()
    {
        var docx = Hostile(20_000, perRun: true, paragraphs: 5);
        var before = Saved(docx);
        using var d = DocxDocument.Open(docx);
        var (latency, raised) = CancelDuring(TimeSpan.FromMilliseconds(30),
            ct => DocxShapes.ReplaceTextWithImage(d, Mark, EditingFixtures.Png, ct: ct));
        log.WriteLine($"S7 ReplaceTextWithImage run 20000: cancel latency {latency.TotalMilliseconds:F1} ms");
        Assert.True(raised, "the replace ended before the token was cancelled");
        Assert.True(latency < TimeSpan.FromMilliseconds(100), $"latency {latency.TotalMilliseconds:F1} ms");
        Assert.DoesNotContain(d.PartNames, p => p.StartsWith("word/media/", StringComparison.Ordinal));
        Assert.Equal(before, d.Save());
    }

    /// <summary>As <see cref="CancelDuring"/>, but a call that completes before the cancel reports <c>Finished</c> instead
    /// of failing (the document is then changed: the caller starts over on a fresh one).</summary>
    private static (TimeSpan Latency, bool Raised, bool Finished) TryCancelDuring(TimeSpan after, Action<CancellationToken> call)
    {
        using var cts = new CancellationTokenSource();
        var sw = Stopwatch.StartNew();
        TimeSpan raisedAt = TimeSpan.Zero;
        bool raised = false;
        cts.Token.Register(() => { raisedAt = sw.Elapsed; raised = true; });
        cts.CancelAfter(after);
        try
        {
            call(cts.Token);
        }
        catch (OperationCanceledException e)
        {
            var thrownAt = sw.Elapsed;
            Assert.Equal(cts.Token, e.CancellationToken);
            return (thrownAt - raisedAt, raised, false);
        }
        return (TimeSpan.Zero, raised, true);
    }

    /// <summary>Runs <paramref name="call"/> with a token cancelled after <paramref name="after"/>; the call must throw
    /// <see cref="OperationCanceledException"/>. Returns the time from the cancel to the throw.</summary>
    private static (TimeSpan Latency, bool Raised) CancelDuring(TimeSpan after, Action<CancellationToken> call)
    {
        using var cts = new CancellationTokenSource();
        var sw = Stopwatch.StartNew();
        TimeSpan raisedAt = TimeSpan.Zero;
        bool raised = false;
        cts.Token.Register(() => { raisedAt = sw.Elapsed; raised = true; });
        cts.CancelAfter(after);
        var e = Assert.ThrowsAny<OperationCanceledException>(() => call(cts.Token));
        var thrownAt = sw.Elapsed;
        Assert.Equal(cts.Token, e.CancellationToken);
        return (thrownAt - raisedAt, raised);
    }
}
