'use strict';
// ---------- один аккаунт на нескольких устройствах ----------
// У аккаунта есть пара ключей ECDSA. Открытый ключ — «номер» аккаунта, закрытый лежит на каждом привязанном устройстве.
// Каждое устройство в списке подписано закрытым ключом, поэтому выдать чужое устройство за своё нельзя.
const myKind = native.platform === 'android' ? 'phone' : 'pc';
const KINDS = { phone: 'Телефон', pc: 'Компьютер' };
const kindName = (k) => KINDS[k] || 'Устройство';
const deviceKind = (dev) => (dev === myId ? myKind : devInfo(dev)?.kind || '');
const devInfo = (dev) => { for (const c of Object.values(contactsRaw)) { const d = (c.devs || []).find((x) => x.id === dev); if (d) return d; } return (cfg.devs || []).find((d) => d.id === dev); };
const myInfo = () => ({ bio: cfg.bio || '', city: cfg.city || '', birth: cfg.birth || '' });
const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' }, SIGN = { name: 'ECDSA', hash: 'SHA-256' };
const text8 = (s) => new TextEncoder().encode(s);
const b64 = (buf) => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const ID_RE = /^[a-z0-9]{4}(-[a-z0-9]{4}){2}$/, KEY_RE = /^[\w-]{40,50}\.[\w-]{40,50}$/;
const devText = (d) => `vav-dev|${d.id}|${d.kind}|${d.label}`;
const jwkOf = (pub, priv) => { const [x, y] = pub.split('.'); return { kty: 'EC', crv: 'P-256', x, y, ...(priv ? { d: priv } : {}), ext: true }; };
async function signDev(d) {
  const key = await crypto.subtle.importKey('jwk', jwkOf(cfg.acc.pub, cfg.acc.priv), ECDSA, false, ['sign']);
  return b64(await crypto.subtle.sign(SIGN, key, text8(devText(d))));
}
const cleanLabel = (s) => String(s || '').replace(/[|\n\r]/g, ' ').trim().slice(0, 24);
// список устройств целиком: каждая запись должна быть подписана ключом аккаунта
async function verifyDevs(pub, list) {
  if (!KEY_RE.test(pub) || !Array.isArray(list) || !list.length || list.length > 8) return null;
  const key = await crypto.subtle.importKey('jwk', jwkOf(pub), ECDSA, false, ['verify']).catch(() => null);
  if (!key) return null;
  const out = [];
  for (const d of list) {
    if (!d || !ID_RE.test(d.id) || !KINDS[d.kind] || typeof d.label !== 'string' || d.label.length > 24 || typeof d.sig !== 'string' || d.sig.length > 120) return null;
    let ok = false;
    try { ok = await crypto.subtle.verify(SIGN, key, unb64(d.sig), text8(devText(d))); } catch { ok = false; }
    if (!ok) return null;
    out.push({ id: d.id, kind: d.kind, label: d.label, sig: d.sig });
  }
  return out;
}
async function ensureAccount() {
  if (!cfg.acc) {
    const kp = await crypto.subtle.generateKey(ECDSA, true, ['sign', 'verify']);
    const j = await crypto.subtle.exportKey('jwk', kp.privateKey);
    cfg.acc = { pub: j.x + '.' + j.y, priv: j.d }; cfg.devs = []; cfg.devsRev = 1;
  }
  if (!(cfg.devs || []).some((d) => d.id === myId)) {
    const e = { id: myId, kind: myKind, label: KINDS[myKind] };
    e.sig = await signDev(e);
    cfg.devs = [...(cfg.devs || []), e]; cfg.devsRev = (cfg.devsRev || 0) + 1;
  }
  save();
}
const ownDev = (id) => id !== myId && !!cfg.devs?.some((d) => d.id === id);
const acctMsg = () => ({ t: 'acct', rev: cfg.devsRev || 0, devs: cfg.devs, ts: cfg.profTs || 0, profile: { name: cfg.name, avatar: cfg.avatar, ...myInfo() } });
const pushAcct = (extra = []) => { for (const id of new Set([...(cfg.devs || []).map((d) => d.id), ...extra])) if (id !== myId) (conns[id] || []).filter((c) => c.open).forEach((c) => c.send(acctMsg())); }; // по всем соединениями: при встречном подключении одно из них может оказаться «мёртвым»
const helloAll = () => Object.keys(contacts).forEach(hello);
let lastProf = '';
const profSig = () => JSON.stringify([cfg.name, cfg.avatar, cfg.bio, cfg.city, cfg.birth]);
// профиль изменился: остальные устройства и собеседники узнают сразу
function touchProfile() {
  if (profSig() === lastProf) return;
  lastProf = profSig(); cfg.profTs = Date.now(); save();
  pushAcct(); helloAll();
}
const cut = (s, n) => String(s || '').slice(0, n);
function applyAcct(d) {
  (async () => {
    const devs = await verifyDevs(cfg.acc?.pub, d.devs);
    if (!devs) return;
    if (d.rev > (cfg.devsRev || 0)) {
      cfg.devsRev = d.rev;
      if (!devs.some((x) => x.id === myId)) { // это устройство убрали из аккаунта
        cfg.acc = null; cfg.devs = []; await ensureAccount();
        toast('Это устройство отключено от аккаунта'); renderMe(); helloAll(); return paintAccount();
      }
      cfg.devs = devs;
    }
    const p = d.profile;
    if (p && d.ts > (cfg.profTs || 0)) {
      cfg.name = cut(p.name, 40); cfg.avatar = goodAvatar(p.avatar) ? p.avatar : ''; cfg.bio = cut(p.bio, 300); cfg.city = cut(p.city, 60); cfg.birth = cut(p.birth, 30);
      cfg.profTs = d.ts; lastProf = profSig(); renderMe(); helloAll();
    }
    save(); paintAccount();
    for (const x of devs) if (x.id !== myId) connect(x.id);
  })().catch((e) => console.error(e));
}

// ---------- встреча устройств у собеседников ----------
function mergeContacts(into, from) {
  const a = contactsRaw[into], b = contactsRaw[from]; if (!a || !b || into === from) return;
  a.log = [...a.log, ...b.log].sort((x, y) => x.time - y.time).slice(-1000);
  a.pending = a.pending && b.pending; a.alias ||= b.alias; a.pref ||= b.pref;
  if (unread[from]) unread[into] = (unread[into] || 0) + unread[from];
  delete unread[from];
  if (current === from) current = into;
  delete contactsRaw[from];
}
async function onHello(dev, d) {
  let key = canon(dev);
  ensureContact(key);
  const devs = d.acc ? await verifyDevs(d.acc, d.devs) : null;
  if (devs && devs.some((x) => x.id === dev)) {
    const same = Object.keys(contactsRaw).find((k) => contactsRaw[k].acc === d.acc);
    const mine = contactsRaw[key];
    if (same && same !== key) { mergeContacts(same, key); key = same; }
    const x = contactsRaw[key];
    if (!x.acc || x.acc === d.acc) {
      x.acc = d.acc;
      for (const e of devs) if (e.id !== key && contactsRaw[e.id] && !contactsRaw[e.id].acc) mergeContacts(key, e.id);
      x.devs = devs; reindex();
      for (const e of devs) connect(e.id);
    } else log('Устройство ' + dev + ' выдаёт себя за другой аккаунт: не объединяю');
  }
  const x = ensureContact(key);
  x.name = cut(d.name, 40); x.avatar = goodAvatar(d.avatar) ? d.avatar : '';
  const i = d.info && typeof d.info === 'object' ? d.info : {};
  x.info = { bio: cut(i.bio, 300), city: cut(i.city, 60), birth: cut(i.birth, 30) };
  save(); renderContacts(); renderHeader();
}

// ---------- привязка устройства по одноразовому коду ----------
let linkOtp = null, linkWait = null;
function makeLinkCode() {
  const otp = newId(8).replace(/-/g, '');
  linkOtp = { otp, until: Date.now() + 10 * 60e3, bad: 0 };
  return `VAVL:${myId}:${otp}`;
}
function onLink(dev, d) {
  const c = devConn(dev), fail = (error) => c?.send({ t: 'linked', error });
  if (!linkOtp || Date.now() > linkOtp.until) return fail('Код не действует: получите новый на основном устройстве');
  if (d.otp !== linkOtp.otp) { if (++linkOtp.bad >= 5) linkOtp = null; return fail('Неверный код'); }
  linkOtp = null;
  (async () => {
    const e = { id: dev, kind: KINDS[d.kind] ? d.kind : 'phone', label: cleanLabel(d.label) || kindName(d.kind) };
    if (!ID_RE.test(dev) || (cfg.devs || []).length >= 8) return fail('Нельзя добавить: не больше восьми устройств');
    e.sig = await signDev(e);
    cfg.devs = [...(cfg.devs || []).filter((x) => x.id !== dev), e]; cfg.devsRev = (cfg.devsRev || 0) + 1;
    cfg.profTs ||= Date.now(); save();
    c?.send({ t: 'linked', acc: cfg.acc, rev: cfg.devsRev, devs: cfg.devs, ts: cfg.profTs, profile: acctMsg().profile });
    pushAcct(); helloAll(); paintAccount(); toast('Устройство добавлено: ' + e.label);
  })().catch((err) => { console.error(err); fail('Не удалось добавить устройство'); });
}
async function onLinked(d) {
  const w = linkWait; linkWait = null; clearTimeout(w?.timer);
  if (d.error) return w?.done({ error: d.error });
  const pub = d.acc?.pub, devs = await verifyDevs(pub, d.devs);
  if (!devs || !devs.some((x) => x.id === myId) || typeof d.acc.priv !== 'string') return w?.done({ error: 'Ответ основного устройства не прошёл проверку' });
  cfg.acc = { pub, priv: d.acc.priv }; cfg.devs = devs; cfg.devsRev = d.rev;
  const p = d.profile || {};
  cfg.name = cut(p.name, 40); cfg.avatar = goodAvatar(p.avatar) ? p.avatar : ''; cfg.bio = cut(p.bio, 300); cfg.city = cut(p.city, 60); cfg.birth = cut(p.birth, 30);
  cfg.profTs = d.ts; lastProf = profSig(); save();
  const link = devConn(w.peer); if (link) { link.linking = false; link.send(acctMsg()); }
  renderMe(); helloAll(); devs.forEach((x) => connect(x.id)); paintAccount();
  w?.done({});
}
async function linkDevice(code) {
  const m = /^VAVL:([a-z0-9]{4}(?:-[a-z0-9]{4}){2}):([a-z0-9]{8})$/.exec(String(code).trim().toLowerCase().replace(/^vavl/, 'VAVL').replace(/^VAVL/, 'VAVL'));
  if (!m) return { error: 'Код выглядит так: VAVL:abcd-efgh-jkmn:12345678' };
  if (!peer?.open) return { error: 'Нет связи с сервером' };
  if (m[1] === myId) return { error: 'Это код этого же устройства' };
  if (linkWait) return { error: 'Привязка уже идёт' };
  return new Promise((done) => {
    const c = peer.connect(m[1], { reliable: true });
    c.linking = true; wire(c); // обычное соединение; после привязки оно станет каналом между своими устройствами
    const w = linkWait = { peer: m[1], done: (r) => { clearTimeout(w.timer); linkWait = null; done(r); } };
    w.timer = setTimeout(() => { if (linkWait === w) { linkWait = null; c.close(); done({ error: 'Основное устройство не отвечает. Проверьте, что оно в сети' }); } }, 30000);
    c.on('open', () => c.send({ t: 'link', otp: m[2], kind: myKind, label: cleanLabel(cfg.devLabel) || kindName(myKind) }));
    c.on('error', () => { if (linkWait === w) w.done({ error: 'Не удалось связаться с основным устройством' }); });
  });
}
async function renameDevice(id, label) {
  const e = (cfg.devs || []).find((d) => d.id === id); label = cleanLabel(label); if (!e || !label) return;
  e.label = label; e.sig = await signDev(e); cfg.devsRev = (cfg.devsRev || 0) + 1; save(); pushAcct(); helloAll(); paintAccount();
}
async function removeDevice(id) {
  if (id === myId) return;
  const list = (cfg.devs || []).filter((d) => d.id !== id);
  const gone = (cfg.devs || []).find((d) => d.id === id);
  cfg.devs = list; cfg.devsRev = (cfg.devsRev || 0) + 1; save();
  pushAcct([id]); helloAll(); paintAccount();
  toast('Устройство убрано: ' + (gone?.label || id));
}

// ---------- раздел «Аккаунт» в настройках ----------
const accPane = document.querySelector('[data-pane="account"]');
const shortAcc = () => (cfg.acc ? cfg.acc.pub.slice(0, 4) + '-' + cfg.acc.pub.slice(4, 8) : '');
function paintAccount() {
  if (!accPane || !cfg?.acc) return;
  $('accInfo').textContent = `Аккаунт ${shortAcc()} · ${cfg.name || 'без имени'}. Все устройства ниже видны собеседникам как один человек.`;
  const rows = (cfg.devs || []).map((d) => {
    const row = document.createElement('div'); row.className = 'dev';
    const info = document.createElement('div');
    const b = document.createElement('b'); b.textContent = (d.kind === 'phone' ? '📱 ' : '💻 ') + d.label + (d.id === myId ? ' (это устройство)' : '');
    const s = document.createElement('small'); s.textContent = 'ключ устройства: ' + d.id + (d.id === myId || devConn(d.id) ? ' · в сети' : ' · не в сети');
    info.append(b, s); row.append(info);
    const ren = button('Имя', async () => { const v = await ask('Название устройства', d.label); if (v) renameDevice(d.id, v); }); ren.className = 'ghost';
    row.append(ren);
    if (d.id !== myId) { const del = button('Убрать', async () => { if (await ask('Убрать устройство «' + d.label + '» из аккаунта?')) removeDevice(d.id); }); del.className = 'ghost'; row.append(del); }
    return row;
  });
  $('devList').replaceChildren(...rows);
}
if (accPane) {
  $('devCode').onclick = () => {
    const code = makeLinkCode();
    $('devCodeOut').textContent = code + '\n\nКод действует 10 минут и подходит один раз. Введите его на новом устройстве: Настройки → Аккаунт → «Привязать это устройство».';
    copyText?.(code).then(() => toast('Код скопирован')).catch(() => {});
  };
  $('devLink').onclick = async () => {
    const code = $('devLinkCode').value.trim(); if (!code) return;
    if (!(await ask('Профиль и ключи этого устройства заменятся профилем и ключами основного устройства. Продолжить?'))) return;
    $('devLink').disabled = true; $('devLinkState').textContent = 'Связываюсь с основным устройством…';
    const r = await linkDevice(code);
    $('devLink').disabled = false; $('devLinkState').textContent = r.error || 'Готово: устройство в аккаунте';
    if (!r.error) { $('devLinkCode').value = ''; toast('Устройство привязано к аккаунту'); }
  };
  const baseTab = showTab;
  showTab = function (name) { baseTab(name); if (name === 'account') { $('devCodeOut').textContent = ''; $('devLinkState').textContent = ''; paintAccount(); } };
  setInterval(() => { if (!accPane.hidden && cfg?.acc) paintAccount(); }, 4000);
}

// на случай, если сеть запустилась раньше этого файла
Promise.resolve().then(() => cfg && ensureAccount()).catch((e) => console.error(e));
