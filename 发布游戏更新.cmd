@echo off
cd /d "%~dp0"
if not exist node_modules\fflate (
  call npm ci
  if errorlevel 1 goto done
)
node scripts/publish.mjs
:done
pause
