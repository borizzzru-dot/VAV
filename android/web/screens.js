'use strict';
// ---------- нижняя навигация, экраны, поиск, архив, избранное, медиа, камера ----------

// ---------- значки вместо эмодзи в меню ----------
const EMOJI_ICONS = { '🔍': 'search', '🔄': 'refresh', '✏️': 'pen', '📋': 'copy', '🗑': 'trash', '👁': 'eye', '🖼': 'gallery', '↩': 'reply', '➡': 'forward', '💾': 'download', '💬': 'chats', '⏹': 'stop', '⏺': 'record', '📸': 'camera', '🔊': 'volume', '📶': 'signal', '⭐': 'star', '📌': 'pin', '🗄': 'archive', '📞': 'phone', '🎤': 'mic', '📎': 'clip' };
const splitEmoji = (text) => { for (const [e, name] of Object.entries(EMOJI_ICONS)) if (text.startsWith(e)) return [name, text.slice(e.length).trim()]; return [null, text]; };
const setLabel = (node, name, text) => { node.innerHTML = svgOf(name); node.append(mk('span')); node.lastChild.textContent = text; };
const menuBefore = openMenu;
openMenu = function (x, y, items) {
  menuBefore(x, y, items);
  for (const b of menu.querySelectorAll(':scope > button')) { const [name, text] = splitEmoji(b.textContent); if (name) setLabel(b, name, text); }
};

// ---------- экраны поверх приложения ----------
const screens = [];
function openScreen(title, cls, render, onClose) {
  const node = mk('section', 'screen ' + cls), head = mk('div', 'screen-head'), body = mk('div', 'screen-body');
  const name = mk('b'); name.textContent = title;
  head.append(iconButton('back', 'Назад', () => closeScreen()), name);
  node.append(head, body);
  const item = { node, head, body, onClose, redraw: () => render?.(body, item) };
  screens.push(item); document.body.append(node); item.redraw();
  return item;
}
function closeScreen() {
  const item = screens.pop(); if (!item) return false;
  item.onClose?.(); item.node.classList.add('leaving');
  setTimeout(() => item.node.remove(), 180);
  return true;
}
function closeScreens() { while (closeScreen()); }
const redrawScreens = () => screens.forEach((s) => s.live && s.redraw());
const empty = (icon, title, text) => { const e = mk('div', 'blank', svgOf(icon) + '<b></b><span></span>'); e.querySelector('b').textContent = title; e.querySelector('span').textContent = text; return e; };
const avaOf = (id) => { const a = mk('div'); paintAva(a, id, nameOf(id), contacts[id].avatar); a.className = 'ava' + (isOnline(id) ? ' on' : ''); return a; };
function row(lead, title, sub, onclick, tail) {
  const b = mk('div', 'row-item'), w = mk('div', 'who'), t = mk('b'), s = mk('small');
  t.textContent = title; s.textContent = sub; w.append(t, s);
  b.append(lead, w); if (tail) b.append(tail);
  b.tabIndex = 0; b.setAttribute('role', 'button'); b.onclick = onclick;
  return b;
}
const badgeIcon = (name, cls = '') => mk('div', 'circle ' + cls, svgOf(name));
const card = (...nodes) => { const c = mk('div', 'card'); c.append(...nodes); return c; };
function openChat(id, mid) {
  closeScreens(); showPage('chats'); select(id);
  if (mid) setTimeout(() => {
    const t = $('messages').querySelector(`[data-mid="${CSS.escape(mid)}"]`);
    if (t) { t.scrollIntoView({ block: 'center' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1500); }
  }, 60);
}
function callWith(id, video) { openChat(id); setTimeout(() => startCall(video), 250); }
const allMessages = () => Object.entries(contacts).flatMap(([id, c]) => c.log.map((m) => ({ id, m })));

// ---------- нижняя панель ----------
let tab = 'chats';
const PAGES = [['chats', 'Чаты', 'chats'], ['calls', 'Звонки', 'phone'], ['contacts', 'Контакты', 'contacts'], ['me', 'Профиль', 'profile']];
const nav = mk('nav', 'tabs');
for (const [key, text, icon] of PAGES) {
  const b = mk('button', '', `<i>${svgOf(icon)}</i><span>${text}</span><em hidden></em>`);
  b.type = 'button'; b.dataset.tab = key; b.onclick = () => showPage(key); nav.append(b);
}
const pages = { calls: mk('div', 'page'), contacts: mk('div', 'page'), me: mk('div', 'page') };
for (const [k, p] of Object.entries(pages)) { p.id = 'page-' + k; p.hidden = true; aside.append(p); }
aside.append(nav);
const appName = title.querySelector('b');
function showPage(key) {
  const changed = tab !== key; tab = key; document.body.dataset.tab = key;
  appName.textContent = key === 'chats' ? 'VAV' : PAGES.find((p) => p[0] === key)[1];
  for (const b of nav.children) b.classList.toggle('sel', b.dataset.tab === key);
  $('contacts').hidden = filters.hidden = key !== 'chats';
  hint.hidden = key !== 'chats' || Object.keys(contacts || {}).length > 0;
  for (const [k, p] of Object.entries(pages)) p.hidden = k !== key;
  fab.hidden = key === 'me' || key === 'calls';
  paintPage();
  if (changed) { const el = key === 'chats' ? $('contacts') : pages[key]; el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter'); }
}

// ---------- список чатов: фильтры, закреплённые, архив ----------
let filter = 'all';
const filters = mk('div', 'filters');
for (const [key, text] of [['all', 'Все'], ['unread', 'Непрочитанные'], ['online', 'В сети']]) {
  const b = button(text, () => { filter = key; renderContacts(); }); b.dataset.f = key; filters.append(b);
}
bar.after(filters);
const contactsBefore = renderContacts;
renderContacts = function () {
  // новое сообщение возвращает чат из архива
  for (const id of Object.keys(contacts)) if (contacts[id].arch && unread[id]) delete contacts[id].arch;
  contactsBefore();
  const list = $('contacts');
  const byId = new Map([...list.children].map((li) => [li.dataset.id, li]));
  const archived = Object.keys(contacts).filter((id) => contacts[id].arch);
  for (const [id, li] of byId) {
    const c = contacts[id];
    li.hidden = !!c.arch || (filter === 'unread' && !unread[id]) || (filter === 'online' && !isOnline(id));
    if (c.pin) { li.classList.add('pinned'); li.append(mk('i', 'pinmark', svgOf('pin'))); list.prepend(li); }
  }
  if (archived.length && filter === 'all') list.prepend(row(badgeIcon('archive', 'soft'), 'Архив', archived.map(nameOf).join(', '), openArchive));
  for (const b of filters.children) b.classList.toggle('sel', b.dataset.f === filter);
  const missed = callHistory().filter((c) => c.missed && c.m.time > (cfg.callsSeen || 0)).length;
  const dot = (key, n) => { const e = nav.querySelector(`[data-tab="${key}"] em`); e.hidden = !n; e.textContent = n > 99 ? '99+' : n; };
  dot('chats', Object.values(unread).reduce((a, b) => a + b, 0)); dot('calls', missed);
  if (tab !== 'chats') { hint.hidden = true; paintPage(); }
  redrawScreens();
};
contactMenu = function (id, x, y) {
  const c = contacts[id];
  openMenu(x, y, [
    { text: c.pin ? '📌 Открепить' : '📌 Закрепить', run: () => flag(id, 'pin') },
    { text: c.arch ? '🗄 Вернуть из архива' : '🗄 В архив', run: () => flag(id, 'arch') },
    { text: '👁 Профиль', run: () => openProfile(id) },
    ...deviceItems(id),
    { text: '🔄 Переподключить', run: () => reconnect(id) },
    { text: '✏️ Переименовать', run: () => renameContact(id) },
    { text: '📋 Копировать код', run: () => copyText(id).then(() => toast('Код скопирован')) },
    { text: '🗑 Удалить контакт', bad: true, run: () => askRemove(id) }
  ]);
};
function flag(id, key) { if (contacts[id][key]) delete contacts[id][key]; else contacts[id][key] = true; save(); renderContacts(); }
function openArchive() {
  openScreen('Архив', 'archive', (body) => {
    const ids = Object.keys(contacts).filter((id) => contacts[id].arch);
    body.replaceChildren(...ids.map((id) => {
      const r = row(avaOf(id), nameOf(id), contacts[id].log.at(-1)?.text || '', () => openChat(id));
      r.oncontextmenu = (e) => { e.preventDefault(); contactMenu(id, e.clientX, e.clientY); };
      return r;
    }));
    if (!ids.length) body.append(empty('archive', 'Архив пуст', 'Долгое нажатие на чат — «В архив».'));
  }).live = true;
}

// ---------- страницы «Звонки», «Контакты», «Профиль» ----------
function callHistory() {
  return allMessages().filter(({ m }) => m.text.startsWith('📞')).map(({ id, m }) => ({
    id, m, out: !!m.out, missed: !m.out && /Пропущенный|не состоялся|отклон/i.test(m.text)
  })).sort((a, b) => b.m.time - a.m.time);
}
const meBlock = document.querySelector('.me');
pages.me.append(meBlock);
const link = (icon, text, fn) => row(badgeIcon(icon, 'soft'), text, '', fn);
function paintPage() {
  if (!contacts) return;
  if (tab === 'calls') {
    const items = callHistory().slice(0, 100);
    pages.calls.replaceChildren(...items.map(({ id, m, out, missed }) => {
      const redial = iconButton('phone', 'Позвонить', (e) => { e.stopPropagation(); callWith(id, false); });
      const r = row(avaOf(id), nameOf(id), '', () => openChat(id), redial);
      const what = m.text.replace('📞', '').replace(/^\s*Звонок,/, out ? 'Исходящий,' : 'Входящий,').trim();
      const s = r.querySelector('small'); s.innerHTML = svgOf(out ? 'out' : 'in', `class="dir${missed ? ' bad' : ''}"`);
      s.append(`${shortTime(m.time)} · ${what}`);
      if (missed) r.classList.add('missed');
      return r;
    }));
    if (!items.length) pages.calls.append(empty('phone', 'Звонков пока не было', 'Откройте чат и нажмите на трубку или камеру.'));
    else if ((cfg.callsSeen || 0) < items[0].m.time) { cfg.callsSeen = items[0].m.time; save(); nav.querySelector('[data-tab="calls"] em').hidden = true; }
  }
  if (tab === 'contacts') {
    const ids = Object.keys(contacts).filter((id) => !contacts[id].pending).sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'ru'));
    pages.contacts.replaceChildren(card(link('plus', 'Добавить по коду', () => openSheet(true)), link('share', 'Отправить мой код', shareCode)),
      ...ids.map((id) => row(avaOf(id), nameOf(id), isOnline(id) ? 'в сети' : 'не в сети', () => openProfile(id))));
    if (!ids.length) pages.contacts.append(empty('contacts', 'Пока нет контактов', 'Добавьте собеседника по его коду.'));
  }
  if (tab === 'me') {
    pages.me.replaceChildren(meBlock,
      card(link('share', 'Отправить мой код', shareCode), link('star', 'Избранное', openFavorites), link('archive', 'Архив', openArchive)),
      card(link('contacts', 'Аккаунт и устройства', async () => { await openMobileSettings(); showTab('account'); }), link('palette', 'Оформление и темы', async () => { await openMobileSettings(); showTab('look'); }),
        link('security', 'Пароль и резервная копия', async () => { await openMobileSettings(); showTab('security'); }),
        link('settings', 'Все настройки', openMobileSettings)));
  }
}

// ---------- избранное ----------
function openFavorites() {
  openScreen('Избранное', 'favorites', (body) => {
    const items = allMessages().filter(({ m }) => m.star).sort((a, b) => b.m.time - a.m.time);
    body.replaceChildren(...items.map(({ id, m }) => row(avaOf(id), nameOf(id), m.text, () => openChat(id, m.mid), mk('time', '', shortTime(m.time)))));
    if (!items.length) body.append(empty('star', 'Здесь пусто', 'Долгое нажатие на сообщение — «В избранное».'));
  }).live = true;
}
const messageMenuBefore = messageMenu;
messageMenu = function (id, m, x, y) {
  messageMenuBefore(id, m, x, y);
  const b = button('', () => { closeMenu(); if (m.star) delete m.star; else m.star = true; save(); renderMessages(); redrawScreens(); });
  setLabel(b, 'star', m.star ? 'Убрать из избранного' : 'В избранное');
  menu.querySelector(':scope > button').before(b);
};

// ---------- профиль собеседника и общие материалы ----------
function openProfile(id) {
  let kind = 'media';
  openScreen('Профиль', 'scr-profile', (body, self) => {
    if (!contacts[id]) return closeScreen();
    const top = mk('div', 'hero-card'), name = mk('h2'), state = mk('p'), code = mk('button', 'codechip');
    name.textContent = nameOf(id); state.textContent = isOnline(id) ? 'в сети' : 'не в сети'; state.className = isOnline(id) ? 'online' : '';
    code.type = 'button'; setLabel(code, 'copy', id); code.onclick = () => copyText(id).then(() => toast('Код скопирован'));
    top.append(avaOf(id), name, state, code);
    const act = (icon, text, fn) => { const b = mk('button', '', svgOf(icon) + `<small>${text}</small>`); b.type = 'button'; b.onclick = fn; return b; };
    const actions = mk('div', 'quick');
    actions.append(act('chats', 'Чат', () => openChat(id)), act('phone', 'Звонок', () => callWith(id, false)), act('video', 'Видео', () => callWith(id, true)),
      act('more', 'Ещё', (e) => contactMenu(id, e.clientX, e.clientY)));
    const info = contacts[id].info || {}, facts = [['О себе', info.bio], ['Город', info.city], ['День рождения', info.birth]].filter((f) => f[1]);
    const about = facts.length ? card(...facts.map(([t, v]) => row(badgeIcon('profile', 'soft'), v, t, null))) : null;
    const devs = devsOf(id), devCard = card(...devs.map((dev) => {
      const e = (contacts[id].devs || []).find((d) => d.id === dev);
      return row(badgeIcon(e?.kind === 'pc' ? 'video' : 'phone', 'soft'), (e?.label || 'Устройство') + (devConn(dev) ? ' · в сети' : ''), 'ключ: ' + dev, () => copyText(dev).then(() => toast('Ключ скопирован')));
    }));
    const devTitle = mk('h3'); devTitle.textContent = devs.length > 1 ? 'Устройства' : 'Устройство';
    const seg = mk('div', 'segments');
    for (const [k, t] of [['media', 'Фото и видео'], ['files', 'Файлы'], ['voice', 'Голосовые']]) { const b = button(t, () => { kind = k; self.redraw(); }); b.classList.toggle('sel', k === kind); seg.append(b); }
    const files = contacts[id].log.filter((m) => m.fname && m.path && !m.xfer).reverse();
    const pick = files.filter((m) => (kind === 'voice' ? m.kind === 'audio' : kind === 'media' ? m.kind === 'image' || m.kind === 'video' : !['image', 'video', 'audio'].includes(m.kind)));
    const shared = mk('div', kind === 'media' ? 'grid' : 'card');
    for (const m of pick) {
      if (kind === 'media') {
        const b = mk('button', 'thumb'); b.type = 'button'; b.setAttribute('aria-label', m.fname); b.onclick = () => openViewer(id, m);
        const src = m.thumb || (m.kind === 'image' ? m.url : '');
        if (src) { const img = mk('img'); img.loading = 'lazy'; img.src = src; img.alt = ''; b.append(img); }
        if (m.kind === 'video') b.append(mk('i', '', svgOf('play')));
        shared.append(b);
      } else if (kind === 'files') shared.append(row(badgeIcon('file', 'soft'), m.fname, shortTime(m.time), () => openViewer(id, m)));
      else shared.append(row(badgeIcon('mic', 'soft'), m.out ? 'Вы' : nameOf(id), shortTime(m.time), () => openChat(id, m.mid)));
    }
    body.replaceChildren(top, actions, ...(about ? [about] : []), devTitle, devCard, seg, pick.length ? shared : empty(kind === 'voice' ? 'mic' : kind === 'files' ? 'file' : 'gallery', 'Пока ничего нет', 'Здесь появится всё, чем вы обменялись.'));
  }).live = true;
}
ava.addEventListener('click', () => current && openProfile(current));
$('peerName').parentElement.addEventListener('click', () => current && openProfile(current));

// ---------- общий поиск ----------
function openSearch() {
  const input = mk('input'); input.type = 'search'; input.id = 'findAll'; input.placeholder = 'Чаты и сообщения';
  const s = openScreen('', 'searching-all', (body) => {
    const q = input.value.trim().toLowerCase(), label = (t) => { const h = mk('h3'); h.textContent = t; return h; };
    if (!q) return body.replaceChildren(empty('search', 'Что найти?', 'Имя, код или слова из переписки.'));
    const people = Object.keys(contacts).filter((id) => (nameOf(id) + ' ' + id).toLowerCase().includes(q));
    const found = allMessages().filter(({ m }) => m.text.toLowerCase().includes(q)).sort((a, b) => b.m.time - a.m.time).slice(0, 60);
    body.replaceChildren();
    if (people.length) body.append(label('Чаты'), ...people.map((id) => row(avaOf(id), nameOf(id), id, () => openChat(id))));
    if (found.length) body.append(label('Сообщения'), ...found.map(({ id, m }) => row(avaOf(id), nameOf(id), m.text, () => openChat(id, m.mid), mk('time', '', shortTime(m.time)))));
    if (!people.length && !found.length) body.append(empty('search', 'Ничего не найдено', 'Попробуйте другие слова.'));
  });
  s.head.querySelector('b').replaceWith(input);
  input.oninput = () => s.redraw(); input.focus();
}

// ---------- записи в переписке: звонки, избранное, голосовые ----------
const seconds = (t) => (Number.isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '');
function player(audio, mid) {
  const box = mk('div', 'player'), play = iconButton('play', 'Воспроизвести', () => (audio.paused ? audio.play() : audio.pause()), 'circle');
  const wave = mk('div', 'wave'), time = mk('small');
  let n = [...mid].reduce((a, ch) => (a * 33 + ch.charCodeAt(0)) >>> 0, 5381);
  for (let i = 0; i < 26; i++) { n = (n * 1103515245 + 12345) >>> 0; const b = mk('i'); b.style.height = 5 + (n >>> 27) / 31 * 17 + 'px'; wave.append(b); }
  const paint = () => {
    const on = !audio.paused, part = Number.isFinite(audio.duration) && audio.duration ? audio.currentTime / audio.duration : 0;
    play.innerHTML = svgOf(on ? 'pause' : 'play'); box.classList.toggle('playing', on);
    [...wave.children].forEach((b, i) => b.classList.toggle('done', i < part * 26));
    time.textContent = seconds(on || audio.currentTime ? audio.currentTime : audio.duration) || 'Голосовое';
  };
  audio.onplay = audio.onpause = audio.ontimeupdate = audio.ondurationchange = audio.onended = paint;
  wave.onclick = (e) => { if (Number.isFinite(audio.duration)) audio.currentTime = audio.duration * (e.offsetX / wave.clientWidth); };
  box.append(play, wave, time); paint();
  return box;
}
const messagesBefore = renderMessages;
renderMessages = function () {
  messagesBefore();
  const byMid = new Map((contacts[current]?.log || []).map((m) => [m.mid, m]));
  for (const d of $('messages').querySelectorAll('.msg')) {
    const m = d.dataset.mid ? byMid.get(d.dataset.mid) : null;
    const audio = d.querySelector(':scope > audio');
    if (audio) { audio.before(player(audio, d.dataset.mid || 'v')); audio.hidden = true; }
    for (const node of [...d.childNodes]) {
      if (node.nodeType !== 3) continue;
      if (node.textContent.startsWith('📞')) {
        const chip = mk('span', 'callchip', svgOf('phone'));
        chip.append(node.textContent.replace('📞', '').trim()); node.replaceWith(chip);
      } else if (node.textContent.startsWith('📎 ')) node.textContent = node.textContent.slice(3);
      else if (node.textContent.startsWith('🎤')) node.textContent = audio ? '' : node.textContent.replace('🎤', '').trim();
    }
    if (m?.star) (d.querySelector(':scope > time') || d.appendChild(mk('time'))).prepend(mk('i', 'starmark', svgOf('star')));
  }
};
const listBefore = renderContacts;
renderContacts = function () {
  listBefore();
  for (const s of $('contacts').querySelectorAll('li .who small')) { const [name, text] = splitEmoji(s.textContent); if (name === 'phone' || name === 'mic' || name === 'clip') setLabel(s, name, text); }
};

// ---------- вложения и камера ----------
const media = mk('input'); media.type = 'file'; media.id = 'media'; media.accept = 'image/*,video/*'; media.multiple = true; media.hidden = true;
document.body.append(media);
const audioPick = mk('input'); audioPick.type = 'file'; audioPick.accept = 'audio/*'; audioPick.multiple = true; audioPick.hidden = true;
document.body.append(audioPick);
audioPick.onchange = () => { if (current) { accept(current); for (const f of audioPick.files) offerFile(current, f); } audioPick.value = ''; };
// визитка: код собеседника уходит обычным сообщением, получатель может добавить его по коду
function pickContactCard() {
  const to = current, people = Object.keys(contacts).filter((k) => !contacts[k].pending && k !== to);
  if (!people.length) return toast('Других контактов пока нет');
  openMenu(0, 0, [mk('div', 'menu-title', 'Чей контакт отправить'), ...people.map((k) => ({ text: nameOf(k), run: () => { accept(to); sendText(to, '👤 Контакт: ' + nameOf(k) + '\nКод: ' + k); } }))]);
}
// своё избранное можно пересылать из сумки вложений
function pickStarred() {
  const to = current, items = allMessages().filter(({ m }) => m.star && !m.fname).sort((a, b) => b.m.time - a.m.time).slice(0, 12);
  if (!items.length) return toast('В избранном нет текстовых сообщений');
  openMenu(0, 0, [mk('div', 'menu-title', 'Из избранного'), ...items.map(({ m }) => ({ text: m.text.slice(0, 40), run: () => { accept(to); sendText(to, m.text, { fwd: true }); } }))]);
}
media.onchange = () => { if (current) { accept(current); for (const f of media.files) offerFile(current, f); } media.value = ''; };
$('btnFile').onclick = () => {
  const grid = mk('div', 'attach');
  for (const [icon, text, run] of [['gallery', 'Фото и видео', () => media.click()], ['camera', 'Камера', openCamera], ['file', 'Файл', () => $('file').click()], ['music', 'Музыка', () => audioPick.click()], ['contacts', 'Контакт', pickContactCard], ['star', 'Избранное', pickStarred]]) {
    const b = mk('button', '', `<i>${svgOf(icon)}</i><small>${text}</small>`); b.type = 'button'; b.onclick = () => { closeMenu(); run(); }; grid.append(b);
  }
  openMenu(0, 0, [grid]);
};
async function openCamera() {
  const to = current; if (!to) return;
  let stream = null, side = 'environment', gone = false;
  const video = mk('video'); video.autoplay = true; video.muted = true; video.playsInline = true;
  const stop = () => stream?.getTracks().forEach((t) => t.stop());
  const start = async () => {
    stop();
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: side, width: { ideal: 1920 }, height: { ideal: 1080 } } }); }
    catch { toast('Камера недоступна'); return false; }
    if (gone) stop(); else video.srcObject = stream;
    video.classList.toggle('mirror', side === 'user');
    return true;
  };
  document.body.classList.add('shooting');
  const s = openScreen('Камера', 'shoot', null, () => { gone = true; stop(); document.body.classList.remove('shooting'); paintBars(); });
  const shutter = mk('button', 'shutter'); shutter.type = 'button'; shutter.setAttribute('aria-label', 'Сделать снимок');
  shutter.onclick = () => {
    if (!video.videoWidth || !contacts[to]) return;
    const c = mk('canvas'); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext('2d').drawImage(video, 0, 0);
    c.toBlob((blob) => {
      closeScreen(); accept(to);
      offerFile(to, new File([blob], `photo-${new Date().toLocaleString('sv').replace(/[: ]/g, '-')}.jpg`, { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.9);
  };
  const controls = mk('div', 'shoot-bar');
  controls.append(mk('span'), shutter, iconButton('flip', 'Другая камера', () => { side = side === 'user' ? 'environment' : 'user'; start(); }));
  s.body.append(video, controls); paintBars();
  if (!(await start()) && screens.includes(s)) closeScreen();
}

// ---------- запись голосового ----------
const rec = mk('div', 'recbar', '<i class="dot"></i><b>0:00</b><div class="live">' + '<i></i>'.repeat(18) + '</div>');
const cancel = mk('button', '', 'Отмена'); cancel.type = 'button';
cancel.onclick = () => {
  const mr = voice; if (!mr) return;
  mr.onstop = () => { voice = null; mr.stream.getTracks().forEach((t) => t.stop()); $('btnVoice').textContent = '🎤'; };
  mr.stop();
};
rec.append(cancel); $('sendForm').prepend(rec);
let recTimer = null;
new MutationObserver(() => {
  const on = $('sendForm').classList.contains('rec');
  if (on && !recTimer) { const from = Date.now(); rec.querySelector('b').textContent = '0:00'; recTimer = setInterval(() => (rec.querySelector('b').textContent = seconds((Date.now() - from) / 1000)), 500); }
  if (!on && recTimer) { clearInterval(recTimer); recTimer = null; }
}).observe($('sendForm'), { attributes: true, attributeFilter: ['class'] });
// уходим из чата — запись не должна незаметно продолжаться
const closeChatBefore = closeChat;
closeChat = function () { cancel.onclick(); closeChatBefore(); };

// ---------- значки на кнопках звонка ----------
for (const [id, icon] of [['cMic', 'mic'], ['cCam', 'video'], ['cEnd', 'phone']]) {
  const svg = $(id).querySelector('svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.innerHTML = `<path d="${ICONS[icon]}"/>` + (id === 'cEnd' ? '' : '<path class="slash" d="M4 4l16 16"/>');
}
showPage('chats');
