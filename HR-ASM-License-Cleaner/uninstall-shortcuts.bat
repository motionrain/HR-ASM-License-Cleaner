@echo off
setlocal
chcp 65001 >nul
title HR ASM License Cleaner - Verknuepfungen entfernen

powershell -NoProfile -ExecutionPolicy Bypass -Command "$d = Join-Path ([Environment]::GetFolderPath('Desktop')) 'HR ASM License Cleaner.lnk'; $s = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\HR ASM License Cleaner.lnk'; if (Test-Path $d) { Remove-Item $d -Force; Write-Host 'Desktop-Verknuepfung entfernt.' }; if (Test-Path $s) { Remove-Item $s -Force; Write-Host 'Startmenue-Verknuepfung entfernt.' }"

echo.
echo Fertig. Den Programmordner kannst du bei Bedarf manuell loeschen.
pause
exit /b 0
