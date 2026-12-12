import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AsyncQueue,
  CircuitBreaker,
  CircuitOpenError,
  QueueFullError,
  TimeoutError,
  callWithTimeout,
  defaultIsUpstreamFailure,
  withRetry,
} from './resilience';

test('CircuitBreaker opens after threshold, blocks fast, and recovers on half-open probe', async () => {
  let clock = 10_000;
  const breaker = new CircuitBreaker({
    name: 'test-upstream',
    failureThreshold: 2,
    resetTimeoutMs: 5_000,
    now: () => clock,
  });

  const serverError = Object.assign(new Error('503 Service Unavailable'), { status: 503 });

  await assert.rejects(breaker.execute(async () => { throw serverError; }));
  assert.equal(breaker.getSnapshot().state, 'CLOSED');

  await assert.rejects(breaker.execute(async () => { throw serverError; }));
  assert.equal(breaker.getSnapshot().state, 'OPEN');
  assert.equal(breaker.getSnapshot().totalTrips, 1);

  // Immediately rejected while OPEN without calling upstream
  let calledWhileOpen = false;
  await assert.rejects(
    breaker.execute(async () => {
      calledWhileOpen = true;
      return 'ok';
    }),
    CircuitOpenError
  );
  assert.equal(calledWhileOpen, false);

  // Advance clock past cooldown -> HALF_OPEN probe succeeds -> CLOSED
  clock += 5_001;
  assert.equal(breaker.getSnapshot().state, 'HALF_OPEN');
  const recovered = await breaker.execute(async () => 'healthy');
  assert.equal(recovered, 'healthy');
  assert.equal(breaker.getSnapshot().state, 'CLOSED');
  assert.equal(breaker.getSnapshot().consecutiveFailures, 0);
});

test('CircuitBreaker ignores 400 client validation errors', async () => {
  const breaker = new CircuitBreaker({
    name: 'client-err-test',
    failureThreshold: 1,
    resetTimeoutMs: 5_000,
  });

  const badRequest = Object.assign(new Error('Invalid video ID'), { status: 400 });
  await assert.rejects(breaker.execute(async () => { throw badRequest; }));
  assert.equal(breaker.getSnapshot().state, 'CLOSED');
  assert.equal(defaultIsUpstreamFailure(badRequest), false);
});

test('withRetry retries transient errors with exponential backoff and stops on non-retryable 400', async () => {
  const delays: number[] = [];
  let attempts = 0;

  const value = await withRetry(
    async () => {
      attempts += 1;
      if (attempts < 3) {
        throw Object.assign(new Error('HTTP 503'), { status: 503 });
      }
      return 'success';
    },
    {
      maxAttempts: 4,
      baseDelayMs: 100,
      maxDelayMs: 1_000,
      random: () => 0,
      sleep: async (ms) => {
        delays.push(ms);
      },
    }
  );

  assert.equal(value, 'success');
  assert.equal(attempts, 3);
  assert.deepEqual(delays, [100, 200]);

  let clientAttempts = 0;
  await assert.rejects(
    withRetry(
      async () => {
        clientAttempts += 1;
        throw Object.assign(new Error('Bad input'), { status: 400 });
      },
      { maxAttempts: 3, sleep: async () => {} }
    )
  );
  assert.equal(clientAttempts, 1);
});

test('callWithTimeout rejects cleanly with TimeoutError', async () => {
  await assert.rejects(
    callWithTimeout('slow-op', 25, () => new Promise((resolve) => setTimeout(resolve, 200))),
    TimeoutError
  );
  const fast = await callWithTimeout('fast-op', 200, async () => 42);
  assert.equal(fast, 42);
});

test('AsyncQueue enforces concurrency limit, queues bursts in FIFO order, and rejects when full', async () => {
  const queue = new AsyncQueue({
    name: 'ffmpeg-test',
    maxConcurrent: 2,
    maxQueue: 1,
    queueTimeoutMs: 2_000,
  });

  const order: string[] = [];
  const resolvers: Array<() => void> = [];

  const makeTask = (id: string) =>
    queue.run(async () => {
      order.push(`start:${id}`);
      await new Promise<void>((resolve) => {
        resolvers.push(resolve);
      });
      order.push(`end:${id}`);
      return id;
    });

  const t1 = makeTask('1');
  const t2 = makeTask('2');
  const t3 = makeTask('3'); // queued

  assert.equal(queue.getStats().active, 2);
  assert.equal(queue.getStats().queued, 1);

  // 4th task exceeds maxQueue (1) -> rejects immediately with QueueFullError
  await assert.rejects(makeTask('4'), QueueFullError);
  assert.equal(queue.getStats().rejected, 1);

  // Release task 1 -> task 3 starts
  resolvers.shift()!();
  await t1;
  // Wait a microtask so task 3 enters body
  await Promise.resolve();
  assert.equal(queue.getStats().queued, 0);

  // Release tasks 2 & 3
  resolvers.shift()!();
  resolvers.shift()!();
  const [r2, r3] = await Promise.all([t2, t3]);
  assert.equal(r2, '2');
  assert.equal(r3, '3');
  assert.equal(queue.getStats().active, 0);
  assert.equal(queue.getStats().completed, 3);
  assert.ok(order.indexOf('start:3') > order.indexOf('end:1'));
});

test('AsyncQueue times out queued waiters after queueTimeoutMs', async () => {
  const queue = new AsyncQueue({
    name: 'timeout-queue',
    maxConcurrent: 1,
    maxQueue: 2,
    queueTimeoutMs: 30,
  });

  const releaseFirst = await queue.acquire();
  try {
    await assert.rejects(queue.acquire(), QueueFullError);
    assert.equal(queue.getStats().timedOut, 1);
  } finally {
    releaseFirst();
  }
});
