# P1 probe: does PowerPoint's undo stack work on a windowless presentation driven by COM?
# Own instance only (aborts if PowerPoint is already running), no window (Presentations.Add(0)), no Activate, Quit at the end.
param([int]$Edits = 30, [string]$Out = '')
$ErrorActionPreference = 'Stop'
if (@(Get-Process POWERPNT -ErrorAction SilentlyContinue).Count -gt 0) { Write-Output 'ABORT: PowerPoint already running'; exit 3 }
$ppt = New-Object -ComObject PowerPoint.Application
$log = New-Object System.Collections.Generic.List[string]
function L($s) { $log.Add([string]$s); Write-Output $s }
try {
  L ("version=" + $ppt.Version + " build=" + $ppt.Build + " visible=" + $ppt.Visible)
  $p = $ppt.Presentations.Add(0)
  $s = $p.Slides.Add(1, 12)
  $sh = $s.Shapes.AddShape(1, 10, 10, 100, 50)
  L ("windows=" + $p.Windows.Count)
  try { L ("undoEnabled.initial=" + $ppt.CommandBars.GetEnabledMso('Undo')) } catch { L ("GetEnabledMso failed: " + $_.Exception.Message) }
  for ($i = 1; $i -le $Edits; $i++) {
    $ppt.StartNewUndoEntry()
    $sh.Left = 100 + $i
  }
  L ("left.afterEdits=" + $sh.Left)
  try { L ("undoEnabled.afterEdits=" + $ppt.CommandBars.GetEnabledMso('Undo')) } catch { L ("GetEnabledMso failed: " + $_.Exception.Message) }
  $n = 0
  for ($k = 0; $k -lt ($Edits + 10); $k++) {
    $before = $sh.Left
    try { $ppt.CommandBars.ExecuteMso('Undo') } catch { L ("ExecuteMso(Undo) failed at " + $k + ": " + $_.Exception.Message); break }
    $after = $sh.Left
    if ($after -eq $before) { L ("undo " + $k + " changed nothing (left=" + $after + ")"); break }
    $n++
  }
  L ("undos.effective=" + $n + " left.final=" + $sh.Left)
} catch {
  L ("ERROR: " + $_.Exception.Message)
} finally {
  try { foreach ($q in @($ppt.Presentations)) { $q.Saved = -1; $q.Close() } } catch {}
  try { $ppt.Quit() } catch {}
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) | Out-Null
  if ($Out) { Set-Content -LiteralPath $Out -Encoding UTF8 -Value $log }
}
