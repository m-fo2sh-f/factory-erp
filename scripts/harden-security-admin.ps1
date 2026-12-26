# Dry-run-by-default Admin hardening helper for least-privilege MariaDB users & Tailscale/LAN plan.
# Review outputs carefully and supply -Apply only after Mohamed approves password vault backup!
param(
    [string]$DbHost = "127.0.0.1",
    [int]$DbPort    = 3306,
    [switch]$Apply
)

$ErrorActionPreference = "Stop"

Write-Host "=== خطة تقليل الصلاحيات وتأمين الشبكة لنظام Tantawi ERP ===" -ForegroundColor Cyan
Write-Host @"
1. مستخدمو MariaDB المقيدون (بدل root):
   - tantawi_f1@127.0.0.1      -> SELECT, INSERT, UPDATE, DELETE on tantawi_factory_1.*
   - tantawi_f2@127.0.0.1      -> SELECT, INSERT, UPDATE, DELETE on tantawi_factory_2.*
   - tantawi_backup@127.0.0.1  -> SELECT, SHOW VIEW, TRIGGER, LOCK TABLES on both DBs
   - يُنصح بإلغاء DELETE من حساب التطبيق على audit_logs عبر Trigger أو GRANT على مستوى الجداول.

2. حساب خدمة Windows المقيد:
   - أنشئ حساب tantawi_svc (Standard User غير Admin).
   - امنحه Modify فقط على C:\tantawi\backend\storage و C:\tantawi\runtime\caddy.
   - اضبط TantawiPHP و TantawiWeb على العمل بحساب tantawi_svc.

3. الشبكة والـ HTTPS:
   - لا تفتح بورت 80 على الراوتر ولا تفعّل Tailscale Funnel.
   - اضبط Tailscale ACL لحصر المنفذ 80/443 على موبايل صاحب المصنع فقط.
   - لتشفير Wi-Fi المحلي (LAN): فعّل tls internal في Caddy وثبّت شهادة الجذر على أجهزة المصنع، أو احصر Caddy على 127.0.0.1 + IP واجهة Tailscale فقط.
"@

if (-not $Apply) {
    Write-Host "وضع المعاينة فقط (Dry-Run) — لم يتم تعديل أي صلاحيات أو خدمات أو شبكة." -ForegroundColor Yellow
    exit 0
}

Write-Host "للتطبيق الفعلي: شغّل أوامر SQL المولدة من خزنة كلمات المرور الخاصة بمحمد كـ Administrator — لم يتم تعديل الحسابات تلقائياً تجنباً لقفل النظام." -ForegroundColor Yellow
exit 0
