/* SID 메모 데이터 모델 (메인 프로세스와 화면이 함께 씀)
 * note = { id, title, body, kind:'text'|'list', items:[{id,t,d}], color, pinned, archived,
 *          trashed, trashedAt, labels:[string], projectId:string|null (sidpms 프로젝트 id),
 *          taskId:string|null, fontSize:number|null (11~40), textColor:'#rrggbb'|null, desk:{on,x,y,w,h}|null (바탕화면 창),
 *          images:[{id,src:'data:image/webp;base64,…',w,h}] (줄여서 저장, 최대 5장), createdAt, updatedAt, v:1 }
 * Supabase: public.memo_notes(id, user_id, data jsonb = note, updated_at) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Model = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const COLORS = [['yellow', '노랑'], ['green', '초록'], ['pink', '분홍'], ['purple', '보라'], ['blue', '파랑'], ['gray', '회색'], ['charcoal', '먹색']];
  const CK = COLORS.map(c => c[0]);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const num = (v, d) => (Number.isFinite(+v) ? +v : d);
  const MAX_IMG = 5, IMG_SRC_MAX = 300000;           // 메모당 5장, 한 장은 base64 30만 자 이하(약 220KB)
  const okImg = i => i && typeof i.src === 'string' && i.src.length <= IMG_SRC_MAX && /^data:image\/(webp|jpeg|png);base64,/.test(i.src.slice(0, 40));
  function norm(n) {
    if (!n || typeof n !== 'object' || !n.id) return null;
    const d = n.desk && typeof n.desk === 'object' ? n.desk : null;
    return {
      id: String(n.id).replace(/[^\w.~:@+-]/g, '').slice(0, 60) || uid(),
      title: String(n.title || ''),
      body: String(n.body || ''),
      kind: n.kind === 'list' ? 'list' : 'text',
      items: Array.isArray(n.items) ? n.items.map(i => ({ id: String((i && i.id) || uid()), t: String((i && i.t) || ''), d: !!(i && i.d) })) : [],
      color: CK.includes(n.color) ? n.color : 'yellow',
      pinned: !!n.pinned, archived: !!n.archived, trashed: !!n.trashed, trashedAt: num(n.trashedAt, 0),
      labels: Array.isArray(n.labels) ? [...new Set(n.labels.filter(l => typeof l === 'string' && l.trim()).map(l => l.trim().slice(0, 40)))] : [],
      projectId: n.projectId ? String(n.projectId).slice(0, 80) : null,
      taskId: n.taskId ? String(n.taskId).slice(0, 80) : null,
      fontSize: Number.isFinite(+n.fontSize) && +n.fontSize ? Math.min(40, Math.max(11, Math.round(+n.fontSize))) : null,
      textColor: typeof n.textColor === 'string' && /^#[0-9a-f]{6}$/i.test(n.textColor) ? n.textColor.toLowerCase() : null,
      images: Array.isArray(n.images) ? n.images.filter(okImg).slice(0, MAX_IMG).map(i => ({ id: String(i.id || uid()).replace(/[^\w-]/g, '').slice(0, 40) || uid(), src: i.src, w: Math.round(num(i.w, 0)), h: Math.round(num(i.h, 0)) })) : [],
      desk: d ? { on: !!d.on, x: Math.round(num(d.x, 120)), y: Math.round(num(d.y, 120)), w: Math.min(1600, Math.max(200, Math.round(num(d.w, 280)))), h: Math.min(1600, Math.max(140, Math.round(num(d.h, 260)))) } : null,
      createdAt: num(n.createdAt, Date.now()), updatedAt: num(n.updatedAt, Date.now()), v: 1
    };
  }
  const isEmpty = n => !n.title.trim() && !n.body.trim() && !n.items.some(i => i.t.trim()) && !(n.images && n.images.length);
  function toggleKind(n) {
    if (n.kind === 'text') {
      n.items = n.body.split('\n').filter(s => s.trim()).map(t => ({ id: uid(), t: t.replace(/^\s*([-*•]|\[ ?\]|\[x\])\s*/i, ''), d: /^\s*\[x\]/i.test(t) }));
      if (!n.items.length) n.items = [{ id: uid(), t: '', d: false }];
      n.kind = 'list'; n.body = '';
    } else {
      n.body = n.items.filter(i => i.t.trim()).map(i => (i.d ? '[x] ' : '') + i.t).join('\n');
      n.items = []; n.kind = 'text';
    }
  }
  // 글자 색 (null = 기본)
  const TEXT_COLORS = [[null, '기본'], ['#1b1b1b', '검정'], ['#6b6b6b', '회색'], ['#d13438', '빨강'], ['#ca5010', '주황'], ['#107c10', '초록'], ['#0063b1', '파랑'], ['#8764b8', '보라'], ['#ffffff', '흰색']];
  const FS_DEFAULT = 15, FS_MIN = 11, FS_MAX = 40;
  const textStyle = n => (n.fontSize ? `--fs:${n.fontSize}px;` : '') + (n.textColor ? `--tc:${n.textColor};` : '');
  return { COLORS, CK, uid, norm, isEmpty, toggleKind, TEXT_COLORS, FS_DEFAULT, FS_MIN, FS_MAX, textStyle, MAX_IMG, IMG_SRC_MAX };
});
