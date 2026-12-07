const CONFIG = {
  fps: 30,
  modelHeightRatio: 0.78,
  bubbleDelayMs: 600,
  visibleMs: 7000,
  fadeOutMs: 900,
  soundFile: 'sounds/okaeri-fix.mp3',
  animate: true,
  // Tampilan lebih besar: hanya bagian atas badan (crop) yang dipakai mengisi jendela.
  // cropFraction = bagian tinggi model yang terlihat (0.62 = sampai sekitar paha).
  // Perkecil untuk zoom lebih dekat, perbesar untuk menampilkan lebih banyak badan.
  cropFraction: 0.62,
  // Ruang kosong di atas kepala (untuk balon ucapan), sebagai bagian tinggi jendela
  topMarginRatio: 0.16,
  // MODE UJI: menampilkan Pose1..pose8 dan beberapa ekspresi bergantian (2 detik
  // tiap item, namanya tampil di balon) untuk mencari pose melambai. Setel false setelahnya.
  poseTest: false,
  // Sembunyikan kotak kredit/watermark di dekat pundak.
  hideWatermark: true,
  // ID mesh watermark. Dari analisis file model: bagian "Part50" hanya berisi
  // dua mesh ini, digambar paling atas (urutan 500) sebagai kotak kredit.
  watermarkMeshIds: ['ArtMesh198', 'ArtMesh385'],
  // Teks nama pembuat ternyata drawable lain. Dua lapis penanganan:
  // 1) parameter Watermark = 1 menggeser teks keluar kanvas, lalu gambar
  //    dipotong seukuran kanvas model (meniru VTube Studio).
  clipToCanvas: true,
  // 2) cadangan: isi indeks drawable teks di sini setelah membaca log
  //    "Kandidat watermark" di terminal, mis. [120, 121]
  extraHideIndices: [],
  // Cetak daftar drawable yang menimpa area kotak watermark (untuk diagnosa)
  debugWatermark: false,
  // Cetak daftar semua parameter model ke terminal (hanya untuk diagnosa)
  debugParams: false
};

window.addEventListener('error', (e) => {
  console.error('ERROR: ' + ((e.error && e.error.stack) || e.message));
});
window.addEventListener('unhandledrejection', (e) => {
  console.error('PROMISE ERROR: ' + ((e.reason && e.reason.stack) || e.reason));
});

// Mode tampil, dikirim dari main.js lewat alamat (?mode=...):
//   sapa    = sapaan sesuai jam + suara okaeri (seperti v1)
//   panggil = dipanggil lewat hotkey / klik tray
//   mulai   = saat program baru dinyalakan
const MODE = new URLSearchParams(location.search).get('mode') || 'sapa';
const MODES = {
  sapa: { text: () => greetingText(), sound: true, visibleMs: 7000 },
  panggil: { text: () => 'Ya, ada apa?', sound: false, visibleMs: 5000 },
  mulai: { text: () => 'Aku aktif di tray. Panggil aku dengan Ctrl+Alt+M ya!', sound: false, visibleMs: 6500 }
};
const MODE_CFG = MODES[MODE] || MODES.sapa;

function greetingText() {
  const hour = new Date().getHours();
  let salam;
  if (hour >= 4 && hour < 11) salam = 'Selamat pagi!';
  else if (hour >= 11 && hour < 15) salam = 'Selamat siang!';
  else if (hour >= 15 && hour < 18) salam = 'Selamat sore!';
  else salam = 'Selamat malam!';
  return salam + ' Selamat datang kembali~';
}

function pickGreetingMotion(model) {
  const defs = model.internalModel.motionManager.definitions || {};
  const groups = Object.keys(defs);
  const preferred = ['Greeting', 'Hello', 'Tap', 'TapBody', 'Flick'];
  for (const name of preferred) {
    if (groups.includes(name)) return name;
  }
  const nonIdle = groups.find((g) => g.toLowerCase() !== 'idle');
  return nonIdle || groups[0] || null;
}

function playSound() {
  try {
    const audio = new Audio(CONFIG.soundFile);
    audio.volume = 0.8;
    audio.play().catch(() => {});
  } catch (e) {}
}

// ---------------------------------------------------------------
// PERBAIKAN UTAMA
// Cubism Core versi 6 memindahkan "renderOrders" dari model.drawables
// ke model.renderOrders. pixi-live2d-display 0.4.0 masih membaca
// model.drawables.renderOrders (jadi undefined) sehingga gambar pertama
// langsung error: "Cannot read properties of undefined (reading '0')".
// Di sini nilainya dipasang kembali di tempat yang dicari library.
// ---------------------------------------------------------------
function patchCubismCore6(model) {
  const cm = model.internalModel.coreModel;
  const raw = (cm.getModel && cm.getModel()) || cm._model;
  if (raw && raw.drawables && !raw.drawables.renderOrders && raw.renderOrders) {
    raw.drawables.renderOrders = raw.renderOrders;
    console.log('Patch Core 6: drawables.renderOrders dipasang (' + raw.renderOrders.length + ' item)');
  }
  return raw;
}

// ---------------------------------------------------------------
// Animasi lewat kode: miring kepala, senyum, pipi merona, mulut
// ---------------------------------------------------------------
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

function makeParamSetter(raw) {
  const p = raw.parameters;
  const index = new Map();
  p.ids.forEach((id, i) => index.set(String(id).toLowerCase(), i));
  return (names, v) => {
    for (const n of names) {
      const i = index.get(n.toLowerCase());
      if (i !== undefined) {
        p.values[i] = Math.max(p.minimumValues[i], Math.min(p.maximumValues[i], v));
        return true;
      }
    }
    return false;
  };
}

// ---------------------------------------------------------------
// WATERMARK
// Parameter "Watermark" di model ini hanya MENGGESER kotak kredit keluar
// dari kanvas (dipakai VTube Studio, yang memotong gambar di luar kanvas).
// Aplikasi kita tidak memotong, jadi kotaknya tetap terlihat. Solusinya:
// setelah setiap pembaruan model, opasitas mesh watermark dipaksa 0.
// ---------------------------------------------------------------
function hideDrawablesById(model, raw, idList, extraIndices) {
  const ids = Array.from(raw.drawables.ids).map(String);
  const targets = idList.map((id) => ids.indexOf(id)).filter((i) => i >= 0);
  const found = targets.length;
  for (const i of extraIndices || []) {
    if (i >= 0 && i < ids.length && !targets.includes(i)) targets.push(i);
  }
  console.log(
    'Watermark: ' + found + ' dari ' + idList.length +
    ' mesh ditemukan dan disembunyikan (indeks: ' + targets.join(', ') + ')'
  );
  if (targets.length === 0) return;

  const zeroOut = () => {
    const op = raw.drawables.opacities;
    for (const i of targets) op[i] = 0;
  };

  const cm = model.internalModel.coreModel;
  const originalUpdate = cm.update.bind(cm);
  cm.update = function (...args) {
    const result = originalUpdate(...args);
    zeroOut();
    return result;
  };
  zeroOut();
}

// Diagnosa: daftar drawable yang tumpang tindih dengan kotak watermark
// (mesh 483) dan masih terlihat. Teks nama pembuat pasti salah satunya.
function logWatermarkCandidates(raw, boxId) {
  const d = raw.drawables;
  const ids = Array.from(d.ids).map(String);
  const box = ids.indexOf(boxId);
  if (box < 0) return;
  const bounds = (i) => {
    const v = d.vertexPositions[i];
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let k = 0; k < v.length; k += 2) {
      x0 = Math.min(x0, v[k]); x1 = Math.max(x1, v[k]);
      y0 = Math.min(y0, v[k + 1]); y1 = Math.max(y1, v[k + 1]);
    }
    return [x0, y0, x1, y1];
  };
  const b = bounds(box);
  const tex = d.textureIndices[box];
  const orders = raw.renderOrders || d.renderOrders;
  console.log('Kandidat watermark: kotak mesh ' + box + ' tekstur ' + tex +
    ' batas [' + b.map((n) => n.toFixed(2)).join(', ') + ']');
  const rows = [];
  for (let i = 0; i < ids.length; i++) {
    if (i === box || i === ids.indexOf('ArtMesh198')) continue;
    if (d.textureIndices[i] !== tex) continue;
    const o = bounds(i);
    const overlap = o[0] < b[2] && o[2] > b[0] && o[1] < b[3] && o[3] > b[1];
    if (!overlap) continue;
    rows.push('  idx ' + i + ' ' + ids[i] + ' urutan ' + (orders ? orders[i] : '?') +
      ' opasitas ' + Number(d.opacities[i]).toFixed(2) +
      ' ukuran ' + (o[2] - o[0]).toFixed(2) + 'x' + (o[3] - o[1]).toFixed(2));
  }
  console.log('Kandidat watermark (tekstur sama, tumpang tindih): ' + rows.length + '\n' + rows.join('\n'));
}

function applyPose(set, t) {
  const hello = ease((t - 0.4) / 0.5) * (1 - ease((t - 3.2) / 0.8));
  const smile = ease((t - 0.3) / 0.6);
  const talking = t > 0.8 && t < 3.4;

  set(['ParamAngleX'], Math.sin(t * 0.9) * 8);
  set(['ParamAngleY'], Math.sin(t * 0.7 + 1) * 4 + hello * 3);
  set(['ParamAngleZ'], Math.sin(t * 1.1) * 3 + hello * 10);
  set(['ParamBodyAngleX'], Math.sin(t * 0.9) * 3);
  set(['ParamBodyAngleZ'], Math.sin(t * 1.1) * 2);
  set(['ParamBreath'], (Math.sin(t * 1.6) + 1) / 2);
  set(['ParamMouthForm'], smile);
  // Senyum lebar ceria: mulut terbuka lebar saat bicara, tetap tersenyum sesudahnya
  set(['ParamMouthOpenY'], talking ? 0.35 + 0.35 * Math.abs(Math.sin(t * 10)) : 0.35 * smile);
  set(['Blush', 'ParamCheek', 'ParamBlush'], smile);
  set(['cheek'], smile);
  set(['sideBlush'], 0.6 * smile);
  // Pose lengan Pose2: satu tangan di dada, tangan lain terbuka menyambut.
  // (Model tidak punya pose lambaian; pose ini dipakai sebagai sapaan hangat.)
  const wPose = ease((t - 0.3) / 0.6) * (1 - ease((t - 6.0) / 0.8));
  set(['Pose2'], wPose);
  // Sembunyikan lengan bawaan sisi kiri layar agar tidak dobel dengan lengan Pose2
  set(['armshiddenR'], wPose);
}

// MODE UJI putaran 2: tiap item menyalakan satu atau beberapa parameter, sisanya 0.
// Nilai bisa berupa angka atau fungsi waktu (untuk simulasi goyangan lengan).
const wob = (t, hz) => (Math.sin(t * hz * 2 * Math.PI) + 1) / 2;
const POSE_TEST_ITEMS = [
  { label: 'Pose2 saja (pembanding)', p: { Pose2: 1 } },
  { label: 'Pose2 + armshiddenR', p: { Pose2: 1, armshiddenR: 1 } },
  { label: 'Pose2 + armshidden2', p: { Pose2: 1, armshidden2: 1 } },
  { label: 'Pose2 + armshiddenR + armshidden2', p: { Pose2: 1, armshiddenR: 1, armshidden2: 1 } },
  { label: 'Pose2 + HideDefault', p: { Pose2: 1, HideDefault: 1 } }
];
const POSE_TEST_STEP = 2;
let poseTestLabel = '';
function runPoseTest(set, t) {
  const idx = Math.min(POSE_TEST_ITEMS.length - 1, Math.max(0, Math.floor(t / POSE_TEST_STEP)));
  const all = new Set();
  POSE_TEST_ITEMS.forEach((it) => Object.keys(it.p).forEach((k) => all.add(k)));
  all.forEach((k) => set([k], 0));
  const cur = POSE_TEST_ITEMS[idx];
  for (const k of Object.keys(cur.p)) {
    const v = cur.p[k];
    set([k], typeof v === 'function' ? v(t) : v);
  }
  poseTestLabel = (idx + 1) + '/' + POSE_TEST_ITEMS.length + ': ' + cur.label;
}

let watermarkParamLogged = false;
function applyWatermarkParam(set) {
  const ok = set(['Watermark'], 1);
  if (!watermarkParamLogged) {
    watermarkParamLogged = true;
    console.log('Watermark: parameter Watermark ' + (ok ? 'ditemukan, diset 1' : 'TIDAK ditemukan'));
  }
}

(async () => {
  const stage = document.getElementById('stage');
  const bubble = document.getElementById('bubble');

  try {
    const W = window.innerWidth;
    const H = window.innerHeight;

    // Hemat memori GPU: matikan mipmap untuk 17 tekstur besar
    try {
      PIXI.settings.MIPMAP_TEXTURES = PIXI.MIPMAP_MODES.OFF;
    } catch (e) {}

    const app = new PIXI.Application({
      view: document.getElementById('c'),
      width: W,
      height: H,
      backgroundAlpha: 0,
      antialias: true,
      resolution: window.devicePixelRatio || 1,
      autoDensity: true
    });
    app.ticker.maxFPS = CONFIG.fps;

    const response = await fetch('/__find-model');
    const info = await response.json();
    if (!info.path) {
      throw new Error('File .model3.json tidak ditemukan di folder model/');
    }

    const model = await PIXI.live2d.Live2DModel.from(info.path, { autoInteract: false });

    // Wajib dipasang SEBELUM model ditambahkan ke stage (sebelum gambar pertama)
    const raw = patchCubismCore6(model);

    app.stage.addChild(model);

    model.anchor.set(0.5, 1);
    model.scale.set(1);
    // Crop setengah badan: tinggi model penuh (h1) dibuat sedemikian rupa
    // sehingga cropFraction-nya mengisi (1 - topMarginRatio) tinggi jendela.
    const h1 = model.height;
    const scale = (H * (1 - CONFIG.topMarginRatio)) / (CONFIG.cropFraction * h1);
    model.scale.set(scale);
    model.x = W / 2;
    model.y = H * CONFIG.topMarginRatio + scale * h1;

    if (CONFIG.hideWatermark && raw && raw.drawables) {
      try {
        hideDrawablesById(model, raw, CONFIG.watermarkMeshIds, CONFIG.extraHideIndices);
      } catch (e) {
        console.error('Watermark: gagal menyembunyikan mesh: ' + ((e && e.stack) || e));
      }
    }

    if (raw && raw.parameters) {
      // Diagnosa sementara: daftar semua parameter (untuk menyusun gerakan melambai)
      if (CONFIG.debugParams) try {
        const P = raw.parameters;
        // Parameter Param_Angle_Rotation_*_ArtMesh* (ratusan baris fisika) dilewati
        const lines = [];
        Array.from(P.ids).forEach((id, i) => {
          if (/^Param_Angle_Rotation_/i.test(String(id))) return;
          lines.push('  ' + id + ' [' + P.minimumValues[i] + ' .. ' + P.maximumValues[i] + '] default ' + P.defaultValues[i]);
        });
        console.log('DAFTAR PARAMETER (' + lines.length + ' dari ' + P.ids.length + '):\n' + lines.join('\n'));
      } catch (e) {}
      const set = makeParamSetter(raw);
      const t0 = performance.now();
      model.internalModel.on('beforeModelUpdate', () => {
        if (CONFIG.animate) applyPose(set, (performance.now() - t0) / 1000);
        if (CONFIG.poseTest) runPoseTest(set, (performance.now() - t0) / 1000);
        if (CONFIG.hideWatermark) applyWatermarkParam(set);
      });
    }

    // Potong gambar di luar kanvas model, seperti VTube Studio
    if (CONFIG.hideWatermark && CONFIG.clipToCanvas) {
      try {
        const cw = model.internalModel.width;
        const ch = model.internalModel.height;
        const mask = new PIXI.Graphics();
        mask.beginFill(0xffffff).drawRect(0, 0, cw, ch).endFill();
        model.addChild(mask);
        model.mask = mask;
        console.log('Watermark: mask kanvas dipasang (' + Math.round(cw) + 'x' + Math.round(ch) + ')');
      } catch (e) {
        console.error('Watermark: gagal memasang mask: ' + ((e && e.stack) || e));
      }
    }

    if (CONFIG.hideWatermark && CONFIG.debugWatermark && raw && raw.drawables) {
      setTimeout(() => {
        try {
          logWatermarkCandidates(raw, 'ArtMesh385');
        } catch (e) {
          console.error('Watermark: diagnosa gagal: ' + ((e && e.stack) || e));
        }
      }, 1500);
    }

    stage.classList.add('show');

    const motion = pickGreetingMotion(model);
    if (motion) {
      try {
        model.motion(motion);
      } catch (e) {}
    }

    const visibleMs = CONFIG.poseTest ? POSE_TEST_ITEMS.length * POSE_TEST_STEP * 1000 + 1000 : MODE_CFG.visibleMs;

    setTimeout(() => {
      bubble.textContent = MODE_CFG.text();
      bubble.classList.add('show');
      if (MODE_CFG.sound) playSound();
    }, CONFIG.bubbleDelayMs);

    if (CONFIG.poseTest) {
      setInterval(() => {
        bubble.textContent = poseTestLabel;
        bubble.classList.add('show');
      }, 200);
    }

    setTimeout(() => {
      stage.classList.remove('show');
    }, CONFIG.bubbleDelayMs + visibleMs);

    setTimeout(() => {
      window.api.done();
    }, CONFIG.bubbleDelayMs + visibleMs + CONFIG.fadeOutMs);
  } catch (err) {
    console.error((err && err.stack) || err);
    setTimeout(() => window.api.done(), 1000);
  }
})();
