// The browser-side parsers in public/js/ticket.js are plain ES modules with
// no DOM access at import time, so they test in Node as they are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGameLine, gameToLine, parseShareHeader, parseDividends, applyShare } from '../public/js/ticket.js';

test('a standard line is 7 mains then the Powerball', () => {
  assert.deepEqual(parseGameLine('4 11 17 22 31 40 2 7'), { numbers: [4, 11, 17, 22, 31, 40, 2], powerball: 7, powerhit: false });
  assert.deepEqual(parseGameLine('4,11,17,22,31,40,2:7'), { numbers: [4, 11, 17, 22, 31, 40, 2], powerball: 7, powerhit: false });
});

test('system entries take 8 to 20 mains; PowerHit ends in PH', () => {
  assert.equal(parseGameLine('1 2 3 4 5 6 7 8 9').numbers.length, 8);
  assert.equal(parseGameLine(Array.from({ length: 20 }, (_, i) => i + 1).join(' ') + ' 3').numbers.length, 20);
  assert.equal(parseGameLine(Array.from({ length: 22 }, (_, i) => i + 1).join(' ')), null);
  assert.deepEqual(parseGameLine('4 11 17 22 31 40 2 PH'), { numbers: [4, 11, 17, 22, 31, 40, 2], powerball: null, powerhit: true });
});

test('rejects short lines, non-numbers, and PowerHit where a result is expected', () => {
  assert.equal(parseGameLine('1 2 3'), null);
  assert.equal(parseGameLine('1 2 3 4 5 6 x 7'), null);
  assert.equal(parseGameLine('4 11 17 22 31 40 2 PH', { exactMains: 7 }), null);
  assert.equal(parseGameLine('1 2 3 4 5 6 7 8 9', { exactMains: 7 }), null);
  assert.ok(parseGameLine('1 2 3 4 5 6 7 8', { exactMains: 7 }));
});

test('gameToLine round-trips', () => {
  const g = { numbers: [4, 11, 17, 22, 31, 40, 2], powerball: 7, powerhit: false };
  assert.deepEqual(parseGameLine(gameToLine(g)), g);
  assert.equal(gameToLine({ numbers: [1, 2, 3, 4, 5, 6, 7], powerhit: true }), '1 2 3 4 5 6 7 PH');
});

test('share headers', () => {
  assert.deepEqual(parseShareHeader('share 1 of 15'), { held: 1, total: 15 });
  assert.deepEqual(parseShareHeader('1/15'), { held: 1, total: 15 });
  assert.deepEqual(parseShareHeader('full'), { held: 1, total: 1 });
  assert.equal(parseShareHeader('4 11 17 22 31 40 2 7'), null);
});

test('dividends pasted from the Lott results page', () => {
  const text = `Division 8\n$18.25\n3 winning numbers and Powerball\n12,345 winners! (1,200 from WA)\nDivision 9\n$11.45\n2 winning numbers and Powerball\n580,661 winners`;
  assert.deepEqual(parseDividends(text), [
    { division: 8, blocDividend: 18.25, blocNumberOfWinners: 12345 },
    { division: 9, blocDividend: 11.45, blocNumberOfWinners: 580661 },
  ]);
  assert.deepEqual(parseDividends(''), []);
  assert.equal(parseDividends('some words with no divisions'), null);
  assert.equal(parseDividends('Division 8 $1.00 Division 8 $2.00'), null); // duplicate division
});

test('applyShare mirrors the server arithmetic', () => {
  assert.equal(applyShare(1825, 1, 15), 122);
  assert.equal(applyShare(1825, 1, 1), 1825);
});
