'use strict';
const CHECKS = { sUnknown: 'unknownCalls', sAutoAnswer: 'autoAnswer', sFront: 'front', sAutoRec: 'autoRec', sRecSelf: 'recSelf', sPtt: 'ptt', sReceipts: 'receipts', sTyping: 'typing', sSpell: 'spell', sAutoFile: 'autoFile', sAutoReplyOn: 'autoReplyOn', sNoise: 'noise', sEcho: 'echo', sGain: 'gain', sMirror: 'mirror', sMirrorPeer: 'mirrorPeer', sBlur: 'blur', sNotify: 'notify', sRelay: 'relay', sBuiltin: 'builtin', sXenc: 'xenc' };
const VALUES = { sName: 'name', sLayout: 'layout', sEnter: 'enter', sLimit: 'limit', sAutoReply: 'autoReply', sMic: 'mic', sOut: 'out', sRingOut: 'ringOut', sCam: 'cam', sRes: 'res', sFps: 'fps', sScreenFps: 'screenFps', sCodec: 'codec', sTheme: 'theme', sZoom: 'zoom', sConn: 'conn', sServer: 'server', sTurn: 'turn', sTurnUser: 'turnUser', sTurnPass: 'turnPass', sMetered: 'metered' };
let draft = null, preview = null, meter = null;

function applyLook() {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  document.documentElement.dataset.theme = cfg.theme === 'system' ? (dark.matches ? 'dark' : 'light') : cfg.theme;
  native.zoom((Number(cfg.zoom) || 100) / 100);
  $('chatBg').style.backgroundImage = cfg.bg ? `url(${cfg.bg})` : '';
  $('chatBg').classList.toggle('blur', cfg.blur);
  $('text').spellcheck = cfg.spell;
}
matchMedia('(prefers-color-scheme: dark)').onchange = () => cfg && applyLook();

function shrink(file, max, square, quality) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const cv = document.createElement('canvas');
      const side = Math.min(img.width, img.height);
      const [sw, sh] = square ? [side, side] : [img.width, img.height];
      const k = Math.min(1, max / Math.max(sw, sh));
      cv.width = sw * k; cv.height = sh * k;
      cv.getContext('2d').drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url); res(cv.toDataURL('image/jpeg', quality));
    };
    img.onerror = rej; img.src = url;
  });
}
const dataUrl = (file) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(file); });

function stopProbes() {
  preview?.getTracks().forEach((t) => t.stop()); preview = null; $('sPreview').srcObject = null;
  if (meter) { clearInterval(meter.timer); meter.stream.getTracks().forEach((t) => t.stop()); meter.ac.close(); meter = null; }
  stopRing();
}
let probeRun = 0;
async function probe(tab) {
  const run = ++probeRun; stopProbes();
  try {
    if (tab === 'video') {
      const s = await navigator.mediaDevices.getUserMedia({ video: { deviceId: $('sCam').value ? { ideal: $('sCam').value } : undefined } });
      if (run !== probeRun || !$('settings').open) return s.getTracks().forEach((t) => t.stop());
      preview = s; $('sPreview').srcObject = s; $('sPreview').classList.toggle('nomirror', !$('sMirror').checked); $('sPreview').style.transform = $('sMirror').checked ? 'scaleX(-1)' : '';
    } else if (tab === 'audio') {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: $('sMic').value ? { ideal: $('sMic').value } : undefined } });
      if (run !== probeRun || !$('settings').open) return s.getTracks().forEach((t) => t.stop());
      const ac = new AudioContext(), an = ac.createAnalyser(), buf = new Float32Array(1024);
      an.fftSize = 1024; ac.createMediaStreamSource(s).connect(an);
      meter = { stream: s, ac, timer: setInterval(() => { an.getFloatTimeDomainData(buf); $('sMeter').value = Math.min(1, Math.sqrt(buf.reduce((n, v) => n + v * v, 0) / buf.length) * 6); }, 100) };
    }
  } catch { toast(tab === 'video' ? 'Камера недоступна' : 'Микрофон недоступен'); }
}
function showTab(name) {
  document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('sel', b.dataset.tab === name));
  document.querySelectorAll('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== name));
  if (name === 'diag') renderDiag();
  probe(name);
}
function renderDiag() {
  const lines = [$('netState').textContent, ...Object.keys(contacts).map((id) => `${nameOf(id)} (${id}): ${isOnline(id) ? 'подключён' : 'не в сети'}`)];
  $('diagState').replaceChildren(...lines.map((t) => { const p = document.createElement('p'); p.textContent = t; return p; }));
  $('diagLog').value = logs.join('\n'); $('diagLog').scrollTop = $('diagLog').scrollHeight;
}
function secState() {
  $('secState').textContent = hasPassword ? 'Данные зашифрованы вашим паролем. Он запрашивается при запуске.' : 'Пароль не задан. Данные защищены только учётной записью Windows.';
  $('secPass').textContent = hasPassword ? 'Сменить пароль' : 'Задать пароль';
  $('secNoPass').hidden = !hasPassword;
}
async function fillDevices() {
  const devs = await navigator.mediaDevices.enumerateDevices();
  for (const [el, kind, val] of [['sCam', 'videoinput', cfg.cam], ['sMic', 'audioinput', cfg.mic], ['sOut', 'audiooutput', cfg.out], ['sRingOut', 'audiooutput', cfg.ringOut]]) {
    $(el).replaceChildren(new Option('По умолчанию', ''), ...devs.filter((d) => d.kind === kind && d.deviceId && d.deviceId !== 'default').map((d, i) => new Option(d.label || `Устройство ${i + 1}`, d.deviceId)));
    $(el).value = val; if ($(el).selectedIndex < 0) $(el).value = '';
  }
}
async function openSettings() {
  draft = { avatar: cfg.avatar, bg: cfg.bg, ringtone: cfg.ringtone };
  $('sAutoUpd').checked = cfg.autoUpdate;
  await fillDevices();
  for (const [el, k] of Object.entries(CHECKS)) $(el).checked = cfg[k];
  { const all = Object.values(conns).flat().filter((c) => c.open), on = all.filter(xReady).length; $('xState').textContent = cfg.xenc ? `Сейчас защищено соединений: ${on} из ${all.length}` : 'Сейчас выключено'; }
  for (const [el, k] of Object.entries(VALUES)) $(el).value = cfg[k];
  const p = await native.prefs();
  $('sTray').checked = p.tray; $('sHw').checked = p.hwAccel; $('sAutostart').checked = p.autostart; $('sDir').textContent = p.downloadDir;
  $('sZoomVal').textContent = cfg.zoom; $('sRing').value = $('sBg').value = '';
  paintAva($('sAva'), myId, cfg.name, draft.avatar); $('sAva').className = 'ava';
  secState(); cacheState();
  $('settings').showModal(); showTab('profile');
}
const mbytes = (n) => (n < 1048576 ? Math.round(n / 1024) + ' КБ' : (n / 1048576).toFixed(1).replace('.', ',') + ' МБ');
async function cacheState() { $('cacheInfo').textContent = 'Занято сейчас: ' + mbytes((await native.cacheSize()) || 0); }
$('cacheClear').onclick = async () => {
  $('cacheClear').disabled = true; $('cacheInfo').textContent = 'Очищаю…';
  try {
    const r = await native.cacheClear();
    $('cacheInfo').textContent = 'Занято сейчас: ' + mbytes(r.size);
    toast('Кэш очищен, освобождено ' + mbytes(r.freed));
  } catch (e) { $('cacheInfo').textContent = 'Не удалось очистить кэш'; log('Кэш: ' + e.message); }
  $('cacheClear').disabled = false;
};
async function saveSettings() {
  const turn = $('sTurn').value.trim();
  if (turn) {
    try { new RTCPeerConnection({ iceServers: [{ urls: turn, username: $('sTurnUser').value || 'x', credential: $('sTurnPass').value || 'x' }] }).close(); }
    catch { return toast('Неверный адрес TURN. Пример: turn:example.com:3478'); }
  }
  const metered = $('sMetered').value.trim();
  if (metered && !meteredUrl(metered)) return toast('Metered: введите имя приложения и ключ через двоеточие, например myapp:AbCd… или ссылку из панели Metered');
  const conn = $('sConn').value.trim();
  if (conn && !parseConn(conn)) return toast('Строка подключения повреждена: скопируйте её целиком');
  const net = () => [cfg.conn, cfg.server, cfg.turn, cfg.turnUser, cfg.turnPass, cfg.relay, cfg.metered, cfg.builtin].join('|');
  const dev = () => [cfg.mic, cfg.cam, cfg.res, cfg.fps, cfg.noise, cfg.echo, cfg.gain].join('|');
  const before = net(), devBefore = dev(), xBefore = !!cfg.xenc;
  for (const [el, k] of Object.entries(CHECKS)) cfg[k] = $(el).checked;
  for (const [el, k] of Object.entries(VALUES)) cfg[k] = $(el).value.trim();
  cfg.turnPass = $('sTurnPass').value; cfg.zoom = Number(cfg.zoom); cfg.limit = Math.max(0, Math.min(2000, Number(cfg.limit) || 0));
  Object.assign(cfg, draft);
  save(); touchProfile();
  if (xBefore !== !!cfg.xenc) xApply();
  await native.setPrefs({ tray: $('sTray').checked, hwAccel: $('sHw').checked, autostart: $('sAutostart').checked });
  $('settings').close(); applyLook(); renderMe();
  Object.keys(contacts).forEach(hello);
  if (before !== net()) { endCall(true); await restartPeer(); }
  else if (devBefore !== dev()) await refreshDevices();
  else { applySinks(); applyMic(); tune(); layout(); }
}

async function newPassword(title) {
  const a = await ask(title + ' (не короче 6 знаков)', '', 'password');
  if (a === null) return null;
  if (a.length < 6) { toast('Слишком короткий пароль'); return null; }
  const b = await ask('Повторите пароль', '', 'password');
  if (b !== a) { if (b !== null) toast('Пароли не совпадают'); return null; }
  return a;
}
$('secPass').onclick = async () => {
  const p = await newPassword('Новый пароль'); if (!p) return;
  await native.setPassword(p, serialize()); hasPassword = true; secState(); toast('Пароль задан. Восстановить его нельзя — запомните');
};
$('secNoPass').onclick = async () => { if (await ask('Убрать пароль?')) { await native.setPassword('', serialize()); hasPassword = false; secState(); } };
$('secExport').onclick = async () => {
  const p = await newPassword('Пароль для файла копии');
  if (p && (await native.backupExport(p, serialize()))) toast('Копия сохранена');
};
$('secImport').onclick = async () => {
  const p = await ask('Пароль файла копии', '', 'password'); if (!p) return;
  const r = await native.backupImport(p);
  if (r.canceled) return;
  if (r.error) return toast('Неверный пароль или повреждённый файл');
  if (!(await ask('Заменить текущие данные данными из копии?'))) return;
  let data; try { data = JSON.parse(r.data); } catch { return toast('Повреждённый файл'); }
  endCall(true); clearTimeout(saveTimer); saveTimer = null;
  apply(data); native.save(serialize()); location.reload();
};
$('secWipe').onclick = async () => {
  if ((await ask('Напишите УДАЛИТЬ, чтобы стереть всё', '')) !== 'УДАЛИТЬ') return;
  endCall(true); clearTimeout(saveTimer); saveTimer = null; peer?.destroy();
  localStorage.clear(); await native.wipe(); location.reload();
};

document.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
$('btnSettings').onclick = openSettings;
$('sCancel').onclick = () => $('settings').close();
$('sSave').onclick = saveSettings;
$('settings').addEventListener('close', () => { probeRun++; stopProbes(); document.body.append($('toast')); });
$('sCam').onchange = () => probe('video'); $('sMirror').onchange = () => probe('video'); $('sMic').onchange = () => probe('audio');
$('sZoom').oninput = () => ($('sZoomVal').textContent = $('sZoom').value);
$('sAvaPick').onclick = () => $('sAvaFile').click();
$('sAvaFile').onchange = async () => { const f = $('sAvaFile').files[0]; $('sAvaFile').value = ''; if (!f) return; try { draft.avatar = await shrink(f, 128, true, 0.8); paintAva($('sAva'), myId, $('sName').value, draft.avatar); } catch { toast('Не удалось открыть картинку'); } };
$('sAvaDel').onclick = () => { draft.avatar = ''; paintAva($('sAva'), myId, $('sName').value, ''); };
$('sBg').onchange = async () => { const f = $('sBg').files[0]; if (!f) return; try { draft.bg = await shrink(f, 1600, false, 0.8); toast('Фон применится после сохранения'); } catch { toast('Не удалось открыть картинку'); } };
$('sBgDel').onclick = () => { draft.bg = ''; $('sBg').value = ''; toast('Фон уберётся после сохранения'); };
$('sRing').onchange = async () => { const f = $('sRing').files[0]; if (!f) return; if (f.size > 1.5 * 1048576) { $('sRing').value = ''; return toast('Файл больше 1,5 МБ'); } draft.ringtone = await dataUrl(f); };
$('sRingDel').onclick = () => { draft.ringtone = ''; $('sRing').value = ''; toast('Будет стандартный сигнал'); };
$('sRingTest').onclick = () => { ring(draft.ringtone || TONE); setTimeout(stopRing, 3000); };
$('sDirPick').onclick = async () => ($('sDir').textContent = await native.pickDir());
$('netTest').onclick = async () => {
  if ($('sConn').value.trim() !== cfg.conn) return ($('netResult').textContent = 'Сначала нажмите «Сохранить», затем проверьте.');
  $('netTest').disabled = true; $('netResult').textContent = 'Проверяю, это займёт до 15 секунд…';
  try { $('netResult').textContent = await testNetwork(); log($('netResult').textContent); }
  catch (e) { $('netResult').textContent = 'Ошибка проверки: ' + e.message; }
  $('netTest').disabled = false;
};
// ---------- обновление ----------
function showUpdate(r) {
  const has = !r.error && !r.none && r.newer;
  $('btnSettings').classList.toggle('has-update', !!has);
  $('updState').textContent = r.error ? r.error
    : r.none ? 'В репозитории пока нет ни одного выпуска (Release).'
    : !r.newer ? 'У вас последняя версия.'
    : !r.hasFile ? `Есть версия ${r.version}, но в выпуске нет файла VAV.exe.`
    : `Доступна версия ${r.version} (${Math.round(r.size / 1048576)} МБ).` + (r.canInstall ? '' : ' Скачайте VAV.exe на странице «Все версии».');
  $('updInstall').hidden = !(has && r.canInstall);
  $('updNotes').textContent = r.notes || ''; $('updNotes').hidden = !(has && r.notes);
}
let updTouched = false; // пользователь уже проверял сам: стартовая проверка не должна перебивать его результат
async function checkUpdate() {
  updTouched = true;
  $('updCheck').disabled = true; $('updState').textContent = 'Проверяю…';
  const r = await native.updateCheck();
  showUpdate(r); log('Обновление: ' + $('updState').textContent);
  $('updCheck').disabled = false;
  return r;
}
native.version().then((v) => ($('updCur').textContent = v));
let installing = false; // запоздавшее сообщение о ходе загрузки не должно затирать итог
native.onUpdateProgress((pct) => { if (!installing) return; $('updBar').value = pct; $('updState').textContent = `Скачиваю: ${pct}%`; });
$('updCheck').onclick = checkUpdate;
if ($('updRepo')) $('updRepo').onclick = () => native.updateOpen('repo'); // в Android-версии блока «Репозиторий» нет
if ($('updReleases')) $('updReleases').onclick = () => native.updateOpen('releases');
$('sAutoUpd').onchange = () => { cfg.autoUpdate = $('sAutoUpd').checked; save(); };
$('updInstall').onclick = async () => {
  if (call) return ($('updState').textContent = 'Сначала завершите звонок.');
  flush();
  $('updInstall').disabled = $('updCheck').disabled = true; $('updBar').hidden = false; $('updBar').value = 0;
  installing = true;
  const r = await native.updateInstall();
  installing = false;
  if (!r.error) return ($('updState').textContent = 'Перезапускаю программу…');
  $('updState').textContent = r.error; $('updBar').hidden = true;
  $('updInstall').disabled = $('updCheck').disabled = false;
};
// отчёт без личных данных: без кодов, имён, паролей и ключей
async function bugReport() {
  let ver = '?'; try { ver = await native.version(); } catch {}
  const head = ['VAV ' + ver, navigator.userAgent, 'экран ' + innerWidth + 'x' + innerHeight + ' @' + devicePixelRatio, 'связь: ' + ($('netState')?.textContent || '').replace('● ', ''), 'контактов: ' + Object.keys(contacts).length, 'ошибок за сеанс: ' + errorCount.n, ''];
  return head.concat(logs.map((l) => l.replace(/\b[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}\b/g, '****-****-****'))).join('\n');
}
$('diagCopy').textContent = 'Копировать отчёт об ошибках';
$('diagCopy').onclick = async () => { await navigator.clipboard.writeText(await bugReport()); toast('Отчёт скопирован — можно отправить разработчику'); };

// ---------- запуск ----------
function start(res) {
  let data = null;
  if (res.data) { try { data = JSON.parse(res.data); } catch {} }
  const migrated = !data;
  apply(data || legacy());
  hasPassword = !!res.hasPassword;
  if (migrated && native.save(serialize())) localStorage.clear();
  applyLook(); renderMe(); renderContacts(); startPeer();
  if (cfg.autoUpdate) setTimeout(async () => {
    if (updTouched) return;
    const r = await native.updateCheck();
    if (r.newer && !updTouched) { showUpdate(r); toast(`Доступна новая версия VAV ${r.version}: Настройки → Обновление`); }
  }, 8000);
}
(async () => {
  const res = await native.load();
  if (res.broken) {
    // не перезаписываем повреждённые данные
    $('empty').textContent = 'Файл данных повреждён или принадлежит другому пользователю Windows (data.bin в %APPDATA%\\VAV или %APPDATA%\\Pryamo).';
    return;
  }
  if (!res.locked) return start(res);
  const unlock = async () => {
    const r = await native.load($('lockPass').value);
    if (r.locked) return ($('lockErr').textContent = 'Неверный пароль');
    $('lock').close(); $('lockPass').value = ''; start(r);
  };
  $('lockOk').onclick = unlock;
  $('lockPass').onkeydown = (e) => e.key === 'Enter' && unlock();
  $('lock').oncancel = (e) => e.preventDefault();
  $('lockReset').onclick = async () => { if ((await ask('Напишите УДАЛИТЬ, чтобы стереть всё', '')) === 'УДАЛИТЬ') { await native.wipe(); localStorage.clear(); location.reload(); } };
  $('lock').showModal();
})();

// ---------- «Добавить фото» и «Изменить» ----------
async function setMyPhoto(file) {
  try { cfg.avatar = await shrink(file, 128, true, 0.8); save(); renderMe(); touchProfile(); toast('Фото профиля обновлено'); }
  catch { toast('Не удалось открыть картинку'); }
}
$('meAddPhoto').onclick = () => $('meAvaFile').click();
$('meAvaFile').onchange = () => { const f = $('meAvaFile').files[0]; $('meAvaFile').value = ''; if (f) setMyPhoto(f); };
function openProfileEdit() {
  if ($('settings').open) $('settings').close();
  $('peName').value = cfg.name || ''; $('peBio').value = cfg.bio || ''; $('peCity').value = cfg.city || ''; $('peBirth').value = cfg.birth || '';
  bringHere($('profEdit')); $('profEdit').showModal();
}
$('meEdit').onclick = openProfileEdit;
$('sProfEdit').onclick = openProfileEdit;
$('peNo').onclick = () => $('profEdit').close();
$('peYes').onclick = () => {
  cfg.name = $('peName').value.trim().slice(0, 40); cfg.bio = $('peBio').value.trim(); cfg.city = $('peCity').value.trim(); cfg.birth = $('peBirth').value.trim();
  save(); renderMe(); touchProfile(); $('profEdit').close(); toast('Профиль сохранён');
};
// профиль собеседника: информация и все его устройства
function peerProfileBody(id) {
  const x = contacts[id], box = document.createElement('div');
  const line = (t) => { const p = document.createElement('p'); p.textContent = t; box.append(p); };
  if (x.info?.bio) line(x.info.bio);
  if (x.info?.city) line('Город: ' + x.info.city);
  if (x.info?.birth) line('День рождения: ' + x.info.birth);
  if (x.acc) { const q = document.createElement('p'); q.style.whiteSpace = 'pre-wrap'; q.textContent = 'Код безопасности (сверьте с собеседником — у обоих он одинаковый):\n…'; box.append(q); xSafety(x.acc).then((s) => { q.textContent = 'Код безопасности (сверьте с собеседником — у обоих он одинаковый):\n' + s + (xReady(openConn(id)) ? '\n🔒 Дополнительное шифрование работает' : ''); }); }
  const h = document.createElement('h3'); h.textContent = 'Устройства'; box.append(h);
  for (const dev of devsOf(id)) {
    const info = (x.devs || []).find((d) => d.id === dev);
    line((info?.kind === 'phone' ? '📱 ' : info?.kind === 'pc' ? '💻 ' : '▫️ ') + (info?.label || 'Устройство') + (devConn(dev) ? ' · в сети' : ' · не в сети') + '\nключ: ' + dev);
  }
  box.querySelectorAll('p').forEach((p) => (p.style.whiteSpace = 'pre-wrap'));
  return box;
}
function openPeerProfile(id) {
  $('ppName').textContent = nameOf(id); $('ppBody').replaceChildren(peerProfileBody(id));
  bringHere($('peerProfile')); $('peerProfile').showModal();
}
$('ppClose').onclick = () => $('peerProfile').close();
$('peerName').style.cursor = 'pointer'; $('peerName').title = 'Профиль';
$('peerName').onclick = () => current && openPeerProfile(current);
