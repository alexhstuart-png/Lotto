/* Work Lotto Syndicate — frontend app (vanilla JS, hash router).
   All data comes from /api/* Netlify Functions; this file holds no secrets
   and makes no direct Supabase/Resend calls. */

(() => {
  'use strict';

  const app = document.getElementById('app');
  const nav = document.getElementById('bottomNav');
  const navAdmin = document.getElementById('navAdmin');

  let me = null; // { id, name, email, role, notifications_enabled }

  // Admin screen sections are collapsed by default (long page on a phone);
  // which ones you have open is remembered on this device.
  const ADMIN_OPEN_KEY = 'lotto.adminOpen';
  const adminOpen = new Set();
  try { JSON.parse(localStorage.getItem(ADMIN_OPEN_KEY) || '[]').forEach((k) => adminOpen.add(k)); } catch { /* ignore */ }
  const rememberAdminOpen = () => {
    try { localStorage.setItem(ADMIN_OPEN_KEY, JSON.stringify([...adminOpen])); } catch { /* ignore */ }
  };
  // My Tickets: tickets sit under a header per draw day; which days you have
  // open is remembered on this device too.
  const MINE_OPEN_KEY = 'lotto.mineOpen';
  const mineOpen = new Set();
  try { JSON.parse(localStorage.getItem(MINE_OPEN_KEY) || '[]').forEach((k) => mineOpen.add(k)); } catch { /* ignore */ }
  const rememberMineOpen = () => {
    try { localStorage.setItem(MINE_OPEN_KEY, JSON.stringify([...mineOpen])); } catch { /* ignore */ }
  };

  // ---------- utilities ----------

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  const money = (cents) => {
    const sign = cents < 0 ? '-' : '';
    return sign + '$' + (Math.abs(cents) / 100).toLocaleString('en-AU', {
      minimumFractionDigits: 2, maximumFractionDigits: 2,
    });
  };

  // Compact money for tight spaces: whole dollars drop the cents ("-$25").
  const moneyShort = (cents) => {
    const sign = cents < 0 ? '-' : '';
    const abs = Math.abs(cents);
    return sign + '$' + (abs % 100 === 0 ? (abs / 100).toString() : (abs / 100).toFixed(2));
  };

  const fmtDate = (iso) => {
    if (!iso) return '';
    const d = new Date(iso + (iso.length === 10 ? 'T12:00:00' : ''));
    return d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  };

  /** ISO date of the next Thursday on or after today (draws are Thursdays). */
  const nextThursdayIso = (from = new Date()) => {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
    d.setDate(d.getDate() + ((4 - d.getDay() + 7) % 7));
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  async function api(path, opts = {}) {
    const res = await fetch('/api' + path, {
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      ...opts,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    let data = {};
    try { data = await res.json(); } catch { /* empty */ }
    if (res.status === 401 && path !== '/login') {
      me = null;
      route('#/login');
      throw new Error('Not authenticated');
    }
    if (!res.ok) {
      const e = new Error(data.error || 'Request failed');
      e.code = data.code || null;
      throw e;
    }
    return data;
  }

  const header = () => `
    <header class="app-header">
      <div class="brand display">Work Lotto Syndicate</div>
      <div class="tagline">Thursday Night Powerball</div>
    </header>`;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- login draw-reveal sequence ----------
  // Plays only after a successful login (never on navigation or refresh),
  // skipped entirely under prefers-reduced-motion, skippable with one tap,
  // total run under 4 seconds. Transform/opacity animations only.

  const reveal = { active: false, el: null, spinStart: 0, failsafe: 0 };

  // Glass-sphere lottery machine: glossy globe on a gold pedestal, wire loop
  // track behind, delivery chute with drawn balls, vivid 3D balls tumbling
  // inside. Pure SVG + CSS transform animations.
  const BALL_SHADES = {
    red:    ['#ff8a7e', '#e8402f', '#7e150b'],
    orange: ['#ffc072', '#f07f1f', '#8a3d05'],
    gold:   ['#ffe9a8', '#e9b93a', '#8a6410'],
    green:  ['#8ce8ac', '#2fae5f', '#0c5c2b'],
    blue:   ['#9ccdff', '#3f8fe8', '#123f7e'],
    purple: ['#c6adff', '#7a4fd0', '#3a1e78'],
    pink:   ['#ffb0dc', '#e0559f', '#7e1b52'],
    teal:   ['#9cf4e7', '#2fb9a5', '#0c5a4e'],
  };

  function glossBall(cx, cy, r, shade, num, cls = '') {
    const [, , dark] = BALL_SHADES[shade];
    return `<g class="${cls}">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#bg-${shade})"/>
      <ellipse cx="${cx - r * 0.36}" cy="${cy - r * 0.46}" rx="${r * 0.30}" ry="${r * 0.17}"
               fill="rgba(255,255,255,0.75)" transform="rotate(-28 ${cx - r * 0.36} ${cy - r * 0.46})"/>
      <circle cx="${cx}" cy="${cy}" r="${r * 0.52}" fill="#ffffff"/>
      <circle cx="${cx}" cy="${cy}" r="${r * 0.52}" fill="none" stroke="rgba(0,0,0,0.10)"/>
      <text x="${cx}" y="${cy}" font-family="Anton, Arial Black, sans-serif" font-size="${r * 0.66}"
            fill="${dark}" text-anchor="middle" dominant-baseline="central">${num}</text>
    </g>`;
  }

  function drumMarkup() {
    const defs = Object.entries(BALL_SHADES).map(([k, [light, mid, dark]]) => `
      <radialGradient id="bg-${k}" cx="35%" cy="28%" r="80%">
        <stop offset="0%" stop-color="${light}"/>
        <stop offset="55%" stop-color="${mid}"/>
        <stop offset="100%" stop-color="${dark}"/>
      </radialGradient>`).join('');

    const insideBalls = [
      [128, 88, 15, 'red', 7], [190, 84, 14, 'blue', 23], [160, 122, 16, 'gold', 31],
      [126, 128, 14, 'green', 12], [196, 124, 13, 'purple', 4], [160, 68, 13, 'pink', 17],
      [140, 150, 14, 'orange', 28], [184, 150, 13, 'teal', 9],
    ].map((b, i) => glossBall(b[0], b[1], b[2], b[3], b[4], `drum-ball b${i}`)).join('');

    const chuteBalls = [
      [44, 199, 14, 'orange', 12], [80, 189, 14, 'purple', 5], [114, 179, 14, 'teal', 34],
    ].map((b, i) => glossBall(b[0], b[1], b[2], b[3], b[4], `chute-ball c${i}`)).join('');

    const sparks = Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const d = 90 + Math.random() * 80;
      return `<span class="spark" style="--dx:${Math.round(Math.cos(a) * d)}px;--dy:${Math.round(Math.sin(a) * d)}px"></span>`;
    }).join('');

    return `
      <div class="reveal-inner">
        <div class="drum-wrap">
          <svg viewBox="0 0 320 250" aria-hidden="true">
            <defs>
              ${defs}
              <radialGradient id="glassGrad" cx="38%" cy="30%" r="85%">
                <stop offset="0%" stop-color="rgba(255,255,255,0.16)"/>
                <stop offset="60%" stop-color="rgba(255,255,255,0.06)"/>
                <stop offset="100%" stop-color="rgba(255,255,255,0.02)"/>
              </radialGradient>
              <linearGradient id="rimGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#f6dd96"/>
                <stop offset="50%" stop-color="#e9c46a"/>
                <stop offset="100%" stop-color="#a8841c"/>
              </linearGradient>
              <linearGradient id="tubeGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stop-color="rgba(255,255,255,0.04)"/>
                <stop offset="50%" stop-color="rgba(255,255,255,0.20)"/>
                <stop offset="100%" stop-color="rgba(255,255,255,0.04)"/>
              </linearGradient>
              <linearGradient id="pedGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#e9c46a"/>
                <stop offset="100%" stop-color="#7c6115"/>
              </linearGradient>
              <radialGradient id="specGrad" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="rgba(255,255,255,0.55)"/>
                <stop offset="100%" stop-color="rgba(255,255,255,0)"/>
              </radialGradient>
            </defs>

            <!-- wire loop track behind the globe -->
            <circle cx="215" cy="98" r="100" fill="none" stroke="rgba(233,196,106,0.30)" stroke-width="9"/>
            <circle cx="215" cy="98" r="100" fill="none" stroke="rgba(255,255,255,0.10)" stroke-width="3"/>
            <circle cx="215" cy="98" r="112" fill="none" stroke="rgba(233,196,106,0.16)" stroke-width="6"/>

            <!-- ground shadow + pedestal -->
            <ellipse cx="160" cy="226" rx="72" ry="9" fill="rgba(0,0,0,0.40)"/>
            <rect x="142" y="178" width="36" height="30" rx="7" fill="url(#pedGrad)"/>
            <ellipse cx="160" cy="212" rx="48" ry="11" fill="url(#pedGrad)"/>
            <ellipse cx="160" cy="209" rx="48" ry="10" fill="#3a2e08"/>
            <ellipse cx="160" cy="208" rx="44" ry="8" fill="url(#pedGrad)"/>

            <!-- glass sphere (back) -->
            <circle cx="160" cy="105" r="80" fill="url(#glassGrad)"/>
            <rect x="152" y="30" width="16" height="150" rx="8" fill="url(#tubeGrad)"/>

            <!-- tumbling balls -->
            <g class="drum-accel">
              <g class="drum-spin">
                <circle cx="160" cy="105" r="62" fill="none"/>
                ${insideBalls}
              </g>
            </g>

            <!-- glass sphere (front): rim, inner line, speculars, top cap -->
            <circle cx="160" cy="105" r="80" fill="none" stroke="url(#rimGrad)" stroke-width="6"/>
            <circle cx="160" cy="105" r="73" fill="none" stroke="rgba(255,255,255,0.10)" stroke-width="2"/>
            <ellipse cx="128" cy="60" rx="36" ry="20" fill="url(#specGrad)"
                     transform="rotate(-30 128 60)"/>
            <ellipse cx="196" cy="152" rx="20" ry="10" fill="url(#specGrad)" opacity="0.5"
                     transform="rotate(-30 196 152)"/>
            <rect x="146" y="16" width="28" height="14" rx="5" fill="url(#rimGrad)"/>

            <!-- delivery chute with drawn balls -->
            <path d="M12 214 L140 174" stroke="url(#rimGrad)" stroke-width="5" stroke-linecap="round"/>
            ${chuteBalls}
            <path d="M12 228 L146 186" stroke="url(#rimGrad)" stroke-width="5" stroke-linecap="round"/>
          </svg>
        </div>
        <div class="reveal-stage"></div>
      </div>
      <div class="reveal-flash"></div>
      ${sparks}`;
  }

  function startReveal() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (reveal.active) return;
    const el = document.createElement('div');
    el.className = 'reveal-overlay';
    el.innerHTML = drumMarkup();
    document.body.appendChild(el);
    reveal.active = true;
    reveal.el = el;
    reveal.spinStart = Date.now();
    el.addEventListener('pointerdown', endReveal); // single tap anywhere skips
    reveal.failsafe = setTimeout(endReveal, 8000); // never trap the user
  }

  function endReveal() {
    if (!reveal.active) return;
    reveal.active = false;
    clearTimeout(reveal.failsafe);
    const el = reveal.el;
    reveal.el = null;
    el.classList.add('reveal-fade');
    setTimeout(() => el.remove(), 320);
  }

  /** Burst the drum and fly this week's numbers (or the kitty) in. */
  async function revealSequence(homeData) {
    if (!reveal.active) return;
    const el = reveal.el;
    // Let the drum spin ~2s total, counting from login.
    await sleep(Math.max(0, reveal.spinStart + 2000 - Date.now()));
    if (!reveal.active) return;
    el.classList.add('burst');
    await sleep(280);
    if (!reveal.active) return;

    const stage = el.querySelector('.reveal-stage');
    const d = homeData.current;
    let holdMs;
    if (d && d.ticket && d.games.length) {
      const matchById = new Map();
      if (d.matching) for (const m of d.matching.matches) matchById.set(m.gameIndex, m);
      const lines = d.games.map((g, i) => {
        const line = gameLine(g, matchById.get(g.game_index) || null);
        return line.replace('class="game-line"', `class="game-line" style="animation-delay:${i * 60}ms"`);
      }).join('');
      stage.innerHTML = `<div class="reveal-title display">This week's numbers</div>${lines}`;
      holdMs = d.games.length * 60 + 420;
    } else {
      stage.innerHTML = `<div class="reveal-kitty">
        <div class="label">In the kitty</div>
        <div class="figure">${money(homeData.kitty_cents)}</div>
      </div>`;
      holdMs = 900;
    }
    el.classList.add('show-numbers');
    await sleep(holdMs);
    endReveal();
  }

  // ---------- shared render pieces ----------

  const STATUS_LABELS = {
    upcoming: ['Upcoming', 'draft'],
    waiting_results: ['Waiting for Results', 'waiting'],
    results_pending_failed: ['Results pending', 'failed'],
    results_available: ['Results Available', 'results'],
    checked: ['Checked', 'results'],
    winner: ['Winner!', 'winner'],
  };

  // What each Powerball division needs — shown when asking for prize amounts.
  const DIVISION_RULES = {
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

  /** "Full ticket (1/1)" by default, "1/15 share (6.7%)" once a share is set. */
  const shareLabel = (held, total) => {
    if (!total || total <= 1 || held === total) return 'Full ticket (1/1)';
    const pct = (held / total) * 100;
    return `${held}/${total} share (${Number.isInteger(pct) ? pct : pct.toFixed(1)}%)`;
  };
  const isShared = (held, total) => !!total && total > 1 && held !== total;
  /** Short form for line groups: "Full" or "1/15 share". */
  const shareShort = (held, total) => (isShared(held, total) ? `${held}/${total} share` : 'Full');
  /** A game's own share, falling back to the ticket's. */
  const gameShare = (g, ticket) => ({
    held: g.shares_held ?? ticket?.shares_held ?? 1, total: g.shares_total ?? ticket?.shares_total ?? 1,
  });
  /** Count lines per share on a ticket: [{held,total,count}] in ticket order. */
  const shareGroups = (games, ticket) => {
    const out = [];
    for (const g of games || []) {
      const sh = gameShare(g, ticket);
      const last = out[out.length - 1];
      if (last && last.held === sh.held && last.total === sh.total) last.count++;
      else out.push({ ...sh, count: 1 });
    }
    return out;
  };
  const sharesVary = (games, ticket) => {
    const gs = shareGroups(games, ticket);
    return gs.length > 1 && new Set(gs.map((g) => `${g.held}/${g.total}`)).size > 1;
  };
  /** Our part of an amount under a share, rounded to the cent. */
  const applyShare = (cents, held, total) => (!total || total <= 1 ? cents : Math.round((cents * held) / total));

  /** Small line under the kitty figure: what it's made of. */
  const kittyBreakdown = (data) => data.members_credit_cents == null ? '' :
    `<div class="sub">${money(data.members_credit_cents)} members' prepaid · ${money(data.surplus_cents)} winnings &amp; surplus</div>`;

  const statusChip = (status) => {
    const [label, cls] = STATUS_LABELS[status] || [status, ''];
    return `<span class="chip ${cls}">${esc(label)}</span>`;
  };

  /** One game line: balls with green matched mains / gold matched powerball. */
  function gameLine(game, match, { mini = false } = {}) {
    const matched = new Set(match ? match.matchedNumbers : []);
    const balls = game.numbers.map((n) =>
      `<span class="ball${matched.has(n) ? ' matched' : ''}">${n}</span>`
    ).join('');
    const pb = game.powerhit
      ? `<span class="ball pb ph${match && match.powerballMatched ? ' matched' : ''}">PH</span>`
      : `<span class="ball pb${match && match.powerballMatched ? ' matched' : ''}">${game.powerball}</span>`;
    const count = match
      ? `<span class="match-count${match.matchCount >= 3 || match.isWinner ? ' hot' : ''}">${match.matchCount}${match.powerballMatched ? '+PB' : ''}</span>`
      : '';
    const sys = game.numbers.length > 7 ? ' sys' : ''; // System entry: smaller balls to fit
    return `<div class="game-line${sys}${mini ? ' mini' : ''}">
      <span class="gnum">${game.numbers.length > 7 ? 'S' + game.numbers.length : 'G' + game.game_index}</span>${balls}${pb}${count}
    </div>`;
  }

  function officialStrip(result) {
    if (!result) return '';
    const balls = result.numbers.map((n) => `<span class="ball">${n}</span>`).join('');
    return `<div class="official-strip">
      <span class="lbl">Official numbers${result.source === 'manual' ? ' (entered by admin)' : ''}</span>
      ${balls}<span class="ball pb">${result.powerball}</span>
    </div>`;
  }

  function winnerCallouts(detail) {
    if (!detail || !detail.matching || !detail.matching.hasWinner) return '';
    const estByGame = new Map();
    if (detail.estimate) for (const l of detail.estimate.lines) estByGame.set(l.gameIndex, l.amountCents);
    const winnings = detail.winnings || [];
    const callouts = detail.matching.winners.map((w) => {
      const confirmed = winnings.find((x) => x.game_index === w.gameIndex);
      const est = estByGame.get(w.gameIndex);
      const detailTxt = confirmed
        ? `${money(confirmed.amount_cents)}${confirmed.added_to_kitty ? ' — added to kitty' : ''}`
        : est != null
          ? `Est. ${money(est)} (official Div ${w.division} dividend)`
          : 'Prize TBC — dividend not published yet';
      return `<div class="winner-callout">
        <span class="trophy">🏆</span>
        <div>
          <div class="win-title">Winner — Game ${w.gameIndex}${w.division ? ` · Division ${w.division}` : ''}</div>
          <div class="win-detail">${w.matchCount} numbers${w.powerballMatched ? ' + Powerball' : ''} · ${esc(detailTxt)}</div>
        </div>
      </div>`;
    }).join('');

    // Headline total for the draw: recorded winnings first, plus official-
    // dividend estimates for any winning line not yet recorded.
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
    const lineCount = detail.matching.winners.length;
    let banner = '';
    if (totalCents > 0 || pendingUnknown) {
      const isEstimate = confirmedCents === 0;
      const sub = confirmedCents > 0
        ? `${lineCount} winning line${lineCount > 1 ? 's' : ''} · ${money(confirmedCents)} banked to the kitty` +
          (pendingEstCents > 0 ? ` · ${money(pendingEstCents)} est. pending` : '') +
          (pendingUnknown ? ' · more TBC' : '')
        : totalCents > 0
          ? `${lineCount} winning line${lineCount > 1 ? 's' : ''} · from the draw's official dividends${pendingUnknown ? ' · more TBC' : ''}`
          : `${lineCount} winning line${lineCount > 1 ? 's' : ''} · dividends not published yet`;
      banner = `<div class="win-banner">
        <div class="win-banner-label">${isEstimate ? 'Estimated win' : 'We won'}</div>
        <div class="win-banner-amount">${totalCents > 0 ? money(totalCents) + (pendingUnknown ? '+' : '') : 'TBC'}</div>
        <div class="win-banner-sub">${esc(sub)}</div>
      </div>`;
    }
    return banner + callouts;
  }

  /** The gold perforated ticket stub with all games. */
  function ticketStub(detail) {
    if (!detail || !detail.ticket) {
      return `<div class="card"><h2>This week's ticket</h2>
        <p style="color:var(--muted)">No ticket yet — check back once it's published.</p></div>`;
    }
    const matchById = new Map();
    if (detail.matching) for (const m of detail.matching.matches) matchById.set(m.gameIndex, m);
    const mixed = sharesVary(detail.games, detail.ticket);
    let lastShare = null;
    let blockNo = 0;
    const lines = detail.games.map((g) => {
      const sh = gameShare(g, detail.ticket);
      const key = `${sh.held}/${sh.total}`;
      const divider = mixed && key !== lastShare
        ? `<div class="share-divider">Ticket ${++blockNo} — ${isShared(sh.held, sh.total) ? `${sh.held}/${sh.total} syndicate share` : 'Full ticket'}</div>` : '';
      lastShare = key;
      return divider + gameLine(g, matchById.get(g.game_index) || null);
    }).join('');
    const groups = shareGroups(detail.games, detail.ticket);
    const headShare = mixed ? 'Mixed shares' : shareLabel(groups[0]?.held ?? detail.ticket.shares_held, groups[0]?.total ?? detail.ticket.shares_total);
    const footShare = mixed
      ? groups.map((g) => `${shareShort(g.held, g.total)} × ${g.count}`).join(' · ')
      : (isShared(groups[0]?.held ?? 1, groups[0]?.total ?? 1) ? `Syndicate ticket — ${groups[0].held} of ${groups[0].total} shares` : 'Full ticket — all ours');
    return `
      ${winnerCallouts(detail)}
      <div class="ticket-stub">
        <div class="stub-head">
          <div>
            <div class="stub-title">Powerball</div>
            <div class="stub-sub">${esc(fmtDate(detail.draw.draw_date))}</div>
          </div>
          <div style="text-align:right">
            <div class="stub-sub">${detail.games.length} games</div>
            <div class="stub-sub">${money(detail.ticket.cost_cents)}</div>
            <div class="stub-sub stub-share">${headShare}</div>
          </div>
        </div>
        ${lines}
        <div class="stub-meta">
          <span>${footShare}${detail.draw.draw_number ? ' · Draw #' + detail.draw.draw_number : ''}</span>
          <span>Good luck!</span>
        </div>
      </div>`;
  }

  // ---------- router ----------

  const views = {};

  function route(hash) {
    if (hash) location.hash = hash;
  }

  async function render() {
    const hash = location.hash || '#/home';
    const name = hash.replace('#/', '').split('?')[0] || 'home';

    const publicViews = ['login', 'set-password'];
    if (!me && !publicViews.includes(name)) {
      try {
        const data = await api('/me');
        me = data.member;
      } catch {
        return; // api() already routed to #/login
      }
    }
    if ((name === 'admin' || name === 'mine') && (!me || me.role !== 'admin')) return route('#/home');

    nav.classList.toggle('hidden', publicViews.includes(name));
    navAdmin.classList.toggle('hidden', !me || me.role !== 'admin');
    document.getElementById('navMine').classList.toggle('hidden', !me || me.role !== 'admin');
    nav.querySelectorAll('a').forEach((a) =>
      a.classList.toggle('active', a.dataset.view === name)
    );

    const view = views[name] || views.home;
    app.innerHTML = header() + `<p style="color:var(--muted);text-align:center">Loading…</p>`;
    try {
      await view();
    } catch (e) {
      endReveal(); // never leave the reveal overlay up over an error
      if (e.message !== 'Not authenticated') {
        app.innerHTML = header() + `<div class="card"><p class="form-msg error">${esc(e.message)}</p></div>`;
      }
    }
    window.scrollTo(0, 0);
  }

  window.addEventListener('hashchange', render);

  // ---------- views ----------

  views.login = async () => {
    me = null;
    app.innerHTML = `
      <div class="login-wrap">
        ${header()}
        <div class="card login-card">
          <label>Email</label>
          <input id="loginEmail" type="email" autocomplete="email" inputmode="email">
          <label>Password</label>
          <input id="loginPassword" type="password" autocomplete="current-password">
          <div class="form-msg error" id="loginMsg"></div>
          <button class="btn" id="loginBtn">Log In</button>
        </div>
      </div>`;
    const submit = async () => {
      const btn = document.getElementById('loginBtn');
      const msg = document.getElementById('loginMsg');
      btn.disabled = true; msg.textContent = '';
      try {
        const data = await api('/login', {
          method: 'POST',
          body: {
            email: document.getElementById('loginEmail').value.trim(),
            password: document.getElementById('loginPassword').value,
          },
        });
        me = data.member;
        startReveal(); // draw-reveal plays on login only
        route('#/home');
      } catch (e) {
        msg.textContent = e.message;
        btn.disabled = false;
      }
    };
    document.getElementById('loginBtn').addEventListener('click', submit);
    app.querySelectorAll('input').forEach((i) =>
      i.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); })
    );
  };

  views['set-password'] = async () => {
    const query = new URLSearchParams((location.hash.split('?')[1] || ''));
    const email = query.get('email') || '';
    const token = query.get('token') || '';
    app.innerHTML = `
      <div class="login-wrap">
        ${header()}
        <div class="card login-card">
          <h2>Set your password</h2>
          <p style="color:var(--muted);font-size:14px">for <strong>${esc(email)}</strong></p>
          <label>New password (8+ characters)</label>
          <input id="spPass" type="password" autocomplete="new-password">
          <label>Confirm password</label>
          <input id="spPass2" type="password" autocomplete="new-password">
          <div class="form-msg error" id="spMsg"></div>
          <button class="btn" id="spBtn">Save password</button>
        </div>
      </div>`;
    document.getElementById('spBtn').addEventListener('click', async () => {
      const msg = document.getElementById('spMsg');
      const p1 = document.getElementById('spPass').value;
      const p2 = document.getElementById('spPass2').value;
      msg.textContent = '';
      if (p1.length < 8) { msg.textContent = 'Password must be at least 8 characters'; return; }
      if (p1 !== p2) { msg.textContent = "Passwords don't match"; return; }
      try {
        await api('/set-password', { method: 'POST', body: { email, token, password: p1 } });
        app.querySelector('.login-card').innerHTML = `
          <h2>Password set 🎉</h2>
          <p style="color:var(--muted)">You're all set — log in with your email and new password.</p>
          <button class="btn" onclick="location.hash='#/login'">Go to login</button>`;
      } catch (e) { msg.textContent = e.message; }
    });
  };

  // Prepay model: members top up in advance and never go negative. Red means
  // "$25 or less left — one draw of credit, top up now".
  const LOW_BALANCE_CENTS = 2500;

  views.home = async () => {
    const data = await api('/home');
    if (reveal.active) revealSequence(data); // continues on top while home renders below
    const d = data.current;
    const balCls = data.balance_cents <= LOW_BALANCE_CENTS ? 'owing' : 'credit';
    app.innerHTML = header() + `
      <div class="stat-row">
        <div class="stat">
          <div class="label">Kitty</div>
          <div class="value">${money(data.kitty_cents)}</div>
        </div>
        <div class="stat">
          <div class="label">My balance</div>
          <div class="value ${balCls}">${money(data.balance_cents)}</div>
        </div>
      </div>
      <p class="kitty-note">Kitty is all syndicate money held: ${money(data.members_credit_cents)} members' prepaid + ${money(data.surplus_cents)} winnings &amp; surplus.</p>
      ${data.balance_cents <= LOW_BALANCE_CENTS ? `<div class="card" style="border-color:rgba(231,111,81,0.5)">
        <p style="margin:0;color:var(--red);font-weight:600">Your balance is ${money(data.balance_cents)} — top up before Thursday to stay in the draw. Weekly ticket is ${money(data.weekly_charge_cents)}.</p>
      </div>` : ''}
      ${(data.members || []).length ? `
      <div class="card">
        <h2>The Syndicate</h2>
        <div class="member-grid">
          ${data.members.map((m) => `
            <div class="member-box ${m.balance_cents <= LOW_BALANCE_CENTS ? 'danger' : ''}">
              <div class="mb-name">${esc(m.name)}</div>
              <div class="mb-balance">${moneyShort(m.balance_cents)}</div>
            </div>`).join('')}
        </div>
        <div class="member-total">Everyone's money in = <strong>${money(data.members.reduce((s, m) => s + m.balance_cents, 0))}</strong></div>
      </div>` : ''}
      ${d ? `
        <div class="card">
          <h2>This week <span style="float:right">${statusChip(d.draw.status)}</span></h2>
          ${officialStrip(d.result)}
        </div>
        ${ticketStub(d)}
      ` : `<div class="card"><p style="color:var(--muted)">No draws yet.</p></div>`}`;
  };

  views.ticket = async () => {
    const data = await api('/home');
    const d = data.current;
    if (!d) {
      app.innerHTML = header() + `<div class="card"><p style="color:var(--muted)">No draws yet.</p></div>`;
      return;
    }
    app.innerHTML = header() + `
      <div class="card">
        <h2>${esc(fmtDate(d.draw.draw_date))} <span style="float:right">${statusChip(d.draw.status)}</span></h2>
        ${d.result ? officialStrip(d.result) : '<p style="color:var(--muted);margin:0">Results go up once the admin enters the winning numbers after the draw — your balls light up automatically.</p>'}
      </div>
      ${ticketStub(d)}
      ${d.ticket && d.ticket.published_at ? `<p style="color:var(--muted);font-size:12px;text-align:center">Published ${new Date(d.ticket.published_at).toLocaleString('en-AU')}</p>` : ''}`;
  };

  views.history = async () => {
    const data = await api('/history');
    const rows = data.draws.map((d) => {
      const result = d.result
        ? `<div class="mini-balls">${d.result.numbers.map((n) => `<span class="ball">${n}</span>`).join('')}<span class="ball pb">${d.result.powerball}</span></div>`
        : '';
      const winnings = (d.winnings || []).reduce((s, w) => s + w.amount_cents, 0);
      const bestMatch = d.matching
        ? Math.max(0, ...d.matching.matches.map((m) => m.matchCount))
        : null;
      return `<div class="card">
        <div class="list-row" style="border:none;padding:0">
          <div>
            <div class="primary">${esc(fmtDate(d.draw.draw_date))}</div>
            <div class="secondary">
              ${d.ticket ? `${d.games.length} games · ${money(d.ticket.cost_cents)}` : 'No ticket'}
              ${bestMatch !== null ? ` · best line ${bestMatch}` : ''}
              ${winnings > 0 ? ` · won ${money(winnings)}` : ''}
            </div>
          </div>
          ${statusChip(d.draw.status)}
        </div>
        ${result}
        ${winnerCallouts(d)}
      </div>`;
    }).join('');
    app.innerHTML = header() + (rows || `<div class="card"><p style="color:var(--muted)">No draw history yet.</p></div>`);
  };

  views.account = async () => {
    const data = await api('/account');
    const balCls = data.balance_cents <= LOW_BALANCE_CENTS ? 'owing' : 'credit';
    const txns = data.transactions.map((t) => {
      const labels = {
        weekly_charge: 'Weekly ticket charge',
        payment: 'Payment',
        adjustment: 'Adjustment',
        winnings_credit: 'Winnings credit',
      };
      return `<div class="list-row">
        <div>
          <div class="primary">${esc(labels[t.type] || t.type)}</div>
          <div class="secondary">${esc(t.note || '')} · ${new Date(t.created_at).toLocaleDateString('en-AU')}</div>
        </div>
        <span class="amount ${t.amount_cents < 0 ? 'owing' : 'credit'}">${money(t.amount_cents)}</span>
      </div>`;
    }).join('');
    app.innerHTML = header() + `
      <div class="stat">
        <div class="label">My balance</div>
        <div class="value ${balCls}">${money(data.balance_cents)}</div>
      </div>
      <div class="card">
        <div class="list-row" style="border:none;padding:0">
          <div>
            <div class="primary">${esc(data.member.name)}</div>
            <div class="secondary">${esc(data.member.email)}</div>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="list-row" style="border:none;padding:0">
          <div>
            <div class="primary">Email notifications</div>
            <div class="secondary">Ticket confirmations, reminders, win announcements</div>
          </div>
          <span class="toggle">
            <input type="checkbox" id="notifToggle" ${data.member.notifications_enabled ? 'checked' : ''}>
            <span class="track"></span>
          </span>
        </div>
      </div>
      <div class="card">
        <h2>Transactions</h2>
        ${txns || '<p style="color:var(--muted)">No transactions yet.</p>'}
      </div>
      <button class="btn secondary" id="logoutBtn">Log out</button>`;
    document.getElementById('notifToggle').addEventListener('change', async (e) => {
      try {
        await api('/account/notifications', { method: 'POST', body: { enabled: e.target.checked } });
      } catch { e.target.checked = !e.target.checked; }
    });
    document.getElementById('logoutBtn').addEventListener('click', async () => {
      await api('/logout', { method: 'POST' });
      me = null;
      route('#/login');
    });
  };

  // ---------- My Tickets (admin's personal tracker) ----------

  // Games without a Powerball: Set for Life (7 numbers, 2 bonus) and
  // Saturday Lotto (6 numbers, 2 supplementaries). Per game type: how many
  // numbers a standard game has, the system-entry ceiling, the number range,
  // and the result's extra balls (bonus/supplementary).
  const PLAIN_GAMES = {
    setforlife: { std: 7, max: 15, top: 44, extras: 2, extraKey: 'bonus', matchedExtra: 'matchedBonus', extraCount: 'bonusCount', tag: '+B',
      label: '💠 Set for Life', lineHelp: 'Each line: 7 numbers 1-44 (8-15 for a system entry)',
      resultHelp: 'Enter the 7 winning numbers then the 2 bonus numbers (9 numbers total):' },
    saturday: { std: 6, max: 20, top: 45, extras: 2, extraKey: 'supps', matchedExtra: 'matchedSupps', extraCount: 'suppCount', tag: '+S',
      label: '🟡 Saturday Lotto', lineHelp: 'Each line: 6 numbers 1-45 (7-20 for a system entry)',
      resultHelp: 'Enter the 6 winning numbers then the 2 supplementary numbers (8 numbers total):' },
    medley: { std: 6, max: 20, top: 45, extras: 2, extraKey: 'supps', matchedExtra: 'matchedSupps', extraCount: 'suppCount', tag: '+S',
      label: '💰 Millionaire Medley', lineHelp: 'Each line: 6 numbers 1-45 (7-20 for a system entry)',
      resultHelp: 'Enter the 6 winning numbers then the 2 supplementary numbers (8 numbers total):' },
    ozlotto: { std: 7, max: 20, top: 47, extras: 3, extraKey: 'supps', matchedExtra: 'matchedSupps', extraCount: 'suppCount', tag: '+S',
      label: '🟣 Oz Lotto', lineHelp: 'Each line: 7 numbers 1-47 (8-20 for a system entry)',
      resultHelp: 'Enter the 7 winning numbers then the 3 supplementary numbers (10 numbers total):' },
  };

  // Line for a game without a Powerball: green = matched winning number,
  // gold = matched bonus / supplementary.
  function plainGameLine(game, match, idx, cfg) {
    const won = new Set(match ? match.matchedNumbers : []);
    const extra = new Set(match ? match[cfg.matchedExtra] || [] : []);
    const balls = game.numbers.map((n) =>
      `<span class="ball${won.has(n) ? ' matched' : extra.has(n) ? ' pb matched' : ''}">${n}</span>`
    ).join('');
    const count = match
      ? `<span class="match-count${match.isWinner ? ' hot' : ''}">${match.matchCount}${match[cfg.extraCount] ? cfg.tag : ''}</span>`
      : '';
    const sys = game.numbers.length > cfg.std ? ' sys' : '';
    return `<div class="game-line${sys}">
      <span class="gnum">${game.numbers.length > cfg.std ? 'S' + game.numbers.length : 'G' + idx}</span>${balls}${count}
    </div>`;
  }

  function parsePlainLine(line, cfg) {
    const nums = line.trim().split(/[\s,:+]+/).filter(Boolean).map(Number);
    if (nums.some((n) => !Number.isInteger(n))) return null;
    if (nums.length < cfg.std || nums.length > cfg.max) return null;
    return { numbers: nums };
  }

  views.mine = async () => {
    const data = await api('/admin/personal');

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
        <div class="official-strip">
          <span class="lbl">Result${t.result_date ? ' — ' + esc(fmtDate(t.result_date)) : ''}</span>
          ${t.result.numbers.map((n) => `<span class="ball">${n}</span>`).join('')}
          ${cfg
            ? (t.result[cfg.extraKey] || []).map((n) => `<span class="ball pb">${n}</span>`).join('')
            : `<span class="ball pb">${t.result.powerball}</span>`}
        </div>` : '';
      const statusChipHtml = !t.result
        ? '<span class="chip waiting">No result yet</span>'
        : m && m.hasWinner
          ? `<span class="chip winner">Div ${m.bestDivision}!</span>`
          : '<span class="chip results">Checked — no win</span>';
      const estRow = (t.winnings_cents || 0) > 0
        ? `<p style="color:var(--gold);font-weight:700;margin:6px 0 0">💰 Winnings: ${money(t.winnings_cents)}${m && m.estimate && !m.estimate.allKnown ? '+' : ''} <span style="color:var(--muted);font-weight:400;font-size:12px">(official dividends)</span></p>`
        : m && m.hasWinner
          ? '<p style="color:var(--gold);font-weight:700;margin:6px 0 0">🏆 Winner — dividend not published yet</p>'
          : '';
      return `<div class="card">
        <div class="list-row" style="border:none;padding:0 0 6px">
          <div>
            <div class="primary">${cfg ? cfg.label : '🎱 Powerball'} ${t.note ? '· ' + esc(t.note) : ''}</div>
            <div class="secondary">${t.draw_date ? esc(fmtDate(t.draw_date)) : ''} · ${t.games.length} game(s) · ${shareLabel(t.shares_held ?? 1, t.shares_total ?? 1)}</div>
          </div>
          ${statusChipHtml}
        </div>
        ${resultStrip}
        ${estRow}
        ${lines}
        <div class="pill-btns" style="margin-top:8px">
          <button class="btn small" data-presult="${t.id}" data-ptype="${t.game_type}">Enter result</button>
          <button class="btn small danger" data-pdel="${t.id}">Delete</button>
        </div>
      </div>`;
    };

    // One header per draw day (Mon..Sun, undated last); tap a day to open its
    // tickets. Within a day the newest draw is first, so this week's ticket
    // sits above last week's.
    const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const dayOf = (t) => {
      if (!t.draw_date) return 'nodate';
      const dow = new Date(t.draw_date + 'T12:00:00').getDay(); // 0 = Sunday
      return DAYS[(dow + 6) % 7];
    };
    const byDay = new Map();
    for (const t of data.tickets) {
      const k = dayOf(t);
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push(t);
    }
    const today = new Date().toISOString().slice(0, 10);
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
      <details class="admin-section" data-day="${k}"${mineOpen.has(k) ? ' open' : ''}>
        <summary><span class="title">${title}</span><span class="sub">${esc(sub)}</span></summary>
        <div class="admin-body">${list.map(ticketCard).join('')}</div>
      </details>`;
    }).join('');

    const myTotalWinnings = data.tickets.reduce((s, t) => s + (t.winnings_cents || 0), 0);
    app.innerHTML = header() + `
      <div class="card" style="border-color:rgba(233,196,106,0.4)">
        <div class="list-row" style="border:none;padding:0">
          <div>
            <h2 style="color:var(--gold)">👑 My Tickets</h2>
            <p style="color:var(--muted);font-size:13px;margin:4px 0 0">Your private tracker — only you can see this.</p>
          </div>
          <div style="text-align:right">
            <div style="color:var(--muted);font-size:10px;letter-spacing:0.14em;text-transform:uppercase">My winnings</div>
            <div style="font-family:'Anton',sans-serif;font-size:24px;color:var(--gold)">${money(myTotalWinnings)}</div>
          </div>
        </div>
      </div>
      <details class="admin-section" data-day="add"${mineOpen.has('add') ? ' open' : ''}>
        <summary><span class="title">Add a ticket</span><span class="sub">Type it in or scan a photo</span></summary>
        <div class="admin-body"><div class="card">
        <label>Game</label>
        <select id="pType">
          <option value="powerball">Powerball (7 mains 1-35 + PB, or PH)</option>
          <option value="setforlife">Set for Life (7 numbers 1-44)</option>
          <option value="saturday">Saturday Lotto (6 numbers 1-45)</option>
          <option value="medley">Millionaire Medley, Mon/Wed/Fri (6 numbers 1-45)</option>
          <option value="ozlotto">Oz Lotto, Tuesday (7 numbers 1-47)</option>
        </select>
        <input id="pScanFile" type="file" accept="image/*" capture="environment" multiple style="display:none">
        <button class="btn secondary" id="pScanBtn" style="margin:6px 0 12px">📷 Scan ticket photo(s)</button>
        <label>Games — one per line</label>
        <textarea id="pGames" rows="4" placeholder="1 5 12 22 33 40 44"></textarea>
        <div class="grid-2">
          <div><label>Draw date (optional)</label><input id="pDate" type="date"></div>
          <div><label>Note (optional)</label><input id="pNote" placeholder="Sat ticket"></div>
        </div>
        <label>Share of ticket — leave 1 of 1 unless it's a syndicate ticket (e.g. 1 of 15)</label>
        <div class="grid-2">
          <div><input id="pHeld" type="number" min="1" step="1" value="1" inputmode="numeric"></div>
          <div><input id="pTotal" type="number" min="1" step="1" value="1" inputmode="numeric"></div>
        </div>
        <div class="form-msg" id="pMsg"></div>
        <button class="btn" id="pSaveBtn">Save ticket</button>
        </div></div>
      </details>
      ${daySections || '<div class="card"><p style="color:var(--muted)">No personal tickets yet — add one above.</p></div>'}`;

    app.querySelectorAll('details.admin-section[data-day]').forEach((el) => {
      el.addEventListener('toggle', () => {
        if (el.open) mineOpen.add(el.dataset.day); else mineOpen.delete(el.dataset.day);
        rememberMineOpen();
      });
    });

    const val = (id) => document.getElementById(id).value;
    const msg = (id, text, ok) => {
      const el = document.getElementById(id);
      el.textContent = text;
      el.className = 'form-msg ' + (ok ? 'ok' : 'error');
    };

    // Scan photos (append, multi-photo, same flow as the syndicate scanner)
    const pScanInput = document.getElementById('pScanFile');
    document.getElementById('pScanBtn').addEventListener('click', () => pScanInput.click());
    pScanInput.addEventListener('change', async () => {
      const files = Array.from(pScanInput.files || []);
      pScanInput.value = '';
      if (!files.length) return;
      const gameType = val('pType');
      const ta = document.getElementById('pGames');
      let added = 0;
      try {
        for (let i = 0; i < files.length; i++) {
          msg('pMsg', `Reading photo ${i + 1} of ${files.length}…`, true);
          const img = await createImageBitmap(files[i]);
          const scale = Math.min(1, 1568 / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          const base64 = canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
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
        msg('pMsg', `Added ${added} game(s) — check the numbers, then Save`, true);
      } catch (e) { msg('pMsg', e.message, false); }
    });

    document.getElementById('pSaveBtn').addEventListener('click', async () => {
      const gameType = val('pType');
      const cfg = PLAIN_GAMES[gameType] || null;
      const lines = val('pGames').split('\n').map((l) => l.trim()).filter(Boolean);
      const games = lines.map((l) => cfg ? parsePlainLine(l, cfg) : parseGameLine(l));
      if (!games.length || games.some((g) => g === null)) {
        msg('pMsg', cfg ? cfg.lineHelp : 'Each line: 7 mains then the Powerball (or PH)', false);
        return;
      }
      if (games.length > 50) {
        msg('pMsg', 'A ticket holds at most 50 games — save the rest as another ticket', false);
        return;
      }
      try {
        await api('/admin/personal', {
          method: 'POST',
          body: {
            game_type: gameType, games, draw_date: val('pDate') || null, note: val('pNote'),
            shares_held: parseInt(val('pHeld') || '1', 10), shares_total: parseInt(val('pTotal') || '1', 10),
          },
        });
        render();
      } catch (e) { msg('pMsg', e.message, false); }
    });

    app.querySelectorAll('[data-presult]').forEach((btn) => btn.addEventListener('click', async () => {
      const cfg = PLAIN_GAMES[btn.dataset.ptype] || null;
      const input = prompt(cfg ? cfg.resultHelp : 'Enter the 7 winning numbers then the Powerball (8 numbers total):');
      if (!input) return;
      const nums = input.trim().split(/[\s,:+]+/).filter(Boolean).map(Number);
      // Optional: the published dividends, so winnings show in dollars.
      const divText = prompt('Optional — paste the dividends as published ("Division 1 … $amount", one per division), or leave blank:');
      if (divText === null) return;
      const divisions = parseDividends(divText);
      if (divisions === null) { alert('Could not read the dividends — paste the "Division 1 … $amount" list, or leave it blank'); return; }
      try {
        const body = cfg
          ? { numbers: nums.slice(0, cfg.std), [cfg.extraKey]: nums.slice(cfg.std, cfg.std + cfg.extras) }
          : { numbers: nums.slice(0, 7), powerball: nums[7] };
        if (divisions.length) body.divisions = divisions;
        await api(`/admin/personal/${btn.dataset.presult}/result`, { method: 'POST', body });
        render();
      } catch (e) { alert(e.message); }
    }));

    app.querySelectorAll('[data-pdel]').forEach((btn) => btn.addEventListener('click', async () => {
      if (!confirm('Delete this ticket?')) return;
      try {
        await api(`/admin/personal/${btn.dataset.pdel}`, { method: 'DELETE' });
        render();
      } catch (e) { alert(e.message); }
    }));
  };

  // ---------- admin ----------

  // A line is the mains then the Powerball last: 8 numbers for a standard
  // game (7+PB), 9-21 for a System 8-20 entry. A trailing "PH" instead of a
  // Powerball marks a PowerHit (plays all 20 Powerballs).
  function parseGameLine(line, { exactMains = null } = {}) {
    const tokens = line.trim().split(/[\s,:+]+/).filter(Boolean);
    if (tokens.length < 2) return null;
    const last = tokens[tokens.length - 1];
    const powerhit = /^ph$/i.test(last) || /^powerhit$/i.test(last);
    if (powerhit && exactMains !== null) return null; // results can't be PowerHit
    const mainTokens = tokens.slice(0, -1);
    const mains = mainTokens.map(Number);
    if (mains.some((n) => !Number.isInteger(n))) return null;
    if (exactMains !== null && mains.length !== exactMains) return null;
    if (mains.length < 7 || mains.length > 20) return null;
    if (powerhit) return { numbers: mains, powerball: null, powerhit: true };
    const pb = Number(last);
    if (!Number.isInteger(pb)) return null;
    return { numbers: mains, powerball: pb, powerhit: false };
  }

  // Render a game back into its text-line form for the editor.
  const gameToLine = (g) => g.numbers.join(' ') + ' ' + (g.powerhit ? 'PH' : g.powerball);

  /**
   * A header line in the games editor that sets the share for the lines
   * under it: "share 1 of 15", "share 1/15", "1/15" or "full".
   * @returns {{held:number,total:number}|null}
   */
  const parseShareHeader = (line) => {
    const t = line.trim();
    if (/^full(\s*ticket)?$/i.test(t)) return { held: 1, total: 1 };
    const m = t.match(/^(?:share\s*)?(\d+)\s*(?:of|\/)\s*(\d+)(?:\s*shares?)?$/i);
    if (!m) return null;
    return { held: parseInt(m[1], 10), total: parseInt(m[2], 10) };
  };


  /**
   * Parse the Lott's division list as copied from its results page, e.g.
   *   Division 9
   *   $14.10
   *   2 winning numbers and Powerball
   *   580,661 winners! (70,659 from WA)
   * Returns [] for blank input, null when text is present but unreadable.
   */
  const parseDividends = (text) => {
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

  views.admin = async () => {
    const data = await api('/admin/overview');
    const draws = data.draws;
    const activeDraw = draws[0] || null;

    const memberRows = data.members.map((m) => `
      <div class="list-row">
        <div>
          <div class="primary">${esc(m.name)} ${m.role === 'admin' ? '<span class="tag">admin</span>' : ''}
            ${!m.is_active ? '<span class="tag off">inactive</span>' : ''}
            ${!m.notifications_enabled ? '<span class="tag off">no emails</span>' : ''}
            ${!m.has_password ? '<span class="tag off">no password yet</span>' : ''}</div>
          <div class="secondary">${esc(m.email)}</div>
        </div>
        <div style="text-align:right">
          <span class="amount ${m.balance_cents < 0 ? 'owing' : 'credit'}">${money(m.balance_cents)}</span><br>
          <button class="btn small secondary" data-edit-member="${m.id}" style="margin-top:6px">Edit</button>
          <button class="btn small secondary" data-invite-member="${m.id}" style="margin-top:6px">${m.has_password ? 'Reset link' : 'Resend invite'}</button>
          ${m.id !== me.id ? `<button class="btn small secondary" data-role-member="${m.id}" style="margin-top:6px">${m.role === 'admin' ? 'Remove admin' : 'Make admin'}</button>` : ''}
        </div>
      </div>`).join('');

    const drawOptions = draws.map((d) =>
      `<option value="${d.draw.id}">${esc(d.draw.draw_date)} — ${esc((STATUS_LABELS[d.draw.status] || [d.draw.status])[0])}</option>`
    ).join('');

    const memberOptions = data.members.filter((m) => m.is_active)
      .map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('');


    const emailRows = data.email_logs.map((l) => `
      <div class="list-row">
        <div>
          <div class="primary">${esc(l.type)} ${l.status === 'failed' ? '<span class="tag off">failed</span>' : ''}</div>
          <div class="secondary">${esc(l.to_email)} · ${new Date(l.sent_at).toLocaleString('en-AU')}</div>
        </div>
      </div>`).join('');

    const kittyRows = data.kitty_transactions.map((t) => `
      <div class="list-row">
        <div>
          <div class="primary">${esc(t.type.replace('_', ' '))}</div>
          <div class="secondary">${esc(t.note || '')} · ${new Date(t.created_at).toLocaleDateString('en-AU')}</div>
        </div>
        <span class="amount ${t.amount_cents < 0 ? 'owing' : 'credit'}">${money(t.amount_cents)}</span>
      </div>`).join('');

    // One-line summary per section so the collapsed list still tells you
    // where attention is needed.
    const owingCount = data.members.filter((m) => m.is_active && m.balance_cents < 0).length;
    const linesNeedingAmount = draws.reduce((n, d) => {
      if (!d.matching || !d.matching.hasWinner) return n;
      const done = new Set((d.winnings || []).map((w) => w.game_index));
      return n + d.matching.winners.filter((w) => !done.has(w.gameIndex)).length;
    }, 0);
    const sub = {
      members: `${data.members.filter((m) => m.is_active).length} active`,
      ticket: activeDraw ? `${fmtDate(activeDraw.draw.draw_date)} · ${(STATUS_LABELS[activeDraw.draw.status] || [activeDraw.draw.status])[0]}` : 'No draws yet',
      results: activeDraw ? (activeDraw.result ? 'Latest draw entered' : '⚠️ Latest draw needs numbers') : '',
      payments: owingCount ? `${owingCount} owing` : 'Everyone paid up',
      winnings: linesNeedingAmount ? `⚠️ ${linesNeedingAmount} line(s) need an amount` : 'All lines banked',
      settings: `${money(data.settings.weekly_charge_cents)} / week`,
      kitty: `${money(data.surplus_cents)} winnings & surplus`,
      email: data.email_logs.length ? `last ${new Date(data.email_logs[0].sent_at).toLocaleDateString('en-AU')}` : 'none yet',
    };
    const section = (key, title, body) => `
      <details class="admin-section" data-section="${key}"${adminOpen.has(key) ? ' open' : ''}>
        <summary><span class="title">${title}</span><span class="sub">${esc(sub[key] || '')}</span></summary>
        <div class="admin-body">${body}</div>
      </details>`;

    app.innerHTML = header() + `
      <div class="stat"><div class="label">Kitty</div><div class="value">${money(data.kitty_cents)}</div>${kittyBreakdown(data)}</div>

${section('members', 'Members', `
        <div class="card">${memberRows}</div>
        <div class="card">
          <h2>Add member</h2>
          <label>Name</label><input id="nmName">
          <label>Email</label><input id="nmEmail" type="email">
          <div class="form-msg" id="nmMsg"></div>
          <button class="btn secondary" id="nmBtn">Add member</button>
        </div>
      `)}
${section('ticket', 'Draw &amp; Ticket', `
        <div class="card">
          <label>New draw date (a Thursday) — do this first each week, then enter the ticket under it</label>
          <input id="ndDate" type="date" value="${nextThursdayIso()}">
          <div class="form-msg" id="ndMsg"></div>
          <button class="btn secondary" id="ndBtn">Create draw</button>
        </div>
        <div class="card">
          <label>Draw</label>
          <select id="ticketDraw">${drawOptions}</select>
          <div id="drawWarn" style="display:none;margin:8px 0 12px;padding:10px 12px;border:1px solid var(--red);border-radius:10px;background:rgba(231,111,81,0.12);color:var(--red);font-size:13px;font-weight:600"></div>
          <div id="ticketBlocks"></div>
          <button class="btn secondary" id="addTicketBtn" style="margin:2px 0 12px">➕ Add another ticket</button>
          <label>Total cost of all tickets ($)</label>
          <input id="ticketCost" type="number" step="0.01" min="0" value="${activeDraw && activeDraw.ticket ? (activeDraw.ticket.cost_cents / 100).toFixed(2) : ''}">
          <div class="form-msg" id="ticketMsg"></div>
          <div class="pill-btns">
            <button class="btn small secondary" id="saveTicketBtn">Save ticket</button>
            <button class="btn small" id="publishTicketBtn">Publish (charge + email)</button>
            <button class="btn small secondary" id="emailTicketBtn">📧 Email ticket now</button>
          </div>
          <div class="list-row" style="border:none;padding:6px 0 0">
            <span style="font-size:13px">Email members when publishing <span style="color:var(--muted)">— turn off to add a second ticket first, then tap Email ticket now</span></span>
            <span class="toggle"><input type="checkbox" id="publishEmail" checked><span class="track"></span></span>
          </div>
          <p style="color:var(--muted);font-size:12px">Publishing charges each active member ${money(data.settings.weekly_charge_cents)} once — re-publishing never double-charges. Email ticket now sends the whole ticket (every block) as one email, any time after publishing.</p>
        </div>
      `)}
${section('results', 'Official Results', `
        <div class="card">
          <label>Draw</label>
          <select id="resultsDraw">${drawOptions}</select>
          <label>7 winning mains + Powerball (space-separated, PB last)</label>
          <input id="resultsNumbers" placeholder="4 8 17 22 31 33 44 7">
          <label>Dividends (optional shortcut) — paste the Division list from the Lott's results page, or leave blank and you'll be asked for the amount of each division you hit</label>
          <textarea id="resultsDividends" rows="4" placeholder="Division 1&#10;$0.00&#10;7 winning numbers and Powerball&#10;…&#10;Division 9&#10;$14.10"></textarea>
          <div class="form-msg" id="resultsMsg"></div>
          <button class="btn" id="resultsBtn">Save results — matching runs automatically</button>
          <p style="color:var(--muted);font-size:12px">Type in the winning numbers from the Lott after the draw. Saving triggers matching, highlighting, win detection and draw status in one action — saving again overwrites and recomputes. For every division you hit you'll be asked for that week's prize per line, and each line is banked to the kitty.</p>
        </div>
      `)}
${section('payments', 'Payments', `
        <div class="card">
          <label>Member</label><select id="payMember">${memberOptions}</select>
          <label>Amount ($)</label><input id="payAmount" type="number" step="0.01" min="0">
          <label>Note</label><input id="payNote" placeholder="Bank transfer">
          <div class="form-msg" id="payMsg"></div>
          <button class="btn secondary" id="payBtn">Record payment (credits member balance)</button>
        </div>
      `)}
${section('winnings', 'Confirm Winnings', `
        <div class="card">
          <label>Draw</label><select id="winDraw">${drawOptions}</select>
          <div class="form-msg ok" id="winHint"></div>
          <div class="grid-2">
            <div><label>Division (1-9, optional)</label><input id="winDivision" type="number" min="1" max="9"></div>
            <div><label>Game # (optional)</label><input id="winGame" type="number" min="1"></div>
          </div>
          <label>Amount ($)</label><input id="winAmount" type="number" step="0.01" min="0">
          <div class="list-row" style="border:none">
            <span>Add to kitty</span>
            <span class="toggle"><input type="checkbox" id="winToKitty" checked><span class="track"></span></span>
          </div>
          <div class="form-msg" id="winMsg"></div>
          <div class="pill-btns">
            <button class="btn small" id="winBtn">Confirm winnings</button>
            <button class="btn small secondary" id="winPromptBtn">💰 Enter amounts for hit lines</button>
            <button class="btn small secondary" id="announceBtn" disabled>Announce win to members</button>
          </div>
          <p style="color:var(--muted);font-size:12px">Prize amounts are never guessed — enter the amount from the Lott's results page. "Enter amounts for hit lines" asks once per division for the selected draw and banks every line.</p>
        </div>
      `)}
${section('settings', 'Settings', `
        <div class="card">
          <label>Weekly charge ($)</label>
          <input id="setWeekly" type="number" step="0.01" min="0" value="${(data.settings.weekly_charge_cents / 100).toFixed(2)}">
          <div class="list-row" style="border:none">
            <span>Charge members on publish</span>
            <span class="toggle"><input type="checkbox" id="setCharge" ${data.settings.charge_on_publish ? 'checked' : ''}><span class="track"></span></span>
          </div>
          <label>Reminder threshold ($ — remind when balance is at or below this)</label>
          <input id="setThreshold" type="number" step="0.01" value="${(data.settings.owing_threshold_cents / 100).toFixed(2)}">
          <div class="form-msg" id="setMsg"></div>
          <div class="pill-btns">
            <button class="btn small secondary" id="setBtn">Save settings</button>
            <button class="btn small secondary" id="remindersBtn">Run Friday reminders now</button>
          </div>
        </div>
      `)}
${section('kitty', 'Kitty ledger', `
        <div class="card">${kittyRows || '<p style="color:var(--muted)">Empty.</p>'}</div>
      `)}
${section('email', 'Email log', `
        <div class="card">${emailRows || '<p style="color:var(--muted)">No emails sent yet.</p>'}</div>
      `)}`;

    app.querySelectorAll('details.admin-section').forEach((el) => {
      el.addEventListener('toggle', () => {
        if (el.open) adminOpen.add(el.dataset.section); else adminOpen.delete(el.dataset.section);
        rememberAdminOpen();
      });
    });

    // ----- wire up admin actions -----
    // Buttons lock while their action runs — a double-tap can never fire the
    // same request (and e.g. record a payment) twice.
    const on = (id, fn) => document.getElementById(id).addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      if (btn.disabled) return;
      btn.disabled = true;
      try { await fn(e); } finally { btn.disabled = false; }
    });
    const val = (id) => document.getElementById(id).value;
    const msg = (id, text, ok) => {
      const el = document.getElementById(id);
      el.textContent = text;
      el.className = 'form-msg ' + (ok ? 'ok' : 'error');
    };
    const dollars = (id) => Math.round(parseFloat(val(id) || '0') * 100);

    /**
     * Ask for the prize amount of every winning line that doesn't have one
     * yet — one prompt per division (every line in a division pays the
     * same), then record each line and bank it to the kitty. Cancel skips
     * that division; it stays pre-filled under Confirm Winnings.
     * @param {{id:string, draw_date:string}} draw
     * @param {{gameIndex:number, division:number}[]} lines  unconfirmed winners
     * @param {{shares_held?:number, shares_total?:number}|null} ticket  for a
     *        syndicate share, the full dividend is asked for and our share banked
     */
    const promptWinnings = async (draw, lines, ticket = null) => {
      // One prompt per (division, share): lines on a 1/15 share and full
      // lines in the same division are asked for separately, since the
      // amount banked differs.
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
        const shareText = isShared(held, total) ? shareLabel(held, total) : '';
        const games = grp.games.sort((a, b) => a - b);
        let amountCents = null;
        while (amountCents === null) {
          const answer = prompt(
            `🏆 Division ${division} — ${DIVISION_RULES[division] || ''}\n` +
            `Draw ${fmtDate(draw.draw_date)} · hit on ${games.length} line${games.length > 1 ? 's' : ''} (game${games.length > 1 ? 's' : ''} ${games.join(', ')})${shareText ? ` on our ${held}/${total} share` : ''}\n\n` +
            `Enter the Division ${division} prize PER LINE ($) from the Lott's results page.` +
            (shareText ? `\nWe hold a ${shareText} — enter the FULL dividend and ${held}/${total} of it is banked.` : '') +
            ` Cancel to skip for now.`
          );
          if (answer === null) break;
          const parsed = Math.round(parseFloat(String(answer).replace(/[$,\s]/g, '')) * 100);
          if (Number.isFinite(parsed) && parsed > 0) amountCents = applyShare(parsed, held, total);
          else alert('Enter a dollar amount above zero, e.g. 14.10');
        }
        if (amountCents === null) { skipped.push(...games); continue; }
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
    const act = async (msgId, fn, okText, { rerender = true } = {}) => {
      try {
        const out = await fn();
        msg(msgId, okText(out), true);
        if (rerender) setTimeout(render, 1200);
      } catch (e) { msg(msgId, e.message, false); }
    };

    // ----- Ticket blocks: one block per physical ticket bought for the draw
    // (e.g. a 1/15 syndicate share AND a full-price PowerPick). Each block has
    // its own numbers and share; they are saved together as this week's
    // ticket and go out in ONE email. -----
    const blocksEl = document.getElementById('ticketBlocks');
    let blocks = []; // [{ text, held, total }]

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
      blocks = Array.from(blocksEl.querySelectorAll('.ticket-block')).map((el) => ({
        text: el.querySelector('[data-games]').value,
        held: parseInt(el.querySelector('[data-held]').value || '1', 10),
        total: parseInt(el.querySelector('[data-total]').value || '1', 10),
      }));
    };

    const blockHint = (held, total) => isShared(held, total)
      ? `${shareLabel(held, total)} — every prize on this ticket is banked at ${held}/${total} of the dividend`
      : 'Full ticket (1/1) — prizes banked in full';

    const renderBlocks = () => {
      blocksEl.innerHTML = blocks.map((b, i) => `
        <div class="ticket-block" data-block="${i}">
          <div class="list-row" style="border:none;padding:0 0 6px">
            <div class="primary" style="color:var(--gold)">Ticket ${i + 1}${blocks.length > 1 ? ` <span class="tag">${isShared(b.held, b.total) ? `${b.held}/${b.total} share` : 'full'}</span>` : ''}</div>
            ${blocks.length > 1 ? `<button class="btn small danger" data-remove-block="${i}">Remove</button>` : ''}
          </div>
          <input type="file" accept="image/*" capture="environment" multiple style="display:none" data-scan-file>
          <button class="btn small secondary" data-scan-btn style="margin:0 0 10px">📷 Scan ticket photo(s)</button>
          <div class="form-msg" data-scan-msg></div>
          <label>Games — one per line: mains then the Powerball last (7 mains standard, 8-20 for System). PowerHit: mains then <code>PH</code></label>
          <textarea data-games rows="5" placeholder="4 11 17 22 31 40 2 7">${esc(b.text)}</textarea>
          <label>Share of this ticket — 1 of 1 for our own ticket, e.g. 1 of 15 for a Lott syndicate share</label>
          <div class="grid-2">
            <div><input data-held type="number" min="1" step="1" inputmode="numeric" value="${b.held}"></div>
            <div><input data-total type="number" min="1" step="1" inputmode="numeric" value="${b.total}"></div>
          </div>
          <p data-hint style="color:var(--muted);font-size:12px;margin:-4px 0 4px">${blockHint(b.held, b.total)}</p>
        </div>`).join('');

      blocksEl.querySelectorAll('.ticket-block').forEach((el) => {
        const held = el.querySelector('[data-held]');
        const total = el.querySelector('[data-total]');
        const hint = el.querySelector('[data-hint]');
        const refresh = () => { hint.textContent = blockHint(parseInt(held.value || '1', 10), parseInt(total.value || '1', 10)); };
        held.addEventListener('input', refresh);
        total.addEventListener('input', refresh);
        const fileInput = el.querySelector('[data-scan-file]');
        const scanBtn = el.querySelector('[data-scan-btn]');
        scanBtn.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', () => scanInto(el, Array.from(fileInput.files || [])).finally(() => { fileInput.value = ''; }));
      });
      blocksEl.querySelectorAll('[data-remove-block]').forEach((btn) => btn.addEventListener('click', () => {
        syncBlocksFromDom();
        const i = parseInt(btn.dataset.removeBlock, 10);
        const b = blocks[i];
        const n = b.text.split('\n').filter((l) => l.trim()).length;
        if (n && !confirm(`Remove Ticket ${i + 1} (${n} line${n === 1 ? '' : 's'}) from the editor? Nothing is saved until you tap Save ticket.`)) return;
        blocks.splice(i, 1);
        renderBlocks();
      }));
    };

    document.getElementById('addTicketBtn').addEventListener('click', () => {
      syncBlocksFromDom();
      // A second ticket is usually the other kind: full if the first is a share, and vice versa.
      const first = blocks[0] || { held: 1, total: 1 };
      blocks.push(isShared(first.held, first.total) ? { text: '', held: 1, total: 1 } : { text: '', held: 1, total: 15 });
      renderBlocks();
      const last = blocksEl.querySelector('.ticket-block:last-child');
      last.scrollIntoView({ behavior: 'smooth', block: 'start' });
      last.querySelector('[data-games]').focus();
    });

    // Ticket editor follows the selected draw.
    // Selected draw already has results? Then it's LAST week's ticket: say
    // so loudly and offer the one-tap fix (create next Thursday's draw).
    const selectedDraw = () => draws.find((x) => x.draw.id === val('ticketDraw'));
    const drawHasResults = (d) => !!(d && d.result);
    const refreshDrawWarn = () => {
      const d = selectedDraw();
      const warn = document.getElementById('drawWarn');
      if (!drawHasResults(d)) { warn.style.display = 'none'; warn.innerHTML = ''; return; }
      const next = nextThursdayIso();
      const exists = draws.some((x) => x.draw.draw_date === next);
      warn.style.display = 'block';
      warn.innerHTML = `⚠️ ${esc(fmtDate(d.draw.draw_date))} already has results — this is LAST week's ticket. ` +
        (exists
          ? `For this week pick ${esc(fmtDate(next))} in the Draw list above.`
          : `For this week's ticket create the next draw first.<br><button class="btn small" id="createNextDrawBtn" style="margin-top:8px">Create draw for ${esc(fmtDate(next))}</button>`);
      const btn = document.getElementById('createNextDrawBtn');
      if (btn) btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          await api('/admin/draws', { method: 'POST', body: { draw_date: next } });
          render(); // the new draw is newest, so it opens selected and empty
        } catch (e) { alert(e.message); btn.disabled = false; }
      });
    };
    document.getElementById('ticketDraw').addEventListener('change', (e) => {
      const d = draws.find((x) => x.draw.id === e.target.value);
      blocks = blocksFromDraw(d);
      renderBlocks();
      document.getElementById('ticketCost').value = d && d.ticket
        ? (d.ticket.cost_cents / 100).toFixed(2) : '';
      refreshDrawWarn();
    });
    blocks = blocksFromDraw(activeDraw);
    renderBlocks();
    refreshDrawWarn();

    /** Saving onto a draw that has results needs an explicit, scary confirm. */
    const confirmRewriteIfNeeded = (body) => {
      const d = selectedDraw();
      if (!drawHasResults(d)) return body;
      const ok = confirm(`STOP — ${fmtDate(d.draw.draw_date)} already has results. You are about to REPLACE last week's ticket, not add this week's.\n\nOK only if you are correcting last week's numbers. Cancel to go back and create the next draw instead.`);
      if (!ok) throw new Error("Not saved — create the next draw for this week's ticket");
      return { ...body, rewrite_history: true };
    };

    const showInvite = (out) => {
      const status = out.invite_email_sent
        ? 'Invite email sent — here is the set-password link too:'
        : 'Email delivery is not configured — copy this set-password link and send it to them:';
      prompt(status, out.invite_link);
    };

    on('nmBtn', () => act('nmMsg',
      () => api('/admin/members', { method: 'POST', body: { name: val('nmName'), email: val('nmEmail') } }),
      (o) => `Member added — they can log in now with password "${o.default_password}"`));

    app.querySelectorAll('[data-invite-member]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          const out = await api(`/admin/members/${btn.dataset.inviteMember}/invite`, { method: 'POST' });
          showInvite(out);
        } catch (e) { alert(e.message); }
        btn.disabled = false;
      });
    });

    app.querySelectorAll('[data-edit-member]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const m = data.members.find((x) => x.id === btn.dataset.editMember);
        const name = prompt('Name', m.name);
        if (name === null) return;
        const active = confirm(`OK = ${m.name} is ACTIVE (charged weekly + emailed)\nCancel = inactive`);
        try {
          await api(`/admin/members/${m.id}`, { method: 'PATCH', body: { name, is_active: active } });
          render();
        } catch (e) { alert(e.message); }
      });
    });

    app.querySelectorAll('[data-role-member]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const m = data.members.find((x) => x.id === btn.dataset.roleMember);
        const makeAdmin = m.role !== 'admin';
        const ok = confirm(makeAdmin
          ? `Give ${m.name} admin access?\n\nThey'll get the Admin screen: tickets, results, payments, members — everything you can do. They need to log out and back in for it to kick in.`
          : `Remove ${m.name}'s admin access?\n\nThey'll go back to a normal member and lose the Admin screen on their next request.`);
        if (!ok) return;
        btn.disabled = true;
        try {
          await api(`/admin/members/${m.id}`, { method: 'PATCH', body: { role: makeAdmin ? 'admin' : 'member' } });
          render();
        } catch (e) { alert(e.message); btn.disabled = false; }
      });
    });

    on('ndBtn', () => act('ndMsg',
      () => api('/admin/draws', { method: 'POST', body: { draw_date: val('ndDate') } }),
      () => 'Draw created — it is now selected below, enter the ticket under it'));

    // 📷 Scan ticket photo: downscale client-side, send to the server, and
    // PRE-FILL the games editor. The admin checks the numbers against the
    // paper ticket before saving — a scan never saves anything by itself.
    // Multiple tickets: each scan APPENDS to the games list (duplicate lines
    // skipped), so you can snap ticket 1, then ticket 2 — or select several
    // photos at once — and publish the lot together.
    async function scanInto(blockEl, files) {
      if (!files.length) return;
      const btn = blockEl.querySelector('[data-scan-btn]');
      const ta = blockEl.querySelector('[data-games]');
      const msgEl = blockEl.querySelector('[data-scan-msg]');
      const say = (text, ok) => { msgEl.textContent = text; msgEl.className = 'form-msg ' + (ok ? 'ok' : 'error'); };
      btn.disabled = true;
      let added = 0;
      let skippedDup = 0;
      const notes = [];
      try {
        for (let i = 0; i < files.length; i++) {
          say(`Reading photo ${i + 1} of ${files.length}…`, true);
          const img = await createImageBitmap(files[i]);
          const scale = Math.min(1, 1568 / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          const base64 = canvas.toDataURL('image/jpeg', 0.85).split(',')[1];

          const out = await api('/admin/tickets/scan', {
            method: 'POST',
            body: { image: base64, media_type: 'image/jpeg' },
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
        const extras = [
          skippedDup ? `${skippedDup} duplicate(s) skipped` : '',
          ...notes,
        ].filter(Boolean).join(' · ');
        say(`Added ${added} game(s) from ${files.length} photo(s) — ${total} on this ticket${extras ? ` (${extras})` : ''}. CHECK every number before publishing`, true);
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
        if (!(b.held >= 1 && b.total >= 1 && b.held <= b.total)) throw new Error(`${label}share must be like 1 of 15 — held can't exceed total`);
        const lines = b.text.split('\n').map((l) => l.trim()).filter(Boolean);
        if (lines.length === 0) throw new Error(`${label}add at least one game line${blocks.length > 1 ? ', or remove the empty ticket' : ''}`);
        for (const l of lines) {
          if (parseShareHeader(l)) continue; // old-style header lines are ignored; the block's share applies
          const g = parseGameLine(l);
          if (!g) throw new Error(`${label}"${l}" — each line: 7 mains (or 8-20 for a System entry) then the Powerball last`);
          games.push({ ...g, shares_held: b.held, shares_total: b.total });
        }
      });
      if (games.length > 50) throw new Error(`${games.length} lines — the app takes up to 50 per draw`);
      return games;
    };

    const ticketBody = () => {
      const games = collectGames();
      // The first block's share is the ticket's default; every line carries its own anyway.
      return {
        draw_id: val('ticketDraw'), cost_cents: dollars('ticketCost'), games,
        shares_held: blocks[0]?.held ?? 1, shares_total: blocks[0]?.total ?? 1,
      };
    };
    on('saveTicketBtn', () => act('ticketMsg',
      () => api('/admin/tickets', { method: 'POST', body: confirmRewriteIfNeeded(ticketBody()) }),
      (o) => `Saved ${o.games_saved} games${o.share_summary ? ` (${o.share_summary})` : ''}${o.edited_published ? ' (published ticket edit — audit logged)' : ''}` +
        (o.kitty_delta_cents ? ` — kitty ${o.kitty_delta_cents < 0 ? 'covers' : 'gets back'} ${money(Math.abs(o.kitty_delta_cents))} for the price change` : '')));

    const publishEmailToggle = document.getElementById('publishEmail');
    const relabelPublish = () => {
      document.getElementById('publishTicketBtn').textContent = publishEmailToggle.checked ? 'Publish (charge + email)' : 'Publish (charge only)';
    };
    publishEmailToggle.addEventListener('change', relabelPublish);
    relabelPublish();

    on('publishTicketBtn', () => act('ticketMsg',
      async () => {
        const saved = await api('/admin/tickets', { method: 'POST', body: confirmRewriteIfNeeded(ticketBody()) });
        return api(`/admin/tickets/${saved.ticket_id}/publish`, { method: 'POST', body: { email: publishEmailToggle.checked } });
      },
      (o) => `Published — charged ${o.charged} member(s), ${o.charge_skipped} already charged, ` +
        (o.email_held ? 'email held back — add the next ticket, save, then tap Email ticket now'
          : o.first_publish ? `emailed ${o.emailed}` : 'already emailed on first publish — tap Email ticket now to send the updated ticket')));

    on('emailTicketBtn', () => act('ticketMsg',
      async () => {
        const d = draws.find((x) => x.draw.id === val('ticketDraw'));
        if (!d || !d.ticket) throw new Error('Save and publish the ticket first');
        const n = d.games.length;
        if (!confirm(`Email this week's ticket (${n} game${n === 1 ? '' : 's'}, every block) to all members now?`)) throw new Error('Not sent');
        return api(`/admin/tickets/${d.ticket.id}/email`, { method: 'POST' });
      },
      (o) => `Emailed the ticket (${o.games} games) to ${o.emailed} member(s)`,
      { rerender: false }));

    on('resultsBtn', () => act('resultsMsg',
      async () => {
        const parsed = parseGameLine(val('resultsNumbers'), { exactMains: 7 });
        if (!parsed) throw new Error('Enter exactly 8 numbers: 7 mains then the Powerball');
        const divisions = parseDividends(val('resultsDividends'));
        if (divisions === null) throw new Error('Could not read the dividends — paste the "Division 1 … $amount" list as shown on the Lott, or leave it blank');
        const drawId = val('resultsDraw');
        const out = await api('/admin/results', {
          method: 'POST',
          body: { draw_id: drawId, numbers: parsed.numbers, powerball: parsed.powerball, divisions },
        });
        // Any winning line without an amount yet: ask now, per division.
        const confirmed = new Set(out.confirmedGames || []);
        const unconfirmed = (out.winners || []).filter((w) => !confirmed.has(w.gameIndex));
        const d = draws.find((x) => x.draw.id === drawId);
        out.prompted = unconfirmed.length && d ? await promptWinnings(d.draw, unconfirmed, d.ticket) : null;
        return out;
      },
      (o) => {
        if (!o.hasWinner) return 'Results saved — matching done, no winning line';
        const parts = [];
        if (o.autoRecorded) parts.push(`${o.autoRecorded} line(s) banked at the official dividend`);
        if (o.prompted && o.prompted.banked) parts.push(`${o.prompted.banked} line(s) banked, ${money(o.prompted.totalCents)} to the kitty`);
        if (o.prompted && o.prompted.skipped.length) parts.push(`game ${o.prompted.skipped.join(', ')} still need an amount — see Confirm Winnings`);
        return `🏆 WINNER — ${(o.winners || []).length} winning line(s)${parts.length ? ' 💰 ' + parts.join(' · ') : ''}`;
      }));

    on('payBtn', () => act('payMsg',
      () => api('/admin/payments', {
        method: 'POST',
        body: { member_id: val('payMember'), amount_cents: dollars('payAmount'), note: val('payNote') },
      }),
      () => 'Payment recorded'));

    // Auto-fill Confirm Winnings from detected winners + official dividends:
    // one line at a time, next line queues up after each confirm.
    const pendingWins = new Map(); // draw id -> [{gameIndex, division, amountCents}]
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
    const winDrawSel = document.getElementById('winDraw');
    const prefillWin = () => {
      const hint = document.getElementById('winHint');
      const pend = pendingWins.get(winDrawSel.value) || [];
      const next = pend[0];
      if (!next) { hint.textContent = ''; return; }
      document.getElementById('winDivision').value = next.division ?? '';
      document.getElementById('winGame').value = next.gameIndex ?? '';
      document.getElementById('winAmount').value = next.amountCents != null ? (next.amountCents / 100).toFixed(2) : '';
      hint.textContent = `${pend.length} unconfirmed winning line(s) detected — pre-filled Game ${next.gameIndex}, Div ${next.division}` +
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
            add_to_kitty: document.getElementById('winToKitty').checked,
          },
        });
        lastWinningId = out.winning.id;
        document.getElementById('announceBtn').disabled = false;
        // queue up the next detected winning line, if any
        const pend = pendingWins.get(val('winDraw'));
        if (pend) pend.shift();
        prefillWin();
        return out;
      },
      (o) => {
        const remaining = (pendingWins.get(val('winDraw')) || []).length;
        return `Winnings confirmed (${money(o.winning.amount_cents)})` +
          (remaining ? ` — ${remaining} more line(s) pre-filled, confirm again` : ' — all lines done. You can announce below');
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
        ? `Banked ${o.banked} line(s) — ${money(o.totalCents)} to the kitty${o.skipped.length ? ` · game ${o.skipped.join(', ')} skipped` : ''}`
        : 'Nothing banked — all lines skipped'));

    on('announceBtn', () => act('winMsg',
      () => api('/admin/winnings/announce', { method: 'POST', body: { winning_id: lastWinningId } }),
      (o) => `Announced to ${o.emailed} member(s)`));

    on('setBtn', () => act('setMsg',
      () => api('/admin/settings', {
        method: 'PATCH',
        body: {
          weekly_charge_cents: dollars('setWeekly'),
          charge_on_publish: document.getElementById('setCharge').checked,
          owing_threshold_cents: dollars('setThreshold'),
        },
      }),
      () => 'Settings saved'));

    on('remindersBtn', () => act('setMsg',
      () => api('/admin/reminders/run', { method: 'POST' }),
      (o) => `Reminders: ${o.eligible} eligible, ${o.sent} sent (already-reminded members skipped)`));
  };

  // ---------- boot ----------
  render();
})();
