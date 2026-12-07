@echo off
setlocal
chcp 65001 >nul
title HR ASM License Cleaner - Windows Installer

cd /d "%~dp0"
set "INSTALL_DIR=%~dp0"
set "HR_INSTALL_DIR=%~dp0"

echo ============================================================================
echo                   HR ASM LICENSE CLEANER  -  INSTALLER
echo             Apple School Manager Token Inspector ^& Cleaner
echo                         (c) Hans Richter 2026
echo ============================================================================
echo.
echo Installationsordner: %INSTALL_DIR%
echo.

if not exist "%INSTALL_DIR%package.json" goto :ERR_NOT_EXTRACTED

REM --------------------------------------------------------------------------
REM [1/5] Node.js und npm pruefen (ohne Klammerbloecke wegen Program Files (x86))
REM --------------------------------------------------------------------------
echo [1/5] Pruefe Node.js und npm...
where node >nul 2>&1
if not errorlevel 1 goto :NODE_FOUND

if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%PATH%;%ProgramFiles%\nodejs"
where node >nul 2>&1
if not errorlevel 1 goto :NODE_FOUND

if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "PATH=%PATH%;%LOCALAPPDATA%\Programs\nodejs"
where node >nul 2>&1
if not errorlevel 1 goto :NODE_FOUND

echo.
echo [HINWEIS] Node.js wurde auf diesem PC noch nicht gefunden.
where winget >nul 2>&1
if errorlevel 1 goto :ERR_NO_NODE

set "DO_WINGET="
set /p "DO_WINGET=Soll Node.js LTS jetzt automatisch ueber winget installiert werden? (J/N): "
if /i not "%DO_WINGET%"=="J" goto :ERR_NO_NODE

echo.
echo Installiere OpenJS.NodeJS.LTS ueber winget...
winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%PATH%;%ProgramFiles%\nodejs"
if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "PATH=%PATH%;%LOCALAPPDATA%\Programs\nodejs"

where node >nul 2>&1
if not errorlevel 1 goto :NODE_FOUND
goto :ERR_NO_NODE

:NODE_FOUND
for /f "tokens=*" %%v in ('node -v') do set "NODE_VER=%%v"
for /f "tokens=*" %%n in ('call npm -v') do set "NPM_VER=%%n"
echo       Gefunden: Node.js %NODE_VER%  /  npm %NPM_VER%
echo.

REM --------------------------------------------------------------------------
REM [2/5] Abhaengigkeiten installieren
REM --------------------------------------------------------------------------
echo [2/5] Installiere Next.js und alle benoetigten Pakete...
echo       (Das kann beim ersten Mal 1-2 Minuten dauern...)
echo.
call npm install --no-audit --no-fund
if errorlevel 1 goto :ERR_NPM_INSTALL
echo.

REM --------------------------------------------------------------------------
REM [3/5] Produktions-Build erstellen
REM --------------------------------------------------------------------------
echo [3/5] Erstelle optimierten Produktions-Build...
echo.
call npm run build
if errorlevel 1 goto :ERR_NPM_BUILD
echo.

REM --------------------------------------------------------------------------
REM [4/5] Desktop- und Startmenue-Verknuepfung mit HR ASM Icon anlegen
REM --------------------------------------------------------------------------
echo [4/5] Erstelle Desktop- und Startmenue-Verknuepfungen mit HR ASM Icon...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $dir = $env:HR_INSTALL_DIR; $target = Join-Path $dir 'start.bat'; $icon = Join-Path $dir 'public\app-icon.ico'; $desktop = [Environment]::GetFolderPath('Desktop'); $sc1 = $ws.CreateShortcut((Join-Path $desktop 'HR ASM License Cleaner.lnk')); $sc1.TargetPath = $target; $sc1.WorkingDirectory = $dir; $sc1.IconLocation = $icon; $sc1.Description = 'HR ASM License Cleaner - (c) Hans Richter 2026'; $sc1.Save(); $startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'; $sc2 = $ws.CreateShortcut((Join-Path $startMenu 'HR ASM License Cleaner.lnk')); $sc2.TargetPath = $target; $sc2.WorkingDirectory = $dir; $sc2.IconLocation = $icon; $sc2.Description = 'HR ASM License Cleaner - (c) Hans Richter 2026'; $sc2.Save();"
if errorlevel 1 goto :SHORTCUT_WARN
echo       Verknuepfungen auf Desktop und im Startmenue erfolgreich erstellt!
goto :STEP_DONE

:SHORTCUT_WARN
echo       [WARNUNG] Verknuepfungen konnten nicht automatisch angelegt werden.
echo       Du kannst das Tool jederzeit direkt ueber start.bat starten.

REM --------------------------------------------------------------------------
REM [5/5] Abschluss und optionaler Sofortstart
REM --------------------------------------------------------------------------
:STEP_DONE
echo.
echo ============================================================================
echo   INSTALLATION ERFOLGREICH ABGESCHLOSSEN!
echo   Starte das Tool jederzeit ueber das Desktop-Icon "HR ASM License Cleaner"
echo   oder direkt per Doppelklick auf "start.bat".
echo ============================================================================
echo.
set "RUN_NOW="
set /p "RUN_NOW=HR ASM License Cleaner jetzt direkt starten? (J/N): "
if /i "%RUN_NOW%"=="J" start "" "%INSTALL_DIR%start.bat"
exit /b 0

REM --------------------------------------------------------------------------
REM Fehlerbehandlungen (Fenster bleibt garantiert offen)
REM --------------------------------------------------------------------------
:ERR_NOT_EXTRACTED
echo [FEHLER] Die Datei "package.json" wurde nicht gefunden!
echo Bitte entpacke zuerst die komplette ZIP-Datei in einen normalen Ordner
echo ^(z. B. C:\Tools\HR-ASM-License-Cleaner^) und starte install.bat dort erneut.
echo.
pause
exit /b 1

:ERR_NO_NODE
echo.
echo [FEHLER] Node.js ist auf diesem PC nicht verfuegbar.
echo Bitte lade Node.js LTS ^(Version 20 oder neuer^) herunter und installiere es:
echo   https://nodejs.org/
echo Starte danach diese install.bat einfach erneut.
echo.
pause
exit /b 1

:ERR_NPM_INSTALL
echo.
echo [FEHLER] "npm install" ist fehlgeschlagen.
echo Bitte pruefe deine Internetverbindung oder Firewall/Proxy-Einstellungen.
echo.
pause
exit /b 1

:ERR_NPM_BUILD
echo.
echo [FEHLER] "npm run build" ist fehlgeschlagen.
echo Bitte pruefe die Fehlermeldung weiter oben.
echo.
pause
exit /b 1
