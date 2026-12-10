@echo off
rem DocPack launcher: double-click to open the workbench. Extra arguments go to docpack
rem (e.g. docpack.bat merge a.pdf b.pdf -o both.pdf).
setlocal
cd /d "%~dp0"
set "PY=python"
where py >nul 2>nul && set "PY=py -3"
if exist ".venv\Scripts\python.exe" goto run
echo First run: setting up DocPack's private Python environment (needs the internet once)...
%PY% -m venv .venv || goto nopython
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
rmdir /s /q .venv
pause
exit /b 1
