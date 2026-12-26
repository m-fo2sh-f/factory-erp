# Al-Tantawy Factory ERP — Comprehensive Health, Disk, Backup, Encryption & Remote Monitor
param(
    [string]$BackupRoot     = "C:\TantawiBackups",
    [string]$LiveRoot       = "C:\tantawi",
    [int]$MinFreeDiskGB     = 10,
    [int]$MaxBackupAgeHours = 26
)

$ErrorActionPreference = "Stop"
$AlertFile = Join-Path $BackupRoot "HEALTH_ALERT.txt"
$issues = @()

# 1. Services
foreach ($svcName in @("MariaDB", "TantawiPHP", "TantawiWeb")) {
    $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue
    if (-not $svc) {
        $issues += "الخدمة $svcName غير مثبتة."
    } elseif ($svc.Status -ne "Running") {
        $issues += "الخدمة $svcName متوقفة (الحالة: $($svc.Status))."
    }
}

# 2. HTTP Health
foreach ($url in @("http://127.0.0.1/up", "http://127.0.0.1/api/v1/factories")) {
    try {
        $res = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 8
        if ($res.StatusCode -ne 200) { $issues += "الرابط $url أرجع كود HTTP $($res.StatusCode)." }
    } catch {
        $issues += "تعذر الوصول إلى $url : $($_.Exception.Message)"
    }
}

# 3. Release manifest presence
if (-not (Test-Path (Join-Path $LiveRoot "RELEASE.json"))) {
    $issues += "ملف RELEASE.json غير موجود — لم يكتمل آخر إطلاق رسمي للنظام."
}

# 4. Free disk
$drive = Get-PSDrive -Name C -ErrorAction SilentlyContinue
if ($drive) {
    $freeGB = [Math]::Round($drive.Free / 1GB, 2)
    if ($freeGB -lt $MinFreeDiskGB) {
        $issues += "المساحة الحرة على القرص C منخفضة: $freeGB GB (الحد الأدنى $MinFreeDiskGB GB)."
    }
}

# 5. Backup freshness, encryption, integrity, password policy, AND remote upload flags
$statusFile = Join-Path $BackupRoot "backup-status.json"
if (-not (Test-Path $statusFile)) {
    $issues += "ملف حالة النسخ الاحتياطي backup-status.json غير موجود."
} else {
    $st = Get-Content -Path $statusFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if (-not $st.overall_ok) { $issues += "آخر عملية نسخ احتياطي غير مكتملة أو لم تجتز السياسة (راجع BACKUP_ALERT.txt)." }
    if (-not $st.encrypted_ok) { $issues += "آخر نسخة احتياطية غير مشفّرة." }
    if (-not $st.integrity_ok) { $issues += "آخر نسخة احتياطية لم تجتز اختبار السلامة (7z t)." }
    if (-not $st.password_policy_ok) { $issues += "كلمة مرور تشفير الباك أب أقل من 12 حرفاً — يلزم تدويرها." }
    if ($st.rclone_configured -and (-not $st.rclone_db_ok -or -not $st.rclone_photos_ok)) {
        $issues += "آخر رفع سحابي على Google Drive غير مكتمل."
    }
    $ageHours = ((Get-Date) - [DateTime]::Parse($st.timestamp)).TotalHours
    if ($ageHours -gt $MaxBackupAgeHours) {
        $issues += ("آخر نسخة احتياطية قديمة ({0:N1} ساعة > {1} ساعة)." -f $ageHours, $MaxBackupAgeHours)
    }
}

if ($issues.Count -gt 0) {
    $lines = @(
        "تنبيه مراقبة نظام مصنع الطنطاوي",
        "الوقت: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')",
        "المشاكل المكتشفة:"
    ) + ($issues | ForEach-Object { "- $_" })
    New-Item -ItemType Directory -Force -Path $BackupRoot | Out-Null
    $lines | Set-Content -Path $AlertFile -Encoding UTF8
    Write-Host ($lines -join "`n") -ForegroundColor Red
    exit 1
}

if (Test-Path $AlertFile) { Remove-Item -Path $AlertFile -Force -ErrorAction SilentlyContinue }
Write-Host "HEALTH_OK: Services, HTTP, RELEASE.json, Disk, Backup, Encryption, Integrity, and Remote all healthy." -ForegroundColor Green
exit 0
