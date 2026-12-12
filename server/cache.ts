/**
 * Bounded LRU + TTL cache with in-flight request deduplication (singleflight).
 * Prevents cache stampedes when concurrent requests hit the same expensive upstream resource.
 */

export interface CacheStats {
  name: string;
  size: number;
  maxEntries: number;
  hits: number;
  misses: number;
  coalesced: number;
  evictions: number;
  hitRate: number;
}

interface CacheEntry<V> {
  value: V;
  expiresAt: number;
  createdAt: number;
}

export interface LruTtlCacheOptions {
  name: string;
  maxEntries: number;
  defaultTtlMs: number;
  now?: () => number;
}

export class LruTtlCache<V> {
  private readonly name: string;
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number;
  private readonly now: () => number;
  private readonly store = new Map<string, CacheEntry<V>>();
  private readonly inFlight = new Map<string, Promise<V>>();

  private hits = 0;
  private misses = 0;
  private coalesced = 0;
  private evictions = 0;

  constructor(options: LruTtlCacheOptions) {
    if (options.maxEntries < 1) {
      throw new Error('maxEntries must be >= 1');
    }
    if (options.defaultTtlMs < 1) {
      throw new Error('defaultTtlMs must be >= 1');
    }
    this.name = options.name;
    this.maxEntries = options.maxEntries;
    this.defaultTtlMs = options.defaultTtlMs;
    this.now = options.now ?? (() => Date.now());
  }

  get(key: string): V | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }

    if (entry.expiresAt <= this.now()) {
      this.store.delete(key);
      this.misses += 1;
      return undefined;
    }

    // Refresh recency in Map iteration order (LRU)
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits += 1;
    return entry.value;
  }

  has(key: string): boolean {
    const entry = this.store.get(key);
    if (!entry) return false;
    if (entry.expiresAt <= this.now()) {
      this.store.delete(key);
      return false;
    }
    return true;
  }

  set(key: string, value: V, ttlMs = this.defaultTtlMs): void {
    const effectiveTtl = ttlMs > 0 ? ttlMs : this.defaultTtlMs;
    const now = this.now();

    if (this.store.has(key)) {
      this.store.delete(key);
    }

    while (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      this.store.delete(oldestKey);
      this.evictions += 1;
    }

    this.store.set(key, {
      value,
      createdAt: now,
      expiresAt: now + effectiveTtl,
    });
  }

  delete(key: string): boolean {
    return this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  /**
   * Sweep expired entries to keep memory footprint tight during idle periods.
   */
  pruneExpired(): number {
    const now = this.now();
    let removed = 0;
    for (const [key, entry] of this.store.entries()) {
      if (entry.expiresAt <= now) {
        this.store.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  /**
   * Return cached value, join an already in-flight fetch for the same key (singleflight),
   * or execute `loader` once and cache its result.
   * Failed promises are never cached so transient errors recover immediately.
   */
  async getOrLoad(
    key: string,
    loader: () => Promise<V>,
    options?: {
      ttlMs?: number;
      shouldCache?: (value: V) => boolean;
      bypassCache?: boolean;
    }
  ): Promise<{ value: V; status: 'HIT' | 'MISS' | 'COALESCED' }> {
    if (!options?.bypassCache) {
      const cached = this.get(key);
      if (cached !== undefined) {
        return { value: cached, status: 'HIT' };
      }
    }

    const existingFlight = this.inFlight.get(key);
    if (existingFlight) {
      this.coalesced += 1;
      const value = await existingFlight;
      return { value, status: 'COALESCED' };
    }

    const flight = Promise.resolve()
      .then(() => loader())
      .then((value) => {
        const allowCache = options?.shouldCache ? options.shouldCache(value) : true;
        if (allowCache) {
          this.set(key, value, options?.ttlMs ?? this.defaultTtlMs);
        }
        return value;
      })
      .finally(() => {
        if (this.inFlight.get(key) === flight) {
          this.inFlight.delete(key);
        }
      });

    this.inFlight.set(key, flight);
    const value = await flight;
    return { value, status: 'MISS' };
  }

  getStats(): CacheStats {
    const total = this.hits + this.misses;
    return {
      name: this.name,
      size: this.store.size,
      maxEntries: this.maxEntries,
      hits: this.hits,
      misses: this.misses,
      coalesced: this.coalesced,
      evictions: this.evictions,
      hitRate: total > 0 ? Math.round((this.hits / total) * 1000) / 1000 : 0,
    };
  }
}
