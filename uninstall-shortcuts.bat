@echo off
setlocal
chcp 65001 >nul
title HR ASM License Cleaner - Verknuepfungen entfernen

powershell -NoProfile -ExecutionPolicy Bypass -Command "$desktop = [Environment]::GetFolderPath('Desktop'); $startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'; foreach ($name in @('HR ASM License Cleaner.lnk', 'HR ASM License Cleaner (LAN).lnk')) { foreach ($base in @($desktop, $startMenu)) { $p = Join-Path $base $name; if (Test-Path $p) { Remove-Item $p -Force; Write-Host ('Entfernt: ' + $p) } } }"

echo.
echo Fertig. Falls du die LAN-Firewall-Freigabe angelegt hast, kannst du sie mit
echo "firewall-lan-entfernen.bat" wieder schliessen. Den Ordner kannst du manuell loeschen.
pause
exit /b 0
