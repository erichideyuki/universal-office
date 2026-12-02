namespace UniversalOffice.Docx.Editing;

/// <summary>
/// How <see cref="DocxDocument.Open(byte[], DocxOpenOptions)"/> and
/// <see cref="DocxDocument.TryOpen(byte[], DocxOpenOptions?, out DocxDocument?)"/> open a .docx.
/// </summary>
public sealed record DocxOpenOptions
{
    /// <summary>The resource caps (default <see cref="DocxLimits.Default"/>).</summary>
    public DocxLimits Limits { get; init; } = DocxLimits.Default;

    /// <summary>
    /// What to do with an XML part that is not valid UTF-8 (a damaged or hand-made file). <c>false</c>, the default, refuses
    /// the document with <see cref="InvalidDataException"/>, as Word ("the file is corrupt"), System.Xml and the Open XML
    /// SDK do. <c>true</c> opens it with each invalid byte sequence replaced by U+FFFD (the replacement character), as the
    /// web components do; <see cref="DocxDocument.ReplacedTextParts"/> then names the parts that were repaired. The choice
    /// is kept by <see cref="DocxDocument.Clone"/> and applies to the content documents a template imports.
    /// Parts declared <c>windows-1252</c> or <c>ISO-8859-1</c>, and UTF-16 parts with a byte order mark, are decoded as
    /// Word decodes them and are not damaged.
    /// </summary>
    public bool ReplaceInvalidUtf8 { get; init; }

    /// <summary>The defaults: <see cref="DocxLimits.Default"/>, invalid UTF-8 refused.</summary>
    public static DocxOpenOptions Default { get; } = new();
}
