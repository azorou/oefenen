// Lokaler Store (Single Source of Truth) + Outbox für Supabase-Sync.
import { STATE_KEY as KEY, LEGACY_KEYS, SCHEMA } from './appid.js';

export function dayKey(d = new Date()) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}
export function addDays(key, n) {
  const d = new Date(key + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

const defaults = () => ({
  v: SCHEMA,
  progress: {
    xp: 0, streak: 0, best: 0, lastDay: null,
    scenarios: {},            // id -> {count, best}
    course: { units: {}, placed: false, start: null },
    daily: {},                // 'YYYY-MM-DD' -> {xp,answers,correct,sec}
    settings: { theme: 'dark', duration: 'normal', autoAudio: true, speed: 'normal', reminder: { on: false, time: '19:00', last: '' } },
    updated_at: 0,
  },
  reviews: {},                // vocabId -> {id,ease,interval,reps,step,lapses,due,log[],updated_at}
  custom: [],                 // eigene Vokabeln (inkl. gelöschter mit deleted:true)
  plans: {},                  // 'YYYY-MM-DD' -> {day,duration,tasks[],updated_at}
  outbox: [],                 // [{table,key,row,ts}]
  meta: { lastPull: 0, userId: null },
});

function normalize(s) {
  const d = defaults();
  return {
    ...d, ...s, v: SCHEMA,
    progress: {
      ...d.progress, ...s.progress,
      course: { ...d.progress.course, ...((s.progress || {}).course || {}) },
      daily: { ...((s.progress || {}).daily || {}) },
      settings: { ...d.progress.settings, ...((s.progress || {}).settings || {}), reminder: { ...d.progress.settings.reminder, ...((((s.progress || {}).settings) || {}).reminder || {}) } },
    },
    meta: { ...d.meta, ...(s.meta || {}) },
  };
}

function load() {
  try {
    for (const k of [KEY, ...LEGACY_KEYS]) {
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      const s = JSON.parse(raw);
      if (s && (s.v === 1 || s.v === 2)) return normalize(s);   // Migration v1 → v2 passiert hier
    }
  } catch (e) { console.warn('Store load', e); }
  return defaults();
}

let state = load();
const subs = new Set();
let timer = null;

function flush() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { console.warn('Store save', e); }
}
function persist() {
  clearTimeout(timer);
  timer = setTimeout(flush, 40);
  subs.forEach(fn => { try { fn(state); } catch (e) { console.error(e); } });
}
addEventListener('pagehide', flush);
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

function queue(table, key, row) {
  state.outbox = state.outbox.filter(o => !(o.table === table && o.key === key));
  state.outbox.push({ table, key, row, ts: Date.now() });
}

export const Store = {
  get state() { return state; },
  subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  flush,

  // ---- Fortschritt / XP / Streak ----
  touchProgress() {
    state.progress.updated_at = Date.now();
    queue('user_progress', 'me', state.progress);
    persist();
  },
  _day() {
    const t = dayKey(), d = state.progress.daily;
    if (!d[t]) { d[t] = { xp: 0, answers: 0, correct: 0, sec: 0 }; const ks = Object.keys(d).sort(); ks.slice(0, Math.max(0, ks.length - 180)).forEach(k => delete d[k]); }
    return d[t];
  },
  logAnswer(correct) { const d = this._day(); d.answers++; if (correct) d.correct++; this.touchProgress(); },
  logTime(sec) { this._day().sec += Math.round(sec); this.touchProgress(); },
  markUnit(id, patch) {
    const u = state.progress.course.units; u[id] = { lesson: false, words: false, practice: 0, test: 0, done: false, ...(u[id] || {}) };
    for (const [k, v] of Object.entries(patch)) u[id][k] = typeof v === 'number' ? Math.max(u[id][k] || 0, v) : v;
    this.touchProgress();
  },
  setCourse(patch) { Object.assign(state.progress.course, patch); this.touchProgress(); },
  addXP(n) {
    const p = state.progress, today = dayKey();
    p.xp += n; this._day().xp += n;
    if (p.lastDay !== today) {
      p.streak = p.lastDay === addDays(today, -1) ? p.streak + 1 : 1;
      p.lastDay = today;
      p.best = Math.max(p.best || 0, p.streak);
    }
    this.touchProgress();
  },
  setSetting(k, v) {
    state.progress.settings[k] = v;
    this.touchProgress();
  },
  recordScenario(id, score) {
    const s = state.progress.scenarios[id] || { count: 0, best: 0 };
    s.count++; s.best = Math.max(s.best, score);
    state.progress.scenarios[id] = s;
    this.touchProgress();
  },

  // ---- SRS ----
  saveReview(rev) {
    rev.updated_at = Date.now();
    state.reviews[rev.id] = rev;
    queue('vocab_reviews', rev.id, rev);
    persist();
  },

  // ---- Eigene Vokabeln ----
  saveCustom(item) {
    item.updated_at = Date.now();
    const i = state.custom.findIndex(c => c.id === item.id);
    if (i >= 0) state.custom[i] = item; else state.custom.push(item);
    queue('custom_vocab', item.id, item);
    persist();
  },
  deleteCustom(id) {
    const c = state.custom.find(x => x.id === id);
    if (!c) return;
    c.deleted = true; c.updated_at = Date.now();
    queue('custom_vocab', id, c);
    persist();
  },

  // ---- Tagesplan ----
  savePlan(plan) {
    plan.updated_at = Date.now();
    state.plans[plan.day] = plan;
    queue('daily_plans', plan.day, plan);
    persist();
  },

  // ---- Sync-Hilfen ----
  outboxSnapshot() { return state.outbox.slice(); },
  ackOutbox(items) {
    const sent = new Map(items.map(o => [o.table + '|' + o.key, o.ts]));
    state.outbox = state.outbox.filter(o => sent.get(o.table + '|' + o.key) !== o.ts);
    persist();
  },
  /** Remote-Daten ohne erneutes Queuen übernehmen. mutator(state) */
  applyRemote(mutator) { mutator(state); persist(); },
  setMeta(k, v) { state.meta[k] = v; persist(); },
  queueRow(table, key, row) { queue(table, key, row); persist(); },
  /** Alles (neu) in die Outbox legen – z. B. nach erstem Login. */
  queueEverything() {
    queue('user_progress', 'me', state.progress);
    Object.values(state.reviews).forEach(r => queue('vocab_reviews', r.id, r));
    state.custom.forEach(c => queue('custom_vocab', c.id, c));
    Object.values(state.plans).forEach(p => queue('daily_plans', p.day, p));
    persist();
  },

  // ---- Backup ----
  exportJSON() {
    const { outbox, meta, ...rest } = state;
    return JSON.stringify({ app: 'oefenen', exported_at: new Date().toISOString(), data: rest }, null, 2);
  },
  importJSON(text) {
    const o = JSON.parse(text);
    const d = o.data || o;
    if (!d || (d.v !== 1 && d.v !== 2)) throw new Error('Unbekanntes Backup-Format');
    state = normalize({ ...d, outbox: [], meta: state.meta });
    this.queueEverything();
  },
  reset() { state = defaults(); persist(); },
};
