# Register a Task Scheduler job that starts the ID card bridge (hidden) every time this user logs on.
$ps1 = Join-Path $PSScriptRoot 'idcard-bridge.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$ps1`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'FaceAttendance-IDCard' -Description 'Thai ID card bridge for face-attendance-rp60' -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName 'FaceAttendance-IDCard'
Write-Host 'Installed: the ID card bridge will start automatically at every logon (task FaceAttendance-IDCard).'
