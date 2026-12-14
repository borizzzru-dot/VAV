'use strict';
// ---------- мобильный слой поверх общего ядра ----------
const droid = native.android;
const icon = (d, extra = '') => `<svg viewBox="0 0 24 24" ${extra}><path d="${d}"/></svg>`;
const ICONS = {
  menu: 'M4 7h16M4 12h16M4 17h16', back: 'M19 12H5M11 5l-7 7 7 7', search: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14M16.5 16.5L21 21', more: 'M12 5h.01M12 12h.01M12 19h.01',
  pen: 'M4 20l4-1L19.5 7.5a2.1 2.1 0 0 0-3-3L5 16zM14.5 6.500l3 3', phone: 'M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2',
  video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3z', clip: 'M20 11.500l-8 8a5 5 0 0 1-7-7l9-9a3.500 3.500 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8', mic: 'M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3',
  send: 'M4 4l17 8-17 8 2.500-8zM6.500 12H12', stop: 'M7 7h10v10H7z', user: 'M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8M4 21c0-7 16-7 16 0', plus: 'M12 5v14M5 12h14',
  share: 'M12 15V3M7 8l5-5 5 5M5 13v7h14v-7', copy: 'M9 9h11v11H9zM15 5H4v11', gear: 'M12 8.8a3.2 3.2 0 1 0 0 6.4a3.2 3.2 0 1 0 0-6.4M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2.6-1.5L14 2.5h-4L9.6 5a7.6 7.6 0 0 0-2.6 1.5l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2.6 1.5l.4 2.5h4l.4-2.500a7.6 7.6 0 0 0 2.6-1.5l2.4 1 2-3.4z',
  palette: 'M12 3a9 9 0 1 0 0 18c2 0 2-1.500 1.500-2.500s0-2.500 2-2.500H18a3 3 0 0 0 3-3c0-5.500-4-10-9-10M7.500 11h.01M10 7.500h.01M15 7.500h.01', moon: 'M20 14A8.500 8.500 0 0 1 10 4a8.500 8.500 0 1 0 10 10',
  flip: 'M4 8h3l2-3h6l2 3h3v11H4zM9 13a3 3 0 0 1 5-2M15 13a3 3 0 0 1-5 2M14 9v2h-2M10 17v-2h2', speaker: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11'
};
const mk = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }; // только постоянная разметка
const iconButton = (name, title, fn, cls = 'ib') => { const b = mk('button', cls, icon(ICONS[name])); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.onclick = fn; return b; };
document.body.classList.add('mobile');

// настройки по умолчанию для телефона
Object.assign(DEFAULTS, { enter: 'line', accent: '#ff7a45', wall: 'pattern', radius: 18, speaker: null });
localStorage.setItem('vav.sidemini', '0'); localStorage.setItem('vav.videoonly', '0');

// статусы — привычными галочками
STATUS.sending[1] = '<circle cx="10" cy="6" r="4.6"/><path d="M10 3.5V6l2 1.2"/>';
STATUS.delivered[1] = '<path d="M6 6.5L9.5 10 17 2"/>';
STATUS.read[1] = '<path d="M2 6.5L5.5 10 13 2M10.500 9l1 1L19 2"/>';
// старые версии WebView не умеют растить поле ввода сами
if (!CSS.supports('field-sizing', 'content')) {
  const grow = () => { $('text').style.height = 'auto'; $('text').style.height = Math.min(140, $('text').scrollHeight) + 'px'; };
  $('text').addEventListener('input', grow);
  $('sendForm').addEventListener('submit', () => setTimeout(grow));
}

// ---------- оформление ----------
const THEMES = [['system', 'Системная'], ['light', 'Дневная'], ['dark', 'Ночная'], ['graphite', 'Графит'], ['amoled', 'Чёрная']];
const ACCENTS = [['#ff7a45', 'VAV'], ['#3390ec', 'Синий'], ['#8b5cf6', 'Фиолетовый'], ['#22a06b', 'Зелёный'], ['#e8497a', 'Малиновый'], ['system', 'Как обои телефона']];
const WALLS = [['pattern', 'Узор'], ['gradient', 'Градиент'], ['plain', 'Гладкий']];
for (const [v, t] of THEMES) if (![...$('sTheme').options].some((o) => o.value === v)) $('sTheme').append(new Option(t, v));
const hex = (c) => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = c; return x.fillStyle; };
const luminance = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); return 0.299 * r + 0.587 * g + 0.114 * b; };
function paintBars() {
  const css = getComputedStyle(document.body);
  const pick = (name) => hex(css.getPropertyValue(name).trim() || '#000');
  const busy = document.body.classList.contains('incall') && !document.body.classList.contains('calltalk') && !document.body.classList.contains('callmini');
  const top = busy ? '#0b0f14' : pick('--bar');
  const low = busy ? '#0b0f14' : pick(document.body.classList.contains('inchat') ? '--bar' : '--bg');
  droid.bars(top, low, luminance(top) > 0.6, luminance(low) > 0.6);
}
const baseLook = applyLook;
applyLook = function () {
  baseLook();
  const root = document.documentElement;
  const accent = cfg.accent === 'system' ? droid.systemAccent() || '#ff7a45' : cfg.accent;
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-t', luminance(hex(accent)) > 0.62 ? '#1b0d05' : '#fff');
  root.style.setProperty('--radius', cfg.radius + 'px');
  root.dataset.wall = cfg.wall;
  paintBars();
};
window.vavSystemTheme = () => cfg && applyLook();
function look(key, value) { cfg[key] = value; if (key === 'theme') $('sTheme').value = value; save(); applyLook(); paintLook(); }
function paintLook() {
  for (const b of document.querySelectorAll('#lookBox [data-k]')) b.classList.toggle('sel', String(cfg[b.dataset.k]) === b.dataset.v);
}
{
  const box = mk('div'); box.id = 'lookBox';
  const group = (title, key, list, cls, decorate) => {
    const h = mk('h3'); h.textContent = title;
    const row = mk('div', cls);
    for (const [v, t] of list) { const b = button(t, () => look(key, v)); b.dataset.k = key; b.dataset.v = v; decorate?.(b, v); row.append(b); }
    box.append(h, row);
  };
  group('Тема', 'theme', THEMES, 'chips themes', (b, v) => (b.dataset.sample = v));
  group('Цвет', 'accent', ACCENTS, 'chips dots', (b, v) => { b.title = b.textContent; b.setAttribute('aria-label', b.textContent); b.textContent = ''; b.style.background = v === 'system' ? 'conic-gradient(#ff7a45,#e8497a,#8b5cf6,#3390ec,#22a06b,#ff7a45)' : v; });
  group('Обои чата', 'wall', WALLS, 'chips');
  const l = mk('label', '', 'Скругление сообщений<input type="range" min="6" max="22" step="2" id="sRadius">');
  box.append(l);
  document.querySelector('[data-pane="look"] h2').after(box);
  $('sRadius').oninput = () => look('radius', Number($('sRadius').value));
}

// ---------- список чатов ----------
const aside = document.querySelector('aside');
const bar = mk('div', 'appbar');
const title = mk('div', 'apptitle'); title.append(mk('b', '', 'VAV'), $('netState'));
const find = mk('input'); find.type = 'search'; find.id = 'findChat'; find.placeholder = 'Поиск по чатам'; find.hidden = true;
find.oninput = () => filterChats();
bar.append(iconButton('menu', 'Меню', () => document.body.classList.add('drawer')), title, find,
  iconButton('search', 'Поиск', () => { find.hidden = !find.hidden; title.hidden = !find.hidden; if (find.hidden) { find.value = ''; filterChats(); } else find.focus(); }));
aside.prepend(bar);
const hint = mk('div', 'nochats', '<b>Пока нет чатов</b><span>Нажмите на карандаш и введите код собеседника<br>или отправьте ему свой.</span>');
aside.append(hint);
const fab = iconButton('pen', 'Новый чат', () => openSheet(true), 'fab');
aside.append(fab);
function filterChats() {
  const q = find.value.trim().toLowerCase();
  for (const li of $('contacts').children) li.hidden = !!q && !li.textContent.toLowerCase().includes(q);
}
const shortTime = (t) => {
  const d = new Date(t), now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
  if (now - d < 6 * 864e5) return d.toLocaleDateString('ru', { weekday: 'short' });
  return d.toLocaleDateString('ru', { day: '2-digit', month: '2-digit' });
};
const baseContacts = renderContacts;
renderContacts = function () {
  baseContacts();
  const list = $('contacts'), rows = [...list.children];
  const items = Object.keys(contacts).map((id, i) => ({ id, li: rows[i], last: contacts[id].log.at(-1)?.time || 0 }));
  items.sort((a, b) => b.last - a.last);
  for (const it of items) {
    if (it.last) { const t = mk('time'); t.textContent = shortTime(it.last); it.li.append(t); }
    list.append(it.li);
  }
  hint.hidden = items.length > 0;
  filterChats();
};

// боковое меню
const drawer = mk('nav', 'drawer-panel');
const shade = mk('div', 'drawer-shade'); shade.onclick = () => closeDrawer();
const closeDrawer = () => document.body.classList.remove('drawer');
const me = document.querySelector('.me');
const entry = (name, text, fn) => { const b = mk('button', 'entry', icon(ICONS[name]) + `<span>${text}</span>`); b.type = 'button'; b.onclick = () => { closeDrawer(); fn(); }; return b; };
const shareCode = () => droid.share('Мой код в VAV: ' + myId);
drawer.append(me,
  entry('plus', 'Новый чат', () => openSheet(true)),
  entry('share', 'Отправить мой код', shareCode),
  entry('gear', 'Настройки', () => $('btnSettings').click()),
  entry('palette', 'Оформление', async () => { await openMobileSettings(); showTab('look'); }),
  entry('moon', 'Ночной режим', () => look('theme', luminance(hex(getComputedStyle(document.body).getPropertyValue('--bg').trim())) > 0.6 ? 'dark' : 'light')));
document.body.append(shade, drawer);

// «новый чат» — лист снизу
const form = $('addForm');
const sheetShade = mk('div', 'sheet-shade'); sheetShade.onclick = () => openSheet(false);
const head = mk('div', 'sheet-head', '<b>Новый чат</b><span>Введите код собеседника</span>');
form.prepend(head);
const mine = mk('button', 'mycode', 'Отправить ему мой код'); mine.type = 'button'; mine.onclick = shareCode; form.append(mine);
form.querySelector('button[title="Добавить"]').textContent = 'Открыть чат';
document.body.append(sheetShade, form);
function openSheet(on) { document.body.classList.toggle('adding', on); if (on) $('addId').focus(); else $('addId').blur(); }

// ---------- переписка ----------
const chat = $('chat'), chatHead = chat.querySelector('header');
const ava = mk('div', 'ava'); ava.id = 'headAva';
chatHead.prepend(iconButton('back', 'Назад', () => closeChat()), ava);
$('btnAudio').innerHTML = icon(ICONS.phone); $('btnVideo').innerHTML = icon(ICONS.video);
$('btnAudio').title = 'Аудиозвонок'; $('btnVideo').title = 'Видеозвонок';
chatHead.querySelector('.actions').append(iconButton('more', 'Ещё', (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  openMenu(r.left, r.bottom, [
    { text: '🔍 Поиск по переписке', run: () => { chat.classList.add('searching'); $('search').focus(); } },
    { text: '🔄 Переподключить', run: () => reconnect(current) },
    { text: '✏️ Имя контакта', run: () => renameContact(current) },
    { text: '🗑 Удалить контакт', bad: true, run: () => askRemove(current) }
  ]);
}));
function closeChat() {
  setCompose(null); chat.classList.remove('searching'); $('search').value = '';
  current = null; chat.hidden = true;
  document.body.classList.remove('inchat');
  $('text').blur(); renderContacts(); paintBars();
}
const baseSelect = select;
select = function (id) {
  if (current !== id) chat.classList.remove('searching');
  baseSelect(id);
  document.body.classList.add('inchat'); openSheet(false); closeDrawer(); droid.clearNotify(id); paintSend(); paintBars();
};
const baseRemove = removeContact;
removeContact = function (id) { baseRemove(id); document.body.classList.remove('inchat'); paintBars(); };
const baseHeader = renderHeader;
renderHeader = function () {
  baseHeader();
  if (!current || !contacts[current]) return;
  paintAva(ava, current, nameOf(current), contacts[current].avatar); ava.className = 'ava';
  $('peerState').textContent = isOnline(current) ? 'в сети' : 'не в сети';
  $('peerState').classList.toggle('online', isOnline(current));
};
const baseMessages = renderMessages;
renderMessages = function () {
  baseMessages();
  // на телефоне файл открывается касанием, отдельная кнопка «Показать в папке» не нужна
  for (const b of $('messages').querySelectorAll('.msg > button')) if (b.textContent === 'Показать в папке') { if (b.previousSibling?.nodeName === 'BR') b.previousSibling.remove(); b.remove(); }
};

// поле ввода: микрофон, пока пусто; самолётик, когда есть текст
const sendButton = $('sendForm').querySelector('button.accent');
sendButton.innerHTML = icon(ICONS.send); sendButton.setAttribute('aria-label', 'Отправить'); sendButton.classList.add('round');
$('btnFile').innerHTML = icon(ICONS.clip); $('btnVoice').classList.add('round', 'accent');
const voiceFace = () => { $('btnVoice').innerHTML = icon(voice ? ICONS.stop : ICONS.mic); $('sendForm').classList.toggle('rec', !!voice); };
new MutationObserver(() => { if (!$('btnVoice').querySelector('svg')) { voiceFace(); paintSend(); } }).observe($('btnVoice'), { childList: true });
voiceFace();
function paintSend() { $('sendForm').classList.toggle('typed', !!$('text').value.trim() && !voice); }
$('text').addEventListener('input', paintSend);
$('sendForm').addEventListener('submit', () => setTimeout(paintSend));
const baseCompose = setCompose;
setCompose = function (c) { baseCompose(c); paintSend(); };
// касание по «отправить» не должно прятать клавиатуру
sendButton.addEventListener('pointerdown', (e) => e.preventDefault());

// свайп по сообщению влево — ответить
let swipe = null;
$('messages').addEventListener('touchstart', (e) => {
  const d = e.target.closest('.msg'), t = e.touches[0];
  swipe = d?.dataset.mid && e.touches.length === 1 ? { d, x: t.clientX, y: t.clientY, dx: 0, on: false } : null;
}, { passive: true });
$('messages').addEventListener('touchmove', (e) => {
  if (!swipe) return;
  const dx = e.touches[0].clientX - swipe.x, dy = e.touches[0].clientY - swipe.y;
  if (!swipe.on) { if (Math.abs(dy) > 10) return (swipe = null); if (dx > -12) return; swipe.on = true; }
  swipe.dx = Math.max(-90, Math.min(0, dx));
  swipe.d.style.transform = `translateX(${swipe.dx}px)`;
}, { passive: true });
$('messages').addEventListener('touchend', () => {
  const s = swipe; swipe = null; if (!s) return;
  s.d.style.transform = '';
  const m = s.dx < -60 && contacts[current]?.log.find((x) => x.mid === s.d.dataset.mid);
  if (m) { droid.haptic(); setCompose({ mode: 'reply', m }); }
});

// меню сообщений и контактов: лист снизу; касание мимо только закрывает его
const baseMenu = openMenu;
let menuClosedAt = 0;
openMenu = function (x, y, items) {
  baseMenu(x, y, items); menu.classList.add('sheet'); droid.haptic();
};
window.addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target)) { menuClosedAt = Date.now(); closeMenu(); e.stopPropagation(); } }, true);
window.addEventListener('click', (e) => { if (Date.now() - menuClosedAt < 450) { menuClosedAt = 0; e.stopPropagation(); e.preventDefault(); } }, true);
const baseMessageMenu = messageMenu;
messageMenu = function (id, m, x, y) {
  baseMessageMenu(id, m, x, y);
  for (const b of menu.querySelectorAll('button')) if (b.textContent === '🖼 Копировать картинку') b.textContent = '💾 Сохранить в Загрузки', (b.onclick = () => { closeMenu(); saveFile(m); });
  if (m.path && m.fname && m.kind !== 'image') { const b = button('💾 Сохранить в Загрузки', () => { closeMenu(); saveFile(m); }); menu.append(b); }
};
async function saveFile(m) {
  const ok = m.path && (await native.fileSave(m.path));
  toast(ok ? 'Сохранено в Загрузки/VAV' : 'Файл ещё не получен или удалён');
}

// ---------- вложения ----------
download = saveFile;
$('vSave').textContent = 'Сохранить'; $('vShow').textContent = 'Открыть в…';
const baseViewer = drawViewer;
drawViewer = async function () {
  const m = viewed();
  if (!m || extOf(m.fname) !== 'pdf' || !m.path || m.xfer) return baseViewer();
  // встроенный браузер Android не показывает PDF — рисуем страницы средствами системы
  const state = view_;
  clearViewer(); state.drawn = true;
  $('vName').textContent = m.fname;
  $('vPrev').hidden = $('vNext').hidden = true; $('vSave').hidden = $('vShow').hidden = false;
  try {
    const n = await native.pdfPages(m.path);
    if (view_ !== state || state.mid !== m.mid) return;
    const pages = mk('div', 'pdf');
    for (let i = 0; i < n; i++) { const img = mk('img'); img.loading = 'lazy'; img.src = native.pdfPageUrl(m.path, i); img.alt = `Страница ${i + 1}`; pages.append(img); }
    $('vBody').replaceChildren(pages);
  } catch { $('vBody').replaceChildren(mk('p', 'vnote', 'Не удалось открыть PDF (возможно, он защищён паролем).')); }
};
window.vavShare = async ({ files, text }) => {
  const people = Object.keys(contacts).filter((k) => !contacts[k].pending);
  if (!people.length) return toast('Сначала добавьте собеседника');
  if (!files.length && !text) return;
  openMenu(0, 0, [mk('div', 'menu-title', 'Кому отправить'), ...people.map((id) => ({ text: nameOf(id), run: async () => {
    select(id);
    for (const f of files) { const bytes = await native.fileRead(f.path); if (bytes) offerFile(id, new File([bytes], f.name), undefined, { path: f.path, url: f.url }); }
    if (text) sendText(id, String(text).slice(0, 4000));
  } }))]);
};

// ---------- звонок ----------
const callBar = document.querySelector('#call .bar');
let speakerOn = false, facing = 'user';
const barButton = (id, name, label, fn) => { const b = mk('button', '', icon(ICONS[name]) + `<small>${label}</small>`); b.id = id; b.type = 'button'; b.title = label; b.onclick = fn; return b; };
async function flipCam() {
  const c = call; if (!c?.cam || c.busy) return toast('Сначала включите камеру');
  c.busy = true;
  const next = facing === 'user' ? 'environment' : 'user', q = HEIGHTS[cfg.res];
  c.cam.stop(); // многие телефоны не открывают две камеры сразу
  let track = null;
  for (const want of [next, facing]) {
    try { track = (await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: want }, width: { ideal: q.w }, height: { ideal: q.h }, frameRate: { ideal: Number(cfg.fps) } } })).getVideoTracks()[0]; facing = want; break; }
    catch (e) { log('Камера ' + want + ': ' + e.name); }
  }
  if (call !== c) return track?.stop();
  c.cam = track; await setTrack(1, track); c.busy = false; sendState(); tune(); layout();
}
function setSpeaker(on) {
  speakerOn = on; $('cSpk').classList.toggle('on', on);
  droid.audioRoute(true, on);
}
function callMenu() {
  const r = $('cMore').getBoundingClientRect(), press = (id) => () => $(id).click();
  openMenu(r.left, r.top, [
    { text: '💬 Чат', run: press('cChat') },
    { text: call?.rec ? '⏹ Остановить запись' : '⏺ Записать разговор', run: press('cRec') },
    { text: '📸 Снимок экрана звонка', run: press('cShot') },
    { text: '🔊 Громкость', run: () => volumeMenu(0, 0) },
    { text: '📶 Качество связи', run: press('cStats') }
  ]);
}
$('cCam').after(barButton('cFlip', 'flip', 'Камера ⇄', flipCam), barButton('cSpk', 'speaker', 'Динамик', () => setSpeaker(!speakerOn)));
callBar.append(barButton('cMore', 'more', 'Ещё', callMenu));
const baseOpenCall = openCallUI;
openCallUI = function () {
  facing = 'user';
  baseOpenCall();
  closeDrawer(); openSheet(false);
  speakerOn = !!call.cam; $('cSpk').classList.toggle('on', speakerOn);
  droid.callState(true, !!call.cam); droid.audioRoute(true, speakerOn);
  paintBars();
};
const baseEnd = endCall;
endCall = function (tell, reason) {
  if (!call) return;
  const peerId = call.id;
  baseEnd(tell, reason);
  droid.callState(false, false); droid.audioRoute(false, false);
  document.body.classList.remove('pip');
  if (current !== peerId) document.body.classList.remove('inchat'); else document.body.classList.add('inchat');
  paintBars();
};
const baseLayout = layout;
layout = function () {
  baseLayout();
  const c = call; if (!c) return;
  droid.callState(true, !!c.cam);
  $('myCam').classList.toggle('nomirror', !cfg.mirror || facing !== 'user');
  const front = c.remote.screen ? 'screen' : 'cam';
  for (const [key, id] of Object.entries(TILES)) $(id).classList.toggle('big', spot ? spot === key : key === front);
  $('call').classList.toggle('voiceonly', !c.remote.cam && !c.remote.screen);
  const person = contacts[c.id];
  if (person && $('noVideo').dataset.id !== c.id + person.avatar.length) {
    $('noVideo').dataset.id = c.id + person.avatar.length;
  }
  if (person && !$('noVideo').querySelector('.ava')) {
    const big = mk('div', 'ava'); paintAva(big, c.id, nameOf(c.id), person.avatar); big.className = 'ava';
    $('noVideo').prepend(big);
  }
};
// всегда просим лучшее качество для того, что крупно на экране
myWish = function () {
  const small = document.body.classList.contains('callmini') || document.body.classList.contains('pip');
  const big = spot || (call.remote.screen ? 'screen' : 'cam');
  return { cam: call.rec || big === 'cam' ? 'full' : small ? 'thumb' : 'grid', screen: call.rec || big === 'screen' ? 'full' : 'thumb' };
};
// касание по маленькому окну делает его большим
for (const [key, id] of Object.entries(TILES)) $(id).addEventListener('click', (e) => { if (!$(id).classList.contains('big') && !e.target.closest('.tools')) { e.stopPropagation(); setSpot(key, true); } }, true);
$('cChat').addEventListener('click', () => paintBars());
// увеличение чужого экрана двумя пальцами
{
  const video = $('rScreen'), box = $('rScreenBox');
  let k = 1, x = 0, y = 0, from = null;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const paint = () => {
    const mx = (box.clientWidth * (k - 1)) / 2, my = (box.clientHeight * (k - 1)) / 2;
    x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y));
    video.style.transform = k > 1 ? `translate(${x}px,${y}px) scale(${k})` : '';
  };
  box.addEventListener('touchstart', (e) => { const t = e.touches; from = t.length === 2 ? { d: dist(t), k } : { px: t[0].clientX - x, py: t[0].clientY - y }; }, { passive: true });
  box.addEventListener('touchmove', (e) => {
    const t = e.touches; if (!from || !box.classList.contains('big')) return;
    if (t.length === 2 && from.d) k = Math.max(1, Math.min(5, from.k * (dist(t) / from.d)));
    else if (t.length === 1 && from.px !== undefined && k > 1) { x = t[0].clientX - from.px; y = t[0].clientY - from.py; }
    paint();
  }, { passive: true });
  box.addEventListener('touchend', () => (from = null));
}

// входящий вызов
const baseInvite = onInvite;
onInvite = function (id, d) {
  const free = !call && !ringing;
  baseInvite(id, d);
  if (free && ringing) { droid.incoming(nameOf(id), ringing.video); paintAva(ringAva, id, nameOf(id), contacts[id].avatar); ringAva.className = 'ava'; }
};
const ringAva = mk('div', 'ava'); $('ring').prepend(ringAva);
const baseRing = ring;
ring = function (src) { if (src || cfg.ringtone) return baseRing(src); droid.ring(true); };
const baseCloseRing = closeRing;
let answering = false;
closeRing = function () { baseCloseRing(); droid.ring(false); droid.incomingDone(answering); };
const baseAnswer = answer;
answer = function (withVideo) { answering = true; const run = baseAnswer(withVideo); answering = false; return run; };
// кнопки вызова были привязаны к прежним функциям напрямую
$('ringYes').onclick = () => answer(true); $('ringVoice').onclick = () => answer(false);

// имя собеседника приходит первым сообщением; если оно потерялось, переподключаемся один раз
const asked = new Set();
const baseOnline = onPeerOnline;
onPeerOnline = function (id) {
  baseOnline(id);
  setTimeout(() => {
    if (asked.has(id) || !contacts[id] || contacts[id].name || call || !isOnline(id)) return;
    if (Object.keys(incoming).concat(Object.keys(outgoing)).some((k) => k.startsWith(id))) return;
    asked.add(id); (conns[id] || []).forEach((c) => c.close()); delete conns[id]; connect(id);
  }, 4000);
};
$('sRingTest').onclick = () => { ring(draft.ringtone); setTimeout(() => { stopRing(); droid.ring(false); }, 3000); };
$('settings').addEventListener('close', () => droid.ring(false));

// ---------- уведомления и фон ----------
let inFront = true;
const who = () => current || '';
notify = function (heading, body) {
  if (!cfg.notify) return;
  const id = Object.keys(contacts).find((k) => nameOf(k) === heading) || who();
  if (heading && body !== 'Входящий звонок') droid.notifyMessage(heading, body, id);
};
const baseRead = markRead;
markRead = function (id) { if (inFront) baseRead(id); };
window.vavForeground = (on) => {
  inFront = on;
  if (!on) { flush(); return; }
  if (current) { droid.clearNotify(current); baseRead(current); }
  if (peer?.disconnected && !peer.destroyed) peer.reconnect();
  if (cfg) autoContacts().forEach(connect);
};
window.vavAction = async (action, id) => {
  if (action === 'answer') answer(true);
  else if (action === 'decline') decline();
  else if (action === 'open' && contacts[id]) select(id);
};

// ---------- свой сервер: туннель с проверкой отпечатка ----------
let tunnelPort = 0;
native.pin = async () => {
  const own = parseConn(cfg.conn);
  tunnelPort = own ? await native.pinTunnel(own.h, own.p, own.f) : await native.pinTunnel('', 0, '');
};
const baseOptions = peerOptions;
peerOptions = function () {
  const o = baseOptions();
  if (parseConn(cfg.conn) && tunnelPort) Object.assign(o, { host: '127.0.0.1', port: tunnelPort, secure: false });
  return o;
};

// ---------- настройки ----------
const settings = $('settings');
const setHead = mk('div', 'set-head');
const setTitle = mk('b', '', 'Настройки');
setHead.append(iconButton('back', 'Назад', () => (settings.classList.contains('inpane') ? settings.classList.remove('inpane') : settings.close())), setTitle);
settings.prepend(setHead);
const baseTab = showTab;
showTab = function (name) { baseTab(name); settings.classList.add('inpane'); paintLook(); };
async function openMobileSettings() {
  await openSettings();
  settings.classList.remove('inpane'); probeRun++; stopProbes();
  $('sRadius').value = cfg.radius; paintLook();
  const p = await native.prefs();
  $('sBack').checked = p.background; $('sLock').checked = p.lock; $('sBattery').hidden = p.battery;
  $('sSpeakerNote').hidden = false;
}
$('btnSettings').onclick = openMobileSettings;
const system = document.querySelector('[data-pane="system"]');
system.append(mk('div', 'android-only', `<label class="check"><input type="checkbox" id="sBack"> Работать в фоне: сообщения и звонки приходят, когда приложение свёрнуто</label>
<button type="button" id="sBattery" class="accent">Разрешить работу без ограничений батареи</button>
<label class="check"><input type="checkbox" id="sLock"> Спрашивать отпечаток или код телефона при входе</label>
<p id="sSpeakerNote">Если смахнуть VAV из списка недавних приложений, связь прекратится до следующего запуска.</p>`));
$('sBack').onchange = () => native.setPrefs({ background: $('sBack').checked });
$('sLock').onchange = () => native.setPrefs({ lock: $('sLock').checked });
$('sBattery').onclick = () => droid.battery();
const baseSecState = secState;
secState = function () { baseSecState(); if (!hasPassword) $('secState').textContent = 'Пароль не задан. Данные зашифрованы ключом этого телефона.'; };
const baseUpdate = showUpdate;
showUpdate = function (r) {
  baseUpdate(r);
  $('updState').textContent = $('updState').textContent.replace('VAV.exe', 'VAV.apk');
  if (r.none) $('updState').textContent = 'Выпусков с приложением для Android пока нет.';
};
// то, что имеет смысл только на компьютере
$('sTheme').closest('label').classList.add('desktop-only');
for (const id of ['sFront', 'sPtt', 'sLayout', 'sSpell', 'sDir', 'sOut', 'sRingOut', 'sScreenFps', 'sTray', 'sAutostart', 'sHw', 'sZoom']) {
  const label = $(id)?.closest('label'); if (label) label.classList.add('desktop-only');
}
$('sZoom').closest('label').classList.remove('desktop-only');
$('sZoom').closest('label').firstChild.textContent = 'Размер текста: ';
document.querySelector('[data-pane="security"] h3 + p').textContent = 'Код, контакты, переписка и настройки в файле, зашифрованном паролем. Копия подходит и для программы на компьютере.';

// ---------- кнопка «Назад» ----------
window.vavBack = () => {
  const has = (c) => document.body.classList.contains(c);
  if (has('overlock') && (has('incall') || $('ring').open)) return true; // телефон заблокирован: дальше звонка не пускаем
  if (menu) { closeMenu(); return true; }
  const dialog = [...document.querySelectorAll('dialog[open]')].at(-1);
  if (dialog) {
    if (dialog.id === 'lock') return false;
    if (dialog.id === 'settings' && dialog.classList.contains('inpane')) dialog.classList.remove('inpane');
    else if (dialog.id === 'ring') return false;
    else if (dialog.id === 'ask') $('askNo').click();
    else dialog.close();
    return true;
  }
  if (has('adding')) { openSheet(false); return true; }
  if (has('drawer')) { closeDrawer(); return true; }
  if (chat.classList.contains('searching')) { chat.classList.remove('searching'); $('search').value = ''; renderMessages(); return true; }
  if (has('calltalk')) { $('cChat').click(); return true; }
  if (has('incall') && !has('callmini')) { setMini(true); document.body.classList.add('inchat'); paintBars(); return true; }
  if (has('inchat')) { closeChat(); return true; }
  return false;
};
// то, что пришло от системы (уведомление, «Поделиться»), ждёт, пока загрузятся данные
const basePeer = startPeer;
let readySent = false;
startPeer = function () {
  const run = basePeer();
  if (!readySent) { readySent = true; droid.ready(); }
  return run;
};
