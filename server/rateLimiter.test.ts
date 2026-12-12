import test from 'node:test';
import assert from 'node:assert/strict';
import { RATE_LIMIT_POLICIES, SlidingWindowRateLimiter } from './rateLimiter';

test('SlidingWindowRateLimiter enforces limit and resets cleanly across windows', () => {
  let clock = 60_000;
  const limiter = new SlidingWindowRateLimiter(
    { tier: 'ai', windowMs: 10_000, maxRequests: 3, maxEntries: 100 },
    { now: () => clock, sweepIntervalMs: 0 }
  );

  try {
    const r1 = limiter.consume('1.2.3.4');
    const r2 = limiter.consume('1.2.3.4');
    const r3 = limiter.consume('1.2.3.4');
    const r4 = limiter.consume('1.2.3.4');

    assert.equal(r1.allowed, true);
    assert.equal(r1.remaining, 2);
    assert.equal(r2.allowed, true);
    assert.equal(r3.allowed, true);
    assert.equal(r3.remaining, 0);
    assert.equal(r4.allowed, false);
    assert.ok(r4.retryAfterSec >= 1);

    // Different IP is unaffected
    const other = limiter.consume('5.6.7.8');
    assert.equal(other.allowed, true);

    // Advance 2 full windows -> previous window weight drops to 0
    clock += 20_000;
    const afterReset = limiter.consume('1.2.3.4');
    assert.equal(afterReset.allowed, true);
    assert.equal(afterReset.remaining, 2);
    assert.equal(limiter.getStats().totalBlocked, 1);
  } finally {
    limiter.destroy();
  }
});

test('SlidingWindowRateLimiter smooths boundary bursts via weighted previous window', () => {
  let clock = 100_000; // exact start of 10s window
  const limiter = new SlidingWindowRateLimiter(
    { tier: 'media', windowMs: 10_000, maxRequests: 4, maxEntries: 50 },
    { now: () => clock, sweepIntervalMs: 0 }
  );

  try {
    // 4 requests near end of window 1
    clock = 109_000;
    for (let i = 0; i < 4; i += 1) {
      assert.equal(limiter.consume('client-a').allowed, true);
    }

    // 1 second into window 2 (90% weight of previous window = 3.6) -> cannot immediately burst another 4!
    clock = 111_000;
    const burst = limiter.consume('client-a');
    assert.equal(burst.allowed, false);

    // 5 seconds into window 2 (50% weight = 2.0) -> 2 requests allowed
    clock = 115_000;
    assert.equal(limiter.consume('client-a').allowed, true);
    assert.equal(limiter.consume('client-a').allowed, true);
    assert.equal(limiter.consume('client-a').allowed, false);
  } finally {
    limiter.destroy();
  }
});

test('SlidingWindowRateLimiter bounds memory and sweeps expired entries', () => {
  let clock = 10_000;
  const limiter = new SlidingWindowRateLimiter(
    { tier: 'metadata', windowMs: 5_000, maxRequests: 10, maxEntries: 5 },
    { now: () => clock, sweepIntervalMs: 0 }
  );

  try {
    for (let i = 0; i < 12; i += 1) {
      limiter.consume(`ip-${i}`);
    }
    assert.ok(limiter.getStats().activeClients <= 5);

    clock += 20_000;
    const removed = limiter.sweepExpired();
    assert.ok(removed > 0);
    assert.equal(limiter.getStats().activeClients, 0);
  } finally {
    limiter.destroy();
  }
});

test('RATE_LIMIT_POLICIES defines distinct tiers', () => {
  assert.ok(RATE_LIMIT_POLICIES.metadata.maxRequests > RATE_LIMIT_POLICIES.ai.maxRequests);
  assert.ok(RATE_LIMIT_POLICIES.health.maxRequests >= RATE_LIMIT_POLICIES.metadata.maxRequests);
});
