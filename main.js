const { app, BrowserWindow, ipcMain, session, desktopCapturer, shell, dialog, safeStorage, Tray, Menu, clipboard, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const updater = require('./updater');

// данные прежней версии («Прямо») остаются на месте и используются дальше
const oldData = path.join(app.getPath('appData'), 'Pryamo');
if (!app.commandLine.hasSwitch('user-data-dir') && fs.existsSync(path.join(oldData, 'data.bin'))) app.setPath('userData', oldData);

const userFile = (n) => path.join(app.getPath('userData'), n);
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
function writeAtomic(f, text) { fs.writeFileSync(f + '.tmp', text); fs.renameSync(f + '.tmp', f); }

// настройки, нужные до открытия окна
const prefs = Object.assign({ tray: true, hwAccel: true, autostart: false, downloadDir: '' }, readJson(userFile('prefs.json'), {}));
if (!prefs.hwAccel) app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (!app.requestSingleInstanceLock()) app.exit(0);

let win, tray, chosen = null, quitting = false;

// ---------- хранилище с шифрованием ----------
let key = null; // { key, salt } если задан пароль
const derive = (pass, salt) => crypto.scryptSync(pass, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
function seal(text, k, salt) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv);
  const data = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return { mode: 'pass', salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
}
function unseal(box, k) {
  const b = (x) => Buffer.from(x, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', k, b(box.iv)); d.setAuthTag(b(box.tag));
  return Buffer.concat([d.update(b(box.data)), d.final()]).toString('utf8');
}
function storeSave(text) {
  let box;
  if (key) box = seal(text, key.key, key.salt);
  else if (safeStorage.isEncryptionAvailable()) box = { mode: 'os', data: safeStorage.encryptString(text).toString('base64') };
  else box = { mode: 'plain', data: text };
  writeAtomic(userFile('data.bin'), JSON.stringify(box));
}
function storeLoad(pass) {
  const f = userFile('data.bin');
  if (!fs.existsSync(f)) return { data: null };
  try {
    const box = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (box.mode === 'pass') {
      if (!pass) return { locked: true };
      const salt = Buffer.from(box.salt, 'base64'), k = derive(pass, salt);
      const data = unseal(box, k); key = { key: k, salt };
      return { data, hasPassword: true };
    }
    return { data: box.mode === 'os' ? safeStorage.decryptString(Buffer.from(box.data, 'base64')) : box.data };
  } catch {
    return pass ? { locked: true, wrong: true } : { broken: true };
  }
}

// ---------- файлы ----------
const handles = new Map(); let nextHandle = 1;
const baseDir = () => prefs.downloadDir || path.join(app.getPath('downloads'), 'VAV');
function safeName(n) {
  let s = path.basename(String(n)).replace(/[\\/:*?"<>|\x00-\x1f‪-‮⁦-⁩]/g, '_').replace(/[. ]+$/, '').slice(-180) || 'file';
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)) s = '_' + s;
  return s;
}
// файлы, которые можно читать обратно: созданные программой и отправленные пользователем
let known = null;
const knownFiles = () => (known ||= new Set(readJson(userFile('known.json'), [])));
function remember(p) { const k = knownFiles(); k.delete(p); k.add(p); while (k.size > 5000) k.delete(k.values().next().value); writeAtomic(userFile('known.json'), JSON.stringify([...k])); }
function readable(p) {
  const full = path.resolve(String(p)), rel = path.relative(baseDir(), full);
  return (!rel.startsWith('..') && !path.isAbsolute(rel)) || knownFiles().has(full);
}
const SUB = { record: 'Записи', shot: 'Снимки', sent: 'Отправленные' };
function createFile(kind, name) {
  const dir = SUB[kind] ? path.join(baseDir(), SUB[kind]) : baseDir();
  fs.mkdirSync(dir, { recursive: true });
  const { name: stem, ext } = path.parse(safeName(name));
  for (let i = 0; ; i++) {
    const p = path.join(dir, stem + (i ? ` (${i})` : '') + ext);
    try { const fd = fs.openSync(p, 'wx'); const h = nextHandle++; handles.set(h, { fd, path: p, kind }); remember(p); return { h, path: p, url: pathToFileURL(p).href }; }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
}
function closeFile(h) {
  const f = handles.get(h); if (!f) return;
  handles.delete(h); fs.closeSync(f.fd);
  // помечаем полученные файлы как пришедшие из сети, чтобы Windows предупреждала перед запуском
  if (f.kind === 'file' && process.platform === 'win32') { try { fs.writeFileSync(f.path + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\n'); } catch {} }
}

// ---------- окно ----------
function show(focus) {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  if (focus) { win.show(); win.focus(); } else if (!win.isVisible()) win.showInactive();
}
function setupTray() {
  if (prefs.tray && !tray) {
    tray = new Tray(path.join(__dirname, "icon.png"));
    tray.setToolTip('VAV');
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Открыть', click: () => show(true) }, { label: 'Выход', click: () => app.quit() }]));
    tray.on('click', () => show(true));
  } else if (!prefs.tray && tray) { tray.destroy(); tray = null; }
}
function create() {
  win = new BrowserWindow({
    width: 1180, height: 780, minWidth: 860, minHeight: 580, title: 'VAV', backgroundColor: '#14161c',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false, spellcheck: true, plugins: true, contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, allowRunningInsecureContent: false }
  });
  // скрытое меню нужно, чтобы работали сочетания клавиш буфера обмена
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'Правка', submenu: [{ role: 'undo' }, { role: 'redo' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] }]));
  win.setMenuBarVisibility(false);
  win.loadFile('index.html');
  win.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (url === 'about:blank' && frameName === 'chat-window') return { action: 'allow', overrideBrowserWindowOptions: { width: 440, height: 660, minWidth: 340, minHeight: 400, alwaysOnTop: true, autoHideMenuBar: true, backgroundColor: '#14161c', title: 'VAV — чат', icon: path.join(__dirname, 'icon.png') } };
    if (url !== 'about:blank' || !['cam-mine', 'cam-remote'].includes(frameName)) return { action: 'deny' };
    return { action: 'allow', overrideBrowserWindowOptions: { width: 300, height: 200, minWidth: 160, minHeight: 110, frame: false, alwaysOnTop: true, skipTaskbar: true, backgroundColor: '#000000', title: 'Камера' } };
  });
  win.webContents.on('did-create-window', (child, details) => {
    child.webContents.on('will-navigate', (e) => e.preventDefault());
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    if (details.frameName === 'chat-window') { child.setMenuBarVisibility(false); editMenu(child); return; }
    child.setAlwaysOnTop(true, 'screen-saver'); child.setContentProtection(true); child.removeMenu();
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  editMenu(win);
  win.on('close', (e) => { if (prefs.tray && !quitting) { e.preventDefault(); win.hide(); } });
  win.on('closed', () => app.quit());
}
// меню по правой кнопке для полей ввода и выделенного текста
function editMenu(w) {
  w.webContents.on('context-menu', (_e, p) => {
    const items = (p.dictionarySuggestions || []).map((s) => ({ label: s, click: () => w.webContents.replaceMisspelling(s) }));
    if (p.isEditable) items.push({ role: 'cut', label: 'Вырезать' }, { role: 'copy', label: 'Копировать' }, { role: 'paste', label: 'Вставить' }, { role: 'selectAll', label: 'Выделить всё' });
    else if (p.selectionText) items.push({ role: 'copy', label: 'Копировать' });
    if (items.length) Menu.buildFromTemplate(items).popup({ window: w });
  });
}
app.on('before-quit', () => (quitting = true));
app.on('second-instance', () => show(true));

app.whenReady().then(() => {
  updater();
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) =>
    cb(['media', 'display-capture', 'notifications', 'clipboard-sanitized-write', 'fullscreen', 'speaker-selection'].includes(perm)));
  let listed = [];
  session.defaultSession.setDisplayMediaRequestHandler((_req, cb) => {
    const pick = chosen; chosen = null;
    const src = pick && listed.find((s) => s.id === pick.id);
    if (!src) return cb({});
    const res = { video: src };
    if (pick.audio && process.platform === 'win32') res.audio = 'loopback';
    cb(res);
  });
  // кэш — только то, что программа создаст заново; переписка, контакты и файлы лежат отдельно
  const dirSize = (p) => {
    try {
      const st = fs.lstatSync(p);
      return st.isDirectory() ? fs.readdirSync(p).reduce((n, f) => n + dirSize(path.join(p, f)), 0) : st.size;
    } catch { return 0; }
  };
  // кэш видеокарты не считаем: пока программа открыта, его файлы заняты
  const cacheSize = () => ['Cache', 'Code Cache'].reduce((n, d) => n + dirSize(path.join(app.getPath('userData'), d)), 0);
  ipcMain.handle('cache-size', () => cacheSize());
  ipcMain.handle('cache-clear', async () => {
    const before = cacheSize(), s = session.defaultSession;
    await s.clearCache();
    await s.clearCodeCaches({});
    await s.clearStorageData({ storages: ['shadercache', 'cachestorage'] });
    for (const f of fs.readdirSync(app.getPath('temp'))) if (/^vav-update-\d+\.cmd$/.test(f)) fs.rmSync(path.join(app.getPath('temp'), f), { force: true });
    const size = cacheSize();
    return { size, freed: Math.max(0, before - size) };
  });

  ipcMain.handle('sources', async () => {
    for (let i = 0; i < 4; i++) {
      listed = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 } });
      if (listed.length) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    return listed.map((s) => ({ id: s.id, name: s.name, thumb: s.thumbnail.toDataURL() }));
  });
  ipcMain.handle('choose', (_e, id, audio) => { chosen = { id: String(id), audio: !!audio }; });

  ipcMain.handle('store-load', (_e, pass) => storeLoad(pass));
  ipcMain.on('store-save', (e, text) => { try { storeSave(text); e.returnValue = true; } catch (err) { console.error(err); e.returnValue = false; } });
  ipcMain.handle('store-password', (_e, pass, text) => {
    if (pass) { const salt = crypto.randomBytes(16); key = { key: derive(pass, salt), salt }; } else key = null;
    storeSave(text);
  });
  ipcMain.handle('store-wipe', () => { key = null; fs.rmSync(userFile('data.bin'), { force: true }); });
  ipcMain.handle('backup-export', async (_e, pass, text) => {
    const r = await dialog.showSaveDialog(win, { defaultPath: 'vav-backup.pbk', filters: [{ name: 'Копия VAV', extensions: ['pbk'] }] });
    if (r.canceled) return false;
    const salt = crypto.randomBytes(16);
    fs.writeFileSync(r.filePath, JSON.stringify(seal(text, derive(pass, salt), salt)));
    return true;
  });
  ipcMain.handle('backup-import', async (_e, pass) => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Копия VAV', extensions: ['pbk'] }] });
    if (r.canceled) return { canceled: true };
    try {
      const box = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
      return { data: unseal(box, derive(pass, Buffer.from(box.salt, 'base64'))) };
    } catch { return { error: true }; }
  });

  ipcMain.handle('fs-create', (_e, kind, name) => createFile(['file', 'record', 'shot', 'sent'].includes(kind) ? kind : 'file', name));
  ipcMain.handle('fs-write', (_e, h, data) => { const f = handles.get(h); if (f) fs.writeSync(f.fd, Buffer.from(data)); });
  ipcMain.handle('fs-close', (_e, h) => closeFile(h));
  ipcMain.handle('fs-abort', (_e, h) => { const f = handles.get(h); if (f) { closeFile(h); fs.rmSync(f.path, { force: true }); } });
  ipcMain.handle('open-link', (_e, u) => { try { const x = new URL(String(u)); if (x.protocol === 'https:' || x.protocol === 'http:') shell.openExternal(x.href); } catch {} });
ipcMain.handle('fs-show', (_e, p) => { if (typeof p !== 'string' || !readable(p) || !fs.existsSync(p)) return false; shell.showItemInFolder(p); return true; });

  ipcMain.handle('fs-read', (_e, p) => {
    if (!readable(p) || !fs.existsSync(p)) return null;
    return fs.readFileSync(p);
  });
  ipcMain.handle('fs-allow', (_e, p) => {
    const full = path.resolve(String(p));
    if (!fs.existsSync(full)) return null;
    remember(full); return { path: full, url: pathToFileURL(full).href };
  });
  ipcMain.handle('copy-image', (_e, bytes) => {
    const img = nativeImage.createFromBuffer(Buffer.from(bytes));
    if (img.isEmpty()) return false;
    clipboard.writeImage(img); return true;
  });
  // свой сервер с самоподписанным сертификатом: доверяем только сертификату с этим отпечатком
  ipcMain.handle('pin', (_e, host, fp) => {
    session.defaultSession.setCertificateVerifyProc(host ? (req, cb) => {
      if (req.hostname !== host) return cb(-3);
      cb(req.certificate.fingerprint === fp ? 0 : -2);
    } : null);
  });
  ipcMain.handle('prefs-get', () => ({ ...prefs, downloadDir: baseDir() }));
  ipcMain.handle('prefs-set', (_e, p) => {
    for (const k of ['tray', 'hwAccel', 'autostart']) if (k in p) prefs[k] = !!p[k];
    writeAtomic(userFile('prefs.json'), JSON.stringify(prefs));
    setupTray();
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: prefs.autostart, path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath });
  });
  ipcMain.handle('pick-dir', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
    if (!r.canceled) { prefs.downloadDir = r.filePaths[0]; writeAtomic(userFile('prefs.json'), JSON.stringify(prefs)); }
    return baseDir();
  });
  ipcMain.on('attention', (_e, mode) => {
    if (!win) return;
    if (mode === 'front') { show(true); win.setAlwaysOnTop(true); win.setAlwaysOnTop(false); }
    else if (mode === 'call') show(false);
    if (!win.isFocused()) win.flashFrame(true);
  });
  create(); setupTray();
});
app.on('window-all-closed', () => app.quit());
