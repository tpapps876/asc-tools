@echo off
rem Builds "Run TEDDS.exe" from ..\..\runner\tedds_runner.py. Output: dist\Run TEDDS.exe
cd /d "%~dp0"
py -3 -m PyInstaller --noconfirm --clean --onefile --console --name "Run TEDDS" ^
  --version-file version_info.txt ^
  --hidden-import win32timezone --hidden-import pythoncom --hidden-import pywintypes ^
  --collect-submodules win32com --hidden-import openpyxl --hidden-import pypdf ^
  --add-data "..\..\..\data;data" ^
  --specpath . --workpath work --distpath dist ^
  ..\..\runner\tedds_runner.py
