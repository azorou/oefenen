import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeProgress, mergePlan, mergeDaily, mergeCourse } from '../js/merge.js';

test('XP und best: Maximum', () => {
  const m = mergeProgress({ xp: 10, best: 2, updated_at: 1 }, { xp: 30, best: 1, updated_at: 2 });
  assert.equal(m.xp, 30); assert.equal(m.best, 2);
});
test('Plan: erledigte Aufgaben bleiben erledigt', () => {
  const l = { updated_at: 1, tasks: [{ id: 'a', done: true }, { id: 'b', done: false }] };
  const r = { updated_at: 5, tasks: [{ id: 'a', done: false }, { id: 'b', done: true }] };
  const m = mergePlan(l, r);
  assert.ok(m.tasks.every(t => t.done));
});
test('Daily: pro Tag Maximum', () => {
  const m = mergeDaily({ '2026-01-01': { xp: 5, answers: 3, correct: 2, sec: 10 } }, { '2026-01-01': { xp: 8, answers: 2, correct: 2, sec: 5 } });
  assert.equal(m['2026-01-01'].xp, 8); assert.equal(m['2026-01-01'].answers, 3);
});
test('Course: fertige Einheiten gehen nicht verloren', () => {
  const m = mergeCourse({ units: { u01: { done: true } } }, { units: { u01: { done: false }, u02: { done: true } } });
  assert.ok(m.units.u01.done); assert.ok(m.units.u02.done);
});
