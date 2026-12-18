import { randomBytes } from 'node:crypto';
import type { HouseholdKeys, LicenceKeys } from '@lablo/crypto';
import { householdKeys, licenceKeys, sealSeatLabel, sha256, signKeyPairFromSeed, toBase64Url, tokenHash, utf8, verifyLicenceToken } from '@lablo/crypto';
import type { LicencePolicy, LicenceTokenDoc } from '@lablo/protocol';
import { LICENCE_DEV_SEED_LABEL, licenceTokenDocSchema, licenceTokenResponseSchema } from '@lablo/protocol';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { leaks } from '../../../e2e/no-plaintext';
import * as purchaseRouteModule from '../src/app/v1/licence/purchase/route';
import type { PrismaClient } from '../src/generated/prisma/client';
import { createDb } from '../src/server/db';
import type { LicenceDeps } from '../src/server/licence';
import type { PaymentEvent } from '../src/server/payment-alerts';
import { checkLicence, createHousehold, joinHousehold, LICENCE_LIMITS, licenceRoute, purchaseLicence } from '../src/server/licence';
import { LicenceSetupError, resetLicenceSetup } from '../src/server/licence-setup';
import { resetLiveConfig } from '../src/server/live-config';
import { mailSetup } from '../src/server/mail';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import { receiptOfToken } from '../src/server/receipts';
import { ServiceError } from '../src/server/service-request';
import { resetServices } from '../src/server/services';
import { storeRefHash } from '../src/server/stores/products';
import type { SamsungCheckout, SamsungInvoice } from '../src/server/stores/samsung-dpi';
import { checkValue, resetSamsungCheckout } from '../src/server/stores/samsung-dpi';

/**
 * A purchase (RELAY step 71c1, ADR-016 §F and §G): `POST /v1/licence/purchase` against a real
 * Postgres, with Samsung Checkout played by a fake (the DPI client's own calls are
 * samsung-dpi.test.ts's). The licence joins the household the request proves; the receipt is kept
 * only as a hash; Samsung's invoice is listed for the household, verified, written, then applied.
 * Decision 20: the products are a One, a Home and the upgrade, none of which ends; the TV that
 * bought it is the one a One covers (`coveredTvIdHash`).
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);
const DAY = 86_400_000;
let clock: number;
let limiter: MemoryRateLimiter;

const PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(7));
const SIGNER = { publicKey: toBase64Url(PAIR.publicKey), secretKey: PAIR.secretKey };
const DEV_PUBLIC_KEY = toBase64Url(signKeyPairFromSeed(sha256(utf8(LICENCE_DEV_SEED_LABEL))).publicKey);

interface Bought {
  readonly customId: string;
  readonly itemId: string;
  cancelled: boolean;
  applied: boolean;
  /** What Samsung's list says it cost (step 94e4): null for a `Price` or currency the route can't read. */
  price: SamsungInvoice['price'];
}

/** Samsung Checkout as the route sees it: the invoices bought, and every call made. */
class FakeSamsung implements SamsungCheckout {
  readonly invoices = new Map<string, Bought>();
  readonly calls: string[] = [];
  verifyFails: Error | null = null;
  applyFails: Error | null = null;
  /** Runs inside `apply`, before it marks the invoice applied (the test reads the rows there). */
  onApply: (() => Promise<void>) | null = null;

  buy(invoiceId: string, customId: string, itemId = 'LABLO_ONE', changes: Partial<Bought> = {}): void {
    this.invoices.set(invoiceId, { customId, itemId, cancelled: false, applied: false, price: null, ...changes });
  }

  async findInvoice(customId: string, country: string, invoiceId: string): Promise<SamsungInvoice | null> {
    this.calls.push(`list ${country} ${invoiceId}${customId === this.invoices.get(invoiceId)?.customId ? '' : ' (other customer)'}`);
    const found = this.invoices.get(invoiceId);
    return found === undefined || found.customId !== customId ? null : { invoiceId, itemId: found.itemId, cancelled: found.cancelled, applied: found.applied, price: found.price };
  }

  async verify(customId: string, country: string, invoiceId: string): Promise<void> {
    this.calls.push(`verify ${country} ${invoiceId}`);
    expect(this.invoices.get(invoiceId)?.customId).toBe(customId);
    if (this.verifyFails !== null) throw this.verifyFails;
  }

  async apply(customId: string, country: string, invoiceId: string): Promise<void> {
    this.calls.push(`apply ${country} ${invoiceId}`);
    expect(this.invoices.get(invoiceId)?.customId).toBe(customId);
    if (this.onApply !== null) await this.onApply();
    if (this.applyFails !== null) throw this.applyFails;
    this.invoices.get(invoiceId)!.applied = true;
  }

  allInvoices(): never {
    throw new Error('a purchase reads one invoice, never the whole list');
  }

  productsKey(): never {
    throw new Error('a purchase keys no list for the TV');
  }

  purchasesKey(): never {
    throw new Error('a purchase keys no list for the TV');
  }
}

let samsung: FakeSamsung;

const noPaymentwall = (): never => {
  throw new Error('no Paymentwall pingback here');
};

function deps(changes: Partial<LicenceDeps> = {}): LicenceDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, signer: SIGNER, policy: null, production: false, samsung: () => samsung, paymentwall: noPaymentwall, ...changes };
}

type Rule = LicencePolicy['rules'][number];
const locked = (): LicenceDeps => deps({ policy: { rules: [{ id: 'all', match: {}, lock: true, from: T0 - DAY } satisfies Rule], trialDays: 42, graceDays: 14, tokenKeys: [SIGNER.publicKey] } });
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

let addresses = 0;
/** The geo country Vercel's edge adds to the next requests (step 94e4), or none. */
let geo: string | null = null;
function request(path: string, body: unknown, ip?: string): Request {
  addresses += 1;
  const headers: Record<string, string> = { 'x-forwarded-for': ip ?? `203.0.113.${addresses % 250}`, 'content-type': 'application/json' };
  if (geo !== null) headers['x-vercel-ip-country'] = geo;
  return new Request(`http://localhost:3100/v1/licence/${path}`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
}

const tvBody = (tv: LicenceKeys, app: object = APP) => ({ tvId: tv.tvId, secret: tv.secret, ...app });
const homeBody = (home: HouseholdKeys) => ({ householdId: home.householdId, auth: home.auth });

type Handler = (deps: LicenceDeps, request: Request) => Promise<Response>;
const call = (handler: Handler, path: string, body: unknown, d: LicenceDeps = deps(), ip?: string): Promise<Answer> => answer(handler(d, request(path, body, ip)));

const create = (tv: LicenceKeys, home: HouseholdKeys, d?: LicenceDeps) => call(createHousehold, 'household', { ...tvBody(tv), ...homeBody(home), label: sealSeatLabel('Living room', home.labelKey) }, d);
const join = (tv: LicenceKeys, home: HouseholdKeys, d?: LicenceDeps) => call(joinHousehold, 'seat', { ...tvBody(tv), ...homeBody(home), label: sealSeatLabel('Bedroom', home.labelKey) }, d);
const purchaseBody = (tv: LicenceKeys, home: HouseholdKeys, store: string, product: string, receipt: string, country = 'AE') => ({ ...tvBody(tv), ...homeBody(home), country, store, product, receipt });
/** A purchase through `licenceRoute`, as the route file runs it (a throw answers 503). */
const buy = (tv: LicenceKeys, home: HouseholdKeys, store: string, product: string, receipt: string, d: LicenceDeps = deps(), ip?: string, country?: string): Promise<Answer> =>
  answer(licenceRoute('purchase', (got) => purchaseLicence(got, request('purchase', purchaseBody(tv, home, store, product, receipt, country), ip)), () => d));

function tokenDoc(got: Answer, key: string = SIGNER.publicKey): LicenceTokenDoc {
  expect(got).toMatchObject({ status: 200, ...TV_ANSWER });
  const token = licenceTokenResponseSchema.parse(got.body);
  expect(verifyLicenceToken(token, [key])).toBe(true);
  return licenceTokenDocSchema.parse(JSON.parse(token.doc));
}

const licences = () =>
  client.licence.findMany({ orderBy: { id: 'asc' }, select: { householdId: true, tvIdHash: true, kind: true, until: true, store: true, receiptHash: true, voucherHash: true, coveredTvIdHash: true, refundedAt: true, createdAt: true } });
/** A purchase's row: no end (no product sold ends), and `buyer`, the TV that bought it, as the TV a One covers. */
const row = (householdId: string, kind: string, store: string, receipt: string, buyer: LicenceKeys, at = T0) => ({
  householdId,
  tvIdHash: null,
  kind,
  until: null,
  store,
  receiptHash: storeRefHash(receipt),
  voucherHash: null,
  coveredTvIdHash: buyer.tvIdHash,
  refundedAt: null,
  createdAt: new Date(at),
});

/** Each licence's purchase columns (step 94e4), the dollars as text. */
const paidColumns = async () =>
  (await client.licence.findMany({ orderBy: { id: 'asc' }, select: { receiptHash: true, amount: true, currency: true, usd: true, country: true } })).map((one) => ({ ...one, usd: one.usd?.toString() ?? null }));

/** What a TV's check answers now under `d`: its state, its licence's kind (or none) and what its code holds. */
async function stateOf(tv: LicenceKeys, d: LicenceDeps): Promise<{ state: string; kind: string | null; code: unknown }> {
  const token = tokenDoc(await call(checkLicence, 'check', tvBody(tv), d));
  return { state: token.state, kind: token.state === 'licensed' ? token.licence.kind : null, code: token.codeLicence ?? null };
}

async function wipe(): Promise<void> {
  for (const table of ['Licence', 'Seat', 'PaymentIssue', 'Household', 'Voucher', 'Trial']) await raw.query(`DELETE FROM "${table}"`);
}

/** A household with one TV seated: what step 74's flow makes before it buys. */
async function seatedHome(d?: LicenceDeps): Promise<{ tv: LicenceKeys; home: HouseholdKeys }> {
  const tv = newTv();
  const home = newHome();
  expect((await create(tv, home, d)).status).toBe(200);
  return { tv, home };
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
  geo = null;
});

afterEach(() => vi.restoreAllMocks());

describe('a purchase in the fake store', () => {
  it('gives the household a Home, kept with the receipt’s hash: the seated TV is licensed', async () => {
    const { tv, home } = await seatedHome(locked());
    const doc = tokenDoc(await buy(tv, home, 'fake', 'home', 'fake-1_A', locked()));
    expect(doc).toStrictEqual({
      v: 1,
      tvIdHash: tv.tvIdHash,
      state: 'licensed',
      licence: { kind: 'home' },
      seats: 1,
      serverNow: T0,
      expiresAt: T0 + 7 * DAY,
      codeLicence: { kind: 'home' },
      receipt: expect.any(String),
    });
    // The TV that bought it (decision 20): the one a One covers.
    expect(await licences()).toStrictEqual([row(home.householdId, 'home', 'fake', 'fake-1_A', tv)]);
    // Its copy of the contract (legal run Task 10 step 3), signed with the mail's secret: the Licence page shows it as a QR.
    const bought = await client.licence.findFirstOrThrow({ where: { store: 'fake' } });
    expect(doc.state === 'licensed' && receiptOfToken(doc.receipt!, mailSetup().secret)).toStrictEqual({ licence: bought.id });
    expect(samsung.calls).toStrictEqual([]);
  });

  it('of a One covers the TV that bought it, with no end', async () => {
    const { tv, home } = await seatedHome(locked());
    clock = T0 + DAY;
    expect(tokenDoc(await buy(tv, home, 'fake', 'one', 'fake-2', locked()))).toMatchObject({ state: 'licensed', licence: { kind: 'one' }, codeLicence: { kind: 'one', ones: 1 } });
    expect(await licences()).toStrictEqual([row(home.householdId, 'one', 'fake', 'fake-2', tv, T0 + DAY)]);
    // It never ends.
    clock = T0 + 3 * 365 * DAY;
    expect(await stateOf(tv, locked())).toStrictEqual({ state: 'licensed', kind: 'one', code: { kind: 'one', ones: 1 } });
  });

  it('of a One by the code’s second TV covers that TV, not the first: the first stays in its trial', async () => {
    const [first, second] = [newTv(), newTv()];
    const home = newHome();
    expect(tokenDoc(await create(first, home, locked()))).toMatchObject({ state: 'trial', seats: 1 });
    clock = T0 + 60_000;
    expect(tokenDoc(await join(second, home, locked()))).toMatchObject({ state: 'trial', seats: 2 });
    clock = T0 + DAY;
    expect(tokenDoc(await buy(second, home, 'fake', 'one', 'fake-11', locked()))).toMatchObject({ tvIdHash: second.tvIdHash, state: 'licensed', licence: { kind: 'one' }, seats: 2, codeLicence: { kind: 'one', ones: 1 } });
    expect(await licences()).toStrictEqual([row(home.householdId, 'one', 'fake', 'fake-11', second, T0 + DAY)]);
    const ONE = { kind: 'one', ones: 1 };
    expect([await stateOf(first, locked()), await stateOf(second, locked())]).toStrictEqual([
      { state: 'trial', kind: null, code: ONE },
      { state: 'licensed', kind: 'one', code: ONE },
    ]);
    // Once the trial is over, the first locks and the second stays licensed.
    clock = T0 + 45 * DAY;
    expect([await stateOf(first, locked()), await stateOf(second, locked())]).toStrictEqual([
      { state: 'locked', kind: null, code: ONE },
      { state: 'licensed', kind: 'one', code: ONE },
    ]);
  });

  it('sent again (a lost answer) answers the token and writes nothing more, whatever product it names', async () => {
    const { tv, home } = await seatedHome();
    expect((await buy(tv, home, 'fake', 'one', 'fake-3')).status).toBe(200);
    clock = T0 + DAY;
    expect(tokenDoc(await buy(tv, home, 'fake', 'one', 'fake-3'))).toMatchObject({ state: 'licensed', licence: { kind: 'one' }, codeLicence: { kind: 'one', ones: 1 } });
    expect(tokenDoc(await buy(tv, home, 'fake', 'home', 'fake-3'))).toMatchObject({ state: 'licensed', licence: { kind: 'one' }, codeLicence: { kind: 'one', ones: 1 } });
    expect(await licences()).toStrictEqual([row(home.householdId, 'one', 'fake', 'fake-3', tv)]);
  });

  it('with a receipt another household holds is refused (409), writing nothing', async () => {
    const one = await seatedHome();
    const two = await seatedHome();
    expect((await buy(one.tv, one.home, 'fake', 'home', 'fake-4')).status).toBe(200);
    expect(await buy(two.tv, two.home, 'fake', 'home', 'fake-4')).toStrictEqual(refusal(409, 'conflict'));
    expect(await licences()).toStrictEqual([row(one.home.householdId, 'home', 'fake', 'fake-4', one.tv)]);
  });

  it('by a TV not seated there: the household’s licence; the TV’s own token shows it once it joins', async () => {
    const { home } = await seatedHome(locked());
    const buyer = newTv();
    expect(tokenDoc(await buy(buyer, home, 'fake', 'home', 'fake-5', locked()))).toMatchObject({ state: 'trial', seats: 0 });
    expect(await licences()).toStrictEqual([row(home.householdId, 'home', 'fake', 'fake-5', buyer)]);
    expect(tokenDoc(await join(buyer, home, locked()))).toMatchObject({ state: 'licensed', seats: 2 });
  });

  it('registers a TV that never checked, with the platform it names', async () => {
    const { home } = await seatedHome();
    const buyer = newTv();
    expect((await buy(buyer, home, 'fake', 'one', 'fake-6')).status).toBe(200);
    expect(await client.trial.findUnique({ where: { tvIdHash: buyer.tvIdHash }, select: { platform: true, firstSeen: true } })).toStrictEqual({ platform: 'tizen', firstSeen: new Date(T0) });
  });

  it('is refused in production (400), as the browser platform is, writing nothing', async () => {
    const { home } = await seatedHome();
    const buyer = newTv();
    const production = deps({ production: true });
    expect(await buy(buyer, home, 'fake', 'home', 'fake-7', production)).toStrictEqual(refusal(400, 'bad_request'));
    expect(await answer(purchaseLicence(production, request('purchase', { ...purchaseBody(buyer, home, 'samsung', 'one', 'INV-1'), platform: 'browser' })))).toStrictEqual(refusal(400, 'bad_request'));
    expect(await client.trial.count({ where: { tvIdHash: buyer.tvIdHash } })).toBe(0);
    expect(await licences()).toStrictEqual([]);
    expect(samsung.calls).toStrictEqual([]);
    // The browser platform outside production buys from the fake store.
    expect((await answer(purchaseLicence(deps(), request('purchase', { ...purchaseBody(buyer, home, 'fake', 'one', 'fake-7'), platform: 'browser' })))).status).toBe(200);
  });

  it('is refused for an unknown household (404), another auth (401), another secret (401) and a body the protocol refuses (400)', async () => {
    const { tv, home } = await seatedHome();
    // The auth and the secret are stored ones, for their own household and TV.
    const other = await seatedHome();
    expect(await buy(tv, newHome(), 'fake', 'one', 'fake-8')).toStrictEqual(refusal(404, 'not_found'));
    expect(await buy(tv, { ...home, auth: other.home.auth }, 'fake', 'one', 'fake-8')).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await buy({ ...tv, secret: other.tv.secret }, home, 'fake', 'one', 'fake-8')).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await answer(purchaseLicence(deps(), request('purchase', { ...purchaseBody(tv, home, 'fake', 'one', 'fake-8'), country: 'ae' })))).toStrictEqual(refusal(400, 'bad_request'));
    expect(await answer(purchaseLicence(deps(), request('purchase', { ...purchaseBody(tv, home, 'paymentwall', 'one', 'fake-8') })))).toStrictEqual(refusal(400, 'bad_request'));
    // The products before decision 20 are sold no more.
    for (const product of ['pass', 'lifetime']) expect(await buy(tv, home, 'fake', product, 'fake-8'), product).toStrictEqual(refusal(400, 'bad_request'));
    expect(await answer(purchaseLicence(deps(), request('purchase', '{"tvId":')))).toStrictEqual(refusal(400, 'bad_request'));
    expect(await licences()).toStrictEqual([]);
  });
});

describe('a purchase at Samsung', () => {
  it('lists the household’s invoices in the TV’s country, verifies, writes the licence, then applies it', async () => {
    const { tv, home } = await seatedHome();
    samsung.buy('INV-1', home.householdId, 'LABLO_HOME');
    samsung.onApply = async () => {
      // Applied only once the licence is written.
      expect(await licences()).toStrictEqual([row(home.householdId, 'home', 'samsung', 'INV-1', tv)]);
    };
    expect(tokenDoc(await buy(tv, home, 'samsung', 'home', 'INV-1', deps(), undefined, 'SA'))).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, seats: 1 });
    expect(samsung.calls).toStrictEqual(['list SA INV-1', 'verify SA INV-1', 'apply SA INV-1']);
    expect(samsung.invoices.get('INV-1')!.applied).toBe(true);
    expect(await licences()).toStrictEqual([row(home.householdId, 'home', 'samsung', 'INV-1', tv)]);
  });

  it('of a One covers the TV that bought it, with no end', async () => {
    const { tv, home } = await seatedHome();
    samsung.buy('INV-2', home.householdId, 'LABLO_ONE');
    expect(tokenDoc(await buy(tv, home, 'samsung', 'one', 'INV-2'))).toMatchObject({ state: 'licensed', licence: { kind: 'one' }, codeLicence: { kind: 'one', ones: 1 } });
    expect(await licences()).toStrictEqual([row(home.householdId, 'one', 'samsung', 'INV-2', tv)]);
  });

  it('keeps the price Samsung’s list gives (none when unreadable) and the store country whose list it was in (step 98c2); a fake purchase keeps only the request’s geo country (step 94e4)', async () => {
    const { tv, home } = await seatedHome();
    samsung.buy('INV-30', home.householdId, 'LABLO_HOME', { price: { amount: '99.99', currency: 'SAR' } });
    samsung.buy('INV-31', home.householdId, 'LABLO_ONE');
    geo = 'SA';
    expect(tokenDoc(await buy(tv, home, 'samsung', 'home', 'INV-30', deps(), undefined, 'AE'))).toMatchObject({ state: 'licensed' });
    expect(samsung.calls).toStrictEqual(['list AE INV-30', 'verify AE INV-30', 'apply AE INV-30']);
    geo = null;
    expect(tokenDoc(await buy(tv, home, 'samsung', 'one', 'INV-31'))).toMatchObject({ state: 'licensed' });
    geo = 'KW';
    expect(tokenDoc(await buy(tv, home, 'fake', 'one', 'r-30'))).toMatchObject({ state: 'licensed' });
    // A retry writes nothing more, whatever the request's country now.
    geo = 'US';
    expect(tokenDoc(await buy(tv, home, 'samsung', 'home', 'INV-30'))).toMatchObject({ state: 'licensed' });
    expect(await paidColumns()).toStrictEqual([
      { receiptHash: storeRefHash('INV-30'), amount: '99.99', currency: 'SAR', usd: null, country: 'AE' },
      { receiptHash: storeRefHash('INV-31'), amount: null, currency: null, usd: null, country: 'AE' },
      { receiptHash: storeRefHash('r-30'), amount: null, currency: null, usd: null, country: 'KW' },
    ]);
  });

  it('of an upgrade beside the household’s One makes it a Home', async () => {
    const { tv, home } = await seatedHome();
    samsung.buy('INV-12', home.householdId, 'LABLO_ONE');
    samsung.buy('INV-13', home.householdId, 'LABLO_HOME_UPGRADE');
    expect(tokenDoc(await buy(tv, home, 'samsung', 'one', 'INV-12'))).toMatchObject({ licence: { kind: 'one' } });
    clock = T0 + DAY;
    expect(tokenDoc(await buy(tv, home, 'samsung', 'upgrade', 'INV-13'))).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, codeLicence: { kind: 'home' } });
    expect(await licences()).toStrictEqual([row(home.householdId, 'one', 'samsung', 'INV-12', tv), row(home.householdId, 'upgrade', 'samsung', 'INV-13', tv, T0 + DAY)]);
  });

  it('of an upgrade with no One on the code keeps it (a refused one, Samsung’s restore would post again) and it counts for nothing until a One comes (step 90c1)', async () => {
    const { tv, home } = await seatedHome();
    samsung.buy('INV-14', home.householdId, 'LABLO_HOME_UPGRADE');
    samsung.buy('INV-15', home.householdId, 'LABLO_ONE');
    const alone = tokenDoc(await buy(tv, home, 'samsung', 'upgrade', 'INV-14'));
    expect([alone.state === 'licensed', alone.codeLicence]).toStrictEqual([false, undefined]);
    expect(await licences()).toStrictEqual([row(home.householdId, 'upgrade', 'samsung', 'INV-14', tv)]);
    expect(tokenDoc(await buy(tv, home, 'samsung', 'one', 'INV-15'))).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, codeLicence: { kind: 'home' } });
  });

  it('leaves an invoice Samsung lists as applied unapplied again', async () => {
    const { tv, home } = await seatedHome();
    samsung.buy('INV-3', home.householdId, 'LABLO_HOME', { applied: true });
    expect((await buy(tv, home, 'samsung', 'home', 'INV-3')).status).toBe(200);
    expect(samsung.calls).toStrictEqual(['list AE INV-3', 'verify AE INV-3']);
  });

  it('sent again asks Samsung again, keeps one row and applies once', async () => {
    const { tv, home } = await seatedHome();
    samsung.buy('INV-4', home.householdId, 'LABLO_HOME');
    expect((await buy(tv, home, 'samsung', 'home', 'INV-4')).status).toBe(200);
    expect(tokenDoc(await buy(tv, home, 'samsung', 'home', 'INV-4'))).toMatchObject({ state: 'licensed' });
    expect(samsung.calls).toStrictEqual(['list AE INV-4', 'verify AE INV-4', 'apply AE INV-4', 'list AE INV-4', 'verify AE INV-4']);
    expect(await licences()).toHaveLength(1);
  });

  it('is refused when the household’s list has no such invoice (404): another household’s invoice too', async () => {
    const { tv, home } = await seatedHome();
    const other = await seatedHome();
    samsung.buy('INV-5', other.home.householdId, 'LABLO_HOME');
    expect(await buy(tv, home, 'samsung', 'home', 'INV-6')).toStrictEqual(refusal(404, 'not_found'));
    expect(await buy(tv, home, 'samsung', 'home', 'INV-5')).toStrictEqual(refusal(404, 'not_found'));
    expect(samsung.calls).toStrictEqual(['list AE INV-6 (other customer)', 'list AE INV-5 (other customer)']);
    expect(await licences()).toStrictEqual([]);
  });

  it.each([
    ['cancelled', 'LABLO_HOME', 'home', { cancelled: true }],
    ['of another product than the request’s', 'LABLO_ONE', 'home', {}],
    ['of the other product', 'LABLO_HOME', 'one', {}],
    ['of the upgrade for a One', 'LABLO_HOME_UPGRADE', 'one', {}],
    ['of an item that isn’t ours', 'OTHER_APP_ITEM', 'one', {}],
    ['of a product sold before decision 20', 'LABLO_LIFETIME', 'home', {}],
  ])('is refused for an invoice %s (409), unverified, writing nothing', async (_, itemId, product, changes) => {
    const { tv, home } = await seatedHome();
    samsung.buy('INV-7', home.householdId, itemId, changes);
    expect(await buy(tv, home, 'samsung', product, 'INV-7')).toStrictEqual(refusal(409, 'conflict'));
    expect(samsung.calls).toStrictEqual(['list AE INV-7']);
    expect(await licences()).toStrictEqual([]);
  });

  it('answers 503 when Samsung refuses the verify, writing no licence and logging only the code', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { tv, home } = await seatedHome();
    samsung.buy('INV-8', home.householdId, 'LABLO_HOME');
    samsung.verifyFails = new ServiceError('SAMSUNG_DPI_400111');
    expect(await buy(tv, home, 'samsung', 'home', 'INV-8')).toStrictEqual(refusal(503, 'unavailable'));
    expect(await licences()).toStrictEqual([]);
    expect(samsung.calls).toStrictEqual(['list AE INV-8', 'verify AE INV-8']);
    expect(errors.mock.calls).toStrictEqual([['licence: purchase failed (SAMSUNG_DPI_400111)']]);
  });

  it('answers 503 when the apply fails, keeping the licence; the TV’s retry applies it', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { tv, home } = await seatedHome();
    samsung.buy('INV-9', home.householdId, 'LABLO_ONE');
    samsung.applyFails = new ServiceError('SAMSUNG_TIMEOUT');
    expect(await buy(tv, home, 'samsung', 'one', 'INV-9')).toStrictEqual(refusal(503, 'unavailable'));
    expect(await licences()).toStrictEqual([row(home.householdId, 'one', 'samsung', 'INV-9', tv)]);
    samsung.applyFails = null;
    clock = T0 + DAY;
    expect(tokenDoc(await buy(tv, home, 'samsung', 'one', 'INV-9'))).toMatchObject({ state: 'licensed', licence: { kind: 'one' }, codeLicence: { kind: 'one', ones: 1 } });
    expect(samsung.calls).toStrictEqual(['list AE INV-9', 'verify AE INV-9', 'apply AE INV-9', 'list AE INV-9', 'verify AE INV-9', 'apply AE INV-9']);
    expect(await licences()).toStrictEqual([row(home.householdId, 'one', 'samsung', 'INV-9', tv)]);
    expect(errors.mock.calls).toStrictEqual([['licence: purchase failed (SAMSUNG_TIMEOUT)']]);
  });

  it('answers 503 when Samsung isn’t set up, naming the variables, before anything is written; the fake store goes on', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { home } = await seatedHome();
    const buyer = newTv();
    const d = deps({ samsung: unset });
    expect(await buy(buyer, home, 'samsung', 'home', 'INV-10', d)).toStrictEqual(refusal(503, 'unavailable'));
    expect(await client.trial.count({ where: { tvIdHash: buyer.tvIdHash } })).toBe(0);
    expect(errors.mock.calls).toStrictEqual([['licence: purchase failed (LicenceSetupError: Samsung Checkout needs SAMSUNG_DPI_KEY, SAMSUNG_APP_ID and SAMSUNG_DPI_ZONE (RELAY step 34))']]);
    expect((await buy(buyer, home, 'fake', 'home', 'fake-10', d)).status).toBe(200);
  });

  it('lets a failure of the list through as a 503', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { tv, home } = await seatedHome();
    vi.spyOn(samsung, 'findInvoice').mockRejectedValue(new ServiceError('SAMSUNG_HTTP_502'));
    expect(await buy(tv, home, 'samsung', 'home', 'INV-11')).toStrictEqual(refusal(503, 'unavailable'));
    expect(errors.mock.calls).toStrictEqual([['licence: purchase failed (SAMSUNG_HTTP_502)']]);
  });
});

describe('a purchase refused by a block or a freeze (step 94c3a)', () => {
  const issues = () => client.paymentIssue.findMany({ orderBy: { id: 'asc' }, select: { kind: true, store: true, refHash: true, householdId: true, tvIdHash: true, at: true } });

  it('from a blocked TV is verified, kept as a payment issue, never applied, and writes no licence; a restore adds nothing', async () => {
    const { tv, home } = await seatedHome();
    await client.trial.update({ where: { tvIdHash: tv.tvIdHash }, data: { blockedAt: new Date(T0) } });
    samsung.buy('INV-B1', home.householdId, 'LABLO_HOME');
    expect(await buy(tv, home, 'samsung', 'home', 'INV-B1', deps(), undefined, 'SA')).toStrictEqual(refusal(403, 'blocked'));
    expect(samsung.calls).toStrictEqual(['list SA INV-B1', 'verify SA INV-B1']);
    expect(samsung.invoices.get('INV-B1')!.applied).toBe(false);
    expect(await licences()).toStrictEqual([]);
    const issue = { kind: 'blocked', store: 'samsung', refHash: storeRefHash('INV-B1'), householdId: home.householdId, tvIdHash: tv.tvIdHash, at: new Date(T0) };
    expect(await issues()).toStrictEqual([issue]);
    clock += DAY;
    expect(await buy(tv, home, 'samsung', 'home', 'INV-B1', deps(), undefined, 'SA')).toStrictEqual(refusal(403, 'blocked'));
    expect(await issues()).toStrictEqual([issue]);
    expect(await licences()).toStrictEqual([]);
  });

  it('for a frozen household, from a TV the server never saw: the same, and no row for that TV; an invoice not listed is still a 404', async () => {
    const { home } = await seatedHome();
    await client.household.update({ where: { id: home.householdId }, data: { frozenAt: new Date(T0) } });
    const stranger = newTv();
    samsung.buy('INV-B2', home.householdId, 'LABLO_HOME');
    expect(await buy(stranger, home, 'samsung', 'home', 'INV-NONE')).toStrictEqual(refusal(404, 'not_found'));
    expect(await buy(stranger, home, 'samsung', 'home', 'INV-B2')).toStrictEqual(refusal(403, 'blocked'));
    expect(samsung.invoices.get('INV-B2')!.applied).toBe(false);
    expect(await client.trial.count({ where: { tvIdHash: stranger.tvIdHash } })).toBe(0);
    expect(await issues()).toStrictEqual([{ kind: 'blocked', store: 'samsung', refHash: storeRefHash('INV-B2'), householdId: home.householdId, tvIdHash: stranger.tvIdHash, at: new Date(T0) }]);
    expect(await licences()).toStrictEqual([]);
  });
});

describe('Ones bought again (decision 20)', () => {
  it('each count one more One on the code, from either store; a refunded one counts no more; a Home beats them', async () => {
    const { tv, home } = await seatedHome();
    expect(tokenDoc(await buy(tv, home, 'fake', 'one', 'one-1'))).toMatchObject({ licence: { kind: 'one' }, codeLicence: { kind: 'one', ones: 1 } });
    clock = T0 + 100 * DAY;
    expect(tokenDoc(await buy(tv, home, 'fake', 'one', 'one-2'))).toMatchObject({ licence: { kind: 'one' }, codeLicence: { kind: 'one', ones: 2 } });
    samsung.buy('INV-14', home.householdId, 'LABLO_ONE');
    clock = T0 + 200 * DAY;
    expect(tokenDoc(await buy(tv, home, 'samsung', 'one', 'INV-14'))).toMatchObject({ licence: { kind: 'one' }, codeLicence: { kind: 'one', ones: 3 } });
    await client.licence.updateMany({ where: { receiptHash: storeRefHash('one-1') }, data: { refundedAt: new Date(clock) } });
    expect(tokenDoc(await buy(tv, home, 'fake', 'one', 'one-2'))).toMatchObject({ licence: { kind: 'one' }, codeLicence: { kind: 'one', ones: 2 } });
    expect(tokenDoc(await buy(tv, home, 'fake', 'home', 'home-1'))).toMatchObject({ licence: { kind: 'home' }, codeLicence: { kind: 'home' } });
  });
});

describe('the rate limit', () => {
  it('is 20 purchases in 10 minutes from one address, counted before the body is read', async () => {
    expect(LICENCE_LIMITS.purchase).toStrictEqual({ scope: 'licence-purchase', rule: { limit: 20, windowMs: 600_000 } });
    const { tv, home } = await seatedHome();
    for (let i = 0; i < 20; i++) expect((await buy(tv, home, 'fake', 'one', `rate-${i}`, deps(), '192.0.2.7')).status, `purchase ${i}`).toBe(200);
    expect(await answer(purchaseLicence(deps(), request('purchase', '{"tvId":', '192.0.2.7')))).toStrictEqual({ ...refusal(429, 'rate_limited') });
    expect((await buy(tv, home, 'fake', 'one', 'rate-other', deps(), '192.0.2.8')).status).toBe(200);
    clock = T0 + 600_001;
    expect((await buy(tv, home, 'fake', 'one', 'rate-later', deps(), '192.0.2.7')).status).toBe(200);
  });
});

describe('the route', () => {
  const saved = { ...process.env };
  const SAMSUNG_ENV = { SAMSUNG_DPI_KEY: 'test-dpi-key-0123', SAMSUNG_APP_ID: '3201911019876', SAMSUNG_DPI_ZONE: 'PRD' };

  beforeEach(() => {
    process.env.DATABASE_URL = url;
    resetLiveConfig();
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
    const response = purchaseRouteModule.OPTIONS();
    expect([response.status, response.headers.get('access-control-allow-origin'), response.headers.get('access-control-allow-methods'), response.headers.get('access-control-allow-headers')]).toStrictEqual([204, '*', 'POST, OPTIONS', 'content-type']);
  });

  it('answers 503 with CORS when the database is missing, naming the route in the log', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    delete process.env.DATABASE_URL;
    expect(await answer(purchaseRouteModule.POST(request('purchase', purchaseBody(newTv(), newHome(), 'fake', 'one', 'fake-1'))))).toStrictEqual(refusal(503, 'unavailable'));
    expect(errors.mock.calls).toStrictEqual([['live config: read failed (Error)'], ['licence: purchase failed (Error)']]);
  });

  it('answers a Samsung purchase 503 while its env is unset, naming the variables', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    for (const name of Object.keys(SAMSUNG_ENV)) delete process.env[name];
    expect(await answer(purchaseRouteModule.POST(request('purchase', purchaseBody(newTv(), newHome(), 'samsung', 'one', 'INV-1'))))).toStrictEqual(refusal(503, 'unavailable'));
    expect(errors.mock.calls).toStrictEqual([['licence: purchase failed (LicenceSetupError: Samsung Checkout needs SAMSUNG_DPI_KEY, SAMSUNG_APP_ID and SAMSUNG_DPI_ZONE (RELAY step 34))']]);
  });

  /**
   * "The server keeps only hashes" (ADR-016 §G): a fake-store purchase and a Samsung one through
   * the route file, Samsung's DPI played by a scripted `fetch` behind the real client. Every row
   * of every table and every log line is then searched for the TV's id and secret, the household's
   * `auth`, both receipts and the DPI key, as text, as hex and inside any base64 run.
   */
  it('keeps only hashes of the receipts, through the process’s setup and the real DPI client', async () => {
    Object.assign(process.env, SAMSUNG_ENV);
    const logged: string[] = [];
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        logged.push(args.map(String).join(' '));
      });
    }
    const tv = newTv();
    const home = newHome();
    const invoiceId = 'DPI2027011012345';
    const fakeReceipt = 'fake-receipt-Q7';
    const sent: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal('fetch', (async (input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      sent.push({ url: String(input), body });
      const ok = { CPStatus: '100000', CPResult: 'SUCCESS' };
      if (String(input).endsWith('/invoice/list')) {
        return Response.json({ ...ok, CPResult: 'EOF', TotalCount: 1, InvoiceDetails: [{ InvoiceID: invoiceId, ItemID: 'LABLO_HOME', ItemType: 2, CancelStatus: false, AppliedStatus: false }] });
      }
      return Response.json({ ...ok, InvoiceID: invoiceId });
    }) as typeof fetch);
    const post = (body: unknown) => answer(purchaseRouteModule.POST(request('purchase', body)));
    expect((await answer(createHousehold(deps(), request('household', { ...tvBody(tv), ...homeBody(home), label: sealSeatLabel('Living room', home.labelKey) })))).status).toBe(200);
    expect(tokenDoc(await post(purchaseBody(tv, home, 'fake', 'one', fakeReceipt)), DEV_PUBLIC_KEY)).toMatchObject({ state: 'licensed', licence: { kind: 'one' } });
    expect(tokenDoc(await post(purchaseBody(tv, home, 'samsung', 'home', invoiceId, 'US')), DEV_PUBLIC_KEY)).toMatchObject({ state: 'licensed', licence: { kind: 'home' } });
    expect(sent.map((s) => s.url)).toStrictEqual(['list', 'verify', 'apply'].map((call) => `https://checkoutapi.samsungcheckout.com/openapi/invoice/${call}`));
    expect(sent[0]!.body).toStrictEqual({ AppID: SAMSUNG_ENV.SAMSUNG_APP_ID, CustomID: home.householdId, CountryCode: 'US', ItemType: '2', PageNumber: 1, CheckValue: checkValue(SAMSUNG_ENV.SAMSUNG_DPI_KEY, [SAMSUNG_ENV.SAMSUNG_APP_ID, home.householdId, 'US', '2', 1]) });

    const hex = (value: string): string => Buffer.from(value, 'base64url').toString('hex');
    const secrets = [tv.tvId, tv.secret, home.auth];
    const needles = [...secrets, ...secrets.map(hex), invoiceId, fakeReceipt, SAMSUNG_ENV.SAMSUNG_DPI_KEY];
    const parts: string[] = [...logged];
    const tables = await raw.query<{ tablename: string }>(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE '\\_%'`);
    for (const { tablename } of tables.rows) {
      const rows = await raw.query<{ j: unknown }>(`SELECT row_to_json(t) AS j FROM "${tablename}" t`);
      parts.push(JSON.stringify(rows.rows));
    }
    const held = parts.join('\n');
    // The search sees the rows: it finds what they hold, and would find a receipt or a secret.
    expect(held).toContain(storeRefHash(invoiceId));
    expect(held).toContain(storeRefHash(fakeReceipt));
    expect(held).toContain(tokenHash(home.auth)!);
    expect(leaks(`${held}\n${invoiceId}`, needles)).toStrictEqual([invoiceId]);
    expect(leaks(`${held}\n${Buffer.from(fakeReceipt).toString('base64')}`, needles)).toStrictEqual([fakeReceipt]);
    expect(leaks(`${held}\n${hex(tv.secret)}`, needles)).toStrictEqual([hex(tv.secret)]);
    expect(leaks(held, needles)).toStrictEqual([]);
    expect(logged).toStrictEqual([]);
  });
});

describe('the push of a Samsung sale (step 94f6a)', () => {
  /** Deps whose `later` holds each task until `drain` (after the answer) and whose push keeps the events. */
  function pushing() {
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
    });
    const drain = async (): Promise<PaymentEvent[]> => {
      while (tasks.length > 0) await tasks.shift()!();
      return events;
    };
    return { d, events, tasks, drain };
  }

  it('goes after the answer with the product, Samsung, its store country and the price, once: a retry, a restore and the fake store push nothing', async () => {
    const { tv, home } = await seatedHome();
    const { d, events, tasks, drain } = pushing();
    samsung.buy('INV-P1', home.householdId, 'LABLO_HOME', { price: { amount: '99.99', currency: 'SAR' } });
    geo = 'SA';
    expect(tokenDoc(await buy(tv, home, 'samsung', 'home', 'INV-P1', d))).toMatchObject({ state: 'licensed' });
    expect(tasks).toHaveLength(1);
    expect(events).toStrictEqual([]);
    expect(tokenDoc(await buy(tv, home, 'samsung', 'home', 'INV-P1', d))).toMatchObject({ state: 'licensed' });
    expect(tokenDoc(await buy(tv, home, 'fake', 'one', 'r-p1', d))).toMatchObject({ state: 'licensed' });
    expect(await drain()).toStrictEqual([{ kind: 'sale', product: 'home', channel: 'samsung', country: 'AE', amount: '99.99', currency: 'SAR', usd: null }]);
  });

  it('of a blocked TV is a payment issue’s push instead, once', async () => {
    const { tv, home } = await seatedHome();
    const { d, drain } = pushing();
    await client.trial.update({ where: { tvIdHash: tv.tvIdHash }, data: { blockedAt: new Date(T0) } });
    samsung.buy('INV-P2', home.householdId, 'LABLO_ONE');
    expect(await buy(tv, home, 'samsung', 'one', 'INV-P2', d)).toStrictEqual(refusal(403, 'blocked'));
    expect(await buy(tv, home, 'samsung', 'one', 'INV-P2', d)).toStrictEqual(refusal(403, 'blocked'));
    expect(await drain()).toStrictEqual([{ kind: 'issue', issue: 'blocked', store: 'samsung' }]);
  });
});
