import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, gameFor, drawDayOk, validateGameFor, validateResultFor, matchTicketFor, divisionText } from '../lib/games.mjs';

test('draw nights per game', () => {
  assert.equal(drawDayOk('powerball', '2026-12-17'), true);   // Thursday
  assert.equal(drawDayOk('powerball', '2026-12-19'), false);
  assert.equal(drawDayOk('saturday', '2026-12-19'), true);    // Saturday
  assert.equal(drawDayOk('ozlotto', '2026-12-22'), true);     // Tuesday
  assert.equal(drawDayOk('medley', '2026-12-21'), true);      // Monday
  assert.equal(drawDayOk('medley', '2026-12-22'), false);
  assert.equal(drawDayOk('setforlife', '2026-12-20'), true);  // any night
  assert.equal(gameFor('nonsense').label, 'Powerball');
});

test('lines validate per game and store in the common row shape', () => {
  const pb = validateGameFor('powerball', { numbers: [1, 2, 3, 4, 5, 6, 7], powerball: 8 });
  assert.equal(pb.ok, true); assert.equal(pb.powerball, 8);
  const sat = validateGameFor('saturday', { numbers: [45, 1, 12, 23, 34, 40] });
  assert.deepEqual(sat, { ok: true, numbers: [1, 12, 23, 34, 40, 45], powerball: null, powerhit: false });
  assert.equal(validateGameFor('saturday', { numbers: [1, 2, 3, 4, 5, 46] }).ok, false);
  assert.equal(validateGameFor('ozlotto', { numbers: [1, 2, 3, 4, 5, 6, 47] }).ok, true);
  assert.equal(validateGameFor('setforlife', { numbers: [1, 2, 3, 4, 5, 6, 44] }).ok, true);
  assert.equal(validateGameFor('setforlife', { numbers: [1, 2, 3, 4, 5, 6, 45] }).ok, false);
});

test('results validate per game: Powerball keeps its powerball, the rest keep extras', () => {
  const pb = validateResultFor('powerball', { numbers: [1, 2, 3, 4, 5, 6, 7], powerball: 9 });
  assert.deepEqual([pb.powerball, pb.extras], [9, null]);
  const sat = validateResultFor('saturday', { numbers: [1, 2, 3, 4, 5, 6], extras: [7, 8] });
  assert.deepEqual([sat.ok, sat.powerball, sat.extras], [true, null, [7, 8]]);
  assert.equal(validateResultFor('saturday', { numbers: [1, 2, 3, 4, 5, 6], extras: [7] }).ok, false);
  const oz = validateResultFor('ozlotto', { numbers: [1, 2, 3, 4, 5, 6, 7], extras: [8, 9, 10] });
  assert.equal(oz.ok, true);
  const sfl = validateResultFor('setforlife', { numbers: [1, 2, 3, 4, 5, 6, 7], extras: [8, 9] });
  assert.deepEqual(sfl.extras, [8, 9]);
});

test('matching routes to the right game rules from a stored result row', () => {
  // Saturday Lotto: 5 winning + 1 supp = Div 2; Millionaire Medley 1 winning + 2 supps = Div 6
  const satResult = { numbers: [1, 2, 3, 4, 5, 6], powerball: null, extras: [7, 8] };
  const games = [
    { game_index: 1, numbers: [1, 2, 3, 4, 5, 7], powerball: null, powerhit: false },
    { game_index: 2, numbers: [1, 7, 8, 20, 30, 40], powerball: null, powerhit: false },
  ];
  const sat = matchTicketFor('saturday', games, satResult);
  assert.deepEqual(sat.winners.map((w) => [w.gameIndex, w.division]), [[1, 2]]);
  assert.equal(sat.matches[0].extraCount, 1);
  const med = matchTicketFor('medley', games, satResult);
  assert.deepEqual(med.winners.map((w) => [w.gameIndex, w.division]), [[1, 2], [2, 6]]);
  // Oz Lotto 3 winning + 1 supp = Div 7
  const oz = matchTicketFor('ozlotto', [{ game_index: 1, numbers: [1, 2, 3, 8, 20, 30, 40], powerball: null, powerhit: false }],
    { numbers: [1, 2, 3, 4, 5, 6, 7], powerball: null, extras: [8, 9, 10] });
  assert.equal(oz.winners[0].division, 7);
  // Set for Life 3 winning + 1 bonus = Div 8
  const sfl = matchTicketFor('setforlife', [{ game_index: 1, numbers: [1, 2, 3, 8, 20, 30, 40], powerball: null, powerhit: false }],
    { numbers: [1, 2, 3, 4, 5, 6, 7], powerball: null, extras: [8, 9] });
  assert.equal(sfl.winners[0].division, 8);
  // Powerball still honours PowerHit
  const pb = matchTicketFor('powerball', [{ game_index: 1, numbers: [1, 2, 20, 30, 31, 32, 33], powerball: null, powerhit: true }],
    { numbers: [1, 2, 3, 4, 5, 6, 7], powerball: 9, extras: null });
  assert.equal(pb.winners[0].division, 9);
  assert.equal(pb.matches[0].powerballMatched, true);
  assert.equal(divisionText('ozlotto', 7), '3 winning numbers + 1 supplementary');
  assert.equal(Object.keys(GAMES).length, 5);
});
