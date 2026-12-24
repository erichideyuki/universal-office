# How Excel gives formulas back; run by calc-cases.py readback (through tools/parallel/word-lock.mjs). In: a list of batches
# { legacy: true (Range.Formula), at: "C2" (one formula entered there) or nothing (a column of formulas from Z100),
#   sheets: ["Name"] (after the first one, which is then Sheet1), names: { "Name": "=Sheet1!$A$1" },
#   tables: [{ name, ref, totals, headers: ["A"] }] (first sheet), f: ["=FORMULA"] (en-US) }
# Out: for each batch [{ f: Range.Formula2, local: Range.FormulaLocal } or { err }]. No value is asked, so the cells the
# formulas read are not filled, and a whole column is entered at once: 35,000 formulas take a few minutes.
# It works in new hidden workbooks that are never saved, with macros off, in an Excel of its own.
param([Parameter(Mandatory = $true)][string]$In, [Parameter(Mandatory = $true)][string]$Out)
$ErrorActionPreference = 'Stop'
$batches = [System.IO.File]::ReadAllText($In, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$excel = New-Object -ComObject Excel.Application
$excel.Visible = $false; $excel.DisplayAlerts = $false; $excel.ScreenUpdating = $false
$excel.EnableEvents = $false; $excel.AutomationSecurity = 3

# the formulas from..to of the batch in a column; when Excel refuses one, each half by itself
function Ask($ws, $b, [int]$from, [int]$to, $answers) {
  $n = $to - $from + 1
  $first = if ($b.at) { $ws.Range([string]$b.at) } else { $ws.Range('Z100') }
  $r = $first.Resize($n, 1)
  $given = New-Object 'object[,]' $n, 1
  for ($i = 0; $i -lt $n; $i++) { $given[$i, 0] = [string]$b.f[$from + $i] }
  try {
    if ($b.legacy) { $r.Formula = $given } else { $r.Formula2 = $given }
  } catch {
    [void]$ws.Range('Z:Z').ClearContents(); [void]$r.ClearContents()
    if ($n -eq 1) { $answers[$from] = @{ err = [string]$_.Exception.Message }; return }
    $half = $from + [int][Math]::Floor($n / 2)
    Ask $ws $b $from ($half - 1) $answers
    Ask $ws $b $half $to $answers
    return
  }
  $f = $r.Formula2; $l = $r.FormulaLocal
  for ($i = 0; $i -lt $n; $i++) {
    if ($n -eq 1) { $answers[$from] = @{ f = [string]$f; local = [string]$l } }
    else { $answers[$from + $i] = @{ f = [string]$f[($i + 1), 1]; local = [string]$l[($i + 1), 1] } }
  }
  [void]$r.ClearContents()
}

$res = New-Object System.Collections.ArrayList
try {
  $wb = $null; $shape = $null
  foreach ($b in $batches) {
    # a workbook for each different set of sheets, names and tables
    $key = ConvertTo-Json -Compress -Depth 5 @($b.sheets, $b.names, $b.tables)
    if ($key -ne $shape) {
      if ($wb) { $wb.Close($false) }
      $wb = $excel.Workbooks.Add(); $shape = $key
      $excel.Calculation = -4135
      $ws = $wb.Worksheets.Item(1)
      if ($b.sheets) {
        $ws.Name = 'Sheet1'
        foreach ($n in $b.sheets) {
          $wb.Worksheets.Add([Type]::Missing, $wb.Worksheets.Item($wb.Worksheets.Count)).Name = [string]$n
        }
      }
      if ($b.tables) {
        foreach ($t in $b.tables) {
          $range = $ws.Range([string]$t.ref)
          for ($i = 0; $i -lt $t.headers.Count; $i++) { $range.Cells.Item(1, $i + 1).Value2 = [string]$t.headers[$i] }
          $lo = $ws.ListObjects.Add(1, $range, $null, 1); $lo.Name = [string]$t.name
          if ($t.totals) { $lo.ShowTotals = $true }
        }
      }
      # Names.Add reads RefersTo in the language of Excel: a scratch cell translates it
      if ($b.names) {
        foreach ($p in $b.names.PSObject.Properties) {
          $tmp = $ws.Range('XFD1048576'); $tmp.Formula2 = [string]$p.Value; $loc = [string]$tmp.FormulaLocal; [void]$tmp.Clear()
          [void]$wb.Names.Add([string]$p.Name, $loc)
        }
      }
    }
    $answers = New-Object 'object[]' $b.f.Count
    Ask $ws $b 0 ($b.f.Count - 1) $answers
    [void]$res.Add($answers)
  }
  if ($wb) { $wb.Close($false) }
} finally {
  $excel.Quit(); [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel)
}
[System.IO.File]::WriteAllText($Out, (ConvertTo-Json -InputObject $res.ToArray() -Depth 5 -Compress), (New-Object System.Text.UTF8Encoding($false)))
