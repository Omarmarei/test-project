/**
 * The rate limiter on Upstash Redis, through its REST API (RELAY step 65a; architecture.md
 * §3.2-3.3). One request per decision: `POST <origin>/` with `["EVAL", script, …]` and the
 * database's token. The script keeps `MemoryRateLimiter`'s sliding-window log in a string,
 * so the two decide alike (the contract suite, apps/web/test/contract/, checks both against the
 * same cases, this one against Redis).
 *
 * One of the two files the outbound-network lint lets call `fetch` (eslint.config.js
 * `FETCH_ALLOWED_RULES`), only at the origin services.ts took from `UPSTASH_REDIS_REST_URL`.
 * A failure throws a `ServiceError`. `LayeredRateLimiter`, which every route asks, then counts in
 * the instance's memory, so the API stays up and a pairing code's guesses stay limited.
 *
 * Unlike the fake, a key used with two rules keeps only the current rule's window. Every route
 * scope has one rule, so none sees the difference.
 */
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

/** Before every key here: a log packed in a string, apart from the sorted sets of before step 98d1. */
export const LOG_KEY_PREFIX = 'log:';

/**
 * KEYS[1] the log, the times of the counted calls with commas between; ARGV now, windowMs, limit.
 * Keeps the times inside the window and either refuses (uncounted), answering the wait until the
 * oldest counted entry leaves, or adds `now` and keeps the log one window. Answers `{1, remaining}`
 * or `{0, retryAfterMs}`.
 *
 * Upstash bills the `EVAL` and each command inside it, so the log is one string: 3 commands for a
 * call let in and 2 for one refused, whatever the limit.
 */
export const SLIDING_WINDOW_SCRIPT = [
  'local now = tonumber(ARGV[1])',
  'local window = tonumber(ARGV[2])',
  'local limit = tonumber(ARGV[3])',
  "local log = redis.call('GET', KEYS[1])",
  'local kept = {}',
  'if log then',
  "  for at in string.gmatch(log, '%d+') do",
  '    if tonumber(at) > now - window then kept[#kept + 1] = at end',
  '  end',
  'end',
  'if #kept >= limit then',
  '  return {0, tonumber(kept[#kept - limit + 1]) + window - now}',
  'end',
  'kept[#kept + 1] = ARGV[1]',
  "redis.call('SET', KEYS[1], table.concat(kept, ','), 'PX', window)",
  'return {1, limit - #kept}',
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
    return this.command(['EVAL', SLIDING_WINDOW_SCRIPT, '1', `${LOG_KEY_PREFIX}${key}`, String(now), String(rule.windowMs), String(rule.limit)]).then((result) => {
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
