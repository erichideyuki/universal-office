using System.Diagnostics.CodeAnalysis;
using System.Xml;
using UniversalOffice.Core;
using UniversalOffice.Native;

namespace UniversalOffice.Docx.Editing;

/// <summary>A relationship of a part.</summary>
public sealed record DocxRelationship(string Id, string Type, string Target, bool External);

/// <summary>
/// A .docx package opened for editing: the Rust core holds the document (parsed on demand), this
/// object holds its native handle. Every call takes a per-document lock, so a document may be
/// shared by threads (one call at a time); a call after <see cref="Dispose"/> throws
/// <see cref="ObjectDisposedException"/>. A host that never disposes still frees the native memory
/// through the finalizer of the handle.
/// </summary>
public sealed unsafe class DocxDocument : IDisposable
{
    private static long s_order;

    internal readonly object Gate = new();

    /// <summary>The order two documents are locked in (ImportBody), so two threads cannot deadlock.</summary>
    internal readonly long Order = Interlocked.Increment(ref s_order);

    private readonly DocxHandle _handle;
    private bool _disposed;
    private long _pressure;

    private DocxDocument(DocxHandle handle, DocxLimits limits)
    {
        _handle = handle;
        _limits = limits;
        EditingErrors.Check(NativeMethods.DocxMainPartPath(_handle, out var path));
        MainPartPath = path.Text();
        EditingErrors.Check(NativeMethods.DocxReplacedTextParts(_handle, out var replaced));
        string names = replaced.Text();
        ReplacedTextParts = names.Length == 0 ? [] : names.Split('\n');
        // native memory is invisible to the GC: tell it what this document holds
        long bytes = (long)Math.Min(NativeMethods.DocxNativeBytes(_handle), long.MaxValue / 2);
        if (bytes > 0)
        {
            _pressure = bytes;
            GC.AddMemoryPressure(bytes);
        }
    }

    ~DocxDocument() => RemovePressure();

    private void RemovePressure()
    {
        long p = Interlocked.Exchange(ref _pressure, 0);
        if (p > 0) GC.RemoveMemoryPressure(p);
    }

    /// <summary>Path of the main document part (usually <c>word/document.xml</c>).</summary>
    public string MainPartPath { get; }

    private DocxLimits _limits;

    /// <summary>
    /// The resource caps in force: those the document was opened with, until set. Setting them applies from then on —
    /// to the edit cap of the replace calls (<see cref="DocxLimits.MaxXmlElements"/>), the field caps, parts read
    /// later, <see cref="Clone"/> (which reopens the saved bytes with them) and imported content; what was already
    /// read is not checked again. How invalid UTF-8 is read (<see cref="DocxOpenOptions.ReplaceInvalidUtf8"/>) stays
    /// the choice made at open.
    /// </summary>
    public DocxLimits Limits
    {
        get => _limits;
        set
        {
            ArgumentNullException.ThrowIfNull(value);
            ArgumentNullException.ThrowIfNull(value.Package);
            With(h =>
            {
                var l = ToNative(value, 0);
                EditingErrors.Check(NativeMethods.DocxSetLimits(h, &l));
                _limits = value;
            });
        }
    }

    /// <summary>
    /// The XML parts whose invalid UTF-8 was replaced by U+FFFD when the document was opened: empty unless it was opened
    /// with <see cref="DocxOpenOptions.ReplaceInvalidUtf8"/> and had such parts (Word refuses such a file; tell the user the
    /// text was recovered, as Word's "Word found unreadable content" prompt does).
    /// </summary>
    public IReadOnlyList<string> ReplacedTextParts { get; }

    /// <summary>Opens a .docx with the default caps (invalid UTF-8 refused, see <see cref="DocxOpenOptions.ReplaceInvalidUtf8"/>).</summary>
    /// <exception cref="InvalidDataException">not a .docx, or a damaged one (an XML part that is not valid UTF-8 included)</exception>
    public static DocxDocument Open(byte[] docx) => Open(docx, DocxOpenOptions.Default);

    /// <summary>Opens a .docx; exceeding a cap throws <see cref="OfficeLimitExceededException"/>; invalid UTF-8 is refused.</summary>
    /// <exception cref="InvalidDataException">not a .docx, or a damaged one (an XML part that is not valid UTF-8 included)</exception>
    public static DocxDocument Open(byte[] docx, DocxLimits limits)
    {
        ArgumentNullException.ThrowIfNull(limits);
        return Open(docx, new DocxOpenOptions { Limits = limits });
    }

    /// <summary>Opens a .docx with the given caps and the choice for invalid UTF-8.</summary>
    /// <exception cref="InvalidDataException">not a .docx, or a damaged one (with <see cref="DocxOpenOptions.ReplaceInvalidUtf8"/>
    /// off, an XML part that is not valid UTF-8 included)</exception>
    /// <exception cref="XmlException">malformed XML in the main part</exception>
    /// <exception cref="OfficeLimitExceededException">a cap of <see cref="DocxOpenOptions.Limits"/></exception>
    public static DocxDocument Open(byte[] docx, DocxOpenOptions options)
    {
        ArgumentNullException.ThrowIfNull(docx);
        ArgumentNullException.ThrowIfNull(options);
        ArgumentNullException.ThrowIfNull(options.Limits);
        var limits = options.Limits;
        var l = ToNative(limits, options.ReplaceInvalidUtf8 ? NativeMethods.DocxReplaceInvalidUtf8 : 0);
        DocxHandle handle;
        fixed (byte* p = docx)
        {
            EditingErrors.Check(NativeMethods.DocxOpen(p, (nuint)docx.Length, &l, out handle));
        }
        return new DocxDocument(handle, limits);
    }

    /// <summary>
    /// Opens a .docx with the defaults, or answers <c>false</c> when the bytes are not a readable .docx (not a package, no
    /// WordprocessingML main part, malformed XML, an XML part that is not valid UTF-8) instead of throwing.
    /// </summary>
    /// <remarks>Still throws <see cref="ArgumentNullException"/> and <see cref="OfficeLimitExceededException"/>: a cap is the
    /// host's policy, not a damaged file.</remarks>
    public static bool TryOpen(byte[] docx, [NotNullWhen(true)] out DocxDocument? document) => TryOpen(docx, null, out document);

    /// <summary><see cref="TryOpen(byte[], out DocxDocument?)"/> with options (null = <see cref="DocxOpenOptions.Default"/>).</summary>
    public static bool TryOpen(byte[] docx, DocxOpenOptions? options, [NotNullWhen(true)] out DocxDocument? document)
    {
        ArgumentNullException.ThrowIfNull(docx);
        try
        {
            document = Open(docx, options ?? DocxOpenOptions.Default);
            return true;
        }
        catch (Exception e) when (e is InvalidDataException or XmlException)
        {
            document = null;
            return false;
        }
    }

    // a negative cap becomes 0 (decision D3A-11); null is no cap
    private static ulong Cap(long? v) => v is null ? ulong.MaxValue : v.Value < 0 ? 0 : (ulong)v.Value;

    private static NativeMethods.UoDocxLimits ToNative(DocxLimits limits, uint flags)
    {
        ArgumentNullException.ThrowIfNull(limits.Package);
        return new NativeMethods.UoDocxLimits
        {
            Size = (uint)sizeof(NativeMethods.UoDocxLimits),
            Flags = flags,
            MaxPartBytes = Cap(limits.Package.MaxPartBytes),
            MaxTotalBytes = Cap(limits.Package.MaxTotalBytes),
            MaxXmlDepth = NonNegative(limits.MaxXmlDepth),
            MaxFieldsPerStory = NonNegative(limits.MaxFieldsPerStory),
            MaxFieldNesting = NonNegative(limits.MaxFieldNesting),
            MaxXmlElements = NonNegative(limits.MaxXmlElements),
        };
    }

    private static uint NonNegative(int v) => v < 0 ? 0 : (uint)v;

    internal void ThrowIfDisposed() => ObjectDisposedException.ThrowIf(_disposed, this);

    /// <summary>Runs <paramref name="body"/> with the lock held and the handle checked.</summary>
    internal T With<T>(Func<DocxHandle, T> body)
    {
        lock (Gate)
        {
            ThrowIfDisposed();
            return body(_handle);
        }
    }

    internal void With(Action<DocxHandle> body) => With<object?>(h => { body(h); return null; });

    /// <summary>Releases the native document. Safe to call twice.</summary>
    public void Dispose()
    {
        lock (Gate)
        {
            if (_disposed) return;
            _disposed = true;
            _handle.Dispose();
        }
        RemovePressure();
        GC.SuppressFinalize(this);
    }

    /// <summary>The package as .docx bytes (parts that were not touched are written as they came).</summary>
    public byte[] Save() => With(h =>
    {
        EditingErrors.Check(NativeMethods.DocxSave(h, out var b));
        return b.BytesOrNull() ?? [];
    });

    /// <summary>An independent copy (<c>Open(Save(), Limits)</c>).</summary>
    public DocxDocument Clone()
    {
        var h = With(h =>
        {
            EditingErrors.Check(NativeMethods.DocxClone(h, out var c));
            return c;
        });
        return new DocxDocument(h, Limits);
    }

    /// <summary>Names of the parts (without the leading slash).</summary>
    public IReadOnlyList<string> PartNames => With(h =>
    {
        EditingErrors.Check(NativeMethods.DocxPartNames(h, out var b));
        return (IReadOnlyList<string>)b.StringList();
    });

    public bool HasPart(string path)
    {
        ArgumentNullException.ThrowIfNull(path);
        using var a = Arg.Of(path);
        return With(h =>
        {
            EditingErrors.Check(NativeMethods.DocxHasPart(h, a.Ptr, a.Len, out int has));
            return has != 0;
        });
    }

    /// <summary>The bytes of a part, or null when there is none.</summary>
    public byte[]? GetPartBytes(string path)
    {
        ArgumentNullException.ThrowIfNull(path);
        using var a = Arg.Of(path);
        return With(h =>
        {
            EditingErrors.Check(NativeMethods.DocxGetPartBytes(h, a.Ptr, a.Len, out var b));
            return b.BytesOrNull();
        });
    }

    public IReadOnlyList<DocxRelationship> GetRelationships(string partPath)
    {
        ArgumentNullException.ThrowIfNull(partPath);
        using var a = Arg.Of(partPath);
        return With(h =>
        {
            EditingErrors.Check(NativeMethods.DocxGetRelationships(h, a.Ptr, a.Len, out var b));
            var r = b.Reader();
            int n = r.Count();
            var list = new List<DocxRelationship>(Math.Min(n, 1024));
            for (int i = 0; i < n; i++) list.Add(ReadRelationship(r));
            return (IReadOnlyList<DocxRelationship>)list;
        });
    }

    public DocxRelationship? GetRelationship(string partPath, string id)
    {
        ArgumentNullException.ThrowIfNull(partPath);
        ArgumentNullException.ThrowIfNull(id);
        using var a = Arg.Of(partPath);
        using var i = Arg.Of(id);
        return With(h =>
        {
            EditingErrors.Check(NativeMethods.DocxGetRelationship(h, a.Ptr, a.Len, i.Ptr, i.Len, out var b));
            var bytes = b.BytesOrNull();
            return bytes is null ? null : ReadRelationship(new WireReader(bytes));
        });
    }

    private static DocxRelationship ReadRelationship(WireReader r) => new(r.Str(), r.Str(), r.Str(), r.U8() != 0);

    /// <summary>The content type of a part (its override or the default of its extension), or null.</summary>
    public string? GetContentType(string partPath)
    {
        ArgumentNullException.ThrowIfNull(partPath);
        using var a = Arg.Of(partPath);
        return With(h =>
        {
            EditingErrors.Check(NativeMethods.DocxGetContentType(h, a.Ptr, a.Len, out var b));
            return b.TextOrNull();
        });
    }

    /// <summary>The document properties (core.xml, app.xml, custom.xml).</summary>
    public DocxProperties Properties => new(this);
}
