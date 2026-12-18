import { randomBytes } from 'node:crypto';
import type { HouseholdKeys, LicenceKeys } from '@lablo/crypto';
import { householdKeys, licenceKeys, sealSeatLabel, sha256, signKeyPairFromSeed, toBase64Url, utf8 } from '@lablo/crypto';
import { SAMSUNG_LIST_PAGES_MAX, samsungListResponseSchema } from '@lablo/protocol';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { leaks } from '../../../e2e/no-plaintext';
import * as samsungRouteModule from '../src/app/v1/licence/samsung/route';
import type { PrismaClient } from '../src/generated/prisma/client';
import { createDb } from '../src/server/db';
import type { LicenceDeps } from '../src/server/licence';
import { checkLicence, createHousehold, LICENCE_LIMITS, licenceRoute, samsungList } from '../src/server/licence';
import { LicenceSetupError, resetLicenceSetup } from '../src/server/licence-setup';
import { MemoryRateLimiter, rateKey } from '../src/server/rate-limit';
import { resetServices } from '../src/server/services';
import type { SamsungCheckout, SamsungInvoice, SamsungListKey } from '../src/server/stores/samsung-dpi';
import { checkValue, resetSamsungCheckout, SAMSUNG_LIST_PAGES_MAX as SERVER_PAGES_MAX } from '../src/server/stores/samsung-dpi';
import { AGREED_NOW } from './web-db';

/**
 * Samsung's lists' CheckValues (RELAY step 76a1): `POST /v1/licence/samsung` against a real
 * Postgres. The TV reads Samsung Checkout's product list and its household's purchase list itself,
 * and only the server can key their `CheckValue` (the DPI key never ships in the app): the product
 * list's for any TV the server knows, the purchase list's for a TV that proves the household. The
 * route writes nothing; Samsung is played by a fake (the real client's CheckValues are
 * samsung-dpi.test.ts's, and the last test runs it through the route file).
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);
let clock: number;
let limiter: MemoryRateLimiter;

const PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(7));
const SIGNER = { publicKey: toBase64Url(PAIR.publicKey), secretKey: PAIR.secretKey };

/** Samsung Checkout as the route sees it: each CheckValue names what it was made over. */
class FakeSamsung implements SamsungCheckout {
  readonly calls: string[] = [];

  productsKey(country: string): SamsungListKey {
    this.calls.push(`products ${country}`);
    return { appId: '3201911019876', zone: 'DEV', checkValue: toBase64(`products:${country}`) };
  }

  purchasesKey(customId: string, country: string, page: number): SamsungListKey {
    this.calls.push(`purchases ${country} ${page}`);
    return { appId: '3201911019876', zone: 'DEV', checkValue: toBase64(`purchases:${customId}:${country}:${page}`) };
  }

  findInvoice(): Promise<SamsungInvoice | null> {
    throw new Error('no purchase here');
  }

  allInvoices(): Promise<readonly SamsungInvoice[]> {
    throw new Error('no purchase here');
  }

  verify(): Promise<void> {
    throw new Error('no purchase here');
  }

  apply(): Promise<void> {
    throw new Error('no purchase here');
  }
}

/** 32 bytes of Base64 that tell what the fake made them for. */
function toBase64(text: string): string {
  return Buffer.from(sha256(utf8(text))).toString('base64');
}

let samsung: FakeSamsung;

const noPaymentwall = (): never => {
  throw new Error('no Paymentwall pingback here');
};

function deps(changes: Partial<LicenceDeps> = {}): LicenceDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, signer: SIGNER, policy: null, production: false, samsung: () => samsung, paymentwall: noPaymentwall, ...changes };
}

const unset = (): SamsungCheckout => {
  throw new LicenceSetupError('Samsung Checkout needs SAMSUNG_DPI_KEY, SAMSUNG_APP_ID and SAMSUNG_DPI_ZONE (RELAY step 34)');
};

const newTv = (): LicenceKeys => licenceKeys(new Uint8Array(randomBytes(32)));
const newHome = (): HouseholdKeys => householdKeys(new Uint8Array(randomBytes(32)));

const TV_ANSWER = { cors: '*', cache: 'no-store' };
const APP = { platform: 'tizen', appVersion: '1.1.0' };

interface Answer {
  readonly status: number;
  readonly body: unknown;
  readonly cors: string | null;
  readonly cache: string | null;
}

async function answer(response: Response | Promise<Response>): Promise<Answer> {
  const r = await response;
  return { status: r.status, body: await r.json(), cors: r.headers.get('access-control-allow-origin'), cache: r.headers.get('cache-control') };
}

const refusal = (status: number, error: string): Answer => ({ status, body: { error }, ...TV_ANSWER });
const keyed = (checkValue: string, zone = 'DEV', appId = '3201911019876'): Answer => ({ status: 200, body: { appId, zone, checkValue }, ...TV_ANSWER });

let addresses = 0;
function request(path: string, body: unknown, ip?: string): Request {
  addresses += 1;
  const headers = { 'x-forwarded-for': ip ?? `198.51.100.${addresses % 250}`, 'content-type': 'application/json' };
  return new Request(`http://localhost:3100/v1/licence/${path}`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
}

const tvBody = (tv: LicenceKeys) => ({ tvId: tv.tvId, secret: tv.secret });
const homeBody = (home: HouseholdKeys) => ({ householdId: home.householdId, auth: home.auth });
const productsBody = (tv: LicenceKeys, country = 'AE') => ({ ...tvBody(tv), country, list: 'products', ...AGREED_NOW });
const purchasesBody = (tv: LicenceKeys, home: HouseholdKeys, page = 1, country = 'AE') => ({ ...tvBody(tv), ...homeBody(home), country, list: 'purchases', page });

/** An ask through `licenceRoute`, as the route file runs it (a throw answers 503). */
const ask = (body: unknown, d: LicenceDeps = deps(), ip?: string): Promise<Answer> => answer(licenceRoute('samsung', (got) => samsungList(got, request('samsung', body, ip)), () => d));

/** A TV the server knows: it checked once. */
async function knownTv(): Promise<LicenceKeys> {
  const tv = newTv();
  expect((await answer(checkLicence(deps(), request('check', { ...tvBody(tv), ...APP })))).status).toBe(200);
  return tv;
}

/** A household with one TV seated. */
async function seatedHome(): Promise<{ tv: LicenceKeys; home: HouseholdKeys }> {
  const tv = newTv();
  const home = newHome();
  const made = await answer(createHousehold(deps(), request('household', { ...tvBody(tv), ...APP, ...homeBody(home), label: sealSeatLabel('Living room', home.labelKey) })));
  expect(made.status).toBe(200);
  return { tv, home };
}

/** Every row of every table, as JSON: the route must leave them as they were. */
async function everything(): Promise<string> {
  const parts: string[] = [];
  const tables = await raw.query<{ tablename: string }>(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE '\\_%' ORDER BY tablename`);
  for (const { tablename } of tables.rows) {
    const rows = await raw.query<{ j: string }>(`SELECT row_to_json(t)::text AS j FROM "${tablename}" t ORDER BY 1`);
    parts.push(`${tablename} ${JSON.stringify(rows.rows)}`);
  }
  return parts.join('\n');
}

async function wipe(): Promise<void> {
  for (const table of ['Licence', 'Seat', 'Household', 'Voucher', 'Trial']) await raw.query(`DELETE FROM "${table}"`);
}

beforeAll(async () => {
  client = createDb(url);
  raw = new pg.Client({ connectionString: url });
  await raw.connect();
});

afterAll(async () => {
  await wipe();
  await client.$disconnect();
  await raw.end();
});

beforeEach(async () => {
  await wipe();
  clock = T0;
  limiter = new MemoryRateLimiter({ now: () => clock });
  samsung = new FakeSamsung();
});

afterEach(() => vi.restoreAllMocks());

describe('the product list’s CheckValue', () => {
  it('is Samsung’s for the TV’s country, with the app id and zone, for a TV the server knows', async () => {
    const tv = await knownTv();
    expect(await ask(productsBody(tv, 'AE'))).toStrictEqual(keyed(toBase64('products:AE')));
    expect(await ask(productsBody(tv, 'US'))).toStrictEqual(keyed(toBase64('products:US')));
    expect(samsung.calls).toStrictEqual(['products AE', 'products US']);
  });

  it('needs no household: a TV seated nowhere gets it, and fields the list doesn’t take are dropped', async () => {
    const tv = await knownTv();
    const { home } = await seatedHome();
    expect(await ask({ ...productsBody(tv, 'SA'), ...homeBody(newHome()), page: 3 })).toStrictEqual(keyed(toBase64('products:SA')));
    expect(await ask({ ...productsBody(tv, 'SA'), ...homeBody(home) })).toStrictEqual(keyed(toBase64('products:SA')));
    expect(samsung.calls).toStrictEqual(['products SA', 'products SA']);
  });

  it('is refused for a country where Lablo isn’t offered (403); the household’s purchases stay readable there', async () => {
    const tv = await knownTv();
    const only = deps({ offer: { countries: ['US'] } });
    const refused = await ask(productsBody(tv, 'AE'), only);
    expect([refused.status, refused.body]).toStrictEqual([403, { error: 'not_offered' }]);
    expect((await ask(productsBody(tv, 'US'), only)).status).toBe(200);
    const seated = await seatedHome();
    expect((await ask(purchasesBody(seated.tv, seated.home, 1, 'AE'), only)).status).toBe(200);
  });

  it('Task 10: is refused without the terms now published (403 `agree_first`): none, or another version; the purchase list needs none', async () => {
    const tv = await knownTv();
    for (const agreed of [undefined, { ...AGREED_NOW.agreed, version: '2026-01-01' }, { ...AGREED_NOW.agreed, version: '2999-01-01' }]) {
      const refused = await ask({ ...productsBody(tv), agreed });
      expect([refused.status, refused.body], JSON.stringify(agreed)).toStrictEqual([403, { error: 'agree_first' }]);
    }
    expect((await ask(productsBody(tv))).status).toBe(200);
    const seated = await seatedHome();
    expect((await ask(purchasesBody(seated.tv, seated.home, 1, 'AE'))).status).toBe(200);
  });

  it('is refused for a TV that never checked (401), registering nothing, and for another secret (401)', async () => {
    const stranger = newTv();
    const before = await everything();
    expect(await ask(productsBody(stranger))).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await everything()).toBe(before);
    const tv = await knownTv();
    expect(await ask(productsBody({ ...tv, secret: (await knownTv()).secret }))).toStrictEqual(refusal(401, 'unauthorized'));
    expect(samsung.calls).toStrictEqual([]);
  });
});

describe('a blocked TV or a frozen household (step 94c3a)', () => {
  it('gets no shelf: neither list, a 403 `blocked`, and nothing changes; unblocked and unfrozen, both lists come back', async () => {
    const { tv, home } = await seatedHome();
    const other = await knownTv();
    // Every write below is the test's own, undone before the comparison.
    const before = await everything();
    await client.trial.update({ where: { tvIdHash: tv.tvIdHash }, data: { blockedAt: new Date(T0) } });
    expect(await ask(productsBody(tv))).toStrictEqual(refusal(403, 'blocked'));
    expect(await ask(purchasesBody(tv, home))).toStrictEqual(refusal(403, 'blocked'));
    // Another TV with the household's key: refused once the household is frozen, after its auth.
    expect(await ask(purchasesBody(other, home))).toStrictEqual(keyed(toBase64(`purchases:${home.householdId}:AE:1`)));
    await client.household.update({ where: { id: home.householdId }, data: { frozenAt: new Date(T0) } });
    expect(await ask(purchasesBody(other, home))).toStrictEqual(refusal(403, 'blocked'));
    expect(await ask(purchasesBody(other, { ...home, auth: newHome().auth }))).toStrictEqual(refusal(401, 'unauthorized'));
    // Its own shelf: it is seated nowhere.
    expect(await ask(productsBody(other))).toStrictEqual(keyed(toBase64('products:AE')));
    await client.trial.update({ where: { tvIdHash: tv.tvIdHash }, data: { blockedAt: null } });
    // Unblocked, still seated in the frozen household.
    expect(await ask(productsBody(tv))).toStrictEqual(refusal(403, 'blocked'));
    await client.household.update({ where: { id: home.householdId }, data: { frozenAt: null } });
    expect(await everything()).toBe(before);
    expect(await ask(productsBody(tv))).toStrictEqual(keyed(toBase64('products:AE')));
    expect(await ask(purchasesBody(tv, home))).toStrictEqual(keyed(toBase64(`purchases:${home.householdId}:AE:1`)));
  });
});

describe('the purchase list’s CheckValue', () => {
  it('is Samsung’s for the household, the TV’s country and the page, for a seated TV', async () => {
    const { tv, home } = await seatedHome();
    expect(await ask(purchasesBody(tv, home, 1, 'US'))).toStrictEqual(keyed(toBase64(`purchases:${home.householdId}:US:1`)));
    expect(await ask(purchasesBody(tv, home, SAMSUNG_LIST_PAGES_MAX, 'AE'))).toStrictEqual(keyed(toBase64(`purchases:${home.householdId}:AE:20`)));
    expect(samsung.calls).toStrictEqual(['purchases US 1', 'purchases AE 20']);
  });

  it('goes to any TV the server knows that holds the household’s key, as the seat list does', async () => {
    const { home } = await seatedHome();
    const other = await knownTv();
    expect(await ask(purchasesBody(other, home, 2))).toStrictEqual(keyed(toBase64(`purchases:${home.householdId}:AE:2`)));
  });

  it('is refused for an unknown household (404), another auth (401), another secret and an unknown TV (401)', async () => {
    const { tv, home } = await seatedHome();
    // The auth and the secret are stored ones, for their own household and TV.
    const other = await seatedHome();
    expect(await ask(purchasesBody(tv, newHome()))).toStrictEqual(refusal(404, 'not_found'));
    expect(await ask(purchasesBody(tv, { ...home, auth: other.home.auth }))).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await ask(purchasesBody({ ...tv, secret: other.tv.secret }, home))).toStrictEqual(refusal(401, 'unauthorized'));
    const before = await everything();
    expect(await ask(purchasesBody(newTv(), home))).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await everything()).toBe(before);
    expect(samsung.calls).toStrictEqual([]);
  });
});

describe('the ask', () => {
  it('is refused when the protocol refuses its body (400), before Samsung or the database', async () => {
    const { tv, home } = await seatedHome();
    const db = vi.fn(() => client);
    for (const body of [
      { ...purchasesBody(tv, home), page: 0 },
      { ...purchasesBody(tv, home), page: SAMSUNG_LIST_PAGES_MAX + 1 },
      { ...purchasesBody(tv, home), page: 1.5 },
      { ...purchasesBody(tv, home), auth: undefined },
      { ...productsBody(tv), country: 'ae' },
      { ...productsBody(tv), country: 'UAE' },
      { ...productsBody(tv), list: 'availability' },
      { ...tvBody(tv), country: 'AE' },
      '{"tvId":',
    ]) {
      expect([body, await ask(body, deps({ db }))]).toStrictEqual([body, refusal(400, 'bad_request')]);
    }
    expect(db).not.toHaveBeenCalled();
    expect(samsung.calls).toStrictEqual([]);
  });

  it('answers 503 while Samsung isn’t set up, naming the variables, before the database', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const tv = await knownTv();
    const db = vi.fn(() => client);
    expect(await ask(productsBody(tv), deps({ samsung: unset, db }))).toStrictEqual(refusal(503, 'unavailable'));
    expect(db).not.toHaveBeenCalled();
    expect(errors.mock.calls).toStrictEqual([['licence: samsung failed (LicenceSetupError: Samsung Checkout needs SAMSUNG_DPI_KEY, SAMSUNG_APP_ID and SAMSUNG_DPI_ZONE (RELAY step 34))']]);
  });

  it('writes nothing', async () => {
    const { tv, home } = await seatedHome();
    const before = await everything();
    expect((await ask(productsBody(tv))).status).toBe(200);
    expect((await ask(purchasesBody(tv, home))).status).toBe(200);
    expect(await everything()).toBe(before);
  });

  it('reads as many pages as the server’s own list does', () => {
    expect(SERVER_PAGES_MAX).toBe(SAMSUNG_LIST_PAGES_MAX);
    expect(SAMSUNG_LIST_PAGES_MAX).toBe(20);
  });
});

describe('the rate limit', () => {
  it('is 60 asks in 10 minutes from one address, counted before the body is read', async () => {
    expect(LICENCE_LIMITS.store).toStrictEqual({ scope: 'licence-store', rule: { limit: 60, windowMs: 600_000 } });
    const tv = await knownTv();
    for (let i = 0; i < 60; i++) expect((await ask(productsBody(tv), deps(), '192.0.2.7')).status, `ask ${i}`).toBe(200);
    expect(await ask('{"tvId":', deps(), '192.0.2.7')).toStrictEqual(refusal(429, 'rate_limited'));
    expect((await ask(productsBody(tv), deps(), '192.0.2.8')).status).toBe(200);
    clock = T0 + 600_001;
    expect((await ask(productsBody(tv), deps(), '192.0.2.7')).status).toBe(200);
  });

  it('is its own: the purchase limit spent leaves it whole', async () => {
    const tv = await knownTv();
    const scopes = new Set(Object.values(LICENCE_LIMITS).map((limit) => limit.scope));
    expect(scopes.size).toBe(Object.keys(LICENCE_LIMITS).length);
    const purchases = rateKey(LICENCE_LIMITS.purchase.scope, '192.0.2.9', 'r'.repeat(32));
    for (let i = 0; i < LICENCE_LIMITS.purchase.rule.limit; i++) expect((await limiter.limit(purchases, LICENCE_LIMITS.purchase.rule)).ok).toBe(true);
    expect((await limiter.limit(purchases, LICENCE_LIMITS.purchase.rule)).ok).toBe(false);
    expect((await ask(productsBody(tv), deps(), '192.0.2.9')).status).toBe(200);
  });
});

describe('the route', () => {
  const saved = { ...process.env };
  const SAMSUNG_ENV = { SAMSUNG_DPI_KEY: 'test-dpi-key-0123', SAMSUNG_APP_ID: '3201911019876', SAMSUNG_DPI_ZONE: 'PRD' };

  beforeEach(() => {
    process.env.DATABASE_URL = url;
    resetServices();
    resetLicenceSetup();
    resetSamsungCheckout();
  });

  afterEach(() => {
    for (const name of Object.keys(process.env)) if (!(name in saved)) delete process.env[name];
    Object.assign(process.env, saved);
    vi.unstubAllGlobals();
    resetServices();
    resetLicenceSetup();
    resetSamsungCheckout();
  });

  it('answers the preflight with POST and the content type’s header', () => {
    const response = samsungRouteModule.OPTIONS();
    expect([response.status, response.headers.get('access-control-allow-origin'), response.headers.get('access-control-allow-methods'), response.headers.get('access-control-allow-headers')]).toStrictEqual([204, '*', 'POST, OPTIONS', 'content-type']);
  });

  it('answers 503 while Samsung’s env is unset, naming the variables', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    for (const name of Object.keys(SAMSUNG_ENV)) delete process.env[name];
    expect(await answer(samsungRouteModule.POST(request('samsung', productsBody(newTv()))))).toStrictEqual(refusal(503, 'unavailable'));
    expect(errors.mock.calls).toStrictEqual([['licence: samsung failed (LicenceSetupError: Samsung Checkout needs SAMSUNG_DPI_KEY, SAMSUNG_APP_ID and SAMSUNG_DPI_ZONE (RELAY step 34))']]);
  });

  /**
   * Through the route file, the process's setup and the real DPI client: the CheckValues Samsung's
   * lists need, and no call to Samsung or anyone. The answers and the log are then searched for
   * the DPI key, the TV's secret and the household's `auth`, as text, as hex and inside any base64 run.
   */
  it('keys both lists with the DPI key, calls nobody, and gives out neither the key nor a secret', async () => {
    Object.assign(process.env, SAMSUNG_ENV);
    const logged: string[] = [];
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        logged.push(args.map(String).join(' '));
      });
    }
    const fetched = vi.fn(() => Promise.reject(new Error('no call')));
    vi.stubGlobal('fetch', fetched);
    const { tv, home } = await seatedHome();
    const post = async (body: unknown): Promise<Answer> => answer(samsungRouteModule.POST(request('samsung', body)));
    const products = await post(productsBody(tv, 'US'));
    const purchases = await post(purchasesBody(tv, home, 2, 'US'));
    const { SAMSUNG_DPI_KEY: key, SAMSUNG_APP_ID: appId } = SAMSUNG_ENV;
    expect(products).toStrictEqual(keyed(checkValue(key, [appId, 'US']), 'PRD', appId));
    expect(purchases).toStrictEqual(keyed(checkValue(key, [appId, home.householdId, 'US', '2', 2]), 'PRD', appId));
    expect(samsungListResponseSchema.parse(products.body)).toStrictEqual(products.body);
    expect(fetched).not.toHaveBeenCalled();

    const hex = (value: string): string => Buffer.from(value, 'base64url').toString('hex');
    const secrets = [tv.secret, home.auth];
    const needles = [...secrets, ...secrets.map(hex), key];
    const held = [JSON.stringify([products.body, purchases.body]), ...logged, await everything()].join('\n');
    expect(leaks(`${held}\n${key}`, needles)).toStrictEqual([key]);
    expect(leaks(held, needles)).toStrictEqual([]);
    expect(logged).toStrictEqual([]);
  });
});
