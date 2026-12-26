# Al-Tantawy Factory ERP — Service, Disk & Backup Health Monitor
# Schedule hourly via Windows Task Scheduler to catch issues early.

param(
    [string]$BackupRoot     = "C:\TantawiBackups",
    [int]$MinFreeDiskGB     = 10,
    [int]$MaxBackupAgeHours = 26
)

$ErrorActionPreference = "Stop"
$AlertFile = Join-Path $BackupRoot "HEALTH_ALERT.txt"
$issues = @()

# 1. Check required Windows services
foreach ($svcName in @("MariaDB", "TantawiPHP", "TantawiWeb")) {
    $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue
    if (-not $svc) {
        $issues += "الخدمة $svcName غير مثبتة."
    } elseif ($svc.Status -ne "Running") {
        $issues += "الخدمة $svcName متوقفة (الحالة: $($svc.Status))."
    }
}

# 2. Check HTTP health endpoints
foreach ($url in @("http://127.0.0.1/up", "http://127.0.0.1/api/v1/factories")) {
    try {
        $res = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 8
        if ($res.StatusCode -ne 200) {
            $issues += "الرابط $url أرجع كود HTTP $($res.StatusCode)."
        }
    } catch {
        $issues += "تعذر الوصول إلى $url : $($_.Exception.Message)"
    }
}

# 3. Check free disk space on C:
$drive = Get-PSDrive -Name C -ErrorAction SilentlyContinue
if ($drive) {
    $freeGB = [Math]::Round($drive.Free / 1GB, 2)
    if ($freeGB -lt $MinFreeDiskGB) {
        $issues += "المساحة الحرة على القرص C منخفضة: $freeGB GB (الحد الأدنى $MinFreeDiskGB GB)."
    }
}

# 4. Check backup freshness & last status
$statusFile = Join-Path $BackupRoot "backup-status.json"
if (-not (Test-Path $statusFile)) {
    $issues += "ملف حالة النسخ الاحتياطي backup-status.json غير موجود."
} else {
    $st = Get-Content -Path $statusFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if (-not $st.overall_ok) {
        $issues += "آخر عملية نسخ احتياطي غير مكتملة أو فشلت (راجع BACKUP_ALERT.txt)."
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

if (Test-Path $AlertFile) {
    Remove-Item -Path $AlertFile -Force -ErrorAction SilentlyContinue
}
Write-Host "HEALTH_OK: Services, HTTP, Disk, and Backup status all healthy." -ForegroundColor Green
exit 0
