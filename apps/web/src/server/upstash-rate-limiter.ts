/**
 * The rate limiter on Upstash Redis, through its REST API (RELAY step 65a; architecture.md
 * §3.2-3.3). One request per decision: `POST <origin>/` with `["EVAL", script, …]` and the
 * database's token. The script keeps `MemoryRateLimiter`'s sliding-window log in a sorted set,
 * so the two decide alike (the contract suite, apps/web/test/contract/, checks both against the
 * same cases, this one against Redis).
 *
 * One of the two files the outbound-network lint lets call `fetch` (eslint.config.js
 * `FETCH_ALLOWED_RULES`), only at the origin services.ts took from `UPSTASH_REDIS_REST_URL`.
 * A failure throws a `ServiceError`, so the route answers 503: when Upstash is down the API
 * fails closed, and a pairing code's guesses stay limited.
 *
 * Unlike the fake, a key used with two rules keeps only the current rule's window. Every route
 * scope has one rule, so none sees the difference.
 */
import { randomBytes } from 'node:crypto';
import { checkRule, type RateDecision, type RateLimiter, type RateRule } from './rate-limit';
import { drain, originOf, serviceRequest, ServiceError } from './service-request';

export interface UpstashEndpoint {
  /** `https://<database>.upstash.io`, or a stand-in's `http://127.0.0.1:<port>` in tests. */
  readonly url: string;
  readonly token: string;
}

export interface UpstashRateLimiterOptions {
  readonly fetch?: typeof fetch;
  readonly now?: () => number;
  readonly timeoutMs?: number;
}

/** How long a decision may take before the route answers 503. */
export const UPSTASH_TIMEOUT_MS = 2_000;

/** A token: printable, no spaces, at most 512 characters. */
export const UPSTASH_TOKEN = /^[\x21-\x7e]{1,512}$/;

/**
 * KEYS[1] the log; ARGV now, windowMs, limit, member. Drops the entries the window has passed,
 * counts the rest, and either refuses (uncounted), answering the wait until the oldest counted
 * entry leaves, or adds `member` and keeps the log one window. Answers `{1, remaining}` or
 * `{0, retryAfterMs}`.
 */
export const SLIDING_WINDOW_SCRIPT = [
  'local now = tonumber(ARGV[1])',
  'local window = tonumber(ARGV[2])',
  'local limit = tonumber(ARGV[3])',
  "redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)",
  "local count = redis.call('ZCARD', KEYS[1])",
  'if count >= limit then',
  "  local oldest = redis.call('ZRANGE', KEYS[1], count - limit, count - limit, 'WITHSCORES')",
  '  return {0, tonumber(oldest[2]) + window - now}',
  'end',
  "redis.call('ZADD', KEYS[1], now, ARGV[4])",
  "redis.call('PEXPIRE', KEYS[1], window)",
  'return {1, limit - count - 1}',
].join('\n');

const whole = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value);

export class UpstashRateLimiter implements RateLimiter {
  private readonly origin: string;
  private readonly token: string;
  private readonly send: typeof fetch;
  private readonly now: () => number;
  private readonly timeoutMs: number;

  constructor(endpoint: UpstashEndpoint, options: UpstashRateLimiterOptions = {}) {
    this.origin = originOf(endpoint.url);
    if (!UPSTASH_TOKEN.test(endpoint.token)) throw new RangeError('not a token');
    this.token = endpoint.token;
    this.send = options.fetch ?? fetch;
    this.now = options.now ?? Date.now;
    this.timeoutMs = options.timeoutMs ?? UPSTASH_TIMEOUT_MS;
  }

  limit(key: string, rule: RateRule): Promise<RateDecision> {
    checkRule(rule);
    const now = this.now();
    // Two requests in one millisecond are two entries: the member is the time and 12 random bytes.
    const member = `${now}-${randomBytes(12).toString('base64url')}`;
    return this.command(['EVAL', SLIDING_WINDOW_SCRIPT, '1', key, String(now), String(rule.windowMs), String(rule.limit), member]).then((result) => {
      if (!Array.isArray(result) || result.length !== 2 || !whole(result[1]) || result[1] < 0) throw new ServiceError('UPSTASH_BAD_ANSWER');
      if (result[0] === 1) return { ok: true, remaining: result[1] };
      if (result[0] === 0 && result[1] >= 1) return { ok: false, retryAfterMs: result[1] };
      throw new ServiceError('UPSTASH_BAD_ANSWER');
    });
  }

  /** Whether Upstash answers and takes the token (`GET /v1/health`, step 65b): `PING` answers `PONG`. */
  ping(): Promise<void> {
    return this.command(['PING']).then((result) => {
      if (result !== 'PONG') throw new ServiceError('UPSTASH_BAD_ANSWER');
    });
  }

  /** One command over the REST API: its `result`, or a `ServiceError`. */
  private command(words: readonly string[]): Promise<unknown> {
    const headers = { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' };
    return serviceRequest('UPSTASH', this.send, this.origin, `${this.origin}/`, { method: 'POST', headers, body: JSON.stringify(words) }, this.timeoutMs).then(async (response) => {
      if (response.status !== 200) {
        await drain(response);
        throw new ServiceError(`UPSTASH_HTTP_${response.status}`);
      }
      let answer: unknown;
      try {
        answer = await response.json();
      } catch {
        throw new ServiceError('UPSTASH_BAD_ANSWER');
      }
      if (typeof answer === 'object' && answer !== null && 'error' in answer) throw new ServiceError('UPSTASH_ERROR');
      return typeof answer === 'object' && answer !== null ? (answer as { result?: unknown }).result : undefined;
    });
  }
}
