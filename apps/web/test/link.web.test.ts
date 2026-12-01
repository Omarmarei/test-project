import { randomBytes } from 'node:crypto';
import type { BoxKeyPair } from '@lablo/crypto';
import { fromBase64Url, newBoxKeyPair, newHouseholdCode, openHouseholdLink, sealHouseholdLink, toBase64Url } from '@lablo/crypto';
import type { SealedPayloadWire } from '@lablo/protocol';
import { pairCreateResponseSchema, pairPollResponseSchema, pairProgressResponseSchema, pairTvKeyResponseSchema } from '@lablo/protocol';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as createRoute from '../src/app/v1/pair/route';
import * as phoneKeyRoute from '../src/app/v1/pair/[code]/route';
import * as phonePayloadRoute from '../src/app/v1/pair/[code]/payload/route';
import * as phoneProgressRoute from '../src/app/v1/pair/[code]/status/route';
import * as pollRoute from '../src/app/v1/pair/s/[sid]/route';
import * as statusRoute from '../src/app/v1/pair/s/[sid]/status/route';
import * as keyRoute from '../src/app/v1/link/[code]/route';
import * as payloadRoute from '../src/app/v1/link/[code]/payload/route';
import * as progressRoute from '../src/app/v1/link/[code]/status/route';
import type { PrismaClient } from '../src/generated/prisma/client';
import { MemoryBlobStore } from '../src/server/blob-store';
import { createDb } from '../src/server/db';
import { PREFLIGHT_MAX_AGE_S } from '../src/server/http';
import type { PairDeps } from '../src/server/pair';
import { createPair, PAIR_CODE_TTL_MS, PAIR_ROW_TTL_MS, pairProgress, pairStatus, pairTvKey, pollPair, postPairPayload } from '../src/server/pair';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import { resetServices } from '../src/server/services';

/**
 * The link's sender routes (RELAY step 73b2b1) against a real Postgres: `GET /v1/link/:code`,
 * `POST /v1/link/:code/payload` and `GET /v1/link/:code/status`, which a TV already on a Lablo code
 * calls to send the code to a new TV's link session. They are the phone's three handlers with the
 * `link` option: a link's row only (another purpose's answers 404, as an unknown code), the TV's
 * CORS on every answer, the phone's rate limits. The phone's `/v1/pair/:code…` stay same-origin.
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const T0 = Date.UTC(2026, 11, 1, 18, 0, 0);
let clock: number;
let blobs: MemoryBlobStore;
let limiter: MemoryRateLimiter;

function deps(changes: Partial<PairDeps> = {}): PairDeps {
  return { db: client, blobs, limiter, rateSecret: 'r'.repeat(32), now: () => clock, random: (n) => new Uint8Array(randomBytes(n)), ...changes };
}

interface Options {
  readonly body?: unknown;
  readonly token?: string;
  readonly ip?: string;
}

function request(method: 'GET' | 'POST', path: string, options: Options = {}): Request {
  const headers: Record<string, string> = { 'x-forwarded-for': options.ip ?? '203.0.113.1' };
  if (options.token !== undefined) headers.authorization = `Bearer ${options.token}`;
  let body: string | undefined;
  if (options.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
  }
  return new Request(`http://localhost:3100${path}`, { method, headers, body });
}

interface Answer {
  readonly status: number;
  readonly body: unknown;
  readonly cors: string | null;
  readonly cache: string | null;
  readonly retryAfter: string | null;
}

async function answer(response: Response | Promise<Response>): Promise<Answer> {
  const r = await response;
  return {
    status: r.status,
    body: r.status === 204 ? null : await r.json(),
    cors: r.headers.get('access-control-allow-origin'),
    cache: r.headers.get('cache-control'),
    retryAfter: r.headers.get('retry-after'),
  };
}

interface Tv {
  readonly sid: string;
  readonly code: string;
  readonly pollToken: string;
  readonly exp: number;
  readonly keys: BoxKeyPair;
}

/** A new TV's session: a link's unless `purpose` says otherwise (`null`: an add, no purpose sent). */
async function newTv(purpose: 'link' | 'check' | 'add' | null = 'link', ip?: string): Promise<Tv> {
  const keys = newBoxKeyPair();
  const body = purpose === null ? { tvPk: toBase64Url(keys.publicKey) } : { tvPk: toBase64Url(keys.publicKey), purpose };
  const made = await answer(createPair(deps(), request('POST', '/v1/pair', { body, ip })));
  expect(made.status).toBe(201);
  return { ...pairCreateResponseSchema.parse(made.body), keys };
}

/** The Lablo code the TV already in sends, sealed to the new TV's key. */
const LABLO = newHouseholdCode();

const linkKey = (code: string, ip?: string): Promise<Answer> => answer(pairTvKey(deps(), request('GET', `/v1/link/${code}`, { ip }), code, true));
const linkSend = (code: string, sealed: unknown, ip?: string): Promise<Answer> =>
  answer(postPairPayload(deps(), request('POST', `/v1/link/${code}/payload`, { body: sealed, ip }), code, true));
const linkProgress = (code: string, ip?: string): Promise<Answer> => answer(pairProgress(deps(), request('GET', `/v1/link/${code}/status`, { ip }), code, true));
const poll = (tv: Tv): Promise<Answer> => answer(pollPair(deps(), request('GET', `/v1/pair/s/${tv.sid}`, { token: tv.pollToken }), tv.sid));
const report = (tv: Tv, status: string): Promise<Answer> =>
  answer(pairStatus(deps(), request('POST', `/v1/pair/s/${tv.sid}/status`, { token: tv.pollToken, body: { status } }), tv.sid));

function seal(tv: Tv, code = LABLO): SealedPayloadWire {
  return sealHouseholdLink(code, tv.keys.publicKey);
}

/** The session's row as Prisma reads it. */
async function row(sid: string): Promise<Record<string, unknown> | undefined> {
  return (await client.pairSession.findUnique({ where: { id: sid } })) ?? undefined;
}

beforeAll(async () => {
  client = createDb(url);
  raw = new pg.Client({ connectionString: url });
  await raw.connect();
});

afterAll(async () => {
  await client.$disconnect();
  await raw.end();
});

beforeEach(async () => {
  await raw.query('DELETE FROM "PairSession"');
  clock = T0;
  blobs = new MemoryBlobStore({ baseUrl: 'https://blobs.test/dev/blob', now: () => clock });
  limiter = new MemoryRateLimiter({ now: () => clock });
});

afterEach(() => vi.restoreAllMocks());

describe('GET /v1/link/:code', () => {
  it("gives a link's key and the code's end while the code works, to any origin, never cached", async () => {
    const tv = await newTv();
    const got = await linkKey(tv.code);
    expect(got).toStrictEqual({ status: 200, body: { tvPk: toBase64Url(tv.keys.publicKey), exp: tv.exp, purpose: 'link' }, cors: '*', cache: 'no-store', retryAfter: null });
    expect(pairTvKeyResponseSchema.safeParse(got.body).success).toBe(true);
  });

  it("answers 404 with CORS for an add's or a check's code, as for an unknown one: a TV page can't read another purpose's session", async () => {
    for (const purpose of [null, 'add', 'check'] as const) {
      const tv = await newTv(purpose);
      expect([purpose, await linkKey(tv.code)]).toStrictEqual([purpose, { status: 404, body: { error: 'not_found' }, cors: '*', cache: 'no-store', retryAfter: null }]);
      // The phone's route still answers it, same-origin.
      expect(await answer(pairTvKey(deps(), request('GET', `/v1/pair/${tv.code}`), tv.code))).toMatchObject({ status: 200, cors: null });
    }
  });

  it('answers 404 with CORS for an unknown, malformed or ended code', async () => {
    const tv = await newTv();
    for (const code of [tv.code.toLowerCase(), `${tv.code}0`, tv.code.slice(1), 'IIIIIIII', tv.code === '00000000' ? '11111111' : '00000000']) {
      expect([code, await linkKey(code)]).toStrictEqual([code, { status: 404, body: { error: 'not_found' }, cors: '*', cache: 'no-store', retryAfter: null }]);
    }
    clock = tv.exp - 1;
    expect((await linkKey(tv.code)).status).toBe(200);
    clock = tv.exp;
    expect(await linkKey(tv.code)).toMatchObject({ status: 404, body: { error: 'not_found' }, cors: '*' });
  });
});

describe('POST /v1/link/:code/payload', () => {
  it("keeps exactly the sealed code, once, for a link's session; the new TV opens it to the code", async () => {
    const tv = await newTv();
    const sealed = seal(tv);
    expect(await linkSend(tv.code, { ...sealed, extra: 'dropped' })).toStrictEqual({ status: 200, body: { state: 'sent' }, cors: '*', cache: 'no-store', retryAfter: null });
    expect((await row(tv.sid))!.payload).toStrictEqual(sealed);
    const polled = pairPollResponseSchema.parse((await poll(tv)).body);
    if (polled.state !== 'ready') throw new Error('not ready');
    expect(openHouseholdLink(polled.payload, tv.keys.secretKey)).toBe(LABLO);
  });

  it('refuses a second payload (409) and one after the TV read it (409), with CORS', async () => {
    const tv = await newTv();
    const sealed = seal(tv);
    await linkSend(tv.code, sealed);
    expect(await linkSend(tv.code, seal(tv))).toStrictEqual({ status: 409, body: { error: 'conflict' }, cors: '*', cache: 'no-store', retryAfter: null });
    expect((await row(tv.sid))!.payload).toStrictEqual(sealed);
    await poll(tv);
    expect(await linkSend(tv.code, seal(tv))).toMatchObject({ status: 409, cors: '*' });
    // Sent in time, then the code ended: still 409 (it was sent), not 404.
    clock = tv.exp + 1;
    expect(await linkSend(tv.code, seal(tv))).toMatchObject({ status: 409, cors: '*' });
  });

  it("fills only a link's row: an add's or a check's code answers 404 with CORS and its row stays empty", async () => {
    for (const purpose of [null, 'add', 'check'] as const) {
      const tv = await newTv(purpose);
      expect([purpose, await linkSend(tv.code, seal(tv))]).toStrictEqual([purpose, { status: 404, body: { error: 'not_found' }, cors: '*', cache: 'no-store', retryAfter: null }]);
      expect([purpose, (await row(tv.sid))!.payload]).toStrictEqual([purpose, null]);
      // Asked again it is still 404 (nothing was sent), and the phone's route still takes it.
      expect((await linkSend(tv.code, seal(tv))).status).toBe(404);
      expect(await answer(postPairPayload(deps(), request('POST', `/v1/pair/${tv.code}/payload`, { body: seal(tv) }), tv.code))).toMatchObject({ status: 200, cors: null });
      // Sent by the phone, it stays 404 to a TV (not the 409 that would say a session is there).
      expect((await linkSend(tv.code, seal(tv))).status).toBe(404);
    }
  });

  it('answers 404 with CORS after the code ends with nothing sent, and for an unknown or malformed code before reading the body', async () => {
    const late = await newTv();
    clock = late.exp;
    expect(await linkSend(late.code, seal(late))).toMatchObject({ status: 404, body: { error: 'not_found' }, cors: '*' });
    expect((await row(late.sid))!.payload).toBeNull();
    clock = T0;
    for (const code of ['ZZZZZZZZ', 'zzzzzzzz', 'ZZZZ']) {
      if (code === late.code) continue;
      const r = request('POST', `/v1/link/${code}/payload`, { body: seal(late) });
      expect(await answer(postPairPayload(deps(), r, code, true))).toMatchObject({ status: 404, cors: '*' });
      expect([code, r.bodyUsed]).toStrictEqual([code, code === 'ZZZZZZZZ']);
    }
  });

  it('refuses a body that is no sealed payload (400) or over 64 KB (413), with CORS', async () => {
    const tv = await newTv();
    const sealed = seal(tv);
    for (const [body, status] of [
      [{ ...sealed, phonePk: 'x' }, 400],
      [{ phonePk: sealed.phonePk, nonce: sealed.nonce }, 400],
      ['not json', 400],
      [{ ...sealed, pad: 'p'.repeat(65536) }, 413],
    ] as const) {
      expect([status, await linkSend(tv.code, body)]).toStrictEqual([status, { status, body: { error: status === 413 ? 'too_large' : 'bad_request' }, cors: '*', cache: 'no-store', retryAfter: null }]);
    }
    expect((await row(tv.sid))!.payload).toBeNull();
  });
});

describe('GET /v1/link/:code/status', () => {
  it("follows the sent code, with CORS: open, sent, received, done with the new TV's status", async () => {
    const tv = await newTv();
    const states: unknown[] = [];
    const look = async (): Promise<void> => {
      const got = await linkProgress(tv.code);
      expect(got).toMatchObject({ status: 200, cors: '*', cache: 'no-store' });
      expect(pairProgressResponseSchema.safeParse(got.body).success).toBe(true);
      states.push(got.body);
    };
    await look();
    await linkSend(tv.code, seal(tv));
    await look();
    await poll(tv);
    await look();
    expect((await report(tv, 'joined')).status).toBe(200);
    await look();
    // Past the code's end it still reads: the row lives an hour.
    clock = T0 + PAIR_ROW_TTL_MS - 1;
    await look();
    expect(states).toStrictEqual([{ state: 'open', exp: tv.exp }, { state: 'sent' }, { state: 'received' }, { state: 'done', status: 'joined' }, { state: 'done', status: 'joined' }]);
  });

  it("answers 404 with CORS for an add's or a check's code (sent or not), an unknown one, and one that ended with nothing sent", async () => {
    for (const purpose of [null, 'check'] as const) {
      const tv = await newTv(purpose);
      expect(await linkProgress(tv.code)).toStrictEqual({ status: 404, body: { error: 'not_found' }, cors: '*', cache: 'no-store', retryAfter: null });
      await answer(postPairPayload(deps(), request('POST', `/v1/pair/${tv.code}/payload`, { body: seal(tv) }), tv.code));
      expect((await linkProgress(tv.code)).status).toBe(404);
      // The phone's route still follows it, same-origin.
      expect(await answer(pairProgress(deps(), request('GET', `/v1/pair/${tv.code}/status`), tv.code))).toMatchObject({ status: 200, body: { state: 'sent' }, cors: null });
    }
    const ended = await newTv();
    clock = ended.exp;
    expect(await linkProgress(ended.code)).toMatchObject({ status: 404, cors: '*' });
    expect(await linkProgress('x')).toMatchObject({ status: 404, cors: '*' });
  });
});

describe("the link's rate limits", () => {
  it("count the key and the payload as the phone's code guesses (30 in 10 minutes, shared with the phone's routes), with CORS and Retry-After", async () => {
    const tv = await newTv();
    const guesses = [
      (): Promise<Answer> => linkKey('x'),
      (): Promise<Answer> => linkSend('x', {}),
      (): Promise<Answer> => answer(pairTvKey(deps(), request('GET', '/v1/pair/x'), 'x')),
    ];
    for (let i = 0; i < 30; i++) expect((await guesses[i % 3]!()).status).toBe(404);
    expect(await linkKey(tv.code)).toStrictEqual({ status: 429, body: { error: 'rate_limited' }, cors: '*', cache: 'no-store', retryAfter: '600' });
    expect(await linkSend(tv.code, seal(tv))).toMatchObject({ status: 429, cors: '*', retryAfter: '600' });
    expect((await row(tv.sid))!.payload).toBeNull();
    // Another address goes ahead.
    expect((await linkKey(tv.code, '203.0.113.2')).status).toBe(200);
  });

  it("count the progress as the phone's (400 in 10 minutes), apart from the code guesses", async () => {
    const tv = await newTv();
    for (let i = 0; i < 400; i++) expect((await linkProgress(tv.code, '198.51.100.10')).status).toBe(200);
    expect(await linkProgress(tv.code, '198.51.100.10')).toStrictEqual({ status: 429, body: { error: 'rate_limited' }, cors: '*', cache: 'no-store', retryAfter: '600' });
    // The phone's progress shares the count.
    expect((await answer(pairProgress(deps(), request('GET', `/v1/pair/${tv.code}/status`, { ip: '198.51.100.10' }), tv.code))).status).toBe(429);
    expect((await linkKey(tv.code, '198.51.100.10')).status).toBe(200);
  });
});

describe("the link's routes", () => {
  const saved = process.env.DATABASE_URL;
  const savedBlobUrl = process.env.LABLO_DEV_BLOB_URL;

  beforeEach(() => {
    process.env.DATABASE_URL = url;
    process.env.LABLO_DEV_BLOB_URL = 'https://blobs.test/dev/blob';
    resetServices();
  });

  afterEach(() => {
    if (saved === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = saved;
    if (savedBlobUrl === undefined) delete process.env.LABLO_DEV_BLOB_URL;
    else process.env.LABLO_DEV_BLOB_URL = savedBlobUrl;
    resetServices();
  });

  it("answer the TV's preflights; the phone's same routes still have none", () => {
    for (const [route, methods, headers] of [
      [keyRoute, 'GET, OPTIONS', 'authorization, content-type'],
      [payloadRoute, 'POST, OPTIONS', 'content-type'],
      [progressRoute, 'GET, OPTIONS', 'authorization, content-type'],
    ] as const) {
      const response = route.OPTIONS();
      expect([
        response.status,
        response.headers.get('access-control-allow-origin'),
        response.headers.get('access-control-allow-methods'),
        response.headers.get('access-control-allow-headers'),
        response.headers.get('access-control-max-age'),
      ]).toStrictEqual([204, '*', methods, headers, String(PREFLIGHT_MAX_AGE_S)]);
    }
    for (const route of [phoneKeyRoute, phonePayloadRoute, phoneProgressRoute]) expect('OPTIONS' in route).toBe(false);
  });

  it('answer 503 without a database, with CORS, and log only the route and the error kind', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    delete process.env.DATABASE_URL;
    const code = { params: Promise.resolve({ code: 'ABCDEFGH' }) };
    const calls = [
      keyRoute.GET(request('GET', '/v1/link/ABCDEFGH'), code),
      payloadRoute.POST(request('POST', '/v1/link/ABCDEFGH/payload', { body: {} }), code),
      progressRoute.GET(request('GET', '/v1/link/ABCDEFGH/status'), code),
    ];
    for (const call of calls) expect(await answer(call)).toStrictEqual({ status: 503, body: { error: 'unavailable' }, cors: '*', cache: 'no-store', retryAfter: null });
    expect(errors.mock.calls.map((c) => c[0])).toStrictEqual(['pair: link-key failed (Error)', 'pair: link-payload failed (Error)', 'pair: link-progress failed (Error)']);
  });

  /**
   * A whole link through the routes: the new TV's session, the TV already in reads its key, sends
   * the code and follows it; the new TV reads and reports. No row of any table ever holds the
   * code (or its groups), the poll token or the new TV's secret key.
   */
  it('link a new TV to the code with only ciphertext and hashes on the server', async () => {
    const logged: string[] = [];
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        logged.push(args.map(String).join(' '));
      });
    }
    const ip = '203.0.113.77';
    const ctx = <K extends string>(key: K, value: string): { params: Promise<Record<K, string>> } => ({ params: Promise.resolve({ [key]: value } as Record<K, string>) });
    const keys = newBoxKeyPair();
    const made = pairCreateResponseSchema.parse((await answer(createRoute.POST(request('POST', '/v1/pair', { body: { tvPk: toBase64Url(keys.publicKey), purpose: 'link' }, ip })))).body);
    expect(Math.abs(made.exp - (Date.now() + PAIR_CODE_TTL_MS))).toBeLessThan(60_000);
    // The code whole and in thirds (8 characters can't turn up by chance in a few kilobytes).
    const secrets = [LABLO, LABLO.slice(0, 8), LABLO.slice(8, 16), LABLO.slice(16, 24), made.code, made.pollToken, toBase64Url(keys.secretKey)];

    async function heldNothing(step: string): Promise<void> {
      const parts: string[] = [];
      for (const table of ['PairSession', 'Backup', 'TelemetryEvent', 'DiagReport']) {
        const { rows } = await raw.query<{ row: string }>(`SELECT row_to_json(t)::text AS row FROM "${table}" t`);
        parts.push(...rows.map((r) => r.row));
      }
      const held = parts.join('\n');
      for (const secret of secrets) expect([step, secret, held.includes(secret)]).toStrictEqual([step, secret, false]);
    }
    await heldNothing('made');

    // The TV already in: the new TV's key, from another origin.
    const key = await answer(keyRoute.GET(request('GET', `/v1/link/${made.code}`, { ip }), ctx('code', made.code)));
    expect(key).toMatchObject({ status: 200, cors: '*' });
    const tvPk = fromBase64Url(pairTvKeyResponseSchema.parse(key.body).tvPk)!;
    const sent = await answer(payloadRoute.POST(request('POST', `/v1/link/${made.code}/payload`, { body: sealHouseholdLink(LABLO, tvPk), ip }), ctx('code', made.code)));
    expect(sent).toMatchObject({ status: 200, body: { state: 'sent' }, cors: '*' });
    await heldNothing('sent');
    expect((await answer(progressRoute.GET(request('GET', `/v1/link/${made.code}/status`, { ip }), ctx('code', made.code)))).body).toStrictEqual({ state: 'sent' });

    // The new TV.
    const polled = pairPollResponseSchema.parse((await answer(pollRoute.GET(request('GET', `/v1/pair/s/${made.sid}`, { token: made.pollToken, ip }), ctx('sid', made.sid)))).body);
    if (polled.state !== 'ready') throw new Error('not ready');
    expect(openHouseholdLink(polled.payload, keys.secretKey)).toBe(LABLO);
    await heldNothing('read');
    expect((await answer(statusRoute.POST(request('POST', `/v1/pair/s/${made.sid}/status`, { token: made.pollToken, body: { status: 'joined' }, ip }), ctx('sid', made.sid)))).status).toBe(200);
    await heldNothing('done');
    const done = await answer(progressRoute.GET(request('GET', `/v1/link/${made.code}/status`, { ip }), ctx('code', made.code)));
    expect(done).toMatchObject({ status: 200, body: { state: 'done', status: 'joined' }, cors: '*' });
    expect(logged).toStrictEqual([]);
  });
});
