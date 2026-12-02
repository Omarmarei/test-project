import { randomBytes } from 'node:crypto';
import { newBoxKeyPair, toBase64Url } from '@lablo/crypto';
import { REMOTE_CODE_TTL_MS, remoteCodeResponseSchema, remoteTargetResponseSchema } from '@lablo/protocol/relay';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import * as createRoute from '../src/app/v1/remote/route';
import * as targetRoute from '../src/app/v1/remote/[code]/route';
import type { PrismaClient } from '../src/generated/prisma/client';
import { createDb } from '../src/server/db';
import { codeHash } from '../src/server/pair';
import { MemoryRateLimiter, rateKey } from '../src/server/rate-limit';
import type { RemoteCodeDeps } from '../src/server/remote-code';
import { createRemoteCode, REMOTE_LIMITS, remoteTarget, sweepRemoteCodes } from '../src/server/remote-code';
import { resetServices } from '../src/server/services';

/**
 * The phone remote's typed code against a real Postgres (RELAY step 78a2a, ADR-017 "The typed
 * code"): the TV's new code and the phone's read, the code's end, the sweep, a clash, the rate
 * limits, the origins each answers, and what the row keeps (the code only as its hash).
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const T0 = Date.UTC(2026, 11, 2, 18, 0, 0);
let clock: number;
let limiter: MemoryRateLimiter;

function deps(changes: Partial<RemoteCodeDeps> = {}): RemoteCodeDeps {
  return { db: client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, random: (n) => new Uint8Array(randomBytes(n)), ...changes };
}

function request(method: 'GET' | 'POST', path: string, options: { body?: unknown; ip?: string } = {}): Request {
  const headers: Record<string, string> = { 'x-forwarded-for': options.ip ?? '203.0.113.1' };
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
    body: await r.json(),
    cors: r.headers.get('access-control-allow-origin'),
    cache: r.headers.get('cache-control'),
    retryAfter: r.headers.get('retry-after'),
  };
}

/** A room id as the relay makes them, and a room key's public half. */
const newRoom = (): string => toBase64Url(new Uint8Array(randomBytes(16)));
const newKey = (): string => toBase64Url(newBoxKeyPair().publicKey);

interface Tv {
  readonly room: string;
  readonly tvPk: string;
  readonly code: string;
  readonly exp: number;
}

async function newCode(d: RemoteCodeDeps = deps(), ip?: string): Promise<Tv> {
  const room = newRoom();
  const tvPk = newKey();
  const made = await answer(createRemoteCode(d, request('POST', '/v1/remote', { body: { room, tvPk }, ip })));
  expect(made.status).toBe(201);
  return { room, tvPk, ...remoteCodeResponseSchema.parse(made.body) };
}

const read = (code: string, ip?: string): Promise<Answer> => answer(remoteTarget(deps(), request('GET', `/v1/remote/${code}`, { ip }), code));

/** The code 5 bytes of `fill` make (pairing's alphabet, 5 bits a character). */
function codeOf(fill: number): string {
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  let bits = '';
  for (let i = 0; i < 5; i++) bits += fill.toString(2).padStart(8, '0');
  let code = '';
  for (let i = 0; i < 40; i += 5) code += alphabet[parseInt(bits.slice(i, i + 5), 2)];
  return code;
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
  await raw.query('DELETE FROM "RemoteCode"');
  clock = T0;
  limiter = new MemoryRateLimiter({ now: () => clock });
});

afterEach(() => vi.restoreAllMocks());

describe('POST /v1/remote', () => {
  it('makes a code for the room and its key: the code once in the answer, only its hash in the row', async () => {
    const tv = await newCode();
    expect(tv.exp).toBe(T0 + REMOTE_CODE_TTL_MS);
    expect(REMOTE_CODE_TTL_MS).toBe(600_000);
    const rows = await client.remoteCode.findMany();
    expect(rows).toStrictEqual([{ codeHash: codeHash(tv.code), room: tv.room, tvPk: tv.tvPk, createdAt: new Date(T0), expiresAt: new Date(T0 + REMOTE_CODE_TTL_MS) }]);
    expect(JSON.stringify(rows)).not.toContain(tv.code);
  });

  it('answers 201 to any origin, never cached', async () => {
    const made = await answer(createRemoteCode(deps(), request('POST', '/v1/remote', { body: { room: newRoom(), tvPk: newKey() } })));
    expect(made).toMatchObject({ status: 201, cors: '*', cache: 'no-store', retryAfter: null });
    expect(Object.keys(made.body as object).sort()).toStrictEqual(['code', 'exp']);
  });

  it('gives each code its own characters, for the same room and key too', async () => {
    const room = newRoom();
    const tvPk = newKey();
    const codes: string[] = [];
    for (let i = 0; i < 3; i++) {
      const made = await answer(createRemoteCode(deps(), request('POST', '/v1/remote', { body: { room, tvPk } })));
      codes.push(remoteCodeResponseSchema.parse(made.body).code);
    }
    expect(new Set(codes).size).toBe(3);
    for (const code of codes) expect((await read(code)).body).toMatchObject({ room, tvPk });
  });

  it('refuses a body that is no room and key, too large or not JSON (400, 413), with CORS, and keeps nothing', async () => {
    const room = newRoom();
    const tvPk = newKey();
    for (const [body, status] of [
      [{ room }, 400],
      [{ tvPk }, 400],
      [{ room: room.slice(1), tvPk }, 400],
      [{ room, tvPk: tvPk.slice(1) }, 400],
      [{ room: tvPk, tvPk: room }, 400],
      ['{"room":', 400],
      [{ room, tvPk, pad: 'p'.repeat(1100) }, 413],
    ] as const) {
      expect(await answer(createRemoteCode(deps(), request('POST', '/v1/remote', { body })))).toMatchObject({ status, cors: '*' });
    }
    expect((await raw.query('SELECT 1 FROM "RemoteCode"')).rowCount).toBe(0);
  });

  it('makes another code when one is taken, up to three tries', async () => {
    const taken = await newCode(deps({ random: (n) => new Uint8Array(n).fill(7) }));
    expect(taken.code).toBe(codeOf(7));
    // The first try draws the taken code's bytes; the second doesn't.
    let draws = 0;
    const second = await newCode(deps({ random: (n) => new Uint8Array(n).fill(draws++ < 1 ? 7 : 9) }));
    expect(second.code).toBe(codeOf(9));
    expect(draws).toBe(2);
    // Three clashes: the error goes up (the route answers 503).
    draws = 0;
    await expect(
      createRemoteCode(deps({ random: (n) => new Uint8Array(n).fill(draws++ < 3 ? 7 : 11) }), request('POST', '/v1/remote', { body: { room: newRoom(), tvPk: newKey() } })),
    ).rejects.toMatchObject({ code: 'P2002' });
    expect(draws).toBe(3);
    expect((await raw.query('SELECT 1 FROM "RemoteCode"')).rowCount).toBe(2);
  });
});

describe('GET /v1/remote/:code', () => {
  it('gives the room, the key and the code’s end while the code works, same-origin only, never cached', async () => {
    const tv = await newCode();
    const got = await read(tv.code);
    expect(got).toStrictEqual({ status: 200, body: { room: tv.room, tvPk: tv.tvPk, exp: tv.exp }, cors: null, cache: 'no-store', retryAfter: null });
    expect(remoteTargetResponseSchema.safeParse(got.body).success).toBe(true);
    // Read again (the person typed it twice): the same answer.
    expect((await read(tv.code)).body).toStrictEqual(got.body);
  });

  it('answers 404 for an unknown, malformed or ended code', async () => {
    const tv = await newCode();
    for (const code of [tv.code.toLowerCase(), `${tv.code}0`, tv.code.slice(1), 'IIIIIIII', `${tv.code.slice(0, 4)}-${tv.code.slice(4)}`, tv.code === '00000000' ? '11111111' : '00000000']) {
      expect([code, await read(code)]).toStrictEqual([code, { status: 404, body: { error: 'not_found' }, cors: null, cache: 'no-store', retryAfter: null }]);
    }
    clock = tv.exp - 1;
    expect((await read(tv.code)).status).toBe(200);
    clock = tv.exp;
    expect(await read(tv.code)).toMatchObject({ status: 404, body: { error: 'not_found' }, cors: null });
  });

  it('never finds a pairing code: the two are apart', async () => {
    await raw.query('INSERT INTO "PairSession" ("id", "codeHash", "tvPk", "pollTokenHash", "expiresAt") VALUES ($1, $2, $3, $4, $5)', [
      `${'s'.repeat(21)}A`,
      codeHash('7K3M9QZ4'),
      newKey(),
      'h',
      new Date(T0 + 600_000),
    ]);
    try {
      expect((await read('7K3M9QZ4')).status).toBe(404);
    } finally {
      await raw.query('DELETE FROM "PairSession"');
    }
  });
});

describe('the sweep', () => {
  it('deletes the codes that ended, at each new code', async () => {
    const old = await newCode();
    clock = T0 + 300_000;
    const later = await newCode();
    expect(await sweepRemoteCodes(deps(), T0 + REMOTE_CODE_TTL_MS - 1)).toBe(0);
    clock = old.exp;
    await newCode();
    const left = (await client.remoteCode.findMany({ orderBy: { createdAt: 'asc' } })).map((row) => row.codeHash);
    expect(left).toStrictEqual([codeHash(later.code), expect.any(String)]);
    expect(left).not.toContain(codeHash(old.code));
    expect(await sweepRemoteCodes(deps(), later.exp)).toBe(1);
  });
});

describe('the rate limits', () => {
  it('are 20 new codes and 30 reads per address in 10 minutes', () => {
    expect(REMOTE_LIMITS).toStrictEqual({
      create: { scope: 'remote-new', rule: { limit: 20, windowMs: 600_000 } },
      code: { scope: 'remote-code', rule: { limit: 30, windowMs: 600_000 } },
    });
  });

  it('refuse the 31st read from one address in 10 minutes, with Retry-After, the right code too', async () => {
    const tv = await newCode();
    for (let i = 0; i < 30; i++) expect((await read(i % 2 === 0 ? 'ZZZZZZZZ' : 'x')).status).toBe(404);
    expect(await read(tv.code)).toMatchObject({ status: 429, body: { error: 'rate_limited' }, retryAfter: '600', cors: null });
    expect((await read(tv.code, '203.0.113.2')).status).toBe(200);
    clock = T0 + 599_999;
    expect((await read(tv.code)).status).toBe(429);
    clock = T0 + 600_000;
    // The window has passed, and so has the code.
    expect((await read(tv.code)).status).toBe(404);
  });

  it('refuse the 21st new code from one address, with CORS; reads count apart', async () => {
    for (let i = 0; i < 20; i++) await newCode(deps(), '198.51.100.9');
    const refused = await answer(createRemoteCode(deps(), request('POST', '/v1/remote', { body: { room: newRoom(), tvPk: newKey() }, ip: '198.51.100.9' })));
    expect(refused).toMatchObject({ status: 429, body: { error: 'rate_limited' }, cors: '*', retryAfter: '600' });
    expect((await raw.query('SELECT 1 FROM "RemoteCode"')).rowCount).toBe(20);
    const tv = await newCode();
    expect((await read(tv.code, '198.51.100.9')).status).toBe(200);
    // A bad body counts too: the limit comes first.
    for (let i = 0; i < 19; i++) await answer(createRemoteCode(deps(), request('POST', '/v1/remote', { body: {}, ip: '198.51.100.10' })));
    expect((await answer(createRemoteCode(deps(), request('POST', '/v1/remote', { body: {}, ip: '198.51.100.10' })))).status).toBe(400);
    expect((await answer(createRemoteCode(deps(), request('POST', '/v1/remote', { body: {}, ip: '198.51.100.10' })))).status).toBe(429);
  });

  it('key on an HMAC of the address, never the address, one scope per route', async () => {
    const spy = vi.spyOn(limiter, 'limit');
    const tv = await newCode(deps(), '192.0.2.44');
    await read(tv.code, '192.0.2.44');
    const keys = spy.mock.calls.map((call) => call[0]);
    expect(keys).toStrictEqual([rateKey('remote-new', '192.0.2.44', 'r'.repeat(32)), rateKey('remote-code', '192.0.2.44', 'r'.repeat(32))]);
    for (const key of keys) expect(key).not.toContain('192.0.2.44');
    expect(spy.mock.calls.map((call) => call[1])).toStrictEqual([REMOTE_LIMITS.create.rule, REMOTE_LIMITS.code.rule]);
  });
});

describe('the routes', () => {
  const saved = process.env.DATABASE_URL;

  beforeEach(() => {
    process.env.DATABASE_URL = url;
    resetServices();
  });

  afterEach(() => {
    if (saved === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = saved;
    resetServices();
  });

  it('make a code and read it through the handlers', async () => {
    const room = newRoom();
    const tvPk = newKey();
    const made = await answer(createRoute.POST(request('POST', '/v1/remote', { body: { room, tvPk }, ip: '192.0.2.70' })));
    expect(made).toMatchObject({ status: 201, cors: '*' });
    const { code } = remoteCodeResponseSchema.parse(made.body);
    const got = await answer(targetRoute.GET(request('GET', `/v1/remote/${code}`, { ip: '192.0.2.70' }), { params: Promise.resolve({ code }) }));
    expect(got).toMatchObject({ status: 200, body: { room, tvPk }, cors: null });
  });

  it('answer the TV’s preflight; the phone’s route has none', () => {
    const response = createRoute.OPTIONS();
    expect([response.status, response.headers.get('access-control-allow-origin'), response.headers.get('access-control-allow-methods')]).toStrictEqual([204, '*', 'POST, OPTIONS']);
    expect('OPTIONS' in targetRoute).toBe(false);
  });

  it('answer 503 without a database, to the TV with CORS, logging only the error’s kind', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    delete process.env.DATABASE_URL;
    expect(await answer(createRoute.POST(request('POST', '/v1/remote', { body: { room: newRoom(), tvPk: newKey() } })))).toMatchObject({
      status: 503,
      body: { error: 'unavailable' },
      cors: '*',
    });
    expect(await answer(targetRoute.GET(request('GET', '/v1/remote/ABCDEFGH'), { params: Promise.resolve({ code: 'ABCDEFGH' }) }))).toMatchObject({
      status: 503,
      body: { error: 'unavailable' },
      cors: null,
    });
    expect(errors.mock.calls.map((c) => c[0])).toStrictEqual(['remote: create failed (Error)', 'remote: target failed (Error)']);
  });
});
