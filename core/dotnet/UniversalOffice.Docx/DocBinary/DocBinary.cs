using System.IO.Compression;
using UniversalOffice.Native;

namespace UniversalOffice.DocBinary;

/// <summary>A Word 97-2003 file the converter cannot read: not a Compound File, no <c>WordDocument</c> stream, encrypted,
/// older than Word 97 or damaged (the 0.9 type: elsewhere the facade throws <see cref="InvalidDataException"/> for damaged input,
/// which is sealed; <see cref="Exception.InnerException"/> is that exception).</summary>
public sealed class DocFormatException : Exception
{
    public DocFormatException(string message) : base(message) { }

    public DocFormatException(string message, Exception inner) : base(message, inner) { }
}

/// <summary>Options of <see cref="DocBinary.ConvertDocToDocx"/>.</summary>
public sealed class ConvertOptions
{
    /// <summary>Writes a minimal <c>docProps/app.xml</c> (default true).</summary>
    public bool DocProps { get; set; } = true;
}

/// <summary>Word 97-2003 (binary .doc, [MS-DOC]) → .docx (WordprocessingML) in memory, by the Rust core (uo-docx <c>doc</c>,
/// the port of docx-core's <c>convertDocToDocx</c>: the same parts, with the same XML text, as the JS converter).</summary>
public static class DocBinary
{
    /// <summary>A Compound File with a <c>WordDocument</c> stream (a Word 97-2003 document)? Never throws on the bytes.</summary>
    public static unsafe bool IsWordBinary(byte[] bytes)
    {
        ArgumentNullException.ThrowIfNull(bytes);
        uint result = 0;
        int status;
        fixed (byte* data = bytes) status = DocxTextNative.IsWordBinary(data, (nuint)bytes.Length, &result);
        if (status != NativeMethods.Ok) throw NativeMethods.ErrorOf(status, "IsWordBinary", default);
        return result != 0;
    }

    /// <summary>Converts a .doc (the bytes of the file) into a .docx (zip bytes).</summary>
    /// <exception cref="DocFormatException">not a Word 97-2003 file, encrypted, older than Word 97 or damaged.</exception>
    /// <exception cref="UniversalOffice.Core.OfficeLimitExceededException">the conversion went past a limit of the converter.</exception>
    public static unsafe byte[] ConvertDocToDocx(byte[] bytes, ConvertOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(bytes);
        var job = new DocxTextNative.DocJob
        {
            Size = (uint)sizeof(DocxTextNative.DocJob),
            Flags = options?.DocProps == false ? DocxTextNative.DocNoDocProps : 0,
        };
        int status;
        BufferHandle buf;
        fixed (byte* data = bytes) status = DocxTextNative.DocToDocx(data, (nuint)bytes.Length, &job, out buf);
        using (buf)
        {
            if (status == NativeMethods.InvalidData)
            {
                var e = NativeMethods.ErrorOf(status, "ConvertDocToDocx", default);
                throw new DocFormatException(e.Message, e);
            }
            if (status != NativeMethods.Ok) throw NativeMethods.ErrorOf(status, "ConvertDocToDocx", default);
            return buf.ToArray();
        }
    }

    /// <summary>As <see cref="ConvertDocToDocx"/>, but the parts of the package (path → bytes, in the order of the zip), for
    /// part-by-part comparison.</summary>
    /// <exception cref="DocFormatException">as <see cref="ConvertDocToDocx"/>.</exception>
    public static IReadOnlyList<KeyValuePair<string, byte[]>> ConvertDocToParts(byte[] bytes, ConvertOptions? options = null)
    {
        var docx = ConvertDocToDocx(bytes, options);
        using var zip = new ZipArchive(new MemoryStream(docx, writable: false), ZipArchiveMode.Read);
        var parts = new List<KeyValuePair<string, byte[]>>(zip.Entries.Count);
        foreach (var entry in zip.Entries)
        {
            using var s = entry.Open();
            using var m = new MemoryStream();
            s.CopyTo(m);
            parts.Add(new(entry.FullName, m.ToArray()));
        }
        return parts;
    }
}
