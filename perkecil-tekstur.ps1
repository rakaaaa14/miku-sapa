param(
  [int]$Size = 2048
)

Add-Type -AssemblyName System.Drawing

$texDir = Get-ChildItem -Path "$PSScriptRoot\model" -Recurse -Directory | Where-Object { $_.Name -like "*.4096" } | Select-Object -First 1
if (-not $texDir) {
  Write-Host "Folder tekstur (*.4096) tidak ditemukan di dalam folder model."
  exit 1
}

$backup = "$PSScriptRoot\backup_tekstur_4096"
if (-not (Test-Path $backup)) {
  New-Item -ItemType Directory -Path $backup | Out-Null
  Copy-Item "$($texDir.FullName)\*.png" $backup
  Write-Host "File asli disalin ke: $backup"
} else {
  Write-Host "Cadangan sudah ada, memakai file asli dari: $backup"
}

foreach ($f in Get-ChildItem "$backup\*.png") {
  $src = [System.Drawing.Image]::FromFile($f.FullName)
  $w = $Size
  $h = [int][math]::Round($src.Height * $Size / $src.Width)
  $dst = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($dst)
  $g.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $ia = New-Object System.Drawing.Imaging.ImageAttributes
  $ia.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)
  $rect = New-Object System.Drawing.Rectangle 0, 0, $w, $h
  $g.DrawImage($src, $rect, 0, 0, $src.Width, $src.Height, [System.Drawing.GraphicsUnit]::Pixel, $ia)
  $g.Dispose()
  $ia.Dispose()
  $src.Dispose()
  $dst.Save((Join-Path $texDir.FullName $f.Name), [System.Drawing.Imaging.ImageFormat]::Png)
  $dst.Dispose()
  Write-Host "Selesai: $($f.Name) -> ${w}x${h}"
}

Write-Host ""
Write-Host "Semua tekstur diperkecil jadi $Size piksel. File asli aman di folder backup_tekstur_4096."
Write-Host "Untuk mengembalikan: salin isi backup_tekstur_4096 ke $($texDir.FullName)"
