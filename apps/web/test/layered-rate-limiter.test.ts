import { afterEach, describe, expect, it, vi } from 'vitest';
import { LayeredRateLimiter, SHARED_ASKS_A_CALLER, SHARED_ASKS_A_DAY, SHARED_RETRY_MS, type LayeredOptions } from '../src/server/layered-rate-limiter';
import { callerOf, MemoryRateLimiter, rateKey, type RateDecision, type RateLimiter, type RateRule } from '../src/server/rate-limit';
import { ServiceError } from '../src/server/service-request';

/**
 * An instance's own counts in front of the shared limiter (RELAY step 98d1): what it answers, and
 * how often it asks. The contract suite holds it to the same decisions as the others
 * (contract.web.test.ts).
 */
const T0 = Date.UTC(2026, 11, 16, 9, 0, 0);
const DAY = 86_400_000;
const SECRET = 's'.repeat(32);
const RULE: RateRule = { limit: 10, windowMs: 600_000 };
const key = (scope: string, caller: string): string => rateKey(scope, caller, SECRET);

/** A shared limiter that counts its questions, on the test's clock; `down` makes it fail. */
function shared(clock: { now: number }) {
  const inner = new MemoryRateLimiter({ now: () => clock.now });
  const asked: string[] = [];
  const state = { down: false };
  const limiter: RateLimiter = {
    limit: (k, rule): Promise<RateDecision> => {
      asked.push(k);
      return state.down ? Promise.reject(new ServiceError('UPSTASH_HTTP_429')) : inner.limit(k, rule);
    },
    ping: () => (state.down ? Promise.reject(new ServiceError('UPSTASH_HTTP_429')) : Promise.resolve()),
  };
  return { limiter, asked, state };
}

function layered(options: LayeredOptions = {}) {
  const clock = { now: T0 };
  const behind = shared(clock);
  const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  return { clock, behind, errors, rate: new LayeredRateLimiter(behind.limiter, { now: () => clock.now, ...options }) };
}

afterEach(() => vi.restoreAllMocks());

describe('LayeredRateLimiter', () => {
  it('asks the shared limiter once for a refusal, then refuses by itself until the moment it was given', async () => {
    const { clock, behind, rate } = layered();
    const k = key('pair-new', '203.0.113.1');
    for (let i = 0; i < RULE.limit; i++) expect((await rate.limit(k, RULE)).ok).toBe(true);
    for (let i = 0; i < 10_000; i++) expect((await rate.limit(k, RULE)).ok).toBe(false);
    expect(behind.asked).toHaveLength(RULE.limit + 1);
    clock.now += RULE.windowMs - 1;
    expect(await rate.limit(k, RULE)).toStrictEqual({ ok: false, retryAfterMs: 1 });
    expect(behind.asked).toHaveLength(RULE.limit + 1);
    clock.now += 1;
    expect(await rate.limit(k, RULE)).toStrictEqual({ ok: true, remaining: RULE.limit - 1 });
    expect(behind.asked).toHaveLength(RULE.limit + 2);
  });

  it('keeps a refusal to its own key and its own rule', async () => {
    const { behind, rate } = layered();
    const one = { limit: 1, windowMs: 60_000 };
    await rate.limit(key('a', 'x'), one);
    expect((await rate.limit(key('a', 'x'), one)).ok).toBe(false);
    expect((await rate.limit(key('a', 'y'), one)).ok).toBe(true);
    expect((await rate.limit(key('b', 'x'), one)).ok).toBe(true);
    expect((await rate.limit(key('a', 'x'), { limit: 3, windowMs: 60_000 })).ok).toBe(true);
    expect(behind.asked).toHaveLength(5);
  });

  it('counts a rule marked `here` by itself and asks nothing', async () => {
    const { behind, rate } = layered();
    const poll: RateRule = { ...RULE, counted: 'here' };
    const k = key('pair-tv', '203.0.113.1');
    for (let i = 0; i < RULE.limit; i++) expect((await rate.limit(k, poll)).ok).toBe(true);
    expect((await rate.limit(k, poll)).ok).toBe(false);
    expect(behind.asked).toStrictEqual([]);
  });

  it('asks so often a UTC day for one caller, over all its scopes, and goes on counting by itself', async () => {
    const { clock, behind, rate } = layered({ asksACaller: 8 });
    const rule: RateRule = { limit: 6, windowMs: 2 * DAY };
    const caller = '203.0.113.1';
    for (let i = 0; i < 4; i++) for (const scope of ['a', 'b']) expect((await rate.limit(key(scope, caller), rule)).ok).toBe(true);
    expect(behind.asked).toHaveLength(8);
    // The share is used: two more of each scope's six, counted here from the four let in before.
    for (const scope of ['a', 'b']) {
      expect(await rate.limit(key(scope, caller), rule)).toStrictEqual({ ok: true, remaining: 1 });
      expect(await rate.limit(key(scope, caller), rule)).toStrictEqual({ ok: true, remaining: 0 });
      expect((await rate.limit(key(scope, caller), rule)).ok).toBe(false);
    }
    expect(behind.asked).toHaveLength(8);
    // Another caller has a share of its own, and the next day gives this one a new one.
    await rate.limit(key('a', '203.0.113.2'), rule);
    expect(behind.asked).toHaveLength(9);
    clock.now += DAY;
    await rate.limit(key('c', caller), rule);
    expect(behind.asked).toHaveLength(10);
  });

  it('asks so often a UTC day in all, and goes on counting by itself', async () => {
    const { clock, behind, rate } = layered({ asksADay: 20 });
    for (let i = 0; i < 50; i++) expect((await rate.limit(key('a', `198.51.100.${i}`), RULE)).ok).toBe(true);
    expect(behind.asked).toHaveLength(20);
    const late = key('a', '198.51.100.49');
    for (let i = 1; i < RULE.limit; i++) expect((await rate.limit(late, RULE)).ok).toBe(true);
    expect((await rate.limit(late, RULE)).ok).toBe(false);
    expect(behind.asked).toHaveLength(20);
    clock.now += DAY;
    await rate.limit(key('a', '198.51.100.1'), RULE);
    expect(behind.asked).toHaveLength(21);
  });

  it('holds the limits by itself while the shared limiter fails, and asks it again after a while', async () => {
    const { clock, behind, errors, rate } = layered();
    const k = key('licence-redeem', '203.0.113.1');
    for (let i = 0; i < 4; i++) await rate.limit(k, RULE);
    behind.state.down = true;
    for (let i = 4; i < RULE.limit; i++) expect((await rate.limit(k, RULE)).ok).toBe(true);
    expect((await rate.limit(k, RULE)).ok).toBe(false);
    // One failed question and one line for them all.
    expect(behind.asked).toHaveLength(5);
    expect(errors.mock.calls).toStrictEqual([['rate limiter: the shared one failed, counting here (UPSTASH_HTTP_429)']]);
    await expect(rate.ping()).rejects.toThrow('UPSTASH_HTTP_429');
    behind.state.down = false;
    clock.now += SHARED_RETRY_MS - 1;
    await rate.limit(key('a', 'other'), RULE);
    expect(behind.asked).toHaveLength(5);
    clock.now += 1;
    await rate.limit(key('a', 'other'), RULE);
    expect(behind.asked).toHaveLength(6);
    await expect(rate.ping()).resolves.toBeUndefined();
  });

  it('fails with the shared limiter for a rule marked `shared`, whatever share is used, and keeps its refusals', async () => {
    const { behind, rate } = layered({ asksADay: 1, asksACaller: 1 });
    const all: RateRule = { limit: 2, windowMs: DAY, counted: 'shared' };
    expect((await rate.limit('subscribe-all', all)).ok).toBe(true);
    expect((await rate.limit('subscribe-all', all)).ok).toBe(true);
    for (let i = 0; i < 100; i++) expect((await rate.limit('subscribe-all', all)).ok).toBe(false);
    expect(behind.asked).toHaveLength(3);
    behind.state.down = true;
    await expect(rate.limit('mail-sent:2026-12-16', all)).rejects.toThrow('UPSTASH_HTTP_429');
    await expect(rate.limit('mail-sent:2026-12-16', all)).rejects.toThrow('UPSTASH_HTTP_429');
  });

  it('tells its meter each call, whatever answers it, and each question the shared limiter answered', async () => {
    const told: string[] = [];
    const meter = { called: () => Promise.resolve(void told.push('called')), asked: () => Promise.resolve(void told.push('asked')) };
    const { clock, behind, rate } = layered({ meter });
    const one: RateRule = { limit: 1, windowMs: 3 * DAY };
    const k = key('a', 'x');
    await rate.limit(k, one);
    await rate.limit(k, one);
    expect(told).toStrictEqual(['called', 'asked', 'called', 'asked']);
    // From its memory, and by its own count: a call each, no question.
    await rate.limit(k, one);
    await rate.limit(key('b', 'x'), { ...RULE, counted: 'here' });
    expect(told.slice(4)).toStrictEqual(['called', 'called']);
    // Down: the question that failed isn't counted, and nothing more is told until it is asked again.
    behind.state.down = true;
    await rate.limit(key('c', 'x'), RULE);
    expect(told.slice(6)).toStrictEqual(['called']);
    await rate.limit(key('c', 'x'), RULE);
    await rate.limit(key('b', 'x'), { ...RULE, counted: 'here' });
    expect(told.slice(7)).toStrictEqual([]);
    behind.state.down = false;
    clock.now += SHARED_RETRY_MS;
    await rate.limit(key('c', 'x'), RULE);
    expect(told.slice(7)).toStrictEqual(['called', 'asked']);
  });

  it('refuses a rule that allows nothing before it asks or keeps anything', async () => {
    const { behind, rate } = layered();
    await expect(rate.limit('k', { limit: 0, windowMs: 1 })).rejects.toThrow(RangeError);
    expect(behind.asked).toStrictEqual([]);
  });

  it('stays inside the free month at three commands a question', () => {
    expect(SHARED_ASKS_A_DAY * 3 * 31).toBeLessThan(500_000);
    expect(SHARED_ASKS_A_CALLER).toBeLessThanOrEqual(SHARED_ASKS_A_DAY / 10);
  });
});

describe('callerOf', () => {
  it('is the same for one caller in every scope, and no other', () => {
    expect(callerOf(key('a', 'x'))).toBe(callerOf(key('b-c', 'x')));
    expect(callerOf(key('a', 'x'))).not.toBe(callerOf(key('a', 'y')));
    expect(callerOf(key('a', 'x'))).toHaveLength(43);
  });
});

describe('MemoryRateLimiter holds a bounded number of keys', () => {
  it('drops the key it has held longest for a new one past its cap', async () => {
    const rate = new MemoryRateLimiter({ now: () => T0, maxKeys: 3 });
    const one = { limit: 1, windowMs: DAY };
    for (const k of ['a', 'b', 'c', 'd']) expect((await rate.limit(k, one)).ok).toBe(true);
    expect(rate.keys).toBe(3);
    expect((await rate.limit('d', one)).ok).toBe(false);
    expect((await rate.limit('b', one)).ok).toBe(false);
    expect((await rate.limit('a', one)).ok).toBe(true);
  });
});
