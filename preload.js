const { contextBridge, ipcRenderer, webFrame, webUtils } = require('electron');
const call = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('native', {
  sources: call('sources'), choose: call('choose'),
  load: call('store-load'), save: (text) => ipcRenderer.sendSync('store-save', text),
  setPassword: call('store-password'), wipe: call('store-wipe'),
  backupExport: call('backup-export'), backupImport: call('backup-import'),
  fileCreate: call('fs-create'), fileWrite: call('fs-write'), fileClose: call('fs-close'), fileAbort: call('fs-abort'), fileShow: call('fs-show'),
  fileRead: call('fs-read'), copyImage: call('copy-image'), pin: call('pin'),
  prefs: call('prefs-get'), setPrefs: call('prefs-set'), pickDir: call('pick-dir'),
  cacheSize: call('cache-size'), cacheClear: call('cache-clear'),
  attention: (mode) => ipcRenderer.send('attention', mode),
  zoom: (f) => webFrame.setZoomFactor(f),
  version: call('upd-version'), updateCheck: call('upd-check'), updateInstall: call('upd-install'), updateOpen: call('upd-open'), openLink: call('open-link'),
  onUpdateProgress: (fn) => ipcRenderer.on('upd-progress', (_e, pct) => fn(pct)),
  // путь берётся только из настоящего файла, выбранного пользователем
  pathOf: async (file) => { const p = webUtils.getPathForFile(file); return p ? ipcRenderer.invoke('fs-allow', p) : null; },
  platform: process.platform
});
