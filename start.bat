@echo off
setlocal
chcp 65001 >nul
title HR ASM License Cleaner (http://localhost:3145 - Nur lokal)

cd /d "%~dp0"
set "INSTALL_DIR=%~dp0"
set "PORT=3145"
set "HR_LAN_MODE=0"
set "URL=http://localhost:%PORT%"

where node >nul 2>&1
if not errorlevel 1 goto :CHECK_BUILD
if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%PATH%;%ProgramFiles%\nodejs"
if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "PATH=%PATH%;%LOCALAPPDATA%\Programs\nodejs"

:CHECK_BUILD
if not exist "%INSTALL_DIR%.next\BUILD_ID" goto :NOT_INSTALLED
if not exist "%INSTALL_DIR%node_modules\.bin\next.cmd" goto :NOT_INSTALLED

netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul 2>&1
if not errorlevel 1 goto :ALREADY_RUNNING

echo ============================================================================
echo                      HR ASM LICENSE CLEANER
echo                      (c) Hans Richter 2026
echo ============================================================================
echo.
echo  Modus          : Nur lokal ^(127.0.0.1^)
echo  Lokale Adresse : %URL%
echo  Tipp           : Fuer Freigabe im Buero stattdessen "start-buero-lan.bat"
echo                   oder das Desktop-Icon "HR ASM License Cleaner (LAN)" nutzen.
echo.
echo  HINWEIS: Dieses Fenster waehrend der Nutzung geoeffnet lassen.
echo           Zum Beenden einfach das Fenster schliessen oder STRG+C druecken.
echo ============================================================================
echo.

start "" /B cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:%PORT%"

call "%INSTALL_DIR%node_modules\.bin\next.cmd" start -p %PORT% -H 127.0.0.1
echo.
echo Server wurde beendet.
pause
exit /b 0

:ALREADY_RUNNING
echo HR ASM License Cleaner laeuft bereits auf Port %PORT%. Oeffne Browser...
start "" "%URL%"
exit /b 0

:NOT_INSTALLED
echo ============================================================================
echo   HR ASM License Cleaner wurde noch nicht installiert.
echo   Bitte fuehre zuerst "install.bat" per Doppelklick aus!
echo ============================================================================
echo.
pause
exit /b 1
