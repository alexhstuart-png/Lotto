// Work Lotto Syndicate API — single catch-all Netlify Function.
// All server-side logic lives here or in ../../lib. Secrets (Supabase service
// role key, Resend key, session secret) come only from Netlify env vars.
// Every admin route re-verifies the admin role from the signed session —
// nothing role-related is ever trusted from the client.

import bcrypt from 'bcryptjs';
import {
  T,
  supabase, must, chargeDb, getSettings, auditLog,
  memberBalanceCents, memberBalancesCents, potCents,
} from '../../lib/db.mjs';
import {
  signSession, sessionCookie, clearSessionCookie, sessionFromRequest,
} from '../../lib/auth.mjs';
import {
  validateGame, validateResult, validateEmail, validateName,
  validateCents, validateDate, validateUuid,
} from '../../lib/validate.mjs';
import { matchGame } from '../../lib/matching.mjs';
import { gameFor, normalizeGameType, drawDayOk, validateGameFor, validateResultFor, matchTicketFor } from '../../lib/games.mjs';
import { chargeMembersForDraw, ticketCostDeltaCents } from '../../lib/ledger.mjs';
import { saveResultsAndProcess } from '../../lib/results-pipeline.mjs';
import { sendEmail, ticketPublishedEmail, announceWinEmail, inviteEmail, announcementEmail, personaFrom } from '../../lib/email.mjs';
import { selectBroadcastAudience } from '../../lib/audience.mjs';
import { runReminders } from '../../lib/reminders-runner.mjs';
import { createInviteToken, verifyInviteToken, validatePassword } from '../../lib/invites.mjs';
import { scanTicketImage } from '../../lib/ticket-scan.mjs';
import { validateSflGame, validateSflResult, matchSflGame } from '../../lib/setforlife.mjs';
import { validateSatGame, validateSatResult, matchSatGame, matchMedleyGame } from '../../lib/saturday.mjs';
import { validateOzGame, validateOzResult, matchOzGame } from '../../lib/ozlotto.mjs';
import { estimateWinnings } from '../../lib/winnings-estimate.mjs';
import { validateShare, applyShareCents } from '../../lib/shares.mjs';

export const config = { path: '/api/*' };

// Password every newly added member starts with (they log in immediately;
// the admin's "Reset link" button lets them choose their own afterwards).
const DEFAULT_MEMBER_PASSWORD = 'lotto2026';

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });
const err = (message, status = 400) => json({ error: message }, status);

async function readBody(req) {
  try { return await req.json(); } catch { return {}; }
}

// ---------------------------------------------------------------------------
// Shared read helpers
// ---------------------------------------------------------------------------

/** Strip credential fields before a member row leaves the server. */
function publicMember(m) {
  if (!m) return m;
  const { password_hash, reset_token_hash, reset_token_expires, ...rest } = m;
  return { ...rest, has_password: !!password_hash, invite_pending: !!reset_token_hash };
}

/**
 * Full detail for many draws in four queries (tickets, games, results,
 * winnings fetched with .in() and run in parallel) instead of four queries
 * per draw. Order of the result follows `draws`.
 */
async function drawDetails(draws) {
  if (!draws.length) return [];
  const drawIds = draws.map((d) => d.id);
  const sb = supabase();
  const [tickets, results, winnings] = await Promise.all([
    sb.from(T('tickets')).select('*').in('draw_id', drawIds).then(must),
    sb.from(T('results')).select('*').in('draw_id', drawIds).then(must),
    sb.from(T('winnings')).select('*').in('draw_id', drawIds).order('game_index').then(must),
  ]);
  const ticketIds = tickets.map((t) => t.id);
  const games = ticketIds.length
    ? must(await sb.from(T('games'))
        .select('id, ticket_id, game_index, numbers, powerball, powerhit, shares_held, shares_total')
        .in('ticket_id', ticketIds).order('game_index'))
    : [];
  const ticketByDraw = new Map(tickets.map((t) => [t.draw_id, t]));
  const resultByDraw = new Map(results.map((r) => [r.draw_id, r]));
  const gamesByTicket = new Map();
  for (const g of games) {
    const { ticket_id, ...rest } = g;
    if (!gamesByTicket.has(ticket_id)) gamesByTicket.set(ticket_id, []);
    gamesByTicket.get(ticket_id).push(rest);
  }
  const winningsByDraw = new Map();
  for (const w of winnings) {
    if (!winningsByDraw.has(w.draw_id)) winningsByDraw.set(w.draw_id, []);
    winningsByDraw.get(w.draw_id).push(w);
  }
  return draws.map((draw) => assembleDrawDetail(draw, {
    ticket: ticketByDraw.get(draw.id) ?? null,
    games: ticketByDraw.has(draw.id) ? (gamesByTicket.get(ticketByDraw.get(draw.id).id) ?? []) : [],
    result: resultByDraw.get(draw.id) ?? null,
    winnings: winningsByDraw.get(draw.id) ?? [],
  }));
}

/** Full detail for one draw: ticket, games, results, live matching. */
async function drawDetail(draw) {
  return (await drawDetails([draw]))[0];
}

/** Pure assembly: matching and estimates from already-loaded rows. */
function assembleDrawDetail(draw, { ticket, games, result, winnings }) {
  let matching = null;
  let estimate = null;
  if (result && games.length > 0) {
    matching = matchTicketFor(draw.game_type, games, result);
    // Estimate from the draw's OFFICIAL published dividends (never a guess).
    if (matching.hasWinner) {
      const shareByGame = new Map(games.map((g) => [g.game_index, {
        held: g.shares_held ?? ticket.shares_held ?? 1, total: g.shares_total ?? ticket.shares_total ?? 1,
      }]));
      estimate = estimateWinnings(matching.winners, result.divisions,
        (w) => shareByGame.get(w.gameIndex) || { held: ticket.shares_held ?? 1, total: ticket.shares_total ?? 1 });
    }
  }
  return {
    draw,
    ticket: ticket ? {
      id: ticket.id, cost_cents: ticket.cost_cents, status: ticket.status,
      published_at: ticket.published_at,
      shares_held: ticket.shares_held ?? 1, shares_total: ticket.shares_total ?? 1,
    } : null,
    games,
    result: result ? {
      numbers: result.numbers, powerball: result.powerball, extras: result.extras ?? null,
      source: result.source, divisions: result.divisions,
    } : null,
    matching,
    estimate,
    winnings,
  };
}

async function latestDraw() {
  const draws = must(
    await supabase().from(T('draws')).select('*').order('draw_date', { ascending: false }).limit(1)
  );
  return draws[0] ?? null;
}

// ---------------------------------------------------------------------------
// Route handlers
// ---------------------------------------------------------------------------

async function handleLogin(req) {
  const { email, password } = await readBody(req);
  const cleanEmail = validateEmail(email);
  if (!cleanEmail || typeof password !== 'string' || password.length < 1 || password.length > 200) {
    return err('Email and password required', 400);
  }
  const member = must(
    await supabase().from(T('members')).select('*').eq('email', cleanEmail).maybeSingle()
  );
  // Constant-shaped failure: same message whether the email is unknown, the
  // member is inactive, they haven't set a password yet, or it's wrong.
  const fail = () => err('Invalid email or password', 401);
  if (!member || !member.is_active || !member.password_hash) return fail();

  const ok = await bcrypt.compare(password, member.password_hash);
  if (!ok) return fail();

  const token = signSession({ memberId: member.id, role: member.role });
  return json(
    { member: { id: member.id, name: member.name, email: member.email, role: member.role } },
    200,
    { 'Set-Cookie': sessionCookie(token) }
  );
}

/** Public: set a password from an emailed invite/reset link. Single-use. */
async function handleSetPassword(req) {
  const { email, token, password } = await readBody(req);
  const cleanEmail = validateEmail(email);
  if (!cleanEmail) return err('Invalid link', 400);
  if (!validatePassword(password)) return err('Password must be 8-100 characters', 400);
  const member = must(
    await supabase().from(T('members')).select('*').eq('email', cleanEmail).maybeSingle()
  );
  if (!member || !member.is_active || !verifyInviteToken(member, token)) {
    return err('This link is invalid or has expired — ask the admin to send a new one', 400);
  }
  const hash = await bcrypt.hash(password, 10);
  must(
    await supabase().from(T('members'))
      .update({ password_hash: hash, reset_token_hash: null, reset_token_expires: null })
      .eq('id', member.id).select().single()
  );
  await auditLog({ actorId: member.id, action: 'password_set', entity: 'members', entityId: member.id });
  return json({ ok: true });
}

/**
 * Generate a fresh set-password token for a member, store its hash, and email
 * the link. Returns the link too so the admin can pass it on manually if
 * email delivery isn't configured yet.
 */
async function sendInvite(member, { isReset = false } = {}) {
  const { token, tokenHash, expires } = createInviteToken();
  must(
    await supabase().from(T('members'))
      .update({ reset_token_hash: tokenHash, reset_token_expires: expires })
      .eq('id', member.id).select().single()
  );
  const base = (process.env.SITE_URL || process.env.URL || '').replace(/\/$/, '');
  const link = `${base}/#/set-password?email=${encodeURIComponent(member.email)}&token=${token}`;
  const tpl = inviteEmail({ memberName: member.name, link, isReset, persona: personaFrom(await getSettings()) });
  const { sent } = await sendEmail({ ...tpl, to: member.email, type: 'invite', memberId: member.id });
  return { link, sent };
}

async function handleMe(session) {
  const member = must(await supabase().from(T('members')).select('*').eq('id', session.memberId).maybeSingle());
  if (!member || !member.is_active) return err('Not authenticated', 401);
  return json({
    member: {
      id: member.id, name: member.name, email: member.email, role: member.role,
      notifications_enabled: member.notifications_enabled,
    },
  });
}

async function handleHome(session) {
  // Everyone's balance is visible to everyone — the who-owes-what board.
  const [balance, pot, settings, detail, totalWinningsRows, allMembers] = await Promise.all([
    memberBalanceCents(session.memberId),
    potCents(),
    getSettings(),
    latestDraw().then((draw) => (draw ? drawDetail(draw) : null)),
    supabase().from(T('winnings')).select('amount_cents').then(must),
    supabase().from(T('members')).select('id, name, is_active').eq('is_active', true).order('name').then(must),
  ]);
  const totalWinnings = totalWinningsRows.reduce((s, r) => s + r.amount_cents, 0);
  const balances = await memberBalancesCents(allMembers.map((m) => m.id));
  return json({
    balance_cents: balance,
    // kitty_cents is the whole pot (what the organiser holds); the two parts
    // are broken out for the sub-line under it.
    kitty_cents: pot.pot_cents,
    members_credit_cents: pot.members_credit_cents,
    surplus_cents: pot.surplus_cents,
    weekly_charge_cents: settings.weekly_charge_cents,
    total_winnings_cents: totalWinnings,
    members: allMembers.map((m) => ({ name: m.name, balance_cents: balances.get(m.id) ?? 0 })),
    current: detail,
  });
}

async function handleHistory() {
  const draws = must(
    await supabase().from(T('draws')).select('*').order('draw_date', { ascending: false }).limit(52)
  );
  return json({ draws: await drawDetails(draws) });
}

async function handleAccount(session) {
  const member = must(await supabase().from(T('members')).select('*').eq('id', session.memberId).single());
  const txns = must(
    await supabase().from(T('transactions'))
      .select('id, type, amount_cents, note, created_at, draw_id')
      .eq('member_id', session.memberId)
      .order('created_at', { ascending: false }).limit(100)
  );
  const balance = txns.length === 100
    ? await memberBalanceCents(session.memberId)
    : txns.reduce((s, t) => s + t.amount_cents, 0);
  return json({
    member: {
      id: member.id, name: member.name, email: member.email,
      notifications_enabled: member.notifications_enabled,
    },
    balance_cents: balance,
    transactions: txns,
  });
}

async function handleNotificationsToggle(session, req) {
  const { enabled } = await readBody(req);
  if (typeof enabled !== 'boolean') return err('enabled must be true or false');
  must(
    await supabase().from(T('members')).update({ notifications_enabled: enabled })
      .eq('id', session.memberId).select().single()
  );
  return json({ ok: true, notifications_enabled: enabled });
}

// --- Admin ---------------------------------------------------------------

async function adminOverview() {
  const sb = supabase();
  const [members, pot, settings, draws, emailLogs, kittyTxns] = await Promise.all([
    sb.from(T('members')).select('*').order('name').then(must),
    potCents(),
    getSettings(),
    sb.from(T('draws')).select('*').order('draw_date', { ascending: false }).limit(20).then(must),
    sb.from(T('email_logs')).select('id, type, to_email, subject, status, sent_at')
      .order('sent_at', { ascending: false }).limit(30).then(must),
    sb.from(T('kitty_transactions')).select('*').order('created_at', { ascending: false }).limit(50).then(must),
  ]);
  const [balances, drawDetailList] = await Promise.all([
    memberBalancesCents(members.map((m) => m.id)),
    drawDetails(draws),
  ]);
  return json({
    members: members.map((m) => ({ ...publicMember(m), balance_cents: balances.get(m.id) ?? 0 })),
    kitty_cents: pot.pot_cents,
    members_credit_cents: pot.members_credit_cents,
    surplus_cents: pot.surplus_cents,
    settings: {
      weekly_charge_cents: settings.weekly_charge_cents,
      charge_on_publish: settings.charge_on_publish,
      owing_threshold_cents: settings.owing_threshold_cents,
      host_name: settings.host_name ?? 'Stu',
      host_title: settings.host_title ?? 'Lotto Lord',
      host_emoji: settings.host_emoji ?? '👑',
    },
    draws: drawDetailList,
    email_logs: emailLogs,
    kitty_transactions: kittyTxns,
  });
}

async function adminCreateMember(session, req) {
  const body = await readBody(req);
  const name = validateName(body.name);
  const email = validateEmail(body.email);
  if (!name || !email) return err('Valid name and email required');
  // New members start with the shared default password and can log in
  // immediately; the admin's "Reset link" button lets anyone set their own.
  const defaultHash = await bcrypt.hash(DEFAULT_MEMBER_PASSWORD, 10);
  const { data, error } = await supabase().from(T('members'))
    .insert({ name, email, role: 'member', password_hash: defaultHash }).select().single();
  if (error) return err(error.code === '23505' ? 'A member with that email already exists' : 'Could not create member');
  await auditLog({ actorId: session.memberId, action: 'member_created', entity: 'members', entityId: data.id, details: { name, email } });
  return json({ member: publicMember(data), default_password: DEFAULT_MEMBER_PASSWORD }, 201);
}

/** Admin: (re)send a set-password link — works as invite and as reset. */
async function adminSendInvite(session, memberId) {
  const id = validateUuid(memberId);
  if (!id) return err('Invalid member id');
  const member = must(await supabase().from(T('members')).select('*').eq('id', id).maybeSingle());
  if (!member) return err('Member not found', 404);
  if (!member.is_active) return err('Member is inactive — reactivate them first');
  const invite = await sendInvite(member, { isReset: !!member.password_hash });
  await auditLog({ actorId: session.memberId, action: 'invite_sent', entity: 'members', entityId: id });
  return json({ invite_link: invite.link, invite_email_sent: invite.sent });
}

async function adminUpdateMember(session, req, memberId) {
  const id = validateUuid(memberId);
  if (!id) return err('Invalid member id');
  const body = await readBody(req);
  const patch = {};
  if (body.name !== undefined) {
    const name = validateName(body.name);
    if (!name) return err('Invalid name');
    patch.name = name;
  }
  if (body.email !== undefined) {
    const email = validateEmail(body.email);
    if (!email) return err('Invalid email');
    patch.email = email;
  }
  if (body.is_active !== undefined) {
    if (typeof body.is_active !== 'boolean') return err('is_active must be boolean');
    patch.is_active = body.is_active;
  }
  if (body.notifications_enabled !== undefined) {
    if (typeof body.notifications_enabled !== 'boolean') return err('notifications_enabled must be boolean');
    patch.notifications_enabled = body.notifications_enabled;
  }
  if (body.role !== undefined) {
    // Admins can hand the Admin screen to another member (e.g. someone
    // running the syndicate for a while) and take it back later. You can
    // never demote yourself, so there is always at least one admin left.
    if (!['member', 'admin'].includes(body.role)) return err('role must be member or admin');
    if (body.role !== 'admin' && id === session.memberId) return err("You can't remove your own admin access");
    patch.role = body.role;
  }
  if (Object.keys(patch).length === 0) return err('Nothing to update');
  const { data, error } = await supabase().from(T('members')).update(patch).eq('id', id).select().single();
  if (error) return err('Could not update member');
  await auditLog({ actorId: session.memberId, action: 'member_updated', entity: 'members', entityId: id, details: patch });
  return json({ member: publicMember(data) });
}

async function adminCreateDraw(session, req) {
  const body = await readBody(req);
  const drawDate = validateDate(body.draw_date);
  if (!drawDate) return err('draw_date (YYYY-MM-DD) required');
  // Any supported game, on a night it is actually drawn.
  const gameType = normalizeGameType(body.game_type);
  const game = gameFor(gameType);
  if (!drawDayOk(gameType, drawDate)) return err(`${game.label} is drawn on ${game.dayText} — pick a matching date`);
  const drawNumber = body.draw_number === undefined || body.draw_number === null
    ? null : validateCents(body.draw_number, { max: 100000 });
  const { data, error } = await supabase().from(T('draws'))
    .insert({ draw_date: drawDate, draw_number: drawNumber, game_type: gameType }).select().single();
  if (error) return err(error.code === '23505' ? `A ${game.label} draw for that date already exists` : 'Could not create draw');
  await auditLog({ actorId: session.memberId, action: 'draw_created', entity: 'draws', entityId: data.id, details: { drawDate, gameType } });
  return json({ draw: data }, 201);
}

/**
 * Settle a draw's ticket against the kitty. The weekly $25-a-head charges
 * cover the ticket first; only the DIFFERENCE moves the kitty: spend more
 * than the charges and the extra comes off the kitty, spend less and the
 * change goes into it. Idempotent true-up: existing ticket_cost rows for
 * the draw are counted, so re-publishing changes nothing, and raising the
 * ticket price after publishing (extra lines bought) adds just the delta.
 */
async function settleTicketCost(draw, ticket, actorId, reason = null) {
  if (!ticket || ticket.cost_cents <= 0) return 0;
  const chargeRows = must(
    await supabase().from(T('transactions')).select('amount_cents')
      .eq('draw_id', draw.id).eq('type', 'weekly_charge')
  );
  const collectedCents = chargeRows.reduce((s, r) => s + Math.abs(r.amount_cents), 0);
  const existing = must(
    await supabase().from(T('kitty_transactions')).select('amount_cents')
      .eq('draw_id', draw.id).eq('type', 'ticket_cost')
  );
  const recordedNetCents = existing.reduce((s, r) => s + r.amount_cents, 0);
  const delta = ticketCostDeltaCents({ costCents: ticket.cost_cents, collectedCents, recordedNetCents });
  if (delta === 0) return 0;
  const money = (c) => `$${(c / 100).toFixed(2)}`;
  must(
    await supabase().from(T('kitty_transactions')).insert({
      type: 'ticket_cost', amount_cents: delta, draw_id: draw.id,
      note: reason
        ? `Powerball ticket ${draw.draw_date}: ${reason} — now ${money(ticket.cost_cents)} ticket vs ${money(collectedCents)} member charges`
        : `Powerball ticket ${draw.draw_date}: ${money(ticket.cost_cents)} ticket vs ${money(collectedCents)} member charges`,
      created_by: actorId,
    }).select().single()
  );
  return delta;
}

/** Create or replace the ticket (and its games) for a draw. */
async function adminSaveTicket(session, req) {
  const body = await readBody(req);
  const drawId = validateUuid(body.draw_id);
  if (!drawId) return err('draw_id required');
  const costCents = validateCents(body.cost_cents ?? 0);
  if (costCents === null) return err('Invalid ticket cost');
  // Syndicate share: 1/1 = whole ticket, 1/15 = one share of fifteen.
  const share = validateShare(body.shares_held, body.shares_total);
  if (!share.ok) return err(share.error);
  if (!Array.isArray(body.games) || body.games.length < 1 || body.games.length > 50) {
    return err('A ticket needs between 1 and 50 games');
  }
  const draw = must(await supabase().from(T('draws')).select('*').eq('id', drawId).maybeSingle());
  if (!draw) return err('Draw not found', 404);
  const games = [];
  for (let i = 0; i < body.games.length; i++) {
    const v = validateGameFor(draw.game_type, body.games[i]);
    if (!v.ok) return err(`Game ${i + 1}: ${v.error}`);
    // A line may carry its own share (typed under a "share 1 of 15" header
    // in the editor); otherwise it takes the ticket's default share.
    const g = body.games[i];
    const gs = validateShare(g.shares_held ?? share.held, g.shares_total ?? share.total);
    if (!gs.ok) return err(`Game ${i + 1}: ${gs.error}`);
    games.push({
      game_index: i + 1, numbers: v.numbers, powerball: v.powerball, powerhit: v.powerhit,
      shares_held: gs.held, shares_total: gs.total,
    });
  }

  let ticket = must(await supabase().from(T('tickets')).select('*').eq('draw_id', drawId).maybeSingle());
  // A draw that already has results is LAST week's. Typing this week's
  // numbers into it (instead of creating the next draw) rewrites history:
  // the new lines get matched against old results and last week's winnings
  // rows end up on the wrong games. Only allow it with an explicit confirm.
  if (ticket) {
    const existingResult = must(
      await supabase().from(T('results')).select('id').eq('draw_id', drawId).maybeSingle()
    );
    if (existingResult && body.rewrite_history !== true) {
      return json({
        error: `The ${draw.draw_date} draw already has results — that's last week's ticket. For this week, create the next draw first. Only confirm a rewrite if you are correcting last week's numbers.`,
        code: 'draw_has_results',
        draw_date: draw.draw_date,
      }, 409);
    }
  }
  const editingPublished = ticket && ticket.status === 'published';
  let previousGames = null;
  if (ticket) {
    if (editingPublished) {
      previousGames = must(
        await supabase().from(T('games')).select('game_index, numbers, powerball, powerhit, shares_held, shares_total')
          .eq('ticket_id', ticket.id).order('game_index')
      );
    }
    must(
      await supabase().from(T('tickets'))
        .update({ cost_cents: costCents, shares_held: share.held, shares_total: share.total })
        .eq('id', ticket.id).select().single()
    );
    const { error: delErr } = await supabase().from(T('games')).delete().eq('ticket_id', ticket.id);
    if (delErr) return err('Could not update games');
  } else {
    ticket = must(
      await supabase().from(T('tickets'))
        .insert({ draw_id: drawId, cost_cents: costCents, shares_held: share.held, shares_total: share.total })
        .select().single()
    );
  }
  const { error: insErr } = await supabase().from(T('games'))
    .insert(games.map((g) => ({ ...g, ticket_id: ticket.id })));
  if (insErr) return err('Could not save games');

  let kittyDeltaCents = 0;
  if (editingPublished) {
    // Editing a published ticket: audit-logged. Members are never charged
    // again (duplicate-charge rule), but if the ticket PRICE changed — e.g.
    // extra lines bought after publishing — the kitty picks up the
    // difference so it keeps matching the cash.
    await auditLog({
      actorId: session.memberId, action: 'published_ticket_edited', entity: 'tickets', entityId: ticket.id,
      details: {
        before: { games: previousGames, cost_cents: ticket.cost_cents, share: `${ticket.shares_held ?? 1}/${ticket.shares_total ?? 1}` },
        after: { games, cost_cents: costCents, share: `${share.held}/${share.total}` },
      },
    });
    if (costCents !== ticket.cost_cents) {
      const money = (c) => `$${(c / 100).toFixed(2)}`;
      kittyDeltaCents = await settleTicketCost(
        draw, { ...ticket, cost_cents: costCents }, session.memberId,
        `cost changed ${money(ticket.cost_cents)} to ${money(costCents)} after publish`
      );
    }
  }
  const groups = new Map();
  for (const g of games) {
    const k = g.shares_total > 1 && g.shares_held !== g.shares_total ? `${g.shares_held}/${g.shares_total} share` : 'full';
    groups.set(k, (groups.get(k) || 0) + 1);
  }
  const shareSummary = groups.size > 1 || !groups.has('full')
    ? [...groups.entries()].map(([k, n]) => `${n} × ${k}`).join(', ') : null;
  return json({
    ticket_id: ticket.id, games_saved: games.length, edited_published: !!editingPublished,
    kitty_delta_cents: kittyDeltaCents, share_summary: shareSummary,
  });
}

/** Admin: read the game lines off a photo of the paper ticket (pre-fill only). */
async function adminScanTicket(session, req) {
  const body = await readBody(req);
  try {
    const result = await scanTicketImage({
      imageBase64: body.image,
      mediaType: typeof body.media_type === 'string' ? body.media_type : '',
      gameType: personalGameType(body.game_type),
    });
    return json(result);
  } catch (e) {
    return err(e.message, 400);
  }
}

/**
 * Email this week's ticket to every active member with notifications on.
 * Personalised: the numbers, the draw date, and THEIR balance. Used on
 * publish (unless the admin holds the email back) and by the explicit
 * "Email ticket" button, e.g. once a second ticket has been added.
 */
async function sendTicketEmails({ draw, ticket, games, settings, allMembers }) {
  const kitty = (await potCents()).pot_cents; // same figure the app shows
  const audience = selectBroadcastAudience(allMembers);
  const balances = await memberBalancesCents(audience.map((m) => m.id));
  let emailed = 0;
  for (const m of audience) {
    const tpl = ticketPublishedEmail({
      persona: personaFrom(settings), gameType: draw.game_type,
      memberName: m.name, drawDate: draw.draw_date, games,
      costCents: ticket.cost_cents, kittyCents: kitty,
      balanceCents: balances.get(m.id) ?? 0,
      weeklyChargeCents: settings.weekly_charge_cents,
      share: { held: ticket.shares_held ?? 1, total: ticket.shares_total ?? 1 },
    });
    const { sent } = await sendEmail({
      ...tpl, to: m.email, type: 'ticket_published', memberId: m.id, drawId: draw.id,
    });
    if (sent) emailed++;
  }
  return emailed;
}

/** Admin: email the current ticket to members now (any time after publish). */
async function adminEmailTicket(session, ticketId) {
  const id = validateUuid(ticketId);
  if (!id) return err('Invalid ticket id');
  const ticket = must(await supabase().from(T('tickets')).select('*').eq('id', id).maybeSingle());
  if (!ticket) return err('Ticket not found', 404);
  if (ticket.status !== 'published') return err('Publish the ticket first — the email shows members what they have been charged for');
  const draw = must(await supabase().from(T('draws')).select('*').eq('id', ticket.draw_id).single());
  const games = must(
    await supabase().from(T('games')).select('game_index, numbers, powerball, powerhit, shares_held, shares_total')
      .eq('ticket_id', id).order('game_index')
  );
  if (games.length === 0) return err('The ticket has no games');
  const settings = await getSettings();
  const allMembers = must(await supabase().from(T('members')).select('*'));
  const emailed = await sendTicketEmails({ draw, ticket, games, settings, allMembers });
  await auditLog({
    actorId: session.memberId, action: 'ticket_emailed', entity: 'tickets', entityId: id,
    details: { games: games.length, emailed },
  });
  return json({ emailed, games: games.length });
}

async function adminPublishTicket(session, req, ticketId) {
  const id = validateUuid(ticketId);
  if (!id) return err('Invalid ticket id');
  // { email: false } publishes (charges) without emailing, so a second
  // ticket can be added and everything sent as ONE email afterwards.
  const body = await readBody(req);
  const wantEmail = body.email !== false;
  const ticket = must(await supabase().from(T('tickets')).select('*').eq('id', id).maybeSingle());
  if (!ticket) return err('Ticket not found', 404);
  const draw = must(await supabase().from(T('draws')).select('*').eq('id', ticket.draw_id).single());
  const games = must(
    await supabase().from(T('games')).select('game_index, numbers, powerball, powerhit, shares_held, shares_total')
      .eq('ticket_id', id).order('game_index')
  );
  if (games.length === 0) return err('Add at least one game before publishing');

  const settings = await getSettings();
  const firstPublish = ticket.status !== 'published';

  if (firstPublish) {
    must(
      await supabase().from(T('tickets')).update({
        status: 'published',
        published_at: new Date().toISOString(),
        published_by: session.memberId,
      }).eq('id', id).select().single()
    );
    if (['upcoming'].includes(draw.status)) {
      must(await supabase().from(T('draws')).update({ status: 'waiting_results' }).eq('id', draw.id).select().single());
    }
  } else {
    await auditLog({
      actorId: session.memberId, action: 'ticket_republished', entity: 'tickets', entityId: id, details: {},
    });
  }

  // Charge active members — duplicate-protected by the DB unique index, so a
  // re-publish (or double-click) can never charge anyone twice for this draw.
  let chargeSummary = { charged: [], skipped: [] };
  const allMembers = must(await supabase().from(T('members')).select('*'));
  const activeMembers = allMembers.filter((m) => m.is_active);
  if (settings.charge_on_publish) {
    chargeSummary = await chargeMembersForDraw(
      chargeDb(), activeMembers, draw.id, settings.weekly_charge_cents, session.memberId
    );
  }

  // Kitty settles the ticket (true-up, so a re-publish never double-counts
  // and a price change is picked up as just the difference).
  await settleTicketCost(draw, ticket, session.memberId);

  // Email members on the FIRST publish (balances computed post-charge so the
  // email reflects reality) unless the admin held the email back to add
  // another ticket first — then the "Email ticket" button sends it.
  let emailed = 0;
  if (firstPublish && wantEmail) {
    emailed = await sendTicketEmails({ draw, ticket, games, settings, allMembers });
  }

  return json({
    published: true,
    first_publish: firstPublish,
    charged: chargeSummary.charged.length,
    charge_skipped: chargeSummary.skipped.length,
    emailed,
    email_held: firstPublish && !wantEmail,
  });
}

/**
 * Optional official dividends from a request body: [{division, blocDividend
 * (dollars), blocNumberOfWinners?}]. Absent/empty -> divisions null.
 */
function parseDivisions(input) {
  if (input === undefined || input === null) return { ok: true, divisions: null };
  if (!Array.isArray(input) || input.length > 9) return { ok: false, error: 'Invalid divisions' };
  const seen = new Set();
  const divisions = [];
  for (const d of input) {
    const division = Number.isInteger(d?.division) && d.division >= 1 && d.division <= 9 ? d.division : null;
    const amount = typeof d?.blocDividend === 'number' && Number.isFinite(d.blocDividend)
      && d.blocDividend >= 0 && d.blocDividend <= 1e9 ? Math.round(d.blocDividend * 100) / 100 : null;
    if (division === null || amount === null || seen.has(division)) {
      return { ok: false, error: 'Invalid divisions — each division 1-9 once with a dollar amount' };
    }
    seen.add(division);
    const winners = Number.isInteger(d.blocNumberOfWinners) && d.blocNumberOfWinners >= 0 ? d.blocNumberOfWinners : null;
    divisions.push({ division, blocDividend: amount, blocNumberOfWinners: winners });
  }
  return { ok: true, divisions: divisions.length ? divisions : null };
}

async function adminEnterResults(session, req) {
  const body = await readBody(req);
  const drawId = validateUuid(body.draw_id);
  if (!drawId) return err('draw_id required');
  const draw = must(await supabase().from(T('draws')).select('id, game_type').eq('id', drawId).maybeSingle());
  if (!draw) return err('Draw not found', 404);
  const v = validateResultFor(draw.game_type, { numbers: body.numbers, powerball: body.powerball, extras: body.extras });
  if (!v.ok) return err(v.error);
  // Optional official dividends (dollars per division, as published by the
  // Lott). When present, winning lines whose division has a dividend are
  // banked to the kitty automatically by the pipeline.
  const dv = parseDivisions(body.divisions);
  if (!dv.ok) return err(dv.error);
  const { divisions } = dv;
  const outcome = await saveResultsAndProcess({
    drawId, numbers: v.numbers, powerball: v.powerball, extras: v.extras, divisions,
    actorId: session.memberId,
  });
  return json(outcome);
}

async function adminRecordPayment(session, req) {
  const body = await readBody(req);
  const memberId = validateUuid(body.member_id);
  const amount = validateCents(body.amount_cents);
  if (!memberId || amount === null || amount === 0) return err('member_id and a positive amount_cents required');
  const note = typeof body.note === 'string' ? body.note.slice(0, 200) : 'Payment received';
  const member = must(await supabase().from(T('members')).select('id, name').eq('id', memberId).maybeSingle());
  if (!member) return err('Member not found', 404);
  // Double-submit guard: an identical payment for the same member within the
  // last 15 seconds is a double-tap/retry, not a second payment — skip it.
  const recent = must(
    await supabase().from(T('transactions')).select('id')
      .eq('member_id', memberId).eq('type', 'payment').eq('amount_cents', amount)
      .gte('created_at', new Date(Date.now() - 15000).toISOString())
  );
  if (recent.length > 0) return json({ ok: true, deduped: true });
  // Payment credits the member's prepaid balance only. It is NOT kitty
  // money — the kitty is the surplus pot (winnings + ticket change), while
  // prepaid cash is tracked per member and drawn down $25 a week.
  must(
    await supabase().from(T('transactions')).insert({
      member_id: memberId, type: 'payment', amount_cents: amount, note, created_by: session.memberId,
    }).select().single()
  );
  return json({ ok: true });
}

async function adminAdjustment(session, req) {
  const body = await readBody(req);
  const amount = validateCents(body.amount_cents, { allowNegative: true });
  if (amount === null || amount === 0) return err('Non-zero amount_cents required');
  const note = typeof body.note === 'string' && body.note.trim() ? body.note.slice(0, 200) : null;
  if (!note) return err('A note explaining the adjustment is required');
  if (body.target === 'kitty') {
    must(
      await supabase().from(T('kitty_transactions')).insert({
        type: 'adjustment', amount_cents: amount, note, created_by: session.memberId,
      }).select().single()
    );
  } else {
    const memberId = validateUuid(body.member_id);
    if (!memberId) return err('member_id required for a member adjustment');
    must(
      await supabase().from(T('transactions')).insert({
        member_id: memberId, type: 'adjustment', amount_cents: amount, note, created_by: session.memberId,
      }).select().single()
    );
  }
  await auditLog({ actorId: session.memberId, action: 'adjustment', entity: body.target === 'kitty' ? 'kitty_transactions' : 'transactions', details: { amount, note } });
  return json({ ok: true });
}

async function adminConfirmWinnings(session, req) {
  const body = await readBody(req);
  const drawId = validateUuid(body.draw_id);
  const amount = validateCents(body.amount_cents);
  if (!drawId || amount === null || amount <= 0) return err('draw_id and a positive amount_cents required');
  const division = body.division == null ? null : validateCents(body.division, { max: 9 });
  if (body.division != null && (division === null || division < 1)) return err('division must be 1-9');
  const gameIndex = body.game_index == null ? null : validateCents(body.game_index, { max: 50 });
  const addToKitty = body.add_to_kitty === true;
  const draw = must(await supabase().from(T('draws')).select('*').eq('id', drawId).maybeSingle());
  if (!draw) return err('Draw not found', 404);

  const { data: winning, error: winErr } = await supabase().from(T('winnings')).insert({
    draw_id: drawId, game_index: gameIndex, division, amount_cents: amount,
    added_to_kitty: addToKitty, confirmed_by: session.memberId,
  }).select().single();
  if (winErr) {
    return err(winErr.code === '23505'
      ? 'That game line is already recorded (it may have been auto-recorded from the official dividend)'
      : 'Could not record winnings');
  }
  if (addToKitty) {
    must(
      await supabase().from(T('kitty_transactions')).insert({
        type: 'winnings', amount_cents: amount, draw_id: drawId,
        note: `Winnings${division ? ` (Div ${division})` : ''} — draw ${draw.draw_date}`,
        created_by: session.memberId,
      }).select().single()
    );
  }
  must(await supabase().from(T('draws')).update({ status: 'winner' }).eq('id', drawId).select().single());
  await auditLog({
    actorId: session.memberId, action: 'winnings_confirmed', entity: 'winnings', entityId: winning.id,
    details: { amount, division, addToKitty },
  });
  return json({ winning });
}

async function adminAnnounceWin(session, req) {
  const body = await readBody(req);
  const winningId = validateUuid(body.winning_id);
  if (!winningId) return err('winning_id required');
  const winning = must(await supabase().from(T('winnings')).select('*').eq('id', winningId).maybeSingle());
  if (!winning) return err('Winning not found', 404);
  const draw = must(await supabase().from(T('draws')).select('*').eq('id', winning.draw_id).single());
  const members = selectBroadcastAudience(must(await supabase().from(T('members')).select('*')));
  const persona = personaFrom(await getSettings());
  let emailed = 0;
  for (const m of members) {
    const tpl = announceWinEmail({
      persona, gameLabel: gameFor(draw.game_type).label,
      memberName: m.name, drawDate: draw.draw_date, division: winning.division,
      amountCents: winning.amount_cents, addedToKitty: winning.added_to_kitty,
    });
    const { sent } = await sendEmail({
      ...tpl, to: m.email, type: 'announce_win', memberId: m.id, drawId: draw.id,
    });
    if (sent) emailed++;
  }
  return json({ emailed });
}

// ---------------------------------------------------------------------------
// Personal tickets (My Tickets tab): admin-only private tracker for the
// admin's own Powerball / Set for Life / Saturday Lotto / Millionaire Medley
// / Oz Lotto entries. No emails, no ledger.
// ---------------------------------------------------------------------------

const PERSONAL_GAME_TYPES = ['powerball', 'setforlife', 'saturday', 'medley', 'ozlotto'];
/** Saturday Lotto and Millionaire Medley share the 6-from-45 + 2 supps shape. */
const isLotto6 = (t) => t === 'saturday' || t === 'medley';
/** Normalise a requested game type; anything unknown is Powerball. */
function personalGameType(value) {
  return PERSONAL_GAME_TYPES.includes(value) ? value : 'powerball';
}

function validatePersonalGames(gameType, games) {
  if (!Array.isArray(games) || games.length < 1 || games.length > 50) return null;
  const out = [];
  for (const g of games) {
    const v = gameType === 'setforlife' ? validateSflGame(g)
      : isLotto6(gameType) ? validateSatGame(g)
      : gameType === 'ozlotto' ? validateOzGame(g)
      : validateGame(g);
    if (!v.ok) return null;
    out.push(gameType === 'powerball'
      ? { numbers: v.numbers, powerball: v.powerball, powerhit: v.powerhit }
      : { numbers: v.numbers });
  }
  return out;
}

function matchPersonal(ticket) {
  if (!ticket.result) return null;
  const matches = ticket.games.map((g, i) => ({
    gameIndex: i + 1,
    ...(ticket.game_type === 'setforlife' ? matchSflGame(g, ticket.result)
      : ticket.game_type === 'saturday' ? matchSatGame(g, ticket.result)
      : ticket.game_type === 'medley' ? matchMedleyGame(g, ticket.result)
      : ticket.game_type === 'ozlotto' ? matchOzGame(g, ticket.result)
      : matchGame(g, ticket.result)),
  }));
  const winners = matches.filter((m) => m.isWinner);
  const best = winners.reduce((b, m) => (b === null || m.division < b ? m.division : b), null);
  const estimate = winners.length > 0
    ? estimateWinnings(winners, ticket.result.divisions, { held: ticket.shares_held ?? 1, total: ticket.shares_total ?? 1 })
    : null;
  return { matches, hasWinner: winners.length > 0, bestDivision: best, estimate };
}

/** Persist the auto-computed winnings figure onto the ticket row. */
async function persistPersonalWinnings(ticket, matching) {
  const w = matching?.estimate?.totalCents ?? 0;
  if ((ticket.winnings_cents ?? 0) !== w) {
    await supabase().from(T('personal_tickets')).update({ winnings_cents: w }).eq('id', ticket.id);
    ticket.winnings_cents = w;
  }
  return ticket;
}

async function personalList(session) {
  const rows = must(
    await supabase().from(T('personal_tickets')).select('*')
      .eq('owner_id', session.memberId)
      .order('draw_date', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false }).limit(200)
  );
  const tickets = [];
  for (const t of rows) {
    const matching = matchPersonal(t);
    await persistPersonalWinnings(t, matching); // self-heals older tickets too
    tickets.push({ ...t, matching });
  }
  return json({ tickets });
}

async function personalCreate(session, req) {
  const body = await readBody(req);
  const gameType = personalGameType(body.game_type);
  const games = validatePersonalGames(gameType, body.games);
  if (!games) return err('Invalid games for that game type');
  const drawDate = body.draw_date ? validateDate(body.draw_date) : null;
  const note = typeof body.note === 'string' ? body.note.slice(0, 120) : null;
  const share = validateShare(body.shares_held, body.shares_total);
  if (!share.ok) return err(share.error);
  const ticket = must(
    await supabase().from(T('personal_tickets')).insert({
      owner_id: session.memberId, game_type: gameType, games, draw_date: drawDate, note,
      shares_held: share.held, shares_total: share.total,
    }).select().single()
  );
  return json({ ticket: { ...ticket, matching: null } }, 201);
}

async function personalTicketOwned(session, id) {
  const tid = validateUuid(id);
  if (!tid) return null;
  return must(
    await supabase().from(T('personal_tickets')).select('*')
      .eq('id', tid).eq('owner_id', session.memberId).maybeSingle()
  );
}

async function personalSetResult(session, req, id) {
  const ticket = await personalTicketOwned(session, id);
  if (!ticket) return err('Ticket not found', 404);
  const body = await readBody(req);
  let result;
  if (ticket.game_type === 'setforlife') {
    const v = validateSflResult({ numbers: body.numbers, bonus: body.bonus });
    if (!v.ok) return err(v.error);
    result = { numbers: v.numbers, bonus: v.bonus };
  } else if (isLotto6(ticket.game_type)) {
    const v = validateSatResult({ numbers: body.numbers, supps: body.supps });
    if (!v.ok) return err(v.error);
    result = { numbers: v.numbers, supps: v.supps };
  } else if (ticket.game_type === 'ozlotto') {
    const v = validateOzResult({ numbers: body.numbers, supps: body.supps });
    if (!v.ok) return err(v.error);
    result = { numbers: v.numbers, supps: v.supps };
  } else {
    const v = validateResult({ numbers: body.numbers, powerball: body.powerball });
    if (!v.ok) return err(v.error);
    result = { numbers: v.numbers, powerball: v.powerball };
  }
  // Optional official dividends: with them, winnings are computed from the
  // published amounts (display only — personal tickets never touch the kitty).
  const dv = parseDivisions(body.divisions);
  if (!dv.ok) return err(dv.error);
  if (dv.divisions) result.divisions = dv.divisions;
  else if (ticket.result?.divisions) result.divisions = ticket.result.divisions; // re-saving numbers keeps dividends
  const resultDate = body.result_date ? validateDate(body.result_date) : null;
  const updated = must(
    await supabase().from(T('personal_tickets'))
      .update({ result, result_date: resultDate })
      .eq('id', ticket.id).select().single()
  );
  const matching = matchPersonal(updated);
  await persistPersonalWinnings(updated, matching);
  return json({ ticket: { ...updated, matching } });
}

async function personalDelete(session, id) {
  const ticket = await personalTicketOwned(session, id);
  if (!ticket) return err('Ticket not found', 404);
  const { error } = await supabase().from(T('personal_tickets')).delete().eq('id', ticket.id);
  if (error) return err('Could not delete');
  return json({ ok: true });
}

/** Admin: free-form message to every active member with notifications on. */
async function adminAnnounce(session, req) {
  const body = await readBody(req);
  const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 120) : '';
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, 4000) : '';
  if (!subject || !message) return err('A subject and a message are required');
  const settings = await getSettings();
  const persona = personaFrom(settings);
  const members = selectBroadcastAudience(must(await supabase().from(T('members')).select('*')));
  let emailed = 0;
  for (const m of members) {
    const tpl = announcementEmail({ memberName: m.name, subject, message, persona });
    const { sent } = await sendEmail({ ...tpl, to: m.email, type: 'announcement', memberId: m.id, meta: { subject } });
    if (sent) emailed++;
  }
  await auditLog({
    actorId: session.memberId, action: 'announcement_sent', entity: 'members',
    details: { subject, recipients: members.length, emailed, from: persona.signoff },
  });
  return json({ emailed, recipients: members.length });
}

async function adminSettings(session, req) {
  if (req.method === 'GET') {
    const s = await getSettings();
    return json({
      weekly_charge_cents: s.weekly_charge_cents,
      charge_on_publish: s.charge_on_publish,
      owing_threshold_cents: s.owing_threshold_cents,
      host_name: s.host_name ?? 'Stu',
      host_title: s.host_title ?? 'Lotto Lord',
      host_emoji: s.host_emoji ?? '👑',
    });
  }
  const body = await readBody(req);
  const patch = {};
  // Who the emails come from while someone runs the syndicate.
  const text = (v, max) => (typeof v === 'string' && v.trim() && v.trim().length <= max ? v.trim() : null);
  if (body.host_name !== undefined) {
    const v = text(body.host_name, 40);
    if (!v) return err('Host name: 1-40 characters');
    patch.host_name = v;
  }
  if (body.host_title !== undefined) {
    const v = text(body.host_title, 40);
    if (!v) return err('Host title: 1-40 characters');
    patch.host_title = v;
  }
  if (body.host_emoji !== undefined) {
    const v = text(body.host_emoji, 8);
    if (!v) return err('Pick one emoji');
    patch.host_emoji = v;
  }
  if (body.weekly_charge_cents !== undefined) {
    const v = validateCents(body.weekly_charge_cents);
    if (v === null) return err('Invalid weekly_charge_cents');
    patch.weekly_charge_cents = v;
  }
  if (body.charge_on_publish !== undefined) {
    if (typeof body.charge_on_publish !== 'boolean') return err('charge_on_publish must be boolean');
    patch.charge_on_publish = body.charge_on_publish;
  }
  if (body.owing_threshold_cents !== undefined) {
    const v = validateCents(body.owing_threshold_cents, { allowNegative: true });
    if (v === null) return err('Invalid owing_threshold_cents');
    patch.owing_threshold_cents = v;
  }
  if (Object.keys(patch).length === 0) return err('Nothing to update');
  patch.updated_at = new Date().toISOString();
  must(await supabase().from(T('settings')).update(patch).eq('id', 1).select().single());
  await auditLog({ actorId: session.memberId, action: 'settings_updated', entity: 'settings', details: patch });
  return json({ ok: true });
}

async function adminRunReminders() {
  const summary = await runReminders();
  return json(summary);
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export default async function handler(req) {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/$/, '');
  const method = req.method;

  try {
    // Public routes
    if (path === '/api/login' && method === 'POST') return await handleLogin(req);
    if (path === '/api/set-password' && method === 'POST') return await handleSetPassword(req);
    if (path === '/api/logout' && method === 'POST') {
      return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie() });
    }

    // Everything else requires a valid signed session AND a live, active
    // member row — deactivating a member kills their existing sessions.
    const session = sessionFromRequest(req);
    if (!session) return err('Not authenticated', 401);
    const live = must(
      await supabase().from(T('members')).select('role, is_active').eq('id', session.memberId).maybeSingle()
    );
    if (!live || !live.is_active) {
      return json({ error: 'Not authenticated' }, 401, { 'Set-Cookie': clearSessionCookie() });
    }

    if (path === '/api/me' && method === 'GET') return await handleMe(session);
    if (path === '/api/home' && method === 'GET') return await handleHome(session);
    if (path === '/api/history' && method === 'GET') return await handleHistory();
    if (path === '/api/account' && method === 'GET') return await handleAccount(session);
    if (path === '/api/account/notifications' && method === 'POST') return await handleNotificationsToggle(session, req);

    // Admin routes: role verified server-side from the signed token on every
    // request, AND re-checked against the live member row (so a demoted or
    // deactivated admin loses access immediately).
    if (path.startsWith('/api/admin/')) {
      if (session.role !== 'admin' || live.role !== 'admin') return err('Admin access required', 403);

      if (path === '/api/admin/overview' && method === 'GET') return await adminOverview();
      if (path === '/api/admin/members' && method === 'POST') return await adminCreateMember(session, req);
      const memberMatch = path.match(/^\/api\/admin\/members\/([^/]+)$/);
      if (memberMatch && method === 'PATCH') return await adminUpdateMember(session, req, memberMatch[1]);
      const inviteMatch = path.match(/^\/api\/admin\/members\/([^/]+)\/invite$/);
      if (inviteMatch && method === 'POST') return await adminSendInvite(session, inviteMatch[1]);
      if (path === '/api/admin/draws' && method === 'POST') return await adminCreateDraw(session, req);
      if (path === '/api/admin/tickets' && method === 'POST') return await adminSaveTicket(session, req);
      if (path === '/api/admin/tickets/scan' && method === 'POST') return await adminScanTicket(session, req);
      const publishMatch = path.match(/^\/api\/admin\/tickets\/([^/]+)\/publish$/);
      if (publishMatch && method === 'POST') return await adminPublishTicket(session, req, publishMatch[1]);
      const emailMatch = path.match(/^\/api\/admin\/tickets\/([^/]+)\/email$/);
      if (emailMatch && method === 'POST') return await adminEmailTicket(session, emailMatch[1]);
      if (path === '/api/admin/results' && method === 'POST') return await adminEnterResults(session, req);
      if (path === '/api/admin/payments' && method === 'POST') return await adminRecordPayment(session, req);
      if (path === '/api/admin/adjustments' && method === 'POST') return await adminAdjustment(session, req);
      if (path === '/api/admin/winnings' && method === 'POST') return await adminConfirmWinnings(session, req);
      if (path === '/api/admin/winnings/announce' && method === 'POST') return await adminAnnounceWin(session, req);
      if (path === '/api/admin/settings' && (method === 'GET' || method === 'PATCH')) return await adminSettings(session, req);
      if (path === '/api/admin/announce' && method === 'POST') return await adminAnnounce(session, req);
      if (path === '/api/admin/personal' && method === 'GET') return await personalList(session);
      if (path === '/api/admin/personal' && method === 'POST') return await personalCreate(session, req);
      const pResultMatch = path.match(/^\/api\/admin\/personal\/([^/]+)\/result$/);
      if (pResultMatch && method === 'POST') return await personalSetResult(session, req, pResultMatch[1]);
      const pDelMatch = path.match(/^\/api\/admin\/personal\/([^/]+)$/);
      if (pDelMatch && method === 'DELETE') return await personalDelete(session, pDelMatch[1]);
      if (path === '/api/admin/reminders/run' && method === 'POST') return await adminRunReminders();
    }

    return err('Not found', 404);
  } catch (e) {
    console.error(`API error ${method} ${path}:`, e);
    return err('Something went wrong', 500);
  }
}
