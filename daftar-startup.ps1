param(
  [string]$ExePath = "$PSScriptRoot\dist\MikuSapa-win32-x64\MikuSapa.exe",
  [int]$DelaySeconds = 15
)

if (-not (Test-Path $ExePath)) {
  Write-Host "File tidak ditemukan: $ExePath"
  Write-Host "Jalankan 'npm run pack' dulu, atau beri path lewat -ExePath."
  exit 1
}

$action = New-ScheduledTaskAction -Execute $ExePath -WorkingDirectory (Split-Path $ExePath)
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$trigger.Delay = "PT$($DelaySeconds)S"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)

Register-ScheduledTask -TaskName "MikuSapa" -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Write-Host "Selesai. Miku akan menyapa $DelaySeconds detik setelah kamu login."
Write-Host "Untuk menghapus: Unregister-ScheduledTask -TaskName MikuSapa -Confirm:`$false"
