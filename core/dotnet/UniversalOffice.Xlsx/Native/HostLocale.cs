using System.Globalization;
using System.Text;

namespace UniversalOffice.Native;

/// <summary>The host culture as the versioned blob of <c>uo_xlsx_set_host_locale</c> / the <c>host_locale</c> option (layout in
/// core/crates/uo-ffi/src/sheet_locale.rs), built from a <see cref="CultureInfo"/> the way the browser shell builds its value locale
/// from <c>Intl</c> (<c>deriveValueLocale</c>).</summary>
internal static class HostLocale
{
    internal const uint Version = 1;

    /// <summary>The formula language tag of a UI culture: its name; the invariant culture is English.</summary>
    internal static string LanguageTag(CultureInfo? ui) => Tag(ui ?? CultureInfo.CurrentUICulture);

    private static string Tag(CultureInfo c) => c.Name.Length == 0 ? "en-US" : c.Name;

    /// <summary>The blob of a culture; null is the current culture of the thread.</summary>
    internal static byte[] Build(CultureInfo? culture)
    {
        culture ??= CultureInfo.CurrentCulture;
        var nf = culture.NumberFormat;
        var df = culture.DateTimeFormat;
        using var ms = new MemoryStream(4096);
        void U32(uint v) { Span<byte> b = stackalloc byte[4]; System.Buffers.Binary.BinaryPrimitives.WriteUInt32LittleEndian(b, v); ms.Write(b); }
        void Str(string? s) { var b = Encoding.UTF8.GetBytes(s ?? ""); U32((uint)b.Length); ms.Write(b); }
        U32(Version);
        Str(Tag(culture));
        Str(nf.NumberDecimalSeparator);
        Str(nf.NumberGroupSeparator);
        Str(df.DateSeparator);
        Str(df.TimeSeparator);
        Str(df.AMDesignator);
        Str(df.PMDesignator);
        Str(df.ShortDatePattern);
        Str(df.ShortTimePattern);
        Str(nf.CurrencySymbol);
        Str(culture.TextInfo.ListSeparator);
        ms.WriteByte(DateOrder(df.ShortDatePattern));
        ms.WriteByte((byte)nf.CurrencyPositivePattern);
        ms.WriteByte((byte)nf.CurrencyNegativePattern);
        ms.WriteByte((byte)nf.NumberNegativePattern);
        for (int i = 0; i < 12; i++) Str(df.MonthNames[i]);
        for (int i = 0; i < 12; i++) Str(df.AbbreviatedMonthNames[i]);
        for (int i = 0; i < 7; i++) Str(df.DayNames[i]);
        for (int i = 0; i < 7; i++) Str(df.AbbreviatedDayNames[i]);
        return ms.ToArray();
    }

    /// <summary>0 MDY, 1 DMY, 2 YMD from the order of the day, month and year in the short date pattern (the browser's rule: month
    /// first and year first stand, anything else is day first).</summary>
    internal static byte DateOrder(string pattern)
    {
        var order = new List<char>(3);
        bool quoted = false;
        for (int i = 0; i < pattern.Length; i++)
        {
            char c = pattern[i];
            if (c == '\'') quoted = !quoted;
            else if (c == '\\') i++;
            else if (!quoted && (c == 'd' || c == 'M' || c == 'y') && !order.Contains(c)) order.Add(c);
        }
        return new string(order.ToArray()) switch { "Mdy" => 0, "yMd" => 2, _ => 1 };
    }
}
