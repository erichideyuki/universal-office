using System.Text;
using UniversalOffice.DocxLayout;
using UniversalOffice.Native;
using Xunit;
using Xunit.Abstractions;

namespace UniversalOffice.Docx.Tests;

/// <summary>The fonts of the optional NuGet UniversalOffice.Fonts (plan A3c): a converter indexes the package's
/// <c>universal-office-fonts</c> folder with no configuration, so a Japanese and an Arabic paragraph come out in the Noto
/// fonts. The folder is the one `npm run fonts:nuget` gathers for the pack (core/target/fonts-pack: the script faces and the
/// whole CJK), else the script faces of `npm run fonts:scripts` (Arabic only); without either the test has nothing to
/// convert with and says so.</summary>
public class PackageFontsTests(ITestOutputHelper log)
{
    private static byte[] Paragraphs(bool japanese) => EditingFixtures.Docx(
        (japanese
            ? "<w:p><w:r><w:rPr><w:rFonts w:ascii=\"Noto Sans JP\" w:hAnsi=\"Noto Sans JP\" w:eastAsia=\"Noto Sans JP\" w:cs=\"Noto Sans JP\"/><w:lang w:eastAsia=\"ja-JP\"/></w:rPr><w:t>日本語の文章です。</w:t></w:r></w:p>"
            : "") +
        "<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:rPr><w:rFonts w:ascii=\"Noto Sans Arabic\" w:hAnsi=\"Noto Sans Arabic\" w:cs=\"Noto Sans Arabic\"/><w:rtl/><w:lang w:bidi=\"ar-SA\"/></w:rPr><w:t>مرحبا بالعالم</w:t></w:r></w:p>" +
        "<w:sectPr><w:pgSz w:w=\"11906\" w:h=\"16838\"/><w:pgMar w:top=\"1417\" w:right=\"1701\" w:bottom=\"1417\" w:left=\"1701\" w:header=\"708\" w:footer=\"708\" w:gutter=\"0\"/></w:sectPr>");

    private static string Pdf(string? packageFolder, byte[] docx)
    {
        var options = new DocxPdfConverterOptions
        {
            SystemFonts = false,
            FontDirectories = [Path.Combine(Fixtures.Repo, "shared", "fonts", "files")],
            PackageFontsDirectory = packageFolder,
        };
        using var conv = new DocxPdfConverter(options);
        return Encoding.Latin1.GetString(conv.ToPdf(docx, pdfOpts: new PdfRenderOptions { Compress = false }));
    }

    [Fact]
    public void The_package_folder_is_indexed_with_no_configuration()
    {
        string pack = Path.Combine(Fixtures.Core, "target", "fonts-pack");
        string scripts = Path.Combine(Fixtures.Repo, "tools", "fonts", "scripts", "out");
        bool whole = File.Exists(Path.Combine(pack, "fonts.json"));
        string? folder = whole ? pack : File.Exists(Path.Combine(scripts, "notosansarabic-regular.ttf")) ? scripts : null;
        if (folder is null)
        {
            log.WriteLine("no package fonts: run `npm run fonts:scripts` (and `npm run fonts:nuget` for CJK); nothing converted");
            return;
        }
        log.WriteLine($"package fonts: {folder}");
        var docx = Paragraphs(japanese: whole);

        // the folder of the package: the Noto faces are found and embedded
        string with = Pdf(folder, docx);
        Assert.Contains("NotoSansArabic", with);
        if (whole) Assert.Contains("NotoSansJP", with);
        Assert.Equal(folder, PackageFonts.Folder(folder));

        // no folder (the app without the package): the same document has no Noto font
        string missing = Path.Combine(Path.GetTempPath(), "uo-no-package-fonts-" + Guid.NewGuid().ToString("N"));
        Assert.Null(PackageFonts.Folder(missing));
        string without = Pdf(missing, docx);
        Assert.DoesNotContain("NotoSansArabic", without);
        Assert.DoesNotContain("NotoSansJP", without);
    }

    [Fact]
    public void The_package_folder_comes_after_the_callers_folders_once()
    {
        string dir = Directory.CreateTempSubdirectory("uo-package-fonts-").FullName;
        try
        {
            var lines = Encoding.UTF8.GetString(PackageFonts.FontDirs(["/a", "/b"], dir)).Split('\n');
            Assert.Equal(new[] { "/a", "/b", Path.GetFullPath(dir) }, lines);
            lines = Encoding.UTF8.GetString(PackageFonts.FontDirs([Path.GetFullPath(dir)], dir)).Split('\n');
            Assert.Equal(new[] { Path.GetFullPath(dir) }, lines);
            Assert.Equal("/a", Encoding.UTF8.GetString(PackageFonts.FontDirs(["/a"], Path.Combine(dir, "nope"))));
        }
        finally
        {
            Directory.Delete(dir);
        }
    }
}
