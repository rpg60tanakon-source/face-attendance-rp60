@echo off
powershell.exe -NoProfile -Command "Stop-ScheduledTask -TaskName FaceAttendance-IDCard -ErrorAction SilentlyContinue; Unregister-ScheduledTask -TaskName FaceAttendance-IDCard -Confirm:$false; Write-Host Removed"
pause
