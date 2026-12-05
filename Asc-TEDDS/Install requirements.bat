@echo off
rem ASC-TEDDS: installs the Python packages the runner needs (pywin32, pypdf). Run once per PC.
rem © 2026 TPS Structures Ltd (Software tools division). All rights reserved. Licensed for use by Ascenditur Ltd; ownership remains with TPS Structures Ltd.
setlocal
chcp 65001 >nul
title ASC-TEDDS - install requirements
echo © 2026 TPS Structures Ltd (Software tools division). All rights reserved. Licensed for use by Ascenditur Ltd; ownership remains with TPS Structures Ltd.
echo.

set "PYEXE="
py -3 -c "import sys" >nul 2>nul && set "PYEXE=py -3"
if not defined PYEXE (
  python -c "import sys" >nul 2>nul && set "PYEXE=python"
)
if not defined PYEXE (
  echo Python 3 is not installed on this PC.
  echo.
  echo Install Python 3 ^(64-bit^) from https://www.python.org/downloads/windows/
  echo and tick "Add python.exe to PATH" during setup. Then run this file again.
  echo.
  pause
  exit /b 1
)

echo Using:
%PYEXE% -c "import sys; print(' ', sys.executable, sys.version.split()[0], '64-bit' if sys.maxsize > 2**32 else '32-bit')"
echo.
echo Installing pywin32 and pypdf ...
%PYEXE% -m pip install --user --upgrade pywin32 pypdf
if errorlevel 1 (
  echo.
  echo The install failed. Check the internet connection and the messages above.
  pause
  exit /b 1
)

echo.
%PYEXE% -c "import win32com.client, pypdf; print('Check OK: pywin32 and pypdf are installed.')"
if errorlevel 1 (
  echo The packages installed but could not be loaded. Close this window and try again.
  pause
  exit /b 1
)
echo.
echo Done. You can now use "Run TEDDS.bat".
pause
