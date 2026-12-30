<#
.SYNOPSIS
  Records a crisp full-screen MP4 video (including browser URL bar, Streamochi logo,
  Pinterest OAuth consent screen, and OS chrome) for Pinterest API Standard Access review.

.USAGE
  .\scripts\record-pinterest-demo.ps1
  # Press 'q' or Ctrl+C in this window when finished!
#>
param(
  [string]$OutFile = (Join-Path (Split-Path -Parent $PSScriptRoot) "pinterest-oauth-demo.mp4"),
  [int]$Framerate = 30
)

$ffmpeg = Get-Command ffmpeg -ErrorAction SilentlyContinue
if (-not $ffmpeg) {
  Write-Error "ffmpeg not found on PATH. Install it via: winget install Gyan.FFmpeg"
  exit 1
}

Write-Host ""
Write-Host "=== Streamochi Pinterest OAuth Demo Recorder ===" -ForegroundColor Cyan
Write-Host "Output : $OutFile"
Write-Host "Tip    : Open Chrome/Edge to https://streamochi.com/admin/pinterest.html first."
Write-Host "         Ensure the URL bar and Streamochi logo are visible."
Write-Host "Stop   : Press 'q' inside this terminal window when done."
Write-Host ""

for ($i = 3; $i -ge 1; $i--) {
  Write-Host "Starting full-screen capture in $i..." -ForegroundColor Yellow
  Start-Sleep -Seconds 1
}

Write-Host "RECORDING NOW! (Press 'q' to stop cleanly)" -ForegroundColor Green

& $ffmpeg.Source `
  -y `
  -f gdigrab `
  -framerate $Framerate `
  -draw_mouse 1 `
  -i desktop `
  -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" `
  -c:v libx264 `
  -preset fast `
  -crf 23 `
  -pix_fmt yuv420p `
  -movflags +faststart `
  $OutFile

if (Test-Path $OutFile) {
  $mb = [math]::Round((Get-Item $OutFile).Length / 1MB, 2)
  Write-Host ""
  Write-Host "Saved: $OutFile ($mb MB)" -ForegroundColor Green
  Write-Host "Upload this MP4 to Pinterest Developer Portal -> Standard Access -> Video Submission."
}
