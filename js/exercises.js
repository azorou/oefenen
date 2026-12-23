// Übungen: Item-Builder + Session-Runner (Karten, Multiple Choice, Tippen, Lücken, Szenarien).
import { AudioEngine } from './audio.js';
import { Store } from './storage.js';
import { applyGrade, newReview, GRADES, previewInterval } from './srs.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const stripArt = s => String(s).replace(/^(de|het|een)\s+/i, '');
export const lessonHref = id => id.startsWith('unit:') ? '#/kurs/' + encodeURIComponent(id.slice(5)) : '#/lektion/' + encodeURIComponent(id);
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

// ----- Satz-Übungen aus dem Kurs -----
const unitLesson = u => ({ id: 'unit:' + u, label: 'Kurs: Lektion nachlesen' });
export function clozeItem(c) {
  const [sent, ans, wrong, why, unit] = c;
  const opts = shuffle([ans, ...wrong]);
  return {
    kind: 'mc', mode: 'cloze', prompt: sent, sub: 'Welches Wort passt?', options: opts, answer: opts.indexOf(ans), word: ans,
    explain: { short: `„${sent.replace('___', ans)}" – ${why}`, long: '', lesson: unitLesson(unit) },
  };
}
export function buildItem(sn) {
  const [nl, de, alts, unit] = sn;
  const words = nl.replace(/[.?!]+$/, '').split(' ');
  let tiles = words.map(w => ({ w }));
  for (let k = 0; k < 6 && words.length > 1; k++) { tiles = shuffle(tiles); if (tiles.map(t => t.w).join(' ') !== words.join(' ')) break; }
  return {
    kind: 'build', prompt: de, sub: 'Bilde den niederländischen Satz', tiles, answer: nl, alts: alts || [], word: nl,
    audio: { text: nl }, audioAfter: true,
    explain: { short: `Richtig: ${nl}`, long: '', lesson: unitLesson(unit) },
  };
}
export function translateItem(sn) {
  const [nl, de, alts, unit] = sn;
  return {
    kind: 'type', prompt: de, sub: 'Übersetze ins Niederländische', answer: nl, alts: alts || [], word: nl,
    audio: { text: nl }, audioAfter: true,
    explain: { short: `Richtig: ${nl}`, long: '', lesson: unitLesson(unit) },
  };
}
export function falseFriendItem(f) {
  const [nl, de, wrong, tip] = f;
  const opts = shuffle([de, ...wrong]);
  return {
    kind: 'mc', mode: 'ff', prompt: `Was bedeutet „${nl}"?`, sub: 'Vorsicht, falscher Freund?', options: opts, answer: opts.indexOf(de),
    audio: { text: nl }, autoplay: false, word: nl,
    explain: { short: `„${nl}" = ${de}. ${tip}`, long: '', lesson: { id: 'falschefreunde', label: 'Lektion: Falsche Freunde' } },
  };
}
export function speakItem(text, de, vocabId) {
  return { kind: 'speak', prompt: text, sub: de, vocabId, word: text, audio: vocabId ? { id: vocabId, text } : { text }, autoplay: false,
    explain: { short: `Sprich: ${text}`, long: '', lesson: { id: 'aussprache', label: 'Lektion: Aussprache' } } };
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
      const fresh = ctx.vocab.filter(v => !st.reviews[v.id] && (!opts.ids || opts.ids.includes(v.id))).map((v, i) => ({ v, i }))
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
    case 'bauen': return pick(reach(ctx.sentences, ctx), n).map(buildItem);
    case 'satz': return pick(reach(ctx.clozes, ctx), n).map(clozeItem);
    case 'uebersetzen': return pick(reach(ctx.sentences, ctx), n).map(translateItem);
    case 'falsch': return pick(ctx.falsefriends || [], n).map(falseFriendItem);
    case 'sprechen': {
      const words = pick(base.filter(v => v.nl.split(' ').length <= 3), Math.ceil(n / 2)).map(v => speakItem(v.nl, v.de, v.id));
      const sents = pick(reach(ctx.sentences, ctx), Math.floor(n / 2)).map(x => speakItem(x[0], x[1]));
      return shuffle([...words, ...sents]);
    }
    case 'schwach': {
      const weak = Object.values(st.reviews).map(r => ({ r, miss: (r.lapses || 0) + (r.log || []).slice(-5).filter(l => l.g === 0).length }))
        .filter(x => x.miss > 0 && ctx.vocabById[x.r.id]).sort((a, b) => b.miss - a.miss).slice(0, n).map(x => ctx.vocabById[x.r.id]);
      return shuffle(weak).flatMap(v => [mcFromVocab(ctx, v, 'de2nl'), typeFromVocab(v, false)]).slice(0, n * 2);
    }
    default: return [];
  }
}
const reach = (arr, ctx) => { const r = (arr || []).filter(x => !ctx.reached || ctx.reached.has(x[x.length - 1])); return r.length >= 4 ? r : (arr || []); };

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
  let built = [], recState = 'idle', recMsg = '', t0 = Date.now(), hintTile = -1;
  let retry = [];
  let i = 0, sel = null, phase = 'ask', results = [], revealed = false, hintLvl = 0, showHint = false, showCtx = false, xp = 0, finished = false, destroyed = false;
  const elim = new Set();
  const cur = () => items[i];

  const head = () => `<div class="ex-head"><a class="btn sm ghost" href="${backHref}" aria-label="Beenden">✕</a>
    <div class="bar"><i style="width:${Math.round(i / items.length * 100)}%"></i></div><span class="mono small mute">${Math.min(i + 1, items.length)}/${items.length}</span>${cur() && cur().retry ? '<span class="tag carry">Korrektur</span>' : ''}</div>`;

  const speedPref = () => Store.state.progress.settings.speed || 'normal';
  const audioBar = it => {
    if (!it.audio || (it.audioAfter && phase !== 'fb')) return '';
    return `<div class="row"><button class="btn sm" data-act="audio">▶ Anhören <kbd>A</kbd></button>
      <button class="btn sm" data-act="slow">▶ Langsam <kbd>S</kbd></button>
      <span class="seg" role="group" aria-label="Tempo beim Anhören"><button data-speed="normal" class="${speedPref() === 'normal' ? 'on' : ''}">normal</button><button data-speed="slow" class="${speedPref() === 'slow' ? 'on' : ''}">langsam</button></span>
      <span class="audio-badge" id="tier"></span>
      ${it.vocabId ? `<a class="btn sm ghost" target="_blank" rel="noopener" href="${AudioEngine.forvoUrl(it.audio.text)}">Forvo ↗</a>` : ''}
      ${it.hideCtx && !showCtx ? '<button class="btn sm ghost" data-act="ctx">Text zeigen <kbd>T</kbd></button>' : ''}</div>`;
  };
  const ctxBox = it => (it.ctx && (!it.hideCtx || showCtx || phase === 'fb'))
    ? `<div class="ctx">${esc(it.ctx)}</div>`
    : (it.hideCtx && it.transcript && (showCtx || phase === 'fb') ? `<div class="ctx">${esc(it.transcript)}${it.transcriptDe && phase === 'fb' ? '\n— ' + esc(it.transcriptDe) : ''}</div>` : '');

  function feedback(ok, extra = '') {
    const it = cur(), ex = it.explain || {};
    const lesson = ex.lesson ? `<p><a href="${lessonHref(ex.lesson.id)}" target="_blank" rel="noopener">→ ${esc(ex.lesson.label)}</a></p>` : '';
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
    } else if (it.kind === 'build') {
      const rest = it.tiles.map((_, k) => k).filter(k => !built.includes(k));
      const sentence = built.map(k => it.tiles[k].w).join(' ');
      h += `<div class="q">${esc(it.prompt)}<small>${esc(it.sub)}</small></div>${audioBar(it)}
        <div class="ctx" style="min-height:3.2rem">${built.length ? built.map(k => `<button class="btn sm" data-un="${k}" ${phase === 'fb' ? 'disabled' : ''}>${esc(it.tiles[k].w)}</button>`).join(' ') : '<span class="mute">Tippe die Wörter in der richtigen Reihenfolge …</span>'}</div>
        <div class="row">${rest.map((k, pos) => `<button class="btn ${k === hintTile ? 'pri' : ''}" data-tile="${k}" ${phase === 'fb' ? 'disabled' : ''}>${esc(it.tiles[k].w)}${pos < 9 ? ` <kbd>${pos + 1}</kbd>` : ''}</button>`).join('')}</div>`;
      if (phase === 'ask') h += `<div class="row"><button class="btn pri" data-act="check" ${rest.length ? 'disabled' : ''}>Prüfen <kbd>Enter</kbd></button><button class="btn ghost" data-act="back">⌫ zurück <kbd>Backspace</kbd></button><button class="btn ghost" data-act="hint">Hinweis <kbd>H</kbd></button></div>`;
      else h += feedback(sel.ok, sel.ok ? '' : ` Dein Satz: ${esc(sentence)}`);
    } else if (it.kind === 'speak') {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      h += `<div class="q">${esc(it.prompt)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</div>${audioBar({ ...it, audioAfter: false })}`;
      if (phase === 'ask') {
        h += SR
          ? `<div class="row"><button class="btn pri" data-act="rec" ${recState === 'listen' ? 'disabled' : ''}>${recState === 'listen' ? '● Ich höre zu …' : '🎤 Aufnehmen'} <kbd>Space</kbd></button></div><p class="small mute">${esc(recMsg) || 'Erst anhören, dann nachsprechen. (Chrome/Edge senden die Aufnahme zur Erkennung an den Browser-Anbieter.)'}</p>`
          : `<p class="small mute">Dieser Browser hat keine Spracherkennung. Sprich laut nach und bewerte dich selbst:</p><div class="row"><button class="btn pri" data-self="1">Hat geklappt</button><button class="btn" data-self="0">Nochmal üben</button></div>`;
      } else {
        h += `<div class="fb ${sel.ok ? 'ok' : 'bad'}"><div class="h">${sel.ok ? 'Gut verstanden!' : 'Noch nicht ganz.'}</div>
          ${sel.heard ? `<div>Erkannt: <b>${esc(sel.heard)}</b> (${Math.round(sel.ratio * 100)} % Übereinstimmung)</div>` : ''}<div class="small mute">Ziel: ${esc(it.prompt)}</div>
          ${!sel.ok ? `<p class="small"><a href="${lessonHref('aussprache')}">→ Lektion: Aussprache</a></p>` : ''}</div>
          <div class="row"><button class="btn pri" data-act="next">Weiter <kbd>Enter</kbd></button></div>`;
      }
    } else if (it.kind === 'type') {
      const hintTxt = showHint ? stripArt(it.answer).split('').map((c, k) => k < hintLvl ? c : (c === ' ' ? ' ' : '_')).join(' ') : '';
      h += `<div class="q">${esc(it.prompt)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</div>${audioBar(it)}${ctxBox(it)}
        <input class="typein ${phase === 'fb' ? (sel.ok ? 'ok' : 'bad') : ''}" id="typed" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" ${phase === 'fb' ? 'readonly' : ''} value="${esc(phase === 'fb' ? sel.text : '')}" placeholder="Niederländisch tippen …">
        ${hintTxt ? `<div class="mono mute">${esc(hintTxt)}</div>` : ''}`;
      if (phase === 'ask') h += `<div class="row"><button class="btn pri" data-act="submit">Prüfen <kbd>Enter</kbd></button><button class="btn ghost" data-act="hint">Hinweis <kbd>Alt+H</kbd></button><span class="small mute">ë é ï: ohne Akzent zählt „fast richtig"</span></div>`;
      else {
        const note = sel.status === 'accent' ? ' Achte auf die Akzente: ' + esc(it.answer) + '.' : sel.ok ? '' : ` Richtig: <b>${esc(it.answer)}</b>` + (sel.status === 'close' ? ' (fast – Tippfehler?)' : '');
        const se = !sel.ok && it.vocabId ? spellExplain(it, sel.text) : null;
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
      const a = e.target.closest('a.ghost[aria-label="Beenden"]');
      if (a && !finished && i > 0 && !confirm('Übung abbrechen? Die Aufgaben dieser Runde gehen verloren.')) { e.preventDefault(); return; }
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.opt != null) return answerMc(+b.dataset.opt);
      if (b.dataset.tile != null) { built.push(+b.dataset.tile); hintTile = -1; return render(); }
      if (b.dataset.un != null) { built = built.filter(k => k !== +b.dataset.un); return render(); }
      if (b.dataset.speed) { Store.setSetting('speed', b.dataset.speed); return render(); }
      if (b.dataset.self != null) return speakDone({ ok: b.dataset.self === '1', ratio: b.dataset.self === '1' ? 1 : 0 });
      if (b.dataset.grade != null) return grade(+b.dataset.grade);
      ({ audio: () => play(false), slow: () => play(true), next, reveal, hint, submit, ctx: toggleCtx, check: checkBuild, back: () => { built.pop(); render(); }, rec: startRec })[b.dataset.act]?.();
    };
  }

  async function play(slow) {
    const it = cur(); if (!it || !it.audio) return;
    if (slow === undefined || slow === false) slow = speedPref() === 'slow';
    const t = await AudioEngine.play(it.audio, { slow });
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
    } else if (it.kind === 'build' && phase === 'ask') {
      const want = it.answer.replace(/[.?!]+$/, '').split(' ')[built.length];
      const okPrefix = built.every((k, n) => it.tiles[k].w === it.answer.replace(/[.?!]+$/, '').split(' ')[n]);
      if (!okPrefix) built = [];
      const w2 = it.answer.replace(/[.?!]+$/, '').split(' ')[built.length];
      hintTile = it.tiles.findIndex((t, k) => !built.includes(k) && t.w === w2); void want; render();
    } else if (it.kind === 'card' && !revealed) { showHint = true; render(); }
  }
  function award(n) { xp += n; Store.addXP(n); }
  function log(ok) { if (cur() && cur().retry) return; Store.logAnswer(ok); Store.logTime(Math.min(45, (Date.now() - t0) / 1000)); }
  function checkBuild() {
    const it = cur(); if (phase !== 'ask' || it.kind !== 'build' || built.length !== it.tiles.length) return;
    const text = built.map(k => it.tiles[k].w).join(' ');
    const ok = checkTyped(text, it.answer, it.alts).status === 'ok';
    sel = { ok, text }; phase = 'fb'; results.push({ item: it, correct: ok }); award(ok ? 6 : 1); log(ok); render();
  }
  function startRec() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition; const it = cur();
    if (!SR || recState === 'listen' || phase !== 'ask') return;
    const r = new SR(); r.lang = 'nl-NL'; r.maxAlternatives = 3; r.interimResults = false;
    recState = 'listen'; recMsg = ''; render();
    r.onresult = e => {
      const alts = [...e.results[0]].map(a => a.transcript);
      const sc = alts.map(t => ({ t, ratio: 1 - lev(noAccent(t), noAccent(it.prompt)) / Math.max(noAccent(t).length, noAccent(it.prompt).length, 1) }));
      const best = sc.sort((a, b) => b.ratio - a.ratio)[0];
      recState = 'idle'; speakDone({ ok: best.ratio >= 0.75, ratio: best.ratio, heard: best.t });
    };
    r.onerror = e => { recState = 'idle'; recMsg = e.error === 'not-allowed' ? 'Mikrofon nicht erlaubt.' : e.error === 'no-speech' ? 'Nichts gehört – nochmal versuchen.' : 'Erkennung fehlgeschlagen (' + e.error + ').'; render(); };
    r.onend = () => { if (recState === 'listen') { recState = 'idle'; render(); } };
    try { r.start(); } catch { recState = 'idle'; render(); }
  }
  function speakDone(res) {
    const it = cur(); if (it.kind !== 'speak' || phase !== 'ask') return;
    sel = res; phase = 'fb'; results.push({ item: it, correct: res.ok }); srsUpdate(it, res.ok); award(res.ok ? 6 : 1); log(res.ok); render();
  }

  function srsUpdate(it, correct) {
    if (!it.vocabId || it.noSrs || it.retry) return;
    Store.saveReview(applyGrade(Store.state.reviews[it.vocabId] || newReview(it.vocabId), correct ? 2 : 0));
  }
  function answerMc(k) {
    const it = cur(); if (phase !== 'ask' || it.kind !== 'mc' || elim.has(k)) return;
    sel = k; phase = 'fb';
    const ok = k === it.answer;
    results.push({ item: it, correct: ok }); srsUpdate(it, ok); award(ok ? 5 : 1); log(ok);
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
    results.push({ item: it, correct: ok, typed: text }); srsUpdate(it, ok); award(ok ? 6 : 1); log(ok);
    render();
  }
  function grade(g) {
    const it = cur(); if (it.kind !== 'card' || !revealed) return;
    Store.saveReview(applyGrade(Store.state.reviews[it.vocabId] || newReview(it.vocabId), g));
    results.push({ item: it, correct: g > 0 }); award([1, 4, 6, 8][g]); log(g > 0);
    if (g === 0 && !it.requeued) items.push({ ...it, requeued: true });
    next();
  }
  const shuffleArr = a => a.map(x => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map(p => p[1]);
  function next() {
    const it = cur();
    if (it.kind === 'learn' && !Store.state.reviews[it.vocabId]) {
      const r = newReview(it.vocabId); r.due = Date.now(); Store.saveReview(r);
    }
    const last = results[results.length - 1];
    if (last && last.item === it && !last.correct && it.kind !== 'card' && it.kind !== 'learn' && (it.tries || 0) < 3) retry.push({ ...it, retry: true, tries: (it.tries || 0) + 1 });
    i++;
    if (i >= items.length && retry.length) { items.push(...shuffleArr(retry)); retry = []; }
    phase = 'ask'; sel = null; built = []; hintTile = -1; recState = 'idle'; recMsg = ''; t0 = Date.now(); revealed = false; hintLvl = 0; showHint = false; showCtx = false; elim.clear();
    render();
    autoplay();
  }
  function autoplay() {
    const it = cur();
    if (it && it.audio && it.autoplay && settings.autoAudio) play().catch(() => {});
  }

  function finish() {
    if (finished) return; finished = true;
    const graded = results.filter(r => r.item.kind !== 'learn' && !r.item.retry);
    const fixed = new Set(results.filter(r => r.item.retry && r.correct).map(r => r.item.prompt || r.item.word || r.item.vocabId)).size;
    const ok = graded.filter(r => r.correct).length, total = graded.length;
    if (total) award(10);
    const res = { results: graded, correct: ok, total, xp };
    if (onFinish) onFinish(res);
    const wrong = graded.filter(r => !r.correct);
    const lessons = [...new Map(wrong.map(r => r.item.explain && r.item.explain.lesson).filter(Boolean).map(l => [l.id, l])).values()];
    root.innerHTML = `<div class="ex"><h1>${total ? (ok === total ? 'Perfekt!' : 'Geschafft') : 'Fertig'}</h1>
      <div class="stats"><div class="stat"><b>${ok}/${total}</b><span>richtig</span></div><div class="stat"><b>+${xp}</b><span>XP</span></div>${fixed ? `<div class="stat"><b>${fixed}</b><span>korrigiert</span></div>` : ''}
      <div class="stat"><b>${Store.state.progress.streak}</b><span>Tage Streak</span></div></div>
      ${wrong.length ? `<h2>Zum Nachschauen</h2><div class="card">${wrong.map(r => `<div style="margin:.3rem 0"><b>${esc(r.item.word || (r.item.v && r.item.v.nl) || r.item.prompt)}</b> <span class="mute small">${esc((r.item.explain && r.item.explain.short) || '')}</span></div>`).join('')}</div>` : ''}
      ${lessons.length ? `<p>${lessons.map(l => `<a class="btn sm" href="${lessonHref(l.id)}">${esc(l.label)}</a>`).join(' ')}</p>` : ''}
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
    else if (it.kind === 'build') { if (phase === 'ask') checkBuild(); else next(); }
    else if (it.kind === 'speak') { if (phase === 'ask') startRec(); else next(); }
  }

  function onKey(e) {
    if (destroyed || e.ctrlKey || e.metaKey) return;
    const inInput = e.target && e.target.matches && e.target.matches('input,textarea');
    const k = e.key, kl = k.toLowerCase();
    if (inInput) {
      if (e.altKey && kl === 'a') { e.preventDefault(); play(); }
      else if (e.altKey && kl === 'h') { e.preventDefault(); hint(); }
      else if (k === 'Enter') { e.preventDefault(); primary(); }
      return;
    }
    if (finished) { if (k === 'Enter') primary(); return; }
    const it = cur(); if (!it) return;
    if (k === ' ' || k === 'Enter') { e.preventDefault(); primary(); }
    else if (k === 'Backspace' && it.kind === 'build' && phase === 'ask') { built.pop(); render(); }
    else if (it.kind === 'build' && phase === 'ask' && /^[1-9]$/.test(k)) {
      const rest = it.tiles.map((_, q) => q).filter(q => !built.includes(q)); const q = rest[+k - 1];
      if (q != null) { built.push(q); hintTile = -1; render(); }
    }
    else if (/^[1-4]$/.test(k)) {
      const n = +k - 1;
      if (it.kind === 'card' && revealed) grade(n);
      else if (it.kind === 'mc' && phase === 'ask' && n < it.options.length) answerMc(n);
    }
    else if (kl === 'a') play();
    else if (kl === 's') play(true);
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
