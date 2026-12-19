/* Work Lotto Syndicate — frontend (vanilla ES modules, hash router).
   All data comes from /api/* Netlify Functions; this file holds no secrets
   and makes no direct Supabase/Resend calls. Admin and Mine load on demand. */
import {
  esc, money, moneyShort, moneyTile, fmtDate, fmtShort, fmtDateTime, icon, masthead, skeleton,
  emptyCard, errorCard, toast, reducedMotion, onTap, pagedRows, bindMore,
} from './ui.js';
import { stamp, statusText, officialStrip, winnerCallouts, receipt, miniBalls } from './ticket.js';

const app = document.getElementById('app');
const nav = document.getElementById('bottomNav');

// Prepay model: members top up in advance and never go negative. Red means
// "$25 or less left — one draw of credit, top up now".
export const LOW_BALANCE_CENTS = 2500;

export const state = {
  me: null,           // { id, name, email, role, notifications_enabled }
  justLoggedIn: false, // the receipt prints out once after login
};

// ---------- api ----------

const cache = new Map(); // path -> { at, data }
const CACHE_MS = 45_000;
export const invalidate = (path) => (path ? cache.delete(path) : cache.clear());

export async function api(path, opts = {}) {
  const method = (opts.method || 'GET').toUpperCase();
  if (method !== 'GET') invalidate();
  let res;
  try {
    res = await fetch('/api' + path, {
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      ...opts,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new Error("You're offline or the server didn't answer. Check your connection and try again.");
  }
  let data = {};
  try { data = await res.json(); } catch { /* empty body */ }
  if (res.status === 401 && path !== '/login') {
    state.me = null;
    invalidate();
    route('#/login');
    throw new Error('Not authenticated');
  }
  if (!res.ok) {
    const e = new Error(data.error || (res.status >= 500 ? 'The server hit a problem. Try again in a moment.' : 'Request failed'));
    e.code = data.code || null;
    e.status = res.status;
    throw e;
  }
  return data;
}

/** GET with a short in-memory cache, so Home then Ticket is one request. */
export async function cached(path, { fresh = false } = {}) {
  const hit = cache.get(path);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const data = await api(path);
  cache.set(path, { at: Date.now(), data });
  return data;
}

// ---------- router ----------

const views = {};
let renderSeq = 0;

export function route(hash) {
  if (hash && location.hash !== hash) location.hash = hash;
  else if (hash) render();
}

export async function render() {
  const seq = ++renderSeq;
  const stale = () => seq !== renderSeq;
  const hash = location.hash || '#/home';
  const name = hash.replace('#/', '').split('?')[0] || 'home';
  const publicViews = ['login', 'set-password'];

  if (!state.me && !publicViews.includes(name)) {
    try {
      const data = await api('/me');
      state.me = data.member;
    } catch { return; } // api() already routed to #/login
    if (stale()) return;
  }
  const isAdmin = !!state.me && state.me.role === 'admin';
  if ((name === 'admin' || name === 'mine') && !isAdmin) return route('#/home');

  const isPublic = publicViews.includes(name);
  nav.classList.toggle('hidden', isPublic);
  document.body.classList.toggle('no-nav', isPublic);
  document.getElementById('navAdmin').classList.toggle('hidden', !isAdmin);
  document.getElementById('navMine').classList.toggle('hidden', !isAdmin);
  nav.querySelectorAll('a').forEach((a) => {
    if (a.dataset.view === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  const view = views[name] || views.home;
  if (!isPublic) app.innerHTML = masthead() + skeleton();
  try {
    await view({ stale });
  } catch (e) {
    if (stale()) return;
    if (e.message !== 'Not authenticated') {
      app.innerHTML = masthead() + errorCard(e.message);
    }
  }
  if (!stale()) window.scrollTo(0, 0);
}

window.addEventListener('hashchange', render);
app.addEventListener('click', (e) => {
  if (e.target.closest('[data-retry]')) render();
});

// ---------- views ----------

views.login = async () => {
  state.me = null;
  app.innerHTML = `
    <div class="login-wrap">
      ${masthead()}
      <h1 class="lede">Thursday night.<br><em>Our numbers.</em></h1>
      <p class="intro">Log in to see this week's ticket, the kitty and your balance.</p>
      <form class="card login-card" id="loginForm" novalidate>
        <label for="loginEmail">Email</label>
        <input id="loginEmail" type="email" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false">
        <label for="loginPassword">Password</label>
        <input id="loginPassword" type="password" autocomplete="current-password">
        <p class="msg error" id="loginMsg"></p>
        <button class="btn" id="loginBtn" type="submit">Log in</button>
      </form>
    </div>`;
  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('loginBtn');
    const msg = document.getElementById('loginMsg');
    if (btn.disabled) return;
    btn.disabled = true; msg.textContent = '';
    try {
      const data = await api('/login', {
        method: 'POST',
        body: {
          email: document.getElementById('loginEmail').value.trim(),
          password: document.getElementById('loginPassword').value,
        },
      });
      state.me = data.member;
      state.justLoggedIn = !reducedMotion();
      route('#/home');
    } catch (err) {
      msg.textContent = err.message === 'Not authenticated' ? 'Wrong email or password' : err.message;
      btn.disabled = false;
    }
  });
};

views['set-password'] = async () => {
  const query = new URLSearchParams((location.hash.split('?')[1] || ''));
  const email = query.get('email') || '';
  const token = query.get('token') || '';
  app.innerHTML = `
    <div class="login-wrap">
      ${masthead()}
      <form class="card login-card" id="spForm" novalidate>
        <h2>Set your password</h2>
        <p class="mute">for <strong>${esc(email)}</strong></p>
        <label for="spPass">New password <span class="hint">8 characters or more</span></label>
        <input id="spPass" type="password" autocomplete="new-password">
        <label for="spPass2">Confirm password</label>
        <input id="spPass2" type="password" autocomplete="new-password">
        <p class="msg error" id="spMsg"></p>
        <button class="btn" id="spBtn" type="submit">Save password</button>
      </form>
    </div>`;
  document.getElementById('spForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('spMsg');
    const btn = document.getElementById('spBtn');
    const p1 = document.getElementById('spPass').value;
    const p2 = document.getElementById('spPass2').value;
    msg.textContent = '';
    if (p1.length < 8) { msg.textContent = 'Password must be at least 8 characters'; return; }
    if (p1 !== p2) { msg.textContent = "Passwords don't match"; return; }
    btn.disabled = true;
    try {
      await api('/set-password', { method: 'POST', body: { email, token, password: p1 } });
      app.querySelector('.login-card').innerHTML = `
        <h2>Password set</h2>
        <p class="mute">You're in. Log in with your email and new password.</p>
        <a class="btn" href="#/login">Go to login</a>`;
    } catch (err) { msg.textContent = err.message; btn.disabled = false; }
  });
};

const balanceClass = (cents) => (cents <= 0 ? 'low' : cents <= LOW_BALANCE_CENTS ? 'flat' : 'ok');
const drawsCovered = (balance, weekly) => {
  if (!weekly || weekly <= 0) return '';
  const n = Math.floor(balance / weekly);
  if (n <= 0) return 'Top up before Thursday';
  return `${n} draw${n === 1 ? '' : 's'} covered`;
};
const edition = (d) => (d ? `${d.draw.draw_number ? `Draw ${d.draw.draw_number}<br>` : ''}${esc(fmtDate(d.draw.draw_date))}` : '');

views.home = async ({ stale }) => {
  const data = await cached('/home');
  if (stale()) return;
  const d = data.current;
  const print = state.justLoggedIn;
  state.justLoggedIn = false;
  const members = data.members || [];
  const low = data.balance_cents <= LOW_BALANCE_CENTS;
  const thisWeek = d
    ? `<div class="card">
        <h2>This week ${stamp(d.draw.status)}</h2>
        ${d.result ? officialStrip(d.result) : '<p class="mute">Numbers come through Thursday night. Every line is checked for you once the admin enters them.</p>'}
      </div>
      ${winnerCallouts(d)}
      ${d.ticket ? receipt(d, { print }) : emptyCard({ title: 'No ticket yet', text: "This week's ticket goes up once it's bought. Check back Thursday." })}`
    : emptyCard({ title: 'No draws yet', text: 'The first draw shows here once the admin creates it.' });

  app.innerHTML = masthead(edition(d)) + `
    <div class="tiles">
      <div class="tile">
        <div class="lab">Kitty</div>
        <div class="val">${moneyTile(data.kitty_cents)}</div>
        <div class="sub">${money(data.members_credit_cents)} prepaid · ${money(data.surplus_cents)} won</div>
      </div>
      <div class="tile">
        <div class="lab">My balance</div>
        <div class="val ${balanceClass(data.balance_cents)}">${moneyTile(data.balance_cents)}</div>
        <div class="sub">${esc(drawsCovered(data.balance_cents, data.weekly_charge_cents))}</div>
      </div>
    </div>
    ${low ? `<div class="card alert"><p>Your balance is ${money(data.balance_cents)}. Top up before Thursday to stay in the draw. The weekly ticket is ${money(data.weekly_charge_cents)}.</p></div>` : ''}
    ${thisWeek}
    ${members.length ? `
    <div class="card">
      <h2>The syndicate <span class="aside">${members.length} in</span></h2>
      <div class="grid">
        ${members.map((m) => `<div class="mb ${balanceClass(m.balance_cents) === 'ok' ? '' : balanceClass(m.balance_cents)}"><b>${esc(m.name)}</b><span>${moneyShort(m.balance_cents)}</span></div>`).join('')}
      </div>
      <div class="total"><span>Everyone's money in</span><b>${money(members.reduce((s, m) => s + m.balance_cents, 0))}</b></div>
    </div>` : ''}`;
};

views.ticket = async ({ stale }) => {
  const data = await cached('/home');
  if (stale()) return;
  const d = data.current;
  if (!d) {
    app.innerHTML = masthead() + emptyCard({ title: 'No draws yet', text: 'The first draw shows here once the admin creates it.' });
    return;
  }
  app.innerHTML = masthead(edition(d)) + `
    <div class="card">
      <h2>${esc(fmtDate(d.draw.draw_date))} ${stamp(d.draw.status)}</h2>
      ${d.result ? officialStrip(d.result) : '<p class="mute">Results go up once the admin enters the winning numbers after the draw. Your hits fill in automatically.</p>'}
    </div>
    ${winnerCallouts(d)}
    ${d.ticket ? receipt(d) : emptyCard({ title: 'No ticket yet', text: "This week's ticket goes up once it's bought." })}
    ${d.ticket && d.ticket.published_at ? `<p class="mute" style="text-align:center">Published ${esc(fmtDateTime(d.ticket.published_at))}</p>` : ''}`;
};

views.history = async ({ stale }) => {
  const data = await api('/history');
  if (stale()) return;
  const draws = data.draws || [];
  const PAGE = 8;
  const row = (d) => {
    const won = (d.winnings || []).reduce((s, w) => s + w.amount_cents, 0);
    const best = d.matching ? Math.max(0, ...d.matching.matches.map((m) => m.matchCount)) : null;
    const amt = won > 0 ? `<div class="amt">${money(won)}</div>`
      : d.result ? '<div class="amt zero">No win</div>'
        : `<div class="amt zero">${esc(statusText(d.draw.status))}</div>`;
    return `<div class="row">
      <div>
        <div class="p">${esc(fmtShort(d.draw.draw_date))} <small>${d.draw.draw_number ? '#' + d.draw.draw_number : new Date(d.draw.draw_date + 'T12:00:00').getFullYear()}</small></div>
        <div class="s">${d.ticket ? `${d.games.length} games · ${money(d.ticket.cost_cents)}` : 'No ticket'}${best !== null ? ` · best line ${best}` : ''}</div>
        ${d.result ? miniBalls(d.result.numbers, [d.result.powerball]) : ''}
      </div>
      ${amt}
    </div>`;
  };
  const totalWon = draws.reduce((s, d) => s + (d.winnings || []).reduce((x, w) => x + w.amount_cents, 0), 0);
  const spent = draws.reduce((s, d) => s + (d.ticket ? d.ticket.cost_cents : 0), 0);
  app.innerHTML = masthead(`${draws.length} draw${draws.length === 1 ? '' : 's'}`) + (draws.length ? `
    <div class="tiles">
      <div class="tile"><div class="lab">Won so far</div><div class="val ${totalWon > 0 ? 'ok' : ''}">${moneyTile(totalWon)}</div></div>
      <div class="tile"><div class="lab">Spent on tickets</div><div class="val">${moneyTile(spent)}</div></div>
    </div>
    <div class="card">
      <h2>Past draws</h2>
      <div id="historyRows">${draws.slice(0, PAGE).map(row).join('')}</div>
      ${draws.length > PAGE ? `<button type="button" class="btn ghost" id="moreDraws" style="margin-top:14px">Show earlier draws</button>` : ''}
    </div>` : emptyCard({ icon: 'history', title: 'No draws yet', text: 'Past draws and results will stack up here.' }));
  const more = document.getElementById('moreDraws');
  if (more) more.addEventListener('click', () => {
    document.getElementById('historyRows').insertAdjacentHTML('beforeend', draws.slice(PAGE).map(row).join(''));
    more.remove();
  });
};

views.account = async ({ stale }) => {
  const data = await api('/account');
  if (stale()) return;
  const labels = {
    weekly_charge: 'Weekly ticket', payment: 'Payment', adjustment: 'Adjustment', winnings_credit: 'Winnings credit',
  };
  const txnRows = data.transactions.map((t) => `<div class="row tight">
      <div>
        <div class="p plain">${esc(labels[t.type] || t.type)}</div>
        <div class="s">${t.note ? esc(t.note) + ' · ' : ''}${esc(fmtShort(t.created_at.slice(0, 10)))}</div>
      </div>
      <span class="amt ${t.amount_cents < 0 ? 'low' : ''}">${money(t.amount_cents)}</span>
    </div>`);
  const txns = txnRows.length ? pagedRows(txnRows, { page: 15, label: 'Show earlier' }) : '';
  app.innerHTML = masthead(esc(data.member.name)) + `
    <div class="tiles">
      <div class="tile wide">
        <div class="lab">My balance</div>
        <div class="val ${balanceClass(data.balance_cents)}">${moneyTile(data.balance_cents)}</div>
        <div class="sub">${esc(data.member.email)}</div>
      </div>
    </div>
    <div class="card">
      <div class="field-row" style="padding:0">
        <div><div class="p">Email notifications</div><div class="s">Ticket confirmations, reminders and win announcements</div></div>
        <span class="toggle"><input type="checkbox" id="notifToggle" aria-label="Email notifications" ${data.member.notifications_enabled ? 'checked' : ''}><span class="track"></span></span>
      </div>
    </div>
    <div class="card">
      <h2>Transactions <span class="aside">${data.transactions.length}</span></h2>
      ${txns || '<p class="mute">Nothing yet. Your weekly charges and payments will show here.</p>'}
    </div>
    <button type="button" class="btn ghost" id="logoutBtn">${icon('logout')} Log out</button>`;
  bindMore(app);
  document.getElementById('notifToggle').addEventListener('change', async (e) => {
    try {
      await api('/account/notifications', { method: 'POST', body: { enabled: e.target.checked } });
      toast(e.target.checked ? 'Emails on' : 'Emails off');
    } catch (err) { e.target.checked = !e.target.checked; toast(err.message, { error: true }); }
  });
  onTap(document.getElementById('logoutBtn'), async () => {
    await api('/logout', { method: 'POST' });
    state.me = null;
    invalidate();
    route('#/login');
  });
};

// Admin screens are code-split: members never download them.
views.admin = async (ctx) => (await import('./admin.js')).default(app, ctx);
views.mine = async (ctx) => (await import('./mine.js')).default(app, ctx);

// ---------- boot ----------
render();
