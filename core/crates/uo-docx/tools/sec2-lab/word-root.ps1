# SEC2 S2 lab (record core/docs/modules/uo-docx-d3.md 9 "S2 as built"): what Word writes at the package root and
# whether Word opens a package whose root keeps only the allow-listed types.
#   -Make <dir>: a new document with a custom property, saved Transitional (wdFormatXMLDocument 12) and Strict
#                (wdFormatStrictOpenXMLDocument 24) as word-transitional.docx / word-strict.docx; prints each _rels/.rels.
#   -Check <dir>: opens every .docx of <dir> read-only, invisible, WITHOUT Open-and-Repair and with DisplayAlerts off
#                (a file Word would repair throws here); prints open ok/FAILED, the text and the custom properties.
# Invisible own instance, nothing clicked, closes only what it opened, Quit([ref]0) when no document is left.
# Run under tools/parallel/word-lock.mjs:
#   node tools/parallel/word-lock.mjs -- powershell -NoProfile -ExecutionPolicy Bypass -File word-root.ps1 -Make <dir>
param([string]$Make = '', [string]$Check = '')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
function RootRels([string]$path) {
  $z = [System.IO.Compression.ZipFile]::OpenRead($path)
  try {
    $e = $z.GetEntry('_rels/.rels')
    $r = New-Object System.IO.StreamReader($e.Open())
    try { return $r.ReadToEnd() } finally { $r.Dispose() }
  } finally { $z.Dispose() }
}
$before = @(Get-Process WINWORD -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
[Console]::Out.WriteLine("winword-before`t" + ($before -join ','))
$app = New-Object -ComObject Word.Application
$app.Visible = $false
$app.DisplayAlerts = 0
[Console]::Out.WriteLine("word`t" + [string]$app.Build)
try {
  if ($Make -ne '') {
    New-Item -ItemType Directory -Force -Path $Make | Out-Null
    $d = $app.Documents.Add()
    try {
      $d.Content.Text = 'S2 root probe'
      # (the Office property collections only answer late binding through InvokeMember)
      $cps = $d.CustomDocumentProperties
      $null = [System.__ComObject].InvokeMember('Add', [System.Reflection.BindingFlags]::InvokeMethod, $null, $cps, @('UoProbe', $false, 4, 'kept'))
      foreach ($f in @(@('word-transitional.docx', 12), @('word-strict.docx', 24))) {
        [string]$out = [System.IO.Path]::Combine($Make, $f[0])
        $d.SaveAs2($out, $f[1])
        [Console]::Out.WriteLine("saved`t" + $f[0])
      }
    } finally { $d.Close([ref]0) }
    foreach ($n in @('word-transitional.docx', 'word-strict.docx')) {
      [string]$p = [System.IO.Path]::Combine($Make, $n)
      [Console]::Out.WriteLine("rels`t$n`t" + (RootRels $p))
    }
  }
  if ($Check -ne '') {
    foreach ($f in (Get-ChildItem -LiteralPath $Check -Filter *.docx | Sort-Object Name)) {
      [string]$path = $f.FullName
      $d = $null
      try {
        # FileName, ConfirmConversions, ReadOnly, AddToRecentFiles, PasswordDocument, PasswordTemplate, Revert,
        # WritePasswordDocument, WritePasswordTemplate, Format, Encoding, Visible, OpenAndRepair, DocumentDirection, NoEncodingDialog
        $d = $app.Documents.Open($path, $false, $true, $false, '', '', $false, '', '', 0, [Type]::Missing, $false, $false, 0, $true)
      } catch {
        [Console]::Out.WriteLine("$($f.Name)`tFAILED`t" + ($_.Exception.Message -replace "[`r`n`t]", ' '))
        continue
      }
      try {
        $props = @()
        $cps = $d.CustomDocumentProperties
        $cn = [int][System.__ComObject].InvokeMember('Count', [System.Reflection.BindingFlags]::GetProperty, $null, $cps, $null)
        for ($i = 1; $i -le $cn; $i++) {
          $cp = [System.__ComObject].InvokeMember('Item', [System.Reflection.BindingFlags]::GetProperty, $null, $cps, @($i))
          $nm = [System.__ComObject].InvokeMember('Name', [System.Reflection.BindingFlags]::GetProperty, $null, $cp, $null)
          $vl = [System.__ComObject].InvokeMember('Value', [System.Reflection.BindingFlags]::GetProperty, $null, $cp, $null)
          $props += ([string]$nm + '=' + [string]$vl)
        }
        $t = ([string]$d.Content.Text) -replace "[`r`n`t]", ' '
        [Console]::Out.WriteLine("$($f.Name)`tok`ttext=[$t] custom=[" + ($props -join ';') + "] hyperlinks=$($d.Hyperlinks.Count)")
      } finally { $d.Close([ref]0) }
    }
  }
} finally {
  if ($app.Documents.Count -eq 0) {
    try { $app.NormalTemplate.Saved = $true } catch {}
    $app.Quit([ref]0)
  }
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($app) | Out-Null
}
