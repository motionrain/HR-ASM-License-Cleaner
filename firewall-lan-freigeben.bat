@echo off
setlocal
chcp 65001 >nul
title HR ASM License Cleaner - Windows-Firewall Freigabe (Buero-LAN)

set "PORT=3145"
set "FW_RULE=HR ASM License Cleaner (LAN Port 3145)"
set "HR_SELF_BAT=%~f0"
set "NO_PAUSE=0"
if /i "%~1"=="--no-pause" set "NO_PAUSE=1"
if /i "%~2"=="--no-pause" set "NO_PAUSE=1"

REM Pruefen, ob Administratorrechte vorhanden sind
net session >nul 2>&1
if not errorlevel 1 goto :IS_ADMIN

echo Fordere Administratorrechte fuer die Windows-Firewall an...
set "HR_ELEV_ARGS=--elevated"
if "%NO_PAUSE%"=="1" set "HR_ELEV_ARGS=--elevated --no-pause"
powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', ('\"' + $env:HR_SELF_BAT + '\" ' + $env:HR_ELEV_ARGS) -Verb RunAs -Wait"
exit /b 0

:IS_ADMIN
echo ============================================================================
echo        HR ASM LICENSE CLEANER  -  WINDOWS-FIREWALL FREIGABE
echo                         (c) Hans Richter 2026
echo ============================================================================
echo.
echo Konfiguriere eingehende Firewall-Regel fuer TCP-Port %PORT%...
echo Profile: NUR Domaene und Privat ^(Oeffentliche Netzwerke bleiben GESPERRT!^)
echo.

REM Eventuell vorhandene aeltere Regel entfernen, um Duplikate zu vermeiden
netsh advfirewall firewall delete rule name="%FW_RULE%" >nul 2>&1

netsh advfirewall firewall add rule name="%FW_RULE%" dir=in action=allow protocol=TCP localport=%PORT% profile=domain,private enable=yes description="Erlaubt Zugriff im Buero-LAN (Domaene/Privat) auf HR ASM License Cleaner (Port 3145)"
if errorlevel 1 goto :ERR_FW

echo [OK] Firewall-Regel erfolgreich eingerichtet:
echo      Name    : %FW_RULE%
echo      Port    : TCP %PORT% ^(Eingehend^)
echo      Profile : Domaene, Privat ^(Oeffentlich = blockiert^)
echo.
echo Erreichbare Buero-Links dieses PCs ^(sobald start-buero-lan.bat laeuft^):
echo      PC-Name : http://%COMPUTERNAME%:%PORT%
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.InterfaceAlias -notmatch 'vEthernet|WSL|Docker|Loopback|VirtualBox|VMware|Bluetooth' } | Select-Object -ExpandProperty IPAddress -Unique; foreach ($ip in $ips) { Write-Host ('      IPv4    : http://' + $ip + ':%PORT%') }"
echo.
echo Zum spaeteren Sperren einfach "firewall-lan-entfernen.bat" ausfuehren.
echo.
if "%NO_PAUSE%"=="1" exit /b 0
pause
exit /b 0

:ERR_FW
echo [FEHLER] Die Firewall-Regel konnte nicht angelegt werden.
echo Bitte pruefe, ob Gruppenrichtlinien ^(GPO^) lokale Firewall-Regeln sperren.
echo.
pause
exit /b 1
