using UniversalOffice.Native;

namespace UniversalOffice.Docx.Editing;

/// <summary>
/// A table row taken out of a template to be repeated: <see cref="Take"/> removes the row that holds
/// a marker, <see cref="Append"/> adds copies of it at the end of its table. It belongs to ONE document.
/// </summary>
public sealed unsafe class DocxTableRowTemplate : IDisposable
{
    private readonly DocxDocument _doc;
    private readonly RowTemplateHandle _handle;

    private DocxTableRowTemplate(DocxDocument doc, RowTemplateHandle handle)
    {
        _doc = doc;
        _handle = handle;
    }

    /// <summary>Rows appended so far.</summary>
    public int AppendedRows
    {
        get
        {
            _doc.ThrowIfDisposed();
            lock (_doc.Gate)
            {
                EditingErrors.Check(NativeMethods.RowTemplateAppendedRows(_handle, out int n));
                return n;
            }
        }
    }

    /// <summary>
    /// Takes the row of the first cell paragraph holding <paramref name="marker"/> (case-sensitive,
    /// whole word; body first, then headers and footers) out of its table; null when the marker is not in a cell.
    /// </summary>
    public static DocxTableRowTemplate? Take(DocxDocument doc, string marker)
    {
        ArgumentNullException.ThrowIfNull(doc);
        ArgumentNullException.ThrowIfNull(marker);
        using var m = Arg.Of(marker);
        return doc.With(h =>
        {
            EditingErrors.Check(NativeMethods.RowTemplateTake(h, m.Ptr, m.Len, out var t));
            return t.IsInvalid ? null : new DocxTableRowTemplate(doc, t);
        });
    }

    /// <summary>
    /// Appends a copy of the row at the end of the table, replacing in each paragraph the parameters
    /// <c>#{key}</c> (case-insensitive, whole word, in the order given; null value = empty) and, with
    /// <paramref name="removeRemainingParameters"/>, erasing the <c>#{...}</c> left.
    /// </summary>
    /// <remarks><paramref name="ct"/> stops the work (S7): checked by the native core at every occurrence and every 256 items of the
    /// walks inside one, so a cancel takes effect within milliseconds even on a hostile template. A cancelled call
    /// throws <see cref="OperationCanceledException"/> (with the token) and leaves the document exactly as it was
    /// before the call (no row added; <see cref="AppendedRows"/> unchanged); without a token the call runs as in 0.9.</remarks>
    /// <exception cref="OperationCanceledException"><paramref name="ct"/> was cancelled (no row was added)</exception>
    public void Append(IEnumerable<KeyValuePair<string, string?>> parameters, bool removeRemainingParameters = true, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(parameters);
        using var p = Arg.Pairs(parameters, nameof(parameters));
        using var cancel = new EditingCancel(ct);
        _doc.With(h => cancel.Check(NativeMethods.RowTemplateAppend(_handle, h, p.Ptr, p.Len, removeRemainingParameters ? 1 : 0, cancel.Handle)));
    }

    public void Dispose() => _handle.Dispose();
}
