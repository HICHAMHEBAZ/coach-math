@echo off
rem Starts the maths coach on this computer only. Close this window to stop it.
cd /d "%~dp0"
if not exist node_modules call npm ci
echo Maths coach: open http://localhost:8000
node boot.mjs --local
pause
