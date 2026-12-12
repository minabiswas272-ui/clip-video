import type { NextFunction, Request, Response } from 'express';

/**
 * Multi-tier sliding-window rate limiter with O(1) memory per client key,
 * bounded map capacity, periodic stale-entry sweep, and standard X-RateLimit-* headers.
 */

export type RateLimitTier = 'metadata' | 'verify' | 'media' | 'ai' | 'health';

export interface RateLimitPolicy {
  tier: RateLimitTier;
  windowMs: number;
  maxRequests: number;
  maxEntries?: number;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSec: number;
}

interface WindowBucket {
  windowStart: number;
  currentCount: number;
  previousCount: number;
  lastSeen: number;
}

export const RATE_LIMIT_POLICIES: Record<RateLimitTier, RateLimitPolicy> = {
  metadata: {
    tier: 'metadata',
    windowMs: 60_000,
    maxRequests: 90,
    maxEntries: 5_000,
  },
  verify: {
    tier: 'verify',
    windowMs: 60_000,
    maxRequests: 45,
    maxEntries: 5_000,
  },
  media: {
    tier: 'media',
    windowMs: 60_000,
    maxRequests: 24,
    maxEntries: 5_000,
  },
  ai: {
    tier: 'ai',
    windowMs: 60_000,
    maxRequests: 25,
    maxEntries: 5_000,
  },
  health: {
    tier: 'health',
    windowMs: 60_000,
    maxRequests: 120,
    maxEntries: 2_000,
  },
};

export class SlidingWindowRateLimiter {
  readonly policy: RateLimitPolicy;
  private readonly maxEntries: number;
  private readonly now: () => number;
  private readonly buckets = new Map<string, WindowBucket>();
  private sweepTimer: ReturnType<typeof setInterval> | null = null;
  private totalBlocked = 0;

  constructor(policy: RateLimitPolicy, options?: { now?: () => number; sweepIntervalMs?: number }) {
    this.policy = policy;
    this.maxEntries = policy.maxEntries ?? 5_000;
    this.now = options?.now ?? (() => Date.now());

    const sweepMs = options?.sweepIntervalMs ?? Math.max(30_000, policy.windowMs);
    if (sweepMs > 0) {
      this.sweepTimer = setInterval(() => {
        this.sweepExpired();
      }, sweepMs);
      this.sweepTimer.unref?.();
    }
  }

  consume(clientKey: string): RateLimitCheckResult {
    const now = this.now();
    const { windowMs, maxRequests } = this.policy;
    const currentWindowStart = Math.floor(now / windowMs) * windowMs;
    const resetAtMs = currentWindowStart + windowMs;

    let bucket = this.buckets.get(clientKey);
    if (!bucket) {
      this.evictIfFull(now);
      bucket = {
        windowStart: currentWindowStart,
        currentCount: 0,
        previousCount: 0,
        lastSeen: now,
      };
      this.buckets.set(clientKey, bucket);
    } else if (bucket.windowStart !== currentWindowStart) {
      const windowsElapsed = Math.floor((currentWindowStart - bucket.windowStart) / windowMs);
      if (windowsElapsed === 1) {
        bucket.previousCount = bucket.currentCount;
      } else {
        bucket.previousCount = 0;
      }
      bucket.currentCount = 0;
      bucket.windowStart = currentWindowStart;
    }

    bucket.lastSeen = now;

    // Sliding window approximation: blend previous window linearly by remaining fraction
    const elapsedInCurrent = now - currentWindowStart;
    const previousWeight = Math.max(0, 1 - elapsedInCurrent / windowMs);
    const estimatedCount = bucket.currentCount + bucket.previousCount * previousWeight;

    if (estimatedCount + 1 > maxRequests) {
      this.totalBlocked += 1;
      const retryAfterSec = Math.max(1, Math.ceil((resetAtMs - now) / 1_000));
      return {
        allowed: false,
        limit: maxRequests,
        remaining: 0,
        resetAtMs,
        retryAfterSec,
      };
    }

    bucket.currentCount += 1;
    const remaining = Math.max(0, Math.floor(maxRequests - (estimatedCount + 1)));

    return {
      allowed: true,
      limit: maxRequests,
      remaining,
      resetAtMs,
      retryAfterSec: 0,
    };
  }

  sweepExpired(): number {
    const cutoff = this.now() - this.policy.windowMs * 2;
    let removed = 0;
    for (const [key, bucket] of this.buckets.entries()) {
      if (bucket.lastSeen <= cutoff) {
        this.buckets.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  private evictIfFull(now: number): void {
    if (this.buckets.size < this.maxEntries) return;
    this.sweepExpired();
    if (this.buckets.size < this.maxEntries) return;

    // Evict oldest keys by insertion/oldest lastSeen (bounded loop)
    let toRemove = Math.max(1, Math.floor(this.maxEntries * 0.1));
    for (const [key, bucket] of this.buckets.entries()) {
      if (toRemove <= 0) break;
      if (now - bucket.lastSeen > this.policy.windowMs || toRemove > 0) {
        this.buckets.delete(key);
        toRemove -= 1;
      }
    }
  }

  getStats() {
    return {
      tier: this.policy.tier,
      activeClients: this.buckets.size,
      maxRequestsPerWindow: this.policy.maxRequests,
      windowMs: this.policy.windowMs,
      totalBlocked: this.totalBlocked,
    };
  }

  destroy(): void {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
    this.buckets.clear();
  }
}

export function extractClientKey(req: Request): string {
  const rawForwarded = req.headers['x-forwarded-for'];
  const forwardedIp =
    typeof rawForwarded === 'string'
      ? rawForwarded.split(',')[0]?.trim()
      : Array.isArray(rawForwarded)
        ? rawForwarded[0]?.split(',')[0]?.trim()
        : '';

  const candidate = forwardedIp || req.ip || req.socket?.remoteAddress || 'unknown';
  return candidate.slice(0, 128);
}

export function createRateLimitMiddleware(limiter: SlidingWindowRateLimiter) {
  const windowSec = Math.max(1, Math.round(limiter.policy.windowMs / 1_000));

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
    const clientKey = extractClientKey(req);
    const result = limiter.consume(clientKey);

    res.setHeader('X-RateLimit-Limit', String(result.limit));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(result.resetAtMs / 1_000)));
    res.setHeader(
      'X-RateLimit-Policy',
      `${result.limit};w=${windowSec};tier="${limiter.policy.tier}"`
    );

    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      const requestId = (res.locals.requestId as string | undefined) ?? undefined;
      res.status(429).json({
        error: `Too many requests on the ${limiter.policy.tier} endpoint. Please retry in ${result.retryAfterSec}s.`,
        code: 'RATE_LIMITED',
        retryAfterSec: result.retryAfterSec,
        requestId,
      });
      return;
    }

    next();
  };
}
