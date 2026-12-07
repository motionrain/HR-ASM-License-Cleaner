@echo off
setlocal
chcp 65001 >nul
title HR ASM License Cleaner - Buero-LAN Modus (Port 3145)

cd /d "%~dp0"
set "INSTALL_DIR=%~dp0"
set "PORT=3145"
set "HR_LAN_MODE=1"
set "FW_RULE=HR ASM License Cleaner (LAN Port 3145)"

where node >nul 2>&1
if not errorlevel 1 goto :CHECK_BUILD
if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%PATH%;%ProgramFiles%\nodejs"
if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "PATH=%PATH%;%LOCALAPPDATA%\Programs\nodejs"

:CHECK_BUILD
if not exist "%INSTALL_DIR%.next\BUILD_ID" goto :NOT_INSTALLED
if not exist "%INSTALL_DIR%node_modules\.bin\next.cmd" goto :NOT_INSTALLED

REM Pruefen, ob bereits im LAN-Modus (0.0.0.0:3145) aktiv
netstat -ano | findstr /R /C:"0\.0\.0\.0:%PORT% .*LISTENING" >nul 2>&1
if not errorlevel 1 goto :ALREADY_LAN

REM Pruefen, ob gerade der reine Lokal-Modus (127.0.0.1:3145) den Port blockiert
netstat -ano | findstr /R /C:"127\.0\.0\.1:%PORT% .*LISTENING" >nul 2>&1
if not errorlevel 1 goto :ERR_LOCAL_RUNNING

REM Pruefen, ob Windows-Firewall-Regel fuer Port 3145 existiert
netsh advfirewall firewall show rule name="%FW_RULE%" >nul 2>&1
if not errorlevel 1 goto :FW_OK

echo ============================================================================
echo   [HINWEIS] WINDOWS-FIREWALL-FREIGABE FEHLT NOCH
echo ============================================================================
echo.
echo   Damit Kollegen im Buero auf deinen PC zugreifen koennen, muss TCP-Port %PORT%
echo   in der Windows-Firewall fuer Domaenen-/Privatnetzwerke freigegeben werden.
echo.
set "DO_FW="
set /p "DO_FW=Firewall-Freigabe jetzt automatisch einrichten ^(erfordert Admin-Rechte^)? (J/N): "
if /i not "%DO_FW%"=="J" goto :FW_SKIPPED
call "%INSTALL_DIR%firewall-lan-freigeben.bat" --no-pause
goto :FW_OK

:FW_SKIPPED
echo   [INFO] Starte ohne automatische Firewall-Freigabe.
echo          Du kannst "firewall-lan-freigeben.bat" jederzeit spaeter ausfuehren.
echo.

:FW_OK
echo ============================================================================
echo                HR ASM LICENSE CLEANER  -  BUERO-LAN MODUS
echo                         (c) Hans Richter 2026
echo ============================================================================
echo.
echo  Bindung        : 0.0.0.0:%PORT% ^(erreichbar im lokalen Buero-Netzwerk^)
echo  Eigener PC     : http://localhost:%PORT%
echo  PC-Name-Link   : http://%COMPUTERNAME%:%PORT%
echo.
echo  Links zum Teilen im Buero ^(IPv4-Adressen dieses PCs^):
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.InterfaceAlias -notmatch 'vEthernet|WSL|Docker|Loopback|VirtualBox|VMware|Bluetooth' } | Select-Object -ExpandProperty IPAddress -Unique; if (-not $ips) { Write-Host '   (Keine LAN-IP ermittelt - nutze den PC-Name-Link oben)' } else { foreach ($ip in $ips) { Write-Host ('   -> http://' + $ip + ':%PORT%') } }"
echo.
echo  HINWEIS: Nur in vertrauenswuerdigen Buero-/KMZ-Netzwerken verwenden.
echo           Dieses Fenster waehrend der Nutzung geoeffnet lassen.
echo           Zum Beenden einfach das Fenster schliessen oder STRG+C druecken.
echo ============================================================================
echo.

start "" /B cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:%PORT%"

call "%INSTALL_DIR%node_modules\.bin\next.cmd" start -p %PORT% -H 0.0.0.0
echo.
echo Server wurde beendet.
pause
exit /b 0

:ALREADY_LAN
echo HR ASM License Cleaner laeuft bereits im Buero-LAN Modus auf Port %PORT%.
echo Oeffne Browser...
start "" "http://localhost:%PORT%"
exit /b 0

:ERR_LOCAL_RUNNING
echo ============================================================================
echo   [HINWEIS] HR ASM License Cleaner laeuft gerade noch im reinen Lokal-Modus!
echo   Bitte schliesse zuerst das offene "start.bat"-Fenster ^(127.0.0.1:%PORT%^)
echo   und starte danach "start-buero-lan.bat" erneut.
echo ============================================================================
echo.
pause
exit /b 1

:NOT_INSTALLED
echo ============================================================================
echo   HR ASM License Cleaner wurde noch nicht installiert.
echo   Bitte fuehre zuerst "install.bat" per Doppelklick aus!
echo ============================================================================
echo.
pause
exit /b 1
