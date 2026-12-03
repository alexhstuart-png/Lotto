import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchGame, matchTicket } from '../lib/matching.mjs';

test('spec highlighting scenario: official 4 8 17 22 31 44 vs game 4 11 17 22 31 40 highlights 4, 17, 22, 31 only', () => {
  const m = matchGame(
    { numbers: [4, 11, 17, 22, 31, 40], powerball: 2 },
    { numbers: [4, 8, 17, 22, 31, 44], powerball: 7 }
  );
  assert.deepEqual(m.matchedNumbers, [4, 17, 22, 31]);
  assert.equal(m.matchCount, 4);
  assert.equal(m.powerballMatched, false);
});

test('Powerball-legal version of the spec scenario (7 mains, as seeded)', () => {
  const m = matchGame(
    { numbers: [4, 11, 12, 17, 22, 31, 35], powerball: 2 },
    { numbers: [4, 8, 17, 22, 31, 33, 34], powerball: 6 }
  );
  assert.deepEqual(m.matchedNumbers, [4, 17, 22, 31]);
  assert.equal(m.matchCount, 4);
  assert.equal(m.powerballMatched, false);
  assert.equal(m.division, null); // 4 mains without PB is not a division
  assert.equal(m.isWinner, false);
});

test('division table is correct for every winning combination', () => {
  const result = { numbers: [1, 2, 3, 4, 5, 6, 7], powerball: 10 };
  const game = (mains, pb) => {
    // take `mains` matching numbers, fill the rest with non-matching
    const nums = [...result.numbers.slice(0, mains)];
    for (let n = 30; nums.length < 7; n++) nums.push(n);
    return { numbers: nums, powerball: pb ? 10 : 20 };
  };
  const cases = [
    [7, true, 1], [7, false, 2], [6, true, 3], [6, false, 4], [5, true, 5],
    [4, true, 6], [5, false, 7], [3, true, 8], [2, true, 9],
    [4, false, null], [3, false, null], [2, false, null],
    [1, true, null], [0, true, null], [1, false, null], [0, false, null],
  ];
  for (const [mains, pb, expected] of cases) {
    const m = matchGame(game(mains, pb), result);
    assert.equal(m.division, expected, `${mains} mains, pb=${pb}`);
    assert.equal(m.isWinner, expected !== null);
  }
});

test('matchTicket flags winner and sets draw status', () => {
  const result = { numbers: [1, 2, 3, 4, 5, 6, 7], powerball: 10 };
  const losing = { id: 'a', game_index: 1, numbers: [8, 9, 11, 12, 13, 14, 15], powerball: 3 };
  const div9 = { id: 'b', game_index: 2, numbers: [1, 2, 11, 12, 13, 14, 15], powerball: 10 };

  const noWin = matchTicket([losing], result);
  assert.equal(noWin.hasWinner, false);
  assert.equal(noWin.drawStatus, 'results_available');

  const win = matchTicket([losing, div9], result);
  assert.equal(win.hasWinner, true);
  assert.equal(win.drawStatus, 'winner');
  assert.equal(win.winners.length, 1);
  assert.equal(win.winners[0].gameIndex, 2);
  assert.equal(win.winners[0].division, 9);
});

test('System 8 entry: intersection highlighting and best-line division', () => {
  
  // official 7 mains all inside the system 8 picks + PB matched -> best line Div 1
  const result = { numbers: [1, 2, 3, 4, 5, 6, 7], powerball: 10 };
  const sys8 = { numbers: [1, 2, 3, 4, 5, 6, 7, 20], powerball: 10 };
  const m = matchGame(sys8, result);
  assert.equal(m.matchCount, 7);
  assert.equal(m.powerballMatched, true);
  assert.equal(m.division, 1);
  assert.equal(m.isWinner, true);
  // partial: 4 of the 8 mains match, no PB -> not a winning line
  const m2 = matchGame({ numbers: [1, 2, 3, 4, 21, 22, 23, 24], powerball: 3 }, result);
  assert.deepEqual(m2.matchedNumbers, [1, 2, 3, 4]);
  assert.equal(m2.division, null);
});

test('PowerHit: powerball always counts as matched, division reflects it', () => {
  const result = { numbers: [1, 2, 3, 4, 5, 6, 7], powerball: 10 };
  // PowerHit with all 7 mains matched -> Division 1 regardless of the drawn PB
  const ph = matchGame({ numbers: [1, 2, 3, 4, 5, 6, 7], powerball: null, powerhit: true }, result);
  assert.equal(ph.powerballMatched, true);
  assert.equal(ph.division, 1);
  // PowerHit with 2 mains matched -> Division 9 (2 + PB)
  const ph2 = matchGame({ numbers: [1, 2, 11, 12, 13, 14, 15], powerball: null, powerhit: true }, result);
  assert.equal(ph2.division, 9);
  assert.equal(ph2.isWinner, true);
});

test('winnings estimate from official dividends: 2 x Div 9', async () => {
  const { estimateWinnings } = await import('../lib/winnings-estimate.mjs');
  const divisions = [
    { division: 1, blocDividend: 0, blocNumberOfWinners: 0 },
    { division: 9, blocDividend: 10.6, blocNumberOfWinners: 250000 },
  ];
  const est = estimateWinnings(
    [{ gameIndex: 2, division: 9 }, { gameIndex: 7, division: 9 }],
    divisions
  );
  assert.equal(est.totalCents, 2120); // 2 x $10.60
  assert.equal(est.allKnown, true);
  // unknown division (jackpot not declared / missing) -> partial estimate
  const est2 = estimateWinnings(
    [{ gameIndex: 1, division: 1 }, { gameIndex: 2, division: 9 }],
    divisions
  );
  assert.equal(est2.totalCents, 1060);
  assert.equal(est2.allKnown, false);
  // no dividends at all -> zero known
  const est3 = estimateWinnings([{ gameIndex: 1, division: 9 }], null);
  assert.equal(est3.totalCents, 0);
  assert.equal(est3.allKnown, false);
  // no winners -> null
  assert.equal(estimateWinnings([], divisions), null);
});

test('matchTicket keeps the PowerHit flag: 2 mains on a PowerHit line is a Div 9 win', () => {
  // Draw 2026-11-05: 9 17 22 24 30 33 35 PB 13. Game 36 was a PowerHit
  // line with two matching mains — a real Div 9 that the ticket-level
  // matcher used to drop because it rebuilt each game without powerhit.
  const result = { numbers: [9, 17, 22, 24, 30, 33, 35], powerball: 13 };
  const games = [
    { id: 'a', game_index: 34, numbers: [1, 9, 17, 23, 24, 33, 35], powerball: 15, powerhit: false },
    { id: 'b', game_index: 36, numbers: [1, 10, 22, 27, 29, 31, 35], powerball: null, powerhit: true },
    { id: 'c', game_index: 40, numbers: [10, 14, 16, 21, 29, 30, 34], powerball: null, powerhit: true },
  ];
  const t = matchTicket(games, result);
  assert.deepEqual(t.winners.map((w) => [w.gameIndex, w.division]), [[34, 7], [36, 9]]);
  assert.equal(t.matches[2].powerballMatched, true); // PowerHit always hits the PB
  assert.equal(t.matches[2].isWinner, false); // but 1 main + PB is nothing
});

test('syndicate share scales winnings: 1/15 of a $14.10 Div 9 is $0.94 a line', async () => {
  const { estimateWinnings } = await import('../lib/winnings-estimate.mjs');
  const { validateShare, applyShareCents, shareLabel } = await import('../lib/shares.mjs');
  const divisions = [{ division: 9, blocDividend: 14.1 }, { division: 7, blocDividend: 54.95 }];
  const winners = [{ gameIndex: 1, division: 9 }, { gameIndex: 2, division: 9 }, { gameIndex: 3, division: 7 }];
  // whole ticket: full dividends
  assert.equal(estimateWinnings(winners, divisions).totalCents, 1410 + 1410 + 5495);
  assert.equal(estimateWinnings(winners, divisions, { held: 1, total: 1 }).totalCents, 8315);
  // 1 of 15 shares: each line is a fifteenth, rounded to the cent
  // exact: 0.94 + 0.94 + 3.6633 = 5.5433 -> $5.54 for the ticket, rounded once
  const est = estimateWinnings(winners, divisions, { held: 1, total: 15 });
  assert.deepEqual(est.lines.map((l) => l.amountCents), [94, 94, 366]);
  assert.equal(est.totalCents, 554);
  // 3 of 15 shares
  assert.equal(applyShareCents(1410, 3, 15), 282);
  // labels
  assert.equal(shareLabel(1, 1), 'Full ticket (1/1)');
  assert.equal(shareLabel(15, 15), 'Full ticket (1/1)');
  assert.equal(shareLabel(1, 15), '1/15 share (6.7%)');
  assert.equal(shareLabel(1, 4), '1/4 share (25%)');
  // validation: blank = whole ticket; held can't exceed total; whole numbers only
  assert.deepEqual(validateShare(undefined, undefined), { ok: true, held: 1, total: 1 });
  assert.deepEqual(validateShare(1, 15), { ok: true, held: 1, total: 15 });
  assert.equal(validateShare(16, 15).ok, false);
  assert.equal(validateShare(1.5, 15).ok, false);
  assert.equal(validateShare(0, 15).ok, false);
});

test('mixed ticket: each line banked at its own share', async () => {
  const { estimateWinnings } = await import('../lib/winnings-estimate.mjs');
  const divisions = [{ division: 9, blocDividend: 14.1 }];
  // games 1-2 on a 1/15 syndicate share, game 3 a full-price PowerPick line
  const shareByGame = new Map([[1, { held: 1, total: 15 }], [2, { held: 1, total: 15 }], [3, { held: 1, total: 1 }]]);
  const winners = [{ gameIndex: 1, division: 9 }, { gameIndex: 2, division: 9 }, { gameIndex: 3, division: 9 }];
  // the 1/15 ticket pays 2 x 14.10 / 15 = 1.88 as one amount, split 94 + 94;
  // the full line is exact
  const est = estimateWinnings(winners, divisions, (w) => shareByGame.get(w.gameIndex));
  assert.deepEqual(est.lines.map((l) => l.amountCents), [94, 94, 1410]);
  assert.equal(est.totalCents, 1598);
  // 22 winning lines on a 1/15 share (8 x Div 8 at 24.10, 14 x Div 9 at 14.45):
  // the Lott pays 395.10 / 15 = $26.34, not 22 separately rounded lines ($25.67)
  const big = estimateWinnings(
    [...Array(8)].map((_, i) => ({ gameIndex: i + 1, division: 8 })).concat([...Array(14)].map((_, i) => ({ gameIndex: 9 + i, division: 9 }))),
    [{ division: 8, blocDividend: 24.1 }, { division: 9, blocDividend: 14.45 }],
    { held: 1, total: 15 }
  );
  assert.equal(big.totalCents, 2634);
  assert.equal(big.lines.filter((l) => l.amountCents === 161).length, 8);
  assert.equal(big.lines.filter((l) => l.amountCents === 97).length, 2);
  assert.equal(big.lines.filter((l) => l.amountCents === 96).length, 12);
});
