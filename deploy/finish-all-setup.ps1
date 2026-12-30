param(
    [switch]$SeedDemo
)

$ErrorActionPreference = "Stop"

# Read DB_PASSWORD from .env
$envFile = "C:\tantawi\backend\.env"
if (-not (Test-Path $envFile)) {
    throw "Missing $envFile"
}
$envLine = Select-String -Path $envFile -Pattern "^DB_PASSWORD=(.*)$" | Select-Object -First 1
$DbPass = if ($envLine) { $envLine.Matches[0].Groups[1].Value.Trim().Trim('"').Trim("'") } else { "" }
if ($DbPass -eq "" -or $DbPass -eq "CHANGE_ME_MARIADB_PASSWORD") {
    throw "Please set DB_PASSWORD inside C:\tantawi\backend\.env first."
}

$MariaDir = Get-ChildItem "C:\Program Files\MariaDB*" -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
if (-not $MariaDir) {
    throw "MariaDB installation directory not found under C:\Program Files."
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
    Write-Host "=== 1) Configuring MariaDB root account for PHP (mysql_native_password) ===" -ForegroundColor Cyan
    $escapedPass = $DbPass.Replace("'", "''")
    $fixSqlLines = @(
        "CREATE USER IF NOT EXISTS 'root'@'127.0.0.1' IDENTIFIED VIA mysql_native_password USING PASSWORD('$escapedPass');",
        "ALTER USER 'root'@'127.0.0.1' IDENTIFIED VIA mysql_native_password USING PASSWORD('$escapedPass');",
        "GRANT ALL PRIVILEGES ON *.* TO 'root'@'127.0.0.1' WITH GRANT OPTION;",
        "ALTER USER IF EXISTS 'root'@'localhost' IDENTIFIED VIA mysql_native_password USING PASSWORD('$escapedPass');",
        "CREATE USER IF NOT EXISTS 'root'@'::1' IDENTIFIED VIA mysql_native_password USING PASSWORD('$escapedPass');",
        "ALTER USER 'root'@'::1' IDENTIFIED VIA mysql_native_password USING PASSWORD('$escapedPass');",
        "GRANT ALL PRIVILEGES ON *.* TO 'root'@'::1' WITH GRANT OPTION;",
        "FLUSH PRIVILEGES;"
    )
    $fixSql     = $fixSqlLines -join " "
    $fixSqlFile = ($fixSqlLines -join "`r`n") + "`r`n"

    $clientArgsCommon = @("--skip-ssl", "--default-auth=mysql_native_password")
    $fixed = $false

    # Attempt A: connect with the password the user just set during MariaDB MSI install
    $ErrorActionPreference = "Continue"
    $env:MYSQL_PWD = $DbPass
    & $MariadbExe @clientArgsCommon -u root -h 127.0.0.1 -e $fixSql 2>$null
    if ($LASTEXITCODE -eq 0) { $fixed = $true }
    if (-not $fixed) {
        & $MariadbExe --skip-ssl -u root -h localhost -e $fixSql 2>$null
        if ($LASTEXITCODE -eq 0) { $fixed = $true }
    }
    $env:MYSQL_PWD = ""
    # Attempt B: passwordless local root (default in some MariaDB installs)
    if (-not $fixed) {
        & $MariadbExe --skip-ssl -u root -h 127.0.0.1 -e $fixSql 2>$null
        if ($LASTEXITCODE -eq 0) { $fixed = $true }
    }
    if (-not $fixed) {
        & $MariadbExe --skip-ssl -u root -h localhost -e $fixSql 2>$null
        if ($LASTEXITCODE -eq 0) { $fixed = $true }
    }
    $ErrorActionPreference = "Stop"

    # Attempt C: fallback via --init-file
    if (-not $fixed) {
        Write-Host "  - Applying root auth via --init-file..." -ForegroundColor Yellow
        Stop-Service -Name MariaDB -Force -ErrorAction SilentlyContinue
        Start-Sleep -Seconds 2
        $resetSql = "C:\tantawi\logs\reset-root.sql"
        $initLog  = "C:\tantawi\logs\mariadb-init.log"
        # Write UTF-8 WITHOUT BOM, ONE statement per line (MariaDB --init-file rejects multi-statement lines!)
        [System.IO.File]::WriteAllText($resetSql, $fixSqlFile, (New-Object System.Text.UTF8Encoding($false)))
        # Bind to loopback port 3307 instead of --skip-networking because MariaDB 12.3 on Windows aborts
        # with "Either TCP connections or named pipe connections must be enabled" when named pipes are off!
        $proc = Start-Process -FilePath $MariadbdExe -ArgumentList "--defaults-file=`"$MyIni`"", "--init-file=`"$resetSql`"", "--bind-address=127.0.0.1", "--port=3307", "--console" -RedirectStandardError $initLog -PassThru -WindowStyle Hidden
        Start-Sleep -Seconds 6
        if ($proc.HasExited) {
            $errTail = if (Test-Path $initLog) { (Get-Content $initLog -Tail 15) -join "`n" } else { "(no log)" }
            throw "Temporary mariadbd --init-file exited early (code $($proc.ExitCode)):`n$errTail"
        }
        if (Test-Path $MariaAdmin) {
            $ErrorActionPreference = "Continue"
            $env:MYSQL_PWD = $DbPass
            & $MariaAdmin --skip-ssl --default-auth=mysql_native_password -h 127.0.0.1 --port=3307 -u root shutdown 2>$null | Out-Null
            if ($LASTEXITCODE -ne 0) {
                & $MariaAdmin --skip-ssl -h 127.0.0.1 --port=3307 -u root shutdown 2>$null | Out-Null
            }
            $env:MYSQL_PWD = ""
            $ErrorActionPreference = "Stop"
        }
        if (-not $proc.WaitForExit(10000)) {
            Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
            Start-Sleep -Seconds 2
        }
        Remove-Item -Path $resetSql -Force -ErrorAction SilentlyContinue
        Start-Service -Name MariaDB
        Start-Sleep -Seconds 3
    }
    Write-Host "  - MariaDB root auth configured for PHP." -ForegroundColor Green

    Write-Host "=== 2) Creating databases tantawi_factory_1 & tantawi_factory_2 ===" -ForegroundColor Cyan
    $env:MYSQL_PWD = $DbPass
    $createSql = "CREATE DATABASE IF NOT EXISTS tantawi_factory_1 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE DATABASE IF NOT EXISTS tantawi_factory_2 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
    $ErrorActionPreference = "Continue"
    & $MariadbExe @clientArgsCommon -u root -h 127.0.0.1 -e $createSql
    $createExit = $LASTEXITCODE
    if ($createExit -ne 0) {
        Write-Warning "  Retrying CREATE DATABASE without --default-auth..."
        & $MariadbExe --skip-ssl -u root -h 127.0.0.1 -e $createSql
        $createExit = $LASTEXITCODE
    }
    $ErrorActionPreference = "Stop"
    $env:MYSQL_PWD = ""
    if ($createExit -ne 0) {
        throw "Failed to create databases in MariaDB (exit $createExit). Check C:\tantawi\logs\mariadb-init.log if present."
    }
    Write-Host "  - Both databases ready." -ForegroundColor Green

    Write-Host "=== 3) Syncing DB password to backup-config.ps1 ===" -ForegroundColor Cyan
    $backupCfg = "C:\tantawi\scripts\backup-config.ps1"
    if (Test-Path $backupCfg) {
        $singleQuotedPass = "'" + $DbPass.Replace("'", "''") + "'"
        $cfgText = [System.IO.File]::ReadAllText($backupCfg, [System.Text.Encoding]::UTF8)
        $cfgText = [regex]::Replace($cfgText, '\$DbPassword\s*=\s*(?:"[^"]*"|''[^'']*'')', ("`$DbPassword           = $singleQuotedPass"))
        [System.IO.File]::WriteAllText($backupCfg, $cfgText, (New-Object System.Text.UTF8Encoding($true)))
    }

    Start-Transcript -Path $LogFile -Force | Out-Null

    Write-Host "=== 4) Running migrations and seeding owner accounts ===" -ForegroundColor Cyan
    Push-Location "C:\tantawi\backend"
    try {
        $ErrorActionPreference = "Continue"
        & $PhpExe artisan factories:migrate
        $mExit = $LASTEXITCODE
        $ErrorActionPreference = "Stop"
        if ($mExit -ne 0) { throw "factories:migrate failed (exit $mExit)" }

        $ErrorActionPreference = "Continue"
        & $PhpExe artisan factories:seed
        $sExit = $LASTEXITCODE
        $ErrorActionPreference = "Stop"
        if ($sExit -ne 0) { throw "factories:seed failed (exit $sExit)" }

        if ($SeedDemo) {
            $ErrorActionPreference = "Continue"
            & $PhpExe artisan factories:seed-demo --factory=factory_2
            $dExit = $LASTEXITCODE
            $ErrorActionPreference = "Stop"
            if ($dExit -ne 0) { throw "factories:seed-demo failed (exit $dExit)" }
        }
    } finally {
        Pop-Location
    }

    Write-Host "=== 5) Registering & starting Windows Services (PHP + Caddy + Firewall + Shortcut) ===" -ForegroundColor Cyan
    & "C:\tantawi\deploy\setup-tantawi-server.ps1"

    Write-Host ""
    Write-Host "========================================" -ForegroundColor Green
    Write-Host "  ALL SERVICES STARTED SUCCESSFULLY!    " -ForegroundColor Green
    Write-Host "  http://localhost                      " -ForegroundColor Green
    Write-Host "========================================" -ForegroundColor Green
} catch {
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
} finally {
    $env:MYSQL_PWD = ""
    try { Stop-Transcript | Out-Null } catch {}
}
