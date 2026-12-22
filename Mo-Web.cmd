@echo off
cd /d "%~dp0"
start "LumaWeb" /min "%~dp0bin\node.exe" "%~dp0src\server\server.cjs"
