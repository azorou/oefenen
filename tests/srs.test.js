import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyGrade, newReview, mergeReview } from '../js/srs.js';

test('Grade 0 erhöht lapses, reps steigt immer', () => {
  const r = applyGrade(newReview('x'), 0, 1000);
  assert.equal(r.lapses, 1); assert.equal(r.reps, 1); assert.equal(r.step, 0);
});
test('Intervalle wachsen bei guten Antworten', () => {
  let r = newReview('x'); const iv = [];
  for (let i = 0; i < 4; i++) { r = applyGrade(r, 2, 0); iv.push(r.interval); }
  assert.ok(iv[3] > iv[1]);
});
test('Log ist auf 30 begrenzt', () => {
  let r = newReview('x'); for (let i = 0; i < 40; i++) r = applyGrade(r, 2, i);
  assert.equal(r.log.length, 30);
});
test('mergeReview nimmt die mit mehr reps', () => {
  const a = { ...newReview('x'), reps: 5 }, b = { ...newReview('x'), reps: 3 };
  assert.equal(mergeReview(a, b).reps, 5);
  assert.equal(mergeReview(b, a).reps, 5);
});
