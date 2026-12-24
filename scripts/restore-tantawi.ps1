# Al-Tantawy Factory ERP — Restore Databases & Photos from Backup Archive
param(
    [Parameter(Mandatory = $true)]
    [string]$ArchivePath,
    [string]$PhotosSource    = "",
    [string]$AppRoot         = "C:\tantawi",
    [string]$ConfigFile      = "C:\tantawi\scripts\backup-config.ps1",
    [string]$RestoreDbSuffix = ""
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

function Find-DbClient {
    $found = Get-ChildItem "C:\Program Files\MariaDB*\bin\mariadb.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) { return $found.FullName }
    $cmd = Get-Command mariadb, mysql -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) { return $cmd.Source }
    $laragon = Get-ChildItem "C:\laragon\bin\mysql\*\bin\mysql.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($laragon) { return $laragon.FullName }
    throw "لم يتم العثور على mariadb.exe أو mysql.exe."
}

$TmpDir = Join-Path $env:TEMP ("tantawi_restore_" + (Get-Date -Format "yyyyMMddHHmmss"))
New-Item -ItemType Directory -Force -Path $TmpDir | Out-Null

try {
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
        # Pass raw UTF-8 bytes directly via cmd stdin redirection (avoids PowerShell 5.1 pipe ASCII mangling & high RAM use)
        $importCmd = "`"$DbExe`" --host=$DbHost --port=$DbPort --user=$DbUser --default-character-set=utf8mb4 $targetDb < `"$sqlFile`""
        & cmd.exe /c $importCmd
        if ($LASTEXITCODE -ne 0) {
            throw "فشل استيراد ملف $db.sql إلى $targetDb (exit code $LASTEXITCODE)"
        }
        $env:MYSQL_PWD = ""
        Write-Host "تم استرجاع $targetDb بنجاح." -ForegroundColor Green
    }

    $envBackupFile = Join-Path $TmpDir "backend.env.bak"
    if (Test-Path $envBackupFile) {
        Write-Host "ملاحظة: يحتوي الأرشيف على نسخة إعدادات backend.env.bak (تم الاحتفاظ بـ .env الحالي كما هو لحمايته)." -ForegroundColor Yellow
    }

    if ($PhotosSource -ne "" -and (Test-Path $PhotosSource)) {
        $target = Join-Path $AppRoot "backend\storage\app\private"
        New-Item -ItemType Directory -Force -Path $target | Out-Null
        & robocopy $PhotosSource $target /E /XF ".gitignore" /NFL /NDL /NJH /NJS /NP | Out-Null
        if ($LASTEXITCODE -ge 8) {
            throw "فشل استرجاع مجلد الصور (robocopy exit code $LASTEXITCODE)"
        }
        $restoredCount = @(Get-ChildItem -Path $target -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne ".gitignore" }).Count
        Write-Host "تم استرجاع مجلد الصور بنجاح (إجمالي $restoredCount صورة)." -ForegroundColor Green
    }

    Write-Host "اكتملت عملية الاسترجاع بنجاح!" -ForegroundColor Cyan
} finally {
    $env:MYSQL_PWD = ""
    if (Test-Path $TmpDir) { Remove-Item -Path $TmpDir -Recurse -Force -ErrorAction SilentlyContinue }
}
