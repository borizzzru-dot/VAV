'use strict';
// ---------- мобильный слой поверх общего ядра ----------
document.body.classList.add('mobile');

// настройки по умолчанию для телефона
Object.assign(DEFAULTS, { enter: 'line', accent: 'theme', wall: 'pattern', radius: 18, speaker: null });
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

// ---------- список чатов ----------
const aside = document.querySelector('aside');
const bar = mk('div', 'appbar');
const title = mk('div', 'apptitle'); title.append(mk('b', '', 'VAV'), $('netState'));
bar.append(title, iconButton('search', 'Поиск', () => openSearch()));
aside.prepend(bar);
const hint = mk('div', 'nochats', '<b>Пока нет чатов</b><span>Нажмите на карандаш и введите код собеседника<br>или отправьте ему свой.</span>');
aside.append(hint);
const fab = iconButton('pen', 'Новый чат', () => openSheet(true), 'fab');
aside.append(fab);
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
    it.li.dataset.id = it.id;
    if (it.last) { const t = mk('time'); t.textContent = shortTime(it.last); it.li.append(t); }
    list.append(it.li);
  }
  hint.hidden = items.length > 0;
};

const shareCode = () => droid.share('Мой код в VAV: ' + myId);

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
$('btnAudio').innerHTML = svgOf('phone'); $('btnVideo').innerHTML = svgOf('video');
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
  document.body.classList.add('inchat'); openSheet(false); droid.clearNotify(id); paintSend(); paintBars();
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
sendButton.innerHTML = svgOf('send'); sendButton.setAttribute('aria-label', 'Отправить'); sendButton.classList.add('round');
$('btnFile').innerHTML = svgOf('clip'); $('btnVoice').classList.add('round', 'accent');
const voiceFace = () => { $('btnVoice').innerHTML = svgOf(voice ? 'send' : 'mic'); $('sendForm').classList.toggle('rec', !!voice); };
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
const barButton = (id, name, label, fn) => { const b = mk('button', '', svgOf(name) + `<small>${label}</small>`); b.id = id; b.type = 'button'; b.title = label; b.onclick = fn; return b; };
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
  openSheet(false); closeScreens();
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
  const own = serverConn();
  tunnelPort = own ? await native.pinTunnel(own.h, own.p, own.f) : await native.pinTunnel('', 0, '');
};
const baseOptions = peerOptions;
peerOptions = function () {
  const o = baseOptions();
  if (serverConn() && tunnelPort) Object.assign(o, { host: '127.0.0.1', port: tunnelPort, secure: false });
  return o;
};
// выдача временного пароля встроенного сервера тоже идёт через туннель: WebView не доверяет самоподписанному сертификату
turnBase = () => { const o = serverConn(); return tunnelPort ? `http://127.0.0.1:${tunnelPort}` : `https://${o.h}:${o.p}`; };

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
<p id="sSpeakerNote">Если смахнуть VAV из списка недавних приложений, связь в фоне остаётся (нужен свой сервер VAV). «Принудительная остановка» в настройках Android её отключает.</p>
<button type="button" id="sPerms" class="ghost">Проверить разрешения…</button>`));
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
  if (has('barhidden') && !menu && !document.querySelector('dialog[open]')) { setBar(false); return true; }
  if (has('overlock') && (has('incall') || $('ring').open)) return true; // телефон заблокирован: дальше звонка не пускаем
  if (menu) { closeMenu(); return true; }
  if (has('shooting')) { closeScreen(); return true; }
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
  if (closeScreen()) return true;
  if (chat.classList.contains('searching')) { chat.classList.remove('searching'); $('search').value = ''; renderMessages(); return true; }
  if (has('calltalk')) { $('cChat').click(); return true; }
  if (has('incall') && !has('callmini')) { setMini(true); document.body.classList.add('inchat'); paintBars(); return true; }
  if (has('inchat')) { closeChat(); return true; }
  if (tab !== 'chats') { showPage('chats'); return true; }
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

// ---------- разрешения: экран первого запуска с объяснением каждого ----------
const PERMS = [
  ['mic', '🎤 Микрофон', 'Чтобы собеседник слышал вас в звонках и голосовых сообщениях.'],
  ['camera', '📷 Камера', 'Для видеозвонков и фото в чат. Без видеозвонков можно не разрешать.'],
  ['notif', '🔔 Уведомления', 'Чтобы видеть новые сообщения и входящие звонки, когда приложение закрыто.'],
  ['bt', '🎧 Bluetooth-гарнитура', 'Чтобы звук звонка шёл в наушники и гарнитуру.'],
  ['battery', '🔋 Работа в фоне', 'Без ограничений батареи система не усыпляет VAV, и звонки доходят при выключенном экране.'],
  ['fsi', '📞 Звонок поверх экрана блокировки', 'Чтобы входящий звонок открывался на весь экран, как обычный вызов.']
];
async function onboard(force) {
  let st = await native.permState();
  if (!force && PERMS.every(([k]) => st[k])) { try { localStorage.setItem('vav.onb2', '1'); } catch {} return; }
  if (document.getElementById('onb')) return;
  const dlg = document.createElement('dialog'); dlg.id = 'onb';
  dlg.innerHTML = '<h2>Разрешения для VAV</h2><p class="hint">Приложение просит доступ только к тому, что нужно для звонков и сообщений. Каждое разрешение можно выдать позже. <b>Файлы:</b> доступ ко всем файлам не нужен — вложения вы выбираете сами в системном окне, а принятые файлы сохраняются в «Загрузки/VAV».</p><div id="onbList"></div><div class="actions"><button type="button" id="onbDone" class="accent">Готово</button></div>';
  const list = dlg.querySelector('#onbList');
  const paint = () => {
    list.replaceChildren(...PERMS.map(([k, title, why]) => {
      const row = document.createElement('div'); row.style.cssText = 'margin:12px 0';
      const b = document.createElement('b'); b.textContent = (st[k] ? '✅ ' : '') + title;
      const p = document.createElement('p'); p.textContent = why; p.style.cssText = 'margin:4px 0;opacity:.75;font-size:14px';
      row.append(b, p);
      if (!st[k]) { const btn = document.createElement('button'); btn.type = 'button'; btn.textContent = 'Разрешить'; btn.className = 'accent'; btn.onclick = () => native.askPerm(k); row.append(btn); }
      return row;
    }));
  };
  paint();
  const poll = setInterval(async () => { try { st = await native.permState(); paint(); } catch {} }, 1000);
  const close = () => { clearInterval(poll); try { localStorage.setItem('vav.onb2', '1'); } catch {} dlg.close(); dlg.remove(); };
  dlg.querySelector('#onbDone').onclick = close; dlg.oncancel = close;
  document.body.append(dlg); dlg.showModal();
}
$('sPerms').onclick = () => onboard(true);
(function waitStart(n) {
  let seen = false; try { seen = localStorage.getItem('vav.onb2') === '1'; } catch {}
  if (seen) return;
  if (typeof cfg !== 'undefined' && cfg && $('netState')) return setTimeout(() => onboard(false), 1200);
  if (n < 100) setTimeout(() => waitStart(n + 1), 300);
})(0);
