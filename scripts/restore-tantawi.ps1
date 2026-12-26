# Al-Tantawy Factory ERP — Strict Fail-Closed Restore Script (DB + Encrypted Photos Archive)
# NEVER restarts services on a partial or failed restore!
# Safe default: requires -RestoreDbSuffix (e.g., _drill). Writes restore-drill-status.json on verified drill success.

param(
    [Parameter(Mandatory = $true)]
    [string]$ArchivePath,
    [string]$PhotosArchivePath   = "",
    [string]$PhotosSource        = "",
    [string]$AppRoot             = "C:\tantawi",
    [string]$BackupRoot          = "C:\TantawiBackups",
    [string]$ConfigFile          = "C:\tantawi\scripts\backup-config.ps1",
    [string]$RestoreDbSuffix     = "",
    [string[]]$ServiceNames      = @("TantawiPHP", "TantawiWeb"),
    [switch]$OverwriteProduction,
    [switch]$AllowNoPhotosOnProduction,
    [string]$ConfirmPhrase       = "",
    [string[]]$HealthUrls        = @("http://127.0.0.1/up", "http://127.0.0.1/api/v1/factories"),
    [ValidateSet("", "second_factory")]
    [string]$SimulateFailStage   = ""
)

$ErrorActionPreference = "Stop"

$DbHost          = "127.0.0.1"
$DbPort          = 3306
$DbUser          = "root"
$DbPassword      = ""
$Databases       = @("tantawi_factory_1", "tantawi_factory_2")
$ArchivePassword = ""

if (Test-Path $ConfigFile) { . $ConfigFile }
if (-not (Test-Path $ArchivePath)) { throw "ملف الباك أب غير موجود: $ArchivePath" }
if ($PhotosArchivePath -ne "" -and -not (Test-Path $PhotosArchivePath)) { throw "أرشيف الصور غير موجود: $PhotosArchivePath" }
if ($PhotosSource -ne "" -and -not (Test-Path $PhotosSource)) { throw "مجلد الصور غير موجود: $PhotosSource" }

if ($RestoreDbSuffix -eq "") {
    if (-not $OverwriteProduction -or $ConfirmPhrase -ne "RESTORE-PRODUCTION") {
        throw "وضع الأمان مفعّل: للاسترجاع التجريبي مرّر -RestoreDbSuffix ""_drill"". للكتابة فوق الإنتاج مرّر -OverwriteProduction -ConfirmPhrase ""RESTORE-PRODUCTION""."
    }
} elseif ($RestoreDbSuffix -notmatch '^_[A-Za-z0-9_]+$') {
    throw "لاحقة قاعدة البيانات الاختبارية غير صالحة (مثال: _drill): $RestoreDbSuffix"
}

function Find-DbClient {
    $found = Get-ChildItem "C:\Program Files\MariaDB*\bin\mariadb.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) { return $found.FullName }
    $cmd = Get-Command mariadb, mysql -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) { return $cmd.Source }
    throw "لم يتم العثور على mariadb.exe أو mysql.exe."
}

$sw = [System.Diagnostics.Stopwatch]::StartNew()
$TmpDir = Join-Path $env:TEMP ("tantawi_restore_" + (Get-Date -Format "yyyyMMddHHmmss") + "_$PID")
$PhotosTmpDir = Join-Path $TmpDir "photos"
$MaintenanceFlag = Join-Path $AppRoot "MAINTENANCE.flag"
New-Item -ItemType Directory -Force -Path $TmpDir, $PhotosTmpDir | Out-Null
$stoppedServices = $false
$dbWriteStarted = $false
$restoreSucceeded = $false
$preRestoreArchive = $null
$restoredPhotosCount = 0

try {
    # 1. Pre-flight validate DB archive (.7z only), ALL SQL dumps, AND photos archive BEFORE stopping services!
    if ($ArchivePath -notlike "*.7z") {
        throw "غير مسموح باسترجاع أرشيف غير مشفّر في بيئة الإنتاج (مسموح بـ .7z فقط)."
    }
    if ($OverwriteProduction -and $RestoreDbSuffix -eq "" -and $PhotosArchivePath -eq "" -and $PhotosSource -eq "" -and -not $AllowNoPhotosOnProduction) {
        throw "استرجاع الإنتاج يتطلب تمرير -PhotosArchivePath مشفراً (أو -AllowNoPhotosOnProduction صراحةً)."
    }
    $SevenZip = "C:\Program Files\7-Zip\7z.exe"
    if (-not (Test-Path $SevenZip)) { throw "7-Zip غير مثبت لفك تشفير الملف." }

    # Verify DB archive actually uses header/content encryption (Encrypted = +)
    $sltOut = & $SevenZip l -slt "-p$ArchivePassword" $ArchivePath 2>&1
    if ($LASTEXITCODE -ne 0 -or ($sltOut -join "`n") -notmatch "Encrypted = \+") {
        throw "الأرشيف غير مشفّر أو كلمة المرور غير صحيحة — تم إلغاء الاسترجاع قبل أي تعديل!"
    }

    $args7z = @("x", "-y", "-o$TmpDir", $ArchivePath)
    if ($ArchivePassword -ne "") { $args7z += "-p$ArchivePassword" }
    & $SevenZip @args7z | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "فشل فك ضغط أرشيف الداتابيز أو كلمة مرور التشفير غير صحيحة." }

    foreach ($db in $Databases) {
        if ($db -notmatch '^[A-Za-z0-9_]+$') { throw "اسم قاعدة البيانات غير صالح: $db" }
        $sqlFile = Join-Path $TmpDir "$db.sql"
        if (-not (Test-Path $sqlFile) -or (Get-Item $sqlFile).Length -lt 256) {
            throw "الأرشيف ناقص أو تالف: ملف $db.sql غير موجود أو فارغ — تم إلغاء الاسترجاع قبل أي تعديل!"
        }
        $sqlHead = Get-Content -Path $sqlFile -Raw -Encoding UTF8
        if ($sqlHead -notmatch "CREATE TABLE") {
            throw "الأرشيف غير صالح: ملف $db.sql لا يحتوي على CREATE TABLE — تم إلغاء الاسترجاع قبل أي تعديل!"
        }
    }

    if ($PhotosArchivePath -ne "") {
        if ($PhotosArchivePath -notlike "*.7z") {
            throw "أرشيف الصور يجب أن يكون مشفّراً بصيغة .7z فقط."
        }
        $pArgs = @("x", "-y", "-o$PhotosTmpDir", $PhotosArchivePath)
        if ($ArchivePassword -ne "") { $pArgs += "-p$ArchivePassword" }
        & $SevenZip @pArgs | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "فشل فك تشفير أرشيف الصور أو كلمة المرور غير صحيحة — تم إلغاء الاسترجاع قبل أي تعديل!" }
        $manifestFile = Join-Path $PhotosTmpDir "photos-manifest.json"
        if (-not (Test-Path $manifestFile)) {
            throw "أرشيف الصور ناقص: ملف photos-manifest.json غير موجود — تم إلغاء الاسترجاع!"
        }
        $manifestEntries = @(Get-Content -Path $manifestFile -Raw -Encoding UTF8 | ConvertFrom-Json)
        foreach ($entry in $manifestEntries) {
            $extracted = Join-Path $PhotosTmpDir $entry.path
            if (-not (Test-Path $extracted)) {
                throw "أرشيف الصور تالف: ملف مفقود $($entry.path)"
            }
            $actualHash = (Get-FileHash -Path $extracted -Algorithm SHA256).Hash
            if ($actualHash -ne $entry.sha256) {
                throw "أرشيف الصور تالف: اختلاف بصمة SHA-256 للملف $($entry.path)"
            }
        }
        $restoredPhotosCount = $manifestEntries.Count
        Write-Host "تم التحقق من أرشيف الصور المشفر ($restoredPhotosCount صورة مطابقة لبصمة SHA-256)." -ForegroundColor Green
    }

    # 2. On production overwrite: mandatory pre-restore backup + maintenance window
    if ($RestoreDbSuffix -eq "" -and $OverwriteProduction) {
        $backupScript = Join-Path $PSScriptRoot "backup-tantawi.ps1"
        if (-not (Test-Path $backupScript)) {
            throw "سكريبت النسخ الاحتياطي القبلي غير موجود ($backupScript) — تم إلغاء الاسترجاع لحماية الإنتاج!"
        }
        Write-Host "جاري أخذ نسخة احتياطية قبل الاسترجاع على الإنتاج..." -ForegroundColor Yellow
        & powershell -NoProfile -ExecutionPolicy Bypass -File $backupScript -AppRoot $AppRoot -BackupRoot $BackupRoot -ConfigFile $ConfigFile
        if ($LASTEXITCODE -ne 0) {
            throw "فشل أخذ النسخة الاحتياطية القبلية — تم إلغاء الاسترجاع لحماية بيانات الإنتاج."
        }
        $bkStPath = Join-Path $BackupRoot "backup-status.json"
        if (Test-Path $bkStPath) {
            $bkSt = Get-Content -Path $bkStPath -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($bkSt.archive_file) { $preRestoreArchive = Join-Path $BackupRoot ("db\" + $bkSt.archive_file) }
        }
        "Restoring production at $(Get-Date -Format o)" | Set-Content -Path $MaintenanceFlag -Encoding UTF8
        $reversed = [string[]]$ServiceNames.Clone()
        [Array]::Reverse($reversed)
        foreach ($svcName in $reversed) {
            $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue
            if ($svc -and $svc.Status -eq "Running") {
                Stop-Service -Name $svcName -Force
                $stoppedServices = $true
            }
        }
    }

    # 3. Import & strictly verify row-count queries ($LASTEXITCODE checked!)
    $DbExe = Find-DbClient
    $dbIndex = 0
    foreach ($db in $Databases) {
        $dbIndex++
        if ($SimulateFailStage -eq "second_factory" -and $dbIndex -eq 2) {
            $dbWriteStarted = $true
            throw "Simulated failure while restoring second factory ($db)!"
        }
        $targetDb = if ($RestoreDbSuffix -ne "") { "$db$RestoreDbSuffix" } else { $db }
        $sqlFile = Join-Path $TmpDir "$db.sql"

        $dbWriteStarted = $true
        if ($DbPassword -ne "") { $env:MYSQL_PWD = $DbPassword }
        Write-Host "جاري استرجاع قاعدة البيانات: $db -> $targetDb ..."
        $createSql = "CREATE DATABASE IF NOT EXISTS ``$targetDb`` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
        & $DbExe --host=$DbHost --port=$DbPort --user=$DbUser -e $createSql
        if ($LASTEXITCODE -ne 0) {
            throw "فشل إنشاء قاعدة البيانات $targetDb (exit code $LASTEXITCODE)"
        }
        $importCmd = "`"$DbExe`" --host=$DbHost --port=$DbPort --user=$DbUser --default-character-set=utf8mb4 $targetDb < `"$sqlFile`""
        & cmd.exe /c $importCmd
        if ($LASTEXITCODE -ne 0) {
            throw "فشل استيراد ملف $db.sql إلى $targetDb (exit code $LASTEXITCODE)"
        }

        $verifySql = "SELECT 'items' t, COUNT(*) c FROM ``$targetDb``.items UNION ALL SELECT 'parties', COUNT(*) FROM ``$targetDb``.parties UNION ALL SELECT 'sales_invoices', COUNT(*) FROM ``$targetDb``.sales_invoices UNION ALL SELECT 'purchase_invoices', COUNT(*) FROM ``$targetDb``.purchase_invoices UNION ALL SELECT 'returns', COUNT(*) FROM ``$targetDb``.returns;"
        $counts = & $DbExe --host=$DbHost --port=$DbPort --user=$DbUser -N -e $verifySql
        $vExit = $LASTEXITCODE
        $env:MYSQL_PWD = ""
        if ($vExit -ne 0 -or -not $counts) {
            throw "فشل التحقق من أعداد الجداول بعد استرجاع $targetDb (exit code $vExit)."
        }
        Write-Host "تم استرجاع والتحقق من $targetDb بنجاح:" -ForegroundColor Green
        $counts | ForEach-Object { Write-Host "  $_" }
    }

    # 4. Restore photos ONLY on production overwrite (never overwrite live photos during _drill!)
    if ($RestoreDbSuffix -eq "" -and ($PhotosArchivePath -ne "" -or $PhotosSource -ne "")) {
        $srcDir = if ($PhotosArchivePath -ne "") { $PhotosTmpDir } else { $PhotosSource }
        $target = Join-Path $AppRoot "backend\storage\app\private"
        New-Item -ItemType Directory -Force -Path $target | Out-Null
        & robocopy $srcDir $target /E /XF ".gitignore" "photos-manifest.json" /NFL /NDL /NJH /NJS /NP | Out-Null
        if ($LASTEXITCODE -ge 8) {
            throw "فشل استرجاع مجلد الصور (robocopy exit code $LASTEXITCODE)"
        }
        $restoredPhotosCount = @(Get-ChildItem -Path $target -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne ".gitignore" }).Count
        Write-Host "تم استرجاع مجلد الصور بنجاح (إجمالي $restoredPhotosCount صورة)." -ForegroundColor Green
    }

    if ($stoppedServices) {
        foreach ($svcName in $ServiceNames) {
            $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue
            if ($svc -and $svc.Status -ne "Running") {
                Start-Service -Name $svcName
            }
            $check = Get-Service -Name $svcName -ErrorAction SilentlyContinue
            if ($check -and $check.Status -ne "Running") {
                throw "فشل إعادة تشغيل الخدمة $svcName بعد الاسترجاع — سيبقى MAINTENANCE.flag نشطاً!"
            }
        }
        Start-Sleep -Seconds 2
        foreach ($url in $HealthUrls) {
            $res = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 10
            if ($res.StatusCode -ne 200) {
                throw "فشل فحص الصحة بعد الاسترجاع للرابط $url (HTTP $($res.StatusCode))"
            }
        }
        $phpExe = Join-Path $AppRoot "runtime\php\php.exe"
        $artisan = Join-Path $AppRoot "backend\artisan"
        if ((Test-Path $phpExe) -and (Test-Path $artisan)) {
            & $phpExe $artisan factories:reconcile
            if ($LASTEXITCODE -ne 0) {
                throw "فشل factories:reconcile بعد الاسترجاع — تحقق من توازن المخزون والحسابات!"
            }
        }
    }

    $restoreSucceeded = $true
    $sw.Stop()

    if ($RestoreDbSuffix -ne "") {
        New-Item -ItemType Directory -Force -Path $BackupRoot | Out-Null
        $drillStatusPath = Join-Path $BackupRoot "restore-drill-status.json"
        $tmpDrill = "$drillStatusPath.tmp"
        [ordered]@{
            timestamp    = (Get-Date).ToString("o")
            archive_file = (Split-Path $ArchivePath -Leaf)
            suffix       = $RestoreDbSuffix
            photos_count = $restoredPhotosCount
            duration_sec = [Math]::Round($sw.Elapsed.TotalSeconds, 2)
            all_ok       = $true
        } | ConvertTo-Json | Set-Content -Path $tmpDrill -Encoding UTF8
        Move-Item -Path $tmpDrill -Destination $drillStatusPath -Force
    }

    Write-Host ("اكتملت عملية الاسترجاع والتحقق الكامل بنجاح في {0:N2} ثانية!" -f $sw.Elapsed.TotalSeconds) -ForegroundColor Cyan
} catch {
    Write-Host "فشل الاسترجاع: $($_.Exception.Message)" -ForegroundColor Red
    if ($RestoreDbSuffix -eq "" -and ($dbWriteStarted -or $stoppedServices)) {
        # Guarantee NO services stay running against a partially restored DB or with MAINTENANCE.flag active!
        $reversedStop = [string[]]$ServiceNames.Clone()
        [Array]::Reverse($reversedStop)
        foreach ($svcName in $reversedStop) {
            $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue
            if ($svc -and $svc.Status -eq "Running") {
                Stop-Service -Name $svcName -Force -ErrorAction SilentlyContinue
            }
        }
        "INCONSISTENT RESTORE FAILED at $(Get-Date -Format o): $($_.Exception.Message) — Pre-restore archive: $preRestoreArchive" |
            Set-Content -Path $MaintenanceFlag -Encoding UTF8
        Write-Host "تحذير حرج: تم إبقاء الخدمات متوقفة وMAINTENANCE.flag نشطاً منعاً للعمل على قواعد غير متسقة! استعد كلتا القاعدتين من: $preRestoreArchive" -ForegroundColor Red
    }
    throw
} finally {
    $env:MYSQL_PWD = ""
    # NEVER restart services unless ALL databases + photos succeeded!
    if ($restoreSucceeded) {
        if ($stoppedServices) {
            foreach ($svcName in $ServiceNames) {
                $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue
                if ($svc -and $svc.Status -ne "Running") {
                    Start-Service -Name $svcName -ErrorAction SilentlyContinue
                }
            }
        }
        if (Test-Path $MaintenanceFlag) { Remove-Item -Path $MaintenanceFlag -Force -ErrorAction SilentlyContinue }
    }
    if (Test-Path $TmpDir) { Remove-Item -Path $TmpDir -Recurse -Force -ErrorAction SilentlyContinue }
}
