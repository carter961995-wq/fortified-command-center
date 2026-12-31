@echo off
setlocal
title Fortified Command Center
set "NODE_OPTIONS="
set "NODE_PATH="
set "NODE_USE_ENV_PROXY="
set "NODE_EXTRA_CA_CERTS="
if not exist "%~dp0runtime\node.exe" (
  echo Extract the entire ZIP first. The included Node runtime was not found.
  pause
  exit /b 1
)
"%~dp0runtime\node.exe" "%~dp0start.cjs"
if errorlevel 1 (
  echo The Command Center could not start. Keep this message for support.
  pause
  exit /b 1
)
exit /b 0
