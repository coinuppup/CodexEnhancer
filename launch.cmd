@echo off
setlocal
where node.exe >nul 2>&1 || (echo Node.js 22.13+ is required. & pause & exit /b 1)
node.exe "%~dp0compat\launch-config.mjs" --interactive
if errorlevel 1 (pause & exit /b 1)
