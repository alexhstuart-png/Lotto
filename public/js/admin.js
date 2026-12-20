/* Admin screen (lazy loaded). Same API calls and bodies as before; every
   prompt/confirm/alert is now an in-page sheet. */
import {
  esc, money, moneyTile, fmtDate, fmtShort, fmtDateTime, nextThursdayIso, icon, masthead,
  sheet, confirmSheet, promptSheet, toast, onTap, setMsg, pagedRows, bindMore,
} from './ui.js';
import {
  statusText, DIVISION_RULES, shareLabel, isShared, gameShare, applyShare,
  parseGameLine, gameToLine, parseShareHeader, parseDividends, photoToBase64,
  GAMES, gameFor, hasPowerball, divisionText, nextDrawDateIso, lineHint, linePlaceholder, resultHint, parseResultLine,
} from './ticket.js';
import { api, render, state } from './app.js';

// Sections are collapsed by default (long page on a phone); which ones you
// have open is remembered on this device.
const OPEN_KEY = 'lotto.adminOpen';
const open = new Set();
try { JSON.parse(localStorage.getItem(OPEN_KEY) || '[]').forEach((k) => open.add(k)); } catch { /* ignore */ }
const rememberOpen = () => { try { localStorage.setItem(OPEN_KEY, JSON.stringify([...open])); } catch { /* ignore */ } };

const chevron = icon('chevron', 'chev');

export default async function adminView(app, { stale }) {
  const data = await api('/admin/overview');
  if (stale()) return;
  const me = state.me;
  const draws = data.draws;
  const activeDraw = draws[0] || null;

  const memberRows = data.members.map((m) => `
    <div class="row">
      <div>
        <div class="p plain">${esc(m.name)} ${m.role === 'admin' ? '<span class="tag">admin</span>' : ''}
          ${!m.is_active ? '<span class="tag off">inactive</span>' : ''}
          ${!m.notifications_enabled ? '<span class="tag off">no emails</span>' : ''}
          ${!m.has_password ? '<span class="tag off">no password yet</span>' : ''}</div>
        <div class="s">${esc(m.email)}</div>
        <div class="btns" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">
          <button type="button" class="btn small ghost" data-edit-member="${m.id}">${icon('edit')} Edit</button>
          <button type="button" class="btn small ghost" data-invite-member="${m.id}">${icon('mail')} ${m.has_password ? 'Reset link' : 'Invite'}</button>
          ${m.id !== me.id ? `<button type="button" class="btn small ghost" data-role-member="${m.id}">${m.role === 'admin' ? 'Remove admin' : 'Make admin'}</button>` : ''}
        </div>
      </div>
      <span class="amt ${m.balance_cents <= 0 ? 'low' : ''}">${money(m.balance_cents)}</span>
    </div>`).join('');

  const drawOptions = draws.map((d) =>
    `<option value="${d.draw.id}">${esc(gameFor(d.draw.game_type).label)} · ${esc(fmtDate(d.draw.draw_date))} · ${esc(statusText(d.draw.status))}</option>`
  ).join('');
  const gameOptions = (selected = 'powerball') => Object.entries(GAMES)
    .map(([k, g]) => `<option value="${k}"${k === selected ? ' selected' : ''}>${esc(g.label)} (${esc(g.dayText)})</option>`).join('');
  const memberOptions = data.members.filter((m) => m.is_active)
    .map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('');

  const emailRows = pagedRows(data.email_logs.map((l) => `
    <div class="row tight">
      <div>
        <div class="p plain">${esc(l.type.replace(/_/g, ' '))} ${l.status === 'failed' ? '<span class="tag off">failed</span>' : ''}</div>
        <div class="s">${esc(l.to_email)} · ${esc(fmtDateTime(l.sent_at))}</div>
      </div>
    </div>`), { page: 12, label: 'Show earlier' });

  const kittyRows = pagedRows(data.kitty_transactions.map((t) => `
    <div class="row tight">
      <div>
        <div class="p plain">${esc(t.type.replace(/_/g, ' '))}</div>
        <div class="s">${t.note ? esc(t.note) + ' · ' : ''}${esc(fmtShort(t.created_at.slice(0, 10)))}</div>
      </div>
      <span class="amt ${t.amount_cents < 0 ? 'low' : ''}">${money(t.amount_cents)}</span>
    </div>`), { page: 12, label: 'Show earlier' });

  const owingCount = data.members.filter((m) => m.is_active && m.balance_cents <= 0).length;
  const linesNeedingAmount = draws.reduce((n, d) => {
    if (!d.matching || !d.matching.hasWinner) return n;
    const done = new Set((d.winnings || []).map((w) => w.game_index));
    return n + d.matching.winners.filter((w) => !done.has(w.gameIndex)).length;
  }, 0);
  const sub = {
    members: [`${data.members.filter((m) => m.is_active).length} active`],
    ticket: [activeDraw ? `${fmtShort(activeDraw.draw.draw_date)} · ${statusText(activeDraw.draw.status)}` : 'No draws yet'],
    results: activeDraw ? (activeDraw.result ? ['Latest draw entered'] : ['Latest draw needs numbers', true]) : [''],
    payments: owingCount ? [`${owingCount} out of credit`, true] : ['Everyone in credit'],
    winnings: linesNeedingAmount ? [`${linesNeedingAmount} line${linesNeedingAmount > 1 ? 's' : ''} need an amount`, true] : ['All lines banked'],
    announce: [`from ${data.settings.host_name || 'Stu'}, ${data.settings.host_title || 'Lotto Lord'}`],
    settings: [`${money(data.settings.weekly_charge_cents)} a week · emails from ${data.settings.host_title || 'Lotto Lord'}`],
    kitty: [`${money(data.surplus_cents)} won and surplus`],
    email: [data.email_logs.length ? `last ${fmtShort(data.email_logs[0].sent_at.slice(0, 10))}` : 'none yet'],
  };
  const section = (key, title, body) => `
    <details class="section" data-section="${key}"${open.has(key) ? ' open' : ''}>
      <summary>${chevron}<span class="ttl">${title}</span><span class="sub${sub[key][1] ? ' warn' : ''}">${esc(sub[key][0] || '')}</span></summary>
      <div class="body">${body}</div>
    </details>`;

  app.innerHTML = masthead('Admin') + `
    <div class="tiles">
      <div class="tile"><div class="lab">Kitty</div><div class="val">${moneyTile(data.kitty_cents)}</div><div class="sub">${money(data.members_credit_cents)} prepaid</div></div>
      <div class="tile"><div class="lab">Winnings and surplus</div><div class="val ${data.surplus_cents > 0 ? 'ok' : ''}">${moneyTile(data.surplus_cents)}</div><div class="sub">${data.members.filter((m) => m.is_active).length} active members</div></div>
    </div>

${section('members', 'Members', `
      <div class="card">${memberRows}</div>
      <div class="card">
        <h2>Add member</h2>
        <label for="nmName">Name</label><input id="nmName" autocomplete="off">
        <label for="nmEmail">Email</label><input id="nmEmail" type="email" inputmode="email" autocapitalize="off">
        <p class="msg" id="nmMsg"></p>
        <button type="button" class="btn ghost" id="nmBtn">${icon('plus')} Add member</button>
      </div>
    `)}
${section('ticket', 'Draw and ticket', `
      <div class="card">
        <label for="ndGame">New draw <span class="hint">Pick the game, then the night it's drawn. Do this first, then enter the ticket under it.</span></label>
        <select id="ndGame">${gameOptions('powerball')}</select>
        <label for="ndDate">Draw date</label>
        <input id="ndDate" type="date" value="${nextThursdayIso()}">
        <p class="msg" id="ndMsg"></p>
        <button type="button" class="btn ghost" id="ndBtn">Create draw</button>
      </div>
      <div class="card">
        <label for="ticketDraw">Draw</label>
        <select id="ticketDraw">${drawOptions}</select>
        <div id="drawWarn" class="warn-box hidden"></div>
        <div id="ticketBlocks"></div>
        <button type="button" class="btn ghost small" id="addTicketBtn" style="margin:2px 0 12px">${icon('plus')} Add another ticket</button>
        <label for="ticketCost">Total cost of all tickets ($)</label>
        <input id="ticketCost" type="number" step="0.01" min="0" inputmode="decimal" value="${activeDraw && activeDraw.ticket ? (activeDraw.ticket.cost_cents / 100).toFixed(2) : ''}">
        <p class="msg" id="ticketMsg"></p>
        <div class="btn-row">
          <button type="button" class="btn small ghost" id="saveTicketBtn">Save ticket</button>
          <button type="button" class="btn small" id="publishTicketBtn">Publish</button>
          <button type="button" class="btn small ghost" id="emailTicketBtn">${icon('mail')} Email ticket now</button>
        </div>
        <div class="field-row">
          <div><div class="p">Email members when publishing</div><div class="s">Turn off to add a second ticket first, then tap Email ticket now.</div></div>
          <span class="toggle"><input type="checkbox" id="publishEmail" aria-label="Email members when publishing" checked><span class="track"></span></span>
        </div>
        <p class="note">Publishing charges each active member ${money(data.settings.weekly_charge_cents)} once. Re-publishing never double-charges. Email ticket now sends the whole ticket, every block, as one email.</p>
      </div>
    `)}
${section('results', 'Official results', `
      <div class="card">
        <label for="resultsDraw">Draw</label>
        <select id="resultsDraw">${drawOptions}</select>
        <label for="resultsNumbers"><span id="resultsLabel">7 winning numbers + Powerball</span> <span class="hint" id="resultsHint">Space separated, Powerball last</span></label>
        <input id="resultsNumbers" class="mono" inputmode="numeric" placeholder="4 8 17 22 31 33 34 7">
        <label for="resultsDividends">Dividends <span class="hint">Optional. Paste the Division list from the Lott's results page, or leave blank and you'll be asked for each division you hit.</span></label>
        <textarea id="resultsDividends" rows="4" placeholder="Division 1&#10;$0.00&#10;7 winning numbers and Powerball&#10;…&#10;Division 9&#10;$14.10"></textarea>
        <p class="msg" id="resultsMsg"></p>
        <button type="button" class="btn" id="resultsBtn">Save results</button>
        <p class="note">Saving runs matching, win detection and draw status in one go. Saving again overwrites and recomputes. Each winning line is banked to the kitty at the dividend you enter.</p>
      </div>
    `)}
${section('payments', 'Payments', `
      <div class="card">
        <label for="payMember">Member</label><select id="payMember">${memberOptions}</select>
        <label for="payAmount">Amount ($)</label><input id="payAmount" type="number" step="0.01" min="0" inputmode="decimal">
        <label for="payNote">Note</label><input id="payNote" placeholder="Bank transfer">
        <p class="msg" id="payMsg"></p>
        <button type="button" class="btn ghost" id="payBtn">Record payment</button>
        <p class="note">Credits the member's balance.</p>
      </div>
    `)}
${section('winnings', 'Confirm winnings', `
      <div class="card">
        <label for="winDraw">Draw</label><select id="winDraw">${drawOptions}</select>
        <p class="msg ok" id="winHint"></p>
        <div class="grid-2">
          <div><label for="winDivision">Division <span class="hint">1 to 9, optional</span></label><input id="winDivision" type="number" min="1" max="9" inputmode="numeric"></div>
          <div><label for="winGame">Game # <span class="hint">optional</span></label><input id="winGame" type="number" min="1" inputmode="numeric"></div>
        </div>
        <label for="winAmount">Amount ($)</label><input id="winAmount" type="number" step="0.01" min="0" inputmode="decimal">
        <div class="field-row">
          <div class="p">Add to kitty</div>
          <span class="toggle"><input type="checkbox" id="winToKitty" aria-label="Add to kitty" checked><span class="track"></span></span>
        </div>
        <p class="msg" id="winMsg"></p>
        <div class="btn-row">
          <button type="button" class="btn small" id="winBtn">Confirm winnings</button>
          <button type="button" class="btn small ghost" id="winPromptBtn">Enter amounts for hit lines</button>
          <button type="button" class="btn small ghost" id="announceBtn" disabled>Announce win</button>
        </div>
        <p class="note">Prize amounts are never guessed. Enter the amount from the Lott's results page. "Enter amounts for hit lines" asks once per division for the selected draw and banks every line.</p>
      </div>
    `)}
${section('announce', 'Message members', `
      <div class="card">
        <p class="p">Send an email to every active member, written as <strong>${esc(data.settings.host_name || 'Stu')} aka ${esc(data.settings.host_title || 'Lotto Lord')}</strong>. Change who that is under Settings.</p>
        <label for="annSubject">Subject</label>
        <input id="annSubject" maxlength="120" placeholder="New boss in the burrow">
        <label for="annMessage">Message <span class="hint">Blank line = new paragraph</span></label>
        <textarea id="annMessage" rows="9" maxlength="4000" placeholder="G'day legends, …"></textarea>
        <p class="msg" id="annMsg"></p>
        <div class="btn-row">
          <button type="button" class="btn small ghost" id="annHandoverBtn">Use the handover note</button>
          <button type="button" class="btn small" id="annSendBtn">Send to all members</button>
        </div>
      </div>
    `)}
${section('settings', 'Settings', `
      <div class="card">
        <label for="setHostName">Emails come from <span class="hint">Name and title, e.g. Harley / The Winning Wombat. Signed off as "name aka title".</span></label>
        <div class="grid-2">
          <div><input id="setHostName" maxlength="40" placeholder="Name" value="${esc(data.settings.host_name || 'Stu')}"></div>
          <div><input id="setHostTitle" maxlength="40" placeholder="Title" value="${esc(data.settings.host_title || 'Lotto Lord')}"></div>
        </div>
        <label for="setHostEmoji">Emoji for the subject line</label>
        <input id="setHostEmoji" maxlength="8" value="${esc(data.settings.host_emoji || '👑')}" style="max-width:90px">
        <label for="setWeekly">Weekly charge ($)</label>
        <input id="setWeekly" type="number" step="0.01" min="0" inputmode="decimal" value="${(data.settings.weekly_charge_cents / 100).toFixed(2)}">
        <div class="field-row">
          <div class="p">Charge members on publish</div>
          <span class="toggle"><input type="checkbox" id="setCharge" aria-label="Charge members on publish" ${data.settings.charge_on_publish ? 'checked' : ''}><span class="track"></span></span>
        </div>
        <label for="setThreshold">Reminder threshold ($) <span class="hint">Remind when a balance is at or below this</span></label>
        <input id="setThreshold" type="number" step="0.01" inputmode="decimal" value="${(data.settings.owing_threshold_cents / 100).toFixed(2)}">
        <p class="msg" id="setMsg"></p>
        <div class="btn-row">
          <button type="button" class="btn small ghost" id="setBtn">Save settings</button>
          <button type="button" class="btn small ghost" id="remindersBtn">Run Friday reminders now</button>
        </div>
      </div>
    `)}
${section('kitty', 'Kitty ledger', `
      <div class="card">${data.kitty_transactions.length ? kittyRows : '<p class="mute">Empty.</p>'}</div>
    `)}
${section('email', 'Email log', `
      <div class="card">${data.email_logs.length ? emailRows : '<p class="mute">No emails sent yet.</p>'}</div>
    `)}`;

  bindMore(app);
  app.querySelectorAll('details.section').forEach((el) => {
    el.addEventListener('toggle', () => {
      if (el.open) open.add(el.dataset.section); else open.delete(el.dataset.section);
      rememberOpen();
    });
  });

  // ----- helpers -----
  const $ = (id) => document.getElementById(id);
  const on = (id, fn) => onTap($(id), fn);
  const val = (id) => $(id).value;
  const msg = (id, text, ok) => setMsg($(id), text, ok);
  const dollars = (id) => Math.round(parseFloat(val(id) || '0') * 100);
  const act = async (msgId, fn, okText, { rerender = true } = {}) => {
    try {
      const out = await fn();
      msg(msgId, okText(out), true);
      if (rerender) setTimeout(render, 1200);
    } catch (e) { msg(msgId, e.message, false); }
  };
  const moneyField = (v) => {
    const parsed = Math.round(parseFloat(String(v).replace(/[$,\s]/g, '')) * 100);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  };

  /**
   * Ask for the prize amount of every winning line that doesn't have one
   * yet, one sheet per (division, share), then record each line and bank it
   * to the kitty. Cancel skips that division; it stays pre-filled under
   * Confirm winnings.
   */
  const promptWinnings = async (draw, lines, ticket = null) => {
    const groups = new Map();
    for (const l of lines) {
      const held = l.shares_held ?? ticket?.shares_held ?? 1;
      const total = l.shares_total ?? ticket?.shares_total ?? 1;
      const key = `${l.division}|${held}/${total}`;
      if (!groups.has(key)) groups.set(key, { division: l.division, held, total, games: [] });
      groups.get(key).games.push(l.gameIndex);
    }
    let banked = 0;
    let totalCents = 0;
    const skipped = [];
    const ordered = [...groups.values()].sort((x, y) => x.division - y.division || (x.held / x.total) - (y.held / y.total));
    for (const grp of ordered) {
      const { division, held, total } = grp;
      const shared = isShared(held, total);
      const games = grp.games.sort((a, b) => a - b);
      const answer = await promptSheet(`Division ${division}`, {
        label: `Division ${division} prize per line ($)`, type: 'number', step: '0.01', min: 0, inputmode: 'decimal', placeholder: '14.10',
        hint: shared ? `We hold a ${shareLabel(held, total)}. Enter the full dividend and ${held}/${total} of it is banked.` : 'From the Lott\'s results page.',
      }, {
        text: [
          `<strong>${esc(divisionText(draw.game_type, division))}</strong>`,
          `Draw ${esc(fmtDate(draw.draw_date))} · hit on ${games.length} line${games.length > 1 ? 's' : ''} (game${games.length > 1 ? 's' : ''} ${games.join(', ')})${shared ? ` on our ${held}/${total} share` : ''}.`,
        ],
        ok: 'Bank it', cancel: 'Skip for now',
        validate: (v) => (moneyField(v) ? '' : 'Enter a dollar amount above zero, e.g. 14.10'),
      });
      if (answer === null) { skipped.push(...games); continue; }
      const amountCents = applyShare(moneyField(answer), held, total);
      for (const gameIndex of games) {
        await api('/admin/winnings', {
          method: 'POST',
          body: { draw_id: draw.id, division, game_index: gameIndex, amount_cents: amountCents, add_to_kitty: true },
        });
        banked++;
        totalCents += amountCents;
      }
    }
    return { banked, totalCents, skipped };
  };

  // ----- Ticket blocks: one block per physical ticket bought for the draw -----
  const blocksEl = $('ticketBlocks');
  let blocks = []; // [{ text, held, total }]
  /** Game of the draw selected in the ticket editor. */
  const selectedType = () => (draws.find((x) => x.draw.id === val('ticketDraw'))?.draw.game_type) || 'powerball';

  const blocksFromDraw = (d) => {
    if (!d || !d.games || !d.games.length) return [{ text: '', held: 1, total: 1 }];
    const out = [];
    for (const g of d.games) {
      const sh = gameShare(g, d.ticket);
      const last = out[out.length - 1];
      if (last && last.held === sh.held && last.total === sh.total) last.lines.push(gameToLine(g));
      else out.push({ held: sh.held, total: sh.total, lines: [gameToLine(g)] });
    }
    return out.map((b) => ({ text: b.lines.join('\n'), held: b.held, total: b.total }));
  };
  const syncBlocksFromDom = () => {
    blocks = Array.from(blocksEl.querySelectorAll('.block')).map((el) => ({
      text: el.querySelector('[data-games]').value,
      held: parseInt(el.querySelector('[data-held]').value || '1', 10),
      total: parseInt(el.querySelector('[data-total]').value || '1', 10),
    }));
  };
  const blockHint = (held, total) => isShared(held, total)
    ? `${shareLabel(held, total)}. Every prize on this ticket is banked at ${held}/${total} of the dividend.`
    : 'Full ticket (1/1). Prizes banked in full.';

  const renderBlocks = () => {
    blocksEl.innerHTML = blocks.map((b, i) => `
      <div class="block" data-block="${i}">
        <div class="head">
          <div class="ttl">Ticket ${i + 1}${blocks.length > 1 ? ` <span class="tag">${isShared(b.held, b.total) ? `${b.held}/${b.total} share` : 'full'}</span>` : ''}</div>
          ${blocks.length > 1 ? `<button type="button" class="btn small danger" data-remove-block="${i}">Remove</button>` : ''}
        </div>
        <input type="file" accept="image/*" capture="environment" multiple class="visually-hidden" data-scan-file aria-label="Scan ticket photos">
        <button type="button" class="btn small ghost" data-scan-btn style="margin:0 0 10px">${icon('camera')} Scan ticket photos</button>
        <p class="msg" data-scan-msg></p>
        <label>${esc(gameFor(selectedType()).label)} games, one per line <span class="hint">${lineHint(selectedType())}</span></label>
        <textarea data-games class="mono" rows="5" placeholder="${linePlaceholder(selectedType())}">${esc(b.text)}</textarea>
        <label>Share of this ticket <span class="hint">1 of 1 for our own ticket, 1 of 15 for a Lott syndicate share.</span></label>
        <div class="grid-2">
          <div><input data-held type="number" min="1" step="1" inputmode="numeric" value="${b.held}" aria-label="Shares held"></div>
          <div><input data-total type="number" min="1" step="1" inputmode="numeric" value="${b.total}" aria-label="Shares total"></div>
        </div>
        <p class="note" data-hint>${blockHint(b.held, b.total)}</p>
      </div>`).join('');

    blocksEl.querySelectorAll('.block').forEach((el) => {
      const held = el.querySelector('[data-held]');
      const total = el.querySelector('[data-total]');
      const hint = el.querySelector('[data-hint]');
      const refresh = () => { hint.textContent = blockHint(parseInt(held.value || '1', 10), parseInt(total.value || '1', 10)); };
      held.addEventListener('input', refresh);
      total.addEventListener('input', refresh);
      const fileInput = el.querySelector('[data-scan-file]');
      el.querySelector('[data-scan-btn]').addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', () => scanInto(el, Array.from(fileInput.files || [])).finally(() => { fileInput.value = ''; }));
    });
    blocksEl.querySelectorAll('[data-remove-block]').forEach((btn) => btn.addEventListener('click', async () => {
      syncBlocksFromDom();
      const i = parseInt(btn.dataset.removeBlock, 10);
      const n = blocks[i].text.split('\n').filter((l) => l.trim()).length;
      if (n && !(await confirmSheet(`Remove ticket ${i + 1}?`, `It has ${n} line${n === 1 ? '' : 's'} typed in. Nothing is saved until you tap Save ticket.`, { ok: 'Remove', danger: true }))) return;
      blocks.splice(i, 1);
      renderBlocks();
    }));
  };

  $('addTicketBtn').addEventListener('click', () => {
    syncBlocksFromDom();
    const first = blocks[0] || { held: 1, total: 1 };
    blocks.push(isShared(first.held, first.total) ? { text: '', held: 1, total: 1 } : { text: '', held: 1, total: 15 });
    renderBlocks();
    const last = blocksEl.querySelector('.block:last-child');
    last.scrollIntoView({ behavior: 'smooth', block: 'start' });
    last.querySelector('[data-games]').focus();
  });

  // Selected draw already has results? Then it's LAST week's ticket.
  const selectedDraw = () => draws.find((x) => x.draw.id === val('ticketDraw'));
  const drawHasResults = (d) => !!(d && d.result);
  const refreshDrawWarn = () => {
    const d = selectedDraw();
    const warn = $('drawWarn');
    if (!drawHasResults(d)) { warn.classList.add('hidden'); warn.innerHTML = ''; return; }
    const type = d.draw.game_type || 'powerball';
    const next = nextDrawDateIso(type);
    const exists = draws.some((x) => x.draw.draw_date === next && (x.draw.game_type || 'powerball') === type);
    warn.classList.remove('hidden');
    warn.innerHTML = `${esc(fmtDate(d.draw.draw_date))} already has results. This is last week's ticket. ` +
      (exists
        ? `For this week pick ${esc(fmtDate(next))} in the Draw list above.`
        : `For this week's ticket create the next draw first.<button type="button" class="btn small" id="createNextDrawBtn">Create ${esc(gameFor(type).label)} draw for ${esc(fmtDate(next))}</button>`);
    const btn = $('createNextDrawBtn');
    if (btn) onTap(btn, async () => {
      try {
        await api('/admin/draws', { method: 'POST', body: { draw_date: next, game_type: type } });
        render();
      } catch (e) { toast(e.message, { error: true }); }
    });
  };
  $('ticketDraw').addEventListener('change', (e) => {
    const d = draws.find((x) => x.draw.id === e.target.value);
    blocks = blocksFromDraw(d);
    renderBlocks();
    $('ticketCost').value = d && d.ticket ? (d.ticket.cost_cents / 100).toFixed(2) : '';
    refreshDrawWarn();
  });
  blocks = blocksFromDraw(activeDraw);
  renderBlocks();
  refreshDrawWarn();

  /** Saving onto a draw that has results needs an explicit confirm. */
  const confirmRewriteIfNeeded = async (body) => {
    const d = selectedDraw();
    if (!drawHasResults(d)) return body;
    const ok = await confirmSheet('Replace last week\'s ticket?',
      `${fmtDate(d.draw.draw_date)} already has results. You are about to replace last week's ticket, not add this week's.\n\nOnly go ahead if you are correcting last week's numbers. Otherwise go back and create the next draw.`,
      { ok: 'Replace it', cancel: 'Go back', danger: true });
    if (!ok) throw new Error("Not saved. Create the next draw for this week's ticket.");
    return { ...body, rewrite_history: true };
  };

  const showInvite = (out, name) => sheet({
    title: out.invite_email_sent ? 'Invite sent' : 'Send them this link',
    text: out.invite_email_sent
      ? `${esc(name)} has been emailed. Here is the set-password link too, in case it goes astray.`
      : 'Email delivery is not configured. Copy this set-password link and send it to them.',
    fields: [{ name: 'link', type: 'copy', label: 'Set-password link', value: out.invite_link }],
    ok: 'Done', cancel: null,
  });

  on('nmBtn', () => act('nmMsg',
    () => api('/admin/members', { method: 'POST', body: { name: val('nmName'), email: val('nmEmail') } }),
    (o) => `Member added. They can log in now with password "${o.default_password}".`));

  app.querySelectorAll('[data-invite-member]').forEach((btn) => onTap(btn, async () => {
    const m = data.members.find((x) => x.id === btn.dataset.inviteMember);
    try {
      const out = await api(`/admin/members/${m.id}/invite`, { method: 'POST' });
      await showInvite(out, m.name);
    } catch (e) { toast(e.message, { error: true }); }
  }));

  app.querySelectorAll('[data-edit-member]').forEach((btn) => onTap(btn, async () => {
    const m = data.members.find((x) => x.id === btn.dataset.editMember);
    const v = await sheet({
      title: 'Edit member',
      fields: [
        { name: 'name', label: 'Name', value: m.name, autocomplete: 'off' },
        { name: 'active', type: 'toggle', label: 'Active', hint: 'Charged weekly and emailed', value: m.is_active },
      ],
      ok: 'Save',
      validate: (x) => (x.name.trim() ? '' : 'Name can\'t be blank'),
    });
    if (v === null) return;
    try {
      await api(`/admin/members/${m.id}`, { method: 'PATCH', body: { name: v.name.trim(), is_active: v.active } });
      render();
    } catch (e) { toast(e.message, { error: true }); }
  }));

  app.querySelectorAll('[data-role-member]').forEach((btn) => onTap(btn, async () => {
    const m = data.members.find((x) => x.id === btn.dataset.roleMember);
    const makeAdmin = m.role !== 'admin';
    const ok = await confirmSheet(
      makeAdmin ? `Make ${m.name} an admin?` : `Remove ${m.name}'s admin access?`,
      makeAdmin
        ? 'They get the Admin screen: tickets, results, payments, members, everything you can do. They need to log out and back in for it to kick in.'
        : 'They go back to a normal member and lose the Admin screen on their next request.',
      { ok: makeAdmin ? 'Make admin' : 'Remove admin', danger: !makeAdmin });
    if (!ok) return;
    try {
      await api(`/admin/members/${m.id}`, { method: 'PATCH', body: { role: makeAdmin ? 'admin' : 'member' } });
      render();
    } catch (e) { toast(e.message, { error: true }); }
  }));

  $('ndGame').addEventListener('change', () => { $('ndDate').value = nextDrawDateIso(val('ndGame')); });
  on('ndBtn', () => act('ndMsg',
    () => api('/admin/draws', { method: 'POST', body: { draw_date: val('ndDate'), game_type: val('ndGame') } }),
    (o) => `${gameFor(o.draw?.game_type).label} draw created. It is now selected below, enter the ticket under it.`));

  // Results box follows the selected draw's game.
  const refreshResultsLabels = () => {
    const d = draws.find((x) => x.draw.id === val('resultsDraw'));
    const h = resultHint(d?.draw.game_type || 'powerball');
    $('resultsLabel').textContent = h.label;
    $('resultsHint').textContent = h.hint;
    $('resultsNumbers').placeholder = h.placeholder;
  };
  $('resultsDraw').addEventListener('change', refreshResultsLabels);
  refreshResultsLabels();

  // Scan ticket photos: downscale client-side, send to the server, PRE-FILL
  // the games editor. A scan never saves anything by itself. Each scan
  // appends (duplicate lines skipped).
  async function scanInto(blockEl, files) {
    if (!files.length) return;
    const btn = blockEl.querySelector('[data-scan-btn]');
    const ta = blockEl.querySelector('[data-games]');
    const msgEl = blockEl.querySelector('[data-scan-msg]');
    const say = (text, ok) => setMsg(msgEl, text, ok);
    btn.disabled = true;
    let added = 0;
    let skippedDup = 0;
    const notes = [];
    try {
      for (let i = 0; i < files.length; i++) {
        say(`Reading photo ${i + 1} of ${files.length}…`, true);
        const base64 = await photoToBase64(files[i]);
        const out = await api('/admin/tickets/scan', {
          method: 'POST',
          body: { image: base64, media_type: 'image/jpeg', game_type: selectedType() },
        });
        const existing = new Set(ta.value.split('\n').map((l) => l.trim()).filter(Boolean));
        for (const g of out.games) {
          const line = gameToLine(g);
          if (existing.has(line)) { skippedDup++; continue; }
          existing.add(line);
          ta.value = ta.value.trim() ? ta.value.trim() + '\n' + line : line;
          added++;
        }
        if (out.notes) notes.push(out.notes);
        if (out.rejected) notes.push(`${out.rejected} unreadable line(s) skipped`);
      }
      const total = ta.value.split('\n').filter((l) => l.trim()).length;
      const extras = [skippedDup ? `${skippedDup} duplicate(s) skipped` : '', ...notes].filter(Boolean).join(' · ');
      say(`Added ${added} game(s) from ${files.length} photo(s), ${total} on this ticket${extras ? ` (${extras})` : ''}. Check every number before publishing.`, true);
    } catch (e) {
      say(e.message, false);
    }
    btn.disabled = false;
  }

  const collectGames = () => {
    syncBlocksFromDom();
    const games = [];
    blocks.forEach((b, bi) => {
      const label = blocks.length > 1 ? `Ticket ${bi + 1}: ` : '';
      if (!(b.held >= 1 && b.total >= 1 && b.held <= b.total)) throw new Error(`${label}share must be like 1 of 15. Held can't exceed total.`);
      const lines = b.text.split('\n').map((l) => l.trim()).filter(Boolean);
      if (lines.length === 0) throw new Error(`${label}add at least one game line${blocks.length > 1 ? ', or remove the empty ticket' : ''}`);
      const type = selectedType();
      for (const l of lines) {
        if (parseShareHeader(l)) continue;
        const g = parseGameLine(l, { type });
        if (!g) {
          const gm = gameFor(type);
          throw new Error(hasPowerball(type)
            ? `${label}"${l}": each line is 7 mains (or 8 to 20 for a System entry) then the Powerball last`
            : `${label}"${l}": each ${gm.label} line is ${gm.mains} numbers from 1 to ${gm.max} (${gm.mains + 1} to ${gm.systemMax} for a System entry)`);
        }
        games.push({ ...g, shares_held: b.held, shares_total: b.total });
      }
    });
    if (games.length > 50) throw new Error(`${games.length} lines. The app takes up to 50 per draw.`);
    return games;
  };
  const ticketBody = () => {
    const games = collectGames();
    return {
      draw_id: val('ticketDraw'), cost_cents: dollars('ticketCost'), games,
      shares_held: blocks[0]?.held ?? 1, shares_total: blocks[0]?.total ?? 1,
    };
  };
  on('saveTicketBtn', () => act('ticketMsg',
    async () => api('/admin/tickets', { method: 'POST', body: await confirmRewriteIfNeeded(ticketBody()) }),
    (o) => `Saved ${o.games_saved} games${o.share_summary ? ` (${o.share_summary})` : ''}${o.edited_published ? ' (published ticket edit, audit logged)' : ''}` +
      (o.kitty_delta_cents ? `. Kitty ${o.kitty_delta_cents < 0 ? 'covers' : 'gets back'} ${money(Math.abs(o.kitty_delta_cents))} for the price change.` : '')));

  const publishEmailToggle = $('publishEmail');
  const relabelPublish = () => { $('publishTicketBtn').textContent = publishEmailToggle.checked ? 'Publish and email' : 'Publish (charge only)'; };
  publishEmailToggle.addEventListener('change', relabelPublish);
  relabelPublish();

  on('publishTicketBtn', () => act('ticketMsg',
    async () => {
      const body = await confirmRewriteIfNeeded(ticketBody());
      const n = body.games.length;
      const ok = await confirmSheet('Publish this ticket?',
        `${n} game${n === 1 ? '' : 's'} for ${fmtDate(selectedDraw()?.draw.draw_date)}. Each active member is charged ${money(data.settings.weekly_charge_cents)} once${publishEmailToggle.checked ? ' and emailed the ticket' : ''}.`,
        { ok: publishEmailToggle.checked ? 'Publish and email' : 'Publish' });
      if (!ok) throw new Error('Not published');
      const saved = await api('/admin/tickets', { method: 'POST', body });
      return api(`/admin/tickets/${saved.ticket_id}/publish`, { method: 'POST', body: { email: publishEmailToggle.checked } });
    },
    (o) => `Published. Charged ${o.charged} member(s), ${o.charge_skipped} already charged, ` +
      (o.email_held ? 'email held back: add the next ticket, save, then tap Email ticket now'
        : o.first_publish ? `emailed ${o.emailed}` : 'already emailed on first publish. Tap Email ticket now to send the updated ticket')));

  on('emailTicketBtn', () => act('ticketMsg',
    async () => {
      const d = selectedDraw();
      if (!d || !d.ticket) throw new Error('Save and publish the ticket first');
      const n = d.games.length;
      if (!(await confirmSheet('Email the ticket?', `This week's ticket (${n} game${n === 1 ? '' : 's'}, every block) goes to all members now.`, { ok: 'Send it' }))) throw new Error('Not sent');
      return api(`/admin/tickets/${d.ticket.id}/email`, { method: 'POST' });
    },
    (o) => `Emailed the ticket (${o.games} games) to ${o.emailed} member(s)`,
    { rerender: false }));

  on('resultsBtn', () => act('resultsMsg',
    async () => {
      const drawId = val('resultsDraw');
      const d = draws.find((x) => x.draw.id === drawId);
      const type = d?.draw.game_type || 'powerball';
      const parsed = parseResultLine(type, val('resultsNumbers'));
      if (!parsed) {
        const gm = gameFor(type);
        throw new Error(hasPowerball(type) ? 'Enter exactly 8 numbers: 7 winning numbers then the Powerball'
          : `Enter exactly ${gm.mains + gm.extra.count} numbers: ${gm.mains} winning numbers then the ${gm.extra.count} ${gm.extra.label} numbers`);
      }
      const divisions = parseDividends(val('resultsDividends'));
      if (divisions === null) throw new Error('Could not read the dividends. Paste the "Division 1 … $amount" list as shown on the Lott, or leave it blank.');
      if (d && d.result) {
        const ok = await confirmSheet('Overwrite the saved result?', `${fmtDate(d.draw.draw_date)} already has numbers entered. Saving again recomputes every match.`, { ok: 'Overwrite' });
        if (!ok) throw new Error('Not saved');
      }
      const out = await api('/admin/results', {
        method: 'POST',
        body: { draw_id: drawId, numbers: parsed.numbers, powerball: parsed.powerball, extras: parsed.extras, divisions },
      });
      const confirmed = new Set(out.confirmedGames || []);
      const unconfirmed = (out.winners || []).filter((w) => !confirmed.has(w.gameIndex));
      out.prompted = unconfirmed.length && d ? await promptWinnings(d.draw, unconfirmed, d.ticket) : null;
      return out;
    },
    (o) => {
      if (!o.hasWinner) return 'Results saved. Matching done, no winning line.';
      const parts = [];
      if (o.autoRecorded) parts.push(`${o.autoRecorded} line(s) banked at the official dividend`);
      if (o.prompted && o.prompted.banked) parts.push(`${o.prompted.banked} line(s) banked, ${money(o.prompted.totalCents)} to the kitty`);
      if (o.prompted && o.prompted.skipped.length) parts.push(`game ${o.prompted.skipped.join(', ')} still need an amount, see Confirm winnings`);
      return `Winner: ${(o.winners || []).length} winning line(s)${parts.length ? '. ' + parts.join(' · ') : ''}`;
    }));

  on('payBtn', () => act('payMsg',
    async () => {
      const m = data.members.find((x) => x.id === val('payMember'));
      const cents = dollars('payAmount');
      if (!(cents > 0)) throw new Error('Enter an amount above zero');
      const ok = await confirmSheet('Record this payment?', `${money(cents)} from ${m ? m.name : 'this member'}${val('payNote') ? ` (${val('payNote')})` : ''}. It credits their balance.`, { ok: 'Record it' });
      if (!ok) throw new Error('Not recorded');
      return api('/admin/payments', {
        method: 'POST',
        body: { member_id: val('payMember'), amount_cents: cents, note: val('payNote') },
      });
    },
    () => 'Payment recorded'));

  // Auto-fill Confirm winnings from detected winners + official dividends.
  const pendingWins = new Map();
  for (const d of draws) {
    if (!d.matching || !d.matching.hasWinner) continue;
    const confirmedIdx = new Set((d.winnings || []).map((w) => w.game_index));
    const estBy = new Map(((d.estimate && d.estimate.lines) || []).map((l) => [l.gameIndex, l.amountCents]));
    const pend = d.matching.winners
      .filter((w) => !confirmedIdx.has(w.gameIndex))
      .map((w) => {
        const g = (d.games || []).find((x) => x.game_index === w.gameIndex);
        const sh = gameShare(g || {}, d.ticket);
        return { gameIndex: w.gameIndex, division: w.division, amountCents: estBy.get(w.gameIndex) ?? null, shares_held: sh.held, shares_total: sh.total };
      });
    if (pend.length) pendingWins.set(d.draw.id, pend);
  }
  const winDrawSel = $('winDraw');
  const prefillWin = () => {
    const hint = $('winHint');
    const pend = pendingWins.get(winDrawSel.value) || [];
    const next = pend[0];
    if (!next) { hint.textContent = ''; return; }
    $('winDivision').value = next.division ?? '';
    $('winGame').value = next.gameIndex ?? '';
    $('winAmount').value = next.amountCents != null ? (next.amountCents / 100).toFixed(2) : '';
    hint.textContent = `${pend.length} unconfirmed winning line(s) detected. Pre-filled game ${next.gameIndex}, Div ${next.division}` +
      (next.amountCents != null ? ` at the official $${(next.amountCents / 100).toFixed(2)} dividend. Just hit Confirm.` : '. Enter the payout amount.');
  };
  winDrawSel.addEventListener('change', prefillWin);
  prefillWin();

  let lastWinningId = null;
  on('winBtn', () => act('winMsg',
    async () => {
      const out = await api('/admin/winnings', {
        method: 'POST',
        body: {
          draw_id: val('winDraw'),
          division: val('winDivision') ? parseInt(val('winDivision'), 10) : null,
          game_index: val('winGame') ? parseInt(val('winGame'), 10) : null,
          amount_cents: dollars('winAmount'),
          add_to_kitty: $('winToKitty').checked,
        },
      });
      lastWinningId = out.winning.id;
      $('announceBtn').disabled = false;
      const pend = pendingWins.get(val('winDraw'));
      if (pend) pend.shift();
      prefillWin();
      return out;
    },
    (o) => {
      const remaining = (pendingWins.get(val('winDraw')) || []).length;
      return `Winnings confirmed (${money(o.winning.amount_cents)})` +
        (remaining ? `. ${remaining} more line(s) pre-filled, confirm again.` : '. All lines done. You can announce below.');
    },
    { rerender: false }));

  on('winPromptBtn', () => act('winMsg',
    async () => {
      const drawId = val('winDraw');
      const pend = pendingWins.get(drawId) || [];
      const d = draws.find((x) => x.draw.id === drawId);
      if (!pend.length || !d) throw new Error('No winning lines are waiting for an amount on that draw');
      const out = await promptWinnings(d.draw, pend, d.ticket);
      pendingWins.set(drawId, pend.filter((p) => out.skipped.includes(p.gameIndex)));
      prefillWin();
      return out;
    },
    (o) => o.banked
      ? `Banked ${o.banked} line(s), ${money(o.totalCents)} to the kitty${o.skipped.length ? ` · game ${o.skipped.join(', ')} skipped` : ''}`
      : 'Nothing banked, all lines skipped'));

  on('announceBtn', () => act('winMsg',
    async () => {
      if (!(await confirmSheet('Announce the win?', 'Every member with emails on gets the win announcement now.', { ok: 'Announce' }))) throw new Error('Not announced');
      return api('/admin/winnings/announce', { method: 'POST', body: { winning_id: lastWinningId } });
    },
    (o) => `Announced to ${o.emailed} member(s)`));

  on('setBtn', () => act('setMsg',
    () => api('/admin/settings', {
      method: 'PATCH',
      body: {
        weekly_charge_cents: dollars('setWeekly'),
        charge_on_publish: $('setCharge').checked,
        owing_threshold_cents: dollars('setThreshold'),
        host_name: val('setHostName').trim(),
        host_title: val('setHostTitle').trim(),
        host_emoji: val('setHostEmoji').trim(),
      },
    }),
    () => 'Settings saved — emails now come from ' + val('setHostName').trim() + ' aka ' + val('setHostTitle').trim()));

  // Handover note: pre-written so the new host can send it in one tap.
  const HANDOVER = {
    subject: 'New boss in the burrow — The Winning Wombat has the tickets',
    message: [
      "G'day legends,",
      "Harley here — though from this week you can call me The Winning Wombat. 🏆",
      "The Lotto Lord has hung up his crown for a bit and gone on a well-earned breather, so he's handed me the keys to the syndicate. Same ticket, same kitty, same Thursday night dreams — just a new furry face running the show until he returns.",
      "Nothing changes for you: $25 a week keeps you in, the app still shows your balance and the numbers, and the weekly email now comes from yours truly. If you've got a hot set of numbers, a complaint, or a wombat joke, I'm your man.",
      "Pay up, stay in, and let's drag a Division 1 out of the burrow before the Lord gets back and takes the credit.",
      'Onwards,',
    ].join('\n\n'),
  };
  on('annHandoverBtn', () => {
    $('annSubject').value = HANDOVER.subject;
    $('annMessage').value = HANDOVER.message;
    $('annMessage').focus();
  });
  on('annSendBtn', () => act('annMsg',
    async () => {
      const subject = val('annSubject').trim();
      const message = val('annMessage').trim();
      if (!subject || !message) throw new Error('Add a subject and a message first');
      const n = data.members.filter((m) => m.is_active && m.notifications_enabled).length;
      if (!(await confirmSheet('Send to all members?', `"${subject}" goes to ${n} member${n === 1 ? '' : 's'} now, signed ${data.settings.host_name || 'Stu'} aka ${data.settings.host_title || 'Lotto Lord'}.`, { ok: 'Send it' }))) throw new Error('Not sent');
      return api('/admin/announce', { method: 'POST', body: { subject, message } });
    },
    (o) => `Sent to ${o.emailed} of ${o.recipients} member(s)`,
    { rerender: false }));

  on('remindersBtn', () => act('setMsg',
    async () => {
      if (!(await confirmSheet('Run reminders now?', 'Members at or below the threshold get the Friday reminder email. Anyone already reminded this week is skipped.', { ok: 'Send reminders' }))) throw new Error('Not sent');
      return api('/admin/reminders/run', { method: 'POST' });
    },
    (o) => `Reminders: ${o.eligible} eligible, ${o.sent} sent (already-reminded members skipped)`));

}
