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
import { createHousehold, joinHousehold, LICENCE_LIMITS, LICENCE_PASS_MS, licenceRoute, purchaseLicence } from '../src/server/licence';
import { LicenceSetupError, resetLicenceSetup } from '../src/server/licence-setup';
import { MemoryRateLimiter } from '../src/server/rate-limit';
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
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);
const DAY = 86_400_000;
const YEAR = 365 * DAY;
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
}

/** Samsung Checkout as the route sees it: the invoices bought, and every call made. */
class FakeSamsung implements SamsungCheckout {
  readonly invoices = new Map<string, Bought>();
  readonly calls: string[] = [];
  verifyFails: Error | null = null;
  applyFails: Error | null = null;
  /** Runs inside `apply`, before it marks the invoice applied (the test reads the rows there). */
  onApply: (() => Promise<void>) | null = null;

  buy(invoiceId: string, customId: string, itemId = 'LABLO_PASS_1Y', changes: Partial<Bought> = {}): void {
    this.invoices.set(invoiceId, { customId, itemId, cancelled: false, applied: false, ...changes });
  }

  async findInvoice(customId: string, country: string, invoiceId: string): Promise<SamsungInvoice | null> {
    this.calls.push(`list ${country} ${invoiceId}${customId === this.invoices.get(invoiceId)?.customId ? '' : ' (other customer)'}`);
    const found = this.invoices.get(invoiceId);
    return found === undefined || found.customId !== customId ? null : { invoiceId, itemId: found.itemId, cancelled: found.cancelled, applied: found.applied };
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
function request(path: string, body: unknown, ip?: string): Request {
  addresses += 1;
  const headers = { 'x-forwarded-for': ip ?? `203.0.113.${addresses % 250}`, 'content-type': 'application/json' };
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

const licences = () => client.licence.findMany({ orderBy: { id: 'asc' }, select: { householdId: true, tvIdHash: true, kind: true, until: true, store: true, receiptHash: true, voucherHash: true, refundedAt: true, createdAt: true } });
const row = (householdId: string, kind: string, store: string, receipt: string, at = T0) => ({
  householdId,
  tvIdHash: null,
  kind,
  until: kind === 'lifetime' ? null : new Date(at + LICENCE_PASS_MS),
  store,
  receiptHash: storeRefHash(receipt),
  voucherHash: null,
  refundedAt: null,
  createdAt: new Date(at),
});

async function wipe(): Promise<void> {
  for (const table of ['Licence', 'Seat', 'Household', 'Voucher', 'Trial']) await raw.query(`DELETE FROM "${table}"`);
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
});

afterEach(() => vi.restoreAllMocks());

describe('a purchase in the fake store', () => {
  it('gives the household a lifetime licence, kept with the receipt’s hash: the seated TV is licensed', async () => {
    const { tv, home } = await seatedHome(locked());
    expect(tokenDoc(await buy(tv, home, 'fake', 'lifetime', 'fake-1_A', locked()))).toStrictEqual({
      v: 1,
      tvIdHash: tv.tvIdHash,
      state: 'licensed',
      licence: { kind: 'lifetime' },
      seats: 1,
      serverNow: T0,
      expiresAt: T0 + 7 * DAY,
      codeLicence: { kind: 'home' },
    });
    expect(await licences()).toStrictEqual([row(home.householdId, 'lifetime', 'fake', 'fake-1_A')]);
    // The TV that bought it (decision 20): the one a One covers.
    expect(await client.licence.findMany({ select: { coveredTvIdHash: true } })).toStrictEqual([{ coveredTvIdHash: tv.tvIdHash }]);
    expect(samsung.calls).toStrictEqual([]);
  });

  it('of a pass gives a year from now', async () => {
    const { tv, home } = await seatedHome();
    clock = T0 + DAY;
    expect(tokenDoc(await buy(tv, home, 'fake', 'pass', 'fake-2'))).toMatchObject({ state: 'licensed', licence: { kind: 'pass', until: T0 + DAY + YEAR } });
    expect(await licences()).toStrictEqual([row(home.householdId, 'pass', 'fake', 'fake-2', T0 + DAY)]);
  });

  it('sent again (a lost answer) answers the token and writes nothing more, whatever product it names', async () => {
    const { tv, home } = await seatedHome();
    expect((await buy(tv, home, 'fake', 'pass', 'fake-3')).status).toBe(200);
    clock = T0 + DAY;
    expect(tokenDoc(await buy(tv, home, 'fake', 'pass', 'fake-3'))).toMatchObject({ state: 'licensed', licence: { kind: 'pass', until: T0 + YEAR } });
    expect(tokenDoc(await buy(tv, home, 'fake', 'lifetime', 'fake-3'))).toMatchObject({ state: 'licensed', licence: { kind: 'pass', until: T0 + YEAR } });
    expect(await licences()).toStrictEqual([row(home.householdId, 'pass', 'fake', 'fake-3')]);
  });

  it('with a receipt another household holds is refused (409), writing nothing', async () => {
    const one = await seatedHome();
    const two = await seatedHome();
    expect((await buy(one.tv, one.home, 'fake', 'lifetime', 'fake-4')).status).toBe(200);
    expect(await buy(two.tv, two.home, 'fake', 'lifetime', 'fake-4')).toStrictEqual(refusal(409, 'conflict'));
    expect(await licences()).toStrictEqual([row(one.home.householdId, 'lifetime', 'fake', 'fake-4')]);
  });

  it('by a TV not seated there: the household’s licence; the TV’s own token shows it once it joins', async () => {
    const { home } = await seatedHome(locked());
    const buyer = newTv();
    expect(tokenDoc(await buy(buyer, home, 'fake', 'lifetime', 'fake-5', locked()))).toMatchObject({ state: 'trial', seats: 0 });
    expect(await licences()).toStrictEqual([row(home.householdId, 'lifetime', 'fake', 'fake-5')]);
    expect(tokenDoc(await join(buyer, home, locked()))).toMatchObject({ state: 'licensed', seats: 2 });
  });

  it('registers a TV that never checked, with the platform it names', async () => {
    const { home } = await seatedHome();
    const buyer = newTv();
    expect((await buy(buyer, home, 'fake', 'pass', 'fake-6')).status).toBe(200);
    expect(await client.trial.findUnique({ where: { tvIdHash: buyer.tvIdHash }, select: { platform: true, firstSeen: true } })).toStrictEqual({ platform: 'tizen', firstSeen: new Date(T0) });
  });

  it('is refused in production (400), as the browser platform is, writing nothing', async () => {
    const { home } = await seatedHome();
    const buyer = newTv();
    const production = deps({ production: true });
    expect(await buy(buyer, home, 'fake', 'lifetime', 'fake-7', production)).toStrictEqual(refusal(400, 'bad_request'));
    expect(await answer(purchaseLicence(production, request('purchase', { ...purchaseBody(buyer, home, 'samsung', 'pass', 'INV-1'), platform: 'browser' })))).toStrictEqual(refusal(400, 'bad_request'));
    expect(await client.trial.count({ where: { tvIdHash: buyer.tvIdHash } })).toBe(0);
    expect(await licences()).toStrictEqual([]);
    expect(samsung.calls).toStrictEqual([]);
    // The browser platform outside production buys from the fake store.
    expect((await answer(purchaseLicence(deps(), request('purchase', { ...purchaseBody(buyer, home, 'fake', 'pass', 'fake-7'), platform: 'browser' })))).status).toBe(200);
  });

  it('is refused for an unknown household (404), another auth (401), another secret (401) and a body the protocol refuses (400)', async () => {
    const { tv, home } = await seatedHome();
    expect(await buy(tv, newHome(), 'fake', 'pass', 'fake-8')).toStrictEqual(refusal(404, 'not_found'));
    expect(await buy(tv, { ...home, auth: newHome().auth }, 'fake', 'pass', 'fake-8')).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await buy({ ...tv, secret: newTv().secret }, home, 'fake', 'pass', 'fake-8')).toStrictEqual(refusal(401, 'unauthorized'));
    expect(await answer(purchaseLicence(deps(), request('purchase', { ...purchaseBody(tv, home, 'fake', 'pass', 'fake-8'), country: 'ae' })))).toStrictEqual(refusal(400, 'bad_request'));
    expect(await answer(purchaseLicence(deps(), request('purchase', { ...purchaseBody(tv, home, 'paymentwall', 'pass', 'fake-8') })))).toStrictEqual(refusal(400, 'bad_request'));
    expect(await answer(purchaseLicence(deps(), request('purchase', '{"tvId":')))).toStrictEqual(refusal(400, 'bad_request'));
    expect(await licences()).toStrictEqual([]);
  });
});

describe('a purchase at Samsung', () => {
  it('lists the household’s invoices in the TV’s country, verifies, writes the licence, then applies it', async () => {
    const { tv, home } = await seatedHome();
    samsung.buy('INV-1', home.householdId, 'LABLO_LIFETIME');
    samsung.onApply = async () => {
      // Applied only once the licence is written.
      expect(await licences()).toStrictEqual([row(home.householdId, 'lifetime', 'samsung', 'INV-1')]);
    };
    expect(tokenDoc(await buy(tv, home, 'samsung', 'lifetime', 'INV-1', deps(), undefined, 'SA'))).toMatchObject({ state: 'licensed', licence: { kind: 'lifetime' }, seats: 1 });
    expect(samsung.calls).toStrictEqual(['list SA INV-1', 'verify SA INV-1', 'apply SA INV-1']);
    expect(samsung.invoices.get('INV-1')!.applied).toBe(true);
    expect(await licences()).toStrictEqual([row(home.householdId, 'lifetime', 'samsung', 'INV-1')]);
  });

  it('of a pass gives a year from now', async () => {
    const { tv, home } = await seatedHome();
    samsung.buy('INV-2', home.householdId, 'LABLO_PASS_1Y');
    expect(tokenDoc(await buy(tv, home, 'samsung', 'pass', 'INV-2'))).toMatchObject({ state: 'licensed', licence: { kind: 'pass', until: T0 + YEAR } });
  });

  it('leaves an invoice Samsung lists as applied unapplied again', async () => {
    const { tv, home } = await seatedHome();
    samsung.buy('INV-3', home.householdId, 'LABLO_LIFETIME', { applied: true });
    expect((await buy(tv, home, 'samsung', 'lifetime', 'INV-3')).status).toBe(200);
    expect(samsung.calls).toStrictEqual(['list AE INV-3', 'verify AE INV-3']);
  });

  it('sent again asks Samsung again, keeps one row and applies once', async () => {
    const { tv, home } = await seatedHome();
    samsung.buy('INV-4', home.householdId, 'LABLO_LIFETIME');
    expect((await buy(tv, home, 'samsung', 'lifetime', 'INV-4')).status).toBe(200);
    expect(tokenDoc(await buy(tv, home, 'samsung', 'lifetime', 'INV-4'))).toMatchObject({ state: 'licensed' });
    expect(samsung.calls).toStrictEqual(['list AE INV-4', 'verify AE INV-4', 'apply AE INV-4', 'list AE INV-4', 'verify AE INV-4']);
    expect(await licences()).toHaveLength(1);
  });

  it('is refused when the household’s list has no such invoice (404): another household’s invoice too', async () => {
    const { tv, home } = await seatedHome();
    const other = await seatedHome();
    samsung.buy('INV-5', other.home.householdId, 'LABLO_LIFETIME');
    expect(await buy(tv, home, 'samsung', 'lifetime', 'INV-6')).toStrictEqual(refusal(404, 'not_found'));
    expect(await buy(tv, home, 'samsung', 'lifetime', 'INV-5')).toStrictEqual(refusal(404, 'not_found'));
    expect(samsung.calls).toStrictEqual(['list AE INV-6 (other customer)', 'list AE INV-5 (other customer)']);
    expect(await licences()).toStrictEqual([]);
  });

  it.each([
    ['cancelled', 'LABLO_LIFETIME', 'lifetime', { cancelled: true }],
    ['of another product than the request’s', 'LABLO_PASS_1Y', 'lifetime', {}],
    ['of the other product', 'LABLO_LIFETIME', 'pass', {}],
    ['of an item that isn’t ours', 'OTHER_APP_ITEM', 'pass', {}],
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
    samsung.buy('INV-8', home.householdId, 'LABLO_LIFETIME');
    samsung.verifyFails = new ServiceError('SAMSUNG_DPI_400111');
    expect(await buy(tv, home, 'samsung', 'lifetime', 'INV-8')).toStrictEqual(refusal(503, 'unavailable'));
    expect(await licences()).toStrictEqual([]);
    expect(samsung.calls).toStrictEqual(['list AE INV-8', 'verify AE INV-8']);
    expect(errors.mock.calls).toStrictEqual([['licence: purchase failed (SAMSUNG_DPI_400111)']]);
  });

  it('answers 503 when the apply fails, keeping the licence; the TV’s retry applies it', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { tv, home } = await seatedHome();
    samsung.buy('INV-9', home.householdId, 'LABLO_PASS_1Y');
    samsung.applyFails = new ServiceError('SAMSUNG_TIMEOUT');
    expect(await buy(tv, home, 'samsung', 'pass', 'INV-9')).toStrictEqual(refusal(503, 'unavailable'));
    expect(await licences()).toStrictEqual([row(home.householdId, 'pass', 'samsung', 'INV-9')]);
    samsung.applyFails = null;
    clock = T0 + DAY;
    expect(tokenDoc(await buy(tv, home, 'samsung', 'pass', 'INV-9'))).toMatchObject({ state: 'licensed', licence: { kind: 'pass', until: T0 + YEAR } });
    expect(samsung.calls).toStrictEqual(['list AE INV-9', 'verify AE INV-9', 'apply AE INV-9', 'list AE INV-9', 'verify AE INV-9', 'apply AE INV-9']);
    expect(await licences()).toStrictEqual([row(home.householdId, 'pass', 'samsung', 'INV-9')]);
    expect(errors.mock.calls).toStrictEqual([['licence: purchase failed (SAMSUNG_TIMEOUT)']]);
  });

  it('answers 503 when Samsung isn’t set up, naming the variables, before anything is written; the fake store goes on', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { home } = await seatedHome();
    const buyer = newTv();
    const d = deps({ samsung: unset });
    expect(await buy(buyer, home, 'samsung', 'lifetime', 'INV-10', d)).toStrictEqual(refusal(503, 'unavailable'));
    expect(await client.trial.count({ where: { tvIdHash: buyer.tvIdHash } })).toBe(0);
    expect(errors.mock.calls).toStrictEqual([['licence: purchase failed (LicenceSetupError: Samsung Checkout needs SAMSUNG_DPI_KEY, SAMSUNG_APP_ID and SAMSUNG_DPI_ZONE (RELAY step 34))']]);
    expect((await buy(buyer, home, 'fake', 'lifetime', 'fake-10', d)).status).toBe(200);
  });

  it('lets a failure of the list through as a 503', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { tv, home } = await seatedHome();
    vi.spyOn(samsung, 'findInvoice').mockRejectedValue(new ServiceError('SAMSUNG_HTTP_502'));
    expect(await buy(tv, home, 'samsung', 'lifetime', 'INV-11')).toStrictEqual(refusal(503, 'unavailable'));
    expect(errors.mock.calls).toStrictEqual([['licence: purchase failed (SAMSUNG_HTTP_502)']]);
  });
});

describe('passes bought again (step 71c1)', () => {
  it('add a year to the latest end; a refunded one takes its year back; lifetime beats them', async () => {
    const { tv, home } = await seatedHome();
    expect((await buy(tv, home, 'fake', 'pass', 'pass-1')).status).toBe(200);
    clock = T0 + 100 * DAY;
    expect(tokenDoc(await buy(tv, home, 'fake', 'pass', 'pass-2'))).toMatchObject({ licence: { kind: 'pass', until: T0 + 2 * YEAR } });
    samsung.buy('INV-12', home.householdId, 'LABLO_PASS_1Y');
    clock = T0 + 200 * DAY;
    expect(tokenDoc(await buy(tv, home, 'samsung', 'pass', 'INV-12'))).toMatchObject({ licence: { kind: 'pass', until: T0 + 3 * YEAR } });
    await client.licence.updateMany({ where: { receiptHash: storeRefHash('pass-1') }, data: { refundedAt: new Date(clock) } });
    expect(tokenDoc(await buy(tv, home, 'fake', 'pass', 'pass-2'))).toMatchObject({ licence: { kind: 'pass', until: T0 + 100 * DAY + 2 * YEAR } });
    expect(tokenDoc(await buy(tv, home, 'fake', 'lifetime', 'life-1'))).toMatchObject({ licence: { kind: 'lifetime' } });
  });

  it('after the last one ended start on their own day', async () => {
    const { tv, home } = await seatedHome();
    expect((await buy(tv, home, 'fake', 'pass', 'pass-3')).status).toBe(200);
    clock = T0 + 400 * DAY;
    expect(tokenDoc(await buy(tv, home, 'fake', 'pass', 'pass-4'))).toMatchObject({ licence: { kind: 'pass', until: T0 + 400 * DAY + YEAR } });
  });
});

describe('the rate limit', () => {
  it('is 20 purchases in 10 minutes from one address, counted before the body is read', async () => {
    expect(LICENCE_LIMITS.purchase).toStrictEqual({ scope: 'licence-purchase', rule: { limit: 20, windowMs: 600_000 } });
    const { tv, home } = await seatedHome();
    for (let i = 0; i < 20; i++) expect((await buy(tv, home, 'fake', 'pass', `rate-${i}`, deps(), '192.0.2.7')).status, `purchase ${i}`).toBe(200);
    expect(await answer(purchaseLicence(deps(), request('purchase', '{"tvId":', '192.0.2.7')))).toStrictEqual({ ...refusal(429, 'rate_limited') });
    expect((await buy(tv, home, 'fake', 'pass', 'rate-other', deps(), '192.0.2.8')).status).toBe(200);
    clock = T0 + 600_001;
    expect((await buy(tv, home, 'fake', 'pass', 'rate-later', deps(), '192.0.2.7')).status).toBe(200);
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
    const response = purchaseRouteModule.OPTIONS();
    expect([response.status, response.headers.get('access-control-allow-origin'), response.headers.get('access-control-allow-methods'), response.headers.get('access-control-allow-headers')]).toStrictEqual([204, '*', 'POST, OPTIONS', 'content-type']);
  });

  it('answers 503 with CORS when the database is missing, naming the route in the log', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    delete process.env.DATABASE_URL;
    expect(await answer(purchaseRouteModule.POST(request('purchase', purchaseBody(newTv(), newHome(), 'fake', 'pass', 'fake-1'))))).toStrictEqual(refusal(503, 'unavailable'));
    expect(errors.mock.calls).toStrictEqual([['licence: purchase failed (Error)']]);
  });

  it('answers a Samsung purchase 503 while its env is unset, naming the variables', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    for (const name of Object.keys(SAMSUNG_ENV)) delete process.env[name];
    expect(await answer(purchaseRouteModule.POST(request('purchase', purchaseBody(newTv(), newHome(), 'samsung', 'pass', 'INV-1'))))).toStrictEqual(refusal(503, 'unavailable'));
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
        return Response.json({ ...ok, CPResult: 'EOF', TotalCount: 1, InvoiceDetails: [{ InvoiceID: invoiceId, ItemID: 'LABLO_LIFETIME', ItemType: 2, CancelStatus: false, AppliedStatus: false }] });
      }
      return Response.json({ ...ok, InvoiceID: invoiceId });
    }) as typeof fetch);
    const post = (body: unknown) => answer(purchaseRouteModule.POST(request('purchase', body)));
    expect((await answer(createHousehold(deps(), request('household', { ...tvBody(tv), ...homeBody(home), label: sealSeatLabel('Living room', home.labelKey) })))).status).toBe(200);
    expect(tokenDoc(await post(purchaseBody(tv, home, 'fake', 'pass', fakeReceipt)), DEV_PUBLIC_KEY)).toMatchObject({ state: 'licensed' });
    expect(tokenDoc(await post(purchaseBody(tv, home, 'samsung', 'lifetime', invoiceId, 'US')), DEV_PUBLIC_KEY)).toMatchObject({ state: 'licensed', licence: { kind: 'lifetime' } });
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
