# Windows' case tables for every BMP code unit (no Office): LCMapStringEx upper/lower with the invariant locale and
# with pt-BR (plain and LCMAP_LINGUISTIC_CASING). Used to explain the SH2 Excel measurement (tools/excel-m3.ps1
# -Mode sh2pairs): which Windows table Excel's case-insensitive Find/Replace follows.
#   powershell -NoProfile -ExecutionPolicy Bypass -File core/crates/uo-xlsx/tools/win-case-tables.ps1 -Out <file.json>
param([Parameter(Mandatory = $true)][string]$Out)
$ErrorActionPreference = 'Stop'
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class UoCase {
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
  public static extern int LCMapStringEx(string locale, uint flags, char[] src, int srcLen, char[] dst, int dstLen, IntPtr ver, IntPtr res, IntPtr sort);
  public static int[] Table(string locale, uint flags) {
    var t = new int[65536];
    var s = new char[1];
    var d = new char[4];
    for (int u = 0; u < 65536; u++) {
      if (u >= 0xD800 && u <= 0xDFFF) { t[u] = u; continue; }
      s[0] = (char)u;
      int n = LCMapStringEx(locale, flags, s, 1, d, 4, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
      t[u] = n == 1 ? (int)d[0] : -n;
    }
    return t;
  }
}
"@
$LOWER = 0x100; $UPPER = 0x200; $LING = 0x01000000
$o = [ordered]@{
  invUpper = [UoCase]::Table('', $UPPER)
  invLower = [UoCase]::Table('', $LOWER)
  ptUpper = [UoCase]::Table('pt-BR', $UPPER)
  ptLower = [UoCase]::Table('pt-BR', $LOWER)
  ptLingUpper = [UoCase]::Table('pt-BR', $UPPER -bor $LING)
  ptLingLower = [UoCase]::Table('pt-BR', $LOWER -bor $LING)
}
[IO.File]::WriteAllText([string]$Out, ($o | ConvertTo-Json -Compress -Depth 3), (New-Object Text.UTF8Encoding $false))
