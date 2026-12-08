@echo off
title SHOPOS - Smart Retail Operating System v1.0
echo ============================================================
echo   SHOPOS - Smart Retail Operating System
echo   Your Shop. Your Profit. Your Control.
echo ============================================================
echo.
echo Starting SHOPOS Local Production Server on http://localhost:3000 ...
echo.

cd /d "%~dp0"
start "" http://localhost:3000
where node >nul 2>nul
if %errorlevel%==0 (
  node backend\src\server.js
) else (
  "%~dp0bin\node.cmd" backend\src\server.js
)
pause
