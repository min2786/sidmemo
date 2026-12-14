// 메모 저장소: 로컬 캐시(오프라인에서도 동작) + Supabase 동기화(실시간)
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const WebSocket = require('ws');
const { createClient } = require('@supabase/supabase-js');
const CFG = require('./config');
const { norm } = require('./shared/model');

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
  }
  save() { clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => this.saveNow(), 1500); }
  saveNow() {
    clearTimeout(this.saveTimer);
    writeJson(this.file, {
      uid: this.cacheUid, notes: [...this.notes.values()].filter(n => !n.draft), labels: this.labels, projects: this.projects,
      dirty: [...this.dirty], deleted: [...this.deleted]
    });
  }
  setStatus(s) { if (this.status !== s) { this.status = s; this.emit('change'); } }

  snapshot() {
    return {
      notes: [...this.notes.values()], labels: this.labels, projects: this.projects,
      user: this.user ? { id: this.user.id, email: this.user.email } : null,
      status: this.status, pending: this.dirty.size + this.deleted.size, authReady: !!this.authReady
    };
  }

  // ----- 화면에서 오는 변경 -----
  upsert(raw) {
    const n = norm(raw); if (!n) return;
    this.notes.set(n.id, n);
    this.deleted.delete(n.id);
    this.dirty.add(n.id);
    this.ver[n.id] = (this.ver[n.id] || 0) + 1;
    this.save(); this.schedule(); this.emit('change');
  }
  remove(id) {
    this.notes.delete(id); this.dirty.delete(id); this.deleted.add(id);
    this.save(); this.schedule(0); this.emit('change');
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
      const ids = [...this.dirty].filter(id => this.notes.has(id));
      if (ids.length) {
        const vers = ids.map(id => this.ver[id]);
        const rows = ids.map(id => { const n = this.notes.get(id); return { id, user_id: this.user.id, data: n, updated_at: new Date(n.updatedAt).toISOString() }; });
        const { error } = await this.sb.from('memo_notes').upsert(rows, { onConflict: 'id' });
        if (error) throw error;
        ids.forEach((id, i) => { if (this.ver[id] === vers[i]) this.dirty.delete(id); });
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
      this.notes.clear(); this.dirty.clear(); this.deleted.clear(); this.labels = []; this.projects = []; this.cacheUid = null;
      this.save(); this.setStatus('signed-out'); this.emit('change'); return;
    }
    if (this.cacheUid && this.cacheUid !== this.user.id) { this.notes.clear(); this.dirty.clear(); this.deleted.clear(); this.labels = []; }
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
    for (const [id, r] of remote) {
      if (this.deleted.has(id)) continue;
      const l = this.notes.get(id);
      if (this.dirty.has(id) && l && l.updatedAt >= r.updatedAt) continue;
      this.notes.set(id, r); this.dirty.delete(id);
    }
    for (const id of [...this.notes.keys()]) if (!remote.has(id) && !this.dirty.has(id)) this.notes.delete(id);
    const pr = await this.sb.from('memo_prefs').select('data').maybeSingle();
    if (!pr.error && pr.data && Array.isArray(pr.data.data && pr.data.data.labels)) this.labels = pr.data.data.labels.filter(x => typeof x === 'string');
    this.purgeOld();
    this.save(); this.emit('change');
    await this.flush();
    if (this.channelOk) this.setStatus('synced');
  }

  onRemote(p) {
    if (p.eventType === 'DELETE') {
      const id = p.old && p.old.id;
      if (id && !this.dirty.has(id)) { this.notes.delete(id); this.save(); this.emit('change'); }
      return;
    }
    const d = p.new && p.new.data;
    if (!d || typeof d !== 'object') { clearTimeout(this.pullT); this.pullT = setTimeout(() => this.pull(), 1000); return; } // 큰 메모는 알림에 내용이 빠질 수 있어 통째로 다시 받음
    const n = norm({ ...d, id: p.new.id });
    if (!n || this.dirty.has(n.id) || this.deleted.has(n.id)) return;
    const l = this.notes.get(n.id);
    if (!l || n.updatedAt >= l.updatedAt) { this.notes.set(n.id, n); this.save(); this.emit('change'); }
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
