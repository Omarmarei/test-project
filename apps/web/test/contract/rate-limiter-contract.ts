import { randomBytes } from 'node:crypto';
import { expect, it } from 'vitest';
import type { RateLimiter } from '../../src/server/rate-limit';

/**
 * The rate limiter's contract (RELAY step 65a): one suite that the memory fake, Redis behind an
 * Upstash-style REST stand-in and Upstash itself must all pass, with the same exact decisions.
 * Both limiters take the clock from their caller, so a fake clock drives a real Redis too.
 */
export interface LimiterSubject {
  readonly limiter: RateLimiter;
  /** Moves the limiter's clock on by `ms`. */
  elapse(ms: number): void;
}

/** Defines the contract's cases; call it inside a `describe`, with the subject made in its `beforeAll`. */
export function rateLimiterContract(subject: () => LimiterSubject): void {
  // Each run's own keys: the real services keep what an earlier run left behind.
  const run = randomBytes(12).toString('base64url');
  const key = (name: string): string => `contract:${run}:${name}`;

  it('answers a ping (step 65b: GET /v1/health)', async () => {
    const { limiter } = subject();
    await expect(limiter.ping()).resolves.toBeUndefined();
  });

  it('lets `limit` requests through in a window, then says when the next one may come', async () => {
    const { limiter, elapse } = subject();
    const rule = { limit: 3, windowMs: 60_000 };
    const k = key('window');
    expect(await limiter.limit(k, rule)).toStrictEqual({ ok: true, remaining: 2 });
    elapse(10_000);
    expect(await limiter.limit(k, rule)).toStrictEqual({ ok: true, remaining: 1 });
    elapse(10_000);
    expect(await limiter.limit(k, rule)).toStrictEqual({ ok: true, remaining: 0 });
    elapse(5_000);
    // The first request leaves the window 60 s after it came: 35 s from now.
    expect(await limiter.limit(k, rule)).toStrictEqual({ ok: false, retryAfterMs: 35_000 });
    elapse(34_999);
    expect(await limiter.limit(k, rule)).toStrictEqual({ ok: false, retryAfterMs: 1 });
    elapse(1);
    expect(await limiter.limit(k, rule)).toStrictEqual({ ok: true, remaining: 0 });
    // Now the second request is the oldest in the window.
    expect(await limiter.limit(k, rule)).toStrictEqual({ ok: false, retryAfterMs: 10_000 });
  });

  it("doesn't count refused requests", async () => {
    const { limiter, elapse } = subject();
    const rule = { limit: 1, windowMs: 1_000 };
    const k = key('refused');
    expect((await limiter.limit(k, rule)).ok).toBe(true);
    for (let i = 0; i < 5; i++) {
      elapse(100);
      expect(await limiter.limit(k, rule)).toStrictEqual({ ok: false, retryAfterMs: 1_000 - 100 * (i + 1) });
    }
    elapse(500);
    expect(await limiter.limit(k, rule)).toStrictEqual({ ok: true, remaining: 0 });
  });

  it('counts requests in the same millisecond one by one', async () => {
    const { limiter } = subject();
    const rule = { limit: 3, windowMs: 60_000 };
    const k = key('same');
    const decisions = [];
    for (let i = 0; i < 4; i++) decisions.push(await limiter.limit(k, rule));
    expect(decisions).toStrictEqual([
      { ok: true, remaining: 2 },
      { ok: true, remaining: 1 },
      { ok: true, remaining: 0 },
      { ok: false, retryAfterMs: 60_000 },
    ]);
  });

  it('keeps keys apart', async () => {
    const { limiter } = subject();
    const rule = { limit: 1, windowMs: 60_000 };
    expect((await limiter.limit(key('a'), rule)).ok).toBe(true);
    expect((await limiter.limit(key('b'), rule)).ok).toBe(true);
    expect((await limiter.limit(key('a'), rule)).ok).toBe(false);
  });

  it('refuses a rule that allows nothing or has no window', async () => {
    const { limiter } = subject();
    for (const rule of [
      { limit: 0, windowMs: 1000 },
      { limit: 1, windowMs: 0 },
    ]) {
      await expect(Promise.resolve().then(() => limiter.limit(key('bad'), rule))).rejects.toThrow(RangeError);
    }
  });
}
