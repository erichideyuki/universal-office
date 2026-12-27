# Excel oracle of the FORECAST.ETS family (record core/docs/modules/uo-calc.md, "The ETS model of Excel"). Excel 365
# through COM: its own invisible instance (it stops without touching anything if the instance it got was already
# running), nothing activated, no clipboard, Quit at the end. Run through the repository's lock:
#
#   node tools/parallel/word-lock.mjs -- powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File core/crates/uo-calc/tools/excel-ets.ps1 in.txt out.txt
#
# in.txt, a line per series: id|season (0 none, 1 detected, n)|steps ahead|y1 y2 …   (timeline 1, 2, 3…)
# out.txt: id|the 8 statistics and the SEASONALITY|the forecasts 1, 2, … steps ahead|their CONFINT at 95 % (17 digits, or #ERR)
param([string]$In, [string]$Out)
$ErrorActionPreference = 'Stop'
$ci = [Globalization.CultureInfo]::InvariantCulture
Add-Type -Namespace UoOracle -Name Win -MemberDefinition '[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr hWnd, out uint pid);'
$before = @(Get-Process -Name EXCEL -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
$xl = New-Object -ComObject Excel.Application
$xlPid = [uint32]0
[void][UoOracle.Win]::GetWindowThreadProcessId([IntPtr][int64]$xl.Hwnd, [ref]$xlPid)
if ($before -contains [int]$xlPid) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl); throw 'attached to an Excel that was already running' }
try {
  $xl.Visible = $false; $xl.DisplayAlerts = $false; $xl.ScreenUpdating = $false; $xl.EnableEvents = $false
  $wb = $xl.Workbooks.Add()
  $xl.Calculation = -4135
  $w = New-Object IO.StreamWriter($Out, $false)
  $groups = Get-Content -LiteralPath $In | Where-Object { $_ } | ForEach-Object {
    $p = $_.Split('|'); $y = $p[3].Trim().Split(' ')
    [pscustomobject]@{ id = $p[0]; season = [int]$p[1]; steps = [int]$p[2]; n = $y.Length; y = $y }
  } | Group-Object n, season, steps
  foreach ($g in $groups) {
    $c = @($g.Group); $n = $c[0].n; $h = $c[0].steps; $s = $c[0].season; $k = $c.Length
    $ws = $wb.Worksheets.Add()
    $data = New-Object 'object[,]' ($k + 1), $n
    for ($j = 0; $j -lt $n; $j++) {
      $data[0, $j] = [double]($j + 1)
      for ($i = 0; $i -lt $k; $i++) { $data[($i + 1), $j] = [double]::Parse($c[$i].y[$j], $ci) }
    }
    $ws.Range($ws.Cells.Item(1, 1), $ws.Cells.Item($k + 1, $n)).Value2 = $data
    $at = $n + 2
    $v = "RC1:RC$n"; $t = "R1C1:R1C$n"
    for ($q = 1; $q -le 8; $q++) { $ws.Range($ws.Cells.Item(2, $at), $ws.Cells.Item($k + 1, $at)).FormulaR1C1 = "=FORECAST.ETS.STAT($v,$t,$q,$s)"; $at++ }
    $ws.Range($ws.Cells.Item(2, $at), $ws.Cells.Item($k + 1, $at)).FormulaR1C1 = "=FORECAST.ETS.SEASONALITY($v,$t)"; $at++
    for ($q = 1; $q -le $h; $q++) { $ws.Range($ws.Cells.Item(2, $at), $ws.Cells.Item($k + 1, $at)).FormulaR1C1 = "=FORECAST.ETS($($n + $q),$v,$t,$s)"; $at++ }
    for ($q = 1; $q -le $h; $q++) { $ws.Range($ws.Cells.Item(2, $at), $ws.Cells.Item($k + 1, $at)).FormulaR1C1 = "=FORECAST.ETS.CONFINT($($n + $q),$v,$t,0.95,$s)"; $at++ }
    $ws.Calculate()
    $r = $ws.Range($ws.Cells.Item(2, $n + 2), $ws.Cells.Item($k + 1, $at - 1)).Value2
    for ($i = 1; $i -le $k; $i++) {
      $f = for ($j = 1; $j -le 9 + 2 * $h; $j++) { $x = $r[$i, $j]; if ($x -is [double]) { $x.ToString('G17', $ci) } else { '#ERR' } }
      $w.WriteLine($c[$i - 1].id + '|' + ($f[0..8] -join ' ') + '|' + ($f[9..(8 + $h)] -join ' ') + '|' + ($f[(9 + $h)..(8 + 2 * $h)] -join ' '))
    }
  }
  $w.Close()
  $wb.Close($false)
} finally {
  $xl.Quit()
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl)
}
