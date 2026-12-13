# Bidi lab: exports the cases to XPS through Office COM (invisible). Always run through the global lock:
#   node tools/parallel/word-lock.mjs -- powershell -NoProfile -ExecutionPolicy Bypass -File office-export.ps1 -App word ...
#   -App word -InDir <dir of .docx> -OutDir <dir> [-Pdf]   each .docx -> <name>.xps (ExportAsFixedFormat 18) [+ .pdf to look at] + word-options.json
#   -App word-caret -Cases <json of .docx paths> -OutDir <dir>   insertion-point positions of paragraph 1 -> <name>.caret.json
#   -App ppt  -Cases <cases.json> -OutDir <dir>     one presentation, one slide per case -> ppt.xps (SaveCopyAs 33) + ppt.pptx
#   -App xl   -Cases <cases.json> -OutDir <dir>     one workbook, one sheet per case -> xl.xps (ExportAsFixedFormat 1) + xl.xlsx
# cases.json (UTF-8): [{ "name", "text", "rtl": bool, "order": "rtl"|"ltr"|"context", "wrap": bool }]
# (ASCII only: PowerShell 5.1 reads a .ps1 without a BOM as ANSI. Case text comes from the UTF-8 JSON.)
param([string]$App, [string]$InDir, [string]$Cases, [string]$OutDir, [switch]$Pdf)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$OutDir = (Resolve-Path $OutDir).Path

function Read-Cases([string]$path) {
  $json = [IO.File]::ReadAllText((Resolve-Path $path).Path, [Text.Encoding]::UTF8)
  return ,(ConvertFrom-Json $json)
}

if ($App -eq 'word') {
  $InDir = (Resolve-Path $InDir).Path
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
  try {
    $o = $word.Options
    $opts = @{ version = $word.Version; build = $word.Build; arabicNumeral = $o.ArabicNumeral;
      cursorMovement = $o.CursorMovement; visualSelection = $o.VisualSelection;
      monthNames = $o.MonthNames; hebrewMode = $o.HebrewMode; arabicMode = $o.ArabicMode;
      languageSettingsRtl = $word.LanguageSettings.LanguageID(1) }
    [IO.File]::WriteAllText((Join-Path $OutDir 'word-options.json'), (ConvertTo-Json $opts), [Text.Encoding]::UTF8)
    foreach ($f in (Get-ChildItem -Path $InDir -Filter *.docx | Sort-Object Name)) {
      $out = [string](Join-Path $OutDir ($f.BaseName + '.xps'))
      try {
        $doc = $word.Documents.Open([string]$f.FullName, $false, $true, $false)
        $doc.ExportAsFixedFormat($out, 18)
        if ($Pdf) { $doc.ExportAsFixedFormat([string](Join-Path $OutDir ($f.BaseName + '.pdf')), 17) }
        $doc.Close($false)
        Write-Host "ok $($f.Name)"
      } catch { Write-Host "ERROR $($f.Name): $($_.Exception.Message)" }
    }
  } finally { if ($word.Documents.Count -eq 0) { $word.Quit() } }
}
elseif ($App -eq 'word-caret') {
  # -Cases <json array of .docx paths>: per document, the insertion point of every UTF-16 offset of paragraph 1
  # (Range(i,i).Information: 5 = x, 6 = y, 10 = line, in pt from the page) and where COM MoveRight/MoveLeft by one
  # character take the selection from it -> <name>.caret.json next to the XPS
  $list = Read-Cases $Cases
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
  try {
    foreach ($path in $list) {
      $doc = $word.Documents.Open([string]$path, $false, $false, $false)
      $p = $doc.Paragraphs.Item(1).Range
      $rows = @()
      for ($i = $p.Start; $i -le $p.End - 1; $i++) {
        $r = $doc.Range($i, $i)
        $sel = $word.Selection
        $sel.SetRange($i, $i)
        $null = $sel.MoveRight(1, 1)
        $right = $sel.Start
        $sel.SetRange($i, $i)
        $null = $sel.MoveLeft(1, 1)
        $left = $sel.Start
        $rows += @{ i = $i - $p.Start; x = $r.Information(5); y = $r.Information(6); line = $r.Information(10); right = $right - $p.Start; left = $left - $p.Start }
      }
      $name = [IO.Path]::GetFileNameWithoutExtension([string]$path)
      [IO.File]::WriteAllText((Join-Path $OutDir ($name + '.caret.json')), (ConvertTo-Json $rows), [Text.Encoding]::UTF8)
      $doc.Close($false)
      Write-Host "ok caret $name"
    }
  } finally { if ($word.Documents.Count -eq 0) { $word.Quit() } }
}
elseif ($App -eq 'ppt') {
  $list = Read-Cases $Cases
  $pp = New-Object -ComObject PowerPoint.Application
  try {
    $pres = $pp.Presentations.Add(0)
    $i = 0
    foreach ($c in $list) {
      $i++
      $s = $pres.Slides.Add($i, 12)
      $tb = $s.Shapes.AddTextbox(1, 40, 60, 880, 400)
      $tb.TextFrame2.WordWrap = -1
      $tr = $tb.TextFrame2.TextRange
      $tr.Text = [string]$c.text
      $tr.Font.Name = 'Times New Roman'
      $tr.Font.NameComplexScript = 'Times New Roman'
      $tr.Font.Size = 24
      if ($c.rtl) { $tr.ParagraphFormat.TextDirection = 2 } else { $tr.ParagraphFormat.TextDirection = 1 }
      $tr.ParagraphFormat.Alignment = 1
      if ($c.rtl) { $tr.ParagraphFormat.Alignment = 3 }
    }
    $pres.SaveAs((Join-Path $OutDir 'ppt.pptx'))
    $pres.SaveCopyAs((Join-Path $OutDir 'ppt.xps'), 33)
    $pres.Close()
    Write-Host "ok ppt ($i slides)"
  } finally { $pp.Quit() }
}
elseif ($App -eq 'xl') {
  $list = Read-Cases $Cases
  $xl = New-Object -ComObject Excel.Application
  $xl.Visible = $false
  $xl.DisplayAlerts = $false
  try {
    $wb = $xl.Workbooks.Add()
    while ($wb.Worksheets.Count -lt $list.Count) { $null = $wb.Worksheets.Add([Type]::Missing, $wb.Worksheets.Item($wb.Worksheets.Count)) }
    $i = 0
    foreach ($c in $list) {
      $i++
      $ws = $wb.Worksheets.Item($i)
      $ws.Name = ('c' + $i)
      $cell = $ws.Range('A1')
      $cell.NumberFormat = '@'
      $cell.Value2 = [string]$c.text
      $cell.Font.Name = 'Times New Roman'
      $cell.Font.Size = 14
      if ($c.order -eq 'rtl') { $cell.ReadingOrder = -5004 } elseif ($c.order -eq 'ltr') { $cell.ReadingOrder = -5003 } else { $cell.ReadingOrder = -5002 }
      if ($c.wrap) { $ws.Columns.Item(1).ColumnWidth = 60; $cell.WrapText = $true } else { $ws.Columns.Item(1).ColumnWidth = 80 }
    }
    $wb.SaveAs((Join-Path $OutDir 'xl.xlsx'), 51)
    $wb.ExportAsFixedFormat(1, (Join-Path $OutDir 'xl.xps'))
    $wb.Close($false)
    Write-Host "ok xl ($i sheets)"
  } finally { $xl.Quit() }
}
else { throw "unknown -App $App" }
