/* 화면 공용: 아이콘, 이스케이프, 체크리스트 */
const P = {
  pin: '<path d="M15 3 21 9l-3 1-4 4 .5 4.5L13 20l-4-4-5 5M9 16l-5-5 1.5-1.5L10 10l4-4 1-3"/>',
  pal: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.2-1-1.6-1-2.6 0-.9.7-1.6 1.7-1.6H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3Z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
  arc: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>',
  del: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  res: '<path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4"/>',
  lst: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17"/>',
  txt: '<path d="M4 6h16M4 12h16M4 18h10"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  note: '<path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5"/>', tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>',
  fold: '<path d="M3 6h7l2 2h9v11H3z"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  rows: '<rect x="4" y="5" width="16" height="5" rx="1"/><rect x="4" y="14" width="16" height="5" rx="1"/>', chk: '<path d="m5 12 5 5 9-10"/>',
  cp: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  up: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>', mon: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  dots: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  out: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>', top: '<path d="M5 4h14M12 20V9M7 13l5-5 5 5"/>', pow: '<path d="M12 3v8M6.3 6.3a8 8 0 1 0 11.4 0"/>', sync: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/>'
};
const I = k => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${P[k]}</svg>`;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = t => new Date(t).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const { COLORS, uid, norm, isEmpty, toggleKind, TEXT_COLORS, FS_DEFAULT, FS_MIN, FS_MAX, textStyle } = window.Model;
/* 글자 크기·색 조절 (data-fs="-1|1|0", data-tc="#rrggbb|") */
function fontCtl(n, base) {
  const fs = n.fontSize || base;
  return `<div class="fsr"><button class="fb" data-fs="-1" title="글자 작게 (Ctrl+-)">가-</button><span class="fv">${fs}px</span><button class="fb" data-fs="1" title="글자 크게 (Ctrl++)">가+</button><button class="fb" data-fs="0" title="기본 크기 (Ctrl+0)" style="width:auto;padding:0 8px;font-weight:400;font-size:12px">기본</button></div>`;
}
function colorCtl(n) {
  return `<div class="tcs">${TEXT_COLORS.map(([c, l]) => `<button class="tc${c ? '' : ' auto'}${(n.textColor || null) === c ? ' on' : ''}" data-tc="${c || ''}" title="${l}" aria-label="글자 색 ${l}"${c ? ` style="background:${c}"` : ''}></button>`).join('')}</div>`;
}
function stepFont(n, d, base) { const cur = n.fontSize || base; const nx = d === 0 ? null : Math.min(FS_MAX, Math.max(FS_MIN, cur + d * (cur >= 24 ? 4 : cur >= 18 ? 2 : 1))); n.fontSize = nx === base ? null : nx; }

function itemsHtml(n) {
  const o = n.items.filter(i => !i.d), d = n.items.filter(i => i.d);
  const row = i => `<div class="it${i.d ? ' d' : ''}" data-i="${esc(i.id)}"><input type="checkbox"${i.d ? ' checked' : ''} aria-label="완료"><input type="text" value="${esc(i.t)}" placeholder="항목"><button class="ib x" data-x title="항목 삭제">${I('x')}</button></div>`;
  return o.map(row).join('') + `<button class="addi" data-add>${I('plus')}항목 추가</button>` + (d.length ? `<div class="done-h">완료된 항목 ${d.length}개</div>` + d.map(row).join('') : '');
}
/* 체크리스트 편집: container 안의 .it 들을 다룸. changed(n) 호출 후 redraw(focusId) */
function bindItems(container, getNote, changed, redraw) {
  container.addEventListener('input', e => {
    const n = getNote(), r = e.target.closest('.it'); if (!n || !r || e.target.type !== 'text') return;
    const i = n.items.find(x => x.id === r.dataset.i); if (i) { i.t = e.target.value; changed(n); }
  });
  container.addEventListener('change', e => {
    const n = getNote(), r = e.target.closest('.it'); if (!n || !r || e.target.type !== 'checkbox') return;
    const i = n.items.find(x => x.id === r.dataset.i); if (i) { i.d = e.target.checked; changed(n); redraw(); }
  });
  container.addEventListener('keydown', e => {
    const n = getNote(), r = e.target.closest('.it'); if (!n || !r || e.target.type !== 'text') return;
    const idx = n.items.findIndex(x => x.id === r.dataset.i);
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const ni = { id: uid(), t: '', d: false }; n.items.splice(idx + 1, 0, ni); changed(n); redraw(ni.id); }
    else if (e.key === 'Backspace' && !e.target.value && n.items.length > 1) {
      e.preventDefault(); const op = n.items.filter(x => !x.d), prev = op[op.findIndex(x => x.id === r.dataset.i) - 1];
      n.items.splice(idx, 1); changed(n); redraw(prev && prev.id);
    }
  });
  container.addEventListener('click', e => {
    const n = getNote(); if (!n) return;
    if (e.target.closest('[data-add]')) {
      const ni = { id: uid(), t: '', d: false }; const k = n.items.filter(x => !x.d).length; let pos = 0, c = 0;
      for (; pos < n.items.length && c < k; pos++) if (!n.items[pos].d) c++;
      n.items.splice(pos, 0, ni); changed(n); redraw(ni.id);
    } else if (e.target.closest('[data-x]')) {
      const r = e.target.closest('.it'); n.items = n.items.filter(x => x.id !== r.dataset.i); changed(n); redraw();
    }
  });
}
function focusItem(root, id) { const el = id && root.querySelector(`.it[data-i="${CSS.escape(id)}"] input[type=text]`); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
