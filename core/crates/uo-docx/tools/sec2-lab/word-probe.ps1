# SEC2 lab: what Word does with each sanitizer case. Invisible Word (Visible=false, DisplayAlerts=0), read-only opens,
# reads the hyperlink/field/shape objects through COM (no link is followed, nothing is clicked), saves a COPY of each
# document (SaveAs2 to OutDir) to see what Word writes back, closes only what it opened, quits only an instance with no
# other document. Run under tools/parallel/word-lock.mjs.
# Lab of gate SEC2 (record core/docs/modules/uo-docx-d3.md 9 "SEC2"): node gen.mjs <dir>; node gen2.mjs <dir>; then
# node tools/parallel/word-lock.mjs -- powershell -NoProfile -ExecutionPolicy Bypass -File word-probe.ps1 -Dir <dir> -OutDir <out> [-Repair]
param([Parameter(Mandatory = $true)][string]$Dir, [Parameter(Mandatory = $true)][string]$OutDir, [switch]$Repair)
$script:repair = [bool]$Repair
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$app = New-Object -ComObject Word.Application
$app.Visible = $false
$app.DisplayAlerts = 0
$lines = New-Object System.Collections.Generic.List[string]
function Esc([string]$s) { if ($s -eq $null) { return '' }; return ($s -replace "`r", '\r' -replace "`n", '\n' -replace "`t", '\t' -replace [char]7, '\a') }
function Out1([string]$k, [string]$v) { $lines.Add("$script:name`t$k`t" + (Esc $v)) }
try {
  foreach ($f in (Get-ChildItem -LiteralPath $Dir -Filter *.docx | Sort-Object Name)) {
    $script:name = $f.BaseName
    [string]$path = $f.FullName
    $d = $null
    $t0 = Get-Date
    try {
      # FileName, ConfirmConversions, ReadOnly, AddToRecentFiles, PasswordDocument, PasswordTemplate, Revert,
      # WritePasswordDocument, WritePasswordTemplate, Format, Encoding, Visible, OpenAndRepair, DocumentDirection, NoEncodingDialog
      if ($script:repair) { $d = $app.Documents.Open($path, $false, $true, $false, '', '', $false, '', '', 0, [Type]::Missing, $false, $true, 0, $true) } else { $d = $app.Documents.Open($path, $false, $true, $false, '', '', $false, '', '', 0, [Type]::Missing, $false, $false, 0, $true) }
      Out1 'open' ('ok ' + [Math]::Round(((Get-Date) - $t0).TotalMilliseconds) + ' ms')
    } catch {
      Out1 'open' ('FAILED ' + [Math]::Round(((Get-Date) - $t0).TotalMilliseconds) + ' ms: ' + $_.Exception.Message)
      continue
    }
    try {
      $txt = [string]$d.Content.Text
      if ($txt.Length -gt 300) { $txt = $txt.Substring(0, 300) + '...(' + $txt.Length + ')' }
      Out1 'text' $txt
      $codes = ''
      foreach ($ch in ([string]$d.Content.Text).Substring(0, [Math]::Min(80, ([string]$d.Content.Text).Length)).ToCharArray()) { $codes += ('{0:X4} ' -f [int]$ch) }
      Out1 'textcodes' $codes
      Out1 'paragraphs' ([string]$d.Paragraphs.Count)
      Out1 'hyperlinks' ([string]$d.Hyperlinks.Count)
      for ($i = 1; $i -le $d.Hyperlinks.Count; $i++) {
        $h = $d.Hyperlinks.Item($i)
        $a = ''; $s = ''; $ty = ''; $tx = ''
        try { $a = [string]$h.Address } catch { $a = 'ERR ' + $_.Exception.Message }
        try { $s = [string]$h.SubAddress } catch {}
        try { $ty = [string]$h.Type } catch {}
        try { $tx = [string]$h.TextToDisplay } catch {}
        Out1 ("hyperlink$i") ("address=[$a] sub=[$s] type=$ty text=[$tx]")
      }
      Out1 'fields' ([string]$d.Fields.Count)
      for ($i = 1; $i -le $d.Fields.Count; $i++) {
        $fd = $d.Fields.Item($i)
        $c = ''; $rs = ''
        try { $c = [string]$fd.Code.Text } catch {}
        try { $rs = [string]$fd.Result.Text } catch {}
        Out1 ("field$i") ("type=" + $fd.Type + " code=[$c] result=[$rs]")
      }
      Out1 'shapes' ([string]$d.Shapes.Count)
      for ($i = 1; $i -le $d.Shapes.Count; $i++) {
        $sh = $d.Shapes.Item($i)
        $a = ''
        try { $a = [string]$sh.Hyperlink.Address } catch { $a = 'ERR ' + $_.Exception.Message }
        Out1 ("shape$i") ("type=" + $sh.Type + " link=[$a]")
      }
      Out1 'inlineshapes' ([string]$d.InlineShapes.Count)
      for ($i = 1; $i -le $d.InlineShapes.Count; $i++) {
        $sh = $d.InlineShapes.Item($i)
        $a = ''
        try { $a = [string]$sh.Hyperlink.Address } catch { $a = 'ERR ' + $_.Exception.Message }
        Out1 ("inlineshape$i") ("type=" + $sh.Type + " link=[$a]")
      }
      try {
        $bb = $d.AttachedTemplate.BuildingBlockEntries
        Out1 'template.bb' ([string]$bb.Count)
      } catch { Out1 'template.bb' ('ERR ' + $_.Exception.Message) }
      [string]$copy = Join-Path $OutDir ($script:name + '.saved.docx')
      try {
        if (Test-Path -LiteralPath $copy) { Remove-Item -LiteralPath $copy }
        $d.SaveAs2($copy, 16)
        Out1 'saveas' 'ok'
      } catch { Out1 'saveas' ('FAILED: ' + $_.Exception.Message) }
    } catch {
      Out1 'error' $_.Exception.Message
    } finally {
      try { $d.Close(0) } catch {}
    }
  }
} finally {
  try { if ($app.Documents.Count -eq 0) { try { $app.NormalTemplate.Saved = $true } catch {}; $app.Quit([ref]0) } } catch {}
  try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($app) | Out-Null } catch {}
  $enc = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllLines((Join-Path $OutDir 'word.tsv'), $lines, $enc)
}
