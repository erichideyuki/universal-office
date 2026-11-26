using UniversalOffice.Export;
using Xunit;

namespace UniversalOffice.Docx.Tests;

/// <summary><see cref="DocxCompare"/> (rust-only plan W5, uo-ffi <c>uo_docx_compare</c>): the diff of two packages, the
/// TS <c>DocDiff</c> JSON, the typed records, the view buffer, the options and the errors. The diff itself is the uo-docx
/// port checked against the frozen TS (uo-docx parity_compare, uo-ffi compare_abi).</summary>
public class CompareTests
{
    private static string P(string text, string rPr = "") =>
        $"<w:p><w:r>{(rPr.Length > 0 ? $"<w:rPr>{rPr}</w:rPr>" : "")}<w:t xml:space=\"preserve\">{text}</w:t></w:r></w:p>";

    [Fact]
    public void Identical_documents_are_one_equal_edit()
    {
        var a = EditingFixtures.Docx(P("Alpha") + P("Beta"));
        var d = DocxCompare.Diff(a, a);
        Assert.Single(d.Edits);
        Assert.Equal("equal", d.Edits[0].Kind);
        Assert.Equal(new DocxDiffStats(0, 0, 0, 0, 2), d.Stats);
    }

    [Fact]
    public void A_changed_word_and_an_inserted_paragraph()
    {
        var a = EditingFixtures.Docx(P("one two three") + P("x") + P("tail"));
        var b = EditingFixtures.Docx(P("one TWO three") + P("x") + P("new") + P("tail"));
        Assert.Equal(
            "{\"edits\":[{\"kind\":\"change\",\"a\":{\"start\":1,\"end\":1},\"b\":{\"start\":1,\"end\":1},\"aBlocks\":[0],\"bBlocks\":[0],\"intra\":[{\"kind\":\"delete\",\"side\":\"a\",\"pairOffset\":0,\"startCh\":4,\"endCh\":7},{\"kind\":\"insert\",\"side\":\"b\",\"pairOffset\":0,\"startCh\":4,\"endCh\":7}]},"
            + "{\"kind\":\"equal\",\"a\":{\"start\":2,\"end\":2},\"b\":{\"start\":2,\"end\":2},\"aBlocks\":[1],\"bBlocks\":[1]},"
            + "{\"kind\":\"insert\",\"a\":{\"start\":3,\"end\":2},\"b\":{\"start\":3,\"end\":3},\"aBlocks\":[],\"bBlocks\":[2]},"
            + "{\"kind\":\"equal\",\"a\":{\"start\":3,\"end\":3},\"b\":{\"start\":4,\"end\":4},\"aBlocks\":[2],\"bBlocks\":[3]}],"
            + "\"stats\":{\"inserted\":1,\"deleted\":0,\"changed\":1,\"formatOnly\":0,\"equal\":2}}",
            DocxCompare.DiffJson(a, b));
        var d = DocxCompare.Diff(a, b);
        Assert.Equal(new[] { "change", "equal", "insert", "equal" }, d.Edits.Select(e => e.Kind));
        Assert.Equal(new DocxIntraEdit("delete", "a", 0, 4, 7), d.Edits[0].Intra![0]);
        Assert.Equal(new DocxBlockRange(3, 2), d.Edits[2].A);
        Assert.Null(DocxCompare.Diff(a, b, new DocxCompareOptions { IntraWord = false }).Edits[0].Intra);
        Assert.Equal(4, DocxCompare.Diff(a, b, new DocxCompareOptions { Algorithm = DocxDiffAlgorithm.Myers }).Edits.Count);
    }

    [Fact]
    public void Format_only_and_table_rows()
    {
        var d = DocxCompare.Diff(EditingFixtures.Docx(P("same")), EditingFixtures.Docx(P("same", "<w:b/>")));
        Assert.True(d.Edits[0].FormatOnly);
        Assert.Equal("minor", d.Edits[0].Importance);
        static string Tbl(params string[] rows) =>
            "<w:tbl><w:tblGrid><w:gridCol w:w=\"2000\"/></w:tblGrid>" + string.Concat(rows.Select(r => $"<w:tr><w:tc>{P(r)}</w:tc></w:tr>")) + "</w:tbl>";
        var t = DocxCompare.Diff(EditingFixtures.Docx(Tbl("a", "c")), EditingFixtures.Docx(Tbl("a", "b", "c")));
        var rows = t.Edits[0].TableRows![0]!;
        Assert.Equal(new[] { "equal", "insert", "equal" }, rows.Select(r => r.Kind));
        Assert.Equal(new[] { 1 }, rows[1].BRows);
    }

    [Fact]
    public void View_buffer_and_errors()
    {
        var a = EditingFixtures.Docx(P("Alpha"));
        var view = DocxCompare.ViewBuffer(a, a, new DocxCompareOptions { TrustedInput = true });
        Assert.Equal("UODV"u8.ToArray(), view[..4]);
        Assert.Equal(1, BitConverter.ToInt32(view, 4));
        var e = Assert.Throws<InvalidDataException>(() => DocxCompare.Diff(a, [1, 2, 3]));
        Assert.StartsWith("compare: b: ", e.Message);
        Assert.Throws<ArgumentNullException>(() => DocxCompare.Diff(null!, a));
    }
}
