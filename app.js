'use strict';
let chatWin = null; // отдельное окно чата: часть элементов может быть там
const $ = (id) => document.getElementById(id) || chatWin?.document.getElementById(id) || null;
const CHUNK = 15000, MAX_FILE = 2000 * 1024 * 1024;
const DEFAULTS = {
  name: '', avatar: '', theme: 'system', zoom: 100, bg: '', blur: true, notify: true,
  unknownCalls: false, autoAnswer: false, front: false, autoRec: false, recSelf: true, ptt: false, layout: 'side', ringtone: '',
  receipts: true, typing: true, spell: true, enter: 'send', autoFile: true, limit: 20, autoReplyOn: false, autoReply: 'Сейчас не могу ответить, напишу позже.',
  mic: '', out: '', ringOut: '', noise: true, echo: true, gain: true,
  autoUpdate: true, autoSpot: false, mirrorPeer: false, volAll: 100, volVoice: 200, volSys: 100, conn: '',
  cam: '', res: '720', fps: '30', screenFps: '30', codec: '', mirror: true,
  xenc: false, relay: false, server: '', turn: '', turnUser: '', turnPass: '', metered: '', builtin: true
};
let cfg, myId, contacts, blocked, hasPassword = false;
// У одного человека может быть несколько устройств: «контакт» один, а у него список устройств.
// Любой код устройства ведёт к тому же контакту (contacts[код устройства] даёт запись контакта).
const alias = {};
const canon = (id) => alias[id] || id;
function reindex() {
  for (const k of Object.keys(alias)) delete alias[k];
  const raw = contactsRaw;
  for (const [k, c] of Object.entries(raw)) for (const d of c.devs || []) if (d.id !== k && !raw[d.id]) alias[d.id] = k;
}
let contactsRaw = {};
const wrapContacts = (raw) => { contactsRaw = raw; reindex(); return new Proxy(raw, { get: (t, k) => (k in t ? t[k] : typeof k === 'string' && alias[k] ? t[alias[k]] : undefined), has: (t, k) => k in t || (typeof k === 'string' && k in alias) }); };
const conns = {}, unread = {}, incoming = {}, outgoing = {}, typingAt = {}, replied = {}, sentFiles = {}, sendChain = {};
let composing = null;
let peer, current = null;

// ---------- журнал ----------
const logs = [];
function log(text) { logs.push(new Date().toLocaleTimeString('ru') + '  ' + text); if (logs.length > 300) logs.shift(); }
// необработанные ошибки попадают в тот же журнал: по нему можно разобраться, что пошло не так
const errorCount = { n: 0 };
window.addEventListener('error', (e) => { errorCount.n++; log('ОШИБКА: ' + String(e.message).slice(0, 200) + (e.filename ? ' (' + String(e.filename).split('/').pop() + ':' + e.lineno + ')' : '')); });
window.addEventListener('unhandledrejection', (e) => { errorCount.n++; log('ОШИБКА (promise): ' + String(e.reason?.message || e.reason).slice(0, 200)); });

// ---------- хранилище ----------
function newId(n = 12) {
  const a = 'abcdefghjkmnpqrstuvwxyz23456789';
  const r = [...crypto.getRandomValues(new Uint8Array(n))].map((b) => a[b % a.length]).join('');
  return r.match(/.{1,4}/g).join('-');
}
const serialize = () => JSON.stringify({ v: 2, id: myId, cfg, contacts, blocked });
let saveTimer = null;
function flush() {
  if (!saveTimer) return;
  clearTimeout(saveTimer); saveTimer = null;
  if (!native.save(serialize())) toast('Не удалось сохранить данные на диск');
}
function save() { reindex(); saveTimer ||= setTimeout(flush, 250); }
window.addEventListener('beforeunload', flush);
function apply(data) {
  cfg = { ...DEFAULTS, ...data.cfg }; myId = data.id || newId(); contacts = wrapContacts(data.contacts || {}); blocked = data.blocked || [];
  // временные ссылки и проценты прошлого запуска больше не действуют
  for (const c of Object.values(contacts)) for (const m of c.log || []) { if (m.url?.startsWith('blob:')) delete m.url; delete m.pct; }
  for (const c of Object.values(contacts)) {
    c.log ||= [];
    for (const m of c.log) {
      delete m.file;
      if (m.url?.startsWith('blob:')) { delete m.url; delete m.kind; }
      if (m.offer) { m.text += ' — не принят'; delete m.offer; delete m.xfer; }
      if (m.xfer) { m.text = m.text.replace(/ — [^—]*$/, '') + ' — прервано, отправьте ещё раз'; delete m.xfer; }
    }
  }
}
// перенос данных из первой версии
function legacy() {
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const id = get('id'); if (!id) return {};
  const old = get('cfg') || {};
  if (old.quality) old.res = { low: '360', mid: '720', high: '1080' }[old.quality];
  return { id, cfg: old, contacts: get('contacts') || {}, blocked: get('blocked') || [] };
}

// ---------- мелочи интерфейса ----------
function toast(t) {
  $('toast').textContent = t; $('toast').classList.add('show');
  const doc = hostDoc();
  (doc.querySelector('dialog[open]') || doc.body).append($('toast'));
  clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').classList.remove('show'), 3500);
}
function ask(title, value, type = 'text') {
  return new Promise((res) => {
    bringHere($('ask'));
    $('askTitle').textContent = title;
    $('askInput').hidden = value === undefined; $('askInput').type = type; $('askInput').value = value ?? '';
    const done = (v) => { $('ask').close(); res(v); };
    $('askYes').onclick = () => done(value === undefined ? true : type === 'password' ? $('askInput').value : $('askInput').value.trim());
    $('askNo').onclick = () => done(null);
    $('ask').oncancel = () => res(null);
    $('ask').showModal();
  });
}
const nameOf = (id) => contacts[id]?.alias || contacts[id]?.name || id;
const devConn = (dev) => [...(conns[dev] || [])].reverse().find((c) => c.open);
const devsOf = (id) => { const p = canon(id); return [p, ...(contactsRaw[p]?.devs || []).map((d) => d.id).filter((x) => x !== p)]; };
const lastDev = {}; // с какого устройства человека пришло последнее сообщение
// выбор устройства собеседника: то, что в звонке → выбранное вручную → писавшее последним → любое на связи
function openConn(id) {
  const p = canon(id), x = contactsRaw[p];
  const list = devsOf(p);
  if (list.length === 1) return devConn(list[0]);
  const want = [call && canon(call.id) === p && call.dev, x?.pref, lastDev[p]];
  for (const dev of want) if (dev && list.includes(dev) && devConn(dev)) return devConn(dev);
  return list.map(devConn).filter(Boolean).sort((a, b) => b.seen - a.seen)[0];
}
const isOnline = (id) => (contacts[id]?.group ? contacts[id].members.some((m) => isOnline(m)) : !!openConn(id));
function send(id, msg) { const c = openConn(id); if (c) c.send(msg); return !!c; }
const goodAvatar = (s) => typeof s === 'string' && s.length < 60000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s);
function paintAva(el, id, name, avatar) {
  el.style.backgroundColor = `hsl(${[...id].reduce((n, ch) => n * 31 + ch.charCodeAt(0), 7) % 360} 50% 45%)`;
  el.style.backgroundImage = goodAvatar(avatar) ? `url(${avatar})` : '';
  el.textContent = goodAvatar(avatar) ? '' : (name || '?')[0].toUpperCase();
}
function notify(title, body, id) {
  if (id && contacts[id]?.muted) return; // тихий чат: без всплывающих уведомлений
  if (document.hasFocus() || chatWin?.document.hasFocus() || !cfg.notify) return;
  native.attention();
  try { new Notification(title, { body }); } catch {}
}

// ---------- сеть ----------
function parseConn(s) {
  try {
    if (!s.startsWith('VAV1:')) return null;
    const c = JSON.parse(atob(s.slice(5).trim()));
    const ok = /^[a-z0-9.-]+$/i.test(c.h) && Number.isInteger(c.p) && Number.isInteger(c.t) && c.k && c.f && c.u && c.w;
    return ok ? c : null;
  } catch { return null; }
}
// ---------- встроенный сервер VAV: адрес известен приложению, пароль ретранслятора выдаётся на 6 часов ----------
const BUILTIN = { h: '152.228.96.40', p: 443, t: 3478, k: '908e6b32e777fe4115a95fe0', f: 'sha256/7par529W3sijNIEcCjWeYqzNSHaQpFBpuFrt7QPtP18=' };
const builtinOn = () => cfg.builtin !== false && !cfg.conn && !cfg.server;
function builtinConn() {
  if (!builtinOn()) return null;
  const b = cfg.bi, fresh = b && b.u && Date.now() < b.exp - 60e3;
  return fresh ? { ...BUILTIN, u: b.u, w: b.w } : { ...BUILTIN };
}
const serverConn = () => parseConn(cfg.conn) || builtinConn();
let turnBase = () => { const o = serverConn(); return `https://${o.h}:${o.p}`; };
async function loadBuiltin(force) {
  if (!builtinOn()) return false;
  const b = cfg.bi;
  if (!force && b?.u && Date.now() < b.exp - 3600e3) return true;
  try {
    await native.pin(BUILTIN.h, BUILTIN.f);
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(`${turnBase()}/vav/turn?key=${BUILTIN.k}`, { signal: ctl.signal, cache: 'no-store' }).finally(() => clearTimeout(timer));
    if (!r.ok) throw new Error('ответ ' + r.status);
    const d = await r.json();
    if (!d.u || !d.w || !(d.ttl > 0)) throw new Error('неожиданный ответ');
    cfg.bi = { u: String(d.u), w: String(d.w), exp: Date.now() + d.ttl * 1000 }; save();
    log('Встроенный сервер: временный пароль ретранслятора получен');
    return true;
  } catch (e) { log('Встроенный сервер: ' + (e.message || e) + ' (обновите скрипт на сервере, если пароль не выдаётся)'); return !!(b?.u && Date.now() < b.exp); }
}
setInterval(() => { if (typeof cfg !== 'undefined' && cfg) loadBuiltin(); }, 1800e3);
// ---------- ретранслятор Metered: имя приложения и ключ → список ICE-серверов ----------
// Ключ приложения (apiKey) рассчитан на клиентскую часть; секретный ключ аккаунта Metered в программу вводить не нужно.
function meteredUrl(s) {
  s = (s || '').trim();
  let m = s.match(/^https:\/\/([a-z0-9-]+)\.metered\.live\/api\/v1\/turn\/credentials\?(?:[^#]*&)?apiKey=([A-Za-z0-9_-]+)/i);
  if (!m) m = s.match(/^([a-z0-9-]+)\s*[:\s]\s*([A-Za-z0-9_-]{12,})$/i);
  return m ? `https://${m[1].toLowerCase()}.metered.live/api/v1/turn/credentials?apiKey=${m[2]}` : null;
}
const meteredOk = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => x && /^(stun|turns?):/.test([].concat(x.urls || '')[0] || ''));
async function loadMetered(force) {
  const url = meteredUrl(cfg.metered);
  if (!url) return false;
  const have = () => cfg.meteredUrl === url && meteredOk(cfg.meteredIce);
  if (!force && have() && Date.now() - (cfg.meteredAt || 0) < 6 * 3600e3) return true;
  try {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' }).finally(() => clearTimeout(timer));
    if (!r.ok) throw new Error(r.status === 401 ? 'ключ не принят' : 'ответ ' + r.status);
    const list = await r.json();
    if (!meteredOk(list)) throw new Error('неожиданный ответ');
    Object.assign(cfg, { meteredIce: list, meteredUrl: url, meteredAt: Date.now() }); save();
    log('Metered: данные ретранслятора получены');
    return true;
  } catch (e) { log('Metered: ' + e.message); return have(); }
}
setInterval(() => { if (typeof cfg !== 'undefined' && cfg?.metered) loadMetered(); }, 3600e3);
// ---------- push-канал: сервер лишь передаёт сигнал «проснись», содержимого в нём нет ----------
async function topicOf(id) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('vav-push:' + id));
  return [...new Uint8Array(d).slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function pushRegister() {
  if (!native.pushSet || typeof myId === 'undefined' || !myId) return;
  try {
    const own = serverConn();
    if (own) await native.pushSet(own.h, own.p, own.f, own.k, await topicOf(myId));
    else await native.pushSet('', 0, '', '', '');
  } catch (e) { log('Push: ' + (e.message || e)); }
}
const wakeAt = {};
async function wakePeer(id, kind) {
  const own = serverConn();
  if (!own || Date.now() - (wakeAt[id + kind] || 0) < 20000) return;
  wakeAt[id + kind] = Date.now();
  try {
    await native.pin(own.h, own.f);
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(`${turnBase()}/vav/wake?key=${own.k}&t=${await topicOf(id)}&k=${kind}`, { signal: ctl.signal, cache: 'no-store' }).finally(() => clearTimeout(timer));
    if (r.ok) log('Сигнал «проснись» отправлен: ' + nameOf(id));
  } catch (e) { log('Сигнал «проснись» не отправлен: ' + (e.message || e)); }
}
const wakeAll = (id, kind) => devsOf(id).filter((d) => d !== myId).forEach((d) => wakePeer(d, kind));
function iceConfig() {
  const own = serverConn();
  const iceServers = own
    ? [{ urls: `stun:${own.h}:${own.t}` }, ...(own.u ? [{ urls: [`turn:${own.h}:${own.t}?transport=udp`, `turn:${own.h}:${own.t}?transport=tcp`], username: own.u, credential: own.w }] : [])]
    : [{ urls: ['stun:stun.sipnet.ru:3478', 'stun:stun.l.google.com:19302'] }, ...peerjs.util.defaultConfig.iceServers];
  if (!own && cfg.metered && cfg.meteredUrl === meteredUrl(cfg.metered) && meteredOk(cfg.meteredIce)) iceServers.unshift(...cfg.meteredIce);
  if (!own && cfg.turn) iceServers.unshift({ urls: cfg.turn, username: cfg.turnUser, credential: cfg.turnPass });
  return { iceServers, sdpSemantics: 'unified-plan', iceTransportPolicy: cfg.relay ? 'relay' : 'all' };
}
function peerOptions() {
  const own = serverConn(), opt = { config: iceConfig(), pingInterval: 5000 };
  if (own) Object.assign(opt, { host: own.h, port: own.p, path: '/', secure: true, key: own.k });
  else if (cfg.server) {
    try {
      const u = new URL(cfg.server);
      Object.assign(opt, { host: u.hostname, port: Number(u.port) || (u.protocol === 'https:' ? 443 : 80), path: u.pathname, secure: u.protocol === 'https:' });
    } catch { toast('Неверный адрес сервера в настройках'); }
  }
  return opt;
}
function setNet(text, cls) { $('netState').textContent = text; $('netState').className = 'state ' + cls; log(text); }
const autoContacts = () => [...new Set([...Object.keys(contacts).filter((id) => !contacts[id].pending).flatMap(devsOf), ...(cfg.devs || []).map((d) => d.id).filter((id) => id !== myId)])];
let starting = 0;
async function startPeer() {
  const run = ++starting;
  if (typeof ensureAccount === 'function') await ensureAccount();
  if (document.readyState !== 'complete') await new Promise((r) => window.addEventListener('load', r, { once: true })); // все скрипты должны быть загружены до первого соединения
  await loadBuiltin();
  const own = serverConn();
  if (!own) await loadMetered();
  await native.pin(own?.h || '', own?.f || '');
  if (run !== starting) return;
  const p = peer = new peerjs.Peer(myId, peerOptions());
  p.on('open', () => { pushRegister(); setNet(own ? (parseConn(cfg.conn) ? '● В сети (свой сервер)' : '● В сети (сервер VAV)') : '● В сети', 'on'); autoContacts().forEach(connect); });
  p.on('connection', wire);
  p.on('disconnected', () => { if (p !== peer) return; setNet('● Нет связи с сервером, переподключаюсь…', 'off'); setTimeout(() => { if (p === peer && p.disconnected && !p.destroyed) p.reconnect(); }, 2000); });
  p.on('error', (e) => {
    if (p !== peer || e.type === 'peer-unavailable') return;
    // сбой связи с одним собеседником не означает, что сети нет: статус не трогаем, пока сервер знакомств на связи
    if (['webrtc', 'negotiation', 'connection-failed'].includes(e.type) && p.open) return log('Не удалось установить прямую связь с собеседником (' + e.type + '). Проверьте строку подключения своего сервера и TURN: Настройки → Сеть → «Проверить связь»');
    setNet(e.type === 'unavailable-id' ? '● Этот код уже открыт в другой копии' : '● Ошибка сети: ' + e.type, 'off');
    if (p.destroyed) setTimeout(() => { if (p === peer) startPeer(); }, 5000);
  });
}
function restartPeer() {
  const old = peer; peer = null; old?.destroy();
  Object.keys(conns).forEach((k) => delete conns[k]);
  renderContacts(); return startPeer();
}
function connect(id) {
  if (contacts[id]?.group) return contacts[id].members.forEach(connect);
  if (!peer?.open || devConn(id) || blocked.includes(canon(id))) return;
  if ((conns[id] || []).some((c) => Date.now() - c.born < 8000)) return;
  wire(peer.connect(id, { reliable: true }));
}
async function reconnect(id) {
  toast('Переподключаю…');
  for (const dev of devsOf(id)) { (conns[dev] || []).forEach((c) => c.close()); delete conns[dev]; }
  if (!peer || peer.destroyed) await startPeer();
  else if (peer.disconnected) peer.reconnect();
  renderContacts(); renderHeader();
  setTimeout(() => connect(id), 500);
  setTimeout(() => toast(isOnline(id) ? 'Подключено: ' + nameOf(id) : 'Пока не удалось: собеседник не отвечает'), 9000);
}
const helloMsg = () => ({ t: 'hello', name: cfg.name, avatar: cfg.avatar, info: myInfo(), acc: cfg.acc?.pub, devs: cfg.devs });
// профиль уходит на все устройства собеседника
const hello = (id) => { for (const dev of devsOf(id)) devConn(dev)?.send(helloMsg()); };
function drop(id, c) {
  conns[id] = (conns[id] || []).filter((x) => x !== c);
  if (!devConn(id)) log('Соединение с ' + nameOf(id) + ' закрыто');
  renderContacts(); renderHeader();
}
function wire(c) {
  const id = c.peer;
  if (blocked.includes(canon(id))) { c.on('open', () => c.close()); return; }
  c.born = c.seen = Date.now();
  xwire(c);
  (conns[id] ||= []).push(c);
  c.on('open', () => {
    log('Соединение с ' + nameOf(id) + ' установлено');
    c.seen = Date.now();
    if (c.linking) return; // привязка нового устройства: лишнего не отправляем
    if (cfg.xenc) xStart(c).catch((e) => console.error(e));
    if (ownDev(id)) return c.send(acctMsg()); // своё устройство: общий профиль и список устройств
    c.send(helloMsg()); renderContacts(); renderHeader(); flushOutbox(id);
    onPeerOnline(id);
  });
  c.on('data', (d) => {
    c.seen = Date.now();
    if (d?.t === 'ping') { c.pinged = true; return; }
    if (d?.t === 'xk') { c.queue = (c.queue || Promise.resolve()).then(() => xOnKey(c, d)).catch((e) => console.error(e)); return; }
    if (d?.t === 'xoff') { xReset(c, false); renderHeader(); return; }
    if (d?.t === 'xe') { c.queue = (c.queue || Promise.resolve()).then(async () => { const m = await xOpen(c, d); if (m) await dispatch(id, m); }).catch((e) => console.error(e)); return; }
    if (xReady(c)) return; // после включения защиты обычные сообщения не принимаются
    c.queue = (c.queue || Promise.resolve()).then(() => dispatch(id, d)).catch((e) => console.error(e));
  });
  const gone = () => drop(id, c);
  c.on('close', gone); c.on('error', gone);
}
// «пульс»: зависшее соединение закрываем и устанавливаем заново
setInterval(() => {
  for (const [id, list] of Object.entries(conns)) for (const c of [...list]) {
    if (c.open && c.pinged && Date.now() - c.seen > 30000) { log('Нет ответа, переподключение: ' + nameOf(id)); c.close(); drop(id, c); connect(id); }
    else if (c.open) c.send({ t: 'ping' });
    else if (Date.now() - c.born > 20000) drop(id, c);
  }
}, 5000);
setInterval(() => autoContacts().forEach(connect), 12000);
window.addEventListener('online', () => { if (peer?.disconnected && !peer.destroyed) peer.reconnect(); });

// ---------- проверка связи ----------
async function gather(config) {
  const pc = new RTCPeerConnection(config), found = new Set();
  try {
    pc.createDataChannel('t');
    const done = new Promise((res) => {
      pc.onicecandidate = (e) => { if (e.candidate) found.add(e.candidate.type); else res(); };
      setTimeout(res, 7000);
    });
    await pc.setLocalDescription(); await done;
  } finally { pc.close(); }
  return found;
}
let out0 = '';
async function testNetwork() {
  out0 = builtinOn() ? ((await loadBuiltin(true)) ? 'выдан' : 'НЕ выдан (обновите скрипт на сервере)') : '';
  const mt = !!cfg.metered && !serverConn() ? await loadMetered(true) : null;
  const out = [`Сервер знакомств: ${peer?.open ? 'доступен' : 'НЕ доступен'} (${parseConn(cfg.conn) ? 'свой' : builtinConn() ? 'сервер VAV, Москва' : cfg.server || 'общедоступный, зарубежный'})`];
  if (out0) out.push('Временный пароль ретранслятора: ' + out0);
  if (cfg.metered && !serverConn()) out.push(`Ретранслятор Metered: ${mt ? 'данные получены' : 'данные НЕ получены (проверьте имя приложения и ключ)'}`);
  const all = await gather({ ...iceConfig(), iceTransportPolicy: 'all' });
  out.push(`Прямое соединение (STUN): ${all.has('srflx') ? 'внешний адрес определён' : 'внешний адрес НЕ определён'}`);
  const relay = await gather({ ...iceConfig(), iceTransportPolicy: 'relay' });
  out.push(`Ретранслятор (TURN): ${relay.has('relay') ? 'работает' : 'НЕ работает'}`);
  if (!peer?.open || !relay.has('relay')) out.push('Без VPN связь может не устанавливаться. Нужен свой сервер: файл vav-server.sh.');
  return out.join('\n');
}

// ---------- контакты и сообщения ----------
function ensureContact(id) {
  if (!contacts[id]) { contacts[id] = { name: '', alias: '', avatar: '', pending: true, log: [] }; save(); renderContacts(); }
  return contacts[id];
}
function addLog(id, entry) {
  const c = ensureContact(id);
  const m = { time: Date.now(), ...entry };
  c.log.push(m);
  if (c.log.length > 1000) c.log.shift();
  save();
  if (current !== id && !m.out) unread[id] = (unread[id] || 0) + 1;
  const low = current !== id || atBottom();
  if (!m.out) { countFresh(id); if (!low) below++; }
  renderContacts(); if (current === id) { renderMessages(); if (m.out) scrollDown(); }
  return m;
}
function refresh(id) { save(); if (current === id) renderMessages(); renderContacts(); viewerRefresh(id); }
const wireMsg = (m) => ({ t: 'msg', mid: m.mid, text: m.text, auto: m.auto, reply: m.reply, fwd: m.fwd, ttl: m.ttl });
// всё неотправленное уходит, как только собеседник появляется в сети
function flushOutbox(id) {
  const c = contacts[id]; if (!c) return;
  for (const m of c.log) {
    if (m.out && m.mid && (m.status === 'wait' || m.status === 'sent') && send(id, wireMsg(m))) m.status = 'sent';
  }
  for (const op of c.ops || []) send(id, op);
  if (typeof flushGroups === 'function') flushGroups(id);
  for (const [k, o] of Object.entries(outgoing)) if (k.startsWith(id)) send(id, wireFile(o));
  refresh(id);
}
function sendText(id, text, extra = {}) {
  if (contacts[id]?.group) return groupText(id, text, extra);
  const ttl = contacts[id]?.ttl || 0; // исчезающие сообщения: срок действует с момента отправки
  const m = addLog(id, { out: true, mid: newId(), text, status: 'wait', ...(ttl ? { ttl, exp: Date.now() + ttl * 1000 } : {}), ...extra });
  if (send(id, wireMsg(m))) m.status = 'sent'; else { connect(id); wakeAll(id, 'msg'); }
  refresh(id);
}
function queueOp(id, op) {
  const c = contacts[id];
  (c.ops ||= []).push({ ...op, oid: newId() });
  send(id, c.ops.at(-1)); save();
}
function editMessage(id, m, text) {
  m.text = text; m.edited = true;
  queueOp(id, { t: 'edit', mid: m.mid, text });
  refresh(id);
}
function forgetTransfers(id, mid) {
  const f = incoming[id + mid]; if (f) { delete incoming[id + mid]; if (f.h) native.fileAbort(f.h); }
  delete outgoing[id + mid]; delete sentFiles[mid];
}
function deleteMessage(id, m, everyone) {
  contacts[id].log = contacts[id].log.filter((x) => x !== m);
  if (m.mid) {
    forgetTransfers(id, m.mid);
    if (everyone) queueOp(id, { t: 'del', mid: m.mid });
  }
  refresh(id);
}
const chatVisible = (id) => current === id && !$('chat').hidden && $('chat').ownerDocument.hasFocus() && $('chat').offsetParent !== null;
function markRead(id) {
  if (!id || !contacts[id] || !chatVisible(id) || contacts[id].pending) return;
  if (contacts[id].group) { contacts[id].log.forEach((m) => (m.seen = true)); return; }
  const list = contacts[id].log.filter((m) => !m.out && m.mid && !m.seen && !m.fname);
  if (!list.length) return;
  if (cfg.receipts && !send(id, { t: 'ack', mids: list.map((m) => m.mid), read: true })) return;
  list.forEach((m) => (m.seen = true)); save();
}
window.addEventListener('focus', () => markRead(current));

// первое звено: привязка устройств и обмен между своими устройствами идут мимо контактов
let originDev = '';
const USER_MSG = ['msg', 'invite', 'file'];
async function dispatch(dev, d) {
  if (!d || typeof d.t !== 'string') return;
  if (d.t === 'link') return onLink(dev, d);
  if (linkWait?.peer === dev) return d.t === 'linked' ? onLinked(d) : undefined;
  if (ownDev(dev)) return d.t === 'acct' ? applyAcct(d) : undefined;
  const id = canon(dev);
  if (USER_MSG.includes(d.t)) lastDev[id] = dev;
  originDev = dev;
  return onData(id, d);
}
async function onData(id, d) {
  if (blocked.includes(id)) return;
  const c = contacts[id];
  if (d.t === 'hello') await onHello(originDev, d);
  else if (d.t === 'msg') {
    const x = ensureContact(id), mid = String(d.mid || newId()).slice(0, 40);
    send(id, { t: 'ack', mids: [mid] });
    if (x.log.some((m) => !m.out && m.mid === mid)) return;
    typingAt[id] = 0;
    addLog(id, { mid, dv: deviceKind(originDev), text: String(d.text).slice(0, 4000), ...(TTLS.includes(d.ttl) && d.ttl ? { ttl: d.ttl, exp: Date.now() + d.ttl * 1000 } : {}), fwd: !!d.fwd, reply: d.reply ? { mid: String(d.reply.mid).slice(0, 40), text: String(d.reply.text).slice(0, 120) } : undefined }); notify(nameOf(id), 'Новое сообщение', id); markRead(id);
    if (cfg.autoReplyOn && cfg.autoReply && !d.auto && !x.pending && Date.now() - (replied[id] || 0) > 3600e3) { replied[id] = Date.now(); sendText(id, cfg.autoReply, { auto: true }); }
  } else if (d.t === 'ack' && c && Array.isArray(d.mids)) {
    for (const m of c.log) if (m.out && d.mids.includes(m.mid) && m.status !== 'read') m.status = d.read ? 'read' : 'delivered';
    refresh(id);
  } else if ((d.t === 'edit' || d.t === 'del') && c) {
    // собеседник может менять и удалять только свои сообщения
    const m = c.log.find((x) => !x.out && x.mid === d.mid);
    if (m && d.t === 'edit' && !m.fname) { m.text = String(d.text).slice(0, 4000); m.edited = true; }
    if (m && d.t === 'del') { c.log = c.log.filter((x) => x !== m); forgetTransfers(id, d.mid); }
    send(id, { t: 'opack', oid: d.oid }); refresh(id);
  } else if (d.t === 'opack' && c) { c.ops = (c.ops || []).filter((o) => o.oid !== d.oid); save(); }
  else if (d.t === 'ttl' && c) { c.ttl = TTLS.includes(d.v) ? d.v : 0; send(id, { t: 'opack', oid: d.oid }); refresh(id); toast(nameOf(id) + (c.ttl ? ': исчезающие сообщения — ' + ttlName(c.ttl) : ': исчезающие сообщения выключены')); }
  else if (d.t === 'react' && c) {
    const m = c.log.find((x) => x.mid && x.mid === d.mid);
    if (m) m.theirs = goodReacts(d.list);
    send(id, { t: 'opack', oid: d.oid }); refresh(id);
  }
  else if (/^g(msg|inv|upd|leave|ack)$/.test(d.t)) onGroupData(id, d);
  else if (d.t === 'typing') { typingAt[id] = Date.now(); renderTyping(); }
  else if (d.t === 'file') await onFileOffer(id, d);
  else if (d.t === 'file-ok') pushFile(id, String(d.fid), Number(d.from) || 0);
  else if (d.t === 'file-done') sent(id, String(d.fid));
  else if (d.t === 'file-no') { const o = outgoing[id + d.fid]; if (o) { delete outgoing[id + d.fid]; delete o.entry.xfer; o.entry.text = o.label + ' — отклонён'; refresh(id); } }
  else if (d.t === 'chunk') await onChunk(id, d);
  else if (/^r(inv|join|here|leave|sdp|ice|mute)$/.test(d.t)) { if (typeof onRoomMessage === 'function') await onRoomMessage(id, d); }
  else await onCallMessage(id, d);
}

// ---------- файлы ----------
const size = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + ' МБ' : Math.max(1, Math.round(n / 1024)) + ' КБ';
const kindOf = (name) => /\.(png|jpe?g|gif|webp|bmp)$/i.test(name) ? 'image' : /\.(weba|ogg|mp3|wav|m4a)$/i.test(name) ? 'audio' : /\.(mp4|webm|mov|m4v|mkv|ogv)$/i.test(name) ? 'video' : '';
const wireFile = (o) => ({ t: 'file', fid: o.fid, name: o.file.name, size: o.file.size, thumb: o.entry.thumb, dur: o.entry.dur });
const offerChain = {};
function offerFile(id, file, label, extra = {}) {
  if (contacts[id]?.group) return toast('В группах пока только текст');
  if (file.size > MAX_FILE) return toast('Файл больше 2 ГБ');
  if (cfg.limit > 0 && file.size > cfg.limit * 1048576) toast(`Большой файл (${size(file.size)}): передача займёт время, собеседнику может понадобиться принять его вручную`);
  const fid = newId(), title = (label || '📎 ' + file.name) + ' · ' + size(file.size), kind = kindOf(file.name);
  const entry = addLog(id, { out: true, mid: fid, fname: file.name, size: file.size, kind, xfer: true, text: title + ' — ждёт приёма', ...extra });
  if (kind && !entry.path) entry.url = URL.createObjectURL(file);
  sentFiles[fid] = file;
  const o = outgoing[id + fid] = { fid, file, entry, label: title, run: 0 };
  if (!entry.path) keepSent(entry, file, save).catch((e) => log('Копия отправленного файла: ' + e.message));
  refresh(id);
  // миниатюра уходит вместе с сообщением, сам файл — следом; порядок файлов сохраняется
  offerChain[id] = (offerChain[id] || Promise.resolve()).then(async () => {
    Object.assign(entry, await makeThumb(file, kind));
    if (outgoing[id + fid] !== o) return;
    if (!send(id, wireFile(o))) { entry.text = title + ' — отправится, когда собеседник будет в сети'; connect(id); }
    refresh(id);
  }).catch((e) => log('Отправка вложения: ' + e.message));
}
function pushFile(id, fid, from) {
  const o = outgoing[id + fid]; if (!o) return;
  const run = ++o.run;
  // файлы одному собеседнику уходят по очереди
  sendChain[id] = (sendChain[id] || Promise.resolve()).then(() => stream(id, o, run, from)).catch((e) => log('Отправка файла: ' + e.message));
}
async function stream(id, o, run, from) {
  const c = openConn(id);
  const alive = () => outgoing[id + o.fid] === o && o.run === run && c?.open;
  let shown = -1;
  for (let at = from; at < o.file.size && alive(); at += CHUNK) {
    // во время звонка держим очередь короткой, чтобы не мешать голосу и видео
    while (alive() && (c.dataChannel.bufferedAmount > (call ? 256e3 : 1e6) || c.bufferSize > 0 || c.xpend > 6)) await new Promise((r) => setTimeout(r, 15));
    const data = await o.file.slice(at, at + CHUNK).arrayBuffer();
    if (!alive()) return;
    c.send({ t: 'chunk', fid: o.fid, at, data });
    const pct = Math.floor((at / o.file.size) * 100);
    if (pct !== shown) { shown = pct; o.entry.pct = pct; o.entry.text = o.label + ' — передаётся'; showProgress(id, o.entry); if (pct === 0 && current === id) renderMessages(); }
  }
}
function sent(id, fid) {
  const o = outgoing[id + fid]; if (!o) return;
  delete outgoing[id + fid]; delete o.entry.xfer; delete o.entry.pct; o.entry.text = o.label + ' — доставлен'; refresh(id);
}
async function onFileOffer(id, d) {
  const x = ensureContact(id), fid = String(d.fid).slice(0, 40);
  if (x.pending || !(Number.isInteger(d.size) && d.size >= 0 && d.size <= MAX_FILE)) return send(id, { t: 'file-no', fid });
  const old = incoming[id + fid];
  if (old) { if (old.h) send(id, { t: 'file-ok', fid, from: old.got }); return; }
  const before = x.log.find((m) => !m.out && m.mid === fid);
  if (before?.path) return send(id, { t: 'file-done', fid });
  const name = String(d.name).slice(0, 200);
  const title = `${/^voice-[\d-]+\.weba$/.test(name) ? '🎤 Голосовое' : '📎 ' + name} · ${size(d.size)}`;
  const entry = before || addLog(id, { mid: fid, fname: name, text: title, dv: deviceKind(originDev) });
  Object.assign(entry, { text: title, offer: fid, size: d.size, kind: kindOf(name), thumb: goodThumb(d.thumb) ? d.thumb : undefined, dur: Number(d.dur) > 0 ? Number(d.dur) : undefined });
  incoming[id + fid] = { name, size: d.size, got: 0, entry, base: title, at: Date.now() };
  refresh(id);
  notify(nameOf(id), 'Файл: ' + name, id);
  if (current !== id || call) toast(`${nameOf(id)} прислал файл`);
  if (cfg.autoFile && d.size <= cfg.limit * 1048576) await acceptFile(id, fid);
}
async function acceptFile(id, fid) {
  const f = incoming[id + fid]; if (!f || f.h || f.opening) return;
  f.opening = true;
  try { const r = await native.fileCreate('file', f.name); f.h = r.h; f.path = r.path; f.url = r.url; }
  catch { delete incoming[id + fid]; send(id, { t: 'file-no', fid }); f.entry.text += ' — нет доступа к папке'; delete f.entry.offer; return refresh(id); }
  delete f.entry.offer; f.entry.xfer = true; f.entry.text = f.base + ' — приём…'; f.at = Date.now(); refresh(id);
  send(id, { t: 'file-ok', fid, from: 0 });
  if (f.size === 0) await finishFile(id, fid);
}
function rejectFile(id, fid) {
  const f = incoming[id + fid]; if (!f) return;
  delete incoming[id + fid]; send(id, { t: 'file-no', fid });
  delete f.entry.offer; f.entry.text = f.base + ' — отклонён'; refresh(id);
}
async function onChunk(id, d) {
  const f = incoming[id + d.fid]; if (!f?.h) return;
  if (d.at !== f.got) return; // повтор или пропуск — отправитель получит запрос с нужного места
  f.got += d.data.byteLength; f.at = Date.now();
  if (f.got > f.size) { delete incoming[id + d.fid]; return native.fileAbort(f.h); }
  const done = f.got === f.size;
  await native.fileWrite(f.h, d.data);
  if (done) return finishFile(id, d.fid);
  const pct = Math.floor((f.got / f.size) * 100);
  if (pct !== f.entry.pct) { f.entry.pct = pct; showProgress(id, f.entry); viewerRefresh(id); }
}
async function finishFile(id, fid) {
  const f = incoming[id + fid]; if (!f) return;
  delete incoming[id + fid];
  await native.fileClose(f.h);
  delete f.entry.xfer; delete f.entry.pct;
  Object.assign(f.entry, { text: f.base, path: f.path, url: f.url, kind: kindOf(f.name) });
  send(id, { t: 'file-done', fid });
  refresh(id);
}
// приём застрял (обрыв связи) — продолжаем с того же места
setInterval(() => {
  for (const [key, f] of Object.entries(incoming)) {
    if (!f.h || Date.now() - f.at < 12000) continue;
    const id = key.slice(0, 14);
    f.at = Date.now(); send(id, { t: 'file-ok', fid: key.slice(14), from: f.got });
  }
}, 4000);
function dropTransfers(id) {
  for (const k of Object.keys(incoming)) if (k.startsWith(id)) forgetTransfers(id, k.slice(id.length));
  for (const k of Object.keys(outgoing)) if (k.startsWith(id)) delete outgoing[k];
}

// ---------- голосовые сообщения ----------
let voice = null;
async function toggleVoice() {
  if (voice) return voice.stop();
  const id = current;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: cfg.mic ? { ideal: cfg.mic } : undefined } }); }
  catch { return toast('Микрофон недоступен'); }
  const parts = [], mr = voice = new MediaRecorder(stream, { mimeType: 'audio/webm' });
  mr.ondataavailable = (e) => parts.push(e.data);
  const limit = setTimeout(() => mr.state === 'recording' && mr.stop(), 300e3);
  mr.onstop = () => {
    clearTimeout(limit); voice = null; stream.getTracks().forEach((t) => t.stop());
    $('btnVoice').textContent = '🎤';
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    offerFile(id, new File(parts, `voice-${stamp}.weba`, { type: 'audio/webm' }), '🎤 Голосовое');
  };
  mr.start(); $('btnVoice').textContent = '⏹';
}

// ---------- отрисовка ----------
// поиск по всем перепискам: контакты по имени и сообщения по тексту
function searchRows(q) {
  const rows = [], low = q.toLowerCase();
  for (const id of Object.keys(contacts)) if (nameOf(id).toLowerCase().includes(low)) {
    const li = document.createElement('li'); const w = document.createElement('div'); w.className = 'who';
    const b = document.createElement('b'); b.textContent = nameOf(id); w.append(b); li.append(w); li.onclick = () => select(id); rows.push(li);
  }
  const hits = [];
  for (const id of Object.keys(contacts)) for (const m of contacts[id].log) if (m.text && m.text.toLowerCase().includes(low)) hits.push({ id, m });
  hits.sort((x, y) => y.m.time - x.m.time);
  for (const { id, m } of hits.slice(0, 40)) {
    const i = m.text.toLowerCase().indexOf(low), snip = (i > 30 ? '…' : '') + m.text.slice(Math.max(0, i - 30), i + 60).replace(/\s+/g, ' ');
    const li = document.createElement('li'), w = document.createElement('div'); w.className = 'who';
    const b = document.createElement('b'), s = document.createElement('small');
    b.textContent = nameOf(id) + ' · ' + new Date(m.time).toLocaleDateString('ru'); s.textContent = snip; w.append(b, s); li.append(w);
    li.onclick = () => { select(id); setTimeout(() => { const t = $('messages').querySelector(`[data-mid="${CSS.escape(m.mid || '')}"]`); if (t) { t.scrollIntoView({ block: 'center' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1500); } }, 80); };
    rows.push(li);
  }
  if (!rows.length) { const li = document.createElement('li'); li.className = 'none'; li.textContent = 'Ничего не найдено'; rows.push(li); }
  return rows;
}
function renderContacts() {
  paintTray();
  const gq = $('gSearch')?.value.trim() || '';
  if (typeof renderFolders === 'function') renderFolders();
  if (gq.length >= 2) return $('contacts').replaceChildren(...searchRows(gq));
  $('contacts').replaceChildren(...Object.keys(contacts).filter((id) => !cfg.folderSel || contacts[id].folder === cfg.folderSel).map((id) => {
    const li = document.createElement('li'); li.className = id === current ? 'sel' : '';
    const a = document.createElement('div'); paintAva(a, id, nameOf(id), contacts[id].avatar); a.className = 'ava' + (isOnline(id) ? ' on' : '');
    const w = document.createElement('div'); w.className = 'who';
    const b = document.createElement('b'); b.textContent = (contacts[id].muted ? '🔕 ' : '') + (contacts[id].ttl ? '⏱ ' : '') + nameOf(id);
    const s = document.createElement('small'); s.textContent = contacts[id].log.at(-1)?.text || (contacts[id].pending ? 'Запрос' : '');
    w.append(b, s); li.append(a, w);
    if (unread[id]) { const n = document.createElement('span'); n.className = 'badge' + (contacts[id].muted ? ' quiet' : ''); n.textContent = unread[id]; li.append(n); }
    li.onclick = () => select(id);
    li.oncontextmenu = (e) => { e.preventDefault(); contactMenu(id, e.clientX, e.clientY); };
    return li;
  }));
}
function renderMe() {
  $('myName').textContent = cfg.name || 'Без имени';
  paintAva($('myAva'), myId, cfg.name, cfg.avatar); $('myAva').className = 'ava';
  $('myId').textContent = myId;
}
function select(id) {
  if (current !== id) setCompose(null);
  current = id; delete unread[id]; $('search').value = ''; below = 0; clearFresh();
  $('empty').hidden = true; $('chat').hidden = false;
  renderContacts(); renderHeader(); renderMessages(); scrollDown(); renderTyping(); connect(id); markRead(id);
}
function renderHeader() {
  if (!current || !contacts[current]) return;
  $('peerName').textContent = nameOf(current);
  const devs = devsOf(current), live = devs.filter((d) => devConn(d)).map(deviceKind);
  const lock = xReady(openConn(current)) ? ' 🔒' : '';
  $('peerState').textContent = (isOnline(current) ? 'в сети' : 'не в сети') + lock + (devs.length > 1 ? ' • ' + (live.length ? live.map(kindName).join(', ') : `устройств: ${devs.length}`) : ' • ' + current);
  $('request').hidden = !contacts[current].pending;
}
function renderTyping() { $('typing').textContent = current && Date.now() - (typingAt[current] || 0) < 3500 ? nameOf(current) + ' печатает…' : ''; }
setInterval(renderTyping, 1000);
const audioNodes = new Map(); // чтобы перерисовка не обрывала прослушивание
const button = (text, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = fn; return b; };
function renderMessages() {
  if (!current || !contacts[current]) return;
  const box = $('messages'), id = current, q = $('search').value.trim().toLowerCase();
  const bottom = box.dataset.id !== id || atBottom();
  box.dataset.id = id;
  const list = contacts[id].log.filter((m) => !q || m.text.toLowerCase().includes(q)), nodes = [];
  list.forEach((m, i) => {
    const prev = list[i - 1], next = list[i + 1], last = !sameGroup(m, next);
    if (!prev || dayKey(prev.time) !== dayKey(m.time)) { const day = document.createElement('div'); day.className = 'day'; day.textContent = dayLabel(m.time); nodes.push(day); }
    const d = document.createElement('div'); d.className = 'msg' + (m.out ? ' out' : '') + (sameGroup(prev, m) ? ' cont' : '') + (last ? '' : ' more');
    if (m.mid) d.dataset.mid = m.mid;
    if (!sameGroup(prev, m)) { d.dataset.who = m.out ? cfg.name || 'Вы' : m.who || nameOf(m.from || id); d.dataset.at = new Date(m.time).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' }); }
    if (m.reply) {
      const quote = document.createElement('span'); quote.className = 'quote'; quote.textContent = m.reply.text;
      quote.onclick = () => { const t = box.querySelector(`[data-mid="${CSS.escape(m.reply.mid)}"]`); if (t) { t.scrollIntoView({ block: 'center' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1500); } };
      d.append(quote);
    }
    const tile = attachmentTile(id, m, () => { if (bottom) box.scrollTop = box.scrollHeight; });
    if (tile) d.append(tile);
    // на плитке документа имя и размер уже есть — под ней остаётся только состояние
    const prefix = `📎 ${m.fname} · `;
    d.append(tile?.classList.contains('doc') && m.text.startsWith(prefix) ? m.text.slice(prefix.length).replace(/^[^—]*(— )?/, '') : (m.fname ? m.text : richText(m.text)));
    if (m.url && m.kind === 'audio') {
      let a = audioNodes.get(m.mid);
      if (!a) { a = document.createElement('audio'); a.controls = true; audioNodes.set(m.mid, a); }
      if (a.getAttribute('src') !== m.url) a.src = m.url;
      d.append(a);
    }
    if (m.offer && incoming[id + m.offer]) d.append(document.createElement('br'), button('Принять', () => acceptFile(id, m.offer)), button('Отклонить', () => rejectFile(id, m.offer)));
    if (m.path && last) d.append(document.createElement('br'), button('Показать в папке', async () => { if (!(await native.fileShow(m.path))) toast('Файл перемещён или удалён'); }));
    const state = statusOf(id, m);
    if (state === 'failed') d.append(failedRow(id, m));
    // время — только у последнего сообщения группы
    const marks = [last ? new Date(m.time).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' }) : '', m.dv && (contacts[id].devs || []).length > 1 ? kindName(m.dv).toLowerCase() : '', m.fwd ? 'переслано' : '', m.edited ? 'изменено' : '', m.auto ? 'автоответ' : ''].filter(Boolean).join(' · ');
    const icon = STATUS[state] && (last || state !== 'delivered' && state !== 'read' || next?.status !== m.status);
    if (marks || icon) {
      const t = document.createElement('time'); t.textContent = marks;
      t.title = new Date(m.time).toLocaleString('ru');
      if (icon) t.append(statusIcon(state));
      d.append(t);
    }
    const chips = reactChips(id, m);
    if (chips) d.append(chips);
    d.oncontextmenu = (e) => { e.preventDefault(); messageMenu(id, m, e.clientX, e.clientY); };
    // нажатие на сообщение открывает то же меню (ссылки, кнопки, вложения и выделение текста не трогаем)
    d.onclick = (e) => {
      if (e.target.closest('a, button, audio, video, img, input, .quote, .tile, .chips') || String(window.getSelection()).trim()) return;
      messageMenu(id, m, e.clientX, e.clientY);
    };
    nodes.push(d);
  });
  box.replaceChildren(...nodes);
  renderPin();
  if (bottom) box.scrollTop = box.scrollHeight;
  paintDown();
}
function removeContact(id) {
  id = canon(id);
  if (contacts[id]?.group) contacts[id].members.forEach((m) => send(m, { t: 'gleave', gid: contacts[id].gid }));
  if (call && canon(call.id) === id) endCall(true);
  dropTransfers(id); for (const dev of devsOf(id)) { (conns[dev] || []).forEach((c) => c.close()); delete conns[dev]; }
  delete contactsRaw[id]; save();
  dockChat();
  current = null; $('chat').hidden = true; $('empty').hidden = false; renderContacts();
}

// ---------- обработчики ----------
$('btnCopy').onclick = () => navigator.clipboard.writeText(myId).then(() => toast('Код скопирован'));
$('addForm').onsubmit = (e) => {
  e.preventDefault();
  const id = $('addId').value.trim().toLowerCase();
  if (!/^[a-z0-9]{4}(-[a-z0-9]{4}){2}$/.test(id)) return toast('Код выглядит так: abcd-efgh-jkmn');
  if (id === myId) return toast('Это ваш собственный код');
  blocked = blocked.filter((x) => x !== id);
  ensureContact(id).pending = false; save(); $('addId').value = ''; select(id);
};
function accept(id) { if (contacts[id].pending) { contacts[id].pending = false; save(); renderHeader(); renderContacts(); markRead(id); } }
$('sendForm').onsubmit = (e) => {
  e.preventDefault();
  const text = $('text').value.trim(); if (!text) return;
  accept(current);
  const c = composing;
  if (c?.mode === 'edit' && contacts[current].log.includes(c.m)) editMessage(current, c.m, text);
  else sendText(current, text, c?.mode === 'reply' ? { reply: { mid: c.m.mid, text: c.m.text.slice(0, 120) } } : {});
  setCompose(null); $('text').value = '';
};
$('text').onkeydown = (e) => {
  if (e.key !== 'Enter' || e.isComposing) return;
  if (cfg.enter === 'send' ? !e.shiftKey : e.ctrlKey) { e.preventDefault(); $('sendForm').requestSubmit(); }
};
let lastTyping = 0;
$('text').oninput = () => { if (cfg.typing && !contacts[current].pending && Date.now() - lastTyping > 2000) { lastTyping = Date.now(); send(current, { t: 'typing' }); } };
$('search').oninput = renderMessages;
$('btnFile').onclick = () => $('file').click();
$('file').onchange = () => { for (const f of $('file').files) offerFile(current, f); $('file').value = ''; };
$('btnVoice').onclick = toggleVoice;
$('btnAccept').onclick = () => accept(current);
$('btnBlock').onclick = () => { blocked.push(current); removeContact(current); };
async function renameContact(id) { const v = await ask('Имя контакта', contacts[id].alias); if (v !== null && contacts[id]) { contacts[id].alias = v; save(); renderContacts(); renderHeader(); } }
async function askRemove(id) { if (await ask('Удалить контакт и переписку?')) removeContact(id); }
$('btnRename').onclick = () => renameContact(current);
$('btnDelete').onclick = () => askRemove(current);

$('gSearch')?.addEventListener('input', () => renderContacts());
