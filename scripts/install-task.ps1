# Registers a daily Windows scheduled task for the current user that runs the radar.
# Runs only while you are logged on (no password is stored). If the computer was off
# at the scheduled time, it runs as soon as possible afterwards.
#
#   powershell -ExecutionPolicy Bypass -File scripts\install-task.ps1 -Config C:\path\to\config.json [-At 08:00]
#   powershell -ExecutionPolicy Bypass -File scripts\install-task.ps1 -Remove

param(
  [string]$Config,
  [string]$At = "08:00",
  [string]$TaskName = "job-radar",
  [switch]$Remove
)

$ErrorActionPreference = "Stop"

if ($Remove) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
  Write-Output "Removed scheduled task '$TaskName'."
  return
}

if (-not $Config) { throw "Pass -Config <path to config.json>." }
$Config = (Resolve-Path -LiteralPath $Config).Path
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..")).Path
$script = Join-Path $repo "bin\radar.mjs"
$node = (Get-Command node -ErrorAction Stop).Source
if ($At -notmatch '^\d{2}:\d{2}$') { throw "-At must look like 08:00." }

$action = New-ScheduledTaskAction -Execute $node -Argument "`"$script`" --config `"$Config`"" -WorkingDirectory $repo
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
  -Description "Daily remote-job digest (job-radar). Never applies to jobs." -Force | Out-Null
Write-Output "Scheduled '$TaskName' daily at $At for $env:USERNAME. Digest folder: $(Split-Path $Config)"
