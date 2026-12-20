/* The receipt: shared rendering of games, official numbers, wins and the
   ticket itself, plus the text parsers the editors use. */
import { esc, money, fmtDate, pad2, icon } from './ui.js';

export const STATUS_LABELS = {
  upcoming: ['Upcoming', 'wait'],
  waiting_results: ['Not yet drawn', 'wait'],
  results_pending_failed: ['Results pending', 'wait'],
  results_available: ['Checked', 'ok'],
  checked: ['Checked', 'ok'],
  winner: ['Winner', ''],
};
export const statusText = (status) => (STATUS_LABELS[status] || [status])[0];
export const stamp = (status) => {
  const [label, cls] = STATUS_LABELS[status] || [status, 'wait'];
  return `<span class="stamp ${cls}">${esc(label)}</span>`;
};

// The games the syndicate can play (mirror of lib/games.mjs): line shape,
// what the draw adds, draw nights and what each division needs.
export const GAMES = {
  powerball: { label: 'Powerball', mains: 7, systemMax: 20, max: 35, extra: { label: 'Powerball', short: 'PB', count: 1 }, days: [4], dayText: 'Thursday',
    divisions: { 1: '7 winning numbers + Powerball', 2: '7 winning numbers', 3: '6 winning numbers + Powerball', 4: '6 winning numbers', 5: '5 winning numbers + Powerball', 6: '4 winning numbers + Powerball', 7: '5 winning numbers', 8: '3 winning numbers + Powerball', 9: '2 winning numbers + Powerball' } },
  setforlife: { label: 'Set for Life', mains: 7, systemMax: 15, max: 44, extra: { label: 'bonus', short: 'B', count: 2 }, days: [0, 1, 2, 3, 4, 5, 6], dayText: 'any night',
    divisions: { 1: '7 winning numbers', 2: '6 winning numbers + 1 bonus', 3: '6 winning numbers', 4: '5 winning numbers + 1 bonus', 5: '5 winning numbers', 6: '4 winning numbers + 1 bonus', 7: '4 winning numbers', 8: '3 winning numbers + 1 bonus' } },
  saturday: { label: 'Saturday Lotto', mains: 6, systemMax: 20, max: 45, extra: { label: 'supplementary', short: 'S', count: 2 }, days: [6], dayText: 'Saturday',
    divisions: { 1: '6 winning numbers', 2: '5 winning numbers + 1 supplementary', 3: '5 winning numbers', 4: '4 winning numbers', 5: '3 winning numbers + 1 supplementary', 6: '3 winning numbers' } },
  medley: { label: 'Millionaire Medley', mains: 6, systemMax: 20, max: 45, extra: { label: 'supplementary', short: 'S', count: 2 }, days: [1, 3, 5], dayText: 'Monday, Wednesday or Friday',
    divisions: { 1: '6 winning numbers', 2: '5 winning numbers + 1 supplementary', 3: '5 winning numbers', 4: '4 winning numbers', 5: '3 winning numbers + 1 supplementary', 6: '1 or 2 winning numbers + 2 supplementary' } },
  ozlotto: { label: 'Oz Lotto', mains: 7, systemMax: 20, max: 47, extra: { label: 'supplementary', short: 'S', count: 3 }, days: [2], dayText: 'Tuesday',
    divisions: { 1: '7 winning numbers', 2: '6 winning numbers + 1 supplementary', 3: '6 winning numbers', 4: '5 winning numbers + 1 supplementary', 5: '5 winning numbers', 6: '4 winning numbers', 7: '3 winning numbers + 1 supplementary' } },
};
export const gameFor = (t) => GAMES[t] || GAMES.powerball;
export const hasPowerball = (t) => gameFor(t) === GAMES.powerball;
export const DIVISION_RULES = GAMES.powerball.divisions; // kept for older callers
export const divisionText = (type, division) => gameFor(type).divisions[division] || '';
/** ISO date of the next night this game is drawn, on or after `from`. */
export const nextDrawDateIso = (type, from = new Date()) => {
  const days = gameFor(type).days;
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  for (let i = 0; i < 8 && !days.includes(d.getDay()); i++) d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};
/** "7 numbers 1-35 then the Powerball" style hint for an editor. */
export const lineHint = (type) => {
  const g = gameFor(type);
  if (hasPowerball(type)) return 'Mains then the Powerball last. 7 mains standard, 8 to 20 for a System entry. PowerHit: mains then <code>PH</code>.';
  return `${g.mains} numbers from 1 to ${g.max}, space separated. ${g.mains + 1} to ${g.systemMax} numbers for a System entry.`;
};
export const linePlaceholder = (type) => (hasPowerball(type) ? '4 11 17 22 31 40 2 7' : gameFor(type).mains === 6 ? '3 9 18 24 31 45' : '2 7 14 23 30 38 44');
/** What the results box wants for this game. */
export const resultHint = (type) => {
  const g = gameFor(type);
  if (hasPowerball(type)) return { label: '7 winning numbers + Powerball', hint: 'Space separated, Powerball last', placeholder: '4 8 17 22 31 33 34 7' };
  return { label: `${g.mains} winning numbers + ${g.extra.count} ${g.extra.label}`, hint: `Space separated, the ${g.extra.count} ${g.extra.label} numbers last`, placeholder: g.mains === 6 ? '3 9 18 24 31 45 7 12' : '2 7 14 23 30 38 44 9 21' };
};

// ---------- shares ----------

export const shareLabel = (held, total) => {
  if (!total || total <= 1 || held === total) return 'Full ticket (1/1)';
  const pct = (held / total) * 100;
  return `${held}/${total} share (${Number.isInteger(pct) ? pct : pct.toFixed(1)}%)`;
};
export const isShared = (held, total) => !!total && total > 1 && held !== total;
export const shareShort = (held, total) => (isShared(held, total) ? `${held}/${total} share` : 'Full');
export const gameShare = (g, ticket) => ({
  held: g.shares_held ?? ticket?.shares_held ?? 1, total: g.shares_total ?? ticket?.shares_total ?? 1,
});
export const shareGroups = (games, ticket) => {
  const out = [];
  for (const g of games || []) {
    const sh = gameShare(g, ticket);
    const last = out[out.length - 1];
    if (last && last.held === sh.held && last.total === sh.total) last.count++;
    else out.push({ ...sh, count: 1 });
  }
  return out;
};
export const sharesVary = (games, ticket) => {
  const gs = shareGroups(games, ticket);
  return gs.length > 1 && new Set(gs.map((g) => `${g.held}/${g.total}`)).size > 1;
};
/** Our part of an amount under a share, rounded to the cent. */
export const applyShare = (cents, held, total) => (!total || total <= 1 ? cents : Math.round((cents * held) / total));

// ---------- lines ----------

const ball = (n, cls = '') => `<span class="n${cls ? ' ' + cls : ''}">${pad2(n)}</span>`;

/** One game line on the receipt. Hits fill with ink; a hit Powerball fills red. */
export function gameLine(game, match, { index = null, type = 'powerball' } = {}) {
  const matched = new Set(match ? match.matchedNumbers : []);
  const extras = new Set(match ? (match.matchedExtras || []) : []);
  const balls = game.numbers.map((n) => ball(n, matched.has(n) ? 'hit' : extras.has(n) ? 'pb hit' : '')).join('');
  const pbHit = match && match.powerballMatched;
  const pbGame = game.powerhit || (game.powerball !== null && game.powerball !== undefined);
  const pb = !pbGame ? ''
    : game.powerhit
      ? `<span class="n pb ph${pbHit ? ' hit' : ''}">PH</span>`
      : ball(game.powerball, `pb${pbHit ? ' hit' : ''}`);
  let count = '';
  if (match) {
    const hot = match.isWinner || match.matchCount >= 3;
    const extraTag = match.powerballMatched ? '+PB' : match.extraCount ? `+${match.extraCount}${gameFor(type).extra.short}` : '';
    const txt = match.isWinner && match.division ? `DIV ${match.division}` : `${match.matchCount}${extraTag}`;
    count = `<span class="cnt${hot ? ' hot' : ''}">${txt}</span>`;
  }
  const sys = game.numbers.length > gameFor(type).mains;
  const idx = index ?? game.game_index;
  return `<div class="rl${match ? ' res' : ''}${sys ? ' sys' : ''}">
    <span class="g">${sys ? 'S' + game.numbers.length : pad2(idx)}</span>${balls}${pb}${count}
  </div>`;
}

export function officialStrip(result, { label = 'Official numbers', type = 'powerball' } = {}) {
  if (!result) return '';
  const balls = result.numbers.map((n) => ball(n, 'hit')).join('');
  const extras = result.powerball !== null && result.powerball !== undefined
    ? ball(result.powerball, 'pb hit')
    : (result.extras || []).map((n) => ball(n, 'pb hit')).join('');
  const extraLab = result.powerball !== null && result.powerball !== undefined ? '' : (result.extras || []).length ? `<span class="lab">${esc(gameFor(type).extra.label)}</span>` : '';
  return `<div class="off">
    <span class="lab">${esc(label)}</span>
    ${balls}${extraLab}${extras}
    ${result.source === 'manual' ? '<span class="note">Entered by the admin from the Lott.</span>' : ''}
  </div>`;
}

export const miniBalls = (numbers, extras = []) =>
  `<div class="mini">${numbers.map((n) => ball(n)).join('')}${extras.map((n) => ball(n, 'pb')).join('')}</div>`;

/** The black "we won" banner plus one line per winning game. */
export function winnerCallouts(detail) {
  if (!detail || !detail.matching || !detail.matching.hasWinner) return '';
  const estByGame = new Map();
  if (detail.estimate) for (const l of detail.estimate.lines) estByGame.set(l.gameIndex, l.amountCents);
  const winnings = detail.winnings || [];
  const lines = detail.matching.winners.map((w) => {
    const confirmed = winnings.find((x) => x.game_index === w.gameIndex);
    const est = estByGame.get(w.gameIndex);
    const detailTxt = confirmed
      ? `${money(confirmed.amount_cents)}${confirmed.added_to_kitty ? ', banked to the kitty' : ''}`
      : est != null
        ? `Est. ${money(est)} from the official Div ${w.division} dividend`
        : 'Prize to be confirmed once the dividend is published';
    return `<div class="win-line">${icon('trophy')}
      <div><b>Game ${pad2(w.gameIndex)}${w.division ? ` · Division ${w.division}` : ''}</b>
      <span class="s">${w.matchCount} numbers${w.powerballMatched ? ' + Powerball' : w.extraCount ? ` + ${w.extraCount} ${gameFor(detail.draw.game_type).extra.label}` : ''} · ${esc(detailTxt)}</span></div>
    </div>`;
  }).join('');

  const confirmedIdx = new Set(winnings.map((w) => w.game_index));
  const confirmedCents = winnings.reduce((s, w) => s + w.amount_cents, 0);
  let pendingEstCents = 0;
  let pendingUnknown = false;
  for (const w of detail.matching.winners) {
    if (confirmedIdx.has(w.gameIndex)) continue;
    const est = estByGame.get(w.gameIndex);
    if (est != null) pendingEstCents += est;
    else pendingUnknown = true;
  }
  const totalCents = confirmedCents + pendingEstCents;
  const n = detail.matching.winners.length;
  const lineWord = `${n} winning line${n > 1 ? 's' : ''}`;
  const isEstimate = confirmedCents === 0;
  const sub = confirmedCents > 0
    ? `${lineWord} · ${money(confirmedCents)} banked to the kitty` +
      (pendingEstCents > 0 ? ` · ${money(pendingEstCents)} est. pending` : '') + (pendingUnknown ? ' · more to confirm' : '')
    : totalCents > 0
      ? `${lineWord} · from the draw's official dividends${pendingUnknown ? ' · more to confirm' : ''}`
      : `${lineWord} · dividends not published yet`;
  return `<div class="win">${icon('trophy')}
    <div><div class="lab">${isEstimate ? 'Estimated win' : 'We won'}</div>
    <div class="amt">${totalCents > 0 ? money(totalCents) + (pendingUnknown ? '+' : '') : 'TBC'}</div>
    <div class="sub">${esc(sub)}</div></div>
  </div>
  <div class="card">${lines}</div>`;
}

/** The receipt with every game on this week's ticket. */
export function receipt(detail, { print = false } = {}) {
  if (!detail || !detail.ticket) return '';
  const matchById = new Map();
  if (detail.matching) for (const m of detail.matching.matches) matchById.set(m.gameIndex, m);
  const mixed = sharesVary(detail.games, detail.ticket);
  let lastShare = null;
  let blockNo = 0;
  const lines = detail.games.map((g) => {
    const sh = gameShare(g, detail.ticket);
    const key = `${sh.held}/${sh.total}`;
    const divider = mixed && key !== lastShare
      ? `<div class="divider">Ticket ${++blockNo} · ${isShared(sh.held, sh.total) ? `${sh.held}/${sh.total} syndicate share` : 'Full ticket'}</div>` : '';
    lastShare = key;
    return divider + gameLine(g, matchById.get(g.game_index) || null, { type: detail.draw.game_type });
  }).join('');
  const groups = shareGroups(detail.games, detail.ticket);
  const headShare = mixed ? 'Mixed shares' : shareLabel(groups[0]?.held ?? detail.ticket.shares_held, groups[0]?.total ?? detail.ticket.shares_total);
  const checked = !!detail.result;
  const wins = detail.matching ? detail.matching.winners.length : 0;
  const foot = checked
    ? [`Checked against the official result`, wins ? `${wins} win${wins > 1 ? 's' : ''}` : 'No win']
    : ['Not yet drawn', 'Good luck'];
  const game = gameFor(detail.draw.game_type);
  const sys = detail.games.some((g) => g.numbers.length > game.mains);
  return `<section class="receipt${print ? ' print' : ''}" aria-label="This week's ticket">
    <div class="rh"><div class="big">${esc(game.label)}</div>
      <div class="sm">${esc(fmtDate(detail.draw.draw_date))}${detail.draw.draw_number ? ` · Draw ${detail.draw.draw_number}` : ''}</div></div>
    <div class="meta"><span>${detail.games.length} game${detail.games.length === 1 ? '' : 's'}${sys ? ' · Sys' : ''}</span><span>${esc(headShare)}</span><span>${money(detail.ticket.cost_cents)}</span></div>
    ${lines}
    <div class="rf"><span>${foot[0]}</span><span>${foot[1]}</span></div>
    <div class="barcode" aria-hidden="true"></div>
  </section>`;
}

// ---------- parsers ----------

// A line is the mains then the Powerball last: 8 numbers for a standard
// game (7+PB), 9-21 for a System 8-20 entry. A trailing "PH" instead of a
// Powerball marks a PowerHit (plays all 20 Powerballs).
export function parseGameLine(line, { exactMains = null, type = 'powerball' } = {}) {
  const tokens = line.trim().split(/[\s,:+]+/).filter(Boolean);
  if (!hasPowerball(type)) {
    // Saturday Lotto, Oz Lotto, Set for Life, Medley: just the numbers.
    const g = gameFor(type);
    const nums = tokens.map(Number);
    if (nums.length < g.mains || nums.length > g.systemMax || nums.some((n) => !Number.isInteger(n))) return null;
    return { numbers: nums, powerball: null, powerhit: false };
  }
  if (tokens.length < 2) return null;
  const last = tokens[tokens.length - 1];
  const powerhit = /^ph$/i.test(last) || /^powerhit$/i.test(last);
  if (powerhit && exactMains !== null) return null;
  const mains = tokens.slice(0, -1).map(Number);
  if (mains.some((n) => !Number.isInteger(n))) return null;
  if (exactMains !== null && mains.length !== exactMains) return null;
  if (mains.length < 7 || mains.length > 20) return null;
  if (powerhit) return { numbers: mains, powerball: null, powerhit: true };
  const pb = Number(last);
  if (!Number.isInteger(pb)) return null;
  return { numbers: mains, powerball: pb, powerhit: false };
}

export const gameToLine = (g) => (g.powerhit ? g.numbers.join(' ') + ' PH'
  : g.powerball === null || g.powerball === undefined ? g.numbers.join(' ')
    : g.numbers.join(' ') + ' ' + g.powerball);

/**
 * The official result typed as one line: Powerball = 7 winning + PB last;
 * other games = winning numbers then their bonus/supplementary numbers.
 * @returns {{numbers:number[], powerball:number|null, extras:number[]|null}|null}
 */
export function parseResultLine(type, text) {
  const nums = String(text || '').trim().split(/[\s,:+]+/).filter(Boolean).map(Number);
  if (nums.some((n) => !Number.isInteger(n))) return null;
  const g = gameFor(type);
  if (hasPowerball(type)) {
    if (nums.length !== 8) return null;
    return { numbers: nums.slice(0, 7), powerball: nums[7], extras: null };
  }
  if (nums.length !== g.mains + g.extra.count) return null;
  return { numbers: nums.slice(0, g.mains), powerball: null, extras: nums.slice(g.mains) };
}

/** "share 1 of 15", "1/15" or "full" header lines in the games editor. */
export const parseShareHeader = (line) => {
  const t = line.trim();
  if (/^full(\s*ticket)?$/i.test(t)) return { held: 1, total: 1 };
  const m = t.match(/^(?:share\s*)?(\d+)\s*(?:of|\/)\s*(\d+)(?:\s*shares?)?$/i);
  if (!m) return null;
  return { held: parseInt(m[1], 10), total: parseInt(m[2], 10) };
};

/**
 * Parse the Lott's division list as copied from its results page.
 * Returns [] for blank input, null when text is present but unreadable.
 */
export const parseDividends = (text) => {
  const t = (text || '').trim();
  if (!t) return [];
  const out = [];
  const seen = new Set();
  const re = /Division\s*(\d)\b[^$]*?\$\s*([\d,]+(?:\.\d{1,2})?)(?:[^]*?([\d,]+)\s+winners?)?/gi;
  let m;
  while ((m = re.exec(t)) !== null) {
    const division = parseInt(m[1], 10);
    const amount = parseFloat(m[2].replace(/,/g, ''));
    if (division < 1 || division > 9 || seen.has(division) || !Number.isFinite(amount)) return null;
    seen.add(division);
    const row = { division, blocDividend: amount };
    if (m[3]) row.blocNumberOfWinners = parseInt(m[3].replace(/,/g, ''), 10);
    out.push(row);
  }
  return out.length ? out : null;
};

/** Downscale a photo and return base64 JPEG for the scan endpoint. */
export async function photoToBase64(file) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1568 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
}
