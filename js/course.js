// Kurs "von Grund auf": Einheiten, Fortschritt, Einstufungstest und Übungs-Zusammenstellung.
import { shuffle, clozeItem, buildItem, translateItem, mcFromVocab, typeFromVocab, buildSession } from './exercises.js';

export const PHASES = [
  { key: 'lesson', label: 'Lektion lesen', sub: 'Erklärung & Beispiele (3–5 Min.)' },
  { key: 'words', label: 'Wörter lernen', sub: 'Neue Wörter kennenlernen und abfragen' },
  { key: 'practice', label: 'Üben', sub: 'Lückensätze, Sätze bauen, Übersetzen' },
  { key: 'test', label: 'Abschlusstest', sub: 'Mind. 75 % richtig → Einheit geschafft' },
];

export function prepareCourse(course, vocab) {
  const units = course.units || [];
  const sentences = [], clozes = [];
  units.forEach(u => {
    (u.sentences || []).forEach(s => sentences.push([s[0], s[1], s[2] || [], u.id]));
    (u.cloze || []).forEach(c => clozes.push([c[0], c[1], c[2], c[3], u.id]));
    u.vocabIds = vocab.filter(v => v.unit === u.id).map(v => v.id);
  });
  return { units, sentences, clozes, falsefriends: course.falsefriends || [], placement: course.placement || [], lessons: course.lessons || {} };
}

export const unitProg = (st, id) => ({ lesson: false, words: false, practice: 0, test: 0, done: false, ...(st.progress.course.units[id] || {}) });

export function wordStats(ctx, st, unit) {
  const ids = unit.vocabIds || [];
  const seen = ids.filter(id => st.reviews[id]).length;
  return { total: ids.length, seen };
}

/** Nächster sinnvoller Schritt: erste nicht abgeschlossene Einheit + Phase. */
export function nextStep(ctx, st) {
  const u = ctx.units.find(x => !unitProg(st, x.id).done);
  if (!u) return null;
  return { unit: u, phase: phaseOf(ctx, st, u) };
}
export function phaseOf(ctx, st, u) {
  const p = unitProg(st, u.id), w = wordStats(ctx, st, u);
  if (p.done) return 'done';
  if (!p.lesson) return 'lesson';
  if (!p.words && w.seen < Math.min(w.total, 6)) return 'words';
  if (p.practice < 70) return 'practice';
  return 'test';
}
/** Einheiten, aus denen Satzübungen gezogen werden: begonnene/abgeschlossene + nächste. */
export function reachedSet(ctx, st) {
  const set = new Set();
  let frontier = true;
  for (const u of ctx.units) {
    const p = unitProg(st, u.id);
    if (p.done || p.lesson) set.add(u.id);
    else if (frontier) { set.add(u.id); frontier = false; }
  }
  if (!set.size && ctx.units[0]) set.add(ctx.units[0].id);
  return set;
}

export function unitItems(ctx, st, unit, phase) {
  const c = { ...ctx, reached: new Set([unit.id]) };
  const ids = unit.vocabIds || [];
  const vocab = ids.map(id => ctx.vocabById[id]).filter(Boolean);
  const cl = ctx.clozes.filter(x => x[4] === unit.id), sn = ctx.sentences.filter(x => x[3] === unit.id);
  const take = (a, n) => shuffle(a).slice(0, n);
  if (phase === 'words') {
    const fresh = ids.filter(id => !st.reviews[id]);
    if (fresh.length) return buildSession('neu', c, 8, { ids: fresh });
    return take(vocab, 8).map(v => mcFromVocab(c, v, Math.random() < .5 ? 'nl2de' : 'de2nl'));
  }
  const vc = ctxVocab(c, vocab);
  if (phase === 'practice') {
    const lastSeen = r => (r.log && r.log.length ? r.log[r.log.length - 1].ts : r.due || 0);
    const old = Object.values(st.reviews).filter(r => !ids.includes(r.id) && ctx.vocabById[r.id]).sort((x, y) => lastSeen(x) - lastSeen(y)).slice(0, 12);
    const refresh = take(old, 4).map(r => mcFromVocab(ctx, ctx.vocabById[r.id], Math.random() < .5 ? 'nl2de' : 'de2nl'));
    return shuffle([...refresh, ...take(cl, 6).map(clozeItem), ...take(sn, 4).map(buildItem), ...take(sn, 3).map(translateItem),
      ...take(vocab, 4).map(v => mcFromVocab(vc, v, 'de2nl')), ...take(vocab, 2).map(v => typeFromVocab(v, false))]);
  }
  // test
  return shuffle([...take(cl, 4).map(clozeItem), ...take(sn, 3).map(buildItem), ...take(sn, 2).map(translateItem),
    ...take(vocab, 3).map(v => mcFromVocab(vc, v, Math.random() < .5 ? 'nl2de' : 'de2nl'))]);
}
// Distraktoren sollen aus dem eigenen Vokabelpool kommen, nicht aus der ganzen Datenbank
const ctxVocab = (c, vocab) => ({ ...c, vocab: vocab.length >= 6 ? vocab : c.vocab });

export function placementItems(ctx) {
  return ctx.placement.map(([q, opts, unit, level]) => {
    const o = shuffle(opts.map((t, j) => ({ t, ok: j === 0 })));
    return { kind: 'mc', mode: 'placement', unit, level, prompt: q, sub: 'Weiß nicht? Einfach raten oder überspringen mit der letzten Option.',
      options: [...o.map(x => x.t), 'Weiß ich nicht'], answer: o.findIndex(x => x.ok), noSrs: true,
      explain: { short: 'Richtige Antwort: ' + opts[0], long: '', lesson: { id: 'unit:' + unit, label: 'Kurs: passende Lektion' } } };
  });
}
/** Aus den Einstufungs-Ergebnissen die Startunit bestimmen. */
export function placeFromResults(ctx, results) {
  const firstWrong = results.findIndex(r => !r.correct);
  const unitId = firstWrong >= 0 ? results[firstWrong].item.unit : null;
  let idx = unitId ? ctx.units.findIndex(u => u.id === unitId) : ctx.units.length - 1;
  if (firstWrong < 0) idx = Math.min(ctx.units.length - 1, ctx.units.findIndex(u => u.id === results[results.length - 1].item.unit) + 1);
  return Math.max(0, idx);
}
