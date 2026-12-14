'use strict';
// ---------- вложения: миниатюры, плитки и полноэкранный просмотр ----------
const THUMB = 200;
const extOf = (name) => (/\.([a-z0-9]{1,8})$/i.exec(name || '')?.[1] || '').toLowerCase();
const TEXT_EXT = ['txt', 'log', 'md', 'csv', 'tsv', 'json', 'xml', 'html', 'htm', 'ini', 'cfg', 'conf', 'js', 'ts', 'py', 'css', 'yml', 'yaml', 'sh', 'bat', 'ps1', 'sql', 'srt'];
const clock = (s) => (s > 0 && isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '');
const goodThumb = (t) => typeof t === 'string' && t.length < 80000 && /^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(t);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

function shrinkToThumb(source, w, h) {
  const k = Math.min(1, THUMB / Math.max(w, h)), c = el('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.7);
}
// уменьшенная копия картинки или кадр из начала видео (и его длительность)
async function makeThumb(file, kind) {
  if (kind === 'image') {
    try { const bmp = await createImageBitmap(file); const thumb = shrinkToThumb(bmp, bmp.width, bmp.height); bmp.close(); return { thumb }; }
    catch { return {}; }
  }
  if (kind !== 'video') return {};
  const url = URL.createObjectURL(file), v = el('video');
  v.muted = true; v.preload = 'auto';
  const wait = (name) => new Promise((ok, no) => { const t = setTimeout(no, 5000); v.addEventListener(name, () => { clearTimeout(t); ok(); }, { once: true }); v.addEventListener('error', no, { once: true }); });
  const out = {};
  try {
    const loaded = wait('loadeddata'); v.src = url; await loaded;
    if (isFinite(v.duration)) out.dur = v.duration;
    if (v.duration > 0.2) { const seeked = wait('seeked'); v.currentTime = 0.1; await seeked; }
    if (v.videoWidth) out.thumb = shrinkToThumb(v, v.videoWidth, v.videoHeight);
  } catch {}
  v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url);
  return out;
}

// запоминаем, где лежит отправленный файл, чтобы открыть его и после перезапуска
async function keepSent(entry, file, save_) {
  let at = await native.pathOf(file);
  if (!at) { // снимок из буфера, голосовое: копия в папке «Отправленные»
    const r = await native.fileCreate('sent', file.name);
    for (let i = 0; i < file.size; i += 4 << 20) await native.fileWrite(r.h, await file.slice(i, i + (4 << 20)).arrayBuffer());
    await native.fileClose(r.h); at = r;
  }
  entry.path = at.path; entry.url = at.url; save_();
}

// ---------- лента ----------
const progressText = (m) => (m.out ? (m.pct === undefined ? '' : `отправляется… ${m.pct}%`)
  : m.offer ? 'нажмите, чтобы загрузить' : m.xfer ? `загружается… ${m.pct || 0}%` : '');
function showProgress(id, m) {
  if (current !== id) return;
  const p = $('messages').querySelector(`[data-mid="${CSS.escape(m.mid)}"] .prog`);
  if (p) { p.textContent = progressText(m); p.hidden = !p.textContent; }
}
function attachmentTile(id, m, onload) {
  if (!m.fname || m.kind === 'audio') return null;
  const kind = m.kind || kindOf(m.fname), media = kind === 'image' || kind === 'video';
  const box = el('div', 'att ' + (media ? 'media' : 'doc'));
  box.title = 'Открыть';
  if (media) {
    const src = (kind === 'image' && m.url) || m.thumb;
    if (src) { const img = el('img'); img.src = src; img.alt = m.fname; img.onload = onload; img.onerror = () => { if (m.thumb && img.src !== m.thumb) img.src = m.thumb; }; box.append(img); }
    else box.append(el('span', 'blank', kind === 'video' ? 'Видео' : 'Фото'));
    if (kind === 'video') { box.append(el('span', 'play', '▶')); if (m.dur) box.append(el('span', 'dur', clock(m.dur))); }
  } else {
    const info = el('span', 'fmeta');
    info.append(el('b', '', m.fname), el('small', '', m.size === undefined ? '' : size(m.size)));
    box.append(el('span', 'ftype t-' + (extOf(m.fname) === 'pdf' ? 'pdf' : TEXT_EXT.includes(extOf(m.fname)) ? 'txt' : 'other'), extOf(m.fname).slice(0, 4) || '?'), info);
  }
  const p = el('span', 'prog', progressText(m)); p.hidden = !p.textContent; box.append(p);
  box.onclick = () => openViewer(id, m);
  return box;
}

// ---------- просмотрщик ----------
let view_ = null; // { id, mid, urls: [] }
const viewable = (id) => (contacts[id]?.log || []).filter((m) => m.fname && m.kind !== 'audio' && (m.path || m.url || m.offer || m.xfer));
const viewed = () => view_ && viewable(view_.id).find((m) => m.mid === view_.mid);
function openViewer(id, m) {
  if (!m.mid) return;
  view_ = { id, mid: m.mid, urls: [] };
  bringHere($('viewer'));
  if (!$('viewer').open) $('viewer').showModal();
  // незагруженный файл начинаем принимать, после окончания он откроется здесь же
  if (!m.out && m.offer && incoming[id + m.offer]) acceptFile(id, m.offer);
  drawViewer();
}
function stepViewer(d) {
  if (!view_) return;
  const list = viewable(view_.id), i = list.findIndex((m) => m.mid === view_.mid), next = list[i + d];
  if (next) openViewer(view_.id, next);
}
function clearViewer() {
  view_?.urls.forEach((u) => URL.revokeObjectURL(u)); if (view_) view_.urls = [];
  const v = $('vBody').querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
  $('vBody').replaceChildren();
}
async function fileBlob(m, type) {
  const file = sentFiles[m.mid];
  const bytes = file ? await file.arrayBuffer() : m.path && (await native.fileRead(m.path));
  return bytes ? new Blob([bytes], { type }) : null;
}
async function download(m) {
  const blob = await fileBlob(m, 'application/octet-stream');
  if (!blob) return toast('Файл перемещён или удалён');
  const a = el('a'); a.href = URL.createObjectURL(blob); a.download = m.fname; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function drawViewer() {
  const m = viewed(), state = view_;
  if (!m) return $('viewer').close();
  clearViewer();
  const list = viewable(state.id), i = list.findIndex((x) => x.mid === m.mid);
  const kind = m.kind || kindOf(m.fname), ready = !!(m.out ? m.url || m.path : m.path && !m.xfer);
  state.drawn = ready;
  // убранный PDF уносил с собой клавиатуру — возвращаем её окну
  $('viewer').ownerDocument.defaultView.focus(); $('vClose').focus();
  $('vName').textContent = m.fname + (m.size === undefined ? '' : ' · ' + size(m.size)) + (list.length > 1 ? `  (${i + 1} из ${list.length})` : '');
  $('vPrev').hidden = i <= 0; $('vNext').hidden = i >= list.length - 1;
  $('vSave').hidden = $('vShow').hidden = !ready;
  const body = $('vBody'), note = (text, button_) => { const b = el('div', 'vnote'); b.append(el('p', '', text)); if (button_) b.append(button('Скачать', () => download(m))); body.replaceChildren(b); };
  if (!ready) {
    if (m.thumb) { const img = el('img', 'wait'); img.src = m.thumb; body.append(img); }
    body.append(el('p', 'vprog', m.xfer || m.offer ? progressText(m) || 'загружается…' : 'Файл ещё не получен. Он придёт, когда собеседник будет в сети.'));
    return;
  }
  if (kind === 'image') {
    const img = el('img', 'zoom'); img.draggable = false; img.src = m.url; body.append(img); zoomable(img);
    img.onerror = () => note('Не удалось открыть картинку', true);
  } else if (kind === 'video') {
    const v = el('video'); v.controls = true; v.autoplay = true; v.src = m.url; body.append(v);
    v.onerror = () => { if (v.isConnected && v.getAttribute('src')) note('Этот формат видео здесь не проигрывается', true); };
  } else if (extOf(m.fname) === 'pdf' && (m.size || 0) < 200e6) {
    // тип задаётся принудительно: чужой файл не должен выполниться как веб-страница
    const blob = await fileBlob(m, 'application/pdf');
    if (view_ !== state || state.mid !== m.mid) return;
    if (!blob) return note('Файл перемещён или удалён');
    const f = el('iframe'); f.src = URL.createObjectURL(blob); state.urls.push(f.src); body.append(f);
  } else if (TEXT_EXT.includes(extOf(m.fname)) && (m.size || 0) < 2e6) {
    const blob = await fileBlob(m, 'text/plain');
    if (view_ !== state || state.mid !== m.mid) return;
    if (!blob) return note('Файл перемещён или удалён');
    const bytes = await blob.arrayBuffer();
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { text = new TextDecoder('windows-1251').decode(bytes); }
    if (view_ === state && state.mid === m.mid) body.replaceChildren(el('pre', '', text));
  } else note('Для этого файла нет предпросмотра.', true);
}
// вызывается при изменениях в переписке: например, файл догрузился
function viewerRefresh(id) {
  if (!view_ || view_.id !== id) return;
  const m = viewed();
  if (!m) return $('viewer').close();
  if (!view_.drawn && !m.out && m.path && !m.xfer) return drawViewer();
  if (!view_.drawn) { const p = $('vBody').querySelector('.vprog'); if (p && progressText(m)) p.textContent = progressText(m); }
}

// колесо и двойной щелчок — масштаб, мышью — перетаскивание, свайп — листание
function zoomable(img) {
  let k = 1, x = 0, y = 0, from = null, moved = false;
  const apply_ = () => { img.style.transform = `translate(${x}px,${y}px) scale(${k})`; img.classList.toggle('zoomed', k > 1); };
  const zoom = (next, cx, cy) => {
    next = Math.min(8, Math.max(1, next));
    const r = img.getBoundingClientRect(), dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
    x -= dx * (next / k - 1); y -= dy * (next / k - 1); k = next;
    if (k === 1) x = y = 0;
    apply_();
  };
  img.onwheel = (e) => { e.preventDefault(); zoom(k * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX, e.clientY); };
  img.ondblclick = (e) => zoom(k > 1 ? 1 : 2.5, e.clientX, e.clientY);
  img.onpointerdown = (e) => { from = { px: e.clientX, py: e.clientY, x, y }; moved = false; img.setPointerCapture(e.pointerId); };
  img.onpointermove = (e) => {
    if (!from) return;
    moved ||= Math.abs(e.clientX - from.px) + Math.abs(e.clientY - from.py) > 4;
    if (k > 1) { x = from.x + e.clientX - from.px; y = from.y + e.clientY - from.py; apply_(); }
  };
  img.onpointerup = (e) => {
    if (from && k === 1 && moved && Math.abs(e.clientX - from.px) > 60) stepViewer(e.clientX < from.px ? 1 : -1);
    from = null;
  };
}

$('vClose').onclick = () => $('viewer').close();
$('vPrev').onclick = () => stepViewer(-1);
$('vNext').onclick = () => stepViewer(1);
$('vSave').onclick = () => { const m = viewed(); if (m) download(m); };
$('vShow').onclick = async () => { const m = viewed(); if (m && !(await native.fileShow(m.path))) toast('Файл перемещён или удалён'); };
// щелчок по тёмному фону закрывает просмотр
let downOnBg = false;
const isBg = (t) => t === $('viewer') || t === $('vBody') || t.classList.contains('vmain');
$('viewer').addEventListener('pointerdown', (e) => (downOnBg = isBg(e.target)));
$('viewer').addEventListener('click', (e) => { if (downOnBg && isBg(e.target)) $('viewer').close(); });
// слушаем всё окно: после просмотра PDF фокус может оказаться вне диалога
function viewerKeys(e) {
  if (!$('viewer').open) return;
  if (e.key === 'Escape') { e.preventDefault(); return $('viewer').close(); }
  if (e.target.tagName === 'VIDEO') return; // у плеера стрелки перематывают
  if (e.key === 'ArrowLeft') stepViewer(-1);
  if (e.key === 'ArrowRight') stepViewer(1);
}
window.addEventListener('keydown', viewerKeys);
$('viewer').addEventListener('close', () => { clearViewer(); view_ = null; $('viewer').ownerDocument.body.append($('toast')); });
