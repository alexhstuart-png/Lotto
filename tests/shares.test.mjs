import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateShare, applyShareCents, shareLabel } from '../lib/shares.mjs';

test('a blank share means the whole ticket', () => {
  assert.deepEqual(validateShare(undefined, undefined), { ok: true, held: 1, total: 1 });
  assert.deepEqual(validateShare('', null), { ok: true, held: 1, total: 1 });
});

test('shares must be whole numbers within range and held <= total', () => {
  assert.equal(validateShare(1.5, 15).ok, false);
  assert.equal(validateShare(0, 15).ok, false);
  assert.equal(validateShare(16, 15).ok, false);
  assert.equal(validateShare(1, 1001).ok, false);
  assert.deepEqual(validateShare('1', '15'), { ok: true, held: 1, total: 15 });
});

test('our part of a prize is rounded to the cent and a full ticket passes through', () => {
  assert.equal(applyShareCents(1825, 1, 1), 1825);
  assert.equal(applyShareCents(1825, 1, 15), 122);     // 121.67 -> 122
  assert.equal(applyShareCents(1410, 1, 15), 94);      // 94.0
  assert.equal(applyShareCents(100000, 3, 15), 20000);
  assert.equal(applyShareCents(NaN, 1, 15), NaN);
});

test('share labels', () => {
  assert.equal(shareLabel(), 'Full ticket (1/1)');
  assert.equal(shareLabel(15, 15), 'Full ticket (1/1)');
  assert.equal(shareLabel(1, 15), '1/15 share (6.7%)');
  assert.equal(shareLabel(1, 4), '1/4 share (25%)');
});
