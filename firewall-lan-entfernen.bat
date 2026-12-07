@echo off
setlocal
chcp 65001 >nul
title HR ASM License Cleaner - Windows-Firewall Freigabe entfernen

set "FW_RULE=HR ASM License Cleaner (LAN Port 3145)"
set "HR_SELF_BAT=%~f0"

net session >nul 2>&1
if not errorlevel 1 goto :IS_ADMIN

echo Fordere Administratorrechte zum Entfernen der Firewall-Regel an...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', ('\"' + $env:HR_SELF_BAT + '\" --elevated') -Verb RunAs -Wait"
exit /b 0

:IS_ADMIN
echo ============================================================================
echo        HR ASM LICENSE CLEANER  -  FIREWALL-REGEL ENTFERNEN
echo                         (c) Hans Richter 2026
echo ============================================================================
echo.

netsh advfirewall firewall show rule name="%FW_RULE%" >nul 2>&1
if errorlevel 1 goto :NOT_FOUND

netsh advfirewall firewall delete rule name="%FW_RULE%"
echo.
echo [OK] Firewall-Regel "%FW_RULE%" wurde entfernt. Port 3145 ist wieder geschlossen.
echo.
pause
exit /b 0

:NOT_FOUND
echo [INFO] Keine aktive Firewall-Regel "%FW_RULE%" gefunden. Port 3145 ist bereits zu.
echo.
pause
exit /b 0
