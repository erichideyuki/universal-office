using System.IO.Compression;
using System.Text;
using UniversalOffice.Docx.Editing;
using Xunit;

namespace UniversalOffice.Docx.Tests;

/// <summary>Gate SEC2, S2 (answer (b), a closed list): the sanitizer keeps at the package root only the main document, the
/// properties, the thumbnail and the sensitivity label; the rest goes with the parts only it reached.</summary>
public class Sec2RootTests
{
    private const string Pr = "http://schemas.openxmlformats.org/package/2006/relationships";
    private const string R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private const string Od = "http://purl.oclc.org/ooxml/officeDocument/relationships";
    private const string Label = "http://schemas.microsoft.com/office/2020/02/relationships/classificationlabels";

    private static byte[] Package(string rootExtra, string typesExtra, params (string Name, string Text)[] parts)
    {
        string ct = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Default Extension=\"bin\" ContentType=\"application/octet-stream\"/><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/>" + typesExtra + "</Types>";
        string rels = $"<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"{Pr}\"><Relationship Id=\"rId1\" Type=\"{R}/officeDocument\" Target=\"word/document.xml\"/>{rootExtra}</Relationships>";
        string doc = $"<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><w:document xmlns:w=\"{EditingFixtures.W}\"><w:body><w:p><w:r><w:t>kept</w:t></w:r></w:p><w:sectPr/></w:body></w:document>";
        using var ms = new MemoryStream();
        using (var zip = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var (name, text) in new[] { ("[Content_Types].xml", ct), ("_rels/.rels", rels), ("word/document.xml", doc) }.Concat(parts))
            {
                using var w = new StreamWriter(zip.CreateEntry(name).Open(), new UTF8Encoding(false));
                w.Write(text);
            }
        }
        return ms.ToArray();
    }

    private static Dictionary<string, string> Entries(byte[] package)
    {
        using var zip = new ZipArchive(new MemoryStream(package), ZipArchiveMode.Read);
        var map = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var e in zip.Entries)
        {
            using var r = new StreamReader(e.Open());
            map[e.FullName] = r.ReadToEnd();
        }
        return map;
    }

    private const string X = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><x/>";

    [Fact]
    public void Sanitize_keeps_the_allowed_root_types_in_both_spellings()
    {
        var allowed = new (string Id, string Type, string Target)[]
        {
            ("rId2", $"{Pr}/metadata/core-properties", "docProps/core.xml"),
            ("rId3", $"{R}/extended-properties", "docProps/app.xml"),
            ("rId4", $"{Od}/extendedProperties", "docProps/app2.xml"),
            ("rId5", $"{R}/custom-properties", "docProps/custom.xml"),
            ("rId6", $"{Od}/customProperties", "docProps/custom2.xml"),
            ("rId7", $"{Pr}/metadata/thumbnail", "docProps/thumbnail.bin"),
            ("rId8", $"{Od}/metadata/thumbnail", "docProps/thumbnail2.bin"),
            ("rId9", Label, "docMetadata/LabelInfo.xml"),
        };
        string root = string.Concat(allowed.Select(a => $"<Relationship Id=\"{a.Id}\" Type=\"{a.Type}\" Target=\"{a.Target}\"/>"));
        byte[] input = Package(root, "", allowed.Select(a => (a.Target, X)).ToArray());
        using var d = DocxDocument.Open(input);
        DocxSanitizer.Sanitize(d, DocxSanitizeOptions.Output);
        var e = Entries(d.Save());
        foreach (var a in allowed)
        {
            Assert.Contains(a.Type, e["_rels/.rels"]);
            Assert.True(e.ContainsKey(a.Target), a.Target);
        }
    }

    [Fact]
    public void Sanitize_removes_every_other_root_relationship_with_its_parts()
    {
        string root =
            "<Relationship Id=\"rId20\" Type=\"http://schemas.microsoft.com/office/2006/relationships/ui/extensibility\" Target=\"customUI/customUI.xml\"/>" +
            "<Relationship Id=\"rId21\" Type=\"http://schemas.microsoft.com/office/2007/relationships/ui/extensibility\" Target=\"customUI/customUI14.xml\"/>" +
            "<Relationship Id=\"rId22\" Type=\"http://schemas.microsoft.com/office/2011/relationships/webextensiontaskpanes\" Target=\"word/webextensions/taskpanes.xml\"/>" +
            $"<Relationship Id=\"rId23\" Type=\"{Pr}/digital-signature/origin\" Target=\"_xmlsignatures/origin.bin\"/>" +
            "<Relationship Id=\"rId24\" Type=\"http://example.com/unknown\" Target=\"extra/blob.bin\"/>" +
            $"<Relationship Id=\"rId25\" Type=\"{Pr}/metadata/thumbnail\" Target=\"https://example.com/t.png\" TargetMode=\"External\"/>" +
            $"<Relationship Id=\"rId26\" Type=\"{Label}\" Target=\"docMetadata/LabelInfo.xml\"/>";
        byte[] input = Package(root, "",
            ("customUI/customUI.xml", X), ("customUI/customUI14.xml", X), ("word/webextensions/taskpanes.xml", X),
            ("_xmlsignatures/origin.bin", ""), ("extra/blob.bin", "blob"), ("docMetadata/LabelInfo.xml", X));
        using var d = DocxDocument.Open(input);
        DocxSanitizer.Sanitize(d, DocxSanitizeOptions.Content);
        var e = Entries(d.Save());
        string rels = e["_rels/.rels"];
        foreach (var id in new[] { "rId20", "rId21", "rId22", "rId23", "rId24", "rId25" }) Assert.DoesNotContain($"\"{id}\"", rels);
        Assert.Contains("\"rId26\"", rels);
        Assert.Contains("docMetadata/LabelInfo.xml", e.Keys);
        Assert.DoesNotContain(e.Keys, k => k.StartsWith("customUI/", StringComparison.Ordinal) || k.StartsWith("word/webextensions/", StringComparison.Ordinal) || k.StartsWith("_xmlsignatures/", StringComparison.Ordinal) || k.StartsWith("extra/", StringComparison.Ordinal));
        Assert.Contains(">kept<", e["word/document.xml"]);
    }

    [Fact]
    public void RemoveUnsafeContent_applies_the_root_list()
    {
        byte[] input = Package("<Relationship Id=\"rId24\" Type=\"http://example.com/unknown\" Target=\"extra/blob.bin\"/>", "", ("extra/blob.bin", "blob"));
        using var d = DocxDocument.Open(input);
        DocxSanitizer.RemoveUnsafeContent(d);
        var e = Entries(d.Save());
        Assert.DoesNotContain("rId24", e["_rels/.rels"]);
        Assert.False(e.ContainsKey("extra/blob.bin"));
    }
}
