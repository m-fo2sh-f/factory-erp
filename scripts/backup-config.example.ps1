# انسخ هذا الملف باسم backup-config.ps1 وعدّل القيم قبل تشغيل النسخ الاحتياطي
$DbHost               = "127.0.0.1"
$DbPort               = 3306
# يُنصح بإنشاء مستخدم MariaDB محدود الصلاحيات للنسخ الاحتياطي فقط (SELECT, SHOW VIEW, TRIGGER, LOCK TABLES)
$DbUser               = "tantawi_backup"
$DbPassword           = "CHANGE_ME_BACKUP_DB_PASSWORD"
$Databases            = @("tantawi_factory_1", "tantawi_factory_2")
# يجب أن تكون قوية (12 حرفاً على الأقل) — احفظها في مكان آمن خارج اللابتوب!
$ArchivePassword      = "CHANGE_ME_STRONG_16_PLUS_CHAR_ARCHIVE_PASSWORD"
$KeepDays             = 30

# Google Drive via rclone (بعد تشغيل rclone config مرة واحدة)
# مثال: "drive:TantawiBackups" — اتركه فارغاً لتعطيل الرفع السحابي مؤقتاً
$RcloneRemote         = ""

# Telegram Bot (اختياري — لإرسال نسخة الداتابيز المشفّرة يومياً + تنبيهات المراقبة)
$TelegramToken        = ""
$TelegramChatId       = ""

# Webhook لتنبيهات المراقبة الفعلية (اختياري — مثل Slack/Discord/ntfy/Make)
$AlertWebhookUrl      = ""

# أقصى عمر مقبول لاختبار الاسترجاع الدوري restore-drill (بالأيام)
$MaxRestoreDrillAgeDays = 14

# اجعلها $true في الإنتاج حتى يفشل السكريبت صراحةً إذا تعذر التشفير أو الرفع السحابي والتحقق من الصور
$RequireRemoteSuccess = $true
