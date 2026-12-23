import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const J = p => JSON.parse(readFileSync(new URL('../data/' + p, import.meta.url)));
const vocab = J('vocab.json'), course = J('course.json'), sc = J('scenarios.json');

test('Vokabel-IDs eindeutig, ≥ 500 Einträge', () => {
  assert.equal(new Set(vocab.map(v => v.id)).size, vocab.length); assert.ok(vocab.length >= 650);
});
test('Jede Einheit hat Lektion, Wörter, Sätze, Lückentexte', () => {
  for (const u of course.units) {
    assert.ok(u.lesson.length, u.id); assert.ok(u.sentences.length, u.id); assert.ok(u.cloze.length, u.id);
    assert.ok(vocab.some(v => v.unit === u.id), u.id);
  }
});
test('Lückentexte: Antwort nicht in den falschen Optionen', () => {
  for (const u of course.units) for (const q of u.cloze) assert.ok(!q[2].includes(q[1]) && new Set(q[2]).size === q[2].length, q[0]);
});
test('Einstufungstest verweist auf existierende Einheiten', () => {
  const ids = new Set(course.units.map(u => u.id));
  for (const [, o, u] of course.placement) { assert.ok(ids.has(u)); assert.equal(new Set(o).size, o.length); }
});
test('Szenarien: eindeutige IDs, Schritte vorhanden', () => {
  assert.equal(new Set(sc.scenarios.map(s => s.id)).size, sc.scenarios.length);
  for (const s of sc.scenarios) assert.ok(s.steps.length >= 3, s.id);
});
test('App-ID ist überall gleich', () => {
  const id = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url))).id;
  assert.match(readFileSync(new URL('../js/appid.js', import.meta.url), 'utf8'), new RegExp(id));
  assert.match(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), new RegExp(id));
});
