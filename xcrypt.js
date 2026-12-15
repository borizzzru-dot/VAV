'use strict';
// ---------- дополнительное шифрование (по умолчанию выключено) ----------
// Это не новый шифр, а слой поверх проверенных примитивов, который работает только при включении (настройки → Безопасность):
//  • на каждое соединение и каждые 10 минут — новый обмен ключами ECDH P-256 (прямая секретность: ключи живут только в памяти);
//  • обе стороны подписывают свой ключ ключом аккаунта (ECDSA), поэтому подмена собеседника не проходит; ключ аккаунта «запоминается» при первой встрече;
//  • ключи разделены по направлению и назначению (HKDF-SHA-256), данные шифруются AES-256-GCM, счётчик в каждом сообщении защищает от повторов;
//  • в звонке отдельным слоем шифруется каждый кадр звука и видео ключом, который создаётся на звонок и передаётся только внутри зашифрованного канала.
// WebRTC и так шифрует всё (DTLS-SRTP); этот слой нужен, чтобы ключи принадлежали только устройствам собеседников и не зависели от посредников.
// Работает, когда включено у обоих. Если у собеседника выключено — всё идёт обычным путём.
const XE = { renew: 10 * 60e3 };
const xhex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');
const xcat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
const xiv = (dir, idx, n) => { const iv = new Uint8Array(12), v = new DataView(iv.buffer); iv[0] = dir; iv[1] = idx; v.setUint32(4, Math.floor(n / 4294967296)); v.setUint32(8, n >>> 0); return iv; };
const xReady = (c) => !!(cfg?.xenc && c?.open && c.xs?.keys[c.xs.cur]?.ready);
const xOn = (m) => m?.t !== 'ping' && m?.t !== 'xk' && m?.t !== 'xoff';

async function xKeyPair() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  return { priv: kp.privateKey, pub: new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)) };
}
async function xSign(text) {
  const key = await crypto.subtle.importKey('jwk', jwkOf(cfg.acc.pub, cfg.acc.priv), ECDSA, false, ['sign']);
  return b64(await crypto.subtle.sign(SIGN, key, text8(text)));
}
const xText = (ep, pub, from, to) => `vav-xk|${ep}|${pub}|${from}|${to}`;

// подключаем шифрование к соединению: подменяем отправку, остальное делает xStart / xOnKey
function xwire(c) {
  c.xs = { cur: -1, keys: {}, pend: {}, ep: 0 };
  c.xpend = 0; c.xchain = Promise.resolve();
  c.rawSend = c.send.bind(c);
  c.send = (m) => {
    if (!xReady(c) || !xOn(m)) return c.rawSend(m);
    const k = c.xs.keys[c.xs.cur], n = ++k.sn;
    c.xpend++;
    c.xchain = c.xchain.then(async () => { try { c.rawSend({ t: 'xe', ep: k.ep, n, d: await xSeal(k, n, m) }); } finally { c.xpend--; } }).catch((e) => console.error('xe', e));
  };
}
async function xSeal(k, n, m) {
  let bin = new Uint8Array(0), head = m;
  if (m.data && (m.data instanceof ArrayBuffer || ArrayBuffer.isView(m.data))) { bin = new Uint8Array(m.data instanceof ArrayBuffer ? m.data : m.data.buffer, m.data.byteOffset || 0, m.data.byteLength); head = { ...m, data: undefined, bin: 1 }; }
  const h = text8(JSON.stringify(head)), len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, h.length);
  return (await crypto.subtle.encrypt({ name: 'AES-GCM', iv: xiv(k.dirS, 0, n), additionalData: text8(k.ep + '.' + n) }, k.sk, xcat(len, h, bin)));
}
async function xOpen(c, d) {
  const k = c.xs?.keys[d.ep];
  if (!k?.ready || !Number.isSafeInteger(d.n) || d.n <= k.rn || !(d.d instanceof ArrayBuffer || ArrayBuffer.isView(d.d))) return null; // повтор или чужое
  let plain;
  try { plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: xiv(k.dirR, 0, d.n), additionalData: text8(k.ep + '.' + d.n) }, k.rk, d.d)); } catch { log('Дополнительное шифрование: сообщение не прошло проверку'); return null; }
  k.rn = d.n;
  const len = new DataView(plain.buffer, plain.byteOffset).getUint32(0);
  const m = JSON.parse(new TextDecoder().decode(plain.subarray(4, 4 + len)));
  if (m.bin) { m.data = plain.slice(4 + len).buffer; delete m.bin; }
  return m;
}

// обмен ключами: каждая сторона присылает свой эфемерный ключ, подписанный ключом аккаунта
async function xSendKey(c, ep) {
  const pub = b64(c.xs.pend[ep].pub);
  c.rawSend({ t: 'xk', ep, pub, acc: cfg.acc.pub, sig: await xSign(xText(ep, pub, myId, c.peer)) });
}
async function xStart(c, ep) {
  if (!cfg.xenc || !c.xs || !cfg.acc || !c.open) return;
  ep = ep ?? c.xs.ep + 1;
  if (c.xs.keys[ep]) return;
  if (!c.xs.pend[ep]) c.xs.pend[ep] = await xKeyPair();
  c.xs.ep = Math.max(c.xs.ep, ep);
  await xSendKey(c, ep);
}
async function xOnKey(c, d) {
  if (!cfg.xenc || !c.xs || !cfg.acc || !Number.isInteger(d.ep) || d.ep < 0 || d.ep > 1e9 || typeof d.pub !== 'string' || d.pub.length > 120 || typeof d.sig !== 'string' || !KEY_RE.test(d.acc)) return;
  if (c.xs.keys[d.ep]) return;
  // подпись должна сходиться с ключом аккаунта; уже известный контакт не может внезапно сменить ключ
  const x = contactsRaw[canon(c.peer)];
  if (x?.acc && x.acc !== d.acc) return log('Дополнительное шифрование: ключ аккаунта ' + nameOf(canon(c.peer)) + ' изменился — соединение не защищено');
  if (ownDev(c.peer) && d.acc !== cfg.acc.pub) return;
  const vkey = await crypto.subtle.importKey('jwk', jwkOf(d.acc), ECDSA, false, ['verify']).catch(() => null);
  let ok = false;
  try { ok = !!vkey && await crypto.subtle.verify(SIGN, vkey, unb64(d.sig), text8(xText(d.ep, d.pub, c.peer, myId))); } catch { ok = false; }
  if (!ok) return log('Дополнительное шифрование: подпись ключа не подошла');
  await xStart(c, d.ep); // свой ключ отправляем в ответ (повтор безвреден: у собеседника ключи уже готовы)
  const mine = c.xs.pend[d.ep]; if (!mine || c.xs.keys[d.ep]) return;
  const theirs = unb64(d.pub), pubs = [b64(mine.pub), d.pub], low = pubs[0] < pubs[1];
  const their = await crypto.subtle.importKey('raw', theirs, { name: 'ECDH', namedCurve: 'P-256' }, false, []).catch(() => null);
  if (!their) return;
  const secret = await crypto.subtle.deriveBits({ name: 'ECDH', public: their }, mine.priv, 256);
  const hk = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  const salt = new Uint8Array(await crypto.subtle.digest('SHA-256', text8(pubs.sort().join('|'))));
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: text8('vav-xe-v1|' + d.ep) }, hk, 512));
  const imp = (u) => crypto.subtle.importKey('raw', u, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const [a, b] = [await imp(bits.slice(0, 32)), await imp(bits.slice(32, 64))];
  const k = { ep: d.ep, ready: true, sn: 0, rn: 0, t: Date.now(), sk: low ? a : b, rk: low ? b : a, dirS: low ? 1 : 2, dirR: low ? 2 : 1 };
  delete c.xs.pend[d.ep];
  c.xs.keys[d.ep] = k;
  if (d.ep > c.xs.cur) { const first = c.xs.cur < 0; c.xs.cur = d.ep; if (first) { log('Дополнительное шифрование с ' + nameOf(canon(c.peer)) + ' включено'); renderHeader?.(); } }
  for (const e of Object.keys(c.xs.keys)) if (Number(e) < c.xs.cur - 1) delete c.xs.keys[e];
}
// выключили — забываем ключи; собеседник узнаёт об этом и тоже переходит на обычный режим
function xReset(c, tell) {
  if (!c?.xs) return;
  if (tell && c.open) c.rawSend({ t: 'xoff' });
  c.xs = { cur: -1, keys: {}, pend: {}, ep: c.xs.ep };
}
function xApply() { // вызывается после смены настройки
  for (const list of Object.values(conns)) for (const c of list) {
    if (!c.open || !c.xs) continue;
    if (cfg.xenc) xStart(c).catch(() => {}); else xReset(c, true);
  }
  renderHeader?.();
}
setInterval(() => {
  if (!cfg?.xenc) return;
  for (const list of Object.values(conns)) for (const c of list) {
    const k = c.xs?.keys[c.xs.cur];
    if (c.open && k && myId < c.peer && Date.now() - k.t > XE.renew) xStart(c).catch(() => {});
  }
}, 30000);

// код безопасности: один и тот же у обоих по ключам аккаунтов; если у вас и у собеседника он совпал — подмены нет
async function xSafety(accB) {
  if (!cfg?.acc || !accB) return '';
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', text8(['vav-sc', cfg.acc.pub, accB].sort().join('|'))));
  return [0, 1, 2, 3, 4, 5].map((i) => String(((h[i * 2] << 8) | h[i * 2 + 1]) % 100000).padStart(5, '0')).join(' ');
}

// ---------- кадры звука и видео ----------
// Ключ создаётся на звонок и передаётся внутри зашифрованного канала (поле xmk в сообщении sdp).
const xmCan = () => typeof RTCRtpSender !== 'undefined' && typeof RTCRtpSender.prototype.createEncodedStreams === 'function';
const xmNew = () => b64(crypto.getRandomValues(new Uint8Array(32)));
async function xmKey(c) { return (c.xmKeyP ||= crypto.subtle.importKey('raw', unb64(c.xmk), 'AES-GCM', false, ['encrypt', 'decrypt'])); }
const xClear = (f, video) => (video ? (f.type === 'key' ? 10 : 3) : 1);
function xmAttach(c, io, idx, send, video) {
  const myDir = c.caller ? 1 : 2, myDirR = c.caller ? 2 : 1;
  let n = 0, last = -1;
  const tf = new TransformStream({
    async transform(f, ctl) {
      if (!c.xmk || !f.data?.byteLength) return ctl.enqueue(f);
      const key = await xmKey(c), src = new Uint8Array(f.data), kc = Math.min(xClear(f, video), src.length);
      try {
        if (send) {
          const cnt = ++n, ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: xiv(myDir, idx, cnt), additionalData: src.subarray(0, kc) }, key, src.subarray(kc)));
          const h = new Uint8Array(8); new DataView(h.buffer).setUint32(0, Math.floor(cnt / 4294967296)); new DataView(h.buffer).setUint32(4, cnt >>> 0);
          f.data = xcat(src.subarray(0, kc), h, ct).buffer;
        } else {
          const dv = new DataView(src.buffer, src.byteOffset + kc, 8), cnt = dv.getUint32(0) * 4294967296 + dv.getUint32(4);
          if (cnt <= last) return; // повтор
          const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: xiv(myDirR, idx, cnt), additionalData: src.subarray(0, kc) }, key, src.subarray(kc + 8)));
          last = cnt; f.data = xcat(src.subarray(0, kc), pt).buffer;
        }
      } catch { if (!send) return; }
      ctl.enqueue(f);
    }
  });
  io.readable.pipeThrough(tf).pipeTo(io.writable).catch(() => {});
}
function xmSender(c, tr, idx) {
  if (!cfg.xenc || !xmCan() || (tr.sender.xm)) return;
  tr.sender.xm = true; xmAttach(c, tr.sender.createEncodedStreams(), idx, true, idx === 1 || idx === 2);
}
function xmReceiver(c, tr, idx) {
  if (!cfg.xenc || !xmCan() || (tr.receiver.xm)) return;
  tr.receiver.xm = true; xmAttach(c, tr.receiver.createEncodedStreams(), idx, false, idx === 1 || idx === 2);
}
