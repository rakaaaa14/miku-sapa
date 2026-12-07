const {
  app, BrowserWindow, screen, ipcMain, Tray, Menu, nativeImage, globalShortcut, dialog
} = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

// ---------------------------------------------------------------
// PENGATURAN (ubah di sini)
// ---------------------------------------------------------------
const HOTKEY = 'Control+Alt+M';        // pintasan keyboard untuk memanggil Miku
const MODE_SAAT_MULAI = 'mulai';       // 'mulai' = info singkat, 'sapa' = sapaan okaeri, null = tidak muncul
const SAFETY_CLOSE_MS = 30000;         // jendela dipaksa tutup bila renderer macet
const WIN_W = 560;
const WIN_H_MAX = 700;
const MARGIN = 10;

const ROOT = __dirname;
let port = 0;
let win = null;       // jendela Miku (hanya ada saat Miku tampil)
let tray = null;      // ikon di system tray (menetap)

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.moc3': 'application/octet-stream',
  '.motion3.json': 'application/json'
};

// Ikon cadangan (dipakai bila assets/tray.png tidak ditemukan)
const TRAY_FALLBACK_B64 =
  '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';

function findModel(dir, rel) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return null;
  }
  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith('.model3.json')) {
      return rel ? rel + '/' + entry.name : entry.name;
    }
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      const found = findModel(
        path.join(dir, entry.name),
        rel ? rel + '/' + entry.name : entry.name
      );
      if (found) return found;
    }
  }
  return null;
}

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let urlPath;
      try {
        urlPath = decodeURIComponent(req.url.split('?')[0]);
      } catch (e) {
        res.writeHead(400);
        return res.end();
      }

      if (urlPath === '/__find-model') {
        const found = findModel(path.join(ROOT, 'model'), 'model');
        const encoded = found
          ? found.split('/').map(encodeURIComponent).join('/')
          : null;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ path: encoded }));
      }

      const target = path.normalize(
        path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath)
      );
      if (target !== ROOT && !target.startsWith(ROOT + path.sep)) {
        res.writeHead(403);
        return res.end();
      }

      fs.readFile(target, (err, data) => {
        if (err) {
          res.writeHead(404);
          return res.end();
        }
        const lower = target.toLowerCase();
        const type = lower.endsWith('.motion3.json')
          ? MIME['.motion3.json']
          : MIME[path.extname(lower)] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': type });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

// ---------------------------------------------------------------
// Jendela Miku: dibuat saat dipanggil, dihancurkan setelah selesai
// (supaya tekstur dan memori GPU dilepas lagi)
// ---------------------------------------------------------------
function summon(mode) {
  if (win && !win.isDestroyed()) {
    console.log('[miku] sudah tampil, panggilan "' + mode + '" diabaikan');
    return;
  }
  const area = screen.getPrimaryDisplay().workArea;
  const WIN_H = Math.min(WIN_H_MAX, area.height - 2 * MARGIN);
  const w = new BrowserWindow({
    width: WIN_W,
    height: WIN_H,
    x: area.x + area.width - WIN_W - MARGIN,
    y: area.y + area.height - WIN_H - MARGIN,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      contextIsolation: true,
      autoplayPolicy: 'no-user-gesture-required'
    }
  });
  win = w;

  w.webContents.on('console-message', (...args) => {
    const msg = args.length === 1 ? args[0].message : args[2];
    console.log('[renderer]', msg);
  });
  w.webContents.on('render-process-gone', (e, details) => {
    console.log('[renderer berhenti]', details.reason, details.exitCode);
    if (!w.isDestroyed()) w.destroy();
  });

  const safety = setTimeout(() => {
    if (!w.isDestroyed()) {
      console.log('[miku] batas waktu aman tercapai, jendela ditutup paksa');
      w.destroy();
    }
  }, SAFETY_CLOSE_MS);
  w.on('closed', () => {
    clearTimeout(safety);
    if (win === w) win = null;
  });

  w.setIgnoreMouseEvents(true);
  w.setAlwaysOnTop(true, 'screen-saver');
  w.loadURL('http://127.0.0.1:' + port + '/?mode=' + encodeURIComponent(mode));
  w.once('ready-to-show', () => w.showInactive());
}

// ---------------------------------------------------------------
// Tray
// ---------------------------------------------------------------
function loadTrayIcon() {
  let img = nativeImage.createFromPath(path.join(ROOT, 'assets', 'tray.png'));
  if (img.isEmpty()) {
    console.log('[tray] assets/tray.png tidak ditemukan, pakai ikon cadangan');
    img = nativeImage.createFromDataURL('data:image/png;base64,' + TRAY_FALLBACK_B64);
  }
  return img;
}

function cekMemori() {
  const metrik = app.getAppMetrics();
  const mb = (kb) => (kb / 1024).toFixed(0);
  let total = 0;
  const baris = metrik.map((p) => {
    const kb = (p.memory && p.memory.workingSetSize) || 0;
    total += kb;
    return '  ' + p.type + ': ' + mb(kb) + ' MB';
  });
  const teks = 'Total: ' + mb(total) + ' MB\n\n' + baris.join('\n') +
    '\n\n' + (win && !win.isDestroyed() ? '(Miku sedang tampil)' : '(Miku sedang tidak tampil)');
  console.log('[memori]\n' + teks);
  dialog.showMessageBox({
    type: 'info',
    title: 'Pemakaian memori Miku Asisten',
    message: 'Pemakaian memori program ini',
    detail: teks,
    buttons: ['OK']
  });
}

function buatTray(hotkeyOk) {
  tray = new Tray(loadTrayIcon());
  tray.setToolTip(
    hotkeyOk
      ? 'Miku Asisten (klik atau ' + HOTKEY + ' untuk memanggil)'
      : 'Miku Asisten (klik untuk memanggil; ' + HOTKEY + ' dipakai aplikasi lain)'
  );
  const menu = Menu.buildFromTemplate([
    { label: 'Panggil Miku' + (hotkeyOk ? '   (' + HOTKEY + ')' : ''), click: () => summon('panggil') },
    { label: 'Cek pemakaian memori', click: cekMemori },
    { type: 'separator' },
    { label: 'Keluar', click: () => app.quit() }
  ]);
  tray.setContextMenu(menu);
  tray.on('click', () => summon('panggil'));
}

// ---------------------------------------------------------------
// Aplikasi
// ---------------------------------------------------------------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.setAppUserModelId('com.raka.mikuasisten');

  ipcMain.on('done', (e) => {
    const w = BrowserWindow.fromWebContents(e.sender);
    if (w && !w.isDestroyed()) w.close();
  });

  // Menjalankan program ini lagi (mis. klik dua kali shortcut) = memanggil Miku
  app.on('second-instance', () => summon('panggil'));

  app.on('child-process-gone', (e, details) => {
    console.log('[proses berhenti]', details.type, details.reason, details.exitCode);
  });

  // Program tetap hidup di tray walau jendela Miku sudah ditutup
  app.on('window-all-closed', () => {});
  app.on('will-quit', () => globalShortcut.unregisterAll());

  app.whenReady().then(async () => {
    port = await startServer();

    let hotkeyOk = false;
    try {
      hotkeyOk = globalShortcut.register(HOTKEY, () => summon('panggil'));
    } catch (e) {
      console.log('[hotkey] gagal mendaftar:', e && e.message);
    }
    console.log('[hotkey] ' + HOTKEY + (hotkeyOk ? ' aktif' : ' GAGAL (mungkin dipakai aplikasi lain)'));

    buatTray(hotkeyOk);
    if (MODE_SAAT_MULAI) summon(MODE_SAAT_MULAI);
  });
}
