'use strict';
// ---------- оформление для компьютера: колонка разделов, список, панель пользователя, сведения о собеседнике ----------
// Собственный дизайн: те же данные и функции, другая раскладка. Только для Windows; в Android своя оболочка.
const LAY = { mode: 'home' };
const svg = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONS = {
  home: svg('<path d="M4 5h16v11H10l-5 4v-4H4z"/>'),
  rooms: svg('<path d="M4 12v4M8 8v10M12 4v16M16 8v10M20 12v4"/>'),
  add: svg('<path d="M12 5v14M5 12h14"/>'),
  gear: svg('<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>'),
  mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
  head: svg('<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>')
};
const mk = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); Object.assign(e, attrs); if (html) e.innerHTML = html; return e; };

document.body.classList.add('dc');
// узкая колонка разделов
const rail = mk('nav', { id: 'rail' });
const railBtn = (key, title, icon, fn) => { const b = mk('button', { type: 'button', title, className: 'rb' }, icon); b.dataset.rail = key; b.onclick = fn; return b; };
rail.append(
  railBtn('home', 'Личные сообщения', ICONS.home, () => setMode('home')),
  mk('i', { className: 'sep' }),
  railBtn('rooms', 'Голосовые комнаты', ICONS.rooms, () => setMode('rooms')),
  railBtn('add', 'Добавить собеседника', ICONS.add, () => { setMode('home'); $('addId').focus(); }),
  mk('span', { className: 'grow' }),
  railBtn('set', 'Настройки', ICONS.gear, () => $('btnSettings').click())
);
document.body.prepend(rail);

const side = document.querySelector('aside');
const title = mk('div', { id: 'sideTitle' }, '<span></span><button type="button" id="roomNew" class="ghost" title="Новая комната" hidden>+</button>');
side.prepend(title);
const rooms = mk('ul', { id: 'roomList' });
side.insertBefore(rooms, $('contacts'));

// панель пользователя внизу
const panel = mk('div', { id: 'userPanel' }, `<button type="button" id="upMe" title="Мой профиль и код"><span id="upAva" class="ava"></span><span class="who"><b id="upName"></b><small id="upState"></small></span></button>
  <button type="button" id="upMic" class="ic" title="Микрофон">${ICONS.mic}</button>
  <button type="button" id="upDeaf" class="ic" title="Звук">${ICONS.head}</button>
  <button type="button" id="upSet" class="ic" title="Настройки">${ICONS.gear}</button>`);
side.append(panel);
const meBox = side.querySelector('.me');
$('upMe').onclick = (e) => { e.stopPropagation(); meBox.classList.toggle('open'); };
document.addEventListener('click', (e) => { if (!meBox.contains(e.target) && !panel.contains(e.target)) meBox.classList.remove('open'); });
$('upSet').onclick = () => $('btnSettings').click();
// звук и микрофон: во время звонка или в комнате управляют ими, вне разговора запоминают выбор
LAY.muted = false; LAY.deaf = false;
function paintPanel() {
  $('upMic').classList.toggle('off', LAY.muted); $('upDeaf').classList.toggle('off', LAY.deaf);
  $('upMic').title = LAY.muted ? 'Включить микрофон' : 'Выключить микрофон'; $('upDeaf').title = LAY.deaf ? 'Включить звук' : 'Выключить звук';
}
$('upMic').onclick = () => { LAY.muted = !LAY.muted; paintPanel(); if (typeof roomApplyAudio === 'function') roomApplyAudio(); if (call && !!call.mic?.enabled === LAY.muted) $('cMic').click(); };
$('upDeaf').onclick = () => { LAY.deaf = !LAY.deaf; if (LAY.deaf) LAY.muted = true; else if (LAY.deaf === false) LAY.muted = LAY.muted; paintPanel(); if (typeof roomApplyAudio === 'function') roomApplyAudio(); document.querySelectorAll('#rOut,#rVoice,#rSystem').forEach((a) => { a.dataset.deaf = LAY.deaf ? '1' : ''; if (LAY.deaf) a.volume = 0; else a.volume = 1; }); };
function syncPanel() {
  paintAva($('upAva'), myId, cfg.name, cfg.avatar); $('upAva').className = 'ava on';
  $('upName').textContent = cfg.name || 'Без имени';
  $('upState').textContent = ($('netState').textContent || '').replace('● ', '');
  $('upState').className = $('netState').className.includes('off') ? 'bad' : '';
}
new MutationObserver(syncPanel).observe($('netState'), { childList: true, characterData: true, subtree: true, attributes: true });
const baseMe = renderMe; renderMe = function () { baseMe(); syncPanel(); };

// правая панель со сведениями
const info = mk('aside', { id: 'info' });
document.body.append(info);
async function paintInfo() {
  if (!current || !contacts[current] || LAY.mode !== 'home') return void (info.hidden = true);
  info.hidden = false;
  const x = contacts[current], head = mk('div', { className: 'ic-head' });
  const a = mk('div', { className: 'ava big' + (isOnline(current) ? ' on' : '') }); paintAva(a, current, nameOf(current), x.avatar);
  head.append(a, mk('b', {}, ''), mk('small'));
  head.querySelector('b').textContent = nameOf(current);
  head.querySelector('small').textContent = isOnline(current) ? 'в сети' : 'не в сети';
  info.replaceChildren(head, peerProfileBody(current));
}
const baseHead = renderHeader; renderHeader = function () { baseHead(); paintInfo(); };
const baseSelect = select; select = function (id) { LAY.mode === 'home' || setMode('home'); baseSelect(id); };

function setMode(mode) {
  LAY.mode = mode;
  document.body.dataset.mode = mode;
  rail.querySelectorAll('[data-rail]').forEach((b) => b.classList.toggle('sel', b.dataset.rail === mode));
  title.querySelector('span').textContent = mode === 'rooms' ? 'Голосовые комнаты' : 'Личные сообщения';
  $('roomNew').hidden = mode !== 'rooms';
  if (typeof roomShow === 'function') roomShow(mode === 'rooms');
  paintInfo();
}
// переименовать, удалить, переподключить — в меню «⋯» (то же, что по правой кнопке на контакте)
const more = mk('button', { type: 'button', id: 'btnMore', title: 'Ещё' }, '⋯');
more.onclick = (e) => { const r = more.getBoundingClientRect(); contactMenu(current, r.left, r.bottom + 4); };
$('btnDelete').after(more);
paintPanel(); syncPanel(); setMode('home');
