/* SID 메모 - 바탕화면 메모 창 (메모 하나) */
{
const ID = new URLSearchParams(location.search).get('id');
let N = null, onTop = false, built = '', imgSig = '';
const B = document.body, root = document.documentElement;
document.querySelector('[data-s=new]').innerHTML = I('plus');
document.querySelector('[data-s=menu]').innerHTML = I('dots');
document.querySelector('[data-s=hide]').innerHTML = I('x');

let wt;
function changed() { N.updatedAt = Date.now(); clearTimeout(wt); wt = setTimeout(() => { wt = null; memo.upsert(JSON.parse(JSON.stringify(N))); }, 250); built = sig(N); }
const flush = () => { if (wt) { clearTimeout(wt); wt = null; memo.upsert(JSON.parse(JSON.stringify(N))); } };
const sig = n => JSON.stringify([n.kind, n.title, n.body, n.items]);

function build() {
  const box = $('#body');
  box.style.cssText = 'flex:1;display:flex;flex-direction:column;min-height:0';
  box.innerHTML = `<input class="sttl" placeholder="제목" value="${esc(N.title)}">` + (N.kind === 'list' ? `<div class="sitems">${itemsHtml(N)}</div>` : `<textarea class="stx" placeholder="메모 작성…">${esc(N.body)}</textarea>`);
  built = sig(N);
}
function drawImgs() {
  const sg = N.images.map(i => i.id).join(',');
  if (sg === imgSig) return; imgSig = sg; $('#imgs').innerHTML = imgsHtml(N);
}
function apply(s) {
  onTop = s.onTop;
  const n = s.notes.find(x => x.id === ID); if (!n) return;
  const fresh = !N, remote = !fresh && n.rev !== N.rev;  // 다른 PC에서 바뀜
  if (wt) return; // 저장 대기 중인 입력이 있으면 덮어쓰지 않음 (겹친 수정은 저장할 때 걸러짐)
  N = n;
  root.className = 'st c-' + N.color; root.style.cssText = textStyle(N);
  document.title = N.title || N.body.split('\n')[0].slice(0, 40) || 'SID 메모';
  const focused = $('#body').contains(document.activeElement);
  if (fresh || (sig(N) !== built && (remote || !focused || $('#body').dataset.k !== N.kind))) {
    const el = focused ? document.activeElement : null, cls = el && el.className, pos = el && el.selectionStart;
    build(); $('#body').dataset.k = N.kind;
    const next = cls && $('#body .' + cls.split(' ')[0]);    // 다시 그려도 입력 위치 유지
    if (next && next.setSelectionRange) { next.focus(); next.setSelectionRange(pos, pos); }
  }
  drawImgs();
  if (fresh && !N.title && isEmpty(N)) { const t = $('.stx'); t && t.focus(); }
  if ($('#menu').classList.contains('on')) drawMenu();
}
memo.onState(apply);
memo.state().then(apply);

$('#body').addEventListener('input', e => {
  if (!N) return;
  if (e.target.classList.contains('stx')) { N.body = e.target.value; changed(); }
  else if (e.target.classList.contains('sttl')) { N.title = e.target.value; changed(); }
});
bindItems($('#body'), () => N, () => changed(), f => { const box = $('.sitems'); if (!box) return; box.innerHTML = itemsHtml(N); focusItem(box, f); });
window.addEventListener('blur', flush);
window.addEventListener('wheel', e => { if (!MOD(e) || !N) return; e.preventDefault(); stepFont(N, e.deltaY < 0 ? 1 : -1, FS_DEFAULT); root.style.cssText = textStyle(N); changed(); }, { passive: false });
window.addEventListener('beforeunload', flush);
if (MAC) document.querySelector('[data-s=new]').title = '새 메모 (⌘N)';

/* 메뉴 */
function drawMenu() {
  $('#menu').innerHTML = `<div class="sws">${COLORS.map(([k, l]) => `<button class="sw c-${k}${N.color === k ? ' on' : ''}" data-c="${k}" title="${l}" aria-label="${l}"></button>`).join('')}</div>
<div class="grp"><span class="gl">글자 크기</span>${fontCtl(N, FS_DEFAULT)}</div>
<div class="grp"><span class="gl">글자 색</span>${colorCtl(N)}</div>
<button class="mi" data-m="kind">${I(N.kind === 'list' ? 'txt' : 'lst')}${N.kind === 'list' ? '일반 메모로 바꾸기' : '체크리스트로 바꾸기'}</button>
<button class="mi" data-m="img">${I('img')}이미지 붙이기</button>
<button class="mi${onTop ? ' on' : ''}" data-m="top">${I('top')}항상 위</button>
<button class="mi" data-m="list">${I('note')}메모 목록 열기</button>
<button class="mi" data-m="trash">${I('del')}메모 삭제</button>`;
}
function toggleMenu(force) { const m = $('#menu'), on = force ?? !m.classList.contains('on'); if (on) drawMenu(); m.classList.toggle('on', on); }
let undoFn = null, tt;
function toast(m, u) { $('#tmsg').textContent = m; undoFn = u || null; $('#tund').style.display = u ? '' : 'none'; $('#toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('#toast').classList.remove('on'), 4000); }
$('#tund').onclick = () => { undoFn && undoFn(); $('#toast').classList.remove('on'); };

document.addEventListener('click', e => {
  const s = e.target.closest('[data-s]'), c = e.target.closest('[data-c]'), m = e.target.closest('[data-m]');
  if (!e.target.closest('#menu') && !(s && s.dataset.s === 'menu')) toggleMenu(false);
  if (!N) return;
  const ix = e.target.closest('[data-imx]');
  if (ix) {
    const idx = N.images.findIndex(i => i.id === ix.closest('.im').dataset.im); if (idx < 0) return;
    const [img] = N.images.splice(idx, 1); changed(); flush(); drawImgs();
    toast('이미지를 삭제했습니다', () => { N.images.splice(Math.min(idx, N.images.length), 0, img); changed(); flush(); drawImgs(); });
    return;
  }
  if (s) {
    const a = s.dataset.s;
    if (a === 'new') memo.newSticky();
    else if (a === 'menu') toggleMenu();
    else if (a === 'hide') { flush(); memo.hideSticky(ID); }
    return;
  }
  const f = e.target.closest('[data-fs]'), tc = e.target.closest('[data-tc]');
  if (f) { stepFont(N, +f.dataset.fs, FS_DEFAULT); root.style.cssText = textStyle(N); changed(); flush(); drawMenu(); return; }
  if (tc) { N.textColor = tc.dataset.tc || null; root.style.cssText = textStyle(N); changed(); flush(); drawMenu(); return; }
  if (c) { N.color = c.dataset.c; root.className = 'st c-' + N.color; changed(); flush(); drawMenu(); return; }
  if (m) {
    const a = m.dataset.m;
    if (a === 'kind') { toggleKind(N); changed(); flush(); build(); toggleMenu(false); }
    else if (a === 'img') { toggleMenu(false); $('#imgin').click(); }
    else if (a === 'top') memo.setOnTop(!onTop);
    else if (a === 'list') { memo.openManager(); toggleMenu(false); }
    else if (a === 'trash') { flush(); if (isEmpty(N)) return memo.hideSticky(ID); N.trashed = true; N.trashedAt = Date.now(); N.updatedAt = Date.now(); memo.upsert(N); }
  }
});
/* 이미지: Ctrl+V(스크린샷 등), 파일 끌어놓기, 메뉴의 '이미지 붙이기' */
async function addImgs(files) {
  if (!N || !files.length) return;
  const r = await attachImages(() => N, files);
  if (r.added) { changed(); flush(); drawImgs(); }
  if (r.added || r.skipped) toast(attachMsg(r));
}
document.addEventListener('paste', e => { const f = clipImages(e); if (f.length) { e.preventDefault(); addImgs(f); } });
document.addEventListener('drop', e => { const f = dropImages(e); if (f.length) addImgs(f); });
$('#imgin').onchange = e => { const f = [...e.target.files]; e.target.value = ''; addImgs(f); };

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') return toggleMenu(false);
  if (MOD(e) && N && ['=', '+', '-', '0'].includes(e.key)) { e.preventDefault(); stepFont(N, e.key === '-' ? -1 : e.key === '0' ? 0 : 1, FS_DEFAULT); root.style.cssText = textStyle(N); changed(); if ($('#menu').classList.contains('on')) drawMenu(); return; }
  if (MOD(e) && !e.shiftKey && (e.key === 'n' || e.key === 'N')) { e.preventDefault(); memo.newSticky(); }
  if (MOD(e) && (e.key === 'w' || e.key === 'W')) { e.preventDefault(); flush(); memo.hideSticky(ID); }
});
}
