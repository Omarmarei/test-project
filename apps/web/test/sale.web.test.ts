import { createHash, randomBytes } from 'node:crypto';
import type { HouseholdKeys, LicenceKeys } from '@lablo/crypto';
import { householdKeys, licenceKeys, sealSeatLabel, signKeyPairFromSeed, toBase64Url, verifyLicenceToken } from '@lablo/crypto';
import type { LicenceTokenDoc } from '@lablo/protocol';
import { licenceTokenDocSchema, licenceTokenResponseSchema } from '@lablo/protocol';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { leaks } from '../../../e2e/no-plaintext';
import { DEV_SEAL_ID, devOpened } from './admin-seal-dev';
import * as orderRouteModule from '../src/app/v1/licence/order/route';
import * as stateRouteModule from '../src/app/v1/licence/order/[id]/route';
import type { PrismaClient } from '../src/generated/prisma/client';
import { createDb } from '../src/server/db';
import type { LicenceDeps } from '../src/server/licence';
import { checkLicence, createHousehold, joinHousehold, licenceRoute, PAYMENT_START_MS, paymentwallPingback, purchaseLicence, redeemLicence, startPayment, voucherHash, voucherReceiptHash } from '../src/server/licence';
import { LicenceSetupError } from '../src/server/licence-setup';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import { resetServices } from '../src/server/services';
import type { PriceBookDeps } from '../src/server/price-book';
import { homeSaleOn, PRICE_BOOK_CACHE_MS, priceBook, resetPriceBook } from '../src/server/price-book';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import type { SaleDeps, SalePrices } from '../src/server/sale';
import { createOrder, ORDER_BODY_MAX_BYTES, ORDER_UNPAID_KEPT_MS, orderState, qrHousehold, qrReadAllowed, SALE_LIMITS, resetSalePrices, saleModel, saleRoute, salePricesFrom } from '../src/server/sale';
import type { PaymentwallSetup } from '../src/server/stores/paymentwall';
import { resetPaymentwallSetup, widgetSignature } from '../src/server/stores/paymentwall';
import { storeRefHash } from '../src/server/stores/products';
import { AGREED_NOW } from './web-db';

/**
 * The website's sale against a real Postgres (RELAY step 78w2, ADR-016 §F): `POST /v1/licence/order`
 * makes an order and its code (kept as its hash), `GET /v1/licence/order/<id>` answers its state,
 * and Paymentwall's pingback for an order's `uid` writes the code's voucher (type 0) or closes it
 * and every licence it gave (type 2). The code then redeems on a TV as any voucher.
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const T0 = Date.UTC(2026, 11, 3, 9, 0, 0);
const DAY = 86_400_000;
let clock: number;
let limiter: MemoryRateLimiter;
let logged: string[];

const PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(9));
const SIGNER = { publicKey: toBase64Url(PAIR.publicKey), secretKey: PAIR.secretKey };
const SECRET = 'test-pingback-secret-78w2';
const SETUP: PaymentwallSetup = { projectKey: 'test-project-key-78w2', secretKey: SECRET };
const PAYMENTWALL = '216.127.71.40';
const PRICES = salePricesFrom({ LABLO_WEB_PRICES: JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99' }, SA: { currency: 'SAR', one: '49.00', home: '94.00' }, AE: { currency: 'AED', home: '92.00' } }) });

const noSamsung = (): never => {
  throw new Error('no Samsung purchase here');
};

function licenceDeps(changes: Partial<LicenceDeps> = {}): LicenceDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, signer: SIGNER, policy: null, production: false, samsung: noSamsung, paymentwall: () => SETUP, ...changes };
}

/** An order given without an address never asks for the mail setup (step 87b1; its own tests are in buyer-code-mail.web.test.ts). */
const noMail = (): never => {
  throw new Error('no mail setup here');
};

function saleDeps(changes: Partial<SaleDeps> = {}): SaleDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, random: (n) => new Uint8Array(randomBytes(n)), prices: () => PRICES, offer: () => Promise.resolve(undefined), paymentwall: () => SETUP, mail: noMail, ...changes };
}

let addresses = 0;
function orderRequest(body: unknown, country: string | null = null, address?: string): Request {
  addresses += 1;
  const headers: Record<string, string> = { 'x-forwarded-for': address ?? `198.51.100.${addresses % 250}`, 'content-type': 'application/json' };
  if (country !== null) headers['x-vercel-ip-country'] = country;
  return new Request('https://lablo.example/v1/licence/order', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify({ terms: TERMS_VERSION, ...(body as object) }) });
}

function stateRequest(id: string, address?: string): Request {
  addresses += 1;
  return new Request(`https://lablo.example/v1/licence/order/${id}`, { method: 'GET', headers: { 'x-forwarded-for': address ?? `198.51.100.${addresses % 250}` } });
}

interface Made {
  readonly order: string;
  readonly code: string;
  readonly amount: string;
  readonly currency: string;
  readonly widget: string;
}

/** An order through `saleRoute`, as the route file runs it. */
async function order(body: unknown = { product: 'home', lang: 'en' }, country: string | null = 'US', d: SaleDeps = saleDeps()): Promise<Response> {
  return saleRoute('order', (got) => createOrder(got, orderRequest(body, country)), () => d);
}

async function made(body: unknown = { product: 'home', lang: 'en' }, country: string | null = 'US'): Promise<Made> {
  const response = await order(body, country);
  expect(response.status).toBe(201);
  return (await response.json()) as Made;
}

async function stateOf(id: string, d: SaleDeps = saleDeps()): Promise<{ status: number; body: unknown }> {
  const response = await saleRoute('state', (got) => orderState(got, stateRequest(id), id), () => d);
  return { status: response.status, body: await response.json() };
}

/** The pingback's fields for an order, as Paymentwall sends a one-time product's (the upgrade: a TV's, never a website order's). */
const PRODUCT_IDS = { one: 'LABLO_ONE', home: 'LABLO_HOME', upgrade: 'LABLO_HOME_UPGRADE' } as const;
const PAID = { one: '12.99', home: '24.99', upgrade: '12.00' } as const;
const fields = (uid: string, product: 'one' | 'home' | 'upgrade', ref: string, type = '0', extra: Record<string, string> = {}): Record<string, string> => ({
  uid,
  goodsid: PRODUCT_IDS[product],
  slength: '',
  speriod: '',
  type,
  ref,
  sign_version: '3',
  ...(type === '0' ? { REVENUE_PAYMENT: PAID[product] } : {}),
  ...extra,
});

function signed(values: Record<string, string>, secret = SECRET): string {
  const base = Object.keys(values)
    .sort()
    .map((name) => `${name}=${values[name]}`)
    .join('');
  return new URLSearchParams({ ...values, sig: createHash('sha256').update(base + secret, 'utf8').digest('hex') }).toString();
}

async function send(values: Record<string, string>, d: LicenceDeps = licenceDeps()): Promise<{ status: number; body: string }> {
  const request = new Request(`https://lablo.example/v1/licence/paymentwall?${signed(values)}`, { method: 'GET', headers: { 'x-forwarded-for': PAYMENTWALL } });
  const response = await licenceRoute('paymentwall', (got) => paymentwallPingback(got, request), () => d, {});
  return { status: response.status, body: await response.text() };
}
const OK = { status: 200, body: 'OK' };
const notFound = { status: 404, body: JSON.stringify({ error: 'not_found' }) };

const newTv = (): LicenceKeys => licenceKeys(new Uint8Array(randomBytes(32)));
const APP = { platform: 'webos', appVersion: '1.1.0' };
let tvAddresses = 0;
/** A TV's request, from `country` (the geo header) when given. */
function tvPost(path: string, body: unknown, country: string | null = null): Request {
  tvAddresses += 1;
  const headers: Record<string, string> = { 'x-forwarded-for': `203.0.113.${tvAddresses % 250}`, 'content-type': 'application/json' };
  if (country !== null) headers['x-vercel-ip-country'] = country;
  return new Request(`https://lablo.example/v1/licence/${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
}

async function redeemAnswer(tv: LicenceKeys, code: string, country: string | null = 'US'): Promise<Response> {
  return redeemLicence(licenceDeps(), tvPost('redeem', { tvId: tv.tvId, secret: tv.secret, ...APP, code }, country));
}

async function redeem(tv: LicenceKeys, code: string, country: string | null = 'US'): Promise<number> {
  return (await redeemAnswer(tv, code, country)).status;
}

async function tvState(tv: LicenceKeys): Promise<LicenceTokenDoc> {
  const response = await checkLicence(licenceDeps(), tvPost('check', { tvId: tv.tvId, secret: tv.secret, ...APP }));
  expect(response.status).toBe(200);
  const token = licenceTokenResponseSchema.parse(await response.json());
  expect(verifyLicenceToken(token, [SIGNER.publicKey])).toBe(true);
  return licenceTokenDocSchema.parse(JSON.parse(token.doc));
}

/** A TV's check from `country`: where the server then knows it is (step 98c2: a QR sells at that country's price). */
async function checkedIn(tv: LicenceKeys, country: string | null): Promise<void> {
  expect((await checkLicence(licenceDeps(), tvPost('check', { tvId: tv.tvId, secret: tv.secret, ...APP }, country))).status).toBe(200);
}

/** A household with one TV, whose last check came from `country`. */
async function seatedHome(country: string | null = 'US'): Promise<{ tv: LicenceKeys; home: HouseholdKeys }> {
  const tv = newTv();
  const home = householdKeys(new Uint8Array(randomBytes(32)));
  const response = await createHousehold(licenceDeps(), tvPost('household', { tvId: tv.tvId, secret: tv.secret, ...APP, householdId: home.householdId, auth: home.auth, label: sealSeatLabel('Living room', home.labelKey) }));
  expect(response.status).toBe(200);
  if (country !== null) await checkedIn(tv, country);
  return { tv, home };
}

const orderRow = (id: string) => client.webOrder.findUnique({ where: { id } });

async function wipe(): Promise<void> {
  for (const table of ['WebOrder', 'Licence', 'Seat', 'PaymentStart', 'Household', 'Voucher', 'Trial']) await raw.query(`DELETE FROM "${table}"`);
  await raw.query(`DELETE FROM "PaymentIssue" WHERE "kind" = 'paid_twice'`);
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
  logged = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      logged.push(`${method}: ${args.map(String).join(' ')}`);
    });
  }
});

afterEach(() => vi.restoreAllMocks());

describe('an order (POST /v1/licence/order)', () => {
  it('is taken from our own pages only, before anything is counted or written (step 98d1)', async () => {
    const other = orderRequest({ product: 'home', lang: 'en' }, 'US');
    other.headers.set('sec-fetch-site', 'cross-site');
    const refusing = saleDeps({
      limiter: {
        limit: () => Promise.reject(new Error('asked')),
        ping: () => Promise.resolve(),
      },
    });
    const refused = await createOrder(refusing, other);
    expect([refused.status, await refused.json()]).toStrictEqual([403, { error: 'other_site' }]);
    const own = orderRequest({ product: 'home', lang: 'en' }, 'US');
    own.headers.set('sec-fetch-site', 'same-origin');
    expect((await createOrder(saleDeps(), own)).status).toBe(201);
  });

  it('makes an order and its code, kept as its hash, and answers the signed widget URL', async () => {
    const response = await order({ product: 'home', lang: 'en' });
    expect(response.status).toBe(201);
    expect(response.headers.get('cache-control')).toBe('no-store');
    // Same origin only: our own page calls it.
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
    const answer = (await response.json()) as Made;
    expect(Object.keys(answer).sort()).toStrictEqual(['amount', 'code', 'currency', 'order', 'widget']);
    expect(answer.order).toMatch(/^o[0-9a-f]{32}$/);
    expect(answer.code).toMatch(/^[0-9A-HJKMNP-TV-Z]{12}$/);
    expect(answer).toMatchObject({ amount: '24.99', currency: 'USD' });

    const widget = new URL(answer.widget);
    expect(`${widget.origin}${widget.pathname}`).toBe('https://api.paymentwall.com/api/subscription');
    const params = new Map(widget.searchParams);
    expect(Object.fromEntries(params)).toMatchObject({
      key: SETUP.projectKey,
      uid: answer.order,
      widget: 'pw',
      ag_external_id: 'LABLO_HOME',
      ag_name: 'Lablo: Home licence, for up to 5 TVs',
      ag_type: 'fixed',
      amount: '24.99',
      currencyCode: 'USD',
      lang: 'en',
      ts: String(T0 / 1000),
      'history[registration_date]': String(T0 / 1000),
      success_url: `https://lablo.example/buy?order=${answer.order}&lang=en`,
      sign_version: '3',
    });
    expect([...params.keys()].some((name) => /mail|name$|phone|address/i.test(name) && name !== 'ag_name')).toBe(false);
    const sign = params.get('sign')!;
    params.delete('sign');
    expect(sign).toBe(widgetSignature(params, SECRET));

    const row = await orderRow(answer.order);
    expect(row).toStrictEqual({ id: answer.order, kind: 'home', codeHash: voucherHash(answer.code), refHash: null, createdAt: new Date(T0), paidAt: null, refundedAt: null, lockedTo: 'US', adminSealedCode: expect.any(String), adminSealKeyId: DEV_SEAL_ID, amount: '24.99', currency: 'USD', usd: null, country: 'US', termsVersion: TERMS_VERSION, agreedAt: new Date(T0), region: null });
    // Step 94d1: the code sealed for the admin panel, here with the dev key (the test database is local).
    expect(devOpened(row!.adminSealedCode)).toBe(answer.code);
    // No voucher until the payment: the code is unknown to a TV.
    expect(await client.voucher.count()).toBe(0);
    expect(await redeem(newTv(), answer.code)).toBe(404);
    expect(logged).toStrictEqual([]);
  });

  it('prices by the buyer’s country, and names the product in the page’s language', async () => {
    const sa = await made({ product: 'one', lang: 'ar' }, 'SA');
    expect(sa).toMatchObject({ amount: '49.00', currency: 'SAR' });
    const params = new URL(sa.widget).searchParams;
    expect(params.get('ag_external_id')).toBe('LABLO_ONE');
    expect(params.get('lang')).toBe('ar');
    expect(params.get('ag_name')).toBe('لابلو: ترخيص لتلفاز واحد');
    expect((await orderRow(sa.order))?.kind).toBe('one');
    expect(await made({ product: 'one', lang: 'en' }, 'US')).toMatchObject({ amount: '12.99', currency: 'USD' });
    const home = await made({ product: 'home', lang: 'ar' }, 'SA');
    expect(home).toMatchObject({ amount: '94.00', currency: 'SAR' });
    expect(new URL(home.widget).searchParams.get('ag_name')).toBe('لابلو: ترخيص لكل أجهزة التلفاز، حتى 5');
    expect((await orderRow(home.order))?.kind).toBe('home');
    expect(await made({ product: 'home', lang: 'en' }, 'AE')).toMatchObject({ amount: '92.00', currency: 'AED' });
  });

  it('answers 404 while the sale is off, and for a product with no price in the buyer’s country, writing nothing', async () => {
    expect((await order({ product: 'home', lang: 'en' }, 'US', saleDeps({ prices: () => null }))).status).toBe(404);
    // The UAE's entry sells the Home only.
    expect((await order({ product: 'one', lang: 'en' }, 'AE')).status).toBe(404);
    const onlySaudi = salePricesFrom({ LABLO_WEB_PRICES: JSON.stringify({ SA: { currency: 'SAR', one: '49.00' } }) });
    for (const country of ['US', null]) expect((await order({ product: 'one', lang: 'en' }, country, saleDeps({ prices: () => onlySaudi }))).status, String(country)).toBe(404);
    expect(await client.webOrder.count()).toBe(0);
  });

  it('refuses an order from a country where Lablo isn’t offered (403), writing nothing, and takes one from a country on the list', async () => {
    const only = saleDeps({ offer: () => Promise.resolve({ countries: ['US', 'AE'] }) });
    const refused = await order({ product: 'home', lang: 'en' }, 'SA', only);
    expect([refused.status, await refused.json()]).toStrictEqual([403, { error: 'not_offered' }]);
    expect(await client.webOrder.count()).toBe(0);
    expect((await order({ product: 'home', lang: 'en' }, 'AE', only)).status).toBe(201);
  });

  it('refuses a body that isn’t a product and a language, with an address and a gift tick at most (400), or too large (413)', async () => {
    // The website sells a One or a Home: never the upgrade, nor the old pass or lifetime.
    for (const product of ['lock', 'upgrade', 'pass', 'lifetime']) expect((await order({ product, lang: 'en' })).status, product).toBe(400);
    for (const body of [{ product: 'one', lang: 'en', name: 'A buyer' }, { product: 'one', lang: 'en', email: 'not an address' }, { product: 'one', lang: 'en', gift: true }, 'not json', ''])
      expect((await order(body)).status, JSON.stringify(body)).toBe(400);
    // Step 87b1: the longest address and the gift tick fit under the cap.
    expect(new TextEncoder().encode(JSON.stringify({ product: 'home', lang: 'en', email: `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(61)}`, gift: false })).length).toBeLessThan(ORDER_BODY_MAX_BYTES);
    expect((await order(JSON.stringify({ product: 'one', lang: 'en', pad: 'x'.repeat(ORDER_BODY_MAX_BYTES) }))).status).toBe(413);
    expect(await client.webOrder.count()).toBe(0);
  });

  it('answers 503 when the prices are malformed or Paymentwall’s keys are unset, naming only the variables', async () => {
    const malformed = (): SalePrices | null => salePricesFrom({ LABLO_WEB_PRICES: '{"US": {"currency": "USD"}}' });
    expect((await order(undefined, 'US', saleDeps({ prices: malformed }))).status).toBe(503);
    const unset = (): never => {
      throw new LicenceSetupError('Paymentwall needs PAYMENTWALL_PROJECT_KEY and PAYMENTWALL_SECRET_KEY (RELAY step 34)');
    };
    const refused = await order(undefined, 'US', saleDeps({ paymentwall: unset }));
    expect([refused.status, refused.headers.get('access-control-allow-origin'), refused.headers.get('cache-control')]).toStrictEqual([503, null, 'no-store']);
    expect(logged).toHaveLength(2);
    expect(logged[0]).toMatch(/^error: sale: order failed \(LicenceSetupError: .*LABLO_WEB_PRICES/);
    expect(logged[1]).toBe('error: sale: order failed (LicenceSetupError: Paymentwall needs PAYMENTWALL_PROJECT_KEY and PAYMENTWALL_SECRET_KEY (RELAY step 34))');
    expect(await client.webOrder.count()).toBe(0);
  });

  it('answers 503 for prices with a key other than one, home, upgrade and lock: the old pass and lifetime', async () => {
    for (const key of ['pass', 'lifetime', 'locked']) {
      const prices = (): SalePrices | null => salePricesFrom({ LABLO_WEB_PRICES: JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99', [key]: '12.00' } }) });
      expect((await order({ product: 'one', lang: 'en' }, 'US', saleDeps({ prices }))).status, key).toBe(503);
    }
    expect(logged).toStrictEqual(Array<string>(3).fill('error: sale: order failed (LicenceSetupError: LABLO_WEB_PRICES has the entry for US with a key other than currency, one, home, upgrade and lock)'));
    // A country's entry too: the old keys alone.
    const prices = (): SalePrices | null => salePricesFrom({ LABLO_WEB_PRICES: JSON.stringify({ US: { currency: 'USD', one: '12.99' }, SA: { currency: 'SAR', pass: '75.00', lifetime: '185.00' } }) });
    expect((await order({ product: 'one', lang: 'en' }, 'US', saleDeps({ prices }))).status).toBe(503);
    expect(logged.slice(3)).toStrictEqual(['error: sale: order failed (LicenceSetupError: LABLO_WEB_PRICES has the entry for SA with a key other than currency, one, home, upgrade and lock)']);
    expect(await client.webOrder.count()).toBe(0);
  });

  it('takes an upgrade’s price beside a One or a Home, and sells it to no code (step 90c1 sells it to a TV’s QR)', async () => {
    const prices = (): SalePrices | null => salePricesFrom({ LABLO_WEB_PRICES: JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99', upgrade: '12.00' }, SA: { currency: 'SAR', home: '94.00', upgrade: '45.00' } }) });
    expect((await order({ product: 'upgrade', lang: 'en' }, 'US', saleDeps({ prices }))).status).toBe(400);
    const sa = await order({ product: 'home', lang: 'en' }, 'SA', saleDeps({ prices }));
    expect([sa.status, await sa.json()]).toMatchObject([201, { amount: '94.00', currency: 'SAR' }]);
    expect((await order({ product: 'one', lang: 'en' }, 'SA', saleDeps({ prices }))).status).toBe(404);
    expect(logged).toStrictEqual([]);
    expect(await client.webOrder.count()).toBe(1);
  });

  it('limits each address to 30 orders an hour', async () => {
    const address = '198.51.100.250';
    const once = () => saleRoute('order', (got) => createOrder(got, orderRequest({ product: 'one', lang: 'en' }, 'US', address)), () => saleDeps());
    const home = (await seatedHome('US')).home.householdId;
    const forTv = () => saleRoute('order', (got) => createOrder(got, orderRequest({ product: 'one', lang: 'en', household: home }, 'US', address)), () => saleDeps());
    for (let i = 0; i < 30; i++) expect((await forTv()).status).toBe(201);
    const refused = await once();
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(Number(refused.headers.get('retry-after'))).toBeLessThanOrEqual(3600);
    expect(await client.webOrder.count()).toBe(0);
    clock += 3_600_000;
    expect((await once()).status).toBe(201);
  });

  it('limits each address to 10 codes in a day, one a order, with nothing written past them; a TV’s QR isn’t counted', async () => {
    const address = '198.51.100.251';
    const ask = (body: unknown) => saleRoute('order', (got) => createOrder(got, orderRequest(body, 'US', address)), () => saleDeps());
    const once = () => ask({ product: 'one', lang: 'en' });
    for (let i = 0; i < 10; i++) expect((await once()).status, String(i)).toBe(201);
    const refused = await once();
    expect(refused.status).toBe(429);
    // Longer than the hour's limit asks to wait: how the page tells the two apart (buy/flow.ts).
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(3600);
    expect(await client.webOrder.count()).toBe(10);
    // An order is one code: no field asks for more.
    for (const more of [{ count: 2 }, { quantity: 2 }]) expect((await ask({ product: 'one', lang: 'en', ...more })).status).toBe(400);
    expect((await ask({ product: 'one', lang: 'en', household: (await seatedHome('US')).home.householdId })).status).toBe(201);
    // Another address isn't counted with it, and the day ends.
    expect((await order({ product: 'one', lang: 'en' }, 'US')).status).toBe(201);
    clock += 86_400_000;
    expect((await once()).status).toBe(201);
  });

  it('makes another id and code when the random bytes repeat an order’s', async () => {
    const bytes = (n: number, fill: number): Uint8Array => new Uint8Array(n).fill(fill);
    let calls = 0;
    // The first order takes 1s; the second's first try repeats them, its second takes 2s.
    const random = (n: number): Uint8Array => bytes(n, calls++ < 4 ? 1 : 2);
    const firstResponse = await saleRoute('order', (got) => createOrder(got, orderRequest({ product: 'one', lang: 'en' }, 'US')), () => saleDeps({ random }));
    expect(firstResponse.status).toBe(201);
    const first = (await firstResponse.json()) as Made;
    expect(first.order).toBe(`o${'01'.repeat(16)}`);
    const second = await saleRoute('order', (got) => createOrder(got, orderRequest({ product: 'one', lang: 'en' }, 'US')), () => saleDeps({ random }));
    expect(second.status).toBe(201);
    expect(((await second.json()) as Made).order).toBe(`o${'02'.repeat(16)}`);
  });

  it('sweeps orders never paid after 30 days, and keeps paid, refunded and newer ones', async () => {
    const old = await made();
    const paid = await made();
    const refunded = await made();
    expect((await send(fields(paid.order, 'home','b-paid'))).status).toBe(200);
    expect((await send(fields(refunded.order, 'home','b-refunded', '2'))).status).toBe(200);
    clock = T0 + DAY;
    const newer = await made();
    clock = T0 + ORDER_UNPAID_KEPT_MS;
    // Exactly 30 days old: still kept.
    await made();
    expect(await orderRow(old.order)).not.toBeNull();
    clock = T0 + ORDER_UNPAID_KEPT_MS + 1;
    await made();
    expect(await orderRow(old.order)).toBeNull();
    for (const kept of [paid, refunded, newer]) expect(await orderRow(kept.order), kept.order).not.toBeNull();
  });
});

describe('a TV’s QR (POST /v1/licence/order with a household, step 78w4a)', () => {
  /** A household with one TV seated, as the TV's create run makes it before the QR shows. */
  const written = async () => [await client.webOrder.count(), await client.voucher.count(), await client.licence.count()];

  it('answers the widget for the household, its uid the LG’s hex form, and writes nothing', async () => {
    const { home } = await seatedHome();
    const response = await order({ product: 'home', lang: 'en', household: home.householdId });
    expect(response.status).toBe(201);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
    const answer = (await response.json()) as { amount: string; currency: string; widget: string };
    expect(Object.keys(answer).sort()).toStrictEqual(['amount', 'currency', 'widget']);
    expect(answer).toMatchObject({ amount: '24.99', currency: 'USD' });

    const widget = new URL(answer.widget);
    expect(`${widget.origin}${widget.pathname}`).toBe('https://api.paymentwall.com/api/subscription');
    const params = new Map(widget.searchParams);
    const hex = Buffer.from(home.householdId, 'base64url').toString('hex');
    expect(hex).toMatch(/^[0-9a-f]{64}$/);
    expect(Object.fromEntries(params)).toStrictEqual({
      key: SETUP.projectKey,
      uid: hex,
      widget: 'pw',
      ps: 'all',
      ag_external_id: 'LABLO_HOME',
      ag_name: 'Lablo: Home licence, for up to 5 TVs',
      ag_type: 'fixed',
      amount: '24.99',
      currencyCode: 'USD',
      lang: 'en',
      'history[registration_date]': String(T0 / 1000),
      ts: String(T0 / 1000),
      success_url: `https://lablo.example/buy?h=${home.householdId}&paid=1&lang=en`,
      sign_version: '3',
      sign: params.get('sign'),
    });
    const sign = params.get('sign')!;
    params.delete('sign');
    expect(sign).toBe(widgetSignature(params, SECRET));
    // Nothing written: no order, no code, no licence before the payment.
    expect(await written()).toStrictEqual([0, 0, 0]);
    expect(logged).toStrictEqual([]);
  });

  it('prices by the country its TVs are in, whatever the phone’s (step 98c2): the payment start’s, else the one of the TV that checked last; not known: no price', async () => {
    const { tv, home } = await seatedHome(null);
    const price = async (phone: string | null): Promise<string> => {
      const response = await order({ product: 'home', lang: 'en', household: home.householdId }, phone);
      if (response.status !== 201) return String(response.status);
      const answer = (await response.json()) as { amount: string; currency: string };
      return `${answer.amount} ${answer.currency}`;
    };
    const country = async (): Promise<string | null> => (await qrHousehold(() => client, home.householdId, () => clock))!.country;
    // Not known: nothing is sold, even to a phone in Saudi Arabia.
    expect([await price('SA'), await country()]).toStrictEqual(['404', null]);
    await checkedIn(tv, 'SA');
    expect([await price('AE'), await price(null), await country()]).toStrictEqual(['94.00 SAR', '94.00 SAR', 'SA']);
    // A second TV, in the Emirates, checks later; then the first one again. A third whose country isn't known, the last to check, says nothing.
    const other = await joined(home);
    const third = await joined(home);
    clock += 1000;
    await checkedIn(other, 'AE');
    expect([await price('SA'), await country()]).toStrictEqual(['92.00 AED', 'AE']);
    clock += 1000;
    await checkedIn(tv, 'SA');
    clock += 1000;
    await checkedIn(third, null);
    expect(await country()).toBe('SA');
    // The TV about to pay says where it is, for as long as its start counts.
    await client.paymentStart.create({ data: { householdId: home.householdId, tvIdHash: other.tvIdHash, createdAt: new Date(clock), country: 'AE' } });
    expect([await price('SA'), await country()]).toStrictEqual(['92.00 AED', 'AE']);
    clock += PAYMENT_START_MS - 1;
    expect(await country()).toBe('AE');
    clock += 1;
    // The page first: an order writes its country on the start.
    expect([await country(), await price('AE')]).toStrictEqual(['SA', '94.00 SAR']);
    // Another household's TVs count for nothing.
    await seatedHome('AE');
    expect(await country()).toBe('SA');
  });

  it('names the product in the page’s language, as an order', async () => {
    const { home } = await seatedHome('SA');
    const response = await order({ product: 'one', lang: 'ar', household: home.householdId }, 'SA');
    expect(response.status).toBe(201);
    const answer = (await response.json()) as { amount: string; currency: string; widget: string };
    expect(answer).toMatchObject({ amount: '49.00', currency: 'SAR' });
    const params = new URL(answer.widget).searchParams;
    expect([params.get('ag_external_id'), params.get('lang'), params.get('currencyCode'), params.get('amount')]).toStrictEqual(['LABLO_ONE', 'ar', 'SAR', '49.00']);
    expect(params.get('ag_name')).toBe('لابلو: ترخيص لتلفاز واحد');
    expect(params.get('success_url')).toBe(`https://lablo.example/buy?h=${home.householdId}&paid=1&lang=ar`);
  });

  it('sells at Egypt’s price to the QR of a TV in Egypt, and no code at all to Egypt (decision 20’s Q7, step 90b4)', async () => {
    const { home } = await seatedHome('EG');
    const prices = (): SalePrices | null => salePricesFrom({ LABLO_WEB_PRICES: JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99' }, EG: { currency: 'EGP', one: '299.00', home: '499.00' } }) });
    for (const product of ['one', 'home'] as const) {
      const response = await order({ product, lang: 'ar', household: home.householdId }, 'EG', saleDeps({ prices }));
      expect(response.status, product).toBe(201);
      expect(await response.json(), product).toMatchObject({ amount: product === 'one' ? '299.00' : '499.00', currency: 'EGP' });
      // An Egyptian code: none.
      expect((await order({ product, lang: 'ar' }, 'EG', saleDeps({ prices }))).status, product).toBe(404);
    }
    // The QR of a TV elsewhere, read by a phone in Egypt: that TV's country's price (step 98c2).
    const abroad = await order({ product: 'home', lang: 'en', household: (await seatedHome('US')).home.householdId }, 'EG', saleDeps({ prices }));
    expect([abroad.status, await abroad.json()]).toMatchObject([201, { amount: '24.99', currency: 'USD' }]);
    // An American buyer's code still sells.
    const american = await order({ product: 'one', lang: 'en' }, 'US', saleDeps({ prices }));
    expect([american.status, await american.json()]).toMatchObject([201, { amount: '12.99', currency: 'USD' }]);
    expect(await client.webOrder.count()).toBe(1);
  });

  it('answers 403 `not_offered` for a household whose TVs are where Lablo isn’t offered, whatever the phone’s country', async () => {
    const only = saleDeps({ offer: () => Promise.resolve({ countries: ['US'] }) });
    const { home } = await seatedHome('SA');
    const refused = await order({ product: 'home', lang: 'en', household: home.householdId }, 'US', only);
    expect([refused.status, await refused.json()]).toStrictEqual([403, { error: 'not_offered' }]);
    expect(await written()).toStrictEqual([0, 0, 0]);
    const listed = (await seatedHome('US')).home.householdId;
    expect((await order({ product: 'home', lang: 'en', household: listed }, 'SA', only)).status).toBe(201);
  });

  it('answers 403 `blocked` for a frozen household, writing nothing, and the widget again once it is unfrozen; a plain website order stays open (step 94c3a)', async () => {
    const { home } = await seatedHome();
    await client.household.update({ where: { id: home.householdId }, data: { frozenAt: new Date() } });
    const refused = await order({ product: 'home', lang: 'en', household: home.householdId });
    expect([refused.status, await refused.json()]).toStrictEqual([403, { error: 'blocked' }]);
    expect(await written()).toStrictEqual([0, 0, 0]);
    expect((await order({ product: 'home', lang: 'en' })).status).toBe(201);
    await client.household.update({ where: { id: home.householdId }, data: { frozenAt: null } });
    expect((await order({ product: 'home', lang: 'en', household: home.householdId })).status).toBe(201);
  });

  it('answers 404 for a household the server doesn’t know, while the sale is off, or with no price there; 400 for a malformed one', async () => {
    const { home } = await seatedHome();
    const stranger = householdKeys(new Uint8Array(randomBytes(32))).householdId;
    expect((await order({ product: 'home', lang: 'en', household: stranger })).status).toBe(404);
    // While the sale is off, without a read of the database.
    const unread = (): PrismaClient => {
      throw new Error('the database was read');
    };
    expect((await order({ product: 'home', lang: 'en', household: home.householdId }, 'US', saleDeps({ prices: () => null, db: unread }))).status).toBe(404);
    expect((await order({ product: 'one', lang: 'en', household: (await seatedHome('AE')).home.householdId })).status).toBe(404);
    for (const household of [`${home.householdId.slice(0, 42)}!`, `${home.householdId}A`, home.householdId.slice(1), Buffer.from(home.householdId, 'base64url').toString('hex')])
      expect((await order({ product: 'home', lang: 'en', household })).status, household).toBe(400);
    // No upgrade price (the prices here have none): 404, as any product with no price (step 90c1).
    expect((await order({ product: 'upgrade', lang: 'en', household: home.householdId })).status).toBe(404);
    expect(await written()).toStrictEqual([0, 0, 0]);
  });

  // Step 90c1: the upgrade, only for a household holding a One and no Home.
  const UPGRADE_PRICES = (): SalePrices | null =>
    salePricesFrom({ LABLO_WEB_PRICES: JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99', upgrade: '12.00' }, CA: { currency: 'CAD', one: '16.99', home: '32.99' } }) });

  it('sells the upgrade only to a household holding a One and no Home (409 otherwise, nothing written), named in the page’s language (step 90c1)', async () => {
    const { tv, home } = await seatedHome();
    const upgrade = (country: string | null = null, lang = 'en') => order({ product: 'upgrade', lang, household: home.householdId }, country, saleDeps({ prices: UPGRADE_PRICES }));
    const kept = async (kind: string, receiptHash: string, owner: { householdId: string } | { tvIdHash: string }) =>
      client.licence.create({ data: { ...owner, kind, store: 'paymentwall', receiptHash, createdAt: new Date(clock) } });
    // Nothing held, then the TV's own One (not the code's): no upgrade.
    expect((await upgrade()).status).toBe(409);
    await kept('one', 'own-one-90c1', { tvIdHash: tv.tvIdHash });
    expect((await upgrade()).status).toBe(409);
    expect((await qrHousehold(() => client, home.householdId))?.upgrade).toBe(false);
    // The code's One: the upgrade's widget, at its price, named in the page's language.
    const one = await kept('one', 'code-one-90c1', { householdId: home.householdId });
    expect((await qrHousehold(() => client, home.householdId))?.upgrade).toBe(true);
    const response = await upgrade(null, 'fr');
    expect(response.status).toBe(201);
    const answer = (await response.json()) as { amount: string; currency: string; widget: string };
    expect(answer).toMatchObject({ amount: '12.00', currency: 'USD' });
    const params = new URL(answer.widget).searchParams;
    expect([params.get('uid'), params.get('ag_external_id'), params.get('ag_name'), params.get('amount')]).toStrictEqual([
      Buffer.from(home.householdId, 'base64url').toString('hex'),
      'LABLO_HOME_UPGRADE',
      `Lablo${String.fromCharCode(0xa0)}: passage de One à Home, jusqu’à 5 télés`,
      '12.00',
    ]);
    // No upgrade price in Canada: 404, as any product with none there.
    const canada = (await seatedHome('CA')).home.householdId;
    await kept('one', 'code-one-90c1-ca', { householdId: canada });
    expect((await order({ product: 'upgrade', lang: 'en', household: canada }, 'US', saleDeps({ prices: UPGRADE_PRICES }))).status).toBe(404);
    // The One refunded: none to upgrade.
    await client.licence.update({ where: { id: one.id }, data: { refundedAt: new Date(clock) } });
    expect((await upgrade()).status).toBe(409);
    // A One and its upgrade already: Home holds, so no second upgrade; nor beside a Home.
    await kept('one', 'code-one-90c1-b', { householdId: home.householdId });
    await kept('upgrade', 'code-upgrade-90c1', { householdId: home.householdId });
    expect((await upgrade()).status).toBe(409);
    expect((await qrHousehold(() => client, home.householdId))?.upgrade).toBe(false);
    // Only this test's own rows: no order, no voucher.
    expect([await client.webOrder.count(), await client.voucher.count()]).toStrictEqual([0, 0]);
    expect(logged).toStrictEqual([]);
  });

  it('the buy page offers no upgrade for a missing or malformed household, nor when the database fails (logged by its kind only)', async () => {
    const { home } = await seatedHome();
    await client.licence.create({ data: { householdId: home.householdId, kind: 'one', store: 'paymentwall', receiptHash: 'code-one-90c1-page', createdAt: new Date(clock) } });
    expect((await qrHousehold(() => client, home.householdId))?.upgrade).toBe(true);
    for (const household of [null, '', `${home.householdId}A`, Buffer.from(home.householdId, 'base64url').toString('hex')]) expect(await qrHousehold(() => client, household), String(household)).toBeNull();
    expect(logged).toStrictEqual([]);
    const failing = (): PrismaClient => {
      throw Object.assign(new Error(`no database at postgres://user:${home.auth}@db`), { code: 'P1001' });
    };
    expect(await qrHousehold(failing, home.householdId)).toBeNull();
    expect(logged).toStrictEqual(["error: sale: the buy page could not read the household (P1001)"]);
  });

  /** A second TV joins the household a minute later (so it is the later-added seat). */
  async function joined(home: HouseholdKeys): Promise<LicenceKeys> {
    const tv = newTv();
    clock += 60_000;
    const response = await joinHousehold(licenceDeps(), tvPost('seat', { tvId: tv.tvId, secret: tv.secret, ...APP, householdId: home.householdId, auth: home.auth, label: sealSeatLabel('Bedroom', home.labelKey) }));
    expect(response.status).toBe(200);
    return tv;
  }

  /** Each TV's check: its state, its licence's kind (or none) and what its code holds. */
  async function states(tvs: readonly LicenceKeys[]): Promise<{ state: string; kind: string | null; code: unknown }[]> {
    const out = [];
    for (const tv of tvs) {
      const doc = await tvState(tv);
      out.push({ state: doc.state, kind: doc.state === 'licensed' ? doc.licence.kind : null, code: doc.codeLicence ?? null });
    }
    return out;
  }

  it('type 0 with that uid gives the household the licence, which its TVs’ next checks read; type 2 refunds it', async () => {
    const { tv, home } = await seatedHome();
    const other = await joined(home);
    expect(await states([tv, other])).toStrictEqual([
      { state: 'exempt', kind: null, code: null },
      { state: 'exempt', kind: null, code: null },
    ]);
    const widget = new URL(((await (await order({ product: 'home', lang: 'en', household: home.householdId })).json()) as { widget: string }).widget);
    const uid = widget.searchParams.get('uid')!;
    expect(await send(fields(uid, 'home', 'qr-ref-1'))).toStrictEqual(OK);
    expect(await client.licence.findMany({ select: { householdId: true, tvIdHash: true, kind: true, until: true, store: true, receiptHash: true, coveredTvIdHash: true, refundedAt: true } })).toStrictEqual([
      { householdId: home.householdId, tvIdHash: null, kind: 'home', until: null, store: 'paymentwall', receiptHash: storeRefHash('qr-ref-1'), coveredTvIdHash: null, refundedAt: null },
    ]);
    // A Home covers every TV of the household.
    expect(await states([tv, other])).toStrictEqual([
      { state: 'licensed', kind: 'home', code: { kind: 'home' } },
      { state: 'licensed', kind: 'home', code: { kind: 'home' } },
    ]);
    // A resent ref writes nothing; no order and no code came of it.
    expect(await send(fields(uid, 'home', 'qr-ref-1'))).toStrictEqual(OK);
    expect(await written()).toStrictEqual([0, 0, 1]);

    clock += DAY;
    expect(await send(fields(uid, 'home', 'qr-ref-1', '2'))).toStrictEqual(OK);
    expect((await client.licence.findFirstOrThrow()).refundedAt).toStrictEqual(new Date(clock));
    expect(await states([tv, other])).toStrictEqual([
      { state: 'exempt', kind: null, code: null },
      { state: 'exempt', kind: null, code: null },
    ]);
  });

  it('type 0 for a One: no end, for one TV of the household (with no payment start, the earliest added)', async () => {
    const { tv, home } = await seatedHome();
    const other = await joined(home);
    const widget = new URL(((await (await order({ product: 'one', lang: 'en', household: home.householdId })).json()) as { widget: string }).widget);
    expect(await send(fields(widget.searchParams.get('uid')!, 'one', 'qr-ref-2'))).toStrictEqual(OK);
    expect(await client.licence.findMany({ select: { householdId: true, kind: true, until: true, coveredTvIdHash: true } })).toStrictEqual([{ householdId: home.householdId, kind: 'one', until: null, coveredTvIdHash: null }]);
    expect(await states([tv, other])).toStrictEqual([
      { state: 'licensed', kind: 'one', code: { kind: 'one', ones: 1 } },
      { state: 'exempt', kind: null, code: { kind: 'one', ones: 1 } },
    ]);
    // Years later it still covers that TV.
    clock += 3 * 365 * DAY;
    expect((await states([tv]))[0]).toStrictEqual({ state: 'licensed', kind: 'one', code: { kind: 'one', ones: 1 } });
  });
});

describe('the household read of a buy page (step 98d1)', () => {
  it('is allowed so many times per caller, and not without the services', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const from = (address: string): Headers => new Headers({ 'x-forwarded-for': address });
    const { limit } = SALE_LIMITS.qr.rule;
    for (let i = 0; i < limit; i++) expect(await qrReadAllowed(from('203.0.113.61'), () => saleDeps())).toBe(true);
    expect(await qrReadAllowed(from('203.0.113.61'), () => saleDeps())).toBe(false);
    expect(await qrReadAllowed(from('203.0.113.62'), () => saleDeps())).toBe(true);
    expect(
      await qrReadAllowed(from('203.0.113.63'), () => {
        throw new Error('on Vercel the services need more');
      }),
    ).toBe(false);
  });
});

describe('an order’s state (GET /v1/licence/order/<id>)', () => {
  it('is pending, then paid, then refunded', async () => {
    const { order: id } = await made();
    expect(await stateOf(id)).toStrictEqual({ status: 200, body: { state: 'pending' } });
    expect(await send(fields(id, 'home','b78w2-1'))).toStrictEqual(OK);
    expect(await stateOf(id)).toStrictEqual({ status: 200, body: { state: 'paid' } });
    expect(await send(fields(id, 'home','b78w2-1', '2', { reason: '9' }))).toStrictEqual(OK);
    expect(await stateOf(id)).toStrictEqual({ status: 200, body: { state: 'refunded' } });
  });

  it('is the order’s own when others are there; an id nobody has is 404', async () => {
    const [first, second] = [await made(), await made()];
    expect(await send(fields(second.order, 'home', 'b98e1-1'))).toStrictEqual(OK);
    expect([await stateOf(first.order), await stateOf(second.order)]).toStrictEqual([
      { status: 200, body: { state: 'pending' } },
      { status: 200, body: { state: 'paid' } },
    ]);
    expect(await stateOf(`o${'0'.repeat(32)}`)).toStrictEqual({ status: 404, body: { error: 'not_found' } });
  });

  it('answers 404 for an unknown order, and for a malformed id without reading the database', async () => {
    expect(await stateOf(`o${'0'.repeat(32)}`)).toStrictEqual({ status: 404, body: { error: 'not_found' } });
    const noDb = (): never => {
      throw new Error('read the database');
    };
    for (const id of ['', 'o', `O${'0'.repeat(32)}`, `o${'0'.repeat(31)}`, `o${'0'.repeat(33)}`, 'H'.repeat(43), '../x']) expect(await stateOf(id, saleDeps({ db: noDb })), id).toStrictEqual({ status: 404, body: { error: 'not_found' } });
  });

  it('limits each address to 120 reads in 10 minutes, and sends no CORS header', async () => {
    const { order: id } = await made();
    const address = '198.51.100.251';
    const once = () => saleRoute('state', (got) => orderState(got, stateRequest(id, address), id), () => saleDeps());
    for (let i = 0; i < 120; i++) expect((await once()).status).toBe(200);
    const refused = await once();
    expect(refused.status).toBe(429);
    expect(refused.headers.get('access-control-allow-origin')).toBeNull();
    clock += 600_000;
    const again = await once();
    expect(again.status).toBe(200);
    expect(again.headers.get('access-control-allow-origin')).toBeNull();
    expect(again.headers.get('cache-control')).toBe('no-store');
  });
});

describe('Paymentwall’s pingback for an order', () => {
  it('type 0: the code becomes a voucher for one TV, which redeems it for good; another TV is refused', async () => {
    const { order: id, code } = await made();
    expect(await send(fields(id, 'home', 'b78w2-life'))).toStrictEqual(OK);
    expect(await orderRow(id)).toMatchObject({ refHash: storeRefHash('b78w2-life'), paidAt: new Date(T0), refundedAt: null });
    expect(await client.voucher.findUnique({ where: { codeHash: voucherHash(code) }, select: { kind: true, maxUses: true, uses: true, createdAt: true } })).toStrictEqual({ kind: 'home', maxUses: 1, uses: 0, createdAt: new Date(T0) });
    // Step 94d1: the voucher copies the order's seal, which opens to the code.
    const sealed = await client.voucher.findUniqueOrThrow({ where: { codeHash: voucherHash(code) }, select: { sealedCode: true, sealKeyId: true, batchId: true } });
    expect(sealed).toMatchObject({ sealKeyId: DEV_SEAL_ID, batchId: null });
    expect(devOpened(sealed.sealedCode)).toBe(code);
    expect(sealed.sealedCode).toBe((await orderRow(id))!.adminSealedCode);
    // No licence until a TV redeems it.
    expect(await client.licence.count()).toBe(0);
    const tv = newTv();
    expect(await redeem(tv, code)).toBe(200);
    expect(await tvState(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    // The same TV again is its token; another TV finds it used.
    expect(await redeem(tv, code)).toBe(200);
    expect(await redeem(newTv(), code)).toBe(409);
    expect(logged).toStrictEqual([]);
  });

  it('type 0 for a One: the code’s One has no end and covers the TV that typed it', async () => {
    const { order: id, code } = await made({ product: 'one', lang: 'en' });
    expect(await send(fields(id, 'one', 'b78w2-one'))).toStrictEqual(OK);
    expect(await client.voucher.findUnique({ where: { codeHash: voucherHash(code) }, select: { kind: true, maxUses: true } })).toStrictEqual({ kind: 'one', maxUses: 1 });
    clock = T0 + DAY;
    const tv = newTv();
    expect(await redeem(tv, code)).toBe(200);
    expect(await tvState(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'one' } });
    expect(await client.licence.findMany({ select: { householdId: true, tvIdHash: true, kind: true, until: true, voucherHash: true, coveredTvIdHash: true } })).toStrictEqual([
      { householdId: null, tvIdHash: tv.tvIdHash, kind: 'one', until: null, voucherHash: voucherHash(code), coveredTvIdHash: tv.tvIdHash },
    ]);
    // Years later it still covers that TV.
    clock += 3 * 365 * DAY;
    expect(await tvState(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'one' } });
  });

  it('writes nothing more for the same ref again, nor for a second payment of a paid order (logged for support)', async () => {
    const { order: id, code } = await made();
    expect(await send(fields(id, 'home','b78w2-a'))).toStrictEqual(OK);
    clock = T0 + 60_000;
    expect(await send(fields(id, 'home','b78w2-a'))).toStrictEqual(OK);
    expect(logged).toStrictEqual([]);
    expect(await send(fields(id, 'home','b78w2-b'))).toStrictEqual(OK);
    expect(logged).toStrictEqual(['warn: licence: paymentwall order paid twice (refund the second payment in Paymentwall)']);
    expect(await orderRow(id)).toMatchObject({ refHash: storeRefHash('b78w2-a'), paidAt: new Date(T0) });
    expect(await client.voucher.count()).toBe(1);
    // The panel's red list (step 94f3): one issue for the second payment, not again when it is resent.
    const twice = () => client.paymentIssue.findMany({ where: { kind: 'paid_twice' }, select: { kind: true, store: true, refHash: true, householdId: true, tvIdHash: true, at: true } });
    const issue = { kind: 'paid_twice', store: 'paymentwall', refHash: storeRefHash('b78w2-b'), householdId: null, tvIdHash: null, at: new Date(T0 + 60_000) };
    expect(await twice()).toStrictEqual([issue]);
    clock = T0 + 120_000;
    expect(await send(fields(id, 'home','b78w2-b'))).toStrictEqual(OK);
    expect(await twice()).toStrictEqual([issue]);
    // The second payment's refund leaves the code alone.
    expect(await send(fields(id, 'home','b78w2-b', '2', { reason: '9' }))).toStrictEqual(OK);
    expect(logged.at(-1)).toBe('info: licence: paymentwall order refund of another payment changed nothing');
    expect(await orderRow(id)).toMatchObject({ refundedAt: null });
    expect(await redeem(newTv(), code)).toBe(200);
  });

  it('type 2: closes the code and refunds the licence it gave; the TV is no longer licensed', async () => {
    const { order: id, code } = await made();
    await send(fields(id, 'home','b78w2-r'));
    const tv = newTv();
    expect(await redeem(tv, code)).toBe(200);
    clock = T0 + DAY;
    expect(await send(fields(id, 'home','b78w2-r', '2', { reason: '1' }))).toStrictEqual(OK);
    expect(await orderRow(id)).toMatchObject({ paidAt: new Date(T0), refundedAt: new Date(T0 + DAY) });
    expect(await client.voucher.findUnique({ where: { codeHash: voucherHash(code) }, select: { uses: true, maxUses: true } })).toStrictEqual({ uses: 1, maxUses: 1 });
    expect(await client.licence.findMany({ select: { refundedAt: true, voucherHash: true } })).toStrictEqual([{ refundedAt: new Date(T0 + DAY), voucherHash: voucherHash(code) }]);
    expect((await tvState(tv)).state).toBe('exempt');
    // A second refund keeps the first date.
    clock = T0 + 2 * DAY;
    expect(await send(fields(id, 'home','b78w2-r', '2', { reason: '9' }))).toStrictEqual(OK);
    expect(await orderRow(id)).toMatchObject({ refundedAt: new Date(T0 + DAY) });
    expect((await client.licence.findFirstOrThrow()).refundedAt).toStrictEqual(new Date(T0 + DAY));
  });

  it('type 2 before any redeem: the code is closed, so no TV can use it', async () => {
    const { order: id, code } = await made();
    await send(fields(id, 'home','b78w2-s'));
    expect(await send(fields(id, 'home','b78w2-s', '2', { reason: '9' }))).toStrictEqual(OK);
    expect(await redeem(newTv(), code)).toBe(409);
    expect(await client.licence.count()).toBe(0);
  });

  it('type 2 before its type 0: the order is refunded with that ref, and the late payment writes no voucher', async () => {
    const { order: id, code } = await made();
    expect(await send(fields(id, 'home','b78w2-t', '2', { reason: '9' }))).toStrictEqual(OK);
    expect(await orderRow(id)).toMatchObject({ refHash: storeRefHash('b78w2-t'), paidAt: null, refundedAt: new Date(T0) });
    expect(await stateOf(id)).toStrictEqual({ status: 200, body: { state: 'refunded' } });
    expect(await send(fields(id, 'home','b78w2-t'))).toStrictEqual(OK);
    expect(await client.voucher.count()).toBe(0);
    expect(await redeem(newTv(), code)).toBe(404);
    expect(logged).toStrictEqual([]);
  });

  it('refunds a licence redeemed at the same moment, or refuses the redeem: never a licence that outlives the refund', async () => {
    for (let round = 0; round < 8; round++) {
      await wipe();
      const { order: id, code } = await made();
      await send(fields(id, 'home',`b78w2-race-${round}`));
      const tv = newTv();
      const [redeemed] = await Promise.all([redeem(tv, code), send(fields(id, 'home',`b78w2-race-${round}`, '2', { reason: '1' }))]);
      expect([200, 409]).toContain(redeemed);
      expect(await client.licence.count({ where: { refundedAt: null } }), `round ${round}`).toBe(0);
    }
  });

  it('refunds the licence of a redeem that holds the voucher’s row while the refund runs: the close waits, then the refund sees it', async () => {
    const { order: id, code } = await made();
    await send(fields(id, 'home','b78w2-held'));
    const tv = newTv();
    await tvState(tv);
    const tvIdHash = ((await raw.query('SELECT "tvIdHash" FROM "Trial"')).rows as { tvIdHash: string }[])[0]!.tvIdHash;
    const codeHash = voucherHash(code);
    // A redeem in flight, as useVoucher's statement leaves it before its commit: the voucher's row held, its licence written.
    const redeeming = new pg.Client({ connectionString: url });
    const watcher = new pg.Client({ connectionString: url });
    await redeeming.connect();
    await watcher.connect();
    try {
      await redeeming.query('BEGIN');
      await redeeming.query('UPDATE "Voucher" SET "uses" = "uses" + 1 WHERE "codeHash" = $1', [codeHash]);
      await redeeming.query(`INSERT INTO "Licence" ("tvIdHash", "kind", "store", "receiptHash", "voucherHash", "coveredTvIdHash", "createdAt") VALUES ($1, 'home', 'voucher', $2, $3, $1, now())`, [tvIdHash, voucherReceiptHash(codeHash, tvIdHash), codeHash]);
      const refund = send(fields(id, 'home','b78w2-held', '2', { reason: '1' }));
      // Until the refund waits on the voucher's row (5 s at most).
      for (let waited = 0; waited < 250; waited++) {
        const { rows } = await watcher.query(`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`);
        if ((rows as { n: number }[])[0]!.n > 0) break;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      await redeeming.query('COMMIT');
      expect(await refund).toStrictEqual(OK);
    } finally {
      await redeeming.end();
      await watcher.end();
    }
    expect(await client.licence.findMany({ select: { refundedAt: true } })).toStrictEqual([{ refundedAt: new Date(T0) }]);
    expect((await tvState(tv)).state).not.toBe('licensed');
  });

  it('answers 404 for an unknown order or another product, and OK with nothing written for a test pingback', async () => {
    const unknown = `o${'e'.repeat(32)}`;
    expect(await send(fields(unknown, 'home','b78w2-u'))).toStrictEqual(notFound);
    expect(await send(fields(unknown, 'home','b78w2-u', '2'))).toStrictEqual(notFound);
    const { order: id } = await made();
    // The order is for a Home; a pingback naming the One doesn't pay it, nor one naming the upgrade (never a website order's).
    expect(await send(fields(id, 'one', 'b78w2-p'))).toStrictEqual(notFound);
    expect(await send(fields(id, 'upgrade', 'b78w2-p'))).toStrictEqual(notFound);
    expect(await send(fields(unknown, 'home', 'b78w2-u', '0', { is_test: '1' }))).toStrictEqual(OK);
    expect(await send(fields(id, 'one', 'b78w2-p', '0', { is_test: '1' }))).toStrictEqual(OK);
    expect(logged).toStrictEqual([
      'warn: licence: paymentwall refused (order)',
      'warn: licence: paymentwall refused (order)',
      'warn: licence: paymentwall refused (product)',
      'warn: licence: paymentwall refused (product)',
      'info: licence: paymentwall test pingback changed nothing (order)',
      'info: licence: paymentwall test pingback changed nothing (product)',
    ]);
    expect(await orderRow(id)).toMatchObject({ refHash: null, paidAt: null });
    expect(await client.voucher.count()).toBe(0);
  });

  it('needs what was paid on a purchase, as the LG’s does', async () => {
    const { order: id } = await made();
    const values = fields(id, 'home', 'b78w2-price');
    delete values.REVENUE_PAYMENT;
    expect(await send(values)).toStrictEqual({ status: 400, body: JSON.stringify({ error: 'bad_request' }) });
    // Under the Home's floor (US$5).
    expect(await send({ ...values, REVENUE_PAYMENT: '4.99' })).toStrictEqual({ status: 400, body: JSON.stringify({ error: 'bad_request' }) });
    expect(await orderRow(id)).toMatchObject({ refHash: null });
    expect(await send({ ...values, REVENUE_PAYMENT: '24.99' })).toStrictEqual(OK);
  });

  it('reads its floor from the price book (step 94e2), both ways; under it, an `under_floor` issue with no household; 503 when it can’t be read', async () => {
    const issues = () => client.paymentIssue.findMany({ where: { kind: 'under_floor' }, select: { store: true, refHash: true, householdId: true, tvIdHash: true } });
    await raw.query('DELETE FROM "PaymentIssue" WHERE "kind" = \'under_floor\'');
    try {
      await raw.query(`INSERT INTO "PriceFloor" ("product", "usd") VALUES ('home', '30.00'), ('one', '2.00')`);
      resetPriceBook();
      // The Home's 24.99: over the old US$5, under the book's US$30.
      const home = await made();
      expect(await send(fields(home.order, 'home', 'b94e2-home'))).toStrictEqual({ status: 400, body: JSON.stringify({ error: 'bad_request' }) });
      expect(await orderRow(home.order)).toMatchObject({ refHash: null, paidAt: null });
      expect(await issues()).toStrictEqual([{ store: 'paymentwall', refHash: storeRefHash('b94e2-home'), householdId: null, tvIdHash: null }]);
      // A One at 2.50: under the old US$3, over the book's US$2.
      const one = await made({ product: 'one', lang: 'en' });
      expect(await send(fields(one.order, 'one', 'b94e2-one', '0', { REVENUE_PAYMENT: '2.50' }))).toStrictEqual(OK);
      expect(await redeem(newTv(), one.code)).toBe(200);
      // The book down: 503, the order unpaid, no issue.
      const down = await made();
      const bookDown = new Proxy(client, { get: (target, name) => (name === 'priceBook' ? { findMany: () => Promise.reject(new Error('down')) } : Reflect.get(target, name)) });
      resetPriceBook();
      expect(await send(fields(down.order, 'home', 'b94e2-down'), { ...licenceDeps(), db: () => bookDown })).toStrictEqual({ status: 503, body: JSON.stringify({ error: 'unavailable' }) });
      expect(await orderRow(down.order)).toMatchObject({ refHash: null });
      expect(await issues()).toHaveLength(1);
    } finally {
      await raw.query('DELETE FROM "PriceFloor"');
      await raw.query('DELETE FROM "PaymentIssue" WHERE "kind" = \'under_floor\'');
      resetPriceBook();
    }
  });

  it('takes a payment of at least two-thirds of the price in the country of its order (step 98c2)', async () => {
    await raw.query('DELETE FROM "PriceBook"');
    try {
      for (const [n, country, currency, amount, usd] of [[1, 'SA', 'USD', '24.99', '24.99'], [2, 'AE', 'AED', '92.00', '10.00']] as const)
        await client.priceBook.create({ data: { id: `p98c2${String(n).padStart(28, '0')}`, product: 'home', channel: 'web', country, currency, amount, usd, validFrom: new Date(T0 - 30 * DAY) } });
      resetPriceBook();
      const saudi = (await made({ product: 'home', lang: 'en' }, 'SA')).order;
      expect((await send(fields(saudi, 'home', 'b98c2-a', '0', { REVENUE_PAYMENT: '16.65' }))).status).toBe(400);
      expect(await orderRow(saudi)).toMatchObject({ refHash: null });
      expect(await send(fields(saudi, 'home', 'b98c2-a', '0', { REVENUE_PAYMENT: '16.66' }))).toStrictEqual(OK);
      const emirates = (await made({ product: 'home', lang: 'en' }, 'AE')).order;
      expect((await send(fields(emirates, 'home', 'b98c2-b', '0', { REVENUE_PAYMENT: '6.65' }))).status).toBe(400);
      expect(await send(fields(emirates, 'home', 'b98c2-b', '0', { REVENUE_PAYMENT: '6.66' }))).toStrictEqual(OK);
    } finally {
      await raw.query('DELETE FROM "PriceBook"');
      await raw.query('DELETE FROM "PaymentIssue" WHERE "kind" = \'under_floor\'');
      resetPriceBook();
    }
  });

  it('a test pingback for a real order pays it, as a household’s does', async () => {
    const { order: id, code } = await made();
    expect(await send(fields(id, 'home','t1796288400', '0', { is_test: '1' }))).toStrictEqual(OK);
    expect(await redeem(newTv(), code)).toBe(200);
  });
});

describe('a website code locked to its country (step 90e)', () => {
  // Egypt's entry needs `lock` to sell a code at all; the others' codes are locked to their country without it.
  const LOCKED = salePricesFrom({
    LABLO_WEB_PRICES: JSON.stringify({
      US: { currency: 'USD', one: '12.99', home: '24.99' },
      SA: { currency: 'SAR', one: '49.00', home: '94.00' },
      EG: { currency: 'EGP', one: '299.00', home: '499.00', lock: true },
    }),
  });
  const lockedDeps = (): SaleDeps => saleDeps({ prices: () => LOCKED });

  /** A paid order of `product` bought from `country`: its id and code. */
  async function paid(product: 'one' | 'home', country: string | null, ref: string): Promise<Made> {
    const response = await order({ product, lang: 'en' }, country, lockedDeps());
    expect(response.status).toBe(201);
    const got = (await response.json()) as Made;
    expect(await send(fields(got.order, product, ref))).toStrictEqual(OK);
    return got;
  }

  it('keeps the country with every order', async () => {
    const egypt = await order({ product: 'one', lang: 'ar' }, 'EG', lockedDeps());
    const egyptOrder = (await egypt.json()) as Made & { amount: string; currency: string };
    expect([egypt.status, egyptOrder.amount, egyptOrder.currency]).toStrictEqual([201, '299.00', 'EGP']);
    expect((await orderRow(egyptOrder.order))?.lockedTo).toBe('EG');
    for (const country of ['SA', 'US']) {
      const other = (await (await order({ product: 'home', lang: 'en' }, country, lockedDeps())).json()) as Made;
      expect((await orderRow(other.order))?.lockedTo).toBe(country);
    }
    // Without the lock, Egypt's entry still sells no code (Q7).
    expect((await order({ product: 'one', lang: 'ar' }, 'EG', saleDeps({ prices: () => salePricesFrom({ LABLO_WEB_PRICES: JSON.stringify({ US: { currency: 'USD', one: '12.99' }, EG: { currency: 'EGP', one: '299.00' } }) }) }))).status).toBe(404);
    expect(await client.webOrder.count()).toBe(3);
  });

  it('an Egyptian code is refused on a Saudi TV and on a TV with no country, writing nothing, and taken on an Egyptian TV', async () => {
    const { code } = await paid('one', 'EG', 'b90e-eg');
    const saudi = newTv();
    const refused = await redeemAnswer(saudi, code, 'SA');
    expect([refused.status, await refused.json(), refused.headers.get('access-control-allow-origin')]).toStrictEqual([403, { error: 'other_country' }, '*']);
    expect(await redeem(newTv(), code, null)).toBe(403);
    expect(await client.voucher.findUnique({ where: { codeHash: voucherHash(code) }, select: { uses: true } })).toStrictEqual({ uses: 0 });
    expect(await client.licence.count()).toBe(0);
    expect(await tvState(saudi)).not.toMatchObject({ state: 'licensed' });
    const egyptian = newTv();
    expect(await redeem(egyptian, code, 'EG')).toBe(200);
    expect(await tvState(egyptian)).toMatchObject({ state: 'licensed', licence: { kind: 'one' } });
    // That TV again, even from elsewhere (a trip), gets its token; another Egyptian TV finds it used.
    expect(await redeem(egyptian, code, 'SA')).toBe(200);
    expect(await redeem(newTv(), code, 'EG')).toBe(409);
    expect(await client.voucher.findUnique({ where: { codeHash: voucherHash(code) }, select: { uses: true } })).toStrictEqual({ uses: 1 });
    expect(logged).toStrictEqual([]);
  });

  it('a code of any country is taken only there; an order made before codes were locked is taken anywhere', async () => {
    const us = await paid('home', 'US', 'b90e-us');
    expect(await redeem(newTv(), us.code, 'SA')).toBe(403);
    expect(await redeem(newTv(), us.code, 'US')).toBe(200);
    const saudi = await paid('one', 'SA', 'b90e-sa');
    expect(await redeem(newTv(), saudi.code, 'EG')).toBe(403);
    const old = await paid('one', 'SA', 'b90e-old');
    await client.webOrder.update({ where: { id: old.order }, data: { lockedTo: null } });
    expect(await redeem(newTv(), old.code, 'EG')).toBe(200);
  });

  it('matches the TV’s trial country once its trial began, not the request’s', async () => {
    const { code } = await paid('home', 'EG', 'b90e-trial');
    const [inEgypt, inSaudi] = [newTv(), newTv()];
    for (const tv of [inEgypt, inSaudi]) await tvState(tv);
    await client.trial.update({ where: { tvIdHash: inEgypt.tvIdHash }, data: { lockFrom: new Date(T0), lockCountry: 'EG' } });
    await client.trial.update({ where: { tvIdHash: inSaudi.tvIdHash }, data: { lockFrom: new Date(T0), lockCountry: 'SA' } });
    // A TV whose trial began in Saudi Arabia, through an Egyptian address (a VPN): refused.
    expect(await redeem(inSaudi, code, 'EG')).toBe(403);
    // A TV whose trial began in Egypt, now elsewhere: taken.
    expect(await redeem(inEgypt, code, 'SA')).toBe(200);
    expect(await tvState(inEgypt)).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
  });
});

describe('the price book’s rows (step 94e1)', () => {
  // The env stands in for production's fallback: its SA price (SAR 49.00) is what a book row must replace.
  const bookDeps = (changes: Partial<PriceBookDeps> = {}): PriceBookDeps => ({ db: () => client, now: () => clock, envPrices: () => PRICES, envSaleOn: () => true, ...changes });
  /** An order's deps reading the book afresh, as `saleDeps()` does. */
  const fromBook = (changes: Partial<PriceBookDeps> = {}): SaleDeps => saleDeps({ prices: () => priceBook({ fresh: true, deps: bookDeps(changes) }) });
  let ids = 0;

  async function price(country: string, product: 'one' | 'home' | 'upgrade', currency: string, amount: string, from = T0 - DAY, to: number | null = null, channel = 'web'): Promise<string> {
    ids += 1;
    const id = `p${String(ids).padStart(32, '0')}`;
    await client.priceBook.create({ data: { id, product, channel, country, currency, amount, usd: currency === 'USD' ? amount : '9.00', validFrom: new Date(from), validTo: to === null ? null : new Date(to) } });
    return id;
  }

  async function flags(country: string, lock: boolean, qrOnly: boolean): Promise<void> {
    await client.priceCountry.upsert({ where: { country }, create: { country, lock, qrOnly }, update: { lock, qrOnly } });
  }

  /** Empties the book, keeping Egypt's row as the migration wrote it (other files read it). */
  async function clearBook(): Promise<void> {
    await raw.query('DELETE FROM "PortalTask"');
    await raw.query('DELETE FROM "PriceBook"');
    await raw.query('DELETE FROM "PriceCountry" WHERE "country" <> \'EG\'');
    await raw.query('INSERT INTO "PriceCountry" ("country", "lock", "qrOnly") VALUES (\'EG\', false, true) ON CONFLICT ("country") DO UPDATE SET "lock" = false, "qrOnly" = true');
  }

  async function seatedHome(country: string | null = null): Promise<HouseholdKeys> {
    const tv = newTv();
    const home = householdKeys(new Uint8Array(randomBytes(32)));
    const response = await createHousehold(licenceDeps(), tvPost('household', { tvId: tv.tvId, secret: tv.secret, ...APP, householdId: home.householdId, auth: home.auth, label: sealSeatLabel('Living room', home.labelKey) }));
    expect(response.status).toBe(200);
    if (country !== null) await checkedIn(tv, country);
    return home;
  }

  /** What an order of `product` from `country` answers: its status, and its amount and currency when made. */
  async function charged(product: 'one' | 'home' | 'upgrade', country: string | null, d: SaleDeps = fromBook(), household: string | null = null): Promise<[number, string?, string?]> {
    const response = await order(household === null ? { product, lang: 'en' } : { product, lang: 'en', household }, country, d);
    if (response.status !== 201) return [response.status];
    const answer = (await response.json()) as { amount: string; currency: string };
    return [201, answer.amount, answer.currency];
  }

  beforeEach(async () => {
    resetPriceBook();
    await clearBook();
  });

  afterAll(async () => {
    await clearBook();
    resetPriceBook();
  });

  it('charges a book row over the env, and with only another country’s row the env’s Saudi price is gone; an old `*` row sells nothing', async () => {
    expect(await charged('one', 'SA')).toStrictEqual([201, '49.00', 'SAR']);
    await price('US', 'one', 'USD', '9.99');
    await price('US', 'home', 'USD', '19.99');
    expect(await charged('one', 'SA')).toStrictEqual([404]);
    expect(await charged('home', 'US')).toStrictEqual([201, '19.99', 'USD']);
    expect(await charged('home', null)).toStrictEqual([404]);
    await price('*', 'one', 'USD', '5.99');
    await price('*', 'home', 'USD', '9.99');
    for (const country of ['SA', null]) expect(await charged('home', country), String(country)).toStrictEqual([404]);
    expect(await charged('home', 'US')).toStrictEqual([201, '19.99', 'USD']);
  });

  it('counts the env only while the book has no web row: a store’s row leaves it, a scheduled or an ended web row turns the sale off until one is live', async () => {
    await price('SA', 'one', 'USD', '7.99', T0 - DAY, null, 'samsung');
    await price('SA', 'one', 'USD', '8.99', T0 - DAY, null, 'lg');
    expect(await charged('one', 'SA')).toStrictEqual([201, '49.00', 'SAR']);
    // Only a scheduled row: the book is in charge and the sale is off (never the env's).
    await price('SA', 'one', 'USD', '10.99', T0 + DAY);
    expect(await charged('one', 'SA')).toStrictEqual([404]);
    expect(await saleModel(() => priceBook({ deps: bookDeps() }), 'SA', 'code')).toStrictEqual({ kind: 'off' });
    // It goes live at its `validFrom`, to the millisecond.
    clock = T0 + DAY - 1;
    expect(await charged('one', 'SA')).toStrictEqual([404]);
    clock = T0 + DAY;
    expect(await charged('one', 'SA')).toStrictEqual([201, '10.99', 'USD']);
    // Only ended rows: off again.
    await clearBook();
    await price('SA', 'one', 'USD', '10.99', T0 - 2 * DAY, T0 - DAY);
    expect(await charged('one', 'SA')).toStrictEqual([404]);
  });

  it('sells a country’s own rows as a set: a country with a Home only sells no One', async () => {
    await price('US', 'one', 'USD', '12.99');
    await price('US', 'home', 'USD', '24.99');
    await price('AE', 'home', 'AED', '92.00');
    expect(await charged('home', 'AE')).toStrictEqual([201, '92.00', 'AED']);
    expect(await charged('one', 'AE')).toStrictEqual([404]);
    expect(await charged('one', 'US')).toStrictEqual([201, '12.99', 'USD']);
  });

  it('keeps Egypt QR-only from the migration’s row, at its own prices only, until the panel clears it', async () => {
    const home = await seatedHome('EG');
    await price('US', 'one', 'USD', '12.99');
    await price('US', 'home', 'USD', '24.99');
    // No Egyptian rows: neither the QR nor a code sells.
    expect(await charged('one', 'EG')).toStrictEqual([404]);
    expect(await charged('home', 'EG', fromBook(), home.householdId)).toStrictEqual([404]);
    await price('EG', 'one', 'EGP', '299.00');
    await price('EG', 'home', 'EGP', '499.00');
    expect(await charged('one', 'EG')).toStrictEqual([404]);
    expect(await charged('home', 'EG', fromBook(), home.householdId)).toStrictEqual([201, '499.00', 'EGP']);
    expect(await client.webOrder.count()).toBe(0);
    // The book decides, not `HOUSEHOLD_ONLY_COUNTRIES`: cleared, Egypt's code sells.
    await flags('EG', false, false);
    expect(await charged('one', 'EG')).toStrictEqual([201, '299.00', 'EGP']);
  });

  it('locks a code to its country from the book’s rule: refused on a Saudi TV, taken on an Egyptian one; a locked country without rows sells nothing', async () => {
    await price('US', 'one', 'USD', '12.99');
    await price('EG', 'one', 'EGP', '299.00');
    await flags('EG', true, true);
    await flags('SA', true, false);
    const egypt = await order({ product: 'one', lang: 'ar' }, 'EG', fromBook());
    const made = (await egypt.json()) as Made;
    expect([egypt.status, made.amount, made.currency, (await orderRow(made.order))?.lockedTo]).toStrictEqual([201, '299.00', 'EGP', 'EG']);
    expect(await send(fields(made.order, 'one', 'b94e1-eg'))).toStrictEqual(OK);
    expect(await redeem(newTv(), made.code, 'SA')).toBe(403);
    expect(await redeem(newTv(), made.code, 'EG')).toBe(200);
    expect(await charged('one', 'SA')).toStrictEqual([404]);
    const american = (await (await order({ product: 'one', lang: 'en' }, 'US', fromBook())).json()) as Made;
    expect((await orderRow(american.order))?.lockedTo).toBe('US');
  });

  it('charges a change at once, and shows it on the pages within the cache time', async () => {
    const home = await seatedHome('US');
    const old = await price('US', 'home', 'USD', '24.99');
    const page = () => saleModel(() => priceBook({ deps: bookDeps() }), 'US', 'code');
    expect(await page()).toMatchObject({ kind: 'open', offers: [{ product: 'home', amount: '24.99' }] });
    expect(await homeSaleOn(bookDeps())).toBe(true);
    // The panel closes the row and opens the next (94e2's write, by hand here).
    await client.priceBook.update({ where: { id: old }, data: { validTo: new Date(clock) } });
    await price('US', 'home', 'USD', '19.99', clock);
    clock += PRICE_BOOK_CACHE_MS - 1;
    expect(await page()).toMatchObject({ offers: [{ product: 'home', amount: '24.99' }] });
    // What is charged is read afresh: the website's order and the TV's QR.
    expect(await charged('home', 'US')).toStrictEqual([201, '19.99', 'USD']);
    expect(await charged('home', 'US', fromBook(), home.householdId)).toStrictEqual([201, '19.99', 'USD']);
    clock += 1;
    expect(await page()).toMatchObject({ offers: [{ product: 'home', amount: '19.99' }] });
    // Ending the last row turns the home page's switch off, within the cache time too.
    await raw.query('UPDATE "PriceBook" SET "validTo" = $1 WHERE "validTo" IS NULL', [new Date(clock).toISOString()]);
    expect(await homeSaleOn(bookDeps())).toBe(true);
    clock += PRICE_BOOK_CACHE_MS;
    expect(await homeSaleOn(bookDeps())).toBe(false);
    expect(await page()).toStrictEqual({ kind: 'off' });
  });

  it('answers 503 for an order and “try later” for the page when the book can’t be read, never the env’s prices', async () => {
    const down = (): never => {
      throw Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' });
    };
    expect(await charged('one', 'SA', fromBook({ db: down }))).toStrictEqual([503]);
    expect(await saleModel(() => priceBook({ deps: bookDeps({ db: down }) }), 'SA', 'code')).toStrictEqual({ kind: 'unavailable' });
    expect(logged.join('\n')).not.toContain('127.0.0.1');
    expect(logged.some((line) => line.startsWith('error: sale: order failed (PriceBookUnavailable: the price book could not be read'))).toBe(true);
  });
});

describe('what was charged (step 94e4, review line 8)', () => {
  const charged = async (id: string) => {
    const row = await client.webOrder.findUniqueOrThrow({ where: { id }, select: { amount: true, currency: true, usd: true, country: true } });
    return { ...row, usd: row.usd?.toString() ?? null };
  };

  it('an order keeps the price its widget signs and the buyer’s geo country; its payment adds the dollars, a resend or a second payment nothing', async () => {
    const saudi = await made({ product: 'one', lang: 'ar' }, 'SA');
    expect(await charged(saudi.order)).toStrictEqual({ amount: '49.00', currency: 'SAR', usd: null, country: 'SA' });
    expect(await send(fields(saudi.order, 'one', 'b94e4-a', '0', { REVENUE_PAYMENT: '13.064' }))).toStrictEqual(OK);
    expect(await charged(saudi.order)).toStrictEqual({ amount: '49.00', currency: 'SAR', usd: '13.06', country: 'SA' });
    expect(await send(fields(saudi.order, 'one', 'b94e4-a', '0', { REVENUE_PAYMENT: '20.00' }))).toStrictEqual(OK);
    expect(await send(fields(saudi.order, 'one', 'b94e4-b', '0', { REVENUE_PAYMENT: '20.00' }))).toStrictEqual(OK);
    expect(await charged(saudi.order)).toStrictEqual({ amount: '49.00', currency: 'SAR', usd: '13.06', country: 'SA' });
  });

  it('an order its refund came before still takes its dollars when the payment comes', async () => {
    const { order: id } = await made({ product: 'home', lang: 'en' }, 'AE');
    expect(await send(fields(id, 'home', 'b94e4-r', '2', { reason: '9' }))).toStrictEqual(OK);
    expect(await charged(id)).toStrictEqual({ amount: '92.00', currency: 'AED', usd: null, country: 'AE' });
    expect(await send(fields(id, 'home', 'b94e4-r'))).toStrictEqual(OK);
    expect(await charged(id)).toStrictEqual({ amount: '92.00', currency: 'AED', usd: '24.99', country: 'AE' });
    expect(await client.voucher.count()).toBe(0);
  });

  it('a TV’s QR writes the price it signs and its TV’s country on the household’s payment start, and nothing without one', async () => {
    const homes: HouseholdKeys[] = [];
    let tvHash = '';
    for (let n = 0; n < 2; n++) {
      const tv = newTv();
      const home = householdKeys(new Uint8Array(randomBytes(32)));
      const response = await createHousehold(licenceDeps(), tvPost('household', { tvId: tv.tvId, secret: tv.secret, ...APP, householdId: home.householdId, auth: home.auth, label: sealSeatLabel('Living room', home.labelKey) }));
      expect(response.status).toBe(200);
      homes.push(home);
      if (n === 0) tvHash = tv.tvIdHash;
      else await checkedIn(tv, 'US');
    }
    await client.paymentStart.create({ data: { householdId: homes[0]!.householdId, tvIdHash: tvHash, createdAt: new Date(T0), country: 'AE' } });
    expect((await order({ product: 'home', lang: 'en', household: homes[0]!.householdId }, 'SA')).status).toBe(201);
    expect((await order({ product: 'home', lang: 'en', household: homes[1]!.householdId }, 'SA')).status).toBe(201);
    expect(await client.paymentStart.findMany({ select: { householdId: true, tvIdHash: true, createdAt: true, amount: true, currency: true, country: true } })).toStrictEqual([
      { householdId: homes[0]!.householdId, tvIdHash: tvHash, createdAt: new Date(T0), amount: '92.00', currency: 'AED', country: 'AE' },
    ]);
  });
});

describe('the terms beside the pay button', () => {
  const agreed = (version = TERMS_VERSION, at = T0 - 5000) => ({ version, lang: 'en', at });
  const kept = { termsVersion: true, agreedAt: true, country: true, region: true } as const;
  const licenceRow = () => client.licence.findFirstOrThrow({ select: kept });
  const fromState = (request: Request, region: string): Request => {
    request.headers.set('x-vercel-ip-country-region', region);
    return request;
  };
  const start = (tv: LicenceKeys, home: HouseholdKeys, more: object, country = 'US', region = 'CA') =>
    startPayment(licenceDeps(), fromState(tvPost('payment', { tvId: tv.tvId, secret: tv.secret, householdId: home.householdId, auth: home.auth, ...AGREED_NOW, ...more }, country), region));

  it('an order, or a TV’s QR, without the terms now published is refused before anything is paid or written', async () => {
    const { tv, home } = await seatedHome();
    expect((await start(tv, home, {})).status).toBe(204);
    const before = await client.paymentStart.findFirstOrThrow();
    for (const household of [undefined, home.householdId]) {
      for (const terms of [undefined, '2026-01-01', '2999-01-01']) {
        const response = await order({ product: 'home', lang: 'en', household, terms });
        expect([response.status, await response.json()], `${String(household)} ${String(terms)}`).toStrictEqual([403, { error: 'agree_first' }]);
      }
    }
    expect(await client.webOrder.count()).toBe(0);
    expect(await client.paymentStart.findFirstOrThrow()).toStrictEqual(before);
  });

  it('a website code’s reaches the licence of the TV that types it, with the time of the order', async () => {
    const response = await saleRoute('order', (got) => createOrder(got, fromState(orderRequest({ product: 'one', lang: 'en' }, 'US'), 'NY')), () => saleDeps());
    const { order: id, code } = (await response.json()) as Made;
    expect(await client.webOrder.findUniqueOrThrow({ where: { id }, select: kept })).toStrictEqual({ termsVersion: TERMS_VERSION, agreedAt: new Date(T0), country: 'US', region: 'NY' });
    expect(await send(fields(id, 'one', 'terms-web'))).toStrictEqual(OK);
    clock = T0 + 3_600_000;
    expect(await redeem(newTv(), code)).toBe(200);
    expect(await licenceRow()).toMatchObject({ termsVersion: TERMS_VERSION, agreedAt: new Date(T0) });
  });

  it('keeps no state or province outside the US and Canada', async () => {
    await saleRoute('order', (got) => createOrder(got, fromState(orderRequest({ product: 'one', lang: 'en' }, 'SA'), '01')), () => saleDeps());
    expect(await client.webOrder.findFirstOrThrow({ select: { country: true, region: true } })).toStrictEqual({ country: 'SA', region: null });
  });

  it('what the TV’s payment start says reaches an LG’s licence; a start with other terms, or none, is refused before anything is written (`agree_first`)', async () => {
    const { tv, home } = await seatedHome();
    expect((await start(tv, home, { agreed: agreed() })).status).toBe(204);
    expect(await send(fields(home.householdId, 'home', 'terms-lg'))).toStrictEqual(OK);
    expect(await licenceRow()).toStrictEqual({ termsVersion: TERMS_VERSION, agreedAt: new Date(T0 - 5000), country: 'US', region: 'CA' });
    const before = await client.paymentStart.findFirstOrThrow();
    for (const more of [{ agreed: agreed('2020-01-01') }, { agreed: agreed('2999-01-01') }, { agreed: undefined }]) {
      const refused = await start(tv, home, more);
      expect([refused.status, await refused.json()], JSON.stringify(more)).toStrictEqual([403, { error: 'agree_first' }]);
      expect(await client.paymentStart.findFirstOrThrow(), JSON.stringify(more)).toStrictEqual(before);
    }
    // A TV's clock that runs ahead: the server's own time.
    expect((await start(tv, home, { agreed: agreed(TERMS_VERSION, T0 + 86_400_000) })).status).toBe(204);
    expect((await client.paymentStart.findFirstOrThrow()).agreedAt).toStrictEqual(new Date(T0));
  });

  it('the phone’s yes on a TV’s QR reaches the licence', async () => {
    const { tv, home } = await seatedHome();
    expect((await start(tv, home, {})).status).toBe(204);
    expect((await order({ product: 'home', lang: 'en', household: home.householdId })).status).toBe(201);
    expect(await send(fields(home.householdId, 'home', 'terms-qr'))).toStrictEqual(OK);
    expect(await licenceRow()).toStrictEqual({ termsVersion: TERMS_VERSION, agreedAt: new Date(T0), country: 'US', region: 'CA' });
  });

  it('a purchase that a store’s own checkout took is kept with or without a version', async () => {
    const { tv, home } = await seatedHome();
    const buy = (receipt: string, more: object) =>
      purchaseLicence(licenceDeps(), tvPost('purchase', { tvId: tv.tvId, secret: tv.secret, ...APP, householdId: home.householdId, auth: home.auth, country: 'US', store: 'fake', product: 'one', receipt, ...more }, 'US'));
    expect((await buy('terms-1', { agreed: agreed() })).status).toBe(200);
    expect((await buy('terms-2', {})).status).toBe(200);
    expect(await client.licence.findMany({ orderBy: { id: 'asc' }, select: { termsVersion: true, agreedAt: true } })).toStrictEqual([
      { termsVersion: TERMS_VERSION, agreedAt: new Date(T0 - 5000) },
      { termsVersion: null, agreedAt: null },
    ]);
  });

  it('with no company to buy from, on Vercel, no TV starts a payment and the prices are none', async () => {
    const { tv, home } = await seatedHome();
    vi.stubEnv('LABLO_WEB_PRICES', JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99' } }));
    const book = { db: () => client, now: () => clock, envPrices: () => PRICES, envSaleOn: () => true };
    try {
      expect([await priceBook({ fresh: true, deps: book }), await homeSaleOn(book)]).toStrictEqual([PRICES, true]);
      vi.stubEnv('VERCEL', '1');
      expect([await priceBook({ fresh: true, deps: book }), await homeSaleOn(book)]).toStrictEqual([null, false]);
      const response = await start(tv, home, { agreed: agreed() });
      expect([response.status, await response.json()]).toStrictEqual([403, { error: 'not_offered' }]);
      expect(await client.paymentStart.count()).toBe(0);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('no plaintext (step 78w2)', () => {
  it('keeps no code, ref or key in any row or log line; only the order’s answer carries the code', async () => {
    const codes: string[] = [];
    const refs: string[] = [];
    vi.restoreAllMocks();
    const lines: string[] = [];
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(' '));
      });
    }
    // Through the route files, with the process's own setup.
    vi.stubEnv('LABLO_WEB_PRICES', JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99' } }));
    vi.stubEnv('PAYMENTWALL_PROJECT_KEY', SETUP.projectKey);
    vi.stubEnv('PAYMENTWALL_SECRET_KEY', SECRET);
    vi.stubEnv('DATABASE_URL', url);
    const resets = (): void => {
      resetSalePrices();
      resetPaymentwallSetup();
      resetServices();
    };
    resets();
    try {
      for (const product of ['one', 'home'] as const) {
        const response = await orderRouteModule.POST(orderRequest({ product, lang: 'en' }, 'US') as never);
        expect(response.status).toBe(201);
        const answer = (await response.json()) as Made;
        codes.push(answer.code);
        const ref = `b78w2-plain-${product}`;
        refs.push(ref);
        await send(fields(answer.order, product, ref));
        const state = await stateRouteModule.GET(stateRequest(answer.order) as never, { params: Promise.resolve({ id: answer.order }) });
        expect(await state.json()).toStrictEqual({ state: 'paid' });
        expect(await redeem(newTv(), answer.code)).toBe(200);
      }
      await send(fields((await client.webOrder.findFirstOrThrow({ where: { kind: 'one' } })).id, 'one', refs[0]!, '2', { reason: '9' }));
    } finally {
      vi.unstubAllEnvs();
      resets();
    }
    const tables = ['WebOrder', 'Voucher', 'Licence', 'Trial', 'Seat', 'Household'];
    const rows: string[] = [];
    for (const table of tables) rows.push(JSON.stringify((await raw.query(`SELECT * FROM "${table}"`)).rows));
    const haystack = [...rows, ...lines].join('\n');
    expect(leaks(haystack, [...codes, ...refs, SECRET])).toStrictEqual([]);
    // Controls: the search finds what it looks for.
    expect(leaks(`${rows.join('')} ${codes[0]}`, [codes[0]!])).toStrictEqual([codes[0]]);
    expect(leaks(Buffer.from(refs[1]!).toString('base64'), [refs[1]!])).toStrictEqual([refs[1]]);
    // The rows hold the hashes.
    expect(rows[0]).toContain(voucherHash(codes[0]!));
    expect(rows[0]).toContain(storeRefHash(refs[1]!));
  });
});
