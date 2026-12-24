# Office's own conversion of the binary documents of core/tests/corpus/files: every .xls of a folder saved as .xlsx by Excel
# and every .ppt as .pptx by PowerPoint, next to it. `pack` then describes the twin in the `!office` record. From core/:
#
#   cargo conformance unpack files/xls target/tmp/x          (or files/ppt)
#   node ../tools/parallel/word-lock.mjs -- powershell -NoProfile -ExecutionPolicy Bypass -File ../tools/conformance/files-twins.ps1 -Dir target/tmp/x
#   cargo conformance pack files/xls target/tmp/x/*.xls      (the files, not the folder: the twins are not documents)
#
# (a .doc: its twin is `<name>.word.docx`, saved by Word in the same way). Every document is opened read-only and without a
# window, with macros off, in an Office started here: with a PowerPoint already open nothing is done, since PowerPoint has only
# one process and it is the user's.
param([Parameter(Mandatory = $true)][string]$Dir)
$ErrorActionPreference = 'Stop'
$Dir = [string][IO.Path]::GetFullPath((Join-Path $PWD.Path $Dir))
$xls = @(Get-ChildItem -LiteralPath $Dir -Filter *.xls | Where-Object { $_.Extension -eq '.xls' })
$ppt = @(Get-ChildItem -LiteralPath $Dir -Filter *.ppt | Where-Object { $_.Extension -eq '.ppt' })
$failed = 0

if ($xls.Count) {
  $app = New-Object -ComObject Excel.Application
  try {
    $app.Visible = $false; $app.DisplayAlerts = $false; $app.ScreenUpdating = $false; $app.EnableEvents = $false
    $app.AutomationSecurity = 3; $app.AskToUpdateLinks = $false
    foreach ($f in $xls) {
      try {
        $wb = $app.Workbooks.Open([string]$f.FullName, 0, $true)
        try { $wb.SaveAs([string][IO.Path]::ChangeExtension($f.FullName, '.xlsx'), 51) } finally { $wb.Close($false) }
        "$($f.Name)`tok"
      } catch { $failed++; "$($f.Name)`tfailed: $($_.Exception.Message)" }
    }
  } finally { $app.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($app) }
}

if ($ppt.Count) {
  if (Get-Process -Name POWERPNT -ErrorAction SilentlyContinue) { throw 'PowerPoint is open: close it first' }
  $app = New-Object -ComObject PowerPoint.Application
  try {
    $app.DisplayAlerts = 1; $app.AutomationSecurity = 3
    foreach ($f in $ppt) {
      try {
        # ReadOnly, Untitled, WithWindow; 24 = .pptx
        $p = $app.Presentations.Open([string]$f.FullName, -1, 0, 0)
        try { $p.SaveCopyAs([string][IO.Path]::ChangeExtension($f.FullName, '.pptx'), 24) } finally { $p.Close() }
        "$($f.Name)`tok"
      } catch { $failed++; "$($f.Name)`tfailed: $($_.Exception.Message)" }
    }
  } finally { $app.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($app) }
}
exit $failed
