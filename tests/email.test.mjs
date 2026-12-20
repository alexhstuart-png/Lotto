import { test } from 'node:test';
import assert from 'node:assert/strict';
import { personaFrom, ticketPublishedEmail, announcementEmail, reminderEmail } from '../lib/email.mjs';

const games = [{ numbers: [1, 2, 3, 4, 5, 6, 7], powerball: 8, powerhit: false, shares_held: 1, shares_total: 1 }];

test('persona defaults to the founder and reads settings when set', () => {
  assert.deepEqual(personaFrom(null).signoff, 'Stu aka the Lotto Lord');
  const p = personaFrom({ host_name: 'Harley', host_title: 'The Winning Wombat', host_emoji: '🏆' });
  assert.equal(p.signoff, 'Harley aka the Winning Wombat');
  assert.equal(p.heading, 'THE WINNING WOMBAT 🏆');
});

test('every email is written in the host persona', () => {
  const persona = personaFrom({ host_name: 'Harley', host_title: 'The Winning Wombat', host_emoji: '🏆' });
  const t = ticketPublishedEmail({ memberName: 'Jake', drawDate: '2026-12-17', games, costCents: 25200, kittyCents: 100000, persona });
  assert.match(t.subject, /^🏆 THE WINNING WOMBAT — Powerball numbers are in/);
  assert.match(t.html, /it's <strong[^>]*>The Winning Wombat<\/strong> here\. 🏆/);
  assert.match(t.html, /Harley aka the Winning Wombat/);
  assert.doesNotMatch(t.html, /Lotto Lord/);
  const r = reminderEmail({ memberName: 'Jake', balanceCents: 0, weeklyChargeCents: 2500, persona });
  assert.match(r.html, /Harley aka the Winning Wombat/);
  // and without a persona the founder still signs
  const d = ticketPublishedEmail({ memberName: 'Jake', drawDate: '2026-12-17', games, costCents: 25200, kittyCents: 100000 });
  assert.match(d.html, /Stu aka the Lotto Lord/);
});

test('announcement turns plain paragraphs into HTML and escapes them', () => {
  const persona = personaFrom({ host_name: 'Harley', host_title: 'The Winning Wombat', host_emoji: '🏆' });
  const a = announcementEmail({ memberName: 'Jake', subject: 'New boss', message: "G'day <all>,\n\nSecond para\nsame para", persona });
  assert.equal(a.subject, '🏆 New boss');
  assert.match(a.html, /<p>G&#39;day &lt;all&gt;,<\/p><p>Second para<br>same para<\/p>/);
  assert.match(a.html, /Harley aka the Winning Wombat/);
});
