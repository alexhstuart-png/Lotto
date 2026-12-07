// Oz Lotto (AU, Tuesday night): pick 7 numbers from 1-47; the draw pulls
// 7 winning numbers + 3 supplementary numbers. System entries pick 8-20.
//
// Divisions (best line):
//   Div 1: 7 winning                     Div 5: 5 winning
//   Div 2: 6 winning + 1 supplementary   Div 6: 4 winning
//   Div 3: 6 winning                     Div 7: 3 winning + 1 supplementary
//   Div 4: 5 winning + 1 supplementary

export const OZ_RULES = { mainCount: 7, systemMaxMains: 20, min: 1, max: 47, suppCount: 3 };

const isInt = (n) => typeof n === 'number' && Number.isInteger(n);

function checkNumbers(numbers, minLen, maxLen) {
  if (!Array.isArray(numbers) || numbers.length < minLen || numbers.length > maxLen) {
    return `Needs ${minLen === maxLen ? `exactly ${minLen}` : `${minLen}-${maxLen}`} numbers`;
  }
  for (const n of numbers) {
    if (!isInt(n) || n < OZ_RULES.min || n > OZ_RULES.max) {
      return `Numbers must be whole numbers between ${OZ_RULES.min} and ${OZ_RULES.max}`;
    }
  }
  if (new Set(numbers).size !== numbers.length) return 'Numbers must not repeat';
  return null;
}

/** An Oz Lotto game: 7 numbers (or 8-20 for a system entry), 1-47. */
export function validateOzGame(input) {
  if (!input || typeof input !== 'object') return { ok: false, error: 'Invalid game' };
  const err = checkNumbers(input.numbers, OZ_RULES.mainCount, OZ_RULES.systemMaxMains);
  if (err) return { ok: false, error: err };
  return { ok: true, numbers: [...input.numbers].sort((a, b) => a - b) };
}

/** An official Oz Lotto result: 7 winning + 3 supplementary, all distinct 1-47. */
export function validateOzResult(input) {
  if (!input || typeof input !== 'object') return { ok: false, error: 'Invalid result' };
  const errW = checkNumbers(input.numbers, OZ_RULES.mainCount, OZ_RULES.mainCount);
  if (errW) return { ok: false, error: `Winning numbers: ${errW}` };
  const errS = checkNumbers(input.supps, OZ_RULES.suppCount, OZ_RULES.suppCount);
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

/** Division for the best 7-number line holding `wins` winning and `supps` supplementary numbers. */
function division(wins, supps) {
  if (wins >= 7) return 1;
  if (wins === 6) return supps >= 1 ? 2 : 3;
  if (wins === 5) return supps >= 1 ? 4 : 5;
  if (wins === 4) return 6;
  if (wins === 3) return supps >= 1 ? 7 : null;
  return null;
}

/**
 * Match one game (standard or system) against a draw. For system entries the
 * best 7-number line takes every matched winning number and fills any spare
 * slots with matched supplementaries (a floor: systems also collect lower
 * divisions).
 */
export function matchOzGame(game, result) {
  const winning = new Set(result.numbers);
  const suppSet = new Set(result.supps);
  const matchedNumbers = game.numbers.filter((n) => winning.has(n));
  const matchedSupps = game.numbers.filter((n) => suppSet.has(n));
  const wins = Math.min(matchedNumbers.length, OZ_RULES.mainCount);
  const suppsUsable = Math.min(matchedSupps.length, OZ_RULES.mainCount - wins);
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
