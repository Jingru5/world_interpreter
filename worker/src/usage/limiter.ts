export interface RateLimits {
  clientRateLimitPerMinute: number;
}

export type LimitDecision =
  | { allowed: true }
  | { allowed: false; code: "RATE_LIMITED"; retryAfterSeconds: number };

interface WindowCounter {
  count: number;
  expiresAt: number;
}

/**
 * Per-client fixed-window rate limit held in isolate memory.
 *
 * The app is BYOK-only: Gemini quota and cost belong to each user's own API key, so there is no
 * app-level daily cap or global cap. The per-client limit only slows down abusive bursts while
 * keeping isolate memory bounded.
 */
export class UsageLimiter {
  private readonly clientWindows = new Map<string, WindowCounter>();

  constructor(private readonly now: () => number = Date.now) {}

  reserve(clientId: string, limits: RateLimits): LimitDecision {
    const nowMs = this.now();
    const windowStart = Math.floor(nowMs / 60_000) * 60_000;
    const resetAt = windowStart + 60_000;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - nowMs) / 1000));

    this.prune(this.clientWindows, nowMs);

    const clientCount = this.bump(this.clientWindows, `${clientId}:${windowStart}`, resetAt);
    if (clientCount > limits.clientRateLimitPerMinute) {
      return { allowed: false, code: "RATE_LIMITED", retryAfterSeconds };
    }

    return { allowed: true };
  }

  private bump(map: Map<string, WindowCounter>, key: string, expiresAt: number): number {
    const existing = map.get(key);
    if (existing && existing.expiresAt > this.now()) {
      existing.count += 1;
      return existing.count;
    }
    map.set(key, { count: 1, expiresAt });
    return 1;
  }

  private prune(map: Map<string, WindowCounter>, nowMs: number): void {
    if (map.size < 500) return;
    for (const [key, value] of map) {
      if (value.expiresAt <= nowMs) map.delete(key);
    }
    // Absolute guard against unbounded growth under abuse.
    if (map.size > 5000) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
  }
}
