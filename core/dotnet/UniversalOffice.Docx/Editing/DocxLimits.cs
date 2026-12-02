using UniversalOffice.Core;

namespace UniversalOffice.Docx.Editing;

/// <summary>
/// Resource caps of a <see cref="DocxDocument"/> opened from untrusted input. Exceeding one throws
/// <see cref="OfficeLimitExceededException"/> — never a hang, a stack overflow or a reservation
/// sized by what the file declares. A negative cap counts as 0.
/// </summary>
public sealed record DocxLimits
{
    /// <summary>Decompression caps of the package (default <see cref="OpcPackageLimits.Default"/>).</summary>
    public OpcPackageLimits Package { get; init; } = OpcPackageLimits.Default;

    /// <summary>
    /// Maximum XML depth of each part, counted as the <see cref="System.Xml.XmlReader.Depth"/> of any
    /// node (root = 0). Default 256. Checked while the part is loaded, before the tree is built.
    /// </summary>
    public int MaxXmlDepth { get; init; } = 256;

    /// <summary>Complex fields (w:fldChar begin) per story. Default 100,000.</summary>
    public int MaxFieldsPerStory { get; init; } = 100_000;

    /// <summary>Complex fields open at once in a story (nesting, including those that never close). Default 64.</summary>
    public int MaxFieldNesting { get; init; } = 64;

    /// <summary>
    /// Elements of one XML part. Default 20,000,000. Checked when a part is read and by the edit cap (see below).
    /// </summary>
    /// <remarks>
    /// <para>The edit cap (gate S7): <c>DocxText.Replace</c>, <c>ReplaceParameter</c>, <c>ReplaceParameters</c>,
    /// <c>DocxShapes.ReplaceTextWithImage</c>, <c>DocxCustomInlines.ReplaceText</c> and <c>DocxTableRowTemplate.Append</c> count, before
    /// changing anything, what the call would add to each part — elements, and an estimate of the XML bytes — and throw
    /// <see cref="OfficeLimitExceededException"/> (<c>Limit</c> = <see cref="OfficeLimit.XmlElements"/>,
    /// <see cref="OfficeLimit.PartBytes"/> or <see cref="OfficeLimit.TotalBytes"/>, <c>Stage</c> = <c>"edit"</c>) when that
    /// exceeds this cap, <see cref="OpcPackageLimits.MaxPartBytes"/> or <see cref="OpcPackageLimits.MaxTotalBytes"/>:
    /// one call never adds to a part more than a whole part may hold when it is opened. The document is left as it was.
    /// Change the caps at open (<see cref="DocxOpenOptions.Limits"/>) or on the open document
    /// (<see cref="DocxDocument.Limits"/>).</para>
    /// </remarks>
    public int MaxXmlElements { get; init; } = 20_000_000;

    /// <summary>The default caps.</summary>
    public static DocxLimits Default { get; } = new();
}
