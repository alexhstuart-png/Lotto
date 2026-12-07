// "Pick 6 from 45" lotto games: Saturday Lotto and, in WA, Lotterywest's
// Millionaire Medley (Mon/Wed/Fri). Both draw 6 winning numbers + 2
// supplementary numbers; system entries pick 7-20; a Slikpik ticket is up to
// 50 standard games. They differ only in Division 6.
//
// Divisions (best line), per the Lotterywest prize tables:
//   Div 1: 6 winning                     Div 4: 4 winning
//   Div 2: 5 winning + 1 supplementary   Div 5: 3 winning + 1 supplementary
//   Div 3: 5 winning                     Div 6: Saturday Lotto: 3 winning
//                                               Millionaire Medley: 1 or 2 winning + 2 supplementary

export const SAT_RULES = { mainCount: 6, systemMaxMains: 20, min: 1, max: 45, suppCount: 2 };

const isInt = (n) => typeof n === 'number' && Number.isInteger(n);

function checkNumbers(numbers, minLen, maxLen) {
  if (!Array.isArray(numbers) || numbers.length < minLen || numbers.length > maxLen) {
    return `Needs ${minLen === maxLen ? `exactly ${minLen}` : `${minLen}-${maxLen}`} numbers`;
  }
  for (const n of numbers) {
    if (!isInt(n) || n < SAT_RULES.min || n > SAT_RULES.max) {
      return `Numbers must be whole numbers between ${SAT_RULES.min} and ${SAT_RULES.max}`;
    }
  }
  if (new Set(numbers).size !== numbers.length) return 'Numbers must not repeat';
  return null;
}

/** A Saturday Lotto game: 6 numbers (or 7-20 for a system entry), 1-45. */
export function validateSatGame(input) {
  if (!input || typeof input !== 'object') return { ok: false, error: 'Invalid game' };
  const err = checkNumbers(input.numbers, SAT_RULES.mainCount, SAT_RULES.systemMaxMains);
  if (err) return { ok: false, error: err };
  return { ok: true, numbers: [...input.numbers].sort((a, b) => a - b) };
}

/** An official Saturday Lotto result: 6 winning + 2 supplementary, all distinct 1-45. */
export function validateSatResult(input) {
  if (!input || typeof input !== 'object') return { ok: false, error: 'Invalid result' };
  const errW = checkNumbers(input.numbers, SAT_RULES.mainCount, SAT_RULES.mainCount);
  if (errW) return { ok: false, error: `Winning numbers: ${errW}` };
  const errS = checkNumbers(input.supps, SAT_RULES.suppCount, SAT_RULES.suppCount);
  if (errS) return { ok: false, error: `Supplementary numbers: ${errS}` };
  if (input.supps.some((s) => input.numbers.includes(s))) {
    return { ok: false, error: 'Supplementary numbers must differ from the winning numbers' };
  }
  return {
    ok: true,
    numbers: [...input.numbers].sort((a, b) => a - b),
    supps: [...input.supps].sort((a, b) => a - b),
  };
}

/** Saturday Lotto: division for the best 6-number line holding `wins` winning and `supps` supplementary numbers. */
function saturdayDivision(wins, supps) {
  if (wins >= 6) return 1;
  if (wins === 5) return supps >= 1 ? 2 : 3;
  if (wins === 4) return 4;
  if (wins === 3) return supps >= 1 ? 5 : 6;
  return null;
}

/** Millionaire Medley: as Saturday Lotto, but Div 6 is 1 or 2 winning + both supplementaries (3 winning alone pays nothing). */
function medleyDivision(wins, supps) {
  if (wins >= 6) return 1;
  if (wins === 5) return supps >= 1 ? 2 : 3;
  if (wins === 4) return 4;
  if (wins === 3) return supps >= 1 ? 5 : null;
  if (wins >= 1 && supps >= 2) return 6;
  return null;
}

/**
 * Match one game (standard or system) against a draw. For system entries the
 * best 6-number line takes every matched winning number and fills any spare
 * slots with matched supplementaries — so the division reported is the best
 * line the entry contains (a floor: systems also collect lower divisions).
 */
export function matchSatGame(game, result) {
  return matchLotto6(game, result, saturdayDivision);
}

/** Millionaire Medley matching: same draw shape as Saturday Lotto, Medley divisions. */
export function matchMedleyGame(game, result) {
  return matchLotto6(game, result, medleyDivision);
}

function matchLotto6(game, result, division) {
  const winning = new Set(result.numbers);
  const suppSet = new Set(result.supps);
  const matchedNumbers = game.numbers.filter((n) => winning.has(n));
  const matchedSupps = game.numbers.filter((n) => suppSet.has(n));
  const wins = Math.min(matchedNumbers.length, SAT_RULES.mainCount);
  const suppsUsable = Math.min(matchedSupps.length, SAT_RULES.mainCount - wins);
  const div = division(wins, suppsUsable);
  return {
    matchedNumbers,
    matchedSupps,
    matchCount: matchedNumbers.length,
    suppCount: matchedSupps.length,
    division: div,
    isWinner: div !== null,
  };
}
