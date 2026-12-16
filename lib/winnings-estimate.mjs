// Winnings estimates from OFFICIAL published dividends — never guesses.
// The Lott's results feed includes each division's declared dividend for the
// draw; an estimate is simply (winning lines × their division's dividend).
// Displayed clearly as an estimate; the admin-confirmed amount remains the
// only thing that ever touches the ledger. For System/PowerHit entries the
// best line understates the true payout (they also collect lower divisions),
// so estimates are a floor, not a ceiling. A syndicate share (1/15) scales
// every line to our part of the prize, rounded once per ticket the way the
// Lott pays it.

/** divisions rows ({division, blocDividend} — dollars) -> Map(division -> cents) */
export function dividendMapCents(divisions) {
  const map = new Map();
  if (!Array.isArray(divisions)) return map;
  for (const d of divisions) {
    const div = d?.division;
    const amt = d?.blocDividend;
    if (Number.isInteger(div) && typeof amt === 'number' && amt > 0) {
      map.set(div, Math.round(amt * 100));
    }
  }
  return map;
}

/**
 * @param {{gameIndex:number, division:number}[]} winners  winning lines
 * @param {Array|null} divisions  stored official dividend rows
 * @param {{held?:number, total?:number}|function} [share]  syndicate share
 *        of the ticket (1/15 = a fifteenth of every dividend), or a function
 *        (winner) => {held,total} when lines carry their own share; default
 *        whole ticket
 * @returns {{ totalCents:number, lines:{gameIndex:number, division:number, amountCents:number|null}[], allKnown:boolean }|null}
 *          null when there are no winners.
 */
export function estimateWinnings(winners, divisions, share = null) {
  if (!Array.isArray(winners) || winners.length === 0) return null;
  const map = dividendMapCents(divisions);
  const shareFor = typeof share === 'function' ? share : () => share;
  let allKnown = false;
  const lines = winners.map((w) => {
    const sh = shareFor(w) || {};
    const full = map.get(w.division) ?? null;
    return { gameIndex: w.gameIndex, division: w.division, amountCents: null, full, held: sh.held ?? 1, total: sh.total ?? 1 };
  });
  // The Lott pays a syndicate ticket's prizes as ONE total divided by the
  // shares, so round per share group, not per line: exact cents for every
  // line, the group's total rounded once, and the leftover cents handed to
  // the lines with the largest fractions. Full-price lines are exact anyway.
  const groups = new Map();
  for (const l of lines) {
    if (l.full === null) continue;
    const key = `${l.held}/${l.total}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(l);
  }
  for (const group of groups.values()) {
    const exact = group.map((l) => (l.full * l.held) / l.total);
    const floors = exact.map(Math.floor);
    const target = Math.round(exact.reduce((s, x) => s + x, 0));
    let remainder = target - floors.reduce((s, x) => s + x, 0);
    const byFraction = exact.map((x, i) => [x - floors[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    for (const [, i] of byFraction) { if (remainder <= 0) break; floors[i]++; remainder--; }
    group.forEach((l, i) => { l.amountCents = floors[i]; });
  }
  allKnown = lines.every((l) => l.amountCents !== null);
  const totalCents = lines.reduce((s, l) => s + (l.amountCents ?? 0), 0);
  return { totalCents, lines: lines.map(({ gameIndex, division, amountCents }) => ({ gameIndex, division, amountCents })), allKnown };
}
