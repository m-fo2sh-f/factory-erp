param(
  [string]$BackupRoot = "C:\TantawiBackups",
  [string]$MysqldumpPath = "C:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysqldump.exe"
)

$ErrorActionPreference = "Stop"
$Stamp = Get-Date -Format "yyyy-MM-dd_HH-mm"
$Target = Join-Path $BackupRoot $Stamp
New-Item -ItemType Directory -Force -Path $Target | Out-Null

$DbNames = @("tantawi_factory_1", "tantawi_factory_2")
foreach ($Db in $DbNames) {
  $OutFile = Join-Path $Target "$Db.sql"
  & $MysqldumpPath --user=root --host=127.0.0.1 --single-transaction --routines --triggers $Db > $OutFile
  Write-Host "Backed up database: $Db -> $OutFile"
}

$AttachmentsSrc = "C:\Users\Mohamed\Desktop\tantawi\backend\storage\app\private"
if (Test-Path $AttachmentsSrc) {
  Copy-Item -Path $AttachmentsSrc -Destination (Join-Path $Target "attachments") -Recurse -Force
  Write-Host "Backed up attachments folder."
}

# Retain last 30 days of backups
Get-ChildItem -Path $BackupRoot -Directory |
  Where-Object { $_.CreationTime -lt (Get-Date).AddDays(-30) } |
  Remove-Item -Recurse -Force

Write-Host "Backup completed successfully: $Target"
