import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dividendMapCents, estimateWinnings } from '../lib/winnings-estimate.mjs';

const divisions = [
  { division: 8, blocDividend: 18.25 },
  { division: 9, blocDividend: 11.45 },
  { division: 7, blocDividend: 0 }, // not yet declared: ignored
];

test('dividend map keeps only positive declared amounts, in cents', () => {
  const map = dividendMapCents(divisions);
  assert.equal(map.get(8), 1825);
  assert.equal(map.get(9), 1145);
  assert.equal(map.has(7), false);
  assert.equal(dividendMapCents(null).size, 0);
});

test('no winners means no estimate', () => {
  assert.equal(estimateWinnings([], divisions), null);
  assert.equal(estimateWinnings(null, divisions), null);
});

test('full ticket: each winning line gets its division dividend', () => {
  const est = estimateWinnings([{ gameIndex: 2, division: 8 }, { gameIndex: 5, division: 9 }], divisions);
  assert.equal(est.totalCents, 1825 + 1145);
  assert.equal(est.allKnown, true);
  assert.deepEqual(est.lines, [
    { gameIndex: 2, division: 8, amountCents: 1825 },
    { gameIndex: 5, division: 9, amountCents: 1145 },
  ]);
});

test('a division with no published dividend leaves the line unknown', () => {
  const est = estimateWinnings([{ gameIndex: 1, division: 7 }, { gameIndex: 2, division: 8 }], divisions);
  assert.equal(est.allKnown, false);
  assert.equal(est.lines[0].amountCents, null);
  assert.equal(est.totalCents, 1825);
});

test('a 1/15 share rounds once per group, never losing or inventing a cent', () => {
  // Three Div 8 lines on a 1/15 share: 3 x 1825 / 15 = 365.00 exactly.
  const winners = [1, 2, 3].map((g) => ({ gameIndex: g, division: 8 }));
  const est = estimateWinnings(winners, divisions, { held: 1, total: 15 });
  assert.equal(est.totalCents, 365);
  assert.deepEqual(est.lines.map((l) => l.amountCents), [122, 122, 121]);
  // Two Div 9 lines: 2 x 1145 / 15 = 152.67 -> 153 total, split 77 + 76.
  const est2 = estimateWinnings([{ gameIndex: 1, division: 9 }, { gameIndex: 2, division: 9 }], divisions, { held: 1, total: 15 });
  assert.equal(est2.totalCents, 153);
  assert.deepEqual(est2.lines.map((l) => l.amountCents), [77, 76]);
});

test('lines can carry their own share (mixed ticket)', () => {
  const shareOf = (w) => (w.gameIndex === 1 ? { held: 1, total: 15 } : { held: 1, total: 1 });
  const est = estimateWinnings([{ gameIndex: 1, division: 8 }, { gameIndex: 2, division: 8 }], divisions, shareOf);
  assert.deepEqual(est.lines.map((l) => l.amountCents), [122, 1825]);
  assert.equal(est.totalCents, 1947);
});
