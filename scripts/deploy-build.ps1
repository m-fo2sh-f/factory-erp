param(
    [string]$RepoRoot  = (Split-Path -Parent $PSScriptRoot),
    [string]$TargetDir = "C:\tantawi\frontend-dist"
)

$ErrorActionPreference = "Stop"
$FrontendDir = Join-Path $RepoRoot "frontend"
$DistDir     = Join-Path $FrontendDir "dist"

Write-Host "Building React frontend in $FrontendDir ..."
Push-Location $FrontendDir
try {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) {
        throw "Frontend build failed (exit code $LASTEXITCODE). Live directory was NOT modified."
    }
} finally {
    Pop-Location
}

if (-not (Test-Path (Join-Path $DistDir "index.html"))) {
    throw "Build output missing index.html at $DistDir"
}

$StagingDir = "$TargetDir.__staging"
if (Test-Path $StagingDir) { Remove-Item -Path $StagingDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $StagingDir | Out-Null
Copy-Item -Path (Join-Path $DistDir "*") -Destination $StagingDir -Recurse -Force

if (Test-Path $TargetDir) { Remove-Item -Path $TargetDir -Recurse -Force }
Move-Item -Path $StagingDir -Destination $TargetDir

Write-Host "Deployed React build cleanly to $TargetDir" -ForegroundColor Green
