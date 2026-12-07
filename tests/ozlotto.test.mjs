import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateOzGame, validateOzResult, matchOzGame } from '../lib/ozlotto.mjs';

test('Oz Lotto validation: 7 numbers 1-47, systems 8-20, results 7+3', () => {
  assert.equal(validateOzGame({ numbers: [2, 12, 22, 24, 31, 40, 46] }).ok, true);
  assert.equal(validateOzGame({ numbers: [2, 12, 22, 24, 31, 40, 48] }).ok, false); // out of range
  assert.equal(validateOzGame({ numbers: [2, 12, 22, 24, 31, 40] }).ok, false);     // too few
  assert.equal(validateOzGame({ numbers: [1, 2, 3, 4, 5, 6, 7, 8] }).ok, true);     // system 8
  assert.equal(validateOzGame({ numbers: Array.from({ length: 21 }, (_, i) => i + 1) }).ok, false);

  const r = validateOzResult({ numbers: [47, 3, 1, 20, 11, 30, 9], supps: [12, 2, 40] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.numbers, [1, 3, 9, 11, 20, 30, 47]);
  assert.deepEqual(r.supps, [2, 12, 40]);
  assert.equal(validateOzResult({ numbers: [1, 2, 3, 4, 5, 6, 7], supps: [7, 9, 10] }).ok, false); // overlap
  assert.equal(validateOzResult({ numbers: [1, 2, 3, 4, 5, 6, 7], supps: [9, 10] }).ok, false);    // two supps
});

test('Oz Lotto matching and divisions', () => {
  const result = { numbers: [1, 2, 3, 4, 5, 6, 7], supps: [8, 9, 10] };
  const div = (nums) => matchOzGame({ numbers: nums }, result).division;
  assert.equal(div([1, 2, 3, 4, 5, 6, 7]), 1);
  assert.equal(div([1, 2, 3, 4, 5, 6, 8]), 2);        // 6 + supp
  assert.equal(div([1, 2, 3, 4, 5, 6, 40]), 3);       // 6
  assert.equal(div([1, 2, 3, 4, 5, 9, 40]), 4);       // 5 + supp
  assert.equal(div([1, 2, 3, 4, 5, 30, 40]), 5);      // 5
  assert.equal(div([1, 2, 3, 4, 8, 9, 10]), 6);       // 4 (supps don't lift it)
  assert.equal(div([1, 2, 3, 10, 30, 40, 45]), 7);    // 3 + supp
  assert.equal(div([1, 2, 3, 20, 30, 40, 45]), null); // 3 alone
  assert.equal(div([1, 2, 8, 9, 10, 40, 45]), null);  // 2 + supps: nothing
  const sys = matchOzGame({ numbers: [1, 2, 3, 4, 5, 6, 7, 8, 40] }, result);
  assert.equal(sys.division, 1);
  assert.equal(sys.matchCount, 7);
});
