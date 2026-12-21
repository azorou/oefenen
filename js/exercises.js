// Übungen: Item-Builder + Session-Runner (Karten, Multiple Choice, Tippen, Lücken, Szenarien).
import { AudioEngine } from './audio.js';
import { Store } from './storage.js';
import { applyGrade, newReview, GRADES, previewInterval } from './srs.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const stripArt = s => String(s).replace(/^(de|het|een)\s+/i, '');
const audioOf = v => ({ id: v.id, text: v.nl, audio_url: v.audio_url || '' });

// ---------- Rechtschreib-Regeln (Kurz-Erklärungen) ----------
export const SPELL = {
  ij: '„ij" klingt wie deutsches „ei" (/ɛi/): mijn, tijd, wijn.',
  ui: '„ui" ist ein eigener Laut /œy/ (Lippen wie bei „u", Zunge wie bei „e"): huis, uit, buiten.',
  eu: '„eu" ist ein langes „ö" /øː/ wie in „schön": leuk, deur, neus.',
  oe: '„oe" ist ein „u" /u/ wie in „gut": boek, goed, moe.',
  ou: '„ou" und „au" klingen gleich (/ʌu/, ähnlich „au"): oud, koud, auto.',
  au: '„au" und „ou" klingen gleich (/ʌu/): auto, augustus, oud.',
  ei: '„ei" wird genau wie „ij" gesprochen (/ɛi/): ei, trein, klein.',
  sch: '„sch" = „s" + Kratzlaut /sx/ – nicht wie deutsches „sch": school, schip, schoon.',
};
const DIGS = ['sch', 'ij', 'ui', 'eu', 'oe', 'ou', 'au', 'ei'];
const GAP_SET = ['ij', 'ui', 'eu', 'oe', 'ou', 'au', 'ei', 'ie', 'ee', 'oo', 'aa', 'uu'];
const findDig = w => DIGS.find(d => w.includes(d));

// ---------- Item-Builder ----------
function vocabExplain(v) {
  const long = `<div class="ex-vocab"><b>Aussprache</b><span class="mono">${esc(v.ipa || '–')}</span>`
    + `<b>Beispiel</b><span>${esc(v.example_nl || '–')}<br><span class="mute">${esc(v.example_de || '')}</span></span>`
    + (v.cognate_hint ? `<b>Eselsbrücke</b><span>${esc(v.cognate_hint)}</span>` : '') + '</div>';
  return {
    short: `${v.nl} = ${v.de}` + (v.cognate_hint ? ` · ${v.cognate_hint}` : ''),
    long, lesson: { id: 'cat:' + v.category, label: 'Kategorie „' + v.category + '"' },
  };
}

function distractors(ctx, v, n, key) {
  const same = ctx.vocab.filter(x => x.id !== v.id && x[key] !== v[key] && x.cefr === v.cefr && x.category === v.category);
  const rest = ctx.vocab.filter(x => x.id !== v.id && x[key] !== v[key]);
  const out = [];
  for (const x of [...shuffle(same), ...shuffle(rest)]) {
    if (!out.some(o => o[key] === x[key])) out.push(x);
    if (out.length === n) break;
  }
  return out;
}

export function mcFromVocab(ctx, v, mode = 'nl2de') {
  const key = mode === 'de2nl' ? 'nl' : 'de';
  const opts = shuffle([v, ...distractors(ctx, v, 3, key)]);
  return {
    kind: 'mc', vocabId: v.id, mode, word: v.nl,
    prompt: mode === 'de2nl' ? v.de : mode === 'listen' ? 'Was hörst du?' : v.nl,
    sub: mode === 'nl2de' ? v.ipa : mode === 'listen' ? 'Hör zu und wähle die Bedeutung' : `${v.cefr} · ${v.category}`,
    audio: audioOf(v), autoplay: mode !== 'de2nl',
    options: opts.map(o => o[key]), answer: opts.indexOf(v),
    explain: vocabExplain(v),
  };
}

export function typeFromVocab(v, dictation = false) {
  const dig = findDig(v.nl);
  return {
    kind: 'type', vocabId: v.id, dictation, word: v.nl,
    prompt: dictation ? 'Hör zu und schreibe das Wort' : v.de,
    sub: dictation ? `Bedeutung: ${v.de}` : `${v.cefr} · ${v.category}`,
    audio: audioOf(v), autoplay: dictation,
    answer: v.nl, alts: [stripArt(v.nl)], digraph: dig,
    explain: vocabExplain(v),
  };
}

export function gapFromVocab(v) {
  const words = v.nl.split(' ');
  const wi = words.findIndex(w => findDig(w) && findDig(w) !== 'sch');
  if (wi < 0) return null;
  const w = words[wi], d = findDig(w);
  words[wi] = w.replace(d, '__');
  const opts = shuffle([d, ...shuffle(GAP_SET.filter(x => x !== d)).slice(0, 3)]);
  return {
    kind: 'mc', vocabId: v.id, mode: 'gap', word: v.nl, prompt: words.join(' '), sub: v.de, audio: audioOf(v), autoplay: true,
    options: opts, answer: opts.indexOf(d),
    explain: {
      short: `„${v.nl}" schreibt man mit „${d}". ${SPELL[d] || ''}`,
      long: vocabExplain(v).long, lesson: { id: 'spell-' + (d === 'au' ? 'ou' : d === 'ei' ? 'ij' : d), label: 'Lektion: Schreibung von „' + d + '"' },
    },
  };
}

export function learnItem(v) { return { kind: 'learn', vocabId: v.id, v, audio: audioOf(v), autoplay: true }; }
export function cardItem(v) { return { kind: 'card', vocabId: v.id, v, audio: audioOf(v), autoplay: true }; }

export function scenarioItems(sc, ctx) {
  const lessonLabel = id => id && ctx.lessons && ctx.lessons[id] ? 'Lektion: ' + ctx.lessons[id].title : 'Lektion';
  return sc.steps.map(s => {
    const explain = { short: s.short || '', long: s.long ? `<p>${esc(s.long)}</p>` : '', lesson: s.lesson ? { id: s.lesson, label: lessonLabel(s.lesson) } : null };
    const audio = s.audio ? { id: s.audio.id, text: s.audio.text } : null;
    if (s.kind === 'type') {
      return { kind: 'type', prompt: s.prompt, sub: s.sub, ctx: s.context, audio, answer: s.answer, alts: s.accept || [], explain, transcriptDe: s.transcript_de };
    }
    const opts = shuffle(s.options.map((t, j) => ({ t, ok: j === 0 })));
    return {
      kind: 'mc', prompt: s.prompt, sub: s.sub, ctx: s.context, hideCtx: !!s.hideContext, audio, autoplay: !!audio,
      options: opts.map(o => o.t), answer: opts.findIndex(o => o.ok), explain, transcriptDe: s.transcript_de,
      transcript: s.audio ? s.audio.text : '',
    };
  });
}

export function buildSession(kind, ctx, n = 10, opts = {}) {
  const st = Store.state, now = Date.now();
  const pick = (arr, k) => shuffle(arr).slice(0, k);
  const seen = ctx.vocab.filter(v => st.reviews[v.id]);
  const pool = seen.length >= 8 ? seen : ctx.vocab.filter(v => v.cefr === 'A1' || seen.includes(v));
  const filtered = ctx.filter ? pool.filter(ctx.filter) : pool;
  const base = filtered.length >= 4 ? filtered : ctx.vocab;
  switch (kind) {
    case 'srs': {
      const due = Object.values(st.reviews).filter(r => r.due <= now).sort((a, b) => a.due - b.due)
        .map(r => ctx.vocabById[r.id]).filter(Boolean).slice(0, n);
      return due.map(cardItem);
    }
    case 'neu': {
      const fresh = ctx.vocab.filter(v => !st.reviews[v.id]).map((v, i) => ({ v, i }))
        .sort((a, b) => ['A1', 'A2', 'B1'].indexOf(a.v.cefr) - ['A1', 'A2', 'B1'].indexOf(b.v.cefr) || a.i - b.i).slice(0, n).map(x => x.v);
      return fresh.flatMap(v => [learnItem(v), mcFromVocab(ctx, v, Math.random() < .5 ? 'nl2de' : 'listen')]);
    }
    case 'mc': return pick(base, n).map(v => mcFromVocab(ctx, v, Math.random() < .6 ? 'nl2de' : 'de2nl'));
    case 'hoeren': return pick(base, n).map(v => mcFromVocab(ctx, v, 'listen'));
    case 'tippen': {
      const dig = ctx.vocab.filter(v => findDig(v.nl) && (seen.includes(v) || v.cefr === 'A1' || seen.length < 20));
      const short = base.filter(v => stripArt(v.nl).length <= 7 && !/\s/.test(stripArt(v.nl)));
      const list = [...pick(dig, Math.ceil(n * .6)), ...pick(short, n)].filter((v, i, a) => a.indexOf(v) === i).slice(0, n);
      return shuffle(list).map(v => typeFromVocab(v, !!findDig(v.nl) && Math.random() < .6));
    }
    case 'luecke': {
      const cands = ctx.vocab.filter(v => v.nl.split(' ').some(w => findDig(w) && findDig(w) !== 'sch'));
      return pick(cands, n).map(gapFromVocab).filter(Boolean);
    }
    default: return [];
  }
}

// ---------- Tipp-Prüfung ----------
const norm = s => String(s).toLowerCase().normalize('NFC').replace(/[.,!?;:"“”'’]/g, '').replace(/\s+/g, ' ').trim();
const noAccent = s => norm(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
export function checkTyped(input, answer, alts = []) {
  const cands = [answer, ...alts].filter(Boolean);
  const x = norm(input);
  if (!x) return { status: 'empty' };
  if (cands.some(c => norm(c) === x)) return { status: 'ok' };
  if (cands.some(c => noAccent(c) === noAccent(input))) return { status: 'accent' };
  const near = cands.find(c => lev(noAccent(c), noAccent(input)) <= 1 && norm(c).length > 4);
  return near ? { status: 'close' } : { status: 'bad' };
}
function spellExplain(item, input) {
  const ans = norm(stripArt(item.answer)), inp = norm(input);
  const d = DIGS.find(g => ans.includes(g) && !inp.includes(g));
  if (d) return { short: SPELL[d], lesson: { id: 'spell-' + (d === 'au' ? 'ou' : d === 'ei' ? 'ij' : d), label: 'Lektion: Schreibung von „' + d + '"' } };
  return null;
}

// ---------- Session-Runner ----------
export function runSession({ root, items, title = '', onFinish, backHref = '#/heute', again }) {
  const settings = Store.state.progress.settings;
  items = [...items];
  let i = 0, sel = null, phase = 'ask', results = [], revealed = false, hintLvl = 0, showHint = false, showCtx = false, xp = 0, finished = false, destroyed = false;
  const elim = new Set();
  const cur = () => items[i];

  const head = () => `<div class="ex-head"><a class="btn sm ghost" href="${backHref}" aria-label="Beenden">✕</a>
    <div class="bar"><i style="width:${Math.round(i / items.length * 100)}%"></i></div><span class="mono small mute">${Math.min(i + 1, items.length)}/${items.length}</span></div>`;

  const audioBar = it => {
    if (!it.audio) return '';
    return `<div class="row"><button class="btn sm" data-act="audio">▶ Anhören <kbd>A</kbd></button>
      <button class="btn sm ghost" data-act="slow">langsam <kbd>S</kbd></button><span class="audio-badge" id="tier"></span>
      ${it.vocabId ? `<a class="btn sm ghost" target="_blank" rel="noopener" href="${AudioEngine.forvoUrl(it.audio.text)}">Forvo ↗</a>` : ''}
      ${it.hideCtx && !showCtx ? '<button class="btn sm ghost" data-act="ctx">Text zeigen <kbd>T</kbd></button>' : ''}</div>`;
  };
  const ctxBox = it => (it.ctx && (!it.hideCtx || showCtx || phase === 'fb'))
    ? `<div class="ctx">${esc(it.ctx)}</div>`
    : (it.hideCtx && it.transcript && (showCtx || phase === 'fb') ? `<div class="ctx">${esc(it.transcript)}${it.transcriptDe && phase === 'fb' ? '\n— ' + esc(it.transcriptDe) : ''}</div>` : '');

  function feedback(ok, extra = '') {
    const it = cur(), ex = it.explain || {};
    const lesson = ex.lesson ? `<p><a href="#/lektion/${encodeURIComponent(ex.lesson.id)}">→ ${esc(ex.lesson.label)}</a></p>` : '';
    const trans = it.transcriptDe && it.transcript && it.hideCtx ? `<p class="small mute">„${esc(it.transcript)}" = ${esc(it.transcriptDe)}</p>` : '';
    return `<div class="fb ${ok ? 'ok' : 'bad'}"><div class="h">${ok ? 'Richtig!' : 'Nicht ganz.'}</div>
      <div>${esc(ex.short || '')}${extra}</div>${trans}
      ${(ex.long || lesson) ? `<details class="more"${ok ? '' : ''}><summary>Mehr erklären</summary>${ex.long || ''}${lesson}</details>` : ''}
      ${!ok && ex.lesson ? lesson.replace('<p>', '<p class="small">') : ''}</div>
      <div class="row"><button class="btn pri" data-act="next">Weiter <kbd>Enter</kbd></button></div>`;
  }

  function render() {
    if (destroyed) return;
    if (i >= items.length) return finish();
    const it = cur();
    let h = head() + '<div class="ex">';
    if (it.kind === 'learn') {
      const v = it.v;
      h += `<div class="q">${esc(v.nl)}<small>${esc(v.ipa || '')} · ${esc(v.cefr)} · ${esc(v.category)}</small></div>
        <div class="card"><div class="big" style="font-size:1.4rem;font-family:var(--sans)">${esc(v.de)}</div>
        <p class="mono small">${esc(v.example_nl || '')}<br><span class="mute">${esc(v.example_de || '')}</span></p>
        ${v.cognate_hint ? `<p class="small">💡 ${esc(v.cognate_hint)}</p>` : ''}</div>${audioBar(it)}
        <div class="row"><button class="btn pri" data-act="next">Verstanden <kbd>Enter</kbd></button></div>`;
    } else if (it.kind === 'card') {
      const v = it.v, rev = Store.state.reviews[v.id];
      h += `<div class="q">${esc(v.nl)}<small>${esc(v.ipa || '')} · ${esc(v.cefr)}</small></div>${audioBar(it)}`;
      if (!revealed) {
        if (showHint) h += `<div class="ctx">${esc(v.example_nl || '(kein Beispiel)')}</div>`;
        h += `<div class="row"><button class="btn pri" data-act="reveal">Antwort zeigen <kbd>Space</kbd></button><button class="btn ghost" data-act="hint">Hinweis <kbd>H</kbd></button></div>`;
      } else {
        h += `<div class="card"><div class="big" style="font-size:1.5rem;font-family:var(--sans)">${esc(v.de)}</div>
          <p class="mono small">${esc(v.example_nl || '')}<br><span class="mute">${esc(v.example_de || '')}</span></p>
          ${v.cognate_hint ? `<p class="small">💡 ${esc(v.cognate_hint)}</p>` : ''}</div>
          <div class="grades">${GRADES.map(g => `<button class="btn ${g.g === 2 ? 'pri' : ''}" data-grade="${g.g}">${g.label} <kbd>${g.g + 1}</kbd><small>${previewInterval(rev, g.g)}</small></button>`).join('')}</div>`;
      }
    } else if (it.kind === 'mc') {
      h += `<div class="q">${esc(it.prompt)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</div>${audioBar(it)}${ctxBox(it)}
        <div class="opts">${it.options.map((o, k) => {
          let c = 'opt';
          if (phase === 'fb') c += k === it.answer ? ' ok' : (k === sel ? ' bad' : '');
          const dis = phase === 'fb' || elim.has(k);
          return `<button class="${c}" data-opt="${k}" ${dis ? 'disabled' : ''} ${elim.has(k) ? 'style="opacity:.3"' : ''}><kbd>${k + 1}</kbd><span>${esc(o)}</span></button>`;
        }).join('')}</div>`;
      if (phase === 'ask') h += `<div class="row"><button class="btn ghost" data-act="hint">50:50 <kbd>H</kbd></button></div>`;
      else h += feedback(sel === it.answer);
    } else if (it.kind === 'type') {
      const hintTxt = showHint ? stripArt(it.answer).split('').map((c, k) => k < hintLvl ? c : (c === ' ' ? ' ' : '_')).join(' ') : '';
      h += `<div class="q">${esc(it.prompt)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</div>${audioBar(it)}${ctxBox(it)}
        <input class="typein ${phase === 'fb' ? (sel.ok ? 'ok' : 'bad') : ''}" id="typed" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" ${phase === 'fb' ? 'readonly' : ''} value="${esc(phase === 'fb' ? sel.text : '')}" placeholder="Niederländisch tippen …">
        ${hintTxt ? `<div class="mono mute">${esc(hintTxt)}</div>` : ''}`;
      if (phase === 'ask') h += `<div class="row"><button class="btn pri" data-act="submit">Prüfen <kbd>Enter</kbd></button><button class="btn ghost" data-act="hint">Hinweis <kbd>Alt+H</kbd></button><span class="small mute">ë é ï: ohne Akzent zählt „fast richtig"</span></div>`;
      else {
        const note = sel.status === 'accent' ? ' Achte auf die Akzente: ' + esc(it.answer) + '.' : sel.ok ? '' : ` Richtig: <b>${esc(it.answer)}</b>` + (sel.status === 'close' ? ' (fast – Tippfehler?)' : '');
        const se = !sel.ok ? spellExplain(it, sel.text) : null;
        const ex = { ...(it.explain || {}) };
        if (se) { ex.short = se.short + ' ' + (ex.short || ''); ex.lesson = se.lesson; }
        const saved = it.explain; it.explain = ex;
        h += feedback(sel.ok, note); it.explain = saved;
      }
    }
    h += '</div>';
    root.innerHTML = h;
    bind();
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    const inp = root.querySelector('#typed');
    if (inp && phase === 'ask') inp.focus();
  }

  function bind() {
    root.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.opt != null) return answerMc(+b.dataset.opt);
      if (b.dataset.grade != null) return grade(+b.dataset.grade);
      ({ audio: () => play(1), slow: () => play(.7), next, reveal, hint, submit, ctx: toggleCtx })[b.dataset.act]?.();
    };
  }

  async function play(rate = 1) {
    const it = cur(); if (!it || !it.audio) return;
    const t = await AudioEngine.play(it.audio, { rate });
    const el = root.querySelector('#tier');
    if (el) { el.textContent = AudioEngine.tierLabel(t); el.className = 'audio-badge t' + t; }
  }
  function toggleCtx() { showCtx = true; render(); }
  function reveal() { revealed = true; render(); }
  function hint() {
    const it = cur();
    if (it.kind === 'mc' && phase === 'ask') {
      const wrong = it.options.map((_, k) => k).filter(k => k !== it.answer && !elim.has(k));
      if (wrong.length > 1) elim.add(wrong[Math.random() * wrong.length | 0]);
      render();
    } else if (it.kind === 'type' && phase === 'ask') {
      const v = root.querySelector('#typed') ? root.querySelector('#typed').value : '';
      showHint = true; hintLvl = Math.min(stripArt(it.answer).length - 1, hintLvl + 1); render();
      const inp = root.querySelector('#typed'); if (inp) { inp.value = v; inp.focus(); }
    } else if (it.kind === 'card' && !revealed) { showHint = true; render(); }
  }
  function award(n) { xp += n; Store.addXP(n); }

  function srsUpdate(it, correct) {
    if (!it.vocabId || it.noSrs) return;
    Store.saveReview(applyGrade(Store.state.reviews[it.vocabId] || newReview(it.vocabId), correct ? 2 : 0));
  }
  function answerMc(k) {
    const it = cur(); if (phase !== 'ask' || it.kind !== 'mc' || elim.has(k)) return;
    sel = k; phase = 'fb';
    const ok = k === it.answer;
    results.push({ item: it, correct: ok }); srsUpdate(it, ok); award(ok ? 5 : 1);
    render();
  }
  function submit() {
    const it = cur(); if (phase !== 'ask' || it.kind !== 'type') return;
    const inp = root.querySelector('#typed'); const text = inp ? inp.value : '';
    const r = checkTyped(text, it.answer, it.alts);
    if (r.status === 'empty') return;
    const ok = r.status === 'ok' || r.status === 'accent';
    sel = { text, status: r.status, ok };
    phase = 'fb';
    results.push({ item: it, correct: ok, typed: text }); srsUpdate(it, ok); award(ok ? 6 : 1);
    render();
  }
  function grade(g) {
    const it = cur(); if (it.kind !== 'card' || !revealed) return;
    Store.saveReview(applyGrade(Store.state.reviews[it.vocabId] || newReview(it.vocabId), g));
    results.push({ item: it, correct: g > 0 }); award([1, 4, 6, 8][g]);
    if (g === 0 && !it.requeued) items.push({ ...it, requeued: true });
    next();
  }
  function next() {
    const it = cur();
    if (it.kind === 'learn' && !Store.state.reviews[it.vocabId]) {
      const r = newReview(it.vocabId); r.due = Date.now(); Store.saveReview(r);
    }
    i++; phase = 'ask'; sel = null; revealed = false; hintLvl = 0; showHint = false; showCtx = false; elim.clear();
    render();
    autoplay();
  }
  function autoplay() {
    const it = cur();
    if (it && it.audio && it.autoplay && settings.autoAudio) play(1).catch(() => {});
  }

  function finish() {
    if (finished) return; finished = true;
    const graded = results.filter(r => r.item.kind !== 'learn');
    const ok = graded.filter(r => r.correct).length, total = graded.length;
    if (total) award(10);
    const res = { results: graded, correct: ok, total, xp };
    if (onFinish) onFinish(res);
    const wrong = graded.filter(r => !r.correct);
    const lessons = [...new Map(wrong.map(r => r.item.explain && r.item.explain.lesson).filter(Boolean).map(l => [l.id, l])).values()];
    root.innerHTML = `<div class="ex"><h1>${total ? (ok === total ? 'Perfekt!' : 'Geschafft') : 'Fertig'}</h1>
      <div class="stats"><div class="stat"><b>${ok}/${total}</b><span>richtig</span></div><div class="stat"><b>+${xp}</b><span>XP</span></div>
      <div class="stat"><b>${Store.state.progress.streak}</b><span>Tage Streak</span></div></div>
      ${wrong.length ? `<h2>Zum Nachschauen</h2><div class="card">${wrong.map(r => `<div style="margin:.3rem 0"><b>${esc(r.item.word || (r.item.v && r.item.v.nl) || r.item.prompt)}</b> <span class="mute small">${esc((r.item.explain && r.item.explain.short) || '')}</span></div>`).join('')}</div>` : ''}
      ${lessons.length ? `<p>${lessons.map(l => `<a class="btn sm" href="#/lektion/${encodeURIComponent(l.id)}">${esc(l.label)}</a>`).join(' ')}</p>` : ''}
      <div class="row"><a class="btn pri" href="#/heute">Zurück zu „Heute"</a>${again ? '<button class="btn" id="again">Nochmal <kbd>Enter</kbd></button>' : ''}</div></div>`;
    const ag = root.querySelector('#again'); if (ag) ag.onclick = again;
  }

  function primary() {
    if (finished) { if (again) again(); return; }
    const it = cur(); if (!it) return;
    if (it.kind === 'learn') next();
    else if (it.kind === 'card') { if (!revealed) reveal(); else grade(2); }
    else if (it.kind === 'mc') { if (phase === 'fb') next(); }
    else if (it.kind === 'type') { if (phase === 'ask') submit(); else next(); }
  }

  function onKey(e) {
    if (destroyed || e.ctrlKey || e.metaKey) return;
    const inInput = e.target && e.target.matches && e.target.matches('input,textarea');
    const k = e.key, kl = k.toLowerCase();
    if (inInput) {
      if (e.altKey && kl === 'a') { e.preventDefault(); play(1); }
      else if (e.altKey && kl === 'h') { e.preventDefault(); hint(); }
      else if (k === 'Enter') { e.preventDefault(); primary(); }
      return;
    }
    if (finished) { if (k === 'Enter') primary(); return; }
    const it = cur(); if (!it) return;
    if (k === ' ' || k === 'Enter') { e.preventDefault(); primary(); }
    else if (/^[1-4]$/.test(k)) {
      const n = +k - 1;
      if (it.kind === 'card' && revealed) grade(n);
      else if (it.kind === 'mc' && phase === 'ask' && n < it.options.length) answerMc(n);
    }
    else if (kl === 'a') play(1);
    else if (kl === 's') play(.7);
    else if (kl === 'h') hint();
    else if (kl === 't' && it.hideCtx) toggleCtx();
  }
  document.addEventListener('keydown', onKey);

  if (!items.length) {
    root.innerHTML = `<div class="ex"><h1>Nichts zu tun</h1><p class="sub">Hier ist gerade nichts fällig. Lerne neue Wörter oder mach einen Schnell-Drill.</p>
      <div class="row"><a class="btn pri" href="#/ueben/neu?n=5">Neue Wörter</a><a class="btn" href="#/heute">Zurück</a></div></div>`;
  } else { render(); autoplay(); }

  return { destroy() { destroyed = true; document.removeEventListener('keydown', onKey); AudioEngine.stop(); } };
}
