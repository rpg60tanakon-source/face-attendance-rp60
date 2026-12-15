@echo off
title Thai ID card bridge
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0idcard-bridge.ps1"
pause
