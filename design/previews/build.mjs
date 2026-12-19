// Generates the Phase 2 static previews. Same data, two directions.
//   node design/previews/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url));

// ---------- shared fake data (no real members) ----------
const members = [
  ['Alex', 5000], ['Jake', 2500], ['Carl', -2500], ['Brad', 7500], ['Jesse', 0],
  ['Sam', 5000], ['Tom', 2500], ['Mia', -2500], ['Liam', 7500], ['Zoe', 0], ['Ben', 5000],
];
const games = [
  [[1, 6, 7, 10, 18, 32, 33], 3], [[4, 9, 12, 16, 22, 30, 34], 12], [[1, 16, 21, 22, 26, 29, 33], 14],
  [[12, 18, 23, 24, 26, 33, 35], 16], [[1, 4, 10, 13, 16, 27, 30], 1], [[5, 6, 10, 24, 26, 31, 34], 3],
  [[5, 6, 10, 13, 27, 31, 34], 8], [[6, 8, 14, 26, 27, 31, 32], 15], [[11, 14, 19, 25, 30, 31, 34], 6],
  [[2, 9, 12, 18, 21, 33, 35], 7],
];
const official = { numbers: [4, 9, 12, 20, 25, 28, 31], pb: 12 };
const history = [
  { date: 'Thu 10 Dec', n: 1599, games: 10, cost: 29400, result: [4, 9, 12, 20, 25, 28, 31], pb: 12, best: '3 + PB', won: 1825, status: 'winner' },
  { date: 'Thu 3 Dec', n: 1598, games: 10, cost: 29400, result: [2, 7, 15, 20, 24, 28, 35], pb: 5, best: '2', won: 0, status: 'no-win' },
  { date: 'Thu 26 Nov', n: 1597, games: 12, cost: 32400, result: [1, 8, 11, 19, 23, 30, 31], pb: 17, best: '2 + PB', won: 1145, status: 'winner' },
  { date: 'Thu 19 Nov', n: 1596, games: 10, cost: 29400, result: [6, 13, 14, 22, 27, 29, 34], pb: 9, best: '3', won: 0, status: 'no-win' },
  { date: 'Thu 12 Nov', n: 1595, games: 10, cost: 29400, result: [3, 5, 16, 21, 25, 32, 33], pb: 2, best: '3 + PB', won: 1825, status: 'winner' },
];
const money = (c) => (c < 0 ? '-' : '') + '$' + (Math.abs(c) / 100).toLocaleString('en-AU', { minimumFractionDigits: 2 });
const short = (c) => (c < 0 ? '-' : '') + '$' + (Math.abs(c) / 100);
const pad = (n) => String(n).padStart(2, '0');
const matchOf = (g, pb) => ({ m: g.filter((n) => official.numbers.includes(n)), pb: pb === official.pb });
const division = ({ m, pb }) => ({ '7t': 1, '7f': 2, '6t': 3, '6f': 4, '5t': 5, '4t': 6, '5f': 7, '3t': 8, '2t': 9 })[`${m.length}${pb ? 't' : 'f'}`] || null;

// ---------- icons (inline SVG, 24 box, stroke) ----------
const I = {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/><path d="M10 20v-6h4v6"/>',
  ticket: '<path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4Z"/><path d="M9 6v12" stroke-dasharray="2 2"/>',
  history: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
  crown: '<path d="m4 8 4.5 4L12 6l3.5 6L20 8l-1.5 10h-13L4 8Z"/>',
  tool: '<path d="M14.5 4.5a4 4 0 0 0-4.8 5.3L4 15.5V20h4.5l5.7-5.7a4 4 0 0 0 5.3-4.8l-2.7 2.7-2.6-.7-.7-2.6 2.7-2.7Z"/>',
  trophy: '<path d="M7 4h10v4a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/><path d="M12 13v4M8 21h8M9 17h6"/>',
  bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6l1-7Z"/>',
  arrow: '<path d="m9 6 6 6-6 6"/>',
  check: '<path d="m5 12 4.5 4.5L19 7"/>',
  wait: '<circle cx="12" cy="12" r="8.5"/><path d="M12 8v4h3"/>',
};
const ico = (k, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
const nav = (active) => `<nav class="nav" aria-label="Main">${[['home', 'Home'], ['ticket', 'Ticket'], ['history', 'Results'], ['user', 'Account'], ['crown', 'Mine'], ['tool', 'Admin']]
  .map(([k, l]) => `<a href="#" ${k === active ? 'class="on" aria-current="page"' : ''}>${ico(k)}<span>${l}</span></a>`).join('')}</nav>`;

const page = ({ title, css, body, fonts }) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title}</title>
${fonts}
<style>
*{box-sizing:border-box;margin:0}
.frame{min-height:100vh}
@media (min-width:520px){body.framed{background:#2a2a2e;display:grid;place-items:start center;padding:40px 0}
 body.framed .frame{width:390px;min-height:844px;border-radius:44px;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.5);border:10px solid #111;position:relative}}
${css}
</style></head><body class="framed"><div class="frame">${body}</div></body></html>`;

// =====================================================================
// Direction A: refined navy + gold ticket stub
// =====================================================================
const A = {
  fonts: `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Barlow:wght@400;500;600;700&family=Barlow+Semi+Condensed:wght@600;700&display=swap" rel="stylesheet">`,
  css: `
:root{--bg:#0a0e1c;--sur:#121829;--sur2:#19203a;--line:#242d4a;--text:#edebe3;--mute:#8f98b4;--gold:#e5b94d;--gold2:#c4951f;--ink:#17120a;--green:#39d98a;--red:#ff6c57;--blue:#6fb6ff;--r:18px;--r2:12px;--navh:64px}
body{background:var(--bg);color:var(--text);font:15px/1.45 Barlow,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.frame{background:var(--bg)}
.wrap{padding:14px 16px calc(var(--navh) + 28px);max-width:480px;margin:0 auto}
.h-display{font-family:Anton,Impact,sans-serif;font-weight:400;letter-spacing:.03em;text-transform:uppercase}
.top{display:flex;align-items:center;justify-content:space-between;padding:6px 2px 14px}
.brand{display:flex;align-items:center;gap:10px}
.brand .mark{width:34px;height:34px;border-radius:10px;background:linear-gradient(150deg,#f4d684,var(--gold2));display:grid;place-items:center;color:var(--ink)}
.brand .mark .ic{width:20px;height:20px}
.brand b{display:block;font:400 17px/1 Anton,sans-serif;letter-spacing:.04em;text-transform:uppercase;color:var(--gold)}
.brand small{display:block;color:var(--mute);font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin-top:3px}
.avatar{width:34px;height:34px;border-radius:50%;background:var(--sur2);border:1px solid var(--line);display:grid;place-items:center;font-weight:700;font-size:13px;color:var(--gold)}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px}
.tile{background:var(--sur);border:1px solid var(--line);border-radius:var(--r);padding:14px 14px 12px}
.tile .lab{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--mute);font-weight:600}
.tile .val{font-family:Anton,sans-serif;font-size:30px;line-height:1.05;margin-top:6px;color:var(--gold);font-variant-numeric:tabular-nums}
.tile .val.ok{color:var(--green)}.tile .val.low{color:var(--red)}
.tile .sub{color:var(--mute);font-size:12px;margin-top:6px}
.card{background:var(--sur);border:1px solid var(--line);border-radius:var(--r);padding:14px;margin-bottom:10px}
.card h2{font:600 12px/1 'Barlow Semi Condensed',Barlow,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--mute);display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}
.chip{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;padding:5px 10px;border-radius:999px;border:1px solid var(--line);color:var(--mute);background:var(--bg)}
.chip .ic{width:13px;height:13px}
.chip.wait{color:var(--gold);border-color:rgba(229,185,77,.45)}.chip.win{color:var(--ink);background:var(--gold);border-color:var(--gold2)}.chip.res{color:var(--blue);border-color:rgba(111,182,255,.45)}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.mb{background:var(--sur2);border:1px solid var(--line);border-radius:var(--r2);padding:8px 4px;text-align:center;min-width:0}
.mb b{display:block;font-size:11px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mb span{display:block;font-family:Anton,sans-serif;font-size:14px;margin-top:3px;color:var(--green);letter-spacing:.02em}
.mb.low{background:rgba(255,108,87,.1);border-color:rgba(255,108,87,.55)}.mb.low span,.mb.low b{color:var(--red)}
.mb.flat span{color:var(--gold)}
.total{display:flex;justify-content:space-between;color:var(--mute);font-size:12px;margin-top:10px;padding-top:10px;border-top:1px dashed var(--line)}
.total b{color:var(--text);font-family:Anton,sans-serif;font-size:15px;letter-spacing:.03em}
/* ticket stub */
.stub{position:relative;border-radius:var(--r);background:linear-gradient(165deg,#f7dc8a 0%,#e5b94d 45%,#c79a2a 100%);color:var(--ink);padding:16px 16px 14px;margin-bottom:10px;box-shadow:0 14px 34px rgba(197,150,38,.22)}
.stub .head{display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:12px}
.stub .head .t{font-family:Anton,sans-serif;font-size:22px;letter-spacing:.03em;text-transform:uppercase}
.stub .head .d{font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.1em;opacity:.7;margin-top:2px}
.stub .head .r{text-align:right;font-size:12px;font-weight:700;line-height:1.5;opacity:.85}
.perf{position:relative;height:0;border-top:2px dashed rgba(23,18,10,.35);margin:0 -16px 8px}
.perf::before,.perf::after{content:"";position:absolute;top:-11px;width:22px;height:22px;border-radius:50%;background:var(--bg)}
.perf::before{left:-11px}.perf::after{right:-11px}
.line{display:flex;align-items:center;gap:5px;padding:6px 0}
.line .g{width:22px;flex:none;font-size:11px;font-weight:700;opacity:.6}
.ball{width:30px;height:30px;flex:none;border-radius:50%;display:grid;place-items:center;font:400 13px/1 Anton,sans-serif;background:#1c2340;color:#fff;box-shadow:inset 0 -3px 5px rgba(0,0,0,.35),inset 0 2px 3px rgba(255,255,255,.14)}
.stub .ball{background:#24293f}
.ball.pb{background:#fff;color:var(--ink);box-shadow:inset 0 0 0 2px var(--gold2);margin-left:6px}
.ball.hit{background:linear-gradient(180deg,#52e39a,#1f8a52);color:#06220f;font-weight:700}
.ball.pb.hit{background:linear-gradient(180deg,#f9e29a,var(--gold2));box-shadow:inset 0 0 0 2px #8a6d13}
.line.res{gap:4px}.line.res .ball{width:27px;height:27px;font-size:12px}.line.res .ball.pb{margin-left:4px}
.cnt{margin-left:auto;font-size:10px;font-weight:700;opacity:.55;min-width:34px;text-align:right;white-space:nowrap}
.cnt.hot{opacity:1;color:#1f8a52}
.stub .foot{display:flex;justify-content:space-between;font-size:12px;font-weight:700;margin-top:10px;padding-top:10px;border-top:1px dashed rgba(23,18,10,.3)}
.banner{display:flex;gap:12px;align-items:center;background:linear-gradient(160deg,rgba(229,185,77,.28),rgba(229,185,77,.06));border:1px solid var(--gold);border-radius:var(--r);padding:14px;margin-bottom:10px}
.banner .ic{width:36px;height:36px;color:var(--gold);flex:none}
.banner .amt{font-family:Anton,sans-serif;font-size:32px;color:var(--gold);line-height:1}
.banner .lab{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--gold);font-weight:700}
.banner .sub{color:var(--text);font-size:12px;margin-top:3px}
.off{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.off .lab{width:100%;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--mute);font-weight:600;margin-bottom:4px}
.row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 0;border-bottom:1px solid var(--line)}
.row:last-child{border-bottom:0;padding-bottom:0}.row:first-of-type{padding-top:0}
.row .p{font-weight:600}.row .s{color:var(--mute);font-size:12px;margin-top:2px}
.row .amt{font-family:Anton,sans-serif;font-size:17px;color:var(--gold);letter-spacing:.02em}
.row .amt.zero{color:var(--mute);font-family:Barlow;font-weight:600;font-size:13px}
.row .ic.arrow{width:18px;height:18px;color:var(--mute);flex:none}
.mini{display:flex;gap:4px;margin-top:7px}
.mini .ball{width:24px;height:24px;font-size:11px}
.mini .ball.pb{margin-left:3px}
.mute{color:var(--mute);font-size:13px}
.sk{height:14px;border-radius:7px;background:linear-gradient(90deg,var(--sur2),#222b4a,var(--sur2));background-size:200% 100%;animation:sk 1.3s infinite}
@keyframes sk{to{background-position:-200% 0}}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:48px;padding:0 18px;border-radius:14px;font:400 16px/1 Anton,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--ink);background:linear-gradient(180deg,#efc866,var(--gold2));border:0;width:100%}
.btn.ghost{background:var(--sur2);color:var(--text);border:1px solid var(--line)}
.nav{position:absolute;left:0;right:0;bottom:0;height:calc(var(--navh) + env(safe-area-inset-bottom));padding-bottom:env(safe-area-inset-bottom);background:rgba(12,17,32,.92);backdrop-filter:blur(14px);border-top:1px solid var(--line);display:flex}
@media (max-width:519px){.nav{position:fixed}}
.nav a{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;color:var(--mute);text-decoration:none;font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
.nav a .ic{width:22px;height:22px}
.nav a.on{color:var(--gold)}
.ic{width:20px;height:20px}
@media (max-width:374px){.ball{width:27px;height:27px;font-size:12px}}
@media (prefers-reduced-motion:reduce){.sk{animation:none}}
`,
};

const headA = (initial = 'A') => `<header class="top"><div class="brand"><div class="mark">${ico('bolt')}</div><div><b>Work Lotto</b><small>Thursday Powerball</small></div></div><div class="avatar" aria-label="Account">${initial}</div></header>`;

const lineA = (g, pb, i, withResult) => {
  const mt = withResult ? matchOf(g, pb) : null;
  const d = mt ? division(mt) : null;
  return `<div class="line${mt ? ' res' : ''}"><span class="g">G${i + 1}</span>${g.map((n) => `<span class="ball${mt && mt.m.includes(n) ? ' hit' : ''}">${n}</span>`).join('')}<span class="ball pb${mt && mt.pb ? ' hit' : ''}">${pb}</span>${mt ? `<span class="cnt${d ? ' hot' : ''}">${mt.m.length}${mt.pb ? '+PB' : ''}</span>` : ''}</div>`;
};
const stubA = (withResult, date, drawNo) => `<section class="stub" aria-label="This week's ticket">
  <div class="head"><div><div class="t">Powerball</div><div class="d">${date}</div></div><div class="r">${games.length} games<br>${money(29400)}<br>Full ticket</div></div>
  <div class="perf"></div>
  ${games.map(([g, pb], i) => lineA(g, pb, i, withResult)).join('')}
  <div class="foot"><span>Draw #${drawNo}</span><span>${withResult ? 'Checked' : 'Good luck, legends'}</span></div></section>`;

const homeA = page({
  title: 'A · Home', fonts: A.fonts, css: A.css, body: `<div class="wrap">${headA()}
  <div class="tiles"><div class="tile"><div class="lab">Kitty</div><div class="val">$1,284.50</div><div class="sub">$600 prepaid · $684.50 winnings</div></div>
  <div class="tile"><div class="lab">My balance</div><div class="val ok">$50.00</div><div class="sub">2 draws covered</div></div></div>
  <div class="card"><h2>This week <span class="chip wait">${ico('wait')}Waiting for draw</span></h2><p class="mute">Results go up Thursday night. Your balls light up on their own.</p></div>
  ${stubA(false, 'Thu 17 Dec 2026', 1600)}
  <div class="card"><h2>The syndicate <span class="mute" style="letter-spacing:0;text-transform:none;font-weight:500">11 in</span></h2>
  <div class="grid">${members.map(([n, b]) => `<div class="mb${b <= 0 ? ' low' : b <= 2500 ? ' flat' : ''}"><b>${n}</b><span>${short(b)}</span></div>`).join('')}</div>
  <div class="total"><span>Everyone's money in</span><b>${money(members.reduce((s, m) => s + m[1], 0))}</b></div></div>
  <div class="card"><h2>Loading state</h2><div class="sk" style="width:60%"></div><div class="sk" style="width:85%;margin-top:10px"></div><div class="sk" style="width:40%;margin-top:10px"></div></div>
  </div>${nav('home')}`,
});

const resultsA = page({
  title: 'A · Results', fonts: A.fonts, css: A.css, body: `<div class="wrap">${headA()}
  <div class="card"><h2>Thu 10 Dec 2026 <span class="chip win">${ico('trophy')}Winner</span></h2>
   <div class="off"><span class="lab">Official numbers</span>${official.numbers.map((n) => `<span class="ball">${n}</span>`).join('')}<span class="ball pb">${official.pb}</span></div></div>
  <div class="banner">${ico('trophy')}<div><div class="lab">We won</div><div class="amt">$18.25</div><div class="sub">Game 2 · Division 8 · 3 numbers + Powerball · banked to the kitty</div></div></div>
  ${stubA(true, 'Thu 10 Dec 2026', 1599)}
  <div class="card"><h2>Past draws</h2>
  ${history.slice(1).map((h) => `<div class="row"><div><div class="p">${h.date} <span class="mute">· #${h.n}</span></div><div class="s">${h.games} games · ${money(h.cost)} · best line ${h.best}</div><div class="mini">${h.result.map((n) => `<span class="ball">${n}</span>`).join('')}<span class="ball pb">${h.pb}</span></div></div><div style="text-align:right"><div class="amt${h.won ? '' : ' zero'}">${h.won ? money(h.won) : 'No win'}</div></div></div>`).join('')}
  <div style="margin-top:14px"><button class="btn ghost">Show earlier draws</button></div></div>
  </div>${nav('history')}`,
});

// =====================================================================
// Direction B: "Newsagent" — printed ticket on paper, ink + red stamp
// =====================================================================
const B = {
  fonts: `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet">`,
  css: `
:root{--paper:#f3eee3;--card:#fffdf7;--ink:#171610;--ink2:#514d3f;--mute:#8a8574;--rule:#dcd5c4;--red:#d9472c;--red2:#b8341c;--green:#1d8a4d;--gold:#c79a2e;--r:14px;--navh:64px}
body{background:var(--paper);color:var(--ink);font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
.frame{background:var(--paper)}
.wrap{padding:0 14px calc(var(--navh) + 28px);max-width:480px;margin:0 auto}
.cond{font-family:'Barlow Condensed',Impact,sans-serif;font-weight:800;text-transform:uppercase;letter-spacing:.01em}
.mono{font-family:'JetBrains Mono',ui-monospace,Menlo,monospace;font-variant-numeric:tabular-nums}
.masthead{background:var(--ink);color:var(--paper);margin:0 -14px 14px;padding:14px 16px 12px;display:flex;align-items:flex-end;justify-content:space-between}
.masthead .t{font-family:'Barlow Condensed',sans-serif;font-weight:800;font-size:26px;line-height:.95;text-transform:uppercase;letter-spacing:.01em}
.masthead .t em{font-style:normal;color:var(--red);display:block;font-size:13px;letter-spacing:.2em;margin-top:5px;font-weight:700}
.masthead .edition{font-family:'JetBrains Mono',monospace;font-size:11px;color:#b9b4a4;text-align:right;line-height:1.5}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px}
.tile{background:var(--card);border:1.5px solid var(--ink);border-radius:var(--r);padding:12px 14px;box-shadow:3px 3px 0 var(--ink)}
.tile .lab{font-family:'Barlow Condensed',sans-serif;font-weight:700;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--ink2)}
.tile .val{font-family:'Barlow Condensed',sans-serif;font-weight:800;font-size:34px;line-height:1;margin-top:4px;font-variant-numeric:tabular-nums}
.tile .val.ok{color:var(--green)}.tile .val.low{color:var(--red)}
.tile .sub{font-size:12px;color:var(--mute);margin-top:5px}
.card{background:var(--card);border:1px solid var(--rule);border-radius:var(--r);padding:14px;margin-bottom:12px}
.card h2{font-family:'Barlow Condensed',sans-serif;font-weight:800;font-size:18px;text-transform:uppercase;letter-spacing:.02em;display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
.stamp{display:inline-block;font-family:'Barlow Condensed',sans-serif;font-weight:800;font-size:12px;letter-spacing:.14em;text-transform:uppercase;padding:4px 8px;border:2px solid currentColor;border-radius:4px;color:var(--red);transform:rotate(-3deg)}
.stamp.wait{color:var(--ink2)}.stamp.ok{color:var(--green)}
/* receipt */
.receipt{position:relative;background:var(--card);margin:0 6px 18px;padding:16px 16px 22px;border-radius:4px 4px 0 0;box-shadow:0 10px 24px rgba(23,22,16,.12);font-family:'JetBrains Mono',ui-monospace,monospace}
.receipt::after{content:"";position:absolute;left:0;right:0;bottom:-10px;height:10px;background:linear-gradient(135deg,var(--card) 50%,transparent 50%) 0 0/14px 10px,linear-gradient(225deg,var(--card) 50%,transparent 50%) 7px 0/14px 10px}
.receipt .rh{text-align:center;border-bottom:1px dashed var(--ink);padding-bottom:10px;margin-bottom:8px}
.receipt .rh .big{font-family:'Barlow Condensed',sans-serif;font-weight:800;font-size:28px;text-transform:uppercase;letter-spacing:.04em;line-height:1}
.receipt .rh .sm{font-size:11px;color:var(--ink2);margin-top:6px;letter-spacing:.04em}
.receipt .meta{display:flex;justify-content:space-between;font-size:11px;color:var(--ink2);padding:6px 0;border-bottom:1px dashed var(--rule)}
.rl{display:flex;align-items:center;gap:4px;padding:7px 0;border-bottom:1px dotted var(--rule);font-size:14px}
.rl:last-of-type{border-bottom:0}
.rl .g{width:20px;flex:none;font-size:11px;color:var(--mute)}
.n{width:28px;height:28px;flex:none;display:grid;place-items:center;border-radius:50%;font-weight:700;font-size:13px;border:1.5px solid var(--ink);color:var(--ink)}
.n.hit{background:var(--ink);color:var(--paper)}
.n.pb{border-color:var(--red);color:var(--red);margin-left:6px;border-width:2px}
.n.pb.hit{background:var(--red);color:#fff}
.rl.res{gap:3px}.rl.res .n{width:25px;height:25px;font-size:11px}.rl.res .n.pb{margin-left:4px}
.rl .cnt{margin-left:auto;font-size:10px;color:var(--mute);min-width:38px;text-align:right;white-space:nowrap}
.rl .cnt.hot{color:var(--red);font-weight:700}
.receipt .rf{margin-top:10px;padding-top:10px;border-top:1px dashed var(--ink);display:flex;justify-content:space-between;font-size:11px;color:var(--ink2)}
.barcode{height:28px;margin-top:10px;background:repeating-linear-gradient(90deg,var(--ink) 0 2px,transparent 2px 4px,var(--ink) 4px 5px,transparent 5px 8px,var(--ink) 8px 11px,transparent 11px 13px)}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.mb{border:1px solid var(--rule);border-radius:10px;padding:7px 4px;text-align:center;background:var(--paper)}
.mb b{display:block;font-size:11px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mb span{display:block;font-family:'JetBrains Mono',monospace;font-size:13px;font-weight:700;margin-top:2px;color:var(--green)}
.mb.flat span{color:var(--gold)}
.mb.low{background:#fbe9e4;border-color:var(--red)}.mb.low span,.mb.low b{color:var(--red2)}
.total{display:flex;justify-content:space-between;font-size:12px;color:var(--ink2);margin-top:10px;padding-top:10px;border-top:1px dashed var(--rule)}
.total b{font-family:'JetBrains Mono',monospace;font-size:14px;color:var(--ink)}
.win{background:var(--ink);color:var(--paper);border-radius:var(--r);padding:14px 16px;margin-bottom:12px;display:flex;align-items:center;gap:14px}
.win .amt{font-family:'Barlow Condensed',sans-serif;font-weight:800;font-size:40px;line-height:1;color:#fff}
.win .lab{font-family:'Barlow Condensed',sans-serif;font-weight:700;font-size:12px;letter-spacing:.18em;text-transform:uppercase;color:var(--red)}
.win .sub{font-size:12px;color:#c9c4b3;margin-top:4px}
.win .ic{width:34px;height:34px;color:var(--red);flex:none}
.off{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
.off .lab{width:100%;font-family:'Barlow Condensed',sans-serif;font-weight:700;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--ink2);margin-bottom:6px}
.row{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;padding:12px 0;border-bottom:1px dashed var(--rule)}
.row:last-child{border-bottom:0;padding-bottom:0}.row:first-of-type{padding-top:0}
.row .p{font-family:'Barlow Condensed',sans-serif;font-weight:800;font-size:17px;text-transform:uppercase}
.row .p small{font-family:'JetBrains Mono',monospace;font-weight:500;font-size:11px;color:var(--mute);text-transform:none;margin-left:6px}
.row .s{font-size:12px;color:var(--mute);margin-top:2px}
.row .amt{font-family:'JetBrains Mono',monospace;font-weight:700;font-size:15px;color:var(--green);white-space:nowrap}
.row .amt.zero{color:var(--mute);font-weight:500;font-size:12px}
.mini{display:flex;gap:3px;margin-top:7px}
.mini .n{width:23px;height:23px;font-size:11px;border-width:1px}
.mini .n.pb{margin-left:3px;border-width:1.5px}
.mute{color:var(--mute);font-size:13px}
.sk{height:14px;border-radius:7px;background:linear-gradient(90deg,#ebe5d6,#f7f3ea,#ebe5d6);background-size:200% 100%;animation:sk 1.3s infinite}
@keyframes sk{to{background-position:-200% 0}}
.btn{display:inline-flex;align-items:center;justify-content:center;height:48px;width:100%;border-radius:12px;border:2px solid var(--ink);background:var(--ink);color:var(--paper);font-family:'Barlow Condensed',sans-serif;font-weight:800;font-size:17px;letter-spacing:.06em;text-transform:uppercase}
.btn.ghost{background:transparent;color:var(--ink)}
.nav{position:absolute;left:0;right:0;bottom:0;height:calc(var(--navh) + env(safe-area-inset-bottom));padding-bottom:env(safe-area-inset-bottom);background:var(--card);border-top:1.5px solid var(--ink);display:flex}
@media (max-width:519px){.nav{position:fixed}}
.nav a{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;color:var(--ink2);text-decoration:none;font-family:'Barlow Condensed',sans-serif;font-weight:700;font-size:11px;letter-spacing:.08em;text-transform:uppercase}
.nav a .ic{width:22px;height:22px}
.nav a.on{color:var(--red)}
.ic{width:20px;height:20px}
@media (max-width:374px){.n{width:26px;height:26px;font-size:12px}}
@media (prefers-reduced-motion:reduce){.sk{animation:none}}
`,
};

const headB = (edition) => `<header class="masthead"><div class="t">Work Lotto<em>Thursday Powerball</em></div><div class="edition">${edition}</div></header>`;
const lineB = (g, pb, i, withResult) => {
  const mt = withResult ? matchOf(g, pb) : null;
  const d = mt ? division(mt) : null;
  return `<div class="rl${mt ? ' res' : ''}"><span class="g">${pad(i + 1)}</span>${g.map((n) => `<span class="n${mt && mt.m.includes(n) ? ' hit' : ''}">${pad(n)}</span>`).join('')}<span class="n pb${mt && mt.pb ? ' hit' : ''}">${pad(pb)}</span>${mt ? `<span class="cnt${d ? ' hot' : ''}">${d ? 'DIV ' + d : mt.m.length + (mt.pb ? '+PB' : '')}</span>` : ''}</div>`;
};
const receiptB = (withResult, date, drawNo) => `<section class="receipt" aria-label="This week's ticket">
  <div class="rh"><div class="big">Powerball</div><div class="sm">${date} · DRAW ${drawNo}</div></div>
  <div class="meta"><span>${games.length} GAMES · STD</span><span>FULL TICKET 1/1</span><span>${money(29400)}</span></div>
  ${games.map(([g, pb], i) => lineB(g, pb, i, withResult)).join('')}
  <div class="rf"><span>${withResult ? 'CHECKED AGAINST OFFICIAL RESULT' : 'NOT YET DRAWN'}</span><span>${withResult ? '1 WIN' : 'GOOD LUCK'}</span></div>
  <div class="barcode" aria-hidden="true"></div></section>`;

const homeB = page({
  title: 'B · Home', fonts: B.fonts, css: B.css, body: `<div class="wrap">${headB('No. 1600<br>Thu 17 Dec 2026')}
  <div class="tiles"><div class="tile"><div class="lab">Kitty</div><div class="val">$1,284<span style="font-size:20px">.50</span></div><div class="sub">$600 prepaid · $684.50 won</div></div>
  <div class="tile"><div class="lab">My balance</div><div class="val ok">$50<span style="font-size:20px">.00</span></div><div class="sub">2 draws covered</div></div></div>
  <div class="card"><h2>This week <span class="stamp wait">Not yet drawn</span></h2><p class="mute">Numbers come through Thursday night. We check every line for you.</p></div>
  ${receiptB(false, 'THU 17 DEC 2026', 1600)}
  <div class="card"><h2>The syndicate <span class="mono" style="font-size:12px;font-weight:500;color:var(--mute)">11 IN</span></h2>
  <div class="grid">${members.map(([n, b]) => `<div class="mb${b <= 0 ? ' low' : b <= 2500 ? ' flat' : ''}"><b>${n}</b><span>${short(b)}</span></div>`).join('')}</div>
  <div class="total"><span>Everyone's money in</span><b>${money(members.reduce((s, m) => s + m[1], 0))}</b></div></div>
  <div class="card"><h2>Loading state</h2><div class="sk" style="width:60%"></div><div class="sk" style="width:85%;margin-top:10px"></div><div class="sk" style="width:40%;margin-top:10px"></div></div>
  </div>${nav('home')}`,
});

const resultsB = page({
  title: 'B · Results', fonts: B.fonts, css: B.css, body: `<div class="wrap">${headB('Results<br>Thu 10 Dec 2026')}
  <div class="card"><h2>Draw 1599 <span class="stamp">Winner</span></h2>
   <div class="off"><span class="lab">Official numbers</span>${official.numbers.map((n) => `<span class="n hit">${pad(n)}</span>`).join('')}<span class="n pb hit">${pad(official.pb)}</span></div></div>
  <div class="win">${ico('trophy')}<div><div class="lab">We won</div><div class="amt">$18.25</div><div class="sub">Game 02 · Division 8 · 3 numbers + Powerball · banked to the kitty</div></div></div>
  ${receiptB(true, 'THU 10 DEC 2026', 1599)}
  <div class="card"><h2>Past draws</h2>
  ${history.slice(1).map((h) => `<div class="row"><div><div class="p">${h.date}<small>#${h.n}</small></div><div class="s">${h.games} games · ${money(h.cost)} · best line ${h.best}</div><div class="mini">${h.result.map((n) => `<span class="n">${pad(n)}</span>`).join('')}<span class="n pb">${pad(h.pb)}</span></div></div><div class="amt${h.won ? '' : ' zero'}">${h.won ? money(h.won) : 'No win'}</div></div>`).join('')}
  <div style="margin-top:14px"><button class="btn ghost">Show earlier draws</button></div></div>
  </div>${nav('history')}`,
});

for (const [name, html] of [['a-navy-home', homeA], ['a-navy-results', resultsA], ['b-paper-home', homeB], ['b-paper-results', resultsB]]) {
  fs.writeFileSync(path.join(out, name + '.html'), html);
}
console.log('wrote 4 previews');
