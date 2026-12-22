@echo off
setlocal

REM ============================================================
REM  Organigramm-Generator - Zero-Install Launcher
REM  Benötigt KEINE Installation (nur Windows-Bordmittel)
REM ============================================================

cd /d "%~dp0"

REM PowerShell verfügbar?
where powershell >nul 2>&1
if errorlevel 1 (
    echo FEHLER: PowerShell nicht gefunden.
    echo Dieses Tool benoetigt Windows 10 oder Windows 11.
    pause
    exit /b 1
)

REM Excel-Datei als Parameter uebergeben?
if "%~1"=="" (
    powershell -NoProfile -ExecutionPolicy Bypass -File "orgchart.ps1"
) else (
    powershell -NoProfile -ExecutionPolicy Bypass -File "orgchart.ps1" -ExcelPath "%~1"
)

endlocal
