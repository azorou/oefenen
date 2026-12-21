// Automatischer Hintergrund-Sync mit Supabase (ohne Bundler, via ESM-CDN).
// Die App läuft immer lokal weiter – Supabase ist optional und blockiert nie.
import { Store } from './storage.js';
import { mergeReview } from './srs.js';

const CDN = 'https://esm.sh/@supabase/supabase-js@2';
let cfg = {}, sb = null, user = null, status = 'local', detail = '';
let busy = false, again = false, pushTimer = null, retry = 0;
const subs = new Set();

function set(s, d = '') { status = s; detail = d; subs.forEach(f => f({ status, detail, user })); }
const iso = ms => new Date(ms || Date.now()).toISOString();
const ms = v => (typeof v === 'number' ? v : Date.parse(v) || 0);

export async function loadConfig() {
  try {
    const m = await import('./config.js');
    cfg = m.default || {};
  } catch { cfg = {}; }
  return cfg;
}

export const Sync = {
  get status() { return status; },
  get detail() { return detail; },
  get user() { return user; },
  get configured() { return !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && !/DEIN-/.test(cfg.SUPABASE_URL + cfg.SUPABASE_ANON_KEY)); },
  onChange(fn) { subs.add(fn); fn({ status, detail, user }); return () => subs.delete(fn); },
  onPulled(fn) { Sync._pulled = fn; },

  async init() {
    await loadConfig();
    if (!this.configured) { set('local', 'Supabase nicht konfiguriert – lokaler Modus'); return cfg; }
    try {
      const { createClient } = await import(CDN);
      sb = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      });
    } catch (e) {
      set('local', 'Supabase-Modul nicht ladbar (offline?) – lokaler Modus');
      return cfg;
    }
    const { data } = await sb.auth.getSession();
    this._setUser(data && data.session && data.session.user);
    sb.auth.onAuthStateChange((_ev, session) => this._setUser(session && session.user));
    // Hintergrund-Trigger
    addEventListener('online', () => this.syncNow());
    addEventListener('offline', () => set(user ? 'offline' : 'signedout', 'offline'));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.syncNow(); });
    setInterval(() => { if (document.visibilityState === 'visible') this.syncNow(); }, 5 * 60e3);
    Store.subscribe(() => this.schedulePush());
    return cfg;
  },

  _setUser(u) {
    const changed = (u && u.id) !== (user && user.id);
    user = u || null;
    if (!user) { set('signedout', 'Nicht angemeldet – Daten bleiben lokal'); return; }
    if (changed) {
      if (Store.state.meta.userId !== user.id) { Store.setMeta('userId', user.id); Store.queueEverything(); }
      set('idle', user.email || '');
      this.syncNow();
    }
  },

  async signIn(email) {
    if (!sb) throw new Error('Supabase nicht konfiguriert');
    const { error } = await sb.auth.signInWithOtp({
      email, options: { emailRedirectTo: location.origin + location.pathname },
    });
    if (error) throw error;
  },
  async signOut() { if (sb) await sb.auth.signOut(); },

  schedulePush(delay = 1500) {
    if (!sb || !user || !Store.state.outbox.length) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => this.push(), delay);
  },

  async syncNow() {
    if (!sb || !user) return;
    if (!navigator.onLine) { set('offline', 'offline – Änderungen werden später gesendet'); return; }
    if (busy) { again = true; return; }
    busy = true; set('busy', 'synchronisiere …');
    try {
      await this.pull();
      await this.push(true);
      retry = 0; set('idle', 'synchronisiert ' + new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }));
    } catch (e) {
      console.warn('Sync', e);
      set('err', e.message || String(e));
      const wait = Math.min(300e3, 5e3 * 2 ** retry++);
      setTimeout(() => this.syncNow(), wait);
    } finally {
      busy = false;
      if (again) { again = false; this.syncNow(); }
    }
  },

  async push(inner = false) {
    if (!sb || !user) return;
    if (!inner) {
      if (busy) { again = true; return; }
      if (!navigator.onLine) { set('offline'); return; }
      busy = true; set('busy', 'sende …');
    }
    try {
      const items = Store.outboxSnapshot();
      if (items.length) {
        const by = {};
        items.forEach(o => (by[o.table] ||= []).push(o));
        const uid = user.id;
        const map = {
          user_progress: o => ({ user_id: uid, data: o.row, updated_at: iso(o.row.updated_at) }),
          vocab_reviews: o => ({ user_id: uid, vocab_id: o.key, reps: o.row.reps || 0, data: o.row, updated_at: iso(o.row.updated_at) }),
          custom_vocab: o => ({ user_id: uid, id: o.key, deleted: !!o.row.deleted, data: o.row, updated_at: iso(o.row.updated_at) }),
          daily_plans: o => ({ user_id: uid, day: o.key, data: o.row, updated_at: iso(o.row.updated_at) }),
        };
        const conflict = { user_progress: 'user_id', vocab_reviews: 'user_id,vocab_id', custom_vocab: 'user_id,id', daily_plans: 'user_id,day' };
        for (const [table, list] of Object.entries(by)) {
          for (let i = 0; i < list.length; i += 200) {
            const chunk = list.slice(i, i + 200);
            const { error } = await sb.from(table).upsert(chunk.map(map[table]), { onConflict: conflict[table] });
            if (error) throw error;
            Store.ackOutbox(chunk);
          }
        }
      }
      if (!inner) { retry = 0; set('idle', 'synchronisiert ' + new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })); }
    } catch (e) {
      if (!inner) {
        console.warn('Push', e); set('err', e.message || String(e));
        const wait = Math.min(300e3, 5e3 * 2 ** retry++);
        clearTimeout(pushTimer); pushTimer = setTimeout(() => this.push(), wait);
      } else throw e;
    } finally {
      if (!inner) busy = false;
    }
  },

  async pull() {
    if (!sb || !user) return;
    const q = t => sb.from(t).select('*').eq('user_id', user.id).then(r => { if (r.error) throw r.error; return r.data || []; });
    const [prog, revs, cust, plans] = await Promise.all([q('user_progress'), q('vocab_reviews'), q('custom_vocab'), q('daily_plans')]);
    const requeue = [];

    Store.applyRemote(st => {
      // --- Fortschritt ---
      if (prog[0]) {
        const r = prog[0].data || {}, l = st.progress;
        const newer = ms(r.updated_at) > ms(l.updated_at) ? r : l;
        const merged = { ...l, ...newer };
        merged.settings = { ...l.settings, ...(newer.settings || {}) };
        merged.xp = Math.max(l.xp || 0, r.xp || 0);
        merged.best = Math.max(l.best || 0, r.best || 0);
        const lastWins = (r.lastDay || '') > (l.lastDay || '') ? r : l;
        merged.lastDay = lastWins.lastDay; merged.streak = lastWins.streak;
        const sc = { ...(r.scenarios || {}) };
        for (const [k, v] of Object.entries(l.scenarios || {})) {
          const o = sc[k]; sc[k] = o ? { count: Math.max(o.count, v.count), best: Math.max(o.best, v.best) } : v;
        }
        merged.scenarios = sc;
        merged.updated_at = Math.max(ms(r.updated_at), ms(l.updated_at));
        st.progress = merged;
        if (JSON.stringify(merged) !== JSON.stringify(r)) requeue.push(['user_progress', 'me', merged]);
      }
      // --- Reviews: höchste reps + Log-Merge ---
      for (const row of revs) {
        const r = row.data; if (!r || !r.id) continue;
        const m = mergeReview(st.reviews[r.id], r);
        st.reviews[r.id] = m;
        if (m.reps !== r.reps || (m.log || []).length !== (r.log || []).length || m.due !== r.due) requeue.push(['vocab_reviews', r.id, m]);
      }
      // --- Eigene Vokabeln: neueres updated_at gewinnt ---
      for (const row of cust) {
        const r = row.data; if (!r || !r.id) continue;
        const i = st.custom.findIndex(c => c.id === r.id);
        if (i < 0) st.custom.push(r);
        else if (ms(r.updated_at) > ms(st.custom[i].updated_at)) st.custom[i] = r;
      }
      // --- Pläne: neueres gewinnt, erledigte Aufgaben bleiben erledigt ---
      for (const row of plans) {
        const r = row.data; if (!r || !r.day) continue;
        const l = st.plans[r.day];
        if (!l) { st.plans[r.day] = r; continue; }
        const base = ms(r.updated_at) > ms(l.updated_at) ? r : l;
        const other = base === r ? l : r;
        const done = new Set([...(r.tasks || []), ...(l.tasks || [])].filter(t => t.done).map(t => t.id));
        const merged = { ...base, tasks: base.tasks.map(t => done.has(t.id) ? { ...t, done: true } : t) };
        // Aufgaben, die nur die andere Seite kennt und erledigt hat, nicht verlieren
        (other.tasks || []).forEach(t => { if (t.done && !merged.tasks.some(x => x.id === t.id)) merged.tasks.push(t); });
        st.plans[r.day] = merged;
      }
      st.meta.lastPull = Date.now();
    });
    requeue.forEach(([t, k, row]) => Store.queueRow(t, k, row));
    if (Sync._pulled) Sync._pulled();
  },
};
