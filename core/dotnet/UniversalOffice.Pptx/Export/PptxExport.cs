using System.Text;
using UniversalOffice.Native;
using UniversalOffice.Pptx;

namespace UniversalOffice.Export;

/// <summary>Options of <see cref="PptxExport.ToMarkdown(byte[], PptxMarkdownOptions?, bool)"/>.</summary>
public sealed class PptxMarkdownOptions
{
    /// <summary>Pictures as <c>data:</c> URIs; false (the default, as the converter) writes the <c>[imagem]</c> placeholder.</summary>
    public bool EmbedImages;

    /// <summary>The frozen TS's reading rules (native `SLIDES_TEXT_TS_STRICT`). Parity tests only.</summary>
    internal bool TsStrict;
}

/// <summary>Options of <see cref="PptxExport.ToHtml(byte[], PptxHtmlOptions?, bool)"/>.</summary>
public sealed class PptxHtmlOptions
{
    /// <summary>Pictures as <c>data:</c> URIs (the default, as the converter); false leaves them out.</summary>
    public bool EmbedImages = true;

    /// <summary>A whole HTML5 document (<c>&lt;!DOCTYPE html&gt;</c>, <c>&lt;meta charset&gt;</c>); false gives the
    /// <c>section</c> elements alone.</summary>
    public bool FullDocument;

    /// <summary>The frozen TS's reading rules (native `SLIDES_TEXT_TS_STRICT`). Parity tests only.</summary>
    internal bool TsStrict;
}

/// <summary>The exporters of a presentation through the Rust core (<c>uo_pptx::export</c>, the port of the converter's
/// <c>pptxToMarkdown</c>/<c>pptxToHtml</c>; the PDF is the Slides PDF of <see cref="SlidesPdfConverter"/>). A .ppt is converted
/// on the way in.</summary>
public static class PptxExport
{
    /// <summary>.pptx/.ppt → Markdown.</summary>
    /// <param name="pptx">the file</param>
    /// <param name="opts">the options (default: pictures as placeholders)</param>
    /// <param name="trusted">the bytes come from a trusted source (no package caps)</param>
    /// <exception cref="InvalidDataException">not a presentation, a damaged one, or a list level the exporter refuses</exception>
    public static string ToMarkdown(byte[] pptx, PptxMarkdownOptions? opts = null, bool trusted = false) =>
        Text(pptx, 0, MarkdownFlags(opts), trusted, "ToMarkdown");

    /// <summary>.pptx/.ppt → static HTML (one absolutely positioned <c>section</c> per slide).</summary>
    /// <exception cref="InvalidDataException">not a presentation, or a damaged one</exception>
    public static string ToHtml(byte[] pptx, PptxHtmlOptions? opts = null, bool trusted = false) =>
        Text(pptx, 1, HtmlFlags(opts), trusted, "ToHtml");

    /// <summary>.pptx/.ppt → PDF with the shared converter (the machine's fonts and the metric substitutes); the same as
    /// <see cref="PptxPdf.ToPdf(byte[], SlidesPdfOptions?)"/>.</summary>
    public static byte[] ToPdf(byte[] pptx, SlidesPdfOptions? opts = null) => SlidesPdfConverter.Shared.ToPdf(pptx, opts);

    internal static uint MarkdownFlags(PptxMarkdownOptions? o) =>
        (o?.EmbedImages == true ? SlidesNative.TextImages : 0) | (o?.TsStrict == true ? SlidesNative.TextTsStrict : 0);

    internal static uint HtmlFlags(PptxHtmlOptions? o)
    {
        o ??= new PptxHtmlOptions();
        return (o.EmbedImages ? SlidesNative.TextImages : 0) | (o.FullDocument ? SlidesNative.TextFullDocument : 0)
            | (o.TsStrict ? SlidesNative.TextTsStrict : 0);
    }

    private static unsafe string Text(byte[] pptx, uint format, uint flags, bool trusted, string what)
    {
        ArgumentNullException.ThrowIfNull(pptx);
        var o = new SlidesNative.DeckOptions { Size = (uint)sizeof(SlidesNative.DeckOptions), Flags = trusted ? SlidesNative.DeckTrusted : 0 };
        var job = new SlidesNative.TextJob { Size = (uint)sizeof(SlidesNative.TextJob), Flags = flags };
        int status;
        BufferHandle buf;
        fixed (byte* data = pptx) status = SlidesNative.PptxToText(data, (nuint)pptx.Length, &o, format, &job, out buf);
        using (buf)
        {
            if (status != NativeMethods.Ok) throw NativeMethods.ErrorOf(status, what, default);
            return Encoding.UTF8.GetString(buf.ToArray());
        }
    }

    internal static unsafe string DeckText(DeckHandle deck, uint format, uint flags, string what)
    {
        var job = new SlidesNative.TextJob { Size = (uint)sizeof(SlidesNative.TextJob), Flags = flags };
        int status = SlidesNative.DeckToText(deck, format, &job, out var buf);
        using (buf)
        {
            if (status != NativeMethods.Ok) throw NativeMethods.ErrorOf(status, what, default);
            return Encoding.UTF8.GetString(buf.ToArray());
        }
    }
}
