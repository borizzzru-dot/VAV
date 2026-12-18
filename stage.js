'use strict';
// ---------- видеозона: сетка и крупный план ----------
// Всё здесь — личный вид: собеседнику уходит только пожелание по качеству, а не макет.
let spot = null, holdUntil = 0; // null — сетка, иначе 'cam' | 'screen' | 'mine'
const TILES = { screen: 'rScreenBox', cam: 'rCamBox', mine: 'myCamBox' };

function setSpot(key, manual) {
  spot = key;
  if (manual) holdUntil = Date.now() + 10000; // после ручного выбора автослежение ждёт
  layout();
}
// вызывается из layout(), когда уже известно, какие плитки видимы
function placeTiles() {
  const shown = Object.keys(TILES).filter((k) => !$(TILES[k]).hidden);
  if (spot && !shown.includes(spot)) spot = null;
  const box = $('tiles');
  box.classList.toggle('spot', !!spot);
  box.dataset.count = shown.length;
  const full = spot || ['screen', 'cam', 'mine'].find((k) => shown.includes(k));
  for (const k of Object.keys(TILES)) { $(TILES[k]).classList.toggle('main', spot === k); $(TILES[k]).classList.toggle('full', full === k); }
  requestAnimationFrame(placeMine); // после того как мобильный слой расставит свои классы
}
for (const [key, id] of Object.entries(TILES)) {
  const tile = $(id);
  tile.addEventListener('dblclick', (e) => { if (!e.target.closest('.tools, .unspot')) setSpot(spot === key ? null : key, true); });
  // щелчок по миниатюре переносит на неё крупный план
  tile.addEventListener('click', (e) => { if (spot && spot !== key && !e.target.closest('.tools')) setSpot(key, true); });
  tile.querySelector('.unspot').onclick = (e) => { e.stopPropagation(); setSpot(null, true); };
}

// ---------- панель прячется щелчком или касанием ----------
let spotBefore = null, barTimer = 0;
const has = (name) => document.body.classList.contains(name);
function setBar(hidden) {
  clearTimeout(barTimer);
  if (has('barhidden') === hidden) return;
  const bar = document.querySelector('#call .bar'), phone = has('mobile');
  if (hidden) { bar.style.setProperty('--barh', bar.offsetHeight + 'px'); spotBefore = spot; }
  document.body.classList.toggle('barhidden', hidden);
  if (phone) window.native.android?.immersive?.(hidden); // на телефоне прячем и системные панели
  else if (!hidden) spot = spotBefore;
  if (call) layout();
}
// перехват на этапе погружения: виден крупный план до того, как щелчок по миниатюре его сменит
$('stage').addEventListener('click', (e) => {
  clearTimeout(barTimer);
  if (!call || has('callmini') || e.detail > 1 || e.target.closest('button, input, label, a, .tools, .info, #chips')) return;
  if (!has('barhidden') && !(call.cam || call.remote.cam || call.remote.screen)) return; // только видеозвонок
  const tile = e.target.closest('.tile'), key = Object.keys(TILES).find((k) => TILES[k] === tile?.id);
  if (tile && has('mobile') && !tile.classList.contains('big')) return; // миниатюра: меняем местами
  if (tile && !has('mobile')) {
    if (spot && spot !== key) return;
    if (has('barhidden') && !spot && !tile.classList.contains('full')) return setSpot(key, true);
  }
  barTimer = setTimeout(() => call && setBar(!has('barhidden')), 250); // пауза, чтобы не мешать двойному щелчку
}, true);
$('stage').addEventListener('dblclick', () => clearTimeout(barTimer), true);

// ---------- маленькие окошки можно переносить по всему экрану ----------
// Положение хранится долями свободного места и переживает поворот и смену размера.
const floatPos = { screen: null, cam: null, mine: null };
let drag = null, draggedAt = 0;
const myBox = $('myCamBox');
const boxOf = (k) => $(TILES[k]);
const floats = (k) => {
  const b = boxOf(k); if (b.hidden) return false;
  if (has('mobile')) return k === 'mine' && !b.classList.contains('big');
  return has('barhidden') && !b.classList.contains('full');
};
function placeFloats() {
  const area = $('tiles'); let top = 52;
  for (const k of Object.keys(TILES)) {
    const b = boxOf(k), s = b.style;
    if (!floats(k) || !area.clientWidth || !b.offsetWidth) { s.left = s.top = s.right = s.bottom = ''; continue; }
    const p = floatPos[k];
    if (p) {
      s.left = Math.round(p.x * Math.max(0, area.clientWidth - b.offsetWidth)) + 'px';
      s.top = Math.round(p.y * Math.max(0, area.clientHeight - b.offsetHeight)) + 'px';
      s.right = s.bottom = 'auto';
    } else if (has('mobile') || k === 'mine') {
      s.left = s.top = s.right = s.bottom = '';
    } else { // по умолчанию окошки собеседника встают столбиком справа сверху
      s.left = s.bottom = 'auto'; s.right = '12px'; s.top = top + 'px'; top += b.offsetHeight + 8;
    }
  }
}
const placeMine = placeFloats;
for (const k of Object.keys(TILES)) {
  const b = boxOf(k);
  b.addEventListener('pointerdown', (e) => {
    if (e.button || !floats(k) || e.target.closest('button')) return;
    drag = { k, id: e.pointerId, x: e.clientX, y: e.clientY, left: b.offsetLeft, top: b.offsetTop, moved: false };
  });
  b.addEventListener('dragstart', (e) => e.preventDefault());
}
window.addEventListener('pointermove', (e) => {
  const d = drag; if (!d || e.pointerId !== d.id) return;
  const dx = e.clientX - d.x, dy = e.clientY - d.y;
  if (!d.moved && Math.hypot(dx, dy) < 8) return;
  d.moved = true;
  const b = boxOf(d.k), area = $('tiles');
  const free = (a, c) => Math.max(1, a - c), part = (v, max) => Math.max(0, Math.min(1, v / max));
  floatPos[d.k] = { x: part(d.left + dx, free(area.clientWidth, b.offsetWidth)), y: part(d.top + dy, free(area.clientHeight, b.offsetHeight)) };
  placeFloats();
});
const dropDrag = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  if (drag.moved) draggedAt = Date.now();
  drag = null;
};
window.addEventListener('pointerup', dropDrag);
window.addEventListener('pointercancel', dropDrag);
// перенос окошка — не щелчок
window.addEventListener('click', (e) => { if (Date.now() - draggedAt < 350 && e.target.closest?.('#stage')) { draggedAt = 0; e.stopPropagation(); e.preventDefault(); } }, true);
const watch = new ResizeObserver(placeFloats); // поворот экрана, скрытие панели, смена крупного плана
watch.observe($('tiles'));
for (const k of Object.keys(TILES)) watch.observe(boxOf(k));

// ---------- качество: сообщаем, что смотрим ----------
let sentView = '';
function myWish() {
  const level = (key, popped, hidden) => {
    if (call.rec || popped) return 'full';
    if (hidden || document.body.classList.contains('callmini')) return 'thumb';
    return spot ? (spot === key ? 'full' : 'thumb') : 'grid';
  };
  return { cam: level('cam', view.remote === 'pop', view.remote !== 'show'), screen: level('screen', false, false) };
}
function sendView(force) {
  const c = call; if (!c?.pc) return;
  const wish = myWish(), text = c.cid + JSON.stringify(wish);
  if (text === sentView && !force) return;
  if (send(c.id, { t: 'view', cid: c.cid, ...wish })) sentView = text;
}

// Отправитель: полный поток только тому, что смотрят крупно. Если канал узкий, камера важнее экрана.
function tune() {
  const c = call; if (!c?.pc) return;
  const q = HEIGHTS[cfg.res], wish = c.peerView || { cam: 'full', screen: 'full' };
  const pick = (level, full) => (level === 'thumb' ? 100e3 : level === 'grid' ? full * 0.6 : full);
  let cam = pick(wish.cam, q.cam), screen = c.screen ? pick(wish.screen, q.screen) : 0;
  if (screen && c.avail && cam + screen > c.avail) {
    cam = Math.min(cam, Math.max(100e3, c.avail * 0.6));
    screen = Math.max(150e3, c.avail - cam);
  }
  // узкий канал и без показа экрана: камера не должна занимать больше, чем канал выдерживает (запас 15%)
  if (c.avail && !screen) cam = Math.min(cam, Math.max(150e3, c.avail * 0.85));
  c.pc.getTransceivers().forEach((t, i) => {
    if (i !== 1 && i !== 2) return;
    const p = t.sender.getParameters(), e = p.encodings?.[0];
    if (!e) return;
    const level = i === 1 ? wish.cam : wish.screen, height = t.sender.track?.getSettings().height;
    e.maxBitrate = Math.round(i === 1 ? cam : screen || q.screen);
    e.scaleResolutionDownBy = level === 'thumb' && height ? Math.max(1, height / 180) : 1;
    e.priority = e.networkPriority = i === 1 ? 'high' : 'low';
    p.degradationPreference = i === 1 ? 'maintain-framerate' : 'balanced';
    t.sender.setParameters(p).catch((err) => log('Качество видео: ' + err.name));
  });
}
setInterval(async () => {
  const c = call; if (!c?.pc || c.pc.connectionState !== 'connected') return;
  sendView();
  if (Date.now() - c.started < 15000) return; // в начале звонка оценка канала ещё растёт
  const all = await c.pc.getStats(); let avail;
  all.forEach((r) => { if (r.type === 'transport' && r.selectedCandidatePairId) avail = all.get(r.selectedCandidatePairId)?.availableOutgoingBitrate; });
  if (call !== c) return;
  c.avail = avail;
  const key = c.screen ? 1 : Math.round((avail || 0) / 100e3); // без показа экрана подстраиваем только при заметном изменении канала
  if (c.screen || key !== c.tuneKey) { c.tuneKey = key; tune(); }
}, 4000);

// ---------- крупный план говорящего ----------
let loud = 0;
setInterval(() => {
  if (!call || !cfg.autoSpot || !audio?.meter || Date.now() < holdUntil) return;
  const buf = new Float32Array(audio.meter.fftSize);
  audio.meter.getFloatTimeDomainData(buf);
  const level = Math.sqrt(buf.reduce((n, v) => n + v * v, 0) / buf.length);
  loud = level > 0.03 ? loud + 1 : 0;
  if (loud < 2) return;
  const key = call.remote.screen ? 'screen' : view.remote === 'show' ? 'cam' : null;
  if (key && spot !== key) setSpot(key);
}, 250);
$('autoSpot').onchange = () => { cfg.autoSpot = $('autoSpot').checked; holdUntil = 0; save(); };

// ---------- зеркало, которое видит и собеседник ----------
function sendCam(c, raw) {
  const want = cfg.mirrorPeer && raw;
  if (c.mirror && (c.mirror.src !== raw || !want)) { c.mirror.stop(); c.mirror = null; }
  if (!want) return raw;
  if (!c.mirror) {
    const video = document.createElement('video'), canvas = document.createElement('canvas'), g = canvas.getContext('2d');
    const s = raw.getSettings(); canvas.width = s.width || 1280; canvas.height = s.height || 720;
    video.muted = true; video.srcObject = new MediaStream([raw]); video.play().catch(() => {});
    const timer = setInterval(() => {
      if (!video.videoWidth) return;
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) { canvas.width = video.videoWidth; canvas.height = video.videoHeight; }
      g.setTransform(-1, 0, 0, 1, canvas.width, 0); g.drawImage(video, 0, 0);
    }, 1000 / (Number(cfg.fps) || 30));
    const track = canvas.captureStream().getVideoTracks()[0];
    c.mirror = { src: raw, track, stop: () => { clearInterval(timer); track.stop(); video.srcObject = null; } };
  }
  return c.mirror.track;
}

// ---------- боковая панель, «только видео», свёрнутый звонок ----------
// Личные настройки вида: лежат только на этом компьютере.
const uiGet = (k) => localStorage.getItem('vav.' + k) === '1';
const uiSet = (k, v) => localStorage.setItem('vav.' + k, v ? '1' : '0');
function applyFrame() {
  document.querySelector('aside').classList.toggle('mini', uiGet('sidemini'));
  document.body.classList.toggle('videoonly', uiGet('videoonly'));
  $('cMax').classList.toggle('on', uiGet('videoonly'));
}
function setSide(mini) { uiSet('sidemini', mini); applyFrame(); }
$('sideHide').onclick = () => setSide(true);
$('tray').onclick = (e) => {
  const what = e.target.closest('button')?.dataset.tray;
  if (what === 'settings') return $('btnSettings').click();
  setSide(false);
  if (what !== 'chat') return;
  if (call && !chatWin && !document.body.classList.contains('callmini') && !document.body.classList.contains('calltalk')) $('cChat').click();
  else if (!call && !current) { const id = Object.keys(contacts)[0]; if (id) select(id); }
};
function paintTray() {
  const n = Object.values(unread).reduce((a, b) => a + b, 0);
  $('trayCount').textContent = n || ''; $('trayCount').hidden = !n;
}
function setMini(on) {
  if (!call) return;
  if (on) setBar(false);
  document.body.classList.toggle('callmini', on);
  if (on) {
    document.body.classList.remove('calltalk'); $('cChat').classList.remove('on');
    if (uiGet('videoonly')) { uiSet('videoonly', false); applyFrame(); }
    if (current !== call.id) select(call.id); else { renderMessages(); markRead(call.id); }
  }
  $('cMini').querySelector('small').textContent = on ? 'Развернуть' : 'Свернуть';
  $('cMini').title = on ? 'Развернуть звонок' : 'Свернуть звонок в плашку';
  $('cMini').classList.toggle('on', on);
  layout();
}
$('cMini').onclick = () => setMini(!document.body.classList.contains('callmini'));
$('cMax').onclick = () => {
  const on = !uiGet('videoonly');
  if (on) { setMini(false); document.body.classList.remove('calltalk'); $('cChat').classList.remove('on'); }
  uiSet('videoonly', on); applyFrame(); layout();
};
applyFrame();

// ---------- верхняя панель звонка: свернуть / развернуть ----------
(() => {
  let min = false; try { min = localStorage.getItem('vav.infomin') === '1'; } catch {}
  const apply = () => { document.body.classList.toggle('infohidden', min); $('infoMin').title = min ? 'Развернуть верхнюю панель' : 'Свернуть верхнюю панель'; };
  $('infoMin').onclick = (e) => { e.stopPropagation(); min = !min; try { localStorage.setItem('vav.infomin', min ? '1' : '0'); } catch {} apply(); };
  apply();
})();
