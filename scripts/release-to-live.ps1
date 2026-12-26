# Al-Tantawy Factory ERP — Atomic Staging Release-to-Live with Full Rollback & Pre-Backup Recovery
param(
    [string]$RepoRoot      = (Split-Path -Parent $PSScriptRoot),
    [string]$LiveRoot      = "C:\tantawi",
    [string]$BackupRoot    = "C:\TantawiBackups",
    [string]$RollbackTo    = "",
    [string[]]$ServiceNames = @("TantawiPHP", "TantawiWeb"),
    [string[]]$HealthUrls   = @("http://127.0.0.1/up", "http://127.0.0.1/api/v1/factories"),
    [switch]$SkipBackup,
    [switch]$SkipBuild,
    [switch]$AllowDevBackup,
    [switch]$AutoRestoreDbOnMigrationFailure,
    [ValidateSet("", "sync", "migrate", "health", "reconcile")]
    [string]$SimulateFailStage = ""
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

function Get-DirectoryManifest([string]$RootDir) {
    $manifest = [ordered]@{}
    if (-not (Test-Path $RootDir)) { return $manifest }
    $base = (Resolve-Path $RootDir).Path.TrimEnd('\')
    Get-ChildItem -Path $RootDir -Recurse -File | Sort-Object FullName | ForEach-Object {
        $rel = $_.FullName.Substring($base.Length).TrimStart('\')
        $hash = (Get-FileHash -Path $_.FullName -Algorithm SHA256).Hash
        $manifest[$rel] = $hash
    }
    return $manifest
}

function Assert-ManifestMatch([string]$TargetRoot, $ExpectedManifest, [string]$Label) {
    foreach ($entry in $ExpectedManifest.GetEnumerator()) {
        $full = Join-Path $TargetRoot $entry.Key
        if (-not (Test-Path $full)) {
            throw "فشل تحقق البصمة ($Label): الملف مفقود -> $($entry.Key)"
        }
        $actual = (Get-FileHash -Path $full -Algorithm SHA256).Hash
        if ($actual -ne $entry.Value) {
            throw "فشل تحقق البصمة ($Label): اختلاف محتوى -> $($entry.Key)"
        }
    }
}

function Stop-TantawiServices {
    $reversed = [string[]]$ServiceNames.Clone()
    [Array]::Reverse($reversed)
    foreach ($svcName in $reversed) {
        $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue
        if ($svc -and $svc.Status -eq "Running") {
            Stop-Service -Name $svcName -Force
        }
    }
}

function Start-TantawiServices {
    foreach ($svcName in $ServiceNames) {
        $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue
        if ($svc -and $svc.Status -ne "Running") {
            Start-Service -Name $svcName
        }
    }
    if ($ServiceNames.Count -gt 0) {
        Start-Sleep -Seconds 2
    }
}

function Assert-Health([string[]]$Urls = $HealthUrls) {
    foreach ($url in $Urls) {
        $res = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 10
        if ($res.StatusCode -ne 200) { throw "Health check failed for $url : HTTP $($res.StatusCode)" }
    }
    Write-Host "Health checks PASSED ($($Urls -join ', '))" -ForegroundColor Green
}

function Restore-FullSnapshot([string]$SnapshotDir) {
    Write-Host "جاري التراجع الكامل (كود + public + artisan + composer + VERSION + RELEASE.json) من: $SnapshotDir ..." -ForegroundColor Yellow
    foreach ($sub in @("backend\app", "backend\routes", "backend\config", "backend\database", "backend\bootstrap", "backend\public", "frontend-dist", "deploy")) {
        $src = Join-Path $SnapshotDir $sub
        if (Test-Path $src) {
            Invoke-RobocopyChecked $src (Join-Path $LiveRoot $sub)
        }
    }
    foreach ($bf in @("artisan", "composer.json", "composer.lock")) {
        $srcFile = Join-Path $SnapshotDir "backend\$bf"
        if (Test-Path $srcFile) {
            Copy-Item -Path $srcFile -Destination (Join-Path $LiveRoot "backend\$bf") -Force
        }
    }
    $rbScripts = Join-Path $SnapshotDir "scripts"
    if (Test-Path $rbScripts) {
        Invoke-RobocopyChecked $rbScripts (Join-Path $LiveRoot "scripts") @("/XF", "backup-config.ps1", "enable-remote-ready.ps1")
    }
    $rbMetaFile = Join-Path $SnapshotDir "SNAPSHOT_META.json"
    if (Test-Path $rbMetaFile) {
        $meta = Get-Content -Path $rbMetaFile -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($meta.created_dirs) {
            foreach ($dirRel in $meta.created_dirs) {
                $fullDir = Join-Path $LiveRoot $dirRel
                if (Test-Path $fullDir) { Remove-Item -Path $fullDir -Recurse -Force -ErrorAction SilentlyContinue }
            }
        }
        if ($meta.had_version -and (Test-Path (Join-Path $SnapshotDir "VERSION"))) {
            Copy-Item -Path (Join-Path $SnapshotDir "VERSION") -Destination (Join-Path $LiveRoot "VERSION") -Force
        } elseif (-not $meta.had_version -and (Test-Path (Join-Path $LiveRoot "VERSION"))) {
            Remove-Item -Path (Join-Path $LiveRoot "VERSION") -Force -ErrorAction SilentlyContinue
        }
        if ($meta.had_release_json -and (Test-Path (Join-Path $SnapshotDir "RELEASE.json"))) {
            Copy-Item -Path (Join-Path $SnapshotDir "RELEASE.json") -Destination (Join-Path $LiveRoot "RELEASE.json") -Force
        } elseif (-not $meta.had_release_json -and (Test-Path (Join-Path $LiveRoot "RELEASE.json"))) {
            Remove-Item -Path (Join-Path $LiveRoot "RELEASE.json") -Force -ErrorAction SilentlyContinue
        }
    }
    $artisan = Join-Path $LiveRoot "backend\artisan"
    if (Test-Path $artisan) {
        $phpExe = Find-PhpExe
        & $phpExe $artisan optimize:clear | Out-Null
    }
}

if ($RollbackTo -ne "") {
    if (-not (Test-Path $RollbackTo)) { throw "مجلد الرجوع غير موجود: $RollbackTo" }
    $MaintenanceFlag = Join-Path $LiveRoot "MAINTENANCE.flag"
    "Manual rollback at $(Get-Date -Format o)" | Set-Content -Path $MaintenanceFlag -Encoding UTF8
    Stop-TantawiServices
    Restore-FullSnapshot $RollbackTo
    Start-TantawiServices
    Assert-Health
    Remove-Item -Path $MaintenanceFlag -Force -ErrorAction SilentlyContinue
    Write-Host "تم الرجوع الكامل بنجاح إلى $RollbackTo" -ForegroundColor Green
    exit 0
}

$Version = if (Test-Path (Join-Path $RepoRoot "VERSION")) {
    (Get-Content (Join-Path $RepoRoot "VERSION") -Raw).Trim()
} else { "1.3.0" }
$Stamp = "$(Get-Date -Format 'yyyy-MM-dd_HHmmss')_$PID"
$StageDir = Join-Path $BackupRoot "releases\staging_${Version}_${Stamp}"
$RollbackDir = Join-Path $BackupRoot "releases\rollback_${Version}_${Stamp}"
$ReleaseFile = Join-Path $LiveRoot "RELEASE.json"
$MaintenanceFlag = Join-Path $LiveRoot "MAINTENANCE.flag"
$syncStarted = $false
$migrationStarted = $false
$preBackupArchive = $null
$stopAttempted = $false
$servicesStopped = $false

Write-Host "=== إطلاق ذري لإصدار Tantawi ERP v$Version إلى $LiveRoot ===" -ForegroundColor Cyan

# Require elevated Admin if any configured service exists on this host
foreach ($svcName in $ServiceNames) {
    if (Get-Service -Name $svcName -ErrorAction SilentlyContinue) {
        $isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
        if (-not $isAdmin) {
            throw "يتطلب النشر الكامل (إيقاف/إعادة تشغيل الخدمات وإصدار RELEASE.json) تشغيل PowerShell بصلاحية Administrator."
        }
        break
    }
}

# 1. Pre-release encrypted backup (record exact archive path for DB rollback!)
if (-not $SkipBackup) {
    $backupScript = Join-Path $RepoRoot "scripts\backup-tantawi.ps1"
    Write-Host "1/8 أخذ نسخة احتياطية مشفرة قبل التحديث..."
    $bkArgs = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $backupScript, "-AppRoot", $LiveRoot, "-BackupRoot", $BackupRoot)
    if ($AllowDevBackup) { $bkArgs += "-AllowWeakPasswordForDev" }
    & powershell @bkArgs
    if ($LASTEXITCODE -ne 0) {
        throw "فشل الباك أب قبل النشر — تم إلغاء التحديث لحماية البيانات."
    }
    $bkStatusFile = Join-Path $BackupRoot "backup-status.json"
    if (Test-Path $bkStatusFile) {
        $bkSt = Get-Content -Path $bkStatusFile -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($bkSt.archive_file) {
            $preBackupArchive = Join-Path $BackupRoot ("db\" + $bkSt.archive_file)
        }
    }
}

# 2. Save FULL rollback snapshot (including VERSION, RELEASE.json & metadata)
Write-Host "2/8 حفظ نقطة رجوع كاملة في $RollbackDir ..."
New-Item -ItemType Directory -Force -Path $RollbackDir | Out-Null
$createdDirs = @()
foreach ($sub in @("backend\app", "backend\routes", "backend\config", "backend\database", "backend\bootstrap", "backend\public", "frontend-dist", "deploy")) {
    $src = Join-Path $LiveRoot $sub
    if (Test-Path $src) {
        Invoke-RobocopyChecked $src (Join-Path $RollbackDir $sub)
    } else {
        $createdDirs += $sub
    }
}
foreach ($bf in @("artisan", "composer.json", "composer.lock")) {
    $srcFile = Join-Path $LiveRoot "backend\$bf"
    if (Test-Path $srcFile) {
        New-Item -ItemType Directory -Force -Path (Join-Path $RollbackDir "backend") | Out-Null
        Copy-Item -Path $srcFile -Destination (Join-Path $RollbackDir "backend\$bf") -Force
    }
}
if (Test-Path (Join-Path $LiveRoot "scripts")) {
    Invoke-RobocopyChecked (Join-Path $LiveRoot "scripts") (Join-Path $RollbackDir "scripts") @("/XF", "backup-config.ps1", "enable-remote-ready.ps1")
}
$hadVersion = Test-Path (Join-Path $LiveRoot "VERSION")
$hadReleaseJson = Test-Path $ReleaseFile
if ($hadVersion) { Copy-Item -Path (Join-Path $LiveRoot "VERSION") -Destination (Join-Path $RollbackDir "VERSION") -Force }
if ($hadReleaseJson) { Copy-Item -Path $ReleaseFile -Destination (Join-Path $RollbackDir "RELEASE.json") -Force }
@{
    captured_at        = (Get-Date).ToString("o")
    had_version        = $hadVersion
    had_release_json   = $hadReleaseJson
    created_dirs       = $createdDirs
    pre_backup_archive = $preBackupArchive
} | ConvertTo-Json | Set-Content -Path (Join-Path $RollbackDir "SNAPSHOT_META.json") -Encoding UTF8

# 3. Build React frontend (skip only in isolated drill without frontend toolchain)
if (-not $SkipBuild) {
    Write-Host "3/8 بناء واجهة React..."
    Push-Location (Join-Path $RepoRoot "frontend")
    try {
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw "فشل بناء React" }
    } finally {
        Pop-Location
    }
}

# 4. Stage ALL release artifacts & verify SHA-256 manifest BEFORE touching live or stopping services!
Write-Host "4/8 تجهيز منطقة Staging والتحقق من بصمات SHA-256..."
New-Item -ItemType Directory -Force -Path $StageDir | Out-Null
foreach ($sub in @("app", "routes", "config", "database", "bootstrap", "public")) {
    $src = Join-Path $RepoRoot "backend\$sub"
    if (Test-Path $src) { Invoke-RobocopyChecked $src (Join-Path $StageDir "backend\$sub") @("/XD", "cache") }
}
foreach ($bf in @("artisan", "composer.json", "composer.lock")) {
    $srcFile = Join-Path $RepoRoot "backend\$bf"
    if (Test-Path $srcFile) {
        New-Item -ItemType Directory -Force -Path (Join-Path $StageDir "backend") | Out-Null
        Copy-Item -Path $srcFile -Destination (Join-Path $StageDir "backend\$bf") -Force
    }
}
if (Test-Path (Join-Path $RepoRoot "VERSION")) {
    Copy-Item -Path (Join-Path $RepoRoot "VERSION") -Destination (Join-Path $StageDir "VERSION") -Force
}
if (Test-Path (Join-Path $RepoRoot "frontend\dist")) {
    Invoke-RobocopyChecked (Join-Path $RepoRoot "frontend\dist") (Join-Path $StageDir "frontend-dist")
}
if (Test-Path (Join-Path $RepoRoot "deploy")) {
    Invoke-RobocopyChecked (Join-Path $RepoRoot "deploy") (Join-Path $StageDir "deploy")
}
if (Test-Path (Join-Path $RepoRoot "scripts")) {
    Invoke-RobocopyChecked (Join-Path $RepoRoot "scripts") (Join-Path $StageDir "scripts") @("/XF", "backup-config.ps1", "enable-remote-ready.ps1")
}
    # Require ALL mandatory release artifacts in staging (fail-closed if frontend/dist or backend missing!)
    $requiredStagePaths = @(
        "backend\app",
        "backend\routes",
        "backend\config",
        "backend\database",
        "backend\bootstrap",
        "frontend-dist\index.html",
        "VERSION"
    )
    foreach ($reqPath in $requiredStagePaths) {
        if (-not (Test-Path (Join-Path $StageDir $reqPath))) {
            throw "Staging ناقص — ملف أو مجلد إلزامي مفقود: $reqPath (تم إلغاء النشر قبل لمس الإنتاج)"
        }
    }
    $stageManifest = Get-DirectoryManifest $StageDir
$stageManifest | ConvertTo-Json | Set-Content -Path (Join-Path $StageDir "STAGING_MANIFEST.json") -Encoding UTF8
Assert-ManifestMatch $StageDir $stageManifest "staging"
Write-Host "Staging verified ($($stageManifest.Count) files hashed)." -ForegroundColor Green

try {
    # 5. Enter maintenance window & stop services BEFORE swapping a single live file
    Write-Host "5/8 فتح نافذة صيانة وإيقاف الخدمات مؤقتاً..."
    "Deploying v$Version at $(Get-Date -Format o)" | Set-Content -Path $MaintenanceFlag -Encoding UTF8
    $stopAttempted = $true
    Stop-TantawiServices
    $servicesStopped = $true

    # 6. Swap verified staging files into live (set $syncStarted BEFORE first copy!)
    Write-Host "6/8 تبديل الملفات من Staging إلى $LiveRoot والتحقق من البصمات..."
    $syncStarted = $true
    foreach ($sub in @("backend\app", "backend\routes", "backend\config", "backend\database", "backend\bootstrap", "backend\public", "frontend-dist", "deploy")) {
        $src = Join-Path $StageDir $sub
        if (Test-Path $src) {
            $extra = if ($sub -eq "backend\bootstrap") { @("/XD", "cache") } else { @() }
            Invoke-RobocopyChecked $src (Join-Path $LiveRoot $sub) $extra
            if ($SimulateFailStage -eq "sync" -and $sub -eq "frontend-dist") {
                throw "Simulated mid-sync failure after partial live copy!"
            }
        }
    }
    foreach ($bf in @("artisan", "composer.json", "composer.lock")) {
        $srcFile = Join-Path $StageDir "backend\$bf"
        if (Test-Path $srcFile) {
            Copy-Item -Path $srcFile -Destination (Join-Path $LiveRoot "backend\$bf") -Force
        }
    }
    if (Test-Path (Join-Path $StageDir "scripts")) {
        Invoke-RobocopyChecked (Join-Path $StageDir "scripts") (Join-Path $LiveRoot "scripts") @("/XF", "backup-config.ps1", "enable-remote-ready.ps1")
    }
    if (Test-Path (Join-Path $StageDir "VERSION")) {
        Copy-Item -Path (Join-Path $StageDir "VERSION") -Destination (Join-Path $LiveRoot "VERSION") -Force
    }
    Assert-ManifestMatch $LiveRoot $stageManifest "live-post-sync"

    # 7. Migrations + cache clear + start services
    Write-Host "7/8 تطبيق Migrations وتنظيف الكاش وتشغيل الخدمات..."
    $bootstrapCache = Join-Path $LiveRoot "backend\bootstrap\cache"
    if (-not (Test-Path $bootstrapCache)) { New-Item -ItemType Directory -Force -Path $bootstrapCache | Out-Null }
    $artisan = Join-Path $LiveRoot "backend\artisan"
    if (Test-Path $artisan) {
        $phpExe = Find-PhpExe
        & $phpExe $artisan optimize:clear
        if ($LASTEXITCODE -ne 0) { throw "فشل optimize:clear" }
        $migrationStarted = $true
        if ($SimulateFailStage -eq "migrate") {
            throw "Simulated migration failure mid-execution!"
        }
        & $phpExe $artisan factories:migrate
        if ($LASTEXITCODE -ne 0) { throw "فشل factories:migrate" }
    } elseif ($SimulateFailStage -eq "migrate") {
        $migrationStarted = $true
        throw "Simulated migration failure mid-execution!"
    }
    Start-TantawiServices
    $servicesStopped = $false

    # 8. Internal health (/up exempt from maintenance) & reconciliation BEFORE atomic RELEASE.json
    Write-Host "8/8 فحص الصحة والمطابقة..."
    if ($SimulateFailStage -eq "health") { throw "Simulated health check failure!" }
    Assert-Health @($HealthUrls[0])
    if ($SimulateFailStage -eq "reconcile") { throw "Simulated reconcile failure!" }
    if (Test-Path $artisan) {
        $phpExe = Find-PhpExe
        & $phpExe $artisan factories:reconcile
        if ($LASTEXITCODE -ne 0) { throw "فشل factories:reconcile بعد النشر" }
    }

    $tmpRelease = "$ReleaseFile.tmp"
    @{
        version            = $Version
        deployed_at        = (Get-Date).ToString("o")
        rollback_dir       = $RollbackDir
        pre_backup_archive = $preBackupArchive
        file_count         = $stageManifest.Count
        health_ok          = $true
        reconcile_ok       = $true
    } | ConvertTo-Json | Set-Content -Path $tmpRelease -Encoding UTF8
    Move-Item -Path $tmpRelease -Destination $ReleaseFile -Force

    Remove-Item -Path $MaintenanceFlag -Force -ErrorAction SilentlyContinue
    if ($HealthUrls.Count -gt 1) {
        Assert-Health @($HealthUrls[1..($HealthUrls.Count - 1)])
    }
    Write-Host "تم إطلاق الإصدار v$Version بنجاح كامل وكتابة RELEASE.json!" -ForegroundColor Green
} catch {
    Write-Host "فشل النشر: $($_.Exception.Message)" -ForegroundColor Red
    if ($syncStarted) {
        Write-Host "بدء التراجع الكامل (كود + VERSION + RELEASE.json)..." -ForegroundColor Yellow
        try {
            Stop-TantawiServices
            Restore-FullSnapshot $RollbackDir
        } catch {
            Write-Host "فشل التراجع التلقائي — تبقى الخدمات متوقفة وMAINTENANCE.flag نشطاً: $($_.Exception.Message)" -ForegroundColor Red
            exit 1
        }
    }

    if ($migrationStarted) {
        if ($AutoRestoreDbOnMigrationFailure -and $preBackupArchive -and (Test-Path $preBackupArchive)) {
            Write-Host "بدء استعادة قاعدة البيانات تلقائياً من $preBackupArchive ..." -ForegroundColor Yellow
            $restoreScript = Join-Path $PSScriptRoot "restore-tantawi.ps1"
            & powershell -NoProfile -ExecutionPolicy Bypass -File $restoreScript -ArchivePath $preBackupArchive -AppRoot $LiveRoot -OverwriteProduction -ConfirmPhrase "RESTORE-PRODUCTION"
            if ($LASTEXITCODE -ne 0) {
                Write-Host "فشلت استعادة قاعدة البيانات — تبقى الخدمات متوقفة وMAINTENANCE.flag نشطاً!" -ForegroundColor Red
                exit 1
            }
            Start-TantawiServices
            Remove-Item -Path $MaintenanceFlag -Force -ErrorAction SilentlyContinue
        } else {
            Write-Host "حماية الإنتاج: بدأت مرحلة Migrations ثم فشلت — تم إبقاء MAINTENANCE.flag والخدمات متوقفة منعاً للعمل على قاعدة بيانات غير متسقة. استعد من: $preBackupArchive" -ForegroundColor Red
            exit 1
        }
    } elseif ($stopAttempted -and -not $servicesStopped) {
        Write-Host "حماية الإنتاج: تعذر إيقاف كافة الخدمات بأمان — تم إبقاء MAINTENANCE.flag نشطاً منعاً لكتابة بيانات على حالة جزئية." -ForegroundColor Red
        exit 1
    } else {
        if ($servicesStopped -or $syncStarted) { Start-TantawiServices }
        Remove-Item -Path $MaintenanceFlag -Force -ErrorAction SilentlyContinue
    }
    exit 1
} finally {
    if (Test-Path $StageDir) { Remove-Item -Path $StageDir -Recurse -Force -ErrorAction SilentlyContinue }
}
