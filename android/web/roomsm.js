'use strict';
// ---------- голосовые комнаты на телефоне ----------
// Тот же протокол, что в комнатах на компьютере (rooms.js): постоянное название и участники из контактов; кто зашёл,
// тот соединяется напрямую с каждым участником (до 6 человек), служебные сообщения идут по обычным соединениям.
Object.assign(DEFAULTS, { rooms: [] });
const ROOM_MAX = 6;
const R = { cur: null, in: null, peers: {}, present: {}, mic: null, ctx: null, timers: [], muted: false, deaf: false, speaker: true };
const roomOf = (rid) => (cfg.rooms || []).find((r) => r.id === rid);
const isContact = (id) => !!contacts[id] && !contacts[id].pending;
const rsend = (id, m) => send(id, m);
const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

const dlg = h('dialog', { id: 'roomsDlg' });
dlg.style.cssText = 'width:100vw;max-width:100vw;height:100dvh;max-height:100dvh;margin:0;border-radius:0;padding:calc(var(--sat,0px) + 12px) 16px calc(var(--sab,0px) + 12px)';
const chip = h('button', { type: 'button', id: 'roomChip', hidden: true });
chip.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(var(--sab,0px) + 76px);z-index:30;padding:12px;border-radius:14px;border:0;background:#2e7d32;color:#fff;font-weight:600';
chip.onclick = () => openRooms();
document.body.append(dlg, chip);

function paint() {
  const r = roomOf(R.cur);
  chip.hidden = !R.in || dlg.open;
  if (R.in) chip.textContent = '🎙 Вы в комнате «' + roomOf(R.in)?.name + '» — открыть';
  if (!dlg.open) return;
  const top = h('div', {}, h('b', { textContent: r ? r.name : 'Голосовые комнаты' }));
  top.style.cssText = 'display:flex;justify-content:space-between;align-items:center;font-size:20px;margin-bottom:10px';
  const close = h('button', { type: 'button', textContent: '✕', className: 'ghost', onclick: () => (r && !R.in ? ((R.cur = null), paint()) : dlg.close()) });
  top.append(close);
  const body = h('div');
  if (!r) {
    for (const x of cfg.rooms || []) {
      const live = [...(R.present[x.id] || [])];
      const row = h('button', { type: 'button', className: 'ghost', textContent: '🎙 ' + x.name + (live.length ? '  ·  в комнате: ' + live.length : '') });
      row.style.cssText = 'display:block;width:100%;text-align:left;margin:8px 0;padding:14px';
      row.onclick = () => { R.cur = x.id; paint(); };
      body.append(row);
    }
    if (!(cfg.rooms || []).length) body.append(h('p', { textContent: 'Комнат пока нет. Создайте первую и пригласите контакты: все, кто зайдёт, говорят друг с другом.' }));
    body.append(h('button', { type: 'button', className: 'accent', textContent: '＋ Новая комната', onclick: () => roomEdit(null) }));
    body.append(h('button', { type: 'button', className: 'ghost', textContent: 'Закрыть', onclick: () => dlg.close() }));
  } else {
    const joined = R.in === r.id;
    body.append(h('p', { textContent: 'Участники: ' + [cfg.name || 'Вы', ...r.members.map(nameOf)].join(', ') }));
    const tiles = h('div'); tiles.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:12px;margin:14px 0';
    for (const id of R.present[r.id] || []) {
      const t = h('div', {}); t.dataset.id = id; t.style.cssText = 'text-align:center;padding:8px;border-radius:14px;border:2px solid transparent';
      const a = h('div', { className: 'ava' }); a.style.margin = '0 auto 6px'; paintAva(a, id, id === myId ? cfg.name : nameOf(id), id === myId ? cfg.avatar : contacts[id]?.avatar);
      t.append(a, h('div', { textContent: id === myId ? cfg.name || 'Вы' : nameOf(id) }));
      if (id !== myId && R.peers[id]?.muted) t.append(h('small', { textContent: 'микрофон выключен' }));
      if (id !== myId && R.peers[id] && R.peers[id].pc.connectionState !== 'connected') t.append(h('small', { textContent: 'соединение…' }));
      tiles.append(t);
    }
    body.append(tiles);
    if (!tiles.children.length) body.append(h('p', { textContent: joined ? '' : 'Сейчас в комнате никого нет. Зайдите: приглашённые увидят, что вы здесь.' }));
    const bar = h('div'); bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin:12px 0';
    if (!joined) bar.append(h('button', { type: 'button', className: 'accent', textContent: 'Зайти в комнату', onclick: roomJoin }));
    else {
      bar.append(h('button', { type: 'button', className: R.muted ? 'accent' : 'ghost', textContent: R.muted ? '🎤 Включить микрофон' : '🎤 Выключить микрофон', onclick: () => { R.muted = !R.muted; roomApplyAudio(); } }));
      bar.append(h('button', { type: 'button', className: R.deaf ? 'accent' : 'ghost', textContent: R.deaf ? '🔇 Включить звук' : '🔈 Выключить звук', onclick: () => { R.deaf = !R.deaf; roomApplyAudio(); } }));
      bar.append(h('button', { type: 'button', className: 'ghost', textContent: R.speaker ? '📱 К уху' : '🔊 Громкая связь', onclick: () => { R.speaker = !R.speaker; droid.audioRoute(true, R.speaker); paint(); } }));
      bar.append(h('button', { type: 'button', className: 'bad', textContent: 'Выйти из комнаты', onclick: roomLeave }));
    }
    body.append(bar);
    const more = h('div'); more.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap';
    more.append(h('button', { type: 'button', className: 'ghost', textContent: 'Участники…', onclick: () => roomEdit(r) }));
    more.append(h('button', { type: 'button', className: 'ghost', textContent: 'Удалить комнату', onclick: roomDelete }));
    more.append(h('button', { type: 'button', className: 'ghost', textContent: '← Все комнаты', onclick: () => { R.cur = null; paint(); } }));
    body.append(more);
  }
  dlg.replaceChildren(top, body);
}
function openRooms() { document.body.classList.remove('adding'); if (!dlg.open) dlg.showModal(); paint(); }
dlg.oncancel = () => setTimeout(paint, 0);
dlg.addEventListener('close', paint);

function roomEdit(r) {
  const d = h('dialog', {}, h('h2', { textContent: r ? 'Участники комнаты' : 'Новая комната' }));
  const name = h('input', { maxLength: 40, value: r?.name || '', placeholder: 'Название' });
  const box = h('div'); box.style.cssText = 'max-height:40vh;overflow:auto;margin:10px 0';
  const list = Object.keys(contacts).filter(isContact);
  for (const id of list) { const c = h('input', { type: 'checkbox', value: id, checked: !!r?.members.includes(id) }); box.append(h('label', { className: 'check' }, c, ' ' + nameOf(id))); }
  if (!list.length) box.append(h('p', { textContent: 'Сначала добавьте контакты.' }));
  const ok = h('button', { type: 'button', className: 'accent', textContent: r ? 'Сохранить' : 'Создать' });
  const no = h('button', { type: 'button', className: 'ghost', textContent: 'Отмена', onclick: () => { d.close(); d.remove(); } });
  ok.onclick = () => {
    const nm = name.value.trim().slice(0, 40); if (!nm) return toast('Введите название');
    const members = [...box.querySelectorAll('input:checked')].map((c) => c.value).slice(0, ROOM_MAX - 1);
    const room = r || { id: newId(), name: nm, members: [] };
    room.name = nm; room.members = members;
    if (!r) (cfg.rooms ||= []).push(room);
    R.cur = room.id; save(); d.close(); d.remove(); for (const id of room.members) rsend(id, { t: 'rinv', rid: room.id, name: room.name, mem: [myId, ...room.members] });
    paint();
  };
  d.append(name, box, h('div', { className: 'actions' }, no, ok));
  document.body.append(d); d.showModal();
}
async function roomDelete() {
  const r = roomOf(R.cur); if (!r || !(await ask('Удалить комнату «' + r.name + '»?'))) return;
  if (R.in === r.id) roomLeave();
  cfg.rooms = cfg.rooms.filter((x) => x !== r); R.cur = null; save(); paint();
}

// ----- вход, выход, соединения -----
async function roomJoin() {
  const r = roomOf(R.cur); if (!r) return;
  if (call) return toast('Сначала завершите звонок');
  if (R.in) roomLeave();
  try { R.mic = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() }); } catch { return toast('Микрофон недоступен: разрешите его в настройках'); }
  R.in = r.id; (R.present[r.id] ||= new Set()).add(myId);
  R.mic.getAudioTracks()[0].enabled = !R.muted;
  R.ctx = new AudioContext(); roomWatch(myId, R.mic);
  droid.callState(true, false); droid.audioRoute(true, R.speaker); // служба связи остаётся, звук идёт как в звонке
  for (const id of r.members) rsend(id, { t: 'rjoin', rid: r.id, muted: R.muted });
  R.timers.push(setInterval(roomTick, 3000));
  paint();
}
function roomLeave() {
  const rid = R.in; if (!rid) return;
  for (const id of roomOf(rid)?.members || []) rsend(id, { t: 'rleave', rid });
  for (const id of Object.keys(R.peers)) closePeer(id);
  R.mic?.getTracks().forEach((t) => t.stop()); R.mic = null;
  R.timers.forEach(clearInterval); R.timers = []; R.ctx?.close(); R.ctx = null;
  R.present[rid]?.delete(myId); R.in = null;
  if (!call) { droid.callState(false, false); droid.audioRoute(false, false); }
  paint();
}
function closePeer(id) {
  const p = R.peers[id]; if (!p) return;
  p.pc.close(); p.audio?.remove(); p.stop?.(); delete R.peers[id];
  R.present[R.in]?.delete(id);
}
function roomTick() {
  const rid = R.in; if (!rid) return;
  for (const id of [...(R.present[rid] || [])]) if (id !== myId && !isOnline(id)) { closePeer(id); R.present[rid].delete(id); }
  paint();
}
function makePeer(id) {
  if (R.peers[id]) return R.peers[id];
  const pc = new RTCPeerConnection(iceConfig()), p = R.peers[id] = { pc, ice: [], muted: false };
  pc.addTrack(R.mic.getAudioTracks()[0], R.mic);
  pc.onicecandidate = (e) => { if (e.candidate) rsend(id, { t: 'rice', rid: R.in, c: e.candidate.toJSON() }); };
  pc.ontrack = (e) => {
    const a = h('audio', { autoplay: true }); a.srcObject = new MediaStream([e.track]); a.muted = R.deaf;
    document.body.append(a); a.style.display = 'none'; p.audio = a; a.play().catch(() => {}); roomWatch(id, a.srcObject);
  };
  pc.onconnectionstatechange = () => { paint(); if (pc.connectionState === 'failed') pc.restartIce(); };
  return p;
}
async function offerTo(id) {
  const p = makePeer(id);
  await p.pc.setLocalDescription();
  rsend(id, { t: 'rsdp', rid: R.in, desc: p.pc.localDescription.toJSON(), muted: R.muted });
}
async function onRoomMessage(id, d) {
  if (typeof d.rid !== 'string' || d.rid.length > 40) return;
  if (d.t === 'rinv') {
    if (!isContact(id) || typeof d.name !== 'string') return;
    let r = roomOf(d.rid);
    const mem = (Array.isArray(d.mem) ? d.mem : []).map(canon).filter((x) => x !== myId && isContact(x)).slice(0, ROOM_MAX - 1);
    if (!r) { r = { id: d.rid, name: d.name.slice(0, 40), members: [] }; (cfg.rooms ||= []).push(r); toast('Вас пригласили в комнату «' + r.name + '»'); notify('Голосовая комната', 'Вас пригласили в «' + r.name + '»', id); }
    if (!mem.includes(id)) mem.push(id);
    r.name = d.name.slice(0, 40); r.members = [...new Set(mem)].slice(0, ROOM_MAX - 1);
    save(); paint(); return;
  }
  const r = roomOf(d.rid); if (!r || !r.members.includes(id)) return;
  const set = (R.present[r.id] ||= new Set());
  if (d.t === 'rjoin' || d.t === 'rhere') {
    if (set.size >= ROOM_MAX && !set.has(id)) return;
    set.add(id);
    if (d.t === 'rjoin' && R.in === r.id) rsend(id, { t: 'rhere', rid: r.id, muted: R.muted });
    if (R.in === r.id) { const p = makePeer(id); p.muted = !!d.muted; if (myId < id) await offerTo(id); }
  } else if (d.t === 'rleave') {
    set.delete(id); if (R.in === r.id) closePeer(id);
  } else if (d.t === 'rmute') { if (R.peers[id]) R.peers[id].muted = !!d.muted; }
  else if (R.in === r.id && set.has(id)) {
    const p = makePeer(id);
    if (d.t === 'rsdp' && d.desc) {
      p.muted = !!d.muted;
      await p.pc.setRemoteDescription(d.desc);
      for (const c of p.ice.splice(0)) await p.pc.addIceCandidate(c).catch(() => {});
      if (d.desc.type === 'offer') { await p.pc.setLocalDescription(); rsend(id, { t: 'rsdp', rid: r.id, desc: p.pc.localDescription.toJSON(), muted: R.muted }); }
    } else if (d.t === 'rice' && d.c) {
      if (p.pc.remoteDescription) await p.pc.addIceCandidate(d.c).catch(() => {}); else p.ice.push(d.c);
    }
  }
  paint();
}
function roomApplyAudio() {
  const t = R.mic?.getAudioTracks()[0]; if (t) t.enabled = !R.muted;
  document.querySelectorAll('body > audio').forEach((a) => { a.muted = R.deaf; });
  if (R.in) for (const id of roomOf(R.in)?.members || []) rsend(id, { t: 'rmute', rid: R.in, muted: R.muted });
  paint();
}
function roomWatch(id, stream) { // подсветка говорящего
  if (!R.ctx) return;
  const an = R.ctx.createAnalyser(), buf = new Float32Array(512); an.fftSize = 512;
  R.ctx.createMediaStreamSource(stream).connect(an);
  const t = setInterval(() => {
    an.getFloatTimeDomainData(buf);
    const lvl = Math.sqrt(buf.reduce((n, v) => n + v * v, 0) / buf.length);
    const tile = dlg.querySelector(`[data-id="${id}"]`);
    if (tile) tile.style.borderColor = lvl > 0.02 && !(id === myId && R.muted) ? '#4caf50' : 'transparent';
  }, 150);
  R.timers.push(t);
  const p = R.peers[id]; if (p) p.stop = () => clearInterval(t);
}
// вход в комнаты — из листа «Новый чат»
(() => {
  const f = $('addForm'); if (!f) return;
  const b = h('button', { type: 'button', id: 'btnRooms', className: 'mycode', textContent: '🎙 Голосовые комнаты', onclick: openRooms });
  f.append(b);
})();
