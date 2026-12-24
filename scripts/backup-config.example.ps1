# انسخ هذا الملف باسم backup-config.ps1 وعدّل القيم قبل تشغيل النسخ الاحتياطي
$DbHost          = "127.0.0.1"
$DbPort          = 3306
$DbUser          = "root"
$DbPassword      = "CHANGE_ME_MARIADB_ROOT_PASSWORD"
$Databases       = @("tantawi_factory_1", "tantawi_factory_2")
$ArchivePassword = "CHANGE_ME_STRONG_BACKUP_PASSWORD"
$KeepDays        = 30

# Google Drive via rclone (بعد تشغيل rclone config مرة واحدة)
# مثال: "gdrive:TantawiBackups" — اتركه فارغاً لتعطيل الرفع السحابي مؤقتاً
$RcloneRemote    = ""

# Telegram Bot (اختياري — لإرسال نسخة الداتابيز المشفّرة يومياً للتطمين)
$TelegramToken   = ""
$TelegramChatId  = ""
