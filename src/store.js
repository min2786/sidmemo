// 메모 저장소: 로컬 캐시(오프라인에서도 동작) + Supabase 동기화(실시간)
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const WebSocket = require('ws');
const { createClient } = require('@supabase/supabase-js');
const CFG = require('./config');
const crypto = require('crypto');
const { norm, uid } = require('./shared/model');

// 메모 내용 비교용 지문 (수정 시각·바탕화면 배치는 제외)
const sig = n => crypto.createHash('sha1').update(JSON.stringify([n.kind, n.title, n.body, n.items, n.color, n.pinned, n.archived, n.trashed, n.labels, n.projectId, n.taskId, n.fontSize, n.textColor, (n.images || []).map(i => i.id)])).digest('base64');

function readJson(f, d) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } }
function writeJson(f, v) { try { const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(v)); fs.renameSync(t, f); } catch (e) { console.error('write', f, e.message); } }

class Store extends EventEmitter {
  constructor(dir) {
    super();
    this.file = path.join(dir, 'cache.json');
    this.authFile = path.join(dir, 'auth.json');
    this.notes = new Map();
    this.labels = [];
    this.projects = [];
    this.dirty = new Set();      // 서버에 아직 안 올라간 메모
    this.deleted = new Set();    // 서버에서 지워야 할 메모
    this.ver = {};
    this.base = {};              // 마지막으로 확인한 서버 내용의 지문
    this.desk = {};              // 이 PC의 바탕화면 배치
    this.conflicts = {};         // 고르기를 기다리는 충돌
    this.rev = {};               // 다른 PC 수정을 받은 횟수
    this.sent = {};              // 최근에 올린 내용 지문(되돌아온 알림 구분)
    this.user = null;
    this.status = 'offline';
    this.channel = null;
    this.flushTimer = null;
    this.flushing = false;
    this.load();

    const af = this.authFile;
    const storage = {
      getItem: k => { const o = readJson(af, {}); return k in o ? o[k] : null; },
      setItem: (k, v) => { const o = readJson(af, {}); o[k] = v; writeJson(af, o); },
      removeItem: k => { const o = readJson(af, {}); delete o[k]; writeJson(af, o); }
    };
    this.sb = createClient(CFG.url, CFG.key, {
      auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'implicit' },
      realtime: { transport: WebSocket }
    });
    this.sb.auth.onAuthStateChange((_ev, session) => {
      const u = session ? session.user : null;
      const changed = (u && u.id) !== (this.user && this.user.id);
      this.user = u;
      if (changed) setTimeout(() => this.onUser(), 0); // 콜백 안에서 supabase 호출 금지(교착 방지)
      else if (!u) this.status = 'signed-out';
      this.authReady = true;
      this.emit('change');
    });
    setInterval(() => { if (this.dirty.size || this.deleted.size) this.flush(); }, 30000);
    this.purgeOld();
  }

  load() {
    const c = readJson(this.file, null);
    if (!c) return;
    this.cacheUid = c.uid || null;
    (c.notes || []).map(norm).filter(Boolean).forEach(n => this.notes.set(n.id, n));
    this.labels = (c.labels || []).filter(x => typeof x === 'string');
    this.projects = Array.isArray(c.projects) ? c.projects : [];
    (c.dirty || []).forEach(id => this.dirty.add(id));
    (c.deleted || []).forEach(id => this.deleted.add(id));
    this.base = c.base || {};
    this.conflicts = c.conflicts || {};
    this.desk = c.desk || Object.fromEntries([...this.notes.values()].filter(n => n.desk).map(n => [n.id, n.desk]));  // 예전 캐시에서 옮겨옴
    for (const [id, n] of this.notes) this.notes.set(id, this.withDesk(n));
  }
  save() { clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => this.saveNow(), 1500); }
  saveNow() {
    clearTimeout(this.saveTimer);
    writeJson(this.file, {
      uid: this.cacheUid, notes: [...this.notes.values()].filter(n => !n.draft), labels: this.labels, projects: this.projects,
      dirty: [...this.dirty], deleted: [...this.deleted], base: this.base, conflicts: this.conflicts, desk: this.desk
    });
  }
  setStatus(s) { if (this.status !== s) { this.status = s; this.emit('change'); } }

  snapshot() {
    return {
      notes: [...this.notes.values()].map(n => ({ ...n, rev: this.rev[n.id] || 0 })), labels: this.labels, projects: this.projects,
      user: this.user ? { id: this.user.id, email: this.user.email } : null,
      status: this.status, pending: this.dirty.size + this.deleted.size, authReady: !!this.authReady
    };
  }

  // ----- 화면에서 오는 변경 -----
  // 바탕화면 배치(desk)는 이 PC에만 저장. 서버에는 올리지 않음
  keepDesk(n) { if (n.desk) this.desk[n.id] = n.desk; else delete this.desk[n.id]; }
  withDesk(n) { return { ...n, desk: this.desk[n.id] || null }; }

  upsert(raw) {
    const n = norm(raw); if (!n) return;
    const cur = this.notes.get(n.id);
    this.keepDesk(n);
    const same = cur && !cur.draft && sig(cur) === sig(n);
    // 화면이 들고 있던 내용이 다른 PC 수정보다 옛것인데 내용이 다르면 덮어쓰지 말고 알림
    const stale = cur && !same && raw.rev !== undefined && raw.rev < (this.rev[n.id] || 0) && !this.conflicts[n.id];
    this.notes.set(n.id, n);
    if (same) { this.save(); this.emit('change'); return; }  // 창 이동처럼 내용이 그대로면 올릴 것 없음
    if (stale) this.conflict(n.id, cur);
    this.deleted.delete(n.id);
    this.dirty.add(n.id);
    this.ver[n.id] = (this.ver[n.id] || 0) + 1;
    this.save(); this.schedule(); this.emit('change');
  }
  remove(id) {
    this.notes.delete(id); this.dirty.delete(id); this.deleted.add(id); this.forget(id);
    this.save(); this.schedule(0); this.emit('change');
  }
  forget(id) { delete this.base[id]; delete this.conflicts[id]; delete this.desk[id]; delete this.sent[id]; }

  // ----- 다른 PC와 같은 메모를 고친 경우 -----
  // theirs: 다른 PC 내용(삭제했으면 null). 고를 때까지 올리지 않고 두 내용을 모두 보관
  conflict(id, theirs) {
    const fresh = !this.conflicts[id];
    this.conflicts[id] = { theirs: theirs ? { ...theirs, desk: null } : null };
    this.base[id] = theirs ? sig(theirs) : null;
    this.save();
    if (fresh) this.emit('conflict', id);
  }
  // choice: 'mine' | 'theirs' | 'both'
  resolve(id, choice) {
    const c = this.conflicts[id], mine = this.notes.get(id); if (!c) return;
    delete this.conflicts[id];
    const theirs = c.theirs;
    this.rev[id] = (this.rev[id] || 0) + 1;            // 화면들이 결과를 다시 받도록
    if (!mine) { this.save(); return; }
    if (choice === 'mine' || (choice === 'both' && !theirs)) {
      if (!theirs) delete this.base[id];              // 다른 PC에서 지운 메모를 되살림
      this.notes.set(id, { ...mine, updatedAt: Date.now() });
      this.dirty.add(id); this.ver[id] = (this.ver[id] || 0) + 1;
    } else {
      this.dirty.delete(id);
      if (theirs) this.notes.set(id, this.withDesk(theirs)); else { this.notes.delete(id); this.forget(id); }
      if (choice === 'both') this.upsert({ ...mine, id: uid(), rev: undefined, desk: null, title: ('(겹친 수정본) ' + mine.title).trim(), updatedAt: Date.now() });
    }
    this.save(); this.schedule(0); this.emit('change');
  }
  // 서버 내용을 받아들이거나(true) 충돌로 남김
  receive(n) {
    const id = n.id, h = sig(n), l = this.notes.get(id);
    if (this.deleted.has(id)) return false;
    if (this.conflicts[id]) { if (h !== sig(l || n) && !this.mineEcho(id, h)) this.conflict(id, n); return false; }
    if (this.dirty.has(id) && l) {
      if (h === sig(l)) { this.base[id] = h; return false; }
      if (this.mineEcho(id, h) || h === this.base[id]) return false;   // 아직 서버가 옛 내용 → 곧 올라감
      if (this.base[id] === undefined && l.updatedAt >= n.updatedAt) return false;
      if (this.base[id] !== undefined) { this.conflict(id, n); return false; }
      this.dirty.delete(id);
    } else if (l && h !== sig(l) && this.mineEcho(id, h)) return false;  // 내가 올린 옛 내용이 되돌아온 것
    if (!l || h !== sig(l)) { this.rev[id] = (this.rev[id] || 0) + 1; delete this.sent[id]; }
    this.base[id] = h;
    this.notes.set(id, this.withDesk(n));
    return true;
  }
  mineEcho(id, h) { return !!this.sent[id] && this.sent[id].includes(h); }
  // 서버에서 지워진 메모
  gone(id) {
    if (this.dirty.has(id) && this.base[id] !== undefined) { this.conflict(id, null); return; }
    if (this.dirty.has(id)) return;
    this.notes.delete(id); this.forget(id);
  }
  async setLabels(list) {
    this.labels = [...new Set(list.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim().slice(0, 40)))];
    this.save(); this.emit('change');
    if (this.user) {
      const { error } = await this.sb.from('memo_prefs').upsert({ user_id: this.user.id, data: { labels: this.labels }, updated_at: new Date().toISOString() });
      if (error) console.error('labels', error.message);
    }
  }
  purgeOld() {
    const lim = Date.now() - 7 * 864e5;
    for (const n of [...this.notes.values()]) if (n.trashed && n.trashedAt && n.trashedAt < lim) this.remove(n.id);
  }

  // ----- 동기화 -----
  schedule(ms = 800) { clearTimeout(this.flushTimer); this.flushTimer = setTimeout(() => this.flush(), ms); }
  async flush() {
    if (!this.user || this.flushing) { if (this.flushing) this.schedule(); return; }
    this.flushing = true;
    try {
      let ids = [...this.dirty].filter(id => this.notes.has(id) && !this.conflicts[id]);
      if (ids.length) {                       // 올리기 전에 다른 PC에서 바뀌었는지 확인
        const cur = await this.sb.from('memo_notes').select('id,data').in('id', ids);
        if (cur.error) throw cur.error;
        const server = new Map(cur.data.map(r => [r.id, norm({ ...r.data, id: r.id })]));
        for (const id of ids) { const r = server.get(id); if (r) this.receive(r); else if (this.base[id] !== undefined) this.gone(id); }
        ids = ids.filter(id => this.dirty.has(id) && this.notes.has(id) && !this.conflicts[id]);
      }
      if (ids.length) {
        const vers = ids.map(id => this.ver[id]);
        const sigs = ids.map(id => sig(this.notes.get(id)));
        ids.forEach((id, i) => { this.sent[id] = [...(this.sent[id] || []), sigs[i]].slice(-5); });
        const rows = ids.map(id => { const n = this.notes.get(id); return { id, user_id: this.user.id, data: { ...n, desk: null }, updated_at: new Date(n.updatedAt).toISOString() }; });
        const { error } = await this.sb.from('memo_notes').upsert(rows, { onConflict: 'id' });
        if (error) throw error;
        ids.forEach((id, i) => { this.base[id] = sigs[i]; if (this.ver[id] === vers[i]) this.dirty.delete(id); });
      }
      [...this.dirty].forEach(id => { if (!this.notes.has(id)) this.dirty.delete(id); });
      const del = [...this.deleted];
      if (del.length) {
        const { error } = await this.sb.from('memo_notes').delete().in('id', del);
        if (error) throw error;
        del.forEach(id => this.deleted.delete(id));
      }
      if (this.status !== 'synced' && this.channelOk) this.setStatus('synced');
    } catch (e) {
      console.error('flush', e.message);
      this.setStatus('offline');
    } finally {
      this.flushing = false; this.save(); this.emit('change');
    }
  }

  async onUser() {
    if (this.channel) { this.sb.removeChannel(this.channel); this.channel = null; this.channelOk = false; }
    if (!this.user) {
      this.notes.clear(); this.dirty.clear(); this.deleted.clear(); this.labels = []; this.projects = []; this.cacheUid = null; this.base = {}; this.desk = {}; this.conflicts = {}; this.sent = {};
      this.save(); this.setStatus('signed-out'); this.emit('change'); return;
    }
    if (this.cacheUid && this.cacheUid !== this.user.id) { this.notes.clear(); this.dirty.clear(); this.deleted.clear(); this.labels = []; this.base = {}; this.desk = {}; this.conflicts = {}; this.sent = {}; }
    this.cacheUid = this.user.id;
    this.setStatus('syncing');
    await this.pull();
    this.loadProjects();
    const uid = this.user.id;
    this.channel = this.sb.channel('memo-' + uid)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'memo_notes', filter: 'user_id=eq.' + uid }, p => this.onRemote(p))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'memo_prefs', filter: 'user_id=eq.' + uid }, p => {
        const l = p.new && p.new.data && p.new.data.labels;
        if (Array.isArray(l)) { this.labels = l.filter(x => typeof x === 'string'); this.save(); this.emit('change'); }
      })
      .subscribe(st => {
        if (st === 'SUBSCRIBED') { this.channelOk = true; if (this.wasDown) { this.wasDown = false; this.pull(); } else this.setStatus('synced'); }
        else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') { this.channelOk = false; this.wasDown = true; this.setStatus('offline'); }
      });
  }

  async pull() {
    if (!this.user) return;
    const { data, error } = await this.sb.from('memo_notes').select('id,data,updated_at');
    if (error) { console.error('pull', error.message); this.setStatus('offline'); return; }
    const remote = new Map();
    for (const r of data) { const n = norm({ ...r.data, id: r.id }); if (n) remote.set(n.id, n); }
    for (const r of remote.values()) this.receive(r);
    for (const [id, n] of [...this.notes]) if (!remote.has(id) && !n.draft && !this.conflicts[id]) this.gone(id);
    const pr = await this.sb.from('memo_prefs').select('data').maybeSingle();
    if (!pr.error && pr.data && Array.isArray(pr.data.data && pr.data.data.labels)) this.labels = pr.data.data.labels.filter(x => typeof x === 'string');
    this.purgeOld();
    this.save(); this.emit('change');
    await this.flush();
    if (this.channelOk) this.setStatus('synced');
    Object.keys(this.conflicts).forEach(id => this.emit('conflict', id));  // 고르기 전에 앱을 껐던 것은 다시 물음
  }

  onRemote(p) {
    if (p.eventType === 'DELETE') {
      const id = p.old && p.old.id;
      if (id && this.notes.has(id)) { this.gone(id); this.save(); this.emit('change'); }
      return;
    }
    const d = p.new && p.new.data;
    if (!d || typeof d !== 'object') { clearTimeout(this.pullT); this.pullT = setTimeout(() => this.pull(), 1000); return; } // 큰 메모는 알림에 내용이 빠질 수 있어 통째로 다시 받음
    const n = norm({ ...d, id: p.new.id });
    if (n && this.receive(n)) { this.save(); this.emit('change'); }
  }

  // sidpms 프로젝트 목록 (프로젝트 연결용)
  async loadProjects() {
    try {
      const { data, error } = await this.sb.from('pms_docs').select('id,data').eq('col', 'projects');
      if (error) throw error;
      this.projects = data.filter(r => r.data && !r.data.deleted && !r.data.del)
        .map(r => ({ id: r.id, name: String(r.data.name || '이름 없음').slice(0, 80), state: r.data.mstate || r.data.state || '' }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
      this.save(); this.emit('change');
    } catch (e) { console.error('projects', e.message); }
  }

  // ----- 로그인 -----
  async signInPassword(email, password) {
    const { error } = await this.sb.auth.signInWithPassword({ email, password });
    return error ? { error: error.message } : { ok: true };
  }
  async setSessionFromUrl(url) {
    const h = new URLSearchParams((url.split('#')[1] || url.split('?')[1] || ''));
    const access_token = h.get('access_token'), refresh_token = h.get('refresh_token');
    if (!access_token || !refresh_token) return { error: h.get('error_description') || '로그인 정보를 받지 못했습니다' };
    const { error } = await this.sb.auth.setSession({ access_token, refresh_token });
    return error ? { error: error.message } : { ok: true };
  }
  googleUrl() { return CFG.url + '/auth/v1/authorize?provider=google'; }
  async signOut() { await this.flush(); await this.sb.auth.signOut().catch(() => {}); }
}

module.exports = Store;
module.exports.sig = sig;
