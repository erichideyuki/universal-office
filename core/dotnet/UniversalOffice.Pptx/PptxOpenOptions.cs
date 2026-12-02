namespace UniversalOffice.Pptx;

/// <summary>How <see cref="PptxDeck.Open(byte[], PptxOpenOptions)"/> and
/// <see cref="PptxDeck.TryOpen(byte[], PptxOpenOptions?, out PptxDeck?)"/> open a presentation.</summary>
public sealed class PptxOpenOptions
{
    /// <summary>The bytes come from a trusted source (the default container limits; untrusted input, the default, is capped at
    /// 256 MiB per inflated part and 512 MiB in all).</summary>
    public bool Trusted { get; set; }

    /// <summary>What to do with an XML part that is not valid UTF-8 (a damaged or hand-made file). <c>false</c>, the default,
    /// refuses the deck with <see cref="InvalidDataException"/>, as Word, System.Xml and the Open XML SDK refuse such a file;
    /// <c>true</c> opens it with each invalid byte sequence replaced by U+FFFD (the replacement character), as the web
    /// components do, and <see cref="PptxDeck.ReplacedTextParts"/> names the parts that were repaired.</summary>
    public bool ReplaceInvalidUtf8 { get; set; }
}
