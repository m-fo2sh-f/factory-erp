param(
    [switch]$SeedDemo
)

$ErrorActionPreference = "Stop"

# Read DB_PASSWORD from .env
$envFile = "C:\tantawi\backend\.env"
$envLine = Select-String -Path $envFile -Pattern "^DB_PASSWORD=(.*)$" | Select-Object -First 1
$DbPass = if ($envLine) { $envLine.Matches[0].Groups[1].Value.Trim().Trim('"').Trim("'") } else { "" }
if ($DbPass -eq "" -or $DbPass -eq "CHANGE_ME_MARIADB_PASSWORD") {
    throw "يرجى كتابة DB_PASSWORD داخل C:\tantawi\backend\.env أولاً."
}

$MariaDir = Get-ChildItem "C:\Program Files\MariaDB*" -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
if (-not $MariaDir) {
    throw "لم يتم العثور على مجلد تثبيت MariaDB داخل C:\Program Files."
}

$MariadbExe   = Join-Path $MariaDir.FullName "bin\mariadb.exe"
$MariadbdExe  = Join-Path $MariaDir.FullName "bin\mariadbd.exe"
$MariaAdmin   = Join-Path $MariaDir.FullName "bin\mariadb-admin.exe"
$MyIni        = Join-Path $MariaDir.FullName "data\my.ini"
$PhpExe       = "C:\tantawi\runtime\php\php.exe"
$LogFile      = "C:\tantawi\logs\finish-setup.log"
New-Item -ItemType Directory -Force -Path "C:\tantawi\logs" | Out-Null

# NOTE: Transcript is NOT started before password commands so secrets are never written to logs.
try {
    Write-Host "=== 1) ضبط حساب root لاستخدام mysql_native_password (متوافق مع PHP) ===" -ForegroundColor Cyan
    $escapedPass = $DbPass.Replace("'", "''")
    $fixSql = "CREATE USER IF NOT EXISTS 'root'@'127.0.0.1' IDENTIFIED VIA mysql_native_password USING PASSWORD('$escapedPass'); ALTER USER 'root'@'127.0.0.1' IDENTIFIED VIA mysql_native_password USING PASSWORD('$escapedPass'); GRANT ALL PRIVILEGES ON *.* TO 'root'@'127.0.0.1' WITH GRANT OPTION; ALTER USER IF EXISTS 'root'@'localhost' IDENTIFIED VIA mysql_native_password USING PASSWORD('$escapedPass'); FLUSH PRIVILEGES;"
    $ErrorActionPreference = "Continue"
    & $MariadbExe -u root -e $fixSql 2>$null
    $fixExit = $LASTEXITCODE
    $ErrorActionPreference = "Stop"

    if ($fixExit -ne 0) {
        Write-Host "إعادة ضبط auth باستخدام --init-file..." -ForegroundColor Yellow
        Stop-Service -Name MariaDB -Force
        Start-Sleep -Seconds 2
        $resetSql = "C:\tantawi\logs\reset-root.sql"
        Set-Content -Path $resetSql -Value $fixSql -Encoding ASCII
        $proc = Start-Process -FilePath $MariadbdExe -ArgumentList "--defaults-file=`"$MyIni`"", "--init-file=`"$resetSql`"", "--skip-networking" -PassThru -WindowStyle Hidden
        Start-Sleep -Seconds 6
        if (-not $proc.HasExited) {
            if (Test-Path $MariaAdmin) {
                $env:MYSQL_PWD = $DbPass
                & $MariaAdmin -u root shutdown 2>$null
                $env:MYSQL_PWD = ""
            }
            if (-not $proc.WaitForExit(10000)) {
                throw "لم يتوقف mariadbd المؤقت بأمان — تم إلغاء الإجراء لحماية ملفات InnoDB."
            }
        }
        Remove-Item -Path $resetSql -Force -ErrorAction SilentlyContinue
        Start-Service -Name MariaDB
        Start-Sleep -Seconds 3
    }
    Write-Host "تم ضبط اتصال PHP مع MariaDB بنجاح!" -ForegroundColor Green

    Write-Host "=== 2) إنشاء قاعدتي البيانات tantawi_factory_1 و tantawi_factory_2 ===" -ForegroundColor Cyan
    $env:MYSQL_PWD = $DbPass
    & $MariadbExe -u root -h 127.0.0.1 -e "CREATE DATABASE IF NOT EXISTS tantawi_factory_1 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE DATABASE IF NOT EXISTS tantawi_factory_2 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
    if ($LASTEXITCODE -ne 0) { throw "فشل إنشاء قواعد البيانات في MariaDB." }
    $env:MYSQL_PWD = ""
    Write-Host "تم إنشاء القاعدتين بنجاح!" -ForegroundColor Green

    Write-Host "=== 3) مزامنة الباسورد في backup-config.ps1 (بشكل آمن) ===" -ForegroundColor Cyan
    $backupCfg = "C:\tantawi\scripts\backup-config.ps1"
    if (Test-Path $backupCfg) {
        $singleQuotedPass = "'" + $DbPass.Replace("'", "''") + "'"
        $cfgText = Get-Content $backupCfg -Raw
        $cfgText = [regex]::Replace($cfgText, '\$DbPassword\s*=\s*(?:"[^"]*"|''[^'']*'')', ("`$DbPassword      = $singleQuotedPass"))
        Set-Content -Path $backupCfg -Value $cfgText -Encoding UTF8
    }

    Start-Transcript -Path $LogFile -Force | Out-Null

    Write-Host "=== 4) تشغيل التهجير والتأسيس ===" -ForegroundColor Cyan
    Push-Location "C:\tantawi\backend"
    try {
        & $PhpExe artisan factories:migrate
        if ($LASTEXITCODE -ne 0) { throw "فشل factories:migrate" }
        & $PhpExe artisan factories:seed
        if ($LASTEXITCODE -ne 0) { throw "فشل factories:seed" }
        if ($SeedDemo) {
            & $PhpExe artisan factories:seed-demo --factory=factory_2
            if ($LASTEXITCODE -ne 0) { throw "فشل factories:seed-demo" }
        }
    } finally {
        Pop-Location
    }

    Write-Host "=== 5) تثبيت وتشغيل خدمات Windows (PHP + Caddy + Firewall + Desktop Icon) ===" -ForegroundColor Cyan
    & "C:\tantawi\deploy\setup-tantawi-server.ps1"

    Write-Host ""
    Write-Host "========================================" -ForegroundColor Green
    Write-Host "  تم تثبيت وتشغيل كل شيء بنجاح!         " -ForegroundColor Green
    Write-Host "  http://localhost                      " -ForegroundColor Green
    Write-Host "========================================" -ForegroundColor Green
} catch {
    Write-Host "خطأ: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
} finally {
    $env:MYSQL_PWD = ""
    try { Stop-Transcript | Out-Null } catch {}
}
