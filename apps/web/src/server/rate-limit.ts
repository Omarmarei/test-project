/**
 * Rate limiting (architecture.md §3.2-3.3; RELAY step 29b2a): Upstash Redis in production
 * (upstash-rate-limiter.ts, step 65a, with a narrow exception in the outbound-network lint) behind
 * each instance's own counts (layered-rate-limiter.ts, step 98d1), `MemoryRateLimiter` alone in
 * development and tests.
 *
 * IP addresses are used for rate limiting only and never stored: a route limits on `rateKey`,
 * an HMAC of the address's group (`callerKey`, http.ts) under a server secret, so not even the
 * limiter's store holds an IP.
 */
import { createHmac } from 'node:crypto';

/** At most `limit` requests in any `windowMs`. */
export interface RateRule {
  readonly limit: number;
  readonly windowMs: number;
  /**
   * Where `LayeredRateLimiter` counts it (step 98d1). Unset: in the shared limiter, or in this
   * instance's memory while that one is down or its share of the day is used. `here`: always in this
   * instance's memory, for a poll or a report, where a count per instance is enough. `shared`: never
   * here alone, so the caller fails when the shared limiter does (what may be spent in all).
   */
  readonly counted?: 'here' | 'shared';
}

export type RateDecision = { readonly ok: true; readonly remaining: number } | { readonly ok: false; readonly retryAfterMs: number };

export interface RateLimiter {
  /** Counts one request against `key` and says whether it may go ahead. */
  limit(key: string, rule: RateRule): Promise<RateDecision>;
  /** Resolves when the limiter answers and lets this server in; rejects otherwise (`GET /v1/health`, step 65b). */
  ping(): Promise<void>;
}

/** `<scope>:<b64url(HMAC-SHA256(secret, value))>`: what the limiter keys on instead of an IP. */
export function rateKey(scope: string, value: string, secret: string): string {
  if (!/^[a-z][a-z0-9-]{0,31}$/.test(scope)) throw new RangeError('a scope is a short lower-case name');
  if (secret.length < 32) throw new RangeError('the rate key secret is at least 32 characters');
  return `${scope}:${createHmac('sha256', secret).update(value).digest('base64url')}`;
}

/** Who a `rateKey` names, whatever its scope: what follows the last colon. */
export function callerOf(key: string): string {
  return key.slice(key.lastIndexOf(':') + 1);
}

/** The `Retry-After` header's value: whole seconds, at least 1. */
export function retryAfterSeconds(decision: Extract<RateDecision, { ok: false }>): string {
  return String(Math.max(1, Math.ceil(decision.retryAfterMs / 1000)));
}

/** Every limiter refuses a rule that allows nothing or has no window, before anything else (RangeError). */
export function checkRule(rule: RateRule): void {
  if (!Number.isInteger(rule.limit) || rule.limit < 1) throw new RangeError('a limit is at least 1 request');
  if (!Number.isInteger(rule.windowMs) || rule.windowMs < 1) throw new RangeError('a window is at least 1 ms');
}

/** The keys a `MemoryRateLimiter` holds at most: a new one past it takes the place of the one held longest. */
export const MEMORY_KEYS_MAX = 20_000;
/** How often it looks for keys whose window has passed. */
export const MEMORY_SWEEP_MS = 1_000;

/**
 * A sliding-window log in memory: exact for the calls this process sees. Development and tests use
 * it alone, production as `LayeredRateLimiter`'s own counts. Each key keeps the times of its
 * requests inside the window; a refused request isn't counted. Keys whose window has passed are
 * dropped as calls come in, at most once every `MEMORY_SWEEP_MS`, and `maxKeys` bounds the rest.
 */
export class MemoryRateLimiter implements RateLimiter {
  private readonly log = new Map<string, { times: number[]; windowMs: number }>();
  private readonly now: () => number;
  private readonly maxKeys: number;
  private sweptAt = -Infinity;

  constructor(options: { readonly now?: () => number; readonly maxKeys?: number } = {}) {
    this.now = options.now ?? Date.now;
    this.maxKeys = options.maxKeys ?? MEMORY_KEYS_MAX;
  }

  limit(key: string, rule: RateRule): Promise<RateDecision> {
    checkRule(rule);
    const now = this.now();
    if (Math.abs(now - this.sweptAt) >= MEMORY_SWEEP_MS) this.sweep(now);
    const entry = this.log.get(key) ?? { times: [], windowMs: rule.windowMs };
    entry.windowMs = Math.max(entry.windowMs, rule.windowMs);
    const recent = entry.times.filter((at) => at > now - rule.windowMs);
    if (recent.length >= rule.limit) {
      const oldest = recent[recent.length - rule.limit]!;
      return Promise.resolve({ ok: false, retryAfterMs: oldest + rule.windowMs - now });
    }
    entry.times = [...entry.times.filter((at) => at > now - entry.windowMs), now];
    if (!this.log.has(key) && this.log.size >= this.maxKeys) this.log.delete(this.log.keys().next().value!);
    this.log.set(key, entry);
    return Promise.resolve({ ok: true, remaining: rule.limit - recent.length - 1 });
  }

  /** Always there: it is this process's memory. */
  ping(): Promise<void> {
    return Promise.resolve();
  }

  /** The keys it holds (tests). */
  get keys(): number {
    return this.log.size;
  }

  private sweep(now: number): void {
    this.sweptAt = now;
    for (const [key, entry] of this.log) {
      const last = entry.times[entry.times.length - 1];
      if (last === undefined || last <= now - entry.windowMs) this.log.delete(key);
    }
  }
}
