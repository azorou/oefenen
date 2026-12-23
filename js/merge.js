// Reine Merge-Funktionen für den Sync (ohne Browser-Abhängigkeiten, daher testbar).
const ms = v => (typeof v === 'number' ? v : Date.parse(v) || 0);

export function mergeCourse(l = {}, r = {}) {
  const units = {};
  for (const id of new Set([...Object.keys(l.units || {}), ...Object.keys(r.units || {})])) {
    const a = (l.units || {})[id] || {}, b = (r.units || {})[id] || {};
    units[id] = {
      lesson: !!(a.lesson || b.lesson), words: !!(a.words || b.words), done: !!(a.done || b.done),
      practice: Math.max(a.practice || 0, b.practice || 0), test: Math.max(a.test || 0, b.test || 0),
    };
  }
  return { units, placed: !!(l.placed || r.placed), start: l.start || r.start || null };
}

export function mergeDaily(l = {}, r = {}) {
  const out = {};
  for (const d of new Set([...Object.keys(l), ...Object.keys(r)])) {
    const a = l[d] || {}, b = r[d] || {};
    out[d] = { xp: Math.max(a.xp || 0, b.xp || 0), answers: Math.max(a.answers || 0, b.answers || 0), correct: Math.max(a.correct || 0, b.correct || 0), sec: Math.max(a.sec || 0, b.sec || 0) };
  }
  const keys = Object.keys(out).sort().slice(-180);
  return Object.fromEntries(keys.map(k => [k, out[k]]));
}

export function mergeProgress(l, r) {
  const newer = ms(r.updated_at) > ms(l.updated_at) ? r : l;
  const m = { ...l, ...newer };
  m.settings = { ...l.settings, ...(newer.settings || {}) };
  m.xp = Math.max(l.xp || 0, r.xp || 0);
  m.best = Math.max(l.best || 0, r.best || 0);
  const lastWins = (r.lastDay || '') > (l.lastDay || '') ? r : l;
  m.lastDay = lastWins.lastDay || null; m.streak = lastWins.streak || 0;
  const sc = { ...(r.scenarios || {}) };
  for (const [k, v] of Object.entries(l.scenarios || {})) {
    const o = sc[k]; sc[k] = o ? { count: Math.max(o.count, v.count), best: Math.max(o.best, v.best) } : v;
  }
  m.scenarios = sc;
  m.course = mergeCourse(l.course, r.course);
  m.daily = mergeDaily(l.daily, r.daily);
  m.updated_at = Math.max(ms(r.updated_at), ms(l.updated_at));
  return m;
}

export function mergePlan(l, r) {
  if (!l) return r;
  const base = ms(r.updated_at) > ms(l.updated_at) ? r : l;
  const other = base === r ? l : r;
  const done = new Set([...(r.tasks || []), ...(l.tasks || [])].filter(t => t.done).map(t => t.id));
  const tasks = (base.tasks || []).map(t => done.has(t.id) ? { ...t, done: true } : t);
  (other.tasks || []).forEach(t => { if (t.done && !tasks.some(x => x.id === t.id)) tasks.push(t); });
  return { ...base, tasks };
}
