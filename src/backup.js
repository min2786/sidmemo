// 자동 백업: 메모 전체를 JSON 파일로 저장 (바뀐 내용이 있을 때만). 최근 3개 + 하루 1개씩 14일 보관
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const NAME = /^memo-(\d{4}-\d{2}-\d{2})_(\d{4})-(\d+)\.json$/;   // memo-날짜_시분-메모수.json (메모 수를 이름에 넣어 목록을 빨리 보여줌)
const KEEP_RECENT = 3, KEEP_DAYS = 14;
const p2 = n => String(n).padStart(2, '0');

class Backup {
  // store: 메모 저장소 / dir(): 저장 폴더 / base(): 기본 폴더 / meta: {get,set} 마지막 백업 정보 보관
  constructor(store, { dir, base, meta }) { this.store = store; this.dir = dir; this.base = base; this.meta = meta; }

  notes() { return [...this.store.notes.values()].filter(n => !n.draft).sort((a, b) => (a.id < b.id ? -1 : 1)); }

  // 새 백업 파일을 만든다. force가 아니면 마지막 백업과 내용이 같을 때 건너뜀. 만든 정보 또는 null
  run(force) {
    const s = this.store; if (!s.user) return null;
    const notes = this.notes(); if (!notes.length) return null;
    const body = JSON.stringify(notes), hash = crypto.createHash('sha1').update(body).digest('hex');
    const last = this.meta.get() || {};
    if (!force && last.hash === hash) return null;
    const d = new Date(), name = `memo-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}-${notes.length}.json`;
    const text = `{"schema":"sid-memo-backup/1","createdAt":${JSON.stringify(d.toISOString())},"labels":${JSON.stringify(s.labels)},"notes":${body}}`;
    let dir = this.dir(), err = '';
    for (const tryDir of dir === this.base() ? [dir] : [dir, this.base()]) {   // 지정한 폴더에 못 쓰면 기본 폴더에 저장
      try {
        fs.mkdirSync(tryDir, { recursive: true });
        const f = path.join(tryDir, name), t = f + '.tmp';
        fs.writeFileSync(t, text); fs.renameSync(t, f);
        this.prune(tryDir);
        const info = { at: d.getTime(), hash, file: name, count: notes.length, dir: tryDir, error: err };
        this.meta.set(info); return info;
      } catch (e) { err = '백업 폴더에 저장하지 못했습니다: ' + e.message; dir = tryDir; }
    }
    this.meta.set({ ...last, error: err }); return null;
  }

  // 지정한 폴더에 못 써서 기본 폴더에 저장했다면 그쪽을 보여줌
  cur() { const l = this.meta.get() || {}; return l.error && l.dir ? l.dir : this.dir(); }

  files(dir = this.cur()) { try { return fs.readdirSync(dir).filter(f => NAME.test(f)).sort().reverse(); } catch { return []; } }

  prune(dir) {
    const all = this.files(dir), keep = new Set(all.slice(0, KEEP_RECENT)), days = new Set();
    for (const f of all) { const day = NAME.exec(f)[1]; if (!days.has(day) && days.size < KEEP_DAYS) { days.add(day); keep.add(f); } }
    for (const f of all) if (!keep.has(f)) { try { fs.unlinkSync(path.join(dir, f)); } catch {} }
  }

  info() {
    const dir = this.cur(), all = this.files(dir), last = this.meta.get() || {};
    const list = all.slice(0, 8).map(f => {
      const m = NAME.exec(f); let size = 0; try { size = fs.statSync(path.join(dir, f)).size; } catch {}
      return { file: f, at: new Date(`${m[1]}T${m[2].slice(0, 2)}:${m[2].slice(2)}:00`).getTime(), count: +m[3], size };
    });
    return { dir, last: { at: last.at || (list[0] && list[0].at) || 0, count: last.count || (list[0] && list[0].count) || 0, error: last.error || '' }, list, total: all.length };
  }

  // 백업 파일 읽기 (파일 이름 형식이 맞는 것만 허용)
  read(file) {
    if (!NAME.test(String(file))) throw new Error('백업 파일 이름이 올바르지 않습니다');
    const d = JSON.parse(fs.readFileSync(path.join(this.cur(), file), 'utf8'));
    return { labels: Array.isArray(d.labels) ? d.labels.filter(x => typeof x === 'string') : [], notes: Array.isArray(d.notes) ? d.notes : [], createdAt: d.createdAt };
  }

  // 복원: 백업에 있는 메모를 그 내용으로 되돌림 (지금 상태는 먼저 백업해 둠). 백업에 없는 메모는 그대로 둠
  restore(file, norm) {
    const b = this.read(file); this.run(true);
    const now = Date.now(); let n = 0;
    for (const raw of b.notes) {
      const x = norm(raw); if (!x) continue;
      this.store.upsert({ ...x, updatedAt: now + n, trashedAt: x.trashed ? now : 0 }); n++;   // 휴지통 메모는 7일 더 보관
    }
    if (b.labels.length) this.store.setLabels([...this.store.labels, ...b.labels]);
    return n;
  }
}
module.exports = Backup;
