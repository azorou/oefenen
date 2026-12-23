// Statistik-Ansicht: Wochenbalken, Kalender-Heatmap, Schwächen.
import { Store, dayKey, addDays } from './storage.js';
import { esc } from './exercises.js';

export function renderStats(root, ctx) {
  const st = Store.state, daily = st.progress.daily, today = dayKey();
  const last14 = Array.from({ length: 14 }, (_, k) => addDays(today, k - 13));
  const max = Math.max(20, ...last14.map(d => (daily[d] || {}).xp || 0));
  const tot = Object.values(daily).reduce((a, d) => ({ xp: a.xp + (d.xp || 0), ans: a.ans + (d.answers || 0), ok: a.ok + (d.correct || 0), sec: a.sec + (d.sec || 0) }), { xp: 0, ans: 0, ok: 0, sec: 0 });
  const weekDays = last14.slice(7);
  const week = weekDays.reduce((a, d) => a + ((daily[d] || {}).sec || 0), 0);
  const heat = Array.from({ length: 84 }, (_, k) => addDays(today, k - 83));
  const lvl = x => !x ? 0 : x < 30 ? 1 : x < 80 ? 2 : x < 150 ? 3 : 4;
  const weak = Object.values(st.reviews).map(r => ({ r, miss: (r.lapses || 0) + (r.log || []).slice(-5).filter(l => l.g === 0).length }))
    .filter(x => x.miss > 0 && ctx.vocabById[x.r.id]).sort((a, b) => b.miss - a.miss).slice(0, 8);
  const mins = s => s >= 3600 ? (s / 3600).toFixed(1) + ' Std' : Math.round(s / 60) + ' Min';
  const w = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  root.innerHTML = `<h1>Statistik</h1><p class="sub">Dein Lernverlauf der letzten Wochen.</p>
    <div class="stats">
      <div class="stat"><b>${st.progress.streak}</b><span>Tage Streak (Best ${st.progress.best || 0})</span></div>
      <div class="stat"><b>${st.progress.xp}</b><span>XP gesamt</span></div>
      <div class="stat"><b>${tot.ans ? Math.round(tot.ok / tot.ans * 100) : 0}%</b><span>Trefferquote</span></div>
      <div class="stat"><b>${mins(week)}</b><span>Lernzeit (7 Tage)</span></div>
      <div class="stat"><b>${Object.keys(st.reviews).length}</b><span>Wörter begonnen</span></div></div>
    <h2>Letzte 14 Tage (XP)</h2>
    <div class="chart" role="img" aria-label="XP pro Tag">${last14.map(d => { const x = (daily[d] || {}).xp || 0; return `<div class="col" title="${d}: ${x} XP"><i style="height:${Math.max(2, Math.round(x / max * 100))}%"></i><span>${w[new Date(d + 'T12:00:00').getDay()]}</span></div>`; }).join('')}</div>
    <h2>Kalender (12 Wochen)</h2>
    <div class="heat">${heat.map(d => `<i class="h${lvl((daily[d] || {}).xp || 0)}" title="${d}: ${(daily[d] || {}).xp || 0} XP"></i>`).join('')}</div>
    <h2>Schwächen</h2>
    ${weak.length ? `<div class="card">${weak.map(x => { const v = ctx.vocabById[x.r.id]; return `<div class="row sp" style="margin:.2rem 0"><span><b>${esc(v.nl)}</b> <span class="mute">${esc(v.de)}</span></span><span class="tag">${x.miss}× falsch</span></div>`; }).join('')}</div>
      <a class="btn pri" href="#/ueben/schwach">Schwächen üben</a>` : '<div class="card mute">Noch keine Fehler gespeichert – weiter so.</div>'}`;
}
