// Smarter Tagesplaner: "Heute dran" mit Carry-Over und variabler Dauer.
import { Store, dayKey, addDays } from './storage.js';
import { dueList } from './srs.js';

export const DURATIONS = {
  short:  { label: 'Kurz',        range: '3–5 Min.',   reviews: 6,  newWords: 2, modules: 0, drills: 1, carry: 1 },
  normal: { label: 'Normal',      range: '10–12 Min.', reviews: 12, newWords: 4, modules: 1, drills: 1, carry: 2 },
  long:   { label: 'Ausführlich', range: '20+ Min.',   reviews: 25, newWords: 8, modules: 2, drills: 2, carry: 3 },
};

const DRILLS = [
  { key: 'typing', label: 'Tipp-Drill',          sub: 'Wörter & Digraphen (ij, ui, eu, oe, sch) tippen', href: '#/ueben/tippen',  ic: 'Aa', est: 2 },
  { key: 'listen', label: 'Hör-Drill',           sub: 'Hören & das Richtige anklicken',                   href: '#/ueben/hoeren',  ic: '♪',  est: 2 },
  { key: 'gap',    label: 'Lücken-Drill',        sub: 'Welcher Laut fehlt? ij · ui · eu · oe · sch',      href: '#/ueben/luecke',  ic: '__', est: 2 },
  { key: 'mc',     label: 'Schnell-Drill',       sub: 'Mehrfachauswahl Niederländisch ⇄ Deutsch',         href: '#/ueben/mc',      ic: '1–4', est: 2 },
];
const ICON = { srs: '↻', new: '+', scenario: '◎' };

function withHref(t) {
  if (t.type === 'srs') t.href = `#/ueben/srs?n=${t.n}&task=${encodeURIComponent(t.id)}`;
  else if (t.type === 'new') t.href = `#/ueben/neu?n=${t.n}&task=new`;
  else if (t.type === 'scenario') t.href = `#/szenario/${t.ref}?task=${encodeURIComponent(t.id)}`;
  else if (t.type === 'drill') {
    const d = DRILLS.find(x => x.key === t.ref);
    t.href = d.href + `?task=${encodeURIComponent(t.id)}`;
  }
  return t;
}
export const taskIcon = t => t.type === 'drill' ? DRILLS.find(d => d.key === t.ref).ic : ICON[t.type];

/** Erstellt (oder aktualisiert) den Plan für heute. ctx: {scenarios:[]} */
export function ensurePlan(ctx, { force = false } = {}) {
  const st = Store.state, today = dayKey();
  const dur = st.progress.settings.duration in DURATIONS ? st.progress.settings.duration : 'normal';
  const cfg = DURATIONS[dur];
  const existing = st.plans[today];
  if (existing && existing.duration === dur && !force) return existing;

  const doneIds = new Set((existing ? existing.tasks : []).filter(t => t.done).map(t => t.id));
  const tasks = [];
  const due = dueList(st.reviews).length;

  // 1) Fällige Wiederholungen – in Häppchen (max. 2 pro Tag, Rest bleibt für morgen)
  const parts = Math.min(2, Math.ceil(due / cfg.reviews));
  for (let i = 1; i <= parts; i++) {
    const n = Math.min(cfg.reviews, due - (i - 1) * cfg.reviews);
    tasks.push({ id: 'srs:' + i, type: 'srs', label: 'Fällige Wiederholungen', sub: `${n} Karten${due > cfg.reviews ? ` · Teil ${i}/${Math.ceil(due / cfg.reviews)}` : ''}`, n, est: Math.max(1, Math.round(n * 0.25)) });
  }

  // 2) Carry-Over: unerledigte Nicht-SRS-Aufgaben der letzten 7 Tage (dedupliziert, begrenzt)
  const carried = []; const seen = new Set(tasks.map(t => t.id));
  for (let k = 1; k <= 7 && carried.length < cfg.carry; k++) {
    const p = st.plans[addDays(today, -k)];
    if (!p) continue;
    for (const t of p.tasks) {
      if (t.done || t.type === 'srs' || seen.has(t.id) || carried.length >= cfg.carry) continue;
      seen.add(t.id);
      carried.push({ ...t, carry: true, carryFrom: p.day });
    }
  }
  tasks.push(...carried);

  // 3) Szenarien (Alltags-/Durchsagen-Modul), am wenigsten geübte zuerst, Typen abwechseln
  const sc = [...(ctx.scenarios || [])].map((s, i) => ({ s, i, c: (st.progress.scenarios[s.id] || { count: 0 }).count }))
    .sort((a, b) => a.c - b.c || ((a.i + dayNum(today)) % 7) - ((b.i + dayNum(today)) % 7));
  const usedTypes = new Set();
  let want = cfg.modules;
  for (const { s } of sc) {
    if (want <= 0) break;
    const id = 'scenario:' + s.id;
    if (seen.has(id) || (usedTypes.has(s.type) && sc.length > 4)) continue;
    usedTypes.add(s.type); seen.add(id); want--;
    tasks.push({ id, type: 'scenario', ref: s.id, label: s.title, sub: ({ dialog: 'Bestellen & Alltag', announcement: 'Durchsagen', sign: 'Schilder & Lesen', podcast: 'Podcast & Smalltalk' })[s.type] || s.type, est: 4 });
  }

  // 4) Neue Wörter (nur wenn der Rückstand nicht schon erschlägt)
  if (due <= cfg.reviews * 2) tasks.push({ id: 'new', type: 'new', label: 'Neue Wörter', sub: `${cfg.newWords} neue Wörter, häufigste zuerst`, n: cfg.newWords, est: 3 });

  // 5) Schnell-Drills (rotierend)
  for (let i = 0; i < cfg.drills; i++) {
    const d = DRILLS[(dayNum(today) + i) % DRILLS.length];
    const id = 'drill:' + d.key;
    if (seen.has(id)) continue;
    seen.add(id);
    tasks.push({ id, type: 'drill', ref: d.key, label: d.label, sub: d.sub, est: d.est });
  }

  tasks.forEach(t => { t.done = doneIds.has(t.id); withHref(t); });
  const plan = { day: today, duration: dur, tasks, updated_at: Date.now() };
  Store.savePlan(plan);
  return plan;
}

function dayNum(key) { return Math.floor(new Date(key + 'T12:00:00').getTime() / 864e5); }

/** Aufgabe als erledigt markieren (heute + gleiche, noch offene aus Vortagen). */
export function completeTask(id) {
  if (!id) return;
  const st = Store.state, today = dayKey();
  for (const p of Object.values(st.plans)) {
    if (p.day > today) continue;
    let ch = false;
    p.tasks.forEach(t => { if (t.id === id && !t.done) { t.done = true; ch = true; } });
    if (ch) Store.savePlan(p);
  }
}

export function planProgress(plan) {
  const total = plan.tasks.length, done = plan.tasks.filter(t => t.done).length;
  const minLeft = plan.tasks.filter(t => !t.done).reduce((a, t) => a + (t.est || 2), 0);
  return { total, done, minLeft, pct: total ? Math.round(done / total * 100) : 100 };
}

export function setDuration(d) { Store.setSetting('duration', d); }
export { DRILLS };
