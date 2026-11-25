using System.Buffers;
using System.Globalization;
using System.Text;
using UniversalOffice.Native;

namespace UniversalOffice.Xlsx;

/// <summary>Options common to every export format.</summary>
public class XlsxExportOptions
{
    /// <summary>The 0-based index of the sheet to export (into the workbook's sheet list). Wins over <see cref="SheetName"/>.
    /// By default CSV and TSV export the active sheet and the other formats every visible sheet.</summary>
    public int? SheetIndex { get; set; }

    /// <summary>The name of the sheet to export, compared exactly.</summary>
    public string? SheetName { get; set; }

    /// <summary>The culture numbers and dates are displayed with. Null (the default) is the pt-BR display of the core, the
    /// data-fidelity target, NOT <see cref="CultureInfo.CurrentCulture"/>: an export must not change with the machine it runs on.</summary>
    public CultureInfo? Culture { get; set; }

    /// <summary>The workbook comes from a trusted source. Untrusted (the default): the container and reader limits of an
    /// upload apply, and a sheet whose dense grid (used rows × used columns, merges included) passes 2^24 cells is refused
    /// (trusted: 2^28).</summary>
    public bool Trusted { get; set; }
}

/// <summary>Options of <see cref="XlsxExport.ToCsv"/>.</summary>
public class XlsxCsvOptions : XlsxExportOptions
{
    /// <summary>The field delimiter, at most 16 bytes of UTF-8. Null is <c>;</c> (Excel pt-BR, where the decimal is a comma).</summary>
    public string? Delimiter { get; set; }
}

/// <summary>Options of <see cref="XlsxExport.ToHtml"/>.</summary>
public class XlsxHtmlOptions : XlsxExportOptions
{
    /// <summary>A whole HTML5 document instead of the tables alone.</summary>
    public bool FullDocument { get; set; }
}

/// <summary>A TrueType font for <see cref="XlsxExport.ToPdf"/>.</summary>
public class XlsxPdfFont
{
    /// <summary>The font file (a TrueType program).</summary>
    public byte[] Data { get; set; } = Array.Empty<byte>();

    public bool Bold { get; set; }

    public bool Italic { get; set; }

    /// <summary>The base name in the PDF; null is <c>Font&lt;i&gt;</c>.</summary>
    public string? Name { get; set; }
}

/// <summary>Options of <see cref="XlsxExport.ToPdf"/>.</summary>
public class XlsxPdfOptions : XlsxExportOptions
{
    /// <summary>REQUIRED, at most 64: regular, and ideally bold, italic and bold italic (the writer has no built-in fonts).
    /// The open Carlito and Liberation faces of the <c>font-files</c> package are metric-compatible with Calibri and Arial.</summary>
    public IList<XlsxPdfFont> Fonts { get; set; } = new List<XlsxPdfFont>();

    /// <summary>The page margin in points, finite and not negative; null is 36 (half an inch).</summary>
    public double? MarginPt { get; set; }
}

/// <summary>Exports a workbook (.xlsx, or an Excel 97-2003 .xls detected by its signature) as CSV, TSV, OpenDocument
/// Spreadsheet, SpreadsheetML 2003, HTML, Markdown or PDF, in the Rust core. Values are what the user sees: the cached result
/// of a formula, numbers and dates through the cell's format code. Every method opens the workbook, exports and releases it.</summary>
/// <exception cref="InvalidDataException">(every method) not a workbook, or a damaged one</exception>
/// <exception cref="ArgumentOutOfRangeException">(every method) the sheet is not in the workbook</exception>
/// <exception cref="UniversalOffice.Core.OfficeLimitExceededException">(every method) a limit for untrusted workbooks</exception>
/// <exception cref="OperationCanceledException">(every method) the token was cancelled</exception>
public static class XlsxExport
{
    private static readonly CancelHandle NoCancel = new();

    /// <summary>One sheet (by default the active one) as CSV: the displayed values, <c>;</c> between fields unless
    /// <see cref="XlsxCsvOptions.Delimiter"/>, CRLF after every line, quotes doubled in quoted fields. No byte order mark.</summary>
    public static string ToCsv(byte[] xlsx, XlsxCsvOptions? options = null, CancellationToken ct = default) =>
        Text(Run(xlsx, SheetNative.ExportCsv, options, delimiter: options?.Delimiter, ct: ct));

    /// <summary>One sheet (by default the active one) as tab-separated values (the quoting of <see cref="ToCsv"/>).</summary>
    public static string ToTsv(byte[] xlsx, XlsxExportOptions? options = null, CancellationToken ct = default) =>
        Text(Run(xlsx, SheetNative.ExportTsv, options, ct: ct));

    /// <summary>Every visible sheet (or the chosen one) as an OpenDocument spreadsheet: typed values with the displayed text,
    /// font style and solid fills, column widths, row heights, merges.</summary>
    public static byte[] ToOds(byte[] xlsx, XlsxExportOptions? options = null, CancellationToken ct = default) =>
        Run(xlsx, SheetNative.ExportOds, options, ct: ct);

    /// <summary>Every visible sheet (or the chosen one) as SpreadsheetML 2003: typed values, format codes, basic styles,
    /// widths and heights, merges; no formulas.</summary>
    public static string ToXml2003(byte[] xlsx, XlsxExportOptions? options = null, CancellationToken ct = default) =>
        Text(Run(xlsx, SheetNative.ExportXml2003, options, ct: ct));

    /// <summary>One <c>&lt;table&gt;</c> per sheet (every visible sheet by default) with inline styles, merges as
    /// <c>colspan</c>/<c>rowspan</c>.</summary>
    public static string ToHtml(byte[] xlsx, XlsxHtmlOptions? options = null, CancellationToken ct = default) =>
        Text(Run(xlsx, SheetNative.ExportHtml, options, fullDocument: options?.FullDocument ?? false, ct: ct));

    /// <summary>A GitHub table per sheet under a <c>## name</c> heading; the first used row is the header.</summary>
    public static string ToMarkdown(byte[] xlsx, XlsxExportOptions? options = null, CancellationToken ct = default) =>
        Text(Run(xlsx, SheetNative.ExportMarkdown, options, ct: ct));

    /// <summary>The grid of every visible sheet (or the chosen one) on A4 pages: fills, borders, the first line of each text.
    /// Not Excel's print layout (print areas, page breaks, headers).</summary>
    /// <exception cref="ArgumentException"><see cref="XlsxPdfOptions.Fonts"/> is empty or a font is not a usable TrueType program</exception>
    public static byte[] ToPdf(byte[] xlsx, XlsxPdfOptions options, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(options);
        if (options.Fonts is null || options.Fonts.Count == 0) throw new ArgumentException("The PDF export needs at least one TrueType font.", nameof(options));
        return Run(xlsx, SheetNative.ExportPdf, options, fonts: options.Fonts, margin: options.MarginPt, ct: ct);
    }

    private static string Text(byte[] utf8) => new UTF8Encoding(false).GetString(utf8);

    private static unsafe byte[] Run(byte[] xlsx, uint format, XlsxExportOptions? o, string? delimiter = null, bool fullDocument = false,
        IList<XlsxPdfFont>? fonts = null, double? margin = null, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(xlsx);
        ct.ThrowIfCancellationRequested();
        byte[] nameBytes = o?.SheetName is null ? Array.Empty<byte>() : SheetNative.Utf8(o.SheetName);
        // an empty name is not "no name": the pointer must stay non-null (`fixed` of an empty array is null)
        byte[] name = nameBytes.Length == 0 && o?.SheetName is not null ? new byte[1] : nameBytes;
        byte[] delim = delimiter is null ? Array.Empty<byte>() : SheetNative.Utf8(delimiter);
        byte[] locale = o?.Culture is null ? Array.Empty<byte>() : HostLocale.Build(o.Culture);
        var pins = new List<MemoryHandle>();
        var native = new SheetNative.PdfFont[fonts?.Count ?? 0];
        try
        {
            for (int i = 0; i < native.Length; i++)
            {
                var f = fonts![i] ?? throw new ArgumentException("A font is null.", nameof(fonts));
                byte[] data = f.Data ?? Array.Empty<byte>();
                byte[] fname = f.Name is null ? Array.Empty<byte>() : SheetNative.Utf8(f.Name);
                var dp = new ReadOnlyMemory<byte>(data).Pin();
                var np = new ReadOnlyMemory<byte>(fname).Pin();
                pins.Add(dp);
                pins.Add(np);
                native[i] = new SheetNative.PdfFont
                {
                    Data = (byte*)dp.Pointer,
                    Len = (nuint)data.Length,
                    Flags = (f.Bold ? 1u : 0u) | (f.Italic ? 2u : 0u),
                    Name = f.Name is null ? null : (byte*)np.Pointer,
                    NameLen = (nuint)fname.Length,
                };
            }
            using var cancel = ct.CanBeCanceled ? NativeMethods.CancelNew() : null;
            using var registration = cancel is null ? default : ct.Register(static c => NativeMethods.CancelRaise((CancelHandle)c!), cancel);
            int status;
            BufferHandle buf;
            fixed (byte* data = xlsx)
            fixed (byte* n = name)
            fixed (byte* d = delim)
            fixed (byte* l = locale)
            fixed (SheetNative.PdfFont* fp = native)
            {
                var opt = new SheetNative.ExportOptions
                {
                    Size = (uint)sizeof(SheetNative.ExportOptions),
                    Flags = (o?.Trusted == true ? SheetNative.Trusted : 0u) | (fullDocument ? SheetNative.ExportFullDocument : 0u),
                    SheetIndex = o?.SheetIndex ?? -1,
                    SheetName = o?.SheetName is null ? null : n,
                    SheetNameLen = (nuint)nameBytes.Length,
                    Delimiter = delimiter is null ? null : d,
                    DelimiterLen = (nuint)delim.Length,
                    HostLocale = l,
                    HostLocaleLen = (nuint)locale.Length,
                    MarginPt = margin ?? double.NaN,
                    Fonts = native.Length == 0 ? null : fp,
                    FontCount = (nuint)native.Length,
                };
                status = SheetNative.Export(data, (nuint)xlsx.Length, format, &opt, cancel ?? NoCancel, out buf);
            }
            using (buf)
            {
                if (status != NativeMethods.Ok) throw SheetNative.Fail(status, "Export", ct);
                return buf.ToArray();
            }
        }
        finally
        {
            foreach (var p in pins) p.Dispose();
        }
    }
}
