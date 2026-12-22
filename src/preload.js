const { contextBridge, ipcRenderer } = require('electron');
const inv = (c, ...a) => ipcRenderer.invoke(c, ...a);
contextBridge.exposeInMainWorld('memo', {
  platform: process.platform,
  state: () => inv('state'),
  onState: cb => ipcRenderer.on('state', (_e, s) => cb(s)),
  upsert: n => inv('upsert', n),
  remove: id => inv('remove', id),
  labels: l => inv('labels', l),
  openSticky: id => inv('openSticky', id),
  hideSticky: id => inv('hideSticky', id),
  newSticky: () => inv('newSticky'),
  openManager: () => inv('openManager'),
  setOnTop: v => inv('setOnTop', v),
  setAutoStart: v => inv('setAutoStart', v),
  login: (email, password) => inv('login', { email, password }),
  loginGoogle: () => inv('loginGoogle'),
  logout: () => inv('logout'),
  installUpdate: () => inv('installUpdate'),
  metrics: () => inv('metrics'),
  checkUpdate: () => inv('checkUpdate'),
  backupInfo: () => inv('backupInfo'),
  backupNow: () => inv('backupNow'),
  backupOpen: () => inv('backupOpen'),
  backupChoose: reset => inv('backupChoose', !!reset),
  backupRestore: file => inv('backupRestore', file),
  onOpenSettings: cb => ipcRenderer.on('openSettings', () => cb())
});
