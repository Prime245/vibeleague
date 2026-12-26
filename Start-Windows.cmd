@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Install Node.js 24 from nodejs.org first.
 pause
 exit /b 1
)
if not exist node_modules\esbuild (
 call npm ci
 if errorlevel 1 (
  echo Installation failed. Check your internet connection.
  pause
  exit /b 1
 )
)
echo Wait for the VibeLeague address below and open it in your browser.
call npm start
pause
