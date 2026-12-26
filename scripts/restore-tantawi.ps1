# Al-Tantawy Factory ERP — Safe Restore Databases & Photos from Encrypted Backup Archive
# Safe default: requires -RestoreDbSuffix (e.g., _restore_test).
# Overwriting production databases requires BOTH -OverwriteProduction AND -ConfirmPhrase "RESTORE-PRODUCTION".

param(
    [Parameter(Mandatory = $true)]
    [string]$ArchivePath,
    [string]$PhotosSource        = "",
    [string]$AppRoot             = "C:\tantawi",
    [string]$ConfigFile          = "C:\tantawi\scripts\backup-config.ps1",
    [string]$RestoreDbSuffix     = "",
    [switch]$OverwriteProduction,
    [string]$ConfirmPhrase       = ""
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

# Enforce safe-by-default restore guard
if ($RestoreDbSuffix -eq "") {
    if (-not $OverwriteProduction -or $ConfirmPhrase -ne "RESTORE-PRODUCTION") {
        throw "وضع الأمان مفعّل: للاسترجاع التجريبي مرّر -RestoreDbSuffix ""_drill"". للكتابة فوق الإنتاج مرّر -OverwriteProduction -ConfirmPhrase ""RESTORE-PRODUCTION""."
    }
}

function Find-DbClient {
    $found = Get-ChildItem "C:\Program Files\MariaDB*\bin\mariadb.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) { return $found.FullName }
    $cmd = Get-Command mariadb, mysql -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) { return $cmd.Source }
    $laragon = Get-ChildItem "C:\laragon\bin\mysql\*\bin\mysql.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($laragon) { return $laragon.FullName }
    throw "لم يتم العثور على mariadb.exe أو mysql.exe."
}

$sw = [System.Diagnostics.Stopwatch]::StartNew()
$TmpDir = Join-Path $env:TEMP ("tantawi_restore_" + (Get-Date -Format "yyyyMMddHHmmss"))
New-Item -ItemType Directory -Force -Path $TmpDir | Out-Null
$stoppedServices = $false

try {
    # Take automatic pre-restore backup before touching production DBs
    if ($RestoreDbSuffix -eq "" -and $OverwriteProduction) {
        $backupScript = Join-Path $PSScriptRoot "backup-tantawi.ps1"
        if (Test-Path $backupScript) {
            Write-Host "جاري أخذ نسخة احتياطية قبل الاسترجاع على الإنتاج..." -ForegroundColor Yellow
            & powershell -NoProfile -ExecutionPolicy Bypass -File $backupScript -AppRoot $AppRoot -ConfigFile $ConfigFile
            if ($LASTEXITCODE -ne 0) {
                throw "فشل أخذ النسخة الاحتياطية القبلية — تم إلغاء الاسترجاع لحماية بيانات الإنتاج."
            }
        }
        foreach ($svcName in @("TantawiWeb", "TantawiPHP")) {
            $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue
            if ($svc -and $svc.Status -eq "Running") {
                Stop-Service -Name $svcName -Force
                $stoppedServices = $true
            }
        }
    }

    if ($ArchivePath -like "*.7z") {
        $SevenZip = "C:\Program Files\7-Zip\7z.exe"
        if (-not (Test-Path $SevenZip)) { throw "7-Zip غير مثبت لفك تشفير الملف." }
        $args7z = @("x", "-y", "-o$TmpDir", $ArchivePath)
        if ($ArchivePassword -ne "") { $args7z += "-p$ArchivePassword" }
        & $SevenZip @args7z | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "فشل فك ضغط الملف (تأكد من باسورد التشفير)." }
    } else {
        Expand-Archive -Path $ArchivePath -DestinationPath $TmpDir -Force
    }

    $DbExe = Find-DbClient
    foreach ($db in $Databases) {
        if ($db -notmatch '^[A-Za-z0-9_]+$') {
            throw "اسم قاعدة البيانات غير صالح: $db"
        }
        $targetDb = if ($RestoreDbSuffix -ne "") {
            if ($RestoreDbSuffix -notmatch '^_[A-Za-z0-9_]+$') {
                throw "لاحقة قاعدة البيانات الاختبارية غير صالحة (مثال: _restore_test): $RestoreDbSuffix"
            }
            "$db$RestoreDbSuffix"
        } else {
            $db
        }
        $sqlFile = Join-Path $TmpDir "$db.sql"
        if (-not (Test-Path $sqlFile)) {
            Write-Warning "لم يُعثر على ملف $db.sql داخل الأرشيف — تم التخطي."
            continue
        }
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

        # Verify core table row counts right after import
        $verifySql = "SELECT 'items' t, COUNT(*) c FROM ``$targetDb``.items UNION ALL SELECT 'parties', COUNT(*) FROM ``$targetDb``.parties UNION ALL SELECT 'sales_invoices', COUNT(*) FROM ``$targetDb``.sales_invoices UNION ALL SELECT 'purchase_invoices', COUNT(*) FROM ``$targetDb``.purchase_invoices UNION ALL SELECT 'returns', COUNT(*) FROM ``$targetDb``.returns;"
        $counts = & $DbExe --host=$DbHost --port=$DbPort --user=$DbUser -N -e $verifySql
        $env:MYSQL_PWD = ""
        Write-Host "تم استرجاع $targetDb بنجاح — أعداد السجلات:" -ForegroundColor Green
        $counts | ForEach-Object { Write-Host "  $_" }
    }

    $envBackupFile = Join-Path $TmpDir "backend.env.bak"
    if (Test-Path $envBackupFile) {
        Write-Host "ملاحظة: يحتوي الأرشيف على نسخة إعدادات backend.env.bak (تم الاحتفاظ بـ .env الحالي كما هو لحمايته)." -ForegroundColor Yellow
    }

    if ($PhotosSource -ne "" -and (Test-Path $PhotosSource)) {
        if ($RestoreDbSuffix -ne "") {
            Write-Host "تم تخطي الكتابة على مجلد الصور الحي أثناء الاسترجاع الاختباري (_suffix)." -ForegroundColor Yellow
        } else {
            $target = Join-Path $AppRoot "backend\storage\app\private"
            New-Item -ItemType Directory -Force -Path $target | Out-Null
            & robocopy $PhotosSource $target /E /XF ".gitignore" /NFL /NDL /NJH /NJS /NP | Out-Null
            if ($LASTEXITCODE -ge 8) {
                throw "فشل استرجاع مجلد الصور (robocopy exit code $LASTEXITCODE)"
            }
            $restoredCount = @(Get-ChildItem -Path $target -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne ".gitignore" }).Count
            Write-Host "تم استرجاع مجلد الصور بنجاح (إجمالي $restoredCount صورة)." -ForegroundColor Green
        }
    }

    $sw.Stop()
    Write-Host ("اكتملت عملية الاسترجاع بنجاح في {0:N2} ثانية!" -f $sw.Elapsed.TotalSeconds) -ForegroundColor Cyan
} finally {
    $env:MYSQL_PWD = ""
    if ($stoppedServices) {
        foreach ($svcName in @("TantawiPHP", "TantawiWeb")) {
            $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue
            if ($svc -and $svc.Status -ne "Running") {
                Start-Service -Name $svcName -ErrorAction SilentlyContinue
            }
        }
    }
    if (Test-Path $TmpDir) { Remove-Item -Path $TmpDir -Recurse -Force -ErrorAction SilentlyContinue }
}
