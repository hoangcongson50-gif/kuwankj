@echo off
cd /d "%~dp0"
if not exist node_modules\esbuild-wasm\esbuild.wasm goto install
if not exist node_modules\@fontsource\lilita-one\index.css goto install
if not exist node_modules\postprocessing\build\index.js goto install
if exist node_modules\@fontsource\nunito\index.css goto launch
:install
call npm ci
if errorlevel 1 goto done
:launch
node scripts/launch.mjs
:done
pause
