#Requires -RunAsAdministrator
$ErrorActionPreference = "Stop"

$Nssm = "C:\tantawi\runtime\nssm\nssm.exe"
foreach ($svc in @("TantawiWeb", "TantawiPHP")) {
    if (Get-Service -Name $svc -ErrorAction SilentlyContinue) {
        if (Test-Path $Nssm) {
            & $Nssm stop $svc | Out-Null
            & $Nssm remove $svc confirm | Out-Null
        } else {
            Stop-Service -Name $svc -Force -ErrorAction SilentlyContinue
            sc.exe delete $svc | Out-Null
        }
        Write-Host "تم إيقاف وإزالة الخدمة: $svc"
    }
}

$fwName = "Tantawi ERP HTTP 80"
if (Get-NetFirewallRule -DisplayName $fwName -ErrorAction SilentlyContinue) {
    Remove-NetFirewallRule -DisplayName $fwName | Out-Null
    Write-Host "تم إزالة قاعدة Firewall: $fwName"
}

Write-Host "تمت الإزالة بنجاح." -ForegroundColor Green
