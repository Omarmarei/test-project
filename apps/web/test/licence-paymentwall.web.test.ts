import { createHash, randomBytes } from 'node:crypto';
import type { HouseholdKeys, LicenceKeys } from '@lablo/crypto';
import { householdKeys, licenceKeys, sealSeatLabel, signKeyPairFromSeed, toBase64Url, tokenHash, verifyLicenceToken } from '@lablo/crypto';
import type { LicenceTokenDoc } from '@lablo/protocol';
import { licenceTokenDocSchema, licenceTokenResponseSchema } from '@lablo/protocol';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { leaks } from '../../../e2e/no-plaintext';
import * as pingbackRouteModule from '../src/app/v1/licence/paymentwall/route';
import type { PrismaClient } from '../src/generated/prisma/client';
import { createDb } from '../src/server/db';
import type { LicenceDeps } from '../src/server/licence';
import { checkLicence, createHousehold, licenceDeps, licenceRoute, PAYMENT_START_MS, paymentwallPingback, startPayment } from '../src/server/licence';
import { LicenceSetupError, resetLicenceSetup } from '../src/server/licence-setup';
import type { PaymentEvent } from '../src/server/payment-alerts';
import { resetPriceBook } from '../src/server/price-book';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import { resetServices } from '../src/server/services';
import { storeRefHash } from '../src/server/stores/products';
import type { PaymentwallSetup } from '../src/server/stores/paymentwall';
import { resetPaymentwallSetup } from '../src/server/stores/paymentwall';
import { AGREED_NOW } from './web-db';

/**
 * Paymentwall's pingback (RELAY step 71c2, ADR-016 §F and §G): `GET /v1/licence/paymentwall`
 * against a real Postgres. Type 0 gives the household `uid` names a licence kept with `ref`'s
 * hash; type 2 marks it refunded (written refunded if it never came); the query, the source on
 * Vercel and the version 3 signature come before any database work. The signature's own vectors
 * are paymentwall.test.ts's (Python's hashlib); here a pingback is signed by node:crypto. Decision
 * 20: the products are a One, a Home and the upgrade, none of which ends; with no payment start
 * (licence-payment-start.web.test.ts) a One names no TV and covers the earliest-added one.
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);
const DAY = 86_400_000;
let clock: number;
let limiter: MemoryRateLimiter;
let logged: string[];

const PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(7));
const SIGNER = { publicKey: toBase64Url(PAIR.publicKey), secretKey: PAIR.secretKey };
const SECRET = 'test-pingback-secret-71c2';
const SETUP: PaymentwallSetup = { projectKey: 'test-project-key-71c2', secretKey: SECRET };
const PAYMENTWALL = '216.127.71.12';

const noSamsung = (): never => {
  throw new Error('no Samsung purchase here');
};

function deps(changes: Partial<LicenceDeps> = {}): LicenceDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, signer: SIGNER, policy: null, production: false, samsung: noSamsung, paymentwall: () => SETUP, ...changes };
}

const newTv = (): LicenceKeys => licenceKeys(new Uint8Array(randomBytes(32)));
const newHome = (): HouseholdKeys => householdKeys(new Uint8Array(randomBytes(32)));
const APP = { platform: 'tizen', appVersion: '1.1.0' };

let addresses = 0;
function post(path: string, body: unknown, more: Record<string, string> = {}): Request {
  addresses += 1;
  return new Request(`http://localhost:3100/v1/licence/${path}`, { method: 'POST', headers: { 'x-forwarded-for': `203.0.113.${addresses % 250}`, 'content-type': 'application/json', ...more }, body: JSON.stringify(body) });
}

/** A household with one TV seated: what step 75's flow makes before it buys. */
async function seatedHome(): Promise<{ tv: LicenceKeys; home: HouseholdKeys }> {
  const tv = newTv();
  const home = newHome();
  const made = await createHousehold(deps(), post('household', { tvId: tv.tvId, secret: tv.secret, ...APP, householdId: home.householdId, auth: home.auth, label: sealSeatLabel('Living room', home.labelKey) }));
  expect(made.status).toBe(200);
  return { tv, home };
}

/** The TV's state now, from its check. */
async function stateOf(tv: LicenceKeys): Promise<LicenceTokenDoc> {
  const response = await checkLicence(deps(), post('check', { tvId: tv.tvId, secret: tv.secret, ...APP }));
  expect(response.status).toBe(200);
  const token = licenceTokenResponseSchema.parse(await response.json());
  expect(verifyLicenceToken(token, [SIGNER.publicKey])).toBe(true);
  return licenceTokenDocSchema.parse(JSON.parse(token.doc));
}

const PRODUCT_IDS = { one: 'LABLO_ONE', home: 'LABLO_HOME', upgrade: 'LABLO_HOME_UPGRADE' } as const;

/**
 * What a buyer paid in US dollars, as a purchase's custom parameter `REVENUE_PAYMENT` carries it
 * (step 75a1): a real price, above its product's floor (one 3, home 5, upgrade 2).
 */
const PAID = { one: '12.99', home: '24.99', upgrade: '12.00' } as const;

/** A pingback's fields before its signature, as Paymentwall sends a one-time product's (a purchase of ours with what was paid). */
const fields = (uid: string, product: keyof typeof PRODUCT_IDS | string, ref: string, type = '0', extra: Record<string, string> = {}): Record<string, string> => ({
  uid,
  goodsid: product in PRODUCT_IDS ? PRODUCT_IDS[product as keyof typeof PRODUCT_IDS] : product,
  slength: '',
  speriod: '',
  type,
  ref,
  sign_version: '3',
  ...(type === '0' && product in PAID ? { REVENUE_PAYMENT: PAID[product as keyof typeof PAID] } : {}),
  ...extra,
});

/** `values` without what was paid. */
const unpaid = (values: Record<string, string>): Record<string, string> => {
  const rest = { ...values };
  delete rest.REVENUE_PAYMENT;
  return rest;
};

/** The household id's 32 bytes as 64 lowercase hex characters: the `uid` the LG sends (step 75a1). */
const hexOf = (householdId: string): string => Buffer.from(householdId, 'base64url').toString('hex');

/** The query: `values` and their signature under `secret` (every parameter sorted, the secret appended, SHA-256 hex). */
function signed(values: Record<string, string>, secret = SECRET): string {
  const base = Object.keys(values)
    .sort()
    .map((name) => `${name}=${values[name]}`)
    .join('');
  return new URLSearchParams({ ...values, sig: createHash('sha256').update(base + secret, 'utf8').digest('hex') }).toString();
}

interface Answer {
  readonly status: number;
  readonly body: string;
  readonly type: string | null;
  readonly cache: string | null;
  readonly cors: string | null;
}

async function answer(response: Response | Promise<Response>): Promise<Answer> {
  const r = await response;
  return { status: r.status, body: await r.text(), type: r.headers.get('content-type'), cache: r.headers.get('cache-control'), cors: r.headers.get('access-control-allow-origin') };
}

const OK: Answer = { status: 200, body: 'OK', type: 'text/plain; charset=utf-8', cache: 'no-store', cors: null };
const refused = (status: number, error: string): Answer => ({ status, body: JSON.stringify({ error }), type: 'application/json', cache: 'no-store', cors: null });

function pingbackRequest(query: string, ip: string | null = PAYMENTWALL): Request {
  const headers: Record<string, string> = ip === null ? {} : { 'x-forwarded-for': ip };
  return new Request(`http://localhost:3100/v1/licence/paymentwall?${query}`, { method: 'GET', headers });
}

/** A pingback through `licenceRoute`, as the route file runs it (a throw answers 503, without CORS). */
const pingback = (query: string, d: LicenceDeps = deps(), ip?: string | null): Promise<Answer> =>
  answer(licenceRoute('paymentwall', (got) => paymentwallPingback(got, pingbackRequest(query, ip)), () => d, {}));
const send = (values: Record<string, string>, d?: LicenceDeps, ip?: string | null): Promise<Answer> => pingback(signed(values), d, ip);

const licences = () =>
  client.licence.findMany({ orderBy: { id: 'asc' }, select: { householdId: true, tvIdHash: true, kind: true, until: true, store: true, receiptHash: true, voucherHash: true, coveredTvIdHash: true, refundedAt: true, createdAt: true } });
/** A pingback's row: no end (no product sold ends, decision 20), and no TV named (no payment start here). */
const row = (householdId: string, kind: keyof typeof PRODUCT_IDS, ref: string, at = T0, refundedAt: number | null = null) => ({
  householdId,
  tvIdHash: null,
  kind,
  until: null,
  store: 'paymentwall',
  receiptHash: storeRefHash(ref),
  voucherHash: null,
  coveredTvIdHash: null,
  refundedAt: refundedAt === null ? null : new Date(refundedAt),
  createdAt: new Date(at),
});

async function wipe(): Promise<void> {
  for (const table of ['Licence', 'Seat', 'PaymentStart', 'PaymentIssue', 'Household', 'Voucher', 'Trial', 'PriceFloor']) await raw.query(`DELETE FROM "${table}"`);
  // The floors are read with the price book, kept a minute (step 94e2).
  resetPriceBook();
}

/** The floors in the price book (step 94e2), read afresh by the next pingback. */
async function floors(values: Record<string, string>): Promise<void> {
  for (const [product, usd] of Object.entries(values)) await raw.query('INSERT INTO "PriceFloor" ("product", "usd", "updatedAt") VALUES ($1, $2, now())', [product, usd]);
  resetPriceBook();
}

/** The test database, but the price book's read fails as a database that doesn't answer. */
const bookDown = (): PrismaClient =>
  new Proxy(client, {
    get: (target, name) => (name === 'priceBook' ? { findMany: () => Promise.reject(Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:5432'), { code: 'ECONNREFUSED' })) } : Reflect.get(target, name)),
  });

/** The test database with the payment issues alone: anything else read of it throws. */
const issuesOnly = (): LicenceDeps =>
  deps({
    db: () =>
      new Proxy(client, {
        get: (_target, name) => {
          if (name !== 'paymentIssue') throw new Error(`the database was read (${String(name)})`);
          return client.paymentIssue;
        },
      }),
  });

const issueRows = () => client.paymentIssue.findMany({ orderBy: { id: 'asc' }, select: { kind: true, store: true, refHash: true, householdId: true, tvIdHash: true } });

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
  logged = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      logged.push(`${method}: ${args.map(String).join(' ')}`);
    });
  }
});

afterEach(() => vi.restoreAllMocks());

describe('a purchase (type 0)', () => {
  it('gives the household a Home, kept with ref’s hash, and answers OK as plain text without CORS', async () => {
    const { tv, home } = await seatedHome();
    expect(await send(fields(home.householdId, 'home', 'b1493096790'))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'home', 'b1493096790')]);
    expect(await stateOf(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, codeLicence: { kind: 'home' } });
    expect(logged).toStrictEqual([]);
  });

  it('gives a One with no end, which covers the household’s TV; a second One counts as two; the same ref again adds nothing', async () => {
    const { tv, home } = await seatedHome();
    expect(await send(fields(home.householdId, 'one', 'b1'))).toStrictEqual(OK);
    expect(await stateOf(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'one' }, codeLicence: { kind: 'one', ones: 1 } });
    clock = T0 + DAY;
    expect(await send(fields(home.householdId, 'one', 'b2'))).toStrictEqual(OK);
    clock = T0 + 2 * DAY;
    // Paymentwall resends a pingback it got no OK for: the licence counts once.
    expect(await send(fields(home.householdId, 'one', 'b1'))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'one', 'b1'), row(home.householdId, 'one', 'b2', T0 + DAY)]);
    expect(await stateOf(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'one' }, codeLicence: { kind: 'one', ones: 2 } });
  });

  it('gives an upgrade, which beside the household’s One makes it a Home', async () => {
    const { tv, home } = await seatedHome();
    expect(await send(fields(home.householdId, 'one', 'b40'))).toStrictEqual(OK);
    clock = T0 + DAY;
    expect(await send(fields(home.householdId, 'upgrade', 'b41'))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'one', 'b40'), row(home.householdId, 'upgrade', 'b41', T0 + DAY)]);
    expect(await stateOf(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, codeLicence: { kind: 'home' } });
  });

  it('keeps a ref with the household that had it first', async () => {
    const one = await seatedHome();
    const two = await seatedHome();
    expect(await send(fields(one.home.householdId, 'home', 'b7'))).toStrictEqual(OK);
    expect(await send(fields(two.home.householdId, 'home', 'b7'))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(one.home.householdId, 'home', 'b7')]);
    expect(await stateOf(two.tv)).toMatchObject({ state: 'exempt' });
  });

  it('signs and keeps whatever else the pingback carries, and takes slength and speriod absent', async () => {
    const { home } = await seatedHome();
    const extra = fields(home.householdId, 'one', 'b8', '0', { REVENUE: '9.99', CURRENCY_CODE: 'USD' });
    delete extra.slength;
    delete extra.speriod;
    expect(await send(extra)).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'one', 'b8')]);
  });
});

describe('the price (REVENUE_PAYMENT, step 75a1)', () => {
  it('gives nothing for a purchase without it, under its product’s floor or not a plain amount (400, logged as price); its resend at a real price does', async () => {
    const { tv, home } = await seatedHome();
    const bought = fields(home.householdId, 'home', 'b20');
    expect(await send(unpaid(bought))).toStrictEqual(refused(400, 'bad_request'));
    expect(await send({ ...bought, REVENUE_PAYMENT: '4.99' })).toStrictEqual(refused(400, 'bad_request'));
    // A One's price for a Home: above the One's floor, under the Home's.
    expect(await send({ ...bought, REVENUE_PAYMENT: '4.00' })).toStrictEqual(refused(400, 'bad_request'));
    expect(await send(fields(home.householdId, 'one', 'b21', '0', { REVENUE_PAYMENT: '2.99' }))).toStrictEqual(refused(400, 'bad_request'));
    expect(await send(fields(home.householdId, 'upgrade', 'b25', '0', { REVENUE_PAYMENT: '1.99' }))).toStrictEqual(refused(400, 'bad_request'));
    for (const paid of ['', 'abc', '-50', '1e3', '24,99', ' 24.99']) expect(await send({ ...bought, REVENUE_PAYMENT: paid }), paid).toStrictEqual(refused(400, 'bad_request'));
    expect(await licences()).toStrictEqual([]);
    expect(logged).toStrictEqual(Array<string>(11).fill('warn: licence: paymentwall refused (price)'));
    // Paymentwall resends what got no OK: at a real price, the licence comes.
    expect(await send(bought)).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'home', 'b20')]);
    expect(await stateOf(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
  });

  it('takes a payment at its product’s floor', async () => {
    const { home } = await seatedHome();
    expect(await send(fields(home.householdId, 'one', 'b22', '0', { REVENUE_PAYMENT: '3' }))).toStrictEqual(OK);
    expect(await send(fields(home.householdId, 'home', 'b23', '0', { REVENUE_PAYMENT: '5.00' }))).toStrictEqual(OK);
    expect(await send(fields(home.householdId, 'upgrade', 'b26', '0', { REVENUE_PAYMENT: '2' }))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'one', 'b22'), row(home.householdId, 'home', 'b23'), row(home.householdId, 'upgrade', 'b26')]);
  });

  it('is not needed for a refund', async () => {
    const { home } = await seatedHome();
    expect(await send(fields(home.householdId, 'one', 'b24'))).toStrictEqual(OK);
    const refund = fields(home.householdId, 'one', 'b24', '2', { reason: '9' });
    expect(refund).not.toHaveProperty('REVENUE_PAYMENT');
    expect(await send(refund)).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'one', 'b24', T0, T0)]);
  });

  it('holds a test pingback for a real household to it too, kept as no issue; one for an unknown household still answers OK', async () => {
    const { home } = await seatedHome();
    expect(await send(unpaid(fields(home.householdId, 'home', 't1356510190', '0', { is_test: '1' })))).toStrictEqual(refused(400, 'bad_request'));
    expect(await send(unpaid(fields(newHome().householdId, 'home', 't1356510191', '0', { is_test: '1' })))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([]);
    expect(await issueRows()).toStrictEqual([]);
  });

  it('keeps a purchase under its floor as an `under_floor` payment issue for the panel (step 94e2); a resend adds none', async () => {
    const { home } = await seatedHome();
    const under = fields(home.householdId, 'home', 'b-under', '0', { REVENUE_PAYMENT: '4.99' });
    expect(await send(under)).toStrictEqual(refused(400, 'bad_request'));
    expect(await send(under)).toStrictEqual(refused(400, 'bad_request'));
    expect(await send(unpaid(fields(home.householdId, 'one', 'b-unpaid')))).toStrictEqual(refused(400, 'bad_request'));
    const issue = (ref: string) => ({ kind: 'under_floor', store: 'paymentwall', refHash: storeRefHash(ref), householdId: home.householdId, tvIdHash: null });
    expect(await issueRows()).toStrictEqual([issue('b-under'), issue('b-unpaid')]);
    expect(await licences()).toStrictEqual([]);
  });

  it('reads its product’s floor from the price book (step 94e2), both ways, as numbers; a product without one keeps its old floor', async () => {
    const { home } = await seatedHome();
    await floors({ one: '4.00', home: '2.00', upgrade: '9.00' });
    // A One at 3.50: over the old US$3, under the book's US$4.
    expect(await send(fields(home.householdId, 'one', 'b-one', '0', { REVENUE_PAYMENT: '3.50' }))).toStrictEqual(refused(400, 'bad_request'));
    // A Home at 2.50: under the old US$5, over the book's US$2.
    expect(await send(fields(home.householdId, 'home', 'b-home', '0', { REVENUE_PAYMENT: '2.50' }))).toStrictEqual(OK);
    // 10.00 over 9.00 (as text it is under), 8.99 under.
    expect(await send(fields(home.householdId, 'upgrade', 'b-up', '0', { REVENUE_PAYMENT: '10.00' }))).toStrictEqual(OK);
    expect(await send(fields(home.householdId, 'upgrade', 'b-up2', '0', { REVENUE_PAYMENT: '8.99' }))).toStrictEqual(refused(400, 'bad_request'));
    expect(await licences()).toStrictEqual([row(home.householdId, 'home', 'b-home'), row(home.householdId, 'upgrade', 'b-up')]);
    expect((await issueRows()).map((issue) => issue.refHash)).toStrictEqual([storeRefHash('b-one'), storeRefHash('b-up2')]);
    // Without a row for the One, its floor is PAYMENTWALL_FLOOR_USD's US$3 again.
    await raw.query(`DELETE FROM "PriceFloor" WHERE "product" = 'one'`);
    resetPriceBook();
    expect(await send(fields(home.householdId, 'one', 'b-one', '0', { REVENUE_PAYMENT: '3.50' }))).toStrictEqual(OK);
    expect(await send(fields(home.householdId, 'one', 'b-one2', '0', { REVENUE_PAYMENT: '2.99' }))).toStrictEqual(refused(400, 'bad_request'));
  });

  it('takes a payment of at least two-thirds of the price in its household’s country (step 98c2): its payment start’s, else its TV’s; not known: the least anyone pays', async () => {
    const { tv, home } = await seatedHome();
    await raw.query('DELETE FROM "PriceBook"');
    try {
      // Qatar's own price ended 13 days ago: LG's dashboard may still hold it.
      for (const [n, country, currency, amount, usd, validTo] of [[1, 'SA', 'USD', '24.99', '24.99', null], [2, 'EG', 'EGP', '499.00', '10.00', null], [3, 'QA', 'USD', '9.00', '9.00', new Date(T0 - 13 * DAY)]] as const)
        await client.priceBook.create({ data: { id: `p98c2${String(n).padStart(28, '0')}`, product: 'home', channel: 'lg', country, currency, amount, usd, validFrom: new Date(T0 - 30 * DAY), validTo } });
      resetPriceBook();
      let refs = 0;
      const pays = async (usd: string): Promise<number> => (await send(fields(home.householdId, 'home', `c${(refs += 1)}`, '0', { REVENUE_PAYMENT: usd }))).status;
      const body = { tvId: tv.tvId, secret: tv.secret };
      // Nothing known of its country: the least LG charges anywhere.
      expect([await pays('5.99'), await pays('6.00')]).toStrictEqual([400, 200]);
      // Its TV checked from Egypt.
      expect((await checkLicence(deps(), post('check', { ...body, ...APP }, { 'x-vercel-ip-country': 'EG' }))).status).toBe(200);
      expect([await pays('6.65'), await pays('6.66')]).toStrictEqual([400, 200]);
      expect((await client.licence.findFirstOrThrow({ orderBy: { id: 'desc' }, select: { country: true } })).country).toBe('EG');
      // Its TV checked from Qatar since.
      expect((await checkLicence(deps(), post('check', { ...body, ...APP }, { 'x-vercel-ip-country': 'QA' }))).status).toBe(200);
      expect([await pays('5.99'), await pays('6.00')]).toStrictEqual([400, 200]);
      // The TV about to pay is in Saudi Arabia.
      expect((await startPayment(deps(), post('payment', { ...body, householdId: home.householdId, auth: home.auth, ...AGREED_NOW }, { 'x-vercel-ip-country': 'SA' }))).status).toBe(204);
      expect([await pays('10.00'), await pays('16.66')]).toStrictEqual([400, 200]);
      // Each refusal is kept for the panel.
      expect((await issueRows()).map((issue) => [issue.kind, issue.householdId])).toStrictEqual(Array(4).fill(['under_floor', home.householdId]));
    } finally {
      await raw.query('DELETE FROM "PriceBook"');
      resetPriceBook();
    }
  });

  it('answers 503 when the floor can’t be read (Paymentwall resends), with nothing written, never as “no floor”', async () => {
    const { home } = await seatedHome();
    const bought = fields(home.householdId, 'one', 'b-down', '0', { REVENUE_PAYMENT: '0.50' });
    expect(await send(bought, deps({ db: bookDown }))).toStrictEqual(refused(503, 'unavailable'));
    expect(await send(fields(home.householdId, 'one', 'b-down2'), deps({ db: bookDown }))).toStrictEqual(refused(503, 'unavailable'));
    expect(await licences()).toStrictEqual([]);
    expect(await issueRows()).toStrictEqual([]);
    expect(logged).toStrictEqual(Array<string>(2).fill('warn: licence: paymentwall refused (floor: PriceBookUnavailable)'));
    // Its resend once the book answers.
    expect(await send(fields(home.householdId, 'one', 'b-down2'))).toStrictEqual(OK);
  });
});

describe('the uid as hex (step 75a1)', () => {
  it('gives the household its 64 hex characters spell a licence, and takes it back by a refund the same way', async () => {
    const { tv, home } = await seatedHome();
    const uid = hexOf(home.householdId);
    expect(uid).toMatch(/^[0-9a-f]{64}$/);
    expect(await send(fields(uid, 'home', 'b30'))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'home', 'b30')]);
    expect(await stateOf(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    clock = T0 + DAY;
    expect(await send(fields(uid, 'home', 'b30', '2', { reason: '9' }))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'home', 'b30', T0, T0 + DAY)]);
    expect(logged).toStrictEqual([]);
  });

  it('reads capitals, 63 or 65 characters as an unknown household (404), without looking for one', async () => {
    const { home } = await seatedHome();
    const uid = hexOf(home.householdId);
    for (const other of [uid.toUpperCase(), uid.slice(1), `${uid}0`]) expect(await send(fields(other, 'home', 'b31'), issuesOnly()), other).toStrictEqual(refused(404, 'not_found'));
    expect(await licences()).toStrictEqual([]);
  });
});

describe('a payment for a frozen household or from a blocked TV (step 94c3a)', () => {
  const issues = () => client.paymentIssue.findMany({ orderBy: { id: 'asc' }, select: { kind: true, store: true, refHash: true, householdId: true, tvIdHash: true, at: true } });
  const start = async (tv: LicenceKeys, home: HouseholdKeys): Promise<void> => {
    expect((await startPayment(deps(), post('payment', { tvId: tv.tvId, secret: tv.secret, householdId: home.householdId, auth: home.auth, ...AGREED_NOW }))).status).toBe(204);
  };

  it('answers OK (no resends), writes no licence and keeps a payment issue; a resend adds nothing; its refund is still recorded', async () => {
    const { tv, home } = await seatedHome();
    await start(tv, home);
    await client.household.update({ where: { id: home.householdId }, data: { frozenAt: new Date(T0) } });
    expect(await send(fields(home.householdId, 'one', 'b-frozen'))).toStrictEqual(OK);
    const issue = { kind: 'blocked', store: 'paymentwall', refHash: storeRefHash('b-frozen'), householdId: home.householdId, tvIdHash: tv.tvIdHash, at: new Date(T0) };
    expect(await issues()).toStrictEqual([issue]);
    expect(await licences()).toStrictEqual([]);
    expect(logged).toStrictEqual(['warn: licence: paymentwall payment refused (blocked): no licence, kept as a payment issue']);
    clock = T0 + DAY;
    expect(await send(fields(home.householdId, 'one', 'b-frozen'))).toStrictEqual(OK);
    expect(await issues()).toStrictEqual([issue]);
    // A refund is recorded as ever: refunded, so its payment adds nothing once the household is unfrozen.
    expect(await send(fields(home.householdId, 'one', 'b-frozen', '2', { reason: '9' }))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'one', 'b-frozen', T0 + DAY, T0 + DAY)]);
    await client.household.update({ where: { id: home.householdId }, data: { frozenAt: null } });
    expect(await stateOf(tv)).toMatchObject({ state: 'exempt' });
  });

  it('refuses the payment its start names a blocked TV for, and the next one once that TV is unblocked gives the licence', async () => {
    const { tv, home } = await seatedHome();
    await start(tv, home);
    await client.trial.update({ where: { tvIdHash: tv.tvIdHash }, data: { blockedAt: new Date(T0) } });
    expect(await send(fields(home.householdId, 'home', 'b-blocked'))).toStrictEqual(OK);
    expect(await issues()).toStrictEqual([{ kind: 'blocked', store: 'paymentwall', refHash: storeRefHash('b-blocked'), householdId: home.householdId, tvIdHash: tv.tvIdHash, at: new Date(T0) }]);
    expect(await licences()).toStrictEqual([]);
    await client.trial.update({ where: { tvIdHash: tv.tvIdHash }, data: { blockedAt: null } });
    expect(await send(fields(home.householdId, 'home', 'b-after'))).toStrictEqual(OK);
    expect(await licences()).toMatchObject([{ householdId: home.householdId, kind: 'home', receiptHash: storeRefHash('b-after'), coveredTvIdHash: tv.tvIdHash }]);
    expect(await stateOf(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
  });
});

describe('what was paid (step 94e4, review line 8)', () => {
  const paid = async () =>
    (await client.licence.findMany({ orderBy: { id: 'asc' }, select: { receiptHash: true, refundedAt: true, coveredTvIdHash: true, amount: true, currency: true, usd: true, country: true, channel: true } })).map((one) => ({ ...one, usd: one.usd?.toString() ?? null }));
  /** LG's start of a payment (`startPayment`) from a TV whose request Vercel's edge places in `country`. */
  const start = async (tv: LicenceKeys, home: HouseholdKeys, country: string | null): Promise<void> => {
    const geo: Record<string, string> = country === null ? {} : { 'x-vercel-ip-country': country };
    expect((await startPayment(deps(), post('payment', { tvId: tv.tvId, secret: tv.secret, householdId: home.householdId, auth: home.auth, ...AGREED_NOW }, geo))).status).toBe(204);
  };
  const columns = (ref: string, tv: LicenceKeys | null, values: { amount?: string; currency?: string; usd?: string; country?: string; refundedAt?: number; channel?: 'web' | 'lg' }) => ({
    receiptHash: storeRefHash(ref),
    refundedAt: values.refundedAt === undefined ? null : new Date(values.refundedAt),
    coveredTvIdHash: tv?.tvIdHash ?? null,
    amount: values.amount ?? null,
    currency: values.currency ?? null,
    usd: values.usd ?? null,
    country: values.country ?? null,
    channel: values.channel ?? null,
  });

  it('an LG purchase keeps REVENUE_PAYMENT’s dollars to the cent and the country of the TV’s start, and no amount: the pingback names no currency', async () => {
    const { tv, home } = await seatedHome();
    await start(tv, home, 'SA');
    expect(await send(fields(home.householdId, 'one', 'p1', '0', { REVENUE_PAYMENT: '12.994999' }))).toStrictEqual(OK);
    // With no start, no country: the pingback's own request is Paymentwall's server's.
    const other = await seatedHome();
    expect(await send(fields(other.home.householdId, 'home', 'p2'))).toStrictEqual(OK);
    // A resend keeps what the first wrote.
    expect(await send(fields(home.householdId, 'one', 'p1', '0', { REVENUE_PAYMENT: '20.00' }))).toStrictEqual(OK);
    expect(await paid()).toStrictEqual([columns('p1', tv, { usd: '12.99', country: 'SA', channel: 'lg' }), columns('p2', null, { usd: '24.99', channel: 'lg' })]);
  });

  it('a QR’s purchase copies the price its widget signed and the phone’s country from the start; PAID_AMOUNT and PAID_CURRENCY together win; LG’s next start clears the QR’s price; a start a week old counts for nothing', async () => {
    const { tv, home } = await seatedHome();
    await start(tv, home, 'AE');
    // What `createOrder` writes for the TV's QR (`sale.web.test.ts` checks that write).
    const qr = async () => client.paymentStart.update({ where: { householdId: home.householdId }, data: { amount: '49.99', currency: 'SAR', country: 'SA' } });
    await qr();
    expect(await send(fields(home.householdId, 'one', 'q1'))).toStrictEqual(OK);
    expect(await send(fields(home.householdId, 'home', 'q2', '0', { PAID_AMOUNT: '93.5', PAID_CURRENCY: 'SAR' }))).toStrictEqual(OK);
    // One of the two, or an odd one, is not a price: the QR's stands.
    expect(await send(fields(home.householdId, 'one', 'q3', '0', { PAID_AMOUNT: '1.00' }))).toStrictEqual(OK);
    expect(await send(fields(home.householdId, 'one', 'q4', '0', { PAID_AMOUNT: '1,00', PAID_CURRENCY: 'SAR' }))).toStrictEqual(OK);
    await start(tv, home, 'KW');
    expect(await send(fields(home.householdId, 'one', 'q5'))).toStrictEqual(OK);
    // The pingback's own price needs no start.
    await qr();
    clock = T0 + PAYMENT_START_MS;
    expect(await send(fields(home.householdId, 'one', 'q6', '0', { PAID_AMOUNT: '45', PAID_CURRENCY: 'AED' }))).toStrictEqual(OK);
    expect(await paid()).toStrictEqual([
      columns('q1', tv, { amount: '49.99', currency: 'SAR', usd: '12.99', country: 'SA', channel: 'web' }),
      columns('q2', tv, { amount: '93.50', currency: 'SAR', usd: '24.99', country: 'SA', channel: 'web' }),
      columns('q3', tv, { amount: '49.99', currency: 'SAR', usd: '12.99', country: 'SA', channel: 'web' }),
      columns('q4', tv, { amount: '49.99', currency: 'SAR', usd: '12.99', country: 'SA', channel: 'web' }),
      columns('q5', tv, { usd: '12.99', country: 'KW', channel: 'lg' }),
      columns('q6', null, { amount: '45.00', currency: 'AED', usd: '12.99', channel: 'lg' }),
    ]);
  });

  it('a purchase its refund came before still takes its dollars, price and country; a ref another household holds is left alone', async () => {
    const { tv, home } = await seatedHome();
    await start(tv, home, 'SA');
    expect(await send(fields(home.householdId, 'one', 'r1', '2', { reason: '2' }))).toStrictEqual(OK);
    expect(await paid()).toStrictEqual([columns('r1', null, { refundedAt: T0 })]);
    clock = T0 + DAY;
    expect(await send(fields(home.householdId, 'one', 'r1', '0', { PAID_AMOUNT: '49.99', PAID_CURRENCY: 'SAR' }))).toStrictEqual(OK);
    const r1 = columns('r1', null, { refundedAt: T0, amount: '49.99', currency: 'SAR', usd: '12.99', country: 'SA', channel: 'lg' });
    expect(await paid()).toStrictEqual([r1]);
    expect(await stateOf(tv)).toMatchObject({ state: 'exempt' });
    // Another household's purchase of a ref this one's refund holds writes nothing to its row.
    expect(await send(fields(home.householdId, 'home', 'r2', '2', { reason: '2' }))).toStrictEqual(OK);
    const other = await seatedHome();
    await start(other.tv, other.home, 'KW');
    expect(await send(fields(other.home.householdId, 'home', 'r2', '0', { PAID_AMOUNT: '9.00', PAID_CURRENCY: 'KWD' }))).toStrictEqual(OK);
    expect(await paid()).toStrictEqual([r1, columns('r2', null, { refundedAt: T0 + DAY })]);
  });
});

describe('a refund (type 2)', () => {
  it('marks the licence refunded: the TV no longer counts it; a second refund keeps the first date; the purchase again adds nothing', async () => {
    const { tv, home } = await seatedHome();
    expect(await send(fields(home.householdId, 'home', 'b3'))).toStrictEqual(OK);
    clock = T0 + DAY;
    expect(await send(fields(home.householdId, 'home', 'b3', '2', { reason: '9' }))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'home', 'b3', T0, T0 + DAY)]);
    expect(await stateOf(tv)).toMatchObject({ state: 'exempt' });
    clock = T0 + 2 * DAY;
    expect(await send(fields(home.householdId, 'home', 'b3', '2', { reason: '1' }))).toStrictEqual(OK);
    expect(await send(fields(home.householdId, 'home', 'b3'))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'home', 'b3', T0, T0 + DAY)]);
  });

  it('written before its purchase, keeps the licence refunded when the purchase comes', async () => {
    const { tv, home } = await seatedHome();
    expect(await send(fields(home.householdId, 'one', 'b4', '2', { reason: '2' }))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'one', 'b4', T0, T0)]);
    clock = T0 + DAY;
    expect(await send(fields(home.householdId, 'one', 'b4'))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'one', 'b4', T0, T0)]);
    expect(await stateOf(tv)).toMatchObject({ state: 'exempt' });
    // A Home too.
    expect(await send(fields(home.householdId, 'home', 'b4H', '2', { reason: '1' }))).toStrictEqual(OK);
    expect(await send(fields(home.householdId, 'home', 'b4H'))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'one', 'b4', T0, T0), row(home.householdId, 'home', 'b4H', T0 + DAY, T0 + DAY)]);
    expect(await stateOf(tv)).toMatchObject({ state: 'exempt' });
  });

  it('of the One an upgrade stands beside takes the Home back: the upgrade alone counts for nothing', async () => {
    const { tv, home } = await seatedHome();
    expect(await send(fields(home.householdId, 'one', 'b5'))).toStrictEqual(OK);
    clock = T0 + DAY;
    expect(await send(fields(home.householdId, 'upgrade', 'b6'))).toStrictEqual(OK);
    expect(await stateOf(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, codeLicence: { kind: 'home' } });
    expect(await send(fields(home.householdId, 'one', 'b5', '2', { reason: '9' }))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'one', 'b5', T0, T0 + DAY), row(home.householdId, 'upgrade', 'b6', T0 + DAY)]);
    const doc = await stateOf(tv);
    expect(doc).toMatchObject({ state: 'exempt' });
    expect(doc.codeLicence).toBeUndefined();
  });
});

describe('other types', () => {
  it('answer OK, change nothing and log only their number, for any household', async () => {
    const { home } = await seatedHome();
    for (const type of ['1', '12', '201', '220']) expect(await send(fields(home.householdId, 'one', `b-${type}`, type)), type).toStrictEqual(OK);
    expect(await send(fields(newHome().householdId, 'nothing-of-ours', 'b-13', '13'))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([]);
    expect(logged).toStrictEqual(['1', '12', '201', '220', '13'].map((type) => `info: licence: paymentwall type ${type} changed nothing`));
  });
});

describe('an unknown household or product', () => {
  it('answers 404 when live, logged by reason only, and writes no licence', async () => {
    const { home } = await seatedHome();
    const stranger = newHome().householdId;
    for (const type of ['0', '2']) {
      expect(await send(fields(stranger, 'home', 'b9', type)), `stranger ${type}`).toStrictEqual(refused(404, 'not_found'));
      expect(await send(fields('not-a-household', 'home', 'b9', type)), `malformed ${type}`).toStrictEqual(refused(404, 'not_found'));
      expect(await send(fields('', 'home', 'b9', type)), `empty ${type}`).toStrictEqual(refused(404, 'not_found'));
      expect(await send(fields(home.householdId, 'LABLO_PASS', 'b9', type)), `product ${type}`).toStrictEqual(refused(404, 'not_found'));
      expect(await send(fields(home.householdId, 'one', 'b9', type)).then((got) => got.status)).toBe(200);
      await raw.query('DELETE FROM "Licence"');
    }
    // The product is read first: neither known reads as the product.
    expect(await send(fields(stranger, 'lablo_home', 'b9'))).toStrictEqual(refused(404, 'not_found'));
    // Neither an unknown product nor a uid that can't be a household id looks for a household.
    const noDb = issuesOnly();
    expect(await send(fields(home.householdId, 'LABLO_PASS', 'b9'), noDb)).toStrictEqual(refused(404, 'not_found'));
    // The ids of the products before decision 20 are no product of ours.
    for (const old of ['LABLO_PASS_1Y', 'LABLO_LIFETIME']) expect(await send(fields(home.householdId, old, 'b9', '0', { REVENUE_PAYMENT: '49.99' }), noDb), old).toStrictEqual(refused(404, 'not_found'));
    expect(await send(fields(`${home.householdId.slice(0, 42)}B`, 'one', 'b9'), noDb)).toStrictEqual(refused(404, 'not_found'));
    expect(await send(fields(`${home.householdId}A`, 'one', 'b9'), noDb)).toStrictEqual(refused(404, 'not_found'));
    const reasons = ['household', 'household', 'household', 'product'];
    expect(logged).toStrictEqual([...reasons, ...reasons, 'product', 'product', 'product', 'product', 'household', 'household'].map((why) => `warn: licence: paymentwall refused (${why})`));
    expect(logged.join('\n')).not.toContain(stranger);
    expect(await licences()).toStrictEqual([]);
  });

  it('answers OK and writes nothing for a test pingback (is_test=1)', async () => {
    const { home } = await seatedHome();
    expect(await send(fields(newHome().householdId, 'home', 't1356510177', '0', { is_test: '1' }))).toStrictEqual(OK);
    expect(await send(fields(home.householdId, 'gold_membership', 't1356510178', '0', { is_test: '1' }))).toStrictEqual(OK);
    expect(await send(fields(newHome().householdId, 'one', 't1356510179', '2', { is_test: '1', reason: '9' }))).toStrictEqual(OK);
    // Only "1" makes it a test.
    expect(await send(fields(newHome().householdId, 'home', 't1356510180', '0', { is_test: 'true' }))).toStrictEqual(refused(404, 'not_found'));
    expect(await licences()).toStrictEqual([]);
    expect(logged).toStrictEqual([
      'info: licence: paymentwall test pingback changed nothing (household)',
      'info: licence: paymentwall test pingback changed nothing (product)',
      'info: licence: paymentwall test pingback changed nothing (household)',
      'warn: licence: paymentwall refused (household)',
    ]);
  });

  it('a test pingback for a real household gives a real licence', async () => {
    const { tv, home } = await seatedHome();
    expect(await send(fields(home.householdId, 'home', 't1356510181', '0', { is_test: '1' }))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'home', 't1356510181')]);
    expect(await stateOf(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
  });
});

describe('a test purchase in production (step 98c1)', () => {
  const CLOSED = 'info: licence: paymentwall test pingback changed nothing (test purchases are closed)';
  /** The deps on Vercel, with `PAYMENTWALL_TEST_UNTIL` as given. */
  const onVercel = (testUntil?: string, changes: Partial<LicenceDeps> = {}): LicenceDeps => deps({ production: true, testUntil, ...changes });
  const test = (values: Record<string, string>): Record<string, string> => ({ ...values, is_test: '1' });

  /** An unpaid website order, and its id: Paymentwall's `uid`. */
  async function unpaidOrder(): Promise<string> {
    const id = `o${randomBytes(16).toString('hex')}`;
    await client.webOrder.create({ data: { id, kind: 'one', codeHash: randomBytes(32).toString('base64url'), createdAt: new Date(T0) } });
    return id;
  }
  const orderOf = (id: string) => client.webOrder.findUniqueOrThrow({ where: { id }, select: { refHash: true, paidAt: true } });

  beforeEach(async () => {
    await raw.query('DELETE FROM "WebOrder"');
  });
  afterAll(async () => {
    await raw.query('DELETE FROM "WebOrder"');
  });

  it('answers OK and gives nothing unless one was opened: no licence, no paid order, no code, nothing read', async () => {
    const { tv, home } = await seatedHome();
    const order = await unpaidOrder();
    expect(await send(test(fields(home.householdId, 'home', 't98c1-1')), onVercel())).toStrictEqual(OK);
    expect(await send(test(fields(order, 'one', 't98c1-2')), onVercel())).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([]);
    expect(await orderOf(order)).toStrictEqual({ refHash: null, paidAt: null });
    expect(await client.voucher.count()).toBe(0);
    expect((await stateOf(tv)).state).not.toBe('licensed');
    // Not even a read: a made-up household's answer is the same.
    const noDb = (): never => {
      throw new Error('the database was read');
    };
    expect(await send(test(fields(newHome().householdId, 'home', 't98c1-3')), onVercel(undefined, { db: noDb }))).toStrictEqual(OK);
    expect(logged).toStrictEqual([CLOSED, CLOSED, CLOSED]);
  });

  it('counts through the day PAYMENTWALL_TEST_UNTIL names (UTC), and not a millisecond after it', async () => {
    const { tv, home } = await seatedHome();
    const order = await unpaidOrder();
    const until = onVercel('2026-12-01');
    clock = Date.UTC(2026, 11, 2);
    expect(await send(test(fields(home.householdId, 'home', 't98c1-4')), until)).toStrictEqual(OK);
    expect(await send(test(fields(order, 'one', 't98c1-5')), until)).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([]);
    expect(await orderOf(order)).toStrictEqual({ refHash: null, paidAt: null });
    expect(logged).toStrictEqual([CLOSED, CLOSED]);
    clock -= 1;
    expect(await send(test(fields(home.householdId, 'home', 't98c1-4')), until)).toStrictEqual(OK);
    expect(await send(test(fields(order, 'one', 't98c1-5')), until)).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'home', 't98c1-4', clock)]);
    expect(await orderOf(order)).toStrictEqual({ refHash: storeRefHash('t98c1-5'), paidAt: new Date(clock) });
    expect(await client.voucher.count()).toBe(1);
    expect(await stateOf(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    expect(logged).toStrictEqual([CLOSED, CLOSED]);
  });

  it('closed, still takes a live purchase, and a test refund of what a test bought while it was open', async () => {
    const { home } = await seatedHome();
    expect(await send(test(fields(home.householdId, 'home', 't98c1-6')), onVercel('2026-12-01'))).toStrictEqual(OK);
    expect(await send(fields(home.householdId, 'one', 'b98c1-1'), onVercel())).toStrictEqual(OK);
    // Only "1" makes it a test.
    expect(await send({ ...fields(home.householdId, 'one', 'b98c1-2'), is_test: '0' }, onVercel())).toStrictEqual(OK);
    clock += DAY;
    expect(await send(test(fields(home.householdId, 'home', 't98c1-6', '2', { reason: '9' })), onVercel('2026-12-01'))).toStrictEqual(OK);
    expect(await licences()).toStrictEqual([row(home.householdId, 'home', 't98c1-6', T0, T0 + DAY), row(home.householdId, 'one', 'b98c1-1'), row(home.householdId, 'one', 'b98c1-2')]);
    expect(logged).toStrictEqual([]);
  });
});

describe('the checks before the database', () => {
  const noDb = (): never => {
    throw new Error('the database was read');
  };

  it('refuses a pingback not signed with the secret (401), without reading the database', async () => {
    const { home } = await seatedHome();
    const values = fields(home.householdId, 'home', 'b10');
    expect(await pingback(signed(values, 'another-test-secret-0000'), deps({ db: noDb }))).toStrictEqual(refused(401, 'unauthorized'));
    // A value changed after signing, and a parameter added.
    const query = new URLSearchParams(signed(values));
    query.set('goodsid', 'LABLO_ONE');
    expect(await pingback(query.toString(), deps({ db: noDb }))).toStrictEqual(refused(401, 'unauthorized'));
    expect(await pingback(`${signed(values)}&is_test=1`, deps({ db: noDb }))).toStrictEqual(refused(401, 'unauthorized'));
    expect(await licences()).toStrictEqual([]);
    expect(logged).toStrictEqual(Array(3).fill('warn: licence: paymentwall refused (signature)'));
  });

  it('refuses a malformed query (400), another version (400) and an oversized one (413), before the env and the database', async () => {
    const { home } = await seatedHome();
    const d = deps({ db: noDb, paymentwall: () => SETUP_UNSET() });
    const values = fields(home.householdId, 'home', 'b11');
    const { sig: _s, ...unsigned } = Object.fromEntries(new URLSearchParams(signed(values)));
    expect(await pingback(new URLSearchParams(unsigned).toString(), d)).toStrictEqual(refused(400, 'bad_request'));
    expect(await pingback(`${signed(values)}&uid=${home.householdId}`, d)).toStrictEqual(refused(400, 'bad_request'));
    expect(await pingback(`${signed(values)}&a.b=1`, d)).toStrictEqual(refused(400, 'bad_request'));
    expect(await pingback(signed({ ...values, sign_version: '2' }), d)).toStrictEqual(refused(400, 'bad_request'));
    expect(await pingback(`${signed(values)}&pad=${'p'.repeat(4096)}`, d)).toStrictEqual(refused(413, 'too_large'));
    expect(await pingback('', d)).toStrictEqual(refused(400, 'bad_request'));
    expect(logged).toStrictEqual(['query', 'query', 'query', 'version', 'size', 'query'].map((why) => `warn: licence: paymentwall refused (${why})`));
  });

  it('on Vercel takes Paymentwall’s range only, before the env and the signature; elsewhere any address', async () => {
    const { home } = await seatedHome();
    const live = deps({ production: true });
    expect(await send(fields(home.householdId, 'one', 'b12'), live, '216.127.71.200')).toStrictEqual(OK);
    expect(await send(fields(home.householdId, 'one', 'b13'), live, '203.0.113.9')).toStrictEqual(refused(401, 'unauthorized'));
    expect(await send(fields(home.householdId, 'one', 'b13'), live, null)).toStrictEqual(refused(401, 'unauthorized'));
    expect(await pingback(signed(fields(home.householdId, 'one', 'b13'), 'another-test-secret-0000'), deps({ production: true, db: noDb, paymentwall: () => SETUP_UNSET() }), '203.0.113.9')).toStrictEqual(refused(401, 'unauthorized'));
    // Vercel's x-forwarded-for holds the one address; its first entry is read.
    expect(await send(fields(home.householdId, 'one', 'b14'), live, '216.127.71.7, 203.0.113.9')).toStrictEqual(OK);
    expect(await send(fields(home.householdId, 'one', 'b15'), live, '203.0.113.9, 216.127.71.7')).toStrictEqual(refused(401, 'unauthorized'));
    expect(await send(fields(home.householdId, 'one', 'b13'), deps(), '203.0.113.9')).toStrictEqual(OK);
    expect((await licences()).map((l) => l.receiptHash)).toStrictEqual(['b12', 'b14', 'b13'].map(storeRefHash));
    expect(logged).toStrictEqual(Array(4).fill('warn: licence: paymentwall refused (source)'));
  });
});

/** Paymentwall's env unset, as `paymentwallSetup` refuses it. */
function SETUP_UNSET(): never {
  throw new LicenceSetupError('Paymentwall needs PAYMENTWALL_PROJECT_KEY and PAYMENTWALL_SECRET_KEY (RELAY step 34)');
}

describe('failures', () => {
  it('answers 503 without CORS while Paymentwall’s env is unset, naming the variables, and writes nothing', async () => {
    const { home } = await seatedHome();
    expect(await send(fields(home.householdId, 'home', 'b16'), deps({ paymentwall: SETUP_UNSET }))).toStrictEqual(refused(503, 'unavailable'));
    expect(await licences()).toStrictEqual([]);
    expect(logged).toStrictEqual(['error: licence: paymentwall failed (LicenceSetupError: Paymentwall needs PAYMENTWALL_PROJECT_KEY and PAYMENTWALL_SECRET_KEY (RELAY step 34))']);
  });

  it('answers 503 when the database fails, logging only the error’s kind', async () => {
    const failing = () => {
      throw Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:5432 for b17'), { code: 'ECONNREFUSED' });
    };
    expect(await send(fields(newHome().householdId, 'home', 'b17'), deps({ db: failing }))).toStrictEqual(refused(503, 'unavailable'));
    expect(logged).toStrictEqual(['error: licence: paymentwall failed (ECONNREFUSED)']);
  });
});

describe('the route', () => {
  const saved = { ...process.env };
  const ENV = { PAYMENTWALL_PROJECT_KEY: SETUP.projectKey, PAYMENTWALL_SECRET_KEY: SECRET };

  beforeEach(() => {
    process.env.DATABASE_URL = url;
    resetServices();
    resetLicenceSetup();
    resetPaymentwallSetup();
  });

  afterEach(() => {
    for (const name of Object.keys(process.env)) if (!(name in saved)) delete process.env[name];
    Object.assign(process.env, saved);
    resetServices();
    resetLicenceSetup();
    resetPaymentwallSetup();
  });

  it('answers GET only', () => {
    expect(Object.keys(pingbackRouteModule).sort()).toStrictEqual(['GET', 'dynamic']);
    expect(pingbackRouteModule.dynamic).toBe('force-dynamic');
  });

  it('reads PAYMENTWALL_TEST_UNTIL for the pingback (step 98c1)', async () => {
    delete process.env.PAYMENTWALL_TEST_UNTIL;
    expect((await licenceDeps()).testUntil).toBeUndefined();
    process.env.PAYMENTWALL_TEST_UNTIL = '2026-12-01';
    expect((await licenceDeps()).testUntil).toBe('2026-12-01');
  });

  it('answers 503 without CORS while the env is unset, naming the variables', async () => {
    for (const name of Object.keys(ENV)) delete process.env[name];
    expect(await answer(pingbackRouteModule.GET(pingbackRequest(signed(fields(newHome().householdId, 'home', 'b18')))))).toStrictEqual(refused(503, 'unavailable'));
    expect(logged).toStrictEqual(['error: licence: paymentwall failed (LicenceSetupError: Paymentwall needs PAYMENTWALL_PROJECT_KEY and PAYMENTWALL_SECRET_KEY (RELAY step 34))']);
  });

  /**
   * "The server keeps only hashes" (ADR-016 §G): a purchase and a refund through the route file,
   * with the process's own setup from the env. Every row of every table and every log line is
   * then searched for both refs, both keys and the signatures, as text, as hex and inside any
   * base64 run.
   */
  it('keeps only the hash of ref, through the process’s setup', async () => {
    Object.assign(process.env, ENV);
    const { tv, home } = await seatedHome();
    const homeRef = 'b2027011012345';
    const oneRef = 'b2027011067890';
    const queries = [signed(fields(home.householdId, 'home', homeRef)), signed(fields(home.householdId, 'one', oneRef, '2', { reason: '9' }))];
    for (const query of queries) expect(await answer(pingbackRouteModule.GET(pingbackRequest(query)))).toStrictEqual(OK);
    expect(await stateOf(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    expect(await client.licence.count({ where: { refundedAt: { not: null } } })).toBe(1);

    const sigs = queries.map((query) => new URLSearchParams(query).get('sig')!);
    const needles = [homeRef, oneRef, SECRET, SETUP.projectKey, ...sigs];
    const parts: string[] = [...logged];
    const tables = await raw.query<{ tablename: string }>(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE '\\_%'`);
    for (const { tablename } of tables.rows) {
      const rows = await raw.query<{ j: unknown }>(`SELECT row_to_json(t) AS j FROM "${tablename}" t`);
      parts.push(JSON.stringify(rows.rows));
    }
    const held = parts.join('\n');
    // The search sees the rows: it finds what they hold, and would find a ref or a key.
    expect(held).toContain(storeRefHash(homeRef));
    expect(held).toContain(storeRefHash(oneRef));
    expect(held).toContain(tokenHash(home.auth)!);
    expect(leaks(`${held}\n${homeRef}`, needles)).toStrictEqual([homeRef]);
    expect(leaks(`${held}\n${Buffer.from(oneRef).toString('base64')}`, needles)).toStrictEqual([oneRef]);
    expect(leaks(`${held}\nkey=${encodeURIComponent(SECRET)}`, needles)).toStrictEqual([SECRET]);
    expect(leaks(`${held}\n${sigs[1]}`, needles)).toStrictEqual([sigs[1]]);
    expect(leaks(held, needles)).toStrictEqual([]);
    expect(logged).toStrictEqual([]);
  });
});

describe('the pushes (step 94f6a)', () => {
  /** Deps whose `later` holds each task until `drain` (after the answer) and whose push keeps the events. */
  function pushing(changes: Partial<LicenceDeps> = {}) {
    const events: PaymentEvent[] = [];
    const tasks: (() => Promise<void>)[] = [];
    const d = deps({
      later: (task) => {
        tasks.push(task);
      },
      alerts: {
        push: (event) => {
          events.push(event);
          return Promise.resolve();
        },
      },
      ...changes,
    });
    const drain = async (): Promise<PaymentEvent[]> => {
      while (tasks.length > 0) await tasks.shift()!();
      return events;
    };
    return { d, events, tasks, drain };
  }
  const LG = { channel: 'lg', country: null, amount: null, currency: null, test: false } as const;

  it('pushes a purchase’s sale after the answer, once: a resend pushes nothing', async () => {
    const { home } = await seatedHome();
    const { d, events, tasks, drain } = pushing();
    expect(await send(fields(home.householdId, 'home', 'p1'), d)).toStrictEqual(OK);
    // The answer went before the push: it waits in `later`.
    expect(tasks).toHaveLength(1);
    expect(events).toStrictEqual([]);
    expect(await drain()).toStrictEqual([{ kind: 'sale', product: 'home', ...LG, usd: '24.99' }]);
    expect(await send(fields(home.householdId, 'home', 'p1'), d)).toStrictEqual(OK);
    expect(tasks).toHaveLength(0);
  });

  it('pushes a refund once (a second refund keeps the first date and pushes nothing); a purchase its refund came before pushes no sale', async () => {
    const { home } = await seatedHome();
    const { d, drain } = pushing();
    expect(await send(fields(home.householdId, 'home', 'p2'), d)).toStrictEqual(OK);
    clock = T0 + DAY;
    expect(await send(fields(home.householdId, 'home', 'p2', '2', { reason: '9' }), d)).toStrictEqual(OK);
    clock = T0 + 2 * DAY;
    expect(await send(fields(home.householdId, 'home', 'p2', '2', { reason: '1' }), d)).toStrictEqual(OK);
    expect(await send(fields(home.householdId, 'one', 'p3', '2', { reason: '2' }), d)).toStrictEqual(OK);
    expect(await send(fields(home.householdId, 'one', 'p3'), d)).toStrictEqual(OK);
    expect(await drain()).toStrictEqual([
      { kind: 'sale', product: 'home', ...LG, usd: '24.99' },
      { kind: 'refund', product: 'home', ...LG, usd: '24.99' },
      // Refunded before its purchase came: nothing is known of it but its product.
      { kind: 'refund', product: 'one', channel: null, country: null, amount: null, currency: null, usd: null, test: false },
    ]);
  });

  it('says a test pingback’s sale is a test; a ref another household holds pushes nothing', async () => {
    const one = await seatedHome();
    const two = await seatedHome();
    const { d, drain } = pushing();
    expect(await send(fields(one.home.householdId, 'one', 'p4', '0', { is_test: '1' }), d)).toStrictEqual(OK);
    expect(await send(fields(two.home.householdId, 'one', 'p4'), d)).toStrictEqual(OK);
    expect(await drain()).toStrictEqual([{ kind: 'sale', product: 'one', ...LG, usd: '12.99', test: true }]);
  });

  it('pushes a payment kept as an issue once, by its kind and store: blocked, under its floor', async () => {
    const { home } = await seatedHome();
    const { d, drain } = pushing();
    await client.household.update({ where: { id: home.householdId }, data: { frozenAt: new Date(T0) } });
    expect(await send(fields(home.householdId, 'one', 'p5'), d)).toStrictEqual(OK);
    expect(await send(fields(home.householdId, 'one', 'p5'), d)).toStrictEqual(OK);
    await client.household.update({ where: { id: home.householdId }, data: { frozenAt: null } });
    expect(await send(unpaid(fields(home.householdId, 'one', 'p6')), d)).toStrictEqual(refused(400, 'bad_request'));
    expect(await send(unpaid(fields(home.householdId, 'one', 'p6')), d)).toStrictEqual(refused(400, 'bad_request'));
    expect(await drain()).toStrictEqual([
      { kind: 'issue', issue: 'blocked', store: 'paymentwall' },
      { kind: 'issue', issue: 'under_floor', store: 'paymentwall' },
    ]);
  });

  it('pushes nothing without `later` (the routes’ `after()`) or without a push set up', async () => {
    const { home } = await seatedHome();
    const noLater = pushing({ later: undefined });
    expect(await send(fields(home.householdId, 'one', 'p7'), noLater.d)).toStrictEqual(OK);
    expect(noLater.events).toStrictEqual([]);
    const noPush = pushing({ alerts: undefined });
    expect(await send(fields(home.householdId, 'one', 'p8'), noPush.d)).toStrictEqual(OK);
    expect(noPush.tasks).toHaveLength(0);
    expect(await licences()).toHaveLength(2);
  });
});
