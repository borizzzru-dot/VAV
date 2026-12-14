// Обновление из выпусков (Releases) репозитория GitHub
const { app, ipcMain, net, shell } = require('electron');
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const REPO = 'borizzzru-dot/VAV';
const PAGE = `https://github.com/${REPO}`;
const API = `https://api.github.com/repos/${REPO}/releases/latest`;
const LIMIT = 500 * 1024 * 1024;

let latest = null, busy = false;

const nums = (v) => String(v).replace(/^[^\d]*/, '').split('.').map((n) => parseInt(n, 10) || 0);
function newer(a, b) {
  const x = nums(a), y = nums(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
// путь к самому VAV.exe (его задаёт portable-сборка)
const exePath = () => (process.platform === 'win32' && process.env.PORTABLE_EXECUTABLE_FILE) || '';

async function check() {
  const res = await net.fetch(API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store', signal: AbortSignal.timeout(15000) });
  const current = app.getVersion();
  if (res.status === 404) return { current, none: true };
  if (!res.ok) throw new Error(res.status === 403 || res.status === 429 ? 'GitHub временно ограничил запросы, попробуйте позже' : `GitHub ответил кодом ${res.status}`);
  const r = await res.json();
  const file = (r.assets || []).find((a) => a.name.toLowerCase() === 'vav.exe');
  latest = { version: String(r.tag_name || ''), file };
  return {
    current, version: latest.version.replace(/^v/i, ''), newer: newer(latest.version, current),
    notes: String(r.body || '').slice(0, 2000), size: file?.size || 0,
    hasFile: !!file, canInstall: !!file && !!exePath()
  };
}

async function download(to, progress) {
  const { browser_download_url: url, size, digest } = latest.file;
  if (!url.toLowerCase().startsWith(`${PAGE}/releases/download/`.toLowerCase())) throw new Error('Неожиданный адрес файла');
  const want = /^sha256:([0-9a-f]{64})$/i.exec(digest || '')?.[1]?.toLowerCase();
  if (!want) throw new Error('GitHub не сообщил контрольную сумму файла. Загрузите VAV.exe в выпуск заново');
  if (!(size > 0 && size <= LIMIT)) throw new Error('Неверный размер файла');
  const res = await net.fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Не удалось скачать (код ${res.status})`);
  const hash = crypto.createHash('sha256');
  const out = await fs.promises.open(to, 'w');
  let got = 0, shown = -1;
  try {
    for await (const chunk of res.body) {
      got += chunk.length;
      if (got > size) throw new Error('Файл больше заявленного');
      hash.update(chunk);
      await out.write(chunk);
      const pct = Math.floor((got / size) * 100);
      if (pct !== shown) progress((shown = pct));
    }
  } finally { await out.close(); }
  if (got !== size) throw new Error('Файл скачан не полностью');
  if (hash.digest('hex') !== want) throw new Error('Контрольная сумма не совпала, файл удалён');
}

// заменить exe можно только после выхода программы, поэтому это делает маленький пакетный файл.
// Пути передаются через переменные среды: так не страдают русские буквы и пробелы.
const SWAP = [
  '@echo off',
  'for /l %%i in (1,1,90) do (',
  '  move /y "%VAV_NEW%" "%VAV_OLD%" >nul 2>&1 && goto run',
  '  ping -n 2 127.0.0.1 >nul',
  ')',
  ':run',
  'start "" "%VAV_OLD%"',
  'del "%~f0"',
  ''
].join('\r\n');

async function install(sender) {
  const exe = exePath();
  if (!exe || !latest?.file || !newer(latest.version, app.getVersion())) throw new Error('Сначала проверьте обновления');
  const fresh = exe + '.new';
  try {
    await download(fresh, (pct) => { if (!sender.isDestroyed()) sender.send('upd-progress', pct); });
  } catch (e) {
    fs.rmSync(fresh, { force: true });
    if (['EPERM', 'EACCES', 'EROFS'].includes(e.code)) throw new Error('Нет прав на запись в папку с VAV.exe. Переместите программу, например, на рабочий стол');
    throw e;
  }
  const bat = path.join(app.getPath('temp'), `vav-update-${Date.now()}.cmd`);
  fs.writeFileSync(bat, SWAP);
  cp.spawn('cmd.exe', ['/d', '/c', bat], { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, VAV_NEW: fresh, VAV_OLD: exe } }).unref();
  setTimeout(() => app.quit(), 300);
}

module.exports = () => {
  ipcMain.handle('upd-version', () => app.getVersion());
  ipcMain.handle('upd-check', async () => {
    try { return await check(); } catch (e) {
      return { error: e.name === 'TimeoutError' || String(e.message).startsWith('net::') ? 'Нет связи с GitHub. Проверьте интернет' : e.message };
    }
  });
  ipcMain.handle('upd-install', async (e) => {
    if (busy) return { error: 'Обновление уже скачивается' };
    busy = true;
    try { await install(e.sender); return {}; } catch (err) { busy = false; return { error: err.message }; }
  });
  ipcMain.handle('upd-open', (_e, what) => shell.openExternal(what === 'releases' ? `${PAGE}/releases` : PAGE));
};
