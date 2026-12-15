'use strict';
// ---------- голосовые комнаты ----------
// Комната — постоянное название и список участников из ваших контактов. Кто зашёл, тот слышит остальных:
// между каждой парой участников своё прямое соединение (до 6 человек), служебные сообщения идут по обычному каналу связи.
Object.assign(DEFAULTS, { rooms: [] });
const ROOM_MAX = 6;
const R = { cur: null, in: null, peers: {}, present: {}, mic: null, ctx: null, timers: [] };
const roomOf = (rid) => (cfg.rooms || []).find((r) => r.id === rid);
const isContact = (id) => !!contacts[id] && !contacts[id].pending;
const rsend = (id, m) => send(id, m);

// ----- окно комнаты в основной области -----
const rv = mk('section', { id: 'roomView', hidden: true }, `<header><div><b id="rvName"></b><small id="rvSub"></small></div><div class="actions"><button type="button" id="rvInvite" class="ghost">Участники</button><button type="button" id="rvDel" class="ghost">Удалить</button></div></header>
  <div id="rvBody"><div id="rvTiles"></div><p id="rvHint"></p></div>
  <div id="rvBar"><button type="button" id="rvJoin" class="accent">Зайти в комнату</button><button type="button" id="rvMic" class="ic" hidden>${ICONS.mic}</button><button type="button" id="rvDeaf" class="ic" hidden>${ICONS.head}</button><button type="button" id="rvLeave" class="danger" hidden>Выйти</button></div>
  <div id="rvAudio"></div>`);
document.querySelector('main').append(rv);
const dlg = mk('dialog', { id: 'roomDlg' }, `<h2 id="rdTitle">Комната</h2><label>Название<input id="rdName" maxlength="40"></label><div class="label">Участники (до ${ROOM_MAX - 1} из контактов)</div><div id="rdList"></div><div class="row"><button type="button" id="rdNo">Отмена</button><button type="button" id="rdYes" class="accent">Сохранить</button></div>`);
document.body.append(dlg);

function roomShow(on) {
  const view = on && LAY.mode === 'rooms';
  rv.hidden = !view;
  $('roomList').style.display = view ? '' : 'none';
  $('contacts').style.display = view ? 'none' : ''; $('addForm').style.display = view ? 'none' : '';
  if (view) { $('chat').hidden = true; $('empty').hidden = true; paintRooms(); paintRoom(); }
  else { $('chat').hidden = !current || !contacts[current]; $('empty').hidden = !!current && !!contacts[current]; }
}

function paintRooms() {
  const ul = $('roomList');
  ul.replaceChildren(...(cfg.rooms || []).map((r) => {
    const li = mk('li', { className: r.id === R.cur ? 'sel' : '' });
    const live = [...(R.present[r.id] || [])];
    li.append(mk('span', { className: 'hash' }, ICONS.rooms), mk('b', { textContent: r.name }));
    if (live.length) li.append(mk('span', { className: 'count', textContent: live.length }));
    li.onclick = () => { R.cur = r.id; paintRooms(); paintRoom(); };
    const sub = mk('div', { className: 'rl-mem' });
    for (const id of live) { const a = mk('span', { className: 'ava' }); paintAva(a, id, id === myId ? cfg.name : nameOf(id), id === myId ? cfg.avatar : contacts[id]?.avatar); sub.append(a, mk('i', { textContent: id === myId ? cfg.name || 'Вы' : nameOf(id) })); }
    const wrap = mk('li', { className: 'rl' }); wrap.append(li, ...(live.length ? [sub] : []));
    return wrap;
  }));
  if (!(cfg.rooms || []).length) ul.append(mk('p', { className: 'empty', textContent: 'Комнат пока нет. Нажмите «+», чтобы создать первую.' }));
}
function paintRoom() {
  const r = roomOf(R.cur);
  $('rvBody').hidden = $('rvBar').hidden = !r;
  rv.querySelector('header').style.visibility = r ? '' : 'hidden';
  if (!r) { $('rvHint').textContent = 'Выберите комнату слева или создайте новую'; $('rvHint').hidden = false; $('rvTiles').replaceChildren(); return; }
  const joined = R.in === r.id;
  $('rvName').textContent = r.name;
  $('rvSub').textContent = 'Участники: ' + [cfg.name || 'Вы', ...r.members.map(nameOf)].join(', ');
  $('rvJoin').hidden = joined; $('rvLeave').hidden = !joined; $('rvMic').hidden = $('rvDeaf').hidden = !joined;
  $('rvMic').classList.toggle('off', LAY.muted); $('rvDeaf').classList.toggle('off', LAY.deaf);
  const tiles = [];
  for (const id of R.present[r.id] || []) {
    const t = mk('div', { className: 'tile-p' }); t.dataset.id = id;
    const a = mk('div', { className: 'ava big' }); paintAva(a, id, id === myId ? cfg.name : nameOf(id), id === myId ? cfg.avatar : contacts[id]?.avatar);
    t.append(a, mk('b', { textContent: id === myId ? cfg.name || 'Вы' : nameOf(id) }));
    if (id !== myId && R.peers[id]?.muted) t.append(mk('small', { textContent: 'микрофон выключен' }));
    if (id !== myId && R.peers[id] && R.peers[id].pc.connectionState !== 'connected') t.append(mk('small', { textContent: 'соединение…' }));
    tiles.push(t);
  }
  $('rvTiles').replaceChildren(...tiles);
  $('rvHint').hidden = !!tiles.length || joined;
  $('rvHint').textContent = tiles.length ? '' : 'Сейчас в комнате никого нет. Зайдите, и приглашённые контакты увидят, что вы здесь.';
}

// ----- создание и участники -----
function roomEdit(r) {
  $('rdTitle').textContent = r ? 'Участники комнаты' : 'Новая комната';
  $('rdName').value = r?.name || '';
  const list = Object.keys(contacts).filter(isContact);
  $('rdList').replaceChildren(...(list.length ? list.map((id) => { const l = mk('label', { className: 'check' }); const c = mk('input', { type: 'checkbox' }); c.value = id; c.checked = !!r?.members.includes(id); l.append(c, ' ' + nameOf(id)); return l; }) : [mk('p', { textContent: 'Сначала добавьте собеседников в контакты.' })]));
  $('rdYes').onclick = () => {
    const name = $('rdName').value.trim().slice(0, 40); if (!name) return toast('Введите название');
    const members = [...$('rdList').querySelectorAll('input:checked')].map((c) => c.value).slice(0, ROOM_MAX - 1);
    const room = r || { id: newId(), name, members: [] };
    room.name = name; room.members = members;
    if (!r) (cfg.rooms ||= []).push(room);
    R.cur = room.id; save(); dlg.close(); inviteAll(room); paintRooms(); paintRoom();
  };
  $('rdNo').onclick = () => dlg.close();
  dlg.showModal();
}
const inviteMsg = (r) => ({ t: 'rinv', rid: r.id, name: r.name, mem: [myId, ...r.members] });
function inviteAll(r) { for (const id of r.members) rsend(id, inviteMsg(r)); }
$('roomNew').onclick = () => roomEdit(null);
$('rvInvite').onclick = () => roomEdit(roomOf(R.cur));
$('rvDel').onclick = async () => {
  const r = roomOf(R.cur); if (!r || !(await ask('Удалить комнату «' + r.name + '»?'))) return;
  if (R.in === r.id) roomLeave();
  cfg.rooms = cfg.rooms.filter((x) => x !== r); R.cur = cfg.rooms[0]?.id || null; save(); paintRooms(); paintRoom();
};

// ----- вход, выход, соединения -----
async function roomJoin() {
  const r = roomOf(R.cur); if (!r) return;
  if (call) return toast('Сначала завершите звонок');
  if (R.in) roomLeave();
  try { R.mic = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() }); } catch { return toast('Микрофон недоступен'); }
  R.in = r.id; (R.present[r.id] ||= new Set()).add(myId);
  R.mic.getAudioTracks()[0].enabled = !LAY.muted;
  R.ctx = new AudioContext(); roomWatch(myId, R.mic);
  for (const id of r.members) rsend(id, { t: 'rjoin', rid: r.id, muted: LAY.muted });
  R.timers.push(setInterval(roomTick, 3000));
  paintRooms(); paintRoom();
}
function roomLeave() {
  const rid = R.in; if (!rid) return;
  for (const id of roomOf(rid)?.members || []) rsend(id, { t: 'rleave', rid });
  for (const id of Object.keys(R.peers)) closePeer(id);
  R.mic?.getTracks().forEach((t) => t.stop()); R.mic = null;
  R.timers.forEach(clearInterval); R.timers = []; R.ctx?.close(); R.ctx = null;
  R.present[rid]?.delete(myId); R.in = null;
  paintRooms(); paintRoom();
}
function closePeer(id) {
  const p = R.peers[id]; if (!p) return;
  p.pc.close(); p.audio?.remove(); p.stop?.(); delete R.peers[id];
  R.present[R.in]?.delete(id);
}
function roomTick() { // кто пропал со связи — выходит из комнаты
  const rid = R.in; if (!rid) return;
  for (const id of [...(R.present[rid] || [])]) if (id !== myId && !isOnline(id)) { closePeer(id); R.present[rid].delete(id); }
  paintRooms(); paintRoom();
}
function makePeer(id) {
  if (R.peers[id]) return R.peers[id];
  const pc = new RTCPeerConnection(iceConfig()), p = R.peers[id] = { pc, ice: [], muted: false };
  const track = R.mic.getAudioTracks()[0];
  pc.addTrack(track, R.mic);
  pc.onicecandidate = (e) => { if (e.candidate) rsend(id, { t: 'rice', rid: R.in, c: e.candidate.toJSON() }); };
  pc.ontrack = (e) => {
    const a = mk('audio', { autoplay: true }); a.srcObject = new MediaStream([e.track]); a.muted = LAY.deaf;
    a.setSinkId?.(cfg.out || '').catch(() => {});
    $('rvAudio').append(a); p.audio = a; a.play().catch(() => {}); roomWatch(id, a.srcObject);
  };
  pc.onconnectionstatechange = () => { paintRoom(); if (pc.connectionState === 'failed') pc.restartIce(); };
  return p;
}
async function offerTo(id) {
  const p = makePeer(id);
  await p.pc.setLocalDescription();
  rsend(id, { t: 'rsdp', rid: R.in, desc: p.pc.localDescription.toJSON(), muted: LAY.muted });
}
async function onRoomMessage(id, d) {
  if (typeof d.rid !== 'string' || d.rid.length > 40) return;
  if (d.t === 'rinv') {
    if (!isContact(id) || typeof d.name !== 'string') return;
    let r = roomOf(d.rid);
    const mem = (Array.isArray(d.mem) ? d.mem : []).map(canon).filter((x) => x !== myId && isContact(x)).slice(0, ROOM_MAX - 1);
    if (!r) { r = { id: d.rid, name: d.name.slice(0, 40), members: [] }; (cfg.rooms ||= []).push(r); toast('Вас пригласили в комнату «' + r.name + '»'); }
    if (!mem.includes(id)) mem.push(id);
    r.name = d.name.slice(0, 40); r.members = [...new Set(mem)].slice(0, ROOM_MAX - 1);
    save(); paintRooms(); paintRoom(); return;
  }
  const r = roomOf(d.rid); if (!r || !r.members.includes(id)) return;
  const set = (R.present[r.id] ||= new Set());
  if (d.t === 'rjoin' || d.t === 'rhere') {
    if (set.size >= ROOM_MAX && !set.has(id)) return;
    set.add(id);
    if (d.t === 'rjoin' && R.in === r.id) rsend(id, { t: 'rhere', rid: r.id, muted: LAY.muted });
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
      if (d.desc.type === 'offer') { await p.pc.setLocalDescription(); rsend(id, { t: 'rsdp', rid: r.id, desc: p.pc.localDescription.toJSON(), muted: LAY.muted }); }
    } else if (d.t === 'rice' && d.c) {
      if (p.pc.remoteDescription) await p.pc.addIceCandidate(d.c).catch(() => {}); else p.ice.push(d.c);
    }
  }
  paintRooms(); paintRoom();
}

// ----- звук -----
function roomApplyAudio() {
  const t = R.mic?.getAudioTracks()[0]; if (t) t.enabled = !LAY.muted;
  document.querySelectorAll('#rvAudio audio').forEach((a) => { a.muted = LAY.deaf; });
  if (R.in) for (const id of roomOf(R.in)?.members || []) rsend(id, { t: 'rmute', rid: R.in, muted: LAY.muted });
  paintRoom();
}
function roomWatch(id, stream) { // подсветка говорящего
  if (!R.ctx) return;
  const an = R.ctx.createAnalyser(), buf = new Float32Array(512); an.fftSize = 512;
  R.ctx.createMediaStreamSource(stream).connect(an);
  const t = setInterval(() => {
    an.getFloatTimeDomainData(buf);
    const lvl = Math.sqrt(buf.reduce((n, v) => n + v * v, 0) / buf.length);
    document.querySelector(`#rvTiles [data-id="${id}"]`)?.classList.toggle('speak', lvl > 0.02 && !(id === myId && LAY.muted));
  }, 150);
  R.timers.push(t);
  const p = R.peers[id]; if (p) p.stop = () => clearInterval(t);
}
$('rvJoin').onclick = roomJoin; $('rvLeave').onclick = roomLeave;
$('rvMic').onclick = () => $('upMic').click(); $('rvDeaf').onclick = () => $('upDeaf').click();
window.addEventListener('beforeunload', () => R.in && roomLeave());
setMode(LAY.mode); // применить скрытие списка комнат
