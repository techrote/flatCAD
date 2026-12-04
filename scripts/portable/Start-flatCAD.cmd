@echo off
setlocal
cd /d "%~dp0"
echo Open http://127.0.0.1:4173/ in Firefox or Chromium after the server starts.
echo Keep this window open while using flatCAD. Ctrl+C stops the server.
"%~dp0runtime\node.exe" "%~dp0serve.mjs" 4173
if errorlevel 1 pause
