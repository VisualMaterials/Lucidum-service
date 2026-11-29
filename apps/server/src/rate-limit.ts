export interface RateLimitConfig {
  /** Bucket size: the most tool calls a client can make in a burst. */
  capacity: number;
  /** Tokens added back per second, up to `capacity`. */
  refillPerSecond: number;
  /** Most clients tracked at once; the least recently seen is dropped beyond this. */
  maxClients: number;
}

/**
 * Defaults: a burst of 30 calls, then 1 call per second sustained.
 * These are starting values chosen for a demo, not tuned against real traffic.
 */
export const DEFAULT_RATE_LIMIT: RateLimitConfig = { capacity: 30, refillPerSecond: 1, maxClients: 10_000 };

export type TakeResult = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/** In-memory token bucket per client key. Keys are never logged. */
export class TokenBucketLimiter {
  private readonly buckets = new Map<string, { tokens: number; updated: number }>();
  private readonly config: RateLimitConfig;
  private readonly now: () => number;

  constructor(config: RateLimitConfig, now: () => number = Date.now) {
    this.config = config;
    this.now = now;
    if (config.capacity < 1 || config.refillPerSecond <= 0) {
      throw new Error("rate limit needs capacity >= 1 and refillPerSecond > 0");
    }
  }

  take(key: string): TakeResult {
    const t = this.now();
    const prev = this.buckets.get(key);
    const elapsed = prev ? Math.max(0, t - prev.updated) / 1000 : 0;
    const tokens = prev
      ? Math.min(this.config.capacity, prev.tokens + elapsed * this.config.refillPerSecond)
      : this.config.capacity;

    // Re-insert so Map order tracks recency; evict the oldest beyond maxClients.
    this.buckets.delete(key);
    if (tokens < 1) {
      this.buckets.set(key, { tokens, updated: t });
      return { allowed: false, retryAfterSeconds: Math.ceil((1 - tokens) / this.config.refillPerSecond) };
    }
    this.buckets.set(key, { tokens: tokens - 1, updated: t });
    while (this.buckets.size > this.config.maxClients) {
      const oldest = this.buckets.keys().next().value;
      if (oldest === undefined) break;
      this.buckets.delete(oldest);
    }
    return { allowed: true };
  }
}
