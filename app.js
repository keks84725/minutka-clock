'use strict';

const $ = (s) => document.querySelector(s);

const MIN_SEC = 10, MAX_SEC = 300;

const state = {
  durationSec: 300,
  signalId: 'kuranty',
  strikes: 10,
  phase: 'idle', // idle | running | playing
  endTime: 0,
};

let tickHandle = null;
let wakeLock = null;
let active = null;
let customSounds = [];
const bufferCache = new Map();

// ---------- audio ----------

let ctx = null;
let compressor = null;
let noiseBuf = null;

function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -8;
    compressor.ratio.value = 4;
    compressor.connect(ctx.destination);
  }
  return ctx;
}

async function unlockAudio() {
  const c = audio();
  if (c.state !== 'running') { try { await c.resume(); } catch (e) {} }
  const src = c.createBufferSource();
  src.buffer = c.createBuffer(1, 1, c.sampleRate);
  src.connect(c.destination);
  src.start();
}

function noise(c) {
  if (!noiseBuf || noiseBuf.sampleRate !== c.sampleRate) {
    noiseBuf = c.createBuffer(1, Math.ceil(c.sampleRate * 0.05), c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

// [ratio, amp, decay tau] — негармонические партиалы колокола
const BELL = [[0.5, 0.5, 4], [1, 1, 3], [1.2, 0.6, 2], [1.5, 0.4, 1.5], [2, 0.5, 0.8], [2.5, 0.2, 0.5], [3, 0.15, 0.35], [4.2, 0.1, 0.25]];
const CHIME = [[1, 1, 1.8], [2, 0.5, 0.9], [2.76, 0.25, 0.5], [4.07, 0.12, 0.3]];
const BOX = [[1, 1, 0.5], [3.01, 0.25, 0.15], [5.4, 0.08, 0.08]];
const TUBE = [[1, 1, 2.5], [2, 0.55, 1.4], [2.76, 0.35, 0.9], [4.07, 0.18, 0.5]];
const GONG = [[1, 1, 6], [1.48, 0.6, 5], [2.1, 0.45, 4], [2.9, 0.3, 3], [4.4, 0.18, 2]];
const MARIMBA = [[1, 1, 0.22], [3.9, 0.25, 0.06]];
const PLUCK = [[1, 1, 1.1], [2, 0.35, 0.5], [3, 0.15, 0.25]];

function strike(c, dest, t, opts = {}) {
  const { freq = 330, partials = BELL, detune = 0.003, attack = 0.003, level = 0.9, hit = 0.12 } = opts;
  const norm = partials.reduce((s, p) => s + p[1], 0);
  for (const [ratio, amp, tau] of partials) {
    for (const d of [1, 1 + detune]) {
      const o = c.createOscillator();
      o.frequency.value = freq * ratio * d;
      const g = c.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp / norm * level / 2, t + attack);
      g.gain.setTargetAtTime(0, t + attack, tau);
      o.connect(g); g.connect(dest);
      o.start(t); o.stop(t + attack + tau * 8);
    }
  }
  if (hit > 0) {
    const s = c.createBufferSource();
    s.buffer = noise(c);
    const f = c.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq * 3; f.Q.value = 1.5;
    const g = c.createGain();
    g.gain.setValueAtTime(hit * level, t);
    g.gain.setTargetAtTime(0, t, 0.005);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t); s.stop(t + 0.05);
  }
}

function tone(c, dest, t, freq, dur, opts = {}) {
  const { type = 'sine', level = 0.5, attack = 0.02, release = 0.08 } = opts;
  const o = c.createOscillator();
  o.type = type; o.frequency.value = freq;
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + attack);
  g.gain.setValueAtTime(level, t + dur);
  g.gain.linearRampToValueAtTime(0, t + dur + release);
  o.connect(g); g.connect(dest);
  o.start(t); o.stop(t + dur + release + 0.01);
}

const N = {
  G3: 196, C4: 261.63, D4: 293.66, E4: 329.63, G4: 392, A4: 440,
  C5: 523.25, E5: 659.26, F5: 698.46, G5: 783.99, A5: 880, B5: 987.77,
  C6: 1046.5, D6: 1174.7, E6: 1318.5, G6: 1568, C7: 2093,
};

const SIGNALS = [
  {
    id: 'kuranty', name: 'Куранты (удары колокола)', usesCount: true,
    play(c, dest, t, n) {
      for (let i = 0; i < n; i++) strike(c, dest, t + i * 2.8, { freq: 330, level: 1 });
      return (n - 1) * 2.8 + 5;
    },
  },
  {
    id: 'westminster', name: 'Вестминстер', usesCount: false,
    play(c, dest, t) {
      const phrases = [[N.E4, N.D4, N.C4, N.G3], [N.G3, N.C4, N.D4, N.E4]];
      let k = 0;
      for (const ph of phrases) {
        for (const f of ph) strike(c, dest, t + k++ * 0.85, { freq: f, partials: CHIME, level: 0.8, hit: 0.05 });
        k += 0.7;
      }
      return k * 0.85 + 3;
    },
  },
  {
    id: 'dingdong', name: 'Динь-дон', usesCount: false,
    play(c, dest, t) {
      for (const off of [0, 2.6]) {
        strike(c, dest, t + off, { freq: 659, partials: CHIME, level: 0.8 });
        strike(c, dest, t + off + 0.8, { freq: 523, partials: CHIME, level: 0.8 });
      }
      return 7.5;
    },
  },
  {
    id: 'kukushka', name: 'Кукушка', usesCount: true,
    play(c, dest, t, n) {
      for (let i = 0; i < n; i++) {
        const s = t + i * 1.4;
        tone(c, dest, s, N.G5, 0.3, { level: 0.4, attack: 0.04, release: 0.1 });
        tone(c, dest, s, N.G5 * 2, 0.3, { level: 0.05, attack: 0.04, release: 0.1 });
        tone(c, dest, s + 0.4, N.E5, 0.38, { level: 0.4, attack: 0.04, release: 0.12 });
        tone(c, dest, s + 0.4, N.E5 * 2, 0.38, { level: 0.05, attack: 0.04, release: 0.12 });
      }
      return (n - 1) * 1.4 + 1.3;
    },
  },
  {
    id: 'shkatulka', name: 'Музыкальная шкатулка', usesCount: false,
    play(c, dest, t) {
      const seq = [N.C6, N.E6, N.G6, N.C7, N.G6, N.E6, N.C6, N.E6, N.G6, N.C7, N.B5, N.C7];
      seq.forEach((f, i) => strike(c, dest, t + i * 0.32, { freq: f, partials: BOX, level: 0.7, hit: 0.02, detune: 0.001 }));
      return seq.length * 0.32 + 2;
    },
  },
  {
    id: 'gong', name: 'Гонг', usesCount: true,
    play(c, dest, t, n) {
      for (let i = 0; i < n; i++) strike(c, dest, t + i * 4, { freq: 90, partials: GONG, detune: 0.006, level: 1, hit: 0.25 });
      return (n - 1) * 4 + 8;
    },
  },
  {
    id: 'truby', name: 'Трубчатые колокола', usesCount: true,
    play(c, dest, t, n) {
      for (let i = 0; i < n; i++) strike(c, dest, t + i * 1.7, { freq: 440, partials: TUBE, level: 0.8 });
      return (n - 1) * 1.7 + 4;
    },
  },
  {
    id: 'marimba', name: 'Маримба', usesCount: false,
    play(c, dest, t) {
      const seq = [N.C5, N.G4, N.A4, N.E5, N.F5, N.C5, N.A4, N.G4, N.C5, N.E5, N.G5, N.E5];
      seq.forEach((f, i) => strike(c, dest, t + i * 0.24, { freq: f, partials: MARIMBA, level: 0.7, hit: 0.04, detune: 0.001 }));
      return seq.length * 0.24 + 1;
    },
  },
  {
    id: 'bipy', name: 'Бипы', usesCount: true,
    play(c, dest, t, n) {
      for (let i = 0; i < n; i++) tone(c, dest, t + i * 0.5, 880, 0.12, { type: 'square', level: 0.18, attack: 0.005, release: 0.03 });
      return (n - 1) * 0.5 + 0.5;
    },
  },
  {
    id: 'arfa', name: 'Арфа', usesCount: false,
    play(c, dest, t) {
      const seq = [N.C4, N.D4, N.E4, N.G4, N.A4, N.C5, N.D4 * 2, N.E5, N.G5, N.A5, N.C6, N.D6, N.E6, N.G6, N.C7];
      seq.forEach((f, i) => strike(c, dest, t + i * 0.11, { freq: f, partials: PLUCK, level: 0.4, hit: 0.01, attack: 0.005 }));
      return seq.length * 0.11 + 2.5;
    },
  },
];

function stopPlayback() {
  if (!active) return;
  const a = active;
  active = null;
  clearTimeout(a.uiTimer);
  try {
    a.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
    setTimeout(() => a.gain.disconnect(), 200);
  } catch (e) {}
}

async function playSignal(id, count, onDone) {
  await unlockAudio();
  stopPlayback();
  const c = ctx;
  const gain = c.createGain();
  gain.connect(compressor);
  const t = c.currentTime + 0.08;
  let dur;
  const sig = SIGNALS.find((s) => s.id === id);
  if (sig) {
    dur = sig.play(c, gain, t, count);
  } else {
    const buf = await getCustomBuffer(id);
    const s = c.createBufferSource();
    s.buffer = buf; s.connect(gain); s.start(t);
    dur = buf.duration;
  }
  const a = { gain, uiTimer: null };
  a.uiTimer = setTimeout(() => {
    if (active === a) active = null;
    if (onDone) onDone();
  }, (dur + 0.3) * 1000);
  active = a;
  return dur;
}

function previewSignal(id) {
  const sig = SIGNALS.find((s) => s.id === id);
  const n = sig && sig.usesCount ? Math.min(state.strikes, 3) : 1;
  playSignal(id, n);
}

// ---------- timer ----------

function startTimer() {
  unlockAudio();
  stopPlayback();
  state.phase = 'running';
  state.endTime = Date.now() + state.durationSec * 1000;
  tickHandle = setInterval(tick, 250);
  requestWakeLock();
  if (window.Android) Android.timerStart();
  render();
}

function tick() {
  const remain = state.endTime - Date.now();
  if (remain <= 0) { fire(); return; }
  renderTime(Math.ceil(remain / 1000));
}

function fire() {
  clearInterval(tickHandle); tickHandle = null;
  state.phase = 'playing';
  render();
  if (navigator.vibrate) navigator.vibrate([300, 150, 300]);
  playSignal(state.signalId, state.strikes, () => {
    state.phase = 'idle';
    releaseWakeLock();
    if (window.Android) Android.timerStop();
    render();
  });
}

function cancelTimer() {
  clearInterval(tickHandle); tickHandle = null;
  state.phase = 'idle';
  releaseWakeLock();
  if (window.Android) Android.timerStop();
  render();
}

async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch (e) {}
}

function releaseWakeLock() {
  try { if (wakeLock) wakeLock.release(); } catch (e) {}
  wakeLock = null;
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (state.phase === 'running') { tick(); requestWakeLock(); }
  else if (state.phase === 'playing' && !active) { state.phase = 'idle'; releaseWakeLock(); render(); }
});

// ---------- settings ----------

function saveSettings() {
  localStorage.setItem('ritual-timer', JSON.stringify({
    durationSec: state.durationSec, signalId: state.signalId, strikes: state.strikes,
  }));
}

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem('ritual-timer'));
    if (s) {
      state.durationSec = Math.min(MAX_SEC, Math.max(MIN_SEC, s.durationSec || 300));
      state.strikes = Math.min(12, Math.max(1, s.strikes || 10));
      if (typeof s.signalId === 'string') state.signalId = s.signalId;
    }
  } catch (e) {}
}

// ---------- custom sounds (IndexedDB) ----------

function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('ritual-timer', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('sounds', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function dbTx(mode, fn) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction('sounds', mode);
    const req = fn(tx.objectStore('sounds'));
    tx.oncomplete = () => { db.close(); res(req ? req.result : undefined); };
    tx.onerror = () => { db.close(); rej(tx.error); };
  });
}

async function loadCustomSounds() {
  customSounds = (await dbTx('readonly', (s) => s.getAll())) || [];
}

async function addSound(file) {
  if (file.size > 20 * 1024 * 1024) { alert('Файл больше 20 МБ — выберите поменьше.'); return; }
  const raw = await file.arrayBuffer();
  try {
    await audio().decodeAudioData(raw.slice(0));
  } catch (e) {
    alert('Не удалось прочитать звук. Подойдёт MP3, WAV или OGG.');
    return;
  }
  const rec = {
    id: crypto.randomUUID ? crypto.randomUUID() : 'snd-' + Date.now() + '-' + Math.random().toString(36).slice(2),
    name: file.name.replace(/\.[^.]+$/, '') || 'Свой звук',
    type: file.type,
    blob: new Blob([raw], { type: file.type }),
    createdAt: Date.now(),
  };
  await dbTx('readwrite', (s) => s.put(rec));
  customSounds.push(rec);
  state.signalId = rec.id;
  saveSettings();
  renderSignals();
  renderControls();
}

async function deleteSound(id) {
  const rec = customSounds.find((x) => x.id === id);
  if (!confirm('Удалить звук «' + (rec ? rec.name : '') + '»?')) return;
  await dbTx('readwrite', (s) => s.delete(id));
  customSounds = customSounds.filter((x) => x.id !== id);
  bufferCache.delete(id);
  if (state.signalId === id) { state.signalId = 'kuranty'; saveSettings(); }
  renderSignals();
  renderControls();
}

async function getCustomBuffer(id) {
  if (bufferCache.has(id)) return bufferCache.get(id);
  const rec = customSounds.find((x) => x.id === id);
  if (!rec) throw new Error('sound not found: ' + id);
  const buf = await audio().decodeAudioData(await rec.blob.arrayBuffer());
  bufferCache.set(id, buf);
  return buf;
}

// ---------- UI ----------

function fmt(sec) {
  const m = Math.floor(sec / 60), s = sec % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

function renderTime(sec) { $('#time').textContent = fmt(sec); }

function render() {
  const running = state.phase === 'running';
  const playing = state.phase === 'playing';
  $('#setup').hidden = running || playing;
  $('#status').textContent = playing ? 'Играет сигнал…' : running ? 'Идёт отсчёт' : '';
  const btn = $('#main-btn');
  btn.textContent = running ? 'Отмена' : 'Старт';
  btn.disabled = playing;
  btn.classList.toggle('cancel', running);
  if (!running) renderTime(state.durationSec);
  renderControls();
}

function renderControls() {
  $('#dur-val').textContent = fmt(state.durationSec);
  document.querySelectorAll('.chip').forEach((ch) => {
    ch.classList.toggle('active', +ch.dataset.sec === state.durationSec);
  });
  const sig = SIGNALS.find((s) => s.id === state.signalId);
  $('#count-row').hidden = !(sig && sig.usesCount);
  $('#cnt-val').textContent = state.strikes;
}

function renderSignals() {
  const box = $('#signals');
  box.innerHTML = '';
  const all = [
    ...SIGNALS.map((s) => ({ id: s.id, name: s.name, custom: false })),
    ...customSounds.map((s) => ({ id: s.id, name: s.name, custom: true })),
  ];
  for (const s of all) {
    const row = document.createElement('div');
    row.className = 'sig' + (s.id === state.signalId ? ' selected' : '');

    const sel = document.createElement('button');
    sel.className = 'sig-name';
    sel.textContent = s.name;
    sel.onclick = () => {
      state.signalId = s.id;
      saveSettings();
      renderSignals();
      renderControls();
    };

    const prev = document.createElement('button');
    prev.className = 'sig-prev';
    prev.textContent = '▶';
    prev.title = 'Прослушать';
    prev.onclick = () => previewSignal(s.id);

    row.append(sel, prev);
    if (s.custom) {
      const del = document.createElement('button');
      del.className = 'sig-del';
      del.textContent = '✕';
      del.title = 'Удалить';
      del.onclick = () => deleteSound(s.id);
      row.append(del);
    }
    box.append(row);
  }
}

function setDuration(sec) {
  state.durationSec = Math.min(MAX_SEC, Math.max(MIN_SEC, sec));
  saveSettings();
  renderTime(state.durationSec);
  renderControls();
}

document.querySelectorAll('.chip').forEach((ch) => {
  ch.onclick = () => setDuration(+ch.dataset.sec);
});
$('#dur-minus').onclick = () => setDuration(state.durationSec - 10);
$('#dur-plus').onclick = () => setDuration(state.durationSec + 10);
$('#cnt-minus').onclick = () => { state.strikes = Math.max(1, state.strikes - 1); saveSettings(); renderControls(); };
$('#cnt-plus').onclick = () => { state.strikes = Math.min(12, state.strikes + 1); saveSettings(); renderControls(); };

$('#main-btn').onclick = () => {
  if (state.phase === 'idle') startTimer();
  else if (state.phase === 'running') cancelTimer();
};

$('#add-sound').onclick = () => $('#file').click();
$('#file').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (f) await addSound(f);
};

// ---------- init ----------

loadSettings();
renderSignals();
render();
loadCustomSounds().then(() => {
  const exists = SIGNALS.some((s) => s.id === state.signalId) || customSounds.some((s) => s.id === state.signalId);
  if (!exists) state.signalId = 'kuranty';
  renderSignals();
  renderControls();
});

if ('serviceWorker' in navigator && !window.Android &&
    (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}