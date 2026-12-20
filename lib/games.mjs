// The games the syndicate can play. One registry so the API, the results
// pipeline and the emails agree on each game's shape: how many numbers a
// line has, what the draw adds (a Powerball, bonus or supplementary
// numbers), which nights it is drawn, and what each division needs.
// The per-game rules themselves live in validate/matching (Powerball),
// setforlife, saturday (also Millionaire Medley) and ozlotto.

import { validateGame, validateResult } from './validate.mjs';
import { matchGame } from './matching.mjs';
import { validateSflGame, validateSflResult, matchSflGame } from './setforlife.mjs';
import { validateSatGame, validateSatResult, matchSatGame, matchMedleyGame } from './saturday.mjs';
import { validateOzGame, validateOzResult, matchOzGame } from './ozlotto.mjs';

export const GAMES = {
  powerball: {
    type: 'powerball', label: 'Powerball', mains: 7, systemMax: 20, max: 35,
    extra: { key: 'powerball', label: 'Powerball', short: 'PB', count: 1, max: 20 },
    days: [4], dayText: 'Thursday',
    divisions: {
      1: '7 winning numbers + Powerball', 2: '7 winning numbers', 3: '6 winning numbers + Powerball',
      4: '6 winning numbers', 5: '5 winning numbers + Powerball', 6: '4 winning numbers + Powerball',
      7: '5 winning numbers', 8: '3 winning numbers + Powerball', 9: '2 winning numbers + Powerball',
    },
  },
  setforlife: {
    type: 'setforlife', label: 'Set for Life', mains: 7, systemMax: 15, max: 44,
    extra: { key: 'bonus', label: 'bonus', short: 'B', count: 2, max: 44 },
    days: [0, 1, 2, 3, 4, 5, 6], dayText: 'any night',
    divisions: {
      1: '7 winning numbers', 2: '6 winning numbers + 1 bonus', 3: '6 winning numbers',
      4: '5 winning numbers + 1 bonus', 5: '5 winning numbers', 6: '4 winning numbers + 1 bonus',
      7: '4 winning numbers', 8: '3 winning numbers + 1 bonus',
    },
  },
  saturday: {
    type: 'saturday', label: 'Saturday Lotto', mains: 6, systemMax: 20, max: 45,
    extra: { key: 'supps', label: 'supplementary', short: 'S', count: 2, max: 45 },
    days: [6], dayText: 'Saturday',
    divisions: {
      1: '6 winning numbers', 2: '5 winning numbers + 1 supplementary', 3: '5 winning numbers',
      4: '4 winning numbers', 5: '3 winning numbers + 1 supplementary', 6: '3 winning numbers',
    },
  },
  medley: {
    type: 'medley', label: 'Millionaire Medley', mains: 6, systemMax: 20, max: 45,
    extra: { key: 'supps', label: 'supplementary', short: 'S', count: 2, max: 45 },
    days: [1, 3, 5], dayText: 'Monday, Wednesday or Friday',
    divisions: {
      1: '6 winning numbers', 2: '5 winning numbers + 1 supplementary', 3: '5 winning numbers',
      4: '4 winning numbers', 5: '3 winning numbers + 1 supplementary', 6: '1 or 2 winning numbers + 2 supplementary',
    },
  },
  ozlotto: {
    type: 'ozlotto', label: 'Oz Lotto', mains: 7, systemMax: 20, max: 47,
    extra: { key: 'supps', label: 'supplementary', short: 'S', count: 3, max: 47 },
    days: [2], dayText: 'Tuesday',
    divisions: {
      1: '7 winning numbers', 2: '6 winning numbers + 1 supplementary', 3: '6 winning numbers',
      4: '5 winning numbers + 1 supplementary', 5: '5 winning numbers', 6: '4 winning numbers',
      7: '3 winning numbers + 1 supplementary',
    },
  },
};

export const GAME_TYPES = Object.keys(GAMES);
export const normalizeGameType = (t) => (GAMES[t] ? t : 'powerball');
export const gameFor = (t) => GAMES[t] || GAMES.powerball;
export const divisionText = (type, division) => gameFor(type).divisions[division] || '';

/** Is this calendar date a night the game is drawn? */
export function drawDayOk(type, isoDate) {
  const dow = new Date(isoDate + 'T00:00:00Z').getUTCDay();
  return gameFor(type).days.includes(dow);
}

/**
 * Validate one line for a game. Always returns the Powerball-era row shape so
 * the games table and the receipt need no special cases: non-Powerball games
 * carry powerball null and powerhit false.
 */
export function validateGameFor(type, input) {
  const t = normalizeGameType(type);
  if (t === 'powerball') return validateGame(input);
  const v = t === 'setforlife' ? validateSflGame(input)
    : t === 'ozlotto' ? validateOzGame(input)
    : validateSatGame(input);
  if (!v.ok) return v;
  return { ok: true, numbers: v.numbers, powerball: null, powerhit: false };
}

/**
 * Validate an official result: { numbers, powerball } for Powerball, or
 * { numbers, extras } (bonus / supplementary numbers) for the others.
 * Returns the stored shape { numbers, powerball|null, extras|null }.
 */
export function validateResultFor(type, input) {
  const t = normalizeGameType(type);
  if (t === 'powerball') {
    const v = validateResult({ numbers: input.numbers, powerball: input.powerball });
    return v.ok ? { ok: true, numbers: v.numbers, powerball: v.powerball, extras: null } : v;
  }
  if (t === 'setforlife') {
    const v = validateSflResult({ numbers: input.numbers, bonus: input.extras });
    return v.ok ? { ok: true, numbers: v.numbers, powerball: null, extras: v.bonus } : v;
  }
  const v = t === 'ozlotto'
    ? validateOzResult({ numbers: input.numbers, supps: input.extras })
    : validateSatResult({ numbers: input.numbers, supps: input.extras });
  return v.ok ? { ok: true, numbers: v.numbers, powerball: null, extras: v.supps } : v;
}

/** A stored result row -> the shape the game's own matcher expects. */
function resultShape(type, r) {
  const t = normalizeGameType(type);
  if (t === 'setforlife') return { numbers: r.numbers, bonus: r.extras || r.bonus || [] };
  if (t === 'powerball') return { numbers: r.numbers, powerball: r.powerball };
  return { numbers: r.numbers, supps: r.extras || r.supps || [] };
}

/**
 * Match one line against a stored result row. Unified output on top of each
 * game's own fields: matchedNumbers, matchCount, powerballMatched (Powerball
 * only), matchedExtras / extraCount (bonus or supplementary numbers hit),
 * division, isWinner.
 */
export function matchGameFor(type, game, result) {
  const t = normalizeGameType(type);
  const r = resultShape(t, result);
  if (t === 'setforlife') {
    const m = matchSflGame(game, r);
    return { ...m, powerballMatched: false, matchedExtras: m.matchedBonus, extraCount: m.bonusCount };
  }
  if (t === 'saturday' || t === 'medley' || t === 'ozlotto') {
    const m = t === 'saturday' ? matchSatGame(game, r) : t === 'medley' ? matchMedleyGame(game, r) : matchOzGame(game, r);
    return { ...m, powerballMatched: false, matchedExtras: m.matchedSupps, extraCount: m.suppCount };
  }
  const m = matchGame({ numbers: game.numbers, powerball: game.powerball, powerhit: game.powerhit === true }, r);
  return { ...m, matchedExtras: [], extraCount: 0 };
}

/** Match every line on a ticket; same summary shape as matching.matchTicket. */
export function matchTicketFor(type, games, result) {
  const matches = games.map((g) => ({
    gameId: g.id ?? null,
    gameIndex: g.game_index ?? g.gameIndex ?? null,
    ...matchGameFor(type, g, result),
  }));
  const winners = matches.filter((m) => m.isWinner);
  return { matches, hasWinner: winners.length > 0, winners, drawStatus: winners.length > 0 ? 'winner' : 'results_available' };
}
