import { createHash, randomBytes } from 'node:crypto';
import type { HouseholdKeys, LicenceKeys } from '@lablo/crypto';
import { householdKeys, licenceKeys, sealSeatLabel, signKeyPairFromSeed, toBase64Url } from '@lablo/crypto';
import type { LicencePolicy, LicenceTokenDoc } from '@lablo/protocol';
import { licenceTokenDocSchema, licenceTokenResponseSchema } from '@lablo/protocol';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { redItems } from '../admin/home';
import { refundLicences } from '../admin/licence-admin';
import { moveLicencesIn, moveScope } from '../admin/moving';
import type { PrismaClient } from '../src/generated/prisma/client';
import { createDb } from '../src/server/db';
import type { LicenceDeps } from '../src/server/licence';
import { askRefund, checkLicence, createHousehold, joinHousehold, licenceRoute, ORDER_LATE_MS, paymentwallPingback, purchaseLicence, redeemLicence, refundUntil, startPayment, voucherHash } from '../src/server/licence';
import type { PaymentEvent } from '../src/server/payment-alerts';
import { resetPriceBook } from '../src/server/price-book';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import { storeRefHash } from '../src/server/stores/products';
import { AGREED_NOW } from './web-db';

/**
 * After a payment (docs/runbooks/licence.md): what the server can't settle by itself waits for a person
 * on the panel's red list, once; a buyer asks for the money back from the TV, where the country of the
 * purchase gives it and in its days; a licence that moved to another Lablo code still gets its refund.
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const DAY = 86_400_000;
const T0 = Date.UTC(2027, 5, 1, 9, 0, 0);
let clock: number;
let limiter: MemoryRateLimiter;
let pushed: PaymentEvent[];
let tasks: (() => Promise<void>)[];

const PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(9));
const SIGNER = { publicKey: toBase64Url(PAIR.publicKey), secretKey: PAIR.secretKey };
const SECRET = 'test-pingback-secret-after';
const PAYMENTWALL = '216.127.71.12';
const POLICY: LicencePolicy = { rules: [{ id: 'all', match: {}, lock: true, from: T0 - 100 * DAY }], trialDays: 42, graceDays: 60, tokenKeys: [SIGNER.publicKey] };

const deps = (changes: Partial<LicenceDeps> = {}): LicenceDeps => ({
  db: () => client,
  limiter,
  rateSecret: 'r'.repeat(32),
  now: () => clock,
  signer: SIGNER,
  policy: POLICY,
  production: false,
  samsung: () => {
    throw new Error('no Samsung purchase here');
  },
  paymentwall: () => ({ projectKey: 'test-project-key-after', secretKey: SECRET }),
  later: (task) => void tasks.push(task),
  alerts: { push: (event) => Promise.resolve(void pushed.push(event)) },
  ...changes,
});
/** Runs what the routes left for after their answer. */
async function settle(): Promise<void> {
  for (const task of tasks.splice(0)) await task();
}

const APP = { platform: 'webos', appVersion: '1.2.0' };
const newTv = (): LicenceKeys => licenceKeys(new Uint8Array(randomBytes(32)));
const newHome = (): HouseholdKeys => householdKeys(new Uint8Array(randomBytes(32)));
const tvBody = (tv: LicenceKeys) => ({ tvId: tv.tvId, secret: tv.secret, ...APP });
const homeBody = (home: HouseholdKeys) => ({ householdId: home.householdId, auth: home.auth });

let addresses = 0;
function post(path: string, body: unknown, country: string | null = null): Request {
  addresses += 1;
  const headers: Record<string, string> = { 'x-forwarded-for': `203.0.113.${addresses % 250}`, 'content-type': 'application/json' };
  if (country !== null) headers['x-vercel-ip-country'] = country;
  return new Request(`https://lablo.example/v1/licence/${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
}
interface Answer {
  readonly status: number;
  readonly error?: string;
  readonly doc?: LicenceTokenDoc;
}
async function read(response: Response): Promise<Answer> {
  const body = (await response.json()) as { error?: string };
  return response.status === 200 ? { status: 200, doc: licenceTokenDocSchema.parse(JSON.parse(licenceTokenResponseSchema.parse(body).doc)) } : { status: response.status, error: body.error! };
}
const check = async (tv: LicenceKeys, country: string | null = null): Promise<LicenceTokenDoc> => (await read(await checkLicence(deps(), post('check', tvBody(tv), country)))).doc!;
const ask = async (tv: LicenceKeys): Promise<Answer> => read(await askRefund(deps(), post('refund-request', tvBody(tv))));
const create = async (tv: LicenceKeys, home: HouseholdKeys): Promise<Answer> => read(await createHousehold(deps(), post('household', { ...tvBody(tv), ...homeBody(home), label: sealSeatLabel('Living room', home.labelKey) })));
const join = async (tv: LicenceKeys, home: HouseholdKeys): Promise<Answer> => read(await joinHousehold(deps(), post('seat', { ...tvBody(tv), ...homeBody(home), label: sealSeatLabel('Bedroom', home.labelKey) })));
const redeem = async (tv: LicenceKeys, code: string, country: string): Promise<Answer> => read(await redeemLicence(deps(), post('redeem', { ...tvBody(tv), code }, country)));
/** A purchase in the fake store, made from `country`. */
const buy = async (tv: LicenceKeys, home: HouseholdKeys, product: 'one' | 'home' | 'upgrade', receipt: string, country: string | null): Promise<Answer> =>
  read(await purchaseLicence(deps(), post('purchase', { ...tvBody(tv), ...homeBody(home), country: 'US', store: 'fake', product, receipt }, country)));
/** A TV with a Lablo code of its own. */
async function seated(): Promise<{ tv: LicenceKeys; home: HouseholdKeys }> {
  const made = { tv: newTv(), home: newHome() };
  expect((await create(made.tv, made.home)).status).toBe(200);
  return made;
}

const PRODUCT_IDS = { one: 'LABLO_ONE', home: 'LABLO_HOME', upgrade: 'LABLO_HOME_UPGRADE', other: 'GOLD' } as const;
async function pingback(uid: string, product: keyof typeof PRODUCT_IDS, ref: string, type: '0' | '2' = '0', extra: Record<string, string> = {}, db: () => PrismaClient = () => client): Promise<number> {
  const values: Record<string, string> = { uid, goodsid: PRODUCT_IDS[product], slength: '', speriod: '', type, ref, sign_version: '3', ...(type === '0' ? { REVENUE_PAYMENT: '24.99' } : {}), ...extra };
  const base = Object.keys(values)
    .sort()
    .map((name) => `${name}=${values[name]}`)
    .join('');
  const query = new URLSearchParams({ ...values, sig: createHash('sha256').update(base + SECRET, 'utf8').digest('hex') }).toString();
  const request = new Request(`https://lablo.example/v1/licence/paymentwall?${query}`, { headers: { 'x-forwarded-for': PAYMENTWALL } });
  return (await licenceRoute('paymentwall', (got) => paymentwallPingback(got, request), () => deps({ db }), {})).status;
}

const issues = () => client.paymentIssue.findMany({ orderBy: { id: 'asc' }, select: { kind: true, store: true, refHash: true, householdId: true, tvIdHash: true, amount: true, currency: true } });
const issue = (kind: string, ref: string, more: object = {}) => ({ kind, store: 'paymentwall', refHash: storeRefHash(ref), householdId: null, tvIdHash: null, amount: null, currency: null, ...more });
/** A red kind's items on the panel's home, newest first: where each leads, and its note. */
const red = async (kind: 'red-refund-asked' | 'red-unknown-order' | 'red-paid-late' | 'red-upgrade-alone') => (await redItems(client))[kind].map((item) => ({ link: item.link, note: item.note }));
const links = async (kind: Parameters<typeof red>[0]) => (await red(kind)).map((item) => item.link);
const refundedAt = async (store: string, ref: string) => (await client.licence.findUniqueOrThrow({ where: { store_receiptHash: { store, receiptHash: storeRefHash(ref) } }, select: { refundedAt: true } })).refundedAt;
const move = (from: Parameters<typeof moveLicencesIn>[1], to: string) => client.$transaction((tx) => moveLicencesIn(tx, from, to, null));

/** A website order made `ago` before now; `mail`: its buyer gave an address, and its code waits to be mailed or was. */
async function order(product: 'one' | 'home', country: string, mail: 'waiting' | 'sent' | null = null, ago = 0): Promise<{ id: string; code: string }> {
  const id = `o${randomBytes(16).toString('hex')}`;
  const code = randomBytes(6).toString('hex').toUpperCase();
  await client.webOrder.create({ data: { id, kind: product, codeHash: voucherHash(code), createdAt: new Date(clock - ago), amount: '12.99', currency: 'USD', country } });
  if (mail !== null) await client.buyerMail.create({ data: { id: toBase64Url(new Uint8Array(randomBytes(16))), email: 'buyer@example.com', lang: 'en', orderId: id, gift: false, sealedCode: mail === 'waiting' ? 'sealed' : null } });
  return { id, code };
}

async function wipe(): Promise<void> {
  for (const table of ['BuyerMail', 'WebOrder', 'Licence', 'Seat', 'PaymentStart', 'PaymentIssue', 'Household', 'Voucher', 'Trial', 'PriceFloor']) await raw.query(`DELETE FROM "${table}"`);
  resetPriceBook();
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
  pushed = [];
  tasks = [];
  for (const method of ['info', 'warn'] as const) vi.spyOn(console, method).mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('a payment nobody got a licence for', () => {
  it('is kept once as unknown_order with what was paid, and answers 404 as before', async () => {
    const { home } = await seated();
    const stranger = newHome().householdId;
    const lost = `o${'a'.repeat(32)}`;
    for (let i = 0; i < 2; i++) {
      expect(await pingback(stranger, 'home', 'u1')).toBe(404);
      expect(await pingback(lost, 'home', 'u2', '0', { PAID_AMOUNT: '93.50', PAID_CURRENCY: 'SAR' })).toBe(404);
      expect(await pingback(home.householdId, 'other', 'u3')).toBe(404);
    }
    // Another product than the order's.
    expect(await pingback((await order('one', 'US')).id, 'home', 'u4')).toBe(404);
    const usd = { amount: '24.99', currency: 'USD' };
    expect(await issues()).toStrictEqual([issue('unknown_order', 'u1', usd), issue('unknown_order', 'u2', { amount: '93.50', currency: 'SAR' }), issue('unknown_order', 'u3', usd), issue('unknown_order', 'u4', usd)]);
    expect(await red('red-unknown-order')).toHaveLength(4);
    expect((await red('red-unknown-order'))[2]).toStrictEqual({ link: null, note: `paymentwall ${storeRefHash('u2').slice(0, 8)}, 93.50 SAR` });
    await settle();
    expect(pushed).toStrictEqual(Array.from({ length: 4 }, () => ({ kind: 'issue', issue: 'unknown_order', store: 'paymentwall' })));
  });

  it('keeps none for a test payment or for a refund', async () => {
    expect(await pingback(newHome().householdId, 'home', 'u5', '0', { is_test: '1' })).toBe(200);
    expect(await pingback(newHome().householdId, 'home', 'u6', '2')).toBe(404);
    expect(await issues()).toStrictEqual([]);
  });
});

describe('a refund and its purchase told at once', () => {
  it('ends the licence though the purchase was written after the refund looked for it', async () => {
    const { home } = await seated();
    let between = true;
    // Just before the refund writes its own row, the purchase's pingback runs whole.
    const racing = new Proxy(client, {
      get: (target, name) => {
        if (name !== 'licence') return Reflect.get(target, name) as unknown;
        return new Proxy(target.licence, {
          get: (licence, call) => {
            if (call !== 'createMany' || !between) return Reflect.get(licence, call) as unknown;
            return async (args: Parameters<typeof licence.createMany>[0]) => {
              between = false;
              expect(await pingback(home.householdId, 'one', 'race')).toBe(200);
              return licence.createMany(args);
            };
          },
        });
      },
    });
    expect(await pingback(home.householdId, 'one', 'race', '2', {}, () => racing)).toBe(200);
    expect(between).toBe(false);
    expect(await refundedAt('paymentwall', 'race')).toStrictEqual(new Date(T0));
    await settle();
    expect(pushed.map((event) => event.kind).sort()).toStrictEqual(['refund', 'sale']);
  });
});

describe('a website order paid late', () => {
  it('is kept as paid_late once its code can’t be mailed any more, and the code works all the same', async () => {
    expect(ORDER_LATE_MS).toBe(7 * DAY);
    const inTime = await order('home', 'US', null, ORDER_LATE_MS);
    const late = await order('home', 'US', null, ORDER_LATE_MS + 1);
    const waiting = await order('home', 'US', 'waiting', 20 * DAY);
    const gone = await order('home', 'US', 'sent', 20 * DAY);
    for (const [{ id }, ref] of [[inTime, 'l1'], [late, 'l2'], [waiting, 'l3'], [gone, 'l4'], [late, 'l2']] as const) expect(await pingback(id, 'home', ref)).toBe(200);
    const paid = { amount: '12.99', currency: 'USD' };
    expect(await issues()).toStrictEqual([issue('paid_late', 'l2', paid), issue('paid_late', 'l4', paid)]);
    // The order's own page, where its code is.
    expect(await links('red-paid-late')).toStrictEqual([`/order/${gone.id}`, `/order/${late.id}`]);
    expect((await redeem(newTv(), late.code, 'US')).status).toBe(200);
    // Refunded, it needs nobody any more.
    expect(await pingback(late.id, 'home', 'l2', '2')).toBe(200);
    expect(await links('red-paid-late')).toStrictEqual([`/order/${gone.id}`]);
  });
});

describe('a One paid back beside a paid upgrade', () => {
  it('told by Paymentwall: the upgrade is on the red list with its amount, once, and pushed', async () => {
    const { home } = await seated();
    expect(await pingback(home.householdId, 'one', 'r1')).toBe(200);
    expect(await pingback(home.householdId, 'upgrade', 'r2', '0', { PAID_AMOUNT: '12.00', PAID_CURRENCY: 'USD' })).toBe(200);
    expect(await red('red-upgrade-alone')).toStrictEqual([]);
    for (const at of [T0 + 1, T0 + 2]) {
      clock = at;
      expect(await pingback(home.householdId, 'one', 'r1', '2')).toBe(200);
    }
    expect(await red('red-upgrade-alone')).toStrictEqual([{ link: `/household/${home.householdId}`, note: 'upgrade, 12.00 USD' }]);
    await settle();
    expect(pushed.filter((event) => event.kind === 'issue')).toStrictEqual([{ kind: 'issue', issue: 'upgrade_alone', store: 'paymentwall' }]);
  });

  it('told for the website order whose code gave the One', async () => {
    const { tv, home } = await seated();
    const { id, code } = await order('one', 'US');
    expect(await pingback(id, 'one', 'r3')).toBe(200);
    expect((await redeem(tv, code, 'US')).status).toBe(200);
    await client.licence.create({ data: { householdId: home.householdId, kind: 'upgrade', store: 'samsung', receiptHash: storeRefHash('r4') } });
    await settle();
    pushed = [];
    expect(await pingback(id, 'one', 'r3', '2')).toBe(200);
    expect(await red('red-upgrade-alone')).toStrictEqual([{ link: `/household/${home.householdId}`, note: 'upgrade' }]);
    await settle();
    expect(pushed.filter((event) => event.kind === 'issue')).toStrictEqual([{ kind: 'issue', issue: 'upgrade_alone', store: 'samsung' }]);
  });

  it('by the desk, and only once the household’s last One went', async () => {
    const { home } = await seated();
    for (const [product, ref] of [['one', 'r5'], ['one', 'r6'], ['upgrade', 'r7']] as const) expect(await pingback(home.householdId, product, ref)).toBe(200);
    const ones = await client.licence.findMany({ where: { kind: 'one' }, orderBy: { id: 'asc' }, select: { id: true } });
    await refundLicences(client, [ones[0]!.id], clock);
    expect(await red('red-upgrade-alone')).toHaveLength(0);
    await refundLicences(client, [ones[1]!.id], clock);
    expect(await red('red-upgrade-alone')).toHaveLength(1);
  });

  it('pushes nothing while another One is left', async () => {
    const { home } = await seated();
    for (const [product, ref] of [['one', 'r8'], ['one', 'r9'], ['upgrade', 'r10']] as const) expect(await pingback(home.householdId, product, ref)).toBe(200);
    expect(await pingback(home.householdId, 'one', 'r8', '2')).toBe(200);
    await settle();
    expect(pushed.filter((event) => event.kind === 'issue')).toStrictEqual([]);
  });
});

describe('the money back, asked for on a TV', () => {
  it('counts whole days after the day of the purchase, by the country of the purchase', () => {
    expect(refundUntil('EG', T0)).toStrictEqual({ until: T0 + 15 * DAY, used: true });
    expect(refundUntil('QA', T0)).toStrictEqual({ until: T0 + 4 * DAY, used: false });
    expect(refundUntil('SA', T0)).toStrictEqual({ until: T0 + 8 * DAY, used: true });
    expect(refundUntil('SA', Date.UTC(2027, 4, 25, 20, 59, 59))).toBeNull();
    expect(refundUntil('US', T0)).toBeNull();
    expect(refundUntil(null, T0)).toBeNull();
  });

  it('is kept once, with the price paid and the TV; the token says until when, then that it was asked', async () => {
    const { tv, home } = await seated();
    const until = T0 + 15 * DAY;
    expect((await buy(tv, home, 'home', 'INV-EG', 'EG')).doc).toMatchObject({ state: 'licensed', refund: { state: 'open', until } });
    await client.licence.updateMany({ data: { amount: '599.00', currency: 'EGP' } });
    clock = until - 1;
    // The TV's country now doesn't matter: the purchase's does.
    expect(await check(tv, 'US')).toMatchObject({ refund: { state: 'open', until } });
    for (let i = 0; i < 2; i++) expect((await ask(tv)).doc).toMatchObject({ state: 'licensed', refund: { state: 'asked' } });
    expect(await issues()).toStrictEqual([issue('refund_asked', 'INV-EG', { store: 'fake', householdId: home.householdId, tvIdHash: tv.tvIdHash, amount: '599.00', currency: 'EGP' })]);
    expect(await check(tv)).toMatchObject({ refund: { state: 'asked' } });
    await settle();
    expect(pushed).toStrictEqual([{ kind: 'issue', issue: 'refund_asked', store: 'fake' }]);
    // Nothing ends by asking; the refund ends it, and takes it off the list.
    expect(await refundedAt('fake', 'INV-EG')).toBeNull();
    expect(await red('red-refund-asked')).toStrictEqual([{ link: `/household/${home.householdId}`, note: `fake ${storeRefHash('INV-EG').slice(0, 8)}, 599.00 EGP` }]);
    await refundLicences(client, [(await client.licence.findFirstOrThrow()).id], clock);
    expect(await red('red-refund-asked')).toStrictEqual([]);
    expect(await check(tv)).not.toHaveProperty('refund');
    expect(await ask(tv)).toStrictEqual({ status: 409, error: 'conflict' });
  });

  it('is refused after its days, where the country gives none or isn’t known, for a free licence, and to a TV we don’t know', async () => {
    const late = await seated();
    await buy(late.tv, late.home, 'one', 'INV-LATE', 'EG');
    const abroad = await seated();
    expect((await buy(abroad.tv, abroad.home, 'one', 'INV-US', 'US')).doc).not.toHaveProperty('refund');
    const nowhere = await seated();
    await buy(nowhere.tv, nowhere.home, 'one', 'INV-NOWHERE', null);
    const tester = newTv();
    await client.voucher.create({ data: { codeHash: voucherHash('TESTERTESTER'), kind: 'home', maxUses: 1, createdAt: new Date(T0) } });
    expect((await redeem(tester, 'TESTERTESTER', 'EG')).doc).not.toHaveProperty('refund');
    clock = T0 + 15 * DAY;
    expect(await check(late.tv)).not.toHaveProperty('refund');
    expect(await ask(late.tv)).toStrictEqual({ status: 409, error: 'too_late' });
    expect(await ask(abroad.tv)).toStrictEqual({ status: 409, error: 'none_here' });
    expect(await ask(nowhere.tv)).toStrictEqual({ status: 409, error: 'none_here' });
    expect(await ask(tester)).toStrictEqual({ status: 409, error: 'conflict' });
    expect(await ask(newTv())).toStrictEqual({ status: 401, error: 'unauthorized' });
    expect(await issues()).toStrictEqual([]);
  });

  it('for a website code: from its payment, and not where a code counts as used once it is typed (Qatar)', async () => {
    const answers: Record<string, unknown> = {};
    for (const country of ['EG', 'QA']) {
      clock = T0;
      const tv = newTv();
      const { id, code } = await order('one', country);
      expect(await pingback(id, 'one', `code-${country}`)).toBe(200);
      clock = T0 + DAY;
      const typed = (await redeem(tv, code, country)).doc as { refund?: unknown };
      const asked = await ask(tv);
      answers[country] = { typed: typed.refund, asked: asked.error ?? (asked.doc as { refund?: unknown }).refund };
    }
    expect(answers).toStrictEqual({ EG: { typed: { state: 'open', until: T0 + 15 * DAY }, asked: { state: 'asked' } }, QA: { typed: undefined, asked: 'none_here' } });
    expect(await issues()).toMatchObject([{ kind: 'refund_asked', store: 'paymentwall', refHash: storeRefHash('code-EG'), amount: '12.99', currency: 'USD' }]);
    const paid = await client.webOrder.findFirstOrThrow({ where: { country: 'EG' }, select: { id: true } });
    expect(await links('red-refund-asked')).toStrictEqual([`/order/${paid.id}`]);
  });

  it('for a licence bought on a TV in Qatar: playing uses it from the trial’s end, or from the purchase if that is later', async () => {
    // Bought during the trial, which ends 42 days after the TV's first check.
    const early = await seated();
    expect((await check(early.tv)).state).toBe('trial');
    clock = T0 + 40 * DAY;
    expect((await buy(early.tv, early.home, 'one', 'INV-QA1', 'QA')).doc).toMatchObject({ refund: { state: 'open', until: clock + 4 * DAY, usedFrom: T0 + 42 * DAY } });
    // Bought once it was over.
    const locked = await seated();
    await client.trial.update({ where: { tvIdHash: locked.tv.tvIdHash }, data: { lockFrom: new Date(T0 - 10 * DAY) } });
    expect((await buy(locked.tv, locked.home, 'one', 'INV-QA2', 'QA')).doc).toMatchObject({ refund: { state: 'open', until: clock + 4 * DAY, usedFrom: clock } });
    expect((await ask(locked.tv)).doc).toMatchObject({ refund: { state: 'asked' } });
  });

  it('is the buying TV’s to ask for: another TV of the code hears nothing of it, and is refused', async () => {
    const { tv: buyer, home } = await seated();
    const guest = newTv();
    await join(guest, home);
    await buy(buyer, home, 'home', 'INV-TWO', 'EG');
    expect(await check(buyer)).toMatchObject({ refund: { state: 'open' } });
    expect(await check(guest)).toMatchObject({ state: 'licensed' });
    expect(await check(guest)).not.toHaveProperty('refund');
    expect(await ask(guest)).toStrictEqual({ status: 409, error: 'conflict' });
    // A payment that names no TV: any TV of the code may ask.
    await client.licence.updateMany({ data: { coveredTvIdHash: null } });
    expect((await ask(guest)).status).toBe(200);
  });

  it('may be asked by a blocked TV too', async () => {
    const { tv, home } = await seated();
    await buy(tv, home, 'one', 'INV-BLOCKED', 'EG');
    await client.trial.update({ where: { tvIdHash: tv.tvIdHash }, data: { blockedAt: new Date(T0) } });
    expect((await ask(tv)).doc).toMatchObject({ state: 'locked', blocked: true });
    expect(await issues()).toHaveLength(1);
  });
});

describe('licences moved to another Lablo code', () => {
  it('the old code joins no more and its TVs leave it; the new one covers them; a payment on its way follows', async () => {
    const { tv: first, home: old } = await seated();
    const second = newTv();
    await join(second, old);
    for (const [product, ref] of [['one', 'm1'], ['upgrade', 'm2']] as const) expect(await pingback(old.householdId, product, ref)).toBe(200);
    // The first TV makes the new code: it leaves the old one for it.
    const fresh = newHome();
    await client.seat.delete({ where: { tvIdHash: first.tvIdHash } });
    await create(first, fresh);
    expect(await moveScope(client, { householdId: old.householdId }, fresh.householdId)).toStrictEqual({ licences: 2, seats: 1 });
    expect(await move({ householdId: old.householdId }, fresh.householdId)).toStrictEqual({ licences: 2, seats: 1 });
    expect(await check(first)).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, seats: 1 });
    expect(await check(second)).toMatchObject({ state: 'trial', seats: 0 });
    expect(await join(second, old)).toStrictEqual({ status: 410, error: 'replaced' });
    // A TV that makes it again with the old code (the app's own retry) is refused too.
    expect(await create(second, old)).toStrictEqual({ status: 410, error: 'replaced' });
    const start = await startPayment(deps(), post('payment', { tvId: second.tvId, secret: second.secret, ...homeBody(old), ...AGREED_NOW }));
    expect(await read(start)).toStrictEqual({ status: 410, error: 'replaced' });
    expect((await join(second, fresh)).doc).toMatchObject({ state: 'licensed', licence: { kind: 'home' }, seats: 2 });
    // Told again for the old household: nothing new. A payment that was on its way: the new one's.
    expect(await pingback(old.householdId, 'one', 'm1')).toBe(200);
    expect(await pingback(old.householdId, 'one', 'm3')).toBe(200);
    expect(await client.licence.groupBy({ by: ['householdId'], _count: true })).toStrictEqual([{ householdId: fresh.householdId, _count: 3 }]);
  });

  it('a refund told for the old household still ends the licence: Paymentwall’s, and a website order’s', async () => {
    const { tv, home: old } = await seated();
    const { home: fresh } = await seated();
    expect(await pingback(old.householdId, 'one', 'm4')).toBe(200);
    const { id, code } = await order('one', 'US');
    expect(await pingback(id, 'one', 'm5')).toBe(200);
    expect((await redeem(tv, code, 'US')).status).toBe(200);
    await move({ householdId: old.householdId }, fresh.householdId);
    expect(await pingback(old.householdId, 'one', 'm4', '2')).toBe(200);
    expect(await refundedAt('paymentwall', 'm4')).toStrictEqual(new Date(T0));
    expect(await pingback(id, 'one', 'm5', '2')).toBe(200);
    expect(await client.licence.count({ where: { refundedAt: null } })).toBe(0);
    expect(await client.licence.count()).toBe(2);
    // Even once the old household was erased.
    expect(await pingback(fresh.householdId, 'one', 'm6')).toBe(200);
    await client.household.delete({ where: { id: old.householdId } });
    expect(await pingback(old.householdId, 'one', 'm6', '2')).toBe(200);
    expect(await refundedAt('paymentwall', 'm6')).toStrictEqual(new Date(T0));
  });

  it('a purchase verified on the old code goes to the new household', async () => {
    const { tv, home: old } = await seated();
    const { home: fresh } = await seated();
    await buy(tv, old, 'one', 'INV-M7', 'US');
    await move({ householdId: old.householdId }, fresh.householdId);
    for (const receipt of ['INV-M7', 'INV-M8']) expect((await buy(tv, old, 'one', receipt, 'US')).status, receipt).toBe(200);
    expect(await client.licence.count({ where: { householdId: fresh.householdId } })).toBe(2);
    // The new household frozen: no licence through the old code, in the store or at Paymentwall, and an issue for each.
    await client.household.update({ where: { id: fresh.householdId }, data: { frozenAt: new Date(T0) } });
    expect(await buy(tv, old, 'one', 'INV-M9', 'US')).toStrictEqual({ status: 403, error: 'blocked' });
    expect(await pingback(old.householdId, 'one', 'm8')).toBe(200);
    expect(await client.licence.count({ where: { householdId: fresh.householdId } })).toBe(2);
    expect(await issues()).toMatchObject([{ kind: 'blocked', store: 'fake', refHash: storeRefHash('INV-M9'), householdId: fresh.householdId }, { kind: 'blocked', store: 'paymentwall', refHash: storeRefHash('m8'), householdId: fresh.householdId }]);
  });

  it('takes a TV’s own licence; after a second move the first code leads to the last household too', async () => {
    const dead = newTv();
    const { id, code } = await order('one', 'US');
    await pingback(id, 'one', 'm9');
    expect((await redeem(dead, code, 'US')).doc).toMatchObject({ state: 'licensed' });
    const { tv, home: a } = await seated();
    expect(await move({ tvIdHash: dead.tvIdHash }, a.householdId)).toStrictEqual({ licences: 1, seats: 0 });
    expect(await check(tv)).toMatchObject({ state: 'licensed', licence: { kind: 'one' } });
    expect((await check(dead)).state).toBe('trial');
    const { home: b } = await seated();
    const { home: c } = await seated();
    await move({ householdId: a.householdId }, b.householdId);
    await move({ householdId: b.householdId }, c.householdId);
    const moved = await client.household.findMany({ where: { id: { in: [a.householdId, b.householdId] } }, select: { movedTo: true } });
    expect(moved.map((row) => row.movedTo)).toStrictEqual([c.householdId, c.householdId]);
    expect(await pingback(a.householdId, 'one', 'm10')).toBe(200);
    expect(await client.licence.count({ where: { householdId: c.householdId } })).toBe(2);
  });

  it('is refused with no new code, nothing that counts, or one of the two stopped; a count that changed writes nothing', async () => {
    const { tv, home: old } = await seated();
    const { home: fresh } = await seated();
    const from = { householdId: old.householdId };
    expect(await moveScope(client, from, fresh.householdId)).toBe('no-licence');
    await pingback(old.householdId, 'one', 'm11');
    expect(await moveScope(client, from, newHome().householdId)).toBe('no-target');
    expect(await moveScope(client, from, old.householdId)).toBe('no-target');
    expect(await moveScope(client, { householdId: newHome().householdId }, fresh.householdId)).toBeNull();
    expect(await moveScope(client, { tvIdHash: newTv().tvIdHash }, fresh.householdId)).toBeNull();
    for (const id of [old.householdId, fresh.householdId]) {
      await client.household.update({ where: { id }, data: { frozenAt: new Date(T0) } });
      expect(await moveScope(client, from, fresh.householdId), id).toBe('stopped');
      await client.household.update({ where: { id }, data: { frozenAt: null } });
    }
    await client.trial.update({ where: { tvIdHash: tv.tvIdHash }, data: { blockedAt: new Date(T0) } });
    expect(await moveScope(client, { tvIdHash: tv.tvIdHash }, fresh.householdId)).toBe('stopped');
    for (const expected of [{ licences: 2, seats: 1 }, { licences: 1, seats: 0 }]) {
      await expect(client.$transaction((tx) => moveLicencesIn(tx, from, fresh.householdId, expected))).rejects.toThrow('the preview counted');
      expect(await client.licence.count({ where: from })).toBe(1);
      expect(await client.seat.count({ where: from })).toBe(1);
    }
    await move(from, fresh.householdId);
    // A replaced code is nobody's new one.
    const { home: third } = await seated();
    await pingback(third.householdId, 'one', 'm12');
    expect(await moveScope(client, { householdId: third.householdId }, old.householdId)).toBe('no-target');
  });
});
