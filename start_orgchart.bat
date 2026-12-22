@echo off
setlocal

REM Organigramm-Generator Launcher
REM Startet die Python-Anwendung zur Erstellung von Organigrammen

cd /d "%~dp0"

REM Pruefe ob Python installiert ist
python --version >nul 2>&1
if errorlevel 1 (
    echo FEHLER: Python ist nicht installiert oder nicht im PATH.
    echo.
    echo Bitte installieren Sie Python von https://www.python.org/downloads/
    echo Wichtig: Bei der Installation "Add Python to PATH" aktivieren!
    echo.
    pause
    exit /b 1
)

REM Pruefe ob virtuelle Umgebung existiert, sonst erstelle sie
if not exist "venv\Scripts\python.exe" (
    echo Erstelle virtuelle Python-Umgebung...
    python -m venv venv
    if errorlevel 1 (
        echo FEHLER: Konnte virtuelle Umgebung nicht erstellen.
        pause
        exit /b 1
    )
)

REM Aktiviere virtuelle Umgebung
call venv\Scripts\activate.bat

REM Installiere Abhaengigkeiten falls noetig
python -c "import openpyxl, PIL" >nul 2>&1
if errorlevel 1 (
    echo Installiere benoetigte Pakete...
    pip install -r requirements.txt --quiet
    if errorlevel 1 (
        echo FEHLER: Konnte Pakete nicht installieren.
        pause
        exit /b 1
    )
)

REM Starte die Anwendung
echo Starte Organigramm-Generator...
python main.py

REM Deaktiviere virtuelle Umgebung
call venv\Scripts\deactivate.bat

endlocal
