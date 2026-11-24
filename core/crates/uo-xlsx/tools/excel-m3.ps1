# The Excel oracle of the M3/M5 gate questions (record core/docs/modules/uo-xlsx.md "Excel oracle for the M3/M5
# questions"). Excel 365 through COM: invisible, DisplayAlerts/ScreenUpdating/events off, macros disabled, nothing
# activated or brought forward, Quit at the end. Always run through the repository's Office lock:
#
#   node tools/parallel/word-lock.mjs -- powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File core/crates/uo-xlsx/tools/excel-m3.ps1 -Mode <mode> -Dir core/crates/uo-xlsx/tests/oracle/excel-m3 -Out <scratch folder>
#
# Modes (UTF-8 JSON lines on stdout, one object per observation):
#   files  every in/*.xlsx of the SH1/SH7/SH8 cases: strict open (Open(path, 0, true) with alerts off throws when
#          Excel would repair), then the open with CorruptLoad = xlRepairFile when the strict one failed (+ the repair
#          log Excel writes to %TEMP%), the used range cell by cell (Formula, Value2, Text), the probed rows, the ops of
#          the case (clear:A2 = ClearContents, clearall:A2 = Clear), SaveAs xlsx into -Out.
#   sh3    the cached values of sh3-*.xlsx right after the open: automatic calculation, and manual calculation set
#          before the open (then Calculate).
#   sh2    Range.Replace over the texts of sh2.json, case-insensitive, part and whole cell (which cells change, how).
#   multi  recalculation count per multi-cell operation: an iterative counter (=A1+1, MaxIterations 1) read after a
#          single write, an array write, Copy to a range, a formula into a range, FillDown, ClearContents, Replace, Clear.
#   undo   the UndoHistory registry value and Application.Undo after a COM change.
param(
  [Parameter(Mandatory = $true)][string]$Mode,
  [Parameter(Mandatory = $true)][string]$Dir,
  [string]$Out = ''
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$Dir = [string][IO.Path]::GetFullPath((Join-Path $PWD.Path $Dir))
if ($Out) { $Out = [string][IO.Path]::GetFullPath((Join-Path $PWD.Path $Out)); [void](New-Item -ItemType Directory -Force -Path $Out) }

function Emit($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 6)) }
$errMap = @{ 2000 = '#NULL!'; 2007 = '#DIV/0!'; 2015 = '#VALUE!'; 2023 = '#REF!'; 2029 = '#NAME?'; 2036 = '#NUM!'; 2042 = '#N/A' }
function Val($x) {
  if ($null -eq $x) { return $null }
  if ($x -is [int]) { $n = $errMap[[int]($x -band 0xFFFF)]; if (-not $n) { $n = '#ERR' }; return $n }
  if ($x -is [double] -or $x -is [string] -or $x -is [bool]) { return $x }
  return [string]$x
}
function CellObs($c) { [ordered]@{ a = [string]$c.Address($false, $false); f = [string]$c.Formula; v = (Val $c.Value2); t = [string]$c.Text } }
function SheetObs($ws) {
  $cells = @()
  $used = $ws.UsedRange
  foreach ($c in $used.Cells) { if ([string]$c.Formula -ne '') { $cells += (CellObs $c) } }
  $rows = @()
  foreach ($r in 1..12) { $row = $ws.Rows.Item($r); $rows += [ordered]@{ r = $r; ht = [double]$row.RowHeight; hidden = [bool]$row.Hidden } }
  [ordered]@{ used = [string]$used.Address($false, $false); cells = $cells; rows = $rows }
}
function OpenRepair($xl, [string]$path) {
  # Workbooks.Open with named arguments through IDispatch (CorruptLoad 1 = xlRepairFile)
  $wbs = $xl.Workbooks
  $argv = [object[]]@($path, 0, $true, 1)
  $names = [string[]]@('Filename', 'UpdateLinks', 'ReadOnly', 'CorruptLoad')
  return $wbs.GetType().InvokeMember('Open', [Reflection.BindingFlags]::InvokeMethod, $null, $wbs, $argv, $null, $null, $names)
}
function NewestRepairLog([datetime]$since) {
  $logs = Get-ChildItem -LiteralPath ([IO.Path]::GetTempPath()) -Filter 'error*.xml' -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -ge $since } | Sort-Object LastWriteTime
  if ($logs) { return [IO.File]::ReadAllText([string]$logs[-1].FullName) }
  return $null
}

$xl = New-Object -ComObject Excel.Application
$xl.Visible = $false
$xl.DisplayAlerts = $false
$xl.ScreenUpdating = $false
$xl.EnableEvents = $false
$xl.AutomationSecurity = 3
$xl.AskToUpdateLinks = $false
Emit ([ordered]@{ excel = [string]$xl.Version; build = [string]$xl.Build; lang = [int]$xl.LanguageSettings.LanguageID(2) })
try {
  if ($Mode -eq 'files') {
    $cases = [IO.File]::ReadAllText((Join-Path $Dir 'cases.json'), [Text.Encoding]::UTF8) | ConvertFrom-Json
    foreach ($c in $cases) {
      if ($c.q -eq 'SH3' -or $c.q -eq 'MC') { continue }
      $path = [string](Join-Path (Join-Path $Dir 'in') ($c.id + '.xlsx'))
      $o = [ordered]@{ id = $c.id; strict = 'open'; repaired = $false }
      $wb = $null
      try { $wb = $xl.Workbooks.Open($path, 0, $true) } catch { $o.strict = 'fail: ' + ($_.Exception.Message -replace '[\r\n\t]+', ' ') }
      if (-not $wb) {
        $since = (Get-Date).AddSeconds(-2)
        try { $wb = OpenRepair $xl $path; $o.repaired = $true; $o.log = (NewestRepairLog $since) } catch { $o.repair = 'fail: ' + ($_.Exception.Message -replace '[\r\n\t]+', ' ') }
      }
      if ($wb) {
        try {
          $ws = $wb.Worksheets.Item(1)
          $o.before = (SheetObs $ws)
          if ($c.ops) {
            foreach ($op in $c.ops) {
              $k, $a = ([string]$op).Split(':')
              if ($k -eq 'clear') { [void]$ws.Range($a).ClearContents() } elseif ($k -eq 'clearall') { [void]$ws.Range($a).Clear() }
            }
            $o.after = (SheetObs $ws)
          }
          if ($Out) {
            $dst = [string](Join-Path $Out ($c.id + '.xlsx'))
            if (Test-Path -LiteralPath $dst) { Remove-Item -LiteralPath $dst -Force }
            $wb.SaveAs($dst, 51)
            $o.saved = $true
          }
        } catch { $o.error = ($_.Exception.Message -replace '[\r\n\t]+', ' ') + ' line ' + $_.InvocationInfo.ScriptLineNumber }
        finally { try { $wb.Close($false) } catch { } ; [void][Runtime.InteropServices.Marshal]::ReleaseComObject($wb) }
      }
      Emit $o
    }
  } elseif ($Mode -eq 'sh3') {
    foreach ($id in 'sh3-fullcalc', 'sh3-oldcalcid', 'sh3-current') {
      $path = [string](Join-Path (Join-Path $Dir 'in') ($id + '.xlsx'))
      # automatic calculation (the default of a fresh Excel)
      $wb = $xl.Workbooks.Open($path, 0, $true)
      $ws = $wb.Worksheets.Item(1)
      Emit ([ordered]@{ id = $id; mode = 'automatic'; calc = [int]$xl.Calculation; B1 = (CellObs $ws.Range('B1')); C1 = (CellObs $ws.Range('C1')) })
      $wb.Close($false)
      # manual calculation set before the open (needs an open workbook)
      $blank = $xl.Workbooks.Add()
      $xl.Calculation = -4135
      $wb = $xl.Workbooks.Open($path, 0, $true)
      $ws = $wb.Worksheets.Item(1)
      $o = [ordered]@{ id = $id; mode = 'manual'; calc = [int]$xl.Calculation; B1 = (CellObs $ws.Range('B1')); C1 = (CellObs $ws.Range('C1')) }
      $xl.Calculate()
      $o.afterCalculate = [ordered]@{ B1 = (CellObs $ws.Range('B1')); C1 = (CellObs $ws.Range('C1')) }
      $wb.Close($false)
      $xl.Calculation = -4105
      $blank.Close($false)
      Emit $o
    }
  } elseif ($Mode -eq 'sh2') {
    $t = [IO.File]::ReadAllText((Join-Path $Dir 'sh2.json'), [Text.Encoding]::UTF8) | ConvertFrom-Json
    $texts = @($t.texts)
    $n = $texts.Count
    $wb = $xl.Workbooks.Add()
    $ws = $wb.Worksheets.Item(1)
    $rng = $ws.Range("A1:A$n")
    $rng.NumberFormat = '@'
    foreach ($look in 2, 1) {
      foreach ($q in $t.queries) {
        for ($i = 0; $i -lt $n; $i++) { $ws.Cells.Item($i + 1, 1).Value2 = [string]$texts[$i] }
        # Replace(What, Replacement, LookAt (1 whole, 2 part), SearchOrder (1 rows), MatchCase, MatchByte)
        [void]$rng.Replace([string]$q, '{}', $look, 1, $false, $false)
        $hits = @()
        for ($i = 0; $i -lt $n; $i++) {
          $now = [string]$ws.Cells.Item($i + 1, 1).Value2
          if ($now -ne [string]$texts[$i]) { $hits += [ordered]@{ i = $i; now = $now } }
        }
        Emit ([ordered]@{ q = [string]$q; look = $(if ($look -eq 1) { 'whole' } else { 'part' }); hits = $hits })
      }
    }
    $wb.Close($false)
  } elseif ($Mode -eq 'sh2pairs') {
    # every ordered pair [query, text] of sh2-pairs.json: the text in A<i>, Replace(query) over A<i>:B<i> (two cells: a
    # one-cell range would search the whole sheet), then the column read back at once; changed = Excel matched
    $t = [IO.File]::ReadAllText((Join-Path $Dir 'sh2-pairs.json'), [Text.Encoding]::UTF8) | ConvertFrom-Json
    $pairs = @($t.pairs)
    $n = $pairs.Count
    $wb = $xl.Workbooks.Add()
    $ws = $wb.Worksheets.Item(1)
    $col = $ws.Range("A1:A$n")
    $col.NumberFormat = '@'
    $arr = New-Object 'object[,]' $n, 1
    for ($i = 0; $i -lt $n; $i++) { $arr[$i, 0] = [string][char]::ConvertFromUtf32([int]$pairs[$i][1]) }
    $col.Value2 = $arr
    for ($i = 0; $i -lt $n; $i++) {
      $q = [string][char]::ConvertFromUtf32([int]$pairs[$i][0])
      [void]$ws.Range("A$($i + 1):B$($i + 1)").Replace($q, '{}', 2, 1, $false, $false)
    }
    $back = $col.Value2
    $hits = New-Object System.Collections.ArrayList
    for ($i = 0; $i -lt $n; $i++) { if ([string]$back[($i + 1), 1] -ne [string]$arr[$i, 0]) { [void]$hits.Add($i) } }
    $stray = 0
    $usedB = $ws.Range("B1:B$n").Value2
    for ($i = 1; $i -le $n; $i++) { if ($null -ne $usedB[$i, 1]) { $stray++ } }
    Emit ([ordered]@{ pairs = $n; unicode = [string]$t.unicode; matched = @($hits); strayB = $stray })
    $wb.Close($false)
  } elseif ($Mode -eq 'multi') {
    $wb = $xl.Workbooks.Add()
    $ws = $wb.Worksheets.Item(1)
    $xl.Iteration = $true
    $xl.MaxIterations = 1
    $xl.MaxChange = 0.001
    $ws.Range('A1').Formula = '=A1+1'
    $ws.Range('G1').Formula = '=G1+1+0*RAND()'
    $ws.Range('B1').Formula = '=RAND()'
    $ws.Range('K1').Formula = '=SUM(C1:J10)'
    function Snap([string]$step) { Emit ([ordered]@{ step = $step; A1 = (Val $ws.Range('A1').Value2); G1 = (Val $ws.Range('G1').Value2); B1 = (Val $ws.Range('B1').Value2); K1 = (Val $ws.Range('K1').Value2) }) }
    Snap 'start'
    $ws.Range('C1').Value2 = 5; Snap 'single write C1'
    $arr = New-Object 'object[,]' 10, 1
    for ($i = 0; $i -lt 10; $i++) { $arr[$i, 0] = [double]5 }
    $ws.Range('C1:C10').Value2 = $arr; Snap 'array write C1:C10 (Range.Value2)'
    [void]$ws.Range('C1:C10').Copy($ws.Range('D1:D10')); Snap 'Copy C1:C10 -> D1:D10'
    # (no Copy without a destination: that goes through the user's clipboard)
    $ws.Range('F1:F10').Formula = '=C1*3'; Snap 'formula into F1:F10 at once (Range.Formula)'
    $ws.Range('E1').Formula = '=C1*2'; Snap 'formula E1'
    [void]$ws.Range('E1:E10').FillDown(); Snap 'FillDown E1:E10'
    [void]$ws.Range('D1:D10').ClearContents(); Snap 'ClearContents D1:D10'
    [void]$ws.Range('C1:C10').Replace('5', '6', 2, 1, $false, $false); Snap 'Replace 5->6 in C1:C10'
    [void]$ws.Range('E1:E10').Clear(); Snap 'Clear E1:E10'
    $xl.Calculate(); Snap 'Application.Calculate'
    $ws.Range('C1:C10').Value2 = $arr; Snap 'array write C1:C10 again'
    $xl.Iteration = $false
    $wb.Close($false)
  } elseif ($Mode -eq 'undo') {
    $o = [ordered]@{ }
    $o.registryUndoHistory = $null
    try { $o.registryUndoHistory = (Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Office\16.0\Excel\Options' -Name UndoHistory -ErrorAction Stop).UndoHistory } catch { $o.registryUndoHistory = 'absent' }
    $wb = $xl.Workbooks.Add()
    $ws = $wb.Worksheets.Item(1)
    $ws.Range('A1').Value2 = 1
    $ws.Range('A1').Value2 = 2
    try { $xl.Undo(); $o.undoAfterCom = 'ok'; $o.a1AfterUndo = (Val $ws.Range('A1').Value2) } catch { $o.undoAfterCom = 'fail: ' + ($_.Exception.Message -replace '[\r\n\t]+', ' ') }
    $wb.Close($false)
    Emit $o
  }
} finally {
  try { $xl.Quit() } catch { }
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl)
  [GC]::Collect()
}
