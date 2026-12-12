using System.Text;

namespace UniversalOffice.Native;

/// <summary>The fonts of the optional NuGet <c>UniversalOffice.Fonts</c> (the open Noto families of the scripts the metric
/// substitutes lack, and the whole Noto CJK): its build targets copy them into the <c>universal-office-fonts</c> folder of the
/// app, and every converter of the native core (<c>DocxPdfConverter</c>, <c>SlidesPdfConverter</c>) indexes that folder when it
/// is there, after the machine's fonts and the caller's <c>FontDirectories</c> — so they need no configuration, and the
/// machine's own fonts still win. Without the package there is no folder and nothing changes.</summary>
internal static class PackageFonts
{
    /// <summary>The folder name, under <see cref="AppContext.BaseDirectory"/> (buildTransitive/UniversalOffice.Fonts.targets).</summary>
    internal const string FolderName = "universal-office-fonts";

    /// <summary>The package's folder when it exists (<paramref name="at"/> instead of the app's, for the tests).</summary>
    internal static string? Folder(string? at = null)
    {
        string dir = at ?? Path.Combine(AppContext.BaseDirectory, FolderName);
        return Directory.Exists(dir) ? Path.GetFullPath(dir) : null;
    }

    /// <summary>The <c>font_dirs</c> of <c>uo_converter_new</c> (UTF-8, one folder per line): the caller's folders, then the
    /// package's when it exists.</summary>
    internal static byte[] FontDirs(IList<string> dirs, string? at = null)
    {
        var all = new List<string>(dirs);
        if (Folder(at) is { } folder && !all.Contains(folder)) all.Add(folder);
        return Encoding.UTF8.GetBytes(string.Join('\n', all));
    }
}
