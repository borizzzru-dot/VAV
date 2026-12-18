'use strict';
// ---------- всплывающее меню ----------
let menu = null;
function closeMenu() { menu?.remove(); menu = null; }
function openMenu(x, y, items) {
  closeMenu();
  menu = document.createElement('div'); menu.className = 'menu';
  for (const it of items) {
    if (it instanceof Node) { menu.append(it); continue; }
    const b = button(it.text, () => { closeMenu(); it.run(); });
    if (it.bad) b.className = 'bad';
    menu.append(b);
  }
  const doc = hostDoc(), w = doc.defaultView;
  (doc.fullscreenElement || doc.body).append(menu);
  menu.style.left = Math.max(8, Math.min(x, w.innerWidth - menu.offsetWidth - 8)) + 'px';
  menu.style.top = Math.max(8, Math.min(y, w.innerHeight - menu.offsetHeight - 8)) + 'px';
}
const menuOutside = (e) => { if (menu && !menu.contains(e.target)) closeMenu(); };
const menuEscape = (e) => e.key === 'Escape' && closeMenu();

// ---------- меню контакта ----------
// у человека несколько устройств: можно выбрать, на какое писать
const deviceItems = (id) => {
  const list = devsOf(id); if (list.length < 2) return [];
  const x = contacts[id], name = (dev) => { const d = (x.devs || []).find((e) => e.id === dev); return (d?.kind === 'phone' ? '📱 ' : '💻 ') + (d?.label || 'Устройство') + (devConn(dev) ? '' : ' (не в сети)'); };
  return [{ text: (x.pref ? '' : '✔ ') + 'Автоматически (где писал последним)', run: () => { delete x.pref; save(); renderHeader(); } },
    ...list.map((dev) => ({ text: (x.pref === dev ? '✔ ' : '') + 'Писать на ' + name(dev), run: () => { x.pref = dev; save(); renderHeader(); } }))];
};

function contactMenu(id, x, y) {
  openMenu(x, y, [
    ...deviceItems(id),
    { text: '👁 Профиль', run: () => openPeerProfile(id) },
    ...(!document.body.classList.contains('mobile') && id === current ? [{ text: chatWin ? '🗗 Вернуть чат в окно' : '🗗 Чат в отдельном окне', run: () => $('btnPop').click() }] : []),
    { text: contacts[id]?.muted ? '🔔 Включить уведомления' : '🔕 Без уведомлений', run: () => { contacts[id].muted = !contacts[id].muted; save(); renderContacts(); toast(contacts[id].muted ? 'Уведомления выключены' : 'Уведомления включены'); } },
    { text: '⏱ Исчезающие сообщения: ' + (contacts[id]?.ttl ? ttlName(contacts[id].ttl) : 'выкл') + '…', run: () => ttlMenu(id, x, y) },
    ...(typeof folderMenu === 'function' && !document.body.classList.contains('mobile') ? [{ text: '📁 Папка: ' + (contacts[id]?.folder || 'нет') + '…', run: () => folderMenu(id, x, y) }] : []),
    ...((cfg.sched || []).some((s) => s.id === id) ? [{ text: '⏰ Запланированные…', run: () => schedMenu(id, x, y) }] : []),
    { text: '🔄 Переподключить', run: () => reconnect(id) },
    { text: '✏️ Переименовать', run: () => renameContact(id) },
    { text: '📋 Копировать код', run: () => copyText(id).then(() => toast('Код скопирован')) },
    { text: '🗑 Удалить контакт', bad: true, run: () => askRemove(id) }
  ]);
}

// ---------- ответ и правка ----------
function setCompose(c) {
  const wasEdit = composing?.mode === 'edit';
  composing = c;
  $('compose').hidden = !c;
  if (c) {
    $('compose').querySelector('span').textContent = (c.mode === 'edit' ? 'Редактирование: ' : 'Ответ: ') + c.m.text;
    if (c.mode === 'edit') $('text').value = c.m.text;
    $('text').focus();
  } else if (wasEdit) $('text').value = '';
}
$('compose').querySelector('button').onclick = () => setCompose(null);

// ---------- пересылка ----------
async function forward(to, id, m) {
  if (!contacts[to]) return;
  if (m.fname) {
    let file = sentFiles[m.mid];
    if (!file && m.path) { const bytes = await native.fileRead(m.path); if (bytes) file = new File([bytes], m.fname); }
    if (!file) return toast('Файла уже нет на этом компьютере');
    offerFile(to, file, undefined, { fwd: true, ...(m.path ? { path: m.path, url: m.url } : {}) });
  } else sendText(to, m.text, { fwd: true });
  accept(to); toast('Переслано: ' + nameOf(to));
}
function forwardMenu(id, m, x, y) {
  openMenu(x, y, Object.keys(contacts).filter((k) => !contacts[k].pending).map((k) => ({ text: '➡ ' + nameOf(k), run: () => forward(k, id, m) })));
}
async function copyImage(m) {
  const file = sentFiles[m.mid];
  const bytes = file ? await file.arrayBuffer() : m.path && (await native.fileRead(m.path));
  toast(bytes && (await native.copyImage(bytes)) ? 'Картинка скопирована' : 'Не удалось скопировать картинку');
}

// ---------- меню сообщения ----------
function messageMenu(id, m, x, y) {
  const items = m.mid ? [reactPicker(id, m)] : [], selected = String(hostWin().getSelection());
  if (m.mid) items.push({ text: '↩ Ответить', run: () => setCompose({ mode: 'reply', m }) });
  items.push({ text: '📋 Копировать' + (selected ? ' выделенное' : ''), run: () => copyText(selected || m.text).then(() => toast('Скопировано')) });
  if (m.fname && m.kind !== 'audio') items.push({ text: '👁 Открыть', run: () => openViewer(id, m) });
  if (m.kind === 'image') items.push({ text: '🖼 Копировать картинку', run: () => copyImage(m) });
  if (m.mid) items.push({ text: '➡ Переслать…', run: () => forwardMenu(id, m, x, y) });
  if (m.mid) items.push({ text: contacts[id]?.pinMid === m.mid ? '📌 Открепить' : '📌 Закрепить', run: () => pinMessage(id, m) });
  if (m.mid && !m.out) items.push({ text: '⚠️ Пожаловаться', bad: true, run: () => reportMessage(id, m) });
  if (m.out && m.status && !m.fname) items.push({ text: '✏️ Изменить', run: () => setCompose({ mode: 'edit', m }) });
  if (m.out && m.mid) items.push({ text: '🗑 Удалить у всех', bad: true, run: async () => { if (await ask('Удалить сообщение у вас и у собеседника?')) deleteMessage(id, m, true); } });
  items.push({ text: '🗑 Удалить у меня', bad: true, run: () => deleteMessage(id, m, false) });
  openMenu(x, y, items);
}

// ---------- вставка и перетаскивание файлов ----------
function namedCopy(f) {
  if (f.name && f.name !== 'image.png') return f;
  const stamp = new Date().toLocaleString('sv').replace(/[: ]/g, '-');
  return new File([f], `screenshot-${stamp}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type });
}
const chatOpen = () => current && !$('chat').hidden && $('chat').offsetParent !== null && !document.querySelector('dialog[open]');
async function onPaste(e) {
  const files = [...(e.clipboardData?.files || [])];
  if (!files.length || !chatOpen()) return; // обычный текст вставляется как всегда
  e.preventDefault();
  const to = current;
  if (await ask(files.length > 1 ? `Отправить файлы из буфера (${files.length})?` : 'Отправить изображение из буфера обмена?')) {
    accept(to); files.forEach((f) => offerFile(to, namedCopy(f)));
  }
}
function onDrop(e) {
  e.preventDefault();
  if (!chatOpen()) return;
  accept(current); for (const f of e.dataTransfer.files) offerFile(current, f);
}
// одни и те же обработчики нужны главному окну и окну чата
function bindChatDocument(doc, win) {
  doc.addEventListener('paste', onPaste);
  win.addEventListener('dragover', (e) => e.preventDefault());
  win.addEventListener('drop', onDrop);
  win.addEventListener('pointerdown', menuOutside, true);
  win.addEventListener('keydown', menuEscape);
  if (win !== window) {
    win.addEventListener('keydown', viewerKeys);
    win.addEventListener('focus', () => { clearFresh(); markRead(current); });
  }
}
bindChatDocument(document, window);
