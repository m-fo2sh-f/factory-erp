#Requires -RunAsAdministrator
$ErrorActionPreference = "Stop"

$AppRoot    = "C:\tantawi"
$Nssm       = Join-Path $AppRoot "runtime\nssm\nssm.exe"
$PhpCgi     = Join-Path $AppRoot "runtime\php\php-cgi.exe"
$PhpIni     = Join-Path $AppRoot "runtime\php\php.ini"
$Caddy      = Join-Path $AppRoot "runtime\caddy\caddy.exe"
$Caddyfile  = Join-Path $AppRoot "deploy\Caddyfile"
$LogsDir    = Join-Path $AppRoot "logs"
$PhpService = "TantawiPHP"
$WebService = "TantawiWeb"

Write-Host "=== إعداد سيرفر مصنع الطنطاوي (Windows Services) ===" -ForegroundColor Cyan

# 1. Verify required binaries exist
foreach ($path in @($Nssm, $PhpCgi, $PhpIni, $Caddy, $Caddyfile)) {
    if (-not (Test-Path $path)) {
        throw "ملف مطلوب غير موجود: $path"
    }
}

# 2. Check port conflicts (e.g. Laragon / Apache still running)
$port80 = Get-NetTCPConnection -State Listen -LocalPort 80 -ErrorAction SilentlyContinue |
    Where-Object { (Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).ProcessName -ne "caddy" }
if ($port80) {
    $owner = (Get-Process -Id ($port80[0].OwningProcess) -ErrorAction SilentlyContinue).ProcessName
    throw "بورت 80 مستخدم حالياً بواسطة ($owner). اقفل Laragon أو Apache الأول ثم أعد تشغيل السكريبت."
}

$port9000 = Get-NetTCPConnection -State Listen -LocalPort 9000 -ErrorAction SilentlyContinue |
    Where-Object { (Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).ProcessName -ne "php-cgi" }
if ($port9000) {
    $owner = (Get-Process -Id ($port9000[0].OwningProcess) -ErrorAction SilentlyContinue).ProcessName
    throw "بورت 9000 مستخدم حالياً بواسطة ($owner). اقفل البرنامج المستخدم للبورت ثم أعد تشغيل السكريبت."
}

New-Item -ItemType Directory -Force -Path $LogsDir | Out-Null

# 3. Stop/remove existing services cleanly if re-installing
foreach ($svc in @($WebService, $PhpService)) {
    if (Get-Service -Name $svc -ErrorAction SilentlyContinue) {
        Write-Host "إيقاف وتحديث الخدمة السابقة: $svc"
        & $Nssm stop $svc | Out-Null
        Start-Sleep -Milliseconds 500
        & $Nssm remove $svc confirm | Out-Null
    }
}

# 4. Install TantawiPHP (php-cgi FastCGI on 127.0.0.1:9000)
Write-Host "تسجيل خدمة $PhpService..."
& $Nssm install $PhpService $PhpCgi "-b 127.0.0.1:9000 -c `"$PhpIni`""
& $Nssm set $PhpService AppDirectory (Join-Path $AppRoot "runtime\php")
& $Nssm set $PhpService AppEnvironmentExtra "PHP_FCGI_CHILDREN=4" "PHP_FCGI_MAX_REQUESTS=1000"
& $Nssm set $PhpService DisplayName "Tantawi ERP - PHP FastCGI"
& $Nssm set $PhpService Description "PHP FastCGI worker for Al-Tantawy Factory ERP"
& $Nssm set $PhpService Start SERVICE_AUTO_START
if (Get-Service -Name "MariaDB" -ErrorAction SilentlyContinue) {
    & $Nssm set $PhpService DependOnService MariaDB
}
& $Nssm set $PhpService AppStdout (Join-Path $LogsDir "php-out.log")
& $Nssm set $PhpService AppStderr (Join-Path $LogsDir "php-err.log")
& $Nssm set $PhpService AppRotateFiles 1
& $Nssm set $PhpService AppRotateBytes 5242880
& $Nssm set $PhpService AppRestartDelay 3000

# 5. Install TantawiWeb (Caddy on :80)
Write-Host "تسجيل خدمة $WebService..."
& $Nssm install $WebService $Caddy "run --config `"$Caddyfile`" --adapter caddyfile"
& $Nssm set $WebService AppDirectory (Join-Path $AppRoot "deploy")
& $Nssm set $WebService DisplayName "Tantawi ERP - Web Server (Caddy)"
& $Nssm set $WebService Description "Caddy reverse proxy and static server for Al-Tantawy Factory ERP"
& $Nssm set $WebService Start SERVICE_AUTO_START
& $Nssm set $WebService DependOnService $PhpService
& $Nssm set $WebService AppStdout (Join-Path $LogsDir "caddy-out.log")
& $Nssm set $WebService AppStderr (Join-Path $LogsDir "caddy-err.log")
& $Nssm set $WebService AppRotateFiles 1
& $Nssm set $WebService AppRotateBytes 5242880
& $Nssm set $WebService AppRestartDelay 3000

# 6. Start both services + quick health check
Write-Host "تشغيل الخدمات..."
& $Nssm start $PhpService
Start-Sleep -Seconds 1
& $Nssm start $WebService
Start-Sleep -Seconds 2
try {
    $health = Invoke-RestMethod -Uri "http://localhost/api/v1/factories" -TimeoutSec 5
    if (-not $health.success) {
        Write-Warning "تحذير: السيرفر اشتغل لكن استجابة /api/v1/factories غير متوقعة."
    } else {
        Write-Host "فحص الصحة نجح: /api/v1/factories يستجيب بشكل طبيعي." -ForegroundColor Green
    }
} catch {
    Write-Warning "تحذير: تعذر التحقق من /api/v1/factories حالياً: $($_.Exception.Message)"
}

# 7. Allow TCP port 80 on Private Wi-Fi network (safe fallback if Firewall WMI class is absent, e.g. Windows Sandbox)
$fwName = "Tantawi ERP HTTP 80"
try {
    if (-not (Get-NetFirewallRule -DisplayName $fwName -ErrorAction SilentlyContinue)) {
        New-NetFirewallRule -DisplayName $fwName -Direction Inbound -Protocol TCP -LocalPort 80 -Action Allow -Profile Private | Out-Null
        Write-Host "Firewall rule created: TCP 80 allowed on Private network."
    }
} catch {
    Write-Warning "Could not configure Windows Firewall automatically ($($_.Exception.Message)). On a normal laptop, allow TCP port 80 on Private network."
}

# 8. Create Desktop app-mode shortcut
$edgePath   = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
$chromePath = "${env:ProgramFiles}\Google\Chrome\Application\chrome.exe"
$browserExe = if (Test-Path $edgePath) { $edgePath } elseif (Test-Path $chromePath) { $chromePath } else { $null }

if ($browserExe) {
    $desktop = [Environment]::GetFolderPath("Desktop")
    $lnkPath = Join-Path $desktop "Tantawi ERP.lnk"
    $wsh = New-Object -ComObject WScript.Shell
    $sc = $wsh.CreateShortcut($lnkPath)
    $sc.TargetPath = $browserExe
    $sc.Arguments = "--app=http://localhost"
    $sc.Description = "Al-Tantawy Factory ERP"
    $sc.Save()
    Write-Host "تم إنشاء أيقونة سطح المكتب: $lnkPath"
}

Write-Host ""
Write-Host "=== تم التشغيل بنجاح! ===" -ForegroundColor Green
Write-Host "على اللابتوب: http://localhost (أو أيقونة سطح المكتب: مصنع الطنطاوي)"
Write-Host "من الموبايل على الواي فاي: http://<IP-اللاب>"
