# Excel as the reference for the SH4 (performance) and SH5 (undo) gate questions (record core/docs/modules/uo-xlsx.md
# "Excel as the reference for SH4/SH5"). Excel 365 through COM: invisible, DisplayAlerts/ScreenUpdating/events off,
# macros disabled, nothing activated or brought forward, NO clipboard (copies only with a Destination), Quit at the end,
# the MultiThreadedCalculation settings restored. Always run through the repository's Office lock with the default TMP:
#
#   node tools/parallel/word-lock.mjs -- powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File core/crates/uo-xlsx/tools/excel-perf.ps1 -Mode <mode> -Bench core/target/sheet-cap/bench -Samples sheet/samples -Out <scratch folder>
#
# Modes (UTF-8 JSON lines on stdout; times in ms from [Diagnostics.Stopwatch] around the COM call, so each includes one
# COM round trip — the `comCallMs` line gives its size):
#   calc  full recalculation (Application.CalculateFull, 1 warm-up + -Runs runs) of the benchmark workbooks of the
#         uo-calc records (the gen-workbook CALC_CLASSES files, opened read-only) and of the A3/A4d classes built cell
#         for cell through COM (text-50k-ops, text-fn-50k, regex-5k), with Excel's default threads and with one thread
#         (MultiThreadedCalculation.Enabled = false); the open time of the files (open = load + Excel's recalc).
#   edit  the C5b editor scenarios on giant-1m, giant-200k and calc-heavy-20000: open, cell entry (chain head,
#         isolated, formula), Copy with Destination (the paste rows), FillDown through COM and through the ribbon
#         command (ExecuteMso, which records undo) + its undo, Replace with no hit over the sheet, SaveCopyAs.
#   view  what is measurable of a frame without a visible window: Range.Text per cell over a 1080p block (54 x 30
#         cells) minus the cost of a cheap COM property, and Window.ScrollRow with screen updating on and off.
#   undo  SH5: the UndoHistory registry value; which calls enter the undo stack; the depth (the Standard bar's Undo
#         split-dropdown, control 128, lists the steps); huge operations (FillDown/ClearAll/Sort over 1M-16M cells)
#         with the list before/after, the time, the undo time and Excel's private bytes.
param(
  [Parameter(Mandatory = $true)][string]$Mode,
  [string]$Bench = 'core/target/sheet-cap/bench',
  [string]$Samples = 'sheet/samples',
  [string]$Out = '',
  [int]$Runs = 7,
  [string]$Only = ''
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$Bench = [string][IO.Path]::GetFullPath((Join-Path $PWD.Path $Bench))
$Samples = [string][IO.Path]::GetFullPath((Join-Path $PWD.Path $Samples))
if ($Out) { $Out = [string][IO.Path]::GetFullPath((Join-Path $PWD.Path $Out)); [void](New-Item -ItemType Directory -Force -Path $Out) }

Add-Type -Namespace UoXl -Name Win -MemberDefinition '[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint p);'

function Emit($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 6)) }
function Err($e) { return ('fail: ' + ($e.Exception.Message -replace '[\r\n\t]+', ' ')) }
function Stats([double[]]$v) {
  $s = @($v | Sort-Object)
  $n = $s.Count
  $p95 = $s[[Math]::Min([int][Math]::Floor(0.95 * $n), $n - 1)]
  return [ordered]@{ n = $n; p50 = [Math]::Round($s[[int][Math]::Floor($n / 2)], 3); p95 = [Math]::Round($p95, 3); min = [Math]::Round($s[0], 3) }
}
function Want([string]$name) { return (-not $Only) -or (($Only -split ',') -contains $name) }

$xl = New-Object -ComObject Excel.Application
$xl.Visible = $false
$xl.DisplayAlerts = $false
$xl.EnableEvents = $false
$xl.AutomationSecurity = 3
$xl.AskToUpdateLinks = $false
$xlPid = [uint32]0
[void][UoXl.Win]::GetWindowThreadProcessId([IntPtr]$xl.Hwnd, [ref]$xlPid)
function Mem { $p = Get-Process -Id ([int]$xlPid); return [ordered]@{ privateMB = [Math]::Round($p.PrivateMemorySize64 / 1MB, 1); workingSetMB = [Math]::Round($p.WorkingSet64 / 1MB, 1) } }
$mt = $xl.MultiThreadedCalculation
$orig = [ordered]@{ enabled = [bool]$mt.Enabled; threadMode = [int]$mt.ThreadMode; threadCount = [int]$mt.ThreadCount }
function Threads([bool]$one) {
  if ($one) { $mt.Enabled = $false } else { $mt.Enabled = $orig.enabled }
  return [ordered]@{ enabled = [bool]$mt.Enabled; threadCount = [int]$mt.ThreadCount }
}
$exe = ''
try { $exe = [string](Get-Process -Id ([int]$xlPid)).Path } catch { $exe = '?' }
Emit ([ordered]@{ excel = [string]$xl.Version; build = [string]$xl.Build; lang = [int]$xl.LanguageSettings.LanguageID(2); exe = $exe; os = [string]$xl.OperatingSystem; mtc = $orig; logicalCpus = [int]$env:NUMBER_OF_PROCESSORS; mode = $Mode })

# the size of one COM round trip (a cheap property read), to subtract from the small timings
function ComCall($ws) {
  $v = @()
  for ($i = 0; $i -lt 200; $i++) { $sw = [Diagnostics.Stopwatch]::StartNew(); $null = $ws.Range('A1').Row; $sw.Stop(); $v += $sw.Elapsed.TotalMilliseconds }
  return (Stats $v)
}

# the A3 / A4d classes, cell for cell (benches/a3.rs text-50k, benches/a4d.rs text-fn-50k and regex-5k)
function BuildClass($xl, [string]$name) {
  $wb = $xl.Workbooks.Add()
  $ws = $wb.Worksheets.Item(1)
  $xl.Calculation = -4135
  if ($name -eq 'text-50k-ops') {
    $n = 50000; $a = New-Object 'object[,]' $n, 1; $f = New-Object 'object[,]' $n, 1
    for ($i = 1; $i -le $n; $i++) { $a[($i - 1), 0] = "texto $i ção"; $f[($i - 1), 0] = ('=A{0}&"x"&{0}' -f $i) }
    $ws.Range("A1:A$n").Value2 = $a; $ws.Range("B1:B$n").Formula = $f
  } elseif ($name -eq 'text-fn-50k') {
    $n = 50000; $a = New-Object 'object[,]' $n, 2; $f = New-Object 'object[,]' $n, 1
    for ($i = 1; $i -le $n; $i++) {
      $a[($i - 1), 0] = "  Linha $i de texto com ação  "; $a[($i - 1), 1] = [double](($i * 7919) % 100000) / 7.0
      $t = switch ($i % 10) {
        0 { 'LEFT(A{0},4)' } 1 { 'MID(A{0},3,5)' } 2 { 'FIND("o",A{0})' } 3 { 'SUBSTITUTE(A{0},"o","0")' } 4 { 'UPPER(A{0})' }
        5 { 'TEXT(B{0},"#.##0,00")' } 6 { 'CONCAT(A{0},"-",B{0})' } 7 { 'TEXTJOIN(";",TRUE,A{0},B{0})' } 8 { 'LOWER(A{0})' } default { 'TRIM(A{0})' }
      }
      $f[($i - 1), 0] = ('=' + ($t -f $i))
    }
    $ws.Range("A1:B$n").Value2 = $a; $ws.Range("C1:C$n").Formula2 = $f
  } elseif ($name -eq 'regex-5k') {
    $n = 5000; $a = New-Object 'object[,]' $n, 1; $f = New-Object 'object[,]' $n, 1
    for ($i = 1; $i -le $n; $i++) {
      $a[($i - 1), 0] = ('pedido {0}: cliente{1} <x{2}@ex.com> total {3}.{4}' -f $i, ($i % 97), ($i % 13), ($i * 3), ($i % 100))
      $t = switch ($i % 6) {
        0 { '=REGEXTEST(A{0},"\d{{3,}}")' } 1 { '=REGEXEXTRACT(A{0},"[\w.]+@[\w.]+")' } 2 { '=REGEXREPLACE(A{0},"[aeiou]","*")' }
        3 { '=REGEXTEST(A{0},"^pedido\s+\d+",1)' } 4 { '=REGEXEXTRACT(A{0},"(\d+)\.(\d+)",2)' } default { '=REGEXREPLACE(A{0},"(\w+)@","$1 at ")' }
      }
      $f[($i - 1), 0] = ($t -f $i)
    }
    $ws.Range("A1:A$n").Value2 = $a; $ws.Range("B1:B$n").Formula2 = $f
  }
  $xl.Calculation = -4105
  return $wb
}

function CalcRuns($xl, [int]$runs) {
  $xl.CalculateFull()
  $v = @()
  for ($k = 0; $k -lt $runs; $k++) { $sw = [Diagnostics.Stopwatch]::StartNew(); $xl.CalculateFull(); $sw.Stop(); $v += $sw.Elapsed.TotalMilliseconds }
  return (Stats $v)
}

try {
  if ($Mode -eq 'calc') {
    $files = @('chain-100k', 'sum-ranges-100k', 'lookup-10kx10k', 'text-50k', 'dynamic-1k', 'volatile-10k', 'cycles-iterate', 'calc-heavy-20000', 'shared-1m')
    foreach ($name in $files + @('text-50k-ops', 'text-fn-50k', 'regex-5k')) {
      if (-not (Want $name)) { continue }
      [void](Threads $false)
      $o = [ordered]@{ class = $name }
      $wb = $null
      try {
        $sw = [Diagnostics.Stopwatch]::StartNew()
        if ($files -contains $name) {
          $wb = $xl.Workbooks.Open([string](Join-Path $Bench ($name + '.xlsx')), 0, $true)
        } else {
          $wb = BuildClass $xl $name
        }
        $sw.Stop()
        $o.openMs = [Math]::Round($sw.Elapsed.TotalMilliseconds, 1)
        $ws = $wb.Worksheets.Item(1)
        $o.formulas = 0
        try { $o.formulas = [int]$ws.UsedRange.SpecialCells(-4123).Count } catch { $o.formulas = 0 }
        $o.used = [string]$ws.UsedRange.Address($false, $false)
        $o.sample = @()
        foreach ($a in @('B1', 'B2', 'C1', 'C6', 'B7')) { $o.sample += ($a + '=' + [string]$ws.Range($a).Text) }
        if ($name -eq 'cycles-iterate') {
          # the file's calcPr (iterate 100 / 0.001) does not reach an instance that opened other books first
          $o.iterationBefore = [bool]$xl.Iteration
          $xl.Iteration = $true; $xl.MaxIterations = 100; $xl.MaxChange = 0.001
          $xl.CalculateFull()
          $o.sampleIterating = @(); foreach ($a in @('A1', 'B1')) { $o.sampleIterating += ($a + '=' + [string]$ws.Range($a).Text) }
        }
        $o.memAfterOpen = Mem
        $o.defaultThreads = Threads $false
        $o.recalcDefault = CalcRuns $xl $Runs
        $o.oneThread = Threads $true
        $o.recalc1 = CalcRuns $xl $Runs
        [void](Threads $false)
        if ($name -eq 'cycles-iterate') { $xl.Iteration = $o.iterationBefore }
      } catch { $o.error = (Err $_) }
      if ($wb) { $wb.Close($false); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($wb) }
      Emit $o
      [GC]::Collect()
    }
  } elseif ($Mode -eq 'edit') {
    foreach ($spec in @(@('giant-1m', $Samples), @('giant-200k', $Samples), @('calc-heavy-20000', $Bench))) {
      $name = $spec[0]
      if (-not (Want $name)) { continue }
      $path = [string](Join-Path $spec[1] ($name + '.xlsx'))
      $heavy = $name -like 'calc-heavy*'
      [void](Threads $false)
      $o = [ordered]@{ file = $name }
      # open (load + Excel's recalculation when the file asks for one), 3 runs
      $v = @()
      for ($k = 0; $k -lt 3; $k++) {
        $sw = [Diagnostics.Stopwatch]::StartNew(); $wb = $xl.Workbooks.Open($path, 0, $true); $sw.Stop(); $v += $sw.Elapsed.TotalMilliseconds
        if ($k -lt 2) { $wb.Close($false) }
      }
      $o.open = Stats $v
      $o.mem = Mem
      $ws = $wb.Worksheets.Item(1)
      $o.comCallMs = ComCall $ws
      try {
        # cell entry with automatic calculation (each write recalculates its dependents)
        foreach ($t in @(@('chainHead', 'A2', 'v'), @('isolated', 'Z1', 'v'), @('formula', 'Z2', 'f'))) {
          foreach ($one in @($false, $true)) {
            if ($one -and -not $heavy) { continue }
            [void](Threads $one)
            $v = @()
            for ($k = 0; $k -lt 22; $k++) {
              $c = $ws.Range($t[1])
              $sw = [Diagnostics.Stopwatch]::StartNew()
              if ($t[2] -eq 'v') { $c.Value2 = [double]($k + 3) } else { $c.Formula = ('=Z1*{0}' -f ($k + 2)) }
              $sw.Stop()
              if ($k -ge 2) { $v += $sw.Elapsed.TotalMilliseconds }
            }
            $o[('entry_' + $t[0] + $(if ($one) { '_1t' } else { '' }))] = Stats $v
          }
        }
        [void](Threads $false)
        # paste through Copy with a Destination (no clipboard)
        $src = if ($heavy) { 'A1:AD30' } else { 'A1:CV100' }
        $v = @()
        for ($k = 0; $k -lt 6; $k++) { $sw = [Diagnostics.Stopwatch]::StartNew(); [void]$ws.Range($src).Copy($ws.Range('DA1')); $sw.Stop(); if ($k -ge 1) { $v += $sw.Elapsed.TotalMilliseconds } }
        $o.copyDest = Stats $v
        # Fill Down: the ribbon command (records undo) + its undo, then the COM method (restoring the cells between runs)
        if ($heavy) { $fills = @(@('B1:B21', 'dependents'), @('AA1:AA1000', 'isolated')) } else { $fills = @(,@('B1:B10000', '10000')) }
        foreach ($fd in $fills) {
          if ($fd[1] -eq 'isolated') { $ws.Range('AA1').Value2 = 5 }
          foreach ($one in @($false, $true)) {
            if ($one -and -not $heavy) { continue }
            [void](Threads $one)
            $sfx = $fd[1] + $(if ($one) { '_1t' } else { '' })
            $rng = $ws.Range($fd[0])
            $orig2 = $rng.Formula
            $o[('fillCell2Before_' + $sfx)] = [string]$rng.Cells.Item(2).Formula
            $vm = @(); $vu = @()
            for ($k = 0; $k -lt 6; $k++) {
              [void]$rng.Select()
              $sw = [Diagnostics.Stopwatch]::StartNew(); $xl.CommandBars.ExecuteMso('FillDown'); $sw.Stop(); $tf = $sw.Elapsed.TotalMilliseconds
              $sw = [Diagnostics.Stopwatch]::StartNew(); $xl.CommandBars.ExecuteMso('Undo'); $sw.Stop(); $tu = $sw.Elapsed.TotalMilliseconds
              if ($k -ge 1) { $vm += $tf; $vu += $tu }
            }
            $o[('fillMso_' + $sfx)] = Stats $vm
            $o[('fillMsoUndo_' + $sfx)] = Stats $vu
            $o[('fillCell2AfterUndo_' + $sfx)] = [string]$rng.Cells.Item(2).Formula
            $v = @()
            for ($k = 0; $k -lt 6; $k++) {
              $sw = [Diagnostics.Stopwatch]::StartNew(); [void]$rng.FillDown(); $sw.Stop()
              if ($k -ge 1) { $v += $sw.Elapsed.TotalMilliseconds }
              $rng.Formula = $orig2
            }
            $o[('fillCom_' + $sfx)] = Stats $v
          }
        }
        [void](Threads $false)
        # Replace All with no hit: every cell of the sheet scanned (Range.Replace over Cells, part, by rows)
        $v = @()
        for ($k = 0; $k -lt ($Runs + 1); $k++) {
          $sw = [Diagnostics.Stopwatch]::StartNew(); $hit = $ws.Cells.Replace('§', '8', 2, 1, $false); $sw.Stop()
          if ($k -ge 1) { $v += $sw.Elapsed.TotalMilliseconds }
        }
        $o.replaceNoHit = Stats $v
        $o.replaceReturned = [bool]$hit
        # Find with no hit (the scan alone)
        $v = @()
        for ($k = 0; $k -lt ($Runs + 1); $k++) {
          $sw = [Diagnostics.Stopwatch]::StartNew(); $r0 = $ws.Cells.Find('§', [Type]::Missing, -4123, 2, 1, 1, $false); $sw.Stop()
          if ($k -ge 1) { $v += $sw.Elapsed.TotalMilliseconds }
        }
        $o.findNoHit = Stats $v
        # save (a copy, deleted afterwards)
        if ($Out) {
          $v = @()
          for ($k = 0; $k -lt 3; $k++) {
            $dst = [string](Join-Path $Out ("perf-save-$name-$k.xlsx"))
            $sw = [Diagnostics.Stopwatch]::StartNew(); $wb.SaveCopyAs($dst); $sw.Stop(); $v += $sw.Elapsed.TotalMilliseconds
            $o.savedBytes = (Get-Item -LiteralPath $dst).Length
            Remove-Item -LiteralPath $dst
          }
          $o.saveCopy = Stats $v
        }
      } catch { $o.error = (Err $_) }
      [void](Threads $false)
      $wb.Close($false)
      [void][Runtime.InteropServices.Marshal]::ReleaseComObject($wb)
      Emit $o
      [GC]::Collect()
    }
  } elseif ($Mode -eq 'view') {
    foreach ($name in @('giant-200k', 'giant-1m')) {
      if (-not (Want $name)) { continue }
      $o = [ordered]@{ file = $name }
      $wb = $xl.Workbooks.Open([string](Join-Path $Samples ($name + '.xlsx')), 0, $true)
      $ws = $wb.Worksheets.Item(1)
      $o.comCallMs = ComCall $ws
      try {
        $win = $wb.Windows.Item(1)
        $o.window = [ordered]@{ visible = [bool]$win.Visible; width = [double]$win.UsableWidth; height = [double]$win.UsableHeight; visibleRange = [string]$win.VisibleRange.Address($false, $false) }
        # a 1080p block: 54 rows x 30 columns (default 20 px rows, 64 px columns), at 5 scroll positions
        $tText = @(); $tCheap = @()
        foreach ($top in @(1, 401, 801, 1201, 1601)) {
          $blk = $ws.Range($ws.Cells.Item($top, 1), $ws.Cells.Item($top + 53, 30))
          $cells = $blk.Cells
          $nc = [int]$cells.Count
          $sw = [Diagnostics.Stopwatch]::StartNew(); for ($i = 1; $i -le $nc; $i++) { $null = $cells.Item($i).Text }; $sw.Stop(); $tText += $sw.Elapsed.TotalMilliseconds
          $sw = [Diagnostics.Stopwatch]::StartNew(); for ($i = 1; $i -le $nc; $i++) { $null = $cells.Item($i).Row }; $sw.Stop(); $tCheap += $sw.Elapsed.TotalMilliseconds
        }
        $o.blockCells = $nc
        $o.textLoop = Stats $tText
        $o.cheapLoop = Stats $tCheap
        $o.blockValue2 = $null
        $v = @()
        foreach ($top in @(1, 401, 801, 1201, 1601)) { $blk = $ws.Range($ws.Cells.Item($top, 1), $ws.Cells.Item($top + 53, 30)); $sw = [Diagnostics.Stopwatch]::StartNew(); $null = $blk.Value2; $sw.Stop(); $v += $sw.Elapsed.TotalMilliseconds }
        $o.blockValue2 = Stats $v
        foreach ($su in @($false, $true)) {
          $xl.ScreenUpdating = $su
          $v = @()
          for ($k = 0; $k -lt 21; $k++) { $sw = [Diagnostics.Stopwatch]::StartNew(); $win.ScrollRow = (1 + ($k * 97) % 1900); $sw.Stop(); if ($k -ge 1) { $v += $sw.Elapsed.TotalMilliseconds } }
          $o[('scrollRow_screenUpdating_' + $su)] = Stats $v
        }
        $xl.ScreenUpdating = $false
      } catch { $o.error = (Err $_) }
      $wb.Close($false)
      Emit $o
    }
  } elseif ($Mode -eq 'undo') {
    $o = [ordered]@{ step = 'registry' }
    try { $o.registryUndoHistory = (Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Office\16.0\Excel\Options' -Name UndoHistory -ErrorAction Stop).UndoHistory } catch { $o.registryUndoHistory = 'absent' }
    try { $o.registryAlertForLargeOperations = (Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Office\16.0\Excel\Options' -Name AlertForLargeOperations -ErrorAction Stop).AlertForLargeOperations } catch { $o.registryAlertForLargeOperations = 'absent' }
    # read only: never changed by this script (the user's setting)
    $o.enableLargeOperationAlert = [bool]$xl.EnableLargeOperationAlert
    $o.largeOperationCellThousandCount = [int]$xl.LargeOperationCellThousandCount
    Emit $o
    $std = $xl.CommandBars.Item('Standard')
    $limitK = [int]$xl.LargeOperationCellThousandCount
    function UndoState {
      $c = $std.FindControl([Type]::Missing, 128)
      $n = [int]$c.ListCount
      $first = ''; $last = ''
      if ($n -gt 0) { $first = [string]$c.List(1); $last = [string]$c.List($n) }
      return [ordered]@{ enabled = [bool]$xl.CommandBars.GetEnabledMso('Undo'); steps = $n; newest = $first; oldest = $last; tip = [string]$c.TooltipText }
    }
    function Mso([string]$id) { $sw = [Diagnostics.Stopwatch]::StartNew(); try { $xl.CommandBars.ExecuteMso($id); $r = 'ok' } catch { $r = (Err $_) }; $sw.Stop(); return [ordered]@{ id = $id; result = $r; ms = [Math]::Round($sw.Elapsed.TotalMilliseconds, 1) } }
    $wb = $xl.Workbooks.Add()
    $ws = $wb.Worksheets.Item(1)
    try {
      # 1. which calls enter / clear the stack
      $ws.Range('A1:A3').Value2 = 1
      $ws.Range('A1').Value2 = 7
      $s0 = UndoState
      [void]$ws.Range('A1:A3').Select(); $m = Mso 'FillDown'; $s1 = UndoState
      $ws.Range('C1').Value2 = 1; $s2 = UndoState
      [void]$ws.Range('A1:A3').Select(); [void](Mso 'FillDown'); [void](Mso 'FillDown'); $s3 = UndoState
      [void]$ws.Range('A1:A3').Copy($ws.Range('E1')); $s4 = UndoState
      [void]$ws.Range('A1:A3').Select(); [void](Mso 'FillDown'); $s5a = UndoState
      [void]$ws.Range('A1:A3').Replace('7', '7', 2); $s5 = UndoState
      [void]$ws.Range('A1:A3').Select(); [void](Mso 'FillDown'); $s6a = UndoState
      $xl.Calculate(); $s6 = UndoState
      [void]$ws.Range('A1:A3').Select(); [void](Mso 'FillDown'); $s7a = UndoState
      $null = $ws.Range('A1').Value2; [void]$ws.Range('B1').Select(); $s7 = UndoState
      Emit ([ordered]@{ step = 'what-enters'; start = $s0; afterMsoFillDown = $s1; msoFill = $m; afterComValue2Write = $s2; afterTwoMsoFills = $s3; afterCopyDestination = $s4; beforeComReplace = $s5a; afterComReplace = $s5; beforeCalculate = $s6a; afterCalculate = $s6; beforeReadAndSelect = $s7a; afterReadAndSelect = $s7 })
      # 2. depth: 130 ribbon actions, then undo until the stack is empty
      foreach ($k in 1..130) { [void]$ws.Range('A1:A3').Select(); [void](Mso 'FillDown') }
      $sd = UndoState
      $undos = 0
      while ($undos -lt 200 -and [bool]$xl.CommandBars.GetEnabledMso('Undo')) { $xl.CommandBars.ExecuteMso('Undo'); $undos++ }
      Emit ([ordered]@{ step = 'depth'; actions = 130; state = $sd; undosAvailable = $undos })
      $wb.Close($false)
      # 3. huge operations: list before/after, time, undo time, private bytes
      foreach ($h in @(
          @('fill-1m', 'A1:A1048576', 'FillDown'), @('fill-4m', 'A1:D1048576', 'FillDown'), @('fill-16m', 'A1:P1048576', 'FillDown'),
          @('clear-1m', 'A1:A1048576', 'ClearAll'), @('clear-16m', 'A1:P1048576', 'ClearAll'), @('sort-1m', 'A1:A1048576', 'SortAscendingExcel'),
          @('fill-31m', 'A1:AE1048576', 'FillDown'))) {
        if (-not (Want $h[0])) { continue }
        $wb = $xl.Workbooks.Add()
        $ws = $wb.Worksheets.Item(1)
        $o = [ordered]@{ step = 'huge'; op = $h[0]; range = $h[1]; mso = $h[2] }
        try {
          $rng = $ws.Range($h[1])
          # Excel's "potentially time-consuming operation" alert is a VISIBLE dialog even with DisplayAlerts off and
          # Visible false (seen 2026-11-24 on a 33.5M-cell FillDown): never run an operation at or over the threshold
          if ([double]$rng.CountLarge -ge 1000.0 * $limitK) { throw ('skipped: ' + $rng.CountLarge + ' cells >= the large-operation threshold') }
          if ($h[2] -eq 'FillDown') { $ws.Range($ws.Cells.Item(1, 1), $ws.Cells.Item(1, $rng.Columns.Count)).Value2 = 7 }
          elseif ($h[2] -eq 'ClearAll') { $rng.Value2 = 7 }
          else {
            # data first (COM writes clear the stack), formulas then values: RANDBETWEEN over the range, frozen
            $xl.Calculation = -4135
            $rng.Formula = '=RANDBETWEEN(1,1000000)'
            $xl.Calculate()
            $rng.Value2 = $rng.Value2
            $xl.Calculation = -4105
          }
          $o.memBefore = Mem
          # five small undoable steps first, to see whether the huge one keeps them
          foreach ($k in 1..5) { [void]$ws.Range('AZ1:AZ3').Select(); [void](Mso 'FillDown') }
          $o.before = UndoState
          [void]$rng.Select()
          $o.run = Mso $h[2]
          $o.after = UndoState
          $o.memAfter = Mem
          $o.check = [string]$ws.Range($h[1].Split(':')[1]).Text
          if ([bool]$xl.CommandBars.GetEnabledMso('Undo')) {
            $o.undo = Mso 'Undo'
            $o.afterUndo = UndoState
            $o.checkAfterUndo = [string]$ws.Range($h[1].Split(':')[1]).Text
            $o.memAfterUndo = Mem
          }
        } catch { $o.error = (Err $_) }
        $wb.Close($false)
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($wb)
        [GC]::Collect()
        $o.memAfterClose = Mem
        Emit $o
      }
      # 4. accumulated history: 64M constant cells (written in 8M-cell blocks, under the alert threshold), then ClearAll of eight 8M-cell blocks (each step keeps 8M old values)
      if (Want 'accumulate') {
        $wb = $xl.Workbooks.Add()
        $ws = $wb.Worksheets.Item(1)
        $o = [ordered]@{ step = 'accumulate' }
        try {
          foreach ($b in 0..7) { $c1 = 1 + 8 * $b; $ws.Range($ws.Cells.Item(1, $c1), $ws.Cells.Item(1048576, $c1 + 7)).Value2 = 7 }
          $o.memFilled = Mem
          foreach ($k in 1..3) { [void]$ws.Range('BZ1:BZ3').Select(); [void](Mso 'FillDown') }
          $o.before = UndoState
          $o.steps = @()
          foreach ($b in 0..7) {
            $c1 = 1 + 8 * $b
            [void]$ws.Range($ws.Cells.Item(1, $c1), $ws.Cells.Item(1048576, $c1 + 7)).Select()
            $m = Mso 'ClearAll'
            $o.steps += [ordered]@{ block = $b; ms = $m.ms; result = $m.result; state = (UndoState); mem = (Mem) }
          }
          $n = 0
          $sw = [Diagnostics.Stopwatch]::StartNew()
          while ($n -lt 20 -and [bool]$xl.CommandBars.GetEnabledMso('Undo')) { $xl.CommandBars.ExecuteMso('Undo'); $n++ }
          $sw.Stop()
          $o.undoneAll = [ordered]@{ undos = $n; ms = [Math]::Round($sw.Elapsed.TotalMilliseconds, 1); a1 = [string]$ws.Range('A1').Text; bl1048576 = [string]$ws.Range('BL1048576').Text; mem = (Mem) }
        } catch { $o.error = (Err $_) }
        $wb.Close($false)
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($wb)
        Emit $o
      }
      $wb = $null
    } catch { Emit ([ordered]@{ error = (Err $_) }) }
    if ($wb) { try { $wb.Close($false) } catch {} }
  }
} finally {
  try {
    $mt.Enabled = $orig.enabled
    if ($orig.threadMode -eq 1) { $mt.ThreadCount = $orig.threadCount } else { $mt.ThreadMode = 0 }
  } catch {}
  $final = [ordered]@{ restored = [ordered]@{ enabled = [bool]$mt.Enabled; threadMode = [int]$mt.ThreadMode; threadCount = [int]$mt.ThreadCount } }
  Emit $final
  try { foreach ($w in @($xl.Workbooks)) { $w.Close($false) } } catch {}
  $xl.Quit()
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($mt)
  [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($xl)
  [GC]::Collect()
}
