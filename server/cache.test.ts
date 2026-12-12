import test from 'node:test';
import assert from 'node:assert/strict';
import { LruTtlCache } from './cache';

test('LruTtlCache stores, expires, and tracks hit/miss stats', () => {
  let clock = 1_000;
  const cache = new LruTtlCache<string>({
    name: 'test-cache',
    maxEntries: 3,
    defaultTtlMs: 500,
    now: () => clock,
  });

  assert.equal(cache.get('missing'), undefined);
  cache.set('a', 'alpha');
  assert.equal(cache.get('a'), 'alpha');
  assert.equal(cache.has('a'), true);

  clock += 500;
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.has('a'), false);

  const stats = cache.getStats();
  assert.equal(stats.hits, 1);
  assert.equal(stats.misses, 2);
  assert.equal(stats.size, 0);
});

test('LruTtlCache evicts least recently used entry when capacity is reached', () => {
  const cache = new LruTtlCache<number>({
    name: 'lru',
    maxEntries: 2,
    defaultTtlMs: 10_000,
  });

  cache.set('k1', 1);
  cache.set('k2', 2);
  // Touch k1 so k2 becomes least recently used
  assert.equal(cache.get('k1'), 1);
  cache.set('k3', 3);

  assert.equal(cache.get('k2'), undefined);
  assert.equal(cache.get('k1'), 1);
  assert.equal(cache.get('k3'), 3);
  assert.equal(cache.getStats().evictions, 1);
});

test('LruTtlCache deduplicates concurrent in-flight requests (singleflight)', async () => {
  const cache = new LruTtlCache<string>({
    name: 'sf',
    maxEntries: 10,
    defaultTtlMs: 10_000,
  });

  let loaderCalls = 0;
  let releaseLoader!: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseLoader = resolve;
  });

  const loader = async () => {
    loaderCalls += 1;
    await gate;
    return 'shared-result';
  };

  const p1 = cache.getOrLoad('video-1', loader);
  const p2 = cache.getOrLoad('video-1', loader);
  const p3 = cache.getOrLoad('video-1', loader);

  releaseLoader();
  const [r1, r2, r3] = await Promise.all([p1, p2, p3]);

  assert.equal(loaderCalls, 1);
  assert.equal(r1.value, 'shared-result');
  assert.equal(r1.status, 'MISS');
  assert.equal(r2.value, 'shared-result');
  assert.equal(r2.status, 'COALESCED');
  assert.equal(r3.value, 'shared-result');
  assert.equal(r3.status, 'COALESCED');

  const r4 = await cache.getOrLoad('video-1', loader);
  assert.equal(r4.status, 'HIT');
  assert.equal(loaderCalls, 1);
  assert.equal(cache.getStats().coalesced, 2);
});

test('LruTtlCache does not cache rejected loader promises', async () => {
  const cache = new LruTtlCache<string>({
    name: 'err-cache',
    maxEntries: 5,
    defaultTtlMs: 10_000,
  });

  let attempts = 0;
  await assert.rejects(
    cache.getOrLoad('flaky', async () => {
      attempts += 1;
      throw new Error('upstream 503');
    }),
    /upstream 503/
  );

  const recovered = await cache.getOrLoad('flaky', async () => {
    attempts += 1;
    return 'recovered';
  });
  assert.equal(recovered.value, 'recovered');
  assert.equal(attempts, 2);
});

test('LruTtlCache pruneExpired removes only stale entries', () => {
  let clock = 0;
  const cache = new LruTtlCache<string>({
    name: 'prune',
    maxEntries: 10,
    defaultTtlMs: 1_000,
    now: () => clock,
  });

  cache.set('short', 's', 200);
  cache.set('long', 'l', 2_000);
  clock = 500;

  assert.equal(cache.pruneExpired(), 1);
  assert.equal(cache.has('short'), false);
  assert.equal(cache.has('long'), true);
});
