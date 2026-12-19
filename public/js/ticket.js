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

// What each Powerball division needs, shown when asking for prize amounts.
export const DIVISION_RULES = {
  1: '7 winning numbers + Powerball',
  2: '7 winning numbers',
  3: '6 winning numbers + Powerball',
  4: '6 winning numbers',
  5: '5 winning numbers + Powerball',
  6: '4 winning numbers + Powerball',
  7: '5 winning numbers',
  8: '3 winning numbers + Powerball',
  9: '2 winning numbers + Powerball',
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
export function gameLine(game, match, { index = null } = {}) {
  const matched = new Set(match ? match.matchedNumbers : []);
  const balls = game.numbers.map((n) => ball(n, matched.has(n) ? 'hit' : '')).join('');
  const pbHit = match && match.powerballMatched;
  const pb = game.powerhit
    ? `<span class="n pb ph${pbHit ? ' hit' : ''}">PH</span>`
    : ball(game.powerball, `pb${pbHit ? ' hit' : ''}`);
  let count = '';
  if (match) {
    const hot = match.isWinner || match.matchCount >= 3;
    const txt = match.isWinner && match.division ? `DIV ${match.division}` : `${match.matchCount}${match.powerballMatched ? '+PB' : ''}`;
    count = `<span class="cnt${hot ? ' hot' : ''}">${txt}</span>`;
  }
  const sys = game.numbers.length > 7;
  const idx = index ?? game.game_index;
  return `<div class="rl${match ? ' res' : ''}${sys ? ' sys' : ''}">
    <span class="g">${sys ? 'S' + game.numbers.length : pad2(idx)}</span>${balls}${pb}${count}
  </div>`;
}

export function officialStrip(result, { label = 'Official numbers' } = {}) {
  if (!result) return '';
  const balls = result.numbers.map((n) => ball(n, 'hit')).join('');
  return `<div class="off">
    <span class="lab">${esc(label)}</span>
    ${balls}${ball(result.powerball, 'pb hit')}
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
      <span class="s">${w.matchCount} numbers${w.powerballMatched ? ' + Powerball' : ''} · ${esc(detailTxt)}</span></div>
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
    return divider + gameLine(g, matchById.get(g.game_index) || null);
  }).join('');
  const groups = shareGroups(detail.games, detail.ticket);
  const headShare = mixed ? 'Mixed shares' : shareLabel(groups[0]?.held ?? detail.ticket.shares_held, groups[0]?.total ?? detail.ticket.shares_total);
  const checked = !!detail.result;
  const wins = detail.matching ? detail.matching.winners.length : 0;
  const foot = checked
    ? [`Checked against the official result`, wins ? `${wins} win${wins > 1 ? 's' : ''}` : 'No win']
    : ['Not yet drawn', 'Good luck'];
  const sys = detail.games.some((g) => g.numbers.length > 7);
  return `<section class="receipt${print ? ' print' : ''}" aria-label="This week's ticket">
    <div class="rh"><div class="big">Powerball</div>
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
export function parseGameLine(line, { exactMains = null } = {}) {
  const tokens = line.trim().split(/[\s,:+]+/).filter(Boolean);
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

export const gameToLine = (g) => g.numbers.join(' ') + ' ' + (g.powerhit ? 'PH' : g.powerball);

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
