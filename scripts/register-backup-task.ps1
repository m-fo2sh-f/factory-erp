# Register automated twice-daily backup task in Windows Task Scheduler (14:00 & 22:00)
# Runs hidden as the current user so rclone uses the user's Google Drive token automatically.

param(
    [string]$TaskName   = "Tantawi Daily Backup",
    [string]$ScriptPath = "C:\tantawi\scripts\backup-tantawi.ps1"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $ScriptPath)) {
    throw "سكريبت الباك أب غير موجود: $ScriptPath"
}

$action = New-ScheduledTaskAction `
    -Execute "powershell.exe" `
    -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$ScriptPath`""

$triggers = @(
    (New-ScheduledTaskTrigger -Daily -At "14:00"),
    (New-ScheduledTaskTrigger -Daily -At "22:00")
)

$settings = New-ScheduledTaskSettingsSet `
    -StartWhenAvailable `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -MultipleInstances IgnoreNew `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 30)

$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existing) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
}

Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $action `
    -Trigger $triggers `
    -Settings $settings `
    -Description "Automated encrypted backup of Tantawi Factory ERP databases and photos (14:00 & 22:00 daily)." | Out-Null

Write-Host "تم تسجيل مهمة الباك أب بنجاح: $TaskName" -ForegroundColor Green
Get-ScheduledTaskInfo -TaskName $TaskName | Select-Object TaskName,NextRunTime,LastTaskResult | Format-Table -AutoSize
