# The Excel print-layout oracle (record core/docs/modules/uo-xlsx.md "Print pagination — Excel measured (as built)").
# Excel 365 through COM: its OWN invisible instance (the PID is checked to be new), DisplayAlerts/ScreenUpdating/events
# off, macros disabled, nothing activated or brought forward, Quit at the end. The printer is never changed: the
# active printer and the Windows default are recorded. Always run through the repository's Office lock:
#
#   node tools/parallel/word-lock.mjs -- powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File core/crates/uo-xlsx/tools/excel-print.ps1 -Dir core/crates/uo-xlsx/tests/oracle/excel-print -Out core/target/excel-print
#
# For every id of <Dir>/cases.json: a strict open of in/<id>.xlsx (read-only; a file Excel would repair is reported),
# per worksheet the PageSetup as Excel understood it and its HPageBreaks/VPageBreaks, then Workbook.ExportAsFixedFormat
# (type 0 = PDF) into <Out>/pdf/<id>.pdf; with -PerSheet, also Worksheet.ExportAsFixedFormat per visible sheet into
# <Out>/pdf/<id>.s<k>.pdf. UTF-8 JSON lines on stdout.
param(
  [Parameter(Mandatory = $true)][string]$Dir,
  [Parameter(Mandatory = $true)][string]$Out,
  [string]$Only = '',
  [switch]$PerSheet
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$Dir = [string][IO.Path]::GetFullPath((Join-Path $PWD.Path $Dir))
$Out = [string][IO.Path]::GetFullPath((Join-Path $PWD.Path $Out))
$PdfDir = [string](Join-Path $Out 'pdf')
[void](New-Item -ItemType Directory -Force -Path $PdfDir)

function Emit($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 6)) }
function Msg($e) { return ($e.Exception.Message -replace '[\r\n\t]+', ' ') }
$deviceBefore = [string](Get-ItemProperty 'HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Windows').Device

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
$xl.Visible = $false
$xl.DisplayAlerts = $false
$xl.ScreenUpdating = $false
$xl.EnableEvents = $false
$xl.AutomationSecurity = 3
$xl.AskToUpdateLinks = $false
Emit ([ordered]@{ excel = [string]$xl.Version; build = [string]$xl.Build; lang = [int]$xl.LanguageSettings.LanguageID(2); pid = $xlPid; activePrinter = [string]$xl.ActivePrinter; defaultDevice = $deviceBefore; at = (Get-Date).ToString('o') })

function SetupObs($ws) {
  $o = [ordered]@{ name = [string]$ws.Name; visible = [int]$ws.Visible }
  try {
    $ps = $ws.PageSetup
    $o.paper = [int]$ps.PaperSize; $o.orient = [int]$ps.Orientation
    $o.zoom = [string]$ps.Zoom; $o.fitW = [string]$ps.FitToPagesWide; $o.fitH = [string]$ps.FitToPagesTall
    $o.margins = @([double]$ps.LeftMargin, [double]$ps.RightMargin, [double]$ps.TopMargin, [double]$ps.BottomMargin, [double]$ps.HeaderMargin, [double]$ps.FooterMargin)
    $o.area = [string]$ps.PrintArea; $o.titleRows = [string]$ps.PrintTitleRows; $o.titleCols = [string]$ps.PrintTitleColumns
    $o.center = @([bool]$ps.CenterHorizontally, [bool]$ps.CenterVertically)
    $o.grid = [bool]$ps.PrintGridlines; $o.headings = [bool]$ps.PrintHeadings; $o.order = [int]$ps.Order
    $o.firstPage = [string]$ps.FirstPageNumber; $o.bw = [bool]$ps.BlackAndWhite; $o.draft = [bool]$ps.Draft
    try { $o.pages = [int]$ps.Pages.Count } catch { $o.pages = 'fail: ' + (Msg $_) }
  } catch { $o.setup = 'fail: ' + (Msg $_) }
  $o.used = [string]$ws.UsedRange.Address($false, $false)
  try {
    $h = @(); foreach ($b in $ws.HPageBreaks) { $h += ('{0}{1}' -f [int]$b.Location.Row, $(if ([int]$b.Type -eq -4135) { 'm' } else { 'a' })) }
    $v = @(); foreach ($b in $ws.VPageBreaks) { $v += ('{0}{1}' -f [int]$b.Location.Column, $(if ([int]$b.Type -eq -4135) { 'm' } else { 'a' })) }
    $o.hbreaks = $h; $o.vbreaks = $v
  } catch { $o.breaks = 'fail: ' + (Msg $_) }
  # the print geometry Excel reports per column/row (points)
  $o.colW = @(); foreach ($c in 1..12) { $o.colW += [double]$ws.Columns.Item($c).Width }
  $o.rowH = @(); foreach ($r in 1..10) { $o.rowH += [double]$ws.Rows.Item($r).Height }
  # the drawing objects as Excel placed them on the sheet (points, the screen geometry) and whether they print
  try {
    $o.shapes = @(); foreach ($s in $ws.Shapes) {
      $po = $null; try { $po = [bool]$s.DrawingObject.PrintObject } catch { }
      $o.shapes += ,@([string]$s.Name, [int]$s.Type, [double]$s.Left, [double]$s.Top, [double]$s.Width, [double]$s.Height, [int]$s.Placement, $po, [string]$s.TopLeftCell.Address($false, $false), [string]$s.BottomRightCell.Address($false, $false))
    }
  } catch { $o.shapesError = (Msg $_) }
  return $o
}

try {
  $ids = [IO.File]::ReadAllText((Join-Path $Dir 'cases.json'), [Text.Encoding]::UTF8) | ConvertFrom-Json
  $samples = $null
  $samplesFile = Join-Path $Dir 'samples.json'
  if (Test-Path -LiteralPath $samplesFile) { $samples = [IO.File]::ReadAllText($samplesFile, [Text.Encoding]::UTF8) | ConvertFrom-Json }
  $repo = [string][IO.Path]::GetFullPath((Join-Path $Dir '..\..\..\..\..\..'))
  foreach ($id in $ids) {
    if ($Only -and ($Only.Split(',') -notcontains $id)) { continue }
    $path = [string](Join-Path (Join-Path $Dir 'in') ($id + '.xlsx'))
    if ($samples -and $samples.$id) { $path = [string](Join-Path $repo ([string]$samples.$id)) }
    $o = [ordered]@{ id = [string]$id; strict = 'open' }
    $wb = $null
    try { $wb = $xl.Workbooks.Open($path, 0, $true) } catch { $o.strict = 'fail: ' + (Msg $_) }
    if ($wb) {
      try {
        $o.sheets = @(); foreach ($ws in $wb.Worksheets) { $o.sheets += (SetupObs $ws) }
        $pdf = [string](Join-Path $PdfDir ($id + '.pdf'))
        if (Test-Path -LiteralPath $pdf) { Remove-Item -LiteralPath $pdf -Force }
        $o.exportAt = (Get-Date).ToString('o')
        try { $wb.ExportAsFixedFormat(0, $pdf, 0, $true, $false); $o.pdf = (Test-Path -LiteralPath $pdf) } catch { $o.pdf = 'fail: ' + (Msg $_) }
        if ($PerSheet) {
          $k = 0
          foreach ($ws in $wb.Worksheets) {
            $k++
            if ([int]$ws.Visible -ne -1) { continue }
            $sp = [string](Join-Path $PdfDir ('{0}.s{1}.pdf' -f $id, $k))
            if (Test-Path -LiteralPath $sp) { Remove-Item -LiteralPath $sp -Force }
            try { $ws.ExportAsFixedFormat(0, $sp, 0, $true, $false); $o.('s' + $k) = $true } catch { $o.('s' + $k) = 'fail: ' + (Msg $_) }
          }
        }
      } catch { $o.error = (Msg $_) + ' line ' + $_.InvocationInfo.ScriptLineNumber }
      finally { try { $wb.Close($false) } catch { } ; [void][Runtime.InteropServices.Marshal]::ReleaseComObject($wb) }
    }
    Emit $o
  }
} finally {
  try { $xl.Quit() } catch { }
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl)
  [GC]::Collect()
  $deviceAfter = [string](Get-ItemProperty 'HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Windows').Device
  Emit ([ordered]@{ done = $true; defaultDeviceAfter = $deviceAfter; unchanged = ($deviceAfter -eq $deviceBefore) })
}
