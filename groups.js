'use strict';
// ---------- группы ----------
// Группа — запись в списке чатов с участниками из ваших контактов. Сообщение уходит каждому участнику напрямую
// по обычному соединению (сервер его не видит). Тому, кто не в сети, оно ждёт в очереди и уходит при его появлении.
// Состав и название меняет владелец группы (тот, кто её создал).
const GMAX = 20, GPEND = 200;
const isGroup = (id) => !!contacts[id]?.group;
const isMe = (x) => x === myId || (cfg.devs || []).some((d) => d.id === x);
const others = (list) => [...new Set((list || []).map(String).filter((x) => x && !isMe(x)))].slice(0, GMAX);
function gQueue(g, to, msg) {
  // сообщение хранится в очереди, пока участник не подтвердит получение (gack): живое на вид соединение могло уже оборваться
  const q = ((g.pend ||= {})[to] ||= []);
  const item = { ...msg, q: newId() };
  q.push(item); if (q.length > GPEND) q.shift();
  if (!send(to, item)) connect(to);
}
function groupSend(id, msg) { const g = contacts[id]; g.members.forEach((m) => gQueue(g, m, msg)); save(); }
function flushGroups(dev) {
  const id = dev && canon(dev);
  for (const g of Object.values(contactsRaw)) {
    if (!g.group || !g.pend) continue;
    for (const m of Object.keys(g.pend)) {
      if ((id && canon(m) !== id) || !g.pend[m]?.length || !isOnline(m)) continue;
      for (const item of g.pend[m]) send(m, item);
    }
  }
}
setInterval(() => { if (typeof contactsRaw !== 'undefined' && contactsRaw) flushGroups(); }, 20000);
function groupText(id, text, extra = {}) {
  const g = contacts[id];
  const m = addLog(id, { out: true, mid: newId(), text, status: 'sent', ...extra });
  groupSend(id, { ...wireMsg(m), t: 'gmsg', gid: g.gid, name: cfg.name || '' });
  refresh(id);
}
function groupInvite(g) { return { t: 'ginv', gid: g.gid, name: g.name, owner: g.owner, members: [...g.members, myId] }; }
function createGroup(name, members) {
  const gid = newId().replace(/[^a-z0-9]/gi, '').slice(0, 16) || String(Date.now());
  const key = 'g-' + gid;
  contacts[key] = { group: true, gid, name: name.slice(0, 40), members: others(members), owner: myId, log: [], ops: [] };
  contactsRaw[key] ||= contacts[key];
  save();
  contacts[key].members.forEach((m) => gQueue(contacts[key], m, groupInvite(contacts[key])));
  renderContacts(); select(key);
}
function updateGroup(id, name, members) {
  const g = contacts[id]; if (!g || !isMe(g.owner)) return;
  const removed = g.members.filter((x) => !members.includes(x));
  g.name = name.slice(0, 40) || g.name; g.members = others(members);
  const upd = { t: 'gupd', gid: g.gid, name: g.name, members: [...g.members, myId] };
  g.members.forEach((m) => gQueue(g, m, upd));
  removed.forEach((m) => send(m, { t: 'gupd', gid: g.gid, name: g.name, members: g.members }));
  save(); refresh(id); renderHeader();
}
async function leaveGroup(id) {
  const g = contacts[id]; if (!g) return;
  if (!(await ask('Выйти из группы «' + g.name + '» и удалить переписку?'))) return;
  removeContact(id);
}
// входящее
function groupKey(d) { return 'g-' + String(d.gid || '').replace(/[^a-z0-9]/gi, '').slice(0, 16); }
const fromMember = (g, from) => g.members.some((x) => canon(x) === from) || canon(g.owner) === from;
function onGroupData(from, d) {
  const key = groupKey(d), g = contacts[key];
  if (d.t === 'ginv') {
    if (g) { if (d.q) send(from, { t: 'gack', gid: d.gid, q: String(d.q).slice(0, 40) }); return; }
    if (!contacts[from] || contacts[from].pending || !d.gid) return;
    const list = others(d.members);
    contacts[key] = { group: true, gid: String(d.gid).slice(0, 16), name: String(d.name || 'Группа').slice(0, 40), members: list, owner: String(d.owner || from), log: [], ops: [] };
    contactsRaw[key] ||= contacts[key];
    if (d.q) send(from, { t: 'gack', gid: d.gid, q: String(d.q).slice(0, 40) });
    save(); renderContacts(); toast('Вас добавили в группу «' + contacts[key].name + '»');
    notify('Группа «' + contacts[key].name + '»', 'Вас добавили в группу', key);
    list.forEach((m) => connect(m));
    return;
  }
  if (!g?.group || !fromMember(g, from)) return;
  if (d.t === 'gack') {
    for (const m of Object.keys(g.pend || {})) if (canon(m) === from) g.pend[m] = g.pend[m].filter((x) => x.q !== d.q);
    return save();
  }
  if (d.q) send(from, { t: 'gack', gid: g.gid, q: String(d.q).slice(0, 40) });
  if (d.t === 'gmsg') {
    const mid = String(d.mid || newId()).slice(0, 40);
    if (g.log.some((m) => !m.out && m.mid === mid && m.from === from)) return;
    addLog(key, { mid, from, who: String(d.name || '').slice(0, 40), text: String(d.text).slice(0, 4000), fwd: !!d.fwd, ...(d.reply?.text ? { reply: { mid: String(d.reply.mid || '').slice(0, 40), text: String(d.reply.text).slice(0, 200) } } : {}) });
  } else if (d.t === 'gupd' && canon(g.owner) === from) {
    const list = (d.members || []).map(String);
    if (!list.some(isMe)) { toast('Вас убрали из группы «' + g.name + '»'); delete contactsRaw[key]; save(); if (current === key) { current = null; $('chat').hidden = true; $('empty').hidden = false; } return renderContacts(); }
    g.name = String(d.name || g.name).slice(0, 40); g.members = others(list); save(); refresh(key); renderHeader();
  } else if (d.t === 'gleave') {
    const who = nameOf(from);
    g.members = g.members.filter((x) => canon(x) !== from); delete (g.pend || {})[from];
    addLog(key, { text: '🚪 ' + who + ' вышел из группы', sys: true });
  }
}
// ---------- окно создания и состава ----------
function groupDialog(id) {
  const g = id ? contacts[id] : null, mine = !g || isMe(g.owner);
  const dlg = document.createElement('dialog'); dlg.id = 'groupDlg';
  const pick = new Set(g ? g.members.map(canon) : []);
  const cs = Object.keys(contactsRaw).filter((k) => !contactsRaw[k].pending && !contactsRaw[k].group);
  dlg.innerHTML = `<h2></h2><label>Название<input id="gdName" maxlength="40"></label><p class="hint"></p><div id="gdList" style="max-height:40vh;overflow:auto"></div><div class="actions"><button type="button" id="gdNo" class="ghost">Закрыть</button><button type="button" id="gdOk" class="accent"></button></div>`;
  dlg.querySelector('h2').textContent = g ? 'Группа' : 'Новая группа';
  dlg.querySelector('#gdName').value = g?.name || ''; dlg.querySelector('#gdName').disabled = !mine;
  dlg.querySelector('.hint').textContent = mine ? 'Отметьте участников (до ' + GMAX + '). Сообщения идут каждому напрямую.' : 'Состав меняет владелец группы.';
  dlg.querySelector('#gdOk').textContent = g ? 'Сохранить' : 'Создать'; dlg.querySelector('#gdOk').hidden = !mine;
  const box = dlg.querySelector('#gdList');
  const names = new Set(cs);
  for (const m of g?.members || []) if (!names.has(canon(m))) names.add(canon(m));
  [...names].forEach((k) => {
    const l = document.createElement('label'); l.className = 'check';
    const c = document.createElement('input'); c.type = 'checkbox'; c.checked = pick.has(k); c.disabled = !mine;
    c.onchange = () => (c.checked ? pick.add(k) : pick.delete(k));
    l.append(c, document.createTextNode(' ' + (contacts[k] ? nameOf(k) : k)));
    box.append(l);
  });
  dlg.querySelector('#gdNo').onclick = () => { dlg.close(); dlg.remove(); };
  dlg.querySelector('#gdOk').onclick = () => {
    const name = dlg.querySelector('#gdName').value.trim() || 'Группа', list = [...pick];
    dlg.close(); dlg.remove();
    if (g) updateGroup(id, name, list); else if (list.length) createGroup(name, list); else toast('Выберите хотя бы одного участника');
  };
  dlg.oncancel = () => dlg.remove();
  document.body.append(dlg); dlg.showModal();
}
const baseContactMenu = contactMenu;
contactMenu = function (id, x, y) {
  if (!isGroup(id)) return baseContactMenu(id, x, y);
  openMenu(x, y, [
    { text: '👥 Участники и название…', run: () => groupDialog(id) },
    { text: contacts[id].muted ? '🔔 Включить уведомления' : '🔕 Без уведомлений', run: () => { contacts[id].muted = !contacts[id].muted; save(); renderContacts(); } },
    { text: '🚪 Выйти из группы', bad: true, run: () => leaveGroup(id) }
  ]);
};
const baseRenderHeader = renderHeader;
renderHeader = function () {
  baseRenderHeader();
  const grp = !!current && isGroup(current);
  for (const b of ['btnAudio', 'btnVideo']) if ($(b)) $(b).hidden = grp;
  if (!grp) return;
  const g = contacts[current], on = g.members.filter((m) => isOnline(m)).length;
  $('peerState').textContent = `группа • участников: ${g.members.length + 1}, в сети: ${on}`;
  $('request').hidden = true;
};

// кнопка «Новая группа» над списком контактов (на телефоне — в меню, см. android/web)
if ($('addForm') && !$('btnNewGroup')) {
  const b = document.createElement('button'); b.type = 'button'; b.id = 'btnNewGroup'; b.textContent = '👥 Новая группа';
  if (document.body.classList.contains('mobile')) { b.className = 'mycode'; b.onclick = () => { document.body.classList.remove('adding'); groupDialog(); }; $('addForm').append(b); }
  else { b.className = 'ghost'; b.onclick = () => groupDialog(); $('addForm').after(b); }
}
