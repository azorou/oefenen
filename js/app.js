// App-Shell: Router, Views, Import/Export, Einstellungen.
import { Store, dayKey } from './storage.js';
import { AudioEngine } from './audio.js';
import { Sync } from './supabase-sync.js';
import { summary, dueList } from './srs.js';
import { ensurePlan, completeTask, planProgress, DURATIONS } from './planner.js';
import { runSession, buildSession, scenarioItems, esc } from './exercises.js';

const $ = (s, r = document) => r.querySelector(s);
const view = $('#view');
const CATS = ['Urlaub/Bestellen', 'Durchsagen', 'Podcast/Alltag', 'Schilder'];
const LEVELS = ['A1', 'A2', 'B1'];
const TYPE_LABEL = { dialog: 'Bestellen & Alltag', announcement: 'Durchsagen', sign: 'Schilder & Lesen', podcast: 'Podcast & Smalltalk' };
const SESSION_KINDS = {
  srs:    { title: 'Fällige Wiederholungen', sub: 'Karten, die jetzt dran sind', n: 12 },
  neu:    { title: 'Neue Wörter', sub: 'Kennenlernen + sofort abfragen', n: 5 },
  mc:     { title: 'Schnell-Drill', sub: 'Multiple Choice NL ⇄ DE', n: 10 },
  hoeren: { title: 'Hör-Drill', sub: 'Hören, dann Bedeutung wählen', n: 10 },
  tippen: { title: 'Tipp-Drill', sub: 'Wörter & Digraphen tippen', n: 8 },
  luecke: { title: 'Lücken-Drill', sub: 'ij · ui · eu · oe · ou/au', n: 8 },
};

let data = { vocab: [], scenarios: [], lessons: {} };
let ctx = { vocab: [], vocabById: {}, scenarios: [], lessons: {} };
let session = null;
let deferredInstall = null;
let drillCat = '';

// ---------- Daten ----------
async function loadData() {
  const get = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.json(); };
  try {
    const [v, s] = await Promise.all([get('data/vocab.json'), get('data/scenarios.json')]);
    data.vocab = Array.isArray(v) ? v : v.vocab || [];
    data.scenarios = s.scenarios || [];
    data.lessons = s.lessons || {};
  } catch (e) {
    console.error(e);
    view.innerHTML = '<h1>Daten konnten nicht geladen werden</h1><p class="sub">Bitte einmal online öffnen, damit die App offline verfügbar wird.</p>';
  }
  buildCtx();
}
function buildCtx() {
  const custom = Store.state.custom.filter(c => !c.deleted);
  const vocab = [...data.vocab, ...custom];
  const vocabById = Object.fromEntries(vocab.map(v => [v.id, v]));
  ctx = { vocab, vocabById, scenarios: data.scenarios, lessons: data.lessons };
}

// ---------- Helfer ----------
function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), ms);
}
function applyTheme() {
  const th = Store.state.progress.settings.theme;
  document.documentElement.dataset.theme = th;
  const m = $('meta[name=theme-color]'); if (m) m.content = th === 'light' ? '#f6f7f9' : '#0e1116';
}
function updatePills() {
  const p = Store.state.progress;
  $('#xp-pill').textContent = `${p.xp} XP · ${p.streak} T`;
  $('#xp-pill').title = `Streak ${p.streak} Tage (Best ${p.best || 0})`;
}
Sync.onChange(({ status, detail }) => {
  const el = $('#sync-pill');
  const map = { local: ['lokal', ''], signedout: ['offline-Modus', ''], idle: ['sync ✓', 'ok'], busy: ['sync …', 'busy'], offline: ['offline', ''], err: ['Sync-Fehler', 'err'] };
  const [txt, cls] = map[status] || ['lokal', ''];
  el.textContent = txt; el.className = 'pill ' + cls; el.title = detail || '';
  if (location.hash.startsWith('#/einstellungen')) paintSyncBox();
});
Store.subscribe(updatePills);
const parseQuery = q => Object.fromEntries(new URLSearchParams(q || ''));
const tag = l => `<span class="tag ${esc(l)}">${esc(l)}</span>`;
const slug = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------- Router ----------
function route() {
  if (session) { session.destroy(); session = null; }
  AudioEngine.stop();
  const [path, qs] = (location.hash.slice(1) || '/heute').split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const q = parseQuery(qs);
  const name = parts[0] || 'heute';
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.route === name || (name === 'szenario' && a.dataset.route === 'szenarien') || (name === 'lektion' && a.dataset.route === 'vokabeln')));
  const views = { heute: viewHeute, szenarien: viewSzenarien, szenario: viewSzenario, ueben: viewUeben, vokabeln: viewVokabeln, lektion: viewLektion, einstellungen: viewSettings };
  (views[name] || viewHeute)(parts.slice(1), q);
  view.focus({ preventScroll: true });
  scrollTo(0, 0);
}

// ---------- Heute ----------
function viewHeute() {
  const st = Store.state;
  const plan = ensurePlan(ctx);
  const pr = planProgress(plan);
  const sum = summary(ctx.vocab, st.reviews);
  const dur = st.progress.settings.duration;
  const date = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  view.innerHTML = `
    <div class="row sp"><div><h1>Heute dran</h1><p class="sub">${esc(date)}</p></div>
      <div class="seg" role="group" aria-label="Dauer">${Object.entries(DURATIONS).map(([k, d]) => `<button data-dur="${k}" class="${k === dur ? 'on' : ''}" title="${d.range}">${d.label}</button>`).join('')}</div></div>
    <div class="stats">
      <div class="stat"><b>${sum.due}</b><span>fällig</span></div>
      <div class="stat"><b>${sum.seen}/${sum.total}</b><span>Wörter gesehen</span></div>
      <div class="stat"><b>${st.progress.streak}</b><span>Tage Streak</span></div>
      <div class="stat"><b>${pr.pct}%</b><span>heute erledigt</span></div></div>
    <div class="bar" style="margin:.8rem 0"><i style="width:${pr.pct}%"></i></div>
    ${plan.tasks.length ? plan.tasks.map(t => `<a class="task ${t.done ? 'done' : ''}" href="${t.href}">
      <span class="ic">${t.done ? '✓' : taskIc(t)}</span><span style="flex:1"><span class="t">${esc(t.label)}</span>
      ${t.carry ? '<span class="tag carry">von früher</span>' : ''}<br><span class="meta">${esc(t.sub || '')}</span></span><span class="meta mono">~${t.est} Min</span></a>`).join('')
      : '<div class="card">Heute ist nichts fällig. Mach gern einen <a href="#/ueben">Schnell-Drill</a>.</div>'}
    ${pr.done === pr.total && pr.total ? '<div class="card"><b>Alles erledigt.</b> <span class="mute">Bonus: </span><a href="#/ueben/mc">Schnell-Drill</a> · <a href="#/szenarien">Szenario</a></div>' : `<p class="small mute">Noch ca. ${pr.minLeft} Min.</p>`}
    <p><button class="btn sm ghost" id="replan">Plan neu berechnen</button></p>`;
  view.querySelectorAll('[data-dur]').forEach(b => b.onclick = () => { Store.setSetting('duration', b.dataset.dur); route(); });
  $('#replan').onclick = () => { ensurePlan(ctx, { force: true }); route(); toast('Plan aktualisiert'); };
}
const taskIc = t => ({ srs: '↻', new: '+', scenario: '◎' }[t.type] || ({ typing: 'Aa', listen: '♪', gap: '__', mc: '1–4' }[t.ref] || '•'));

// ---------- Szenarien ----------
function viewSzenarien() {
  const sc = ctx.scenarios, prog = Store.state.progress.scenarios;
  view.innerHTML = `<h1>Szenarien</h1><p class="sub">Kleine Alltags-Situationen zum Hören, Lesen und Antworten.</p>` +
    Object.entries(TYPE_LABEL).map(([t, label]) => {
      const list = sc.filter(s => s.type === t); if (!list.length) return '';
      return `<h2>${label}</h2><div class="grid">${list.map(s => {
        const p = prog[s.id];
        return `<a class="card task" style="flex-direction:column;align-items:flex-start;margin:0" href="#/szenario/${s.id}">
          <span class="t">${esc(s.title)}</span><span class="meta">${esc(s.intro).slice(0, 90)}…</span>
          <span>${tag(s.level)}<span class="tag">${s.steps.length} Schritte</span>${p ? `<span class="tag">${p.count}× · Best ${p.best}%</span>` : ''}</span></a>`;
      }).join('')}</div>`;
    }).join('');
}

function viewSzenario([id], q) {
  const sc = ctx.scenarios.find(s => s.id === id);
  if (!sc) { view.innerHTML = '<h1>Nicht gefunden</h1><a href="#/szenarien">Zurück</a>'; return; }
  const start = () => {
    const root = document.createElement('div'); view.replaceChildren(root);
    session = runSession({
      root, items: scenarioItems(sc, ctx), backHref: '#/szenarien', again: start,
      onFinish: res => {
        const pct = res.total ? Math.round(res.correct / res.total * 100) : 0;
        Store.recordScenario(sc.id, pct);
        completeTask(q.task || 'scenario:' + sc.id);
      },
    });
  };
  view.innerHTML = `<p><a href="#/szenarien" class="small">← Szenarien</a></p><h1>${esc(sc.title)}</h1>
    <p class="sub">${tag(sc.level)} ${esc(TYPE_LABEL[sc.type] || sc.type)}</p><div class="card">${esc(sc.intro)}</div>
    ${(sc.phrases || []).length ? `<h2>Wichtige Phrasen</h2><div class="card">${sc.phrases.map((p, k) => `<div class="row" style="margin:.25rem 0"><button class="btn sm" data-ph="${k}">▶</button><span class="mono">${esc(p.nl)}</span><span class="mute small">${esc(p.de)}</span></div>`).join('')}</div>` : ''}
    <p><button class="btn pri" id="go">Start <kbd>Enter</kbd></button></p>`;
  view.querySelectorAll('[data-ph]').forEach(b => b.onclick = () => { const p = sc.phrases[+b.dataset.ph]; AudioEngine.play({ id: `${sc.id}-p${b.dataset.ph}`, text: p.nl }); });
  $('#go').onclick = start;
  const onEnter = e => { if (e.key === 'Enter' && $('#go')) { document.removeEventListener('keydown', onEnter); start(); } };
  setTimeout(() => document.addEventListener('keydown', onEnter), 0);
  session = { destroy() { document.removeEventListener('keydown', onEnter); } };
}

// ---------- Üben ----------
function viewUeben([mode], q) {
  const st = Store.state;
  if (!mode) {
    const due = dueList(st.reviews).length;
    view.innerHTML = `<h1>Üben</h1><p class="sub">Freies Training – Tastatur: <kbd>Space</kbd>/<kbd>Enter</kbd> weiter · <kbd>1</kbd>–<kbd>4</kbd> wählen · <kbd>A</kbd> Audio · <kbd>H</kbd> Hinweis</p>
      <div class="row"><label class="small mute">Situation</label><select id="cat"><option value="">alle</option>${CATS.map(c => `<option ${c === drillCat ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
      <div class="grid" style="margin-top:.8rem">${Object.entries(SESSION_KINDS).map(([k, m]) => `<a class="card task" style="flex-direction:column;align-items:flex-start;margin:0" href="#/ueben/${k}">
        <span class="t">${m.title}${k === 'srs' ? ` <span class="tag">${due} fällig</span>` : ''}</span><span class="meta">${m.sub}</span></a>`).join('')}</div>`;
    $('#cat').onchange = e => { drillCat = e.target.value; };
    return;
  }
  const m = SESSION_KINDS[mode];
  if (!m) { location.hash = '#/ueben'; return; }
  const run = () => {
    const n = Math.max(1, Math.min(60, +q.n || m.n));
    const c = { ...ctx, filter: drillCat && !['srs', 'neu'].includes(mode) ? (v => v.category === drillCat) : null };
    const root = document.createElement('div'); view.replaceChildren(root);
    session = runSession({
      root, items: buildSession(mode, c, n), title: m.title, again: run,
      onFinish: () => { if (q.task) completeTask(q.task); else if (mode === 'srs') completeTask('srs:1'); },
    });
  };
  run();
}

// ---------- Vokabeln ----------
const csvTemplate = 'cefr,category,nl,de,ipa,example_nl,example_de,audio_url,cognate_hint\nA1,Urlaub/Bestellen,de kaart,die Karte,/kaːrt/,Mag ik de kaart?,Darf ich die Karte haben?,,Karte → "kaart"';
let vf = { level: '', cat: '', status: '', text: '', limit: 80 };

function viewVokabeln() {
  view.innerHTML = `<h1>Vokabeln</h1><p class="sub">${ctx.vocab.length} Einträge · Filter nach Stufe und Situation</p>
    <div class="row">
      <select id="f-l"><option value="">alle Stufen</option>${LEVELS.map(l => `<option ${l === vf.level ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <select id="f-c"><option value="">alle Situationen</option>${CATS.map(c => `<option ${c === vf.cat ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <select id="f-s"><option value="">alle</option>${[['neu', 'neu'], ['due', 'fällig'], ['lernt', 'in Arbeit']].map(([k, l]) => `<option value="${k}" ${k === vf.status ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <input id="f-t" type="search" placeholder="Suchen …" value="${esc(vf.text)}"></div>
    <div id="list"></div>
    <h2>Eigene Wörter hinzufügen</h2>
    <form class="card row" id="add">
      <input name="nl" placeholder="Niederländisch (z. B. de fiets)" required><input name="de" placeholder="Deutsch" required>
      <select name="cefr">${LEVELS.map(l => `<option>${l}</option>`).join('')}</select>
      <select name="category">${CATS.map(c => `<option>${c}</option>`).join('')}</select>
      <input name="example_nl" placeholder="Beispiel (optional)"><button class="btn pri">Hinzufügen</button></form>
    <h2>Import / Export</h2>
    <div class="card"><p class="small mute">JSON (Array von Einträgen) oder CSV mit Kopfzeile:
      <code>${esc(csvTemplate.split('\n')[0])}</code>. Pflicht: <code>nl</code>, <code>de</code>.</p>
      <textarea id="imp" rows="6" placeholder="JSON oder CSV hier einfügen …"></textarea>
      <div class="row" style="margin-top:.5rem"><button class="btn pri" id="do-imp">Importieren</button>
        <input type="file" id="file" accept=".json,.csv,.txt"><button class="btn" id="tpl">CSV-Vorlage kopieren</button>
        <button class="btn" id="exp">Eigene Wörter als JSON</button></div></div>`;
  const draw = () => {
    const rv = Store.state.reviews, now = Date.now(), t = vf.text.toLowerCase();
    const list = ctx.vocab.filter(v =>
      (!vf.level || v.cefr === vf.level) && (!vf.cat || v.category === vf.cat) &&
      (!t || (v.nl + ' ' + v.de).toLowerCase().includes(t)) &&
      (!vf.status || (vf.status === 'neu' ? !rv[v.id] : vf.status === 'due' ? rv[v.id] && rv[v.id].due <= now : !!rv[v.id])));
    $('#list').innerHTML = `<table><thead><tr><th></th><th>Niederländisch</th><th>Deutsch</th><th>Stufe</th><th>Situation</th><th></th></tr></thead><tbody>` +
      list.slice(0, vf.limit).map(v => `<tr><td><button class="btn sm" data-p="${esc(v.id)}" aria-label="Anhören">▶</button></td>
        <td><b>${esc(v.nl)}</b><br><span class="mono small mute">${esc(v.ipa || '')}</span></td>
        <td>${esc(v.de)}${v.cognate_hint ? `<br><span class="small mute">${esc(v.cognate_hint)}</span>` : ''}</td>
        <td>${tag(v.cefr)}</td><td class="small">${esc(v.category)}</td>
        <td>${v.id.startsWith('c-') ? `<button class="btn sm ghost" data-del="${esc(v.id)}" aria-label="Löschen">✕</button>` : ''}</td></tr>`).join('') +
      `</tbody></table>${list.length > vf.limit ? `<p><button class="btn" id="more">Mehr anzeigen (${list.length - vf.limit})</button></p>` : ''}`;
    $('#list').querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const v = ctx.vocabById[b.dataset.p]; AudioEngine.play({ id: v.id, text: v.nl, audio_url: v.audio_url }); });
    $('#list').querySelectorAll('[data-del]').forEach(b => b.onclick = () => { Store.deleteCustom(b.dataset.del); buildCtx(); viewVokabeln(); });
    const mb = $('#more'); if (mb) mb.onclick = () => { vf.limit += 120; draw(); };
  };
  [['f-l', 'level'], ['f-c', 'cat'], ['f-s', 'status']].forEach(([id, k]) => $('#' + id).onchange = e => { vf[k] = e.target.value; vf.limit = 80; draw(); });
  $('#f-t').oninput = e => { vf.text = e.target.value; vf.limit = 80; draw(); };
  draw();

  $('#add').onsubmit = e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const n = addCustom([f]); toast(n ? 'Hinzugefügt' : 'Schon vorhanden'); viewVokabeln();
  };
  $('#do-imp').onclick = () => doImport($('#imp').value);
  $('#file').onchange = async e => { const f = e.target.files[0]; if (f) doImport(await f.text()); };
  $('#tpl').onclick = async () => { try { await navigator.clipboard.writeText(csvTemplate); toast('CSV-Vorlage kopiert'); } catch { $('#imp').value = csvTemplate; toast('Vorlage ins Feld eingefügt'); } };
  $('#exp').onclick = () => download('eigene-vokabeln.json', JSON.stringify(Store.state.custom.filter(c => !c.deleted), null, 2));
}

function addCustom(rows) {
  let n = 0;
  for (const r of rows) {
    const nl = String(r.nl || '').trim(), de = String(r.de || '').trim();
    if (!nl || !de) continue;
    const id = 'c-' + slug(nl);
    if (ctx.vocabById[id] && !ctx.vocabById[id].deleted) continue;
    Store.saveCustom({
      id, nl, de, cefr: LEVELS.includes(String(r.cefr).toUpperCase()) ? String(r.cefr).toUpperCase() : 'A1',
      category: CATS.includes(r.category) ? r.category : 'Podcast/Alltag',
      ipa: r.ipa || '', example_nl: r.example_nl || '', example_de: r.example_de || '',
      audio_url: r.audio_url || '', cognate_hint: r.cognate_hint || '',
    });
    buildCtx(); n++;
  }
  return n;
}
function parseCSV(text) {
  const first = text.split('\n')[0]; const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift().map(h => h.trim().toLowerCase());
  return rows.filter(r => r.some(x => x.trim())).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
}
function doImport(text) {
  text = (text || '').trim(); if (!text) return toast('Nichts zum Importieren');
  try {
    let rows;
    if (/^[\[{]/.test(text)) { const j = JSON.parse(text); rows = Array.isArray(j) ? j : (j.vocab || j.custom || []); }
    else rows = parseCSV(text);
    const n = addCustom(rows);
    toast(`${n} von ${rows.length} Einträgen importiert`); viewVokabeln();
  } catch (e) { toast('Import fehlgeschlagen: ' + e.message, 5000); }
}
function download(name, text, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- Lektionen ----------
function viewLektion([id]) {
  const L = ctx.lessons[id];
  let html = '';
  if (L) html += `<h1>${esc(L.title)}</h1><div class="lesson">${L.html}</div>`;
  if (id && id.startsWith('cat:')) {
    const cat = id.slice(4);
    const list = ctx.vocab.filter(v => v.category === cat);
    if (!L) html += `<h1>${esc(cat)}</h1><p class="sub">Alle Wörter dieser Situation, nach Stufe sortiert.</p>`;
    html += `<table><tbody>${[...list].sort((a, b) => LEVELS.indexOf(a.cefr) - LEVELS.indexOf(b.cefr)).map(v => `<tr><td>${tag(v.cefr)}</td><td><b>${esc(v.nl)}</b> <span class="mono small mute">${esc(v.ipa || '')}</span></td><td>${esc(v.de)}</td><td class="small mute">${esc(v.cognate_hint || '')}</td></tr>`).join('')}</tbody></table>`;
  } else if (!L) html = '<h1>Lektion nicht gefunden</h1>';
  const all = Object.entries(ctx.lessons).filter(([k]) => !k.startsWith('cat:') && k !== id);
  view.innerHTML = `<p><a class="small" href="javascript:history.back()">← zurück</a></p>${html}
    ${all.length ? `<h2>Weitere Lektionen</h2><p>${all.map(([k, l]) => `<a class="btn sm" href="#/lektion/${encodeURIComponent(k)}">${esc(l.title)}</a>`).join(' ')}</p>` : ''}`;
}

// ---------- Einstellungen ----------
function paintSyncBox() {
  const box = $('#sync-box'); if (!box) return;
  const { status, detail, user } = { status: Sync.status, detail: Sync.detail, user: Sync.user };
  if (!Sync.configured) {
    box.innerHTML = `<p>Supabase ist nicht konfiguriert – die App läuft vollständig lokal. Zum Aktivieren <code>js/config.example.js</code> nach <code>js/config.js</code> kopieren, URL und anon-Key eintragen (siehe README).</p>`;
  } else if (!user) {
    box.innerHTML = `<p class="small mute">Anmelden per Magic-Link (E-Mail). Der Lernstand wird danach automatisch im Hintergrund synchronisiert.</p>
      <form class="row" id="login"><input type="email" id="em" placeholder="E-Mail" required><button class="btn pri">Magic-Link senden</button></form>`;
    $('#login').onsubmit = async e => { e.preventDefault(); try { await Sync.signIn($('#em').value.trim()); toast('Link gesendet – bitte E-Mail prüfen', 5000); } catch (er) { toast('Fehler: ' + er.message, 5000); } };
  } else {
    const n = Store.state.outbox.length;
    box.innerHTML = `<p>Angemeldet als <b>${esc(user.email || user.id)}</b> · ${esc(status)} ${detail ? '· ' + esc(detail) : ''}<br><span class="small mute">${n ? n + ' Änderung(en) warten auf Versand' : 'Alles übertragen'}</span></p>
      <div class="row"><button class="btn" id="sync-now">Jetzt synchronisieren</button><button class="btn ghost" id="logout">Abmelden</button></div>`;
    $('#sync-now').onclick = () => Sync.syncNow(); $('#logout').onclick = () => Sync.signOut();
  }
}

function viewSettings() {
  const s = Store.state.progress.settings;
  view.innerHTML = `<h1>Mehr</h1>
    <h2>Darstellung & Audio</h2><div class="card row">
      <div class="seg" role="group" aria-label="Theme"><button data-th="dark" class="${s.theme === 'dark' ? 'on' : ''}">Dunkel</button><button data-th="light" class="${s.theme === 'light' ? 'on' : ''}">Hell</button></div>
      <label class="row small"><input type="checkbox" id="auto" ${s.autoAudio ? 'checked' : ''}> Audio automatisch abspielen</label></div>
    <div class="card small"><b>Audio-Kaskade:</b> <span class="audio-badge t1">Clip</span> vorab gerenderte Dateien (<code>audio/&lt;id&gt;.mp3</code>) →
      <span class="audio-badge t2">Neural-URL</span> → <span class="audio-badge t3">TTS-Fallback</span> Browser-Stimme (nl-NL).
      <span id="voice" class="mute"></span></div>
    <h2>Sync (Supabase)</h2><div class="card" id="sync-box"></div>
    <h2>Backup</h2><div class="card"><div class="row"><button class="btn" id="exp">Lernstand exportieren (JSON)</button>
      <button class="btn" id="imp-b">Backup importieren …</button><input type="file" id="imp-f" accept=".json" hidden></div></div>
    <h2>App</h2><div class="card row"><button class="btn pri" id="install" hidden>App installieren</button>
      <span class="small mute">Android/Chrome/Edge: über das Browser-Menü „App installieren" · Offline nach dem ersten Laden.</span></div>
    <h2>Tastatur</h2><div class="card small"><kbd>Space</kbd>/<kbd>Enter</kbd> weiter · <kbd>1</kbd>–<kbd>4</kbd> Antwort/Bewertung · <kbd>A</kbd> Audio · <kbd>S</kbd> langsam · <kbd>H</kbd> Hinweis · <kbd>T</kbd> Text zeigen · beim Tippen: <kbd>Alt+A</kbd>, <kbd>Alt+H</kbd></div>
    <h2>Gefahrenzone</h2><div class="card"><button class="btn" id="reset" style="color:var(--bad)">Lokale Daten löschen</button></div>`;
  view.querySelectorAll('[data-th]').forEach(b => b.onclick = () => { Store.setSetting('theme', b.dataset.th); applyTheme(); viewSettings(); });
  $('#auto').onchange = e => Store.setSetting('autoAudio', e.target.checked);
  const voices = 'speechSynthesis' in window ? speechSynthesis.getVoices().filter(v => /^nl/i.test(v.lang)).length : 0;
  $('#voice').textContent = voices ? ` (${voices} nl-Stimme(n) gefunden)` : ' (keine nl-Browserstimme gefunden)';
  paintSyncBox();
  $('#exp').onclick = () => download(`oefenen-backup-${dayKey()}.json`, Store.exportJSON());
  $('#imp-b').onclick = () => $('#imp-f').click();
  $('#imp-f').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    if (!confirm('Aktuellen Lernstand durch das Backup ersetzen?')) return;
    try { Store.importJSON(await f.text()); buildCtx(); applyTheme(); toast('Backup importiert'); Sync.syncNow(); route(); } catch (er) { toast('Fehler: ' + er.message, 5000); }
  };
  if (deferredInstall) { $('#install').hidden = false; $('#install').onclick = async () => { deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; $('#install').hidden = true; }; }
  $('#reset').onclick = () => { if (confirm('Wirklich alle lokalen Daten löschen? (Cloud-Daten bleiben bestehen)')) { Store.reset(); buildCtx(); applyTheme(); route(); } };
}

// ---------- Start ----------
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; });
addEventListener('hashchange', route);

(async function boot() {
  applyTheme(); updatePills();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW', e));
  await loadData();
  Sync.onPulled(() => { buildCtx(); updatePills(); applyTheme(); if (/^#\/(heute|szenarien|vokabeln|einstellungen)?$/.test(location.hash)) route(); });
  route();
  Sync.init().then(cfg => AudioEngine.setConfig(cfg || {})).catch(e => console.warn('Sync init', e));
})();
