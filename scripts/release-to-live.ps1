# Al-Tantawy Factory ERP — Maintenance-Window Release-to-Live with Automatic Code Rollback & Atomic RELEASE.json
param(
    [string]$RepoRoot      = (Split-Path -Parent $PSScriptRoot),
    [string]$LiveRoot      = "C:\tantawi",
    [string]$BackupRoot    = "C:\TantawiBackups",
    [string]$RollbackTo    = "",
    [switch]$SkipBackup,
    [switch]$AllowDevBackup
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

function Stop-TantawiServices {
    foreach ($svcName in @("TantawiWeb", "TantawiPHP")) {
        $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue
        if ($svc -and $svc.Status -eq "Running") {
            Stop-Service -Name $svcName -Force
        }
    }
}

function Start-TantawiServices {
    foreach ($svcName in @("TantawiPHP", "TantawiWeb")) {
        $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue
        if ($svc -and $svc.Status -ne "Running") {
            Start-Service -Name $svcName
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

function Restore-CodeSnapshot([string]$SnapshotDir) {
    Write-Host "جاري التراجع التلقائي للكود من: $SnapshotDir ..." -ForegroundColor Yellow
    foreach ($sub in @("backend\app", "backend\routes", "backend\config", "backend\database", "backend\bootstrap", "frontend-dist", "deploy")) {
        $src = Join-Path $SnapshotDir $sub
        if (Test-Path $src) {
            Invoke-RobocopyChecked $src (Join-Path $LiveRoot $sub)
        }
    }
    $rbScripts = Join-Path $SnapshotDir "scripts"
    if (Test-Path $rbScripts) {
        Invoke-RobocopyChecked $rbScripts (Join-Path $LiveRoot "scripts") @("/XF", "backup-config.ps1", "enable-remote-ready.ps1")
    }
    $phpExe = Find-PhpExe
    & $phpExe (Join-Path $LiveRoot "backend\artisan") optimize:clear | Out-Null
    Start-TantawiServices
}

if ($RollbackTo -ne "") {
    if (-not (Test-Path $RollbackTo)) { throw "مجلد الرجوع غير موجود: $RollbackTo" }
    Stop-TantawiServices
    Restore-CodeSnapshot $RollbackTo
    Assert-Health
    Write-Host "تم الرجوع بنجاح إلى $RollbackTo" -ForegroundColor Green
    exit 0
}

$Version = if (Test-Path (Join-Path $RepoRoot "VERSION")) {
    (Get-Content (Join-Path $RepoRoot "VERSION") -Raw).Trim()
} else { "1.2.0" }
$Stamp = Get-Date -Format "yyyy-MM-dd_HHmmss"
$RollbackDir = Join-Path $BackupRoot "releases\rollback_${Version}_${Stamp}"
$ReleaseFile = Join-Path $LiveRoot "RELEASE.json"
$MaintenanceFlag = Join-Path $LiveRoot "MAINTENANCE.flag"
$codeSynced = $false

Write-Host "=== إطلاق إصدار Tantawi ERP v$Version إلى $LiveRoot ===" -ForegroundColor Cyan

# Require elevated Admin ONLY if services exist and cannot be controlled
$phpSvc = Get-Service -Name "TantawiPHP" -ErrorAction SilentlyContinue
if ($phpSvc) {
    $isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    if (-not $isAdmin) {
        throw "يتطلب النشر الكامل (إيقاف/إعادة تشغيل الخدمات وإصدار RELEASE.json) تشغيل PowerShell بصلاحية Administrator."
    }
}

# 1. Pre-release encrypted backup
if (-not $SkipBackup) {
    $backupScript = Join-Path $RepoRoot "scripts\backup-tantawi.ps1"
    Write-Host "1/7 أخذ نسخة احتياطية قبل التحديث..."
    $bkArgs = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $backupScript, "-AppRoot", $LiveRoot, "-BackupRoot", $BackupRoot)
    if ($AllowDevBackup) { $bkArgs += "-AllowWeakPasswordForDev" }
    & powershell @bkArgs
    if ($LASTEXITCODE -ne 0) {
        throw "فشل الباك أب قبل النشر — تم إلغاء التحديث لحماية البيانات."
    }
}

# 2. Save rollback snapshot of live code
Write-Host "2/7 حفظ نقطة رجوع للكود الحالي في $RollbackDir ..."
New-Item -ItemType Directory -Force -Path $RollbackDir | Out-Null
foreach ($sub in @("backend\app", "backend\routes", "backend\config", "backend\database", "backend\bootstrap", "frontend-dist", "deploy")) {
    $src = Join-Path $LiveRoot $sub
    if (Test-Path $src) {
        Invoke-RobocopyChecked $src (Join-Path $RollbackDir $sub)
    }
}
Invoke-RobocopyChecked (Join-Path $LiveRoot "scripts") (Join-Path $RollbackDir "scripts") @("/XF", "backup-config.ps1", "enable-remote-ready.ps1")

# 3. Build React frontend (via npm.cmd to avoid PS1 wrapper bugs)
Write-Host "3/7 بناء واجهة React..."
Push-Location (Join-Path $RepoRoot "frontend")
try {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw "فشل بناء React" }
} finally {
    Pop-Location
}

try {
    # 4. Enter maintenance window (stop web/php cleanly before syncing & migrating)
    Write-Host "4/7 فتح نافذة صيانة وإيقاف الخدمات مؤقتاً..."
    "Deploying v$Version at $(Get-Date -Format o)" | Set-Content -Path $MaintenanceFlag -Encoding UTF8
    Stop-TantawiServices

    # 5. Sync code atomically (preserving .env, storage, vendor, live-only configs)
    Write-Host "5/7 مزامنة الملفات إلى $LiveRoot ..."
    foreach ($sub in @("app", "routes", "config", "database", "bootstrap")) {
        Invoke-RobocopyChecked (Join-Path $RepoRoot "backend\$sub") (Join-Path $LiveRoot "backend\$sub") @("/XD", "cache")
    }
    Copy-Item -Path (Join-Path $RepoRoot "VERSION") -Destination (Join-Path $LiveRoot "VERSION") -Force
    Invoke-RobocopyChecked (Join-Path $RepoRoot "frontend\dist") (Join-Path $LiveRoot "frontend-dist")
    Invoke-RobocopyChecked (Join-Path $RepoRoot "deploy") (Join-Path $LiveRoot "deploy")
    Invoke-RobocopyChecked (Join-Path $RepoRoot "scripts") (Join-Path $LiveRoot "scripts") @("/XF", "backup-config.ps1", "enable-remote-ready.ps1")
    $codeSynced = $true

    # 6. Migrations + cache clear + start services
    Write-Host "6/7 تطبيق Migrations وتنظيف الكاش وتشغيل الخدمات..."
    $phpExe = Find-PhpExe
    $artisan = Join-Path $LiveRoot "backend\artisan"
    & $phpExe $artisan optimize:clear
    if ($LASTEXITCODE -ne 0) { throw "فشل optimize:clear" }
    & $phpExe $artisan factories:migrate
    if ($LASTEXITCODE -ne 0) { throw "فشل factories:migrate" }
    Start-TantawiServices

    # 7. Health checks & reconciliation BEFORE writing atomic RELEASE.json
    Write-Host "7/7 فحص الصحة والمطابقة..."
    Assert-Health
    & $phpExe $artisan factories:reconcile
    if ($LASTEXITCODE -ne 0) { throw "فشل factories:reconcile بعد النشر" }

    $tmpRelease = "$ReleaseFile.tmp"
    @{
        version      = $Version
        deployed_at  = (Get-Date).ToString("o")
        rollback_dir = $RollbackDir
        health_ok    = $true
        reconcile_ok = $true
    } | ConvertTo-Json | Set-Content -Path $tmpRelease -Encoding UTF8
    Move-Item -Path $tmpRelease -Destination $ReleaseFile -Force

    if (Test-Path $MaintenanceFlag) { Remove-Item -Path $MaintenanceFlag -Force -ErrorAction SilentlyContinue }
    Write-Host "تم إطلاق الإصدار v$Version بنجاح كامل وكتابة RELEASE.json!" -ForegroundColor Green
} catch {
    Write-Host "فشل النشر: $($_.Exception.Message)" -ForegroundColor Red
    if ($codeSynced) {
        Write-Host "بدء التراجع التلقائي للكود..." -ForegroundColor Yellow
        try {
            Restore-CodeSnapshot $RollbackDir
            Write-Host "تم التراجع التلقائي للكود. تحذير: إذا كانت Migration قد طُبّقت جزئياً فاستعد قاعدة البيانات من أحدث باك أب قبلي عبر restore-tantawi.ps1!" -ForegroundColor Yellow
        } catch {
            Write-Host "فشل التراجع التلقائي أيضاً: $($_.Exception.Message)" -ForegroundColor Red
        }
    } else {
        Start-TantawiServices
    }
    if (Test-Path $MaintenanceFlag) { Remove-Item -Path $MaintenanceFlag -Force -ErrorAction SilentlyContinue }
    exit 1
}
