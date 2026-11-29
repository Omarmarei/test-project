import { describe, expect, it } from 'vitest';
import { errorKind } from '../src/server/health';
import { ServiceError } from '../src/server/service-request';
import { SLIDING_WINDOW_SCRIPT, UPSTASH_TIMEOUT_MS, UpstashRateLimiter } from '../src/server/upstash-rate-limiter';

/**
 * The Upstash rate limiter's requests (RELAY step 65a), against a fake `fetch`: one REST call per
 * request, and what it makes of each answer. The script's decisions are proven against Redis by
 * the contract suite (contract.web.test.ts, with the stand-ins).
 */
const URL_ = 'https://eu1-lablo-test.upstash.io';
const TOKEN = 'lablo-test-token-not-a-real-one';
const NOW = 1_800_000_000_000;

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

function upstash(answer: (call: Call) => Response | 'hang' | 'fail', timeoutMs?: number) {
  const calls: Call[] = [];
  const fake = (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const call = { url: String(input), init };
    calls.push(call);
    const result = answer(call);
    if (result === 'fail') return Promise.reject(new TypeError('fetch failed'));
    if (result !== 'hang') return Promise.resolve(result);
    return new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(init.signal!.reason as Error));
    });
  };
  const limiter = new UpstashRateLimiter({ url: URL_, token: TOKEN }, { fetch: fake as typeof fetch, now: () => NOW, timeoutMs });
  return { limiter, calls };
}

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

async function serviceError(work: Promise<unknown>): Promise<string> {
  const error: unknown = await work.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ServiceError);
  return (error as ServiceError).code;
}

describe('UpstashRateLimiter', () => {
  it('sends one EVAL of the sliding-window script, with the key, the clock, the rule and a fresh member', async () => {
    const { limiter, calls } = upstash(() => json({ result: [1, 2] }));
    expect(await limiter.limit('pair-new:abc', { limit: 3, windowMs: 60_000 })).toStrictEqual({ ok: true, remaining: 2 });
    await limiter.limit('pair-new:abc', { limit: 3, windowMs: 60_000 });
    expect(calls).toHaveLength(2);
    const [{ url, init }] = calls as [Call];
    expect(url).toBe(`${URL_}/`);
    expect(init.method).toBe('POST');
    expect(init.headers).toStrictEqual({ authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' });
    const body = JSON.parse(init.body as string) as string[];
    expect(body.slice(0, 7)).toStrictEqual(['EVAL', SLIDING_WINDOW_SCRIPT, '1', 'pair-new:abc', String(NOW), '60000', '3']);
    expect(body).toHaveLength(8);
    expect(body[7]).toMatch(/^1800000000000-[A-Za-z0-9_-]{16}$/);
    // Two requests in the same millisecond are two entries in the log.
    expect((JSON.parse(calls[1]!.init.body as string) as string[])[7]).not.toBe(body[7]);
    expect(init.redirect).toBe('error');
    expect(init.cache).toBe('no-store');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("reads the script's refusal as the wait until the oldest counted request leaves the window", async () => {
    const { limiter } = upstash(() => json({ result: [0, 35_000] }));
    expect(await limiter.limit('k', { limit: 3, windowMs: 60_000 })).toStrictEqual({ ok: false, retryAfterMs: 35_000 });
  });

  it('keeps the script as the memory limiter decides: trim, count, refuse uncounted, else add and expire', () => {
    // The order of the calls is the decision (the contract suite proves it against Redis).
    const calls = [...SLIDING_WINDOW_SCRIPT.matchAll(/redis\.call\('([A-Z]+)'/g)].map((m) => m[1]);
    expect(calls).toStrictEqual(['ZREMRANGEBYSCORE', 'ZCARD', 'ZRANGE', 'ZADD', 'PEXPIRE']);
  });

  it('throws a ServiceError for an HTTP error, an error answer or an answer it cannot read', async () => {
    const answers = [
      json({ error: 'Unauthorized' }, 401),
      json({ error: 'ERR syntax' }, 400),
      json({ error: 'ERR something' }),
      json({ result: 'OK' }),
      json({ result: [1] }),
      json({ result: [1, 2, 3] }),
      json({ result: [0, 0] }),
      json({ result: [2, 1] }),
      json({ result: [1, -1] }),
      json({ result: [0, 1.5] }),
      json({ result: ['1', '2'] }),
      new Response('not json', { status: 200 }),
      json(null),
    ];
    const { limiter } = upstash(() => answers.shift()!);
    const codes = [];
    for (let i = 0; i < 13; i++) codes.push(await serviceError(limiter.limit('k', { limit: 3, windowMs: 1000 })));
    expect(codes).toStrictEqual([
      'UPSTASH_HTTP_401',
      'UPSTASH_HTTP_400',
      'UPSTASH_ERROR',
      'UPSTASH_BAD_ANSWER',
      'UPSTASH_BAD_ANSWER',
      'UPSTASH_BAD_ANSWER',
      'UPSTASH_BAD_ANSWER',
      'UPSTASH_BAD_ANSWER',
      'UPSTASH_BAD_ANSWER',
      'UPSTASH_BAD_ANSWER',
      'UPSTASH_BAD_ANSWER',
      'UPSTASH_BAD_ANSWER',
      'UPSTASH_BAD_ANSWER',
    ]);
  });

  it('reads an answer of zero left, and a refusal of one millisecond', async () => {
    const answers = [json({ result: [1, 0] }), json({ result: [0, 1] })];
    const { limiter } = upstash(() => answers.shift()!);
    expect(await limiter.limit('k', { limit: 1, windowMs: 1000 })).toStrictEqual({ ok: true, remaining: 0 });
    expect(await limiter.limit('k', { limit: 1, windowMs: 1000 })).toStrictEqual({ ok: false, retryAfterMs: 1 });
  });

  it('says UPSTASH_NETWORK when fetch fails and UPSTASH_TIMEOUT after its time; the message is the code', async () => {
    expect(await serviceError(upstash(() => 'fail').limiter.limit('k', { limit: 1, windowMs: 1000 }))).toBe('UPSTASH_NETWORK');
    const error = (await upstash(() => 'hang', 50)
      .limiter.limit('k', { limit: 1, windowMs: 1000 })
      .catch((reason: unknown) => reason)) as Error;
    expect(errorKind(error)).toBe('UPSTASH_TIMEOUT');
    expect(error.message).toBe('UPSTASH_TIMEOUT');
    expect(JSON.stringify(error)).not.toContain(TOKEN);
    expect(UPSTASH_TIMEOUT_MS).toBe(2_000);
  });

  it('refuses a rule that allows nothing or has no window, before any request', () => {
    const { limiter, calls } = upstash(() => json({ result: [1, 0] }));
    for (const rule of [
      { limit: 0, windowMs: 1000 },
      { limit: 1.5, windowMs: 1000 },
      { limit: 1, windowMs: 0 },
      { limit: 1, windowMs: 0.5 },
    ]) {
      expect(() => limiter.limit('k', rule)).toThrow(RangeError);
    }
    expect(calls).toHaveLength(0);
  });

  it('takes an https origin and a token, nothing more', () => {
    const make = (url: string, token = TOKEN) => () => new UpstashRateLimiter({ url, token });
    for (const url of [`${URL_}/x`, `${URL_}?a=1`, `${URL_}#x`, 'ftp://example.com', 'https://user@example.com', 'https://:pw@example.com', `https://eu1-lablo-test.upstash.io@eu1-lablo-test.upstash.io`, 'not a url', URL_.toUpperCase(), ` ${URL_}`]) {
      expect(make(url)).toThrow(RangeError);
    }
    expect(make(URL_, '')).toThrow(RangeError);
    expect(make(URL_, 'a b')).toThrow(RangeError);
    expect(make(`${URL_}/`)).not.toThrow();
    expect(make('http://127.0.0.1:54331')).not.toThrow();
  });
});

describe('UpstashRateLimiter: the ping (step 65b)', () => {
  it('pings with one PING to its own origin, with its token', async () => {
    const { limiter, calls } = upstash(() => json({ result: 'PONG' }));
    await expect(limiter.ping()).resolves.toBeUndefined();
    expect(calls).toHaveLength(1);
    const [{ url, init }] = calls as [Call];
    expect(url).toBe(`${URL_}/`);
    expect(init.method).toBe('POST');
    expect(init.body).toBe('["PING"]');
    expect(init.headers).toStrictEqual({ authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' });
    expect(init.redirect).toBe('error');
    expect(init.cache).toBe('no-store');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('throws a ServiceError for a refused token, an error answer, or anything but PONG', async () => {
    const refused = new Response('{"error":"Unauthorized"}', { status: 401 });
    const answers: Response[] = [
      refused,
      new Response('', { status: 500 }),
      json({ error: 'ERR something' }),
      json({ result: 'PONG!' }),
      json({ result: ['PONG'] }),
      json({}),
      json(null),
      new Response('PONG', { status: 200 }),
    ];
    const { limiter } = upstash(() => answers.shift()!);
    const codes = [];
    for (let i = 0; i < 8; i++) codes.push(await serviceError(limiter.ping()));
    expect(codes).toStrictEqual(['UPSTASH_HTTP_401', 'UPSTASH_HTTP_500', 'UPSTASH_ERROR', 'UPSTASH_BAD_ANSWER', 'UPSTASH_BAD_ANSWER', 'UPSTASH_BAD_ANSWER', 'UPSTASH_BAD_ANSWER', 'UPSTASH_BAD_ANSWER']);
    expect(refused.bodyUsed).toBe(true);
  });

  it('says UPSTASH_NETWORK and UPSTASH_TIMEOUT for a ping as for a decision', async () => {
    expect(await serviceError(upstash(() => 'fail').limiter.ping())).toBe('UPSTASH_NETWORK');
    expect(await serviceError(upstash(() => 'hang', 20).limiter.ping())).toBe('UPSTASH_TIMEOUT');
  });
});
