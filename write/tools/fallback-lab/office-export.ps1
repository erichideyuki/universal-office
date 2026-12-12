# Fallback-font oracle: exports the cases to XPS through Office COM (invisible). Always run through the global lock:
#   node tools/parallel/word-lock.mjs -- powershell -NoProfile -ExecutionPolicy Bypass -File office-export.ps1 -App word ...
#   -App word -InDir <dir of .docx> -OutDir <dir>   each .docx -> <name>.xps (ExportAsFixedFormat 18)
#   -App ppt  -Jobs <jobs.json> -OutDir <dir>       per job the base presentation from PowerPoint's blank deck -> <out>.pptx
#   -App pptx -InDir <dir of .pptx> -OutDir <dir>   each prepared deck -> <name>.xps (SaveCopyAs 33) + <name>.back.pptx
#   -App xl   -Jobs <jobs.json> -OutDir <dir>       per job one workbook -> <out>.xlsx + <out>.xps
# jobs.json (UTF-8): [{ "out", "font", "samples": [{ "n", "line" }] }] (line = marker + sample text)
# Saved as UTF-8 WITH BOM (PowerShell 5.1 reads a .ps1 without one as ANSI); the case texts come from the UTF-8 JSON.
param([string]$App, [string]$InDir, [string]$Jobs, [string]$OutDir)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$OutDir = (Resolve-Path $OutDir).Path

function Read-Json([string]$path) {
  $json = [IO.File]::ReadAllText((Resolve-Path $path).Path, [Text.Encoding]::UTF8)
  return ,(ConvertFrom-Json $json)
}

if ($App -eq 'word') {
  $InDir = (Resolve-Path $InDir).Path
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
  try {
    $info = @{ version = $word.Version; build = $word.Build; ui = $word.LanguageSettings.LanguageID(2); install = $word.LanguageSettings.LanguageID(3) }
    [IO.File]::WriteAllText((Join-Path $OutDir 'word-info.json'), (ConvertTo-Json $info), [Text.Encoding]::UTF8)
    foreach ($f in (Get-ChildItem -Path $InDir -Filter *.docx | Sort-Object Name)) {
      $out = [string](Join-Path $OutDir ($f.BaseName + '.xps'))
      try {
        $doc = $word.Documents.Open([string]$f.FullName, $false, $true, $false)
        $doc.ExportAsFixedFormat($out, 18)
        $doc.Close($false)
        Write-Host "ok $($f.Name)"
      } catch { Write-Host "ERROR $($f.Name): $($_.Exception.Message)" }
    }
  } finally { if ($word.Documents.Count -eq 0) { $word.Quit() } }
}
elseif ($App -eq 'ppt') {
  # pass 1: the base deck (PowerPoint's blank presentation, Office theme), one text box per slide, one paragraph per line;
  # run.mjs then writes the run properties of each configuration into copies of it
  $list = Read-Json $Jobs
  $pp = New-Object -ComObject PowerPoint.Application
  try {
    $info = @{ version = $pp.Version; build = $pp.Build; ui = $pp.LanguageSettings.LanguageID(2) }
    [IO.File]::WriteAllText((Join-Path $OutDir 'ppt-info.json'), (ConvertTo-Json $info), [Text.Encoding]::UTF8)
    foreach ($job in $list) {
      $pres = $pp.Presentations.Add(0)
      $per = 24
      $count = $job.samples.Count
      $slideNo = 0
      for ($from = 0; $from -lt $count; $from += $per) {
        $slideNo++
        $s = $pres.Slides.Add($slideNo, 12)
        $tb = $s.Shapes.AddTextbox(1, 20, 10, 900, 520)
        $tf = $tb.TextFrame2
        $tf.WordWrap = 0
        $tf.AutoSize = 0
        $to = [Math]::Min($count, $from + $per) - 1
        $lines = @()
        for ($k = $from; $k -le $to; $k++) { $lines += [string]$job.samples[$k].line }
        $tf.TextRange.Text = ($lines -join "`r")
        $tf.TextRange.Font.Size = 14
      }
      $pres.SaveAs((Join-Path $OutDir ($job.out + '.pptx')))
      $pres.Close()
      Write-Host "ok $($job.out) ($slideNo slides)"
    }
  } finally { $pp.Quit() }
}
elseif ($App -eq 'pptx') {
  # pass 2: each prepared deck of -InDir -> <name>.xps + <name>.back.pptx (what PowerPoint read, saved back) in -OutDir
  $InDir = (Resolve-Path $InDir).Path
  $pp = New-Object -ComObject PowerPoint.Application
  try {
    foreach ($f in (Get-ChildItem -Path $InDir -Filter *.pptx | Sort-Object Name)) {
      try {
        $pres = $pp.Presentations.Open([string]$f.FullName, -1, 0, 0)
        $pres.SaveCopyAs([string](Join-Path $OutDir ($f.BaseName + '.xps')), 33)
        $pres.SaveCopyAs([string](Join-Path $OutDir ($f.BaseName + '.back.pptx')))
        $pres.Close()
        Write-Host "ok $($f.Name)"
      } catch { Write-Host "ERROR $($f.Name): $($_.Exception.Message)" }
    }
  } finally { $pp.Quit() }
}
elseif ($App -eq 'xl') {
  $list = Read-Json $Jobs
  $xl = New-Object -ComObject Excel.Application
  $xl.Visible = $false
  $xl.DisplayAlerts = $false
  try {
    $info = @{ version = $xl.Version; build = $xl.Build; ui = $xl.LanguageSettings.LanguageID(2) }
    [IO.File]::WriteAllText((Join-Path $OutDir 'xl-info.json'), (ConvertTo-Json $info), [Text.Encoding]::UTF8)
    foreach ($job in $list) {
      $wb = $xl.Workbooks.Add()
      $ws = $wb.Worksheets.Item(1)
      $ws.Columns.Item(1).ColumnWidth = 60
      $i = 0
      foreach ($c in $job.samples) {
        $i++
        $cell = $ws.Cells.Item($i, 1)
        $cell.NumberFormat = '@'
        $cell.Value2 = [string]$c.line
        $cell.Font.Name = [string]$job.font
        $cell.Font.Size = 11
      }
      $wb.SaveAs((Join-Path $OutDir ($job.out + '.xlsx')), 51)
      $wb.ExportAsFixedFormat(1, (Join-Path $OutDir ($job.out + '.xps')))
      $wb.Close($false)
      Write-Host "ok $($job.out) ($i cells)"
    }
  } finally { $xl.Quit() }
}
else { throw "unknown -App $App" }
