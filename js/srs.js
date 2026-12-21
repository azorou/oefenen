// Einfaches SM-2-artiges Spaced-Repetition-System.
// Noten: 0 = Nochmal, 1 = Schwer, 2 = Gut, 3 = Leicht
const MIN = 60e3, DAY = 864e5;

export const GRADES = [
  { g: 0, label: 'Nochmal', hint: '<10 Min' },
  { g: 1, label: 'Schwer', hint: '' },
  { g: 2, label: 'Gut', hint: '' },
  { g: 3, label: 'Leicht', hint: '' },
];

export function newReview(id) {
  return { id, ease: 2.5, interval: 0, reps: 0, step: 0, lapses: 0, due: 0, log: [], updated_at: 0 };
}

export function applyGrade(prev, g, now = Date.now()) {
  const r = { ...(prev || {}), log: [...((prev && prev.log) || [])] };
  Object.assign(r, { ease: r.ease ?? 2.5, interval: r.interval ?? 0, reps: r.reps ?? 0, step: r.step ?? 0, lapses: r.lapses ?? 0 });
  r.reps += 1; // monoton – wird für die Konfliktlösung genutzt
  if (g === 0) {
    r.lapses += 1; r.step = 0; r.ease = Math.max(1.3, r.ease - 0.2);
    r.interval = 0; r.due = now + 10 * MIN;
  } else {
    if (g === 1) r.ease = Math.max(1.3, r.ease - 0.15);
    if (g === 3) r.ease += 0.15;
    let days;
    if (r.step === 0) days = g === 3 ? 3 : g === 1 ? 0.5 : 1;
    else if (r.step === 1) days = g === 3 ? 7 : g === 1 ? 2 : 4;
    else days = Math.max(1, r.interval * (g === 1 ? 1.2 : g === 3 ? r.ease * 1.3 : r.ease));
    r.step += 1; r.interval = Math.round(days * 10) / 10;
    r.due = now + days * DAY;
  }
  r.log.push({ ts: now, g });
  if (r.log.length > 30) r.log = r.log.slice(-30);
  return r;
}

export function previewInterval(rev, g) {
  const r = applyGrade(rev || newReview('x'), g, 0);
  const d = r.due - 0;
  if (d < 60 * MIN) return Math.round(d / MIN) + ' Min';
  if (d < DAY) return Math.round(d / 36e5) + ' Std';
  return Math.round(d / DAY) + ' T';
}

export function dueList(reviews, now = Date.now()) {
  return Object.values(reviews).filter(r => r.due <= now).sort((a, b) => a.due - b.due);
}

const LV = { A1: 0, A2: 1, B1: 2 };
/** Neue Wörter: niedrigste Stufe zuerst, dann nach Häufigkeitsrang (Reihenfolge in vocab.json). */
export function pickNew(vocab, reviews, n, filter = () => true) {
  return vocab
    .filter(v => !reviews[v.id] && filter(v))
    .map((v, i) => ({ v, i }))
    .sort((a, b) => (LV[a.v.cefr] - LV[b.v.cefr]) || (a.i - b.i))
    .slice(0, n).map(x => x.v);
}

export function summary(vocab, reviews, now = Date.now()) {
  const total = vocab.length, seen = vocab.filter(v => reviews[v.id]).length;
  const due = vocab.filter(v => reviews[v.id] && reviews[v.id].due <= now).length;
  const mature = vocab.filter(v => reviews[v.id] && reviews[v.id].interval >= 21).length;
  return { total, seen, due, mature, fresh: total - seen };
}

/** Konfliktlösung: höhere reps gewinnt, bei Gleichstand neueres updated_at; Logs werden vereinigt. */
export function mergeReview(a, b) {
  if (!a) return b; if (!b) return a;
  const win = (a.reps !== b.reps) ? (a.reps > b.reps ? a : b) : ((a.updated_at || 0) >= (b.updated_at || 0) ? a : b);
  const m = new Map();
  [...(a.log || []), ...(b.log || [])].forEach(l => m.set(l.ts, l));
  const log = [...m.values()].sort((x, y) => x.ts - y.ts).slice(-30);
  return { ...win, log, reps: Math.max(a.reps, b.reps), updated_at: Math.max(a.updated_at || 0, b.updated_at || 0) };
}
