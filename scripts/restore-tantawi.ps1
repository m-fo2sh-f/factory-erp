# Al-Tantawy Factory ERP — Restore Databases & Photos from Backup Archive
param(
    [Parameter(Mandatory = $true)]
    [string]$ArchivePath,
    [string]$PhotosSource = "",
    [string]$AppRoot      = "C:\tantawi",
    [string]$ConfigFile   = "C:\tantawi\scripts\backup-config.ps1"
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
        $sqlFile = Join-Path $TmpDir "$db.sql"
        if (-not (Test-Path $sqlFile)) {
            Write-Warning "لم يُعثر على ملف $db.sql داخل الأرشيف — تم التخطي."
            continue
        }
        if ($DbPassword -ne "") { $env:MYSQL_PWD = $DbPassword }
        Write-Host "جاري استرجاع قاعدة البيانات: $db ..."
        & $DbExe --host=$DbHost --port=$DbPort --user=$DbUser -e "CREATE DATABASE IF NOT EXISTS \`$db\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
        Get-Content $sqlFile -Raw -Encoding UTF8 | & $DbExe --host=$DbHost --port=$DbPort --user=$DbUser --default-character-set=utf8mb4 $db
        $env:MYSQL_PWD = ""
        Write-Host "تم استرجاع $db بنجاح." -ForegroundColor Green
    }

    if ($PhotosSource -ne "" -and (Test-Path $PhotosSource)) {
        $target = Join-Path $AppRoot "backend\storage\app\private"
        New-Item -ItemType Directory -Force -Path $target | Out-Null
        Copy-Item -Path (Join-Path $PhotosSource "*") -Destination $target -Recurse -Force
        Write-Host "تم استرجاع مجلد الصور بنجاح." -ForegroundColor Green
    }

    Write-Host "اكتملت عملية الاسترجاع بنجاح!" -ForegroundColor Cyan
} finally {
    if (Test-Path $TmpDir) { Remove-Item -Path $TmpDir -Recurse -Force -ErrorAction SilentlyContinue }
}
