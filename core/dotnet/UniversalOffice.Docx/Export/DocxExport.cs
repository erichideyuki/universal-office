using System.Text;
using UniversalOffice.Native;

namespace UniversalOffice.Export;

/// <summary>Options of <see cref="DocxExport.ToMarkdown"/> (the <c>MarkdownOptions</c> of docx-core).</summary>
public sealed class DocxMarkdownOptions
{
    /// <summary>A <c># title</c> before the body (none by default).</summary>
    public string? Title;

    /// <summary><c>"data"</c> (default): pictures as <c>data:</c> URIs; <c>"omit"</c>: a placeholder.</summary>
    public string Images = "data";

    /// <summary>The document comes from a trusted source: the default package limits instead of the lower ones for
    /// untrusted input (default false).</summary>
    public bool TrustedInput;
}

/// <summary>Options of <see cref="DocxExport.ToHtml"/> (the <c>HtmlOptions</c> of docx-core).</summary>
public sealed class DocxHtmlOptions
{
    /// <summary>A whole document with <c>&lt;head&gt;</c> and <c>&lt;style&gt;</c> (default true); false gives the body
    /// fragment.</summary>
    public bool FullDocument = true;

    /// <summary>The <c>&lt;title&gt;</c> (none by default).</summary>
    public string? Title;

    /// <summary><c>"data"</c> (default): pictures as <c>data:</c> URIs; <c>"omit"</c>: a placeholder.</summary>
    public string Images = "data";

    /// <summary>The document comes from a trusted source (default false), as <see cref="DocxMarkdownOptions.TrustedInput"/>.</summary>
    public bool TrustedInput;
}

/// <summary>The readable exports of a Word document by the Rust core (uo-docx <c>export</c>, the port of docx-core's
/// <c>toMarkdown</c>/<c>toHtml</c> over <c>exportDocFromFullDocument</c>): the body in the final view of tracked changes,
/// tables, lists, notes and comments, not paginated. A Word 97-2003 .doc is converted on the way in. The PDF (paginated, with
/// the layout engine) is <see cref="DocxPdf"/>.</summary>
public static class DocxExport
{
    /// <summary>.docx/.doc → Markdown (GFM).</summary>
    /// <exception cref="InvalidDataException">not a Word document, a damaged one, or a list level the exporter refuses.</exception>
    /// <exception cref="UniversalOffice.Core.OfficeLimitExceededException">a package limit for untrusted input, or the output
    /// past the exporter's limit.</exception>
    public static string ToMarkdown(byte[] docx, DocxMarkdownOptions? options = null) =>
        Text(docx, 0, Flags(options?.Images, options?.TrustedInput == true, fragment: false), options?.Title, "ToMarkdown");

    /// <summary>.docx/.doc → HTML.</summary>
    /// <exception cref="InvalidDataException">not a Word document, or a damaged one.</exception>
    /// <exception cref="UniversalOffice.Core.OfficeLimitExceededException">a package limit for untrusted input.</exception>
    public static string ToHtml(byte[] docx, DocxHtmlOptions? options = null) =>
        Text(docx, 1, Flags(options?.Images, options?.TrustedInput == true, fragment: options?.FullDocument == false), options?.Title, "ToHtml");

    /// <summary>.docx/.doc → PDF with the shared converter (the machine's fonts and the metric substitutes); the same as
    /// <see cref="DocxPdf.ToPdf(byte[])"/>.</summary>
    public static byte[] ToPdf(byte[] docx) => DocxPdf.ToPdf(docx);

    private static uint Flags(string? images, bool trusted, bool fragment)
    {
        uint flags = trusted ? DocxTextNative.TextTrusted : 0;
        flags |= (images ?? "data") switch
        {
            "data" => 0u,
            "omit" => DocxTextNative.TextOmitImages,
            _ => throw new ArgumentException($"Images: \"{images}\" (expected \"data\" or \"omit\")", nameof(images)),
        };
        if (fragment) flags |= DocxTextNative.TextFragment;
        return flags;
    }

    private static unsafe string Text(byte[] docx, uint format, uint flags, string? title, string what)
    {
        ArgumentNullException.ThrowIfNull(docx);
        var t = string.IsNullOrEmpty(title) ? Array.Empty<byte>() : Encoding.UTF8.GetBytes(title);
        int status;
        BufferHandle buf;
        fixed (byte* data = docx)
        fixed (byte* tp = t)
        {
            var job = new DocxTextNative.TextJob
            {
                Size = (uint)sizeof(DocxTextNative.TextJob),
                Flags = flags,
                Title = tp,
                TitleLen = (nuint)t.Length,
            };
            status = DocxTextNative.DocxToText(data, (nuint)docx.Length, format, &job, out buf);
        }
        using (buf)
        {
            if (status != NativeMethods.Ok) throw NativeMethods.ErrorOf(status, what, default);
            return Encoding.UTF8.GetString(buf.ToArray());
        }
    }
}

/// <summary>The 0.9 entry points of the standalone path (bytes → Markdown/HTML), kept for source compatibility; they call
/// <see cref="DocxExport"/>.</summary>
public static class FromDocx
{
    /// <summary>Exports the bytes of a .docx straight to Markdown (GFM); see <see cref="DocxExport.ToMarkdown"/>.</summary>
    public static string DocxToMarkdown(byte[] bytes, DocxMarkdownOptions? opts = null) => DocxExport.ToMarkdown(bytes, opts);

    /// <summary>Exports the bytes of a .docx straight to HTML; see <see cref="DocxExport.ToHtml"/>.</summary>
    public static string DocxToHtml(byte[] bytes, DocxHtmlOptions? opts = null) => DocxExport.ToHtml(bytes, opts);
}
