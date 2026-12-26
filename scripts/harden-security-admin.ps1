# Al-Tantawy Factory ERP — Dry-run-only hardening plan & explicit fail-closed -Apply guard
# Does NOT silently succeed on -Apply — never modifies live accounts/services/firewall automatically!
param(
    [string]$DbHost = "127.0.0.1",
    [int]$DbPort    = 3306,
    [string]$PlanOutputDir = "",
    [switch]$Apply
)

$ErrorActionPreference = "Stop"

$planText = @"
=== خطة تقليل الصلاحيات وتأمين الشبكة لنظام Tantawi ERP ($DbHost`:$DbPort) ===
1. مستخدمو MariaDB المقيدون (بدل root):
   - tantawi_f1@127.0.0.1      -> SELECT, INSERT, UPDATE, DELETE on tantawi_factory_1.*
   - tantawi_f2@127.0.0.1      -> SELECT, INSERT, UPDATE, DELETE on tantawi_factory_2.*
   - tantawi_backup@127.0.0.1  -> SELECT, SHOW VIEW, TRIGGER, LOCK TABLES on both DBs
   - إلغاء DELETE/UPDATE على جدول audit_logs عبر Trigger أو GRANT على مستوى الجداول.

2. حساب خدمة Windows المقيد:
   - أنشئ حساب tantawi_svc (Standard User غير Admin).
   - امنحه Modify فقط على C:\tantawi\backend\storage و C:\tantawi\runtime\caddy.
   - اضبط TantawiPHP و TantawiWeb على العمل بحساب tantawi_svc.

3. الشبكة والـ HTTPS:
   - لا تفتح بورت 80 على الراوتر ولا تفعّل Tailscale Funnel.
   - اضبط Tailscale ACL لحصر المنفذ 80/443 على موبايل صاحب المصنع فقط.
   - لتشفير Wi-Fi المحلي (LAN): فعّل tls internal في Caddy وثبّت شهادة الجذر على أجهزة المصنع.
"@

Write-Host $planText -ForegroundColor Cyan

if ($PlanOutputDir -ne "") {
    New-Item -ItemType Directory -Force -Path $PlanOutputDir | Out-Null
    $sqlPlan = Join-Path $PlanOutputDir "mariadb-least-privilege-TEMPLATE.sql"
    @"
-- TEMPLATE ONLY: replace CHANGE_ME_* placeholders from Mohamed's password vault before running as root!
CREATE USER IF NOT EXISTS 'tantawi_f1'@'127.0.0.1' IDENTIFIED BY 'CHANGE_ME_STRONG_F1_PASSWORD';
CREATE USER IF NOT EXISTS 'tantawi_f2'@'127.0.0.1' IDENTIFIED BY 'CHANGE_ME_STRONG_F2_PASSWORD';
CREATE USER IF NOT EXISTS 'tantawi_backup'@'127.0.0.1' IDENTIFIED BY 'CHANGE_ME_STRONG_BACKUP_PASSWORD';
GRANT SELECT, INSERT, UPDATE, DELETE ON tantawi_factory_1.* TO 'tantawi_f1'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE ON tantawi_factory_2.* TO 'tantawi_f2'@'127.0.0.1';
GRANT SELECT, SHOW VIEW, TRIGGER, LOCK TABLES ON tantawi_factory_1.* TO 'tantawi_backup'@'127.0.0.1';
GRANT SELECT, SHOW VIEW, TRIGGER, LOCK TABLES ON tantawi_factory_2.* TO 'tantawi_backup'@'127.0.0.1';
FLUSH PRIVILEGES;
-- Note: verify login with new users & revoke root from app .env only AFTER testing!
"@ | Set-Content -Path $sqlPlan -Encoding UTF8
    Write-Host "تم حفظ قالب SQL في: $sqlPlan" -ForegroundColor Green
}

if ($Apply) {
    Write-Error "مرفوض (Fail-Closed): خيار -Apply غير منفذ تلقائياً لمنع قفل قاعدة البيانات أو الخدمات أو الشبكة عن بُعد. يجب توليد القالب بـ -PlanOutputDir، تعبئة كلمات المرور من خزنة محمد، ثم التنفيذ والتحقق يدوياً كـ Administrator."
    exit 2
}

Write-Host "وضع المعاينة فقط (Dry-Run) — لم يتم تعديل أي صلاحيات أو خدمات أو شبكة." -ForegroundColor Yellow
exit 0
