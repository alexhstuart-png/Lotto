/* My Tickets: the admin's private tracker for their own tickets across
   Powerball, Set for Life, Saturday Lotto, Millionaire Medley and Oz Lotto.
   Lazy loaded. Same API calls and bodies as before. */
import {
  esc, money, moneyTile, fmtDate, pad2, icon, masthead, emptyCard,
  sheet, confirmSheet, toast, onTap, setMsg,
} from './ui.js';
import { gameLine, shareLabel, parseGameLine, gameToLine, parseDividends, photoToBase64 } from './ticket.js';
import { api, render } from './app.js';

const OPEN_KEY = 'lotto.mineOpen';
const open = new Set();
try { JSON.parse(localStorage.getItem(OPEN_KEY) || '[]').forEach((k) => open.add(k)); } catch { /* ignore */ }
const rememberOpen = () => { try { localStorage.setItem(OPEN_KEY, JSON.stringify([...open])); } catch { /* ignore */ } };

// Games without a Powerball. Per game type: numbers in a standard game, the
// system-entry ceiling, the number range, and the result's extra balls.
const PLAIN_GAMES = {
  setforlife: { std: 7, max: 15, top: 44, extras: 2, extraKey: 'bonus', matchedExtra: 'matchedBonus', extraCount: 'bonusCount', tag: '+B',
    label: 'Set for Life', lineHelp: 'Each line: 7 numbers 1 to 44 (8 to 15 for a system entry)',
    resultHelp: 'The 7 winning numbers then the 2 bonus numbers (9 numbers total)' },
  saturday: { std: 6, max: 20, top: 45, extras: 2, extraKey: 'supps', matchedExtra: 'matchedSupps', extraCount: 'suppCount', tag: '+S',
    label: 'Saturday Lotto', lineHelp: 'Each line: 6 numbers 1 to 45 (7 to 20 for a system entry)',
    resultHelp: 'The 6 winning numbers then the 2 supplementary numbers (8 numbers total)' },
  medley: { std: 6, max: 20, top: 45, extras: 2, extraKey: 'supps', matchedExtra: 'matchedSupps', extraCount: 'suppCount', tag: '+S',
    label: 'Millionaire Medley', lineHelp: 'Each line: 6 numbers 1 to 45 (7 to 20 for a system entry)',
    resultHelp: 'The 6 winning numbers then the 2 supplementary numbers (8 numbers total)' },
  ozlotto: { std: 7, max: 20, top: 47, extras: 3, extraKey: 'supps', matchedExtra: 'matchedSupps', extraCount: 'suppCount', tag: '+S',
    label: 'Oz Lotto', lineHelp: 'Each line: 7 numbers 1 to 47 (8 to 20 for a system entry)',
    resultHelp: 'The 7 winning numbers then the 3 supplementary numbers (10 numbers total)' },
};

// Line for a game without a Powerball: ink = matched winning number, red
// ring = matched bonus / supplementary.
function plainGameLine(game, match, idx, cfg) {
  const won = new Set(match ? match.matchedNumbers : []);
  const extra = new Set(match ? match[cfg.matchedExtra] || [] : []);
  const balls = game.numbers.map((n) =>
    `<span class="n${won.has(n) ? ' hit' : extra.has(n) ? ' pb' : ''}">${pad2(n)}</span>`
  ).join('');
  const count = match
    ? `<span class="cnt${match.isWinner ? ' hot' : ''}">${match.isWinner && match.division ? 'DIV ' + match.division : match.matchCount + (match[cfg.extraCount] ? cfg.tag : '')}</span>`
    : '';
  const sys = game.numbers.length > cfg.std;
  return `<div class="rl${match ? ' res' : ''}${sys ? ' sys' : ''}">
    <span class="g">${sys ? 'S' + game.numbers.length : pad2(idx)}</span>${balls}${count}
  </div>`;
}

function parsePlainLine(line, cfg) {
  const nums = line.trim().split(/[\s,:+]+/).filter(Boolean).map(Number);
  if (nums.some((n) => !Number.isInteger(n))) return null;
  if (nums.length < cfg.std || nums.length > cfg.max) return null;
  return { numbers: nums };
}

export default async function mineView(app, { stale }) {
  const data = await api('/admin/personal');
  if (stale()) return;

  const ticketCard = (t) => {
    const cfg = PLAIN_GAMES[t.game_type] || null; // null = Powerball
    const m = t.matching;
    const matchByIdx = new Map();
    if (m) for (const x of m.matches) matchByIdx.set(x.gameIndex, x);
    const lines = t.games.map((g, i) =>
      cfg
        ? plainGameLine(g, matchByIdx.get(i + 1) || null, i + 1, cfg)
        : gameLine({ ...g, game_index: i + 1 }, matchByIdx.get(i + 1) || null)
    ).join('');
    const resultStrip = t.result ? `
      <div class="off" style="margin-bottom:8px">
        <span class="lab">Result${t.result_date ? ' · ' + esc(fmtDate(t.result_date)) : ''}</span>
        ${t.result.numbers.map((n) => `<span class="n hit">${pad2(n)}</span>`).join('')}
        ${cfg
          ? (t.result[cfg.extraKey] || []).map((n) => `<span class="n pb">${pad2(n)}</span>`).join('')
          : `<span class="n pb hit">${pad2(t.result.powerball)}</span>`}
      </div>` : '';
    const stampHtml = !t.result
      ? '<span class="stamp wait">No result yet</span>'
      : m && m.hasWinner
        ? `<span class="stamp">Div ${m.bestDivision}</span>`
        : '<span class="stamp ok">No win</span>';
    const winRow = (t.winnings_cents || 0) > 0
      ? `<p class="msg ok" style="margin:0 0 8px">Winnings ${money(t.winnings_cents)}${m && m.estimate && !m.estimate.allKnown ? '+' : ''} <span class="mute">(official dividends)</span></p>`
      : m && m.hasWinner
        ? '<p class="msg ok" style="margin:0 0 8px">Winner. Dividend not published yet.</p>'
        : '';
    return `<div class="card">
      <div class="row" style="padding-top:0">
        <div>
          <div class="p">${cfg ? esc(cfg.label) : 'Powerball'}${t.note ? ` <small>${esc(t.note)}</small>` : ''}</div>
          <div class="s">${t.draw_date ? esc(fmtDate(t.draw_date)) + ' · ' : ''}${t.games.length} game${t.games.length === 1 ? '' : 's'} · ${esc(shareLabel(t.shares_held ?? 1, t.shares_total ?? 1))}</div>
        </div>
        ${stampHtml}
      </div>
      ${resultStrip}
      ${winRow}
      <div class="mono">${lines}</div>
      <div class="btn-row">
        <button type="button" class="btn small ghost" data-presult="${t.id}" data-ptype="${t.game_type}">Enter result</button>
        <button type="button" class="btn small danger" data-pdel="${t.id}">${icon('trash')} Delete</button>
      </div>
    </div>`;
  };

  // One header per draw day (Mon..Sun, undated last). Within a day the
  // newest draw is first.
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const dayOf = (t) => {
    if (!t.draw_date) return 'nodate';
    const dow = new Date(t.draw_date + 'T12:00:00').getDay();
    return DAYS[(dow + 6) % 7];
  };
  const byDay = new Map();
  for (const t of data.tickets) {
    const k = dayOf(t);
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(t);
  }
  const today = new Date().toISOString().slice(0, 10);
  const chevron = icon('chevron', 'chev');
  const daySections = [...DAYS, 'nodate'].filter((k) => byDay.has(k)).map((k) => {
    const list = byDay.get(k).slice().sort((a, b) =>
      (b.draw_date || '').localeCompare(a.draw_date || '') || (b.created_at || '').localeCompare(a.created_at || ''));
    const games = list.reduce((s, t) => s + t.games.length, 0);
    const won = list.reduce((s, t) => s + (t.winnings_cents || 0), 0);
    const waiting = list.filter((t) => !t.result).length;
    const next = list.filter((t) => t.draw_date && t.draw_date >= today).map((t) => t.draw_date).sort()[0];
    const sub = [
      `${list.length} ticket${list.length === 1 ? '' : 's'} · ${games} game${games === 1 ? '' : 's'}`,
      next ? `next ${fmtDate(next)}` : waiting ? `${waiting} awaiting result` : '',
      won > 0 ? `won ${money(won)}` : '',
    ].filter(Boolean).join(' · ');
    const title = k === 'nodate' ? 'No draw date' : k;
    return `
    <details class="section" data-day="${k}"${open.has(k) ? ' open' : ''}>
      <summary>${chevron}<span class="ttl">${title}</span><span class="sub">${esc(sub)}</span></summary>
      <div class="body">${list.map(ticketCard).join('')}</div>
    </details>`;
  }).join('');

  const myTotalWinnings = data.tickets.reduce((s, t) => s + (t.winnings_cents || 0), 0);
  app.innerHTML = masthead('My tickets') + `
    <div class="tiles">
      <div class="tile"><div class="lab">My winnings</div><div class="val ${myTotalWinnings > 0 ? 'ok' : ''}">${moneyTile(myTotalWinnings)}</div></div>
      <div class="tile"><div class="lab">Tickets</div><div class="val">${data.tickets.length}</div><div class="sub">Private. Only you see this.</div></div>
    </div>
    <details class="section" data-day="add"${open.has('add') ? ' open' : ''}>
      <summary>${chevron}<span class="ttl">Add a ticket</span><span class="sub">Type it in or scan a photo</span></summary>
      <div class="body"><div class="card">
      <label for="pType">Game</label>
      <select id="pType">
        <option value="powerball">Powerball (7 mains 1-35 + PB, or PH)</option>
        <option value="setforlife">Set for Life (7 numbers 1-44)</option>
        <option value="saturday">Saturday Lotto (6 numbers 1-45)</option>
        <option value="medley">Millionaire Medley, Mon/Wed/Fri (6 numbers 1-45)</option>
        <option value="ozlotto">Oz Lotto, Tuesday (7 numbers 1-47)</option>
      </select>
      <input id="pScanFile" type="file" accept="image/*" capture="environment" multiple class="visually-hidden" aria-label="Scan ticket photos">
      <button type="button" class="btn small ghost" id="pScanBtn" style="margin:10px 0 4px">${icon('camera')} Scan ticket photos</button>
      <label for="pGames">Games, one per line</label>
      <textarea id="pGames" class="mono" rows="4" placeholder="1 5 12 22 33 40 44"></textarea>
      <div class="grid-2">
        <div><label for="pDate">Draw date <span class="hint">optional</span></label><input id="pDate" type="date"></div>
        <div><label for="pNote">Note <span class="hint">optional</span></label><input id="pNote" placeholder="Sat ticket"></div>
      </div>
      <label>Share of ticket <span class="hint">Leave 1 of 1 unless it's a syndicate ticket, e.g. 1 of 15</span></label>
      <div class="grid-2">
        <div><input id="pHeld" type="number" min="1" step="1" value="1" inputmode="numeric" aria-label="Shares held"></div>
        <div><input id="pTotal" type="number" min="1" step="1" value="1" inputmode="numeric" aria-label="Shares total"></div>
      </div>
      <p class="msg" id="pMsg"></p>
      <button type="button" class="btn" id="pSaveBtn">Save ticket</button>
      </div></div>
    </details>
    ${daySections || emptyCard({ icon: 'crown', title: 'No tickets yet', text: 'Add one above and it lands under its draw day.' })}`;

  app.querySelectorAll('details.section[data-day]').forEach((el) => {
    el.addEventListener('toggle', () => {
      if (el.open) open.add(el.dataset.day); else open.delete(el.dataset.day);
      rememberOpen();
    });
  });

  const $ = (id) => document.getElementById(id);
  const val = (id) => $(id).value;
  const msg = (text, ok) => setMsg($('pMsg'), text, ok);

  const pScanInput = $('pScanFile');
  $('pScanBtn').addEventListener('click', () => pScanInput.click());
  pScanInput.addEventListener('change', async () => {
    const files = Array.from(pScanInput.files || []);
    pScanInput.value = '';
    if (!files.length) return;
    const gameType = val('pType');
    const ta = $('pGames');
    let added = 0;
    try {
      for (let i = 0; i < files.length; i++) {
        msg(`Reading photo ${i + 1} of ${files.length}…`, true);
        const base64 = await photoToBase64(files[i]);
        const out = await api('/admin/tickets/scan', {
          method: 'POST',
          body: { image: base64, media_type: 'image/jpeg', game_type: gameType },
        });
        const existing = new Set(ta.value.split('\n').map((l) => l.trim()).filter(Boolean));
        for (const g of out.games) {
          const line = gameType === 'powerball' ? gameToLine(g) : g.numbers.join(' ');
          if (existing.has(line)) continue;
          existing.add(line);
          ta.value = ta.value.trim() ? ta.value.trim() + '\n' + line : line;
          added++;
        }
      }
      msg(`Added ${added} game(s). Check the numbers, then Save.`, true);
    } catch (e) { msg(e.message, false); }
  });

  onTap($('pSaveBtn'), async () => {
    const gameType = val('pType');
    const cfg = PLAIN_GAMES[gameType] || null;
    const lines = val('pGames').split('\n').map((l) => l.trim()).filter(Boolean);
    const games = lines.map((l) => cfg ? parsePlainLine(l, cfg) : parseGameLine(l));
    if (!games.length || games.some((g) => g === null)) {
      msg(cfg ? cfg.lineHelp : 'Each line: 7 mains then the Powerball (or PH)', false);
      return;
    }
    if (games.length > 50) { msg('A ticket holds at most 50 games. Save the rest as another ticket.', false); return; }
    try {
      await api('/admin/personal', {
        method: 'POST',
        body: {
          game_type: gameType, games, draw_date: val('pDate') || null, note: val('pNote'),
          shares_held: parseInt(val('pHeld') || '1', 10), shares_total: parseInt(val('pTotal') || '1', 10),
        },
      });
      render();
    } catch (e) { msg(e.message, false); }
  });

  app.querySelectorAll('[data-presult]').forEach((btn) => onTap(btn, async () => {
    const cfg = PLAIN_GAMES[btn.dataset.ptype] || null;
    const need = cfg ? cfg.std + cfg.extras : 8;
    const v = await sheet({
      title: 'Enter the result',
      fields: [
        { name: 'nums', label: 'Winning numbers', hint: cfg ? cfg.resultHelp : 'The 7 winning numbers then the Powerball (8 numbers total)', mono: true, inputmode: 'numeric', placeholder: cfg ? '' : '4 8 17 22 31 33 44 7' },
        { name: 'divs', type: 'textarea', label: 'Dividends', hint: 'Optional. Paste the "Division 1 … $amount" list as published, so winnings show in dollars.', rows: 3 },
      ],
      ok: 'Save result',
      validate: (x) => {
        const nums = x.nums.trim().split(/[\s,:+]+/).filter(Boolean).map(Number);
        if (nums.length !== need || nums.some((n) => !Number.isInteger(n))) return `Enter ${need} whole numbers`;
        if (parseDividends(x.divs) === null) return 'Could not read the dividends. Paste the "Division 1 … $amount" list, or leave it blank.';
        return '';
      },
    });
    if (v === null) return;
    const nums = v.nums.trim().split(/[\s,:+]+/).filter(Boolean).map(Number);
    const divisions = parseDividends(v.divs);
    try {
      const body = cfg
        ? { numbers: nums.slice(0, cfg.std), [cfg.extraKey]: nums.slice(cfg.std, cfg.std + cfg.extras) }
        : { numbers: nums.slice(0, 7), powerball: nums[7] };
      if (divisions.length) body.divisions = divisions;
      await api(`/admin/personal/${btn.dataset.presult}/result`, { method: 'POST', body });
      render();
    } catch (e) { toast(e.message, { error: true }); }
  }));

  app.querySelectorAll('[data-pdel]').forEach((btn) => onTap(btn, async () => {
    if (!(await confirmSheet('Delete this ticket?', 'It goes from your tracker. The syndicate ticket is not affected.', { ok: 'Delete', danger: true }))) return;
    try {
      await api(`/admin/personal/${btn.dataset.pdel}`, { method: 'DELETE' });
      render();
    } catch (e) { toast(e.message, { error: true }); }
  }));
}
