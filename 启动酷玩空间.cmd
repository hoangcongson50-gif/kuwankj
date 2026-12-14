@echo off
cd /d "%~dp0"
if not exist node_modules\yauzl (
  call npm ci
  if errorlevel 1 goto done
)
node scripts/launch.mjs
:done
pause
