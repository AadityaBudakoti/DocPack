@echo off
rem DocPack launcher: double-click to open the workbench. Extra arguments go to docpack
rem (e.g. docpack.bat merge a.pdf b.pdf -o both.pdf).
setlocal
cd /d "%~dp0"
set "PY=python"
where py >nul 2>nul && set "PY=py -3"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -c "import tesserocr, pypandoc, pdfplumber, openpyxl, defusedxml, xlsxwriter, reportlab, pptx" >nul 2>nul
  if not errorlevel 1 goto run
  goto install
)
echo First run: setting up DocPack's private Python environment (needs the internet once)...
%PY% -m venv .venv || goto nopython
:install
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -q -r requirements.txt || goto pipfail
:run
".venv\Scripts\python.exe" -m docpack %*
exit /b %errorlevel%
:nopython
echo DocPack needs Python 3.11 or newer. Install it from python.org and tick "Add python.exe to PATH".
pause
exit /b 1
:pipfail
echo Couldn't install DocPack's packages. Check your internet connection and run docpack.bat again.
rem Keep the environment intact so a failed dependency upgrade can be retried.
pause
exit /b 1
