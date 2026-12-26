# Al-Tantawy Factory ERP — Complete Revocable Admin Hardening Plan Generator & Fail-Closed -Apply Guard
param(
    [string]$DbHost = "127.0.0.1",
    [int]$DbPort    = 3306,
    [string]$PlanOutputDir = "",
    [switch]$Apply
)

$ErrorActionPreference = "Stop"

Write-Host "=== خطة تقليل الصلاحيات وتأمين الشبكة لنظام Tantawi ERP ($DbHost`:$DbPort) ===" -ForegroundColor Cyan

if ($PlanOutputDir -ne "") {
    New-Item -ItemType Directory -Force -Path $PlanOutputDir | Out-Null

    @"
-- APPLY TEMPLATE ONLY: replace CHANGE_ME_* from Mohamed's password vault before executing as root!
CREATE USER IF NOT EXISTS 'tantawi_f1'@'127.0.0.1' IDENTIFIED BY 'CHANGE_ME_STRONG_F1_PASSWORD';
CREATE USER IF NOT EXISTS 'tantawi_f2'@'127.0.0.1' IDENTIFIED BY 'CHANGE_ME_STRONG_F2_PASSWORD';
CREATE USER IF NOT EXISTS 'tantawi_backup'@'127.0.0.1' IDENTIFIED BY 'CHANGE_ME_STRONG_BACKUP_PASSWORD';
GRANT SELECT, INSERT, UPDATE, DELETE ON tantawi_factory_1.* TO 'tantawi_f1'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE ON tantawi_factory_2.* TO 'tantawi_f2'@'127.0.0.1';
GRANT SELECT, SHOW VIEW, TRIGGER, LOCK TABLES ON tantawi_factory_1.* TO 'tantawi_backup'@'127.0.0.1';
GRANT SELECT, SHOW VIEW, TRIGGER, LOCK TABLES ON tantawi_factory_2.* TO 'tantawi_backup'@'127.0.0.1';
-- Append-only audit_logs triggers (prevent UPDATE/DELETE even if app user is compromised!)
USE tantawi_factory_1;
CREATE TRIGGER trg_audit_logs_no_update BEFORE UPDATE ON audit_logs FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs is append-only';
CREATE TRIGGER trg_audit_logs_no_delete BEFORE DELETE ON audit_logs FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs is append-only';
USE tantawi_factory_2;
CREATE TRIGGER trg_audit_logs_no_update BEFORE UPDATE ON audit_logs FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs is append-only';
CREATE TRIGGER trg_audit_logs_no_delete BEFORE DELETE ON audit_logs FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs is append-only';
FLUSH PRIVILEGES;
"@ | Set-Content -Path (Join-Path $PlanOutputDir "mariadb-least-privilege-TEMPLATE.sql") -Encoding UTF8

    @"
-- ROLLBACK TEMPLATE (Emergency revert if app fails to connect after switching .env)
DROP TRIGGER IF EXISTS tantawi_factory_1.trg_audit_logs_no_update;
DROP TRIGGER IF EXISTS tantawi_factory_1.trg_audit_logs_no_delete;
DROP TRIGGER IF EXISTS tantawi_factory_2.trg_audit_logs_no_update;
DROP TRIGGER IF EXISTS tantawi_factory_2.trg_audit_logs_no_delete;
DROP USER IF EXISTS 'tantawi_f1'@'127.0.0.1';
DROP USER IF EXISTS 'tantawi_f2'@'127.0.0.1';
DROP USER IF EXISTS 'tantawi_backup'@'127.0.0.1';
FLUSH PRIVILEGES;
"@ | Set-Content -Path (Join-Path $PlanOutputDir "mariadb-rollback-TEMPLATE.sql") -Encoding UTF8

    @"
# WINDOWS SERVICE ACCOUNT HARDENING TEMPLATE (Run as Administrator after testing passwords!)
# 1. Create standard non-admin account tantawi_svc (supply strong password from vault)
# `$pw = Read-Host -AsSecureString "Enter tantawi_svc password"
# New-LocalUser -Name "tantawi_svc" -Password `$pw -Description "Tantawi ERP runtime" -PasswordNeverExpires
# 2. Restrict ACLs: Read on C:\tantawi, Modify ONLY on storage & caddy data
# icacls "C:\tantawi" /grant "tantawi_svc:(OI)(CI)RX"
# icacls "C:\tantawi\backend\storage" /grant "tantawi_svc:(OI)(CI)M"
# icacls "C:\tantawi\runtime\caddy" /grant "tantawi_svc:(OI)(CI)M"
# 3. Switch NSSM services to tantawi_svc & restart
# nssm set TantawiPHP ObjectName ".\tantawi_svc" "<VAULT_PW>"
# nssm set TantawiWeb ObjectName ".\tantawi_svc" "<VAULT_PW>"
# Restart-Service TantawiPHP, TantawiWeb
"@ | Set-Content -Path (Join-Path $PlanOutputDir "windows-service-account-TEMPLATE.ps1") -Encoding UTF8

    @"
# WINDOWS SERVICE ROLLBACK TEMPLATE (Emergency revert to LocalSystem)
# nssm set TantawiPHP ObjectName "LocalSystem"
# nssm set TantawiWeb ObjectName "LocalSystem"
# Restart-Service TantawiPHP, TantawiWeb
"@ | Set-Content -Path (Join-Path $PlanOutputDir "windows-service-rollback-TEMPLATE.ps1") -Encoding UTF8

    Write-Host "تم إنشاء حزمة القوالب والرجوع الكاملة في: $PlanOutputDir" -ForegroundColor Green
}

if ($Apply) {
    Write-Error "مرفوض (Fail-Closed): خيار -Apply غير منفذ تلقائياً لمنع قفل قاعدة البيانات أو الخدمات أو الشبكة عن بُعد. يجب توليد الحزمة بـ -PlanOutputDir وتنفيذها ومراجعتها يدوياً كـ Administrator."
    exit 2
}

Write-Host "وضع المعاينة فقط (Dry-Run) — لم يتم تعديل أي صلاحيات أو خدمات أو شبكة." -ForegroundColor Yellow
exit 0
