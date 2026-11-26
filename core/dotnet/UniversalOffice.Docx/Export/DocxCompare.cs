using System.Text.Json;
using System.Text.Json.Serialization;
using UniversalOffice.Native;

namespace UniversalOffice.Export;

/// <summary>The diff algorithm of a comparison.</summary>
public enum DocxDiffAlgorithm
{
    /// <summary>Histogram diff (the default: rare paragraphs anchor the alignment).</summary>
    Histogram,
    /// <summary>Myers' minimal diff.</summary>
    Myers,
}

/// <summary>Options of <see cref="DocxCompare"/>.</summary>
public sealed class DocxCompareOptions
{
    /// <summary>The block diff (default histogram).</summary>
    public DocxDiffAlgorithm Algorithm = DocxDiffAlgorithm.Histogram;

    /// <summary>Word-level marks inside changed paragraphs (default true).</summary>
    public bool IntraWord = true;

    /// <summary>The documents come from a trusted source: the default package limits instead of the lower ones for
    /// untrusted input (default false).</summary>
    public bool TrustedInput;
}

/// <summary>1-based, inclusive block range; <c>End = Start - 1</c> is empty.</summary>
public sealed record DocxBlockRange(int Start, int End);

/// <summary>A word inserted or deleted inside an aligned pair of a <c>change</c> edit (UTF-16 offsets in the paragraph's text).</summary>
public sealed record DocxIntraEdit(string Kind, string Side, int PairOffset, int StartCh, int EndCh);

/// <summary>A row of the nested diff of a changed pair of tables (0-based rows).</summary>
public sealed record DocxTableRowEdit(string Kind, IReadOnlyList<int> ARows, IReadOnlyList<int> BRows, bool FormatOnly);

/// <summary>An edit of the diff: <c>equal</c>, <c>insert</c>, <c>delete</c> or <c>change</c> over block ranges of each document.</summary>
public sealed record DocxDiffEdit(
    string Kind,
    DocxBlockRange A,
    DocxBlockRange B,
    IReadOnlyList<int> ABlocks,
    IReadOnlyList<int> BBlocks,
    bool FormatOnly,
    string? Importance,
    IReadOnlyList<DocxIntraEdit>? Intra,
    IReadOnlyList<IReadOnlyList<DocxTableRowEdit>?>? TableRows);

/// <summary>Counts by block.</summary>
public sealed record DocxDiffStats(int Inserted, int Deleted, int Changed, int FormatOnly, int Equal);

/// <summary>The diff of two documents (the <c>DocDiff</c> of @universal-office/compare).</summary>
public sealed record DocxDiff(IReadOnlyList<DocxDiffEdit> Edits, DocxDiffStats Stats);

/// <summary>Comparison of two Word documents (.docx) by the Rust core (uo-docx <c>compare</c>, the diff of
/// @universal-office/compare and <c>&lt;universal-write-diff&gt;</c>): the bodies in the final view of tracked changes,
/// block by block (paragraphs and tables), with word-level marks in changed paragraphs and a row diff in changed tables.
/// The work is bounded: a hostile pair answers a valid, not minimal, script.</summary>
public static class DocxCompare
{
    private static readonly JsonSerializerOptions Json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    /// <summary>The diff of <paramref name="a"/> and <paramref name="b"/>.</summary>
    /// <exception cref="InvalidDataException">a document is not a readable .docx (the message starts with <c>a:</c> or <c>b:</c>).</exception>
    /// <exception cref="UniversalOffice.Core.OfficeLimitExceededException">a package limit for untrusted input.</exception>
    public static DocxDiff Diff(byte[] a, byte[] b, DocxCompareOptions? options = null) =>
        JsonSerializer.Deserialize<DocxDiff>(DiffJson(a, b, options), Json)
        ?? throw new UniversalOfficeException("compare: empty result", NativeMethods.Internal, "");

    /// <summary>The diff as the JSON of the TS <c>DocDiff</c> (<c>JSON.stringify(diffDocuments(a, b))</c> of 0.9).</summary>
    public static string DiffJson(byte[] a, byte[] b, DocxCompareOptions? options = null) =>
        System.Text.Encoding.UTF8.GetString(Run(a, b, options, 0));

    /// <summary>The view buffer of the comparison (the diff and both documents' final views, the layout of
    /// uo-docx <c>compare::view</c>, version 1): what <c>&lt;universal-write-diff&gt;</c> renders, for a host that
    /// ships it to a browser.</summary>
    public static byte[] ViewBuffer(byte[] a, byte[] b, DocxCompareOptions? options = null) =>
        Run(a, b, options, NativeMethods.CompareView);

    private static unsafe byte[] Run(byte[] a, byte[] b, DocxCompareOptions? options, uint extra)
    {
        ArgumentNullException.ThrowIfNull(a);
        ArgumentNullException.ThrowIfNull(b);
        var o = options ?? new DocxCompareOptions();
        uint flags = extra
            | (o.Algorithm == DocxDiffAlgorithm.Myers ? NativeMethods.CompareMyers : 0)
            | (o.IntraWord ? 0 : NativeMethods.CompareNoIntra)
            | (o.TrustedInput ? NativeMethods.CompareTrusted : 0);
        fixed (byte* pa = a)
        fixed (byte* pb = b)
        {
            int status = NativeMethods.DocxCompare(pa, (nuint)a.Length, pb, (nuint)b.Length, flags, out var result);
            using (result)
            {
                if (status != NativeMethods.Ok) throw NativeMethods.ErrorOf(status, "compare", default);
                return result.ToArray();
            }
        }
    }
}
