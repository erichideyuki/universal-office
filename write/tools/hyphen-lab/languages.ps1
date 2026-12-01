# Lists the languages for which this Word has a hyphenation dictionary (proofing tools installed).
# Invisible Word, own instance; prints "id<TAB>name<TAB>hyphenation dictionary or -" per language.
# Usage (through the lock): node tools/parallel/word-lock.mjs -- powershell -NoProfile -ExecutionPolicy Bypass -File write/tools/hyphen-lab/languages.ps1 -Out <file.tsv>
param([string]$Out)
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
$rows = New-Object System.Collections.Generic.List[string]
try {
  foreach ($l in $word.Languages) {
    $h = '-'
    try { $d = $l.ActiveHyphenationDictionary; if ($d -ne $null) { $h = [string]$d.Path + '\' + [string]$d.Name } } catch { $h = '-' }
    $s = '-'
    try { $d2 = $l.ActiveSpellingDictionary; if ($d2 -ne $null) { $s = [string]$d2.Name } } catch { $s = '-' }
    $rows.Add(([string]$l.ID) + "`t" + [string]$l.NameLocal + "`t" + $h + "`t" + $s)
  }
} finally {
  if ($word.Documents.Count -eq 0) { $word.Quit() }
}
[System.IO.File]::WriteAllLines([string]$Out, $rows, (New-Object System.Text.UTF8Encoding($false)))
