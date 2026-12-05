@echo off
rem ASC-TEDDS runner. Double-click to pick a *.tedds-job.json, or drag a job file onto this file.
rem © 2026 TPS Structures Ltd (Software tools division). All rights reserved. Licensed for use by Ascenditur Ltd; ownership remains with TPS Structures Ltd.
setlocal
chcp 65001 >nul
title ASC-TEDDS runner
cd /d "%~dp0"

set "PYEXE="
py -3 -c "import sys" >nul 2>nul && set "PYEXE=py -3"
if not defined PYEXE (
  python -c "import sys" >nul 2>nul && set "PYEXE=python"
)
if not defined PYEXE (
  echo Python 3 was not found.
  echo Install Python 3 ^(64-bit^) from python.org, then run "Install requirements.bat".
  echo.
  pause
  exit /b 1
)

if "%~1"=="" (
  %PYEXE% "%~dp0runner\tedds_runner.py"
) else (
  %PYEXE% "%~dp0runner\tedds_runner.py" "%~1" %2 %3 %4 %5
)
set "RC=%ERRORLEVEL%"

rem Belt and braces: the runner closes the Tedds it started; this only reports anything left.
tasklist /FI "IMAGENAME eq TeddsCalc.exe" 2>nul | find /I "TeddsCalc.exe" >nul && echo NOTE: a TeddsCalc.exe is still running (not started by this run, or could not be closed).

echo.
pause
exit /b %RC%
