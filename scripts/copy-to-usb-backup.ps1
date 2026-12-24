# Copy latest encrypted DB backups + photos to an external USB drive (unplug immediately after!)
param(
    [Parameter(Mandatory = $true)]
    [string]$UsbDriveLetter, # Example: "E:"
    [string]$BackupRoot = "C:\TantawiBackups",
    [string]$AppRoot    = "C:\tantawi"
)

$ErrorActionPreference = "Stop"

$usbRoot = "$($UsbDriveLetter.TrimEnd('\'))\TantawiBackup"
if (-not (Test-Path "$($UsbDriveLetter.TrimEnd('\'))\")) {
    throw "الفلاشة غير موجودة على المسار: $UsbDriveLetter"
}

$dbTarget     = Join-Path $usbRoot "db"
$photosTarget = Join-Path $usbRoot "photos"
New-Item -ItemType Directory -Force -Path $dbTarget, $photosTarget | Out-Null

# Copy last 14 days of DB backups
$cutoff = (Get-Date).AddDays(-14)
Get-ChildItem -Path (Join-Path $BackupRoot "db") -File -ErrorAction SilentlyContinue |
    Where-Object { $_.LastWriteTime -ge $cutoff } |
    Copy-Item -Destination $dbTarget -Force

# Incremental copy of photos using robocopy (copies only new/changed files)
$photosSrc = Join-Path $AppRoot "backend\storage\app\private"
if (Test-Path $photosSrc) {
    & robocopy $photosSrc $photosTarget /E /XO /XF ".gitignore" /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) {
        throw "فشل نسخ مجلد الصور إلى الفلاشة (robocopy exit code $LASTEXITCODE)."
    }
    $srcCount = @(Get-ChildItem -Path $photosSrc -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne ".gitignore" }).Count
    $dstCount = @(Get-ChildItem -Path $photosTarget -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne ".gitignore" }).Count
    if ($dstCount -lt $srcCount) {
        throw "تحذير: عدد الصور على الفلاشة ($dstCount) أقل من عدد الصور على الجهاز ($srcCount)!"
    }
    Write-Host "تم التحقق من نسخ الصور: $dstCount / $srcCount صورة سليمة." -ForegroundColor Green
}

Write-Host "تم النسخ الاحتياطي إلى الفلاشة ($usbRoot) بنجاح!" -ForegroundColor Green
Write-Host "مهم جداً: افصل الفلاشة الآن وشيلها في مكان آمن بعيد عن اللابتوب." -ForegroundColor Yellow
