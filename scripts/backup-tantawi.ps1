# Al-Tantawy Factory ERP — Automated Encrypted Backup (Local + Google Drive + Optional Telegram)
# Run daily via Windows Task Scheduler (e.g., 14:00 & 22:00)

param(
    [string]$AppRoot          = "C:\tantawi",
    [string]$BackupRoot       = "C:\TantawiBackups",
    [string]$ConfigFile       = "C:\tantawi\scripts\backup-config.ps1",
    [switch]$AllowUnencrypted
)

$ErrorActionPreference = "Stop"

# Defaults (override in C:\tantawi\scripts\backup-config.ps1 — never commit real secrets!)
$DbHost               = "127.0.0.1"
$DbPort               = 3306
$DbUser               = "root"
$DbPassword           = ""
$Databases            = @("tantawi_factory_1", "tantawi_factory_2")
$ArchivePassword      = ""           # Set a strong password (12+ chars) for 7-Zip AES-256 encryption
$KeepDays             = 30
$RcloneRemote         = ""           # Example: "drive:TantawiBackups"
$TelegramToken        = ""           # Optional bot token from @BotFather
$TelegramChatId       = ""           # Optional group/owner chat ID
$RequireRemoteSuccess = $true        # Fail loudly if configured remote upload fails

if (Test-Path $ConfigFile) {
    . $ConfigFile
}

$Timestamp  = Get-Date -Format "yyyy-MM-dd_HHmm"
$DbOutDir   = Join-Path $BackupRoot "db"
$WorkDir    = Join-Path $BackupRoot "_tmp_$Timestamp"
$LogFile    = Join-Path $BackupRoot "backup.log"
$StatusFile = Join-Path $BackupRoot "backup-status.json"
$AlertFile  = Join-Path $BackupRoot "BACKUP_ALERT.txt"

New-Item -ItemType Directory -Force -Path $DbOutDir, $WorkDir | Out-Null

$status = [ordered]@{
    timestamp        = (Get-Date).ToString("o")
    local_ok         = $false
    encrypted_ok     = $false
    encryption_algo  = "none"
    archive_file     = $null
    archive_size_kb  = 0
    photos_count     = 0
    rclone_configured = ($RcloneRemote -ne "")
    rclone_db_ok     = $null
    rclone_photos_ok = $null
    telegram_configured = ($TelegramToken -ne "" -and $TelegramChatId -ne "")
    telegram_ok      = $null
    overall_ok       = $false
    warnings         = @()
    errors           = @()
}

function Write-Log([string]$Message) {
    $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $Message"
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
    Write-Host $line
}

function Save-Status {
    $status | ConvertTo-Json -Depth 4 | Set-Content -Path $StatusFile -Encoding UTF8
    if (-not $status.overall_ok) {
        $alertLines = @(
            "تنبيه فشل أو نقص في النسخ الاحتياطي لمصنع الطنطاوي",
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
    $laragon = Get-ChildItem "C:\laragon\bin\mysql\*\bin\mysqldump.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($laragon) { return $laragon.FullName }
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

    # 1. Dump both factory databases safely (consistent snapshot, no table lock)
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
        if ($DbPassword -ne "") {
            $env:MYSQL_PWD = $DbPassword
        }
        & $DumpExe @argsList
        if ($LASTEXITCODE -ne 0) {
            throw "فشل تفريغ قاعدة البيانات $db (exit code $LASTEXITCODE)"
        }
        $env:MYSQL_PWD = ""
        Write-Log "تم تفريغ قاعدة البيانات: $db"
    }

    # 2. Enforce encryption policy & compress
    $SevenZip = Find-7Zip
    if ($ArchivePassword -ne "" -and $ArchivePassword.Length -lt 12) {
        $warnMsg = "تحذير أمني: كلمة مرور تشفير الأرشيف قصيرة (أقل من 12 حرفاً) — يُنصح بتدويرها لكلمة مرور قوية."
        $status.warnings += $warnMsg
        Write-Log $warnMsg
    }

    if ($ArchivePassword -eq "" -and -not $AllowUnencrypted) {
        throw "لم تُضبط كلمة مرور تشفير الأرشيف ArchivePassword — تم إيقاف النسخ لمنع حفظ نسخة غير مشفرة."
    }
    if (-not $SevenZip -and $ArchivePassword -ne "") {
        throw "تم ضبط باسورد تشفير الباك أب لكن 7-Zip غير مثبت — تم إلغاء النسخ لتجنب رفع ملف غير مشفّر."
    }

    $envFile = Join-Path $AppRoot "backend\.env"
    $filesToArchive = @("$WorkDir\*.sql")
    if ($SevenZip -and $ArchivePassword -ne "" -and (Test-Path $envFile)) {
        Copy-Item -Path $envFile -Destination (Join-Path $WorkDir "backend.env.bak") -Force
        $filesToArchive += (Join-Path $WorkDir "backend.env.bak")
    }

    if ($SevenZip) {
        $archivePath = Join-Path $DbOutDir "tantawi-db-$Timestamp.7z"
        $zipArgs = @("a", "-t7z", "-mx=7", $archivePath) + $filesToArchive
        if ($ArchivePassword -ne "") {
            $zipArgs += "-p$ArchivePassword"
            $zipArgs += "-mhe=on"
        }
        & $SevenZip @zipArgs | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "فشل ضغط ملف الباك أب باستخدام 7-Zip." }
        $status.encrypted_ok = ($ArchivePassword -ne "")
        $status.encryption_algo = if ($ArchivePassword -ne "") { "7zAES-256+mhe" } else { "none" }
    } else {
        $archivePath = Join-Path $DbOutDir "tantawi-db-$Timestamp.zip"
        Compress-Archive -Path "$WorkDir\*.sql" -DestinationPath $archivePath -Force
        $status.encrypted_ok = $false
        $status.warnings += "7-Zip غير مثبت — تم إنشاء ملف ZIP غير مشفر."
        Write-Log "تحذير: 7-Zip غير مثبت — تم إنشاء ملف ZIP غير مشفر."
    }

    Remove-Item -Path $WorkDir -Recurse -Force
    $sizeKB = [Math]::Round((Get-Item $archivePath).Length / 1KB, 1)
    $status.local_ok = $true
    $status.archive_file = (Split-Path $archivePath -Leaf)
    $status.archive_size_kb = $sizeKB
    Write-Log "تم إنشاء ملف الباك أب: $($status.archive_file) ($sizeKB KB)"

    # 3. Local retention (always keep at least the latest 7 archives)
    $cutoff = (Get-Date).AddDays(-$KeepDays)
    $allArchives = Get-ChildItem -Path $DbOutDir -File | Sort-Object LastWriteTime -Descending
    $allArchives | Select-Object -Skip 7 | Where-Object { $_.LastWriteTime -lt $cutoff } | Remove-Item -Force

    # 4. Upload encrypted DB + incremental photos to Google Drive via rclone
    $RcloneExe = Join-Path $AppRoot "runtime\rclone\rclone.exe"
    if ($RcloneRemote -ne "") {
        if (-not (Test-Path $RcloneExe)) {
            $errMsg = "RcloneRemote مضبوط لكن rclone.exe غير موجود في $RcloneExe"
            $status.rclone_db_ok = $false
            $status.rclone_photos_ok = $false
            $status.errors += $errMsg
            Write-Log "خطأ: $errMsg"
        } else {
            Write-Log "جاري رفع الداتابيز إلى $RcloneRemote/db ..."
            & $RcloneExe copy $archivePath "$RcloneRemote/db" --quiet
            if ($LASTEXITCODE -eq 0) {
                $status.rclone_db_ok = $true
                Write-Log "تم رفع الداتابيز على Google Drive بنجاح."
            } else {
                $status.rclone_db_ok = $false
                $status.errors += "فشل رفع الداتابيز على Google Drive (exit code $LASTEXITCODE)"
                Write-Log "خطأ: تعذر رفع الداتابيز على Google Drive (exit code $LASTEXITCODE)."
            }

            $attachmentsDir = Join-Path $AppRoot "backend\storage\app\private"
            if (Test-Path $attachmentsDir) {
                $localPhotos = @(Get-ChildItem -Path $attachmentsDir -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne ".gitignore" })
                $status.photos_count = $localPhotos.Count
                Write-Log "جاري مزامنة الصور الجديدة ($($localPhotos.Count) صورة محلية) إلى $RcloneRemote/photos ..."
                & $RcloneExe copy $attachmentsDir "$RcloneRemote/photos" --ignore-existing --exclude ".gitignore" --quiet
                if ($LASTEXITCODE -eq 0) {
                    $status.rclone_photos_ok = $true
                    Write-Log "تمت مزامنة الصور على Google Drive بنجاح."
                } else {
                    $status.rclone_photos_ok = $false
                    $status.errors += "فشل مزامنة الصور على Google Drive (exit code $LASTEXITCODE)"
                    Write-Log "خطأ: تعذر مزامنة الصور على Google Drive (exit code $LASTEXITCODE)."
                }
            } else {
                $status.rclone_photos_ok = $true
            }
        }
    }

    # 5. Optional Telegram Bot notification with encrypted DB archive
    if ($TelegramToken -ne "" -and $TelegramChatId -ne "") {
        $fileSizeMB = (Get-Item $archivePath).Length / 1MB
        if ($fileSizeMB -lt 48) {
            $caption = "باك أب مصنع الطنطاوي - $(Get-Date -Format 'dd/MM/yyyy HH:mm') ($sizeKB KB)"
            $uri = "https://api.telegram.org/bot$TelegramToken/sendDocument"
            & curl.exe -s -S --fail -F "chat_id=$TelegramChatId" -F "caption=$caption" -F "document=@$archivePath" $uri | Out-Null
            if ($LASTEXITCODE -eq 0) {
                $status.telegram_ok = $true
                Write-Log "تم إرسال نسخة الداتابيز إلى تليجرام."
            } else {
                $status.telegram_ok = $false
                $status.errors += "فشل إرسال نسخة الداتابيز إلى تليجرام (exit code $LASTEXITCODE)"
                Write-Log "خطأ: فشل إرسال نسخة الداتابيز إلى تليجرام (exit code $LASTEXITCODE)."
            }
        } else {
            $status.telegram_ok = $false
            $status.warnings += "حجم ملف الداتابيز تجاوز 48MB ولم يُرسل لتليجرام."
            Write-Log "تحذير: حجم ملف الداتابيز تجاوز 48MB ولم يُرسل لتليجرام."
        }
    }

    $remoteFailed = ($status.rclone_configured -and (-not $status.rclone_db_ok -or -not $status.rclone_photos_ok)) -or
                    ($status.telegram_configured -and -not $status.telegram_ok)

    if (-not $status.local_ok -or ($RequireRemoteSuccess -and $remoteFailed)) {
        $status.overall_ok = $false
        Save-Status
        Write-Log "انتهى النسخ الاحتياطي بحالة غير مكتملة — راجع BACKUP_ALERT.txt و backup-status.json."
        exit 1
    }

    $status.overall_ok = $true
    Save-Status
    Write-Log "انتهى النسخ الاحتياطي بنجاح كامل (local=$($status.local_ok), encrypted=$($status.encrypted_ok), rclone_db=$($status.rclone_db_ok), rclone_photos=$($status.rclone_photos_ok))."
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
