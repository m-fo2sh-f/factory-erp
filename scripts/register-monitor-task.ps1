# Registers hourly Windows Task Scheduler job for monitor-tantawi.ps1 (Run as Administrator)
param(
    [string]$ScriptPath = "C:\tantawi\scripts\monitor-tantawi.ps1",
    [string]$TaskName   = "Tantawi Hourly Health Monitor"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $ScriptPath)) {
    throw "سكريبت المراقبة غير موجود: $ScriptPath"
}

$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$ScriptPath`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Hours 1)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -User "SYSTEM" -RunLevel Highest -Force | Out-Null
Write-Host "تم تسجيل مهمة المراقبة الدورية ($TaskName) بنجاح كل ساعة." -ForegroundColor Green
