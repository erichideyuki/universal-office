using System.Text;
using UniversalOffice.Converter;
using UniversalOffice.DocxLayout;
using UniversalOffice.Export;
using UniversalOffice.Pptx;
using UniversalOffice.Xlsx;
using Xunit;

namespace UniversalOffice.Converter.Tests;

/// <summary>The converter facade: each built-in pair answers what the facade it calls answers (the facades' own tests pin
/// those bytes against the Rust core), PDF input through PdfPig, the registry, the options and the errors.</summary>
public sealed class ConverterTests
{
    private static readonly string Core = typeof(ConverterTests).Assembly.GetCustomAttributes(typeof(System.Reflection.AssemblyMetadataAttribute), false)
        .Cast<System.Reflection.AssemblyMetadataAttribute>().Single(a => a.Key == "CoreDir").Value!;
    private static readonly string Repo = Path.GetFullPath(Path.Combine(Core, ".."));

    private static byte[] Read(string path) => File.ReadAllBytes(Path.Combine(Repo, path));
    private static byte[] Docx() => Read("core/tests/fixtures/docx/doc/listas.word.docx");
    private static byte[] Xlsx() => Read("sheet/samples/demo.xlsx");
    private static byte[] Pptx() => Read("slides/samples/reference.pptx");

    private static XlsxPdfOptions XlsxFonts() => new()
    {
        Fonts = new List<XlsxPdfFont> { new() { Data = Read("shared/fonts/files/carlito-regular.ttf") } },
    };

    [Fact]
    public void Detects_the_formats()
    {
        Assert.Equal(DocumentFormat.Docx, FormatDetector.Detect(Docx()));
        Assert.Equal(DocumentFormat.Xlsx, FormatDetector.Detect(Xlsx()));
        Assert.Equal(DocumentFormat.Pptx, FormatDetector.Detect(Pptx()));
        Assert.Equal(DocumentFormat.Pdf, FormatDetector.Detect(SimplePdf()));
        Assert.Throws<NotSupportedException>(() => FormatDetector.Detect("junk"u8));
        Assert.Throws<NotSupportedException>(() => Converter.ToMarkdown(Read("core/tests/fixtures/docx/doc/listas.doc")));
    }

    [Fact]
    public void Office_formats_equal_the_facades()
    {
        var docx = Docx();
        Assert.Equal(DocxExport.ToMarkdown(docx), Converter.ToMarkdown(docx));
        Assert.Equal(DocxExport.ToHtml(docx), Converter.Convert(docx, new ConversionRequest("html")).Text);
        var md = new DocxMarkdownOptions { Title = "Lists", Images = "omit" };
        Assert.Equal(DocxExport.ToMarkdown(docx, md), Converter.ToMarkdown(docx, md));

        var xlsx = Xlsx();
        Assert.Equal(XlsxExport.ToMarkdown(xlsx), Converter.ToMarkdown(xlsx));
        // the converter's HTML is a whole document by default, as in 0.9
        Assert.Equal(XlsxExport.ToHtml(xlsx, new XlsxHtmlOptions { FullDocument = true }), Converter.Convert(xlsx, new ConversionRequest("html")).Text);
        var fonts = XlsxFonts();
        Assert.Equal(XlsxExport.ToPdf(xlsx, fonts), Converter.Convert(xlsx, new ConversionRequest("pdf", Options: fonts)).Bytes);

        var pptx = Pptx();
        Assert.Equal(PptxExport.ToMarkdown(pptx), Converter.ToMarkdown(pptx));
        Assert.Contains("## Slide 1", Converter.ToMarkdown(pptx), StringComparison.Ordinal);
        Assert.Equal(PptxExport.ToHtml(pptx, new PptxHtmlOptions { FullDocument = true }), Converter.Convert(pptx, new ConversionRequest("html")).Text);
        Assert.Equal(SlidesPdfConverter.Shared.ToPdf(pptx), Converter.Convert(pptx, new ConversionRequest("pdf")).Bytes);
    }

    [Fact]
    public void Docx_to_pdf_uses_the_layout_engine()
    {
        var docx = Docx();
        var result = Converter.Convert(docx, new ConversionRequest("pdf"));
        Assert.Equal("application/pdf", result.MediaType);
        Assert.Equal(DocxPdf.ToPdf(docx), result.Bytes);
        var opts = new LayoutOptions { MaxPages = 1 };
        Assert.Equal(DocxPdf.ToPdf(docx, DocxPdfConverter.Shared, opts), Converter.Convert(docx, new ConversionRequest("pdf", Options: opts)).Bytes);
        // a .doc read as a docx by an explicit source goes through the .doc conversion of the facade
        var doc = Read("core/tests/fixtures/docx/doc/listas.doc");
        Assert.StartsWith("%PDF-", Encoding.ASCII.GetString(Converter.Convert(doc, new ConversionRequest("pdf", DocumentFormat.Docx)).Bytes!, 0, 5), StringComparison.Ordinal);
    }

    [Fact]
    public void Pdf_input_is_read_as_text()
    {
        byte[] pdf = SimplePdf();
        string markdown = Converter.ToMarkdown(pdf);
        Assert.Contains("PDF heading", markdown, StringComparison.Ordinal);
        Assert.Contains("Hello PDF", markdown, StringComparison.Ordinal);
        Assert.Contains("<!doctype html>", Converter.Convert(pdf, new ConversionRequest("html")).Text, StringComparison.Ordinal);
        Assert.Equal(pdf, Converter.Convert(pdf, new ConversionRequest("pdf")).Bytes);
        // the PDF the layout engine writes reads back
        var fromDocx = Converter.Convert(Docx(), new ConversionRequest("pdf")).Bytes!;
        Assert.False(string.IsNullOrWhiteSpace(Converter.ToMarkdown(fromDocx)));
    }

    [Fact]
    public async Task The_registry_is_extensible()
    {
        var converter = OfficeConverter.CreateDefault().Register("docx", "text", (_, _, _) =>
            ValueTask.FromResult(new ConversionResult("text/plain", Text: "plain text")));
        Assert.True(converter.CanConvert("docx", "text"));
        Assert.False(OfficeConverter.Default.CanConvert("docx", "text"));
        foreach (var s in new[] { "docx", "xlsx", "pptx", "pdf" })
            foreach (var t in new[] { "html", "markdown", "pdf" })
                Assert.True(OfficeConverter.Default.CanConvert(s, t), $"{s} -> {t}");
        var result = await converter.ConvertAsync(Docx(), new ConversionRequest("text"));
        Assert.Equal("plain text", result.Text);
    }

    [Fact]
    public async Task Options_and_errors()
    {
        // options of another conversion
        Assert.Throws<ArgumentException>(() => Converter.ToMarkdown(Docx(), new PptxMarkdownOptions()));
        // the sheet PDF needs fonts
        Assert.Throws<ArgumentException>(() => Converter.Convert(Xlsx(), new ConversionRequest("pdf")));
        Assert.Throws<NotSupportedException>(() => Converter.Convert(Docx(), new ConversionRequest("odt")));
        Assert.Throws<InvalidDataException>(() => Converter.Convert("PK"u8.ToArray(), new ConversionRequest("markdown", DocumentFormat.Docx)));
        using var cts = new CancellationTokenSource();
        cts.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () =>
            await OfficeConverter.Default.ConvertAsync(Docx(), new ConversionRequest("pdf"), cts.Token));
    }

    private static byte[] SimplePdf()
    {
        string[] objects =
        [
            "<< /Type /Catalog /Pages 2 0 R >>",
            "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
            "<< /Length 74 >>\nstream\nBT /F1 24 Tf 72 720 Td (PDF heading) Tj 0 -40 Td /F1 12 Tf (Hello PDF) Tj ET\nendstream",
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        ];
        var output = new StringBuilder("%PDF-1.4\n");
        var offsets = new List<int> { 0 };
        for (int index = 0; index < objects.Length; index++)
        {
            offsets.Add(Encoding.ASCII.GetByteCount(output.ToString()));
            output.Append($"{index + 1} 0 obj\n{objects[index]}\nendobj\n");
        }
        int xref = Encoding.ASCII.GetByteCount(output.ToString());
        output.Append($"xref\n0 {objects.Length + 1}\n0000000000 65535 f \n");
        foreach (int offset in offsets.Skip(1)) output.Append($"{offset:0000000000} 00000 n \n");
        output.Append($"trailer\n<< /Size {objects.Length + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF");
        return Encoding.ASCII.GetBytes(output.ToString());
    }
}
