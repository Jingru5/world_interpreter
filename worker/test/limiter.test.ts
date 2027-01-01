import { describe, expect, it } from "vitest";
import { UsageLimiter, type RateLimits } from "../src/usage/limiter";

const LIMITS: RateLimits = { clientRateLimitPerMinute: 2 };

describe("UsageLimiter", () => {
  it("allows a client up to its per-minute limit and blocks further calls with RATE_LIMITED", () => {
    const now = Date.UTC(2027, 0, 1, 10, 0, 10);
    const limiter = new UsageLimiter(() => now);

    expect(limiter.reserve("client-a", LIMITS)).toEqual({ allowed: true });
    expect(limiter.reserve("client-a", LIMITS)).toEqual({ allowed: true });

    const blocked = limiter.reserve("client-a", LIMITS);
    expect(blocked.allowed).toBe(false);
    if (blocked.allowed) return;
    expect(blocked.code).toBe("RATE_LIMITED");
    // Window resets at 10:01:00, 50 seconds after 10:00:10.
    expect(blocked.retryAfterSeconds).toBe(50);
  });

  it("tracks different clients independently", () => {
    const now = Date.UTC(2027, 0, 1, 10, 0, 10);
    const limiter = new UsageLimiter(() => now);

    expect(limiter.reserve("client-a", LIMITS).allowed).toBe(true);
    expect(limiter.reserve("client-a", LIMITS).allowed).toBe(true);
    expect(limiter.reserve("client-a", LIMITS).allowed).toBe(false);

    expect(limiter.reserve("client-b", LIMITS).allowed).toBe(true);
    expect(limiter.reserve("client-b", LIMITS).allowed).toBe(true);
    expect(limiter.reserve("client-b", LIMITS).allowed).toBe(false);
  });

  it("resets after the minute window rolls over", () => {
    let now = Date.UTC(2027, 0, 1, 10, 0, 59);
    const limiter = new UsageLimiter(() => now);

    expect(limiter.reserve("client-a", LIMITS).allowed).toBe(true);
    expect(limiter.reserve("client-a", LIMITS).allowed).toBe(true);
    const blocked = limiter.reserve("client-a", LIMITS);
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) expect(blocked.retryAfterSeconds).toBe(1);

    now = Date.UTC(2027, 0, 1, 10, 1, 0);
    expect(limiter.reserve("client-a", LIMITS).allowed).toBe(true);
  });

  it("prunes expired windows instead of growing without bound", () => {
    let now = Date.UTC(2027, 0, 1, 10, 0, 0);
    const limiter = new UsageLimiter(() => now);
    const limits: RateLimits = { clientRateLimitPerMinute: 1 };

    for (let minute = 0; minute < 200; minute += 1) {
      for (let client = 0; client < 8; client += 1) {
        expect(limiter.reserve(`client-${client}`, limits).allowed).toBe(true);
      }
      now += 60_000;
    }

    // Expired windows were pruned, so memory stays bounded...
    const internal = limiter as unknown as { clientWindows: Map<string, unknown> };
    expect(internal.clientWindows.size).toBeLessThan(520);
    // ...while the current window is still enforced.
    expect(limiter.reserve("client-0", limits).allowed).toBe(true);
    expect(limiter.reserve("client-0", limits).allowed).toBe(false);
  });
});
