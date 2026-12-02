const { contextBridge, ipcRenderer } = require('electron');
const inv = (c, ...a) => ipcRenderer.invoke(c, ...a);
contextBridge.exposeInMainWorld('memo', {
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
  refreshProjects: () => inv('refreshProjects'),
  openUrl: u => inv('openUrl', u),
  installUpdate: () => inv('installUpdate'),
  metrics: () => inv('metrics'),
  checkUpdate: () => inv('checkUpdate'),
  onOpenSettings: cb => ipcRenderer.on('openSettings', () => cb())
});
