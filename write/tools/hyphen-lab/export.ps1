# Hyphenation lab: exports every .docx of a folder to PDF with the real Word (invisible COM, OWN instance, read-only, no
# window). Run through tools/parallel/word-lock.mjs (measure.mjs and run-paras.mjs take the lock). Quits with
# Quit([ref]0) (do not save) and waits for its own WINWORD process to end; if it lingers, that process (only that one,
# identified by comparing the WINWORD processes before and after the instance was created) is stopped.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File export.ps1 -InDir <dir> -OutDir <dir>
# (ASCII only: PowerShell 5.1 reads a .ps1 without a BOM as ANSI.)
param([string]$InDir, [string]$OutDir)
$InDir = (Resolve-Path $InDir).Path
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$OutDir = (Resolve-Path $OutDir).Path

$before = @(Get-Process WINWORD -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
$word = New-Object -ComObject Word.Application
$mine = @(Get-Process WINWORD -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id } | ForEach-Object { $_.Id })
try {
  $word.Visible = $false
  $word.DisplayAlerts = 0
  $files = Get-ChildItem -Path $InDir -Filter *.docx | Sort-Object Name
  foreach ($f in $files) {
    $p = [string]$f.FullName
    # [string]: Join-Path returns a PSObject, which COM marshals wrongly (Word hangs)
    $out = [string](Join-Path $OutDir ($f.BaseName + '.pdf'))
    try {
      $doc = $word.Documents.Open($p, $false, $true, $false)
      $doc.ExportAsFixedFormat($out, [int]17)
      $doc.Close([ref]0)
      Write-Host "ok $($f.Name)"
    } catch {
      Write-Host "ERROR $($f.Name): $($_.Exception.Message)"
    }
  }
} finally {
  try { $word.Quit([ref]0) } catch { Write-Host "quit: $($_.Exception.Message)" }
  [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word)
  $word = $null
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
  foreach ($id in $mine) {
    $p = Get-Process -Id $id -ErrorAction SilentlyContinue
    if ($p) { if (-not $p.WaitForExit(30000)) { Write-Host "WINWORD $id lingered: stopping it"; Stop-Process -Id $id -Force } }
  }
}
