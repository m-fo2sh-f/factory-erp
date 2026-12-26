# Al-Tantawy Factory ERP — Strict Encrypted Backup (DB + Encrypted Photos Archive + Remote Verification)
# Zero unencrypted photo uploads, zero --ignore-existing blind trust, explicit failure on any integrity/remote/policy gap!

param(
    [string]$AppRoot          = "C:\tantawi",
    [string]$BackupRoot       = "C:\TantawiBackups",
    [string]$ConfigFile       = "C:\tantawi\scripts\backup-config.ps1",
    [switch]$AllowWeakPasswordForDev,
    [switch]$AllowMissingAttachmentsForDev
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

$Timestamp    = "$(Get-Date -Format 'yyyy-MM-dd_HHmmss')_$PID"
$DbOutDir     = Join-Path $BackupRoot "db"
$PhotosOutDir = Join-Path $BackupRoot "photos"
$WorkDir      = Join-Path $BackupRoot "_tmp_$Timestamp"
$LogFile      = Join-Path $BackupRoot "backup.log"
$StatusFile   = Join-Path $BackupRoot "backup-status.json"
$AlertFile    = Join-Path $BackupRoot "BACKUP_ALERT.txt"

New-Item -ItemType Directory -Force -Path $DbOutDir, $PhotosOutDir, $WorkDir | Out-Null

$status = [ordered]@{
    timestamp              = (Get-Date).ToString("o")
    local_ok               = $false
    encrypted_ok           = $false
    integrity_ok           = $false
    password_policy_ok     = $false
    encryption_algo        = "none"
    archive_file           = $null
    archive_size_kb        = 0
    archive_sha256         = $null
    photos_count           = 0
    photos_archive_file    = $null
    photos_archive_size_kb = 0
    photos_archive_sha256  = $null
    photos_encrypted_ok    = $false
    photos_integrity_ok    = $false
    rclone_configured      = ($RcloneRemote -ne "")
    rclone_db_ok           = $null
    rclone_db_verified     = $false
    rclone_photos_ok       = $null
    rclone_photos_verified = $false
    telegram_configured    = ($TelegramToken -ne "" -and $TelegramChatId -ne "")
    telegram_ok            = $null
    overall_ok             = $false
    warnings               = @()
    errors                 = @()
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

function Verify-RcloneFile([string]$RcloneExe, [string]$RemoteDir, [string]$LocalPath, [string]$Label) {
    $leaf = Split-Path $LocalPath -Leaf
    $localSize = (Get-Item $LocalPath).Length
    $localMd5 = (Get-FileHash -Path $LocalPath -Algorithm MD5).Hash.ToLowerInvariant()
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $rawJson = & $RcloneExe lsjson "$RemoteDir/$leaf" --hash 2>$null
    $rcExit = $LASTEXITCODE
    $ErrorActionPreference = $prevEap
    if ($rcExit -ne 0 -or -not $rawJson) {
        throw "فشل التحقق البعيد ($Label): لم يُعثر على الملف $leaf على $RemoteDir (exit code $rcExit)"
    }
    $items = @(($rawJson -join "`n") | ConvertFrom-Json)
    if ($items.Count -ne 1) {
        throw "فشل التحقق البعيد ($Label): عدد النسخ المطابقة على الوجهة غير متوقع ($($items.Count))"
    }
    $remoteItem = $items[0]
    if ([int64]$remoteItem.Size -ne [int64]$localSize) {
        throw "فشل التحقق البعيد ($Label): اختلاف حجم $leaf (محلي $localSize != بعيد $($remoteItem.Size))"
    }
    if ($remoteItem.Hashes -and $remoteItem.Hashes.PSObject.Properties['md5']) {
        $remoteMd5 = ([string]$remoteItem.Hashes.md5).ToLowerInvariant()
        if ($remoteMd5 -and $remoteMd5 -ne $localMd5) {
            throw "فشل التحقق البعيد ($Label): اختلاف بصمة MD5 للملف $leaf!"
        }
    }
    return $true
}

try {
    Write-Log "بدء النسخ الاحتياطي المشفر (DB + Photos)..."
    $DumpExe = Find-DumpTool
    $SevenZip = Find-7Zip

    $isPlaceholder = ($ArchivePassword -match "CHANGE_ME")
    if ($ArchivePassword -eq "" -or $isPlaceholder) {
        throw "كلمة مرور تشفير الأرشيف ArchivePassword مفقودة أو افتراضية — تم رفض إنشاء نسخة غير آمنة."
    }
    if (-not $SevenZip) {
        throw "7-Zip غير مثبت — تم إلغاء النسخ لمنع حفظ ملفات غير مشفرة."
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

    # 1. Dump both factory databases & verify non-empty SQL containing CREATE TABLE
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
        $sqlContent = Get-Content -Path $sqlFile -Raw -Encoding UTF8
        if ($sqlContent -notmatch "CREATE TABLE") {
            throw "ملف تفريغ قاعدة البيانات $db لا يحتوي على CREATE TABLE — نسخة غير صالحة."
        }
        Write-Log "تم تفريغ قاعدة البيانات: $db ($([Math]::Round((Get-Item $sqlFile).Length / 1KB, 1)) KB)"
    }

    # 2. Compress DB + .env with AES-256 + encrypted headers (-mhe=on)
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

    & $SevenZip t $archivePath "-p$ArchivePassword" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "فشل اختبار سلامة أرشيف الداتابيز المشفر (7z t)." }
    $status.integrity_ok = $true
    $status.archive_file = (Split-Path $archivePath -Leaf)
    $status.archive_size_kb = [Math]::Round((Get-Item $archivePath).Length / 1KB, 1)
    $status.archive_sha256 = (Get-FileHash -Path $archivePath -Algorithm SHA256).Hash

    # 3. Archive & AES-256 encrypt attachments locally with manifest (ZERO unencrypted uploads!)
    $attachmentsDir = Join-Path $AppRoot "backend\storage\app\private"
    $photosArchivePath = $null
    if (Test-Path $attachmentsDir) {
        $localPhotos = @(Get-ChildItem -Path $attachmentsDir -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne ".gitignore" })
        $status.photos_count = $localPhotos.Count
        if ($localPhotos.Count -gt 0) {
            $manifestPath = Join-Path $WorkDir "photos-manifest.json"
            $base = (Resolve-Path $attachmentsDir).Path.TrimEnd('\')
            $manifestRows = $localPhotos | Sort-Object FullName | ForEach-Object {
                [ordered]@{
                    path   = $_.FullName.Substring($base.Length).TrimStart('\')
                    size   = $_.Length
                    sha256 = (Get-FileHash -Path $_.FullName -Algorithm SHA256).Hash
                }
            }
            $manifestRows | ConvertTo-Json -Depth 3 | Set-Content -Path $manifestPath -Encoding UTF8

            $photosArchivePath = Join-Path $PhotosOutDir "tantawi-photos-$Timestamp.7z"
            & $SevenZip a -t7z -mx=3 $photosArchivePath "-p$ArchivePassword" -mhe=on "$attachmentsDir\*" $manifestPath "-xr!.gitignore" | Out-Null
            if ($LASTEXITCODE -ne 0) { throw "فشل ضغط/تشفير أرشيف الصور باستخدام 7-Zip." }
            $status.photos_encrypted_ok = $true

            & $SevenZip t $photosArchivePath "-p$ArchivePassword" | Out-Null
            if ($LASTEXITCODE -ne 0) { throw "فشل اختبار سلامة أرشيف الصور المشفر (7z t)." }
            $pSlt = & $SevenZip l -slt "-p$ArchivePassword" $photosArchivePath 2>&1
            if ($LASTEXITCODE -ne 0 -or ($pSlt -join "`n") -notmatch "Encrypted = \+") {
                throw "فشل التحقق من تشفير أرشيف الصور (Encrypted = +)."
            }
            $verifyDir = Join-Path $WorkDir "_pm_verify"
            New-Item -ItemType Directory -Force -Path $verifyDir | Out-Null
            & $SevenZip e -y "-p$ArchivePassword" "-o$verifyDir" $photosArchivePath "photos-manifest.json" | Out-Null
            $extractedManifest = Join-Path $verifyDir "photos-manifest.json"
            if (-not (Test-Path $extractedManifest)) {
                throw "ملف photos-manifest.json غير موجود داخل أرشيف الصور بعد الإنشاء!"
            }
            $manifestCount = @(Get-Content -Path $extractedManifest -Raw -Encoding UTF8 | ConvertFrom-Json).Count
            if ($manifestCount -ne $localPhotos.Count) {
                throw "اختلاف عدد الصور داخل manifest ($manifestCount) عن المحلي ($($localPhotos.Count))!"
            }
            $status.photos_integrity_ok = $true
            $status.photos_archive_file = (Split-Path $photosArchivePath -Leaf)
            $status.photos_archive_size_kb = [Math]::Round((Get-Item $photosArchivePath).Length / 1KB, 1)
            $status.photos_archive_sha256 = (Get-FileHash -Path $photosArchivePath -Algorithm SHA256).Hash
            Write-Log "تم إنشاء والتحقق من أرشيف الصور المشفر: $($status.photos_archive_file) ($($status.photos_count) صورة، $($status.photos_archive_size_kb) KB)"
        } else {
            $status.photos_encrypted_ok = $true
            $status.photos_integrity_ok = $true
            Write-Log "لا توجد صور مرفقة حالياً — لا حاجة لأرشيف صور إضافي."
        }
    } elseif ($AllowMissingAttachmentsForDev) {
        $status.photos_encrypted_ok = $true
        $status.photos_integrity_ok = $true
        $status.warnings += "مجلد المرفقات غير موجود (تم التجاوز بوضع -AllowMissingAttachmentsForDev)."
    } else {
        throw "مجلد المرفقات غير موجود ($attachmentsDir) — لا يُعتبر النسخ سليماً بدون التحقق من مجلد الصور."
    }

    Remove-Item -Path $WorkDir -Recurse -Force
    $status.local_ok = $true
    Write-Log "تم التحقق المحلي الكامل من الأرشيفات المشفرة."

    # 4. Local retention (always keep at least latest 10 archives per folder)
    $cutoff = (Get-Date).AddDays(-$KeepDays)
    foreach ($dir in @($DbOutDir, $PhotosOutDir)) {
        Get-ChildItem -Path $dir -File -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending |
            Select-Object -Skip 10 |
            Where-Object { $_.LastWriteTime -lt $cutoff } |
            Remove-Item -Force
    }

    # 5. Off-device upload via rclone (ENCRYPTED .7z ONLY + size/MD5 verification!)
    $RcloneExe = Join-Path $AppRoot "runtime\rclone\rclone.exe"
    if ($RcloneRemote -ne "") {
        if (-not (Test-Path $RcloneExe)) {
            $status.rclone_db_ok = $false
            $status.rclone_photos_ok = $false
            $status.errors += "RcloneRemote مضبوط لكن rclone.exe غير موجود في $RcloneExe"
        } else {
            Write-Log "جاري رفع والتحقق من أرشيف الداتابيز المشفر على $RcloneRemote/db ..."
            & $RcloneExe copy $archivePath "$RcloneRemote/db" --quiet
            if ($LASTEXITCODE -eq 0) {
                try {
                    $status.rclone_db_verified = Verify-RcloneFile $RcloneExe "$RcloneRemote/db" $archivePath "DB"
                    $status.rclone_db_ok = $true
                    Write-Log "تم رفع والتحقق البعيد (Size/MD5) لأرشيف الداتابيز بنجاح."
                } catch {
                    $status.rclone_db_ok = $false
                    $status.errors += $_.Exception.Message
                }
            } else {
                $status.rclone_db_ok = $false
                $status.errors += "فشل رفع الداتابيز على Google Drive (exit code $LASTEXITCODE)"
            }

            if ($photosArchivePath -and (Test-Path $photosArchivePath)) {
                Write-Log "جاري رفع والتحقق من أرشيف الصور المشفر على $RcloneRemote/photos-encrypted ..."
                & $RcloneExe copy $photosArchivePath "$RcloneRemote/photos-encrypted" --quiet
                if ($LASTEXITCODE -eq 0) {
                    try {
                        $status.rclone_photos_verified = Verify-RcloneFile $RcloneExe "$RcloneRemote/photos-encrypted" $photosArchivePath "Photos"
                        $status.rclone_photos_ok = $true
                        Write-Log "تم رفع والتحقق البعيد (Size/MD5) لأرشيف الصور المشفر بنجاح."
                    } catch {
                        $status.rclone_photos_ok = $false
                        $status.errors += $_.Exception.Message
                    }
                } else {
                    $status.rclone_photos_ok = $false
                    $status.errors += "فشل رفع أرشيف الصور المشفر على Google Drive (exit code $LASTEXITCODE)"
                }
            } else {
                $status.rclone_photos_ok = $true
                $status.rclone_photos_verified = $true
            }
        }
    } elseif ($RequireRemoteSuccess) {
        $status.errors += "لم يتم إعداد نسخة سحابية خارج الجهاز (RcloneRemote فارغ)."
    }

    # 6. Optional Telegram copy (encrypted DB archive only)
    if ($TelegramToken -ne "" -and $TelegramChatId -ne "") {
        $fileSizeMB = (Get-Item $archivePath).Length / 1MB
        if ($fileSizeMB -lt 48) {
            $caption = "باك أب مشفر مصنع الطنطاوي - $(Get-Date -Format 'dd/MM/yyyy HH:mm') ($($status.archive_size_kb) KB)"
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

    $remoteOk = (-not $status.rclone_configured -or ($status.rclone_db_ok -and $status.rclone_db_verified -and $status.rclone_photos_ok -and $status.rclone_photos_verified)) -and
                (-not $status.telegram_configured -or $status.telegram_ok)
    $policyOk = $status.password_policy_ok -or $AllowWeakPasswordForDev

    if (-not $status.local_ok -or -not $status.encrypted_ok -or -not $status.integrity_ok -or -not $status.photos_encrypted_ok -or -not $status.photos_integrity_ok -or -not $policyOk -or ($RequireRemoteSuccess -and (-not $remoteOk -or -not $status.rclone_configured))) {
        $status.overall_ok = $false
        Save-Status
        Write-Log "انتهى النسخ الاحتياطي بحالة غير مكتملة/غير معتمدة — راجع BACKUP_ALERT.txt و backup-status.json."
        exit 1
    }

    $status.overall_ok = $true
    Save-Status
    Write-Log "انتهى النسخ الاحتياطي بنجاح كامل ومشفّر ومُتحقق منه."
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
