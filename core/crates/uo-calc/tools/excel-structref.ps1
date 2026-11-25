# Excel oracle of structured references whose column name is ":" (record core/docs/modules/uo-calc.md "a2-big
# structured-reference fix"). Excel 365 through COM: its own invisible instance (never an Excel already running:
# the PIDs before the start are recorded and the script stops without touching anything if the instance it got is one
# of them), alerts/events off, nothing activated, no clipboard, Quit at the end. Run through the repository's lock:
#
#   node tools/parallel/word-lock.mjs -- powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File core/crates/uo-calc/tools/excel-structref.ps1 > out.jsonl
#
# A new workbook, a table Tbl over A1:C4 with the headers "A", ":", "B" and the numbers 1–9 below; each formula of the
# list is entered (Range.Formula, the en-US syntax) in E2 and read back: accepted or refused, Formula, Formula2,
# Value2. UTF-8 JSON lines on stdout.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
function Emit($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 6)) }
Add-Type -Namespace UoOracle -Name Win -MemberDefinition '[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr hWnd, out uint pid);'
$before = @(Get-Process -Name EXCEL -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
$xl = New-Object -ComObject Excel.Application
$xlPid = [uint32]0
[void][UoOracle.Win]::GetWindowThreadProcessId([IntPtr][int64]$xl.Hwnd, [ref]$xlPid)
if ($before -contains [int]$xlPid) {
  Emit ([ordered]@{ error = 'attached to an Excel that was already running'; pid = $xlPid })
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl)
  exit 2
}
$errMap = @{ 2000 = '#NULL!'; 2007 = '#DIV/0!'; 2015 = '#VALUE!'; 2023 = '#REF!'; 2029 = '#NAME?'; 2036 = '#NUM!'; 2042 = '#N/A' }
function Val($x) {
  if ($null -eq $x) { return $null }
  if ($x -is [int]) { $n = $errMap[[int]($x -band 0xFFFF)]; if (-not $n) { $n = '#ERR' }; return $n }
  return $x
}
try {
  $xl.Visible = $false
  $xl.DisplayAlerts = $false
  $xl.ScreenUpdating = $false
  $xl.EnableEvents = $false
  $xl.AutomationSecurity = 3
  Emit ([ordered]@{ excel = [string]$xl.Version; build = [string]$xl.Build; lang = [int]$xl.LanguageSettings.LanguageID(2); pid = $xlPid })
  $wb = $xl.Workbooks.Add()
  $ws = $wb.Worksheets.Item(1)
  $ws.Range('A1').Value2 = 'A'
  $ws.Range('B1').Value2 = ':'
  $ws.Range('C1').Value2 = 'B'
  $n = 1
  foreach ($r in 2..4) { foreach ($c in 1..3) { $ws.Cells.Item($r, $c).Value2 = [double]$n; $n++ } }
  $lo = $ws.ListObjects.Add(1, $ws.Range('A1:C4'), [Type]::Missing, 1)
  $lo.Name = 'Tbl'
  Emit ([ordered]@{ table = [string]$lo.Name; range = [string]$lo.Range.Address($false, $false); headers = @($ws.Range('A1').Text, $ws.Range('B1').Text, $ws.Range('C1').Text) })
  $list = @(
    '=SUM(Tbl[[:]])', '=COLUMNS(Tbl[[:]])', '=ROWS(Tbl[[:]])',
    '=SUM(Tbl[:])', '=COLUMNS(Tbl[:])',
    '=SUM(Tbl[[#Data],[:]])', '=COLUMNS(Tbl[[#All],[:]])', '=ROWS(Tbl[[#All],[:]])',
    '=SUM(Tbl[[A]:[:]])', '=COLUMNS(Tbl[[A]:[:]])', '=SUM(Tbl[[:]:[B]])', '=COLUMNS(Tbl[[:]:[B]])',
    '=SUM(Tbl[[#Headers],[:]])', '=Tbl[[#Headers],[:]]',
    '=SUM(Tbl)', '=COLUMNS(Tbl[])', '=SUM(Tbl[B])', '=SUM(Tbl[[B]])'
  )
  foreach ($f in $list) {
    $o = [ordered]@{ in = $f }
    try {
      $ws.Range('E2').Formula = $f
      $c = $ws.Range('E2')
      $o.ok = $true
      $o.f = [string]$c.Formula
      $o.f2 = [string]$c.Formula2
      $o.v = (Val $c.Value2)
    } catch {
      $o.ok = $false
      $o.err = ($_.Exception.Message -replace '[\r\n\t]+', ' ')
    }
    Emit $o
  }
  # this row: E3, on the row of the table's 2nd data row
  foreach ($f in @('=Tbl[@[:]]', '=Tbl[@:]')) {
    $o = [ordered]@{ in = $f; at = 'E3' }
    try { $ws.Range('E3').Formula = $f; $c = $ws.Range('E3'); $o.ok = $true; $o.f = [string]$c.Formula; $o.f2 = [string]$c.Formula2; $o.v = (Val $c.Value2) }
    catch { $o.ok = $false; $o.err = ($_.Exception.Message -replace '[\r\n\t]+', ' ') }
    Emit $o
  }
  $wb.Close($false)
} finally {
  try { $xl.Quit() } catch { }
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl)
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
