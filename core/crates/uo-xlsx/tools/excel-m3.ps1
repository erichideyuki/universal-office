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
#   restore what undo restores (SH5 follow-up): in/undo-restore.xlsx changed by a ribbon command through ExecuteMso
#          (Clear All, Clear Contents, Fill Down over the range; Clear All of one cell), undone the same way, every
#          cell read back (Value2 bit for bit, Formula, Formula2, Text, NumberFormat, prefix, array, spill).
#   wild   Find/Replace wildcards (* ? ~) over the texts of wild.json: Range.Replace (part/whole, match case off/on),
#          Range.Find + FindNext, replacements with wildcard characters, typed cells (numbers, a date, formulas) searched
#          in formulas and in values.
#   cleararrays  clearing whole arrays: in/clear-arrays.xlsx (clear-arrays.json) cleared by a ribbon command through
#          ExecuteMso (Clear All, Clear Contents, Clear Formats) over ranges that hold every array they touch whole
#          (CSE, dynamic, data table; never part of one), read, undone (ExecuteMso Undo), read again.
#   cycles circular references: which calculations (an edit elsewhere, Calculate, CalculateFull…) recompute a cycle,
#          with iteration on (MaxIterations 1, 5, 100) and off.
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

Add-Type -Namespace UoOracle -Name Win -MemberDefinition '[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr hWnd, out uint pid);'
$before = @(Get-Process -Name EXCEL -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
$xl = New-Object -ComObject Excel.Application
$xlPid = [uint32]0
[void][UoOracle.Win]::GetWindowThreadProcessId([IntPtr][int64]$xl.Hwnd, [ref]$xlPid)
if ($before -contains [int]$xlPid) {
  # an Excel that was running before (someone's own): never Quit or touch it
  Emit ([ordered]@{ error = 'attached to an Excel that was already running'; pid = $xlPid })
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl)
  exit 2
}
$xl.Visible = $false
$xl.DisplayAlerts = $false
$xl.ScreenUpdating = $false
$xl.EnableEvents = $false
$xl.AutomationSecurity = 3
$xl.AskToUpdateLinks = $false
Emit ([ordered]@{ excel = [string]$xl.Version; build = [string]$xl.Build; lang = [int]$xl.LanguageSettings.LanguageID(2); pid = $xlPid })
try {
  if ($Mode -eq 'files') {
    $cases = [IO.File]::ReadAllText((Join-Path $Dir 'cases.json'), [Text.Encoding]::UTF8) | ConvertFrom-Json
    foreach ($c in $cases) {
      if ($c.q -eq 'SH3' -or $c.q -eq 'MC' -or $c.q -eq 'CY') { continue }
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
  } elseif ($Mode -eq 'wild') {
    # wildcards: Range.Replace over the texts of wild.json (part/whole, match case off/on), Range.Find + FindNext (part/whole,
    # case off), replacement texts with wildcard characters, then typed cells (vals): Find in formulas and values, Replace
    $t = [IO.File]::ReadAllText((Join-Path $Dir 'wild.json'), [Text.Encoding]::UTF8) | ConvertFrom-Json
    $texts = @($t.texts)
    $n = $texts.Count
    $wb = $xl.Workbooks.Add()
    $ws = $wb.Worksheets.Item(1)
    $rng = $ws.Range("A1:A$n")
    $rng.NumberFormat = '@'
    $arr = New-Object 'object[,]' $n, 1
    for ($i = 0; $i -lt $n; $i++) { $arr[$i, 0] = [string]$texts[$i] }
    $rng.Value2 = $arr
    $back = $rng.Value2
    $stored = @()
    for ($i = 0; $i -lt $n; $i++) { if ([string]$back[($i + 1), 1] -ne [string]$arr[$i, 0]) { $stored += $i } }
    Emit ([ordered]@{ kind = 'setup'; n = $n; notStoredAsWritten = $stored })
    function DiffHits() {
      $back = $rng.Value2
      $hits = @()
      for ($i = 0; $i -lt $n; $i++) { $now = [string]$back[($i + 1), 1]; if ($now -ne [string]$arr[$i, 0]) { $hits += [ordered]@{ i = $i; now = $now } } }
      return , $hits
    }
    foreach ($case in $false, $true) {
      foreach ($look in 2, 1) {
        foreach ($q in $t.queries) {
          $rng.Value2 = $arr
          # Replace(What, Replacement, LookAt (1 whole, 2 part), SearchOrder (1 rows), MatchCase, MatchByte)
          [void]$rng.Replace([string]$q, '{}', $look, 1, $case, $false)
          Emit ([ordered]@{ kind = 'replace'; q = [string]$q; look = $(if ($look -eq 1) { 'whole' } else { 'part' }); case = $case; hits = (DiffHits) })
        }
      }
    }
    $rng.Value2 = $arr
    foreach ($look in 2, 1) {
      foreach ($q in $t.queries) {
        # Find(What, After, LookIn (-4123 formulas), LookAt, SearchOrder, SearchDirection (1 next), MatchCase, MatchByte)
        $found = @()
        $c = $rng.Find([string]$q, $rng.Cells.Item($n, 1), -4123, $look, 1, 1, $false, $false)
        if ($c) {
          $a0 = [string]$c.Address($false, $false)
          do { $found += ([int]$c.Row - 1); $c = $rng.FindNext($c) } while ($c -and [string]$c.Address($false, $false) -ne $a0 -and $found.Count -le $n)
        }
        Emit ([ordered]@{ kind = 'find'; q = [string]$q; look = $(if ($look -eq 1) { 'whole' } else { 'part' }); found = $found })
      }
    }
    foreach ($p in $t.repl) {
      $rng.Value2 = $arr
      [void]$rng.Replace([string]$p[0], [string]$p[1], 2, 1, $false, $false)
      Emit ([ordered]@{ kind = 'repl'; q = [string]$p[0]; r = [string]$p[1]; hits = (DiffHits) })
    }
    $wb.Close($false)
    # typed cells: what Find searches in formulas and in values, what Replace changes
    $wb = $xl.Workbooks.Add()
    $ws = $wb.Worksheets.Item(1)
    $vr = $ws.Range('A1:A10')
    function SetupVals() {
      [void]$ws.Cells.Clear()
      $ws.Range('A1').Value2 = 1234.5; $ws.Range('A1').NumberFormat = '#,##0.00'
      $ws.Range('A2').Value2 = 45672; $ws.Range('A2').NumberFormat = 'dd/mm/yyyy'
      $ws.Range('A3').Formula = '=A1*2'
      $ws.Range('A4').Formula = '="abc"&"def"'
      $ws.Range('A5').Value2 = 0.5; $ws.Range('A5').NumberFormat = '0%'
      $ws.Range('A6').Value2 = $true
      $ws.Range('A7').Formula = '=SUM(A1,A3)'
      $ws.Range('A8').Value2 = 12345
      $ws.Range('A9').NumberFormat = '@'; $ws.Range('A9').Value2 = '1*5'
      $ws.Range('A10').Value2 = -7.25
    }
    function ValsObs() { $o = @(); foreach ($c in $vr.Cells) { $o += [ordered]@{ a = [string]$c.Address($false, $false); f = [string]$c.Formula; fl = [string]$c.FormulaLocal; v = (Val $c.Value2); t = [string]$c.Text } }; return , $o }
    SetupVals
    $base = ValsObs
    Emit ([ordered]@{ kind = 'vals-setup'; cells = $base })
    foreach ($lookIn in -4123, -4163) {
      foreach ($look in 2, 1) {
        foreach ($q in $t.vals.queries) {
          $found = @()
          $c = $vr.Find([string]$q, $vr.Cells.Item(10, 1), $lookIn, $look, 1, 1, $false, $false)
          if ($c) {
            $a0 = [string]$c.Address($false, $false)
            do { $found += [string]$c.Address($false, $false); $c = $vr.FindNext($c) } while ($c -and [string]$c.Address($false, $false) -ne $a0 -and $found.Count -le 10)
          }
          Emit ([ordered]@{ kind = 'vals-find'; q = [string]$q; lookIn = $(if ($lookIn -eq -4123) { 'formulas' } else { 'values' }); look = $(if ($look -eq 1) { 'whole' } else { 'part' }); found = $found })
        }
      }
    }
    foreach ($p in $t.vals.replace) {
      foreach ($look in 2, 1) {
        SetupVals
        [void]$vr.Replace([string]$p[0], [string]$p[1], $look, 1, $false, $false)
        $now = ValsObs
        $ch = @()
        for ($i = 0; $i -lt 10; $i++) { if (($now[$i] | ConvertTo-Json -Compress) -ne ($base[$i] | ConvertTo-Json -Compress)) { $ch += $now[$i] } }
        Emit ([ordered]@{ kind = 'vals-replace'; q = [string]$p[0]; r = [string]$p[1]; look = $(if ($look -eq 1) { 'whole' } else { 'part' }); changed = $ch })
      }
    }
    $wb.Close($false)
  } elseif ($Mode -eq 'wildx') {
    # the third wildcard pass: wild.json's `x` texts and queries, Replace part/whole (match case off)
    $t = ([IO.File]::ReadAllText((Join-Path $Dir 'wild.json'), [Text.Encoding]::UTF8) | ConvertFrom-Json).x
    $texts = @($t.texts)
    $n = $texts.Count
    $wb = $xl.Workbooks.Add()
    $ws = $wb.Worksheets.Item(1)
    $rng = $ws.Range("A1:A$n")
    $rng.NumberFormat = '@'
    $arr = New-Object 'object[,]' $n, 1
    for ($i = 0; $i -lt $n; $i++) { $arr[$i, 0] = [string]$texts[$i] }
    foreach ($look in 2, 1) {
      foreach ($q in $t.queries) {
        $rng.Value2 = $arr
        [void]$rng.Replace([string]$q, '{}', $look, 1, $false, $false)
        $back = $rng.Value2
        $hits = @()
        for ($i = 0; $i -lt $n; $i++) { $now = [string]$back[($i + 1), 1]; if ($now -ne [string]$arr[$i, 0]) { $hits += [ordered]@{ i = $i; now = $now } } }
        Emit ([ordered]@{ kind = 'replace'; q = [string]$q; look = $(if ($look -eq 1) { 'whole' } else { 'part' }); hits = $hits })
      }
    }
    $wb.Close($false)
  } elseif ($Mode -eq 'cycles') {
    # circular references: which calculations recompute a cycle whose inputs did not change (iteration on: counters
    # =X+1 advance by MaxIterations per recomputation; iteration off: what the members show)
    $inv = [Globalization.CultureInfo]::InvariantCulture
    function NumR($x) { if ($x -is [double]) { return $x.ToString('R', $inv) }; return (Val $x) }
    function Scenario([string]$name, [bool]$iterate, [int]$maxIt, [double]$maxChange, $formulas, $cells, $ops) {
      $wb = $xl.Workbooks.Add()
      $ws = $wb.Worksheets.Item(1)
      $xl.Iteration = $iterate
      $xl.MaxIterations = $maxIt
      $xl.MaxChange = $maxChange
      function Snap([string]$step) {
        $o = [ordered]@{ scenario = $name; step = $step }
        foreach ($a in $cells) { $o[$a] = (NumR $ws.Range($a).Value2) }
        $cr = $null
        try { $r = $ws.CircularReference; if ($r) { $cr = [string]$r.Address($false, $false) } } catch { $cr = 'err' }
        $o.circ = $cr
        Emit $o
      }
      foreach ($f in $formulas) { $ws.Range($f[0]).Formula = [string]$f[1]; Snap ('enter ' + $f[0] + ' ' + $f[1]) }
      foreach ($op in $ops) {
        $k, $a, $x = ([string]$op).Split('|')
        switch ($k) {
          'value' { $ws.Range($a).Value2 = [double]$x }
          'formula' { $ws.Range($a).Formula = [string]$x }
          'clear' { [void]$ws.Range($a).ClearContents() }
          'calc' { $xl.Calculate() }
          'sheetcalc' { [void]$ws.Calculate() }
          'rangecalc' { [void]$ws.Range($a).Calculate() }
          'full' { $xl.CalculateFull() }
          'rebuild' { $xl.CalculateFullRebuild() }
          'iterate' { $xl.Iteration = ($a -eq '1') }
        }
        Snap ([string]$op)
      }
      $wb.Close($false)
    }
    $ops = @('value|Z1|1', 'value|Z1|1', 'value|E1|6', 'calc', 'sheetcalc', 'rangecalc|Z1', 'rangecalc|A1', 'full', 'rebuild', 'formula|Z2|=1+1', 'clear|Z1', 'value|Z1|2')
    $s1 = @(@('E1', '5'), @('A1', '=A1+1'), @('C1', '=C1+1'), @('B1', '=A1*10'), @('D1', '=D1+1+0*RAND()'), @('F1', '=E1*2'), @('H1', '=H1*0+E1+H1/1000'), @('I1', '=J1+1'), @('J1', '=I1+1'))
    $c1 = @('A1', 'B1', 'C1', 'D1', 'F1', 'H1', 'I1', 'J1')
    Scenario 'iter1' $true 1 0.001 $s1 $c1 $ops
    Scenario 'iter5' $true 5 0.001 $s1 $c1 $ops
    # a convergent two-cell cycle (fixed point A1 = 2): does a calculation that touches nothing move it further?
    $s3 = @(@('A1', '=B1/2+1'), @('B1', '=A1'), @('C1', '=A1*3'))
    Scenario 'converge100' $true 100 0.001 $s3 @('A1', 'B1', 'C1') @('value|Z1|1', 'calc', 'value|Z1|2', 'full', 'value|Z1|3')
    Scenario 'converge1' $true 1 0.001 $s3 @('A1', 'B1', 'C1') @('value|Z1|1', 'calc', 'value|Z1|2', 'full', 'value|Z1|3')
    # iteration off: a self-reference, a cycle reading a constant, a dependent; then switching iteration on and off
    $s4 = @(@('C2', '5'), @('A1', '=A1+1'), @('A2', '=B2+1'), @('B2', '=A2+C2'), @('D1', '=A1+A2+100'))
    $ops4 = @('value|Z1|1', 'calc', 'full', 'value|C2|6', 'value|Z1|2', 'iterate|1', 'value|Z1|3', 'calc', 'iterate|0', 'value|Z1|4', 'calc', 'full')
    Scenario 'noiter' $false 100 0.001 $s4 @('A1', 'A2', 'B2', 'C2', 'D1') $ops4
    # iteration on: dependents before and after a member in sheet order (are they part of the sweeps?)
    $s5 = @(@('B2', '=B2+1'), @('A1', '=B2*10'), @('C3', '=B2*10'), @('A5', '=A1+1'), @('A4', '=C3+1'))
    $ops5 = @('value|Z1|1', 'value|Z1|2', 'calc', 'full')
    Scenario 'lag1' $true 1 0.001 $s5 @('A1', 'B2', 'C3', 'A4', 'A5') $ops5
    Scenario 'lag5' $true 5 0.001 $s5 @('A1', 'B2', 'C3', 'A4', 'A5') $ops5
    # iteration off: a dependent computed before the cycle forms, one entered after, a dependent of a dependent, an
    # unrelated formula; then the cycle broken
    $s6 = @(@('E1', '=A2*2'), @('A2', '5'), @('A2', '=B2+1'), @('B2', '=A2+1'), @('F1', '7'), @('G1', '=F1*2'), @('H1', '=E1+F1'), @('I1', '=B2*3'), @('J1', '=I1+F1'))
    $ops6 = @('value|F1|8', 'calc', 'full', 'value|B2|3', 'value|F1|9', 'formula|B2|=A2+1', 'value|F1|10', 'full')
    Scenario 'noiter2' $false 100 0.001 $s6 @('A2', 'B2', 'E1', 'F1', 'G1', 'H1', 'I1', 'J1') $ops6
  } elseif ($Mode -eq 'restore') {
    # SH5 follow-up: does undo restore the stored values or re-enter the texts? in/undo-restore.xlsx (cases in
    # undo-restore.json) opened read-only; a ribbon command through ExecuteMso (which records undo) over the range or
    # over one cell, then ExecuteMso Undo, then every cell read back. Nothing is written through COM (a COM write empties
    # the undo stack).
    $inv = [Globalization.CultureInfo]::InvariantCulture
    $spec = Get-Content -Raw -Encoding UTF8 -LiteralPath ([string](Join-Path $Dir 'undo-restore.json')) | ConvertFrom-Json
    $path = [string](Join-Path $Dir 'in\undo-restore.xlsx')
    function NumR($x) { if ($x -is [double]) { return $x.ToString('R', $inv) }; return (Val $x) }
    function Obs($ws, [string]$a) {
      $c = $ws.Range($a)
      $v = $c.Value2
      $ty = if ($null -eq $v) { 'empty' } elseif ($v -is [double]) { 'n' } elseif ($v -is [string]) { 's' } elseif ($v -is [bool]) { 'b' } elseif ($v -is [int]) { 'e' } else { [string]$v.GetType().Name }
      $f2 = ''; try { $f2 = [string]$c.Formula2 } catch { $f2 = 'n/a' }
      $sp = $false; try { $sp = [bool]$c.HasSpill } catch { }
      $ca = ''; if ([bool]$c.HasArray) { $ca = [string]$c.CurrentArray.Address($false, $false) }
      [ordered]@{ a = $a; ty = $ty; v = (NumR $v); f = [string]$c.Formula; f2 = $f2; t = [string]$c.Text; nf = [string]$c.NumberFormat; pre = [string]$c.PrefixCharacter; arr = $ca; spill = $sp }
    }
    function ReadAll($ws) { $o = @(); foreach ($a in $spec.read) { $o += (Obs $ws ([string]$a)) }; return , $o }
    function UndoTop() { $c = $xl.CommandBars.Item('Standard').FindControl([Type]::Missing, 128); $n = 0; $t = ''; try { $n = [int]$c.ListCount; if ($n -gt 0) { $t = [string]$c.List(1) } } catch { }; return [ordered]@{ enabled = [bool]$xl.CommandBars.GetEnabledMso('Undo'); steps = $n; top = $t } }
    function Mso([string]$id) { try { $xl.CommandBars.ExecuteMso($id); return 'ok' } catch { return ('fail: ' + ($_.Exception.Message -replace '[\r\n\t]+', ' ')) } }
    $wb = $xl.Workbooks.Open($path, 0, $true)
    $ws = $wb.Worksheets.Item(1)
    Emit ([ordered]@{ step = 'open'; cells = (ReadAll $ws) })
    $wb.Close($false)
    $single = @('A1', 'A2', 'A5', 'A6', 'A9', 'A11', 'A12', 'A13', 'A14', 'A15', 'A20', 'A23', 'A24', 'A26', 'C1')
    # Fill Down only over column A: over part of the CSE array Excel refuses with a modal message (the first run of
    # this mode lost the Excel process there)
    foreach ($op in @(@('ClearAll', [string]$spec.range), @('ClearContents', [string]$spec.range), @('FillDown', 'A1:A30'))) {
      $rng = $op[1]; $op = $op[0]
      $wb = $xl.Workbooks.Open($path, 0, $true)
      $ws = $wb.Worksheets.Item(1)
      [void]$ws.Range($rng).Select()
      $r = Mso $op
      $mid = [ordered]@{ A1 = (NumR $ws.Range('A1').Value2); A9 = (NumR $ws.Range('A9').Value2); C8 = [string]$ws.Range('C8').Formula }
      $u0 = UndoTop
      $ru = Mso 'Undo'
      Emit ([ordered]@{ step = ($op + ' ' + $rng); op = $r; afterOp = $mid; undoList = $u0; undo = $ru; cells = (ReadAll $ws) })
      $wb.Close($false)
    }
    # one cell at a time (a one-cell step): Clear All, Undo
    $wb = $xl.Workbooks.Open($path, 0, $true)
    $ws = $wb.Worksheets.Item(1)
    foreach ($a in $single) {
      [void]$ws.Range($a).Select()
      $r = Mso 'ClearAll'
      $mid = (NumR $ws.Range($a).Value2)
      $u0 = UndoTop
      $ru = Mso 'Undo'
      Emit ([ordered]@{ step = ('ClearAll ' + $a); op = $r; afterOp = $mid; undoList = $u0; undo = $ru; cell = (Obs $ws $a); C2 = (Obs $ws 'C2'); C6 = (Obs $ws 'C6') })
    }
    $wb.Close($false)
  } elseif ($Mode -eq 'cleararrays') {
    # Clearing whole arrays (record "Clearing whole arrays — Excel measured"): in/clear-arrays.xlsx (cases in
    # clear-arrays.json) opened read-only for each step. `cleararrays`: a ribbon clear through ExecuteMso over a range that
    # holds every array it touches whole (never part of one: Excel's modal "You can't change part of an array" would kill
    # the COM process), the cells read, ExecuteMso Undo, the cells read again. A Fill Right (ExecuteMso) of B1:C2 —
    # B1:B2 into the whole array C1:C2 — lost the Excel process ("RPC server unavailable", 2026-11-25): the step was
    # removed, and Copy/Replace over an array were not tried after it.
    $inv = [Globalization.CultureInfo]::InvariantCulture
    $spec = Get-Content -Raw -Encoding UTF8 -LiteralPath ([string](Join-Path $Dir 'clear-arrays.json')) | ConvertFrom-Json
    $path = [string](Join-Path $Dir 'in\clear-arrays.xlsx')
    function NumR($x) { if ($x -is [double]) { return $x.ToString('R', $inv) }; return (Val $x) }
    function Obs($ws, [string]$a) {
      $c = $ws.Range($a)
      $v = $c.Value2
      $ty = if ($null -eq $v) { 'empty' } elseif ($v -is [double]) { 'n' } elseif ($v -is [string]) { 's' } elseif ($v -is [bool]) { 'b' } elseif ($v -is [int]) { 'e' } else { [string]$v.GetType().Name }
      $f2 = ''; try { $f2 = [string]$c.Formula2 } catch { $f2 = 'n/a' }
      $sp = $false; try { $sp = [bool]$c.HasSpill } catch { }
      $ca = ''; if ([bool]$c.HasArray) { $ca = [string]$c.CurrentArray.Address($false, $false) }
      [ordered]@{ a = $a; ty = $ty; v = (NumR $v); f = [string]$c.Formula; f2 = $f2; nf = [string]$c.NumberFormat; arr = $ca; spill = $sp }
    }
    function ReadAll($ws) { $o = @(); foreach ($a in $spec.read) { $o += (Obs $ws ([string]$a)) }; return , $o }
    function UndoTop() { $c = $xl.CommandBars.Item('Standard').FindControl([Type]::Missing, 128); $n = 0; $t = ''; try { $n = [int]$c.ListCount; if ($n -gt 0) { $t = [string]$c.List(1) } } catch { }; return [ordered]@{ enabled = [bool]$xl.CommandBars.GetEnabledMso('Undo'); steps = $n; top = $t } }
    function Mso([string]$id) { try { $xl.CommandBars.ExecuteMso($id); return 'ok' } catch { return ('fail: ' + ($_.Exception.Message -replace '[\r\n\t]+', ' ')) } }
    $wb = $xl.Workbooks.Open($path, 0, $true)
    $ws = $wb.Worksheets.Item(1)
    Emit ([ordered]@{ step = 'open'; cells = (ReadAll $ws) })
    $wb.Close($false)
    if ($Mode -eq 'cleararrays') {
      foreach ($rng in $spec.ranges) {
        foreach ($op in $spec.ops) {
          $wb = $xl.Workbooks.Open($path, 0, $true)
          $ws = $wb.Worksheets.Item(1)
          [void]$ws.Range([string]$rng).Select()
          $r = Mso ([string]$op)
          $after = ReadAll $ws
          $u0 = UndoTop
          $ru = Mso 'Undo'
          Emit ([ordered]@{ step = ([string]$op + ' ' + [string]$rng); op = $r; undoList = $u0; after = $after; undo = $ru; cells = (ReadAll $ws) })
          $wb.Close($false)
        }
      }
    }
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
