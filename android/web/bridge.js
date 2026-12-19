'use strict';
// Тот же интерфейс window.native, что даёт preload.js на компьютере, но поверх Android.
(() => {
  const A = window.AndroidVAV;
  const waiting = new Map(); let seq = 0;
  window.vavResolve = (id, value) => { waiting.get(id)?.ok(value); waiting.delete(id); };
  window.vavReject = (id, message) => { waiting.get(id)?.no(new Error(message)); waiting.delete(id); };
  const call = (name, ...args) => new Promise((ok, no) => { const id = ++seq; waiting.set(id, { ok, no }); A.call(id, name, JSON.stringify(args)); });

  const base64 = (buffer) => {
    const bytes = new Uint8Array(buffer); let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(text);
  };
  const fileUrl = (path) => 'https://app.vav/f/' + String(path).split('/').map(encodeURIComponent).join('/');
  let progress = () => {};
  window.vavProgress = (pct) => progress(pct);
  let installDone = null;
  window.vavInstallFailed = () => installDone?.({ error: 'Установка отменена или не удалась.' });

  window.native = {
    platform: 'android',
    // страница должна успеть подключить все скрипты, прежде чем придут данные
    load: (pass) => new Promise((r) => (document.readyState === 'complete' ? r() : addEventListener('load', () => r(), { once: true }))).then(() => call('load', pass || '')),
    save: (text) => A.save(text),
    setPassword: (pass, text) => call('setPassword', pass, text),
    wipe: () => call('wipe'),
    backupExport: (pass, text) => call('backupExport', pass, text),
    backupImport: (pass) => call('backupImport', pass),
    fileCreate: async (kind, name) => call('fileCreate', kind, name),
    fileWrite: (h, data) => call('fileWrite', h, base64(data)),
    fileClose: (h) => call('fileClose', h),
    fileAbort: (h) => call('fileAbort', h),
    fileShow: (path) => call('fileShow', path),
    fileSave: (path) => call('fileSave', path),
    fileRead: async (path) => { try { const r = await fetch(fileUrl(path)); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; } catch { return null; } },
    pdfPages: (path) => call('pdfPages', path),
    pdfPageUrl: (path, page) => fileUrl(path).replace('/f/', '/pdf/') + '?p=' + page,
    copyImage: async () => false,
    pathOf: async () => null, // у выбранных файлов нет пути: приложение сохраняет свою копию
    pinTunnel: (host, port, fp) => call('pin', host, port, fp),
    pin: async () => {},
    permState: () => call('permState'),
    askPerm: (what) => call('askPerm', what),
    pushSet: (h, port, fp, key, topic) => call('pushConfig', h, port, fp, key, topic),
    sources: async () => [],
    choose: async () => {},
    prefs: async () => ({ ...(await call('prefs')), tray: false, hwAccel: true, autostart: false, downloadDir: 'Загрузки/VAV' }),
    setPrefs: (p) => call('setPrefs', p),
    pickDir: async () => 'Загрузки/VAV',
    attention: () => {},
    zoom: (f) => A.textSize(Math.round(f * 100)),
    version: async () => A.version(),
    updateCheck: () => call('updateCheck'),
    updateInstall: () => Promise.race([call('updateInstall'), new Promise((r) => (installDone = r))]),
    updateOpen: async (which) => A.openUrl(which),
    openLink: async (u) => A.openLink(String(u)),
    onUpdateProgress: (fn) => (progress = fn),
    cacheSize: () => call('cacheSize'),
    cacheClear: () => call('cacheClear'),
    android: A
  };

  // чего нет во встроенном браузере Android
  if (!HTMLMediaElement.prototype.setSinkId) HTMLMediaElement.prototype.setSinkId = () => Promise.resolve();
  const clip = { writeText: async (t) => A.clip(String(t)) };
  Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => clip });
})();
