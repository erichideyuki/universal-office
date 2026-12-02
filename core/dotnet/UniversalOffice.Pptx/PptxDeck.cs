using System.Diagnostics.CodeAnalysis;
using UniversalOffice.Export;
using UniversalOffice.Native;

namespace UniversalOffice.Pptx;

/// <summary>An open presentation (.pptx, or a PowerPoint 97-2003 .ppt converted on opening) held by the Rust core. Dispose it
/// (or let the finalizer) to release the native memory. Calls may come from any thread; the core runs one at a time per deck.</summary>
public sealed class PptxDeck : IDisposable
{
    private readonly DeckHandle _handle;

    private PptxDeck(DeckHandle handle, int slideCount, double width, double height, bool legacy, IReadOnlyList<string> replaced)
    {
        _handle = handle;
        SlideCount = slideCount;
        SlideWidthEmu = width;
        SlideHeightEmu = height;
        IsLegacyPpt = legacy;
        ReplacedTextParts = replaced;
    }

    /// <summary>The XML parts whose invalid UTF-8 was replaced by U+FFFD when the deck was opened: empty unless it was opened
    /// with <see cref="PptxOpenOptions.ReplaceInvalidUtf8"/> and had such parts.</summary>
    public IReadOnlyList<string> ReplacedTextParts { get; }

    /// <summary>Opens a presentation from its bytes: a .pptx, or a PowerPoint 97-2003 .ppt (detected by its signature).</summary>
    /// <param name="bytes">the file</param>
    /// <param name="trusted">the bytes come from a trusted source (the default container limits; untrusted input is
    /// capped at 256 MiB per inflated part and 512 MiB in all)</param>
    /// <exception cref="InvalidDataException">not a presentation, a damaged or password-protected one (an XML part that is not
    /// valid UTF-8 included: see <see cref="PptxOpenOptions.ReplaceInvalidUtf8"/>)</exception>
    public static PptxDeck Open(byte[] bytes, bool trusted = false) => Open(bytes, trusted, tsStrict: false);

    /// <summary>Opens a presentation with options (trust, the choice for invalid UTF-8).</summary>
    /// <exception cref="InvalidDataException">not a presentation, a damaged or password-protected one (with
    /// <see cref="PptxOpenOptions.ReplaceInvalidUtf8"/> off, an XML part that is not valid UTF-8 included)</exception>
    public static PptxDeck Open(byte[] bytes, PptxOpenOptions options)
    {
        ArgumentNullException.ThrowIfNull(options);
        return Open(bytes, options.Trusted, tsStrict: false, options.ReplaceInvalidUtf8);
    }

    /// <summary>Opens a presentation with the defaults, or answers <c>false</c> when the bytes are not a readable presentation
    /// (not a presentation, a damaged or password-protected one, an XML part that is not valid UTF-8) instead of throwing.</summary>
    /// <remarks>Still throws <see cref="ArgumentNullException"/> and <see cref="UniversalOffice.Core.OfficeLimitExceededException"/>
    /// (a limit is the host's policy, not a damaged file).</remarks>
    public static bool TryOpen(byte[] bytes, [NotNullWhen(true)] out PptxDeck? deck) => TryOpen(bytes, null, out deck);

    /// <summary><see cref="TryOpen(byte[], out PptxDeck?)"/> with options (null = the defaults).</summary>
    public static bool TryOpen(byte[] bytes, PptxOpenOptions? options, [NotNullWhen(true)] out PptxDeck? deck)
    {
        ArgumentNullException.ThrowIfNull(bytes);
        try
        {
            deck = Open(bytes, options ?? new PptxOpenOptions());
            return true;
        }
        catch (InvalidDataException)
        {
            deck = null;
            return false;
        }
    }

    /// <summary><see cref="Open(byte[], bool)"/>; <paramref name="tsStrict"/> converts a .ppt as the frozen TS did (charts as
    /// their fallback pictures; native `DECK_TS_STRICT`). Parity tests only.</summary>
    internal static unsafe PptxDeck Open(byte[] bytes, bool trusted, bool tsStrict, bool replaceInvalidUtf8 = false)
    {
        ArgumentNullException.ThrowIfNull(bytes);
        uint flags = (trusted ? SlidesNative.DeckTrusted : 0) | (tsStrict ? SlidesNative.DeckTsStrict : 0)
            | (replaceInvalidUtf8 ? SlidesNative.DeckReplaceInvalidUtf8 : 0);
        var o = new SlidesNative.DeckOptions { Size = (uint)sizeof(SlidesNative.DeckOptions), Flags = flags };
        int status;
        DeckHandle handle;
        fixed (byte* data = bytes) status = SlidesNative.DeckOpen(data, (nuint)bytes.Length, &o, out handle);
        if (status != NativeMethods.Ok) { handle.Dispose(); throw NativeMethods.ErrorOf(status, "Open", default); }
        try
        {
            uint count;
            double w, h;
            status = SlidesNative.DeckInfo(handle, &count, &w, &h);
            if (status != NativeMethods.Ok) throw NativeMethods.ErrorOf(status, "Open", default);
            status = SlidesNative.DeckReplacedTextParts(handle, out var names);
            string text;
            using (names)
            {
                if (status != NativeMethods.Ok) throw NativeMethods.ErrorOf(status, "Open", default);
                text = System.Text.Encoding.UTF8.GetString(names.ToArray());
            }
            return new PptxDeck(handle, checked((int)count), w, h, SlidesNative.DeckIsLegacy(handle) == 1, text.Length == 0 ? [] : text.Split('\n'));
        }
        catch
        {
            handle.Dispose();
            throw;
        }
    }

    /// <summary>The number of slides.</summary>
    public int SlideCount { get; }

    /// <summary>The slide width, in EMU (914,400 per inch).</summary>
    public double SlideWidthEmu { get; }

    /// <summary>The slide height, in EMU.</summary>
    public double SlideHeightEmu { get; }

    /// <summary>The deck was a PowerPoint 97-2003 .ppt (converted to the parts of a .pptx on opening).</summary>
    public bool IsLegacyPpt { get; }

    /// <summary>The text of the notes of a slide (0-based), paragraphs separated by a line feed; empty when it has none.</summary>
    public string GetSlideNotes(int index)
    {
        if ((uint)index >= (uint)SlideCount) throw new ArgumentOutOfRangeException(nameof(index), index, $"the deck has {SlideCount} slides");
        int status = SlidesNative.DeckSlideNotes(_handle, (uint)index, out var buf);
        using (buf)
        {
            if (status != NativeMethods.Ok) throw NativeMethods.ErrorOf(status, "GetSlideNotes", default);
            return System.Text.Encoding.UTF8.GetString(buf.ToArray());
        }
    }

    /// <summary>The deck as .pptx bytes (a legacy .ppt comes out converted).</summary>
    public byte[] Save()
    {
        int status = SlidesNative.DeckSave(_handle, out var buf);
        using (buf)
        {
            if (status != NativeMethods.Ok) throw NativeMethods.ErrorOf(status, "Save", default);
            return buf.ToArray();
        }
    }

    /// <summary>The deck as PDF bytes: one page per slide, the page the size of the slide.</summary>
    public byte[] ToPdf(SlidesPdfConverter converter, SlidesPdfOptions? opts = null, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(converter);
        return converter.DeckToPdf(_handle, opts, ct);
    }

    /// <summary>The deck as Markdown (the converter's exporter: a `## Slide N — title` section per slide, lists, GFM tables,
    /// pictures as data URIs or `[imagem]`, the speaker notes as a block quote).</summary>
    public string ToMarkdown(PptxMarkdownOptions? opts = null) =>
        PptxExport.DeckText(_handle, 0, PptxExport.MarkdownFlags(opts), "ToMarkdown");

    /// <summary>The deck as static HTML (one absolutely positioned <c>section</c> per slide).</summary>
    public string ToHtml(PptxHtmlOptions? opts = null) => PptxExport.DeckText(_handle, 1, PptxExport.HtmlFlags(opts), "ToHtml");

    public void Dispose() => _handle.Dispose();
}

/// <summary>PowerPoint 97-2003 .ppt to .pptx.</summary>
public static class PptConverter
{
    /// <summary>Converts the bytes of a .ppt into a .pptx.</summary>
    /// <exception cref="InvalidDataException">not a PowerPoint 97-2003 file (a .pptx is refused), or a damaged one</exception>
    public static unsafe byte[] ToPptx(byte[] ppt, bool trusted = false)
    {
        ArgumentNullException.ThrowIfNull(ppt);
        var o = new SlidesNative.DeckOptions { Size = (uint)sizeof(SlidesNative.DeckOptions), Flags = trusted ? SlidesNative.DeckTrusted : 0 };
        int status;
        BufferHandle buf;
        fixed (byte* data = ppt) status = SlidesNative.PptToPptx(data, (nuint)ppt.Length, &o, out buf);
        using (buf)
        {
            if (status != NativeMethods.Ok) throw NativeMethods.ErrorOf(status, "ToPptx", default);
            return buf.ToArray();
        }
    }
}
