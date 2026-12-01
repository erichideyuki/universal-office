using UniversalOffice.DocxLayout;
using UniversalOffice.Export;
using UniversalOffice.Pptx;
using UniversalOffice.Xlsx;

namespace UniversalOffice.Converter;

/// <summary>The result of a conversion: text (HTML, Markdown) or bytes (PDF).</summary>
public sealed record ConversionResult(string MediaType, string? Text = null, byte[]? Bytes = null)
{
    public static ConversionResult Html(string value) => new("text/html", Text: value);
    public static ConversionResult Markdown(string value) => new("text/markdown", Text: value);
    public static ConversionResult Pdf(byte[] value) => new("application/pdf", Bytes: value);
}

/// <summary>What to convert to (<c>"html"</c>, <c>"markdown"</c>, <c>"pdf"</c> or a registered target), the source format
/// (detected from the bytes when null) and the options of the handler (see <see cref="OfficeConverter.CreateDefault"/>).</summary>
public sealed record ConversionRequest(string Target, DocumentFormat? Source = null, object? Options = null);

/// <summary>A conversion of one source/target pair.</summary>
public delegate ValueTask<ConversionResult> ConversionHandler(byte[] input, object? options, CancellationToken cancellationToken);

/// <summary>Extensible source/target registry. The built-in pairs convert DOCX, XLSX and PPTX with the UniversalOffice Rust
/// core (the facades <c>UniversalOffice.Docx</c>, <c>.Xlsx</c> and <c>.Pptx</c>, whose native library this package uses) and
/// read PDF with PdfPig.</summary>
public sealed class OfficeConverter
{
    private readonly Dictionary<string, ConversionHandler> handlers = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>The default registry (<see cref="CreateDefault"/>).</summary>
    public static OfficeConverter Default { get; } = CreateDefault();

    /// <summary>Adds (or replaces) the handler of <paramref name="source"/> → <paramref name="target"/>.</summary>
    public OfficeConverter Register(string source, string target, ConversionHandler handler)
    {
        handlers[$"{source}:{target}"] = handler;
        return this;
    }

    /// <summary>A handler of <paramref name="source"/> → <paramref name="target"/> is registered.</summary>
    public bool CanConvert(string source, string target) => handlers.ContainsKey($"{source}:{target}");

    /// <summary>Converts <paramref name="input"/>; the source format is detected from the bytes unless the request names it.</summary>
    /// <exception cref="NotSupportedException">an unknown source format, or no handler for the pair.</exception>
    public ValueTask<ConversionResult> ConvertAsync(byte[] input, ConversionRequest request, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(input);
        ArgumentNullException.ThrowIfNull(request);
        var source = request.Source ?? FormatDetector.Detect(input);
        if (!handlers.TryGetValue($"{source.ToString().ToLowerInvariant()}:{request.Target}", out var handler))
            throw new NotSupportedException($"Unsupported conversion: {source} -> {request.Target}");
        return handler(input, request.Options, cancellationToken);
    }

    /// <summary>The built-in pairs and the options each one takes (null = the defaults):
    /// <list type="table">
    /// <item><term>docx → html / markdown / pdf</term><description><see cref="DocxHtmlOptions"/> (a whole document by default) /
    /// <see cref="DocxMarkdownOptions"/> / <see cref="LayoutOptions"/> (the PDF of the layout engine with the machine's fonts and
    /// the metric substitutes, <see cref="DocxPdfConverter.Shared"/>)</description></item>
    /// <item><term>xlsx → html / markdown / pdf</term><description><see cref="XlsxHtmlOptions"/> (a whole document by default) /
    /// <see cref="XlsxExportOptions"/> / <see cref="XlsxPdfOptions"/> (required: at least one TrueType font)</description></item>
    /// <item><term>pptx → html / markdown / pdf</term><description><see cref="PptxHtmlOptions"/> (a whole document by default) /
    /// <see cref="PptxMarkdownOptions"/> / <see cref="SlidesPdfOptions"/> (the machine's fonts,
    /// <see cref="SlidesPdfConverter.Shared"/>)</description></item>
    /// <item><term>pdf → html / markdown / pdf</term><description><see cref="PdfMarkdownOptions"/> (text-based, PdfPig) / the
    /// same / none (a copy of the input)</description></item>
    /// </list>
    /// Options of another type are an <see cref="ArgumentException"/>.</summary>
    public static OfficeConverter CreateDefault() => new OfficeConverter()
        .Register("docx", "html", (input, options, _) => Done(ConversionResult.Html(
            DocxExport.ToHtml(input, Options(options, () => new DocxHtmlOptions { FullDocument = true })))))
        .Register("docx", "markdown", (input, options, _) => Done(ConversionResult.Markdown(
            DocxExport.ToMarkdown(input, Options<DocxMarkdownOptions>(options)))))
        .Register("docx", "pdf", (input, options, ct) => Done(ConversionResult.Pdf(
            DocxPdf.ToPdf(input, DocxPdfConverter.Shared, Options<LayoutOptions>(options), null, ct))))
        .Register("xlsx", "html", (input, options, ct) => Done(ConversionResult.Html(
            XlsxExport.ToHtml(input, Options(options, () => new XlsxHtmlOptions { FullDocument = true }), ct))))
        .Register("xlsx", "markdown", (input, options, ct) => Done(ConversionResult.Markdown(
            XlsxExport.ToMarkdown(input, Options<XlsxExportOptions>(options), ct))))
        .Register("xlsx", "pdf", (input, options, ct) => Done(ConversionResult.Pdf(
            XlsxExport.ToPdf(input, Options<XlsxPdfOptions>(options)
                ?? throw new ArgumentException("XLSX -> PDF needs XlsxPdfOptions with at least one TrueType font.", nameof(options)), ct))))
        .Register("pptx", "html", (input, options, _) => Done(ConversionResult.Html(
            PptxExport.ToHtml(input, Options(options, () => new PptxHtmlOptions { FullDocument = true })))))
        .Register("pptx", "markdown", (input, options, _) => Done(ConversionResult.Markdown(
            PptxExport.ToMarkdown(input, Options<PptxMarkdownOptions>(options)))))
        .Register("pptx", "pdf", (input, options, ct) => Done(ConversionResult.Pdf(
            SlidesPdfConverter.Shared.ToPdf(input, Options<SlidesPdfOptions>(options), ct))))
        .Register("pdf", "html", (input, options, _) => Done(ConversionResult.Html(PdfMarkdown.ToHtml(input, Options<PdfMarkdownOptions>(options)))))
        .Register("pdf", "markdown", (input, options, _) => Done(ConversionResult.Markdown(PdfMarkdown.ToMarkdown(input, Options<PdfMarkdownOptions>(options)))))
        .Register("pdf", "pdf", (input, _, _) => Done(ConversionResult.Pdf([.. input])));

    private static ValueTask<ConversionResult> Done(ConversionResult r) => ValueTask.FromResult(r);

    private static T? Options<T>(object? options) where T : class => options switch
    {
        null => null,
        T t => t,
        _ => throw new ArgumentException($"Options of type {options.GetType().Name}; this conversion takes {typeof(T).Name}.", nameof(options)),
    };

    private static T Options<T>(object? options, Func<T> fallback) where T : class => Options<T>(options) ?? fallback();
}

/// <summary>One-call helpers over <see cref="OfficeConverter.Default"/>.</summary>
public static class Converter
{
    /// <summary>Converts synchronously with the default registry.</summary>
    public static ConversionResult Convert(byte[] input, ConversionRequest request) =>
        OfficeConverter.Default.ConvertAsync(input, request).AsTask().GetAwaiter().GetResult();

    /// <summary>Any supported input → Markdown.</summary>
    public static string ToMarkdown(byte[] input, object? options = null) =>
        Convert(input, new ConversionRequest("markdown", Options: options)).Text!;
}
