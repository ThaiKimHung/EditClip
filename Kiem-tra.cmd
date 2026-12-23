@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Kiem tra LumaCut
"%~dp0bin\node.exe" "%~dp0src\server\check.cjs"
echo.
pause
