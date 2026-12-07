const { app, BrowserWindow, screen, ipcMain } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const WIN_W = 560;
const WIN_H_MAX = 700;
const MARGIN = 10;
const SAFETY_QUIT_MS = 60000;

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

function createWindow(port) {
  const area = screen.getPrimaryDisplay().workArea;
  const WIN_H = Math.min(WIN_H_MAX, area.height - 2 * MARGIN);
  const win = new BrowserWindow({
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

  win.webContents.on('console-message', (...args) => {
    const msg = args.length === 1 ? args[0].message : args[2];
    console.log('[renderer]', msg);
  });
  win.webContents.on('render-process-gone', (e, details) => {
    console.log('[renderer berhenti]', details.reason, details.exitCode);
  });

  win.setIgnoreMouseEvents(true);
  win.setAlwaysOnTop(true, 'screen-saver');
  win.loadURL('http://127.0.0.1:' + port + '/');
  win.once('ready-to-show', () => win.showInactive());
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  ipcMain.on('done', () => app.quit());
  app.on('child-process-gone', (e, details) => {
    console.log('[proses berhenti]', details.type, details.reason, details.exitCode);
  });

  app.whenReady().then(async () => {
    const port = await startServer();
    createWindow(port);
    setTimeout(() => app.quit(), SAFETY_QUIT_MS);
  });

  app.on('window-all-closed', () => app.quit());
}
