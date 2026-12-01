using System.Security.Cryptography;
using System.Text;
using UniversalOffice.Core;
using UniversalOffice.DocBinary;
using UniversalOffice.Export;
using UniversalOffice.Native;
using Xunit;

namespace UniversalOffice.Docx.Tests;

/// <summary>The Word conversions besides the PDF (.doc → .docx, .docx/.doc → Markdown/HTML): the facade's bytes equal the
/// native digests the Rust test pinned (uo-ffi tests/parity/docx-text-native.tsv, written by tests/docx_text_abi.rs), the
/// refusals by class, the 0.9 entry points, and the memory gate (nothing left once the calls return).</summary>
public class DocxTextTests
{
    private static string Digest(byte[] b) => $"{b.Length}:{Convert.ToHexString(SHA256.HashData(b)).ToLowerInvariant()}";

    private static IEnumerable<(string File, string Variant, string Digest)> Rows() =>
        File.ReadLines(Path.Combine(Fixtures.Core, "crates", "uo-ffi", "tests", "parity", "docx-text-native.tsv"))
            .Where(l => l.Length > 0 && l[0] != '#')
            .Select(l => l.Split('\t'))
            .Select(f => (f[0], f[1], f[2]));

    private static byte[] Run(byte[] input, string variant) => variant switch
    {
        "doc" => DocBinary.DocBinary.ConvertDocToDocx(input),
        "doc-noprops" => DocBinary.DocBinary.ConvertDocToDocx(input, new ConvertOptions { DocProps = false }),
        "md-data" => Utf8(DocxExport.ToMarkdown(input, new DocxMarkdownOptions { TrustedInput = true })),
        "md-omit-title" => Utf8(DocxExport.ToMarkdown(input, new DocxMarkdownOptions { Images = "omit", Title = "Título" })),
        "html-data" => Utf8(DocxExport.ToHtml(input, new DocxHtmlOptions { TrustedInput = true })),
        "html-omit-title" => Utf8(DocxExport.ToHtml(input, new DocxHtmlOptions { Images = "omit", Title = "Título" })),
        "html-fragment" => Utf8(DocxExport.ToHtml(input, new DocxHtmlOptions { FullDocument = false })),
        _ => throw new InvalidOperationException(variant),
    };

    private static byte[] Utf8(string s) => Encoding.UTF8.GetBytes(s);

    [Fact]
    public void The_facade_equals_the_native_digests()
    {
        int n = 0;
        foreach (var (file, variant, digest) in Rows())
        {
            var input = File.ReadAllBytes(Path.Combine(Fixtures.Repo, file));
            Assert.True(Digest(Run(input, variant)) == digest, $"{file} {variant}");
            Assert.Equal(file.EndsWith(".doc", StringComparison.Ordinal), DocBinary.DocBinary.IsWordBinary(input));
            n++;
        }
        Assert.True(n >= 130, $"{n} rows");
    }

    [Fact]
    public void Parts_are_the_entries_of_the_converted_package()
    {
        var doc = File.ReadAllBytes(Path.Combine(Fixtures.Core, "tests", "fixtures", "docx", "doc", "imagens.doc"));
        var parts = DocBinary.DocBinary.ConvertDocToParts(doc);
        Assert.Contains(parts, p => p.Key == "word/document.xml");
        Assert.Contains(parts, p => p.Key == "[Content_Types].xml");
        Assert.DoesNotContain(DocBinary.DocBinary.ConvertDocToParts(doc, new ConvertOptions { DocProps = false }), p => p.Key == "docProps/app.xml");
        Assert.Contains(parts, p => p.Key == "docProps/app.xml");
        // the converted package is a .docx the exporters and the PDF path read
        var docx = DocBinary.DocBinary.ConvertDocToDocx(doc);
        Assert.Equal(DocxExport.ToMarkdown(doc), DocxExport.ToMarkdown(docx));
    }

    [Fact]
    public void Refusals_by_class()
    {
        Assert.False(DocBinary.DocBinary.IsWordBinary([]));
        Assert.False(DocBinary.DocBinary.IsWordBinary("junk"u8.ToArray()));
        Assert.Throws<ArgumentNullException>(() => DocBinary.DocBinary.IsWordBinary(null!));
        var e = Assert.Throws<DocFormatException>(() => DocBinary.DocBinary.ConvertDocToDocx("junk"u8.ToArray()));
        Assert.IsType<InvalidDataException>(e.InnerException);
        var docx = File.ReadAllBytes(Path.Combine(Fixtures.Core, "tests", "fixtures", "docx", "doc", "tabelas.word.docx"));
        Assert.Throws<DocFormatException>(() => DocBinary.DocBinary.ConvertDocToDocx(docx));
        Assert.Throws<InvalidDataException>(() => DocxExport.ToMarkdown("junk"u8.ToArray()));
        Assert.Throws<InvalidDataException>(() => DocxExport.ToHtml("PK\x03\x04"u8.ToArray()));
        Assert.Throws<ArgumentException>(() => DocxExport.ToMarkdown(docx, new DocxMarkdownOptions { Images = "links" }));
        Assert.Throws<ArgumentNullException>(() => DocxExport.ToHtml(null!));
    }

    [Fact]
    public void The_09_entry_points_call_the_exporters()
    {
        var docx = File.ReadAllBytes(Path.Combine(Fixtures.Core, "tests", "fixtures", "docx", "doc", "listas.word.docx"));
        Assert.Equal(DocxExport.ToMarkdown(docx), FromDocx.DocxToMarkdown(docx));
        Assert.Equal(DocxExport.ToHtml(docx, new DocxHtmlOptions { Title = "x" }), FromDocx.DocxToHtml(docx, new DocxHtmlOptions { Title = "x" }));
        var html = DocxExport.ToHtml(docx, new DocxHtmlOptions { Title = "Lists" });
        Assert.StartsWith("<!DOCTYPE html>", html, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("<title>Lists</title>", html, StringComparison.Ordinal);
        Assert.DoesNotContain("<html", DocxExport.ToHtml(docx, new DocxHtmlOptions { FullDocument = false }), StringComparison.Ordinal);
    }

    [Fact]
    public void Nothing_is_left_once_the_calls_return()
    {
        if (!NativeCore.IsCountingMemory) return;
        var doc = File.ReadAllBytes(Path.Combine(Fixtures.Core, "tests", "fixtures", "docx", "doc", "notas-campos.doc"));
        // warm the lazy statics, then measure
        DocxExport.ToHtml(doc);
        DocBinary.DocBinary.ConvertDocToDocx(doc);
        long before = NativeCore.LiveBytes;
        for (int i = 0; i < 20; i++)
        {
            DocxExport.ToMarkdown(doc);
            DocxExport.ToHtml(doc, new DocxHtmlOptions { Images = "omit" });
            DocBinary.DocBinary.ConvertDocToDocx(doc);
            Assert.True(DocBinary.DocBinary.IsWordBinary(doc));
            Assert.ThrowsAny<Exception>(() => DocxExport.ToMarkdown("junk"u8.ToArray()));
        }
        Assert.Equal(before, NativeCore.LiveBytes);
    }
}
