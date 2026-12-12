/**
 * Fault-tolerance primitives for ClipVault backend:
 * 1. CircuitBreaker (closed / open / half-open) per external upstream
 * 2. Exponential backoff with jitter retry helper for transient failures
 * 3. Bounded AsyncQueue semaphore with queue wait timeout for heavy jobs (FFmpeg)
 * 4. Hard promise timeout guard
 */

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerSnapshot {
  name: string;
  state: CircuitState;
  consecutiveFailures: number;
  totalTrips: number;
  openedUntil: number | null;
}

export class CircuitOpenError extends Error {
  readonly retryAfterMs: number;
  readonly circuitName: string;

  constructor(circuitName: string, retryAfterMs: number) {
    super(`Upstream "${circuitName}" is temporarily unavailable. Please retry shortly.`);
    this.name = 'CircuitOpenError';
    this.circuitName = circuitName;
    this.retryAfterMs = retryAfterMs;
  }
}

export class QueueFullError extends Error {
  readonly retryAfterSec: number;

  constructor(message: string, retryAfterSec = 10) {
    super(message);
    this.name = 'QueueFullError';
    this.retryAfterSec = retryAfterSec;
  }
}

export class TimeoutError extends Error {
  readonly timeoutMs: number;

  constructor(label: string, timeoutMs: number) {
    super(`${label} timed out after ${timeoutMs}ms.`);
    this.name = 'TimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

export interface CircuitBreakerOptions {
  name: string;
  failureThreshold?: number;
  resetTimeoutMs?: number;
  isFailure?: (err: unknown) => boolean;
  now?: () => number;
}

export class CircuitBreaker {
  private readonly name: string;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private readonly isFailure: (err: unknown) => boolean;
  private readonly now: () => number;

  private state: CircuitState = 'CLOSED';
  private consecutiveFailures = 0;
  private openedAt = 0;
  private totalTrips = 0;
  private halfOpenProbeInFlight = false;

  constructor(options: CircuitBreakerOptions) {
    this.name = options.name;
    this.failureThreshold = options.failureThreshold ?? 5;
    this.resetTimeoutMs = options.resetTimeoutMs ?? 30_000;
    this.isFailure = options.isFailure ?? defaultIsUpstreamFailure;
    this.now = options.now ?? (() => Date.now());
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    const now = this.now();

    if (this.state === 'OPEN') {
      const elapsed = now - this.openedAt;
      if (elapsed < this.resetTimeoutMs) {
        throw new CircuitOpenError(this.name, this.resetTimeoutMs - elapsed);
      }
      this.state = 'HALF_OPEN';
      this.halfOpenProbeInFlight = false;
    }

    if (this.state === 'HALF_OPEN') {
      if (this.halfOpenProbeInFlight) {
        throw new CircuitOpenError(this.name, 1_000);
      }
      this.halfOpenProbeInFlight = true;
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (err) {
      if (this.isFailure(err)) {
        this.onFailure();
      } else if (this.state === 'HALF_OPEN') {
        // Non-upstream client/validation error still proves upstream responded
        this.onSuccess();
      }
      throw err;
    }
  }

  private onSuccess(): void {
    this.state = 'CLOSED';
    this.consecutiveFailures = 0;
    this.halfOpenProbeInFlight = false;
  }

  private onFailure(): void {
    this.halfOpenProbeInFlight = false;
    this.consecutiveFailures += 1;

    if (this.state === 'HALF_OPEN' || this.consecutiveFailures >= this.failureThreshold) {
      this.state = 'OPEN';
      this.openedAt = this.now();
      this.totalTrips += 1;
    }
  }

  getSnapshot(): CircuitBreakerSnapshot {
    const now = this.now();
    let effectiveState = this.state;
    let openedUntil: number | null = null;

    if (this.state === 'OPEN') {
      const remaining = this.resetTimeoutMs - (now - this.openedAt);
      if (remaining <= 0) {
        effectiveState = 'HALF_OPEN';
      } else {
        openedUntil = this.openedAt + this.resetTimeoutMs;
      }
    }

    return {
      name: this.name,
      state: effectiveState,
      consecutiveFailures: this.consecutiveFailures,
      totalTrips: this.totalTrips,
      openedUntil,
    };
  }
}

/**
 * Classifies errors that indicate upstream outages vs client-side 4xx mistakes.
 */
export function defaultIsUpstreamFailure(err: unknown): boolean {
  if (!err || typeof err !== 'object') return true;
  const anyErr = err as { status?: number; statusCode?: number; code?: string; name?: string; message?: string };
  const status = anyErr.status ?? anyErr.statusCode;

  if (typeof status === 'number') {
    if (status === 429 || status === 408 || status >= 500) return true;
    if (status >= 400 && status < 500) return false;
  }

  if (anyErr.name === 'TimeoutError' || anyErr.name === 'AbortError') return true;
  const msg = String(anyErr.message ?? '').toLowerCase();
  if (
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('502') ||
    msg.includes('504') ||
    msg.includes('500') ||
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('enotfound') ||
    msg.includes('fetch failed') ||
    msg.includes('network')
  ) {
    return true;
  }

  return false;
}

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  shouldRetry?: (err: unknown, attempt: number) => boolean;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  const baseDelayMs = Math.max(1, options.baseDelayMs ?? 250);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 3_000);
  const shouldRetry = options.shouldRetry ?? ((err) => defaultIsUpstreamFailure(err));
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? Math.random;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !shouldRetry(err, attempt)) {
        throw err;
      }

      const expDelay = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt - 1));
      const jitter = Math.floor(random() * Math.max(1, expDelay * 0.3));
      await sleep(expDelay + jitter);
    }
  }

  throw lastError;
}

export async function callWithTimeout<T>(
  label: string,
  timeoutMs: number,
  fn: () => Promise<T>
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fn(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new TimeoutError(label, timeoutMs)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export interface AsyncQueueStats {
  name: string;
  active: number;
  queued: number;
  maxConcurrent: number;
  maxQueue: number;
  completed: number;
  rejected: number;
  timedOut: number;
}

interface QueuedWaiter {
  resolve: (release: () => void) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout> | null;
}

/**
 * Bounded concurrency queue (semaphore) with wait timeout.
 * Smooths burst traffic instead of dropping jobs immediately when workers are busy.
 */
export class AsyncQueue {
  private readonly name: string;
  private readonly maxConcurrent: number;
  private readonly maxQueue: number;
  private readonly queueTimeoutMs: number;

  private active = 0;
  private readonly waiters: QueuedWaiter[] = [];
  private completed = 0;
  private rejected = 0;
  private timedOut = 0;

  constructor(options: {
    name: string;
    maxConcurrent: number;
    maxQueue: number;
    queueTimeoutMs?: number;
  }) {
    if (options.maxConcurrent < 1) throw new Error('maxConcurrent must be >= 1');
    if (options.maxQueue < 0) throw new Error('maxQueue must be >= 0');
    this.name = options.name;
    this.maxConcurrent = options.maxConcurrent;
    this.maxQueue = options.maxQueue;
    this.queueTimeoutMs = options.queueTimeoutMs ?? 15_000;
  }

  async acquire(): Promise<() => void> {
    if (this.active < this.maxConcurrent) {
      this.active += 1;
      return this.createReleaser();
    }

    if (this.waiters.length >= this.maxQueue) {
      this.rejected += 1;
      throw new QueueFullError(
        `Server media queue (${this.name}) is currently full. Please retry in a few seconds.`,
        10
      );
    }

    return new Promise<() => void>((resolve, reject) => {
      const waiter: QueuedWaiter = {
        resolve,
        reject,
        timer: null,
      };

      if (this.queueTimeoutMs > 0) {
        waiter.timer = setTimeout(() => {
          const idx = this.waiters.indexOf(waiter);
          if (idx !== -1) {
            this.waiters.splice(idx, 1);
            this.timedOut += 1;
            reject(
              new QueueFullError(
                `Timed out waiting for a media processing slot (${this.name}). Please retry shortly.`,
                8
              )
            );
          }
        }, this.queueTimeoutMs);
      }

      this.waiters.push(waiter);
    });
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    const release = await this.acquire();
    try {
      return await task();
    } finally {
      release();
    }
  }

  private createReleaser(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.completed += 1;

      const next = this.waiters.shift();
      if (next) {
        if (next.timer !== null) clearTimeout(next.timer);
        next.resolve(this.createReleaser());
      } else {
        this.active = Math.max(0, this.active - 1);
      }
    };
  }

  getStats(): AsyncQueueStats {
    return {
      name: this.name,
      active: this.active,
      queued: this.waiters.length,
      maxConcurrent: this.maxConcurrent,
      maxQueue: this.maxQueue,
      completed: this.completed,
      rejected: this.rejected,
      timedOut: this.timedOut,
    };
  }
}
