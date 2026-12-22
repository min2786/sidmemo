// 빌드 서버(윈도우·맥)에서 앱을 실제로 띄워 보는 점검. 서버에는 접속하지 않음
const { app, BrowserWindow, globalShortcut, clipboard, ClipboardItem, nativeImage } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'sidmemo-')));
const Store = require('../src/store.js');
let store; const load = Store.prototype.load; Store.prototype.load = function () { store = this; return load.call(this); };
Store.prototype.flush = Store.prototype.onUser = Store.prototype.loadProjects = async function () {};
const { norm } = require('../src/shared/model.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`::${cond ? 'notice' : 'error'}::${cond ? 'PASS' : 'FAIL'} [${process.platform}] ${name} ${extra}`); };
const end = () => { process.exitCode = failed ? 1 : 0; app.exit(failed ? 1 : 0); };
setTimeout(() => { ok('시간 안에 끝남', false); end(); }, 90000);

app.whenReady().then(() => setTimeout(async () => {
  try {
    store.sb.auth.getSession = async () => ({ data: {} });
    await wait(1500);
    store.user = { id: 'u', email: 'smoke@sid' }; store.authReady = true; store.status = 'synced';
    const n = norm({ id: 's1', title: '점검', body: '바탕화면 메모', desk: { on: true, x: 120, y: 120, w: 300, h: 320 } });
    store.desk.s1 = n.desk; store.notes.set('s1', n); store.emit('change');
    await wait(3500);
    const wins = () => BrowserWindow.getAllWindows().filter(w => !w.isDestroyed());
    const sticky = wins().find(w => w.webContents.getURL().includes('sticky.html'));
    const manager = wins().find(w => w.webContents.getURL().includes('manager.html'));
    ok('관리 창 표시', !!manager && manager.isVisible());
    ok('바탕화면 메모 표시', !!sticky && sticky.isVisible());
    ok('메모 창의 주인 창 설정 (윈도우만 있음)', !!sticky && (process.platform !== 'darwin') === !!sticky.getParentWindow());
    ok('전역 단축키 등록', globalShortcut.isRegistered('Control+Shift+N') && globalShortcut.isRegistered('Control+Shift+M'));
    const js = c => sticky.webContents.executeJavaScript(c);
    ok('메모 내용 표시', (await js(`document.querySelector('.stx').value`)) === '바탕화면 메모');
    // 실제 클립보드 → 붙여넣기 (맥은 앱 메뉴의 편집 항목이 있어야 동작)
    const png = nativeImage.createFromBitmap(Buffer.alloc(64 * 64 * 4, 200), { width: 64, height: 64 }).toPNG();
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
    sticky.focus(); await js(`document.querySelector('.stx').focus()`); sticky.webContents.paste(); await wait(2500);
    ok('클립보드 이미지 붙여넣기', store.notes.get('s1').images.length === 1);
    await wait(500);
  } catch (e) { ok('예외 없음', false, e.message); }
  end();
}, 500));
require('../src/main.js');
