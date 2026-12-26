# Al-Tantawy Factory ERP — Versioned Release-to-Live with Pre-Backup, Migrations, Health Check & Rollback
param(
    [string]$RepoRoot   = (Split-Path -Parent $PSScriptRoot),
    [string]$LiveRoot   = "C:\tantawi",
    [string]$BackupRoot = "C:\TantawiBackups",
    [string]$RollbackTo = "",
    [switch]$SkipBackup
)

$ErrorActionPreference = "Stop"

function Find-PhpExe {
    $p = Join-Path $LiveRoot "runtime\php\php.exe"
    if (Test-Path $p) { return $p }
    $cmd = Get-Command php -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    throw "لم يتم العثور على php.exe"
}

function Invoke-RobocopyChecked([string]$Src, [string]$Dst, [string[]]$ExtraArgs = @()) {
    New-Item -ItemType Directory -Force -Path $Dst | Out-Null
    $args = @($Src, $Dst, "/MIR", "/NFL", "/NDL", "/NJH", "/NJS", "/NP") + $ExtraArgs
    & robocopy @args | Out-Null
    if ($LASTEXITCODE -ge 8) {
        throw "فشلت مزامنة $Src -> $Dst (robocopy exit code $LASTEXITCODE)"
    }
}

function Restart-TantawiServices {
    foreach ($svcName in @("TantawiPHP", "TantawiWeb")) {
        $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue
        if ($svc) {
            Restart-Service -Name $svcName -Force
        }
    }
    Start-Sleep -Seconds 2
}

function Assert-Health {
    $up = Invoke-WebRequest -Uri "http://127.0.0.1/up" -UseBasicParsing -TimeoutSec 10
    if ($up.StatusCode -ne 200) { throw "Health check /up failed: $($up.StatusCode)" }
    $factories = Invoke-WebRequest -Uri "http://127.0.0.1/api/v1/factories" -UseBasicParsing -TimeoutSec 10
    if ($factories.StatusCode -ne 200) { throw "Health check /api/v1/factories failed: $($factories.StatusCode)" }
    Write-Host "Health checks PASSED (/up=200, /api/v1/factories=200)" -ForegroundColor Green
}

if ($RollbackTo -ne "") {
    if (-not (Test-Path $RollbackTo)) { throw "مجلد الرجوع غير موجود: $RollbackTo" }
    Write-Host "جاري الرجوع إلى النسخة: $RollbackTo ..." -ForegroundColor Yellow
    foreach ($sub in @("backend\app", "backend\routes", "backend\config", "backend\database", "backend\bootstrap", "frontend-dist", "deploy")) {
        $src = Join-Path $RollbackTo $sub
        if (Test-Path $src) {
            Invoke-RobocopyChecked $src (Join-Path $LiveRoot $sub)
        }
    }
    $rbScripts = Join-Path $RollbackTo "scripts"
    if (Test-Path $rbScripts) {
        Invoke-RobocopyChecked $rbScripts (Join-Path $LiveRoot "scripts") @("/XF", "backup-config.ps1", "enable-remote-ready.ps1")
    }
    $phpExe = Find-PhpExe
    & $phpExe (Join-Path $LiveRoot "backend\artisan") optimize:clear | Out-Null
    Restart-TantawiServices
    Assert-Health
    Write-Host "تم الرجوع بنجاح إلى $RollbackTo" -ForegroundColor Green
    exit 0
}

$Version = if (Test-Path (Join-Path $RepoRoot "VERSION")) {
    (Get-Content (Join-Path $RepoRoot "VERSION") -Raw).Trim()
} else { "1.1.0" }
$Stamp = Get-Date -Format "yyyy-MM-dd_HHmmss"
$RollbackDir = Join-Path $BackupRoot "releases\rollback_${Version}_${Stamp}"

Write-Host "=== إطلاق إصدار Tantawi ERP v$Version إلى $LiveRoot ===" -ForegroundColor Cyan

# 1. Pre-release encrypted backup
if (-not $SkipBackup) {
    $backupScript = Join-Path $LiveRoot "scripts\backup-tantawi.ps1"
    if (-not (Test-Path $backupScript)) { $backupScript = Join-Path $RepoRoot "scripts\backup-tantawi.ps1" }
    Write-Host "1/6 أخذ نسخة احتياطية قبل التحديث..."
    & powershell -NoProfile -ExecutionPolicy Bypass -File $backupScript -AppRoot $LiveRoot -BackupRoot $BackupRoot
    if ($LASTEXITCODE -ne 0) {
        throw "فشل الباك أب قبل النشر — تم إلغاء التحديث لحماية البيانات."
    }
}

# 2. Save rollback snapshot of live code (never touches .env or storage or backup-config.ps1)
Write-Host "2/6 حفظ نقطة رجوع للكود الحالي في $RollbackDir ..."
New-Item -ItemType Directory -Force -Path $RollbackDir | Out-Null
foreach ($sub in @("backend\app", "backend\routes", "backend\config", "backend\database", "backend\bootstrap", "frontend-dist", "deploy")) {
    $src = Join-Path $LiveRoot $sub
    if (Test-Path $src) {
        Invoke-RobocopyChecked $src (Join-Path $RollbackDir $sub)
    }
}
Invoke-RobocopyChecked (Join-Path $LiveRoot "scripts") (Join-Path $RollbackDir "scripts") @("/XF", "backup-config.ps1", "enable-remote-ready.ps1")

# 3. Build React frontend
Write-Host "3/6 بناء واجهة React..."
Push-Location (Join-Path $RepoRoot "frontend")
try {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw "فشل بناء React" }
} finally {
    Pop-Location
}

# 4. Sync backend code, frontend-dist, deploy, scripts, VERSION (preserving .env, storage, vendor, live-only configs)
Write-Host "4/6 مزامنة الملفات إلى $LiveRoot ..."
foreach ($sub in @("app", "routes", "config", "database", "bootstrap")) {
    Invoke-RobocopyChecked (Join-Path $RepoRoot "backend\$sub") (Join-Path $LiveRoot "backend\$sub") @("/XD", "cache")
}
Copy-Item -Path (Join-Path $RepoRoot "VERSION") -Destination (Join-Path $LiveRoot "VERSION") -Force
Invoke-RobocopyChecked (Join-Path $RepoRoot "frontend\dist") (Join-Path $LiveRoot "frontend-dist")
Invoke-RobocopyChecked (Join-Path $RepoRoot "deploy") (Join-Path $LiveRoot "deploy")
Invoke-RobocopyChecked (Join-Path $RepoRoot "scripts") (Join-Path $LiveRoot "scripts") @("/XF", "backup-config.ps1", "enable-remote-ready.ps1")

# 5. Migrate both factory databases & clear caches
Write-Host "5/6 تطبيق Migrations على قاعدتي المصنعين وتنظيف الكاش..."
$phpExe = Find-PhpExe
$artisan = Join-Path $LiveRoot "backend\artisan"
& $phpExe $artisan optimize:clear
if ($LASTEXITCODE -ne 0) { throw "فشل optimize:clear" }
& $phpExe $artisan factories:migrate
if ($LASTEXITCODE -ne 0) { throw "فشل factories:migrate — يمكنك الرجوع باستخدام: -RollbackTo `"$RollbackDir`"" }

# 6. Restart services, run health checks & ledger/stock reconciliation
Write-Host "6/6 إعادة تشغيل الخدمات والتحقق من السلامة..."
Restart-TantawiServices
Assert-Health
& $phpExe $artisan factories:reconcile
if ($LASTEXITCODE -ne 0) {
    throw "فشل factories:reconcile بعد النشر — راجع المخرجات فوراً!"
}

@{
    version      = $Version
    deployed_at  = (Get-Date).ToString("o")
    rollback_dir = $RollbackDir
} | ConvertTo-Json | Set-Content -Path (Join-Path $LiveRoot "RELEASE.json") -Encoding UTF8

Write-Host "تم إطلاق الإصدار v$Version بنجاح تام! نقطة الرجوع: $RollbackDir" -ForegroundColor Green
