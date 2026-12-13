# Front D layout lab: opens a generated file in PowerPoint or Excel (invisible, read-only) and exports it to XPS. Always
# through the global lock:
#   node tools/parallel/word-lock.mjs -- powershell -NoProfile -ExecutionPolicy Bypass -File layout-open.ps1 -App ppt -In x.pptx -Out x.xps
param([string]$App, [string]$In, [string]$Out)
$ErrorActionPreference = 'Stop'
$In = (Resolve-Path $In).Path
if ($App -eq 'ppt') {
  $pp = New-Object -ComObject PowerPoint.Application
  try {
    $pres = $pp.Presentations.Open($In, -1, 0, 0)
    $pres.SaveCopyAs($Out, 33)
    $pres.Close()
    Write-Host "ok ppt"
  } finally { if ($pp.Presentations.Count -eq 0) { $pp.Quit() } }
} elseif ($App -eq 'xl') {
  $xl = New-Object -ComObject Excel.Application
  $xl.Visible = $false
  $xl.DisplayAlerts = $false
  try {
    $wb = $xl.Workbooks.Open($In, 0, $true)
    $wb.ExportAsFixedFormat(1, $Out)
    $wb.Close($false)
    Write-Host "ok xl"
  } finally { $xl.Quit() }
} else { throw "unknown -App $App" }
