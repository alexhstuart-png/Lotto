import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSatGame, validateSatResult, matchSatGame, matchMedleyGame } from '../lib/saturday.mjs';

test('Saturday Lotto validation: 6 numbers 1-45, systems 7-20, results 6+2', () => {
  assert.equal(validateSatGame({ numbers: [2, 24, 25, 28, 29, 42] }).ok, true);
  assert.equal(validateSatGame({ numbers: [2, 24, 25, 28, 29, 46] }).ok, false); // out of range
  assert.equal(validateSatGame({ numbers: [2, 24, 25, 28, 29] }).ok, false);     // too few
  assert.equal(validateSatGame({ numbers: [2, 24, 25, 28, 29, 29] }).ok, false); // repeat
  assert.equal(validateSatGame({ numbers: [1, 2, 3, 4, 5, 6, 7, 8] }).ok, true);  // system 8
  assert.equal(validateSatGame({ numbers: Array.from({ length: 21 }, (_, i) => i + 1) }).ok, false);
  assert.deepEqual(validateSatGame({ numbers: [42, 2, 29, 25, 28, 24] }).numbers, [2, 24, 25, 28, 29, 42]);

  const r = validateSatResult({ numbers: [45, 3, 1, 20, 11, 30], supps: [9, 2] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.numbers, [1, 3, 11, 20, 30, 45]);
  assert.deepEqual(r.supps, [2, 9]);
  assert.equal(validateSatResult({ numbers: [1, 2, 3, 4, 5, 6], supps: [6, 9] }).ok, false); // supp overlaps
  assert.equal(validateSatResult({ numbers: [1, 2, 3, 4, 5, 6], supps: [9] }).ok, false);    // one supp
  assert.equal(validateSatResult({ numbers: [1, 2, 3, 4, 5, 6, 7], supps: [8, 9] }).ok, false); // 7 winning
});

test('Saturday Lotto matching and divisions', () => {
  const result = { numbers: [1, 2, 3, 4, 5, 6], supps: [7, 8] };
  const div = (nums) => matchSatGame({ numbers: nums }, result).division;
  assert.equal(div([1, 2, 3, 4, 5, 6]), 1);          // all 6
  assert.equal(div([1, 2, 3, 4, 5, 7]), 2);          // 5 + supp
  assert.equal(div([1, 2, 3, 4, 5, 40]), 3);         // 5
  assert.equal(div([1, 2, 3, 4, 7, 8]), 4);          // 4 (supps don't lift it)
  assert.equal(div([1, 2, 3, 7, 30, 40]), 5);        // 3 + supp
  assert.equal(div([1, 2, 3, 20, 30, 40]), 6);       // 3 alone
  assert.equal(div([1, 2, 7, 8, 30, 40]), null);     // 2 + both supps: nothing
  assert.equal(div([1, 7, 8, 20, 30, 40]), null);    // 1 + both supps: nothing
  assert.equal(div([7, 8, 20, 30, 40, 45]), null);   // supps only
  assert.equal(div([1, 2, 7, 20, 30, 40]), null);    // 2 + one supp

  const m = matchSatGame({ numbers: [1, 2, 3, 7, 30, 40] }, result);
  assert.deepEqual(m.matchedNumbers, [1, 2, 3]);
  assert.deepEqual(m.matchedSupps, [7]);
  assert.equal(m.matchCount, 3);
  assert.equal(m.suppCount, 1);
  assert.equal(m.isWinner, true);

  // system 8 holding all 6 winning -> Division 1 (best line)
  const sys = matchSatGame({ numbers: [1, 2, 3, 4, 5, 6, 7, 40] }, result);
  assert.equal(sys.division, 1);
  assert.equal(sys.matchCount, 6);
  // system 7 with 5 winning + a supp -> Division 2
  assert.equal(matchSatGame({ numbers: [1, 2, 3, 4, 5, 7, 40] }, result).division, 2);
});

test('Millionaire Medley divisions: Div 6 is 1 or 2 winning + both supps, 3 winning alone is nothing', () => {
  const result = { numbers: [1, 2, 3, 4, 5, 6], supps: [7, 8] };
  const div = (nums) => matchMedleyGame({ numbers: nums }, result).division;
  assert.equal(div([1, 2, 3, 4, 5, 6]), 1);
  assert.equal(div([1, 2, 3, 4, 5, 7]), 2);
  assert.equal(div([1, 2, 3, 4, 5, 40]), 3);
  assert.equal(div([1, 2, 3, 4, 7, 8]), 4);
  assert.equal(div([1, 2, 3, 7, 30, 40]), 5);        // 3 + supp
  assert.equal(div([1, 2, 3, 20, 30, 40]), null);    // 3 alone: nothing on Medley
  assert.equal(div([1, 2, 7, 8, 30, 40]), 6);        // 2 + both supps
  assert.equal(div([1, 7, 8, 20, 30, 40]), 6);       // 1 + both supps
  assert.equal(div([1, 2, 7, 20, 30, 40]), null);    // 2 + one supp
  assert.equal(div([7, 8, 20, 30, 40, 45]), null);   // supps only
});
