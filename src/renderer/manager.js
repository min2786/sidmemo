/* SID 메모 - 관리 창 */
{
const S = { notes: [], labels: [], projects: [], view: 'notes', q: '', layout: localStorage.getItem('layout') === 'list' ? 'list' : 'grid', ed: null, edNew: false, user: null, onTop: false, autoStart: false, status: 'offline', pending: 0, authReady: false };
const find = id => S.notes.find(n => n.id === id);
const pname = id => { const p = S.projects.find(x => x.id === id); return p ? p.name : id; };
const save = n => { if (!n.draft) memo.upsert(JSON.parse(JSON.stringify(n))); };
const touch = n => { n.updatedAt = Date.now(); };

function apply(s) {
  S.notes = s.notes.filter(n => !n.draft).map(n => (S.ed && S.ed.id === n.id ? S.ed : n));
  Object.assign(S, { labels: s.labels, projects: s.projects, user: s.user, onTop: s.onTop, autoStart: s.autoStart, status: s.status, pending: s.pending, authReady: s.authReady, update: s.update, version: s.version });
  $('#login').classList.toggle('on', S.authReady && !S.user);
  const st = $('#st'), off = S.status !== 'synced';
  st.className = 'pill ' + (S.status === 'synced' ? 'ok' : S.status === 'offline' ? 'err' : '');
  st.querySelector('span').textContent = S.status === 'synced' ? (S.pending ? '저장 중…' : '동기화됨') : S.status === 'syncing' ? '동기화 중…' : S.status === 'signed-out' ? '로그인 필요' : `오프라인${S.pending ? ` · 대기 ${S.pending}개` : ''}`;
  st.title = off ? '인터넷이 연결되면 자동으로 올라갑니다' : '';
  render();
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
const navBtn = (v, icon, label, cnt) => `<button class="n${S.view === v ? ' on' : ''}" data-nav="${esc(v)}">${I(icon)}<span>${esc(label)}</span>${cnt ? `<span class="cnt">${cnt}</span>` : ''}</button>`;
function renderNav() {
  const live = S.notes.filter(n => !n.trashed), labs = allLabels(), prj = usedProjects();
  $('#nav').innerHTML = navBtn('notes', 'note', '메모', live.filter(n => !n.archived).length) +
    navBtn('desk', 'mon', '바탕화면에 띄운 메모', live.filter(n => n.desk && n.desk.on && !n.archived).length) +
    `<div class="h">라벨</div>` + labs.map(l => navBtn('label:' + l, 'tag', l, live.filter(n => n.labels.includes(l)).length)).join('') +
    (labs.length ? '' : `<div class="tip">메모를 열어 라벨을 추가해 보세요.</div>`) +
    `<div class="h">프로젝트</div>` + prj.map(p => navBtn('project:' + p, 'fold', pname(p), live.filter(n => n.projectId === p).length)).join('') +
    (prj.length ? '' : `<div class="tip">메모를 열어 SID PMS 프로젝트를 연결하면 여기에 모입니다.</div>`) +
    `<div class="h">정리</div>` + navBtn('archive', 'arc', '보관함', live.filter(n => n.archived).length) + navBtn('trash', 'del', '휴지통', S.notes.filter(n => n.trashed).length) +
    `<div class="tools">
      <button class="tg2${S.onTop ? ' on' : ''}" id="ontop">${I('top')}<span>메모 항상 위</span><span class="sw2"></span></button>
      <button class="tg2${S.autoStart ? ' on' : ''}" id="auto">${I('pow')}<span>윈도우 시작 시 실행</span><span class="sw2"></span></button>
      <button class="n" id="exp">${I('cp')}<span>JSON 복사</span></button>
      <button class="n" id="impb">${I('up')}<span>JSON 가져오기</span></button>
      ${S.update ? `<button class="btn pri" id="upd" style="width:100%;justify-content:center;margin:4px 0">${I('sync')}업데이트 v${esc(S.update)} 적용</button>` : ''}
      ${S.user ? `<div class="who" title="${esc(S.user.email)}">${esc(S.user.email)} · v${esc(S.version || '')}</div><div class="who" id="mem" title="SID 메모 전체(모든 메모 창 포함)가 쓰는 메모리">메모리 ${S.mem ? S.mem.mb + 'MB' : '…'}</div><button class="n" id="out">${I('out')}<span>로그아웃</span></button>` : ''}
    </div>`;
}
function card(n) {
  const it = n.items, open = it.filter(i => !i.d), done = it.filter(i => i.d);
  let body = '';
  if (n.kind === 'list') { const show = [...open, ...done].slice(0, 8); body = show.map(i => `<div class="ck${i.d ? ' d' : ''}" data-act="tick" data-i="${esc(i.id)}"><span class="bx">${i.d ? I('chk') : ''}</span><span>${hl(i.t)}</span></div>`).join('') + (it.length > 8 ? `<div class="more">외 ${it.length - 8}개 항목</div>` : ''); }
  else if (n.body) body = `<div class="tx">${hl(n.body)}</div>`;
  const tr = n.trashed, on = n.desk && n.desk.on;
  const acts = tr ? `<button class="ib" data-act="restore" title="복원">${I('res')}</button><button class="ib" data-act="purge" title="영구 삭제">${I('x')}</button>` :
    `<button class="ib" data-act="desk" title="${on ? '바탕화면에서 내리기' : '바탕화면에 띄우기'}">${I('mon')}</button><button class="ib" data-act="color" title="색상">${I('pal')}</button><button class="ib" data-act="archive" title="${n.archived ? '보관 해제' : '보관'}">${I('arc')}</button><button class="ib" data-act="trash" title="삭제">${I('del')}</button>`;
  return `<article class="card c-${n.color}" data-id="${esc(n.id)}" tabindex="0"><div class="strip"></div>${tr ? '' : `<button class="ib pin${n.pinned ? ' on' : ''}" data-act="pin" title="${n.pinned ? '고정 해제' : '고정'}">${I('pin')}</button>`}
<div class="in" style="${textStyle(n)}">${n.title ? `<h3>${hl(n.title)}</h3>` : ''}${body || (n.title ? '' : '<div class="tx" style="opacity:.5">빈 메모</div>')}
${n.labels.length || n.projectId || on ? `<div class="chips">${on ? '<span class="chip">바탕화면</span>' : ''}${n.projectId ? `<span class="chip pj">${esc(pname(n.projectId))}</span>` : ''}${n.labels.map(l => `<span class="chip">${esc(l)}</span>`).join('')}</div>` : ''}</div><div class="acts">${acts}</div></article>`;
}
function render() {
  renderNav(); document.body.classList.toggle('list', S.layout === 'list'); $('#lay').innerHTML = I(S.layout === 'grid' ? 'rows' : 'grid');
  const v = S.view, ns = S.notes.filter(n => (v === 'desk' ? !n.trashed && !n.archived && n.desk && n.desk.on : inView(n, v)) && match(n, S.q)).sort((a, b) => b.createdAt - a.createdAt);
  const title = v === 'notes' ? '메모' : v === 'desk' ? '바탕화면에 띄운 메모' : v === 'archive' ? '보관함' : v === 'trash' ? '휴지통' : v.startsWith('project:') ? pname(v.slice(8)) : v.slice(6);
  const canNew = v !== 'trash' && v !== 'archive';
  let h = `<div class="top"><h1>${esc(title)}</h1><span class="sp"></span>${v === 'trash' && ns.length ? `<span class="pill">7일이 지난 메모는 자동 삭제</span><button class="btn" id="empty">휴지통 비우기</button>` : ''}${canNew ? `<button class="btn" id="newd">${I('mon')}바탕화면 메모</button><button class="btn pri" id="new2">${I('plus')}새 메모</button>` : ''}</div>`;
  if (canNew) h += `<div class="composer"><button class="go" id="new">메모 작성…</button><button class="ib" id="newl" title="새 체크리스트">${I('lst')}</button></div>`;
  const pin = ns.filter(n => n.pinned && !n.trashed), rest = ns.filter(n => !(n.pinned && !n.trashed));
  if (!ns.length) h += `<div class="empty"><div class="stk c-yellow"><i class="c-pink"></i><i class="c-blue"></i><i></i></div>${S.q ? '검색 결과가 없습니다.' : v === 'trash' ? '휴지통이 비어 있습니다.' : v === 'archive' ? '보관한 메모가 없습니다.' : v === 'desk' ? '카드의 모니터 아이콘을 누르면 메모가 바탕화면에 창으로 뜹니다.' : '첫 메모를 붙여 보세요. Ctrl+Shift+N 으로 어디서든 바탕화면 메모를 만들 수 있어요.'}</div>`;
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
  if (e.target.closest('#ontop')) return memo.setOnTop(!S.onTop);
  if (e.target.closest('#auto')) return memo.setAutoStart(!S.autoStart);
  if (e.target.closest('#exp')) return exportJson();
  if (e.target.closest('#impb')) return $('#imp').click();
  if (e.target.closest('#out')) { memo.logout(); }
  if (e.target.closest('#upd')) memo.installUpdate();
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
function edChanged() {
  const n = S.ed; touch(n);
  if (!S.notes.includes(n)) { if (isEmpty(n)) return; S.notes.unshift(n); }
  save(n); const w = $('#win .when'); if (w) w.textContent = '수정됨 ' + when(n.updatedAt);
}
function drawEd() {
  const n = S.ed, w = $('#win'); w.className = 'win c-' + n.color; w.style.cssText = textStyle(n);
  const labs = [...new Set([...allLabels(), ...n.labels])], on = n.desk && n.desk.on;
  const prjOpts = S.projects.map(p => `<option value="${esc(p.id)}"${n.projectId === p.id ? ' selected' : ''}>${esc(p.name)}${p.state ? ' · ' + esc(p.state) : ''}</option>`).join('');
  const orphan = n.projectId && !S.projects.some(p => p.id === n.projectId) ? `<option value="${esc(n.projectId)}" selected>${esc(n.projectId)}</option>` : '';
  w.innerHTML = `<div class="bar"><button class="ib${n.pinned ? ' on' : ''}" data-e="pin" title="고정">${I('pin')}</button><button class="ib" data-e="kind" title="${n.kind === 'list' ? '일반 메모로' : '체크리스트로'}">${I(n.kind === 'list' ? 'txt' : 'lst')}</button><button class="ib" data-e="color" data-act="color" title="색상">${I('pal')}</button><button class="ib${on ? ' on' : ''}" data-e="desk" title="바탕화면에 띄우기">${I('mon')}</button><button class="ib${n.archived ? ' on' : ''}" data-e="archive" title="보관">${I('arc')}</button><button class="ib" data-e="trash" title="삭제">${I('del')}</button><span class="sp"></span><button class="ib" data-e="close" title="닫기 (Esc)">${I('x')}</button></div>
<div class="sc"><input class="ttl" placeholder="제목" value="${esc(n.title)}">${n.kind === 'list' ? `<div class="items">${itemsHtml(n)}</div>` : `<textarea placeholder="메모 작성…">${esc(n.body)}</textarea>`}</div>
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
  if (f || tc) { if (f) stepFont(n, +f.dataset.fs, 16); else n.textColor = tc.dataset.tc || null; edChanged(); drawEd(); render(); return; }
  const b = e.target.closest('[data-e],[data-l]'); if (!b) return;
  if (b.dataset.l !== undefined) { const l = b.dataset.l; n.labels = n.labels.includes(l) ? n.labels.filter(x => x !== l) : [...n.labels, l]; edChanged(); b.classList.toggle('on'); renderNav(); return; }
  const a = b.dataset.e;
  if (a === 'close') return closeEd();
  if (a === 'kind') { toggleKind(n); edChanged(); drawEd(); return; }
  if (a === 'color') return openPop(b, n);
  if (!S.notes.includes(n)) { if (a === 'trash') return closeEd(true); touch(n); S.notes.unshift(n); save(n); }
  act(a, n, b);
});
function closeEd(discard) {
  const n = S.ed; if (!n) return; $('#ov').classList.remove('on'); $('#pop').classList.remove('on');
  if (discard !== true && S.notes.includes(n)) {
    if (isEmpty(n)) { memo.remove(n.id); toast('빈 메모를 삭제했습니다'); }
    else { if (n.kind === 'list') { const k = n.items.filter(i => i.t.trim() || i.d); if (k.length && k.length !== n.items.length) { n.items = k; save(n); } } }
  }
  S.ed = null; S.edNew = false; render();
}
$('#ov').addEventListener('pointerdown', e => { if (e.target.id === 'ov') closeEd(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if ($('#pop').classList.contains('on')) return $('#pop').classList.remove('on'); if (S.ed) return closeEd(); return; }
  if (e.ctrlKey && !e.shiftKey && (e.key === 'f' || e.key === 'F')) { e.preventDefault(); $('#q').focus(); $('#q').select(); }
  if (e.ctrlKey && !e.shiftKey && (e.key === 'n' || e.key === 'N') && !S.ed) { e.preventDefault(); newNote('text'); }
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
const memTick = async () => { if (document.hidden || !S.user) return; try { S.mem = await memo.metrics(); const el = $('#mem'); if (el) el.textContent = '메모리 ' + S.mem.mb + 'MB'; } catch {} };
setInterval(memTick, 10000); setTimeout(memTick, 1500); document.addEventListener('visibilitychange', memTick);
}
