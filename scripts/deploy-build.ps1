$ErrorActionPreference = "Stop"
$Root = "C:\Users\Mohamed\Desktop\tantawi"
$FrontendDir = Join-Path $Root "frontend"
$BackendAppDir = Join-Path $Root "backend\public\app"

Write-Host "Building React frontend..."
Push-Location $FrontendDir
npm run build
Pop-Location

if (Test-Path $BackendAppDir) {
  Remove-Item -Path $BackendAppDir -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $BackendAppDir | Out-Null
Copy-Item -Path (Join-Path $FrontendDir "dist\*") -Destination $BackendAppDir -Recurse -Force

Write-Host "Deployed React build to $BackendAppDir"
Write-Host "Make sure Vite base path matches '/app/' or serve backend/public/app directly via Apache/Nginx."
