'use strict';
const HEIGHTS = { 360: { w: 640, h: 360, cam: 500e3, screen: 1500e3 }, 720: { w: 1280, h: 720, cam: 1500e3, screen: 3500e3 }, 1080: { w: 1920, h: 1080, cam: 3000e3, screen: 7000e3 } };
let call = null, ringing = null;

// ---------- гудок ----------
function toneUrl() {
  const rate = 8000, n = rate * 1.6, b = new DataView(new ArrayBuffer(44 + n * 2));
  const str = (o, s) => [...s].forEach((ch, i) => b.setUint8(o + i, ch.charCodeAt(0)));
  str(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); str(36, 'data'); b.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, i < rate * 0.5 ? Math.sin((2 * Math.PI * (i < rate / 4 ? 660 : 880) * i) / rate) * 5000 : 0, true);
  return URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }));
}
const TONE = toneUrl(), ringer = new Audio();
function ring(src) {
  ringer.src = src || cfg.ringtone || TONE; ringer.loop = true;
  ringer.setSinkId(cfg.ringOut || '').catch(() => {}).finally(() => ringer.play().catch(() => {}));
}
const stopRing = () => { ringer.pause(); ringer.removeAttribute('src'); };

// ---------- устройства ----------
const camConstraints = () => { const q = HEIGHTS[cfg.res]; return { deviceId: cfg.cam ? { ideal: cfg.cam } : undefined, facingMode: 'user', width: { ideal: q.w }, height: { ideal: q.h }, frameRate: { ideal: Number(cfg.fps), max: Number(cfg.fps) } }; };
const micConstraints = () => ({ deviceId: cfg.mic ? { ideal: cfg.mic } : undefined, echoCancellation: cfg.echo, noiseSuppression: cfg.noise, autoGainControl: cfg.gain });
async function getCam() {
  try { return (await navigator.mediaDevices.getUserMedia({ video: camConstraints() })).getVideoTracks()[0]; }
  catch { toast('Камера недоступна'); return null; }
}
async function getMic() {
  try { return (await navigator.mediaDevices.getUserMedia({ audio: micConstraints() })).getAudioTracks()[0]; }
  catch { toast('Микрофон недоступен'); return null; }
}
function applySinks() { $('rOut').setSinkId?.(cfg.out || '').catch(() => {}); applyVolume(); }
const micEnabled = (c) => c.micOn && (!cfg.ptt || c.talking);
function applyMic() { if (call?.mic) call.mic.enabled = micEnabled(call); }

// ---------- начало и приём ----------
async function newCall(id, cid, caller, video) {
  const c = call = { id, cid, caller, pc: null, mic: null, cam: null, screen: null, sys: null, micOn: true, talking: false, remote: {}, ice: [], started: 0 };
  c.mic = await getMic();
  if (video) c.cam = await getCam();
  if (call !== c) { c.mic?.stop(); c.cam?.stop(); return null; }
  applyMic(); startAudio(); applySinks(); view.mine = view.remote = 'show'; openCallUI();
  return c;
}
async function startCall(video) {
  const id = current;
  if (call) return toast('Звонок уже идёт');
  if (!isOnline(id)) {
    // собеседник не в сети: будим его телефон и ждём до 30 с, потом звоним
    connect(id); wakeAll(id, 'call'); toast('Собеседник не в сети. Отправляю сигнал…');
    for (let i = 0; i < 10 && !isOnline(id); i++) { await new Promise((r) => setTimeout(r, 3000)); if (call || current !== id) return; connect(id); }
    if (!isOnline(id)) return toast('Собеседник не отвечает');
  }
  accept(id);
  const c = await newCall(id, newId(), true, video);
  if (!c) return;
  send(id, { t: 'invite', cid: c.cid, video });
  log('Исходящий вызов: ' + nameOf(id));
  $('callStatus').textContent = 'Вызов…';
  c.timeout = setTimeout(() => { if (call === c && !c.pc) endCall(true, 'Нет ответа'); }, 45000);
}
function onInvite(id, d) {
  if (call || ringing) return send(id, { t: 'busy', cid: d.cid });
  const x = ensureContact(id);
  if (x.pending && !cfg.unknownCalls) {
    send(id, { t: 'reject', cid: d.cid, reason: 'unknown' });
    addLog(id, { text: '📞 Звонок отклонён: нет в контактах' });
    return;
  }
  ringing = { id, cid: String(d.cid), video: !!d.video };
  log('Входящий вызов: ' + nameOf(id));
  $('ringTitle').textContent = nameOf(id);
  $('ringSub').textContent = (d.video ? 'Видеозвонок' : 'Аудиозвонок') + (x.pending ? ' • не в контактах, код ' + id : '');
  $('ringVoice').hidden = !d.video;
  $('ring').showModal(); ring();
  ringing.timeout = setTimeout(closeRing, 50000);
  native.attention(cfg.front ? 'front' : 'call');
  notify(nameOf(id), 'Входящий звонок');
  if (cfg.autoAnswer && !x.pending) answer(false);
}
function closeRing() { if (ringing) clearTimeout(ringing.timeout); stopRing(); ringing = null; if ($('ring').open) $('ring').close(); }
async function answer(withVideo) {
  const r = ringing; closeRing(); if (!r) return;
  accept(r.id); select(r.id);
  const c = await newCall(r.id, r.cid, false, r.video && withVideo);
  if (c) send(r.id, { t: 'accept', cid: r.cid });
}
function decline() { const r = ringing; closeRing(); if (r) send(r.id, { t: 'reject', cid: r.cid }); }

// ---------- соединение ----------
function preferCodec(pc) {
  const enc = !!call?.xmk; // покадровое шифрование работает с VP8 и VP9, H.264 и AV1 исключаем
  if (!cfg.codec && !enc) return;
  let all = RTCRtpReceiver.getCapabilities('video')?.codecs || [];
  const hit = (c) => !!cfg.codec && c.mimeType.toLowerCase() === 'video/' + cfg.codec.toLowerCase();
  if (cfg.codec && !all.some(hit) && !enc) return;
  if (enc) all = all.filter((c) => !/H264|AV1/i.test(c.mimeType));
  const sorted = [...all.filter(hit), ...all.filter((c) => !hit(c))];
  pc.getTransceivers().forEach((t, i) => { if (i === 1 || i === 2) { try { t.setCodecPreferences(sorted); } catch (e) { log('Кодек не применён: ' + e.name); } } });
}
function makePC(c) {
  const pc = c.pc = new RTCPeerConnection(cfg.xenc && xmCan() ? { ...iceConfig(), encodedInsertableStreams: true } : iceConfig());
  pc.onicecandidate = (e) => { if (e.candidate) send(c.id, { t: 'ice', cid: c.cid, c: e.candidate.toJSON() }); };
  pc.ontrack = (e) => {
    // порядок каналов: голос, камера, экран, звук компьютера
    const i = pc.getTransceivers().indexOf(e.transceiver);
    xmReceiver(c, e.transceiver, i);
    const el = [$('rVoice'), $('rCam'), $('rScreen'), $('rSystem')][i];
    if (el) { el.srcObject = new MediaStream([e.track]); el.play().catch(() => {}); if (i === 0 || i === 3) feedAudio(i === 0 ? 'voice' : 'sys', e.track); }
  };
  pc.onconnectionstatechange = () => {
    if (call !== c) return;
    const s = pc.connectionState;
    log('Звонок: ' + s);
    clearTimeout(c.lost);
    if (s === 'connected') {
      const first = !c.started;
      c.started ||= Date.now(); tune(); sendView(true); showSafety(c);
      if (first && cfg.autoRec) startRecording();
    } else if (s === 'disconnected' || s === 'failed') {
      $('callStatus').textContent = 'Восстанавливаю связь…';
      setTimeout(() => { if (call === c && pc.connectionState !== 'connected') restart(); }, s === 'failed' ? 0 : 3000);
      c.lost = setTimeout(() => endCall(true, 'Связь потеряна'), 40000);
    }
  };
  return pc;
}
const tracksOf = (c) => [c.mic, sendCam(c, c.cam), c.screen, c.sys];
async function restart() {
  const c = call;
  if (!c?.pc || !c.caller || c.pc.signalingState !== 'stable') return;
  c.pc.restartIce();
  await c.pc.setLocalDescription();
  send(c.id, { t: 'sdp', cid: c.cid, desc: c.pc.localDescription.toJSON(), xmk: c.xmk });
}
function onPeerOnline(id) { if (call?.id === id && call.caller && call.pc) restart(); }
async function onCallMessage(id, d) {
  if (d.t === 'invite') return onInvite(id, d);
  if (ringing && ringing.id === id && ringing.cid === d.cid && d.t === 'end') { closeRing(); addLog(id, { text: '📞 Пропущенный звонок' }); return; }
  const c = call;
  if (!c || c.id !== id || c.cid !== d.cid) return;
  if (d.t === 'accept' && c.caller && !c.pc) {
    clearTimeout(c.timeout);
    if (cfg.xenc && xmCan() && xReady(openConn(c.id))) c.xmk = xmNew(); // ключ звонка уходит только по зашифрованному каналу
    const pc = makePC(c);
    const out = tracksOf(c);
    ['audio', 'video', 'video', 'audio'].forEach((kind, i) => pc.addTransceiver(out[i] || kind, { direction: 'sendrecv' }));
    pc.getTransceivers().forEach((t, i) => xmSender(c, t, i));
    preferCodec(pc);
    await pc.setLocalDescription();
    send(c.id, { t: 'sdp', cid: c.cid, desc: pc.localDescription.toJSON(), xmk: c.xmk });
    sendState();
  } else if (d.t === 'sdp') {
    if (!c.caller && !c.xmk && typeof d.xmk === 'string' && d.xmk.length === 44 && cfg.xenc && xmCan() && xReady(openConn(c.id))) c.xmk = d.xmk;
    const pc = c.pc || makePC(c);
    await pc.setRemoteDescription(d.desc);
    if (d.desc.type === 'offer') {
      const tr = pc.getTransceivers();
      tr.forEach((t, i) => xmSender(c, t, i));
      const out = tracksOf(c);
      for (let i = 0; i < tr.length; i++) { tr[i].direction = 'sendrecv'; await tr[i].sender.replaceTrack(out[i]); }
      preferCodec(pc);
      await pc.setLocalDescription();
      send(c.id, { t: 'sdp', cid: c.cid, desc: pc.localDescription.toJSON() });
      sendState();
    }
    for (const x of c.ice.splice(0)) await pc.addIceCandidate(x).catch(() => {});
  } else if (d.t === 'ice') {
    if (c.pc?.remoteDescription) await c.pc.addIceCandidate(d.c).catch(() => {});
    else c.ice.push(d.c);
  } else if (d.t === 'state') { c.remote = { cam: !!d.cam, screen: !!d.screen, rec: !!d.rec }; layout(); }
  else if (d.t === 'view') {
    const ok = (v) => (['full', 'grid', 'thumb'].includes(v) ? v : 'full');
    c.peerView = { cam: ok(d.cam), screen: ok(d.screen) }; tune();
  }
  else if (d.t === 'end') endCall(false, 'Звонок завершён');
  else if (d.t === 'reject') endCall(false, d.reason === 'unknown' ? 'Собеседник ещё не добавил вас в контакты' : 'Собеседник отклонил вызов');
  else if (d.t === 'busy') endCall(false, 'Собеседник занят');
}
function sendState() { if (call) send(call.id, { t: 'state', cid: call.cid, cam: !!call.cam, screen: !!call.screen, rec: !!call.rec }); }
async function setTrack(i, track) { const c = call, s = c?.pc?.getTransceivers()[i]?.sender; if (s) await s.replaceTrack(i === 1 ? sendCam(c, track) : track); }
async function showSafety(c) {
  const fp = (d) => (d.sdp.match(/a=fingerprint:\S+ (\S+)/) || [])[1];
  const both = [fp(c.pc.localDescription), fp(c.pc.remoteDescription)].sort().join('|');
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(both)));
  $('safety').textContent = '🔒 ' + [...h.slice(0, 4)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase().replace(/(.{4})/, '$1 ');
}
function endCall(tell, reason) {
  const c = call; if (!c) return;
  stopRecording();
  call = null;
  if (tell) send(c.id, { t: 'end', cid: c.cid });
  clearTimeout(c.timeout); clearTimeout(c.lost);
  c.mirror?.stop(); c.mirror = null;
  [c.mic, c.cam, c.screen, c.sys].forEach((t) => t?.stop());
  setBar(false); floatPos.mine = floatPos.cam = floatPos.screen = null;
  spot = null; holdUntil = 0; sentView = '';
  c.pc?.close();
  closePops(); closeMenu(); stopAudio();
  if ($('picker').open) $('picker').close();
  ['rVoice', 'rCam', 'rScreen', 'rSystem', 'myCam'].forEach((e) => ($(e).srcObject = null));
  document.body.classList.remove('incall', 'calltalk', 'bottom', 'callmini');
  $('cMini').classList.remove('on'); $('cMini').querySelector('small').textContent = 'Свернуть'; $('miniInfo').textContent = '';
  $('chips').replaceChildren(); $('cChat').classList.remove('on'); $('cStats').classList.remove('on');
  $('call').hidden = true; $('safety').textContent = ''; $('stats').hidden = true;
  if (document.fullscreenElement) document.exitFullscreen();
  const sec = c.started ? Math.round((Date.now() - c.started) / 1000) : 0;
  log('Звонок окончен' + (reason ? ': ' + reason : ''));
  addLog(c.id, { out: c.caller, text: '📞 Звонок' + (sec ? `, ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : ' не состоялся') });
  if (reason) toast(reason);
}
function openCallUI() {
  document.body.classList.add('incall'); $('call').hidden = false;
  $('callTitle').textContent = nameOf(call.id); $('callStatus').textContent = 'Соединение…';
  layout();
}
// состояние окошка каждой камеры: show | min | pop | off
const view = { mine: 'show', remote: 'show' };
const camLabel = (who) => (who === 'mine' ? 'Моя камера' : 'Камера собеседника');
function layout() {
  const c = call; if (!c) return;
  const rs = c.remote.screen, rc = c.remote.cam;
  $('rScreenBox').hidden = !rs;
  // пока у собеседника нет видео, на его месте плитка с именем
  $('rCamBox').hidden = view.remote !== 'show' || (!rc && rs);
  $('rCam').style.visibility = rc ? '' : 'hidden';
  $('noVideo').hidden = rc; $('noVideo').textContent = nameOf(c.id);
  $('peerTag').textContent = nameOf(c.id);
  $('autoSpot').checked = cfg.autoSpot;
  if ($('myCam').srcObject?.getVideoTracks()[0] !== c.cam) $('myCam').srcObject = c.cam ? new MediaStream([c.cam]) : null;
  $('myCamBox').hidden = !c.cam || view.mine !== 'show';
  $('myCam').classList.toggle('nomirror', !cfg.mirror);
  const state = (id, on) => { $(id).classList.toggle('on', on); $(id).classList.toggle('off', !on); };
  state('cMic', !!c.mic && micEnabled(c)); state('cCam', !!c.cam);
  $('cScreen').classList.toggle('on', !!c.screen);
  $('cScreen').title = c.screen ? 'Остановить показ экрана' : 'Показать экран';
  $('sharing').hidden = !c.screen;
  $('recMine').hidden = !c.rec; $('recPeer').hidden = !c.remote.rec;
  $('cRec').classList.toggle('on', !!c.rec);
  $('chips').replaceChildren(...['remote', 'mine'].filter((who) => (who === 'mine' ? c.cam : rc) && view[who] !== 'show').map((who) =>
    button({ min: '▢ ', off: '🚫 ', pop: '⧉ ' }[view[who]] + camLabel(who) + ' — вернуть', () => setView(who, 'show'))));
  for (const who of ['mine', 'remote']) {
    if (view[who] !== 'pop') closePop(who);
    else if (who === 'mine' ? c.cam : rc) fillPop(who);
  }
  placeTiles(); sendView();
}
function setView(who, state) {
  view[who] = state;
  if (state === 'pop') openPop(who);
  layout();
}
document.querySelectorAll('.tools').forEach((bar) => {
  bar.addEventListener('pointerdown', (e) => e.stopPropagation());
  bar.querySelectorAll('button').forEach((b) => (b.onclick = () => {
    const who = bar.dataset.cam, act = b.dataset.act;
    if (who === 'mine' && act === 'off') return toggleCam(); // свою камеру отключаем совсем
    setView(who, act);
  }));
});
setInterval(() => {
  if (!call?.started || call.pc?.connectionState !== 'connected') return;
  const s = Math.floor((Date.now() - call.started) / 1000);
  $('callStatus').textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  $('miniInfo').textContent = nameOf(call.id) + ' · ' + $('callStatus').textContent;
}, 500);

// ---------- камера, микрофон, «нажми и говори» ----------
async function toggleCam() {
  const c = call; if (!c || c.busy) return;
  c.busy = true;
  view.mine = view.mine === 'pop' ? 'pop' : 'show';
  if (c.cam) { c.cam.stop(); c.cam = null; }
  else { const t = await getCam(); if (call !== c) return t?.stop(); c.cam = t; }
  await setTrack(1, c.cam); c.busy = false; tune(); sendState(); layout();
}
function toggleMic() { if (!call?.mic) return; call.micOn = !call.micOn; applyMic(); layout(); }
function talk(down) { if (!call) return; call.talking = down; applyMic(); layout(); }
const typingIn = (e) => e.target.matches?.('input, textarea, select') || document.querySelector('dialog[open]');
for (const type of ['keydown', 'keyup']) {
  window.addEventListener(type, (e) => {
    if (!call || !cfg.ptt || e.code !== 'Space' || typingIn(e)) return;
    e.preventDefault(); if (!e.repeat) talk(type === 'keydown');
  }, true);
}
window.addEventListener('blur', () => { if (call?.talking) talk(false); });
async function refreshDevices() {
  const c = call; if (!c) return;
  applySinks();
  const mic = await getMic(); if (call !== c) return mic?.stop();
  if (mic) { c.mic?.stop(); c.mic = mic; applyMic(); await setTrack(0, mic); }
  if (c.cam) { c.cam.stop(); c.cam = await getCam(); await setTrack(1, c.cam); }
  tune(); layout();
}

// ---------- показ экрана ----------
async function pickScreen() {
  if (!call) return;
  if (call.screen) return stopScreen();
  const list = await native.sources();
  if (!list.length) return toast('Не удалось получить список экранов, нажмите ещё раз');
  $('sources').replaceChildren(...list.map((s) => {
    const b = button(s.name, () => startScreen(s.id)), img = document.createElement('img');
    img.src = s.thumb; b.prepend(img);
    return b;
  }));
  $('sysAudio').parentElement.hidden = native.platform !== 'win32';
  $('picker').showModal();
}
async function startScreen(sourceId) {
  const c = call; $('picker').close(); if (!c) return;
  const fps = Number(cfg.screenFps), audio = $('sysAudio').checked;
  try {
    await native.choose(sourceId, audio);
    const st = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: fps, max: fps } }, audio });
    if (call !== c) return st.getTracks().forEach((t) => t.stop());
    c.screen = st.getVideoTracks()[0]; c.sys = st.getAudioTracks()[0] || null;
    c.screen.contentHint = 'detail'; c.screen.onended = () => stopScreen();
    if (!c.cam) { c.cam = await getCam(); await setTrack(1, c.cam); }
    await setTrack(2, c.screen); await setTrack(3, c.sys);
    tune(); sendState(); if (c.cam) setView('mine', 'pop'); layout();
  } catch (e) { log('Показ экрана: ' + e.name); toast('Не удалось начать показ экрана'); }
}
async function stopScreen() {
  const c = call; if (!c?.screen) return;
  c.screen.onended = null; c.screen.stop(); c.sys?.stop(); c.screen = c.sys = null;
  await setTrack(2, null); await setTrack(3, null);
  if (view.mine === 'pop') view.mine = 'show';
  sendState(); layout();
}

// ---------- запись и снимки ----------
function composer(c) {
  const canvas = document.createElement('canvas'); canvas.width = 1280; canvas.height = 720;
  const g = canvas.getContext('2d'), local = {};
  const localVideo = (key, track) => {
    if (!track) return null;
    if (local[key]?.track !== track) { const v = document.createElement('video'); v.muted = true; v.srcObject = new MediaStream([track]); v.play().catch(() => {}); local[key] = { track, v }; }
    return local[key].v;
  };
  const put = (v, x, y, w, h) => {
    if (!v?.videoWidth) return;
    const k = Math.min(w / v.videoWidth, h / v.videoHeight), dw = v.videoWidth * k, dh = v.videoHeight * k;
    g.drawImage(v, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  };
  const draw = () => {
    g.fillStyle = '#08090c'; g.fillRect(0, 0, 1280, 720);
    const rs = c.remote.screen ? $('rScreen') : null, ls = localVideo('screen', c.screen), rc = c.remote.cam ? $('rCam') : null;
    const main = rs || ls || rc;
    put(main, 0, 0, 1280, 720);
    if (rc && main !== rc) put(rc, 940, 525, 320, 180);
    if (cfg.recSelf) put(localVideo('cam', c.cam), 20, 525, 320, 180);
    if (!main) { g.fillStyle = '#8d93a6'; g.font = '36px sans-serif'; g.textAlign = 'center'; g.fillText(nameOf(c.id), 640, 360); }
  };
  return { canvas, draw };
}
const stamp = () => new Date().toLocaleString('sv').replace(/[: ]/g, '-');
async function startRecording() {
  const c = call; if (!c || c.rec || c.recStarting || !c.started) return c && !c.started && toast('Запись можно начать после соединения');
  c.recStarting = true;
  try {
    const file = await native.fileCreate('record', `call-${stamp()}.webm`);
    const { canvas, draw } = composer(c);
    const ac = new AudioContext(), dest = ac.createMediaStreamDestination(), sources = new Map();
    const rewire = () => {
      const tracks = [c.mic, c.sys, ...[$('rVoice'), $('rSystem')].flatMap((el) => el.srcObject?.getAudioTracks() || [])].filter((t) => t && t.readyState === 'live');
      for (const t of tracks) if (!sources.has(t)) { const s = ac.createMediaStreamSource(new MediaStream([t])); s.connect(dest); sources.set(t, s); }
    };
    rewire(); draw();
    const mr = new MediaRecorder(new MediaStream([...canvas.captureStream(25).getVideoTracks(), ...dest.stream.getAudioTracks()]), { mimeType: 'video/webm;codecs=vp8,opus', videoBitsPerSecond: 2.5e6 });
    let chain = Promise.resolve();
    mr.ondataavailable = (e) => { chain = chain.then(async () => native.fileWrite(file.h, await e.data.arrayBuffer())).catch(() => log('Ошибка записи на диск')); };
    const t1 = setInterval(draw, 40), t2 = setInterval(rewire, 1000);
    mr.onstop = () => { clearInterval(t1); clearInterval(t2); ac.close(); chain.then(() => native.fileClose(file.h)).then(() => { addLog(c.id, { text: '⏺ Запись разговора', path: file.path }); }); };
    if (call !== c) { clearInterval(t1); clearInterval(t2); ac.close(); return native.fileAbort(file.h); }
    mr.start(1000); c.rec = mr; sendState(); layout();
  } catch (e) { log('Запись: ' + e.message); toast('Не удалось начать запись'); }
  finally { c.recStarting = false; }
}
function stopRecording() {
  const c = call; if (!c?.rec) return;
  c.rec.stop(); c.rec = null; sendState(); layout();
}
async function snapshot() {
  const c = call; if (!c) return;
  const { canvas, draw } = composer({ ...c, screen: null, cam: null });
  draw();
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  const file = await native.fileCreate('shot', `shot-${stamp()}.png`);
  await native.fileWrite(file.h, await blob.arrayBuffer()); await native.fileClose(file.h);
  addLog(c.id, { text: '🖼 Снимок звонка', path: file.path, url: file.url, kind: 'image' });
  toast('Снимок сохранён');
}

// ---------- качество связи ----------
let prevStats = null;
async function updateStats() {
  if (!call?.pc || $('stats').hidden) return;
  const all = await call.pc.getStats(); let pair, rtp = { in: 0, out: 0, lost: 0, recv: 0 }, video = '', codec = '';
  all.forEach((r) => {
    if (r.type === 'transport' && r.selectedCandidatePairId) pair = all.get(r.selectedCandidatePairId);
    if (r.type === 'inbound-rtp') { rtp.in += r.bytesReceived; rtp.lost += r.packetsLost || 0; rtp.recv += r.packetsReceived; if (r.kind === 'video' && r.framesPerSecond) { video += `\nВходящее видео: ${r.frameWidth}×${r.frameHeight}, ${r.framesPerSecond} к/с`; codec = all.get(r.codecId)?.mimeType?.split('/')[1] || codec; } }
    if (r.type === 'outbound-rtp') rtp.out += r.bytesSent;
  });
  const now = Date.now(), dt = prevStats ? (now - prevStats.at) / 1000 : 0;
  const kbit = (k) => dt ? Math.max(0, Math.round(((rtp[k] - prevStats[k]) * 8) / dt / 1000)) : 0;
  const relay = pair && [all.get(pair.localCandidateId), all.get(pair.remoteCandidateId)].some((x) => x?.candidateType === 'relay');
  $('stats').textContent = `Путь: ${pair ? (relay ? 'через ретранслятор' : 'напрямую') : '—'}\nЗадержка: ${pair?.currentRoundTripTime !== undefined ? Math.round(pair.currentRoundTripTime * 1000) + ' мс' : '—'}\nПриём: ${kbit('in')} кбит/с\nОтдача: ${kbit('out')} кбит/с\nПотери: ${rtp.recv ? ((rtp.lost / (rtp.lost + rtp.recv)) * 100).toFixed(1) : 0}%${video}${codec ? '\nКодек: ' + codec : ''}`;
  prevStats = { ...rtp, at: now };
}
setInterval(updateStats, 2000);

// ---------- камеры в отдельных окнах ----------
const pops = {};
function openPop(who) {
  if (!pops[who] || pops[who].closed) pops[who] = window.open('about:blank', 'cam-' + who);
}
function fillPop(who) {
  const w = pops[who];
  if (!w || w.closed) return;
  const track = who === 'mine' ? call?.cam : $('rCam').srcObject?.getVideoTracks()[0];
  if (!track) return;
  const d = w.document;
  let v = d.querySelector('video');
  if (!v) {
    d.title = camLabel(who);
    d.body.style.cssText = 'margin:0;background:#000;overflow:hidden;-webkit-app-region:drag';
    v = d.createElement('video'); v.autoplay = v.muted = true;
    v.style.cssText = `width:100vw;height:100vh;object-fit:${who === 'mine' ? 'cover' : 'contain'}`;
    const x = d.createElement('button'); x.textContent = '✕'; x.title = 'Вернуть в главное окно';
    x.style.cssText = 'position:fixed;top:6px;right:6px;border:0;border-radius:8px;background:#000a;color:#fff;cursor:pointer;-webkit-app-region:no-drag';
    x.onclick = () => setView(who, 'show');
    d.body.append(v, x);
  }
  if (who === 'mine') v.style.transform = cfg.mirror ? 'scaleX(-1)' : '';
  if (v.srcObject?.getVideoTracks()[0] !== track) v.srcObject = new MediaStream([track]);
  v.play().catch(() => {});
}
function closePop(who) { const w = pops[who]; delete pops[who]; if (w && !w.closed) w.close(); }
function closePops() { closePop('mine'); closePop('remote'); }
window.addEventListener('beforeunload', closePops);
setInterval(() => { for (const who of ['mine', 'remote']) if (call && view[who] === 'pop' && (!pops[who] || pops[who].closed)) setView(who, 'show'); }, 800);

// ---------- громкость ----------
// Усиление идёт через WebAudio, а звук возвращается через локальное соединение,
// чтобы браузерное эхоподавление продолжало его «слышать».
let audio = null;
function startAudio() {
  stopAudio();
  const ac = new AudioContext(), comp = ac.createDynamicsCompressor(), dest = ac.createMediaStreamDestination();
  comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.2;
  comp.connect(dest);
  audio = { ac, comp, gain: { voice: ac.createGain(), sys: ac.createGain() }, src: {}, pcs: [] };
  audio.gain.voice.connect(comp); audio.gain.sys.connect(comp);
  ac.resume(); applyVolume(); loopback(audio, dest.stream);
}
async function loopback(a, stream) {
  const out = $('rOut'), direct = () => { if (audio === a) { out.srcObject = stream; out.play().catch(() => {}); } };
  try {
    const x = new RTCPeerConnection(), y = new RTCPeerConnection();
    a.pcs = [x, y];
    x.onicecandidate = (e) => e.candidate && y.addIceCandidate(e.candidate).catch(() => {});
    y.onicecandidate = (e) => e.candidate && x.addIceCandidate(e.candidate).catch(() => {});
    y.ontrack = (e) => { if (audio === a) { out.srcObject = new MediaStream([e.track]); out.play().catch(() => {}); } };
    stream.getTracks().forEach((t) => x.addTrack(t, stream));
    const offer = await x.createOffer(); await x.setLocalDescription(offer); await y.setRemoteDescription(offer);
    const answer = await y.createAnswer(); await y.setLocalDescription(answer); await x.setRemoteDescription(answer);
    setTimeout(() => { if (audio === a && y.connectionState !== 'connected') direct(); }, 3000);
  } catch { direct(); }
}
function feedAudio(kind, track) {
  if (!audio) return;
  audio.src[kind]?.disconnect();
  audio.src[kind] = audio.ac.createMediaStreamSource(new MediaStream([track]));
  audio.src[kind].connect(audio.gain[kind]);
  if (kind === 'voice') { audio.meter = audio.ac.createAnalyser(); audio.meter.fftSize = 1024; audio.src[kind].connect(audio.meter); }
}
function applyVolume() {
  if (!audio) return;
  const all = cfg.volAll / 100;
  audio.gain.voice.gain.value = all * (cfg.volVoice / 100);
  audio.gain.sys.gain.value = all * (cfg.volSys / 100);
}
function stopAudio() {
  if (!audio) return;
  audio.pcs.forEach((p) => p.close()); audio.ac.close(); audio = null; $('rOut').srcObject = null;
}
function volumeMenu(x, y) {
  const slider = (title, key, max) => {
    const l = document.createElement('label'), r = document.createElement('input'), t = document.createElement('span');
    r.type = 'range'; r.min = 0; r.max = max; r.step = 5; r.value = cfg[key];
    const show = () => (t.textContent = `${title}: ${cfg[key]}%`);
    r.oninput = () => { cfg[key] = Number(r.value); show(); applyVolume(); save(); };
    show(); l.append(t, r); return l;
  };
  openMenu(x, y, [slider('Общая громкость', 'volAll', 200), slider('Голос собеседника', 'volVoice', 500), slider('Звук демонстрации экрана и видео', 'volSys', 400)]);
}

// ---------- кнопки ----------
$('btnAudio').onclick = () => startCall(false);
$('btnVideo').onclick = () => startCall(true);
$('ringYes').onclick = () => answer(true); $('ringVoice').onclick = () => answer(false);
$('ringNo').onclick = decline; $('ring').oncancel = decline;
$('cMic').onclick = toggleMic; $('cCam').onclick = toggleCam; $('cScreen').onclick = pickScreen;
$('cVol').onclick = () => { const r = $('cVol').getBoundingClientRect(); volumeMenu(r.left - 100, r.top - 200); };
$('stage').addEventListener('contextmenu', (e) => { e.preventDefault(); volumeMenu(e.clientX, e.clientY); });
$('cRec').onclick = () => (call?.rec ? stopRecording() : startRecording());
$('cShot').onclick = snapshot;
$('cStats').onclick = () => { $('stats').hidden = !$('stats').hidden; $('cStats').classList.toggle('on', !$('stats').hidden); $('stats').textContent = 'Измеряю…'; prevStats = null; };
$('cChat').onclick = () => { if (!call) return; if (chatWin) { if (current !== call.id) select(call.id); return chatWin.focus(); } if (document.body.classList.contains('callmini')) return setMini(false); if (uiGet('videoonly')) { uiSet('videoonly', false); applyFrame(); } clearFresh(); select(call.id); $('cChat').classList.toggle('on', document.body.classList.toggle('calltalk')); document.body.classList.toggle('bottom', cfg.layout === 'bottom'); markRead(call.id); };
$('cFull').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : $('call').requestFullscreen());
$('cEnd').onclick = () => endCall(true);
$('pickCancel').onclick = () => $('picker').close();
