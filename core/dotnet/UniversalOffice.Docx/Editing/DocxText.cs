using System.Text.RegularExpressions;
using UniversalOffice.Native;

namespace UniversalOffice.Docx.Editing;

/// <summary>Where to look for text.</summary>
public enum DocxTextScope
{
    /// <summary>Body, headers, footers and notes.</summary>
    Document,

    /// <summary>The body only (main part, tables and text boxes included).</summary>
    Body,
}

/// <summary>
/// Searching, replacing and extracting text. The search is per paragraph (as in Word): the text may
/// be split across runs; a replacement inherits the formatting of the first character found.
/// </summary>
public static unsafe class DocxText
{
    /// <summary>The template parameter form <c>#{Name}</c>.</summary>
    public static string Parameter(string name) => "#{" + name + "}";

    /// <summary>Any <c>#{Name}</c> parameter (the name is letters and digits).</summary>
    public static readonly Regex AnyParameter = new(@"#\{[A-Za-z0-9]+\}", RegexOptions.CultureInvariant);

    private static uint Flags(bool caseSensitive, bool wholeWord) => (caseSensitive ? 1u : 0u) | (wholeWord ? 2u : 0u);

    /// <summary>Replaces every occurrence of <paramref name="find"/> (null replacement = empty). Returns how many.</summary>
    /// <remarks><paramref name="ct"/> stops the work (S7): checked by the native core at every occurrence and every 256 items of the
    /// walks inside one, so a cancel takes effect within milliseconds even on a hostile template. A cancelled call
    /// throws <see cref="OperationCanceledException"/> (with the token) and leaves the document exactly as it was
    /// before the call; without a token the call runs as in 0.9.</remarks>
    /// <exception cref="OperationCanceledException"><paramref name="ct"/> was cancelled (nothing was replaced)</exception>
    public static int Replace(DocxDocument doc, string find, string? replacement, bool caseSensitive = false, bool wholeWord = true,
        DocxTextScope scope = DocxTextScope.Document, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(doc);
        ArgumentNullException.ThrowIfNull(find);
        using var f = Arg.Of(find);
        using var r = Arg.Of(replacement);
        using var cancel = new EditingCancel(ct);
        return doc.With(h =>
        {
            cancel.Check(NativeMethods.TextReplace(h, f.Ptr, f.Len, r.Ptr, r.Len, Flags(caseSensitive, wholeWord), (uint)scope, cancel.Handle, out int n));
            return n;
        });
    }

    /// <summary>Replaces the parameter <c>#{name}</c> (case-insensitive, whole word).</summary>
    /// <remarks><paramref name="ct"/> stops the work (S7): checked by the native core at every occurrence and every 256 items of the
    /// walks inside one, so a cancel takes effect within milliseconds even on a hostile template. A cancelled call
    /// throws <see cref="OperationCanceledException"/> (with the token) and leaves the document exactly as it was
    /// before the call; without a token the call runs as in 0.9.</remarks>
    /// <exception cref="OperationCanceledException"><paramref name="ct"/> was cancelled (nothing was replaced)</exception>
    public static int ReplaceParameter(DocxDocument doc, string name, string? value, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(doc);
        ArgumentNullException.ThrowIfNull(name);
        using var n = Arg.Of(name);
        using var v = Arg.Of(value);
        using var cancel = new EditingCancel(ct);
        return doc.With(h =>
        {
            cancel.Check(NativeMethods.TextReplaceParameter(h, n.Ptr, n.Len, v.Ptr, v.Len, cancel.Handle, out int c));
            return c;
        });
    }

    /// <summary>Replaces several parameters, in order.</summary>
    /// <remarks><paramref name="ct"/> stops the work (S7): checked by the native core at every occurrence and every 256 items of the
    /// walks inside one, so a cancel takes effect within milliseconds even on a hostile template. A cancelled call
    /// throws <see cref="OperationCanceledException"/> (with the token) and leaves the document exactly as it was
    /// before the call (the parameters already replaced by this call are undone too); without a token the call runs as in 0.9.</remarks>
    /// <exception cref="OperationCanceledException"><paramref name="ct"/> was cancelled (nothing was replaced)</exception>
    public static int ReplaceParameters(DocxDocument doc, IEnumerable<KeyValuePair<string, string?>> parameters, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(doc);
        ArgumentNullException.ThrowIfNull(parameters);
        using var p = Arg.Pairs(parameters, nameof(parameters));
        using var cancel = new EditingCancel(ct);
        return doc.With(h =>
        {
            cancel.Check(NativeMethods.TextReplaceParameters(h, p.Ptr, p.Len, cancel.Handle, out int c));
            return c;
        });
    }

    /// <summary>Does the text occur? (case-sensitive and whole word by default).</summary>
    public static bool Contains(DocxDocument doc, string find, bool caseSensitive = true, bool wholeWord = true, DocxTextScope scope = DocxTextScope.Document)
    {
        ArgumentNullException.ThrowIfNull(doc);
        ArgumentNullException.ThrowIfNull(find);
        using var f = Arg.Of(find);
        return doc.With(h =>
        {
            EditingErrors.Check(NativeMethods.TextContains(h, f.Ptr, f.Len, Flags(caseSensitive, wholeWord), (uint)scope, out int has));
            return has != 0;
        });
    }

    /// <summary>
    /// Removes the paragraphs containing any of the texts (the only block of a cell or text box is
    /// emptied instead). Returns how many.
    /// </summary>
    public static int RemoveParagraphsContaining(DocxDocument doc, IEnumerable<string> texts, bool caseSensitive = true, bool wholeWord = true, DocxTextScope scope = DocxTextScope.Document)
    {
        ArgumentNullException.ThrowIfNull(doc);
        ArgumentNullException.ThrowIfNull(texts);
        using var t = Arg.List(texts, nameof(texts));
        return doc.With(h =>
        {
            EditingErrors.Check(NativeMethods.TextRemoveParagraphsContaining(h, t.Ptr, t.Len, Flags(caseSensitive, wholeWord), (uint)scope, out int n));
            return n;
        });
    }

    /// <summary>The plain text of the document (paragraphs separated by line breaks).</summary>
    public static string GetPlainText(DocxDocument doc, bool includeHeadersAndFooters = false)
    {
        ArgumentNullException.ThrowIfNull(doc);
        return doc.With(h =>
        {
            EditingErrors.Check(NativeMethods.TextPlain(h, includeHeadersAndFooters ? 1 : 0, out var b));
            return b.Text();
        });
    }
}
