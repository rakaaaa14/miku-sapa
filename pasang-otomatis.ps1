# Memasang Miku Menyapa agar muncul OTOMATIS:
#   1) setelah login (laptop baru menyala dari shutdown, sesudah memasukkan password)
#   2) setelah layar kunci dibuka (laptop bangun dari sleep, sesudah memasukkan password)
#
# Jalankan lewat PowerShell sebagai Administrator, dari folder proyek:
#   cd C:\miku-sapa
#   .\pasang-otomatis.ps1
#
# Opsi:
#   -ExePath "C:\...\MikuSapa.exe"   jika exe tidak ditemukan otomatis
#   -DelayLogonDetik 15              jeda setelah login (default 15)
#   -PakaiResume                     tambahan: juga muncul saat bangun dari sleep
#                                    TANPA layar kunci (jika laptop tidak minta password)
#   -Hapus                           menghapus tugas ini
param(
  [string]$ExePath = '',
  [int]$DelayLogonDetik = 15,
  [switch]$PakaiResume,
  [switch]$Hapus
)

$ErrorActionPreference = 'Stop'
$namaTugas = 'MikuSapaOtomatis'
# Nama tugas dari skrip lama, dihapus agar Miku tidak muncul dua kali
$tugasLama = @('MikuSapa', 'MikuSapaStartup', 'MikuSapaBangunSleep')

foreach ($n in $tugasLama + $namaTugas) {
  if (Get-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue) {
    Unregister-ScheduledTask -TaskName $n -Confirm:$false
    Write-Host "Tugas lama dihapus: $n"
  }
}
if ($Hapus) { Write-Host 'Selesai (tugas dihapus).'; return }

if (-not $ExePath) {
  $cari = Get-ChildItem -Path $PSScriptRoot -Recurse -Filter 'MikuSapa.exe' -ErrorAction SilentlyContinue |
    Select-Object -First 1
  if ($cari) { $ExePath = $cari.FullName }
}
if (-not $ExePath -or -not (Test-Path $ExePath)) {
  throw 'MikuSapa.exe tidak ditemukan. Jalankan "npm run pack" dulu, atau isi -ExePath.'
}

$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $ExePath -WorkingDirectory (Split-Path $ExePath)
$kelasSesi = Get-CimClass -ClassName MSFT_TaskSessionStateChangeTrigger -Namespace Root/Microsoft/Windows/TaskScheduler

# Pemicu 1: login (setelah password dimasukkan)
$pemicuLogin = New-ScheduledTaskTrigger -AtLogOn -User $user
$pemicuLogin.Delay = ('PT{0}S' -f $DelayLogonDetik)

# Pemicu 2: layar kunci dibuka (setelah password dimasukkan, mis. sesudah sleep)
$pemicuUnlock = New-CimInstance -CimClass $kelasSesi -ClientOnly
$pemicuUnlock.Enabled = $true
$pemicuUnlock.StateChange = 8        # 8 = SessionUnlock
$pemicuUnlock.UserId = $user
$pemicuUnlock.Delay = 'PT2S'

$pemicu = @($pemicuLogin, $pemicuUnlock)

# Opsional: bangun dari sleep tanpa layar kunci
if ($PakaiResume) {
  $kelasEvent = Get-CimClass -ClassName MSFT_TaskEventTrigger -Namespace Root/Microsoft/Windows/TaskScheduler
  $pemicuResume = New-CimInstance -CimClass $kelasEvent -ClientOnly
  $pemicuResume.Enabled = $true
  $pemicuResume.Subscription = @"
<QueryList><Query Id="0" Path="System"><Select Path="System">*[System[Provider[@Name='Microsoft-Windows-Power-Troubleshooter'] and EventID=1]]</Select></Query></QueryList>
"@
  $pemicuResume.Delay = 'PT8S'
  $pemicu += $pemicuResume
}

# Laptop: tetap jalan saat memakai baterai; jangan jalan dobel
$setelan = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $namaTugas -Action $action -Trigger $pemicu `
  -Settings $setelan -Principal $principal -Force | Out-Null

Write-Host "Tugas '$namaTugas' terdaftar."
Write-Host "Program : $ExePath"
Write-Host 'Pemicu  : login (+15 detik) dan buka kunci layar'
if ($PakaiResume) { Write-Host 'Tambahan: bangun dari sleep tanpa layar kunci' }
Write-Host 'Uji     : tekan Win+L lalu buka kunci, atau restart laptop.'
