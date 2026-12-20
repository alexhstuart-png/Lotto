// Resend email sending. RESEND_API_KEY lives only in Netlify env vars.
// Every send is recorded in email_logs (which also powers reminder dedupe).

import { supabase, T } from './db.mjs';
import { gameFor } from './games.mjs';

const RESEND_URL = 'https://api.resend.com/emails';

function fromAddress() {
  return process.env.EMAIL_FROM || 'Work Lotto <onboarding@resend.dev>';
}

export function formatMoney(cents) {
  const sign = cents < 0 ? '-' : '';
  return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

/**
 * Send one email via Resend and log it. Never throws — returns
 * { sent: boolean } so callers (especially scheduled functions) keep going.
 */
export async function sendEmail({ to, subject, html, type, memberId = null, drawId = null, meta = null }) {
  let status = 'failed';
  let resendId = null;
  // EMAIL_DRY_RUN=1 (set for branch and preview deploys in netlify.toml):
  // nothing reaches Resend; the attempt is still logged so the UI behaves.
  if (process.env.EMAIL_DRY_RUN === '1') {
    console.log(`[dry run] would email "${subject}" to ${to}`);
    return { sent: true, dry_run: true };
  }
  try {
    const key = process.env.RESEND_API_KEY;
    if (!key) throw new Error('RESEND_API_KEY not configured');
    const res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: fromAddress(), to: [to], subject, html }),
    });
    if (res.ok) {
      const body = await res.json().catch(() => ({}));
      resendId = body.id ?? null;
      status = 'sent';
    } else {
      const text = await res.text().catch(() => '');
      console.error(`Resend ${res.status} sending "${subject}" to ${to}: ${text.slice(0, 300)}`);
    }
  } catch (err) {
    console.error(`Email send error ("${subject}" to ${to}):`, err.message);
  }
  try {
    await supabase().from(T('email_logs')).insert({
      type,
      member_id: memberId,
      draw_id: drawId,
      to_email: to,
      subject,
      status,
      resend_id: resendId,
      meta,
    });
  } catch (err) {
    console.error('email_logs insert failed:', err.message);
  }
  return { sent: status === 'sent' };
}

// ---------------------------------------------------------------------------
// Templates — simple, email-client-safe inline styles.
// ---------------------------------------------------------------------------

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function ballRow(numbers, powerball, powerhit = false) {
  const main = numbers
    .map((n) => `<span style="display:inline-block;width:28px;height:28px;line-height:28px;border-radius:50%;background:#1d2540;color:#fff;text-align:center;font-weight:bold;margin-right:4px;">${n}</span>`)
    .join('');
  // Games without a Powerball (Saturday Lotto, Oz Lotto, Set for Life, Medley)
  if (!powerhit && (powerball === null || powerball === undefined)) return main;
  const pb = powerhit
    ? `<span style="display:inline-block;padding:0 8px;height:28px;line-height:28px;border-radius:14px;background:#c9a227;color:#141414;text-align:center;font-weight:bold;font-size:12px;">ALL 1-20</span>`
    : `<span style="display:inline-block;width:28px;height:28px;line-height:28px;border-radius:50%;background:#c9a227;color:#141414;text-align:center;font-weight:bold;">${powerball}</span>`;
  return `${main}<span style="margin:0 6px;color:#888;">PB</span>${pb}`;
}

/**
 * The voice every email is written in. Comes from settings (host_name,
 * host_title, host_emoji) so whoever is running the syndicate signs the
 * emails; falls back to the founder.
 */
export function personaFrom(settings = null) {
  const name = (settings?.host_name || 'Stu').trim();
  const title = (settings?.host_title || 'Lotto Lord').trim();
  const emoji = (settings?.host_emoji || '👑').trim();
  return {
    name, title, emoji,
    heading: `${title.toUpperCase()} ${emoji}`,
    // "Stu aka the Lotto Lord", "Harley aka the Winning Wombat"
    signoff: `${name} aka the ${title.replace(/^the\s+/i, '')}`,
  };
}

/** Plain text (paragraphs separated by blank lines) -> safe email HTML. */
function paragraphs(text) {
  return String(text || '').trim().split(/\n\s*\n/).map((p) => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('');
}

const wrap = (inner, title = 'WORK LOTTO SYNDICATE') => `
  <div style="font-family:Arial,Helvetica,sans-serif;background:#0e1220;padding:24px;color:#e8e6df;">
    <div style="max-width:560px;margin:0 auto;background:#161c30;border-radius:12px;padding:24px;border:1px solid #2a3352;">
      <h1 style="font-family:Impact,Arial Black,sans-serif;color:#e9c46a;letter-spacing:1px;margin:0 0 16px;">${title}</h1>
      ${inner}
      <p style="color:#8b93ad;font-size:12px;margin-top:24px;">You're receiving this because you're a member of the work lotto syndicate. Manage notifications from your Account page.</p>
    </div>
  </div>`;

function formatDrawDate(isoDate) {
  const d = new Date(isoDate + 'T12:00:00+08:00');
  return d.toLocaleDateString('en-AU', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Perth',
  });
}

export function ticketPublishedEmail({ memberName, drawDate, games, costCents, kittyCents, balanceCents = null, weeklyChargeCents = 2500, share = null, persona = null, gameType = 'powerball' }) {
  const who = persona || personaFrom();
  const game = gameFor(gameType);
  // Share per line (falls back to the ticket's); mixed tickets get a divider
  // row per block and a one-line explanation.
  const shareOf = (g) => ({ held: g.shares_held ?? share?.held ?? 1, total: g.shares_total ?? share?.total ?? 1 });
  const shareKey = (sh) => (sh.total > 1 && sh.held !== sh.total ? `${sh.held}/${sh.total}` : 'full');
  const groups = new Map();
  for (const g of games) { const k = shareKey(shareOf(g)); groups.set(k, (groups.get(k) || 0) + 1); }
  const partial = [...groups.keys()].filter((k) => k !== 'full');
  const shareLine = partial.length === 0 ? '' : groups.size === 1
    ? `<p>This one's a <strong style="color:#e9c46a;">syndicate ticket</strong> — we hold <strong>${partial[0].replace('/', ' of ')} shares</strong>, so any prize pays us ${partial[0]} of the dividend.</p>`
    : `<p>Two tickets this week: ${[...groups.entries()].map(([k, n]) => k === 'full' ? `<strong>${n}</strong> full-price line${n === 1 ? '' : 's'}` : `<strong>${n}</strong> line${n === 1 ? '' : 's'} on a <strong>${k} syndicate share</strong>`).join(' and ')}. Prizes on the share lines pay us that fraction of the dividend.</p>`.replace('Two tickets', groups.size === 2 ? 'Two tickets' : `${groups.size} tickets`);
  const dividerRow = (sh, n) => `<tr><td colspan="2" style="padding:10px 0 4px;color:#e9c46a;font-weight:bold;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;">Ticket ${n} — ${shareKey(sh) === 'full' ? 'Full ticket' : `${shareKey(sh)} syndicate share`}</td></tr>`;
  let lastKey = null;
  let blockNo = 0;
  const gameRows = games
    .map((g, i) => {
      const sh = shareOf(g);
      const divider = groups.size > 1 && shareKey(sh) !== lastKey ? dividerRow(sh, ++blockNo) : '';
      lastKey = shareKey(sh);
      return `${divider}<tr><td style="padding:6px 10px 6px 0;color:#8b93ad;">${g.powerhit ? 'PowerHit' : g.numbers.length > game.mains ? `Sys ${g.numbers.length}` : `Game ${i + 1}`}</td><td style="padding:6px 0;">${ballRow(g.numbers, g.powerball, g.powerhit)}</td></tr>`;
    })
    .join('');
  const niceDate = formatDrawDate(drawDate);
  // The host speaks: how much they've got left, or the hard word.
  let balanceBlock = '';
  if (balanceCents !== null) {
    const redBox = (inner) =>
      `<p style="background:rgba(231,111,81,0.12);border:1px solid #e76f51;border-radius:8px;padding:10px 14px;">${inner}</p>`;
    if (balanceCents <= 0) {
      balanceBlock = redBox(`Your personal kitty is <strong style="color:#e76f51;">${formatMoney(balanceCents)}</strong>.
        Pay up — I'm not chasing you… and if we win while you're at \$0 or below, <strong>you're not in</strong>. Simple as that. 🔨`);
    } else if (balanceCents <= weeklyChargeCents) {
      balanceBlock = redBox(`Your personal kitty is <strong style="color:#e76f51;">${formatMoney(balanceCents)}</strong> —
        that's your last draw's worth. Make sure you pay up… I'm not chasing you, and \$0 or below when we win means <strong>you're not in</strong>.`);
    } else {
      const drawsLeft = weeklyChargeCents > 0 ? Math.floor(balanceCents / weeklyChargeCents) : null;
      balanceBlock = `<p>Your personal kitty: <strong style="color:#35c46f;">${formatMoney(balanceCents)}</strong>${drawsLeft ? ` — good for ${drawsLeft} more draw${drawsLeft === 1 ? '' : 's'}. Legend.` : '.'}</p>`;
    }
  }
  return {
    subject: `${who.emoji} ${who.title.toUpperCase()} — ${game.label} numbers are in for ${niceDate}`,
    html: wrap(`
      <p style="font-size:17px;">Yo ${esc(memberName)}, it's ${/^the\s/i.test(who.title) ? '' : 'your '}<strong style="color:#e9c46a;">${esc(who.title)}</strong> here. ${who.emoji}</p>
      <p>Hopefully <em>this</em> is the ticket that retires us all. <strong>${esc(game.label)}</strong>, locked and loaded for
         <strong>${esc(niceDate)}</strong> — feast your eyes:</p>
      <table style="border-collapse:collapse;margin:12px 0;">${gameRows}</table>
      ${shareLine}
      <p>Kitty's sitting at <strong style="color:#e9c46a;">${formatMoney(kittyCents)}</strong>
         (this week's ticket: ${formatMoney(costCents)}).</p>
      ${balanceBlock}
      <p style="font-size:17px;margin-top:20px;">LET'S GO. 🍀</p>
      <p style="color:#8b93ad;">Cheers,<br><strong style="color:#e9c46a;">${esc(who.signoff)}</strong></p>
    `, esc(who.heading)),
  };
}

/**
 * Free-form message from the host to every member (Admin > Message members).
 * The message is plain text; blank lines make paragraphs.
 */
export function announcementEmail({ memberName, subject, message, persona = null }) {
  const who = persona || personaFrom();
  return {
    subject: `${who.emoji} ${subject}`,
    html: wrap(`
      <p style="font-size:17px;">Hi ${esc(memberName)},</p>
      ${paragraphs(message)}
      <p style="color:#8b93ad;margin-top:20px;">Cheers,<br><strong style="color:#e9c46a;">${esc(who.signoff)}</strong></p>
    `, esc(who.heading)),
  };
}

export function reminderEmail({ memberName, balanceCents, weeklyChargeCents, persona = null }) {
  const who = persona || personaFrom();
  return {
    subject: `${who.emoji} Lotto syndicate — payment reminder`,
    html: wrap(`
      <p>Hi ${esc(memberName)},</p>
      <p>Friendly reminder from ${esc(who.title)}: your syndicate balance is <strong style="color:#e76f51;">${formatMoney(balanceCents)}</strong>.</p>
      <p>The weekly ticket is ${formatMoney(weeklyChargeCents)}. Please top up when you get a chance so you stay in the draw.</p>
      <p style="color:#8b93ad;">Cheers,<br><strong style="color:#e9c46a;">${esc(who.signoff)}</strong></p>
    `, esc(who.heading)),
  };
}

export function inviteEmail({ memberName, link, isReset, persona = null }) {
  const who = persona || personaFrom();
  return {
    subject: isReset
      ? 'Reset your Work Lotto Syndicate password'
      : "You're in the syndicate — set your password",
    html: wrap(`
      <p>Hi ${esc(memberName)},</p>
      ${isReset
        ? '<p>A password reset was requested for your Work Lotto Syndicate account.</p>'
        : "<p>You've been added to the work lotto syndicate! Set your password to get started.</p>"}
      <p style="margin:24px 0;">
        <a href="${esc(link)}" style="display:inline-block;background:#e9c46a;color:#1c1503;font-weight:bold;padding:12px 22px;border-radius:8px;text-decoration:none;">Set my password</a>
      </p>
      <p style="color:#8b93ad;font-size:12px;">This link works once and expires in 7 days. If the button doesn't work, paste this into your browser:<br>${esc(link)}</p>
      <p style="color:#8b93ad;">Cheers,<br><strong style="color:#e9c46a;">${esc(who.signoff)}</strong></p>
    `, esc(who.heading)),
  };
}

export function announceWinEmail({ memberName, drawDate, division, amountCents, addedToKitty, persona = null, gameLabel = 'Powerball' }) {
  const who = persona || personaFrom();
  return {
    subject: `${who.emoji} WE WON! ${gameLabel} draw ${esc(drawDate)}`,
    html: wrap(`
      <p>Hi ${esc(memberName)},</p>
      <p style="font-size:18px;">🎉 The syndicate had a winning line in the ${esc(gameLabel)} draw on <strong>${esc(drawDate)}</strong>!</p>
      <p>${division ? `Division ${division} — ` : ''}<strong style="color:#e9c46a;">${formatMoney(amountCents)}</strong>
      ${addedToKitty ? '(added to the kitty)' : ''}</p>
      <p>Open the site to see the winning ticket highlighted.</p>
      <p style="color:#8b93ad;">Cheers,<br><strong style="color:#e9c46a;">${esc(who.signoff)}</strong></p>
    `, esc(who.heading)),
  };
}
