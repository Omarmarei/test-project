import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ACCESS_CERTS_PATH, AccessKeys, accessIssuer, KEYS_FRESH_MS, KEYS_STALE_MS, KEYS_TIMEOUT_MS, REFETCH_GAP_MS } from '../src/server/access-keys';
import type { TestTeam } from './access-token';
import { newTeam, TEAM } from './access-token';

let one: TestTeam;
let two: TestTeam;

beforeAll(async () => {
  one = await newTeam('kid-1');
  two = await newTeam('kid-2');
});

interface Call {
  readonly url: string;
  readonly redirect: string;
}

/** A fake certs endpoint: answers with `serve()`'s body (or throws it), and records each call. */
function fakeFetch(serve: () => unknown) {
  const calls: Call[] = [];
  const fetchFn = async (url: string, init: { signal: AbortSignal; redirect: 'error' }) => {
    calls.push({ url, redirect: init.redirect });
    const body = serve();
    if (body instanceof Error) throw body;
    if (body instanceof Response) return body;
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { calls, fetchFn };
}

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe('accessIssuer (RELAY step 94a1)', () => {
  it("passes only a team's https origin on Vercel, and a loopback http origin off it", () => {
    expect(accessIssuer(TEAM, true)).toBe(TEAM);
    expect(accessIssuer('https://a.cloudflareaccess.com', true)).toBe('https://a.cloudflareaccess.com');
    for (const bad of [undefined, '', 'lablo.cloudflareaccess.com', 'http://lablo.cloudflareaccess.com', `${TEAM}/`, `${TEAM}/cdn-cgi/access/certs`, 'https://lablo.cloudflareaccess.com.evil.test', 'https://evil.test/lablo.cloudflareaccess.com', 'https://LABLO.cloudflareaccess.com', 'https://-x.cloudflareaccess.com', 'http://127.0.0.1:8787']) {
      expect(accessIssuer(bad, true), String(bad)).toBeNull();
    }
    expect(accessIssuer('http://127.0.0.1:8787', false)).toBe('http://127.0.0.1:8787');
    expect(accessIssuer('http://localhost:3999', false)).toBe('http://localhost:3999');
    expect(accessIssuer('http://192.0.2.1:8787', false)).toBeNull();
    expect(accessIssuer('http://127.0.0.1', false)).toBeNull();
  });
});

describe('AccessKeys (RELAY step 94a1)', () => {
  it("fetches the team's certs once, with redirects refused, and keeps the keys for KEYS_FRESH_MS", async () => {
    const { calls, fetchFn } = fakeFetch(() => ({ keys: [one.jwk, two.jwk], public_cert: { kid: 'kid-1', cert: 'x' }, public_certs: [] }));
    const time = clock();
    const keys = new AccessKeys(TEAM, fetchFn, time.now);
    expect(await keys.keyFor('kid-1')).not.toBeNull();
    expect(await keys.keyFor('kid-2')).not.toBeNull();
    expect(calls).toEqual([{ url: `${TEAM}${ACCESS_CERTS_PATH}`, redirect: 'error' }]);
    time.advance(KEYS_FRESH_MS - 1);
    expect(await keys.keyFor('kid-1')).not.toBeNull();
    expect(calls).toHaveLength(1);
    time.advance(1);
    expect(await keys.keyFor('kid-1')).not.toBeNull();
    expect(calls).toHaveLength(2);
  });

  it('fetches again for an unknown kid (a rotation), but at most once per REFETCH_GAP_MS', async () => {
    let served = [one.jwk];
    const { calls, fetchFn } = fakeFetch(() => ({ keys: served }));
    const time = clock();
    const keys = new AccessKeys(TEAM, fetchFn, time.now);
    expect(await keys.keyFor('kid-1')).not.toBeNull();
    time.advance(REFETCH_GAP_MS);
    served = [one.jwk, two.jwk];
    expect(await keys.keyFor('kid-2')).not.toBeNull();
    expect(calls).toHaveLength(2);
    // Forged ids don't make it ask again inside the gap.
    for (let i = 0; i < 5; i += 1) expect(await keys.keyFor(`forged-${i}`)).toBeNull();
    expect(calls).toHaveLength(2);
    time.advance(REFETCH_GAP_MS);
    expect(await keys.keyFor('forged-x')).toBeNull();
    expect(calls).toHaveLength(3);
  });

  it('shares one fetch between requests that arrive together', async () => {
    const { calls, fetchFn } = fakeFetch(() => ({ keys: [one.jwk] }));
    const keys = new AccessKeys(TEAM, fetchFn, clock().now);
    const found = await Promise.all([keys.keyFor('kid-1'), keys.keyFor('kid-1'), keys.keyFor('kid-1')]);
    expect(found.every((key) => key !== null)).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it('keeps a set it cannot refresh until KEYS_STALE_MS after it was fetched, then answers null', async () => {
    let fail = false;
    const { calls, fetchFn } = fakeFetch(() => (fail ? new Error('down') : { keys: [one.jwk] }));
    const time = clock();
    const keys = new AccessKeys(TEAM, fetchFn, time.now);
    expect(await keys.keyFor('kid-1')).not.toBeNull();
    fail = true;
    time.advance(KEYS_FRESH_MS);
    expect(await keys.keyFor('kid-1')).not.toBeNull();
    time.advance(KEYS_STALE_MS - KEYS_FRESH_MS - 1);
    expect(await keys.keyFor('kid-1')).not.toBeNull();
    time.advance(1);
    expect(await keys.keyFor('kid-1')).toBeNull();
    expect(calls.length).toBeGreaterThan(2);
  });

  it('answers null with no keys: a failed fetch, an error status, a bad body, or keys it must not use', async () => {
    const rsaPublic = { kty: one.jwk.kty, n: one.jwk.n, e: one.jwk.e };
    for (const body of [
      new Error('down'),
      new Response('{}', { status: 500 }),
      new Response('not json', { status: 200 }),
      { keys: 'x' },
      { public_cert: { kid: 'kid-1', cert: 'x' } },
      { keys: [{ ...rsaPublic, kid: 'kid-1', alg: 'HS256' }] },
      { keys: [{ ...rsaPublic, kid: 'kid-1', use: 'enc' }] },
      { keys: [{ kty: 'EC', crv: 'P-256', x: 'a', y: 'b', kid: 'kid-1' }] },
      { keys: [{ ...rsaPublic }] },
      { keys: [{ ...rsaPublic, kid: 'kid-1', n: '!!' }] },
      { keys: [{ ...rsaPublic, kid: 'kid-1', n: (rsaPublic.n ?? '').slice(0, 340) }] },
      { keys: [{ ...rsaPublic, kid: 'kid-1', e: 'AQ+B' }] },
    ]) {
      const { fetchFn } = fakeFetch(() => body);
      expect(await new AccessKeys(TEAM, fetchFn, clock().now).keyFor('kid-1')).toBeNull();
    }
    // A JWK with neither alg nor use is fine.
    const { fetchFn } = fakeFetch(() => ({ keys: [{ ...rsaPublic, kid: 'kid-1' }] }));
    expect(await new AccessKeys(TEAM, fetchFn, clock().now).keyFor('kid-1')).not.toBeNull();
  });

  it(`gives up on a certs request after ${KEYS_TIMEOUT_MS} ms`, async () => {
    let signal: AbortSignal | null = null;
    const fetchFn = (_url: string, init: { signal: AbortSignal }) =>
      new Promise<Response>((_resolve, reject) => {
        signal = init.signal;
        init.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    vi.useFakeTimers();
    try {
      const keys = new AccessKeys(TEAM, fetchFn, clock().now);
      const pending = keys.keyFor('kid-1');
      await vi.advanceTimersByTimeAsync(KEYS_TIMEOUT_MS - 1);
      expect((signal as AbortSignal | null)?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await pending).toBeNull();
      expect((signal as AbortSignal | null)?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
