'use strict';
// ---------- переписка: даты, группы, статусы, реакции, прокрутка, отдельное окно ----------

// документ, в котором сейчас работает пользователь: главное окно или окно чата
const hostDoc = () => (chatWin && !chatWin.closed && chatWin.document.hasFocus() ? chatWin.document : document);
const hostWin = () => hostDoc().defaultView;
const copyText = (t) => hostWin().navigator.clipboard.writeText(t);
// диалоги и всплывающие элементы переезжают туда, откуда их вызвали
function bringHere(node) { const doc = hostDoc(); if (node.ownerDocument !== doc && !node.open) doc.body.append(node); }

// ---------- даты и группы ----------
const dayKey = (t) => new Date(t).toDateString();
function dayLabel(t) {
  const d = new Date(t), now = new Date(), yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'Сегодня';
  if (d.toDateString() === yesterday.toDateString()) return 'Вчера';
  return d.toLocaleDateString('ru', { day: 'numeric', month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}
const sameGroup = (a, b) => !!a && !!b && !!a.out === !!b.out && dayKey(a.time) === dayKey(b.time) && b.time - a.time < 5 * 60e3;

// ---------- статусы ----------
const STATUS = {
  sending: ['отправляется', '<circle cx="8" cy="6" r="4" stroke-dasharray="3 2.2"/>'],
  delivered: ['доставлено', '<circle cx="6" cy="6" r="3.6"/><circle cx="15" cy="6" r="3.6"/>'],
  read: ['прочитано', '<circle cx="6" cy="6" r="4.2" class="fill"/><circle cx="15" cy="6" r="4.2" class="fill"/>']
};
function statusOf(id, m) {
  if (!m.out) return '';
  const offline = !isOnline(id);
  if (m.status === 'wait' || (m.status === 'sent' && offline && Date.now() - m.time > 20000)) return 'failed';
  if (m.fname) return m.xfer && offline && outgoing[id + m.mid] ? 'failed' : '';
  return m.status === 'sent' ? 'sending' : m.status || '';
}
function statusIcon(state) {
  const s = document.createElement('span'); s.className = 'st ' + state; s.title = STATUS[state][0];
  s.innerHTML = `<svg viewBox="0 0 21 12">${STATUS[state][1]}</svg>`; // только постоянные строки из STATUS
  return s;
}
function failedRow(id, m) {
  const row = document.createElement('div'); row.className = 'failed';
  const text = document.createElement('span'); text.textContent = '! не отправлено';
  text.title = 'Уйдёт само, когда собеседник появится в сети';
  row.append(text, button('Повторить', () => retry(id, m)));
  return row;
}
function retry(id, m) {
  if (!isOnline(id)) return reconnect(id);
  const o = outgoing[id + m.mid];
  if (m.fname) { if (o) send(id, wireFile(o)); }
  else if (send(id, wireMsg(m))) m.status = 'sent';
  refresh(id);
}
// «отправляется» без ответа превращается в «не отправлено»
setInterval(() => { if (current && contacts[current]?.log.some((m) => m.status === 'sent') && !isOnline(current)) renderMessages(); }, 10000);

// ---------- реакции ----------
const EMOJI = ['👍', '❤️', '👎', '🔥', '🥰', '👏', '😁', '😂', '😮', '😢', '✅'], FIRST_REACTS = 7;
const goodReacts = (list) => (Array.isArray(list) ? EMOJI.filter((e) => list.includes(e)) : []);
function toggleReact(id, m, emoji) {
  const c = contacts[id]; if (!c?.log.includes(m)) return;
  const mine = goodReacts(m.reacts);
  m.reacts = mine.includes(emoji) ? mine.filter((e) => e !== emoji) : [...mine, emoji];
  c.ops = (c.ops || []).filter((o) => !(o.t === 'react' && o.mid === m.mid)); // важен только последний набор
  queueOp(id, { t: 'react', mid: m.mid, list: m.reacts });
  refresh(id);
}
function reactPicker(id, m) {
  const row = document.createElement('div'); row.className = 'react-row';
  const more = EMOJI.slice(FIRST_REACTS).map((e) => {
    const b = button(e, () => { closeMenu(); toggleReact(id, m, e); });
    if (m.reacts?.includes(e)) b.className = 'sel';
    b.hidden = true; return b;
  });
  for (const e of EMOJI.slice(0, FIRST_REACTS)) {
    const b = button(e, () => { closeMenu(); toggleReact(id, m, e); });
    if (m.reacts?.includes(e)) b.className = 'sel';
    row.append(b);
  }
  const exp = button('⌄', () => { const open = more[0].hidden; more.forEach((b) => { b.hidden = !open; }); exp.textContent = open ? '⌃' : '⌄'; row.classList.toggle('wrap', open); });
  exp.title = 'Ещё реакции'; exp.className = 'exp';
  row.append(exp, ...more);
  return row;
}
function reactChips(id, m) {
  const all = EMOJI.filter((e) => m.reacts?.includes(e) || m.theirs?.includes(e));
  if (!all.length) return null;
  const row = document.createElement('div'); row.className = 'reacts';
  for (const e of all) {
    const mine = !!m.reacts?.includes(e), theirs = !!m.theirs?.includes(e);
    const b = button(e + (mine && theirs ? ' 2' : ''), () => toggleReact(id, m, e));
    b.className = mine ? 'by-me' : 'by-peer';
    b.title = mine && theirs ? 'Вы и собеседник' : mine ? 'Ваша реакция' : 'Реакция собеседника';
    row.append(b);
  }
  return row;
}

// ---------- кнопка «вниз» ----------
let below = 0;
const atBottom = () => { const b = $('messages'); return b.scrollHeight - b.scrollTop - b.clientHeight < 80; };
function paintDown() {
  if (atBottom()) below = 0;
  $('toBottom').hidden = atBottom();
  $('toBottomCount').textContent = below || ''; $('toBottomCount').hidden = !below;
}
function scrollDown() { const b = $('messages'); b.scrollTop = b.scrollHeight; below = 0; paintDown(); }
$('messages').addEventListener('scroll', paintDown);
$('toBottom').onclick = scrollDown;

// ---------- новые сообщения, пока чат не на виду ----------
let fresh = 0;
function paintFresh() {
  const text = fresh ? `${fresh} ${fresh % 10 === 1 && fresh % 100 !== 11 ? 'новое сообщение' : fresh % 10 >= 2 && fresh % 10 <= 4 && (fresh % 100 < 12 || fresh % 100 > 14) ? 'новых сообщения' : 'новых сообщений'}` : '';
  $('awayCount').textContent = text;
  $('cChatCount').textContent = fresh; $('cChatCount').hidden = !fresh;
  $('cChat').title = text || 'Чат';
}
function clearFresh() { if (fresh) { fresh = 0; paintFresh(); } }
function countFresh(id) {
  if (!chatVisible(id) && (chatWin ? current === id : call?.id === id)) { fresh++; paintFresh(); }
}

// ---------- чат в отдельном окне ----------
// Переносятся сами элементы, а не копия: история, черновик и обработчики остаются прежними.
const chatEl = $('chat');
function moveChat(parent, before) {
  const box = chatEl.querySelector('#messages'), top = box.scrollTop, end = box.scrollHeight - top - box.clientHeight < 80;
  parent.insertBefore(parent.ownerDocument.adoptNode(chatEl), before);
  box.scrollTop = end ? box.scrollHeight : top;
}
function popChat() {
  if (chatWin && !chatWin.closed) return chatWin.focus();
  if (!current) return;
  const w = window.open('about:blank', 'chat-window', 'width=440,height=660');
  if (!w) return toast('Не удалось открыть окно чата');
  chatWin = w;
  const doc = w.document;
  doc.title = 'VAV — чат';
  const css = doc.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('style.css', location.href).href; doc.head.append(css);
  syncLook();
  if (document.body.classList.contains('calltalk')) { document.body.classList.remove('calltalk'); $('cChat').classList.remove('on'); }
  moveChat(doc.body, null);
  $('btnPop').textContent = 'Вернуть';
  $('chatAway').hidden = false; document.body.classList.add('chatpop');
  bindChatDocument(doc, w);
  w.addEventListener('pagehide', () => dockChat());
  w.focus(); $('text').focus();
  clearFresh(); markRead(current);
}
function dockChat() {
  const w = chatWin; if (!w) return;
  closeMenu();
  for (const node of [$('viewer'), $('ask'), $('toast')]) { if (node.ownerDocument !== document) { if (node.open) node.close(); document.body.append(document.adoptNode(node)); } }
  moveChat(document.querySelector('main'), $('call'));
  chatWin = null;
  $('btnPop').textContent = 'В отдельном окне';
  $('chatAway').hidden = true; document.body.classList.remove('chatpop');
  if (!w.closed) w.close();
  clearFresh();
}
function syncLook() {
  if (!chatWin || chatWin.closed) return;
  const root = chatWin.document.documentElement;
  root.dataset.theme = document.documentElement.dataset.theme;
  root.setAttribute('style', document.documentElement.getAttribute('style') || '');
  chatWin.document.body.className = 'chatwin';
}
new MutationObserver(syncLook).observe(document.documentElement, { attributes: true });
setInterval(() => { if (chatWin?.closed) dockChat(); }, 700);
window.addEventListener('beforeunload', dockChat);
$('btnPop').onclick = () => (chatWin ? dockChat() : popChat());
$('awayBack').onclick = dockChat;
$('awayShow').onclick = () => chatWin?.focus();

// ---------- закреплённое сообщение и жалоба ----------
function pinMessage(id, m) {
  const c = contacts[id]; if (!c || !m.mid) return;
  if (c.pinMid === m.mid) delete c.pinMid; else c.pinMid = m.mid;
  save(); renderPin(); toast(c.pinMid ? 'Сообщение закреплено' : 'Сообщение откреплено');
}
function renderPin() {
  const bar = $('pinBar'); if (!bar) return;
  const c = contacts[current], m = c?.pinMid && c.log.find((x) => x.mid === c.pinMid);
  if (!m) { bar.hidden = true; if (c?.pinMid) delete c.pinMid; return; }
  bar.hidden = false;
  bar.querySelector('.pin-text').textContent = m.fname ? '📎 ' + m.fname : m.text.slice(0, 120);
  bar.onclick = (e) => {
    if (e.target.closest('button')) return;
    const t = $('messages').querySelector(`[data-mid="${CSS.escape(m.mid)}"]`);
    if (t) { t.scrollIntoView({ block: 'center' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1500); }
  };
  bar.querySelector('button').onclick = () => pinMessage(current, m);
}
async function reportMessage(id, m) {
  if (!(await ask('Пожаловаться на сообщение? Оно будет скрыто у вас, жалоба сохранится только на этом устройстве — сервера у VAV нет.'))) return;
  m.reported = true; save();
  deleteMessage(id, m, false);
  toast('Жалоба сохранена. Можно заблокировать собеседника в его меню.');
}

// ---------- оформление текста: **жирный**, __курсив__, ~~зачёркнутый~~, ||скрытый||, `код`, ссылки ----------
// Разбор идёт в узлы DOM, а не в HTML: текст собеседника не может подставить свою разметку.
const RICH = /(`[^`\n]+`)|(\*\*[^\n]+?\*\*)|(__[^\n]+?__)|(~~[^\n]+?~~)|(\|\|[^\n]+?\|\|)|(https?:\/\/[^\s<>"'`]+)/g;
function richText(text, depth = 0) {
  const frag = document.createDocumentFragment(); text = String(text); let last = 0, m;
  const re = new RegExp(RICH.source, 'g'); // свой счётчик позиции: функция вызывает сама себя
  while ((m = re.exec(text))) {
    if (m.index > last) frag.append(text.slice(last, m.index));
    last = re.lastIndex;
    const s = m[0];
    if (m[1]) frag.append(Object.assign(document.createElement('code'), { textContent: s.slice(1, -1) }));
    else if (m[6]) {
      let url = s, tail = ''; const cut = url.match(/[.,;:!?)\]]+$/); if (cut) { tail = cut[0]; url = url.slice(0, -tail.length); }
      let ok = null; try { const u = new URL(url); if (u.protocol === 'http:' || u.protocol === 'https:') ok = u; } catch {}
      if (ok) {
        const a = document.createElement('a'); a.textContent = url; a.href = '#'; a.rel = 'noopener noreferrer';
        a.onclick = async (e) => { e.preventDefault(); e.stopPropagation(); if (await ask('Открыть ссылку в браузере?\n' + ok.href)) native.openLink(ok.href); };
        frag.append(a, tail);
      } else frag.append(s);
    } else {
      const tag = m[2] ? 'b' : m[3] ? 'i' : m[4] ? 's' : 'span', inner = s.slice(2, -2), el = document.createElement(tag);
      if (m[5]) { el.className = 'spoiler'; el.onclick = (e) => { if (el.classList.contains('spoiler')) { e.stopPropagation(); el.classList.remove('spoiler'); } }; }
      el.append(depth < 2 ? richText(inner, depth + 1) : inner); frag.append(el);
    }
  }
  if (last < text.length) frag.append(text.slice(last));
  return frag;
}
