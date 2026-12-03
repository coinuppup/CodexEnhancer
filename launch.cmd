@echo off
setlocal
node.exe -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22 || a===22 && b>=13 ? 0 : 1)" >nul 2>&1 || (echo Node.js 22.13+ is required. & pause & exit /b 1)
node.exe "%~dp0compat\launch-config.mjs" --interactive
if not "%errorlevel%"=="2" goto finish
choice /c YN /n /m "Codex is still in the tray. End its background processes and restart? [Y/N] "
if not "%errorlevel%"=="1" exit /b 2
node.exe "%~dp0compat\launch-config.mjs" --interactive --force-restart
:finish
if errorlevel 1 (pause & exit /b 1)
