using System.Globalization;
using System.Text;
using UniversalOffice.Native;
using UniversalOffice.Xlsx;
using Xunit;

namespace UniversalOffice.Xlsx.Tests;

/// <summary>The host culture: the same workbook shows the numbers and dates of the culture it is opened under, entries are parsed
/// with it, the defaults are <see cref="CultureInfo.CurrentCulture"/> and <see cref="CultureInfo.CurrentUICulture"/>, a culture the
/// core has no table for works through the same mapping. The expected texts of pt-BR and en-US are the ones the Rust captures and the
/// browser give (uo-calc A5 and the uo-xlsx grid capture).</summary>
public class CultureTests
{
    private static XlsxOpenOptions Open(string culture, string? lang = null) =>
        new() { Language = lang ?? culture, Culture = CultureInfo.GetCultureInfo(culture), Now = DateTime.FromOADate(45672.5), RandomSeed = 1, Trusted = true };

    /// <summary>A workbook written once, in pt-BR: 1234.5 with `#,##0.00`, the date 2025-01-15 with the short-date format (id 14), a
    /// formula and the date as a long one.</summary>
    private static byte[] Book()
    {
        using var w = XlsxWorkbook.Create(Open("pt-BR"));
        Assert.True(w.SetCellText(0, 1, 1, "1234,5").Accepted);
        w.SetNumberFormat(0, XlsxRange.Cell(1, 1), "#,##0.00");
        Assert.True(w.SetCellText(0, 1, 2, "15/01/2025").Accepted);
        Assert.True(w.SetCellText(0, 1, 3, "=A1/8").Accepted);
        return w.Save();
    }

    private static string D(XlsxWorkbook w, int col, int row) => w.GetCell(0, col, row)!.Display;

    [Fact]
    public void The_same_workbook_displays_the_numbers_and_dates_of_the_culture_it_opens_under()
    {
        var bytes = Book();
        var cases = new (string Culture, string Number, string Date, string Formula)[]
        {
            ("pt-BR", "1.234,50", "15/01/2025", "154,3125"),
            ("en-US", "1,234.50", "1/15/2025", "154.3125"),
        };
        foreach (var (culture, number, date, formula) in cases)
        {
            using var w = XlsxWorkbook.Open(bytes, Open(culture));
            Assert.Equal(number, D(w, 1, 1));
            Assert.Equal(date, D(w, 1, 2));
            Assert.Equal(formula, D(w, 1, 3));
            Assert.Equal(1234.5, w.GetCell(0, 1, 1)!.Number);
            Assert.Equal(new DateTime(2025, 1, 15).ToOADate(), w.GetCell(0, 1, 2)!.Number);
        }
    }

    [Theory]
    [InlineData("de-DE")]
    [InlineData("es-ES")]
    [InlineData("fr-FR")]
    [InlineData("ja-JP")]
    [InlineData("de-CH")]
    [InlineData("en-GB")]
    public void A_culture_without_a_table_goes_through_the_same_mapping(string name)
    {
        var c = CultureInfo.GetCultureInfo(name);
        using var w = XlsxWorkbook.Open(Book(), Open(name, "en-US"));
        var nf = c.NumberFormat;
        // `#,##0.00` with the culture's separators (Excel groups by three whatever the culture's grouping sizes are)
        Assert.Equal($"1{nf.NumberGroupSeparator}234{nf.NumberDecimalSeparator}50", D(w, 1, 1));
        // the built-in short date (id 14) is the culture's short date pattern
        var date = new DateTime(2025, 1, 15);
        Assert.Equal(date.ToString(c.DateTimeFormat.ShortDatePattern, c), D(w, 1, 2));
        // an entry in the culture's own writing is a number
        Assert.True(w.SetCellText(0, 2, 1, $"1234{nf.NumberDecimalSeparator}5").Accepted);
        Assert.Equal(1234.5, w.GetCell(0, 2, 1)!.Number);
        Assert.Equal(XlsxCellKind.Number, w.GetCell(0, 2, 1)!.Kind);
    }

    [Fact]
    public void Entries_follow_the_culture()
    {
        using (var pt = XlsxWorkbook.Create(Open("pt-BR")))
        {
            Assert.True(pt.SetCellText(0, 1, 1, "1.234,5").Accepted);
            Assert.Equal(1234.5, pt.GetCell(0, 1, 1)!.Number);
            Assert.True(pt.SetCellText(0, 1, 2, "15/01/2025").Accepted);
            Assert.Equal(new DateTime(2025, 1, 15).ToOADate(), pt.GetCell(0, 1, 2)!.Number);
            Assert.True(pt.SetCellText(0, "A3", "=SOMA(1,5;2)").Accepted);
            Assert.Equal(3.5, pt.GetCell(0, 1, 3)!.Number);
        }
        using (var en = XlsxWorkbook.Create(Open("en-US")))
        {
            Assert.True(en.SetCellText(0, 1, 1, "1,234.5").Accepted);
            Assert.Equal(1234.5, en.GetCell(0, 1, 1)!.Number);
            Assert.True(en.SetCellText(0, 1, 2, "1/15/2025").Accepted);
            Assert.Equal(new DateTime(2025, 1, 15).ToOADate(), en.GetCell(0, 1, 2)!.Number);
            Assert.True(en.SetCellText(0, "A3", "=SUM(1.5,2)").Accepted);
            Assert.Equal(3.5, en.GetCell(0, 1, 3)!.Number);
            // a day over 12 in the month-first order is not a date
            Assert.True(en.SetCellText(0, 1, 4, "15/1/2025").Accepted);
            Assert.Equal(XlsxCellKind.Text, en.GetCell(0, 1, 4)!.Kind);
        }
        using var de = XlsxWorkbook.Create(Open("de-DE"));
        Assert.True(de.SetCellText(0, 1, 1, "1.234,5").Accepted);
        Assert.Equal(1234.5, de.GetCell(0, 1, 1)!.Number);
        Assert.True(de.SetCellText(0, 1, 2, "15/01/2025").Accepted);
        Assert.Equal(new DateTime(2025, 1, 15).ToOADate(), de.GetCell(0, 1, 2)!.Number);
        // the language is independent of the culture: Portuguese function names over US separators
        using var mixed = XlsxWorkbook.Create(Open("en-US", lang: "pt-BR"));
        Assert.True(mixed.SetCellText(0, "A1", "=SOMA(1.5,2)").Accepted);
        Assert.Equal("3.5", D(mixed, 1, 1));
        Assert.Equal("=SOMA(1.5,2)", mixed.GetCell(0, 1, 1, XlsxReadOptions.Formulas)!.Formula);
    }

    /// <summary>Runs <paramref name="body"/> with the culture and UI culture of this thread set, then restores them.</summary>
    private static void With(string culture, string ui, Action body)
    {
        var (c, u) = (CultureInfo.CurrentCulture, CultureInfo.CurrentUICulture);
        try
        {
            CultureInfo.CurrentCulture = CultureInfo.GetCultureInfo(culture);
            CultureInfo.CurrentUICulture = CultureInfo.GetCultureInfo(ui);
            body();
        }
        finally
        {
            CultureInfo.CurrentCulture = c;
            CultureInfo.CurrentUICulture = u;
        }
    }

    private static XlsxOpenOptions Bare() => new() { Now = DateTime.FromOADate(45672.5), RandomSeed = 1, Trusted = true };

    [Fact]
    public void The_defaults_are_the_current_culture_and_the_current_ui_culture()
    {
        var bytes = Book();
        With("en-US", "en-US", () =>
        {
            using var w = XlsxWorkbook.Open(bytes, Bare());
            Assert.Equal("1,234.50", D(w, 1, 1));
            Assert.Equal("1/15/2025", D(w, 1, 2));
            Assert.Equal("=A1/8", w.GetCell(0, 1, 3, XlsxReadOptions.Formulas)!.Formula);
            Assert.True(w.SetCellText(0, "B1", "=SUM(1.5,2)").Accepted);
            Assert.True(w.SetCellText(0, "B2", "=1>0").Accepted);
            Assert.Equal("TRUE", D(w, 2, 2));
        });
        With("pt-BR", "pt-BR", () =>
        {
            using var w = XlsxWorkbook.Open(bytes, Bare());
            Assert.Equal("1.234,50", D(w, 1, 1));
            Assert.Equal("15/01/2025", D(w, 1, 2));
            Assert.True(w.SetCellText(0, "B1", "=SOMA(1,5;2)").Accepted);
            Assert.True(w.SetCellText(0, "B2", "=1>0").Accepted);
            Assert.Equal("VERDADEIRO", D(w, 2, 2));
            using var blank = XlsxWorkbook.Create(Bare());
            Assert.Equal("Planilha1", blank.Sheets[0].Name);
        });
        // the culture and the UI culture are read separately
        With("en-US", "pt-BR", () =>
        {
            using var w = XlsxWorkbook.Open(bytes, Bare());
            Assert.Equal("1,234.50", D(w, 1, 1));
            Assert.True(w.SetCellText(0, "B1", "=SOMA(1.5,2)").Accepted);
            Assert.Equal("3.5", D(w, 2, 1));
        });
        // the options win over the defaults
        With("en-US", "en-US", () =>
        {
            using var w = XlsxWorkbook.Open(bytes, Open("pt-BR"));
            Assert.Equal("1.234,50", D(w, 1, 1));
        });
    }

    [Fact]
    public void The_culture_can_change_after_the_open()
    {
        using var w = XlsxWorkbook.Open(Book(), Open("pt-BR"));
        Assert.Equal("=A1/8", w.GetCell(0, 1, 3, XlsxReadOptions.Formulas)!.Formula);
        w.MarkSaved();
        w.SetCulture(CultureInfo.GetCultureInfo("en-US"), CultureInfo.GetCultureInfo("en-US"));
        Assert.Equal("1,234.50", D(w, 1, 1));
        Assert.Equal("1/15/2025", D(w, 1, 2));
        Assert.False(w.IsDirty);
        Assert.True(w.SetCellText(0, "B1", "=SUM(A1,0.5)").Accepted);
        Assert.Equal("1,235.00", D(w, 2, 1));
        Assert.Equal("=SUM(A1,0.5)", w.GetCell(0, 2, 1, XlsxReadOptions.Formulas)!.Formula);
        w.SetCulture(CultureInfo.GetCultureInfo("de-DE"), CultureInfo.GetCultureInfo("pt-BR"));
        Assert.Equal("1.234,50", D(w, 1, 1));
        Assert.Equal("15.01.2025", D(w, 1, 2));
        Assert.Equal("=SOMA(A1;0,5)", w.GetCell(0, 2, 1, XlsxReadOptions.Formulas)!.Formula);
        // no argument = the current cultures
        With("en-US", "en-US", () =>
        {
            w.SetCulture();
            Assert.Equal("1,234.50", D(w, 1, 1));
        });
        // the values are untouched by all of it
        Assert.Equal(1234.5, w.GetCell(0, 1, 1)!.Number);
        // the saved file carries no trace of the culture: it opens in pt-BR as it was
        using var back = XlsxWorkbook.Open(w.Save(), Open("pt-BR"));
        Assert.Equal("1.234,50", D(back, 1, 1));
        Assert.Equal("15/01/2025", D(back, 1, 2));
    }

    [Fact]
    public void A_customised_culture_is_honoured_and_a_hostile_one_is_refused()
    {
        // an en-US user who set the comma as decimal separator in the regional settings: not the measured en-US table
        var custom = (CultureInfo)CultureInfo.GetCultureInfo("en-US").Clone();
        custom.NumberFormat.NumberDecimalSeparator = ",";
        custom.NumberFormat.NumberGroupSeparator = ".";
        using (var w = XlsxWorkbook.Create(new XlsxOpenOptions { Language = "en-US", Culture = custom, Trusted = true }))
        {
            Assert.True(w.SetCellText(0, 1, 1, "1234,5").Accepted);
            w.SetNumberFormat(0, XlsxRange.Cell(1, 1), "#,##0.00");
            Assert.Equal("1.234,50", D(w, 1, 1));
        }
        var hostile = (CultureInfo)CultureInfo.GetCultureInfo("en-US").Clone();
        hostile.DateTimeFormat.MonthNames = [.. Enumerable.Repeat(new string('x', 200), 12), ""];
        Assert.Throws<ArgumentException>(() => XlsxWorkbook.Create(new XlsxOpenOptions { Culture = hostile }));
        var sameSeparators = (CultureInfo)CultureInfo.GetCultureInfo("en-US").Clone();
        sameSeparators.NumberFormat.NumberGroupSeparator = ".";
        Assert.Throws<ArgumentException>(() => XlsxWorkbook.Create(new XlsxOpenOptions { Culture = sameSeparators }));
        // a workbook that failed to change culture keeps the one it had
        using var keep = XlsxWorkbook.Open(Book(), Open("pt-BR"));
        Assert.Throws<ArgumentException>(() => keep.SetCulture(hostile));
        Assert.Equal("1.234,50", D(keep, 1, 1));
    }

    [Theory]
    [InlineData("M/d/yyyy", 0)]
    [InlineData("MM/dd/yy", 0)]
    [InlineData("dd/MM/yyyy", 1)]
    [InlineData("d. M. yyyy", 1)]
    [InlineData("yyyy-MM-dd", 2)]
    [InlineData("yyyy/M/d", 2)]
    [InlineData("yyyy'年'M'月'd'日'", 2)]
    [InlineData("'d' M/yyyy", 1)]
    [InlineData("yyyy/dd/MM", 1)]
    public void The_date_order_is_read_from_the_short_date_pattern_as_the_browser_does(string pattern, int order) =>
        Assert.Equal(order, HostLocale.DateOrder(pattern));

    [Fact]
    public void The_mapping_of_net_to_the_host_locale_fields()
    {
        // (the blob layout: core/crates/uo-ffi/src/sheet_locale.rs)
        static (List<string> Strs, byte[] Codes, List<string> Names) Decode(byte[] b)
        {
            int at = 0;
            uint U32() { var v = BitConverter.ToUInt32(b, at); at += 4; return v; }
            string Str() { int n = (int)U32(); var s = Encoding.UTF8.GetString(b, at, n); at += n; return s; }
            Assert.Equal(1u, U32());
            var strs = Enumerable.Range(0, 11).Select(_ => Str()).ToList();
            var codes = b[at..(at + 4)];
            at += 4;
            var names = Enumerable.Range(0, 38).Select(_ => Str()).ToList();
            Assert.Equal(b.Length, at);
            return (strs, codes, names);
        }

        var (pt, ptCodes, ptNames) = Decode(HostLocale.Build(CultureInfo.GetCultureInfo("pt-BR")));
        Assert.Equal(new[] { "pt-BR", ",", ".", "/", ":" }, pt.Take(5).ToArray());
        Assert.Equal("R$", pt[9]);
        Assert.Equal(";", pt[10]);
        Assert.Equal(1, ptCodes[0]);
        Assert.Equal("janeiro", ptNames[0]);
        Assert.Equal("domingo", ptNames[24]);

        var (en, enCodes, enNames) = Decode(HostLocale.Build(CultureInfo.GetCultureInfo("en-US")));
        Assert.Equal(new[] { "en-US", ".", ",", "/", ":" }, en.Take(5).ToArray());
        Assert.Equal("$", en[9]);
        Assert.Equal(",", en[10]);
        Assert.Equal(0, enCodes[0]);
        Assert.Equal("M/d/yyyy", en[7]);
        Assert.Equal("January", enNames[0]);
        Assert.Equal("Sun", enNames[31]);

        var (de, deCodes, _) = Decode(HostLocale.Build(CultureInfo.GetCultureInfo("de-DE")));
        Assert.Equal("de-DE", de[0]);
        Assert.Equal(".", de[3]);
        Assert.Equal(1, deCodes[0]);
        // the invariant culture is the English one
        Assert.Equal("en-US", Decode(HostLocale.Build(CultureInfo.InvariantCulture)).Strs[0]);
        Assert.Equal("en-US", HostLocale.LanguageTag(CultureInfo.InvariantCulture));
    }
}
