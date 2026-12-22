// SID 메모 - 메인 프로세스: 트레이, 메모별 창(스티커), 관리 창, 단축키, 자동 실행
const { app, BaseWindow, BrowserWindow, Tray, Menu, ipcMain, globalShortcut, screen, nativeImage, shell, dialog, net, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const Store = require('./store');
const Backup = require('./backup');
const { norm, uid } = require('./shared/model');
const { autoUpdater } = require('electron-updater');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.setAppUserModelId('com.sid.memo');
// ----- 리소스 절약 -----
app.disableHardwareAcceleration();                       // 단순한 화면이라 GPU 프로세스 불필요
app.commandLine.appendSwitch('process-per-site');        // 메모 창들이 화면 프로세스 하나를 같이 씀
app.commandLine.appendSwitch('renderer-process-limit', '2');
app.commandLine.appendSwitch('disable-features', 'SpareRendererForSitePerProcess,MediaRouter,DialMediaRouteProvider,HardwareMediaKeyHandling');

const MAC = process.platform === 'darwin';
const RELEASES = 'https://github.com/min2786/sidmemo/releases/latest';
const R = f => path.join(__dirname, 'renderer', f);
const ICON = path.join(__dirname, 'assets', 'icon.png');
let store, backup, manager = null, tray = null, quitting = false;
const stickies = new Map();          // noteId -> BrowserWindow
const closingByApp = new Set();
let settingsFile, settings = { onTop: false };

const loadSettings = () => { try { settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile, 'utf8')) }; } catch {} };
const saveSettings = () => { try { fs.writeFileSync(settingsFile, JSON.stringify(settings)); } catch {} };
// 시작 프로그램: 윈도우는 등록과 확인에 같은 path/args를 넘겨야 상태를 제대로 읽음 (맥은 옵션 없음)
const LOGIN = MAC ? {} : { path: process.execPath, args: ['--hidden'] };
const startHidden = () => process.argv.includes('--hidden') || (MAC && !!app.getLoginItemSettings().wasOpenedAtLogin);
let autoStartVal = null; // 레지스트리 읽기는 시작할 때와 바꿀 때만
const autoStart = () => { if (autoStartVal === null) { try { const r = app.getLoginItemSettings(LOGIN); autoStartVal = !!(r.openAtLogin || r.executableWillLaunchAtLogin); } catch { autoStartVal = !!settings.autoStart; } } return autoStartVal; };
function setAutoStart(v) {
  try { app.setLoginItemSettings({ ...LOGIN, openAtLogin: !!v, enabled: !!v }); } catch (e) { console.error('autostart', e.message); }
  settings.autoStart = !!v; saveSettings(); autoStartVal = null; broadcast();
}

const webPrefs = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, enableWebSQL: false, v8CacheOptions: 'bypassHeatCheck' };

// ---------- 상태 전달 ----------
let bcTimer = null;
function state() { return { ...store.snapshot(), onTop: !!settings.onTop, autoStart: autoStart(), upd, version: app.getVersion() }; }
function broadcast() {
  if (bcTimer) return;
  bcTimer = setTimeout(() => {
    bcTimer = null;
    syncStickies();
    const s = state();
    // 관리 창: 전체 상태 / 메모 창: 자기 메모가 바뀌었을 때만 그 메모 하나
    if (manager && !manager.isDestroyed() && manager.isVisible() && !manager.isMinimized()) manager.webContents.send('state', s);
    for (const [id, w] of stickies) {
      if (w.isDestroyed()) continue;
      const n = store.notes.get(id); if (!n) continue;
      if (w.__sent === n && w.__top === s.onTop) continue;
      w.__sent = n; w.__top = s.onTop;
      w.webContents.send('state', { notes: [{ ...n, rev: store.rev[id] || 0 }], onTop: s.onTop });
    }
    buildTray();
  }, 30);
}

// ---------- 자동 업데이트 (GitHub Releases) ----------
// 풍선 알림은 윈도우 전용이라 맥은 알림 센터를 씀
function notify(title, content, iconType = 'info') {
  if (!MAC) { if (tray) tray.displayBalloon({ title, content, iconType }); }
  else if (Notification.isSupported()) new Notification({ title, body: content }).show();
}
// upd.state: idle | checking | downloading | ready | latest | error | dev
let upd = { state: 'idle', version: null, checkedAt: 0 };
let manualCheck = false;
const setUpd = o => { upd = { ...upd, ...o }; broadcast(); setTrayIcon(); };
function setupUpdater() {
  if (!app.isPackaged) { upd.state = 'dev'; return; }
  if (MAC) { setTimeout(checkUpdate, 8000); setInterval(checkUpdate, 3 * 3600 * 1000); return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true; // 받아 둔 업데이트는 앱을 끌 때 설치
  autoUpdater.on('checking-for-update', () => { if (upd.state !== 'ready') setUpd({ state: 'checking' }); });
  autoUpdater.on('update-available', i => setUpd({ state: 'downloading', version: i.version, checkedAt: Date.now() }));
  autoUpdater.on('update-not-available', () => {
    if (upd.state !== 'ready') setUpd({ state: 'latest', checkedAt: Date.now() });
    if (manualCheck) notify('SID 메모', `최신 버전(${app.getVersion()})을 쓰고 있어요.`);
    manualCheck = false;
  });
  autoUpdater.on('update-downloaded', i => {
    setUpd({ state: 'ready', version: i.version, checkedAt: Date.now() }); manualCheck = false;
    notify('SID 메모 업데이트', `새 버전 ${i.version}이 준비됐어요. 트레이 메뉴나 설정에서 바로 적용할 수 있어요.`);
  });
  autoUpdater.on('error', e => {
    console.error('update', e && e.message);
    if (upd.state !== 'ready') setUpd({ state: 'error', checkedAt: Date.now() });
    if (manualCheck) notify('SID 메모', '업데이트를 확인하지 못했어요. 인터넷 연결을 확인해 주세요.', 'warning');
    manualCheck = false;
  });
  setTimeout(checkUpdate, 8000);
  setInterval(checkUpdate, 3 * 3600 * 1000);
}
// 맥: 서명 없는 앱은 스스로 업데이트할 수 없어서, 새 버전이 있는지만 확인하고 다운로드 페이지를 열어 줌
const newer = (a, b) => a.localeCompare(b, undefined, { numeric: true }) > 0;
async function macCheck() {
  setUpd({ state: 'checking' });
  try {
    const r = await net.fetch('https://api.github.com/repos/min2786/sidmemo/releases/latest', { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json(), v = String(j.tag_name || '').replace(/^v/, '');
    const has = newer(v, app.getVersion()) && (j.assets || []).some(a => a.name.endsWith('.dmg'));
    setUpd({ state: has ? 'ready' : 'latest', version: has ? v : upd.version, checkedAt: Date.now() });
    if (has) notify('SID 메모 업데이트', `새 버전 ${v}이 나왔어요. 설정에서 내려받을 수 있어요.`);
    else if (manualCheck) notify('SID 메모', `최신 버전(${app.getVersion()})을 쓰고 있어요.`);
  } catch (e) {
    console.error('update', e.message); setUpd({ state: 'error', checkedAt: Date.now() });
    if (manualCheck) notify('SID 메모', '업데이트를 확인하지 못했어요. 인터넷 연결을 확인해 주세요.', 'warning');
  }
  manualCheck = false;
}
function checkUpdate(manual) {
  if (manual === true) manualCheck = true;
  if (upd.state === 'dev') { if (manualCheck) notify('SID 메모', '개발 버전에서는 업데이트를 확인하지 않아요.'); manualCheck = false; return; }
  if (upd.state === 'ready' || upd.state === 'checking' || upd.state === 'downloading') { if (manualCheck && upd.state === 'ready') showSettings(); manualCheck = false; return; }
  if (MAC) return void macCheck();
  autoUpdater.checkForUpdates().catch(() => {});
}
function installUpdate() { if (upd.state !== 'ready') return; if (MAC) return void shell.openExternal(RELEASES); quitting = true; store.flush().finally(() => autoUpdater.quitAndInstall(true, true)); }

// 보이지 않는 '주인 창': 윈도우는 주인 창이 있는(owned) 창을 작업표시줄에 올리지 않음. 화면 내용이 없어 프로세스를 만들지 않음
let owner = null;
function getOwner() {
  if (!owner || owner.isDestroyed()) owner = new BaseWindow({ show: false, width: 1, height: 1, x: -100, y: -100, frame: false, skipTaskbar: true, focusable: false, resizable: false, minimizable: false });
  return owner;
}
// 작업표시줄에 안 뜨게: 윈도우는 숨긴 창을 띄우거나 포커스를 줄 때 이 설정을 풀어 버리는 경우가 있어 다시 걸어 줌
function noTaskbar(w) {
  const apply = () => { if (!w.isDestroyed()) w.setSkipTaskbar(true); };
  apply();
  w.on('show', () => { apply(); setTimeout(apply, 60); });
  w.on('focus', apply);
  w.on('restore', apply);
}

// ---------- 관리 창 ----------
function createManager() {
  manager = new BrowserWindow({
    width: settings.mw || 1120, height: settings.mh || 760, minWidth: 420, minHeight: 420, show: false,
    title: 'SID 메모', icon: ICON, autoHideMenuBar: true, backgroundColor: '#f5f6f1', webPreferences: webPrefs
  }); // 관리 창은 작업표시줄에 표시 (메모 창들은 숨김)
  manager.__memo = true;
  manager.setMenuBarVisibility(false);
  manager.loadFile(R('manager.html'));
  manager.on('close', e => {
    const [w, h] = manager.getSize(); settings.mw = w; settings.mh = h; saveSettings();
  });
  const resend = () => { if (manager && !manager.isDestroyed()) manager.webContents.send('state', state()); };
  manager.on('show', resend); manager.on('restore', resend);
  manager.on('closed', () => { manager = null; }); // 닫으면 완전히 해제 (트레이에서 다시 열면 새로 만듦)
  manager.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
}
function showManager() {
  if (!manager || manager.isDestroyed()) { createManager(); manager.once('ready-to-show', () => { manager.show(); manager.focus(); }); return; }
  if (manager.isMinimized()) manager.restore(); manager.show(); manager.focus();
}
// 화면 프로세스가 죽으면 다시 그림 (프로세스를 공유하므로 한 번에 복구)
app.on('render-process-gone', (_e, wc, d) => { if (d.reason === 'clean-exit') return; setTimeout(() => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed() && w.webContents === wc) { w.__sent = null; w.reload(); } }, 300); });
// 메모리 사용량 (MB)
function memUsage() {
  const m = app.getAppMetrics(), parts = { tab: 0, browser: 0, gpu: 0, other: 0 };
  for (const p of m) { const kb = p.memory.privateBytes || p.memory.workingSetSize; const k = p.type === 'Tab' ? 'tab' : p.type === 'Browser' ? 'browser' : p.type === 'GPU' ? 'gpu' : 'other'; parts[k] += kb; }
  for (const k in parts) parts[k] = Math.round(parts[k] / 1024);
  return { mb: Object.values(parts).reduce((a, b) => a + b, 0), procs: m.length, parts };
}

// ---------- 스티커(메모별 창) ----------
function onScreen(d) {
  const disp = screen.getDisplayMatching({ x: d.x, y: d.y, width: d.w, height: d.h }).workArea;
  const w = Math.min(d.w, disp.width), h = Math.min(d.h, disp.height);
  const x = Math.min(Math.max(d.x, disp.x), disp.x + disp.width - w);
  const y = Math.min(Math.max(d.y, disp.y), disp.y + disp.height - h);
  return { x, y, width: w, height: h };
}
function openSticky(id, focus) {
  const n = store.notes.get(id); if (!n || !n.desk) return;
  let w = stickies.get(id);
  if (w && !w.isDestroyed()) { if (focus) { w.show(); w.focus(); } return; }
  const b = onScreen(n.desk);
  w = new BrowserWindow({
    ...b, minWidth: 200, minHeight: 140, frame: false, resizable: true, skipTaskbar: true, show: false,
    alwaysOnTop: !!settings.onTop, title: n.title || 'SID 메모', icon: ICON, backgroundColor: '#fff7d1',
    maximizable: false, fullscreenable: false, acceptFirstMouse: true, ...(MAC ? {} : { parent: getOwner() }), webPreferences: webPrefs
  });
  w.__memo = true; w.__id = id;
  if (!MAC) noTaskbar(w);
  stickies.set(id, w);
  w.loadFile(R('sticky.html'), { query: { id } });
  w.once('ready-to-show', () => { focus ? (w.show(), w.focus()) : w.showInactive(); });
  let t;
  const saveBounds = () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (w.isDestroyed()) return;
      const cur = store.notes.get(id); if (!cur || !cur.desk) return;
      const bb = w.getBounds();
      if (bb.x === cur.desk.x && bb.y === cur.desk.y && bb.width === cur.desk.w && bb.height === cur.desk.h) return;
      store.upsert({ ...cur, desk: { on: true, x: bb.x, y: bb.y, w: bb.width, h: bb.height } }); // 위치는 updatedAt을 바꾸지 않음
    }, 400);
  };
  w.on('moved', saveBounds); w.on('resized', saveBounds); w.on('move', saveBounds); w.on('resize', saveBounds);
  w.on('close', () => {
    if (closingByApp.has(id) || quitting) return;
    const cur = store.notes.get(id); // Alt+F4 등으로 닫으면 바탕화면에서 내림
    if (cur && cur.draft) { store.notes.delete(id); broadcast(); return; }
    if (cur && cur.desk && cur.desk.on) store.upsert({ ...cur, desk: { ...cur.desk, on: false } });
  });
  w.on('closed', () => { if (stickies.get(id) === w) stickies.delete(id); closingByApp.delete(id); });
}
function syncStickies() {
  const want = new Set();
  if (store.user) for (const n of store.notes.values()) if (n.desk && n.desk.on && !n.trashed && !n.archived) want.add(n.id);
  for (const id of want) if (!stickies.has(id)) openSticky(id, false);
  for (const [id, w] of stickies) if (!want.has(id) && !w.isDestroyed()) { closingByApp.add(id); w.close(); }
  for (const [id, w] of stickies) { const n = store.notes.get(id); if (n && !w.isDestroyed()) w.setTitle(n.title || (n.body || '').split('\n')[0].slice(0, 40) || 'SID 메모'); }
}
function newSticky() {
  if (!store.user) { showManager(); return; }
  const pt = screen.getCursorScreenPoint(), wa = screen.getDisplayNearestPoint(pt).workArea;
  const k = stickies.size % 8;
  const n = norm({
    id: uid(), kind: 'text', color: 'yellow',
    desk: { on: true, x: wa.x + Math.round(wa.width / 2 - 140) + k * 28, y: wa.y + Math.round(wa.height / 3) + k * 24, w: 280, h: 260 }
  });
  n.draft = true;
  store.notes.set(n.id, n); // 내용이 생길 때 저장 (빈 메모는 남기지 않음)
  openSticky(n.id, true);
  broadcast();
}
function showAllStickies() { for (const w of stickies.values()) if (!w.isDestroyed()) { w.showInactive(); w.moveTop(); } }
function setOnTop(v) {
  settings.onTop = !!v; saveSettings();
  for (const w of stickies.values()) if (!w.isDestroyed()) { w.setAlwaysOnTop(settings.onTop); w.setSkipTaskbar(true); }
  broadcast();
}

// ---------- 트레이 ----------
function trayImage(dot) {
  const img = nativeImage.createEmpty();
  for (const [f, scale] of [['16', 1], ['32', 2]]) {
    const one = nativeImage.createFromPath(path.join(__dirname, 'assets', `tray${dot ? '-dot' : ''}-${f}.png`));
    if (!one.isEmpty()) img.addRepresentation({ scaleFactor: scale, buffer: one.toPNG() });
  }
  return img;
}
let trayDot = null;
function setTrayIcon() { if (!tray) return; const d = upd.state === 'ready'; if (d === trayDot) return; trayDot = d; tray.setImage(trayImage(d)); tray.setToolTip(d ? `SID 메모 · 새 버전 ${upd.version} 준비됨` : 'SID 메모'); }
function showSettings() { showManager(); const send = () => manager && !manager.isDestroyed() && manager.webContents.send('openSettings'); if (manager.webContents.isLoading()) manager.webContents.once('did-finish-load', () => setTimeout(send, 50)); else send(); }
let trayKey = '';
function buildTray() {
  if (!tray) return;
  const u = store.user;
  const key = JSON.stringify([u && u.email, store.status, settings.onTop, autoStart(), upd.state, upd.version]);
  if (key === trayKey) return; trayKey = key;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '새 메모', accelerator: 'Ctrl+Shift+N', click: newSticky },
    { label: '메모 목록 열기', accelerator: 'Ctrl+Shift+M', click: showManager },
    { label: '모든 메모 앞으로', click: showAllStickies },
    { type: 'separator' },
    { label: '항상 위', type: 'checkbox', checked: !!settings.onTop, click: i => setOnTop(i.checked) },
    { label: MAC ? '로그인 시 실행' : '윈도우 시작 시 실행', type: 'checkbox', checked: autoStart(), click: i => setAutoStart(i.checked) },
    { type: 'separator' },
    upd.state === 'ready' ? { label: MAC ? `● 새 버전 내려받기 (v${upd.version})` : `● 업데이트 적용하고 다시 시작 (v${upd.version})`, click: installUpdate }
      : { label: upd.state === 'checking' ? '업데이트 확인 중…' : upd.state === 'downloading' ? `새 버전 받는 중… (v${upd.version || ''})` : '업데이트 확인', enabled: !['checking', 'downloading'].includes(upd.state), click: () => checkUpdate(true) },
    { label: '설정', click: showSettings },
    { type: 'separator' },
    { label: u ? `${u.email} · ${store.status === 'synced' ? '동기화됨' : store.status === 'syncing' ? '동기화 중' : '오프라인'}` : '로그인 필요', enabled: false },
    { label: '종료', click: () => { quitting = true; app.quit(); } }
  ]));
}

// ---------- 구글 로그인 (앱 안의 로그인 창에서 토큰을 받음) ----------
function googleLogin() {
  return new Promise(resolve => {
    const win = new BrowserWindow({ width: 480, height: 680, title: 'Google 로그인', icon: ICON, parent: manager && !manager.isDestroyed() ? manager : undefined, modal: false, autoHideMenuBar: true,
      webPreferences: { partition: 'auth-' + Date.now(), contextIsolation: true, sandbox: true } });
    win.webContents.setUserAgent(win.webContents.getUserAgent().replace(/\s?(Electron|SIDMemo|sidmemo)\/\S+/gi, ''));
    let done = false;
    const check = async (e, url) => {
      if (done || !/[#&?]access_token=|[#&?]error=/.test(url)) return;
      done = true; if (e && e.preventDefault) e.preventDefault();
      const r = await store.setSessionFromUrl(url);
      if (!win.isDestroyed()) win.close();
      resolve(r);
    };
    win.webContents.on('will-redirect', check);
    win.webContents.on('will-navigate', check);
    win.webContents.on('did-navigate', (e, url) => check(null, url));
    win.webContents.on('did-redirect-navigation', (e, url) => check(null, url));
    win.on('closed', () => { if (!done) resolve({ error: '로그인 창을 닫았습니다' }); });
    win.loadURL(store.googleUrl());
  });
}

// ---------- 다른 PC와 겹쳐 고친 메모 ----------
const asking = [];
async function askConflict(id) {
  if (asking.includes(id)) return;
  asking.push(id); if (asking.length > 1) return;          // 창은 하나씩
  while (asking.length) {
    const cid = asking[0], c = store.conflicts[cid], mine = store.notes.get(cid);
    if (c && mine) {
      const view = n => `${new Date(n.updatedAt).toLocaleString('ko-KR')}\n${[n.title, n.body || n.items.map(i => '· ' + i.t).join('\n'), n.images.length ? `(이미지 ${n.images.length}장)` : ''].filter(Boolean).join('\n').slice(0, 300) || '(빈 메모)'}`;
      const t = c.theirs;
      const buttons = t ? ['둘 다 남기기', '이 PC 내용 사용', '다른 PC 내용 사용'] : ['이 PC 내용 살리기', '삭제 따르기'];
      const { response } = await dialog.showMessageBox({
        type: 'warning', title: 'SID 메모', noLink: true, buttons, defaultId: 0, cancelId: 0,
        message: t ? '다른 PC에서도 이 메모를 수정했어요' : '다른 PC에서 이 메모를 삭제했어요',
        detail: t ? `[이 PC]  ${view(mine)}\n\n[다른 PC]  ${view(t)}` : `[이 PC]  ${view(mine)}`
      });
      store.resolve(cid, t ? ['both', 'mine', 'theirs'][response] : ['mine', 'theirs'][response]);
    }
    asking.shift();
  }
}

// ---------- IPC ----------
function setupIpc() {
  ipcMain.handle('state', () => state());
  ipcMain.handle('upsert', (_e, n) => {
    const cur = n && store.notes.get(n.id);
    if (cur && cur.draft) { // 새 바탕화면 메모: 내용이 생기면 저장 시작
      const nn = norm(n); if (!nn || require('./shared/model').isEmpty(nn)) { store.notes.set(nn.id, Object.assign(nn, { draft: true })); broadcast(); return; }
    }
    store.upsert(n);
  });
  ipcMain.handle('remove', (_e, id) => { const c = store.notes.get(id); if (c && c.draft) { store.notes.delete(id); broadcast(); } else store.remove(id); });
  ipcMain.handle('labels', (_e, l) => store.setLabels(Array.isArray(l) ? l : []));
  ipcMain.handle('openSticky', (_e, id) => {
    const n = store.notes.get(id); if (!n) return;
    if (!n.desk || !n.desk.on) {
      const pt = screen.getCursorScreenPoint(), wa = screen.getDisplayNearestPoint(pt).workArea;
      const d = n.desk || { x: wa.x + Math.round(wa.width / 2 - 140), y: wa.y + Math.round(wa.height / 3), w: 280, h: 260 };
      store.upsert({ ...n, archived: false, desk: { ...d, on: true } });
    }
    openSticky(id, true);
  });
  ipcMain.handle('hideSticky', (_e, id) => {
    const n = store.notes.get(id); if (!n) return;
    if (n.draft) { store.notes.delete(id); broadcast(); return; }
    if (n.desk) store.upsert({ ...n, desk: { ...n.desk, on: false } });
  });
  ipcMain.handle('newSticky', () => newSticky());
  ipcMain.handle('openManager', () => showManager());
  ipcMain.handle('setOnTop', (_e, v) => setOnTop(v));
  ipcMain.handle('setAutoStart', (_e, v) => setAutoStart(v));
  ipcMain.handle('login', (_e, { email, password }) => store.signInPassword(String(email || ''), String(password || '')));
  ipcMain.handle('loginGoogle', () => googleLogin());
  ipcMain.handle('logout', async () => { for (const [id, w] of stickies) { closingByApp.add(id); w.close(); } await store.signOut(); });
  ipcMain.handle('metrics', () => memUsage());
  ipcMain.handle('installUpdate', () => installUpdate());
  ipcMain.handle('checkUpdate', () => checkUpdate(true));
  // 자동 백업
  const bkInfo = () => ({ ...backup.info(), custom: !!settings.backupDir });
  ipcMain.handle('backupInfo', () => bkInfo());
  ipcMain.handle('backupNow', () => { const r = backup.run(true); return { ok: !!r, info: bkInfo() }; });
  ipcMain.handle('backupOpen', () => { const d = backup.cur(); try { fs.mkdirSync(d, { recursive: true }); } catch {} return shell.openPath(d); });
  ipcMain.handle('backupChoose', async (_e, reset) => {
    if (reset) settings.backupDir = '';
    else {
      const r = await dialog.showOpenDialog(manager && !manager.isDestroyed() ? manager : undefined, { title: '백업을 저장할 폴더', properties: ['openDirectory', 'createDirectory'] });
      if (r.canceled || !r.filePaths[0]) return bkInfo();
      settings.backupDir = r.filePaths[0];
    }
    saveSettings(); backup.run(true); return bkInfo();
  });
  ipcMain.handle('backupRestore', async (_e, file) => {
    let b; try { b = backup.read(file); } catch (e) { return { error: e.message }; }
    const when = b.createdAt ? new Date(b.createdAt).toLocaleString('ko-KR') : file;
    const r = await dialog.showMessageBox(manager && !manager.isDestroyed() ? manager : undefined, {
      type: 'question', buttons: ['복원', '취소'], defaultId: 1, cancelId: 1, title: 'SID 메모',
      message: `${when} 백업에서 메모 ${b.notes.length}개를 복원할까요?`,
      detail: '백업에 있는 메모는 그 시점의 내용으로 되돌아가요. 백업에 없는 메모는 그대로 두고, 지금 상태는 먼저 자동으로 백업해 둬요.'
    });
    if (r.response !== 0) return { cancel: true };
    try { return { ok: true, count: backup.restore(file, norm), info: bkInfo() }; } catch (e) { return { error: e.message }; }
  });
}

// ---------- 시작 ----------
app.on('second-instance', () => showManager());
app.whenReady().then(() => {
  settingsFile = path.join(app.getPath('userData'), 'settings.json');
  loadSettings();
  store = new Store(app.getPath('userData'));
  store.on('change', broadcast);
  store.on('conflict', id => setTimeout(() => askConflict(id), 100));
  backup = new Backup(store, { dir: () => settings.backupDir || path.join(app.getPath('userData'), 'backups'), base: () => path.join(app.getPath('userData'), 'backups'), meta: { get: () => settings.backup, set: v => { settings.backup = v; saveSettings(); } } });
  setTimeout(() => backup.run(), 20000);                    // 시작 20초 뒤(동기화 끝난 뒤), 이후 3시간마다. 바뀐 게 없으면 건너뜀
  setInterval(() => backup.run(), 3 * 3600 * 1000);
  setupIpc();
  // 맥은 앱 메뉴의 '편집' 항목이 있어야 ⌘C·⌘V(이미지 붙여넣기 포함)가 동작함
  if (MAC) Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]));
  const hidden = startHidden();
  if (!hidden) createManager();
  tray = new Tray(trayImage(false)); trayDot = false; tray.setToolTip('SID 메모');
  if (!MAC) tray.on('click', () => { showAllStickies(); showManager(); }); // 맥 메뉴 막대는 누르면 메뉴가 열림
  app.on('activate', () => showManager()); // 맥: 독 아이콘을 누르면 관리 창
  buildTray();
  setupUpdater();
  try { globalShortcut.register('Control+Shift+N', newSticky); } catch {}
  try { globalShortcut.register('Control+Shift+M', showManager); } catch {}
  if (manager) manager.once('ready-to-show', () => showManager());
  else setTimeout(() => { if (!store.user) showManager(); }, 3000); // 로그인이 풀렸으면 관리 창을 띄움
  broadcast();
});
app.on('before-quit', () => { quitting = true; if (store) { store.saveNow(); try { backup && backup.run(); } catch {} store.flush(); } });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => { /* 트레이에 남아 있음 */ });
