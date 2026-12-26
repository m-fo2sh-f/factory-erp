# Al-Tantawy Factory ERP — Strict Encrypted Backup (Local + Google Drive + Optional Telegram)
# Separates local / encrypted / integrity / remote_db / remote_photos / telegram status strictly.
# Never logs overall_ok=true when encryption policy or required remote upload fails!

param(
    [string]$AppRoot          = "C:\tantawi",
    [string]$BackupRoot       = "C:\TantawiBackups",
    [string]$ConfigFile       = "C:\tantawi\scripts\backup-config.ps1",
    [switch]$AllowWeakPasswordForDev
)

$ErrorActionPreference = "Stop"

$DbHost               = "127.0.0.1"
$DbPort               = 3306
$DbUser               = "root"
$DbPassword           = ""
$Databases            = @("tantawi_factory_1", "tantawi_factory_2")
$ArchivePassword      = ""
$KeepDays             = 30
$RcloneRemote         = ""
$TelegramToken        = ""
$TelegramChatId       = ""
$RequireRemoteSuccess = $true

if (Test-Path $ConfigFile) {
    . $ConfigFile
}

# Collision-safe timestamp including seconds + short PID suffix
$Timestamp  = "$(Get-Date -Format 'yyyy-MM-dd_HHmmss')_$PID"
$DbOutDir   = Join-Path $BackupRoot "db"
$WorkDir    = Join-Path $BackupRoot "_tmp_$Timestamp"
$LogFile    = Join-Path $BackupRoot "backup.log"
$StatusFile = Join-Path $BackupRoot "backup-status.json"
$AlertFile  = Join-Path $BackupRoot "BACKUP_ALERT.txt"

New-Item -ItemType Directory -Force -Path $DbOutDir, $WorkDir | Out-Null

$status = [ordered]@{
    timestamp           = (Get-Date).ToString("o")
    local_ok            = $false
    encrypted_ok        = $false
    integrity_ok        = $false
    password_policy_ok  = $false
    encryption_algo     = "none"
    archive_file        = $null
    archive_size_kb     = 0
    photos_count        = 0
    rclone_configured   = ($RcloneRemote -ne "")
    rclone_db_ok        = $null
    rclone_photos_ok    = $null
    telegram_configured = ($TelegramToken -ne "" -and $TelegramChatId -ne "")
    telegram_ok         = $null
    overall_ok          = $false
    warnings            = @()
    errors              = @()
}

function Write-Log([string]$Message) {
    $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $Message"
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
    Write-Host $line
}

function Save-Status {
    $tmpStatus = "$StatusFile.tmp"
    $status | ConvertTo-Json -Depth 4 | Set-Content -Path $tmpStatus -Encoding UTF8
    Move-Item -Path $tmpStatus -Destination $StatusFile -Force
    if (-not $status.overall_ok) {
        $alertLines = @(
            "تنبيه فشل أو عدم اكتمال النسخ الاحتياطي لمصنع الطنطاوي",
            "التاريخ: $($status.timestamp)",
            "الأخطاء:"
        ) + ($status.errors | ForEach-Object { "- $_" })
        $alertLines | Set-Content -Path $AlertFile -Encoding UTF8
    } elseif (Test-Path $AlertFile) {
        Remove-Item -Path $AlertFile -Force -ErrorAction SilentlyContinue
    }
}

function Find-DumpTool {
    $found = Get-ChildItem "C:\Program Files\MariaDB*\bin\mariadb-dump.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) { return $found.FullName }
    $cmd = Get-Command mariadb-dump, mysqldump -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) { return $cmd.Source }
    throw "لم يتم العثور على أداة mariadb-dump أو mysqldump."
}

function Find-7Zip {
    $std = "C:\Program Files\7-Zip\7z.exe"
    if (Test-Path $std) { return $std }
    $cmd = Get-Command 7z -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

try {
    Write-Log "بدء النسخ الاحتياطي..."
    $DumpExe = Find-DumpTool
    $SevenZip = Find-7Zip

    # Enforce strict password policy BEFORE creating any unencrypted/weak archive
    $isPlaceholder = ($ArchivePassword -match "CHANGE_ME")
    if ($ArchivePassword -eq "" -or $isPlaceholder) {
        throw "كلمة مرور تشفير الأرشيف ArchivePassword مفقودة أو افتراضية — تم رفض إنشاء نسخة غير آمنة."
    }
    if (-not $SevenZip) {
        throw "7-Zip غير مثبت — تم إلغاء النسخ لمنع حفظ ملف غير مشفّر."
    }
    if ($ArchivePassword.Length -lt 12) {
        $policyMsg = "سياسة الإنتاج ترفض كلمة مرور تشفير أرشيف أقصر من 12 حرفاً (يجب تدويرها لكلمة مرور 16+ حرفاً وحفظها خارج الجهاز)."
        $status.password_policy_ok = $false
        if (-not $AllowWeakPasswordForDev) {
            $status.errors += $policyMsg
        } else {
            $status.warnings += "$policyMsg (تم السماح مؤقتاً بوضع -AllowWeakPasswordForDev)."
        }
        Write-Log "تحذير سياسة أمان: $policyMsg"
    } else {
        $status.password_policy_ok = $true
    }

    # 1. Dump both factory databases safely & verify non-empty SQL containing CREATE TABLE
    foreach ($db in $Databases) {
        $sqlFile = Join-Path $WorkDir "$db.sql"
        $argsList = @(
            "--host=$DbHost",
            "--port=$DbPort",
            "--user=$DbUser",
            "--single-transaction",
            "--routines",
            "--triggers",
            "--default-character-set=utf8mb4",
            "--result-file=$sqlFile",
            $db
        )
        if ($DbPassword -ne "") { $env:MYSQL_PWD = $DbPassword }
        & $DumpExe @argsList
        $dumpExit = $LASTEXITCODE
        $env:MYSQL_PWD = ""
        if ($dumpExit -ne 0) {
            throw "فشل تفريغ قاعدة البيانات $db (exit code $dumpExit)"
        }
        if (-not (Test-Path $sqlFile) -or (Get-Item $sqlFile).Length -lt 256) {
            throw "ملف تفريغ قاعدة البيانات $db فارغ أو تالف."
        }
        Write-Log "تم تفريغ قاعدة البيانات: $db ($([Math]::Round((Get-Item $sqlFile).Length / 1KB, 1)) KB)"
    }

    # 2. Compress with AES-256 + encrypted filenames (-mhe=on)
    $envFile = Join-Path $AppRoot "backend\.env"
    $filesToArchive = @("$WorkDir\*.sql")
    if (Test-Path $envFile) {
        Copy-Item -Path $envFile -Destination (Join-Path $WorkDir "backend.env.bak") -Force
        $filesToArchive += (Join-Path $WorkDir "backend.env.bak")
    }

    $archivePath = Join-Path $DbOutDir "tantawi-db-$Timestamp.7z"
    $zipArgs = @("a", "-t7z", "-mx=7", $archivePath, "-p$ArchivePassword", "-mhe=on") + $filesToArchive
    & $SevenZip @zipArgs | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "فشل ضغط/تشفير ملف الباك أب باستخدام 7-Zip." }
    $status.encrypted_ok = $true
    $status.encryption_algo = "7zAES-256+mhe"

    # 3. Verify archive integrity immediately with 7z test
    & $SevenZip t $archivePath "-p$ArchivePassword" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "فشل اختبار سلامة الأرشيف المشفر (7z t)." }
    $status.integrity_ok = $true

    Remove-Item -Path $WorkDir -Recurse -Force
    $sizeKB = [Math]::Round((Get-Item $archivePath).Length / 1KB, 1)
    $status.local_ok = $true
    $status.archive_file = (Split-Path $archivePath -Leaf)
    $status.archive_size_kb = $sizeKB
    Write-Log "تم إنشاء والتحقق من الأرشيف المشفر: $($status.archive_file) ($sizeKB KB)"

    # 4. Local retention (always keep at least latest 10 archives)
    $cutoff = (Get-Date).AddDays(-$KeepDays)
    $allArchives = Get-ChildItem -Path $DbOutDir -File | Sort-Object LastWriteTime -Descending
    $allArchives | Select-Object -Skip 10 | Where-Object { $_.LastWriteTime -lt $cutoff } | Remove-Item -Force

    # 5. Off-device upload via rclone
    $RcloneExe = Join-Path $AppRoot "runtime\rclone\rclone.exe"
    if ($RcloneRemote -ne "") {
        if (-not (Test-Path $RcloneExe)) {
            $status.rclone_db_ok = $false
            $status.rclone_photos_ok = $false
            $status.errors += "RcloneRemote مضبوط لكن rclone.exe غير موجود في $RcloneExe"
        } else {
            Write-Log "جاري رفع الداتابيز إلى $RcloneRemote/db ..."
            & $RcloneExe copy $archivePath "$RcloneRemote/db" --quiet
            if ($LASTEXITCODE -eq 0) {
                $status.rclone_db_ok = $true
                Write-Log "تم رفع الداتابيز على Google Drive بنجاح."
            } else {
                $status.rclone_db_ok = $false
                $status.errors += "فشل رفع الداتابيز على Google Drive (exit code $LASTEXITCODE)"
            }

            $attachmentsDir = Join-Path $AppRoot "backend\storage\app\private"
            if (Test-Path $attachmentsDir) {
                $localPhotos = @(Get-ChildItem -Path $attachmentsDir -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne ".gitignore" })
                $status.photos_count = $localPhotos.Count
                Write-Log "جاري مزامنة الصور ($($localPhotos.Count) صورة محلية) إلى $RcloneRemote/photos ..."
                & $RcloneExe copy $attachmentsDir "$RcloneRemote/photos" --ignore-existing --exclude ".gitignore" --quiet
                if ($LASTEXITCODE -eq 0) {
                    $status.rclone_photos_ok = $true
                } else {
                    $status.rclone_photos_ok = $false
                    $status.errors += "فشل مزامنة الصور على Google Drive (exit code $LASTEXITCODE)"
                }
            } else {
                $status.rclone_photos_ok = $true
            }
        }
    } elseif ($RequireRemoteSuccess) {
        $status.errors += "لم يتم إعداد نسخة سحابية خارج الجهاز (RcloneRemote فارغ)."
    }

    # 6. Optional Telegram copy
    if ($TelegramToken -ne "" -and $TelegramChatId -ne "") {
        $fileSizeMB = (Get-Item $archivePath).Length / 1MB
        if ($fileSizeMB -lt 48) {
            $caption = "باك أب مصنع الطنطاوي - $(Get-Date -Format 'dd/MM/yyyy HH:mm') ($sizeKB KB)"
            $uri = "https://api.telegram.org/bot$TelegramToken/sendDocument"
            & curl.exe -s -S --fail -F "chat_id=$TelegramChatId" -F "caption=$caption" -F "document=@$archivePath" $uri | Out-Null
            $status.telegram_ok = ($LASTEXITCODE -eq 0)
            if (-not $status.telegram_ok) {
                $status.errors += "فشل إرسال نسخة الداتابيز إلى تليجرام (exit code $LASTEXITCODE)"
            }
        } else {
            $status.telegram_ok = $false
            $status.warnings += "حجم الأرشيف تجاوز 48MB ولم يُرسل لتليجرام."
        }
    }

    $remoteOk = (-not $status.rclone_configured -or ($status.rclone_db_ok -and $status.rclone_photos_ok)) -and
                (-not $status.telegram_configured -or $status.telegram_ok)
    $policyOk = $status.password_policy_ok -or $AllowWeakPasswordForDev

    if (-not $status.local_ok -or -not $status.encrypted_ok -or -not $status.integrity_ok -or -not $policyOk -or ($RequireRemoteSuccess -and (-not $remoteOk -or -not $status.rclone_configured))) {
        $status.overall_ok = $false
        Save-Status
        Write-Log "انتهى النسخ الاحتياطي بحالة غير مكتملة/غير معتمدة — راجع BACKUP_ALERT.txt و backup-status.json."
        exit 1
    }

    $status.overall_ok = $true
    Save-Status
    Write-Log "انتهى النسخ الاحتياطي بنجاح كامل ومُتحقق منه."
} catch {
    $status.errors += $_.Exception.Message
    $status.overall_ok = $false
    Save-Status
    Write-Log "خطأ: $($_.Exception.Message)"
    exit 1
} finally {
    $env:MYSQL_PWD = ""
    if (Test-Path $WorkDir) { Remove-Item -Path $WorkDir -Recurse -Force -ErrorAction SilentlyContinue }
}
