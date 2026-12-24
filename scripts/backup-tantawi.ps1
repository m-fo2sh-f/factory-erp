# Al-Tantawy Factory ERP — Automated Encrypted Backup (Local + Google Drive + Optional Telegram)
# Run daily via Windows Task Scheduler (e.g., 14:00 & 22:00)

param(
    [string]$AppRoot          = "C:\tantawi",
    [string]$BackupRoot       = "C:\TantawiBackups",
    [string]$ConfigFile       = "C:\tantawi\scripts\backup-config.ps1"
)

$ErrorActionPreference = "Stop"

# Defaults (override in C:\tantawi\scripts\backup-config.ps1 — never commit real secrets!)
$DbHost          = "127.0.0.1"
$DbPort          = 3306
$DbUser          = "root"
$DbPassword      = ""
$Databases       = @("tantawi_factory_1", "tantawi_factory_2")
$ArchivePassword = ""           # Set a strong password for 7-Zip AES-256 encryption
$KeepDays        = 30
$RcloneRemote    = ""           # Example: "gdrive:TantawiBackups" (leave empty to skip cloud upload)
$TelegramToken   = ""           # Optional bot token from @BotFather
$TelegramChatId  = ""           # Optional group/owner chat ID

if (Test-Path $ConfigFile) {
    . $ConfigFile
}

$Timestamp  = Get-Date -Format "yyyy-MM-dd_HHmm"
$DbOutDir   = Join-Path $BackupRoot "db"
$WorkDir    = Join-Path $BackupRoot "_tmp_$Timestamp"
$LogFile    = Join-Path $BackupRoot "backup.log"

New-Item -ItemType Directory -Force -Path $DbOutDir, $WorkDir | Out-Null

function Write-Log([string]$Message) {
    $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $Message"
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
    Write-Host $line
}

function Find-DumpTool {
    $candidates = @(
        "C:\Program Files\MariaDB 12.3\bin\mariadb-dump.exe",
        "C:\Program Files\MariaDB 11.4\bin\mariadb-dump.exe",
        "C:\Program Files\MariaDB 10.11\bin\mariadb-dump.exe"
    )
    $found = Get-ChildItem "C:\Program Files\MariaDB*\bin\mariadb-dump.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) { return $found.FullName }
    foreach ($c in $candidates) {
        if (Test-Path $c) { return $c }
    }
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

    # 2. Compress (+ AES-256 encrypt when 7-Zip and ArchivePassword are set)
    $SevenZip = Find-7Zip
    if ($SevenZip) {
        $archivePath = Join-Path $DbOutDir "tantawi-db-$Timestamp.7z"
        $zipArgs = @("a", "-t7z", "-mx=7", $archivePath, "$WorkDir\*.sql")
        if ($ArchivePassword -ne "") {
            $zipArgs += "-p$ArchivePassword"
            $zipArgs += "-mhe=on" # Encrypt filenames too
        }
        & $SevenZip @zipArgs | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "فشل ضغط ملف الباك أب باستخدام 7-Zip." }
    } else {
        $archivePath = Join-Path $DbOutDir "tantawi-db-$Timestamp.zip"
        Compress-Archive -Path "$WorkDir\*.sql" -DestinationPath $archivePath -Force
    }
    Remove-Item -Path $WorkDir -Recurse -Force
    $sizeKB = [Math]::Round((Get-Item $archivePath).Length / 1KB, 1)
    Write-Log "تم إنشاء ملف الباك أب: $(Split-Path $archivePath -Leaf) ($sizeKB KB)"

    # 3. Local retention (delete DB archives older than $KeepDays)
    $cutoff = (Get-Date).AddDays(-$KeepDays)
    Get-ChildItem -Path $DbOutDir -File | Where-Object { $_.LastWriteTime -lt $cutoff } | Remove-Item -Force

    # 4. Upload encrypted DB + incremental photos to Google Drive via rclone
    $RcloneExe = Join-Path $AppRoot "runtime\rclone\rclone.exe"
    if ($RcloneRemote -ne "" -and (Test-Path $RcloneExe)) {
        Write-Log "جاري رفع الداتابيز إلى $RcloneRemote/db ..."
        & $RcloneExe copy $archivePath "$RcloneRemote/db" --quiet
        if ($LASTEXITCODE -eq 0) {
            Write-Log "تم رفع الداتابيز على Google Drive بنجاح."
        } else {
            Write-Log "تحذير: تعذر رفع الداتابيز على Google Drive (ربما لا يوجد إنترنت حالياً)."
        }

        $attachmentsDir = Join-Path $AppRoot "backend\storage\app\private"
        if (Test-Path $attachmentsDir) {
            Write-Log "جاري مزامنة الصور الجديدة فقط إلى $RcloneRemote/photos ..."
            & $RcloneExe copy $attachmentsDir "$RcloneRemote/photos" --ignore-existing --quiet
            if ($LASTEXITCODE -eq 0) {
                Write-Log "تمت مزامنة الصور على Google Drive بنجاح."
            } else {
                Write-Log "تحذير: تعذر مزامنة الصور على Google Drive."
            }
        }
    }

    # 5. Optional Telegram Bot notification with the small encrypted DB archive
    if ($TelegramToken -ne "" -and $TelegramChatId -ne "") {
        $fileSizeMB = (Get-Item $archivePath).Length / 1MB
        if ($fileSizeMB -lt 48) {
            $caption = "باك أب مصنع الطنطاوي - $(Get-Date -Format 'dd/MM/yyyy HH:mm') ($sizeKB KB)"
            $uri = "https://api.telegram.org/bot$TelegramToken/sendDocument"
            & curl.exe -s -S -F "chat_id=$TelegramChatId" -F "caption=$caption" -F "document=@$archivePath" $uri | Out-Null
            Write-Log "تم إرسال نسخة الداتابيز إلى تليجرام."
        } else {
            Write-Log "تحذير: حجم ملف الداتابيز تجاوز 48MB ولم يُرسل لتليجرام."
        }
    }

    Write-Log "انتهى النسخ الاحتياطي بنجاح."
} catch {
    Write-Log "خطأ: $($_.Exception.Message)"
    if (Test-Path $WorkDir) { Remove-Item -Path $WorkDir -Recurse -Force -ErrorAction SilentlyContinue }
    exit 1
}
