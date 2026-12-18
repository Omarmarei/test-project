import { createHash, randomBytes } from 'node:crypto';
import type { LicenceKeys } from '@lablo/crypto';
import { licenceKeys, signKeyPairFromSeed, toBase64Url } from '@lablo/crypto';
import type { Company } from '@lablo/protocol/legal-common';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { leaks } from '../../../e2e/no-plaintext';
import { makeVouchers, refundLicences, reissueOrderCode, revokeVoucher } from '../admin/licence-admin';
import { TERMS_VERSION } from '@lablo/protocol/legal-version';
import { groupVoucher } from '../src/buy/format';
import type { PrismaClient } from '../src/generated/prisma/client';
import { t } from '../src/phone/catalog';
import type { CodeMailDeps } from '../src/server/buyer-mail';
import { buyerStopTokenId, CODE_MAIL_CLAIM_MS, CODE_MAIL_RETRY_MS, CODE_MAIL_WORDS, deliverCodeMail, expireCodeMails } from '../src/server/buyer-mail';
import { companyLine, TEST_COMPANY } from '../src/server/company';
import { createDb } from '../src/server/db';
import { copyFor, loadReceipt, receiptOfLicence, receiptOfToken, receiptToken } from '../src/server/receipts';
import type { LicenceDeps } from '../src/server/licence';
import type { PaymentEvent } from '../src/server/payment-alerts';
import { licenceRoute, paymentwallPingback, redeemLicence, voucherHash } from '../src/server/licence';
import type { MailSetup } from '../src/server/mail';
import { MemoryMailSender } from '../src/server/mail';
import { MemoryRateLimiter } from '../src/server/rate-limit';
import type { SaleDeps } from '../src/server/sale';
import { createOrder, ORDER_UNPAID_KEPT_MS, saleRoute, salePricesFrom } from '../src/server/sale';
import { openCode } from '../src/server/seal';
import type { PaymentwallSetup } from '../src/server/stores/paymentwall';

/**
 * A buyer's code mail against a real Postgres (decision 16, RELAY step 87b1): an order given with
 * an address keeps its code sealed in a `BuyerMail` row; the paid pingback answers `OK`, then
 * (`deps.later`, `after()` in the route) mails the code once and erases it. A refused send is
 * released and tried again; after 7 days the code is erased unsent. A refund deletes the row (the
 * pingback's and the CLI's), and a reissue erases the code in its own transaction.
 */

const url = inject('databaseUrl');
let client: PrismaClient;
let raw: pg.Client;

const T0 = Date.UTC(2026, 11, 8, 9, 0, 0);
const DAY = 86_400_000;
let clock: number;
let limiter: MemoryRateLimiter;
let sender: MemoryMailSender;
let logged: string[];
/** The work the pingback left for after its answer, as `after()` holds it. */
let pending: (() => Promise<void>)[];

const PAIR = signKeyPairFromSeed(new Uint8Array(32).fill(7));
const SIGNER = { publicKey: toBase64Url(PAIR.publicKey), secretKey: PAIR.secretKey };
const SECRET = 'test-pingback-secret-87b1';
const SETUP: PaymentwallSetup = { projectKey: 'test-project-key-87b1', secretKey: SECRET };
const MAIL_SECRET = 'mail-secret-87b1-made-up-for-tests';
const PAYMENTWALL = '216.127.71.40';
const PRICES = salePricesFrom({ LABLO_WEB_PRICES: JSON.stringify({ US: { currency: 'USD', one: '12.99', home: '24.99' } }) });
const BUYER = 'buyer@example.com';
const ORIGIN = 'https://lablo.example';

const mailSetup = (): MailSetup => ({ sender, secret: MAIL_SECRET, origin: null });
const noSamsung = (): never => {
  throw new Error('no Samsung purchase here');
};

function licenceDeps(changes: Partial<LicenceDeps> = {}): LicenceDeps {
  return {
    db: () => client,
    limiter,
    rateSecret: 'r'.repeat(32),
    now: () => clock,
    signer: SIGNER,
    policy: null,
    production: false,
    samsung: noSamsung,
    paymentwall: () => SETUP,
    mail: mailSetup,
    later: (task) => {
      pending.push(task);
    },
    ...changes,
  };
}

function saleDeps(changes: Partial<SaleDeps> = {}): SaleDeps {
  return { db: () => client, limiter, rateSecret: 'r'.repeat(32), now: () => clock, random: (n) => new Uint8Array(randomBytes(n)), prices: () => PRICES, offer: () => Promise.resolve(undefined), paymentwall: () => SETUP, mail: mailSetup, ...changes };
}

const codeMailDeps = (): CodeMailDeps => ({ db: () => client, mail: mailSetup, now: () => clock });

/** Runs what the pingbacks left for after their answers, as `after()` does once the answer has gone. */
async function settle(): Promise<void> {
  while (pending.length > 0) await pending.shift()!();
}

let addresses = 0;
interface Made {
  readonly order: string;
  readonly code: string;
  readonly widget: string;
}

async function order(body: Record<string, unknown> = { product: 'one', lang: 'en', email: BUYER }, d: SaleDeps = saleDeps()): Promise<Response> {
  addresses += 1;
  const request = new Request(`${ORIGIN}/v1/licence/order`, { method: 'POST', headers: { 'x-forwarded-for': `198.51.100.${addresses % 250}`, 'x-vercel-ip-country': 'US', 'content-type': 'application/json' }, body: JSON.stringify({ terms: TERMS_VERSION, ...(body as object) }) });
  return saleRoute('order', (got) => createOrder(got, request), () => d);
}

async function made(body?: Record<string, unknown>): Promise<Made> {
  const response = await order(body);
  expect(response.status).toBe(201);
  return (await response.json()) as Made;
}

const PRODUCT_IDS = { one: 'LABLO_ONE', home: 'LABLO_HOME' } as const;
const PAID = { one: '12.99', home: '24.99' } as const;

/** Paymentwall's pingback for an order, signed (version 3): type 0 pays it, type 2 refunds it. */
async function pingback(uid: string, ref: string, type: '0' | '2' = '0', product: 'one' | 'home' = 'one', d: LicenceDeps = licenceDeps()): Promise<{ status: number; body: string }> {
  const values: Record<string, string> = { uid, goodsid: PRODUCT_IDS[product], slength: '', speriod: '', type, ref, sign_version: '3', ...(type === '0' ? { REVENUE_PAYMENT: PAID[product] } : { reason: '1' }) };
  const base = Object.keys(values)
    .sort()
    .map((name) => `${name}=${values[name]}`)
    .join('');
  const query = new URLSearchParams({ ...values, sig: createHash('sha256').update(base + SECRET, 'utf8').digest('hex') }).toString();
  const request = new Request(`${ORIGIN}/v1/licence/paymentwall?${query}`, { method: 'GET', headers: { 'x-forwarded-for': PAYMENTWALL } });
  const response = await licenceRoute('paymentwall', (got) => paymentwallPingback(got, request), () => d, {});
  return { status: response.status, body: await response.text() };
}
const OK = { status: 200, body: 'OK' };

const newTv = (): LicenceKeys => licenceKeys(new Uint8Array(randomBytes(32)));
async function redeem(tv: LicenceKeys, code: string): Promise<number> {
  const request = new Request(`${ORIGIN}/v1/licence/redeem`, {
    method: 'POST',
    headers: { 'x-forwarded-for': '203.0.113.7', 'x-vercel-ip-country': 'US', 'content-type': 'application/json' },
    body: JSON.stringify({ tvId: tv.tvId, secret: tv.secret, platform: 'webos', appVersion: '1.1.0', code }),
  });
  return (await redeemLicence(licenceDeps(), request)).status;
}

const rowOf = (orderId: string) => client.buyerMail.findUnique({ where: { orderId } });

async function wipe(): Promise<void> {
  for (const table of ['BuyerMail', 'BuyerReminder', 'WebOrder', 'Licence', 'Seat', 'Household', 'Voucher', 'Trial']) await raw.query(`DELETE FROM "${table}"`);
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
  sender = new MemoryMailSender();
  pending = [];
  logged = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      logged.push(`${method}: ${args.map(String).join(' ')}`);
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

const REFUSED_LOG = 'warn: buyer mail: the code mail failed (MAIL_REFUSED); it is tried again';

describe('an order given with an address (POST /v1/licence/order)', () => {
  it('writes its row with the order: the address as kept, the language, the gift tick, the code sealed for the row; the widget carries the address', async () => {
    const answer = await made({ product: 'one', lang: 'ar', email: ' Buyer@Example.COM ', gift: true });
    const row = await rowOf(answer.order);
    expect(row).toMatchObject({ email: BUYER, lang: 'ar', orderId: answer.order, householdId: null, gift: true, confirmTokenHash: null, confirmedAt: null, createdAt: new Date(T0), mailedAt: null, mailTries: 0, lostTokenHash: null, lostLinkAt: null });
    expect(row!.id).toMatch(/^b[0-9a-f]{32}$/);
    expect(openCode(row!.sealedCode!, row!.id, MAIL_SECRET)).toBe(answer.code);
    // Sealed for this row and this secret only.
    expect(openCode(row!.sealedCode!, `b${'0'.repeat(32)}`, MAIL_SECRET)).toBeNull();
    expect(openCode(row!.sealedCode!, row!.id, 'another-mail-secret-of-32-chars!!')).toBeNull();
    expect(new URL(answer.widget).searchParams.get('email')).toBe(BUYER);
    // Nothing is mailed before the payment.
    expect(sender.sentTo(BUYER)).toStrictEqual([]);
    expect(logged).toStrictEqual([]);
  });

  it('writes no row, and asks no mail setup, without an address', async () => {
    const answer = await made({ product: 'home', lang: 'en' });
    expect(await client.buyerMail.count()).toBe(0);
    expect(new URL(answer.widget).searchParams.has('email')).toBe(false);
    expect((await made({ product: 'home', lang: 'fr', email: BUYER })).order).not.toBe(answer.order);
    expect(await client.buyerMail.count()).toBe(1);
  });

  it('answers 503 without a mail setup (on Vercel until step 34), writing nothing', async () => {
    const vercel = (): never => {
      throw new Error('on Vercel the email updates need a mail provider, LABLO_MAIL_SECRET and LABLO_SITE_ORIGIN (RELAY step 34)');
    };
    expect((await order({ product: 'one', lang: 'en', email: BUYER }, saleDeps({ mail: vercel }))).status).toBe(503);
    expect([await client.webOrder.count(), await client.buyerMail.count()]).toStrictEqual([0, 0]);
    expect(logged).toStrictEqual(['error: sale: order failed (Error)']);
  });

  it('goes with the order’s sweep while unpaid, and is never mailed', async () => {
    const unpaid = await made();
    expect(await deliverCodeMail(codeMailDeps(), unpaid.order, ORIGIN)).toBe('none');
    clock = T0 + ORDER_UNPAID_KEPT_MS + 1;
    await made({ product: 'home', lang: 'en' });
    expect(await rowOf(unpaid.order)).toBeNull();
    expect(sender.sentTo(BUYER)).toStrictEqual([]);
  });
});

describe('the code mail after the paid pingback', () => {
  it('goes after the answer, once: the code, the order’s language, the stop link for its row; the sealed code is then erased', async () => {
    const answer = await made({ product: 'one', lang: 'fr', email: BUYER });
    expect(await pingback(answer.order, 'b87b1-once')).toStrictEqual(OK);
    // The answer went before any mail.
    expect(sender.sentTo(BUYER)).toStrictEqual([]);
    await settle();
    const [mail, ...more] = sender.sentTo(BUYER);
    expect(more).toStrictEqual([]);
    const lines = mail!.text.split('\n');
    expect(lines).toContain(groupVoucher(answer.code));
    // The order's product: a One.
    expect(lines).toContain(t('fr', 'buy.one'));
    expect(mail!.text).toContain('courriel');
    const row = await rowOf(answer.order);
    const stop = lines.find((line) => line.startsWith(`${ORIGIN}/remind/stop?t=`))!;
    expect(stop.endsWith('&lang=fr')).toBe(true);
    expect(buyerStopTokenId(new URL(stop).searchParams.get('t')!, MAIL_SECRET)).toBe(row!.id);
    expect(mail!.headers['List-Unsubscribe']).toBe(`<${ORIGIN}/v1/buyer/stop?t=${new URL(stop).searchParams.get('t')}>`);
    expect(row).toMatchObject({ sealedCode: null, mailedAt: new Date(T0), mailTries: 0 });
    // A resent pingback (the same ref) mails nothing more.
    clock += 60_000;
    expect(await pingback(answer.order, 'b87b1-once')).toStrictEqual(OK);
    await settle();
    expect(sender.sentTo(BUYER)).toHaveLength(1);
    expect(logged).toStrictEqual([]);
  });

  it('goes once when two deliveries run at once', async () => {
    const answer = await made();
    expect(await pingback(answer.order, 'b87b1-race', '0', 'one', licenceDeps({ later: undefined }))).toStrictEqual(OK);
    const outcomes = await Promise.all([deliverCodeMail(codeMailDeps(), answer.order, ORIGIN), deliverCodeMail(codeMailDeps(), answer.order, ORIGIN)]);
    expect(outcomes.sort()).toStrictEqual(['none', 'sent']);
    expect(sender.sentTo(BUYER)).toHaveLength(1);
  });

  it('a refused send: the pingback still answers OK, the claim is released with a try counted, and a resent pingback sends it', async () => {
    const answer = await made({ product: 'home', lang: 'es', email: BUYER, gift: true });
    sender.refuse(BUYER, true);
    expect(await pingback(answer.order, 'b87b1-refused', '0', 'home')).toStrictEqual(OK);
    await settle();
    expect(sender.sentTo(BUYER)).toStrictEqual([]);
    expect(await rowOf(answer.order)).toMatchObject({ mailedAt: null, mailTries: 1 });
    expect((await rowOf(answer.order))!.sealedCode).not.toBeNull();
    expect(logged).toStrictEqual([REFUSED_LOG]);
    // The daily job's try (step 87c) counts another.
    clock += DAY;
    expect(await deliverCodeMail(codeMailDeps(), answer.order, ORIGIN)).toBe('failed');
    expect((await rowOf(answer.order))!.mailTries).toBe(2);
    sender.refuse(BUYER, false);
    expect(await pingback(answer.order, 'b87b1-refused', '0', 'home')).toStrictEqual(OK);
    await settle();
    expect(sender.sentTo(BUYER)).toHaveLength(1);
    // The order's product, language and gift tick.
    const lines = sender.sentTo(BUYER)[0]!.text.split('\n');
    for (const line of [groupVoucher(answer.code), t('es', 'buy.home'), CODE_MAIL_WORDS.es.gift]) expect(lines).toContain(line);
    expect(await rowOf(answer.order)).toMatchObject({ sealedCode: null, mailedAt: new Date(T0 + DAY), mailTries: 2 });
  });

  it('a delivery that stopped half way is claimed again after 10 minutes, not before', async () => {
    const answer = await made();
    expect(await pingback(answer.order, 'b87b1-held', '0', 'one', licenceDeps({ later: undefined }))).toStrictEqual(OK);
    // A claim whose send never finished: `mailedAt` set, the code still kept.
    await client.buyerMail.update({ where: { orderId: answer.order }, data: { mailedAt: new Date(clock) } });
    clock += CODE_MAIL_CLAIM_MS - 1;
    expect(await deliverCodeMail(codeMailDeps(), answer.order, ORIGIN)).toBe('none');
    clock += 1;
    expect(await deliverCodeMail(codeMailDeps(), answer.order, ORIGIN)).toBe('sent');
    expect(sender.sentTo(BUYER)).toHaveLength(1);
  });

  it('is tried for 7 days after the payment; then the sealed code is erased unsent, and not before', async () => {
    const answer = await made();
    sender.refuse(BUYER, true);
    expect(await pingback(answer.order, 'b87b1-days')).toStrictEqual(OK);
    await settle();
    sender.refuse(BUYER, false);
    clock = T0 + CODE_MAIL_RETRY_MS - 1;
    expect(await expireCodeMails(client, clock)).toBe(0);
    expect((await rowOf(answer.order))!.sealedCode).not.toBeNull();
    clock = T0 + CODE_MAIL_RETRY_MS;
    expect(await deliverCodeMail(codeMailDeps(), answer.order, ORIGIN)).toBe('none');
    // Exactly 7 days after the payment: a delivery still holding the row keeps its code until its
    // claim runs out (1 ms short of it), then the code is erased.
    await client.buyerMail.update({ where: { orderId: answer.order }, data: { mailedAt: new Date(clock - CODE_MAIL_CLAIM_MS + 1) } });
    expect(await expireCodeMails(client, clock)).toBe(0);
    await client.buyerMail.update({ where: { orderId: answer.order }, data: { mailedAt: new Date(clock - CODE_MAIL_CLAIM_MS) } });
    expect(await expireCodeMails(client, clock)).toBe(1);
    expect((await rowOf(answer.order))!.sealedCode).toBeNull();
    expect(sender.sentTo(BUYER)).toStrictEqual([]);
    // An unpaid order's code is not the job's: the order's sweep takes it.
    const unpaid = await made();
    clock += CODE_MAIL_RETRY_MS;
    expect(await expireCodeMails(client, clock)).toBe(0);
    expect((await rowOf(unpaid.order))!.sealedCode).not.toBeNull();
  });

  it('is not sent from a pingback with no `later` (the tests that send none): the next try sends it', async () => {
    const answer = await made();
    expect(await pingback(answer.order, 'b87b1-later', '0', 'one', licenceDeps({ later: undefined }))).toStrictEqual(OK);
    expect(sender.sentTo(BUYER)).toStrictEqual([]);
    expect(await deliverCodeMail(codeMailDeps(), answer.order, ORIGIN)).toBe('sent');
  });

  it('a second payment of a paid order (another ref) mails nothing', async () => {
    const answer = await made();
    sender.refuse(BUYER, true);
    expect(await pingback(answer.order, 'b87b1-first')).toStrictEqual(OK);
    await settle();
    sender.refuse(BUYER, false);
    expect(await pingback(answer.order, 'b87b1-second')).toStrictEqual(OK);
    expect(pending).toStrictEqual([]);
    expect(logged).toStrictEqual([REFUSED_LOG, 'warn: licence: paymentwall order paid twice (refund the second payment in Paymentwall)']);
  });
});

describe('the buyer’s copy (legal run Task 10 step 3)', () => {
  const copyDeps = (company: () => Company | null = () => TEST_COMPANY) => ({ db: () => client, mail: mailSetup, company });

  it('the code mail links the order’s copy, which a TV’s licence from its code shows too, and a refund marks', async () => {
    const answer = await made({ product: 'home', lang: 'es', email: BUYER });
    expect(await pingback(answer.order, 'receipt-copy', '0', 'home')).toStrictEqual(OK);
    await settle();
    const lines = sender.sentTo(BUYER)[0]!.text.split('\n');
    const link = lines[lines.indexOf(t('es', 'receipt.mailLine')) + 1]!;
    expect(link.startsWith(`${ORIGIN}/receipt/`)).toBe(true);
    expect(link.endsWith('?lang=es')).toBe(true);
    expect(lines).toContain(companyLine(TEST_COMPANY));
    const token = new URL(link).pathname.slice('/receipt/'.length);
    expect(receiptOfToken(token, MAIL_SECRET)).toStrictEqual({ order: answer.order });
    const copy = await copyFor(token, copyDeps());
    expect(copy).toStrictEqual({
      company: TEST_COMPANY,
      receipt: { number: `L-${answer.order}`, at: T0, product: 'home', price: { amount: '24.99', currency: 'USD' }, country: 'US', termsVersion: TERMS_VERSION, refundedAt: null },
    });
    // No company: no copy, whatever the token. A token for another secret: none either.
    expect(await copyFor(token, copyDeps(() => null))).toBeNull();
    expect(await copyFor(receiptToken({ order: answer.order }, 'another-mail-secret-of-32-chars!!'), copyDeps())).toBeNull();

    // The TV that types the code shows the order's copy.
    const tv = newTv();
    expect(await redeem(tv, answer.code)).toBe(200);
    const licence = await client.licence.findFirstOrThrow({ where: { store: 'voucher' } });
    expect(await receiptOfLicence(client, licence)).toStrictEqual({ order: answer.order });
    expect(await loadReceipt(client, { licence: licence.id })).toBeNull();

    clock = T0 + DAY;
    expect(await pingback(answer.order, 'receipt-copy', '2', 'home')).toStrictEqual(OK);
    expect((await copyFor(token, copyDeps()))!.receipt.refundedAt).toBe(T0 + DAY);
  });

  it('an unpaid order, a batch’s code and a licence that isn’t there have none; a store’s licence has its own', async () => {
    const unpaid = await made();
    expect(await loadReceipt(client, { order: unpaid.order })).toBeNull();
    expect(await copyFor(receiptToken({ order: unpaid.order }, MAIL_SECRET), copyDeps())).toBeNull();
    expect(await loadReceipt(client, { licence: 999_999n })).toBeNull();
    await makeVouchers(client, ['K7Q3M9T2W4ZX'], { id: 'batch-receipt', kind: 'one', maxUses: 1, name: 'No payment' }, clock);
    expect(await redeem(newTv(), 'K7Q3M9T2W4ZX')).toBe(200);
    const batch = await client.licence.findFirstOrThrow({ where: { store: 'voucher' } });
    expect(await receiptOfLicence(client, batch)).toBeNull();
    const owner = batch.householdId === null ? { tvIdHash: batch.tvIdHash } : { householdId: batch.householdId };
    const bought = await client.licence.create({ data: { ...owner, kind: 'one', store: 'fake', receiptHash: 'receipt-fake-1', amount: '185.00', currency: 'SAR', country: 'SA', termsVersion: TERMS_VERSION, agreedAt: new Date(T0), createdAt: new Date(Date.UTC(2027, 5, 1)) } });
    expect(await receiptOfLicence(client, bought)).toStrictEqual({ licence: bought.id });
    expect(await loadReceipt(client, { licence: bought.id })).toStrictEqual({ number: `L-${bought.id}`, at: Date.UTC(2027, 5, 1), product: 'one', price: { amount: '185.00', currency: 'SAR' }, country: 'SA', termsVersion: TERMS_VERSION, refundedAt: null });
  });
});

describe('a refund and a reissue', () => {
  it('Paymentwall’s refund (type 2) deletes the row, mailed or not; a payment arriving after it mails nothing', async () => {
    const mailed = await made();
    expect(await pingback(mailed.order, 'b87b1-r1')).toStrictEqual(OK);
    await settle();
    const unmailed = await made();
    sender.refuse(BUYER, true);
    expect(await pingback(unmailed.order, 'b87b1-r2')).toStrictEqual(OK);
    await settle();
    sender.refuse(BUYER, false);
    const early = await made();
    const kept = await made({ product: 'one', lang: 'en', email: 'other@example.com' });
    for (const [one, ref] of [
      [mailed, 'b87b1-r1'],
      [unmailed, 'b87b1-r2'],
      [early, 'b87b1-r3'],
    ] as const)
      expect(await pingback(one.order, ref, '2')).toStrictEqual(OK);
    for (const one of [mailed, unmailed, early]) expect(await rowOf(one.order)).toBeNull();
    expect(await rowOf(kept.order)).not.toBeNull();
    // The refund came first: the late payment and any try mail nothing.
    expect(await pingback(unmailed.order, 'b87b1-r2')).toStrictEqual(OK);
    expect(await pingback(early.order, 'b87b1-r3')).toStrictEqual(OK);
    await settle();
    expect(await deliverCodeMail(codeMailDeps(), unmailed.order, ORIGIN)).toBe('none');
    expect(sender.sentTo(BUYER)).toHaveLength(1);
  });

  it('a refund of another payment keeps the row', async () => {
    const answer = await made();
    expect(await pingback(answer.order, 'b87b1-paid', '0', 'one', licenceDeps({ later: undefined }))).toStrictEqual(OK);
    expect(await pingback(answer.order, 'b87b1-another', '2')).toStrictEqual(OK);
    expect(await rowOf(answer.order)).not.toBeNull();
  });

  it('never mails the code of an order marked refunded, should its row outlast the refund', async () => {
    const answer = await made();
    expect(await pingback(answer.order, 'b87b1-marked', '0', 'one', licenceDeps({ later: undefined }))).toStrictEqual(OK);
    await client.webOrder.update({ where: { id: answer.order }, data: { refundedAt: new Date(clock) } });
    expect(await deliverCodeMail(codeMailDeps(), answer.order, ORIGIN)).toBe('none');
    expect(sender.sentTo(BUYER)).toStrictEqual([]);
  });

  it('the CLI’s refunds delete the row of the order whose code gave the licence: by voucher, and by licence', async () => {
    const byVoucher = await made({ product: 'home', lang: 'en', email: BUYER });
    const byLicence = await made({ product: 'home', lang: 'en', email: BUYER });
    const kept = await made({ product: 'home', lang: 'en', email: BUYER });
    for (const [one, ref] of [
      [byVoucher, 'b87b1-c1'],
      [byLicence, 'b87b1-c2'],
      [kept, 'b87b1-c3'],
    ] as const) {
      expect(await pingback(one.order, ref, '0', 'home')).toStrictEqual(OK);
      expect(await redeem(newTv(), one.code)).toBe(200);
    }
    await settle();
    expect(await revokeVoucher(client, byVoucher.code, clock)).toBe(1);
    expect(await rowOf(byVoucher.order)).toBeNull();
    const [licence] = await client.licence.findMany({ where: { voucherHash: (await client.webOrder.findUniqueOrThrow({ where: { id: byLicence.order } })).codeHash } });
    expect(await refundLicences(client, [licence!.id], clock)).toBe(1);
    expect(await rowOf(byLicence.order)).toBeNull();
    expect(await rowOf(kept.order)).not.toBeNull();
    // A licence from support's own voucher (no order's code) deletes nothing.
    await makeVouchers(client, ['H6Z9S4N3W5YB'], { id: 'batch-of-one', kind: 'home', maxUses: 1, name: 'A batch of one' }, clock);
    expect(await redeem(newTv(), 'H6Z9S4N3W5YB')).toBe(200);
    const [other] = await client.licence.findMany({ where: { voucherHash: voucherHash('H6Z9S4N3W5YB') } });
    expect(await refundLicences(client, [other!.id], clock)).toBe(1);
    expect(await client.buyerMail.count()).toBe(1);
  });

  it('a reissue erases the sealed code and the lost link in its transaction, so the replaced code is never mailed', async () => {
    const answer = await made();
    sender.refuse(BUYER, true);
    expect(await pingback(answer.order, 'b87b1-reissue')).toStrictEqual(OK);
    await settle();
    sender.refuse(BUYER, false);
    await client.buyerMail.update({ where: { orderId: answer.order }, data: { lostTokenHash: 'l'.repeat(43), lostLinkAt: new Date(T0) } });
    expect(await reissueOrderCode(client, answer.order, 'M4X7Q2K9T3ZW', clock)).toBe('reissued');
    expect(await rowOf(answer.order)).toMatchObject({ sealedCode: null, lostTokenHash: null, mailTries: 1 });
    expect(await deliverCodeMail(codeMailDeps(), answer.order, ORIGIN)).toBe('none');
    expect(sender.sentTo(BUYER)).toStrictEqual([]);
    // A reissue refused writes nothing to the row.
    const used = await made();
    expect(await pingback(used.order, 'b87b1-used', '0', 'one', licenceDeps({ later: undefined }))).toStrictEqual(OK);
    const usedBy = newTv();
    expect(await redeem(usedBy, used.code)).toBe(200);
    // The One covers the TV that typed its code.
    expect(await client.licence.findFirst({ where: { voucherHash: voucherHash(used.code) }, select: { kind: true, tvIdHash: true, coveredTvIdHash: true } })).toStrictEqual({ kind: 'one', tvIdHash: usedBy.tvIdHash, coveredTvIdHash: usedBy.tvIdHash });
    expect(await reissueOrderCode(client, used.order, 'N5Y8R3M2V4XA', clock)).toBe('used');
    expect((await rowOf(used.order))!.sealedCode).not.toBeNull();
  });
});

describe('no plaintext (step 87b1)', () => {
  it('keeps no code in any row or log line, and the address only in the buyer’s row', async () => {
    const codes: string[] = [];
    for (const [product, lang] of [
      ['one', 'ar'],
      ['home', 'en'],
    ] as const) {
      const answer = await made({ product, lang, email: BUYER, gift: product === 'home' });
      codes.push(answer.code);
      sender.refuse(BUYER, product === 'one');
      expect(await pingback(answer.order, `b87b1-plain-${product}`, '0', product)).toStrictEqual(OK);
      await settle();
    }
    const dump = async (table: string): Promise<string> => JSON.stringify((await raw.query(`SELECT * FROM "${table}"`)).rows);
    const others: string[] = [];
    for (const table of ['WebOrder', 'Voucher', 'Licence', 'BuyerReminder']) others.push(await dump(table));
    const buyer = await dump('BuyerMail');
    expect(leaks([buyer, ...others, ...logged].join('\n'), [...codes, MAIL_SECRET])).toStrictEqual([]);
    expect(leaks([...others, ...logged].join('\n'), [BUYER])).toStrictEqual([]);
    // Controls: the search finds what it looks for; the row holds the address and one sealed code.
    expect(leaks(buyer, [BUYER])).toStrictEqual([BUYER]);
    expect(leaks(`${buyer} ${groupVoucher(codes[0]!).replaceAll(' ', '')}`, [codes[0]!])).toStrictEqual([codes[0]]);
    expect((await client.buyerMail.findMany({ where: { sealedCode: { not: null } } })).length).toBe(1);
  });
});

describe('the pushes of a website order (step 94f6a)', () => {
  it('push its sale after the answer, once; a second payment as a `paid_twice` issue; its refund once, with the order’s price and channel `web`', async () => {
    const events: PaymentEvent[] = [];
    const d = licenceDeps({
      alerts: {
        push: (event) => {
          events.push(event);
          return Promise.resolve();
        },
      },
    });
    const answer = await made({ product: 'home', lang: 'en' });
    expect(await pingback(answer.order, 'o94f6-1', '0', 'home', d)).toStrictEqual(OK);
    // The push waits for the answer, in `after()`.
    expect(events).toStrictEqual([]);
    await settle();
    const sale = { kind: 'sale', product: 'home', channel: 'web', country: 'US', amount: '24.99', currency: 'USD', usd: '24.99' };
    expect(events).toStrictEqual([sale]);
    // A resent payment pushes nothing; another payment of the paid order is an issue.
    expect(await pingback(answer.order, 'o94f6-1', '0', 'home', d)).toStrictEqual(OK);
    expect(await pingback(answer.order, 'o94f6-2', '0', 'home', d)).toStrictEqual(OK);
    clock += 60_000;
    expect(await pingback(answer.order, 'o94f6-1', '2', 'home', d)).toStrictEqual(OK);
    clock += 60_000;
    expect(await pingback(answer.order, 'o94f6-1', '2', 'home', d)).toStrictEqual(OK);
    await settle();
    expect(events).toStrictEqual([sale, { kind: 'issue', issue: 'paid_twice', store: 'paymentwall' }, { ...sale, kind: 'refund' }]);
  });
});
