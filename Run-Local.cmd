@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "EXE=%CD%\release\Kawarimi-Local\Kawarimi-Local.exe"
if not exist "%EXE%" (
    echo Run Build-Local.cmd first.
    pause
    exit /b 1
)
if not defined KAWARIMI_ASSETS set "KAWARIMI_ASSETS=%APPDATA%\dev.kawarimi.app\assets"
if not defined KAWARIMI_COMFY set "KAWARIMI_COMFY=%APPDATA%\dev.kawarimi.app\comfy"
if not exist "%KAWARIMI_ASSETS%\." goto missing
if not exist "%KAWARIMI_COMFY%\venv\Scripts\python.exe" goto missing
set "KAWARIMI_JOBS=%CD%\local-data\jobs"
set "KAWARIMI_CLIPS=%CD%\local-data\clips"
echo Shared models: "%KAWARIMI_ASSETS%"
echo Shared runtime: "%KAWARIMI_COMFY%"
echo Close the original app. ComfyUI will write logs and runtime files to its shared folder.
choice /C YN /M "Start Kawarimi Local"
if errorlevel 2 exit /b 0
if errorlevel 1 start "" "%EXE%"
exit /b 0
:missing
echo Missing existing assets or ComfyUI. Check the junction and KAWARIMI_ASSETS / KAWARIMI_COMFY.
pause
exit /b 1
