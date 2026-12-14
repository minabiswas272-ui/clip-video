import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatRemainingExportsLabel,
  getRemainingGuestExports,
  MAX_FREE_GUEST_EXPORTS,
  recordGuestExport,
  saveGuestExportQuota,
} from './guestQuota';

test('getRemainingGuestExports returns unlimited for logged-in users', () => {
  const result = getRemainingGuestExports(true);
  assert.equal(result.remainingCount, 999);
  assert.equal(result.hasExhausted, false);
  assert.equal(formatRemainingExportsLabel(true), 'Unlimited cloud exports (Signed in)');
});

test('guest export quota tracks daily limits and exhausts correctly', () => {
  const today = new Date().toISOString().slice(0, 10);
  saveGuestExportQuota({
    dateStr: today,
    exportCount: 0,
    updatedAt: new Date().toISOString(),
  });

  const initial = getRemainingGuestExports(false);
  assert.equal(initial.remainingCount, MAX_FREE_GUEST_EXPORTS);
  assert.equal(initial.hasExhausted, false);
  assert.equal(formatRemainingExportsLabel(false), '3 guest exports remaining today');

  recordGuestExport(false);
  const afterOne = getRemainingGuestExports(false);
  assert.equal(afterOne.remainingCount, 2);
  assert.equal(formatRemainingExportsLabel(false), '2 guest exports remaining today');

  // Exhaust remaining
  recordGuestExport(false);
  recordGuestExport(false);
  const exhausted = getRemainingGuestExports(false);
  assert.equal(exhausted.remainingCount, 0);
  assert.equal(exhausted.hasExhausted, true);
  assert.equal(formatRemainingExportsLabel(false), '0 guest exports remaining today');
});
