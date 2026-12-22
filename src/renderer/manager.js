/* SID 메모 - 관리 창 */
{
const S = { notes: [], labels: [], projects: [], view: 'notes', q: '', layout: localStorage.getItem('layout') === 'list' ? 'list' : 'grid', ed: null, edNew: false, user: null, onTop: false, autoStart: false, status: 'offline', pending: 0, authReady: false };
const find = id => S.notes.find(n => n.id === id);
const pname = id => { const p = S.projects.find(x => x.id === id); return p ? p.name : id; };
const save = n => { if (!n.draft) memo.upsert(JSON.parse(JSON.stringify(n))); };
const touch = n => { n.updatedAt = Date.now(); };

let rq = 0; // 상태가 연달아 와도 한 프레임에 한 번만 그림
const renderSoon = () => { if (!rq) rq = requestAnimationFrame(() => { rq = 0; render(); }); };
function apply(s) {
  // 편집 중인 메모는 화면 것을 유지. 단 다른 PC에서 바뀌었고 저장 대기 중인 입력이 없으면 새 내용으로 바꿈
  let redraw = false;
  S.notes = s.notes.filter(n => !n.draft).map(n => {
    if (!S.ed || S.ed.id !== n.id) return n;
    if (n.rev !== S.ed.rev && !edT) { S.ed = n; redraw = true; }
    return S.ed;
  });
  if (redraw) drawEd();
  Object.assign(S, { labels: s.labels, projects: s.projects, user: s.user, onTop: s.onTop, autoStart: s.autoStart, status: s.status, pending: s.pending, authReady: s.authReady, upd: s.upd || {}, version: s.version, notesCount: s.notes.filter(n => !n.draft && !n.trashed).length });
  $('#login').classList.toggle('on', S.authReady && !S.user);
  const st = $('#st'), off = S.status !== 'synced';
  st.className = 'pill ' + (S.status === 'synced' ? 'ok' : S.status === 'offline' ? 'err' : '');
  st.querySelector('span').textContent = S.status === 'synced' ? (S.pending ? '저장 중…' : '동기화됨') : S.status === 'syncing' ? '동기화 중…' : S.status === 'signed-out' ? '로그인 필요' : `오프라인${S.pending ? ` · 대기 ${S.pending}개` : ''}`;
  st.title = off ? '인터넷이 연결되면 자동으로 올라갑니다' : '';
  renderSoon();
}
memo.onState(apply);
memo.state().then(apply);

/* ---------- 파생 ---------- */
const allLabels = () => [...new Set([...S.labels, ...S.notes.filter(n => !n.trashed).flatMap(n => n.labels)])].sort((a, b) => a.localeCompare(b, 'ko'));
const usedProjects = () => [...new Set(S.notes.filter(n => !n.trashed && n.projectId).map(n => n.projectId))].sort((a, b) => pname(a).localeCompare(pname(b), 'ko'));
function inView(n, v) {
  if (v === 'trash') return n.trashed; if (n.trashed) return false; if (v === 'archive') return n.archived;
  if (v.startsWith('label:')) return n.labels.includes(v.slice(6)); if (v.startsWith('project:')) return n.projectId === v.slice(8); return !n.archived;
}
function match(n, q) { if (!q) return true; q = q.toLowerCase(); return [n.title, n.body, ...n.items.map(i => i.t), ...n.labels, n.projectId ? pname(n.projectId) : ''].some(s => s.toLowerCase().includes(q)); }
const hl = s => { const e = esc(s); if (!S.q) return e; const q = esc(S.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return e.replace(new RegExp(q, 'gi'), m => `<mark>${m}</mark>`); };

/* ---------- 렌더 ---------- */
const I_GEAR = '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
const navBtn = (v, icon, label, cnt) => `<button class="n${S.view === v ? ' on' : ''}" data-nav="${esc(v)}">${I(icon)}<span>${esc(label)}</span>${cnt ? `<span class="cnt">${cnt}</span>` : ''}</button>`;
function renderNav() {
  const live = S.notes.filter(n => !n.trashed), labs = allLabels(), prj = usedProjects();
  $('#navlist').innerHTML = navBtn('notes', 'grid', '모두 보기', live.filter(n => !n.archived).length) +
    navBtn('desk', 'mon', '바탕화면 노출', live.filter(n => n.desk && n.desk.on && !n.archived).length) +
    `<div class="h">라벨</div>` + labs.map(l => navBtn('label:' + l, 'tag', l, live.filter(n => n.labels.includes(l)).length)).join('') +
    (labs.length ? '' : `<div class="tip">메모를 열어 라벨을 추가해 보세요.</div>`) +
    `<div class="h">프로젝트</div>` + prj.map(p => navBtn('project:' + p, 'fold', pname(p), live.filter(n => n.projectId === p).length)).join('') +
    (prj.length ? '' : `<div class="tip">메모를 열어 SID PMS 프로젝트를 연결하면 여기에 모입니다.</div>`) +
    `<div class="navrow">${navBtn('archive', 'arc', '보관함', live.filter(n => n.archived).length)}${navBtn('trash', 'del', '휴지통', S.notes.filter(n => n.trashed).length)}</div>` +
    `<button class="n tgl" id="ontop" role="switch" aria-checked="${S.onTop}">${I('top')}<span>메모 항상 위</span><span class="swi" aria-hidden="true"></span></button>`;
  const ready = S.upd.state === 'ready';
  $('#setb').classList.toggle('on', S.view === 'settings');
  $('#setb').innerHTML = `<span class="ic">${I_GEAR}${ready ? '<span class="reddot"></span>' : ''}</span><span>설정</span>${ready ? '<span class="badge">업데이트</span>' : ''}`;
  $('#setb').setAttribute('aria-label', ready ? '설정 (업데이트 있음)' : '설정');
}
function card(n) {
  const it = n.items, open = it.filter(i => !i.d), done = it.filter(i => i.d);
  let body = '';
  if (n.kind === 'list') { const show = [...open, ...done].slice(0, 8); body = show.map(i => `<div class="ck${i.d ? ' d' : ''}" data-act="tick" data-i="${esc(i.id)}"><span class="bx">${i.d ? I('chk') : ''}</span><span>${hl(i.t)}</span></div>`).join('') + (it.length > 8 ? `<div class="more">외 ${it.length - 8}개 항목</div>` : ''); }
  else if (n.body) body = `<div class="tx">${hl(n.body)}</div>`;
  const tr = n.trashed, on = n.desk && n.desk.on;
  const acts = tr ? `<button class="ib" data-act="restore" title="복원">${I('res')}</button><button class="ib" data-act="purge" title="영구 삭제">${I('x')}</button>` :
    `<button class="ib" data-act="desk" title="${on ? '바탕화면에서 내리기' : '바탕화면에 띄우기'}">${I('mon')}</button><button class="ib" data-act="color" title="색상">${I('pal')}</button><button class="ib" data-act="archive" title="${n.archived ? '보관 해제' : '보관'}">${I('arc')}</button><button class="ib" data-act="trash" title="삭제">${I('del')}</button>`;
  return `<article class="card c-${n.color}" data-id="${esc(n.id)}" tabindex="0"><div class="strip"></div>${n.images.length ? `<div class="cov"><img src="${imgUrl(n.images[0])}" alt="" loading="lazy">${n.images.length > 1 ? `<em>+${n.images.length - 1}</em>` : ''}</div>` : ''}${tr ? '' : `<button class="ib pin${n.pinned ? ' on' : ''}" data-act="pin" title="${n.pinned ? '고정 해제' : '고정'}">${I('pin')}</button>`}
<div class="in" style="${textStyle(n)}">${n.title ? `<h3>${hl(n.title)}</h3>` : ''}${body || (n.title || n.images.length ? '' : '<div class="tx" style="opacity:.5">빈 메모</div>')}
${n.labels.length || n.projectId || on ? `<div class="chips">${on ? '<span class="chip">바탕화면</span>' : ''}${n.projectId ? `<span class="chip pj">${esc(pname(n.projectId))}</span>` : ''}${n.labels.map(l => `<span class="chip">${esc(l)}</span>`).join('')}</div>` : ''}</div><div class="acts">${acts}</div></article>`;
}
function render() {
  renderNav(); document.body.classList.toggle('set', S.view === 'settings'); if (S.view === 'settings') { renderSettings(); return; } document.body.classList.toggle('list', S.layout === 'list'); $('#lay').innerHTML = I(S.layout === 'grid' ? 'rows' : 'grid');
  const v = S.view, ns = S.notes.filter(n => (v === 'desk' ? !n.trashed && !n.archived && n.desk && n.desk.on : inView(n, v)) && match(n, S.q)).sort((a, b) => b.createdAt - a.createdAt);
  const title = v === 'notes' ? '모두 보기' : v === 'desk' ? '바탕화면 노출' : v === 'archive' ? '보관함' : v === 'trash' ? '휴지통' : v.startsWith('project:') ? pname(v.slice(8)) : v.slice(6);
  const canNew = v !== 'trash' && v !== 'archive';
  let h = `<div class="top"><h1>${esc(title)}</h1><span class="sp"></span>${v === 'trash' && ns.length ? `<span class="pill">7일이 지난 메모는 자동 삭제</span><button class="btn" id="empty">휴지통 비우기</button>` : ''}${canNew ? `<button class="btn" id="newd">${I('mon')}바탕화면 메모</button><button class="btn pri" id="new2"><span class="plus">+</span>새 메모</button>` : ''}</div>`;
  if (canNew) h += `<div class="composer"><button class="go" id="new">메모 작성…</button><button class="ib" id="newl" title="새 체크리스트">${I('lst')}</button></div>`;
  const pin = ns.filter(n => n.pinned && !n.trashed), rest = ns.filter(n => !(n.pinned && !n.trashed));
  if (!ns.length) h += `<div class="empty"><div class="stk c-yellow"><i class="c-pink"></i><i class="c-blue"></i><i></i></div>${S.q ? '검색 결과가 없습니다.' : v === 'trash' ? '휴지통이 비어 있습니다.' : v === 'archive' ? '보관한 메모가 없습니다.' : v === 'desk' ? '카드의 모니터 아이콘을 누르면 메모가 바탕화면에 창으로 뜹니다.' : `첫 메모를 붙여 보세요. ${MAC ? '⌃⇧N' : 'Ctrl+Shift+N'} 으로 어디서든 바탕화면 메모를 만들 수 있어요.`}</div>`;
  else { if (pin.length) h += `<div class="sec">고정됨</div><div class="grid">${pin.map(card).join('')}</div>${rest.length ? '<div class="sec">기타</div>' : ''}`; h += `<div class="grid">${rest.map(card).join('')}</div>`; }
  $('#main').innerHTML = h;
}

/* ---------- 동작 ---------- */
let undoFn = null, tt;
function toast(m, u) { $('#tmsg').textContent = m; undoFn = u || null; $('#tund').style.display = u ? '' : 'none'; $('#toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('#toast').classList.remove('on'), 5000); }
$('#tund').onclick = () => { undoFn && undoFn(); undoFn = null; $('#toast').classList.remove('on'); };
function snap(n) { const c = JSON.parse(JSON.stringify(n)); return () => { c.updatedAt = Date.now(); const cur = find(n.id); if (cur) Object.assign(cur, c); memo.upsert(c); if (S.ed && S.ed.id === n.id) drawEd(); }; }
function act(a, n, el) {
  const u = snap(n);
  if (a === 'pin') { n.pinned = !n.pinned; if (n.pinned) n.archived = false; }
  else if (a === 'archive') { n.archived = !n.archived; if (n.archived) n.pinned = false; toast(n.archived ? '메모를 보관했습니다' : '보관을 해제했습니다', u); }
  else if (a === 'trash') { n.trashed = true; n.trashedAt = Date.now(); n.pinned = false; toast('메모를 휴지통으로 옮겼습니다', u); if (S.ed && S.ed.id === n.id) closeEd(true); }
  else if (a === 'restore') { n.trashed = false; n.trashedAt = 0; toast('메모를 복원했습니다', u); }
  else if (a === 'purge') { memo.remove(n.id); toast('메모를 영구 삭제했습니다'); return; }
  else if (a === 'color') { openPop(el, n); return; }
  else if (a === 'desk') {
    if (n.desk && n.desk.on) { memo.hideSticky(n.id); toast('바탕화면에서 내렸습니다', u); }
    else { if (S.ed && S.ed.id === n.id) closeEd(); memo.openSticky(n.id); }
    return;
  }
  touch(n); save(n); render(); if (S.ed && S.ed.id === n.id && a !== 'trash') drawEd();
}
$('#main').addEventListener('click', e => {
  if (S.view === 'settings') return;
  if (e.target.closest('#new') || e.target.closest('#new2')) return newNote('text');
  if (e.target.closest('#newl')) return newNote('list');
  if (e.target.closest('#newd')) return memo.newSticky();
  if (e.target.closest('#empty')) { const gone = S.notes.filter(n => n.trashed); gone.forEach(n => memo.remove(n.id)); toast(`${gone.length}개 메모를 영구 삭제했습니다`); return; }
  const c = e.target.closest('.card'); if (!c) return; const n = find(c.dataset.id); if (!n) return;
  const b = e.target.closest('[data-act]');
  if (b) {
    e.stopPropagation();
    if (b.dataset.act === 'tick') { if (n.trashed) return; const i = n.items.find(x => x.id === b.dataset.i); if (i) { i.d = !i.d; touch(n); save(n); render(); } return; }
    return act(b.dataset.act, n, b);
  }
  if (!n.trashed) openEd(n);
});
$('#main').addEventListener('dblclick', e => { const c = e.target.closest('.card'); const n = c && find(c.dataset.id); if (n && !n.trashed && !e.target.closest('[data-act]')) { closeEd(); memo.openSticky(n.id); } });
$('#main').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('card')) { const n = find(e.target.dataset.id); if (n && !n.trashed) openEd(n); } });
$('#nav').addEventListener('click', e => {
  const b = e.target.closest('[data-nav]'); if (b) { S.view = b.dataset.nav; render(); $('#main').scrollTop = 0; return; }
  if (e.target.closest('#setb')) return openSettings(true);
  if (e.target.closest('#ontop')) return memo.setOnTop(!S.onTop);
});
$('#q').addEventListener('input', e => { S.q = e.target.value.trim(); render(); });
$('#lay').onclick = () => { S.layout = S.layout === 'grid' ? 'list' : 'grid'; localStorage.setItem('layout', S.layout); render(); };

/* 색상 */
let popNote = null;
function openPop(el, n) {
  popNote = n; const p = $('#pop');
  p.innerHTML = COLORS.map(([k, l]) => `<button class="sw c-${k}${n.color === k ? ' on' : ''}" data-c="${k}" title="${l}" aria-label="${l}"></button>`).join('');
  p.classList.add('on'); const r = el.getBoundingClientRect(), w = p.offsetWidth;
  p.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
  p.style.top = (r.bottom + 6 + p.offsetHeight > innerHeight ? r.top - p.offsetHeight - 6 : r.bottom + 6) + 'px';
}
$('#pop').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b || !popNote) return; popNote.color = b.dataset.c; touch(popNote); if (S.notes.includes(popNote)) save(popNote); $('#pop').classList.remove('on'); render(); if (S.ed && S.ed.id === popNote.id) drawEd(); });
document.addEventListener('pointerdown', e => { if (!e.target.closest('#pop') && !e.target.closest('[data-act=color]')) $('#pop').classList.remove('on'); });

/* ---------- 편집 창 ---------- */
function newNote(kind) {
  const v = S.view;
  const n = norm({ id: uid(), kind, color: 'yellow', items: kind === 'list' ? [{ id: uid(), t: '', d: false }] : [], labels: v.startsWith('label:') ? [v.slice(6)] : [], projectId: v.startsWith('project:') ? v.slice(8) : null });
  S.edNew = true; openEd(n);
}
function openEd(n) {
  S.ed = n; drawEd(); $('#ov').classList.add('on');
  if (S.edNew) { const f = n.kind === 'list' ? $('#win .it input[type=text]') : $('#win textarea'); f && f.focus(); }
}
let edT = 0; // 편집기 입력은 잠깐 모았다가 한 번에 저장
const edFlush = () => { if (edT) { clearTimeout(edT); edT = 0; if (S.ed && S.notes.includes(S.ed)) save(S.ed); } };
function edChanged() {
  const n = S.ed; touch(n);
  if (!S.notes.includes(n)) { if (isEmpty(n)) return; S.notes.unshift(n); }
  clearTimeout(edT); edT = setTimeout(() => { edT = 0; save(n); }, 250); const w = $('#win .when'); if (w) w.textContent = '수정됨 ' + when(n.updatedAt);
}
function drawEd() {
  const n = S.ed, w = $('#win'); w.className = 'win c-' + n.color; w.style.cssText = textStyle(n);
  const labs = [...new Set([...allLabels(), ...n.labels])], on = n.desk && n.desk.on;
  const prjOpts = S.projects.map(p => `<option value="${esc(p.id)}"${n.projectId === p.id ? ' selected' : ''}>${esc(p.name)}${p.state ? ' · ' + esc(p.state) : ''}</option>`).join('');
  const orphan = n.projectId && !S.projects.some(p => p.id === n.projectId) ? `<option value="${esc(n.projectId)}" selected>${esc(n.projectId)}</option>` : '';
  w.innerHTML = `<div class="bar"><button class="ib${n.pinned ? ' on' : ''}" data-e="pin" title="고정">${I('pin')}</button><button class="ib" data-e="kind" title="${n.kind === 'list' ? '일반 메모로' : '체크리스트로'}">${I(n.kind === 'list' ? 'txt' : 'lst')}</button><button class="ib" data-e="img" title="이미지 붙이기 (${KB('V')})">${I('img')}</button><button class="ib" data-e="color" data-act="color" title="색상">${I('pal')}</button><button class="ib${on ? ' on' : ''}" data-e="desk" title="바탕화면에 띄우기">${I('mon')}</button><button class="ib${n.archived ? ' on' : ''}" data-e="archive" title="보관">${I('arc')}</button><button class="ib" data-e="trash" title="삭제">${I('del')}</button><span class="sp"></span><button class="ib" data-e="close" title="닫기 (Esc)">${I('x')}</button></div>
<div class="sc"><input class="ttl" placeholder="제목" value="${esc(n.title)}">${n.kind === 'list' ? `<div class="items">${itemsHtml(n)}</div>` : `<textarea placeholder="메모 작성…">${esc(n.body)}</textarea>`}<div class="imgs" id="imgs">${imgsHtml(n)}</div></div>
<div class="meta"><div class="row"><span class="k">라벨</span>${labs.map(l => `<button class="tg${n.labels.includes(l) ? ' on' : ''}" data-l="${esc(l)}">${esc(l)}</button>`).join('')}<input id="nl" placeholder="+ 새 라벨" maxlength="40"></div>
<div class="row"><span class="k">글자</span>${fontCtl(n, 16)}</div>
<div class="row"><span class="k">글자 색</span>${colorCtl(n)}</div>
<div class="row"><span class="k">프로젝트</span><select id="pj"><option value="">연결 안 함</option>${orphan}${prjOpts}</select></div>
<div class="when">${S.notes.includes(n) ? '수정됨 ' + when(n.updatedAt) : '새 메모'}</div></div>`;
  const ta = w.querySelector('textarea');
  if (ta) { const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; }; fit(); ta.oninput = () => { n.body = ta.value; fit(); edChanged(); }; }
  w.querySelector('.ttl').oninput = e => { n.title = e.target.value; edChanged(); };
}
const redrawEdItems = f => { const box = $('#win .items'); if (!box) return; box.innerHTML = itemsHtml(S.ed); focusItem(box, f); };
bindItems($('#win'), () => S.ed, () => edChanged(), redrawEdItems);
$('#win').addEventListener('change', e => { if (e.target.id === 'pj') { S.ed.projectId = e.target.value || null; edChanged(); render(); } });
$('#win').addEventListener('keydown', e => {
  const n = S.ed;
  if (e.target.id === 'nl' && e.key === 'Enter' && !e.isComposing) {
    const v = e.target.value.trim().slice(0, 40);
    if (v) { if (!S.labels.includes(v)) memo.labels([...S.labels, v]); if (!n.labels.includes(v)) n.labels.push(v); edChanged(); drawEd(); $('#nl').focus(); }
  }
});
$('#win').addEventListener('click', e => {
  const n = S.ed, f = e.target.closest('[data-fs]'), tc = e.target.closest('[data-tc]');
  const ix = e.target.closest('[data-imx]'), im = e.target.closest('.im img');
  if (ix) {
    const idx = n.images.findIndex(i => i.id === ix.closest('.im').dataset.im); if (idx < 0) return;
    const [img] = n.images.splice(idx, 1); edChanged(); redrawImgs();
    toast('이미지를 삭제했습니다', () => { n.images.splice(Math.min(idx, n.images.length), 0, img); edChanged(); redrawImgs(); });
    return;
  }
  if (im) { $('#lbx img').src = im.src; $('#lbx').classList.add('on'); return; }
  if (f || tc) { if (f) stepFont(n, +f.dataset.fs, 16); else n.textColor = tc.dataset.tc || null; edChanged(); drawEd(); render(); return; }
  const b = e.target.closest('[data-e],[data-l]'); if (!b) return;
  if (b.dataset.l !== undefined) { const l = b.dataset.l; n.labels = n.labels.includes(l) ? n.labels.filter(x => x !== l) : [...n.labels, l]; edChanged(); b.classList.toggle('on'); renderNav(); return; }
  const a = b.dataset.e;
  if (a === 'close') return closeEd();
  if (a === 'kind') { toggleKind(n); edChanged(); drawEd(); return; }
  if (a === 'color') return openPop(b, n);
  if (a === 'img') return $('#imgin').click();
  if (!S.notes.includes(n)) { if (a === 'trash') return closeEd(true); touch(n); S.notes.unshift(n); save(n); }
  act(a, n, b);
});
/* 이미지 첨부: 편집기에서 Ctrl+V·끌어놓기·버튼, 목록에서 Ctrl+V 하면 이미지가 든 새 메모 */
const redrawImgs = () => { const box = $('#win #imgs'); if (box) box.innerHTML = imgsHtml(S.ed); };
async function addEdImages(files) {
  if (!S.ed || !files.length) return;
  const r = await attachImages(() => S.ed, files);
  if (r.added) { edChanged(); redrawImgs(); }
  if (r.added || r.skipped) toast(attachMsg(r));
}
function takeImages(files, e) {
  if (!files.length || (e.target && e.target.id === 'q') || S.view === 'settings' || !S.user) return;
  if (!S.ed) { if (S.view === 'trash' || S.view === 'archive') return; newNote('text'); }
  e.preventDefault(); addEdImages(files);
}
document.addEventListener('paste', e => takeImages(clipImages(e), e));
document.addEventListener('drop', e => takeImages(dropImages(e), e));
$('#imgin').onchange = e => { const f = [...e.target.files]; e.target.value = ''; addEdImages(f); };
$('#lbx').onclick = () => $('#lbx').classList.remove('on');

function closeEd(discard) {
  const n = S.ed; if (!n) return; edFlush(); $('#ov').classList.remove('on'); $('#pop').classList.remove('on');
  if (discard !== true && S.notes.includes(n)) {
    if (isEmpty(n)) { memo.remove(n.id); toast('빈 메모를 삭제했습니다'); }
    else { if (n.kind === 'list') { const k = n.items.filter(i => i.t.trim() || i.d); if (k.length && k.length !== n.items.length) { n.items = k; save(n); } } }
  }
  S.ed = null; S.edNew = false; render();
}
if (MAC) $('#q').placeholder = '메모 검색 (⌘F)';
$('#ov').addEventListener('pointerdown', e => { if (e.target.id === 'ov') closeEd(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if ($('#lbx').classList.contains('on')) return $('#lbx').classList.remove('on'); if ($('#pop').classList.contains('on')) return $('#pop').classList.remove('on'); if (S.ed) return closeEd(); if (S.view === 'settings') return openSettings(false); return; }
  if (MOD(e) && !e.shiftKey && (e.key === 'f' || e.key === 'F')) { e.preventDefault(); $('#q').focus(); $('#q').select(); }
  if (MOD(e) && !e.shiftKey && (e.key === 'n' || e.key === 'N') && !S.ed) { e.preventDefault(); newNote('text'); }
});

/* ---------- 내보내기 / 가져오기 ---------- */
function exportJson() {
  const data = JSON.stringify({ schema: 'sid-memo/1', exportedAt: new Date().toISOString(), labels: S.labels, notes: S.notes }, null, 2);
  navigator.clipboard.writeText(data).then(() => toast(`메모 ${S.notes.length}개를 JSON으로 복사했습니다`), () => toast('클립보드에 복사하지 못했습니다'));
}
$('#imp').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const d = JSON.parse(await f.text()); const arr = (Array.isArray(d) ? d : d.notes || []).map(norm).filter(Boolean); let add = 0;
    await memo.backupNow().catch(() => {}); // 가져오기 전에 지금 상태를 백업
    for (const n of arr) { const c = find(n.id); if (c) { if (n.updatedAt > c.updatedAt) memo.upsert(n); } else { memo.upsert(n); add++; } }
    if (Array.isArray(d.labels)) memo.labels([...new Set([...S.labels, ...d.labels.filter(x => typeof x === 'string')])]);
    toast(`새 메모 ${add}개를 가져왔습니다`);
  } catch { toast('JSON 파일을 읽지 못했습니다'); }
};

/* ---------- 로그인 ---------- */
$('#lf').addEventListener('submit', async e => {
  e.preventDefault(); $('#le').textContent = ''; $('#lb').disabled = true;
  const r = await memo.login($('#em').value.trim(), $('#pw').value);
  $('#lb').disabled = false; if (r && r.error) $('#le').textContent = r.error === 'Invalid login credentials' ? '이메일 또는 비밀번호가 맞지 않습니다' : r.error; else $('#pw').value = '';
});
$('#gl').onclick = async () => { $('#le').textContent = ''; const r = await memo.loginGoogle(); if (r && r.error) $('#le').textContent = r.error; };

/* 메모리 표시: 창이 보일 때만 10초마다 */
const memHist = [];
const memTick = async () => { if (document.hidden || !S.user) return; try { S.mem = await memo.metrics(); memHist.push(S.mem.mb); if (memHist.length > 36) memHist.shift(); if (S.view === 'settings') drawMem(); } catch {} };
setInterval(memTick, 10000); setTimeout(memTick, 1500); document.addEventListener('visibilitychange', memTick);

/* ---------- 설정 (메인 영역에 표시) ---------- */
let prevView = 'notes';
function openSettings(on) {
  if (on) { if (S.view !== 'settings') prevView = S.view; S.view = 'settings'; if (S.ed) closeEd(); render(); memTick(); loadBk(); $('#main').scrollTop = 0; }
  else { S.view = prevView || 'notes'; render(); }
}
function updText(u) {
  const st = u.state, at = u.checkedAt ? ' · 마지막 확인 ' + when(u.checkedAt) : '';
  if (st === 'ready') return [`새 버전 ${u.version} 준비됨`, `지금 ${S.version}`];
  if (st === 'downloading') return [`새 버전 ${u.version || ''} 받는 중…`, `지금 ${S.version}`];
  if (st === 'checking') return ['확인 중…', `지금 ${S.version}`];
  if (st === 'latest') return ['최신 버전', `지금 ${S.version}${at}`];
  if (st === 'error') return ['확인하지 못했어요', '인터넷 연결을 확인해 주세요'];
  if (st === 'dev') return ['개발 버전', '설치한 앱에서만 확인돼요'];
  return [`버전 ${S.version}`, at.replace(' · ', '')];
}
const MEM_PARTS = [['tab', '메모 화면', '#8fb51b'], ['browser', '앱 본체', '#3c3c3c'], ['gpu', '그래픽', '#d6c43a'], ['other', '기타', '#b9bdb0']];
function memHtml() {
  const m = S.mem;
  if (!m) return '<div class="memv"><b>…</b></div>';
  const tot = m.mb || 1, cap = Math.max(300, Math.ceil(Math.max(...memHist, tot) / 100) * 100);
  const seg = MEM_PARTS.map(([k, l, c]) => ({ l, c, v: (m.parts && m.parts[k]) || 0 })).filter(x => x.v > 0);
  const W = 300, H = 56, pts = memHist.length > 1 ? memHist.map((v, i) => `${(i / (memHist.length - 1)) * W},${H - (v / cap) * H}`).join(' ') : '';
  return `<div class="memv"><b>${tot}</b><span>MB</span><em>${m.procs}개 프로세스</em></div>
    <div class="membar" role="img" aria-label="메모리 ${tot}MB 중 ${seg.map(x => x.l + ' ' + x.v + 'MB').join(', ')}">${seg.map(x => `<i style="width:${(x.v / tot) * 100}%;background:${x.c}"></i>`).join('')}</div>
    <div class="memleg">${seg.map(x => `<span><i style="background:${x.c}"></i>${x.l} <b>${x.v}MB</b></span>`).join('')}</div>
    ${pts ? `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="최근 메모리 변화"><polyline points="0,${H} ${pts} ${W},${H}" fill="rgba(143,181,27,.16)" stroke="none"/><polyline points="${pts}" fill="none" stroke="#8fb51b" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><div class="memax"><span>최근 ${Math.round(memHist.length * 10 / 60) || 1}분</span><span>최대 ${Math.max(...memHist)}MB</span></div>` : ''}`;
}
function drawMem() { const el = $('#memcard'); if (el) el.innerHTML = memHtml(); }
const fmtSize = b => (b >= 1048576 ? (b / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(b / 1024)) + 'KB');
async function loadBk() { try { S.bk = await memo.backupInfo(); } catch {} if (S.view === 'settings') renderSoon(); }
function bkHtml() {
  const b = S.bk; if (!b) return '<p class="meta2">불러오는 중…</p>';
  const last = b.last.at ? `마지막 백업 ${when(b.last.at)} · 메모 ${b.last.count}개` : '아직 백업이 없어요 (앱을 켜고 20초 뒤 처음 만들어져요)';
  return `<p class="meta2">${esc(last)}</p>${b.last.error ? `<p class="meta2 warn">${esc(b.last.error)}</p>` : ''}
    <div class="bkdir" title="${esc(b.dir)}">${I('fold')}<span>${esc(b.dir)}</span></div>
    <div class="brow"><button class="btn" id="bknow">${I('arc')}지금 백업</button><button class="btn" id="bkopen">${I('fold')}폴더 열기</button><button class="btn" id="bkdir">위치 변경</button>${b.custom ? '<button class="btn" id="bkreset">기본 위치로</button>' : ''}</div>
    ${b.list.length ? `<div class="bklist">${b.list.map(x => `<div class="bkr"><span class="d">${esc(when(x.at))}</span><span class="c">메모 ${x.count}개 · ${fmtSize(x.size)}</span><button class="btn sm" data-bk="${esc(x.file)}">복원</button></div>`).join('')}</div>` : ''}
    <p class="meta2 small">앱을 켠 20초 뒤, 3시간마다, 앱을 끌 때 저장해요(바뀐 내용이 있을 때만). 최근 3개와 하루 1개씩 14일치를 보관해요.</p>`;
}
function renderSettings() {
  const u = S.upd, ready = u.state === 'ready', [ut, us] = updText(u), busy = u.state === 'checking' || u.state === 'downloading';
  const email = S.user ? S.user.email : '';
  $('#main').innerHTML = `<div class="top"><h1>설정</h1></div>
  <div class="sgrid">
    <section class="card2 upd">
      <div class="ico"><svg class="i${busy ? ' spin' : ''}" viewBox="0 0 24 24" style="width:22px;height:22px"><path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/></svg>${ready ? '<span class="reddot"></span>' : ''}</div>
      <div class="t"><b>${esc(ut)}</b><span>${esc(us)}</span></div>
      <button class="btn" id="chk"${busy ? ' disabled' : ''}>업데이트 확인</button>
      ${ready ? `<button class="btn pri" id="apply">${MAC ? '다운로드 페이지 열기' : '적용하고 다시 시작'}</button>` : ''}
    </section>
    <section class="card2">
      <div class="row2"><div class="t"><b>${MAC ? '로그인 시 실행' : '윈도우 시작 시 실행'}</b></div><button class="swi" role="switch" id="auto" aria-checked="${S.autoStart}" aria-label="${MAC ? '로그인 시 실행' : '윈도우 시작 시 실행'}"></button></div>
      <div class="row2"><div class="t"><b>단축키</b></div><span>새 메모 <kbd>${MAC ? '⌃⇧N' : 'Ctrl+Shift+N'}</kbd></span><span>목록 <kbd>${MAC ? '⌃⇧M' : 'Ctrl+Shift+M'}</kbd></span></div>
    </section>
    <section class="card2 mem"><h2>메모리 사용</h2><div id="memcard">${memHtml()}</div></section>
    <section class="card2"><h2>데이터</h2>
      <p class="meta2">메모 ${S.notesCount || 0}개 · ${S.status === 'synced' ? (S.pending ? '저장 중' : '클라우드 저장됨') : '오프라인'}</p>
      <div class="brow"><button class="btn" id="exp">${I('cp')}JSON 복사</button><button class="btn" id="impb">${I('up')}JSON 가져오기</button></div>
    </section>
    <section class="card2 bk"><h2>자동 백업</h2>${bkHtml()}</section>
    <section class="card2"><h2>계정</h2>
      <div class="acct"><span class="av">${esc((email[0] || '?').toUpperCase())}</span><b style="font-weight:500">${esc(email)}</b></div>
      <button class="btn" id="out">${I('out')}로그아웃</button>
    </section>
  </div>`;
}
$('#main').addEventListener('click', e => {
  if (S.view !== 'settings') return;
  const t = e.target;
  if (t.closest('#chk')) return memo.checkUpdate();
  if (t.closest('#apply')) return memo.installUpdate();
  if (t.closest('#auto')) return memo.setAutoStart(!S.autoStart);
  if (t.closest('#exp')) return exportJson();
  if (t.closest('#impb')) return $('#imp').click();
  if (t.closest('#out')) { openSettings(false); memo.logout(); }
  if (t.closest('#bknow')) return memo.backupNow().then(r => { S.bk = r.info; toast(r.ok ? '백업을 만들었습니다' : '백업할 메모가 없거나 저장하지 못했습니다'); renderSoon(); });
  if (t.closest('#bkopen')) return memo.backupOpen();
  if (t.closest('#bkdir')) return memo.backupChoose().then(i => { S.bk = i; renderSoon(); });
  if (t.closest('#bkreset')) return memo.backupChoose(true).then(i => { S.bk = i; renderSoon(); });
  const rb = t.closest('[data-bk]');
  if (rb) memo.backupRestore(rb.dataset.bk).then(r => {
    if (!r || r.cancel) return;
    if (r.error) return toast('복원하지 못했습니다: ' + r.error);
    S.bk = r.info; toast(`메모 ${r.count}개를 복원했습니다`); renderSoon();
  });
});
memo.onOpenSettings && memo.onOpenSettings(() => openSettings(true));
}
