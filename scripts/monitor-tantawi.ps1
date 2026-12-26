# Al-Tantawy Factory ERP — Strict Health, Version Match, Backup, Encrypted Photos, Restore Drill & Active Alert Monitor
# Never crashes on corrupted JSON; treats missing alert channel as a failure in production!
param(
    [string]$BackupRoot           = "C:\TantawiBackups",
    [string]$LiveRoot             = "C:\tantawi",
    [string]$ConfigFile           = "C:\tantawi\scripts\backup-config.ps1",
    [string[]]$ServiceNames       = @("MariaDB", "TantawiPHP", "TantawiWeb"),
    [string[]]$HealthUrls         = @("http://127.0.0.1/up", "http://127.0.0.1/api/v1/factories"),
    [int]$MinFreeDiskGB           = 10,
    [int]$MaxBackupAgeHours       = 26,
    [int]$MaxRestoreDrillAgeDays  = 14,
    [switch]$AllowNoAlertChannelForDev
)

$ErrorActionPreference = "Stop"

$TelegramToken   = ""
$TelegramChatId  = ""
$AlertWebhookUrl = ""
if (Test-Path $ConfigFile) {
    try { . $ConfigFile } catch { }
}

$AlertFile = Join-Path $BackupRoot "HEALTH_ALERT.txt"
$issues = @()

# 1. Maintenance flag check
if (Test-Path (Join-Path $LiveRoot "MAINTENANCE.flag")) {
    $issues += "النظام في وضع صيانة أو تعثر آخر إطلاق/استرجاع (ملف MAINTENANCE.flag موجود)."
}

# 2. Services
foreach ($svcName in $ServiceNames) {
    $svc = Get-Service -Name $svcName -ErrorAction SilentlyContinue
    if (-not $svc) {
        $issues += "الخدمة $svcName غير مثبتة."
    } elseif ($svc.Status -ne "Running") {
        $issues += "الخدمة $svcName متوقفة (الحالة: $($svc.Status))."
    }
}

# 3. HTTP Health
foreach ($url in $HealthUrls) {
    try {
        $res = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 8
        if ($res.StatusCode -ne 200) { $issues += "الرابط $url أرجع كود HTTP $($res.StatusCode)." }
    } catch {
        $issues += "تعذر الوصول إلى $url : $($_.Exception.Message)"
    }
}

# 4. RELEASE.json validity, health_ok/reconcile_ok, AND exact match with VERSION
$releaseFile = Join-Path $LiveRoot "RELEASE.json"
$versionFile = Join-Path $LiveRoot "VERSION"
if (-not (Test-Path $releaseFile)) {
    $issues += "ملف RELEASE.json غير موجود — لم يكتمل آخر إطلاق رسمي للنظام."
} else {
    try {
        $rel = Get-Content -Path $releaseFile -Raw -Encoding UTF8 | ConvertFrom-Json
        if (-not $rel.health_ok -or -not $rel.reconcile_ok) {
            $issues += "ملف RELEASE.json لا يؤكد نجاح health_ok و reconcile_ok."
        }
        if (Test-Path $versionFile) {
            $liveVer = (Get-Content -Path $versionFile -Raw -Encoding UTF8).Trim()
            if ([string]$rel.version -ne $liveVer) {
                $issues += "عدم تطابق الإصدار: RELEASE.json ($($rel.version)) != VERSION ($liveVer)."
            }
        } else {
            $issues += "ملف VERSION مفقود في $LiveRoot."
        }
    } catch {
        $issues += "ملف RELEASE.json تالف أو JSON غير صالح."
    }
}

# 5. Free disk
$drive = Get-PSDrive -Name C -ErrorAction SilentlyContinue
if ($drive) {
    $freeGB = [Math]::Round($drive.Free / 1GB, 2)
    if ($freeGB -lt $MinFreeDiskGB) {
        $issues += "المساحة الحرة على القرص C منخفضة: $freeGB GB (الحد الأدنى $MinFreeDiskGB GB)."
    }
}

# 6. Backup status (resilient to corrupted JSON!)
$statusFile = Join-Path $BackupRoot "backup-status.json"
if (-not (Test-Path $statusFile)) {
    $issues += "ملف حالة النسخ الاحتياطي backup-status.json غير موجود."
} else {
    try {
        $st = Get-Content -Path $statusFile -Raw -Encoding UTF8 | ConvertFrom-Json
        if (-not $st.overall_ok) { $issues += "آخر عملية نسخ احتياطي غير مكتملة أو لم تجتز السياسة (راجع BACKUP_ALERT.txt)." }
        if (-not $st.encrypted_ok) { $issues += "آخر نسخة داتابيز غير مشفّرة." }
        if (-not $st.integrity_ok) { $issues += "آخر نسخة داتابيز لم تجتز اختبار السلامة (7z t)." }
        if (-not $st.photos_encrypted_ok -or -not $st.photos_integrity_ok) {
            $issues += "أرشيف الصور المشفر غير مكتمل أو لم يجتز اختبار السلامة (7z t)."
        }
        if (-not $st.password_policy_ok) { $issues += "كلمة مرور تشفير الباك أب أقل من 12 حرفاً — يلزم تدويرها." }
        if ($st.rclone_configured -and (-not $st.rclone_db_ok -or -not $st.rclone_db_verified -or -not $st.rclone_photos_ok -or -not $st.rclone_photos_verified)) {
            $issues += "آخر رفع سحابي على Google Drive غير مكتمل أو لم يجتز تحقق الحجم/MD5."
        }
        $ageHours = ((Get-Date) - [DateTime]::Parse([string]$st.timestamp)).TotalHours
        if ($ageHours -gt $MaxBackupAgeHours) {
            $issues += ("آخر نسخة احتياطية قديمة ({0:N1} ساعة > {1} ساعة)." -f $ageHours, $MaxBackupAgeHours)
        }
    } catch {
        $issues += "ملف backup-status.json تالف أو JSON غير صالح."
    }
}

# 7. Periodic restore drill freshness (resilient to corrupted JSON!)
$drillFile = Join-Path $BackupRoot "restore-drill-status.json"
if (-not (Test-Path $drillFile)) {
    $issues += "لا يوجد سجل اختبار استرجاع دوري (restore-drill-status.json مفقود)."
} else {
    try {
        $dr = Get-Content -Path $drillFile -Raw -Encoding UTF8 | ConvertFrom-Json
        if (-not $dr.all_ok) {
            $issues += "آخر اختبار استرجاع دوري فاشل."
        } else {
            $drillAgeDays = ((Get-Date) - [DateTime]::Parse([string]$dr.timestamp)).TotalDays
            if ($drillAgeDays -gt $MaxRestoreDrillAgeDays) {
                $issues += ("آخر اختبار استرجاع دوري قديم ({0:N1} يوم > {1} يوم)." -f $drillAgeDays, $MaxRestoreDrillAgeDays)
            }
        }
    } catch {
        $issues += "ملف restore-drill-status.json تالف أو JSON غير صالح."
    }
}

# 8. Active alert channel requirement in production
$hasTelegram = ($TelegramToken -ne "" -and $TelegramChatId -ne "")
$hasWebhook  = ($AlertWebhookUrl -ne "")
if (-not $hasTelegram -and -not $hasWebhook -and -not $AllowNoAlertChannelForDev) {
    $issues += "لا توجد قناة تنبيه نشطة مضبوطة (Telegram أو AlertWebhookUrl) — المراقبة المحلية وحدها غير كافية في الإنتاج."
}

if ($issues.Count -gt 0) {
    $lines = @(
        "تنبيه مراقبة نظام مصنع الطنطاوي",
        "الوقت: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')",
        "المشاكل المكتشفة:"
    ) + ($issues | ForEach-Object { "- $_" })
    $alertText = $lines -join "`n"
    New-Item -ItemType Directory -Force -Path $BackupRoot | Out-Null

    $deliveryNotes = @()
    if ($hasTelegram) {
        try {
            $tgUri = "https://api.telegram.org/bot$TelegramToken/sendMessage"
            Invoke-RestMethod -Method Post -Uri $tgUri -Body @{ chat_id = $TelegramChatId; text = $alertText } -TimeoutSec 10 | Out-Null
            $deliveryNotes += "telegram=sent"
        } catch {
            $deliveryNotes += "telegram=failed:$($_.Exception.Message)"
        }
    }
    if ($hasWebhook) {
        try {
            $body = @{ text = $alertText; source = "tantawi-monitor"; issues = $issues } | ConvertTo-Json -Depth 3
            Invoke-RestMethod -Method Post -Uri $AlertWebhookUrl -ContentType "application/json; charset=utf-8" -Body $body -TimeoutSec 10 | Out-Null
            $deliveryNotes += "webhook=sent"
        } catch {
            $deliveryNotes += "webhook=failed:$($_.Exception.Message)"
        }
    }
    if ($deliveryNotes.Count -eq 0) {
        $deliveryNotes += "active_channel=unconfigured"
    }

    ($lines + @("حالة الإرسال النشط: $($deliveryNotes -join ', ')")) | Set-Content -Path $AlertFile -Encoding UTF8
    Write-Host ($alertText + "`nحالة الإرسال النشط: $($deliveryNotes -join ', ')") -ForegroundColor Red
    exit 1
}

if (Test-Path $AlertFile) { Remove-Item -Path $AlertFile -Force -ErrorAction SilentlyContinue }
Write-Host "HEALTH_OK: Services, HTTP, RELEASE.json==VERSION, Disk, Backup, Encrypted Photos, Remote Verify, Restore Drill, and Alert Channel all healthy." -ForegroundColor Green
exit 0
