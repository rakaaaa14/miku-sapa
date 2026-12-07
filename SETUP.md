# Panduan Pemasangan Miku Sapa

## Struktur akhir folder

```
miku-sapa/
  main.js
  preload.js
  index.html
  renderer.js
  package.json
  daftar-startup.ps1
  live2dcubismcore.min.js     <- kamu unduh sendiri
  model/                      <- isi file model Miku (kamu unduh sendiri)
  sounds/greeting.mp3         <- opsional
  node_modules/               <- muncul otomatis setelah npm install
```

## Langkah

1. Pasang Node.js LTS (nodejs.org). Cek: buka Command Prompt, ketik `node -v`.
2. Pasang VS Code (opsional, untuk melihat/edit kode).
3. Unduh model Hatsune Miku versi FREE dari halaman Live2D Cubism Sample Data. Ekstrak seluruh isinya ke folder `model/`. Pastikan ada file berakhiran `.model3.json`.
4. Unduh Cubism SDK for Web dari situs Live2D, ambil `live2dcubismcore.min.js` (ada di folder Core), taruh di folder utama `miku-sapa`.
5. Salin semua file kode (main.js, preload.js, index.html, renderer.js, package.json, daftar-startup.ps1) ke folder `miku-sapa`.
6. Buka Command Prompt di folder `miku-sapa` dan jalankan: `npm install`
7. Uji: `npm start`. Miku harus muncul di pojok kanan bawah, menyapa, lalu menghilang sendiri.
8. Bungkus jadi program: `npm run pack`. Hasil: `dist\MikuSapa-win32-x64\MikuSapa.exe`.
9. Buka PowerShell sebagai Administrator, masuk ke folder `miku-sapa`, jalankan:
   `powershell -ExecutionPolicy Bypass -File .\daftar-startup.ps1`
10. Restart laptop untuk menguji. Miku akan menyapa sekitar 15 detik setelah login.

## Mengubah pengaturan

Di `renderer.js` bagian `CONFIG`: ukuran model (`modelHeightRatio`), lama tampil (`visibleMs`), FPS (`fps`), file suara (`soundFile`).
Teks sapaan ada di fungsi `greetingText()`.

## Menghapus dari startup

PowerShell Administrator: `Unregister-ScheduledTask -TaskName MikuSapa -Confirm:$false`
